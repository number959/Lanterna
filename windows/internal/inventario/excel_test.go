package inventario

import (
	"archive/zip"
	"bytes"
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
	"strconv"
	"strings"
	"testing"
	"time"

	"lanterna/internal/asset"
)

// riassuntoProva ha un problema critico e uno di attenzione.
var riassuntoProva = Riassunto{Voto: "72 su 100, discreta", Frase: "Il PC va bene", SchedaVideo: "Intel UHD 630",
	SaluteDischi: "Disco 0: buona", Spazio: "C: 120 GB su 237 GB (51 %)", BitLocker: "Attivo", TPM: "2.0",
	SecureBoot: "Attivo", Windows11: "Compatibile", Problemi: []Problema{
		{Gravita: "Critico", Area: "Sicurezza", Problema: "Antivirus: spento", CosaFare: "Accendi l'antivirus"},
		{Gravita: "Attenzione", Area: "Disco", Problema: "Spazio: poco", CosaFare: "Libera spazio"}}}

// esitoProva: 3 dispositivi, 2 zone e 2 linee.
var esitoProva = EsitoRete{
	Dispositivi: []Dispositivo{
		{Nome: "Router", Tipo: "Router", IP: "192.168.1.1", MAC: "aa:bb:cc:00:00:01", Produttore: "TP-Link",
			Rete: "192.168.1.0/24", VistoDa: "PC-01", UltimaVolta: "2026-12-17T10:15:00+01:00"},
		{Nome: "Reception 1", Tipo: "PC", IP: "192.168.1.20", MAC: "aa:bb:cc:dd:ee:01", Postazione: "Reception 1",
			Stanza: "Ingresso", RiconosciutoDa: "MAC", Rete: "192.168.1.0/24", VistoDa: "PC-01", UltimaVolta: "2026-12-17T10:15:00+01:00"},
		{Nome: "Telefono", Tipo: "Telefono", IP: "192.168.2.30", MAC: "da:00:00:00:00:01", MACCasuale: true,
			Rete: "192.168.2.0/24", VistoDa: "PC-02", UltimaVolta: "2026-12-16T09:00:00+01:00"},
	},
	Postazioni: map[string]VistoInRete{idProva: {Stato: "visto", IP: "192.168.1.20", MAC: "aa:bb:cc:dd:ee:01", Come: "MAC"},
		"PC-2": {Stato: "non visto"}},
	Collegamenti: []Collegamento{{Da: "Router", A: "Rete 192.168.1.0/24", Tipo: "cavo", Zona: "Rete 192.168.1.0/24", IP: "192.168.1.1"}},
	Mappa: Mappa{Larghezza: 800, Altezza: 400,
		Zone: []ZonaMappa{{ID: "seg:local", Nome: "Rete 192.168.1.0/24", X: 20, Y: 20, W: 500, H: 300},
			{ID: "seg:192.168.2.0/24", Nome: "Rete 192.168.2.0/24", X: 560, Y: 20, W: 200, H: 150}},
		Nodi: []NodoMappa{{ID: "ip:192.168.1.1", Nome: "Router", IP: "192.168.1.1", X: 100, Y: 80},
			{ID: "ip:192.168.1.20", Nome: "Reception 1", IP: "192.168.1.20", X: 300, Y: 200},
			{ID: "ip:192.168.2.30", Nome: "Telefono", IP: "192.168.2.30", X: 660, Y: 100}},
		Linee: []LineaMappa{{Da: "seg:local", A: "ip:192.168.1.1"}, {Da: "seg:192.168.2.0/24", A: "ip:192.168.1.1"}}},
	Reti: []string{"192.168.1.0/24", "192.168.2.0/24"},
}

// motoreExcel dà riassuntoProva, un documento con versione e ora ricevute e
// l'esito che gli si passa; conta i riassunti chiesti.
type motoreExcel struct {
	riassunti int
	esito     EsitoRete
	errRete   error
}

func (m *motoreExcel) Riassunto(scan []byte, versione, generato string) ([]byte, error) {
	m.riassunti++
	return json.Marshal(map[string]any{"riassunto": riassuntoProva, "html": "<p>" + versione + " " + generato + "</p>"})
}

