package copia

import (
	"fmt"
	"os"
	"slices"
	"strings"

	"lanterna/internal/trasferimento/formato"
)

// Gruppo raccoglie i problemi con la stessa causa.
type Gruppo struct {
	Causa    Causa    `json:"causa"`
	File     int64    `json:"file"`
	Cartelle int64    `json:"cartelle,omitempty"`
	Byte     int64    `json:"byte"`
	Esempi   []string `json:"esempi"` // al massimo 20 percorsi
}

// Nota è una nota dell'esito (§13.3 di motore.md), con i passi o i percorsi che la riguardano.
type Nota struct {
	Titolo string   `json:"titolo"`
	Testo  string   `json:"testo"`
	Voci   []string `json:"voci,omitempty"`
}

// Esito è il risultato della copia, per la pagina e per il rapporto. Ogni file trovato dall'analisi sta in uno solo
// dei conti: Copiati + GiaPresenti + NonCopiati + Esclusi + SoloOnline.
type Esito struct {
	Testo       string        `json:"testo"`  // valore della riga «Esito:»
	Titolo      string        `json:"titolo"` // «Copia completata», «Copia interrotta»…
	Sotto       string        `json:"sotto"`  // la frase sotto il titolo, o ""
	Stato       formato.Stato `json:"stato"`
	Copiati     int64         `json:"copiati"`
	GiaPresenti int64         `json:"giaPresenti"`
	NonCopiati  int64         `json:"nonCopiati"`
	Esclusi     int64         `json:"esclusi"`
	SoloOnline  int64         `json:"soloOnline"`
	Byte        int64         `json:"byte"` // di tutta la copia: copiati adesso e già presenti
	Gruppi      []Gruppo      `json:"gruppi"`
	Note        []Nota        `json:"note"`
	Rapporto    string        `json:"rapporto"` // percorso del .txt
}

// riepilogo sono i conti di una copia, per l'esito e per i rapporti.
type riepilogo struct {
	r        Richiesta
	amb      Ambiente
	p        *Piano
	res      *Risultato
	esito    Esito
	problemi [][]Problema // di ogni gruppo di esito.Gruppi

	daCopiare, byteDaCopiare, byteEsclusi, byteOnline, bytePresenti, byteNonCopiati, cartelleNonLette int64
}

// riassumi fa i conti di una copia e ne sceglie l'esito (§13 di motore.md).
func riassumi(r Richiesta, amb Ambiente, p *Piano, res *Risultato) *riepilogo {
	s := &riepilogo{r: r, amb: amb, p: p, res: res}
	e := &s.esito
	e.Copiati, e.GiaPresenti, e.SoloOnline = res.Copiati, int64(len(p.Presenti)), int64(len(p.SoloOnline))
	presenti := map[string]bool{}
	for _, v := range p.Presenti {
		presenti[v.Sorgente] = true
		s.bytePresenti += v.Byte
	}
	per := map[string][]Problema{}
	for _, pr := range slices.Concat(p.NonLette, res.Problemi) {
		id := CausaPer(pr.Causa).ID
		per[id] = append(per[id], pr)
		switch {
		case pr.Cartella:
			if pr.Quando == "analisi" {
				s.cartelleNonLette++
			}
		case pr.Causa != "modificato":
			e.NonCopiati++
			s.byteNonCopiati += pr.Byte
			if presenti[pr.Percorso] { // alla fine mancava, o era diverso
				e.GiaPresenti--
				s.bytePresenti -= pr.Byte
			}
		}
	}
	for _, x := range p.Esclusi {
		if !regolaDiCartella(x.Regola) { // delle cartelle escluse i file non si sono visti: non sono fra i trovati
			e.Esclusi++
			s.byteEsclusi += x.Byte
		}
	}
	for _, v := range p.SoloOnline {
		s.byteOnline += v.Byte
	}
	s.daCopiare = p.Trovati - e.Esclusi - e.SoloOnline
	s.byteDaCopiare = p.ByteTrovati - s.byteEsclusi - s.byteOnline
	e.Byte = res.ByteCopiati + s.bytePresenti
	e.Gruppi = []Gruppo{}
	for _, c := range Cause {
		pp := per[c.ID]
		if len(pp) == 0 {
			continue
		}
		g := Gruppo{Causa: CausaPer(c.ID)}
		for _, pr := range pp {
			if pr.Cartella {
				g.Cartelle++
			} else {
				g.File++
			}
			g.Byte += pr.Byte
			if len(g.Esempi) < 20 {
				g.Esempi = append(g.Esempi, pr.Percorso)
			}
		}
		s.adatta(&g.Causa, pp)
		e.Gruppi = append(e.Gruppi, g)
		s.problemi = append(s.problemi, pp)
	}
	s.scegli()
	e.Stato, e.Note = formato.StatoDa(e.Testo), s.note()
	return s
}

