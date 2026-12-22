package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"testing"
	"time"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

const (
	chiaveProva  = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	valoreCookie = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210"
	cookieProva  = "polaris-chiave-8737=" + valoreCookie
	senzaChiave  = "La pagina non ha la chiave di Polaris. Apri l'indirizzo completo scritto da «polaris-cli serve»: vale una volta " +
		"sola, poi va riavviato."
)

// rotteTrasf sono tutte le API del trasferimento.
var rotteTrasf = [][2]string{
	{"GET", "/api/trasferimento"},
	{"GET", "/api/trasferimento/unita"},
	{"GET", "/api/trasferimento/copia/albero"},
	{"GET", "/api/trasferimento/copia/albero?percorso=x"},
	{"POST", "/api/trasferimento/copia/misure"},
	{"POST", "/api/trasferimento/copia/nome"},
	{"GET", "/api/trasferimento/impostazioni"},
	{"PUT", "/api/trasferimento/impostazioni"},
	{"POST", "/api/trasferimento/copia"},
	{"POST", "/api/trasferimento/copia/riprova"},
	{"POST", "/api/trasferimento/lavoro/conferma"},
	{"DELETE", "/api/trasferimento/lavoro"},
	{"POST", "/api/trasferimento/apri"},
	{"POST", "/api/trasferimento/amministratore"},
	{"GET", "/api/trasferimento/ritorno"},
	{"POST", "/api/trasferimento/ritorno/leggi"},
	{"POST", "/api/trasferimento/ritorno/anteprima"},
	{"POST", "/api/trasferimento/ritorno"},
	{"POST", "/api/trasferimento/riapri"},
	{"GET", "/api/trasferimento/mega"},
	{"POST", "/api/trasferimento/mega/accesso"},
	{"POST", "/api/trasferimento/mega/esci"},
	{"POST", "/api/trasferimento/mega"},
}

// trasfProva è un server con il trasferimento su un «PC» e una «penna» in una cartella temporanea. I campi si cambiano
// prima di mandare richieste.
type trasfProva struct {
	s         *Server
	h         http.Handler
	d         *TrasferimentoDip
	amb       copia.Ambiente
	pc, penna string
	aperti    []string
}

func trasfServer(t *testing.T) *trasfProva {
	t.Helper()
	base := t.TempDir()
	p := &trasfProva{pc: filepath.Join(base, "pc"), penna: filepath.Join(base, "penna")}
	scriviProva(t, filepath.Join(p.pc, "Documenti", "uno.txt"), "uno")
	scriviProva(t, filepath.Join(p.pc, "Documenti", "due.txt"), "due due")
	if err := os.Mkdir(p.penna, 0o755); err != nil {
		t.Fatal(err)
	}
	p.amb = copia.AmbienteVero("0.14.0")
	p.amb.PC = "PC-RECEPTION"
	p.amb.Ora = func() time.Time { return time.Date(2026, 12, 21, 15, 30, 0, 0, time.Local) }
	p.amb.Attesa = func(time.Duration) {}
	p.amb.InfoUnita = func(r string) (sistema.Unita, error) {
		return sistema.Unita{Radice: r, Tipo: "rimovibile", FS: "exFAT", Cluster: 4096, Libero: 1 << 40, Totale: 1 << 41}, nil
	}
	p.amb.Meccanico = func(string) (bool, error) { return false, nil }
	p.amb.Utenti = func() []copia.Utente { return nil }
	p.d = &TrasferimentoDip{
		Ambiente: func() copia.Ambiente { return p.amb },
		Unita: func() []sistema.Unita {
			return []sistema.Unita{{Radice: p.penna, Etichetta: "KINGSTON", Tipo: "rimovibile", FS: "exFAT"}}
		},
		Utenti:       func() []copia.Utente { return nil },
		Figli:        copia.Figli,
		Conta:        copia.Conta,
		CartellaDati: filepath.Join(base, "dati"),
		Apri: func(percorso string, seleziona bool) error {
			if seleziona {
				percorso += " (selezionato)"
			}
			p.aperti = append(p.aperti, percorso)
			return nil
		},
	}
	p.s = newServer()
	p.s.Trasferimento, p.s.trasf.chiave, p.s.trasf.cookie = p.d, chiaveProva, valoreCookie
	p.h = p.s.Handler()
	t.Cleanup(func() { p.s.ChiudiTrasferimento(10 * time.Second) }) // prima che t.TempDir cancelli la penna
	return p
}

func scriviProva(t *testing.T, percorso, dati string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(percorso), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(percorso, []byte(dati), 0o644); err != nil {
		t.Fatal(err)
	}
}

// doChiave è doBody con il cookie della chiave, come le richieste della pagina.
func doChiave(t *testing.T, h http.Handler, method, url, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, url, strings.NewReader(body))
	req.Host = "127.0.0.1:8737"
	req.Header.Set("Origin", "http://127.0.0.1:8737")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Cookie", cookieProva)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

// chiede manda la richiesta e vuole quel codice; se v non è nil ci mette la risposta.
func (p *trasfProva) chiede(t *testing.T, method, url, body string, codice int, v any) string {
	t.Helper()
	r := doChiave(t, p.h, method, url, body)
	if r.Code != codice {
		t.Fatalf("%s %s: %d %s; voluto %d", method, url, r.Code, r.Body, codice)
	}
	if v != nil {
		if err := json.Unmarshal(r.Body.Bytes(), v); err != nil {
			t.Fatalf("%s %s: %v in %s", method, url, err, r.Body)
		}
	}
	return r.Body.String()
}

