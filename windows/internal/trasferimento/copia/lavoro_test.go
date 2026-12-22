package copia

import (
	"fmt"
	"hash"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"reflect"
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

// lavoroProva scrive i file (percorso con «/» → contenuto) in una cartella del PC, prepara la penna e dà la richiesta
// che copia tutta la cartella del PC, con l'ambiente di prova che non aspetta davvero.
func lavoroProva(t *testing.T, file map[string]string) (src string, r Richiesta, amb Ambiente) {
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
	r = Richiesta{Segni: map[string]bool{src: true}, Unita: dest, Nome: "prova", Verifica: "completa"}
	amb = ambienteProva()
	amb.Attesa = func(time.Duration) {}
	return src, r, amb
}

// finito aspetta la fine del lavoro e ne dà lo stato.
func finito(t *testing.T, l *Lavoro) Stato {
	t.Helper()
	select {
	case <-l.Fatto():
	case <-time.After(20 * time.Second):
		t.Fatalf("il lavoro non finisce: è nella fase %q", l.Stato().Fase)
	}
	return l.Stato()
}

// inFase aspetta che il lavoro arrivi alla fase.
func inFase(t *testing.T, l *Lavoro, fase string) Stato {
	t.Helper()
	for scadenza := time.Now().Add(20 * time.Second); time.Now().Before(scadenza); time.Sleep(2 * time.Millisecond) {
		if s := l.Stato(); s.Fase == fase {
			return s
		}
	}
	t.Fatalf("il lavoro non arriva alla fase %q: è nella fase %q", fase, l.Stato().Fase)
	return Stato{}
}

// fermaApri fa aspettare amb.Apri finché si chiama sblocca; entra si chiude alla prima apertura.
func fermaApri(t *testing.T, amb *Ambiente) (entra <-chan struct{}, sblocca func()) {
	e, via := make(chan struct{}), make(chan struct{})
	prima, sblocca := sync.OnceFunc(func() { close(e) }), sync.OnceFunc(func() { close(via) })
	t.Cleanup(sblocca)
	apri := amb.Apri
	amb.Apri = func(p string, m sistema.Modo) (*os.File, error) {
		prima()
		<-via
		return apri(p, m)
	}
	return e, sblocca
}

func aspetta(t *testing.T, c <-chan struct{}) {
	t.Helper()
	select {
	case <-c:
	case <-time.After(20 * time.Second):
		t.Fatal("la copia non apre nessun file")
	}
}

// contiTornano controlla che ogni file trovato dall'analisi sia copiato, già presente, non copiato, escluso o solo
// online.
func contiTornano(t *testing.T, s Stato, trovati int64) {
	t.Helper()
	e := s.Esito
	if somma := e.Copiati + e.GiaPresenti + e.NonCopiati + e.Esclusi + e.SoloOnline; somma != trovati || s.Trovati != trovati {
		t.Errorf("conti: %d copiati + %d già presenti + %d non copiati + %d esclusi + %d solo online = %d; trovati %d, "+
			"attesi %d", e.Copiati, e.GiaPresenti, e.NonCopiati, e.Esclusi, e.SoloOnline, somma, s.Trovati, trovati)
	}
}

func leggi(t *testing.T, p string) string {
	t.Helper()
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

// righe divide un testo con CRLF in righe.
func righe(testo string) []string { return strings.Split(strings.TrimSuffix(testo, "\r\n"), "\r\n") }

func TestLavoroCompleto(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"a.txt": "uno", "sotto/b.txt": "due", "sotto/c.txt": "tre",
		"~$lettera.docx": "blocco di Office"})
	var (
		lp      atomic.Pointer[Lavoro]
		pronto  = make(chan struct{})
		mu      sync.Mutex
		fasi    []string
		sveglia []string
	)
	segna := func() {
		<-pronto
		f := lp.Load().Stato().Fase
		mu.Lock()
		defer mu.Unlock()
		if len(fasi) == 0 || fasi[len(fasi)-1] != f {
			fasi = append(fasi, f)
		}
	}
	apri, rileggi := amb.Apri, amb.Rileggi
	amb.Meccanico = func(string) (bool, error) { segna(); return false, nil }
	amb.Apri = func(p string, m sistema.Modo) (*os.File, error) { segna(); return apri(p, m) }
	amb.Rileggi = func(p string, h hash.Hash) (bool, error) {
		segna()
		os.Remove(filepath.Join(lp.Load().Stato().Cartella, formato.NomeIndice)) // alla fine si riscrive
		return rileggi(p, h)
	}
	amb.Sveglia = func() func() {
		sveglia = append(sveglia, "accesa")
		return func() { sveglia = append(sveglia, "spenta") }
	}
	l := Avvia(r, amb)
	lp.Store(l)
	close(pronto)
	s := finito(t, l)
	if s.Fase != "finita" || s.Errore != "" || s.Esito == nil {
		t.Fatalf("stato %+v", s)
	}
	if !slices.Equal(fasi, []string{"analisi", "copia", "verifica"}) {
		t.Errorf("fasi %q", fasi)
	}
	if !slices.Equal(sveglia, []string{"accesa", "spenta"}) {
		t.Errorf("il PC va tenuto sveglio durante la copia: %q", sveglia)
	}
	if want := filepath.Join(r.Unita, "SalvaDati_prova_2026-12-21_1530"); s.Cartella != want {
		t.Errorf("cartella %q, attesa %q", s.Cartella, want)
	}
	e := s.Esito
	want := Esito{Testo: "COMPLETATA: tutti i 3 file copiati e verificati", Titolo: "Copia completata",
		Sotto: "Tutti i 3 file sono nella copia, riletti dalla destinazione e identici all'originale.",
		Stato: formato.StatoOK, Copiati: 3, Esclusi: 1, Byte: 9, Gruppi: []Gruppo{}, Note: []Nota{},
		Rapporto: filepath.Join(s.Cartella, formato.NomeRapporto)}
	if !reflect.DeepEqual(*e, want) {
		t.Errorf("esito\n%+v\natteso\n%+v", *e, want)
	}
	contiTornano(t, s, 4)

	b := leggi(t, e.Rapporto)
	if !strings.HasPrefix(b, "\uFEFF") || strings.Count(b, "\n") != strings.Count(b, "\r\n") || strings.Count(b, "\r") != strings.Count(b, "\r\n") {
		t.Error("il rapporto deve avere la marca UTF-8 e solo righe CRLF")
	}
	testo := formato.LeggiTesto([]byte(b))
	rr := righe(testo)
	if rr[0] != "STARNET Polaris 0.14.0 - Rapporto della copia" || rr[1] != strings.Repeat("=", len([]rune(rr[0]))) {
		t.Errorf("intestazione %q", rr[:2])
	}
	for _, chiave := range []string{"Esito:", "PC di origine:", "TOTALE:"} {
		n := 0
		for _, riga := range rr {
			if strings.HasPrefix(strings.TrimSpace(riga), chiave) {
				n++
			}
		}
		i := strings.Index(testo, "\r\n"+chiave)
		if fine := strings.Index(testo[i+2:], "\r\n"); n != 1 || i < 0 || len([]rune(testo[:i+2+fine])) > 4000 {
			t.Errorf("la riga %q c'è %d volte, alla posizione %d: deve esserci una volta nei primi 4000 caratteri", chiave, n, i)
		}
	}
	if c := formato.RigheChiave(testo); c.Esito != want.Testo || c.PC != "PC-RECEPTION" || c.Totale != "copiati 3 file, 9 B" {
		t.Errorf("righe chiave %+v", c)
	}
	for _, riga := range []string{
		"Verifica: completa: 3 file riletti dalla destinazione e confrontati con l'originale tramite impronta SHA-256",
		"  " + src,
		"  Riletti e identici all'originale ........... 3  (9 B)",
		"  I conti tornano: 3 da copiare = 3 copiati + 0 già presenti + 0 non copiati.",
		"  SalvaDati_indice.json  l'indice che Polaris usa per rimettere i file sul PC nuovo",
		"Prima di staccare l'unità: chiudi Polaris e usa «Rimozione sicura dell'hardware» di Windows.",
	} {
		if !slices.Contains(rr, riga) {
			t.Errorf("nel rapporto manca la riga %q", riga)
		}
	}
	if !strings.Contains(testo, "PROBLEMI\r\n  Nessuno.") || strings.Contains(testo, "Tentativi:") ||
		strings.Contains(testo, "Velocità media:") {
		t.Error("senza problemi il rapporto dice «PROBLEMI» e «Nessuno.»; niente tentativi né velocità che non si sa")
	}
	if h := leggi(t, filepath.Join(s.Cartella, formato.NomeRapportoHTML)); !strings.Contains(h, "<h1>Polaris · Rapporto della copia</h1>") {
		t.Error("manca il rapporto HTML")
	}

	m := leggi(t, filepath.Join(s.Cartella, formato.NomeManifesto))
	mr := strings.Split(strings.TrimSuffix(m, "\n"), "\n")
	if len(mr) != 3 || strings.Contains(m, "\r") || strings.HasPrefix(m, "\uFEFF") {
		t.Errorf("manifesto %q", m)
	}
	var rel1 string
	for _, riga := range mr {
		h, rel, _ := strings.Cut(riga, " *")
		if rel <= rel1 {
			t.Errorf("il manifesto non è in ordine di percorso: %q dopo %q", rel, rel1)
		}
		rel1 = rel
		if len(h) != 64 || impronta(t, filepath.Join(s.Cartella, filepath.FromSlash(rel))) != h ||
			!strings.HasPrefix(rel, formato.RelNellaCopia(src)+"/") {
			t.Errorf("riga del manifesto %q", riga)
		}
	}
	if _, err := formato.LeggiIndice(s.Cartella); err != nil {
		t.Errorf("indice: %v", err)
	}
	if v, err := os.ReadFile(filepath.Join(s.Cartella, formato.NomeVentoy)); err != nil || len(v) != 0 {
		t.Errorf(".ventoyignore %q, %v", v, err)
	}
	for _, n := range []string{formato.NomeProblemi, formato.NomeBlocco} {
		if esiste(filepath.Join(s.Cartella, n)) {
			t.Errorf("%s non deve esserci", n)
		}
	}
	if c, ok := formato.Riconosci(s.Cartella); !ok || c.Origine != formato.OriginePolaris || c.Chiave.Stato != formato.StatoOK {
		t.Errorf("copia riconosciuta come %+v, %v", c, ok)
	}
	if l.Ferma() || l.Conferma(true) {
		t.Error("un lavoro finito non si ferma e non aspetta conferme")
	}
}

