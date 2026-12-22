package mega

import (
	"maps"
	"os"
	"path/filepath"
	"testing"

	"lanterna/internal/trasferimento/formato"
)

// Il diario è quello del vecchio Vega (§13.1 di mega.md): due account sulla stessa penna non si mescolano.
const diarioDiVega = "SalvaDati-MEGA 1\n" +
	"A\tprova@example.com\n" +
	"F\t4\t1700000000000000000\tAbCdEfGh\t" + improntaCiao + "\tC\\Users\\Mario\\a.txt\n" +
	"F\t3\t1700000000000000001\tH0000002\t-\tcartella/con\ttabulazione.txt\n" +
	"A\taltro@example.com\n" +
	"F\t9\t1700000000000000002\tH0000003\t-\tdi un altro.txt\n" +
	"A\tprova@example.com\n" +
	"F\t5\t1700000000000000003\tH0000004\t-\tb.txt\n" +
	"F\tnove\t1\tH0000005\t-\tdimensione rotta.txt\n" +
	"F\t9\t1\t\t-\tsenza nodo.txt\n" +
	"F\t9\t1\tH0000006\n" +
	"F\t6\t1700000000000000004\tH0000007\t-\tb.txt"

const improntaCiao = "b133a0c0e9bee3be20163d2ad31d6248db292aa6dcb1ee087a2aa50e0fc75ae2" // SHA-256 di «ciao»

func scriviDiario(t *testing.T, dir, testo string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, formato.NomeStatoMEGA), []byte(testo), 0o666); err != nil {
		t.Fatal(err)
	}
}

func TestLeggiDiario(t *testing.T) {
	dir := t.TempDir()
	if d, err := LeggiDiario(dir, "prova@example.com"); err != nil || len(d) != 0 {
		t.Errorf("senza diario: %v %v", d, err)
	}
	scriviDiario(t, dir, diarioDiVega)
	d, err := LeggiDiario(dir, "prova@example.com")
	if err != nil {
		t.Fatal(err)
	}
	voluto := map[string]RigaDiario{
		`C\Users\Mario\a.txt`:           {4, 1700000000000000000, "AbCdEfGh", improntaCiao, `C\Users\Mario\a.txt`},
		"cartella/con\ttabulazione.txt": {3, 1700000000000000001, "H0000002", "-", "cartella/con\ttabulazione.txt"},
		"b.txt":                         {6, 1700000000000000004, "H0000007", "-", "b.txt"}, // vale l'ultima
	}
	if !maps.Equal(d, voluto) {
		t.Errorf("letto %+v", d)
	}
	for _, testo := range []string{"", "SalvaDati-MEGA 2\nA\tprova@example.com\nF\t1\t1\tH\t-\ta\n", "altro"} {
		scriviDiario(t, dir, testo)
		if d, err := LeggiDiario(dir, "prova@example.com"); err != nil || len(d) != 0 {
			t.Errorf("%q: %v %v", testo, d, err)
		}
	}
}

func TestScriviDiario(t *testing.T) {
	dir := t.TempDir()
	riga := RigaDiario{4, 1700000000000000000, "AbCdEfGh", improntaCiao, "a.txt"}
	const f = "F\t4\t1700000000000000000\tAbCdEfGh\t" + improntaCiao + "\ta.txt\n"
	aggiungi := func(voluto string) {
		t.Helper()
		d, err := apriDiario(dir, "prova@example.com")
		if err != nil {
			t.Fatal(err)
		}
		d.scrivi(riga)
		if err := d.chiudi(); err != nil {
			t.Fatal(err)
		}
		b, _ := os.ReadFile(filepath.Join(dir, formato.NomeStatoMEGA))
		if string(b) != voluto {
			t.Errorf("diario %q\nvoluto %q", b, voluto)
		}
	}
	aggiungi("SalvaDati-MEGA 1\nA\tprova@example.com\n" + f)
	aggiungi("SalvaDati-MEGA 1\nA\tprova@example.com\n" + f + "A\tprova@example.com\n" + f)
	scriviDiario(t, dir, "SalvaDati-MEGA 1\nA\taltro@example.com\nF\t1\t1\tH\t-\tta") // la penna si è staccata a metà riga
	aggiungi("SalvaDati-MEGA 1\nA\taltro@example.com\nF\t1\t1\tH\t-\tta\nA\tprova@example.com\n" + f)
	scriviDiario(t, dir, "tutt'altro\n")
	aggiungi("SalvaDati-MEGA 1\nA\tprova@example.com\n" + f)

	d, _ := apriDiario(dir, "prova@example.com") // la penna si stacca
	d.f.Close()
	d.f, _ = os.Open(filepath.Join(dir, formato.NomeStatoMEGA)) // si chiude bene, ma non si scrive
	d.scrivi(riga)
	if d.chiudi() == nil {
		t.Error("una riga non scritta non si vede")
	}
}
