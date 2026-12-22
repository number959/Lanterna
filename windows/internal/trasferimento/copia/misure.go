package copia

import (
	"context"
	"errors"
	"io/fs"
	"path/filepath"

	"lanterna/internal/trasferimento/sistema"
)

// Conteggio sono i file e lo spazio di una cartella, con tutto quello che ha sotto.
type Conteggio struct {
	Percorso       string `json:"percorso"`
	File           int64  `json:"file"`
	Byte           int64  `json:"byte"`
	SoloOnline     int64  `json:"soloOnline"`
	ByteSoloOnline int64  `json:"byteSoloOnline"`
	NonLette       int64  `json:"nonLette"` // sottocartelle che non si sono potute leggere
	Errore         string `json:"errore,omitempty"`
}

// Al massimo 2 conteggi insieme in tutto il processo, come nel vecchio Vega.
var contatori = make(chan struct{}, 2)

// Conta somma file e byte sotto dir senza seguire i collegamenti e senza le cartelle di sistema nella radice di
// un'unità. I file di OneDrive solo online si contano a parte.
func Conta(ctx context.Context, dir string) Conteggio {
	c := Conteggio{Percorso: dir}
	select {
	case contatori <- struct{}{}:
		defer func() { <-contatori }()
	case <-ctx.Done():
		c.Errore = Messaggio(ctx.Err())
		return c
	}
	radice := sistema.PercorsoLungo(dir)
	err := filepath.WalkDir(radice, func(p string, d fs.DirEntry, err error) error {
		if e := ctx.Err(); e != nil {
			return e
		}
		if err != nil {
			if p == radice {
				return err
			}
			c.NonLette++
			return nil
		}
		if d.IsDir() {
			if p != radice && CartellaDiSistema(d.Name(), radiceDiUnita(filepath.Dir(p))) {
				return fs.SkipDir
			}
			return nil
		}
		if fi, err := d.Info(); err == nil && !sistema.Collegamento(fi) {
			c.aggiungi(fi)
		}
		return nil
	})
	if err != nil {
		c.Errore = Messaggio(err)
	}
	return c
}

// aggiungi conta un file.
func (c *Conteggio) aggiungi(fi fs.FileInfo) {
	if sistema.Attributi(fi)&sistema.AttrSoloOnline != 0 {
		c.SoloOnline++
		c.ByteSoloOnline += fi.Size()
	} else {
		c.File++
		c.Byte += fi.Size()
	}
}

// Messaggio è il testo da mostrare: senza il percorso, che il conteggio ha già.
func Messaggio(err error) string {
	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		return "Conteggio interrotto."
	}
	var pe *fs.PathError
	if errors.As(err, &pe) {
		err = pe.Err
	}
	return err.Error()
}
