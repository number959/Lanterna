package server

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"slices"
	"sync"
	"time"

	"lanterna/internal/asset"
	"lanterna/internal/inventario"
)

// Inventario tecnico: il tecnico sceglie la struttura, Polaris legge i dati
// del PC dopo l'analisi e salva solo con il suo OK, poi ricostruisce l'Excel
// in sottofondo. I file stanno nella cartella Inventario accanto a
// Polaris.exe, cioè sulla penna (vedi il pacchetto inventario).
//
//	GET  /api/inventario                 stato (statoInventario)
//	POST /api/inventario/struttura       {"id"}, {"nuova": "Clinica Rossi"} o {"nessuna": true}
//	GET  /api/inventario/controllo       questo PC confrontato con quelli salvati
//	POST /api/inventario/lettura         rilegge i dati del PC («Riprova»), 202
//	POST /api/inventario/salva           l'OK del dialogo: salva questo PC, poi l'Excel
//	PUT  /api/inventario/nomi            nomi dalla tabella: {"modifiche": [{"id", "nome", …}]}
//	PUT  /api/inventario/sospesi         {"sospesi": true} se nella pagina ci sono nomi non salvati, 204
//	POST /api/inventario/excel           ricostruisce l'Excel, 202
//	POST /api/inventario/rete/anteprima  riepilogo della scansione di rete appena fatta
//	POST /api/inventario/rete/salva      l'OK della scansione di rete
//	GET  /api/inventario/rete            mappa della rete della struttura
//
// Seriali e nome utente restano nella memoria del server e nei file
// dell'inventario: mai nello Scan.

// assetTimeout è il tempo massimo per leggere i dati del PC.
const assetTimeout = 3 * time.Minute

// Stati della lettura dei dati del PC e dell'Excel (valori JSON).
const (
	letturaFerma   = "ferma"
	letturaInCorso = "in corso"
	letturaPronta  = "pronta"
	letturaErrore  = "errore"

	excelNessuno    = "nessuno"
	excelPresente   = "presente"
	excelInCorso    = "in corso"
	excelAggiornato = "aggiornato"
	excelAperto     = "aperto"
	excelErrore     = "errore"
)

var (
	errAnalisiDiversa = errors.New("nel frattempo è finita un'altra analisi: controlla di nuovo prima di salvare")
	errNonLetti       = errors.New("i dati del PC non sono ancora letti: aspetta la fine della lettura")
	errSparita        = errors.New("La scansione non c'è più: rifalla")
)

// inventarioJob è lo stato dell'inventario tecnico in memoria, protetto da
// mu. Ordine dei blocchi: s.mu, poi mu. Il pacchetto inventario, il motore e
// s.Asset non si chiamano mai con s.mu preso.
type inventarioJob struct {
	mu sync.Mutex

	scelto bool                  // è arrivato un POST struttura dall'avvio
	scelta *inventario.Struttura // nil: nessuna struttura

	analisi  string // agent.startedAt dell'ultima analisi finita
	nAnalisi int    // analisi finite: una lettura vecchia si riconosce e si scarta

	lettura    string
	errLettura string
	asset      *asset.Asset // i dati del PC, con la lettura pronta
	letta      int          // nAnalisi dell'ultima lettura avviata
	finLettura chan struct{}

	salvati map[string]inventario.Salvato // il PC salvato con questa analisi, per struttura (id)

	excel    statoExcel // della struttura scelta
	excelVa  bool
	excelPoi []inventario.Struttura // Excel chiesti durante la costruzione, in fila, uno per struttura
	finExcel chan struct{}

	copia     *copiaRete // la scansione vista nell'anteprima, fino all'OK
	esitoRete *inventario.EsitoRete
	firmaRete string // Firma della struttura scelta quando si è calcolato esitoRete

	// Nella pagina ci sono nomi non salvati: solo sì o no, mai quali.
	// shortcut: uno per tutte le schede del browser, vale l'ultima che parla, e chi ha dei nomi lo ripete ogni 2 secondi; uno per scheda
	// se una messa a dormire dal browser, che non ripete più, farà perdere dei nomi.
	sospesi bool
}

