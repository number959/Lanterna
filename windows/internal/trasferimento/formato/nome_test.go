package formato

import (
	"path/filepath"
	"testing"
	"time"
)

// casiNome sono i 13 casi di §5 di salvadati.md (docs/superpowers/specs/2026-12-21-vega-recupero/):
// il nome scritto dal tecnico, la colonna «Proposta» senza prefisso e data, e il titolo che il launcher
// STARNET.exe mostra per quella copia.
var casiNome = []struct{ scritto, pulito, titolo string }{
	{"PC-RECEPTION", "PC-RECEPTION", "PC-RECEPTION"},
	{"Studio Rossi", "Studio_Rossi", "Studio Rossi"},
	{"Studio Bertè & C.", "Studio_Berte_C", "Studio Berte C"},
	{"PC_Ufficio_2", "PC_Ufficio_2", "PC Ufficio 2"},
	{"Rossi s.r.l.", "Rossi_s.r.l", "Rossi s.r.l"},
	{"Archivio..vecchio", "Archivio.vecchio", "Archivio.vecchio"},
	{"Rossi, Bianchi", "Rossi_Bianchi", "Rossi Bianchi"},
	{`Cliente: Rossi/Bianchi "A"`, "Cliente_RossiBianchi_A", "Cliente RossiBianchi A"},
	{"", "PC-PROVA", "PC-PROVA"},
	{"Studio Associato Commercialisti Rossi Bianchi e Verdi Napoli", "Studio_Associato_Commercialisti_Rossi_Bi",
		"Studio Associato Commercialisti Rossi Bi"},
	{"Ufficio_2026-01-01_1200", "Ufficio_2026-01-01_1200", "Ufficio 2026-01-01 1200"},
	{"  .Rossi.  ", "Rossi", "Rossi"},
	{"日本 Ünïcödé", "Unicode", "Unicode"},
}

func TestPulisciNome(t *testing.T) {
	if n := len([]rune(casiNome[9].scritto)); n != 60 {
		t.Fatalf("il caso lungo ha %d caratteri, ne servono 60", n)
	}
	for _, c := range casiNome {
		if got := PulisciNome(c.scritto, "PC-PROVA"); got != c.pulito {
			t.Errorf("PulisciNome(%q) = %q, voglio %q", c.scritto, got, c.pulito)
		}
	}
	if got := PulisciNome("", "  PC 1 "); got != "PC_1" {
		t.Errorf("con il nome vuoto il ripiego va pulito: %q", got)
	}
	if got := PulisciNome("***", "//"); got != "PC" {
		t.Errorf("nome e ripiego vuoti dopo la pulizia: %q, voglio \"PC\"", got)
	}
}

func TestNomeCopia(t *testing.T) {
	quando := time.Date(2026, 12, 20, 15, 30, 59, 0, time.Local)
	if got := NomeCopia("Studio_Rossi", quando); got != "SalvaDati_Studio_Rossi_2026-12-20_1530" {
		t.Errorf("NomeCopia = %q", got)
	}
}

func TestNomeLibero(t *testing.T) {
	radice := t.TempDir()
	quando := time.Date(2026, 12, 20, 15, 30, 0, 0, time.Local)
	presenti := map[string]bool{
		filepath.Join(radice, "SalvaDati_Studio_Rossi_2026-12-20_1530"): true,
		filepath.Join(radice, "SalvaDati_Studio_Rossi_2026-12-20_1531"): true,
	}
	got, err := NomeLibero(radice, "Studio_Rossi", quando, func(p string) bool { return presenti[p] })
	if want := filepath.Join(radice, "SalvaDati_Studio_Rossi_2026-12-20_1532"); err != nil || got != want {
		t.Errorf("NomeLibero = %q, %v; voglio %q", got, err, want)
	}

	got, err = NomeLibero(radice, "Studio_Rossi", quando, func(string) bool { return false })
	if want := filepath.Join(radice, "SalvaDati_Studio_Rossi_2026-12-20_1530"); err != nil || got != want {
		t.Errorf("senza cartelle presenti: %q, %v; voglio %q", got, err, want)
	}

	tentativi := 0
	if _, err := NomeLibero(radice, "X", quando, func(string) bool { tentativi++; return true }); err == nil {
		t.Error("con tutti i nomi occupati serve un errore")
	}
	if tentativi != 600 {
		t.Errorf("tentativi = %d, voglio 600", tentativi)
	}
}
