package ritorno

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"hash"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"testing"
	"time"
	"unicode/utf8"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// lavoroProva prepara la prova di un ritorno intero, alle 15:30 del 21/12/2026 e con il disco della copia non meccanico.
func lavoroProva(t *testing.T, file map[string]string) *prova {
	t.Helper()
	x := nuovaProva(t, file)
	x.amb.Versione, x.amb.Utente = "0.15.0", "mario.rossi"
	x.amb.Ora = func() time.Time { return time.Date(2026, 12, 21, 15, 30, 0, 0, time.Local) }
	x.amb.Destinazioni = func() (Destinazioni, error) { return x.d, nil }
	x.amb.UtenteSessione = func() (string, error) { return `PC-NUOVO\mario.rossi`, nil }
	x.amb.UtenteProcesso = func() (string, error) { return `pc-nuovo\Mario.Rossi`, nil }
	x.amb.Meccanico = func(string) (bool, error) { return false, nil }
	x.amb.AccessoControllato = func() bool { return false }
	x.amb.Giornale = filepath.Join(t.TempDir(), "STARNET Polaris", "ritorno.giornale")
	x.amb.Vivo = func(int, time.Time) bool { return false }
	return x
}

func (x *prova) avvia() *LavoroRitorno {
	return AvviaRitorno(RichiestaRitorno{Copia: x.c.Copia.Percorso, Scelte: x.s}, x.amb)
}

// finito aspetta la fine del ritorno, controlla che non resti niente a metà e ne dà lo stato.
func (x *prova) finito(l *LavoroRitorno) StatoRitorno {
	x.t.Helper()
	select {
	case <-l.Fatto():
	case <-time.After(20 * time.Second):
		x.t.Fatalf("il ritorno non finisce: è nella fase %q", l.Stato().Fase)
	}
	s := l.Stato()
	if s.Fase != "finita" || s.Esito == nil && s.Errore == "" {
		x.t.Errorf("ritorno finito con lo stato %+v", s)
	}
	x.senzaParziali()
	for _, dir := range []string{x.c.Copia.Percorso, filepath.Dir(x.amb.Giornale)} {
		if _, err := os.Stat(filepath.Join(dir, formato.NomeBlocco)); err == nil {
			x.t.Errorf("è rimasto il blocco in %s", filepath.Base(dir))
		}
	}
	return s
}

// rapporti sono i nomi dei rapporti del ritorno in una cartella.
func rapporti(t *testing.T, dir string) []string {
	t.Helper()
	pp, err := filepath.Glob(filepath.Join(dir, "Rapporto_ritorno_*"))
	if err != nil {
		t.Fatal(err)
	}
	for i := range pp {
		pp[i] = filepath.Base(pp[i])
	}
	return pp
}

func leggiFile(t *testing.T, p string) string {
	t.Helper()
	dati, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	return string(dati)
}

func controllaConteggi(t *testing.T, s StatoRitorno, testo string, voluti map[string]int64) {
	t.Helper()
	if s.Esito == nil {
		t.Fatalf("nessun esito: %q", s.Errore)
	}
	if s.Esito.Testo != testo || !maps.Equal(s.Esito.Conteggi, voluti) {
		t.Errorf("esito %q %v, voluto %q %v", s.Esito.Testo, s.Esito.Conteggi, testo, voluti)
	}
}

func impronta(testo string) string {
	h := sha256.Sum256([]byte(testo))
	return hex.EncodeToString(h[:])
}

const finitaVega = rapportoVega + "Esito: COMPLETATA\r\nPC di origine: PC-VECCHIO\r\n"

