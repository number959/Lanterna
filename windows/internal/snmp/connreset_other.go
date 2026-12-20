//go:build !windows

package snmp

import "net"

// reportClosedPort: fuori da Windows la porta UDP chiusa si segnala già.
func reportClosedPort(net.Conn) {}
