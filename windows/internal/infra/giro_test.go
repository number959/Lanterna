package infra

import (
	"context"
	"errors"
	"fmt"
	"net"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"lanterna/internal/rete"
	"lanterna/internal/scan"
	"lanterna/internal/winapi"
)

// delTelefono è la rete vista da un telefono: un giro solo, niente tabella ARP.
func delTelefono(t *testing.T, rispondono, tacciono []int) (Prims, *atomic.Int32) {
	rete.Dispositivo = "telefono"
	t.Cleanup(func() { rete.Dispositivo = "PC" })
	chiesti := new(atomic.Int32)
	return Prims{
		NewPinger: func() (winapi.Pinger, error) { t.Error("usati i lavoratori del PC"); return nil, errors.New("no") },
		Giro: func(ctx context.Context, ips []net.IP, fatti func(int)) ([]Esito, error) {
			var out []Esito
			for _, h := range rispondono {
				out = append(out, Esito{IP: net.IPv4(192, 168, 10, byte(h)), RTT: 3 * time.Millisecond, TTL: 64})
			}
			for _, h := range tacciono {
				out = append(out, Esito{IP: net.IPv4(192, 168, 10, byte(h)), Tace: true})
			}
			fatti(len(ips))
			return out, ctx.Err()
		},
		LookupAddr: func(context.Context, string) ([]string, error) { chiesti.Add(1); return nil, errors.New("no PTR") },
	}, chiesti
}

func da(a, b int) (out []int) {
	for ; a <= b; a++ {
		out = append(out, a)
	}
	return
}

func inventarioDi(t *testing.T, p Prims, remota bool) *scan.Inventory {
	t.Helper()
	inv, err := Inventory(context.Background(), InventoryRequest{CIDR: "192.168.10.50/24", Gateway: "192.168.10.1", Remote: remota}, p, fast, nil)
	if err != nil {
		t.Fatal(err)
	}
	return inv
}

func elenco(inv *scan.Inventory) string {
	var out []string
	for _, h := range inv.Hosts {
		s := h.IP[len("192.168.10."):]
		if h.RttMs == nil {
			s += "?"
		}
		if h.Self {
			s += "io"
		}
		out = append(out, s)
	}
	return strings.Join(out, " ")
}

func TestGiroDelTelefono(t *testing.T) {
	p, chiesti := delTelefono(t, []int{1, 12}, []int{30, 77})
	var ping string
	inv, err := Inventory(context.Background(), InventoryRequest{CIDR: "192.168.10.50/24", Adapter: "Wi-Fi", Gateway: "192.168.10.1"}, p, fast,
		func(fase string, fatti, totale int) {
			if fase == "ping" {
				ping = fmt.Sprint(fatti, "/", totale)
			}
		})
	if err != nil {
		t.Fatal(err)
	}
	if e := elenco(inv); e != "1 12 30? 50?io 77?" {
		t.Errorf("apparecchi: %s", e)
	}
	if h := inv.Hosts[0]; !h.Gateway || h.TTL != 64 || *h.RttMs != 3 || h.MAC != "" {
		t.Errorf("router: %+v", h)
	}
	if inv.Note != "" || inv.Scanned != 253 || ping != "253/253" {
		t.Errorf("nota %q, esaminati %d, avanzamento %s", inv.Note, inv.Scanned, ping)
	}
	if n := chiesti.Load(); n != 5 {
		t.Errorf("nomi chiesti per %d indirizzi: solo per chi esiste", n)
	}
}

