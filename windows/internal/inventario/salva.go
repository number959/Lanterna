package inventario

import (
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"lanterna/internal/asset"
)

// Esiti del controllo dei doppioni (spec 6.4).
const (
	EsitoNuovo         = "nuovo"
	EsitoSalvato       = "salvato"
	EsitoStessoSeriale = "stesso-seriale" // hardware uguale, nome diverso
	EsitoStessoNome    = "stesso-nome"    // hardware ignoto, nome uguale, chiave diversa
	EsitoAltroSeriale  = "altro-seriale"  // hardware diverso, nome uguale
)

// ErrCambiato: tra il controllo e l'OK l'inventario è cambiato.
var ErrCambiato = errors.New("nel frattempo l'inventario è cambiato: controlla di nuovo prima di salvare")

// Controllo è l'esito del confronto del PC di adesso con quelli salvati.
type Controllo struct {
	Esito string `json:"esito"`
	Altro *Riga  `json:"altro"` // il PC salvato trovato (nil per «nuovo»)
	Nomi  Nomi   `json:"nomi"`  // valori iniziali: nomi salvati per «salvato», nome iniziale altrimenti
}

// Salvataggio è l'OK del tecnico nel dialogo del PC.
type Salvataggio struct {
	Asset       *asset.Asset
	Scan        json.RawMessage
	Versione    string
	Esito       string // quello visto dal tecnico
	Altro       string // id del PC visto ("" per «nuovo»)
	Sostituisci bool   // per gli esiti con scelta: true = «Sì, sostituiscilo»
	Nomi        Nomi
	Motore      Motore // nil: niente riassunto né documento
}

// Salvato dice cosa ha scritto l'OK. Avviso dice cosa non è riuscito dopo il
// salvataggio del file del PC, che resta valido.
type Salvato struct {
	ID      string `json:"id"`
	Nome    string `json:"nome"`
	Salvato string `json:"salvato"`
	Avviso  string `json:"avviso"`
	// SenzaNomi: nomi.json non si è scritto, e i nomi dell'OK sono ancora da salvare.
	SenzaNomi bool `json:"senzaNomi,omitempty"`
}

// Avviso è l'errore di quello che non riesce dopo la scrittura chiesta dal
// tecnico, che resta valida: chi chiama non la ripete e mostra il messaggio
// come avviso, come Salvato.Avviso.
type Avviso string

func (e Avviso) Error() string { return string(e) }

const cartellaDocumenti = "Documenti"

// spostaVecchio sposta in Vecchi\ file e documento del PC sostituito; i test
// la sostituiscono per simulare un'interruzione.
var spostaVecchio = rinomina

// Controlla confronta il PC di adesso con quelli salvati nella struttura dir.
func Controlla(dir string, a *asset.Asset) (Controllo, error) {
	c, err := preparato(a)
	if err != nil {
		return Controllo{}, err
	}
	mu.Lock()
	defer mu.Unlock()
	ctl, _, err := controlla(dir, c)
	return ctl, err
}

