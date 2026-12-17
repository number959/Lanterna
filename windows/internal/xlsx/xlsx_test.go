package xlsx

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"io"
	"os/exec"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// Strutture per rileggere i file scritti.
type xWorkbook struct {
	Sheets []struct {
		Name string `xml:"name,attr"`
		ID   string `xml:"http://schemas.openxmlformats.org/officeDocument/2006/relationships id,attr"`
	} `xml:"sheets>sheet"`
	Names []struct {
		Name  string `xml:"name,attr"`
		Local string `xml:"localSheetId,attr"`
		Value string `xml:",chardata"`
	} `xml:"definedNames>definedName"`
}

type xCell struct {
	R    string    `xml:"r,attr"`
	T    string    `xml:"t,attr"`
	S    string    `xml:"s,attr"`
	F    *struct{} `xml:"f"`
	Text string    `xml:"is>t"`
}

type xSheet struct {
	Pane struct {
		YSplit      string `xml:"ySplit,attr"`
		TopLeftCell string `xml:"topLeftCell,attr"`
		State       string `xml:"state,attr"`
	} `xml:"sheetViews>sheetView>pane"`
	Formato struct {
		Altezza string `xml:"defaultRowHeight,attr"`
		Fissa   string `xml:"customHeight,attr"`
	} `xml:"sheetFormatPr"`
	Cols []struct {
		Max   string `xml:"max,attr"`
		Width string `xml:"width,attr"`
	} `xml:"cols>col"`
	Rows []struct {
		R     string  `xml:"r,attr"`
		Cells []xCell `xml:"c"`
	} `xml:"sheetData>row"`
	AutoFilter *struct {
		Ref string `xml:"ref,attr"`
	} `xml:"autoFilter"`
	// Con il namespace completo: resta vuoto se manca xmlns:r sulla radice.
	Drawing *struct {
		ID string `xml:"http://schemas.openxmlformats.org/officeDocument/2006/relationships id,attr"`
	} `xml:"drawing"`
}

// Strutture per rileggere un disegno.
type xNv struct {
	ID   string `xml:"id,attr"`
	Name string `xml:"name,attr"`
}

type xAggancio struct {
	ID  string `xml:"id,attr"`
	Idx string `xml:"idx,attr"`
}

type xAncora struct {
	Col    string `xml:"col"`
	ColOff string `xml:"colOff"`
	Row    string `xml:"row"`
	RowOff string `xml:"rowOff"`
}

type xDisegno struct {
	Ancore []struct {
		EditAs string  `xml:"editAs,attr"`
		From   xAncora `xml:"from"`
		Sp     *struct {
			Nv    xNv      `xml:"nvSpPr>cNvPr"`
			Righe []string `xml:"txBody>p>r>t"`
		} `xml:"sp"`
		Cxn *struct {
			Nv   xNv       `xml:"nvCxnSpPr>cNvPr"`
			Da   xAggancio `xml:"nvCxnSpPr>cNvCxnSpPr>stCxn"`
			A    xAggancio `xml:"nvCxnSpPr>cNvCxnSpPr>endCxn"`
			Xfrm struct {
				FlipH string `xml:"flipH,attr"`
				FlipV string `xml:"flipV,attr"`
			} `xml:"spPr>xfrm"`
		} `xml:"cxnSp"`
	} `xml:"twoCellAnchor"`
}

// apri rilegge lo zip: ogni parte deve essere XML ben formato.
func apri(t *testing.T, b []byte) map[string][]byte {
	t.Helper()
	z, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		t.Fatal(err)
	}
	parti := map[string][]byte{}
	for _, f := range z.File {
		r, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		data, err := io.ReadAll(r)
		r.Close()
		if err != nil {
			t.Fatal(err)
		}
		d := xml.NewDecoder(bytes.NewReader(data))
		for {
			if _, err := d.Token(); err == io.EOF {
				break
			} else if err != nil {
				t.Fatalf("%s non è XML valido: %v", f.Name, err)
			}
		}
		parti[f.Name] = data
	}
	return parti
}

func decodifica(t *testing.T, data []byte, v any) {
	t.Helper()
	if err := xml.Unmarshal(data, v); err != nil {
		t.Fatal(err)
	}
}

