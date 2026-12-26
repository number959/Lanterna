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
	"lanterna/internal/trasferimento/mega"
	"lanterna/internal/trasferimento/ritorno"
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
//	GET    /api/trasferimento/ritorno         copie da rimettere e utente che le riceve
//	POST   /api/trasferimento/ritorno/leggi   profili e cartelle di una copia, con le scelte da proporre ({"copia"})
//	POST   /api/trasferimento/ritorno/anteprima  dove andrebbe ogni file (ritorno.RichiestaRitorno); non scrive niente
//	POST   /api/trasferimento/ritorno         avvia il ritorno (ritorno.RichiestaRitorno; 409 se c'è già un lavoro)
//	GET    /api/trasferimento/mega            account MEGA collegato, attesa prima di riprovare e copie da caricare
//	POST   /api/trasferimento/mega/accesso    entra in un account ({"email", "password", "codice"}) e risponde quando è dentro;
//	                                          401 {"error", "codice": MEGA vuole il codice, "attesa": secondi}
//	POST   /api/trasferimento/mega/esci       esce dall'account
//	POST   /api/trasferimento/mega            carica una copia trovata dal server ({"copia"}; 409 se c'è già un lavoro)
//	POST   /api/trasferimento/lavoro/conferma risponde agli avvisi ({"continua": true})
//	DELETE /api/trasferimento/lavoro          interrompe il lavoro
//	POST   /api/trasferimento/apri            apre una copia trovata dal server o uno dei suoi rapporti ({"cosa", "percorso"}),
//	                                          oppure Dati dal PC vecchio o il rapporto dell'ultimo ritorno ({"cosa"})
//	POST   /api/trasferimento/amministratore  riapre Polaris come amministratore e chiude questo
//	POST   /api/trasferimento/riapri          riapre Polaris con l'utente di Windows e chiude questo

// TrasferimentoDip sono le funzioni del PC che servono al trasferimento.
type TrasferimentoDip struct {
	Ambiente     func() copia.Ambiente
	Unita        func() []sistema.Unita
	Utenti       func() []copia.Utente
	Figli        func(dir string) (copia.Elenco, error)
	Conta        func(ctx context.Context, dir string) copia.Conteggio
	Ritorno      func() ritorno.AmbienteR
	MEGA         func(ctx context.Context, a mega.Accesso, provaDiCalcolo func()) (mega.Cloud, error)
	TempiMEGA    mega.Tempi
	CartellaDati string // impostazioni
	Apri         func(percorso string, seleziona bool) error
	Riavvia      func() error // riapre Polaris come amministratore; nil = non si può
	Riapri       func() error // riapre Polaris con l'utente di Windows; nil = non si può
	Esci         func()       // chiude Polaris dopo che se n'è aperto un altro
}

// trasfJob è il lavoro in corso o l'ultimo finito. Il suo mutex non si prende mai insieme a s.mu o invTec.mu.
type trasfJob struct {
	mu      sync.Mutex
	lavoro  lavoroTrasf // nil = nessun lavoro da quando Polaris è aperto
	riavvio bool        // si sta aprendo un altro Polaris al posto di questo
	mega    sessioneMEGA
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
	errNoRiprova = errors.New("Non c'è una copia terminata da riprendere.")
	errRiavvio   = errors.New("Polaris si sta riaprendo.")

	// occupato dice, per tipo di lavoro, perché non se ne può avviare un altro e perché non si può riaprire Polaris.
	occupato = map[string][2]error{
		"copia":   {errors.New("C'è già una copia in corso."), errors.New("Aspetta la fine della copia.")},
		"ritorno": {errors.New("C'è già un ritorno in corso."), errors.New("Aspetta la fine del ritorno.")},
		"mega":    {errors.New("C'è già un caricamento su MEGA in corso."), errors.New("Aspetta la fine del caricamento su MEGA.")},
	}
)

// descrivi dà il tipo di un lavoro e il suo stato per la pagina.
func descrivi(l lavoroTrasf) (tipo string, stato any) {
	switch l := l.(type) {
	case *copia.Lavoro:
		return "copia", l.Stato()
	case *ritorno.LavoroRitorno:
		return "ritorno", l.Stato()
	case *mega.LavoroMEGA:
		return "mega", l.Stato()
	}
	return "", nil
}

// inCorso dà il tipo del lavoro in corso, "" se non ce n'è. Si chiama con il mutex preso.
func (j *trasfJob) inCorso() string {
	if j.lavoro == nil {
		return ""
	}
	select {
	case <-j.lavoro.Fatto():
		return ""
	default:
		tipo, _ := descrivi(j.lavoro)
		return tipo
	}
}

