package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"mime"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"time"

	"lanterna/internal/bench"
	"lanterna/internal/collect"
	"lanterna/internal/cpuclock"
	"lanterna/internal/defender"
	"lanterna/internal/infra"
	"lanterna/internal/scan"
	"lanterna/internal/sensors"
	"lanterna/internal/space"
	"lanterna/internal/tools"
	"lanterna/internal/winapi"
)

type stubPlatform struct{}

func (stubPlatform) Adapters() ([]scan.Adapter, error) {
	return []scan.Adapter{{Name: "Ethernet", Kind: "ethernet", Up: true, IPv4: []string{"192.168.1.5/24"}, IPv6: []string{}, Gateways: []string{"192.168.1.1"}, DNS: []string{"192.168.1.1"}}}, nil
}
func (stubPlatform) Wifi(context.Context, bool) (*scan.WifiData, error) {
	return nil, errors.New("nessuna scheda Wi-Fi")
}
func (stubPlatform) NewPinger() (winapi.Pinger, error)   { return stubPinger{}, nil }
func (stubPlatform) Neighbors() ([]scan.Neighbor, error) { return []scan.Neighbor{}, nil }
func (stubPlatform) Firewall(context.Context) (*scan.FirewallData, error) {
	return nil, errors.New("n/d")
}
func (stubPlatform) OS() string     { return "test" }
func (stubPlatform) Elevated() bool { return false }
func (stubPlatform) Domain() string { return "" }
func (stubPlatform) PC(context.Context) (*scan.PcData, error) {
	return nil, errors.New("misura disponibile solo su Windows")
}
func (stubPlatform) SampleLoad(context.Context, time.Duration) (*float64, []scan.ProcessInfo) {
	return nil, nil
}
func (stubPlatform) Procs(context.Context, map[uint32]float64, time.Time) (*scan.ProcessesData, error) {
	return nil, errors.New("misura disponibile solo su Windows")
}
func (stubPlatform) Autoruns(context.Context) (*scan.AutorunsData, error) {
	return nil, errors.New("avvio automatico disponibile solo su Windows")
}

type stubPinger struct{}

func (stubPinger) Close() {}
func (stubPinger) Echo(dst net.IP, ttl, size int, df bool, _ time.Duration) winapi.EchoResult {
	return winapi.EchoResult{Status: winapi.EchoOK, From: dst, RTT: 4 * time.Millisecond}
}

func newServer() *Server {
	n := collect.RealNetwork
	n.CheckPorts = func(_ context.Context, _ string, p []scan.PortCheck, _ time.Duration) []scan.PortCheck { return p }
	n.RouterWeb = func(context.Context, string, bool) (*scan.RouterWeb, error) { return nil, errors.New("no") }
	n.MeasureDNS = func(_ context.Context, s, l string, _ []string) scan.DNSServerResult {
		return scan.DNSServerResult{Server: s, Label: l, OK: true, TimeMs: scan.Ptr(9.0)}
	}
	n.DiscoverUpnp = func(context.Context, string, time.Duration) (*scan.UpnpData, error) {
		return &scan.UpnpData{Devices: []scan.UpnpDevice{}}, nil
	}
	n.HTTPCheck = func(_ context.Context, u string) scan.HTTPCheck { return scan.HTTPCheck{URL: u, OK: true} }
	c := &collect.Collector{Platform: stubPlatform{}, Net: n, Version: "t",
		Opt: collect.Options{PingCount: 3, PingInterval: time.Millisecond, PingTimeout: 10 * time.Millisecond, MaxHops: 4}}
	return &Server{
		Collector: c,
		Version:   "t",
		Web: fstest.MapFS{
			"index.html":           {Data: []byte("<!doctype html><title>STARNET Polaris</title>")},
			"assets/inter.woff2":   {Data: []byte("wOF2\x00\x01\x00\x00")},
			"assets/index-abc.css": {Data: []byte("body{}")},
			"favicon.ico":          {Data: []byte("\x00\x00\x01\x00\x01\x00")},
			"assets/frase-abc.ogg": {Data: []byte("OggS\x00\x02\x00\x00")},
		},
		Ping: c.QuickPing,
	}
}

func do(t *testing.T, h http.Handler, method, url string, hdr map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, url, nil)
	req.Host = "127.0.0.1:8737"
	for k, v := range hdr {
		if k == "Host" {
			req.Host = v
		} else {
			req.Header.Set(k, v)
		}
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestGuards(t *testing.T) {
	h := newServer().Handler()
	if r := do(t, h, "GET", "/api/info", map[string]string{"Host": "evil.example:8737"}); r.Code != 403 {
		t.Fatalf("Host estraneo accettato: %d", r.Code)
	}
	if r := do(t, h, "GET", "/api/info", map[string]string{"Host": "localhost:8737"}); r.Code != 200 {
		t.Fatalf("localhost rifiutato: %d", r.Code)
	}
	if r := do(t, h, "POST", "/api/scan", map[string]string{"Origin": "https://evil.example"}); r.Code != 403 {
		t.Fatalf("POST da altra origine accettato: %d", r.Code)
	}
	if r := do(t, h, "POST", "/api/scan", map[string]string{"Sec-Fetch-Site": "cross-site"}); r.Code != 403 {
		t.Fatalf("POST cross-site accettato: %d", r.Code)
	}
	// Anche le GET delle API da un'altra pagina web (<img src=".../api/processes">):
	// farebbero partire letture pesanti. Dalla stessa origine o digitate a mano sì.
	s := newServer()
	calls := 0
	s.Processes = func(context.Context) (*scan.ProcessesData, error) {
		calls++
		return &scan.ProcessesData{Items: []scan.ProcessDetail{}}, nil
	}
	hp := s.Handler()
	for _, path := range []string{"/api/processes", "/api/crashes", "/api/info"} {
		if r := do(t, hp, "GET", path, map[string]string{"Sec-Fetch-Site": "cross-site"}); r.Code != 403 {
			t.Errorf("GET %s cross-site accettato: %d", path, r.Code)
		}
	}
	if calls != 0 {
		t.Fatalf("lettura dei processi partita da un'altra pagina: %d", calls)
	}
	for _, site := range []string{"same-origin", "none", ""} {
		if r := do(t, hp, "GET", "/api/processes", map[string]string{"Sec-Fetch-Site": site}); r.Code != 200 {
			t.Errorf("GET /api/processes con Sec-Fetch-Site %q: %d", site, r.Code)
		}
	}
	if r := do(t, hp, "GET", "/", map[string]string{"Sec-Fetch-Site": "cross-site"}); r.Code != 200 {
		t.Errorf("pagina dell'interfaccia: %d", r.Code)
	}
	r := do(t, h, "GET", "/", nil)
	if r.Code != 200 || !strings.Contains(r.Header().Get("Content-Security-Policy"), "default-src 'self'") || r.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("intestazioni di sicurezza mancanti: %d %v", r.Code, r.Header())
	}
	// La finestra riapre sempre sulla stessa porta: dopo un aggiornamento non deve mostrare la pagina di prima.
	if c := r.Header().Get("Cache-Control"); c != "no-cache" {
		t.Errorf("la pagina può restare quella della versione di prima: Cache-Control %q", c)
	}
}

// I file dell'interfaccia escono con il tipo giusto: con nosniff il browser
// rifiuterebbe un foglio di stile servito come testo generico. Vale anche per
// le registrazioni della narrazione delle videoguide.
func TestStaticTypes(t *testing.T) {
	h := newServer().Handler()
	attesi := map[string]string{"/assets/inter.woff2": "font/woff2", "/assets/index-abc.css": "text/css; charset=utf-8", "/favicon.ico": "image/x-icon", "/assets/frase-abc.ogg": "audio/ogg"}
	controlla := func(caso string) {
		for path, want := range attesi {
			if r := do(t, h, "GET", path, nil); r.Code != 200 || r.Header().Get("Content-Type") != want {
				t.Errorf("%s, %s: %d %q, atteso %q", caso, path, r.Code, r.Header().Get("Content-Type"), want)
			}
		}
	}
	controlla("sistema della prova")
	// Dove gira la prova il sistema e Go conoscono già quasi tutti questi tipi, quindi fin qui la dichiarazione
	// dell'agente potrebbe anche mancare. Si finge allora un sistema che riporta un tipo sbagliato, come può fare
	// il registro di Windows, e si controlla che la dichiarazione dell'agente vinca.
	// Comunque finisca la prova, i tipi tornano quelli dell'agente per le prove che seguono.
	t.Cleanup(declareStaticTypes)
	for _, ext := range []string{".woff2", ".ico", ".ogg"} {
		if err := mime.AddExtensionType(ext, "application/x-sbagliato"); err != nil {
			t.Fatal(err)
		}
	}
	declareStaticTypes()
	controlla("sistema con tipi sbagliati")
}

