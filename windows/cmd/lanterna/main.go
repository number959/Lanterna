// STARNET Polaris: diagnostica di PC e rete per Windows.
//
//	Polaris.exe                        finestra con l'interfaccia completa
//	polaris-cli.exe report [opzioni]   analisi e rapporto testuale
//	polaris-cli.exe serve [opzioni]    interfaccia nel browser (http://127.0.0.1:8737)
//	polaris-cli.exe bench cpu|disk     test di velocità del processore o di un'unità
//	polaris-cli.exe defender ...       stato e scansioni di Microsoft Defender
//	polaris-cli.exe sensors            monitor dei sensori
//	polaris-cli.exe space [C:]         cosa occupa spazio su un'unità
//	polaris-cli.exe speedtest          test di velocità di Internet con M-Lab
//	polaris-cli.exe discover ...       altre reti e VLAN (rotte, switch, AD, SNMP)
//	polaris-cli.exe win11              processore nell'elenco ufficiale di Windows 11
//	polaris-cli.exe version
//
// Polaris.exe è compilato come applicazione grafica, polaris-cli.exe per la
// console: accettano gli stessi comandi.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"maps"
	"math"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"runtime"
	"slices"
	"strings"
	"sync"
	"syscall"
	"time"
	"unicode/utf8"

	"lanterna/internal/asset"
	"lanterna/internal/assets"
	"lanterna/internal/bench"
	"lanterna/internal/certs"
	"lanterna/internal/collect"
	"lanterna/internal/cpuclock"
	"lanterna/internal/crash"
	"lanterna/internal/defender"
	"lanterna/internal/diretta"
	"lanterna/internal/engine"
	"lanterna/internal/gui"
	"lanterna/internal/infra"
	"lanterna/internal/inventario"
	"lanterna/internal/l2disc"
	"lanterna/internal/netdisc"
	"lanterna/internal/pcinfo"
	"lanterna/internal/probe"
	"lanterna/internal/procs"
	"lanterna/internal/scan"
	"lanterna/internal/sensors"
	"lanterna/internal/server"
	"lanterna/internal/snmp"
	"lanterna/internal/space"
	"lanterna/internal/speedtest"
	"lanterna/internal/survey"
	"lanterna/internal/tools"
	"lanterna/internal/win11"
	"lanterna/internal/winapi"
)

// version viene impostata in fase di build (-ldflags "-X main.version=...").
var version = "dev"

