package copia

import (
	"fmt"
	"hash"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// Copie interrotte, riprese e aggiornate: quello che dice il rapporto deve essere vero anche dopo.

// avviaCon avvia una copia dando all'ambiente il modo di vedere il lavoro, che c'è solo dopo Avvia.
func avviaCon(r Richiesta, amb Ambiente, prepara func(amb *Ambiente, l func() *Lavoro)) *Lavoro {
	var lavoro *Lavoro
	pronto := make(chan struct{})
	prepara(&amb, func() *Lavoro { <-pronto; return lavoro })
	info := amb.InfoUnita
	amb.InfoUnita = func(p string) (sistema.Unita, error) { <-pronto; return info(p) }
	lavoro = Avvia(r, amb)
	close(pronto)
	return lavoro
}

// staccaAl fa sparire la penna alla creazione n del parziale di un file; riattacca la rimette.
func staccaAl(t *testing.T, amb *Ambiente, l func() *Lavoro, n int32) {
	var creati atomic.Int32
	crea := amb.Crea
	amb.Crea = func(p string) (*os.File, error) {
		if strings.HasSuffix(p, formato.SuffissoParziale) && creati.Add(1) == n {
			c := l().Stato().Cartella
			if err := os.Rename(c, c+".staccata"); err != nil {
				t.Error(err)
			}
			return nil, erroreWindows(p, 3)
		}
		return crea(p)
	}
}

func riattacca(t *testing.T, cartella string) {
	t.Helper()
	if err := os.Rename(cartella+".staccata", cartella); err != nil {
		t.Fatal(err)
	}
}

// azzera rovina un file della copia come fa una penna staccata: stessa dimensione, stessa data, dentro tutti zeri.
func azzera(t *testing.T, p string) {
	t.Helper()
	fi, err := os.Stat(p)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, make([]byte, fi.Size()), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(p, fi.ModTime(), fi.ModTime()); err != nil {
		t.Fatal(err)
	}
}

// aperture conta quante volte si apre ogni file del PC, per nome.
func aperture(amb *Ambiente) func() map[string]int {
	var mu sync.Mutex
	m := map[string]int{}
	apri := amb.Apri
	amb.Apri = func(p string, modo sistema.Modo) (*os.File, error) {
		mu.Lock()
		m[filepath.Base(p)]++
		mu.Unlock()
		return apri(p, modo)
	}
	return func() map[string]int { mu.Lock(); defer mu.Unlock(); return m }
}

// riletture segna i file riletti dalla destinazione, per nome.
func riletture(amb *Ambiente) func() []string {
	var mu sync.Mutex
	var nomi []string
	rileggi := amb.Rileggi
	amb.Rileggi = func(p string, h hash.Hash) (bool, error) {
		mu.Lock()
		nomi = append(nomi, filepath.Base(p))
		mu.Unlock()
		return rileggi(p, h)
	}
	return func() []string { mu.Lock(); defer mu.Unlock(); slices.Sort(nomi); return nomi }
}

// controllaManifesto controlla che le impronte del manifesto siano quelle dei file che ci sono, e dà le righe.
func controllaManifesto(t *testing.T, cartella string) map[string]formato.Riga {
	t.Helper()
	f, err := os.Open(filepath.Join(cartella, formato.NomeManifesto))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	m, err := formato.LeggiManifesto(f)
	if err != nil || m.Scartate > 0 {
		t.Fatalf("manifesto: %v, righe scartate %d", err, m.Scartate)
	}
	righe := map[string]formato.Riga{}
	for _, r := range m.Righe {
		p := filepath.Join(cartella, filepath.FromSlash(r.Rel))
		if h := impronta(t, p); h != r.Impronta {
			t.Errorf("%s: nel manifesto un'altra impronta", filepath.Base(p))
		}
		righe[filepath.Base(p)] = r
	}
	return righe
}

func nellaPenna(cartella, sorgente string) string {
	return filepath.Join(cartella, filepath.FromSlash(formato.RelNellaCopia(sorgente)))
}

// La verifica interrotta si completa davvero: si rileggono i file che mancavano, e quello rovinato si ricopia.
func TestRiprendiVerifica(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"a.txt": "aaaa", "b.txt": "bbbb", "z.txt": "dati del cliente"})
	r.Parallelo = 1
	l := avviaCon(r, amb, func(amb *Ambiente, l func() *Lavoro) {
		rileggi := amb.Rileggi
		amb.Rileggi = func(p string, h hash.Hash) (bool, error) {
			diretta, err := rileggi(p, h)
			if filepath.Base(p) == "a.txt" { // riletto il primo, il tecnico interrompe
				l().Ferma()
			}
			return diretta, err
		}
	})
	s := finito(t, l)
	if e := s.Esito; e == nil || e.Testo != "INTERROTTA dall'utente durante la verifica: 3 copiati, 1 riletti e confrontati" ||
		e.Sotto != "I 3 file sono tutti nella copia, ma solo 1 sono stati riletti e confrontati con l'originale. "+
			"«Riprendi la copia» completa la verifica." {
		t.Fatalf("verifica interrotta: %+v", s.Esito)
	}
	if m := controllaManifesto(t, s.Cartella); len(m) != 3 || !m["a.txt"].Riletto || m["b.txt"].Riletto || m["z.txt"].Riletto {
		t.Errorf("manifesto dopo l'interruzione %+v", m)
	}
	z := nellaPenna(s.Cartella, filepath.Join(src, "z.txt"))
	azzera(t, z)

	riletti, aperti := riletture(&amb), aperture(&amb)
	l.amb = amb
	s = finito(t, l.Riprova())
	if e := s.Esito; e == nil || e.Testo != "COMPLETATA: la copia era già aggiornata" || e.GiaPresenti != 3 ||
		e.Sotto != "Tutti i 3 file erano già nella copia, riletti dalla destinazione e identici all'originale." {
		t.Fatalf("ripresa: %+v", s.Esito)
	}
	if want := []string{"b.txt", "z.txt", "z.txt"}; !slices.Equal(riletti(), want) {
		t.Errorf("riletti %q, voluti %q", riletti(), want)
	}
	if a := aperti(); len(a) != 1 || a["z.txt"] != 1 {
		t.Errorf("dal PC si ricopia solo il file rovinato, non %v", a)
	}
	if b := leggi(t, z); b != "dati del cliente" {
		t.Errorf("il file rovinato è ancora %q", b)
	}
	if m := controllaManifesto(t, s.Cartella); len(m) != 3 || !m["b.txt"].Riletto || !m["z.txt"].Riletto {
		t.Errorf("manifesto dopo la ripresa %+v", m)
	}

	// Adesso è tutto verificato: un'altra ripresa non rilegge niente e lo può dire.
	r.Aggiorna = s.Cartella
	prima := len(riletti())
	s = finito(t, Avvia(r, amb))
	if len(riletti()) != prima || s.Esito.Sotto != "Tutti i 3 file erano già nella copia, riletti dalla destinazione e identici all'originale." {
		t.Errorf("terza volta: riletti %q, %+v", riletti(), s.Esito)
	}
	if testo := formato.LeggiTesto([]byte(leggi(t, s.Esito.Rapporto))); !strings.Contains(testo,
		"\r\nVerifica: completa: 0 file riletti dalla destinazione e confrontati con l'originale tramite impronta SHA-256; "+
			"3 già riletti prima\r\n") {
		t.Errorf("rapporto:\n%s", testo)
	}
}

