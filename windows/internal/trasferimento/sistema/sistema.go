// Package sistema raccoglie le chiamate a Windows del trasferimento dati:
// unità, lettura dei file anche quando sono in uso, date, attributi,
// contrassegno «scaricato da Internet», cartelle note, processi. Fuori da
// Windows ci sono ripieghi semplici, che servono ai test.
package sistema

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"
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

// CreaNuovo crea un file da scrivere solo se il nome è libero: se c'è già dà un errore con fs.ErrExist e non lo tocca.
// Con scritturaDiretta i dati vanno subito sul disco (O_SYNC, che su Windows è FILE_FLAG_WRITE_THROUGH).
// shortcut: WRITE_THROUGH e non NO_BUFFERING, che vorrebbe blocchi allineati; da rivedere se la prova di velocità lo
// chiede.
func CreaNuovo(percorso string, scritturaDiretta bool) (f *os.File, err error) {
	flag := os.O_CREATE | os.O_EXCL | os.O_WRONLY
	if scritturaDiretta {
		flag |= os.O_SYNC
	}
	err = dallaCartellaVera(percorso, func(p string) (err error) {
		f, err = os.OpenFile(PercorsoLungo(p), flag, 0o666)
		return err
	})
	return f, err
}

// CreaCartella crea una cartella se il nome è libero: se c'è già dà un errore con fs.ErrExist.
func CreaCartella(percorso string) error {
	return dallaCartellaVera(percorso, func(p string) error { return os.Mkdir(PercorsoLungo(p), 0o777) })
}

// dallaCartellaVera chiama crea con percorso e, se risponde che c'è già ma lì non c'è niente, ancora una volta dalla
// cartella vera. Un'anteprima di Windows 11 (build 26300) risponde così per ogni nome nuovo quando il percorso passa da una
// giunzione.
func dallaCartellaVera(percorso string, crea func(string) error) error {
	err := crea(percorso)
	if !errors.Is(err, fs.ErrExist) {
		return err
	}
	if _, e := os.Lstat(PercorsoLungo(percorso)); !errors.Is(e, fs.ErrNotExist) {
		return err
	}
	i := strings.LastIndexAny(percorso, `\/`) + 1
	vera, err := cartellaVera(percorso[:i])
	if err != nil {
		return err // manca la cartella sopra
	}
	return crea(filepath.Join(vera, percorso[i:]))
}

// GiunzioneNascosta dice se percorso è uno dei collegamenti che Windows mette nel disco e in ogni profilo con i nomi di
// una volta («Documents and Settings», «Menu Avvio»). Sono insieme nascosti e di sistema e portano altrove, anche in
// AppData.
func GiunzioneNascosta(percorso string) bool {
	fi, err := os.Lstat(PercorsoLungo(percorso))
	const nascosto = AttrNascosto | AttrSistema
	return err == nil && Collegamento(fi) && Attributi(fi)&nascosto == nascosto
}

// ServerRisponde dice se una cartella si raggiunge entro il tempo dato. Un server spento può far aspettare Windows
// molto più a lungo: la domanda resta allora in sospeso da sola e non blocca nessuno.
func ServerRisponde(percorso string, attesa time.Duration) bool {
	risposta := make(chan bool, 1)
	go func() {
		_, err := os.Stat(PercorsoLungo(percorso))
		risposta <- err == nil
	}()
	select {
	case ok := <-risposta:
		return ok
	case <-time.After(attesa):
		return false
	}
}