func TestWrite(t *testing.T) {
	lungo := strings.Repeat("x", 40000)
	emoji := strings.Repeat("y", maxCella-1) + "😀" // l'emoji vale 2 unità: non ci sta
	fogli := []Sheet{
		{Name: "Postazioni", Header: []string{"Nome", "Note", "Altro"}, Rows: [][]string{
			{`<a> & "b" 'c'`, "=SOMMA(A1:A2)", " spazio iniziale"},
			{"contr\x01ollo\x0b e\ttab", "àèé€😀", ""},
			{lungo, emoji, "\xffbyte non UTF-8"},
		}},
		{Name: "Nome/con:caratteri*vietati?[e]\\ e troppo lungo per Excel", Header: []string{"A"}},
		{Name: "postazioni", Rows: [][]string{{"senza intestazione"}}},
		{Name: "''"},
	}
	var buf bytes.Buffer
	if err := Write(&buf, fogli); err != nil {
		t.Fatal(err)
	}
	parti := apri(t, buf.Bytes())
	for _, nome := range []string{"[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels",
		"xl/styles.xml", "docProps/app.xml", "docProps/core.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet4.xml"} {
		if parti[nome] == nil {
			t.Fatalf("manca %s", nome)
		}
	}
	for i := 1; i <= 4; i++ {
		p := "/xl/worksheets/sheet" + strconv.Itoa(i) + ".xml"
		if !strings.Contains(string(parti["[Content_Types].xml"]), `PartName="`+p+`"`) || !strings.Contains(string(parti["xl/_rels/workbook.xml.rels"]), `Target="worksheets/sheet`+strconv.Itoa(i)+`.xml"`) {
			t.Fatalf("%s senza tipo o senza collegamento", p)
		}
		if !conR(parti[p[1:]]) {
			t.Fatalf("%s senza xmlns:r sulla radice", p)
		}
	}

	var wb xWorkbook
	decodifica(t, parti["xl/workbook.xml"], &wb)
	var nomi []string
	for _, s := range wb.Sheets {
		nomi = append(nomi, s.Name)
	}
	attesi := []string{"Postazioni", "Nomeconcaratterivietatie e trop", "postazioni (2)", "Foglio4"}
	if !slices.Equal(nomi, attesi) {
		t.Fatalf("nomi dei fogli: %q, attesi %q", nomi, attesi)
	}
	for _, n := range nomi {
		if len([]rune(n)) > 31 {
			t.Fatalf("nome troppo lungo: %q", n)
		}
	}
	if len(wb.Names) != 3 || wb.Names[0].Value != "'Postazioni'!$A$1:$C$4" || wb.Names[0].Local != "0" || wb.Names[2].Value != "'postazioni (2)'!$A$1:$A$2" {
		t.Fatalf("aree dei filtri: %+v", wb.Names)
	}

	var sh xSheet
	decodifica(t, parti["xl/worksheets/sheet1.xml"], &sh)
	if sh.Pane.YSplit != "1" || sh.Pane.TopLeftCell != "A2" || sh.Pane.State != "frozen" {
		t.Fatalf("prima riga non bloccata: %+v", sh.Pane)
	}
	if sh.AutoFilter == nil || sh.AutoFilter.Ref != "A1:C4" {
		t.Fatalf("filtro automatico: %+v", sh.AutoFilter)
	}
	if len(sh.Cols) != 3 {
		t.Fatalf("colonne: %+v", sh.Cols)
	}
	for _, c := range sh.Cols {
		if w, _ := strconv.Atoi(c.Width); w < minLarg || w > maxLarg {
			t.Fatalf("larghezza fuori misura: %s", c.Width)
		}
	}
	celle := map[string]xCell{}
	for _, r := range sh.Rows {
		for _, c := range r.Cells {
			if c.T != "inlineStr" || c.F != nil {
				t.Fatalf("cella %s non è testo inline: %+v", c.R, c)
			}
			celle[c.R] = c
		}
	}
	if celle["A1"].S != "1" || celle["A1"].Text != "Nome" || celle["A2"].S != "" {
		t.Fatalf("intestazione: %+v %+v", celle["A1"], celle["A2"])
	}
	for ref, want := range map[string]string{
		"A2": `<a> & "b" 'c'`,
		"B2": "=SOMMA(A1:A2)",
		"C2": " spazio iniziale",
		"A3": "controllo e\ttab",
		"B3": "àèé€😀",
		"A4": strings.Repeat("x", maxCella),
		"B4": strings.Repeat("y", maxCella-1),
		"C4": "byte non UTF-8",
	} {
		if got := celle[ref].Text; got != want {
			t.Errorf("%s = %.40q (lunghezza %d), atteso %.40q", ref, got, len(got), want)
		}
	}
	if _, ok := celle["C3"]; ok {
		t.Error("la cella vuota non va scritta")
	}

	var vuoto xSheet
	decodifica(t, parti["xl/worksheets/sheet4.xml"], &vuoto)
	if vuoto.AutoFilter != nil || len(vuoto.Rows) != 0 {
		t.Fatalf("foglio vuoto: %+v", vuoto)
	}
	if err := Write(io.Discard, nil); err == nil {
		t.Fatal("cartella di lavoro senza fogli accettata")
	}
}

