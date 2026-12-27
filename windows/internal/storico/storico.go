// Package storico ricorda le analisi già fatte su questo PC: di ogni pagina, come stavano le quattro stelle. Lo legge la
// striscia del tempo (docs/superpowers/specs/2026-12-22-disegno-unico-design.md, §8). Nel file ci sono solo giudizi,
// numeri con la loro unità e poche parole fisse: niente nomi, percorsi, indirizzi o numeri di serie.
package storico

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"lanterna/internal/trasferimento/formato"
)

const (
	nomeFile = "storico.json"
	massimo  = 400
	durata   = 60 * 24 * time.Hour
)

// Voce è un'analisi: per ogni pagina le quattro stelle, ognuna con il giudizio e il valore breve.
type Voce struct {
	Quando time.Time              `json:"quando"`
	Rete   string                 `json:"rete"` // da Sigla
	Stelle map[string][][2]string `json:"stelle"`
}

type archivio struct {
	Voci []Voce `json:"voci"`
}

var (
	// ErrNonValida è l'errore di chi manda stelle che non sono quelle di Polaris.
	ErrNonValida = errors.New("queste stelle non si possono ricordare")

	mu sync.Mutex // una scrittura alla volta: la pagina può essere aperta due volte

	pagine   = []string{"overview", "pc", "telefono", "wifi", "lan", "internet", "router", "infra"} // le altre non si ricordano mai
	giudizi  = []string{"ok", "attenzione", "problema", "niente"}
	soloDati = regexp.MustCompile(`^(porta \d{1,5}|Wi-Fi \dE?|\d\dH\d|bene|acceso|spento|attivo|disattivato|assente|libero|nessuno|oggi|scaduto|` +
		`in sospeso|non apre|cifrato|non cifrato|non protetto|buona|guasta|esaurita|surriscaldata|troppo fredda|freno (?:leggero|moderato|forte|critico|emergenza)|[−<]?\d{1,6}([.,]\d{1,2})?` +
		`( (\d{1,6}([.,]\d{1,2})?|%|°C|dBm|dB|ms|s|min|h|GB|TB|MB|Mbit/s|byte|su|fa|con|reti|rete|salti|salto|giorni|giorno|volte|` +
		`volta|eventi|evento|problemi|problema|avvisi|avviso|dispositivi|dispositivo|programmi|programma)){0,4})?$`)
)

// pulisci tiene un valore breve solo se è fatto di numeri con la loro unità o di una delle parole di Polaris; ogni altra si perde.
func pulisci(valore string) string {
	if len([]rune(valore)) <= 16 && soloDati.MatchString(valore) {
		return valore
	}
	return ""
}

// Sigla distingue le reti senza scriverne l'indirizzo: otto cifre dell'impronta del MAC del router, "" se non si sa.
func Sigla(mac string) string {
	mac = strings.Map(func(r rune) rune {
		if strings.ContainsRune("0123456789abcdef", r) {
			return r
		}
		return -1
	}, strings.ToLower(mac))
	return impronta(mac)
}

// SiglaRete è la sigla di chi non può leggere il MAC del router (il telefono): nome della rete e indirizzo del router. Senza
// uno dei due è "": da solo «192.168.1.1» sarebbe la stessa rete per quasi tutti i clienti.
func SiglaRete(nome, router string) string {
	if nome == "" || router == "" {
		return ""
	}
	return impronta(nome + " " + router)
}

func impronta(testo string) string {
	if testo == "" {
		return ""
	}
	h := sha256.Sum256([]byte("polaris " + testo))
	return hex.EncodeToString(h[:4])
}

func valide(stelle map[string][][2]string) (map[string][][2]string, error) {
	if len(stelle) == 0 {
		return nil, ErrNonValida
	}
	out := map[string][][2]string{}
	for p, quattro := range stelle {
		if !slices.Contains(pagine, p) || len(quattro) != 4 {
			return nil, ErrNonValida
		}
		for _, s := range quattro {
			if !slices.Contains(giudizi, s[0]) {
				return nil, ErrNonValida
			}
			out[p] = append(out[p], [2]string{s[0], pulisci(s[1])})
		}
	}
	return out, nil
}

// leggi dà le voci del file. Se è rovinato lo lascia di fianco, con «.rotto», e riparte da vuoto.
func leggi(file string) ([]Voce, error) {
	b, err := os.ReadFile(file)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var a archivio
	if json.Unmarshal(b, &a) != nil {
		return nil, os.Rename(file, file+".rotto")
	}
	var voci []Voce
	for _, x := range a.Voci {
		// Una voce che la pagina non saprebbe disegnare si perde da sola.
		if x.Stelle, err = valide(x.Stelle); err == nil && !x.Quando.IsZero() {
			voci = append(voci, x)
		}
	}
	return voci, nil
}

// Aggiungi scrive v in dir, al posto della voce della stessa analisi se c'è già, e toglie quelle vecchie. Dà le analisi
// della stessa rete, dalla più vecchia.
//
// shortcut: due Polaris che finiscono un'analisi nello stesso istante possono perdere una voce; se conta, serve un lucchetto sul file.
func Aggiungi(dir string, v Voce, adesso time.Time) ([]Voce, error) {
	if dir == "" {
		return nil, errors.New("non trovo la cartella dei dati di Polaris")
	}
	stelle, err := valide(v.Stelle)
	if err != nil {
		return nil, err
	}
	v.Stelle = stelle
	mu.Lock()
	defer mu.Unlock()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	file := filepath.Join(dir, nomeFile)
	voci, err := leggi(file)
	if err != nil {
		return nil, err
	}
	voci = slices.DeleteFunc(voci, func(x Voce) bool { return x.Rete == v.Rete && x.Quando.Equal(v.Quando) })
	// Fuori dai 60 giorni, o nel futuro, si toglie solo se le altre sono almeno altrettante: se sono quasi tutte fuori è
	// l'orologio del PC che sbaglia (o il PC è rimasto fermo due mesi), e a dargli retta si perderebbe tutto.
	buone := slices.DeleteFunc(slices.Clone(voci), func(x Voce) bool {
		eta := adesso.Sub(x.Quando)
		return eta > durata || eta < -24*time.Hour
	})
	if 2*len(buone) >= len(voci) {
		voci = buone
	}
	voci = append(voci, v)
	slices.SortStableFunc(voci, func(a, b Voce) int { return a.Quando.Compare(b.Quando) })
	voci = voci[max(0, len(voci)-massimo):]
	b, err := json.Marshal(archivio{voci})
	if err != nil {
		return nil, err
	}
	if err := formato.ScriviAtomico(file, b); err != nil {
		return nil, err
	}
	return slices.DeleteFunc(voci, func(x Voce) bool { return x.Rete != v.Rete }), nil
}
