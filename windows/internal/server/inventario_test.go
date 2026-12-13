package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"lanterna/internal/asset"
	"lanterna/internal/inventario"
)

const uuidFinto = "4C4C4544-0042-3510-8051-B4C04F4A3732"

// idFinto è l'identificativo che il server dà al PC finto.
const idFinto = "PC-RECEPTION_uuid-" + uuidFinto

// pcFinto: dati del PC con seriale, UUID e nome utente, che vanno solo nei
// file dell'inventario e mai nello Scan.
func pcFinto() *asset.Asset {
	return &asset.Asset{Utente: `CLINICA\anna`, NomeComputer: "PC-RECEPTION", Descrizione: "Banco accettazione",
		Produttore: "Dell Inc.", Modello: "OptiPlex 7090", Seriale: "SN-SEGRETO-123", UUID: uuidFinto}
}

// invServer è un server con la cartella Inventario in una cartella
// temporanea e una lettura finta dei dati del PC, che conta le chiamate.
func invServer(t *testing.T) (*Server, *atomic.Int32) {
	t.Helper()
	s := newServer()
	s.InventarioDir = filepath.Join(t.TempDir(), "Inventario")
	var n atomic.Int32
	s.Asset = func(ctx context.Context) (*asset.Asset, error) {
		n.Add(1)
		if _, ok := ctx.Deadline(); !ok {
			return nil, errors.New("lettura senza tempo massimo")
		}
		return pcFinto(), nil
	}
	return s, &n
}

func statoInv(t *testing.T, h http.Handler) inventario.Stato {
	t.Helper()
	r := do(t, h, "GET", "/api/inventario", nil)
	var st inventario.Stato
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &st) != nil {
		t.Fatalf("GET /api/inventario: %d %s", r.Code, r.Body)
	}
	return st
}

func creaInv(t *testing.T, h http.Handler) {
	t.Helper()
	if r := doBody(t, h, "POST", "/api/inventario", "application/json", `{"struttura":"Clinica Rossi"}`); r.Code != 200 {
		t.Fatalf("creazione: %d %s", r.Code, r.Body)
	}
}

// entro fa la richiesta e fallisce se non risponde in fretta (per esempio
// perché qualcuno tiene s.mu).
func entro(t *testing.T, h http.Handler, method, url string) *httptest.ResponseRecorder {
	t.Helper()
	ch := make(chan *httptest.ResponseRecorder, 1)
	go func() {
		req := httptest.NewRequest(method, url, nil)
		req.Host = "127.0.0.1:8737"
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		ch <- rec
	}()
	select {
	case r := <-ch:
		return r
	case <-time.After(5 * time.Second):
		t.Fatalf("%s %s bloccata", method, url)
		return nil
	}
}

func TestInventarioNonDisponibile(t *testing.T) {
	solo, _ := invServer(t)
	solo.Asset = nil
	for _, s := range []*Server{newServer(), solo} {
		h := s.Handler()
		if r := do(t, h, "GET", "/api/inventario", nil); r.Code != http.StatusNotImplemented {
			t.Fatalf("GET senza inventario tecnico: %d", r.Code)
		}
		for _, c := range []struct{ method, url, body string }{
			{"POST", "/api/inventario", `{"struttura":"Clinica Rossi"}`},
			{"POST", "/api/inventario/salva", ""},
			{"PUT", "/api/inventario/nomi", `{"id":"x","nome":"x"}`},
			{"POST", "/api/inventario/excel", ""},
		} {
			if r := doBody(t, h, c.method, c.url, "application/json", c.body); r.Code != http.StatusNotImplemented {
				t.Fatalf("%s %s senza inventario tecnico: %d", c.method, c.url, r.Code)
			}
		}
	}
	if _, err := os.Stat(solo.InventarioDir); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("cartella creata senza inventario tecnico: %v", err)
	}
}

