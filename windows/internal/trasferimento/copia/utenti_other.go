//go:build !windows

package copia

// Utenti fuori da Windows non trova profili.
func Utenti() []Utente { return nil }
