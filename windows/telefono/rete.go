//go:build linux

package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net"
	"net/netip"
	"os"
	"syscall"
	"time"

	"golang.org/x/sys/unix"

	"lanterna/internal/rete"
)

// lega è il gancio di rete.Control: ogni socket esce dalla scheda da misurare. Senza, un Wi-Fi che non ha Internet
// sembrerebbe vuoto, perché Android manda tutto sui dati mobili.
func (g *guscio) lega(_, indirizzo string, c syscall.RawConn) error {
	if a, err := netip.ParseAddrPort(indirizzo); err == nil && a.Addr().IsLoopback() {
		return nil
	}
	var no error
	if err := c.Control(func(fd uintptr) { no = g.legaFd(int(fd)) }); err != nil {
		return err
	}
	return no
}

// legaFd lega un socket alla scheda scelta. Senza una scheda, o se Android rifiuta e il telefono esce da un'altra parte, il socket
// non parte: misurerebbe i dati mobili.
func (g *guscio) legaFd(fd int) error {
	g.mu.Lock()
	a := g.scelta()
	if a == nil {
		defer g.mu.Unlock()
		if g.rete == nil {
			return errMuto
		}
		return errSenza
	}
	nome := a.Name
	g.mu.Unlock()
	return g.legato(unix.BindToDevice(fd, nome), nome)
}

func (g *guscio) legato(err error, nome string) error {
	g.mu.Lock()
	defer g.mu.Unlock()
	vietato := errors.Is(err, os.ErrPermission) // EPERM o EACCES
	if vietato && !g.nonSiLega {
		log.Print("Android non lascia scegliere la scheda di rete: la strada la decide il telefono")
	}
	g.nonSiLega = vietato
	switch {
	case err == nil:
		return nil
	case vietato:
		return g.altraStrada(nome)
	}
	return fmt.Errorf("la scheda di rete %s non si può usare: %w", nome, err)
}

// siLega prova con un socket da buttare se Android lascia uscire dalla scheda.
func (g *guscio) siLega(nome string) bool {
	fd, err := unix.Socket(unix.AF_INET, unix.SOCK_DGRAM|unix.SOCK_CLOEXEC, 0)
	if err != nil {
		return false
	}
	defer unix.Close(fd)
	return unix.BindToDevice(fd, nome) == nil
}

var portaDNS uint16 = 53 // variabile solo per le prove

// dialDNS è l'unica strada per i nomi: Android non ha /etc/resolv.conf e Go chiederebbe a 127.0.0.1. Si va ai DNS della scheda
// scelta; chi non risponde lascia il posto al prossimo, anche per le domande dopo.
func (g *guscio) dialDNS(ctx context.Context, network, _ string) (net.Conn, error) {
	g.mu.Lock()
	var dns []string
	if a := g.scelta(); a != nil {
		dns = a.DNS
	}
	n := g.dnsInUso
	g.mu.Unlock()
	if len(dns) == 0 {
		return nil, errSenzaDNS
	}
	ip, err := netip.ParseAddr(dns[n%len(dns)])
	if err != nil {
		g.prossimoDNS(n)
		return nil, errors.New("Android ha dato un server DNS che non è un indirizzo")
	}
	// Senza la zona: per tradurla Go chiederebbe l'elenco delle schede, che Android vieta. Il socket è già legato alla sua.
	c, err := rete.Dialer(3*time.Second).DialContext(ctx, network, netip.AddrPortFrom(ip.WithZone(""), portaDNS).String())
	if err != nil {
		g.prossimoDNS(n)
		return nil, err
	}
	if u, ok := c.(*net.UDPConn); ok {
		return &domanda{UDPConn: u, no: func() { g.prossimoDNS(n) }, solo: len(dns) == 1}, nil
	}
	return c, nil
}

// prossimoDNS cambia server, se nel frattempo non l'ha già fatto un'altra domanda.
func (g *guscio) prossimoDNS(n int) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.dnsInUso == n {
		g.dnsInUso++
	}
}

// domanda è una domanda al DNS che si accorge quando la risposta non arriva. Resta un *net.UDPConn perché Go, da quello,
// capisce che non deve scrivere la lunghezza davanti come in TCP.
type domanda struct {
	*net.UDPConn
	no   func()
	solo bool // non c'è un altro server a cui chiedere
}

// SetDeadline accorcia l'attesa: il tempo che resta deve bastare per chiedere anche al prossimo server.
func (d *domanda) SetDeadline(t time.Time) error {
	if !d.solo {
		t = time.Now().Add(min(2*time.Second, time.Until(t)/2))
	}
	return d.UDPConn.SetDeadline(t)
}

func (d *domanda) Read(b []byte) (int, error) {
	n, err := d.UDPConn.Read(b)
	if err != nil {
		d.no()
	}
	return n, err
}
