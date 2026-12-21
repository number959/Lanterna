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
)

// Utenti sono i profili degli utenti di questo PC (chiavi S-1-5-21 di ProfileList). I SID restano qui dentro.
func Utenti() []Utente {
	k, err := registry.OpenKey(registry.LOCAL_MACHINE, `SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList`,
		registry.ENUMERATE_SUB_KEYS)
	if err != nil {
		return nil
	}
	defer k.Close()
	sid, err := k.ReadSubKeyNames(-1)
	if err != nil {
		return nil
	}
	casa, _ := os.UserHomeDir()
	visti := map[string]bool{} // un profilo rovinato lascia anche la chiave «.bak», con lo stesso percorso
	var utenti []Utente
	for _, s := range sid {
		if !strings.HasPrefix(s, "S-1-5-21-") {
			continue
		}
		p := percorsoProfilo(k, s)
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

// percorsoProfilo legge ProfileImagePath (di solito «%SystemDrive%\Users\nome») e lo espande.
func percorsoProfilo(k registry.Key, sid string) string {
	sk, err := registry.OpenKey(k, sid, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer sk.Close()
	p, _, err := sk.GetStringValue("ProfileImagePath")
	if err != nil || p == "" {
		return ""
	}
	if e, err := registry.ExpandString(p); err == nil {
		p = e
	}
	return filepath.Clean(p)
}
