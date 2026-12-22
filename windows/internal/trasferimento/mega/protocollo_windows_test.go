package mega

import "testing"

// Il caricamento intero su Windows: letture, date, percorsi lunghi e file di esito sulla copia.
func TestCaricamentoWindows(t *testing.T) { caricamentoVero(t) }

// Windows accetta nomi che non sono testo valido, e li ridà come sono.
func TestNomiMezzoEmojiWindows(t *testing.T) { nomiMezzoEmoji(t) }
