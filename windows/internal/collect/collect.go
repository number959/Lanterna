// Package collect esegue tutte le misure e produce uno scan.Scan.
// Le sonde girano in parallelo; ogni errore viene registrato e non ferma
// le altre misure.
package collect

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"lanterna/internal/autoruns"
	"lanterna/internal/cronometro"
	"lanterna/internal/netdisc"
	"lanterna/internal/pcinfo"
	"lanterna/internal/probe"
	"lanterna/internal/procs"
	"lanterna/internal/rete"
	"lanterna/internal/scan"
	"lanterna/internal/winapi"
)

// ErrScollegato è l'errore di Adapters quando il telefono non ha nessuna rete da misurare.
var ErrScollegato = errors.New("il telefono non è collegato a una rete locale: collega il telefono al Wi-Fi e ripeti l'analisi")

// Platform astrae le misure che dipendono dal sistema operativo.
type Platform interface {
	Adapters() ([]scan.Adapter, error)
	Wifi(ctx context.Context, rescan bool) (*scan.WifiData, error)
	NewPinger() (winapi.Pinger, error)
	Neighbors() ([]scan.Neighbor, error)
	Firewall(ctx context.Context) (*scan.FirewallData, error)
	OS() string
	Elevated() bool
	Domain() string
	// PC legge i dati del computer (sistema, dischi, avvio, eventi...).
	PC(ctx context.Context) (*scan.PcData, error)
	// SampleLoad misura carico della CPU e processi più pesanti per la
	// durata indicata.
	SampleLoad(ctx context.Context, d time.Duration) (*float64, []scan.ProcessInfo)
	// Autoruns legge ciò che si avvia da solo (come Autoruns): può
	// restituire dati parziali insieme a un errore.
	Autoruns(ctx context.Context) (*scan.AutorunsData, error)
	// Procs legge i processi con file, firma e connessioni (come Process
	// Explorer e TCPView); cpu sono i carichi per PID della misura del
	// carico, cominciata a since (nil e l'ora zero se non misurati): valgono
	// solo per i processi nati prima, perché un PID si ricicla.
	Procs(ctx context.Context, cpu map[uint32]float64, since time.Time) (*scan.ProcessesData, error)
}

// loadByPID è facoltativa: una piattaforma che la offre dà, dalla stessa
// misura del carico, anche il carico di ogni PID per la fase "procs".
type loadByPID interface {
	SampleLoadByPID(ctx context.Context, d time.Duration) (*float64, []scan.ProcessInfo, map[uint32]float64)
}

// conSalute è facoltativa: la offre il telefono, che al posto dei dati di un PC dà i suoi.
type conSalute interface {
	Telefono(ctx context.Context) (*scan.PhoneData, error)
}

// readRoutes legge la tabella di instradamento (sostituibile nei test).
var readRoutes = netdisc.Routes

// Native è la piattaforma reale (Windows; altrove ogni misura fallisce con
// un errore esplicito).
type Native struct{}

func (Native) Adapters() ([]scan.Adapter, error)                        { return winapi.Adapters() }
func (Native) Wifi(ctx context.Context, r bool) (*scan.WifiData, error) { return winapi.Wifi(ctx, r) }
func (Native) NewPinger() (winapi.Pinger, error)                        { return winapi.NewPinger() }
func (Native) Neighbors() ([]scan.Neighbor, error)                      { return winapi.Neighbors() }
func (Native) Firewall(ctx context.Context) (*scan.FirewallData, error) { return winapi.Firewall(ctx) }
func (Native) OS() string                                               { return winapi.OSDescription() }
func (Native) Elevated() bool                                           { return winapi.Elevated() }
func (Native) Domain() string                                           { return winapi.Domain() }
func (Native) PC(ctx context.Context) (*scan.PcData, error)             { return pcinfo.Collect(ctx) }
func (Native) SampleLoad(ctx context.Context, d time.Duration) (*float64, []scan.ProcessInfo) {
	return pcinfo.SampleLoad(ctx, d)
}
func (Native) SampleLoadByPID(ctx context.Context, d time.Duration) (*float64, []scan.ProcessInfo, map[uint32]float64) {
	return pcinfo.SampleLoadByPID(ctx, d)
}
func (Native) Procs(ctx context.Context, cpu map[uint32]float64, since time.Time) (*scan.ProcessesData, error) {
	return procs.Read(ctx, cpu, since)
}
func (Native) Autoruns(ctx context.Context) (*scan.AutorunsData, error) { return autoruns.Collect(ctx) }