func TestInventarioAPI(t *testing.T) {
	s, n := invServer(t)
	h := s.Handler()
	dir := s.InventarioDir

	r := do(t, h, "GET", "/api/inventario", nil)
	if r.Code != 200 || !strings.Contains(r.Body.String(), `"pc":[]`) {
		t.Fatalf("stato iniziale: %d %s", r.Code, r.Body)
	}
	if st := statoInv(t, h); st.Attivo || st.Cartella != dir || st.Corrente.Stato != inventario.StatoAssente {
		t.Fatalf("stato iniziale: %+v", st)
	}
	// Senza inventario non si salva, non si fa l'Excel e non si cambiano nomi.
	for _, c := range []struct{ method, url, body string }{
		{"POST", "/api/inventario/salva", ""},
		{"POST", "/api/inventario/excel", ""},
		{"PUT", "/api/inventario/nomi", `{"id":"` + idFinto + `","nome":"Reception 1"}`},
	} {
		if r := doBody(t, h, c.method, c.url, "application/json", c.body); r.Code != http.StatusConflict || !strings.Contains(r.Body.String(), "nessun inventario aperto") {
			t.Fatalf("%s %s senza inventario: %d %s", c.method, c.url, r.Code, r.Body)
		}
	}

	// Creazione.
	if r := doBody(t, h, "POST", "/api/inventario", "text/plain", `{"struttura":"Clinica Rossi"}`); r.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("corpo non JSON: %d", r.Code)
	}
	for _, body := range []string{`{"struttura":"   "}`, `{"struttura":"Clinica\u0007Rossi"}`, `{"struttura":"` + strings.Repeat("a", 81) + `"}`, `{`} {
		if r := doBody(t, h, "POST", "/api/inventario", "application/json", body); r.Code != http.StatusBadRequest || !strings.Contains(r.Body.String(), `"error"`) {
			t.Fatalf("struttura %s: %d %s", body, r.Code, r.Body)
		}
	}
	r = doBody(t, h, "POST", "/api/inventario", "application/json", `{"struttura":"  Clinica   Rossi "}`)
	var st inventario.Stato
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &st) != nil || !st.Attivo || st.Struttura != "Clinica Rossi" || st.Creato == "" || len(st.PC) != 0 {
		t.Fatalf("creazione: %d %s", r.Code, r.Body)
	}
	if r := doBody(t, h, "POST", "/api/inventario", "application/json", `{"struttura":"Altra"}`); r.Code != http.StatusConflict {
		t.Fatalf("seconda creazione: %d %s", r.Code, r.Body)
	}
	if n.Load() != 0 {
		t.Fatal("senza un'analisi finita, la creazione non deve leggere i dati del PC")
	}

	// Salvataggio a mano, senza analisi.
	if r := doBody(t, h, "POST", "/api/inventario/salva", "", ""); r.Code != http.StatusAccepted {
		t.Fatalf("salva: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
	st = statoInv(t, h)
	if c := st.Corrente; c.Stato != inventario.StatoSalvato || c.ID != idFinto || c.Salvato == "" || c.Errore != "" {
		t.Fatalf("corrente: %+v", c)
	}
	if len(st.PC) != 1 {
		t.Fatalf("PC: %+v", st.PC)
	}
	if p := st.PC[0]; p.ID != idFinto || !p.Corrente || p.Nome != "Banco accettazione" || p.Seriale != "SN-SEGRETO-123" ||
		p.UtenteRilevato != `CLINICA\anna` || p.Utente != "" || p.Modello != "OptiPlex 7090" || p.Salvato != st.Corrente.Salvato {
		t.Fatalf("riga del PC: %+v", p)
	}
	b, err := os.ReadFile(filepath.Join(dir, "PC", idFinto+".json"))
	if err != nil || strings.Contains(string(b), `"scan"`) || !strings.Contains(string(b), `"polaris":"t"`) {
		t.Fatalf("file del PC senza analisi: %v %s", err, b)
	}

	// Nomi.
	nomi := func(body string) *httptest.ResponseRecorder {
		return doBody(t, h, "PUT", "/api/inventario/nomi", "application/json", body)
	}
	if r := doBody(t, h, "PUT", "/api/inventario/nomi", "text/plain", `{"id":"`+idFinto+`","nome":"X"}`); r.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("nomi non JSON: %d", r.Code)
	}
	for body, msg := range map[string]string{
		`{"id":"` + idFinto + `","nome":" "}`:                                            "nome della postazione",
		`{"id":"` + idFinto + `","nome":"Reception\u00071"}`:                             "caratteri non validi",
		`{"id":"` + idFinto + `","nome":"` + strings.Repeat("a", 41) + `"}`:              "al massimo 40",
		`{"id":"` + idFinto + `","nome":"R","stanza":"` + strings.Repeat("b", 41) + `"}`: "al massimo 40",
		`{"id":"` + idFinto + `","nome":"R","utente":"` + strings.Repeat("c", 65) + `"}`: "al massimo 64",
		`{"id":"` + idFinto + `","nome":"R","note":"` + strings.Repeat("d", 501) + `"}`:  "al massimo 500",
		`{"id":"` + idFinto + `","nome":"R","note":"a\u0000b"}`:                          "caratteri non validi",
		`{"id":"` + idFinto + `","nome":"R","note":"riga 1\nriga 2"}`:                    "caratteri non validi",
	} {
		if r := nomi(body); r.Code != http.StatusBadRequest || !strings.Contains(r.Body.String(), msg) {
			t.Fatalf("nomi %s: %d %s", body, r.Code, r.Body)
		}
	}
	for _, id := range []string{"sconosciuto", "../inventario", `..\\inventario`, "PC/" + idFinto, idFinto + ".json", "", strings.ToLower(idFinto)} {
		if r := nomi(`{"id":"` + id + `","nome":"Reception 1"}`); r.Code != http.StatusNotFound {
			t.Fatalf("id %q: %d %s", id, r.Code, r.Body)
		}
	}
	r = nomi(`{"id":"` + idFinto + `","nome":"  Reception   1 ","stanza":"Ingresso","utente":"","note":"Stampa  le ricette ogni mattina"}`)
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &st) != nil || len(st.PC) != 1 {
		t.Fatalf("nomi: %d %s", r.Code, r.Body)
	}
	if p := st.PC[0]; p.Nome != "Reception 1" || p.Stanza != "Ingresso" || p.Utente != "" || p.UtenteRilevato != `CLINICA\anna` ||
		p.Note != "Stampa  le ricette ogni mattina" || !p.Corrente {
		t.Fatalf("nomi salvati: %+v", p)
	}
	if r := nomi(`{"id":"` + idFinto + `","nome":"Reception 1","utente":"Dott.ssa Bianchi"}`); r.Code != 200 || statoInv(t, h).PC[0].Utente != "Dott.ssa Bianchi" {
		t.Fatalf("utente scritto dal tecnico: %d %s", r.Code, r.Body)
	}

	// Excel.
	r = doBody(t, h, "POST", "/api/inventario/excel", "", "")
	var x struct {
		File string `json:"file"`
	}
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &x) != nil || x.File != filepath.Join(dir, "Inventario.xlsx") {
		t.Fatalf("excel: %d %s", r.Code, r.Body)
	}
	if fi, err := os.Stat(x.File); err != nil || fi.Size() == 0 {
		t.Fatalf("file Excel: %v", err)
	}
	if r := doBody(t, h, "POST", "/api/inventario/excel", "", ""); r.Code != 200 {
		t.Fatalf("secondo Excel: %d %s", r.Code, r.Body)
	}
	if _, err := os.Stat(filepath.Join(dir, "Inventario (precedente).xlsx")); err != nil {
		t.Fatalf("copia precedente: %v", err)
	}
	// Excel tiene aperto il file: qui lo finge una cartella con il nome della copia.
	os.Remove(filepath.Join(dir, "Inventario (precedente).xlsx"))
	if err := os.Mkdir(filepath.Join(dir, "Inventario (precedente).xlsx"), 0o755); err != nil {
		t.Fatal(err)
	}
	if r := doBody(t, h, "POST", "/api/inventario/excel", "", ""); r.Code != http.StatusConflict || !strings.Contains(r.Body.String(), "chiudi Excel e riprova") {
		t.Fatalf("Excel aperto: %d %s", r.Code, r.Body)
	}

	for _, d := range []string{dir, filepath.Join(dir, "PC")} {
		voci, _ := os.ReadDir(d)
		for _, v := range voci {
			if strings.HasPrefix(v.Name(), ".tmp-") {
				t.Fatalf("file temporaneo rimasto: %s", filepath.Join(d, v.Name()))
			}
		}
	}
}

