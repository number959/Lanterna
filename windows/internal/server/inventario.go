package server

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"sync"
	"time"

	"lanterna/internal/inventario"
)

// Inventario tecnico: ogni PC si salva nella cartella Inventario accanto a
// Polaris.exe, cioè sulla penna (vedi il pacchetto inventario).
//
//	GET  /api/inventario        stato: inventario aperto, salvataggio di questo PC, PC salvati
//	POST /api/inventario        crea l'inventario ({"struttura": "Clinica Rossi"}); 409 se è già aperto.
//	                            Se un'analisi è già finita, salva subito questo PC, in sottofondo
//	POST /api/inventario/salva  salva di nuovo questo PC, in sottofondo (202)
//	PUT  /api/inventario/nomi   nome postazione, stanza, utente e note di un PC
//	                            ({"id", "nome", "stanza", "utente", "note"}): 400 se non
//	                            validi, 404 se l'id non è tra i file dell'inventario
//	POST /api/inventario/excel  rifà Inventario.xlsx: {"file": percorso completo}
//
// A fine analisi, se l'inventario è aperto, questo PC si salva da solo con
// l'analisi appena finita. Seriali e nome utente vanno solo nel file del PC:
// mai nello Scan.

// inventarioJob è il salvataggio di questo PC (protetto da mu).
type inventarioJob struct {
	mu       sync.Mutex
	corrente inventario.Corrente
	running  bool
	ancora   bool // chiesto un altro salvataggio mentre questo era in corso
	finish   chan struct{}
}

// assetTimeout è il tempo massimo per leggere i dati del PC.
const assetTimeout = 3 * time.Minute

// salvaInventario salva questo PC in sottofondo e torna subito: a fine
// analisi si chiama con s.mu preso. Se un salvataggio è già in corso, alla
// fine ne parte un altro, così nel file c'è sempre l'ultima analisi.
func (s *Server) salvaInventario() {
	if s.InventarioDir == "" || s.Asset == nil {
		return
	}
	j := &s.invTec
	j.mu.Lock()
	defer j.mu.Unlock()
	// «In corso» prima di rispondere: subito dopo, la barra non deve dire
	// ancora «Salvato» per il salvataggio di prima.
	j.corrente.Stato, j.corrente.Errore = inventario.StatoInCorso, ""
	if j.running {
		j.ancora = true
		return
	}
	j.running = true
	j.finish = make(chan struct{})
	go func(finish chan struct{}) {
		defer close(finish)
		for {
			id, salvato, err := s.salvaPC()
			j.mu.Lock()
			if j.ancora {
				// Chiesto di nuovo nel frattempo: si rifà, e resta «in corso».
				j.ancora = false
				j.mu.Unlock()
				continue
			}
			switch {
			case errors.Is(err, inventario.ErrNonAttivo):
				j.corrente = inventario.Corrente{Stato: inventario.StatoAssente}
			case err != nil:
				j.corrente.Stato, j.corrente.Errore = inventario.StatoErrore, err.Error()
			default:
				j.corrente = inventario.Corrente{Stato: inventario.StatoSalvato, ID: id, Salvato: salvato}
			}
			j.running = false
			j.mu.Unlock()
			return
		}
	}(j.finish)
}

// salvaPC legge i dati del PC e li salva con l'ultima analisi, se
// l'inventario è aperto (altrimenti inventario.ErrNonAttivo). Non tiene mai
// s.mu mentre legge.
func (s *Server) salvaPC() (id, salvato string, err error) {
	if !inventario.Attivo(s.InventarioDir) {
		return "", "", inventario.ErrNonAttivo
	}
	defer func() {
		if r := recover(); r != nil {
			err = errors.New("errore interno durante il salvataggio nell'inventario")
		}
	}()
	ctx, cancel := context.WithTimeout(context.Background(), assetTimeout)
	defer cancel()
	a, err := s.Asset(ctx)
	if errors.Is(err, context.DeadlineExceeded) {
		return "", "", errors.New("lettura dei dati del PC interrotta: tempo massimo superato")
	}
	if err != nil {
		return "", "", fmt.Errorf("dati del PC non letti: %w", err)
	}
	s.mu.Lock()
	sc := s.last
	s.mu.Unlock()
	return inventario.SalvaPC(s.InventarioDir, a, sc, s.Version)
}

