package server

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"lanterna/internal/storico"
)

const stelleProva = `{"pc":[["ok","38 s"],["ok","41 %"],["problema","4 %"],["niente",""]]}`

// analisiConRouter fa finire un'analisi di tot minuti fa, dietro il router con quel MAC. Dà il corpo da mandare.
func analisiConRouter(t *testing.T, s *Server, minutiFa int, mac string) string {
	t.Helper()
	inizio := time.Now().Add(-time.Duration(minutiFa) * time.Minute).UTC().Format(time.RFC3339)
	sc := `{"schema":1,"agent":{"startedAt":"` + inizio + `"},"gateway":{"ip":"192.168.1.1","mac":"` + mac + `"}}`
	return `{"analisi":"` + analisiFinta(t, s, []byte(sc)) + `","stelle":` + stelleProva + `}`
}

func TestStorico(t *testing.T) {
	p := trasfServer(t)
	file := filepath.Join(p.d.CartellaDati, "storico.json")
	p.rifiuta(t, "POST", "/api/storico", `{"analisi":"2026-12-22T10:00:00Z","stelle":`+stelleProva+`}`, 409, "Queste stelle non sono dell'ultima analisi.")

	prima := analisiConRouter(t, p.s, 90, "aa:bb:cc:00:11:22")
	if rec := do(t, p.h, "POST", "/api/storico", map[string]string{"Content-Type": "application/json"}); rec.Code != 403 {
		t.Errorf("senza la chiave della finestra: %d %s", rec.Code, rec.Body)
	}
	if _, err := os.Stat(file); err == nil {
		t.Fatal("ha scritto lo storico senza chiave")
	}
	var voci []storico.Voce
	p.chiede(t, "POST", "/api/storico", prima, 200, &voci)
	if len(voci) != 1 || voci[0].Stelle["pc"][2] != [2]string{"problema", "4 %"} {
		t.Fatalf("prima analisi: %+v", voci)
	}
	// Riaprire la pagina rimanda la stessa analisi: resta una voce sola.
	p.chiede(t, "POST", "/api/storico", prima, 200, &voci)
	if len(voci) != 1 {
		t.Fatalf("la stessa analisi due volte: %+v", voci)
	}

	// Un'altra rete, poi di nuovo la prima: ognuna ha le sue.
	altra := analisiConRouter(t, p.s, 60, "aa:bb:cc:00:11:33")
	p.rifiuta(t, "POST", "/api/storico", prima, 409, "Queste stelle non sono dell'ultima analisi.")
	p.chiede(t, "POST", "/api/storico", altra, 200, &voci)
	if len(voci) != 1 {
		t.Fatalf("un'altra rete vede %d analisi", len(voci))
	}
	p.chiede(t, "POST", "/api/storico", analisiConRouter(t, p.s, 0, "aa:bb:cc:00:11:22"), 200, &voci)
	if len(voci) != 2 || !voci[0].Quando.Before(voci[1].Quando) {
		t.Fatalf("la prima rete: %+v", voci)
	}

	b, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	for _, no := range []string{"192.168", "aa:bb", "aabbcc"} {
		if strings.Contains(strings.ToLower(string(b)), no) {
			t.Errorf("nello storico c'è un indirizzo (%s)", no)
		}
	}
}

// Senza il MAC del router non si sa di quale rete è l'analisi: non si scrive e la striscia non c'è.
func TestStoricoReteIgnota(t *testing.T) {
	p := trasfServer(t)
	if got := p.chiede(t, "POST", "/api/storico", analisiConRouter(t, p.s, 0, ""), 200, nil); strings.TrimSpace(got) != "[]" {
		t.Errorf("rete ignota: %s", got)
	}
	if _, err := os.Stat(filepath.Join(p.d.CartellaDati, "storico.json")); err == nil {
		t.Error("ha scritto un'analisi di una rete che non conosce")
	}
}

func TestStoricoCorpoSbagliato(t *testing.T) {
	p := trasfServer(t)
	buono := analisiConRouter(t, p.s, 0, "aa:bb:cc:00:11:22")
	for cosa, corpo := range map[string]string{
		"non JSON":       "{",
		"tre stelle":     strings.Replace(buono, `,["niente",""]`, "", 1),
		"altro giudizio": strings.Replace(buono, `"niente"`, `"mario"`, 1),
	} {
		var e map[string]string
		if r := doChiave(t, p.h, "POST", "/api/storico", corpo); r.Code != 400 || json.Unmarshal(r.Body.Bytes(), &e) != nil || e["error"] == "" {
			t.Errorf("%s: %d %s", cosa, r.Code, r.Body)
		}
	}
}