// La cartella non scrivibile dà un messaggio che dice cosa fare.
func TestInventarioNonScrivibile(t *testing.T) {
	s, _ := invServer(t)
	file := filepath.Join(t.TempDir(), "file")
	if err := os.WriteFile(file, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	s.InventarioDir = filepath.Join(file, "Inventario")
	r := doBody(t, s.Handler(), "POST", "/api/inventario", "application/json", `{"struttura":"Clinica Rossi"}`)
	if r.Code != http.StatusUnprocessableEntity || !strings.Contains(r.Body.String(), "copia la cartella di Polaris sulla penna o in Documenti") {
		t.Fatalf("cartella non scrivibile: %d %s", r.Code, r.Body)
	}
}

// Le API dell'inventario hanno le stesse protezioni di Host e Origin delle altre.
func TestInventarioGuard(t *testing.T) {
	s, n := invServer(t)
	h := s.Handler()
	evil := map[string]string{"Origin": "https://evil.example", "Content-Type": "application/json"}
	for _, c := range []struct {
		method, url string
		hdr         map[string]string
	}{
		{"POST", "/api/inventario", evil},
		{"POST", "/api/inventario/salva", evil},
		{"PUT", "/api/inventario/nomi", evil},
		{"POST", "/api/inventario/excel", evil},
		{"GET", "/api/inventario", map[string]string{"Host": "evil.example:8737"}},
		{"POST", "/api/inventario", map[string]string{"Host": "evil.example:8737"}},
		{"GET", "/api/inventario", map[string]string{"Sec-Fetch-Site": "cross-site"}},
		{"POST", "/api/inventario/salva", map[string]string{"Sec-Fetch-Site": "cross-site"}},
	} {
		if r := do(t, h, c.method, c.url, c.hdr); r.Code != http.StatusForbidden {
			t.Fatalf("%s %s %v: %d", c.method, c.url, c.hdr, r.Code)
		}
	}
	if inventario.Attivo(s.InventarioDir) || n.Load() != 0 {
		t.Fatal("una richiesta rifiutata ha toccato l'inventario")
	}
}

// A fine analisi il PC si salva da solo con l'analisi, che resta senza
// seriali e nome utente.
func TestInventarioDopoAnalisi(t *testing.T) {
	s, n := invServer(t)
	h := s.Handler()
	creaInv(t, h)
	if r := do(t, h, "POST", "/api/scan", map[string]string{"Origin": "http://127.0.0.1:8737"}); r.Code != 202 {
		t.Fatalf("avvio: %d %s", r.Code, r.Body)
	}
	s.Wait()
	s.WaitInventario()
	if n.Load() != 1 {
		t.Fatalf("letture dei dati del PC: %d", n.Load())
	}
	if c := statoInv(t, h).Corrente; c.Stato != inventario.StatoSalvato || c.ID != idFinto {
		t.Fatalf("corrente: %+v", c)
	}
	r := do(t, h, "GET", "/api/scan", nil)
	if r.Code != 200 {
		t.Fatalf("scan: %d", r.Code)
	}
	for _, segreto := range []string{"SN-SEGRETO-123", uuidFinto, "anna", `"asset"`, "Banco accettazione"} {
		if strings.Contains(strings.ToLower(r.Body.String()), strings.ToLower(segreto)) {
			t.Fatalf("lo Scan contiene %q", segreto)
		}
	}
	b, err := os.ReadFile(filepath.Join(s.InventarioDir, "PC", idFinto+".json"))
	if err != nil {
		t.Fatal(err)
	}
	var f struct {
		Asset *asset.Asset    `json:"asset"`
		Scan  json.RawMessage `json:"scan"`
	}
	if err := json.Unmarshal(b, &f); err != nil || f.Asset == nil || f.Asset.Seriale != "SN-SEGRETO-123" {
		t.Fatalf("file del PC: %v %s", err, b)
	}
	var nelFile, ultima any
	if json.Unmarshal(f.Scan, &nelFile) != nil || json.Unmarshal(r.Body.Bytes(), &ultima) != nil || !reflect.DeepEqual(nelFile, ultima) {
		t.Fatal("nel file del PC manca l'analisi appena finita")
	}
}

// Senza inventario aperto l'analisi non legge i dati del PC e non scrive niente.
func TestInventarioNonAttivo(t *testing.T) {
	s, n := invServer(t)
	h := s.Handler()
	if !s.Start() {
		t.Fatal("analisi non partita")
	}
	s.Wait()
	s.WaitInventario()
	if n.Load() != 0 {
		t.Fatalf("dati del PC letti senza inventario: %d", n.Load())
	}
	if st := statoInv(t, h); st.Attivo || st.Corrente.Stato != inventario.StatoAssente {
		t.Fatalf("stato: %+v", st)
	}
	if _, err := os.Stat(s.InventarioDir); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("cartella creata senza inventario: %v", err)
	}
}

