//go:build linux

package main

import (
	"encoding/json"
	"go/ast"
	"go/parser"
	"go/token"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// Sul telefono ogni socket passa da internal/rete: aperto in un altro modo può uscire dai dati mobili, e la misura direbbe
// il falso. E niente elenco delle schede fatto da Go: Android vieta netlink alle app. Chi fa eccezione sta qui, con il perché.
var eccezioni = map[string]string{
	"lanterna/internal/rete/rete.go":     "è il punto unico",
	"lanterna/internal/server/server.go": "la pagina, su 127.0.0.1",
	"lanterna/telefono/ping.go":          "il ping: legaFd lo lega alla scheda",
	"lanterna/telefono/rete.go":          "il socket di prova di siLega",
}

// soloPC: pacchetti compilati con il server che sul telefono nessuno chiama (HandlerTelefono risponde 501).
var soloPC = []string{"lanterna/internal/tools", "lanterna/internal/inventario", "lanterna/internal/asset", "lanterna/internal/trasferimento/mega", "github.com/t3rm1n4l/go-mega"}

var vietati = map[string][]string{
	"net": {"Dial", "DialTimeout", "DialTCP", "DialUDP", "DialIP", "Dialer", "Listen", "ListenTCP", "ListenUDP", "ListenIP", "ListenPacket", "ListenMulticastUDP", "ListenConfig",
		"Interfaces", "InterfaceAddrs", "InterfaceByName", "InterfaceByIndex"},
	"net/http":                     {"Get", "Post", "PostForm", "Head", "DefaultClient", "DefaultTransport"},
	"crypto/tls":                   {"Dial", "DialWithDialer", "Dialer"},
	"syscall":                      {"Socket"},
	"golang.org/x/sys/unix":        {"Socket"},
	"github.com/gorilla/websocket": {"DefaultDialer"},
}

// conGancio: queste strutture vanno bene solo se dicono da dove aprono i socket.
var conGancio = map[string]string{
	"net/http.Client": "Transport", "net/http.Transport": "DialContext", "github.com/gorilla/websocket.Dialer": "NetDialContext", "github.com/gosnmp/gosnmp.GoSNMP": "Control",
}

func TestOgniSocketDalPuntoUnico(t *testing.T) {
	c := exec.Command("go", "list", "-deps", "-json=ImportPath,Dir,GoFiles,Standard", ".")
	c.Env = append(os.Environ(), "GOOS=android", "GOARCH=arm64", "CGO_ENABLED=0")
	out, err := c.Output()
	if err != nil {
		t.Fatal(err)
	}
	visti := map[string]bool{}
	for d := json.NewDecoder(strings.NewReader(string(out))); ; {
		var p struct {
			ImportPath, Dir string
			GoFiles         []string
			Standard        bool
		}
		if err := d.Decode(&p); err == io.EOF {
			break
		} else if err != nil {
			t.Fatal(err)
		}
		if p.Standard || slices.Contains(soloPC, p.ImportPath) {
			continue
		}
		nostro := strings.HasPrefix(p.ImportPath, "lanterna/")
		for _, f := range p.GoFiles {
			nome := p.ImportPath + "/" + f
			for _, u := range usi(t, filepath.Join(p.Dir, f)) {
				// Delle librerie conta solo l'elenco delle schede: i loro socket li apriamo noi, con il gancio.
				if !nostro && !strings.Contains(u, "net.Interface") {
					continue
				}
				if visti[nome] = true; eccezioni[nome] == "" {
					t.Errorf("%s: %s senza passare da internal/rete", nome, u)
				}
			}
		}
	}
	for f := range eccezioni {
		if !visti[f] {
			t.Errorf("%s non ha più bisogno dell'eccezione", f)
		}
	}
}

func usi(t *testing.T, file string) (out []string) {
	f, err := parser.ParseFile(token.NewFileSet(), file, nil, parser.SkipObjectResolution)
	if err != nil {
		t.Fatal(err)
	}
	da := map[string]string{} // nome nel file -> pacchetto
	for _, i := range f.Imports {
		p, _ := strconv.Unquote(i.Path.Value)
		nome := p[strings.LastIndex(p, "/")+1:]
		if i.Name != nil {
			nome = i.Name.Name
		}
		da[nome] = p
	}
	chi := func(e ast.Expr) (string, string) {
		if s, ok := e.(*ast.SelectorExpr); ok {
			if x, ok := s.X.(*ast.Ident); ok {
				return da[x.Name], s.Sel.Name
			}
		}
		return "", ""
	}
	ast.Inspect(f, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.SelectorExpr:
			if p, s := chi(n); slices.Contains(vietati[p], s) {
				out = append(out, p+"."+s)
			}
		case *ast.CompositeLit:
			p, s := chi(n.Type)
			if campo := conGancio[p+"."+s]; campo != "" && !slices.ContainsFunc(n.Elts, func(e ast.Expr) bool {
				kv, ok := e.(*ast.KeyValueExpr)
				if !ok {
					return false
				}
				k, ok := kv.Key.(*ast.Ident)
				return ok && k.Name == campo
			}) {
				out = append(out, p+"."+s+" senza "+campo)
			}
		}
		return true
	})
	return
}
