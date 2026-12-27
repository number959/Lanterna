//go:build linux

package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"os"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"lanterna/internal/rete"
	"lanterna/internal/scan"
	"lanterna/internal/survey"
	"lanterna/internal/winapi"
)

// scritto tiene quello che l'agente dice al guscio.
type scritto struct {
	sync.Mutex
	bytes.Buffer
}

func (s *scritto) Write(b []byte) (int, error) {
	s.Lock()
	defer s.Unlock()
	return s.Buffer.Write(b)
}

func (s *scritto) righe() []string {
	s.Lock()
	defer s.Unlock()
	return strings.Fields(s.String())
}

func nuovo(t *testing.T, righe ...string) (*guscio, *scritto) {
	t.Helper()
	s := new(scritto)
	g := nuovoGuscio(s)
	g.lettiPrima = 50 * time.Millisecond
	dici(t, g, righe...)
	return g, s
}

func dici(t *testing.T, g *guscio, righe ...string) {
	t.Helper()
	for _, r := range righe {
		if err := g.riga([]byte(r)); err != nil {
			t.Fatalf("%s: %v", r, err)
		}
	}
}

func esempio(t *testing.T) []string {
	t.Helper()
	b, err := os.ReadFile("testdata/esempio.jsonl")
	if err != nil {
		t.Fatal(err)
	}
	return strings.Split(strings.TrimSpace(string(b)), "\n")
}

const (
	soloMobile = `{"tipo":"rete","schede":[{"name":"rmnet0","description":"Dati mobili","kind":"mobile","up":true,"mac":"aa:bb:cc:00:11:22","ipv4":["10.1.2.3/30"]}],"wifi":"","predefinita":"rmnet0"}`
	wifiSenza  = `{"tipo":"rete","schede":[{"name":"rmnet0","kind":"mobile","up":true,"ipv4":["10.1.2.3/30"]},{"name":"wlan9","description":"Wi-Fi","kind":"wifi","up":true,"mac":"aa:bb:cc:00:11:22","ipv4":["192.168.1.23/24"],"gateways":["fe80::1","192.168.1.1"],"dns":["192.168.1.1"]}],"wifi":"wlan9","predefinita":"rmnet0"}`
)

func TestRigheRovinate(t *testing.T) {
	var registro bytes.Buffer
	log.SetOutput(&registro)
	defer log.SetOutput(os.Stderr)
	g, _ := nuovo(t)
	g.ascolta(io.MultiReader(
		strings.NewReader("{rotta SEGRETA\n\n[1,2]\n"+`{"tipo":"telefono","modello":7,"nome":"SEGRETA"}`+"\n"+`{"tipo":"novita","ssid":"SEGRETA"}`+"\n"),
		strings.NewReader(`{"tipo":"reti","reti":[{"ssid":"SEGRETA`), strings.NewReader(strings.Repeat("x", rigaMassima)), strings.NewReader("\"}]}\n"),
		strings.NewReader(`{"tipo":"telefono","modello":"Samsung SM-S918B","android":"16","api":36}`+"\n"+`{"tipo":"telefono","modello":"a metà`)))
	if g.modello() != "Samsung SM-S918B" || g.OS() != "Android 16 (API 36)" {
		t.Errorf("dopo le righe rovinate: %q, %q", g.modello(), g.OS())
	}
	detto := registro.String()
	if strings.Count(detto, "non valida") != 4 || strings.Count(detto, "troppo lunga") != 1 {
		t.Errorf("registro: %s", detto)
	}
	if strings.Contains(detto, "SEGRETA") {
		t.Errorf("il contenuto di una riga è finito nel registro: %s", detto)
	}
}