// rifiuta manda la richiesta e vuole quel codice con quel messaggio.
func (p *trasfProva) rifiuta(t *testing.T, method, url, body string, codice int, messaggio string) {
	t.Helper()
	var e struct {
		Error string `json:"error"`
	}
	p.chiede(t, method, url, body, codice, &e)
	if e.Error != messaggio {
		t.Errorf("%s %s: errore %q, voluto %q", method, url, e.Error, messaggio)
	}
}

type lavoroVisto struct {
	Tipo    string      `json:"tipo"`
	InCorso bool        `json:"inCorso"`
	Stato   copia.Stato `json:"stato"`
}

func (p *trasfProva) lavoro(t *testing.T) *lavoroVisto {
	t.Helper()
	var v struct {
		Lavoro *lavoroVisto `json:"lavoro"`
	}
	p.chiede(t, "GET", "/api/trasferimento", "", 200, &v)
	if v.Lavoro == nil {
		t.Fatal("GET /api/trasferimento: nessun lavoro")
	}
	return v.Lavoro
}

// finche rilegge lo stato, come la pagina, finché va bene.
func (p *trasfProva) finche(t *testing.T, cosa string, va func(*lavoroVisto) bool) *lavoroVisto {
	t.Helper()
	for scadenza := time.Now().Add(20 * time.Second); ; time.Sleep(2 * time.Millisecond) {
		l := p.lavoro(t)
		if va(l) {
			return l
		}
		if time.Now().After(scadenza) {
			t.Fatalf("%s non arriva: fase %q, in corso %v", cosa, l.Stato.Fase, l.InCorso)
		}
	}
}

func (p *trasfProva) finito(t *testing.T) *lavoroVisto {
	t.Helper()
	return p.finche(t, "la fine", func(l *lavoroVisto) bool { return !l.InCorso })
}

// richiesta è la copia di tutto il «PC» sulla «penna».
func (p *trasfProva) richiesta(t *testing.T) string {
	return jsonDi(t, copia.Richiesta{Segni: map[string]bool{p.pc: true}, Unita: p.penna, Nome: "prova", Verifica: "completa"})
}

// ferma fa aspettare la lettura dei file del PC finché si chiama via; entra si chiude alla prima lettura.
func (p *trasfProva) ferma(t *testing.T) (entra <-chan struct{}, via func()) {
	e, v := make(chan struct{}), make(chan struct{})
	prima, via := sync.OnceFunc(func() { close(e) }), sync.OnceFunc(func() { close(v) })
	t.Cleanup(via)
	apri := p.amb.Apri
	p.amb.Apri = func(f string, m sistema.Modo) (*os.File, error) {
		prima()
		<-v
		return apri(f, m)
	}
	return e, via
}

func TestTrasferimentoChiave(t *testing.T) {
	p := trasfServer(t)
	for _, r := range rotteTrasf {
		for cosa, cookie := range map[string]string{
			"nessun cookie":            "",
			"chiave sbagliata":         "polaris-chiave-8737=" + strings.Repeat("0", 64),
			"chiave vuota":             "polaris-chiave-8737=",
			"chiave dell'indirizzo":    "polaris-chiave-8737=" + chiaveProva,
			"chiave di un'altra porta": "polaris-chiave-8738=" + valoreCookie,
		} {
			hdr := map[string]string{"Content-Type": "application/json"}
			if cookie != "" {
				hdr["Cookie"] = cookie
			}
			rec := do(t, p.h, r[0], r[1], hdr)
			var e map[string]string
			if rec.Code != 403 || json.Unmarshal(rec.Body.Bytes(), &e) != nil || e["error"] != senzaChiave {
				t.Errorf("%s %s con %s: %d %s", r[0], r[1], cosa, rec.Code, rec.Body)
			}
		}
	}
	// Nell'indirizzo non conta: ci finirebbero la cronologia e il Referer.
	if rec := do(t, p.h, "GET", "/api/trasferimento?k="+chiaveProva, nil); rec.Code != 403 {
		t.Errorf("chiave solo nell'indirizzo: %d", rec.Code)
	}
	p.chiede(t, "GET", "/api/trasferimento", "", 200, nil)
	p.d.Riavvia = func() error { return nil } // la finestra
	if rec := do(t, p.h, "GET", "/api/trasferimento", nil); !strings.Contains(rec.Body.String(), "chiudi Polaris e riaprilo.") {
		t.Errorf("finestra senza chiave: %s", rec.Body)
	}

	// Le difese di prima valgono anche con la chiave.
	for cosa, r := range map[string]struct {
		method string
		hdr    map[string]string
	}{
		"host estraneo":    {"GET", map[string]string{"Host": "evil.example:8737", "Cookie": cookieProva}},
		"altro sito":       {"GET", map[string]string{"Sec-Fetch-Site": "cross-site", "Cookie": cookieProva}},
		"origine estranea": {"DELETE", map[string]string{"Origin": "https://evil.example", "Cookie": cookieProva}},
	} {
		url := "/api/trasferimento"
		if r.method == "DELETE" {
			url += "/lavoro"
		}
		if rec := do(t, p.h, r.method, url, r.hdr); rec.Code != 403 {
			t.Errorf("%s con la chiave: %d", cosa, rec.Code)
		}
	}
	// Le altre API non cambiano.
	if rec := do(t, p.h, "GET", "/api/info", nil); rec.Code != 200 {
		t.Errorf("/api/info senza cookie: %d", rec.Code)
	}
}

