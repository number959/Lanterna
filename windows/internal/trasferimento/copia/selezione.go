// Package copia prepara e fa la copia dei dati dal PC vecchio: albero delle cartelle, utenti, misure e scelta di
// cosa copiare.
package copia

import (
	"path/filepath"
	"slices"
	"sort"
	"strings"

	"lanterna/internal/trasferimento/sistema"
)

// Selezione dice cosa copiare. Le chiavi sono percorsi: maiuscole e separatore in fondo non contano.
type Selezione struct {
	Segni   map[string]bool `json:"segni"`   // cartella → inclusa (con tutto quello che ha sotto, salvo segni più vicini)
	Sciolti map[string]bool `json:"sciolti"` // cartella → includi i file che stanno direttamente lì
}

// chiave toglie le maiuscole e il separatore in fondo (Clean lo lascia solo nella radice di un'unità).
func chiave(p string) string { return strings.ToLower(filepath.Clean(p)) }

func normali(m map[string]bool) map[string]bool {
	n := make(map[string]bool, len(m))
	for k, v := range m {
		n[chiave(k)] = v
	}
	return n
}

// Cartella dice se dir è inclusa: vale il segno più vicino risalendo il percorso; senza segni, no.
func (s Selezione) Cartella(dir string) bool {
	segni := normali(s.Segni)
	for d := chiave(dir); ; {
		if v, ok := segni[d]; ok {
			return v
		}
		su := filepath.Dir(d)
		if su == d {
			return false
		}
		d = su
	}
}

// File dice se si copiano i file che stanno direttamente in dir.
func (s Selezione) File(dir string) bool {
	if v, ok := normali(s.Sciolti)[chiave(dir)]; ok {
		return v
	}
	return s.Cartella(dir)
}

// Visita dice se l'analisi deve entrare in dir: perché è inclusa, o perché lì o più in basso c'è un segno vero.
func (s Selezione) Visita(dir string) bool {
	if s.Cartella(dir) {
		return true
	}
	d := chiave(dir)
	sotto := d
	if !strings.HasSuffix(sotto, string(filepath.Separator)) {
		sotto += string(filepath.Separator)
	}
	for _, m := range []map[string]bool{s.Segni, s.Sciolti} {
		for k, v := range m {
			if k = chiave(k); v && (k == d || strings.HasPrefix(k, sotto)) {
				return true
			}
		}
	}
	return false
}

// Radici sono i percorsi con un segno vero (anche dei file sciolti) che non stanno sotto un altro segno vero:
// l'analisi parte da lì e così non conta due volte la stessa cartella.
func (s Selezione) Radici() []string {
	veri := map[string]string{} // chiave → percorso come è scritto, pulito
	for _, m := range []map[string]bool{s.Segni, s.Sciolti} {
		for k, v := range m {
			if v {
				veri[chiave(k)] = filepath.Clean(k)
			}
		}
	}
	var chiavi []string
	for k := range veri {
		if !sottoUnAltro(k, veri) {
			chiavi = append(chiavi, k)
		}
	}
	sort.Strings(chiavi)
	var radici []string
	for _, k := range chiavi {
		radici = append(radici, veri[k])
	}
	return radici
}

func sottoUnAltro(k string, veri map[string]string) bool {
	for d := k; ; {
		su := filepath.Dir(d)
		if su == d {
			return false
		}
		if _, ok := veri[su]; ok {
			return true
		}
		d = su
	}
}

// Vuota dice se non c'è nessun segno vero.
func (s Selezione) Vuota() bool { return s.Radici() == nil }

// SelezioneIniziale sceglie il profilo dell'utente attuale, senza AppData, e le sue cartelle che stanno su un altro disco del
// PC. note dice dove sono (Ambiente.CartelleNote).
func SelezioneIniziale(u []Utente, note func(Utente) map[string]string, unita []sistema.Unita) Selezione {
	s := Selezione{Segni: map[string]bool{}, Sciolti: map[string]bool{}}
	for _, x := range u {
		if x.Attuale {
			s.Segni[x.Percorso] = true
			s.Segni[filepath.Join(x.Percorso, "AppData")] = false
			for _, n := range note(x) {
				if !dentro(n, x.Percorso) && slices.ContainsFunc(unita, func(d sistema.Unita) bool {
					return (d.Tipo == "fisso" || d.Tipo == "rimovibile") && dentro(n, d.Radice)
				}) {
					s.Segni[n] = true
				}
			}
		}
	}
	return s
}