func TestScanLifecycle(t *testing.T) {
	s := newServer()
	h := s.Handler()
	if r := do(t, h, "GET", "/api/scan", nil); r.Code != 204 {
		t.Fatalf("scan prima dell'analisi: %d", r.Code)
	}
	if r := do(t, h, "POST", "/api/scan", map[string]string{"Origin": "http://127.0.0.1:8737"}); r.Code != 202 {
		t.Fatalf("avvio: %d %s", r.Code, r.Body)
	}
	s.Wait()
	var p progress
	_ = json.Unmarshal(do(t, h, "GET", "/api/progress", nil).Body.Bytes(), &p)
	if p.Running || len(p.Steps) == 0 {
		t.Fatalf("avanzamento: %+v", p)
	}
	r := do(t, h, "GET", "/api/scan", nil)
	var sc scan.Scan
	if err := json.Unmarshal(r.Body.Bytes(), &sc); err != nil || r.Code != 200 {
		t.Fatalf("%d %v", r.Code, err)
	}
	if sc.Gateway == nil || sc.Gateway.IP != "192.168.1.1" || sc.Gateway.Ping.Received != 3 {
		t.Fatalf("scan: %+v", sc.Gateway)
	}
	if r.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("le API non devono essere messe in cache")
	}
	// Dopo l'analisi il monitor conosce il router.
	var pr struct {
		IP string   `json:"ip"`
		Ms *float64 `json:"ms"`
	}
	_ = json.Unmarshal(do(t, h, "GET", "/api/ping?target=gateway", nil).Body.Bytes(), &pr)
	if pr.IP != "192.168.1.1" || pr.Ms == nil || *pr.Ms < 4 {
		t.Fatalf("ping: %+v", pr)
	}
	if r := do(t, h, "GET", "/api/ping?target=8.8.4.4", nil); r.Code != 400 {
		t.Fatalf("target arbitrario accettato: %d", r.Code)
	}
}

// Il monitor misura anche il primo nodo dell'operatore e il DNS in uso: li prende dall'ultima analisi. Quello che non si
// conosce non è «senza risposta»: 404, e la pagina lo dice.
func TestPingOperatoreNomi(t *testing.T) {
	s := newServer()
	h := s.Handler()
	for _, target := range []string{"gateway", "operatore", "nomi"} {
		if r := do(t, h, "GET", "/api/ping?target="+target, nil); r.Code != 404 {
			t.Errorf("%s prima dell'analisi: %d", target, r.Code)
		}
	}
	if r := do(t, h, "GET", "/api/ping?target=internet", nil); r.Code != 200 {
		t.Errorf("internet prima dell'analisi: %d", r.Code)
	}
	var chiesti []string
	s.Collector.Net.MeasureDNS = func(_ context.Context, server, _ string, nomi []string) scan.DNSServerResult {
		chiesti = append(chiesti, fmt.Sprint(server, len(nomi)))
		return scan.DNSServerResult{Server: server, OK: server != "10.0.0.9", TimeMs: scan.Ptr(9.0)}
	}
	s.bersagli(&scan.Scan{
		Internet: &scan.InternetData{Traceroute: []scan.Hop{
			{TTL: 1, IP: "192.168.1.1", RttMs: scan.Ptr(1.0)}, {TTL: 2}, {TTL: 3, IP: "10.20.30.40", RttMs: scan.Ptr(6.0)},
			{TTL: 4, IP: "81.0.0.7", RttMs: scan.Ptr(8.0)}, {TTL: 5, IP: "1.1.1.1", RttMs: scan.Ptr(9.0)},
		}},
		DNS: &scan.DNSData{System: []scan.DNSServerResult{{Server: "10.0.0.9"}, {Server: "192.168.1.5", OK: true}, {Server: "8.8.8.8", OK: true}}},
	})
	for target, ip := range map[string]string{"operatore": "81.0.0.7", "nomi": "192.168.1.5"} {
		var pr struct {
			IP string   `json:"ip"`
			Ms *float64 `json:"ms"`
		}
		r := do(t, h, "GET", "/api/ping?target="+target, nil)
		if _ = json.Unmarshal(r.Body.Bytes(), &pr); r.Code != 200 || pr.IP != ip || pr.Ms == nil {
			t.Errorf("%s: %d %s", target, r.Code, r.Body)
		}
	}
	// Una domanda sola per volta al DNS, e solo a quello in uso.
	if fmt.Sprint(chiesti) != "[192.168.1.51]" {
		t.Errorf("domande al DNS: %v", chiesti)
	}
	// Un'analisi nuova dimentica i bersagli della rete di prima.
	s.bersagli(&scan.Scan{})
	if r := do(t, h, "GET", "/api/ping?target=operatore", nil); r.Code != 404 {
		t.Errorf("operatore della rete di prima: %d", r.Code)
	}
}

func TestPrimoNodo(t *testing.T) {
	salto := func(ttl int, ip string) scan.Hop { return scan.Hop{TTL: ttl, IP: ip, RttMs: scan.Ptr(1.0)} }
	for nome, caso := range map[string]struct {
		salti  []scan.Hop
		atteso string
	}{
		"dopo gli indirizzi privati":           {[]scan.Hop{salto(1, "192.168.1.1"), salto(2, "10.0.0.1"), salto(3, "81.0.0.7")}, "81.0.0.7"},
		"lo spazio condiviso è dell'operatore": {[]scan.Hop{salto(1, "192.168.1.1"), salto(2, "100.70.0.1"), salto(3, "81.0.0.7")}, "100.70.0.1"},
		"la destinazione non è l'operatore":    {[]scan.Hop{salto(1, "192.168.1.1"), {TTL: 2}, salto(3, "1.1.1.1")}, ""},
		"nessun salto":                         {nil, ""},
		"testo che non è un indirizzo":         {[]scan.Hop{salto(1, "boh")}, ""},
	} {
		if v := primoNodo(caso.salti, "1.1.1.1"); v != caso.atteso {
			t.Errorf("%s: %q, atteso %q", nome, v, caso.atteso)
		}
	}
}

func TestConcurrentStart(t *testing.T) {
	s := newServer()
	if !s.Start() {
		t.Fatal("primo avvio rifiutato")
	}
	if s.Start() {
		t.Fatal("secondo avvio accettato durante l'analisi")
	}
	s.Wait()
}

func doBody(t *testing.T, h http.Handler, method, url, ctype, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, url, strings.NewReader(body))
	req.Host = "127.0.0.1:8737"
	req.Header.Set("Origin", "http://127.0.0.1:8737")
	if ctype != "" {
		req.Header.Set("Content-Type", ctype)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

// Rete finta per inventario e verifiche: rispondono solo .1 e .9.
func infraServer() *Server {
	s := newServer()
	s.Infra = &infra.Prims{
		NewPinger: func() (winapi.Pinger, error) {
			return silentPinger{alive: map[string]bool{"192.168.1.1": true, "192.168.1.9": true}}, nil
		},
		Neighbors: func() ([]scan.Neighbor, error) {
			return []scan.Neighbor{{IP: "192.168.1.1", MAC: "a4:2b:b0:00:00:01"}, {IP: "192.168.1.40", MAC: "00:1b:a9:00:00:40"}}, nil
		},
		Dial: func(ctx context.Context, addr string, timeout time.Duration) (time.Duration, error) {
			if addr == "192.168.1.9:443" {
				return time.Millisecond, nil
			}
			return 0, errors.New("i/o timeout")
		},
	}
	s.InfraOpt = infra.Options{Interval: time.Microsecond, Workers: 4, PingTimeout: time.Millisecond, DialTimeout: time.Millisecond, NameTimeout: time.Millisecond}
	return s
}

type silentPinger struct{ alive map[string]bool }

func (silentPinger) Close() {}
func (p silentPinger) Echo(dst net.IP, ttl, size int, df bool, _ time.Duration) winapi.EchoResult {
	if p.alive[dst.String()] {
		return winapi.EchoResult{Status: winapi.EchoOK, From: dst, RTT: 2 * time.Millisecond}
	}
	return winapi.EchoResult{Status: winapi.EchoTimeout}
}

func TestInventoryEndpoint(t *testing.T) {
	s := infraServer()
	h := s.Handler()
	if r := doBody(t, h, "POST", "/api/inventory", "text/plain", `{"authorized":true}`); r.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("corpo non JSON accettato: %d", r.Code)
	}
	if r := doBody(t, h, "POST", "/api/inventory", "application/json", `{"authorized":false}`); r.Code != http.StatusBadRequest {
		t.Fatalf("senza conferma: %d", r.Code)
	}
	r := doBody(t, h, "POST", "/api/inventory", "application/json", `{"authorized":true}`)
	if r.Code != http.StatusAccepted || !strings.Contains(r.Body.String(), "192.168.1.5/24") {
		t.Fatalf("avvio: %d %s", r.Code, r.Body)
	}
	s.WaitInventory()
	var st inventoryState
	if err := json.Unmarshal(do(t, h, "GET", "/api/inventory", nil).Body.Bytes(), &st); err != nil {
		t.Fatal(err)
	}
	if st.Running || st.Error != "" || st.Result == nil || st.Result.Subnet != "192.168.1.0/24" {
		t.Fatalf("stato: %+v", st)
	}
	ips := []string{}
	for _, x := range st.Result.Hosts {
		ips = append(ips, x.IP)
	}
	if strings.Join(ips, ",") != "192.168.1.1,192.168.1.5,192.168.1.9,192.168.1.40" {
		t.Fatalf("host: %v", ips)
	}
}

