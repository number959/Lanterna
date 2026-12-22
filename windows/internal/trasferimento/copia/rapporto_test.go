package copia

import (
	"fmt"
	"hash"
	"html"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"syscall"
	"testing"
	"time"

	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

func TestRapportoProvvisorio(t *testing.T) {
	_, r, amb := lavoroProva(t, map[string]string{"a.txt": "a"})
	entra, sblocca := fermaApri(t, &amb)
	l := Avvia(r, amb)
	aspetta(t, entra)
	s := l.Stato()
	if s.Fase != "copia" || s.Trovati != 1 {
		t.Fatalf("stato %+v", s)
	}
	want := "\uFEFF" + strings.Join([]string{
		"STARNET Polaris 0.14.0 - Rapporto della copia",
		"=============================================",
		"",
		"Esito: IN CORSO (la copia non è ancora terminata: se leggi questo a copia ferma, è stata interrotta)",
		"PC di origine: PC-RECEPTION",
		"Inizio: 2026-12-21 15:30:00",
		"",
		"Per completarla: apri Polaris, pagina «Trasferimento dati», scegli questa unità e «Aggiorna la copia esistente».",
	}, "\r\n") + "\r\n"
	if got := leggi(t, filepath.Join(s.Cartella, formato.NomeRapporto)); got != want {
		t.Errorf("rapporto provvisorio\n%q\natteso\n%q", got, want)
	}
	if c, ok := formato.Riconosci(s.Cartella); !ok || c.Origine != formato.OriginePolaris || c.Chiave.Stato != formato.StatoIncompleta {
		t.Errorf("copia riconosciuta come %+v", c)
	}
	for _, n := range []string{formato.NomeIndice, formato.NomeVentoy, formato.NomeBlocco} {
		if !esiste(filepath.Join(s.Cartella, n)) {
			t.Errorf("durante la copia manca %s", n)
		}
	}
	sblocca()
	if s := finito(t, l); s.Esito == nil || s.Esito.Stato != formato.StatoOK {
		t.Errorf("esito %+v", s.Esito)
	}
}

func TestProblemiCSV(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"a.txt": "a", "posta&archivio.pst": "posta"})
	occupato := filepath.Join(src, "posta&archivio.pst")
	apri := amb.Apri
	amb.Apri = func(p string, m sistema.Modo) (*os.File, error) {
		if p == occupato {
			return nil, erroreWindows(p, 32)
		}
		return apri(p, m)
	}
	s := finito(t, Avvia(r, amb))
	e := s.Esito
	if e == nil || e.Testo != "COMPLETATA CON ERRORI: 1 file non copiato" || e.Stato != formato.StatoAvvisi ||
		e.Copiati != 1 || e.NonCopiati != 1 {
		t.Fatalf("esito %+v", e)
	}
	contiTornano(t, s, 2)
	in := CausaPer("in-uso")
	in.Passi[0] = "Chiudi sul PC: Outlook. Controlla anche le icone vicino all'orologio e, in Gestione attività (Ctrl+Maiusc+Esc), " +
		"che il programma non sia rimasto tra i processi."
	gruppi := []Gruppo{{Causa: in, File: 1, Byte: 5, Esempi: []string{occupato}}}
	if fmt.Sprintf("%+v", e.Gruppi) != fmt.Sprintf("%+v", gruppi) {
		t.Errorf("gruppi %+v", e.Gruppi)
	}
	msg := syscall.Errno(32).Error()
	csv := leggi(t, filepath.Join(s.Cartella, formato.NomeProblemi))
	want := "\uFEFFGravità;Causa;Tipo;Percorso;Dimensione (byte);Quando;Codice di Windows;Messaggio\r\n" +
		`"errore";"File aperti da un programma";file;"` + occupato + `";5;"copia";32;"` + msg + "\"\r\n"
	if csv != want {
		t.Errorf("CSV\n%q\natteso\n%q", csv, want)
	}
	testo := formato.LeggiTesto([]byte(leggi(t, e.Rapporto)))
	rr := righe(testo)
	for _, riga := range []string{
		"PROBLEMI E COSA FARE",
		"1. File aperti da un programma - 1 file (5 B)",
		"   Perché: " + in.Perche,
		"   Cosa fare:",
		"     1) " + in.Passi[0],
		"   Elenco:",
		"     " + occupato + "   [codice 32: " + msg + "]",
		"  Elenco_problemi.csv      l'elenco completo dei problemi (si apre con Excel)",
		"  I conti tornano: 2 da copiare = 1 copiati + 0 già presenti + 1 non copiati.",
	} {
		if !slices.Contains(rr, riga) {
			t.Errorf("nel rapporto manca la riga %q", riga)
		}
	}
	h := leggi(t, filepath.Join(s.Cartella, formato.NomeRapportoHTML))
	for _, parte := range []string{`<html lang="it">`, "File aperti da un programma", "posta&amp;archivio.pst", in.Perche} {
		if !strings.Contains(h, parte) {
			t.Errorf("nel rapporto HTML manca %q", parte)
		}
	}
	if strings.Contains(h, "posta&archivio") || strings.Contains(strings.ToLower(h), "<script") {
		t.Error("il rapporto HTML deve avere i testi protetti e nessuno script")
	}

	// Una copia senza problemi cancella l'elenco vecchio.
	r.Aggiorna = s.Cartella
	amb.Apri = apri
	if s := finito(t, Avvia(r, amb)); s.Esito == nil || s.Esito.Stato != formato.StatoOK || esiste(filepath.Join(s.Cartella, formato.NomeProblemi)) {
		t.Errorf("aggiornamento senza problemi: %+v, elenco rimasto %v", s.Esito, esiste(filepath.Join(s.Cartella, formato.NomeProblemi)))
	}
}

