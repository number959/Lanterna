package inventario

import (
	"archive/zip"
	"bytes"
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"lanterna/internal/asset"
	"lanterna/internal/xlsx"
)

// ErrExcelAperto: Windows non lascia sostituire un file aperto in Excel.
var ErrExcelAperto = errors.New("L'Excel è aperto: chiudilo e premi Aggiorna Excel")

// sostituisciExcel mette il file nuovo al posto dell'Excel; i test la
// sostituiscono per simulare un Excel aperto.
var sostituisciExcel = rinomina

const (
	senza       = "—" // cella senza dati
	formatoAlle = "02/01/2006 alle 15:04"
	notaExcel   = "Polaris riscrive questo file a ogni salvataggio. Se lo modifichi, prima di riscriverlo ne tiene una copia con «modificato a mano» nel nome."
	// Mappa: dispositivi di 104×44 pixel centrati sul nodo, tutto 60 pixel più
	// in basso perché la riga 1 resti libera.
	largNodo, altNodo, sotto = 104, 44, 60
)

var (
	colRiepilogo  = []string{"Voce", "Valore"}
	colPostazioni = []string{"Nome postazione", "Stanza", "Utente", "Profili sul PC", "Note", "Nome computer",
		"Dominio o gruppo di lavoro", "Descrizione PC", "Produttore", "Modello", "SKU", "Numero di serie", "UUID",
		"Scheda madre", "Seriale scheda madre", "BIOS", "Processore", "RAM (GB)", "Dischi", "Monitor",
		"Sistema operativo", "Attivazione", "Antivirus", "IP", "MAC", "DHCP o statico", "Gateway", "DNS",
		"Cavo o Wi-Fi", "Stampanti", "Unità di rete", "Cartelle condivise", "Programmi (numero)", "Accesso remoto",
		"Inventariato il", "Scheda video", "Salute dei dischi", "Spazio", "BitLocker", "TPM", "Secure Boot",
		"Windows 11", "Voto", "Frase", "Visto in rete", "Documento"}
	colProblemi    = []string{"Postazione", "Nome computer", "Gravità", "Area", "Problema", "Cosa fare"}
	colDispositivi = []string{"Nome", "Tipo", "IP", "MAC", "MAC casuale", "Produttore", "Nome DNS", "NetBIOS",
		"Servizi", "Postazione", "Stanza", "Riconosciuto da", "Rete", "Visto da", "Ultima volta visto"}
	colRete         = []string{"Da", "A", "Tipo", "Zona", "IP"}
	colSeriali      = []string{"Postazione", "Nome computer", "Componente", "Produttore", "Modello", "Numero di serie", "Dettagli"}
	colProgrammi    = []string{"Postazione", "Nome computer", "Programma", "Versione", "Editore", "Installato il", "Per", "Bit"}
	colStampanti    = []string{"Postazione", "Nome computer", "Stampante", "Driver", "Porta", "IP", "Predefinita", "Condivisa", "Nome di condivisione", "Posizione", "Commento"}
	colCondivisioni = []string{"Postazione", "Nome computer", "Tipo", "Nome o lettera", "Percorso", "Descrizione"}
)

// FileExcel dà il percorso dell'Excel della struttura: «Inventario
// <cartella>.xlsx» nella sua cartella; per la radice della prima consegna
// «Inventario <nome>.xlsx», con il nome reso valido come quello di una cartella.
func FileExcel(s Struttura) string {
	nome := s.ID
	if nome == Radice {
		nome = NomeCartella(s.Nome)
	}
	return filepath.Join(s.Cartella, "Inventario "+nome+".xlsx")
}

// letti sono i dati dell'Excel che si leggono sotto il blocco.
type letti struct {
	info    info
	pcs     []pc
	nomi    tuttiNomi
	file    map[string]file            // file dei PC, per id
	analisi map[string]json.RawMessage // analisi dei PC senza riassunto
	rete    IngressoRete
	errRete error // scansioni che non si leggono
}

