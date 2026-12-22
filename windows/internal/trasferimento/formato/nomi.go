package formato

import (
	"fmt"
	"hash/crc32"
	"regexp"
	"strings"
	"unicode/utf16"
)

// Nomi dei file che Polaris scrive nella cartella della copia.
const (
	NomeRapporto     = "Rapporto_SalvaDati.txt"
	NomeRapportoHTML = "Rapporto_SalvaDati.html"
	NomeManifesto    = "Verifica_SalvaDati.sha256"
	NomeManifestoMD5 = "Verifica_SalvaDati.md5"
	NomeProblemi     = "Elenco_problemi.csv"
	NomeIndice       = "SalvaDati_indice.json"
	NomeBlocco       = "Polaris_in_uso.json"
	NomeVentoy       = ".ventoyignore"
	NomeStatoMEGA    = "Caricamento_MEGA.stato"
	NomeRapportoMEGA = "Caricamento_MEGA.txt"
	SuffissoParziale = ".polaris-parziale"
)

// servizio sono i file di Polaris, del vecchio Vega e dell'ISO (§7.4 di
// salvadati.md).
var servizio = []string{
	NomeRapporto, NomeRapporto + ".tmp", NomeRapportoHTML, NomeManifesto, NomeManifestoMD5, NomeProblemi,
	NomeIndice, NomeBlocco, NomeVentoy, NomeStatoMEGA, NomeRapportoMEGA, "SalvaDati_stato.json", ".vega-prova",
}

var rapportoRitorno = regexp.MustCompile(`(?i)^Rapporto_ritorno_.+\.(txt|html|csv)$`)

// FileDiServizio dice se rel, relativo alla cartella della copia, è un file
// che Polaris, il vecchio Vega o l'ISO scrivono lì. Vale solo nella cartella
// principale: più in basso lo stesso nome è un file dell'utente.
func FileDiServizio(rel string) bool {
	if strings.ContainsAny(rel, `/\`) {
		return false
	}
	for _, n := range servizio {
		if strings.EqualFold(rel, n) {
			return true
		}
	}
	return rapportoRitorno.MatchString(rel)
}

// Parziale dice se nome è di un file rimasto a metà: di Polaris o del vecchio Vega.
func Parziale(nome string) bool {
	n := strings.ToLower(nome)
	return strings.HasSuffix(n, SuffissoParziale) || strings.HasSuffix(n, ".vega-parziale")
}

// NomeParziale è il nome con cui un file si scrive prima di avere il suo. Se
// passerebbe i 255 caratteri di Windows si accorcia, con un numero che dipende
// dal nome intero: due nomi lunghi uguali all'inizio restano diversi.
func NomeParziale(nome string) string {
	if p := nome + SuffissoParziale; Lunghezza(p) <= 255 {
		return p
	}
	coda := fmt.Sprintf("~%08x", crc32.ChecksumIEEE([]byte(nome))) + SuffissoParziale
	return Accorcia(nome, 255-Lunghezza(coda)) + coda
}

// Lunghezza conta i caratteri come Windows, in unità UTF-16.
func Lunghezza(s string) int { return len(utf16.Encode([]rune(s))) }

// Accorcia taglia s a n caratteri di Windows, senza dividere una coppia UTF-16.
func Accorcia(s string, n int) string {
	for i, r := range s {
		if n -= utf16.RuneLen(r); n < 0 {
			return s[:i]
		}
	}
	return s
}
