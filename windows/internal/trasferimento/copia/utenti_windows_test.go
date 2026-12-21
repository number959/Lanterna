package copia

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Non stampa nomi né percorsi dei profili: la CI li cerca nell'output.
func TestUtentiWindows(t *testing.T) {
	casa, err := os.UserHomeDir()
	if err != nil {
		t.Fatal("cartella dell'utente non trovata")
	}
	utenti := Utenti()
	attuali := 0
	for _, u := range utenti {
		if u.Attuale {
			attuali++
			if !strings.EqualFold(u.Percorso, casa) || !u.Leggibile || u.Nome == "" {
				t.Error("il profilo attuale non è quello di os.UserHomeDir, non si legge o non ha un nome")
			}
		}
		switch strings.ToLower(filepath.Base(u.Percorso)) {
		case "systemprofile", "localservice", "networkservice":
			t.Error("nell'elenco c'è un profilo di sistema")
		}
	}
	if attuali != 1 {
		t.Errorf("profili attuali: %d, voluto 1 (profili trovati: %d)", attuali, len(utenti))
	}
}
