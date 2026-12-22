package ritorno

import (
	"hash"
	"os"
	"path/filepath"
	"time"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/sistema"
)

// Destinazioni sono le cartelle dell'utente sul PC nuovo.
type Destinazioni struct {
	Profilo  string            // la cartella dell'utente
	Note     map[string]string // "Desktop" → percorso vero; manca se Windows non lo dice
	OneDrive []string          // le cartelle di OneDrive dell'utente
}

// AmbienteR è quello che il ritorno prende dal PC nuovo. I test ne sostituiscono una parte.
type AmbienteR struct {
	PC, Versione, Utente string
	Amministratore       bool
	Ora                  func() time.Time
	Attesa               func(time.Duration)
	Destinazioni         func() (Destinazioni, error)
	UtenteSessione       func() (string, error)
	UtenteProcesso       func() (string, error)
	InfoUnita            func(percorso string) (sistema.Unita, error)
	Meccanico            func(percorso string) (bool, error)
	ServerRisponde       func(percorso string, attesa time.Duration) bool
	Giunzione            func(percorso string) bool                            // sistema.GiunzioneNascosta
	Date                 func(f *os.File, creazione, modifica time.Time) error // sistema.ImpostaDate
	Sincronizza          func(*os.File) error                                  // (*os.File).Sync: i dati sul disco
	Rinomina             func(da, a string) error                              // sistema.RinominaSenzaSostituire
	Rileggi              func(percorso string, h hash.Hash) (bool, error)
	SegnaZona            func(percorso string, zona int) error
	AccessoControllato   func() bool
	Giornale             string // percorso del giornale
	Vivo                 func(pid int, avvio time.Time) bool
	Avvio                time.Time
}

// AmbienteRitornoVero è il PC su cui gira Polaris.
func AmbienteRitornoVero(versione string) AmbienteR {
	pc, _ := os.Hostname()
	return AmbienteR{
		PC:                 pc,
		Versione:           versione,
		Utente:             os.Getenv("USERNAME"),
		Amministratore:     sistema.Amministratore(),
		Ora:                time.Now,
		Attesa:             time.Sleep,
		Destinazioni:       destinazioni,
		UtenteSessione:     sistema.UtenteSessione,
		UtenteProcesso:     sistema.UtenteProcesso,
		InfoUnita:          sistema.InfoUnita,
		Meccanico:          sistema.Meccanico,
		ServerRisponde:     sistema.ServerRisponde,
		Giunzione:          sistema.GiunzioneNascosta,
		Date:               sistema.ImpostaDate,
		Sincronizza:        (*os.File).Sync,
		Rinomina:           sistema.RinominaSenzaSostituire,
		Rileggi:            sistema.RileggiSenzaCache,
		SegnaZona:          sistema.ScriviZona,
		AccessoControllato: sistema.AccessoControllatoAttivo,
		Giornale:           filepath.Join(copia.CartellaDati(), "ritorno.giornale"),
		Vivo:               sistema.ProcessoVivo,
		Avvio:              sistema.AvvioProcesso(),
	}
}

// disco è il volume di una cartella; se non c'è ancora, è quello della cartella sopra.
func (amb AmbienteR) disco(dir string) (sistema.Unita, error) {
	u, err := amb.InfoUnita(dir)
	if sopra := cartellaDi(dir); err != nil && sopra != "" && sopra != dir {
		return amb.disco(sopra)
	}
	return u, err
}

func destinazioni() (Destinazioni, error) {
	casa, err := sistema.CartellaNota("Profile")
	if err != nil {
		casa, err = os.UserHomeDir()
	}
	if err != nil {
		return Destinazioni{}, err
	}
	d := Destinazioni{Profilo: casa, Note: map[string]string{}}
	for _, n := range note {
		if p, err := sistema.CartellaNota(n); err == nil {
			d.Note[n] = p
		}
	}
	// OneDrive le scrive quando l'utente entra: la prima è una delle altre due (account personale e di lavoro).
	for _, v := range []string{"OneDrive", "OneDriveConsumer", "OneDriveCommercial"} {
		if p := os.Getenv(v); p != "" {
			d.OneDrive = append(d.OneDrive, p)
		}
	}
	return d, nil
}
