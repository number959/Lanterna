package formato

import (
	"strings"
	"testing"
	"time"
	"unicode/utf16"
)

// sedici scrive s in UTF-16, little o big endian, senza BOM.
func sedici(s string, big bool) []byte {
	var b []byte
	for _, u := range utf16.Encode([]rune(s)) {
		if big {
			b = append(b, byte(u>>8), byte(u))
		} else {
			b = append(b, byte(u), byte(u>>8))
		}
	}
	return b
}

func TestLeggiTesto(t *testing.T) {
	const testo = "Esito: COMPLETATA è\r\n"
	casi := []struct {
		nome string
		b    []byte
	}{
		{"UTF-16LE con BOM", append([]byte{0xFF, 0xFE}, sedici(testo, false)...)},
		{"UTF-16BE con BOM", append([]byte{0xFE, 0xFF}, sedici(testo, true)...)},
		{"UTF-8 con BOM", append([]byte{0xEF, 0xBB, 0xBF}, testo...)},
		{"UTF-16LE senza BOM", sedici(testo, false)},
		{"UTF-8 senza BOM", []byte(testo)},
		{"Windows-1252", []byte("Esito: COMPLETATA \xe8\r\n")},
	}
	for _, c := range casi {
		if got := LeggiTesto(c.b); got != testo {
			t.Errorf("%s: %q", c.nome, got)
		}
	}
}

func TestRigheChiave(t *testing.T) {
	testo := "STARNET Polaris 0.15.0 - Rapporto della copia\r\n" +
		"Esito: COMPLETATA: tutti i 3 file copiati e verificati\r\n" +
		"   PC di origine: PC-RECEPTION  \r\n" +
		"TOTALE: copiati 3 file, 10 B\r\n" +
		"  Esito: un'altra riga\n" +
		"PC di origine:   \n" +
		"esito: in minuscolo non conta\n" +
		"TOTALE: copiati 4 file\n"
	want := Chiave{Esito: "COMPLETATA: tutti i 3 file copiati e verificati", PC: "PC-RECEPTION",
		Totale: "copiati 4 file", Stato: StatoOK}
	if got := RigheChiave(testo); got != want {
		t.Errorf("RigheChiave = %+v\nvoglio %+v", got, want)
	}

	// Il rapporto di SalvaDati.iso (§2.5 di salvadati.md): due spazi dopo «PC di origine:».
	iso := "RAPPORTO SALVADATI 1.0\n" + strings.Repeat("=", 72) + "\n" +
		"Esito: COMPLETATA CON ERRORI (vedi elenco sotto)\n" +
		"Inizio: 30/11/2026 09:10   Fine: 30/11/2026 10:02   Durata: 52 min\n\n" +
		"PC di origine:  PC-UFFICIO\n"
	if got := RigheChiave(iso); got.PC != "PC-UFFICIO" || got.Stato != StatoAvvisi {
		t.Errorf("rapporto dell'ISO: %+v", got)
	}
	if got := RigheChiave(""); got != (Chiave{Stato: StatoSconosciuto}) {
		t.Errorf("rapporto vuoto: %+v", got)
	}
}

func TestStatoDa(t *testing.T) {
	casi := map[string]Stato{
		"COMPLETATA CON ERRORI: 2 file non copiati":                      StatoAvvisi,
		"COMPLETATA (con note: 3 file solo online non copiati)":          StatoNote,
		"COMPLETATA: tutti i 12 file copiati":                            StatoOK,
		"IN CORSO (se leggi questa riga la copia non è terminata)":       StatoIncompleta,
		"INTERROTTA dall'utente: copiati 5 file su 12":                   StatoInterrotta,
		"COMPLETATA CON ERRORI (vedi elenco sotto)":                      StatoAvvisi,
		"COMPLETATA (alcuni file OneDrive non erano presenti sul PC: …)": StatoNote,
		"completata":                             StatoOK,
		"rapporto non leggibile: accesso negato": StatoSconosciuto,
		"":                                       StatoSconosciuto,
	}
	for esito, want := range casi {
		if got := StatoDa(esito); got != want {
			t.Errorf("StatoDa(%q) = %q, voglio %q", esito, got, want)
		}
	}
}

func TestRigaSicura(t *testing.T) {
	casi := map[string]string{
		"TOTALE: 3":         "· TOTALE: 3",
		"  esito: x":        "·   esito: x",
		"PC di origine: y":  "· PC di origine: y",
		`C:\Esito: x`:       `C:\Esito: x`,
		"Esito della copia": "Esito della copia",
	}
	for riga, want := range casi {
		if got := RigaSicura(riga); got != want {
			t.Errorf("RigaSicura(%q) = %q, voglio %q", riga, got, want)
		}
	}
}

func TestFormatiNumeri(t *testing.T) {
	dimensioni := map[int64]string{0: "0 B", -5: "0 B", 999: "999 B", 1500: "1,5 KB", 999950: "1,0 MB",
		8200000000: "8,2 GB", 1250: "1,3 KB", 1150: "1,1 KB", 999949: "999,9 KB"}
	for b, want := range dimensioni {
		if got := Dimensione(b); got != want {
			t.Errorf("Dimensione(%d) = %q, voglio %q", b, got, want)
		}
	}
	numeri := map[int64]string{0: "0", 999: "999", 12430: "12.430", 1234567: "1.234.567", -1234: "-1.234"}
	for n, want := range numeri {
		if got := Numero(n); got != want {
			t.Errorf("Numero(%d) = %q, voglio %q", n, got, want)
		}
	}
	durate := map[time.Duration]string{0: "0 s", 9 * time.Second: "9 s", 125 * time.Second: "2 min 5 s",
		3725 * time.Second: "1 h 2 min", 3600 * time.Second: "1 h 0 min"}
	for d, want := range durate {
		if got := Durata(d); got != want {
			t.Errorf("Durata(%v) = %q, voglio %q", d, got, want)
		}
	}
}
