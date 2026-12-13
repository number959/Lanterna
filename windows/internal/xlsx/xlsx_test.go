package xlsx

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"io"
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
	Cols []struct {
		Width string `xml:"width,attr"`
	} `xml:"cols>col"`
	Rows []struct {
		R     string  `xml:"r,attr"`
		Cells []xCell `xml:"c"`
	} `xml:"sheetData>row"`
	AutoFilter *struct {
		Ref string `xml:"ref,attr"`
	} `xml:"autoFilter"`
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

func TestColonna(t *testing.T) {
	for j, want := range map[int]string{0: "A", 25: "Z", 26: "AA", 34: "AI", 701: "ZZ", 702: "AAA"} {
		if got := colonna(j); got != want {
			t.Errorf("colonna(%d) = %s, atteso %s", j, got, want)
		}
	}
}
