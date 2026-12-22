package ritorno

import (
	"testing"

	"golang.org/x/sys/windows"
)

// La CI di Windows lancia solo le prove con questo nome. Qui il PC vecchio ha una lettera sua, come un disco vero: la
// cartella temporanea sta nell'AppData di chi prova, che il ritorno lascia fuori.
func TestRitornoCompletoWindows(t *testing.T) {
	usate, err := windows.GetLogicalDrives()
	if err != nil {
		t.Fatal(err)
	}
	lettera := 'Z'
	for usate&(1<<(lettera-'A')) != 0 {
		lettera--
	}
	disco := string(lettera) + ":"
	nome, err := windows.UTF16PtrFromString(disco)
	if err != nil {
		t.Fatal(err)
	}
	dove, err := windows.UTF16PtrFromString(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := windows.DefineDosDevice(0, nome, dove); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := windows.DefineDosDevice(windows.DDD_REMOVE_DEFINITION|windows.DDD_EXACT_MATCH_ON_REMOVE, nome, dove); err != nil {
			t.Error(err)
		}
	})
	andataERitorno(t, disco+`\`)
}

func TestAmbienteVeroWindows(t *testing.T) { ambienteVero(t) }
