package formato

import (
	"bufio"
	"io"
	"strings"
)

// ScriviCSV scrive un CSV come lo apre Excel in italiano: marca UTF-8,
// separatore «;», righe CRLF. L'intestazione va com'è. Le colonne con testo[i]
// vero vanno sempre fra virgolette, come nel vecchio Vega; le altre solo se
// contengono «;», virgolette o un a capo.
func ScriviCSV(w io.Writer, intestazione []string, righe [][]string, testo []bool) error {
	bw := bufio.NewWriter(w)
	bw.WriteString("\uFEFF" + strings.Join(intestazione, ";") + "\r\n")
	for _, riga := range righe {
		for i, campo := range riga {
			if i > 0 {
				bw.WriteByte(';')
			}
			if (i < len(testo) && testo[i]) || strings.ContainsAny(campo, ";\"\r\n") {
				campo = `"` + strings.ReplaceAll(campo, `"`, `""`) + `"`
			}
			bw.WriteString(campo)
		}
		bw.WriteString("\r\n")
	}
	return bw.Flush()
}