// contenuto è tutto quello che va nell'Excel.
type contenuto struct {
	letti
	nome, versione string
	esito          *EsitoRete // nil se la rete non si è potuta calcolare
	errEsito       error
	documenti      map[string]bool // PC con il documento in Documenti\
}

// Excel rifà da capo l'Excel della struttura s dai suoi file e dà il percorso
// del file (spec 6.11-6.13). I file si leggono sotto il blocco, il motore e
// xlsx.Write lavorano fuori, le scritture tornano sotto il blocco. Senza
// motore, o se il motore non riesce, l'Excel si scrive lo stesso, senza i dati
// che vengono dal motore.
func Excel(s Struttura, m Motore, versione string) (string, error) {
	l, err := leggiPerExcel(s.Cartella)
	if err != nil {
		return "", err
	}
	c := contenuto{letti: l, nome: cmp.Or(l.info.Struttura, s.Nome), versione: versione}

	// PC della prima consegna con l'analisi ma senza riassunto: il motore lo
	// calcola, con la data del salvataggio nel documento.
	html := map[string][]byte{}
	for i, p := range c.pcs {
		scan := c.analisi[p.ID]
		if scan == nil {
			continue
		}
		generato := time.Now().Format(formatoAlle)
		if t := ora(p.Salvato); !t.IsZero() {
			generato = t.Format(formatoAlle)
		}
		if r, h, err := riassunto(m, scan, cmp.Or(p.Polaris, versione), generato); err == nil {
			c.pcs[i].Riassunto, html[p.ID] = r, h
		}
	}
	c.errEsito = l.errRete
	if c.errEsito == nil {
		c.esito, c.errEsito = esitoRete(m, l.rete)
	}
	c.documenti = documenti(s.Cartella, c.pcs, l.file, html)

	var buf bytes.Buffer
	if err := xlsx.Write(&buf, c.fogli()); err != nil {
		return "", err
	}
	return scriviExcel(s, buf.Bytes())
}

// leggiPerExcel legge informazioni, nomi, PC, analisi dei PC senza riassunto
// e scansioni della struttura.
func leggiPerExcel(dir string) (letti, error) {
	mu.Lock()
	defer mu.Unlock()
	if !attivo(dir) {
		return letti{}, ErrNonAttivo
	}
	inf, err := leggiInfo(dir)
	if err != nil {
		return letti{}, err
	}
	n, errNomi := leggiNomi(dir)
	files, err := elenca(dir, cartellaPC, idValido)
	if err != nil {
		return letti{}, err
	}
	pcs, err := leggiPCs(files)
	if err := cmp.Or(errNomi, err); err != nil {
		return letti{}, err
	}
	l := letti{info: inf, pcs: pcs, nomi: n, file: map[string]file{}, analisi: map[string]json.RawMessage{}}
	for _, f := range files {
		l.file[f.nome] = f
	}
	for _, p := range pcs {
		if p.Riassunto == nil && p.HaScan {
			l.analisi[p.ID] = analisiDi(l.file[p.ID])
		}
	}
	l.rete, l.errRete = ingressoRete(dir)
	return l, nil
}

// analisiDi legge l'analisi (scan) dal file del PC; nil se non si legge.
func analisiDi(f file) json.RawMessage {
	var x struct {
		Scan json.RawMessage `json:"scan"`
	}
	b, err := os.ReadFile(f.path)
	if err != nil || json.Unmarshal(bytes.TrimPrefix(b, bom), &x) != nil {
		return nil
	}
	return x.Scan
}

