package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"lanterna/internal/bench"
	"lanterna/internal/diretta"
	"lanterna/internal/infra"
	"lanterna/internal/scan"
	"lanterna/internal/speedtest"
	"lanterna/internal/survey"
	"lanterna/internal/winapi"
	"lanterna/internal/wlan"
)

// schedaFinta: una scheda collegata, senza router (così le prove non mandano ping). Con cerca, la ricerca
// delle reti finisce quando si chiude il canale.
type schedaFinta struct {
	aperte *atomic.Int32
	cerca  chan struct{}
}

func (schedaFinta) Link() (survey.Link, error) {
	return survey.Link{SSID: "ReteDiProva", BSSID: "aa:bb:cc:00:00:10", RssiDbm: scan.Ptr(-53), Channel: 36}, nil
}
func (r schedaFinta) Scan(ctx context.Context) error {
	if r.cerca != nil {
		select {
		case <-r.cerca:
		case <-ctx.Done():
		}
	}
	return nil
}
func (schedaFinta) Networks() ([]survey.Seen, error) {
	return []survey.Seen{{Bss: scan.Bss{SSID: "ReteVicina", BSSID: "11:22:33:44:55:66", RssiDbm: -70, Channel: 36}}}, nil
}
func (schedaFinta) Gateway() string                    { return "" }
func (schedaFinta) Contatori() (wlan.Contatori, error) { return wlan.Contatori{}, nil }
func (schedaFinta) Cadute() int                        { return 0 }
func (schedaFinta) Pinger() (winapi.Pinger, error)     { return nil, errors.New("nessun ping nelle prove") }
func (r schedaFinta) Close()                           { r.aperte.Add(-1) }

func conDiretta(s *Server) *atomic.Int32 {
	n := new(atomic.Int32)
	s.Diretta = func() (diretta.Radio, error) { n.Add(1); return schedaFinta{aperte: n}, nil }
	return n
}

func leggiDiretta(t *testing.T, h http.Handler, dopo string) diretta.Stato {
	t.Helper()
	r := do(t, h, "GET", "/api/wifi/diretta"+dopo, nil)
	var st diretta.Stato
	if err := json.Unmarshal(r.Body.Bytes(), &st); err != nil || r.Code != 200 {
		t.Fatalf("lettura: %d %s", r.Code, r.Body)
	}
	return st
}

func TestDiretta(t *testing.T) {
	s := newServer()
	h := s.Handler()
	post := func(via string) *httptest.ResponseRecorder {
		return doBody(t, h, "POST", "/api/wifi/diretta"+via, "", "")
	}

	if r := post(""); r.Code != http.StatusNotImplemented {
		t.Fatalf("senza lettura: %d", r.Code)
	}
	s.Diretta = func() (diretta.Radio, error) { return nil, diretta.ErrNonDisponibile }
	if r := post(""); r.Code != http.StatusNotImplemented {
		t.Fatalf("fuori da Windows: %d", r.Code)
	}
	s.Diretta = func() (diretta.Radio, error) { return nil, errors.New("nessuna scheda") }
	if r := post(""); r.Code != http.StatusServiceUnavailable || !strings.Contains(r.Body.String(), "nessuna scheda") {
		t.Fatalf("senza scheda: %d %s", r.Code, r.Body)
	}
	if st := leggiDiretta(t, h, ""); st.Attiva || st.Letture == nil || st.Reti == nil {
		t.Fatalf("mai partita: %+v", st)
	}
	if r := post("/cerca"); r.Code != http.StatusConflict {
		t.Fatalf("ricerca da ferma: %d", r.Code)
	}

	aperte := conDiretta(s)
	if r := do(t, h, "POST", "/api/wifi/diretta", map[string]string{"Origin": "https://evil.example"}); r.Code != http.StatusForbidden {
		t.Fatalf("da altra origine: %d", r.Code)
	}
	if r := post(""); r.Code != http.StatusAccepted {
		t.Fatalf("avvio: %d %s", r.Code, r.Body)
	}
	// Una seconda pagina guarda la stessa lettura.
	if r := post(""); r.Code != http.StatusAccepted || aperte.Load() != 1 {
		t.Fatalf("secondo avvio: %d, schede aperte %d", r.Code, aperte.Load())
	}
	var st diretta.Stato
	for i := 0; i < 400 && (len(st.Letture) == 0 || len(st.Reti) == 0); i++ {
		time.Sleep(5 * time.Millisecond)
		st = leggiDiretta(t, h, "")
	}
	if !st.Attiva || st.Inizio == 0 || len(st.Letture) == 0 || st.Letture[0].SSID != "ReteDiProva" || len(st.Reti) != 1 {
		t.Fatalf("letture: %+v", st)
	}
	if n := leggiDiretta(t, h, "?dopo=1000000"); len(n.Letture) != 0 || !n.Attiva {
		t.Fatalf("solo le nuove: %+v", n)
	}
	// Le letture non finiscono nell'analisi.
	if r := do(t, h, "GET", "/api/scan", nil); strings.Contains(r.Body.String(), "ReteDiProva") {
		t.Fatal("la lettura in diretta è finita nell'analisi")
	}
	if r := doBody(t, h, "DELETE", "/api/wifi/diretta", "", ""); r.Code != 200 {
		t.Fatalf("fermata: %d", r.Code)
	}
	s.WaitDiretta()
	if st := leggiDiretta(t, h, ""); st.Attiva || aperte.Load() != 0 {
		t.Fatalf("dopo la fermata: %+v, schede aperte %d", st.Attiva, aperte.Load())
	}
	if r := post(""); r.Code != http.StatusAccepted {
		t.Fatalf("di nuovo: %d", r.Code)
	}
	s.fermaDiretta("")
	s.WaitDiretta()
}

