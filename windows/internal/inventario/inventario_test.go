package inventario

import (
	"archive/zip"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"lanterna/internal/asset"
)

const idProva = "PC-RECEPTION_uuid-4C4C4544-0042-3510-8051-B4C04F4A3732"

func pcDiProva() *asset.Asset {
	dhcp := true
	return &asset.Asset{
		Utente: `CLINICA\anna`, Profili: []string{`C:\Users\anna`, `C:\Users\admin`},
		NomeComputer: "PC-RECEPTION", Dominio: "CLINICA", InDominio: true, Descrizione: "Banco accettazione",
		Produttore: "Dell Inc.", Modello: "OptiPlex 7090", SKU: "0A1B", Seriale: "SN123",
		UUID:        "4c4c4544-0042-3510-8051-b4c04f4a3732",
		SchedaMadre: &asset.Componente{Produttore: "Dell Inc.", Modello: "0K0N3W", Seriale: "MB-77"},
		BIOS:        "2.10.0", Processore: "Intel(R) Core(TM) i5-10500", RAMGB: 16,
		RAM: []asset.Componente{{Posizione: "DIMM1", Produttore: "Samsung", Modello: "M378A1K43EB2", Seriale: "R1", GB: 8},
			{Posizione: "DIMM2", Produttore: "Samsung", Modello: "M378A1K43EB2", Seriale: "R2", GB: 8}},
		Dischi:  []asset.Componente{{Produttore: "Samsung", Modello: "Samsung SSD 980", Seriale: "D1", GB: 1000, Tipo: "NVMe"}},
		Monitor: []asset.Componente{{Produttore: "DEL", Modello: "U2419H", Seriale: "M1", Anno: 2021}},
		Sistema: "Windows 11 Pro 24H2", Attivazione: "Attivato", Antivirus: []string{"Microsoft Defender"},
		Rete: &asset.Rete{IP: []string{"192.168.1.20"}, MAC: "AA:BB:CC:DD:EE:01", DHCP: &dhcp, Gateway: []string{"192.168.1.1"},
			DNS: []string{"192.168.1.1"}, Collegamento: "Cavo"},
		Stampanti:    []asset.Stampante{{Nome: "HP LaserJet", Driver: "HP Universal", Porta: "IP_192.168.1.50", IP: "192.168.1.50", Predefinita: true}},
		UnitaRete:    []asset.UnitaRete{{Lettera: "Z:", Percorso: `\\server\dati`}},
		Condivisioni: []asset.Condivisione{{Nome: "Scansioni", Percorso: `C:\Scansioni`, Descrizione: "Scanner"}},
		Programmi: []asset.Programma{{Nome: "7-Zip", Versione: "24.08", Editore: "Igor Pavlov", Installato: "20240315", Per: "tutti", Bit: 64},
			{Nome: "Gestionale", Per: "utente", Bit: 32}},
		AccessoRemoto: []string{"AnyDesk"},
	}
}

// aperto crea un inventario con il PC di prova già salvato.
func aperto(t *testing.T) string {
	t.Helper()
	s, err := NuovaStruttura(filepath.Join(t.TempDir(), "Inventario"), "Clinica Rossi")
	if err != nil {
		t.Fatal(err)
	}
	salvaPC(t, s.Cartella, pcDiProva(), nil)
	return s.Cartella
}

