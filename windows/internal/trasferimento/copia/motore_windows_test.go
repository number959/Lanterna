package copia

import (
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"lanterna/internal/trasferimento/sistema"
)

// Sulla destinazione tornano attributi e date; valgono i percorsi lunghi, gli accenti e i nomi col punto in fondo;
// le giunzioni non si seguono. Aggiornando, un file di sola lettura nella copia si riscrive.
func TestCopiaWindows(t *testing.T) {
	base := t.TempDir()
	src, dest := filepath.Join(base, "pc"), filepath.Join(base, "penna")
	nascosto := filepath.Join(src, "nascosto.txt")
	lungo := filepath.Join(src, strings.Repeat("c", 100), strings.Repeat("d", 100), strings.Repeat("e", 70)+".txt")
	accenti := filepath.Join(src, "perché è.txt")
	a, aPunto := filepath.Join(src, "a"), filepath.Join(src, "a.")
	nascosta := filepath.Join(src, "nascosta") // cartella
	dentro := filepath.Join(nascosta, "dentro.txt")
	for p, dati := range map[string]string{nascosto: "segreto", lungo: "lungo", accenti: "accenti", a: "senza punto",
		dentro: "dentro"} {
		scrivi(t, p, dati)
	}
	// senza \\?\ Windows toglierebbe il punto e scriverebbe sopra «a»
	if err := os.WriteFile(sistema.PercorsoLungo(aPunto), []byte("col punto"), 0o644); err != nil {
		t.Fatal(err)
	}
	creazione, modifica := time.Date(2020, 1, 2, 3, 4, 5, 0, time.UTC), time.Date(2021, 6, 7, 8, 9, 10, 0, time.UTC)
	f, err := os.OpenFile(nascosto, os.O_WRONLY, 0)
	if err != nil {
		t.Fatal(err)
	}
	if err := sistema.ImpostaDate(f, creazione, modifica); err != nil {
		t.Fatal(err)
	}
	f.Close()
	attributi := uint32(sistema.AttrSolaLettura | sistema.AttrNascosto)
	if err := sistema.ImpostaAttributi(nascosto, attributi); err != nil {
		t.Fatal(err)
	}
	if err := sistema.ImpostaAttributi(nascosta, sistema.AttrNascosto); err != nil {
		t.Fatal(err)
	}
	giunzione := filepath.Join(src, "giunzione") // punta alla cartella che la contiene
	if out, err := exec.Command("cmd", "/c", "mklink", "/J", giunzione, src).CombinedOutput(); err != nil {
		t.Fatalf("mklink /J: %v %s", err, out)
	}
	if err := os.Mkdir(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	amb := ambienteProva()
	amb.Backup = true
	r := Richiesta{Segni: map[string]bool{src: true}, Unita: dest, Nome: "prova", Verifica: "completa"}
	p := analizza(t, r, amb)
	if !slices.Contains(p.Collegamenti, giunzione) {
		t.Errorf("la giunzione non è fra i collegamenti (%d)", len(p.Collegamenti))
	}
	res := esegui(p, r, amb)

	nome := len(res.Problemi) == 1 && res.Problemi[0].Percorso == aPunto && res.Problemi[0].Causa == "nome"
	if len(res.Problemi) > 0 && !nome || res.Fatale != "" {
		t.Fatalf("problemi %+v, fatale %q", res.Problemi, res.Fatale)
	}
	copiati := map[string]string{lungo: "lungo", accenti: "accenti", a: "senza punto", nascosto: "segreto", dentro: "dentro"}
	if !nome {
		copiati[aPunto] = "col punto"
	}
	for s, want := range copiati {
		if b, err := os.ReadFile(sistema.PercorsoLungo(inCopia(p, s))); err != nil || string(b) != want {
			t.Errorf("%s nella copia: %q, %v", filepath.Base(s), b, err)
		}
	}
	if res.Copiati != int64(len(copiati)) || res.Riletti != res.Copiati {
		t.Errorf("copiati %d, riletti %d, voglio %d", res.Copiati, res.Riletti, len(copiati))
	}
	fi, err := os.Lstat(inCopia(p, nascosto))
	if err != nil {
		t.Fatal(err)
	}
	if sistema.Attributi(fi)&7 != attributi || !sistema.Creazione(fi).Equal(creazione) || !fi.ModTime().Equal(modifica) {
		t.Errorf("nascosto.txt nella copia: attributi %#x, creazione %v, modifica %v", sistema.Attributi(fi),
			sistema.Creazione(fi), fi.ModTime())
	}
	if fi, err := os.Lstat(inCopia(p, nascosta)); err != nil || sistema.Attributi(fi)&7 != sistema.AttrNascosto {
		t.Errorf("la cartella nascosta nella copia: %v", err)
	}
	if _, err := os.Lstat(inCopia(p, giunzione)); !os.IsNotExist(err) {
		t.Errorf("la giunzione è stata seguita: %v", err)
	}

	// aggiornamento: il file cambia sul PC, nella copia è di sola lettura e nascosto
	if err := sistema.ImpostaAttributi(nascosto, 0); err != nil {
		t.Fatal(err)
	}
	scrivi(t, nascosto, "segreto nuovo")
	copiaPolaris(t, dest, filepath.Base(p.Cartella))
	r.Aggiorna = p.Cartella
	p2 := analizza(t, r, amb)
	if res := esegui(p2, r, amb); res.Copiati != 1 || len(res.Problemi) > 0 && !nome {
		t.Errorf("aggiornamento: copiati %d, problemi %+v", res.Copiati, res.Problemi)
	}
	if b, err := os.ReadFile(inCopia(p, nascosto)); err != nil || string(b) != "segreto nuovo" {
		t.Errorf("nascosto.txt aggiornato: %q, %v", b, err)
	}
}
