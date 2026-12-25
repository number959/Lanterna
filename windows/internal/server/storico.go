package server

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"lanterna/internal/storico"
)

// storicoRoutes ricorda l'ultima analisi e dà quelle già fatte sulla stessa rete, per la striscia del tempo. Le stelle le
// calcola la pagina; la data e la rete vengono dal rapporto, che la pagina non può cambiare.
func (s *Server) storicoRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/storico", func(w http.ResponseWriter, r *http.Request) {
		errore := func(codice int, testo string) { writeJSON(w, codice, map[string]string{"error": testo}) }
		dir := s.CartellaDati
		if s.Trasferimento != nil {
			dir = s.Trasferimento.CartellaDati
		}
		if dir == "" || !s.trasf.dentro(r) { // scrive sul PC: vale la chiave della finestra
			errore(http.StatusForbidden, "La pagina non ha la chiave di Polaris.")
			return
		}
		var q struct {
			Analisi string                 `json:"analisi"`
			Stelle  map[string][][2]string `json:"stelle"`
		}
		if codice, err := readJSON(w, r, &q); err != nil {
			errore(codice, err.Error())
			return
		}
		s.mu.Lock()
		last := s.last
		s.mu.Unlock()
		var sc struct {
			Agent struct {
				StartedAt string `json:"startedAt"`
			} `json:"agent"`
			Gateway struct {
				IP  string `json:"ip"`
				MAC string `json:"mac"`
			} `json:"gateway"`
			Wifi struct {
				Connected struct {
					SSID string `json:"ssid"`
				} `json:"connected"`
			} `json:"wifi"`
		}
		_ = json.Unmarshal(last, &sc) // senza analisi la data resta vuota
		quando, err := time.Parse(time.RFC3339, sc.Agent.StartedAt)
		if err != nil || q.Analisi != sc.Agent.StartedAt {
			errore(http.StatusConflict, "Queste stelle non sono dell'ultima analisi.")
			return
		}
		rete := storico.Sigla(sc.Gateway.MAC)
		if s.Collector.Sistema != "" { // il telefono non può leggere il MAC del router
			rete = storico.SiglaRete(sc.Wifi.Connected.SSID, sc.Gateway.IP)
		}
		if rete == "" { // non si sa di quale rete è
			writeJSON(w, 200, []storico.Voce{})
			return
		}
		voci, err := storico.Aggiungi(dir, storico.Voce{Quando: quando, Rete: rete, Stelle: q.Stelle}, time.Now())
		switch {
		case errors.Is(err, storico.ErrNonValida):
			errore(http.StatusBadRequest, err.Error())
		case err != nil:
			errore(http.StatusInternalServerError, testoErrore(err))
		default:
			writeJSON(w, 200, voci)
		}
	})
}
