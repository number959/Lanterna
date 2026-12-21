package copia

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"lanterna/internal/trasferimento/sistema"
)

func TestFigli(t *testing.T) {
	dir := t.TempDir()
	for _, n := range []string{"b", "A", "C"} {
		if err := os.Mkdir(filepath.Join(dir, n), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(dir, "file.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	want := []string{"A cartella", "b cartella", "C cartella"}
	if os.Symlink(filepath.Join(dir, "b"), filepath.Join(dir, "link")) == nil {
		want = append(want, "link collegamento")
		// Un link a un file non è una cartella: non si elenca.
		if err := os.Symlink(filepath.Join(dir, "file.txt"), filepath.Join(dir, "linkfile")); err != nil {
			t.Fatal(err)
		}
	} else {
		t.Log("link simbolici non permessi qui: provo senza")
	}
	nodi, err := Figli(dir)
	if err != nil {
		t.Fatal("Figli: ", err)
	}
	var got []string
	for _, n := range nodi {
		got = append(got, n.Nome+" "+n.Tipo)
		if n.Percorso != filepath.Join(dir, n.Nome) {
			t.Errorf("percorso sbagliato per %s", n.Nome)
		}
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("Figli = %q, voluto %q", got, want)
	}
	if _, err := Figli(filepath.Join(dir, "non c'è")); err == nil {
		t.Error("Figli di una cartella che non c'è: nessun errore")
	}
}

func TestCartellaDiSistema(t *testing.T) {
	for _, c := range []struct {
		nome         string
		radice, want bool
	}{
		{"$Recycle.Bin", true, true},
		{"$Recycle.Bin", false, false},
		{"SYSTEM VOLUME INFORMATION", true, true},
		{"Config.Msi", true, true},
		{"RECYCLER", true, true},
		{"$WinREAgent", true, true},
		{"$WINDOWS.~BT", true, true},
		{"$Windows.~WS", true, true},
		{"Documenti", true, false},
	} {
		if got := CartellaDiSistema(c.nome, c.radice); got != c.want {
			t.Errorf("CartellaDiSistema(%q, %v) = %v, voluto %v", c.nome, c.radice, got, c.want)
		}
	}
}

func TestDischi(t *testing.T) {
	got := Dischi([]sistema.Unita{
		{Radice: `C:\`, Etichetta: "OS", Tipo: "fisso", Sistema: true},
		{Radice: `D:\`, Etichetta: "DVD", Tipo: "cd"},
		{Radice: `E:\`, Etichetta: "KINGSTON", Tipo: "rimovibile"},
		{Radice: `F:\`, Tipo: "rete"},
		{Radice: `R:\`, Etichetta: "RAMDISK", Tipo: "ram"},
		{Radice: `X:\`, Tipo: "altro"},
		{Radice: `Z:\`, Tipo: "assente"},
	})
	want := []Nodo{
		{Percorso: `C:\`, Nome: "Disco di Windows (C:)", Tipo: "cartella"},
		{Percorso: `E:\`, Nome: "KINGSTON (E:)", Tipo: "cartella"},
		{Percorso: `F:\`, Nome: "Unità F:", Tipo: "cartella"},
		{Percorso: `R:\`, Nome: "RAMDISK (R:)", Tipo: "cartella"},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("Dischi = %+v, voluto %+v", got, want)
	}
}
