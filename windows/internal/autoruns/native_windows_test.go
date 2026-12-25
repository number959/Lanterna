//go:build windows

package autoruns

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"golang.org/x/sys/windows"

	"lanterna/internal/scan"
)

// Prove su Windows reale (nella CI, da amministratore): le letture native
// restituiscono dati plausibili e nessun nome di account o cartella del
// profilo.

func nativeReader() reader {
	profile := os.Getenv("USERPROFILE")
	return reader{
		res: Resolver{Getenv: os.Getenv, Exists: func(p string) bool {
			st, err := os.Stat(p)
			return err == nil && !st.IsDir()
		}},
		cl: cleaner{profile: profile, user: os.Getenv("USERNAME")},
	}
}

// noPersonal controlla che nel JSON delle voci non ci siano il profilo
// dell'utente né il suo nome.
func noPersonal(t *testing.T, items []item) {
	t.Helper()
	var entries []any
	for _, it := range items {
		entries = append(entries, it.entry)
	}
	b, _ := json.Marshal(entries)
	low := strings.ToLower(string(b))
	if p := os.Getenv("USERPROFILE"); p != "" {
		if esc, _ := json.Marshal(strings.ToLower(p)); strings.Contains(low, strings.Trim(string(esc), `"`)) {
			t.Errorf("cartella del profilo nelle voci")
		}
	}
	for _, name := range []string{os.Getenv("USERNAME"), "runneradmin"} {
		if len(name) >= 3 && !commonWords[strings.ToLower(name)] && strings.Contains(low, strings.ToLower(name)) {
			t.Errorf("nome dell'account %q nelle voci", name)
		}
	}
}

// Windows scrive nel buffer indirizzi che puntano al buffer stesso: se Go sposta lo stack mentre si leggono, quelli vecchi non
// valgono più. Con efence la memoria restituita non si può leggere, e un indirizzo vecchio fa cadere il processo figlio invece
// di dare ogni tanto l'account sbagliato. Lo stack si sposta quando la pulizia della memoria passa proprio lì: perciò la si fa
// girare di continuo, e si legge da molte profondità.
func TestServizioStackWindows(t *testing.T) {
	if os.Getenv("POLARIS_PROVA_STACK") == "" {
		c := exec.Command(os.Args[0], "-test.run=^TestServizioStackWindows$")
		c.Env = append(os.Environ(), "POLARIS_PROVA_STACK=1", "GODEBUG=efence=1", "GOGC=1")
		if out, err := c.CombinedOutput(); err != nil {
			riga, _, _ := strings.Cut(string(out), "\n")
			t.Fatalf("%v: %s", err, riga)
		}
		return
	}
	m, err := windows.OpenSCManager(nil, nil, windows.SC_MANAGER_CONNECT)
	if err != nil {
		t.Fatal(err)
	}
	var sporco atomic.Pointer[[]byte]
	for range 4 {
		go func() {
			for i := 0; ; i++ {
				b := make([]byte, 16+i%64*16)
				sporco.Store(&b)
			}
		}()
	}
	var scendi func(n int, f func())
	scendi = func(n int, f func()) {
		if n > 0 {
			scendi(n-1, f)
			return
		}
		f()
	}
	var w sync.WaitGroup
	fine := time.Now().Add(3 * time.Second)
	for k := range 8 {
		w.Go(func() {
			for n := k; time.Now().Before(fine); n = (n + 8) % 1500 {
				r := rawService{Name: "EventLog"}
				fatto := make(chan error)
				go func() { scendi(n, func() { fatto <- serviceConfig(m, &r) }) }()
				if err := <-fatto; err != nil || !strings.EqualFold(r.Account, `NT AUTHORITY\LocalService`) {
					t.Errorf("profondità %d: %v, account %q", n, err, r.Account)
					return
				}
			}
		})
	}
	w.Wait()
}

func TestServicesWindows(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	r := readServices(ctx, nativeReader())
	if r.err != nil {
		t.Fatalf("lettura: %v", r.err)
	}
	cats := map[string]int{}
	starts := map[string]int{}
	svchost, withFile, noAccount := 0, 0, 0
	for _, it := range r.items {
		e := it.entry
		cats[e.Category]++
		starts[e.Start]++
		switch e.Account {
		case "", "system", "localservice", "networkservice", "user", "other":
		default:
			t.Errorf("account non ridotto a categoria: %q", e.Account)
		}
		if e.Category == "services" && e.Start != "" && e.Account == "" {
			noAccount++ // configurazione letta, account vuoto: «non letto» (decisione 4)
		}
		if strings.Contains(strings.ToLower(e.Command), "svchost") && !strings.EqualFold(baseOf(it.file), "svchost.exe") {
			svchost++
		}
		if it.file != "" {
			withFile++
		}
	}
	if len(r.items) < 50 || cats["services"] < 20 || cats["drivers"] < 20 || svchost < 10 || withFile < len(r.items)/2 {
		t.Errorf("servizi e driver: %d voci, categorie %v, svchost con ServiceDll %d, con file %d", len(r.items), cats, svchost, withFile)
	}
	noPersonal(t, r.items)
	t.Logf("%d voci, categorie %v, avvio %v, ServiceDll %d, servizi con l'account vuoto %d, negati %v", len(r.items), cats, starts, svchost, noAccount, r.denied)
}