// Una copia rapida non dice mai «identici»; rifatta con la verifica completa si rilegge tutta.
func TestVerificaDopoRapida(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"a.txt": "dati del cliente", "b.txt": "b"})
	r.Verifica = "rapida"
	s := finito(t, Avvia(r, amb))
	r.Aggiorna = s.Cartella
	s = finito(t, Avvia(r, amb))
	if e := s.Esito; e == nil || e.Sotto != "Tutti i 2 file erano già nella copia (presenza e dimensione controllate)." ||
		len(e.Note) != 1 || strings.Contains(e.Note[0].Testo, "completa") {
		t.Errorf("rapida due volte: %+v", s.Esito)
	}
	a := nellaPenna(s.Cartella, filepath.Join(src, "a.txt"))
	azzera(t, a)
	r.Verifica = "completa"
	s = finito(t, Avvia(r, amb))
	if e := s.Esito; e == nil || e.Stato != formato.StatoOK || e.GiaPresenti != 2 || leggi(t, a) != "dati del cliente" ||
		e.Sotto != "Tutti i 2 file erano già nella copia, riletti dalla destinazione e identici all'originale." {
		t.Errorf("completa dopo rapida: %+v, a.txt %q", s.Esito, leggi(t, a))
	}
	if m := controllaManifesto(t, s.Cartella); len(m) != 2 || !m["a.txt"].Riletto || !m["b.txt"].Riletto {
		t.Errorf("manifesto %+v", m)
	}
}

