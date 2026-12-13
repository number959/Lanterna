// Package xlsx scrive file Excel (.xlsx) semplici con la sola libreria
// standard: fogli di testo con la prima riga in grassetto e bloccata, filtro
// automatico e larghezze delle colonne adatte al contenuto.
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

// Sheet è un foglio: Header va nella prima riga, Rows sotto.
type Sheet struct {
	Name   string
	Header []string
	Rows   [][]string
}

// Limiti di Excel e larghezze delle colonne (in caratteri).
const (
	maxCella = 32767 // caratteri in una cella
	maxNome  = 31    // caratteri nel nome di un foglio
	minLarg  = 8
	maxLarg  = 60
)

const (
	nsMain = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
	nsRel  = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
	nsPkg  = "http://schemas.openxmlformats.org/package/2006/relationships"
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
	for i, sh := range sheets {
		n := strconv.Itoa(i + 1)
		corpo, ultima := foglio(sh)
		fogli = append(fogli, parte{"xl/worksheets/sheet" + n + ".xml", corpo})
		ct.WriteString(`<Override PartName="/xl/worksheets/sheet` + n + `.xml" ContentType="` + tipo + `spreadsheetml.worksheet+xml"/>`)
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

// foglio dà l'XML del foglio e la sua ultima cella in riferimento assoluto
// ($AI$12), vuota se il foglio non ha colonne.
func foglio(sh Sheet) (string, string) {
	righe := append([][]string{sh.Header}, sh.Rows...)
	ncol := 0
	for _, r := range righe {
		ncol = max(ncol, len(r))
	}
	if ncol == 0 {
		return `<worksheet xmlns="` + nsMain + `"><sheetData/></worksheet>`, ""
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
	var b strings.Builder
	b.WriteString(`<worksheet xmlns="` + nsMain + `"><dimension ref="` + area + `"/>` +
		`<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>` +
		`<selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><cols>`)
	for j, l := range larg {
		c := strconv.Itoa(j + 1)
		b.WriteString(`<col min="` + c + `" max="` + c + `" width="` + strconv.Itoa(min(max(l+1, minLarg), maxLarg)) + `" customWidth="1"/>`)
	}
	b.WriteString(`</cols><sheetData>` + dati.String() + `</sheetData><autoFilter ref="` + area + `"/></worksheet>`)
	return b.String(), "$" + colonna(ncol-1) + "$" + strconv.Itoa(len(righe))
}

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
