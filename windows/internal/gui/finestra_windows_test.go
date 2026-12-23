package gui

import (
	"bytes"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime/debug"
	"strings"
	"syscall"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"

	"lanterna/internal/winapi"
)

// Le prove con la finestra vera rilanciano questo programma, che allora apre solo quella.
func TestMain(m *testing.M) {
	if url := os.Getenv("POLARIS_PROVA_FINESTRA"); url != "" {
		if os.Getenv("POLARIS_PROVA_MEMORIA") != "" {
			debug.SetGCPercent(1)
			go sporca()
		}
		if err := Run(url, func() string { return "" }); err != nil {
			log.Fatal(err)
		}
		return
	}
	m.Run()
}

var sporco []byte

// sporca riempie e libera memoria, un giga in tutto, come fa l'analisi mentre la finestra si apre.
func sporca() {
	for range 2000 {
		for n := 64; n <= 512; n += 16 {
			for range 64 {
				sporco = bytes.Repeat([]byte("x"), n)
			}
		}
	}
}

const nelBrowser = "WebView2 non parte, si passa al browser"

// finestra è la finestra di Polaris aperta in un altro processo, sulla pagina di una prova: la pagina racconta com'è con le
// richieste a "?…".
type finestra struct {
	pid    uint32
	dice   chan string
	chiusa chan struct{}
	errori bytes.Buffer
}

// apriFinestra la apre con i diritti di chi (0 = quelli della prova) e i dati di WebView2 in dati.
func apriFinestra(t *testing.T, dati string, chi windows.Token, pagina string, ambiente ...string) *finestra {
	t.Helper()
	f := &finestra{dice: make(chan string, 100), chiusa: make(chan struct{})}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.RawQuery != "" {
			f.dice <- r.URL.RawQuery
			return
		}
		w.Header().Set("Content-Type", "text/html")
		io.WriteString(w, "<script>"+pagina+"</script>")
	}))
	t.Cleanup(srv.Close)
	figlio := exec.Command(os.Args[0])
	figlio.Env = append(append(os.Environ(), "LOCALAPPDATA="+dati, "POLARIS_PROVA_FINESTRA="+srv.URL), ambiente...)
	figlio.Stderr, figlio.SysProcAttr = &f.errori, &syscall.SysProcAttr{Token: syscall.Token(chi)}
	figlio.WaitDelay = 5 * time.Second // i processi di WebView2 tengono aperto lo stesso canale degli errori
	if err := figlio.Start(); err != nil {
		t.Fatal(err)
	}
	f.pid = uint32(figlio.Process.Pid)
	go func() { figlio.Wait(); close(f.chiusa) }()
	t.Cleanup(func() { figlio.Process.Kill(); <-f.chiusa })
	return f
}

// racconta aspetta dalla pagina, per un minuto, un racconto che vada bene. Se la finestra si chiude da sola è un errore, tranne
// quando Polaris passa al browser.
func (f *finestra) racconta(t *testing.T, vaBene func(url.Values) bool) string {
	t.Helper()
	fine, ultimo := time.After(time.Minute), "niente"
	for {
		select {
		case ultimo = <-f.dice:
			if q, err := url.ParseQuery(ultimo); err == nil && vaBene(q) {
				return ultimo
			}
		case <-f.chiusa:
			if strings.Contains(f.errori.String(), ErrNoWebView2.Error()) {
				return nelBrowser
			}
			perche, _, _ := strings.Cut(f.errori.String(), "\n") // il resto è l'elenco delle chiamate, con i percorsi
			t.Errorf("Polaris si è chiuso da solo: %s", perche)
			return ultimo
		case <-fine:
			t.Errorf("la pagina non racconta quello che si aspettava; per ultimo: %s", ultimo)
			return ultimo
		}
	}
}

// datiFinestra è una cartella per i dati di WebView2, che tiene i file ancora un momento dopo la finestra.
func datiFinestra(t *testing.T) string {
	dir := t.TempDir()
	t.Cleanup(func() {
		for range 40 {
			if os.RemoveAll(filepath.Join(dir, "STARNET Polaris")) == nil {
				return
			}
			time.Sleep(250 * time.Millisecond)
		}
	})
	return dir
}

// go-webview2 non tiene il percorso dei dati che passa a Windows: se intanto Go ne riusa la memoria, WebView2 riceve un
// pezzo dell'analisi al posto del percorso (visto il 23/12/2026 su un PC) e la finestra resta vuota.
func TestMemoriaWindows(t *testing.T) {
	f := apriFinestra(t, datiFinestra(t), 0, `fetch("?aperta=1")`, "POLARIS_PROVA_MEMORIA=1")
	f.racconta(t, func(q url.Values) bool { return q.Has("aperta") })
}