func (m *motoreExcel) Rete([]byte) ([]byte, error) {
	if m.errRete != nil {
		return nil, m.errRete
	}
	return json.Marshal(m.esito)
}

// strutturaDi dà la struttura della cartella dir.
func strutturaDi(t *testing.T, dir string) Struttura {
	t.Helper()
	s, err := Trova(filepath.Dir(dir), filepath.Base(dir))
	if err != nil {
		t.Fatal(err)
	}
	return s
}

// salvaConMotore salva il PC come salvaPC, ma con il motore: il file ha il
// riassunto e c'è il documento.
func salvaConMotore(t *testing.T, dir string, a *asset.Asset, m Motore) {
	t.Helper()
	ctl, err := Controlla(dir, a)
	if err != nil {
		t.Fatal(err)
	}
	s, err := Salva(dir, Salvataggio{Asset: a, Scan: json.RawMessage(`{"schema":1}`), Versione: "t", Esito: ctl.Esito,
		Altro: idDi(ctl.Altro), Nomi: ctl.Nomi, Motore: m})
	if err != nil || s.Avviso != "" {
		t.Fatalf("%+v %v", s, err)
	}
}

// salvaScansione salva una scansione della rete 192.168.1.0/24.
func salvaScansione(t *testing.T, dir, salvato, nomeComputer string) {
	t.Helper()
	sc := Scansione{Salvato: salvato, NomeComputer: nomeComputer, Inventory: json.RawMessage(`{"subnet":"192.168.1.0/24"}`)}
	if _, err := SalvaRete(dir, sc, "t"); err != nil {
		t.Fatal(err)
	}
}