// Network raccoglie le dipendenze di rete sostituibili nei test.
type Network struct {
	CheckPorts   func(ctx context.Context, host string, ports []scan.PortCheck, timeout time.Duration) []scan.PortCheck
	RouterWeb    func(ctx context.Context, host string, httpsOpen bool) (*scan.RouterWeb, error)
	MeasureDNS   func(ctx context.Context, server, label string, names []string) scan.DNSServerResult
	DiscoverUpnp func(ctx context.Context, localIP string, wait time.Duration) (*scan.UpnpData, error)
	HTTPCheck    func(ctx context.Context, url string) scan.HTTPCheck
	TCPConnect   func(ctx context.Context, addr string, timeout time.Duration) (time.Duration, error)
}

// RealNetwork usa le sonde vere.
var RealNetwork = Network{
	CheckPorts:   probe.CheckPorts,
	RouterWeb:    probe.RouterWeb,
	MeasureDNS:   probe.MeasureServer,
	DiscoverUpnp: probe.Discover,
	HTTPCheck:    probe.HTTPCheck,
	TCPConnect: func(ctx context.Context, addr string, timeout time.Duration) (time.Duration, error) {
		d := rete.Dialer(timeout)
		passato := cronometro.Parte()
		c, err := d.DialContext(ctx, "tcp", addr)
		if err != nil {
			return 0, err
		}
		el := passato()
		c.Close()
		return el, nil
	},
}

// Options regola durata e intensità delle misure.
type Options struct {
	PingCount    int
	PingInterval time.Duration
	PingTimeout  time.Duration
	Riprova      bool // una serie con qualche perdita si rifà una volta, e vale la seconda se è pulita
	Rescan       bool
	UpnpWait     time.Duration
	MaxHops      int
	TraceStagger time.Duration
	// TCPInterval distanzia i tentativi della riserva TCP: connessioni troppo
	// ravvicinate verso lo stesso server possono essere rifiutate.
	TCPInterval time.Duration
	// LoadSample è la durata della misura del carico della CPU, eseguita a
	// misure di rete concluse.
	LoadSample time.Duration
}

var DefaultOptions = Options{PingCount: 20, PingInterval: 250 * time.Millisecond, PingTimeout: time.Second, Rescan: true, UpnpWait: 2500 * time.Millisecond, MaxHops: 20, TraceStagger: 40 * time.Millisecond, TCPInterval: 500 * time.Millisecond, LoadSample: 1500 * time.Millisecond}

// Destinazioni pubbliche: resolver anycast, vicini a quasi tutti gli utenti.
var InternetTargets = []struct{ IP, Label string }{{"1.1.1.1", "Cloudflare"}, {"8.8.8.8", "Google"}, {"9.9.9.9", "Quad9"}}

var HTTPTargets = []string{"https://www.google.com/generate_204", "https://cp.cloudflare.com/generate_204"}

// Step è una fase dell'analisi, mostrata all'utente durante l'attesa.
type Step struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	State string `json:"state"` // pending | running | done | error
}

