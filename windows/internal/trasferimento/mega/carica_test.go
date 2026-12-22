package mega

import (
	"context"
	"crypto/md5"
	"crypto/sha256"
	"fmt"
	"maps"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"syscall"
	"testing"
	"testing/synctest"
	"time"

	gomega "github.com/t3rm1n4l/go-mega"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/formato"
)

const (
	nomeCopia = "SalvaDati_PC-PROVA_2026-11-30_1015"
	altroPC   = "PC-DI-UN-ALTRO"
	mia       = "prova@example.com"
)

var (
	giornoCopia = time.Date(2026, 11, 30, 10, 0, 0, 0, time.Local)
	// diUtente sono i file della copia di prova; con il rapporto e le impronte fanno cinque.
	diUtente = map[string]string{"C/Users/Mario/a.txt": "ciao", "C/Users/Mario/Foto/b.jpg": "una foto", "C/vuoto.txt": ""}
)

func rapportoCopia(pc string) string {
	return "\uFEFFSTARNET Polaris prova - Rapporto della copia\r\n\r\nEsito: COMPLETATA\r\nPC di origine: " + pc + "\r\nTOTALE: 3 file\r\n"
}

func scriviFile(t *testing.T, dir, rel, testo string) {
	t.Helper()
	p := filepath.Join(dir, filepath.FromSlash(rel))
	if err := os.MkdirAll(filepath.Dir(p), 0o777); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(testo), 0o666); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(p, giornoCopia, giornoCopia); err != nil {
		t.Fatal(err)
	}
}

// nuovaCopia fa una copia con i suoi file, il rapporto e le impronte, e ne dà la cartella.
func nuovaCopia(t *testing.T, file map[string]string) string {
	t.Helper()
	dir := filepath.Join(t.TempDir(), nomeCopia)
	impronte := ""
	for _, rel := range slices.Sorted(maps.Keys(file)) {
		scriviFile(t, dir, rel, file[rel])
		impronte += fmt.Sprintf("%x *%s\n", sha256.Sum256([]byte(file[rel])), rel)
	}
	scriviFile(t, dir, formato.NomeRapporto, rapportoCopia("PC-PROVA"))
	scriviFile(t, dir, formato.NomeManifesto, impronte)
	return dir
}

// orologio è un'ora finta: le pause passano subito.
type orologio struct {
	mu    sync.Mutex
	ora   time.Time
	pause []time.Duration
}

func (o *orologio) Ora() time.Time {
	o.mu.Lock()
	defer o.mu.Unlock()
	return o.ora
}

func (o *orologio) Pausa(ctx context.Context, d time.Duration) error {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.ora = o.ora.Add(d)
	o.pause = append(o.pause, d)
	return context.Cause(ctx)
}

type prova struct {
	t     *testing.T
	dir   string
	f     *Finto
	o     *orologio
	pausa func(context.Context, time.Duration) error
	l     *LavoroMEGA
	via   chan struct{} // chiuso quando l c'è

	sveglie, sveglio int
}

func nuovaProva(t *testing.T, dir string) *prova {
	o := &orologio{ora: time.Date(2026, 12, 22, 9, 0, 0, 0, time.Local)}
	return &prova{t: t, dir: dir, f: NuovoFinto(mia, 1<<30), o: o, pausa: o.Pausa}
}

func (p *prova) avvia() *LavoroMEGA {
	p.via = make(chan struct{})
	defer close(p.via)
	p.l = AvviaCaricamento(p.dir, p.f, copia.Ambiente{PC: "PC-TECNICO", Versione: "prova", Ora: p.o.Ora,
		Vivo: func(int, time.Time) bool { return true }, Sveglia: func() func() {
			p.sveglie++
			p.sveglio++
			return func() { p.sveglio-- }
		}},
		Tempi{Pausa: p.pausa, Rete: 10 * time.Minute})
	return p.l
}

// stato vale anche dentro Prima e pausa, che possono arrivare prima che avvia finisca.
func (p *prova) stato() StatoMEGA {
	<-p.via
	return p.l.Stato()
}

// carica fa il caricamento fino in fondo e controlla che l'esito sia quello voluto.
func (p *prova) carica(esito string) *EsitoMEGA {
	p.t.Helper()
	l := p.avvia()
	select {
	case <-l.Fatto():
	case <-time.After(20 * time.Second):
		p.t.Fatalf("il caricamento non finisce: %+v", l.Stato())
	}
	s := l.Stato()
	if s.Fase != "finita" || s.Esito == nil {
		p.t.Fatalf("stato finale %+v", s)
	}
	if s.Esito.Testo != esito {
		p.t.Fatalf("esito %s invece di %s: %s %s %+v", s.Esito.Testo, esito, s.Esito.Titolo, s.Esito.Sotto, s.Esito.Problemi)
	}
	if _, err := os.Stat(filepath.Join(p.dir, formato.NomeBlocco)); err == nil {
		p.t.Error("il blocco è rimasto nella copia")
	}
	return s.Esito
}

// suMEGA è tutto quello che c'è nell'account: percorso → contenuto, con «/» in fondo alle cartelle vuote.
func (p *prova) suMEGA() map[string]string {
	m := map[string]string{}
	p.f.mu.Lock()
	defer p.f.mu.Unlock()
	figli := map[string]int{}
	for _, n := range p.f.nodi {
		figli[n.madre]++
	}
	for _, n := range p.f.nodi {
		rel := n.Nome
		for x := n; x.madre != "" && x.madre != "radice"; {
			x = p.f.nodi[x.madre]
			rel = x.Nome + "/" + rel
		}
		if n.Cartella && figli[n.ID] == 0 {
			m[rel+"/"] = ""
		} else if !n.Cartella {
			if _, c := m[rel]; c {
				rel += " (doppio)"
			}
			m[rel] = string(n.dati)
		}
	}
	return m
}

func attesi(radice string, dir string) map[string]string {
	m := map[string]string{}
	filepath.WalkDir(dir, func(p string, d os.DirEntry, _ error) error {
		if rel, _ := filepath.Rel(dir, p); !d.IsDir() && !strings.HasPrefix(rel, "Caricamento_MEGA.") {
			b, _ := os.ReadFile(p)
			m[radice+"/"+nomeCopia+"/"+filepath.ToSlash(rel)] = string(b)
		}
		return nil
	})
	return m
}

func (p *prova) uguali(voluti map[string]string) {
	p.t.Helper()
	if v := p.suMEGA(); !maps.Equal(v, voluti) {
		p.t.Errorf("su MEGA c'è\n%q\ndoveva esserci\n%q", v, voluti)
	}
}

// chiusi registra i nomi dei file nati su MEGA, tranne quelli di prova.
func (p *prova) chiusi() func() []string {
	var v []string
	p.f.Prima = func(op, nome string) error {
		if op == "Chiudi" && !nomeDiProva.MatchString(nome) {
			v = append(v, nome)
		}
		return nil
	}
	return func() []string {
		slices.Sort(v)
		return v
	}
}

func (p *prova) diario() (a, f int) {
	b, _ := os.ReadFile(filepath.Join(p.dir, formato.NomeStatoMEGA))
	testo := string(b)
	if !strings.HasPrefix(testo, "SalvaDati-MEGA 1\n") {
		p.t.Errorf("diario %q", testo)
	}
	return strings.Count(testo, "\nA\t"+mia+"\n"), strings.Count(testo, "\nF\t")
}

func TestCaricamentoCompleto(t *testing.T) {
	dir := nuovaCopia(t, diUtente)
	scriviFile(t, dir, "C/Users/Mario/x.doc"+formato.SuffissoParziale, "resto di una copia interrotta")
	if err := os.Mkdir(filepath.Join(dir, "C", "Cartella vuota"), 0o777); err != nil {
		t.Fatal(err)
	}
	p := nuovaProva(t, dir)
	e := p.carica("COMPLETATO")
	voluti := attesi("STARNET Vega", dir)
	delete(voluti, "STARNET Vega/"+nomeCopia+"/C/Users/Mario/x.doc"+formato.SuffissoParziale)
	voluti["STARNET Vega/"+nomeCopia+"/C/Cartella vuota/"] = ""
	p.uguali(voluti)
	if a, f := p.diario(); a != 1 || f != 5 {
		t.Errorf("nel diario %d righe A e %d righe F", a, f)
	}
	var byte int64
	for _, c := range attesi("", dir) {
		byte += int64(len(c))
	}
	byte -= int64(len("resto di una copia interrotta"))
	if e.Copia != (Conto{5, byte}) || e.Caricati != e.Copia || e.GiaPresenti != (Conto{}) || e.NonCaricati != (Conto{}) ||
		e.Rinominati != 0 || e.Cartelle != 6 || len(e.Problemi) != 0 || len(e.Note) != 0 {
		t.Errorf("esito %+v", e)
	}
	if s := p.stato(); s.Cartella != dir || s.Account != mia || s.Dove != "STARNET Vega/"+nomeCopia {
		t.Errorf("caricamento di %q su %q in %q", s.Cartella, s.Account, s.Dove)
	}
	if e.Titolo != "Caricamento completato" ||
		e.Sotto != "Tutti i 5 file della copia ("+formato.Dimensione(byte)+") sono su MEGA, nella cartella STARNET Vega › "+nomeCopia+"." {
		t.Errorf("titolo %q, sotto %q", e.Titolo, e.Sotto)
	}
	if e.Prova != "riuscita: un file di prova è andato su MEGA, è tornato indietro identico ed è stato tolto" ||
		e.Controllo != "5 file presenti su MEGA con la dimensione giusta" ||
		e.Campione != "riuscita: 3 file riscaricati da MEGA e identici all'originale" {
		t.Errorf("controlli %q, %q, %q", e.Prova, e.Controllo, e.Campione)
	}
	if e.Rapporto != filepath.Join(dir, formato.NomeRapportoMEGA) {
		t.Errorf("rapporto %q", e.Rapporto)
	}
	if s := p.stato(); s.Avanzamento == nil || s.Avanzamento.File != 5 || s.Avanzamento.FileTotali != 5 || s.Avanzamento.Byte != s.Avanzamento.ByteTotali {
		t.Errorf("avanzamento finale %+v", s.Avanzamento)
	}

	// Rifatto subito: non parte niente.
	chiusi := p.chiusi()
	e = p.carica("COMPLETATO")
	if v := chiusi(); len(v) != 0 {
		t.Errorf("rispediti %v", v)
	}
	if e.GiaPresenti.File != 5 || !strings.HasSuffix(e.Sotto, " C'erano già tutti: non ho dovuto caricare nulla.") ||
		e.Prova != "non serviva: non c'era nulla da caricare" ||
		e.Campione != "non serviva: in questo giro non è stato caricato nessun file" {
		t.Errorf("secondo giro %+v", e)
	}
	if a, f := p.diario(); a != 2 || f != 5 {
		t.Errorf("nel diario, al secondo giro, %d righe A e %d righe F", a, f)
	}
}