const usage = `STARNET Polaris %s - diagnostica di PC e rete

Uso:
  Polaris                        apre la finestra con l'interfaccia completa
  polaris-cli report [opzioni]   esegue l'analisi e stampa il rapporto
      --json                     stampa i dati grezzi (JSON) invece del testo
      --html                     documento stampabile sullo stato del PC (con --out)
      --verbose                  include spiegazioni e passi di ogni azione
      --out FILE                 scrive su file invece che a schermo
      --input FILE               analizza un rapporto JSON salvato invece di misurare
      --quick                    analisi rapida (meno ping, niente nuova scansione Wi-Fi)
  polaris-cli serve [opzioni]    interfaccia nel browser
      --port N                   porta locale (predefinita 8737)
      --open                     apre il browser automaticamente
  polaris-cli bench cpu          test di velocità del processore (circa 25 secondi)
  polaris-cli bench disk         test di velocità di un'unità (fino a 50 secondi),
                                 con il profilo di CrystalDiskMark:
      --drive X:                 unità da provare (predefinita quella di sistema)
                                 scrive un file temporaneo, cancellato alla fine
  polaris-cli bench ram          test della RAM con Windows acceso, solo sulla memoria
                                 libera (come HCI MemTest): il PC sarà lento
      --preset quick|standard|long  durata di 3, 10 o 30 minuti (predefinita quick)
  polaris-cli bench ... --json   stampa il risultato in JSON
  polaris-cli bench ... --quick  versione breve, per le verifiche automatiche
  polaris-cli defender status    stato di Microsoft Defender e minacce rilevate
  polaris-cli defender quick     scansione rapida con Microsoft Defender
  polaris-cli defender full      scansione completa (può durare ore)
  polaris-cli defender update    aggiornamento delle firme
  polaris-cli defender ... --json  stampa il risultato in JSON
  polaris-cli clock              frequenza effettiva dei core in tempo reale (Core Speed),
                                 una lettura al secondo:
      --seconds N                durata in secondi (predefinita 5)
      --json                     stampa le letture in JSON
  polaris-cli sensors            monitor dei sensori senza driver (come HWiNFO): utilizzo,
                                 frequenze, consumi esposti da Windows, zone termiche,
                                 scheda video, memoria, dischi, rete, batteria; alla fine
                                 attuale, minimo, massimo e media di ogni sensore
      --seconds N                durata in secondi, una lettura al secondo (predefinita 10)
      --all                      anche le righe di dettaglio (core, stati C, motori video)
      --csv FILE                 registra le letture in un file CSV per Excel, riga per riga
      --json                     stampa le letture in JSON
  polaris-cli space [C:|CARTELLA] cosa occupa spazio (come WizTree): cartelle principali,
                                 file più grandi, tipi di file, cartelle note di Windows;
                                 legge solo l'elenco dei file e non cancella nulla
      --top N                    quanti file più grandi mostrare (predefinito 20)
      --json                     stampa il risultato completo in JSON
  polaris-cli certs SERVIZIO...  certificati TLS dei servizi della rete locale (gestionale,
                                 PACS, NAS, pannello del router, posta): scadenza, nomi,
                                 emittente, versione di TLS; solo indirizzi privati.
                                 Esempi: nas.local  192.168.1.10:8443  https://pacs.local
      --json                     stampa il risultato in JSON
  polaris-cli crashes            schermate blu salvate da Windows (come BlueScreenView):
                                 codice di arresto, parametri, driver indicato come
                                 indizio, impostazioni dei dump; i file si leggono solo
                                 avviando il Prompt dei comandi come amministratore
      --json                     stampa il risultato in JSON
  polaris-cli procs              processi in esecuzione (come Process Explorer e TCPView):
                                 file, firma digitale verificata da Windows, account (solo
                                 la categoria), servizi, porte in ascolto e connessioni
                                 riassunte, senza indirizzi remoti; senza amministratore
                                 alcuni processi si conoscono solo per nome. Sola lettura
      --json                     stampa il risultato in JSON
  polaris-cli autoruns          ciò che si avvia da solo (come Autoruns): chiavi Run e
                                 cartelle Esecuzione automatica, Winlogon, servizi,
                                 driver, attività pianificate, sottoscrizioni WMI,
                                 estensioni dei browser, dirottamenti noti, con la firma
                                 digitale dei file; le voci di Windows firmate da
                                 Microsoft si contano e non si elencano. Sola lettura
      --json                     stampa il risultato in JSON
  polaris-cli wifi-survey STANZA misura il Wi-Fi nel punto in cui ti trovi, per la mappa
                                 per stanza: segnale una volta al secondo, cambi di access
                                 point, ping al router ogni 200 ms, poi una scansione.
                                 Resta fermo; Windows mostra l'icona della posizione
      --secondi N                durata da 10 a 20 secondi (predefinita 15)
      --senza-scansione          niente scansione delle reti alla fine
      --json                     stampa il risultato in JSON
  polaris-cli speedtest          test di velocità di Internet con Measurement Lab (M-Lab):
                                 download, upload, latenza a riposo e sotto carico.
                                 Senza --accetto mostra solo il testo del consenso:
                                 M-Lab pubblica il risultato con l'indirizzo IP pubblico
      --accetto                  accetta il consenso e avvia il test (circa 30 secondi,
                                 fino a circa 500 MB di dati)
      --json                     stampa il risultato in JSON
  polaris-cli discover routes    altre reti private note al PC (tabella di instradamento,
                                 comprese le rotte ricevute dal DHCP)
  polaris-cli discover l2        ascolta gli annunci che lo switch manda alla porta del PC
                                 (LLDP, CDP, DTP, Spanning Tree): switch, porta, VLAN della
                                 porta e della voce, altre VLAN. Polaris non trasmette nulla.
                                 Serve il cavo e il Prompt avviato come amministratore
      --secondi N                durata da 10 a 180 secondi (predefinita 61)
  polaris-cli discover ad        sottoreti definite in Active Directory (Siti e servizi),
                                 solo per i PC in un dominio
  polaris-cli discover snmp IP   legge in sola lettura uno switch o un router della rete
                                 interna con le tue credenziali SNMP: VLAN, reti, vicini
                                 LLDP, tabella ARP, indirizzi MAC per porta. Le credenziali
                                 si scrivono quando richieste e non vengono mostrate né
                                 salvate (oppure POLARIS_SNMP_COMMUNITY, POLARIS_SNMP_USER,
                                 POLARIS_SNMP_AUTH_PASS, POLARIS_SNMP_PRIV_PASS)
      --autorizzato              conferma di essere autorizzato a interrogare il dispositivo
      --v3                       SNMPv3 (predefinito SNMPv2c)
      --auth SHA256|SHA|...      autenticazione SNMPv3; --priv AES|DES cifratura
  polaris-cli discover ... --json  stampa il risultato in JSON
  polaris-cli win11              confronta il processore con l'elenco ufficiale dei processori
                                 supportati da Windows 11: scarica la pagina di Microsoft
                                 (learn.microsoft.com), la legge e la scarta
      --json                     stampa il risultato in JSON
  polaris-cli tools status       versioni portable scaricate (su questo PC e nel kit)
  polaris-cli tools kit [ID...]  prepara il kit per l'uso senza Internet: scarica dai
                                 siti ufficiali e verifica i programmi nella cartella
                                 strumenti-scaricati accanto a Polaris
      --all                      anche Microsoft Safety Scanner (oltre 200 MB,
                                 scade dopo 10 giorni)
  polaris-cli version            versione del programma e del motore
`

func newCollector(quick bool) *collect.Collector {
	opt := collect.DefaultOptions
	if quick {
		opt.PingCount, opt.Rescan, opt.UpnpWait = 8, false, 1500*time.Millisecond
	}
	return &collect.Collector{Platform: collect.Native{}, Net: collect.RealNetwork, Opt: opt, Version: version}
}

