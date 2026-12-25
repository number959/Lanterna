package diretta

import (
	"context"
	"errors"
	"sort"
	"sync"
	"time"

	"lanterna/internal/scan"
	"lanterna/internal/survey"
	"lanterna/internal/winapi"
	"lanterna/internal/wlan"
)

// Lettura è un secondo di Wi-Fi, coi soli dati grezzi. Il tipo gemello è
// LetturaWifi in core/src/engine/diretta.ts: si cambiano insieme.
type Lettura struct {
	N         int    `json:"n"`      // da 1, sempre in salita
	Quando    int64  `json:"quando"` // millisecondi dal 1970
	Collegato bool   `json:"collegato"`
	SSID      string `json:"ssid,omitempty"`
	BSSID     string `json:"bssid,omitempty"`
	Phy       string `json:"phy,omitempty"`
	Banda     string `json:"banda,omitempty"`
	Canale    int    `json:"canale,omitempty"`
	RssiDbm   *int   `json:"rssiDbm,omitempty"`
	Qualita   *int   `json:"qualita,omitempty"` // 0-100: serve se la scheda non dà i dBm
	RxMbps    int    `json:"rxMbps,omitempty"`
	TxMbps    int    `json:"txMbps,omitempty"`
	// Ping: le prove verso il router arrivate in questo secondo, nell'ordine
	// di invio, in millisecondi; null = senza risposta.
	Ping   []survey.Echo `json:"ping"`
	PingNo string        `json:"pingNo,omitempty"` // perché il router non si misura
	// Trasmessi e Ripetuti sono contatori: valgono le differenze.
	Trasmessi *uint64 `json:"trasmessi,omitempty"`
	Ripetuti  *uint64 `json:"ripetuti,omitempty"`
	Cadute    int     `json:"cadute,omitempty"` // disconnessioni segnalate da Windows
	Cerca     bool    `json:"cerca,omitempty"`  // Windows cercava le reti: tempi più lunghi
	Errore    string  `json:"errore,omitempty"`
}

// Stato è quello che la pagina riceve a ogni richiesta.
type Stato struct {
	Attiva bool `json:"attiva"`
	// Inizio: quando è partita, ms dal 1970. Riaccesa ha un altro inizio, e le letture ripartono da 1.
	Inizio  int64      `json:"inizio"`
	Motivo  string     `json:"motivo,omitempty"`  // perché si è fermata
	Scaduta bool       `json:"scaduta,omitempty"` // è passata un'ora: la pagina non la riaccende da sola
	Letture []Lettura  `json:"letture"`
	Reti    []scan.Bss `json:"reti"`
	Cercato int64      `json:"cercato,omitempty"` // fine dell'ultima ricerca riuscita, ms dal 1970
	CercaNo string     `json:"cercaNo,omitempty"` // perché l'ultima ricerca non è riuscita
}

const (
	quante = 300 // letture tenute: cinque minuti
	errori = 5   // errori di fila dopo i quali è inutile insistere
)

var errScaduta = errors.New("dopo un'ora la lettura si ferma da sola")

// ritmo: ogni quanto si fa che cosa. Cerca ed elenco contano le letture.
type ritmo struct {
	lettura, ping, attesa time.Duration
	occhi, massimo        time.Duration
	cerca, elenco         int
}

var vero = ritmo{
	lettura: time.Second, ping: 200 * time.Millisecond, attesa: time.Second,
	occhi: 15 * time.Second, massimo: time.Hour,
	cerca: 60, elenco: 5,
}

// Lavoro è una lettura in corso.
type Lavoro struct {
	ctx    context.Context
	ferma  context.CancelCauseFunc
	chiedi chan struct{}
	fatto  chan struct{}

	mu    sync.Mutex
	stato Stato
	visto time.Time // l'ultima volta che qualcuno ha guardato
	cerca bool      // ricerca in corso, o chiesta
}

// Avvia legge la radio finché qualcuno guarda; alla fine la chiude.
func Avvia(r Radio) *Lavoro { return avvia(r, r.Pinger, vero) }

