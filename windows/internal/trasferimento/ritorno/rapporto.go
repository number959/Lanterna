package ritorno

import (
	"bytes"
	"cmp"
	"fmt"
	"html"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

const rifai = "Rifai il ritorno: i file già rimessi si saltano."

// cause sono i problemi del ritorno, dal più serio, con i passi per risolverli. I testi di copia.Cause non vanno bene:
// lì la penna si scrive e il PC si legge.
var cause = []copia.Causa{
	{ID: "rovinato", Titolo: "File rovinati sulla penna",
		Perche: "Il contenuto di questi file non è più quello copiato dal PC vecchio. Sono in «Dati dal PC vecchio», nella " +
			"cartella «Rovinati sulla penna», e non fra i file dell'utente.",
		Passi: []string{
			"Prova ad aprirli da lì: un file rovinato in parte spesso si apre ancora.",
			"Se il PC vecchio c'è ancora, ricopiali da lì con un'altra unità.",
			"Non fidarti più di questa penna: provala con H2testw e, se dà errori, sostituiscila.",
		}},
	{ID: "mancante", Titolo: "File che mancano nella copia",
		Perche: "Questi file erano stati copiati dal PC vecchio, ma sull'unità non ci sono più: sono stati cancellati o spostati, " +
			"oppure l'unità li ha persi.",
		Passi: []string{
			"Se il PC vecchio c'è ancora, ricopiali da lì.",
			"Se nessuno li ha cancellati, non fidarti più di questa penna: provala con H2testw e, se dà errori, sostituiscila.",
		}},
	{ID: "dispositivo", Titolo: "Unità scollegata durante il ritorno",
		Perche: "L'unità con la copia, o il server dove andavano questi file, non risponde più: si è staccata o si è spenta.",
		Passi:  []string{"Ricollegala; se è un'unità USB, meglio a una porta sul retro del PC e senza hub.", rifai}},
	{ID: "scrittura", Titolo: "Errori di scrittura su questo PC",
		Perche: "Il disco di questo PC ha dato errori mentre scrivevo o rileggevo questi file.",
		Passi: []string{
			"Controlla subito la salute del disco con STARNET Polaris o con CrystalDiskInfo: se lo stato è «Attenzione» o " +
				"«A rischio» il disco va sostituito prima di rimettere i dati.",
			rifai,
		}},
	{ID: "spazio", Titolo: "Spazio finito su questo PC",
		Perche: "Per questi file sul disco non c'è posto: ne lascio sempre libero almeno 1 GB. Quelli che ci stavano li ho rimessi.",
		Passi:  []string{"Libera spazio: Impostazioni → Sistema → Archiviazione.", rifai}},
	{ID: "accesso", Titolo: "Accesso negato da Windows",
		Perche: "Windows non lascia scrivere questi file nella loro cartella.",
		Passi: []string{
			"Guarda i permessi della cartella: tasto destro → Proprietà → Sicurezza. L'utente di questo PC deve poterci scrivere.",
			rifai,
		}},
	{ID: "virus", Titolo: "File bloccati dall'antivirus",
		Perche: "L'antivirus ha fermato questi file perché li considera infetti o indesiderati.",
		Passi: []string{
			"Guarda che cosa ha trovato: Sicurezza di Windows → Protezione da virus e minacce → Cronologia protezione.",
			"Non forzare. Solo se sei certo che sia un falso allarme, consenti il file da quella schermata e rifai il ritorno.",
		}},
	{ID: "lettura", Titolo: "File che non si leggono dalla penna",
		Perche: "Windows non riesce a leggere questi file dall'unità con la copia.",
		Passi: []string{
			"Collega l'unità a un'altra porta USB, senza hub, e rifai il ritorno: i file già rimessi si saltano.",
			"Se non si leggono ancora e il PC vecchio c'è ancora, ricopiali da lì con un'altra unità.",
		}},
	{ID: "altro", Titolo: "Altri errori",
		Perche: "Il motivo è accanto a ogni file.",
		Passi: []string{
			rifai,
			"Se l'errore resta, copia a mano uno di questi file con Esplora file: il messaggio che compare indica la causa esatta.",
		}},
}

// protette spiega gli accessi negati quando è acceso «Accesso alle cartelle controllato» (§7.2, punto 13, del progetto).
var protette = copia.Causa{ID: "accesso", Titolo: "Cartelle protette da Windows",
	Perche: "Su questo PC è acceso «Accesso alle cartelle controllato» di Sicurezza di Windows. In Documenti, Immagini e " +
		"nelle altre cartelle protette blocca i programmi che non conosce, e probabilmente ha bloccato anche Polaris.",
	Passi: []string{
		"Apri Sicurezza di Windows → Protezione da virus e minacce → Gestisci protezione ransomware → Consenti app tramite " +
			"accesso alle cartelle controllato. Serve un amministratore.",
		"Scegli Aggiungi un'app consentita → App bloccate di recente, e poi Polaris.",
		"Chiudi e riapri Polaris: finché resta aperto Windows continua a bloccarlo. " + rifai,
	}}

// gruppoDi dice sotto quale voce di cause va un Fatto, "" se non è un problema.
func gruppoDi(f *Fatto) string {
	switch {
	case f.Nota == notaRovinato: // anche se l'ha messo da parte un ritorno di prima
		return "rovinato"
	case f.Azione != "errore":
		return ""
	case f.Causa == "protetta" || f.Causa == "verifica":
		return "scrittura"
	case slices.ContainsFunc(cause, func(c copia.Causa) bool { return c.ID == f.Causa }):
		return f.Causa
	}
	return "altro"
}

// gruppi raccoglie i problemi per causa.
func gruppi(fatti []Fatto, amb AmbienteR) []copia.Gruppo {
	gg := []copia.Gruppo{}
	for i, c := range cause {
		g := copia.Gruppo{Esempi: []string{}}
		for k := range fatti {
			if f := &fatti[k]; gruppoDi(f) == c.ID {
				conta(&g, f)
				if len(g.Esempi) < 20 {
					g.Esempi = append(g.Esempi, f.Rel)
				}
			}
		}
		if len(g.Esempi) == 0 {
			continue
		}
		if c.ID == "accesso" && amb.AccessoControllato() {
			c = protette
		}
		c.Numero, c.Gravita = i+1, "errore"
		g.Causa = c
		gg = append(gg, g)
	}
	return gg
}

func conta(g *copia.Gruppo, f *Fatto) {
	if f.Cartella {
		g.Cartelle++
	} else {
		g.File++
	}
	g.Byte += f.Byte
}

func quanti(g copia.Gruppo) string {
	if g.Byte == 0 { // di un file che manca non si sa quanto era grande
		return g.Quantita()
	}
	return g.Quantita() + " (" + formato.Dimensione(g.Byte) + ")"
}

// istruzioni dicono che cosa fare di quello che il ritorno mette da parte, perché non scrive mai nei programmi. I posti
// sono quelli da cui SalvaDati.iso prende gli stessi dati.
var istruzioni = []struct {
	gruppo, titolo string
	righe          [][2]string
	testo          string
}{
	{"pst", "Archivi di posta di Outlook (.pst)", nil,
		"In Outlook classico: File → Apri ed esporta → Apri file di dati di Outlook. Il nuovo Outlook li apre solo se sul PC " +
			"c'è anche quello classico."},
	{"firme", "Firme di Outlook", [][2]string{{"Vanno in", `%APPDATA%\Microsoft\Signatures`}},
		"Copia lì i file con Outlook chiuso, poi scegli la firma in File → Opzioni → Posta → Firme."},
	{"thunderbird", "Thunderbird", [][2]string{{"Va in", `%APPDATA%\Thunderbird`}},
		"Copia lì tutto il contenuto della cartella con Thunderbird chiuso, prima di configurarlo: sostituisce la posta e " +
			"gli account che ci sono già."},
	{"browser", "Preferiti dei browser", [][2]string{
		{"Chrome", `%LOCALAPPDATA%\Google\Chrome\User Data\Default`},
		{"Edge", `%LOCALAPPDATA%\Microsoft\Edge\User Data\Default`},
		{"Brave", `%LOCALAPPDATA%\BraveSoftware\Brave-Browser\User Data\Default`},
		{"Opera", `%APPDATA%\Opera Software\Opera Stable`},
		{"Firefox", `%APPDATA%\Mozilla\Firefox\Profiles, nella cartella del profilo`}},
		"A browser chiuso copia lì il file «Bookmarks», o «places.sqlite» per Firefox. Sostituisce i preferiti che ci sono " +
			"già: se servono, prima mettine da parte una copia."},
	{"note", "Note adesive",
		[][2]string{{"Vanno in", `%LOCALAPPDATA%\Packages\Microsoft.MicrosoftStickyNotes_8wekyb3d8bbwe\LocalState`}},
		"Copia lì tutti i file «plum.sqlite…» con Note adesive chiusa: sostituiscono le note che ci sono già."},
	{"appdata", "AppData del vecchio profilo", nil,
		"È solo da consultare: le password salvate e altri dati protetti non funzionano su un altro PC."},
	{"onedrive", "Vecchia cartella OneDrive", nil,
		"Gli stessi file si ritrovano anche accedendo a OneDrive con lo stesso account."},
	{"pubblica", "Cartella pubblica", nil,
		"Era in comune fra gli utenti del PC vecchio. Quello che serve a tutti va in C:\\Users\\Public."},
	{"fuori", "Cartelle fuori dal profilo", nil,
		"Sono divise per lettera del disco, con il percorso che avevano sul PC vecchio. Se un programma le cerca al loro " +
			"vecchio posto, spostale lì."},
}

// azioni sono le parole dei conti e del CSV, nell'ordine dei conti.
var azioni = []struct{ azione, voce, csv string }{
	{"creato", "Rimessi", "creato"},
	{"rinominato", "Rimessi accanto a un file diverso", "rinominato"},
	{"presente", "Già presenti, saltati", "già presente"},
	{"rovinato", "Rovinati sulla penna", "rovinato"},
	{"errore", "Non riusciti", "errore"},
	{"interrotto", "Non fatti: il ritorno si è fermato prima", "interrotto"},
	{"escluso", "Lasciati nella copia di proposito", "escluso"},
}

// rapporto è quello che serve per scrivere i rapporti di un ritorno (§7.2, punto 14, del progetto).
type rapporto struct {
	amb          AmbienteR
	s            Scelte
	c            *Contenuto
	p            *PianoRitorno
	fatti        []Fatto // i primi sono delle azioni del piano, nello stesso ordine
	esito        *EsitoRitorno
	inizio, fine time.Time
	fermo        string // perché si è fermato da solo
}

// capitolo è un pezzo del rapporto: il testo e la pagina dicono le stesse cose.
type capitolo struct {
	titolo string
	classe string      // "err" e "nota" sono i riquadri di copia.Stile, dentro al capitolo che viene prima
	righe  [][2]string // voce e valore, che può essere un percorso: restano su una riga
	testo  []string
	passi  []string
	elenco []string // percorsi
}

// capitoli dice com'è andato il ritorno. csv è il nome del file con l'elenco completo.
func (r *rapporto) capitoli(csv string) []capitolo {
	const ora = "2006-01-02 15:04:05"
	amministratore := "no"
	if r.amb.Amministratore {
		amministratore = "sì"
	}
	programma := map[formato.Origine]string{formato.OriginePolaris: "STARNET Polaris", formato.OrigineVega: "STARNET Vega",
		formato.OrigineISO: "SalvaDati.iso"}[r.c.Copia.Origine]
	inizio := capitolo{righe: [][2]string{
		{"Risultato", r.esito.Testo},
		{"PC nuovo", r.amb.PC},
		{"Utente", r.amb.Utente + " (amministratore: " + amministratore + ")"},
		{"Inizio", r.inizio.Format(ora)},
		{"Fine", r.fine.Format(ora) + " (" + formato.Durata(r.fine.Sub(r.inizio)) + " di lavoro)"},
		{"Copia", r.c.Copia.Percorso},
		{"Copia fatta con", programma},
		{"Copia del PC", cmp.Or(r.c.Copia.Chiave.PC, "non si sa")},
	}}
	if r.fermo != "" {
		inizio.testo = append(inizio.testo, r.fermo)
	}
	inizio.testo = append(inizio.testo, r.controllo())

	conti, dove := capitolo{titolo: "Conti"}, capitolo{titolo: "Dove sono i file"}
	per, arrivati, presenti := map[string]*copia.Gruppo{}, map[string]*copia.Gruppo{}, map[string]*copia.Gruppo{}
	aggiungi := func(m map[string]*copia.Gruppo, k string, f *Fatto) {
		if m[k] == nil {
			m[k] = &copia.Gruppo{}
		}
		conta(m[k], f)
	}
	messi := map[string]*copia.Gruppo{} // da parte, per gruppo
	for i := range r.fatti {
		f := &r.fatti[i]
		aggiungi(per, f.Azione, f)
		if i >= len(r.p.Azioni) {
			continue
		}
		a := &r.p.Azioni[i]
		dir, rovinato := a.Base, f.Nota == notaRovinato
		if rovinato {
			dir = r.p.Dati
		}
		switch f.Azione {
		case "creato", "rinominato", "rovinato":
			aggiungi(arrivati, dir, f)
		case "presente":
			aggiungi(presenti, dir, f)
		default:
			continue
		}
		if !rovinato && (dir == r.p.Dati || a.Elemento.Gruppo == "pst") {
			aggiungi(messi, a.Elemento.Gruppo, f)
		}
	}
	for _, a := range azioni {
		if g := per[a.azione]; g != nil {
			conti.righe = append(conti.righe, [2]string{a.voce, quanti(*g)})
		}
	}
	cartelle := []string{}
	for _, x := range r.p.Riepiloghi {
		cartelle = append(cartelle, x.Dest)
	}
	if !slices.Contains(cartelle, r.p.Dati) {
		cartelle = append(cartelle, r.p.Dati) // per i file rovinati
	}
	for _, dir := range cartelle {
		var q []string
		if g := arrivati[dir]; g != nil {
			q = append(q, quanti(*g))
		}
		if g := presenti[dir]; g != nil {
			q = append(q, "già presenti "+quanti(*g))
		}
		if len(q) > 0 {
			dove.righe = append(dove.righe, [2]string{dir, strings.Join(q, ", ")})
		}
	}
	if per["presente"] != nil {
		conti.testo = []string{"Già presente è un file con lo stesso nome, la stessa dimensione e la stessa data: il contenuto non l'ho riletto."}
	}
	cc := []capitolo{inizio, conti}
	if len(dove.righe) > 0 {
		cc = append(cc, dove)
	}
	if len(r.esito.Avvisi) > 0 {
		cc = append(cc, capitolo{titolo: "Avvisi", testo: r.esito.Avvisi})
	}

	if len(r.esito.Gruppi) > 0 {
		cc = append(cc, capitolo{titolo: "Problemi e cosa fare"})
	}
	for _, g := range r.esito.Gruppi {
		cc = append(cc, capitolo{titolo: g.Causa.Titolo + ": " + quanti(g), classe: "err", testo: []string{g.Causa.Perche},
			passi: g.Causa.Passi, elenco: r.elenco(csv, func(f *Fatto) bool { return gruppoDi(f) == g.Causa.ID })})
	}
	for _, x := range []struct {
		titolo, testo string
		quali         func(*Fatto) bool
	}{
		{"Minacce trovate da Microsoft Defender", "Il controllo virus ha trovato una minaccia in questi file: sono rimasti " +
			"nella copia e sul PC nuovo non ci sono.",
			func(f *Fatto) bool { return f.Azione == "escluso" && f.Nota == regolaVirus }},
		{"Arrivati accanto a un file diverso", "Sul PC nuovo c'era già un file con lo stesso nome ma con dimensione o data " +
			"diverse: è rimasto com'era, e quello della copia ha preso un altro nome.",
			func(f *Fatto) bool { return f.Azione == "rinominato" }},
		{"Cartelle con un altro nome", "Sul PC nuovo il nome di queste cartelle è già quello di un collegamento nascosto di " +
			"Windows, che porta altrove. Per non finire lì, i loro file sono in una cartella con «(dal PC vecchio)» nel nome.",
			func(f *Fatto) bool { return strings.Contains(f.Nota, notaGiunzione) }},
		{"Nomi corretti", "Windows non accetta il nome che questi file avevano nella copia.",
			func(f *Fatto) bool { return strings.Contains(f.Nota, notaNome) }},
		{"Percorsi lunghi", "Molti programmi non aprono i file con un percorso di oltre 259 caratteri, e OneDrive non carica " +
			"quelli oltre 400: accorcia il nome delle cartelle.",
			func(f *Fatto) bool { return strings.Contains(f.Nota, notaLungo) }},
	} {
		if e := r.elenco(csv, x.quali); len(e) > 0 {
			cc = append(cc, capitolo{titolo: x.titolo, testo: []string{x.testo}, elenco: e})
		}
	}

	if len(r.p.Esclusi) > 0 {
		c := capitolo{titolo: "Lasciati nella copia di proposito", testo: []string{"Restano nella copia: il ritorno non cancella niente."}}
		for _, x := range r.p.Esclusi {
			c.righe = append(c.righe, [2]string{x.Regola, quanti(copia.Gruppo{File: x.File, Byte: x.Byte})})
			if x.Regola == regolaOneDrive {
				c.testo = append(c.testo, "I file della vecchia cartella OneDrive si ritrovano accedendo a OneDrive con lo stesso account.")
			}
		}
		if c.elenco = r.elenco(csv, func(f *Fatto) bool { return f.Azione == "escluso" && f.Nota == regolaNascosti }); len(c.elenco) > 0 {
			c.testo = append(c.testo, "Quelli insieme nascosti e di sistema, che di solito sono file di servizio di Windows:")
		}
		cc = append(cc, c)
	}

	if len(messi) > 0 {
		cc = append(cc, capitolo{titolo: "Messi da parte", testo: []string{"Questi file non hanno un posto sicuro sul PC " +
			"nuovo: ecco dove sono e che cosa farne."}})
	}
	for _, x := range istruzioni {
		if g := messi[x.gruppo]; g != nil {
			cc = append(cc, capitolo{titolo: x.titolo + ": " + quanti(*g), classe: "nota",
				righe: append([][2]string{{"Sono in", r.cartellaDi(x.gruppo)}}, x.righe...), testo: []string{x.testo}})
		}
	}
	return append(cc, capitolo{titolo: "Tutti i file", testo: []string{"Che cosa è successo a ogni file è in " + csv +
		", che si apre con Excel."}})
}

// controllo dice come si è controllato il contenuto dei file scritti (§7.2, punto 10, del progetto).
func (r *rapporto) controllo() string {
	t := "Dei file scritti ho controllato solo la dimensione: nella copia non ci sono le impronte."
	if r.c.Algoritmo != "" {
		t = "Ho confrontato i file scritti con le impronte prese durante la copia."
		senza := int64(0)
		for i, a := range r.p.Azioni {
			if f := r.fatti[i]; a.Elemento.Impronta == "" && (f.Azione == "creato" || f.Azione == "rinominato") {
				senza++
			}
		}
		if senza > 0 {
			t += " Di " + formato.Numero(senza) + " file l'impronta non c'è: ho controllato solo la dimensione."
		}
	}
	if r.s.Rileggi {
		t += " Poi li ho riletti dal disco di questo PC."
	}
	return t
}

// cartellaDi è dove il piano ha messo i file di un gruppo.
func (r *rapporto) cartellaDi(gruppo string) string {
	if gruppo == "pst" {
		i := slices.IndexFunc(r.p.Azioni, func(a Azione) bool { return a.Elemento.Gruppo == gruppo && a.Base != "" })
		return r.p.Azioni[i].Base
	}
	return nelPC(r.p.Dati, daParte[gruppo])
}

// elenco dà i percorsi dei file scelti, al massimo 300.
func (r *rapporto) elenco(csv string, quali func(*Fatto) bool) []string {
	var e []string
	altri := 0
	for i := range r.fatti {
		f := &r.fatti[i]
		if !quali(f) {
			continue
		}
		if len(e) == 300 {
			altri++
			continue
		}
		v := f.Rel
		if f.Cartella {
			v = "(cartella) " + v
		}
		switch {
		case f.Azione == "errore" && f.Codice != 0:
			v += fmt.Sprintf("   [codice %d: %s]", f.Codice, f.Nota)
		case f.Azione == "errore":
			v += "   [" + f.Nota + "]"
		case f.Dest != "":
			v += " → " + f.Dest
		}
		e = append(e, v)
	}
	if altri > 0 {
		e = append(e, "… e altri "+formato.Numero(int64(altri))+": l'elenco completo è in "+csv)
	}
	return e
}

func (r *rapporto) testo(cc []capitolo) []byte {
	var b strings.Builder
	b.WriteString("\uFEFF")
	riga := func(s string) {
		b.WriteString(formato.RigaSicura(strings.NewReplacer("\r", " ", "\n", " ").Replace(s)) + "\r\n")
	}
	titolo := func(s, sotto string) {
		riga(s)
		riga(strings.Repeat(sotto, utf8.RuneCountInString(s)))
	}
	titolo("STARNET Polaris "+r.amb.Versione+" - Rapporto del ritorno", "=")
	for _, c := range cc {
		riga("")
		rientro := "  "
		switch {
		case c.titolo == "":
			rientro = ""
		case c.classe != "":
			riga(c.titolo)
		default:
			titolo(c.titolo, "-")
		}
		for _, x := range c.righe {
			riga(rientro + x[0] + ": " + x[1])
		}
		for _, t := range c.testo {
			for _, x := range aCapo(rientro, t) {
				riga(x)
			}
		}
		for i, t := range c.passi {
			for _, x := range aCapo(fmt.Sprintf("%s%d) ", rientro, i+1), t) {
				riga(x)
			}
		}
		for _, x := range c.elenco {
			riga(rientro + x)
		}
	}
	return []byte(b.String())
}

// aCapo divide una frase in righe di 90 caratteri al massimo, allineate dopo l'inizio.
func aCapo(inizio, frase string) (righe []string) {
	riga, sotto := inizio, strings.Repeat(" ", utf8.RuneCountInString(inizio))
	for i, p := range strings.Fields(frase) {
		switch {
		case i == 0:
			riga += p
		case utf8.RuneCountInString(riga)+1+utf8.RuneCountInString(p) <= 90:
			riga += " " + p
		default:
			righe = append(righe, riga)
			riga = sotto + p
		}
	}
	return append(righe, riga)
}

// pagina è lo stesso rapporto da aprire nel browser o stampare. Ogni testo passa da html.EscapeString, e non ci sono script.
func (r *rapporto) pagina(cc []capitolo) []byte {
	var b strings.Builder
	w := func(pezzi ...string) { // uno sì e uno no: quelli in mezzo vengono dal ritorno
		for i, p := range pezzi {
			if i%2 == 1 {
				p = html.EscapeString(p)
			}
			b.WriteString(p)
		}
	}
	w("<!DOCTYPE html>\n<html lang=\"it\">\n<head>\n<meta charset=\"utf-8\">\n<title>Rapporto del ritorno - ", r.amb.PC,
		"</title>\n<style>\n"+copia.Stile+"\n</style>\n</head>\n<body>\n<main>\n<h1>Polaris · Rapporto del ritorno</h1>\n")
	colore := map[string]string{"COMPLETATO": "#1c714c", "INTERROTTO": "#bf282d"}[r.esito.Testo]
	w("<div class=\"esito\" style=\"border-color:"+cmp.Or(colore, "#935600")+"\"><b>", r.esito.Testo, "</b></div>\n")
	for _, c := range cc {
		switch {
		case c.classe != "":
			w("<div class=\"g "+c.classe+"\"><h3>", c.titolo, "</h3>\n")
		case c.titolo != "":
			w("<h2>", c.titolo, "</h2>\n")
		}
		if len(c.righe) > 0 {
			w("<table>\n")
			for _, x := range c.righe {
				voce := "th" // non va a capo
				if strings.ContainsAny(x[0], `\/`) {
					voce = "td" // un percorso sì
				}
				w("<tr><"+voce+">", x[0], "</"+voce+"><td>", x[1], "</td></tr>\n")
			}
			w("</table>\n")
		}
		for _, t := range c.testo {
			w("<p>", t, "</p>\n")
		}
		if len(c.passi) > 0 {
			w("<ol>")
			for _, t := range c.passi {
				w("<li>", t, "</li>")
			}
			w("</ol>\n")
		}
		if len(c.elenco) > 0 {
			w("<div class=\"files\">\n")
			for _, x := range c.elenco {
				w("<div>", x, "</div>\n")
			}
			w("</div>\n")
		}
		if c.classe != "" {
			w("</div>\n")
		}
	}
	w("<footer>STARNET Polaris ", r.amb.Versione, "</footer>\n</main>\n</body>\n</html>\n")
	return []byte(b.String())
}

// csv elenca quello che è successo a ogni file.
func (r *rapporto) csv() []byte {
	righe := make([][]string, len(r.fatti))
	for i, f := range r.fatti {
		a := slices.IndexFunc(azioni, func(a struct{ azione, voce, csv string }) bool { return a.azione == f.Azione })
		righe[i] = []string{azioni[a].csv, f.Rel, f.Dest, strconv.FormatInt(f.Byte, 10), f.Nota}
	}
	var b bytes.Buffer // non dà mai errore
	formato.ScriviCSV(&b, []string{"Azione", "Percorso nella copia", "Percorso sul PC", "Dimensione (byte)", "Nota"}, righe,
		[]bool{false, true, true, false, true})
	return b.Bytes()
}

// salva scrive i tre rapporti nella cartella della copia o, se la penna è in sola lettura o non c'è più, in Dati dal PC
// vecchio. Dà il percorso della pagina.
func (r *rapporto) salva() (string, error) {
	if p, err := r.tre(r.c.Copia.Percorso); err == nil {
		return p, nil
	}
	if err := os.MkdirAll(sistema.PercorsoLungo(r.p.Dati), 0o777); err != nil {
		return "", err
	}
	return r.tre(r.p.Dati)
}

// tre scrive i rapporti in una cartella: tutti o nessuno. Non sostituisce quelli di un altro ritorno: se nel minuto ce n'è
// già uno prova i minuti dopo, come formato.NomeLibero per le copie.
func (r *rapporto) tre(dir string) (pagina string, err error) {
	est := []string{".csv", ".txt", ".html"}
	var base string
	for quando := r.inizio; ; quando = quando.Add(time.Minute) {
		base = filepath.Join(dir, "Rapporto_ritorno_"+formato.PulisciNome(r.amb.PC, "PC")+quando.Format("_2006-01-02_1504"))
		if !slices.ContainsFunc(est, func(e string) bool { _, err := os.Lstat(base + e); return err == nil }) {
			break
		}
	}
	cc := r.capitoli(filepath.Base(base) + ".csv")
	for i, dati := range [][]byte{r.csv(), r.testo(cc), r.pagina(cc)} {
		if err := formato.ScriviAtomico(base+est[i], dati); err != nil {
			for _, e := range est[:i] {
				os.Remove(base + e)
			}
			return "", err
		}
	}
	return base + ".html", nil
}