var stepDefs = []Step{
	{ID: "adapters", Label: "Schede di rete e indirizzi"},
	{ID: "wifi", Label: "Reti Wi-Fi e segnale"},
	{ID: "gateway", Label: "Router: risposta e stabilità"},
	{ID: "router", Label: "Router: servizi e pannello"},
	{ID: "internet", Label: "Latenza verso Internet"},
	{ID: "trace", Label: "Percorso e MTU"},
	{ID: "dns", Label: "Server DNS"},
	{ID: "web", Label: "Navigazione web (HTTPS)"},
	{ID: "upnp", Label: "UPnP"},
	{ID: "telefono", Label: "Telefono: spazio, batteria e sistema"},
	{ID: "firewall", Label: "Firewall di Windows"},
	{ID: "lan", Label: "Dispositivi in rete"},
	{ID: "pc", Label: "Computer: sistema, dischi ed eventi"},
	{ID: "autoruns", Label: "Computer: avvio automatico"},
	{ID: "load", Label: "Computer: carico e processi"},
	{ID: "procs", Label: "Computer: processi, firme e connessioni"},
}

// soloPC sono i passi che leggono un PC Windows. Sul telefono non esistono: «lan» compreso, perché Android non dà alle
// app la tabella dei vicini.
var soloPC = []string{"firewall", "lan", "pc", "autoruns", "load", "procs"}

// procsTimeout limita la fase "procs" (la lettura stessa si ferma a 25 s e
// dichiara il risultato parziale).
const procsTimeout = 30 * time.Second

// wifiTimeout limita la fase «wifi»: le funzioni Wi-Fi di Windows non si
// possono interrompere. Il 21/12/2026, al primo rapporto su un PC con
// Windows 11 e la posizione spenta, la lettura è rimasta ferma 6 minuti,
// probabilmente sulla richiesta di Windows del permesso di posizione, che
// compare una volta sola. Di solito la lettura, nuova scansione compresa,
// dura circa 5 secondi. È una variabile solo per i test.
var wifiTimeout = 20 * time.Second

// AutorunsTimeout è il tempo massimo della fase «autoruns» (attività
// pianificate e WMI con PowerShell, firme di servizi e driver), lo stesso
// di «polaris-cli autoruns» (cmd/lanterna). A freddo
// le firme da verificare sono centinaia: su Windows reale (CI, macchina
// Azure) la prima lettura non stava in 45 s, la seconda ne ha chiesti 7.
//
// Il conto con il tempo massimo di un'analisi del server (2 minuti,
// server.go): le fasi di rete, "pc" (PowerShell fermato a 40 s) e
// "autoruns" corrono insieme, quindi pesa la più lunga, al massimo 60 s;
// poi in fila "lan" (una lettura), "load" (LoadSample, 1,5 s) e "procs" (al
// massimo 30 s). In tutto circa 92 s: restano quasi 30 s di margine
// (TestPhaseBudget).
const AutorunsTimeout = 60 * time.Second

// Progress viene notificato a ogni cambio di stato.
type Progress func(steps []Step)

type tracker struct {
	mu    sync.Mutex
	steps []Step
	cb    Progress
}

func (t *tracker) set(id, state string) {
	t.mu.Lock()
	for i := range t.steps {
		if t.steps[i].ID == id {
			t.steps[i].State = state
		}
	}
	cp := append([]Step(nil), t.steps...)
	t.mu.Unlock()
	if t.cb != nil {
		t.cb(cp)
	}
}

// Collector esegue un'analisi completa.
type Collector struct {
	Platform Platform
	Net      Network
	Opt      Options
	Version  string
	Sistema  string        // agent.platform; "" = windows. Con un altro valore i passi soloPC non esistono
	Host     func() string // agent.host; nil = il nome di questo PC
}

func (c *Collector) sulPC() bool { return c.Sistema == "" }

// Agente dà il sistema e il nome che vanno in agent.platform e agent.host.
func (c *Collector) Agente() (sistema, host string) {
	if c.Host != nil {
		host = c.Host()
	} else {
		host, _ = os.Hostname()
	}
	return cmp.Or(c.Sistema, "windows"), host
}