// Mentre legge i dati del PC il salvataggio è «in corso» e il server non è
// bloccato; una richiesta arrivata nel frattempo rifà il salvataggio dopo.
func TestInventarioInCorso(t *testing.T) {
	s, _ := invServer(t)
	h := s.Handler()
	creaInv(t, h)
	var n atomic.Int32
	entrato, sblocca := make(chan struct{}), make(chan struct{})
	var una sync.Once
	s.Asset = func(ctx context.Context) (*asset.Asset, error) {
		n.Add(1)
		una.Do(func() { close(entrato) })
		select {
		case <-sblocca:
		case <-ctx.Done():
			return nil, ctx.Err()
		}
		return pcFinto(), nil
	}
	if !s.Start() {
		t.Fatal("analisi non partita")
	}
	s.Wait()
	select {
	case <-entrato:
	case <-time.After(5 * time.Second):
		t.Fatal("salvataggio non partito dopo l'analisi")
	}
	if c := statoInv(t, h).Corrente; c.Stato != inventario.StatoInCorso {
		t.Fatalf("corrente durante la lettura: %+v", c)
	}
	for _, url := range []string{"/api/scan", "/api/progress"} {
		if r := entro(t, h, "GET", url); r.Code != 200 {
			t.Fatalf("GET %s durante il salvataggio: %d", url, r.Code)
		}
	}
	if r := doBody(t, h, "POST", "/api/inventario/salva", "", ""); r.Code != http.StatusAccepted {
		t.Fatalf("salva durante il salvataggio: %d", r.Code)
	}
	close(sblocca)
	s.WaitInventario()
	if n.Load() != 2 {
		t.Fatalf("letture dei dati del PC: %d, attese 2", n.Load())
	}
	if c := statoInv(t, h).Corrente; c.Stato != inventario.StatoSalvato || c.ID != idFinto {
		t.Fatalf("corrente: %+v", c)
	}
}