func TestDestinazionePersa(t *testing.T) {
	file := map[string]string{}
	for i := range 45 {
		file[fmt.Sprintf("f%02d.txt", i)] = "dati"
	}
	_, r, amb := lavoroProva(t, file)
	crea := amb.Crea
	amb.Crea = func(p string) (*os.File, error) {
		if filepath.Base(p) == fileProva { // i controlli prima dell'analisi: l'unità c'è ancora
			return crea(p)
		}
		return nil, &fs.PathError{Op: "open", Path: p, Err: syscall.Errno(29)}
	}
	s := finito(t, Avvia(r, amb))
	if s.Esito == nil || !strings.HasPrefix(s.Esito.Testo, "INTERROTTA: ") || s.Esito.Stato != formato.StatoInterrotta {
		t.Fatalf("stato %+v, esito %+v", s, s.Esito)
	}
	contiTornano(t, s, 45)
	if p := parziali(s.Cartella); len(p) > 0 {
		t.Errorf("file parziali rimasti: %q", p)
	}
	if esiste(filepath.Join(s.Cartella, formato.NomeBlocco)) {
		t.Error("il blocco deve essere liberato")
	}
	if c, _ := formato.Riconosci(s.Cartella); c.Chiave.Esito != s.Esito.Testo {
		t.Errorf("esito nel rapporto %q", c.Chiave.Esito)
	}
	r.Aggiorna = s.Cartella
	amb2 := ambienteProva()
	amb2.Attesa = func(time.Duration) {}
	s2 := finito(t, Avvia(r, amb2))
	if s2.Errore != "" || s2.Esito == nil || s2.Esito.Copiati != 45 || s2.Cartella != s.Cartella {
		t.Errorf("l'aggiornamento della copia interrotta non parte: %+v", s2)
	}
}