func TestTrasferimentoChiavePagina(t *testing.T) {
	p := trasfServer(t)
	for _, c := range []struct {
		url, vai string
		cookie   bool
	}{
		{"/?k=" + chiaveProva, "/", true},
		{"/?k=" + chiaveProva + "&pagina=trasferimento", "/?pagina=trasferimento", true},
		{"/?k=sbagliata", "/", false},
		{"/?k=", "/", false},
	} {
		p.s.trasf.chiave = chiaveProva
		rec := do(t, p.h, "GET", c.url, nil)
		if rec.Code != http.StatusSeeOther || rec.Header().Get("Location") != c.vai {
			t.Errorf("GET %s: %d verso %q, voluto 303 verso %q", c.url, rec.Code, rec.Header().Get("Location"), c.vai)
		}
		ck := rec.Result().Cookies()
		if !c.cookie {
			if len(ck) != 0 {
				t.Errorf("GET %s: cookie %v", c.url, ck)
			}
			continue
		}
		if len(ck) != 1 || ck[0].Value != valoreCookie || ck[0].Path != "/" || !ck[0].HttpOnly ||
			ck[0].SameSite != http.SameSiteStrictMode || ck[0].MaxAge != 0 || !ck[0].Expires.IsZero() || ck[0].Domain != "" {
			t.Fatalf("GET %s: cookie %v", c.url, rec.Header()["Set-Cookie"])
		}
		// Con quel cookie le API rispondono.
		if rec := do(t, p.h, "GET", "/api/trasferimento", map[string]string{"Cookie": ck[0].Name + "=" + ck[0].Value}); rec.Code != 200 {
			t.Errorf("con il cookie di GET %s: %d", c.url, rec.Code)
		}
		// Il browser scrive l'indirizzo su disco: chi lo legge da lì non ci fa più niente.
		if rec := do(t, p.h, "GET", c.url, nil); rec.Header().Get("Location") != c.vai || len(rec.Result().Cookies()) != 0 {
			t.Errorf("GET %s la seconda volta: %v", c.url, rec.Header())
		}
	}
	// Senza k la pagina è quella di sempre.
	if rec := do(t, p.h, "GET", "/?pagina=trasferimento", nil); rec.Code != 200 || len(rec.Result().Cookies()) != 0 ||
		!strings.Contains(rec.Body.String(), "STARNET Polaris") {
		t.Errorf("GET / senza chiave: %d %v", rec.Code, rec.Header())
	}

	// Due Polaris aperti insieme: la finestra di WebView2 usa gli stessi cookie e i cookie non distinguono le porte.
	// Aprire il secondo non deve togliere la chiave al primo, che magari sta copiando.
	altro := trasfServer(t)
	altro.s.trasf.cookie = strings.Repeat("f", 64)
	barattolo := map[string]string{}
	for _, x := range []struct {
		p    *trasfProva
		host string
	}{{p, "127.0.0.1:5001"}, {altro, "127.0.0.1:5002"}} {
		rec := do(t, x.p.h, "GET", "/?k="+x.p.s.NuovaChiave(), map[string]string{"Host": x.host})
		for _, c := range rec.Result().Cookies() {
			barattolo[c.Name] = c.Value
		}
	}
	var tutti []string
	for n, v := range barattolo {
		tutti = append(tutti, n+"="+v)
	}
	cookie := strings.Join(tutti, "; ")
	if r1, r2 := do(t, p.h, "GET", "/api/trasferimento", map[string]string{"Host": "127.0.0.1:5001", "Cookie": cookie}),
		do(t, altro.h, "GET", "/api/trasferimento", map[string]string{"Host": "127.0.0.1:5002", "Cookie": cookie}); r1.Code != 200 || r2.Code != 200 {
		t.Errorf("due Polaris aperti: il primo risponde %d, il secondo %d", r1.Code, r2.Code)
	}
}

// Ogni apertura della pagina ha una chiave sua; chi è già entrato resta dentro.
func TestNuovaChiave(t *testing.T) {
	p := trasfServer(t)
	p.s.trasf.chiave, p.s.trasf.cookie = "", ""
	entra := func(k string) string {
		rec := do(t, p.h, "GET", "/?k="+k, nil)
		if ck := rec.Result().Cookies(); len(ck) == 1 {
			return ck[0].Value
		}
		return ""
	}
	if c := entra(""); c != "" {
		t.Errorf("senza una chiave il server dà il cookie %q", c)
	}
	mai, prima := p.s.NuovaChiave(), p.s.NuovaChiave()
	segreto := regexp.MustCompile(`^[0-9a-f]{64}$`)
	if !segreto.MatchString(mai) || !segreto.MatchString(prima) || mai == prima {
		t.Errorf("chiavi %q e %q", mai, prima)
	}
	if entra(mai) != "" {
		t.Error("vale anche la chiave di prima, che nessuno ha usato")
	}
	uno := entra(prima)
	due := entra(p.s.NuovaChiave())
	if !segreto.MatchString(uno) || uno == prima || due != uno {
		t.Errorf("chiave %q, cookie %q e poi %q", prima, uno, due)
	}
}

func TestTrasferimentoNonDisponibile(t *testing.T) {
	p := trasfServer(t)
	p.s.Trasferimento = nil
	for _, r := range rotteTrasf {
		rec := do(t, p.h, r[0], r[1], map[string]string{"Content-Type": "application/json", "Cookie": cookieProva})
		if rec.Code != http.StatusNotImplemented {
			t.Errorf("%s %s: %d", r[0], r[1], rec.Code)
		}
	}
	p.s.ChiudiTrasferimento(time.Second) // non fa niente
}