// Con la finestra ridotta a icona il cielo non si disegna e la musica tace, perché la pagina sa di non vedersi. Microsoft dice al
// programma di avvisarla; WebView2 (qui la versione 158) se ne accorge da solo, e la pagina non si crede larga zero.
func TestRidottaWindows(t *testing.T) {
	const minimizza, ripristina = 6, 9 // SW_MINIMIZE, SW_RESTORE
	mostra := windows.NewLazySystemDLL("user32.dll").NewProc("ShowWindowAsync")
	f := apriFinestra(t, datiFinestra(t), 0, `let f = 0;
		(function giro() { f++; requestAnimationFrame(giro) })();
		setInterval(() => { fetch("?vista=" + document.visibilityState + "&larga=" + innerWidth + "&fotogrammi=" + f); f = 0 }, 1000)`)
	siVede := func(q url.Values) bool { return q.Get("vista") == "visible" && q.Get("fotogrammi") != "0" }
	prima := f.racconta(t, siVede)
	var h windows.HWND
	windows.EnumWindows(windows.NewCallback(func(w windows.HWND, _ uintptr) uintptr {
		var pid uint32
		if windows.GetWindowThreadProcessId(w, &pid); pid == f.pid && windows.IsWindowVisible(w) {
			h = w
			return 0
		}
		return 1
	}), nil)
	if h == 0 {
		t.Fatal("finestra non trovata")
	}
	mostra.Call(uintptr(h), minimizza)
	ridotta := f.racconta(t, func(q url.Values) bool { return q.Get("vista") == "hidden" && q.Get("fotogrammi") == "0" })
	mostra.Call(uintptr(h), ripristina)
	dopo := f.racconta(t, siVede)
	t.Logf("aperta: %s; ridotta a icona: %s; di nuovo aperta: %s", prima, ridotta, dopo)
	q, _ := url.ParseQuery(prima)
	if larga := "larga=" + q.Get("larga") + "&"; !strings.Contains(ridotta, larga) || !strings.Contains(dopo, larga) {
		t.Error("la pagina ha cambiato larghezza")
	}
}

// «Riavvia come amministratore» apre la seconda finestra mentre la prima c'è ancora. Da amministratore WebView2 non legge le
// variabili d'ambiente (learn.microsoft.com/microsoft-edge/webview2/concepts/security): le due finestre non hanno gli stessi
// argomenti, e nella stessa cartella la seconda non si apre. Il secondo giro lo fa apposta: Polaris deve passare al browser.
func TestDueFinestreWindows(t *testing.T) {
	if !winapi.Elevated() {
		t.Skip("serve avviarla da amministratore")
	}
	const pagina = `const c = new AudioContext(); setTimeout(() => fetch("?audio=" + c.state), 1000)`
	audio := func(q url.Values) bool { return q.Has("audio") } // running se può suonare senza un clic
	normale := gettoneNormale(t)
	for _, insieme := range []bool{false, true} {
		dir := datiFinestra(t)
		var ambiente []string
		if insieme {
			ambiente = []string{"WEBVIEW2_USER_DATA_FOLDER=" + filepath.Join(dir, "STARNET Polaris", "Finestra amministratore")}
		}
		prima := apriFinestra(t, dir, normale, pagina, ambiente...).racconta(t, audio)
		seconda := apriFinestra(t, dir, 0, pagina).racconta(t, audio)
		cartelle, _ := filepath.Glob(filepath.Join(dir, "STARNET Polaris", "*"))
		for i, c := range cartelle {
			cartelle[i] = filepath.Base(c)
		}
		t.Logf("cartelle %q; normale: %s; da amministratore: %s", cartelle, prima, seconda)
		if !insieme && (prima != "audio=running" || !strings.HasPrefix(seconda, "audio=")) {
			t.Error("le due finestre non stanno aperte insieme, o in quella normale l'audio aspetta un clic")
		}
	}
}

// gettoneNormale è il gettone di questo processo senza i diritti di amministratore, come quello che Windows dà ai programmi
// aperti con un doppio clic.
func gettoneNormale(t *testing.T) (normale windows.Token) {
	t.Helper()
	bene := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	var mio windows.Token
	bene(windows.OpenProcessToken(windows.CurrentProcess(), windows.TOKEN_ALL_ACCESS, &mio))
	defer mio.Close()
	const luaToken = 4 // LUA_TOKEN
	if r, _, err := windows.NewLazySystemDLL("advapi32.dll").NewProc("CreateRestrictedToken").Call(uintptr(mio), luaToken,
		0, 0, 0, 0, 0, 0, uintptr(unsafe.Pointer(&normale))); r == 0 {
		t.Fatal(err)
	}
	t.Cleanup(func() { normale.Close() })
	medio, err := windows.CreateWellKnownSid(windows.WinMediumLabelSid)
	bene(err)
	livello := windows.Tokenmandatorylabel{Label: windows.SIDAndAttributes{Sid: medio, Attributes: windows.SE_GROUP_INTEGRITY}}
	bene(windows.SetTokenInformation(normale, windows.TokenIntegrityLevel, (*byte)(unsafe.Pointer(&livello)), livello.Size()))
	// Quello che crea è dell'utente e non del gruppo Administrators: altrimenti i processi di WebView2 non si aprono tra loro.
	io, err := mio.GetTokenUser()
	bene(err)
	sistema, err := windows.CreateWellKnownSid(windows.WinLocalSystemSid)
	bene(err)
	var chi []windows.EXPLICIT_ACCESS
	for _, sid := range []*windows.SID{io.User.Sid, sistema} {
		chi = append(chi, windows.EXPLICIT_ACCESS{AccessPermissions: windows.GENERIC_ALL, AccessMode: windows.GRANT_ACCESS,
			Trustee: windows.TRUSTEE{TrusteeForm: windows.TRUSTEE_IS_SID, TrusteeValue: windows.TrusteeValueFromSID(sid)}})
	}
	acl, err := windows.ACLFromEntries(chi, nil)
	bene(err)
	bene(windows.SetTokenInformation(normale, windows.TokenDefaultDacl, (*byte)(unsafe.Pointer(&acl)), uint32(unsafe.Sizeof(acl))))
	bene(windows.SetTokenInformation(normale, windows.TokenOwner, (*byte)(unsafe.Pointer(&io.User.Sid)), uint32(unsafe.Sizeof(io.User.Sid))))
	return normale
}