func TestSchede(t *testing.T) {
	g, _ := nuovo(t)
	if _, err := g.Adapters(); !errors.Is(err, errMuto) {
		t.Errorf("senza «rete»: %v", err)
	}
	dici(t, g, soloMobile)
	ads, err := g.Adapters()
	if !errors.Is(err, errSenza) || !strings.Contains(err.Error(), "collega il telefono al Wi-Fi") || len(ads) != 1 || ads[0].MAC != "" || ads[0].DNS == nil {
		t.Errorf("solo dati mobili: %v, %+v", err, ads)
	}
	// wlan9 qui non esiste: il socket non si lega, come quando Android lo vieta.
	dici(t, g, wifiSenza)
	ads, err = g.Adapters()
	if !errors.Is(err, errMobile) || len(ads) != 2 || ads[0].Name != "wlan9" || ads[0].MAC != "" {
		t.Errorf("Wi-Fi senza Internet e socket non legato: %v, %+v", err, ads)
	}
	if g.gateway() != "192.168.1.1" {
		t.Errorf("router: %q", g.gateway())
	}
	dici(t, g, strings.Replace(wifiSenza, `"predefinita":"rmnet0"`, `"predefinita":"tun0","vpn":true`, 1))
	if _, err = g.Adapters(); !errors.Is(err, errConVPN) {
		t.Errorf("con la VPN: %v", err)
	}
	dici(t, g, strings.Replace(wifiSenza, `"predefinita":"rmnet0"`, `"predefinita":"wlan9"`, 1))
	if ads, err = g.Adapters(); err != nil || ads[0].Name != "wlan9" || ads[0].LinkMbps != 0 {
		t.Errorf("Wi-Fi predefinito: %v, %+v", err, ads)
	}
	// La velocità segue l'ultima lettura del Wi-Fi, anche quando le reti non cambiano; 0 vuol dire che Android non la sa.
	for _, tx := range []int64{6, 866, 0} {
		dici(t, g, fmt.Sprintf(`{"tipo":"wifi","acceso":true,"collegata":{"ssid":"Casa","tx":%d}}`, tx))
		if ads, err = g.Adapters(); err != nil || ads[0].LinkMbps != tx {
			t.Errorf("velocità %d: %v, %d", tx, err, ads[0].LinkMbps)
		}
	}
	dici(t, g, `{"tipo":"rete","schede":[{"name":"eth0","kind":"ethernet","up":true,"ipv4":["192.168.1.24/24"]}],"wifi":"","predefinita":"eth0"}`)
	if ads, err = g.Adapters(); err != nil || ads[0].Name != "eth0" {
		t.Errorf("con il cavo: %v, %+v", err, ads)
	}
}

// Un rifiuto di Android non blocca il socket e si dice una volta sola; un indirizzo di questo telefono non si lega mai.
func TestLega(t *testing.T) {
	g, _ := nuovo(t, wifiSenza)
	rete.Control = g.lega
	defer func() { rete.Control = nil }()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	c, err := rete.DialContext(context.Background(), "tcp", ln.Addr().String())
	if err != nil {
		t.Fatalf("verso il telefono stesso: %v", err)
	}
	c.Close()
	if _, err = rete.ListenUDP("udp4", nil); err == nil || !strings.Contains(err.Error(), "wlan9") {
		t.Errorf("scheda sparita: %v", err)
	}
	// Se Android non lascia scegliere, si va avanti solo quando il telefono esce già dal Wi-Fi: se no la diagnosi è di un'altra rete.
	for esce, vuole := range map[string]error{`"wlan9"`: nil, `"rmnet0"`: errMobile, `"tun0","vpn":true`: errConVPN, `""`: errNessuna} {
		dici(t, g, strings.Replace(wifiSenza, `"predefinita":"rmnet0"`, `"predefinita":`+esce, 1))
		if err := g.legato(os.ErrPermission, "wlan9"); err != vuole || !g.nonSiLega {
			t.Errorf("rifiuto, si esce da %s: %v, nonSiLega=%v", esce, err, g.nonSiLega)
		}
		if _, err := g.Adapters(); err != vuole {
			t.Errorf("schede, si esce da %s: %v", esce, err)
		}
	}
	// Senza una scheda da misurare un socket uscirebbe dai dati mobili.
	dici(t, g, soloMobile)
	if _, err := rete.ListenUDP("udp4", nil); !errors.Is(err, errSenza) {
		t.Errorf("Wi-Fi caduto: %v", err)
	}
	rete.Control = nuovoGuscio(io.Discard).lega
	if _, err := rete.ListenUDP("udp4", nil); !errors.Is(err, errMuto) {
		t.Errorf("senza «rete»: %v", err)
	}
}

// Un errore del socket che non passa non deve far girare la lettura senza fine.
func TestArriviConIlSocketRotto(t *testing.T) {
	r, w, err := os.Pipe() // non è un socket: ogni lettura è un errore
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	defer w.Close()
	fine := make(chan struct{})
	go func() {
		arrivi(int(r.Fd()), func() time.Duration { return 0 }, func(arrivo) { t.Error("arrivato qualcosa") })
		close(fine)
	}()
	select {
	case <-fine:
	case <-time.After(2 * time.Second):
		t.Fatal("la lettura non finisce")
	}
}