func TestTrasferimentoCopia(t *testing.T) {
	p := trasfServer(t)
	var info map[string]any
	p.chiede(t, "GET", "/api/trasferimento", "", 200, &info)
	if v, c := info["lavoro"]; v != nil || !c || info["pc"] != "PC-RECEPTION" || info["amministratore"] != false || info["riavvio"] != false {
		t.Errorf("GET /api/trasferimento prima di una copia: %v", info)
	}
	if l := p.s.LavoroInCorso(); l != "" {
		t.Errorf("lavoro in corso %q", l)
	}

	entra, via := p.ferma(t)
	// Due richieste insieme: ne parte una sola.
	var partite, rifiutate atomic.Int32
	var due sync.WaitGroup
	corpo := p.richiesta(t)
	for range 2 {
		due.Go(func() {
			switch r := doChiave(t, p.h, "POST", "/api/trasferimento/copia", corpo); r.Code {
			case 202:
				partite.Add(1)
			case 409:
				rifiutate.Add(1)
			}
		})
	}
	due.Wait()
	if partite.Load() != 1 || rifiutate.Load() != 1 {
		t.Fatalf("due richieste insieme: %d partite, %d rifiutate", partite.Load(), rifiutate.Load())
	}
	aspetta(t, entra, "la lettura del primo file")
	p.rifiuta(t, "POST", "/api/trasferimento/copia", corpo, 409, "C'è già una copia in corso.")
	p.rifiuta(t, "POST", "/api/trasferimento/copia/riprova", "", 409, "C'è già una copia in corso.")
	if l := p.lavoro(t); l.Tipo != "copia" || !l.InCorso || l.Stato.Fase != "copia" || l.Stato.Trovati != 2 {
		t.Errorf("a metà copia: %+v", l)
	}
	if l := p.s.LavoroInCorso(); l != "copia" {
		t.Errorf("a metà copia, lavoro in corso %q", l)
	}
	via()
	l := p.finito(t)
	if l.Stato.Fase != "finita" || l.Stato.Esito == nil || l.Stato.Esito.Stato != formato.StatoOK || l.Stato.Esito.Copiati != 2 {
		t.Fatalf("copia finita: %+v", l.Stato)
	}
	if l := p.s.LavoroInCorso(); l != "" {
		t.Errorf("a copia finita, lavoro in corso %q", l)
	}
	if fi, err := os.Stat(filepath.Join(l.Stato.Cartella, formato.NomeRapporto)); err != nil || fi.Size() == 0 ||
		filepath.Dir(l.Stato.Cartella) != p.penna {
		t.Errorf("cartella della copia: rapporto %v, %v", fi, err)
	}
	p.chiede(t, "DELETE", "/api/trasferimento/lavoro", "", 200, nil)
	if b := p.chiede(t, "DELETE", "/api/trasferimento/lavoro", "", 200, nil); strings.TrimSpace(b) != `{"stopping":false}` {
		t.Errorf("DELETE con la copia finita: %s", b)
	}
	p.chiede(t, "POST", "/api/trasferimento/copia", "{", 400, nil)
}

func TestTrasferimentoFerma(t *testing.T) {
	p := trasfServer(t)
	if b := p.chiede(t, "DELETE", "/api/trasferimento/lavoro", "", 200, nil); strings.TrimSpace(b) != `{"stopping":false}` {
		t.Errorf("DELETE senza lavori: %s", b)
	}
	entra, via := p.ferma(t)
	if b := p.chiede(t, "POST", "/api/trasferimento/copia", p.richiesta(t), 202, nil); strings.TrimSpace(b) != `{"started":true}` {
		t.Errorf("POST copia: %s", b)
	}
	aspetta(t, entra, "la lettura del primo file")
	if b := p.chiede(t, "DELETE", "/api/trasferimento/lavoro", "", 200, nil); strings.TrimSpace(b) != `{"stopping":true}` {
		t.Errorf("DELETE durante la copia: %s", b)
	}
	via()
	if l := p.finito(t); l.Stato.Esito == nil || l.Stato.Esito.Stato != formato.StatoInterrotta {
		t.Errorf("copia fermata: %+v", l.Stato)
	}
}

func TestTrasferimentoConferma(t *testing.T) {
	p := trasfServer(t)
	const niente = "Non c'è nulla da confermare."
	p.rifiuta(t, "POST", "/api/trasferimento/lavoro/conferma", `{"continua":true}`, 409, niente)
	info := p.amb.InfoUnita
	p.amb.InfoUnita = func(r string) (sistema.Unita, error) {
		u, err := info(r)
		u.Libero = 1 // non basta per nessun file: la copia chiede conferma
		return u, err
	}
	for _, continua := range []bool{false, true} {
		p.chiede(t, "POST", "/api/trasferimento/copia", p.richiesta(t), 202, nil)
		l := p.finche(t, "la conferma", func(l *lavoroVisto) bool { return l.Stato.Fase == "conferma" })
		if !l.InCorso || len(l.Stato.Avvisi) == 0 {
			t.Fatalf("in attesa della conferma: %+v", l)
		}
		p.chiede(t, "POST", "/api/trasferimento/lavoro/conferma", "niente", 400, nil)
		if b := p.chiede(t, "POST", "/api/trasferimento/lavoro/conferma", jsonDi(t, map[string]bool{"continua": continua}), 200, nil); strings.TrimSpace(b) != "{}" {
			t.Errorf("conferma: %s", b)
		}
		if l = p.finito(t); (l.Stato.Esito != nil) != continua || (l.Stato.Errore == "") != continua {
			t.Errorf("continua %v: %+v", continua, l.Stato)
		}
		p.rifiuta(t, "POST", "/api/trasferimento/lavoro/conferma", `{"continua":true}`, 409, niente)
	}
}