// nessunTemp controlla che nella cartella restino solo i file dell'inventario.
func nessunTemp(t *testing.T, dir string) {
	t.Helper()
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if strings.HasPrefix(d.Name(), ".tmp-") {
			t.Errorf("file temporaneo rimasto: %s", p)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

func TestSalvaPC(t *testing.T) {
	radice := filepath.Join(t.TempDir(), "Inventario")
	dir := filepath.Join(radice, "Clinica Rossi")
	if st := Leggi(dir); st.PC == nil || len(st.PC) != 0 || st.Cartella != dir || st.Errore != ErrNonAttivo.Error() {
		t.Fatalf("prima di crearlo: %+v", st)
	}
	if _, err := Controlla(dir, pcDiProva()); !errors.Is(err, ErrNonAttivo) {
		t.Fatalf("controllo senza inventario: %v", err)
	}
	if _, err := Salva(dir, Salvataggio{Asset: pcDiProva(), Esito: EsitoNuovo, Nomi: Nomi{Nome: "X"}}); !errors.Is(err, ErrNonAttivo) {
		t.Fatalf("salvataggio senza inventario: %v", err)
	}
	if _, err := NuovaStruttura(radice, "  Clinica   Rossi "); err != nil {
		t.Fatal(err)
	}
	st := Leggi(dir)
	if _, err := time.Parse(time.RFC3339, st.Creato); err != nil || st.Aggiornato != st.Creato || st.Struttura != "Clinica Rossi" ||
		st.Errore != "" || st.Scansioni != 0 || st.Ultima != nil || st.Firma == "" {
		t.Fatalf("dopo la creazione: %+v", st)
	}

	scan := json.RawMessage(`{"schema":1,"agent":{"name":"STARNET Polaris"}}`)
	s := salvaPC(t, dir, pcDiProva(), scan)
	id, salvato := s.ID, s.Salvato
	if id != idProva {
		t.Fatalf("salvataggio: %q", id)
	}
	b, err := os.ReadFile(filepath.Join(dir, "PC", id+".json"))
	if err != nil {
		t.Fatal(err)
	}
	var f map[string]json.RawMessage
	if err := json.Unmarshal(b, &f); err != nil {
		t.Fatal(err)
	}
	for k, want := range map[string]string{"schema": `1`, "id": `"` + id + `"`, "chiave": `"uuid:4C4C4544-0042-3510-8051-B4C04F4A3732"`,
		"salvato": `"` + salvato + `"`, "polaris": `"t"`, "scan": string(scan)} {
		if string(f[k]) != want {
			t.Errorf("%s = %s, atteso %s", k, f[k], want)
		}
	}
	var a asset.Asset
	if err := json.Unmarshal(f["asset"], &a); err != nil || a.Seriale != "SN123" || a.Utente != `CLINICA\anna` {
		t.Fatalf("asset: %+v %v", a, err)
	}
	st = Leggi(dir)
	if len(st.PC) != 1 {
		t.Fatalf("righe: %+v", st.PC)
	}
	r := st.PC[0]
	if r.ID != id || r.Nome != "Banco accettazione" || r.Utente != "" || r.UtenteRilevato != `CLINICA\anna` || r.Seriale != "SN123" ||
		r.NomeComputer != "PC-RECEPTION" || r.Produttore != "Dell Inc." || r.Modello != "OptiPlex 7090" || r.Salvato != salvato {
		t.Fatalf("riga: %+v", r)
	}

	// Un nuovo salvataggio dello stesso PC aggiorna lo stesso file e tiene i nomi.
	if err := ImpostaNomi(dir, map[string]Nomi{id: {Nome: "Reception 1", Stanza: "Ingresso"}}); err != nil {
		t.Fatal(err)
	}
	if s := salvaPC(t, dir, pcDiProva(), scan); s.ID != id {
		t.Fatalf("secondo salvataggio: %q", s.ID)
	}
	if st = Leggi(dir); len(st.PC) != 1 || st.PC[0].Nome != "Reception 1" || st.PC[0].Stanza != "Ingresso" {
		t.Fatalf("dopo il secondo salvataggio: %+v", st.PC)
	}

	// Nome iniziale: senza descrizione (o con una troppo lunga) il nome del computer.
	a2 := &asset.Asset{NomeComputer: "PC-2", Descrizione: strings.Repeat("d", 41)}
	if s := salvaPC(t, dir, a2, nil); s.ID != "PC-2" {
		t.Fatalf("PC senza chiave: %q", s.ID)
	}
	// Senza nome del computer vale quello del sistema.
	host, _ := os.Hostname()
	if s := salvaPC(t, dir, &asset.Asset{Seriale: "XYZ"}, nil); s.ID != idPC(host, "seriale:XYZ") {
		t.Fatalf("PC senza nome: %q", s.ID)
	}
	st = Leggi(dir)
	nomi := map[string]string{}
	for _, r := range st.PC {
		nomi[r.ID] = r.Nome
	}
	if nomi["PC-2"] != "PC-2" || len(st.PC) != 3 {
		t.Fatalf("nomi iniziali: %v", nomi)
	}
	nessunTemp(t, dir)
}

func TestIDPC(t *testing.T) {
	for _, c := range []struct{ nome, chiave, want string }{
		{"PC-RECEPTION", "uuid:ABC", "PC-RECEPTION_uuid-ABC"},
		{"PC1", "", "PC1"},
		{"../..", `seriale:A/B\C`, "-----_seriale-A-B-C"},
		{"PC:1", "mac:AA:BB", "PC-1_mac-AA-BB"},
		{"Città d'Italia", "", "Citt--d-Italia"},
		{"", "", ""},
	} {
		if got := idPC(c.nome, c.chiave); got != c.want {
			t.Errorf("idPC(%q, %q) = %q, atteso %q", c.nome, c.chiave, got, c.want)
		}
	}
	lungo := idPC(strings.Repeat("N", 300), "uuid:X")
	if len(lungo) != 100 || !reID.MatchString(lungo) {
		t.Fatalf("nome lungo: %d %q", len(lungo), lungo)
	}
}

func TestNomi(t *testing.T) {
	dir := aperto(t)
	limite := Nomi{Nome: strings.Repeat("à", 40), Stanza: strings.Repeat("s", 40), Utente: strings.Repeat("u", 64), Note: strings.Repeat("n", 500)}
	if err := ImpostaNomi(dir, map[string]Nomi{idProva: limite}); err != nil {
		t.Fatalf("testi al limite: %v", err)
	}
	var tnv TestoNonValido
	for _, v := range []Nomi{
		{Nome: ""}, {Nome: "   "}, {Nome: strings.Repeat("a", 41)},
		{Nome: "a", Stanza: strings.Repeat("s", 41)}, {Nome: "a", Utente: strings.Repeat("u", 65)},
		{Nome: "a", Note: strings.Repeat("n", 501)}, {Nome: "a", Note: "riga\nriga"}, {Nome: "a\x07b"},
		{Nome: "a", Stanza: "\x00"}, {Nome: "\uFFFD"},
	} {
		if err := ImpostaNomi(dir, map[string]Nomi{idProva: v}); !errors.As(err, &tnv) {
			t.Errorf("%+v accettato: %v", v, err)
		}
	}
	for _, id := range []string{"", "sconosciuto", "../nomi", `..\inventario`, "PC/../nomi", strings.ToLower(idProva)} {
		if err := ImpostaNomi(dir, map[string]Nomi{id: Nomi{Nome: "X"}}); !errors.Is(err, ErrSconosciuto) {
			t.Errorf("id %q: %v", id, err)
		}
	}
	if r := Leggi(dir).PC[0]; r.Nome != limite.Nome || r.Note != limite.Note {
		t.Fatalf("i testi rifiutati hanno cambiato i nomi: %+v", r)
	}

	// Spazi ripetuti ridotti a uno, ma non nelle note; utente vuoto = quello rilevato.
	if err := ImpostaNomi(dir, map[string]Nomi{idProva: Nomi{Nome: "  Reception\t 1 ", Stanza: " Piano  terra ", Note: "  due  spazi  "}}); err != nil {
		t.Fatal(err)
	}
	r := Leggi(dir).PC[0]
	if r.Nome != "Reception 1" || r.Stanza != "Piano terra" || r.Note != "  due  spazi  " || r.Utente != "" || r.UtenteRilevato != `CLINICA\anna` {
		t.Fatalf("riga: %+v", r)
	}
	path, err := Excel(dir)
	if err != nil {
		t.Fatal(err)
	}
	if _, fogli := leggiExcel(t, path); cella(fogli["Postazioni"], 1, "Utente") != `CLINICA\anna` {
		t.Fatalf("utente rilevato nell'Excel: %q", cella(fogli["Postazioni"], 1, "Utente"))
	}
	if err := ImpostaNomi(dir, map[string]Nomi{idProva: Nomi{Nome: "Reception 1", Utente: "Anna Bianchi"}}); err != nil {
		t.Fatal(err)
	}
	if path, err = Excel(dir); err != nil {
		t.Fatal(err)
	}
	if _, fogli := leggiExcel(t, path); cella(fogli["Postazioni"], 1, "Utente") != "Anna Bianchi" {
		t.Fatalf("utente scritto dal tecnico nell'Excel: %q", cella(fogli["Postazioni"], 1, "Utente"))
	}
}

func TestScrittureAtomiche(t *testing.T) {
	dir := aperto(t)
	if err := ImpostaNomi(dir, map[string]Nomi{idProva: Nomi{Nome: "Reception 1"}}); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if _, err := Excel(dir); err != nil {
			t.Fatal(err)
		}
	}
	nessunTemp(t, dir)
	var tutti []string
	_ = filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		r, _ := filepath.Rel(dir, p)
		tutti = append(tutti, filepath.ToSlash(r))
		return nil
	})
	slices.Sort(tutti)
	attesi := []string{".", "Inventario (precedente).xlsx", "Inventario.xlsx", "PC", "PC/" + idProva + ".json", "inventario.json", "nomi.json"}
	if !slices.Equal(tutti, attesi) {
		t.Fatalf("file: %q, attesi %q", tutti, attesi)
	}

	// Se la rinomina non riesce, il file temporaneo si toglie.
	file := filepath.Join(dir, "PC", idProva+".json")
	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(file, "x"), 0o755); err != nil {
		t.Fatal(err)
	}
	if _, err := Salva(dir, Salvataggio{Asset: pcDiProva(), Esito: EsitoNuovo, Nomi: Nomi{Nome: "X"}}); err == nil || !strings.Contains(err.Error(), "non riesco a scrivere") {
		t.Fatalf("errore atteso: %v", err)
	}
	nessunTemp(t, dir)
}