func regolaDiCartella(regola string) bool {
	return regola == regolaCartelleSistema || regola == regolaCopie
}

// scegli dà l'esito, il titolo e la frase sotto, nell'ordine di §13.2 di motore.md.
func (s *riepilogo) scegli() {
	e, res := &s.esito, s.res
	inCopia, n := e.Copiati+e.GiaPresenti, formato.Numero
	errori, note := s.parti()
	switch {
	case res.Fatale != "":
		e.Testo, e.Titolo = "INTERROTTA: "+res.Fatale, "Copia interrotta"
	case res.Interrotta && res.DuranteVerifica && len(errori) == 0:
		if s.r.Verifica != "completa" || res.Verificati == inCopia {
			e.Testo = fmt.Sprintf("INTERROTTA dall'utente durante il controllo finale: %s copiati", n(e.Copiati))
			e.Titolo = "Controllo finale interrotto"
			e.Sotto = fmt.Sprintf("I %s file sono tutti nella copia, ma il controllo finale non è finito. «Riprendi la copia» lo rifà.",
				n(inCopia))
			return
		}
		e.Testo = fmt.Sprintf("INTERROTTA dall'utente durante la verifica: %s copiati, %s riletti e confrontati",
			n(e.Copiati), n(res.Verificati))
		e.Titolo = "Verifica interrotta"
		e.Sotto = fmt.Sprintf("I %s file sono tutti nella copia, ma solo %s sono stati riletti e confrontati con l'originale. "+
			"«Riprendi la copia» completa la verifica.", n(inCopia), n(res.Verificati))
	case res.Interrotta:
		e.Testo = fmt.Sprintf("INTERROTTA dall'utente: %s copiati, %s ancora da copiare", n(e.Copiati), n(e.NonCopiati))
		e.Titolo = "Copia interrotta"
		e.Sotto = fmt.Sprintf("L'hai fermata tu: %s sono nella copia, ne mancano %s.", plurale(inCopia, "file", "file"),
			n(e.NonCopiati))
	case len(errori) > 0:
		e.Testo, e.Titolo = "COMPLETATA CON ERRORI: "+elenca(errori), "Copia completata, ma "+elenca(errori)
		e.Sotto = fmt.Sprintf("%s sono nella copia%s. Qui sotto trovi che cosa è rimasto fuori e come recuperarlo.",
			plurale(inCopia, "file", "file"), s.controllati())
	case len(note) > 0:
		e.Testo, e.Titolo = "COMPLETATA (con note: "+elenca(note)+")", "Copia completata"
		e.Sotto = fmt.Sprintf("%s copiati%s. Ci sono alcune note da leggere qui sotto.", plurale(e.Copiati, "file", "file"),
			s.controllati())
	case inCopia == 0:
		e.Testo, e.Titolo = "COMPLETATA: nelle cartelle scelte non c'erano file da copiare", "Copia completata"
		e.Sotto = "Nelle cartelle scelte non c'erano file da copiare."
	case e.Copiati == 0:
		e.Testo, e.Titolo = "COMPLETATA: la copia era già aggiornata", "Copia completata"
		e.Sotto = fmt.Sprintf("Tutti i %s file erano già nella copia%s.", n(inCopia), s.controllati())
	default:
		copiati, verificati := "tutti i "+n(e.Copiati)+" file copiati", " e verificati"
		if e.Copiati == 1 {
			copiati, verificati = "1 file copiato", " e verificato"
		}
		if s.r.Verifica != "completa" {
			verificati = ""
		}
		e.Testo, e.Titolo = "COMPLETATA: "+copiati+verificati, "Copia completata"
		e.Sotto = fmt.Sprintf("Tutti i %s file sono nella copia%s.", n(inCopia), s.controllati())
	}
}