// copiaRete è la copia di s.invLast presa per l'anteprima.
type copiaRete struct {
	sottorete, inizio string
	inventory         json.RawMessage
}

type statoCorrente struct {
	Analisi  string   `json:"analisi"`
	Lettura  string   `json:"lettura"`
	Errore   string   `json:"errore"`
	NonLetti []string `json:"nonLetti"`
	ID       string   `json:"id"` // id, nome e salvato: il PC salvato con questa analisi
	Nome     string   `json:"nome"`
	Salvato  string   `json:"salvato"`
}

type statoExcel struct {
	Stato  string `json:"stato"`
	File   string `json:"file"`
	Quando string `json:"quando"`
	Errore string `json:"errore"`
}

type statoRete struct {
	Scansioni      int                         `json:"scansioni"`
	Ultima         *inventario.UltimaScansione `json:"ultima"`
	Firma          string                      `json:"firma"`
	FirmaScansioni string                      `json:"firmaScansioni"`
}

// statoInventario è la risposta di GET /api/inventario.
type statoInventario struct {
	Radice      string                 `json:"radice"`
	Esiste      bool                   `json:"esiste"`
	DaScegliere bool                   `json:"daScegliere"`
	Strutture   []inventario.Struttura `json:"strutture"`
	Scelta      *inventario.Struttura  `json:"scelta"`
	PC          []inventario.Riga      `json:"pc"`
	Errore      string                 `json:"errore"`
	Corrente    statoCorrente          `json:"corrente"`
	Excel       statoExcel             `json:"excel"`
	Rete        statoRete              `json:"rete"`
	Avviso      string                 `json:"avviso,omitempty"` // solo PUT nomi e POST rete/salva: cosa non è riuscito dopo la scrittura, che resta valida
}

// controlloInventario è la risposta di GET /api/inventario/controllo.
type controlloInventario struct {
	Analisi        string           `json:"analisi"`
	Lettura        string           `json:"lettura"`
	Errore         string           `json:"errore"`
	NonLetti       []string         `json:"nonLetti"`
	Esito          string           `json:"esito"`
	Altro          *inventario.Riga `json:"altro"`
	Nomi           inventario.Nomi  `json:"nomi"`
	UtenteRilevato string           `json:"utenteRilevato"`
	NomeComputer   string           `json:"nomeComputer"`
}

// analisiFinita registra l'analisi appena finita e, con una struttura
// scelta, avvia la lettura dei dati del PC. Si chiama con s.mu preso: prende
// solo invTec.mu e avvia una goroutine.
func (s *Server) analisiFinita(analisi string) {
	j := &s.invTec
	j.mu.Lock()
	defer j.mu.Unlock()
	j.nAnalisi++
	j.analisi = analisi
	j.lettura, j.errLettura, j.asset = letturaFerma, "", nil
	j.salvati = map[string]inventario.Salvato{}
	s.avviaLettura(false)
}

// avviaLettura legge i dati del PC in sottofondo, se c'è una struttura scelta
// e un'analisi finita e se per questa analisi non sono già letti (con
// riprova li rilegge). Si chiama con invTec.mu preso.
func (s *Server) avviaLettura(riprova bool) {
	j := &s.invTec
	if s.InventarioDir == "" || s.Asset == nil || j.scelta == nil || j.nAnalisi == 0 || j.lettura == letturaInCorso {
		return
	}
	if !riprova && j.letta == j.nAnalisi {
		return
	}
	j.letta = j.nAnalisi
	j.lettura, j.errLettura, j.asset = letturaInCorso, "", nil
	j.finLettura = make(chan struct{})
	go func(n int, fine chan struct{}) {
		defer close(fine)
		a, err := s.leggiAsset()
		j.mu.Lock()
		defer j.mu.Unlock()
		if n != j.nAnalisi {
			return // nel frattempo è finita un'altra analisi, con la sua lettura
		}
		if err != nil {
			j.lettura, j.errLettura = letturaErrore, err.Error()
			return
		}
		j.lettura, j.asset = letturaPronta, a
	}(j.nAnalisi, j.finLettura)
}

