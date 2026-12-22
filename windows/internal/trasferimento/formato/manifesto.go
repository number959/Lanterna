package formato

import (
	"bufio"
	"encoding/hex"
	"io"
	"strings"
)

// Riga è un file del manifesto.
type Riga struct {
	Rel      string // nella copia, come sta scritto
	Impronta string // esadecimale minuscola
	Riletto  bool   // dalla destinazione, dopo averlo copiato
}

// String è la riga nel formato di sha256sum: impronta, « *», percorso con «/»,
// LF. Se il file è ancora da rileggere, al posto di «*» c'è uno spazio: per
// sha256sum è lo stesso, a Polaris dice da dove riprendere la verifica.
func (r Riga) String() string {
	segno := "  "
	if r.Riletto {
		segno = " *"
	}
	return r.Impronta + segno + strings.ReplaceAll(r.Rel, `\`, "/") + "\n"
}

// Manifesto è il contenuto di Verifica_SalvaDati.sha256 (Polaris e vecchio
// Vega) o di Verifica_SalvaDati.md5 (ISO).
type Manifesto struct {
	Algoritmo string          // "sha256" o "md5"
	Righe     map[string]Riga // per ChiaveRel(rel)
	Scartate  int             // righe illeggibili
}

// LeggiManifesto legge un manifesto. Accetta anche «\» come separatore, la
// marca UTF-8 e CRLF. L'algoritmo lo decide la prima riga buona; le righe
// illeggibili, o con un'impronta dell'altro algoritmo, si contano in Scartate.
// Se un file c'è più volte vale l'ultima riga. Una riga senza a capo in fondo è
// a metà: la penna si è staccata mentre si scriveva.
func LeggiManifesto(r io.Reader) (Manifesto, error) {
	m := Manifesto{Righe: map[string]Riga{}}
	br := bufio.NewReader(r)
	for prima := true; ; prima = false {
		riga, err := br.ReadString('\n')
		if prima {
			riga = strings.TrimPrefix(riga, "\uFEFF")
		}
		if riga = strings.TrimRight(riga, "\r\n"); riga != "" {
			r, ok := leggiRiga(riga)
			if ok && err == nil && (m.Algoritmo == "" || m.Algoritmo == algoritmo(r.Impronta)) {
				m.Algoritmo = algoritmo(r.Impronta)
				m.Righe[ChiaveRel(r.Rel)] = r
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
func leggiRiga(riga string) (r Riga, ok bool) {
	impronta, resto, _ := strings.Cut(riga, " ")
	if len(impronta) != 32 && len(impronta) != 64 {
		return r, false
	}
	if _, err := hex.DecodeString(impronta); err != nil {
		return r, false
	}
	if len(resto) < 2 || (resto[0] != '*' && resto[0] != ' ') {
		return r, false
	}
	return Riga{Rel: resto[1:], Impronta: strings.ToLower(impronta), Riletto: resto[0] == '*'}, true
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
