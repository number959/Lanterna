package mega

import (
	"context"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"

	gomega "github.com/t3rm1n4l/go-mega"
)

// OpzioniRete dice come collegarsi a MEGA.
type OpzioniRete struct {
	Proxy          func(*http.Request) (*url.URL, error)
	PAC            bool   // Windows ha un proxy automatico: Polaris non lo legge e lo dice se la rete non va
	UserAgent      string // «STARNET-Polaris/<versione> (go-mega)»
	URLBase        string // solo nei test
	ProvaDiCalcolo func() // MEGA ha chiesto al PC la prova di calcolo prima di far entrare
}

const indirizzoMEGA = "https://g.api.mega.co.nz"

// attesaUscita è quanto si aspetta che MEGA chiuda la sessione; cambia solo nei test.
var attesaUscita = 6 * time.Second

// account è un account MEGA vero.
type account struct {
	m       *gomega.Mega
	email   string
	base    *http.Transport
	annulla context.CancelCauseFunc
	uscito  sync.Once
}

// Accedi entra in un account MEGA. L'errore ha già il testo per il tecnico; ErrCodice, ErrCodiceErrato, ErrAccesso ed
// ErrTroppiTentativi si riconoscono con errors.Is. Se ctx finisce si torna subito.
func Accedi(ctx context.Context, a Accesso, o OpzioniRete) (Cloud, error) {
	vita, annulla := context.WithCancelCause(context.Background())
	c := &account{m: gomega.New().SetLogger(nil), email: strings.ToLower(strings.TrimSpace(a.Email)), base: trasporto(o.Proxy), annulla: annulla}
	c.m.SetClient(&http.Client{Transport: &rete{c.base, o.UserAgent, limiteStallo, vita, o.ProvaDiCalcolo}})
	if o.URLBase == "" {
		o.URLBase = indirizzoMEGA // sempre scritto: go-mega altrimenti lo prende da una variabile d'ambiente
	}
	c.m.SetAPIUrl(o.URLBase)
	c.m.SetHTTPS(strings.HasPrefix(o.URLBase, "https://"))
	c.m.SetRetries(3)

	// Chi annulla non aspetta: se nel frattempo MEGA ha fatto entrare, la sessione si chiude appena finisce.
	fatto := make(chan error, 1)
	go func() {
		_, err := esegui(context.Background(), func() (struct{}, error) {
			return struct{}{}, c.m.MultiFactorLogin(c.email, a.Password, strings.TrimSpace(a.Codice))
		})
		if err == nil {
			err = context.Cause(ctx)
		}
		if err != nil {
			c.Esci()
		}
		fatto <- err
	}()
	select {
	case err := <-fatto:
		if err != nil {
			return nil, erroreAccesso(err, o.PAC)
		}
		return c, nil
	case <-ctx.Done():
		c.m.Ferma() // la prova di calcolo: un accesso già passato va invece fino in fondo, per poterlo chiudere
		return nil, erroreAccesso(context.Canceled, false)
	}
}

// esegui fa f in un'altra goroutine, perché go-mega non sa fermarsi: se ctx finisce si torna subito, e f va avanti
// finché la rete risponde o la sessione si chiude. Certe risposte malformate fanno cadere go-mega: qui sono un errore.
func esegui[T any](ctx context.Context, f func() (T, error)) (T, error) {
	type esito struct {
		v   T
		err error
	}
	if err := context.Cause(ctx); err != nil {
		return esito{}.v, err
	}
	ch := make(chan esito, 1)
	go func() {
		e := esito{err: gomega.EBADRESP}
		defer func() {
			_ = recover()
			ch <- e
		}()
		v, err := f()
		e = esito{v, err}
	}()
	select {
	case e := <-ch:
		return e.v, e.err
	case <-ctx.Done():
		return esito{}.v, context.Cause(ctx)
	}
}

func fai(ctx context.Context, f func() error) error {
	_, err := esegui(ctx, func() (struct{}, error) { return struct{}{}, f() })
	return err
}

func daNodo(n *gomega.Node) Nodo {
	return Nodo{ID: n.GetHash(), Nome: n.GetName(), Cartella: n.GetType() != gomega.FILE, Byte: n.GetSize(), Modifica: n.GetTimeStamp()}
}