// leggiAsset legge i dati del PC con il tempo massimo. Non tiene blocchi.
func (s *Server) leggiAsset() (a *asset.Asset, err error) {
	defer func() {
		if r := recover(); r != nil {
			a, err = nil, errors.New("errore interno durante la lettura dei dati del PC")
		}
	}()
	ctx, cancel := context.WithTimeout(context.Background(), assetTimeout)
	defer cancel()
	a, err = s.Asset(ctx)
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		return nil, errors.New("lettura dei dati del PC interrotta: tempo massimo superato")
	case err != nil:
		return nil, fmt.Errorf("dati del PC non letti: %w", err)
	case a == nil:
		return nil, errors.New("dati del PC non letti")
	}
	return a, nil
}

// avviaExcel ricostruisce in sottofondo l'Excel di st, la struttura appena
// scritta o chiesta, anche se nel frattempo il tecnico ne ha scelta un'altra;
// lo stato si aggiorna solo se st è la scelta. Uno alla volta: le richieste
// che arrivano durante la costruzione aspettano in fila, una per struttura.
func (s *Server) avviaExcel(st inventario.Struttura) {
	j := &s.invTec
	j.mu.Lock()
	defer j.mu.Unlock()
	if j.scelta != nil && j.scelta.ID == st.ID {
		j.excel = statoExcel{Stato: excelInCorso, File: inventario.FileExcel(st), Quando: j.excel.Quando}
	}
	if j.excelVa {
		if !j.excelInFila(st.ID) {
			j.excelPoi = append(j.excelPoi, st)
		}
		return
	}
	j.excelVa = true
	j.finExcel = make(chan struct{})
	go func(st inventario.Struttura, fine chan struct{}) {
		defer close(fine)
		for {
			file, err := s.costruisciExcel(st)
			j.mu.Lock()
			if !j.excelInFila(st.ID) && j.scelta != nil && j.scelta.ID == st.ID {
				switch {
				case errors.Is(err, inventario.ErrExcelAperto):
					j.excel = statoExcel{Stato: excelAperto, File: inventario.FileExcel(st), Quando: j.excel.Quando, Errore: err.Error()}
				case err != nil:
					j.excel = statoExcel{Stato: excelErrore, File: inventario.FileExcel(st), Quando: j.excel.Quando, Errore: err.Error()}
				default:
					j.excel = statoExcel{Stato: excelAggiornato, File: file, Quando: time.Now().Format(time.RFC3339)}
				}
			}
			if len(j.excelPoi) == 0 {
				j.excelVa = false
				j.mu.Unlock()
				return
			}
			st, j.excelPoi = j.excelPoi[0], j.excelPoi[1:]
			j.mu.Unlock()
		}
	}(st, j.finExcel)
}

// excelInFila dice se l'Excel della struttura id aspetta in fila. Va chiamata
// con mu preso.
func (j *inventarioJob) excelInFila(id string) bool {
	return slices.ContainsFunc(j.excelPoi, func(p inventario.Struttura) bool { return p.ID == id })
}

// costruisciExcel scrive l'Excel della struttura. Non tiene blocchi.
func (s *Server) costruisciExcel(st inventario.Struttura) (file string, err error) {
	defer func() {
		if r := recover(); r != nil {
			file, err = "", errors.New("errore interno durante la costruzione dell'Excel")
		}
	}()
	return inventario.Excel(st, s.motore(), s.Version)
}

// motore dà il motore di analisi, o nil se non si carica.
func (s *Server) motore() inventario.Motore {
	if s.Motore == nil {
		return nil
	}
	m, err := s.Motore()
	if err != nil {
		return nil
	}
	return m
}