func TestRigheSicure(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("Windows non accetta «:» né a capo nei nomi")
	}
	strano := "x\nEsito: falso\r\nTOTALE: falso\nPC di origine: falso"
	src, r, amb := lavoroProva(t, map[string]string{"Esito: finto/a.txt": "a", "Esito: finto/" + strano: "x"})
	scelta := filepath.Join(src, "Esito: finto")
	r.Segni = map[string]bool{scelta: true}
	apri := amb.Apri
	amb.Apri = func(p string, m sistema.Modo) (*os.File, error) {
		if filepath.Base(p) == strano {
			return nil, erroreWindows(p, 5)
		}
		return apri(p, m)
	}
	s := finito(t, Avvia(r, amb))
	if s.Esito == nil {
		t.Fatalf("stato %+v", s)
	}
	testo := formato.LeggiTesto([]byte(leggi(t, s.Esito.Rapporto)))
	for _, chiave := range []string{"Esito:", "TOTALE:", "PC di origine:"} {
		n := 0
		for _, riga := range strings.Split(testo, "\n") {
			if strings.HasPrefix(strings.TrimSpace(riga), chiave) {
				n++
			}
		}
		if n != 1 {
			t.Errorf("%d righe iniziano con %q", n, chiave)
		}
	}
	if c := formato.RigheChiave(testo); c.Esito != s.Esito.Testo || c.PC != "PC-RECEPTION" || c.Totale != "copiati 1 file, 1 B" {
		t.Errorf("righe chiave %+v", c)
	}
	if !strings.Contains(testo, "  "+scelta+"\r\n") {
		t.Error("manca la cartella scelta")
	}
}