// documenti mette in cache i riassunti calcolati per i PC della prima
// consegna, ne scrive i documenti che mancano e dice quali PC hanno il
// documento.
func documenti(dir string, pcs []pc, files map[string]file, html map[string][]byte) map[string]bool {
	mu.Lock()
	defer mu.Unlock()
	out := map[string]bool{}
	for _, p := range pcs {
		doc := filepath.Join(dir, cartellaDocumenti, p.ID+".html")
		if h := html[p.ID]; h != nil {
			f := files[p.ID]
			if v, ok := cachePC[f.path]; ok && v.err == nil && v.dim == f.info.Size() && v.mod.Equal(f.info.ModTime()) {
				v.val.Riassunto = p.Riassunto
				cachePC[f.path] = v
			}
			// Solo se il file del PC è ancora quello letto: un PC sostituito
			// mentre il motore lavorava è già in Vecchi\PC (spec 6.14), uno
			// riscritto ha un'altra analisi. La costruzione dopo l'OK rifà i conti.
			if fi, err := os.Stat(f.path); err == nil && fi.Size() == f.info.Size() && fi.ModTime().Equal(f.info.ModTime()) {
				if _, err := os.Stat(doc); errors.Is(err, fs.ErrNotExist) {
					_ = scriviDocumento(dir, p.ID, h) // se non riesce, la colonna dice «—»
				}
			}
		}
		_, err := os.Stat(doc)
		out[p.ID] = err == nil
	}
	return out
}

// scriviExcel mette da parte i vecchi Excel della radice e quello modificato a
// mano, poi scrive il nuovo passando da un file temporaneo.
func scriviExcel(s Struttura, b []byte) (string, error) {
	mu.Lock()
	defer mu.Unlock()
	if s.ID == Radice {
		vecchiExcel(s.Cartella)
	}
	tmp, err := scriviTemp(s.Cartella, b)
	if err != nil {
		return "", nonScrivibile(err)
	}
	out := FileExcel(s)
	if fi, err := os.Stat(out); err == nil && !diPolaris(out) {
		base := strings.TrimSuffix(out, ".xlsx") + " (modificato a mano il " + fi.ModTime().Format("2006-01-02 15.04") + ")"
		if err := rinomina(out, libero(base, ".xlsx")); err != nil {
			os.Remove(tmp)
			return "", ErrExcelAperto
		}
	}
	if err := sostituisciExcel(tmp, out); err != nil {
		os.Remove(tmp)
		return "", ErrExcelAperto
	}
	return out, nil
}

// vecchiExcel sposta in Vecchi\ gli Excel della prima consegna, che stavano
// nella radice; uno che non si sposta (aperto in Excel) resta dov'è.
func vecchiExcel(dir string) {
	for _, nome := range []string{"Inventario", "Inventario (precedente)"} {
		da := filepath.Join(dir, nome+".xlsx")
		if _, err := os.Stat(da); err != nil {
			continue
		}
		v := filepath.Join(dir, "Vecchi")
		if os.MkdirAll(v, 0o755) == nil {
			_ = spostaVecchio(da, libero(filepath.Join(v, nome), ".xlsx"))
		}
	}
}

// diPolaris dice se il file è un Excel scritto da Polaris: Excel e LibreOffice,
// quando salvano, mettono il proprio nome in docProps/app.xml.
func diPolaris(path string) bool {
	z, err := zip.OpenReader(path)
	if err != nil {
		return false
	}
	defer z.Close()
	f, err := z.Open("docProps/app.xml")
	if err != nil {
		return false
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, 1<<20))
	return err == nil && bytes.Contains(b, []byte("<Application>STARNET Polaris</Application>"))
}

// libero dà base+est, o con « (2)», « (3)»... se c'è già un file con quel nome.
func libero(base, est string) string {
	p := base + est
	for i := 2; ; i++ {
		if _, err := os.Lstat(p); err != nil {
			return p
		}
		p = fmt.Sprintf("%s (%d)%s", base, i, est)
	}
}