// Un file già presente che si rilegge sempre diverso esce dalla copia, dai conti e dal manifesto.
func TestPresenteRovinato(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"a.txt": "a", "b.txt": "b"})
	r.Verifica = "rapida"
	s := finito(t, Avvia(r, amb))
	r.Verifica, r.Aggiorna = "completa", s.Cartella
	rileggi := amb.Rileggi
	amb.Rileggi = func(p string, h hash.Hash) (bool, error) {
		diretta, err := rileggi(p, h)
		if filepath.Base(p) == "b.txt" {
			h.Write([]byte("rovinato"))
		}
		return diretta, err
	}
	s = finito(t, Avvia(r, amb))
	if e := s.Esito; e == nil || e.Testo != "COMPLETATA CON ERRORI: 1 file non copiato" || e.GiaPresenti != 1 || e.Copiati != 0 ||
		e.NonCopiati != 1 || e.Byte != 1 {
		t.Fatalf("esito %+v", s.Esito)
	}
	contiTornano(t, s, 2)
	if esiste(nellaPenna(s.Cartella, filepath.Join(src, "b.txt"))) {
		t.Error("il file rovinato è ancora nella copia")
	}
	if m := controllaManifesto(t, s.Cartella); len(m) != 1 || !m["a.txt"].Riletto {
		t.Errorf("manifesto %+v", m)
	}
}

// Penna staccata a metà e ricollegata: si riprende senza chiudere Polaris, senza ricopiare tutto e rileggendo quello
// che era già arrivato, che può essere andato perso con la memoria della penna.
func TestRiprendiDopoStacco(t *testing.T) {
	file := map[string]string{}
	for i := range 10 {
		file[fmt.Sprintf("f%02d.txt", i)] = "dati del cliente"
	}
	src, r, amb := lavoroProva(t, file)
	r.Parallelo = 1
	l := avviaCon(r, amb, func(amb *Ambiente, l func() *Lavoro) { staccaAl(t, amb, l, 6) })
	s := finito(t, l)
	if s.Esito == nil || s.Esito.Stato != formato.StatoInterrotta || s.Esito.Copiati != 5 {
		t.Fatalf("stacco: %+v", s.Esito)
	}

	// «Riprendi» con la penna ancora staccata: resta com'era, e si può riprovare.
	l.amb = amb
	l2 := l.Riprova()
	s2 := finito(t, l2)
	if s2.Esito != s.Esito || s2.Cartella != s.Cartella || !strings.HasPrefix(s2.Errore, "Non posso riprovare adesso. La copia ") {
		t.Errorf("ripresa a penna staccata: %+v", s2)
	}

	riattacca(t, s.Cartella)
	azzera(t, nellaPenna(s.Cartella, filepath.Join(src, "f03.txt")))
	aperti := aperture(&amb)
	l2.amb = amb
	l3 := l2.Riprova()
	if l3 == nil {
		t.Fatal("penna ricollegata: non si può più riprendere")
	}
	s = finito(t, l3)
	if s.Errore != "" || s.Esito.Testo != "COMPLETATA: tutti i 5 file copiati e verificati" || s.Esito.GiaPresenti != 5 ||
		s.Esito.Sotto != "Tutti i 10 file sono nella copia, riletti dalla destinazione e identici all'originale." {
		t.Fatalf("ripresa: %q, %+v", s.Errore, s.Esito)
	}
	if a := aperti(); len(a) != 6 || a["f03.txt"] != 1 {
		t.Errorf("dal PC si leggono i 5 che mancavano e quello rovinato, non %v", a)
	}
	if m := controllaManifesto(t, s.Cartella); len(m) != 10 {
		t.Errorf("manifesto di %d righe", len(m))
	}
	for n, dati := range file {
		if b := leggi(t, nellaPenna(s.Cartella, filepath.Join(src, n))); b != dati {
			t.Errorf("%s nella copia: %q", n, b)
		}
	}
}

// Annullando la ripresa si torna a com'era finita la copia.
func TestRiprovaAnnullata(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"a.txt": "a", "b.txt": "b"})
	apri := amb.Apri
	amb.Apri = func(p string, m sistema.Modo) (*os.File, error) {
		if p == filepath.Join(src, "b.txt") {
			return nil, erroreWindows(p, 32)
		}
		return apri(p, m)
	}
	l := Avvia(r, amb)
	s := finito(t, l)
	l.amb.InfoUnita = unitaFinta("exFAT", 4096, 1<<20)
	l2 := l.Riprova()
	inFase(t, l2, "conferma")
	l2.Conferma(false)
	if s2 := finito(t, l2); s2.Esito != s.Esito || s2.Errore != "" || s2.Cartella != s.Cartella {
		t.Errorf("ripresa annullata: %+v", s2)
	}
}