func main() {
	// La verifica HTTPS passa dal proxy di sistema, come il browser
	// (le variabili d'ambiente, se presenti, hanno la precedenza).
	if p := winapi.SystemProxy(); p != nil && !probe.EnvProxySet() {
		probe.HTTPProxy = p
	}
	pagina, args := paginaIniziale(os.Args[1:])
	if len(args) > 0 {
		attachConsole()
	}
	var err error
	switch {
	case len(args) == 0:
		err = runWindow(pagina)
	case args[0] == "report":
		err = runReport(args[1:])
	case args[0] == "serve":
		err = runServe(args[1:])
	case args[0] == "bench":
		err = runBench(args[1:])
	case args[0] == "defender":
		err = runDefender(args[1:])
	case args[0] == "tools":
		err = runTools(args[1:])
	case args[0] == "clock":
		err = runClock(args[1:])
	case args[0] == "sensors":
		err = runSensors(args[1:])
	case args[0] == "space":
		err = runSpace(args[1:])
	case args[0] == "certs":
		err = runCerts(args[1:])
	case args[0] == "crashes":
		err = runCrashes(args[1:])
	case args[0] == "procs":
		err = runProcs(args[1:])
	case args[0] == "autoruns":
		err = runAutoruns(args[1:])
	case args[0] == "wifi-survey":
		err = runWifiSurvey(args[1:])
	case args[0] == "speedtest":
		err = runSpeedTest(args[1:])
	case args[0] == "discover":
		err = runDiscover(args[1:])
	case args[0] == "win11":
		err = runWin11(args[1:])
	case args[0] == "version" || args[0] == "--version":
		eng, e := engine.Load(nil)
		ev := "non incluso"
		if e == nil {
			ev = eng.Version()
		}
		wv := gui.RuntimeVersion()
		if wv == "" {
			wv = "non installato (l'interfaccia si aprirà nel browser)"
		}
		fmt.Printf("STARNET Polaris %s (motore di analisi %s)\nWebView2: %s\n", version, ev, wv)
	case args[0] == "help" || args[0] == "--help" || args[0] == "-h" || args[0] == "/?":
		fmt.Printf(usage, version)
	default:
		fmt.Fprintf(os.Stderr, "comando sconosciuto: %s\n\n", args[0])
		fmt.Fprintf(os.Stderr, usage, version)
		os.Exit(2)
	}
	if err != nil {
		if len(args) == 0 {
			gui.Error(err.Error())
		}
		fmt.Fprintln(os.Stderr, "Errore:", err)
		os.Exit(1)
	}
}

func runReport(args []string) error {
	fs := flag.NewFlagSet("report", flag.ContinueOnError)
	asJSON := fs.Bool("json", false, "")
	asHTML := fs.Bool("html", false, "")
	verbose := fs.Bool("verbose", false, "")
	out := fs.String("out", "", "")
	input := fs.String("input", "", "")
	quick := fs.Bool("quick", false, "")
	fs.Usage = func() { fmt.Fprintf(os.Stderr, usage, version) }
	if err := fs.Parse(args); err != nil {
		return err
	}
	var data []byte
	if *input != "" {
		b, err := os.ReadFile(*input)
		if err != nil {
			return err
		}
		var s scan.Scan
		if err := json.Unmarshal(b, &s); err != nil || s.Schema == 0 {
			return fmt.Errorf("%s non è un rapporto JSON di STARNET Polaris", *input)
		}
		data = b
	} else {
		fmt.Fprintln(os.Stderr, scanNotice)
		ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt)
		defer cancel()
		var mu sync.Mutex
		shown := map[string]bool{}
		s := newCollector(*quick).Run(ctx, func(steps []collect.Step) {
			mu.Lock()
			defer mu.Unlock()
			for _, line := range progressLines(steps, shown) {
				fmt.Fprintln(os.Stderr, line)
			}
		})
		data, _ = json.MarshalIndent(s, "", "  ")
	}
	var text string
	switch {
	case *asJSON:
		text = string(data) + "\n"
	case *asHTML:
		eng, err := engine.Load(nil)
		if err != nil {
			return err
		}
		if text, err = eng.Document(data, version, time.Now().Format("02/01/2006 alle 15:04")); err != nil {
			return fmt.Errorf("motore di analisi: %w", err)
		}
	default:
		eng, err := engine.Load(nil)
		if err != nil {
			return err
		}
		if text, err = eng.Report(data, *verbose); err != nil {
			return fmt.Errorf("motore di analisi: %w", err)
		}
	}
	if *out != "" {
		// BOM UTF-8: il Blocco note e Excel riconoscono subito le lettere accentate.
		content := text
		if !*asJSON && !*asHTML {
			content = "\ufeff" + strings.ReplaceAll(text, "\n", "\r\n")
		}
		if err := os.WriteFile(*out, []byte(content), 0o644); err != nil {
			return err
		}
		fmt.Fprintln(os.Stderr, "Rapporto salvato in", *out)
		return nil
	}
	fmt.Print(text)
	return nil
}

// scanNotice annuncia l'analisi con una durata onesta: su Windows reale
// (CI, macchina Azure) la prima analisi ha chiesto circa 45 secondi, la
// seconda 14 (a freddo Windows legge più lentamente i file e i cataloghi
// delle firme).
const scanNotice = "Analisi di PC e rete in corso (di solito meno di un minuto; la prima volta un po' di più)..."

// progressLines restituisce le righe dell'avanzamento per le fasi appena
// finite (done o error), una volta sola per fase (shown), con l'esito
// incolonnato dopo l'etichetta più lunga: con una larghezza fissa
// un'etichetta più lunga, come «Computer: processi, firme e connessioni»,
// finiva attaccata al suo esito e la riga sembrava mancare.
func progressLines(steps []collect.Step, shown map[string]bool) []string {
	width := 0
	for _, st := range steps {
		width = max(width, utf8.RuneCountInString(st.Label))
	}
	var out []string
	for _, st := range steps {
		if (st.State == "done" || st.State == "error") && !shown[st.ID] {
			shown[st.ID] = true
			mark := "ok"
			if st.State == "error" {
				mark = "non riuscita"
			}
			out = append(out, fmt.Sprintf("  - %-*s  %s", width, st.Label, mark))
		}
	}
	return out
}

