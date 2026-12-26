//go:build windows

package gui

import (
	"os"
	"path/filepath"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// La finestra vera di Windows: una volta si annulla, una volta si scrive una cartella e si conferma.
func TestScegliCartellaWindows(t *testing.T) {
	const wmSetText, wmCommand, conferma, annulla = 0x000C, 0x0111, 1, 2
	user32 := windows.NewLazySystemDLL("user32.dll")
	trova, manda, posta := user32.NewProc("FindWindowExW"), user32.NewProc("SendMessageW"), user32.NewProc("PostMessageW")
	testo := func(s string) *uint16 {
		p, _ := windows.UTF16PtrFromString(s)
		return p
	}
	classe, titolo, edit := testo("#32770"), testo("Che cosa controllo?"), testo("Edit")
	dialogo := func() uintptr {
		for h := uintptr(0); ; {
			if h, _, _ = trova.Call(0, h, uintptr(unsafe.Pointer(classe)), uintptr(unsafe.Pointer(titolo))); h == 0 {
				return 0
			}
			var pid uint32
			if _, err := windows.GetWindowThreadProcessId(windows.HWND(h), &pid); err == nil && pid == windows.GetCurrentProcessId() && windows.IsWindowVisible(windows.HWND(h)) {
				return h
			}
		}
	}
	dir := filepath.Join(t.TempDir(), "Università 日本")
	if err := os.Mkdir(dir, 0o777); err != nil {
		t.Fatal(err)
	}
	type risposta struct {
		dir string
		err error
	}
	for _, scrivi := range []string{"", dir} {
		fatto := make(chan risposta, 1)
		go func() {
			d, err := ScegliCartella()
			fatto <- risposta{d, err}
		}()
		var h uintptr
		for i := 0; h == 0 && i < 150; i++ {
			time.Sleep(100 * time.Millisecond)
			h = dialogo()
		}
		if h == 0 {
			t.Fatal("la finestra non si è aperta")
		}
		time.Sleep(time.Second) // finisce di riempirsi
		tasto := uintptr(annulla)
		if scrivi != "" {
			tasto = conferma
			casella, _, _ := trova.Call(h, 0, uintptr(unsafe.Pointer(edit)), 0)
			if casella == 0 {
				t.Fatal("manca la casella del nome")
			}
			manda.Call(casella, wmSetText, 0, uintptr(unsafe.Pointer(testo(scrivi))))
		}
		posta.Call(h, wmCommand, tasto, 0)
		select {
		case r := <-fatto:
			if r.err != nil {
				t.Fatalf("errore: %v", r.err)
			}
			if scrivi == "" {
				if r.dir != "" {
					t.Error("annullata, ma dà una cartella")
				}
				continue
			}
			a, errA := os.Stat(r.dir)
			b, errB := os.Stat(dir)
			if errA != nil || errB != nil || !os.SameFile(a, b) { // il nome può arrivare in forma lunga
				t.Error("la cartella scelta non è quella scritta")
			}
		case <-time.After(20 * time.Second):
			t.Fatal("la finestra non si è chiusa")
		}
	}
}