// excelDi è lo stato dell'Excel di una struttura appena scelta: «presente»
// se il file c'è, altrimenti «nessuno».
func excelDi(st *inventario.Struttura) statoExcel {
	if st == nil {
		return statoExcel{Stato: excelNessuno}
	}
	file := inventario.FileExcel(*st)
	fi, err := os.Stat(file)
	if err != nil {
		return statoExcel{Stato: excelNessuno}
	}
	return statoExcel{Stato: excelPresente, File: file, Quando: fi.ModTime().Format(time.RFC3339)}
}

// WaitInventario attende la fine della lettura dei dati del PC e dell'Excel
// in corso (per i test).
func (s *Server) WaitInventario() {
	s.invTec.mu.Lock()
	lettura, excel := s.invTec.finLettura, s.invTec.finExcel
	s.invTec.mu.Unlock()
	for _, ch := range []chan struct{}{lettura, excel} {
		if ch != nil {
			<-ch
		}
	}
}

// statoInventario legge elenco e struttura scelta (dalla cache del pacchetto
// inventario) e ci aggiunge lo stato in memoria.
func (s *Server) statoInventario() statoInventario {
	st := statoInventario{Radice: s.InventarioDir, Strutture: []inventario.Struttura{}, PC: []inventario.Riga{}}
	if fi, err := os.Stat(s.InventarioDir); err == nil && fi.IsDir() {
		st.Esiste = true
	}
	elenco, err := inventario.Strutture(s.InventarioDir)
	if err != nil {
		st.Errore = err.Error()
	}
	if elenco != nil {
		st.Strutture = elenco
	}
	j := &s.invTec
	j.mu.Lock()
	scelta := j.scelta
	var sv inventario.Salvato
	if scelta != nil {
		sv = j.salvati[scelta.ID]
	}
	st.DaScegliere = st.Esiste && !j.scelto
	st.Corrente = statoCorrente{Analisi: j.analisi, Lettura: cmp.Or(j.lettura, letturaFerma), Errore: j.errLettura,
		ID: sv.ID, Nome: sv.Nome, Salvato: sv.Salvato}
	a := j.asset
	st.Excel = j.excel
	j.mu.Unlock()
	st.Excel.Stato = cmp.Or(st.Excel.Stato, excelNessuno)
	st.Corrente.NonLetti = inventario.PartiNonLette(a)
	if scelta == nil {
		return st
	}
	x := *scelta
	for _, e := range elenco {
		if e.ID == x.ID {
			x = e // conteggi e date di adesso
		}
	}
	st.Scelta = &x
	l := inventario.Leggi(x.Cartella)
	st.PC, st.Errore = l.PC, cmp.Or(st.Errore, l.Errore)
	st.Rete = statoRete{Scansioni: l.Scansioni, Ultima: l.Ultima, Firma: l.Firma, FirmaScansioni: l.FirmaScansioni}
	for i := range st.PC {
		st.PC[i].Corrente = st.Corrente.ID != "" && st.PC[i].ID == st.Corrente.ID
	}
	return st
}

// sceltaCorrente dà la struttura scelta, o inventario.ErrNonAttivo.
func (s *Server) sceltaCorrente() (inventario.Struttura, error) {
	s.invTec.mu.Lock()
	defer s.invTec.mu.Unlock()
	if s.invTec.scelta == nil {
		return inventario.Struttura{}, inventario.ErrNonAttivo
	}
	return *s.invTec.scelta, nil
}

// NomiInSospeso dice se nella pagina ci sono nomi dell'inventario non ancora salvati: chiudendo Polaris si perdono.
func (s *Server) NomiInSospeso() bool {
	s.invTec.mu.Lock()
	defer s.invTec.mu.Unlock()
	return s.invTec.sospesi
}

// codiceInventario sceglie il codice HTTP per un errore dell'inventario.
func codiceInventario(err error) int {
	var tnv inventario.TestoNonValido
	switch {
	case errors.As(err, &tnv):
		return http.StatusBadRequest
	case errors.Is(err, inventario.ErrSconosciuto):
		return http.StatusNotFound
	case errors.Is(err, inventario.ErrNonAttivo), errors.Is(err, inventario.ErrCambiato),
		errors.Is(err, errAnalisiDiversa), errors.Is(err, errNonLetti):
		return http.StatusConflict
	case errors.Is(err, errSparita):
		return http.StatusGone
	}
	return http.StatusUnprocessableEntity // cartella non scrivibile, file rovinati, motore mancante
}

