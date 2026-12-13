//go:build !windows

package asset

import (
	"context"
	"errors"
)

// Collect legge i dati del PC. Fuori da Windows non c'è niente da leggere.
func Collect(ctx context.Context) (*Asset, error) {
	return nil, errors.New("i dati per l'inventario si leggono solo su Windows")
}
