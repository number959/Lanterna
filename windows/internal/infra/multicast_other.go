//go:build !windows

package infra

import (
	"net"
	"syscall"
)

// multicastInterface manda le domande dalla scheda esaminata: con il solo indirizzo locale, un telefono con i dati mobili
// accesi le manderebbe all'operatore.
func multicastInterface(c *net.UDPConn, local net.IP) {
	ip4 := local.To4()
	rc, err := c.SyscallConn()
	if ip4 == nil || err != nil {
		return
	}
	_ = rc.Control(func(fd uintptr) {
		_ = syscall.SetsockoptInet4Addr(int(fd), syscall.IPPROTO_IP, syscall.IP_MULTICAST_IF, [4]byte(ip4))
	})
}
