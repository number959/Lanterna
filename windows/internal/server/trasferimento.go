package server

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"io/fs"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// Trasferimento dati (docs/superpowers/specs/2026-12-21-trasferimento-dati-design.md). Tutte le API vogliono il cookie che
// la pagina riceve aprendo l'indirizzo con la chiave (NuovaChiave):
//
//	GET    /api/trasferimento                 PC, amministratore, lavoro in corso o ultimo finito
//	GET    /api/trasferimento/unita           unità collegate, copie trovate, destinazione proposta
//	GET    /api/trasferimento/copia/albero    utenti, dischi e scelta iniziale; con ?percorso= le sottocartelle
//	POST   /api/trasferimento/copia/misure    file e spazio delle cartelle ({"percorsi": [...]}, al massimo 50)
//	POST   /api/trasferimento/copia/nome      nome pulito e cartella che avrà la copia ({"unita", "nome"})
//	GET    /api/trasferimento/impostazioni    PUT cambia quelle che riceve
//	POST   /api/trasferimento/copia           avvia una copia (copia.Richiesta; 409 se c'è già un lavoro)
//	POST   /api/trasferimento/copia/riprova   rifà la copia finita: si tentano solo i file rimasti fuori
//	POST   /api/trasferimento/lavoro/conferma risponde agli avvisi ({"continua": true})
//	DELETE /api/trasferimento/lavoro          interrompe il lavoro
//	POST   /api/trasferimento/apri            apre una copia trovata dal server o il suo rapporto ({"cosa", "percorso"})
//	POST   /api/trasferimento/amministratore  riapre Polaris come amministratore e chiude questo

// TrasferimentoDip sono le funzioni del PC che servono al trasferimento.
type TrasferimentoDip struct {
	Ambiente     func() copia.Ambiente
	Unita        func() []sistema.Unita
	Utenti       func() []copia.Utente
	Figli        func(dir string) (copia.Elenco, error)
	Conta        func(ctx context.Context, dir string) copia.Conteggio
	CartellaDati string // impostazioni
	Apri         func(percorso string, seleziona bool) error
	Riavvia      func() error // riapre Polaris come amministratore; nil = non si può
	Esci         func()       // chiude Polaris dopo un riavvio riuscito
}

// trasfJob è il lavoro in corso o l'ultimo finito. Il suo mutex non si prende mai insieme a s.mu o invTec.mu.
type trasfJob struct {
	mu      sync.Mutex
	tipo    string
	lavoro  lavoroTrasf // nil = nessun lavoro da quando Polaris è aperto
	stato   func() any
	riavvio bool   // Windows sta chiedendo se riaprire Polaris come amministratore
	chiave  string // per il prossimo indirizzo della pagina; "" = già usata
	cookie  string // di chi ha usato una chiave; "" = ancora nessuno
}

type lavoroTrasf interface {
	Conferma(continua bool) bool
	Ferma() bool
	Fatto() <-chan struct{}
}

type statoLavoro struct {
	Tipo    string `json:"tipo"`
	InCorso bool   `json:"inCorso"`
	Stato   any    `json:"stato"`
}

var (
	errCopiaInCorso = errors.New("C'è già una copia in corso.")
	errNoRiprova    = errors.New("Non c'è una copia terminata da riprendere.")
	errRiavvio      = errors.New("Polaris si sta riaprendo come amministratore.")
)

// inCorso si chiama con il mutex preso.
func (j *trasfJob) inCorso() bool {
	if j.lavoro == nil {
		return false
	}
	select {
	case <-j.lavoro.Fatto():
		return false
	default:
		return true
	}
}

// avviaCopia fa partire una copia se non c'è un altro lavoro in corso. nuova riceve l'ultimo lavoro e dà nil se la
// copia non può partire.
func (j *trasfJob) avviaCopia(nuova func(ultimo lavoroTrasf) *copia.Lavoro) error {
	j.mu.Lock()
	defer j.mu.Unlock()
	if j.inCorso() {
		return errCopiaInCorso
	}
	if j.riavvio {
		return errRiavvio
	}
	l := nuova(j.lavoro)
	if l == nil {
		return errNoRiprova
	}
	j.tipo, j.lavoro, j.stato = "copia", l, func() any { return l.Stato() }
	return nil
}

func (j *trasfJob) corrente() lavoroTrasf {
	j.mu.Lock()
	defer j.mu.Unlock()
	return j.lavoro
}

