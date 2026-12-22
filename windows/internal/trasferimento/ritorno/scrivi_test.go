package ritorno

import (
	"context"
	"crypto/md5"
	"crypto/sha256"
	"errors"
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
	"syscall"
	"testing"
	"time"

	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// prova è un ritorno su un PC finto, con la copia in una cartella temporanea.
type prova struct {
	t     *testing.T
	amb   AmbienteR
	d     Destinazioni
	s     Scelte
	c     *Contenuto
	g     *Giornale
	letti int64
}

// nuovaProva prepara una copia con i file dati, tutti con la data ieri, e il PC nuovo.
func nuovaProva(t *testing.T, file map[string]string) *prova {
	t.Helper()
	cop := copiaFinta(t, file)
	filepath.WalkDir(cop.Percorso, func(p string, _ fs.DirEntry, _ error) error { return os.Chtimes(p, ieri, ieri) })
	x := &prova{t: t, c: &Contenuto{Copia: cop}, s: Scelte{Zona: true}}
	x.leggi()
	x.amb, x.d = pcFinto(t)
	x.amb.Rinomina, x.amb.Rileggi, x.amb.Attesa = sistema.RinominaSenzaSostituire, sistema.RileggiSenzaCache, func(time.Duration) {}
	x.amb.SegnaZona, x.amb.Date, x.amb.Sincronizza = sistema.ScriviZona, sistema.ImpostaDate, (*os.File).Sync
	if len(x.c.Profili) == 1 {
		x.s.Profilo = x.c.Profili[0]
	}
	var err error
	if x.g, err = ApriGiornale(filepath.Join(t.TempDir(), "ritorno.giornale")); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { x.g.Chiudi() })
	return x
}

// leggi rilegge la copia dopo che il test l'ha cambiata.
func (x *prova) leggi() {
	x.t.Helper()
	c, err := Leggi(x.t.Context(), x.c.Copia)
	if err != nil {
		x.t.Fatal(err)
	}
	x.c = c
}

func (x *prova) scrittore() *scrittore {
	return nuovoScrittore(x.c, x.s, filepath.Join(x.d.Profilo, nomeDati), x.amb, x.g, func(n int64) { x.letti += n })
}

// ritorna pianifica e rimette tutto, un file alla volta, e controlla che non resti niente a metà.
func (x *prova) ritorna() map[string]Fatto {
	x.t.Helper()
	p, err := Pianifica(x.c, x.s, x.d, x.amb)
	if err != nil {
		x.t.Fatal(err)
	}
	w, buf, fatti := x.scrittore(), make([]byte, 7), map[string]Fatto{}
	for _, a := range p.Azioni {
		fatti[a.Elemento.Rel] = w.uno(x.t.Context(), a, buf)
	}
	for _, a := range p.Vuote {
		if err := w.cartella(a.Dest, a.Elemento.Rel); err != nil {
			x.t.Error(err)
		}
	}
	w.dateCartelle()
	x.senzaParziali()
	return fatti
}

func (x *prova) senzaParziali() {
	x.t.Helper()
	for p := range x.sulPC() {
		if strings.HasSuffix(p, formato.SuffissoParziale) {
			x.t.Errorf("è rimasto %s", p)
		}
	}
	if n := len(x.g.aperti); n != 0 {
		x.t.Errorf("nel giornale restano %d file", n)
	}
}

// sulPC dà i file del profilo del PC nuovo, con il contenuto. Non segue i collegamenti.
func (x *prova) sulPC() map[string]string {
	x.t.Helper()
	file := map[string]string{}
	err := filepath.WalkDir(x.d.Profilo, func(p string, v fs.DirEntry, err error) error {
		if err != nil || !v.Type().IsRegular() {
			return err
		}
		dati, err := os.ReadFile(p)
		rel, _ := filepath.Rel(x.d.Profilo, p)
		file[filepath.ToSlash(rel)] = string(dati)
		return err
	})
	if err != nil {
		x.t.Fatal(err)
	}
	return file
}