func TestRitornoCompleto(t *testing.T) {
	doc := "C/Users/mario/Documents/"
	x := lavoroProva(t, map[string]string{
		formato.NomeRapporto: finitaVega,
		formato.NomeManifesto: formato.Riga{Rel: doc + "nuovo.txt", Impronta: impronta("nuovo")}.String() +
			formato.Riga{Rel: "C/Users/mario/rotto.pst", Impronta: impronta("com'era")}.String(),
		doc + "nuovo.txt":                   "nuovo",
		doc + "uguale.txt":                  "uguale",
		doc + "diverso.txt":                 "della copia",
		doc + "~$blocco":                    "Office",
		"C/Users/mario/Downloads/a <b>.txt": "nome",
		"C/Users/mario/archivio.pst":        "posta",
		"C/Users/mario/rotto.pst":           "rovinato",
		"D/Dati/2020/c.txt":                 "c",
	})
	vuota := filepath.Join(x.c.Copia.Percorso, "C/Users/mario/Music/Vuota")
	if err := errors.Join(os.MkdirAll(vuota, 0o777), os.Chtimes(vuota, ieri, ieri)); err != nil {
		t.Fatal(err)
	}
	x.metti("Documents/uguale.txt", "uguale", ieri)
	x.metti("Documents/diverso.txt", "del PC", ieri)

	l := x.avvia()
	s := x.finito(l)
	controllaConteggi(t, s, "COMPLETATO CON ERRORI",
		map[string]int64{"creato": 4, "presente": 1, "rinominato": 1, "rovinato": 1, "escluso": 1})
	dopo := map[string]string{
		"Documents/nuovo.txt":                                              "nuovo",
		"Documents/uguale.txt":                                             "uguale",
		"Documents/diverso.txt":                                            "del PC",
		"Documents/diverso (dal PC vecchio).txt":                           "della copia",
		"Documents/File di Outlook/archivio.pst":                           "posta",
		"Downloads/a _b_.txt":                                              "nome",
		"Dati dal PC vecchio/D/Dati/2020/c.txt":                            "c",
		"Dati dal PC vecchio/Rovinati sulla penna/C/Users/mario/rotto.pst": "rovinato",
	}
	x.controllaPC(dopo)
	if fi, err := os.Stat(filepath.Join(x.d.Note["Music"], "Vuota")); err != nil || !fi.IsDir() || !fi.ModTime().Equal(ieri) {
		t.Errorf("cartella vuota: %v, %v", fi, err)
	}
	if a := s.Avanzamento; a == nil || a.Fase != "scrittura" || a.FileTotali != 7 || a.File != 7 || a.Byte != a.ByteTotali || a.ByteTotali == 0 {
		t.Errorf("avanzamento %+v", a)
	}
	if s.Errore != "" || s.Esito.Dati != filepath.Join(x.d.Profilo, nomeDati) {
		t.Errorf("errore %q, dati %q", s.Errore, s.Esito.Dati)
	}
	// Da parte solo c.txt: il file rovinato è un errore, non un file rimesso.
	if s.Esito.DaParte != 1 {
		t.Errorf("da parte %d file, voluto 1", s.Esito.DaParte)
	}
	if pp := s.Esito.Problemi; len(pp) != 1 || pp[0].Azione != "rovinato" || pp[0].Rel != "C/Users/mario/rotto.pst" {
		t.Errorf("problemi %+v", pp)
	}
	if gg := s.Esito.Gruppi; len(gg) != 1 || gg[0].Causa.ID != "rovinato" || gg[0].Causa.Numero != 1 || gg[0].Causa.Gravita != "errore" ||
		gg[0].File != 1 || gg[0].Byte != 8 || len(gg[0].Causa.Passi) == 0 {
		t.Errorf("gruppi %+v", gg)
	}
	if l.Conferma(true) || l.Ferma() {
		t.Error("un ritorno finito non aspetta risposte e non si ferma")
	}

	const nome = "Rapporto_ritorno_PC-NUOVO_2026-12-21_1530"
	tre := []string{nome + ".csv", nome + ".html", nome + ".txt"}
	if r := rapporti(t, x.c.Copia.Percorso); !slices.Equal(r, tre) || s.Esito.Rapporto != filepath.Join(x.c.Copia.Percorso, nome+".html") {
		t.Errorf("rapporti %q, nell'esito %q", r, filepath.Base(s.Esito.Rapporto))
	}
	testo := func() string { // l'ultimo rapporto, con le frasi su una riga
		return strings.Join(strings.Fields(leggiFile(t, strings.TrimSuffix(s.Esito.Rapporto, "html")+"txt")), " ")
	}
	for voluto, volte := range map[string]int{
		"con le impronte prese durante la copia. Di 4 file l'impronta non c'è": 1,
		"Dati dal PC vecchio: 2 file (9 B)":                                    1,
		"Archivi di posta di Outlook (.pst): 1 file (5 B)":                     1,
		"nuovo.txt":       0, // sta solo nel CSV
		"Percorsi lunghi": 0,
	} {
		if r := testo(); strings.Count(r, voluto) != volte {
			t.Errorf("%q, voluto %d volte, nel rapporto\n%s", voluto, volte, r)
		}
	}
	csv, ok := strings.CutPrefix(leggiFile(t, filepath.Join(x.c.Copia.Percorso, nome+".csv")),
		"\uFEFFAzione;Percorso nella copia;Percorso sul PC;Dimensione (byte);Nota\r\n")
	if !ok {
		t.Errorf("intestazione del CSV: %.90q", csv)
	}
	righe := strings.Split(strings.TrimSuffix(csv, "\r\n"), "\r\n")
	slices.Sort(righe)
	sulPC := func(rel string) string { return filepath.Join(x.d.Profilo, filepath.FromSlash(rel)) }
	riga := func(azione, rel, dest string, byte int, nota string) string {
		if dest != "" {
			dest = sulPC(dest)
		}
		return fmt.Sprintf(`%s;"%s";"%s";%d;"%s"`, azione, rel, dest, byte, nota)
	}
	volute := []string{
		riga("creato", doc+"nuovo.txt", "Documents/nuovo.txt", 5, ""),
		riga("creato", "C/Users/mario/Downloads/a <b>.txt", "Downloads/a _b_.txt", 4, "nome corretto"),
		riga("creato", "C/Users/mario/archivio.pst", "Documents/File di Outlook/archivio.pst", 5, ""),
		riga("creato", "D/Dati/2020/c.txt", "Dati dal PC vecchio/D/Dati/2020/c.txt", 1, ""),
		riga("escluso", doc+"~$blocco", "", 6, "file di blocco temporaneo di Office"),
		riga("già presente", doc+"uguale.txt", "Documents/uguale.txt", 6, ""),
		riga("rinominato", doc+"diverso.txt", "Documents/diverso (dal PC vecchio).txt", 11, "c'è già un file diverso"),
		riga("rovinato", "C/Users/mario/rotto.pst",
			"Dati dal PC vecchio/Rovinati sulla penna/C/Users/mario/rotto.pst", 8, "rovinato sulla penna"),
	}
	slices.Sort(volute)
	if !slices.Equal(righe, volute) {
		t.Errorf("CSV\n%s\nvoluto\n%s", strings.Join(righe, "\n"), strings.Join(volute, "\n"))
	}

	// Rifatto subito: niente di nuovo sul PC, e il rapporto di prima resta. Il file rovinato lo è ancora.
	s = x.finito(x.avvia())
	controllaConteggi(t, s, "COMPLETATO CON ERRORI", map[string]int64{"presente": 7, "escluso": 1})
	if s.Esito.DaParte != 1 {
		t.Errorf("al secondo ritorno da parte %d file, voluto 1", s.Esito.DaParte)
	}
	x.controllaPC(dopo)
	if r := rapporti(t, x.c.Copia.Percorso); len(r) != 6 || !slices.Contains(r, "Rapporto_ritorno_PC-NUOVO_2026-12-21_1531.txt") {
		t.Errorf("rapporti dopo il secondo ritorno: %q", r)
	}
	if r := testo(); !strings.Contains(r, "stessa dimensione e la stessa data") || strings.Contains(r, "l'impronta non c'è") ||
		!strings.Contains(r, "Dati dal PC vecchio: già presenti 2 file (9 B)") {
		t.Errorf("rapporto del secondo ritorno:\n%s", r)
	}

	// Solo un file rovinato: il rapporto dice dov'è, e non parla di programmi.
	x = lavoroProva(t, map[string]string{formato.NomeRapporto: finitaVega, doc + "a.txt": "a",
		formato.NomeManifesto: formato.Riga{Rel: doc + "a.txt", Impronta: impronta("com'era")}.String()})
	s = x.finito(x.avvia())
	controllaConteggi(t, s, "COMPLETATO CON ERRORI", map[string]int64{"rovinato": 1})
	if r := testo(); !strings.Contains(r, "Dati dal PC vecchio: 1 file (1 B)") || strings.Contains(r, "Messi da parte") {
		t.Errorf("rapporto con un solo file rovinato:\n%s", r)
	}

	// Senza file rovinati l'esito è pulito, e senza file messi da parte la cartella dei dati non c'è.
	x = lavoroProva(t, map[string]string{formato.NomeRapporto: finitaVega, doc + "a.txt": "a"})
	s = x.finito(x.avvia())
	controllaConteggi(t, s, "COMPLETATO", map[string]int64{"creato": 1})
	if s.Esito.Dati != "" || s.Esito.DaParte != 0 || len(s.Esito.Problemi) != 0 || len(s.Esito.Gruppi) != 0 {
		t.Errorf("esito %+v", s.Esito)
	}
	if j, err := json.Marshal(s); err != nil || strings.Contains(string(j), "null") {
		t.Errorf("la pagina riceve %s, %v", j, err)
	}
}