func TestConferma(t *testing.T) {
	t.Run("annullata", func(t *testing.T) {
		_, r, amb := lavoroProva(t, map[string]string{"a.txt": "aaaa"})
		amb.InfoUnita = unitaFinta("exFAT", 4096, 1<<20)
		l := Avvia(r, amb)
		s := inFase(t, l, "conferma")
		if len(s.Avvisi) != 1 || s.Avvisi[0].ID != "spazio" || !esiste(s.Cartella) {
			t.Fatalf("stato %+v", s)
		}
		if !l.Conferma(false) || l.Conferma(true) {
			t.Error("la conferma si dà una volta sola")
		}
		s = finito(t, l)
		if s.Errore != "Copia annullata: non è stato copiato nessun file." || s.Esito != nil {
			t.Errorf("stato %+v", s)
		}
		if esiste(s.Cartella) {
			t.Error("la cartella nuova, vuota, va cancellata")
		}
	})
	t.Run("continua", func(t *testing.T) {
		_, r, amb := lavoroProva(t, map[string]string{"a.txt": "aaaa"})
		amb.InfoUnita = unitaFinta("exFAT", 4096, 1<<21)
		l := Avvia(r, amb)
		inFase(t, l, "conferma")
		if !l.Conferma(true) {
			t.Fatal("aspettava una conferma")
		}
		if s := finito(t, l); s.Errore != "" || s.Esito == nil || s.Esito.Copiati != 1 || s.Avvisi != nil {
			t.Errorf("stato %+v", s)
		}
	})
	t.Run("fermata", func(t *testing.T) {
		_, r, amb := lavoroProva(t, map[string]string{"a.txt": "aaaa"})
		amb.InfoUnita = unitaFinta("exFAT", 4096, 1<<20)
		l := Avvia(r, amb)
		inFase(t, l, "conferma")
		if !l.Ferma() {
			t.Fatal("il lavoro aspettava una conferma")
		}
		if s := finito(t, l); s.Errore != "Copia annullata: non è stato copiato nessun file." || esiste(s.Cartella) {
			t.Errorf("stato %+v", s)
		}
	})
}

