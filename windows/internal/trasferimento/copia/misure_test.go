package copia

import (
	"context"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestConta(t *testing.T) {
	dir := t.TempDir()
	scrivi := func(rel string, n int) {
		p := filepath.Join(dir, rel)
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, make([]byte, n), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	scrivi("uno.txt", 1)
	scrivi(filepath.Join("a", "dieci.txt"), 10)
	scrivi(filepath.Join("a", "b", "cento.txt"), 100)
	fuori := t.TempDir()
	if err := os.WriteFile(filepath.Join(fuori, "grande.bin"), make([]byte, 1<<20), 0o644); err != nil {
		t.Fatal(err)
	}
	// I collegamenti non si seguono: né quello al file grande né quello alla cartella di fuori.
	if os.Symlink(filepath.Join(fuori, "grande.bin"), filepath.Join(dir, "link")) != nil ||
		os.Symlink(fuori, filepath.Join(dir, "a", "linkcartella")) != nil {
		t.Log("link simbolici non permessi qui: provo senza")
	}

	c := Conta(context.Background(), dir)
	if c.Percorso != dir || c.File != 3 || c.Byte != 111 || c.SoloOnline != 0 || c.NonLette != 0 || c.Errore != "" {
		t.Errorf("Conta: file %d, byte %d, solo online %d, non lette %d, errore %q; voluto 3 file, 111 byte",
			c.File, c.Byte, c.SoloOnline, c.NonLette, c.Errore)
	}

	ctx, annulla := context.WithCancel(context.Background())
	annulla()
	if c := Conta(ctx, dir); c.Errore == "" {
		t.Error("contesto annullato: Errore vuoto")
	}
	if c := Conta(context.Background(), filepath.Join(dir, "non c'è")); c.Errore == "" {
		t.Error("cartella che non c'è: Errore vuoto")
	}

	if runtime.GOOS == "windows" || os.Geteuid() == 0 {
		t.Log("sottocartella illeggibile non provata: qui i permessi non bastano a chiuderla")
		return
	}
	chiusa := filepath.Join(dir, "chiusa")
	scrivi(filepath.Join("chiusa", "f.txt"), 5)
	if err := os.Chmod(chiusa, 0); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.Chmod(chiusa, 0o755) }) // prima che t.TempDir la cancelli
	if c := Conta(context.Background(), dir); c.NonLette != 1 || c.File != 3 || c.Errore != "" {
		t.Errorf("sottocartella illeggibile: non lette %d, file %d, errore %q; volute 1 e 3", c.NonLette, c.File, c.Errore)
	}
}
