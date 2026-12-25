package inventario

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"

	"lanterna/internal/asset"
)

// motoreFinto dà un riassunto fisso e un documento con versione e ora ricevute.
type motoreFinto struct{ err error }

func (m motoreFinto) Riassunto(scan []byte, versione, generato string) ([]byte, error) {
	if m.err != nil {
		return nil, m.err
	}
	return json.Marshal(map[string]any{"riassunto": Riassunto{Voto: "72 su 100, discreta", Problemi: []Problema{}},
		"html": "<p>" + versione + " " + generato + "</p>"})
}

func (motoreFinto) Rete([]byte) ([]byte, error) { return nil, errors.New("non usato") }

// nuova crea una struttura vuota.
func nuova(t *testing.T) string {
	t.Helper()
	s, err := NuovaStruttura(filepath.Join(t.TempDir(), "Inventario"), "Clinica Rossi")
	if err != nil {
		t.Fatal(err)
	}
	return s.Cartella
}

// salvaPC salva il PC come l'OK del tecnico con i valori iniziali del
// controllo e, se c'è da scegliere, «No, tienili tutti e due»; senza motore.
func salvaPC(t *testing.T, dir string, a *asset.Asset, scan json.RawMessage) Salvato {
	t.Helper()
	ctl, err := Controlla(dir, a)
	if err != nil {
		t.Fatal(err)
	}
	s, err := Salva(dir, Salvataggio{Asset: a, Scan: scan, Versione: "t", Esito: ctl.Esito, Altro: idDi(ctl.Altro), Nomi: ctl.Nomi})
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestControlla(t *testing.T) {
	const u1, u2 = "4c4c4544-0042-3510-8051-b4c04f4a3732", "4c4c4544-0042-3510-8051-b4c04f4a3799"
	const ami = "03000200-0400-0500-0006-000700080009"
	const m1, m2, m3 = "AA:BB:CC:DD:EE:01", "AA:BB:CC:DD:EE:02", "AA:BB:CC:DD:EE:03"
	pcT := func(nome, uuid, seriale, mac string) *asset.Asset {
		a := &asset.Asset{NomeComputer: nome, UUID: uuid, Seriale: seriale}
		if mac != "" {
			a.Rete = &asset.Rete{MAC: mac}
		}
		return a
	}
	biosNonLetto := pcT("PC-1", ami, "", m1)
	biosNonLetto.Errori = map[string]string{"bios": "Accesso negato"}
	for _, c := range []struct {
		caso    string
		salvati []*asset.Asset // salvati in quest'ordine, uno al giorno
		pc      *asset.Asset
		esito   string
		altro   int // indice in salvati; -1 per nessuno
	}{
		{"hardware e nome uguali", []*asset.Asset{pcT("PC-1", u1, "SN1", m1)}, pcT("pc-1", u1, "SN1", m2), EsitoSalvato, 0},
		{"stesso seriale, altro nome", []*asset.Asset{pcT("PC-1", "", "SN1", m1)}, pcT("PC-2", "", "SN1", m1), EsitoStessoSeriale, 0},
		{"hardware ignoto, stesso nome e stessa chiave", []*asset.Asset{pcT("PC-1", "", "", m1)}, pcT("PC-1", "", "", m1), EsitoSalvato, 0},
		{"hardware ignoto, stesso nome, altra chiave", []*asset.Asset{pcT("PC-1", "", "", m1)}, pcT("PC-1", "", "", m2), EsitoStessoNome, 0},
		{"hardware ignoto, stesso nome, senza chiave", []*asset.Asset{pcT("PC-1", "", "", "")}, pcT("PC-1", "", "", ""), EsitoStessoNome, 0},
		{"altro seriale, stesso nome", []*asset.Asset{pcT("PC-1", "", "SN1", m1)}, pcT("PC-1", "", "SN2", m1), EsitoAltroSeriale, 0},
		{"UUID uguale e seriale diverso", []*asset.Asset{pcT("PC-1", u1, "SN1", "")}, pcT("PC-1", u1, "SN2", ""), EsitoSalvato, 0},
		{"hardware diverso, altro nome", []*asset.Asset{pcT("PC-1", u1, "SN1", m1)}, pcT("PC-2", u2, "SN2", m1), EsitoNuovo, -1},
		{"stesso MAC, altro nome", []*asset.Asset{pcT("PC-1", "", "", m1)}, pcT("PC-2", "", "", m1), EsitoNuovo, -1},
		{"seriale Unknown", []*asset.Asset{pcT("PC-1", "", "Unknown", "")}, pcT("PC-2", "", " unknown ", ""), EsitoNuovo, -1},
		{"UUID d'esempio AMI e BIOS non letto", []*asset.Asset{pcT("PC-1", ami, "SN1", m1)}, biosNonLetto, EsitoStessoNome, 0},
		{"vince il più recente", []*asset.Asset{pcT("PC-1", "", "", m1), pcT("PC-1", "", "", m2)}, pcT("PC-1", "", "", m3), EsitoStessoNome, 1},
		{"vince la prima riga della tabella", []*asset.Asset{pcT("PC-1", "", "", m1), pcT("PC-9", "", "SN1", ""), pcT("PC-1", "", "", m3)}, pcT("PC-1", "", "SN1", m2), EsitoStessoSeriale, 1},
	} {
		t.Run(c.caso, func(t *testing.T) {
			dir := nuova(t)
			ids := make([]string, len(c.salvati))
			for i, a := range c.salvati {
				ids[i] = fmt.Sprintf("S%d", i)
				b, _ := json.Marshal(filePC{Schema: Schema, ID: ids[i], Salvato: fmt.Sprintf("2026-12-1%dT10:00:00+01:00", i), Asset: a})
				scrivi(t, filepath.Join(dir, "PC", ids[i]+".json"), string(b))
			}
			ctl, err := Controlla(dir, c.pc)
			if err != nil {
				t.Fatal(err)
			}
			altro, nome := "", c.pc.NomeComputer
			if c.altro >= 0 {
				altro = ids[c.altro]
			}
			if c.esito == EsitoSalvato {
				nome = c.salvati[c.altro].NomeComputer
			}
			if ctl.Esito != c.esito || idDi(ctl.Altro) != altro || ctl.Nomi != (Nomi{Nome: nome}) {
				t.Fatalf("%+v, altro %q; attesi %q, %q, nome %q", ctl, idDi(ctl.Altro), c.esito, altro, nome)
			}
		})
	}
	if _, err := Controlla(filepath.Join(t.TempDir(), "x"), pcDiProva()); !errors.Is(err, ErrNonAttivo) {
		t.Fatalf("senza struttura: %v", err)
	}
}

func TestSalvaNuovo(t *testing.T) {
	dir := nuova(t)
	a := pcDiProva()
	ctl, err := Controlla(dir, a)
	if err != nil || ctl.Esito != EsitoNuovo || ctl.Altro != nil || ctl.Nomi != (Nomi{Nome: "Banco accettazione"}) {
		t.Fatalf("controllo: %+v %v", ctl, err)
	}
	var tnv TestoNonValido
	_, err = Salva(dir, Salvataggio{Asset: a, Esito: EsitoNuovo, Nomi: Nomi{Nome: "  "}, Motore: motoreFinto{}})
	if !errors.As(err, &tnv) || err.Error() != "Scrivi il nome della postazione" {
		t.Fatalf("nome vuoto: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dir, "PC")); !errors.Is(err, fs.ErrNotExist) {
		t.Fatalf("cartella PC creata senza salvare: %v", err)
	}
	scan := json.RawMessage(`{"schema":1}`)
	s, err := Salva(dir, Salvataggio{Asset: a, Scan: scan, Versione: "0.14.0", Esito: EsitoNuovo,
		Nomi: Nomi{Nome: " Reception  1 ", Stanza: "Ingresso"}, Motore: motoreFinto{}})
	if err != nil || s.ID != idProva || s.Nome != "Reception 1" || s.Avviso != "" || s.SenzaNomi {
		t.Fatalf("salvataggio: %+v %v", s, err)
	}
	var f struct {
		Salvato   string          `json:"salvato"`
		Riassunto *Riassunto      `json:"riassunto"`
		Scan      json.RawMessage `json:"scan"`
	}
	b, _ := os.ReadFile(filepath.Join(dir, "PC", s.ID+".json"))
	if err := json.Unmarshal(b, &f); err != nil || f.Riassunto == nil || f.Riassunto.Voto != "72 su 100, discreta" ||
		string(f.Scan) != string(scan) || f.Salvato != s.Salvato {
		t.Fatalf("file del PC: %s %v", b, err)
	}
	if doc, _ := os.ReadFile(filepath.Join(dir, "Documenti", s.ID+".html")); !regexp.MustCompile(`^<p>0\.14\.0 \d\d/\d\d/\d{4} alle \d\d:\d\d</p>$`).Match(doc) {
		t.Fatalf("documento: %s", doc)
	}
	if st := Leggi(dir); st.Aggiornato != s.Salvato || len(st.PC) != 1 || st.PC[0].Nome != "Reception 1" || st.PC[0].Stanza != "Ingresso" {
		t.Fatalf("stato: %+v", st)
	}
	attesi := []string{".", "Documenti", "Documenti/" + idProva + ".html", "PC", "PC/" + idProva + ".json", "inventario.json", "nomi.json"}
	if f := elencoFile(t, dir); !slices.Equal(f, attesi) {
		t.Fatalf("file: %q", f)
	}
}

func TestSalvaGiaSalvato(t *testing.T) {
	dir := aperto(t)
	if err := ImpostaNomi(dir, map[string]Nomi{idProva: {Nome: "Reception 1", Note: "nota"}}); err != nil {
		t.Fatal(err)
	}
	// Lettura con il BIOS e i programmi in errore.
	a := pcDiProva()
	a.Seriale, a.BIOS, a.Programmi = "", "", nil
	a.Errori = map[string]string{"bios": "Accesso negato", "programmi": "Tempo scaduto"}
	ctl, err := Controlla(dir, a)
	if err != nil || ctl.Esito != EsitoSalvato || idDi(ctl.Altro) != idProva || ctl.Nomi != (Nomi{Nome: "Reception 1", Note: "nota"}) {
		t.Fatalf("controllo: %+v %v", ctl, err)
	}
	ctl.Nomi.Stanza = "Ingresso"
	s, err := Salva(dir, Salvataggio{Asset: a, Esito: ctl.Esito, Altro: idProva, Nomi: ctl.Nomi, Motore: motoreFinto{}})
	if err != nil || s.ID != idProva {
		t.Fatalf("salvataggio: %+v %v", s, err)
	}
	var f filePC
	b, _ := os.ReadFile(filepath.Join(dir, "PC", idProva+".json"))
	if err := json.Unmarshal(b, &f); err != nil || f.Asset.Seriale != "SN123" || f.Asset.BIOS != "2.10.0" ||
		len(f.Asset.Programmi) != 2 || len(f.Asset.Errori) != 0 || f.Chiave != "uuid:4C4C4544-0042-3510-8051-B4C04F4A3732" {
		t.Fatalf("parti non lette: %+v %v", f.Asset, err)
	}
	if a.Seriale != "" || len(a.Errori) != 2 {
		t.Fatalf("la lettura del server è cambiata: %+v", a)
	}
	if st := Leggi(dir); len(st.PC) != 1 || st.PC[0].Stanza != "Ingresso" || st.PC[0].Note != "nota" {
		t.Fatalf("stato: %+v", st.PC)
	}
}

func TestSalvaSostituisci(t *testing.T) {
	dir := nuova(t)
	if _, err := Salva(dir, Salvataggio{Asset: pcDiProva(), Esito: EsitoNuovo, Nomi: Nomi{Nome: "Reception 1"}, Motore: motoreFinto{}}); err != nil {
		t.Fatal(err)
	}
	altro := salvaPC(t, dir, &asset.Asset{NomeComputer: "PC-2"}, nil)
	a := pcDiProva()
	a.NomeComputer = "PC-NUOVO"
	ctl, err := Controlla(dir, a)
	if err != nil || ctl.Esito != EsitoStessoSeriale || idDi(ctl.Altro) != idProva || ctl.Altro.Nome != "Reception 1" ||
		ctl.Nomi.Nome != "Banco accettazione" {
		t.Fatalf("controllo: %+v %v", ctl, err)
	}
	s, err := Salva(dir, Salvataggio{Asset: a, Esito: ctl.Esito, Altro: idProva, Sostituisci: true, Nomi: Nomi{Nome: "Reception 1"}, Motore: motoreFinto{}})
	nuovo := "PC-NUOVO_uuid-4C4C4544-0042-3510-8051-B4C04F4A3732"
	if err != nil || s.ID != nuovo || s.Avviso != "" {
		t.Fatalf("salvataggio: %+v %v", s, err)
	}
	if f := elencoFile(t, filepath.Join(dir, "PC")); !slices.Equal(f, []string{".", altro.ID + ".json", nuovo + ".json"}) {
		t.Fatalf("PC: %q", f)
	}
	if f := elencoFile(t, filepath.Join(dir, "Documenti")); !slices.Equal(f, []string{".", nuovo + ".html"}) {
		t.Fatalf("Documenti: %q", f)
	}
	v := elencoFile(t, filepath.Join(dir, "Vecchi"))
	if len(v) != 5 || !regexp.MustCompile(`^Documenti/`+idProva+`-\d{8}-\d{6}\.html$`).MatchString(v[2]) ||
		!regexp.MustCompile(`^PC/`+idProva+`-\d{8}-\d{6}\.json$`).MatchString(v[4]) {
		t.Fatalf("Vecchi: %q", v)
	}
	n, err := leggiNomi(dir)
	if _, ok := n.PC[idProva]; ok || err != nil || n.PC[nuovo].Nome != "Reception 1" || n.PC[altro.ID].Nome != "PC-2" {
		t.Fatalf("nomi: %+v %v", n.PC, err)
	}
	nessunTemp(t, dir)
}

func TestSalvaSostituisciInterrotto(t *testing.T) {
	dir := aperto(t)
	t.Cleanup(func() { spostaVecchio = rinomina })
	spostaVecchio = func(_, _ string) error { return errors.New("penna tolta") }
	a := pcDiProva()
	a.NomeComputer = "PC-NUOVO"
	s, err := Salva(dir, Salvataggio{Asset: a, Esito: EsitoStessoSeriale, Altro: idProva, Sostituisci: true, Nomi: Nomi{Nome: "Reception 1"}})
	if err != nil || !strings.Contains(s.Avviso, "penna tolta") || !strings.Contains(s.Avviso, `Vecchi\PC`) {
		t.Fatalf("salvataggio: %+v %v", s, err)
	}
	if f := elencoFile(t, filepath.Join(dir, "PC")); !slices.Equal(f, []string{".", s.ID + ".json", idProva + ".json"}) {
		t.Fatalf("PC: %q", f)
	}
	n, err := leggiNomi(dir)
	if _, ok := n.PC[idProva]; ok || err != nil || n.PC[s.ID].Nome != "Reception 1" {
		t.Fatalf("nomi: %+v %v", n.PC, err)
	}
}

// Se il file del PC sostituito va in Vecchi\PC ma il suo documento no (per
// esempio è aperto in Word), l'avviso parla del documento rimasto in Documenti.
func TestSalvaSostituisciDocumentoBloccato(t *testing.T) {
	dir := nuova(t)
	if _, err := Salva(dir, Salvataggio{Asset: pcDiProva(), Esito: EsitoNuovo, Nomi: Nomi{Nome: "Reception 1"}, Motore: motoreFinto{}}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { spostaVecchio = rinomina })
	spostaVecchio = func(da, a string) error {
		if strings.HasSuffix(da, ".html") {
			return errors.New("file aperto in un altro programma")
		}
		return rinomina(da, a)
	}
	a := pcDiProva()
	a.NomeComputer = "PC-NUOVO"
	s, err := Salva(dir, Salvataggio{Asset: a, Esito: EsitoStessoSeriale, Altro: idProva, Sostituisci: true, Nomi: Nomi{Nome: "Reception 1"}, Motore: motoreFinto{}})
	if want := `Il documento del PC sostituito è rimasto nella cartella Documenti (file aperto in un altro programma): spostalo a mano in Vecchi\Documenti`; err != nil || s.Avviso != want {
		t.Fatalf("salvataggio: %+v %v", s, err)
	}
	if f := elencoFile(t, filepath.Join(dir, "PC")); !slices.Equal(f, []string{".", s.ID + ".json"}) {
		t.Fatalf("PC: %q", f)
	}
	if f := elencoFile(t, filepath.Join(dir, "Documenti")); !slices.Equal(f, []string{".", s.ID + ".html", idProva + ".html"}) {
		t.Fatalf("Documenti: %q", f)
	}
}

func TestSalvaIDUsato(t *testing.T) {
	dir := nuova(t)
	for i, want := range []string{"PC-1", "PC-1_2", "PC-1_3"} {
		if s := salvaPC(t, dir, &asset.Asset{NomeComputer: "PC-1"}, nil); s.ID != want {
			t.Fatalf("salvataggio %d: %q, atteso %q", i+1, s.ID, want)
		}
	}
	// Su Windows pc-1.json e PC-1.json sono lo stesso file.
	if s := salvaPC(t, dir, &asset.Asset{NomeComputer: "pc 1"}, nil); s.ID != "pc-1_4" {
		t.Fatalf("maiuscole: %q", s.ID)
	}
	lungo := strings.Repeat("N", 100)
	salvaPC(t, dir, &asset.Asset{NomeComputer: lungo}, nil)
	if s := salvaPC(t, dir, &asset.Asset{NomeComputer: lungo}, nil); s.ID != strings.Repeat("N", 98)+"_2" || !reID.MatchString(s.ID) {
		t.Fatalf("id lungo: %q", s.ID)
	}
}

func TestSalvaCambiato(t *testing.T) {
	dir := aperto(t)
	file := filepath.Join(dir, "PC", idProva+".json")
	prima, _ := os.ReadFile(file)
	for _, r := range []Salvataggio{
		{Asset: pcDiProva(), Esito: EsitoNuovo, Nomi: Nomi{Nome: "X"}},
		{Asset: pcDiProva(), Esito: EsitoSalvato, Altro: "PC-ALTRO", Nomi: Nomi{Nome: "X"}},
	} {
		if _, err := Salva(dir, r); !errors.Is(err, ErrCambiato) {
			t.Fatalf("%s %s: %v", r.Esito, r.Altro, err)
		}
	}
	if f := elencoFile(t, filepath.Join(dir, "PC")); len(f) != 2 {
		t.Fatalf("PC: %q", f)
	}
	if dopo, _ := os.ReadFile(file); string(dopo) != string(prima) {
		t.Fatal("file del PC riscritto")
	}
}

// Lo stesso OK mandato due volte, per esempio di nuovo dopo il minuto senza
// risposta della pagina con il server che aveva scritto lo stesso, non crea
// doppioni: la seconda volta il controllo dà un altro esito e Salva rifiuta,
// o riscrive il file del PC già salvato (F3).
func TestSalvaRipetuto(t *testing.T) {
	pcT := func(seriale string) *asset.Asset { return &asset.Asset{NomeComputer: "PC-01", Seriale: seriale} }
	for _, c := range []struct {
		caso         string
		salvato, pc  *asset.Asset // salvato: già nella struttura prima dell'OK, o nil
		sostituisci  bool
		esito        string
		file, vecchi int // file dei PC e PC sostituiti dopo i due OK
	}{
		{"nuovo", nil, pcT("CZC1"), false, EsitoNuovo, 1, 0},
		{"nuovo senza seriale", nil, pcT(""), false, EsitoNuovo, 1, 0},
		{"già salvato", pcT("CZC1"), pcT("CZC1"), false, EsitoSalvato, 1, 0},
		{"altro seriale, tienili tutti e due", pcT("CZC1"), pcT("CZC2"), false, EsitoAltroSeriale, 2, 0},
		{"altro seriale, sostituiscilo", pcT("CZC1"), pcT("CZC2"), true, EsitoAltroSeriale, 1, 1},
		{"stesso nome, tienili tutti e due", pcT(""), pcT(""), false, EsitoStessoNome, 2, 0},
		{"stesso nome, sostituiscilo", pcT(""), pcT(""), true, EsitoStessoNome, 1, 1},
	} {
		dir := nuova(t)
		if c.salvato != nil { // salvato un altro giorno: tra due PC con lo stesso esito vince il più recente
			b, _ := json.Marshal(filePC{Schema: Schema, ID: "PC-01", Salvato: "2026-12-13T10:00:00+01:00", Asset: c.salvato})
			scrivi(t, filepath.Join(dir, "PC", "PC-01.json"), string(b))
		}
		ctl, err := Controlla(dir, c.pc)
		if err != nil || ctl.Esito != c.esito {
			t.Fatalf("%s: esito %q %v", c.caso, ctl.Esito, err)
		}
		r := Salvataggio{Asset: c.pc, Versione: "t", Esito: ctl.Esito, Altro: idDi(ctl.Altro), Sostituisci: c.sostituisci, Nomi: Nomi{Nome: "Reception 1"}}
		primo, err := Salva(dir, r)
		if err != nil {
			t.Fatalf("%s: primo OK: %v", c.caso, err)
		}
		secondo, err := Salva(dir, r)
		switch {
		case c.esito == EsitoSalvato && (err != nil || secondo.ID != primo.ID):
			t.Errorf("%s: secondo OK: %+v %v", c.caso, secondo, err)
		case c.esito != EsitoSalvato && !errors.Is(err, ErrCambiato):
			t.Errorf("%s: secondo OK accettato: %+v %v", c.caso, secondo, err)
		}
		files, _ := elenca(dir, cartellaPC, idValido)
		vecchi, _ := os.ReadDir(filepath.Join(dir, "Vecchi", "PC"))
		if len(files) != c.file || len(vecchi) != c.vecchi {
			t.Errorf("%s: %d file dei PC e %d sostituiti, attesi %d e %d", c.caso, len(files), len(vecchi), c.file, c.vecchi)
		}
	}
}

func TestSalvaMotoreRotto(t *testing.T) {
	for _, m := range []Motore{motoreFinto{err: errors.New("goja: eccezione")}, nil} {
		dir := nuova(t)
		s, err := Salva(dir, Salvataggio{Asset: pcDiProva(), Esito: EsitoNuovo, Nomi: Nomi{Nome: "Reception 1"}, Motore: m})
		if err != nil || !strings.HasPrefix(s.Avviso, "Riassunto e documento del PC non creati: ") {
			t.Fatalf("%v: %+v %v", m, s, err)
		}
		if b, _ := os.ReadFile(filepath.Join(dir, "PC", s.ID+".json")); len(b) == 0 || strings.Contains(string(b), `"riassunto"`) {
			t.Fatalf("file del PC: %s", b)
		}
		if _, err := os.Stat(filepath.Join(dir, "Documenti")); !errors.Is(err, fs.ErrNotExist) {
			t.Fatalf("documento: %v", err)
		}
	}
}

func TestImpostaNomi(t *testing.T) {
	dir := aperto(t)
	altro := salvaPC(t, dir, &asset.Asset{NomeComputer: "PC-2"}, nil)
	n := scritture
	err := ImpostaNomi(dir, map[string]Nomi{idProva: {Nome: "Reception 1"}, altro.ID: {Nome: " Ufficio ", Stanza: "Primo piano"}})
	if err != nil || scritture != n+2 { // nomi.json e inventario.json
		t.Fatalf("%v, scritture %d", err, scritture-n)
	}
	righe := map[string]Riga{}
	for _, r := range Leggi(dir).PC {
		righe[r.ID] = r
	}
	if righe[idProva].Nome != "Reception 1" || righe[altro.ID].Nome != "Ufficio" || righe[altro.ID].Stanza != "Primo piano" {
		t.Fatalf("righe: %+v", righe)
	}
	nomi := filepath.Join(dir, "nomi.json")
	prima, _ := os.ReadFile(nomi)
	if err := ImpostaNomi(dir, map[string]Nomi{idProva: {Nome: "Z"}, "sconosciuto": {Nome: "Y"}}); !errors.Is(err, ErrSconosciuto) {
		t.Fatalf("id sconosciuto: %v", err)
	}
	var tnv TestoNonValido
	if err := ImpostaNomi(dir, map[string]Nomi{idProva: {Nome: "Z"}, altro.ID: {Nome: ""}}); !errors.As(err, &tnv) {
		t.Fatalf("nome vuoto: %v", err)
	}
	n = scritture
	if err := ImpostaNomi(dir, nil); err != nil || scritture != n {
		t.Fatalf("niente da cambiare: %v", err)
	}
	if dopo, _ := os.ReadFile(nomi); string(dopo) != string(prima) {
		t.Fatalf("nomi.json cambiato: %s", dopo)
	}
}

// Se inventario.json non si aggiorna, i nomi sono già scritti: ImpostaNomi dà
// un Avviso, non un errore.
func TestImpostaNomiSenzaAggiornato(t *testing.T) {
	dir := aperto(t)
	scrivi(t, filepath.Join(dir, "inventario.json"), "{")
	err := ImpostaNomi(dir, map[string]Nomi{idProva: {Nome: "Accettazione"}})
	var avviso Avviso
	if !errors.As(err, &avviso) || !strings.HasPrefix(err.Error(), "Data di aggiornamento della struttura non scritta: inventario.json non si legge") {
		t.Fatalf("%v", err)
	}
	if n, err := leggiNomi(dir); err != nil || n.PC[idProva].Nome != "Accettazione" {
		t.Fatalf("nomi: %+v %v", n.PC, err)
	}
}

func TestPartiNonLette(t *testing.T) {
	a := &asset.Asset{Errori: map[string]string{"programmi": "x", "zeta": "x", "bios": "x", "alfa": "x", "computer": "x", "ipStampanti": "x"}}
	if got := PartiNonLette(a); !slices.Equal(got, []string{"utente e modello", "numero di serie", "IP delle stampanti", "programmi", "alfa", "zeta"}) {
		t.Fatalf("parti: %q", got)
	}
	for _, a := range []*asset.Asset{{}, nil} {
		if got := PartiNonLette(a); got == nil || len(got) != 0 {
			t.Fatalf("niente da dire: %#v", got)
		}
	}
}
