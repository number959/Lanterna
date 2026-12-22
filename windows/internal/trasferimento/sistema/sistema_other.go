//go:build !windows

package sistema

import (
	"hash"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"syscall"
	"time"
)

// Ripieghi fuori da Windows: servono ai test della copia su Linux.

var avvio = time.Now()

func ElencoUnita() []Unita                           { return nil }
func InfoUnita(string) (Unita, error)                { return Unita{}, ErrNonDisponibile }
func Meccanico(string) (bool, error)                 { return false, ErrNonDisponibile }
func ApriLettura(p string, _ Modo) (*os.File, error) { return os.Open(p) }
func InScrittura(string, Modo) bool                  { return false }
func Sveglia() (fine func())                         { return func() {} }
func PrivilegioBackup() bool                         { return false }
func ImpostaAttributi(string, uint32) error          { return nil }
func Attributi(fs.FileInfo) uint32                   { return 0 }
func Creazione(fi fs.FileInfo) time.Time             { return fi.ModTime() }
func Collegamento(fi fs.FileInfo) bool               { return fi.Mode()&fs.ModeSymlink != 0 }
func CartellaNota(string) (string, error)            { return "", ErrNonDisponibile }
func LeggiZona(string) int                           { return 0 }
func ScriviZona(string, int) error                   { return nil }
func Amministratore() bool                           { return false }
func Riavvia([]string) error                         { return ErrNonDisponibile }
func UtenteSessione() (string, error)                { return "", ErrNonDisponibile }
func UtenteProcesso() (string, error)                { return "", ErrNonDisponibile }
func AltroProfilo() string                           { return "" }
func AccessoControllatoAttivo() bool                 { return false }
func RiapriDaExplorer() error                        { return ErrNonDisponibile }
func AvvioProcesso() time.Time                       { return avvio }
func cartellaVera(dir string) (string, error)        { return filepath.EvalSymlinks(dir) }

func RileggiSenzaCache(p string, h hash.Hash) (diretto bool, err error) {
	f, err := os.Open(p)
	if err != nil {
		return false, err
	}
	defer f.Close()
	_, err = io.Copy(h, f)
	return false, err
}

// ImpostaDate e ImpostaDateCartella cambiano solo la data di modifica.
func ImpostaDate(f *os.File, _, modifica time.Time) error {
	return os.Chtimes(f.Name(), time.Time{}, modifica)
}

func ImpostaDateCartella(p string, _, modifica time.Time) error {
	return os.Chtimes(p, time.Time{}, modifica)
}

// ProcessoVivo usa il segnale 0, che non arriva al processo: dice solo se c'è.
func ProcessoVivo(pid int, _ time.Time) bool {
	if pid <= 0 {
		return false
	}
	err := syscall.Kill(pid, 0)
	return err == nil || err == syscall.EPERM
}

// RinominaSenzaSostituire dà un secondo nome al file, che fallisce se il nome c'è già, e poi toglie il primo.
func RinominaSenzaSostituire(da, a string) error {
	if err := os.Link(da, a); err != nil {
		return err
	}
	return os.Remove(da)
}