// avvia fa partire un lavoro se non ce n'è un altro in corso. nuovo riceve l'ultimo e ha il mutex preso.
func (j *trasfJob) avvia(nuovo func(ultimo lavoroTrasf) (lavoroTrasf, error)) error {
	j.mu.Lock()
	defer j.mu.Unlock()
	if tipo := j.inCorso(); tipo != "" {
		return occupato[tipo][0]
	}
	if j.riavvio {
		return errRiavvio
	}
	l, err := nuovo(j.lavoro)
	if err == nil {
		j.lavoro = l
	}
	return err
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
	return j.inCorso()
}

// ChiudiTrasferimento interrompe il lavoro in corso, o il controllo virus, e aspetta che finisca, al massimo attesa. Poi
// esce da MEGA.
func (s *Server) ChiudiTrasferimento(attesa time.Duration) {
	s.fermaControllo(attesa)
	j := &s.trasf
	if l := j.corrente(); l != nil {
		l.Ferma()
		select {
		case <-l.Fatto():
		case <-time.After(attesa):
		}
	}
	j.mu.Lock()
	if j.mega.annulla != nil {
		j.mega.annulla()
	}
	c := j.mega.togli()
	j.mu.Unlock()
	if c != nil {
		c.Esci()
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

// conChiave dice se la richiesta ha il cookie della pagina; se non l'ha, risponde perché non va avanti.
func (s *Server) conChiave(w http.ResponseWriter, r *http.Request) bool {
	if s.trasf.dentro(r) {
		return true
	}
	testo := "La pagina non ha la chiave di Polaris: chiudi Polaris e riaprilo."
	if d := s.Trasferimento; d != nil && d.Riavvia == nil { // «serve»
		testo = "La pagina non ha la chiave di Polaris. Apri l'indirizzo completo scritto da «polaris-cli serve»: " +
			"vale una volta sola, poi va riavviato."
	}
	writeJSON(w, http.StatusForbidden, map[string]string{"error": testo})
	return false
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

// copiaScelta è la copia con quel percorso, se il server la trova da sé; altrimenti "".
func copiaScelta(d *TrasferimentoDip, percorso string) string {
	for _, c := range copieTrovate(d.Unita()) {
		if strings.EqualFold(c.Percorso, percorso) {
			return c.Percorso
		}
	}
	return ""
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
			if s.conChiave(w, r) {
				h(w, r, d)
			}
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
			lavoro = &statoLavoro{InCorso: j.inCorso() != ""}
			lavoro.Tipo, lavoro.Stato = descrivi(j.lavoro)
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
		utenti, unita := d.Utenti(), d.Unita()
		writeJSON(w, http.StatusOK, map[string]any{"utenti": lista(utenti), "dischi": lista(copia.Dischi(unita)),
			"selezione": copia.SelezioneIniziale(utenti, d.Ambiente().CartelleNote, unita)})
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

	avvia := func(w http.ResponseWriter, nuovo func(ultimo lavoroTrasf) (lavoroTrasf, error)) {
		if err := j.avvia(nuovo); err != nil {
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
		avvia(w, func(lavoroTrasf) (lavoroTrasf, error) { return copia.Avvia(body, d.Ambiente()), nil })
	})
	rotta("POST /api/trasferimento/copia/riprova", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		avvia(w, func(ultimo lavoroTrasf) (lavoroTrasf, error) {
			if l, ok := ultimo.(*copia.Lavoro); ok {
				if nuovo := l.Riprova(); nuovo != nil {
					return nuovo, nil
				}
			}
			return nil, errNoRiprova
		})
	})

	rotta("GET /api/trasferimento/ritorno", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		amb, motivo := d.Ritorno(), ""
		if err := ritorno.StessoUtente(amb); err != nil {
			motivo = err.Error()
		}
		writeJSON(w, http.StatusOK, map[string]any{"copie": lista(copieTrovate(d.Unita())), "utente": amb.Utente,
			"stessoUtente": motivo == "", "motivo": motivo, "riapri": d.Riapri != nil})
	})
	rotta("POST /api/trasferimento/ritorno/leggi", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		var body struct {
			Copia string `json:"copia"`
		}
		if !leggi(w, r, &body) {
			return
		}
		l, err := ritorno.Esamina(r.Context(), body.Copia, d.Ritorno())
		if err != nil {
			errore(w, http.StatusUnprocessableEntity, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, l)
	})
	rotta("POST /api/trasferimento/ritorno/anteprima", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		var body ritorno.RichiestaRitorno
		if !leggi(w, r, &body) {
			return
		}
		body.Scelte.Infetti = s.infetti(body.Copia)
		p, err := ritorno.Anteprima(r.Context(), body, d.Ritorno())
		if err != nil {
			errore(w, http.StatusUnprocessableEntity, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, p)
	})
	rotta("POST /api/trasferimento/ritorno", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		var body ritorno.RichiestaRitorno
		if !leggi(w, r, &body) {
			return
		}
		if s.controllaVirus() { // anche partito da un'altra finestra: quello che trova deve restare nella copia
			errore(w, http.StatusConflict, "Il controllo virus non è ancora finito: aspetta la fine o interrompilo.")
			return
		}
		body.Scelte.Infetti = s.infetti(body.Copia)
		avvia(w, func(lavoroTrasf) (lavoroTrasf, error) { return ritorno.AvviaRitorno(body, d.Ritorno()), nil })
	})

	rotta("GET /api/trasferimento/mega", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		copie, ora, email := copieTrovate(d.Unita()), d.Ambiente().Ora(), ""
		j.mu.Lock()
		m := j.mega
		j.mu.Unlock()
		if m.cloud != nil {
			email = m.cloud.Email()
		}
		writeJSON(w, http.StatusOK, map[string]any{"accesso": m.cloud != nil, "email": email, "spazio": m.spazio,
			"attesa": m.accessi.Attesa(ora).Seconds(), "messaggio": m.messaggio(ora), "copie": lista(copie)})
	})
	rotta("POST /api/trasferimento/mega/accesso", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		var body struct {
			Email    string `json:"email"`
			Password string `json:"password"`
			Codice   string `json:"codice"`
		}
		if !leggi(w, r, &body) {
			return
		}
		email, codice := strings.Join(strings.Fields(body.Email), ""), strings.Join(strings.Fields(body.Codice), "")
		switch {
		case !strings.Contains(email, "@") || len(email) > 254:
			errore(w, http.StatusBadRequest, "Scrivi l'indirizzo email dell'account MEGA.")
			return
		case body.Password == "":
			errore(w, http.StatusBadRequest, "Scrivi la password dell'account MEGA.")
			return
		case codice != "" && (len(codice) != 6 || strings.Trim(codice, "0123456789") != ""):
			errore(w, http.StatusBadRequest, "Il codice della verifica in due passaggi è di 6 cifre.")
			return
		}
		respinto := func(stato int, testo string, vuoleCodice bool, attesa time.Duration) {
			writeJSON(w, stato, map[string]any{"error": testo, "codice": vuoleCodice, "attesa": attesa.Seconds()})
		}

		ctx, annulla := context.WithCancel(r.Context()) // «Annulla» chiude la richiesta
		defer annulla()
		ora, m, stato, testo := d.Ambiente().Ora, &j.mega, 0, ""
		j.mu.Lock()
		attesa := m.accessi.Attesa(ora())
		switch {
		case m.cloud != nil:
			stato, testo = http.StatusConflict, "Sei già collegato a MEGA."
		case m.annulla != nil:
			stato, testo = http.StatusConflict, "L'accesso è già in corso."
		case attesa > 0:
			stato, testo = http.StatusTooManyRequests, "Aspetta ancora qualche secondo prima di riprovare: troppi tentativi ravvicinati "+
				"fanno bloccare l'account."
		default:
			m.annulla, m.inizio, m.calcolo = annulla, ora(), false
		}
		j.mu.Unlock()
		if stato != 0 {
			respinto(stato, testo, false, attesa)
			return
		}

		c, err := d.MEGA(ctx, mega.Accesso{Email: email, Password: body.Password, Codice: codice}, func() {
			j.mu.Lock()
			defer j.mu.Unlock()
			m.calcolo = true
		})
		var spazio mega.Quota
		if err == nil {
			breve, basta := context.WithTimeout(ctx, 10*time.Second)
			spazio, _ = c.Quota(breve) // se non si sa, la pagina non lo dice
			basta()
		}
		j.mu.Lock()
		if err == nil {
			err = ctx.Err() // nessuno aspetta più: la sessione appena aperta si chiude
		}
		m.annulla = nil
		m.accessi.Esito(err, ora())
		attesa = m.accessi.Attesa(ora())
		if err == nil {
			m.cloud, m.spazio = c, spazio
		}
		j.mu.Unlock()
		if err != nil {
			if c != nil {
				c.Esci()
			}
			respinto(http.StatusUnauthorized, err.Error(), errors.Is(err, mega.ErrCodice) || errors.Is(err, mega.ErrCodiceErrato), attesa)
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"email": c.Email()})
	})
	rotta("POST /api/trasferimento/mega/esci", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		var c mega.Cloud
		j.mu.Lock()
		carica := j.inCorso() == "mega"
		if !carica {
			c = j.mega.togli()
		}
		j.mu.Unlock()
		if carica {
			errore(w, http.StatusConflict, "Prima ferma il caricamento in corso.")
			return
		}
		if c != nil {
			c.Esci()
		}
		writeJSON(w, http.StatusOK, struct{}{})
	})
	rotta("POST /api/trasferimento/mega", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		var body struct {
			Copia string `json:"copia"`
		}
		if !leggi(w, r, &body) {
			return
		}
		dir := copiaScelta(d, body.Copia)
		if dir == "" {
			errore(w, http.StatusForbidden, "copia non valida")
			return
		}
		avvia(w, func(lavoroTrasf) (lavoroTrasf, error) {
			c := j.mega.cloud
			if c == nil {
				return nil, errFuori
			}
			l := mega.AvviaCaricamento(dir, c, d.Ambiente(), d.TempiMEGA)
			go j.segui(l, c)
			return l, nil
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
		apri := ""
		switch body.Cosa {
		case "copia", "rapporto", "rapporto-mega":
			dir := copiaScelta(d, body.Percorso)
			if dir == "" {
				errore(w, http.StatusForbidden, "copia non valida")
				return
			}
			switch apri = dir; body.Cosa {
			case "rapporto":
				apri = filepath.Join(dir, formato.NomeRapportoHTML)
				if _, err := os.Stat(apri); err != nil {
					apri = filepath.Join(dir, formato.NomeRapporto) // le copie di SalvaDati.iso hanno solo questo
				}
			case "rapporto-mega":
				apri = filepath.Join(dir, formato.NomeRapportoMEGA)
			}
		case "dati", "rapporto-ritorno":
			if l, ok := j.corrente().(*ritorno.LavoroRitorno); ok {
				if e := l.Stato().Esito; e != nil && body.Cosa == "dati" {
					apri = e.Dati
				} else if e != nil {
					apri = e.Rapporto
				}
			}
			if apri == "" {
				errore(w, http.StatusNotFound, "Non c'è un ritorno finito.")
				return
			}
		default:
			errore(w, http.StatusBadRequest, "richiesta non valida")
			return
		}
		if _, err := os.Stat(apri); err != nil {
			errore(w, http.StatusNotFound, "Non lo trovo più: "+apri)
			return
		}
		if err := d.Apri(apri, false); err != nil {
			errore(w, http.StatusInternalServerError, "Windows non è riuscito ad aprirlo: "+testoErrore(err))
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})

	// riavvia apre un altro Polaris con apri e chiude questo. campo è il nome della risposta.
	riavvia := func(w http.ResponseWriter, d *TrasferimentoDip, campo string, apri func() error) {
		j.mu.Lock()
		tipo, gia := j.inCorso(), j.riavvio
		j.riavvio = gia || tipo == ""
		j.mu.Unlock()
		if tipo != "" {
			errore(w, http.StatusConflict, occupato[tipo][1].Error())
			return
		}
		if gia {
			errore(w, http.StatusConflict, errRiavvio.Error())
			return
		}
		err := apri()
		if err != nil {
			j.mu.Lock()
			j.riavvio = false
			j.mu.Unlock()
		}
		switch {
		case errors.Is(err, sistema.ErrRifiutato):
			writeJSON(w, http.StatusOK, map[string]bool{campo: false})
		case err != nil:
			errore(w, http.StatusInternalServerError, "Windows non è riuscito ad aprirlo: "+testoErrore(err))
		default:
			writeJSON(w, http.StatusOK, map[string]bool{campo: true})
			time.AfterFunc(500*time.Millisecond, d.Esci) // prima arriva la risposta alla pagina
		}
	}
	rotta("POST /api/trasferimento/amministratore", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		if d.Riavvia == nil {
			errore(w, http.StatusNotImplemented, "Da qui Polaris non si può riaprire come amministratore.")
			return
		}
		riavvia(w, d, "riavvio", d.Riavvia)
	})
	rotta("POST /api/trasferimento/riapri", func(w http.ResponseWriter, r *http.Request, d *TrasferimentoDip) {
		switch {
		case d.Riapri == nil:
			errore(w, http.StatusNotImplemented, "Da qui Polaris non si può riaprire con l'utente di Windows.")
		case ritorno.StessoUtente(d.Ritorno()) == nil:
			errore(w, http.StatusConflict, "Polaris è già aperto con l'utente di Windows.")
		default:
			riavvia(w, d, "riapri", d.Riapri)
		}
	})
}
