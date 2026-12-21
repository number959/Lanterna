package formato

import (
	"bufio"
	"encoding/hex"
	"io"
	"strings"
)

// RigaManifesto è una riga del manifesto nel formato binario di sha256sum:
// impronta, « *», percorso relativo con «/», LF.
func RigaManifesto(hex, rel string) string {
	return hex + " *" + strings.ReplaceAll(rel, `\`, "/") + "\n"
}

// Manifesto è il contenuto di Verifica_SalvaDati.sha256 (Polaris e vecchio
// Vega) o di Verifica_SalvaDati.md5 (ISO).
type Manifesto struct {
	Algoritmo string            // "sha256" o "md5"
	Impronte  map[string]string // ChiaveRel(rel) → impronta esadecimale minuscola
	Scartate  int               // righe illeggibili
}

// LeggiManifesto legge un manifesto. Accetta anche il formato di testo di
// sha256sum (due spazi), «\» come separatore, la marca UTF-8 e CRLF.
// L'algoritmo lo decide la prima riga buona; le righe illeggibili, o con
// un'impronta dell'altro algoritmo, si contano in Scartate.
func LeggiManifesto(r io.Reader) (Manifesto, error) {
	m := Manifesto{Impronte: map[string]string{}}
	br := bufio.NewReader(r)
	for prima := true; ; prima = false {
		riga, err := br.ReadString('\n')
		if prima {
			riga = strings.TrimPrefix(riga, "\uFEFF")
		}
		if riga = strings.TrimRight(riga, "\r\n"); riga != "" {
			impronta, rel, ok := leggiRiga(riga)
			if ok && (m.Algoritmo == "" || m.Algoritmo == algoritmo(impronta)) {
				m.Algoritmo = algoritmo(impronta)
				m.Impronte[ChiaveRel(rel)] = strings.ToLower(impronta)
			} else {
				m.Scartate++
			}
		}
		if err == io.EOF {
			return m, nil
		}
		if err != nil {
			return m, err
		}
	}
}

// leggiRiga divide «<impronta> *<percorso>» o «<impronta>  <percorso>».
func leggiRiga(riga string) (impronta, rel string, ok bool) {
	impronta, resto, _ := strings.Cut(riga, " ")
	if len(impronta) != 32 && len(impronta) != 64 {
		return "", "", false
	}
	if _, err := hex.DecodeString(impronta); err != nil {
		return "", "", false
	}
	if len(resto) < 2 || (resto[0] != '*' && resto[0] != ' ') {
		return "", "", false
	}
	return impronta, resto[1:], true
}

func algoritmo(impronta string) string {
	if len(impronta) == 32 {
		return "md5"
	}
	return "sha256"
}

// ChiaveRel è la chiave di un percorso relativo della copia: minuscole, «/»
// come separatore, senza «./» o «/» iniziali.
func ChiaveRel(rel string) string {
	k := strings.ToLower(strings.ReplaceAll(rel, `\`, "/"))
	for {
		switch {
		case strings.HasPrefix(k, "./"):
			k = k[2:]
		case strings.HasPrefix(k, "/"):
			k = k[1:]
		default:
			return k
		}
	}
}
