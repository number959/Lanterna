// Package rete è il punto unico da cui le misure aprono i socket, e dove sta la parola che dice su che cosa gira
// Polaris. Sul PC non cambia niente: Control è nil e Dispositivo è «PC». Sul telefono (windows/telefono) ogni socket va
// legato alla scheda Wi-Fi, se no Android può farlo uscire dai dati mobili, e i testi dicono «telefono».
package rete

import (
	"context"
	"net"
	"strings"
	"syscall"
	"time"
)

// Control prepara ogni socket prima che si colleghi; nil = niente da fare. La mette il telefono, all'avvio.
var Control func(network, address string, c syscall.RawConn) error

// Dispositivo è la parola dei testi: «PC», oppure «telefono».
var Dispositivo = "PC"

// Dialer è un net.Dialer con il gancio. Va chiesto a ogni connessione: i client nati all'avvio del programma non
// conoscono ancora Control.
func Dialer(timeout time.Duration) *net.Dialer {
	return &net.Dialer{Timeout: timeout, Control: Control}
}

// DialContext è quella dei client HTTP. Chi prima non ne dichiarava una mette anche ForceAttemptHTTP2: con una
// DialContext sua, http.Transport smette di usare HTTP/2.
func DialContext(ctx context.Context, network, addr string) (net.Conn, error) {
	return Dialer(0).DialContext(ctx, network, addr)
}

// ListenUDP è net.ListenUDP con il gancio.
func ListenUDP(network string, laddr *net.UDPAddr) (*net.UDPConn, error) {
	if Control == nil {
		return net.ListenUDP(network, laddr)
	}
	if laddr == nil {
		laddr = &net.UDPAddr{} // come fa net.ListenUDP
	}
	c, err := (&net.ListenConfig{Control: Control}).ListenPacket(context.Background(), network, laddr.String())
	if err != nil {
		return nil, err
	}
	return c.(*net.UDPConn), nil
}

var alTelefono = strings.NewReplacer("a Windows", "ad Android", "Windows", "Android", "PC", "telefono", "computer", "telefono")

// Testo adatta al telefono una frase scritta per il PC. Solo frasi nostre: mai testi con dentro nomi letti in rete.
func Testo(frase string) string {
	if Dispositivo == "PC" {
		return frase
	}
	return alTelefono.Replace(frase)
}

// Errore è un errore scritto per il PC, adattato quando si legge: le variabili dei pacchetti nascono prima che il
// telefono si presenti.
type Errore string

func (e Errore) Error() string { return Testo(string(e)) }
