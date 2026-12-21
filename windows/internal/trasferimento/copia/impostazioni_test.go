package copia

import (
	"os"
	"path/filepath"
	"testing"
)

func TestImpostazioni(t *testing.T) {
	predefinite := Impostazioni{Verifica: "completa"}
	dir := filepath.Join(t.TempDir(), "STARNET Polaris") // non c'è ancora: la crea il salvataggio
	if got := LeggiImpostazioni(dir); got != predefinite {
		t.Errorf("senza file: %+v", got)
	}
	i := Impostazioni{Verifica: "rapida", OneDrive: true, Parallelo: 8}
	if err := SalvaImpostazioni(dir, i); err != nil {
		t.Fatal(err)
	}
	if got := LeggiImpostazioni(dir); got != i {
		t.Errorf("andata e ritorno: %+v", got)
	}
	if v, err := os.ReadDir(dir); err != nil || len(v) != 1 || v[0].Name() != "trasferimento.json" {
		t.Errorf("file nella cartella: %v, %v", v, err)
	}
	file := filepath.Join(dir, "trasferimento.json")
	for testo, want := range map[string]Impostazioni{
		"{rotto": predefinite,
		`{"verifica":"rapida","parallelo":"otto"}`: predefinite, // rovinato a metà: non se ne tiene un pezzo
		`{"verifica":"boh"}`:                       predefinite,
		`{"parallelo":40}`:                         {Verifica: "completa", Parallelo: 16},
		`{"parallelo":-3}`:                         predefinite,
		`{"verifica":"rapida","x":1}`:              {Verifica: "rapida"},
	} {
		if err := os.WriteFile(file, []byte(testo), 0o644); err != nil {
			t.Fatal(err)
		}
		if got := LeggiImpostazioni(dir); got != want {
			t.Errorf("%s: %+v, atteso %+v", testo, got, want)
		}
	}
	if err := SalvaImpostazioni(dir, Impostazioni{Verifica: "boh", Parallelo: 99}); err != nil {
		t.Fatal(err)
	}
	if got := LeggiImpostazioni(dir); got != (Impostazioni{Verifica: "completa", Parallelo: 16}) {
		t.Errorf("valori fuori dai limiti salvati come %+v", got)
	}
	if err := SalvaImpostazioni("", i); LeggiImpostazioni("") != predefinite || err == nil ||
		err.Error() != "non trovo la cartella dei dati di Polaris" {
		t.Errorf("senza cartella dei dati: %v; attese le impostazioni predefinite e nessun salvataggio", err)
	}
	if d := CartellaDati(); d != "" && filepath.Base(d) != "STARNET Polaris" {
		t.Errorf("cartella dei dati %q", d)
	}
}
