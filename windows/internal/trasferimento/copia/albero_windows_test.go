package copia

import (
	"os"
	"strings"
	"testing"
)

// Nella radice del disco di Windows: cartelle vere, cartelle di sistema e la giunzione «Documents and Settings».
func TestFigliWindows(t *testing.T) {
	nodi, err := Figli(os.Getenv("SystemDrive") + `\`)
	if err != nil {
		t.Fatal("Figli del disco di Windows: ", err)
	}
	tipi := map[string]string{}
	for _, n := range nodi {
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
