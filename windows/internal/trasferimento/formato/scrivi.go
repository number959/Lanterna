package formato

import (
	"os"
	"path/filepath"
)

// ScriviAtomico scrive dati in percorso passando da un file temporaneo nella
// stessa cartella: chi legge trova il file vecchio o quello nuovo, mai uno a
// metà. Il temporaneo finisce con SuffissoParziale, così se Polaris si ferma
// prima della rinomina il ritorno non lo restituisce come file dell'utente.
func ScriviAtomico(percorso string, dati []byte) error {
	f, err := os.CreateTemp(filepath.Dir(percorso), filepath.Base(percorso)+".*"+SuffissoParziale)
	if err != nil {
		return err
	}
	_, err = f.Write(dati)
	if err == nil {
		err = f.Sync()
	}
	if errChiudi := f.Close(); err == nil {
		err = errChiudi
	}
	if err == nil {
		err = os.Rename(f.Name(), percorso)
	}
	if err != nil {
		os.Remove(f.Name())
	}
	return err
}