// fogli prepara i fogli dell'Excel: una riga per PC (Postazioni), per
// problema, dispositivo, collegamento, componente, programma, stampante e
// condivisione.
func (c contenuto) fogli() []xlsx.Sheet {
	post := xlsx.Sheet{Name: "Postazioni", Header: colPostazioni}
	prob := xlsx.Sheet{Name: "Problemi", Header: colProblemi}
	ser := xlsx.Sheet{Name: "Seriali", Header: colSeriali}
	prog := xlsx.Sheet{Name: "Programmi", Header: colProgrammi}
	stam := xlsx.Sheet{Name: "Stampanti", Header: colStampanti}
	cond := xlsx.Sheet{Name: "Condivisioni", Header: colCondivisioni}
	critici, attenzione, conRiassunto := 0, 0, 0
	for _, p := range c.pcs {
		a, v := p.Asset, nomiDi(p, c.nomi)
		utente := v.Utente
		if utente == "" {
			utente = a.Utente
		}
		rete := a.Rete
		if rete == nil {
			rete = &asset.Rete{}
		}
		scheda := a.SchedaMadre
		if scheda == nil {
			scheda = &asset.Componente{}
		}
		var dischi, monitor, stampanti, unita, cartelle []string
		for _, d := range a.Dischi {
			dischi = append(dischi, conDettagli(pezzo(d), gb(d.GB), d.Tipo))
		}
		for _, m := range a.Monitor {
			monitor = append(monitor, conDettagli(pezzo(m), anno(m.Anno)))
		}
		for _, s := range a.Stampanti {
			stampanti = append(stampanti, s.Nome)
		}
		for _, u := range a.UnitaRete {
			unita = append(unita, u.Lettera+" "+u.Percorso)
		}
		for _, x := range a.Condivisioni {
			cartelle = append(cartelle, conDettagli(x.Nome, x.Percorso))
		}
		riga := func(r ...string) []string { return append([]string{v.Nome, a.NomeComputer}, r...) }
		analisi := []string{senza, senza, senza, senza, senza, senza, senza, senza, senza}
		if r := p.Riassunto; r != nil {
			conRiassunto++
			analisi = []string{r.SchedaVideo, r.SaluteDischi, r.Spazio, r.BitLocker, r.TPM, r.SecureBoot, r.Windows11, r.Voto, r.Frase}
			for _, x := range r.Problemi {
				switch x.Gravita {
				case "Critico":
					critici++
				case "Attenzione":
					attenzione++
				}
				prob.Rows = append(prob.Rows, riga(x.Gravita, x.Area, x.Problema, x.CosaFare))
			}
		}
		doc := senza
		if c.documenti[p.ID] {
			doc = cartellaDocumenti + `\` + p.ID + ".html"
		}
		post.Rows = append(post.Rows, append(append([]string{v.Nome, v.Stanza, utente, strings.Join(a.Profili, ", "), v.Note,
			a.NomeComputer, dominio(a), a.Descrizione, a.Produttore, a.Modello, a.SKU, a.Seriale, a.UUID,
			pezzo(*scheda), scheda.Seriale, a.BIOS, a.Processore, numero(a.RAMGB), strings.Join(dischi, "; "),
			strings.Join(monitor, "; "), a.Sistema, a.Attivazione, strings.Join(a.Antivirus, ", "),
			strings.Join(rete.IP, ", "), rete.MAC, dhcp(rete.DHCP), strings.Join(rete.Gateway, ", "),
			strings.Join(rete.DNS, ", "), rete.Collegamento, strings.Join(stampanti, "; "), strings.Join(unita, "; "),
			strings.Join(cartelle, "; "), numero(len(a.Programmi)), strings.Join(a.AccessoRemoto, ", "), quando(p.Salvato)},
			analisi...), c.visto(p.ID), doc))

		componente := func(tipo string, x asset.Componente, dettagli ...string) {
			ser.Rows = append(ser.Rows, riga(tipo, x.Produttore, x.Modello, x.Seriale, unisci(", ", dettagli...)))
		}
		componente("PC", asset.Componente{Produttore: a.Produttore, Modello: a.Modello, Seriale: a.Seriale}, prefisso("SKU ", a.SKU))
		if a.SchedaMadre != nil {
			componente("Scheda madre", *a.SchedaMadre)
		}
		for _, m := range a.RAM {
			componente("RAM", m, m.Posizione, gb(m.GB))
		}
		for _, d := range a.Dischi {
			componente("Disco", d, gb(d.GB), d.Tipo)
		}
		for _, m := range a.Monitor {
			componente("Monitor", m, anno(m.Anno))
		}
		for _, x := range a.Programmi {
			prog.Rows = append(prog.Rows, riga(x.Nome, x.Versione, x.Editore, data(x.Installato), x.Per, numero(x.Bit)))
		}
		for _, s := range a.Stampanti {
			stam.Rows = append(stam.Rows, riga(s.Nome, s.Driver, s.Porta, s.IP, siNo(s.Predefinita), siNo(s.Condivisa),
				s.Condivisione, s.Posizione, s.Commento))
		}
		for _, x := range a.Condivisioni {
			cond.Rows = append(cond.Rows, riga("Cartella condivisa", x.Nome, x.Percorso, x.Descrizione))
		}
		for _, u := range a.UnitaRete {
			cond.Rows = append(cond.Rows, riga("Unità di rete", u.Lettera, u.Percorso, ""))
		}
	}

	problemi := senza
	if conRiassunto > 0 {
		problemi = conta(critici, "critico", "critici") + ", " + strconv.Itoa(attenzione) + " di attenzione"
	}
	disp := xlsx.Sheet{Name: "Dispositivi", Header: colDispositivi}
	rete := xlsx.Sheet{Name: "Rete", Header: colRete}
	inRete, dispositivi := senza, senza
	if e := c.esito; e != nil {
		for _, d := range e.Dispositivi {
			disp.Rows = append(disp.Rows, []string{d.Nome, d.Tipo, d.IP, d.MAC, siNo(d.MACCasuale), d.Produttore, d.DNS,
				d.NetBIOS, d.Servizi, d.Postazione, d.Stanza, d.RiconosciutoDa, d.Rete, d.VistoDa, quando(d.UltimaVolta)})
		}
		for _, x := range e.Collegamenti {
			rete.Rows = append(rete.Rows, []string{x.Da, x.A, x.Tipo, x.Zona, x.IP})
		}
		n := map[string]int{}
		for _, p := range c.pcs {
			n[cmp.Or(e.Postazioni[p.ID].Stato, "non controllato")]++
		}
		inRete = conta(n["visto"], "visto", "visti") + ", " + conta(n["non visto"], "non visto", "non visti") + ", " +
			conta(n["non controllato"], "non controllato", "non controllati")
		dispositivi = strconv.Itoa(len(e.Dispositivi))
	}
	scansioni := "nessuna"
	if sc := c.rete.Scansioni; c.errRete != nil {
		scansioni = senza
	} else if len(sc) > 0 {
		u := sc[len(sc)-1]
		scansioni = fmt.Sprintf("%d; l'ultima il %s", len(sc), alle(u.Salvato)) + prefisso(" da ", u.NomeComputer)
	}
	riep := xlsx.Sheet{Name: "Riepilogo", Header: colRiepilogo, Rows: [][]string{
		{"Struttura", c.nome},
		{"Aggiornato il", alle(cmp.Or(c.info.Aggiornato, c.info.Creato))},
		{"Versione di Polaris", c.versione},
		{"PC salvati", strconv.Itoa(len(c.pcs))},
		{"PC in rete", inRete},
		{"Dispositivi in rete", dispositivi},
		{"Scansioni della rete", scansioni},
		{"Problemi", problemi},
		{"Nota", notaExcel},
	}}
	return []xlsx.Sheet{riep, post, prob, disp, rete, c.mappa(), ser, prog, stam, cond}
}

// mappa è il foglio con il disegno della rete: una forma per zona e per
// dispositivo, una linea agganciata per collegamento (spec 6.12).
func (c contenuto) mappa() xlsx.Sheet {
	sh := xlsx.Sheet{Name: "Mappa della rete", Disegno: &xlsx.Disegno{}}
	switch {
	case c.errRete == nil && len(c.rete.Scansioni) == 0:
		sh.Header = []string{"Nessuna scansione della rete salvata: premi Scansiona la rete nella pagina Inventario tecnico di Polaris."}
	case c.errEsito != nil:
		sh.Header = []string{"Mappa non disponibile: " + c.errEsito.Error()}
	default:
		sh.Header = []string{"Mappa della rete di «" + c.nome + "». In Excel le forme si spostano e le linee restano agganciate."}
		m, d := c.esito.Mappa, sh.Disegno
		for _, z := range m.Zone {
			d.Forme = append(d.Forme, xlsx.Forma{ID: z.ID, Testo: z.Nome, X: z.X, Y: z.Y + sotto, W: z.W, H: z.H, Zona: true})
		}
		for _, n := range m.Nodi {
			d.Forme = append(d.Forme, xlsx.Forma{ID: n.ID, Testo: unisci("\n", n.Nome, n.IP),
				X: n.X - largNodo/2, Y: n.Y - altNodo/2 + sotto, W: largNodo, H: altNodo})
		}
		for _, l := range m.Linee {
			d.Linee = append(d.Linee, xlsx.Linea{Da: l.Da, A: l.A})
		}
	}
	return sh
}

// visto dice se il PC si è visto nelle scansioni: «sì, 192.168.1.23 (MAC)»,
// «no», o «—» se non si sa.
func (c contenuto) visto(id string) string {
	if c.esito == nil {
		return senza
	}
	switch v := c.esito.Postazioni[id]; v.Stato {
	case "visto":
		s := unisci(", ", "sì", v.IP)
		if v.Come != "" {
			s += " (" + v.Come + ")"
		}
		return s
	case "non visto":
		return "no"
	}
	return senza
}

// conta: «1 critico», «3 critici».
func conta(n int, uno, tanti string) string {
	if n == 1 {
		return "1 " + uno
	}
	return strconv.Itoa(n) + " " + tanti
}

// pezzo: produttore e modello, senza ripetere il produttore già nel modello.
func pezzo(c asset.Componente) string {
	if c.Produttore == "" || strings.HasPrefix(strings.ToLower(c.Modello), strings.ToLower(c.Produttore)) {
		return c.Modello
	}
	return strings.TrimSpace(c.Produttore + " " + c.Modello)
}

// conDettagli: «Samsung SSD 980 (1000 GB, NVMe)».
func conDettagli(s string, dettagli ...string) string {
	if d := unisci(", ", dettagli...); d != "" {
		return strings.TrimSpace(s + " (" + d + ")")
	}
	return s
}

// unisci unisce i testi non vuoti.
func unisci(sep string, s ...string) string {
	var out []string
	for _, x := range s {
		if x != "" {
			out = append(out, x)
		}
	}
	return strings.Join(out, sep)
}

func dominio(a *asset.Asset) string {
	switch {
	case a.Dominio == "":
		return ""
	case a.InDominio:
		return a.Dominio + " (dominio)"
	}
	return a.Dominio + " (gruppo di lavoro)"
}

func dhcp(b *bool) string {
	switch {
	case b == nil:
		return ""
	case *b:
		return "DHCP"
	}
	return "Statico"
}

func siNo(b bool) string {
	if b {
		return "sì"
	}
	return "no"
}

// numero: vuoto per 0, che qui vuol dire «non letto».
func numero(n int) string {
	if n == 0 {
		return ""
	}
	return strconv.Itoa(n)
}

func gb(n int) string {
	if n == 0 {
		return ""
	}
	return strconv.Itoa(n) + " GB"
}

func anno(n int) string { return prefisso("anno ", numero(n)) }

// prefisso mette p davanti a s, se s non è vuoto.
func prefisso(p, s string) string {
	if s == "" {
		return ""
	}
	return p + s
}

// data: da AAAAMMGG, come lo scrive Windows, a GG/MM/AAAA.
func data(s string) string {
	if t, err := time.Parse("20060102", s); err == nil {
		return t.Format("02/01/2006")
	}
	return s
}

// quando: l'ora del salvataggio, con il fuso di quel momento.
func quando(s string) string {
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		return t.Format("02/01/2006 15:04")
	}
	return s
}

// alle: un'ora RFC 3339 come «17/12/2026 alle 10:15», con il suo fuso.
func alle(s string) string {
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		return t.Format(formatoAlle)
	}
	return s
}