// errRete è quello che dà go-mega quando questo PC non è collegato.
var errRete = &url.Error{Op: "Post", URL: "https://g.api.mega.co.nz/cs?id=1&sid=SEGRETO",
	Err: &net.OpError{Op: "dial", Net: "tcp", Err: os.NewSyscallError("connectex", syscall.Errno(10051))}}

func TestRipresa(t *testing.T) { synctest.Test(t, ripresa) }

func ripresa(t *testing.T) {
	p := nuovaProva(t, nuovaCopia(t, diUtente))
	p.pausa = func(ctx context.Context, d time.Duration) error {
		time.Sleep(d / 1000) // in synctest passa solo quando sono fermi tutti: i tre caricamenti aspettano insieme
		return p.o.Pausa(ctx, d)
	}
	arrivati := map[string]bool{}
	p.f.Prima = func(op, nome string) error {
		if len(arrivati) == 2 && op != "Figli" {
			return errRete
		}
		if op == "Chiudi" && !nomeDiProva.MatchString(nome) {
			arrivati[nome] = true
		}
		return nil
	}
	e := p.carica("INTERROTTO")
	if e.Causa != "rete" || e.Caricati.File != 2 || e.NonCaricati.File != 3 || !strings.HasPrefix(e.Sotto, "La rete è mancata troppo a lungo. Su MEGA restano 2 file di 5, nella cartella") {
		t.Errorf("interrotto %+v", e)
	}
	if max := slices.Max(p.o.pause); max != 30*time.Second {
		t.Errorf("pausa più lunga %v", max)
	}
	if d := time.Duration(e.Secondi) * time.Second; d < 10*time.Minute || d > 12*time.Minute {
		t.Errorf("ha aspettato la rete %v", d)
	}
	primi := maps.Clone(arrivati)
	chiusi := p.chiusi()
	e = p.carica("COMPLETATO")
	if v := chiusi(); len(v) != 3 || slices.ContainsFunc(v, func(n string) bool { return primi[n] }) {
		t.Errorf("la ripresa ha caricato %v; c'erano già %v", v, primi)
	}
	if e.Caricati.File != 3 || e.GiaPresenti.File != 2 || !strings.HasSuffix(e.Sotto, " 3 caricati adesso, 2 c'erano già.") {
		t.Errorf("ripresa %+v", e)
	}
	p.uguali(attesi("STARNET Vega", p.dir))
}

// metti crea su MEGA un percorso, con le sue cartelle, caricato in quel giorno.
func (p *prova) metti(percorso, testo string, giorno time.Time) Nodo {
	p.t.Helper()
	pezzi := strings.Split(percorso, "/")
	n, _ := p.f.Radice(ctx)
	for _, c := range pezzi[:len(pezzi)-1] {
		figli, _ := p.f.Figli(ctx, n)
		if i := slices.IndexFunc(figli, func(x Nodo) bool { return x.Nome == c && x.Cartella }); i >= 0 {
			n = figli[i]
		} else {
			n, _ = p.f.CreaCartella(ctx, n, c)
		}
	}
	n, err := manda(p.f, n, pezzi[len(pezzi)-1], []byte(testo))
	if err != nil {
		p.t.Fatal(err)
	}
	p.f.mu.Lock()
	defer p.f.mu.Unlock()
	p.f.nodi[n.ID].Modifica = giorno
	return n
}

// Una copia già caricata dal vecchio Vega si riconosce dal suo diario o, se manca, da nome, dimensione e data.
func TestRipresaVega(t *testing.T) {
	for _, conDiario := range []bool{true, false} {
		dir := nuovaCopia(t, diUtente)
		p := nuovaProva(t, dir)
		// Con il diario vale anche un nodo più vecchio del file: su una penna FAT l'ora si sposta con l'ora legale.
		giorno := giornoCopia.Add(time.Hour)
		if conDiario {
			giorno = giornoCopia.Add(-time.Hour)
		}
		righe := "SalvaDati-MEGA 1\nA\t" + mia + "\n"
		for rel, testo := range diUtente {
			n := p.metti("STARNET Vega/"+nomeCopia+"/"+rel, testo, giorno)
			righe += fmt.Sprintf("F\t%d\t%d\t%s\t%x\t%s\n", len(testo), giornoCopia.UnixNano(), n.ID, sha256.Sum256([]byte(testo)), rel)
		}
		if conDiario {
			scriviDiario(t, dir, righe)
		}
		chiusi := p.chiusi()
		e := p.carica("COMPLETATO")
		if v := chiusi(); !slices.Equal(v, []string{formato.NomeRapporto, formato.NomeManifesto}) || e.GiaPresenti.File != 3 {
			t.Errorf("diario %v: caricati %v, %+v", conDiario, v, e)
		}
		p.uguali(attesi("STARNET Vega", dir))
		b, _ := os.ReadFile(filepath.Join(dir, formato.NomeStatoMEGA))
		if n := strings.Count(string(b), "\t-\tC/"); (n == 0) != conDiario || !conDiario && n != 3 {
			t.Errorf("diario %v: righe senza impronta %d in %q", conDiario, n, b)
		}
	}
}

// Che cosa vale come «già su MEGA»: il file «ciao» della copia, contro un nodo e una riga del diario.
func TestConfronta(t *testing.T) {
	const h = "n0000001"
	ns, altra := giornoCopia.UnixNano(), strings.Repeat("0", 64)
	nodo := func(byte int64, quando time.Duration) Nodo {
		return Nodo{ID: h, Nome: "a.txt", Byte: byte, Modifica: giornoCopia.Add(quando)}
	}
	riga := func(byte, ns int64, handle, impronta string) string {
		return fmt.Sprintf("F\t%d\t%d\t%s\t%s\ta.txt\n", byte, ns, handle, impronta)
	}
	dir := nuovaCopia(t, map[string]string{"a.txt": "ciao"})
	for _, p := range []struct {
		cosa       string
		nodo       Nodo
		diario     string
		c, scritto bool
	}{
		{"nel diario", nodo(4, -time.Hour), riga(4, ns, h, improntaCiao), true, true},
		{"nel diario senza impronta", nodo(4, -time.Hour), riga(4, ns, h, "-"), true, true},
		{"nel diario con un'altra data", nodo(4, -time.Hour), riga(4, ns+1, h, improntaCiao), false, false},
		{"nel diario con un'altra dimensione", nodo(4, -time.Hour), riga(5, ns, h, improntaCiao), false, false},
		{"nel diario con un altro nodo", nodo(4, -time.Hour), riga(4, ns, "n0000002", improntaCiao), false, false},
		{"nel diario, ma su MEGA è di un'altra dimensione", nodo(5, time.Hour), riga(4, ns, h, improntaCiao), false, false},
		{"nel diario con un'altra impronta", nodo(4, time.Hour), riga(4, ns, h, altra), false, false},
		{"solo il nome", nodo(4, time.Hour), "", true, false},
		{"solo il nome, 2 secondi prima", nodo(4, -2*time.Second), "", true, false},
		{"solo il nome, 3 secondi prima", nodo(4, -3*time.Second), "", false, false},
		{"solo il nome, di un'altra dimensione", nodo(5, time.Hour), "", false, false},
	} {
		scriviDiario(t, dir, "SalvaDati-MEGA 1\nA\t"+mia+"\n"+p.diario)
		l := &LavoroMEGA{dir: dir, cloud: NuovoFinto(mia, 0), ctx: ctx, remoto: remoto{file: map[string][]Nodo{"a.txt": {p.nodo}}}}
		l.copia, _ = formato.Riconosci(dir)
		l.leggiImpronte()
		v := &voce{rel: "a.txt", byte: 4, ns: ns}
		l.voci = []*voce{v}
		l.confronta()
		if (v.nodo.ID == h) != p.c || v.registrato != p.scritto || (len(v.altri) == 0) != p.c {
			t.Errorf("%s: nodo %q, registrato %v, altri %v", p.cosa, v.nodo.ID, v.registrato, v.altri)
		}
	}
}

