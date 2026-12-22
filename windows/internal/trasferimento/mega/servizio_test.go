package mega

import (
	"bytes"
	"crypto/aes"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha512"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// servizio imita i server di MEGA quanto basta a go-mega (§21.2 di mega.md): accesso con la versione 2 dell'account,
// elenco, caricamento a pezzi, scaricamento, rinomina, cancellazione, eventi e uscita. I nomi e i contenuti restano
// cifrati come arrivano, come su MEGA.
type servizio struct {
	*httptest.Server
	basta chan struct{}

	mu          sync.Mutex
	email       string
	password    string
	codice      string // "" = senza verifica in due passaggi
	totale      int64
	maestra     []byte
	sessioni    map[string][]any // sid → gli eventi che non le ha ancora detto
	nodi        []*nodoRemoto
	caricamenti map[string]*pezziRemoti
	comandi     []string          // quelli ricevuti, nell'ordine
	agenti      map[string]bool   // gli User-Agent visti
	risposte    map[string][]byte // per numero di richiesta: MEGA ridà la stessa risposta a una richiesta ripetuta
	numero      int

	// guasto, se c'è, vede ogni richiesta prima del server: se restituisce true ha già risposto lui. Quello che farebbe
	// il server lo ottiene con servi.
	guasto func(cosa string, w http.ResponseWriter, r *http.Request) bool
}

type nodoRemoto struct {
	Hash   string `json:"h"`
	Madre  string `json:"p"`
	Utente string `json:"u"`
	Tipo   int    `json:"t"`
	Nome   string `json:"a"`
	Chiave string `json:"k"`
	Data   int64  `json:"ts"`
	Byte   int64  `json:"s"`
	dati   []byte
}

type pezziRemoti struct {
	dim   int64
	dati  []byte
	letti map[int64]bool
	arr   int64
}

var chiaveRSA = sync.OnceValue(func() *rsa.PrivateKey {
	k, err := rsa.GenerateKey(rand.Reader, 1024)
	if err != nil {
		panic(err)
	}
	return k
})

const (
	saleFinto     = "sale di prova 01"
	passwordFinta = "segretissima"
)

// chiaveFinta sono 100.000 giri di calcolo: si fanno una volta sola.
var chiaveFinta = sync.OnceValue(func() []byte {
	k, err := pbkdf2.Key(sha512.New, passwordFinta, []byte(saleFinto), 100000, 32)
	if err != nil {
		panic(err)
	}
	return k
})

func b64(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

// ecb cifra blocco per blocco, come MEGA fa con le chiavi.
func ecb(chiave, b []byte) []byte {
	c, err := aes.NewCipher(chiave)
	if err != nil {
		panic(err)
	}
	b = append(slices.Clone(b), make([]byte, (16-len(b)%16)%16)...)
	for i := 0; i < len(b); i += 16 {
		c.Encrypt(b[i:], b[i:i+16])
	}
	return b
}

func mpi(n *big.Int) []byte {
	return append([]byte{byte(n.BitLen() >> 8), byte(n.BitLen())}, n.Bytes()...)
}

func nuovoServizio(t *testing.T) *servizio {
	t.Helper()
	s := &servizio{basta: make(chan struct{}), email: "prova@example.com", password: passwordFinta, totale: 1 << 30,
		maestra: make([]byte, 16), sessioni: map[string][]any{}, caricamenti: map[string]*pezziRemoti{}, agenti: map[string]bool{}, risposte: map[string][]byte{}}
	rand.Read(s.maestra)
	for tipo, h := range map[int]string{2: "radice00", 3: "posta000", 4: "cestino0"} {
		s.nodi = append(s.nodi, &nodoRemoto{Hash: h, Utente: "utente00", Tipo: tipo, Data: 1700000000})
	}
	s.Server = httptest.NewServer(s)
	t.Cleanup(func() {
		close(s.basta)
		s.CloseClientConnections()
		s.Close()
	})
	return s
}

func (s *servizio) opzioni() OpzioniRete {
	return OpzioniRete{URLBase: s.URL, UserAgent: "STARNET-Polaris/prova (go-mega)"}
}

func (s *servizio) entra(t *testing.T) *account {
	t.Helper()
	c, err := Accedi(ctx, Accesso{Email: s.email, Password: s.password, Codice: s.codice}, s.opzioni())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(c.Esci)
	return c.(*account)
}

func (s *servizio) quante(comando string) (n int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, c := range s.comandi {
		if c == comando {
			n++
		}
	}
	return n
}

// seGuasto mette f davanti al server per le richieste di cosa («us», «/ul», «/sc»…).
func (s *servizio) seGuasto(cosa string, f func(w http.ResponseWriter, r *http.Request) bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.guasto = func(c string, w http.ResponseWriter, r *http.Request) bool { return c == cosa && f(w, r) }
}

// corpoDi legge il corpo di una richiesta e lo lascia da rileggere.
func corpoDi(r *http.Request) []byte {
	b, _ := io.ReadAll(r.Body)
	r.Body = io.NopCloser(bytes.NewReader(b))
	return b
}

func (s *servizio) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	corpo := corpoDi(r)
	cosa, _, _ := strings.Cut(r.URL.Path[min(1, len(r.URL.Path)):], "/")
	cosa = "/" + cosa
	var comando []struct {
		A string `json:"a"`
	}
	if cosa == "/cs" {
		if json.Unmarshal(corpo, &comando) != nil || len(comando) != 1 {
			http.Error(w, "comando", 400)
			return
		}
		cosa = comando[0].A
	}
	s.mu.Lock()
	s.comandi = append(s.comandi, cosa)
	s.agenti[r.UserAgent()] = true
	guasto := s.guasto
	s.mu.Unlock()
	if guasto == nil || !guasto(cosa, w, r) {
		s.servi(cosa, w, r)
	}
}

// eventiPer dice quanti eventi aspettano una sessione, e se la sessione c'è.
func (s *servizio) eventiPer(sid string) (int, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	v, c := s.sessioni[sid]
	return len(v), c
}

// servi fa quello che la richiesta chiede.
func (s *servizio) servi(cosa string, w http.ResponseWriter, r *http.Request) {
	corpo, pezzi := corpoDi(r), strings.Split(strings.Trim(r.URL.Path, "/"), "/")
	switch cosa {
	case "/sc":
		sid := r.URL.Query().Get("sid")
		n, c := s.eventiPer(sid)
		switch {
		case !c:
			io.WriteString(w, "-15")
		case n == 0:
			fmt.Fprintf(w, `{"w":"%s/wait/%s"}`, s.URL, sid)
		default:
			s.mu.Lock()
			defer s.mu.Unlock()
			json.NewEncoder(w).Encode(map[string]any{"a": s.sessioni[sid], "sn": "abc"})
			s.sessioni[sid] = nil
		}
	case "/wait": // resta in attesa finché succede qualcosa
		for range 250 {
			if n, c := s.eventiPer(pezzi[1]); n > 0 || !c {
				return
			}
			select {
			case <-s.basta:
				return
			case <-r.Context().Done():
				return
			case <-time.After(20 * time.Millisecond):
			}
		}
	case "/ul":
		inizio, _ := strconv.ParseInt(pezzi[2], 10, 64)
		s.mu.Lock()
		defer s.mu.Unlock()
		u := s.caricamenti[pezzi[1]]
		copy(u.dati[inizio:], corpo)
		if !u.letti[inizio] {
			u.letti[inizio] = true
			u.arr += int64(len(corpo))
		}
		if u.arr == u.dim {
			io.WriteString(w, "fine-"+pezzi[1])
		}
	case "/dl":
		da, a, _ := strings.Cut(pezzi[2], "-")
		i, _ := strconv.Atoi(da)
		f, _ := strconv.Atoi(a)
		s.mu.Lock()
		defer s.mu.Unlock()
		w.Write(s.nodo(pezzi[1]).dati[i : f+1])
	default:
		s.mu.Lock()
		defer s.mu.Unlock()
		q := r.URL.Query()
		if _, c := s.sessioni[q.Get("sid")]; !c && cosa != "us0" && cosa != "us" {
			io.WriteString(w, "-15")
			return
		}
		chiave := q.Get("sid") + "/" + q.Get("id")
		if s.risposte[chiave] == nil {
			b, err := json.Marshal(s.rispondi(cosa, q.Get("sid"), corpo))
			if err != nil {
				panic(err)
			}
			s.risposte[chiave] = b
		}
		w.Write(s.risposte[chiave])
	}
}

func (s *servizio) nodo(h string) *nodoRemoto {
	for _, n := range s.nodi {
		if n.Hash == h {
			return n
		}
	}
	return nil
}

// annuncia dice una novità a tutte le sessioni, anche a quella che l'ha fatta, come MEGA.
func (s *servizio) annuncia(evento any) {
	for sid := range s.sessioni {
		s.sessioni[sid] = append(s.sessioni[sid], evento)
	}
}

// rispondi esegue un comando dell'API: un numero è un codice d'errore.
func (s *servizio) rispondi(comando, sid string, corpo []byte) any {
	var c struct {
		User, Uh, Mfa string
		T, Attr, Key  string
		S             int64
		N             json.RawMessage
	}
	var comandi []json.RawMessage
	json.Unmarshal(corpo, &comandi)
	json.Unmarshal(comandi[0], &c)
	uno := func(v any) any { return []any{v} }
	s.numero++
	switch comando {
	case "us0":
		return uno(map[string]any{"v": 2, "s": b64([]byte(saleFinto))})
	case "us":
		k := chiaveFinta()
		switch {
		case c.User != s.email || c.Uh != b64(k[16:]):
			return -9
		case s.codice != "" && c.Mfa == "":
			return -26
		case s.codice != c.Mfa:
			return -5
		}
		r := chiaveRSA()
		sessione := make([]byte, 100)
		rand.Read(sessione)
		sessione[0] |= 1 // il numero cifrato non può cominciare con uno zero: si perderebbe
		s.sessioni[b64(sessione[:43])] = nil
		csid := new(big.Int).Exp(new(big.Int).SetBytes(sessione), big.NewInt(int64(r.E)), r.N)
		privata := slices.Concat(mpi(r.Primes[0]), mpi(r.Primes[1]), mpi(r.D), mpi(r.Precomputed.Qinv))
		return uno(map[string]any{"k": b64(ecb(k[:16], s.maestra)), "privk": b64(ecb(s.maestra, privata)), "csid": b64(mpi(csid)), "u": "utente00"})
	case "uq":
		var usato int64
		for _, n := range s.nodi {
			usato += n.Byte
		}
		return uno(map[string]any{"mstrg": s.totale, "cstrg": usato})
	case "f":
		return uno(map[string]any{"f": s.nodi, "sn": "abc"})
	case "u":
		id := fmt.Sprintf("u%d", s.numero)
		s.caricamenti[id] = &pezziRemoti{dim: c.S, dati: make([]byte, c.S), letti: map[int64]bool{}}
		return uno(map[string]any{"p": s.URL + "/ul/" + id})
	case "p":
		var nuovi []struct {
			H, A, K string
			T       int
		}
		json.Unmarshal(c.N, &nuovi)
		n := &nodoRemoto{Hash: fmt.Sprintf("n%07d", s.numero), Madre: c.T, Utente: "utente00", Tipo: nuovi[0].T, Nome: nuovi[0].A,
			Chiave: "utente00:" + nuovi[0].K, Data: time.Now().Unix()}
		if s.nodo(c.T) == nil {
			return -9
		}
		if n.Tipo == 0 {
			u := s.caricamenti[strings.TrimPrefix(nuovi[0].H, "fine-")]
			if u == nil || u.arr != u.dim {
				return -8
			}
			n.dati, n.Byte = u.dati, u.dim
		}
		s.nodi = append(s.nodi, n)
		s.annuncia(map[string]any{"a": "t", "t": map[string]any{"f": []any{*n}}})
		return uno(map[string]any{"f": []any{n}})
	case "g", "a", "d":
		var h string
		json.Unmarshal(c.N, &h)
		n := s.nodo(h)
		if n == nil {
			return -9
		}
		switch comando {
		case "g":
			return uno(map[string]any{"g": s.URL + "/dl/" + h, "s": n.Byte, "at": n.Nome})
		case "a":
			n.Nome = c.Attr
			s.annuncia(map[string]any{"a": "u", "n": h, "at": n.Nome})
		case "d":
			s.nodi = slices.DeleteFunc(s.nodi, func(x *nodoRemoto) bool { return x == n })
			s.annuncia(map[string]any{"a": "d", "n": h})
		}
		return uno(0)
	case "sml":
		delete(s.sessioni, sid)
		return uno(0)
	}
	return -2
}
