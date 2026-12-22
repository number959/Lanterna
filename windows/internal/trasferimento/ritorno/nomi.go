package ritorno

import (
	"fmt"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"unicode/utf16"

	"lanterna/internal/trasferimento/formato"
)

// riservati sono i nomi che Windows tiene per i dispositivi, anche con un'estensione («CON.txt»).
var riservati = regexp.MustCompile(`(?i)^(con|prn|aux|nul|conin\$|conout\$|(com|lpt)[1-9¹²³]) *(\.|$)`)

// CorreggiNome dà un nome che Windows accetta: «_» al posto dei caratteri vietati, niente punti e spazi in fondo, «_»
// dopo i nomi riservati. Il file non si scarta mai. Il secondo valore dice se il nome è cambiato.
func CorreggiNome(nome string) (string, bool) {
	n := strings.Map(func(r rune) rune {
		if r < 32 || strings.ContainsRune(`<>:"/\|?*`, r) {
			return '_'
		}
		return r
	}, nome)
	if n = strings.TrimRight(n, " ."); n == "" {
		n = "_"
	}
	if riservati.MatchString(n) {
		prima, dopo, punto := strings.Cut(n, ".")
		if n = prima + "_"; punto {
			n += "." + dopo
		}
	}
	return n, n != nome
}

// EsclusoDalRitorno dice perché un file della copia non torna mai sul PC nuovo (§7.2, punto 9, del progetto); "" se
// torna. inNota è vero per i file che stanno direttamente in una cartella nota che sul PC nuovo c'è già.
func EsclusoDalRitorno(rel string, byte int64, inNota bool) string {
	n := strings.ToLower(path.Base(rel))
	switch {
	case strings.HasPrefix(n, "ntuser."), strings.HasPrefix(n, "usrclass.dat"):
		return "registro di Windows del vecchio profilo"
	case strings.HasPrefix(n, "~$") && byte <= 4096:
		return "file di blocco temporaneo di Office"
	case n == "thumbs.db", n == "ehthumbs.db":
		return "anteprime di Windows, che si ricreano da sole"
	case strings.HasSuffix(n, ".ost"):
		return "cache di Outlook (.ost), che si ricrea da sola"
	case strings.HasSuffix(n, formato.SuffissoParziale), strings.HasSuffix(n, parziVega):
		return "file rimasto a metà"
	case n == "desktop.ini" && inNota:
		return "aspetto della cartella: resta quello del PC nuovo"
	}
	return ""
}

// Margine è lo spazio da lasciare libero su un disco del PC nuovo: 2 GB o il 5% del disco, il più grande dei due.
func Margine(totale int64) int64 { return max(2e9, totale/20) }

// NomeDalPCVecchio è il nome con cui arriva un file quando sul PC nuovo ce n'è già uno diverso: «a (dal PC vecchio).txt»,
// poi «a (dal PC vecchio 2).txt» e così via.
func NomeDalPCVecchio(nome string, n int) string {
	est := filepath.Ext(nome)
	if est == nome || strings.Contains(est, " ") { // «.gitignore», «Relazione 2.0 finale»: come Esplora file
		est = ""
	}
	coda := " (dal PC vecchio)" + est
	if n > 1 {
		coda = fmt.Sprintf(" (dal PC vecchio %d)%s", n, est)
	}
	return accorcia(strings.TrimSuffix(nome, est), 255-lunghezza(coda)) + coda
}

// lunghezza conta i caratteri come Windows, in unità UTF-16.
func lunghezza(s string) int { return len(utf16.Encode([]rune(s))) }

// accorcia taglia s a n caratteri di Windows, senza dividere una coppia UTF-16.
func accorcia(s string, n int) string {
	for i, r := range s {
		if n -= utf16.RuneLen(r); n < 0 {
			return s[:i]
		}
	}
	return s
}