// startServer dà il server già in ascolto e l'indirizzo della pagina, senza la chiave. finestra dice se la pagina sta
// nella finestra di Polaris, che può riaprirsi come amministratore.
func startServer(port int, finestra bool) (*server.Server, string, error) {
	if !assets.Ready() {
		return nil, "", errors.New("questa build non include l'interfaccia web (usa scripts/build-windows.sh)")
	}
	ln, err := server.Listen(port)
	if err != nil && finestra { // è di un'altra finestra o di un altro programma: una qualsiasi, senza le preferenze salvate
		ln, err = server.Listen(0)
	}
	if err != nil {
		return nil, "", fmt.Errorf("porta %d non disponibile: %w", port, err)
	}
	c := newCollector(false)
	prims := infra.Native()
	fetcher := newFetcher()
	clock := cpuclock.New()
	mon := sensors.New()
	srv := &server.Server{Collector: c, Web: assets.Web(), Version: version, Ping: c.QuickPing, Infra: &prims, InfraOpt: infra.Prudent,
		BenchCPU: func(ctx context.Context, r bench.Report) (*scan.CPUBench, error) {
			return bench.CPU(ctx, cpuOptions(false), r)
		},
		BenchDisk: func(ctx context.Context, drive string, r bench.Report) (*scan.DiskBench, error) {
			return runDiskBench(ctx, drive, false, r)
		},
		BenchRAM: func(ctx context.Context, preset string, r bench.Report) (*scan.RAMTest, error) {
			opt, err := bench.RAMOptionsFor(preset)
			if err != nil {
				return nil, err
			}
			opt.OnAC = pcinfo.OnAC
			return bench.RAM(ctx, opt, r)
		},
		BenchDrive: func(drive string) error {
			_, err := bench.DirFor(drive)
			return err
		},
		DefenderRun:    defender.Run,
		DefenderReady:  defender.Available,
		ScegliCartella: gui.ScegliCartella,
		Tools:          tools.InstalledPrograms,
		Bundled:        tools.BundledPrograms,
		Portable:       fetcher.Find,
		FetchTool:      fetcher.Fetch,
		RemoveTool:     fetcher.Remove,
		FetchKit:       fetcher.FetchKit,
		KitCheck:       fetcher.KitCheck,
		CPUClock:       clock.Read,
		Sensors:        mon.Read,
		SpaceScan:      space.Scan,
		Certs: func(ctx context.Context, t []scan.CertTarget) (*scan.CertData, error) {
			return certs.Check(ctx, t, certs.Options{})
		},
		Crashes:    crash.Read,
		Processes:  func(ctx context.Context) (*scan.ProcessesData, error) { return procs.Read(ctx, nil, time.Time{}) },
		SpaceOpen:  space.Open,
		OpenTool:   func(id, target string) error { return tools.Open(id, target, fetcher) },
		OpenRouter: tools.OpenRouter,
		Survey:     survey.Sample,
		Diretta:    diretta.Apri,
		ListenL2:   l2disc.Listen,
		ADSubnets: func(ctx context.Context) netdisc.ADSubnets {
			return netdisc.ADSubnetsOf(ctx, winapi.Domain())
		},
		SNMP: func(ctx context.Context, target string, cr snmp.Creds, p func(string)) (*snmp.Result, error) {
			return snmp.Collect(ctx, target, cr, snmp.Prudent, p)
		},
		SpeedTest: func(ctx context.Context, p func(speedtest.Progress)) (*scan.SpeedTest, error) {
			opt := speedOptions(c)
			opt.Progress = p
			return speedtest.Run(ctx, opt)
		},
		Win11CPUs: func(ctx context.Context) *scan.Win11CPUCheck {
			return win11.Check(ctx, win11Options(fetcher))
		},
		InventarioDir: inventario.Dir(),
		Asset:         asset.Collect,
		Motore: sync.OnceValues(func() (inventario.Motore, error) {
			e, err := engine.Load(nil)
			if err != nil {
				return nil, err // niente nil tipizzato nell'interfaccia
			}
			return e, nil
		}),
	}
	srv.Trasferimento = dipTrasferimento(finestra, func() {
		srv.ChiudiTrasferimento(attesaChiusura)
		os.Exit(0)
	})
	httpSrv := &http.Server{Handler: srv.Handler(), ReadHeaderTimeout: 10 * time.Second}
	go func() { _ = httpSrv.Serve(ln) }()
	return srv, "http://" + ln.Addr().String() + "/", nil
}

func cpuOptions(quick bool) bench.CPUOptions {
	opt := bench.DefaultCPU
	if quick {
		opt = bench.QuickCPU
	}
	opt.Load, opt.OnAC = pcinfo.CPULoad, pcinfo.OnAC
	return opt
}

func runDiskBench(ctx context.Context, drive string, quick bool, r bench.Report) (*scan.DiskBench, error) {
	d, err := bench.NormalizeDrive(drive)
	if err != nil {
		return nil, err
	}
	dir, err := bench.DirFor(d)
	if err != nil {
		return nil, err
	}
	opt := bench.DefaultDisk
	if quick {
		opt = bench.QuickDisk
	}
	opt.Drive, opt.Dir = d, dir
	return bench.Disk(ctx, opt, r)
}