func avvia(r Radio, nuovo func() (winapi.Pinger, error), q ritmo) *Lavoro {
	ctx, ferma := context.WithCancelCause(context.Background())
	l := &Lavoro{
		ctx: ctx, ferma: ferma, chiedi: make(chan struct{}, 1), fatto: make(chan struct{}),
		stato: Stato{Attiva: true, Inizio: time.Now().UnixMilli(), Letture: []Lettura{}, Reti: []scan.Bss{}},
		visto: time.Now(), cerca: true,
	}
	l.chiedi <- struct{}{} // la prima ricerca parte con la prima lettura
	go l.gira(ctx, r, nuovo, q)
	return l
}

// Stato dà le letture con un numero maggiore di dopo, e segna che qualcuno
// sta guardando.
func (l *Lavoro) Stato(dopo int) Stato {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.visto = time.Now()
	s := l.stato
	i := sort.Search(len(s.Letture), func(i int) bool { return s.Letture[i].N > dopo })
	s.Letture = append([]Lettura{}, s.Letture[i:]...)
	return s
}

// Attiva è falso da quando si è fermata, o le è stato chiesto di farlo.
func (l *Lavoro) Attiva() bool { return l.ctx.Err() == nil }

// Cerca chiede una ricerca delle reti; false se è ferma o ne ha già una in corso.
func (l *Lavoro) Cerca() bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if !l.stato.Attiva || l.cerca {
		return false
	}
	l.cerca = true
	l.chiedi <- struct{}{}
	return true
}

// Ferma chiude la lettura; vale il primo motivo. Non aspetta.
func (l *Lavoro) Ferma(motivo string) { l.ferma(errors.New(motivo)) }

// Aspetta la fine, con la scheda chiusa e senza ricerche in corso.
func (l *Lavoro) Aspetta() { <-l.fatto }

type raffica struct {
	giro  int
	esiti []survey.Echo
	err   error
	cerca bool // partita durante una ricerca
}

type ricerca struct {
	inizio time.Time
	err    error
}

