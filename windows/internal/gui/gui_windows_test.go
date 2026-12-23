package gui

import (
	"runtime"
	"slices"
	"testing"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Con un lavoro in corso la finestra si chiude solo dopo la risposta. Si prova con una finestra nascosta, senza WebView2.
func TestChiusuraWindows(t *testing.T) {
	runtime.LockOSThread() // una finestra è del thread che la crea
	defer runtime.UnlockOSThread()
	const (
		wmClose         = 0x0010
		wmGetTextLength = 0x000E
	)
	user32 := windows.NewLazySystemDLL("user32.dll")
	crea, manda, esiste := user32.NewProc("CreateWindowExW"), user32.NewProc("SendMessageW"), user32.NewProc("IsWindow")
	classe, _ := windows.UTF16PtrFromString("STATIC")
	titolo, _ := windows.UTF16PtrFromString("prova")
	finestra := func() uintptr {
		h, _, err := crea.Call(0, uintptr(unsafe.Pointer(classe)), uintptr(unsafe.Pointer(titolo)), 0, 0, 0, 10, 10, 0, 0, 0, 0)
		if h == 0 {
			t.Fatalf("finestra di prova: %v", err)
		}
		return h
	}
	chiusa := func(h uintptr) bool {
		manda.Call(h, wmClose, 0, 0)
		r, _, _ := esiste.Call(h)
		return r == 0
	}

	h, testo, resta := finestra(), "La copia è ancora in corso.", true
	var chieste []string
	siVede := func(bool) {} // TestRidottaWindows lo prova con la finestra vera
	sorveglia(h, func() string { return testo }, func(hwnd uintptr, domanda string) bool {
		chieste = append(chieste, domanda)
		if hwnd != h {
			t.Error("la domanda non è della finestra")
		}
		manda.Call(h, wmClose, 0, 0) // «Chiudi» dalla barra delle applicazioni con la domanda già aperta
		return resta
	}, siVede)
	if n, _, _ := manda.Call(h, wmGetTextLength, 0, 0); n != 5 {
		t.Errorf("gli altri messaggi non arrivano alla finestra: titolo di %d caratteri", n)
	}
	if chiusa(h) {
		t.Fatal("risposto Sì, la finestra si è chiusa")
	}
	resta = false
	if !chiusa(h) {
		t.Error("risposto No, la finestra è ancora aperta")
	}
	if want := []string{testo, testo}; !slices.Equal(chieste, want) {
		t.Errorf("domande %q", chieste)
	}

	h, testo, chieste = finestra(), "", nil
	sorveglia(h, func() string { return testo }, func(uintptr, string) bool { t.Error("domanda senza motivo"); return true }, siVede)
	if !chiusa(h) {
		t.Error("senza lavori in corso la finestra resta aperta")
	}
}