func runBench(args []string) error {
	if len(args) == 0 || (args[0] != "cpu" && args[0] != "disk" && args[0] != "ram") {
		return errors.New("specificare cpu, disk oppure ram (polaris-cli bench cpu)")
	}
	kind := args[0]
	fs := flag.NewFlagSet("bench", flag.ContinueOnError)
	drive := fs.String("drive", os.Getenv("SystemDrive"), "")
	asJSON := fs.Bool("json", false, "")
	quick := fs.Bool("quick", false, "")
	preset := fs.String("preset", "quick", "")
	fs.Usage = func() { fmt.Fprintf(os.Stderr, usage, version) }
	if err := fs.Parse(args[1:]); err != nil {
		return err
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt)
	defer cancel()
	phase := ""
	report := func(p bench.Progress) {
		if p.Phase != phase && p.Phase != "done" {
			phase = p.Phase
			fmt.Fprintf(os.Stderr, "  - %s\n", benchPhaseLabel(p.Phase))
		}
	}
	var out any
	var text string
	if kind == "ram" {
		opt, err := bench.RAMOptionsFor(*preset)
		if err != nil {
			return err
		}
		if *quick {
			opt = bench.QuickRAM
		}
		opt.OnAC = pcinfo.OnAC
		fmt.Fprintf(os.Stderr, "Test della RAM in corso per %s: occupa la memoria libera e tutti i processori (Ctrl+C per interrompere)...\n", opt.Duration)
		res, err := bench.RAM(ctx, opt, report)
		if res == nil {
			return err
		}
		out = res
		text = ramText(res)
		if *asJSON {
			b, _ := json.MarshalIndent(out, "", "  ")
			fmt.Println(string(b))
			return nil
		}
		fmt.Print(text)
		return nil
	}
	if kind == "cpu" {
		fmt.Fprintln(os.Stderr, "Test del processore in corso (Ctrl+C per interrompere)...")
		res, err := bench.CPU(ctx, cpuOptions(*quick), report)
		if err != nil {
			return err
		}
		out = res
		text = fmt.Sprintf("Processore, %d thread\n  un thread:       %.1f MB/s\n  tutti i thread:  %.1f MB/s (punta), %.1f MB/s (prolungata)\n",
			res.Threads, res.SingleMBs, res.MultiMBs, res.SustainedMBs)
	} else {
		if *drive == "" {
			*drive = "C:"
		}
		fmt.Fprintf(os.Stderr, "Test dell'unità %s in corso: scrive un file temporaneo, cancellato alla fine (Ctrl+C per interrompere)...\n", strings.ToUpper(*drive))
		res, err := runDiskBench(ctx, *drive, *quick, report)
		if err != nil {
			return err
		}
		out = res
		row := func(label string, r, w float64) string {
			return fmt.Sprintf("  %-36s %9.1f MB/s %9.1f MB/s", label, r, w)
		}
		text = fmt.Sprintf("%-38s %14s %14s\n", fmt.Sprintf("Unità %s (file di %d MB)", res.Drive, res.FileMB), "lettura", "scrittura") +
			row("SEQ1M Q8T1  (sequenziale, 8 in coda)", res.SeqQ8ReadMBs, res.SeqQ8WriteMBs) + "\n" +
			row("SEQ1M Q1T1  (sequenziale)", res.SeqReadMBs, res.SeqWriteMBs) + "\n" +
			row("RND4K Q32T1 (casuale 4K, 32 in coda)", res.RndQ32ReadMBs, res.RndQ32WriteMBs) + fmt.Sprintf("  %.0f / %.0f IOPS\n", res.RndQ32ReadIOPS, res.RndQ32WriteIOPS) +
			row("RND4K Q1T1  (casuale 4K)", res.RndReadMBs, res.RndWriteMBs) + fmt.Sprintf("  %.0f / %.0f IOPS\n", res.RndReadIOPS, res.RndWriteIOPS)
		if res.Note != "" {
			text += "  " + res.Note + "\n"
		}
	}
	if *asJSON {
		b, _ := json.MarshalIndent(out, "", "  ")
		fmt.Println(string(b))
		return nil
	}
	fmt.Print(text)
	return nil
}

var threatStatusText = map[string]string{
	"detected": "rilevata, da risolvere", "cleaned": "ripulita", "quarantined": "in quarantena", "removed": "rimossa",
	"allowed": "consentita", "blocked": "bloccata", "failed": "azione non riuscita", "unknown": "stato sconosciuto",
}

func printThreats(threats []scan.Threat) {
	if threats == nil {
		fmt.Println("Minacce: cronologia non leggibile (serve avviare come amministratore?)")
		return
	}
	if len(threats) == 0 {
		fmt.Println("Minacce: nessuna nella cronologia di Defender")
		return
	}
	fmt.Println("Minacce nella cronologia di Defender:")
	for _, t := range threats {
		day := t.Detected
		if len(day) >= 10 {
			day = day[:10]
		}
		active := ""
		if t.Active {
			active = ", ATTIVA"
		}
		fmt.Printf("  %s  %s (gravità %s): %s%s\n", day, t.Name, t.Severity, threatStatusText[t.Status], active)
	}
}

