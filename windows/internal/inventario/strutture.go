package inventario

import (
	"cmp"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// Radice è l'identificativo della struttura della prima consegna: i suoi file
// stanno direttamente nella cartella Inventario.
const Radice = "."

// maxCartella è la lunghezza massima del nome della cartella di una struttura,
// in caratteri: i percorsi restano lontani dal limite di 260 (spec 6.1).
const maxCartella = 40

// Struttura è una struttura della cartella Inventario: una sottocartella con
// il suo inventario.json, o la radice per l'inventario della prima consegna.
type Struttura struct {
	ID         string `json:"id"`         // nome della cartella, Radice per la prima consegna
	Nome       string `json:"nome"`       // nome completo, da inventario.json
	Cartella   string `json:"cartella"`   // percorso completo
	PC         int    `json:"pc"`         // file PC\*.json, contati senza aprirli
	Aggiornato string `json:"aggiornato"` // RFC 3339, per l'ordine e la scelta già fatta; se manca vale creato
	Salvato    string `json:"salvato"`    // RFC 3339 dell'ultimo salvataggio vero; vuoto se non ce n'è
	Errore     string `json:"errore"`     // inventario.json illeggibile: non si può scegliere
}

// sconosciuta è un ErrSconosciuto con il suo messaggio: la struttura chiesta
// non è nell'elenco, o non si apre.
type sconosciuta string

func (e sconosciuta) Error() string        { return string(e) }
func (e sconosciuta) Is(target error) bool { return target == ErrSconosciuto }

// Strutture elenca le strutture della cartella Inventario (radice), dalla più
// recente. Senza la cartella dà nil, nil.
func Strutture(radice string) ([]Struttura, error) {
	mu.Lock()
	defer mu.Unlock()
	return strutture(radice)
}

// strutture legge la radice e le sue sottocartelle, a un solo livello: è una
// struttura ogni cartella con inventario.json. Va chiamata con mu preso.
func strutture(radice string) ([]Struttura, error) {
	voci, err := os.ReadDir(radice)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("la cartella Inventario non si legge (%v)", senzaPercorso(err))
	}
	var out []Struttura
	if s, ok := struttura(Radice, radice); ok {
		out = append(out, s)
	}
	for _, v := range voci {
		if v.IsDir() {
			if s, ok := struttura(v.Name(), filepath.Join(radice, v.Name())); ok {
				out = append(out, s)
			}
		}
	}
	slices.SortStableFunc(out, func(a, b Struttura) int { return ora(b.Aggiornato).Compare(ora(a.Aggiornato)) })
	return out, nil
}

// struttura descrive la cartella dir; ok è falso se non ha inventario.json.
func struttura(id, dir string) (s Struttura, ok bool) {
	s = Struttura{ID: id, Nome: filepath.Base(dir), Cartella: dir}
	inf, err := leggiInfo(dir)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return s, false
	case err != nil:
		s.Errore = err.Error()
		return s, true
	}
	if inf.Struttura != "" {
		s.Nome = inf.Struttura
	}
	s.Aggiornato, s.Salvato = cmp.Or(inf.Aggiornato, inf.Creato), inf.Aggiornato
	pcs, _ := elenca(dir, cartellaPC, idValido)
	s.PC = len(pcs)
	return s, true
}

