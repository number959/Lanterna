//go:build windows

package gui

import (
	"runtime"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

// oggetto è un oggetto COM: comincia con l'indirizzo dei suoi metodi.
type oggetto struct{ metodi *[32]uintptr }

// I metodi che servono, per posizione (ShObjIdl_core.h): IUnknown, IFileDialog e IShellItem.
const (
	release        = 2
	show           = 3
	setOptions     = 9
	setTitle       = 17
	setOkLabel     = 18
	getResult      = 20
	getDisplayName = 5
)

var (
	creaOggetto       = windows.NewLazySystemDLL("ole32.dll").NewProc("CoCreateInstance")
	clsidScegliFile   = windows.GUID{Data1: 0xDC1C5A9C, Data2: 0xE88A, Data3: 0x4DDE, Data4: [8]byte{0xA5, 0xA1, 0x60, 0xF8, 0x2A, 0x20, 0xAE, 0xF7}}
	iidFileOpenDialog = windows.GUID{Data1: 0xD57C7288, Data2: 0xD4AD, Data3: 0x4768, Data4: [8]byte{0xBE, 0x02, 0x9D, 0x96, 0x95, 0x32, 0xD9, 0x60}}
)

// esito traduce un HRESULT.
func esito(r uintptr) error {
	if int32(r) < 0 {
		return syscall.Errno(uint32(r))
	}
	return nil
}

//go:uintptrescapes
func (o *oggetto) chiama(metodo int, argomenti ...uintptr) error {
	r, _, _ := syscall.SyscallN(o.metodi[metodo], append([]uintptr{uintptr(unsafe.Pointer(o))}, argomenti...)...)
	return esito(r)
}

// davanti dà la finestra sopra cui aprire la scelta: quella di Polaris o, con la pagina nel browser, una nostra, invisibile e in
// primo piano. Mai quella di un altro programma: se Polaris si chiudesse a scelta aperta, resterebbe bloccata.
func davanti() (h uintptr, chiudi func()) {
	const wsPopup, wsExTopmost, wsExToolWindow = 0x80000000, 0x8, 0x80
	w := windows.GetForegroundWindow()
	var pid uint32
	if _, err := windows.GetWindowThreadProcessId(w, &pid); err == nil && pid == windows.GetCurrentProcessId() {
		return uintptr(w), func() {}
	}
	user32 := windows.NewLazySystemDLL("user32.dll")
	classe, _ := windows.UTF16PtrFromString("Static")
	h, _, _ = user32.NewProc("CreateWindowExW").Call(wsExTopmost|wsExToolWindow, uintptr(unsafe.Pointer(classe)), 0, wsPopup, 0, 0, 0, 0, 0, 0, 0, 0)
	return h, func() { user32.NewProc("DestroyWindow").Call(h) }
}

// ScegliCartella apre la finestra di Windows per scegliere una cartella o un'unità. Dà "" se si annulla.
func ScegliCartella() (string, error) {
	const (
		annullata = syscall.Errno(0x800704C7) // ERROR_CANCELLED
		// FOS_PICKFOLDERS, FOS_FORCEFILESYSTEM, FOS_PATHMUSTEXIST, FOS_NOCHANGEDIR e FOS_DONTADDTORECENT.
		opzioni  = 0x20 | 0x40 | 0x800 | 0x8 | 0x2000000
		percorso = 0x80058000 // SIGDN_FILESYSPATH
	)
	runtime.LockOSThread() // COM vale per il thread che lo avvia
	defer runtime.UnlockOSThread()
	if err := windows.CoInitializeEx(0, windows.COINIT_APARTMENTTHREADED|windows.COINIT_DISABLE_OLE1DDE); err != nil && err != syscall.Errno(1) { // 1: c'era già
		return "", err
	}
	defer windows.CoUninitialize()
	var d *oggetto
	r, _, _ := creaOggetto.Call(uintptr(unsafe.Pointer(&clsidScegliFile)), 0, 1, uintptr(unsafe.Pointer(&iidFileOpenDialog)), uintptr(unsafe.Pointer(&d)))
	if err := esito(r); err != nil {
		return "", err
	}
	defer d.chiama(release)
	titolo, _ := windows.UTF16PtrFromString("Che cosa controllo?")
	ok, _ := windows.UTF16PtrFromString("Controlla")
	if err := d.chiama(setOptions, opzioni); err != nil {
		return "", err
	}
	_ = d.chiama(setTitle, uintptr(unsafe.Pointer(titolo)))
	_ = d.chiama(setOkLabel, uintptr(unsafe.Pointer(ok)))
	padrona, chiudi := davanti()
	defer chiudi()
	switch err := d.chiama(show, padrona); err {
	case nil:
	case annullata:
		return "", nil
	default:
		return "", err
	}
	var scelta *oggetto
	if err := d.chiama(getResult, uintptr(unsafe.Pointer(&scelta))); err != nil {
		return "", err
	}
	defer scelta.chiama(release)
	var testo *uint16
	if err := scelta.chiama(getDisplayName, percorso, uintptr(unsafe.Pointer(&testo))); err != nil {
		return "", err
	}
	defer windows.CoTaskMemFree(unsafe.Pointer(testo))
	return windows.UTF16PtrToString(testo), nil
}
