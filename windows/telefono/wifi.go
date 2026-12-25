//go:build linux

package main

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"time"

	"lanterna/internal/ie"
	"lanterna/internal/scan"
	"lanterna/internal/survey"
	"lanterna/internal/winapi"
	"lanterna/internal/wlan"
)

const (
	// Le frasi con «permesso di posizione» fanno comparire nella pagina il pulsante che lo chiede (LOCATION_MARK in core/src/tools.ts).
	noPermesso = "manca il permesso di posizione: senza, Android nasconde il nome della rete, gli access point e le reti vicine"
	noPreciso  = "il permesso di posizione è solo approssimativo: serve quello della posizione precisa, se no Android nasconde il nome della rete e le reti vicine"
	noAccesa   = "la posizione del telefono è spenta: oltre al permesso di posizione va accesa, se no Android nasconde il nome della rete e le reti vicine"
	noSpento   = "il Wi-Fi del telefono è spento: accendilo e ripeti"
	noLimite   = "Android fa al massimo 4 ricerche delle reti ogni 2 minuti: riprova tra poco"
	noSfondo   = "le reti si cercano solo con l'app aperta davanti"
	noFinita   = "Android non ha finito la ricerca delle reti: l'elenco è quello di prima"
	noNuove    = "Android ha finito la ricerca senza sentire nessuna rete, e ha ridato quelle di prima"
	noRisposta = "Android non ha risposto alla richiesta di cercare le reti"
	noLetture  = "Android non manda più le letture del Wi-Fi: chiudi l'app e riaprila"

	attesaCerca = 12 * time.Second
	vecchie     = 2 * time.Minute // più in là una rete può essere quella del posto di prima
	ferma       = 6 * time.Second // senza letture del segnale
)

// nomeRete toglie i segnaposto che Android mette quando non dà il nome.
func nomeRete(s string) string {
	if s == "<unknown ssid>" {
		return ""
	}
	return s
}

func accesso(mac string) string {
	if mac = strings.ToLower(mac); mac == "02:00:00:00:00:00" || mac == "00:00:00:00:00:00" {
		return ""
	}
	return mac
}

// dbm è il segnale, se è uno vero: Android scrive -127 quando non lo sa.
func dbm(v int) *int {
	if v >= 0 || v <= -127 {
		return nil
	}
	return &v
}

// standard traduce ScanResult.WIFI_STANDARD_*: lì il Wi-Fi 7 è 8 e il 7 è il WiGig a 60 GHz, nel contratto con il guscio il
// Wi-Fi 7 è 7. Valgono tutti e due.
func standard(n, freq int) string {
	switch n {
	case 1:
		if freq >= 5000 {
			return "802.11a"
		}
		return "802.11g"
	case 4:
		return "802.11n"
	case 5:
		return "802.11ac"
	case 6:
		return "802.11ax"
	case 7, 8:
		if freq > 50000 {
			return "802.11ad"
		}
		return "802.11be"
	}
	return ""
}

// protezione traduce WifiInfo.SECURITY_TYPE_* nei nomi di Windows.
var protezione = map[int]uint32{0: 1, 1: 2, 2: 7, 3: 6, 4: 9, 5: 8, 6: 10, 9: 11}

// vicina legge una rete dell'elenco come la legge Windows, dagli elementi del suo beacon; se Android non li dà restano le
// parole di Android.
func vicina(v msgVicina) (scan.Bss, bool) {
	if v.Freq <= 0 || accesso(v.BSSID) == "" || dbm(v.Rssi) == nil {
		return scan.Bss{}, false
	}
	ies, _ := base64.StdEncoding.DecodeString(v.IE) // rovinati = si usa quello che si è letto
	var wep uint16
	if strings.Contains(v.Capacita, "WEP") {
		wep = 1 << 4
	}
	b := wlan.Rete(nomeRete(v.SSID), accesso(v.BSSID), v.Rssi, v.Freq, ies, wep, velocita(ies))
	if len(ies) > 0 {
		return b, true
	}
	b.Phy = standard(v.Standard, v.Freq)
	b.Security = sicurezza(v.Capacita)
	if v.Larghezza > 20 {
		b.WidthMhz = v.Larghezza
		if c := wlan.ChannelOf(v.Centro0); v.Centro0 > 0 && c != b.Channel {
			b.CenterChannel = c
		}
	}
	return b, true
}