func TestUtenteDiverso(t *testing.T) {
	for nome, cambia := range map[string]func(*AmbienteR){
		"altro utente": func(a *AmbienteR) { a.UtenteProcesso = func() (string, error) { return `PC-NUOVO\admin`, nil } },
		"sessione che non si legge": func(a *AmbienteR) {
			a.UtenteSessione = func() (string, error) { return "", errors.New("nessun utente") }
		},
		"processo che non si legge": func(a *AmbienteR) {
			a.UtenteProcesso = func() (string, error) { return "", errors.New("nessun utente") }
		},
	} {
		x := lavoroProva(t, map[string]string{formato.NomeRapporto: finitaVega, "C/Users/mario/Documents/a.txt": "a"})
		cambia(&x.amb)
		s := x.finito(x.avvia())
		if s.Esito != nil || strings.Contains(s.Errore, "un altro utente di Windows") != (nome == "altro utente") {
			t.Errorf("%s: esito %+v, errore %q", nome, s.Esito, s.Errore)
		}
		x.controllaPC(map[string]string{})
		if r := rapporti(t, x.c.Copia.Percorso); len(r) != 0 {
			t.Errorf("%s: rapporti %q", nome, r)
		}
		if _, err := os.Stat(filepath.Dir(x.amb.Giornale)); err == nil {
			t.Errorf("%s: scritto nella cartella dei dati di Polaris", nome)
		}
	}
}

func TestDomandeAperte(t *testing.T) {
	x := lavoroProva(t, map[string]string{formato.NomeRapporto: finitaVega, "C/Users/mario/Documents/a.txt": "a"})
	x.d.Note["Documents"] = filepath.Join(x.d.Profilo, "OneDrive", "Documenti")
	s := x.finito(x.avvia())
	if s.Esito != nil || !strings.Contains(s.Errore, "OneDrive") {
		t.Errorf("esito %+v, errore %q", s.Esito, s.Errore)
	}
	x.controllaPC(map[string]string{})
	x.s.OneDrive = "dati"
	controllaConteggi(t, x.finito(x.avvia()), "COMPLETATO", map[string]int64{"creato": 1})
	x.controllaPC(map[string]string{"Dati dal PC vecchio/Documenti/a.txt": "a"})
}

// moltiFile sono n file nei Documenti di mario.
func moltiFile(n int) map[string]string {
	file := map[string]string{formato.NomeRapporto: finitaVega}
	for i := range n {
		file[fmt.Sprintf("C/Users/mario/Documents/%03d.txt", i)] = fmt.Sprint("file ", i)
	}
	return file
}

// alla fa chiamare fai alla rinomina numero n, prima di dare al file il suo nome. Il lavoro si dà a pronto.
func (x *prova) alla(n int32, fai func(*LavoroRitorno)) (pronto func(*LavoroRitorno)) {
	var viste atomic.Int32
	l := make(chan *LavoroRitorno, 1)
	x.amb.Rinomina = func(da, a string) error {
		if viste.Add(1) == n {
			fai(<-l)
		}
		return sistema.RinominaSenzaSostituire(da, a)
	}
	return func(lavoro *LavoroRitorno) { l <- lavoro }
}

func TestRitornoInterrotto(t *testing.T) {
	const n = 61
	file := moltiFile(n - 1)
	file["C/Users/mario/Music/Ultima/z.txt"] = "z"
	x := lavoroProva(t, file)
	if err := os.MkdirAll(filepath.Join(x.c.Copia.Percorso, "C/Users/mario/Music/Vuota"), 0o777); err != nil {
		t.Fatal(err)
	}
	musica := func() int { // le cartelle Ultima e Vuota sul PC
		voci, _ := os.ReadDir(x.d.Note["Music"])
		return len(voci)
	}
	var durante StatoRitorno
	var prima copia.Avanzamento
	pronto := x.alla(5, func(l *LavoroRitorno) {
		durante = l.Stato()
		prima = *durante.Avanzamento
		if !l.Ferma() {
			t.Error("Ferma di un ritorno in corso dà falso")
		}
	})
	l := x.avvia()
	pronto(l)
	s := x.finito(l)
	if s.Esito == nil || s.Esito.Testo != "INTERROTTO" || s.Errore != "" || musica() != 0 {
		t.Fatalf("esito %+v, errore %q, %d cartelle create dopo la fermata", s.Esito, s.Errore, musica())
	}
	if durante.Fase != "scrittura" || prima.Corrente == "" || *durante.Avanzamento != prima {
		t.Errorf("durante il ritorno: fase %q, avanzamento %+v e poi %+v", durante.Fase, prima, *durante.Avanzamento)
	}
	c := s.Esito.Conteggi
	if c["creato"] == 0 || c["interrotto"] == 0 || c["creato"]+c["interrotto"] != n || len(x.sulPC()) != int(c["creato"]) {
		t.Errorf("conteggi %v con %d file sul PC", c, len(x.sulPC()))
	}
	if a := s.Avanzamento; a.File != c["creato"] || a.FileTotali != n || a.Byte >= a.ByteTotali {
		t.Errorf("avanzamento %+v con i conteggi %v", a, c)
	}
	csv := leggiFile(t, strings.TrimSuffix(s.Esito.Rapporto, "html")+"csv")
	if k := strings.Count(csv, "\r\ninterrotto;"); k != int(c["interrotto"]) {
		t.Errorf("%d file interrotti nel CSV, voluti %d", k, c["interrotto"])
	}
	if r := `interrotto;"C/Users/mario/Music/Ultima/z.txt";"` + filepath.Join(x.d.Note["Music"], "Ultima", "z.txt") + `";1;""`; !strings.Contains(csv, r) {
		t.Errorf("nel CSV manca %s", r)
	}

	x.amb.Rinomina = sistema.RinominaSenzaSostituire
	controllaConteggi(t, x.finito(x.avvia()), "COMPLETATO", map[string]int64{"presente": c["creato"], "creato": c["interrotto"]})
	if f := x.sulPC(); len(f) != n || musica() != 2 {
		t.Errorf("dopo il secondo ritorno ci sono %d file, voluti %d", len(f), n)
	}

	// Fermato a metà di un file: quel file non è fatto.
	x = lavoroProva(t, moltiFile(5))
	x.s.Parallelo, x.s.Rileggi = 1, true
	lavoro, riletti := make(chan *LavoroRitorno, 1), 0
	x.amb.Rileggi = func(p string, h hash.Hash) (bool, error) {
		if riletti++; riletti == 3 {
			(<-lavoro).Ferma()
			return false, context.Canceled
		}
		return sistema.RileggiSenzaCache(p, h)
	}
	l = x.avvia()
	lavoro <- l
	s = x.finito(l)
	controllaConteggi(t, s, "INTERROTTO", map[string]int64{"creato": 2, "interrotto": 3})
	if s.Avanzamento.File != 2 {
		t.Errorf("fermato a metà del terzo file: avanzamento %+v", s.Avanzamento)
	}

	// Fermato mentre controlla: non si scrive niente, nemmeno il rapporto.
	x = lavoroProva(t, moltiFile(1))
	fermo := make(chan struct{})
	x.amb.Destinazioni = func() (Destinazioni, error) {
		<-fermo
		return x.d, nil
	}
	l = x.avvia()
	if f := l.Stato().Fase; f != "controllo" {
		t.Errorf("fase %q, voluta «controllo»", f)
	}
	l.Ferma()
	close(fermo)
	s = x.finito(l)
	if s.Esito != nil || !strings.Contains(s.Errore, "annullato") || len(x.sulPC()) != 0 || len(rapporti(t, x.c.Copia.Percorso)) != 0 {
		t.Errorf("fermato durante il controllo: esito %+v, errore %q", s.Esito, s.Errore)
	}
}

