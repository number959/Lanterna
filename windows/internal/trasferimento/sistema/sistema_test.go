package sistema

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestPercorsoLungo(t *testing.T) {
	for p, voluto := range map[string]string{
		`C:\a`:     `\\?\C:\a`,
		`C:/a/b`:   `\\?\C:\a\b`,
		`\\srv\x`:  `\\?\UNC\srv\x`,
		`\\?\C:\a`: `\\?\C:\a`,
		`\\.\C:`:   `\\.\C:`,
		`a\b`:      `a\b`,
		`.`:        `.`,
		`C:a`:      `C:a`,
		``:         ``,
	} {
		if l := PercorsoLungo(p); l != voluto {
			t.Errorf("PercorsoLungo(%q) = %q, voluto %q", p, l, voluto)
		}
	}
}

func TestRipieghi(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("i ripieghi valgono solo fuori da Windows")
	}
	dir := t.TempDir()
	p := filepath.Join(dir, "a.txt")
	if err := os.WriteFile(p, []byte("ciao"), 0o666); err != nil {
		t.Fatal(err)
	}
	f, err := ApriLettura(p, Modo{Backup: true})
	if err != nil {
		t.Fatal(err)
	}
	b, err := io.ReadAll(f)
	f.Close()
	if err != nil || string(b) != "ciao" {
		t.Errorf("ApriLettura: %q (%v)", b, err)
	}

	h := sha256.New()
	diretto, err := RileggiSenzaCache(p, h)
	if voluta := sha256.Sum256([]byte("ciao")); err != nil || diretto || string(h.Sum(nil)) != string(voluta[:]) {
		t.Errorf("RileggiSenzaCache: diretto %v, impronta %x (%v)", diretto, h.Sum(nil), err)
	}

	link := filepath.Join(dir, "collegamento")
	if err := os.Symlink(p, link); err != nil {
		t.Fatal(err)
	}
	for percorso, voluto := range map[string]bool{link: true, p: false, dir: false} {
		if fi, err := os.Lstat(percorso); err != nil || Collegamento(fi) != voluto {
			t.Errorf("Collegamento(%s) diverso da %v (%v)", filepath.Base(percorso), voluto, err)
		}
	}

	modifica := time.Date(2020, 1, 2, 3, 4, 5, 0, time.UTC)
	w, err := os.OpenFile(p, os.O_WRONLY, 0)
	if err != nil {
		t.Fatal(err)
	}
	err = ImpostaDate(w, time.Time{}, modifica)
	w.Close()
	if fi, _ := os.Stat(p); err != nil || !fi.ModTime().Equal(modifica) {
		t.Errorf("ImpostaDate: %v (%v)", fi.ModTime(), err)
	}

	if !ProcessoVivo(os.Getpid(), AvvioProcesso()) {
		t.Error("questo processo non risulta vivo")
	}
	if err := Riavvia(nil); !errors.Is(err, ErrNonDisponibile) {
		t.Errorf("Riavvia: %v, voluto ErrNonDisponibile", err)
	}
	if err := RiapriDaExplorer(); !errors.Is(err, ErrNonDisponibile) {
		t.Errorf("RiapriDaExplorer: %v, voluto ErrNonDisponibile", err)
	}
	if AccessoControllatoAttivo() {
		t.Error("Accesso alle cartelle controllato risulta attivo fuori da Windows")
	}
}

func TestRinominaSenzaSostituire(t *testing.T) { provaRinomina(t, t.TempDir()) }

// provaRinomina controlla che RinominaSenzaSostituire sposti un file, e che con la destinazione già presente dia
// fs.ErrExist e lasci com'erano tutti e due i file. I messaggi non dicono i percorsi: contengono il nome dell'utente.
func provaRinomina(t *testing.T, dir string) {
	t.Helper()
	da, a := filepath.Join(dir, "da.txt"), filepath.Join(dir, "a.txt")
	scrivi(t, da, "nuovo")
	scrivi(t, a, "dell'utente")
	if err := RinominaSenzaSostituire(da, a); !errors.Is(err, fs.ErrExist) {
		t.Errorf("destinazione già presente: errore %d, voluto fs.ErrExist", codice(err))
	}
	if n, u := leggi(t, da), leggi(t, a); n != "nuovo" || u != "dell'utente" {
		t.Errorf("dopo il rifiuto i file contengono %q e %q", n, u)
	}

	libero := filepath.Join(dir, "libero.txt")
	if err := RinominaSenzaSostituire(da, libero); err != nil {
		t.Fatalf("nome libero: errore %d", codice(err))
	}
	if c := leggi(t, libero); c != "nuovo" {
		t.Errorf("il file spostato contiene %q", c)
	}
	if _, err := os.Lstat(PercorsoLungo(da)); !errors.Is(err, fs.ErrNotExist) {
		t.Error("il file c'è ancora anche con il nome di prima")
	}
}

func TestCreaNuovo(t *testing.T) { provaCreaNuovo(t, t.TempDir()) }