func (x *prova) controllaPC(voluti map[string]string) {
	x.t.Helper()
	if file := x.sulPC(); !maps.Equal(file, voluti) {
		x.t.Errorf("sul PC nuovo\n   %q\nvoluto\n   %q", file, voluti)
	}
}

// metti scrive un file che sul PC nuovo c'è già.
func (x *prova) metti(rel, testo string, quando time.Time) {
	x.t.Helper()
	p := filepath.Join(x.d.Profilo, filepath.FromSlash(rel))
	if err := errors.Join(os.MkdirAll(filepath.Dir(p), 0o777), os.WriteFile(p, []byte(testo), 0o666), os.Chtimes(p, quando, quando)); err != nil {
		x.t.Fatal(err)
	}
}

func controllaFatti(t *testing.T, fatti map[string]Fatto, voluti map[string]string) {
	t.Helper()
	azioni := map[string]string{}
	for rel, f := range fatti {
		azioni[rel] = f.Azione
		if f.Rel != rel || (f.Azione == "errore") != (f.Causa != "") { // senza Dest, che dice dov'è il profilo
			t.Errorf("%s: %s, causa %q, codice %d, nota %q", rel, f.Azione, f.Causa, f.Codice, f.Nota)
		}
	}
	if !maps.Equal(azioni, voluti) {
		t.Errorf("azioni %q\nvolute %q", azioni, voluti)
	}
}

func TestMaiSovrascrivere(t *testing.T) {
	x := nuovaProva(t, map[string]string{
		formato.NomeRapporto:                         rapportoVega,
		"C/Users/mario/Documents/nuovo.txt":          "nuovo",
		"C/Users/mario/Documents/Lavoro/uguale.txt":  "uguale",
		"C/Users/mario/Documents/diverso.txt":        "della copia",
		"C/Users/mario/Documents/due volte.txt":      "della copia",
		"C/Users/mario/Documents/cartella":           "della copia",
		"C/Users/mario/Documents/nascosto/~$blocco":  "Office",
		"C/Users/mario/Documents/nome <strano>.txt.": "strano",
	})
	x.metti("Documents/Lavoro/uguale.txt", "UGUALE", ieri.Add(time.Second)) // stessa dimensione e data: è lui
	x.metti("Documents/diverso.txt", "del PC", ieri)
	x.metti("Documents/due volte.txt", "del PC", ieri)
	x.metti("Documents/due volte (dal PC vecchio).txt", "del PC, anche questo", ieri)
	x.metti("Documents/cartella/a.txt", "del PC", ieri)

	voluti := map[string]string{
		"C/Users/mario/Documents/nuovo.txt":          "creato",
		"C/Users/mario/Documents/Lavoro/uguale.txt":  "presente",
		"C/Users/mario/Documents/diverso.txt":        "rinominato",
		"C/Users/mario/Documents/due volte.txt":      "rinominato",
		"C/Users/mario/Documents/cartella":           "rinominato",
		"C/Users/mario/Documents/nascosto/~$blocco":  "escluso",
		"C/Users/mario/Documents/nome <strano>.txt.": "creato",
	}
	fatti := x.ritorna()
	controllaFatti(t, fatti, voluti)
	dopo := map[string]string{
		"Documents/nuovo.txt":                        "nuovo",
		"Documents/Lavoro/uguale.txt":                "UGUALE",
		"Documents/diverso.txt":                      "del PC",
		"Documents/diverso (dal PC vecchio).txt":     "della copia",
		"Documents/due volte.txt":                    "del PC",
		"Documents/due volte (dal PC vecchio).txt":   "del PC, anche questo",
		"Documents/due volte (dal PC vecchio 2).txt": "della copia",
		"Documents/cartella/a.txt":                   "del PC",
		"Documents/cartella (dal PC vecchio)":        "della copia",
		"Documents/nome _strano_.txt":                "strano",
	}
	x.controllaPC(dopo)
	for rel, voluta := range map[string]string{
		"C/Users/mario/Documents/nuovo.txt":          "",
		"C/Users/mario/Documents/diverso.txt":        "c'è già un file diverso",
		"C/Users/mario/Documents/nome <strano>.txt.": "nome corretto",
		"C/Users/mario/Documents/nascosto/~$blocco":  "file di blocco temporaneo di Office",
	} {
		if f := fatti[rel]; f.Nota != voluta {
			t.Errorf("%s: nota %q, voluta %q", rel, f.Nota, voluta)
		}
	}
	if f := fatti["C/Users/mario/Documents/diverso.txt"]; f.Dest != filepath.Join(x.d.Note["Documents"], "diverso (dal PC vecchio).txt") || f.Byte != 11 {
		t.Errorf("rinominato: %+v", f)
	}
	if fi, err := os.Stat(filepath.Join(x.d.Note["Documents"], "nuovo.txt")); err != nil || !fi.ModTime().Equal(ieri) {
		t.Errorf("la data del file non è tornata: %v, %v", fi.ModTime(), err)
	}
	var letti int64
	for _, f := range fatti {
		letti += f.letti
	}
	if voluto := int64(len("nuovo") + 3*len("della copia") + len("strano")); x.letti != voluto || letti != voluto {
		t.Errorf("avanzamento di %d byte e %d nei file, voluti %d", x.letti, letti, voluto)
	}

	// Rifatto, il ritorno trova tutto e non crea doppioni.
	for rel, a := range voluti {
		if a != "escluso" {
			voluti[rel] = "presente"
		}
	}
	controllaFatti(t, x.ritorna(), voluti)
	x.controllaPC(dopo)
}