// Se quasi tutti gli indirizzi muti sembrano occupati, qualcuno risponde per loro (proxy ARP) o il telefono non sa dire
// quali sono vuoti: elencarli inventerebbe apparecchi.
func TestGiroFantasmi(t *testing.T) {
	for nome, tacciono := range map[string][]int{"tutti": append(da(2, 49), da(51, 254)...), "quasi tutti": da(60, 254)} {
		p, _ := delTelefono(t, []int{1}, tacciono)
		inv := inventarioDi(t, p, false)
		voluto := "1 50?io"
		if nome == "quasi tutti" { // 195 muti su 252 senza risposta: meno di nove su dieci, si elencano con un avviso
			if len(inv.Hosts) != 197 || !strings.Contains(inv.Note, "195 indirizzi") || !strings.Contains(inv.Note, "risponde per loro") {
				t.Errorf("%s: %d apparecchi, nota %q", nome, len(inv.Hosts), inv.Note)
			}
			continue
		}
		if e := elenco(inv); e != voluto || !strings.Contains(inv.Note, "252 indirizzi") {
			t.Errorf("%s: %s, nota %q", nome, e, inv.Note)
		}
	}
	p, _ := delTelefono(t, []int{1, 12}, da(60, 80))
	if inv := inventarioDi(t, p, true); elenco(inv) != "1 12" || inv.Note != "" {
		t.Errorf("oltre il router chi tace non è una prova: %s, nota %q", elenco(inv), inv.Note)
	}
}

// Un router o un firewall che risponde per gli altri riempie l'elenco di apparecchi che non ci sono: non si può sapere quali, si dice.
func TestGiroRispondePerTutti(t *testing.T) {
	for nome, v := range map[string]struct {
		rispondono, tacciono []int
		nota                 string
	}{
		"tutti":                      {append(da(1, 49), da(51, 254)...), nil, "253 indirizzi su 253"},
		"tre blocchi su quattro":     {append([]int{1}, da(64, 254)...), nil, "192 indirizzi su 253"},
		"un blocco muto":             {[]int{1, 12}, da(192, 254), "63 indirizzi"},
		"una rete grande ma normale": {da(100, 249), da(1, 20), ""},
		"un ufficio":                 {da(1, 28), da(200, 209), ""},
		"due che tacciono":           {[]int{1}, []int{70, 71}, ""},
	} {
		p, _ := delTelefono(t, v.rispondono, v.tacciono)
		inv := inventarioDi(t, p, false)
		if len(inv.Hosts) != len(v.rispondono)+len(v.tacciono)+1 || v.nota == "" && inv.Note != "" || !strings.Contains(inv.Note, v.nota) {
			t.Errorf("%s: %d apparecchi, nota %q", nome, len(inv.Hosts), inv.Note)
		}
	}
}

func TestGiroSoloIlRouter(t *testing.T) {
	p, _ := delTelefono(t, []int{1}, nil)
	if inv := inventarioDi(t, p, false); !strings.Contains(inv.Note, "separati") {
		t.Errorf("nota %q", inv.Note)
	}
	p, _ = delTelefono(t, nil, nil)
	if inv := inventarioDi(t, p, false); !strings.Contains(inv.Note, "Nessuno ha risposto") {
		t.Errorf("nota %q", inv.Note)
	}
	p, _ = delTelefono(t, []int{1, 2}, nil)
	if inv := inventarioDi(t, p, false); inv.Note != "" {
		t.Errorf("nota %q", inv.Note)
	}
}

func TestGiroCheNonParte(t *testing.T) {
	p, _ := delTelefono(t, nil, nil)
	p.Giro = func(context.Context, []net.IP, func(int)) ([]Esito, error) { return nil, errors.New("ping vietato") }
	if _, err := Inventory(context.Background(), InventoryRequest{CIDR: "192.168.10.50/24"}, p, fast, nil); err == nil || !strings.Contains(err.Error(), "ping vietato") {
		t.Errorf("errore %v", err)
	}
	p.Giro = func(ctx context.Context, _ []net.IP, _ func(int)) ([]Esito, error) {
		<-ctx.Done()
		return nil, ctx.Err()
	}
	ctx, basta := context.WithCancel(context.Background())
	basta()
	if _, err := Inventory(ctx, InventoryRequest{CIDR: "192.168.10.50/24"}, p, fast, nil); err == nil || !strings.HasPrefix(err.Error(), "inventario interrotto") {
		t.Errorf("errore %v", err)
	}
}
