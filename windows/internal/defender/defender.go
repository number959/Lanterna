// Package defender avvia, solo su richiesta esplicita, le operazioni di
// Microsoft Defender, l'antivirus integrato in Windows, con il suo strumento
// a riga di comando (MpCmdRun.exe): scansione rapida, scansione completa,
// aggiornamento delle firme e controllo di una cartella, un disco o una penna.
// Lo stato e le minacce si rileggono alla fine, così l'interfaccia mostra
// subito l'esito senza una nuova analisi.
//
// Le scansioni non cancellano nulla da sole: eventuali minacce le gestisce
// Defender secondo le sue impostazioni (di norma la quarantena), come quando
// la scansione parte da Sicurezza di Windows. Il controllo non fa nemmeno
// quello: dice che cosa ha trovato e lascia i file come sono. Prima aggiorna le
// firme e guarda che cosa può far riconoscere meno minacce a Defender.
package defender

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptrace"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode/utf16"

	"lanterna/internal/probe"
	"lanterna/internal/scan"
)

// Azioni disponibili.
const (
	Quick  = "quick"
	Full   = "full"
	Update = "update"
	Custom = "custom" // il controllo di un percorso
)

// Timeout massimi: una scansione completa di un disco grande può durare ore.
var Timeouts = map[string]time.Duration{Quick: 45 * time.Minute, Full: 8 * time.Hour, Update: 10 * time.Minute, Custom: 8 * time.Hour}

// ErrUnavailable segnala che Defender non è installato o non risponde.
var ErrUnavailable = errors.New("Microsoft Defender non è disponibile su questo PC")

// Result è l'esito di un'operazione, con lo stato riletto alla fine.
type Result struct {
	Action     string             `json:"action"`
	StartedAt  string             `json:"startedAt"`
	DurationMs int64              `json:"durationMs"`
	Message    string             `json:"message"`
	NewThreats int                `json:"newThreats"`
	Defender   *scan.DefenderInfo `json:"defender,omitempty"`
	Threats    []scan.Threat      `json:"threats"`
	// Solo per Custom. Sono percorsi: li vede solo la pagina con la chiave, mai i rapporti.
	Path  string  `json:"path,omitempty"`
	Found []Found `json:"found,omitempty"`
	Prep  *Prep   `json:"prep,omitempty"`
}

// Prep dice con che cosa ha guardato un controllo: con le firme vecchie, senza Internet o con la protezione cloud spenta
// Defender riconosce meno minacce. Quello che non si è potuto leggere manca.
type Prep struct {
	Updated          bool   `json:"updated"` // aggiornate adesso, o non ce n'erano di più nuove da dove Defender le prende
	UpdateError      string `json:"updateError,omitempty"`
	SignatureAgeDays *int   `json:"signatureAgeDays,omitempty"` // dopo l'aggiornamento
	Cloud            *bool  `json:"cloud,omitempty"`            // la protezione cloud è accesa
	Passive          bool   `json:"passive,omitempty"`          // c'è un altro antivirus: Defender non usa il cloud
	Network          string `json:"network,omitempty"`          // manca se non si capisce

	defender *scan.DefenderInfo
}

// Se da questo PC si arriva al servizio cloud di Defender.
const (
	Online  = "ok"
	Blocked = "blocked" // Internet c'è, lui non risponde
	Offline = "offline"
)

// Found è una minaccia trovata da un controllo, con i file che la contengono.
type Found struct {
	Name  string   `json:"name"`
	Files []string `json:"files"`
}

// Args restituisce gli argomenti di MpCmdRun per un'azione; path serve solo a Custom.
func Args(action, path string) ([]string, error) {
	switch action {
	case Quick:
		return []string{"-Scan", "-ScanType", "1"}, nil
	case Full:
		return []string{"-Scan", "-ScanType", "2"}, nil
	case Update:
		return []string{"-SignatureUpdate"}, nil
	case Custom:
		if path != "" {
			return []string{"-Scan", "-ScanType", "3", "-File", path, "-DisableRemediation"}, nil
		}
	}
	return nil, fmt.Errorf("azione non valida: %q (quick, full o update)", action)
}

// Quanto si aspettano le firme prima di un controllo. Senza Internet possono arrivare solo da un server della rete locale.
const (
	attesaFirme   = 5 * time.Minute
	attesaOffline = 30 * time.Second
)

// inCorso è l'errore di un aggiornamento che non parte perché ce n'è già un altro: Windows ne fa da solo, di solito poco dopo
// l'accensione.
const inCorso = "0x80070652"