// Salva scrive il PC dopo l'OK del tecnico (spec 6.5): file del PC con il
// riassunto, nomi.json, documento e aggiornato in inventario.json.
func Salva(dir string, r Salvataggio) (Salvato, error) {
	c, err := preparato(r.Asset)
	if err != nil {
		return Salvato{}, err
	}
	nomi, err := ControllaNomi(r.Nomi)
	if err != nil {
		return Salvato{}, err
	}
	// Il motore è lento: lavora prima del blocco.
	var avvisi []string
	rias, html, err := riassunto(r.Motore, r.Scan, r.Versione, time.Now().Format(formatoAlle))
	if err != nil {
		avvisi = append(avvisi, "Riassunto e documento del PC non creati: "+err.Error())
	}

	mu.Lock()
	defer mu.Unlock()
	ctl, trovato, err := controlla(dir, c)
	if err != nil {
		return Salvato{}, err
	}
	if ctl.Esito != r.Esito || idDi(ctl.Altro) != r.Altro {
		return Salvato{}, ErrCambiato
	}
	files, err := elenca(dir, cartellaPC, idValido)
	if err != nil {
		return Salvato{}, err
	}
	sostituisci := ctl.Esito != EsitoNuovo && ctl.Esito != EsitoSalvato && r.Sostituisci
	id := idLibero(idPC(c.NomeComputer, asset.Chiave(c)), files)
	if ctl.Esito == EsitoSalvato {
		id = trovato.ID
		asset.UnisciMancanti(c, trovato.Asset)
	}

	salvato := adesso()
	if err := os.MkdirAll(filepath.Join(dir, cartellaPC), 0o755); err != nil {
		return Salvato{}, nonScrivibile(err)
	}
	f := filePC{Schema: Schema, ID: id, Chiave: asset.Chiave(c), Salvato: salvato, Polaris: r.Versione, Asset: c,
		Riassunto: rias, Scan: r.Scan}
	if err := scriviJSON(filepath.Join(dir, cartellaPC, id+".json"), f); err != nil {
		return Salvato{}, err
	}

	// Da qui il PC è salvato: quello che non riesce diventa un avviso.
	n, err := leggiNomi(dir)
	if err == nil {
		n.PC[id] = nomi
		if sostituisci {
			delete(n.PC, trovato.ID)
		}
		err = scriviJSON(filepath.Join(dir, fileNomi), n)
	}
	if err != nil {
		avvisi = append(avvisi, "Nomi non salvati: "+err.Error())
	}
	if html != nil {
		if e := scriviDocumento(dir, id, html); e != nil {
			avvisi = append(avvisi, "Documento del PC non scritto: "+e.Error())
		}
	}
	// Senza nomi.json scritto, il PC vecchio resta: al massimo un doppione.
	if sostituisci && err == nil {
		if e := spostaInVecchi(dir, trovato.ID); e != nil {
			avvisi = append(avvisi, e.Error())
		}
	}
	if e := segnaAggiornato(dir, salvato); e != nil {
		avvisi = append(avvisi, e.Error())
	}
	return Salvato{ID: id, Nome: nomi.Nome, Salvato: salvato, Avviso: strings.Join(avvisi, "; "), SenzaNomi: err != nil}, nil
}

// ImpostaNomi cambia i nomi di più PC con una sola scrittura di nomi.json. Se
// un testo non vale o un PC non c'è, non scrive niente; se dopo nomi.json non
// si aggiorna inventario.json, dà un Avviso.
func ImpostaNomi(dir string, modifiche map[string]Nomi) error {
	if len(modifiche) == 0 {
		return nil
	}
	ids := slices.Sorted(maps.Keys(modifiche))
	controllati := make(map[string]Nomi, len(ids))
	for _, id := range ids {
		v, err := ControllaNomi(modifiche[id])
		if err != nil {
			return err
		}
		controllati[id] = v
	}
	mu.Lock()
	defer mu.Unlock()
	if !attivo(dir) {
		return ErrNonAttivo
	}
	files, err := elenca(dir, cartellaPC, idValido)
	if err != nil {
		return err
	}
	for _, id := range ids {
		if !slices.ContainsFunc(files, func(f file) bool { return f.nome == id }) {
			return ErrSconosciuto
		}
	}
	n, err := leggiNomi(dir)
	if err != nil {
		return err
	}
	maps.Copy(n.PC, controllati)
	if err := scriviJSON(filepath.Join(dir, fileNomi), n); err != nil {
		return err
	}
	return segnaAggiornato(dir, adesso())
}

// Etichette delle parti dell'asset (chiavi di asset.Errori), nell'ordine del dialogo.
var etichette = []struct{ chiave, testo string }{
	{"computer", "utente e modello"}, {"uuid", "UUID"}, {"bios", "numero di serie"}, {"schedaMadre", "scheda madre"},
	{"processore", "processore"}, {"ram", "RAM"}, {"dischi", "dischi"}, {"monitor", "monitor"},
	{"sistema", "sistema operativo"}, {"versione", "versione di Windows"}, {"antivirus", "antivirus"},
	{"collegamento", "tipo di collegamento"}, {"rete", "rete"}, {"stampanti", "stampanti"},
	{"ipStampanti", "IP delle stampanti"}, {"condivisioni", "cartelle condivise"}, {"unitaRete", "unità di rete"},
	{"profili", "profili"}, {"programmi", "programmi"}, {"attivazione", "attivazione"},
}