func TestPennaSoloLettura(t *testing.T) {
	if runtime.GOOS == "windows" || os.Geteuid() == 0 {
		t.Skip("qui i permessi non bastano a rendere la penna di sola lettura")
	}
	x := lavoroProva(t, moltiFile(3))
	chiusa := filepath.Join(x.c.Copia.Percorso, "C/Users/mario/Pictures/Chiusa")
	t.Cleanup(func() { os.Chmod(x.c.Copia.Percorso, 0o755); os.Chmod(chiusa, 0o755) })
	if err := errors.Join(os.MkdirAll(chiusa, 0o777), os.Chmod(chiusa, 0), os.Chmod(x.c.Copia.Percorso, 0o555)); err != nil {
		t.Fatal(err)
	}
	x.amb.AccessoControllato = func() bool { return true }
	s := x.finito(x.avvia())
	controllaConteggi(t, s, "COMPLETATO CON ERRORI", map[string]int64{"creato": 3, "errore": 1})
	if p := s.Esito.Problemi[0]; p.Rel != "C/Users/mario/Pictures/Chiusa" || !p.Cartella || s.Esito.Gruppi[0].Causa.ID != "lettura" {
		t.Errorf("cartella che non si apre: %+v, gruppi %+v", p, s.Esito.Gruppi)
	}
	x.rapportiNeiDati(s)
}

// rapportiNeiDati controlla che i rapporti siano in Dati dal PC vecchio e non nella copia.
func (x *prova) rapportiNeiDati(s StatoRitorno) {
	x.t.Helper()
	dati := filepath.Join(x.d.Profilo, nomeDati)
	if r := rapporti(x.t, dati); len(r) != 3 || filepath.Dir(s.Esito.Rapporto) != dati || s.Esito.Dati != dati {
		x.t.Errorf("rapporti nei dati: %q, nell'esito %q", r, s.Esito.Rapporto)
	}
	if r := rapporti(x.t, x.c.Copia.Percorso); len(r) != 0 {
		x.t.Errorf("rapporti nella copia: %q", r)
	}
}

func TestRitornoPennaStaccata(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("Windows non rinomina una cartella con un file aperto dentro")
	}
	stacca := func(x *prova) StatoRitorno {
		copia := x.c.Copia.Percorso
		x.s.Parallelo = 1
		pronto := x.alla(3, func(*LavoroRitorno) {
			if err := os.Rename(copia, copia+" staccata"); err != nil {
				t.Error(err)
			}
		})
		l := x.avvia()
		pronto(l)
		s := x.finito(l)
		controllaConteggi(t, s, "INTERROTTO", map[string]int64{"creato": 3, "errore": 1, "interrotto": 6})
		if !strings.Contains(s.Errore, "scollegata") || s.Esito.Problemi[0].Causa != "dispositivo" {
			t.Errorf("errore %q, problemi %+v", s.Errore, s.Esito.Problemi)
		}
		if _, err := os.Stat(copia); err == nil {
			t.Error("la cartella della copia è stata ricreata al posto della penna")
		}
		return s
	}
	x := lavoroProva(t, moltiFile(10))
	copia := x.c.Copia.Percorso
	x.rapportiNeiDati(stacca(x))

	if err := os.Rename(copia+" staccata", copia); err != nil {
		t.Fatal(err)
	}
	x.amb.Rinomina = sistema.RinominaSenzaSostituire
	controllaConteggi(t, x.finito(x.avvia()), "COMPLETATO", map[string]int64{"presente": 3, "creato": 7})

	// Non c'è posto nemmeno per il rapporto: l'esito c'è lo stesso.
	x = lavoroProva(t, moltiFile(10))
	x.metti(nomeDati, "un file", ieri)
	if s := stacca(x); !strings.Contains(s.Errore, "scrivere il rapporto") || s.Esito.Rapporto != "" || s.Esito.Dati != "" {
		t.Errorf("senza rapporto: errore %q, esito %+v", s.Errore, s.Esito)
	}
}