// conR dice se la radice dichiara il prefisso r delle relazioni.
func conR(data []byte) bool {
	d := xml.NewDecoder(bytes.NewReader(data))
	for {
		tok, err := d.Token()
		if err != nil {
			return false
		}
		if se, ok := tok.(xml.StartElement); ok {
			return slices.Contains(se.Attr, xml.Attr{Name: xml.Name{Space: "xmlns", Local: "r"}, Value: nsRel})
		}
	}
}

// conDisegno scrive due fogli: il secondo ha una zona e due dispositivi, una
// linea tra loro e una verso una forma che non c'è.
func conDisegno(t *testing.T) map[string][]byte {
	t.Helper()
	d := &Disegno{
		Forme: []Forma{
			{ID: "z", Testo: "Rete 192.168.1.0/24", X: 40, Y: 40, W: 400, H: 200, Zona: true},
			{ID: "a", Testo: "Router <1> & \"2\"\n192.168.1.1", X: 60, Y: 90, W: 104, H: 44},
			{ID: "b", Testo: "PC-01\r\n192.168.1.23\x01", X: 300, Y: 300, W: 104, H: 44},
		},
		Linee: []Linea{{"a", "b"}, {"a", "manca"}},
	}
	var buf bytes.Buffer
	if err := Write(&buf, []Sheet{
		{Name: "Dati", Header: []string{"A", "B"}, Rows: [][]string{{"1", "2"}}},
		{Name: "Mappa della rete", Rows: [][]string{{"Mappa"}}, Disegno: d},
	}); err != nil {
		t.Fatal(err)
	}
	return apri(t, buf.Bytes())
}

func TestDisegno(t *testing.T) {
	parti := conDisegno(t)
	for _, nome := range []string{"xl/drawings/drawing1.xml", "xl/worksheets/_rels/sheet2.xml.rels"} {
		if parti[nome] == nil {
			t.Fatalf("manca %s", nome)
		}
	}
	if parti["xl/worksheets/_rels/sheet1.xml.rels"] != nil {
		t.Fatal("collegamenti per il foglio senza disegno")
	}
	if !strings.Contains(string(parti["[Content_Types].xml"]), `<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`) {
		t.Fatal("disegno senza tipo in [Content_Types].xml")
	}
	var rels struct {
		Rel []struct {
			ID     string `xml:"Id,attr"`
			Type   string `xml:"Type,attr"`
			Target string `xml:"Target,attr"`
		} `xml:"Relationship"`
	}
	decodifica(t, parti["xl/worksheets/_rels/sheet2.xml.rels"], &rels)
	if len(rels.Rel) != 1 || rels.Rel[0].ID != "rId1" || rels.Rel[0].Type != nsRel+"/drawing" || rels.Rel[0].Target != "../drawings/drawing1.xml" {
		t.Fatalf("collegamento del disegno: %+v", rels.Rel)
	}

	var sh xSheet
	decodifica(t, parti["xl/worksheets/sheet2.xml"], &sh)
	if sh.Drawing == nil || sh.Drawing.ID != "rId1" {
		t.Fatalf("<drawing> senza r:id=\"rId1\" (o radice senza xmlns:r): %+v", sh.Drawing)
	}
	if bytes.Contains(parti["xl/worksheets/sheet2.xml"], []byte("<pane")) || sh.AutoFilter != nil {
		t.Fatal("riga bloccata o filtro nel foglio con il disegno")
	}
	if len(sh.Cols) != 1 || sh.Cols[0].Max != "16384" || sh.Cols[0].Width != "8.7109375" || sh.Formato.Altezza != "15" || sh.Formato.Fissa != "1" {
		t.Fatalf("celle della tela: %+v %+v", sh.Cols, sh.Formato)
	}
	if len(sh.Rows) != 2 || len(sh.Rows[1].Cells) != 1 || sh.Rows[1].Cells[0].R != "A2" || sh.Rows[1].Cells[0].Text != "Mappa" {
		t.Fatalf("righe di testo del foglio con il disegno: %+v", sh.Rows)
	}
	var wb xWorkbook
	decodifica(t, parti["xl/workbook.xml"], &wb)
	if len(wb.Names) != 1 || wb.Names[0].Local != "0" {
		t.Fatalf("aree dei filtri: %+v", wb.Names)
	}

	var d xDisegno
	decodifica(t, parti["xl/drawings/drawing1.xml"], &d)
	ids := map[string]bool{}
	forme := map[string]int{} // nome → indice dell'ancora
	linee := 0
	for i, a := range d.Ancore {
		var nv xNv
		switch {
		case a.Sp != nil:
			nv = a.Sp.Nv
			forme[nv.Name] = i
		case a.Cxn != nil:
			nv = a.Cxn.Nv
			linee++
		}
		if a.EditAs != "absolute" || nv.ID == "" || ids[nv.ID] || strings.ContainsAny(nv.Name, "\r\n") {
			t.Fatalf("oggetto %d: editAs %q, id %q (già usato: %v), nome %q", i, a.EditAs, nv.ID, ids[nv.ID], nv.Name)
		}
		ids[nv.ID] = true
	}
	ia, oka := forme[`Router <1> & "2" 192.168.1.1`]
	ib, okb := forme["PC-01 192.168.1.23"]
	if len(forme) != 3 || linee != 1 || !oka || !okb {
		t.Fatalf("forme %v e %d linee, attese 3 forme (con «a» e «b») e 1 linea", forme, linee)
	}
	if from := d.Ancore[ia].From; from != (xAncora{"0", strconv.Itoa(60 * 9525), "4", strconv.Itoa(10 * 9525)}) {
		t.Fatalf("angolo della forma «a»: %+v", from)
	}
	if righe := d.Ancore[ib].Sp.Righe; !slices.Equal(righe, []string{"PC-01", "192.168.1.23"}) {
		t.Fatalf("testo della forma «b»: %q", righe)
	}
	for _, a := range d.Ancore {
		if c := a.Cxn; c != nil && (c.Da.ID != d.Ancore[ia].Sp.Nv.ID || c.A.ID != d.Ancore[ib].Sp.Nv.ID) {
			t.Fatalf("linea agganciata a %q e %q, attese le forme «a» (%s) e «b» (%s)", c.Da.ID, c.A.ID, d.Ancore[ia].Sp.Nv.ID, d.Ancore[ib].Sp.Nv.ID)
		}
	}
}