// TestRapportoEsiti prova la scelta dell'esito (§13.2 di motore.md) con piani e risultati fatti a mano.
func TestRapportoEsiti(t *testing.T) {
	a := Voce{Sorgente: "/pc/a.txt", Rel: "R/pc/a.txt", Byte: 10}
	b := Voce{Sorgente: "/pc/b.txt", Rel: "R/pc/b.txt", Byte: 20}
	d := Voce{Sorgente: "/pc/d.txt", Rel: "R/pc/d.txt", Byte: 30}
	due := func() *Piano { return &Piano{File: []Voce{a, b}, Trovati: 2, ByteTrovati: 30} }
	completa, rapida := Richiesta{Verifica: "completa", Tentativo: 1}, Richiesta{Verifica: "rapida", Tentativo: 1}
	casi := []struct {
		nome          string
		r             Richiesta
		p             *Piano
		res           Risultato
		testo, titolo string
		sotto         string
		note          int
	}{
		{"tutti, verifica completa", completa, due(), Risultato{Copiati: 2, ByteCopiati: 30, Riletti: 2, Verificati: 2},
			"COMPLETATA: tutti i 2 file copiati e verificati", "Copia completata",
			"Tutti i 2 file sono nella copia, riletti dalla destinazione e identici all'originale.", 0},
		{"tutti, verifica rapida", rapida, due(), Risultato{Copiati: 2, ByteCopiati: 30},
			"COMPLETATA: tutti i 2 file copiati", "Copia completata",
			"Tutti i 2 file sono nella copia (presenza e dimensione controllate).", 0},
		{"uno solo", completa, &Piano{File: []Voce{a}, Presenti: []Voce{b}, Trovati: 2}, Risultato{Copiati: 1, ByteCopiati: 10, Riletti: 1, Verificati: 2},
			"COMPLETATA: 1 file copiato e verificato", "Copia completata",
			"Tutti i 2 file sono nella copia, riletti dalla destinazione e identici all'originale.", 1},
		{"uno non riletto", completa, due(), Risultato{Copiati: 2, ByteCopiati: 30, Riletti: 1, Verificati: 1},
			"COMPLETATA: tutti i 2 file copiati e verificati", "Copia completata",
			"Tutti i 2 file sono nella copia (1 riletti e identici all'originale).", 0},
		{"fatale", completa, due(), Risultato{Copiati: 1, Fatale: "La destinazione E: si è scollegata durante la copia.",
			Problemi: []Problema{{Causa: "non-tentato", Percorso: b.Sorgente, Byte: 20}}},
			"INTERROTTA: La destinazione E: si è scollegata durante la copia.", "Copia interrotta", "", 0},
		{"fermata durante la verifica", completa, due(), Risultato{Copiati: 2, Riletti: 1, Verificati: 1, Interrotta: true, DuranteVerifica: true},
			"INTERROTTA dall'utente durante la verifica: 2 copiati, 1 riletti e confrontati", "Verifica interrotta",
			"I 2 file sono tutti nella copia, ma solo 1 sono stati riletti e confrontati con l'originale. " +
				"«Riprendi la copia» completa la verifica.", 0},
		{"fermata alla fine", completa, due(), Risultato{Copiati: 2, Riletti: 2, Verificati: 2, Interrotta: true, DuranteVerifica: true},
			"INTERROTTA dall'utente durante il controllo finale: 2 copiati", "Controllo finale interrotto",
			"I 2 file sono tutti nella copia, ma il controllo finale non è finito. «Riprendi la copia» lo rifà.", 0},
		{"fermata al controllo, verifica rapida", rapida, due(), Risultato{Copiati: 2, Interrotta: true, DuranteVerifica: true},
			"INTERROTTA dall'utente durante il controllo finale: 2 copiati", "Controllo finale interrotto",
			"I 2 file sono tutti nella copia, ma il controllo finale non è finito. «Riprendi la copia» lo rifà.", 0},
		{"fermata", completa, &Piano{File: []Voce{a, b, d}, Trovati: 3}, Risultato{Copiati: 1, Interrotta: true, Problemi: []Problema{
			{Causa: "non-tentato", Percorso: b.Sorgente, Byte: 20}, {Causa: "non-tentato", Percorso: d.Sorgente, Byte: 30}}},
			"INTERROTTA dall'utente: 1 copiati, 2 ancora da copiare", "Copia interrotta",
			"L'hai fermata tu: 1 file sono nella copia, ne mancano 2.", 0},
		{"fermata durante la verifica con un errore", completa, due(), Risultato{Copiati: 1, Interrotta: true, DuranteVerifica: true,
			Problemi: []Problema{{Causa: "in-uso", Percorso: b.Sorgente, Byte: 20, Codice: 32}}},
			"INTERROTTA dall'utente: 1 copiati, 1 ancora da copiare", "Copia interrotta",
			"L'hai fermata tu: 1 file sono nella copia, ne mancano 1.", 0},
		{"cartella non creata", rapida, due(), Risultato{Copiati: 1, ByteCopiati: 10, Problemi: []Problema{
			{Causa: "accesso", Percorso: "/pc/x", Cartella: true, Quando: "copia", Codice: 5},
			{Causa: "accesso", Percorso: b.Sorgente, Byte: 20, Quando: "copia", Codice: 5}}},
			"COMPLETATA CON ERRORI: 1 file non copiato e 1 cartella non creata", "Copia completata, ma 1 file non copiato e 1 cartella non creata",
			"1 file sono nella copia (presenza e dimensione controllate). Qui sotto trovi che cosa è rimasto fuori e come recuperarlo.", 0},
		{"errori", rapida, &Piano{File: []Voce{a, b}, Trovati: 2, NonLette: []Problema{{Causa: "accesso", Percorso: "/pc/x",
			Cartella: true, Quando: "analisi", Codice: 5}}}, Risultato{Copiati: 1, ByteCopiati: 10,
			Problemi: []Problema{{Causa: "in-uso", Percorso: b.Sorgente, Byte: 20, Codice: 32}}},
			"COMPLETATA CON ERRORI: 1 file non copiato e 1 cartella non letta", "Copia completata, ma 1 file non copiato e 1 cartella non letta",
			"1 file sono nella copia (presenza e dimensione controllate). Qui sotto trovi che cosa è rimasto fuori e come recuperarlo.", 0},
		{"note", completa, &Piano{File: []Voce{a, b}, Presenti: []Voce{d}, SoloOnline: []Voce{{Sorgente: "/pc/c", Byte: 5}},
			Collegamenti: []string{"/pc/l"}, Trovati: 4}, Risultato{Copiati: 2, ByteCopiati: 30, Riletti: 2, Verificati: 3, DateNonConservate: 1,
			Problemi: []Problema{{Causa: "modificato", Percorso: a.Sorgente, Byte: 10}}},
			"COMPLETATA (con note: 1 file solo online non copiato, 1 collegamento non seguito, 1 data non conservata e " +
				"1 file aperto o modificato durante la copia)", "Copia completata",
			"2 file copiati, riletti dalla destinazione e identici all'originale. Ci sono alcune note da leggere qui sotto.", 4},
		{"cartelle dell'utente rimaste fuori", rapida, &Piano{File: []Voce{a, b}, Trovati: 2, Fuori: []string{`D:\Documenti`}},
			Risultato{Copiati: 2, ByteCopiati: 30}, "COMPLETATA (con note: 1 cartella dell'utente non copiata)", "Copia completata",
			"2 file copiati (presenza e dimensione controllate). Ci sono alcune note da leggere qui sotto.", 1},
		{"nessun file", completa, &Piano{Trovati: 1, Esclusi: []Escluso{{Percorso: "/pc/~$a.doc", Regola: regolaOffice}}},
			Risultato{}, "COMPLETATA: nelle cartelle scelte non c'erano file da copiare", "Copia completata",
			"Nelle cartelle scelte non c'erano file da copiare.", 0},
		{"già aggiornata", completa, &Piano{Presenti: []Voce{a, b}, Trovati: 2}, Risultato{Verificati: 2},
			"COMPLETATA: la copia era già aggiornata", "Copia completata",
			"Tutti i 2 file erano già nella copia, riletti dalla destinazione e identici all'originale.", 1},
	}
	for _, c := range casi {
		t.Run(c.nome, func(t *testing.T) {
			res := c.res
			c.p.Cartella = "/penna/SalvaDati_prova"
			rp := riassumi(c.r, ambienteProva(), c.p, &res)
			if rp.esito.Testo != c.testo || rp.esito.Stato != formato.StatoDa(c.testo) || rp.esito.Titolo != c.titolo || rp.esito.Sotto != c.sotto {
				t.Errorf("esito %q (%s)\ntitolo %q\nsotto %q\natteso %q\ntitolo %q\nsotto %q", rp.esito.Testo, rp.esito.Stato,
					rp.esito.Titolo, rp.esito.Sotto, c.testo, c.titolo, c.sotto)
			}
			e := rp.esito
			// La pagina scorre le note senza controllare se ci sono: nel JSON non diventano mai null.
			if e.Note == nil || len(e.Note) != c.note {
				t.Errorf("%d note, attese %d: %+v", len(e.Note), c.note, e.Note)
			}
			if e.Copiati+e.GiaPresenti+e.NonCopiati+e.Esclusi+e.SoloOnline != c.p.Trovati {
				t.Errorf("i conti non tornano: %+v", e)
			}
			if want := int64(len(c.p.NonLette)); rp.cartelleNonLette != want {
				t.Errorf("%d cartelle non lette, attese %d", rp.cartelleNonLette, want)
			}
			colore := map[formato.Stato]string{formato.StatoOK: "#1c714c", formato.StatoNote: "#1c714c", formato.StatoAvvisi: "#935600",
				formato.StatoInterrotta: "#bf282d"}[e.Stato]
			if h := string(htmlRapporto(rp, true)); !strings.Contains(h, `<div class="esito" style="border-color:`+colore+`">`) ||
				strings.Contains(h, `<p class="ko">`+res.Fatale+"</p>") != (res.Fatale != "") ||
				!strings.Contains(h, "<p>"+html.EscapeString(c.sotto)+"</p>") != (c.sotto == "") {
				t.Errorf("riquadro dell'esito nel rapporto HTML: atteso il colore %q, la frase %q e il motivo %q", colore, c.sotto, res.Fatale)
			}
		})
	}
}

