//go:build linux

package main

import (
	"context"
	"errors"
	"math"
	"time"

	"lanterna/internal/scan"
)

// La salute del telefono: il guscio la legge da Android quando gliela si chiede, qui i suoi numeri prendono un nome.
type (
	msgSalute struct {
		ID     int `json:"id"`
		Spazio *struct {
			Totale float64 `json:"totale"`
			Libero float64 `json:"libero"`
		} `json:"spazio"`
		Batteria *msgBatteria `json:"batteria"`
		Memoria  *struct {
			Totale int64 `json:"totale"`
			Libera int64 `json:"libera"`
			Poca   bool  `json:"poca"`
		} `json:"memoria"`
		Sistema *msgSistema `json:"sistema"`
	}
	// msgBatteria ha le costanti di BatteryManager.
	msgBatteria struct {
		Percento       int   `json:"percento"`
		Stato          int   `json:"stato"`
		Presa          int   `json:"presa"`
		Salute         int   `json:"salute"`
		Decimi         int   `json:"decimi"` // di grado
		Millivolt      int   `json:"millivolt"`
		Cicli          int   `json:"cicli"`
		MicroAmpereOra int64 `json:"microampereora"`
		MancaMs        int64 `json:"mancaMs"`
	}
	msgSistema struct {
		Caldo     int    `json:"caldo"`
		Risparmio bool   `json:"risparmio"`
		Patch     string `json:"patch"`
		AccesoMs  int64  `json:"accesoMs"`
		Blocco    bool   `json:"blocco"`
		Core      int    `json:"core"`
		Chip      string `json:"chip"`
	}
)

var (
	statiBatteria  = map[int]string{2: "charging", 3: "discharging", 4: "not-charging", 5: "full"}
	prese          = map[int]string{1: "ac", 2: "usb", 4: "wireless", 8: "dock"}
	saluteBatteria = map[int]string{2: "good", 3: "overheat", 4: "dead", 5: "overvoltage", 6: "failure", 7: "cold"}
)

// Telefono chiede ad Android come sta il telefono e aspetta la risposta.
func (g *guscio) Telefono(ctx context.Context) (*scan.PhoneData, error) {
	g.mu.Lock()
	g.domande++
	id := g.domande
	g.mu.Unlock()
	g.manda(map[string]any{"tipo": "salute", "id": id})
	if !g.aspetta(ctx, g.attesaSalute, func() bool { return g.salute != nil && g.salute.ID == id }) {
		return nil, errors.New("Android non ha detto come sta il telefono: ripeti l'analisi")
	}
	g.mu.Lock()
	d := saluteDa(g.salute)
	g.mu.Unlock()
	if *d == (scan.PhoneData{}) {
		return nil, errors.New("Android non ha dato nessun dato di questo telefono")
	}
	return d, nil
}

func saluteDa(m *msgSalute) *scan.PhoneData {
	d := &scan.PhoneData{}
	if x := m.Spazio; x != nil && x.Totale > 0 {
		d.Storage = &scan.PhoneStorage{TotalGB: arrotonda(x.Totale/1e9, 1), FreeGB: arrotonda(x.Libero/1e9, 2)}
	}
	if x := m.Batteria; x != nil {
		d.Battery = &scan.PhoneBattery{LevelPct: x.Percento, Status: statiBatteria[x.Stato], Plugged: prese[x.Presa], Health: saluteBatteria[x.Salute], TempC: float64(x.Decimi) / 10,
			VoltageV: arrotonda(float64(x.Millivolt)/1000, 2), Cycles: x.Cicli, ChargeMAh: int(x.MicroAmpereOra / 1000), FullInMin: int(math.Ceil(float64(x.MancaMs) / 60000))}
	}
	if x := m.Memoria; x != nil && x.Totale > 0 {
		d.Memory = &scan.PhoneMemory{TotalMB: x.Totale >> 20, AvailableMB: x.Libera >> 20, Low: x.Poca}
	}
	if x := m.Sistema; x != nil {
		d.System = &scan.PhoneSystem{Thermal: x.Caldo, PowerSave: x.Risparmio, UptimeSec: x.AccesoMs / 1000, ScreenLock: x.Blocco, Cores: x.Core}
		if _, err := time.Parse(time.DateOnly, x.Patch); err == nil {
			d.System.Patch = x.Patch
		}
		if x.Chip != "unknown" {
			d.System.Chip = x.Chip
		}
	}
	return d
}

func arrotonda(v float64, cifre int) float64 {
	k := math.Pow10(cifre)
	return math.Round(v*k) / k
}