func TestInventoryNonDisponibile(t *testing.T) {
	h := newServer().Handler() // senza Infra
	if r := doBody(t, h, "POST", "/api/inventory", "application/json", `{"authorized":true}`); r.Code != http.StatusNotImplemented {
		t.Fatalf("%d", r.Code)
	}
}

func TestReachEndpoint(t *testing.T) {
	h := infraServer().Handler()
	if r := do(t, h, "GET", "/api/reach", nil); r.Code != http.StatusNoContent {
		t.Fatalf("prima della verifica: %d", r.Code)
	}
	if r := doBody(t, h, "POST", "/api/reach", "application/json", `{"targets":[]}`); r.Code != http.StatusBadRequest {
		t.Fatalf("nessuna destinazione: %d", r.Code)
	}
	r := doBody(t, h, "POST", "/api/reach", "application/json", `{"targets":[{"host":"192.168.1.9","port":443,"expect":"reachable"},{"host":"10.9.9.9","port":3389,"expect":"isolated"},{"host":"8.8.8.8","port":53,"expect":"reachable"}]}`)
	var rd scan.ReachData
	if err := json.Unmarshal(r.Body.Bytes(), &rd); err != nil || r.Code != 200 {
		t.Fatalf("%d %v %s", r.Code, err, r.Body)
	}
	if rd.From != "192.168.1.5" || len(rd.Results) != 3 || rd.Results[0].Status != "open" || !rd.Results[0].OK || rd.Results[1].Status != "filtered" || !rd.Results[1].OK || rd.Results[2].Status != "refused" {
		t.Fatalf("risultati: %+v", rd)
	}
	if r := do(t, h, "GET", "/api/reach", nil); r.Code != 200 {
		t.Fatalf("ultime verifiche: %d", r.Code)
	}
	// Da un'altra origine nemmeno con il JSON giusto.
	req := httptest.NewRequest("POST", "/api/reach", strings.NewReader(`{"targets":[{"host":"192.168.1.9","port":443,"expect":"reachable"}]}`))
	req.Host = "127.0.0.1:8737"
	req.Header.Set("Origin", "https://evil.example")
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 403 {
		t.Fatalf("POST da altra origine: %d", rec.Code)
	}
}

