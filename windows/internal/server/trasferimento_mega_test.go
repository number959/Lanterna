package server

import (
	"bytes"
	"context"
	"errors"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	gomega "github.com/t3rm1n4l/go-mega"

	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/mega"
)

const (
	rottaMEGA = "/api/trasferimento/mega"
	parola    = "Segreta-Parola-1"
	contoMEGA = "copie@esempio.it"
)

// contoProva è un account MEGA in memoria che conta le uscite.
type contoProva struct {
	*mega.Finto
	uscite atomic.Int32
}

func (c *contoProva) Esci() { c.uscite.Add(1) }

// megaProva è il server di trasfServer con una copia sulla penna. accedi è quello che risponde MEGA.
type megaProva struct {
	*trasfProva
	copia  string
	conto  *contoProva
	ora    time.Time
	accedi func(ctx context.Context, a mega.Accesso, calcolo func()) error
	visti  []mega.Accesso
}

func megaServer(t *testing.T) *megaProva {
	t.Helper()
	p := &megaProva{trasfProva: trasfServer(t), conto: &contoProva{Finto: mega.NuovoFinto(contoMEGA, 1<<30)}}
	p.copia, p.ora = filepath.Join(p.penna, "SalvaDati_PC-VECCHIO_2026-12-20_0910"), p.amb.Ora()
	scriviProva(t, filepath.Join(p.copia, formato.NomeRapporto), "STARNET Polaris 0.15.0 - Rapporto della copia\r\nEsito: COMPLETATA\r\nPC di origine: PC-VECCHIO\r\n")
	scriviProva(t, filepath.Join(p.copia, "C", "Users", "mario", "lettera.txt"), "cara")
	p.amb.Ora = func() time.Time { return p.ora }
	p.d.MEGA = func(ctx context.Context, a mega.Accesso, calcolo func()) (mega.Cloud, error) {
		p.visti = append(p.visti, a)
		if p.accedi != nil {
			if err := p.accedi(ctx, a, calcolo); err != nil {
				return nil, err
			}
		}
		return p.conto, nil
	}
	p.d.TempiMEGA = mega.Tempi{Rete: time.Minute, Pausa: func(ctx context.Context, _ time.Duration) error { return context.Cause(ctx) }}
	return p
}

type statoMEGA struct {
	Accesso   bool            `json:"accesso"`
	Email     string          `json:"email"`
	Attesa    float64         `json:"attesa"`
	Messaggio string          `json:"messaggio"`
	Spazio    mega.Quota      `json:"spazio"`
	Copie     []formato.Copia `json:"copie"`
}

func (p *megaProva) stato(t *testing.T) (s statoMEGA) {
	t.Helper()
	p.chiede(t, "GET", rottaMEGA, "", 200, &s)
	return s
}

func accesso(t *testing.T, email, password, codice string) string {
	return jsonDi(t, map[string]string{"email": email, "password": password, "codice": codice})
}

func (p *megaProva) entra(t *testing.T) {
	t.Helper()
	p.chiede(t, "POST", rottaMEGA+"/accesso", accesso(t, contoMEGA, parola, ""), 200, nil)
}

// rifiutato manda un accesso e controlla com'è respinto.
func (p *megaProva) rifiutato(t *testing.T, corpo string, stato int, testo string, codice bool, attesa float64) {
	t.Helper()
	var r struct {
		Error  string  `json:"error"`
		Codice bool    `json:"codice"`
		Attesa float64 `json:"attesa"`
	}
	b := p.chiede(t, "POST", rottaMEGA+"/accesso", corpo, stato, &r)
	if r.Error != testo || r.Codice != codice || r.Attesa != attesa {
		t.Errorf("respinto con %s; voluto %q, codice %v, attesa %v", b, testo, codice, attesa)
	}
	if strings.Contains(b, parola) {
		t.Errorf("la password è nella risposta: %s", b)
	}
}

// come sono gli errori di mega.Accedi: un testo per il tecnico, che si riconosce con errors.Is.
type rifiutoMEGA struct {
	testo  string
	motivo error
}