// I nomi si chiedono solo ai DNS della rete; chi non risponde lascia il posto al prossimo.
func TestNomi(t *testing.T) {
	c, err := net.ListenPacket("udp4", "127.0.0.2:0")
	if err != nil {
		t.Skip("qui 127.0.0.2 non si può usare: ", err)
	}
	defer c.Close()
	var domande atomic.Int32
	go func() {
		b := make([]byte, 512)
		for {
			n, da, err := c.ReadFrom(b)
			if err != nil {
				return
			}
			domande.Add(1)
			// La risposta è la domanda, con i bit di risposta, e un indirizzo; per un indirizzo (tipo 12), un nome.
			r := append([]byte(nil), b[:n]...)
			fine := 12 + bytes.IndexByte(r[12:], 0) + 5
			tipo, dati := r[fine-3], []byte{192, 0, 2, 7}
			if tipo == 12 {
				dati = []byte("\x03nas\x00")
			}
			r = append(append(r[:fine:fine], 0xc0, 12, 0, tipo, 0, 1, 0, 0, 0, 60, 0, byte(len(dati))), dati...)
			r[2], r[3], r[6], r[7], r[8], r[9], r[10], r[11] = 0x81, 0x80, 0, 1, 0, 0, 0, 0
			_, _ = c.WriteTo(r, da)
		}
	}()
	portaDNS = uint16(c.LocalAddr().(*net.UDPAddr).Port)
	defer func() { portaDNS = 53 }()
	r := &net.Resolver{PreferGo: true}
	var g *guscio
	// Un server sbagliato per volta: Go ritenta almeno due volte, di più dipende da /etc/resolv.conf (che sul telefono non c'è: quattro).
	for _, primo := range []string{"non un indirizzo", "127.0.0.1"} {
		g, _ = nuovo(t, `{"tipo":"rete","schede":[{"name":"wlan0","kind":"wifi","up":true,"ipv4":["192.168.1.23/24"],"dns":["`+primo+`","127.0.0.2"]}],"wifi":"wlan0","predefinita":"wlan0"}`)
		r.Dial = g.dialDNS
		for range 2 {
			ctx, stop := context.WithTimeout(context.Background(), 4*time.Second)
			ips, err := r.LookupIP(ctx, "ip4", "stampante.prova.lan.")
			stop()
			if err != nil || len(ips) != 1 || ips[0].String() != "192.0.2.7" {
				t.Fatalf("nome, con %q primo: %v, %v", primo, ips, err)
			}
		}
	}
	if n := domande.Load(); n != 4 {
		t.Errorf("domande al server buono: %d, attese 4 (una per nome)", n)
	}
	// Il primo server c'è ma tace: il secondo si chiede in tempo anche nei 0,9 secondi che ha il nome di un apparecchio.
	muto, err := net.ListenPacket("udp4", fmt.Sprintf("127.0.0.3:%d", portaDNS))
	if err != nil {
		t.Fatal(err)
	}
	defer muto.Close()
	g, _ = nuovo(t, `{"tipo":"rete","schede":[{"name":"wlan0","kind":"wifi","up":true,"ipv4":["192.168.1.23/24"],"dns":["127.0.0.3","127.0.0.2"]}],"wifi":"wlan0","predefinita":"wlan0"}`)
	r.Dial = g.dialDNS
	ctx, stop := context.WithTimeout(context.Background(), 900*time.Millisecond)
	defer stop()
	if nomi, err := r.LookupAddr(ctx, "192.168.1.9"); err != nil || len(nomi) != 1 || nomi[0] != "nas." {
		t.Errorf("con il primo DNS spento: %v, %v", nomi, err)
	}
	dici(t, g, soloMobile)
	if _, err := r.LookupIP(context.Background(), "ip4", "stampante.prova.lan."); err == nil || !strings.Contains(err.Error(), errSenzaDNS.Error()) {
		t.Errorf("senza Wi-Fi non si chiede a nessuno: %v", err)
	}
}

func sentita(d *scan.WifiData, bssid string) *scan.Bss {
	i := slices.IndexFunc(d.Networks, func(b scan.Bss) bool { return b.BSSID == bssid })
	if i < 0 {
		return nil
	}
	return &d.Networks[i]
}

