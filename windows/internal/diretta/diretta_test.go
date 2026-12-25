package diretta

import (
	"context"
	"errors"
	"net"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"lanterna/internal/scan"
	"lanterna/internal/survey"
	"lanterna/internal/winapi"
	"lanterna/internal/wlan"
)

// finta è una scheda che fa quello che le si dice.
type finta struct {
	mu        sync.Mutex
	link      survey.Link
	err       error
	gw        string
	reti      []survey.Seen
	contatori wlan.Contatori
	senza     error // errore dei contatori
	cadute    int
	cerca     chan struct{} // se c'è, la ricerca finisce quando si chiude
	cercaErr  error
	ricerche  int
	insieme   int32  // ricerche in corso nello stesso momento
	mentre    func() // succede mentre si legge il collegamento
	troppe    bool
	gwLetti   int
	chiusa    bool
}

func (r *finta) fai(f func()) { r.mu.Lock(); defer r.mu.Unlock(); f() }
func (r *finta) Link() (survey.Link, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.mentre != nil {
		r.mentre()
	}
	return r.link, r.err
}
func (r *finta) Scan(ctx context.Context) error {
	if atomic.AddInt32(&r.insieme, 1) > 1 {
		r.fai(func() { r.troppe = true })
	}
	defer atomic.AddInt32(&r.insieme, -1)
	r.mu.Lock()
	r.ricerche++
	c, err := r.cerca, r.cercaErr
	r.mu.Unlock()
	if c != nil {
		select {
		case <-c:
		case <-ctx.Done():
		}
	}
	return err
}
func (r *finta) Networks() ([]survey.Seen, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]survey.Seen{}, r.reti...), nil
}
func (r *finta) Gateway() string { r.mu.Lock(); defer r.mu.Unlock(); r.gwLetti++; return r.gw }
func (r *finta) Close()          { r.fai(func() { r.chiusa = true }) }
func (r *finta) Pinger() (winapi.Pinger, error) {
	return nil, errors.New("le prove hanno il loro")
}
func (r *finta) Contatori() (wlan.Contatori, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.contatori, r.senza
}
func (r *finta) Cadute() int { r.mu.Lock(); defer r.mu.Unlock(); n := r.cadute; r.cadute = 0; return n }

// eco risponde in 3 ms, tranne agli indirizzi muti.
type eco struct {
	mu   sync.Mutex
	muti map[string]bool
	a    map[string]int
}

func (e *eco) Echo(ip net.IP, _, _ int, _ bool, attesa time.Duration) winapi.EchoResult {
	e.mu.Lock()
	e.a[ip.String()]++
	muto := e.muti[ip.String()]
	e.mu.Unlock()
	if muto {
		time.Sleep(attesa)
		return winapi.EchoResult{Status: winapi.EchoTimeout}
	}
	return winapi.EchoResult{Status: winapi.EchoOK, From: ip, RTT: 3 * time.Millisecond}
}
func (e *eco) Close() {}
func (e *eco) quanti(ip string) int {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.a[ip]
}

const A, B = "aa:bb:cc:00:00:10", "aa:bb:cc:00:00:20"

func su(bssid string, dbm int) survey.Link {
	q := 80
	return survey.Link{SSID: "Casa", BSSID: bssid, RssiDbm: &dbm, Quality: &q, RxKbps: 433300, TxKbps: 390000, Phy: "802.11ac", Channel: 36}
}
func rete(nome, bssid string, eta int64) survey.Seen {
	return survey.Seen{Bss: scan.Bss{SSID: nome, BSSID: bssid, RssiDbm: -70, Channel: 36, Band: "5"}, AgeMs: eta}
}

var veloce = ritmo{lettura: 10 * time.Millisecond, ping: 2 * time.Millisecond, attesa: 15 * time.Millisecond, occhi: time.Minute, massimo: time.Minute, cerca: 1000, elenco: 5}

func parte(t *testing.T, r *finta, q ritmo) (*Lavoro, *eco) {
	t.Helper()
	e := &eco{muti: map[string]bool{}, a: map[string]int{}}
	l := avvia(r, func() (winapi.Pinger, error) { return e, nil }, q)
	t.Cleanup(func() { l.Ferma("fine della prova"); l.Aspetta() })
	return l, e
}