func (e rifiutoMEGA) Error() string { return e.testo }
func (e rifiutoMEGA) Unwrap() error { return e.motivo }

func TestMEGAAccesso(t *testing.T) {
	var registro bytes.Buffer
	log.SetOutput(&registro)
	defer log.SetOutput(os.Stderr)
	p := megaServer(t)
	if s := p.stato(t); s.Accesso || s.Email != "" || s.Attesa != 0 || s.Messaggio != "" || len(s.Copie) != 1 || s.Copie[0].Percorso != p.copia ||
		s.Copie[0].Mega != nil {
		t.Errorf("prima di accedere: %+v", s)
	}

	for corpo, testo := range map[string]string{
		accesso(t, " ", parola, ""):                                    "Scrivi l'indirizzo email dell'account MEGA.",
		accesso(t, "copie", parola, ""):                                "Scrivi l'indirizzo email dell'account MEGA.",
		accesso(t, strings.Repeat("a", 250)+"@b.it", parola, ""):       "Scrivi l'indirizzo email dell'account MEGA.",
		accesso(t, contoMEGA, "", ""):                                  "Scrivi la password dell'account MEGA.",
		accesso(t, contoMEGA, parola, "12345"):                         "Il codice della verifica in due passaggi è di 6 cifre.",
		accesso(t, contoMEGA, parola, "12345a"):                        "Il codice della verifica in due passaggi è di 6 cifre.",
		accesso(t, contoMEGA, parola, "1234567"):                       "Il codice della verifica in due passaggi è di 6 cifre.",
		`{"email":"copie@esempio.it","password":"` + parola + `",...}`: "JSON non valido",
	} {
		p.rifiutato(t, corpo, 400, testo, false, 0)
	}
	if len(p.visti) != 0 {
		t.Fatalf("MEGA contattato con dati incompleti: %d volte", len(p.visti))
	}

	buono := accesso(t, contoMEGA, parola, "")
	p.accedi = func(context.Context, mega.Accesso, func()) error {
		return rifiutoMEGA{"Email o password non corrette.", mega.ErrAccesso}
	}
	p.rifiutato(t, buono, 401, "Email o password non corrette.", false, 5)
	const aspetta = "Aspetta ancora qualche secondo prima di riprovare: troppi tentativi ravvicinati fanno bloccare l'account."
	p.rifiutato(t, buono, 429, aspetta, false, 5)
	p.ora = p.ora.Add(4500 * time.Millisecond)
	if s := p.stato(t); s.Attesa != 0.5 || s.Accesso {
		t.Errorf("durante l'attesa: %+v", s)
	}
	p.rifiutato(t, buono, 429, aspetta, false, 0.5)
	if len(p.visti) != 1 {
		t.Errorf("%d accessi a MEGA durante l'attesa", len(p.visti))
	}
	p.ora = p.ora.Add(500 * time.Millisecond)
	p.rifiutato(t, buono, 401, "Email o password non corrette.", false, 15)
	p.ora = p.ora.Add(15 * time.Second)

	p.accedi = func(context.Context, mega.Accesso, func()) error {
		return rifiutoMEGA{"serve il codice", mega.ErrCodice}
	}
	p.rifiutato(t, buono, 401, "serve il codice", true, 0)
	p.accedi = func(context.Context, mega.Accesso, func()) error {
		return rifiutoMEGA{"codice scaduto", mega.ErrCodiceErrato}
	}
	p.rifiutato(t, accesso(t, contoMEGA, parola, "111 111"), 401, "codice scaduto", true, 60)
	p.ora = p.ora.Add(time.Minute)
	p.accedi = func(context.Context, mega.Accesso, func()) error { return errors.New("la rete non va") }
	p.rifiutato(t, buono, 401, "la rete non va", false, 0)

	p.accedi = nil
	var r map[string]string
	b := p.chiede(t, "POST", rottaMEGA+"/accesso", accesso(t, " copie@ esempio.it ", parola, "123 456"), 200, &r)
	if r["email"] != contoMEGA || strings.Contains(b, parola) {
		t.Errorf("entrato: %s", b)
	}
	if a := p.visti[len(p.visti)-1]; a != (mega.Accesso{Email: contoMEGA, Password: parola, Codice: "123456"}) {
		t.Errorf("a MEGA sono andati email %q e codice %q", a.Email, a.Codice)
	}
	if s := p.stato(t); !s.Accesso || s.Email != contoMEGA || s.Attesa != 0 || s.Spazio != (mega.Quota{Totale: 1 << 30}) {
		t.Errorf("dopo l'accesso: %+v", s)
	}
	n := len(p.visti)
	p.rifiutato(t, buono, 409, "Sei già collegato a MEGA.", false, 0)
	if len(p.visti) != n || p.conto.uscite.Load() != 0 {
		t.Error("un secondo accesso ha toccato quello di prima")
	}

	for range 2 { // la seconda volta non c'è niente da chiudere
		p.chiede(t, "POST", rottaMEGA+"/esci", "", 200, nil)
		if s := p.stato(t); s.Accesso || s.Email != "" || s.Spazio != (mega.Quota{}) || p.conto.uscite.Load() != 1 {
			t.Errorf("dopo l'uscita: %+v, uscite %d", s, p.conto.uscite.Load())
		}
	}
	p.entra(t) // riuscito il primo, i conti ripartono
	if strings.Contains(registro.String(), parola) {
		t.Error("la password è nel registro")
	}
}

