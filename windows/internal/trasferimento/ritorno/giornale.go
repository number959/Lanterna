package ritorno

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"

	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// Giornale registra i file parziali che il ritorno sta scrivendo: se Polaris si chiude a metà, la volta dopo cancella
// solo quelli. È un file di testo sul PC nuovo: una riga «+» appena creato un parziale, una «-» quando non c'è più.
// shortcut: le righe non si forzano sul disco; se manca la corrente può restare un .polaris-parziale da togliere a mano.
type Giornale struct {
	percorso string
	mu       sync.Mutex
	f        *os.File
	aperti   map[string]bool
	righe    int
}

const maxRighe = 10000 // poi il giornale si riscrive con i soli parziali aperti

// ApriGiornale apre il giornale, o lo crea, con i parziali che una volta precedente ha lasciato a metà.
func ApriGiornale(percorso string) (*Giornale, error) {
	if err := os.MkdirAll(filepath.Dir(percorso), 0o777); err != nil {
		return nil, err
	}
	dati, err := os.ReadFile(percorso)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, err
	}
	g := &Giornale{percorso: percorso, aperti: map[string]bool{}}
	for riga := range strings.Lines(string(dati)) {
		// Una riga rimasta a metà non si legge, e quello che non è un parziale non si tocca.
		p, err := strconv.Unquote(strings.TrimSpace(riga[1:]))
		if err != nil || !strings.HasSuffix(p, formato.SuffissoParziale) {
			continue
		}
		if riga[0] == '+' {
			g.aperti[p] = true
		} else {
			delete(g.aperti, p)
		}
	}
	return g, g.riscrivi()
}

// Annota registra un parziale appena creato. Non prima: se il file c'era già ed era di altri, dopo un'interruzione
// Pulisci lo cancellerebbe.
func (g *Giornale) Annota(parziale string) error {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.aperti[parziale] = true
	return g.scrivi("+", parziale)
}

// Togli registra che il parziale non c'è più: ha preso il suo nome vero o è stato cancellato.
func (g *Giornale) Togli(parziale string) error {
	g.mu.Lock()
	defer g.mu.Unlock()
	delete(g.aperti, parziale)
	return g.scrivi("-", parziale)
}

func (g *Giornale) scrivi(segno, parziale string) error {
	if g.righe++; g.righe > maxRighe {
		return g.riscrivi()
	}
	_, err := g.f.WriteString(segno + strconv.Quote(parziale) + "\n")
	return err
}

// riscrivi rifà il giornale con i soli parziali aperti.
func (g *Giornale) riscrivi() error {
	g.Chiudi() // Windows non sostituisce un file aperto
	var b strings.Builder
	for p := range g.aperti {
		b.WriteString("+" + strconv.Quote(p) + "\n")
	}
	if err := formato.ScriviAtomico(g.percorso, []byte(b.String())); err != nil {
		return err
	}
	g.righe = len(g.aperti)
	var err error
	g.f, err = os.OpenFile(g.percorso, os.O_APPEND|os.O_WRONLY, 0)
	return err
}

// Pulisci cancella i parziali registrati e non tolti. Restano nel giornale per la volta dopo quelli che Windows non
// lascia cancellare e quelli dei dischi che non rispondono: lì ogni file risulta sparito.
func (g *Giornale) Pulisci(risponde func(disco string) bool) (cancellati int, err error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	risposte := map[string]bool{}
	for p := range g.aperti {
		disco := discoDi(p)
		if _, chiesto := risposte[disco]; !chiesto {
			risposte[disco] = risponde(disco)
		}
		if !risposte[disco] {
			continue
		}
		e := os.Remove(sistema.PercorsoLungo(p))
		if e != nil && !errors.Is(e, fs.ErrNotExist) {
			err = errors.Join(err, e)
			continue
		}
		if e == nil {
			cancellati++
		}
		delete(g.aperti, p)
	}
	return cancellati, errors.Join(err, g.riscrivi())
}

// Chiudi chiude il file del giornale.
func (g *Giornale) Chiudi() error { return g.f.Close() }
