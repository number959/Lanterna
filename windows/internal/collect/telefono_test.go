package collect

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"lanterna/internal/rete"
	"lanterna/internal/scan"
)

// telefono è una piattaforma senza le misure di un PC: chiamarle è un errore della prova.
type telefono struct {
	fakePlatform
	t       *testing.T
	errRete error
}

func (p *telefono) Adapters() ([]scan.Adapter, error) { return p.adapters, p.errRete }
func (p *telefono) OS() string                        { return "Android 16 (API 36)" }
func (p *telefono) Neighbors() ([]scan.Neighbor, error) {
	p.t.Error("letta la tabella dei vicini: Android la vieta")
	return nil, nil
}
func (p *telefono) Firewall(context.Context) (*scan.FirewallData, error) {
	p.t.Error("letto il firewall")
	return nil, nil
}
func (p *telefono) PC(context.Context) (*scan.PcData, error) {
	p.t.Error("letti i dati del PC")
	return nil, nil
}
func (p *telefono) Elevated() bool { p.t.Error("chiesto dell'amministratore"); return false }
func (p *telefono) Domain() string { p.t.Error("chiesto il dominio"); return "" }

func reteFinta() *fakeNet {
	return &fakeNet{hops: 6, mtu: 1492, silent: map[string]bool{}, rtt: func(string) time.Duration { return 4 * time.Millisecond }}
}

func daTelefono(t *testing.T, p *telefono) *Collector {
	t.Helper()
	rete.Dispositivo = "telefono"
	t.Cleanup(func() { rete.Dispositivo = "PC" })
	p.t, p.n = t, reteFinta()
	return &Collector{Platform: p, Net: fakeNetwork(false), Opt: fastOpts(), Version: "test", Sistema: "android", Host: func() string { return "Samsung SM-S918B" }}
}

func passi(st []Step) (ids []string) {
	for _, s := range st {
		ids = append(ids, s.ID)
	}
	return
}

func TestAnalisiDelTelefono(t *testing.T) {
	c := daTelefono(t, &telefono{fakePlatform: fakePlatform{adapters: homeAdapters}})
	var ultimi atomic.Pointer[[]Step]
	s := c.Run(context.Background(), func(st []Step) { ultimi.Store(&st) })
	if len(s.Errors) != 0 {
		t.Errorf("errori inattesi: %+v", s.Errors)
	}
	voluti := []string{"adapters", "wifi", "gateway", "router", "internet", "trace", "dns", "web", "upnp"}
	if v := passi(*ultimi.Load()); !slices.Equal(v, voluti) {
		t.Errorf("passi %v, voluti %v", v, voluti)
	}
	for _, p := range *ultimi.Load() {
		if p.State != "done" {
			t.Errorf("passo %s: %s", p.ID, p.State)
		}
	}
	if a := s.Agent; a.Platform != "android" || a.Host != "Samsung SM-S918B" || a.OS != "Android 16 (API 36)" || a.Elevated != nil || a.Domain != "" {
		t.Errorf("agente: %+v", a)
	}
	b, _ := json.Marshal(s)
	for _, no := range []string{"elevated", "domain", `"mac"`, `"pc"`, `"firewall"`, `"lan"`} {
		if strings.Contains(string(b), no) {
			t.Errorf("nel rapporto del telefono c'è %s", no)
		}
	}
	if s.Gateway == nil || s.Gateway.Ping == nil || s.Internet == nil || s.DNS == nil || len(s.DNS.System) != 1 {
		t.Errorf("misure mancanti: %+v", s)
	}
}

// Senza una rete da misurare c'è un errore solo, che dice che cosa fare: le altre misure uscirebbero dai dati mobili e
// finirebbero nel rapporto come se fossero di questa rete.
func TestTelefonoSenzaWifi(t *testing.T) {
	mobile := []scan.Adapter{{Name: "rmnet0", Kind: "mobile", Up: true, IPv4: []string{"10.20.30.40/30"}, Gateways: []string{"10.20.30.41"}, DNS: []string{"8.8.8.8"}}}
	c := daTelefono(t, &telefono{fakePlatform: fakePlatform{adapters: mobile}, errRete: errors.New("collega il telefono al Wi-Fi")})
	var ultimi atomic.Pointer[[]Step]
	s := c.Run(context.Background(), func(st []Step) { ultimi.Store(&st) })
	if len(s.Errors) != 1 || s.Errors[0].Message != "collega il telefono al Wi-Fi" {
		t.Errorf("errori: %+v", s.Errors)
	}
	if len(s.Adapters) != 1 || s.Wifi == nil {
		t.Errorf("le schede e il Wi-Fi si leggono lo stesso: %+v", s)
	}
	if s.Gateway != nil || s.Internet != nil || s.DNS != nil {
		t.Errorf("misurata una rete che non è il Wi-Fi: %+v %+v %+v", s.Gateway, s.Internet, s.DNS)
	}
	for _, p := range *ultimi.Load() {
		if voluto := map[bool]string{true: "done", false: "error"}[p.ID == "wifi"]; p.State != voluto {
			t.Errorf("passo %s: %s", p.ID, p.State)
		}
	}
}

func TestLaReteMobileNonSiMisura(t *testing.T) {
	ads := append([]scan.Adapter{{Name: "rmnet0", Kind: "mobile", Up: true, IPv4: []string{"10.20.30.40/30"}, Gateways: []string{"10.20.30.41"}}}, homeAdapters...)
	if gw, ip, _ := pickPrimary(ads); gw != "192.168.1.1" || ip != "192.168.1.34" {
		t.Errorf("scelta %s da %s", gw, ip)
	}
}