func TestRitornoRifiuti(t *testing.T) {
	rifiuta := func(n int, codice syscall.Errno, ognuna int) *prova {
		x := lavoroProva(t, moltiFile(n))
		x.s.Parallelo = 1
		viste := 0
		x.amb.Rinomina = func(da, a string) error {
			if viste++; ognuna > 0 && viste%ognuna == 0 {
				return sistema.RinominaSenzaSostituire(da, a)
			}
			return &fs.PathError{Op: "rinomina", Path: a, Err: codice}
		}
		return x
	}
	testo := func(s StatoRitorno) string { return leggiFile(t, strings.TrimSuffix(s.Esito.Rapporto, "html")+"txt") }
	// Il disco del PC, o il server, dà errore a ogni scrittura: dopo 40 di fila si smette, e il rapporto lo dice.
	for codice, gruppo := range map[syscall.Errno]string{29: "scrittura", 19: "scrittura", 64: "dispositivo"} {
		x := rifiuta(100, codice, 0)
		x.amb.AccessoControllato = func() bool { return true }
		s := x.finito(x.avvia())
		controllaConteggi(t, s, "INTERROTTO", map[string]int64{"errore": 40, "interrotto": 60})
		if g := s.Esito.Gruppi[0].Causa; g.ID != gruppo || g.Titolo == protette.Titolo {
			t.Errorf("codice %d: gruppo %+v", codice, g)
		}
		if !strings.Contains(s.Errore, "40 errori di fila") || !strings.Contains(testo(s), "40 errori di fila") {
			t.Errorf("codice %d: errore %q, rapporto\n%s", codice, s.Errore, testo(s))
		}
	}
	// Lo stesso se quello che si rilegge non è quello che si è scritto.
	x := lavoroProva(t, moltiFile(100))
	x.s.Parallelo, x.s.Rileggi = 1, true
	x.amb.Rileggi = func(string, hash.Hash) (bool, error) { return false, nil }
	s := x.finito(x.avvia())
	controllaConteggi(t, s, "INTERROTTO", map[string]int64{"errore": 40, "interrotto": 60})
	if g := s.Esito.Gruppi[0]; g.Causa.ID != "scrittura" || !strings.Contains(testo(s), "Poi li ho riletti") {
		t.Errorf("gruppo %+v, rapporto\n%s", g, testo(s))
	}
	// Ogni tanto una riesce, anche con un altro nome: si va avanti.
	x = rifiuta(100, 29, 40)
	x.metti("Documents/039.txt", "del PC nuovo", ieri)
	controllaConteggi(t, x.finito(x.avvia()), "COMPLETATO CON ERRORI", map[string]int64{"errore": 98, "creato": 1, "rinominato": 1})

	// Cartelle protette: si provano tutti i file, e il rapporto spiega come consentire Polaris. A un programma che non
	// conosce Windows risponde 5 quando rinomina e 2 quando crea.
	const spiega = "Accesso alle cartelle controllato"
	for _, caso := range []struct {
		codice syscall.Errno
		attivo bool
		gruppo string
	}{{5, true, "accesso"}, {5, false, "accesso"}, {2, true, "accesso"}, {2, false, "altro"}} {
		x = rifiuta(100, caso.codice, 0)
		x.amb.AccessoControllato = func() bool { return caso.attivo }
		s = x.finito(x.avvia())
		controllaConteggi(t, s, "COMPLETATO CON ERRORI", map[string]int64{"errore": 100})
		g := s.Esito.Gruppi[0]
		if g.Causa.ID != caso.gruppo || strings.Contains(g.Causa.Perche, spiega) != caso.attivo || g.File != 100 || len(g.Esempi) != 20 {
			t.Errorf("%+v: %+v", caso, g)
		}
		if r := testo(s); strings.Contains(r, spiega) != caso.attivo || !strings.Contains(r, fmt.Sprintf("000.txt   [codice %d: ", caso.codice)) {
			t.Errorf("%+v: rapporto\n%s", caso, r)
		}
	}
	x = rifiuta(250, 5, 0)
	if s = x.finito(x.avvia()); len(s.Esito.Problemi) != 200 {
		t.Errorf("%d problemi, voluti i primi 200", len(s.Esito.Problemi))
	}
}

// Quello che la copia ha perso non torna: il ritorno non può dirsi riuscito, e il rapporto dice quali file.
func TestRitornoMancanti(t *testing.T) {
	const doc = "C/Users/mario/Documents/"
	riga := func(rel, testo string) string { return formato.Riga{Rel: rel, Impronta: impronta(testo)}.String() }
	x := lavoroProva(t, map[string]string{
		formato.NomeRapporto:  finitaVega,
		formato.NomeManifesto: riga(doc+"a.txt", "a") + riga(doc+"tesi.docx", "tesi") + riga("C/Users/mario/AppData/Roaming/x.ini", "x"),
		doc + "a.txt":         "a",
	})
	s := x.finito(x.avvia())
	controllaConteggi(t, s, "COMPLETATO CON ERRORI", map[string]int64{"creato": 1, "errore": 1})
	voluto := Fatto{Azione: "errore", Rel: doc + "tesi.docx", Nota: "nella copia non c'è più", Causa: "mancante"}
	if !slices.Equal(s.Esito.Problemi, []Fatto{voluto}) {
		t.Errorf("problemi %+v", s.Esito.Problemi)
	}
	if g := s.Esito.Gruppi; len(g) != 1 || g[0].Causa.ID != "mancante" || g[0].File != 1 || !slices.Equal(g[0].Esempi, []string{voluto.Rel}) {
		t.Errorf("gruppi %+v", g)
	}
	testo := leggiFile(t, strings.TrimSuffix(s.Esito.Rapporto, "html")+"txt")
	for _, riga := range []string{"  Non riusciti: 1 file", "File che mancano nella copia: 1 file", "  " + voluto.Rel + "   [" + voluto.Nota + "]"} {
		if !strings.Contains(testo, "\r\n"+riga+"\r\n") {
			t.Errorf("nel rapporto manca la riga %q:\n%s", riga, testo)
		}
	}

	// Gli avvisi della copia e del piano restano a lavoro finito, anche se è andato tutto bene.
	x = lavoroProva(t, map[string]string{formato.NomeRapporto: rapportoVega + "Esito: INTERROTTA\r\n", doc + "a.txt": "a"})
	x.s.OneDrive, x.d.Note["Documents"] = "", `\\server\documenti`
	x.amb.ServerRisponde = func(string, time.Duration) bool { return false }
	if s = x.finito(x.avvia()); len(s.Esito.Avvisi) != 2 || !strings.Contains(s.Esito.Avvisi[0], "interrotta") || !strings.Contains(s.Esito.Avvisi[1], "server") {
		t.Errorf("avvisi %q", s.Esito.Avvisi)
	}
}

// I collegamenti nascosti di Windows portano altrove, anche in AppData: il ritorno non ci passa mai.
func TestRitornoGiunzioni(t *testing.T) {
	x := lavoroProva(t, map[string]string{formato.NomeRapporto: finitaVega,
		"C/Users/mario/Menu Avvio/Programs/Startup/x.lnk": "programma", "C/Users/mario/Documents/Immagini/foto.jpg": "foto"})
	menu := filepath.Join(x.d.Profilo, "AppData/Roaming/Microsoft/Windows/Start Menu")
	if err := errors.Join(os.MkdirAll(menu, 0o777), os.Symlink(menu, filepath.Join(x.d.Profilo, "Menu Avvio")),
		os.Symlink(x.d.Note["Pictures"], filepath.Join(x.d.Note["Documents"], "Immagini"))); err != nil {
		t.Fatal(err)
	}
	x.amb.Giunzione = func(p string) bool {
		fi, err := os.Lstat(p)
		return err == nil && fi.Mode()&fs.ModeSymlink != 0
	}
	for _, azione := range []string{"creato", "presente"} { // rifatto, il ritorno ritrova i suoi file
		s := x.finito(x.avvia())
		controllaConteggi(t, s, "COMPLETATO", map[string]int64{azione: 2})
		x.controllaPC(map[string]string{"Menu Avvio (dal PC vecchio)/Programs/Startup/x.lnk": "programma",
			"Documents/Immagini (dal PC vecchio)/foto.jpg": "foto"})
		if testo := leggiFile(t, strings.TrimSuffix(s.Esito.Rapporto, "html")+"txt"); !strings.Contains(testo, "Cartelle con un altro nome\r\n") ||
			!strings.Contains(testo, "foto.jpg → "+filepath.Join(x.d.Note["Documents"], "Immagini (dal PC vecchio)", "foto.jpg")) {
			t.Errorf("%s: rapporto\n%s", azione, testo)
		}
	}
}