// WaitInventario attende la fine del salvataggio in corso (per i test).
func (s *Server) WaitInventario() {
	s.invTec.mu.Lock()
	ch := s.invTec.finish
	s.invTec.mu.Unlock()
	if ch != nil {
		<-ch
	}
}

// statoInventario è lo stato della cartella con il salvataggio di questo PC.
func (s *Server) statoInventario() inventario.Stato {
	st := inventario.Leggi(s.InventarioDir)
	s.invTec.mu.Lock()
	st.Corrente = s.invTec.corrente
	s.invTec.mu.Unlock()
	if st.Corrente.Stato == "" {
		st.Corrente.Stato = inventario.StatoAssente
	}
	for i := range st.PC {
		st.PC[i].Corrente = st.Corrente.ID != "" && st.PC[i].ID == st.Corrente.ID
	}
	return st
}

// codiceInventario sceglie il codice HTTP per un errore del pacchetto inventario.
func codiceInventario(err error) int {
	var tnv inventario.TestoNonValido
	switch {
	case errors.As(err, &tnv):
		return http.StatusBadRequest
	case errors.Is(err, inventario.ErrSconosciuto):
		return http.StatusNotFound
	case errors.Is(err, inventario.ErrAperto), errors.Is(err, inventario.ErrNonAttivo), errors.Is(err, inventario.ErrExcelAperto):
		return http.StatusConflict
	}
	return http.StatusUnprocessableEntity // cartella non scrivibile, file rovinati
}

func (s *Server) inventarioRoutes(mux *http.ServeMux) {
	disponibile := func(w http.ResponseWriter) bool {
		if s.InventarioDir == "" || s.Asset == nil {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "inventario tecnico non disponibile"})
			return false
		}
		return true
	}
	errore := func(w http.ResponseWriter, err error) {
		writeJSON(w, codiceInventario(err), map[string]string{"error": err.Error()})
	}
	mux.HandleFunc("GET /api/inventario", func(w http.ResponseWriter, r *http.Request) {
		if disponibile(w) {
			writeJSON(w, http.StatusOK, s.statoInventario())
		}
	})
	mux.HandleFunc("POST /api/inventario", func(w http.ResponseWriter, r *http.Request) {
		if !disponibile(w) {
			return
		}
		var body struct {
			Struttura string `json:"struttura"`
		}
		if code, err := readJSON(w, r, &body); err != nil {
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		if err := inventario.Crea(s.InventarioDir, body.Struttura); err != nil {
			errore(w, err)
			return
		}
		// L'analisi di questo PC di solito è già finita (Polaris la fa da solo
		// all'avvio): il PC si salva subito, senza aspettarne un'altra. Se
		// un'analisi è in corso, lo salva la sua fine.
		s.mu.Lock()
		finita := s.last != nil && !s.running
		s.mu.Unlock()
		if finita {
			s.salvaInventario()
		}
		writeJSON(w, http.StatusOK, s.statoInventario())
	})
	mux.HandleFunc("POST /api/inventario/salva", func(w http.ResponseWriter, r *http.Request) {
		if !disponibile(w) {
			return
		}
		if !inventario.Attivo(s.InventarioDir) {
			errore(w, inventario.ErrNonAttivo)
			return
		}
		s.salvaInventario()
		writeJSON(w, http.StatusAccepted, map[string]bool{"started": true})
	})
	mux.HandleFunc("PUT /api/inventario/nomi", func(w http.ResponseWriter, r *http.Request) {
		if !disponibile(w) {
			return
		}
		var body struct {
			ID string `json:"id"`
			inventario.Nomi
		}
		if code, err := readJSON(w, r, &body); err != nil {
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		if err := inventario.ImpostaNomi(s.InventarioDir, body.ID, body.Nomi); err != nil {
			errore(w, err)
			return
		}
		writeJSON(w, http.StatusOK, s.statoInventario())
	})
	mux.HandleFunc("POST /api/inventario/excel", func(w http.ResponseWriter, r *http.Request) {
		if !disponibile(w) {
			return
		}
		file, err := inventario.Excel(s.InventarioDir)
		if err != nil {
			errore(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"file": file})
	})
}
