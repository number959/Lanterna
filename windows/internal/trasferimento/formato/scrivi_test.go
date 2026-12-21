package formato

import (
	"os"
	"path/filepath"
	"testing"
)

func nomiIn(t *testing.T, dir string) []string {
	t.Helper()
	voci, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var nomi []string
	for _, v := range voci {
		nomi = append(nomi, v.Name())
	}
	return nomi
}

func TestScriviAtomico(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "a.txt")
	for _, testo := range []string{"uno", "due"} {
		if err := ScriviAtomico(p, []byte(testo)); err != nil {
			t.Fatal(err)
		}
	}
	if b, err := os.ReadFile(p); err != nil || string(b) != "due" {
		t.Errorf("contenuto %q (%v), voluto «due»", b, err)
	}
	if n := nomiIn(t, dir); len(n) != 1 {
		t.Errorf("nella cartella %v, voluto solo a.txt", n)
	}

	manca := filepath.Join(dir, "manca")
	if err := ScriviAtomico(filepath.Join(manca, "b.txt"), []byte("x")); err == nil {
		t.Error("cartella mancante: nessun errore")
	}
	if _, err := os.Stat(manca); !os.IsNotExist(err) {
		t.Errorf("cartella mancante creata (%v)", err)
	}

	// Al posto del file c'è una cartella: la rinomina non riesce e il
	// temporaneo non deve restare.
	cartella := filepath.Join(dir, "cartella")
	if err := os.Mkdir(cartella, 0o777); err != nil {
		t.Fatal(err)
	}
	if err := ScriviAtomico(cartella, []byte("x")); err == nil {
		t.Error("rinomina su una cartella: nessun errore")
	}
	if n := nomiIn(t, dir); len(n) != 2 {
		t.Errorf("nella cartella %v, voluti solo a.txt e cartella", n)
	}
}
