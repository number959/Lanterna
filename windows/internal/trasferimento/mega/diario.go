package mega

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"

	"lanterna/internal/trasferimento/formato"
)

const intestazioneDiario = "SalvaDati-MEGA 1"

// RigaDiario è un file già arrivato su MEGA, come sta scritto in Caricamento_MEGA.stato.
type RigaDiario struct {
	Byte       int64
	ModificaNs int64
	Handle     string // il nodo su MEGA
	Impronta   string // SHA-256, "-" se non si conosce
	Rel        string
}

// LeggiDiario legge dal diario della copia i file già caricati con questo account, per percorso relativo. Il formato è
// quello del vecchio Vega (§13.1 di mega.md); un diario che manca o che non è suo vale vuoto.
func LeggiDiario(dir, email string) (map[string]RigaDiario, error) {
	b, err := os.ReadFile(filepath.Join(dir, formato.NomeStatoMEGA))
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, err
	}
	m := map[string]RigaDiario{}
	if !diNostroDiario(b) {
		return m, nil
	}
	mia := false
	for _, riga := range strings.Split(string(b), "\n") {
		c := strings.SplitN(strings.TrimRight(riga, "\r"), "\t", 6)
		if c[0] == "A" && len(c) == 2 {
			mia = c[1] == email
		}
		if !mia || c[0] != "F" || len(c) != 6 || c[3] == "" || c[5] == "" {
			continue
		}
		dim, err1 := strconv.ParseInt(c[1], 10, 64)
		ns, err2 := strconv.ParseInt(c[2], 10, 64)
		if err1 == nil && err2 == nil {
			m[c[5]] = RigaDiario{dim, ns, c[3], c[4], c[5]}
		}
	}
	return m, nil
}

func diNostroDiario(b []byte) bool {
	riga, _, _ := strings.Cut(string(b), "\n")
	return strings.TrimRight(riga, "\r") == intestazioneDiario
}

// diario è Caricamento_MEGA.stato aperto per aggiungere righe. nil non scrive niente: sulla penna non si può.
type diario struct {
	mu  sync.Mutex
	f   *os.File
	err error // il primo
}

// apriDiario comincia una sezione nuova per l'account; un file che non è un diario si rifà.
func apriDiario(dir, email string) (*diario, error) {
	p := filepath.Join(dir, formato.NomeStatoMEGA)
	inizio := intestazioneDiario + "\n"
	if b, err := os.ReadFile(p); err == nil {
		switch {
		case !diNostroDiario(b):
			os.Remove(p)
		case b[len(b)-1] != '\n':
			inizio = "\n" // l'ultima riga è a metà
		default:
			inizio = ""
		}
	}
	f, err := os.OpenFile(p, os.O_WRONLY|os.O_CREATE|os.O_APPEND, 0o666)
	if err != nil {
		return nil, err
	}
	d := &diario{f: f}
	d.aggiungi(inizio + "A\t" + email + "\n")
	return d, nil
}

func (d *diario) aggiungi(testo string) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if _, err := d.f.WriteString(testo); d.err == nil {
		d.err = err
	}
}

func (d *diario) scrivi(r RigaDiario) {
	if d != nil {
		d.aggiungi(fmt.Sprintf("F\t%d\t%d\t%s\t%s\t%s\n", r.Byte, r.ModificaNs, r.Handle, r.Impronta, r.Rel))
	}
}

func (d *diario) chiudi() error {
	if d == nil {
		return nil
	}
	return errors.Join(d.err, d.f.Close())
}
