package formato

import "testing"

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
