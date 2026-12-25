//go:build linux

package main

import (
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"net"
	"time"
	"unsafe"

	"golang.org/x/sys/unix"

	"lanterna/internal/cronometro"
	"lanterna/internal/infra"
	"lanterna/internal/winapi"
)

// icmp apre un socket ICMP senza privilegi, come il comando ping di Android, legato alla scheda da misurare. Gli errori
// (TTL scaduto, pacchetto troppo grande, nessuno a quell'indirizzo) arrivano nella coda degli errori del socket.
func (g *guscio) icmp() (int, error) {
	fd, err := unix.Socket(unix.AF_INET, unix.SOCK_DGRAM|unix.SOCK_CLOEXEC|unix.SOCK_NONBLOCK, unix.IPPROTO_ICMP)
	if err != nil {
		return -1, fmt.Errorf("Android non lascia fare il ping: %w", err)
	}
	if err = g.legaFd(fd); err == nil {
		if err = unix.SetsockoptInt(fd, unix.IPPROTO_IP, unix.IP_RECVERR, 1); err == nil {
			err = unix.SetsockoptInt(fd, unix.IPPROTO_IP, unix.IP_RECVTTL, 1)
		}
	}
	if err != nil {
		unix.Close(fd)
		return -1, fmt.Errorf("ping non disponibile: %w", err)
	}
	return fd, nil
}

// arrivo è una risposta o un errore letto dal socket.
type arrivo struct {
	seq    uint16
	esito  winapi.EchoResult
	quando time.Duration
}

// arrivi legge tutto quello che c'è, risposte ed errori, senza aspettare. L'errore del socket si azzera: è di un ping già
// partito, e resterebbe attaccato al prossimo invio.
func arrivi(fd int, passato func() time.Duration, prendi func(arrivo)) {
	buf, oob := make([]byte, 2048), make([]byte, 512)
	for _, coda := range []int{unix.MSG_ERRQUEUE, 0} {
		for {
			n, on, _, da, err := unix.Recvmsg(fd, buf, oob, coda|unix.MSG_DONTWAIT)
			if errors.Is(err, unix.EAGAIN) {
				break
			}
			if err != nil {
				if coda == 0 && !errors.Is(err, unix.EINTR) {
					continue // l'errore in sospeso, che leggendolo si azzera
				}
				if errors.Is(err, unix.EINTR) {
					continue
				}
				break
			}
			if n < 8 {
				continue
			}
			a := arrivo{seq: binary.BigEndian.Uint16(buf[6:]), quando: passato()}
			if coda != 0 {
				var ok bool
				if a.esito, ok = errore(oob[:on]); ok {
					prendi(a)
				}
				continue
			}
			if buf[0] != 0 {
				continue
			}
			a.esito.Status = winapi.EchoOK
			if s, ok := da.(*unix.SockaddrInet4); ok {
				a.esito.From = net.IPv4(s.Addr[0], s.Addr[1], s.Addr[2], s.Addr[3]).To4()
			}
			cm, _ := unix.ParseSocketControlMessage(oob[:on])
			for _, m := range cm {
				if m.Header.Level == unix.IPPROTO_IP && m.Header.Type == unix.IP_TTL && len(m.Data) >= 4 {
					a.esito.TTL = int(binary.NativeEndian.Uint32(m.Data))
				}
			}
			prendi(a)
		}
	}
	_, _ = unix.GetsockoptInt(fd, unix.SOL_SOCKET, unix.SO_ERROR)
}

// errore legge sock_extended_err e, subito dopo, l'indirizzo di chi lo ha mandato.
func errore(oob []byte) (winapi.EchoResult, bool) {
	const lungo = int(unsafe.Sizeof(unix.SockExtendedErr{}))
	cm, _ := unix.ParseSocketControlMessage(oob)
	for _, m := range cm {
		if m.Header.Level != unix.IPPROTO_IP || m.Header.Type != unix.IP_RECVERR || len(m.Data) < lungo+8 {
			continue
		}
		origine, tipo, codice := m.Data[4], m.Data[5], m.Data[6]
		numero := unix.Errno(binary.NativeEndian.Uint32(m.Data))
		r := winapi.EchoResult{Status: winapi.EchoUnreachable, Err: numero}
		if origine != unix.SO_EE_ORIGIN_LOCAL {
			r.From = net.IP(append([]byte(nil), m.Data[lungo+4:lungo+8]...))
		}
		switch {
		case origine == unix.SO_EE_ORIGIN_ICMP && tipo == 11:
			r.Status = winapi.EchoTTLExpired
		case numero == unix.EMSGSIZE, origine == unix.SO_EE_ORIGIN_ICMP && tipo == 3 && codice == 4:
			r.Status = winapi.EchoTooBig
		}
		return r, true
	}
	return winapi.EchoResult{}, false
}

