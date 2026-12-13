//go:build windows

package asset

import (
	"context"
	"errors"
	"fmt"
	"time"

	"lanterna/internal/winapi"
	"lanterna/internal/winps"
)

// tempoMassimo è il limite di AssetScript intero. Lo script esce solo alla
// fine: se si ferma prima, non resta niente. Per questo ogni lettura CIM ha il
// suo limite di 15 secondi e l'attivazione, la parte più lenta, di 20.
const tempoMassimo = 90 * time.Second

// Collect legge i dati del PC con AssetScript.
func Collect(ctx context.Context) (*Asset, error) {
	ctx, cancel := context.WithTimeout(ctx, tempoMassimo)
	defer cancel()
	out, err := winps.Command(ctx, AssetScript).Output()
	// Un JSON completo vale anche se PowerShell poi non esce bene.
	a, perr := Parse(out)
	switch {
	case perr == nil:
		a.Amministratore = winapi.Elevated()
		return a, nil
	case errors.Is(ctx.Err(), context.DeadlineExceeded):
		return nil, errors.New("lettura dei dati del PC non finita in tempo")
	case ctx.Err() != nil:
		return nil, errors.New("lettura dei dati del PC annullata")
	case err != nil:
		return nil, fmt.Errorf("lettura dei dati del PC non riuscita: %w", winps.Explain(err))
	}
	return nil, fmt.Errorf("lettura dei dati del PC non riuscita: %w", perr)
}