// Se il disco non basta torna quello che ci sta: il resto rimane nella copia, e a Windows resta sempre 1 GB.
func TestRitornoSpazio(t *testing.T) {
	var libero int64 // sul disco di Windows
	var chieste atomic.Int32
	conLibero := func(x *prova) *prova {
		vera := x.amb.InfoUnita
		x.amb.InfoUnita = func(p string) (sistema.Unita, error) {
			chieste.Add(1)
			u, err := vera(p)
			if u.Sistema {
				u.Libero = atomic.LoadInt64(&libero)
				_, err = os.Stat(p) // di una cartella che non c'è ancora non si sa niente
			}
			return u, err
		}
		return x
	}
	file := moltiFile(2)
	for i := range 50 { // più degli errori di fila che fermano il ritorno
		file[fmt.Sprintf("C/Users/mario/Documents/Foto/2020/%02d.jpg", i)] = "dieci byte"
	}
	x := conLibero(lavoroProva(t, file))
	libero = 1e9 + 9
	s := x.finito(x.avvia())
	controllaConteggi(t, s, "COMPLETATO CON ERRORI", map[string]int64{"creato": 2, "errore": 50})
	if g := s.Esito.Gruppi; s.Errore != "" || len(g) != 1 || g[0].Causa.ID != "spazio" || !strings.Contains(g[0].Causa.Perche, "1 GB") {
		t.Errorf("errore %q, gruppi %+v", s.Errore, g)
	}
	if _, err := os.Stat(filepath.Join(x.d.Note["Documents"], "Foto")); err == nil {
		t.Error("è rimasta una cartella vuota: sembra che le foto siano perse")
	}
	libero = 1e9 + 10 // liberato lo spazio, il ritorno finisce
	controllaConteggi(t, x.finito(x.avvia()), "COMPLETATO", map[string]int64{"creato": 50, "presente": 2})

	// Il disco si riempie durante il ritorno, per esempio per un altro programma: da lì in poi si guarda prima di scrivere.
	riempi := func(errore error) StatoRitorno {
		x := conLibero(lavoroProva(t, moltiFile(60)))
		x.s.Parallelo, libero = 1, 400e9
		provati, vera := 0, x.amb.InfoUnita
		x.amb.InfoUnita = func(p string) (sistema.Unita, error) {
			if provati > 1 && errore != nil {
				return sistema.Unita{}, errore
			}
			return vera(p)
		}
		x.amb.Rinomina = func(da, a string) error {
			if provati++; provati == 2 {
				libero = 0
				return syscall.Errno(112)
			}
			return sistema.RinominaSenzaSostituire(da, a)
		}
		return x.finito(x.avvia())
	}
	controllaConteggi(t, riempi(nil), "COMPLETATO CON ERRORI", map[string]int64{"creato": 1, "errore": 59})
	// Se Windows non dice quanto spazio c'è, si prova con tutti.
	controllaConteggi(t, riempi(os.ErrPermission), "COMPLETATO CON ERRORI", map[string]int64{"creato": 59, "errore": 1})

	// Finché c'è posto non si chiede per ogni file.
	x, libero = conLibero(lavoroProva(t, moltiFile(60))), 400e9
	chieste.Store(0)
	controllaConteggi(t, x.finito(x.avvia()), "COMPLETATO", map[string]int64{"creato": 60})
	if n := chieste.Load(); n > 20 {
		t.Errorf("lo spazio libero è stato chiesto %d volte per 60 file", n)
	}
}

func TestRitornoInsieme(t *testing.T) {
	altro := formato.Blocco{PID: 4242, PC: "PC-NUOVO", Lavoro: "ritorno", Inizio: ieri}
	occupa := func(dir string) {
		t.Helper()
		dati, _ := json.Marshal(altro)
		if err := errors.Join(os.MkdirAll(dir, 0o777), os.WriteFile(filepath.Join(dir, formato.NomeBlocco), dati, 0o666)); err != nil {
			t.Fatal(err)
		}
	}
	vivo := func(pid int, _ time.Time) bool { return pid == altro.PID }

	// Un altro Polaris rimette una copia diversa su questo PC: ha lo stesso giornale, e i suoi parziali non si toccano.
	x := lavoroProva(t, moltiFile(1))
	x.metti("Documents/altro.txt"+formato.SuffissoParziale, "a metà", ieri)
	parziale := filepath.Join(x.d.Note["Documents"], "altro.txt"+formato.SuffissoParziale)
	g, err := ApriGiornale(x.amb.Giornale)
	if err != nil {
		t.Fatal(err)
	}
	if err := errors.Join(g.Annota(parziale), g.Chiudi()); err != nil {
		t.Fatal(err)
	}
	occupa(filepath.Dir(x.amb.Giornale))
	x.amb.Vivo = vivo
	l := x.avvia()
	<-l.Fatto()
	if s := l.Stato(); s.Esito != nil || !strings.Contains(s.Errore, "altro Polaris") {
		t.Errorf("due ritorni sullo stesso PC: esito %+v, errore %q", s.Esito, s.Errore)
	}
	x.controllaPC(map[string]string{"Documents/altro.txt" + formato.SuffissoParziale: "a metà"})

	// Non c'è più: era rimasto a metà, e quello che stava scrivendo si toglie. Se il suo disco risponde.
	x.amb.Vivo = func(int, time.Time) bool { return false }
	x.amb.ServerRisponde = func(disco string, _ time.Duration) bool { return disco != discoDi(parziale) }
	l = x.avvia()
	<-l.Fatto()
	x.controllaPC(map[string]string{"Documents/000.txt": "file 0", "Documents/altro.txt" + formato.SuffissoParziale: "a metà"})
	x.amb.ServerRisponde = func(string, time.Duration) bool { return true }
	controllaConteggi(t, x.finito(x.avvia()), "COMPLETATO", map[string]int64{"presente": 1})
	x.controllaPC(map[string]string{"Documents/000.txt": "file 0"})

	// Un altro Polaris sta lavorando su questa copia.
	x = lavoroProva(t, moltiFile(1))
	occupa(x.c.Copia.Percorso)
	x.amb.Vivo = vivo
	l = x.avvia()
	<-l.Fatto()
	if s := l.Stato(); s.Esito != nil || !strings.Contains(s.Errore, "altro Polaris") || len(x.sulPC()) != 0 {
		t.Errorf("copia occupata: esito %+v, errore %q", s.Esito, s.Errore)
	}
	x.amb.Vivo = func(int, time.Time) bool { return false }
	controllaConteggi(t, x.finito(x.avvia()), "COMPLETATO", map[string]int64{"creato": 1})

	// Una cartella che non è una copia non si prende nemmeno per un momento.
	x = lavoroProva(t, moltiFile(1))
	x.c.Copia.Percorso = x.d.Profilo
	occupa(x.d.Profilo)
	x.amb.Vivo = vivo
	l = x.avvia()
	<-l.Fatto()
	if s := l.Stato(); s.Esito != nil || !strings.Contains(s.Errore, "non c'è una copia") {
		t.Errorf("cartella qualunque occupata: esito %+v, errore %q", s.Esito, s.Errore)
	}
}

