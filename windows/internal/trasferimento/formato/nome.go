// Package formato contiene nomi, file e testi delle copie di «Trasferimento dati». Il formato è quello del vecchio
// STARNET Vega, che il launcher STARNET.exe e SalvaDati.iso sanno leggere (docs/superpowers/specs/
// 2026-12-21-trasferimento-dati-design.md §8).
package formato

import (
	"fmt"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"golang.org/x/text/unicode/norm"
)

// PrefissoCopia apre il nome di ogni cartella di copia.
const PrefissoCopia = "SalvaDati_"

var (
	// lettere sono le lettere che la scomposizione degli accenti non riporta a una lettera latina.
	lettere = strings.NewReplacer("ß", "ss", "æ", "ae", "Æ", "AE", "ø", "o", "Ø", "O", "œ", "oe", "Œ", "OE",
		"ł", "l", "Ł", "L", "đ", "d", "Đ", "D", "þ", "th", "Þ", "TH")
	ripetuti = regexp.MustCompile(`[._]{2,}`)
)

// PulisciNome rende il nome scritto dal tecnico adatto alla cartella della copia (§5 di salvadati.md, colonna
// «Proposta»): accenti tolti senza perdere la lettera, spazi diventati «_», solo lettere latine, cifre, «-», «.» e «_»,
// punti e «_» ripetuti ridotti a uno, al massimo 40 caratteri. Se non resta niente usa il ripiego (il nome del PC),
// pulito allo stesso modo, e infine «PC».
func PulisciNome(nome, ripiego string) string {
	if s := pulisci(nome); s != "" {
		return s
	}
	if s := pulisci(ripiego); s != "" {
		return s
	}
	return "PC"
}

func pulisci(s string) string {
	var b strings.Builder
	// Dopo la scomposizione i segni degli accenti sono caratteri a parte: il filtro li toglie con il resto.
	for _, r := range lettere.Replace(norm.NFD.String(s)) {
		switch {
		case r == ' ' || r == '_':
			b.WriteByte('_')
		case r == '-' || r == '.' || '0' <= r && r <= '9' || 'a' <= r && r <= 'z' || 'A' <= r && r <= 'Z':
			b.WriteRune(r)
		}
	}
	s = ripetuti.ReplaceAllStringFunc(b.String(), func(m string) string {
		if strings.Contains(m, "_") {
			return "_"
		}
		return "."
	})
	s = strings.Trim(s, "._")
	if len(s) > 40 {
		s = strings.Trim(s[:40], "._")
	}
	return s
}

// NomeCopia è il nome della cartella della copia: SalvaDati_<nome>_<AAAA-MM-GG>_<HHMM>, con l'ora di quando.
func NomeCopia(nome string, quando time.Time) string {
	return PrefissoCopia + nome + quando.Format("_2006-01-02_1504")
}

// NomeLibero dà il percorso della cartella nuova nella radice: se quella del minuto di quando esiste già prova i
// minuti dopo, come il vecchio Vega (mai «_2»), fino a 600 volte.
func NomeLibero(radice, nome string, quando time.Time, esiste func(percorso string) bool) (string, error) {
	for i := range 600 {
		p := filepath.Join(radice, NomeCopia(nome, quando.Add(time.Duration(i)*time.Minute)))
		if !esiste(p) {
			return p, nil
		}
	}
	return "", fmt.Errorf("Non trovo un nome libero per la copia in %s: ci sono già troppe copie con questo nome.",
		radice)
}
