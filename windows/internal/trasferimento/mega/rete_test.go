package mega

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func clientDiProva(t *testing.T, h http.HandlerFunc) (*http.Client, *rete, string, context.CancelCauseFunc) {
	t.Helper()
	s := httptest.NewServer(h)
	t.Cleanup(s.Close)
	vita, chiudi := context.WithCancelCause(context.Background())
	t.Cleanup(func() { chiudi(nil) })
	r := &rete{base: &http.Transport{}, agente: "STARNET-Polaris/prova (go-mega)", stallo: 5 * time.Second, vita: vita}
	return &http.Client{Transport: r}, r, s.URL, chiudi
}

func TestRete(t *testing.T) {
	c, r, url, _ := clientDiProva(t, func(w http.ResponseWriter, q *http.Request) {
		b, _ := io.ReadAll(q.Body)
		if q.URL.Path == "/402" {
			w.WriteHeader(402)
		}
		io.WriteString(w, q.UserAgent()+"|"+string(b))
	})
	var prove atomic.Int32
	r.prova = func() { prove.Add(1) }
	p, err := c.Post(url, "text/plain", strings.NewReader("corpo"))
	if err != nil {
		t.Fatal(err)
	}
	b, err := io.ReadAll(p.Body)
	if err != nil || string(b) != "STARNET-Polaris/prova (go-mega)|corpo" {
		t.Errorf("risposta %q %v", b, err)
	}
	p.Body.Close()
	if prove.Load() != 0 {
		t.Error("avvisa della prova di calcolo senza un 402")
	}
	if p, err = c.Get(url + "/402"); err != nil {
		t.Fatal(err)
	}
	p.Body.Close()
	if prove.Load() != 1 {
		t.Error("non avvisa della prova di calcolo")
	}
}

// Una richiesta in cui non si muove più niente si interrompe; una lenta che va avanti no.
func TestStallo(t *testing.T) {
	basta := make(chan struct{})
	c, r, url, _ := clientDiProva(t, func(w http.ResponseWriter, q *http.Request) {
		switch q.URL.Path {
		case "/muto":
			<-basta
		case "/meta":
			io.WriteString(w, "mezza")
			w.(http.Flusher).Flush()
			<-basta
		case "/lento":
			for range 6 {
				io.WriteString(w, ".")
				w.(http.Flusher).Flush()
				time.Sleep(100 * time.Millisecond)
			}
		}
	})
	defer close(basta)
	r.stallo = 300 * time.Millisecond
	if _, err := c.Get(url + "/muto"); !errors.Is(err, errStallo) {
		t.Errorf("server muto: %v", err)
	}
	p, err := c.Get(url + "/meta")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := io.ReadAll(p.Body); !errors.Is(err, errStallo) {
		t.Errorf("risposta a metà: %v", err)
	}
	p.Body.Close()
	if p, err = c.Get(url + "/lento"); err != nil {
		t.Fatal(err)
	}
	if b, err := io.ReadAll(p.Body); err != nil || string(b) != "......" {
		t.Errorf("risposta lenta: %q %v", b, err)
	}
	p.Body.Close()
}

// Chiusa la sessione finiscono anche le richieste in corso.
func TestFineSessione(t *testing.T) {
	dentro, basta := make(chan struct{}), make(chan struct{})
	c, _, url, chiudi := clientDiProva(t, func(w http.ResponseWriter, q *http.Request) {
		close(dentro)
		<-basta
	})
	defer close(basta)
	go func() {
		<-dentro
		chiudi(errFinita)
	}()
	if _, err := c.Get(url); !errors.Is(err, errFinita) {
		t.Errorf("richiesta in corso: %v", err)
	}
	if _, err := c.Get(url); !errors.Is(err, errFinita) {
		t.Errorf("richiesta dopo la fine: %v", err)
	}
}
