package defender

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"errors"
	"math/big"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"lanterna/internal/scan"
)

func TestArgs(t *testing.T) {
	for action, want := range map[string]string{Quick: "-Scan -ScanType 1", Full: "-Scan -ScanType 2", Update: "-SignatureUpdate",
		Custom: `-Scan -ScanType 3 -File E:\ -DisableRemediation`} {
		a, err := Args(action, `E:\`)
		if err != nil || strings.Join(a, " ") != want {
			t.Errorf("%s: %v %v", action, a, err)
		}
	}
	if _, err := Args("rm -rf", ""); err == nil {
		t.Error("azione arbitraria accettata")
	}
	if _, err := Args(Custom, ""); err == nil {
		t.Error("controllo senza percorso accettato")
	}
	if Timeouts[Full] < Timeouts[Quick] || Timeouts[Update] == 0 {
		t.Error("tempi massimi")
	}
}

func TestCheckExit(t *testing.T) {
	if CheckExit(Quick, 0, "") != nil || CheckExit(Full, 2, "found 1 threats") != nil {
		t.Error("esiti riusciti scambiati per errori")
	}
	// Per l'aggiornamento il codice 2 è un errore.
	if CheckExit(Update, 2, "") == nil {
		t.Error("aggiornamento fallito accettato")
	}
	err := CheckExit(Quick, -2147024891, "Scan starting...\r\nCmdTool: Failed with hr = 0x80070005. Check C:\\...\\MpCmdRun.log for more information\r\n")
	if err == nil || !strings.Contains(err.Error(), "0x80070005") || !strings.Contains(err.Error(), "-2147024891") {
		t.Errorf("errore: %v", err)
	}
	// Anche una scansione che non parte finisce con il codice 2: non è «nessuna minaccia». Il registro, che sta nel profilo
	// dell'utente, non si nomina.
	const spento = "CmdTool: Failed with hr = 0x800106BA. Check C:\\Users\\MARIO~1\\AppData\\Local\\Temp\\MpCmdRun.log for more information\r\n"
	for _, action := range []string{Quick, Full, Custom} {
		err := CheckExit(action, 2, spento)
		if err == nil || !strings.Contains(err.Error(), "altro antivirus") || !strings.Contains(err.Error(), "0x800106BA") || strings.Contains(err.Error(), "MARIO") {
			t.Errorf("%s: scansione non partita: %v", action, err)
		}
	}
}

// L'uscita di MpCmdRun con -DisableRemediation: è in Latin-1, con «?» al posto degli altri caratteri.
const trovate = "Scan starting...\r\nScan finished.\r\nScanning E:\\ found 2 threats.\r\n\r\n" +
	"<===========================LIST OF DETECTED THREATS==========================>\r\n" +
	"----------------------------- Threat information ------------------------------\r\n" +
	"Threat                  : Virus:DOS/EICAR_Test_File\r\n" +
	"Resources               : 3 total\r\n" +
	"    file                : E:\\Universit\xe0\\eicar.com\r\n" +
	"    containerfile       : E:\\archivi\\eicar.zip\r\n" +
	"    file                : E:\\archivi\\eicar.zip->dentro/eicar.com\r\n" +
	"-------------------------------------------------------------------------------\r\n" +
	"----------------------------- Threat information ------------------------------\r\n" +
	"Threat                  : HackTool:Win32/ProduKey\r\n" +
	"Resources               : 1 total\r\n" +
	"    file                : E:\\strumenti\\ProduKey.exe\r\n" +
	"-------------------------------------------------------------------------------\r\n"

func TestParseFound(t *testing.T) {
	got := ParseFound([]byte(trovate))
	want := []Found{
		{Name: "Virus:DOS/EICAR_Test_File", Files: []string{`E:\Università\eicar.com`, `E:\archivi\eicar.zip`}},
		{Name: "HackTool:Win32/ProduKey", Files: []string{`E:\strumenti\ProduKey.exe`}},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("trovate:\n%q\nattese:\n%q", got, want)
	}
	if got := ParseFound([]byte("Scan starting...\r\nScan finished.\r\nScanning E:\\ found no threats.\r\n")); len(got) != 0 {
		t.Errorf("trovate senza minacce: %q", got)
	}
}

// I caratteri che MpCmdRun non sa scrivere diventano «?»: il file vero si ritrova guardando nella cartella.
func TestVeri(t *testing.T) {
	dir := t.TempDir()
	sep := string(filepath.Separator)
	for _, n := range []string{"日本 €.exe", "日本 $.exe", "Łódź", "perché.txt"} {
		if err := os.WriteFile(filepath.Join(dir, n), nil, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	for scritto, atteso := range map[string][]string{
		"?? ?.exe":     {"日本 €.exe"},
		"?\u00f3d?":    {"Łódź"},
		"perché.txt":   {"perché.txt"},
		"?? sparito.x": {"?? sparito.x"}, // non c'è più: resta com'è scritto
	} {
		for i := range atteso {
			atteso[i] = dir + sep + atteso[i]
		}
		if got := veri(dir + sep + scritto); !reflect.DeepEqual(got, atteso) {
			t.Errorf("%q: %q, attesi %q", scritto, got, atteso)
		}
	}
	if s := scrive("è 😀 €"); s != "è ?? ?" {
		t.Errorf("scritto: %q", s)
	}
}

func TestNewSinceAndMessage(t *testing.T) {
	start := time.Date(2026, 10, 18, 10, 0, 0, 0, time.UTC)
	threats := []scan.Threat{
		{Name: "Trojan:Win32/Wacatac.B!ml", Detected: "2026-10-18T10:03:00Z"},
		{Name: "PUA:Win32/Presenoker", Detected: "2026-09-01T08:00:00Z"},
		{Name: "Senza data"},
	}
	if n := NewSince(threats, start); n != 1 {
		t.Fatalf("nuove minacce: %d", n)
	}
	if m := Message(Full, 1, nil); !strings.Contains(m, "completa") || !strings.Contains(m, "1 minaccia") {
		t.Errorf("messaggio: %s", m)
	}
	if m := Message(Quick, 0, nil); !strings.Contains(m, "nessuna nuova minaccia") {
		t.Errorf("messaggio: %s", m)
	}
	for n, want := range map[int]string{0: "Nessuna minaccia trovata.", 1: "Trovata 1 minaccia.", 3: "Trovate 3 minacce."} {
		if m := Message(Custom, n, nil); m != want {
			t.Errorf("messaggio: %s", m)
		}
	}
	if m := Message(Update, 0, &scan.DefenderInfo{SignatureVersion: "1.419.123.0"}); m != "Firme aggiornate: versione 1.419.123.0." {
		t.Errorf("messaggio: %s", m)
	}
}

// Prima di un controllo le firme si aggiornano. L'età si legge dopo: un aggiornamento riuscito può lasciarle vecchie, se le
// decide un server dell'azienda.
func TestPrepara(t *testing.T) {
	const venti = 20
	guasto := errors.New("il servizio Windows Update è disattivato (0x80070422)")
	for nome, c := range map[string]struct {
		err  error
		rete string
		want Prep
	}{
		"aggiornate":     {nil, Online, Prep{Updated: true, Network: Online}},
		"non aggiornate": {guasto, Blocked, Prep{UpdateError: guasto.Error(), Network: Blocked}},
		"senza Internet": {guasto, Offline, Prep{UpdateError: guasto.Error(), Network: Offline}},
	} {
		aggiornate := false
		got := prepara(t.Context(), func(context.Context) error { aggiornate = true; return c.err },
			func(context.Context) string { return c.rete },
			func(_ context.Context, p *Prep) {
				if !aggiornate {
					t.Errorf("%s: l'età delle firme è quella di prima", nome)
				}
				p.SignatureAgeDays, p.Cloud = scan.Ptr(venti), scan.Ptr(true)
			})
		c.want.SignatureAgeDays, c.want.Cloud = scan.Ptr(venti), scan.Ptr(true)
		if !reflect.DeepEqual(*got, c.want) {
			t.Errorf("%s: %+v", nome, *got)
		}
	}
}

// Un aggiornamento che non finisce non tiene fermo il controllo: senza Internet si aspetta poco, e «Interrompi» vale subito.
func TestPreparaTempi(t *testing.T) {
	niente := func(context.Context, *Prep) {}
	// dura è un aggiornamento che riesce dopo quel tempo.
	dura := func(d time.Duration) func(context.Context) error {
		return func(ctx context.Context) error {
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(d):
				return nil
			}
		}
	}
	for nome, c := range map[string]struct {
		aggiorna func(context.Context) error
		rete     string
		attesa   time.Duration // quanto ci mette la prova di rete
		ferma    time.Duration // quando si preme «Interrompi»; 0 = mai
		tempo    time.Duration
		errore   string
	}{
		"non finisce":                {dura(time.Hour), Online, 0, 0, attesaFirme, "l'aggiornamento non è finito in tempo"},
		"non finisce senza Internet": {dura(time.Hour), Offline, 2 * time.Second, 0, 2*time.Second + attesaOffline, "l'aggiornamento non è finito in tempo"},
		"si interrompe":              {dura(time.Hour), Online, 0, 3 * time.Second, 3 * time.Second, "l'aggiornamento non è finito in tempo"},
		"finisce in tempo":           {dura(attesaOffline - time.Second), Offline, 0, 0, attesaOffline - time.Second, ""},
		// Riuscito, anche se la prova di rete ha poi superato il tempo dato all'aggiornamento.
		"riuscito prima del resto": {dura(5 * time.Second), Online, attesaFirme + time.Second, 0, attesaFirme + time.Second, ""},
	} {
		t.Run(nome, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				ctx, ferma := context.WithCancel(t.Context())
				defer ferma()
				if c.ferma > 0 {
					time.AfterFunc(c.ferma, ferma)
				}
				inizio := time.Now()
				p := prepara(ctx, c.aggiorna, func(context.Context) string { time.Sleep(c.attesa); return c.rete }, niente)
				if d := time.Since(inizio); d != c.tempo || p.UpdateError != c.errore || p.Updated != (c.errore == "") {
					t.Errorf("in %v: %+v", d, p)
				}
			})
		})
	}
}

// Poco dopo l'accensione Windows si aggiorna da solo, e un secondo aggiornamento non può partire: si aspetta il primo.
func TestPreparaAspettaWindows(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		volte := 0
		p := prepara(t.Context(), func(context.Context) error {
			if volte++; volte < 3 {
				return CheckExit(Update, 2, "ERROR: Signature Update failed with hr=0x80070652\r\nCmdTool: Failed with hr = 0x80070652. Check C:\\x.log for more information")
			}
			return nil
		}, func(context.Context) string { return Online }, func(context.Context, *Prep) {})
		if !p.Updated || volte != 3 {
			t.Errorf("dopo %d volte: %+v", volte, p)
		}
	})
}

// Vale una risposta qualsiasi, ma del servizio di Microsoft: un firewall che apre le connessioni cifrate risponde con un
// certificato suo, che Defender rifiuta. Se il servizio non c'è, un altro sito dice se manca Internet. Se qualcuno risponde ma
// non si capisce (un proxy che vuole la password, la data del PC sbagliata), non si sa.
func TestRaggiunge(t *testing.T) {
	servizio := func(chi string) *httptest.Server {
		chiave, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if err != nil {
			t.Fatal(err)
		}
		c := &x509.Certificate{SerialNumber: big.NewInt(1), Subject: pkix.Name{Organization: []string{chi}}, NotAfter: time.Now().Add(time.Hour), IPAddresses: []net.IP{net.IPv4(127, 0, 0, 1)}}
		der, err := x509.CreateCertificate(rand.Reader, c, c, chiave.Public(), chiave)
		if err != nil {
			t.Fatal(err)
		}
		s := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusServiceUnavailable) }))
		s.TLS = &tls.Config{Certificates: []tls.Certificate{{Certificate: [][]byte{der}, PrivateKey: chiave}}}
		s.StartTLS()
		t.Cleanup(s.Close)
		return s
	}
	microsoft, firewall, altro := servizio("Microsoft Corporation"), servizio("Studio Rossi"), httptest.NewServer(http.NotFoundHandler())
	defer altro.Close()
	giu := httptest.NewServer(http.NotFoundHandler())
	giu.Close()
	muto := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { panic(http.ErrAbortHandler) }))
	defer muto.Close()
	for nome, c := range map[string]struct {
		cloud, altri string
		want         string
	}{
		"risponde":             {microsoft.URL, giu.URL, Online},
		"risponde il firewall": {firewall.URL, altro.URL, Blocked},
		"non risponde":         {giu.URL, altro.URL, Blocked},
		"manca Internet":       {giu.URL, giu.URL, Offline},
		"non si capisce":       {giu.URL, muto.URL, ""},
	} {
		cliente := microsoft.Client()
		cliente.Transport.(*http.Transport).TLSClientConfig = &tls.Config{InsecureSkipVerify: true} // il PC si fida di tutti e due
		if got := raggiunge(t.Context(), cliente, c.cloud, []string{c.altri}); got != c.want {
			t.Errorf("%s: %q", nome, got)
		}
	}
}

// La protezione cloud: 0 è spenta, 1 e 2 accesa. Un valore che manca non è «spenta».
func TestCloud(t *testing.T) {
	si, no := scan.Ptr(true), scan.Ptr(false)
	for uscita, want := range map[string]*bool{"2\r\n": si, "1\r\n": si, "0\r\n": no, "\r\n": nil, "": nil, "Get-MpPreference : errore 0": nil} {
		if got := cloud([]byte(uscita)); !reflect.DeepEqual(got, want) {
			t.Errorf("%q: %v", uscita, got)
		}
	}
}

// MpCmdRun scrive gli errori in più modi, anche con le lettere minuscole: la spiegazione è la stessa.
func TestCause(t *testing.T) {
	for uscita, want := range map[string]string{
		"ERROR: Signature Update failed with hr=0x800106ba\r\nCmdTool: Failed with hr = 0x800106ba. Check C:\\Users\\mario\\MpCmdRun.log for more information": "altro antivirus (0x800106BA)",
		"ERROR: Signature Update failed with hr=80072EE7":                                                                     "non si arriva al server degli aggiornamenti (0x80072EE7)",
		"CmdTool: Failed with hr = 0x80070422. Check C:\\x.log":                                                               "Windows Update è disattivato (0x80070422)",
		"ERROR: Another scan already in progress, cannot start scan\r\nCmdTool: Failed with hr = 0x8050111c. Check C:\\x.log": "un'altra scansione",
	} {
		if err := CheckExit(Update, 2, uscita); err == nil || !strings.Contains(err.Error(), want) || strings.Contains(err.Error(), "mario") {
			t.Errorf("%q: %v", uscita, err)
		}
	}
	// In un aggiornamento un file che manca è suo, non quello da controllare.
	const manca = "CmdTool: Failed with hr = 0x80070002. Check C:\\x.log"
	if a, c := CheckExit(Update, 2, manca), CheckExit(Custom, 2, manca); a.Error() != "errore 0x80070002" || c.Error() != "il percorso non c'è più (0x80070002)" {
		t.Errorf("aggiornamento: %v; controllo: %v", a, c)
	}
	// Un file infetto può avere un nome che somiglia a un errore.
	if err := CheckExit(Custom, 2, "Threat                  : Virus:DOS/EICAR_Test_File\r\n    file                : E:\\pagina&hr=20261227.htm\r\n"); err != nil {
		t.Errorf("minaccia persa: %v", err)
	}
}