// quando aspetta che una condizione sia vera sullo stato del lavoro.
func quando(t *testing.T, l *Lavoro, che string, f func(Stato) bool) Stato {
	t.Helper()
	for fine := time.Now().Add(5 * time.Second); time.Now().Before(fine); time.Sleep(2 * time.Millisecond) {
		if s := l.Stato(0); f(s) {
			return s
		}
	}
	t.Fatalf("mai successo: %s. Stato: %+v", che, l.Stato(0))
	return Stato{}
}
func ultima(s Stato) Lettura {
	if len(s.Letture) == 0 {
		return Lettura{}
	}
	return s.Letture[len(s.Letture)-1]
}

func TestLetture(t *testing.T) {
	r := &finta{link: su(A, -53), gw: "192.168.1.1", contatori: wlan.Contatori{Trasmessi: 100, Ripetuti: 7}, cadute: 1}
	l, e := parte(t, r, veloce)
	s := quando(t, l, "cinque letture", func(s Stato) bool { return len(s.Letture) >= 5 })
	for i, q := range s.Letture {
		if q.N != i+1 || !q.Collegato || q.Quando == 0 {
			t.Fatalf("lettura %d: %+v", i, q)
		}
	}
	q := s.Letture[0]
	if q.SSID != "Casa" || q.BSSID != A || *q.RssiDbm != -53 || *q.Qualita != 80 || q.RxMbps != 433 || q.TxMbps != 390 || q.Canale != 36 || q.Banda != "5" || q.Phy != "802.11ac" {
		t.Errorf("collegamento: %+v", q)
	}
	if *q.Trasmessi != 100 || *q.Ripetuti != 7 || q.Cadute != 1 || s.Letture[1].Cadute != 0 {
		t.Errorf("contatori e cadute: %+v, poi %d", q, s.Letture[1].Cadute)
	}
	if !s.Attiva || s.Motivo != "" {
		t.Errorf("attiva: %+v", s)
	}
	if s.Inizio == 0 || s.Inizio > q.Quando || time.Since(time.UnixMilli(s.Inizio)) > time.Minute {
		t.Errorf("partita a %d, prima lettura a %d", s.Inizio, q.Quando)
	}
	// Solo quelle nuove.
	if n := l.Stato(s.Letture[3].N).Letture; len(n) == 0 || n[0].N != 5 {
		t.Errorf("dopo la 4: %+v", n)
	}
	if n := l.Stato(1 << 30).Letture; n == nil || len(n) != 0 {
		t.Errorf("nessuna lettura nuova deve essere una lista vuota: %v", n)
	}
	s = quando(t, l, "risposte del router", func(s Stato) bool { return len(ultima(s).Ping) > 0 })
	for _, p := range ultima(s).Ping {
		if p == nil || *p != 3 {
			t.Errorf("risposta del router: %v", p)
		}
	}
	if e.quanti("192.168.1.1") == 0 {
		t.Error("nessun ping al router")
	}
}

func TestAlMassimoTrecento(t *testing.T) {
	q := veloce
	q.lettura = 200 * time.Microsecond
	l, _ := parte(t, &finta{link: su(A, -53)}, q)
	s := quando(t, l, "350 letture", func(s Stato) bool { return ultima(s).N >= 350 })
	if len(s.Letture) != quante || s.Letture[0].N != ultima(s).N-quante+1 {
		t.Errorf("tenute %d, dalla %d alla %d", len(s.Letture), s.Letture[0].N, ultima(s).N)
	}
}