func TestGara(t *testing.T) {
	x := nuovaProva(t, map[string]string{
		formato.NomeRapporto:                 rapportoVega,
		"C/Users/mario/Documents/a.txt":      "della copia",
		"C/Users/mario/Documents/b.txt":      "della copia",
		"C/Users/mario/Documents/occupato.x": "della copia",
	})
	negato := 0
	x.amb.Rinomina = func(da, a string) error {
		switch filepath.Base(a) { // un altro programma crea lo stesso file un attimo prima
		case "a.txt":
			x.metti("Documents/a.txt", "dell'altro programma", time.Now())
		case "b.txt":
			x.metti("Documents/b.txt", "DELLA COPIA", ieri)
		case "occupato.x": // l'antivirus lo tiene aperto per un momento
			if negato++; negato < 3 {
				return &os.LinkError{Op: "rename", Err: syscall.Errno(32)}
			}
		}
		return sistema.RinominaSenzaSostituire(da, a)
	}
	controllaFatti(t, x.ritorna(), map[string]string{"C/Users/mario/Documents/a.txt": "rinominato",
		"C/Users/mario/Documents/b.txt": "presente", "C/Users/mario/Documents/occupato.x": "creato"})
	x.controllaPC(map[string]string{"Documents/a.txt": "dell'altro programma",
		"Documents/a (dal PC vecchio).txt": "della copia", "Documents/b.txt": "DELLA COPIA", "Documents/occupato.x": "della copia"})
}

