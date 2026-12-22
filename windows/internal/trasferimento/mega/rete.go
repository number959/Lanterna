package mega

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"time"
)

var (
	errStallo = errors.New("la rete non risponde più")
	errFinita = errors.New("la sessione con MEGA è chiusa")
	errProxy  = errors.New("il proxy di questa rete non lascia passare il collegamento con MEGA")
)

// limiteStallo è quanto una richiesta può restare senza che passi un byte. Un tempo massimo per la richiesta intera non
// va bene: un pezzo su una linea lenta ci mette quanto ci mette.
const limiteStallo = 3 * time.Minute

// rete è il trasporto di go-mega, che da sola non ha tempi massimi né modo di fermarsi.
type rete struct {
	base   http.RoundTripper
	agente string
	stallo time.Duration
	vita   context.Context // finisce con la sessione
	prova  func()          // MEGA ha chiesto la prova di calcolo (HTTP 402)
}

// trasporto è quello di base: non usa HTTP/2, che metterebbe i tre file in partenza su una connessione sola.
func trasporto(proxy func(*http.Request) (*url.URL, error)) *http.Transport {
	return &http.Transport{
		Proxy:               proxy,
		DialContext:         (&net.Dialer{Timeout: 20 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
		TLSHandshakeTimeout: 20 * time.Second,
		MaxIdleConnsPerHost: 8,
		IdleConnTimeout:     90 * time.Second,
		Protocols:           soloHTTP1(),
		OnProxyConnectResponse: func(_ context.Context, _ *url.URL, _ *http.Request, r *http.Response) error {
			if r.StatusCode != http.StatusOK {
				return errProxy
			}
			return nil
		},
	}
}

func soloHTTP1() *http.Protocols {
	p := new(http.Protocols)
	p.SetHTTP1(true)
	return p
}

// RoundTrip non guarda il contesto della richiesta: go-mega non ne mette mai uno.
func (r *rete) RoundTrip(q *http.Request) (*http.Response, error) {
	ctx, annulla := context.WithCancelCause(r.vita)
	polso := time.AfterFunc(r.stallo, func() { annulla(errStallo) })
	fine := func() {
		polso.Stop()
		annulla(nil)
	}
	q = q.Clone(ctx)
	q.Header.Set("User-Agent", r.agente)
	if q.Body != nil {
		q.Body = &corpo{q.Body, r, polso, func() {}}
	}
	p, err := r.base.RoundTrip(q) // se l'abbiamo interrotta noi, l'errore è il motivo dato ad annulla
	if err != nil {
		fine()
		return nil, err
	}
	if p.StatusCode == http.StatusPaymentRequired && r.prova != nil {
		r.prova()
	}
	p.Body = &corpo{p.Body, r, polso, fine}
	return p, nil
}

// corpo è il contenuto di una richiesta o di una risposta: ogni byte che passa dice che la rete è viva.
type corpo struct {
	io.ReadCloser
	r     *rete
	polso *time.Timer
	fine  func()
}

func (c *corpo) Read(b []byte) (int, error) {
	n, err := c.ReadCloser.Read(b)
	if n > 0 {
		c.polso.Reset(c.r.stallo)
	}
	return n, err
}

func (c *corpo) Close() error {
	c.fine()
	return c.ReadCloser.Close()
}