// Un aggiornamento interrotto dopo aver sostituito un file non lascia l'impronta vecchia, che al ritorno direbbe
// rovinato un file buono; e non lascia il rapporto di prima, che dice «completata».
func TestAggiornamentoInterrotto(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"a.txt": "versione uno", "b.txt": "b", "c.txt": "c"})
	r.Parallelo = 1
	s := finito(t, Avvia(r, amb))
	if m := controllaManifesto(t, s.Cartella); len(m) != 3 {
		t.Fatalf("prima copia: %+v", m)
	}
	scrivi(t, filepath.Join(s.Cartella, formato.NomeProblemi), "elenco di prima")
	scrivi(t, filepath.Join(src, "a.txt"), "versione due, più lunga")
	scrivi(t, filepath.Join(src, "d.txt"), "file nuovo")
	r.Aggiorna = s.Cartella
	finito(t, avviaCon(r, amb, func(amb *Ambiente, l func() *Lavoro) { staccaAl(t, amb, l, 2) }))
	riattacca(t, s.Cartella)

	if m := controllaManifesto(t, s.Cartella); len(m) != 3 || m["a.txt"].Riletto || !m["b.txt"].Riletto {
		t.Errorf("manifesto dopo lo stacco %+v", m)
	}
	for _, n := range []string{formato.NomeRapportoHTML, formato.NomeProblemi} {
		if esiste(filepath.Join(s.Cartella, n)) {
			t.Errorf("c'è ancora %s della copia di prima", n)
		}
	}
	if c, _ := formato.Riconosci(s.Cartella); c.Chiave.Stato != formato.StatoIncompleta {
		t.Errorf("stato della copia %q", c.Chiave.Stato)
	}

	s = finito(t, Avvia(r, amb))
	if m := controllaManifesto(t, s.Cartella); s.Errore != "" || len(m) != 4 || !m["a.txt"].Riletto || !m["d.txt"].Riletto {
		t.Errorf("aggiornamento ripreso: %q, %+v, manifesto %+v", s.Errore, s.Esito, m)
	}
}

// La riga di un file esce dal manifesto prima che lo si tocchi: se la corrente manca a metà non resta l'impronta vecchia.
func TestRigaToltaPrima(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"a.txt": "versione uno", "b.txt": "b"})
	s := finito(t, Avvia(r, amb))
	scrivi(t, filepath.Join(src, "a.txt"), "versione due, più lunga")
	r.Aggiorna = s.Cartella
	viste, crea := 0, amb.Crea
	amb.Crea = func(p string) (*os.File, error) {
		if strings.Contains(p, "a.txt") { // non il file che prova se si può scrivere
			viste++
			if m := controllaManifesto(t, s.Cartella); len(m) != 1 || m["b.txt"].Impronta == "" {
				t.Errorf("manifesto mentre si scrive a.txt: %+v", m)
			}
		}
		return crea(p)
	}
	finito(t, Avvia(r, amb))
	if m := controllaManifesto(t, s.Cartella); viste != 1 || len(m) != 2 {
		t.Errorf("a.txt aperto %d volte, manifesto %+v", viste, m)
	}
}

// Il manifesto si scrive man mano: se Polaris si chiude di colpo dice lo stesso che cosa c'è.
func TestManifestoManMano(t *testing.T) {
	_, r, amb := lavoroProva(t, map[string]string{"a.txt": "a", "b.txt": "b"})
	r.Parallelo = 1
	var visto []map[string]formato.Riga
	rileggi := amb.Rileggi
	amb.Rileggi = func(p string, h hash.Hash) (bool, error) {
		cartella, _, _ := strings.Cut(p, string(filepath.Separator)+"R"+string(filepath.Separator))
		visto = append(visto, controllaManifesto(t, cartella))
		return rileggi(p, h)
	}
	s := finito(t, Avvia(r, amb))
	if len(visto) != 2 || len(visto[0]) != 2 || visto[0]["a.txt"].Riletto || !visto[1]["a.txt"].Riletto || visto[1]["b.txt"].Riletto {
		t.Errorf("manifesto durante la verifica: %+v", visto)
	}
	if s.Errore != "" || s.Esito.Stato != formato.StatoOK {
		t.Errorf("stato %+v", s)
	}
}

