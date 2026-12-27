// Package server espone l'interfaccia web e le API usate dall'interfaccia:
//
//	GET  /api/info      informazioni sull'agente
//	GET  /api/scan      ultima analisi (204 se non ancora eseguita)
//	POST /api/scan      avvia una nuova analisi (409 se già in corso, con
//	                    "busy": "scan", o se un'altra attività lo impedisce)
//	GET  /api/progress  avanzamento reale dell'analisi in corso
//	GET  /api/ping      una misura per il monitor (target=gateway|internet|operatore|nomi); 404 se il bersaglio non si conosce
//	POST /api/inventory avvia l'inventario della sottorete ({"authorized": true}; con
//	                    "subnet" un'altra sottorete privata, attraverso il router)
//	GET  /api/inventory avanzamento e ultimo inventario
//	POST /api/reach     verifiche di raggiungibilità ({"targets": [...]})
//	GET  /api/reach     ultime verifiche (204 se nessuna)
//	POST /api/bench     avvia un test ({"kind": "cpu"}, {"kind": "ram", "preset":
//	                    "quick", "confirm": true} per la RAM, oppure
//	                    {"kind": "disk", "drive": "C:", "confirm": true})
//	GET  /api/bench     avanzamento e ultimi risultati dei test di velocità
//	DELETE /api/bench   interrompe il test in corso
//	POST /api/defender  avvia un'operazione di Microsoft Defender
//	POST /api/defender/cartella  fa scegliere che cosa controllare
//	                    ({"action": "quick" | "full" | "update"})
//	GET  /api/defender  stato ed esito dell'ultima operazione
//	DELETE /api/defender interrompe la scansione in corso
//	GET  /api/cpu/clock frequenza effettiva dei core in questo istante (il
//	                    "Core Speed" di CPU-Z), dai contatori di Windows
//	GET  /api/tools     programmi della cassetta degli attrezzi installati,
//	                    inclusi nel pacchetto e scaricati, con il download in corso
//	POST /api/tools/fetch scarica dal sito ufficiale la versione portable
//	                    ({"tool": "cpu-z"}) e ne verifica la firma
//	DELETE /api/tools/fetch interrompe il download in corso (anche del kit)
//	POST /api/tools/kit prepara il kit per l'uso senza Internet: scarica e
//	                    verifica i programmi indicati nella cartella
//	                    strumenti-scaricati accanto a Polaris
//	                    ({"tools": ["cpu-z", "autoruns"]})
//	POST /api/tools/remove elimina una copia scaricata ({"tool": "cpu-z"})
//	POST /api/open      apre uno strumento di Windows, un programma incluso,
//	                    scaricato o installato, o il sito ufficiale
//	                    ({"tool": "cpu-z", "target": "site"})
//	GET  /api/crashes  rilegge file e impostazioni delle schermate blu (solo letture)
//	GET  /api/processes processi in esecuzione con firma digitale e connessioni
//	                    riassunte, come Process Explorer e TCPView (solo letture;
//	                    mai indirizzi remoti, righe di comando, SID o nomi utente)
//	POST /api/wifi/survey misura il Wi-Fi in un punto per la mappa per stanza
//	                    ({"room": "Soggiorno", "seconds": 15, "scan": true})
//	GET  /api/wifi/survey avanzamento ed esito della misura
//	DELETE /api/wifi/survey interrompe la misura
//	POST /api/speedtest avvia il test di velocità di Internet con M-Lab
//	                    ({"consent": true}); GET avanzamento ed esito,
//	                    DELETE interrompe (vedi speedtest.go)
//	POST /api/discover/l2|ad|snmp scoperta delle altre reti e delle VLAN:
//	                    ascolto degli annunci degli switch, sottoreti di
//	                    Active Directory, lettura SNMP in sola lettura;
//	                    GET avanzamento ed esito, DELETE interrompe
//	                    (vedi discover.go)
//	/api/trasferimento/… trasferimento dei dati: servono la chiave della pagina
//	                    e il suo cookie (vedi trasferimento.go)
//
// Ascolta solo su 127.0.0.1 e rifiuta richieste con Host diverso (difesa dal
// DNS rebinding) e POST provenienti da altre origini (difesa dal CSRF). Le
// richieste che generano traffico verso altri dispositivi (inventario e
// verifiche) devono inoltre avere un corpo JSON: un modulo HTML di un altro
// sito non può inviarlo senza un controllo preventivo che il server non accetta.
package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"mime"
	"net"
	"net/http"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"lanterna/internal/asset"
	"lanterna/internal/bench"
	"lanterna/internal/certs"
	"lanterna/internal/collect"
	"lanterna/internal/cpuclock"
	"lanterna/internal/defender"
	"lanterna/internal/diretta"
	"lanterna/internal/infra"
	"lanterna/internal/inventario"
	"lanterna/internal/l2disc"
	"lanterna/internal/netdisc"
	"lanterna/internal/probe"
	"lanterna/internal/scan"
	"lanterna/internal/sensors"
	"lanterna/internal/snmp"
	"lanterna/internal/space"
	"lanterna/internal/speedtest"
	"lanterna/internal/survey"
	"lanterna/internal/tools"
)

// I font dell'interfaccia (woff2), il favicon (ico) e le registrazioni della
// narrazione delle videoguide (ogg) hanno il tipo dichiarato qui, così non
// dipende dal sistema: il registro di Windows può non riportarli o riportarne
// un altro, e la dichiarazione fatta qui vince su quella del registro.
var staticTypes = map[string]string{
	".woff2": "font/woff2",
	".ico":   "image/x-icon",
	".ogg":   "audio/ogg",
}

func declareStaticTypes() {
	for ext, typ := range staticTypes {
		_ = mime.AddExtensionType(ext, typ)
	}
}

func init() { declareStaticTypes() }

