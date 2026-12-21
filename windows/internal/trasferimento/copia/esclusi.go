package copia

import (
	"os"
	"path/filepath"
	"slices"
	"strings"

	"lanterna/internal/trasferimento/formato"
)

// Regole di esclusione, con i testi del vecchio Vega (§5.2 e §5.4 di motore.md).
const (
	regolaRegistro        = "File di sistema di Windows (registro dell'utente, memoria virtuale)"
	regolaOffice          = "File di blocco temporanei di Office (~$...)"
	regolaCartelleSistema = "Cartelle di sistema (Cestino, punti di ripristino)"
	regolaCopie           = "Copie già presenti sull'unità (cartelle SalvaDati_…)"
)

// fileDiMemoria sono i file della memoria di Windows nella radice di un'unità.
var fileDiMemoria = []string{"hiberfil.sys", "pagefile.sys", "swapfile.sys", "dumpstack.log", "dumpstack.log.tmp"}

// Regola dice perché il file nome, nella cartella dir, non si copia (§5.4 di motore.md); "" se si copia.
func Regola(dir, nome string, dimensione int64, inRadice bool) string {
	n := strings.ToLower(nome)
	switch {
	case inRadice && slices.Contains(fileDiMemoria, n):
		return regolaRegistro
	case (strings.HasPrefix(n, "ntuser.dat") || n == "ntuser.ini" || n == "ntuser.pol") && esiste(filepath.Join(dir, "NTUSER.DAT")):
		return regolaRegistro
	case strings.HasPrefix(n, "usrclass.dat") &&
		strings.Contains(strings.ToLower(filepath.ToSlash(filepath.Join(dir, nome))), "/microsoft/windows"):
		return regolaRegistro
	case strings.HasPrefix(n, "~$") && dimensione <= 4096:
		return regolaOffice
	}
	return ""
}

// regolaCartella dice perché la cartella nome, dentro dir, non si copia (§5.2 di motore.md); "" se si copia. copia è
// la cartella della copia; stessaUnita dice se dir sta sull'unità della destinazione.
func regolaCartella(dir, nome string, inRadice, stessaUnita bool, copia string) string {
	switch {
	case chiave(filepath.Join(dir, nome)) == chiave(copia):
		return regolaCopie
	case CartellaDiSistema(nome, inRadice):
		return regolaCartelleSistema
	case inRadice && stessaUnita && strings.HasPrefix(strings.ToLower(nome), strings.ToLower(formato.PrefissoCopia)):
		return regolaCopie
	}
	return ""
}

func esiste(p string) bool {
	_, err := os.Lstat(p)
	return err == nil
}
