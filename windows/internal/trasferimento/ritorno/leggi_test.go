package ritorno

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
	"time"

	"lanterna/internal/trasferimento/formato"
)

const (
	rapportoPolaris = "\uFEFFSTARNET Polaris 0.15.0 - Rapporto della copia\r\n\r\n"
	rapportoVega    = "\uFEFFSTARNET Vega per Windows 1.4 - Rapporto della copia\r\n\r\n"
	rapportoISO     = "\uFEFFRAPPORTO SALVADATI\r\n\r\n"
)

// copiaFinta crea una copia con i file dati (percorso con «/» → contenuto) e la fa riconoscere.
func copiaFinta(t *testing.T, file map[string]string) formato.Copia {
	t.Helper()
	dir := filepath.Join(t.TempDir(), "SalvaDati_PC-VECCHIO_2026-12-21_1530")
	for rel, testo := range file {
		p := filepath.Join(dir, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(p), 0o777); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(testo), 0o666); err != nil {
			t.Fatal(err)
		}
	}
	c, ok := formato.Riconosci(dir)
	if !ok {
		t.Fatal("la copia di prova non è riconosciuta")
	}
	return c
}

// leggiCopia legge la copia e ne dà il contenuto e gli elementi per percorso.
func leggiCopia(t *testing.T, c formato.Copia) (*Contenuto, map[string]Elemento) {
	t.Helper()
	cont, err := Leggi(context.Background(), c)
	if err != nil {
		t.Fatal(err)
	}
	per := map[string]Elemento{}
	for _, e := range cont.Elementi {
		per[e.Rel] = e
	}
	if len(per) != len(cont.Elementi) {
		t.Errorf("%d elementi ma %d percorsi diversi", len(cont.Elementi), len(per))
	}
	return cont, per
}

// posizione è la parte di un Elemento che dice da dove veniva.
type posizione struct {
	origine, profilo, nota, gruppo, radice, resto string
	zona                                          int
}

func controllaPosizioni(t *testing.T, per map[string]Elemento, attese map[string]posizione) {
	t.Helper()
	for rel, voluta := range attese {
		e, ok := per[rel]
		if !ok {
			t.Errorf("%s: manca", rel)
			continue
		}
		if p := (posizione{e.Origine, e.Profilo, e.Nota, e.Gruppo, e.Radice, e.Resto, e.Zona}); p != voluta {
			t.Errorf("%s:\n   %+v\nvoluto\n   %+v", rel, p, voluta)
		}
	}
	for rel := range per {
		if _, ok := attese[rel]; !ok {
			t.Errorf("%s: non doveva esserci", rel)
		}
	}
}