func runDefender(args []string) error {
	if len(args) == 0 {
		return errors.New("specificare status, quick, full oppure update (polaris-cli defender status)")
	}
	action := args[0]
	fs := flag.NewFlagSet("defender", flag.ContinueOnError)
	asJSON := fs.Bool("json", false, "")
	fs.Usage = func() { fmt.Fprintf(os.Stderr, usage, version) }
	if err := fs.Parse(args[1:]); err != nil {
		return err
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt)
	defer cancel()
	if action == "status" {
		d, threats, err := pcinfo.DefenderStatus(ctx)
		if err != nil {
			return err
		}
		if *asJSON {
			b, _ := json.MarshalIndent(map[string]any{"defender": d, "threats": threats}, "", "  ")
			fmt.Println(string(b))
			return nil
		}
		age := func(p *int, never string) string {
			if p == nil {
				return never
			}
			return fmt.Sprintf("%d giorni fa", *p)
		}
		fmt.Printf("Microsoft Defender: modalità %s, protezione in tempo reale %v, protezione da manomissioni %v\n", d.Mode, onOff(d.RealTime), onOffPtr(d.TamperProtected))
		fmt.Printf("Firme: %s (%s); motore %s; piattaforma %s\n", d.SignatureVersion, age(d.SignatureAgeDays, "data sconosciuta"), d.EngineVersion, d.ProductVersion)
		fmt.Printf("Ultima scansione rapida: %s; completa: %s\n", age(d.QuickScanAgeDays, "mai"), age(d.FullScanAgeDays, "mai"))
		printThreats(threats)
		return nil
	}
	if _, err := defender.Args(action, ""); err != nil {
		return err
	}
	label := map[string]string{defender.Quick: "Scansione rapida", defender.Full: "Scansione completa", defender.Update: "Aggiornamento delle firme"}[action]
	fmt.Fprintf(os.Stderr, "%s con Microsoft Defender in corso (Ctrl+C per interrompere)...\n", label)
	ctx, stop := context.WithTimeout(ctx, defender.Timeouts[action])
	defer stop()
	res, err := defender.Run(ctx, action, "", nil)
	if err != nil {
		return err
	}
	if *asJSON {
		b, _ := json.MarshalIndent(res, "", "  ")
		fmt.Println(string(b))
		return nil
	}
	fmt.Printf("%s (%d s)\n", res.Message, res.DurationMs/1000)
	if action != defender.Update {
		printThreats(res.Threats)
	}
	return nil
}

// runClock stampa la frequenza effettiva dei core una volta al secondo.
func runClock(args []string) error {
	fs := flag.NewFlagSet("clock", flag.ContinueOnError)
	seconds := fs.Int("seconds", 5, "")
	asJSON := fs.Bool("json", false, "")
	fs.Usage = func() { fmt.Fprintf(os.Stderr, usage, version) }
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *seconds < 1 || *seconds > 3600 {
		return errors.New("--seconds deve essere tra 1 e 3600")
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt)
	defer cancel()
	s := cpuclock.New()
	defer s.Close()
	var all []cpuclock.Sample
	for i := 0; i < *seconds; i++ {
		if i > 0 {
			select {
			case <-ctx.Done():
				return nil
			case <-time.After(time.Second):
			}
		}
		smp, err := s.Read(ctx)
		if err != nil {
			return err
		}
		if *asJSON {
			all = append(all, smp)
			continue
		}
		ratio := ""
		if smp.PerfPct > 0 {
			ratio = fmt.Sprintf(" (%.0f %% della base %.0f MHz)", smp.PerfPct, smp.BaseMHz)
		}
		fmt.Printf("Core Speed %.0f MHz%s; core più veloce %.0f MHz; carico %.0f %%; %d processori logici\n", smp.MHz, ratio, smp.MaxMHz, smp.LoadPct, len(smp.Cores))
	}
	if *asJSON {
		b, _ := json.MarshalIndent(all, "", "  ")
		fmt.Println(string(b))
	}
	return nil
}

// runSensors legge i sensori una volta al secondo e alla fine stampa il
// riepilogo, come le colonne di HWiNFO; con --csv registra ogni lettura. Il
// file si crea subito (un percorso sbagliato si scopre prima, non dopo ore) e
// si scrive riga per riga con le colonne della prima lettura, così resta su
// disco anche se il PC si blocca o si spegne; alla fine, se nel frattempo
// sono comparsi altri sensori, si riscrive completo.
func runSensors(args []string) error {
	fs := flag.NewFlagSet("sensors", flag.ContinueOnError)
	seconds := fs.Int("seconds", 10, "")
	all := fs.Bool("all", false, "")
	asJSON := fs.Bool("json", false, "")
	csvPath := fs.String("csv", "", "")
	fs.Usage = func() { fmt.Fprintf(os.Stderr, usage, version) }
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *seconds < 1 || *seconds > 86400 {
		return errors.New("--seconds deve essere tra 1 e 86400")
	}
	var csvFile *os.File
	if *csvPath != "" {
		f, err := os.Create(*csvPath)
		if err != nil {
			return fmt.Errorf("file CSV: %w", err)
		}
		csvFile = f
		defer csvFile.Close()
	}
	// SIGTERM arriva quando si chiude la finestra della console o ci si
	// disconnette: si salva comunque quanto letto.
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	m := sensors.New()
	defer m.Close()
	reg := sensors.Log{KeepRows: csvFile != nil}
	var last sensors.Snapshot
	var readErr, csvErr error
	csvCols := 0
	if *asJSON {
		// Le letture si stampano man mano: nessun accumulo in memoria.
		fmt.Println("[")
	} else {
		fmt.Printf("Lettura dei sensori per %d s (Ctrl+C per fermare)...\n", *seconds)
	}
loop:
	for i := 0; i < *seconds; i++ {
		if i > 0 {
			select {
			case <-ctx.Done():
				break loop
			case <-time.After(time.Second):
			}
		}
		snap, err := m.Read(ctx)
		if err != nil {
			readErr = err
			break
		}
		if *asJSON {
			b, _ := json.MarshalIndent(snap, "  ", "  ")
			sep := ","
			if reg.Len() == 0 {
				sep = ""
			}
			fmt.Printf("%s  %s\n", sep, b)
		}
		last = snap
		reg.Add(snap)
		if csvFile != nil {
			if reg.Len() == 1 {
				csvCols = reg.Columns()
				csvErr = reg.WriteHeader(csvFile, csvCols)
			}
			if csvErr == nil {
				csvErr = reg.WriteLastRow(csvFile, csvCols)
			}
			if csvErr != nil {
				readErr = fmt.Errorf("file CSV: %w", csvErr)
				break
			}
		}
	}
	if *asJSON {
		fmt.Println("]")
	}
	if reg.Len() == 0 {
		if readErr == nil {
			readErr = ctx.Err()
		}
		return readErr
	}
	if readErr != nil && ctx.Err() == nil {
		fmt.Fprintf(os.Stderr, "Lettura interrotta dopo %d letture: %v\n", reg.Len(), readErr)
	}
	if csvErr != nil {
		return readErr
	}
	if csvFile != nil {
		var werr error
		if reg.Columns() > csvCols {
			// Sensori comparsi dopo la prima lettura: si riscrive il file
			// completo, con tutte le colonne.
			if werr = csvFile.Truncate(0); werr == nil {
				if _, werr = csvFile.Seek(0, 0); werr == nil {
					werr = reg.WriteCSV(csvFile)
				}
			}
		}
		if cerr := csvFile.Close(); werr == nil {
			werr = cerr
		}
		if werr != nil {
			return fmt.Errorf("file CSV: %w", werr)
		}
	}
	if *asJSON {
		return nil
	}
	group := ""
	for _, st := range reg.Stats() {
		if st.Detail && !*all {
			continue
		}
		if st.Group != group {
			group = st.Group
			fmt.Printf("\n%s\n", group)
		}
		cur := "-" // sparito prima dell'ultima lettura
		if st.Present {
			cur = sensors.Number(st.Cur)
		}
		fmt.Printf("  %-46s %10s %10s %10s %10s %s\n", st.Label, cur, sensors.Number(st.Min), sensors.Number(st.Max), sensors.Number(math.Round(st.Avg()*10)/10), st.Unit)
	}
	fmt.Printf("\n(colonne: attuale, minimo, massimo, media; %d letture)\n", reg.Len())
	for _, x := range last.Missing {
		fmt.Printf("Non disponibile: %s\n", x)
	}
	if csvFile != nil {
		fmt.Printf("Registro salvato in %s\n", *csvPath)
	}
	return nil
}

