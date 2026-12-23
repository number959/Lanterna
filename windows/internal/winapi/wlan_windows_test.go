//go:build windows

package winapi

import (
	"testing"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Quando lo stack di una goroutine non basta più, Go lo sposta: se succede dentro call, Windows non deve scrivere dov'era
// prima. Si prova da molte profondità, così a qualcuna capita proprio lì.
func TestCallWindows(t *testing.T) {
	ora := windows.NewLazySystemDLL("ntdll.dll").NewProc("NtQuerySystemTime")
	var scendi func(n int) int64
	scendi = func(n int) int64 {
		if n > 0 {
			return scendi(n - 1)
		}
		var v int64
		if err := call(ora, uintptr(unsafe.Pointer(&v))); err != nil {
			t.Error(err)
		}
		return v
	}
	const prove = 500
	perse := 0
	for n := range prove {
		v := make(chan int64)
		go func() { v <- scendi(n) }()
		if <-v == 0 {
			perse++
		}
	}
	if perse > 0 {
		t.Errorf("risposte di Windows finite altrove: %d su %d", perse, prove)
	}
}
