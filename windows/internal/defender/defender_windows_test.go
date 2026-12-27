//go:build windows

package defender

import (
	"archive/zip"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"time"
)

func scrivi(t *testing.T, p string, contenuto []byte) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(p), 0o777); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, contenuto, 0o666); err != nil {
		t.Fatal("scrittura non riuscita")
	}
}

func racconta(p *Prep) string {
	valore := func(v any) string {
		if r := reflect.ValueOf(v); !r.IsNil() {
			return fmt.Sprint(r.Elem())
		}
		return "non misurata"
	}
	return fmt.Sprintf("firme aggiornate %v %s, età %s, protezione cloud %s, passivo %v, servizio cloud %q",
		p.Updated, p.UpdateError, valore(p.SignatureAgeDays), valore(p.Cloud), p.Passive, p.Network)
}

// eicar è il file di prova che gli antivirus riconoscono apposta, scritto a pezzi se no lo farebbe scattare questo file.
func eicar() []byte {
	return []byte(strings.Replace(`X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-#-TEST-FILE!$H+H*`, "#", "ANTIVIRUS", 1))
}

// Il controllo vero: una cartella pulita, poi una con il file di prova EICAR, da solo e dentro uno zip. EICAR non è un virus,
// è un testo che gli antivirus riconoscono apposta: si usa solo sulle macchine della CI, perché su un PC vero farebbe scattare
// l'avviso di Windows.
func TestControlloWindows(t *testing.T) {
	if err := Available(); err != nil {
		t.Skip(err)
	}
	dir := filepath.Join(t.TempDir(), "Università 日本 €")
	scrivi(t, filepath.Join(dir, "pulito.txt"), []byte("niente"))
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Minute)
	defer cancel()
	// Prima del controllo le firme si aggiornano davvero, e si legge il resto.
	var prep *Prep
	inizio := time.Now()
	r, err := Run(ctx, Custom, dir, func(p *Prep) {
		prep = p
		t.Logf("preparazione in %v: %s", time.Since(inizio).Round(100*time.Millisecond), racconta(p))
	})
	if err != nil {
		t.Fatalf("cartella pulita: %v", err)
	}
	if prep == nil || r.Prep != prep {
		t.Fatal("la preparazione non è arrivata prima del controllo e nell'esito")
	}
	if prep.Updated == (prep.UpdateError != "") || prep.Cloud == nil || !prep.Updated && prep.SignatureAgeDays == nil {
		t.Errorf("preparazione: %+v", prep)
	}
	t.Logf("cartella pulita: %q in %d ms", r.Message, r.DurationMs)
	if len(r.Found) != 0 || r.Message != "Nessuna minaccia trovata." || r.Path != dir {
		t.Fatalf("cartella pulita: %d minacce", len(r.Found))
	}
	nonParte := func(*Prep) { t.Error("un percorso che non si può controllare ha aggiornato le firme per niente") }
	if _, err := Run(ctx, Custom, dir+"-manca", nonParte); err == nil {
		t.Error("una cartella che non c'è risulta controllata")
	}
	if _, err := Run(ctx, Custom, `\\server\condivisa`, nonParte); err == nil {
		t.Error("una cartella di rete risulta controllata")
	}
	if os.Getenv("GITHUB_ACTIONS") != "true" {
		return
	}

	solo, archivio := filepath.Join(dir, "sotto", "prova ✓.com"), filepath.Join(dir, "archivio.zip")
	scrivi(t, solo, eicar())
	f, err := os.Create(archivio)
	if err != nil {
		t.Fatal(err)
	}
	z := zip.NewWriter(f)
	w, _ := z.Create("dentro/prova.com")
	_, _ = w.Write(eicar())
	if err := errors.Join(z.Close(), f.Close()); err != nil {
		t.Fatal(err)
	}
	if r, err = Run(ctx, Custom, dir, func(*Prep) {}); err != nil {
		t.Fatalf("cartella con EICAR: %v", err)
	}
	trovati := map[string]bool{}
	for _, m := range r.Found {
		t.Logf("trovata %s in %d file", m.Name, len(m.Files))
		for _, p := range m.Files {
			trovati[strings.ToLower(filepath.Base(p))] = true
			if _, err := os.Stat(p); err != nil {
				t.Errorf("%s: il percorso trovato non è quello di un file", filepath.Base(p))
			}
		}
	}
	if !trovati["prova ✓.com"] || !trovati["archivio.zip"] || len(trovati) != 2 {
		t.Errorf("file trovati: %v", trovati)
	}
	for _, p := range []string{solo, archivio} { // il controllo non tocca niente
		if _, err := os.Stat(p); err != nil {
			t.Errorf("%s non c'è più dopo il controllo", filepath.Base(p))
		}
	}
}

// lavoroDefender è il tempo di processore usato finora dal servizio di Defender.
func lavoroDefender(t *testing.T) time.Duration {
	t.Helper()
	out, err := exec.Command("powershell.exe", "-NoProfile", "-Command",
		`(Get-CimInstance Win32_PerfRawData_PerfProc_Process -Filter "Name='MsMpEng'").PercentProcessorTime`).Output()
	n, errN := strconv.ParseInt(strings.TrimSpace(string(out)), 10, 64)
	if err != nil || errN != nil {
		t.Skip("il lavoro del servizio di Defender non si legge")
	}
	return time.Duration(n) * 100 // unità da 100 ns
}

// Interrompere vuol dire fermare anche il servizio, che se no terrebbe occupata la penna.
func TestInterrompiWindows(t *testing.T) {
	if err := Available(); err != nil {
		t.Skip(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	var inizio time.Duration
	if _, err := Run(ctx, Custom, os.Getenv("SystemRoot"), func(*Prep) {
		inizio = lavoroDefender(t)
		time.AfterFunc(6*time.Second, cancel)
	}); err == nil {
		t.Skip("il controllo è finito prima dell'interruzione")
	} else if !errors.Is(err, context.Canceled) {
		t.Fatalf("interrotto: %v", err)
	}
	durante := lavoroDefender(t) - inizio
	time.Sleep(3 * time.Second)
	prima, ora := lavoroDefender(t), time.Now()
	time.Sleep(5 * time.Second)
	dopo := lavoroDefender(t) - prima
	t.Logf("lavoro di Defender: %v durante il controllo, %v nei %v dopo l'interruzione", durante, dopo, time.Since(ora).Round(time.Second))
	if durante > time.Second && dopo > durante/4 {
		t.Error("Defender continua a lavorare dopo l'interruzione")
	}
}

// Vale anche mentre le firme si aggiornano: il controllo non comincia.
func TestInterrompiAggiornamentoWindows(t *testing.T) {
	if err := Available(); err != nil {
		t.Skip(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	time.AfterFunc(300*time.Millisecond, cancel)
	inizio := time.Now()
	_, err := Run(ctx, Custom, t.TempDir(), func(*Prep) { t.Error("il controllo è cominciato lo stesso") })
	if d := time.Since(inizio); !errors.Is(err, context.Canceled) || d > 10*time.Second {
		t.Errorf("dopo %v: %v", d, err)
	}
}
