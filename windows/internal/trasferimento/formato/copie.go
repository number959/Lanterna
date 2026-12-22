package formato

import (
	"bytes"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

// Origine dice quale programma ha fatto la copia.
type Origine string

const (
	OriginePolaris Origine = "polaris"
	OrigineVega    Origine = "vega"
	OrigineISO     Origine = "iso"
)

// Copia è una copia trovata su un'unità.
type Copia struct {
	Percorso  string    `json:"percorso"` // E:\SalvaDati_…
	Nome      string    `json:"nome"`
	Origine   Origine   `json:"origine"`
	Chiave    Chiave    `json:"chiave"`
	Manifesto string    `json:"manifesto,omitempty"` // nome del file delle impronte, "" se manca
	Data      time.Time `json:"data"`                // dal nome, se c'è; altrimenti modifica della cartella

	Mega *CopiaMEGA `json:"mega,omitempty"` // nil = mai caricata
}

// CopiaMEGA è l'ultimo caricamento di una copia, dal suo rapporto (§13.4 di mega.md).
type CopiaMEGA struct {
	Stato   string `json:"stato"` // un valore di esitiMEGA, o "sconosciuto"
	Account string `json:"account"`
	Dove    string `json:"dove"`   // «STARNET Vega/<cartella della copia>»
	Quando  string `json:"quando"` // la fine, com'è scritta nel rapporto
}

var esitiMEGA = map[string]string{
	"COMPLETATO": "ok", "COMPLETATO (con note)": "note", "COMPLETATO CON ERRORI": "errori", "INTERROTTO": "interrotta", "NON AVVIATO": "bloccato",
}

// nomeLauncher è l'espressione con cui il launcher della penna elenca le copie.
var nomeLauncher = regexp.MustCompile(`(?i)^SalvaDati_.+_(\d{4}-\d{2}-\d{2}_\d{4})$`)

const (
	limiteRapporto = 256 << 10 // del rapporto si leggono al massimo i primi 256 KiB, come il launcher
	limiteMEGA     = 8 << 10
)

// Riconosci dice se dir è una copia di Polaris, del vecchio Vega o di
// SalvaDati.iso. Lo è se contiene il rapporto o un manifesto: il nome da solo
// non basta.
func Riconosci(dir string) (Copia, bool) {
	if !haFile(dir, NomeRapporto) && !haFile(dir, NomeManifesto) && !haFile(dir, NomeManifestoMD5) {
		return Copia{}, false
	}
	testo := leggiRapporto(filepath.Join(dir, NomeRapporto), limiteRapporto)
	c := Copia{Percorso: dir, Nome: filepath.Base(dir), Origine: OrigineVega, Chiave: RigheChiave(testo)}
	prima := primaRiga(testo)
	switch {
	case haFile(dir, NomeIndice):
		c.Origine = OriginePolaris
	case strings.HasPrefix(prima, "RAPPORTO SALVADATI") || haFile(dir, NomeManifestoMD5):
		c.Origine = OrigineISO
	case strings.HasPrefix(prima, "STARNET Polaris"):
		c.Origine = OriginePolaris
	}
	manifesti := []string{NomeManifesto, NomeManifestoMD5}
	if c.Origine == OrigineISO {
		manifesti = []string{NomeManifestoMD5, NomeManifesto}
	}
	for _, m := range manifesti {
		if haFile(dir, m) {
			c.Manifesto = m
			break
		}
	}
	if m := nomeLauncher.FindStringSubmatch(c.Nome); m != nil {
		c.Data, _ = time.ParseInLocation("2006-01-02_1504", m[1], time.Local) // data impossibile: resta zero
	}
	if st, err := os.Stat(dir); c.Data.IsZero() && err == nil {
		c.Data = st.ModTime()
	}
	if haFile(dir, NomeRapportoMEGA) {
		c.Mega = leggiMEGA(leggiRapporto(filepath.Join(dir, NomeRapportoMEGA), limiteMEGA))
	}
	return c, true
}

func leggiMEGA(testo string) *CopiaMEGA {
	m := &CopiaMEGA{Stato: "sconosciuto"}
	for _, riga := range strings.Split(testo, "\n") {
		riga = strings.TrimSpace(riga)
		if v, ok := strings.CutPrefix(riga, "Esito:"); ok {
			if s := esitiMEGA[strings.TrimSpace(v)]; s != "" {
				m.Stato = s
			}
		} else if v, ok := strings.CutPrefix(riga, "Account MEGA:"); ok {
			m.Account = strings.TrimSpace(v)
		} else if v, ok := strings.CutPrefix(riga, "Cartella su MEGA: Cloud Drive/"); ok {
			m.Dove = v
		} else if strings.HasPrefix(riga, "Inizio:") {
			_, fine, _ := strings.Cut(riga, "Fine:")
			fine, _, _ = strings.Cut(fine, "   ")
			m.Quando = strings.TrimSpace(fine)
		}
	}
	return m
}

// CercaCopie cerca le copie al primo livello di ogni radice (di solito la
// radice di un'unità), la più recente per prima. Le radici che non si leggono
// si saltano.
func CercaCopie(radici []string) []Copia {
	var copie []Copia
	for _, r := range radici {
		voci, _ := os.ReadDir(r)
		for _, v := range voci {
			if !v.IsDir() {
				continue
			}
			if c, ok := Riconosci(filepath.Join(r, v.Name())); ok {
				copie = append(copie, c)
			}
		}
	}
	sort.SliceStable(copie, func(i, j int) bool { return copie[i].Data.After(copie[j].Data) })
	return copie
}

func haFile(dir, nome string) bool {
	st, err := os.Stat(filepath.Join(dir, nome))
	return err == nil && st.Mode().IsRegular()
}

func leggiRapporto(percorso string, limite int) string {
	f, err := os.Open(percorso)
	if err != nil {
		return ""
	}
	defer f.Close()
	b, _ := io.ReadAll(io.LimitReader(f, int64(limite)))
	if len(b) == limite {
		// Rapporto tagliato: si tiene fino all'ultimo a capo, così nessun carattere resta spezzato a metà.
		if i := bytes.LastIndexByte(b, '\n'); i > 0 {
			b = b[:i]
		}
	}
	return LeggiTesto(b)
}

func primaRiga(testo string) string {
	for testo != "" {
		riga, resto, _ := strings.Cut(testo, "\n")
		if riga = strings.TrimSpace(riga); riga != "" {
			return riga
		}
		testo = resto
	}
	return ""
}