// prepara aggiorna le firme prima di un controllo e intanto prova la rete; poi leggi aggiunge il resto, com'è dopo
// l'aggiornamento. Un aggiornamento che non riesce non ferma il controllo.
func prepara(ctx context.Context, aggiorna func(context.Context) error, rete func(context.Context) string, leggi func(context.Context, *Prep)) *Prep {
	var p Prep
	firme, basta := context.WithTimeout(ctx, attesaFirme)
	defer basta()
	var insieme sync.WaitGroup
	insieme.Go(func() {
		if p.Network = rete(ctx); p.Network == Offline {
			time.AfterFunc(attesaOffline, basta)
		}
	})
	err := aggiorna(firme)
	for err != nil && strings.Contains(err.Error(), inCorso) && firme.Err() == nil {
		select {
		case <-firme.Done():
		case <-time.After(10 * time.Second):
			err = aggiorna(firme)
		}
	}
	switch {
	case err == nil:
		p.Updated = true
	case firme.Err() != nil:
		p.UpdateError = "l'aggiornamento non è finito in tempo"
	default:
		p.UpdateError = err.Error()
	}
	insieme.Wait()
	leggi(ctx, &p)
	return &p
}

// servizioCloud è l'indirizzo del servizio cloud di Defender (documentazione Microsoft).
const servizioCloud = "https://wdcp.microsoft.com/"

// raggiunge dice se da questo PC si arriva al servizio cloud, e se no se Internet c'è. Vale una risposta qualsiasi (alla sua
// pagina iniziale il servizio risponde 503), ma con un certificato di Microsoft: un firewall che apre le connessioni cifrate
// ci mette il suo, e Defender lo rifiuta. Internet manca solo se non si apre nemmeno una connessione: un proxy che vuole la
// password o la data del PC sbagliata fanno fallire tutte le risposte, e allora non si sa.
func raggiunge(ctx context.Context, cliente *http.Client, cloud string, altri []string) string {
	var aperta atomic.Bool
	ctx = httptrace.WithClientTrace(ctx, &httptrace.ClientTrace{ConnectDone: func(_, _ string, err error) {
		if err == nil {
			aperta.Store(true)
		}
	}})
	req, _ := http.NewRequestWithContext(ctx, "GET", cloud, nil)
	if r, err := cliente.Do(req); err == nil {
		r.Body.Close()
		if r.TLS != nil && slices.Contains(r.TLS.PeerCertificates[0].Issuer.Organization, "Microsoft Corporation") {
			return Online
		}
	}
	for _, u := range altri {
		if probe.HTTPCheck(ctx, u).Status != 0 {
			return Blocked
		}
	}
	if aperta.Load() {
		return ""
	}
	return Offline
}

// cloudPS legge la protezione cloud, senza bisogno di privilegi. Se il valore manca non scrive niente: per PowerShell varrebbe 0,
// cioè «spenta».
const cloudPS = `(Get-MpPreference -ErrorAction Stop).MAPSReporting`

// cloud legge l'uscita di cloudPS: 0 è spenta, 1 e 2 accesa.
func cloud(out []byte) *bool {
	n, err := strconv.Atoi(strings.TrimSpace(string(out)))
	if err != nil {
		return nil
	}
	return scan.Ptr(n != 0)
}

// CancelArgs interrompe la scansione in corso.
var CancelArgs = []string{"-Scan", "-Cancel"}

// errore è come MpCmdRun dice che un'operazione non è partita o si è fermata: «with hr = 0x800106ba», «with hr=800106BA».
var errore = regexp.MustCompile(`(?i)with hr ?= ?(?:0x)?([0-9a-f]{8})\b`)

// causePercorso valgono per le scansioni: in un aggiornamento gli stessi codici parlano dei suoi file.
var causePercorso = map[string]string{
	"0x80070002": "il percorso non c'è più",
	"0x80070003": "il percorso non c'è più",
	"0x80070015": "l'unità non è pronta",
}

// cause sono gli errori che si spiegano da soli.
var cause = map[string]string{
	"0x800106BA": "Microsoft Defender è spento, di solito perché c'è un altro antivirus",
	"0x8050111C": "Microsoft Defender sta già facendo un'altra scansione",
	inCorso:      "Windows sta già aggiornando Defender",
	"0x80070422": "il servizio Windows Update è disattivato",
	"0x80072EE2": "non si arriva al server degli aggiornamenti",
	"0x80072EE7": "non si arriva al server degli aggiornamenti",
	"0x80072EFD": "non si arriva al server degli aggiornamenti",
	"0x8024402C": "non si arriva al server degli aggiornamenti",
	"0x80240438": "non si arriva al server degli aggiornamenti",
}

