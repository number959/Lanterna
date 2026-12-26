package defender

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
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
