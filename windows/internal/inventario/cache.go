package inventario

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"lanterna/internal/asset"
)

// La cache tiene i file già decodificati finché non cambiano dimensione e
// data: la pagina chiede lo stato ogni 2 secondi e la penna può essere lenta
// (spec 6.15). È protetta da mu, come le cartelle. scriviJSON toglie la voce
// del file che scrive: così si rilegge anche un file riscritto con la stessa
// dimensione nei 2 secondi in cui una penna FAT32 non cambia la data.

// voce è un file decodificato, con dimensione e data di quando è stato letto.
type voce[T any] struct {
	dim int64
	mod time.Time
	val T
	err error
}

var (
	cachePC   = map[string]voce[pc]{}
	cacheInfo = map[string]voce[info]{}
	cacheRete = map[string]voce[testaRete]{}
	// decodifiche conta i file letti e decodificati, per i test.
	decodifiche int
	// scritture conta i file scritti da questo processo: entra nella firma.
	scritture uint64
)

// testaRete sono i dati di una scansione salvata che servono allo stato.
type testaRete struct {
	Salvato      string `json:"salvato"`
	NomeComputer string `json:"nomeComputer"`
}

// bom è il segno che un editor di testo può mettere in testa al file, e che
// json non accetta.
var bom = []byte("\xef\xbb\xbf")

// daCache dà il valore del file path, che ha le informazioni fi: quello già
// decodificato se il file non è cambiato, altrimenti lo rilegge. Un file che
// non si apre non resta in cache (può essere aperto per un attimo
// dall'antivirus); uno che non si decodifica sì, con il suo errore.
func daCache[T any](m map[string]voce[T], path string, fi fs.FileInfo, decodifica func([]byte) (T, error)) (T, error) {
	if v, ok := m[path]; ok && v.dim == fi.Size() && v.mod.Equal(fi.ModTime()) {
		return v.val, v.err
	}
	b, err := os.ReadFile(path)
	if err != nil {
		var zero T
		return zero, err
	}
	decodifiche++
	val, err := decodifica(bytes.TrimPrefix(b, bom))
	m[path] = voce[T]{dim: fi.Size(), mod: fi.ModTime(), val: val, err: err}
	return val, err
}

// dimentica toglie il file dalla cache: lo chiama chi lo scrive o lo sposta.
func dimentica(path string) {
	delete(cachePC, path)
	delete(cacheInfo, path)
	delete(cacheRete, path)
}

// leggiInfo legge inventario.json della cartella. Se manca, l'errore è
// fs.ErrNotExist; gli altri errori dicono già quale file non si legge.
func leggiInfo(dir string) (info, error) {
	path := filepath.Join(dir, fileInfo)
	fi, err := os.Stat(path)
	if err == nil {
		var inf info
		inf, err = daCache(cacheInfo, path, fi, func(b []byte) (info, error) {
			var inf info
			err := json.Unmarshal(b, &inf)
			return inf, err
		})
		if err == nil {
			return inf, nil
		}
	}
	if errors.Is(err, fs.ErrNotExist) {
		return info{}, err
	}
	return info{}, fmt.Errorf("inventario.json non si legge (%v)", senzaPercorso(err))
}

// file è un file .json di una sottocartella della struttura.
type file struct {
	nome string // senza .json
	path string
	info fs.FileInfo
}

// elenca dà i file .json della sottocartella sub di dir con un nome che
// accetta, in ordine di nome; senza la sottocartella, nessuno. I file
// temporanei (.tmp-*) non finiscono in .json, quelli di blocco degli editor
// (~$*) non passano accetta.
func elenca(dir, sub string, accetta func(string) bool) ([]file, error) {
	voci, err := os.ReadDir(filepath.Join(dir, sub))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("la cartella %s della struttura non si legge (%v)", sub, senzaPercorso(err))
	}
	var out []file
	for _, v := range voci {
		nome, ok := strings.CutSuffix(v.Name(), ".json")
		if !ok || !v.Type().IsRegular() || !accetta(nome) {
			continue
		}
		fi, err := v.Info()
		if err != nil {
			continue // sparito nel frattempo
		}
		out = append(out, file{nome: nome, path: filepath.Join(dir, sub, v.Name()), info: fi})
	}
	return out, nil
}

// idValido accetta i nomi dei file dei PC.
func idValido(nome string) bool { return reID.MatchString(nome) }

