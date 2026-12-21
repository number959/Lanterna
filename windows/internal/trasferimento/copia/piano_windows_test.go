package copia

import (
	"os"
	"path/filepath"
	"testing"

	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// Il contrassegno «scaricato da Internet» finisce nell'indice, con il solo ZoneId.
func TestZonaWindows(t *testing.T) {
	base := t.TempDir()
	mario, dest := filepath.Join(base, "mario"), filepath.Join(base, "penna")
	scaricato := filepath.Join(mario, "scaricato.exe")
	scrivi(t, scaricato, "MZ")
	scrivi(t, filepath.Join(mario, "mio.txt"), "x")
	if err := os.WriteFile(scaricato+":Zone.Identifier", []byte("[ZoneTransfer]\r\nZoneId=3\r\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	p := analizza(t, Richiesta{Segni: map[string]bool{mario: true}, Unita: dest}, ambienteProva())
	rel := formato.RelNellaCopia(scaricato)
	if len(p.Indice.Zone) != 1 || p.Indice.Zone[rel] != 3 {
		t.Errorf("zone %v, voglio solo %s → 3", p.Indice.Zone, rel)
	}
}

// Non stampa percorsi: la CI cerca il nome dell'utente nell'output.
func TestCartelleNoteWindows(t *testing.T) {
	for _, u := range Utenti() {
		if !u.Attuale {
			continue
		}
		vera, err := sistema.CartellaNota("Documents")
		if err != nil {
			t.Fatal("cartella Documenti dell'utente attuale non trovata")
		}
		if cartelleNote(u)["Documents"] != vera {
			t.Error("per l'utente attuale Documenti non è la cartella nota di Windows")
		}
		return
	}
	t.Fatal("nessun utente attuale")
}