// provaCreaNuovo controlla che CreaNuovo crei solo file che non ci sono, con e senza scrittura diretta.
func provaCreaNuovo(t *testing.T, dir string) {
	t.Helper()
	presente := filepath.Join(dir, "presente.txt")
	scrivi(t, presente, "dell'utente")
	for _, diretta := range []bool{false, true} {
		if f, err := CreaNuovo(presente, diretta); !errors.Is(err, fs.ErrExist) {
			t.Errorf("file già presente (diretta %v): errore %d, voluto fs.ErrExist", diretta, codice(err))
			f.Close()
		}
		if c := leggi(t, presente); c != "dell'utente" {
			t.Errorf("il file già presente ora contiene %q", c)
		}

		nuovo := filepath.Join(dir, fmt.Sprintf("nuovo %v.txt", diretta))
		f, err := CreaNuovo(nuovo, diretta)
		if err != nil {
			t.Fatalf("file nuovo (diretta %v): errore %d", diretta, codice(err))
		}
		modifica := time.Date(2020, 1, 2, 3, 4, 5, 0, time.UTC)
		_, errS := f.WriteString("scritto")
		errD := ImpostaDate(f, modifica, modifica) // il ritorno mette le date sull'handle ancora aperto
		if errC := f.Close(); errS != nil || errD != nil || errC != nil {
			t.Errorf("scrittura %d, date %d, chiusura %d", codice(errS), codice(errD), codice(errC))
		}
		if c := leggi(t, nuovo); c != "scritto" {
			t.Errorf("il file nuovo contiene %q", c)
		}
		if fi, err := os.Stat(PercorsoLungo(nuovo)); err != nil || !fi.ModTime().Equal(modifica) {
			t.Errorf("data del file nuovo non rimessa (diretta %v)", diretta)
		}
	}
}

func TestCreaCartella(t *testing.T) { provaCreaCartella(t, t.TempDir()) }

func provaCreaCartella(t *testing.T, dir string) {
	t.Helper()
	nuova := filepath.Join(dir, "nuova")
	if err := CreaCartella(nuova); err != nil {
		t.Fatalf("cartella nuova: errore %d", codice(err))
	}
	if err := CreaCartella(nuova); !errors.Is(err, fs.ErrExist) {
		t.Errorf("cartella che c'è già: errore %d, voluto fs.ErrExist", codice(err))
	}
	if err := CreaCartella(filepath.Join(dir, "manca", "nuova")); !errors.Is(err, fs.ErrNotExist) {
		t.Errorf("cartella in una che non c'è: errore %d, voluto fs.ErrNotExist", codice(err))
	}
	dentro := filepath.Join(nuova, "dentro.txt")
	scrivi(t, dentro, "x")
	if c := leggi(t, dentro); c != "x" {
		t.Errorf("il file nella cartella nuova contiene %q", c)
	}
}

// Un'anteprima di Windows 11 (build 26300) dice «esiste già» per ogni nome nuovo quando il percorso passa da una
// giunzione: si riprova dalla cartella vera. Un nome occupato davvero resta occupato.
func TestDallaCartellaVera(t *testing.T) {
	dir := t.TempDir()
	vera, link := filepath.Join(dir, "vera"), filepath.Join(dir, "link")
	if err := errors.Join(os.Mkdir(vera, 0o777), os.Symlink(vera, link)); err != nil {
		t.Fatalf("collegamento di prova: errore %d", codice(err))
	}
	giri := 0
	crea := func(p string) error {
		giri++
		if strings.Contains(p, "link") {
			return syscall.EEXIST
		}
		return os.Mkdir(p, 0o777)
	}
	for _, c := range []struct {
		nome   string
		voluto error
		giri   int
	}{{"nuova", nil, 2}, {"nuova", fs.ErrExist, 1}, {"manca/nuova", fs.ErrNotExist, 1}} {
		giri = 0
		if err := dallaCartellaVera(filepath.Join(link, c.nome), crea); !errors.Is(err, c.voluto) || giri != c.giri {
			t.Errorf("%s: errore %d in %d giri, voluti %d", c.nome, codice(err), giri, c.giri)
		}
	}
	if fi, err := os.Stat(filepath.Join(vera, "nuova")); err != nil || !fi.IsDir() {
		t.Error("la cartella nuova non è in quella vera")
	}
	giri = 0
	if err := dallaCartellaVera(filepath.Join(vera, "manca", "nuova"), crea); !errors.Is(err, fs.ErrNotExist) || giri != 1 {
		t.Errorf("un altro errore: %d in %d giri", codice(err), giri)
	}
}

func TestServerRisponde(t *testing.T) {
	dir := t.TempDir()
	if !ServerRisponde(dir, 10*time.Second) {
		t.Error("una cartella che c'è non risponde")
	}
	if ServerRisponde(filepath.Join(dir, "non c'è"), 10*time.Second) {
		t.Error("una cartella che non c'è risponde")
	}
}

func scrivi(t *testing.T, p, testo string) {
	t.Helper()
	if err := os.WriteFile(PercorsoLungo(p), []byte(testo), 0o666); err != nil {
		t.Fatalf("file di prova non scritto: errore %d", codice(err))
	}
}

func leggi(t *testing.T, p string) string {
	t.Helper()
	b, err := os.ReadFile(PercorsoLungo(p))
	if err != nil {
		t.Errorf("file non letto: errore %d", codice(err))
	}
	return string(b)
}

// codice è il numero dell'errore del sistema (0 se non c'è): si può stampare nella CI, il messaggio no.
func codice(err error) int {
	var n syscall.Errno
	if errors.As(err, &n) {
		return int(n)
	}
	if err != nil {
		return -1
	}
	return 0
}
