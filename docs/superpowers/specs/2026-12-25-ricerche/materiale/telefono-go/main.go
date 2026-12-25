// Prova (non è codice del prodotto): l'agente Go di Polaris con una piattaforma "telefono". Quello che su Android
// sa solo il sistema (schede, Wi-Fi, nome del telefono) arriva da un file JSON, come lo manderebbe la parte in
// Kotlin; ping, percorso, MTU, DNS, UPnP, inventario, mappa per stanza e diretta sono quelli di Windows, senza modifiche.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"lanterna/internal/assets"
	"lanterna/internal/certs"
	"lanterna/internal/collect"
	"lanterna/internal/diretta"
	"lanterna/internal/infra"
	"lanterna/internal/probe"
	"lanterna/internal/scan"
	"lanterna/internal/server"
	"lanterna/internal/speedtest"
	"lanterna/internal/survey"
	"lanterna/internal/winapi"
	"lanterna/internal/wlan"
)

type dati struct {
	OS       string         `json:"os"`
	Adapters []scan.Adapter `json:"adapters"`
	Wifi     *scan.WifiData `json:"wifi"`
}

type telefono struct{ file string }

func (t telefono) leggi() (d dati, err error) {
	b, err := os.ReadFile(t.file)
	if err == nil {
		err = json.Unmarshal(b, &d)
	}
	return
}

// collect.Platform
func (t telefono) Adapters() ([]scan.Adapter, error) { d, err := t.leggi(); return d.Adapters, err }
func (t telefono) Wifi(context.Context, bool) (*scan.WifiData, error) {
	d, err := t.leggi()
	return d.Wifi, err
}
func (telefono) NewPinger() (winapi.Pinger, error)                    { return nuovoPing() }
func (telefono) Neighbors() ([]scan.Neighbor, error)                  { return []scan.Neighbor{}, nil } // Android non dà la tabella ARP
func (telefono) Firewall(context.Context) (*scan.FirewallData, error) { return nil, nil }
func (t telefono) OS() string                                         { d, _ := t.leggi(); return d.OS }
func (telefono) Elevated() bool                                       { return false }
func (telefono) Domain() string                                       { return "" }
func (telefono) PC(context.Context) (*scan.PcData, error)             { return nil, nil }
func (telefono) Autoruns(context.Context) (*scan.AutorunsData, error) { return nil, nil }
func (telefono) SampleLoad(context.Context, time.Duration) (*float64, []scan.ProcessInfo) {
	return nil, nil
}
func (telefono) Procs(context.Context, map[uint32]float64, time.Time) (*scan.ProcessesData, error) {
	return nil, nil
}

// diretta.Radio (e quindi survey.Radio)
type radio struct{ telefono }

func (r radio) Link() (survey.Link, error) {
	d, err := r.leggi()
	if err != nil {
		return survey.Link{}, err
	}
	c := d.Wifi.Connected
	if c == nil {
		return survey.Link{}, survey.ErrNotConnected
	}
	return survey.Link{SSID: c.SSID, BSSID: c.BSSID, RssiDbm: c.RssiDbm, RxKbps: uint32(c.RxMbps) * 1000, TxKbps: uint32(c.TxMbps) * 1000, Phy: c.Phy, Channel: c.Channel}, nil
}
func (r radio) Scan(ctx context.Context) error {
	select {
	case <-time.After(2 * time.Second):
	case <-ctx.Done():
	}
	return ctx.Err()
}
func (r radio) Networks() ([]survey.Seen, error) {
	d, err := r.leggi()
	var v []survey.Seen
	if err == nil {
		for _, b := range d.Wifi.Networks {
			v = append(v, survey.Seen{Bss: b, AgeMs: 300})
		}
	}
	return v, err
}
func (r radio) Gateway() string {
	d, _ := r.leggi()
	return d.Adapters[0].Gateways[0]
}
func (radio) Close()                             {}
func (radio) Contatori() (wlan.Contatori, error) { return wlan.Contatori{}, winapi.ErrUnsupported } // Android non li dà a un'app
func (radio) Cadute() int                        { return 0 }
func (radio) Pinger() (winapi.Pinger, error)     { return nuovoPing() }

// corpo fa come shouldInterceptRequest, che dà metodo, indirizzo e intestazioni ma non il corpo: quello vero si
// butta, e vale la copia che la pagina mette in X-Corpo.
func corpo(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		t, err := url.PathUnescape(r.Header.Get("X-Corpo"))
		if err != nil {
			http.Error(w, "X-Corpo", http.StatusBadRequest)
			return
		}
		r.Body, r.ContentLength = io.NopCloser(strings.NewReader(t)), int64(len(t))
		next.ServeHTTP(w, r)
	})
}

// prepara dà l'agente pronto: chi lo chiama lo mette dietro una porta (main) o lo usa nello stesso processo (ponte.go).
func prepara(file string) (*collect.Collector, http.Handler) {
	t := telefono{file}
	c := &collect.Collector{Platform: t, Net: collect.RealNetwork, Opt: collect.DefaultOptions, Version: "prova", Sistema: "android"}
	d, err := t.leggi()
	if err != nil {
		log.Fatal(err)
	}
	// Sul telefono non c'è resolv.conf: i nomi si chiedono al DNS della rete, che dice Android.
	nomi := &net.Resolver{PreferGo: true, Dial: func(ctx context.Context, rete, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, rete, net.JoinHostPort(d.Adapters[0].DNS[0], "53"))
	}}
	net.DefaultResolver = nomi
	prims := infra.Native()
	prims.NewPinger, prims.Neighbors, prims.LookupAddr, prims.LookupHost = nuovoPing, nil, nomi.LookupAddr, nomi.LookupHost
	// Stesso ritmo di Windows (una richiesta ogni 33 ms), ma abbastanza in parallelo da tenerlo: chi tace occupa un posto per 700 ms.
	ritmo := infra.Prudent
	ritmo.Workers = 24
	srv := &server.Server{Collector: c, Web: assets.Web(), Version: "prova", Ping: c.QuickPing, Infra: &prims, InfraOpt: ritmo,
		Certs: func(ctx context.Context, x []scan.CertTarget) (*scan.CertData, error) {
			return certs.Check(ctx, x, certs.Options{})
		},
		Survey: func(ctx context.Context, o survey.Options) (*scan.SurveySample, error) {
			return survey.Run(ctx, radio{t}, nuovoPing, o)
		},
		Diretta: func() (diretta.Radio, error) { return radio{t}, nil },
		SpeedTest: func(ctx context.Context, p func(speedtest.Progress)) (*scan.SpeedTest, error) {
			return speedtest.Run(ctx, speedtest.Options{Version: "prova", Proxy: probe.HTTPProxy, ProbeTarget: collect.InternetTargets[0].IP, Progress: p,
				Ping: func(ctx context.Context, tcp bool) *float64 {
					return c.QuickPing(ctx, collect.InternetTargets[0].IP, []int{443, 53}, tcp)
				}})
		},
	}
	return c, corpo(srv.Handler())
}

func main() {
	file, porta, testo := flag.String("dati", "", "file JSON con schede e Wi-Fi"), flag.Int("porta", 0, "porta locale"), flag.Bool("scan", false, "una sola analisi, scritta in uscita")
	flag.Parse()
	c, h := prepara(*file)
	if *testo {
		e := json.NewEncoder(os.Stdout)
		e.SetIndent("", " ")
		_ = e.Encode(c.Run(context.Background(), nil))
		return
	}
	ln, err := server.Listen(*porta)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("http://%s/\n", ln.Addr())
	log.Fatal(http.Serve(ln, h))
}
