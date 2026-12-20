package inventario

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"lanterna/internal/asset"
)

// motoreRete registra l'ingresso della rete e dà l'esito che gli si passa.
type motoreRete struct {
	motoreFinto
	ingresso []byte
	esito    []byte
}

func (m *motoreRete) Rete(b []byte) ([]byte, error) {
	m.ingresso = b
	return m.esito, nil
}

func TestSalvaRete(t *testing.T) {
	dir := nuova(t)
	inv := json.RawMessage(`{"subnet":"192.168.1.0/24","hosts":[{"ip":"192.168.1.1"}]}`)
	sc := Scansione{Salvato: "2026-12-17T10:15:00+01:00", NomeComputer: "PC-01", Inventory: inv}
	nome, err := SalvaRete(dir, sc, "0.14.0")
	if err != nil || nome != "20261217-101500-PC-01.json" {
		t.Fatalf("%q %v", nome, err)
	}
	var f map[string]json.RawMessage
	b, _ := os.ReadFile(filepath.Join(dir, "Rete", nome))
	if err := json.Unmarshal(b, &f); err != nil || len(f) != 5 || string(f["schema"]) != "1" ||
		string(f["salvato"]) != `"2026-12-17T10:15:00+01:00"` || string(f["polaris"]) != `"0.14.0"` ||
		string(f["nomeComputer"]) != `"PC-01"` || string(f["inventory"]) != string(inv) {
		t.Fatalf("file: %s %v", b, err)
	}
	if nome, err := SalvaRete(dir, sc, "0.14.0"); err != nil || nome != "20261217-101500-PC-01-2.json" {
		t.Fatalf("stesso secondo: %q %v", nome, err)
	}
	for _, c := range []struct{ salvato, nomeComputer, want string }{
		{"2026-12-17T10:16:00+01:00", "PC:01", "20261217-101600-PC-01.json"},
		{"2026-12-17T10:17:00+01:00", "", "20261217-101700-PC.json"},
	} {
		if nome, err := SalvaRete(dir, Scansione{Salvato: c.salvato, NomeComputer: c.nomeComputer, Inventory: inv}, "t"); err != nil || nome != c.want {
			t.Fatalf("%q: %q %v", c.nomeComputer, nome, err)
		}
	}
	if st := Leggi(dir); st.Scansioni != 4 || st.Aggiornato != "2026-12-17T10:17:00+01:00" || st.Errore != "" {
		t.Fatalf("stato: %+v", st)
	}
	// Una scansione salvata è un salvataggio vero anche senza PC (E4).
	if s, err := Trova(filepath.Dir(dir), filepath.Base(dir)); err != nil || s.PC != 0 || s.Salvato != "2026-12-17T10:17:00+01:00" {
		t.Fatalf("struttura: %+v %v", s, err)
	}
	if _, err := SalvaRete(dir, Scansione{Salvato: "17/12/2026", Inventory: inv}, "t"); err == nil {
		t.Fatal("ora non valida accettata")
	}
	if _, err := SalvaRete(filepath.Join(t.TempDir(), "x"), sc, "t"); !errors.Is(err, ErrNonAttivo) {
		t.Fatalf("senza struttura: %v", err)
	}
	nessunTemp(t, dir)
}

// Se inventario.json non si aggiorna (qui è rovinato; su Windows basta che sia
// in sola lettura o aperto da un altro programma) la scansione è già scritta:
// SalvaRete dà il suo nome con un Avviso, perché non va salvata di nuovo.
func TestSalvaReteSenzaAggiornato(t *testing.T) {
	dir := nuova(t)
	scrivi(t, filepath.Join(dir, "inventario.json"), "{")
	sc := Scansione{Salvato: "2026-12-17T10:00:00+01:00", NomeComputer: "PC-01", Inventory: json.RawMessage(`{}`)}
	nome, err := SalvaRete(dir, sc, "t")
	var avviso Avviso
	if nome != "20261217-100000-PC-01.json" || !errors.As(err, &avviso) ||
		!strings.HasPrefix(err.Error(), "Data di aggiornamento della struttura non scritta: inventario.json non si legge") {
		t.Fatalf("%q %v", nome, err)
	}
	if f := elencoFile(t, filepath.Join(dir, "Rete")); !slices.Equal(f, []string{".", nome}) {
		t.Fatalf("Rete: %q", f)
	}
}

// L'ultima scansione della pagina è la più recente per ora vera, come per il
// motore e l'Excel: il nome del file segue l'ora locale di chi ha salvato, e un
// file copiato a mano può avere un altro nome.
func TestUltimaPerOraVera(t *testing.T) {
	dir := nuova(t)
	for _, sc := range []Scansione{
		{Salvato: "2026-12-17T10:00:00+01:00", NomeComputer: "PC-A", Inventory: json.RawMessage(`{}`)},
		{Salvato: "2026-12-17T09:30:00Z", NomeComputer: "PC-B", Inventory: json.RawMessage(`{}`)}, // le 10:30 in Italia
	} {
		if _, err := SalvaRete(dir, sc, "t"); err != nil {
			t.Fatal(err)
		}
	}
	scrivi(t, filepath.Join(dir, "Rete", "copia.json"), `{"schema":1,"salvato":"2026-12-01T08:00:00+01:00","nomeComputer":"PC-VECCHIO","inventory":{}}`)
	if st := Leggi(dir); st.Errore != "" || st.Ultima == nil || *st.Ultima != (UltimaScansione{Salvato: "2026-12-17T09:30:00Z", NomeComputer: "PC-B"}) {
		t.Fatalf("ultima: %+v (errore %q)", st.Ultima, st.Errore)
	}
	// A parità d'ora vale l'ordine del motore: l'ultima del suo elenco.
	for _, pc := range []string{"PC-D", "PC-C"} {
		if _, err := SalvaRete(dir, Scansione{Salvato: "2026-12-17T11:00:00+01:00", NomeComputer: pc, Inventory: json.RawMessage(`{}`)}, "t"); err != nil {
			t.Fatal(err)
		}
	}
	st := Leggi(dir)
	mu.Lock()
	in, err := ingressoRete(dir)
	mu.Unlock()
	if err != nil || st.Ultima == nil || st.Ultima.NomeComputer != "PC-D" || in.Scansioni[len(in.Scansioni)-1].NomeComputer != "PC-D" {
		t.Fatalf("stessa ora: %+v %v", st.Ultima, err)
	}
}

