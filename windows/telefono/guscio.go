//go:build linux

package main

import (
	"bufio"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"slices"
	"sync"
	"time"

	"lanterna/internal/collect"
	"lanterna/internal/scan"
)

// guscio tiene quello che Android ha detto fin qui.
type guscio struct {
	out   io.Writer
	muOut sync.Mutex

	mu         sync.Mutex
	nuova      chan struct{} // si chiude a ogni riga: sveglia chi aspetta
	telefono   msgTelefono
	rete       *msgRete
	wifi       *msgWifi
	wifiAlle   time.Time
	reti       *msgReti
	retiAlle   time.Time
	cadute     int // da collegato a scollegato
	sfondo     bool
	guardano   int
	ricerche   int // l'ultimo identificativo dato
	risposte   map[int]msgCercata
	domande    int // quante volte si è chiesta la salute
	salute     *msgSalute
	nonSiLega  bool // Android ha rifiutato di legare un socket alla scheda
	dnsInUso   int
	lettiPrima time.Duration // quanto si aspetta la prima lettura; le prove lo accorciano

	attesaSalute time.Duration
}

type (
	msgTelefono struct {
		Modello string `json:"modello"`
		Android string `json:"android"`
		API     int    `json:"api"`
	}
	msgRete struct {
		Schede      []scan.Adapter `json:"schede"`
		Wifi        string         `json:"wifi"`
		Predefinita string         `json:"predefinita"`
		VPN         bool           `json:"vpn"`
	}
	msgWifi struct {
		Acceso          bool          `json:"acceso"`
		Posizione       string        `json:"posizione"`
		PosizioneAccesa bool          `json:"posizioneAccesa"`
		Limite          bool          `json:"limite"`
		Collegata       *msgCollegata `json:"collegata"`
	}
	msgCollegata struct {
		SSID      string `json:"ssid"`
		BSSID     string `json:"bssid"`
		Rssi      int    `json:"rssi"`
		Freq      int    `json:"freq"`
		Tx        int    `json:"tx"`
		Rx        int    `json:"rx"`
		Standard  int    `json:"standard"`
		Sicurezza int    `json:"sicurezza"`
	}
	msgReti struct {
		Fresche bool        `json:"fresche"`
		Reti    []msgVicina `json:"reti"`
	}
	msgVicina struct {
		SSID      string `json:"ssid"`
		BSSID     string `json:"bssid"`
		Rssi      int    `json:"rssi"`
		Freq      int    `json:"freq"`
		Larghezza int    `json:"larghezza"`
		Centro0   int    `json:"centro0"`
		Standard  int    `json:"standard"`
		Capacita  string `json:"capacita"`
		EtaMs     int64  `json:"etaMs"`
		IE        string `json:"ie"`
	}
	msgCercata struct {
		ID      int    `json:"id"`
		Partita bool   `json:"partita"`
		Perche  string `json:"perche"`
	}
)

func nuovoGuscio(out io.Writer) *guscio {
	return &guscio{out: out, nuova: make(chan struct{}), risposte: map[int]msgCercata{}, lettiPrima: 3 * time.Second, attesaSalute: 10 * time.Second}
}

const rigaMassima = 4 << 20 // cento reti con i loro elementi stanno in 200 KB

// ascolta legge le righe del guscio e torna quando l'app chiude. Una riga rovinata o enorme si salta: un errore suo non deve
// fermare le misure.
func (g *guscio) ascolta(r io.Reader) {
	b := bufio.NewReaderSize(r, 64<<10)
	var riga []byte
	lunga := 0
	for {
		pezzo, err := b.ReadSlice('\n')
		if lunga += len(pezzo); lunga <= rigaMassima {
			riga = append(riga, pezzo...)
		}
		if errors.Is(err, bufio.ErrBufferFull) {
			continue
		}
		if err != nil {
			return
		}
		if lunga > rigaMassima {
			log.Printf("riga del guscio troppo lunga (%d byte): saltata", lunga)
		} else if err := g.riga(riga); err != nil {
			log.Printf("riga del guscio non valida (%d byte): %v", lunga, err) // mai il contenuto: ci sono i nomi delle reti
		}
		riga, lunga = riga[:0], 0
	}
}

func leggi[T any](b []byte) (*T, error) {
	v := new(T)
	return v, json.Unmarshal(b, v)
}

