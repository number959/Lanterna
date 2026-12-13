//go:build !windows

package inventario

import "os"

// sposta rinomina da in a (su Windows aspetta anche che la rinomina sia sul disco).
func sposta(da, a string) error { return os.Rename(da, a) }
