//go:build linux

package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/cookiejar"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"

	"golang.org/x/sys/unix"

	"lanterna/internal/infra"
	"lanterna/internal/rete"
	"lanterna/internal/scan"
	"lanterna/internal/winapi"
)

// Le prove di questo file girano su una rete finta: una scheda TAP in uno spazio di rete separato, dove non c'è nessuna rete
// vera. Il programma di prova si rilancia lì dentro da solo; dove il sistema non lo permette si salta, dicendolo.

const dentro = "POLARIS_RETE_FINTA"

// comeSulTelefono rilancia la prova nella rete finta e torna false; lì dentro torna true.
func comeSulTelefono(t *testing.T) bool {
	t.Helper()
	if os.Getenv(dentro) != "" {
		return true
	}
	c := exec.Command(os.Args[0], "-test.run=^"+t.Name()+"$", "-test.v", "-test.timeout=5m")
	c.Env = append(os.Environ(), dentro+"=1")
	c.SysProcAttr = &syscall.SysProcAttr{Cloneflags: syscall.CLONE_NEWNET, Pdeathsig: syscall.SIGKILL}
	if os.Geteuid() != 0 {
		c.SysProcAttr.Cloneflags |= syscall.CLONE_NEWUSER
		c.SysProcAttr.UidMappings = []syscall.SysProcIDMap{{ContainerID: 0, HostID: os.Getuid(), Size: 1}}
		c.SysProcAttr.GidMappings = []syscall.SysProcIDMap{{ContainerID: 0, HostID: os.Getgid(), Size: 1}}
	}
	out, err := c.CombinedOutput()
	if _, partito := err.(*exec.ExitError); err != nil && !partito {
		t.Skip("qui non si può fare uno spazio di rete separato: ", err)
	}
	if i := bytes.Index(out, []byte("SALTA: ")); i >= 0 {
		t.Skip(strings.SplitN(string(out[i:]), "\n", 2)[0])
	}
	t.Logf("%s", out)
	if err != nil {
		t.Fail()
	}
	return false
}

// lan è la rete 192.168.77.0/24 vista dal telefono (.10). chi dice che cosa fa ogni indirizzo.
type lan struct {
	f    *os.File
	mu   sync.Mutex
	chi  func(h byte) comportamento
	arp  map[byte]int
	ping map[byte]int
}

type comportamento int

const (
	assente comportamento = iota
	risponde
	tace  // esiste (risponde all'ARP), ma non al ping
	dorme // risponde al ping solo la seconda volta
)

func nuovaLan(t *testing.T) *lan {
	t.Helper()
	salta := func(cosa string, err error) {
		if err != nil {
			t.Skipf("SALTA: qui non si può fare una rete finta (%s: %v)", cosa, err)
		}
	}
	fd, err := unix.Open("/dev/net/tun", unix.O_RDWR|unix.O_CLOEXEC|unix.O_NONBLOCK, 0)
	salta("/dev/net/tun", err)
	r, _ := unix.NewIfreq("lan0")
	r.SetUint16(unix.IFF_TAP | unix.IFF_NO_PI)
	salta("scheda TAP", unix.IoctlIfreq(fd, unix.TUNSETIFF, r))
	s, err := unix.Socket(unix.AF_INET, unix.SOCK_DGRAM|unix.SOCK_CLOEXEC, 0)
	salta("socket", err)
	defer unix.Close(s)
	metti := func(cosa, nome string, req uint, v any) {
		r, _ := unix.NewIfreq(nome)
		switch v := v.(type) {
		case uint16:
			r.SetUint16(v)
		case []byte:
			_ = r.SetInet4Addr(v)
		}
		salta(cosa, unix.IoctlIfreq(s, req, r))
	}
	metti("indirizzo", "lan0", unix.SIOCSIFADDR, []byte{192, 168, 77, 10})
	metti("maschera", "lan0", unix.SIOCSIFNETMASK, []byte{255, 255, 255, 0})
	metti("accensione", "lan0", unix.SIOCSIFFLAGS, uint16(unix.IFF_UP|unix.IFF_RUNNING))
	metti("lo", "lo", unix.SIOCSIFFLAGS, uint16(unix.IFF_UP|unix.IFF_RUNNING))
	salta("ping senza privilegi", os.WriteFile("/proc/sys/net/ipv4/ping_group_range", []byte("0 0"), 0))
	_ = os.WriteFile("/proc/sys/net/ipv4/neigh/lan0/retrans_time_ms", []byte("750"), 0) // il Wi-Fi di Android
	l := &lan{f: os.NewFile(uintptr(fd), "lan0")}
	l.cambia(func(byte) comportamento { return assente })
	go l.gira()
	t.Cleanup(func() { l.f.Close() })
	return l
}

