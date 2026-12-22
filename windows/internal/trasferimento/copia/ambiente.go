package copia

import (
	"hash"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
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
	InScrittura    func(percorso string) bool              // un programma ha aperto il file del PC per scriverci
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
	utente := os.Getenv("USERNAME")
	if u, err := sistema.UtenteSessione(); err == nil {
		utente = u[strings.LastIndex(u, `\`)+1:]
	}
	amministratore := sistema.Amministratore()
	backup := amministratore && sistema.PrivilegioBackup()
	return Ambiente{
		PC:             pc,
		Versione:       versione,
		Utente:         utente,
		Amministratore: amministratore,
		Backup:         backup,
		Ora:            time.Now,
		Attesa:         time.Sleep,
		InfoUnita:      sistema.InfoUnita,
		Meccanico:      sistema.Meccanico,
		Apri:           sistema.ApriLettura,
		InScrittura:    func(p string) bool { return sistema.InScrittura(p, sistema.Modo{Backup: backup}) },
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
// Windows risponde solo per l'account con cui gira Polaris: se è un altro, anche l'utente attuale è fra gli «altri».
func cartelleNote(u Utente) map[string]string {
	m := map[string]string{}
	mio := u.Attuale && sistema.AltroProfilo() == ""
	for _, k := range chiaviNote {
		p := filepath.Join(u.Percorso, k)
		if mio {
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