func TestRadici(t *testing.T) {
	for _, p := range []struct {
		cosa   string
		c      []string // cartelle già su MEGA
		voluta string
	}{
		{"account vuoto", nil, "STARNET Vega"},
		{"solo la vecchia, senza questa copia", []string{"SalvaDati/altra"}, "STARNET Vega"},
		{"copia cominciata nella vecchia", []string{"STARNET Vega/altra", "SalvaDati/" + nomeCopia}, "SalvaDati"},
		{"copia in tutt'e due", []string{"SalvaDati/" + nomeCopia, "STARNET Vega/" + nomeCopia}, "STARNET Vega"},
		{"due STARNET Vega", []string{"STARNET Vega/altra", "+STARNET Vega/" + nomeCopia}, "STARNET Vega"},
	} {
		x := nuovaProva(t, nuovaCopia(t, diUtente))
		r, _ := x.f.Radice(ctx)
		for _, c := range p.c {
			madre, figlia, _ := strings.Cut(c, "/")
			nuova := strings.HasPrefix(madre, "+")
			madre = strings.TrimPrefix(madre, "+")
			figli, _ := x.f.Figli(ctx, r)
			i := slices.IndexFunc(figli, func(n Nodo) bool { return n.Nome == madre })
			var m Nodo
			if i < 0 || nuova {
				m, _ = x.f.CreaCartella(ctx, r, madre)
			} else {
				m = figli[i]
			}
			x.f.CreaCartella(ctx, m, figlia)
		}
		x.f.Prima = func(op, nome string) error { // la pagina lo dice già mentre si carica
			if d := x.stato().Dove; op == "Chiudi" && d != p.voluta+"/"+nomeCopia {
				t.Errorf("%s: durante il caricamento va in %s", p.cosa, d)
			}
			return nil
		}
		x.carica("COMPLETATO")
		if d := x.stato().Dove; d != p.voluta+"/"+nomeCopia {
			t.Errorf("%s: è andata in %s", p.cosa, d)
		}
		n := 0
		for percorso := range x.suMEGA() {
			if strings.HasPrefix(percorso, p.voluta+"/"+nomeCopia+"/") && !strings.HasSuffix(percorso, "/") {
				n++
			}
		}
		if n != 5 {
			t.Errorf("%s: %d file in %s: %v", p.cosa, n, p.voluta, x.suMEGA())
		}
	}
}

func TestAltroPC(t *testing.T) {
	dir := nuovaCopia(t, diUtente)
	p := nuovaProva(t, dir)
	p.metti("STARNET Vega/"+nomeCopia+"/"+formato.NomeRapporto, rapportoCopia(altroPC), giornoCopia)
	prima := p.suMEGA()
	e := p.carica("NON AVVIATO")
	p.uguali(prima)
	if e.Titolo != "Caricamento non avviato" || !strings.Contains(e.Sotto, altroPC) || !strings.Contains(e.Sotto, "PC-PROVA") ||
		!strings.HasSuffix(e.Sotto, "Non ho caricato nulla.") {
		t.Errorf("%q %q", e.Titolo, e.Sotto)
	}
	p.f.Inietta("Scarica", 1, gomega.EACCESS)
	if e := p.carica("NON AVVIATO"); e.Sotto != "Su MEGA c'è già una cartella con il nome di questa copia, ma non riesco a leggere il "+
		"suo rapporto: MEGA nega l'accesso a questo elemento. Non ho caricato nulla." {
		t.Errorf("%q", e.Sotto)
	}
	p.uguali(prima)
	// Lo stesso PC, scritto con altre maiuscole, è la stessa copia.
	p = nuovaProva(t, dir)
	p.metti("STARNET Vega/"+nomeCopia+"/"+formato.NomeRapporto, rapportoCopia("pc-prova"), giornoCopia)
	if e := p.carica("COMPLETATO"); e.GiaPresenti.File != 1 {
		t.Errorf("%+v", e)
	}
}

func TestPrecedente(t *testing.T) {
	dir := nuovaCopia(t, diUtente)
	p := nuovaProva(t, dir)
	base := "STARNET Vega/" + nomeCopia + "/C/Users/Mario/"
	caricato := time.Date(2026, 11, 30, 10, 15, 0, 0, time.Local)
	p.metti(base+"a.txt", "tutt'altro", caricato)
	p.metti(base+"Foto/b.jpg", "una foto", giornoCopia.Add(-time.Hour)) // stessa dimensione, ma di prima della modifica
	p.metti(base+"Foto/b (precedente 2026-11-30 09.00).jpg", "ancora prima", caricato)
	voluti := attesi("STARNET Vega", dir)
	voluti[base+"a (precedente 2026-11-30 10.15).txt"] = "tutt'altro"
	voluti[base+"Foto/b (precedente 2026-11-30 09.00).jpg"] = "ancora prima"
	voluti[base+"Foto/b (precedente 2026-11-30 09.00, 2).jpg"] = "una foto"
	p.metti(base+"a.txt", "tutt'altro", caricato)
	voluti[base+"a (precedente 2026-11-30 10.15, 2).txt"] = "tutt'altro"
	e := p.carica("COMPLETATO (con note)")
	p.uguali(voluti)
	const nota = "3 file su MEGA c'erano già con un contenuto diverso: la versione di prima è rimasta, rinominata con «(precedente …)»."
	if e.Rinominati != 3 || !slices.Equal(e.Note, []string{nota}) {
		t.Errorf("rinominati %d, note %q", e.Rinominati, e.Note)
	}

	for nome, voluto := range map[string]string{"senza estensione": "senza estensione (precedente 2026-11-30 10.15)",
		".gitignore": ".gitignore (precedente 2026-11-30 10.15)", "a.tar.gz": "a.tar (precedente 2026-11-30 10.15).gz"} {
		if v := nomePrecedente(nil, nome, caricato); v != voluto {
			t.Errorf("%s diventa %q", nome, v)
		}
	}
}

func TestManifestoCambiato(t *testing.T) {
	const rotto = "C/Users/Mario/a.txt"
	for _, md5Vecchio := range []bool{false, true} {
		dir := nuovaCopia(t, diUtente)
		if md5Vecchio { // come le copie di SalvaDati.iso
			testo := ""
			for rel, c := range diUtente {
				testo += fmt.Sprintf("%x  ./%s\n", md5.Sum([]byte(c)), rel)
			}
			os.Remove(filepath.Join(dir, formato.NomeManifesto))
			scriviFile(t, dir, formato.NomeManifestoMD5, testo)
		}
		scriviFile(t, dir, rotto, "cia0")
		p := nuovaProva(t, dir)
		e := p.carica("COMPLETATO CON ERRORI")
		voluti := attesi("STARNET Vega", dir)
		delete(voluti, "STARNET Vega/"+nomeCopia+"/"+rotto)
		p.uguali(voluti)
		if e.NonCaricati.File != 1 || !slices.Equal(e.Problemi, []ProblemaMEGA{{rotto, errNonCorrisponde.Error()}}) {
			t.Errorf("problemi %+v", e)
		}
		if e.Titolo != "Caricamento finito, ma 1 file non è su MEGA" || !strings.HasPrefix(e.Sotto, "4 file su 5 sono nella cartella ") {
			t.Errorf("%q %q", e.Titolo, e.Sotto)
		}
		if len(e.Note) != 1 || !strings.HasPrefix(e.Note[0], "1 file sulla penna non corrisponde più alle impronte registrate") {
			t.Errorf("note %q", e.Note)
		}
		if _, f := p.diario(); f != 4 {
			t.Errorf("righe F nel diario: %d", f)
		}
	}
}

// Un file aperto durante la copia non ha l'impronta nel manifesto, e Windows non ne cambia la data finché il programma non lo
// chiude: aggiornata la copia, dimensione e data sono le stesse e si vede solo rileggendolo.
func TestSenzaImpronta(t *testing.T) {
	const aperto = "C/Users/Mario/gestionale.mdb"
	su := "STARNET Vega/" + nomeCopia + "/"
	dir := nuovaCopia(t, diUtente)
	scriviFile(t, dir, aperto, "fatture fino al 30")
	p := nuovaProva(t, dir)
	p.carica("COMPLETATO")

	chiusi := p.chiusi()
	if e := p.carica("COMPLETATO"); len(chiusi()) != 0 || e.GiaPresenti.File != 6 { // non è cambiato: resta quello
		t.Errorf("uguale a prima: caricati %v, %+v", chiusi(), e)
	}

	// Chi l'impronta ce l'ha non si rilegge, o riprendere una copia intera durerebbe ore: a.txt si è rovinato sulla penna, ma
	// quello giusto su MEGA c'è già.
	scriviFile(t, dir, "C/Users/Mario/a.txt", "cia0")
	p.carica("COMPLETATO")
	scriviFile(t, dir, "C/Users/Mario/a.txt", diUtente["C/Users/Mario/a.txt"])

	scriviFile(t, dir, aperto, "fatture fino al 31")
	scriviFile(t, dir, formato.NomeRapporto, strings.Replace(rapportoCopia("PC-PROVA"), "3 file", "4 file", 1)) // anche i rapporti
	e := p.carica("COMPLETATO (con note)")
	mega := p.suMEGA()
	if e.Caricati.File != 2 || e.Rinominati != 2 || mega[su+aperto] != "fatture fino al 31" || !strings.Contains(mega[su+formato.NomeRapporto], "4 file") {
		t.Errorf("cambiato: su MEGA %q, %+v", mega[su+aperto], e)
	}
	if !slices.ContainsFunc(slices.Collect(maps.Keys(mega)), func(n string) bool {
		return strings.HasPrefix(n, su+"C/Users/Mario/gestionale (precedente ") && mega[n] == "fatture fino al 30"
	}) {
		t.Errorf("la versione di prima non c'è: %q", mega)
	}

	// Se dalla penna non si rilegge più non passa per buono quello di prima: si tenta, e il problema viene fuori.
	p.f.Prima = func(op, nome string) error { // dopo che la copia è stata letta
		os.Remove(filepath.Join(dir, filepath.FromSlash(aperto)))
		return nil
	}
	e = p.carica("COMPLETATO CON ERRORI")
	if len(e.Problemi) != 1 || e.Problemi[0].Percorso != aperto || !strings.HasPrefix(e.Problemi[0].Motivo, "non riesco a leggerlo dalla penna: ") {
		t.Errorf("illeggibile: %+v", e)
	}
}