func TestNonScrivibile(t *testing.T) {
	file := filepath.Join(t.TempDir(), "file")
	if err := os.WriteFile(file, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	_, err := NuovaStruttura(filepath.Join(file, "Inventario"), "Clinica Rossi")
	if err == nil || !strings.Contains(err.Error(), "copia la cartella di Polaris sulla penna o in Documenti") || strings.Contains(err.Error(), file) {
		t.Fatalf("errore: %v", err)
	}
}

func TestFileRovinati(t *testing.T) {
	dir := aperto(t)
	if err := os.WriteFile(filepath.Join(dir, "PC", "rotto.json"), []byte("{"), 0o644); err != nil {
		t.Fatal(err)
	}
	if st := Leggi(dir); len(st.PC) != 1 || !strings.Contains(st.Errore, `PC\rotto.json`) {
		t.Fatalf("file del PC rovinato: %+v", st)
	}
	if _, err := Excel(dir); err == nil || !strings.Contains(err.Error(), "rotto.json") {
		t.Fatalf("Excel con un file rovinato: %v", err)
	}
	if err := os.Remove(filepath.Join(dir, "PC", "rotto.json")); err != nil {
		t.Fatal(err)
	}
	// nomi.json rovinato non si riscrive: si perderebbero i nomi.
	nomi := filepath.Join(dir, "nomi.json")
	if err := os.WriteFile(nomi, []byte("{rovinato"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := ImpostaNomi(dir, map[string]Nomi{idProva: Nomi{Nome: "X"}}); err == nil || !strings.Contains(err.Error(), "nomi.json") {
		t.Fatalf("nomi rovinati: %v", err)
	}
	// Il PC si salva lo stesso, con il nome iniziale; l'errore lo dà lo stato.
	if s := salvaPC(t, dir, &asset.Asset{NomeComputer: "PC-NUOVO"}, nil); s.ID != "PC-NUOVO" || !strings.Contains(s.Avviso, "nomi.json") {
		t.Fatalf("salvataggio con nomi.json rovinato: %+v", s)
	}
	if _, err := os.Stat(filepath.Join(dir, "PC", "PC-NUOVO.json")); err != nil {
		t.Fatalf("file del PC: %v", err)
	}
	if b, _ := os.ReadFile(nomi); string(b) != "{rovinato" {
		t.Fatalf("nomi.json riscritto: %s", b)
	}
	nome := func(st Stato, id string) string {
		for _, r := range st.PC {
			if r.ID == id {
				return r.Nome
			}
		}
		return ""
	}
	st := Leggi(dir)
	if !strings.Contains(st.Errore, "nomi.json") || len(st.PC) != 2 || nome(st, idProva) != "Banco accettazione" || nome(st, "PC-NUOVO") != "PC-NUOVO" {
		t.Fatalf("stato con nomi rovinati: %+v", st)
	}

	// nomi.json salvato da un editor con il BOM si legge.
	if err := os.WriteFile(nomi, []byte("\xef\xbb\xbf"+`{"schema":1,"pc":{"`+idProva+`":{"nome":"Reception 1"}}}`), 0o644); err != nil {
		t.Fatal(err)
	}
	if st := Leggi(dir); st.Errore != "" || nome(st, idProva) != "Reception 1" {
		t.Fatalf("nomi.json con il BOM: %+v", st)
	}
	if err := ImpostaNomi(dir, map[string]Nomi{idProva: Nomi{Nome: "Reception 2"}}); err != nil || nome(Leggi(dir), idProva) != "Reception 2" {
		t.Fatalf("nomi dopo il BOM: %v", err)
	}
}

func TestExcel(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "Inventario")
	if _, err := Excel(dir); !errors.Is(err, ErrNonAttivo) {
		t.Fatalf("Excel senza inventario: %v", err)
	}
	dir = aperto(t)
	salvaPC(t, dir, &asset.Asset{NomeComputer: "PC-2"}, nil)
	if err := ImpostaNomi(dir, map[string]Nomi{idProva: Nomi{Nome: "Reception 1", Stanza: "Ingresso", Note: "=1+1"}}); err != nil {
		t.Fatal(err)
	}
	path, err := Excel(dir)
	if err != nil || path != filepath.Join(dir, "Inventario.xlsx") {
		t.Fatalf("%q %v", path, err)
	}
	nomi, fogli := leggiExcel(t, path)
	if !slices.Equal(nomi, []string{"Postazioni", "Seriali", "Programmi", "Stampanti", "Condivisioni"}) {
		t.Fatalf("fogli: %q", nomi)
	}
	for nome, col := range map[string][]string{"Postazioni": colPostazioni, "Seriali": colSeriali, "Programmi": colProgrammi,
		"Stampanti": colStampanti, "Condivisioni": colCondivisioni} {
		if !slices.Equal(fogli[nome][0], col) {
			t.Fatalf("intestazione di %s: %q", nome, fogli[nome][0])
		}
	}
	if len(colPostazioni) != 35 {
		t.Fatalf("colonne di Postazioni: %d", len(colPostazioni))
	}
	post := fogli["Postazioni"]
	if len(post) != 3 {
		t.Fatalf("righe di Postazioni: %d", len(post))
	}
	for col, want := range map[string]string{
		"Nome postazione": "Reception 1", "Stanza": "Ingresso", "Utente": `CLINICA\anna`, "Note": "=1+1",
		"Profili sul PC": `C:\Users\anna, C:\Users\admin`, "Dominio o gruppo di lavoro": "CLINICA (dominio)",
		"Numero di serie": "SN123", "UUID": "4c4c4544-0042-3510-8051-b4c04f4a3732", "Scheda madre": "Dell Inc. 0K0N3W",
		"Seriale scheda madre": "MB-77", "RAM (GB)": "16", "Dischi": "Samsung SSD 980 (1000 GB, NVMe)",
		"Monitor": "DEL U2419H (anno 2021)", "DHCP o statico": "DHCP", "Cavo o Wi-Fi": "Cavo", "Stampanti": "HP LaserJet",
		"Unità di rete": `Z: \\server\dati`, "Cartelle condivise": `Scansioni (C:\Scansioni)`, "Programmi (numero)": "2",
		"Accesso remoto": "AnyDesk",
	} {
		if got := cella(post, 2, col); got != want {
			t.Errorf("Postazioni, %s = %q, atteso %q", col, got, want)
		}
	}
	if !regexp.MustCompile(`^\d\d/\d\d/\d{4} \d\d:\d\d$`).MatchString(cella(post, 2, "Inventariato il")) {
		t.Errorf("Inventariato il: %q", cella(post, 2, "Inventariato il"))
	}
	// Righe in ordine di identificativo: PC-2 viene prima di PC-RECEPTION_…
	if cella(post, 1, "Nome postazione") != "PC-2" || cella(post, 1, "Programmi (numero)") != "" {
		t.Errorf("PC senza dati: %q", post[1])
	}
	ser := fogli["Seriali"]
	var componenti []string
	for i := 1; i < len(ser); i++ {
		componenti = append(componenti, cella(ser, i, "Postazione")+"/"+cella(ser, i, "Componente")+"/"+cella(ser, i, "Numero di serie"))
	}
	if want := []string{"PC-2/PC/", "Reception 1/PC/SN123", "Reception 1/Scheda madre/MB-77", "Reception 1/RAM/R1", "Reception 1/RAM/R2",
		"Reception 1/Disco/D1", "Reception 1/Monitor/M1"}; !slices.Equal(componenti, want) {
		t.Errorf("Seriali: %q", componenti)
	}
	if got := cella(ser, 4, "Dettagli"); got != "DIMM1, 8 GB" {
		t.Errorf("dettagli della RAM: %q", got)
	}
	if prog := fogli["Programmi"]; len(prog) != 3 || cella(prog, 1, "Installato il") != "15/03/2024" || cella(prog, 1, "Bit") != "64" || cella(prog, 2, "Per") != "utente" {
		t.Errorf("Programmi: %q", prog)
	}
	if st := fogli["Stampanti"]; len(st) != 2 || cella(st, 1, "Predefinita") != "sì" || cella(st, 1, "Condivisa") != "no" || cella(st, 1, "IP") != "192.168.1.50" {
		t.Errorf("Stampanti: %q", st)
	}
	if c := fogli["Condivisioni"]; len(c) != 3 || cella(c, 1, "Tipo") != "Cartella condivisa" || cella(c, 2, "Tipo") != "Unità di rete" || cella(c, 2, "Nome o lettera") != "Z:" {
		t.Errorf("Condivisioni: %q", c)
	}

	// Il secondo Excel tiene il primo come copia precedente.
	primo, _ := os.ReadFile(path)
	if err := ImpostaNomi(dir, map[string]Nomi{idProva: Nomi{Nome: "Accettazione"}}); err != nil {
		t.Fatal(err)
	}
	if _, err := Excel(dir); err != nil {
		t.Fatal(err)
	}
	if prima, _ := os.ReadFile(filepath.Join(dir, "Inventario (precedente).xlsx")); string(prima) != string(primo) {
		t.Fatal("la copia precedente non è il primo Excel")
	}
	if _, fogli := leggiExcel(t, path); cella(fogli["Postazioni"], 2, "Nome postazione") != "Accettazione" {
		t.Fatal("Excel non rifatto")
	}

	// File che non si può sostituire (come quando è aperto in Excel): niente cambia.
	secondo, _ := os.ReadFile(path)
	prima := filepath.Join(dir, "Inventario (precedente).xlsx")
	if err := os.Remove(prima); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(prima, "x"), 0o755); err != nil {
		t.Fatal(err)
	}
	if _, err := Excel(dir); !errors.Is(err, ErrExcelAperto) || !strings.Contains(err.Error(), "chiudi Excel e riprova") {
		t.Fatalf("Excel aperto: %v", err)
	}
	if ora, _ := os.ReadFile(path); string(ora) != string(secondo) {
		t.Fatal("Inventario.xlsx cambiato anche se non si poteva sostituire")
	}
	nessunTemp(t, dir)
}

// leggiExcel rilegge i fogli scritti da xlsx.Write: nomi in ordine e righe
// di ogni foglio.
func leggiExcel(t *testing.T, path string) ([]string, map[string][][]string) {
	t.Helper()
	z, err := zip.OpenReader(path)
	if err != nil {
		t.Fatal(err)
	}
	defer z.Close()
	parti := map[string][]byte{}
	for _, f := range z.File {
		r, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		parti[f.Name], err = io.ReadAll(r)
		r.Close()
		if err != nil {
			t.Fatal(err)
		}
	}
	var wb struct {
		Sheets []struct {
			Name string `xml:"name,attr"`
		} `xml:"sheets>sheet"`
	}
	if err := xml.Unmarshal(parti["xl/workbook.xml"], &wb); err != nil {
		t.Fatal(err)
	}
	var nomi []string
	fogli := map[string][][]string{}
	for i, s := range wb.Sheets {
		var sh struct {
			Rows []struct {
				Cells []struct {
					R    string `xml:"r,attr"`
					Text string `xml:"is>t"`
				} `xml:"c"`
			} `xml:"sheetData>row"`
		}
		if err := xml.Unmarshal(parti[fmt.Sprintf("xl/worksheets/sheet%d.xml", i+1)], &sh); err != nil {
			t.Fatal(err)
		}
		var righe [][]string
		for _, r := range sh.Rows {
			var riga []string
			for _, c := range r.Cells {
				j := 0
				for _, ch := range strings.TrimRight(c.R, "0123456789") {
					j = j*26 + int(ch-'A'+1)
				}
				for len(riga) < j {
					riga = append(riga, "")
				}
				riga[j-1] = c.Text
			}
			righe = append(righe, riga)
		}
		nomi = append(nomi, s.Name)
		fogli[s.Name] = righe
	}
	return nomi, fogli
}

// cella dà il valore della colonna col nella riga i (0 è l'intestazione).
func cella(righe [][]string, i int, col string) string {
	j := slices.Index(righe[0], col)
	if j < 0 || i >= len(righe) || j >= len(righe[i]) {
		return ""
	}
	return righe[i][j]
}