func TestTrasferimentoRiprova(t *testing.T) {
	p := trasfServer(t)
	const niente = "Non c'è una copia terminata da riprendere."
	p.rifiuta(t, "POST", "/api/trasferimento/copia/riprova", "", 409, niente)
	apri := p.amb.Apri
	var inUso atomic.Bool
	inUso.Store(true)
	p.amb.Apri = func(f string, m sistema.Modo) (*os.File, error) {
		if inUso.Load() && filepath.Base(f) == "due.txt" {
			return nil, &os.PathError{Op: "open", Path: f, Err: syscall.Errno(32)} // aperto da un altro programma
		}
		return apri(f, m)
	}
	p.chiede(t, "POST", "/api/trasferimento/copia", p.richiesta(t), 202, nil)
	prima := p.finito(t).Stato
	if e := prima.Esito; e == nil || e.Copiati != 1 || e.NonCopiati != 1 || len(e.Gruppi) != 1 || e.Gruppi[0].Causa.ID != "in-uso" {
		t.Fatalf("con un file in uso: %+v", prima.Esito)
	}
	inUso.Store(false)
	p.chiede(t, "POST", "/api/trasferimento/copia/riprova", "", 202, nil)
	dopo := p.finito(t).Stato
	if e := dopo.Esito; e == nil || e.Copiati != 1 || e.GiaPresenti != 1 || e.NonCopiati != 0 || dopo.Cartella != prima.Cartella {
		t.Errorf("riprovata: %+v", dopo)
	}

	// Una copia che non è mai cominciata non si riprende.
	p.amb.InfoUnita = func(string) (sistema.Unita, error) { return sistema.Unita{}, sistema.ErrNonDisponibile }
	p.chiede(t, "POST", "/api/trasferimento/copia", p.richiesta(t), 202, nil)
	if l := p.finito(t); l.Stato.Esito != nil || l.Stato.Errore == "" {
		t.Fatalf("destinazione staccata: %+v", l.Stato)
	}
	p.rifiuta(t, "POST", "/api/trasferimento/copia/riprova", "", 409, niente)
}

func TestTrasferimentoUnita(t *testing.T) {
	p := trasfServer(t)
	var v struct {
		Unita    []sistema.Unita `json:"unita"`
		Copie    []formato.Copia `json:"copie"`
		Proposta string          `json:"proposta"`
	}
	if b := p.chiede(t, "GET", "/api/trasferimento/unita", "", 200, &v); !strings.Contains(b, `"copie":[]`) {
		t.Errorf("senza copie: %s", b)
	}
	if len(v.Unita) != 1 || v.Unita[0].Radice != p.penna || v.Proposta != p.penna {
		t.Errorf("unità %+v, proposta %q", v.Unita, v.Proposta)
	}
	scriviProva(t, filepath.Join(p.penna, "SalvaDati_VECCHIO_2026-12-20_0910", formato.NomeRapporto), "RAPPORTO SALVADATI\r\nPC di origine: VECCHIO\r\n")
	scriviProva(t, filepath.Join(p.penna, "Foto", "a.txt"), "a")
	p.chiede(t, "GET", "/api/trasferimento/unita", "", 200, &v)
	if len(v.Copie) != 1 || v.Copie[0].Nome != "SalvaDati_VECCHIO_2026-12-20_0910" || v.Copie[0].Origine != formato.OrigineISO || v.Copie[0].Chiave.PC != "VECCHIO" {
		t.Errorf("copie: %+v", v.Copie)
	}
	// Un'unità che non risponde non si legge: potrebbe bloccare la pagina.
	p.d.Unita = func() []sistema.Unita {
		return []sistema.Unita{{Radice: p.penna, Tipo: "rete", Errore: "L'unità non risponde."}}
	}
	p.chiede(t, "GET", "/api/trasferimento/unita", "", 200, &v)
	if len(v.Unita) != 1 || len(v.Copie) != 0 || v.Proposta != "" {
		t.Errorf("unità che non risponde: %+v", v)
	}
	p.d.Unita = func() []sistema.Unita { return nil }
	if b := p.chiede(t, "GET", "/api/trasferimento/unita", "", 200, nil); strings.TrimSpace(b) != `{"unita":[],"copie":[],"proposta":""}` {
		t.Errorf("nessuna unità: %s", b)
	}
}