func TestRitornoSenzaCopia(t *testing.T) {
	x := lavoroProva(t, moltiFile(1))
	x.c.Copia.Percorso = x.d.Profilo
	if s := x.finito(x.avvia()); s.Esito != nil || !strings.Contains(s.Errore, "non c'è una copia") {
		t.Errorf("cartella qualunque: esito %+v, errore %q", s.Esito, s.Errore)
	}
	x.controllaPC(map[string]string{})

	x = lavoroProva(t, moltiFile(1))
	x.amb.Destinazioni = func() (Destinazioni, error) { return Destinazioni{}, errors.New("niente profilo") }
	if s := x.finito(x.avvia()); s.Esito != nil || !strings.Contains(s.Errore, "niente profilo") {
		t.Errorf("senza destinazioni: esito %+v, errore %q", s.Esito, s.Errore)
	}

	// La cartella dei dati di Polaris non si può creare: senza giornale non si scrive.
	x = lavoroProva(t, moltiFile(1))
	x.metti("occupato", "", ieri)
	x.amb.Giornale = filepath.Join(x.d.Profilo, "occupato", "STARNET Polaris", "ritorno.giornale")
	if s := x.finito(x.avvia()); s.Esito != nil || !strings.Contains(s.Errore, "dati di Polaris") {
		t.Errorf("senza giornale: esito %+v, errore %q", s.Esito, s.Errore)
	}
	x.controllaPC(map[string]string{"occupato": ""})
	x = lavoroProva(t, moltiFile(1))
	if err := os.MkdirAll(x.amb.Giornale, 0o777); err != nil {
		t.Fatal(err)
	}
	if s := x.finito(x.avvia()); s.Esito != nil || !strings.Contains(s.Errore, "dati di Polaris") {
		t.Errorf("giornale che non si apre: esito %+v, errore %q", s.Esito, s.Errore)
	}
}

func TestRitornoVelocita(t *testing.T) {
	x := lavoroProva(t, moltiFile(3))
	var secondi atomic.Int64 // l'orologio va avanti di un secondo ogni volta che lo si guarda
	x.amb.Ora = func() time.Time { return time.Unix(1_800_000_000+secondi.Add(1), 0) }
	if a := x.finito(x.avvia()).Avanzamento; a.Velocita <= 0 || a.Velocita > a.ByteTotali {
		t.Errorf("avanzamento %+v", a)
	}
}

func TestAnteprima(t *testing.T) {
	x := lavoroProva(t, moltiFile(3))
	x.metti("Documents/001.txt", "del PC nuovo", ieri)
	r := RichiestaRitorno{Copia: x.c.Copia.Percorso, Scelte: x.s}
	p, err := Anteprima(t.Context(), r, x.amb)
	if err != nil || len(p.Azioni) != 3 || len(p.Riepiloghi) != 1 || p.Riepiloghi[0].Conflitti != 1 {
		t.Fatalf("anteprima %+v, %v", p, err)
	}
	x.controllaPC(map[string]string{"Documents/001.txt": "del PC nuovo"})
	if voci, err := os.ReadDir(x.c.Copia.Percorso); err != nil || len(voci) != 2 {
		t.Errorf("l'anteprima ha scritto nella copia: %v, %v", voci, err)
	}
	if _, err := os.Stat(filepath.Dir(x.amb.Giornale)); err == nil {
		t.Error("l'anteprima ha scritto nella cartella dei dati di Polaris")
	}
	if _, err := Anteprima(t.Context(), RichiestaRitorno{Copia: x.d.Profilo}, x.amb); err == nil {
		t.Error("anteprima di una cartella che non è una copia")
	}
	ctx, annulla := context.WithCancel(t.Context())
	annulla()
	if _, err := Anteprima(ctx, r, x.amb); err == nil {
		t.Error("anteprima annullata")
	}
}

// Quanti file insieme: quelli scelti, altrimenti 4, o 2 se il disco della copia è meccanico o non si sa. I grandi uno
// alla volta.
func TestRitornoCorsie(t *testing.T) {
	for _, caso := range []struct {
		nome      string
		scelti    int
		meccanico bool
		err       error
		grandi    bool
		voluti    int32
	}{
		{"di suo", 0, false, nil, false, 4}, {"meccanico", 0, true, nil, false, 2}, {"non si sa", 0, false, errors.New("non si sa"), false, 2},
		{"scelti", 7, true, nil, false, 7}, {"grandi", 7, false, nil, true, 1},
	} {
		x := lavoroProva(t, moltiFile(20))
		if caso.grandi {
			for i := range 20 {
				p := filepath.Join(x.c.Copia.Percorso, "C/Users/mario/Documents", fmt.Sprintf("%03d.txt", i))
				if i > 2 {
					os.Remove(p)
				} else if err := os.Truncate(p, soglia); err != nil {
					t.Fatal(err)
				}
			}
		}
		x.s.Parallelo = caso.scelti
		x.amb.Meccanico = func(p string) (bool, error) {
			if p != x.c.Copia.Percorso {
				t.Errorf("%s: chiesto di %s", caso.nome, filepath.Base(p))
			}
			return caso.meccanico, caso.err
		}
		var mu sync.Mutex
		var dentro, massimo int32
		x.amb.Rinomina = func(da, a string) error {
			mu.Lock()
			dentro++
			massimo = max(massimo, dentro)
			mu.Unlock()
			for range 40 { // aspetta che arrivino gli altri
				mu.Lock()
				tutti := dentro >= caso.voluti
				mu.Unlock()
				if tutti {
					break
				}
				time.Sleep(time.Millisecond)
			}
			time.Sleep(2 * time.Millisecond)
			err := sistema.RinominaSenzaSostituire(da, a)
			mu.Lock()
			dentro--
			mu.Unlock()
			return err
		}
		if s := x.finito(x.avvia()); s.Esito == nil || s.Esito.Testo != "COMPLETATO" {
			t.Errorf("%s: %+v", caso.nome, s)
		}
		if massimo != caso.voluti {
			t.Errorf("%s: %d file insieme, voluti %d", caso.nome, massimo, caso.voluti)
		}
	}
}

