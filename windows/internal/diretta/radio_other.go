//go:build !windows

package diretta

// Apri: fuori da Windows non c'è niente da leggere.
func Apri() (Radio, error) { return nil, ErrNonDisponibile }