// parti dà gli elementi dell'esito: gli errori, con le cartelle non lette o non create, e le note.
func (s *riepilogo) parti() (errori, note []string) {
	var file, speciali, modificati, nonLette, nonCreate int64
	for i, g := range s.esito.Gruppi {
		for _, pr := range s.problemi[i] {
			switch {
			case pr.Cartella && pr.Quando == "analisi":
				nonLette++
			case pr.Cartella:
				nonCreate++
			case g.Causa.ID == "modificato":
				modificati++
			case g.Causa.Gravita == "errore":
				file++
			default:
				speciali++
			}
		}
	}
	metti := func(l *[]string, n int64, uno, molti string) {
		if n > 0 {
			*l = append(*l, plurale(n, uno, molti))
		}
	}
	metti(&errori, file, "file non copiato", "file non copiati")
	metti(&errori, nonLette, "cartella non letta", "cartelle non lette")
	metti(&errori, nonCreate, "cartella non creata", "cartelle non create")
	metti(&note, int64(len(s.p.Fuori)), "cartella dell'utente non copiata", "cartelle dell'utente non copiate")
	metti(&note, int64(len(s.p.SoloOnline)), "file solo online non copiato", "file solo online non copiati")
	metti(&note, int64(len(s.p.Collegamenti)), "collegamento non seguito", "collegamenti non seguiti")
	metti(&note, s.res.DateNonConservate, "data non conservata", "date non conservate")
	metti(&note, modificati, "file aperto o modificato durante la copia", "file aperti o modificati durante la copia")
	metti(&note, speciali, "file non copiato", "file non copiati")
	return errori, note
}

// controllati completa una frase sui file della copia: come sono stati controllati sulla destinazione (verSub del vecchio
// Vega).
func (s *riepilogo) controllati() string {
	switch inCopia := s.esito.Copiati + s.esito.GiaPresenti; {
	case inCopia == 0:
		return ""
	case s.r.Verifica != "completa":
		return " (presenza e dimensione controllate)"
	case s.res.Verificati == inCopia:
		return ", riletti dalla destinazione e identici all'originale"
	}
	return fmt.Sprintf(" (%s riletti e identici all'originale)", formato.Numero(s.res.Verificati))
}

