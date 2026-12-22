package copia

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"lanterna/internal/trasferimento/sistema"
)

// Nella radice del disco di Windows: cartelle vere, cartelle di sistema e la giunzione «Documents and Settings».
func TestFigliWindows(t *testing.T) {
	e, err := Figli(os.Getenv("SystemDrive") + `\`)
	if err != nil {
		t.Fatal("Figli del disco di Windows: ", err)
	}
	tipi := map[string]string{}
	for _, n := range e.Nodi {
		tipi[strings.ToLower(n.Nome)] = n.Tipo
	}
	for nome, tipo := range map[string]string{
		"windows":                   "cartella",
		"users":                     "cartella",
		"system volume information": "sistema",
		"documents and settings":    "collegamento",
	} {
		if tipi[nome] != tipo {
			t.Errorf("%s: tipo %q, voluto %q", nome, tipi[nome], tipo)
		}
	}
}

// Una cartella col punto in fondo si elenca, si conta e si copia: senza \\?\ Windows toglierebbe il punto e aprirebbe
// quella accanto.
func TestColPuntoWindows(t *testing.T) {
	src, dest := t.TempDir(), t.TempDir()
	punto := filepath.Join(src, "prova.")
	scrivi(t, filepath.Join(src, "prova", "uno.txt"), "uno")
	if err := os.Mkdir(sistema.PercorsoLungo(punto), 0o755); err != nil {
		t.Fatal(err)
	}
	for _, nome := range []string{"due.txt", "tre.txt"} {
		if err := os.WriteFile(sistema.PercorsoLungo(filepath.Join(punto, nome)), []byte(nome), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if e, err := Figli(punto); err != nil || e.Sciolti.File != 2 {
		t.Errorf("elenco: %d file, %v", e.Sciolti.File, err)
	}
	if c := Conta(context.Background(), punto); c.File != 2 || c.Errore != "" {
		t.Errorf("conto: %d file, errore %q", c.File, c.Errore)
	}
	amb := ambienteProva()
	r := Richiesta{Segni: map[string]bool{src: true}, Unita: dest, Nome: "prova", Verifica: "completa"}
	p := analizza(t, r, amb)
	if res := esegui(p, r, amb); res.Copiati != 3 || res.Riletti != 3 || len(res.Problemi) > 0 || res.Fatale != "" {
		t.Errorf("copia: %d file, %d riletti, %d problemi, %q", res.Copiati, res.Riletti, len(res.Problemi), res.Fatale)
	}
	due := inCopia(p, filepath.Join(punto, "due.txt"))
	if b, err := os.ReadFile(sistema.PercorsoLungo(due)); err != nil || string(b) != "due.txt" {
		t.Errorf("due.txt nella copia: %q, %v", b, CodiceWindows(err))
	}
}