// nomeRete accetta i file delle scansioni, ma non quelli di blocco degli editor.
func nomeRete(nome string) bool {
	return !strings.HasPrefix(nome, "~$") && !strings.HasPrefix(nome, ".")
}

// leggiPC dà il PC del file f: il file senza l'analisi, più l'identità di
// rete ricavata dalle schede dell'analisi e dall'asset (spec 6.8).
func leggiPC(f file) (pc, error) {
	return daCache(cachePC, f.path, f.info, func(b []byte) (pc, error) {
		var x struct {
			Salvato   string       `json:"salvato"`
			Chiave    string       `json:"chiave"`
			Polaris   string       `json:"polaris"`
			Asset     *asset.Asset `json:"asset"`
			Riassunto *Riassunto   `json:"riassunto"`
			Scan      *struct {
				Adapters []struct {
					Kind string   `json:"kind"`
					MAC  string   `json:"mac"`
					IPv4 []string `json:"ipv4"`
				} `json:"adapters"`
			} `json:"scan"`
		}
		if err := json.Unmarshal(b, &x); err != nil {
			return pc{}, err
		}
		p := pc{ID: f.nome, Salvato: x.Salvato, Chiave: x.Chiave, Polaris: x.Polaris, Asset: x.Asset,
			Riassunto: x.Riassunto, HaScan: x.Scan != nil}
		if p.Asset == nil {
			p.Asset = &asset.Asset{}
		}
		aggiungi := func(l []string, s string) []string {
			if s != "" && !slices.Contains(l, s) {
				l = append(l, s)
			}
			return l
		}
		if x.Scan != nil {
			for _, a := range x.Scan.Adapters {
				if a.Kind == "loopback" {
					continue
				}
				p.MAC = aggiungi(p.MAC, normaMAC(a.MAC))
				for _, ip := range a.IPv4 {
					p.IPv4 = aggiungi(p.IPv4, strings.TrimSpace(ip))
				}
			}
		}
		if p.Asset.Rete != nil {
			p.MAC = aggiungi(p.MAC, normaMAC(p.Asset.Rete.MAC))
		}
		return p, nil
	})
}

// normaMAC scrive un MAC in minuscole e con i due punti, come il motore.
func normaMAC(m string) string {
	return strings.ReplaceAll(strings.ToLower(strings.TrimSpace(m)), "-", ":")
}

// ultima dà la scansione salvata più recente per ora vera, come l'ordine di
// ingressoRete (a parità d'ora, l'ultima per nome): il nome del file segue
// l'ora locale di chi ha salvato. I file stanno in ordine di nome.
func ultima(rete []file) (*UltimaScansione, error) {
	var u *UltimaScansione
	for _, f := range rete {
		t, err := daCache(cacheRete, f.path, f.info, func(b []byte) (testaRete, error) {
			var t testaRete
			err := json.Unmarshal(b, &t)
			return t, err
		})
		if err != nil {
			return nil, fmt.Errorf("il file Rete\\%s.json non si legge (%v)", f.nome, senzaPercorso(err))
		}
		if u == nil || !ora(t.Salvato).Before(ora(u.Salvato)) {
			u = &UltimaScansione{Salvato: t.Salvato, NomeComputer: t.NomeComputer}
		}
	}
	return u, nil
}

// firma riassume nomi, dimensioni e date dei file dei PC, delle scansioni e
// di nomi.json, più le scritture di questo processo: cambia quando cambia uno
// di loro. scansioni riassume solo i file Rete\, da cui dipende il numero dei
// dispositivi: non cambia salvando nomi o PC.
func firma(dir string, pcs, rete []file) (tutto, scansioni string) {
	h, hr := fnv.New64a(), fnv.New64a()
	scrivi := func(w io.Writer, tipo, nome string, fi fs.FileInfo) {
		fmt.Fprintf(w, "%s|%s|%d|%d\n", tipo, nome, fi.Size(), fi.ModTime().UnixNano())
	}
	for _, f := range pcs {
		scrivi(h, "pc", f.nome, f.info)
	}
	for _, f := range rete {
		scrivi(io.MultiWriter(h, hr), "rete", f.nome, f.info)
	}
	if fi, err := os.Stat(filepath.Join(dir, fileNomi)); err == nil {
		scrivi(h, "nomi", "", fi)
	}
	fmt.Fprintf(h, "scritture|%d\n", scritture)
	return strconv.FormatUint(h.Sum64(), 16), strconv.FormatUint(hr.Sum64(), 16)
}