// newFetcher prepara i download delle versioni portable: dal sito ufficiale,
// passando dal proxy di sistema come il browser.
func newFetcher() *tools.Fetcher {
	return tools.NewFetcher("STARNET-Polaris/"+version, func(r *http.Request) (*url.URL, error) { return probe.HTTPProxy(r) })
}

func runTools(args []string) error {
	if len(args) == 0 {
		return errors.New("specificare status oppure kit (polaris-cli tools status)")
	}
	action := args[0]
	fs := flag.NewFlagSet("tools", flag.ContinueOnError)
	all := fs.Bool("all", false, "")
	fs.Usage = func() { fmt.Fprintf(os.Stderr, usage, version) }
	if err := fs.Parse(args[1:]); err != nil {
		return err
	}
	f := newFetcher()
	ids := slices.Sorted(maps.Keys(tools.Portables))
	switch action {
	case "status":
		found := f.Find()
		for _, id := range ids {
			d, ok := found[id]
			switch {
			case !ok:
				fmt.Printf("  %-20s non scaricato\n", id)
			case d.Problem != "":
				fmt.Printf("  %-20s DA ELIMINARE: %s\n", id, d.Problem)
			default:
				where, expired := "su questo PC", ""
				if d.Kit {
					where = "nel kit"
				}
				if d.Expired {
					expired = "; SCADUTO, riscaricalo"
				}
				fmt.Printf("  %-20s %s, versione %s, firma di %s, scaricato il %s%s\n", id, where, d.Version, d.Signer, d.Date, expired)
			}
		}
		return nil
	case "kit":
		if fs.NArg() > 0 {
			ids = fs.Args()
		} else {
			ids = slices.DeleteFunc(ids, func(id string) bool {
				return tools.CanFetch(id, runtime.GOARCH) != nil || !*all && tools.Portables[id].ExpiresDays > 0
			})
		}
		for _, id := range ids {
			if err := tools.CanFetch(id, runtime.GOARCH); err != nil {
				return fmt.Errorf("%s: %w", id, err)
			}
		}
		if err := f.KitCheck(); err != nil {
			return err
		}
		ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt)
		defer cancel()
		fmt.Fprintf(os.Stderr, "Kit per l'uso senza Internet nella cartella %s accanto a Polaris (Ctrl+C per interrompere)\n", tools.KitName)
		var failed []string
		for _, id := range ids {
			var last time.Time
			d, err := f.FetchKit(ctx, id, func(done, total int64) {
				if time.Since(last) < time.Second {
					return
				}
				last = time.Now()
				if total > 0 {
					fmt.Fprintf(os.Stderr, "\r  %-20s %.1f di %.1f MB ", id, float64(done)/1e6, float64(total)/1e6)
				} else {
					fmt.Fprintf(os.Stderr, "\r  %-20s %.1f MB ", id, float64(done)/1e6)
				}
			})
			fmt.Fprintf(os.Stderr, "\r%s\r", strings.Repeat(" ", 50))
			if err != nil {
				fmt.Printf("  %-20s NON RIUSCITO: %v\n", id, err)
				failed = append(failed, id)
				if ctx.Err() != nil {
					return errors.New("preparazione del kit interrotta")
				}
				continue
			}
			fmt.Printf("  %-20s pronto: versione %s, firma di %s verificata\n", id, d.Version, d.Signer)
		}
		if len(failed) > 0 {
			return fmt.Errorf("non riusciti: %s (riprova più tardi: il sito del produttore potrebbe non rispondere)", strings.Join(failed, ", "))
		}
		fmt.Printf("Kit pronto. Copia la cartella di Polaris, compresa %s, su una chiavetta: sui PC senza Internet Polaris usa questi programmi dopo averne verificato la firma.\n", tools.KitName)
		return nil
	}
	return errors.New("specificare status oppure kit (polaris-cli tools status)")
}

