package ritorno

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// Date, attributi, contrassegno di Internet, percorsi lunghi e nomi riservati su un disco NTFS vero.
func TestScriviWindows(t *testing.T) {
	creazione := time.Date(2019, 3, 4, 5, 6, 7, 0, time.UTC)
	const attributi = sistema.AttrSolaLettura | sistema.AttrNascosto | sistema.AttrSistema
	profondo := strings.Repeat("cartella lunga/", 20)
	for _, caso := range []struct {
		nome, rapporto, documenti, download string
		conCreazione                        bool
	}{
		{"Vega", rapportoVega, "C/Users/mario/Documents/", "C/Users/mario/Downloads/", true},
		{"ISO", rapportoISO, "mario/Documenti/", "mario/Download/", false},
	} {
		doc := caso.documenti
		x := nuovaProva(t, map[string]string{
			formato.NomeRapporto:            caso.rapporto,
			doc + "normale.txt":             "normale",
			doc + "sola lettura.txt":        "sola lettura",
			doc + "nascosto.txt":            "nascosto",
			doc + "di sistema.txt":          "di sistema",
			doc + profondo + "file.txt":     "lontano",
			caso.download + "scaricato.exe": "da Internet",
		})
		x.s.Rileggi = true
		nellaCopia := func(rel string) string {
			return sistema.PercorsoLungo(filepath.Join(x.c.Copia.Percorso, filepath.FromSlash(rel)))
		}
		if err := os.WriteFile(nellaCopia(doc)+`\CON.txt`, []byte("riservato"), 0o666); err != nil {
			t.Fatalf("%s: nome riservato: codice %d", caso.nome, copia.CodiceWindows(err))
		}
		attesi := map[string]uint32{"sola lettura.txt": sistema.AttrSolaLettura, "nascosto.txt": sistema.AttrNascosto,
			"di sistema.txt": sistema.AttrSistema, "normale.txt": 0, "CON.txt": 0, profondo + "file.txt": 0, "cartella lunga": 0}
		for nome, a := range attesi {
			if err := sistema.ImpostaDateCartella(nellaCopia(doc)+`\`+filepath.FromSlash(nome), creazione, ieri); err != nil {
				t.Fatalf("%s: date di %s: codice %d", caso.nome, nome, copia.CodiceWindows(err))
			}
			if a != 0 {
				if err := sistema.ImpostaAttributi(nellaCopia(doc)+`\`+nome, a); err != nil {
					t.Fatalf("%s: attributi di %s: codice %d", caso.nome, nome, copia.CodiceWindows(err))
				}
			}
		}
		x.leggi()
		t.Cleanup(func() { // le cartelle temporanee si cancellano solo senza sola lettura
			for nome := range attesi {
				sistema.ImpostaAttributi(nellaCopia(doc)+`\`+filepath.FromSlash(nome), 0)
				sistema.ImpostaAttributi(filepath.Join(x.d.Note["Documents"], filepath.FromSlash(nome)), 0)
			}
		})

		voluti := map[string]string{doc + "CON.txt": "creato", caso.download + "scaricato.exe": "creato"}
		for nome := range attesi {
			if nome != "cartella lunga" {
				voluti[doc+nome] = "creato"
			}
		}
		fatti := x.ritorna()
		controllaFatti(t, fatti, voluti)
		if f := fatti[doc+"CON.txt"]; filepath.Base(f.Dest) != "CON_.txt" || f.Nota != "nome corretto" {
			t.Errorf("%s: il nome riservato arriva come %q, nota %q", caso.nome, filepath.Base(f.Dest), f.Nota)
		}
		if f := fatti[doc+profondo+"file.txt"]; f.Nota != "percorso lungo" {
			t.Errorf("%s: percorso lungo, nota %q", caso.nome, f.Nota)
		}
		for nome, a := range attesi {
			if nome == "CON.txt" {
				nome = "CON_.txt"
			}
			p := sistema.PercorsoLungo(filepath.Join(x.d.Note["Documents"], filepath.FromSlash(nome)))
			fi, err := os.Lstat(p)
			if err != nil {
				t.Errorf("%s: %s: codice %d", caso.nome, nome, copia.CodiceWindows(err))
				continue
			}
			if g := sistema.Attributi(fi) & attributi; g != a {
				t.Errorf("%s: %s: attributi %#x, voluti %#x", caso.nome, nome, g, a)
			}
			if !fi.ModTime().Equal(ieri) {
				t.Errorf("%s: %s: data %v, voluta %v", caso.nome, nome, fi.ModTime(), ieri)
			}
			if g := sistema.Creazione(fi).Equal(creazione); g != caso.conCreazione {
				t.Errorf("%s: %s: creazione %v, rimessa %v, voluto %v", caso.nome, nome, sistema.Creazione(fi), g, caso.conCreazione)
			}
			if fi.IsDir() {
				continue
			}
			if z := sistema.LeggiZona(p); z != 0 {
				t.Errorf("%s: %s: contrassegno %d", caso.nome, nome, z)
			}
		}
		scaricato := filepath.Join(x.d.Note["Downloads"], "scaricato.exe")
		if z := sistema.LeggiZona(scaricato); z != 3 {
			t.Errorf("%s: contrassegno di Internet %d, voluto 3", caso.nome, z)
		}
		if fi, err := os.Lstat(scaricato); err != nil || !fi.ModTime().Equal(ieri) {
			t.Errorf("%s: il contrassegno ha cambiato la data (codice %d)", caso.nome, copia.CodiceWindows(err))
		}
		if dati, err := os.ReadFile(sistema.PercorsoLungo(filepath.Join(x.d.Note["Documents"], filepath.FromSlash(profondo), "file.txt"))); err != nil || string(dati) != "lontano" {
			t.Errorf("%s: percorso lungo: %q, codice %d", caso.nome, dati, copia.CodiceWindows(err))
		}

		for rel := range voluti {
			voluti[rel] = "presente"
		}
		controllaFatti(t, x.ritorna(), voluti)
	}
}

// Un file che sul PC nuovo c'è già resta com'è, anche se è di sola lettura o aperto da un altro programma.
func TestMaiSovrascrivereWindows(t *testing.T) {
	x := nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega,
		"C/Users/mario/Documents/protetto.txt": "della copia", "C/Users/mario/Documents/aperto.txt": "della copia"})
	x.metti("Documents/protetto.txt", "del PC", ieri)
	x.metti("Documents/aperto.txt", "del PC", ieri)
	protetto := filepath.Join(x.d.Note["Documents"], "protetto.txt")
	if err := sistema.ImpostaAttributi(protetto, sistema.AttrSolaLettura); err != nil {
		t.Fatalf("attributi: codice %d", copia.CodiceWindows(err))
	}
	aperto, err := os.OpenFile(filepath.Join(x.d.Note["Documents"], "aperto.txt"), os.O_RDWR, 0)
	if err != nil {
		t.Fatalf("apertura: codice %d", copia.CodiceWindows(err))
	}
	defer aperto.Close()
	controllaFatti(t, x.ritorna(), map[string]string{"C/Users/mario/Documents/protetto.txt": "rinominato",
		"C/Users/mario/Documents/aperto.txt": "rinominato"})
	x.controllaPC(map[string]string{"Documents/protetto.txt": "del PC", "Documents/protetto (dal PC vecchio).txt": "della copia",
		"Documents/aperto.txt": "del PC", "Documents/aperto (dal PC vecchio).txt": "della copia"})
	sistema.ImpostaAttributi(protetto, 0) // altrimenti la cartella temporanea non si cancella
}

// Il ritorno non passa dai collegamenti nascosti che Windows mette nei profili. Quelli fatti dall'utente li segue.
func TestGiunzioniWindows(t *testing.T) {
	x := nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega, "C/Users/mario/Menu Avvio/a.lnk": "menu",
		"C/Users/mario/Documents/Immagini/b.jpg": "foto", "C/Users/mario/Documents/Miei/c.txt": "dell'utente",
		"C/Users/mario/Documents/Miei/Nuova/d.txt": "in fondo"})
	x.amb.Giunzione = sistema.GiunzioneNascosta
	documenti, altrove := x.d.Note["Documents"], filepath.Join(x.d.Profilo, "Altrove")
	for link, dove := range map[string]string{filepath.Join(x.d.Profilo, "Menu Avvio"): filepath.Join(x.d.Profilo, "AppData", "Menu"),
		filepath.Join(documenti, "Immagini"): x.d.Note["Pictures"], filepath.Join(documenti, "Miei"): altrove} {
		if err := os.MkdirAll(dove, 0o777); err != nil {
			t.Fatalf("cartella: codice %d", copia.CodiceWindows(err))
		}
		if err := exec.Command("cmd", "/c", "mklink", "/J", link, dove).Run(); err != nil {
			t.Fatalf("mklink /J: %v", err)
		}
		if dove == altrove {
			continue
		}
		if err := sistema.ImpostaAttributi(link, sistema.AttrNascosto|sistema.AttrSistema); err != nil {
			t.Fatalf("attributi: codice %d", copia.CodiceWindows(err))
		}
	}
	controllaFatti(t, x.ritorna(), map[string]string{"C/Users/mario/Menu Avvio/a.lnk": "creato",
		"C/Users/mario/Documents/Immagini/b.jpg": "creato", "C/Users/mario/Documents/Miei/c.txt": "creato",
		"C/Users/mario/Documents/Miei/Nuova/d.txt": "creato"})
	x.controllaPC(map[string]string{"Menu Avvio (dal PC vecchio)/a.lnk": "menu",
		"Documents/Immagini (dal PC vecchio)/b.jpg": "foto", "Altrove/c.txt": "dell'utente", "Altrove/Nuova/d.txt": "in fondo"})
}
