// Package inventario tiene la cartella dell'inventario tecnico accanto a
// Polaris.exe, cioè sulla penna. Ogni struttura (clinica, studio) ha la sua
// cartella; l'inventario della prima consegna resta nella radice di
// Inventario e compare come le altre strutture (Radice):
//
//	<struttura>\inventario.json      nome della struttura, creazione e ultimo aggiornamento
//	<struttura>\nomi.json            nome postazione, stanza, utente e note di ogni PC
//	<struttura>\PC\<id>.json         dati del PC (asset, con seriali e nome utente), analisi (scan) e riassunto
//	<struttura>\Rete\*.json          scansioni della rete confermate
//	<struttura>\Documenti\<id>.html  documento stampabile di ogni PC
//	<struttura>\Vecchi\              PC sostituiti e vecchi Excel
//	<struttura>\Inventario <cartella>.xlsx  l'Excel
//
// I nomi dei file e delle cartelle li decide questo pacchetto: dal client
// arrivano solo testi controllati e identificativi che si cercano tra i file
// esistenti. Ogni scrittura passa da un file temporaneo nella stessa cartella,
// poi rinominato.
package inventario

import (
	"bytes"
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"lanterna/internal/asset"
)

// Schema è la versione del formato dei file.
const Schema = 1

const (
	fileInfo     = "inventario.json"
	fileNomi     = "nomi.json"
	cartellaPC   = "PC"
	cartellaRete = "Rete"
)

// Limiti dei testi del tecnico, in caratteri.
const (
	maxStruttura = 80
	maxNome      = 40
	maxStanza    = 40
	maxUtente    = 64
	maxNote      = 500
)

var (
	ErrNonAttivo   = errors.New("nessun inventario scelto: scegli o crea una struttura dalla pagina Inventario tecnico")
	ErrSconosciuto = errors.New("PC non trovato nell'inventario")
)

// TestoNonValido è un testo del tecnico che non rispetta le regole; il
// messaggio dice quale e perché.
type TestoNonValido string

func (e TestoNonValido) Error() string { return string(e) }

// Stato è lo stato di una struttura.
type Stato struct {
	Struttura  string           `json:"struttura"`
	Creato     string           `json:"creato"`
	Aggiornato string           `json:"aggiornato"` // se manca in inventario.json vale creato
	Cartella   string           `json:"cartella"`
	Errore     string           `json:"errore"`
	PC         []Riga           `json:"pc"`
	Scansioni  int              `json:"scansioni"` // file Rete\*.json
	Ultima     *UltimaScansione `json:"ultima"`    // la scansione più recente; nil senza scansioni
	Firma      string           `json:"firma"`     // cambia quando cambia un file di PC\, Rete\ o nomi.json
	// FirmaScansioni cambia solo quando cambiano i file Rete\: il numero dei
	// dispositivi della mappa vale finché resta uguale.
	FirmaScansioni string `json:"firmaScansioni"`
}

// UltimaScansione è la scansione della rete salvata più di recente.
type UltimaScansione struct {
	Salvato      string `json:"salvato"`
	NomeComputer string `json:"nomeComputer"`
}

// Riga è un PC salvato.
type Riga struct {
	ID             string `json:"id"`
	Nome           string `json:"nome"`
	Stanza         string `json:"stanza"`
	Utente         string `json:"utente"` // vuoto: vale l'utente rilevato
	UtenteRilevato string `json:"utenteRilevato"`
	Note           string `json:"note"`
	NomeComputer   string `json:"nomeComputer"`
	Produttore     string `json:"produttore"`
	Modello        string `json:"modello"`
	Seriale        string `json:"seriale"`
	Salvato        string `json:"salvato"`
	Corrente       bool   `json:"corrente"`
}

// Nomi sono i testi del tecnico per un PC. Utente vuoto vuol dire «l'utente
// rilevato» (asset.utente).
type Nomi struct {
	Nome   string `json:"nome"`
	Stanza string `json:"stanza"`
	Utente string `json:"utente"`
	Note   string `json:"note"`
}

type info struct {
	Schema     int    `json:"schema"`
	Struttura  string `json:"struttura"`
	Creato     string `json:"creato"`
	Aggiornato string `json:"aggiornato,omitempty"` // a ogni scrittura riuscita: OK del PC, «Salva le modifiche», OK della scansione
}

type tuttiNomi struct {
	Schema int             `json:"schema"`
	PC     map[string]Nomi `json:"pc"`
}

// filePC è il file di un PC. Per leggerlo basta pc: scan non serve.
type filePC struct {
	Schema    int             `json:"schema"`
	ID        string          `json:"id"`
	Chiave    string          `json:"chiave"`
	Salvato   string          `json:"salvato"`
	Polaris   string          `json:"polaris"`
	Asset     *asset.Asset    `json:"asset"`
	Riassunto *Riassunto      `json:"riassunto,omitempty"`
	Scan      json.RawMessage `json:"scan,omitempty"`
}