func (l *lan) cambia(chi func(h byte) comportamento) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.chi, l.arp, l.ping = chi, map[byte]int{}, map[byte]int{}
}

func (l *lan) gira() {
	b := make([]byte, 2048)
	for {
		n, err := l.f.Read(b)
		if err != nil {
			return
		}
		f := append([]byte(nil), b[:n]...)
		if n >= 42 && f[12] == 8 && f[13] == 6 && f[21] == 1 { // ARP: chi ha questo indirizzo?
			h := f[41]
			l.mu.Lock()
			chi := l.chi(h)
			l.arp[h]++
			l.mu.Unlock()
			if chi == assente || f[38] != 192 || f[40] != 77 {
				continue
			}
			mac := []byte{2, 0, 0, 0, 0, h}
			r := append(append(append([]byte{}, f[6:12]...), mac...), 8, 6, 0, 1, 8, 0, 6, 4, 0, 2)
			r = append(append(append(append(r, mac...), f[38:42]...), f[22:28]...), f[28:32]...)
			time.AfterFunc(5*time.Millisecond, func() { _, _ = l.f.Write(r) })
			continue
		}
		if n < 42 || f[12] != 8 || f[13] != 0 || f[14] != 0x45 {
			continue
		}
		h := f[33]
		l.mu.Lock()
		chi := l.chi(h)
		if f[23] == unix.IPPROTO_ICMP && (f[22] == 1 || f[20]&0x40 != 0 && n > 1414) { // TTL finito; più di 1400 byte con il bit DF
			corpo := []byte{11, 0, 0, 0, 0, 0, 0, 0}
			if f[22] != 1 {
				corpo = []byte{3, 4, 0, 0, 0, 0, 1400 >> 8, 1400 & 255}
			}
			corpo = append(corpo, f[14:42]...)
			binary.BigEndian.PutUint16(corpo[2:], somma(corpo))
			l.mu.Unlock()
			l.manda(f, []byte{192, 168, 77, 1}, 64, corpo)
			continue
		}
		if f[23] == unix.IPPROTO_ICMP && f[34] == 8 {
			l.ping[h]++
		}
		volte := l.ping[h]
		l.mu.Unlock()
		if chi == assente {
			continue
		}
		var corpo []byte
		switch {
		case f[23] == unix.IPPROTO_ICMP && f[34] == 8 && (chi == risponde || chi == dorme && volte > 1):
			corpo = append([]byte{0, 0, 0, 0}, f[38:]...)
			binary.BigEndian.PutUint16(corpo[2:], somma(corpo))
		case f[23] == unix.IPPROTO_TCP && f[47]&2 != 0 && chi != tace: // porta chiusa
			tcp := make([]byte, 20)
			copy(tcp, f[36:38])
			copy(tcp[2:], f[34:36])
			binary.BigEndian.PutUint32(tcp[8:], binary.BigEndian.Uint32(f[38:])+1)
			tcp[12], tcp[13] = 5<<4, 0x14
			finto := append(append(append([]byte{}, f[30:34]...), f[26:30]...), 0, 6, 0, 20)
			binary.BigEndian.PutUint16(tcp[16:], somma(append(finto, tcp...)))
			corpo = tcp
		default:
			continue
		}
		ttl := byte(64)
		if h%2 == 0 {
			ttl = 128
		}
		l.manda(f, f[30:34], ttl, corpo)
	}
}

