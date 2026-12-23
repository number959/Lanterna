//go:build windows

package diretta

import (
	"errors"
	"testing"

	"lanterna/internal/survey"
)

// Sulla scheda vera, se c'è: niente nomi di reti o indirizzi nell'output.
func TestApriWindows(t *testing.T) {
	r, err := Apri()
	if err != nil {
		t.Skipf("nessuna scheda Wi-Fi da leggere: %v", err)
	}
	defer r.Close()
	l, err := r.Link()
	if errors.Is(err, survey.ErrNotConnected) {
		t.Log("scheda non collegata")
	} else if err != nil {
		t.Logf("collegamento non leggibile: %v", err)
	} else if l.BSSID == "" {
		t.Error("collegata, ma senza access point")
	}
	if n := r.Cadute(); n != 0 {
		t.Errorf("cadute appena aperta: %d", n)
	}
	c, err := r.Contatori()
	t.Logf("contatori: trasmessi %v, ripetuti %v, errore %v", c.Trasmessi > 0, c.Ripetuti > 0, err)
}
