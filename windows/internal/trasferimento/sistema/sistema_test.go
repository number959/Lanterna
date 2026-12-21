package sistema

import (
	"crypto/sha256"
	"errors"
	"io"
	"os"
	"path/filepath"
	"runtime"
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
}