// manda risponde alla trama f, da quell'indirizzo.
func (l *lan) manda(f, da []byte, ttl byte, corpo []byte) {
	ip := []byte{0x45, 0, 0, 0, 0, 0, 0, 0, ttl, f[23], 0, 0}
	ip = append(append(ip, da...), f[26:30]...)
	binary.BigEndian.PutUint16(ip[2:], uint16(20+len(corpo)))
	binary.BigEndian.PutUint16(ip[10:], somma(ip))
	r := append(append(append(append([]byte{}, f[6:12]...), f[:6]...), 8, 0), append(ip, corpo...)...)
	time.AfterFunc(8*time.Millisecond, func() { _, _ = l.f.Write(r) })
}

func somma(b []byte) uint16 {
	var t uint32
	for i := 0; i < len(b); i += 2 {
		t += uint32(b[i]) << 8
		if i+1 < len(b) {
			t += uint32(b[i+1])
		}
	}
	for t>>16 != 0 {
		t = t>>16 + t&0xffff
	}
	return ^uint16(t)
}

// reteDiProva: chi c'è in ufficio. 25 rispondono, 10 tacciono, 3 dormono; tutti gli altri 215 indirizzi sono vuoti.
func reteDiProva(h byte) comportamento {
	switch {
	case h == 1 || h >= 100 && h < 124:
		return risponde
	case h >= 200 && h < 210:
		return tace
	case h >= 240 && h < 243:
		return dorme
	}
	return assente
}

const suLan0 = `{"tipo":"rete","schede":[{"name":"lan0","description":"Wi-Fi","kind":"wifi","up":true,"ipv4":["192.168.77.10/24"],"gateways":["192.168.77.1"],"dns":["192.168.77.1"],"mtu":1500}],"wifi":"lan0","predefinita":"lan0"}`