// LavoroInCorso dà il tipo del lavoro in corso, "" se non ce n'è.
func (s *Server) LavoroInCorso() string {
	j := &s.trasf
	j.mu.Lock()
	defer j.mu.Unlock()
	if !j.inCorso() {
		return ""
	}
	return j.tipo
}

// ChiudiTrasferimento interrompe il lavoro in corso e aspetta che finisca, al massimo attesa.
func (s *Server) ChiudiTrasferimento(attesa time.Duration) {
	l := s.trasf.corrente()
	if l == nil {
		return
	}
	l.Ferma()
	select {
	case <-l.Fatto():
	case <-time.After(attesa):
	}
}

// nomeCookie ha la porta: i cookie di 127.0.0.1 valgono per tutte le porte e le finestre di Polaris li hanno in comune,
// quindi un secondo Polaris aperto toglierebbe la chiave al primo.
func nomeCookie(r *http.Request) string {
	_, porta, _ := net.SplitHostPort(r.Host)
	return "polaris-chiave-" + porta
}

// segreto dà 32 byte casuali in esadecimale.
func segreto() string {
	b := make([]byte, 32)
	rand.Read(b) // non fallisce mai (Go 1.24)
	return hex.EncodeToString(b)
}

func uguali(a, b string) bool {
	return b != "" && subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}

// NuovaChiave dà la chiave da mettere nell'indirizzo della pagina («?k=…»). Vale una volta sola e il cookie è un altro
// segreto: il browser scrive gli indirizzi su disco, e da lì un programma senza privilegi userebbe la chiave per far
// copiare a un Polaris amministratore i file degli altri utenti.
func (s *Server) NuovaChiave() string {
	j := &s.trasf
	j.mu.Lock()
	defer j.mu.Unlock()
	j.chiave = segreto()
	return j.chiave
}

// scambia dà il cookie a chi ha la chiave dell'indirizzo, che da lì non vale più; "" agli altri.
func (j *trasfJob) scambia(k string) string {
	j.mu.Lock()
	defer j.mu.Unlock()
	if !uguali(k, j.chiave) {
		return ""
	}
	j.chiave = ""
	if j.cookie == "" {
		j.cookie = segreto()
	}
	return j.cookie
}

// dentro dice se la richiesta ha il cookie della pagina.
func (j *trasfJob) dentro(r *http.Request) bool {
	c, err := r.Cookie(nomeCookie(r))
	if err != nil {
		return false
	}
	j.mu.Lock()
	defer j.mu.Unlock()
	return uguali(c.Value, j.cookie)
}

// scambiaChiave toglie la chiave dall'indirizzo della pagina e, se è giusta, dà il cookie.
func (s *Server) scambiaChiave(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	if c := s.trasf.scambia(q.Get("k")); c != "" {
		http.SetCookie(w, &http.Cookie{Name: nomeCookie(r), Value: c, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode})
	}
	q.Del("k")
	http.Redirect(w, r, (&url.URL{Path: "/", RawQuery: q.Encode()}).String(), http.StatusSeeOther)
}

// propostaUnita sceglie la destinazione da proporre (§15.6 di motore.md): l'unità da cui è partito Polaris, altrimenti
// la prima rimovibile, poi disco, poi rete. Il disco di Windows non si propone mai.
func propostaUnita(unita []sistema.Unita) string {
	for _, va := range []func(sistema.Unita) bool{
		func(u sistema.Unita) bool { return u.DiPartenza },
		func(u sistema.Unita) bool { return u.Tipo == "rimovibile" },
		func(u sistema.Unita) bool { return u.Tipo == "fisso" },
		func(u sistema.Unita) bool { return u.Tipo == "rete" },
	} {
		for _, u := range unita {
			if !u.Sistema && u.Errore == "" && va(u) {
				return u.Radice
			}
		}
	}
	return ""
}

// copieTrovate cerca le copie nella radice delle unità che rispondono.
func copieTrovate(unita []sistema.Unita) []formato.Copia {
	var radici []string
	for _, u := range unita {
		if u.Errore == "" {
			radici = append(radici, u.Radice)
		}
	}
	return formato.CercaCopie(radici)
}

// testoErrore toglie da un errore il percorso, che la pagina ha già.
func testoErrore(err error) string {
	if pe := (*fs.PathError)(nil); errors.As(err, &pe) {
		err = pe.Err
	}
	return err.Error()
}

// lista fa diventare [] le liste vuote, che altrimenti nel JSON sarebbero null.
func lista[T any](v []T) []T { return append([]T{}, v...) }

