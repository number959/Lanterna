package formato

import (
	"reflect"
	"strings"
	"testing"
)

func TestManifesto(t *testing.T) {
	h := strings.Repeat("ab", 32)
	for voluta, r := range map[string]Riga{
		h + " *C/Users/a b.txt\n": {Rel: "C/Users/a b.txt", Impronta: h, Riletto: true},
		h + "  C/Users/a.txt\n":   {Rel: `C\Users\a.txt`, Impronta: h}, // non ancora riletto
	} {
		if r.String() != voluta {
			t.Errorf("riga %q, voluta %q", r, voluta)
		}
	}

	vega := "\uFEFF" + h + " *C/Users/mario/a.txt\r\n" +
		strings.ToUpper(h) + `  C\Users\mario\B.TXT` + "\r\n" +
		"\r\n" +
		"riga rovinata\r\n" +
		strings.Repeat("0", 32) + " *C/x.txt\r\n" + // un MD5 in un manifesto SHA-256
		h + " *\r\n" + // senza percorso
		h + " *C/due.txt\n" + strings.Repeat("cd", 32) + "  C/Due.txt\n" + // lo stesso file due volte: vale l'ultima
		strings.Repeat("g", 64) + " *C/y.txt\n" + // non esadecimale
		h + " *C/foto.jp" // senza a capo in fondo: la penna si è staccata mentre si scriveva
	m, err := LeggiManifesto(strings.NewReader(vega))
	if err != nil {
		t.Fatal(err)
	}
	voluto := Manifesto{
		Algoritmo: "sha256",
		Righe: map[string]Riga{
			"c/users/mario/a.txt": {Rel: "C/Users/mario/a.txt", Impronta: h, Riletto: true},
			"c/users/mario/b.txt": {Rel: `C\Users\mario\B.TXT`, Impronta: h},
			"c/due.txt":           {Rel: "C/Due.txt", Impronta: strings.Repeat("cd", 32)},
		},
		Scartate: 5,
	}
	if !reflect.DeepEqual(m, voluto) {
		t.Errorf("Vega: %+v\nvoluto %+v", m, voluto)
	}

	m5 := strings.Repeat("0123456789abcdef", 2)
	iso := m5 + " *Documenti/a.txt\n" + m5 + " *Immagini/b.jpg\n"
	m, err = LeggiManifesto(strings.NewReader(iso))
	if err != nil || m.Algoritmo != "md5" || len(m.Righe) != 2 || m.Righe["immagini/b.jpg"].Impronta != m5 || m.Scartate != 0 {
		t.Errorf("ISO: %+v (%v)", m, err)
	}

	for rel, chiave := range map[string]string{
		`C\Users\A.TXT`: "c/users/a.txt",
		"./x/y":         "x/y",
		`.\x`:           "x",
		"/C/a":          "c/a",
	} {
		if k := ChiaveRel(rel); k != chiave {
			t.Errorf("ChiaveRel(%q) = %q, voluta %q", rel, k, chiave)
		}
	}
}
