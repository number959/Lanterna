//go:build windows

package asset

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"
)

// Prova su Windows reale (nella CI): AssetScript con powershell.exe e lettura
// dell'uscita. Nel registro della prova vanno solo conteggi e dati del
// modello, non utente, seriali o UUID.
func TestCollectWindows(t *testing.T) {
	inizio := time.Now()
	a, err := Collect(context.Background())
	durata := time.Since(inizio)
	if err != nil {
		t.Fatalf("Collect dopo %v: %v", durata.Round(time.Second), err)
	}
	t.Logf("letto in %v: %s %s, %s, attivazione %q, %d GB di RAM, %d dischi, %d monitor, %d stampanti, %d programmi, amministratore %v",
		durata.Round(100*time.Millisecond), a.Produttore, a.Modello, a.Sistema, a.Attivazione, a.RAMGB,
		len(a.Dischi), len(a.Monitor), len(a.Stampanti), len(a.Programmi), a.Amministratore)
	t.Logf("parti non lette: %v", a.Errori)
	if durata >= tempoMassimo {
		t.Errorf("lettura durata %v, oltre il limite di %v", durata, tempoMassimo)
	}
	if !strings.EqualFold(a.NomeComputer, os.Getenv("COMPUTERNAME")) {
		t.Errorf("nome del computer %q, atteso %q", a.NomeComputer, os.Getenv("COMPUTERNAME"))
	}
	if a.Modello == "" {
		t.Error("modello non letto")
	}
	if a.UUID == "" && a.Seriale == "" {
		t.Error("né UUID né numero di serie")
	}
	if len(a.Dischi) == 0 {
		t.Error("nessun disco")
	}
	if len(a.Programmi) == 0 {
		t.Error("nessun programma")
	}
	if a.Sistema == "" {
		t.Error("sistema operativo non letto")
	}
}
