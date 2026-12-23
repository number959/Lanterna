//go:build windows

package winapi

import (
	"syscall"
	"testing"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Gli avvisi arrivano su una funzione chiamata da Windows: qui la si chiama
// come farebbe lui, senza bisogno di una scheda Wi-Fi.
func TestCaduteWindows(t *testing.T) {
	a, b := windows.GUID{Data1: 1}, windows.GUID{Data1: 2}
	s := &WlanSession{ascolto: prossimo.Add(1)}
	ascolti.Store(s.ascolto, &ascolto{cadute: map[windows.GUID]int{}})
	defer ascolti.Delete(s.ascolto)
	arriva := func(sorgente, codice uint32, g windows.GUID, chi uintptr) {
		n := notifica{Sorgente: sorgente, Codice: codice, Scheda: g}
		syscall.SyscallN(avvisa(), uintptr(unsafe.Pointer(&n)), chi)
	}
	arriva(sorgenteACM, acmScollegata, a, s.ascolto)
	arriva(sorgenteACM, acmScollegata, a, s.ascolto)
	arriva(sorgenteACM, 7, a, s.ascolto)                    // ricerca finita: non è una caduta
	arriva(16, acmScollegata, a, s.ascolto)                 // un'altra sorgente
	arriva(sorgenteACM, acmScollegata, b, s.ascolto)        // un'altra scheda
	arriva(sorgenteACM, acmScollegata, a, s.ascolto+100000) // una lettura già chiusa
	guid := func(g windows.GUID) [16]byte { return *(*[16]byte)(unsafe.Pointer(&g)) }
	if n := s.Cadute(guid(a)); n != 2 {
		t.Errorf("cadute della scheda: %d, attese 2", n)
	}
	if n := s.Cadute(guid(a)); n != 0 {
		t.Errorf("contate due volte: %d", n)
	}
	if n := s.Cadute(guid(b)); n != 1 {
		t.Errorf("cadute dell'altra scheda: %d, attesa 1", n)
	}
	if n := (&WlanSession{}).Cadute(guid(a)); n != 0 {
		t.Errorf("senza avvisi: %d", n)
	}
}