func (c *account) nodo(n Nodo) (*gomega.Node, error) {
	if x := c.m.FS.HashLookup(n.ID); x != nil {
		return x, nil
	}
	return nil, gomega.ENOENT
}

func (c *account) Radice(ctx context.Context) (Nodo, error) {
	return esegui(ctx, func() (Nodo, error) { return daNodo(c.m.FS.GetRoot()), nil })
}

func (c *account) Figli(ctx context.Context, n Nodo) ([]Nodo, error) {
	return esegui(ctx, func() ([]Nodo, error) {
		x, err := c.nodo(n)
		if err != nil {
			return nil, err
		}
		figli, err := c.m.FS.Children(x)
		v := make([]Nodo, len(figli))
		for i, f := range figli {
			v[i] = daNodo(f)
		}
		return v, err
	})
}

func (c *account) CreaCartella(ctx context.Context, madre Nodo, nome string) (Nodo, error) {
	return esegui(ctx, func() (Nodo, error) {
		x, err := c.nodo(madre)
		if err != nil {
			return Nodo{}, err
		}
		n, err := c.m.CreateDir(nome, x)
		if err != nil {
			return Nodo{}, err
		}
		return daNodo(n), nil
	})
}

type caricamento struct{ u *gomega.Upload }

func (c *account) Apri(ctx context.Context, madre Nodo, nome string, dim int64) (Caricamento, error) {
	return esegui(ctx, func() (Caricamento, error) {
		x, err := c.nodo(madre)
		if err != nil {
			return nil, err
		}
		u, err := c.m.NewUpload(x, nome, dim)
		if err != nil {
			return nil, err
		}
		return caricamento{u}, nil
	})
}

func (c caricamento) Pezzi() []int {
	v := make([]int, c.u.Chunks())
	for i := range v {
		_, v[i], _ = c.u.ChunkLocation(i)
	}
	return v
}

func (c caricamento) Manda(ctx context.Context, i int, b []byte) error {
	b = slices.Clone(b) // go-mega cifra sul posto
	return fai(ctx, func() error { return c.u.UploadChunk(i, b) })
}

func (c caricamento) Chiudi(ctx context.Context) (Nodo, error) {
	return esegui(ctx, func() (Nodo, error) {
		n, err := c.u.Finish()
		if err != nil {
			return Nodo{}, err
		}
		return daNodo(n), nil
	})
}

func (c *account) Scarica(ctx context.Context, n Nodo, w io.Writer) error {
	d, err := esegui(ctx, func() (*gomega.Download, error) {
		x, err := c.nodo(n)
		if err != nil {
			return nil, err
		}
		return c.m.NewDownload(x)
	})
	if err != nil {
		return err
	}
	for i := range d.Chunks() {
		b, err := esegui(ctx, func() ([]byte, error) { return d.DownloadChunk(i) })
		if err != nil {
			return err
		}
		if _, err := w.Write(b); err != nil {
			return err
		}
	}
	return d.Finish()
}

func (c *account) Rinomina(ctx context.Context, n Nodo, nome string) error {
	return fai(ctx, func() error {
		x, err := c.nodo(n)
		if err != nil {
			return err
		}
		return c.m.Rename(x, nome)
	})
}

// Cancella toglie il nodo per sempre, senza passare dal cestino: serve solo per il file di prova di Polaris.
func (c *account) Cancella(ctx context.Context, n Nodo) error {
	return fai(ctx, func() error {
		x, err := c.nodo(n)
		if err != nil {
			return err
		}
		return c.m.Delete(x, true)
	})
}

func (c *account) Quota(ctx context.Context) (Quota, error) {
	return esegui(ctx, func() (Quota, error) {
		q, err := c.m.GetQuota()
		return Quota{Usato: int64(q.Cstrg), Totale: int64(q.Mstrg)}, err
	})
}

func (c *account) Email() string { return c.email }

func (c *account) Esci() {
	c.uscito.Do(func() {
		if c.m.GetSessionID() != "" {
			ctx, basta := context.WithTimeout(context.Background(), attesaUscita)
			defer basta()
			_ = fai(ctx, c.m.Logout) // se non riesce la sessione resta aperta su MEGA, e si chiude dal suo sito
		}
		c.m.Ferma()
		c.annulla(errFinita)
		c.base.CloseIdleConnections()
	})
}