// Un file che non si riesce ad aggiornare resta nella versione di prima, con la sua impronta.
func TestVersioneDiPrima(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"posta.pst": "vecchia", "b.txt": "b"})
	s := finito(t, Avvia(r, amb))
	posta := filepath.Join(src, "posta.pst")
	scrivi(t, posta, "nuova, più lunga")
	apri := amb.Apri
	amb.Apri = func(p string, m sistema.Modo) (*os.File, error) {
		if p == posta {
			return nil, erroreWindows(p, 32)
		}
		return apri(p, m)
	}
	r.Aggiorna = s.Cartella
	s = finito(t, Avvia(r, amb))
	if s.Esito.NonCopiati != 1 || leggi(t, nellaPenna(s.Cartella, posta)) != "vecchia" {
		t.Fatalf("esito %+v", s.Esito)
	}
	if m := controllaManifesto(t, s.Cartella); len(m) != 2 || !m["posta.pst"].Riletto {
		t.Errorf("manifesto %+v", m)
	}
}

// Il vecchio Vega non diceva che cosa aveva riletto: con la verifica completa le sue copie si rileggono.
func TestAggiornaVega(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"a.txt": "a", "b.txt": "b"})
	s := finito(t, Avvia(r, amb))
	if err := os.Remove(filepath.Join(s.Cartella, formato.NomeIndice)); err != nil { // Vega non lo scrive
		t.Fatal(err)
	}
	riletti := riletture(&amb)
	azzera(t, nellaPenna(s.Cartella, filepath.Join(src, "a.txt")))
	r.Aggiorna = s.Cartella
	s = finito(t, Avvia(r, amb))
	if got := riletti(); !slices.Equal(got, []string{"a.txt", "a.txt", "b.txt"}) || s.Esito.Stato != formato.StatoOK {
		t.Errorf("riletti %q, esito %+v", got, s.Esito)
	}
	controllaManifesto(t, s.Cartella)
}

// Un file che cambiava mentre si copiava non ha un'impronta sicura: «Riprova» lo ricopia sempre, anche se poi l'ultimo
// salvataggio ha quasi la stessa data.
func TestModificatoRiprova(t *testing.T) {
	for _, verifica := range []string{"completa", "rapida"} {
		t.Run(verifica, func(t *testing.T) {
			src, r, amb := lavoroProva(t, map[string]string{"gestionale.db": "AAAAAAAA", "b.txt": "b"})
			r.Parallelo, r.Verifica = 1, verifica
			db := filepath.Join(src, "gestionale.db")
			ora := time.Date(2026, 12, 21, 10, 0, 0, 0, time.Local)
			salva := func(dati string, dopo time.Duration) {
				if err := os.WriteFile(db, []byte(dati), 0o644); err != nil {
					t.Error(err)
				}
				if err := os.Chtimes(db, ora.Add(dopo), ora.Add(dopo)); err != nil {
					t.Error(err)
				}
			}
			salva("AAAAAAAA", 0)
			normale, n := amb, 0
			crea := amb.Crea
			amb.Crea = func(p string) (*os.File, error) {
				f, err := crea(p)
				if strings.Contains(p, "gestionale.db") { // il programma lo riscrive mentre si legge
					n++
					salva(strings.Repeat(string(rune('A'+n)), 8), time.Duration(n)*900*time.Millisecond)
				}
				return f, err
			}
			l := Avvia(r, amb)
			s := finito(t, l)
			if s.Esito == nil || s.Esito.Stato != formato.StatoNote || len(s.Esito.Gruppi) != 1 || s.Esito.Gruppi[0].Causa.ID != "modificato" {
				t.Fatalf("prima copia %+v", s.Esito)
			}
			if m := controllaManifesto(t, s.Cartella); len(m) != 1 {
				t.Errorf("manifesto %+v", m)
			}
			salva("ZZZZZZZZ", 2300*time.Millisecond) // l'ultimo salvataggio, poi il programma si chiude
			l.amb = normale
			s = finito(t, l.Riprova())
			if b := leggi(t, nellaPenna(s.Cartella, db)); b != "ZZZZZZZZ" || s.Esito.Stato != formato.StatoOK || s.Esito.Copiati != 1 {
				t.Errorf("dopo «Riprova» nella copia c'è %q, esito %+v", b, s.Esito)
			}
			if m := controllaManifesto(t, s.Cartella); len(m) != 2 {
				t.Errorf("manifesto %+v", m)
			}
		})
	}
}