// Un lavoro che la falserebbe la ferma da solo; finché dura non riparte, dopo sì.
func TestDirettaCedeIlPosto(t *testing.T) {
	for _, c := range []struct {
		che, via, corpo, motivo string
		prepara                 func(*Server, chan struct{})
		fine                    func(*Server)
	}{
		{"analisi", "/api/scan", "", "analisi", func(s *Server, via chan struct{}) {
			s.Collector.Net.MeasureDNS = func(_ context.Context, srv, l string, _ []string) scan.DNSServerResult {
				<-via
				return scan.DNSServerResult{Server: srv, Label: l}
			}
		}, (*Server).Wait},
		{"test del processore", "/api/bench", `{"kind":"cpu"}`, "test del PC", func(s *Server, via chan struct{}) {
			s.BenchCPU = func(context.Context, bench.Report) (*scan.CPUBench, error) { <-via; return &scan.CPUBench{}, nil }
		}, (*Server).WaitBench},
		{"test di Internet", "/api/speedtest", `{"consent":true}`, "Internet", func(s *Server, via chan struct{}) {
			s.SpeedLimit = speedtest.NewLimiter()
			s.SpeedTest = func(context.Context, func(speedtest.Progress)) (*scan.SpeedTest, error) {
				<-via
				return &scan.SpeedTest{}, nil
			}
		}, (*Server).WaitSpeed},
		{"misura per stanza", "/api/wifi/survey", `{"room":"Studio"}`, "stanza", func(s *Server, via chan struct{}) {
			s.Survey = func(context.Context, survey.Options) (*scan.SurveySample, error) {
				<-via
				return &scan.SurveySample{}, nil
			}
		}, (*Server).WaitSurvey},
		{"inventario della rete", "/api/inventory", `{"authorized":true}`, "inventario", func(s *Server, via chan struct{}) {
			s.Infra = infraServer().Infra
			vicini := s.Infra.Neighbors
			s.Infra.Neighbors = func() ([]scan.Neighbor, error) { <-via; return vicini() }
			s.InfraOpt = infra.Options{}
		}, (*Server).WaitInventory},
	} {
		t.Run(c.che, func(t *testing.T) {
			s := newServer()
			h := s.Handler()
			conDiretta(s)
			via := make(chan struct{})
			c.prepara(s, via)
			if r := doBody(t, h, "POST", "/api/wifi/diretta", "", ""); r.Code != http.StatusAccepted {
				t.Fatalf("avvio: %d %s", r.Code, r.Body)
			}
			tipo := ""
			if c.corpo != "" {
				tipo = "application/json"
			}
			if r := doBody(t, h, "POST", c.via, tipo, c.corpo); r.Code != http.StatusAccepted {
				t.Fatalf("%s con la lettura accesa: %d %s", c.che, r.Code, r.Body)
			}
			s.WaitDiretta()
			if st := leggiDiretta(t, h, ""); st.Attiva || !strings.Contains(st.Motivo, c.motivo) {
				t.Errorf("la lettura non ha ceduto il posto: attiva %v, motivo %q", st.Attiva, st.Motivo)
			}
			if r := doBody(t, h, "POST", "/api/wifi/diretta", "", ""); r.Code != http.StatusConflict || !strings.Contains(r.Body.String(), "in corso") {
				t.Errorf("la lettura riparte durante %s: %d %s", c.che, r.Code, r.Body)
			}
			close(via)
			c.fine(s)
			if r := doBody(t, h, "POST", "/api/wifi/diretta", "", ""); r.Code != http.StatusAccepted {
				t.Errorf("la lettura non riparte dopo %s: %d %s", c.che, r.Code, r.Body)
			}
			s.fermaDiretta("")
			s.WaitDiretta()
		})
	}
}