func TestDisegnoXmllint(t *testing.T) {
	xmllint, err := exec.LookPath("xmllint")
	if err != nil {
		t.Skip("xmllint non c'è")
	}
	for nome, data := range conDisegno(t) {
		cmd := exec.Command(xmllint, "--noout", "-")
		cmd.Stdin = bytes.NewReader(data)
		// Con un prefisso non dichiarato xmllint esce con 0 ma scrive l'errore.
		if out, err := cmd.CombinedOutput(); err != nil || len(out) > 0 {
			t.Errorf("%s: %v\n%s", nome, err, out)
		}
	}
}

// TestAggancio prova le linee in tutte le direzioni: punti di aggancio e
// rovesciamenti.
func TestAggancio(t *testing.T) {
	d := &Disegno{Forme: []Forma{
		{ID: "o", Testo: "o", X: 300, Y: 300, W: 104, H: 44},
		{ID: "giù", Testo: "giù", X: 300, Y: 400, W: 104, H: 44},
		{ID: "su", Testo: "su", X: 100, Y: 100, W: 104, H: 44},
		{ID: "destra", Testo: "destra", X: 600, Y: 310, W: 104, H: 44},   // 10 px più in basso: di lato
		{ID: "sinistra", Testo: "sinistra", X: 0, Y: 280, W: 104, H: 44}, // 20 px più in alto: di lato
	}}
	for _, f := range d.Forme[1:] {
		d.Linee = append(d.Linee, Linea{"o", f.ID})
	}
	var buf bytes.Buffer
	if err := Write(&buf, []Sheet{{Name: "Mappa", Disegno: d}}); err != nil {
		t.Fatal(err)
	}
	var dis xDisegno
	decodifica(t, apri(t, buf.Bytes())["xl/drawings/drawing1.xml"], &dis)
	var got []string
	for _, a := range dis.Ancore {
		if c := a.Cxn; c != nil {
			got = append(got, c.Da.Idx+c.A.Idx+" "+c.Xfrm.FlipH+c.Xfrm.FlipV)
		}
	}
	// 0 sopra, 1 a sinistra, 2 sotto, 3 a destra; poi flipH e flipV.
	if want := []string{"20 ", "02 11", "31 ", "13 11"}; !slices.Equal(got, want) {
		t.Fatalf("linee %q, attese %q", got, want)
	}
}

func TestColonna(t *testing.T) {
	for j, want := range map[int]string{0: "A", 25: "Z", 26: "AA", 34: "AI", 701: "ZZ", 702: "AAA"} {
		if got := colonna(j); got != want {
			t.Errorf("colonna(%d) = %s, atteso %s", j, got, want)
		}
	}
}