func TestScollegataERicollegata(t *testing.T) {
	r := &finta{err: survey.ErrNotConnected, gw: ""}
	l, e := parte(t, r, veloce)
	s := quando(t, l, "tre letture da scollegata", func(s Stato) bool { return len(s.Letture) >= 3 })
	if q := ultima(s); q.Collegato || q.Errore != "" || len(q.Ping) != 0 || q.PingNo != "" || q.Trasmessi != nil {
		t.Errorf("scollegata: %+v", q)
	}
	// Si collega, e l'indirizzo del router arriva dopo un po': i ping partono da soli.
	r.fai(func() { r.err, r.link = nil, su(A, -60) })
	s = quando(t, l, "collegata senza router", func(s Stato) bool { return ultima(s).Collegato })
	if q := ultima(s); !strings.Contains(q.PingNo, "gateway") {
		t.Errorf("senza router: %+v", q)
	}
	r.fai(func() { r.gw = "192.168.1.1" })
	quando(t, l, "ping al router", func(s Stato) bool { return len(ultima(s).Ping) > 0 && ultima(s).PingNo == "" })
	// Un altro access point della stessa rete: i ping continuano, senza ricominciare.
	r.fai(func() { r.link = su(B, -50) })
	quando(t, l, "l'altro access point", func(s Stato) bool { return ultima(s).BSSID == B && len(ultima(s).Ping) > 0 })
	// Un'altra rete, con un altro router. Le prove verso quello di prima, ancora
	// in viaggio, restano senza risposta: non sono perdite della rete nuova.
	e.mu.Lock()
	e.muti["192.168.1.1"] = true
	e.mu.Unlock()
	quando(t, l, "il primo router tace", func(s Stato) bool { return len(ultima(s).Ping) > 0 && ultima(s).Ping[0] == nil })
	r.fai(func() { r.link.SSID, r.gw = "Ufficio", "10.0.0.1" })
	s = quando(t, l, "ping all'altro router", func(s Stato) bool { return ultima(s).SSID == "Ufficio" && len(ultima(s).Ping) > 0 })
	n := e.quanti("192.168.1.1")
	s = quando(t, l, "altre quattro letture", func(x Stato) bool { return ultima(x).N >= ultima(s).N+4 })
	if m := e.quanti("192.168.1.1"); m > n+5 {
		t.Errorf("il router di prima riceve ancora ping: %d, poi %d", n, m)
	}
	for _, q := range s.Letture {
		for _, p := range q.Ping {
			if q.SSID == "Ufficio" && p == nil {
				t.Fatalf("la lettura %d conta come persa una prova verso il router di prima", q.N)
			}
		}
	}
	r.fai(func() { r.err = survey.ErrNotConnected })
	s = quando(t, l, "scollegata di nuovo", func(s Stato) bool { return !ultima(s).Collegato })
	time.Sleep(40 * time.Millisecond)
	if q := ultima(l.Stato(0)); len(q.Ping) != 0 {
		t.Errorf("da scollegata arrivano ancora esiti di ping: %+v", q)
	}
}

func TestRouterDaNonMisurare(t *testing.T) {
	r := &finta{link: su(A, -53), gw: "93.184.216.34"}
	l, e := parte(t, r, veloce)
	s := quando(t, l, "quattro letture", func(s Stato) bool { return len(s.Letture) >= 4 })
	if q := ultima(s); !strings.Contains(q.PingNo, "indirizzo pubblico") || len(q.Ping) != 0 || e.quanti("93.184.216.34") != 0 {
		t.Errorf("un router con indirizzo pubblico non si misura: %+v, ping %d", q, e.quanti("93.184.216.34"))
	}
	// Se il ping non si può proprio fare, il motivo è scritto e la lettura continua.
	l2 := avvia(&finta{link: su(A, -53), gw: "192.168.1.1"}, func() (winapi.Pinger, error) { return nil, errors.New("icmp spento") }, veloce)
	defer func() { l2.Ferma(""); l2.Aspetta() }()
	quando(t, l2, "ping impossibile", func(s Stato) bool { return strings.Contains(ultima(s).PingNo, "icmp spento") })
}

func TestProvePerse(t *testing.T) {
	r := &finta{link: su(A, -53), gw: "192.168.1.1"}
	l, e := parte(t, r, veloce)
	e.mu.Lock()
	e.muti["192.168.1.1"] = true
	e.mu.Unlock()
	s := quando(t, l, "prove perse", func(s Stato) bool { return len(ultima(s).Ping) > 0 && ultima(s).Ping[0] == nil })
	if q := ultima(s); q.PingNo != "" {
		t.Errorf("un router muto è una perdita, non un motivo: %+v", q)
	}
}