// Subito dopo la risposta 202 lo stato è già «in corso», anche dopo un
// salvataggio riuscito: la barra non deve dire «Salvato» per quello di prima.
func TestInventarioInCorsoSubito(t *testing.T) {
	s, _ := invServer(t)
	h := s.Handler()
	creaInv(t, h)
	doBody(t, h, "POST", "/api/inventario/salva", "", "")
	s.WaitInventario()
	if c := statoInv(t, h).Corrente; c.Stato != inventario.StatoSalvato {
		t.Fatalf("primo salvataggio: %+v", c)
	}
	sblocca := make(chan struct{})
	s.Asset = func(ctx context.Context) (*asset.Asset, error) {
		select {
		case <-sblocca:
		case <-ctx.Done():
			return nil, ctx.Err()
		}
		return pcFinto(), nil
	}
	// Il secondo arriva mentre il primo legge ancora i dati del PC.
	for range 2 {
		if r := doBody(t, h, "POST", "/api/inventario/salva", "", ""); r.Code != http.StatusAccepted {
			t.Fatalf("salva: %d", r.Code)
		}
		if c := statoInv(t, h).Corrente; c.Stato != inventario.StatoInCorso || c.ID != idFinto {
			t.Fatalf("subito dopo la risposta: %+v", c)
		}
	}
	close(sblocca)
	s.WaitInventario()
	if c := statoInv(t, h).Corrente; c.Stato != inventario.StatoSalvato || c.ID != idFinto {
		t.Fatalf("alla fine: %+v", c)
	}
}

