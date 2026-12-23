package server

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"time"

	"lanterna/internal/diretta"
	"lanterna/internal/scan"
)

// Wi-Fi in diretta: una lettura al secondo della scheda, finché qualcuno
// guarda la pagina (vedi il pacchetto diretta). Le letture stanno solo qui:
// mai nell'analisi, nei rapporti o nello storico.
//
//	POST   /api/wifi/diretta        avvia: 202 (anche se era già accesa); 409 se
//	                                un altro lavoro la falserebbe; 503 se non c'è
//	                                una scheda da leggere; 501 fuori da Windows
//	GET    /api/wifi/diretta?dopo=N stato, letture dopo la N, reti vicine
//	POST   /api/wifi/diretta/cerca  cerca di nuovo le reti: 202; 409 se è ferma
//	                                o sta già cercando
//	DELETE /api/wifi/diretta        ferma

// fermaDiretta chiude la lettura, se c'è: la chiama ogni lavoro che la
// falserebbe, quando parte. direttaMu è l'ultimo nell'ordine dei lock.
func (s *Server) fermaDiretta(motivo string) {
	s.direttaMu.Lock()
	defer s.direttaMu.Unlock()
	if s.diretta != nil {
		s.diretta.Ferma(motivo)
	}
}

// attesaDiretta: la ricerca delle reti dura fino a 4 secondi, e una chiamata di
// Windows può anche non tornare più.
var attesaDiretta = 6 * time.Second

// lasciaLaScheda aspetta che la lettura fermata sia finita davvero: se stava
// cercando le reti, i tempi di chi misura ne sarebbero falsati. Va chiamata
// senza lock presi.
func (s *Server) lasciaLaScheda(ctx context.Context) {
	finita := make(chan struct{})
	go func() { s.WaitDiretta(); close(finita) }()
	select {
	case <-finita:
	case <-ctx.Done():
	case <-time.After(attesaDiretta):
	}
}

// WaitDiretta attende la fine della lettura.
func (s *Server) WaitDiretta() {
	s.direttaMu.Lock()
	l := s.diretta
	s.direttaMu.Unlock()
	if l != nil {
		l.Aspetta()
	}
}

func (s *Server) startDiretta() (int, error) {
	if s.Diretta == nil {
		return http.StatusNotImplemented, diretta.ErrNonDisponibile
	}
	s.direttaMu.Lock()
	accesa := s.diretta != nil && s.diretta.Attiva()
	s.direttaMu.Unlock()
	if accesa {
		return http.StatusAccepted, nil
	}
	// La scheda si apre prima dei lock: se il servizio di Windows è bloccato,
	// aspetta solo questa richiesta.
	r, err := s.Diretta()
	if errors.Is(err, diretta.ErrNonDisponibile) {
		return http.StatusNotImplemented, err
	}
	if err != nil {
		return http.StatusServiceUnavailable, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	err = s.occupata()
	if err == nil && s.surveyBusy() {
		err = errSurveyRunning
	}
	if err != nil {
		r.Close()
		return http.StatusConflict, err
	}
	s.direttaMu.Lock()
	defer s.direttaMu.Unlock()
	if s.diretta != nil && s.diretta.Attiva() {
		r.Close() // due pagine insieme: vale la prima
		return http.StatusAccepted, nil
	}
	s.diretta = diretta.Avvia(r)
	return http.StatusAccepted, nil
}

func (s *Server) direttaRoutes(mux *http.ServeMux) {
	adesso := func() *diretta.Lavoro {
		s.direttaMu.Lock()
		defer s.direttaMu.Unlock()
		return s.diretta
	}
	mux.HandleFunc("POST /api/wifi/diretta", func(w http.ResponseWriter, r *http.Request) {
		code, err := s.startDiretta()
		if err != nil {
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, code, map[string]bool{"started": true})
	})
	mux.HandleFunc("GET /api/wifi/diretta", func(w http.ResponseWriter, r *http.Request) {
		dopo, _ := strconv.Atoi(r.URL.Query().Get("dopo")) // senza numero, tutte
		if l := adesso(); l != nil {
			writeJSON(w, 200, l.Stato(dopo))
			return
		}
		writeJSON(w, 200, diretta.Stato{Letture: []diretta.Lettura{}, Reti: []scan.Bss{}})
	})
	mux.HandleFunc("POST /api/wifi/diretta/cerca", func(w http.ResponseWriter, r *http.Request) {
		if l := adesso(); l == nil || !l.Cerca() {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "la lettura è ferma, o sta già cercando le reti"})
			return
		}
		writeJSON(w, http.StatusAccepted, map[string]bool{"started": true})
	})
	mux.HandleFunc("DELETE /api/wifi/diretta", func(w http.ResponseWriter, r *http.Request) {
		s.fermaDiretta("")
		writeJSON(w, 200, map[string]bool{"stopping": true})
	})
}
