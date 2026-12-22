package mega

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"slices"
	"sync"
	"time"

	gomega "github.com/t3rm1n4l/go-mega"
)

// Finto è un account MEGA in memoria, per i test di questo pacchetto e del server.
type Finto struct {
	mu     sync.Mutex
	email  string
	totale int64
	nodi   map[string]*nodoFinto
	ultimo int
	guasti map[string]*guasto
}

type nodoFinto struct {
	Nodo
	madre string
	dati  []byte
}

type guasto struct {
	volte int
	err   error
}

// NuovoFinto è un account vuoto con totale byte di spazio.
func NuovoFinto(email string, totale int64) *Finto {
	return &Finto{email: email, totale: totale, guasti: map[string]*guasto{},
		nodi: map[string]*nodoFinto{"radice": {Nodo: Nodo{ID: "radice", Nome: "Cloud Drive", Cartella: true}}}}
}

// Inietta fa fallire con err le prossime volte chiamate di op («Manda», «Quota»…).
func (f *Finto) Inietta(op string, volte int, err error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.guasti[op] = &guasto{volte, err}
}

// inizia prende il mutex, che chi chiama lascia, e dà l'errore iniettato per op.
func (f *Finto) inizia(ctx context.Context, op string) error {
	f.mu.Lock()
	if err := context.Cause(ctx); err != nil {
		return err
	}
	if g := f.guasti[op]; g != nil && g.volte > 0 {
		g.volte--
		return g.err
	}
	return nil
}

func (f *Finto) nuovo(madre Nodo, n Nodo, dati []byte) (Nodo, error) {
	if m := f.nodi[madre.ID]; m == nil || !m.Cartella {
		return Nodo{}, gomega.ENOENT
	}
	f.ultimo++
	n.ID, n.Modifica = fmt.Sprintf("n%07d", f.ultimo), time.Now()
	f.nodi[n.ID] = &nodoFinto{n, madre.ID, dati}
	return n, nil
}

func (f *Finto) Radice(ctx context.Context) (Nodo, error) {
	err := f.inizia(ctx, "Radice")
	defer f.mu.Unlock()
	return f.nodi["radice"].Nodo, err
}

func (f *Finto) Figli(ctx context.Context, n Nodo) (v []Nodo, err error) {
	err = f.inizia(ctx, "Figli")
	defer f.mu.Unlock()
	if err != nil {
		return nil, err
	}
	if f.nodi[n.ID] == nil {
		return nil, gomega.ENOENT
	}
	for _, x := range f.nodi {
		if x.madre == n.ID {
			v = append(v, x.Nodo)
		}
	}
	return v, nil
}

func (f *Finto) CreaCartella(ctx context.Context, madre Nodo, nome string) (Nodo, error) {
	err := f.inizia(ctx, "CreaCartella")
	defer f.mu.Unlock()
	if err != nil {
		return Nodo{}, err
	}
	return f.nuovo(madre, Nodo{Nome: nome, Cartella: true}, nil)
}

type caricamentoFinto struct {
	f     *Finto
	madre Nodo
	nome  string
	dim   int64
	pezzi [][]byte
}

// pezzoFinto è la dimensione dei pezzi: più piccola di quella vera, così anche un file di pochi byte ne ha più d'uno.
const pezzoFinto = 4

func (f *Finto) Apri(ctx context.Context, madre Nodo, nome string, dim int64) (Caricamento, error) {
	err := f.inizia(ctx, "Apri")
	defer f.mu.Unlock()
	if err != nil {
		return nil, err
	}
	return &caricamentoFinto{f, madre, nome, dim, make([][]byte, max(1, (dim+pezzoFinto-1)/pezzoFinto))}, nil
}

func (c *caricamentoFinto) Pezzi() []int {
	v := make([]int, len(c.pezzi))
	for i := range v {
		v[i] = int(min(pezzoFinto, c.dim-int64(i)*pezzoFinto))
	}
	return v
}

func (c *caricamentoFinto) Manda(ctx context.Context, i int, b []byte) error {
	err := c.f.inizia(ctx, "Manda")
	defer c.f.mu.Unlock()
	if err != nil {
		return err
	}
	if len(b) != c.Pezzi()[i] {
		return gomega.EARGS
	}
	c.pezzi[i] = append([]byte{}, b...)
	return nil
}

func (c *caricamentoFinto) Chiudi(ctx context.Context) (Nodo, error) {
	err := c.f.inizia(ctx, "Chiudi")
	defer c.f.mu.Unlock()
	if err != nil {
		return Nodo{}, err
	}
	if slices.ContainsFunc(c.pezzi, func(b []byte) bool { return b == nil }) {
		return Nodo{}, gomega.EINCOMPLETE
	}
	if c.f.usato()+c.dim > c.f.totale {
		return Nodo{}, gomega.EOVERQUOTA
	}
	return c.f.nuovo(c.madre, Nodo{Nome: c.nome, Byte: c.dim}, bytes.Join(c.pezzi, nil))
}

func (f *Finto) Scarica(ctx context.Context, n Nodo, w io.Writer) error {
	err := f.inizia(ctx, "Scarica")
	x := f.nodi[n.ID]
	f.mu.Unlock()
	if err != nil {
		return err
	}
	if x == nil {
		return gomega.ENOENT
	}
	_, err = w.Write(x.dati)
	return err
}

func (f *Finto) Rinomina(ctx context.Context, n Nodo, nome string) error {
	err := f.inizia(ctx, "Rinomina")
	defer f.mu.Unlock()
	if err != nil {
		return err
	}
	if f.nodi[n.ID] == nil {
		return gomega.ENOENT
	}
	f.nodi[n.ID].Nome = nome
	return nil
}

func (f *Finto) Cancella(ctx context.Context, n Nodo) error {
	err := f.inizia(ctx, "Cancella")
	defer f.mu.Unlock()
	if err != nil {
		return err
	}
	if f.nodi[n.ID] == nil {
		return gomega.ENOENT
	}
	delete(f.nodi, n.ID)
	return nil
}

func (f *Finto) usato() (n int64) {
	for _, x := range f.nodi {
		n += x.Byte
	}
	return n
}

func (f *Finto) Quota(ctx context.Context) (Quota, error) {
	err := f.inizia(ctx, "Quota")
	defer f.mu.Unlock()
	return Quota{f.usato(), f.totale}, err
}

func (f *Finto) Esci()         {}
func (f *Finto) Email() string { return f.email }
