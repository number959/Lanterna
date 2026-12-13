//go:build windows

package inventario

import (
	"os"

	"golang.org/x/sys/windows"
)

// sposta rinomina da in a e torna solo quando la rinomina è scritta sul disco
// (MOVEFILE_WRITE_THROUGH, che os.Rename non chiede): con la cache in
// scrittura attiva, la penna si può togliere appena Polaris dice «Salvato».
// Se così non riesce si rinomina come prima, con os.Rename (che per esempio
// accetta anche i percorsi oltre i 260 caratteri).
func sposta(da, a string) error {
	f, err := windows.UTF16PtrFromString(da)
	if err != nil {
		return err
	}
	t, err := windows.UTF16PtrFromString(a)
	if err != nil {
		return err
	}
	if windows.MoveFileEx(f, t, windows.MOVEFILE_REPLACE_EXISTING|windows.MOVEFILE_WRITE_THROUGH) == nil {
		return nil
	}
	return os.Rename(da, a)
}
