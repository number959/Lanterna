package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"lanterna/internal/collect"
	"lanterna/internal/scan"
	"lanterna/internal/speedtest"
	"lanterna/internal/storico"
)

type retiFinte struct {
	stubPlatform
	ads []scan.Adapter
	err error
}

func (p retiFinte) Adapters() ([]scan.Adapter, error) { return p.ads, p.err }

func telServer(t *testing.T) (*Server, http.Handler, string) {
	t.Helper()
	s := newServer()
	s.Collector.Sistema, s.Collector.Host = "android", func() string { return "Samsung SM-S918B" }
	s.CartellaDati = t.TempDir()
	h := s.HandlerTelefono()
	r := do(t, h, "GET", "/?k="+s.NuovaChiave(), nil)
	if r.Code != http.StatusSeeOther || r.Header().Get("Location") != "/" || len(r.Result().Cookies()) != 1 {
		t.Fatalf("la chiave non dà il cookie: %d %v", r.Code, r.Header())
	}
	c := r.Result().Cookies()[0]
	return s, h, c.Name + "=" + c.Value
}

// Su Android la porta la vedono tutte le app: senza il cookie della pagina non si legge e non si avvia niente.
func TestTelefonoVuoleIlCookie(t *testing.T) {
	s, h, cookie := telServer(t)
	s.last = []byte(`{"schema":1}`)
	for _, q := range []string{"GET /api/info", "GET /api/scan", "POST /api/scan", "GET /api/progress", "GET /api/ping?host=192.168.1.1", "POST /api/inventory",
		"GET /api/wifi/diretta", "POST /api/storico", "GET /api/speedtest", "GET /api/inventario", "GET /api/non-esiste", "GET /%61pi/scan", "GET /api%2Fscan"} {
		metodo, percorso, _ := strings.Cut(q, " ")
		for nome, hdr := range map[string]map[string]string{"senza cookie": nil, "cookie sbagliato": {"Cookie": strings.Split(cookie, "=")[0] + "=00"}} {
			r := do(t, h, metodo, percorso, hdr)
			var e map[string]string
			if r.Code != 403 || json.Unmarshal(r.Body.Bytes(), &e) != nil || e["error"] == "" {
				t.Errorf("%s, %s: %d %s", q, nome, r.Code, r.Body)
			}
		}
	}
	if s.running {
		t.Error("l'analisi è partita senza cookie")
	}
	mio := map[string]string{"Cookie": cookie}
	if r := do(t, h, "GET", "/api/scan", mio); r.Code != 200 || r.Body.String() != `{"schema":1}` {
		t.Errorf("con il cookie: %d %s", r.Code, r.Body)
	}
	if r := do(t, h, "GET", "/", nil); r.Code != 200 {
		t.Errorf("la pagina si apre anche senza: %d", r.Code)
	}
	for nome, hdr := range map[string]map[string]string{"altro host": {"Cookie": cookie, "Host": "starnet.example"}, "altro sito": {"Cookie": cookie, "Sec-Fetch-Site": "cross-site"}} {
		if r := do(t, h, "GET", "/api/scan", hdr); r.Code != 403 {
			t.Errorf("%s: %d", nome, r.Code)
		}
	}
	if r := do(t, h, "GET", "/?k=0000", nil); len(r.Result().Cookies()) != 0 {
		t.Error("una chiave sbagliata dà il cookie")
	}
}

// Fuori dalla rete da controllare non si misura niente: un «non risponde» sembrerebbe un guasto del cliente. Per il monitor, però,
// un Wi-Fi che c'era ed è caduto è una risposta persa.
func TestTelefonoFuoriDallaRete(t *testing.T) {
	s, h, cookie := telServer(t)
	partito := false
	s.Ping = func(context.Context, string, []int, bool) *float64 { return nil }
	s.SpeedLimit = speedtest.NewLimiter()
	s.SpeedTest = func(context.Context, func(speedtest.Progress)) (*scan.SpeedTest, error) {
		partito = true
		return nil, errors.New("no")
	}
	chiedi := func(q string) (int, string) {
		metodo, percorso, _ := strings.Cut(q, " ")
		var e struct{ Error string }
		r := do(t, h, metodo, percorso, map[string]string{"Cookie": cookie})
		_ = json.Unmarshal(r.Body.Bytes(), &e)
		return r.Code, e.Error
	}
	mobile := errors.New("spegni i dati mobili")
	for _, err := range []error{mobile, collect.ErrScollegato} {
		s.Collector.Platform = retiFinte{err: err}
		for _, q := range []string{"GET /api/ping?target=internet", "POST /api/speedtest", "POST /api/reach", "POST /api/certs", "POST /api/discover/snmp"} {
			if n, detto := chiedi(q); n != 422 || detto != err.Error() {
				t.Errorf("%s con «%v»: %d %q", q, err, n, detto)
			}
		}
	}
	if _, resta := s.SpeedLimit.Status(); partito || resta != speedtest.NewLimiter().PerDay {
		t.Errorf("il test di velocità è partito (%v) o ha consumato un tentativo: ne restano %d", partito, resta)
	}
	s.gateway = "192.168.1.1"
	if n, _ := chiedi("GET /api/ping?target=internet"); n != 200 {
		t.Errorf("il Wi-Fi è caduto dopo l'analisi: %d, atteso 200 con la risposta persa", n)
	}
	s.Collector.Platform = retiFinte{err: mobile}
	if n, _ := chiedi("GET /api/ping?target=gateway"); n != 422 {
		t.Errorf("dati mobili dopo l'analisi: %d", n)
	}
	s.Collector.Platform = retiFinte{}
	if n, _ := chiedi("GET /api/ping?target=gateway"); n != 200 {
		t.Errorf("sulla rete giusta: %d", n)
	}
}