func TestElencoDelleReti(t *testing.T) {
	fine := make(chan struct{})
	r := &finta{link: su(A, -53), reti: []survey.Seen{rete("Casa", A, 100), rete("Vicino", "11:22:33:44:55:66", 40)}, cerca: fine}
	l, _ := parte(t, r, veloce)
	// La prima ricerca parte con la lettura; finché dura, in elenco c'è solo il proprio access point e le letture sono segnate.
	s := quando(t, l, "letture durante la ricerca", func(s Stato) bool { return len(s.Letture) >= 8 })
	if !ultima(s).Cerca || len(s.Reti) != 1 || s.Reti[0].BSSID != A || s.Cercato != 0 {
		t.Errorf("durante la ricerca: cerca %v, reti %v, cercato %d", ultima(s).Cerca, s.Reti, s.Cercato)
	}
	if l.Cerca() {
		t.Error("due ricerche insieme")
	}
	close(fine)
	s = quando(t, l, "elenco dopo la ricerca", func(s Stato) bool { return len(s.Reti) == 2 && !ultima(s).Cerca })
	if s.Cercato == 0 {
		t.Error("manca quando è finita la ricerca")
	}
	// Il vicino spegne il suo Wi-Fi: Windows lo tiene ancora in elenco, ma non lo sente dall'inizio dell'ultima ricerca.
	r.fai(func() { r.cerca, r.reti[1].AgeMs = nil, 90_000 })
	if !l.Cerca() {
		t.Fatal("la ricerca a richiesta non parte")
	}
	quando(t, l, "il vicino sparito", func(s Stato) bool { return len(s.Reti) == 1 && s.Reti[0].SSID == "Casa" })
	// Una ricerca non riuscita non rende fresco l'elenco.
	r.fai(func() { r.cercaErr = errors.New("scheda occupata") })
	prima := l.Stato(0).Cercato
	time.Sleep(5 * time.Millisecond)
	l.Cerca()
	quando(t, l, "ricerca non riuscita", func(s Stato) bool { l.mu.Lock(); defer l.mu.Unlock(); return !l.cerca })
	if dopo := l.Stato(0).Cercato; dopo != prima {
		t.Errorf("una ricerca fallita non aggiorna l'ora: %d, poi %d", prima, dopo)
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.troppe {
		t.Error("due ricerche nello stesso momento")
	}
}

// Il numero del canale da solo non distingue 2,4 e 6 GHz: la banda è quella scritta nell'elenco delle reti,
// e l'elenco si rilegge appena cambia l'access point, anche durante la prima ricerca.
func TestBandaDelProprioAccessPoint(t *testing.T) {
	sei := func(bssid string) survey.Seen {
		return survey.Seen{Bss: scan.Bss{SSID: "Casa", BSSID: bssid, RssiDbm: -60, Channel: 5, Band: "6"}, AgeMs: 90_000}
	}
	k := su(A, -53)
	k.Channel = 5
	r := &finta{link: k, reti: []survey.Seen{sei(A), rete("Vicino", "11:22:33:44:55:66", 90_000)}, cerca: make(chan struct{})}
	q := veloce
	q.elenco = 1000
	l, _ := parte(t, r, q)
	s := quando(t, l, "la prima lettura", func(s Stato) bool { return len(s.Letture) > 0 })
	if s.Letture[0].Banda != "6" || s.Cercato != 0 || len(s.Reti) != 1 || s.Reti[0].BSSID != A {
		t.Errorf("durante la prima ricerca: banda %q, cercato %d, reti %+v", s.Letture[0].Banda, s.Cercato, s.Reti)
	}
	close(r.cerca)
	quando(t, l, "fine della ricerca", func(s Stato) bool { return s.Cercato != 0 })
	r.fai(func() { r.link.BSSID, r.reti = B, append(r.reti, sei(B)) })
	s = quando(t, l, "l'altro access point", func(s Stato) bool { return ultima(s).BSSID == B })
	for _, x := range s.Letture {
		if x.BSSID == B && x.Banda != "6" {
			t.Fatalf("lettura %d sul nuovo access point: banda %q", x.N, x.Banda)
		}
	}
	if len(s.Reti) != 1 || s.Reti[0].BSSID != B {
		t.Errorf("il nuovo access point deve essere subito in elenco: %+v", s.Reti)
	}
}

// La scheda cade mentre la si legge: il collegamento dice già che non c'è, e l'avviso di Windows arriva con la
// lettura dopo. Al contrario la stessa caduta si conterebbe due volte.
func TestCadutaDuranteLaLettura(t *testing.T) {
	r := &finta{link: su(A, -53)}
	r.mentre = func() { r.cadute, r.mentre = 1, nil }
	if q := leggi(r, 1); !q.Collegato || q.Cadute != 0 {
		t.Errorf("collegata, e insieme caduta: %+v", q)
	}
	r.err = survey.ErrNotConnected
	if q := leggi(r, 2); q.Collegato || q.Cadute != 1 {
		t.Errorf("dopo: %+v", q)
	}
}

func TestCercaDaSolaOgniTanto(t *testing.T) {
	q := veloce
	q.cerca = 4
	r := &finta{link: su(A, -53)}
	l, _ := parte(t, r, q)
	quando(t, l, "tre ricerche", func(Stato) bool { r.mu.Lock(); defer r.mu.Unlock(); return r.ricerche >= 3 })
}

func TestSiFermaDaSola(t *testing.T) {
	q := veloce
	q.occhi = 300 * time.Millisecond
	r := &finta{link: su(A, -53)}
	l, _ := parte(t, r, q)
	// Finché qualcuno guarda, continua.
	for i := 0; i < 40; i++ {
		time.Sleep(10 * time.Millisecond)
		if s := l.Stato(0); !s.Attiva {
			t.Fatalf("ferma mentre qualcuno guarda: %+v", s.Motivo)
		}
	}
	l.Aspetta()
	if s := l.Stato(0); s.Attiva || s.Scaduta || !strings.Contains(s.Motivo, "nessuno") || len(s.Letture) == 0 {
		t.Errorf("senza nessuno che guarda: %v %v %q, letture %d", s.Attiva, s.Scaduta, s.Motivo, len(s.Letture))
	}
	if !r.chiusa {
		t.Error("la scheda resta aperta")
	}
	if l.Cerca() {
		t.Error("cerca anche da fermo")
	}
	q = veloce
	q.massimo = 30 * time.Millisecond
	l, _ = parte(t, &finta{link: su(A, -53)}, q)
	l.Aspetta()
	if s := l.Stato(0); s.Attiva || !s.Scaduta || !strings.Contains(s.Motivo, "ora") {
		t.Errorf("durata massima: %v %+v", s.Scaduta, s.Motivo)
	}
}

func TestFerma(t *testing.T) {
	r := &finta{link: su(A, -53), gw: "192.168.1.1", cerca: make(chan struct{})}
	l, _ := parte(t, r, veloce)
	quando(t, l, "una lettura", func(s Stato) bool { return len(s.Letture) > 0 })
	l.Ferma("analisi in corso")
	l.Ferma("un altro motivo") // vale il primo
	if s := quando(t, l, "ferma", func(s Stato) bool { return !s.Attiva }); s.Motivo != "analisi in corso" {
		t.Errorf("%+v", s)
	}
	// Windows cerca ancora, e chi misura dopo deve poterlo aspettare.
	select {
	case <-l.fatto:
		t.Error("finita mentre la scheda cerca ancora le reti")
	case <-time.After(30 * time.Millisecond):
	}
	close(r.cerca)
	l.Aspetta()
	if !r.chiusa {
		t.Error("la scheda resta aperta")
	}
}

func TestErroriDiWindows(t *testing.T) {
	r := &finta{err: errors.New("posizione negata")}
	l, _ := parte(t, r, veloce)
	s := quando(t, l, "l'errore nella lettura", func(s Stato) bool { return ultima(s).Errore == "posizione negata" })
	if ultima(s).Collegato {
		t.Error("collegata con un errore")
	}
	// Se continua, la sessione può essere morta: ci si ferma col motivo, e chi guarda può riaprire.
	l.Aspetta()
	if s := l.Stato(0); s.Motivo != "posizione negata" || len(s.Letture) != errori {
		t.Errorf("dopo %d errori: %+v", len(s.Letture), s.Motivo)
	}
	// Un errore ogni tanto non ferma niente.
	r = &finta{link: su(A, -53), senza: errors.New("il driver non li tiene")}
	l, _ = parte(t, r, veloce)
	quando(t, l, "una lettura buona", func(s Stato) bool { return ultima(s).Collegato })
	r.fai(func() { r.err = errors.New("attimo") })
	quando(t, l, "un errore", func(s Stato) bool { return ultima(s).Errore != "" })
	r.fai(func() { r.err = nil })
	s = quando(t, l, "di nuovo buona", func(s Stato) bool { return ultima(s).Collegato })
	if ultima(s).Trasmessi != nil || !s.Attiva {
		t.Errorf("contatori non letti: %+v", ultima(s))
	}
}

// Sul telefono la frequenza c'è sempre: il canale 5 a 5975 MHz è a 6 GHz anche quando l'elenco delle reti è vuoto.
func TestBandaDallaFrequenza(t *testing.T) {
	k := su(A, -60)
	k.Channel, k.FreqMhz = 5, 5975
	if b := leggi(&finta{link: k}, 1).Banda; b != "6" {
		t.Errorf("banda %q", b)
	}
}

// Una ricerca che non parte lascia l'elenco vecchio: la pagina deve poter dire perché.
func TestRicercaNonRiuscita(t *testing.T) {
	r := &finta{link: su(A, -60), gw: "192.168.1.1", cercaErr: errors.New("Android fa 4 ricerche ogni 2 minuti")}
	l, _ := parte(t, r, veloce)
	quando(t, l, "il motivo", func(s Stato) bool { return s.CercaNo == "Android fa 4 ricerche ogni 2 minuti" })
	r.fai(func() { r.cercaErr = nil })
	for !l.Cerca() {
		time.Sleep(time.Millisecond)
	}
	quando(t, l, "ricerca riuscita", func(s Stato) bool { return s.CercaNo == "" && s.Cercato > 0 })
}