// Una fermata arrivata mentre l'analisi stava finendo non fa partire la copia.
func TestFermaAnalisi(t *testing.T) {
	_, r, amb := lavoroProva(t, map[string]string{"a.txt": "a"})
	var l *Lavoro
	pronto := make(chan struct{})
	amb.Meccanico = func(string) (bool, error) { <-pronto; l.Ferma(); return false, nil }
	l = Avvia(r, amb)
	close(pronto)
	if s := finito(t, l); s.Errore != "Copia annullata: non è stato copiato nessun file." || s.Esito != nil || esiste(s.Cartella) {
		t.Errorf("stato %+v", s)
	}
}

func TestStatoVerifica(t *testing.T) { // la pagina ricaricata a metà copia non sa più con che scelte era partita
	_, r, amb := lavoroProva(t, map[string]string{"a.txt": "a"})
	r.Verifica = "rapida"
	l := Avvia(r, amb)
	if v := l.Stato().Verifica; v != "rapida" {
		t.Errorf("appena partita: verifica %q", v)
	}
	if s := finito(t, l); s.Verifica != "rapida" || s.Esito == nil {
		t.Errorf("finita: verifica %q, esito %+v", s.Verifica, s.Esito)
	}
}

func TestFerma(t *testing.T) {
	_, r, amb := lavoroProva(t, map[string]string{"a.txt": "a", "b.txt": "b"})
	entra, sblocca := fermaApri(t, &amb)
	l := Avvia(r, amb)
	aspetta(t, entra)
	if a := l.Stato().Avanzamento; a == nil || a.Fase != "copia" || a.FileTotali != 2 || a.ByteTotali != 2 {
		t.Errorf("avanzamento durante la copia %+v", a)
	}
	if !l.Ferma() {
		t.Fatal("il lavoro stava copiando")
	}
	sblocca()
	s := finito(t, l)
	if s.Esito == nil || s.Esito.Testo != "INTERROTTA dall'utente: 0 copiati, 2 ancora da copiare" {
		t.Fatalf("stato %+v, esito %+v", s, s.Esito)
	}
	contiTornano(t, s, 2)
	if c, _ := formato.Riconosci(s.Cartella); c.Chiave.Esito != s.Esito.Testo || c.Chiave.Stato != formato.StatoInterrotta {
		t.Errorf("rapporto finale %+v", c.Chiave)
	}
	if esiste(filepath.Join(s.Cartella, formato.NomeBlocco)) || len(parziali(s.Cartella)) > 0 {
		t.Error("restano il blocco o file parziali")
	}
	if l.Ferma() {
		t.Error("un lavoro finito non si ferma")
	}
}