// Finché un programma tiene aperto un file per scriverci Windows non ne aggiorna la data: si ricopia sempre e si dice.
func TestInScrittura(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"archivio.mdb": "mattina", "b.txt": "b"})
	archivio := filepath.Join(src, "archivio.mdb")
	aperto := true
	amb.InScrittura = func(p string) bool { return aperto && p == archivio }
	normale, prime := amb, aperture(&amb)
	s := finito(t, Avvia(r, amb))
	if a := prime(); a["archivio.mdb"] != 1 { // il programma lo tiene aperto anche dopo: rileggerlo subito non serve
		t.Errorf("letto %d volte", a["archivio.mdb"])
	}
	amb = normale
	if e := s.Esito; e == nil || e.Copiati != 2 || len(e.Gruppi) != 1 || e.Gruppi[0].Causa.ID != "modificato" ||
		e.Testo != "COMPLETATA (con note: 1 file aperto o modificato durante la copia)" {
		t.Fatalf("prima copia %+v", s.Esito)
	}
	if csv := leggi(t, filepath.Join(s.Cartella, formato.NomeProblemi)); !strings.Contains(csv, "un programma lo tiene aperto per scriverci") {
		t.Errorf("elenco dei problemi %q", csv)
	}

	fi, err := os.Stat(archivio)
	if err != nil {
		t.Fatal(err)
	}
	scrivi(t, archivio, "la sera") // stessa dimensione, e la data è ancora quella di prima
	if err := os.Chtimes(archivio, fi.ModTime(), fi.ModTime()); err != nil {
		t.Fatal(err)
	}
	r.Aggiorna = s.Cartella
	for _, aperto = range []bool{true, false, false} {
		aperti := aperture(&amb)
		s = finito(t, Avvia(r, amb))
		if b := leggi(t, nellaPenna(s.Cartella, archivio)); b != "la sera" {
			t.Errorf("aperto %v: nella copia c'è %q", aperto, b)
		}
		if a := aperti(); a["b.txt"] != 0 {
			t.Errorf("aperto %v: ricopiato anche b.txt", aperto)
		}
	}
	if s.Esito.GiaPresenti != 2 || s.Esito.Stato != formato.StatoOK {
		t.Errorf("a programma chiuso %+v", s.Esito)
	}
	aperto = true // riaperto: la data è ancora la stessa, ma il programma può averci già scritto
	if s = finito(t, Avvia(r, amb)); s.Esito.Copiati != 1 || s.Esito.GiaPresenti != 1 {
		t.Errorf("a programma riaperto %+v", s.Esito)
	}
}

// Un file che cambia mentre si copia e poi non si rilegge uguale è rimasto fuori: un problema solo, non anche l'avviso.
func TestModificatoERovinato(t *testing.T) {
	amb := ambienteProva()
	_, r, p := prova(t, map[string]string{"a.txt": "a"}, Richiesta{Verifica: "completa"}, amb)
	amb.InScrittura = func(string) bool { return true }
	amb.Rileggi = func(string, hash.Hash) (bool, error) { return true, nil }
	if res := esegui(p, r, amb); len(res.Problemi) != 1 || res.Problemi[0].Causa != "verifica" || res.Copiati != 0 {
		t.Errorf("copiati %d, problemi %+v", res.Copiati, res.Problemi)
	}
}

// Due cartelle diverse solo per maiuscole (un NAS, WSL) sulla penna sarebbero una sola: la seconda resta fuori, e si dice.
func TestCartelleMaiuscole(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"ROSSI/nota.txt": "uno", "Rossi/nota.txt": "due", "rossi/sotto/x.txt": "tre",
		"Bianchi/a.txt": "a", "bianchi": "un file con il nome di una cartella"})
	s := finito(t, Avvia(r, amb))
	if e := s.Esito; e == nil || e.Copiati != 2 || e.NonCopiati != 1 ||
		e.Testo != "COMPLETATA CON ERRORI: 1 file non copiato e 2 cartelle non lette" {
		t.Fatalf("esito %+v", s.Esito)
	}
	contiTornano(t, s, 3)
	if b := leggi(t, nellaPenna(s.Cartella, filepath.Join(src, "ROSSI", "nota.txt"))); b != "uno" {
		t.Errorf("nella copia %q", b)
	}
	if g := s.Esito.Gruppi; len(g) != 1 || g[0].Causa.ID != "nome" || g[0].Cartelle != 2 || g[0].File != 1 {
		t.Errorf("problemi %+v", g)
	}
	if csv := leggi(t, filepath.Join(s.Cartella, formato.NomeProblemi)); strings.Count(csv,
		"nella stessa cartella c'è già lo stesso nome, diverso solo per maiuscole e minuscole") != 3 {
		t.Errorf("elenco dei problemi %q", csv)
	}
}

