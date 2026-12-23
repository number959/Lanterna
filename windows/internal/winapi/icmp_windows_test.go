//go:build windows

package winapi

import (
	"net"
	"strings"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Un ping che parte da un indirizzo preciso: senza rete, sul PC stesso. Nell'output niente indirizzi.
func TestPingerDaWindows(t *testing.T) {
	io := net.IPv4(127, 0, 0, 1)
	for _, c := range []struct {
		che, da string
		buono   bool
	}{
		{"senza mittente", "", true},
		{"dal PC stesso", "127.0.0.1", true},
		{"da un indirizzo che il PC non ha", "192.0.2.1", false},
	} {
		p, err := NewPingerDa(c.da)
		if err != nil {
			t.Fatalf("%s: %v", c.che, err)
		}
		r := p.Echo(io, 128, 32, false, time.Second)
		p.Close()
		if (r.Status == EchoOK) != c.buono {
			t.Errorf("%s: esito %v, errore %v", c.che, r.Status, r.Err)
		}
		if c.buono && (!r.From.Equal(io) || r.RTT <= 0 || r.TTL == 0) {
			t.Errorf("%s: la risposta non è stata letta bene: tempo %v, TTL %d", c.che, r.RTT, r.TTL)
		}
	}
}

// Il gateway di una scheda e l'indirizzo con cui la scheda gli parla: la prima scheda che ha un router.
func TestInterfaceGatewayWindows(t *testing.T) {
	first, err := getAdapters(windows.AF_INET, gaaIncludeGateways)
	if err != nil {
		t.Fatal(err)
	}
	for a := first; a != nil; a = a.Next {
		if a.FirstGatewayAddress == nil || a.FirstUnicastAddress == nil {
			continue
		}
		g, err := windows.GUIDFromString(strings.ToUpper(windows.BytePtrToString(a.AdapterName)))
		if err != nil {
			t.Fatal(err)
		}
		gw, mio := InterfaceGateway(*(*[16]byte)(unsafe.Pointer(&g)))
		suo := false
		for u := a.FirstUnicastAddress; u != nil; u = u.Next {
			suo = suo || u.Address.IP().String() == mio
		}
		if net.ParseIP(gw).To4() == nil || !suo {
			t.Error("il router o l'indirizzo della scheda non sono i suoi")
		}
		return
	}
	t.Skip("nessuna scheda con un router")
}