func TestRegistryWindows(t *testing.T) {
	r := readRegistry(context.Background(), nativeReader())
	if r.err != nil {
		t.Fatalf("lettura: %v", r.err)
	}
	kinds := map[string]int{}
	for _, it := range r.items {
		kinds[it.entry.Kind]++
		if it.entry.Kind == "bootexecute" && !it.hijack && !strings.EqualFold(baseOf(it.file), "autochk.exe") {
			t.Errorf("BootExecute predefinito senza autochk.exe: %+v", it)
		}
		if it.entry.Kind == "userinit" && !it.hijack && !strings.EqualFold(baseOf(it.file), "userinit.exe") {
			t.Errorf("Userinit: %+v", it)
		}
	}
	// Su ogni Windows ci sono BootExecute, Shell e Userinit di Winlogon,
	// pacchetti di autenticazione LSA (msv1_0) e monitor di stampa.
	for _, k := range []string{"bootexecute", "shell", "userinit", "lsa-auth", "printmon"} {
		if kinds[k] == 0 {
			t.Errorf("nessuna voce %q: %v", k, kinds)
		}
	}
	noPersonal(t, r.items)
	t.Logf("%d voci: %v", len(r.items), kinds)
}

func TestTasksWindows(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	r := readTasks(ctx, nativeReader())
	if r.err != nil {
		t.Fatalf("lettura: %v", r.err)
	}
	if len(r.items) == 0 && len(r.denied) == 0 {
		t.Fatal("nessuna attività e nessun accesso negato")
	}
	triggers, withFile, runAs := map[string]int{}, 0, map[string]int{}
	for _, it := range r.items {
		e := it.entry
		for _, x := range e.Triggers {
			triggers[x]++
		}
		runAs[e.RunAs]++
		if it.file != "" {
			withFile++
		}
		if !strings.HasPrefix(e.Location, `\`) || e.LastResult == "" || !strings.HasPrefix(e.LastResult, "0x") {
			t.Errorf("attività: %+v", e)
		}
		if e.LastRun != "" {
			if _, err := time.Parse(time.RFC3339, e.LastRun); err != nil {
				t.Errorf("data non RFC 3339: %q", e.LastRun)
			}
			if strings.HasPrefix(e.LastRun, "1999-11-30") {
				t.Errorf("data simbolica delle attività mai eseguite: %s %s", e.Location, e.LastRun)
			}
		}
		// rundll32 con un'opzione prima della DLL (SystemRestore\SR,
		// Autochk\Proxy): il file eseguito è la DLL, non l'opzione.
		if strings.EqualFold(baseOf(it.file), "rundll32.exe") && it.target != "" && extOf(it.target) == "" {
			t.Errorf("rundll32 con un file eseguito senza estensione: %s → %s", e.Location, it.target)
		}
	}
	noPersonal(t, r.items)
	t.Logf("%d attività (con file %d), trigger %v, eseguite come %v, negati %v", len(r.items), withFile, triggers, runAs, r.denied)
}

// Targets legge virgolette e separatori come il vero cmd: due script che scrivono il loro nome dicono che cosa è partito.
func TestCmdWindows(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "con spazi")
	if err := os.MkdirAll(filepath.Join(dir, "x.cmd y"), 0o755); err != nil {
		t.Fatal("cartella di prova non creata")
	}
	sopra := filepath.Dir(dir) // senza spazi
	for _, f := range []string{filepath.Join(dir, "a.cmd"), filepath.Join(dir, "b.cmd"), filepath.Join(sopra, "a.cmd"), filepath.Join(dir, "x.cmd y", "b.cmd")} {
		if err := os.WriteFile(f, []byte("@echo "+stem(f)+"\r\n"), 0o644); err != nil {
			t.Fatal("script di prova non scritto")
		}
	}
	res := nativeReader().res
	for _, form := range []string{
		`/c "D\a.cmd"`,
		`/c "D\a.cmd" x`,
		`/c "D\a.cmd" "x y"`,
		`/c "D\a.cmd" & "D\b.cmd"`,
		`/c ""D\a.cmd" /x && "D\b.cmd""`,
		`/c ""D\a.cmd" /x"`,
		`/s /c ""D\a.cmd" & "D\b.cmd""`,
		`/s /c "D\a.cmd"`,
		`/c ".\a.cmd & .\b.cmd"`,
		`/c ".\a.cmd x"`,
		`/c .\a.cmd & .\b.cmd`,
		`/c .\a.cmd ^& .\b.cmd`,
		`/c .\a.cmd "& .\b.cmd"`,
		`/c (.\a.cmd & .\b.cmd)`,
		`/c ver>nul & .\a.cmd`,
		`/c .\a.cmd 2>&1`,
		`/c 2>nul .\a.cmd`,
		`/c (.\a.cmd & .\b.cmd) 2>nul`,
		`/c if exist .\a.cmd (.\a.cmd & .\b.cmd) else (.\b.cmd)`,
		`/c for %i in (.) do @(.\a.cmd & .\b.cmd)`,
		`/c .\a.cmd (x) & .\b.cmd`,
		`/c "D\a" x`,
		`/c "D\x.cmd y\b.cmd" z & .\a.cmd`,
		`/s /c "D\x.cmd y\b.cmd"`,
		`/c "E\a x"`,
		`/s /c "E\a x"`,
		`/c start /b "" "D\a.cmd"`,
		`/c start "" /b /D "D\." "D\a.cmd"`,
		`/c start /b E\"con spazi"\a.cmd x`,
		`/c start "D\a.cmd" /background`,
		`/c cd.. & "D\a.cmd"`,
		`/c %ComSpec% /c .\a.cmd & .\b.cmd`,
		`/c call "D\a.cmd" & .\b.cmd`,
		`/c @.\a.cmd&@.\b.cmd`,
	} {
		args := strings.NewReplacer(`D\`, dir+`\`, `E\`, sopra+`\`).Replace(form)
		c := exec.Command("cmd.exe")
		c.Dir = dir
		c.SysProcAttr = &windows.SysProcAttr{CmdLine: "cmd.exe " + args}
		out, _ := c.Output() // le forme che non trovano il programma escono con un errore
		ran, read := []string{}, []string{}
		for _, x := range strings.Fields(string(out)) {
			if x == "a" || x == "b" { // start /b lascia aperto un altro cmd, che scrive anche dov'è
				ran = append(ran, x)
			}
		}
		targets, _ := res.Targets("cmd.exe", args, false)
		for _, x := range targets {
			if n := stem(x); n == "a" || n == "b" { // «con», il pezzo prima dello spazio, cmd lo cerca e non lo trova
				read = append(read, n)
			}
		}
		if !reflect.DeepEqual(ran, read) {
			t.Errorf("%s: cmd ha eseguito %q, Polaris legge %q", form, ran, read)
		}
	}
}

func TestWMIWindows(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	r := readWMI(ctx, nativeReader())
	if r.err != nil {
		t.Fatalf("lettura: %v", r.err)
	}
	noPersonal(t, r.items)
	for _, it := range r.items {
		t.Logf("%s %s collegato=%v %s", it.entry.Namespace, it.entry.Consumer, it.entry.Bound, it.entry.Name)
	}
}

func TestCollectWindows(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	d, err := Collect(ctx)
	if d == nil {
		t.Fatalf("nessun dato: %v", err)
	}
	if err != nil {
		t.Logf("parti mancate: %v", err)
	}
	if d.Counts["services"].Total+d.Counts["drivers"].Total < 50 {
		t.Errorf("conteggi: %+v", d.Counts)
	}
	b, _ := json.Marshal(d)
	if p := os.Getenv("USERPROFILE"); p != "" {
		if esc, _ := json.Marshal(p); strings.Contains(strings.ToLower(string(b)), strings.ToLower(strings.Trim(string(esc), `"`))) {
			t.Error("cartella del profilo nel risultato")
		}
	}
	// Ogni «file mancante» manca davvero (osservazione c della CI: Edge
	// Update risultava mancante): si controlla il percorso sul disco.
	for _, e := range d.Entries {
		for _, f := range []*scan.FileFacts{e.File, e.Target} {
			if f == nil || !f.Missing || strings.Contains(f.Path, "‹") {
				continue
			}
			p := strings.Replace(f.Path, "%USERPROFILE%", os.Getenv("USERPROFILE"), 1)
			if _, err := os.Stat(p); err == nil {
				t.Errorf("%s/%s %q: segnato mancante ma il file c'è (%s)", e.Category, e.Kind, e.Name, p)
			} else if strings.Contains(strings.ToLower(p), "edgeupdate") {
				t.Logf("Edge Update mancante davvero: %s (%v)", p, err)
			}
		}
	}
	t.Logf("%d voci elencate; conteggi %+v; negati %v; parziale %v; amministratore %v", len(d.Entries), d.Counts, d.Denied, d.Partial, d.Elevated)
}