func TestWifi(t *testing.T) {
	g, _ := nuovo(t, esempio(t)...)
	d, err := g.Wifi(context.Background(), false)
	if err != nil || d.Error != "" || d.Source != "android" || len(d.Networks) != 5 {
		t.Fatalf("%v: %+v", err, d)
	}
	k := d.Connected
	if k.SSID != "Casa" || k.BSSID != "aa:bb:cc:dd:ee:ff" || *k.RssiDbm != -54 || k.RxMbps != 780 || k.TxMbps != 866 || k.Phy != "802.11ax" || k.Band != "5" || k.Channel != 36 || k.WidthMhz != 80 || k.Auth != "WPA3-Personal" || k.Interface != "Wi-Fi" {
		t.Errorf("collegamento: %+v", k)
	}
	casa := sentita(d, "aa:bb:cc:dd:ee:ff")
	if !casa.Connected || casa.WidthMhz != 80 || casa.CenterChannel != 42 || casa.Security.Protocol != "wpa2/wpa3" || casa.Security.PMF != "capable" || casa.BssLoad == nil || casa.BssLoad.Stations != 6 || casa.BssLoad.UtilizationPct != 25 || casa.Country != "IT" || casa.Roaming == nil || !casa.Roaming.V {
		t.Errorf("rete di casa: %+v %+v %+v %+v", casa, casa.Security, casa.BssLoad, casa.Roaming)
	}
	if v := sentita(d, "10:20:30:40:50:60"); v.WidthMhz != 40 || v.CenterChannel != 9 || v.Phy != "802.11n" || !v.Security.WPS || v.Connected {
		t.Errorf("rete vicina: %+v %+v", v, v.Security)
	}
	if v := sentita(d, "10:20:30:40:50:70"); v.Security.Protocol != "open" {
		t.Errorf("rete aperta: %+v", v.Security)
	}
	// Senza elementi (Android 10): larghezza, standard e sicurezza vengono da quello che dice Android.
	if v := sentita(d, "10:20:30:40:50:80"); v.Band != "6" || v.WidthMhz != 320 || v.Phy != "802.11be" || v.Channel != 37 || v.CenterChannel != 31 || v.Security.Protocol != "wpa3" || v.Security.PMF != "required" {
		t.Errorf("rete a 6 GHz: %+v %+v", v, v.Security)
	}
}

const (
	senzaPermesso = `{"tipo":"wifi","acceso":true,"posizione":"no","posizioneAccesa":true,"collegata":{"ssid":"<unknown ssid>","bssid":"02:00:00:00:00:00","rssi":-61,"freq":5955,"tx":1200,"rx":-1,"standard":8,"sicurezza":-1}}`
	scollegato    = `{"tipo":"wifi","acceso":true,"posizione":"precisa","posizioneAccesa":true}`
)

func TestWifiQuandoManca(t *testing.T) {
	g, _ := nuovo(t)
	if _, err := g.Wifi(context.Background(), false); !errors.Is(err, errMuto) {
		t.Errorf("senza «wifi»: %v", err)
	}
	reti := esempio(t)[3]
	dici(t, g, senzaPermesso, reti)
	d, err := g.Wifi(context.Background(), true)
	if err != nil || d.Error != noPermesso || !strings.Contains(d.Error, "permesso di posizione") || d.Networks == nil || len(d.Networks) != 0 {
		t.Fatalf("senza permesso: %v %+v", err, d)
	}
	if k := d.Connected; k.SSID != "" || k.BSSID != "" || *k.RssiDbm != -61 || k.Channel != 1 || k.Band != "6" || k.TxMbps != 1200 || k.RxMbps != 0 || k.Phy != "802.11be" || k.Auth != "" {
		t.Errorf("senza permesso il segnale resta: %+v", k)
	}
	for riga, vuole := range map[string]string{
		strings.Replace(senzaPermesso, `"posizione":"no"`, `"posizione":"approssimativa"`, 1): noPreciso,
		strings.Replace(scollegato, `"posizioneAccesa":true`, `"posizioneAccesa":false`, 1):   noAccesa,
		`{"tipo":"wifi","acceso":false,"posizione":"precisa","posizioneAccesa":true}`:         noSpento,
	} {
		dici(t, g, riga)
		if d, err := g.Wifi(context.Background(), true); err != nil || d.Error != vuole || len(d.Networks) != 0 {
			t.Errorf("%s: %v %+v", riga, err, d)
		}
	}
	// Il segnaposto del segnale non è un segnale.
	dici(t, g, `{"tipo":"wifi","acceso":true,"posizione":"precisa","posizioneAccesa":true,"collegata":{"ssid":"Casa","bssid":"aa:bb:cc:dd:ee:01","rssi":-127,"freq":0}}`)
	if d, _ := g.Wifi(context.Background(), false); d.Connected == nil || d.Connected.RssiDbm != nil || d.Connected.Band != "" {
		t.Errorf("segnale non letto: %+v", d.Connected)
	}
}

