package ritorno

import (
	"strings"
	"testing"
	"unicode/utf16"
)

func TestCorreggiNome(t *testing.T) {
	for nome, voluto := range map[string]string{
		"a<b>.txt":         "a_b_.txt",
		`a:b"c/d\e|f?g*h`:  "a_b_c_d_e_f_g_h",
		"a\x01b\x1f":       "a_b_",
		"nome. ":           "nome",
		"nome...":          "nome",
		". .":              "_",
		"CON":              "CON_",
		"CON.txt":          "CON_.txt",
		"con.tar.gz":       "con_.tar.gz",
		"nul .txt":         "nul _.txt",
		"lpt9.log":         "lpt9_.log",
		"AUX.":             "AUX_",
		"COM10":            "COM10",
		"COM0":             "COM0",
		"console.txt":      "console.txt",
		".gitignore":       ".gitignore",
		"perché così €.md": "perché così €.md",
	} {
		n, cambiato := CorreggiNome(nome)
		if n != voluto || cambiato != (nome != voluto) {
			t.Errorf("CorreggiNome(%q) = %q, %v; voluto %q", nome, n, cambiato, voluto)
		}
	}
}

func TestEsclusoDalRitorno(t *testing.T) {
	casi := []struct {
		rel     string
		byte    int64
		inNota  bool
		escluso bool
	}{
		{"C/Users/mario/NTUSER.DAT", 1 << 20, false, true},
		{"C/Users/mario/ntuser.dat.LOG1", 1 << 20, false, true},
		{"C/Users/mario/ntuser.ini", 20, false, true},
		{"C/Users/mario/ntuser guida.docx", 20, false, false},
		{"C/Users/mario/AppData/Local/Microsoft/Windows/UsrClass.dat", 1 << 20, false, true},
		{"D/Dati/~$x.docx", 4096, false, true},
		{"D/Dati/~$x.docx", 4097, false, false},
		{"D/Dati/Thumbs.db", 1 << 20, false, true},
		{"D/Dati/ehthumbs.db", 1 << 20, false, true},
		{"D/Dati/x.OST", 1 << 20, false, true},
		{"D/Dati/a.polaris-parziale", 1, false, true},
		{"D/Dati/a.vega-parziale", 1, false, true},
		{"C/Users/mario/Documents/desktop.ini", 100, true, true},
		{"C/Users/mario/Documents/Progetti/desktop.ini", 100, false, false},
		{"C/Users/mario/Documents/Guida al file.ost.pdf", 100, true, false},
	}
	for _, c := range casi {
		if r := EsclusoDalRitorno(c.rel, c.byte, c.inNota); (r != "") != c.escluso {
			t.Errorf("EsclusoDalRitorno(%q, %d, %v) = %q, voluto escluso %v", c.rel, c.byte, c.inNota, r, c.escluso)
		}
	}
}

func TestMargine(t *testing.T) {
	for totale, voluto := range map[int64]int64{10e9: 2e9, 40e9: 2e9, 100e9: 5e9, 2000e9: 100e9} {
		if m := Margine(totale); m != voluto {
			t.Errorf("Margine(%d) = %d, voluto %d", totale, m, voluto)
		}
	}
}

func TestNomeDalPCVecchio(t *testing.T) {
	for _, c := range []struct {
		nome   string
		n      int
		voluto string
	}{
		{"a.txt", 1, "a (dal PC vecchio).txt"},
		{"a.txt", 2, "a (dal PC vecchio 2).txt"},
		{"LEGGIMI", 1, "LEGGIMI (dal PC vecchio)"},
		{".gitignore", 1, ".gitignore (dal PC vecchio)"},
		{"archivio.tar.gz", 3, "archivio.tar (dal PC vecchio 3).gz"},
		{"Relazione 2.0 finale", 1, "Relazione 2.0 finale (dal PC vecchio)"}, // un'estensione non ha spazi
	} {
		if n := NomeDalPCVecchio(c.nome, c.n); n != c.voluto {
			t.Errorf("NomeDalPCVecchio(%q, %d) = %q, voluto %q", c.nome, c.n, n, c.voluto)
		}
	}

	// Un nome di Windows ha al massimo 255 caratteri (UTF-16): si accorcia quello di prima, non l'estensione.
	lungo := NomeDalPCVecchio(strings.Repeat("è🙂", 80)+".docx", 1)
	if u := len(utf16.Encode([]rune(lungo))); u > 255 || u < 250 || !strings.HasPrefix(lungo, "è🙂è🙂") ||
		!strings.HasSuffix(lungo, " (dal PC vecchio).docx") || strings.ContainsRune(lungo, '\uFFFD') {
		t.Errorf("nome lungo: %d caratteri, %q", u, lungo)
	}
	if n := NomeDalPCVecchio(strings.Repeat("a", 251)+".txt", 1); n != strings.Repeat("a", 255-21)+" (dal PC vecchio).txt" {
		t.Errorf("nome lungo: %d caratteri invece di 255", len(n))
	}
}