// spia guarda il lavoro ogni volta che lui guarda se deve fermarsi.
type spia struct {
	context.Context
	guarda func()
}

func (s spia) Err() error {
	s.guarda()
	return s.Context.Err()
}

// Rileggere un file da molti GB dura: la pagina lo dice, e «Interrompi» non aspetta la fine.
func TestImprontaFermata(t *testing.T) {
	const grande = "C/grande.bin"
	testo := strings.Repeat("x", 3<<20)
	p := nuovaProva(t, nuovaCopia(t, map[string]string{grande: testo}))
	os.Remove(filepath.Join(p.dir, formato.NomeManifesto))
	p.carica("COMPLETATO")

	c, ferma := context.WithCancelCause(ctx)
	l := &LavoroMEGA{dir: p.dir, cloud: p.f, ferma: ferma}
	giri, fermaAl := 0, 0
	l.ctx = spia{c, func() {
		if giri++; giri == fermaAl {
			l.fermaPer("utente")
		}
		if v := l.stato.Messaggio; v != "Rileggo dalla penna "+grande+": non so se è cambiato dall'ultimo caricamento." {
			t.Errorf("messaggio %q", v)
		}
	}}
	v := &voce{rel: grande}
	if x := l.improntaDi(v); x != fmt.Sprintf("%x", sha256.Sum256([]byte(testo))) || l.stato.Messaggio != "" {
		t.Errorf("impronta %s, messaggio %q", x, l.stato.Messaggio)
	}
	giri, fermaAl = 0, 2
	if x := l.improntaDi(v); x != fmt.Sprintf("%x", sha256.Sum256([]byte(testo[:1<<20]))) {
		t.Errorf("fermo al secondo pezzo l'impronta è %s", x)
	}

	// Un'impronta a metà non conta: il file c'era, e non si dice che mancava.
	l.ctx = c
	l.voci = []*voce{{rel: grande, byte: 3 << 20, ns: giornoCopia.UnixNano()}}
	if l.confronta(); l.confronto {
		t.Error("il confronto risulta fatto")
	}
}

func TestSpazioMEGA(t *testing.T) {
	p := nuovaProva(t, nuovaCopia(t, diUtente))
	var serve int64
	for _, c := range attesi("x", p.dir) {
		serve += int64(len(c))
	}
	p.f = NuovoFinto(mia, serve+204800-1)
	e := p.carica("NON AVVIATO")
	voluto := fmt.Sprintf("Su MEGA non c'è abbastanza spazio: servono %s e ce ne sono %s liberi (su %s). Non ho caricato nulla.",
		formato.Dimensione(serve+204800), formato.Dimensione(serve+204800-1), formato.Dimensione(serve+204800-1))
	if e.Sotto != voluto || len(p.suMEGA()) != 1 { // resta la sola radice
		t.Errorf("%q\n%q\n%v", e.Sotto, voluto, p.suMEGA())
	}
	p.f = NuovoFinto(mia, serve+204800)
	p.carica("COMPLETATO")
	p.f = NuovoFinto(mia, 0) // MEGA non dice quanto spazio c'è: si prova
	p.carica("COMPLETATO")
}

func TestCampione(t *testing.T) {
	file := map[string]string{}
	for i := range 5 {
		file[fmt.Sprintf("%d.txt", i)] = strings.Repeat("x", i+1)
	}
	p := nuovaProva(t, nuovaCopia(t, file)) // con rapporto e impronte sono 7
	var letti []string
	p.f.Prima = func(op, nome string) error {
		if op == "Scarica" && !nomeDiProva.MatchString(nome) {
			letti = append(letti, nome)
		}
		return nil
	}
	p.carica("COMPLETATO")
	if !slices.Equal(letti, []string{"0.txt", "3.txt", formato.NomeManifesto}) {
		t.Errorf("riscaricati %v", letti)
	}

	// Un byte cambiato su MEGA si vede.
	p = nuovaProva(t, nuovaCopia(t, file))
	p.f.Prima = func(op, nome string) error {
		if op == "Scarica" && nome == "3.txt" {
			p.f.mu.Lock()
			defer p.f.mu.Unlock()
			for _, n := range p.f.nodi {
				if n.Nome == nome {
					n.dati[0] = 'y'
				}
			}
		}
		return nil
	}
	e := p.carica("COMPLETATO CON ERRORI")
	if e.Titolo != "Caricamento finito, ma la verifica non torna" || e.Campione != "NON riuscita: 3.txt riletto da MEGA è diverso dall'originale" {
		t.Errorf("%q %q", e.Titolo, e.Campione)
	}

	// Non poterli rileggere è solo una nota.
	p = nuovaProva(t, nuovaCopia(t, file))
	p.f.Prima = func(op, nome string) error {
		if op == "Scarica" && nome == "0.txt" {
			return gomega.EACCESS
		}
		return nil
	}
	e = p.carica("COMPLETATO (con note)")
	if e.Campione != "non completata: MEGA nega l'accesso a questo elemento" || len(e.Note) != 1 {
		t.Errorf("%q %q", e.Campione, e.Note)
	}
}

func TestProva(t *testing.T) {
	esatti := strings.Repeat("p", 204800)
	p := nuovaProva(t, nuovaCopia(t, diUtente))
	for _, n := range []string{"Polaris_prova_0123abcd.tmp", "Vega_prova_0123ABCD.tmp", "SalvaDati_prova_00000000.tmp"} {
		p.metti("STARNET Vega/"+n, esatti, giornoCopia)
	}
	p.metti("STARNET Vega/Vega_prova_11111111.tmp", "corto", giornoCopia)
	p.metti("STARNET Vega/Vega_prova_appunti.tmp", esatti, giornoCopia)
	provati := map[string]bool{}
	p.f.Prima = func(op, nome string) error {
		if op == "Chiudi" && nomeDiProva.MatchString(nome) {
			provati[nome] = true
		}
		return nil
	}
	p.carica("COMPLETATO")
	voluti := attesi("STARNET Vega", p.dir)
	voluti["STARNET Vega/Vega_prova_11111111.tmp"] = "corto"
	voluti["STARNET Vega/Vega_prova_appunti.tmp"] = esatti
	p.uguali(voluti)
	if len(provati) != 1 || !regexp.MustCompile(`^Polaris_prova_[0-9a-f]{8}\.tmp$`).MatchString(slices.Collect(maps.Keys(provati))[0]) {
		t.Errorf("file di prova %v", provati)
	}

	// Rovinato una volta: si riprova. Due volte: non si carica niente.
	rovina := func(volte int) func(string, string) error {
		return func(op, nome string) error {
			if op == "Scarica" && nomeDiProva.MatchString(nome) && volte > 0 {
				volte--
				p.f.mu.Lock()
				defer p.f.mu.Unlock()
				for _, n := range p.f.nodi {
					if n.Nome == nome {
						n.dati[100]++
					}
				}
			}
			return nil
		}
	}
	p = nuovaProva(t, nuovaCopia(t, diUtente))
	p.f.Prima = rovina(1)
	p.carica("COMPLETATO")
	p = nuovaProva(t, nuovaCopia(t, diUtente))
	p.f.Prima = rovina(2)
	e := p.carica("NON AVVIATO")
	if e.Sotto != "La prova di andata e ritorno con MEGA non è riuscita (il file di prova è tornato indietro diverso da com'era partito). Non ho caricato nulla." {
		t.Errorf("%q", e.Sotto)
	}
	p.uguali(map[string]string{"STARNET Vega/": ""})

	p = nuovaProva(t, nuovaCopia(t, diUtente))
	p.f.Inietta("Scarica", 2, gomega.EMACMISMATCH)
	e = p.carica("NON AVVIATO")
	if e.Sotto != "La prova di andata e ritorno con MEGA non è riuscita (il file di prova è tornato indietro rovinato). Non ho caricato nulla." {
		t.Errorf("%q", e.Sotto)
	}

	// Tolto, ma la conferma si è persa: al tentativo dopo non c'è più, ed è quello che si voleva.
	p = nuovaProva(t, nuovaCopia(t, diUtente))
	tolto := false
	p.f.Prima = func(op, nome string) error {
		if op == "Cancella" && !tolto {
			tolto = true
			p.f.mu.Lock()
			defer p.f.mu.Unlock()
			for id, n := range p.f.nodi {
				if n.Nome == nome {
					delete(p.f.nodi, id)
				}
			}
			return errRete
		}
		return nil
	}
	p.carica("COMPLETATO")

	// Il file di prova che non si lascia togliere è una nota.
	p = nuovaProva(t, nuovaCopia(t, diUtente))
	p.f.Inietta("Cancella", 1, gomega.EACCESS)
	e = p.carica("COMPLETATO (con note)")
	if len(e.Note) != 1 || !strings.HasPrefix(e.Note[0], "Su MEGA, nella cartella STARNET Vega, è rimasto il file di prova Polaris_prova_") ||
		!strings.HasSuffix(e.Prova, "(ma non si è lasciato togliere)") {
		t.Errorf("%q %q", e.Prova, e.Note)
	}
}

