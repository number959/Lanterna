//go:build windows

package copia

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"golang.org/x/sys/windows/registry"

	"lanterna/internal/trasferimento/sistema"
)

// Utenti sono i profili degli utenti di questo PC (chiavi S-1-5-21 di ProfileList). I SID restano qui dentro. L'utente
// attuale è quello collegato a Windows, anche se Polaris gira con un altro account.
func Utenti() []Utente {
	k, err := registry.OpenKey(registry.LOCAL_MACHINE, sistema.ProfileList, registry.ENUMERATE_SUB_KEYS)
	if err != nil {
		return nil
	}
	defer k.Close()
	sid, err := k.ReadSubKeyNames(-1)
	if err != nil {
		return nil
	}
	casa := sistema.AltroProfilo()
	if casa == "" {
		casa, _ = os.UserHomeDir()
	}
	visti := map[string]bool{} // un profilo rovinato lascia anche la chiave «.bak», con lo stesso percorso
	var utenti []Utente
	for _, s := range sid {
		if !strings.HasPrefix(s, "S-1-5-21-") {
			continue
		}
		p := sistema.PercorsoProfilo(s)
		if p == "" || visti[strings.ToLower(p)] {
			continue
		}
		if _, err := os.Stat(p); errors.Is(err, fs.ErrNotExist) {
			continue
		}
		visti[strings.ToLower(p)] = true
		_, err := os.ReadDir(p)
		utenti = append(utenti, Utente{
			Nome:      filepath.Base(p),
			Percorso:  p,
			Attuale:   casa != "" && strings.EqualFold(p, filepath.Clean(casa)),
			Leggibile: err == nil,
		})
	}
	sort.Slice(utenti, func(i, j int) bool { return strings.ToLower(utenti[i].Nome) < strings.ToLower(utenti[j].Nome) })
	return utenti
}