func TestRiprova(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"a.txt": "a", "b.txt": "bb", "c.txt": "ccc"})
	difficile := filepath.Join(src, "b.txt")
	var (
		volte  atomic.Int32
		mu     sync.Mutex
		aperti []string
	)
	apri := amb.Apri
	amb.Apri = func(p string, m sistema.Modo) (*os.File, error) {
		mu.Lock()
		aperti = append(aperti, p)
		mu.Unlock()
		if p == difficile && volte.Add(1) == 1 {
			return nil, erroreWindows(p, 5)
		}
		return apri(p, m)
	}
	l := Avvia(r, amb)
	s := finito(t, l)
	if s.Esito == nil || s.Esito.Copiati != 2 || s.Esito.NonCopiati != 1 || s.Esito.Stato != formato.StatoAvvisi {
		t.Fatalf("primo giro %+v", s.Esito)
	}
	contiTornano(t, s, 3)
	mu.Lock()
	aperti = nil
	mu.Unlock()
	l2 := l.Riprova()
	if l2 == nil {
		t.Fatal("Riprova non parte")
	}
	s2 := finito(t, l2)
	if s2.Errore != "" || s2.Cartella != s.Cartella || s2.Esito == nil || s2.Esito.Copiati != 1 ||
		s2.Esito.GiaPresenti != 2 || s2.Esito.Stato != formato.StatoOK {
		t.Fatalf("secondo giro %+v, esito %+v", s2, s2.Esito)
	}
	contiTornano(t, s2, 3)
	if !slices.Equal(aperti, []string{difficile}) {
		t.Errorf("il secondo giro ha aperto %q", aperti)
	}
	testo := formato.LeggiTesto([]byte(leggi(t, s2.Esito.Rapporto)))
	if !slices.Contains(righe(testo), "Tentativi: 2 (questo rapporto descrive lo stato dopo l'ultimo «Riprova»)") {
		t.Error("il rapporto non dice i tentativi")
	}
	if m := leggi(t, filepath.Join(s.Cartella, formato.NomeManifesto)); strings.Count(m, "\n") != 3 {
		t.Errorf("il manifesto deve avere le impronte dei 3 file: %q", m)
	}
	lv := Avvia(Richiesta{}, amb)
	if s := finito(t, lv); s.Errore != "Non hai scelto nessuna cartella da copiare." || s.Esito != nil || lv.Riprova() != nil {
		t.Errorf("senza cartelle scelte: %+v", s)
	}
}

func TestBloccoCopia(t *testing.T) {
	_, r, amb := lavoroProva(t, map[string]string{"a.txt": "a"})
	normale := amb
	entra, sblocca := fermaApri(t, &amb)
	l := Avvia(r, amb)
	aspetta(t, entra)
	r2 := r
	r2.Aggiorna = l.Stato().Cartella
	s2 := finito(t, Avvia(r2, normale))
	want := (&formato.OccupataError{Altro: formato.Blocco{Lavoro: "copia", Inizio: amb.Ora()}}).Error()
	if s2.Errore != want || s2.Esito != nil {
		t.Errorf("secondo lavoro: errore %q, esito %+v; atteso %q", s2.Errore, s2.Esito, want)
	}
	if l.Riprova() != nil {
		t.Error("Riprova di un lavoro che non è finito")
	}
	sblocca()
	if s := finito(t, l); s.Esito == nil || s.Esito.Copiati != 1 {
		t.Errorf("primo lavoro %+v", s)
	}
}

