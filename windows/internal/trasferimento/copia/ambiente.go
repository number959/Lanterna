package copia

import (
	"hash"
	"io/fs"
	"os"
	"path/filepath"
	"time"

	"lanterna/internal/trasferimento/sistema"
)

// Ambiente è quello che la copia prende dal PC: Windows, l'ora, i file. I test ne sostituiscono una parte.
type Ambiente struct {
	PC             string
	Versione       string // di Polaris, per i rapporti
	Utente         string // utente di Windows, per il rapporto
	Amministratore bool
	Backup         bool // Amministratore e SeBackupPrivilege attivo
	Ora            func() time.Time
	Attesa         func(time.Duration)
	InfoUnita      func(percorso string) (sistema.Unita, error)
	Meccanico      func(percorso string) (bool, error)
	Apri           func(percorso string, m sistema.Modo) (*os.File, error)
	Crea           func(percorso string) (*os.File, error) // O_CREATE|O_TRUNC|O_WRONLY sulla destinazione
	Rileggi        func(percorso string, h hash.Hash) (bool, error)
	Utenti         func() []Utente
	CartelleNote   func(u Utente) map[string]string
	Attributi      func(fi fs.FileInfo) uint32 // attributi di Windows di un file del PC
	Vivo           func(pid int, avvio time.Time) bool
	Avvio          time.Time
	Sveglia        func() func()
}

// AmbienteVero è il PC su cui gira Polaris.
func AmbienteVero(versione string) Ambiente {
	pc, _ := os.Hostname()
	amministratore := sistema.Amministratore()
	return Ambiente{
		PC:       pc,
		Versione: versione,
		// shortcut: l'utente del processo e non quello della sessione, come faceva il vecchio Vega; cambia solo se
		// Polaris gira come un altro amministratore. Da passare a UtenteSessione quando ci sarà (compito 16).
		Utente:         os.Getenv("USERNAME"),
		Amministratore: amministratore,
		Backup:         amministratore && sistema.PrivilegioBackup(),
		Ora:            time.Now,
		Attesa:         time.Sleep,
		InfoUnita:      sistema.InfoUnita,
		Meccanico:      sistema.Meccanico,
		Apri:           sistema.ApriLettura,
		Crea: func(p string) (*os.File, error) {
			return os.OpenFile(p, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o666)
		},
		Rileggi:      sistema.RileggiSenzaCache,
		Utenti:       Utenti,
		CartelleNote: cartelleNote,
		Attributi:    sistema.Attributi,
		Vivo:         sistema.ProcessoVivo,
		Avvio:        sistema.AvvioProcesso(),
		Sveglia:      sistema.Sveglia,
	}
}

// chiaviNote sono le cartelle note che il ritorno rimette a posto, con il loro nome nel profilo.
var chiaviNote = []string{"Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos", "Favorites"}

// cartelleNote dice dove sono le cartelle note di un utente. Per l'utente attuale lo chiede a Windows (possono
// essere altrove, per esempio in OneDrive); per gli altri prende le sottocartelle del profilo con il nome predefinito.
func cartelleNote(u Utente) map[string]string {
	m := map[string]string{}
	for _, k := range chiaviNote {
		p := filepath.Join(u.Percorso, k)
		if u.Attuale {
			if vera, err := sistema.CartellaNota(k); err == nil {
				p = vera
			}
		}
		if fi, err := os.Stat(p); err == nil && fi.IsDir() {
			m[k] = p
		}
	}
	return m
}
