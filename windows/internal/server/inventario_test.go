package server

import (
	"archive/zip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"lanterna/internal/asset"
	"lanterna/internal/engine"
	"lanterna/internal/inventario"
	"lanterna/internal/scan"
)

const uuidFinto = "4C4C4544-0042-3510-8051-B4C04F4A3732"

// idFinto è l'identificativo che l'inventario dà al PC finto.
const idFinto = "PC-RECEPTION_uuid-" + uuidFinto

// pcFinto: dati del PC con seriale, UUID e nome utente, che vanno solo nei
// file dell'inventario e mai nello Scan.
func pcFinto() *asset.Asset {
	return &asset.Asset{Utente: `CLINICA\anna`, NomeComputer: "PC-RECEPTION", Descrizione: "Banco accettazione",
		Produttore: "Dell Inc.", Modello: "OptiPlex 7090", Seriale: "SN-SEGRETO-123", UUID: uuidFinto}
}

// invServer è un server con la cartella Inventario in una cartella
// temporanea (non creata) e una lettura finta dei dati del PC, che conta le
// chiamate.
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

// motoreProva è il motore vero, caricato una volta per tutti i test.
var motoreProva = sync.OnceValues(func() (*engine.Engine, error) {
	src, err := os.ReadFile("../../../core/dist-engine/engine.js")
	if err != nil {
		return nil, err
	}
	return engine.Load(src)
})

// conMotore dà al server il motore vero; senza engine.js il test si salta.
func conMotore(t *testing.T, s *Server) {
	t.Helper()
	e, err := motoreProva()
	if errors.Is(err, fs.ErrNotExist) {
		t.Skip("core/dist-engine/engine.js mancante: esegui npm run build in core/")
	}
	if err != nil {
		t.Fatal(err)
	}
	s.Motore = func() (inventario.Motore, error) { return e, nil }
}

// analisiFinta fa finire un'analisi con lo Scan sc, come la fine di
// startScan; dà agent.startedAt.
func analisiFinta(t *testing.T, s *Server, sc []byte) string {
	t.Helper()
	var v struct {
		Agent struct {
			StartedAt string `json:"startedAt"`
		} `json:"agent"`
	}
	if err := json.Unmarshal(sc, &v); err != nil || v.Agent.StartedAt == "" {
		t.Fatalf("Scan di prova senza agent.startedAt: %v", err)
	}
	s.mu.Lock()
	s.last = sc
	s.analisiFinita(v.Agent.StartedAt)
	s.mu.Unlock()
	return v.Agent.StartedAt
}

// scanMinimo è uno Scan con la sola ora d'inizio.
func scanMinimo(inizio string) []byte {
	return []byte(`{"schema":1,"agent":{"name":"STARNET Polaris","startedAt":"` + inizio + `"}}`)
}

func clinica(t *testing.T) []byte {
	t.Helper()
	b, err := os.ReadFile("../engine/testdata/clinica.json")
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func jsonDi(t *testing.T, v any) string {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func statoInv(t *testing.T, h http.Handler) statoInventario {
	t.Helper()
	r := do(t, h, "GET", "/api/inventario", nil)
	var st statoInventario
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &st) != nil {
		t.Fatalf("GET /api/inventario: %d %s", r.Code, r.Body)
	}
	return st
}

// scegli manda la scelta della struttura e vuole 200.
func scegli(t *testing.T, h http.Handler, body string) statoInventario {
	t.Helper()
	r := doBody(t, h, "POST", "/api/inventario/struttura", "application/json", body)
	var st statoInventario
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &st) != nil {
		t.Fatalf("scelta %s: %d %s", body, r.Code, r.Body)
	}
	return st
}

func controllo(t *testing.T, h http.Handler) controlloInventario {
	t.Helper()
	r := do(t, h, "GET", "/api/inventario/controllo", nil)
	var c controlloInventario
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &c) != nil {
		t.Fatalf("controllo: %d %s", r.Code, r.Body)
	}
	return c
}

// okDialogo è il corpo di POST salva come lo manda il dialogo.
type okDialogo struct {
	Analisi     string          `json:"analisi"`
	Esito       string          `json:"esito"`
	Altro       string          `json:"altro"`
	Sostituisci bool            `json:"sostituisci"`
	Nomi        inventario.Nomi `json:"nomi"`
}

func salva(t *testing.T, h http.Handler, ok okDialogo) *httptest.ResponseRecorder {
	t.Helper()
	return doBody(t, h, "POST", "/api/inventario/salva", "application/json", jsonDi(t, ok))
}

// fileIn dà i file (non le cartelle) sotto dir, relativi a dir.
func fileIn(t *testing.T, dir string) []string {
	t.Helper()
	var out []string
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !d.IsDir() {
			rel, _ := filepath.Rel(dir, p)
			out = append(out, filepath.ToSlash(rel))
		}
		return nil
	})
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		t.Fatal(err)
	}
	return out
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

// aspetta attende ch, al massimo 10 secondi.
func aspetta(t *testing.T, ch <-chan struct{}, cosa string) {
	t.Helper()
	select {
	case <-ch:
	case <-time.After(10 * time.Second):
		t.Fatalf("%s: attesa troppo lunga", cosa)
	}
}

// nelExcel dice se un foglio o le stringhe dell'Excel contengono testo.
func nelExcel(t *testing.T, file, testo string) bool {
	t.Helper()
	z, err := zip.OpenReader(file)
	if err != nil {
		t.Fatal(err)
	}
	defer z.Close()
	for _, f := range z.File {
		if !strings.HasPrefix(f.Name, "xl/") || !strings.HasSuffix(f.Name, ".xml") {
			continue
		}
		r, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		b, err := io.ReadAll(r)
		r.Close()
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(b), testo) {
			return true
		}
	}
	return false
}

// rotteInventario sono tutte le rotte dell'inventario tecnico, con un corpo valido.
var rotteInventario = []struct{ method, url, body string }{
	{"GET", "/api/inventario", ""},
	{"POST", "/api/inventario/struttura", `{"nuova":"Clinica Rossi"}`},
	{"GET", "/api/inventario/controllo", ""},
	{"POST", "/api/inventario/lettura", `{}`},
	{"POST", "/api/inventario/salva", `{"analisi":"x","esito":"nuovo"}`},
	{"PUT", "/api/inventario/nomi", `{"modifiche":[{"id":"x","nome":"x"}]}`},
	{"PUT", "/api/inventario/sospesi", `{"sospesi":true}`},
	{"POST", "/api/inventario/excel", `{}`},
	{"POST", "/api/inventario/rete/anteprima", `{"sottorete":"192.168.1.0/24","inizio":"x"}`},
	{"POST", "/api/inventario/rete/salva", `{"sottorete":"192.168.1.0/24","inizio":"x"}`},
	{"GET", "/api/inventario/rete", ""},
}

func TestInventarioNonDisponibile(t *testing.T) {
	solo, n := invServer(t)
	solo.Asset = nil
	for _, s := range []*Server{newServer(), solo} {
		h := s.Handler()
		for _, c := range rotteInventario {
			if r := doBody(t, h, c.method, c.url, "application/json", c.body); r.Code != http.StatusNotImplemented {
				t.Fatalf("%s %s senza inventario tecnico: %d", c.method, c.url, r.Code)
			}
		}
	}
	if _, err := os.Stat(solo.InventarioDir); !errors.Is(err, os.ErrNotExist) || n.Load() != 0 {
		t.Fatalf("inventario toccato senza inventario tecnico: %v, letture %d", err, n.Load())
	}
}