// velocita è la più alta fra quelle di base (elementi 1 e 50), in Mbit/s: distingue 802.11b da 802.11g.
func velocita(ies []byte) (max float64) {
	els, _ := ie.Split(ies)
	for _, e := range els {
		if e.ID == 1 || e.ID == 50 {
			for _, r := range e.Data {
				if v := float64(r&0x7f) / 2; v > max {
					max = v
				}
			}
		}
	}
	return
}

// sicurezza legge le capacità scritte da Android, per esempio «[WPA2-PSK-CCMP][RSN-PSK+SAE-CCMP][MFPC][ESS]».
func sicurezza(c string) *scan.WifiSecurity {
	ha := func(p string) bool { return strings.Contains(c, p) }
	s := &scan.WifiSecurity{Protocol: "open", AKM: []string{}, Pairwise: []string{}, WPS: ha("[WPS")}
	rsn := ha("RSN") || ha("WPA2") || ha("WPA3")
	for _, x := range [][2]string{{"PSK", "PSK"}, {"SAE", "SAE"}, {"EAP", "802.1X"}, {"OWE", "OWE"}} {
		if ha(x[0]) {
			s.AKM = append(s.AKM, x[1])
		}
	}
	for _, x := range []string{"CCMP", "TKIP", "GCMP"} {
		if ha(x) {
			s.Pairwise = append(s.Pairwise, x)
		}
	}
	switch {
	case ha("SAE") && (ha("PSK") || ha("EAP")):
		s.Protocol = "wpa2/wpa3"
	case ha("SAE"), ha("SUITE_B"), ha("SUITE-B"):
		s.Protocol = "wpa3"
	case ha("OWE"):
		s.Protocol = "owe"
	case rsn && len(s.AKM) > 0:
		s.Protocol = "wpa2"
	case ha("WPA"):
		s.Protocol = "wpa"
	case ha("WEP"):
		s.Protocol, s.Pairwise = "wep", []string{"WEP"}
	}
	if rsn {
		switch {
		case ha("MFPR"):
			s.PMF = "required"
		case ha("MFPC"):
			s.PMF = "capable"
		}
	}
	return s
}

// perche dice perché Android non dà nome e reti vicine, "" se li dà. Si chiama con g.mu preso.
func (g *guscio) perche() string {
	switch w := g.wifi; {
	case w == nil:
		return ""
	case !w.Acceso:
		return noSpento
	case w.Posizione == "approssimativa":
		return noPreciso
	case w.Posizione != "precisa":
		return noPermesso
	case !w.PosizioneAccesa:
		return noAccesa
	}
	return ""
}

// cerca chiede ad Android di cercare le reti e aspetta che abbia finito.
func (g *guscio) cerca(ctx context.Context) error {
	g.mu.Lock()
	no := g.perche()
	if no == "" && g.sfondo {
		no = noSfondo
	}
	if no != "" {
		g.mu.Unlock()
		return errors.New(no)
	}
	g.ricerche++
	id, inizio := g.ricerche, time.Now()
	g.mu.Unlock()
	g.manda(map[string]any{"tipo": "cerca", "id": id})
	defer func() { g.mu.Lock(); delete(g.risposte, id); g.mu.Unlock() }()

	var risposta *msgCercata
	var quando time.Time
	var elenco []msgVicina
	var durata time.Duration
	finita, fallita := false, false
	g.aspetta(ctx, attesaCerca, func() bool {
		if r, ok := g.risposte[id]; ok && risposta == nil {
			risposta, quando = &r, time.Now()
		}
		if risposta != nil && !risposta.Partita {
			return true
		}
		// L'elenco che arriva insieme a «cercata» è quello di prima: vale il successivo, o uno con una rete sentita da
		// quando si cerca.
		dopo := func(t time.Time) bool { return risposta != nil && t.After(quando.Add(500*time.Millisecond)) }
		if g.reti != nil && g.retiAlle.After(inizio) {
			elenco, durata = g.reti.Reti, g.retiAlle.Sub(inizio)
			finita = g.reti.Fresche && (dopo(g.retiAlle) || nuove(elenco, durata))
			fallita = !g.reti.Fresche && dopo(g.retiAlle)
		}
		return finita || fallita
	})
	switch {
	case ctx.Err() != nil:
		return ctx.Err()
	case finita && (len(elenco) == 0 || nuove(elenco, durata)):
		return nil
	case finita:
		return errors.New(noNuove)
	case risposta == nil:
		return errors.New(noRisposta)
	case risposta.Partita: // fallita, o tempo finito
		return errors.New(noFinita)
	}
	switch risposta.Perche {
	case "limite":
		return errors.New(noLimite)
	case "permesso":
		return errors.New(noPermesso)
	case "posizione":
		return errors.New(noAccesa)
	case "spento":
		return errors.New(noSpento)
	}
	return errors.New("Android non ha voluto cercare le reti, senza dire perché")
}

