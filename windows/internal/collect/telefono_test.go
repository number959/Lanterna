package collect

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"lanterna/internal/rete"
	"lanterna/internal/scan"
	"lanterna/internal/winapi"
)

// telefono è una piattaforma senza le misure di un PC: chiamarle è un errore della prova.
type telefono struct {
	fakePlatform
	t         *testing.T
	errRete   error
	errSalute error
	poi       func() ([]scan.Adapter, error) // quello che si legge dalla seconda volta in poi; nil = lo stesso
	letto     bool
}

func (p *telefono) Adapters() ([]scan.Adapter, error) {
	if p.letto && p.poi != nil {
		return p.poi()
	}
	p.letto = true
	return p.adapters, p.errRete
}
func (p *telefono) OS() string { return "Android 16 (API 36)" }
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
func (p *telefono) Telefono(context.Context) (*scan.PhoneData, error) {
	return &scan.PhoneData{Battery: &scan.PhoneBattery{LevelPct: 87}}, p.errSalute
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
	voluti := []string{"adapters", "wifi", "gateway", "router", "internet", "trace", "dns", "web", "upnp", "telefono"}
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
	if s.Phone == nil || s.Phone.Battery.LevelPct != 87 {
		t.Errorf("salute del telefono: %+v", s.Phone)
	}
}