func (s *riepilogo) note() []Nota {
	nn := []Nota{}
	if n := int64(len(s.p.Fuori)); n > 0 {
		nn = append(nn, Nota{plurale(n, "cartella dell'utente non copiata", "cartelle dell'utente non copiate"),
			"Windows le tiene fuori dal profilo, su un altro disco o su un server, e non erano fra le cartelle scelte. Per averle " +
				"nella copia spuntale e rifai la copia con «Aggiorna la copia esistente».", s.p.Fuori})
	}
	if n := s.esito.SoloOnline; n > 0 {
		nn = append(nn, Nota{plurale(n, "file solo online su OneDrive non copiato", "file solo online su OneDrive non copiati") +
			" (" + formato.Dimensione(s.byteOnline) + ")",
			"Questi file non occupano spazio sul PC: stanno nel cloud e sul PC c'è solo il segnaposto. Non sono nella " +
				"copia, ma sono al sicuro su OneDrive.",
			[]string{
				"Per averli nella copia: in Esplora file, tasto destro sulla cartella di OneDrive → «Mantieni sempre su questo " +
					"dispositivo»; a download finito rifai la copia con «Aggiorna la copia esistente».",
				"Oppure nelle opzioni scegli «Scarica e copia anche i file solo online»: Polaris li fa scaricare a Windows " +
					"man mano (servono Internet, OneDrive acceso e spazio libero sul PC).",
			}})
	}
	if n := len(s.p.Collegamenti); n > 0 {
		var voci []string
		for i, c := range s.p.Collegamenti {
			if i == 20 {
				voci = append(voci, "… e altri "+formato.Numero(int64(n-i)))
				break
			}
			if d, err := os.Readlink(c); err == nil {
				c += "  →  " + d
			}
			voci = append(voci, c)
		}
		nn = append(nn, Nota{plurale(int64(n), "collegamento non seguito", "collegamenti non seguiti"),
			"Sono collegamenti (giunzioni o link simbolici) che puntano a un'altra posizione: Polaris non li segue, per non " +
				"copiare due volte gli stessi dati e non girare in tondo. Se ti servono i dati a cui puntano, seleziona " +
				"direttamente quella cartella.", voci})
	}
	if n := s.esito.GiaPresenti; n > 0 {
		testo := "Avevano la stessa dimensione e la stessa data di modifica dell'originale, quindi non sono stati ricopiati."
		if s.r.Verifica == "completa" {
			testo += " La verifica completa rilegge anche questi, se nessuna copia di prima lo ha già fatto."
		}
		nn = append(nn, Nota{plurale(n, "file già presente nella copia", "file già presenti nella copia"), testo, nil})
	}
	if n := s.res.DateNonConservate; n > 0 {
		nn = append(nn, Nota{plurale(n, "file con la data di modifica non conservata", "file con la data di modifica non conservata"),
			"Il contenuto è stato copiato, ma la destinazione non ha accettato la data di modifica originale (capita con date " +
				"fuori dall'intervallo 1980–2107 su penne FAT/exFAT).", nil})
	}
	return nn
}

// conto è una riga del controllo dei conti (§14.1 di motore.md); byte è -1 se la dimensione non ha senso.
type conto struct {
	voce    string
	n, byte int64
	dentro  bool // fa parte di «Da copiare»
}

func (s *riepilogo) conti() []conto {
	e := s.esito
	c := []conto{
		{"File trovati nelle cartelle scelte", s.p.Trovati, s.p.ByteTrovati, false},
		{"Esclusi di proposito (file di sistema)", e.Esclusi, s.byteEsclusi, false},
		{"Solo online su OneDrive, non copiati", e.SoloOnline, s.byteOnline, false},
		{"Da copiare", s.daCopiare, s.byteDaCopiare, false},
		{"copiati adesso", e.Copiati, s.res.ByteCopiati, true},
		{"già presenti nella copia", e.GiaPresenti, s.bytePresenti, true},
		{"NON copiati", e.NonCopiati, s.byteNonCopiati, true},
	}
	if s.r.Verifica == "completa" {
		c = append(c, conto{"Riletti e identici all'originale", s.res.Verificati, s.res.ByteVerificati, false})
	}
	return append(c, conto{"Cartelle ricreate", s.res.CartelleCreate, -1, false},
		conto{"Cartelle NON lette (contenuto non visto)", s.cartelleNonLette, -1, false})
}

// bilancio dice se i conti tornano: ogni file da copiare è copiato, già presente o non copiato.
func (s *riepilogo) bilancio() (string, bool) {
	e, n := s.esito, formato.Numero
	return fmt.Sprintf("%s da copiare = %s copiati + %s già presenti + %s non copiati", n(s.daCopiare), n(e.Copiati),
		n(e.GiaPresenti), n(e.NonCopiati)), s.daCopiare == e.Copiati+e.GiaPresenti+e.NonCopiati
}

