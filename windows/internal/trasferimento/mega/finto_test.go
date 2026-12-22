package mega

import (
	"bytes"
	"context"
	"errors"
	"slices"
	"testing"
	"time"
)

var ctx = context.Background()

// manda carica un file intero, come fa il caricamento vero ma senza controlli.
func manda(c Cloud, madre Nodo, nome string, dati []byte) (Nodo, error) {
	v, err := c.Apri(ctx, madre, nome, int64(len(dati)))
	if err != nil {
		return Nodo{}, err
	}
	for i, n := range v.Pezzi() {
		if err := v.Manda(ctx, i, dati[:n]); err != nil {
			return Nodo{}, err
		}
		dati = dati[n:]
	}
	return v.Chiudi(ctx)
}

func nomi(t *testing.T, c Cloud, n Nodo) (v []string) {
	t.Helper()
	figli, err := c.Figli(ctx, n)
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range figli {
		v = append(v, f.Nome)
	}
	slices.Sort(v)
	return v
}

func TestFinto(t *testing.T) {
	f := NuovoFinto("prova@example.com", 1000)
	radice, err := f.Radice(ctx)
	if err != nil || !radice.Cartella {
		t.Fatalf("radice %+v %v", radice, err)
	}
	dir, err := f.CreaCartella(ctx, radice, "copia")
	if err != nil || !dir.Cartella || dir.Nome != "copia" {
		t.Fatalf("cartella %+v %v", dir, err)
	}
	n, err := manda(f, dir, "a.txt", []byte("ciao"))
	if err != nil || n.Nome != "a.txt" || n.Byte != 4 || n.Cartella || time.Since(n.Modifica) > time.Minute {
		t.Fatalf("file %+v %v", n, err)
	}
	if v := nomi(t, f, dir); !slices.Equal(v, []string{"a.txt"}) {
		t.Errorf("figli %v", v)
	}
	var b bytes.Buffer
	if err := f.Scarica(ctx, n, &b); err != nil || b.String() != "ciao" {
		t.Errorf("riscaricato %q %v", b.String(), err)
	}
	if q, err := f.Quota(ctx); err != nil || q != (Quota{Usato: 4, Totale: 1000}) {
		t.Errorf("quota %+v %v", q, err)
	}
	if err := f.Rinomina(ctx, n, "b.txt"); err != nil {
		t.Error(err)
	}
	if v := nomi(t, f, dir); !slices.Equal(v, []string{"b.txt"}) {
		t.Errorf("dopo la rinomina %v", v)
	}
	if err := f.Cancella(ctx, n); err != nil {
		t.Error(err)
	}
	if v := nomi(t, f, dir); len(v) != 0 {
		t.Errorf("dopo la cancellazione %v", v)
	}
	if q, _ := f.Quota(ctx); q.Usato != 0 {
		t.Errorf("quota dopo la cancellazione %+v", q)
	}

	// Senza Chiudi non nasce niente.
	v, err := f.Apri(ctx, dir, "c.txt", 3)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := v.Chiudi(ctx); err == nil {
		t.Error("chiuso senza i suoi pezzi")
	}
	if err := v.Manda(ctx, 0, []byte("abc")); err != nil {
		t.Fatal(err)
	}
	if v := nomi(t, f, dir); len(v) != 0 {
		t.Errorf("un caricamento mai chiuso ha lasciato %v", v)
	}

	if _, err := manda(NuovoFinto("", 3), radice, "grosso", []byte("quattro")); Classe(err) != "spazio" {
		t.Errorf("oltre lo spazio: %v", err)
	}

	guasto := errors.New("guasto")
	f.Inietta("Manda", 2, guasto)
	for i, voluto := range []error{guasto, guasto, nil} {
		if _, err := manda(f, dir, "d.txt", []byte("x")); err != voluto {
			t.Errorf("tentativo %d: %v, voluto %v", i+1, err, voluto)
		}
	}
	if v := nomi(t, f, dir); !slices.Equal(v, []string{"d.txt"}) {
		t.Errorf("dopo i tentativi %v", v)
	}
}
