package copia

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"

	"lanterna/internal/trasferimento/formato"
)

// Impostazioni della copia, che Polaris ricorda da una volta all'altra (progetto §7.1).
type Impostazioni struct {
	Verifica  string `json:"verifica"` // "completa" (predefinita) | "rapida"
	OneDrive  bool   `json:"oneDrive"`
	Parallelo int    `json:"parallelo"` // 0 = automatico
}

const nomeImpostazioni = "trasferimento.json"

// CartellaDati è la cartella dei dati di Polaris (%LOCALAPPDATA%\STARNET Polaris su Windows), "" se non si trova.
func CartellaDati() string {
	base, err := os.UserCacheDir()
	if err != nil || base == "" {
		return ""
	}
	return filepath.Join(base, "STARNET Polaris")
}

func (i Impostazioni) valide() Impostazioni {
	if i.Verifica != "rapida" {
		i.Verifica = "completa"
	}
	i.Parallelo = min(max(i.Parallelo, 0), 16)
	return i
}

// LeggiImpostazioni legge le impostazioni da dir. Se il file manca o è rovinato valgono le predefinite.
func LeggiImpostazioni(dir string) Impostazioni {
	var i Impostazioni
	if dir != "" {
		if b, err := os.ReadFile(filepath.Join(dir, nomeImpostazioni)); err != nil || json.Unmarshal(b, &i) != nil {
			i = Impostazioni{}
		}
	}
	return i.valide()
}

// SalvaImpostazioni salva le impostazioni in dir, che crea se manca.
func SalvaImpostazioni(dir string, i Impostazioni) error {
	if dir == "" {
		return errors.New("non trovo la cartella dei dati di Polaris")
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	b, err := json.MarshalIndent(i.valide(), "", "  ")
	if err != nil {
		return err
	}
	return formato.ScriviAtomico(filepath.Join(dir, nomeImpostazioni), append(b, '\n'))
}