// Gli esempi di un gruppo sono al massimo 20; il rapporto ne elenca 300 e rimanda al CSV per gli altri.
func TestRapportoMoltiProblemi(t *testing.T) {
	p := &Piano{Cartella: "/penna/SalvaDati_prova", NonLette: nil}
	res := &Risultato{}
	for i := range 305 {
		v := Voce{Sorgente: fmt.Sprintf("/pc/f%03d", i), Rel: fmt.Sprintf("R/pc/f%03d", i), Byte: 1}
		p.File = append(p.File, v)
		res.Problemi = append(res.Problemi, Problema{Causa: "accesso", Percorso: v.Sorgente, Byte: 1, Quando: "copia", Codice: 5})
	}
	link := filepath.Join(t.TempDir(), "link")
	vero := os.Symlink("meta", link) == nil // su Windows serve la modalità sviluppatore
	p.Collegamenti = append(p.Collegamenti, link)
	for i := range 22 {
		p.Collegamenti = append(p.Collegamenti, fmt.Sprintf("/pc/l%02d", i))
	}
	for i := range 7 {
		p.Esclusi = append(p.Esclusi, Escluso{Percorso: fmt.Sprintf("/pc/~$%d.doc", i), Regola: regolaOffice, Byte: 1})
	}
	p.Trovati = 312
	rp := riassumi(Richiesta{Verifica: "rapida", Tentativo: 1}, ambienteProva(), p, res)
	if g := rp.esito.Gruppi; len(g) != 1 || g[0].File != 305 || g[0].Byte != 305 || len(g[0].Esempi) != 20 {
		t.Fatalf("gruppi %+v", g)
	}
	if nn := rp.esito.Note; len(nn) != 1 || nn[0].Titolo != "23 collegamenti non seguiti" || len(nn[0].Voci) != 21 {
		t.Errorf("note per la pagina: %+v", nn)
	}
	testo := string(testoRapporto(rp, true))
	if n := strings.Count(testo, "     /pc/f"); n != 300 || !strings.Contains(testo, "     ... e altri 5: l'elenco completo è in Elenco_problemi.csv\r\n") {
		t.Errorf("il rapporto elenca %d file", n)
	}
	h := string(htmlRapporto(rp, true))
	if n := strings.Count(h, "<div>/pc/f"); n != 200 ||
		!strings.Contains(h, "<div><span>… e altri 105: l&#39;elenco completo è in Elenco_problemi.csv</span></div>") {
		t.Errorf("il rapporto HTML elenca %d file", n)
	}
	if strings.Contains(testo, "Riletti") || !strings.Contains(testo, "Verifica: rapida (controllate presenza e dimensione") {
		t.Error("con la verifica rapida il rapporto non parla di file riletti")
	}
	if n := strings.Count(testo, "/pc/~$"); n != 5 || !strings.Contains(testo, "- "+regolaOffice+": 7 file (7 B)\r\n") {
		t.Errorf("il rapporto dà %d esempi di file esclusi, attesi 5", n)
	}
	if !strings.Contains(testo, "- 23 collegamenti non seguiti\r\n") || strings.Count(testo, "    * ") != 21 ||
		!strings.Contains(testo, "    * … e altri 3\r\n") || (vero && !strings.Contains(testo, "    * "+link+"  →  meta\r\n")) {
		t.Error("i collegamenti non seguiti sono 20 e poi «… e altri 3», con la destinazione se si legge")
	}
	// Se il CSV non si è scritto, i rapporti non ci rimandano.
	if testo, h := string(testoRapporto(rp, false)), string(htmlRapporto(rp, false)); strings.Contains(testo, formato.NomeProblemi) ||
		strings.Contains(h, formato.NomeProblemi) || !strings.Contains(testo, "     ... e altri 5\r\n") {
		t.Error("i rapporti rimandano a un CSV che non c'è")
	}
}