func TestMEGAAccessoInCorso(t *testing.T) {
	p := megaServer(t)
	dentro, via := make(chan struct{}, 1), make(chan struct{})
	calcola, chiusa := make(chan struct{}), make(chan struct{})
	p.accedi = func(ctx context.Context, _ mega.Accesso, calcolo func()) error {
		context.AfterFunc(ctx, func() { close(chiusa) })
		dentro <- struct{}{}
		<-calcola
		calcolo()
		dentro <- struct{}{}
		<-via
		return nil // MEGA fa entrare lo stesso, anche se intanto si è annullato
	}
	// Un server vero: «Annulla» chiude il collegamento, e se ne deve accorgere lui.
	vero := httptest.NewServer(p.h)
	defer vero.Close()
	ctx, annulla := context.WithCancel(t.Context())
	req, err := http.NewRequestWithContext(ctx, "POST", vero.URL+rottaMEGA+"/accesso", strings.NewReader(accesso(t, contoMEGA, parola, "")))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Cookie", nomeCookie(req)+"="+valoreCookie)
	var fine sync.WaitGroup
	fine.Go(func() {
		if r, err := http.DefaultClient.Do(req); err == nil {
			t.Errorf("l'accesso risponde %s prima di Annulla", r.Status)
			r.Body.Close()
		}
	})
	aspetta(t, dentro, "l'accesso a MEGA")
	if s := p.stato(t); s.Accesso || s.Messaggio != "Mi collego a MEGA…" {
		t.Errorf("appena partito: %+v", s)
	}
	p.rifiutato(t, accesso(t, contoMEGA, parola, ""), 409, "L'accesso è già in corso.", false, 0)
	p.rifiuta(t, "POST", rottaMEGA, jsonDi(t, map[string]string{"copia": p.copia}), 409, "Prima accedi a MEGA.")
	inizio := p.ora
	p.ora = inizio.Add(6 * time.Second)
	if s := p.stato(t); s.Messaggio != "Mi collego a MEGA…" {
		t.Errorf("a 6 secondi: %q", s.Messaggio)
	}
	p.ora = inizio.Add(6*time.Second + time.Millisecond)
	if s := p.stato(t); s.Messaggio != "Leggo l'elenco dei file dell'account: con tanti file ci vuole un po'." {
		t.Errorf("dopo 6 secondi: %q", s.Messaggio)
	}
	close(calcola)
	aspetta(t, dentro, "la prova di calcolo")
	if s := p.stato(t); s.Messaggio != "MEGA chiede al PC una prova di calcolo prima di far entrare: di solito bastano pochi secondi, sui PC lenti "+
		"anche un minuto." {
		t.Errorf("con la prova di calcolo: %q", s.Messaggio)
	}

	// La pagina non aspetta più: la sessione che arriva dopo si chiude.
	annulla()
	fine.Wait()
	aspetta(t, chiusa, "la chiusura del collegamento")
	close(via)
	p.presto(t, "dopo Annulla", func(s statoMEGA) bool { return !s.Accesso && s.Messaggio == "" && p.conto.uscite.Load() == 1 })
	p.accedi = func(context.Context, mega.Accesso, func()) error {
		if s := p.stato(t); s.Messaggio != "Mi collego a MEGA…" {
			t.Errorf("al secondo accesso: %q", s.Messaggio)
		}
		return nil
	}
	p.entra(t)
	if s := p.stato(t); !s.Accesso {
		t.Error("dopo Annulla non si entra più")
	}
}

