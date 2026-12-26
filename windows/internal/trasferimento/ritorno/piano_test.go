package ritorno

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// pcFinto è un PC nuovo con le cartelle note in una cartella temporanea, su un disco C: con molto spazio. La copia sta
// su una penna exFAT.
func pcFinto(t *testing.T) (AmbienteR, Destinazioni) {
	t.Helper()
	casa := filepath.Join(t.TempDir(), "mario.rossi")
	d := Destinazioni{Profilo: casa, Note: map[string]string{}}
	for _, n := range note {
		d.Note[n] = filepath.Join(casa, n)
		if err := os.MkdirAll(d.Note[n], 0o777); err != nil {
			t.Fatal(err)
		}
	}
	return AmbienteR{
		PC:  "PC-NUOVO",
		Ora: time.Now,
		InfoUnita: func(p string) (sistema.Unita, error) {
			switch {
			case strings.Contains(p, "SalvaDati_"):
				return sistema.Unita{Radice: `E:\`, Tipo: "rimovibile", FS: "exFAT"}, nil
			case strings.HasPrefix(p, `D:\`):
				return sistema.Unita{Radice: `D:\`, Tipo: "fisso", FS: "NTFS", Libero: 400e9, Totale: 500e9}, nil
			case strings.HasPrefix(p, `F:\`):
				return sistema.Unita{Radice: `F:\`, Tipo: "rimovibile", FS: "NTFS", Libero: 400e9, Totale: 500e9}, nil
			}
			return sistema.Unita{Radice: `C:\`, Tipo: "fisso", FS: "NTFS", Libero: 400e9, Totale: 500e9, Sistema: true}, nil
		},
		ServerRisponde: func(string, time.Duration) bool { return true },
		Giunzione:      func(string) bool { return false },
	}, d
}

// contenutoFinto è una copia sulla penna con gli elementi dati.
func contenutoFinto(e ...Elemento) *Contenuto {
	c := &Contenuto{Copia: formato.Copia{Percorso: `E:\SalvaDati_PC`}, Elementi: e}
	for _, x := range e {
		if x.Profilo != "" && !slices.Contains(c.Profili, x.Profilo) {
			c.Profili = append(c.Profili, x.Profilo)
		}
	}
	return c
}

// deiMieiDocumenti è un elemento della cartella Documenti di mario.
func deiMieiDocumenti(resto string) Elemento {
	return Elemento{Rel: "C/Users/mario/Documents/" + resto, Byte: 3, Modifica: ieri, Profilo: "mario", Nota: "Documents",
		Gruppo: "profilo", Resto: resto, Origine: `C:\Users\mario\Documents\` + strings.ReplaceAll(resto, "/", `\`)}
}

var ieri = time.Date(2026, 12, 21, 10, 0, 0, 0, time.UTC)

func pianifica(t *testing.T, c *Contenuto, s Scelte, d Destinazioni, amb AmbienteR) *PianoRitorno {
	t.Helper()
	p, err := Pianifica(c, s, d, amb)
	if err != nil {
		t.Fatal(err)
	}
	if len(p.Azioni) != len(c.Elementi) {
		t.Fatalf("%d azioni per %d file: ogni file deve averne una", len(p.Azioni), len(c.Elementi))
	}
	return p
}

// controllaDest confronta dove va ogni file, a partire dal profilo del PC nuovo; «- regola» per quelli esclusi.
func controllaDest(t *testing.T, p *PianoRitorno, casa string, voluti map[string]string) {
	t.Helper()
	visti := map[string]bool{}
	for _, a := range p.Azioni {
		dove := strings.TrimPrefix(filepath.ToSlash(strings.TrimPrefix(a.Dest, casa)), "/")
		if a.Escluso != "" {
			if dove = "- " + a.Escluso; a.Dest != "" {
				t.Errorf("%s: escluso, ma con la destinazione %s", a.Elemento.Rel, a.Dest)
			}
		}
		visti[a.Elemento.Rel] = true
		if v, ok := voluti[a.Elemento.Rel]; !ok || dove != v {
			t.Errorf("%s\n   va in %q\nvoluto %q", a.Elemento.Rel, dove, v)
		}
	}
	for rel := range voluti {
		if !visti[rel] {
			t.Errorf("%s: manca nel piano", rel)
		}
	}
}

var copiaDiVega = map[string]string{
	formato.NomeRapporto: rapportoVega + "Esito: COMPLETATA\r\n",

	"C/Users/mario/Desktop/a.txt":                   "a",
	"C/Users/mario/Documents/b.pdf":                 "bb",
	"C/Users/mario/Documents/Lavoro/c.docx":         "ccc",
	"C/Users/mario/Documents/File di Outlook/d.pst": "posta",
	"C/Users/mario/AppData/Local/e.pst":             "posta",
	"C/Users/mario/AppData/Roaming/f.ini":           "programma",
	"C/Users/mario/OneDrive/g.txt":                  "nel cloud",
	"C/Users/mario/OneDrive - Studio/h.txt":         "nel cloud",
	"C/Users/mario/Progetti/x.txt":                  "progetto",
	"C/Users/mario/NTUSER.DAT":                      "registro",
	"C/Users/mario/Pictures/desktop.ini":            "aspetto",
	"C/Users/mario/Pictures/Gita/desktop.ini":       "aspetto",
	"C/Users/anna/Documents/i.txt":                  "di un altro",
	"C/Users/Public/Documents/l.txt":                "di tutti",
	"D/Dati/y.txt":                                  "fuori",
	"Rete/server/dati/m.txt":                        "in rete",
}

func TestPianifica(t *testing.T) {
	c, err := Leggi(t.Context(), copiaFinta(t, copiaDiVega))
	if err != nil {
		t.Fatal(err)
	}
	amb, d := pcFinto(t)
	p := pianifica(t, c, Scelte{Profilo: "mario"}, d, amb)
	senzaOpzioni := map[string]string{
		"C/Users/mario/Desktop/a.txt":                   "Desktop/a.txt",
		"C/Users/mario/Documents/b.pdf":                 "Documents/b.pdf",
		"C/Users/mario/Documents/Lavoro/c.docx":         "Documents/Lavoro/c.docx",
		"C/Users/mario/Documents/File di Outlook/d.pst": "Documents/File di Outlook/d.pst",
		"C/Users/mario/AppData/Local/e.pst":             "Documents/File di Outlook/e.pst",
		"C/Users/mario/AppData/Roaming/f.ini":           "- AppData del vecchio profilo",
		"C/Users/mario/OneDrive/g.txt":                  "- vecchia cartella OneDrive",
		"C/Users/mario/OneDrive - Studio/h.txt":         "- vecchia cartella OneDrive",
		"C/Users/mario/Progetti/x.txt":                  "Progetti/x.txt",
		"C/Users/mario/NTUSER.DAT":                      "- registro di Windows del vecchio profilo",
		"C/Users/mario/Pictures/desktop.ini":            "- aspetto della cartella: resta quello del PC nuovo",
		"C/Users/mario/Pictures/Gita/desktop.ini":       "Pictures/Gita/desktop.ini",
		"C/Users/anna/Documents/i.txt":                  "- profilo di un altro utente",
		"C/Users/Public/Documents/l.txt":                "Dati dal PC vecchio/Pubblica/Documents/l.txt",
		"D/Dati/y.txt":                                  "Dati dal PC vecchio/D/Dati/y.txt",
		"Rete/server/dati/m.txt":                        "Dati dal PC vecchio/Rete/server/dati/m.txt",
	}
	controllaDest(t, p, d.Profilo, senzaOpzioni)
	if p.Dati != filepath.Join(d.Profilo, "Dati dal PC vecchio") || len(p.Domande) != 0 {
		t.Errorf("Dati %q, domande %q", p.Dati, p.Domande)
	}

	// Le destinazioni nell'ordine delle cartelle note, poi il profilo, la posta e i dati messi da parte.
	var dove []string
	per := map[string]Riepilogo{}
	for _, r := range p.Riepiloghi {
		dove = append(dove, r.Dest)
		per[r.Dest] = r
	}
	posta := filepath.Join(d.Note["Documents"], "File di Outlook")
	if voluto := []string{d.Note["Desktop"], d.Note["Documents"], d.Note["Pictures"], d.Profilo, posta, p.Dati}; !slices.Equal(dove, voluto) {
		t.Errorf("riepiloghi %q\nvoluti %q", dove, voluto)
	}
	if r := per[d.Note["Documents"]]; r.File != 2 || r.Byte != 5 || r.Presenti != 0 || r.Conflitti != 0 || r.Esclusi != 0 ||
		r.Libero != 400e9 || r.Margine != 25e9 || !r.Basta {
		t.Errorf("riepilogo di Documenti: %+v", r)
	}
	if r := per[d.Note["Pictures"]]; r.File != 1 || r.Esclusi != 1 {
		t.Errorf("riepilogo di Immagini: %+v", r)
	}
	regole := map[string]int64{}
	for _, e := range p.Esclusi {
		regole[e.Regola] = e.File
	}
	if len(regole) != 5 || p.Esclusi[0].Regola != "vecchia cartella OneDrive" || regole["vecchia cartella OneDrive"] != 2 || regole["profilo di un altro utente"] != 1 {
		t.Errorf("esclusi per regola: %v", regole)
	}

	// Con le opzioni AppData e la vecchia OneDrive si mettono da parte, mai nelle cartelle dei programmi.
	conOpzioni := pianifica(t, c, Scelte{Profilo: "anna", AppData: true, VecchiaOneDrive: true}, d, amb)
	for _, a := range conOpzioni.Azioni {
		if a.Elemento.Profilo == "mario" && a.Dest != "" {
			t.Errorf("scelta anna, ma %s torna", a.Elemento.Rel)
		}
	}
	conOpzioni = pianifica(t, c, Scelte{Profilo: "mario", AppData: true, VecchiaOneDrive: true}, d, amb)
	senzaOpzioni["C/Users/mario/AppData/Roaming/f.ini"] = "Dati dal PC vecchio/AppData (solo da consultare)/Roaming/f.ini"
	senzaOpzioni["C/Users/mario/OneDrive/g.txt"] = "Dati dal PC vecchio/OneDrive/g.txt"
	senzaOpzioni["C/Users/mario/OneDrive - Studio/h.txt"] = "Dati dal PC vecchio/OneDrive - Studio/h.txt"
	controllaDest(t, conOpzioni, d.Profilo, senzaOpzioni)

	if _, err := Pianifica(c, Scelte{Profilo: "luigi"}, d, amb); err == nil {
		t.Error("profilo che nella copia non c'è: nessun errore")
	}
}

// Di quello che la copia ha perso conta solo quello che il ritorno avrebbe rimesso.
func TestPianificaMancanti(t *testing.T) {
	amb, d := pcFinto(t)
	di := func(profilo, gruppo, nota, resto string) Elemento {
		return Elemento{Rel: profilo + "/" + gruppo + "/" + resto, Profilo: profilo, Gruppo: gruppo, Nota: nota, Resto: resto}
	}
	c := contenutoFinto(deiMieiDocumenti("a.txt"))
	c.Mancanti = []Elemento{di("mario", "profilo", "Documents", "b.txt"), di("anna", "profilo", "Documents", "c.txt"),
		di("mario", "appdata", "", "Roaming/d.ini"), di("mario", "profilo", "Documents", "~$e.docx"), di("mario", "pst", "", "f.pst")}
	mancanti := func(s Scelte) (rel []string) {
		p := pianifica(t, c, s, d, amb)
		for _, e := range p.Mancanti {
			rel = append(rel, e.Rel)
		}
		return rel
	}
	if m := mancanti(Scelte{Profilo: "mario"}); !slices.Equal(m, []string{"mario/profilo/b.txt", "mario/pst/f.pst"}) {
		t.Errorf("mancanti %q", m)
	}
	if m := mancanti(Scelte{Profilo: "mario", AppData: true}); len(m) != 3 {
		t.Errorf("con AppData messa da parte, mancanti %q", m)
	}
	d.Note["Documents"] = filepath.Join(d.Profilo, "OneDrive", "Documenti") // la domanda aperta non li nasconde
	if m := mancanti(Scelte{Profilo: "mario"}); len(m) != 2 {
		t.Errorf("con una domanda aperta, mancanti %q", m)
	}
}

// I collegamenti restano nella copia, e il piano lo dice.
func TestPianificaCollegamenti(t *testing.T) {
	amb, d := pcFinto(t)
	link, diAnna, aMeta := deiMieiDocumenti("link"), deiMieiDocumenti("di anna"), deiMieiDocumenti("b.txt.polaris-parziale")
	link.Escluso, diAnna.Escluso, diAnna.Profilo, diAnna.Rel, aMeta.Escluso = regolaCollegamento, regolaCollegamento, "anna", "anna", regolaParziale
	p := pianifica(t, contenutoFinto(deiMieiDocumenti("a.txt"), link, diAnna, aMeta), Scelte{Profilo: "mario"}, d, amb)
	controllaDest(t, p, d.Profilo, map[string]string{"C/Users/mario/Documents/a.txt": "Documents/a.txt",
		"C/Users/mario/Documents/link":                   "- collegamento, che il ritorno non segue",
		"C/Users/mario/Documents/b.txt.polaris-parziale": "- file rimasto a metà", "anna": "- profilo di un altro utente"})
}

// Windows mette in ogni profilo dei collegamenti nascosti con i nomi di una volta: portano altrove, anche in AppData. Una
// cartella della copia con lo stesso nome ne prende un altro.
func TestPianificaGiunzioni(t *testing.T) {
	amb, d := pcFinto(t)
	guardate := map[string]int{}
	nascoste := map[string]bool{filepath.Join(d.Note["Documents"], "Immagini"): true, filepath.Join(d.Profilo, "Menu Avvio"): true,
		filepath.Join(d.Profilo, "Menu Avvio (dal PC vecchio)"): true}
	amb.Giunzione = func(p string) bool {
		guardate[p]++
		return nascoste[p]
	}
	menu := Elemento{Rel: "m", Profilo: "mario", Gruppo: "profilo", Resto: "Menu Avvio/Programs/Startup/x.lnk", Modifica: ieri}
	desktop := Elemento{Rel: "d", Profilo: "mario", Gruppo: "profilo", Nota: "Desktop", Resto: "Immagini/e.jpg", Modifica: ieri}
	c := contenutoFinto(deiMieiDocumenti("Immagini/a.jpg"), deiMieiDocumenti("Immagini/2020/b.jpg"), deiMieiDocumenti("Immagini/2020/<c>.jpg"),
		deiMieiDocumenti("Lavoro/Immagini/d.jpg"), menu, desktop)
	vuota := deiMieiDocumenti("Immagini/Vuota")
	c.Vuote = []Elemento{vuota}
	p := pianifica(t, c, Scelte{Profilo: "mario"}, d, amb)
	controllaDest(t, p, d.Profilo, map[string]string{
		"C/Users/mario/Documents/Immagini/a.jpg":        "Documents/Immagini (dal PC vecchio)/a.jpg",
		"C/Users/mario/Documents/Immagini/2020/b.jpg":   "Documents/Immagini (dal PC vecchio)/2020/b.jpg",
		"C/Users/mario/Documents/Immagini/2020/<c>.jpg": "Documents/Immagini (dal PC vecchio)/2020/_c_.jpg",
		"C/Users/mario/Documents/Lavoro/Immagini/d.jpg": "Documents/Lavoro/Immagini/d.jpg",
		"m": "Menu Avvio (dal PC vecchio 2)/Programs/Startup/x.lnk",
		"d": "Desktop/Immagini/e.jpg",
	})
	if len(p.Vuote) != 1 || p.Vuote[0].Dest != filepath.Join(d.Note["Documents"], "Immagini (dal PC vecchio)", "Vuota") {
		t.Errorf("cartelle vuote %+v", p.Vuote)
	}
	note := []string{notaGiunzione, notaGiunzione, notaNome + ", " + notaGiunzione, "", notaGiunzione, ""}
	for i, a := range p.Azioni {
		if a.Nota != note[i] {
			t.Errorf("%s: nota %q, voluta %q", a.Elemento.Rel, a.Nota, note[i])
		}
	}
	if len(p.Esempi) != 4 || p.Esempi[0] != (Esempio{"C/Users/mario/Documents/Immagini/a.jpg", p.Azioni[0].Dest, "c'è già un collegamento di Windows"}) {
		t.Errorf("esempi %+v", p.Esempi)
	}
	for p, n := range guardate {
		if n != 1 {
			t.Errorf("%s guardata %d volte: le cartelle con migliaia di file si guardano una volta sola", filepath.Base(p), n)
		}
	}
}

func TestPianificaISO(t *testing.T) {
	amb, d := pcFinto(t)
	c, err := Leggi(t.Context(), copiaFinta(t, map[string]string{
		formato.NomeRapporto: rapportoISO + "Esito: COMPLETATA\r\n",
		"mario/Preferiti browser/Chrome - Default/Bookmarks": "a",
		"mario/Posta/Outlook - firme/Mario.htm":              "b",
		"mario/Posta/Thunderbird/profiles.ini":               "c",
		"mario/Note adesive/plum.sqlite":                     "d",
		"Partizione sda3/Foto/n.jpg":                         "e",
		"nota del tecnico.txt":                               "f",
	}))
	if err != nil {
		t.Fatal(err)
	}
	controllaDest(t, pianifica(t, c, Scelte{Profilo: "mario"}, d, amb), d.Profilo, map[string]string{
		"mario/Preferiti browser/Chrome - Default/Bookmarks": "Dati dal PC vecchio/Preferiti dei browser/Chrome - Default/Bookmarks",
		"mario/Posta/Outlook - firme/Mario.htm":              "Dati dal PC vecchio/Firme di Outlook/Mario.htm",
		"mario/Posta/Thunderbird/profiles.ini":               "Dati dal PC vecchio/Thunderbird/profiles.ini",
		"mario/Note adesive/plum.sqlite":                     "Dati dal PC vecchio/Note adesive/plum.sqlite",
		"Partizione sda3/Foto/n.jpg":                         "Dati dal PC vecchio/Partizione sda3/Foto/n.jpg",
		"nota del tecnico.txt":                               "Dati dal PC vecchio/nota del tecnico.txt",
	})
}

func TestPianificaOneDrive(t *testing.T) {
	amb, d := pcFinto(t)
	cloud := filepath.Join(d.Profilo, "OneDrive - Studio")
	d.Note["Documents"] = filepath.Join(cloud, "Documenti")
	c := contenutoFinto(deiMieiDocumenti("a.txt"), deiMieiDocumenti("Lavoro/b.txt"), deiMieiDocumenti("desktop.ini"),
		Elemento{Rel: "p", Profilo: "mario", Gruppo: "pst", Resto: "posta.pst", Modifica: ieri},
		Elemento{Rel: "d", Profilo: "mario", Gruppo: "profilo", Nota: "Desktop", Resto: "d.txt", Modifica: ieri})
	posta := "File di Outlook (dal PC vecchio)/posta.pst" // Outlook non lavora bene con i .pst nel cloud

	p := pianifica(t, c, Scelte{Profilo: "mario"}, d, amb)
	if !slices.Equal(p.Domande, []string{"onedrive"}) || p.OneDrive != (Quanti{3, 9}) || p.Server != (Quanti{}) {
		t.Errorf("domande %q, in OneDrive %+v, sul server %+v", p.Domande, p.OneDrive, p.Server)
	}
	controllaDest(t, p, d.Profilo, map[string]string{"C/Users/mario/Documents/a.txt": "- manca una scelta: OneDrive",
		"C/Users/mario/Documents/desktop.ini":  "- manca una scelta: OneDrive",
		"C/Users/mario/Documents/Lavoro/b.txt": "- manca una scelta: OneDrive", "p": posta, "d": "Desktop/d.txt"})

	p = pianifica(t, c, Scelte{Profilo: "mario", OneDrive: "dati"}, d, amb)
	if len(p.Domande) != 0 || p.OneDrive != (Quanti{3, 9}) {
		t.Errorf("dopo la scelta: domande %q, in OneDrive %+v", p.Domande, p.OneDrive)
	}
	controllaDest(t, p, d.Profilo, map[string]string{
		"C/Users/mario/Documents/a.txt":        "Dati dal PC vecchio/Documenti/a.txt",
		"C/Users/mario/Documents/desktop.ini":  "Dati dal PC vecchio/Documenti/desktop.ini",
		"C/Users/mario/Documents/Lavoro/b.txt": "Dati dal PC vecchio/Documenti/Lavoro/b.txt", "p": posta, "d": "Desktop/d.txt"})

	p = pianifica(t, c, Scelte{Profilo: "mario", OneDrive: "onedrive"}, d, amb)
	controllaDest(t, p, d.Profilo, map[string]string{
		"C/Users/mario/Documents/a.txt":        "OneDrive - Studio/Documenti/a.txt",
		"C/Users/mario/Documents/desktop.ini":  "- aspetto della cartella: resta quello del PC nuovo",
		"C/Users/mario/Documents/Lavoro/b.txt": "OneDrive - Studio/Documenti/Lavoro/b.txt", "p": posta, "d": "Desktop/d.txt"})

	// Una cartella che torna dov'era non riguarda OneDrive, nemmeno se il suo nome la assegnava a Documenti.
	lavoro := Elemento{Rel: "D/Lavoro/x.txt", Gruppo: "fuori", Radice: `D:\Lavoro`, Resto: "x.txt", Origine: `D:\Lavoro\x.txt`}
	p = pianifica(t, contenutoFinto(lavoro), Scelte{Assegnate: map[string]string{`D:\Lavoro`: "Documents"},
		InOriginale: []string{`D:\Lavoro`}}, d, amb)
	if len(p.Domande) != 0 || p.OneDrive != (Quanti{}) || p.Azioni[0].Dest != `D:\Lavoro\x.txt` {
		t.Errorf("cartella che torna dov'era: domande %q, in OneDrive %+v, va in %q", p.Domande, p.OneDrive, p.Azioni[0].Dest)
	}

	// OneDrive fuori dal profilo, detto solo dalla variabile di Windows.
	fuori := t.TempDir()
	d.OneDrive, d.Note["Documents"] = []string{fuori}, filepath.Join(fuori, "Documenti")
	if p := pianifica(t, c, Scelte{Profilo: "mario"}, d, amb); !slices.Equal(p.Domande, []string{"onedrive"}) {
		t.Errorf("OneDrive fuori dal profilo: domande %q", p.Domande)
	}
	// Una cartella accanto, con un nome simile, non è OneDrive.
	d.Note["Documents"] = fuori + " vecchio"
	if p := pianifica(t, c, Scelte{Profilo: "mario"}, d, amb); len(p.Domande) != 0 {
		t.Errorf("cartella accanto a OneDrive: domande %q", p.Domande)
	}
}

func TestPianificaServer(t *testing.T) {
	amb, d := pcFinto(t)
	d.Note["Documents"], d.Note["Desktop"], d.Note["Music"] = `\\server\utenti\mario\Documenti`, `Z:\mario\Desktop`, ""
	d.Note["Pictures"] = `\\server\utenti\mario\Immagini`
	vera := amb.InfoUnita
	amb.InfoUnita = func(p string) (sistema.Unita, error) {
		if strings.HasPrefix(p, `Z:\`) {
			return sistema.Unita{Radice: `Z:\`, Tipo: "rete", Libero: 400e9, Totale: 500e9}, nil
		}
		if strings.HasPrefix(p, `\\`) {
			return sistema.Unita{}, os.ErrPermission // il server risponde, ma non dice quanto spazio ha
		}
		return vera(p)
	}
	var chieste []string
	risponde := true
	amb.ServerRisponde = func(p string, attesa time.Duration) bool {
		chieste = append(chieste, p)
		return risponde || !strings.HasPrefix(p, `\\`) && !strings.HasPrefix(p, `Z:\`)
	}
	c := contenutoFinto(deiMieiDocumenti("a.txt"), deiMieiDocumenti("b.txt"),
		Elemento{Rel: "d", Profilo: "mario", Gruppo: "profilo", Nota: "Desktop", Resto: "d.txt", Modifica: ieri},
		Elemento{Rel: "m", Profilo: "mario", Gruppo: "profilo", Nota: "Music", Resto: "m.mp3", Modifica: ieri},
		Elemento{Rel: "p", Profilo: "mario", Gruppo: "pst", Resto: "posta.pst", Modifica: ieri})
	posta := "File di Outlook (dal PC vecchio)/posta.pst"
	inDati := map[string]string{"C/Users/mario/Documents/a.txt": "Dati dal PC vecchio/Documenti/a.txt",
		"C/Users/mario/Documents/b.txt": "Dati dal PC vecchio/Documenti/b.txt",
		"d":                             "Dati dal PC vecchio/Desktop/d.txt", "m": "Dati dal PC vecchio/Musica/m.mp3", "p": posta}

	p := pianifica(t, c, Scelte{Profilo: "mario"}, d, amb)
	if !slices.Equal(p.Domande, []string{"server"}) || p.Server != (Quanti{3, 6}) {
		t.Errorf("il server risponde: domande %q, sul server %+v", p.Domande, p.Server)
	}
	senzaMusica := "Windows non dice dov'è la cartella Musica: i suoi file vanno in «Dati dal PC vecchio»."
	if !slices.Equal(p.Avvisi, []string{senzaMusica}) {
		t.Errorf("il server risponde: avvisi %q", p.Avvisi)
	}
	volte := map[string]int{}
	for _, p := range chieste {
		volte[p]++
	}
	if volte[`\\server\utenti\`] != 1 || volte[`Z:\`] != 1 {
		t.Errorf("chiesto se rispondono %q: una volta per disco o condivisione", chieste)
	}
	p = pianifica(t, c, Scelte{Profilo: "mario", Server: "server"}, d, amb)
	dest := map[string]string{}
	for _, a := range p.Azioni {
		dest[a.Elemento.Rel] = a.Dest
	}
	if dest["C/Users/mario/Documents/a.txt"] != `\\server\utenti\mario\Documenti\a.txt` || dest["d"] != `Z:\mario\Desktop\d.txt` ||
		dest["p"] != filepath.Join(d.Profilo, filepath.FromSlash(posta)) { // Outlook non lavora bene con i .pst in rete
		t.Errorf("scelto il server: %q", dest)
	}
	controllaDest(t, pianifica(t, c, Scelte{Profilo: "mario", Server: "dati"}, d, amb), d.Profilo, inDati)

	// Se il server non risponde non si chiede niente, nemmeno se prima era stato scelto.
	risponde = false
	for _, scelta := range []string{"", "server"} {
		p := pianifica(t, c, Scelte{Profilo: "mario", Server: scelta}, d, amb)
		if len(p.Domande) != 0 {
			t.Errorf("server spento, scelta %q: domande %q", scelta, p.Domande)
		}
		if voluti := []string{
			`La cartella Documenti è in \\server\utenti\mario\Documenti, che non risponde: i suoi file vanno in «Dati dal PC vecchio».`,
			`La cartella Desktop è in Z:\mario\Desktop, che non risponde: i suoi file vanno in «Dati dal PC vecchio».`,
			senzaMusica}; !slices.Equal(p.Avvisi, voluti) {
			t.Errorf("server spento: avvisi %q", p.Avvisi)
		}
		controllaDest(t, p, d.Profilo, inDati)
	}
}

func TestPianificaFuori(t *testing.T) {
	amb, d := pcFinto(t)
	fuori := func(radice, resto string) Elemento {
		o := unisci(radice, strings.ReplaceAll(resto, "/", `\`), `\`)
		return Elemento{Rel: formato.RelNellaCopia(o), Gruppo: "fuori", Radice: radice, Resto: resto, Origine: o, Modifica: ieri}
	}
	posta := fuori(`D:\Posta`, "2020/archivio.pst")
	posta.Gruppo, posta.Resto = "pst", "archivio.pst"
	c := contenutoFinto(fuori(`D:\Documenti`, "x/a.txt"), fuori(`D:\Documenti`, "desktop.ini"), fuori(`D:\Lavoro`, "b.txt"), fuori(`F:\Penna`, "c.txt"),
		fuori(`E:\Sulla penna`, "d.txt"), fuori(`C:\Windows`, "e.txt"), posta, fuori(`C:\Programmi`, "g.txt"),
		fuori(`C:\Documents and Settings\mario`, "h.txt"), fuori(`C:\$SysReset`, "i.txt"), fuori(`D:\Ufficio\Nascosta\Dati`, "l.txt"))
	amb.Giunzione = func(p string) bool { return p == `D:\Ufficio\Nascosta` }
	vera := amb.InfoUnita
	amb.InfoUnita = func(p string) (sistema.Unita, error) {
		if strings.HasPrefix(p, `E:\`) {
			return sistema.Unita{Radice: `E:\`, Tipo: "fisso"}, nil // la copia sta su un disco esterno, che Windows dice fisso
		}
		if p == "" {
			return sistema.Unita{Radice: `D:\`, Tipo: "fisso"}, nil
		}
		return vera(p)
	}
	// Un indice messo ad arte non porta fuori dalle cartelle dichiarate, e una radice vuota non è un posto.
	storta := fuori(`D:\Dati`, "f.txt")
	storta.Rel, storta.Radice, storta.Origine = "storta", `D:\Dati\..\Windows`, `D:\Dati\..\Windows\f.txt`
	c.Elementi = append(c.Elementi, storta, Elemento{Rel: "a mano.txt", Gruppo: "fuori", Resto: "a mano.txt", Modifica: ieri})
	c.Elementi = append(c.Elementi, fuori(`D:\`, "sciolto.txt"), fuori(`C:\`, "sciolto.txt"))
	tutte := []string{"", `D:\`, `C:\`, `D:\Dati\..\Windows`, `D:\Documenti`, `D:\Lavoro`, `D:\Posta`, `F:\Penna`, `E:\Sulla penna`, `C:\Windows`,
		`C:\Programmi`, `C:\Documents and Settings\mario`, `C:\$SysReset`, `D:\Ufficio\Nascosta\Dati`}
	voluti := map[string]string{
		"D/Documenti/x/a.txt":       `D:\Documenti\x\a.txt`,
		"D/Documenti/desktop.ini":   `D:\Documenti\desktop.ini`,
		"D/Lavoro/b.txt":            `D:\Lavoro\b.txt`,
		"D/Posta/2020/archivio.pst": `D:\Posta\2020\archivio.pst`,
		// Una penna, il disco della copia e le cartelle di Windows no: i file si mettono da parte.
		"F/Penna/c.txt":                        "Dati dal PC vecchio/F/Penna/c.txt",
		"E/Sulla penna/d.txt":                  "Dati dal PC vecchio/E/Sulla penna/d.txt",
		"C/Windows/e.txt":                      "Dati dal PC vecchio/C/Windows/e.txt",
		"storta":                               "Dati dal PC vecchio/D/Dati/_/Windows/f.txt",
		"a mano.txt":                           "Dati dal PC vecchio/a mano.txt",
		"D/sciolto.txt":                        `D:\sciolto.txt`,
		"C/sciolto.txt":                        "Dati dal PC vecchio/C/sciolto.txt", // lì solo un amministratore crea file
		"C/Programmi/g.txt":                    "Dati dal PC vecchio/C/Programmi/g.txt",
		"C/Documents and Settings/mario/h.txt": "Dati dal PC vecchio/C/Documents and Settings/mario/h.txt",
		"C/$SysReset/i.txt":                    "Dati dal PC vecchio/C/$SysReset/i.txt",
		"D/Ufficio/Nascosta/Dati/l.txt":        "Dati dal PC vecchio/D/Ufficio/Nascosta/Dati/l.txt",
	}
	controllaDest(t, pianifica(t, c, Scelte{InOriginale: tutte}, d, amb), d.Profilo, voluti)

	assegnate := map[string]string{`D:\Documenti`: "Documents", `D:\Lavoro`: "una cartella che non c'è"}
	voluti = map[string]string{
		"D/Documenti/x/a.txt":                  "Documents/x/a.txt",
		"D/Documenti/desktop.ini":              "- aspetto della cartella: resta quello del PC nuovo",
		"D/Lavoro/b.txt":                       "Dati dal PC vecchio/D/Lavoro/b.txt",
		"D/Posta/2020/archivio.pst":            "Documents/File di Outlook/archivio.pst",
		"F/Penna/c.txt":                        "Dati dal PC vecchio/F/Penna/c.txt",
		"E/Sulla penna/d.txt":                  "Dati dal PC vecchio/E/Sulla penna/d.txt",
		"C/Windows/e.txt":                      "Dati dal PC vecchio/C/Windows/e.txt",
		"storta":                               "Dati dal PC vecchio/D/Dati/_/Windows/f.txt",
		"a mano.txt":                           "Dati dal PC vecchio/a mano.txt",
		"D/sciolto.txt":                        "Dati dal PC vecchio/D/sciolto.txt",
		"C/sciolto.txt":                        "Dati dal PC vecchio/C/sciolto.txt",
		"C/Programmi/g.txt":                    "Dati dal PC vecchio/C/Programmi/g.txt",
		"C/Documents and Settings/mario/h.txt": "Dati dal PC vecchio/C/Documents and Settings/mario/h.txt",
		"C/$SysReset/i.txt":                    "Dati dal PC vecchio/C/$SysReset/i.txt",
		"D/Ufficio/Nascosta/Dati/l.txt":        "Dati dal PC vecchio/D/Ufficio/Nascosta/Dati/l.txt",
	}
	controllaDest(t, pianifica(t, c, Scelte{Assegnate: assegnate}, d, amb), d.Profilo, voluti)
}

func TestPianificaNomi(t *testing.T) {
	amb, d := pcFinto(t)
	appData := deiMieiDocumenti("AppData./x.ini")
	appData.Rel, appData.Nota = "app", ""
	c := contenutoFinto(deiMieiDocumenti("CON.txt"), deiMieiDocumenti("Cartella. /a.txt"), deiMieiDocumenti("ok.txt"), appData)
	p := pianifica(t, c, Scelte{Profilo: "mario"}, d, amb)
	controllaDest(t, p, d.Profilo, map[string]string{
		"C/Users/mario/Documents/CON.txt":          "Documents/CON_.txt",
		"C/Users/mario/Documents/Cartella. /a.txt": "Documents/Cartella/a.txt",
		"C/Users/mario/Documents/ok.txt":           "Documents/ok.txt",
		"app":                                      "- AppData del vecchio profilo", // con il nome corretto finirebbe nella AppData vera
	})
	for i, voluta := range []string{"nome corretto", "nome corretto", "", ""} {
		if n := p.Azioni[i].Nota; n != voluta {
			t.Errorf("%s: nota %q, voluta %q", p.Azioni[i].Elemento.Rel, n, voluta)
		}
	}
	if r := p.Riepiloghi[0]; r.NomiCorretti != 2 || r.File != 3 {
		t.Errorf("riepilogo %+v", r)
	}
	if len(p.Esempi) != 2 || p.Esempi[0].Dest != filepath.Join(d.Note["Documents"], "CON_.txt") || p.Esempi[0].Nota != "nome corretto" {
		t.Errorf("esempi %+v", p.Esempi)
	}
}

func TestPianificaLunghi(t *testing.T) {
	amb, d := pcFinto(t)
	// lungo dà un file di Documenti con il percorso finale lungo n caratteri.
	lungo := func(n int) Elemento {
		resto := ""
		for n -= len(d.Note["Documents"]) + 1; n > 100; n -= 51 {
			resto += strings.Repeat("c", 50) + "/"
		}
		return deiMieiDocumenti(resto + strings.Repeat("f", n))
	}
	c := contenutoFinto(lungo(259), lungo(260), lungo(400), lungo(401))
	p := pianifica(t, c, Scelte{Profilo: "mario"}, d, amb)
	for i, voluta := range []string{"", "percorso lungo", "percorso lungo", "percorso lungo"} {
		if a := p.Azioni[i]; a.Nota != voluta {
			t.Errorf("percorso di %d caratteri: nota %q, voluta %q", len(a.Dest), a.Nota, voluta)
		}
	}
	if p.Riepiloghi[0].Lunghi != 3 {
		t.Errorf("percorsi lunghi %d, voluti 3", p.Riepiloghi[0].Lunghi)
	}
	d.OneDrive = []string{d.Note["Documents"]}
	p = pianifica(t, c, Scelte{Profilo: "mario", OneDrive: "onedrive"}, d, amb)
	for i, voluta := range []string{"", "", "", "percorso lungo"} {
		if a := p.Azioni[i]; a.Nota != voluta {
			t.Errorf("in OneDrive, percorso di %d caratteri: nota %q, voluta %q", len(a.Dest), a.Nota, voluta)
		}
	}
}

func TestPianificaPresenti(t *testing.T) {
	amb, d := pcFinto(t)
	metti := func(nome, testo string, quando time.Time) {
		p := filepath.Join(d.Note["Documents"], nome)
		if err := os.WriteFile(p, []byte(testo), 0o666); err != nil {
			t.Fatal(err)
		}
		if err := os.Chtimes(p, quando, quando); err != nil {
			t.Fatal(err)
		}
	}
	metti("uguale.txt", "abc", ieri.Add(2*time.Second))
	metti("data.txt", "abc", ieri.Add(3*time.Second))
	metti("dimensione.txt", "abcd", ieri)
	metti("ora.txt", "abc", ieri.Add(time.Hour))
	metti("rifatto.txt", "abcd", ieri)
	metti("rifatto (dal PC vecchio).txt", "abc", ieri)
	metti("due volte.txt", "abcd", ieri)
	metti("due volte (dal PC vecchio).txt", "abcde", ieri)
	if err := os.Mkdir(filepath.Join(d.Note["Documents"], "cartella.txt"), 0o777); err != nil {
		t.Fatal(err)
	}
	fi, err := os.Stat(filepath.Join(d.Note["Documents"], "cartella.txt"))
	if err != nil {
		t.Fatal(err)
	}
	comeLaCartella := deiMieiDocumenti("cartella.txt")
	comeLaCartella.Byte, comeLaCartella.Modifica = fi.Size(), fi.ModTime()
	doppio := deiMieiDocumenti("nuovo.txt") // lo stesso posto di un altro file della copia, con un contenuto diverso
	doppio.Rel, doppio.Byte = "D/Documenti/nuovo.txt", 7
	c := contenutoFinto(deiMieiDocumenti("uguale.txt"), deiMieiDocumenti("data.txt"), deiMieiDocumenti("dimensione.txt"),
		deiMieiDocumenti("ora.txt"), deiMieiDocumenti("rifatto.txt"), deiMieiDocumenti("due volte.txt"),
		comeLaCartella, deiMieiDocumenti("nuovo.txt"), doppio)
	p := pianifica(t, c, Scelte{Profilo: "mario"}, d, amb)
	if r := p.Riepiloghi[0]; r.Presenti != 2 || r.Conflitti != 6 || r.File != 7 || r.Byte != 5*3+7+fi.Size() {
		t.Errorf("riepilogo %+v; voluti 2 presenti, 6 conflitti e 7 file", r)
	}
	nomi := map[string]string{}
	for _, e := range p.Esempi {
		nomi[e.Rel] = filepath.Base(e.Dest)
		if e.Nota != "c'è già un file diverso" {
			t.Errorf("%s: nota %q", e.Rel, e.Nota)
		}
	}
	for rel, voluto := range map[string]string{
		"C/Users/mario/Documents/data.txt":       "data (dal PC vecchio).txt",
		"C/Users/mario/Documents/due volte.txt":  "due volte (dal PC vecchio 2).txt",
		"C/Users/mario/Documents/cartella.txt":   "cartella (dal PC vecchio).txt",
		"C/Users/mario/Documents/ora.txt":        "ora (dal PC vecchio).txt",
		"C/Users/mario/Documents/dimensione.txt": "dimensione (dal PC vecchio).txt",
		"D/Documenti/nuovo.txt":                  "nuovo (dal PC vecchio).txt",
	} {
		if nomi[rel] != voluto {
			t.Errorf("%s arriva come %q, voluto %q", rel, nomi[rel], voluto)
		}
	}
	if len(nomi) != 6 {
		t.Errorf("%d esempi, voluti i 6 conflitti: %v", len(nomi), nomi)
	}

	// Con la copia su FAT32 l'ora legale può spostare le date di un'ora esatta.
	vera := amb.InfoUnita
	amb.InfoUnita = func(p string) (sistema.Unita, error) {
		u, err := vera(p)
		if u.Radice == `E:\` {
			u.FS = "FAT32"
		}
		return u, err
	}
	if r := pianifica(t, c, Scelte{Profilo: "mario"}, d, amb).Riepiloghi[0]; r.Presenti != 3 || r.Conflitti != 5 {
		t.Errorf("copia su FAT32: %+v; voluti 3 presenti e 5 conflitti", r)
	}
}

func TestPianificaNascosti(t *testing.T) {
	amb, d := pcFinto(t)
	con := func(nome string, attr uint32) Elemento {
		e := deiMieiDocumenti(nome)
		e.Attributi = attr
		return e
	}
	c := contenutoFinto(con("nascosto.txt", sistema.AttrNascosto), con("sistema.txt", sistema.AttrSistema),
		con("tutti e due.txt", sistema.AttrNascosto|sistema.AttrSistema|sistema.AttrSolaLettura))
	voluti := map[string]string{
		"C/Users/mario/Documents/nascosto.txt":    "Documents/nascosto.txt",
		"C/Users/mario/Documents/sistema.txt":     "Documents/sistema.txt",
		"C/Users/mario/Documents/tutti e due.txt": "- nascosto e di sistema",
	}
	p := pianifica(t, c, Scelte{Profilo: "mario"}, d, amb)
	controllaDest(t, p, d.Profilo, voluti)
	if p.Riepiloghi[0].Esclusi != 1 || p.Riepiloghi[0].File != 2 || !slices.Equal(p.Esclusi, []Esclusi{{"nascosto e di sistema", Quanti{1, 3}}}) {
		t.Errorf("riepilogo %+v, esclusi %+v", p.Riepiloghi[0], p.Esclusi)
	}
	voluti["C/Users/mario/Documents/tutti e due.txt"] = "Documents/tutti e due.txt"
	controllaDest(t, pianifica(t, c, Scelte{Profilo: "mario", NascostiSistema: true}, d, amb), d.Profilo, voluti)
}

// Un file con una minaccia resta nella copia, qualunque altra scelta si faccia; gli altri tornano.
func TestPianificaInfetti(t *testing.T) {
	amb, d := pcFinto(t)
	nascosto := deiMieiDocumenti("nascosto.exe")
	nascosto.Attributi = nascostoSistema
	c := contenutoFinto(deiMieiDocumenti("gioco.exe"), deiMieiDocumenti("sotto/gioco.exe"), deiMieiDocumenti("gioco.exe.txt"), nascosto)
	s := Scelte{Profilo: "mario", Infetti: []string{`e:\salvadati_pc\C\Users\MARIO\Documents\Gioco.exe`,
		`E:\SalvaDati_PC\C\Users\mario\Documents\nascosto.exe`, `E:\altro\C\Users\mario\Documents\gioco.exe.txt`}}
	p := pianifica(t, c, s, d, amb)
	controllaDest(t, p, d.Profilo, map[string]string{
		"C/Users/mario/Documents/gioco.exe":       "- " + regolaVirus,
		"C/Users/mario/Documents/sotto/gioco.exe": "Documents/sotto/gioco.exe",
		"C/Users/mario/Documents/gioco.exe.txt":   "Documents/gioco.exe.txt",
		"C/Users/mario/Documents/nascosto.exe":    "- " + regolaVirus,
	})
	if !slices.Equal(p.Esclusi, []Esclusi{{regolaVirus, Quanti{2, 6}}}) {
		t.Errorf("esclusi: %+v", p.Esclusi)
	}
}

func TestPianificaSpazio(t *testing.T) {
	amb, d := pcFinto(t)
	d.Note["Documents"] = `D:\Documenti`
	grande := deiMieiDocumenti("grande.iso")
	grande.Byte = 374e9
	piccolo := Elemento{Rel: "d", Profilo: "mario", Gruppo: "profilo", Nota: "Desktop", Resto: "d.txt", Byte: 1e9, Modifica: ieri}
	altro := piccolo
	altro.Rel, altro.Gruppo, altro.Nota, altro.Resto = "x", "profilo", "", "x.bin"

	// Su D: liberi 400 GB, margine 25: ci stanno 375 GB. Desktop e profilo stanno su C:.
	basta := func(c *Contenuto) (si []bool) {
		for _, r := range pianifica(t, c, Scelte{Profilo: "mario"}, d, amb).Riepiloghi {
			si = append(si, r.Basta)
		}
		return si
	}
	if b := basta(contenutoFinto(grande, piccolo, altro)); !slices.Equal(b, []bool{true, true, true}) {
		t.Errorf("tutto ci sta: %v", b)
	}
	grande.Byte = 376e9
	if b := basta(contenutoFinto(grande, piccolo, altro)); !slices.Equal(b, []bool{true, false, true}) {
		t.Errorf("D: è troppo pieno: %v", b)
	}
	// Desktop e profilo insieme non entrano su C:, anche se ognuno da solo ci starebbe.
	piccolo.Byte, altro.Byte, grande.Byte = 200e9, 200e9, 1
	if b := basta(contenutoFinto(grande, piccolo, altro)); !slices.Equal(b, []bool{false, true, false}) {
		t.Errorf("C: è troppo piccolo per i due insieme: %v", b)
	}
	// Il disco di una cartella che non c'è ancora è quello della cartella sopra.
	vera := amb.InfoUnita
	amb.InfoUnita = func(p string) (sistema.Unita, error) {
		if strings.HasPrefix(p, `D:\Documenti`) || strings.Contains(p, nomeDati) {
			return sistema.Unita{Radice: "?"}, os.ErrNotExist
		}
		return vera(p)
	}
	grande.Byte, altro = 376e9, Elemento{Rel: "p", Profilo: "mario", Gruppo: "pubblica", Resto: "p.txt", Byte: 376e9, Modifica: ieri}
	if b := basta(contenutoFinto(grande, altro)); !slices.Equal(b, []bool{false, false}) {
		t.Errorf("cartelle ancora da creare: %v", b)
	}
	// Se Windows non dice quanto spazio c'è, il ritorno non si blocca.
	amb.InfoUnita = func(string) (sistema.Unita, error) { return sistema.Unita{}, os.ErrPermission }
	if b := basta(contenutoFinto(grande)); !slices.Equal(b, []bool{true}) {
		t.Errorf("spazio non noto: %v", b)
	}
}