func onOff(b bool) string {
	if b {
		return "attiva"
	}
	return "disattivata"
}

func onOffPtr(b *bool) string {
	if b == nil {
		return "non riportata"
	}
	return onOff(*b)
}

// ramText riassume l'esito del test della RAM.
func ramText(r *scan.RAMTest) string {
	stop := map[string]string{"completed": "completato", "time": "durata raggiunta", "cancelled": "interrotto", "low-memory": "fermato: memoria libera di Windows esaurita"}[r.Stop]
	t := fmt.Sprintf("RAM: provati %d MB su %d (bloccati in RAM %d MB), %d thread, %d passaggi completi, %s\n", r.TestedMB, r.TotalMB, r.LockedMB, r.Threads, r.Passes, stop)
	if r.Errors == 0 {
		t += "  nessun errore (la memoria usata da Windows e dai programmi non è stata provata)\n"
	} else {
		t += fmt.Sprintf("  ERRORI: %d, bit diversi %s\n", r.Errors, r.BadBits)
		for _, e := range r.ErrorSamples {
			t += fmt.Sprintf("    %s, passaggio %d, a %.1f MB dall'inizio del blocco: atteso %s, letto %s\n", e.Test, e.Pass+1, e.OffsetMB, e.Expected, e.Actual)
		}
	}
	return t
}

func benchPhaseLabel(p string) string {
	switch p {
	case "own-address":
		return "indirizzo in ogni cella"
	case "mi-01":
		return "inversioni con zeri e uni"
	case "mi-random":
		return "inversioni con uno schema casuale"
	case "random-seq":
		return "sequenza casuale"
	case "mi-walk8":
		return "inversioni con un bit acceso per byte"
	case "modulo20":
		return "schema ogni 20 celle"
	case "block-move":
		return "spostamento di blocchi"
	case "bit-fade":
		return "decadimento dei bit (memoria ferma)"
	case "load":
		return "carico attuale del processore"
	case "single":
		return "un thread"
	case "multi":
		return "tutti i thread"
	case "prep":
		return "preparazione del file di prova"
	case "seq-q8-read":
		return "lettura sequenziale, 8 richieste in coda (SEQ1M Q8T1)"
	case "seq-read":
		return "lettura sequenziale (SEQ1M Q1T1)"
	case "rnd-q32-read":
		return "lettura casuale 4K, 32 richieste in coda (RND4K Q32T1)"
	case "rnd-read":
		return "lettura casuale 4K (RND4K Q1T1)"
	case "seq-q8-write":
		return "scrittura sequenziale, 8 richieste in coda (SEQ1M Q8T1)"
	case "seq-write":
		return "scrittura sequenziale (SEQ1M Q1T1)"
	case "rnd-q32-write":
		return "scrittura casuale 4K, 32 richieste in coda (RND4K Q32T1)"
	case "rnd-write":
		return "scrittura casuale 4K (RND4K Q1T1)"
	}
	return p
}

func runServe(args []string) error {
	fs := flag.NewFlagSet("serve", flag.ContinueOnError)
	port := fs.Int("port", 8737, "")
	open := fs.Bool("open", false, "")
	fs.Usage = func() { fmt.Fprintf(os.Stderr, usage, version) }
	if err := fs.Parse(args); err != nil {
		return err
	}
	srv, url, err := startServer(*port, false)
	if err != nil {
		return err
	}
	url = indirizzoFinestra(url, srv.NuovaChiave(), "")
	fmt.Printf("STARNET Polaris è in ascolto su %s (Ctrl+C per terminare)\n", url)
	if *open {
		gui.Apri(url)
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt)
	defer cancel()
	<-ctx.Done()
	srv.ChiudiTrasferimento(attesaChiusura)
	return nil
}

// portaFinestra è sempre la stessa: la pagina ricorda tema, spunte e mappa del Wi-Fi in localStorage, che è diviso per porta.
// Da amministratore è un'altra, come la cartella dei dati (gui.Run): le due finestre possono stare aperte insieme.
func portaFinestra() int {
	if winapi.Elevated() {
		return 28738
	}
	return 28737
}

func runWindow(pagina string) error {
	srv, url, err := startServer(portaFinestra(), true)
	if err != nil {
		return err
	}
	if pagina == "" {
		srv.Start() // l'analisi parte subito, mentre la finestra si apre
	}
	return finestra(srv, url, pagina, gui.Run, gui.Fallback)
}

// finestra tiene aperta la pagina con apri o, se manca WebView2, con ripiego. Alla fine ferma bene il lavoro in corso.
func finestra(srv *server.Server, url, pagina string, apri func(url string, domanda func() string) error,
	ripiego func(indirizzo, domanda func() string, sospesi func() bool)) error {
	defer srv.ChiudiTrasferimento(attesaChiusura)
	indirizzo := func() string { return indirizzoFinestra(url, srv.NuovaChiave(), pagina) }
	domanda := func() string { return domandaChiusura(srv.LavoroInCorso(), srv.NomiInSospeso()) }
	if err := apri(indirizzo(), domanda); !errors.Is(err, gui.ErrNoWebView2) {
		return err
	}
	ripiego(indirizzo, domanda, srv.NomiInSospeso)
	return nil
}