type Server struct {
	Collector *collect.Collector
	Web       fs.FS // interfaccia; nil = solo API
	Version   string
	// Ping misura un singolo tempo di risposta (nil = nessuna risposta).
	// preferTCP è vero quando nell'ultima analisi quell'host ha risposto solo via TCP.
	Ping func(ctx context.Context, ip string, tcpPorts []int, preferTCP bool) *float64
	// CPUClock legge la frequenza effettiva dei core (nil: non disponibile).
	CPUClock func(ctx context.Context) (cpuclock.Sample, error)
	// Sensors legge il monitor dei sensori (nil: non disponibile).
	Sensors func(ctx context.Context) (sensors.Snapshot, error)

	// Infra abilita inventario e verifiche di raggiungibilità (nil = non disponibili).
	Infra    *infra.Prims
	InfraOpt infra.Options

	invMu      sync.Mutex
	invRunning bool
	invPhase   string
	invDone    int
	invTotal   int
	invErr     string
	invLast    *scan.Inventory
	invFinish  chan struct{}
	reachMu    sync.Mutex
	reachBusy  bool
	reachLast  *scan.ReachData

	// Certs controlla i certificati TLS dei servizi indicati (nil = non disponibile).
	Certs     func(ctx context.Context, targets []scan.CertTarget) (*scan.CertData, error)
	certsMu   sync.Mutex
	certsBusy bool
	certsLast *scan.CertData

	// Crashes rilegge i file delle schermate blu e le impostazioni dei dump
	// (nil = non disponibile). Solo letture: si serializzano per non
	// leggere gli stessi file due volte insieme.
	Crashes   func(ctx context.Context) (*scan.CrashData, error)
	crashesMu sync.Mutex
	// Processes rilegge i processi con file, firma e connessioni riassunte
	// (nil = non disponibile). Una lettura alla volta: la verifica delle
	// firme legge i file.
	Processes func(ctx context.Context) (*scan.ProcessesData, error)
	procsMu   sync.Mutex
	// Win11CPUs confronta il processore con l'elenco ufficiale dei
	// processori supportati da Windows 11, scaricato su richiesta (nil = non
	// disponibile); vedi win11.go.
	Win11CPUs func(ctx context.Context) *scan.Win11CPUCheck
	win11     win11Job
	// Scoperta delle altre reti e delle VLAN (nil = non disponibile):
	// ascolto passivo degli annunci degli switch, sottoreti di Active
	// Directory e lettura SNMP con le credenziali del tecnico.
	ListenL2  func(ctx context.Context, d time.Duration) l2disc.Discovery
	ADSubnets func(ctx context.Context) netdisc.ADSubnets
	SNMP      func(ctx context.Context, target string, cr snmp.Creds, progress func(step string)) (*snmp.Result, error)
	disc      discoverJobs

	// Inventario tecnico (vedi inventario.go): InventarioDir è la cartella
	// Inventario accanto a Polaris.exe, Asset legge i dati del PC con seriali
	// e nome utente (vuoti o nil = non disponibile). Motore dà il motore di
	// analisi, caricato una volta al primo uso (nil o errore: niente
	// riassunto, documento e mappa).
	InventarioDir string
	Asset         func(ctx context.Context) (*asset.Asset, error)
	Motore        func() (inventario.Motore, error)
	invTec        inventarioJob

	// Trasferimento dati (vedi trasferimento.go): nil = non c'è.
	Trasferimento *TrasferimentoDip
	trasf         trasfJob
	// CartellaDati è dove va lo storico quando il trasferimento non c'è ("" = niente storico).
	CartellaDati string
	// dopoAnalisi avvisa l'inventario tecnico, dove c'è. Un campo e non una chiamata: così il telefono non si porta dietro
	// l'inventario.
	dopoAnalisi func(analisi string)

	// Survey misura il Wi-Fi in un punto per la mappa per stanza (nil = non
	// disponibile). Non si sovrappone a un'analisi o a un inventario.
	Survey func(ctx context.Context, opt survey.Options) (*scan.SurveySample, error)
	survey surveyJob
	// Diretta apre la scheda Wi-Fi per la lettura in diretta (nil = non
	// disponibile; vedi diretta.go). Gli altri lavori la fermano quando partono.
	Diretta   func() (diretta.Radio, error)
	direttaMu sync.Mutex
	diretta   *diretta.Lavoro
	// SpeedTest esegue il test di velocità di Internet con M-Lab (nil = non
	// disponibile); SpeedLimit ne limita la frequenza (nil = predefinito).
	// Non parte durante un'analisi e viceversa.
	SpeedTest    func(ctx context.Context, progress func(speedtest.Progress)) (*scan.SpeedTest, error)
	SpeedLimit   *speedtest.Limiter
	speedMu      sync.Mutex
	speedRunning bool
	speedProg    *speedtest.Progress
	speedErr     string
	speedCancel  context.CancelFunc
	speedLast    *scan.SpeedTest
	speedFinish  chan struct{}

	// Test di velocità (nil = non disponibili). Non partono durante
	// un'analisi e viceversa: si falserebbero a vicenda.
	BenchCPU  func(ctx context.Context, report bench.Report) (*scan.CPUBench, error)
	BenchDisk func(ctx context.Context, drive string, report bench.Report) (*scan.DiskBench, error)
	// BenchRAM esegue il test della RAM con Windows acceso (preset: quick,
	// standard, long).
	BenchRAM func(ctx context.Context, preset string, report bench.Report) (*scan.RAMTest, error)
	// BenchDrive verifica subito che l'unità si possa provare (nil = nessun controllo).
	BenchDrive func(drive string) error

	benchMu      sync.Mutex
	benchRunning bool
	benchKind    string
	benchDrive   string
	benchProg    *bench.Progress
	benchErr     string
	benchCancel  context.CancelFunc
	benchCPU     *scan.CPUBench
	benchDisk    *scan.DiskBench
	benchRAM     *scan.RAMTest
	benchFinish  chan struct{}

	// Analisi dello spazio (nil = non disponibile): che cosa occupa
	// un'unità, su richiesta. Non si sovrappone ai test di velocità, che ne
	// sarebbero falsati.
	SpaceScan func(ctx context.Context, root string, opt space.Options) (*space.Result, error)
	// SpaceOpen apre una cartella (o la cartella di un file) in Esplora file.
	SpaceOpen func(path string, selectFile bool) error

	spaceMu      sync.Mutex
	spaceRunning bool
	spaceDrive   string
	spaceProg    *space.Progress
	spaceErr     string
	spaceCancel  context.CancelFunc
	spaceLast    *scan.SpaceReport
	spaceResults map[string]*space.Result
	spaceFinish  chan struct{}

	// Microsoft Defender (nil = non disponibile): scansioni e aggiornamento
	// delle firme su richiesta. Non si sovrappongono ai test di velocità.
	DefenderRun func(ctx context.Context, action, path string, pronto func(*defender.Prep)) (*defender.Result, error)
	// DefenderReady verifica subito che Defender sia presente (nil = nessun controllo).
	DefenderReady func() error
	// ScegliCartella apre la finestra di Windows per scegliere una cartella o
	// un'unità ("" se si annulla; nil = non disponibile).
	ScegliCartella func() (string, error)

	// Cassetta degli attrezzi (nil = non disponibile): programmi installati,
	// programmi inclusi nel pacchetto e apertura per identificativo, solo dalla
	// lista bianca.
	Tools    func() map[string]tools.Installed
	Bundled  func() map[string]tools.Included
	OpenTool func(id, target string) error
	// OpenRouter apre nel browser il pannello del router (nil = non
	// disponibile): riceve solo il gateway dell'ultima analisi.
	OpenRouter func(gateway string, https bool) error

	// Versioni portable (nil = non disponibili): copie scaricate, download dal
	// sito ufficiale su richiesta, uno alla volta, ed eliminazione.
	Portable   func() map[string]tools.Downloaded
	FetchTool  func(ctx context.Context, id string, progress func(done, total int64)) (tools.Downloaded, error)
	RemoveTool func(id string) error
	// FetchKit scarica nel kit accanto a Polaris; KitCheck controlla prima
	// che la cartella si possa scrivere.
	FetchKit func(ctx context.Context, id string, progress func(done, total int64)) (tools.Downloaded, error)
	KitCheck func() error

	fetchMu      sync.Mutex
	fetchRunning bool
	fetchTool    string
	fetchDone    int64
	fetchTotal   int64
	fetchErr     string
	fetchCancel  context.CancelFunc
	fetchKit     bool
	fetchQueue   []string
	fetchReady   []string
	fetchFailed  map[string]string

	defMu      sync.Mutex
	defRunning bool
	defAction  string
	defPath    string // che cosa guarda il controllo virus
	defStarted string
	defPrep    *defender.Prep // con che cosa guarda; nil finché si prepara
	defErr     string
	defResult  *defender.Result
	defCancel  context.CancelFunc
	defFinish  chan struct{}
	defInfetti map[string]bool // file con una minaccia per l'ultimo controllo virus che li ha guardati

	mu      sync.Mutex
	last    []byte
	gateway string
	gwHTTPS bool              // il pannello del router risponde in https
	methods map[string]string // ip -> "icmp" | "tcp" nell'ultima analisi
	// Il primo nodo dell'operatore e il DNS in uso nell'ultima analisi, per il monitor.
	operatore, nomi string
	running         bool
	steps           []collect.Step
	runErr          string
	scanDone        chan struct{}
}