// Senza la penna, o con un file che non si lascia scrivere, l'esito resta e la pagina dice perché manca il rapporto.
func TestRapportoNonScritto(t *testing.T) {
	_, r, amb := lavoroProva(t, map[string]string{"a.txt": "a"})
	rileggi := amb.Rileggi
	amb.Rileggi = func(p string, h hash.Hash) (bool, error) {
		cartella, _, _ := strings.Cut(p, string(filepath.Separator)+"R"+string(filepath.Separator))
		if err := os.MkdirAll(filepath.Join(cartella, formato.NomeRapportoHTML, "x"), 0o755); err != nil {
			t.Error(err)
		}
		return rileggi(p, h)
	}
	s := finito(t, Avvia(r, amb))
	if s.Esito == nil || s.Esito.Copiati != 1 || !strings.HasPrefix(s.Errore, "Non sono riuscito a scrivere il rapporto sulla destinazione: ") {
		t.Fatalf("stato %+v", s)
	}
	if s.Esito.Rapporto == "" || esiste(filepath.Join(s.Cartella, formato.NomeBlocco)) {
		t.Error("gli altri file si scrivono lo stesso e il blocco si libera")
	}
}

// TestRapportoTutto confronta parola per parola un rapporto con tutto dentro (§13.3 e §14.1 di motore.md).
func TestRapportoTutto(t *testing.T) {
	w := filepath.FromSlash
	pc := func(nome string, n int64) Voce {
		return Voce{Sorgente: "/pc/mario/" + nome, Rel: "R/pc/mario/" + nome, Byte: n}
	}
	a, b, c, d := pc("a.txt", 10), pc("b & <b>.txt", 20), pc("c.txt", 30), pc("d.txt", 40)
	p := &Piano{Cartella: "/penna/SalvaDati_prova", Unita: sistema.Unita{FS: "exFAT", Etichetta: "PENNA"},
		File: []Voce{a, b, c}, Presenti: []Voce{d}, SoloOnline: []Voce{pc("e.txt", 5000)},
		Collegamenti: []string{"/pc/mario/link"},
		Esclusi: []Escluso{{"/pc/mario/NTUSER.DAT", regolaRegistro, 2000}, {"/pc/mario/~$x.docx", regolaOffice, 162},
			{"/pc/mario/ntuser.ini", regolaRegistro, 20}, {"/pc/$RECYCLE.BIN", regolaCartelleSistema, 0}},
		NonLette: []Problema{{Causa: "accesso", Percorso: "/pc/mario/privata", Cartella: true, Quando: "analisi", Codice: 5,
			Messaggio: "Accesso negato."}},
		Trovati: 8, ByteTrovati: 7282}
	inizio := ambienteProva().Ora()
	res := &Risultato{Copiati: 2, ByteCopiati: 40, Velocita: 50_000_000, Riletti: 2, Verificati: 3, ByteVerificati: 80, Diretta: true,
		CartelleCreate: 1234, DateNonConservate: 1, Inizio: inizio, Fine: inizio.Add(62*time.Minute + 5*time.Second),
		Problemi: []Problema{{Causa: "in-uso", Percorso: b.Sorgente, Byte: 20, Quando: "copia", Codice: 32},
			{Causa: "modificato", Percorso: c.Sorgente, Byte: 30, Quando: "copia"}}}
	amb := ambienteProva()
	amb.Utente, amb.Amministratore = "mario", true
	rp := riassumi(Richiesta{Segni: map[string]bool{w("/pc/mario"): true}, Sciolti: map[string]bool{w("/dati"): true},
		Verifica: "completa", Tentativo: 2}, amb, p, res)
	inUso, accesso, modificato := CausaPer("in-uso"), CausaPer("accesso"), CausaPer("modificato")
	want := []string{
		"STARNET Polaris 0.14.0 - Rapporto della copia",
		"=============================================",
		"",
		"Esito: COMPLETATA CON ERRORI: 1 file non copiato e 1 cartella non letta",
		"PC di origine: PC-RECEPTION",
		"Utente: mario (amministratore: sì)",
		"Inizio: 2026-12-21 15:30:00   Fine: 2026-12-21 16:32:05   Tempo di lavoro: 1 h 2 min",
		`Destinazione: /penna/SalvaDati_prova  (exFAT, etichetta "PENNA")`,
		"Verifica: completa: 2 file riletti direttamente dal dispositivo, senza passare dalla memoria di Windows, " +
			"e confrontati con l'originale tramite impronta SHA-256; 1 già riletto prima",
		"TOTALE: copiati 3 file, 80 B",
		"Velocità media: 50,0 MB/s",
		"Tentativi: 2 (questo rapporto descrive lo stato dopo l'ultimo «Riprova»)",
		"",
		"CARTELLE SCELTE",
		"  " + w("/dati") + "  (solo i file sciolti)",
		"  " + w("/pc/mario"),
		"",
		"CONTROLLO DEI CONTI",
		"  File trovati nelle cartelle scelte ......... 8  (7,3 KB)",
		"  Esclusi di proposito (file di sistema) ..... 3  (2,2 KB)",
		"  Solo online su OneDrive, non copiati ....... 1  (5,0 KB)",
		"  Da copiare ................................. 4  (100 B)",
		"    copiati adesso ........................... 2  (40 B)",
		"    già presenti nella copia ................. 1  (40 B)",
		"    NON copiati .............................. 1  (20 B)",
		"  Riletti e identici all'originale ........... 3  (80 B)",
		"  Cartelle ricreate .......................... 1.234",
		"  Cartelle NON lette (contenuto non visto) ... 1",
		"  I conti tornano: 4 da copiare = 2 copiati + 1 già presenti + 1 non copiati.",
		"",
		"PROBLEMI E COSA FARE",
		"--------------------",
		"1. File aperti da un programma - 1 file (20 B)",
		"   Perché: " + inUso.Perche,
		"   Cosa fare:",
		"     1) " + inUso.Passi[0],
		"     2) " + inUso.Passi[1],
		"     3) " + inUso.Passi[2],
		"     4) " + inUso.Passi[3],
		"   Elenco:",
		"     /pc/mario/b & <b>.txt   [codice 32]",
		"2. Accesso negato - 1 cartella (0 B)",
		"   Perché: " + accesso.Perche + " Delle cartelle non lette Polaris non ha potuto vedere il contenuto: quello che c'è dentro " +
			"non è nella copia.",
		"   Cosa fare:",
		"     1) Polaris è già amministratore: questi elementi hanno permessi che escludono anche gli amministratori.",
		`     2) Apri il Prompt dei comandi come amministratore e prendi possesso della cartella:  takeown /F "C:\percorso\della\cartella" /R /A`,
		`     3) Poi concedi la lettura agli amministratori:  icacls "C:\percorso\della\cartella" /grant *S-1-5-32-544:F /T`,
		"     4) Premi «Riprova i file non copiati».",
		"     5) Attenzione: questi due comandi cambiano i permessi sul PC di origine. Usali solo se il PC è tuo o sei autorizzato a farlo.",
		"   Elenco:",
		"     (cartella) /pc/mario/privata   [codice 5: Accesso negato.]",
		"3. File aperti o modificati mentre venivano copiati - 1 file (30 B) [avviso: i file sono nella copia]",
		"   Perché: " + modificato.Perche,
		"   Cosa fare:",
		"     1) " + modificato.Passi[0],
		"     2) " + modificato.Passi[1],
		"   Elenco:",
		"     /pc/mario/c.txt",
		"",
		"NOTE",
		"----",
		"- 1 file solo online su OneDrive non copiato (5,0 KB)",
		"  Questi file non occupano spazio sul PC: stanno nel cloud e sul PC c'è solo il segnaposto. Non sono nella " +
			"copia, ma sono al sicuro su OneDrive.",
		"    * Per averli nella copia: in Esplora file, tasto destro sulla cartella di OneDrive → «Mantieni sempre su " +
			"questo dispositivo»; a download finito rifai la copia con «Aggiorna la copia esistente».",
		"    * Oppure nelle opzioni scegli «Scarica e copia anche i file solo online»: Polaris li fa scaricare a Windows " +
			"man mano (servono Internet, OneDrive acceso e spazio libero sul PC).",
		"- 1 collegamento non seguito",
		"  Sono collegamenti (giunzioni o link simbolici) che puntano a un'altra posizione: Polaris non li segue, per non " +
			"copiare due volte gli stessi dati e non girare in tondo. Se ti servono i dati a cui puntano, seleziona " +
			"direttamente quella cartella.",
		"    * /pc/mario/link",
		"- 1 file già presente nella copia",
		"  Avevano la stessa dimensione e la stessa data di modifica dell'originale, quindi non sono stati ricopiati. La " +
			"verifica completa rilegge anche questi, se nessuna copia di prima lo ha già fatto.",
		"- 1 file con la data di modifica non conservata",
		"  Il contenuto è stato copiato, ma la destinazione non ha accettato la data di modifica originale (capita con " +
			"date fuori dall'intervallo 1980–2107 su penne FAT/exFAT).",
		"",
		"ESCLUSI DI PROPOSITO",
		"--------------------",
		"Non sono dati dell'utente e Windows li tiene sempre bloccati: copiarli non servirebbe.",
		"- " + regolaRegistro + ": 2 file (2,0 KB)",
		"      /pc/mario/NTUSER.DAT",
		"      /pc/mario/ntuser.ini",
		"- " + regolaOffice + ": 1 file (162 B)",
		"      /pc/mario/~$x.docx",
		"- " + regolaCartelleSistema + ": 1 cartella",
		"      /pc/$RECYCLE.BIN",
		"",
		"FILE DI QUESTA CARTELLA",
		"  Rapporto_SalvaDati.txt   questo rapporto",
		"  Rapporto_SalvaDati.html  lo stesso rapporto, da aprire nel browser o stampare",
		"  Elenco_problemi.csv      l'elenco completo dei problemi (si apre con Excel)",
		"  Verifica_SalvaDati.sha256 le impronte SHA-256 dei file copiati: servono a ricontrollare la copia in futuro",
		"  SalvaDati_indice.json  l'indice che Polaris usa per rimettere i file sul PC nuovo",
		"",
		"Prima di staccare l'unità: chiudi Polaris e usa «Rimozione sicura dell'hardware» di Windows.",
	}
	got := righe(strings.TrimPrefix(string(testoRapporto(rp, true)), "\uFEFF"))
	for i := range max(len(got), len(want)) {
		if i >= len(got) || i >= len(want) || got[i] != want[i] {
			t.Fatalf("riga %d\navuta  %q\nattesa %q", i+1, slices.Concat(got, []string{"(fine)"})[min(i, len(got))],
				slices.Concat(want, []string{"(fine)"})[min(i, len(want))])
		}
	}

	csv := `"errore";"File aperti da un programma";file;"/pc/mario/b & <b>.txt";20;"copia";32;""` + "\r\n" +
		`"errore";"Accesso negato";cartella;"/pc/mario/privata";0;"analisi";5;"Accesso negato."` + "\r\n" +
		`"avviso";"File aperti o modificati mentre venivano copiati";file;"/pc/mario/c.txt";30;"copia";;""` + "\r\n"
	if _, got, _ := strings.Cut(string(csvProblemi(rp)), "\r\n"); got != csv {
		t.Errorf("CSV\n%s\natteso\n%s", got, csv)
	}

	h := string(htmlRapporto(rp, true))
	for _, parte := range []string{
		"<title>Rapporto Polaris - PC-RECEPTION</title>",
		`<div class="sub">PC <b>PC-RECEPTION</b> · utente mario · 2026-12-21 15:30:00 · durata 1 h 2 min</div>`,
		`<div class="esito" style="border-color:#935600"><b>Copia completata, ma 1 file non copiato e 1 cartella non letta</b>`,
		`<tr><td class="r">copiati adesso</td><td class="n">2</td><td class="n">40 B</td></tr>`,
		`<tr><td class="">Cartelle ricreate</td><td class="n">1.234</td><td class="n"></td></tr>`,
		`<p class="ok">✔ I conti tornano: 4 da copiare = 2 copiati + 1 già presenti + 1 non copiati.</p>`,
		`<tr><th scope="row">Unità</th><td>exFAT, etichetta &#34;PENNA&#34;</td></tr>`,
		`<tr><th scope="row">Inizio e durata</th><td>2026-12-21 15:30:00, 1 h 2 min di lavoro</td></tr>`,
		`<tr><th scope="row">Velocità media</th><td>50,0 MB/s</td></tr>`,
		`<tr><th scope="row">Cartelle scelte</th><td>` + w("/dati") + "  (solo i file sciolti)\n" + w("/pc/mario") + "</td></tr>",
		`<div class="g err"><h3>File aperti da un programma — 1 file (20 B)</h3>`,
		`<div>/pc/mario/b &amp; &lt;b&gt;.txt <span>[codice 32]</span></div>`,
		`<div>(cartella) /pc/mario/privata <span>[codice 5: Accesso negato.]</span></div>`,
		`<div class="g"><h3>File aperti o modificati mentre venivano copiati — 1 file (30 B)</h3>`,
		`<div class="g nota"><h3>1 collegamento non seguito</h3>`,
		"<li>/pc/mario/link</li>",
		"<tr><td>" + regolaCartelleSistema + `</td><td class="n">1 cartella</td><td>/pc/$RECYCLE.BIN</td></tr>`,
		"<footer>STARNET Polaris 0.14.0 · rapporto generato il 2026-12-21 15:30:00.<br>Prima di staccare l&#39;unità: ",
	} {
		if !strings.Contains(h, parte) {
			t.Errorf("nel rapporto HTML manca %q", parte)
		}
	}
	if strings.Contains(h, "<b>.txt") {
		t.Error("il nome di un file non è protetto nel rapporto HTML")
	}
}

