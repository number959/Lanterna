//go:build windows

package asset

import (
	"context"
	"errors"
)

// Collect legge i dati del PC con AssetScript.
// Segnaposto: lo sostituisce l'implementazione vera (compito «asset» del piano).
func Collect(ctx context.Context) (*Asset, error) {
	return nil, errors.New("lettura dei dati per l'inventario non ancora implementata")
}