// In un aggiornamento l'indice tiene quello che della copia di prima resta com'era: serve al ritorno.
func TestAggiornaIndice(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"mario/a.txt": "a", "mario/b.txt": "b", "anna/c.txt": "c"})
	mario, anna := filepath.Join(src, "mario"), filepath.Join(src, "anna")
	amb.Utenti = func() []Utente { return []Utente{{Nome: "mario", Percorso: mario}, {Nome: "anna", Percorso: anna}} }
	amb.CartelleNote = func(Utente) map[string]string { return nil }
	r.Segni = map[string]bool{mario: true, anna: true}
	s := finito(t, Avvia(r, amb))
	if s.Esito == nil {
		t.Fatalf("stato %+v", s)
	}
	i, err := formato.LeggiIndice(s.Cartella)
	if err != nil {
		t.Fatal(err)
	}
	rel := func(p string) string { return formato.RelNellaCopia(src) + "/" + p }
	i.Zone = map[string]int{rel("mario/a.txt"): 3, rel("mario/tolto.txt"): 3, rel("anna/c.txt"): 4}
	if err := formato.ScriviIndice(s.Cartella, i); err != nil {
		t.Fatal(err)
	}
	r.Aggiorna, r.Segni = s.Cartella, map[string]bool{mario: true}
	if s := finito(t, Avvia(r, amb)); s.Errore != "" || s.Esito == nil {
		t.Fatalf("aggiornamento %+v", s)
	}
	i, err = formato.LeggiIndice(s.Cartella)
	if err != nil {
		t.Fatal(err)
	}
	var radici, profili []string
	for _, x := range i.Radici {
		radici = append(radici, x.Percorso)
	}
	for _, x := range i.Profili {
		profili = append(profili, x.Percorso)
	}
	if want := []string{mario, anna}; !slices.Equal(radici, want) || !slices.Equal(profili, want) {
		t.Errorf("radici %q, profili %q", radici, profili)
	}
	if want := map[string]int{rel("mario/tolto.txt"): 3, rel("anna/c.txt"): 4}; !maps.Equal(i.Zone, want) {
		t.Errorf("zone %v, attese %v", i.Zone, want)
	}
	if m := controllaManifesto(t, s.Cartella); len(m) != 3 || !m["c.txt"].Riletto { // anna questa volta non è scelta
		t.Errorf("manifesto %+v", m)
	}
}

// Un file già presente che al controllo finale non c'è più conta fra i non copiati, e la sua impronta vecchia non
// resta nel manifesto.
func TestPresentePerso(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"a.txt": "a", "b.txt": "b"})
	s := finito(t, Avvia(r, amb))
	if s.Esito == nil || s.Esito.Copiati != 2 {
		t.Fatalf("stato %+v", s)
	}
	perso := filepath.Join(s.Cartella, filepath.FromSlash(formato.RelNellaCopia(src)), "b.txt")
	scrivi(t, filepath.Join(src, "c.txt"), "c")
	apri := amb.Apri
	amb.Apri = func(p string, m sistema.Modo) (*os.File, error) {
		os.Remove(perso)
		return apri(p, m)
	}
	r.Aggiorna = s.Cartella
	s = finito(t, Avvia(r, amb))
	if e := s.Esito; e == nil || e.Copiati != 1 || e.GiaPresenti != 1 || e.NonCopiati != 1 || e.Byte != 2 ||
		e.Testo != "COMPLETATA CON ERRORI: 1 file non copiato" ||
		!strings.HasPrefix(e.Sotto, "2 file sono nella copia, riletti dalla destinazione e identici all'originale.") {
		t.Fatalf("esito %+v", s.Esito)
	}
	contiTornano(t, s, 3)
	if m := leggi(t, filepath.Join(s.Cartella, formato.NomeManifesto)); strings.Count(m, "\n") != 2 || strings.Contains(m, "b.txt") {
		t.Errorf("manifesto %q", m)
	}
}