// Mentre la scheda cerca le reti i tempi si allungano: chi misura la rete aspetta che abbia finito, ma non per sempre.
func TestChiMisuraAspettaLaRicerca(t *testing.T) {
	for _, c := range []struct {
		che, via, corpo string
		prepara         func(*Server, chan struct{})
		fine            func(*Server)
	}{
		{"analisi", "/api/scan", "", func(s *Server, partita chan struct{}) {
			s.Collector.Net.MeasureDNS = func(_ context.Context, srv, l string, _ []string) scan.DNSServerResult {
				select {
				case partita <- struct{}{}:
				default:
				}
				return scan.DNSServerResult{Server: srv, Label: l}
			}
		}, (*Server).Wait},
		{"test di Internet", "/api/speedtest", `{"consent":true}`, func(s *Server, partita chan struct{}) {
			s.SpeedTest = func(context.Context, func(speedtest.Progress)) (*scan.SpeedTest, error) {
				partita <- struct{}{}
				return &scan.SpeedTest{}, nil
			}
		}, (*Server).WaitSpeed},
		{"misura per stanza", "/api/wifi/survey", `{"room":"Studio"}`, func(s *Server, partita chan struct{}) {
			s.Survey = func(context.Context, survey.Options) (*scan.SurveySample, error) {
				partita <- struct{}{}
				return &scan.SurveySample{}, nil
			}
		}, (*Server).WaitSurvey},
	} {
		t.Run(c.che, func(t *testing.T) {
			s := newServer()
			h := s.Handler()
			tipo := ""
			if c.corpo != "" {
				tipo = "application/json"
			}
			partita := make(chan struct{}, 1)
			c.prepara(s, partita)
			avvia := func() chan struct{} {
				t.Helper()
				cerca := make(chan struct{})
				s.SpeedLimit = speedtest.NewLimiter() // una prova dietro l'altra
				s.Diretta = func() (diretta.Radio, error) { return schedaFinta{aperte: new(atomic.Int32), cerca: cerca}, nil }
				if r := doBody(t, h, "POST", "/api/wifi/diretta", "", ""); r.Code != http.StatusAccepted {
					t.Fatalf("lettura: %d %s", r.Code, r.Body)
				}
				for i := 0; i < 400 && len(leggiDiretta(t, h, "").Letture) == 0; i++ {
					time.Sleep(5 * time.Millisecond)
				}
				if r := doBody(t, h, "POST", c.via, tipo, c.corpo); r.Code != http.StatusAccepted {
					t.Fatalf("%s: %d %s", c.che, r.Code, r.Body)
				}
				return cerca
			}
			cerca := avvia()
			select {
			case <-partita:
				t.Error("misura mentre la scheda cerca ancora le reti")
			case <-time.After(60 * time.Millisecond):
			}
			close(cerca)
			select {
			case <-partita:
			case <-time.After(5 * time.Second):
				t.Fatal("finita la ricerca, la misura non parte")
			}
			c.fine(s)

			// Una chiamata di Windows che non torna più non deve bloccare la misura.
			prima := attesaDiretta
			attesaDiretta = 30 * time.Millisecond
			defer func() { attesaDiretta = prima }()
			cerca = avvia()
			select {
			case <-partita:
			case <-time.After(5 * time.Second):
				t.Error("con la scheda bloccata la misura non parte mai")
			}
			c.fine(s)
			close(cerca)
			s.WaitDiretta()
		})
	}
}

// Chi annulla mentre aspetta la scheda non deve aspettarla anche lui.
func TestAnnullaMentreAspettaLaRicerca(t *testing.T) {
	s := newServer()
	h := s.Handler()
	cerca := make(chan struct{})
	s.Diretta = func() (diretta.Radio, error) { return schedaFinta{aperte: new(atomic.Int32), cerca: cerca}, nil }
	s.Survey = func(ctx context.Context, _ survey.Options) (*scan.SurveySample, error) { return nil, ctx.Err() }
	if r := doBody(t, h, "POST", "/api/wifi/diretta", "", ""); r.Code != http.StatusAccepted {
		t.Fatalf("lettura: %d %s", r.Code, r.Body)
	}
	for i := 0; i < 400 && len(leggiDiretta(t, h, "").Letture) == 0; i++ {
		time.Sleep(5 * time.Millisecond)
	}
	if r := doBody(t, h, "POST", "/api/wifi/survey", "application/json", `{"room":"Studio"}`); r.Code != http.StatusAccepted {
		t.Fatalf("misura: %d %s", r.Code, r.Body)
	}
	do(t, h, "DELETE", "/api/wifi/survey", nil)
	finita := make(chan struct{})
	go func() { s.WaitSurvey(); close(finita) }()
	select {
	case <-finita:
	case <-time.After(3 * time.Second):
		t.Error("annullata, ma aspetta ancora la scheda")
	}
	close(cerca)
	<-finita
	s.WaitDiretta()
	if r := do(t, h, "GET", "/api/wifi/survey", nil); !strings.Contains(r.Body.String(), "misura interrotta") {
		t.Errorf("esito: %s", r.Body)
	}
}
