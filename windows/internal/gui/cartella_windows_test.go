//go:build windows

package gui

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// La finestra vera di Windows. Con Polaris davanti la ferma finché non si è scelto, e si annulla. Con un altro programma davanti,
// come quando la pagina è nel browser, sta sopra a tutto senza bloccarlo: si scrive una cartella e si preme «Controlla».
func TestScegliCartellaWindows(t *testing.T) {
	const wmSetText, wmClose, bmClick, conferma, annulla = 0x000C, 0x0010, 0x00F5, 1, 2
	user32 := windows.NewLazySystemDLL("user32.dll")
	trova, manda, posta := user32.NewProc("FindWindowExW"), user32.NewProc("SendMessageW"), user32.NewProc("PostMessageW")
	parente, stile, bottone := user32.NewProc("GetWindow"), user32.NewProc("GetWindowLongW"), user32.NewProc("GetDlgItem")
	testo := func(s string) *uint16 {
		p, _ := windows.UTF16PtrFromString(s)
		return p
	}
	static, classe, titolo, edit := testo("Static"), testo("#32770"), testo("Che cosa controllo?"), testo("Edit")
	nostra := func(h uintptr) bool {
		var pid uint32
		_, err := windows.GetWindowThreadProcessId(windows.HWND(h), &pid)
		return err == nil && pid == windows.GetCurrentProcessId()
	}
	accesa := func(h uintptr) bool {
		r, _, _ := user32.NewProc("IsWindowEnabled").Call(h)
		return r != 0
	}
	dialogo := func() uintptr {
		for h := uintptr(0); ; {
			if h, _, _ = trova.Call(0, h, uintptr(unsafe.Pointer(classe)), uintptr(unsafe.Pointer(titolo))); h == 0 {
				return 0
			}
			if nostra(h) && windows.IsWindowVisible(windows.HWND(h)) {
				return h
			}
		}
	}
	// Una finestra come quella di Polaris, con i suoi messaggi. In primo piano ci va se Windows lo permette.
	aperta := make(chan uintptr)
	go func() {
		runtime.LockOSThread()
		h, _, _ := user32.NewProc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(static)), 0, 0x10CF0000, 0, 0, 400, 300, 0, 0, 0, 0) // WS_OVERLAPPEDWINDOW, WS_VISIBLE
		user32.NewProc("SetForegroundWindow").Call(h)
		aperta <- h
		for msg := new([6]uint64); ; {
			if r, _, _ := user32.NewProc("GetMessageW").Call(uintptr(unsafe.Pointer(msg)), 0, 0, 0); int32(r) <= 0 {
				return
			}
			user32.NewProc("DispatchMessageW").Call(uintptr(unsafe.Pointer(msg)))
		}
	}()
	polaris := <-aperta
	dir := filepath.Join(t.TempDir(), "Università 日本")
	if err := os.Mkdir(dir, 0o777); err != nil {
		t.Fatal(err)
	}
	type risposta struct {
		dir string
		err error
	}
	for _, scrivi := range []string{"", dir} {
		if scrivi != "" {
			manda.Call(polaris, wmClose, 0, 0)
		}
		davanti := uintptr(windows.GetForegroundWindow()) == polaris
		t.Logf("Polaris davanti: %v", davanti)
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
		padrona, _, _ := parente.Call(h, 4)     // GW_OWNER
		ex, _, _ := stile.Call(h, ^uintptr(19)) // GWL_EXSTYLE
		if davanti && (padrona != polaris || accesa(polaris)) {
			t.Error("Polaris non aspetta la scelta")
		}
		if !davanti && (!nostra(padrona) || ex&0x8 == 0) { // WS_EX_TOPMOST
			t.Error("la scelta può finire dietro o bloccare un altro programma")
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
		var r risposta
		for i, chiusa := 0, false; !chiusa; i++ {
			if i == 10 {
				t.Fatal("la finestra non si è chiusa")
			}
			b, _, _ := bottone.Call(h, tasto)
			posta.Call(b, bmClick, 0, 0) // un clic può solo entrare nella cartella scritta: il successivo la sceglie
			select {
			case r = <-fatto:
				chiusa = true
			case <-time.After(2 * time.Second):
			}
		}
		if r.err != nil {
			t.Fatalf("errore: %v", r.err)
		}
		if scrivi == "" {
			if r.dir != "" {
				t.Error("annullata, ma dà una cartella")
			}
			if !accesa(polaris) {
				t.Error("chiusa la scelta, Polaris resta bloccata")
			}
			continue
		}
		a, errA := os.Stat(r.dir)
		b, errB := os.Stat(dir)
		if errA != nil || errB != nil || !os.SameFile(a, b) { // il nome può arrivare in forma lunga
			t.Error("la cartella scelta non è quella scritta")
		}
	}
}