// Più file della copia, scritti insieme, possono arrivare allo stesso nome.
func TestInsieme(t *testing.T) {
	x := nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega, "C/Users/mario/Documents/a.txt": "a"})
	const quanti = 20
	var azioni []Azione
	for i := range quanti {
		rel := fmt.Sprintf("C/Users/mario/Documents/%d.txt", i)
		p := filepath.Join(x.c.Copia.Percorso, filepath.FromSlash(rel))
		if err := errors.Join(os.WriteFile(p, []byte(strings.Repeat("x", i)), 0o666), os.Chtimes(p, ieri, ieri)); err != nil {
			t.Fatal(err)
		}
		azioni = append(azioni, Azione{Elemento: Elemento{Rel: rel, Byte: int64(i), Modifica: ieri, Resto: "a.txt"},
			Dest: filepath.Join(x.d.Note["Documents"], "Nuova", "Cartella", "a.txt")})
	}
	x.letti = 0
	var mu sync.Mutex
	w := nuovoScrittore(x.c, x.s, filepath.Join(x.d.Profilo, nomeDati), x.amb, x.g, func(n int64) {
		mu.Lock()
		x.letti += n
		mu.Unlock()
	})
	var wg sync.WaitGroup
	for _, a := range azioni {
		wg.Go(func() {
			if f := w.uno(t.Context(), a, make([]byte, 5)); f.Azione != "creato" && f.Azione != "rinominato" {
				t.Errorf("%s: %+v", a.Elemento.Rel, f)
			}
		})
	}
	wg.Wait()
	x.senzaParziali()
	dimensioni := map[int]bool{}
	for p, testo := range x.sulPC() {
		if strings.HasPrefix(p, "Documents/Nuova/Cartella/a") {
			dimensioni[len(testo)] = true
		}
	}
	if len(dimensioni) != quanti {
		t.Errorf("sono arrivati %d file diversi, voluti %d", len(dimensioni), quanti)
	}
}

func TestRovinato(t *testing.T) {
	impronta := func(h hash.Hash, testo string) string { h.Write([]byte(testo)); return fmt.Sprintf("%x", h.Sum(nil)) }
	for _, caso := range []struct {
		manifesto, rapporto, documenti string
		h                              func() hash.Hash
	}{
		{formato.NomeManifesto, rapportoVega, "C/Users/mario/Documents/", sha256.New},
		{formato.NomeManifestoMD5, rapportoISO, "mario/Documenti/", md5.New},
	} {
		buono, rovinato := caso.documenti+"buono.txt", caso.documenti+"Lavoro: 1/rovinato.txt"
		x := nuovaProva(t, map[string]string{
			formato.NomeRapporto: caso.rapporto,
			caso.manifesto:       impronta(caso.h(), "buono") + "  " + buono + "\n" + impronta(caso.h(), "com'era") + "  " + rovinato + "\n",
			buono:                "buono",
			rovinato:             "com'erX",
		})
		dopo := map[string]string{"Documents/buono.txt": "buono",
			"Dati dal PC vecchio/Rovinati sulla penna/" + caso.documenti + "Lavoro_ 1/rovinato.txt": "com'erX"}
		for _, voluti := range []map[string]string{{buono: "creato", rovinato: "rovinato"}, {buono: "presente", rovinato: "presente"}} {
			fatti := x.ritorna()
			controllaFatti(t, fatti, voluti)
			x.controllaPC(dopo)
			if f := fatti[rovinato]; f.Nota != "rovinato sulla penna" || f.Dest != filepath.Join(x.d.Profilo, "Dati dal PC vecchio",
				"Rovinati sulla penna", filepath.FromSlash(caso.documenti), "Lavoro_ 1", "rovinato.txt") {
				t.Errorf("%s: %+v", caso.manifesto, f)
			}
		}
	}
}

func TestSenzaImpronta(t *testing.T) {
	x := nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega,
		"C/Users/mario/Documents/a.txt": "abc", "C/Users/mario/Documents/corto.txt": "abc"})
	for i := range x.c.Elementi {
		if strings.HasSuffix(x.c.Elementi[i].Rel, "corto.txt") {
			x.c.Elementi[i].Byte = 5 // la penna ne dà meno di quanti ne aveva detti
		}
	}
	fatti := x.ritorna()
	controllaFatti(t, fatti, map[string]string{"C/Users/mario/Documents/a.txt": "creato", "C/Users/mario/Documents/corto.txt": "errore"})
	x.controllaPC(map[string]string{"Documents/a.txt": "abc"})
	if f := fatti["C/Users/mario/Documents/corto.txt"]; f.Causa != "lettura" || f.Nota != "sulla penna si leggono 3 byte invece di 5" {
		t.Errorf("%+v", f)
	}
}

