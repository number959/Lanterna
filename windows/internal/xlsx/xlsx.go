// Package xlsx scrive file Excel (.xlsx) semplici con la sola libreria
// standard: fogli di testo con la prima riga in grassetto e bloccata, filtro
// automatico e larghezze delle colonne adatte al contenuto, oppure fogli con
// un disegno di forme spostabili e linee agganciate.
//
// Le celle sono sempre testo inline (t="inlineStr"), mai formule: un valore
// che comincia con «=» resta testo anche in Excel.
package xlsx

import (
	"archive/zip"
	"encoding/xml"
	"errors"
	"io"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Sheet è un foglio: Header va nella prima riga, Rows sotto. Con Disegno il
// foglio è una tela di celle tutte uguali, senza riga bloccata né filtro, e le
// forme stanno sopra le righe di testo.
type Sheet struct {
	Name    string
	Header  []string
	Rows    [][]string
	Disegno *Disegno
}

// Disegno sono le forme di un foglio: rettangoli arrotondati con testo e
// linee diritte agganciate. Misure in pixel.
type Disegno struct {
	Forme []Forma
	Linee []Linea
}

// Forma è un rettangolo arrotondato con il suo testo.
type Forma struct {
	ID         string // unico nel disegno; lo usano le linee
	Testo      string // "\n" va a capo
	X, Y, W, H int    // angolo in alto a sinistra e misure
	Zona       bool   // zona: riempimento chiaro e testo in alto; altrimenti dispositivo
}

// Linea collega due forme con un connettore agganciato, scritto come lo scrive
// Excel perché segua le forme. LibreOffice 24.2 lo apre come linea libera.
type Linea struct{ Da, A string } // ID di due forme

// Limiti di Excel e larghezze delle colonne (in caratteri).
const (
	maxCella = 32767 // caratteri in una cella
	maxNome  = 31    // caratteri nel nome di un foglio
	minLarg  = 8
	maxLarg  = 60
)

// Tela dei fogli con disegno: colonne di 64 pixel e righe di 20 (15 punti).
// Un pixel vale 9525 EMU, l'unità dei disegni.
const (
	emu    = 9525
	colEMU = 64 * emu
	rigEMU = 20 * emu
)

const (
	nsMain = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
	nsRel  = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
	nsPkg  = "http://schemas.openxmlformats.org/package/2006/relationships"
	nsXdr  = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"
	nsA    = "http://schemas.openxmlformats.org/drawingml/2006/main"
	tipo   = "application/vnd.openxmlformats-officedocument."
)

// parte è un file dentro lo zip.
type parte struct{ nome, xml string }

// Write scrive in w la cartella di lavoro con i fogli indicati (almeno uno).
func Write(w io.Writer, sheets []Sheet) error {
	if len(sheets) == 0 {
		return errors.New("serve almeno un foglio")
	}
	nomi := nomiFogli(sheets)
	var ct, book, rels, filtri strings.Builder
	ct.WriteString(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
		`<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
		`<Default Extension="xml" ContentType="application/xml"/>` +
		`<Override PartName="/xl/workbook.xml" ContentType="` + tipo + `spreadsheetml.sheet.main+xml"/>` +
		`<Override PartName="/xl/styles.xml" ContentType="` + tipo + `spreadsheetml.styles+xml"/>` +
		`<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
		`<Override PartName="/docProps/app.xml" ContentType="` + tipo + `extended-properties+xml"/>`)
	book.WriteString(`<workbook xmlns="` + nsMain + `" xmlns:r="` + nsRel + `"><bookViews><workbookView/></bookViews><sheets>`)
	rels.WriteString(`<Relationships xmlns="` + nsPkg + `">`)
	var fogli []parte
	disegni := 0
	for i, sh := range sheets {
		n := strconv.Itoa(i + 1)
		corpo, ultima := foglio(sh)
		fogli = append(fogli, parte{"xl/worksheets/sheet" + n + ".xml", corpo})
		ct.WriteString(`<Override PartName="/xl/worksheets/sheet` + n + `.xml" ContentType="` + tipo + `spreadsheetml.worksheet+xml"/>`)
		if sh.Disegno != nil && len(sh.Disegno.Forme) > 0 {
			disegni++
			d := "drawing" + strconv.Itoa(disegni) + ".xml"
			ct.WriteString(`<Override PartName="/xl/drawings/` + d + `" ContentType="` + tipo + `drawing+xml"/>`)
			fogli = append(fogli,
				parte{"xl/worksheets/_rels/sheet" + n + ".xml.rels", `<Relationships xmlns="` + nsPkg + `">` +
					`<Relationship Id="rId1" Type="` + nsRel + `/drawing" Target="../drawings/` + d + `"/></Relationships>`},
				parte{"xl/drawings/" + d, disegno(sh.Disegno)})
		}
		book.WriteString(`<sheet name="` + esc(nomi[i]) + `" sheetId="` + n + `" r:id="rId` + n + `"/>`)
		rels.WriteString(`<Relationship Id="rId` + n + `" Type="` + nsRel + `/worksheet" Target="worksheets/sheet` + n + `.xml"/>`)
		if ultima != "" {
			// Excel scrive così l'area del filtro automatico di ogni foglio.
			ref := "'" + strings.ReplaceAll(nomi[i], "'", "''") + "'!$A$1:" + ultima
			filtri.WriteString(`<definedName name="_xlnm._FilterDatabase" localSheetId="` + strconv.Itoa(i) + `" hidden="1">` + esc(ref) + `</definedName>`)
		}
	}
	ct.WriteString(`</Types>`)
	book.WriteString(`</sheets>`)
	if filtri.Len() > 0 {
		book.WriteString(`<definedNames>` + filtri.String() + `</definedNames>`)
	}
	book.WriteString(`</workbook>`)
	rels.WriteString(`<Relationship Id="rId` + strconv.Itoa(len(sheets)+1) + `" Type="` + nsRel + `/styles" Target="styles.xml"/></Relationships>`)

	parti := append([]parte{
		{"[Content_Types].xml", ct.String()},
		{"_rels/.rels", `<Relationships xmlns="` + nsPkg + `">` +
			`<Relationship Id="rId1" Type="` + nsRel + `/officeDocument" Target="xl/workbook.xml"/>` +
			`<Relationship Id="rId2" Type="` + nsPkg + `/metadata/core-properties" Target="docProps/core.xml"/>` +
			`<Relationship Id="rId3" Type="` + nsRel + `/extended-properties" Target="docProps/app.xml"/></Relationships>`},
		{"docProps/app.xml", `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>STARNET Polaris</Application></Properties>`},
		{"docProps/core.xml", `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>STARNET Polaris</dc:creator></cp:coreProperties>`},
		{"xl/workbook.xml", book.String()},
		{"xl/_rels/workbook.xml.rels", rels.String()},
		{"xl/styles.xml", stili},
	}, fogli...)

	z := zip.NewWriter(w)
	for _, p := range parti {
		f, err := z.Create(p.nome)
		if err != nil {
			return err
		}
		if _, err := io.WriteString(f, xml.Header+p.xml); err != nil {
			return err
		}
	}
	return z.Close()
}

// stili: il carattere 0 è quello normale, l'1 il grassetto dell'intestazione
// (cellXfs 1). Le prime due fill sono quelle che Excel richiede.
const stili = `<styleSheet xmlns="` + nsMain + `">` +
	`<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
	`<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
	`<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
	`<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
	`<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
	`<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>` +
	`<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

// foglio dà l'XML del foglio e l'ultima cella del suo filtro automatico in
// riferimento assoluto ($AI$12), vuota se il foglio non ha filtro.
func foglio(sh Sheet) (string, string) {
	righe := append([][]string{sh.Header}, sh.Rows...)
	ncol := 0
	for _, r := range righe {
		ncol = max(ncol, len(r))
	}
	larg := make([]int, ncol)
	var dati strings.Builder
	for i, r := range righe {
		n := strconv.Itoa(i + 1)
		dati.WriteString(`<row r="` + n + `">`)
		for j, v := range r {
			v = pulisci(v)
			if v == "" {
				continue
			}
			stile, l := "", utf8.RuneCountInString(v)
			if i == 0 {
				stile, l = ` s="1"`, l+3 // più la freccia del filtro
			}
			larg[j] = max(larg[j], l)
			dati.WriteString(`<c r="` + colonna(j) + n + `" t="inlineStr"` + stile + `><is><t xml:space="preserve">` + esc(v) + `</t></is></c>`)
		}
		dati.WriteString(`</row>`)
	}
	area := "A1:" + colonna(ncol-1) + strconv.Itoa(len(righe))
	celle := `<sheetData/>`
	var b strings.Builder
	b.WriteString(`<worksheet xmlns="` + nsMain + `" xmlns:r="` + nsRel + `">`)
	if ncol > 0 {
		celle = `<sheetData>` + dati.String() + `</sheetData>`
		b.WriteString(`<dimension ref="` + area + `"/>`)
	}
	if sh.Disegno != nil {
		// Celle tutte uguali (colEMU × rigEMU): le forme stanno dove dicono X e Y.
		// Limite noto: 8.7109375 caratteri sono circa 64 pixel in LibreOffice, ma
		// in Excel con Calibri 11 fanno 61 pixel (ECMA-376, 18.3.1.13) e la mappa
		// viene più stretta del 5%; 64 pixel in Excel sarebbero 9.140625.
		b.WriteString(`<sheetFormatPr defaultRowHeight="15" customHeight="1"/>` +
			`<cols><col min="1" max="16384" width="8.7109375" customWidth="1"/></cols>` + celle)
		if len(sh.Disegno.Forme) > 0 {
			b.WriteString(`<drawing r:id="rId1"/>`)
		}
		return b.String() + `</worksheet>`, ""
	}
	if ncol == 0 {
		return b.String() + celle + `</worksheet>`, ""
	}
	b.WriteString(`<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>` +
		`<selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><cols>`)
	for j, l := range larg {
		c := strconv.Itoa(j + 1)
		b.WriteString(`<col min="` + c + `" max="` + c + `" width="` + strconv.Itoa(min(max(l+1, minLarg), maxLarg)) + `" customWidth="1"/>`)
	}
	b.WriteString(`</cols>` + celle + `<autoFilter ref="` + area + `"/></worksheet>`)
	return b.String(), "$" + colonna(ncol-1) + "$" + strconv.Itoa(len(righe))
}

// numerata è una forma con il suo id nel disegno.
type numerata struct {
	Forma
	id int
}

// disegno dà l'XML delle forme e delle linee di d. Gli id (cNvPr) sono tutti
// diversi, da 2 in su: prima le forme, poi le linee.
func disegno(d *Disegno) string {
	var b strings.Builder
	b.WriteString(`<xdr:wsDr xmlns:xdr="` + nsXdr + `" xmlns:a="` + nsA + `">`)
	forme := map[string]numerata{}
	id := 2
	for _, f := range d.Forme {
		// Misure negative darebbero ancore e dimensioni fuori dallo schema.
		f.X, f.Y, f.W, f.H = max(f.X, 0), max(f.Y, 0), max(f.W, 0), max(f.H, 0)
		forma(&b, id, f)
		forme[f.ID] = numerata{f, id}
		id++
	}
	for _, l := range d.Linee {
		da, ok1 := forme[l.Da]
		a, ok2 := forme[l.A]
		if !ok1 || !ok2 || l.Da == l.A {
			continue // linea verso una forma che non c'è, o su sé stessa
		}
		linea(&b, id, da, a)
		id++
	}
	return b.String() + `</xdr:wsDr>`
}

// forma scrive un rettangolo arrotondato con il suo testo, un paragrafo per
// riga.
func forma(b *strings.Builder, id int, f Forma) {
	sfondo, bordo, carattere, verticale := "FFFFFF", "1F3A5F", `sz="900"`, "ctr"
	if f.Zona {
		sfondo, bordo, carattere, verticale = "EEF3F8", "8FA3B8", `sz="1000" b="1"`, "t"
	}
	righe := strings.Split(strings.ReplaceAll(pulisci(f.Testo), "\r", ""), "\n")
	x, y, w, h := pixel(f.X), pixel(f.Y), pixel(f.W), pixel(f.H)
	ancora(b, x, y, w, h)
	b.WriteString(`<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="` + strconv.Itoa(id) + `" name="` + esc(strings.Join(righe, " ")) + `"/><xdr:cNvSpPr/></xdr:nvSpPr>` +
		`<xdr:spPr>` + xfrm("", x, y, w, h) + `<a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom>` +
		`<a:solidFill><a:srgbClr val="` + sfondo + `"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="` + bordo + `"/></a:solidFill></a:ln></xdr:spPr>` +
		`<xdr:txBody><a:bodyPr wrap="square" lIns="45720" rIns="45720" anchor="` + verticale + `"/><a:lstStyle/>`)
	for _, r := range righe {
		b.WriteString(`<a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="it-IT" ` + carattere + `><a:solidFill><a:srgbClr val="1A2433"/></a:solidFill></a:rPr><a:t>` + esc(r) + `</a:t></a:r></a:p>`)
	}
	b.WriteString(`</xdr:txBody></xdr:sp>` + fineAncora)
}

// linea scrive un connettore diritto da da ad a, agganciato ai due punti
// scelti da aggancio, perché Excel ridisegni la linea se si sposta una forma.
func linea(b *strings.Builder, id int, da, a numerata) {
	pda, pa := aggancio(da.Forma, a.Forma)
	x1, y1 := punto(da.Forma, pda)
	x2, y2 := punto(a.Forma, pa)
	flip := ""
	if x2 < x1 {
		flip += ` flipH="1"`
	}
	if y2 < y1 {
		flip += ` flipV="1"`
	}
	x, y := min(x1, x2), min(y1, y2)
	w, h := max(x1, x2)-x, max(y1, y2)-y
	n := strconv.Itoa(id)
	ancora(b, x, y, w, h)
	b.WriteString(`<xdr:cxnSp macro=""><xdr:nvCxnSpPr><xdr:cNvPr id="` + n + `" name="Collegamento ` + n + `"/><xdr:cNvCxnSpPr>` +
		`<a:stCxn id="` + strconv.Itoa(da.id) + `" idx="` + strconv.Itoa(pda) + `"/><a:endCxn id="` + strconv.Itoa(a.id) + `" idx="` + strconv.Itoa(pa) + `"/>` +
		`</xdr:cNvCxnSpPr></xdr:nvCxnSpPr><xdr:spPr>` + xfrm(flip, x, y, w, h) + `<a:prstGeom prst="straightConnector1"><a:avLst/></a:prstGeom>` +
		`<a:ln w="19050"><a:solidFill><a:srgbClr val="1F3A5F"/></a:solidFill></a:ln></xdr:spPr></xdr:cxnSp>` + fineAncora)
}

// aggancio sceglie i punti di aggancio di una linea da da ad a (0 sopra, 1 a
// sinistra, 2 sotto, 3 a destra, come in roundRect): da sotto a sopra se il
// centro di a sta più in basso di quello di da di oltre metà altezza di da, il
// contrario se sta più in alto, altrimenti di lato.
func aggancio(da, a Forma) (int, int) {
	dy := (2*a.Y + a.H) - (2*da.Y + da.H) // il doppio della distanza tra i centri
	switch {
	case dy > da.H:
		return 2, 0
	case dy < -da.H:
		return 0, 2
	case 2*a.X+a.W >= 2*da.X+da.W:
		return 3, 1
	}
	return 1, 3
}

// punto dà in EMU il punto di aggancio i del rettangolo di f.
func punto(f Forma, i int) (int64, int64) {
	x, y, w, h := pixel(f.X), pixel(f.Y), pixel(f.W), pixel(f.H)
	switch i {
	case 0:
		return x + w/2, y
	case 1:
		return x, y + h/2
	case 2:
		return x + w/2, y + h
	}
	return x + w, y + h/2
}

// pixel dà v pixel in EMU (int64: in un int a 32 bit non sempre ci stanno).
func pixel(v int) int64 { return int64(v) * emu }

// ancora apre l'ancora di un oggetto nel rettangolo x, y, w, h (in EMU), che
// si chiude con fineAncora. Gli angoli sono celle della tela più uno scarto;
// con editAs="absolute" l'oggetto non segue le celle se cambiano misura.
func ancora(b *strings.Builder, x, y, w, h int64) {
	b.WriteString(`<xdr:twoCellAnchor editAs="absolute"><xdr:from>` + inCella(x, y) + `</xdr:from><xdr:to>` + inCella(x+w, y+h) + `</xdr:to>`)
}

const fineAncora = `<xdr:clientData/></xdr:twoCellAnchor>`

// inCella dà il punto x, y (in EMU) come cella della tela più scarto.
func inCella(x, y int64) string {
	return `<xdr:col>` + n64(x/colEMU) + `</xdr:col><xdr:colOff>` + n64(x%colEMU) + `</xdr:colOff>` +
		`<xdr:row>` + n64(y/rigEMU) + `</xdr:row><xdr:rowOff>` + n64(y%rigEMU) + `</xdr:rowOff>`
}

// xfrm dà posizione e misure (in EMU) di una forma o di una linea.
func xfrm(flip string, x, y, w, h int64) string {
	return `<a:xfrm` + flip + `><a:off x="` + n64(x) + `" y="` + n64(y) + `"/><a:ext cx="` + n64(w) + `" cy="` + n64(h) + `"/></a:xfrm>`
}

func n64(v int64) string { return strconv.FormatInt(v, 10) }

// colonna dà il nome della colonna j (da 0): A, B... Z, AA, AB...
func colonna(j int) string {
	s := ""
	for j++; j > 0; j = (j - 1) / 26 {
		s = string(rune('A'+(j-1)%26)) + s
	}
	return s
}

// pulisci toglie i caratteri che XML 1.0 non ammette (e i byte non UTF-8) e
// taglia il testo al limite di una cella, contato come Excel in unità UTF-16.
func pulisci(s string) string {
	var b strings.Builder
	n := 0
	for i := 0; i < len(s); {
		r, size := utf8.DecodeRuneInString(s[i:])
		i += size
		if (r == utf8.RuneError && size == 1) || !(r == '\t' || r == '\n' || r == '\r' ||
			r >= 0x20 && r <= 0xD7FF || r >= 0xE000 && r <= 0xFFFD || r >= 0x10000) {
			continue
		}
		if n++; r > 0xFFFF {
			n++
		}
		if n > maxCella {
			break
		}
		b.WriteRune(r)
	}
	return b.String()
}

// nomiFogli rende i nomi validi per Excel: senza []:*?/\ e caratteri di
// controllo, senza apostrofi in testa o in coda, al massimo 31 caratteri e
// diversi tra loro anche senza contare le maiuscole.
func nomiFogli(sheets []Sheet) []string {
	out := make([]string, len(sheets))
	usati := map[string]bool{}
	for i, sh := range sheets {
		base := strings.Trim(strings.Map(func(r rune) rune {
			if strings.ContainsRune(`[]:*?/\`, r) || unicode.IsControl(r) {
				return -1
			}
			return r
		}, pulisci(sh.Name)), "' ")
		if base == "" {
			base = "Foglio" + strconv.Itoa(i+1)
		}
		nome := taglia(base, maxNome)
		for k := 2; usati[strings.ToLower(nome)]; k++ {
			suf := " (" + strconv.Itoa(k) + ")"
			nome = taglia(base, maxNome-len(suf)) + suf
		}
		usati[strings.ToLower(nome)] = true
		out[i] = nome
	}
	return out
}

// taglia lascia al massimo n caratteri, senza spazi o apostrofi in coda.
func taglia(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return strings.TrimRight(string(r[:n]), "' ")
	}
	return s
}

func esc(s string) string {
	var b strings.Builder
	_ = xml.EscapeText(&b, []byte(s)) // strings.Builder non restituisce errori
	return b.String()
}
