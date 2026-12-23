package gui

import (
	"bytes"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"syscall"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"

	"lanterna/internal/winapi"
)

// TestDueFinestreWindows rilancia questo programma, che allora apre solo una finestra.
func TestMain(m *testing.M) {
	if url := os.Getenv("POLARIS_PROVA_FINESTRA"); url != "" {
		if err := Run(url, func() string { return "" }); err != nil {
			log.Fatal(err)
		}
		return
	}
	m.Run()
}

// «Riavvia come amministratore» apre la seconda finestra mentre la prima c'è ancora. Da amministratore WebView2 non legge le
// variabili d'ambiente (learn.microsoft.com/microsoft-edge/webview2/concepts/security): le due finestre non hanno gli stessi
// argomenti, e nella stessa cartella la seconda non si apre. Lì si guarda soltanto che cosa succede.
func TestDueFinestreWindows(t *testing.T) {
	if !winapi.Elevated() {
		t.Skip("serve avviarla da amministratore")
	}
	audio := make(chan string, 4)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if stato := r.URL.Query().Get("audio"); stato != "" {
			audio <- stato
			return
		}
		w.Header().Set("Content-Type", "text/html")
		io.WriteString(w, `<script>const c = new AudioContext(); setTimeout(() => fetch("?audio=" + c.state), 1000)</script>`)
	}))
	defer srv.Close()
	apri := func(dir string, chi windows.Token, ambiente ...string) string {
		var errori bytes.Buffer
		figlio := exec.Command(os.Args[0])
		figlio.Env = append(append(os.Environ(), "LOCALAPPDATA="+dir, "POLARIS_PROVA_FINESTRA="+srv.URL), ambiente...)
		figlio.Stderr, figlio.SysProcAttr = &errori, &syscall.SysProcAttr{Token: syscall.Token(chi)}
		if err := figlio.Start(); err != nil {
			t.Fatal(err)
		}
		chiusa := make(chan struct{})
		go func() { figlio.Wait(); close(chiusa) }()
		t.Cleanup(func() { figlio.Process.Kill(); <-chiusa })
		select {
		case stato := <-audio:
			return "aperta, audio " + stato
		case <-chiusa:
			return "non si apre: " + figlio.ProcessState.String() + " " + errori.String()
		case <-time.After(time.Minute):
			return "non risponde"
		}
	}
	normale := gettoneNormale(t)
	for _, insieme := range []bool{false, true} {
		dir := t.TempDir()
		t.Cleanup(func() { // WebView2 tiene i file ancora un momento dopo la finestra
			for range 40 {
				if os.RemoveAll(filepath.Join(dir, "STARNET Polaris")) == nil {
					return
				}
				time.Sleep(250 * time.Millisecond)
			}
		})
		var ambiente []string
		if insieme {
			ambiente = []string{"WEBVIEW2_USER_DATA_FOLDER=" + filepath.Join(dir, "STARNET Polaris", "Finestra amministratore")}
		}
		prima, seconda := apri(dir, normale, ambiente...), apri(dir, 0)
		cartelle, _ := filepath.Glob(filepath.Join(dir, "STARNET Polaris", "*"))
		for i, c := range cartelle {
			cartelle[i] = filepath.Base(c)
		}
		t.Logf("cartelle %q; normale: %s; da amministratore: %s", cartelle, prima, seconda)
		if !insieme && (prima != "aperta, audio running" || !strings.HasPrefix(seconda, "aperta")) {
			t.Error("le due finestre non stanno aperte insieme, o in quella normale l'audio aspetta un clic")
		}
	}
}

// gettoneNormale è il gettone di questo processo senza i diritti di amministratore, come quello che Windows dà ai programmi
// aperti con un doppio clic.
func gettoneNormale(t *testing.T) (normale windows.Token) {
	t.Helper()
	var mio windows.Token
	if err := windows.OpenProcessToken(windows.CurrentProcess(), windows.TOKEN_ALL_ACCESS, &mio); err != nil {
		t.Fatal(err)
	}
	defer mio.Close()
	const luaToken = 4 // LUA_TOKEN
	if r, _, err := windows.NewLazySystemDLL("advapi32.dll").NewProc("CreateRestrictedToken").Call(uintptr(mio), luaToken,
		0, 0, 0, 0, 0, 0, uintptr(unsafe.Pointer(&normale))); r == 0 {
		t.Fatal(err)
	}
	t.Cleanup(func() { normale.Close() })
	medio, err := windows.CreateWellKnownSid(windows.WinMediumLabelSid)
	if err != nil {
		t.Fatal(err)
	}
	livello := windows.Tokenmandatorylabel{Label: windows.SIDAndAttributes{Sid: medio, Attributes: windows.SE_GROUP_INTEGRITY}}
	if err := windows.SetTokenInformation(normale, windows.TokenIntegrityLevel, (*byte)(unsafe.Pointer(&livello)), livello.Size()); err != nil {
		t.Fatal(err)
	}
	return normale
}

// Con un lavoro in corso la finestra si chiude solo dopo la risposta. Si prova con una finestra nascosta, senza WebView2.
func TestChiusuraWindows(t *testing.T) {
	runtime.LockOSThread() // una finestra è del thread che la crea
	defer runtime.UnlockOSThread()
	const (
		wmClose         = 0x0010
		wmGetTextLength = 0x000E
	)
	user32 := windows.NewLazySystemDLL("user32.dll")
	crea, manda, esiste := user32.NewProc("CreateWindowExW"), user32.NewProc("SendMessageW"), user32.NewProc("IsWindow")
	classe, _ := windows.UTF16PtrFromString("STATIC")
	titolo, _ := windows.UTF16PtrFromString("prova")
	finestra := func() uintptr {
		h, _, err := crea.Call(0, uintptr(unsafe.Pointer(classe)), uintptr(unsafe.Pointer(titolo)), 0, 0, 0, 10, 10, 0, 0, 0, 0)
		if h == 0 {
			t.Fatalf("finestra di prova: %v", err)
		}
		return h
	}
	chiusa := func(h uintptr) bool {
		manda.Call(h, wmClose, 0, 0)
		r, _, _ := esiste.Call(h)
		return r == 0
	}

	h, testo, resta := finestra(), "La copia è ancora in corso.", true
	var chieste []string
	chiediPrima(h, func() string { return testo }, func(hwnd uintptr, domanda string) bool {
		chieste = append(chieste, domanda)
		if hwnd != h {
			t.Error("la domanda non è della finestra")
		}
		manda.Call(h, wmClose, 0, 0) // «Chiudi» dalla barra delle applicazioni con la domanda già aperta
		return resta
	})
	if n, _, _ := manda.Call(h, wmGetTextLength, 0, 0); n != 5 {
		t.Errorf("gli altri messaggi non arrivano alla finestra: titolo di %d caratteri", n)
	}
	if chiusa(h) {
		t.Fatal("risposto Sì, la finestra si è chiusa")
	}
	resta = false
	if !chiusa(h) {
		t.Error("risposto No, la finestra è ancora aperta")
	}
	if want := []string{testo, testo}; !slices.Equal(chieste, want) {
		t.Errorf("domande %q", chieste)
	}

	h, testo, chieste = finestra(), "", nil
	chiediPrima(h, func() string { return testo }, func(uintptr, string) bool { t.Error("domanda senza motivo"); return true })
	if !chiusa(h) {
		t.Error("senza lavori in corso la finestra resta aperta")
	}
}
