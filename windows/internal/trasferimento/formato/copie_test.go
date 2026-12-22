package formato

import (
	"encoding/binary"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"unicode/utf16"

	"golang.org/x/text/encoding/charmap"
)

// copiaFinta crea in radice la cartella nome con i file dati.
func copiaFinta(t *testing.T, radice, nome string, file map[string]string) string {
	t.Helper()
	dir := filepath.Join(radice, nome)
	if err := os.MkdirAll(dir, 0o777); err != nil {
		t.Fatal(err)
	}
	for n, testo := range file {
		if err := os.WriteFile(filepath.Join(dir, n), []byte(testo), 0o666); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func utf16LE(s string) string {
	b := []byte{0xFF, 0xFE}
	for _, u := range utf16.Encode([]rune(s)) {
		b = binary.LittleEndian.AppendUint16(b, u)
	}
	return string(b)
}

func TestRiconosci(t *testing.T) {
	radice := t.TempDir()
	quando := time.Date(2026, 12, 21, 15, 30, 0, 0, time.Local)
	polaris := "\uFEFFSTARNET Polaris 0.15.0 - Rapporto della copia\r\n\r\n"
	vega := "STARNET Vega per Windows 1.3.0 - Rapporto della copia\r\n"
	ansi, err := charmap.Windows1252.NewEncoder().String(vega + "Esito: INTERROTTA: è mancata la corrente\r\nPC di origine: PC-È\r\n")
	if err != nil {
		t.Fatal(err)
	}
	// Più lungo dei 256 KiB letti, senza BOM, con una «è» a cavallo del limite.
	lungo := vega + "Esito: COMPLETATA\r\nPC di origine: PC-È\r\n"
	lungo += strings.Repeat("a", limiteRapporto-1-len(lungo)) + "è\r\nTOTALE: copiati 1 file, 1 B\r\n"

	casi := []struct {
		nome      string
		file      map[string]string
		origine   Origine
		pc        string
		stato     Stato
		manifesto string
	}{
		{"SalvaDati_PC-RECEPTION_2026-12-21_1530", map[string]string{
			NomeRapporto: polaris + "Esito: COMPLETATA\r\nPC di origine: PC-RECEPTION\r\nTOTALE: copiati 3 file, 1,2 KB\r\n",
			NomeIndice:   "{}", NomeManifesto: "",
		}, OriginePolaris, "PC-RECEPTION", StatoOK, NomeManifesto},
		// Polaris senza indice (rapporto provvisorio): basta la prima riga.
		{"SalvaDati_PROVVISORIA_2026-12-21_1530", map[string]string{
			NomeRapporto: polaris + "Esito: IN CORSO\r\nPC di origine: PC-1\r\n",
		}, OriginePolaris, "PC-1", StatoIncompleta, ""},
		{"SalvaDati_UFFICIO_2026-12-21_1530", map[string]string{
			NomeRapporto:  vega + "Esito: COMPLETATA CON ERRORI: 2 file non copiati\r\nPC di origine: UFFICIO\r\n",
			NomeManifesto: "",
		}, OrigineVega, "UFFICIO", StatoAvvisi, NomeManifesto},
		{"SalvaDati_UFFICIO2_2026-12-21_1530", map[string]string{
			NomeRapporto: "RAPPORTO SALVADATI 1.0\n" + strings.Repeat("=", 72) + "\nEsito: COMPLETATA\n" +
				"Inizio: 21/12/2026 15:30   Fine: 21/12/2026 16:00   Durata: 30 min\n\nPC di origine:  UFFICIO2\n",
			NomeManifestoMD5: "",
		}, OrigineISO, "UFFICIO2", StatoOK, NomeManifestoMD5},
		// Copia dell'ISO aggiornata da Polaris: decide l'indice.
		{"SalvaDati_AGGIORNATA_2026-12-21_1530", map[string]string{
			NomeRapporto: polaris + "Esito: COMPLETATA\r\nPC di origine: PC-2\r\n",
			NomeIndice:   "{}", NomeManifesto: "", NomeManifestoMD5: "",
		}, OriginePolaris, "PC-2", StatoOK, NomeManifesto},
		{"SalvaDati_SOLOMD5_2026-12-21_1530", map[string]string{NomeManifestoMD5: ""}, OrigineISO, "", StatoSconosciuto, NomeManifestoMD5},
		// L'ISO senza verifica non scrive il .md5: basta la prima riga.
		{"SalvaDati_SENZAVERIFICA_2026-12-21_1530", map[string]string{
			NomeRapporto: "RAPPORTO SALVADATI 1.0\nEsito: COMPLETATA\n\nPC di origine:  UFFICIO3\n",
		}, OrigineISO, "UFFICIO3", StatoOK, ""},
		// Copia di Vega ripresa dall'ISO: vale il manifesto dell'ultimo giro.
		{"SalvaDati_RIPRESA_2026-12-21_1530", map[string]string{
			NomeRapporto:     "RAPPORTO SALVADATI 1.0\nEsito: COMPLETATA\n\nPC di origine:  UFFICIO4\n",
			NomeManifestoMD5: "", NomeManifesto: "",
		}, OrigineISO, "UFFICIO4", StatoOK, NomeManifestoMD5},
		{"SalvaDati_PC16_2026-12-21_1530", map[string]string{
			NomeRapporto: utf16LE(vega + "Esito: COMPLETATA\r\nPC di origine: PC-16\r\n"),
		}, OrigineVega, "PC-16", StatoOK, ""},
		{"SalvaDati_ANSI_2026-12-21_1530", map[string]string{NomeRapporto: ansi}, OrigineVega, "PC-È", StatoInterrotta, ""},
		{"SalvaDati_LUNGO_2026-12-21_1530", map[string]string{NomeRapporto: lungo}, OrigineVega, "PC-È", StatoOK, ""},
	}
	for _, c := range casi {
		dir := copiaFinta(t, radice, c.nome, c.file)
		copia, ok := Riconosci(dir)
		if !ok {
			t.Errorf("%s: non riconosciuta", c.nome)
			continue
		}
		if copia.Origine != c.origine || copia.Chiave.PC != c.pc || copia.Chiave.Stato != c.stato ||
			copia.Manifesto != c.manifesto || copia.Percorso != dir || copia.Nome != c.nome || !copia.Data.Equal(quando) {
			t.Errorf("%s: %+v", c.nome, copia)
		}
	}
	if c, _ := Riconosci(filepath.Join(radice, "SalvaDati_ANSI_2026-12-21_1530")); !strings.Contains(c.Chiave.Esito, "è mancata") {
		t.Errorf("esito ANSI: %q", c.Chiave.Esito)
	}

	foto := copiaFinta(t, radice, "SalvaDati_X_2026-01-01_1200", map[string]string{"foto.jpg": "x"})
	if c, ok := Riconosci(foto); ok {
		t.Errorf("il nome da solo non basta: %+v", c)
	}

	// Senza la data nel nome (o con una data impossibile) vale la modifica della cartella.
	modifica := time.Date(2025, 5, 6, 7, 8, 0, 0, time.Local)
	for _, nome := range []string{"Backup Mario", "SalvaDati_X_2026-13-01_1200"} {
		dir := copiaFinta(t, radice, nome, map[string]string{NomeManifesto: ""})
		if err := os.Chtimes(dir, modifica, modifica); err != nil {
			t.Fatal(err)
		}
		c, ok := Riconosci(dir)
		if !ok || c.Origine != OrigineVega || c.Manifesto != NomeManifesto || c.Chiave.Stato != StatoSconosciuto ||
			!c.Data.Equal(modifica) {
			t.Errorf("%s: %+v (%v)", nome, c, ok)
		}
	}
}

func TestCercaCopie(t *testing.T) {
	a, b := t.TempDir(), t.TempDir()
	rapporto := map[string]string{NomeRapporto: "STARNET Polaris 0.15.0 - Rapporto della copia\r\nEsito: COMPLETATA\r\n"}
	copiaFinta(t, a, "SalvaDati_A_2026-01-01_1000", rapporto)
	copiaFinta(t, a, "SalvaDati_C_2026-03-01_1000", rapporto)
	copiaFinta(t, b, "SalvaDati_B_2026-02-01_1000", rapporto)
	copiaFinta(t, b, "Foto", map[string]string{"a.jpg": "x"})
	copiaFinta(t, filepath.Join(b, "Archivio"), "SalvaDati_D_2026-04-01_1000", rapporto) // non al primo livello

	var nomi []string
	for _, c := range CercaCopie([]string{a, filepath.Join(a, "manca"), b}) {
		nomi = append(nomi, c.Nome)
	}
	if n := strings.Join(nomi, " "); n != "SalvaDati_C_2026-03-01_1000 SalvaDati_B_2026-02-01_1000 SalvaDati_A_2026-01-01_1000" {
		t.Errorf("copie trovate: %s", n)
	}
}

// §13.4 di mega.md: l'elenco delle copie dice com'è andato l'ultimo caricamento, anche quelli del vecchio Vega.
func TestRiconosciMEGA(t *testing.T) {
	radice := t.TempDir()
	leggi := func(nome string, rapporto *string) *CopiaMEGA {
		t.Helper()
		file := map[string]string{NomeRapporto: "STARNET Polaris 0.15.0 - Rapporto della copia\r\nEsito: COMPLETATA\r\n"}
		if rapporto != nil {
			file[NomeRapportoMEGA] = *rapporto
		}
		c, ok := Riconosci(copiaFinta(t, radice, nome, file))
		if !ok {
			t.Fatalf("%s: non riconosciuta", nome)
		}
		return c.Mega
	}
	if m := leggi("mai", nil); m != nil {
		t.Errorf("senza caricamenti: %+v", m)
	}
	testa := "\uFEFFSTARNET Vega per Windows 1.3.0 - Caricamento su MEGA\r\n====\r\n\r\n"
	intero := testa + "Esito: COMPLETATO\r\nCaricamento completato. Tutti i 3 file della copia.\r\n\r\n" +
		"Copia: E:\\SalvaDati_CAFFÈ_2026-12-20_1700\r\nAccount MEGA: copie@esempio.it\r\n" +
		"Cartella su MEGA: Cloud Drive/SalvaDati/SalvaDati_CAFFÈ_2026-12-20_1700\r\n" +
		"Inizio: 20/12/2026 17:58   Fine: 20/12/2026 18:02   Durata: 4 min\r\n"
	voluto := CopiaMEGA{Stato: "ok", Account: "copie@esempio.it", Dove: "SalvaDati/SalvaDati_CAFFÈ_2026-12-20_1700", Quando: "20/12/2026 18:02"}
	if m := leggi("intero", &intero); m == nil || *m != voluto {
		t.Errorf("letto %+v, voluto %+v", m, voluto)
	}
	// Oltre i primi 8 KiB non si guarda, e il taglio non rovina gli accenti di prima.
	lungo := intero + strings.Repeat("è", 8<<10) + "\r\nAccount MEGA: altro@esempio.it\r\n"
	if m := leggi("lungo", &lungo); m == nil || *m != voluto {
		t.Errorf("rapporto lungo: %+v", m)
	}
	for esito, stato := range map[string]string{
		"COMPLETATO (con note)": "note", "COMPLETATO CON ERRORI": "errori", "INTERROTTO": "interrotta", "NON AVVIATO": "bloccato",
		"COMPLETATO, credo": "sconosciuto", "": "sconosciuto",
	} {
		r := testa + "Esito: " + esito + "\r\n"
		if m := leggi("esito", &r); m == nil || *m != (CopiaMEGA{Stato: stato}) {
			t.Errorf("esito %q: %+v, voluto %q", esito, m, stato)
		}
	}
	vuoto := ""
	if m := leggi("vuoto", &vuoto); m == nil || m.Stato != "sconosciuto" {
		t.Errorf("rapporto vuoto: %+v", m)
	}
}