func TestExcelFogli(t *testing.T) {
	if _, err := Excel(Struttura{Cartella: filepath.Join(t.TempDir(), "Inventario")}, nil, "t"); !errors.Is(err, ErrNonAttivo) {
		t.Fatalf("Excel senza inventario: %v", err)
	}
	dir := nuova(t)
	m := &motoreExcel{esito: esitoProva}
	salvaConMotore(t, dir, pcDiProva(), m)
	salvaPC(t, dir, &asset.Asset{NomeComputer: "PC-2"}, nil)
	if err := ImpostaNomi(dir, map[string]Nomi{idProva: {Nome: "Reception 1", Stanza: "Ingresso", Note: "=1+1"}}); err != nil {
		t.Fatal(err)
	}
	salvaScansione(t, dir, "2026-12-16T09:00:00+01:00", "PC-02")
	salvaScansione(t, dir, "2026-12-17T10:15:00+01:00", "PC-01")
	m.riassunti = 0
	path, err := Excel(strutturaDi(t, dir), m, "9.9.9")
	if err != nil || path != filepath.Join(dir, "Inventario Clinica Rossi.xlsx") {
		t.Fatalf("%q %v", path, err)
	}
	if m.riassunti != 0 {
		t.Fatalf("riassunti chiesti al motore anche se sono nei file: %d", m.riassunti)
	}
	nomi, fogli := leggiExcel(t, path)
	if !slices.Equal(nomi, []string{"Riepilogo", "Postazioni", "Problemi", "Dispositivi", "Rete", "Mappa della rete",
		"Seriali", "Programmi", "Stampanti", "Condivisioni"}) {
		t.Fatalf("fogli: %q", nomi)
	}
	for nome, col := range map[string][]string{"Riepilogo": colRiepilogo, "Postazioni": colPostazioni, "Problemi": colProblemi,
		"Dispositivi": colDispositivi, "Rete": colRete, "Seriali": colSeriali, "Programmi": colProgrammi,
		"Stampanti": colStampanti, "Condivisioni": colCondivisioni} {
		if !slices.Equal(fogli[nome][0], col) {
			t.Fatalf("intestazione di %s: %q", nome, fogli[nome][0])
		}
	}
	if len(colPostazioni) != 46 || !slices.Equal(colPostazioni[35:], []string{"Scheda video", "Salute dei dischi", "Spazio",
		"BitLocker", "TPM", "Secure Boot", "Windows 11", "Voto", "Frase", "Visto in rete", "Documento"}) {
		t.Fatalf("colonne di Postazioni: %d %q", len(colPostazioni), colPostazioni)
	}

	riep := fogli["Riepilogo"]
	var voci []string
	for i := 1; i < len(riep); i++ {
		voci = append(voci, cella(riep, i, "Voce")+" = "+cella(riep, i, "Valore"))
	}
	if want := []string{"Struttura = Clinica Rossi", "Aggiornato il = 17/12/2026 alle 10:15", "Versione di Polaris = 9.9.9",
		"PC salvati = 2", "PC in rete = 1 visto, 1 non visto, 0 non controllati", "Dispositivi in rete = 3",
		"Scansioni della rete = 2; l'ultima il 17/12/2026 alle 10:15 da PC-01", "Problemi = 1 critico, 1 di attenzione",
		"Nota = Polaris riscrive questo file a ogni salvataggio. Se lo modifichi, prima di riscriverlo ne tiene una copia con «modificato a mano» nel nome."}; !slices.Equal(voci, want) {
		t.Errorf("Riepilogo:\n%q\natteso\n%q", voci, want)
	}

	// Righe in ordine di identificativo: PC-2 viene prima di PC-RECEPTION_…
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
		"Accesso remoto": "AnyDesk", "Scheda video": "Intel UHD 630", "Salute dei dischi": "Disco 0: buona",
		"Spazio": "C: 120 GB su 237 GB (51 %)", "BitLocker": "Attivo", "TPM": "2.0", "Secure Boot": "Attivo",
		"Windows 11": "Compatibile", "Voto": "72 su 100, discreta", "Frase": "Il PC va bene",
		"Visto in rete": "sì, 192.168.1.20 (MAC)", "Documento": `Documenti\` + idProva + ".html",
	} {
		if got := cella(post, 2, col); got != want {
			t.Errorf("Postazioni, %s = %q, atteso %q", col, got, want)
		}
	}
	if !regexp.MustCompile(`^\d\d/\d\d/\d{4} \d\d:\d\d$`).MatchString(cella(post, 2, "Inventariato il")) {
		t.Errorf("Inventariato il: %q", cella(post, 2, "Inventariato il"))
	}
	for col, want := range map[string]string{"Nome postazione": "PC-2", "Programmi (numero)": "", "Scheda video": "—",
		"Voto": "—", "Frase": "—", "Visto in rete": "no", "Documento": "—"} {
		if got := cella(post, 1, col); got != want {
			t.Errorf("PC senza dati, %s = %q, atteso %q", col, got, want)
		}
	}

	if prob := fogli["Problemi"]; len(prob) != 3 || !slices.Equal(prob[1], []string{"Reception 1", "PC-RECEPTION", "Critico",
		"Sicurezza", "Antivirus: spento", "Accendi l'antivirus"}) || cella(prob, 2, "Gravità") != "Attenzione" {
		t.Errorf("Problemi: %q", prob)
	}
	disp := fogli["Dispositivi"]
	if len(disp) != 4 || cella(disp, 1, "MAC casuale") != "no" || cella(disp, 3, "MAC casuale") != "sì" ||
		cella(disp, 1, "Ultima volta visto") != "17/12/2026 10:15" || cella(disp, 2, "Riconosciuto da") != "MAC" ||
		cella(disp, 2, "Postazione") != "Reception 1" || cella(disp, 2, "Stanza") != "Ingresso" || cella(disp, 3, "Visto da") != "PC-02" {
		t.Errorf("Dispositivi: %q", disp)
	}
	if r := fogli["Rete"]; len(r) != 2 || !slices.Equal(r[1], []string{"Router", "Rete 192.168.1.0/24", "cavo", "Rete 192.168.1.0/24", "192.168.1.1"}) {
		t.Errorf("Rete: %q", r)
	}

	// Mappa: 2 zone e 3 dispositivi spostati di 60 pixel in basso, 2 linee.
	if got := fogli["Mappa della rete"][0][0]; got != "Mappa della rete di «Clinica Rossi». In Excel le forme si spostano e le linee restano agganciate." {
		t.Errorf("riga 1 della mappa: %q", got)
	}
	p := parti(t, path)
	if !strings.Contains(string(p["xl/worksheets/_rels/sheet6.xml.rels"]), "../drawings/drawing1.xml") {
		t.Fatal("la mappa non ha il disegno")
	}
	d := string(p["xl/drawings/drawing1.xml"])
	if n, l := strings.Count(d, "<xdr:sp "), strings.Count(d, "<xdr:cxnSp "); n != 5 || l != 2 {
		t.Errorf("forme %d, linee %d", n, l)
	}
	px := func(x, y, w, h int) string {
		return fmt.Sprintf(`<a:off x="%d" y="%d"/><a:ext cx="%d" cy="%d"/>`, x*9525, y*9525, w*9525, h*9525)
	}
	for _, want := range []string{px(20, 80, 500, 300), px(48, 118, 104, 44), "<a:t>Router</a:t>", "<a:t>192.168.1.1</a:t>"} {
		if !strings.Contains(d, want) {
			t.Errorf("nel disegno manca %s", want)
		}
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
	nessunTemp(t, dir)
}

// zipCon scrive in path uno zip con docProps/app.xml dell'applicazione app.
func zipCon(t *testing.T, path, app string) []byte {
	t.Helper()
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	f, err := z.Create("docProps/app.xml")
	if err == nil {
		_, err = io.WriteString(f, `<Properties><Application>`+app+`</Application></Properties>`)
	}
	if err == nil {
		err = z.Close()
	}
	if err != nil {
		t.Fatal(err)
	}
	scrivi(t, path, buf.String())
	return buf.Bytes()
}

func TestExcelModificatoAMano(t *testing.T) {
	dir := aperto(t)
	s := strutturaDi(t, dir)
	out := FileExcel(s)
	modifica := time.Date(2026, 12, 18, 9, 5, 0, 0, time.Local)
	copia := filepath.Join(dir, "Inventario Clinica Rossi (modificato a mano il 2026-12-18 09.05)")
	excel := func() {
		t.Helper()
		if err := os.Chtimes(out, modifica, modifica); err != nil {
			t.Fatal(err)
		}
		if _, err := Excel(s, nil, "t"); err != nil {
			t.Fatal(err)
		}
		if !diPolaris(out) {
			t.Fatal("l'Excel nuovo non è di Polaris")
		}
	}

	// Salvato da Excel: si tiene una copia con la data del file.
	salvato := zipCon(t, out, "Microsoft Excel")
	excel()
	if b, _ := os.ReadFile(copia + ".xlsx"); !bytes.Equal(b, salvato) {
		t.Fatal("copia dell'Excel salvato da Excel")
	}
	// Un file che non è uno zip: copia anche questo, con « (2)».
	scrivi(t, out, "non sono un Excel")
	excel()
	if b, _ := os.ReadFile(copia + " (2).xlsx"); string(b) != "non sono un Excel" {
		t.Fatalf("copia del file rovinato: %q", b)
	}
	// Un Excel di Polaris si riscrive senza copie.
	excel()
	if copie, _ := filepath.Glob(filepath.Join(dir, "*modificato a mano*")); len(copie) != 2 {
		t.Fatalf("copie: %q", copie)
	}
	nessunTemp(t, dir)
}

func TestExcelAperto(t *testing.T) {
	dir := aperto(t)
	s := strutturaDi(t, dir)
	path, err := Excel(s, nil, "t")
	if err != nil {
		t.Fatal(err)
	}
	prima, _ := os.ReadFile(path)
	sostituisciExcel = func(da, a string) error { return errors.New("file aperto") }
	t.Cleanup(func() { sostituisciExcel = rinomina })
	if err := ImpostaNomi(dir, map[string]Nomi{idProva: {Nome: "Accettazione"}}); err != nil {
		t.Fatal(err)
	}
	if _, err := Excel(s, nil, "t"); !errors.Is(err, ErrExcelAperto) || err.Error() != "L'Excel è aperto: chiudilo e premi Aggiorna Excel" {
		t.Fatalf("Excel aperto: %v", err)
	}
	if dopo, _ := os.ReadFile(path); !bytes.Equal(dopo, prima) {
		t.Fatal("l'Excel è cambiato anche se non si poteva sostituire")
	}
	nessunTemp(t, dir)
}

// radiceProva crea la radice di un inventario della prima consegna.
func radiceProva(t *testing.T) (string, Struttura) {
	t.Helper()
	radice := filepath.Join(t.TempDir(), "Inventario")
	scrivi(t, filepath.Join(radice, "inventario.json"), `{"schema":1,"struttura":"Clinica Rossi","creato":"2026-12-13T10:00:00+01:00"}`)
	scrivi(t, filepath.Join(radice, "Inventario.xlsx"), "primo")
	scrivi(t, filepath.Join(radice, "Inventario (precedente).xlsx"), "precedente")
	s, err := Trova(radice, Radice)
	if err != nil {
		t.Fatal(err)
	}
	return radice, s
}

func TestExcelRadice(t *testing.T) {
	radice, s := radiceProva(t)
	// PC della prima consegna, senza riassunto: uno con l'analisi e uno senza.
	scrivi(t, filepath.Join(radice, "PC", "PC-A.json"), `{"schema":1,"id":"PC-A","salvato":"2026-12-13T18:30:00+01:00",`+
		`"polaris":"0.13.1","asset":{"nomeComputer":"PC-A"},"scan":{"schema":1}}`)
	scrivi(t, filepath.Join(radice, "PC", "PC-B.json"), `{"schema":1,"id":"PC-B","salvato":"2026-12-13T18:40:00+01:00",`+
		`"polaris":"0.13.1","asset":{"nomeComputer":"PC-B"}}`)
	scrivi(t, filepath.Join(radice, "Vecchi", "Inventario.xlsx"), "già lì")
	m := &motoreExcel{}
	path, err := Excel(s, m, "9.9.9")
	if err != nil || path != filepath.Join(radice, "Inventario Clinica Rossi.xlsx") || FileExcel(s) != path {
		t.Fatalf("%q %v", path, err)
	}
	// Documento con la versione e l'ora del salvataggio del PC.
	for f, want := range map[string]string{"Vecchi/Inventario.xlsx": "già lì", "Vecchi/Inventario (2).xlsx": "primo",
		"Vecchi/Inventario (precedente).xlsx": "precedente", "Documenti/PC-A.html": "<p>0.13.1 13/12/2026 alle 18:30</p>"} {
		if b, _ := os.ReadFile(filepath.Join(radice, f)); string(b) != want {
			t.Errorf("%s: %q, atteso %q", f, b, want)
		}
	}
	for _, f := range []string{"Inventario.xlsx", "Inventario (precedente).xlsx", "Documenti/PC-B.html"} {
		if _, err := os.Stat(filepath.Join(radice, f)); !errors.Is(err, fs.ErrNotExist) {
			t.Errorf("%s: %v", f, err)
		}
	}
	// Il file del PC non cambia: il riassunto resta in memoria.
	if b, _ := os.ReadFile(filepath.Join(radice, "PC", "PC-A.json")); strings.Contains(string(b), "riassunto") {
		t.Fatalf("file del PC riscritto: %s", b)
	}
	_, fogli := leggiExcel(t, path)
	post := fogli["Postazioni"]
	if cella(post, 1, "Voto") != "72 su 100, discreta" || cella(post, 1, "Documento") != `Documenti\PC-A.html` ||
		cella(post, 2, "Voto") != "—" || cella(post, 2, "Scheda video") != "—" || cella(post, 2, "Documento") != "—" {
		t.Errorf("Postazioni: %q", post)
	}
	if prob := fogli["Problemi"]; len(prob) != 3 || cella(prob, 1, "Postazione") != "PC-A" {
		t.Errorf("Problemi: %q", prob)
	}
	if got := cella(fogli["Riepilogo"], 2, "Valore"); got != "13/12/2026 alle 10:00" {
		t.Errorf("Aggiornato il: %q", got)
	}
	// Il secondo Excel usa il riassunto in memoria.
	if _, err := Excel(s, m, "9.9.9"); err != nil || m.riassunti != 1 {
		t.Fatalf("riassunti: %d %v", m.riassunti, err)
	}
	nessunTemp(t, radice)
}

// motoreDocumentoOrfano si ferma nel riassunto dell'analisi della prima
// consegna, avvisando su dentro, finché il test non chiude via.
type motoreDocumentoOrfano struct {
	dentro, via chan struct{}
}

func (m *motoreDocumentoOrfano) Riassunto(scan []byte, versione, generato string) ([]byte, error) {
	if string(scan) == `{"schema":1,"prima":true}` {
		m.dentro <- struct{}{}
		<-m.via
	}
	return json.Marshal(map[string]any{"riassunto": riassuntoProva, "html": "<p>" + versione + " " + generato + "</p>"})
}

func (m *motoreDocumentoOrfano) Rete([]byte) ([]byte, error) { return json.Marshal(EsitoRete{}) }

// Un PC della prima consegna sostituito con l'OK mentre il motore lavora per
// l'Excel non lascia il suo documento in Documenti\ (spec 6.14), che ci fosse
// già o no.
func TestExcelPCSostituitoDuranteLaCostruzione(t *testing.T) {
	for _, c := range []struct {
		documento bool // documento scritto in una sessione di prima
		vecchi    int  // documenti attesi in Vecchi\Documenti
	}{{false, 0}, {true, 1}} {
		radice, s := radiceProva(t)
		scrivi(t, filepath.Join(radice, "PC", "PC-A.json"), `{"schema":1,"id":"PC-A","salvato":"2026-12-13T18:30:00+01:00","polaris":"0.13.1",`+
			`"asset":{"nomeComputer":"PC-A","uuid":"4C4C4544-0042-3510-8051-B4C04F583732"},"scan":{"schema":1,"prima":true}}`)
		if c.documento {
			scrivi(t, filepath.Join(radice, "Documenti", "PC-A.html"), "di prima")
		}
		m := &motoreDocumentoOrfano{dentro: make(chan struct{}), via: make(chan struct{})}
		fatto := make(chan error)
		go func() { _, err := Excel(s, m, "9.9.9"); fatto <- err }()
		<-m.dentro // i file sono letti, il motore lavora fuori dal blocco

		// Intanto arriva l'OK per un PC con lo stesso nome e un altro hardware.
		nuovo := &asset.Asset{NomeComputer: "PC-A", UUID: "4C4C4544-0099-3510-8051-B4C04F583799"}
		ctl, errCtl := Controlla(radice, nuovo)
		sv, errSalva := Salva(radice, Salvataggio{Asset: nuovo, Scan: json.RawMessage(`{"schema":1}`), Versione: "t",
			Esito: ctl.Esito, Altro: idDi(ctl.Altro), Nomi: ctl.Nomi, Sostituisci: true, Motore: m})
		close(m.via)
		errExcel := <-fatto
		if errCtl != nil || ctl.Esito != EsitoAltroSeriale || idDi(ctl.Altro) != "PC-A" || errSalva != nil || sv.Avviso != "" || errExcel != nil {
			t.Fatalf("controllo %+v %v; salvataggio %+v %v; Excel %v", ctl, errCtl, sv, errSalva, errExcel)
		}

		if _, err := os.Stat(filepath.Join(radice, "Documenti", "PC-A.html")); !errors.Is(err, fs.ErrNotExist) {
			t.Errorf("con documento %v: il documento del PC sostituito è in Documenti (%v)", c.documento, err)
		}
		if vecchi, _ := filepath.Glob(filepath.Join(radice, "Vecchi", "Documenti", "PC-A-*.html")); len(vecchi) != c.vecchi {
			t.Errorf("con documento %v: in Vecchi\\Documenti %q", c.documento, vecchi)
		}
		// La costruzione che segue l'OK ha solo il PC nuovo, con il suo documento.
		path, err := Excel(s, m, "9.9.9")
		if err != nil {
			t.Fatal(err)
		}
		_, fogli := leggiExcel(t, path)
		if post := fogli["Postazioni"]; len(post) != 2 || cella(post, 1, "Documento") != `Documenti\`+sv.ID+".html" {
			t.Errorf("con documento %v: Postazioni %q", c.documento, post)
		}
		nessunTemp(t, radice)
	}
}

func TestExcelRadiceVecchioAperto(t *testing.T) {
	radice, s := radiceProva(t)
	spostaVecchio = func(da, a string) error {
		if filepath.Base(da) == "Inventario.xlsx" {
			return errors.New("file aperto")
		}
		return rinomina(da, a)
	}
	t.Cleanup(func() { spostaVecchio = rinomina })
	path, err := Excel(s, nil, "t")
	if err != nil || !diPolaris(path) {
		t.Fatalf("%q %v", path, err)
	}
	if got := elencoFile(t, radice); !slices.Equal(got, []string{".", "Inventario Clinica Rossi.xlsx", "Inventario.xlsx",
		"Vecchi", "Vecchi/Inventario (precedente).xlsx", "inventario.json"}) {
		t.Fatalf("file: %q", got)
	}
}

func TestExcelSenzaMotore(t *testing.T) {
	dir := nuova(t)
	s := strutturaDi(t, dir)
	salvaConMotore(t, dir, pcDiProva(), &motoreExcel{})
	salvaPC(t, dir, &asset.Asset{NomeComputer: "PC-2"}, json.RawMessage(`{"schema":1}`))
	salvaScansione(t, dir, "2026-12-17T10:15:00+01:00", "PC-01")
	excel := func(m Motore) map[string][][]string {
		t.Helper()
		path, err := Excel(s, m, "t")
		if err != nil {
			t.Fatal(err)
		}
		_, fogli := leggiExcel(t, path)
		return fogli
	}

	// Senza motore: il riassunto nel file resta, il resto vale «—».
	fogli := excel(nil)
	post := fogli["Postazioni"]
	if cella(post, 1, "Voto") != "—" || cella(post, 2, "Voto") != "72 su 100, discreta" ||
		cella(post, 1, "Visto in rete") != "—" || cella(post, 2, "Visto in rete") != "—" {
		t.Errorf("Postazioni: %q", post)
	}
	if len(fogli["Dispositivi"]) != 1 || len(fogli["Rete"]) != 1 || len(fogli["Problemi"]) != 3 {
		t.Errorf("Dispositivi %d, Rete %d, Problemi %d", len(fogli["Dispositivi"]), len(fogli["Rete"]), len(fogli["Problemi"]))
	}
	riep := fogli["Riepilogo"]
	for i, want := range map[int]string{5: "—", 6: "—", 7: "1; l'ultima il 17/12/2026 alle 10:15 da PC-01", 8: "1 critico, 1 di attenzione"} {
		if got := cella(riep, i, "Valore"); got != want {
			t.Errorf("Riepilogo, %s = %q, atteso %q", cella(riep, i, "Voce"), got, want)
		}
	}
	if got := fogli["Mappa della rete"][0][0]; got != "Mappa non disponibile: motore di analisi non disponibile" {
		t.Errorf("mappa senza motore: %q", got)
	}
	if _, err := os.Stat(filepath.Join(dir, "Documenti", "PC-2.html")); !errors.Is(err, fs.ErrNotExist) {
		t.Errorf("documento senza motore: %v", err)
	}

	// Rete che non riesce: i riassunti sì, la mappa no.
	fogli = excel(&motoreExcel{errRete: errors.New("goja: errore")})
	if got := fogli["Mappa della rete"][0][0]; got != "Mappa non disponibile: goja: errore" {
		t.Errorf("mappa con la rete che non riesce: %q", got)
	}
	if got := cella(fogli["Postazioni"], 1, "Voto"); got != "72 su 100, discreta" {
		t.Errorf("riassunto calcolato: %q", got)
	}

	// Una scansione rovinata non ferma l'Excel.
	scrivi(t, filepath.Join(dir, "Rete", "20261219-090000-PC-C.json"), "{")
	fogli = excel(&motoreExcel{esito: esitoProva})
	if got := fogli["Mappa della rete"][0][0]; !strings.HasPrefix(got, `Mappa non disponibile: il file Rete\20261219-090000-PC-C.json non si legge`) {
		t.Errorf("mappa con una scansione rovinata: %q", got)
	}
	if got := cella(fogli["Riepilogo"], 7, "Valore"); got != "—" {
		t.Errorf("scansioni con una rovinata: %q", got)
	}

	// Senza scansioni la mappa lo dice, e non c'è disegno.
	if err := os.RemoveAll(filepath.Join(dir, "Rete")); err != nil {
		t.Fatal(err)
	}
	fogli = excel(&motoreExcel{esito: esitoProva})
	if got := fogli["Mappa della rete"][0][0]; got != "Nessuna scansione della rete salvata: premi Scansiona la rete nella pagina Inventario tecnico di Polaris." {
		t.Errorf("mappa senza scansioni: %q", got)
	}
	if _, ok := parti(t, FileExcel(s))["xl/drawings/drawing1.xml"]; ok {
		t.Error("disegno senza scansioni")
	}
	nessunTemp(t, dir)
}

func TestExcelGrande(t *testing.T) {
	dir := aperto(t)
	salvaScansione(t, dir, "2026-12-17T10:15:00+01:00", "PC-01")
	e := EsitoRete{Mappa: Mappa{Zone: []ZonaMappa{{ID: "seg:local", Nome: "Rete", W: 3700, H: 900}}}}
	for i := range 300 {
		ip := fmt.Sprintf("10.0.%d.%d", i/250, i%250+1)
		nome := "Dispositivo " + strconv.Itoa(i)
		e.Dispositivi = append(e.Dispositivi, Dispositivo{Nome: nome, IP: ip})
		e.Mappa.Nodi = append(e.Mappa.Nodi, NodoMappa{ID: "ip:" + ip, Nome: nome, IP: ip, X: 60 + i%30*120, Y: 40 + i/30*80})
		e.Mappa.Linee = append(e.Mappa.Linee, LineaMappa{Da: "seg:local", A: "ip:" + ip})
	}
	path, err := Excel(strutturaDi(t, dir), &motoreExcel{esito: e}, "t")
	if err != nil {
		t.Fatal(err)
	}
	d := parti(t, path)["xl/drawings/drawing1.xml"]
	for dec := xml.NewDecoder(bytes.NewReader(d)); ; {
		if _, err := dec.Token(); err == io.EOF {
			break
		} else if err != nil {
			t.Fatalf("disegno: %v", err)
		}
	}
	if n, l := bytes.Count(d, []byte("<xdr:sp ")), bytes.Count(d, []byte("<xdr:cxnSp ")); n != 301 || l != 300 {
		t.Fatalf("forme %d, linee %d", n, l)
	}
	if _, fogli := leggiExcel(t, path); len(fogli["Dispositivi"]) != 301 {
		t.Fatalf("righe di Dispositivi: %d", len(fogli["Dispositivi"]))
	}
}

// parti dà i file dentro lo zip dell'Excel.
func parti(t *testing.T, path string) map[string][]byte {
	t.Helper()
	z, err := zip.OpenReader(path)
	if err != nil {
		t.Fatal(err)
	}
	defer z.Close()
	out := map[string][]byte{}
	for _, f := range z.File {
		r, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		out[f.Name], err = io.ReadAll(r)
		r.Close()
		if err != nil {
			t.Fatal(err)
		}
	}
	return out
}

// leggiExcel rilegge i fogli scritti da xlsx.Write: nomi in ordine e righe
// di ogni foglio.
func leggiExcel(t *testing.T, path string) ([]string, map[string][][]string) {
	t.Helper()
	p := parti(t, path)
	var wb struct {
		Sheets []struct {
			Name string `xml:"name,attr"`
		} `xml:"sheets>sheet"`
	}
	if err := xml.Unmarshal(p["xl/workbook.xml"], &wb); err != nil {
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
		if err := xml.Unmarshal(p[fmt.Sprintf("xl/worksheets/sheet%d.xml", i+1)], &sh); err != nil {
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