func TestTelefonoInfo(t *testing.T) {
	_, h, cookie := telServer(t)
	var info map[string]string
	r := do(t, h, "GET", "/api/info", map[string]string{"Cookie": cookie})
	if json.Unmarshal(r.Body.Bytes(), &info) != nil || info["platform"] != "android" || info["host"] != "Samsung SM-S918B" || info["version"] != "t" {
		t.Errorf("%d %s", r.Code, r.Body)
	}
}

func TestTelefonoSenzaLeFunzioniDelPC(t *testing.T) {
	_, h, cookie := telServer(t)
	for _, q := range []string{"GET /api/inventario", "POST /api/inventario/struttura", "GET /api/trasferimento", "GET /api/trasferimento/unita", "POST /api/trasferimento/mega/accedi",
		"GET /api/processes", "GET /api/crashes", "GET /api/sensors", "GET /api/cpu/clock"} {
		metodo, percorso, _ := strings.Cut(q, " ")
		if r := do(t, h, metodo, percorso, map[string]string{"Cookie": cookie}); r.Code != 501 {
			t.Errorf("%s: %d %s", q, r.Code, r.Body)
		}
	}
}

func TestTelefonoStorico(t *testing.T) {
	s, h, cookie := telServer(t)
	manda := func(nome, router string, minutiFa int) (voci []storico.Voce) {
		t.Helper()
		inizio := time.Now().Add(-time.Duration(minutiFa) * time.Minute).UTC().Format(time.RFC3339)
		s.last = []byte(`{"schema":1,"agent":{"platform":"android","startedAt":"` + inizio + `"},"wifi":{"connected":{"ssid":"` + nome + `"}},"gateway":{"ip":"` + router + `"}}`)
		r := doBodyCookie(t, h, "/api/storico", `{"analisi":"`+inizio+`","stelle":`+stelleProva+`}`, cookie)
		if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &voci) != nil {
			t.Fatalf("%d %s", r.Code, r.Body)
		}
		return
	}
	for _, p := range []struct {
		nome, router string
		minuti, voci int
	}{
		{"Studio Rossi", "192.168.1.1", 90, 1},
		{"Studio Rossi", "192.168.1.1", 80, 2},
		{"Studio Rossi", "192.168.0.1", 70, 1}, // stesso nome, altro router
		{"Casa", "192.168.1.1", 60, 1},         // stesso router, altro nome
		{"", "192.168.1.1", 50, 0},             // senza il nome quasi tutte le reti sarebbero uguali
		{"Studio Rossi", "", 40, 0},
	} {
		if n := len(manda(p.nome, p.router, p.minuti)); n != p.voci {
			t.Errorf("%q dietro %q: %d analisi, volute %d", p.nome, p.router, n, p.voci)
		}
	}
	b, err := os.ReadFile(filepath.Join(s.CartellaDati, "storico.json"))
	if err != nil {
		t.Fatal(err)
	}
	for _, no := range []string{"Rossi", "Casa", "192.168"} {
		if strings.Contains(string(b), no) {
			t.Errorf("nello storico c'è %q", no)
		}
	}
}

func doBodyCookie(t *testing.T, h http.Handler, url, body, cookie string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest("POST", url, strings.NewReader(body))
	req.Host = "127.0.0.1:8737"
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Cookie", cookie)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestLaReteMobileNonSiEsamina(t *testing.T) {
	s := newServer()
	mobile := scan.Adapter{Name: "rmnet0", Kind: "mobile", Up: true, IPv4: []string{"10.20.30.40/24"}, Gateways: []string{"10.20.30.41"}}
	s.Collector.Platform = retiFinte{ads: []scan.Adapter{mobile}}
	if n, err := s.network(); err == nil {
		t.Errorf("scelta %+v", n)
	}
	s.Collector.Platform = retiFinte{ads: []scan.Adapter{mobile, {Name: "wlan0", Kind: "wifi", Up: true, IPv4: []string{"192.168.1.23/24"}, Gateways: []string{"192.168.1.1"}}}}
	if n, err := s.network(); err != nil || n.Adapter != "wlan0" {
		t.Errorf("scelta %+v, %v", n, err)
	}
}
