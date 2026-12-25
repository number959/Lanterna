package rete

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"syscall"
	"testing"
	"time"
)

// conta mette un gancio che conta i socket, per la durata della prova.
func conta(t *testing.T) *atomic.Int32 {
	var n atomic.Int32
	Control = func(string, string, syscall.RawConn) error { n.Add(1); return nil }
	t.Cleanup(func() { Control = nil })
	return &n
}

func TestOgniSocketPassaDalGancio(t *testing.T) {
	// Come i client dei pacchetti, nato prima del gancio.
	cliente := &http.Client{Transport: &http.Transport{DialContext: DialContext}}
	srv := httptest.NewServer(http.NotFoundHandler())
	defer srv.Close()
	n := conta(t)
	c, err := Dialer(time.Second).DialContext(context.Background(), "tcp", srv.Listener.Addr().String())
	if err != nil || n.Load() != 1 {
		t.Fatalf("Dialer: %v, ganci %d", err, n.Load())
	}
	c.Close()
	u, err := ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)})
	if err != nil || n.Load() != 2 {
		t.Fatalf("ListenUDP: %v, ganci %d", err, n.Load())
	}
	u.Close()
	r, err := cliente.Get(srv.URL)
	if err != nil || n.Load() != 3 {
		t.Fatalf("http: %v, ganci %d", err, n.Load())
	}
	r.Body.Close()
}

// Il gancio che dice di no ferma il socket: chi lo mette decide lui se un rifiuto si può ignorare.
func TestGancioCheRifiuta(t *testing.T) {
	no := errors.New("niente Wi-Fi")
	Control = func(string, string, syscall.RawConn) error { return no }
	t.Cleanup(func() { Control = nil })
	if _, err := DialContext(context.Background(), "udp4", "127.0.0.1:53"); !errors.Is(err, no) {
		t.Errorf("DialContext: %v", err)
	}
	if _, err := ListenUDP("udp4", &net.UDPAddr{}); !errors.Is(err, no) {
		t.Errorf("ListenUDP: %v", err)
	}
}

func TestSenzaGancioComePrima(t *testing.T) {
	if d := Dialer(3 * time.Second); d.Control != nil || d.Timeout != 3*time.Second {
		t.Errorf("Dialer: %+v", d)
	}
	c, err := ListenUDP("udp4", &net.UDPAddr{})
	if err != nil {
		t.Fatal(err)
	}
	c.Close()
}

func TestTesto(t *testing.T) {
	const frase = "Windows non lo dice a Windows: il PC non è collegato, dati del computer"
	var e error = Errore(frase)
	if Testo(frase) != frase || e.Error() != frase {
		t.Error("sul PC una frase è cambiata")
	}
	Dispositivo = "telefono"
	t.Cleanup(func() { Dispositivo = "PC" })
	voluta := "Android non lo dice ad Android: il telefono non è collegato, dati del telefono"
	if Testo(frase) != voluta || e.Error() != voluta {
		t.Errorf("sul telefono: %q, %q", Testo(frase), e.Error())
	}
	if !errors.Is(e, Errore(frase)) {
		t.Error("errors.Is non lo riconosce più")
	}
}