// NuovaStruttura crea la cartella di una struttura nuova, e Inventario se
// manca, con il solo inventario.json: è un'azione esplicita del tecnico.
func NuovaStruttura(radice, nome string) (Struttura, error) {
	n, err := testo(nome, "Nome della struttura", maxStruttura, true)
	if err != nil {
		return Struttura{}, err
	}
	if n == "" {
		return Struttura{}, TestoNonValido("indica il nome della struttura, per esempio Clinica Rossi")
	}
	mu.Lock()
	defer mu.Unlock()
	// Prima la cartella: con un file nel percorso Windows dice «non trovato» e
	// Linux «non è una cartella»; così l'errore è lo stesso.
	if err := os.MkdirAll(radice, 0o755); err != nil {
		return Struttura{}, nonScrivibile(err)
	}
	elenco, err := strutture(radice)
	if err != nil {
		return Struttura{}, err
	}
	excelRadice := "" // l'Excel della radice si chiama «Inventario <excelRadice>.xlsx»
	for _, s := range elenco {
		if s.Errore == "" && strings.EqualFold(strings.Join(strings.Fields(s.Nome), " "), n) {
			return Struttura{}, TestoNonValido(fmt.Sprintf("C'è già la struttura «%s»: sceglila dall'elenco", s.Nome))
		}
		if s.ID == Radice && s.Errore == "" {
			excelRadice = NomeCartella(s.Nome)
		}
	}
	voci, err := os.ReadDir(radice)
	if err != nil {
		return Struttura{}, nonScrivibile(err)
	}
	// Una cartella che darebbe all'Excel il nome di quello della radice conta
	// come occupata: Excel non apre insieme due file con lo stesso nome (6.1).
	base := NomeCartella(n)
	cartella := base
	for i := 2; occupato(voci, cartella) || strings.EqualFold(cartella, excelRadice); i++ {
		cartella = fmt.Sprintf("%s (%d)", base, i)
	}
	dir := filepath.Join(radice, cartella)
	if err := os.Mkdir(dir, 0o755); err != nil {
		return Struttura{}, nonScrivibile(err)
	}
	creato := adesso()
	if err := scriviJSON(filepath.Join(dir, fileInfo), info{Schema: Schema, Struttura: n, Creato: creato}); err != nil {
		os.Remove(dir)
		return Struttura{}, err
	}
	return Struttura{ID: cartella, Nome: n, Cartella: dir, Aggiornato: creato}, nil
}

// occupato dice se nella cartella c'è già qualcosa che si chiama nome, senza
// distinguere maiuscole e minuscole, come Windows.
func occupato(voci []fs.DirEntry, nome string) bool {
	return slices.ContainsFunc(voci, func(v fs.DirEntry) bool { return strings.EqualFold(v.Name(), nome) })
}

// Trova dà la struttura con l'identificativo id, cercandola nell'elenco: mai
// un percorso costruito con quello che arriva dal client. Una struttura che
// non c'è, o che non si apre, dà ErrSconosciuto.
func Trova(radice, id string) (Struttura, error) {
	mu.Lock()
	defer mu.Unlock()
	elenco, err := strutture(radice)
	if err != nil {
		return Struttura{}, err
	}
	for _, s := range elenco {
		if s.ID != id {
			continue
		}
		if s.Errore != "" {
			return Struttura{}, sconosciuta(fmt.Sprintf("la struttura «%s» non si apre: %s", s.Nome, s.Errore))
		}
		return s, nil
	}
	return Struttura{}, sconosciuta("struttura non trovata nella cartella Inventario: ricarica la pagina e sceglila dall'elenco")
}

// riservati sono i nomi che Windows non accetta per un file o una cartella,
// anche con spazi e un'estensione dopo (Windows 10), e quelli delle
// sottocartelle di una struttura. Gli apici ¹ ² ³ contano come cifre; CONIN$ e
// CONOUT$ aprono la console (come isReservedName di Go).
var riservati = regexp.MustCompile(`(?i)^((con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$) *(\..*)?|pc|rete|documenti|foto|vecchi)$`)

// NomeCartella fa del nome di una struttura un nome di cartella valido su
// Windows (spec 6.1). Il « (2)» dei doppioni lo aggiunge NuovaStruttura.
func NomeCartella(nome string) string {
	s := pulisciNome(nome)
	switch {
	case s == "":
		return "Struttura"
	case riservati.MatchString(s):
		return "Struttura " + s
	}
	return s
}

// pulisciNome toglie da un nome i caratteri che Windows non accetta nei nomi
// dei file (diventano -), gli spazi ripetuti, gli spazi e i punti in fondo, e
// lo accorcia a 40 caratteri.
func pulisciNome(nome string) string {
	s := strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || r == utf8.RuneError || strings.ContainsRune(`<>:"/\|?*`, r) {
			return '-'
		}
		return r
	}, nome)
	s = strings.TrimRight(strings.Join(strings.Fields(s), " "), " .")
	if r := []rune(s); len(r) > maxCartella {
		s = strings.TrimRight(string(r[:maxCartella]), " .")
	}
	return s
}

// ora legge un'ora RFC 3339; zero se non si legge.
func ora(s string) time.Time {
	t, _ := time.Parse(time.RFC3339, s)
	return t
}