// rispondi fa il guscio: quando l'agente chiede una ricerca, dice le righe date con il suo identificativo.
func rispondi(t *testing.T, g *guscio, s *scritto, n int, righe ...string) {
	go func() {
		for range 400 {
			if v := s.righe(); len(v) >= n && strings.Contains(v[n-1], `"cerca"`) {
				id := v[n-1][strings.Index(v[n-1], `"id":`)+5:]
				id = id[:strings.IndexAny(id, ",}")]
				for _, r := range righe {
					if err := g.riga([]byte(strings.Replace(r, "ID", id, 1))); err != nil {
						t.Error(err)
					}
				}
				return
			}
			time.Sleep(5 * time.Millisecond)
		}
		t.Error("l'agente non ha chiesto la ricerca")
	}()
}

func TestCerca(t *testing.T) {
	const partita = `{"tipo":"cercata","id":ID,"partita":true}`
	fresche := func(eta string) string {
		return `{"tipo":"reti","fresche":true,"reti":[{"ssid":"Bar","bssid":"10:00:00:00:00:01","rssi":-70,"freq":2412,"etaMs":` + eta + `}]}`
	}
	ctx := context.Background()
	g, s := nuovo(t, scollegato)
	n := 0
	prova := func(nome string, vuole string, righe ...string) {
		t.Helper()
		n++
		rispondi(t, g, s, n, righe...)
		err := g.cerca(ctx)
		if detto := ""; err != nil {
			if detto = err.Error(); detto != vuole {
				t.Errorf("%s: %q, atteso %q", nome, detto, vuole)
			}
		} else if vuole != "" {
			t.Errorf("%s: riuscita, atteso %q", nome, vuole)
		}
	}
	prova("riuscita", "", partita, fresche("30"))
	prova("prima l'elenco vecchio e poi quello nuovo", "", partita, fresche("60000"), fresche("30"))
	for perche, vuole := range map[string]string{"limite": noLimite, "permesso": noPermesso, "posizione": noAccesa, "spento": noSpento} {
		prova(perche, vuole, `{"tipo":"cercata","id":ID,"partita":false,"perche":"`+perche+`"}`, fresche("60000"))
	}
	// L'elenco arrivato alla fine non ha niente di nuovo (o il telefono non dà le età giuste): si dice, non si aspetta
	// ancora. E se dice che non è fresco, la ricerca è fallita.
	n++
	rispondi(t, g, s, n, partita, fresche("60000"))
	time.AfterFunc(700*time.Millisecond, func() { dici(t, g, fresche("50000")) })
	if err := g.cerca(ctx); err == nil || err.Error() != noNuove {
		t.Errorf("niente di nuovo: %v", err)
	}
	n++
	rispondi(t, g, s, n, partita)
	time.AfterFunc(700*time.Millisecond, func() { dici(t, g, strings.Replace(fresche("60000"), "true", "false", 1)) })
	if err := g.cerca(ctx); err == nil || err.Error() != noFinita {
		t.Errorf("ricerca fallita: %v", err)
	}
	if v := g.vicine(); len(v) != 1 || v[0].AgeMs < 60000 {
		t.Errorf("dopo un rifiuto l'elenco resta, con la sua età: %+v", v)
	}
	// Con il limite l'analisi mostra le reti di prima e lo dice; quelle di dieci minuti fa no.
	n++
	rispondi(t, g, s, n, `{"tipo":"cercata","id":ID,"partita":false,"perche":"limite"}`)
	if d, _ := g.Wifi(ctx, true); len(d.Networks) != 1 || !strings.Contains(d.Error, noLimite) || !strings.Contains(d.Error, "ultima ricerca riuscita") {
		t.Errorf("con il limite: %+v", d)
	}
	n++
	// L'elenco va dato prima del rifiuto: dopo, l'analisi può aver già letto quello di prima.
	rispondi(t, g, s, n, fresche("600000"), `{"tipo":"cercata","id":ID,"partita":false,"perche":"limite"}`)
	if d, _ := g.Wifi(ctx, true); len(d.Networks) != 0 || d.Error != noLimite {
		t.Errorf("reti di dieci minuti fa: %+v", d)
	}
	dici(t, g, `{"tipo":"sfondo","si":true}`)
	if err := g.cerca(ctx); err == nil || err.Error() != noSfondo || len(s.righe()) != n {
		t.Errorf("in secondo piano non si chiede: %v", err)
	}
	dici(t, g, `{"tipo":"sfondo","si":false}`, senzaPermesso)
	if err := g.cerca(ctx); err == nil || err.Error() != noPermesso || len(s.righe()) != n {
		t.Errorf("senza permesso non si chiede: %v", err)
	}
	dici(t, g, scollegato)
	corto, stop := context.WithTimeout(ctx, 30*time.Millisecond)
	defer stop()
	if err := g.cerca(corto); !errors.Is(err, context.DeadlineExceeded) {
		t.Errorf("annullata: %v", err)
	}
	if len(g.risposte) != 0 {
		t.Errorf("risposte tenute per niente: %v", g.risposte)
	}
}