func (g *guscio) riga(b []byte) (err error) {
	tipo, err := leggi[struct {
		Tipo string `json:"tipo"`
	}](b)
	if err != nil {
		return errors.New("non è JSON")
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	adesso := time.Now()
	switch tipo.Tipo {
	case "telefono":
		m, err := leggi[msgTelefono](b)
		if err != nil {
			return err
		}
		g.telefono = *m
	case "rete":
		m, err := leggi[msgRete](b)
		if err != nil {
			return err
		}
		for i := range m.Schede {
			a := &m.Schede[i]
			a.MAC = "" // Android dà un indirizzo casuale o niente: nel rapporto non ci va
			a.IPv4, a.IPv6, a.Gateways, a.DNS = pieno(a.IPv4), pieno(a.IPv6), pieno(a.Gateways), pieno(a.DNS)
		}
		g.rete, g.dnsInUso = m, 0
	case "wifi":
		m, err := leggi[msgWifi](b)
		if err != nil {
			return err
		}
		if g.wifi != nil && g.wifi.Collegata != nil && m.Collegata == nil {
			g.cadute++
		}
		if c := m.Collegata; c != nil {
			c.SSID, c.BSSID = nomeRete(c.SSID), accesso(c.BSSID)
		}
		g.wifi, g.wifiAlle = m, adesso
	case "reti":
		m, err := leggi[msgReti](b)
		if err != nil {
			return err
		}
		g.reti, g.retiAlle = m, adesso // anche se non è fresco: ogni rete porta la sua età
	case "cercata":
		m, err := leggi[msgCercata](b)
		if err != nil {
			return err
		}
		g.risposte[m.ID] = *m
	case "salute":
		m, err := leggi[msgSalute](b)
		if err != nil {
			return err
		}
		g.salute = m
	case "sfondo":
		m, err := leggi[struct {
			Si bool `json:"si"`
		}](b)
		if err != nil {
			return err
		}
		g.sfondo = m.Si
	default:
		return nil // un guscio più nuovo può dire cose che qui non servono
	}
	close(g.nuova)
	g.nuova = make(chan struct{})
	return nil
}

// pieno: la pagina vuole elenchi vuoti, non null.
func pieno(v []string) []string { return append([]string{}, v...) }

// aspetta torna true quando pronto() è vero, false se passa il tempo. pronto si chiama con g.mu preso.
func (g *guscio) aspetta(ctx context.Context, quanto time.Duration, pronto func() bool) bool {
	fine := time.NewTimer(quanto)
	defer fine.Stop()
	for {
		g.mu.Lock()
		ok, nuova := pronto(), g.nuova
		g.mu.Unlock()
		if ok {
			return true
		}
		select {
		case <-nuova:
		case <-fine.C:
			return false
		case <-ctx.Done():
			return false
		}
	}
}

func (g *guscio) modello() string {
	g.mu.Lock()
	defer g.mu.Unlock()
	return cmp.Or(g.telefono.Modello, "telefono Android")
}

func (g *guscio) OS() string {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.telefono.Android == "" {
		return "Android"
	}
	return fmt.Sprintf("Android %s (API %d)", g.telefono.Android, g.telefono.API)
}

var (
	errMuto     = errors.New("Android non ha ancora detto come è collegato il telefono: riprova tra qualche secondo")
	errSenza    = collect.ErrScollegato
	errMobile   = errors.New("Il telefono sta usando i dati mobili: spegnili e ripeti l'analisi")
	errConVPN   = errors.New("Il telefono sta usando una VPN: spegnila e ripeti l'analisi")
	errNessuna  = errors.New("Android non dice da quale rete esce il telefono: aspetta qualche secondo e ripeti l'analisi")
	errSenzaDNS = errors.New("Android non dà nessun server DNS per questa rete")
)

// scelta è la scheda da misurare: il Wi-Fi, o il cavo se il Wi-Fi non c'è. Mai la rete dell'operatore. Si chiama con g.mu preso.
func (g *guscio) scelta() *scan.Adapter {
	if g.rete == nil {
		return nil
	}
	for _, va := range []func(a scan.Adapter) bool{
		func(a scan.Adapter) bool { return a.Name == g.rete.Wifi && g.rete.Wifi != "" },
		func(a scan.Adapter) bool { return a.Kind == "ethernet" },
	} {
		if i := slices.IndexFunc(g.rete.Schede, func(a scan.Adapter) bool { return a.Up && len(a.IPv4) > 0 && va(a) }); i >= 0 {
			return &g.rete.Schede[i]
		}
	}
	return nil
}

// Adapters dà le schede con quella da misurare per prima. Le dà anche con l'errore: la pagina mostra lo stesso che cosa c'è.
func (g *guscio) Adapters() ([]scan.Adapter, error) {
	if !g.aspetta(context.Background(), g.lettiPrima, func() bool { return g.rete != nil }) {
		return nil, errMuto
	}
	g.mu.Lock()
	ads := slices.Clone(g.rete.Schede)
	mia := g.scelta()
	if mia == nil {
		g.mu.Unlock()
		return ads, errSenza
	}
	altra := g.altraStrada(mia.Name)
	scheda := *mia
	// La velocità del Wi-Fi cambia di continuo: la dice «wifi», che arriva a ogni cambiamento, non «rete».
	if scheda.Name == g.rete.Wifi && g.wifi != nil && g.wifi.Collegata != nil {
		scheda.LinkMbps = int64(g.wifi.Collegata.Tx)
	}
	g.mu.Unlock()
	i := slices.IndexFunc(ads, func(a scan.Adapter) bool { return a.Name == mia.Name })
	ads = slices.Insert(slices.Delete(ads, i, i+1), 0, scheda)
	if g.siLega(mia.Name) {
		return ads, nil
	}
	return ads, altra
}

// altraStrada dice perché, dove Android non lascia scegliere la scheda, non si può misurare: il telefono esce da un'altra rete, e
// la diagnosi sarebbe di quella. nil se esce già da nome. Si chiama con g.mu preso.
func (g *guscio) altraStrada(nome string) error {
	switch {
	case g.rete.Predefinita == nome:
		return nil
	case g.rete.VPN:
		return errConVPN
	case g.rete.Predefinita == "":
		return errNessuna
	}
	return errMobile
}

// gateway è il router IPv4 della scheda scelta, "" se non c'è.
func (g *guscio) gateway() string {
	g.mu.Lock()
	defer g.mu.Unlock()
	if a := g.scelta(); a != nil {
		for _, r := range a.Gateways {
			if net.ParseIP(r).To4() != nil {
				return r
			}
		}
	}
	return ""
}