func (l *Lavoro) gira(ctx context.Context, r Radio, nuovo func() (winapi.Pinger, error), q ritmo) {
	var volo sync.WaitGroup // ping e ricerca ancora fuori
	defer func() {
		l.mu.Lock()
		perche := context.Cause(ctx)
		l.stato.Attiva, l.stato.Motivo, l.stato.Scaduta, l.cerca = false, perche.Error(), perche == errScaduta, false
		l.mu.Unlock()
		volo.Wait()
		r.Close()
		close(l.fatto)
	}()
	fine := time.Now().Add(q.massimo)
	battito := time.NewTicker(q.lettura)
	defer battito.Stop()

	// Il router: quando cambia, cambia anche giro, e gli esiti di quello di
	// prima si scartano.
	var (
		tornate  = make(chan raffica)
		gw, ssid string
		giro     int
		pronte   = []survey.Echo{}
		sporche  bool // pronte arrivate, o partite, durante una ricerca
		muto     string
	)
	router := func(altro string) {
		if altro != gw {
			gw, giro, pronte, sporche, muto = altro, giro+1, []survey.Echo{}, false, ""
		}
	}

	// Le reti vicine.
	var (
		cercate = make(chan ricerca)
		cerco   bool
		daCerca int       // letture dall'ultima ricerca
		sentite time.Time // inizio dell'ultima ricerca riuscita
		mio     string    // l'access point del PC
		reti    []scan.Bss
	)
	elenco := func(c *ricerca) {
		v, err := r.Networks()
		buona := c != nil && c.err == nil && err == nil
		if buona {
			sentite = c.inizio
		}
		if err == nil {
			reti = []scan.Bss{}
			for _, x := range v {
				// Windows tiene in elenco anche chi è sparito: vale chi si è sentito
				// dall'inizio dell'ultima ricerca. Il proprio access point c'è sempre.
				if x.BSSID == mio || !sentite.IsZero() && time.Duration(x.AgeMs)*time.Millisecond <= time.Since(sentite) {
					reti = append(reti, x.Bss)
				}
			}
		}
		l.mu.Lock()
		defer l.mu.Unlock()
		if err == nil {
			l.stato.Reti = reti
		}
		if buona {
			l.stato.Cercato = time.Now().UnixMilli()
		}
		if c != nil {
			l.cerca, l.stato.CercaNo = false, ""
			if c.err != nil {
				l.stato.CercaNo = c.err.Error()
			}
		}
	}

	diFila := 0
	for n := 1; ; n++ {
		t := leggi(r, n)
		altro := t.BSSID != mio
		mio = t.BSSID
		if altro && t.Collegato {
			elenco(nil)
		}
		if !t.Collegato {
			router("")
		} else if gw == "" || t.SSID != ssid || n%q.elenco == 0 {
			router(r.Gateway())
		}
		ssid = t.SSID
		if t.Collegato {
			for _, x := range reti {
				if x.BSSID == mio && x.Band != "" {
					t.Banda = x.Band // il solo numero del canale non distingue 2,4 e 6 GHz
				}
			}
			if ip, no := survey.Router(gw); no != nil {
				t.PingNo = no.Error()
			} else {
				t.Ping, t.PingNo = pronte, muto
				b := raffica{giro: giro, cerca: cerco}
				volo.Add(1)
				go func() {
					defer volo.Done()
					b.esiti, b.err = survey.Raffica(ctx, ip, int(q.lettura/q.ping), q.ping, q.attesa, nuovo)
					select {
					case tornate <- b:
					case <-ctx.Done():
					}
				}()
			}
		}
		t.Cerca = cerco || sporche
		pronte, sporche = []survey.Echo{}, false

		l.mu.Lock()
		l.stato.Letture = append(l.stato.Letture, t)
		if v := l.stato.Letture; len(v) > quante {
			l.stato.Letture = v[len(v)-quante:]
		}
		visto := l.visto
		l.mu.Unlock()

		if diFila++; t.Errore == "" {
			diFila = 0
		}
		switch {
		case diFila == errori:
			l.Ferma(t.Errore)
		case time.Since(visto) > q.occhi:
			l.Ferma("nessuno guarda la pagina")
		case time.Now().After(fine):
			l.ferma(errScaduta)
		}

		if daCerca++; daCerca >= q.cerca {
			l.Cerca()
		}
		if n%q.elenco == 0 && !cerco && reti != nil {
			elenco(nil)
		}
		for aspetta := true; aspetta; {
			select {
			case <-ctx.Done():
				return
			case <-battito.C:
				aspetta = false
			case <-l.chiedi:
				cerco = true
				volo.Add(1)
				go func() {
					defer volo.Done()
					c := ricerca{inizio: time.Now()}
					// Non si interrompe: la scheda cercherebbe lo stesso, e chi misura dopo
					// deve poter aspettare che abbia finito.
					c.err = r.Scan(context.Background())
					select {
					case cercate <- c:
					case <-ctx.Done():
					}
				}()
			case c := <-cercate:
				cerco, daCerca = false, 0
				elenco(&c)
			case b := <-tornate:
				if b.giro != giro {
					break
				}
				pronte, sporche, muto = append(pronte, b.esiti...), sporche || cerco || b.cerca, ""
				if b.err != nil {
					muto = b.err.Error()
				}
			}
		}
		if ctx.Err() != nil {
			return
		}
	}
}

func leggi(r Radio, n int) Lettura {
	// Le cadute prima del collegamento: una che arriva in mezzo si vede già da lì, e qui si conterebbe due volte.
	t := Lettura{N: n, Quando: time.Now().UnixMilli(), Ping: []survey.Echo{}, Cadute: r.Cadute()}
	k, err := r.Link()
	if errors.Is(err, survey.ErrNotConnected) {
		return t
	}
	if err != nil {
		t.Errore = err.Error()
		return t
	}
	t.Collegato, t.SSID, t.BSSID, t.Phy = true, k.SSID, k.BSSID, k.Phy
	t.Canale, t.Banda = k.Channel, wlan.BandFor(k.FreqMhz, k.Channel)
	t.RssiDbm, t.Qualita, t.RxMbps, t.TxMbps = k.RssiDbm, k.Quality, int(k.RxKbps/1000), int(k.TxKbps/1000)
	if c, err := r.Contatori(); err == nil {
		t.Trasmessi, t.Ripetuti = &c.Trasmessi, &c.Ripetuti
	}
	return t
}