func (c *Collector) passi() []Step {
	_, salute := c.Platform.(conSalute)
	return slices.DeleteFunc(slices.Clone(stepDefs), func(s Step) bool {
		return !c.sulPC() && slices.Contains(soloPC, s.ID) || s.ID == "telefono" && (c.sulPC() || !salute)
	})
}

type errList struct {
	mu   sync.Mutex
	list []scan.ProbeError
}

func (e *errList) add(probe string, err error) {
	if err == nil {
		return
	}
	e.mu.Lock()
	e.list = append(e.list, scan.ProbeError{Probe: probe, Message: err.Error()})
	e.mu.Unlock()
}

// reteCambiata dà un errore, e le schede di adesso, se la rete non è più quella dell'inizio dell'analisi.
func (c *Collector) reteCambiata(gw, localIP string) ([]scan.Adapter, error) {
	ads, err := c.Platform.Adapters()
	if err != nil {
		return ads, fmt.Errorf("durante l'analisi la rete è cambiata: %w", err)
	}
	if g, ip, _ := pickPrimary(ads); g != gw || ip != localIP {
		return ads, errors.New("durante l'analisi la rete è cambiata: resta collegato alla stessa e ripeti l'analisi")
	}
	return ads, nil
}

// Run esegue tutte le misure. Non fallisce mai: ciò che non si riesce a
// misurare finisce in Scan.Errors.
func (c *Collector) Run(ctx context.Context, progress Progress) *scan.Scan {
	start := time.Now()
	tr := &tracker{steps: c.passi(), cb: progress}
	for i := range tr.steps {
		tr.steps[i].State = "pending"
	}
	sistema, host := c.Agente()
	inizio := start.UTC()
	if !c.sulPC() {
		inizio = start // con il fuso del telefono: il documento scrive l'ora così com'è
	}
	s := &scan.Scan{
		Schema:   scan.SchemaVersion,
		Agent:    scan.AgentInfo{Name: "STARNET Polaris", Version: c.Version, Platform: sistema, Host: host, OS: c.Platform.OS(), StartedAt: inizio.Format(time.RFC3339)},
		Adapters: []scan.Adapter{},
	}
	if c.sulPC() {
		el := c.Platform.Elevated()
		s.Agent.Elevated = &el
		s.Agent.Domain = c.Platform.Domain()
	}
	errs := &errList{}
	step := func(id string, fn func() error) {
		tr.set(id, "running")
		if err := fn(); err != nil {
			errs.add(labelOf(id), err)
			tr.set(id, "error")
			return
		}
		tr.set(id, "done")
	}

	// 1. Schede di rete: servono a sapere qual è il router e quali DNS usare.
	var gw, localIP string
	var dnsServers []string
	senzaRete := false
	step("adapters", func() error {
		ads, err := c.Platform.Adapters()
		if err != nil {
			if !c.sulPC() { // il telefono sa dire le schede anche quando nessuna si può misurare
				senzaRete = true
				s.Adapters = append(s.Adapters, ads...)
			}
			return err
		}
		s.Adapters = ads
		gw, localIP, dnsServers = pickPrimary(ads)
		if gw == "" {
			return fmt.Errorf("nessun gateway IPv4 configurato")
		}
		return nil
	})

	var wg sync.WaitGroup
	run := func(id string, fn func() error) {
		if !c.sulPC() && slices.Contains(soloPC, id) {
			return
		}
		if senzaRete && id != "wifi" && id != "telefono" {
			tr.set(id, "error") // il motivo è già nell'errore di «adapters»
			return
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			step(id, fn)
		}()
	}

	var mu sync.Mutex // protegge i campi di s scritti in parallelo
	if gw != "" {
		s.Gateway = &scan.GatewayData{IP: gw}
	}

	run("wifi", func() error {
		type lettura struct {
			w   *scan.WifiData
			err error
		}
		ch := make(chan lettura, 1) // con buffer: una risposta tardiva non resta appesa
		go func() {
			w, err := c.Platform.Wifi(ctx, c.Opt.Rescan)
			ch <- lettura{w, err}
		}()
		var l lettura
		select {
		case l = <-ch:
		case <-time.After(wifiTimeout):
			return fmt.Errorf(rete.Testo("Windows non ha risposto entro %d secondi: se è comparsa una richiesta di Windows sulla posizione, rispondi e ripeti l'analisi"), int(wifiTimeout/time.Second))
		}
		w, err := l.w, l.err
		if err != nil {
			return err
		}
		mu.Lock()
		s.Wifi = w
		mu.Unlock()
		if w.Error != "" && w.Error != scan.NoWifiAdapter && w.Connected == nil && len(w.Networks) == 0 {
			return fmt.Errorf("%s", w.Error)
		}
		return nil
	})

	if t, ok := c.Platform.(conSalute); ok && !c.sulPC() {
		run("telefono", func() error {
			d, err := t.Telefono(ctx)
			mu.Lock()
			s.Phone = d
			mu.Unlock()
			return err
		})
	}

	run("gateway", func() error {
		if gw == "" {
			return fmt.Errorf("router non individuato")
		}
		st := c.pingSeries(ctx, gw, "Router", []int{80, 443, 53})
		mu.Lock()
		s.Gateway.Ping = &st
		mu.Unlock()
		if st.Error != "" && st.Received == 0 {
			return fmt.Errorf("%s", st.Error)
		}
		return nil
	})

	run("router", func() error {
		if gw == "" {
			return fmt.Errorf("router non individuato")
		}
		ports := c.Net.CheckPorts(ctx, gw, probe.RouterPorts, 1500*time.Millisecond)
		httpsOpen := false
		for _, p := range ports {
			if p.Open && p.Port == 443 {
				httpsOpen = true
			}
		}
		web, err := c.Net.RouterWeb(ctx, gw, httpsOpen)
		mu.Lock()
		s.Gateway.Ports = ports
		s.Gateway.Web = web
		mu.Unlock()
		if err != nil && anyOpen(ports, 80, 443, 8080) {
			return fmt.Errorf("pannello del router: %v", err)
		}
		return nil
	})

	inet := &scan.InternetData{Targets: make([]scan.PingStats, len(InternetTargets))}
	if !senzaRete {
		s.Internet = inet
	}
	run("internet", func() error {
		var iwg sync.WaitGroup
		for i, t := range InternetTargets {
			iwg.Add(1)
			go func(i int, ip, label string) {
				defer iwg.Done()
				inet.Targets[i] = c.pingSeries(ctx, ip, label, []int{443, 53})
			}(i, t.IP, t.Label)
		}
		iwg.Wait()
		for _, t := range inet.Targets {
			if t.Received > 0 {
				return nil
			}
		}
		return fmt.Errorf("nessun server pubblico ha risposto (%s)", inet.Targets[0].Error)
	})

	run("trace", func() error {
		hops, err := c.traceroute(ctx, InternetTargets[0].IP)
		if err != nil {
			return err
		}
		mtu, mtuErr := c.pathMTU(ctx, InternetTargets[0].IP)
		mu.Lock()
		inet.Traceroute, inet.TraceTarget, inet.MTU = hops, InternetTargets[0].IP, mtu
		mu.Unlock()
		return mtuErr
	})

	run("web", func() error {
		res := make([]scan.HTTPCheck, len(HTTPTargets))
		var hwg sync.WaitGroup
		for i, u := range HTTPTargets {
			hwg.Add(1)
			go func(i int, u string) {
				defer hwg.Done()
				res[i] = c.Net.HTTPCheck(ctx, u)
			}(i, u)
		}
		hwg.Wait()
		mu.Lock()
		inet.HTTP = res
		mu.Unlock()
		for _, r := range res {
			if r.OK {
				return nil
			}
		}
		return fmt.Errorf("nessun sito di prova raggiungibile: %s", res[0].Error)
	})

	run("dns", func() error {
		d := &scan.DNSData{System: []scan.DNSServerResult{}, Public: []scan.DNSServerResult{}}
		type job struct {
			server, label string
			public        bool
		}
		var jobs []job
		for _, srv := range dnsServers {
			label := ""
			if srv == gw {
				label = "Router"
			}
			jobs = append(jobs, job{srv, label, false})
		}
		for _, t := range InternetTargets {
			jobs = append(jobs, job{t.IP, t.Label, true})
		}
		res := make([]scan.DNSServerResult, len(jobs))
		var dwg sync.WaitGroup
		for i, j := range jobs {
			dwg.Add(1)
			go func(i int, j job) {
				defer dwg.Done()
				res[i] = c.Net.MeasureDNS(ctx, j.server, j.label, probe.DNSNames)
			}(i, j)
		}
		dwg.Wait()
		for i, j := range jobs {
			if j.public {
				d.Public = append(d.Public, res[i])
			} else {
				d.System = append(d.System, res[i])
			}
		}
		mu.Lock()
		s.DNS = d
		mu.Unlock()
		if len(dnsServers) == 0 {
			return fmt.Errorf("nessun server DNS configurato")
		}
		return nil
	})

	run("upnp", func() error {
		u, err := c.Net.DiscoverUpnp(ctx, localIP, c.Opt.UpnpWait)
		if err != nil {
			return err
		}
		mu.Lock()
		if s.Gateway != nil {
			s.Gateway.Upnp = u
		}
		mu.Unlock()
		return nil
	})

	run("firewall", func() error {
		fw, err := c.Platform.Firewall(ctx)
		if err != nil {
			return err
		}
		mu.Lock()
		s.Firewall = fw
		mu.Unlock()
		return nil
	})

	run("pc", func() error {
		pc, err := c.Platform.PC(ctx)
		if err != nil {
			return err
		}
		mu.Lock()
		s.PC = pc
		mu.Unlock()
		return nil
	})

	// Avvio automatico (come Autoruns), in parallelo ai dati del computer;
	// entra in s.PC alla fine, perché "pc" può finire dopo.
	var autorunsData *scan.AutorunsData
	run("autoruns", func() error {
		actx, cancel := context.WithTimeout(ctx, AutorunsTimeout)
		defer cancel()
		a, err := c.Platform.Autoruns(actx)
		mu.Lock()
		autorunsData = a
		mu.Unlock()
		return err
	})
	wg.Wait()
	if s.PC != nil && autorunsData != nil {
		s.PC.Autoruns = autorunsData
	}

	if !c.sulPC() {
		if !senzaRete {
			if ads, err := c.reteCambiata(gw, localIP); err != nil {
				// Misure di due reti, o di nessuna: la diagnosi sarebbe falsa. Resta quello che si saprebbe cominciando adesso.
				s.Adapters = append([]scan.Adapter{}, ads...)
				s.Gateway, s.Internet, s.DNS = nil, nil, nil
				errs.list = slices.DeleteFunc(errs.list, func(e scan.ProbeError) bool { return e.Probe != labelOf("wifi") })
				errs.add(labelOf("adapters"), err)
				for _, p := range c.passi() {
					if p.ID != "wifi" {
						tr.set(p.ID, "error")
					}
				}
			}
		}
		return chiudi(s, errs, start)
	}

	// 3. Tabella dei vicini per ultima: dopo ping e UPnP è più completa.
	step("lan", func() error {
		n, err := c.Platform.Neighbors()
		if err != nil {
			return err
		}
		s.LAN = &scan.LANData{Neighbors: n}
		// Le rotte verso le altre reti interne: una lettura locale, nessun pacchetto.
		if r, err := readRoutes(); err == nil {
			s.LAN.Routes = r
		}
		if s.Gateway != nil {
			for _, x := range n {
				if x.IP == s.Gateway.IP {
					s.Gateway.MAC = x.MAC
				}
			}
		}
		return nil
	})

	// 4. Carico della CPU a misure concluse, per non contare l'analisi stessa.
	var cpuByPID map[uint32]float64
	var loadStart time.Time
	if s.PC == nil {
		tr.set("load", "error") // il motivo è già nell'errore della fase "pc"
	} else {
		step("load", func() error {
			var load *float64
			var procs []scan.ProcessInfo
			if lp, ok := c.Platform.(loadByPID); ok {
				// Prima della misura: un processo nato dopo non è quello misurato.
				loadStart = time.Now()
				load, procs, cpuByPID = lp.SampleLoadByPID(ctx, c.Opt.LoadSample)
			} else {
				load, procs = c.Platform.SampleLoad(ctx, c.Opt.LoadSample)
			}
			if load == nil && len(procs) == 0 {
				return fmt.Errorf("carico della CPU non misurabile")
			}
			if s.PC.CPU == nil {
				s.PC.CPU = &scan.PcCPU{}
			}
			s.PC.CPU.LoadPct = load
			s.PC.Processes = procs
			return nil
		})
	}

	// 5. Processi, firme e connessioni dopo il carico, in sequenza: la
	// verifica delle firme legge i file e falserebbe la misura. Le tabelle
	// delle connessioni si leggono qui, a misure di rete concluse.
	if s.PC == nil {
		tr.set("procs", "error") // il motivo è già nell'errore della fase "pc"
	} else {
		step("procs", func() error {
			pctx, cancel := context.WithTimeout(ctx, procsTimeout)
			defer cancel()
			p, err := c.Platform.Procs(pctx, cpuByPID, loadStart)
			if p == nil {
				if err == nil {
					err = fmt.Errorf("processi non letti")
				}
				return err
			}
			s.PC.Procs = p
			return nil
		})
	}

	return chiudi(s, errs, start)
}