func TestScriviErrori(t *testing.T) {
	x := nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega,
		"C/Users/mario/Documents/Lavoro/a.txt": "a", "C/Users/mario/Documents/sparito.txt": "b"})
	x.metti("Documents/Lavoro", "è un file", ieri)
	if err := os.Remove(filepath.Join(x.c.Copia.Percorso, "C/Users/mario/Documents/sparito.txt")); err != nil {
		t.Fatal(err)
	}
	fatti := x.ritorna()
	controllaFatti(t, fatti, map[string]string{"C/Users/mario/Documents/Lavoro/a.txt": "errore", "C/Users/mario/Documents/sparito.txt": "errore"})
	x.controllaPC(map[string]string{"Documents/Lavoro": "è un file"})
	for _, f := range fatti {
		if f.Nota == "" || strings.Contains(f.Nota, x.c.Copia.Percorso) {
			t.Errorf("messaggio %q", f.Nota)
		}
	}

	// Riletto dal disco, il file non è quello scritto: non arriva nelle cartelle dell'utente.
	x = nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega, "C/Users/mario/Documents/a.txt": "abc"})
	x.s.Rileggi = true
	x.amb.Rileggi = func(p string, h hash.Hash) (bool, error) {
		if dati, err := os.ReadFile(p); err != nil || string(dati) != "abc" {
			t.Errorf("rilettura di %s: %q, %v", filepath.Base(p), dati, err)
		}
		io.WriteString(h, "abX")
		return true, nil
	}
	fatti = x.ritorna()
	controllaFatti(t, fatti, map[string]string{"C/Users/mario/Documents/a.txt": "errore"})
	if f := fatti["C/Users/mario/Documents/a.txt"]; f.Causa != "verifica" {
		t.Errorf("%+v", f)
	}
	x.controllaPC(map[string]string{})
	x.amb.Rileggi = sistema.RileggiSenzaCache
	controllaFatti(t, x.ritorna(), map[string]string{"C/Users/mario/Documents/a.txt": "creato"})
}

// Il file prende il suo nome solo quando i dati sono sul disco: se manca la corrente, un file con il nome giusto e pieno di
// zeri passerebbe per buono, anche rifacendo il ritorno.
func TestPrimaIDati(t *testing.T) {
	x := nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega, "C/Users/mario/Documents/a.txt": "abc",
		"C/Users/mario/Documents/rotto.txt": "abc"})
	sulDisco := map[string]bool{}
	x.amb.Sincronizza = func(f *os.File) error {
		if fi, err := f.Stat(); err != nil || fi.Size() != 3 || !fi.ModTime().Equal(ieri) {
			t.Errorf("%s: sul disco prima di essere finito (%v)", filepath.Base(f.Name()), err)
		}
		if strings.Contains(f.Name(), "rotto") {
			return syscall.Errno(29)
		}
		sulDisco[f.Name()] = true
		return f.Sync()
	}
	x.amb.Rinomina = func(da, a string) error {
		if !sulDisco[da] {
			t.Errorf("%s prende il nome prima che i dati siano sul disco", filepath.Base(a))
		}
		return sistema.RinominaSenzaSostituire(da, a)
	}
	fatti := x.ritorna()
	controllaFatti(t, fatti, map[string]string{"C/Users/mario/Documents/a.txt": "creato", "C/Users/mario/Documents/rotto.txt": "errore"})
	if f := fatti["C/Users/mario/Documents/rotto.txt"]; f.Causa != "scrittura" {
		t.Errorf("%+v", f)
	}
	x.controllaPC(map[string]string{"Documents/a.txt": "abc"})
}

