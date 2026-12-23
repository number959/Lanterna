//go:build !windows

// Package cronometro misura gli intervalli brevi: ping, connessioni, risposte DNS.
package cronometro

import "time"

// Parte avvia la misura: la funzione che dà dice quanto tempo è passato.
func Parte() func() time.Duration {
	inizio := time.Now()
	return func() time.Duration { return time.Since(inizio) }
}