func TestPropostaUnita(t *testing.T) {
	win := sistema.Unita{Radice: `C:\`, Tipo: "fisso", Sistema: true}
	fisso := sistema.Unita{Radice: `D:\`, Tipo: "fisso"}
	penna := sistema.Unita{Radice: `E:\`, Tipo: "rimovibile"}
	rete := sistema.Unita{Radice: `Z:\`, Tipo: "rete"}
	con := func(u sistema.Unita, f func(*sistema.Unita)) sistema.Unita { f(&u); return u }
	partenza := func(u *sistema.Unita) { u.DiPartenza = true }
	rotta := func(u *sistema.Unita) { u.Errore = "L'unità non risponde." }
	for _, c := range []struct {
		cosa  string
		unita []sistema.Unita
		want  string
	}{
		{"niente", nil, ""},
		{"solo il disco di Windows", []sistema.Unita{win}, ""},
		{"quella da cui parte Polaris", []sistema.Unita{win, penna, con(fisso, partenza)}, `D:\`},
		{"Polaris parte dal disco di Windows", []sistema.Unita{con(win, partenza), fisso, penna}, `E:\`},
		{"prima le rimovibili, poi i dischi", []sistema.Unita{win, rete, fisso}, `D:\`},
		{"la rete per ultima", []sistema.Unita{win, rete}, `Z:\`},
		{"quella che non risponde no", []sistema.Unita{win, con(con(penna, rotta), partenza), fisso}, `D:\`},
	} {
		if got := propostaUnita(c.unita); got != c.want {
			t.Errorf("%s: %q, voluto %q", c.cosa, got, c.want)
		}
	}
}

func TestTrasferimentoAlbero(t *testing.T) {
	p := trasfServer(t)
	if b := p.chiede(t, "GET", "/api/trasferimento/copia/albero", "", 200, nil); !strings.Contains(b, `"utenti":[]`) || !strings.Contains(b, `"segni":{}`) {
		t.Errorf("albero senza utenti: %s", b)
	}
	p.d.Utenti = func() []copia.Utente {
		return []copia.Utente{{Nome: "mario", Percorso: p.pc, Attuale: true, Leggibile: true}}
	}
	foto := filepath.Join(p.penna, "Foto") // spostate da Mario su un altro disco
	p.amb.CartelleNote = func(copia.Utente) map[string]string { return map[string]string{"Pictures": foto} }
	var a struct {
		Utenti    []copia.Utente  `json:"utenti"`
		Dischi    []copia.Nodo    `json:"dischi"`
		Selezione copia.Selezione `json:"selezione"`
	}
	p.chiede(t, "GET", "/api/trasferimento/copia/albero", "", 200, &a)
	if len(a.Utenti) != 1 || len(a.Dischi) != 1 || a.Dischi[0].Percorso != p.penna || !a.Selezione.Segni[p.pc] || !a.Selezione.Segni[foto] ||
		a.Selezione.Cartella(filepath.Join(p.pc, "AppData")) {
		t.Errorf("albero: %+v", a)
	}

	var e copia.Elenco
	p.chiede(t, "GET", "/api/trasferimento/copia/albero?percorso="+url.QueryEscape(p.pc), "", 200, &e)
	if len(e.Nodi) != 1 || e.Nodi[0].Nome != "Documenti" || e.Sciolti.File != 0 {
		t.Errorf("cartelle del PC: %+v", e)
	}
	p.chiede(t, "GET", "/api/trasferimento/copia/albero?percorso="+url.QueryEscape(filepath.Join(p.pc, "Documenti")), "", 200, &e)
	if len(e.Nodi) != 0 || e.Sciolti.File != 2 || e.Sciolti.Byte != 10 {
		t.Errorf("documenti del PC: %+v", e)
	}

	// Cartella che non si apre: il motivo e, se serve l'amministratore, come fare.
	p.d.Figli = func(dir string) (copia.Elenco, error) {
		return copia.Elenco{}, &os.PathError{Op: "open", Path: dir, Err: erroreProva{syscall.Errno(5), "Accesso negato."}}
	}
	const chiusa = "Windows non la lascia aprire: Accesso negato."
	p.rifiuta(t, "GET", "/api/trasferimento/copia/albero?percorso=x", "", 422,
		chiusa+" Per copiarla riavvia Polaris come amministratore (pulsante in alto).")
	p.amb.Amministratore = true
	p.rifiuta(t, "GET", "/api/trasferimento/copia/albero?percorso=x", "", 422, chiusa)
	p.amb.Amministratore = false
	p.d.Figli = func(dir string) (copia.Elenco, error) {
		return copia.Elenco{}, &os.PathError{Op: "open", Path: dir, Err: erroreProva{syscall.Errno(3), "Impossibile trovare il percorso specificato."}}
	}
	p.rifiuta(t, "GET", "/api/trasferimento/copia/albero?percorso=x", "", 422,
		"Windows non la lascia aprire: Impossibile trovare il percorso specificato.")
}

// erroreProva è un errore di Windows con il testo italiano.
type erroreProva struct {
	syscall.Errno
	testo string
}

func (e erroreProva) Error() string { return e.testo }
func (e erroreProva) Unwrap() error { return e.Errno }

func TestTrasferimentoMisure(t *testing.T) {
	p := trasfServer(t)
	doc := filepath.Join(p.pc, "Documenti")
	var v struct {
		Misure []copia.Conteggio `json:"misure"`
	}
	p.chiede(t, "POST", "/api/trasferimento/copia/misure", jsonDi(t, map[string]any{"percorsi": []string{doc, filepath.Join(p.pc, "manca")}}), 200, &v)
	if len(v.Misure) != 2 || v.Misure[0].Percorso != doc || v.Misure[0].File != 2 || v.Misure[0].Byte != 10 || v.Misure[1].Errore == "" {
		t.Errorf("misure: %+v", v.Misure)
	}
	if b := p.chiede(t, "POST", "/api/trasferimento/copia/misure", `{}`, 200, nil); strings.TrimSpace(b) != `{"misure":[]}` {
		t.Errorf("nessuna misura: %s", b)
	}
	p.chiede(t, "POST", "/api/trasferimento/copia/misure", jsonDi(t, map[string]any{"percorsi": slices.Repeat([]string{doc}, 50)}), 200, nil)
	p.rifiuta(t, "POST", "/api/trasferimento/copia/misure", jsonDi(t, map[string]any{"percorsi": slices.Repeat([]string{doc}, 51)}), 400,
		"richiesta non valida: al massimo 50 cartelle per volta")

	// La pagina che smette di chiedere ferma il conteggio, che può durare minuti.
	ctx, annulla := context.WithCancel(context.Background())
	p.d.Conta = func(c context.Context, dir string) copia.Conteggio {
		annulla()
		aspetta(t, c.Done(), "la fine della richiesta")
		return copia.Conteggio{Percorso: dir}
	}
	req := httptest.NewRequestWithContext(ctx, "POST", "/api/trasferimento/copia/misure", strings.NewReader(`{"percorsi":["x"]}`))
	req.Host = "127.0.0.1:8737"
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Cookie", cookieProva)
	p.h.ServeHTTP(httptest.NewRecorder(), req)
}

func TestTrasferimentoNome(t *testing.T) {
	p := trasfServer(t)
	var v struct{ Nome, Percorso string }
	p.chiede(t, "POST", "/api/trasferimento/copia/nome", jsonDi(t, map[string]string{"unita": p.penna, "nome": "Studio Bertè & C."}), 200, &v)
	if v.Nome != "Studio_Berte_C" || v.Percorso != filepath.Join(p.penna, "SalvaDati_Studio_Berte_C_2026-12-21_1530") {
		t.Errorf("nome %q, percorso %q", v.Nome, v.Percorso)
	}
	// La cartella c'è già: un minuto dopo. Nome vuoto: quello del PC.
	if err := os.Mkdir(filepath.Join(p.penna, "SalvaDati_PC-RECEPTION_2026-12-21_1530"), 0o755); err != nil {
		t.Fatal(err)
	}
	p.chiede(t, "POST", "/api/trasferimento/copia/nome", jsonDi(t, map[string]string{"unita": p.penna, "nome": " "}), 200, &v)
	if v.Nome != "PC-RECEPTION" || filepath.Base(v.Percorso) != "SalvaDati_PC-RECEPTION_2026-12-21_1531" {
		t.Errorf("nome %q, percorso %q", v.Nome, v.Percorso)
	}
}

func TestTrasferimentoImpostazioni(t *testing.T) {
	p := trasfServer(t)
	var v copia.Impostazioni
	p.chiede(t, "GET", "/api/trasferimento/impostazioni", "", 200, &v)
	if v != (copia.Impostazioni{Verifica: "completa"}) {
		t.Errorf("predefinite: %+v", v)
	}
	p.chiede(t, "PUT", "/api/trasferimento/impostazioni", `{"verifica":"rapida","oneDrive":true,"parallelo":99}`, 200, &v)
	want := copia.Impostazioni{Verifica: "rapida", OneDrive: true, Parallelo: 16}
	if v != want {
		t.Errorf("risposta: %+v, voluto %+v", v, want)
	}
	v = copia.Impostazioni{}
	p.chiede(t, "GET", "/api/trasferimento/impostazioni", "", 200, &v)
	if v != want {
		t.Errorf("rilette: %+v, voluto %+v", v, want)
	}
	// La pagina manda solo quello che cambia: il resto resta com'è.
	want.Verifica = "completa"
	p.chiede(t, "PUT", "/api/trasferimento/impostazioni", `{"verifica":"completa"}`, 200, &v)
	if v != want {
		t.Errorf("cambiata solo la verifica: %+v, voluto %+v", v, want)
	}
	p.chiede(t, "PUT", "/api/trasferimento/impostazioni", `[]`, 400, nil)
	p.d.CartellaDati = ""
	p.rifiuta(t, "PUT", "/api/trasferimento/impostazioni", `{}`, 500, "Non sono riuscito a salvare le impostazioni: non trovo la cartella dei dati di Polaris")
}

func TestTrasferimentoApri(t *testing.T) {
	p := trasfServer(t)
	buona := filepath.Join(p.penna, "SalvaDati_PC-RECEPTION_2026-12-20_0910")
	for _, f := range []string{
		filepath.Join(buona, formato.NomeRapporto), filepath.Join(buona, formato.NomeRapportoHTML),
		filepath.Join(buona, "dentro", formato.NomeRapporto), // non è al primo livello
		filepath.Join(p.penna, "Foto", "a.txt"),              // non è una copia
		filepath.Join(p.pc, formato.NomeRapporto),            // non è su un'unità di Unita()
		filepath.Join(p.penna, formato.NomeRapporto),         // la penna stessa non è una copia
	} {
		scriviProva(t, f, "STARNET Polaris 0.14.0 - Rapporto della copia\r\n")
	}
	apri := func(cosa, percorso string) string {
		return jsonDi(t, map[string]string{"cosa": cosa, "percorso": percorso})
	}
	for _, percorso := range []string{"", ".", p.pc, p.penna, filepath.Join(p.penna, "Foto"), filepath.Join(buona, "dentro"),
		buona + "/..", buona + "/../Foto", filepath.Join(buona, formato.NomeRapporto), filepath.Join(p.penna, "manca"), "calc.exe"} {
		for _, cosa := range []string{"copia", "rapporto"} {
			p.rifiuta(t, "POST", "/api/trasferimento/apri", apri(cosa, percorso), 403, "copia non valida")
		}
	}
	p.chiede(t, "POST", "/api/trasferimento/apri", apri("altro", buona), 400, nil)
	if len(p.aperti) != 0 {
		t.Fatalf("aperti senza motivo: %q", p.aperti)
	}

	p.chiede(t, "POST", "/api/trasferimento/apri", apri("copia", buona), 204, nil)
	p.chiede(t, "POST", "/api/trasferimento/apri", apri("rapporto", buona), 204, nil)
	// Le copie di SalvaDati.iso hanno solo il rapporto di testo.
	if err := os.Remove(filepath.Join(buona, formato.NomeRapportoHTML)); err != nil {
		t.Fatal(err)
	}
	p.chiede(t, "POST", "/api/trasferimento/apri", apri("rapporto", buona), 204, nil)
	if want := []string{buona, filepath.Join(buona, formato.NomeRapportoHTML), filepath.Join(buona, formato.NomeRapporto)}; !slices.Equal(p.aperti, want) {
		t.Errorf("aperti %q, voluto %q", p.aperti, want)
	}
	// Copia riconosciuta dalle impronte, senza rapporto.
	if err := os.Rename(filepath.Join(buona, formato.NomeRapporto), filepath.Join(buona, formato.NomeManifesto)); err != nil {
		t.Fatal(err)
	}
	p.rifiuta(t, "POST", "/api/trasferimento/apri", apri("rapporto", buona), 404, "Non lo trovo più: "+filepath.Join(buona, formato.NomeRapporto))
	p.d.Apri = func(string, bool) error { return errors.New("motivo") }
	p.rifiuta(t, "POST", "/api/trasferimento/apri", apri("copia", buona), 500, "Windows non è riuscito ad aprirlo: motivo")
}

func TestTrasferimentoAmministratore(t *testing.T) {
	p := trasfServer(t)
	p.chiede(t, "POST", "/api/trasferimento/amministratore", "", http.StatusNotImplemented, nil)
	esito := error(nil)
	var riavvii, uscite atomic.Int32
	uscito := make(chan struct{}, 1)
	p.d.Riavvia = func() error { riavvii.Add(1); return esito }
	p.d.Esci = func() { uscite.Add(1); uscito <- struct{}{} }
	var info map[string]any
	if p.chiede(t, "GET", "/api/trasferimento", "", 200, &info); info["riavvio"] != true {
		t.Errorf("riavvio possibile: %v", info)
	}

	entra, via := p.ferma(t)
	p.chiede(t, "POST", "/api/trasferimento/copia", p.richiesta(t), 202, nil)
	aspetta(t, entra, "la lettura del primo file")
	p.rifiuta(t, "POST", "/api/trasferimento/amministratore", "", 409, "Aspetta la fine della copia.")
	if riavvii.Load() != 0 {
		t.Error("riavviato con una copia in corso")
	}
	via()
	p.finito(t)

	// Con la richiesta di Windows aperta non parte niente: al «Sì» Polaris si chiude.
	chiesto, risposta := make(chan struct{}, 1), make(chan struct{})
	p.d.Riavvia = func() error { chiesto <- struct{}{}; <-risposta; return sistema.ErrRifiutato }
	var attesa sync.WaitGroup
	attesa.Go(func() { doChiave(t, p.h, "POST", "/api/trasferimento/amministratore", "") })
	aspetta(t, chiesto, "la richiesta di Windows")
	const riapre = "Polaris si sta riaprendo."
	p.rifiuta(t, "POST", "/api/trasferimento/copia", p.richiesta(t), 409, riapre)
	p.rifiuta(t, "POST", "/api/trasferimento/copia/riprova", "", 409, riapre)
	p.rifiuta(t, "POST", "/api/trasferimento/amministratore", "", 409, riapre)
	close(risposta)
	attesa.Wait()
	p.chiede(t, "POST", "/api/trasferimento/copia/riprova", "", 202, nil) // detto «No», si torna a copiare
	p.finito(t)
	p.d.Riavvia = func() error { riavvii.Add(1); return esito }

	esito = sistema.ErrRifiutato
	if b := p.chiede(t, "POST", "/api/trasferimento/amministratore", "", 200, nil); strings.TrimSpace(b) != `{"riavvio":false}` {
		t.Errorf("Windows rifiuta: %s", b)
	}
	esito = errors.New("motivo")
	p.rifiuta(t, "POST", "/api/trasferimento/amministratore", "", 500, "Windows non è riuscito ad aprirlo: motivo")
	time.Sleep(600 * time.Millisecond) // più dell'attesa prima di Esci
	if uscite.Load() != 0 {
		t.Fatal("Polaris si è chiuso senza essere ripartito")
	}

	esito = nil
	if b := p.chiede(t, "POST", "/api/trasferimento/amministratore", "", 200, nil); strings.TrimSpace(b) != `{"riavvio":true}` {
		t.Errorf("riavviato: %s", b)
	}
	if uscite.Load() != 0 {
		t.Error("Polaris si è chiuso prima di rispondere alla pagina")
	}
	aspetta(t, uscito, "la chiusura di Polaris")
}

// Alla chiusura della finestra la copia si ferma con il suo rapporto; se non ci riesce, Polaris si chiude lo stesso.
func TestChiudiTrasferimento(t *testing.T) {
	p := trasfServer(t)
	entra, via := p.ferma(t)
	p.chiede(t, "POST", "/api/trasferimento/copia", p.richiesta(t), 202, nil)
	aspetta(t, entra, "la lettura del primo file")
	inizio := time.Now()
	p.s.ChiudiTrasferimento(30 * time.Millisecond)
	if d := time.Since(inizio); d < 30*time.Millisecond || d > 5*time.Second {
		t.Errorf("chiusura con la copia bloccata: %v", d)
	}
	if l := p.lavoro(t); !l.InCorso {
		t.Error("la copia bloccata risulta finita")
	}
	via()
	p.s.ChiudiTrasferimento(20 * time.Second)
	if l := p.lavoro(t); l.InCorso || l.Stato.Esito == nil || l.Stato.Esito.Stato != formato.StatoInterrotta {
		t.Errorf("dopo la chiusura: %+v", l)
	}
}

// fuoriNiente controlla che le API delle altre pagine non dicano niente di quello che sa il trasferimento.
func (p *trasfProva) fuoriNiente(t *testing.T, segreti ...string) {
	t.Helper()
	for _, url := range []string{"/api/info", "/api/scan", "/api/progress", "/api/inventory", "/api/inventario", "/api/bench", "/api/space",
		"/api/tools", "/api/reach", "/api/certs", "/api/wifi/survey", "/api/speedtest", "/api/defender"} {
		corpo := doChiave(t, p.h, "GET", url, "").Body.String()
		for _, x := range segreti {
			if strings.Contains(corpo, x) {
				t.Errorf("%s contiene %q", url, x)
			}
		}
	}
}

func TestTrasferimentoPrivacy(t *testing.T) {
	p := trasfServer(t)
	analisiFinta(t, p.s, scanMinimo("2026-12-21T10:00:00Z"))
	p.chiede(t, "POST", "/api/trasferimento/copia", p.richiesta(t), 202, nil)
	copiata := p.finito(t).Stato.Cartella
	if copiata == "" {
		t.Fatal("copia non riuscita")
	}
	p.fuoriNiente(t, "SalvaDati_", filepath.Base(p.penna), "uno.txt", "PC-RECEPTION")
	if corpo := do(t, p.h, "GET", "/api/scan", nil).Body.String(); !strings.Contains(corpo, "2026-12-21T10:00:00Z") {
		t.Errorf("/api/scan non ha l'analisi: %s", corpo)
	}
}