// caricamento è lo stato del lavoro, che dev'essere un caricamento su MEGA.
func (p *megaProva) caricamento(t *testing.T) (inCorso bool, s mega.StatoMEGA) {
	t.Helper()
	var v struct {
		Lavoro struct {
			Tipo    string         `json:"tipo"`
			InCorso bool           `json:"inCorso"`
			Stato   mega.StatoMEGA `json:"stato"`
		} `json:"lavoro"`
	}
	p.chiede(t, "GET", "/api/trasferimento", "", 200, &v)
	if v.Lavoro.Tipo != "mega" {
		t.Fatalf("lavoro di tipo %q", v.Lavoro.Tipo)
	}
	return v.Lavoro.InCorso, v.Lavoro.Stato
}

// caricato aspetta la fine del caricamento e ne vuole quell'esito.
func (p *megaProva) caricato(t *testing.T, testo string) *mega.EsitoMEGA {
	t.Helper()
	for scadenza := time.Now().Add(20 * time.Second); ; time.Sleep(2 * time.Millisecond) {
		in, s := p.caricamento(t)
		switch {
		case !in && (s.Esito == nil || s.Esito.Testo != testo):
			t.Fatalf("caricamento finito con %+v, voluto %q", s.Esito, testo)
		case !in:
			return s.Esito
		case time.Now().After(scadenza):
			t.Fatalf("il caricamento non finisce: %+v", s)
		}
	}
}

// presto rilegge lo stato di MEGA finché va bene: quello che segue un caricamento arriva subito dopo la sua fine.
func (p *megaProva) presto(t *testing.T, cosa string, va func(statoMEGA) bool) {
	t.Helper()
	for scadenza := time.Now().Add(5 * time.Second); ; time.Sleep(2 * time.Millisecond) {
		s := p.stato(t)
		if va(s) {
			return
		}
		if time.Now().After(scadenza) {
			t.Fatalf("%s: %+v, uscite %d", cosa, s, p.conto.uscite.Load())
		}
	}
}