func TestScansione(t *testing.T) {
	if !comeSulTelefono(t) {
		return
	}
	l := nuovaLan(t)
	g, _ := nuovo(t, suLan0)
	rete.Dispositivo, rete.Control = "telefono", g.lega
	p := infra.Native()
	p.NewPinger, p.Giro, p.Neighbors = g.NewPinger, g.giro, nil
	p.LookupAddr = func(context.Context, string) ([]string, error) { return nil, os.ErrNotExist }
	cerca := func(ctx context.Context) (*scan.Inventory, time.Duration, error) {
		inizio, ultimo := time.Now(), 0
		var pronto time.Duration
		opt := infra.Prudent
		opt.Workers = 16
		inv, err := infra.Inventory(ctx, infra.InventoryRequest{CIDR: "192.168.77.10/24", Gateway: "192.168.77.1"}, p, opt, func(fase string, fatti, tutti int) {
			if fase != "ping" {
				return
			}
			if fatti < ultimo || fatti > tutti || tutti != 253 {
				t.Errorf("avanzamento: %d dopo %d, su %d", fatti, ultimo, tutti)
			}
			ultimo, pronto = fatti, time.Since(inizio)
		})
		return inv, pronto, err
	}

	// Una rete vuota: nessun fantasma. È la prima, perché dopo il sistema ricorda per un po' chi ha risposto all'ARP.
	if inv, tempo, err := cerca(context.Background()); err != nil || len(inv.Hosts) != 1 || inv.Note == "" || tempo > 10*time.Second {
		t.Errorf("rete vuota: %v, %d dispositivi in %.1f s, nota %q", err, len(inv.Hosts), tempo.Seconds(), inv.Note)
	}
	l.cambia(reteDiProva)
	inv, tempo, err := cerca(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	con, senza := 0, 0
	for _, h := range inv.Hosts {
		n := net.ParseIP(h.IP).To4()[3]
		switch {
		case n == 10: // il telefono stesso, come il PC sul PC
		case h.RttMs != nil:
			con++
			if c := reteDiProva(n); c != risponde && c != dorme || h.TTL != 64+64*int(1-n%2) || *h.RttMs < 1 || *h.RttMs > 500 {
				t.Errorf("%s: %v ms, TTL %d", h.IP, *h.RttMs, h.TTL)
			}
		default:
			senza++
			if reteDiProva(n) != tace {
				t.Errorf("%s non esiste, o risponde: è un fantasma", h.IP)
			}
		}
	}
	t.Logf("trovati %d che rispondono e %d che tacciono in %.1f s; nota: %q", con, senza, tempo.Seconds(), inv.Note)
	if con != 28 || senza != 10 || tempo > 10*time.Second {
		t.Errorf("attesi 28 e 10 in meno di 10 s")
	}
	l.mu.Lock()
	for h, v := range l.ping {
		if v > giri {
			t.Errorf("%d: %d ping, al massimo %d", h, v, giri)
		}
	}
	l.mu.Unlock()

	// Un router che risponde all'ARP per tutti: gli indirizzi muti non sono 252 apparecchi.
	l.cambia(func(h byte) comportamento {
		if h == 1 {
			return risponde
		}
		return tace
	})
	if inv, _, err = cerca(context.Background()); err != nil || len(inv.Hosts) != 2 || inv.Note == "" {
		t.Errorf("proxy ARP: %v, %d dispositivi, nota %q", err, len(inv.Hosts), inv.Note)
	}
	// Annullata a metà: si ferma subito.
	ctx, stop := context.WithTimeout(context.Background(), 700*time.Millisecond)
	defer stop()
	inizio := time.Now()
	if _, _, err = cerca(ctx); err == nil || time.Since(inizio) > 1500*time.Millisecond {
		t.Errorf("annullata: %v dopo %s", err, time.Since(inizio))
	}
	// Il Wi-Fi cade a metà: niente elenco a metà spacciato per intero.
	time.AfterFunc(700*time.Millisecond, func() { l.f.Close() })
	if _, _, err = cerca(context.Background()); err == nil || !strings.Contains(err.Error(), "a metà") {
		t.Errorf("Wi-Fi caduto: %v", err)
	}
}

func TestPing(t *testing.T) {
	if !comeSulTelefono(t) {
		return
	}
	l := nuovaLan(t)
	l.cambia(reteDiProva)
	g, _ := nuovo(t, suLan0)
	p, err := g.NewPinger()
	if err != nil {
		t.Fatal(err)
	}
	defer p.Close()
	ip := func(h byte) net.IP { return net.IPv4(192, 168, 77, h) }

	// Tutto esce dalla scheda del Wi-Fi, anche se per il telefono la strada predefinita è un'altra.
	rete.Control = g.lega
	legata := func(fd int) string {
		s, _ := unix.GetsockoptString(fd, unix.SOL_SOCKET, unix.SO_BINDTODEVICE)
		return s
	}
	if s := legata(p.(*ping).fd); s != "lan0" {
		t.Errorf("il ping esce da %q", s)
	}
	c, err := rete.DialContext(context.Background(), "udp", "192.168.77.1:53")
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	rc, _ := c.(*net.UDPConn).SyscallConn()
	_ = rc.Control(func(fd uintptr) {
		if s := legata(int(fd)); s != "lan0" {
			t.Errorf("le connessioni escono da %q", s)
		}
	})
	dici(t, g, strings.Replace(suLan0, `"predefinita":"lan0"`, `"predefinita":"rmnet0"`, 1))
	if ads, err := g.Adapters(); err != nil || ads[0].Name != "lan0" {
		t.Errorf("Wi-Fi senza Internet e socket legati: %v, %+v", err, ads)
	}
	if _, err := os.Stat("/proc/net/if_inet6"); err == nil { // un router che dà come DNS il suo indirizzo locale IPv6
		dici(t, g, strings.Replace(suLan0, `"dns":["192.168.77.1"]`, `"dns":["fe80::1%lan0"]`, 1))
		if c, err := g.dialDNS(context.Background(), "udp", ""); err != nil {
			t.Errorf("DNS IPv6: %v", err)
		} else {
			c.Close()
		}
	}
	dici(t, g, suLan0)

	if r := p.Echo(ip(1), 64, 32, false, time.Second); r.Status != winapi.EchoOK || r.TTL != 64 || r.RTT < 5*time.Millisecond || r.RTT > 500*time.Millisecond || !r.From.Equal(ip(1)) {
		t.Errorf("chi risponde: %+v", r)
	}
	if r := p.Echo(ip(200), 64, 32, false, 100*time.Millisecond); r.Status != winapi.EchoTimeout {
		t.Errorf("chi tace: %+v", r)
	}
	if r := p.Echo(ip(1), 64, 1473, true, time.Second); r.Status != winapi.EchoTooBig {
		t.Errorf("1501 byte con il bit DF: %+v", r)
	}
	if r := p.Echo(ip(1), 64, 1372, true, time.Second); r.Status != winapi.EchoOK {
		t.Errorf("1400 byte con il bit DF: %+v", r)
	}
	if r := p.Echo(ip(1), 64, 1373, true, time.Second); r.Status != winapi.EchoTooBig || !r.From.Equal(ip(1)) {
		t.Errorf("1401 byte, e la strada ne porta 1400: %+v", r)
	}
	if r := p.Echo(ip(1), 64, 1472, false, time.Second); r.Status != winapi.EchoOK {
		t.Errorf("1500 byte senza il bit DF: %+v", r)
	}
	if r := p.Echo(ip(105), 1, 32, false, time.Second); r.Status != winapi.EchoTTLExpired || !r.From.Equal(ip(1)) || r.RTT < 5*time.Millisecond {
		t.Errorf("un passo del percorso: %+v", r)
	}
	// L'errore di un indirizzo vuoto arriva quando si sta già chiedendo a un altro: non deve toccarlo.
	if r := p.Echo(ip(50), 64, 32, false, 10*time.Millisecond); r.Status != winapi.EchoTimeout {
		t.Errorf("chi non c'è, senza aspettare: %+v", r)
	}
	for fine := time.Now().Add(3 * time.Second); time.Now().Before(fine); {
		if r := p.Echo(ip(1), 64, 32, false, time.Second); r.Status != winapi.EchoOK {
			t.Fatalf("mentre arriva l'errore di un altro: %+v", r)
		}
	}
	if r := p.Echo(ip(51), 64, 32, false, 4*time.Second); r.Status != winapi.EchoUnreachable {
		t.Errorf("chi non c'è: %+v", r)
	}
	if r := p.Echo(net.ParseIP("fe80::1"), 64, 32, false, time.Second); r.Status != winapi.EchoError {
		t.Errorf("IPv6: %+v", r)
	}
}

// agente è l'eseguibile vero, con il guscio fatto da questa prova.
type agente struct {
	t      *testing.T
	cmd    *exec.Cmd
	in     io.WriteCloser
	righe  chan map[string]any
	errori *scritto
	web    *http.Client
	base   string
}

func avvia(t *testing.T) *agente {
	t.Helper()
	exe := os.Getenv("POLARIS_AGENTE") // un altro eseguibile da provare: quello per Android sotto qemu
	if exe == "" {
		exe = filepath.Join(t.TempDir(), "libpolaris.so")
		if out, err := exec.Command("go", "build", "-o", exe, ".").CombinedOutput(); err != nil {
			t.Fatalf("go build: %v\n%s", err, out)
		}
	}
	dati := t.TempDir()
	a := &agente{t: t, cmd: exec.Command(exe, "--dati", dati), righe: make(chan map[string]any, 100), errori: new(scritto)}
	a.cmd.Env = []string{"TZ=Europe/Rome", "TMPDIR=" + dati, "HOME=" + dati}
	a.cmd.Stderr = a.errori
	a.in, _ = a.cmd.StdinPipe()
	out, _ := a.cmd.StdoutPipe()
	if err := a.cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { a.in.Close(); _ = a.cmd.Process.Kill() })
	go func() {
		defer close(a.righe)
		for s := bufio.NewScanner(out); s.Scan(); {
			var v map[string]any
			if err := json.Unmarshal(s.Bytes(), &v); err != nil {
				t.Errorf("su stdout solo righe del contratto: %q", s.Text())
			}
			a.righe <- v
		}
	}()
	return a
}