type progress struct {
	Running bool           `json:"running"`
	Steps   []collect.Step `json:"steps"`
	Error   string         `json:"error,omitempty"`
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

var (
	errScanRunning  = errors.New("analisi già in corso")
	errBenchRunning = errors.New("test della CPU o del disco in corso: attendi che finisca o interrompilo")
)

// bersagli ricorda dall'ultima analisi chi misura il monitor, e come. Si chiama con s.mu preso.
func (s *Server) bersagli(r *scan.Scan) {
	s.methods, s.gateway, s.gwHTTPS, s.operatore, s.nomi = map[string]string{}, "", false, "", ""
	if g := r.Gateway; g != nil {
		s.gateway, s.gwHTTPS = g.IP, g.Web != nil && g.Web.HTTPS
		if p := g.Ping; p != nil && p.Received > 0 {
			s.methods[p.Target] = p.Method
		}
	}
	if r.Internet != nil {
		for _, t := range r.Internet.Targets {
			if t.Received > 0 {
				s.methods[t.Target] = t.Method
			}
		}
		s.operatore = primoNodo(r.Internet.Traceroute, r.Internet.TraceTarget)
	}
	if r.DNS != nil {
		// Windows usa il primo DNS che risponde.
		for _, d := range r.DNS.System {
			if d.OK {
				s.nomi = d.Server
				break
			}
		}
	}
}

// primoNodo è il primo salto fuori dalla rete locale: il nodo dell'operatore. "" se il percorso non lo mostra.
func primoNodo(salti []scan.Hop, meta string) string {
	for _, h := range salti {
		if ip := net.ParseIP(h.IP); ip != nil && ip.IsGlobalUnicast() && !ip.IsPrivate() && h.IP != meta {
			return h.IP
		}
	}
	return ""
}

// Start avvia un'analisi in background; false se ce n'è già una in corso o
// se un test di velocità sta girando.
func (s *Server) Start() bool { return s.startScan() == nil }

func (s *Server) startScan() error {
	s.mu.Lock()
	if s.running {
		s.mu.Unlock()
		return errScanRunning
	}
	s.benchMu.Lock()
	busy := s.benchRunning
	s.benchMu.Unlock()
	if busy {
		s.mu.Unlock()
		return errBenchRunning
	}
	if s.surveyBusy() {
		s.mu.Unlock()
		return errSurveyRunning
	}
	if s.speedBusy() {
		s.mu.Unlock()
		return errSpeedRunning
	}
	s.running, s.runErr, s.steps = true, "", nil
	s.scanDone = make(chan struct{})
	done := s.scanDone
	s.fermaDiretta("è partita un'analisi")
	s.mu.Unlock()
	go func() {
		defer close(done)
		var result *scan.Scan
		func() {
			defer func() {
				if r := recover(); r != nil {
					s.mu.Lock()
					s.runErr = "errore interno durante l'analisi"
					s.mu.Unlock()
				}
			}()
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
			defer cancel()
			s.lasciaLaScheda(ctx)
			result = s.Collector.Run(ctx, func(st []collect.Step) {
				s.mu.Lock()
				s.steps = st
				s.mu.Unlock()
			})
		}()
		s.mu.Lock()
		defer s.mu.Unlock()
		s.running = false
		if result != nil {
			s.last, _ = json.Marshal(result)
			if s.dopoAnalisi != nil {
				s.dopoAnalisi(result.Agent.StartedAt) // la lettura dei dati del PC parte in sottofondo
			}
			s.bersagli(result)
		}
	}()
	return nil
}

// Wait attende la fine dell'analisi in corso (usato dai test).
func (s *Server) Wait() {
	s.mu.Lock()
	ch := s.scanDone
	s.mu.Unlock()
	if ch != nil {
		<-ch
	}
}

type inventoryState struct {
	Running bool            `json:"running"`
	Phase   string          `json:"phase,omitempty"`
	Done    int             `json:"done"`
	Total   int             `json:"total"`
	Error   string          `json:"error,omitempty"`
	Result  *scan.Inventory `json:"result,omitempty"`
}

// readJSON accetta solo corpi JSON piccoli.
func readJSON(w http.ResponseWriter, r *http.Request, v any) (int, error) {
	if ct := r.Header.Get("Content-Type"); !strings.HasPrefix(strings.ToLower(ct), "application/json") {
		return http.StatusUnsupportedMediaType, errors.New("serve un corpo JSON (Content-Type: application/json)")
	}
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		return http.StatusBadRequest, errors.New("JSON non valido")
	}
	return 0, nil
}

// network individua la scheda principale: la prima attiva con un gateway
// IPv4 (le schede arrivano già ordinate come le sceglie Windows).
func (s *Server) network() (infra.InventoryRequest, error) {
	ads, err := s.Collector.Platform.Adapters()
	if err != nil {
		return infra.InventoryRequest{}, err
	}
	for _, a := range ads {
		if !a.Up || a.Kind == "loopback" || a.Kind == "mobile" {
			continue
		}
		gw := ""
		for _, g := range a.Gateways {
			if net.ParseIP(g).To4() != nil {
				gw = g
				break
			}
		}
		for _, c := range a.IPv4 {
			if ip, _, err := net.ParseCIDR(c); err == nil && !ip.IsLinkLocalUnicast() && gw != "" {
				return infra.InventoryRequest{CIDR: c, Adapter: a.Name, Gateway: gw, SelfMAC: a.MAC}, nil
			}
		}
	}
	return infra.InventoryRequest{}, errors.New("nessuna scheda di rete collegata con un indirizzo IPv4 e un gateway")
}

// remoteRequest prepara l'inventario di un'altra sottorete privata: la rete
// in notazione CIDR (prefisso da /22 a /30), diversa da quella del PC.
func remoteRequest(local infra.InventoryRequest, subnet string) (infra.InventoryRequest, error) {
	ip, n, err := net.ParseCIDR(strings.TrimSpace(subnet))
	if err != nil || ip.To4() == nil {
		return infra.InventoryRequest{}, fmt.Errorf("sottorete non valida: %q (serve una rete IPv4 come 10.20.50.0/24)", subnet)
	}
	if !infra.Private(ip) {
		return infra.InventoryRequest{}, fmt.Errorf("%s non è una rete privata: l'inventario si esegue solo nelle reti locali", n)
	}
	if ones, _ := n.Mask.Size(); ones < infra.MaxPrefix || ones > 30 {
		return infra.InventoryRequest{}, fmt.Errorf("la sottorete %s è troppo grande o troppo piccola: si esaminano reti da /%d a /30", n, infra.MaxPrefix)
	}
	if lip, ln, err := net.ParseCIDR(local.CIDR); err == nil && (ln.Contains(ip) || n.Contains(lip)) {
		return local, nil // è la rete del PC
	}
	return infra.InventoryRequest{CIDR: n.String(), Adapter: local.Adapter, Remote: true}, nil
}

// WaitInventory attende la fine dell'inventario in corso (usato dai test).
func (s *Server) WaitInventory() {
	s.invMu.Lock()
	ch := s.invFinish
	s.invMu.Unlock()
	if ch != nil {
		<-ch
	}
}

func (s *Server) startInventory(req infra.InventoryRequest) bool {
	s.invMu.Lock()
	if s.invRunning {
		s.invMu.Unlock()
		return false
	}
	s.invRunning, s.invErr, s.invPhase, s.invDone, s.invTotal = true, "", "ping", 0, 0
	s.invFinish = make(chan struct{})
	finish := s.invFinish
	s.fermaDiretta("è partito l'inventario della rete")
	s.invMu.Unlock()
	go func() {
		defer close(finish)
		var inv *scan.Inventory
		var err error
		func() {
			defer func() {
				if r := recover(); r != nil {
					err = errors.New("errore interno durante l'inventario")
				}
			}()
			ctx, cancel := context.WithTimeout(context.Background(), 4*time.Minute)
			defer cancel()
			inv, err = infra.Inventory(ctx, req, *s.Infra, s.InfraOpt, func(phase string, done, total int) {
				s.invMu.Lock()
				s.invPhase, s.invDone, s.invTotal = phase, done, total
				s.invMu.Unlock()
			})
		}()
		s.invMu.Lock()
		defer s.invMu.Unlock()
		s.invRunning = false
		if err != nil {
			s.invErr = err.Error()
		} else {
			s.invLast = inv
		}
	}()
	return true
}

type benchState struct {
	Running  bool            `json:"running"`
	Kind     string          `json:"kind,omitempty"`
	Drive    string          `json:"drive,omitempty"`
	Progress *bench.Progress `json:"progress,omitempty"`
	Error    string          `json:"error,omitempty"`
	CPU      *scan.CPUBench  `json:"cpu,omitempty"`
	Disk     *scan.DiskBench `json:"disk,omitempty"`
	RAM      *scan.RAMTest   `json:"ram,omitempty"`
}