func TestReteIngresso(t *testing.T) {
	dir := nuova(t)
	a := pcDiProva()
	a.Rete.MAC = "AA:BB:CC:DD:EE:03"
	salvaPC(t, dir, a, json.RawMessage(`{"schema":1,"adapters":[
		{"name":"Ethernet","kind":"ethernet","mac":"AA-BB-CC-DD-EE-01","ipv4":["192.168.1.20/24"]},
		{"name":"Wi-Fi","kind":"wifi","mac":"aa:bb:cc:dd:ee:02","ipv4":["192.168.1.21/24"]}]}`))
	salvaPC(t, dir, &asset.Asset{NomeComputer: "PC-2"}, nil)
	if err := ImpostaNomi(dir, map[string]Nomi{idProva: {Nome: "Reception 1", Stanza: "Ingresso"}}); err != nil {
		t.Fatal(err)
	}
	// Il nome del file segue l'ora locale di chi ha salvato: l'ordine è quello dell'ora vera.
	for _, sc := range []Scansione{
		{Salvato: "2026-12-17T10:00:00+01:00", NomeComputer: "PC-A", Inventory: json.RawMessage(`{"subnet":"192.168.1.0/24"}`)},
		{Salvato: "2026-12-17T09:30:00Z", NomeComputer: "PC-B", Inventory: json.RawMessage(`{"subnet":"192.168.2.0/24"}`)},
	} {
		if _, err := SalvaRete(dir, sc, "t"); err != nil {
			t.Fatal(err)
		}
	}
	m := &motoreRete{esito: []byte(`{"dispositivi":[{"nome":"Router","ip":"192.168.1.1"}],"postazioni":{"` + idProva +
		`":{"stato":"visto","ip":"192.168.1.20"}},"collegamenti":[],"mappa":{"larghezza":10,"altezza":5},"scan":null,"opzioni":null,"reti":["192.168.1.0/24"]}`)}
	nuovaSc := &Scansione{Salvato: "2026-12-18T09:00:00+01:00", NomeComputer: "PC-03", Inventory: json.RawMessage(`{"subnet":"192.168.1.0/24"}`)}
	e, err := Rete(dir, m, nuovaSc)
	if err != nil || len(e.Dispositivi) != 1 || e.Dispositivi[0].Nome != "Router" || e.Postazioni[idProva].Stato != "visto" ||
		e.Mappa.Larghezza != 10 || !slices.Equal(e.Reti, []string{"192.168.1.0/24"}) {
		t.Fatalf("esito: %+v %v", e, err)
	}
	var in IngressoRete
	if err := json.Unmarshal(m.ingresso, &in); err != nil {
		t.Fatal(err)
	}
	if len(in.PC) != 2 || in.PC[0].ID != "PC-2" || in.PC[0].Nome != "PC-2" || in.PC[0].MAC != nil {
		t.Fatalf("PC senza analisi: %+v", in.PC)
	}
	if p := in.PC[1]; p.ID != idProva || p.Nome != "Reception 1" || p.Stanza != "Ingresso" || p.NomeComputer != "PC-RECEPTION" ||
		!slices.Equal(p.MAC, []string{"aa:bb:cc:dd:ee:01", "aa:bb:cc:dd:ee:02", "aa:bb:cc:dd:ee:03"}) ||
		!slices.Equal(p.IPv4, []string{"192.168.1.20/24", "192.168.1.21/24"}) {
		t.Fatalf("PC: %+v", p)
	}
	if s := in.Scansioni; len(s) != 2 || s[0].File != "20261217-100000-PC-A" || s[1].File != "20261217-093000-PC-B" ||
		s[1].NomeComputer != "PC-B" || string(s[1].Inventory) != `{"subnet":"192.168.2.0/24"}` {
		t.Fatalf("scansioni: %+v", s)
	}
	if in.Nuova == nil || in.Nuova.NomeComputer != "PC-03" {
		t.Fatalf("nuova: %+v", in.Nuova)
	}
	if _, err := Rete(dir, nil, nil); err == nil || err.Error() != "Motore di analisi non disponibile" {
		t.Fatalf("senza motore: %v", err)
	}
	scrivi(t, filepath.Join(dir, "Rete", "20261219-090000-PC-C.json"), `{`)
	if _, err := Rete(dir, m, nil); err == nil || !strings.Contains(err.Error(), `Rete\20261219-090000-PC-C.json`) {
		t.Fatalf("scansione rovinata: %v", err)
	}
}
