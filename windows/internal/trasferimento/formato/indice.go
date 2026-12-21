package formato

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// Indice è SalvaDati_indice.json: dice al ritorno da dove veniva ogni cartella
// della copia. Niente SID né numeri di serie.
type Indice struct {
	Formato int            `json:"formato"` // 1
	PC      string         `json:"pc"`
	Data    time.Time      `json:"data"`
	Profili []Profilo      `json:"profili"`
	Radici  []Radice       `json:"radici"`
	Zone    map[string]int `json:"zone,omitempty"` // rel con "/" → ZoneId
}

// Profilo è un profilo utente del PC vecchio.
type Profilo struct {
	Nome     string            `json:"nome"`                   // nome della cartella del profilo
	Percorso string            `json:"percorso"`               // C:\Users\mario
	Note     map[string]string `json:"cartelleNote,omitempty"` // "Documents" → percorso vero
	OneDrive string            `json:"oneDrive,omitempty"`
	Attuale  bool              `json:"attuale,omitempty"`
}

// Radice è una cartella copiata.
type Radice struct {
	Percorso      string `json:"percorso"`               // percorso originale di Windows
	Rel           string `json:"rel"`                    // nella copia, con "/"
	Unita         string `json:"unita"`                  // "C:" oppure "\\server\condivisione"
	TipoUnita     string `json:"tipoUnita"`              // "fisso", "rimovibile", "rete", "ram"
	CartellaNota  string `json:"cartellaNota,omitempty"` // Desktop, Documents, Downloads, Pictures, Music, Videos, Favorites
	Profilo       string `json:"profilo,omitempty"`
	Reindirizzata bool   `json:"reindirizzata,omitempty"`
	InOneDrive    bool   `json:"inOneDrive,omitempty"`
}

// ScriviIndice scrive l'indice nella cartella della copia, senza mai
// lasciarlo a metà.
func ScriviIndice(dir string, i *Indice) error {
	dati, err := json.MarshalIndent(i, "", "  ")
	if err != nil {
		return err
	}
	return ScriviAtomico(filepath.Join(dir, NomeIndice), append(dati, '\n'))
}

// LeggiIndice legge l'indice di una copia. Le copie del vecchio Vega e
// dell'ISO non ce l'hanno: allora l'errore è fs.ErrNotExist.
func LeggiIndice(dir string) (*Indice, error) {
	dati, err := os.ReadFile(filepath.Join(dir, NomeIndice))
	if err != nil {
		return nil, err
	}
	var i Indice
	if err := json.Unmarshal(dati, &i); err != nil {
		return nil, fmt.Errorf("%s: %w", NomeIndice, err)
	}
	return &i, nil
}

// RelNellaCopia è il posto di una cartella di Windows nella copia: la lettera
// dell'unità e poi il percorso (C:\Users\mario → C/Users/mario), «Rete» per le
// cartelle di rete. «R» per i percorsi di Linux serve solo ai test.
func RelNellaCopia(percorso string) string {
	p := strings.ReplaceAll(percorso, `\`, "/")
	if strings.HasPrefix(p, "//?/") || strings.HasPrefix(p, "//./") {
		p = p[4:]
		if len(p) >= 4 && strings.EqualFold(p[:4], "UNC/") {
			p = "//" + p[4:]
		}
	}
	switch {
	case strings.HasPrefix(p, "//"):
		p = "Rete/" + p[2:]
	case len(p) >= 2 && p[1] == ':':
		p = strings.ToUpper(p[:1]) + "/" + strings.TrimLeft(p[2:], "/")
	default:
		p = "R/" + strings.TrimLeft(p, "/")
	}
	return strings.TrimRight(p, "/")
}