// «Interrompi» ferma anche la creazione delle cartelle, la rilettura di un file grande, il controllo finale e le date.
func TestFermaSubito(t *testing.T) {
	file := map[string]string{}
	for i := range 300 {
		file[fmt.Sprintf("d%03d/f.txt", i)] = "x"
	}
	t.Run("cartelle", func(t *testing.T) {
		_, r, amb := lavoroProva(t, file)
		l := avviaCon(r, amb, func(amb *Ambiente, l func() *Lavoro) {
			amb.Sveglia = func() func() { l().Ferma(); return func() {} } // appena prima di cominciare
		})
		s := finito(t, l)
		n := 0
		filepath.WalkDir(s.Cartella, func(_ string, d fs.DirEntry, err error) error {
			if err == nil && d.IsDir() {
				n++
			}
			return nil
		})
		if n > 1 || s.Esito == nil || s.Esito.Testo != "INTERROTTA dall'utente: 0 copiati, 300 ancora da copiare" {
			t.Errorf("%d cartelle nella copia, esito %+v", n, s.Esito)
		}
	})
	for _, verifica := range []string{"completa", "rapida"} {
		t.Run("controllo finale, "+verifica, func(t *testing.T) {
			amb := ambienteProva()
			_, r, p := prova(t, file, Richiesta{Verifica: verifica}, amb)
			ferma := make(chan struct{})
			var una sync.Once
			ctx := ctxChiudibile{ferma}
			res := Copia(ctx, p, r, amb, func(a Avanzamento) {
				if a.Fase == "copia" && a.File == a.FileTotali {
					una.Do(func() { close(ferma) })
				}
			})
			if !res.Interrotta || !res.DuranteVerifica || res.Copiati != 300 || res.Riletti != 0 || len(res.Problemi) > 0 {
				t.Errorf("interrotta %v, durante la verifica %v, copiati %d, riletti %d, problemi %d", res.Interrotta,
					res.DuranteVerifica, res.Copiati, res.Riletti, len(res.Problemi))
			}
			sotto := "I 300 file sono tutti nella copia, ma il controllo finale non è finito. «Riprendi la copia» lo rifà."
			if verifica == "completa" {
				sotto = "I 300 file sono tutti nella copia, ma solo 0 sono stati riletti e confrontati con l'originale. " +
					"«Riprendi la copia» completa la verifica."
			}
			if e := riassumi(r, amb, p, res).esito; e.Sotto != sotto || e.Stato != formato.StatoInterrotta {
				t.Errorf("esito %+v", e)
			}
			if fi, err := os.Stat(inCopia(p, p.Cartelle[0].Sorgente)); err != nil || fi.ModTime().Equal(dataProva) {
				t.Errorf("le date delle cartelle si mettono anche dopo l'interruzione (%v)", err)
			}
		})
	}
	t.Run("rilettura", func(t *testing.T) {
		src, r, amb := lavoroProva(t, map[string]string{"piccolo.txt": "x"})
		grande := filepath.Join(src, "archivio.pst")
		if err := os.WriteFile(grande, nil, 0o644); err != nil {
			t.Fatal(err)
		}
		if err := os.Truncate(grande, 64<<20); err != nil {
			t.Fatal(err)
		}
		r.Parallelo = 1
		var letti atomic.Int64
		barra := false
		l := avviaCon(r, amb, func(amb *Ambiente, l func() *Lavoro) {
			amb.Rileggi = func(p string, h hash.Hash) (bool, error) {
				b := make([]byte, 1<<20)
				for range 64 {
					if _, err := h.Write(b); err != nil {
						return false, err
					}
					if filepath.Base(p) == "archivio.pst" && letti.Add(1) == 3 {
						a := l().Stato().Avanzamento
						barra = a.Fase == "verifica" && a.Byte >= 3<<20
						l().Ferma()
					}
				}
				return true, nil
			}
		})
		s := finito(t, l)
		if letti.Load() != 3 || !barra {
			t.Errorf("dopo l'interruzione letti %d MiB, voluti 3; la barra va avanti %v", letti.Load(), barra)
		}
		if s.Esito == nil || !strings.HasPrefix(s.Esito.Testo, "INTERROTTA dall'utente durante la verifica: 2 copiati") ||
			!esiste(nellaPenna(s.Cartella, grande)) {
			t.Errorf("esito %+v", s.Esito)
		}
		if m := controllaManifesto(t, s.Cartella); len(m) != 2 || m["archivio.pst"].Riletto {
			t.Errorf("manifesto %+v", m)
		}
	})
}

