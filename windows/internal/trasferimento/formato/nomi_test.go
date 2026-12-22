package formato

import (
	"strings"
	"testing"
	"unicode/utf8"
)

func TestFileDiServizio(t *testing.T) {
	for _, rel := range []string{
		NomeRapporto, NomeRapportoHTML, NomeManifesto, NomeManifestoMD5, NomeProblemi, NomeIndice, NomeBlocco,
		NomeVentoy, NomeStatoMEGA, NomeRapportoMEGA,
		"Rapporto_SalvaDati.txt.tmp", "SalvaDati_stato.json", ".vega-prova", "rapporto_salvadati.TXT",
		"Rapporto_ritorno_PC_2026-12-21_1530.txt", "Rapporto_ritorno_PC_2026-12-21_1530.html",
		"Rapporto_ritorno_PC_2026-12-21_1530.csv",
	} {
		if !FileDiServizio(rel) {
			t.Errorf("FileDiServizio(%q) falso, voluto vero", rel)
		}
	}
	for _, rel := range []string{
		"C/Users/mario/Rapporto_SalvaDati.txt", `C\Users\mario\Rapporto_SalvaDati.txt`, "Documenti/a.txt", "a.txt",
		"Rapporto_ritorno_PC.docx",
	} {
		if FileDiServizio(rel) {
			t.Errorf("FileDiServizio(%q) vero, voluto falso", rel)
		}
	}
}

func TestNomeParziale(t *testing.T) {
	if n := NomeParziale("a.txt"); n != "a.txt.polaris-parziale" {
		t.Errorf("nome corto: %q", n)
	}
	lungo := strings.Repeat("è", 238) // con il suffisso fa 255 caratteri giusti
	if n := NomeParziale(lungo); n != lungo+SuffissoParziale {
		t.Errorf("nome da 238 caratteri: %q", n)
	}
	a, b := NomeParziale(strings.Repeat("è", 250)+"1.txt"), NomeParziale(strings.Repeat("è", 250)+"2.txt")
	for _, n := range []string{a, b, NomeParziale(strings.Repeat("😀", 127))} {
		if Lunghezza(n) > 255 || !strings.HasSuffix(n, SuffissoParziale) || !utf8.ValidString(n) {
			t.Errorf("nome lungo: %d caratteri, %q", Lunghezza(n), n)
		}
	}
	if a == b {
		t.Error("due file con il nome lungo uguale all'inizio hanno lo stesso parziale")
	}
}