func TestBenchEndpoint(t *testing.T) {
	s := newServer()
	release := make(chan struct{})
	s.BenchCPU = func(ctx context.Context, report bench.Report) (*scan.CPUBench, error) {
		report(bench.Progress{Phase: "multi", Done: 0.5, Samples: []float64{100}})
		select {
		case <-release:
			return &scan.CPUBench{Threads: 8, SingleMBs: 40, MultiMBs: 250, SustainedMBs: 240}, nil
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	var gotDrive string
	s.BenchDisk = func(_ context.Context, drive string, _ bench.Report) (*scan.DiskBench, error) {
		gotDrive = drive
		return &scan.DiskBench{Drive: drive, FileMB: 1024, SeqReadMBs: 3000}, nil
	}
	h := s.Handler()
	post := func(body string) *httptest.ResponseRecorder {
		return doBody(t, h, "POST", "/api/bench", "application/json", body)
	}
	if r := doBody(t, h, "POST", "/api/bench", "text/plain", `{"kind":"cpu"}`); r.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("corpo non JSON: %d", r.Code)
	}
	for body, code := range map[string]int{
		`{"kind":"gpu"}`:                                http.StatusBadRequest,
		`{"kind":"disk","drive":"C:"}`:                  http.StatusBadRequest, // manca la conferma
		`{"kind":"disk","drive":"rete","confirm":true}`: http.StatusBadRequest,
	} {
		if r := post(body); r.Code != code {
			t.Fatalf("%s: %d %s", body, r.Code, r.Body)
		}
	}

	// Test del processore: un secondo avvio e un'analisi vengono rifiutati.
	if r := post(`{"kind":"cpu"}`); r.Code != http.StatusAccepted {
		t.Fatalf("avvio: %d %s", r.Code, r.Body)
	}
	if r := post(`{"kind":"cpu"}`); r.Code != http.StatusConflict {
		t.Fatalf("doppio avvio: %d", r.Code)
	}
	if r := do(t, h, "POST", "/api/scan", nil); r.Code != http.StatusConflict || !strings.Contains(r.Body.String(), "test della CPU o del disco") {
		t.Fatalf("analisi durante il test: %d %s", r.Code, r.Body)
	}
	var st benchState
	for i := 0; i < 100 && st.Progress == nil; i++ {
		_ = json.Unmarshal(do(t, h, "GET", "/api/bench", nil).Body.Bytes(), &st)
		time.Sleep(5 * time.Millisecond)
	}
	if !st.Running || st.Kind != "cpu" || st.Progress == nil || st.Progress.Phase != "multi" {
		t.Fatalf("avanzamento: %+v", st)
	}
	close(release)
	s.WaitBench()
	st = benchState{}
	_ = json.Unmarshal(do(t, h, "GET", "/api/bench", nil).Body.Bytes(), &st)
	if st.Running || st.CPU == nil || st.CPU.MultiMBs != 250 || st.Error != "" {
		t.Fatalf("risultato: %+v", st)
	}

	// Test del disco: lettera normalizzata, risultato conservato accanto a
	// quello del processore.
	if r := post(`{"kind":"disk","drive":"d","confirm":true}`); r.Code != http.StatusAccepted {
		t.Fatalf("disco: %d %s", r.Code, r.Body)
	}
	s.WaitBench()
	st = benchState{}
	_ = json.Unmarshal(do(t, h, "GET", "/api/bench", nil).Body.Bytes(), &st)
	if gotDrive != "D:" || st.Disk == nil || st.Disk.Drive != "D:" || st.CPU == nil {
		t.Fatalf("disco: %q %+v", gotDrive, st)
	}
}

func TestBenchStopAndScanExclusion(t *testing.T) {
	s := newServer()
	s.BenchCPU = func(ctx context.Context, _ bench.Report) (*scan.CPUBench, error) {
		<-ctx.Done()
		return nil, ctx.Err()
	}
	h := s.Handler()
	if r := doBody(t, h, "POST", "/api/bench", "application/json", `{"kind":"cpu"}`); r.Code != http.StatusAccepted {
		t.Fatal(r.Code)
	}
	if r := do(t, h, "DELETE", "/api/bench", nil); r.Code != 200 || !strings.Contains(r.Body.String(), "true") {
		t.Fatalf("interruzione: %d %s", r.Code, r.Body)
	}
	s.WaitBench()
	var st benchState
	_ = json.Unmarshal(do(t, h, "GET", "/api/bench", nil).Body.Bytes(), &st)
	if st.Running || st.Error != "test interrotto" || st.CPU != nil {
		t.Fatalf("dopo l'interruzione: %+v", st)
	}
	if r := do(t, h, "DELETE", "/api/bench", map[string]string{"Origin": "https://evil.example"}); r.Code != http.StatusForbidden {
		t.Fatalf("DELETE da altra origine: %d", r.Code)
	}
	// Durante un'analisi il test non parte.
	s.mu.Lock()
	s.running = true
	s.mu.Unlock()
	if r := doBody(t, h, "POST", "/api/bench", "application/json", `{"kind":"cpu"}`); r.Code != http.StatusConflict || !strings.Contains(r.Body.String(), "analisi in corso") {
		t.Fatalf("test durante l'analisi: %d %s", r.Code, r.Body)
	}
	s.mu.Lock()
	s.running = false
	s.mu.Unlock()
	// Unità non adatta: rifiutata subito, senza avviare nulla.
	s.BenchDisk = func(context.Context, string, bench.Report) (*scan.DiskBench, error) {
		t.Fatal("test avviato")
		return nil, nil
	}
	s.BenchDrive = func(d string) error { return errors.New(d + " non è un disco locale o rimovibile") }
	if r := doBody(t, h, "POST", "/api/bench", "application/json", `{"kind":"disk","drive":"Q:","confirm":true}`); r.Code != http.StatusUnprocessableEntity || !strings.Contains(r.Body.String(), "Q:") {
		t.Fatalf("unità non adatta: %d %s", r.Code, r.Body)
	}
	// Senza funzioni di test configurate: non disponibile.
	s.BenchCPU = nil
	if r := doBody(t, h, "POST", "/api/bench", "application/json", `{"kind":"cpu"}`); r.Code != http.StatusNotImplemented {
		t.Fatalf("non disponibile: %d", r.Code)
	}
}

func TestDefenderEndpoint(t *testing.T) {
	s := newServer()
	h := s.Handler()
	// Senza Defender configurato: non disponibile; azioni arbitrarie rifiutate.
	if r := doBody(t, h, "POST", "/api/defender", "application/json", `{"action":"quick"}`); r.Code != http.StatusNotImplemented {
		t.Fatalf("non disponibile: %d", r.Code)
	}
	release := make(chan struct{})
	var got []string
	var mu sync.Mutex
	s.DefenderRun = func(ctx context.Context, action, _ string, _ func(*defender.Prep)) (*defender.Result, error) {
		mu.Lock()
		got = append(got, action)
		mu.Unlock()
		select {
		case <-release:
			return &defender.Result{Action: action, Message: "Scansione rapida completata: nessuna nuova minaccia rilevata.", Threats: []scan.Threat{}}, nil
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	for body, code := range map[string]int{`{"action":"format"}`: 400, `{}`: 400} {
		if r := doBody(t, h, "POST", "/api/defender", "application/json", body); r.Code != code {
			t.Fatalf("%s: %d", body, r.Code)
		}
	}
	if r := doBody(t, h, "POST", "/api/defender", "text/plain", `{"action":"quick"}`); r.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("senza JSON: %d", r.Code)
	}
	if r := doBody(t, h, "POST", "/api/defender", "application/json", `{"action":"quick"}`); r.Code != http.StatusAccepted {
		t.Fatalf("avvio: %d %s", r.Code, r.Body)
	}
	// Una sola operazione alla volta, e niente test di velocità nel frattempo.
	if r := doBody(t, h, "POST", "/api/defender", "application/json", `{"action":"update"}`); r.Code != http.StatusConflict {
		t.Fatalf("seconda operazione: %d", r.Code)
	}
	s.BenchCPU = func(context.Context, bench.Report) (*scan.CPUBench, error) { t.Fatal("test avviato"); return nil, nil }
	if r := doBody(t, h, "POST", "/api/bench", "application/json", `{"kind":"cpu"}`); r.Code != http.StatusConflict || !strings.Contains(r.Body.String(), "Defender") {
		t.Fatalf("test durante la scansione: %d %s", r.Code, r.Body)
	}
	var st defenderState
	_ = json.Unmarshal(do(t, h, "GET", "/api/defender", nil).Body.Bytes(), &st)
	if !st.Running || st.Action != "quick" || st.StartedAt == "" {
		t.Fatalf("in corso: %+v", st)
	}
	close(release)
	s.WaitDefender()
	_ = json.Unmarshal(do(t, h, "GET", "/api/defender", nil).Body.Bytes(), &st)
	if st.Running || st.Error != "" || st.Result == nil || !strings.Contains(st.Result.Message, "nessuna nuova minaccia") {
		t.Fatalf("esito: %+v", st)
	}

	// Interruzione di una scansione completa (che altrimenti non finirebbe).
	release = make(chan struct{})
	if r := doBody(t, h, "POST", "/api/defender", "application/json", `{"action":"full"}`); r.Code != http.StatusAccepted {
		t.Fatalf("scansione completa: %d", r.Code)
	}
	if r := do(t, h, "DELETE", "/api/defender", nil); r.Code != 200 || !strings.Contains(r.Body.String(), "true") {
		t.Fatalf("interruzione: %d %s", r.Code, r.Body)
	}
	s.WaitDefender()
	_ = json.Unmarshal(do(t, h, "GET", "/api/defender", nil).Body.Bytes(), &st)
	if st.Running || st.Error != "operazione interrotta" {
		t.Fatalf("dopo l'interruzione: %+v", st)
	}
	// Durante un test di velocità la scansione non parte.
	s.benchMu.Lock()
	s.benchRunning = true
	s.benchMu.Unlock()
	if r := doBody(t, h, "POST", "/api/defender", "application/json", `{"action":"quick"}`); r.Code != http.StatusConflict {
		t.Fatalf("scansione durante il test: %d", r.Code)
	}
	s.benchMu.Lock()
	s.benchRunning = false
	s.benchMu.Unlock()
	// Defender assente: rifiutato subito.
	s.DefenderReady = func() error { return defender.ErrUnavailable }
	if r := doBody(t, h, "POST", "/api/defender", "application/json", `{"action":"quick"}`); r.Code != http.StatusUnprocessableEntity {
		t.Fatalf("Defender assente: %d", r.Code)
	}
	mu.Lock()
	defer mu.Unlock()
	if strings.Join(got, ",") != "quick,full" {
		t.Fatalf("azioni eseguite: %v", got)
	}
}

func TestToolsEndpoints(t *testing.T) {
	s := newServer()
	h := s.Handler()
	if r := do(t, h, "GET", "/api/tools", nil); r.Code != 200 || !strings.Contains(r.Body.String(), `"installed":{}`) || !strings.Contains(r.Body.String(), `"bundled":{}`) {
		t.Fatalf("senza rilevamento: %d %s", r.Code, r.Body)
	}
	if r := doBody(t, h, "POST", "/api/open", "application/json", `{"tool":"task-manager","target":"app"}`); r.Code != http.StatusNotImplemented {
		t.Fatalf("non disponibile: %d", r.Code)
	}
	var opened []string
	s.Tools = func() map[string]tools.Installed {
		return map[string]tools.Installed{"cpu-z": {Version: "2.10", Path: `C:\Program Files\CPUID\CPU-Z\cpuz.exe`}}
	}
	s.Bundled = func() map[string]tools.Included {
		return map[string]tools.Included{
			"crystaldiskinfo": {Version: "9.9.2", Path: `C:\Polaris\strumenti\CrystalDiskInfo\DiskInfo64.exe`},
			"crystaldiskmark": {Version: "9.0.3", Problem: "file modificato"},
		}
	}
	s.OpenTool = func(id, target string) error {
		switch {
		case id == "hwinfo" && target == "app":
			return tools.ErrNotInstalled
		case id == "crystaldiskmark" && target == "app":
			return tools.ErrModified
		case id == "windows-security":
			return tools.ErrCancelled
		}
		opened = append(opened, id+":"+target)
		return nil
	}
	r := do(t, h, "GET", "/api/tools", nil)
	if r.Code != 200 || !strings.Contains(r.Body.String(), `"cpu-z":{"version":"2.10"}`) || strings.Contains(r.Body.String(), "Program Files") {
		t.Fatalf("elenco (senza percorsi): %s", r.Body)
	}
	if !strings.Contains(r.Body.String(), `"crystaldiskinfo":{"version":"9.9.2"}`) || !strings.Contains(r.Body.String(), `"crystaldiskmark":{"version":"9.0.3","problem":"file modificato"}`) || strings.Contains(r.Body.String(), "strumenti") {
		t.Fatalf("programmi inclusi (senza percorsi): %s", r.Body)
	}
	cases := []struct {
		body string
		code int
	}{
		{`{"tool":"task-manager","target":"app"}`, 200},
		{`{"tool":"cpu-z","target":"site"}`, 200},
		{`{"tool":"cpu-z","target":"app"}`, 200},
		{`{"tool":"hwinfo","target":"app"}`, 422},
		{`{"tool":"crystaldiskinfo","target":"app"}`, 200},
		{`{"tool":"crystaldiskmark","target":"app"}`, 422},
		{`{"tool":"windows-security","target":"app"}`, 409},
		{`{"tool":"cmd.exe","target":"app"}`, 404},
		{`{"tool":"C:\\Windows\\System32\\cmd.exe","target":"app"}`, 404},
		{`{"tool":"windows-update","target":"site"}`, 400},
		{`{"tool":"cpu-z","target":"https://evil.example"}`, 400},
	}
	for _, c := range cases {
		if r := doBody(t, h, "POST", "/api/open", "application/json", c.body); r.Code != c.code {
			t.Errorf("%s: %d %s", c.body, r.Code, r.Body)
		}
	}
	if r := doBody(t, h, "POST", "/api/open", "text/plain", `{"tool":"task-manager","target":"app"}`); r.Code != http.StatusUnsupportedMediaType {
		t.Errorf("senza JSON: %d", r.Code)
	}
	if strings.Join(opened, ",") != "task-manager:app,cpu-z:site,cpu-z:app,crystaldiskinfo:app" {
		t.Fatalf("aperti: %v", opened)
	}
}

func TestToolsFetchEndpoints(t *testing.T) {
	s := newServer()
	h := s.Handler()
	if r := doBody(t, h, "POST", "/api/tools/fetch", "application/json", `{"tool":"cpu-z"}`); r.Code != http.StatusNotImplemented {
		t.Fatalf("non disponibile: %d", r.Code)
	}
	release := make(chan struct{})
	var removed []string
	s.FetchTool = func(ctx context.Context, id string, progress func(done, total int64)) (tools.Downloaded, error) {
		progress(1<<20, 5<<20)
		select {
		case <-release:
			return tools.Downloaded{Version: "3.01", Signer: "CPUID"}, nil
		case <-ctx.Done():
			return tools.Downloaded{}, errors.New("download interrotto")
		}
	}
	s.RemoveTool = func(id string) error { removed = append(removed, id); return nil }
	s.Portable = func() map[string]tools.Downloaded {
		return map[string]tools.Downloaded{"autoruns": {Version: "14.21", Signer: "Microsoft Corporation", Date: "2026-10-19", Path: `C:\Users\Anna\AppData\Local\STARNET Polaris\strumenti\autoruns\Autoruns64.exe`}}
	}
	for _, c := range []struct {
		body string
		code int
	}{
		{`{"tool":"cmd.exe"}`, 404},
		{`{"tool":"crystaldiskinfo"}`, 400}, // incluso nel pacchetto, non si scarica
		{`{"tool":"memtest86"}`, 400},
	} {
		if r := doBody(t, h, "POST", "/api/tools/fetch", "application/json", c.body); r.Code != c.code {
			t.Errorf("%s: %d %s", c.body, r.Code, r.Body)
		}
	}
	if r := doBody(t, h, "POST", "/api/tools/fetch", "text/plain", `{"tool":"cpu-z"}`); r.Code != http.StatusUnsupportedMediaType {
		t.Errorf("senza JSON: %d", r.Code)
	}
	if r := doBody(t, h, "POST", "/api/tools/fetch", "application/json", `{"tool":"cpu-z"}`); r.Code != http.StatusAccepted {
		t.Fatalf("avvio: %d %s", r.Code, r.Body)
	}
	if r := doBody(t, h, "POST", "/api/tools/fetch", "application/json", `{"tool":"hwinfo"}`); r.Code != http.StatusConflict {
		t.Errorf("secondo download: %d", r.Code)
	}
	if r := doBody(t, h, "POST", "/api/tools/remove", "application/json", `{"tool":"cpu-z"}`); r.Code != http.StatusConflict {
		t.Errorf("eliminazione durante il download: %d", r.Code)
	}
	// Attende lo stato voluto: in corso con l'avanzamento già riferito, oppure finito.
	waitFetch := func(running bool) string {
		t.Helper()
		for i := 0; i < 300; i++ {
			r := do(t, h, "GET", "/api/tools", nil)
			body := r.Body.String()
			if strings.Contains(body, `"running":`+strconv.FormatBool(running)) && !strings.Contains(body, `"total":-1`) {
				return body
			}
			time.Sleep(10 * time.Millisecond)
		}
		t.Fatal("stato del download non raggiunto")
		return ""
	}
	body := waitFetch(true)
	if !strings.Contains(body, `"fetch":{"running":true,"tool":"cpu-z","done":1048576,"total":5242880}`) {
		t.Errorf("avanzamento: %s", body)
	}
	if !strings.Contains(body, `"autoruns":{"version":"14.21","signer":"Microsoft Corporation","date":"2026-10-19"}`) || strings.Contains(body, "AppData") {
		t.Errorf("copie scaricate (senza percorsi): %s", body)
	}
	close(release)
	body = waitFetch(false)
	if strings.Contains(body, `"error"`) {
		t.Errorf("download riuscito con errore: %s", body)
	}
	// Un secondo download, interrotto.
	release = make(chan struct{})
	if r := doBody(t, h, "POST", "/api/tools/fetch", "application/json", `{"tool":"wiztree"}`); r.Code != http.StatusAccepted {
		t.Fatalf("nuovo avvio: %d", r.Code)
	}
	waitFetch(true)
	req := httptest.NewRequest("DELETE", "/api/tools/fetch", nil)
	req.Host = "127.0.0.1:8737"
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"stopping":true`) {
		t.Fatalf("interruzione: %d %s", rec.Code, rec.Body)
	}
	if body := waitFetch(false); !strings.Contains(body, `"error":"download interrotto"`) {
		t.Errorf("esito dell'interruzione: %s", body)
	}
	for _, c := range []struct {
		body string
		code int
	}{
		{`{"tool":"cpu-z"}`, 200},
		{`{"tool":"../../Windows"}`, 404},
		{`{"tool":"crystaldiskinfo"}`, 404},
	} {
		if r := doBody(t, h, "POST", "/api/tools/remove", "application/json", c.body); r.Code != c.code {
			t.Errorf("eliminazione %s: %d %s", c.body, r.Code, r.Body)
		}
	}
	if strings.Join(removed, ",") != "cpu-z" {
		t.Errorf("eliminati: %v", removed)
	}
}

func TestToolsKitEndpoint(t *testing.T) {
	s := newServer()
	h := s.Handler()
	if r := doBody(t, h, "POST", "/api/tools/kit", "application/json", `{"tools":["cpu-z"]}`); r.Code != http.StatusNotImplemented {
		t.Fatalf("non disponibile: %d", r.Code)
	}
	var mu sync.Mutex
	var calls []string
	gate := map[string]chan struct{}{}
	s.FetchKit = func(ctx context.Context, id string, progress func(done, total int64)) (tools.Downloaded, error) {
		mu.Lock()
		calls = append(calls, id)
		g := gate[id]
		mu.Unlock()
		progress(2<<20, 4<<20)
		if g != nil {
			select {
			case <-g:
			case <-ctx.Done():
				return tools.Downloaded{}, errors.New("download interrotto")
			}
		}
		if id == "hwinfo" {
			return tools.Downloaded{}, errors.New("il mirror non risponde")
		}
		return tools.Downloaded{Kit: true}, nil
	}
	s.FetchTool = s.FetchKit
	kitErr := errors.New("non riesco a scrivere nella cartella di Polaris")
	s.KitCheck = func() error { return kitErr }
	s.RemoveTool = func(string) error { return nil }

	for _, c := range []struct {
		body string
		code int
	}{
		{`{"tools":[]}`, 400},
		{`{}`, 400},
		{`{"tools":["cpu-z","cmd.exe"]}`, 404},
		{`{"tools":["crystaldiskinfo"]}`, 400}, // incluso nel pacchetto
		{`{"tools":["cpu-z"]}`, 422},           // cartella non scrivibile
	} {
		if r := doBody(t, h, "POST", "/api/tools/kit", "application/json", c.body); r.Code != c.code {
			t.Errorf("%s: %d %s", c.body, r.Code, r.Body)
		} else if c.code == 422 && !strings.Contains(r.Body.String(), "non riesco a scrivere") {
			t.Errorf("motivo del 422: %s", r.Body)
		}
	}
	mu.Lock()
	if len(calls) != 0 {
		t.Fatalf("download partiti con richieste rifiutate: %v", calls)
	}
	mu.Unlock()

	kitErr = nil
	waitDone := func() string {
		t.Helper()
		for i := 0; i < 300; i++ {
			body := do(t, h, "GET", "/api/tools", nil).Body.String()
			if strings.Contains(body, `"running":false`) {
				return body
			}
			time.Sleep(10 * time.Millisecond)
		}
		t.Fatal("kit non terminato")
		return ""
	}

	// Tre programmi (uno ripetuto), uno non riesce: gli altri proseguono.
	gate["cpu-z"] = make(chan struct{})
	r := doBody(t, h, "POST", "/api/tools/kit", "application/json", `{"tools":["cpu-z","hwinfo","cpu-z","autoruns"]}`)
	if r.Code != http.StatusAccepted || !strings.Contains(r.Body.String(), `"tools":["cpu-z","hwinfo","autoruns"]`) {
		t.Fatalf("avvio del kit: %d %s", r.Code, r.Body)
	}
	if r := doBody(t, h, "POST", "/api/tools/fetch", "application/json", `{"tool":"wiztree"}`); r.Code != http.StatusConflict {
		t.Errorf("download singolo durante il kit: %d", r.Code)
	}
	if r := doBody(t, h, "POST", "/api/tools/remove", "application/json", `{"tool":"autoruns"}`); r.Code != http.StatusConflict {
		t.Errorf("eliminazione di un programma in coda: %d", r.Code)
	}
	var body string
	for i := 0; i < 300; i++ {
		body = do(t, h, "GET", "/api/tools", nil).Body.String()
		if strings.Contains(body, `"total":4194304`) {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if !strings.Contains(body, `"fetchable":["adwcleaner","autoruns","cpu-z",`) || !strings.Contains(body, `"kit":true,"portable":`) {
		t.Errorf("programmi scaricabili: %s", body)
	}
	if !strings.Contains(body, `"fetch":{"running":true,"tool":"cpu-z","done":2097152,"total":4194304,"kit":true,"queue":["hwinfo","autoruns"]}`) {
		t.Errorf("stato durante il kit: %s", body)
	}
	close(gate["cpu-z"])
	body = waitDone()
	if !strings.Contains(body, `"kit":true,"ready":["cpu-z","autoruns"],"failed":{"hwinfo":"il mirror non risponde"}}`) || strings.Contains(body, `"error"`) {
		t.Errorf("esito del kit: %s", body)
	}

	// Interrotto: il programma in corso si ferma, quelli in coda non partono.
	mu.Lock()
	calls = nil
	gate["wiztree"] = make(chan struct{})
	mu.Unlock()
	if r := doBody(t, h, "POST", "/api/tools/kit", "application/json", `{"tools":["wiztree","autoruns"]}`); r.Code != http.StatusAccepted {
		t.Fatalf("secondo kit: %d %s", r.Code, r.Body)
	}
	for i := 0; i < 300; i++ {
		mu.Lock()
		n := len(calls)
		mu.Unlock()
		if n == 1 {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if r := do(t, h, "DELETE", "/api/tools/fetch", nil); r.Code != 200 || !strings.Contains(r.Body.String(), `"stopping":true`) {
		t.Fatalf("interruzione: %d %s", r.Code, r.Body)
	}
	body = waitDone()
	if !strings.Contains(body, `"error":"preparazione del kit interrotta","kit":true,"failed":{"wiztree":"download interrotto"}}`) {
		t.Errorf("kit interrotto: %s", body)
	}
	mu.Lock()
	defer mu.Unlock()
	if len(calls) != 1 {
		t.Errorf("dopo l'interruzione non doveva partire altro: %v", calls)
	}
}

func TestCPUClockEndpoint(t *testing.T) {
	s := newServer()
	h := s.Handler()
	if r := do(t, h, "GET", "/api/cpu/clock", nil); r.Code != http.StatusNotImplemented {
		t.Fatalf("senza contatori: %d", r.Code)
	}
	at := time.Date(2026, 10, 25, 9, 30, 0, 0, time.UTC)
	var calls int
	s.CPUClock = func(context.Context) (cpuclock.Sample, error) {
		calls++
		switch calls {
		case 1:
			return cpuclock.Sample{MHz: 4350, MaxMHz: 4700, BaseMHz: 2900, PerfPct: 150, LoadPct: 12, Cores: []cpuclock.Core{{ID: "0,0", MHz: 4700, LoadPct: 30}}, At: at}, nil
		case 2:
			return cpuclock.Sample{}, fmt.Errorf("%w (PDH)", cpuclock.ErrUnavailable)
		default:
			return cpuclock.Sample{}, errors.New("PdhCollectQueryData: errore PDH 0x800007D5")
		}
	}
	r := do(t, h, "GET", "/api/cpu/clock", nil)
	if r.Code != 200 || r.Body.String() != `{"mhz":4350,"maxMhz":4700,"baseMhz":2900,"perfPct":150,"loadPct":12,"cores":[{"id":"0,0","mhz":4700,"loadPct":30}],"at":"2026-10-25T09:30:00Z"}`+"\n" {
		t.Fatalf("campione: %d %s", r.Code, r.Body)
	}
	if r := do(t, h, "GET", "/api/cpu/clock", nil); r.Code != http.StatusNotImplemented {
		t.Errorf("contatori assenti: %d %s", r.Code, r.Body)
	}
	if r := do(t, h, "GET", "/api/cpu/clock", nil); r.Code != http.StatusServiceUnavailable || !strings.Contains(r.Body.String(), "0x800007D5") {
		t.Errorf("errore di lettura: %d %s", r.Code, r.Body)
	}
	// Host estraneo: rifiutato come ogni altra API.
	if r := do(t, h, "GET", "/api/cpu/clock", map[string]string{"Host": "evil.example:8737"}); r.Code != http.StatusForbidden {
		t.Errorf("host estraneo: %d", r.Code)
	}
}

func TestSensorsEndpoint(t *testing.T) {
	s := newServer()
	h := s.Handler()
	if r := do(t, h, "GET", "/api/sensors", nil); r.Code != http.StatusNotImplemented {
		t.Fatalf("senza monitor: %d", r.Code)
	}
	at := time.Date(2026, 10, 30, 9, 30, 0, 0, time.UTC)
	var calls int
	s.Sensors = func(context.Context) (sensors.Snapshot, error) {
		calls++
		switch calls {
		case 1:
			warn := 85.0
			return sensors.Snapshot{At: at, Groups: []sensors.Group{{ID: "gpu.0x0_0x1", Kind: "gpu", Name: "GPU", Sensors: []sensors.Sensor{{ID: "gpu.0x0_0x1.temp", Label: "Temperatura", Value: 61.5, Unit: "°C", Warn: &warn}}}}, Missing: []string{"x"}}, nil
		case 2:
			return sensors.Snapshot{}, fmt.Errorf("%w (PDH)", sensors.ErrUnavailable)
		default:
			return sensors.Snapshot{}, errors.New("PdhCollectQueryData: errore PDH 0x800007D5")
		}
	}
	r := do(t, h, "GET", "/api/sensors", nil)
	if r.Code != 200 || r.Body.String() != `{"at":"2026-10-30T09:30:00Z","groups":[{"id":"gpu.0x0_0x1","kind":"gpu","name":"GPU","sensors":[{"id":"gpu.0x0_0x1.temp","label":"Temperatura","value":61.5,"unit":"°C","warn":85}]}],"missing":["x"]}`+"\n" {
		t.Fatalf("lettura: %d %s", r.Code, r.Body)
	}
	if r := do(t, h, "GET", "/api/sensors", nil); r.Code != http.StatusNotImplemented {
		t.Errorf("fonti assenti: %d %s", r.Code, r.Body)
	}
	if r := do(t, h, "GET", "/api/sensors", nil); r.Code != http.StatusServiceUnavailable || !strings.Contains(r.Body.String(), "0x800007D5") {
		t.Errorf("errore di lettura: %d %s", r.Code, r.Body)
	}
	if r := do(t, h, "GET", "/api/sensors", map[string]string{"Host": "evil.example:8737"}); r.Code != http.StatusForbidden {
		t.Errorf("host estraneo: %d", r.Code)
	}
}

func TestSpaceEndpoint(t *testing.T) {
	s := newServer()
	h := s.Handler()
	// Senza analizzatore: non disponibile.
	if r := doBody(t, h, "POST", "/api/space", "application/json", `{"drive":"C:"}`); r.Code != http.StatusNotImplemented {
		t.Fatalf("non disponibile: %d", r.Code)
	}
	release := make(chan struct{})
	var gotRoot string
	s.SpaceScan = func(ctx context.Context, root string, opt space.Options) (*space.Result, error) {
		gotRoot = root
		opt.Progress(space.Progress{Dirs: 10, Files: 200, Alloc: 1 << 20})
		rep := scan.SpaceReport{Drive: "C:", Root: `C:\`, Tree: &scan.SpaceNode{ID: 1, Name: `C:\`}}
		res := &space.Result{Report: rep, NodePaths: map[int]string{1: `C:\`, 2: `C:\Users\mario\Video`}, FilePaths: map[int]string{1: `C:\Users\mario\Video\film.mkv`}}
		select {
		case <-release:
			return res, nil
		case <-ctx.Done():
			res.Report.Partial = true
			return res, ctx.Err()
		}
	}
	var opened []string
	s.SpaceOpen = func(path string, file bool) error {
		opened = append(opened, fmt.Sprintf("%s %v", path, file))
		if strings.Contains(path, "film") && !file {
			return errors.New("non deve succedere")
		}
		return nil
	}
	post := func(url, body string) *httptest.ResponseRecorder {
		return doBody(t, h, "POST", url, "application/json", body)
	}
	if r := doBody(t, h, "POST", "/api/space", "text/plain", `{"drive":"C:"}`); r.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("corpo non JSON: %d", r.Code)
	}
	for _, body := range []string{`{"drive":"rete"}`, `{"drive":"\\\\server\\share"}`, `{"drive":"1:"}`, `{}`} {
		if r := post("/api/space", body); r.Code != http.StatusBadRequest {
			t.Fatalf("%s: %d %s", body, r.Code, r.Body)
		}
	}
	// Prima dell'analisi non si apre nulla.
	if r := post("/api/space/open", `{"drive":"C:","id":1}`); r.Code != http.StatusNotFound {
		t.Fatalf("apertura senza analisi: %d", r.Code)
	}
	if r := post("/api/space", `{"drive":"c:"}`); r.Code != http.StatusAccepted {
		t.Fatalf("avvio: %d %s", r.Code, r.Body)
	}
	if r := post("/api/space", `{"drive":"D:"}`); r.Code != http.StatusConflict {
		t.Fatalf("doppio avvio: %d", r.Code)
	}
	// Il test di velocità non parte durante l'analisi dello spazio.
	s.BenchCPU = func(context.Context, bench.Report) (*scan.CPUBench, error) {
		t.Fatal("test avviato")
		return nil, nil
	}
	if r := post("/api/bench", `{"kind":"cpu"}`); r.Code != http.StatusConflict {
		t.Fatalf("test durante l'analisi dello spazio: %d %s", r.Code, r.Body)
	}
	var st spaceState
	for i := 0; i < 100 && st.Progress == nil; i++ {
		_ = json.Unmarshal(do(t, h, "GET", "/api/space", nil).Body.Bytes(), &st)
		time.Sleep(5 * time.Millisecond)
	}
	if !st.Running || st.Drive != "C:" || st.Progress == nil || st.Progress.Files != 200 {
		t.Fatalf("avanzamento: %+v", st)
	}
	close(release)
	s.WaitSpace()
	st = spaceState{}
	_ = json.Unmarshal(do(t, h, "GET", "/api/space", nil).Body.Bytes(), &st)
	if gotRoot != `C:\` || st.Running || st.Error != "" || st.Result == nil || st.Result.Drive != "C:" {
		t.Fatalf("risultato: %q %+v", gotRoot, st)
	}
	// Il percorso vero non esce mai dall'agente.
	if strings.Contains(do(t, h, "GET", "/api/space", nil).Body.String(), "mario") {
		t.Fatal("percorso reale nella risposta")
	}
	// Apertura per numero: cartella, file, numero sconosciuto, unità diversa.
	if r := post("/api/space/open", `{"drive":"c:","id":2}`); r.Code != 200 {
		t.Fatalf("apri cartella: %d %s", r.Code, r.Body)
	}
	if r := post("/api/space/open", `{"drive":"C:","id":1,"file":true}`); r.Code != 200 {
		t.Fatalf("apri file: %d %s", r.Code, r.Body)
	}
	if r := post("/api/space/open", `{"drive":"C:","id":99}`); r.Code != http.StatusNotFound {
		t.Fatalf("numero sconosciuto: %d", r.Code)
	}
	if r := post("/api/space/open", `{"drive":"D:","id":1}`); r.Code != http.StatusNotFound {
		t.Fatalf("altra unità: %d", r.Code)
	}
	if r := post("/api/space/open", `{"drive":"C:","id":2,"startedAt":"2020-01-01T00:00:00Z"}`); r.Code != http.StatusNotFound {
		t.Fatalf("numero di un'altra analisi: %d", r.Code)
	}
	if len(opened) != 2 || opened[0] != `C:\Users\mario\Video false` || opened[1] != `C:\Users\mario\Video\film.mkv true` {
		t.Fatalf("aperture: %q", opened)
	}
	s.SpaceOpen = func(string, bool) error { return errors.New(`C:\Users\mario: accesso negato`) }
	if r := post("/api/space/open", `{"drive":"C:","id":2}`); r.Code != http.StatusInternalServerError || strings.Contains(r.Body.String(), "mario") {
		t.Fatalf("errore di apertura: %d %s", r.Code, r.Body)
	}
	if r := do(t, h, "POST", "/api/space/open", map[string]string{"Origin": "https://evil.example", "Content-Type": "application/json"}); r.Code != http.StatusForbidden {
		t.Fatalf("apertura da altra origine: %d", r.Code)
	}

	// Interruzione: errore chiaro, risultato parziale conservato. Il canale
	// si rifà prima dell'avvio, che lo legge da un'altra goroutine.
	release = make(chan struct{})
	if r := post("/api/space", `{"drive":"C:"}`); r.Code != http.StatusAccepted {
		t.Fatalf("secondo avvio: %d", r.Code)
	}
	if r := do(t, h, "DELETE", "/api/space", map[string]string{"Origin": "https://evil.example"}); r.Code != http.StatusForbidden {
		t.Fatalf("DELETE da altra origine: %d", r.Code)
	}
	if r := do(t, h, "DELETE", "/api/space", nil); r.Code != 200 {
		t.Fatalf("interruzione: %d", r.Code)
	}
	s.WaitSpace()
	st = spaceState{}
	_ = json.Unmarshal(do(t, h, "GET", "/api/space", nil).Body.Bytes(), &st)
	if st.Running || !strings.Contains(st.Error, "parziali") || st.Result == nil || !st.Result.Partial {
		t.Fatalf("dopo l'interruzione: %+v", st)
	}
	// Errore dell'analisi (unità inesistente): messaggio, nessun risultato nuovo.
	s.SpaceScan = func(context.Context, string, space.Options) (*space.Result, error) {
		return nil, errors.New("cartella non trovata: Q:\\")
	}
	if r := post("/api/space", `{"drive":"Q:"}`); r.Code != http.StatusAccepted {
		t.Fatalf("avvio Q: %d", r.Code)
	}
	s.WaitSpace()
	st = spaceState{}
	_ = json.Unmarshal(do(t, h, "GET", "/api/space", nil).Body.Bytes(), &st)
	if st.Running || !strings.Contains(st.Error, "non trovata") || st.Drive != "Q:" || st.Result != nil {
		t.Fatalf("errore: %+v", st)
	}
}

func TestCertsEndpoint(t *testing.T) {
	s := newServer()
	h := s.Handler()
	post := func(body string) *httptest.ResponseRecorder {
		return doBody(t, h, "POST", "/api/certs", "application/json", body)
	}
	if r := post(`{"targets":[{"host":"nas.local"}]}`); r.Code != http.StatusNotImplemented {
		t.Fatalf("non disponibile: %d", r.Code)
	}
	release := make(chan struct{})
	var got []scan.CertTarget
	s.Certs = func(ctx context.Context, targets []scan.CertTarget) (*scan.CertData, error) {
		got = targets
		<-release
		return &scan.CertData{CheckedAt: "2026-10-31T09:00:00Z", Results: []scan.CertResult{{CertTarget: targets[0], OK: true, Subject: "nas.local", DaysLeft: 20, NameMatch: true}}}, nil
	}
	if r := do(t, h, "GET", "/api/certs", nil); r.Code != http.StatusNoContent {
		t.Fatalf("prima del controllo: %d", r.Code)
	}
	for _, body := range []string{`{"targets":[]}`, `{"targets":[{"host":"nas local"}]}`, `{"targets":[{"host":"nas.local","port":70000}]}`} {
		if r := post(body); r.Code != http.StatusBadRequest {
			t.Fatalf("%s: %d", body, r.Code)
		}
	}
	if r := doBody(t, h, "POST", "/api/certs", "text/plain", `{"targets":[{"host":"nas.local"}]}`); r.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("corpo non JSON: %d", r.Code)
	}
	done := make(chan *httptest.ResponseRecorder)
	go func() { done <- post(`{"targets":[{"label":"NAS","host":"nas.local","port":5001}]}`) }()
	for i := 0; i < 200; i++ {
		s.certsMu.Lock()
		busy := s.certsBusy
		s.certsMu.Unlock()
		if busy {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}
	if r := post(`{"targets":[{"host":"nas.local"}]}`); r.Code != http.StatusConflict {
		t.Fatalf("doppio controllo: %d", r.Code)
	}
	close(release)
	r := <-done
	if r.Code != 200 || !strings.Contains(r.Body.String(), `"subject":"nas.local"`) || len(got) != 1 || got[0].Port != 5001 || got[0].Label != "NAS" {
		t.Fatalf("controllo: %d %s %+v", r.Code, r.Body, got)
	}
	if r := do(t, h, "GET", "/api/certs", nil); r.Code != 200 || !strings.Contains(r.Body.String(), "nas.local") {
		t.Fatalf("ultimo controllo: %d", r.Code)
	}
	if r := do(t, h, "POST", "/api/certs", map[string]string{"Origin": "https://evil.example", "Content-Type": "application/json"}); r.Code != http.StatusForbidden {
		t.Fatalf("da altra origine: %d", r.Code)
	}
}

func TestCrashesEndpoint(t *testing.T) {
	s := newServer()
	h := s.Handler()
	if r := do(t, h, "GET", "/api/crashes", nil); r.Code != http.StatusNotImplemented {
		t.Fatalf("non disponibile: %d", r.Code)
	}
	calls := 0
	s.Crashes = func(ctx context.Context) (*scan.CrashData, error) {
		calls++
		if _, ok := ctx.Deadline(); !ok {
			t.Error("lettura senza tempo massimo")
		}
		three := 3
		return &scan.CrashData{ReadAt: "2026-10-31T09:00:00Z", Folder: "denied", NeedsAdmin: true, Settings: &scan.CrashSettings{DumpEnabled: &three}, Dumps: []scan.CrashDump{}}, nil
	}
	r := do(t, h, "GET", "/api/crashes", nil)
	if r.Code != 200 || !strings.Contains(r.Body.String(), `"needsAdmin":true`) || !strings.Contains(r.Body.String(), `"dumps":[]`) {
		t.Fatalf("lettura: %d %s", r.Code, r.Body)
	}
	// Ogni richiesta rilegge i file.
	do(t, h, "GET", "/api/crashes", nil)
	if calls != 2 {
		t.Fatalf("letture: %d", calls)
	}
	s.Crashes = func(context.Context) (*scan.CrashData, error) {
		return nil, errors.New("lettura delle schermate blu disponibile solo su Windows")
	}
	if r := do(t, h, "GET", "/api/crashes", nil); r.Code != http.StatusInternalServerError || !strings.Contains(r.Body.String(), "solo su Windows") {
		t.Fatalf("errore: %d %s", r.Code, r.Body)
	}
	if r := do(t, h, "GET", "/api/crashes", map[string]string{"Host": "evil.example:8737"}); r.Code == 200 {
		t.Fatalf("da un altro nome: %d", r.Code)
	}
}

func TestProcessesEndpoint(t *testing.T) {
	s := newServer()
	h := s.Handler()
	if r := do(t, h, "GET", "/api/processes", nil); r.Code != http.StatusNotImplemented {
		t.Fatalf("non disponibile: %d", r.Code)
	}
	var mu sync.Mutex
	calls, running, overlap := 0, 0, false
	s.Processes = func(ctx context.Context) (*scan.ProcessesData, error) {
		mu.Lock()
		calls++
		running++
		overlap = overlap || running > 1
		mu.Unlock()
		defer func() { mu.Lock(); running--; mu.Unlock() }()
		if dl, ok := ctx.Deadline(); !ok || time.Until(dl) > 30*time.Second {
			t.Error("lettura senza tempo massimo di 30 s")
		}
		time.Sleep(20 * time.Millisecond)
		return &scan.ProcessesData{At: "2026-11-17T10:00:00Z", ConnsRead: true, Items: []scan.ProcessDetail{
			{PID: 4, Name: "System", Listen: []scan.ListenPort{{Proto: "tcp", Port: 445, Scope: "all"}}},
			{PID: 812, Name: "svchost.exe", Owner: "system", Services: []string{"Dnscache"}, File: &scan.FileFacts{Path: `C:\Windows\System32\svchost.exe`, Folder: "windows", Signature: &scan.FileSignature{Status: "valid", Signer: "Microsoft Windows", Catalog: true, Microsoft: true}}},
		}}, nil
	}
	// Due richieste insieme: una lettura alla volta.
	done := make(chan *httptest.ResponseRecorder, 2)
	for i := 0; i < 2; i++ {
		go func() { done <- do(t, h, "GET", "/api/processes", nil) }()
	}
	for i := 0; i < 2; i++ {
		r := <-done
		if r.Code != 200 || !strings.Contains(r.Body.String(), `"connsRead":true`) || !strings.Contains(r.Body.String(), `"microsoft":true`) {
			t.Fatalf("lettura: %d %s", r.Code, r.Body)
		}
	}
	if calls != 2 || overlap {
		t.Fatalf("letture: %d, sovrapposte: %v", calls, overlap)
	}
	s.Processes = func(context.Context) (*scan.ProcessesData, error) {
		return nil, errors.New("elenco dei processi non leggibile: accesso negato")
	}
	if r := do(t, h, "GET", "/api/processes", nil); r.Code != http.StatusInternalServerError || !strings.Contains(r.Body.String(), "accesso negato") {
		t.Fatalf("errore: %d %s", r.Code, r.Body)
	}
	s.Processes = func(context.Context) (*scan.ProcessesData, error) {
		return nil, fmt.Errorf("lettura dei processi disponibile solo su Windows: %w", errors.ErrUnsupported)
	}
	if r := do(t, h, "GET", "/api/processes", nil); r.Code != http.StatusNotImplemented || !strings.Contains(r.Body.String(), "solo su Windows") {
		t.Fatalf("non su questo sistema: %d %s", r.Code, r.Body)
	}
	if r := do(t, h, "GET", "/api/processes", map[string]string{"Host": "evil.example:8737"}); r.Code == 200 {
		t.Fatalf("da un altro nome: %d", r.Code)
	}
	if r := do(t, h, "POST", "/api/processes", map[string]string{"Content-Type": "application/json"}); r.Code == 200 {
		t.Fatalf("POST: %d", r.Code)
	}
}

func TestRemoteInventoryRequest(t *testing.T) {
	local := infra.InventoryRequest{CIDR: "10.20.30.57/24", Adapter: "Wi-Fi", Gateway: "10.20.30.1", SelfMAC: "aa:bb:cc:dd:ee:ff"}
	r, err := remoteRequest(local, "10.20.50.0/24")
	if err != nil || r.CIDR != "10.20.50.0/24" || !r.Remote || r.Adapter != "Wi-Fi" || r.Gateway != "" {
		t.Fatalf("sottorete remota: %+v %v", r, err)
	}
	if r, err := remoteRequest(local, "10.20.30.0/24"); err != nil || r.Remote || r.CIDR != local.CIDR {
		t.Fatalf("la rete del PC resta un inventario normale: %+v %v", r, err)
	}
	for _, bad := range []string{"8.8.8.0/24", "10.0.0.0/8", "10.20.50.7/32", "nonsense", "2001:db8::/64"} {
		if _, err := remoteRequest(local, bad); err == nil {
			t.Errorf("%q accettata", bad)
		}
	}
}
