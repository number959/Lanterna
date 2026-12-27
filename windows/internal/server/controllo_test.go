package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"lanterna/internal/defender"
	"lanterna/internal/trasferimento/ritorno"
)

// Il controllo virus di un percorso: parte, si legge e sceglie la cartella solo dalla pagina con la chiave, e i file
// infetti di una copia restano fuori dal ritorno finché un controllo nuovo non li trova puliti.
func TestControlloVirus(t *testing.T) {
	s := newServer()
	s.Trasferimento = &TrasferimentoDip{}
	h := s.Handler()
	const penna, copia = `E:\`, `E:\SalvaDati_PC_2026-12-26_2300`
	infetto := copia + `\Utenti\mario\Documents\gioco.exe`
	trovate := []defender.Found{{Name: "Trojan:Win32/Prova", Files: []string{infetto, `E:\altro.exe`}}}
	var fatti []string
	var errore error
	var aspetta chan struct{}
	s.DefenderRun = func(_ context.Context, action, path string, _ func(*defender.Prep)) (*defender.Result, error) {
		fatti = append(fatti, action+" "+path)
		if aspetta != nil {
			<-aspetta
		}
		if errore != nil {
			return nil, errore
		}
		return &defender.Result{Action: action, Path: path, Found: trovate, NewThreats: len(trovate), Message: "Trovata 1 minaccia."}, nil
	}
	s.ScegliCartella = func() (string, error) { return penna + "Foto", nil }

	chiama := func(metodo, via, corpo string, conChiave bool) *httptest.ResponseRecorder {
		r := httptest.NewRequest(metodo, "http://127.0.0.1:8737"+via, strings.NewReader(corpo))
		if corpo != "" {
			r.Header.Set("Content-Type", "application/json")
		}
		if conChiave {
			s.trasf.mu.Lock()
			s.trasf.cookie = "segreto"
			s.trasf.mu.Unlock()
			r.AddCookie(&http.Cookie{Name: nomeCookie(r), Value: "segreto"})
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	controlla := func(path string) {
		t.Helper()
		corpo, _ := json.Marshal(map[string]string{"action": "custom", "path": path})
		if r := chiama("POST", "/api/defender", string(corpo), true); r.Code != http.StatusAccepted {
			t.Fatalf("avvio: %d %s", r.Code, r.Body)
		}
		s.WaitDefender()
	}

	// Senza la chiave non parte, non si sceglie la cartella e non si vede che cosa si è trovato.
	if r := chiama("POST", "/api/defender", `{"action":"custom","path":"E:\\"}`, false); r.Code != http.StatusForbidden {
		t.Fatalf("senza chiave: %d", r.Code)
	}
	if r := chiama("POST", "/api/defender/cartella", `{}`, false); r.Code != http.StatusForbidden {
		t.Fatalf("cartella senza chiave: %d", r.Code)
	}
	if r := chiama("POST", "/api/defender", `{"action":"custom"}`, true); r.Code != http.StatusBadRequest {
		t.Fatalf("senza percorso: %d", r.Code)
	}
	if r := chiama("POST", "/api/defender/cartella", `{}`, true); r.Code != http.StatusOK || !strings.Contains(r.Body.String(), `Foto`) {
		t.Fatalf("cartella: %d %s", r.Code, r.Body)
	}
	controlla(penna)
	if r := chiama("GET", "/api/defender", "", false); strings.Contains(r.Body.String(), "gioco.exe") || strings.Contains(r.Body.String(), "SalvaDati") || strings.Contains(r.Body.String(), "path") {
		t.Fatalf("percorsi senza chiave: %s", r.Body)
	}
	var st defenderState
	if err := json.Unmarshal(chiama("GET", "/api/defender", "", true).Body.Bytes(), &st); err != nil || st.Path != penna || st.Result == nil || st.Result.Path != penna || len(st.Result.Found) != 1 {
		t.Fatalf("esito: %+v %v", st, err)
	}

	// Il controllo della penna vale anche per la copia che ci sta dentro; un altro disco e un altro nome no.
	if got := s.infetti(copia); !slices.Equal(got, []string{infetto}) {
		t.Fatalf("infetti della copia: %q", got)
	}
	if got := s.infetti(strings.ToLower(copia)); len(got) != 1 {
		t.Fatalf("maiuscole: %q", got)
	}
	if got := append(s.infetti(copia+"-2"), s.infetti(`F:\`)...); len(got) != 0 {
		t.Fatalf("infetti di un'altra copia: %q", got)
	}
	// Un controllo che non finisce non cancella quello che si sa.
	errore = errors.New("interrotto")
	controlla(copia)
	if len(s.infetti(copia)) != 1 {
		t.Fatal("un controllo non riuscito ha dimenticato il file infetto")
	}
	// Uno finito della sola copia vale per la copia: il resto della penna resta com'era.
	errore, trovate = nil, nil
	controlla(copia)
	if got := s.infetti(penna); !slices.Equal(got, []string{`E:\altro.exe`}) {
		t.Fatalf("dopo il controllo della copia: %q", got)
	}
	if want := []string{"custom " + penna, "custom " + copia, "custom " + copia}; !slices.Equal(fatti, want) {
		t.Fatalf("controlli: %q", fatti)
	}

	// Finché un controllo è in corso il ritorno non parte, nemmeno da un'altra finestra.
	aspetta = make(chan struct{})
	if r := chiama("POST", "/api/defender", `{"action":"custom","path":"E:\\"}`, true); r.Code != http.StatusAccepted {
		t.Fatalf("avvio: %d %s", r.Code, r.Body)
	}
	if r := chiama("POST", "/api/trasferimento/ritorno", `{"copia":"x"}`, true); r.Code != http.StatusConflict || !strings.Contains(r.Body.String(), "controllo virus") {
		t.Fatalf("ritorno durante il controllo: %d %s", r.Code, r.Body)
	}
	close(aspetta)
	s.WaitDefender()

	// L'anteprima del ritorno li riceve da qui, non dalla pagina.
	var r ritorno.RichiestaRitorno
	if err := json.Unmarshal([]byte(`{"copia":"x","scelte":{"infetti":["y"],"Infetti":["y"]}}`), &r); err != nil || len(r.Scelte.Infetti) != 0 {
		t.Fatalf("infetti dalla pagina: %q %v", r.Scelte.Infetti, err)
	}
}

// Prima si prepara Defender, poi si guarda: la pagina sa a che punto è, e con che cosa guarda già mentre guarda.
func TestControlloVirusSiPrepara(t *testing.T) {
	s := newServer()
	h := s.Handler()
	stato := func() (st defenderState) {
		t.Helper()
		if err := json.Unmarshal(do(t, h, "GET", "/api/defender", nil).Body.Bytes(), &st); err != nil {
			t.Fatal(err)
		}
		return st
	}
	prep := defender.Prep{UpdateError: "non è finito in tempo", Network: defender.Offline}
	preparato, guardato := make(chan struct{}), make(chan struct{})
	s.DefenderRun = func(_ context.Context, action, path string, pronto func(*defender.Prep)) (*defender.Result, error) {
		<-preparato
		pronto(&prep)
		preparato <- struct{}{}
		<-guardato
		return &defender.Result{Action: action, Path: path, Prep: &prep}, nil
	}
	for giro := range 2 { // al secondo giro la preparazione del primo non vale più
		if err := s.startDefender(defender.Custom, `E:\`); err != nil {
			t.Fatal(err)
		}
		if st := stato(); !st.Running || st.Prep != nil {
			t.Fatalf("giro %d, si prepara: %+v", giro, st)
		}
		preparato <- struct{}{}
		<-preparato
		if st := stato(); !st.Running || st.Prep == nil || *st.Prep != prep || st.StartedAt == "" {
			t.Fatalf("giro %d, guarda: %+v", giro, st)
		}
		guardato <- struct{}{}
		s.WaitDefender()
		if st := stato(); st.Running || st.Error != "" {
			t.Fatalf("giro %d, finito: %+v", giro, st)
		}
	}
}