func TestMEGACaricamento(t *testing.T) {
	p := megaServer(t)
	analisiFinta(t, p.s, scanMinimo("2026-12-21T10:00:00Z"))
	buona := jsonDi(t, map[string]string{"copia": strings.ToUpper(p.copia)}) // per Windows è la stessa
	p.rifiuta(t, "POST", rottaMEGA, buona, 409, "Prima accedi a MEGA.")
	p.entra(t)
	for _, percorso := range []string{"", p.penna, p.pc, filepath.Join(p.copia, "C"), p.copia + "/../..", filepath.Join(p.penna, "manca")} {
		p.rifiuta(t, "POST", rottaMEGA, jsonDi(t, map[string]string{"copia": percorso}), 403, "copia non valida")
	}
	p.rifiuta(t, "POST", "/api/trasferimento/apri", jsonDi(t, map[string]string{"cosa": "rapporto-mega", "percorso": p.copia}), 404,
		"Non lo trovo più: "+filepath.Join(p.copia, formato.NomeRapportoMEGA))

	arriva, via := make(chan struct{}, 1), make(chan struct{})
	apri := sync.OnceFunc(func() { close(via) })
	t.Cleanup(apri)
	p.conto.Prima = func(op, nome string) error {
		if op == "Chiudi" && nome == "lettera.txt" {
			arriva <- struct{}{}
			<-via
		}
		return nil
	}
	p.d.Riavvia = func() error { t.Error("riaperto con un caricamento in corso"); return nil }
	p.chiede(t, "POST", rottaMEGA, buona, 202, nil)
	aspetta(t, arriva, "il primo file")
	if in, s := p.caricamento(t); !in || s.Fase != "caricamento" || s.Cartella != p.copia || s.Account != contoMEGA ||
		s.Dove != "STARNET Vega/"+filepath.Base(p.copia) {
		t.Errorf("in corso %v: %+v", in, s)
	}
	if l := p.s.LavoroInCorso(); l != "mega" {
		t.Errorf("lavoro in corso %q", l)
	}
	const gia = "C'è già un caricamento su MEGA in corso."
	p.rifiuta(t, "POST", rottaMEGA, buona, 409, gia)
	p.rifiuta(t, "POST", "/api/trasferimento/copia", p.richiesta(t), 409, gia)
	p.rifiuta(t, "POST", "/api/trasferimento/amministratore", "", 409, "Aspetta la fine del caricamento su MEGA.")
	p.rifiuta(t, "POST", rottaMEGA+"/esci", "", 409, "Prima ferma il caricamento in corso.")
	p.rifiuta(t, "POST", "/api/trasferimento/lavoro/conferma", `{"continua":true}`, 409, "Non c'è nulla da confermare.")
	if s := p.stato(t); !s.Accesso || p.conto.uscite.Load() != 0 {
		t.Error("uscito da MEGA durante il caricamento")
	}
	var f map[string]bool
	if p.chiede(t, "DELETE", "/api/trasferimento/lavoro", "", 200, &f); !f["stopping"] {
		t.Error("Interrompi non ferma il caricamento")
	}
	apri()
	if e := p.caricato(t, "INTERROTTO"); e.Causa != "utente" {
		t.Errorf("interrotto per %q", e.Causa)
	}
	if s := p.stato(t); !s.Accesso || s.Copie[0].Mega == nil || s.Copie[0].Mega.Stato != "interrotta" {
		t.Errorf("dopo Interrompi: %+v", s)
	}

	p.chiede(t, "POST", rottaMEGA, buona, 202, nil)
	e := p.caricato(t, "COMPLETATO")
	s := p.stato(t)
	if m := s.Copie[0].Mega; m == nil || m.Stato != "ok" || m.Account != contoMEGA || m.Dove != "STARNET Vega/"+filepath.Base(p.copia) {
		t.Errorf("la copia caricata: %+v", m)
	}
	if e.Spazio.Usato == 0 {
		t.Errorf("spazio alla fine del caricamento: %+v", e.Spazio)
	}
	p.presto(t, "lo spazio non si aggiorna", func(s statoMEGA) bool { return s.Spazio == e.Spazio })
	p.chiede(t, "POST", "/api/trasferimento/apri", jsonDi(t, map[string]string{"cosa": "rapporto-mega", "percorso": p.copia}), 204, nil)
	if len(p.aperti) != 1 || p.aperti[0] != filepath.Join(p.copia, formato.NomeRapportoMEGA) {
		t.Errorf("aperti %q", p.aperti)
	}
	p.rifiuta(t, "POST", "/api/trasferimento/copia/riprova", "", 409, errNoRiprova.Error()) // non è una copia
	p.fuoriNiente(t, contoMEGA, "SalvaDati_", "PC-VECCHIO", "lettera.txt")

	// Lo spazio che MEGA non dice non cancella quello che si sapeva.
	p.conto.Prima = func(op, _ string) error {
		if op == "Quota" {
			return gomega.EINTERNAL
		}
		return nil
	}
	p.chiede(t, "POST", rottaMEGA, buona, 202, nil)
	if e := p.caricato(t, "COMPLETATO"); e.Spazio.Totale != 0 {
		t.Errorf("spazio %+v con la quota guasta", e.Spazio)
	}
	p.s.trasf.segui(p.s.trasf.corrente().(*mega.LavoroMEGA), p.conto)
	if s := p.stato(t); s.Spazio != e.Spazio {
		t.Errorf("spazio %+v, prima %+v", s.Spazio, e.Spazio)
	}

	p.chiede(t, "POST", rottaMEGA+"/esci", "", 200, nil)
	if p.conto.uscite.Load() != 1 {
		t.Error("finito il caricamento non si esce")
	}
	p.rifiuta(t, "POST", rottaMEGA, buona, 409, "Prima accedi a MEGA.")
	p.caricato(t, "COMPLETATO") // quello finito si vede ancora
}