// nuove dice se nell'elenco c'è una rete sentita da quando è cominciata la ricerca.
func nuove(reti []msgVicina, daQuando time.Duration) bool {
	for _, r := range reti {
		if time.Duration(r.EtaMs)*time.Millisecond <= daQuando+200*time.Millisecond {
			return true
		}
	}
	return false
}

// vicine sono le reti dell'ultimo elenco, ognuna con la sua età di adesso.
func (g *guscio) vicine() []survey.Seen {
	g.mu.Lock()
	defer g.mu.Unlock()
	out := []survey.Seen{}
	if g.reti == nil || g.perche() != "" {
		return out
	}
	mio := ""
	if c := g.wifi; c != nil && c.Collegata != nil {
		mio = c.Collegata.BSSID
	}
	da := time.Since(g.retiAlle).Milliseconds()
	for _, v := range g.reti.Reti {
		if b, ok := vicina(v); ok {
			b.Connected = b.BSSID == mio
			out = append(out, survey.Seen{Bss: b, AgeMs: v.EtaMs + da})
		}
	}
	return out
}

// Wifi è il Wi-Fi dell'analisi: il collegamento e, se Android le dà, le reti vicine. Quello che manca ha il suo motivo.
func (g *guscio) Wifi(ctx context.Context, rifai bool) (*scan.WifiData, error) {
	if !g.aspetta(ctx, g.lettiPrima, func() bool { return g.wifi != nil }) {
		return nil, errMuto
	}
	d := &scan.WifiData{Source: "android", Networks: []scan.Bss{}}
	var no error
	if rifai {
		no = g.cerca(ctx)
	}
	reti := g.vicine()
	g.mu.Lock()
	perche, c := g.perche(), g.wifi.Collegata
	if a := g.scelta(); c != nil && a != nil && a.Kind == "wifi" {
		d.Connected = &scan.WifiConnection{Interface: a.Description}
	}
	g.mu.Unlock()
	if perche != "" {
		d.Error = perche
	} else if no != nil {
		d.Error = no.Error()
	}
	for _, r := range reti {
		if eta := time.Duration(r.AgeMs) * time.Millisecond; eta <= vecchie {
			d.Networks = append(d.Networks, r.Bss)
		}
	}
	if d.Error != "" && perche == "" && len(d.Networks) > 0 {
		d.Error = fmt.Sprintf("%s. Le reti qui sotto sono dell'ultima ricerca riuscita.", d.Error)
	}
	if c == nil {
		d.Connected = nil
		return d, nil
	}
	if d.Connected == nil {
		d.Connected = &scan.WifiConnection{Interface: "Wi-Fi"}
	}
	k := d.Connected
	k.SSID, k.BSSID, k.RssiDbm, k.RxMbps, k.TxMbps = c.SSID, c.BSSID, dbm(c.Rssi), max(c.Rx, 0), max(c.Tx, 0)
	k.Phy, k.Auth = standard(c.Standard, c.Freq), wlan.AuthNames[protezione[c.Sicurezza]]
	if c.Freq > 0 {
		k.Channel, k.Band = wlan.ChannelOf(c.Freq), wlan.BandOf(c.Freq)
	}
	trovata := false
	for _, b := range d.Networks {
		if b.Connected {
			trovata, k.WidthMhz = true, b.WidthMhz
		}
	}
	// Come su Windows: la rete del telefono c'è anche se la ricerca non l'ha sentita. La larghezza non si sa: 0.
	if !trovata && c.BSSID != "" && c.Freq > 0 && k.RssiDbm != nil {
		d.Networks = append(d.Networks, scan.Bss{SSID: c.SSID, BSSID: c.BSSID, RssiDbm: c.Rssi, FreqMhz: c.Freq, Channel: k.Channel, Band: k.Band, Phy: k.Phy,
			Security: &scan.WifiSecurity{Protocol: wlan.ProtocolFromAuth(protezione[c.Sicurezza]), AKM: []string{}, Pairwise: []string{}}, Connected: true})
	}
	return d, nil
}