// Un disco che dice «esiste già» per ogni nome dà un errore su quel file: il ritorno non gira per sempre.
func TestSempreOccupato(t *testing.T) {
	const a = "C/Users/mario/Documents/a.txt"
	x := nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega, a: "abc"})
	x.amb.Rinomina = func(string, string) error { return fs.ErrExist }
	controllaFatti(t, x.ritorna(), map[string]string{a: "errore"})
	x.controllaPC(map[string]string{})

	w, dest := x.scrittore(), filepath.Join(x.d.Note["Documents"], "a.txt")
	for i := range tentativi {
		_, f, err := w.apriParziale(dest, false)
		if err != nil {
			t.Fatalf("parziale %d: %v", i+1, err)
		}
		f.Close()
	}
	if _, _, err := w.apriParziale(dest, false); !errors.Is(err, fs.ErrExist) {
		t.Errorf("con %d parziali già lì: %v", tentativi, err)
	}
}

// Senza la sua data il file torna lo stesso, e lo dice: al ritorno dopo sembrerà un altro file.
func TestSenzaData(t *testing.T) {
	x := nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega, "C/Users/mario/Documents/a.txt": "abc"})
	x.amb.Date = func(*os.File, time.Time, time.Time) error { return os.ErrPermission }
	if f := x.ritorna()["C/Users/mario/Documents/a.txt"]; f.Azione != "creato" || f.Nota != "senza la data originale" {
		t.Errorf("%+v", f)
	}
}

func TestInterrotto(t *testing.T) {
	x := nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega, "C/Users/mario/Documents/a.txt": strings.Repeat("a", 100)})
	p := pianifica(t, x.c, x.s, x.d, x.amb)
	ctx, ferma := context.WithCancel(t.Context())
	parziale := filepath.Join(x.d.Note["Documents"], "a.txt.polaris-parziale")
	w := nuovoScrittore(x.c, x.s, p.Dati, x.amb, x.g, func(int64) {
		if !x.g.aperti[parziale] {
			t.Errorf("mentre si scrive il giornale ha %v", x.g.aperti)
		}
		ferma()
	})
	if f := w.uno(ctx, p.Azioni[0], make([]byte, 10)); f.Azione != "" {
		t.Errorf("interrotto a metà: %+v", f)
	}
	x.senzaParziali()
	x.controllaPC(map[string]string{})
}

// Un parziale che non si riesce a cancellare resta nel giornale: ci penserà Pulisci.
func TestParzialeCheResta(t *testing.T) {
	x := nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega, "C/Users/mario/Documents/a.txt": "a"})
	parziale := ""
	x.amb.Rinomina = func(da, _ string) error { // una cartella piena al suo posto: non si cancella
		parziale = da
		os.Remove(da)
		return errors.Join(os.MkdirAll(filepath.Join(da, "dentro"), 0o777), errors.New("non si rinomina"))
	}
	p, err := Pianifica(x.c, x.s, x.d, x.amb)
	if err != nil || len(p.Azioni) != 1 {
		t.Fatalf("piano %+v: %v", p, err)
	}
	if f := x.scrittore().uno(t.Context(), p.Azioni[0], make([]byte, 7)); f.Azione != "errore" || !x.g.aperti[parziale] {
		t.Errorf("%+v, nel giornale %v", f, x.g.aperti)
	}
}

func TestNomeParzialeLungo(t *testing.T) {
	nome := strings.Repeat("n", 250)
	x := nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega, "C/Users/mario/Documents/" + nome + "a": "a",
		"C/Users/mario/Documents/" + nome + "b": "b"})
	controllaFatti(t, x.ritorna(), map[string]string{"C/Users/mario/Documents/" + nome + "a": "creato",
		"C/Users/mario/Documents/" + nome + "b": "creato"})

	// Un .polaris-parziale che non è di questo ritorno resta dov'è.
	x = nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega, "C/Users/mario/Documents/a.txt": "a"})
	x.metti("Documents/a.txt.polaris-parziale", "di un altro", ieri)
	p := pianifica(t, x.c, x.s, x.d, x.amb)
	if f := x.scrittore().uno(t.Context(), p.Azioni[0], make([]byte, 10)); f.Azione != "creato" {
		t.Errorf("%+v", f)
	}
	x.controllaPC(map[string]string{"Documents/a.txt": "a", "Documents/a.txt.polaris-parziale": "di un altro"})
}