// Se MEGA chiude la sessione si torna all'accesso, e la copia si riprende da lì.
func TestMEGASessioneChiusa(t *testing.T) {
	for causa, err := range map[string]error{"sessione": gomega.ESID, "bloccato": gomega.EBLOCKED} {
		p := megaServer(t)
		p.entra(t)
		p.conto.Inietta("Figli", 1, err)
		p.chiede(t, "POST", rottaMEGA, jsonDi(t, map[string]string{"copia": p.copia}), 202, nil)
		if e := p.caricato(t, "INTERROTTO"); e.Causa != causa {
			t.Errorf("%s: interrotto per %q", causa, e.Causa)
		}
		p.presto(t, causa+": si resta dentro", func(s statoMEGA) bool { return !s.Accesso && p.conto.uscite.Load() == 1 })
		p.entra(t)
		p.s.trasf.segui(p.s.trasf.corrente().(*mega.LavoroMEGA), mega.NuovoFinto("altro@esempio.it", 0)) // un account di prima
		p.chiede(t, "POST", rottaMEGA, jsonDi(t, map[string]string{"copia": p.copia}), 202, nil)
		p.caricato(t, "COMPLETATO")
		if s := p.stato(t); !s.Accesso {
			t.Errorf("%s: la sessione nuova si è chiusa con quella di prima", causa)
		}
	}
}

// Alla chiusura di Polaris il caricamento si ferma con il suo rapporto, poi si esce da MEGA.
func TestMEGAChiudi(t *testing.T) {
	p := megaServer(t)
	p.entra(t)
	arriva := make(chan struct{}, 1)
	p.conto.Prima = func(op, _ string) error {
		if op == "Chiudi" {
			arriva <- struct{}{}
			time.Sleep(20 * time.Millisecond)
		}
		if p.conto.uscite.Load() != 0 {
			t.Error("uscito da MEGA prima della fine del caricamento")
		}
		return nil
	}
	p.chiede(t, "POST", rottaMEGA, jsonDi(t, map[string]string{"copia": p.copia}), 202, nil)
	aspetta(t, arriva, "il primo file")
	p.s.ChiudiTrasferimento(20 * time.Second)
	if n := p.conto.uscite.Load(); n != 1 {
		t.Errorf("uscite da MEGA: %d", n)
	}
	if e := p.caricato(t, "INTERROTTO"); e.Rapporto == "" {
		t.Error("chiuso senza rapporto")
	}
	p.s.ChiudiTrasferimento(time.Second)
	if n := p.conto.uscite.Load(); n != 1 {
		t.Errorf("chiuso due volte: %d uscite", n)
	}

	// Anche senza lavori; e un accesso a metà si annulla.
	p = megaServer(t)
	p.entra(t)
	p.s.ChiudiTrasferimento(time.Second)
	if n := p.conto.uscite.Load(); n != 1 {
		t.Errorf("senza lavori: %d uscite", n)
	}
	entrato := make(chan struct{}, 1)
	p.accedi = func(ctx context.Context, _ mega.Accesso, _ func()) error {
		entrato <- struct{}{}
		<-ctx.Done()
		return ctx.Err()
	}
	var fine sync.WaitGroup
	fine.Go(func() { doChiave(t, p.h, "POST", rottaMEGA+"/accesso", accesso(t, contoMEGA, parola, "")) })
	aspetta(t, entrato, "l'accesso a MEGA")
	p.s.ChiudiTrasferimento(time.Second)
	fine.Wait()
}