func TestGuarda(t *testing.T) {
	g, s := nuovo(t, esempio(t)...)
	g.lettiPrima = 2 * time.Second
	leggi := func() { dici(t, g, esempio(t)[2]) }
	time.AfterFunc(50*time.Millisecond, leggi)
	a, err := g.apri()
	if err != nil {
		t.Fatal(err)
	}
	time.AfterFunc(20*time.Millisecond, leggi)
	b, err := g.apri()
	if err != nil {
		t.Fatal(err)
	}
	k, err := a.Link()
	if err != nil || k.SSID != "Casa" || *k.RssiDbm != -54 || k.RxKbps != 780000 || k.TxKbps != 866000 || k.Channel != 36 || k.FreqMhz != 5180 || k.Phy != "802.11ax" || k.Nascosto {
		t.Errorf("collegamento: %+v, %v", k, err)
	}
	if a.Gateway() != "192.168.77.1" {
		t.Errorf("router: %q", a.Gateway())
	}
	if _, err := a.Contatori(); !errors.Is(err, winapi.ErrUnsupported) {
		t.Errorf("contatori: %v", err)
	}
	dici(t, g, scollegato, scollegato)
	if _, err := a.Link(); !errors.Is(err, survey.ErrNotConnected) {
		t.Errorf("scollegato: %v", err)
	}
	if a.Cadute() != 1 || a.Cadute() != 0 {
		t.Error("una caduta sola, contata una volta")
	}
	dici(t, g, senzaPermesso)
	if k, err := a.Link(); err != nil || !k.Nascosto || *k.RssiDbm != -61 {
		t.Errorf("nome nascosto: %+v, %v", k, err)
	}
	if v, err := a.Networks(); err == nil || err.Error() != noPermesso || v != nil {
		t.Errorf("reti senza permesso: %v, %v", v, err)
	}
	g.wifiAlle = time.Now().Add(-2 * ferma)
	if _, err := a.Link(); err == nil || err.Error() != noLetture {
		t.Errorf("letture ferme: %v", err)
	}
	dici(t, g, `{"tipo":"sfondo","si":true}`)
	if _, err := a.Link(); err == nil || err.Error() != noDavanti {
		t.Errorf("app in secondo piano: %v", err)
	}
	a.Close()
	a.Close()
	if v := s.righe(); len(v) != 1 || v[0] != `{"ogniMs":1000,"tipo":"guarda"}` {
		t.Errorf("con uno che guarda ancora: %v", v)
	}
	b.Close()
	if v := s.righe(); len(v) != 2 || v[1] != `{"ogniMs":0,"tipo":"guarda"}` {
		t.Errorf("quando non guarda più nessuno: %v", v)
	}
	// Un guscio che non manda letture si dice subito, e non si continua a chiedere.
	g.lettiPrima = 30 * time.Millisecond
	if _, err := g.apri(); err == nil || err.Error() != noLetture {
		t.Errorf("guscio muto: %v", err)
	}
	if v := s.righe(); v[len(v)-1] != `{"ogniMs":0,"tipo":"guarda"}` {
		t.Errorf("dopo l'errore: %v", v)
	}
}