func TestCartelle(t *testing.T) {
	x := nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega,
		"C/Users/mario/Documents/Nuova/Dentro: qui/a.txt": "a", "C/Users/mario/Documents/Vecchia/b.txt": "b",
		"D/Dati/2020/c.txt": "c", "C/Users/mario/AppData/Roaming/Prog/d.ini": "d"})
	x.s.AppData = true
	for _, vuota := range []string{"C/Users/mario/Documents/Vuota/Dentro", "C/Users/mario/Pictures", "C/Users/anna/Vuota",
		"C/Users/mario/AppData/Local/Vuota", "C/Users/mario/AppData. /Vuota", "D/Vuota", "E/Dati/Vuota"} {
		if err := os.MkdirAll(filepath.Join(x.c.Copia.Percorso, filepath.FromSlash(vuota)), 0o777); err != nil {
			t.Fatal(err)
		}
	}
	// Una cartella con dentro solo un file rimasto a metà è vuota.
	if err := os.WriteFile(filepath.Join(x.c.Copia.Percorso, "E/Dati/Vuota/a.polaris-parziale"), nil, 0o666); err != nil {
		t.Fatal(err)
	}
	filepath.WalkDir(x.c.Copia.Percorso, func(p string, _ fs.DirEntry, _ error) error { return os.Chtimes(p, ieri, ieri) })
	x.leggi()
	x.s.Profilo = "mario"
	vecchia := ieri.Add(-time.Hour)
	x.metti("Documents/Vecchia/c.txt", "c", ieri)
	if err := os.Chtimes(filepath.Join(x.d.Note["Documents"], "Vecchia"), vecchia, vecchia); err != nil {
		t.Fatal(err)
	}
	x.ritorna()
	voluti := map[string]bool{ // cartella → ha la data che ha nella copia
		"Documents/Nuova":                                               true,
		"Documents/Nuova/Dentro_ qui":                                   true,
		"Documents/Vecchia":                                             false, // c'era già: Windows ne ha cambiato la data, ed è giusto così
		"Documents/Vuota":                                               true,
		"Documents/Vuota/Dentro":                                        true,
		"Dati dal PC vecchio":                                           false,
		"Dati dal PC vecchio/D":                                         true,
		"Dati dal PC vecchio/D/Dati":                                    true,
		"Dati dal PC vecchio/D/Dati/2020":                               true,
		"Dati dal PC vecchio/D/Vuota":                                   true,
		"Dati dal PC vecchio/E/Dati/Vuota":                              true,
		"Dati dal PC vecchio/AppData (solo da consultare)":              false,
		"Dati dal PC vecchio/AppData (solo da consultare)/Roaming":      true,
		"Dati dal PC vecchio/AppData (solo da consultare)/Roaming/Prog": true,
		"Dati dal PC vecchio/AppData (solo da consultare)/Local/Vuota":  true,
	}
	for rel, voluta := range voluti {
		fi, err := os.Stat(filepath.Join(x.d.Profilo, filepath.FromSlash(rel)))
		if err != nil {
			t.Error(err)
			continue
		}
		if fi.ModTime().Equal(ieri) != voluta {
			t.Errorf("%s: data %v, della copia %v", rel, fi.ModTime(), voluta)
		}
	}
	for _, rel := range []string{"AppData", "Vuota", "Dati dal PC vecchio/C"} {
		if _, err := os.Stat(filepath.Join(x.d.Profilo, rel)); err == nil {
			t.Errorf("%s: non doveva nascere", rel)
		}
	}
}