func (s *Server) inventarioRoutes(mux *http.ServeMux) {
	s.dopoAnalisi = s.analisiFinita
	j := &s.invTec
	// rotta registra h solo se l'inventario tecnico è disponibile; gli
	// errori diventano {"error": messaggio} con il codice giusto.
	rotta := func(pattern string, h func(w http.ResponseWriter, r *http.Request) error) {
		mux.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) {
			if s.InventarioDir == "" || s.Asset == nil {
				writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "inventario tecnico non disponibile"})
				return
			}
			if err := h(w, r); err != nil {
				writeJSON(w, codiceInventario(err), map[string]string{"error": err.Error()})
			}
		})
	}
	// leggi decodifica il corpo JSON; l'errore ha già il suo codice.
	leggi := func(w http.ResponseWriter, r *http.Request, v any) bool {
		if code, err := readJSON(w, r, v); err != nil {
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return false
		}
		return true
	}

	rotta("GET /api/inventario", func(w http.ResponseWriter, r *http.Request) error {
		writeJSON(w, http.StatusOK, s.statoInventario())
		return nil
	})

	rotta("POST /api/inventario/struttura", func(w http.ResponseWriter, r *http.Request) error {
		var body struct {
			ID      *string `json:"id"`
			Nuova   *string `json:"nuova"`
			Nessuna bool    `json:"nessuna"`
		}
		if !leggi(w, r, &body) {
			return nil
		}
		var scelta *inventario.Struttura
		switch {
		case body.Nessuna:
		case body.Nuova != nil:
			n, err := inventario.NuovaStruttura(s.InventarioDir, *body.Nuova)
			if err != nil {
				return err
			}
			scelta = &n
		case body.ID != nil:
			t, err := inventario.Trova(s.InventarioDir, *body.ID)
			if err != nil {
				return err
			}
			scelta = &t
		default:
			return inventario.TestoNonValido("scegli una struttura, creane una nuova o scegli «Nessuno, solo diagnosi»")
		}
		excel := excelDi(scelta)
		s.mu.Lock()
		j.mu.Lock()
		if j.scelta == nil || scelta == nil || j.scelta.ID != scelta.ID {
			// Un'altra struttura: Excel e scansione erano di quella di prima (il PC
			// salvato resta in salvati, con la sua struttura), e la pagina butta i
			// nomi non salvati.
			j.excel, j.copia, j.esitoRete, j.sospesi = excel, nil, nil, false
		}
		j.scelto, j.scelta = true, scelta
		if !s.running { // durante l'analisi la lettura la avvia la sua fine
			s.avviaLettura(false)
		}
		j.mu.Unlock()
		s.mu.Unlock()
		writeJSON(w, http.StatusOK, s.statoInventario())
		return nil
	})

	rotta("GET /api/inventario/controllo", func(w http.ResponseWriter, r *http.Request) error {
		j.mu.Lock()
		scelta := j.scelta
		c := controlloInventario{Analisi: j.analisi, Lettura: cmp.Or(j.lettura, letturaFerma), Errore: j.errLettura}
		a := j.asset
		j.mu.Unlock()
		if scelta == nil {
			return inventario.ErrNonAttivo
		}
		c.NonLetti = inventario.PartiNonLette(a)
		if a != nil {
			ctl, err := inventario.Controlla(scelta.Cartella, a)
			if err != nil {
				return err
			}
			c.Esito, c.Altro, c.Nomi = ctl.Esito, ctl.Altro, ctl.Nomi
			c.UtenteRilevato, c.NomeComputer = a.Utente, a.NomeComputer
			if c.NomeComputer == "" {
				c.NomeComputer, _ = os.Hostname()
			}
		}
		writeJSON(w, http.StatusOK, c)
		return nil
	})

	rotta("POST /api/inventario/lettura", func(w http.ResponseWriter, r *http.Request) error {
		s.mu.Lock()
		defer s.mu.Unlock()
		j.mu.Lock()
		defer j.mu.Unlock()
		if j.scelta == nil {
			return inventario.ErrNonAttivo
		}
		if !s.running { // durante l'analisi la lettura la avvia la sua fine
			s.avviaLettura(true)
		}
		writeJSON(w, http.StatusAccepted, map[string]bool{"started": true})
		return nil
	})

	rotta("POST /api/inventario/salva", func(w http.ResponseWriter, r *http.Request) error {
		var body struct {
			Analisi     string          `json:"analisi"`
			Esito       string          `json:"esito"`
			Altro       string          `json:"altro"`
			Sostituisci bool            `json:"sostituisci"`
			Nomi        inventario.Nomi `json:"nomi"`
		}
		if !leggi(w, r, &body) {
			return nil
		}
		// Analisi e Scan insieme, sotto s.mu: la fine dell'analisi li cambia
		// tutti e due con s.mu preso.
		s.mu.Lock()
		sc := s.last
		j.mu.Lock()
		scelta, a, n, analisi, lettura := j.scelta, j.asset, j.nAnalisi, j.analisi, j.lettura
		j.mu.Unlock()
		s.mu.Unlock()
		switch {
		case scelta == nil:
			return inventario.ErrNonAttivo
		case body.Analisi != analisi || sc == nil:
			return errAnalisiDiversa
		case lettura != letturaPronta || a == nil:
			return errNonLetti
		}
		res, err := inventario.Salva(scelta.Cartella, inventario.Salvataggio{Asset: a, Scan: sc, Versione: s.Version,
			Esito: body.Esito, Altro: body.Altro, Sostituisci: body.Sostituisci, Nomi: body.Nomi, Motore: s.motore()})
		if err != nil {
			return err
		}
		j.mu.Lock()
		if j.nAnalisi == n {
			j.salvati[scelta.ID] = res
		}
		j.mu.Unlock()
		s.avviaExcel(*scelta)
		writeJSON(w, http.StatusOK, res)
		return nil
	})

	rotta("PUT /api/inventario/nomi", func(w http.ResponseWriter, r *http.Request) error {
		var body struct {
			Modifiche []struct {
				ID string `json:"id"`
				inventario.Nomi
			} `json:"modifiche"`
		}
		if !leggi(w, r, &body) {
			return nil
		}
		scelta, err := s.sceltaCorrente()
		if err != nil {
			return err
		}
		modifiche := make(map[string]inventario.Nomi, len(body.Modifiche))
		for _, m := range body.Modifiche {
			modifiche[m.ID] = m.Nomi
		}
		var avviso inventario.Avviso // nomi scritti, inventario.json no
		if err := inventario.ImpostaNomi(scelta.Cartella, modifiche); err != nil && !errors.As(err, &avviso) {
			return err
		}
		if len(modifiche) > 0 {
			s.avviaExcel(scelta)
		}
		st := s.statoInventario()
		st.Avviso = string(avviso)
		writeJSON(w, http.StatusOK, st)
		return nil
	})

	rotta("PUT /api/inventario/sospesi", func(w http.ResponseWriter, r *http.Request) error {
		var body struct {
			Sospesi bool `json:"sospesi"`
		}
		if !leggi(w, r, &body) {
			return nil
		}
		j.mu.Lock()
		j.sospesi = body.Sospesi
		j.mu.Unlock()
		w.WriteHeader(http.StatusNoContent)
		return nil
	})

	rotta("POST /api/inventario/excel", func(w http.ResponseWriter, r *http.Request) error {
		scelta, err := s.sceltaCorrente()
		if err != nil {
			return err
		}
		s.avviaExcel(scelta)
		writeJSON(w, http.StatusAccepted, map[string]bool{"started": true})
		return nil
	})

	type scansione struct {
		Sottorete string `json:"sottorete"`
		Inizio    string `json:"inizio"`
	}

	rotta("POST /api/inventario/rete/anteprima", func(w http.ResponseWriter, r *http.Request) error {
		var body scansione
		if !leggi(w, r, &body) {
			return nil
		}
		scelta, err := s.sceltaCorrente()
		if err != nil {
			return err
		}
		// Vale solo il risultato che la pagina ha aspettato: un'altra
		// scansione, anche dalla pagina Infrastruttura, lo sostituisce.
		s.invMu.Lock()
		inv := s.invLast
		var copia []byte
		if inv != nil && inv.Subnet == body.Sottorete && inv.StartedAt == body.Inizio {
			copia, err = json.Marshal(inv)
		}
		s.invMu.Unlock()
		if err != nil {
			return err
		}
		if copia == nil {
			return errSparita
		}
		host, _ := os.Hostname()
		es, err := inventario.Rete(scelta.Cartella, s.motore(),
			&inventario.Scansione{Salvato: time.Now().Format(time.RFC3339), NomeComputer: host, Inventory: copia})
		if err != nil {
			return err
		}
		j.mu.Lock()
		if j.scelta != nil && j.scelta.ID == scelta.ID {
			j.copia = &copiaRete{sottorete: body.Sottorete, inizio: body.Inizio, inventory: copia}
		}
		j.mu.Unlock()
		writeJSON(w, http.StatusOK, cmp.Or(es.Anteprima, &inventario.Anteprima{}))
		return nil
	})

	rotta("POST /api/inventario/rete/salva", func(w http.ResponseWriter, r *http.Request) error {
		var body scansione
		if !leggi(w, r, &body) {
			return nil
		}
		// La copia si prende e si toglie insieme: due OK non salvano due volte.
		j.mu.Lock()
		scelta, c := j.scelta, j.copia
		if scelta != nil && c != nil && c.sottorete == body.Sottorete && c.inizio == body.Inizio {
			j.copia = nil
		} else {
			c = nil
		}
		j.mu.Unlock()
		if scelta == nil {
			return inventario.ErrNonAttivo
		}
		if c == nil {
			return errSparita
		}
		host, _ := os.Hostname()
		sc := inventario.Scansione{Salvato: time.Now().Format(time.RFC3339), NomeComputer: host, Inventory: c.inventory}
		var avviso inventario.Avviso // scansione scritta, inventario.json no: non si riprova
		if _, err := inventario.SalvaRete(scelta.Cartella, sc, s.Version); err != nil && !errors.As(err, &avviso) {
			j.mu.Lock()
			if j.copia == nil && j.scelta != nil && j.scelta.ID == scelta.ID {
				j.copia = c // niente scritto: si può riprovare
			}
			j.mu.Unlock()
			return err
		}
		s.avviaExcel(*scelta)
		st := s.statoInventario()
		st.Avviso = string(avviso)
		writeJSON(w, http.StatusOK, st)
		return nil
	})

	rotta("GET /api/inventario/rete", func(w http.ResponseWriter, r *http.Request) error {
		scelta, err := s.sceltaCorrente()
		if err != nil {
			return err
		}
		l := inventario.Leggi(scelta.Cartella)
		firma := l.Firma
		j.mu.Lock()
		es := j.esitoRete
		if j.firmaRete != firma {
			es = nil
		}
		j.mu.Unlock()
		if es == nil {
			if es, err = inventario.Rete(scelta.Cartella, s.motore(), nil); err != nil {
				return err
			}
			j.mu.Lock()
			if j.scelta != nil && j.scelta.ID == scelta.ID {
				j.esitoRete, j.firmaRete = es, firma
			}
			j.mu.Unlock()
		}
		writeJSON(w, http.StatusOK, map[string]any{"scan": es.Scan, "opzioni": es.Opzioni, "postazioni": es.Postazioni,
			"dispositivi": len(es.Dispositivi), "reti": es.Reti, "firma": firma, "firmaScansioni": l.FirmaScansioni})
		return nil
	})
}