// startBench avvia un test in background. L'ordine dei lock (prima mu, poi
// benchMu) è lo stesso di startScan.
func (s *Server) startBench(kind, drive string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.running {
		return errors.New("analisi in corso: il test di velocità ne falserebbe le misure")
	}
	s.benchMu.Lock()
	defer s.benchMu.Unlock()
	if s.benchRunning {
		return errors.New("test di velocità già in corso")
	}
	s.defMu.Lock()
	defBusy := s.defRunning
	s.defMu.Unlock()
	if defBusy {
		return errors.New("operazione di Microsoft Defender in corso: il test di velocità ne sarebbe falsato")
	}
	s.spaceMu.Lock()
	spaceBusy := s.spaceRunning
	s.spaceMu.Unlock()
	if spaceBusy {
		return errors.New("analisi dello spazio in corso: il test di velocità ne sarebbe falsato")
	}
	if s.surveyBusy() {
		return errors.New("misura del Wi-Fi in corso: il test della CPU o del disco ne falserebbe i valori. Riprova quando la misura è finita")
	}
	// Ordine dei lock: mu, benchMu, speedMu (come in startSpeed).
	if s.speedBusy() {
		return errors.New("test di velocità di Internet in corso: il test della CPU o del disco ne sarebbe falsato, attendi che finisca")
	}
	timeout := 2 * time.Minute
	if kind == "disk" {
		timeout = 3 * time.Minute
	}
	if kind == "ram" {
		// La durata scelta più due minuti per riservare e liberare la memoria.
		timeout = bench.RAMPresets[drive] + 2*time.Minute
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	s.benchRunning, s.benchKind, s.benchDrive, s.benchErr, s.benchProg, s.benchCancel = true, kind, drive, "", nil, cancel
	s.benchFinish = make(chan struct{})
	finish := s.benchFinish
	s.fermaDiretta("è partito un test del PC")
	go func() {
		defer close(finish)
		defer cancel()
		report := func(p bench.Progress) {
			s.benchMu.Lock()
			s.benchProg = &p
			s.benchMu.Unlock()
		}
		var cpu *scan.CPUBench
		var disk *scan.DiskBench
		var ram *scan.RAMTest
		var err error
		func() {
			defer func() {
				if r := recover(); r != nil {
					err = errors.New("errore interno durante il test")
				}
			}()
			switch kind {
			case "cpu":
				cpu, err = s.BenchCPU(ctx, report)
			case "ram":
				ram, err = s.BenchRAM(ctx, drive, report)
			default:
				disk, err = s.BenchDisk(ctx, drive, report)
			}
		}()
		s.benchMu.Lock()
		defer s.benchMu.Unlock()
		s.benchRunning, s.benchCancel = false, nil
		// Il test della RAM interrotto restituisce comunque l'esito della parte provata.
		if ram != nil {
			s.benchRAM = ram
		}
		switch {
		case ram != nil && err == nil:
		case errors.Is(err, context.Canceled):
			s.benchErr = "test interrotto"
		case errors.Is(err, context.DeadlineExceeded):
			s.benchErr = "test interrotto: tempo massimo superato"
		case err != nil:
			s.benchErr = err.Error()
		case cpu != nil:
			s.benchCPU = cpu
		case disk != nil:
			s.benchDisk = disk
		}
	}()
	return nil
}

type spaceState struct {
	Running  bool              `json:"running"`
	Drive    string            `json:"drive,omitempty"`
	Progress *space.Progress   `json:"progress,omitempty"`
	Error    string            `json:"error,omitempty"`
	Result   *scan.SpaceReport `json:"result,omitempty"`
}

// startSpace avvia l'analisi dello spazio di un'unità in background. Ordine
// dei lock: benchMu prima di spaceMu, come in startBench.
func (s *Server) startSpace(drive string) error {
	s.benchMu.Lock()
	defer s.benchMu.Unlock()
	if s.benchRunning {
		return errors.New("test della CPU o del disco in corso: l'analisi dello spazio ne falserebbe le misure")
	}
	s.spaceMu.Lock()
	defer s.spaceMu.Unlock()
	if s.spaceRunning {
		return errors.New("analisi dello spazio già in corso")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
	// Il risultato precedente resta nell'interfaccia: qui si toglie, così a
	// fine analisi c'è solo quello nuovo (o nessuno, se è fallita).
	s.spaceRunning, s.spaceDrive, s.spaceErr, s.spaceProg, s.spaceCancel, s.spaceLast = true, drive, "", nil, cancel, nil
	s.spaceFinish = make(chan struct{})
	finish := s.spaceFinish
	go func() {
		defer close(finish)
		defer cancel()
		opt := space.Options{Progress: func(p space.Progress) {
			s.spaceMu.Lock()
			s.spaceProg = &p
			s.spaceMu.Unlock()
		}}
		var res *space.Result
		var err error
		func() {
			defer func() {
				if r := recover(); r != nil {
					err = errors.New("errore interno durante l'analisi dello spazio")
				}
			}()
			res, err = s.SpaceScan(ctx, drive+`\`, opt)
		}()
		s.spaceMu.Lock()
		defer s.spaceMu.Unlock()
		s.spaceRunning, s.spaceCancel = false, nil
		switch {
		case errors.Is(err, context.Canceled):
			s.spaceErr = "analisi interrotta: i valori sono parziali"
		case errors.Is(err, context.DeadlineExceeded):
			s.spaceErr = "analisi interrotta dopo 30 minuti: i valori sono parziali"
		case err != nil:
			s.spaceErr = err.Error()
		}
		// Anche un'analisi interrotta mostra ciò che ha letto (Partial).
		if res != nil {
			if s.spaceResults == nil {
				s.spaceResults = map[string]*space.Result{}
			}
			s.spaceResults[drive] = res
			s.spaceLast = &res.Report
		}
	}()
	return nil
}

// WaitSpace attende la fine dell'analisi dello spazio in corso (per i test).
func (s *Server) WaitSpace() {
	s.spaceMu.Lock()
	ch := s.spaceFinish
	s.spaceMu.Unlock()
	if ch != nil {
		<-ch
	}
}

type defenderState struct {
	Running   bool             `json:"running"`
	Action    string           `json:"action,omitempty"`
	Path      string           `json:"path,omitempty"` // solo per il controllo virus
	StartedAt string           `json:"startedAt,omitempty"`
	Prep      *defender.Prep   `json:"prep,omitempty"` // manca finché il controllo virus prepara Defender
	Error     string           `json:"error,omitempty"`
	Result    *defender.Result `json:"result,omitempty"`
}

// startDefender avvia un'operazione di Defender in background. Ordine dei
// lock: benchMu prima di defMu, come in startBench.
func (s *Server) startDefender(action, path string) error {
	s.benchMu.Lock()
	defer s.benchMu.Unlock()
	if s.benchRunning {
		return errors.New("test della CPU o del disco in corso: la scansione ne falserebbe le misure")
	}
	s.defMu.Lock()
	defer s.defMu.Unlock()
	if s.defRunning {
		return errors.New("operazione di Microsoft Defender già in corso")
	}
	ctx, cancel := context.WithTimeout(context.Background(), defender.Timeouts[action])
	s.defRunning, s.defAction, s.defPath, s.defStarted, s.defErr, s.defCancel = true, action, path, time.Now().UTC().Format(time.RFC3339), "", cancel
	s.defPrep, s.defFinish = nil, make(chan struct{})
	finish := s.defFinish
	go func() {
		defer close(finish)
		defer cancel()
		var res *defender.Result
		var err error
		func() {
			defer func() {
				if r := recover(); r != nil {
					err = errors.New("errore interno durante l'operazione")
				}
			}()
			res, err = s.DefenderRun(ctx, action, path, func(p *defender.Prep) {
				s.defMu.Lock()
				defer s.defMu.Unlock()
				s.defPrep, s.defStarted = p, time.Now().UTC().Format(time.RFC3339)
			})
		}()
		s.defMu.Lock()
		defer s.defMu.Unlock()
		s.defRunning, s.defCancel = false, nil
		switch {
		case errors.Is(err, context.Canceled):
			s.defErr = "operazione interrotta"
		case errors.Is(err, context.DeadlineExceeded):
			s.defErr = "operazione interrotta: tempo massimo superato"
		case err != nil:
			s.defErr = err.Error()
		default:
			s.defResult = res
			if action == defender.Custom {
				s.ricordaInfetti(res)
			}
		}
	}()
	return nil
}

// ricordaInfetti tiene i file trovati da un controllo virus finito: per quello che ha guardato vale lui, non i controlli
// di prima. Si chiama con defMu preso.
func (s *Server) ricordaInfetti(r *defender.Result) {
	if s.defInfetti == nil {
		s.defInfetti = map[string]bool{}
	}
	for f := range s.defInfetti {
		if staIn(r.Path, f) {
			delete(s.defInfetti, f)
		}
	}
	for _, x := range r.Found {
		for _, f := range x.Files {
			s.defInfetti[f] = true
		}
	}
}

// infetti sono i file di dir in cui un controllo virus ha trovato una minaccia da quando Polaris è aperto.
func (s *Server) infetti(dir string) []string {
	s.defMu.Lock()
	defer s.defMu.Unlock()
	var ff []string
	for f := range s.defInfetti {
		if staIn(dir, f) {
			ff = append(ff, f)
		}
	}
	return ff
}

// controllaVirus dice se un controllo virus è in corso.
func (s *Server) controllaVirus() bool {
	s.defMu.Lock()
	defer s.defMu.Unlock()
	return s.defRunning && s.defAction == defender.Custom
}

// staIn dice se file sta nella cartella dir, senza badare alle maiuscole, come Windows.
func staIn(dir, file string) bool {
	dir = strings.TrimRight(dir, `\`) + `\`
	return len(file) > len(dir) && strings.EqualFold(file[:len(dir)], dir)
}

// fermaControllo interrompe il controllo virus in corso, se c'è, e ne aspetta la fine al massimo attesa: senza, Defender
// terrebbe occupata la penna anche dopo la chiusura di Polaris.
func (s *Server) fermaControllo(attesa time.Duration) {
	s.defMu.Lock()
	cancel, finish := s.defCancel, s.defFinish
	if s.defAction != defender.Custom {
		cancel = nil
	}
	s.defMu.Unlock()
	if cancel == nil {
		return
	}
	cancel()
	select {
	case <-finish:
	case <-time.After(attesa):
	}
}

// WaitDefender attende la fine dell'operazione in corso (usato dai test).
func (s *Server) WaitDefender() {
	s.defMu.Lock()
	ch := s.defFinish
	s.defMu.Unlock()
	if ch != nil {
		<-ch
	}
}

// WaitBench attende la fine del test in corso (usato dai test).
func (s *Server) WaitBench() {
	s.benchMu.Lock()
	ch := s.benchFinish
	s.benchMu.Unlock()
	if ch != nil {
		<-ch
	}
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	s.comuni(mux)
	s.inventarioRoutes(mux)
	s.trasferimentoRoutes(mux)
	return guard(mux)
}

// HandlerTelefono è Handler per il telefono: niente inventario tecnico e niente trasferimento, e ogni API vuole il cookie
// della pagina, perché su Android la porta la vedono tutte le app.
func (s *Server) HandlerTelefono() http.Handler {
	mux := http.NewServeMux()
	s.comuni(mux)
	return guard(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, rotta := mux.Handler(r)
		nota := strings.Contains(rotta, "/api/")
		if nota || strings.HasPrefix(r.URL.Path, "/api/") {
			if !s.trasf.dentro(r) {
				writeJSON(w, http.StatusForbidden, map[string]string{"error": "La pagina non ha la chiave di Polaris: chiudi l'app e riaprila."})
				return
			}
			if !nota {
				writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "Questa funzione sul telefono non c'è."})
				return
			}
			if err := s.fuoriRete(rotta); err != nil {
				writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
				return
			}
		}
		mux.ServeHTTP(w, r)
	}))
}

// daRete sono le API che misurano la rete senza controllare prima, come fanno analisi e inventario, se è quella giusta.
var daRete = []string{"GET /api/ping", "POST /api/speedtest", "POST /api/reach", "POST /api/certs", "POST /api/discover/snmp"}

// fuoriRete dice perché adesso non si può misurare: un «non risponde» sembrerebbe un guasto della rete. Se però il telefono c'era ed è
// caduto, per il monitor è proprio una risposta persa.
func (s *Server) fuoriRete(rotta string) error {
	if !slices.Contains(daRete, rotta) {
		return nil
	}
	_, err := s.Collector.Platform.Adapters()
	if rotta == "GET /api/ping" && errors.Is(err, collect.ErrScollegato) {
		s.mu.Lock()
		defer s.mu.Unlock()
		if s.gateway != "" {
			return nil
		}
	}
	return err
}

// comuni sono le pagine e le API uguali su PC e telefono; quelle senza la loro funzione rispondono 501.
func (s *Server) comuni(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/info", func(w http.ResponseWriter, r *http.Request) {
		sistema, host := s.Collector.Agente()
		writeJSON(w, 200, map[string]string{"name": "STARNET Polaris", "version": s.Version, "platform": sistema, "host": host})
	})
	mux.HandleFunc("GET /api/scan", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		last := s.last
		s.mu.Unlock()
		if last == nil {
			w.WriteHeader(http.StatusNoContent) // nessuna analisi ancora: non è un errore
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = w.Write(last)
	})
	mux.HandleFunc("POST /api/scan", func(w http.ResponseWriter, r *http.Request) {
		if err := s.startScan(); err != nil {
			// busy "scan" solo se l'analisi è già in corso: l'interfaccia ne segue
			// l'avanzamento. Per le altre attività mostra il messaggio.
			body := map[string]string{"error": err.Error()}
			if errors.Is(err, errScanRunning) {
				body["busy"] = "scan"
			}
			writeJSON(w, http.StatusConflict, body)
			return
		}
		writeJSON(w, 202, map[string]bool{"started": true})
	})
	mux.HandleFunc("GET /api/progress", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		p := progress{Running: s.running, Steps: s.steps, Error: s.runErr}
		s.mu.Unlock()
		if p.Steps == nil {
			p.Steps = []collect.Step{}
		}
		writeJSON(w, 200, p)
	})
	mux.HandleFunc("GET /api/ping", func(w http.ResponseWriter, r *http.Request) {
		target := r.URL.Query().Get("target")
		var ip string
		var ports []int
		s.mu.Lock()
		switch target {
		case "gateway":
			ip, ports = s.gateway, []int{80, 443, 53}
		case "internet":
			ip, ports = collect.InternetTargets[0].IP, []int{443, 53}
		case "operatore":
			ip = s.operatore
		case "nomi":
			ip = s.nomi
		default:
			s.mu.Unlock()
			writeJSON(w, 400, map[string]string{"error": "target deve essere gateway, internet, operatore o nomi"})
			return
		}
		tcp := s.methods[ip] == "tcp"
		s.mu.Unlock()
		if ip == "" {
			writeJSON(w, 404, map[string]string{"error": "l'ultima analisi non dice chi misurare"})
			return
		}
		var v *float64
		if target == "nomi" {
			// Come per i ping, dopo un secondo la risposta è persa.
			ctx, cancel := context.WithTimeout(r.Context(), time.Second)
			if d := s.Collector.Net.MeasureDNS(ctx, ip, "", probe.DNSNames[:1]); d.OK {
				v = d.TimeMs
			}
			cancel()
		} else if s.Ping != nil {
			ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
			v = s.Ping(ctx, ip, ports, tcp)
			cancel()
		}
		writeJSON(w, 200, map[string]any{"target": target, "ip": ip, "ms": v})
	})
	mux.HandleFunc("GET /api/cpu/clock", func(w http.ResponseWriter, r *http.Request) {
		if s.CPUClock == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": cpuclock.ErrUnavailable.Error()})
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		smp, err := s.CPUClock(ctx)
		if err != nil {
			code := http.StatusServiceUnavailable
			if errors.Is(err, cpuclock.ErrUnavailable) {
				code = http.StatusNotImplemented
			}
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, smp)
	})
	mux.HandleFunc("GET /api/sensors", func(w http.ResponseWriter, r *http.Request) {
		if s.Sensors == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": sensors.ErrUnavailable.Error()})
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		snap, err := s.Sensors(ctx)
		if err != nil {
			code := http.StatusServiceUnavailable
			if errors.Is(err, sensors.ErrUnavailable) {
				code = http.StatusNotImplemented
			}
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, snap)
	})
	mux.HandleFunc("POST /api/inventory", func(w http.ResponseWriter, r *http.Request) {
		if s.Infra == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "inventario non disponibile"})
			return
		}
		var body struct {
			Authorized bool `json:"authorized"`
			// Subnet: un'altra sottorete privata da esaminare attraverso il
			// router (per esempio una VLAN scoperta); vuota = la rete del PC.
			Subnet string `json:"subnet"`
		}
		if code, err := readJSON(w, r, &body); err != nil {
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		if !body.Authorized {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "serve la conferma esplicita di essere autorizzati ad analizzare questa rete"})
			return
		}
		req, err := s.network()
		if err == nil && body.Subnet != "" {
			req, err = remoteRequest(req, body.Subnet)
		}
		if err == nil {
			_, _, _, err = infra.Plan(req.CIDR)
		}
		if err != nil {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
			return
		}
		if s.surveyBusy() {
			writeJSON(w, http.StatusConflict, map[string]string{"error": errSurveyRunning.Error()})
			return
		}
		if !s.startInventory(req) {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "inventario già in corso"})
			return
		}
		writeJSON(w, http.StatusAccepted, map[string]any{"started": true, "network": req.CIDR, "adapter": req.Adapter})
	})
	mux.HandleFunc("GET /api/inventory", func(w http.ResponseWriter, r *http.Request) {
		s.invMu.Lock()
		st := inventoryState{Running: s.invRunning, Phase: s.invPhase, Done: s.invDone, Total: s.invTotal, Error: s.invErr, Result: s.invLast}
		s.invMu.Unlock()
		writeJSON(w, 200, st)
	})
	mux.HandleFunc("POST /api/reach", func(w http.ResponseWriter, r *http.Request) {
		if s.Infra == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "verifiche non disponibili"})
			return
		}
		var body struct {
			Targets []scan.ReachTarget `json:"targets"`
		}
		if code, err := readJSON(w, r, &body); err != nil {
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		if err := infra.Validate(body.Targets); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		s.reachMu.Lock()
		if s.reachBusy {
			s.reachMu.Unlock()
			writeJSON(w, http.StatusConflict, map[string]string{"error": "verifiche già in corso"})
			return
		}
		s.reachBusy = true
		s.reachMu.Unlock()
		defer func() {
			s.reachMu.Lock()
			s.reachBusy = false
			s.reachMu.Unlock()
		}()
		from := ""
		if req, err := s.network(); err == nil {
			from = strings.SplitN(req.CIDR, "/", 2)[0]
		}
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Minute)
		defer cancel()
		res, err := infra.Reach(ctx, body.Targets, from, *s.Infra, s.InfraOpt)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		s.reachMu.Lock()
		s.reachLast = res
		s.reachMu.Unlock()
		writeJSON(w, 200, res)
	})
	mux.HandleFunc("POST /api/bench", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Kind    string `json:"kind"`
			Drive   string `json:"drive"`
			Preset  string `json:"preset"`
			Confirm bool   `json:"confirm"`
		}
		if code, err := readJSON(w, r, &body); err != nil {
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		drive := ""
		switch body.Kind {
		case "cpu":
			if s.BenchCPU == nil {
				writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "test del processore non disponibile"})
				return
			}
		case "disk":
			if s.BenchDisk == nil {
				writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "test dei dischi non disponibile"})
				return
			}
			if !body.Confirm {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "serve la conferma: il test scrive sull'unità un file temporaneo, cancellato alla fine"})
				return
			}
			d, err := bench.NormalizeDrive(body.Drive)
			if err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
				return
			}
			if s.BenchDrive != nil {
				if err := s.BenchDrive(d); err != nil {
					writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
					return
				}
			}
			drive = d
		case "ram":
			if s.BenchRAM == nil {
				writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "test della RAM non disponibile"})
				return
			}
			if !body.Confirm {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "serve la conferma: il test occupa la memoria libera e tutti i processori, il computer sarà lento"})
				return
			}
			if _, ok := bench.RAMPresets[body.Preset]; !ok {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "durata del test della RAM non valida (quick, standard o long)"})
				return
			}
			drive = body.Preset // per il test della RAM il campo porta la durata scelta
		default:
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "kind deve essere cpu, disk o ram"})
			return
		}
		if err := s.startBench(body.Kind, drive); err != nil {
			writeJSON(w, http.StatusConflict, map[string]string{"error": err.Error()})
			return
		}
		if body.Kind == "ram" {
			writeJSON(w, http.StatusAccepted, map[string]any{"started": true, "kind": body.Kind, "preset": body.Preset})
			return
		}
		writeJSON(w, http.StatusAccepted, map[string]any{"started": true, "kind": body.Kind, "drive": drive})
	})
	mux.HandleFunc("GET /api/bench", func(w http.ResponseWriter, r *http.Request) {
		s.benchMu.Lock()
		st := benchState{Running: s.benchRunning, Kind: s.benchKind, Drive: s.benchDrive, Progress: s.benchProg, Error: s.benchErr, CPU: s.benchCPU, Disk: s.benchDisk, RAM: s.benchRAM}
		if st.Kind == "ram" {
			st.Drive = "" // il campo porta la durata scelta, non un'unità
		}
		s.benchMu.Unlock()
		writeJSON(w, 200, st)
	})
	mux.HandleFunc("DELETE /api/bench", func(w http.ResponseWriter, r *http.Request) {
		s.benchMu.Lock()
		cancel := s.benchCancel
		s.benchMu.Unlock()
		if cancel != nil {
			cancel()
		}
		writeJSON(w, 200, map[string]bool{"stopping": cancel != nil})
	})
	mux.HandleFunc("POST /api/space", func(w http.ResponseWriter, r *http.Request) {
		if s.SpaceScan == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": space.ErrUnavailable.Error()})
			return
		}
		var body struct {
			Drive string `json:"drive"`
		}
		if code, err := readJSON(w, r, &body); err != nil {
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		drive := strings.ToUpper(strings.TrimSpace(body.Drive))
		if len(drive) != 2 || drive[1] != ':' || drive[0] < 'A' || drive[0] > 'Z' {
			writeJSON(w, 400, map[string]string{"error": "indicare un'unità, per esempio C:"})
			return
		}
		if err := s.startSpace(drive); err != nil {
			writeJSON(w, http.StatusConflict, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusAccepted, map[string]any{"started": true, "drive": drive})
	})
	mux.HandleFunc("GET /api/space", func(w http.ResponseWriter, r *http.Request) {
		s.spaceMu.Lock()
		st := spaceState{Running: s.spaceRunning, Drive: s.spaceDrive, Progress: s.spaceProg, Error: s.spaceErr, Result: s.spaceLast}
		s.spaceMu.Unlock()
		writeJSON(w, 200, st)
	})
	mux.HandleFunc("DELETE /api/space", func(w http.ResponseWriter, r *http.Request) {
		s.spaceMu.Lock()
		cancel := s.spaceCancel
		s.spaceMu.Unlock()
		if cancel != nil {
			cancel()
		}
		writeJSON(w, 200, map[string]bool{"stopping": cancel != nil})
	})
	mux.HandleFunc("POST /api/space/open", func(w http.ResponseWriter, r *http.Request) {
		if s.SpaceOpen == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": space.ErrUnavailable.Error()})
			return
		}
		var body struct {
			Drive string `json:"drive"`
			ID    int    `json:"id"`
			File  bool   `json:"file"`
			// StartedAt dell'analisi mostrata: i numeri valgono solo per quella.
			StartedAt string `json:"startedAt"`
		}
		if code, err := readJSON(w, r, &body); err != nil {
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		// Si aprono solo cartelle e file dell'ultima analisi, per numero: il
		// percorso vero resta nell'agente.
		s.spaceMu.Lock()
		res := s.spaceResults[strings.ToUpper(body.Drive)]
		var path string
		var found bool
		if res != nil && (body.StartedAt == "" || body.StartedAt == res.Report.StartedAt) {
			if body.File {
				path, found = res.FilePaths[body.ID]
			} else {
				path, found = res.NodePaths[body.ID]
			}
		}
		s.spaceMu.Unlock()
		if !found {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "elemento non trovato: rifare l'analisi"})
			return
		}
		if err := s.SpaceOpen(path, body.File); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Esplora file non si è aperto"})
			return
		}
		writeJSON(w, 200, map[string]bool{"opened": true})
	})
	mux.HandleFunc("POST /api/defender", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Action string `json:"action"`
			Path   string `json:"path"` // solo per "custom", il controllo virus
		}
		if code, err := readJSON(w, r, &body); err != nil {
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		if _, err := defender.Args(body.Action, body.Path); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		if body.Action == defender.Custom && !s.conChiave(w, r) {
			return
		}
		if s.DefenderRun == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": defender.ErrUnavailable.Error()})
			return
		}
		if s.DefenderReady != nil {
			if err := s.DefenderReady(); err != nil {
				writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
				return
			}
		}
		if err := s.startDefender(body.Action, body.Path); err != nil {
			writeJSON(w, http.StatusConflict, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusAccepted, map[string]any{"started": true, "action": body.Action})
	})
	mux.HandleFunc("GET /api/defender", func(w http.ResponseWriter, r *http.Request) {
		s.defMu.Lock()
		st := defenderState{Running: s.defRunning, Action: s.defAction, Path: s.defPath, StartedAt: s.defStarted, Prep: s.defPrep, Error: s.defErr, Result: s.defResult}
		s.defMu.Unlock()
		// I percorsi del controllo virus li vede solo la pagina con la chiave, come quelli del trasferimento.
		if !s.trasf.dentro(r) {
			if st.Action == defender.Custom {
				st.Path, st.Error = "", ""
			}
			if st.Result != nil && st.Result.Action == defender.Custom {
				st.Result = nil
			}
		}
		writeJSON(w, 200, st)
	})
	mux.HandleFunc("POST /api/defender/cartella", func(w http.ResponseWriter, r *http.Request) {
		if s.ScegliCartella == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "scelta della cartella non disponibile"})
			return
		}
		if !s.conChiave(w, r) {
			return
		}
		path, err := s.ScegliCartella()
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "la finestra di Windows non si è aperta: " + err.Error()})
			return
		}
		writeJSON(w, 200, map[string]string{"path": path})
	})
	mux.HandleFunc("DELETE /api/defender", func(w http.ResponseWriter, r *http.Request) {
		s.defMu.Lock()
		cancel := s.defCancel
		s.defMu.Unlock()
		if cancel != nil {
			cancel()
		}
		writeJSON(w, 200, map[string]bool{"stopping": cancel != nil})
	})
	mux.HandleFunc("GET /api/tools", func(w http.ResponseWriter, r *http.Request) {
		installed, bundled, portable := map[string]tools.Installed{}, map[string]tools.Included{}, map[string]tools.Downloaded{}
		if s.Tools != nil {
			installed = s.Tools()
		}
		if s.Bundled != nil {
			bundled = s.Bundled()
		}
		if s.Portable != nil {
			portable = s.Portable()
		}
		// Programmi che su questo PC si possono scaricare (anche nel kit).
		fetchable := []string{}
		if s.FetchTool != nil {
			for _, id := range slices.Sorted(maps.Keys(tools.Portables)) {
				if tools.CanFetch(id, runtime.GOARCH) == nil {
					fetchable = append(fetchable, id)
				}
			}
		}
		writeJSON(w, 200, map[string]any{"installed": installed, "bundled": bundled, "portable": portable, "fetchable": fetchable, "kit": s.FetchKit != nil, "fetch": s.fetchStatus()})
	})
	mux.HandleFunc("POST /api/tools/fetch", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Tool string `json:"tool"`
		}
		if code, err := readJSON(w, r, &body); err != nil {
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		if s.FetchTool == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "download dei programmi non disponibile"})
			return
		}
		if err := tools.CanFetch(body.Tool, runtime.GOARCH); err != nil {
			code := http.StatusBadRequest
			if errors.Is(err, tools.ErrUnknown) {
				code = http.StatusNotFound
			}
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		if err := s.startFetch([]string{body.Tool}, false); err != nil {
			writeJSON(w, http.StatusConflict, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusAccepted, map[string]any{"started": true, "tool": body.Tool})
	})
	mux.HandleFunc("POST /api/tools/kit", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Tools []string `json:"tools"`
		}
		if code, err := readJSON(w, r, &body); err != nil {
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		if s.FetchKit == nil || s.KitCheck == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "kit per l'uso senza Internet non disponibile"})
			return
		}
		var ids []string
		for _, id := range body.Tools {
			if err := tools.CanFetch(id, runtime.GOARCH); err != nil {
				code := http.StatusBadRequest
				if errors.Is(err, tools.ErrUnknown) {
					code = http.StatusNotFound
				}
				writeJSON(w, code, map[string]string{"error": id + ": " + err.Error()})
				return
			}
			if !slices.Contains(ids, id) {
				ids = append(ids, id)
			}
		}
		if len(ids) == 0 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "nessun programma da mettere nel kit"})
			return
		}
		if err := s.KitCheck(); err != nil {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
			return
		}
		if err := s.startFetch(ids, true); err != nil {
			writeJSON(w, http.StatusConflict, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusAccepted, map[string]any{"started": true, "tools": ids})
	})
	mux.HandleFunc("DELETE /api/tools/fetch", func(w http.ResponseWriter, r *http.Request) {
		s.fetchMu.Lock()
		cancel := s.fetchCancel
		s.fetchMu.Unlock()
		if cancel != nil {
			cancel()
		}
		writeJSON(w, 200, map[string]bool{"stopping": cancel != nil})
	})
	mux.HandleFunc("POST /api/tools/remove", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Tool string `json:"tool"`
		}
		if code, err := readJSON(w, r, &body); err != nil {
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		if s.RemoveTool == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "download dei programmi non disponibile"})
			return
		}
		if _, ok := tools.Portables[body.Tool]; !ok {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": tools.ErrUnknown.Error()})
			return
		}
		s.fetchMu.Lock()
		busy := s.fetchRunning && (s.fetchTool == body.Tool || slices.Contains(s.fetchQueue, body.Tool))
		s.fetchMu.Unlock()
		if busy {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "download in corso per questo programma"})
			return
		}
		if err := s.RemoveTool(body.Tool); err != nil {
			writeJSON(w, http.StatusConflict, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, map[string]bool{"removed": true})
	})
	mux.HandleFunc("POST /api/open", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Tool   string `json:"tool"`
			Target string `json:"target"`
		}
		if code, err := readJSON(w, r, &body); err != nil {
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		// Il pannello del router: solo l'indirizzo privato del gateway
		// dell'ultima analisi, mai un indirizzo arrivato dall'interfaccia.
		if body.Tool == tools.RouterPanel {
			if body.Target != "site" {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": tools.ErrTarget.Error()})
				return
			}
			if s.OpenRouter == nil {
				writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "apertura del pannello del router non disponibile"})
				return
			}
			s.mu.Lock()
			gw, https := s.gateway, s.gwHTTPS
			s.mu.Unlock()
			if _, err := tools.RouterURL(gw, https); err != nil {
				writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
				return
			}
			if err := s.OpenRouter(gw, https); err != nil {
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
				return
			}
			writeJSON(w, 200, map[string]bool{"opened": true})
			return
		}
		if s.OpenTool == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "apertura degli strumenti non disponibile"})
			return
		}
		// La lista bianca si controlla prima di qualunque azione.
		if _, err := tools.Resolve(body.Tool, body.Target, map[string]tools.Installed{body.Tool: {Path: "-"}}); err != nil {
			code := http.StatusBadRequest
			if errors.Is(err, tools.ErrUnknown) {
				code = http.StatusNotFound
			}
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		if err := s.OpenTool(body.Tool, body.Target); err != nil {
			code := http.StatusInternalServerError
			switch {
			case errors.Is(err, tools.ErrNotInstalled), errors.Is(err, tools.ErrModified), errors.Is(err, tools.ErrDownloadModified):
				code = http.StatusUnprocessableEntity
			case errors.Is(err, tools.ErrCancelled):
				code = http.StatusConflict
			}
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, map[string]bool{"opened": true})
	})
	mux.HandleFunc("POST /api/certs", func(w http.ResponseWriter, r *http.Request) {
		if s.Certs == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "controllo dei certificati non disponibile"})
			return
		}
		var body struct {
			Targets []scan.CertTarget `json:"targets"`
		}
		if code, err := readJSON(w, r, &body); err != nil {
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		if err := certs.Validate(body.Targets); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		s.certsMu.Lock()
		if s.certsBusy {
			s.certsMu.Unlock()
			writeJSON(w, http.StatusConflict, map[string]string{"error": "controllo dei certificati già in corso"})
			return
		}
		s.certsBusy = true
		s.certsMu.Unlock()
		defer func() {
			s.certsMu.Lock()
			s.certsBusy = false
			s.certsMu.Unlock()
		}()
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Minute)
		defer cancel()
		res, err := s.Certs(ctx, body.Targets)
		if res == nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": errText(err)})
			return
		}
		s.certsMu.Lock()
		s.certsLast = res
		s.certsMu.Unlock()
		writeJSON(w, 200, res)
	})
	mux.HandleFunc("GET /api/certs", func(w http.ResponseWriter, r *http.Request) {
		s.certsMu.Lock()
		last := s.certsLast
		s.certsMu.Unlock()
		if last == nil {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		writeJSON(w, 200, last)
	})
	mux.HandleFunc("GET /api/crashes", func(w http.ResponseWriter, r *http.Request) {
		if s.Crashes == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "lettura delle schermate blu non disponibile"})
			return
		}
		s.crashesMu.Lock()
		defer s.crashesMu.Unlock()
		ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
		defer cancel()
		res, err := s.Crashes(ctx)
		if res == nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": errText(err)})
			return
		}
		writeJSON(w, 200, res)
	})
	mux.HandleFunc("GET /api/processes", func(w http.ResponseWriter, r *http.Request) {
		if s.Processes == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "lettura dei processi non disponibile"})
			return
		}
		s.procsMu.Lock()
		defer s.procsMu.Unlock()
		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
		defer cancel()
		res, err := s.Processes(ctx)
		if res == nil {
			code := http.StatusInternalServerError
			if errors.Is(err, errors.ErrUnsupported) {
				code = http.StatusNotImplemented // non su questo sistema
			}
			writeJSON(w, code, map[string]string{"error": errText(err)})
			return
		}
		writeJSON(w, 200, res)
	})
	mux.HandleFunc("GET /api/reach", func(w http.ResponseWriter, r *http.Request) {
		s.reachMu.Lock()
		last := s.reachLast
		s.reachMu.Unlock()
		if last == nil {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		writeJSON(w, 200, last)
	})
	s.speedRoutes(mux)
	if s.Web != nil {
		files := http.FileServer(http.FS(s.Web))
		mux.Handle("GET /", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/" && r.URL.Query().Has("k") {
				s.scambiaChiave(w, r)
				return
			}
			w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
			w.Header().Set("Cache-Control", "no-cache") // la porta è sempre la stessa: mai la pagina di una versione di prima
			files.ServeHTTP(w, r)
		}))
	}
	s.surveyRoutes(mux)
	s.direttaRoutes(mux)
	s.discoverRoutes(mux)
	s.win11Routes(mux)
	s.storicoRoutes(mux)
}

func isLocalHost(hostport string) bool {
	h := hostport
	if host, _, err := net.SplitHostPort(hostport); err == nil {
		h = host
	}
	h = strings.Trim(h, "[]")
	return h == "127.0.0.1" || h == "localhost" || h == "::1"
}

func guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !isLocalHost(r.Host) {
			http.Error(w, "host non consentito", http.StatusForbidden)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			if o := r.Header.Get("Origin"); o != "" && o != "http://"+r.Host {
				http.Error(w, "origine non consentita", http.StatusForbidden)
				return
			}
		}
		// Un'altra pagina web non usa le API, nemmeno in sola lettura: una
		// GET come <img src="http://127.0.0.1:8737/api/processes"> farebbe
		// partire letture pesanti (firme di tutti gli eseguibili, schermate
		// blu). L'interfaccia è della stessa origine e non ne risente.
		if r.Header.Get("Sec-Fetch-Site") == "cross-site" && (strings.HasPrefix(r.URL.Path, "/api/") || (r.Method != http.MethodGet && r.Method != http.MethodHead)) {
			http.Error(w, "origine non consentita", http.StatusForbidden)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		if strings.HasPrefix(r.URL.Path, "/api/") {
			w.Header().Set("Cache-Control", "no-store")
		}
		next.ServeHTTP(w, r)
	})
}

// Listen apre la porta indicata (0 = libera a caso) solo in locale.
func Listen(port int) (net.Listener, error) {
	return net.Listen("tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(port)))
}

// fetchState è lo stato del download di una versione portable o della
// preparazione del kit (Kit), che scarica più programmi uno dopo l'altro.
type fetchState struct {
	Running bool   `json:"running"`
	Tool    string `json:"tool,omitempty"`
	Done    int64  `json:"done"`
	Total   int64  `json:"total"`
	Error   string `json:"error,omitempty"`
	Kit     bool   `json:"kit,omitempty"`
	// Solo per il kit: programmi ancora da scaricare, scaricati e verificati,
	// non riusciti con il motivo.
	Queue  []string          `json:"queue,omitempty"`
	Ready  []string          `json:"ready,omitempty"`
	Failed map[string]string `json:"failed,omitempty"`
}

func (s *Server) fetchStatus() fetchState {
	s.fetchMu.Lock()
	defer s.fetchMu.Unlock()
	st := fetchState{Running: s.fetchRunning, Tool: s.fetchTool, Done: s.fetchDone, Total: s.fetchTotal, Error: s.fetchErr, Kit: s.fetchKit,
		Queue: slices.Clone(s.fetchQueue), Ready: slices.Clone(s.fetchReady)}
	if len(s.fetchFailed) > 0 {
		st.Failed = maps.Clone(s.fetchFailed)
	}
	return st
}

// startFetch avvia in background il download di uno o più programmi, uno
// dopo l'altro: nella cartella del PC o, con kit, nel kit accanto a Polaris.
// Un lavoro alla volta. Nel kit un programma non riuscito non ferma gli
// altri; un'interruzione sì.
func (s *Server) startFetch(ids []string, kit bool) error {
	fetch := s.FetchTool
	if kit {
		fetch = s.FetchKit
	}
	s.fetchMu.Lock()
	defer s.fetchMu.Unlock()
	if s.fetchRunning {
		return errors.New("c'è già un download in corso")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Minute*time.Duration(len(ids)))
	s.fetchRunning, s.fetchCancel, s.fetchKit, s.fetchErr = true, cancel, kit, ""
	s.fetchTool, s.fetchDone, s.fetchTotal = ids[0], 0, -1
	s.fetchQueue, s.fetchReady, s.fetchFailed = slices.Clone(ids[1:]), nil, nil
	go func() {
		defer cancel()
		for i, id := range ids {
			s.fetchMu.Lock()
			s.fetchTool, s.fetchDone, s.fetchTotal, s.fetchQueue = id, 0, -1, slices.Clone(ids[i+1:])
			s.fetchMu.Unlock()
			_, err := fetch(ctx, id, func(done, total int64) {
				s.fetchMu.Lock()
				s.fetchDone, s.fetchTotal = done, total
				s.fetchMu.Unlock()
			})
			s.fetchMu.Lock()
			switch {
			case err == nil && kit:
				s.fetchReady = append(s.fetchReady, id)
			case err != nil && kit:
				if s.fetchFailed == nil {
					s.fetchFailed = map[string]string{}
				}
				s.fetchFailed[id] = err.Error()
			case err != nil:
				s.fetchErr = err.Error()
			}
			stop := ctx.Err() != nil
			if stop && kit {
				s.fetchErr = "preparazione del kit interrotta"
			}
			s.fetchMu.Unlock()
			if stop {
				break
			}
		}
		s.fetchMu.Lock()
		defer s.fetchMu.Unlock()
		s.fetchRunning, s.fetchCancel, s.fetchQueue = false, nil, nil
	}()
	return nil
}

func errText(err error) string {
	if err == nil {
		return "controllo non riuscito"
	}
	return err.Error()
}
