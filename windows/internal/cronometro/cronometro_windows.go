// Package cronometro misura gli intervalli brevi: ping, connessioni, risposte DNS.
package cronometro

import (
	"sync"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	kernel32  = windows.NewLazySystemDLL("kernel32.dll")
	contatore = kernel32.NewProc("QueryPerformanceCounter")
	frequenza = sync.OnceValue(func() float64 { return float64(leggi(kernel32.NewProc("QueryPerformanceFrequency"))) })
)

// Parte avvia la misura: la funzione che dà dice quanto tempo è passato. time.Since su Windows non basta: l'orologio di Go
// va avanti a ogni tic del sistema, anche di 15,6 ms alla volta, e un ping di 2 ms risulterebbe di 0 o di 15,6.
func Parte() func() time.Duration {
	inizio := leggi(contatore)
	return func() time.Duration {
		return time.Duration(float64(leggi(contatore)-inizio) / frequenza() * float64(time.Second))
	}
}

// leggi chiama una delle due funzioni, che da Windows XP in poi riescono sempre.
func leggi(p *windows.LazyProc) (n int64) {
	p.Call(uintptr(unsafe.Pointer(&n)))
	return n
}