// Un file che non va si riprova alla fine, per tre giri in tutto; gli altri intanto vanno.
func TestGiri(t *testing.T) {
	const rel = "C/Users/Mario/Foto/b.jpg"
	rifiuta := func(volte int) (*prova, func() []string) {
		p := nuovaProva(t, nuovaCopia(t, diUtente))
		pezzi := 0
		var note []string
		p.f.Prima = func(op, nome string) error {
			if op == "Apri" && nome == "b.jpg" {
				if m := p.stato().Messaggio; m != "" {
					note = append(note, m)
				}
			}
			if op == "Manda" && nome == "b.jpg" { // sono due: si rifiuta il secondo
				if pezzi++; pezzi%2 == 0 && volte > 0 {
					volte--
					return &gomega.PezzoRifiutato{Err: gomega.EFAILED}
				}
			}
			return nil
		}
		return p, func() []string { return note }
	}
	p, note := rifiuta(2)
	p.carica("COMPLETATO")
	if v := note(); !slices.Equal(v, []string{"Riprovo 1 file che non è arrivato.", "Riprovo 1 file che non è arrivato."}) {
		t.Errorf("messaggi %q", v)
	}
	p, _ = rifiuta(3)
	e := p.carica("COMPLETATO CON ERRORI")
	if !slices.Equal(e.Problemi, []ProblemaMEGA{{rel, "MEGA ha rifiutato un pezzo del file: va rispedito da capo"}}) || e.Caricati.File != 4 {
		t.Errorf("%+v", e)
	}
	if a := p.stato().Avanzamento; a.File != 4 || a.Byte != a.ByteTotali-8 {
		t.Errorf("avanzamento %+v", a)
	}

	// MEGA occupato: sei attese, poi il file passa al giro dopo.
	p = nuovaProva(t, nuovaCopia(t, map[string]string{"solo.txt": "x"}))
	occupato := 0
	p.f.Prima = func(op, nome string) error {
		if op == "Apri" && nome == "solo.txt" && occupato < 8 {
			occupato++
			return gomega.EAGAIN
		}
		return nil
	}
	p.carica("COMPLETATO")
	const s = time.Second
	if !slices.Equal(p.o.pause, []time.Duration{2 * s, 4 * s, 8 * s, 16 * s, 30 * s, 30 * s, pausaTraGiri, 2 * s}) {
		t.Errorf("pause %v", p.o.pause)
	}

	// Un contatto incerto con la penna: il file che non si leggeva si riprova.
	p = nuovaProva(t, nuovaCopia(t, diUtente))
	b := filepath.Join(p.dir, filepath.FromSlash(rel))
	p.f.Prima = func(op, nome string) error {
		if op == "CreaCartella" && nome == "Foto" {
			return os.Rename(b, b+"~")
		}
		return nil
	}
	p.pausa = func(c context.Context, d time.Duration) error {
		os.Rename(b+"~", b)
		return p.o.Pausa(c, d)
	}
	p.carica("COMPLETATO")
}

func TestFerma(t *testing.T) {
	p := nuovaProva(t, nuovaCopia(t, diUtente))
	p.f.Prima = func(op, nome string) error {
		if op == "Chiudi" && !nomeDiProva.MatchString(nome) {
			if <-p.via; !p.l.Ferma() {
				t.Error("Ferma dice che era già finito")
			}
		}
		return nil
	}
	e := p.carica("INTERROTTO")
	if e.Causa != "utente" || !strings.HasPrefix(e.Sotto, "L'hai fermato tu. Su MEGA restano 0 file di 5, nella cartella ") ||
		!strings.HasSuffix(e.Sotto, ". «Riprendi» carica solo quello che manca.") || len(e.Problemi) != 0 {
		t.Errorf("%+v", e)
	}
	if p.l.Ferma() || p.l.Conferma(true) {
		t.Error("il lavoro finito si lascia fermare o confermare")
	}
}

// Quello che ferma tutto: spazio finito, sessione chiusa, account bloccato, penna staccata.
func TestInterruzioni(t *testing.T) {
	for causa, err := range map[string]error{"spazio": gomega.EOVERQUOTA, "sessione": gomega.ESID, "bloccato": gomega.EBLOCKED} {
		for _, op := range []string{"Apri", "Manda", "Chiudi", "CreaCartella", "Quota"} {
			p := nuovaProva(t, nuovaCopia(t, diUtente))
			volte := 0
			p.f.Prima = func(o, nome string) error {
				if o == op && !nomeDiProva.MatchString(nome) && nome != "STARNET Vega" {
					volte++
					return err
				}
				return nil
			}
			e := p.carica("INTERROTTO")
			if e.Causa != causa || !strings.HasPrefix(e.Sotto, fermate[causa]) || volte > 3 {
				t.Errorf("%s da %s: %d volte, %+v", causa, op, volte, e)
			}
		}
	}

	p := nuovaProva(t, nuovaCopia(t, diUtente))
	p.f.Prima = func(op, nome string) error {
		if op == "Scarica" && !nomeDiProva.MatchString(nome) {
			return gomega.ESID
		}
		return nil
	}
	if e := p.carica("INTERROTTO"); e.Campione != "interrotta" || e.Caricati.File != 5 || !strings.Contains(e.Sotto, " Su MEGA restano 5 file di 5, ") {
		t.Errorf("%+v", e)
	}
	p = nuovaProva(t, nuovaCopia(t, diUtente))
	arrivati := 0
	p.f.Prima = func(op, nome string) error {
		if op == "Chiudi" && !nomeDiProva.MatchString(nome) {
			if arrivati++; arrivati > 1 {
				return gomega.ESID
			}
		}
		return nil
	}
	if e := p.carica("INTERROTTO"); !strings.Contains(e.Sotto, " Su MEGA resta 1 file di 5, ") {
		t.Errorf("%q", e.Sotto)
	}

	dir := nuovaCopia(t, diUtente)
	p = nuovaProva(t, dir)
	p.f.Prima = func(op, nome string) error {
		if op == "CreaCartella" && nome == "Foto" {
			return os.Rename(dir, dir+" staccata")
		}
		return nil
	}
	e := p.carica("INTERROTTO")
	if e.Causa != "penna" || e.Rapporto != "" || !strings.Contains(p.stato().Errore, "Non sono riuscito a scrivere il rapporto") {
		t.Errorf("%+v %q", e, p.stato().Errore)
	}
}

// La conferma di MEGA si perde, ma il file è nato: si riconosce subito o al giro dopo, e non nasce un doppione.
func TestConfermaPersa(t *testing.T) {
	for i, errore := range []error{errRete, gomega.StatoHTTP(500), errRete} {
		subito := i < 2
		p := nuovaProva(t, nuovaCopia(t, diUtente))
		vecchio := p.metti("STARNET Vega/"+nomeCopia+"/C/Users/Mario/a.txt", "oaic", giornoCopia.Add(-time.Hour)) // uguale per nome e dimensione
		perse, sveglia := 0, 0
		nasce := func() {
			p.f.mu.Lock()
			defer p.f.mu.Unlock()
			p.f.nuovo(Nodo{ID: p.f.nodi[vecchio.ID].madre}, Nodo{Nome: "a.txt", Byte: 4}, []byte("ciao"))
		}
		p.f.Prima = func(op, nome string) error {
			switch {
			case op == "Chiudi" && nome == "a.txt" && perse == 0:
				perse++
				if subito {
					nasce()
				}
				return errore
			case op == "Apri" && nome == "a.txt" && perse > 0:
				t.Error("rispedito un file già arrivato")
			}
			return nil
		}
		p.pausa = func(c context.Context, d time.Duration) error {
			if d == pausaTraGiri {
				if sveglia++; !subito && sveglia == 1 {
					nasce()
				}
			}
			return p.o.Pausa(c, d)
		}
		e := p.carica("COMPLETATO (con note)")
		voluti := attesi("STARNET Vega", p.dir)
		voluti["STARNET Vega/"+nomeCopia+"/C/Users/Mario/a (precedente 2026-11-30 09.00).txt"] = "oaic"
		p.uguali(voluti)
		if e.Caricati.File != 5 || (sveglia == 0) != subito {
			t.Errorf("subito %v: %d giri in più, %+v", subito, sveglia, e)
		}
		aspettate := 0
		for _, d := range p.o.pause {
			if d == passoConferma {
				aspettate++
			}
		}
		if voluto := map[bool]int{true: 1, false: 40}[subito]; aspettate != voluto { // 8 s
			t.Errorf("subito %v: ha guardato %d volte", subito, aspettate)
		}
	}

	// Se MEGA dice di no il file non può nascere: non si aspetta.
	p := nuovaProva(t, nuovaCopia(t, diUtente))
	p.f.Prima = func(op, nome string) error {
		if op == "Chiudi" && nome == "a.txt" {
			return gomega.EACCESS
		}
		return nil
	}
	if p.carica("COMPLETATO CON ERRORI"); slices.Contains(p.o.pause, passoConferma) {
		t.Errorf("pause %v", p.o.pause)
	}

	// La stessa cosa per le cartelle.
	p = nuovaProva(t, nuovaCopia(t, diUtente))
	perse := 0
	p.f.Prima = func(op, nome string) error {
		if op == "CreaCartella" && nome == "Mario" {
			if perse++; perse > 1 {
				t.Error("cartella creata due volte")
			}
			p.f.mu.Lock()
			defer p.f.mu.Unlock()
			for id, n := range p.f.nodi {
				if n.Nome == "Users" {
					p.f.nuovo(Nodo{ID: id}, Nodo{Nome: nome, Cartella: true}, nil)
					break
				}
			}
			return errRete
		}
		return nil
	}
	p.carica("COMPLETATO")
	p.uguali(attesi("STARNET Vega", p.dir))
}