func TestLeggiPolaris(t *testing.T) {
	impronta := strings.Repeat("ab", 32)
	c := copiaFinta(t, map[string]string{
		formato.NomeRapporto:  rapportoPolaris + "Esito: COMPLETATA\r\nPC di origine: PC-VECCHIO\r\n",
		formato.NomeManifesto: formato.Riga{Rel: "C/Users/mario/Documents/a.txt", Impronta: impronta}.String(),

		"C/Users/mario/Documents/a.txt":                      "uno",
		"C/Users/mario/Documents/Posta/vecchia.PST":          "posta",
		"C/Users/mario/Documents/" + formato.NomeRapporto:    "un file dell'utente",
		"C/Users/mario/Documents/tesi.docx.polaris-parziale": "a metà",
		"C/Users/mario/Documents/tesi.docx.Vega-Parziale":    "a metà",
		"C/Users/mario/Documents/Foto/z.jpg":                 "immagini dentro Documenti",
		"D/Lavoro/Clienti vecchi/t.txt":                      "nome simile",
		"C/Users/mario/Downloads/setup.exe":                  "scaricato",
		"C/Users/mario/Downloads/fatto-in-casa.txt":          "non scaricato",
		"C/Users/mario/OneDrive/Desktop/d.txt":               "nel cloud",
		"C/Users/mario/OneDrive/altro/e.txt":                 "nel cloud",
		"C/Users/mario/OneDrive - Studio/f.txt":              "nel cloud",
		"C/Users/mario/AppData/Roaming/x.ini":                "programma",
		"C/Users/mario/Progetti/g.txt":                       "progetto",
		"C/Users/mario/h.txt":                                "sciolto",
		"D/Documenti/i.txt":                                  "di anna",
		"C/Users/anna/Documents/vecchi.txt":                  "rimasto nella cartella locale",
		"D/Lavoro/Clienti/l.txt":                             "lavoro",
		"E/Video/m.mp4":                                      "di tutti e due",
		"F/Archivio/2019/n.txt":                              "disco intero",
		"F/o.txt":                                            "disco intero",
		"Rete/nas/dati/x/p.txt":                              "in rete",
		"C/Users/Public/Documents/q.txt":                     "di tutti",
		"D/Vecchio/r.txt":                                    "di un giro del vecchio Vega",
		"C/Users/Luca/Downloads/s.exe":                       "di un giro del vecchio Vega",
	})
	if err := formato.ScriviIndice(c.Percorso, &formato.Indice{
		Formato: 1,
		Profili: []formato.Profilo{
			{Nome: "anna", Percorso: `C:\Users\anna`, Note: map[string]string{
				"Documents": `D:\Documenti`, "Videos": `E:\Video`, "Music": `C:\Users\anna\Music`}},
			{Nome: "mario", Percorso: `C:\Users\mario`, Note: map[string]string{
				"Documents": `C:\Users\mario\Documents`, "Desktop": `C:\Users\mario\OneDrive\Desktop`,
				"Downloads": `C:\Users\mario\Downloads`, "Pictures": `C:\Users\mario\Documents\Foto`, "Videos": `e:\video\`}},
		},
		Radici: []formato.Radice{
			{Percorso: `C:\Users\mario`, Rel: "C/Users/mario"},
			{Percorso: `C:\Users\anna\Documents`, Rel: "C/Users/anna/Documents"},
			{Percorso: `D:\Documenti`, Rel: "D/Documenti"},
			{Percorso: `D:\Lavoro`, Rel: "D/Lavoro"},
			{Percorso: `D:\Lavoro\Clienti`, Rel: "D/Lavoro/Clienti"},
			{Percorso: `E:\Video`, Rel: "E/Video"},
			{Percorso: `F:\`, Rel: "F"},
			{Percorso: `\\nas\dati\x`, Rel: "Rete/nas/dati/x"},
			{Percorso: `C:\Users\Public\Documents`, Rel: "C/Users/Public/Documents"},
		},
		Zone: map[string]int{"C/Users/mario/Downloads/setup.exe": 3, "D/Lavoro/Clienti/l.txt": 2},
	}); err != nil {
		t.Fatal(err)
	}
	modifica := time.Date(2020, 1, 2, 3, 4, 5, 0, time.UTC)
	if err := os.Chtimes(filepath.Join(c.Percorso, "C/Users/mario/h.txt"), modifica, modifica); err != nil {
		t.Fatal(err)
	}
	c, _ = formato.Riconosci(c.Percorso)

	cont, per := leggiCopia(t, c)
	controllaPosizioni(t, per, map[string]posizione{
		"C/Users/mario/Documents/a.txt":                   {`C:\Users\mario\Documents\a.txt`, "mario", "Documents", "profilo", "", "a.txt", 0},
		"C/Users/mario/Documents/Posta/vecchia.PST":       {`C:\Users\mario\Documents\Posta\vecchia.PST`, "mario", "", "pst", "", "vecchia.PST", 0},
		"C/Users/mario/Documents/" + formato.NomeRapporto: {`C:\Users\mario\Documents\` + formato.NomeRapporto, "mario", "Documents", "profilo", "", formato.NomeRapporto, 0},
		// I file a metà si leggono: è il piano che li lascia nella copia, e lo dice.
		"C/Users/mario/Documents/tesi.docx.polaris-parziale": {`C:\Users\mario\Documents\tesi.docx.polaris-parziale`, "mario", "Documents", "profilo", "", "tesi.docx.polaris-parziale", 0},
		"C/Users/mario/Documents/tesi.docx.Vega-Parziale":    {`C:\Users\mario\Documents\tesi.docx.Vega-Parziale`, "mario", "Documents", "profilo", "", "tesi.docx.Vega-Parziale", 0},
		"C/Users/mario/Documents/Foto/z.jpg":                 {`C:\Users\mario\Documents\Foto\z.jpg`, "mario", "Pictures", "profilo", "", "z.jpg", 0},
		"D/Lavoro/Clienti vecchi/t.txt":                      {`D:\Lavoro\Clienti vecchi\t.txt`, "", "", "fuori", `D:\Lavoro`, "Clienti vecchi/t.txt", 0},
		"C/Users/mario/Downloads/setup.exe":                  {`C:\Users\mario\Downloads\setup.exe`, "mario", "Downloads", "profilo", "", "setup.exe", 3},
		"C/Users/mario/Downloads/fatto-in-casa.txt":          {`C:\Users\mario\Downloads\fatto-in-casa.txt`, "mario", "Downloads", "profilo", "", "fatto-in-casa.txt", 0},
		"C/Users/mario/OneDrive/Desktop/d.txt":               {`C:\Users\mario\OneDrive\Desktop\d.txt`, "mario", "Desktop", "profilo", "", "d.txt", 0},
		"C/Users/mario/OneDrive/altro/e.txt":                 {`C:\Users\mario\OneDrive\altro\e.txt`, "mario", "", "onedrive", "", "OneDrive/altro/e.txt", 0},
		"C/Users/mario/OneDrive - Studio/f.txt":              {`C:\Users\mario\OneDrive - Studio\f.txt`, "mario", "", "onedrive", "", "OneDrive - Studio/f.txt", 0},
		"C/Users/mario/AppData/Roaming/x.ini":                {`C:\Users\mario\AppData\Roaming\x.ini`, "mario", "", "appdata", "", "Roaming/x.ini", 0},
		"C/Users/mario/Progetti/g.txt":                       {`C:\Users\mario\Progetti\g.txt`, "mario", "", "profilo", "", "Progetti/g.txt", 0},
		"C/Users/mario/h.txt":                                {`C:\Users\mario\h.txt`, "mario", "", "profilo", "", "h.txt", 0},
		"D/Documenti/i.txt":                                  {`D:\Documenti\i.txt`, "anna", "Documents", "profilo", "", "i.txt", 0},
		"C/Users/anna/Documents/vecchi.txt":                  {`C:\Users\anna\Documents\vecchi.txt`, "anna", "Documents", "profilo", "", "vecchi.txt", 0},
		"D/Lavoro/Clienti/l.txt":                             {`D:\Lavoro\Clienti\l.txt`, "", "", "fuori", `D:\Lavoro\Clienti`, "l.txt", 2},
		// La cartella Video di due utenti insieme non è di nessuno dei due: altrimenti l'altro non la ritroverebbe.
		"E/Video/m.mp4": {`E:\Video\m.mp4`, "", "", "fuori", `E:\Video`, "m.mp4", 0},
		// Un disco intero si divide nelle sue cartelle, che si possono assegnare una per una.
		"F/Archivio/2019/n.txt":          {`F:\Archivio\2019\n.txt`, "", "", "fuori", `F:\Archivio`, "2019/n.txt", 0},
		"F/o.txt":                        {`F:\o.txt`, "", "", "fuori", `F:\`, "o.txt", 0},
		"Rete/nas/dati/x/p.txt":          {`\\nas\dati\x\p.txt`, "", "", "fuori", `\\nas\dati\x`, "p.txt", 0},
		"C/Users/Public/Documents/q.txt": {`C:\Users\Public\Documents\q.txt`, "", "", "pubblica", "", "Documents/q.txt", 0},
		// Fuori da ogni radice dell'indice valgono le regole del vecchio Vega.
		"D/Vecchio/r.txt":              {`D:\Vecchio\r.txt`, "", "", "fuori", `D:\Vecchio`, "r.txt", 0},
		"C/Users/Luca/Downloads/s.exe": {`C:\Users\Luca\Downloads\s.exe`, "Luca", "Downloads", "profilo", "", "s.exe", 3},
	})
	if !slices.Equal(cont.Profili, []string{"anna", "Luca", "mario"}) {
		t.Errorf("profili %q", cont.Profili)
	}
	if len(cont.Avvisi) != 0 || len(cont.NonLette) != 0 {
		t.Errorf("copia completata: avvisi %q, cartelle non lette %v", cont.Avvisi, cont.NonLette)
	}
	if a := per["C/Users/mario/Documents/a.txt"]; cont.Algoritmo != "sha256" || a.Impronta != impronta || a.Byte != 3 {
		t.Errorf("algoritmo %q, impronta %q, byte %d", cont.Algoritmo, a.Impronta, a.Byte)
	}
	for rel, e := range per {
		if voluto := map[bool]string{true: regolaParziale}[strings.Contains(rel, "tesi.docx.")]; e.Escluso != voluto {
			t.Errorf("%s: escluso %q, voluto %q", rel, e.Escluso, voluto)
		}
	}
	if h := per["C/Users/mario/h.txt"]; h.Impronta != "" || !h.Modifica.Equal(modifica) || h.Creazione.IsZero() {
		t.Errorf("file senza impronta: impronta %q, modifica %v, creazione %v", h.Impronta, h.Modifica, h.Creazione)
	}
}

func TestLeggiVega(t *testing.T) {
	impronta := strings.Repeat("0f", 32)
	c := copiaFinta(t, map[string]string{
		formato.NomeRapporto:   rapportoVega + "Esito: INTERROTTA: è mancata la penna\r\nPC di origine: PC-VECCHIO\r\n",
		formato.NomeManifesto:  impronta + ` *C\Users\mario\Desktop\a.txt` + "\n" + "una riga che non è un'impronta\n",
		"SalvaDati_stato.json": "{}",

		"C/Users/mario/Desktop/a.txt":               "uno",
		"C/Users/mario/favorites/b.url":             "maiuscole diverse",
		"C/Users/mario/Downloads/c.zip":             "scaricato",
		"C/Users/mario/OneDrive/Documenti/d.docx":   "nel cloud",
		"C/Users/mario/AppData/Local/Outlook/e.pst": "posta",
		"C/Users/mario/appdata/Local/f.ini":         "programma",
		"C/Users/mario/Contacts/g.contact":          "contatto",
		"C/Users/public/Pictures/h.jpg":             "di tutti",
		"C/Users/sciolto.txt":                       "nella cartella Users",
		"D/Users/mario/Documents/i.txt":             "un altro Windows",
		"D/Dati/x/l.txt":                            "dati",
		"D/m.txt":                                   "nella radice del disco",
		"Rete/server/condivisa/Clienti/n.txt":       "in rete",
		"C/Windows.old/Users/mario/Desktop/o.txt":   "Windows di prima",
	})
	cont, per := leggiCopia(t, c)
	controllaPosizioni(t, per, map[string]posizione{
		"C/Users/mario/Desktop/a.txt":               {`C:\Users\mario\Desktop\a.txt`, "mario", "Desktop", "profilo", "", "a.txt", 0},
		"C/Users/mario/favorites/b.url":             {`C:\Users\mario\favorites\b.url`, "mario", "Favorites", "profilo", "", "b.url", 0},
		"C/Users/mario/Downloads/c.zip":             {`C:\Users\mario\Downloads\c.zip`, "mario", "Downloads", "profilo", "", "c.zip", 3},
		"C/Users/mario/OneDrive/Documenti/d.docx":   {`C:\Users\mario\OneDrive\Documenti\d.docx`, "mario", "", "onedrive", "", "OneDrive/Documenti/d.docx", 0},
		"C/Users/mario/AppData/Local/Outlook/e.pst": {`C:\Users\mario\AppData\Local\Outlook\e.pst`, "mario", "", "pst", "", "e.pst", 0},
		"C/Users/mario/appdata/Local/f.ini":         {`C:\Users\mario\appdata\Local\f.ini`, "mario", "", "appdata", "", "Local/f.ini", 0},
		"C/Users/mario/Contacts/g.contact":          {`C:\Users\mario\Contacts\g.contact`, "mario", "", "profilo", "", "Contacts/g.contact", 0},
		"C/Users/public/Pictures/h.jpg":             {`C:\Users\public\Pictures\h.jpg`, "", "", "pubblica", "", "Pictures/h.jpg", 0},
		"C/Users/sciolto.txt":                       {`C:\Users\sciolto.txt`, "", "", "fuori", `C:\Users`, "sciolto.txt", 0},
		// Lo stesso nome su un altro disco è un altro profilo.
		"D/Users/mario/Documents/i.txt":           {`D:\Users\mario\Documents\i.txt`, "mario (D:)", "Documents", "profilo", "", "i.txt", 0},
		"D/Dati/x/l.txt":                          {`D:\Dati\x\l.txt`, "", "", "fuori", `D:\Dati`, "x/l.txt", 0},
		"D/m.txt":                                 {`D:\m.txt`, "", "", "fuori", `D:\`, "m.txt", 0},
		"Rete/server/condivisa/Clienti/n.txt":     {`\\server\condivisa\Clienti\n.txt`, "", "", "fuori", `\\server\condivisa`, "Clienti/n.txt", 0},
		"C/Windows.old/Users/mario/Desktop/o.txt": {`C:\Windows.old\Users\mario\Desktop\o.txt`, "", "", "fuori", `C:\Windows.old`, "Users/mario/Desktop/o.txt", 0},
	})
	if !slices.Equal(cont.Profili, []string{"mario", "mario (D:)"}) {
		t.Errorf("profili %q", cont.Profili)
	}
	if a := per["C/Users/mario/Desktop/a.txt"]; cont.Algoritmo != "sha256" || a.Impronta != impronta || a.Creazione.IsZero() {
		t.Errorf("algoritmo %q, impronta %q, creazione %v", cont.Algoritmo, a.Impronta, a.Creazione)
	}
	if len(cont.Avvisi) != 2 || !strings.Contains(cont.Avvisi[0], "interrotta") || !strings.Contains(cont.Avvisi[1], "1 riga") {
		t.Errorf("avvisi %q, voluti la copia interrotta e la riga delle impronte", cont.Avvisi)
	}
}

func TestLeggiISO(t *testing.T) {
	impronta := strings.Repeat("5a", 16)
	c := copiaFinta(t, map[string]string{
		formato.NomeRapporto:     rapportoISO + "Esito: COMPLETATA CON ERRORI: 2 file non copiati\r\nPC di origine: PC-VECCHIO\r\n",
		formato.NomeManifestoMD5: impronta + " *mario/Documenti/a.txt\n",
		formato.NomeVentoy:       "",

		"mario/Documenti/a.txt":                                    "uno",
		"mario/Documenti (cartella locale)/b.txt":                  "rimasto nella cartella locale",
		"mario/Immagini/c.jpg":                                     "foto",
		"mario/Download/d.zip":                                     "scaricato",
		"mario/OneDrive - Studio/e.docx":                           "nel cloud",
		"mario/Altre cartelle del profilo/Favorites/f.url":         "preferito",
		"mario/Altre cartelle del profilo/Contacts/g.contact":      "contatto",
		"mario/Preferiti browser/Chrome - Default/Bookmarks":       "preferiti",
		"mario/Preferiti browser/Firefox - ab12.default/places.db": "preferiti",
		"mario/Posta/Outlook - file PST/archivio/2020.pst":         "posta",
		"mario/Posta/Outlook - firme/Mario.htm":                    "firma",
		"mario/Posta/Thunderbird/Profiles/ab/prefs.js":             "posta",
		"mario/Note adesive/plum.sqlite":                           "note",
		"Pubblica/Documenti/h.txt":                                 "di tutti",
		"Altre cartelle in D/Lavoro/x/i.txt":                       "fuori dai profili",
		"Altre cartelle in D/l.txt":                                "fuori dai profili",
		"Partizione E DATI/Foto/m.jpg":                             "un altro disco",
		"Partizione E DATI/Users/luca/Desktop/p.txt":               "un altro Windows",
		"Partizione sda3/Foto/n.jpg":                               "un disco senza lettera",
		"D/Desktop/o.txt":                                          "l'utente si chiama D",
		"nota del tecnico.txt":                                     "messa a mano",
	})
	cont, per := leggiCopia(t, c)
	controllaPosizioni(t, per, map[string]posizione{
		"mario/Documenti/a.txt":                                    {"", "mario", "Documents", "profilo", "", "a.txt", 0},
		"mario/Documenti (cartella locale)/b.txt":                  {"", "mario", "Documents", "profilo", "", "b.txt", 0},
		"mario/Immagini/c.jpg":                                     {"", "mario", "Pictures", "profilo", "", "c.jpg", 0},
		"mario/Download/d.zip":                                     {"", "mario", "Downloads", "profilo", "", "d.zip", 3},
		"mario/OneDrive - Studio/e.docx":                           {"", "mario", "", "onedrive", "", "OneDrive - Studio/e.docx", 0},
		"mario/Altre cartelle del profilo/Favorites/f.url":         {"", "mario", "Favorites", "profilo", "", "f.url", 0},
		"mario/Altre cartelle del profilo/Contacts/g.contact":      {"", "mario", "", "profilo", "", "Contacts/g.contact", 0},
		"mario/Preferiti browser/Chrome - Default/Bookmarks":       {"", "mario", "", "browser", "", "Chrome - Default/Bookmarks", 0},
		"mario/Preferiti browser/Firefox - ab12.default/places.db": {"", "mario", "", "browser", "", "Firefox - ab12.default/places.db", 0},
		"mario/Posta/Outlook - file PST/archivio/2020.pst":         {"", "mario", "", "pst", "", "2020.pst", 0},
		"mario/Posta/Outlook - firme/Mario.htm":                    {"", "mario", "", "firme", "", "Mario.htm", 0},
		"mario/Posta/Thunderbird/Profiles/ab/prefs.js":             {"", "mario", "", "thunderbird", "", "Profiles/ab/prefs.js", 0},
		"mario/Note adesive/plum.sqlite":                           {"", "mario", "", "note", "", "plum.sqlite", 0},
		"Pubblica/Documenti/h.txt":                                 {"", "", "", "pubblica", "", "Documenti/h.txt", 0},
		"Altre cartelle in D/Lavoro/x/i.txt":                       {`D:\Lavoro\x\i.txt`, "", "", "fuori", `D:\Lavoro`, "x/i.txt", 0},
		"Altre cartelle in D/l.txt":                                {`D:\l.txt`, "", "", "fuori", `D:\`, "l.txt", 0},
		"Partizione E DATI/Foto/m.jpg":                             {`E:\Foto\m.jpg`, "", "", "fuori", `E:\Foto`, "m.jpg", 0},
		"Partizione E DATI/Users/luca/Desktop/p.txt":               {`E:\Users\luca\Desktop\p.txt`, "luca (E:)", "Desktop", "profilo", "", "p.txt", 0},
		"Partizione sda3/Foto/n.jpg":                               {"", "", "", "fuori", `Partizione sda3\Foto`, "n.jpg", 0},
		"D/Desktop/o.txt":                                          {"", "D", "Desktop", "profilo", "", "o.txt", 0},
		"nota del tecnico.txt":                                     {"", "", "", "fuori", "", "nota del tecnico.txt", 0},
	})
	if a := per["mario/Documenti/a.txt"]; cont.Algoritmo != "md5" || a.Impronta != impronta || !a.Creazione.IsZero() {
		t.Errorf("algoritmo %q, impronta %q, creazione %v (l'ISO non la conserva)", cont.Algoritmo, a.Impronta, a.Creazione)
	}
	if !slices.Equal(cont.Profili, []string{"D", "luca (E:)", "mario"}) {
		t.Errorf("profili %q", cont.Profili)
	}
	if len(cont.Avvisi) != 1 || !strings.Contains(cont.Avvisi[0], "con errori") {
		t.Errorf("avvisi %q, voluto uno sugli errori della copia", cont.Avvisi)
	}
}

// L'ISO con più installazioni di Windows aggiunge una cartella per PC sopra gli utenti.
func TestLeggiISOPiuWindows(t *testing.T) {
	c := copiaFinta(t, map[string]string{
		formato.NomeRapporto:                         rapportoISO + "Esito: COMPLETATA\r\n",
		"UFFICIO/mario/Documenti/a.txt":              "uno",
		"UFFICIO (Windows.old)/mario/Desktop/b.txt":  "due",
		"UFFICIO/Pubblica/Immagini/c.jpg":            "tre",
		"UFFICIO/Altre cartelle in C/Lavoro/d.txt":   "quattro",
		"UFFICIO/mario/Altre cartelle del profilo/e": "cinque",
	})
	cont, per := leggiCopia(t, c)
	controllaPosizioni(t, per, map[string]posizione{
		"UFFICIO/mario/Documenti/a.txt":              {"", "mario (UFFICIO)", "Documents", "profilo", "", "a.txt", 0},
		"UFFICIO (Windows.old)/mario/Desktop/b.txt":  {"", "mario (UFFICIO (Windows.old))", "Desktop", "profilo", "", "b.txt", 0},
		"UFFICIO/Pubblica/Immagini/c.jpg":            {"", "", "", "pubblica", "", "Immagini/c.jpg", 0},
		"UFFICIO/Altre cartelle in C/Lavoro/d.txt":   {`C:\Lavoro\d.txt`, "", "", "fuori", `C:\Lavoro`, "d.txt", 0},
		"UFFICIO/mario/Altre cartelle del profilo/e": {"", "mario (UFFICIO)", "", "profilo", "", "e", 0},
	})
	if !slices.Equal(cont.Profili, []string{"mario (UFFICIO (Windows.old))", "mario (UFFICIO)"}) {
		t.Errorf("profili %q", cont.Profili)
	}
}

// Una copia del vecchio Vega ripresa dall'ISO ha tutte e due le strutture (§7.7 di salvadati.md).
func TestLeggiMista(t *testing.T) {
	c := copiaFinta(t, map[string]string{
		formato.NomeRapporto:          rapportoISO + "Esito: COMPLETATA\r\n",
		"SalvaDati_stato.json":        "{}",
		"C/Users/mario/Desktop/a.txt": "di Vega",
		"mario/Desktop/b.txt":         "dell'ISO",
	})
	_, per := leggiCopia(t, c)
	controllaPosizioni(t, per, map[string]posizione{
		"C/Users/mario/Desktop/a.txt": {`C:\Users\mario\Desktop\a.txt`, "mario", "Desktop", "profilo", "", "a.txt", 0},
		"mario/Desktop/b.txt":         {"", "mario", "Desktop", "profilo", "", "b.txt", 0},
	})
	if per["C/Users/mario/Desktop/a.txt"].Creazione.IsZero() || !per["mario/Desktop/b.txt"].Creazione.IsZero() {
		t.Error("la data di creazione vale solo per i file di Vega")
	}
}

func TestLeggiAvvisi(t *testing.T) {
	casi := map[string]string{
		"Esito: IN CORSO: la copia non è finita\r\n":           "non è finita",
		"Esito: INTERROTTA\r\n":                                "interrotta",
		"Esito: COMPLETATA CON ERRORI: 1 file non copiato\r\n": "con errori",
		"PC di origine: PC-VECCHIO\r\n":                        "non si sa se è completa",
		"Esito: COMPLETATA\r\n":                                "",
		"Esito: COMPLETATA (2 note)\r\n":                       "",
	}
	for rapporto, voluto := range casi {
		cont, _ := leggiCopia(t, copiaFinta(t, map[string]string{formato.NomeRapporto: rapportoVega + rapporto, "D/a.txt": "x"}))
		if voluto == "" && len(cont.Avvisi) != 0 || voluto != "" && (len(cont.Avvisi) != 1 || !strings.Contains(cont.Avvisi[0], voluto)) {
			t.Errorf("%q: avvisi %q, voluto %q", rapporto, cont.Avvisi, voluto)
		}
	}

	// Indice rovinato: la copia si legge lo stesso con le regole del vecchio Vega, e l'avviso lo dice.
	c := copiaFinta(t, map[string]string{formato.NomeRapporto: rapportoPolaris + "Esito: COMPLETATA\r\n",
		formato.NomeIndice: "{", "C/Users/mario/Desktop/a.txt": "x"})
	cont, per := leggiCopia(t, c)
	if len(cont.Avvisi) != 1 || !strings.Contains(cont.Avvisi[0], formato.NomeIndice) ||
		per["C/Users/mario/Desktop/a.txt"].Nota != "Desktop" {
		t.Errorf("indice rovinato: avvisi %q, elementi %+v", cont.Avvisi, per)
	}
}

// Quello che l'elenco delle impronte ha e la copia no, la copia l'ha perso: va detto.
func TestLeggiMancanti(t *testing.T) {
	riga := func(rel string) string { return strings.Repeat("ab", 32) + " *" + rel + "\n" }
	c := copiaFinta(t, map[string]string{
		formato.NomeRapporto: rapportoVega + "Esito: COMPLETATA\r\n",
		formato.NomeManifesto: riga("C/Users/mario/Documents/ancora qui.txt") + riga(`C\Users\mario\Documents\Lavoro\Sparito.docx`) +
			riga("./C/Users/mario/Downloads/archivio.PST") + riga("D/Dati/x.txt") + riga("../../in cima.txt") + riga(".") + riga(formato.NomeRapporto),
		"C/Users/mario/Documents/Ancora qui.txt": "uno",
	})
	cont, letti := leggiCopia(t, c)
	per, ordine := map[string]Elemento{}, []string{}
	for _, e := range cont.Mancanti {
		per[e.Rel], ordine = e, append(ordine, e.Rel)
	}
	if !slices.Equal(ordine, []string{"in cima.txt", "C/Users/mario/Documents/Lavoro/Sparito.docx", "C/Users/mario/Downloads/archivio.PST", "D/Dati/x.txt"}) {
		t.Errorf("ordine %q", ordine)
	}
	controllaPosizioni(t, per, map[string]posizione{
		"C/Users/mario/Documents/Lavoro/Sparito.docx": {`C:\Users\mario\Documents\Lavoro\Sparito.docx`, "mario", "Documents", "profilo", "", "Lavoro/Sparito.docx", 0},
		"C/Users/mario/Downloads/archivio.PST":        {`C:\Users\mario\Downloads\archivio.PST`, "mario", "", "pst", "", "archivio.PST", 3},
		"D/Dati/x.txt":                                {`D:\Dati\x.txt`, "", "", "fuori", `D:\Dati`, "x.txt", 0},
		"in cima.txt":                                 {"", "", "", "fuori", "", "in cima.txt", 0},
	})
	if letti["C/Users/mario/Documents/Ancora qui.txt"].Impronta == "" || len(letti) != 1 {
		t.Errorf("letti %+v", letti)
	}
	voluto := "Nella copia non ci sono più 4 file (il primo è in cima.txt): li elenca il rapporto del ritorno."
	if !slices.Equal(cont.Avvisi, []string{voluto}) {
		t.Errorf("avvisi %q\nvoluto %q", cont.Avvisi, voluto)
	}

	c = copiaFinta(t, map[string]string{formato.NomeRapporto: rapportoVega + "Esito: COMPLETATA\r\n", formato.NomeManifesto: riga("D/a.txt")})
	if cont, _ := leggiCopia(t, c); !slices.Equal(cont.Avvisi, []string{"Nella copia non c'è più un file: D/a.txt."}) {
		t.Errorf("un file solo: avvisi %q", cont.Avvisi)
	}

	// Quello che sta in una cartella che non si legge non si sa se manca.
	l := &lettore{Contenuto: &Contenuto{NonLette: []NonLetta{{"D/chiusa", os.ErrPermission}}}, lettere: true,
		impronte: map[string]formato.Riga{"d/chiusa/a.txt": {Rel: "D/chiusa/a.txt"}, "d/chiusa e aperta/b.txt": {Rel: "D/chiusa e aperta/b.txt"}}}
	if l.mancano(); len(l.Mancanti) != 1 || l.Mancanti[0].Rel != "D/chiusa e aperta/b.txt" {
		t.Errorf("con una cartella che non si legge: mancanti %+v", l.Mancanti)
	}
}

func TestLeggiErrori(t *testing.T) {
	c := copiaFinta(t, map[string]string{formato.NomeRapporto: rapportoVega + "Esito: COMPLETATA\r\n", "D/a/b.txt": "x"})
	ctx, annulla := context.WithCancel(context.Background())
	annulla()
	if _, err := Leggi(ctx, c); !errors.Is(err, context.Canceled) {
		t.Errorf("lettura annullata: %v", err)
	}
	sparita := c
	sparita.Percorso += " che non c'è"
	if _, err := Leggi(context.Background(), sparita); err == nil {
		t.Error("copia sparita: nessun errore")
	}

	if cont, _ := leggiCopia(t, copiaFinta(t, map[string]string{formato.NomeRapporto: rapportoVega})); len(cont.Vuote) != 0 {
		t.Errorf("copia con il solo rapporto: cartelle vuote %+v", cont.Vuote)
	}

	if runtime.GOOS == "windows" || os.Geteuid() == 0 {
		t.Log("cartella illeggibile non provata: qui i permessi non bastano a chiuderla")
		return
	}
	chiusa := filepath.Join(c.Percorso, "D", "a")
	if err := os.Chmod(chiusa, 0); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.Chmod(chiusa, 0o755) })
	cont, _ := leggiCopia(t, c)
	if len(cont.NonLette) != 1 || cont.NonLette[0].Rel != "D/a" || cont.NonLette[0].Err == nil ||
		len(cont.Avvisi) != 1 || !strings.Contains(cont.Avvisi[0], "1 cartella") {
		t.Errorf("cartella illeggibile: %+v, avvisi %q", cont.NonLette, cont.Avvisi)
	}
	if len(cont.Vuote) != 0 {
		t.Errorf("una cartella che non si legge non è vuota: %+v", cont.Vuote)
	}
}

func TestLeggiCollegamenti(t *testing.T) {
	c := copiaFinta(t, map[string]string{formato.NomeRapporto: rapportoVega + "Esito: COMPLETATA\r\n", "D/a.txt": "x"})
	fuori := t.TempDir()
	if err := os.WriteFile(filepath.Join(fuori, "segreto.txt"), nil, 0o666); err != nil {
		t.Fatal(err)
	}
	for nome, dove := range map[string]string{"cartella": fuori, "file": filepath.Join(fuori, "segreto.txt")} {
		if err := os.Symlink(dove, filepath.Join(c.Percorso, "D", nome)); err != nil {
			t.Skip("link simbolici non permessi qui")
		}
	}
	cont, per := leggiCopia(t, c)
	if len(per) != 3 || per["D/a.txt"].Escluso != "" {
		t.Errorf("la copia ha un file e due collegamenti, letti %d: %s", len(per), fmt.Sprint(per))
	}
	for _, nome := range []string{"cartella", "file"} { // non si seguono, e si dice
		if e := per["D/"+nome]; e.Escluso != regolaCollegamento || e.Byte != 0 || e.Resto != nome {
			t.Errorf("collegamento %s: %+v", nome, e)
		}
	}
	if len(cont.Vuote) != 0 {
		t.Errorf("cartelle vuote %+v", cont.Vuote)
	}
	// Un utente di cui è rimasto solo un collegamento non si propone.
	anna := filepath.Join(c.Percorso, "C/Users/anna/Documents")
	if err := errors.Join(os.MkdirAll(anna, 0o777), os.Symlink(fuori, filepath.Join(anna, "link"))); err != nil {
		t.Fatal(err)
	}
	if cont, _ := leggiCopia(t, c); len(cont.Profili) != 0 {
		t.Errorf("profili %q", cont.Profili)
	}
}