func (s *Server) trasferimentoRoutes(mux *http.ServeMux) {
	j := &s.trasf
	errore := func(w http.ResponseWriter, codice int, testo string) {
		writeJSON(w, codice, map[string]string{"error": testo})
	}
	// rotta registra h dietro la chiave della pagina.
	rotta := func(pattern string, h func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip)) {
		mux.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) {
			d := s.Trasferimento
			if d == nil {
				errore(w, http.StatusNotImplemented, "trasferimento dati non disponibile")
				return
			}
			if !j.dentro(r) {
				testo := "La pagina non ha la chiave di Polaris: chiudi Polaris e riaprilo."
				if d.Riavvia == nil { // «serve»
					testo = "La pagina non ha la chiave di Polaris. Apri l'indirizzo completo scritto da «polaris-cli serve»: " +
						"vale una volta sola, poi va riavviato."
				}
				errore(w, http.StatusForbidden, testo)
				return
			}
			h(w, r, d)
		})
	}
	leggi := func(w http.ResponseWriter, r *http.Request, v any) bool {
		codice, err := readJSON(w, r, v)
		if err != nil {
			errore(w, codice, err.Error())
		}
		return err == nil
	}

	rotta("GET /api/trasferimento", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		amb := d.Ambiente()
		var lavoro *statoLavoro
		j.mu.Lock()
		if j.lavoro != nil {
			lavoro = &statoLavoro{Tipo: j.tipo, InCorso: j.inCorso(), Stato: j.stato()}
		}
		j.mu.Unlock()
		writeJSON(w, http.StatusOK, map[string]any{"amministratore": amb.Amministratore, "pc": amb.PC, "riavvio": d.Riavvia != nil,
			"lavoro": lavoro})
	})

	rotta("GET /api/trasferimento/unita", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		unita := d.Unita()
		writeJSON(w, http.StatusOK, struct {
			Unita    []sistema.Unita `json:"unita"`
			Copie    []formato.Copia `json:"copie"`
			Proposta string          `json:"proposta"`
		}{lista(unita), lista(copieTrovate(unita)), propostaUnita(unita)})
	})

	rotta("GET /api/trasferimento/copia/albero", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		if percorso := r.URL.Query().Get("percorso"); percorso != "" {
			e, err := d.Figli(percorso)
			if err != nil {
				testo := "Windows non la lascia aprire: " + strings.TrimSuffix(testoErrore(err), ".") + "."
				if copia.Classifica(err, copia.LatoPC, 0, false) == "accesso" && !d.Ambiente().Amministratore {
					testo += " Per copiarla riavvia Polaris come amministratore (pulsante in alto)."
				}
				errore(w, http.StatusUnprocessableEntity, testo)
				return
			}
			writeJSON(w, http.StatusOK, e)
			return
		}
		utenti := d.Utenti()
		writeJSON(w, http.StatusOK, map[string]any{"utenti": lista(utenti), "dischi": lista(copia.Dischi(d.Unita())),
			"selezione": copia.SelezioneIniziale(utenti)})
	})

	rotta("POST /api/trasferimento/copia/misure", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		var body struct {
			Percorsi []string `json:"percorsi"`
		}
		if !leggi(w, r, &body) {
			return
		}
		if len(body.Percorsi) > 50 {
			errore(w, http.StatusBadRequest, "richiesta non valida: al massimo 50 cartelle per volta")
			return
		}
		misure := []copia.Conteggio{}
		for _, p := range body.Percorsi {
			misure = append(misure, d.Conta(r.Context(), p))
		}
		writeJSON(w, http.StatusOK, map[string]any{"misure": misure})
	})

	rotta("POST /api/trasferimento/copia/nome", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		var body struct {
			Unita string `json:"unita"`
			Nome  string `json:"nome"`
		}
		if !leggi(w, r, &body) {
			return
		}
		amb := d.Ambiente()
		nome := formato.PulisciNome(body.Nome, amb.PC)
		percorso, err := formato.NomeLibero(body.Unita, nome, amb.Ora(), func(p string) bool {
			_, err := os.Lstat(p)
			return !errors.Is(err, fs.ErrNotExist)
		})
		if err != nil {
			errore(w, http.StatusUnprocessableEntity, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"nome": nome, "percorso": percorso})
	})

	rotta("GET /api/trasferimento/impostazioni", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		writeJSON(w, http.StatusOK, copia.LeggiImpostazioni(d.CartellaDati))
	})
	rotta("PUT /api/trasferimento/impostazioni", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		i := copia.LeggiImpostazioni(d.CartellaDati) // resta quello che la pagina non manda
		if !leggi(w, r, &i) {
			return
		}
		if err := copia.SalvaImpostazioni(d.CartellaDati, i); err != nil {
			errore(w, http.StatusInternalServerError, "Non sono riuscito a salvare le impostazioni: "+testoErrore(err))
			return
		}
		writeJSON(w, http.StatusOK, copia.LeggiImpostazioni(d.CartellaDati))
	})

	avvia := func(w http.ResponseWriter, nuova func(ultimo lavoroTrasf) *copia.Lavoro) {
		if err := j.avviaCopia(nuova); err != nil {
			errore(w, http.StatusConflict, err.Error())
			return
		}
		writeJSON(w, http.StatusAccepted, map[string]bool{"started": true})
	}
	rotta("POST /api/trasferimento/copia", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		var body copia.Richiesta
		if !leggi(w, r, &body) {
			return
		}
		avvia(w, func(lavoroTrasf) *copia.Lavoro { return copia.Avvia(body, d.Ambiente()) })
	})
	rotta("POST /api/trasferimento/copia/riprova", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		avvia(w, func(ultimo lavoroTrasf) *copia.Lavoro {
			if l, ok := ultimo.(*copia.Lavoro); ok {
				return l.Riprova()
			}
			return nil
		})
	})

	rotta("POST /api/trasferimento/lavoro/conferma", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		var body struct {
			Continua bool `json:"continua"`
		}
		if !leggi(w, r, &body) {
			return
		}
		if l := j.corrente(); l == nil || !l.Conferma(body.Continua) {
			errore(w, http.StatusConflict, "Non c'è nulla da confermare.")
			return
		}
		writeJSON(w, http.StatusOK, struct{}{})
	})
	rotta("DELETE /api/trasferimento/lavoro", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		l := j.corrente()
		writeJSON(w, http.StatusOK, map[string]bool{"stopping": l != nil && l.Ferma()})
	})

	rotta("POST /api/trasferimento/apri", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		var body struct {
			Cosa     string `json:"cosa"`
			Percorso string `json:"percorso"`
		}
		if !leggi(w, r, &body) {
			return
		}
		if body.Cosa != "copia" && body.Cosa != "rapporto" {
			errore(w, http.StatusBadRequest, "richiesta non valida")
			return
		}
		// Si apre solo una copia che il server trova da sé: il percorso della richiesta serve a sceglierla.
		apri := ""
		for _, c := range copieTrovate(d.Unita()) {
			if strings.EqualFold(c.Percorso, body.Percorso) {
				apri = c.Percorso
			}
		}
		if apri == "" {
			errore(w, http.StatusForbidden, "copia non valida")
			return
		}
		if body.Cosa == "rapporto" {
			dir := apri
			apri = filepath.Join(dir, formato.NomeRapportoHTML)
			if _, err := os.Stat(apri); err != nil {
				apri = filepath.Join(dir, formato.NomeRapporto) // le copie di SalvaDati.iso hanno solo questo
			}
			if _, err := os.Stat(apri); err != nil {
				errore(w, http.StatusNotFound, "Non lo trovo più: "+apri)
				return
			}
		}
		if err := d.Apri(apri, false); err != nil {
			errore(w, http.StatusInternalServerError, "Windows non è riuscito ad aprirlo: "+testoErrore(err))
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})

	rotta("POST /api/trasferimento/amministratore", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		if d.Riavvia == nil {
			errore(w, http.StatusNotImplemented, "Da qui Polaris non si può riaprire come amministratore.")
			return
		}
		j.mu.Lock()
		inCorso, gia := j.inCorso(), j.riavvio
		j.riavvio = gia || !inCorso
		j.mu.Unlock()
		if inCorso {
			errore(w, http.StatusConflict, "Aspetta la fine della copia.")
			return
		}
		if gia {
			errore(w, http.StatusConflict, errRiavvio.Error())
			return
		}
		err := d.Riavvia()
		if err != nil {
			j.mu.Lock()
			j.riavvio = false
			j.mu.Unlock()
		}
		switch {
		case errors.Is(err, sistema.ErrRifiutato):
			writeJSON(w, http.StatusOK, map[string]bool{"riavvio": false})
		case err != nil:
			errore(w, http.StatusInternalServerError, "Windows non è riuscito ad aprirlo: "+testoErrore(err))
		default:
			writeJSON(w, http.StatusOK, map[string]bool{"riavvio": true})
			time.AfterFunc(500*time.Millisecond, d.Esci) // prima arriva la risposta alla pagina
		}
	})
}