func TestArrivato(t *testing.T) {
	f := NuovoFinto(mia, 0)
	l := &LavoroMEGA{cloud: f, ctx: ctx}
	r, _ := f.Radice(ctx)
	vecchio, _ := manda(f, r, "a.txt", []byte("oaic"))
	manda(f, r, "a.txt", []byte("più lungo"))
	manda(f, r, "b.txt", []byte("ciao"))
	f.CreaCartella(ctx, r, "a.txt")
	if n, ok := l.arrivato(r, "a.txt", 4, []Nodo{vecchio}); ok {
		t.Errorf("preso %+v", n)
	}
	nuovo, _ := manda(f, r, "a.txt", []byte("ciao"))
	if n, ok := l.arrivato(r, "a.txt", 4, []Nodo{vecchio}); !ok || n != nuovo {
		t.Errorf("preso %+v %v invece di %+v", n, ok, nuovo)
	}
}

func TestFileCheCambia(t *testing.T) {
	const rel = "C/Users/Mario/Foto/b.jpg"
	for _, come := range []string{"accorciato", "accorciato di un pezzo", "riscritto", "riscritto prima", "sparito"} {
		p := nuovaProva(t, nuovaCopia(t, diUtente))
		os.Remove(filepath.Join(p.dir, formato.NomeManifesto)) // senza impronte se ne accorge solo dalla data e dalla dimensione
		fatto := false
		quando := "Manda"
		if come == "sparito" || come == "riscritto prima" {
			quando = "CreaCartella"
		}
		partito := false
		p.f.Prima = func(op, nome string) error {
			if op == quando && (nome == "b.jpg" || nome == "Foto") && !fatto {
				fatto = true
				q := filepath.Join(p.dir, filepath.FromSlash(rel))
				switch come {
				case "accorciato":
					return os.Truncate(q, 5)
				case "accorciato di un pezzo":
					return os.Truncate(q, 4)
				case "riscritto", "riscritto prima":
					return os.Chtimes(q, giornoCopia, giornoCopia.Add(time.Minute))
				case "sparito":
					return os.Remove(q)
				}
			}
			partito = partito || op == "Apri" && nome == "b.jpg"
			return nil
		}
		e := p.carica("COMPLETATO CON ERRORI")
		voluto := errCambiato.Error()
		if come == "sparito" {
			voluto = "non riesco a leggerlo dalla penna: "
		}
		if len(e.Problemi) != 1 || e.Problemi[0].Percorso != rel || !strings.HasPrefix(e.Problemi[0].Motivo, voluto) {
			t.Errorf("%s: %+v", come, e.Problemi)
		}
		if riprovato := slices.Contains(p.o.pause, pausaTraGiri); riprovato != (come == "sparito") || partito != (quando == "Manda") {
			t.Errorf("%s: riprovato %v, partito %v", come, riprovato, partito)
		}
		for percorso := range p.suMEGA() {
			if strings.HasSuffix(percorso, "b.jpg") {
				t.Errorf("%s: su MEGA è nato %s", come, percorso)
			}
		}
	}
}

func TestNonParte(t *testing.T) {
	// Una cartella che non è una copia, una sparita e una su cui lavora un altro Polaris.
	p := nuovaProva(t, t.TempDir())
	if e := p.carica("NON AVVIATO"); !strings.Contains(e.Sotto, "non c'è una copia") {
		t.Errorf("%q", e.Sotto)
	}
	if v, _ := os.ReadDir(p.dir); len(v) != 0 {
		t.Errorf("in una cartella qualunque ha scritto %v", v)
	}
	p = nuovaProva(t, filepath.Join(t.TempDir(), "non c'è"))
	if e := p.carica("NON AVVIATO"); !strings.HasPrefix(e.Sotto, "Non trovo più la cartella della copia: ") {
		t.Errorf("%q", e.Sotto)
	}
	p = nuovaProva(t, nuovaCopia(t, diUtente))
	libera, err := formato.PrendiBlocco(p.dir, formato.Blocco{PID: 1, PC: "PC-TECNICO", Lavoro: "copia"}, nil)
	if err != nil {
		t.Fatal(err)
	}
	l := p.avvia()
	<-l.Fatto()
	if e := l.Stato().Esito; e.Testo != "NON AVVIATO" || !strings.Contains(e.Sotto, "sta già lavorando un altro Polaris") {
		t.Errorf("%+v", e)
	}
	if n := len(p.suMEGA()); n != 1 {
		t.Errorf("su MEGA %v", p.suMEGA())
	}
	libera()

	// Un caricamento non avviato non cancella il rapporto di quello di prima.
	p.carica("COMPLETATO")
	prima, _ := os.ReadFile(filepath.Join(p.dir, formato.NomeRapportoMEGA))
	scriviFile(t, p.dir, "nuovo.txt", "x")
	p.f.Inietta("Quota", 1, gomega.EACCESS)
	e := p.carica("NON AVVIATO")
	if e.Sotto != "Non riesco a sapere quanto spazio c'è su MEGA: MEGA nega l'accesso a questo elemento." {
		t.Errorf("%q", e.Sotto)
	}
	if dopo, _ := os.ReadFile(filepath.Join(p.dir, formato.NomeRapportoMEGA)); string(dopo) != string(prima) {
		t.Error("il rapporto di prima è cambiato")
	}
}

// Un caricamento fermato fra l'arrivo di un file e la rinomina di quello di prima si finisce al giro dopo.
func TestRinomineRimaste(t *testing.T) {
	dir := nuovaCopia(t, diUtente)
	p := nuovaProva(t, dir)
	p.carica("COMPLETATO")
	base := "STARNET Vega/" + nomeCopia + "/C/Users/Mario/"
	p.metti(base+"a.txt", "la versione di prima", giornoCopia)         // di un altro contenuto
	p.metti(base+"Foto/b.jpg", "una foto", giornoCopia.Add(time.Hour)) // un doppione: la conferma si era persa
	voluti := attesi("STARNET Vega", dir)
	voluti[base+"a (precedente 2026-11-30 10.00).txt"] = "la versione di prima"
	voluti[base+"Foto/b.jpg (doppio)"] = "una foto"
	e := p.carica("COMPLETATO (con note)")
	p.uguali(voluti)
	if !slices.Equal(e.Note, []string{
		"Su MEGA c'è un file doppio con lo stesso nome nella stessa cartella: succede quando una conferma si perde. Dal sito di " +
			"MEGA si può cancellare il doppione, dopo aver controllato qual è quello giusto.",
		"1 file su MEGA c'era già con un contenuto diverso: la versione di prima è rimasta, rinominata con «(precedente …)».",
	}) || e.Caricati.File != 0 {
		t.Errorf("%+v", e)
	}

	// Se la rinomina non riesce la versione di prima non è un doppione da cancellare.
	p.metti(base+"a.txt", "un'altra ancora", giornoCopia)
	p.f.Inietta("Rinomina", 1, gomega.EACCESS)
	e = p.carica("COMPLETATO (con note)")
	if len(e.Note) != 2 || !strings.HasPrefix(e.Note[0], "Su MEGA c'è un file doppio ") || e.Note[1] != "Su MEGA alcuni file "+
		"compaiono due volte con lo stesso nome: la versione nuova è arrivata, ma non sono riuscito a rinominare quella di prima "+
		"(MEGA nega l'accesso a questo elemento)." {
		t.Errorf("%q", e.Note)
	}
}

// Le cartelle che una conferma persa ha fatto doppie valgono come una.
func TestCartelleDoppie(t *testing.T) {
	dir := nuovaCopia(t, diUtente)
	p := nuovaProva(t, dir)
	p.metti("STARNET Vega/"+nomeCopia+"/C/vuoto.txt", "", giornoCopia)
	r, _ := p.f.Radice(ctx)
	vega, _ := p.f.Figli(ctx, r)
	doppia, _ := p.f.CreaCartella(ctx, vega[0], nomeCopia)
	c, _ := p.f.CreaCartella(ctx, doppia, "C")
	n, _ := manda(p.f, c, "Users/Mario/a.txt", []byte("ciao")) // un nome solo: su MEGA si può
	p.f.CreaCartella(ctx, c, "Users")
	manda(p.f, doppia, "Rapporto a parte.txt", []byte("dell'utente"))
	e := p.carica("COMPLETATO")
	if e.GiaPresenti.File != 1 || e.Caricati.File != 4 || e.Cartelle != 2 {
		t.Errorf("%+v", e)
	}
	if c, err := p.f.Figli(ctx, r); err != nil || len(c) != 1 || p.f.nodi[n.ID] == nil {
		t.Errorf("in cima %v %v", c, err)
	}
}

func TestCartellaNonCreata(t *testing.T) {
	p := nuovaProva(t, nuovaCopia(t, diUtente))
	p.f.Prima = func(op, nome string) error {
		if op == "CreaCartella" && nome == "Mario" {
			return gomega.EACCESS
		}
		return nil
	}
	e := p.carica("COMPLETATO CON ERRORI")
	const manca = "su MEGA manca la cartella che deve contenerlo"
	if !slices.Equal(e.Problemi, []ProblemaMEGA{
		{"C/Users/Mario", "non sono riuscito a creare la cartella su MEGA: MEGA nega l'accesso a questo elemento"},
		{"C/Users/Mario/Foto/b.jpg", manca}, {"C/Users/Mario/a.txt", manca}}) || e.Caricati.File != 3 || e.NonCaricati.File != 2 {
		t.Errorf("%+v", e)
	}
	if slices.Contains(p.o.pause, pausaTraGiri) {
		t.Error("i file senza cartella si riprovano")
	}

	p = nuovaProva(t, nuovaCopia(t, diUtente))
	p.f.Prima = func(op, nome string) error {
		if op == "CreaCartella" && nome == nomeCopia {
			return gomega.EACCESS
		}
		return nil
	}
	e = p.carica("NON AVVIATO")
	if e.Sotto != "Non riesco a creare la cartella "+nomeCopia+" su MEGA: MEGA nega l'accesso a questo elemento." {
		t.Errorf("%q", e.Sotto)
	}
}

