package ritorno

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestGiornale(t *testing.T) {
	dir := t.TempDir()
	percorso := filepath.Join(dir, "STARNET Polaris", "ritorno.giornale")
	file := func(nome string) string {
		p := filepath.Join(dir, nome)
		if err := os.WriteFile(p, []byte("x"), 0o666); err != nil {
			t.Fatal(err)
		}
		return p
	}
	a, b, altro := file("a.txt.polaris-parziale"), file("b \"strano\"\n.txt.polaris-parziale"), file("x.polaris-parziale")
	utente := file("documento.txt")

	g, err := ApriGiornale(percorso)
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range []string{a, b} {
		if err := g.Annota(p); err != nil {
			t.Fatal(err)
		}
	}
	if err := g.Togli(a); err != nil {
		t.Fatal(err)
	}
	// Polaris si chiude qui, a metà di una riga, e qualcuno mette nel giornale un file che non è un parziale.
	g.Chiudi()
	f, err := os.OpenFile(percorso, os.O_APPEND|os.O_WRONLY, 0)
	if err != nil {
		t.Fatal(err)
	}
	f.WriteString("+\"" + utente + "\"\n+\"" + altro[:len(altro)-4])
	f.Close()

	if g, err = ApriGiornale(percorso); err != nil {
		t.Fatal(err)
	}
	if n, err := g.Pulisci(); n != 1 || err != nil {
		t.Errorf("cancellati %d (%v), voluto solo b", n, err)
	}
	for p, resta := range map[string]bool{a: true, b: false, altro: true, utente: true} {
		if _, err := os.Stat(p); (err == nil) != resta {
			t.Errorf("%q: c'è %v, voluto %v", filepath.Base(p), err == nil, resta)
		}
	}
	if n, err := g.Pulisci(); n != 0 || err != nil {
		t.Errorf("seconda pulizia: %d, %v", n, err)
	}
	g.Chiudi()

	// Il giornale non cresce senza fine, e quando si accorcia tiene i parziali ancora aperti.
	if g, err = ApriGiornale(percorso); err != nil {
		t.Fatal(err)
	}
	aperto := file("aperto.polaris-parziale")
	if err := g.Annota(aperto); err != nil {
		t.Fatal(err)
	}
	for range 3 * maxRighe / 2 {
		if err := errors.Join(g.Annota(a), g.Togli(a)); err != nil {
			t.Fatal(err)
		}
	}
	dati, err := os.ReadFile(percorso)
	if err != nil {
		t.Fatal(err)
	}
	if n := strings.Count(string(dati), "\n"); n > maxRighe+1 {
		t.Errorf("%d righe, al massimo %d", n, maxRighe)
	}
	g.Chiudi()
	if g, err = ApriGiornale(percorso); err != nil {
		t.Fatal(err)
	}
	defer g.Chiudi()
	if n, err := g.Pulisci(); n != 1 || err != nil {
		t.Errorf("dopo l'accorciamento: cancellati %d (%v), voluto 1", n, err)
	}
	if _, err := os.Stat(a); err != nil {
		t.Error("un parziale tolto dal giornale è stato cancellato")
	}
}

func TestGiornaleNonCancella(t *testing.T) {
	dir := t.TempDir()
	percorso := filepath.Join(dir, "ritorno.giornale")
	g, err := ApriGiornale(percorso)
	if err != nil {
		t.Fatal(err)
	}
	// Una cartella piena al posto del parziale: non si cancella, come un file tenuto aperto da un altro programma.
	pieno := filepath.Join(dir, "p.polaris-parziale")
	if err := os.MkdirAll(filepath.Join(pieno, "dentro"), 0o777); err != nil {
		t.Fatal(err)
	}
	g.Annota(pieno)
	g.Annota(filepath.Join(dir, "sparito.polaris-parziale"))
	if n, err := g.Pulisci(); n != 0 || err == nil {
		t.Errorf("cancellati %d, errore %v", n, err)
	}
	g.Chiudi()
	if g, err = ApriGiornale(percorso); err != nil {
		t.Fatal(err)
	}
	defer g.Chiudi()
	if err := os.Remove(filepath.Join(pieno, "dentro")); err != nil {
		t.Fatal(err)
	}
	if n, err := g.Pulisci(); n != 1 || err != nil {
		t.Errorf("la volta dopo: cancellati %d (%v), voluto 1", n, err)
	}
}