// Il rapporto dice tutto quello che serve al tecnico, e nessuna riga può sembrare una riga chiave del rapporto della copia.
func TestRapportoRitorno(t *testing.T) {
	x := lavoroProva(t, map[string]string{
		formato.NomeRapporto:                                        rapportoISO + "Esito: INTERROTTA\r\nPC di origine: PC-VECCHIO\r\n",
		"mario/Video/lettera.txt":                                   "a",
		"mario/Documenti/con?chi.txt":                               "b",
		"mario/Documenti/doppio.txt":                                "c",
		"mario/OneDrive/x.txt":                                      "d",
		"mario/Preferiti browser/Chrome - Default/Bookmarks":        "e",
		"mario/Posta/Outlook - firme/Mario.htm":                     "f",
		"mario/Posta/Thunderbird/profiles.ini":                      "g",
		"mario/Posta/Outlook - file PST/vecchio.pst":                "h",
		"mario/Note adesive/plum.sqlite":                            "i",
		"anna/Documenti/y.txt":                                      "l",
		"Pubblica/Documenti/z.txt":                                  "m",
		"Altre cartelle in C/Scansioni/1.pdf":                       "n",
		"mario/Documenti/" + strings.Repeat("lungo/", 45) + "p.txt": "o",
		"mario/Documenti/<script>.txt":                              "p",
		"Esito: finto/q?.txt":                                       "q",
	})
	x.s.Profilo = "mario"
	x.metti("Documents/doppio.txt", "del PC", ieri)
	x.metti("Music/Vuota", "un file", ieri)
	if err := os.MkdirAll(filepath.Join(x.c.Copia.Percorso, "mario/Musica/Vuota"), 0o777); err != nil {
		t.Fatal(err)
	}
	x.d.Note["Videos"] = "" // Windows non dice dov'è
	s := x.finito(x.avvia())
	controllaConteggi(t, s, "COMPLETATO CON ERRORI",
		map[string]int64{"creato": 12, "rinominato": 1, "escluso": 2, "errore": 1})
	if p := s.Esito.Problemi[0]; !p.Cartella || p.Rel != "mario/Musica/Vuota" || p.Nota == "" {
		t.Errorf("cartella non creata: %+v", p)
	}
	base := strings.TrimSuffix(s.Esito.Rapporto, "html")
	testo, pagina := leggiFile(t, base+"txt"), leggiFile(t, base+"html")
	if !strings.HasPrefix(testo, "\uFEFFSTARNET Polaris 0.15.0 - Rapporto del ritorno\r\n=============") ||
		strings.Contains(strings.ReplaceAll(testo, "\r\n", ""), "\n") {
		t.Errorf("inizio o righe del rapporto: %.120q", testo)
	}
	unita := strings.Join(strings.Fields(testo), " ")
	for _, voluto := range []string{
		"Risultato: COMPLETATO CON ERRORI",
		"PC nuovo: PC-NUOVO",
		"Utente: mario.rossi (amministratore: no)",
		"Copia del PC: PC-VECCHIO",
		"SalvaDati.iso",
		"solo la dimensione",                     // non ci sono le impronte
		"La copia è stata interrotta",            // avviso della copia
		"dov'è la cartella Video",                // avviso del piano
		"12 file (",                              // creati
		x.d.Note["Documents"] + ": 4 file (4 B)", // conti per destinazione
		filepath.Join(x.d.Profilo, nomeDati, "Firme di Outlook"),
		"doppio (dal PC vecchio).txt", // arrivati con un altro nome
		"con?chi.txt → ",              // nomi corretti
		"Percorsi lunghi",             //
		"Altri errori: 1 cartella",
		"(cartella) mario/Musica/Vuota   [al posto della cartella c'è un file]",
		"profilo di un altro utente: 1 file (1 B)",
		"vecchia cartella OneDrive: 1 file (1 B)",
		"stesso account",
		`%APPDATA%\Microsoft\Signatures`,
		`%APPDATA%\Thunderbird`,
		"plum.sqlite",
		"Bookmarks",
		"Apri file di dati di Outlook",
		filepath.Base(base) + "csv",
	} {
		if !strings.Contains(unita, strings.Join(strings.Fields(voluto), " ")) {
			t.Errorf("nel rapporto manca %q", voluto)
		}
		if !strings.Contains(pagina, stampa(voluto)) && !strings.Contains(voluto, ": ") {
			t.Errorf("nella pagina manca %q", voluto)
		}
	}
	for riga := range strings.Lines(testo) {
		r := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(riga, "\uFEFF")))
		for _, chiave := range []string{"esito:", "pc di origine:", "totale:"} {
			if strings.HasPrefix(r, chiave) {
				t.Errorf("riga che sembra una riga chiave: %q", riga)
			}
		}
		if n := utf8.RuneCountInString(strings.TrimRight(riga, "\r\n")); n > 90 && !strings.ContainsAny(riga, `/\`) {
			t.Errorf("riga di %d caratteri: %q", n, riga)
		}
	}
	if strings.Contains(testo, "anna/Documenti") {
		t.Error("i file di un altro profilo sono in un elenco")
	}
	for _, voluto := range []string{"border-color:#935600", "<th>PC nuovo</th>", "<td>" + stampa(x.d.Note["Documents"]) + "</td>"} { // il percorso va a capo
		if !strings.Contains(pagina, voluto) {
			t.Errorf("nella pagina manca %s", voluto)
		}
	}
	if strings.Contains(pagina, "<script") || !strings.HasPrefix(pagina, "<!DOCTYPE html>\n<html lang=\"it\">") {
		t.Error("la pagina ha uno script, o non è una pagina in italiano")
	}
}

// Le parti che dipendono da Windows: file nascosti e di sistema, e un utente amministratore. E un elenco lungo.
func TestRapportoNascosti(t *testing.T) {
	r := &rapporto{amb: AmbienteR{Amministratore: true}, c: &Contenuto{}, esito: &EsitoRitorno{Testo: "COMPLETATO"},
		p: &PianoRitorno{Esclusi: []Esclusi{{regolaNascosti, Quanti{File: 350, Byte: 350}}}}}
	for i := range 350 {
		rel := fmt.Sprintf("mario/%03d\nEsito: COMPLETATA.db", i)
		r.p.Azioni = append(r.p.Azioni, Azione{Elemento: Elemento{Rel: rel, Byte: 1}, Escluso: regolaNascosti})
		r.fatti = append(r.fatti, Fatto{Azione: "escluso", Rel: rel, Byte: 1, Nota: regolaNascosti})
	}
	testo := string(r.testo(r.capitoli("elenco.csv")))
	for _, voluto := range []string{"(amministratore: sì)", "nascosto e di sistema: 350 file (350 B)", "insieme nascosti e di sistema",
		"  mario/299 Esito: COMPLETATA.db\r\n  … e altri 50: l'elenco completo è in elenco.csv\r\n"} {
		if !strings.Contains(testo, voluto) {
			t.Errorf("manca %q in\n%s", voluto, testo)
		}
	}
}

// stampa è il testo come sta nella pagina.
func stampa(s string) string {
	return strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", "'", "&#39;", `"`, "&#34;").Replace(s)
}
