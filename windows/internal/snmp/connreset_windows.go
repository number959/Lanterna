//go:build windows

package snmp

import (
	"net"
	"syscall"
	"unsafe"
)

// reportClosedPort riaccende sul socket UDP la segnalazione della porta
// chiusa, che Go spegne su Windows (SIO_UDP_CONNRESET): così l'ICMP "port
// unreachable" arriva come WSAECONNRESET (10054) e describe lo riconosce,
// invece di aspettare la scadenza. Se non riesce, resta l'attesa.
func reportClosedPort(c net.Conn) {
	sc, ok := c.(syscall.Conn)
	if !ok {
		return
	}
	rc, err := sc.SyscallConn()
	if err != nil {
		return
	}
	_ = rc.Control(func(fd uintptr) {
		on, n := uint32(1), uint32(0)
		_ = syscall.WSAIoctl(syscall.Handle(fd), syscall.SIO_UDP_CONNRESET, (*byte)(unsafe.Pointer(&on)), uint32(unsafe.Sizeof(on)), nil, 0, &n, nil, 0)
	})
}