// pc è un PC salvato come lo tiene la cache: il file senza l'analisi, più
// l'identità di rete ricavata dall'analisi.
type pc struct {
	ID        string
	Salvato   string
	Chiave    string
	Polaris   string
	Asset     *asset.Asset
	Riassunto *Riassunto // dal file, o calcolato in memoria per l'Excel
	HaScan    bool       // il file ha l'analisi
	MAC       []string   // MAC delle schede e dell'asset, minuscoli con i due punti
	IPv4      []string   // IPv4 delle schede, in CIDR
}

// mu mette in fila letture e scritture delle cartelle e protegge la cache: il
// server le usa da più richieste insieme, e su Windows un file aperto in
// lettura non si può sostituire.
var mu sync.Mutex

var reID = regexp.MustCompile(`^[A-Za-z0-9_-]{1,100}$`)

// Dir è la cartella Inventario accanto all'eseguibile di Polaris; vuota se il
// percorso dell'eseguibile non si legge.
func Dir() string {
	exe, err := os.Executable()
	if err != nil {
		return ""
	}
	if p, err := filepath.EvalSymlinks(exe); err == nil {
		exe = p
	}
	return filepath.Join(filepath.Dir(exe), "Inventario")
}

// attivo dice se la cartella è una struttura (ha inventario.json).
func attivo(dir string) bool {
	_, err := os.Stat(filepath.Join(dir, fileInfo))
	return err == nil
}

// ControllaNomi applica le regole dei testi del tecnico: nome da 1 a 40
// caratteri, stanza fino a 40, utente fino a 64, note fino a 500.
func ControllaNomi(v Nomi) (Nomi, error) {
	var err error
	if v.Nome, err = testo(v.Nome, "Nome postazione", maxNome, true); err != nil {
		return v, err
	}
	if v.Nome == "" {
		return v, TestoNonValido("Scrivi il nome della postazione")
	}
	if v.Stanza, err = testo(v.Stanza, "Stanza", maxStanza, true); err != nil {
		return v, err
	}
	if v.Utente, err = testo(v.Utente, "Utente", maxUtente, true); err != nil {
		return v, err
	}
	v.Note, err = testo(v.Note, "Note", maxNote, false)
	return v, err
}

// testo applica le regole di survey.Room: niente caratteri di controllo, al
// massimo max caratteri e, con compatta, spazi ripetuti ridotti a uno.
func testo(s, campo string, max int, compatta bool) (string, error) {
	if compatta {
		s = strings.Join(strings.Fields(s), " ")
	}
	for _, r := range s {
		if unicode.IsControl(r) || r == utf8.RuneError {
			return "", TestoNonValido(campo + ": caratteri non validi (a capo, tabulazioni o caratteri di controllo)")
		}
	}
	if utf8.RuneCountInString(s) > max {
		return "", TestoNonValido(fmt.Sprintf("%s: al massimo %d caratteri", campo, max))
	}
	return s, nil
}

// nomeIniziale: la descrizione del PC in Windows, se è un nome valido,
// altrimenti il nome del computer.
func nomeIniziale(a *asset.Asset, id string) string {
	for _, s := range []string{a.Descrizione, a.NomeComputer} {
		if n, err := testo(s, "", maxNome, true); err == nil && n != "" {
			return n
		}
	}
	return id[:min(len(id), maxNome)]
}

// idPC è il nome del file del PC: «<nome computer>_<chiave>» con solo lettere,
// cifre, - e _ (il resto diventa -), al massimo 100 caratteri.
func idPC(nome, chiave string) string {
	s := nome
	if chiave != "" {
		s += "_" + chiave
	}
	s = strings.Map(func(r rune) rune {
		if r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-' || r == '_' {
			return r
		}
		return '-'
	}, s)
	return s[:min(len(s), 100)]
}

// Leggi dà lo stato della struttura nella cartella dir. Legge dalla cache:
// si rileggono solo i file cambiati.
func Leggi(dir string) Stato {
	st := Stato{Cartella: dir, PC: []Riga{}}
	mu.Lock()
	defer mu.Unlock()
	errore := func(err error) {
		if err != nil && st.Errore == "" {
			st.Errore = err.Error()
		}
	}
	inf, err := leggiInfo(dir)
	if errors.Is(err, fs.ErrNotExist) {
		err = ErrNonAttivo
	}
	errore(err)
	st.Struttura, st.Creato, st.Aggiornato = inf.Struttura, inf.Creato, cmp.Or(inf.Aggiornato, inf.Creato)
	n, errNomi := leggiNomi(dir)
	files, err := elenca(dir, cartellaPC, idValido)
	errore(err)
	pcs, err := leggiPCs(files)
	errore(cmp.Or(errNomi, err))
	for _, p := range pcs {
		st.PC = append(st.PC, rigaDi(p, n))
	}
	rete, err := elenca(dir, cartellaRete, nomeRete)
	errore(err)
	st.Scansioni = len(rete)
	st.Ultima, err = ultima(rete)
	errore(err)
	st.Firma, st.FirmaScansioni = firma(dir, files, rete)
	return st
}

