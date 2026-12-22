package mega

import (
	"crypto/aes"
	"crypto/cipher"
	"encoding/base64"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestCodiceNelCorpo(t *testing.T) {
	for _, p := range []struct {
		corpo string
		n     int
		ok    bool
	}{{" -9 ", -9, true}, {"-15\n", -15, true}, {"-", 0, false}, {"abc", 0, false}, {"", 0, false}, {"-9x", 0, false}, {"9", 0, false}, {"-0", 0, false}} {
		if n, ok := codiceNelCorpo([]byte(p.corpo)); n != p.n || ok != p.ok {
			t.Errorf("%q: %d %v, atteso %d %v", p.corpo, n, ok, p.n, p.ok)
		}
	}
}

func TestCasuale32(t *testing.T) {
	if casuale32() == casuale32() {
		t.Error("due numeri casuali uguali di fila")
	}
}

// server risponde a ogni richiesta con la funzione data; il client di prova punta lì.
func server(t *testing.T, f http.HandlerFunc) *Mega {
	t.Helper()
	s := httptest.NewServer(f)
	t.Cleanup(s.Close)
	m := New().SetLogger(nil)
	m.SetAPIUrl(s.URL)
	m.SetRetries(0)
	m.k = make([]byte, 16)
	return m
}

func TestChildren(t *testing.T) {
	m := New()
	if _, err := m.FS.Children(nil); err != EARGS {
		t.Errorf("senza nodo: %v", err)
	}
	n := &Node{fs: m.FS, hash: "a", children: []*Node{{hash: "b"}, {hash: "c"}}}
	if _, err := m.FS.Children(n); err != ENOENT {
		t.Errorf("nodo sparito: %v", err)
	}
	m.FS.lookup["a"] = n
	f, err := m.FS.Children(n)
	if err != nil || len(f) != 2 {
		t.Fatalf("figli: %v %v", f, err)
	}
	// L'elenco è una copia: gli eventi del server possono cambiare quello vero mentre lo si scorre.
	n.removeChild(n.children[0])
	if f[0].hash != "b" || f[1].hash != "c" {
		t.Error("l'elenco restituito è cambiato con quello del nodo")
	}
}

func TestFerma(t *testing.T) {
	var richieste atomic.Int32
	m := server(t, func(w http.ResponseWriter, r *http.Request) {
		richieste.Add(1)
		w.WriteHeader(500)
	})
	m.Ferma()
	fatto := make(chan struct{})
	go func() {
		m.pollEvents()
		close(fatto)
	}()
	select {
	case <-fatto:
	case <-time.After(5 * time.Second):
		t.Fatal("pollEvents gira ancora")
	}
	if n := richieste.Load(); n != 0 {
		t.Errorf("%d richieste dopo Ferma", n)
	}
}

// Anche chi sta ancora provando smette: ogni tentativo è l'impronta di 12 MB, e con l'annullamento non serve più.
func TestFermaLaProvaDiCalcolo(t *testing.T) {
	m := New()
	time.AfterFunc(50*time.Millisecond, m.Ferma)
	token := base64.RawURLEncoding.EncodeToString(make([]byte, 48))
	if v, err := solveHashCashChallenge(m.vita, token, 0, time.Minute, 2); err == nil { // 0: ne va bene uno su mezzo miliardo
		t.Errorf("risolta con %q", v)
	}
	for fine := time.Now().Add(3 * time.Second); ; time.Sleep(10 * time.Millisecond) {
		b := make([]byte, 1<<20)
		if !strings.Contains(string(b[:runtime.Stack(b, true)]), "gencash") {
			return
		}
		if time.Now().After(fine) {
			t.Fatal("il PC fa ancora la prova di calcolo")
		}
	}
}

func TestLogout(t *testing.T) {
	var corpo string
	m := server(t, func(w http.ResponseWriter, r *http.Request) {
		b := make([]byte, 100)
		n, _ := r.Body.Read(b)
		corpo = string(b[:n])
		w.Write([]byte("[0]"))
	})
	if err := m.Logout(); err != nil {
		t.Fatal(err)
	}
	if corpo != `[{"a":"sml"}]` {
		t.Errorf("comando mandato: %s", corpo)
	}
}

// Una risposta «-5» del server dei file è un errore, non la chiave che chiude il caricamento.
func TestPezzoRifiutato(t *testing.T) {
	m := server(t, func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/cs") {
			w.Write([]byte(`[{"p":"http://` + r.Host + `/ul/1"}]`))
			return
		}
		w.Write([]byte("-5"))
	})
	u, err := m.NewUpload(&Node{fs: m.FS, hash: "radice"}, "x", 3)
	if err != nil {
		t.Fatal(err)
	}
	var pezzo *PezzoRifiutato
	if err := u.UploadChunk(0, []byte("abc")); !errors.As(err, &pezzo) || !errors.Is(err, EFAILED) {
		t.Errorf("pezzo rifiutato: %v", err)
	}
	if len(u.completion_handle) != 0 {
		t.Errorf("il codice di errore è diventato la chiave di chiusura: %q", u.completion_handle)
	}
}

