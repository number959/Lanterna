package copia

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"golang.org/x/sys/windows"

	"lanterna/internal/trasferimento/sistema"
)

// Un file con l'attributo «offline», come i file di OneDrive solo online, si conta a parte.
func TestContaWindows(t *testing.T) {
	dir := t.TempDir()
	for nome, n := range map[string]int{"locale.txt": 10, "online.txt": 1000} {
		if err := os.WriteFile(filepath.Join(dir, nome), make([]byte, n), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := sistema.ImpostaAttributi(filepath.Join(dir, "online.txt"), windows.FILE_ATTRIBUTE_OFFLINE); err != nil {
		t.Fatal("attributo offline: ", err)
	}
	c := Conta(context.Background(), dir)
	if c.File != 1 || c.Byte != 10 || c.SoloOnline != 1 || c.ByteSoloOnline != 1000 || c.Errore != "" {
		t.Errorf("Conta: file %d, byte %d, solo online %d (%d byte), errore %q; voluto 1, 10, 1 (1000 byte)",
			c.File, c.Byte, c.SoloOnline, c.ByteSoloOnline, c.Errore)
	}
}