func richiesta(seq uint16, dati int) []byte {
	b := make([]byte, 8+dati)
	b[0] = 8 // echo; identificativo e somma di controllo li mette il sistema
	binary.BigEndian.PutUint16(b[6:], seq)
	for i := range b[8:] {
		b[8+i] = byte('a' + i%23) // gli stessi dati del ping di Windows
	}
	return b
}

// invia manda il pacchetto. Un errore può essere rimasto lì da un ping di prima: si svuota la coda e si riprova.
func invia(fd int, b []byte, dst net.IP, svuota func()) (err error) {
	a := &unix.SockaddrInet4{Addr: [4]byte(dst.To4())}
	for range 10 {
		err = unix.Sendto(fd, b, 0, a)
		if err == nil || errors.Is(err, unix.EMSGSIZE) || pieni(err) {
			return err
		}
		svuota()
	}
	return err
}

// pieni: non c'è posto adesso, tra poco sì.
func pieni(err error) bool {
	return errors.Is(err, unix.EAGAIN) || errors.Is(err, unix.ENOBUFS) || errors.Is(err, unix.ENOMEM)
}

func attendi(fd int, quanto time.Duration) {
	if quanto > 0 {
		_, _ = unix.Poll([]unix.PollFd{{Fd: int32(fd), Events: unix.POLLIN}}, int((quanto+time.Millisecond-1)/time.Millisecond))
	}
}

// ping è un socket per i ping uno alla volta: tempi, percorso (TTL) e MTU (bit DF).
type ping struct {
	fd  int
	seq uint16
}

func (g *guscio) NewPinger() (winapi.Pinger, error) {
	fd, err := g.icmp()
	if err != nil {
		return nil, err // non un *ping nil dentro l'interfaccia
	}
	return &ping{fd: fd}, nil
}

func (p *ping) Close() { unix.Close(p.fd) }

func (p *ping) Echo(dst net.IP, ttl, size int, df bool, timeout time.Duration) winapi.EchoResult {
	guasto := func(err error) winapi.EchoResult { return winapi.EchoResult{Status: winapi.EchoError, Err: err} }
	if dst.To4() == nil {
		return guasto(errors.New("il ping va solo verso indirizzi IPv4"))
	}
	mtu := unix.IP_PMTUDISC_DONT
	if df {
		mtu = unix.IP_PMTUDISC_PROBE
	}
	if err := errors.Join(unix.SetsockoptInt(p.fd, unix.IPPROTO_IP, unix.IP_TTL, ttl), unix.SetsockoptInt(p.fd, unix.IPPROTO_IP, unix.IP_MTU_DISCOVER, mtu)); err != nil {
		return guasto(err)
	}
	p.seq++
	b := richiesta(p.seq, size)
	passato := cronometro.Parte()
	fine := func() bool { return passato() >= timeout }
	for {
		err := invia(p.fd, b, dst, func() { arrivi(p.fd, passato, func(arrivo) {}) })
		if err == nil {
			break
		}
		if errors.Is(err, unix.EMSGSIZE) {
			return winapi.EchoResult{Status: winapi.EchoTooBig}
		}
		if !pieni(err) || fine() {
			return guasto(err)
		}
		time.Sleep(time.Millisecond)
		passato = cronometro.Parte()
	}
	for !fine() {
		attendi(p.fd, timeout-passato())
		var r *winapi.EchoResult
		arrivi(p.fd, passato, func(a arrivo) {
			if a.seq == p.seq && r == nil {
				a.esito.RTT = a.quando
				r = &a.esito
			}
		})
		if r != nil {
			return *r
		}
	}
	return winapi.EchoResult{Status: winapi.EchoTimeout}
}

const (
	passo = 10 * time.Millisecond // un ping alla volta: il sistema dà al massimo 1000 errori al secondo
	// Per un indirizzo vuoto il sistema chiede tre volte «chi è?», una ogni 0,75-1 secondo, e poi dà l'errore. Se dopo questo
	// tempo l'errore non c'è, qualcuno a quell'indirizzo ha risposto.
	perErrore = 3400 * time.Millisecond
	giri      = 2 // il secondo è per chi dormiva
)