// Attributi malformati (una cartella condivisa da altri può averne) danno un errore invece di chiudere il programma.
func TestAttributiRotti(t *testing.T) {
	for _, a := range []string{"", "AAAA", "AAAAAAAAAAAAAAAAAAAAAAAAAAA"} {
		if _, err := decryptAttr(make([]byte, 16), a); !errors.Is(err, EBADATTR) {
			t.Errorf("%q: %v", a, err)
		}
	}
	giusto, err := encryptAttr(make([]byte, 16), FileAttr{"così.txt"})
	if err != nil {
		t.Fatal(err)
	}
	if a, err := decryptAttr(make([]byte, 16), giusto); err != nil || a.Name != "così.txt" {
		t.Errorf("attributo buono: %q %v", a.Name, err)
	}
}

// Con -race: un evento del server riscrive il nodo mentre lo si scarica.
func TestNodoCambiatoMentreScarica(t *testing.T) {
	m := server(t, func(w http.ResponseWriter, r *http.Request) { w.Write([]byte("abc")) })
	src := &Node{fs: m.FS, meta: NodeMeta{key: make([]byte, 16), iv: make([]byte, 16), mac: make([]byte, 8)}}
	d := &Download{m: m, src: src, resourceUrl: m.baseurl, chunks: getChunkSizes(3), chunk_macs: make([][]byte, 1), iv: make([]byte, 16)}
	var err error
	if d.aes_block, err = aes.NewCipher(src.meta.key); err != nil {
		t.Fatal(err)
	}
	d.mac_enc = cipher.NewCBCEncrypter(d.aes_block, zero_iv)
	fine := make(chan struct{})
	basta := make(chan struct{})
	go func() {
		defer close(fine)
		for {
			select {
			case <-basta:
				return
			default:
				m.FS.mutex.Lock()
				src.meta = NodeMeta{key: make([]byte, 16), iv: make([]byte, 16), mac: make([]byte, 8)}
				m.FS.mutex.Unlock()
			}
		}
	}()
	for range 20 {
		if _, err := d.DownloadChunk(0); err != nil {
			t.Error(err)
			break
		}
		if err := d.Finish(); err != EMACMISMATCH && err != nil {
			t.Error(err)
			break
		}
	}
	close(basta)
	<-fine
}

// Una richiesta non riuscita dice perché: nell'originale l'errore si perdeva e chi chiamava vedeva solo «unexpected end
// of JSON input».
func TestErroreVero(t *testing.T) {
	for _, p := range []struct {
		stato    int
		hashcash string
	}{{500, ""}, {402, ""}, {402, "1:300:x:y"}} {
		m := server(t, func(w http.ResponseWriter, r *http.Request) {
			if p.hashcash != "" {
				w.Header().Set("X-Hashcash", p.hashcash)
			}
			w.WriteHeader(p.stato)
		})
		_, err := m.GetQuota()
		var s StatoHTTP
		if !errors.As(err, &s) || int(s) != p.stato {
			t.Errorf("risposta %d %q: %v", p.stato, p.hashcash, err)
		}
	}
	m := server(t, nil)
	m.SetAPIUrl("http://127.0.0.1:1")
	var rete *net.OpError
	if _, err := m.GetQuota(); !errors.As(err, &rete) {
		t.Errorf("server spento: %v", err)
	}
}

// Il ciclo degli eventi non martella il server quando risponde male, e finisce con la sessione.
func TestEventi(t *testing.T) {
	for _, p := range []struct {
		corpo  string
		stato  int
		finito bool
	}{{"-3", 200, false}, {"[]", 200, false}, {`{"w":"SERVER/wait"}`, 200, false}, {"", 500, false}, {"-15", 200, true}, {"-16", 200, true}} {
		t.Run(fmt.Sprint(p.stato, p.corpo), func(t *testing.T) {
			t.Parallel()
			var richieste atomic.Int32
			m := server(t, func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path == "/sc" {
					richieste.Add(1)
				}
				w.WriteHeader(p.stato)
				w.Write([]byte(strings.ReplaceAll(p.corpo, "SERVER", "http://"+r.Host)))
			})
			fatto := make(chan struct{})
			go func() {
				m.pollEvents()
				close(fatto)
			}()
			select {
			case <-fatto:
				if !p.finito {
					t.Errorf("%q: il ciclo è finito da solo", p.corpo)
				}
			case <-time.After(1100 * time.Millisecond):
				if p.finito {
					t.Errorf("%q: il ciclo continua a sessione finita", p.corpo)
				}
			}
			if n := richieste.Load(); n < 1 || n > 4 {
				t.Errorf("%q %d: %d richieste in un secondo", p.corpo, p.stato, n)
			}
			m.Ferma()
			<-fatto
		})
	}
}
