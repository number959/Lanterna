package formato

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// Blocco è Polaris_in_uso.json: dice che un Polaris sta lavorando sulla copia.
type Blocco struct {
	PID    int       `json:"pid"`
	Avvio  time.Time `json:"avvio"` // creazione del processo
	PC     string    `json:"pc"`
	Lavoro string    `json:"lavoro"` // "copia", "ritorno", "mega"
	Inizio time.Time `json:"inizio"`
}

// OccupataError dice che sulla copia lavora già un altro Polaris vivo.
type OccupataError struct{ Altro Blocco }

func (e *OccupataError) Error() string {
	lavoro := e.Altro.Lavoro
	if lavoro == "mega" {
		lavoro = "caricamento su MEGA"
	}
	return fmt.Sprintf("Su questa copia sta già lavorando un altro Polaris (%s, dalle %s): aspetta che finisca o chiudilo.",
		lavoro, e.Altro.Inizio.Local().Format("15:04"))
}

// presi sono i blocchi che questo processo tiene adesso, per contenuto.
var presi sync.Map

// PrendiBlocco crea Polaris_in_uso.json in esclusiva nella cartella della
// copia. Un blocco che c'è già vale solo se si legge, è di questo PC e vivo
// dice che il suo processo c'è ancora; altrimenti è abbandonato: si cancella e
// si riprova una volta. Uno di questo stesso processo vale finché il lavoro
// dura: se la penna si stacca il file resta lì, e ricollegandola non deve
// fermarci. libera cancella il file solo se è ancora il nostro.
// shortcut: due PC sulla stessa cartella di rete non si vedono, servirebbe un blocco rinnovato a tempo
func PrendiBlocco(dir string, b Blocco, vivo func(pid int, avvio time.Time) bool) (libera func(), err error) {
	p := filepath.Join(dir, NomeBlocco)
	dati, err := json.MarshalIndent(b, "", "  ")
	if err != nil {
		return nil, err
	}
	for tentativo := 0; tentativo < 2; tentativo++ {
		f, err := os.OpenFile(p, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o666)
		if err == nil {
			_, err = f.Write(dati)
			if errChiudi := f.Close(); err == nil {
				err = errChiudi
			}
			if err != nil {
				os.Remove(p)
				return nil, err
			}
			presi.Store(string(dati), nil)
			return func() {
				presi.Delete(string(dati))
				if ora, err := os.ReadFile(p); err == nil && bytes.Equal(ora, dati) {
					os.Remove(p)
				}
			}, nil
		}
		if !errors.Is(err, fs.ErrExist) {
			return nil, err
		}
		var altro Blocco
		if letto, err := os.ReadFile(p); err == nil && json.Unmarshal(letto, &altro) == nil && altro.PC == b.PC {
			_, lavora := presi.Load(string(letto))
			if altro.PID != b.PID || !altro.Avvio.Equal(b.Avvio) { // un altro Polaris
				lavora = vivo(altro.PID, altro.Avvio)
			}
			if lavora {
				return nil, &OccupataError{Altro: altro}
			}
		}
		if err := os.Remove(p); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return nil, err
		}
	}
	return nil, errors.New("Su questa copia sta già lavorando un altro Polaris: aspetta che finisca o chiudilo.")
}
