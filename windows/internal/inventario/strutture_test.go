package inventario

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// scrivi crea il file con il testo, e le cartelle che mancano.
func scrivi(t *testing.T, path, testo string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(testo), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestNomeCartella(t *testing.T) {
	for _, c := range []struct{ nome, want string }{
		{"Clinica Rossi", "Clinica Rossi"},
		{`A<B>C:D"E/F\G|H?I*J`, "A-B-C-D-E-F-G-H-I-J"},
		{"  Studio   Bianchi  ", "Studio Bianchi"},
		{"Studio...", "Studio"},
		{"Studio. . ", "Studio"},
		{"...", "Struttura"},
		{"", "Struttura"},
		{"CON", "Struttura CON"},
		{"com1.txt", "Struttura com1.txt"},
		{"Lpt9", "Struttura Lpt9"},
		{"vecchi", "Struttura vecchi"},
		{"PC", "Struttura PC"},
		{"Console", "Console"},
		// Anche gli apici ¹ ² ³ valgono come cifre, CONIN$ e CONOUT$ sono la
		// console, e gli spazi prima del punto non contano (come per Go).
		{"COM¹", "Struttura COM¹"},
		{"lpt³", "Struttura lpt³"},
		{"Com².log", "Struttura Com².log"},
		{"CONIN$", "Struttura CONIN$"},
		{"conout$.txt", "Struttura conout$.txt"},
		{"CON .txt", "Struttura CON .txt"},
		{"Nul   .x", "Struttura Nul .x"},
		{"AUX. Medico", "Struttura AUX. Medico"},
		{"COM0", "COM0"},
		{"LPT10", "LPT10"},
		{"COM¹²", "COM¹²"},
		{"CON abc", "CON abc"},
		{"CONIN", "CONIN"},
		{"PC .x", "PC .x"},
		{strings.Repeat("a", 50), strings.Repeat("a", 40)},
		{strings.Repeat("a", 39) + " b", strings.Repeat("a", 39)},
		{"Studio 😀", "Studio 😀"},
		{"A\tB", "A-B"},
	} {
		if got := NomeCartella(c.nome); got != c.want {
			t.Errorf("NomeCartella(%q) = %q, atteso %q", c.nome, got, c.want)
		}
	}
}

// elencoFile dà i percorsi relativi di file e cartelle sotto dir.
func elencoFile(t *testing.T, dir string) []string {
	t.Helper()
	var out []string
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		r, _ := filepath.Rel(dir, p)
		out = append(out, filepath.ToSlash(r))
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	slices.Sort(out)
	return out
}

func TestNuovaStruttura(t *testing.T) {
	radice := filepath.Join(t.TempDir(), "Inventario")
	s, err := NuovaStruttura(radice, "  Clinica   Rossi ")
	if err != nil {
		t.Fatal(err)
	}
	// Appena creata non ha un salvataggio: «aggiornato» vale creato solo per l'ordine.
	if _, e := time.Parse(time.RFC3339, s.Aggiornato); e != nil || s.ID != "Clinica Rossi" || s.Nome != "Clinica Rossi" ||
		s.Cartella != filepath.Join(radice, "Clinica Rossi") || s.PC != 0 || s.Salvato != "" || s.Errore != "" {
		t.Fatalf("struttura: %+v", s)
	}
	if f := elencoFile(t, radice); !slices.Equal(f, []string{".", "Clinica Rossi", "Clinica Rossi/inventario.json"}) {
		t.Fatalf("file: %q", f)
	}
	b, err := os.ReadFile(filepath.Join(s.Cartella, "inventario.json"))
	if err != nil {
		t.Fatal(err)
	}
	var inf map[string]any
	if err := json.Unmarshal(b, &inf); err != nil || len(inf) != 3 || inf["schema"] != 1.0 || inf["struttura"] != "Clinica Rossi" || inf["creato"] != s.Aggiornato {
		t.Fatalf("inventario.json: %s %v", b, err)
	}

	// Doppione: maiuscole e spazi in più non contano.
	var tnv TestoNonValido
	_, err = NuovaStruttura(radice, "clinica  ROSSI")
	if !errors.As(err, &tnv) || err.Error() != "C'è già la struttura «Clinica Rossi»: sceglila dall'elenco" {
		t.Fatalf("doppione: %v", err)
	}
	for _, nome := range []string{"", "   ", strings.Repeat("a", 81), "Clinica\x07"} {
		if _, err := NuovaStruttura(radice, nome); !errors.As(err, &tnv) {
			t.Errorf("nome %q accettato: %v", nome, err)
		}
	}

	// Cartella già usata da qualcosa che non è una struttura, anche con
	// un'altra combinazione di maiuscole: « (2)».
	if err := os.Mkdir(filepath.Join(radice, "studio"), 0o755); err != nil {
		t.Fatal(err)
	}
	if s, err := NuovaStruttura(radice, "Studio"); err != nil || s.ID != "Studio (2)" || s.Nome != "Studio" {
		t.Fatalf("cartella occupata: %+v %v", s, err)
	}
	// Il punto conta nel confronto dei nomi (spec 6.1), non nella cartella.
	if s, err := NuovaStruttura(radice, "STUDIO."); err != nil || s.ID != "STUDIO (3)" || s.Nome != "STUDIO." {
		t.Fatalf("nome con il punto in fondo: %+v %v", s, err)
	}
	if s, err := NuovaStruttura(radice, "CON"); err != nil || s.ID != "Struttura CON" {
		t.Fatalf("nome riservato: %+v %v", s, err)
	}
	if s, err := NuovaStruttura(radice, "..."); err != nil || s.ID != "Struttura" || s.Nome != "..." {
		t.Fatalf("solo punti: %+v %v", s, err)
	}
	if s, err := NuovaStruttura(radice, strings.Repeat("Ambulatorio ", 6)+"😀"); err != nil || s.ID != "Ambulatorio Ambulatorio Ambulatorio Ambu" {
		t.Fatalf("nome lungo: %+v %v", s, err)
	}
	elenco, err := Strutture(radice)
	if err != nil || len(elenco) != 6 {
		t.Fatalf("elenco: %+v %v", elenco, err)
	}
	for _, e := range elenco {
		if e.Salvato != "" || e.Aggiornato == "" {
			t.Errorf("struttura nuova con un salvataggio: %+v", e)
		}
	}
	nessunTemp(t, radice)
}

// L'Excel di una struttura nuova non ha il nome di quello della radice, anche
// se i nomi diversi danno la stessa cartella: Excel non apre insieme due file
// con lo stesso nome (spec 6.1).
func TestNuovaStrutturaExcelDiversoDallaRadice(t *testing.T) {
	for _, c := range []struct{ radice, occupata, nuova, id string }{
		{radice: "Poliambulatorio Specialistico Villa Fiorita - Sede di Roma",
			nuova: "Poliambulatorio Specialistico Villa Fiorita - Sede di Latina", id: "Poliambulatorio Specialistico Villa Fior (2)"},
		{radice: "Studio Medico Bianchi/Verdi", nuova: "Studio Medico Bianchi-Verdi", id: "Studio Medico Bianchi-Verdi (2)"},
		{radice: "Studio Rossi S.r.l.", nuova: "studio rossi s.r.l", id: "studio rossi s.r.l (2)"},
		{radice: "Studio (2)", occupata: "studio", nuova: "Studio", id: "Studio (3)"},
	} {
		radice := filepath.Join(t.TempDir(), "Inventario")
		scrivi(t, filepath.Join(radice, "inventario.json"), `{"schema":1,"struttura":"`+c.radice+`","creato":"2026-12-13T10:00:00+01:00"}`)
		if c.occupata != "" {
			scrivi(t, filepath.Join(radice, c.occupata, "nota.txt"), "non è una struttura")
		}
		r, err := Trova(radice, Radice)
		if err != nil {
			t.Fatal(err)
		}
		n, err := NuovaStruttura(radice, c.nuova)
		if err != nil || n.ID != c.id {
			t.Errorf("%q: %+v %v, atteso l'identificativo %q", c.nuova, n, err, c.id)
			continue
		}
		if a, b := filepath.Base(FileExcel(r)), filepath.Base(FileExcel(n)); strings.EqualFold(a, b) {
			t.Errorf("%q: stesso nome di file per i due Excel: %q", c.nuova, a)
		}
	}
}

func TestStrutture(t *testing.T) {
	radice := filepath.Join(t.TempDir(), "Inventario")
	if elenco, err := Strutture(radice); elenco != nil || err != nil {
		t.Fatalf("senza cartella: %+v %v", elenco, err)
	}
	// Radice della prima consegna, senza «aggiornato», con due PC più un file
	// temporaneo e uno di blocco.
	scrivi(t, filepath.Join(radice, "inventario.json"), `{"schema":1,"struttura":"Clinica Rossi","creato":"2026-12-13T10:00:00+01:00"}`)
	for _, f := range []string{"PC-1.json", "PC-2_uuid-X.json", ".tmp-1", "~$x.json", "nota.txt"} {
		scrivi(t, filepath.Join(radice, "PC", f), "{}")
	}
	scrivi(t, filepath.Join(radice, "Inventario.xlsx"), "x")
	scrivi(t, filepath.Join(radice, "B", "inventario.json"),
		`{"schema":1,"struttura":"Studio Bianchi","creato":"2026-12-14T09:00:00+01:00","aggiornato":"2026-12-17T18:40:00+01:00"}`)
	scrivi(t, filepath.Join(radice, "C", "inventario.json"), `{`)
	scrivi(t, filepath.Join(radice, "D", "nota.txt"), "non è una struttura")
	// Più vecchia della radice, con un fuso orario diverso.
	scrivi(t, filepath.Join(radice, "E", "inventario.json"), `{"schema":1,"struttura":"Studio Verdi","creato":"2026-12-13T08:30:00Z"}`)

	elenco, err := Strutture(radice)
	if err != nil {
		t.Fatal(err)
	}
	var ids []string
	for _, s := range elenco {
		ids = append(ids, s.ID)
	}
	if !slices.Equal(ids, []string{"B", Radice, "E", "C"}) {
		t.Fatalf("ordine: %q", ids)
	}
	r := elenco[1]
	// Senza «aggiornato» l'ordine usa creato, ma un salvataggio non c'è.
	if r.Nome != "Clinica Rossi" || r.PC != 2 || r.Cartella != radice || r.Aggiornato != "2026-12-13T10:00:00+01:00" ||
		r.Salvato != "" || r.Errore != "" {
		t.Fatalf("radice: %+v", r)
	}
	if b := elenco[0]; b.Nome != "Studio Bianchi" || b.Aggiornato != "2026-12-17T18:40:00+01:00" ||
		b.Salvato != "2026-12-17T18:40:00+01:00" || b.Cartella != filepath.Join(radice, "B") {
		t.Fatalf("B: %+v", b)
	}
	if c := elenco[3]; c.Errore == "" || !strings.Contains(c.Errore, "inventario.json") || c.Nome != "C" {
		t.Fatalf("C: %+v", c)
	}

	if s, err := Trova(radice, "B"); err != nil || s.Nome != "Studio Bianchi" {
		t.Fatalf("Trova B: %+v %v", s, err)
	}
	if s, err := Trova(radice, Radice); err != nil || s.Cartella != radice {
		t.Fatalf("Trova radice: %+v %v", s, err)
	}
	for _, id := range []string{"C", `..\x`, "../B", "D", "b", "", filepath.Join(radice, "B")} {
		if _, err := Trova(radice, id); !errors.Is(err, ErrSconosciuto) {
			t.Errorf("Trova(%q): %v", id, err)
		}
	}
	if _, err := Trova(radice, "C"); err == nil || !strings.Contains(err.Error(), "non si apre") {
		t.Fatalf("struttura rotta: %v", err)
	}
}

func TestCache(t *testing.T) {
	dir := aperto(t)
	primo := Leggi(dir)
	n := decodifiche
	secondo := Leggi(dir)
	if decodifiche != n {
		t.Fatalf("decodifiche senza cambiamenti: %d", decodifiche-n)
	}
	if primo.Firma == "" || secondo.Firma != primo.Firma || len(secondo.PC) != 1 {
		t.Fatalf("firme: %q %q", primo.Firma, secondo.Firma)
	}

	// Un file del PC cambiato da fuori, con un'altra dimensione: una sola decodifica.
	file := filepath.Join(dir, "PC", idProva+".json")
	b, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	var f map[string]any
	if err := json.Unmarshal(b, &f); err != nil {
		t.Fatal(err)
	}
	f["asset"].(map[string]any)["modello"] = "OptiPlex 7090 Micro"
	b, _ = json.Marshal(f)
	if err := os.WriteFile(file, b, 0o644); err != nil {
		t.Fatal(err)
	}
	terzo := Leggi(dir)
	if decodifiche != n+1 {
		t.Fatalf("decodifiche dopo il cambiamento: %d", decodifiche-n)
	}
	if terzo.Firma == secondo.Firma || terzo.PC[0].Modello != "OptiPlex 7090 Micro" {
		t.Fatalf("dopo il cambiamento: %q %+v", terzo.Firma, terzo.PC)
	}
	// La firma delle scansioni cambia solo con i file Rete\ (F5).
	if primo.FirmaScansioni == "" || terzo.FirmaScansioni != primo.FirmaScansioni {
		t.Fatalf("firma delle scansioni: %q %q", primo.FirmaScansioni, terzo.FirmaScansioni)
	}

	// Una scrittura del pacchetto toglie il file dalla cache.
	if err := ImpostaNomi(dir, map[string]Nomi{idProva: Nomi{Nome: "Reception 1"}}); err != nil {
		t.Fatal(err)
	}
	if quarto := Leggi(dir); quarto.Firma == terzo.Firma || quarto.FirmaScansioni != terzo.FirmaScansioni || quarto.PC[0].Nome != "Reception 1" {
		t.Fatalf("dopo i nomi: %+v", quarto)
	}
}

func TestIdentitaDiRete(t *testing.T) {
	dir := aperto(t)
	scan := `{"schema":1,"adapters":[
		{"name":"Ethernet","kind":"ethernet","mac":"AA-BB-CC-DD-EE-01","up":true,"ipv4":["192.168.1.20/24"]},
		{"name":"Wi-Fi","kind":"wifi","mac":"aa:bb:cc:dd:ee:02","up":true,"ipv4":["192.168.1.21/24","10.0.0.5/8"]},
		{"name":"Loopback","kind":"loopback","up":true,"ipv4":["127.0.0.1/8"]}]}`
	a := pcDiProva()
	a.Rete.MAC = "AA:BB:CC:DD:EE:03"
	salvaPC(t, dir, a, json.RawMessage(scan))
	files, err := elenca(dir, cartellaPC, idValido)
	if err != nil || len(files) != 1 {
		t.Fatalf("file: %v %v", files, err)
	}
	p, err := leggiPC(files[0])
	if err != nil {
		t.Fatal(err)
	}
	if !p.HaScan || !slices.Equal(p.MAC, []string{"aa:bb:cc:dd:ee:01", "aa:bb:cc:dd:ee:02", "aa:bb:cc:dd:ee:03"}) ||
		!slices.Equal(p.IPv4, []string{"192.168.1.20/24", "192.168.1.21/24", "10.0.0.5/8"}) {
		t.Fatalf("identità: %+v", p)
	}
	// Senza analisi: solo il MAC dell'asset.
	salvaPC(t, dir, pcDiProva(), nil)
	files, _ = elenca(dir, cartellaPC, idValido)
	if p, err = leggiPC(files[0]); err != nil || p.HaScan || !slices.Equal(p.MAC, []string{"aa:bb:cc:dd:ee:01"}) || p.IPv4 != nil {
		t.Fatalf("senza analisi: %+v %v", p, err)
	}
}

func TestLeggiScansioni(t *testing.T) {
	dir := aperto(t)
	prima := Leggi(dir)
	scrivi(t, filepath.Join(dir, "Rete", "20261217-101500-PC-01.json"), `{"schema":1,"salvato":"2026-12-17T10:15:00+01:00","nomeComputer":"PC-01","inventory":{}}`)
	scrivi(t, filepath.Join(dir, "Rete", "20261218-090000-PC-02.json"), `{"schema":1,"salvato":"2026-12-18T09:00:00+01:00","nomeComputer":"PC-02","inventory":{}}`)
	scrivi(t, filepath.Join(dir, "Rete", "~$blocco.json"), `x`)
	st := Leggi(dir)
	if st.Scansioni != 2 || st.Ultima == nil || *st.Ultima != (UltimaScansione{Salvato: "2026-12-18T09:00:00+01:00", NomeComputer: "PC-02"}) ||
		st.Firma == prima.Firma || st.FirmaScansioni == prima.FirmaScansioni || st.Errore != "" {
		t.Fatalf("scansioni: %+v", st)
	}
	scrivi(t, filepath.Join(dir, "Rete", "20261219-090000-PC-03.json"), `{`)
	if st := Leggi(dir); st.Scansioni != 3 || st.Ultima != nil || !strings.Contains(st.Errore, `Rete\20261219-090000-PC-03.json`) {
		t.Fatalf("scansione rovinata: %+v", st)
	}
}