// Dalla copia non partono i collegamenti; il diario e il rapporto che non si scrivono non fermano il caricamento.
func TestPennaStrana(t *testing.T) {
	dir := nuovaCopia(t, map[string]string{"a.txt": "ciao"})
	fuori := t.TempDir()
	scriviFile(t, fuori, "segreto.txt", "non è della copia")
	if err := os.Symlink(fuori, filepath.Join(dir, "collegamento")); err != nil {
		t.Skip(err)
	}
	for _, n := range []string{formato.NomeStatoMEGA, formato.NomeRapportoMEGA, formato.NomeBlocco} {
		scriviFile(t, dir, n+"/occupato", "") // una cartella al posto del file
	}
	scriviFile(t, dir, "C/"+formato.NomeRapportoMEGA, "dell'utente")
	p := nuovaProva(t, dir)
	l := p.avvia()
	<-l.Fatto()
	s := l.Stato()
	if p.suMEGA()["STARNET Vega/"+nomeCopia+"/C/"+formato.NomeRapportoMEGA] != "dell'utente" {
		t.Error("manca il file dell'utente con il nome del rapporto")
	}
	if e := s.Esito; e.Testo != "COMPLETATO (con note)" || len(e.Note) != 1 || e.Rapporto != "" ||
		!strings.HasPrefix(e.Note[0], "Non sono riuscito ad aggiornare sulla penna l'elenco dei file già caricati (") ||
		!strings.HasSuffix(e.Note[0], "): la prossima volta Polaris li riconoscerà da nome e dimensione.") {
		t.Errorf("%+v", e)
	}
	if !strings.HasPrefix(s.Errore, "Non sono riuscito a scrivere il rapporto del caricamento sulla penna: ") {
		t.Errorf("errore %q", s.Errore)
	}
	for percorso := range p.suMEGA() {
		if strings.Contains(percorso, "collegamento") || strings.Contains(percorso, "segreto") {
			t.Errorf("su MEGA c'è %s", percorso)
		}
	}
}

// Quello che si vede mentre va: i messaggi delle attese, il file in corso, la velocità, il PC sveglio e la copia segnata.
func TestStato(t *testing.T) {
	file := maps.Clone(diUtente)
	file["C/Users/Mario/a.txt"] = strings.Repeat("ciao", 10) // da solo, nei 6 secondi delle attese, fa più di 1 byte al secondo
	p := nuovaProva(t, nuovaCopia(t, file))
	guasti := []error{errRete, gomega.EAGAIN}
	var visti []string
	p.f.Prima = func(op, nome string) error {
		if op == "Apri" && nome == "a.txt" && len(guasti) > 0 {
			err := guasti[0]
			guasti = guasti[1:]
			return err
		}
		if op == "Chiudi" && nome == "a.txt" {
			s := p.stato()
			visti = append(visti, s.Fase, s.Messaggio)
			if a := s.Avanzamento; a.Corrente == "" || a.Fase != "caricamento" || a.Velocita <= 0 || a.FileTotali != 5 {
				t.Errorf("avanzamento %+v", a)
			}
			b, _ := os.ReadFile(filepath.Join(p.dir, formato.NomeBlocco))
			if !strings.Contains(string(b), `"lavoro": "mega"`) {
				t.Errorf("blocco %s", b)
			}
		}
		return nil
	}
	p.pausa = func(c context.Context, d time.Duration) error {
		visti = append(visti, p.stato().Messaggio, d.String())
		return p.o.Pausa(c, d)
	}
	p.carica("COMPLETATO")
	if !slices.Equal(visti, []string{
		"La rete non risponde: aspetto e riprovo. Questo PC non è collegato a Internet.", "2s",
		"MEGA è occupato: aspetto e riprovo.", "4s", "caricamento", ""}) {
		t.Errorf("visti %q", visti)
	}
	if p.sveglio != 0 || p.sveglie != 1 {
		t.Errorf("PC tenuto sveglio %d volte, ancora %d", p.sveglie, p.sveglio)
	}
	if s := p.stato(); s.Messaggio != "" || s.Avanzamento.Velocita != s.Esito.Velocita {
		t.Errorf("alla fine %+v", s)
	}
}

// Il traffico dell'account finito non è lo spazio finito: i file sono arrivati, solo non si possono rileggere.
func TestTraffico(t *testing.T) {
	p := nuovaProva(t, nuovaCopia(t, diUtente))
	p.f.Prima = func(op, nome string) error {
		if op == "Scarica" && !nomeDiProva.MatchString(nome) {
			return gomega.EOVERQUOTA
		}
		return nil
	}
	e := p.carica("COMPLETATO (con note)")
	if e.Campione != "non completata: l'account ha finito il traffico per scaricare da MEGA" || len(e.Note) != 1 {
		t.Errorf("%q %q", e.Campione, e.Note)
	}
}

// Un file arrivato rovinato non resta al suo posto: «Riprova» lo rimanda, non lo prende per buono perché «c'è già».
func TestRovinati(t *testing.T) {
	const base = "STARNET Vega/" + nomeCopia + "/"
	solo := []ProblemaMEGA{{"0.txt", "riletto da MEGA è diverso dall'originale"}}
	for nome, c := range map[string]struct {
		rovinati []string
		guasto   func(op, nome string) error // dopo il primo rovinato
		diario   bool
		esito    string
		campione string
		problemi []ProblemaMEGA
	}{
		"uno": {[]string{"0.txt"}, nil, true, "COMPLETATO CON ERRORI",
			"NON riuscita: 0.txt riletto da MEGA è diverso dall'originale", solo},
		"tutti quelli riletti": {[]string{"0.txt", "2.txt", formato.NomeManifesto}, nil, true, "COMPLETATO CON ERRORI",
			"NON riuscita: 3 file riletti da MEGA sono diversi dagli originali",
			append(slices.Clone(solo), ProblemaMEGA{"2.txt", solo[0].Motivo}, ProblemaMEGA{formato.NomeManifesto, solo[0].Motivo})},
		"uno e gli altri non si rileggono": {[]string{"0.txt"}, func(op, nome string) error {
			if op == "Scarica" && nome != "0.txt" {
				return gomega.EACCESS
			}
			return nil
		}, true, "COMPLETATO CON ERRORI", "NON riuscita: 0.txt riletto da MEGA è diverso dall'originale", solo},
		"uno e la rete se ne va": {[]string{"0.txt"}, func(op, nome string) error {
			if op == "Rinomina" {
				return errRete
			}
			return nil
		}, true, "INTERROTTO", "interrotta", solo},
		"uno senza diario": {[]string{"0.txt"}, nil, false, "COMPLETATO CON ERRORI",
			"NON riuscita: 0.txt riletto da MEGA è diverso dall'originale", solo},
	} {
		t.Run(nome, func(t *testing.T) {
			p := nuovaProva(t, nuovaCopia(t, map[string]string{"0.txt": "zero", "1.txt": "uno", "2.txt": "due"}))
			if !c.diario {
				os.Mkdir(filepath.Join(p.dir, formato.NomeStatoMEGA), 0o777)
			}
			primo := false
			p.f.Prima = func(op, nome string) error {
				if op == "Scarica" && slices.Contains(c.rovinati, nome) {
					primo = true
					p.f.mu.Lock()
					defer p.f.mu.Unlock()
					for _, n := range p.f.nodi {
						if n.Nome == nome {
							n.dati[0] ^= 1
						}
					}
				}
				if primo && c.guasto != nil {
					return c.guasto(op, nome)
				}
				return nil
			}
			e := p.carica(c.esito)
			if e.Campione != c.campione || !slices.Equal(e.Problemi, c.problemi) || int(e.NonCaricati.File) != len(c.rovinati) {
				t.Errorf("campione %q, %+v", e.Campione, e)
			}
			if slices.ContainsFunc(e.Note, func(n string) bool { return strings.Contains(n, "a campione") }) {
				t.Errorf("note %q", e.Note)
			}

			p.f.Prima = nil
			seconda := "COMPLETATO"
			if !c.diario || c.esito == "INTERROTTO" { // la nota del diario, o quella del file rinominato adesso
				seconda += " (con note)"
			}
			e = p.carica(seconda)
			if int(e.Caricati.File) != len(c.rovinati) {
				t.Errorf("«Riprova» ha caricato %+v", e)
			}
			mega, rovinati := p.suMEGA(), 0
			for rel, testo := range attesi("STARNET Vega", p.dir) {
				if mega[rel] != testo {
					t.Errorf("%s su MEGA è %q", rel, mega[rel])
				}
				delete(mega, rel)
			}
			for rel := range mega {
				if strings.HasPrefix(rel, base) && strings.Contains(rel, " (precedente ") {
					rovinati++
				}
			}
			if rovinati != len(c.rovinati) || rovinati != len(mega) {
				t.Errorf("oltre alla copia su MEGA c'è %q", mega)
			}
		})
	}
}

