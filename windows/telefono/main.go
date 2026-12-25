//go:build linux

// L'agente di STARNET Polaris per Android (docs/superpowers/specs/2026-12-25-app-android-design.md, §4). Il guscio dell'app lo
// avvia e gli dice una riga JSON alla volta quello che sa solo Android: schede, Wi-Fi, permessi. Le misure di rete sono
// quelle del PC. Si compila anche per Linux: le prove girano lì.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"time"
	_ "time/tzdata" // non tutti gli Android tengono i fusi dove li cerca Go

	"lanterna/internal/assets"
	"lanterna/internal/certs"
	"lanterna/internal/collect"
	"lanterna/internal/diretta"
	"lanterna/internal/infra"
	"lanterna/internal/probe"
	"lanterna/internal/rete"
	"lanterna/internal/scan"
	"lanterna/internal/server"
	"lanterna/internal/snmp"
	"lanterna/internal/speedtest"
	"lanterna/internal/survey"
	"lanterna/internal/winapi"
)

var version = "dev"

func main() {
	log.SetFlags(0) // stderr finisce nella schermata degli errori: frasi corte, senza date
	log.SetPrefix("Polaris: ")
	dati := flag.String("dati", "", "cartella dei dati dell'app")
	flag.Parse()
	if *dati == "" {
		log.Fatal("manca --dati, la cartella dell'app")
	}
	if tz := os.Getenv("TZ"); tz != "" { // su Android Go non la legge
		if l, err := time.LoadLocation(tz); err == nil {
			time.Local = l
		} else {
			log.Print("fuso orario non trovato: gli orari sono in ora universale")
		}
	}

	g := nuovoGuscio(os.Stdout)
	rete.Dispositivo, rete.Control = "telefono", g.lega
	net.DefaultResolver.PreferGo, net.DefaultResolver.Dial = true, g.dialDNS
	survey.DefaultSeconds, survey.MaxSeconds = 30, 30 // il telefono rilegge il segnale ogni 3 secondi

	ln, err := server.Listen(porta)
	if err != nil {
		log.Printf("la porta %d è occupata: questa volta non si ritrovano tema, preferenze e mappa delle stanze", porta)
		ln, err = server.Listen(0)
	}
	if err != nil {
		log.Fatal("la pagina non si può aprire: ", err)
	}
	srv := nuovoServer(g, *dati)
	h := &http.Server{Handler: srv.HandlerTelefono(), ReadHeaderTimeout: 10 * time.Second}
	go func() { log.Fatal("la pagina si è chiusa: ", h.Serve(ln)) }()
	g.manda(map[string]any{"tipo": "pronto", "indirizzo": (&url.URL{Scheme: "http", Host: ln.Addr().String(), Path: "/", RawQuery: "k=" + srv.NuovaChiave()}).String()})

	g.ascolta(os.Stdin) // finisce quando si chiude l'app
}

// porta è quella della finestra sul PC. È fissa perché localStorage è diviso per porta.
const porta = 28737

// nuovoServer collega le misure del PC alle letture del telefono.
func nuovoServer(g *guscio, dati string) *server.Server {
	c := &collect.Collector{Platform: g, Net: collect.RealNetwork, Opt: collect.DefaultOptions, Version: version, Sistema: "android", Host: g.modello}
	// Tra un ping e l'altro la radio di un telefono si addormenta: più vicini la tengono sveglia, e non si perdono risposte per questo.
	c.Opt.PingInterval, c.Opt.Riprova = 100*time.Millisecond, true
	p := infra.Native()
	p.NewPinger, p.Giro, p.Neighbors = g.NewPinger, g.giro, nil
	ritmo := infra.Prudent
	ritmo.Workers = 16 // i nomi si chiedono solo a chi c'è: più insieme, e l'elenco arriva prima
	limiti := speedtest.NewLimiter()
	limiti.Path = filepath.Join(dati, speedtest.LimitFile)
	return &server.Server{
		Collector: c, Web: assets.Web(), Version: version, Ping: c.QuickPing, CartellaDati: dati,
		Infra: &p, InfraOpt: ritmo,
		Certs: func(ctx context.Context, t []scan.CertTarget) (*scan.CertData, error) {
			return certs.Check(ctx, t, certs.Options{})
		},
		SNMP: func(ctx context.Context, target string, cr snmp.Creds, p func(string)) (*snmp.Result, error) {
			return snmp.Collect(ctx, target, cr, snmp.Prudent, p)
		},
		SpeedLimit: limiti,
		SpeedTest: func(ctx context.Context, p func(speedtest.Progress)) (*scan.SpeedTest, error) {
			meta := collect.InternetTargets[0].IP
			return speedtest.Run(ctx, speedtest.Options{Version: version, Proxy: probe.HTTPProxy, ProbeTarget: meta, Progress: p,
				Ping: func(ctx context.Context, tcp bool) *float64 { return c.QuickPing(ctx, meta, []int{443, 53}, tcp) }})
		},
		Survey: func(ctx context.Context, opt survey.Options) (*scan.SurveySample, error) {
			r, err := g.apri()
			if err != nil {
				return nil, err
			}
			defer r.Close()
			return survey.Run(ctx, r, r.Pinger, opt)
		},
		Diretta: func() (diretta.Radio, error) { return g.apri() },
	}
}

// Le misure che un telefono non ha: la raccolta non le chiede, ma l'interfaccia le vuole.
func (*guscio) Neighbors() ([]scan.Neighbor, error) { return nil, winapi.ErrUnsupported }
func (*guscio) Firewall(context.Context) (*scan.FirewallData, error) {
	return nil, winapi.ErrUnsupported
}
func (*guscio) Elevated() bool                           { return false }
func (*guscio) Domain() string                           { return "" }
func (*guscio) PC(context.Context) (*scan.PcData, error) { return nil, winapi.ErrUnsupported }
func (*guscio) Autoruns(context.Context) (*scan.AutorunsData, error) {
	return nil, winapi.ErrUnsupported
}
func (*guscio) SampleLoad(context.Context, time.Duration) (*float64, []scan.ProcessInfo) {
	return nil, nil
}
func (*guscio) Procs(context.Context, map[uint32]float64, time.Time) (*scan.ProcessesData, error) {
	return nil, winapi.ErrUnsupported
}

func (g *guscio) manda(riga map[string]any) {
	b, _ := json.Marshal(riga)
	g.muOut.Lock()
	defer g.muOut.Unlock()
	if _, err := g.out.Write(append(b, '\n')); err != nil {
		log.Print("l'app non ascolta più: ", err)
	}
}