func (a *agente) dici(righe ...string) {
	for _, r := range righe {
		fmt.Fprintln(a.in, r)
	}
}

func (a *agente) aspetta(tipo string) map[string]any {
	a.t.Helper()
	for {
		select {
		case v, ok := <-a.righe:
			if !ok {
				a.t.Fatalf("l'agente si è chiuso aspettando %q: %s", tipo, a.errori.String())
			}
			if v["tipo"] == tipo {
				return v
			}
		case <-time.After(15 * time.Second):
			a.t.Fatalf("l'agente non dice %q: %s", tipo, a.errori.String())
		}
	}
}

func (a *agente) chiedi(metodo, percorso, corpo string, v any) int {
	a.t.Helper()
	r, _ := http.NewRequest(metodo, a.base+percorso, strings.NewReader(corpo))
	if corpo != "" {
		r.Header.Set("Content-Type", "application/json")
	}
	if metodo != "GET" {
		r.Header.Set("Origin", a.base)
	}
	res, err := a.web.Do(r)
	if err != nil {
		a.t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	if v != nil {
		if err := json.Unmarshal(b, v); err != nil {
			a.t.Fatalf("%s %s: %v: %.300s", metodo, percorso, err, b)
		}
	}
	return res.StatusCode
}

// entra apre la pagina con la chiave data una volta sola: da lì in poi c'è il cookie.
func (a *agente) entra() {
	a.t.Helper()
	pronto := a.aspetta("pronto")["indirizzo"].(string)
	a.base = pronto[:strings.Index(pronto, "/?k=")]
	a.web = &http.Client{Timeout: 10 * time.Second}
	if n := a.chiedi("GET", "/api/info", "", nil); n != 403 {
		a.t.Errorf("senza cookie: %d, atteso 403", n)
	}
	jar, _ := cookiejar.New(nil)
	a.web.Jar = jar
	if res, err := a.web.Get(pronto); err != nil || res.StatusCode != 200 {
		a.t.Fatalf("la pagina: %v, %v", res, err)
	}
	ladro := &http.Client{Timeout: 10 * time.Second}
	ladro.Jar, _ = cookiejar.New(nil)
	if res, err := ladro.Get(pronto); err != nil || len(ladro.Jar.Cookies(res.Request.URL)) != 0 {
		a.t.Error("la chiave vale due volte")
	}
}

func (a *agente) analisi() *scan.Scan {
	a.t.Helper()
	if n := a.chiedi("POST", "/api/scan", "", nil); n != 202 {
		a.t.Fatalf("POST /api/scan: %d", n)
	}
	for range 600 {
		var p struct {
			Running bool
		}
		if a.chiedi("GET", "/api/progress", "", &p); !p.Running {
			s := new(scan.Scan)
			a.chiedi("GET", "/api/scan", "", s)
			return s
		}
		time.Sleep(100 * time.Millisecond)
	}
	a.t.Fatal("l'analisi non finisce")
	return nil
}

func (a *agente) chiudi() {
	a.t.Helper()
	a.in.Close()
	fine := make(chan error, 1)
	go func() { fine <- a.cmd.Wait() }()
	select {
	case err := <-fine:
		if err != nil {
			a.t.Errorf("chiusura: %v: %s", err, a.errori.String())
		}
	case <-time.After(5 * time.Second):
		a.t.Error("chiuso il guscio, l'agente resta acceso")
	}
}

// localStorage è diviso per porta: tema, preferenze e mappa delle stanze si ritrovano solo se la porta è la stessa a ogni avvio.
func TestPorta(t *testing.T) {
	if !comeSulTelefono(t) {
		return
	}
	nuovaLan(t)
	apri := func() (*agente, string) {
		a := avvia(t)
		a.entra()
		return a, a.base[strings.LastIndex(a.base, ":")+1:]
	}
	uno, prima := apri()
	due, insieme := apri() // con l'altro ancora acceso
	uno.chiudi()
	due.chiudi()
	tre, dopo := apri()
	tre.chiudi()
	if prima != "28737" || dopo != prima || insieme == prima {
		t.Errorf("porte: %s, poi %s; insieme alla prima %s", prima, dopo, insieme)
	}
	if !strings.Contains(due.errori.String(), "28737") || uno.errori.String()+tre.errori.String() != "" {
		t.Errorf("stderr: %q, %q, %q", uno.errori.String(), due.errori.String(), tre.errori.String())
	}
}

// L'eseguibile vero con i soli dati mobili: non tocca nessuna rete, quindi gira dappertutto.
func TestAgente(t *testing.T) {
	a := avvia(t)
	a.dici("{rotta", strings.Repeat("x", rigaMassima+10), `{"tipo":"telefono","modello":"Samsung SM-S918B","android":"16","api":36}`, soloMobile, senzaPermesso,
		`{"tipo":"salute","id":1,"batteria":{"percento":87,"stato":3}}`)
	a.entra()
	var info map[string]any
	if n := a.chiedi("GET", "/api/info", "", &info); n != 200 || info["platform"] != "android" || info["host"] != "Samsung SM-S918B" || info["elevated"] == true {
		t.Errorf("info: %d %v", n, info)
	}
	for _, p := range []string{"/api/inventario", "/api/trasferimento", "/api/trasferimento/mega"} {
		if n := a.chiedi("GET", p, "", nil); n != 501 {
			t.Errorf("%s: %d, atteso 501", p, n)
		}
	}
	s := a.analisi()
	if s.Agent.Platform != "android" || s.Agent.Host != "Samsung SM-S918B" || s.Agent.OS != "Android 16 (API 36)" {
		t.Errorf("agent: %+v", s.Agent)
	}
	if len(s.Errors) != 1 || !strings.Contains(s.Errors[0].Message, "collega il telefono al Wi-Fi") {
		t.Errorf("errori: %+v", s.Errors)
	}
	if s.Phone == nil || s.Phone.Battery == nil || s.Phone.Battery.LevelPct != 87 { // anche senza una rete da misurare
		t.Errorf("salute del telefono: %+v", s.Phone)
	}
	a.chiudi()
	if e := a.errori.String(); !strings.Contains(e, "non valida") || !strings.Contains(e, "troppo lunga") {
		t.Errorf("stderr: %s", e)
	}
}

// Lo stesso eseguibile su una rete vera, finta: analisi, inventario e Wi-Fi in diretta, senza Internet.
func TestAgenteInRete(t *testing.T) {
	if !comeSulTelefono(t) {
		return
	}
	nuovaLan(t).cambia(reteDiProva)
	a := avvia(t)
	reti := esempio(t)
	a.dici(reti[0], suLan0, reti[2])
	a.entra()
	go func() { // il guscio: risponde a «guarda», a «cerca» e a «salute»
		var ogni <-chan time.Time
		for {
			select {
			case v, ok := <-a.righe:
				if !ok {
					return
				}
				switch v["tipo"] {
				case "cerca":
					a.dici(fmt.Sprintf(`{"tipo":"cercata","id":%v,"partita":true}`, v["id"]), reti[3])
				case "salute":
					a.dici(fmt.Sprintf(`{"tipo":"salute","id":%v,"memoria":{"totale":8000000000,"libera":3000000000}}`, v["id"]))
				case "guarda":
					if ogni = nil; v["ogniMs"].(float64) > 0 {
						ogni = time.Tick(time.Duration(v["ogniMs"].(float64)) * time.Millisecond)
					}
				}
			case <-ogni:
				a.dici(reti[2])
			}
		}
	}()

	inizio := time.Now()
	s := a.analisi()
	t.Logf("analisi in %.1f s; errori: %+v", time.Since(inizio).Seconds(), s.Errors)
	if s.Wifi == nil || s.Wifi.Connected == nil || s.Wifi.Connected.SSID != "Casa" || len(s.Wifi.Networks) != 5 || s.Wifi.Error != "" {
		t.Errorf("Wi-Fi: %+v", s.Wifi)
	}
	if s.Gateway == nil || s.Gateway.IP != "192.168.77.1" || s.Gateway.MAC != "" || s.Gateway.Ping == nil || s.Gateway.Ping.Received == 0 {
		t.Errorf("router: %+v", s.Gateway)
	}
	if s.PC != nil || s.LAN != nil || s.Firewall != nil {
		t.Error("nel rapporto del telefono ci sono parti del PC")
	}

	if n := a.chiedi("POST", "/api/inventory", `{"authorized":true}`, nil); n != 202 {
		t.Fatalf("inventario: %d", n)
	}
	var inv struct {
		Running     bool
		Done, Total int
		Error       string
		Result      *scan.Inventory
	}
	for inizio = time.Now(); time.Since(inizio) < time.Minute; time.Sleep(200 * time.Millisecond) {
		if a.chiedi("GET", "/api/inventory", "", &inv); !inv.Running {
			break
		}
	}
	if inv.Error != "" || inv.Result == nil || len(inv.Result.Hosts) != 39 { // 28 rispondono, 10 tacciono, e il telefono
		t.Fatalf("inventario: %+v", inv)
	}
	t.Logf("inventario di %d dispositivi in %.1f s", len(inv.Result.Hosts), float64(inv.Result.DurationMs)/1000)

	if n := a.chiedi("POST", "/api/wifi/diretta", "", nil); n != 202 {
		t.Fatalf("diretta: %d", n)
	}
	time.Sleep(2500 * time.Millisecond)
	var d struct {
		Letture []struct{ RssiDbm *int }
		Reti    []scan.Bss
		CercaNo string
		Motivo  string
	}
	a.chiedi("GET", "/api/wifi/diretta", "", &d)
	if len(d.Letture) < 2 || d.Letture[0].RssiDbm == nil || *d.Letture[0].RssiDbm != -54 || len(d.Reti) != 5 || d.CercaNo != "" || d.Motivo != "" {
		t.Errorf("diretta: %+v", d)
	}

	var stanza struct {
		Seconds int
		Running bool
		Error   string
		Result  *scan.SurveySample
	}
	if n := a.chiedi("POST", "/api/wifi/survey", `{"room":"Cucina"}`, &stanza); n != 202 || stanza.Seconds != 30 {
		t.Errorf("misura di una stanza: %d, %+v", n, stanza)
	}
	misura := func() {
		stanza.Running = true
		for inizio = time.Now(); stanza.Running && time.Since(inizio) < time.Minute; time.Sleep(200 * time.Millisecond) {
			a.chiedi("GET", "/api/wifi/survey", "", &stanza)
		}
	}
	a.chiedi("DELETE", "/api/wifi/survey", "", nil)
	misura()
	stanza.Error, stanza.Result = "", nil
	a.chiedi("POST", "/api/wifi/survey", `{"room":"Cucina","seconds":10}`, nil)
	if misura(); stanza.Error != "" || stanza.Result == nil || stanza.Result.SSID != "Casa" || stanza.Result.Scan == nil || stanza.Result.Scan.Error != "" {
		t.Errorf("stanza: %+v %+v", stanza, stanza.Result)
	}
	a.chiudi()
	if e := a.errori.String(); e != "" {
		t.Errorf("stderr: %s", e)
	}
}
