// Package sistema raccoglie le chiamate a Windows del trasferimento dati:
// unità, lettura dei file anche quando sono in uso, date, attributi,
// contrassegno «scaricato da Internet», cartelle note, processi. Fuori da
// Windows ci sono ripieghi semplici, che servono ai test.
package sistema

import (
	"errors"
	"strings"
)

// Attributi dei file di Windows usati dalla copia.
const (
	AttrSolaLettura = 0x1
	AttrNascosto    = 0x2
	AttrSistema     = 0x4
	AttrDirectory   = 0x10
	AttrCifrato     = 0x4000
	AttrSoloOnline  = 0x441000 // OFFLINE | RECALL_ON_OPEN | RECALL_ON_DATA_ACCESS
)

var (
	ErrNonDisponibile = errors.New("non disponibile su questo sistema")
	ErrRifiutato      = errors.New("Windows non ha dato il permesso")
)

// Unita è un'unità di Windows (disco, penna, cartella di rete).
type Unita struct {
	Radice     string `json:"radice"` // "E:\"
	Etichetta  string `json:"etichetta"`
	Tipo       string `json:"tipo"`    // "rimovibile", "fisso", "rete", "ram", "cd", "assente", "altro"
	FS         string `json:"fs"`      // "NTFS", "exFAT", "FAT32"…
	Cluster    int64  `json:"cluster"` // byte per blocco; 0 = non noto
	Libero     int64  `json:"libero"`
	Totale     int64  `json:"totale"`
	Sistema    bool   `json:"sistema"`    // disco di Windows
	DiPartenza bool   `json:"diPartenza"` // unità di Polaris.exe
	Errore     string `json:"errore,omitempty"`
}

// Modo dice come aprire un file da copiare.
type Modo struct{ Backup bool }

// PercorsoLungo aggiunge a un percorso assoluto di Windows il prefisso \\?\
// (\\?\UNC\ per le cartelle di rete), così vale anche oltre i 260 caratteri.
// Con il prefisso Windows non converte più «/» in «\»: lo fa questa funzione.
// I percorsi relativi e quelli che hanno già il prefisso restano uguali.
func PercorsoLungo(p string) string {
	q := strings.ReplaceAll(p, "/", `\`)
	switch {
	case strings.HasPrefix(q, `\\?\`) || strings.HasPrefix(q, `\\.\`):
		return p
	case strings.HasPrefix(q, `\\`):
		return `\\?\UNC\` + q[2:]
	case len(q) >= 3 && q[1] == ':' && q[2] == '\\':
		return `\\?\` + q
	}
	return p
}