// Il dialogo della scelta compare solo con la cartella Inventario e fino alla
// prima scelta; «Nuova struttura» rifiuta un nome già usato.
func TestInventarioScelta(t *testing.T) {
	s, n := invServer(t)
	h := s.Handler()
	if st := statoInv(t, h); st.Esiste || st.DaScegliere || st.Scelta != nil || st.Strutture == nil || st.Corrente.Lettura != letturaFerma || st.Excel.Stato != excelNessuno {
		t.Fatalf("senza cartella: %+v", st)
	}
	if err := os.Mkdir(s.InventarioDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if st := statoInv(t, h); !st.Esiste || !st.DaScegliere {
		t.Fatalf("con la cartella: %+v", st)
	}
	analisiFinta(t, s, scanMinimo("2026-12-20T09:00:00Z"))
	if st := scegli(t, h, `{"nessuna":true}`); st.DaScegliere || st.Scelta != nil {
		t.Fatalf("dopo «nessuna»: %+v", st)
	}
	s.WaitInventario()
	if n.Load() != 0 || statoInv(t, h).Corrente.Lettura != letturaFerma {
		t.Fatalf("con «nessuna» i dati del PC non si leggono: %d letture", n.Load())
	}
	r := doBody(t, h, "POST", "/api/inventario/struttura", "application/json", `{"id":"Clinica Bianchi"}`)
	if r.Code != http.StatusNotFound {
		t.Fatalf("struttura sconosciuta: %d %s", r.Code, r.Body)
	}
	if r := doBody(t, h, "POST", "/api/inventario/struttura", "application/json", `{}`); r.Code != http.StatusBadRequest {
		t.Fatalf("scelta vuota: %d %s", r.Code, r.Body)
	}
	st := scegli(t, h, `{"nuova":"Clinica Rossi"}`)
	if st.Scelta == nil || st.Scelta.Nome != "Clinica Rossi" || len(st.Strutture) != 1 || st.DaScegliere {
		t.Fatalf("nuova struttura: %+v", st)
	}
	r = doBody(t, h, "POST", "/api/inventario/struttura", "application/json", `{"nuova":"Clinica Rossi"}`)
	if r.Code != http.StatusBadRequest || !strings.Contains(r.Body.String(), "C'è già la struttura") {
		t.Fatalf("struttura doppia: %d %s", r.Code, r.Body)
	}
	if st := scegli(t, h, jsonDi(t, map[string]string{"id": st.Scelta.ID})); st.Scelta == nil || st.Scelta.Nome != "Clinica Rossi" {
		t.Fatalf("scelta per id: %+v", st)
	}
	// La scelta con un'analisi già finita avvia la lettura, una volta sola.
	s.WaitInventario()
	scegli(t, h, `{"id":"Clinica Rossi"}`)
	s.WaitInventario()
	if n.Load() != 1 || statoInv(t, h).Corrente.Lettura != letturaPronta {
		t.Fatalf("lettura dopo la scelta: %d letture", n.Load())
	}
}

// Durante un'analisi la scelta non avvia la lettura: la avvia la fine
// dell'analisi, che a fine giro misura il carico del processore.
func TestInventarioDuranteAnalisi(t *testing.T) {
	s, n := invServer(t)
	h := s.Handler()
	analisiFinta(t, s, scanMinimo("2026-12-20T09:00:00Z"))
	s.mu.Lock()
	s.running = true
	s.mu.Unlock()
	scegli(t, h, `{"nuova":"Clinica Rossi"}`)
	doBody(t, h, "POST", "/api/inventario/lettura", "application/json", `{}`)
	s.WaitInventario()
	if n.Load() != 0 {
		t.Fatalf("lettura durante l'analisi: %d", n.Load())
	}
	s.mu.Lock()
	s.running = false
	s.mu.Unlock()
	analisiFinta(t, s, scanMinimo("2026-12-20T09:05:00Z"))
	s.WaitInventario()
	if n.Load() != 1 {
		t.Fatalf("lettura a fine analisi: %d", n.Load())
	}
}

// Senza l'OK non si scrive niente: dopo analisi, lettura e controllo nella
// cartella della struttura c'è solo inventario.json. Seriali e nome utente
// restano fuori dallo Scan.
func TestInventarioNienteSenzaOK(t *testing.T) {
	s, n := invServer(t)
	h := s.Handler()
	st := scegli(t, h, `{"nuova":"Clinica Rossi"}`)
	if r := do(t, h, "POST", "/api/scan", map[string]string{"Origin": "http://127.0.0.1:8737"}); r.Code != 202 {
		t.Fatalf("avvio: %d %s", r.Code, r.Body)
	}
	s.Wait()
	s.WaitInventario()
	c := controllo(t, h)
	if n.Load() != 1 || c.Lettura != letturaPronta || c.Analisi == "" || c.Esito != inventario.EsitoNuovo {
		t.Fatalf("letture %d, controllo %+v", n.Load(), c)
	}
	if f := fileIn(t, st.Scelta.Cartella); !reflect.DeepEqual(f, []string{"inventario.json"}) {
		t.Fatalf("file scritti senza OK: %v", f)
	}
	if f := fileIn(t, s.InventarioDir); len(f) != 1 {
		t.Fatalf("file nella cartella Inventario: %v", f)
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
}

// Il giro completo con il motore vero: controllo, OK, documento, Excel.
func TestInventarioFlusso(t *testing.T) {
	s, _ := invServer(t)
	conMotore(t, s)
	h := s.Handler()
	st := scegli(t, h, `{"nuova":"Clinica Rossi"}`)
	dir := st.Scelta.Cartella
	analisi := analisiFinta(t, s, clinica(t))
	s.WaitInventario()
	c := controllo(t, h)
	if c.Esito != inventario.EsitoNuovo || c.Altro != nil || c.Nomi.Nome != "Banco accettazione" ||
		c.UtenteRilevato != `CLINICA\anna` || c.NomeComputer != "PC-RECEPTION" || c.Analisi != analisi || len(c.NonLetti) != 0 {
		t.Fatalf("primo controllo: %+v", c)
	}
	ok := okDialogo{Analisi: analisi, Esito: c.Esito, Nomi: inventario.Nomi{Nome: "Reception", Stanza: "Ingresso"}}
	r := salva(t, h, ok)
	var res inventario.Salvato
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &res) != nil || res.ID != idFinto || res.Nome != "Reception" {
		t.Fatalf("salva: %d %s", r.Code, r.Body)
	}
	b, err := os.ReadFile(filepath.Join(dir, "PC", idFinto+".json"))
	if err != nil || !strings.Contains(string(b), `"riassunto":{`) || !strings.Contains(string(b), "SN-SEGRETO-123") {
		t.Fatalf("file del PC: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dir, "Documenti", idFinto+".html")); err != nil {
		t.Fatalf("documento: %v", err)
	}
	s.WaitInventario()
	st = statoInv(t, h)
	if st.Excel.Stato != excelAggiornato || st.Excel.Quando == "" || st.Corrente.ID != idFinto || len(st.PC) != 1 || !st.PC[0].Corrente {
		t.Fatalf("stato dopo l'OK: %+v", st)
	}
	z, err := zip.OpenReader(st.Excel.File)
	if err != nil {
		t.Fatal(err)
	}
	fogli := 0
	for _, f := range z.File {
		if strings.HasPrefix(f.Name, "xl/worksheets/sheet") && strings.HasSuffix(f.Name, ".xml") {
			fogli++
		}
	}
	z.Close()
	if fogli != 10 || filepath.Dir(st.Excel.File) != dir {
		t.Fatalf("Excel %s con %d fogli", st.Excel.File, fogli)
	}
	if c := controllo(t, h); c.Esito != inventario.EsitoSalvato || c.Altro == nil || c.Altro.ID != idFinto || c.Nomi.Stanza != "Ingresso" {
		t.Fatalf("secondo controllo: %+v", c)
	}
	// Lo stesso OK ripetuto: nel frattempo il PC è salvato.
	if r := salva(t, h, ok); r.Code != http.StatusConflict {
		t.Fatalf("OK ripetuto: %d %s", r.Code, r.Body)
	}
	if f := fileIn(t, filepath.Join(dir, "PC")); len(f) != 1 {
		t.Fatalf("file dei PC: %v", f)
	}
}

// Lo stesso hardware con un altro nome: «Sì, sostituiscilo» sposta il
// vecchio in Vecchi\PC.
func TestInventarioDoppione(t *testing.T) {
	s, _ := invServer(t)
	h := s.Handler()
	dir := scegli(t, h, `{"nuova":"Clinica Rossi"}`).Scelta.Cartella
	analisi := analisiFinta(t, s, scanMinimo("2026-12-20T09:00:00Z"))
	s.WaitInventario()
	if r := salva(t, h, okDialogo{Analisi: analisi, Esito: inventario.EsitoNuovo, Nomi: inventario.Nomi{Nome: "Reception"}}); r.Code != 200 {
		t.Fatalf("primo OK: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
	if c := statoInv(t, h).Corrente; c.ID != idFinto {
		t.Fatalf("dopo il primo OK: %+v", c)
	}
	s.Asset = func(context.Context) (*asset.Asset, error) {
		a := pcFinto()
		a.NomeComputer = "PC-RECEPTION-2"
		return a, nil
	}
	analisi = analisiFinta(t, s, scanMinimo("2026-12-20T10:00:00Z"))
	s.WaitInventario()
	if c := statoInv(t, h).Corrente; c.ID != "" || c.Salvato != "" {
		t.Fatalf("la nuova analisi non è ancora salvata: %+v", c)
	}
	c := controllo(t, h)
	if c.Esito != inventario.EsitoStessoSeriale || c.Altro == nil || c.Altro.ID != idFinto {
		t.Fatalf("controllo del doppione: %+v", c)
	}
	r := salva(t, h, okDialogo{Analisi: analisi, Esito: c.Esito, Altro: c.Altro.ID, Sostituisci: true,
		Nomi: inventario.Nomi{Nome: c.Altro.Nome, Stanza: c.Altro.Stanza, Utente: c.Altro.Utente, Note: c.Altro.Note}})
	var res inventario.Salvato
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &res) != nil || res.ID != "PC-RECEPTION-2_uuid-"+uuidFinto {
		t.Fatalf("sostituzione: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
	if f := fileIn(t, filepath.Join(dir, "PC")); !reflect.DeepEqual(f, []string{res.ID + ".json"}) {
		t.Fatalf("file dei PC: %v", f)
	}
	vecchi := fileIn(t, filepath.Join(dir, "Vecchi", "PC"))
	if len(vecchi) != 1 || !strings.HasPrefix(vecchi[0], idFinto) {
		t.Fatalf("Vecchi\\PC: %v", vecchi)
	}
}

// Il PC salvato con questa analisi è della sua struttura: in un'altra non
// c'è, tornando alla sua sì.
func TestInventarioSalvatoDopoCambio(t *testing.T) {
	s, _ := invServer(t)
	h := s.Handler()
	a := scegli(t, h, `{"nuova":"Clinica Rossi"}`).Scelta
	analisi := analisiFinta(t, s, scanMinimo("2026-12-20T09:00:00Z"))
	s.WaitInventario()
	if r := salva(t, h, okDialogo{Analisi: analisi, Esito: inventario.EsitoNuovo, Nomi: inventario.Nomi{Nome: "PC 1"}}); r.Code != 200 {
		t.Fatalf("OK: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
	if c := scegli(t, h, `{"nuova":"Clinica Bianchi"}`).Corrente; c.ID != "" || c.Nome != "" || c.Salvato != "" {
		t.Fatalf("nell'altra struttura: %+v", c)
	}
	st := scegli(t, h, jsonDi(t, map[string]string{"id": a.ID}))
	if c := st.Corrente; c.ID != idFinto || c.Nome != "PC 1" || c.Salvato == "" || len(st.PC) != 1 || !st.PC[0].Corrente {
		t.Fatalf("tornando alla struttura del PC: %+v, PC %+v", c, st.PC)
	}
}

// Le parti non lette si elencano; «Riprova» rifà la lettura.
func TestInventarioLetturaParziale(t *testing.T) {
	s, _ := invServer(t)
	var n atomic.Int32
	s.Asset = func(context.Context) (*asset.Asset, error) {
		n.Add(1)
		a := pcFinto()
		a.Errori = map[string]string{"programmi": "accesso negato", "bios": "WMI non risponde"}
		return a, nil
	}
	h := s.Handler()
	scegli(t, h, `{"nuova":"Clinica Rossi"}`)
	analisiFinta(t, s, scanMinimo("2026-12-20T09:00:00Z"))
	s.WaitInventario()
	want := []string{"numero di serie", "programmi"}
	if c := controllo(t, h); !reflect.DeepEqual(c.NonLetti, want) || c.Esito != inventario.EsitoNuovo {
		t.Fatalf("controllo: %+v", c)
	}
	if st := statoInv(t, h); !reflect.DeepEqual(st.Corrente.NonLetti, want) {
		t.Fatalf("stato: %+v", st.Corrente)
	}
	if r := doBody(t, h, "POST", "/api/inventario/lettura", "application/json", `{}`); r.Code != http.StatusAccepted {
		t.Fatalf("riprova: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
	if n.Load() != 2 {
		t.Fatalf("letture: %d, attese 2", n.Load())
	}
}

// Un OK con l'analisi di prima non vale; una lettura vecchia che finisce dopo
// la nuova analisi si scarta.
func TestInventarioAnalisiNuova(t *testing.T) {
	s, _ := invServer(t)
	h := s.Handler()
	var n atomic.Int32
	entrato, sblocca := make(chan struct{}), make(chan struct{})
	s.Asset = func(ctx context.Context) (*asset.Asset, error) {
		a := pcFinto()
		if n.Add(1) == 1 {
			close(entrato)
			select {
			case <-sblocca:
			case <-ctx.Done():
			}
			a.NomeComputer = "LETTURA-VECCHIA"
		}
		return a, nil
	}
	dir := scegli(t, h, `{"nuova":"Clinica Rossi"}`).Scelta.Cartella
	prima := analisiFinta(t, s, scanMinimo("2026-12-20T09:00:00Z"))
	s.invTec.mu.Lock()
	finePrima := s.invTec.finLettura
	s.invTec.mu.Unlock()
	aspetta(t, entrato, "prima lettura") // dentro prima della seconda analisi
	if c := controllo(t, h); c.Lettura != letturaInCorso || c.Esito != "" {
		t.Fatalf("durante la lettura: %+v", c)
	}
	if r := salva(t, h, okDialogo{Analisi: prima, Esito: inventario.EsitoNuovo}); r.Code != http.StatusConflict {
		t.Fatalf("OK prima della lettura: %d %s", r.Code, r.Body)
	}
	dopo := analisiFinta(t, s, scanMinimo("2026-12-20T09:30:00Z"))
	s.WaitInventario()
	close(sblocca)
	aspetta(t, finePrima, "fine della prima lettura")
	c := controllo(t, h)
	if c.Analisi != dopo || c.NomeComputer != "PC-RECEPTION" || c.Lettura != letturaPronta {
		t.Fatalf("dopo la nuova analisi: %+v", c)
	}
	if r := salva(t, h, okDialogo{Analisi: prima, Esito: c.Esito}); r.Code != http.StatusConflict {
		t.Fatalf("OK con l'analisi di prima: %d %s", r.Code, r.Body)
	}
	if f := fileIn(t, filepath.Join(dir, "PC")); len(f) != 0 {
		t.Fatalf("file dei PC: %v", f)
	}
	if r := salva(t, h, okDialogo{Analisi: dopo, Esito: c.Esito, Nomi: c.Nomi}); r.Code != 200 {
		t.Fatalf("OK con l'analisi nuova: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
}

// Durante la lettura il server risponde; «Riprova» non ne avvia una seconda.
func TestInventarioInCorso(t *testing.T) {
	s, _ := invServer(t)
	h := s.Handler()
	var n atomic.Int32
	entrato, sblocca := make(chan struct{}), make(chan struct{})
	s.Asset = func(ctx context.Context) (*asset.Asset, error) {
		if n.Add(1) == 1 {
			close(entrato)
		}
		select {
		case <-sblocca:
		case <-ctx.Done():
			return nil, ctx.Err()
		}
		return pcFinto(), nil
	}
	scegli(t, h, `{"nuova":"Clinica Rossi"}`)
	if !s.Start() {
		t.Fatal("analisi non partita")
	}
	s.Wait()
	select {
	case <-entrato:
	case <-time.After(5 * time.Second):
		t.Fatal("lettura non partita dopo l'analisi")
	}
	if st := statoInv(t, h); st.Corrente.Lettura != letturaInCorso {
		t.Fatalf("stato durante la lettura: %+v", st.Corrente)
	}
	for _, url := range []string{"/api/scan", "/api/progress", "/api/inventario", "/api/inventario/controllo"} {
		if r := entro(t, h, "GET", url); r.Code != 200 {
			t.Fatalf("GET %s durante la lettura: %d", url, r.Code)
		}
	}
	if r := doBody(t, h, "POST", "/api/inventario/lettura", "application/json", `{}`); r.Code != http.StatusAccepted {
		t.Fatalf("riprova durante la lettura: %d", r.Code)
	}
	close(sblocca)
	s.WaitInventario()
	if n.Load() != 1 || statoInv(t, h).Corrente.Lettura != letturaPronta {
		t.Fatalf("letture: %d", n.Load())
	}
}

// Una lettura fallita, scaduta o andata in panico diventa «errore» con il
// messaggio; «Riprova» la rifà.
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
		s.Asset = func(context.Context) (*asset.Asset, error) {
			if c.panic {
				panic("prova")
			}
			return nil, c.err
		}
		scegli(t, h, `{"nuova":"Clinica Rossi"}`)
		analisi := analisiFinta(t, s, scanMinimo("2026-12-20T09:00:00Z"))
		s.WaitInventario()
		st := statoInv(t, h)
		if st.Corrente.Lettura != letturaErrore || !strings.Contains(st.Corrente.Errore, c.msg) || len(st.PC) != 0 {
			t.Fatalf("%s: %+v", c.msg, st.Corrente)
		}
		if r := salva(t, h, okDialogo{Analisi: analisi, Esito: inventario.EsitoNuovo}); r.Code != http.StatusConflict {
			t.Fatalf("OK senza i dati del PC: %d", r.Code)
		}
		s.Asset = func(context.Context) (*asset.Asset, error) { return pcFinto(), nil }
		doBody(t, h, "POST", "/api/inventario/lettura", "application/json", `{}`)
		s.WaitInventario()
		if cr := statoInv(t, h).Corrente; cr.Lettura != letturaPronta || cr.Errore != "" {
			t.Fatalf("nuovo tentativo: %+v", cr)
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
	r := doBody(t, s.Handler(), "POST", "/api/inventario/struttura", "application/json", `{"nuova":"Clinica Rossi"}`)
	if r.Code != http.StatusUnprocessableEntity || !strings.Contains(r.Body.String(), "copia la cartella di Polaris sulla penna o in Documenti") {
		t.Fatalf("cartella non scrivibile: %d %s", r.Code, r.Body)
	}
}

// Nomi dalla tabella: solo le righe cambiate, poi l'Excel; testo non valido
// 400, PC sconosciuto 404, senza struttura 409.
func TestInventarioNomi(t *testing.T) {
	s, _ := invServer(t)
	h := s.Handler()
	nomi := func(body string) *httptest.ResponseRecorder {
		return doBody(t, h, "PUT", "/api/inventario/nomi", "application/json", body)
	}
	if r := nomi(`{"modifiche":[]}`); r.Code != http.StatusConflict {
		t.Fatalf("senza struttura: %d %s", r.Code, r.Body)
	}
	scegli(t, h, `{"nuova":"Clinica Rossi"}`)
	analisi := analisiFinta(t, s, scanMinimo("2026-12-20T09:00:00Z"))
	s.WaitInventario()
	if r := salva(t, h, okDialogo{Analisi: analisi, Esito: inventario.EsitoNuovo, Nomi: inventario.Nomi{Nome: "PC 1"}}); r.Code != 200 {
		t.Fatalf("OK: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
	if r := nomi(`{"modifiche":[{"id":"PC-SCONOSCIUTO","nome":"x"}]}`); r.Code != http.StatusNotFound {
		t.Fatalf("PC sconosciuto: %d %s", r.Code, r.Body)
	}
	if r := nomi(`{"modifiche":[{"id":"` + idFinto + `","nome":"` + strings.Repeat("x", 41) + `"}]}`); r.Code != http.StatusBadRequest {
		t.Fatalf("nome troppo lungo: %d %s", r.Code, r.Body)
	}
	r := nomi(`{"modifiche":[{"id":"` + idFinto + `","nome":"Reception","stanza":"Ingresso","utente":"","note":""}]}`)
	var st statoInventario
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &st) != nil || len(st.PC) != 1 || st.PC[0].Stanza != "Ingresso" {
		t.Fatalf("nomi: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
	if st := statoInv(t, h); st.Excel.Stato != excelAggiornato || !nelExcel(t, st.Excel.File, "Ingresso") {
		t.Fatalf("Excel dopo i nomi: %+v", st.Excel)
	}
}

// Nomi scritti ma inventario.json che non si aggiorna (qui è rovinato): 200
// con l'avviso, e l'Excel riparte.
func TestInventarioNomiAvvisoAggiornato(t *testing.T) {
	s, _ := invServer(t)
	h := s.Handler()
	dir := scegli(t, h, `{"nuova":"Clinica Rossi"}`).Scelta.Cartella
	analisi := analisiFinta(t, s, scanMinimo("2026-12-20T09:00:00Z"))
	s.WaitInventario()
	if r := salva(t, h, okDialogo{Analisi: analisi, Esito: inventario.EsitoNuovo, Nomi: inventario.Nomi{Nome: "PC 1"}}); r.Code != 200 {
		t.Fatalf("OK: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
	if err := os.WriteFile(filepath.Join(dir, "inventario.json"), []byte("{"), 0o644); err != nil {
		t.Fatal(err)
	}
	r := doBody(t, h, "PUT", "/api/inventario/nomi", "application/json", `{"modifiche":[{"id":"`+idFinto+`","nome":"Reception 2"}]}`)
	var st statoInventario
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &st) != nil || len(st.PC) != 1 || st.PC[0].Nome != "Reception 2" ||
		!strings.HasPrefix(st.Avviso, "Data di aggiornamento della struttura non scritta: inventario.json non si legge") {
		t.Fatalf("nomi: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
	// L'Excel è partito; con inventario.json rovinato non si scrive, e lo stato lo dice.
	if e := statoInv(t, h).Excel; e.Stato != excelErrore || !strings.Contains(e.Errore, "inventario.json") {
		t.Fatalf("Excel dopo i nomi: %+v", e)
	}
}

// nomi.json non si scrive (qui è rovinato): il PC è salvato lo stesso, e la
// pagina sa che i nomi dell'OK sono ancora da salvare.
func TestInventarioSalvaSenzaNomi(t *testing.T) {
	s, _ := invServer(t)
	h := s.Handler()
	dir := scegli(t, h, `{"nuova":"Clinica Rossi"}`).Scelta.Cartella
	analisi := analisiFinta(t, s, scanMinimo("2026-12-20T09:00:00Z"))
	s.WaitInventario()
	if err := os.WriteFile(filepath.Join(dir, "nomi.json"), []byte("{"), 0o644); err != nil {
		t.Fatal(err)
	}
	r := salva(t, h, okDialogo{Analisi: analisi, Esito: inventario.EsitoNuovo, Nomi: inventario.Nomi{Nome: "PC 1"}})
	var es struct {
		ID, Avviso string
		SenzaNomi  bool `json:"senzaNomi"` // come in api.ts
	}
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &es) != nil || es.ID != idFinto || !es.SenzaNomi ||
		!strings.Contains(es.Avviso, "Nomi non salvati: nomi.json non si legge") {
		t.Fatalf("OK: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
}

// La pagina dice se ci sono nomi non salvati, e la finestra lo chiede prima di
// chiudersi. Un corpo non valido non cambia niente; con un'altra struttura la
// pagina li butta, e non ci sono più.
func TestInventarioSospesi(t *testing.T) {
	s, _ := invServer(t)
	h := s.Handler()
	sospesi := func(body string, codice int, dopo bool) {
		t.Helper()
		if r := doBody(t, h, "PUT", "/api/inventario/sospesi", "application/json", body); r.Code != codice || s.NomiInSospeso() != dopo {
			t.Fatalf("%s: %d %s, nomi in sospeso %v", body, r.Code, r.Body, s.NomiInSospeso())
		}
	}
	if s.NomiInSospeso() {
		t.Fatal("nomi in sospeso all'avvio")
	}
	sospesi(`{"sospesi":false}`, http.StatusNoContent, false) // appena caricata, senza una struttura
	scegli(t, h, `{"nuova":"Clinica Rossi"}`)
	sospesi(`{"sospesi":true}`, http.StatusNoContent, true)
	sospesi(`{"sospesi":"no"}`, http.StatusBadRequest, true)
	if r := doBody(t, h, "PUT", "/api/inventario/sospesi", "text/plain", `{"sospesi":false}`); r.Code != http.StatusUnsupportedMediaType || !s.NomiInSospeso() {
		t.Fatalf("corpo non JSON: %d, nomi in sospeso %v", r.Code, s.NomiInSospeso())
	}
	if scegli(t, h, `{"id":"Clinica Rossi"}`); !s.NomiInSospeso() {
		t.Fatal("la stessa struttura non butta i nomi")
	}
	sospesi(`{"sospesi":false}`, http.StatusNoContent, false)
	for _, altra := range []string{`{"nuova":"Studio Bianchi"}`, `{"id":"Clinica Rossi"}`, `{"nessuna":true}`} {
		sospesi(`{"sospesi":true}`, http.StatusNoContent, true)
		if scegli(t, h, altra); s.NomiInSospeso() {
			t.Fatalf("scelta %s: restano i nomi della struttura di prima", altra)
		}
	}
	s.WaitInventario()
}

// L'Excel si costruisce uno alla volta: le richieste arrivate durante la
// costruzione diventano una sola in più. Excel aperto → «aperto».
func TestInventarioExcel(t *testing.T) {
	s, _ := invServer(t)
	h := s.Handler()
	if r := doBody(t, h, "POST", "/api/inventario/excel", "application/json", `{}`); r.Code != http.StatusConflict {
		t.Fatalf("senza struttura: %d", r.Code)
	}
	st := scegli(t, h, `{"nuova":"Clinica Rossi"}`)
	var costruzioni atomic.Int32
	entrato, sblocca := make(chan struct{}), make(chan struct{})
	s.Motore = func() (inventario.Motore, error) {
		if costruzioni.Add(1) == 1 {
			close(entrato)
			<-sblocca
		}
		return nil, errors.New("motore di prova assente")
	}
	for range 3 {
		if r := doBody(t, h, "POST", "/api/inventario/excel", "application/json", `{}`); r.Code != http.StatusAccepted {
			t.Fatalf("excel: %d %s", r.Code, r.Body)
		}
		aspetta(t, entrato, "costruzione dell'Excel")
		if e := statoInv(t, h).Excel; e.Stato != excelInCorso {
			t.Fatalf("durante la costruzione: %+v", e)
		}
	}
	close(sblocca)
	s.WaitInventario()
	e := statoInv(t, h).Excel
	if costruzioni.Load() != 2 || e.Stato != excelAggiornato || e.File != inventario.FileExcel(*st.Scelta) {
		t.Fatalf("costruzioni %d, Excel %+v", costruzioni.Load(), e)
	}
	// Scegliere di nuovo la stessa struttura non cambia niente; cambiandola,
	// l'Excel è «nessuno» se non c'è e «presente» se c'è.
	if e := scegli(t, h, `{"id":"Clinica Rossi"}`).Excel; e.Stato != excelAggiornato {
		t.Fatalf("stessa struttura scelta di nuovo: %+v", e)
	}
	if e := scegli(t, h, `{"nuova":"Clinica Bianchi"}`).Excel; e.Stato != excelNessuno {
		t.Fatalf("Excel della struttura nuova: %+v", e)
	}
	if e = scegli(t, h, `{"id":"Clinica Rossi"}`).Excel; e.Stato != excelPresente || e.Quando == "" || e.File != inventario.FileExcel(*st.Scelta) {
		t.Fatalf("Excel della struttura scelta: %+v", e)
	}
	if runtime.GOOS != "windows" {
		return // fuori da Windows un file aperto si sostituisce: «aperto» si prova su Windows
	}
	f, err := os.Open(e.File)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	doBody(t, h, "POST", "/api/inventario/excel", "application/json", `{}`)
	s.WaitInventario()
	if e := statoInv(t, h).Excel; e.Stato != excelAperto || !strings.Contains(e.Errore, "L'Excel è aperto") {
		t.Fatalf("Excel aperto: %+v", e)
	}
}

// Un Excel chiesto per un'altra struttura durante la costruzione si fa per
// quella, dopo.
func TestInventarioExcelAltraStruttura(t *testing.T) {
	s, _ := invServer(t)
	h := s.Handler()
	a := scegli(t, h, `{"nuova":"Clinica Rossi"}`).Scelta
	var costruzioni atomic.Int32
	entrato, sblocca := make(chan struct{}), make(chan struct{})
	s.Motore = func() (inventario.Motore, error) {
		if costruzioni.Add(1) == 1 {
			close(entrato)
			<-sblocca
		}
		return nil, errors.New("motore di prova assente")
	}
	doBody(t, h, "POST", "/api/inventario/excel", "application/json", `{}`)
	aspetta(t, entrato, "costruzione dell'Excel")
	b := scegli(t, h, `{"nuova":"Clinica Bianchi"}`).Scelta
	doBody(t, h, "POST", "/api/inventario/excel", "application/json", `{}`)
	close(sblocca)
	s.WaitInventario()
	for _, st := range []*inventario.Struttura{a, b} {
		if _, err := os.Stat(inventario.FileExcel(*st)); err != nil {
			t.Fatalf("Excel di %s: %v", st.Nome, err)
		}
	}
	if e := statoInv(t, h).Excel; costruzioni.Load() != 2 || e.Stato != excelAggiornato || e.File != inventario.FileExcel(*b) {
		t.Fatalf("costruzioni %d, Excel %+v", costruzioni.Load(), e)
	}
}

// motoreSospeso è un motore che alla prima chiamata si ferma finché sblocca
// non si chiude; poi non riesce, e l'Excel si scrive senza i suoi dati.
type motoreSospeso struct {
	volte            atomic.Int32
	entrato, sblocca chan struct{}
}

func nuovoMotoreSospeso() *motoreSospeso {
	return &motoreSospeso{entrato: make(chan struct{}), sblocca: make(chan struct{})}
}

func (m *motoreSospeso) ferma() error {
	if m.volte.Add(1) == 1 {
		close(m.entrato)
		<-m.sblocca
	}
	return errors.New("motore di prova assente")
}

func (m *motoreSospeso) Riassunto([]byte, string, string) ([]byte, error) { return nil, m.ferma() }
func (m *motoreSospeso) Rete([]byte) ([]byte, error)                      { return nil, m.ferma() }

// rispostaEntro attende la risposta di una richiesta mandata in sottofondo, al
// massimo 10 secondi.
func rispostaEntro(t *testing.T, ch <-chan *httptest.ResponseRecorder, cosa string) *httptest.ResponseRecorder {
	t.Helper()
	select {
	case r := <-ch:
		return r
	case <-time.After(10 * time.Second):
		t.Fatalf("%s: risposta bloccata", cosa)
		return nil
	}
}

// Durante l'OK del PC si sceglie «Nessuno, solo diagnosi»: l'Excel si
// ricostruisce lo stesso, per la struttura in cui il PC è scritto.
func TestInventarioExcelStrutturaScritta(t *testing.T) {
	s, _ := invServer(t)
	h := s.Handler()
	a := scegli(t, h, `{"nuova":"Clinica Rossi"}`).Scelta
	analisi := analisiFinta(t, s, scanMinimo("2026-12-20T09:00:00Z"))
	s.WaitInventario()
	m := nuovoMotoreSospeso()
	s.Motore = func() (inventario.Motore, error) { return m, nil }
	corpo := jsonDi(t, okDialogo{Analisi: analisi, Esito: inventario.EsitoNuovo, Nomi: inventario.Nomi{Nome: "PC 1"}})
	fatto := make(chan *httptest.ResponseRecorder, 1)
	go func() { fatto <- doBody(t, h, "POST", "/api/inventario/salva", "application/json", corpo) }()
	aspetta(t, m.entrato, "OK del PC") // fermo nel motore, prima di scrivere
	scegli(t, h, `{"nessuna":true}`)
	close(m.sblocca)
	if r := rispostaEntro(t, fatto, "OK del PC"); r.Code != 200 {
		t.Fatalf("OK: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
	if _, err := os.Stat(inventario.FileExcel(*a)); err != nil {
		t.Fatalf("Excel della struttura scritta: %v", err)
	}
}

// Le richieste di Excel arrivate durante una costruzione aspettano in fila,
// una per struttura: i nomi scritti in A mentre si costruisce il suo Excel ci
// finiscono, anche se poi si sceglie B e se ne chiede l'Excel.
func TestInventarioExcelInAttesa(t *testing.T) {
	s, _ := invServer(t)
	h := s.Handler()
	a := scegli(t, h, `{"nuova":"Clinica Rossi"}`).Scelta
	analisi := analisiFinta(t, s, scanMinimo("2026-12-20T09:00:00Z"))
	s.WaitInventario()
	if r := salva(t, h, okDialogo{Analisi: analisi, Esito: inventario.EsitoNuovo, Nomi: inventario.Nomi{Nome: "PC 1"}}); r.Code != 200 {
		t.Fatalf("OK: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
	m := nuovoMotoreSospeso()
	s.Motore = func() (inventario.Motore, error) { return m, nil }
	doBody(t, h, "POST", "/api/inventario/excel", "application/json", `{}`)
	aspetta(t, m.entrato, "costruzione dell'Excel") // file già letti, fermo nel riassunto del PC
	if r := doBody(t, h, "PUT", "/api/inventario/nomi", "application/json", `{"modifiche":[{"id":"`+idFinto+`","nome":"Reception 2"}]}`); r.Code != 200 {
		t.Fatalf("nomi: %d %s", r.Code, r.Body)
	}
	b := scegli(t, h, `{"nuova":"Clinica Bianchi"}`).Scelta
	doBody(t, h, "POST", "/api/inventario/excel", "application/json", `{}`)
	close(m.sblocca)
	s.WaitInventario()
	if !nelExcel(t, inventario.FileExcel(*a), "Reception 2") {
		t.Error("i nomi scritti durante la costruzione non sono nell'Excel della loro struttura")
	}
	if e := statoInv(t, h).Excel; e.Stato != excelAggiornato || e.File != inventario.FileExcel(*b) {
		t.Errorf("Excel della struttura scelta: %+v", e)
	}
}

// pennaLenta mette una pipe con nome al posto di inventario.json di dir, come
// una penna lenta: chi lo legge resta fermo, con il blocco del pacchetto
// inventario preso, finché riprendi non gli dà il contenuto di prima; lettore
// aspetta che qualcuno lo legga. Su Windows non c'è mkfifo: il test si salta.
func pennaLenta(t *testing.T, dir string) (lettore, riprendi func()) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("su Windows non c'è mkfifo: la penna lenta si prova su Linux")
	}
	path := filepath.Join(dir, "inventario.json")
	vecchio, err := os.ReadFile(path)
	if err == nil {
		err = os.Remove(path)
	}
	if err != nil {
		t.Fatal(err)
	}
	if out, err := exec.Command("mkfifo", path).CombinedOutput(); err != nil {
		t.Fatalf("mkfifo: %v %s", err, out)
	}
	aperto := make(chan *os.File, 1)
	go func() {
		w, _ := os.OpenFile(path, os.O_WRONLY, 0) // si apre quando qualcuno legge
		aperto <- w
	}()
	var w *os.File
	lettore = func() {
		t.Helper()
		select {
		case w = <-aperto:
		case <-time.After(10 * time.Second):
		}
		if w == nil {
			t.Fatal("nessuno legge inventario.json")
		}
	}
	riprendi = func() {
		if w == nil {
			return
		}
		_, err := w.Write(vecchio)
		if e := w.Close(); err == nil {
			err = e
		}
		w = nil
		if err != nil {
			t.Error(err)
		}
	}
	t.Cleanup(riprendi) // un test fallito non lascia fermo il pacchetto inventario
	return lettore, riprendi
}

// scritturaLenta manda la scrittura con inventario.json lento e, mentre la
// scrittura aspetta, sceglie «Nessuno, solo diagnosi»; poi la lascia finire.
// Vuole 200 da tutte e due.
func scritturaLenta(t *testing.T, s *Server, h http.Handler, dir, method, url, body string) {
	t.Helper()
	lettore, riprendi := pennaLenta(t, dir)
	scrittura, nessuna := make(chan *httptest.ResponseRecorder, 1), make(chan *httptest.ResponseRecorder, 1)
	go func() { scrittura <- doBody(t, h, method, url, "application/json", body) }()
	lettore()
	go func() {
		nessuna <- doBody(t, h, "POST", "/api/inventario/struttura", "application/json", `{"nessuna":true}`)
	}()
	// «Nessuno» toglie la scelta subito, poi aspetta il blocco del pacchetto per l'elenco.
	for fine := time.Now().Add(10 * time.Second); ; time.Sleep(time.Millisecond) {
		s.invTec.mu.Lock()
		tolta := s.invTec.scelta == nil
		s.invTec.mu.Unlock()
		if tolta {
			break
		}
		if time.Now().After(fine) {
			t.Fatal("«Nessuno, solo diagnosi» non è arrivato")
		}
	}
	riprendi()
	if r := rispostaEntro(t, scrittura, url); r.Code != 200 {
		t.Fatalf("%s %s: %d %s", method, url, r.Code, r.Body)
	}
	if r := rispostaEntro(t, nessuna, "«Nessuno»"); r.Code != 200 {
		t.Fatalf("«Nessuno»: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
}

// Penna lenta: durante «Salva le modifiche» e durante l'OK della scansione di
// rete il tecnico sceglie «Nessuno, solo diagnosi». L'Excel della struttura
// scritta si ricostruisce lo stesso.
func TestInventarioExcelPennaLenta(t *testing.T) {
	s := infraServer()
	s.InventarioDir = filepath.Join(t.TempDir(), "Inventario")
	s.Asset = func(context.Context) (*asset.Asset, error) { return pcFinto(), nil }
	conMotore(t, s)
	h := s.Handler()
	a := scegli(t, h, `{"nuova":"Clinica Rossi"}`).Scelta
	analisi := analisiFinta(t, s, scanMinimo("2026-12-20T09:00:00Z"))
	s.WaitInventario()
	if r := salva(t, h, okDialogo{Analisi: analisi, Esito: inventario.EsitoNuovo, Nomi: inventario.Nomi{Nome: "PC 1"}}); r.Code != 200 {
		t.Fatalf("OK: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
	scritturaLenta(t, s, h, a.Cartella, "PUT", "/api/inventario/nomi", `{"modifiche":[{"id":"`+idFinto+`","nome":"Reception 2"}]}`)
	if !nelExcel(t, inventario.FileExcel(*a), "Reception 2") {
		t.Error("dopo i nomi l'Excel della struttura scritta non si è ricostruito")
	}

	scegli(t, h, jsonDi(t, map[string]string{"id": a.ID}))
	if r := doBody(t, h, "POST", "/api/inventory", "application/json", `{"authorized":true}`); r.Code != http.StatusAccepted {
		t.Fatalf("scansione: %d %s", r.Code, r.Body)
	}
	s.WaitInventory()
	var inv inventoryState
	if r := do(t, h, "GET", "/api/inventory", nil); r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &inv) != nil || inv.Result == nil {
		t.Fatalf("risultato della scansione: %d %s", r.Code, r.Body)
	}
	corpo := jsonDi(t, map[string]string{"sottorete": inv.Result.Subnet, "inizio": inv.Result.StartedAt})
	if r := doBody(t, h, "POST", "/api/inventario/rete/anteprima", "application/json", corpo); r.Code != 200 {
		t.Fatalf("anteprima: %d %s", r.Code, r.Body)
	}
	if err := os.Remove(inventario.FileExcel(*a)); err != nil {
		t.Fatal(err)
	}
	scritturaLenta(t, s, h, a.Cartella, "POST", "/api/inventario/rete/salva", corpo)
	if _, err := os.Stat(inventario.FileExcel(*a)); err != nil {
		t.Errorf("dopo l'OK della rete l'Excel della struttura scritta non si è ricostruito: %v", err)
	}
}

// Scansione di rete dalla pagina dell'inventario: anteprima sulla copia del
// risultato, OK, mappa.
func TestInventarioRete(t *testing.T) {
	s := infraServer()
	s.InventarioDir = filepath.Join(t.TempDir(), "Inventario")
	s.Asset = func(context.Context) (*asset.Asset, error) { return pcFinto(), nil }
	conMotore(t, s)
	h := s.Handler()
	if r := do(t, h, "GET", "/api/inventario/rete", nil); r.Code != http.StatusConflict {
		t.Fatalf("mappa senza struttura: %d", r.Code)
	}
	dir := scegli(t, h, `{"nuova":"Clinica Rossi"}`).Scelta.Cartella
	var mappa struct {
		Scan           json.RawMessage `json:"scan"`
		Dispositivi    int             `json:"dispositivi"`
		Firma          string          `json:"firma"`
		FirmaScansioni string          `json:"firmaScansioni"`
	}
	r := do(t, h, "GET", "/api/inventario/rete", nil)
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &mappa) != nil || string(mappa.Scan) != "null" || mappa.Dispositivi != 0 {
		t.Fatalf("mappa senza scansioni: %d %s", r.Code, r.Body)
	}
	if r := doBody(t, h, "POST", "/api/inventory", "application/json", `{"authorized":true}`); r.Code != http.StatusAccepted {
		t.Fatalf("scansione: %d %s", r.Code, r.Body)
	}
	s.WaitInventory()
	var inv inventoryState
	if r := do(t, h, "GET", "/api/inventory", nil); r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &inv) != nil || inv.Result == nil {
		t.Fatalf("risultato della scansione: %d %s", r.Code, r.Body)
	}
	corpo := jsonDi(t, map[string]string{"sottorete": inv.Result.Subnet, "inizio": inv.Result.StartedAt})
	altro := jsonDi(t, map[string]string{"sottorete": inv.Result.Subnet, "inizio": "2000-01-01T00:00:00Z"})
	for _, url := range []string{"/api/inventario/rete/anteprima", "/api/inventario/rete/salva"} {
		r := doBody(t, h, "POST", url, "application/json", altro)
		if r.Code != http.StatusGone || !strings.Contains(r.Body.String(), "La scansione non c'è più: rifalla") {
			t.Fatalf("%s con un'altra scansione: %d %s", url, r.Code, r.Body)
		}
	}
	if r := doBody(t, h, "POST", "/api/inventario/rete/salva", "application/json", corpo); r.Code != http.StatusGone {
		t.Fatalf("OK senza anteprima: %d %s", r.Code, r.Body)
	}
	r = doBody(t, h, "POST", "/api/inventario/rete/anteprima", "application/json", corpo)
	var ant inventario.Anteprima
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &ant) != nil || ant.Dispositivi == 0 {
		t.Fatalf("anteprima: %d %s", r.Code, r.Body)
	}
	if f := fileIn(t, dir); len(f) != 1 {
		t.Fatalf("l'anteprima ha scritto: %v", f)
	}
	r = doBody(t, h, "POST", "/api/inventario/rete/salva", "application/json", corpo)
	var st statoInventario
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &st) != nil || st.Rete.Scansioni != 1 || st.Rete.Ultima == nil {
		t.Fatalf("OK della scansione: %d %s", r.Code, r.Body)
	}
	if f := fileIn(t, filepath.Join(dir, "Rete")); len(f) != 1 {
		t.Fatalf("file delle scansioni: %v", f)
	}
	if r := doBody(t, h, "POST", "/api/inventario/rete/salva", "application/json", corpo); r.Code != http.StatusGone {
		t.Fatalf("secondo OK della stessa copia: %d %s", r.Code, r.Body)
	}
	mappa.Scan = nil
	r = do(t, h, "GET", "/api/inventario/rete", nil)
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &mappa) != nil || string(mappa.Scan) == "null" || len(mappa.Scan) == 0 ||
		mappa.Dispositivi == 0 || mappa.Firma != st.Rete.Firma || mappa.FirmaScansioni == "" || mappa.FirmaScansioni != st.Rete.FirmaScansioni {
		t.Fatalf("mappa: %d %s", r.Code, r.Body)
	}
	s.WaitInventario()
	if e := statoInv(t, h).Excel; e.Stato != excelAggiornato {
		t.Fatalf("Excel dopo la scansione: %+v", e)
	}
}

// Scansione scritta ma inventario.json che non si aggiorna (qui è rovinato):
// l'OK è riuscito, quindi 200 con l'avviso e l'Excel che parte, e la copia non
// resta per un altro OK, che salverebbe di nuovo la stessa scansione.
func TestInventarioReteAvvisoAggiornato(t *testing.T) {
	s := infraServer()
	s.InventarioDir = filepath.Join(t.TempDir(), "Inventario")
	s.Asset = func(context.Context) (*asset.Asset, error) { return pcFinto(), nil }
	conMotore(t, s)
	h := s.Handler()
	dir := scegli(t, h, `{"nuova":"Clinica Rossi"}`).Scelta.Cartella
	if r := doBody(t, h, "POST", "/api/inventory", "application/json", `{"authorized":true}`); r.Code != http.StatusAccepted {
		t.Fatalf("scansione: %d %s", r.Code, r.Body)
	}
	s.WaitInventory()
	var inv inventoryState
	if r := do(t, h, "GET", "/api/inventory", nil); r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &inv) != nil || inv.Result == nil {
		t.Fatalf("risultato della scansione: %d %s", r.Code, r.Body)
	}
	corpo := jsonDi(t, map[string]string{"sottorete": inv.Result.Subnet, "inizio": inv.Result.StartedAt})
	if r := doBody(t, h, "POST", "/api/inventario/rete/anteprima", "application/json", corpo); r.Code != 200 {
		t.Fatalf("anteprima: %d %s", r.Code, r.Body)
	}
	if err := os.WriteFile(filepath.Join(dir, "inventario.json"), []byte("{"), 0o644); err != nil {
		t.Fatal(err)
	}
	r := doBody(t, h, "POST", "/api/inventario/rete/salva", "application/json", corpo)
	var st statoInventario
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &st) != nil || st.Rete.Scansioni != 1 ||
		!strings.HasPrefix(st.Avviso, "Data di aggiornamento della struttura non scritta: inventario.json non si legge") {
		t.Fatalf("OK della scansione: %d %s", r.Code, r.Body)
	}
	if r := doBody(t, h, "POST", "/api/inventario/rete/salva", "application/json", corpo); r.Code != http.StatusGone {
		t.Fatalf("secondo OK: %d %s", r.Code, r.Body)
	}
	if f := fileIn(t, filepath.Join(dir, "Rete")); len(f) != 1 {
		t.Fatalf("file delle scansioni: %v", f)
	}
	s.WaitInventario()
	if e := statoInv(t, h).Excel; e.Stato != excelErrore || !strings.Contains(e.Errore, "inventario.json") {
		t.Fatalf("Excel dopo la scansione: %+v", e)
	}
}

// Le API dell'inventario hanno le stesse protezioni di Host e Origin delle altre.
func TestInventarioGuard(t *testing.T) {
	s, n := invServer(t)
	h := s.Handler()
	evil := map[string]string{"Origin": "https://evil.example", "Content-Type": "application/json"}
	for _, c := range rotteInventario {
		hdrs := []map[string]string{{"Host": "evil.example:8737"}, {"Sec-Fetch-Site": "cross-site"}}
		if c.method != "GET" {
			hdrs = append(hdrs, evil)
		}
		for _, hdr := range hdrs {
			if r := do(t, h, c.method, c.url, hdr); r.Code != http.StatusForbidden {
				t.Fatalf("%s %s %v: %d", c.method, c.url, hdr, r.Code)
			}
		}
	}
	if _, err := os.Stat(s.InventarioDir); !errors.Is(err, os.ErrNotExist) || n.Load() != 0 || s.NomiInSospeso() {
		t.Fatal("una richiesta rifiutata ha toccato l'inventario")
	}
}

// TestEsempioExcel scrive un Excel di esempio con tre PC e una scansione
// della rete della clinica dimostrativa: ESEMPIO_XLSX=<percorso>.
func TestEsempioExcel(t *testing.T) {
	dest := os.Getenv("ESEMPIO_XLSX")
	if dest == "" {
		t.Skip("solo con ESEMPIO_XLSX=<percorso dell'Excel di esempio>")
	}
	s, _ := invServer(t)
	conMotore(t, s)
	h := s.Handler()
	scegli(t, h, `{"nuova":"Clinica Rossi"}`)
	base := clinica(t)
	var fix struct {
		Infra struct {
			Inventory struct {
				Hosts []struct {
					IP   string `json:"ip"`
					MAC  string `json:"mac"`
					Name string `json:"name"`
				} `json:"hosts"`
			} `json:"inventory"`
		} `json:"infra"`
	}
	if err := json.Unmarshal(base, &fix); err != nil {
		t.Fatal(err)
	}
	for i, p := range []struct {
		nome, stanza, utente string
		host                 int
	}{
		{"Ambulatorio 1", "Piano terra", `CLINICA\dott.verdi`, 4},
		{"Ambulatorio 2", "Piano terra", `CLINICA\dott.neri`, 5},
		{"Ambulatorio 3", "Primo piano", `CLINICA\dott.gialli`, 6},
	} {
		hst := fix.Infra.Inventory.Hosts[p.host]
		nomePC := strings.ToUpper(strings.SplitN(hst.Name, ".", 2)[0])
		var sc map[string]any
		if err := json.Unmarshal(base, &sc); err != nil {
			t.Fatal(err)
		}
		agent := sc["agent"].(map[string]any)
		agent["host"], agent["startedAt"] = nomePC, fmt.Sprintf("2026-10-14T09:%02d:00Z", 20+i)
		ad := sc["adapters"].([]any)[0].(map[string]any)
		ad["mac"], ad["ipv4"] = hst.MAC, []string{hst.IP + "/24"}
		b, err := json.Marshal(sc)
		if err != nil {
			t.Fatal(err)
		}
		a := &asset.Asset{Utente: p.utente, NomeComputer: nomePC, Produttore: "Dell Inc.", Modello: "OptiPlex 7090",
			Seriale: fmt.Sprintf("SN-ESEMPIO-%d", i+1), UUID: fmt.Sprintf("4C4C4544-0042-3510-8051-B4C04F4A37%02d", i+10),
			Rete: &asset.Rete{IP: []string{hst.IP}, MAC: hst.MAC}}
		s.Asset = func(context.Context) (*asset.Asset, error) { return a, nil }
		analisi := analisiFinta(t, s, b)
		s.WaitInventario()
		c := controllo(t, h)
		if r := salva(t, h, okDialogo{Analisi: analisi, Esito: c.Esito, Nomi: inventario.Nomi{Nome: p.nome, Stanza: p.stanza}}); r.Code != 200 {
			t.Fatalf("OK di %s: %d %s", p.nome, r.Code, r.Body)
		}
		s.WaitInventario()
	}
	var v struct {
		Infra struct {
			Inventory scan.Inventory `json:"inventory"`
		} `json:"infra"`
	}
	if err := json.Unmarshal(base, &v); err != nil {
		t.Fatal(err)
	}
	inv := v.Infra.Inventory
	s.invMu.Lock()
	s.invLast = &inv
	s.invMu.Unlock()
	corpo := jsonDi(t, map[string]string{"sottorete": inv.Subnet, "inizio": inv.StartedAt})
	for _, url := range []string{"/api/inventario/rete/anteprima", "/api/inventario/rete/salva"} {
		if r := doBody(t, h, "POST", url, "application/json", corpo); r.Code != 200 {
			t.Fatalf("%s: %d %s", url, r.Code, r.Body)
		}
	}
	s.WaitInventario()
	e := statoInv(t, h).Excel
	if e.Stato != excelAggiornato {
		t.Fatalf("Excel: %+v", e)
	}
	b, err := os.ReadFile(e.File)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(dest, b, 0o644); err != nil {
		t.Fatal(err)
	}
	t.Logf("Excel di esempio: %s", dest)
}
