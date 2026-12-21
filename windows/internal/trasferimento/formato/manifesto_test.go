package formato

import (
	"reflect"
	"strings"
	"testing"
)

func TestManifesto(t *testing.T) {
	h := strings.Repeat("ab", 32)
	for rel, voluta := range map[string]string{
		"C/Users/a b.txt": h + " *C/Users/a b.txt\n",
		`C\Users\a.txt`:   h + " *C/Users/a.txt\n",
	} {
		if r := RigaManifesto(h, rel); r != voluta {
			t.Errorf("RigaManifesto(%q) = %q, voluta %q", rel, r, voluta)
		}
	}

	vega := "\uFEFF" + h + " *C/Users/mario/a.txt\r\n" +
		strings.ToUpper(h) + `  C\Users\mario\B.TXT` + "\r\n" +
		"\r\n" +
		"riga rovinata\r\n" +
		strings.Repeat("0", 32) + " *C/x.txt\r\n" + // un MD5 in un manifesto SHA-256
		h + " *\r\n" + // senza percorso
		strings.Repeat("g", 64) + " *C/y.txt" // non esadecimale, senza a capo in fondo
	m, err := LeggiManifesto(strings.NewReader(vega))
	if err != nil {
		t.Fatal(err)
	}
	voluto := Manifesto{
		Algoritmo: "sha256",
		Impronte:  map[string]string{"c/users/mario/a.txt": h, "c/users/mario/b.txt": h},
		Scartate:  4,
	}
	if !reflect.DeepEqual(m, voluto) {
		t.Errorf("Vega: %+v\nvoluto %+v", m, voluto)
	}

	m5 := strings.Repeat("0123456789abcdef", 2)
	iso := m5 + " *Documenti/a.txt\n" + m5 + " *Immagini/b.jpg\n"
	m, err = LeggiManifesto(strings.NewReader(iso))
	if err != nil || m.Algoritmo != "md5" || len(m.Impronte) != 2 || m.Impronte["immagini/b.jpg"] != m5 || m.Scartate != 0 {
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
