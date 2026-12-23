//go:build windows

package diretta

import (
	"context"
	"errors"
	"sync"

	"lanterna/internal/scan"
	"lanterna/internal/survey"
	"lanterna/internal/winapi"
	"lanterna/internal/wlan"
)

// scheda è la Radio vera: la scheda collegata, altrimenti la prima.
type scheda struct {
	s    *winapi.WlanSession
	mu   sync.Mutex // guid e mio: ricerca e ping lavorano accanto alle letture
	guid [16]byte
	mio  string // l'indirizzo della scheda, letto con il gateway
}

// Apri apre il servizio Wi-Fi e sceglie la scheda. Un errore vuol dire che da
// leggere non c'è niente: nessuna scheda, o servizio spento.
func Apri() (Radio, error) {
	s, err := winapi.OpenWlan()
	if err != nil {
		return nil, err
	}
	r := &scheda{s: s}
	if err := r.scegli(); err != nil {
		s.Close()
		return nil, err
	}
	// Senza gli avvisi si contano solo le disconnessioni che durano di più.
	_ = s.Ascolta()
	return r, nil
}

func (r *scheda) scegli() error {
	v, err := r.s.Interfaces()
	if err != nil {
		return err
	}
	if len(v) == 0 {
		return errors.New(scan.NoWifiAdapter)
	}
	it := v[0]
	for _, x := range v {
		if x.State == wlan.StateConnected {
			it = x
			break
		}
	}
	r.mu.Lock()
	r.guid = it.GUID
	r.mu.Unlock()
	return nil
}

func (r *scheda) questa() [16]byte {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.guid
}

func (r *scheda) radio() survey.Radio { return survey.Su(r.s, r.questa()) }

// Link legge il collegamento. Se non riesce guarda se intanto si è collegata
// un'altra scheda, o se quella di prima è stata staccata.
func (r *scheda) Link() (survey.Link, error) {
	if l, err := r.radio().Link(); err == nil {
		return l, nil
	}
	if err := r.scegli(); err != nil {
		return survey.Link{}, err
	}
	return r.radio().Link()
}

func (r *scheda) Scan(ctx context.Context) error { return r.radio().Scan(ctx) }

func (r *scheda) Networks() ([]survey.Seen, error) { return r.radio().Networks() }

// Gateway si rilegge a ogni chiamata: collegandosi a un'altra rete cambia.
func (r *scheda) Gateway() string {
	gw, mio := winapi.InterfaceGateway(r.questa())
	r.mu.Lock()
	defer r.mu.Unlock()
	r.mio = mio
	return gw
}

func (r *scheda) Pinger() (winapi.Pinger, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return winapi.NewPingerDa(r.mio)
}

func (r *scheda) Contatori() (wlan.Contatori, error) { return r.s.Contatori(r.questa()) }

func (r *scheda) Cadute() int { return r.s.Cadute(r.questa()) }

func (r *scheda) Close() { r.s.Close() }
