package asset

import (
	"reflect"
	"strings"
	"testing"
)

// AssetScript passa a powershell.exe come argomento (winps.Command): con le
// virgolette protette deve restare ben sotto il limite della riga di comando
// di Windows (32767 caratteri, compresi percorso e opzioni di powershell.exe),
// come PSScript in pcinfo/win11_test.go.
func TestAssetScriptRigaDiComando(t *testing.T) {
	n := len(AssetScript) + 2*strings.Count(AssetScript, `"`) + strings.Count(AssetScript, `\`)
	if n > 30_000 {
		t.Errorf("script troppo lungo per la riga di comando: circa %d caratteri", n)
	}
	t.Logf("circa %d caratteri sulla riga di comando", n)
	for i, c := range AssetScript {
		if c < ' ' || c > '~' {
			t.Fatalf("carattere %q non ASCII stampabile alla posizione %d", c, i)
		}
	}
}

func TestAssetScriptLetture(t *testing.T) {
	for _, w := range []string{"Win32_ComputerSystem;", "Win32_ComputerSystemProduct", "Win32_BIOS", "Win32_BaseBoard",
		"Win32_Processor", "Win32_PhysicalMemory", "Win32_DiskDrive", "WmiMonitorID", "Win32_OperatingSystem",
		`Windows NT\CurrentVersion`, "AntiVirusProduct", "Win32_NetworkAdapterConfiguration", "PhysicalMediaType",
		"Win32_Printer", "Win32_TCPIPPrinterPort", "Win32_Share", `LanmanServer\Shares`, "Win32_MappedLogicalDisk",
		"Win32_UserProfile", `"HKLM:\SOFTWARE$u"`, `"HKLM:\SOFTWARE\WOW6432Node$u"`, `"HKCU:\SOFTWARE$u"`,
		"SoftwareLicensingProduct", "ConvertTo-Json"} {
		if !strings.Contains(AssetScript, w) {
			t.Errorf("manca %s nello script", w)
		}
	}
	// Ogni lettura CIM ha il suo tempo massimo, dato prima della prima lettura.
	if i := strings.Index(AssetScript, "$PSDefaultParameterValues['Get-CimInstance:OperationTimeoutSec']=15;"); i < 0 || i > strings.Index(AssetScript, "Get-CimInstance ") {
		t.Error("manca il tempo massimo delle letture CIM, o arriva dopo la prima lettura")
	}
	// L'attivazione, lenta, va per ultima.
	if strings.Index(AssetScript, "SoftwareLicensingProduct") < strings.LastIndex(AssetScript, "Get-ItemProperty") {
		t.Error("l'attivazione non è l'ultima lettura")
	}
	// Sola lettura: niente file scritti, niente registro cambiato.
	for _, bad := range []string{"Out-File", "Set-Content", "Export-Csv", "New-Item", "Add-Content", "Tee-Object",
		"Set-ItemProperty", "Remove-Item", ">"} {
		if strings.Contains(AssetScript, bad) {
			t.Errorf("lo script contiene %s", bad)
		}
	}
	// Dell'attivazione si legge solo lo stato, mai la chiave parziale.
	if strings.Contains(AssetScript, ".PartialProductKey") {
		t.Error("lo script legge la chiave di prodotto")
	}
}

// Ogni campo di grezzo deve avere la sua chiave nello script (encoding/json
// non distingue maiuscole e minuscole): un nome diverso da una parte
// lascerebbe quel dato sempre vuoto, e solo su Windows se ne accorgerebbe.
func TestAssetScriptChiavi(t *testing.T) {
	s := strings.ToLower(AssetScript)
	var visita func(tp reflect.Type, prefisso string)
	visita = func(tp reflect.Type, prefisso string) {
		for tp.Kind() == reflect.Pointer || tp.Kind() == reflect.Slice || tp.Kind() == reflect.Map {
			tp = tp.Elem()
		}
		if tp.Kind() != reflect.Struct {
			return
		}
		for i := range tp.NumField() {
			f := tp.Field(i)
			if k := prefisso + strings.ToLower(f.Name) + "="; !strings.Contains(s, k) {
				t.Errorf("manca %q nello script", k)
			}
			visita(f.Type, "")
		}
	}
	visita(reflect.TypeOf(grezzo{}), "$r.")
}