// nomiDi dà i testi del tecnico per il PC, o il nome iniziale se non ne ha.
func nomiDi(p pc, n tuttiNomi) Nomi {
	if v, ok := n.PC[p.ID]; ok {
		return v
	}
	return Nomi{Nome: nomeIniziale(p.Asset, p.ID)}
}

// rigaDi è la riga della tabella per il PC salvato p.
func rigaDi(p pc, n tuttiNomi) Riga {
	v := nomiDi(p, n)
	return Riga{ID: p.ID, Nome: v.Nome, Stanza: v.Stanza, Utente: v.Utente, UtenteRilevato: p.Asset.Utente,
		Note: v.Note, NomeComputer: p.Asset.NomeComputer, Produttore: p.Asset.Produttore, Modello: p.Asset.Modello,
		Seriale: p.Asset.Seriale, Salvato: p.Salvato}
}

// leggiTutti legge nomi.json e i file dei PC, in ordine di identificativo.
// Un file che non si legge si salta, e l'errore lo dice.
func leggiTutti(dir string) ([]pc, tuttiNomi, error) {
	n, errNomi := leggiNomi(dir)
	files, err := elenca(dir, cartellaPC, idValido)
	if err != nil {
		return nil, n, err
	}
	pcs, err := leggiPCs(files)
	return pcs, n, cmp.Or(errNomi, err)
}

// leggiPCs legge i file dei PC, dalla cache. Un file che non si legge si
// salta, e l'errore lo dice.
func leggiPCs(files []file) ([]pc, error) {
	var out []pc
	var err error
	for _, f := range files {
		p, e := leggiPC(f)
		if e != nil {
			if err == nil {
				err = fmt.Errorf("il file PC\\%s.json non si legge (%v): spostalo fuori dalla cartella Inventario e riprova", f.nome, senzaPercorso(e))
			}
			continue
		}
		out = append(out, p)
	}
	return out, err
}

// leggiNomi legge nomi.json (vuoto se non c'è ancora). Se non si legge non
// va riscritto: si perderebbero i nomi dati dal tecnico.
func leggiNomi(dir string) (tuttiNomi, error) {
	n := tuttiNomi{Schema: Schema}
	b, err := os.ReadFile(filepath.Join(dir, fileNomi))
	if err == nil {
		err = json.Unmarshal(bytes.TrimPrefix(b, bom), &n)
	}
	if n.PC == nil {
		n.PC = map[string]Nomi{}
	}
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return n, fmt.Errorf("nomi.json non si legge (%v): i nomi non si possono salvare finché il file non è sistemato", senzaPercorso(err))
	}
	return n, nil
}

func adesso() string { return time.Now().Format(time.RFC3339) }

// scriviJSON scrive v nel file in modo atomico e toglie il file dalla cache.
// Va chiamata con mu preso.
func scriviJSON(path string, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return scriviFile(path, b)
}

// scriviFile scrive i dati nel file in modo atomico e toglie il file dalla
// cache. Va chiamata con mu preso.
func scriviFile(path string, b []byte) error {
	tmp, err := scriviTemp(filepath.Dir(path), b)
	if err == nil {
		if err = rinomina(tmp, path); err != nil {
			os.Remove(tmp)
		}
	}
	dimentica(path)
	scritture++
	if err != nil {
		return nonScrivibile(err)
	}
	return nil
}

// scriviTemp scrive i dati in un file temporaneo della cartella e lo porta
// sul disco: la penna si può togliere appena Polaris dice «Salvato».
func scriviTemp(dir string, b []byte) (string, error) {
	f, err := os.CreateTemp(dir, ".tmp-*")
	if err != nil {
		return "", err
	}
	_, err = f.Write(b)
	if err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		os.Remove(f.Name())
		return "", err
	}
	return f.Name(), nil
}

// rinomina riprova per mezzo secondo: su Windows l'antivirus tiene aperto per
// un attimo il file appena scritto, e la rinomina fallisce.
func rinomina(da, a string) error {
	err := sposta(da, a)
	for i := 0; err != nil && i < 5; i++ {
		time.Sleep(100 * time.Millisecond)
		err = sposta(da, a)
	}
	return err
}

// nonScrivibile spiega un errore di scrittura nella cartella dell'inventario.
func nonScrivibile(err error) error {
	return fmt.Errorf("non riesco a scrivere nella cartella Inventario accanto a Polaris (%v): se Polaris è in una cartella protetta o su un disco in sola lettura, copia la cartella di Polaris sulla penna o in Documenti e avvialo da lì", senzaPercorso(err))
}

// senzaPercorso toglie il percorso dagli errori dei file, già detto nel messaggio.
func senzaPercorso(err error) error {
	var pe *fs.PathError
	var le *os.LinkError
	switch {
	case errors.As(err, &pe):
		return pe.Err
	case errors.As(err, &le):
		return le.Err
	}
	return err
}
