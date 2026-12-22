package formato

import (
	"encoding/binary"
	"fmt"
	"math/big"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"
	"unicode/utf8"

	"golang.org/x/text/encoding/charmap"
)

// Stato riassume l'esito di una copia come le etichette del launcher (§3.4 di salvadati.md).
type Stato string

const (
	StatoOK          Stato = "ok"
	StatoNote        Stato = "note"
	StatoAvvisi      Stato = "avvisi"
	StatoIncompleta  Stato = "incompleta"
	StatoInterrotta  Stato = "interrotta"
	StatoSconosciuto Stato = "sconosciuto"
)

// Chiave sono le righe del rapporto che leggono il launcher, SalvaDati.iso e Polaris (§3.3 di salvadati.md).
type Chiave struct {
	Esito  string `json:"esito"`  // valore dopo «Esito:», senza spazi ai lati
	PC     string `json:"pc"`     // valore dopo «PC di origine:»
	Totale string `json:"totale"` // valore dopo «TOTALE:»
	Stato  Stato  `json:"stato"`
}

// LeggiTesto decodifica un rapporto come Text.ReadAuto del launcher (launcher/src/Util.cs:349-357): BOM UTF-16LE,
// UTF-16BE o UTF-8; UTF-16LE senza BOM; UTF-8 valido; altrimenti Windows-1252.
func LeggiTesto(b []byte) string {
	switch {
	case len(b) >= 2 && b[0] == 0xFF && b[1] == 0xFE:
		return da16(b[2:], binary.LittleEndian)
	case len(b) >= 2 && b[0] == 0xFE && b[1] == 0xFF:
		return da16(b[2:], binary.BigEndian)
	case len(b) >= 3 && b[0] == 0xEF && b[1] == 0xBB && b[2] == 0xBF:
		return string(b[3:])
	case len(b) >= 4 && b[1] == 0 && b[3] == 0 && b[0] != 0:
		return da16(b, binary.LittleEndian)
	case utf8.Valid(b):
		return string(b)
	}
	s, _ := charmap.Windows1252.NewDecoder().Bytes(b) // ogni byte ha un carattere: niente errori
	return string(s)
}

func da16(b []byte, ordine binary.ByteOrder) string {
	u := make([]uint16, len(b)/2)
	for i := range u {
		u[i] = ordine.Uint16(b[2*i:])
	}
	return string(utf16.Decode(u))
}

// RigheChiave legge le righe chiave come il launcher: righe senza spazi ai lati, confronto esatto con le maiuscole;
// vince il primo «Esito:», l'ultimo «PC di origine:» non vuoto e l'ultimo «TOTALE:».
func RigheChiave(testo string) Chiave {
	var c Chiave
	for _, riga := range strings.Split(testo, "\n") {
		riga = strings.TrimSpace(riga)
		if v, ok := strings.CutPrefix(riga, "Esito:"); ok && c.Esito == "" {
			c.Esito = strings.TrimSpace(v)
		} else if v, ok := strings.CutPrefix(riga, "PC di origine:"); ok && strings.TrimSpace(v) != "" {
			c.PC = strings.TrimSpace(v)
		} else if v, ok := strings.CutPrefix(riga, "TOTALE:"); ok {
			c.Totale = strings.TrimSpace(v)
		}
	}
	c.Stato = StatoDa(c.Esito)
	return c
}

// StatoDa classifica l'esito come il launcher e il vecchio Vega (§15.6 di motore.md): inizio dell'esito in maiuscolo.
func StatoDa(esito string) Stato {
	e := strings.ToUpper(esito)
	switch {
	case strings.HasPrefix(e, "COMPLETATA CON ERRORI"):
		return StatoAvvisi
	case strings.HasPrefix(e, "COMPLETATA ("):
		return StatoNote
	case strings.HasPrefix(e, "COMPLETATA"):
		return StatoOK
	case strings.HasPrefix(e, "IN CORSO"):
		return StatoIncompleta
	case strings.HasPrefix(e, "INTERROTTA"):
		return StatoInterrotta
	}
	return StatoSconosciuto
}

// RigaSicura premette «· » a una riga che, senza spazi ai lati, comincia come una riga chiave: così un nome di
// cartella come «Esito: finto» non cambia quello che il launcher legge nel rapporto.
func RigaSicura(riga string) string {
	r := strings.ToLower(strings.TrimSpace(riga))
	for _, chiave := range []string{"esito:", "pc di origine:", "totale:"} {
		if strings.HasPrefix(r, chiave) {
			return "· " + riga
		}
	}
	return riga
}

// Dimensione scrive i byte come sizeText dell'interfaccia (core/src/engine/space.ts): unità decimali, una cifra
// decimale, virgola.
func Dimensione(b int64) string {
	if b <= 0 {
		return "0 B"
	}
	if b < 1000 {
		return strconv.FormatInt(b, 10) + " B"
	}
	unita := []string{"KB", "MB", "GB", "TB", "PB"}
	v, i := float64(b)/1000, 0
	for v >= 999.95 && i < len(unita)-1 {
		v /= 1000
		i++
	}
	return unaCifra(v) + " " + unita[i]
}

// unaCifra arrotonda come toFixed(1) di JavaScript, sul valore esatto del float64 e a metà verso l'alto: il rapporto
// dice gli stessi numeri della pagina (1250 byte: «1,3 KB», 1150 byte: «1,1 KB»).
func unaCifra(v float64) string {
	f := new(big.Float).SetPrec(128).SetFloat64(v)
	f.Mul(f, big.NewFloat(10)).Add(f, big.NewFloat(0.5))
	d, _ := f.Int64() // v è positivo: troncare è arrotondare per difetto
	return strconv.FormatInt(d/10, 10) + "," + strconv.FormatInt(d%10, 10)
}

// Numero scrive un intero con il punto delle migliaia, come thousands di core/src/engine/fmt.ts.
func Numero(n int64) string {
	s, segno := strconv.FormatInt(n, 10), ""
	if n < 0 {
		s, segno = s[1:], "-"
	}
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "." + s[i:]
	}
	return segno + s
}

// Plurale scrive «1 file non copiato» o «3 file non copiati».
func Plurale(n int64, uno, molti string) string {
	if n == 1 {
		return "1 " + uno
	}
	return Numero(n) + " " + molti
}

// Durata scrive una durata come fmtDuration del vecchio Vega (§13.4 di motore.md), in secondi interi.
func Durata(d time.Duration) string {
	s := int64(d / time.Second)
	switch {
	case s >= 3600:
		return fmt.Sprintf("%d h %d min", s/3600, s%3600/60)
	case s >= 60:
		return fmt.Sprintf("%d min %d s", s/60, s%60)
	}
	return fmt.Sprintf("%d s", s)
}
