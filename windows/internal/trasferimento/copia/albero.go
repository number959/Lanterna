package copia

import (
	"os"
	"path/filepath"
	"sort"
	"strings"

	"lanterna/internal/trasferimento/sistema"
)

// Nodo è una riga dell'albero «Cosa copiare».
type Nodo struct {
	Percorso string `json:"percorso"`
	Nome     string `json:"nome"`
	Tipo     string `json:"tipo"` // "cartella", "collegamento" (elencato, non seguito), "sistema" (esclusa)
}

// Elenco è il contenuto di una cartella: le sottocartelle e il conto dei file sciolti, cioè quelli che stanno
// direttamente lì.
type Elenco struct {
	Nodi    []Nodo    `json:"nodi"`
	Sciolti Conteggio `json:"sciolti"`
}

// Utente è un profilo di questo PC.
type Utente struct {
	Nome      string `json:"nome"`
	Percorso  string `json:"percorso"`
	Attuale   bool   `json:"attuale"`
	Leggibile bool   `json:"leggibile"` // falso: «serve amministratore»
}

// Cartelle di sistema nella radice di un'unità (§5.2 di motore.md): Cestino, punti di ripristino e simili.
var cartelleDiSistema = []string{"recycler", "config.msi", "$winreagent", "$recycle.bin", "$windows.~bt",
	"$windows.~ws", "system volume information"}

// CartellaDiSistema dice se la cartella nome, nella radice di un'unità, è di sistema e non si copia.
func CartellaDiSistema(nome string, inRadice bool) bool {
	if !inRadice {
		return false
	}
	for _, s := range cartelleDiSistema {
		if strings.EqualFold(nome, s) {
			return true
		}
	}
	return false
}

// radiceDiUnita dice se dir è la radice di un'unità («C:\», «\\server\cartella\»).
func radiceDiUnita(dir string) bool {
	d := filepath.Clean(dir)
	return filepath.Dir(d) == d
}

// Figli elenca le sottocartelle di dir, per nome senza maiuscole, e conta i file sciolti. Collegamenti e giunzioni si
// elencano ma non si seguono; nella radice di un'unità le cartelle di sistema sono segnate come tali.
func Figli(dir string) (Elenco, error) {
	voci, err := os.ReadDir(sistema.PercorsoLungo(dir))
	if err != nil {
		return Elenco{}, err
	}
	radice := radiceDiUnita(dir)
	nodi, sciolti := []Nodo{}, Conteggio{Percorso: dir}
	for _, v := range voci {
		fi, err := v.Info()
		if err != nil {
			continue // sparita nel frattempo
		}
		p := filepath.Join(dir, v.Name())
		tipo := "cartella"
		switch {
		case sistema.Collegamento(fi):
			if sistema.Attributi(fi)&sistema.AttrDirectory == 0 {
				if st, err := os.Stat(p); err != nil || !st.IsDir() {
					continue // collegamento a un file
				}
			}
			tipo = "collegamento"
		case !fi.IsDir():
			sciolti.aggiungi(fi)
			continue
		case CartellaDiSistema(v.Name(), radice):
			tipo = "sistema"
		}
		nodi = append(nodi, Nodo{Percorso: p, Nome: v.Name(), Tipo: tipo})
	}
	sort.SliceStable(nodi, func(i, j int) bool { return strings.ToLower(nodi[i].Nome) < strings.ToLower(nodi[j].Nome) })
	return Elenco{Nodi: nodi, Sciolti: sciolti}, nil
}

// Dischi sono le radici del gruppo «Tutti i dischi»: unità fisse, rimovibili, di rete e RAM, con i nomi del
// vecchio Vega (§15.6 di motore.md).
func Dischi(u []sistema.Unita) []Nodo {
	var nodi []Nodo
	for _, x := range u {
		switch x.Tipo {
		case "fisso", "rimovibile", "rete", "ram":
		default:
			continue
		}
		lettera := strings.TrimSuffix(x.Radice, `\`)
		nome := x.Etichetta + " (" + lettera + ")"
		switch {
		case x.Sistema:
			nome = "Disco di Windows (" + lettera + ")"
		case x.Etichetta == "":
			nome = "Unità " + lettera
		}
		nodi = append(nodi, Nodo{Percorso: x.Radice, Nome: nome, Tipo: "cartella"})
	}
	return nodi
}
