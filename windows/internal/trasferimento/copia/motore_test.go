package copia

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"hash"
	"io"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"testing"
	"time"

	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// dataProva è la data di file e cartelle di prova, lontana da oggi.
var dataProva = time.Date(2020, 3, 4, 5, 6, 7, 0, time.Local)

// prova scrive i file (percorso con «/» → contenuto) in una cartella del PC, mette a tutto la data di prova, prepara
// la penna e analizza la richiesta, che copia tutta la cartella.
func prova(t *testing.T, file map[string]string, r Richiesta, amb Ambiente) (string, Richiesta, *Piano) {
	t.Helper()
	base := t.TempDir()
	src, dest := filepath.Join(base, "pc"), filepath.Join(base, "penna")
	for _, d := range []string{src, dest} {
		if err := os.Mkdir(d, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	for rel, dati := range file {
		scrivi(t, filepath.Join(src, filepath.FromSlash(rel)), dati)
	}
	err := filepath.WalkDir(src, func(p string, _ fs.DirEntry, err error) error {
		if err == nil {
			err = os.Chtimes(p, dataProva, dataProva)
		}
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	r.Segni, r.Unita, r.Nome = map[string]bool{src: true}, dest, "prova"
	return src, r, analizza(t, r, amb)
}

// inCopia è il percorso nella copia di un file o di una cartella del PC.
func inCopia(p *Piano, sorgente string) string {
	return filepath.Join(p.Cartella, filepath.FromSlash(formato.RelNellaCopia(sorgente)))
}

func esegui(p *Piano, r Richiesta, amb Ambiente) *Risultato {
	return Copia(context.Background(), p, r, amb, func(Avanzamento) {})
}

func impronta(t *testing.T, p string) string {
	t.Helper()
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

// parziali sono i file .polaris-parziale rimasti in dir.
func parziali(dir string) []string {
	var s []string
	filepath.WalkDir(dir, func(p string, _ fs.DirEntry, _ error) error {
		if strings.HasSuffix(p, formato.SuffissoParziale) {
			s = append(s, p)
		}
		return nil
	})
	return s
}

// conta dà quanti problemi ci sono per causa.
func conta(res *Risultato) map[string]int {
	m := map[string]int{}
	for _, pr := range res.Problemi {
		m[pr.Causa]++
	}
	return m
}

// erroreWindows è un errore di apertura con il codice di Windows n.
func erroreWindows(p string, n uintptr) error {
	return &fs.PathError{Op: "open", Path: p, Err: syscall.Errno(n)}
}

// pause registra le attese chieste dal motore, senza aspettare.
type pause struct {
	mu sync.Mutex
	d  []time.Duration
}

func (p *pause) aspetta(d time.Duration) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.d = append(p.d, d)
}

func (p *pause) elenco() []time.Duration {
	p.mu.Lock()
	defer p.mu.Unlock()
	return slices.Clone(p.d)
}

func TestCopiaSemplice(t *testing.T) {
	file := map[string]string{"grande.bin": strings.Repeat("g", 40<<20)}
	var totale int64 = 40 << 20
	for i := range 49 {
		file[fmt.Sprintf("d%d/f%02d.txt", i%5, i)] = strings.Repeat(string(rune('a'+i%26)), i*997)
		totale += int64(i * 997)
	}
	amb := ambienteProva()
	src, r, p := prova(t, file, Richiesta{Verifica: "rapida"}, amb)
	inizio, chiamate := time.Date(2026, 12, 21, 15, 30, 0, 0, time.Local), atomic.Int32{}
	amb.Ora = func() time.Time { // la prima volta l'inizio, poi 10 secondi dopo
		if chiamate.Add(1) == 1 {
			return inizio
		}
		return inizio.Add(10 * time.Second)
	}
	var ultimo Avanzamento
	res := Copia(context.Background(), p, r, amb, func(a Avanzamento) { ultimo = a })

	if res.Fatale != "" || res.Interrotta || len(res.Problemi) > 0 {
		t.Fatalf("fatale %q, interrotta %v, problemi %+v", res.Fatale, res.Interrotta, res.Problemi)
	}
	if res.Copiati != 50 || res.ByteCopiati != totale || len(res.Manifesto) != 50 {
		t.Errorf("copiati %d (%d byte), impronte %d: voglio 50 file e %d byte", res.Copiati, res.ByteCopiati,
			len(res.Manifesto), totale)
	}
	for rel, dati := range file {
		s := filepath.Join(src, filepath.FromSlash(rel))
		fi, err := os.Stat(inCopia(p, s))
		if err != nil {
			t.Errorf("%s non è nella copia: %v", rel, err)
			continue
		}
		h := impronta(t, s)
		if fi.Size() != int64(len(dati)) || !fi.ModTime().Equal(dataProva) || impronta(t, inCopia(p, s)) != h {
			t.Errorf("%s nella copia: %d byte, modifica %v", rel, fi.Size(), fi.ModTime())
		}
		r := formato.RelNellaCopia(s)
		if want := (formato.Riga{Rel: r, Impronta: h}); res.Manifesto[formato.ChiaveRel(r)] != want {
			t.Errorf("nel manifesto %+v, voglio %+v", res.Manifesto[formato.ChiaveRel(r)], want)
		}
	}
	if s := parziali(p.Cartella); len(s) > 0 {
		t.Errorf("file parziali rimasti: %q", s)
	}
	if res.CartelleCreate != int64(len(p.Cartelle)) {
		t.Errorf("cartelle create %d, voglio %d", res.CartelleCreate, len(p.Cartelle))
	}
	for _, v := range p.Cartelle { // le date delle cartelle si rimettono dopo averci scritto dentro
		if fi, err := os.Stat(inCopia(p, v.Sorgente)); err != nil || !fi.ModTime().Equal(dataProva) {
			t.Errorf("cartella %s nella copia: %v", v.Rel, err)
		}
	}
	want := Avanzamento{Fase: "copia", File: 50, FileTotali: 50, Byte: totale, ByteTotali: totale,
		Corrente: ultimo.Corrente, Velocita: totale / 10}
	if ultimo != want || !strings.HasPrefix(ultimo.Corrente, src) || res.Velocita != want.Velocita {
		t.Errorf("ultimo avanzamento %+v, velocità %d, voglio %+v", ultimo, res.Velocita, want)
	}
	if !res.Inizio.Equal(inizio) || !res.Fine.Equal(inizio.Add(10*time.Second)) {
		t.Errorf("inizio %v e fine %v", res.Inizio, res.Fine)
	}
}

// Al massimo p.Parallelo file piccoli alla volta, e i file da 32 MiB in su uno solo per volta.
func TestCopiaParallelo(t *testing.T) {
	file := map[string]string{"g1.bin": strings.Repeat("1", 32<<20), "g2.bin": strings.Repeat("2", 32<<20+1)}
	for i := range 12 {
		file[fmt.Sprintf("p%02d.txt", i)] = "piccolo"
	}
	amb := ambienteProva()
	_, r, p := prova(t, file, Richiesta{Verifica: "rapida", Parallelo: 3}, amb)
	var mu sync.Mutex
	var piccoli, grandi, piccoPiccoli, piccoGrandi int
	amb.Apri = func(s string, m sistema.Modo) (*os.File, error) {
		fi, err := os.Stat(s)
		if err != nil {
			return nil, err
		}
		n, picco := &piccoli, &piccoPiccoli
		if fi.Size() >= 32<<20 {
			n, picco = &grandi, &piccoGrandi
		}
		mu.Lock()
		*n++
		*picco = max(*picco, *n)
		mu.Unlock()
		time.Sleep(50 * time.Millisecond)
		mu.Lock()
		*n--
		mu.Unlock()
		return sistema.ApriLettura(s, m)
	}
	res := esegui(p, r, amb)
	if res.Copiati != 14 || len(res.Problemi) > 0 {
		t.Fatalf("copiati %d, problemi %+v", res.Copiati, res.Problemi)
	}
	if p.Parallelo != 3 || piccoPiccoli < 2 || piccoPiccoli > 3 || piccoGrandi != 1 {
		t.Errorf("insieme al massimo %d file piccoli e %d grandi (parallelo %d)", piccoPiccoli, piccoGrandi, p.Parallelo)
	}
}

// Un file in uso si ritenta dopo 300 e 600 ms; al terzo rifiuto resta fuori con la causa «in-uso».
func TestFileInUso(t *testing.T) {
	for _, c := range []struct {
		nome    string
		rifiuti int32
	}{{"due rifiuti", 2}, {"sempre", 1000}} {
		t.Run(c.nome, func(t *testing.T) {
			amb := ambienteProva()
			src, r, p := prova(t, map[string]string{"occupato.txt": "dati", "libero.txt": "x"}, Richiesta{Verifica: "rapida"}, amb)
			occupato := filepath.Join(src, "occupato.txt")
			var aperture atomic.Int32
			var attese pause
			amb.Attesa = attese.aspetta
			amb.Apri = func(s string, m sistema.Modo) (*os.File, error) {
				if s == occupato && aperture.Add(1) <= c.rifiuti {
					return nil, erroreWindows(s, 32)
				}
				return sistema.ApriLettura(s, m)
			}
			res := esegui(p, r, amb)
			if got := attese.elenco(); !slices.Equal(got, []time.Duration{300 * time.Millisecond, 600 * time.Millisecond}) {
				t.Errorf("pause %v", got)
			}
			if c.rifiuti == 2 {
				if res.Copiati != 2 || len(res.Problemi) > 0 {
					t.Errorf("copiati %d, problemi %+v", res.Copiati, res.Problemi)
				}
				return
			}
			want := Problema{Causa: "in-uso", Percorso: occupato, Byte: 4, Quando: "copia", Codice: 32,
				Messaggio: syscall.Errno(32).Error()}
			if res.Copiati != 1 || aperture.Load() != 3 || len(res.Problemi) != 1 || res.Problemi[0] != want {
				t.Errorf("copiati %d, aperture %d, problemi %+v", res.Copiati, aperture.Load(), res.Problemi)
			}
		})
	}
}

// Un file che cambia mentre si copia si ricopia dopo 400 ms; se cambia ancora, o non si riesce a ricopiarlo, resta
// nella copia con un avviso.
func TestFileModificato(t *testing.T) {
	for _, c := range []struct {
		nome          string
		cambi, creati int32 // a quante creazioni del file parziale il file del PC cambia; creazioni attese
		inUso         bool  // dopo la prima copia il file è in uso
		avvisi        int
	}{{"una volta", 1, 2, false, 0}, {"sempre", 1000, 2, false, 1}, {"poi in uso", 1, 1, true, 1}} {
		t.Run(c.nome, func(t *testing.T) {
			amb := ambienteProva()
			src, r, p := prova(t, map[string]string{"vivo.txt": "contenuto"}, Richiesta{Verifica: "rapida"}, amb)
			vivo := filepath.Join(src, "vivo.txt")
			var creati atomic.Int32
			var attese pause
			amb.Attesa = attese.aspetta
			amb.Apri = func(s string, m sistema.Modo) (*os.File, error) {
				if c.inUso && creati.Load() > 0 {
					return nil, erroreWindows(s, 32)
				}
				return sistema.ApriLettura(s, m)
			}
			vero := amb.Crea
			amb.Crea = func(s string) (*os.File, error) {
				if n := creati.Add(1); n <= c.cambi { // il programma che lo usa lo salva mentre si copia
					nuova := dataProva.Add(time.Duration(n) * time.Hour)
					if err := os.Chtimes(vivo, nuova, nuova); err != nil {
						t.Error(err)
					}
				}
				return vero(s)
			}
			res := esegui(p, r, amb)
			if got := attese.elenco(); !slices.Equal(got, []time.Duration{400 * time.Millisecond}) {
				t.Errorf("pause %v", got)
			}
			if b, err := os.ReadFile(inCopia(p, vivo)); err != nil || string(b) != "contenuto" {
				t.Errorf("nella copia %q, %v", b, err)
			}
			if res.Copiati != 1 || creati.Load() != c.creati || len(res.Manifesto) != 1-c.avvisi {
				t.Errorf("copiati %d, creati %d, impronte %d", res.Copiati, creati.Load(), len(res.Manifesto))
			}
			want := []Problema{{Causa: "modificato", Percorso: vivo, Byte: 9, Quando: "copia"}}
			if !slices.Equal(res.Problemi, want[:c.avvisi]) {
				t.Errorf("problemi %+v", res.Problemi)
			}
		})
	}
	t.Run("si accorcia", func(t *testing.T) { // la copia ha la dimensione di quello che si è letto
		amb := ambienteProva()
		grande := strings.Repeat("x", 9<<20)
		src, r, p := prova(t, map[string]string{"log.bin": grande}, Richiesta{Verifica: "rapida"}, amb)
		f := filepath.Join(src, "log.bin")
		amb.Apri = func(s string, m sistema.Modo) (*os.File, error) {
			if err := os.WriteFile(f, []byte(grande), 0o644); err != nil { // all'apertura è di 9 MiB
				t.Error(err)
			}
			return sistema.ApriLettura(s, m)
		}
		vero := amb.Crea
		amb.Crea = func(s string) (*os.File, error) {
			if err := os.Truncate(f, 1<<20); err != nil { // poi scende a 1 MiB
				t.Error(err)
			}
			return vero(s)
		}
		var attese pause
		amb.Attesa = attese.aspetta
		res := esegui(p, r, amb)
		if b, err := os.ReadFile(inCopia(p, f)); err != nil || string(b) != grande[:1<<20] {
			t.Errorf("nella copia %d byte, %v", len(b), err)
		}
		if len(res.Problemi) != 1 || res.Problemi[0].Causa != "modificato" || res.ByteCopiati != 1<<20 {
			t.Errorf("problemi %+v, byte copiati %d", res.Problemi, res.ByteCopiati)
		}
	})
}

// Se la penna si stacca la copia si ferma, in ogni fase: i file dopo non si tentano.
func TestDestinazioneStaccata(t *testing.T) {
	t.Run("durante la copia", func(t *testing.T) {
		file := map[string]string{}
		for i := range 30 {
			file[fmt.Sprintf("f%02d.txt", i)] = "dati"
		}
		amb := ambienteProva()
		_, r, p := prova(t, file, Richiesta{Verifica: "rapida", Parallelo: 1}, amb)
		var creati atomic.Int32
		vero := amb.Crea
		amb.Crea = func(s string) (*os.File, error) {
			if creati.Add(1) == 11 {
				stacca(t, p)
				return nil, erroreWindows(s, 3) // percorso non trovato: da solo sarebbe la causa «percorso»
			}
			return vero(s)
		}
		res := esegui(p, r, amb)
		if !strings.HasPrefix(res.Fatale, "La destinazione ") || !strings.HasSuffix(res.Fatale, " si è scollegata durante la copia.") ||
			res.Interrotta {
			t.Errorf("fatale %q", res.Fatale)
		}
		if got := conta(res); creati.Load() != 11 || res.Copiati != 10 || !maps.Equal(got, map[string]int{"dispositivo": 1, "non-tentato": 19}) {
			t.Errorf("creati %d, copiati %d, problemi %v", creati.Load(), res.Copiati, got)
		}
	})
	t.Run("prima delle cartelle", func(t *testing.T) {
		amb := ambienteProva()
		_, r, p := prova(t, map[string]string{"sotto/a.txt": "a", "b.txt": "b"}, Richiesta{Verifica: "rapida"}, amb)
		stacca(t, p)
		res := esegui(p, r, amb)
		if got := conta(res); !strings.HasSuffix(res.Fatale, " si è scollegata mentre creavo le cartelle.") ||
			!maps.Equal(got, map[string]int{"non-tentato": 2}) {
			t.Errorf("fatale %q, problemi %v", res.Fatale, got)
		}
	})
	t.Run("prima del controllo finale", func(t *testing.T) {
		amb := ambienteProva()
		_, r, p := prova(t, map[string]string{"a.txt": "a", "b.txt": "b"}, Richiesta{Verifica: "rapida"}, amb)
		res := Copia(context.Background(), p, r, amb, func(a Avanzamento) {
			if a.Fase == "copia" && a.File == a.FileTotali {
				stacca(t, p)
			}
		})
		if !strings.HasSuffix(res.Fatale, " si è scollegata durante il controllo finale.") {
			t.Errorf("fatale %q", res.Fatale)
		}
	})
	t.Run("durante la verifica", func(t *testing.T) {
		amb := ambienteProva()
		_, r, p := prova(t, map[string]string{"a.txt": "a", "b.txt": "b"}, Richiesta{Verifica: "completa", Parallelo: 1}, amb)
		var una sync.Once
		amb.Rileggi = func(s string, h hash.Hash) (bool, error) {
			una.Do(func() { stacca(t, p) })
			return false, erroreWindows(s, 21)
		}
		if res := esegui(p, r, amb); !strings.HasSuffix(res.Fatale, " si è scollegata durante la verifica.") || res.Interrotta {
			t.Errorf("fatale %q, interrotta dall'utente %v", res.Fatale, res.Interrotta)
		}
	})
}

// 40 scritture rifiutate di fila fermano la copia; una scrittura riuscita azzera il conto.
func TestQuarantaErrori(t *testing.T) {
	for _, c := range []struct {
		nome     string
		rifiuta  func(n int32) bool // la creazione n del file parziale
		copiati  int64
		problemi map[string]int
	}{
		{"sempre", func(int32) bool { return true }, 0, map[string]int{"scrittura": 40, "non-tentato": 10}},
		{"39, una buona, 10", func(n int32) bool { return n != 40 }, 1, map[string]int{"scrittura": 49}},
	} {
		t.Run(c.nome, func(t *testing.T) {
			file := map[string]string{}
			for i := range 50 {
				file[fmt.Sprintf("f%02d.txt", i)] = "dati"
			}
			amb := ambienteProva()
			_, r, p := prova(t, file, Richiesta{Verifica: "rapida", Parallelo: 1}, amb)
			var creati atomic.Int32
			vero := amb.Crea
			amb.Crea = func(s string) (*os.File, error) {
				if c.rifiuta(creati.Add(1)) {
					return nil, erroreWindows(s, 29)
				}
				return vero(s)
			}
			res := esegui(p, r, amb)
			fatale := strings.HasSuffix(res.Fatale, " non accetta più scritture: 40 errori di fila.")
			if fatale != (c.copiati == 0) || res.Fatale != "" && !fatale {
				t.Errorf("fatale %q", res.Fatale)
			}
			if got := conta(res); res.Copiati != c.copiati || !maps.Equal(got, c.problemi) {
				t.Errorf("copiati %d, problemi %v", res.Copiati, got)
			}
		})
	}
}

// Dopo «spazio esaurito» i file che non entrano nello spazio rimasto, con 1 MiB di margine, non si tentano.
func TestSpazioFinito(t *testing.T) {
	amb := ambienteProva()
	file := map[string]string{"a.txt": "a", "b.txt": "b", "c.bin": strings.Repeat("c", 1<<20), "d.txt": "d"}
	_, r, p := prova(t, file, Richiesta{Verifica: "rapida", Parallelo: 1}, amb)
	var creati []string
	vero := amb.Crea
	amb.Crea = func(s string) (*os.File, error) {
		creati = append(creati, filepath.Base(s))
		if strings.HasPrefix(filepath.Base(s), "b.txt") {
			return nil, erroreWindows(s, 112)
		}
		return vero(s)
	}
	amb.InfoUnita = unitaFinta("exFAT", 4096, 3<<19) // 1,5 MiB liberi
	res := esegui(p, r, amb)
	causa := map[string]string{}
	for _, pr := range res.Problemi {
		causa[filepath.Base(pr.Percorso)] = pr.Causa
	}
	if !maps.Equal(causa, map[string]string{"b.txt": "spazio", "c.bin": "spazio"}) || res.Copiati != 2 {
		t.Errorf("problemi %v, copiati %d", causa, res.Copiati)
	}
	s := formato.SuffissoParziale
	if want := []string{"a.txt" + s, "b.txt" + s, "d.txt" + s}; !slices.Equal(creati, want) {
		t.Errorf("file creati %q, voglio %q", creati, want)
	}
}

// Un file più grande di 4 GB su FAT32 non si tenta.
func TestFileGrandeSuFAT32(t *testing.T) {
	amb := ambienteProva()
	amb.InfoUnita = unitaFinta("FAT32", 32768, 1<<40)
	_, r, p := prova(t, map[string]string{"film.mkv": "finto", "a.txt": "a"}, Richiesta{Verifica: "rapida", Parallelo: 1}, amb)
	for i := range p.File {
		if filepath.Base(p.File[i].Sorgente) == "film.mkv" {
			p.File[i].Byte = 5 << 30
		}
	}
	var aperti []string
	amb.Apri = func(s string, m sistema.Modo) (*os.File, error) {
		aperti = append(aperti, filepath.Base(s))
		return sistema.ApriLettura(s, m)
	}
	res := esegui(p, r, amb)
	if len(res.Problemi) != 1 || res.Problemi[0].Causa != "fat32" || !slices.Equal(aperti, []string{"a.txt"}) {
		t.Errorf("problemi %+v, aperti %q", res.Problemi, aperti)
	}
}

// Se una cartella non si crea, i suoi file restano fuori con la causa della cartella.
func TestCopiaCartellaNonCreata(t *testing.T) {
	amb := ambienteProva()
	src, r, p := prova(t, map[string]string{"sotto/a.txt": "a", "b.txt": "b"}, Richiesta{Verifica: "rapida"}, amb)
	sotto := filepath.Join(src, "sotto")
	scrivi(t, inCopia(p, sotto), "al posto della cartella") // sulla penna c'è già un file con quel nome
	res := esegui(p, r, amb)
	if res.Copiati != 1 || len(res.Problemi) != 2 {
		t.Fatalf("copiati %d, problemi %+v", res.Copiati, res.Problemi)
	}
	c, f := res.Problemi[0], res.Problemi[1]
	if !c.Cartella || c.Percorso != sotto || c.Quando != "copia" || f.Percorso != filepath.Join(sotto, "a.txt") ||
		f.Causa != c.Causa || f.Messaggio != "la cartella non è stata creata sulla destinazione: "+c.Messaggio {
		t.Errorf("problemi %+v", res.Problemi)
	}
	if c.lato != LatoDestinazione || f.lato != LatoDestinazione { // i consigli dell'accesso negato cambiano
		t.Errorf("è la destinazione che ha rifiutato: cartella %v, file %v", c.lato, f.lato)
	}
}

// Verifica completa: un file riletto diverso, o che non si rilegge, si ricopia una volta; se resta così, o la
// ricopia non riesce, si toglie dalla copia.
func TestVerificaCompleta(t *testing.T) {
	const (
		diverso = "riletto dalla destinazione, il contenuto è diverso dall'originale"
		ricopia = "alla verifica la copia non coincideva e il nuovo tentativo è fallito: "
		rilegge = "la destinazione non lascia rileggere il file: "
		sempre  = 1000
		nessuno = 0
	)
	for _, c := range []struct {
		nome      string
		rovinate  int32   // riletture di x con l'impronta sbagliata
		codice    uintptr // errore delle riletture di x; 0 nessuno
		ricopiaKO bool    // la ricopia di x non riesce ad aprire il file
		problema  *Problema
	}{
		{"una volta", 1, nessuno, false, nil},
		{"sempre", sempre, nessuno, false, &Problema{Causa: "verifica", Messaggio: diverso}},
		{"illeggibile", nessuno, 23, false, &Problema{Causa: "scrittura", Codice: 23, Messaggio: rilegge + syscall.Errno(23).Error()}},
		{"ricopia fallita", sempre, nessuno, true, &Problema{Causa: "verifica", Codice: 5, Messaggio: ricopia + syscall.Errno(5).Error()}},
	} {
		t.Run(c.nome, func(t *testing.T) {
			amb := ambienteProva()
			src, r, p := prova(t, map[string]string{"x.txt": "xxx", "y.txt": "yyy"}, Richiesta{Verifica: "completa"}, amb)
			x := filepath.Join(src, "x.txt")
			var aperture, letture atomic.Int32
			amb.Apri = func(s string, m sistema.Modo) (*os.File, error) {
				if s == x && aperture.Add(1) == 2 && c.ricopiaKO {
					return nil, erroreWindows(s, 5)
				}
				return sistema.ApriLettura(s, m)
			}
			amb.Rileggi = func(s string, h hash.Hash) (bool, error) {
				if s == inCopia(p, x) && c.codice != 0 {
					return false, erroreWindows(s, c.codice)
				}
				if s == inCopia(p, x) && letture.Add(1) <= c.rovinate {
					h.Write([]byte("no!"))
					return true, nil
				}
				_, err := sistema.RileggiSenzaCache(s, h)
				return true, err
			}
			var barra Avanzamento
			res := Copia(context.Background(), p, r, amb, func(a Avanzamento) {
				if barra = a; a.Byte > a.ByteTotali {
					t.Errorf("la barra supera il totale: %+v", a)
				}
			})
			if barra.Fase != "verifica" || barra.Byte != 6 || barra.ByteTotali != 6 || barra.File != 2 {
				t.Errorf("barra alla fine %+v", barra)
			}
			if aperture.Load() != 2 {
				t.Errorf("x letto dal PC %d volte, voglio 2", aperture.Load())
			}
			if c.problema == nil {
				if len(res.Problemi) > 0 || res.Copiati != 2 || res.Riletti != 2 || !res.Diretta || len(res.Manifesto) != 2 {
					t.Errorf("problemi %+v, copiati %d, riletti %d, diretta %v", res.Problemi, res.Copiati, res.Riletti, res.Diretta)
				}
				return
			}
			want := *c.problema
			want.Percorso, want.Byte, want.Quando = x, 3, "verifica"
			if !slices.Equal(res.Problemi, []Problema{want}) || res.Copiati != 1 || res.Riletti != 1 || len(res.Manifesto) != 1 {
				t.Errorf("problemi %+v, copiati %d, riletti %d, impronte %d", res.Problemi, res.Copiati, res.Riletti, len(res.Manifesto))
			}
			if _, err := os.Stat(inCopia(p, x)); !os.IsNotExist(err) {
				t.Errorf("la copia sbagliata di x è ancora lì: %v", err)
			}
		})
	}
}

// Verifica rapida: niente rilettura, ma alla fine ogni file deve esserci con la sua dimensione e la sua data.
func TestVerificaRapida(t *testing.T) {
	amb := ambienteProva()
	src, r, p := prova(t, map[string]string{"x.txt": "0123456789", "y.txt": "y", "z.txt": "z"}, Richiesta{Verifica: "rapida"}, amb)
	x, y, z := filepath.Join(src, "x.txt"), filepath.Join(src, "y.txt"), filepath.Join(src, "z.txt")
	amb.Rileggi = func(string, hash.Hash) (bool, error) {
		t.Error("con la verifica rapida non si rilegge")
		return false, nil
	}
	res := Copia(context.Background(), p, r, amb, func(a Avanzamento) {
		if a.Fase == "copia" && a.File == a.FileTotali { // prima del controllo finale: uno sparisce, uno si accorcia
			os.Remove(inCopia(p, y))
			os.Truncate(inCopia(p, x), 3)
			os.Chtimes(inCopia(p, z), time.Now(), time.Now()) // e uno perde la data
		}
	})
	problemi := slices.Clone(res.Problemi)
	slices.SortFunc(problemi, func(a, b Problema) int { return strings.Compare(a.Percorso, b.Percorso) })
	want := []Problema{
		{Causa: "verifica", Percorso: x, Byte: 10, Quando: "verifica", Messaggio: "sulla destinazione è di 3 B invece di 10 B"},
		{Causa: "verifica", Percorso: y, Byte: 1, Quando: "verifica", Messaggio: "il file non risulta sulla destinazione"},
	}
	if !slices.Equal(problemi, want) || res.Copiati != 1 || res.Riletti != 0 || res.Diretta || len(res.Manifesto) != 1 {
		t.Errorf("problemi %+v, copiati %d, riletti %d, impronte %d", problemi, res.Copiati, res.Riletti, len(res.Manifesto))
	}
	if _, err := os.Stat(inCopia(p, x)); !os.IsNotExist(err) {
		t.Errorf("la copia accorciata di x è ancora lì: %v", err)
	}
	if fi, err := os.Stat(inCopia(p, z)); err != nil || !fi.ModTime().Equal(dataProva) || res.DateNonConservate != 0 {
		t.Errorf("z nella copia %v, %v; date non conservate %d", fi, err, res.DateNonConservate)
	}
}

func TestInterrotta(t *testing.T) {
	t.Run("dopo 5 file", func(t *testing.T) {
		file := map[string]string{}
		for i := range 20 {
			file[fmt.Sprintf("f%02d.txt", i)] = strings.Repeat("i", i+1)
		}
		amb := ambienteProva()
		src, r, p := prova(t, file, Richiesta{Verifica: "completa", Parallelo: 2}, amb)
		ctx, ferma := context.WithCancel(context.Background())
		defer ferma()
		res := Copia(ctx, p, r, amb, func(a Avanzamento) {
			if a.Fase == "copia" && a.File == 5 {
				ferma()
			}
		})
		if !res.Interrotta || res.DuranteVerifica || res.Fatale != "" || res.Riletti != 0 {
			t.Errorf("interrotta %v, durante la verifica %v, fatale %q, riletti %d", res.Interrotta, res.DuranteVerifica,
				res.Fatale, res.Riletti)
		}
		if s := parziali(p.Cartella); len(s) > 0 {
			t.Errorf("file parziali rimasti: %q", s)
		}
		if got := conta(res); res.Copiati < 5 || res.Copiati > 7 || !maps.Equal(got, map[string]int{"non-tentato": 20 - int(res.Copiati)}) {
			t.Errorf("copiati %d, problemi %v", res.Copiati, got)
		}
		for _, riga := range res.Manifesto { // i file già copiati sono intatti
			if impronta(t, filepath.Join(p.Cartella, filepath.FromSlash(riga.Rel))) != riga.Impronta ||
				!strings.HasPrefix(riga.Rel, formato.RelNellaCopia(src)) {
				t.Errorf("%s rovinato nella copia", riga.Rel)
			}
		}
	})
	t.Run("a metà di un file grande", func(t *testing.T) {
		amb := ambienteProva()
		src, r, p := prova(t, map[string]string{"grande.bin": strings.Repeat("g", 40<<20)}, Richiesta{Verifica: "rapida"}, amb)
		ctx, ferma := context.WithCancel(context.Background())
		defer ferma()
		res := Copia(ctx, p, r, amb, func(a Avanzamento) {
			if a.Byte > 0 && a.Byte < a.ByteTotali {
				ferma()
			}
		})
		if !res.Interrotta || res.Copiati != 0 || len(parziali(p.Cartella)) > 0 {
			t.Errorf("interrotta %v, copiati %d, parziali %q", res.Interrotta, res.Copiati, parziali(p.Cartella))
		}
		want := []Problema{{Causa: "non-tentato", Percorso: filepath.Join(src, "grande.bin"), Byte: 40 << 20, Quando: "copia"}}
		if !slices.Equal(res.Problemi, want) {
			t.Errorf("problemi %+v", res.Problemi)
		}
	})
	t.Run("durante la verifica", func(t *testing.T) {
		file := map[string]string{}
		for i := range 6 {
			file[fmt.Sprintf("f%02d.txt", i)] = "dati"
		}
		amb := ambienteProva()
		_, r, p := prova(t, file, Richiesta{Verifica: "completa", Parallelo: 1}, amb)
		ctx, ferma := context.WithCancel(context.Background())
		defer ferma()
		res := Copia(ctx, p, r, amb, func(a Avanzamento) {
			if a.Fase == "verifica" && a.File == 2 {
				ferma()
			}
		})
		if !res.Interrotta || !res.DuranteVerifica || res.Copiati != 6 || res.Riletti != 2 || len(res.Problemi) > 0 ||
			res.Diretta { // su Linux la rilettura passa dalla cache
			t.Errorf("interrotta %v, durante la verifica %v, copiati %d, riletti %d, problemi %+v", res.Interrotta,
				res.DuranteVerifica, res.Copiati, res.Riletti, res.Problemi)
		}
	})
}

// Aggiornando, la copia non perde niente: restano i file tolti dal PC, e quelli cambiati si riscrivono anche se
// nella copia sono di sola lettura.
func TestAggiornaNonCancella(t *testing.T) {
	amb := ambienteProva()
	src, r, p := prova(t, map[string]string{"tieni.txt": "vecchio", "via.txt": "andrà via"}, Richiesta{Verifica: "rapida"}, amb)
	if res := esegui(p, r, amb); res.Copiati != 2 {
		t.Fatalf("prima copia: %d file", res.Copiati)
	}
	copiaPolaris(t, filepath.Dir(p.Cartella), filepath.Base(p.Cartella)) // il rapporto lo scrive il compito 9
	tieni, via := filepath.Join(src, "tieni.txt"), filepath.Join(src, "via.txt")
	if err := os.Remove(via); err != nil {
		t.Fatal(err)
	}
	scrivi(t, tieni, "contenuto nuovo")
	if err := os.Chmod(inCopia(p, tieni), 0o444); err != nil {
		t.Fatal(err)
	}
	r.Aggiorna = p.Cartella
	p2 := analizza(t, r, amb)
	if len(p2.File) != 1 || p2.Cartella != p.Cartella {
		t.Fatalf("da copiare %q in %q", sorgenti(p2.File), p2.Cartella)
	}
	if res := esegui(p2, r, amb); res.Copiati != 1 || len(res.Problemi) > 0 {
		t.Errorf("copiati %d, problemi %+v", res.Copiati, res.Problemi)
	}
	for s, want := range map[string]string{tieni: "contenuto nuovo", via: "andrà via"} {
		if b, err := os.ReadFile(inCopia(p, s)); err != nil || string(b) != want {
			t.Errorf("%s nella copia: %q, %v", filepath.Base(s), b, err)
		}
	}
}

// stacca fa sparire la cartella della copia, come quando la penna si stacca: al suo posto ora c'è un file.
func stacca(t *testing.T, p *Piano) {
	if err := os.Rename(p.Cartella, p.Cartella+".staccata"); err != nil {
		t.Error(err)
	}
	if err := os.WriteFile(p.Cartella, []byte("x"), 0o644); err != nil {
		t.Error(err)
	}
}

// Con tre buffer la lettura va avanti di tre blocchi mentre la scrittura è ferma (§8.4 di motore.md).
func TestCopiaLetturaAnticipata(t *testing.T) {
	var letti atomic.Int32
	src := lettore{letti: &letti, resto: 10}
	bufs := [][]byte{make([]byte, 2), make([]byte, 2), make([]byte, 2)}
	var scritti []byte
	errL, errS := anticipa(&src, bufs, func(b []byte) error {
		for scadenza := time.Now().Add(5 * time.Second); len(scritti) == 0 && letti.Load() < 3; {
			if time.Now().After(scadenza) {
				return fmt.Errorf("letti solo %d blocchi prima di scrivere il primo", letti.Load())
			}
			time.Sleep(time.Millisecond)
		}
		scritti = append(scritti, b...)
		return nil
	})
	if errL != nil || errS != nil || string(scritti) != "00112233445566778899" {
		t.Errorf("lettura %v, scrittura %v, scritto %q", errL, errS, scritti)
	}
}

// lettore dà resto blocchi di due cifre uguali, uno per lettura, e conta le letture.
type lettore struct {
	letti *atomic.Int32
	resto int
}

func (l *lettore) Read(b []byte) (int, error) {
	if l.resto == 0 {
		return 0, io.EOF
	}
	c := byte('0' + 10 - l.resto)
	l.resto--
	l.letti.Add(1)
	return copy(b, []byte{c, c}), nil
}

// Il controllo finale vale anche per i file già presenti nella copia che si aggiorna.
func TestVerificaPresenti(t *testing.T) {
	amb := ambienteProva()
	src, r, p := prova(t, map[string]string{"uguale.txt": "uguale"}, Richiesta{Verifica: "rapida"}, amb)
	esegui(p, r, amb)
	copiaPolaris(t, filepath.Dir(p.Cartella), filepath.Base(p.Cartella))
	r.Aggiorna = p.Cartella
	p2 := analizza(t, r, amb)
	uguale := filepath.Join(src, "uguale.txt")
	if err := os.Remove(inCopia(p, uguale)); err != nil { // sparisce dalla copia dopo l'analisi
		t.Fatal(err)
	}
	res := esegui(p2, r, amb)
	want := []Problema{{Causa: "verifica", Percorso: uguale, Byte: 6, Quando: "verifica",
		Messaggio: "il file non risulta sulla destinazione"}}
	if len(p2.Presenti) != 1 || !slices.Equal(res.Problemi, want) || res.Verificati != 0 {
		t.Errorf("presenti %q, problemi %+v, verificati %d", sorgenti(p2.Presenti), res.Problemi, res.Verificati)
	}
}

// Con la penna quasi piena ogni corsia tiene da parte lo spazio del suo file finché Windows non glielo dà.
func TestPrenotaSpazio(t *testing.T) {
	const mib = 1 << 20
	amb := ambienteProva()
	amb.InfoUnita = func(string) (sistema.Unita, error) { return sistema.Unita{Libero: 21 * mib}, nil }
	m := &motore{ctx: context.Background(), p: &Piano{}, amb: amb, avanza: func(Avanzamento) {}, pieno: true, res: &Risultato{}}
	uno, due := &lavoratore{buf: [][]byte{make([]byte, blocco)}, h: sha256.New()}, &lavoratore{}
	if !m.entra(uno, 10*mib) || !m.entra(due, 9*mib) {
		t.Fatal("ci stanno tutti e due")
	}
	m.preso(due)
	if m.entra(due, 11*mib) {
		t.Error("il primo occupa già 10 MiB: 11 non ci stanno")
	}
	f, err := os.Create(filepath.Join(t.TempDir(), "x"))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	m.avanza = func(Avanzamento) { // al primo blocco scritto Windows ha già dato tutto lo spazio
		if m.prenotati != 0 {
			t.Errorf("prenotati ancora %d byte", m.prenotati)
		}
	}
	if n, _, err := m.dati(uno, io.LimitReader(zeri{}, 10*mib), f, 10*mib, ""); n != 10*mib || err != nil {
		t.Errorf("copiati %d byte (%v)", n, err)
	}
	if m.preso(uno); m.prenotati != 0 {
		t.Errorf("restituito due volte: prenotati %d", m.prenotati)
	}
}

type zeri struct{}

func (zeri) Read(b []byte) (int, error) { clear(b); return len(b), nil }

// Il manifesto che non si può riscrivere si toglie: con le impronte vecchie il ritorno direbbe rovinati i file nuovi.
func TestManifestoNonRiscritto(t *testing.T) {
	p := &Piano{Cartella: t.TempDir()}
	nome := filepath.Join(p.Cartella, formato.NomeManifesto)
	if err := os.Mkdir(nome, 0o755); err != nil { // una cartella al suo posto: non si può sostituire
		t.Fatal(err)
	}
	if f := apriManifesto(p); f != nil || esiste(nome) {
		t.Errorf("manifesto aperto %v, ancora lì %v", f != nil, esiste(nome))
	}
}