// PartiNonLette dà i nomi delle parti che la lettura non ha letto; le chiavi
// sconosciute vanno in fondo, così come sono.
func PartiNonLette(a *asset.Asset) []string {
	out := []string{}
	if a == nil {
		return out
	}
	resto := maps.Clone(a.Errori)
	for _, e := range etichette {
		if _, ok := a.Errori[e.chiave]; ok {
			out = append(out, e.testo)
			delete(resto, e.chiave)
		}
	}
	return append(out, slices.Sorted(maps.Keys(resto))...)
}

// preparato copia l'asset e, se manca, ci mette il nome del computer dato dal
// sistema. La copia lascia intatta la lettura del server.
func preparato(a *asset.Asset) (*asset.Asset, error) {
	if a == nil {
		return nil, errors.New("dati del PC mancanti")
	}
	c := *a
	if c.NomeComputer == "" {
		c.NomeComputer, _ = os.Hostname()
	}
	if idPC(c.NomeComputer, asset.Chiave(&c)) == "" {
		return nil, errors.New("non riesco a identificare questo PC: nome del computer non letto")
	}
	return &c, nil
}

// controlla fa il confronto di 6.4 e dà anche il PC trovato. Va chiamata con
// mu preso. nomi.json rovinato non ferma il controllo: valgono i nomi iniziali.
func controlla(dir string, c *asset.Asset) (Controllo, *pc, error) {
	if !attivo(dir) {
		return Controllo{}, nil, ErrNonAttivo
	}
	files, err := elenca(dir, cartellaPC, idValido)
	if err != nil {
		return Controllo{}, nil, err
	}
	pcs, err := leggiPCs(files)
	if err != nil {
		return Controllo{}, nil, err
	}
	n, _ := leggiNomi(dir)
	var trovato *pc
	riga, esito := 0, EsitoNuovo
	for i := range pcs {
		r, e := confronta(c, pcs[i].Asset)
		if r > 0 && (trovato == nil || r < riga || r == riga && ora(pcs[i].Salvato).After(ora(trovato.Salvato))) {
			trovato, riga, esito = &pcs[i], r, e
		}
	}
	ctl := Controllo{Esito: esito, Nomi: Nomi{Nome: nomeIniziale(c, idPC(c.NomeComputer, asset.Chiave(c)))}}
	if trovato != nil {
		r := rigaDi(*trovato, n)
		ctl.Altro = &r
		if esito == EsitoSalvato {
			ctl.Nomi = nomiDi(*trovato, n)
		}
	}
	return ctl, trovato, nil
}

// Confronto dell'hardware di due PC.
const (
	ignoto = iota
	uguale
	diverso
)

// confronta dà la riga della tabella di 6.4 che vale per il PC salvato s (da
// 1 a 5, la prima vince) con il suo esito; 0 se è un PC nuovo. Il MAC non
// conta: dock e adattatori USB lo condividono tra PC diversi.
func confronta(c, s *asset.Asset) (int, string) {
	nome := c.NomeComputer != "" && strings.EqualFold(c.NomeComputer, s.NomeComputer)
	chiave := asset.Chiave(c)
	switch hw := hardware(c, s); {
	case hw == uguale && nome:
		return 1, EsitoSalvato
	case hw == uguale:
		return 2, EsitoStessoSeriale
	case hw == ignoto && nome && chiave != "" && chiave == asset.Chiave(s):
		return 3, EsitoSalvato
	case hw == ignoto && nome:
		return 4, EsitoStessoNome
	case hw == diverso && nome:
		return 5, EsitoAltroSeriale
	}
	return 0, EsitoNuovo
}

// hardware è «uguale» con UUID valido o numero di serie uguali; «diverso» se
// uno dei due dati c'è su tutti e due i PC con valori diversi.
func hardware(c, s *asset.Asset) int {
	uc, us := uuidValido(c.UUID), uuidValido(s.UUID)
	nc, ns := asset.NumeroDiSerie(c.Seriale), asset.NumeroDiSerie(s.Seriale)
	switch {
	case uc != "" && uc == us, nc != "" && nc == ns:
		return uguale
	case uc != "" && us != "", nc != "" && ns != "":
		return diverso
	}
	return ignoto
}