// totale è il valore della riga «TOTALE:»: tutta la copia, anche i file già presenti (§4.8 di salvadati.md).
func (s *riepilogo) totale() string {
	return fmt.Sprintf("copiati %s file, %s", formato.Numero(s.esito.Copiati+s.esito.GiaPresenti), formato.Dimensione(s.esito.Byte))
}

func (s *riepilogo) verifica() string {
	if s.r.Verifica != "completa" {
		return "rapida (controllate presenza e dimensione di ogni file sulla destinazione)"
	}
	come := "riletti dalla destinazione"
	if s.res.Diretta {
		come = "riletti direttamente dal dispositivo, senza passare dalla memoria di Windows,"
	}
	prima := ""
	if n := s.res.Verificati - s.res.Riletti; n > 0 {
		prima = "; " + plurale(n, "già riletto prima", "già riletti prima")
	}
	return fmt.Sprintf("completa: %s %s e confrontati con l'originale tramite impronta SHA-256%s",
		plurale(s.res.Riletti, "file", "file"), come, prima)
}

// scelte sono le cartelle scelte, come le scrive il rapporto.
func (s *riepilogo) scelte() []string {
	var cc []string
	sel := s.r.Selezione()
	for _, d := range sel.Radici() {
		if !sel.Cartella(d) {
			d += "  (solo i file sciolti)"
		}
		cc = append(cc, d)
	}
	return cc
}

// esclusi raccoglie gli esclusi per regola: quanti e al massimo 5 esempi.
type esclusi struct {
	regola, quanti string
	esempi         []string
}

func (s *riepilogo) esclusi() []esclusi {
	var regole []string
	n, b, esempi := map[string]int64{}, map[string]int64{}, map[string][]string{}
	for _, x := range s.p.Esclusi {
		if n[x.Regola] == 0 {
			regole = append(regole, x.Regola)
		}
		n[x.Regola]++
		b[x.Regola] += x.Byte
		if len(esempi[x.Regola]) < 5 {
			esempi[x.Regola] = append(esempi[x.Regola], x.Percorso)
		}
	}
	var ee []esclusi
	for _, r := range regole {
		quanti := plurale(n[r], "file", "file") + " (" + formato.Dimensione(b[r]) + ")"
		if regolaDiCartella(r) {
			quanti = plurale(n[r], "cartella", "cartelle")
		}
		ee = append(ee, esclusi{r, quanti, esempi[r]})
	}
	return ee
}

// Quantita è quanti file e cartelle ha un gruppo.
func (g Gruppo) Quantita() string {
	var q []string
	if g.File > 0 {
		q = append(q, plurale(g.File, "file", "file"))
	}
	if g.Cartelle > 0 {
		q = append(q, plurale(g.Cartelle, "cartella", "cartelle"))
	}
	return elenca(q)
}

// dettaglio è il codice e il messaggio di Windows di un problema, fra parentesi quadre.
func (pr Problema) dettaglio() string {
	switch {
	case pr.Codice != 0 && pr.Messaggio != "":
		return fmt.Sprintf("[codice %d: %s]", pr.Codice, pr.Messaggio)
	case pr.Codice != 0:
		return fmt.Sprintf("[codice %d]", pr.Codice)
	case pr.Messaggio != "":
		return "[" + pr.Messaggio + "]"
	}
	return ""
}

var plurale = formato.Plurale

// elenca unisce le parti con «, » e, prima dell'ultima, « e ».
func elenca(v []string) string {
	if len(v) < 2 {
		return strings.Join(v, "")
	}
	return strings.Join(v[:len(v)-1], ", ") + " e " + v[len(v)-1]
}