func TestZona(t *testing.T) {
	x := nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega,
		"C/Users/mario/Downloads/a.exe": "a", "C/Users/mario/Documents/b.txt": "b"})
	var segnati []string
	x.amb.SegnaZona = func(p string, zona int) error {
		if _, err := os.Stat(p); err != nil || !strings.HasSuffix(p, formato.SuffissoParziale) {
			t.Errorf("contrassegno su %s: %v", p, err) // prima della data e del nome vero
		}
		segnati = append(segnati, fmt.Sprintf("%s %d", filepath.Base(p), zona))
		return os.ErrPermission
	}
	rifai := func(voluta string) {
		t.Helper()
		segnati = nil
		f := x.ritorna()["C/Users/mario/Downloads/a.exe"]
		if f.Azione != "creato" || f.Nota != voluta {
			t.Errorf("%s, nota %q, voluta %q", f.Azione, f.Nota, voluta)
		}
		if err := os.Remove(f.Dest); err != nil {
			t.Fatal(err)
		}
	}
	rifai("senza il contrassegno di Internet")
	if voluti := []string{"a.exe.polaris-parziale 3"}; !slices.Equal(segnati, voluti) {
		t.Errorf("contrassegnati %q, voluti %q", segnati, voluti)
	}
	x.s.Zona = false
	rifai("")
	x.s.Zona = true
	x.amb.InfoUnita = func(string) (sistema.Unita, error) { return sistema.Unita{FS: "exFAT"}, nil } // lì non ci sta
	rifai("")
	if len(segnati) != 0 {
		t.Errorf("contrassegnati %q", segnati)
	}
}

func TestCausa(t *testing.T) {
	const supporto = syscall.Errno(23) // errore del supporto: chi cede dipende da dove
	for voluta, err := range map[string]error{"verifica": errVerifica, "lettura": lettura{supporto}, "scrittura": &fs.PathError{Err: supporto},
		"altro": errCartella, "dispositivo": lettura{&fs.PathError{Err: syscall.Errno(21)}}, "virus": lettura{syscall.Errno(225)}} {
		if c := causa(err); c != voluta {
			t.Errorf("%v: causa %q, voluta %q", err, c, voluta)
		}
	}
	if c := causa(lettura{errors.New("corto")}); c != "lettura" {
		t.Errorf("errore della penna senza codice: %q", c)
	}
}

func TestCartellaDi(t *testing.T) {
	for p, voluta := range map[string]string{`C:\a\b.txt`: `C:\a`, `C:\a`: `C:\`, `C:\`: `C:\`, `\\server\dati\a`: `\\server\dati`,
		"/a/b": "/a", "/a": "/", "/": "/"} {
		if c := cartellaDi(p); c != voluta {
			t.Errorf("cartellaDi(%q) = %q, voluta %q", p, c, voluta)
		}
	}
}

func TestCartellaInsieme(t *testing.T) {
	x := nuovaProva(t, map[string]string{formato.NomeRapporto: rapportoVega})
	w := x.scrittore()
	for i := range 100 {
		dir := filepath.Join(x.d.Profilo, fmt.Sprint(i), "a", "b")
		var wg sync.WaitGroup
		via := make(chan struct{})
		for range 8 {
			wg.Go(func() {
				<-via
				if err := w.cartella(dir, "."); err != nil {
					t.Errorf("la stessa cartella per più file: %v", err)
				}
			})
		}
		close(via)
		wg.Wait()
	}
	x.metti("Documents/Lavoro", "è un file", ieri)
	if err := w.cartella(filepath.Join(x.d.Note["Documents"], "Lavoro"), "."); !errors.Is(err, errCartella) {
		t.Errorf("un file al posto della cartella: %v", err)
	}
}