// La salute si chiede con un numero, e vale solo la risposta con quel numero.
func TestSalute(t *testing.T) {
	g, detto := nuovo(t, `{"tipo":"salute","id":9,"memoria":{"totale":1,"libera":1}}`)
	type esito struct {
		d   *scan.PhoneData
		err error
	}
	fatto := make(chan esito, 1)
	go func() {
		d, err := g.Telefono(context.Background())
		fatto <- esito{d, err}
	}()
	for len(detto.righe()) == 0 {
		time.Sleep(time.Millisecond)
	}
	if v := detto.righe()[0]; v != `{"id":1,"tipo":"salute"}` {
		t.Fatalf("chiesto %s", v)
	}
	dici(t, g, `{"tipo":"salute","id":1,"spazio":{"totale":128000000000,"libero":23400000000},"batteria":{"percento":87,"stato":2,"presa":2,"salute":2,"decimi":314,`+
		`"millivolt":4123,"cicli":212,"microampereora":3900000,"mancaMs":1800000},"memoria":{"totale":7969177600,"libera":3221225472,"poca":true},`+
		`"sistema":{"caldo":3,"risparmio":true,"patch":"2026-11-05","accesoMs":93600000,"blocco":true,"core":8,"chip":"Qualcomm SM8550"}}`)
	e := <-fatto
	b, _ := json.Marshal(e.d)
	voluto := `{"storage":{"totalGB":128,"freeGB":23.4},"battery":{"levelPct":87,"status":"charging","plugged":"usb","health":"good","tempC":31.4,"voltageV":4.12,"cycles":212,` +
		`"chargeMAh":3900,"fullInMin":30},"memory":{"totalMB":7600,"availableMB":3072,"low":true},"system":{"thermal":3,"powerSave":true,"patch":"2026-11-05","uptimeSec":93600,` +
		`"screenLock":true,"cores":8,"chip":"Qualcomm SM8550"}}`
	if e.err != nil || string(b) != voluto {
		t.Errorf("salute: %v\n %s\n %s", e.err, b, voluto)
	}
}

// Quello che Android non sa non diventa un numero: niente zero gradi, niente processore «unknown».
func TestSaluteAMeta(t *testing.T) {
	d := saluteDa(&msgSalute{Batteria: &msgBatteria{Percento: 40, Stato: 1, Salute: 1}, Sistema: &msgSistema{Patch: "x", Chip: "unknown"}})
	if b, _ := json.Marshal(d); string(b) != `{"battery":{"levelPct":40},"system":{"thermal":0,"powerSave":false,"screenLock":false}}` {
		t.Errorf("salute a metà: %s", b)
	}
	g, _ := nuovo(t)
	g.attesaSalute = 20 * time.Millisecond
	if d, err := g.Telefono(context.Background()); d != nil || err == nil || !strings.Contains(err.Error(), "come sta il telefono") {
		t.Errorf("senza risposta: %+v, %v", d, err)
	}
	// Una risposta vuota non è una misura riuscita.
	go func() {
		time.Sleep(5 * time.Millisecond)
		_ = g.riga([]byte(`{"tipo":"salute","id":2}`))
	}()
	g.attesaSalute = 5 * time.Second
	if d, err := g.Telefono(context.Background()); d != nil || err == nil {
		t.Errorf("risposta vuota: %+v, %v", d, err)
	}
}

func TestSicurezza(t *testing.T) {
	for c, vuole := range map[string]string{
		"[ESS]": "open", "[WEP][ESS]": "wep", "[WPA-PSK-TKIP][ESS]": "wpa", "[WPA2-PSK-CCMP-128][RSN-PSK-CCMP-128][ESS]": "wpa2",
		"[WPA-PSK-TKIP+CCMP-128][WPA2-PSK-CCMP-128][ESS]": "wpa2", "[RSN-SAE-CCMP-128][MFPR][ESS]": "wpa3", "[RSN-PSK+SAE-CCMP-128][ESS]": "wpa2/wpa3",
		"[RSN-OWE-CCMP-128][ESS]": "owe", "[WPA2-EAP/SHA1-CCMP-128][ESS]": "wpa2", "[RSN-EAP_SUITE_B_192-GCMP-256][MFPR]": "wpa3",
	} {
		if s := sicurezza(c); s.Protocol != vuole {
			t.Errorf("%s: %q, atteso %q", c, s.Protocol, vuole)
		}
	}
}