// uuidValido dà l'UUID in maiuscolo se identifica il PC, altrimenti "".
func uuidValido(u string) string {
	if !asset.UUIDValido(u) {
		return ""
	}
	return strings.ToUpper(asset.Seriale(u))
}

func idDi(r *Riga) string {
	if r == nil {
		return ""
	}
	return r.ID
}

// idLibero dà base, o base con «_2», «_3»... se il file c'è già (anche con
// altre maiuscole: su Windows è lo stesso file), entro i 100 caratteri.
func idLibero(base string, files []file) string {
	usato := func(id string) bool {
		return slices.ContainsFunc(files, func(f file) bool { return strings.EqualFold(f.nome, id) })
	}
	id := base
	for i := 2; usato(id); i++ {
		s := fmt.Sprintf("_%d", i)
		id = base[:min(len(base), 100-len(s))] + s
	}
	return id
}

// riassunto chiede al motore riassunto e documento stampabile dell'analisi;
// generato è la data del documento.
func riassunto(m Motore, scan json.RawMessage, versione, generato string) (*Riassunto, []byte, error) {
	if m == nil {
		return nil, nil, errSenzaMotore
	}
	b, err := m.Riassunto(scan, versione, generato)
	if err != nil {
		return nil, nil, err
	}
	var x struct {
		Riassunto *Riassunto `json:"riassunto"`
		HTML      string     `json:"html"`
	}
	if err := json.Unmarshal(b, &x); err != nil {
		return nil, nil, err
	}
	if x.Riassunto == nil || x.HTML == "" {
		return nil, nil, errors.New("risposta del motore incompleta")
	}
	return x.Riassunto, []byte(x.HTML), nil
}

// scriviDocumento scrive Documenti\<id>.html. Va chiamata con mu preso.
func scriviDocumento(dir, id string, html []byte) error {
	d := filepath.Join(dir, cartellaDocumenti)
	if err := os.MkdirAll(d, 0o755); err != nil {
		return nonScrivibile(err)
	}
	return scriviFile(filepath.Join(d, id+".html"), html)
}

// spostaInVecchi sposta file e documento del PC id in Vecchi\PC\ e
// Vecchi\Documenti\, con data e ora nel nome; se uno non si sposta, l'errore
// dice quale è rimasto e dove spostarlo. Va chiamata con mu preso.
func spostaInVecchi(dir, id string) error {
	quando := time.Now().Format("20060102-150405")
	for _, p := range []struct{ cartella, est, cosa string }{
		{cartellaPC, ".json", "Il PC sostituito"}, {cartellaDocumenti, ".html", "Il documento del PC sostituito"},
	} {
		da := filepath.Join(dir, p.cartella, id+p.est)
		if _, err := os.Stat(da); errors.Is(err, os.ErrNotExist) && p.cartella == cartellaDocumenti {
			continue // PC senza documento
		}
		v := filepath.Join(dir, "Vecchi", p.cartella)
		err := os.MkdirAll(v, 0o755)
		if err == nil {
			err = spostaVecchio(da, filepath.Join(v, id+"-"+quando+p.est))
			dimentica(da)
			scritture++
		}
		if err != nil {
			return fmt.Errorf("%s è rimasto nella cartella %s (%v): spostalo a mano in Vecchi\\%s", p.cosa, p.cartella, senzaPercorso(err), p.cartella)
		}
	}
	return nil
}

// segnaAggiornato scrive in inventario.json l'ora dell'ultima scrittura (OK del
// PC, nomi, scansione); se non ci riesce dà un Avviso, perché si chiama dopo
// quella scrittura, che resta valida. Va chiamata con mu preso.
func segnaAggiornato(dir, quando string) error {
	inf, err := leggiInfo(dir)
	if err == nil {
		inf.Aggiornato = quando
		err = scriviJSON(filepath.Join(dir, fileInfo), inf)
	}
	if err != nil {
		return Avviso("Data di aggiornamento della struttura non scritta: " + err.Error())
	}
	return nil
}