// Il passo del telefono non c'è sul PC, e se non riesce lo dice con il suo nome.
func TestSaluteDelTelefono(t *testing.T) {
	for _, s := range (&Collector{Platform: &fakePlatform{}}).passi() {
		if s.ID == "telefono" {
			t.Error("il PC ha il passo del telefono")
		}
	}
	c := daTelefono(t, &telefono{fakePlatform: fakePlatform{adapters: homeAdapters}, errSalute: errors.New("Android non risponde")})
	s := c.Run(context.Background(), nil)
	if len(s.Errors) != 1 || s.Errors[0] != (scan.ProbeError{Probe: "Telefono: spazio, batteria e sistema", Message: "Android non risponde"}) {
		t.Errorf("errori: %+v", s.Errors)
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
	if len(s.Adapters) != 1 || s.Wifi == nil || s.Phone == nil {
		t.Errorf("le schede, il Wi-Fi e il telefono si leggono lo stesso: %+v", s)
	}
	if s.Gateway != nil || s.Internet != nil || s.DNS != nil {
		t.Errorf("misurata una rete che non è il Wi-Fi: %+v %+v %+v", s.Gateway, s.Internet, s.DNS)
	}
	for _, p := range *ultimi.Load() {
		if voluto := map[bool]string{true: "done", false: "error"}[p.ID == "wifi" || p.ID == "telefono"]; p.State != voluto {
			t.Errorf("passo %s: %s", p.ID, p.State)
		}
	}
}

// perde è un telefono che non sente la risposta agli echo con questi numeri, contati dall'inizio.
type perde struct {
	telefono
	persi []int
	fatti int
}

func (p *perde) NewPinger() (winapi.Pinger, error) { return p, nil }
func (p *perde) Close()                            {}
func (p *perde) Echo(dst net.IP, _, _ int, _ bool, _ time.Duration) winapi.EchoResult {
	if p.fatti++; slices.Contains(p.persi, p.fatti) {
		return winapi.EchoResult{Status: winapi.EchoTimeout}
	}
	return winapi.EchoResult{Status: winapi.EchoOK, From: dst, RTT: time.Millisecond}
}

// Una risposta persa su 20 è già «critico», e su un telefono capita: la serie si rifà una volta, e vale la seconda se è pulita.
func TestSerieRifatta(t *testing.T) {
	for nome, v := range map[string]struct {
		persi                []int
		unaVolta             bool
		fatti, ricevuti, chi int // chi è il campione che deve mancare, 0 se nessuno
	}{
		"pulita":                     {fatti: 6, ricevuti: 6},
		"una persa, poi pulita":      {persi: []int{3}, fatti: 12, ricevuti: 6},
		"perse tutte e due le volte": {persi: []int{3, 8, 9}, fatti: 12, ricevuti: 5, chi: 3},
		"poi non risponde più":       {persi: []int{3, 7, 8, 9, 10}, fatti: 10, ricevuti: 5, chi: 3},
		"sul PC non si rifà":         {persi: []int{3}, unaVolta: true, fatti: 6, ricevuti: 5, chi: 3},
	} {
		p := &perde{persi: v.persi}
		c := daTelefono(t, &p.telefono)
		c.Platform, c.Opt.Riprova = p, !v.unaVolta
		st := c.pingSeries(context.Background(), "192.168.1.1", "Router", []int{80})
		if st.Method != "icmp" || st.Sent != 6 || st.Received != v.ricevuti || p.fatti != v.fatti || v.chi > 0 && st.Samples[v.chi-1] != nil {
			t.Errorf("%s: %d echo, %+v", nome, p.fatti, st)
		}
	}
}

// Se la rete cambia a metà le misure sono di due reti, o di nessuna: non restano nel rapporto, e il motivo è scritto.
func TestReteCambiataDuranteLAnalisi(t *testing.T) {
	altra := slices.Clone(homeAdapters)
	altra[0].IPv4, altra[0].Gateways = []string{"10.0.0.7/24"}, []string{"10.0.0.1"}
	for nome, poi := range map[string]struct {
		ads  []scan.Adapter
		err  error
		dice string
	}{
		"caduto":     {nil, ErrScollegato, "collega il telefono al Wi-Fi"},
		"altra rete": {altra, nil, "ripeti l'analisi"},
	} {
		p := &telefono{fakePlatform: fakePlatform{adapters: homeAdapters}, poi: func() ([]scan.Adapter, error) { return poi.ads, poi.err }}
		c := daTelefono(t, p)
		var ultimi atomic.Pointer[[]Step]
		s := c.Run(context.Background(), func(st []Step) { ultimi.Store(&st) })
		if len(s.Errors) != 1 || !strings.Contains(s.Errors[0].Message, "durante l'analisi la rete è cambiata") || !strings.Contains(s.Errors[0].Message, poi.dice) {
			t.Errorf("%s: errori %+v", nome, s.Errors)
		}
		if s.Gateway != nil || s.Internet != nil || s.DNS != nil || s.Wifi == nil || s.Adapters == nil || len(s.Adapters) != len(poi.ads) {
			t.Errorf("%s: %+v", nome, s)
		}
		for _, x := range *ultimi.Load() {
			if voluto := map[bool]string{true: "done", false: "error"}[x.ID == "wifi"]; x.State != voluto {
				t.Errorf("%s, passo %s: %s", nome, x.ID, x.State)
			}
		}
	}
}

func TestLaReteMobileNonSiMisura(t *testing.T) {
	ads := append([]scan.Adapter{{Name: "rmnet0", Kind: "mobile", Up: true, IPv4: []string{"10.20.30.40/30"}, Gateways: []string{"10.20.30.41"}}}, homeAdapters...)
	if gw, ip, _ := pickPrimary(ads); gw != "192.168.1.1" || ip != "192.168.1.34" {
		t.Errorf("scelta %s da %s", gw, ip)
	}
}

// Il documento e il rapporto scrivono l'ora com'è nello Scan: sul telefono dev'essere quella dell'orologio, con il suo fuso.
func TestOraDelTelefono(t *testing.T) {
	prima := time.Local
	time.Local = time.FixedZone("di prova", 2*3600)
	t.Cleanup(func() { time.Local = prima })
	s := daTelefono(t, &telefono{fakePlatform: fakePlatform{adapters: homeAdapters}}).Run(context.Background(), nil)
	if quando, err := time.Parse(time.RFC3339, s.Agent.StartedAt); err != nil || !strings.HasSuffix(s.Agent.StartedAt, "+02:00") || time.Since(quando) > time.Minute {
		t.Errorf("inizio %q, %v", s.Agent.StartedAt, err)
	}
}