// giro cerca chi c'è fra gli indirizzi con un socket solo (infra.Prims.Giro). Chi risponde al ping si trova subito; per
// un indirizzo vuoto arriva l'errore EHOSTUNREACH; chi non dà né l'una né l'altro c'è, ma tace.
func (g *guscio) giro(ctx context.Context, ips []net.IP, fatti func(int)) ([]infra.Esito, error) {
	fd, err := g.icmp()
	if err != nil {
		return nil, err
	}
	defer unix.Close(fd)
	// Un ping verso un indirizzo vuoto occupa posto finché non arriva l'errore, e un errore che non trova posto si perde:
	// quell'indirizzo sembrerebbe occupato. Il sistema dà quello che può.
	_ = unix.SetsockoptInt(fd, unix.SOL_SOCKET, unix.SO_SNDBUF, 1<<20)
	_ = unix.SetsockoptInt(fd, unix.SOL_SOCKET, unix.SO_RCVBUF, 1<<20)

	type voce struct {
		partito        [giri]time.Duration
		invii          int
		inCoda, chiusa bool
		vuoto, esiste  bool // esito dell'ultimo invio
		risposta       *infra.Esito
	}
	voci := make([]voce, len(ips))
	var coda []int
	for i := range voci {
		coda, voci[i].inCoda = append(coda, i), true
	}
	primi, chiuse, falliti := 0, 0, 0
	var ultimo error
	chiudi := func(v *voce) {
		if !v.chiusa {
			v.chiusa = true
			chiuse++
		}
	}
	passato := cronometro.Parte()
	leggi := func() {
		arrivi(fd, passato, func(a arrivo) {
			i, n := int(a.seq&1023), int(a.seq>>10) // infra.Plan si ferma a una /22: 1022 indirizzi
			if i >= len(voci) || n >= voci[i].invii {
				return
			}
			v := &voci[i]
			switch suo := a.esito.From.Equal(ips[i]); {
			case a.esito.Status == winapi.EchoOK && suo && v.risposta == nil:
				v.risposta = &infra.Esito{IP: ips[i], RTT: a.quando - v.partito[n], TTL: a.esito.TTL}
				chiudi(v)
			case a.esito.Status == winapi.EchoOK:
			case suo:
				v.esiste = true // l'errore l'ha mandato proprio lui
			case n == v.invii-1:
				v.vuoto = true
			}
		})
	}
	// Se il posto non si libera mai si finisce lo stesso, con quello che si è trovato.
	limite := time.Duration(len(ips)*giri)*passo + giri*perErrore + 10*time.Second
	var prossimo time.Duration
	for chiuse < len(voci) && passato() < limite {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		leggi()
		ora := passato()
		for i := range voci {
			v := &voci[i]
			if v.chiusa || v.inCoda || !v.vuoto && !v.esiste && ora-v.partito[v.invii-1] < perErrore {
				continue
			}
			if v.invii < giri {
				coda, v.inCoda = append(coda, i), true
			} else {
				chiudi(v)
			}
		}
		for len(coda) > 0 && voci[coda[0]].chiusa { // ha risposto mentre aspettava il secondo giro
			coda = coda[1:]
		}
		if len(coda) > 0 && ora >= prossimo {
			i := coda[0]
			v := &voci[i]
			err := invia(fd, richiesta(uint16(v.invii<<10|i), 32), ips[i], leggi)
			prossimo = max(prossimo, ora-5*passo) + passo // un ritardo si recupera, a piccoli gruppi: se no i 10 secondi non bastano
			if !pieni(err) {
				coda, v.inCoda = coda[1:], false
				v.partito[v.invii] = ora
				if v.invii++; v.invii == 1 {
					primi++
				}
				if v.vuoto, v.esiste = false, false; err != nil {
					v.vuoto, falliti, ultimo = true, falliti+1, err
				}
			}
		}
		fatti((primi + chiuse) / 2)
		attesa := 20 * time.Millisecond
		if len(coda) > 0 {
			attesa = prossimo - passato()
		}
		attendi(fd, attesa)
	}
	// Un elenco a metà sembrerebbe intero.
	if falliti > 0 {
		return nil, fmt.Errorf("i ping non partono, o la rete è caduta a metà: %w", ultimo)
	}
	if chiuse < len(voci) {
		return nil, errors.New("il telefono manda i ping troppo piano: non è finita in tempo")
	}
	var out []infra.Esito
	for i, v := range voci {
		switch {
		case v.risposta != nil:
			out = append(out, *v.risposta)
		case v.chiusa && !v.vuoto:
			out = append(out, infra.Esito{IP: ips[i], Tace: true})
		}
	}
	return out, ctx.Err()
}