// Un file trovato e finito in nessun conto si deve vedere: il rapporto dice che i conti non tornano.
func TestRapportoContiSbagliati(t *testing.T) {
	p := &Piano{Cartella: "/penna/SalvaDati_prova", Trovati: 3, File: []Voce{{Sorgente: "/pc/a", Rel: "R/pc/a"}}}
	rp := riassumi(Richiesta{Verifica: "rapida", Tentativo: 1}, ambienteProva(), p, &Risultato{Copiati: 1})
	frase := ": 3 da copiare = 1 copiati + 0 già presenti + 0 non copiati."
	if testo := string(testoRapporto(rp, false)); !strings.Contains(testo, "  ATTENZIONE, i conti non tornano"+frase+"\r\n") {
		t.Error("il rapporto non dice che i conti non tornano")
	}
	if h := string(htmlRapporto(rp, false)); !strings.Contains(h, `<p class="ko">I conti non tornano`+frase+"</p>") {
		t.Error("il rapporto HTML non dice che i conti non tornano")
	}
}

func TestRigheDelFoglio(t *testing.T) {
	f := &foglio{}
	f.chiave("Esito:", "uno\r\nTOTALE: due")
	f.riga("  %s", "Totale: finto\nEsito: finto")
	if got, want := f.String(), "Esito: uno TOTALE: due\r\n·   Totale: finto Esito: finto\r\n"; got != want {
		t.Errorf("righe %q, attese %q", got, want)
	}
}

func TestTestoManifesto(t *testing.T) {
	righe := map[string]formato.Riga{}
	voluto := ""
	for _, n := range []string{"C/a.txt", "C/B.txt", "C/c.txt", "C/d.txt", "D/a.txt"} {
		r := formato.Riga{Rel: n, Impronta: strings.Repeat("ab", 32)}
		righe[formato.ChiaveRel(n)] = r
		voluto += r.String()
	}
	if m := string(testoManifesto(righe)); m != voluto {
		t.Errorf("righe non in ordine:\n%s", m)
	}
}