// radio è il Wi-Fi del telefono per la misura di una stanza e per la lettura in diretta.
type radio struct {
	g      *guscio
	aperta time.Time
	chiusa bool
}

// apri chiede al guscio una lettura al secondo, finché qualcuno guarda.
func (g *guscio) apri() (*radio, error) {
	g.mu.Lock()
	g.guardano++
	prima := g.guardano == 1
	g.cadute = 0
	g.mu.Unlock()
	r := &radio{g: g, aperta: time.Now()}
	if prima {
		g.manda(map[string]any{"tipo": "guarda", "ogniMs": 1000})
	}
	if !g.aspetta(context.Background(), g.lettiPrima, func() bool { return g.wifi != nil && !g.wifiAlle.Before(r.aperta) }) {
		r.Close()
		return nil, errors.New(noLetture)
	}
	return r, nil
}

func (r *radio) Close() {
	g := r.g
	g.mu.Lock()
	if r.chiusa {
		g.mu.Unlock()
		return
	}
	r.chiusa = true
	g.guardano--
	basta := g.guardano == 0
	g.mu.Unlock()
	if basta {
		g.manda(map[string]any{"tipo": "guarda", "ogniMs": 0})
	}
}

func (r *radio) Link() (survey.Link, error) {
	g := r.g
	g.mu.Lock()
	defer g.mu.Unlock()
	if time.Since(g.wifiAlle) > ferma {
		return survey.Link{}, errors.New(noLetture)
	}
	c := g.wifi.Collegata
	if c == nil {
		return survey.Link{}, survey.ErrNotConnected
	}
	k := survey.Link{SSID: c.SSID, BSSID: c.BSSID, Nascosto: c.SSID == "", RssiDbm: dbm(c.Rssi), RxKbps: uint32(max(c.Rx, 0)) * 1000, TxKbps: uint32(max(c.Tx, 0)) * 1000,
		Phy: standard(c.Standard, c.Freq), FreqMhz: max(c.Freq, 0)}
	if c.Freq > 0 {
		k.Channel = wlan.ChannelOf(c.Freq)
	}
	return k, nil
}

func (r *radio) Scan(ctx context.Context) error     { return r.g.cerca(ctx) }
func (r *radio) Gateway() string                    { return r.g.gateway() }
func (r *radio) Pinger() (winapi.Pinger, error)     { return r.g.NewPinger() }
func (r *radio) Contatori() (wlan.Contatori, error) { return wlan.Contatori{}, winapi.ErrUnsupported } // Android non li dà alle app
func (r *radio) Networks() ([]survey.Seen, error) {
	v := r.g.vicine()
	r.g.mu.Lock()
	defer r.g.mu.Unlock()
	if no := r.g.perche(); no != "" {
		return nil, errors.New(no)
	}
	return v, nil
}

func (r *radio) Cadute() int {
	r.g.mu.Lock()
	defer r.g.mu.Unlock()
	n := r.g.cadute
	r.g.cadute = 0
	return n
}