// ctxChiudibile è un contesto che finisce quando si chiude il canale.
type ctxChiudibile struct{ fine chan struct{} }

func (c ctxChiudibile) Deadline() (time.Time, bool) { return time.Time{}, false }
func (c ctxChiudibile) Done() <-chan struct{}       { return c.fine }
func (c ctxChiudibile) Value(any) any               { return nil }
func (c ctxChiudibile) Err() error {
	select {
	case <-c.fine:
		return fs.ErrClosed
	default:
		return nil
	}
}

// Se la penna è troppo piccola si lascia posto ai rapporti, che dicono che cosa è rimasto fuori.
func TestPostoPerIRapporti(t *testing.T) {
	file := map[string]string{}
	for i := range 200 {
		file[fmt.Sprintf("f%03d.bin", i)] = strings.Repeat("x", 60_000)
	}
	_, r, amb := lavoroProva(t, file)
	r.Verifica, r.Parallelo = "rapida", 4
	const grande = 8 << 20
	var cartella atomic.Value
	cartella.Store("")
	info := amb.InfoUnita
	libero := func() int64 {
		n := int64(grande)
		filepath.WalkDir(cartella.Load().(string), func(_ string, d fs.DirEntry, err error) error {
			if err == nil && !d.IsDir() {
				if fi, err := d.Info(); err == nil {
					n -= (fi.Size() + 4095) / 4096 * 4096
				}
			}
			return nil
		})
		return n
	}
	amb.InfoUnita = func(p string) (sistema.Unita, error) {
		u, err := info(p)
		u.Libero = libero()
		return u, err
	}
	l := Avvia(r, amb)
	s := inFase(t, l, "conferma")
	cartella.Store(s.Cartella)
	l.Conferma(true)
	s = finito(t, l)
	e := s.Esito
	if e == nil || s.Errore != "" || e.Copiati < 90 || e.NonCopiati < 1 || len(e.Gruppi) != 1 || e.Gruppi[0].Causa.ID != "spazio" {
		t.Fatalf("errore %q, esito %+v", s.Errore, e)
	}
	contiTornano(t, s, 200)
	if l := libero(); l < 1<<20 {
		t.Errorf("restano liberi %d byte, prima dei rapporti ne servivano almeno 1 MiB", l)
	}
}

// Un nome da 239 a 255 caratteri va bene per Windows: non deve restare fuori per colpa del nome del parziale.
func TestNomeLungo(t *testing.T) {
	uno, due := strings.Repeat("n", 250)+"1.txt", strings.Repeat("n", 250)+"2.txt"
	src, r, amb := lavoroProva(t, map[string]string{uno: "uno", due: "due", "corto.txt": "y"})
	s := finito(t, Avvia(r, amb))
	if s.Esito == nil || s.Esito.Copiati != 3 || s.Esito.Stato != formato.StatoOK {
		t.Fatalf("esito %+v", s.Esito)
	}
	if a, b := leggi(t, nellaPenna(s.Cartella, filepath.Join(src, uno))), leggi(t, nellaPenna(s.Cartella, filepath.Join(src, due))); a != "uno" || b != "due" {
		t.Errorf("nella copia %q e %q", a, b)
	}
}

// Un documento che Windows non apre con il codice dei file speciali è un file rimasto fuori, non una nota.
func TestNonSpeciale(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"bilancio.xlsx": "dati veri", "collegamento.exe": "", "a.txt": "a"})
	apri := amb.Apri
	amb.Apri = func(p string, m sistema.Modo) (*os.File, error) {
		if filepath.Base(p) != "a.txt" {
			return nil, erroreWindows(p, 1920)
		}
		return apri(p, m)
	}
	s := finito(t, Avvia(r, amb))
	if e := s.Esito; e == nil || e.Testo != "COMPLETATA CON ERRORI: 1 file non copiato" || len(e.Gruppi) != 2 ||
		e.Gruppi[0].Causa.ID != "speciale" || e.Gruppi[1].Causa.ID != "altro" || e.Gruppi[1].Esempi[0] != filepath.Join(src, "bilancio.xlsx") {
		t.Errorf("esito %+v", s.Esito)
	}
	a := &analisi{p: &Piano{}}
	a.nonLetta(src, erroreWindows(src, 1920))
	if a.p.NonLette[0].Causa != "altro" {
		t.Errorf("una cartella che non si apre: %+v", a.p.NonLette)
	}
}