// CheckExit interpreta il codice di uscita di MpCmdRun: 0 è riuscito; per le
// scansioni anche 2, con cui lo strumento segnala di aver trovato minacce
// (l'elenco si rilegge comunque dallo stato di Defender), ma non se scrive un
// errore: allora il 2 vuol dire che la scansione non c'è stata.
func CheckExit(action string, code int, output string) error {
	hr := errore.FindStringSubmatch(output)
	if code == 0 || (code == 2 && action != Update && hr == nil) {
		return nil
	}
	if hr != nil {
		codice := "0x" + strings.ToUpper(hr[1])
		perche := cause[codice]
		if perche == "" && action == Update {
			return errors.New("errore " + codice)
		}
		if perche == "" {
			perche = causePercorso[codice]
		}
		if perche != "" {
			return errors.New(perche + " (" + codice + ")")
		}
	}
	last := ""
	for _, l := range strings.Split(strings.ReplaceAll(output, "\r", ""), "\n") {
		if l = strings.TrimSpace(l); l != "" {
			last = l
		}
	}
	last, _, _ = strings.Cut(last, ". Check ") // segue il percorso del registro, nel profilo dell'utente
	if r := []rune(last); len(r) > 160 {
		last = string(r[:160])
	}
	msg := fmt.Sprintf("MpCmdRun ha terminato con il codice %d", code)
	if last != "" {
		msg += ": " + last
	}
	return errors.New(msg)
}

// ParseFound legge le minacce che MpCmdRun elenca con -DisableRemediation, anche dentro gli archivi: di quelli conta il
// file che sta sul disco. La sua uscita è in Latin-1 e i caratteri che non ci stanno diventano «?» (veri).
func ParseFound(output []byte) []Found {
	testo := make([]rune, len(output))
	for i, b := range output {
		testo[i] = rune(b)
	}
	found := []Found{}
	for _, l := range strings.Split(strings.ReplaceAll(string(testo), "\r", ""), "\n") {
		nome, valore, ok := strings.Cut(l, " : ")
		switch {
		case !ok:
		case strings.TrimSpace(nome) == "Threat":
			found = append(found, Found{Name: valore, Files: []string{}})
		case len(found) > 0 && strings.HasPrefix(nome, " "):
			f := &found[len(found)-1]
			if file, _, _ := strings.Cut(valore, "->"); !slices.Contains(f.Files, file) {
				f.Files = append(f.Files, file)
			}
		}
	}
	return found
}

// scrive è come MpCmdRun scrive un nome.
func scrive(nome string) string {
	uu := utf16.Encode([]rune(nome))
	r := make([]rune, len(uu))
	for i, u := range uu {
		if r[i] = rune(u); u > 0xFF {
			r[i] = '?'
		}
	}
	return string(r)
}

// veri dà i file che MpCmdRun ha scritto così, di solito uno. Nei nomi di Windows «?» non può esserci: sta sempre al posto
// di un altro carattere. Se non si ritrovano resta il percorso com'è scritto.
func veri(scritto string) []string {
	const sep = string(filepath.Separator)
	parti := strings.Split(scritto, sep)
	trovati := []string{parti[0]}
	for _, p := range parti[1:] {
		var dopo []string
		for _, dir := range trovati {
			if !strings.Contains(p, "?") {
				dopo = append(dopo, dir+sep+p)
				continue
			}
			voci, _ := os.ReadDir(dir + sep)
			for _, v := range voci {
				if scrive(v.Name()) == p {
					dopo = append(dopo, dir+sep+v.Name())
				}
			}
		}
		trovati = dopo
	}
	if len(trovati) == 0 {
		return []string{scritto}
	}
	return trovati
}

// NewSince conta le minacce rilevate dopo l'istante indicato.
func NewSince(threats []scan.Threat, since time.Time) int {
	n := 0
	for _, t := range threats {
		if d, err := time.Parse(time.RFC3339, t.Detected); err == nil && !d.Before(since.Add(-time.Minute)) {
			n++
		}
	}
	return n
}

// Message riassume l'esito in italiano.
func Message(action string, newThreats int, d *scan.DefenderInfo) string {
	switch action {
	case Update:
		if d != nil && d.SignatureVersion != "" {
			return "Firme aggiornate: versione " + d.SignatureVersion + "."
		}
		return "Aggiornamento delle firme completato."
	case Custom:
		switch newThreats {
		case 0:
			return "Nessuna minaccia trovata."
		case 1:
			return "Trovata 1 minaccia."
		}
		return fmt.Sprintf("Trovate %d minacce.", newThreats)
	default:
		kind := "rapida"
		if action == Full {
			kind = "completa"
		}
		if newThreats > 0 {
			return fmt.Sprintf("Scansione %s completata: Defender ha rilevato %d %s, nell'elenco qui sotto.", kind, newThreats, plural(newThreats, "minaccia", "minacce"))
		}
		return fmt.Sprintf("Scansione %s completata: nessuna nuova minaccia rilevata.", kind)
	}
}

func plural(n int, one, many string) string {
	if n == 1 {
		return one
	}
	return many
}
