package main

import (
	"encoding/binary"
	"net"
	"os"
	"time"
	"unsafe"

	"golang.org/x/sys/unix"

	"lanterna/internal/cronometro"
	"lanterna/internal/winapi"
)

// ping manda echo ICMP senza privilegi (SOCK_DGRAM + IPPROTO_ICMP), come il comando ping di Android. Le risposte dei
// router ("TTL scaduto", "troppo grande") arrivano dalla coda degli errori: così funzionano anche percorso e MTU.
type ping struct {
	fd  int
	seq uint16
}

func nuovoPing() (winapi.Pinger, error) {
	fd, err := unix.Socket(unix.AF_INET, unix.SOCK_DGRAM|unix.SOCK_CLOEXEC, unix.IPPROTO_ICMP)
	if err != nil {
		return nil, os.NewSyscallError("socket", err)
	}
	for _, o := range []int{unix.IP_RECVERR, unix.IP_RECVTTL} {
		if err := unix.SetsockoptInt(fd, unix.IPPROTO_IP, o, 1); err != nil {
			unix.Close(fd)
			return nil, os.NewSyscallError("setsockopt", err)
		}
	}
	return &ping{fd: fd}, nil
}

func (p *ping) Close() { unix.Close(p.fd) }

func (p *ping) Echo(dst net.IP, ttl, size int, df bool, timeout time.Duration) winapi.EchoResult {
	guasto := func(err error) winapi.EchoResult { return winapi.EchoResult{Status: winapi.EchoError, Err: err} }
	mtu := unix.IP_PMTUDISC_DONT
	if df {
		mtu = unix.IP_PMTUDISC_PROBE
	}
	if err := unix.SetsockoptInt(p.fd, unix.IPPROTO_IP, unix.IP_TTL, ttl); err != nil {
		return guasto(err)
	}
	if err := unix.SetsockoptInt(p.fd, unix.IPPROTO_IP, unix.IP_MTU_DISCOVER, mtu); err != nil {
		return guasto(err)
	}
	p.seq++
	b := make([]byte, 8+size)
	b[0] = 8 // richiesta di echo; identificativo e somma di controllo li mette il sistema
	binary.BigEndian.PutUint16(b[6:], p.seq)
	a := &unix.SockaddrInet4{}
	copy(a.Addr[:], dst.To4())
	passato := cronometro.Parte()
	if err := unix.Sendto(p.fd, b, 0, a); err == unix.EMSGSIZE {
		return winapi.EchoResult{Status: winapi.EchoTooBig}
	} else if err != nil {
		return guasto(err)
	}
	buf, oob := make([]byte, 2048), make([]byte, 512)
	for {
		resta := timeout - passato()
		if resta <= 0 {
			return winapi.EchoResult{Status: winapi.EchoTimeout}
		}
		fds := []unix.PollFd{{Fd: int32(p.fd), Events: unix.POLLIN}}
		if n, err := unix.Poll(fds, int(resta/time.Millisecond)+1); err == unix.EINTR || n == 0 {
			continue
		} else if err != nil {
			return guasto(err)
		}
		rtt := passato()
		if fds[0].Revents&unix.POLLERR != 0 {
			n, on, _, _, err := unix.Recvmsg(p.fd, buf, oob, unix.MSG_ERRQUEUE|unix.MSG_DONTWAIT)
			if err != nil || n < 8 || binary.BigEndian.Uint16(buf[6:]) != p.seq {
				continue
			}
			if r, ok := errore(oob[:on]); ok {
				r.RTT = rtt
				return r
			}
			continue
		}
		n, on, _, da, err := unix.Recvmsg(p.fd, buf, oob, unix.MSG_DONTWAIT)
		if err != nil || n < 8 || buf[0] != 0 || binary.BigEndian.Uint16(buf[6:]) != p.seq {
			continue
		}
		r := winapi.EchoResult{Status: winapi.EchoOK, RTT: rtt}
		if s, ok := da.(*unix.SockaddrInet4); ok {
			r.From = net.IP(s.Addr[:])
		}
		cm, _ := unix.ParseSocketControlMessage(oob[:on])
		for _, m := range cm {
			if m.Header.Level == unix.IPPROTO_IP && m.Header.Type == unix.IP_TTL && len(m.Data) >= 4 {
				r.TTL = int(binary.NativeEndian.Uint32(m.Data))
			}
		}
		return r
	}
}

// errore legge sock_extended_err e, subito dopo, l'indirizzo di chi ha risposto.
func errore(oob []byte) (winapi.EchoResult, bool) {
	cm, _ := unix.ParseSocketControlMessage(oob)
	for _, m := range cm {
		const lungo = int(unsafe.Sizeof(unix.SockExtendedErr{}))
		if m.Header.Level != unix.IPPROTO_IP || m.Header.Type != unix.IP_RECVERR || len(m.Data) < lungo+8 {
			continue
		}
		e := (*unix.SockExtendedErr)(unsafe.Pointer(&m.Data[0]))
		r := winapi.EchoResult{Status: winapi.EchoUnreachable, From: net.IP(append([]byte(nil), m.Data[lungo+4:lungo+8]...))}
		switch {
		case e.Origin == unix.SO_EE_ORIGIN_LOCAL:
			r.From = nil
			if unix.Errno(e.Errno) == unix.EMSGSIZE {
				r.Status = winapi.EchoTooBig
			}
		case e.Type == 11:
			r.Status = winapi.EchoTTLExpired
		case e.Type == 3 && e.Code == 4:
			r.Status = winapi.EchoTooBig
		}
		return r, true
	}
	return winapi.EchoResult{}, false
}