// Se l'analisi è già finita quando si crea l'inventario (sul primo PC Polaris
// la fa da solo all'avvio), il PC si salva subito, con quell'analisi.
func TestInventarioCreatoDopoAnalisi(t *testing.T) {
	s, n := invServer(t)
	h := s.Handler()
	if !s.Start() {
		t.Fatal("analisi non partita")
	}
	s.Wait()
	s.WaitInventario()
	if n.Load() != 0 {
		t.Fatalf("dati del PC letti senza inventario: %d", n.Load())
	}
	sblocca := make(chan struct{})
	s.Asset = func(ctx context.Context) (*asset.Asset, error) {
		n.Add(1)
		select {
		case <-sblocca:
		case <-ctx.Done():
			return nil, ctx.Err()
		}
		return pcFinto(), nil
	}
	r := doBody(t, h, "POST", "/api/inventario", "application/json", `{"struttura":"Clinica Rossi"}`)
	var st inventario.Stato
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &st) != nil || !st.Attivo || st.Corrente.Stato != inventario.StatoInCorso {
		t.Fatalf("creazione dopo l'analisi: %d %s", r.Code, r.Body)
	}
	close(sblocca)
	s.WaitInventario()
	if c := statoInv(t, h).Corrente; c.Stato != inventario.StatoSalvato || c.ID != idFinto || n.Load() != 1 {
		t.Fatalf("corrente: %+v, letture dei dati del PC: %d", c, n.Load())
	}
	b, err := os.ReadFile(filepath.Join(s.InventarioDir, "PC", idFinto+".json"))
	if err != nil || !strings.Contains(string(b), `"scan":{`) {
		t.Fatalf("file del PC senza l'analisi: %v %s", err, b)
	}
}

// Una lettura dei dati del PC fallita, scaduta o andata in panico diventa uno
// stato «errore» con il messaggio, senza file del PC.
func TestInventarioErroreLettura(t *testing.T) {
	for _, c := range []struct {
		err   error
		panic bool
		msg   string
	}{
		{err: errors.New("WMI non risponde"), msg: "dati del PC non letti: WMI non risponde"},
		{err: context.DeadlineExceeded, msg: "tempo massimo superato"},
		{panic: true, msg: "errore interno"},
	} {
		s, _ := invServer(t)
		h := s.Handler()
		creaInv(t, h)
		s.Asset = func(context.Context) (*asset.Asset, error) {
			if c.panic {
				panic("prova")
			}
			return nil, c.err
		}
		if r := doBody(t, h, "POST", "/api/inventario/salva", "", ""); r.Code != http.StatusAccepted {
			t.Fatalf("salva: %d", r.Code)
		}
		s.WaitInventario()
		st := statoInv(t, h)
		if st.Corrente.Stato != inventario.StatoErrore || !strings.Contains(st.Corrente.Errore, c.msg) || len(st.PC) != 0 {
			t.Fatalf("%s: %+v", c.msg, st)
		}
		// Dopo l'errore si può riprovare.
		s.Asset = func(context.Context) (*asset.Asset, error) { return pcFinto(), nil }
		doBody(t, h, "POST", "/api/inventario/salva", "", "")
		s.WaitInventario()
		if c := statoInv(t, h).Corrente; c.Stato != inventario.StatoSalvato || c.Errore != "" {
			t.Fatalf("nuovo tentativo: %+v", c)
		}
	}
}
