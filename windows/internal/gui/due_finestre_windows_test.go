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
		if err := Run(url, func() string { return "" }); err != nil {
			log.Fatal(err)
		}
		return
	}
	m.Run()
}

const nelBrowser = "WebView2 non parte, si passa al browser"

// apriFinestra apre la finestra in un altro processo, con i diritti di chi (0 = quelli della prova) e i dati di WebView2 in
// dati, e dice com'è andata: aperta, e se l'audio può suonare senza un clic, oppure nelBrowser.
func apriFinestra(t *testing.T, dati string, chi windows.Token, ambiente ...string) string {
	t.Helper()
	audio := make(chan string, 1)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if stato := r.URL.Query().Get("audio"); stato != "" {
			audio <- stato
			return
		}
		w.Header().Set("Content-Type", "text/html")
		io.WriteString(w, `<script>const c = new AudioContext(); setTimeout(() => fetch("?audio=" + c.state), 1000)</script>`)
	}))
	t.Cleanup(srv.Close)
	var errori bytes.Buffer
	figlio := exec.Command(os.Args[0])
	figlio.Env = append(append(os.Environ(), "LOCALAPPDATA="+dati, "POLARIS_PROVA_FINESTRA="+srv.URL), ambiente...)
	figlio.Stderr, figlio.SysProcAttr = &errori, &syscall.SysProcAttr{Token: syscall.Token(chi)}
	figlio.WaitDelay = 5 * time.Second // i processi di WebView2 tengono aperto lo stesso canale degli errori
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
		if strings.Contains(errori.String(), ErrNoWebView2.Error()) {
			return nelBrowser
		}
		perche, _, _ := strings.Cut(errori.String(), "\n") // il resto è l'elenco delle chiamate, con i percorsi
		t.Errorf("Polaris si è chiuso da solo: %s", perche)
	case <-time.After(time.Minute):
		t.Error("la finestra non risponde")
	}
	return "niente"
}

// Se WebView2 non parte Polaris deve accorgersene, e passare al browser.
func TestFinestraNonRiuscitaWindows(t *testing.T) {
	if com := apriFinestra(t, os.Args[0], 0); com != nelBrowser {
		t.Errorf("con una cartella dei dati che non si può creare: %s", com)
	}
}

// «Riavvia come amministratore» apre la seconda finestra mentre la prima c'è ancora. Da amministratore WebView2 non legge le
// variabili d'ambiente (learn.microsoft.com/microsoft-edge/webview2/concepts/security): le due finestre non hanno gli stessi
// argomenti, e nella stessa cartella la seconda non si apre. Lì si guarda soltanto che cosa succede.
func TestDueFinestreWindows(t *testing.T) {
	if !winapi.Elevated() {
		t.Skip("serve avviarla da amministratore")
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
		prima, seconda := apriFinestra(t, dir, normale, ambiente...), apriFinestra(t, dir, 0)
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