func TestFineRovinata(t *testing.T) {
	// MEGA dice che il file riletto non è integro: è rovinato, non «non completato».
	p := nuovaProva(t, nuovaCopia(t, diUtente))
	p.f.Prima = func(op, nome string) error {
		if op == "Scarica" && nome == "b.jpg" {
			return gomega.EMACMISMATCH
		}
		return nil
	}
	e := p.carica("COMPLETATO CON ERRORI")
	if e.Campione != "NON riuscita: C/Users/Mario/Foto/b.jpg riletto da MEGA è diverso dall'originale" {
		t.Errorf("%q", e.Campione)
	}

	// Un file che sparisce, o cambia dimensione, prima del controllo.
	p = nuovaProva(t, nuovaCopia(t, diUtente))
	p.f.Prima = func(op, nome string) error {
		if op == "Figli" && p.stato().Fase == "controllo" {
			p.f.mu.Lock()
			defer p.f.mu.Unlock()
			for id, n := range p.f.nodi {
				if n.Nome == "a.txt" {
					delete(p.f.nodi, id)
				}
				if n.Nome == "b.jpg" {
					n.Byte = 1
				}
			}
		}
		return nil
	}
	e = p.carica("COMPLETATO CON ERRORI")
	if !slices.Equal(e.Problemi, []ProblemaMEGA{{"C/Users/Mario/Foto/b.jpg", "non risulta su MEGA"}, {"C/Users/Mario/a.txt",
		"non risulta su MEGA"}}) || e.Controllo != "2 file non risultano su MEGA" || e.Caricati.File != 3 {
		t.Errorf("%+v", e)
	}

	// La cartella della copia tolta da MEGA mentre si controlla.
	p = nuovaProva(t, nuovaCopia(t, diUtente))
	p.f.Prima = func(op, nome string) error {
		if op == "Figli" && nome == "Foto" && p.stato().Fase == "controllo" {
			return gomega.ENOENT
		}
		return nil
	}
	e = p.carica("COMPLETATO CON ERRORI")
	if !slices.Equal(e.Problemi, []ProblemaMEGA{{"STARNET Vega/" + nomeCopia, "MEGA non trova più l'elemento richiesto"}}) ||
		e.Titolo != "Caricamento finito, con problemi" || e.Sotto != "I file sono nella cartella STARNET Vega › "+nomeCopia+
		", ma qualcosa non è andato come doveva: l'elenco è qui sotto." {
		t.Errorf("%+v", e)
	}
}

func TestCampioneGrande(t *testing.T) {
	dir := nuovaCopia(t, nil)
	os.Remove(filepath.Join(dir, formato.NomeManifesto))
	scriviFile(t, dir, formato.NomeRapporto, rapportoCopia("PC-PROVA")+strings.Repeat("x", 8<<20))
	e := nuovaProva(t, dir).carica("COMPLETATO")
	if e.Campione != "non fatta: tra i file caricati non ce n'erano di abbastanza piccoli da riscaricare" ||
		e.Sotto != "L'unico file della copia è su MEGA, nella cartella STARNET Vega › "+nomeCopia+"." {
		t.Errorf("%q %q", e.Campione, e.Sotto)
	}
}

// Fermato prima di sapere che cosa c'è su MEGA, non dà numeri a caso.
func TestFermaSubito(t *testing.T) {
	p := nuovaProva(t, nuovaCopia(t, diUtente))
	p.f.Prima = func(op, nome string) error {
		if op == "Radice" {
			return gomega.ESID
		}
		return nil
	}
	e := p.carica("INTERROTTO")
	if e.Causa != "sessione" || e.Sotto != "La sessione con MEGA si è chiusa: accedi di nuovo e riprendi. Non ho caricato nulla." {
		t.Errorf("%+v", e)
	}
	// E un errore che non è di quelli noti si dice com'è.
	p.f.Prima = func(op, nome string) error {
		if op == "Radice" {
			return gomega.EACCESS
		}
		return nil
	}
	if e := p.carica("NON AVVIATO"); e.Sotto != "MEGA nega l'accesso a questo elemento. Non ho caricato nulla." {
		t.Errorf("%q", e.Sotto)
	}
}

func TestRapporto(t *testing.T) {
	dir := nuovaCopia(t, diUtente)
	p := nuovaProva(t, dir)
	p.f.totale = 1e9
	giorno := time.Date(2026, 11, 30, 10, 15, 0, 0, time.Local)
	p.metti("STARNET Vega/"+nomeCopia+"/C/Users/Mario/a.txt", "tutt'altro", giorno)
	occupato := 0
	p.f.Prima = func(op, nome string) error {
		if op == "Apri" && nome == "b.jpg" {
			if occupato++; occupato < 3 {
				return gomega.EAGAIN // due attese, 6 s in tutto: servono alla velocità e alla durata
			}
			return gomega.EACCESS
		}
		return nil
	}
	p.carica("COMPLETATO CON ERRORI")
	b, _ := os.ReadFile(filepath.Join(dir, formato.NomeRapportoMEGA))
	testo := strings.ReplaceAll(string(b), dir, "E:\\"+nomeCopia)
	if s := p.stato().Esito.Secondi; s != 16 {
		t.Errorf("durata %d s", s)
	}
	var copiati int64
	for rel, c := range attesi("", dir) {
		if !strings.HasSuffix(rel, "b.jpg") {
			copiati += int64(len(c))
		}
	}
	righe := []string{
		"\uFEFFSTARNET Polaris prova - Caricamento su MEGA",
		"===========================================",
		"",
		"Esito: COMPLETATO CON ERRORI",
		"Caricamento finito, ma 1 file non è su MEGA. 4 file su 5 sono nella cartella STARNET Vega › " + nomeCopia +
			". Qui sotto c'è l'elenco di quelli rimasti fuori, con il motivo.",
		"",
		"Copia: E:\\" + nomeCopia,
		"Account MEGA: prova@example.com",
		"Cartella su MEGA: Cloud Drive/STARNET Vega/" + nomeCopia,
		"Inizio: 22/12/2026 09:00   Fine: 22/12/2026 09:00   Durata: 16 s",
		"Velocità media: " + formato.Dimensione(copiati/16) + "/s",
		"Spazio su MEGA: " + formato.Dimensione(copiati+10) + " occupati su 1,0 GB",
		"",
		"CONTI",
		"  File nella copia ........................ 5  (" + formato.Dimensione(copiati+8) + ")",
		"    caricati adesso ....................... 4  (" + formato.Dimensione(copiati) + ")",
		"    già presenti su MEGA .................. 0  (0 B)",
		"    non caricati .......................... 1  (8 B)",
		"  Cartelle create su MEGA ................. 1",
		"  Versioni precedenti rinominate .......... 1",
		"",
		"CONTROLLI",
		"  Prova di andata e ritorno: riuscita: un file di prova è andato su MEGA, è tornato indietro identico ed è stato tolto",
		"  Controllo finale: 4 file presenti su MEGA con la dimensione giusta",
		"  Verifica a campione: riuscita: 3 file riscaricati da MEGA e identici all'originale",
		"",
		"NOTE",
		"  - 1 file su MEGA c'era già con un contenuto diverso: la versione di prima è rimasta, rinominata con «(precedente …)».",
		"",
		"FILE E CARTELLE CON PROBLEMI (1)",
		"  C/Users/Mario/Foto/b.jpg",
		"      MEGA nega l'accesso a questo elemento",
		"",
		"DA SAPERE",
		"  - I file viaggiano e restano su MEGA cifrati con la chiave dell'account, come quelli caricati dai programmi di MEGA.",
		"  - Su MEGA i file portano la data del caricamento, non quella originale: la data originale resta nella copia sulla penna.",
		"  - Insieme alla copia vengono caricati il suo rapporto e, se c'è, il file con le impronte (Verifica_SalvaDati): serve a",
		"    controllare i file dopo averli riscaricati.",
		"  - Polaris non cancella nulla su MEGA: se un file c'era già con un altro contenuto, la versione di prima resta, rinominata.",
		"",
	}
	if voluto := strings.Join(righe, "\r\n"); testo != voluto {
		t.Errorf("rapporto\n%s\nvoluto\n%s", testo, voluto)
	}

	// Interrotto prima dei controlli.
	p = nuovaProva(t, dir)
	p.f.Prima = func(op, nome string) error {
		if op == "Apri" && !nomeDiProva.MatchString(nome) {
			return gomega.ESID
		}
		return nil
	}
	p.carica("INTERROTTO")
	b, _ = os.ReadFile(filepath.Join(dir, formato.NomeRapportoMEGA))
	for _, v := range []string{"Esito: INTERROTTO\r\nCaricamento interrotto. La sessione con MEGA si è chiusa: accedi di nuovo e " +
		"riprendi. Su MEGA restano 0 file di 5, nella cartella STARNET Vega › " + nomeCopia + ". «Riprendi» carica solo quello che manca.\r\n",
		"  Controllo finale: non fatto\r\n  Verifica a campione: non fatto\r\n\r\nIl caricamento si è fermato prima di arrivare a 5 " +
			"file: «Riprendi» riparte da lì.\r\n\r\nDA SAPERE\r\n"} {
		if !strings.Contains(string(b), v) {
			t.Errorf("manca %q in\n%s", v, b)
		}
	}
}

func TestTantiProblemi(t *testing.T) {
	file := map[string]string{}
	for i := range 205 {
		file[fmt.Sprintf("%03d.txt", i)] = "x"
	}
	p := nuovaProva(t, nuovaCopia(t, file))
	p.f.Prima = func(op, nome string) error {
		if op == "Apri" && len(nome) == 7 {
			return gomega.EACCESS
		}
		return nil
	}
	e := p.carica("COMPLETATO CON ERRORI")
	b, _ := os.ReadFile(e.Rapporto)
	if len(e.Problemi) != 200 || e.AltriProb != 5 || !strings.Contains(string(b), "FILE E CARTELLE CON PROBLEMI (205)") ||
		!strings.Contains(string(b), "  204.txt\r\n") {
		t.Errorf("%d problemi, altri %d", len(e.Problemi), e.AltriProb)
	}
}
