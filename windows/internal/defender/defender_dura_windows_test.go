//go:build windows

package defender

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"lanterna/internal/winps"
)

// Queste prove tolgono le firme a Defender, lo occupano e chiudono la rete: solo sulla macchina usa e getta di GitHub, nel passo
// che le chiede.
func soloSuRichiesta(t *testing.T) (exe, dir string) {
	t.Helper()
	exe, err := tool()
	if err != nil || os.Getenv("GITHUB_ACTIONS") != "true" || os.Getenv("POLARIS_PROVA_DEFENDER") == "" {
		t.Skip("solo nel passo dedicato della CI")
	}
	dir = t.TempDir()
	scrivi(t, filepath.Join(dir, "prova.com"), eicar())
	return exe, dir
}

// controlla guarda la cartella con il file di prova e racconta com'è andata.
func controlla(t *testing.T, dir string) (*Result, error) {
	t.Helper()
	inizio := time.Now()
	r, err := Run(t.Context(), Custom, dir, func(p *Prep) {
		t.Logf("preparazione in %v: %s", time.Since(inizio).Round(100*time.Millisecond), racconta(p))
	})
	if err == nil && len(r.Found) != 1 {
		t.Errorf("minacce trovate: %d", len(r.Found))
	}
	t.Logf("controllo finito in %v: %v", time.Since(inizio).Round(100*time.Millisecond), err)
	return r, err
}

// Un PC rimasto indietro: le firme tornano quelle di partenza, e prima del controllo arrivano le nuove.
func TestDuraFirmeTolteWindows(t *testing.T) {
	exe, dir := soloSuRichiesta(t)
	err := command(t.Context(), exe, "-RemoveDefinitions", "-All").Run()
	var prima Prep
	leggi(t.Context(), &prima)
	t.Logf("firme tolte: %v; %s", err, racconta(&prima))
	r, err := controlla(t, dir)
	if err != nil || !r.Prep.Updated || r.Prep.SignatureAgeDays == nil || *r.Prep.SignatureAgeDays > 1 {
		t.Errorf("firme non aggiornate: %v", err)
	}
}

// Defender sta già facendo una scansione rapida, come può succedere da solo: il controllo si fa lo stesso, o dice perché no.
func TestDuraOccupatoWindows(t *testing.T) {
	exe, dir := soloSuRichiesta(t)
	rapida := command(t.Context(), exe, "-Scan", "-ScanType", "1")
	if err := rapida.Start(); err != nil {
		t.Fatal(err)
	}
	time.Sleep(5 * time.Second)
	if _, err := controlla(t, dir); err != nil && !strings.Contains(err.Error(), cause["0x8050111C"]) {
		t.Error(err)
	}
	_ = command(t.Context(), exe, CancelArgs...).Run()
	_ = rapida.Wait()
}

// Senza Internet il controllo si fa con le firme che ci sono, e si sa. La chiude il firewall di Windows, tranne al programma che
// tiene la macchina collegata a GitHub.
func TestDuraSenzaInternetWindows(t *testing.T) {
	_, dir := soloSuRichiesta(t)
	ps := func(script string) {
		if out, err := winps.Command(context.Background(), script).CombinedOutput(); err != nil {
			t.Errorf("firewall: %v %s", err, out)
		}
	}
	t.Cleanup(func() { ps(`Set-NetFirewallProfile -All -DefaultOutboundAction Allow`) })
	ps(`Get-Process Runner.*, hosted-compute* -ErrorAction SilentlyContinue | Where-Object Path | Select-Object -ExpandProperty Path -Unique | ` +
		`ForEach-Object { New-NetFirewallRule -DisplayName 'Prova di Polaris' -Direction Outbound -Program $_ -Action Allow | Out-Null }; ` +
		`Set-NetFirewallProfile -All -Enabled True -DefaultOutboundAction Block`)
	r, err := controlla(t, dir)
	if err != nil || r.Prep.Network != Offline || r.Prep.Updated {
		t.Errorf("senza Internet: %v", err)
	}
}