// chiudi mette in ordine gli errori e la durata.
func chiudi(s *scan.Scan, errs *errList, start time.Time) *scan.Scan {
	s.Errors = errs.list
	if s.Errors == nil {
		s.Errors = []scan.ProbeError{}
	}
	sort.SliceStable(s.Errors, func(i, j int) bool { return stepIndex(s.Errors[i].Probe) < stepIndex(s.Errors[j].Probe) })
	s.Agent.DurationMs = time.Since(start).Milliseconds()
	return s
}

func labelOf(id string) string {
	for _, s := range stepDefs {
		if s.ID == id {
			return s.Label
		}
	}
	return id
}

func stepIndex(label string) int {
	for i, s := range stepDefs {
		if s.Label == label {
			return i
		}
	}
	return len(stepDefs)
}

func anyOpen(ports []scan.PortCheck, which ...int) bool {
	for _, p := range ports {
		for _, w := range which {
			if p.Open && p.Port == w {
				return true
			}
		}
	}
	return false
}

// pickPrimary sceglie router, IP locale e DNS dalla prima scheda attiva con
// gateway IPv4 (Adapters le restituisce già in ordine di preferenza).
func pickPrimary(ads []scan.Adapter) (gw, localIP string, dns []string) {
	for _, a := range ads {
		if !a.Up || a.Kind == "loopback" || a.Kind == "mobile" {
			continue
		}
		for _, g := range a.Gateways {
			if ip := net.ParseIP(g); ip != nil && ip.To4() != nil {
				gw = g
				break
			}
		}
		if gw == "" {
			continue
		}
		for _, cidr := range a.IPv4 {
			if ip, _, err := net.ParseCIDR(cidr); err == nil && !strings.HasPrefix(cidr, "169.254.") {
				localIP = ip.String()
				break
			}
		}
		for _, d := range a.DNS {
			if ip := net.ParseIP(d); ip != nil && ip.To4() != nil && len(dns) < 3 {
				dns = append(dns, d)
			}
		}
		return
	}
	return "", "", nil
}
