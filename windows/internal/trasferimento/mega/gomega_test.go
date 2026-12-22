package mega

import (
	"bytes"
	"context"
	"crypto/rand"
	"errors"
	"maps"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	gomega "github.com/t3rm1n4l/go-mega"
)

// Il giro intero con go-mega vero: quello che fa il finto in memoria (TestFinto) deve valere anche qui.
func TestAccount(t *testing.T) {
	s := nuovoServizio(t)
	var viste atomic.Int32
	o := s.opzioni()
	o.Proxy = func(*http.Request) (*url.URL, error) {
		viste.Add(1)
		return nil, nil
	}
	c, err := Accedi(ctx, Accesso{Email: " Prova@Example.com ", Password: s.password}, o)
	if err != nil {
		t.Fatal(err)
	}
	if c.Email() != "prova@example.com" {
		t.Errorf("email %q", c.Email())
	}
	radice, err := c.Radice(ctx)
	if err != nil || !radice.Cartella {
		t.Fatalf("radice %+v %v", radice, err)
	}
	dir, err := c.CreaCartella(ctx, radice, "Copia dell'ufficio")
	if err != nil || !dir.Cartella || dir.Nome != "Copia dell'ufficio" {
		t.Fatalf("cartella %+v %v", dir, err)
	}
	dati := make([]byte, 300<<10) // più di un pezzo: 128 KiB, poi 256
	rand.Read(dati)
	for nome, d := range map[string][]byte{"grande.bin": dati, "vuoto.txt": {}} {
		prima := slices.Clone(d)
		n, err := manda(c, dir, nome, d)
		if err != nil || n.Nome != nome || n.Byte != int64(len(d)) || n.Cartella || time.Since(n.Modifica) > time.Minute {
			t.Fatalf("%s: %+v %v", nome, n, err)
		}
		if !bytes.Equal(d, prima) {
			t.Errorf("%s: Manda ha cambiato i byte di chi chiama", nome)
		}
		var b bytes.Buffer
		if err := c.Scarica(ctx, n, &b); err != nil || !bytes.Equal(b.Bytes(), d) {
			t.Errorf("%s: riscaricati %d byte, %v", nome, b.Len(), err)
		}
	}
	figli, err := c.Figli(ctx, dir)
	if err != nil || len(figli) != 2 {
		t.Fatalf("figli %+v %v", figli, err)
	}
	if q, err := c.Quota(ctx); err != nil || q != (Quota{300 << 10, s.totale}) {
		t.Errorf("quota %+v %v", q, err)
	}
	i := slices.IndexFunc(figli, func(n Nodo) bool { return n.Nome == "grande.bin" })
	if err := c.Rinomina(ctx, figli[i], "è nuovo.bin"); err != nil {
		t.Error(err)
	}
	if err := c.Cancella(ctx, figli[1-i]); err != nil {
		t.Error(err)
	}
	if v := nomi(t, c, dir); !slices.Equal(v, []string{"è nuovo.bin"}) {
		t.Errorf("alla fine ci sono %v", v)
	}
	if err := c.Cancella(ctx, figli[1-i]); !errors.Is(err, gomega.ENOENT) {
		t.Errorf("cancellato due volte: %v", err)
	}
	c.Esci()
	c.Esci()
	if n := s.quante("sml"); n != 1 {
		t.Errorf("uscite mandate a MEGA: %d", n)
	}
	if _, err := c.Quota(ctx); !errors.Is(err, errFinita) {
		t.Errorf("dopo l'uscita: %v", err)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if a := slices.Collect(maps.Keys(s.agenti)); !slices.Equal(a, []string{o.UserAgent}) {
		t.Errorf("User-Agent visti: %q", a)
	}
	if int(viste.Load()) < len(s.comandi) {
		t.Errorf("il proxy ha visto %d richieste su %d", viste.Load(), len(s.comandi))
	}
}

func TestAccessoRifiutato(t *testing.T) {
	giusto := func(s *servizio) Accesso { return Accesso{Email: s.email, Password: s.password, Codice: "123456"} }
	risponde := func(testo string, stato int) func(*servizio) {
		return func(s *servizio) {
			s.seGuasto("us", func(w http.ResponseWriter, r *http.Request) bool {
				w.WriteHeader(stato)
				w.Write([]byte(testo))
				return true
			})
		}
	}
	for _, p := range []struct {
		nome    string
		prepara func(*servizio)
		cambia  func(*Accesso)
		voluto  error
		testo   string
	}{
		{"password", nil, func(a *Accesso) { a.Password = "sbagliata" }, ErrAccesso, "Email o password"},
		{"serve il codice", nil, func(a *Accesso) { a.Codice = "" }, ErrCodice, "due passaggi"},
		{"codice errato", nil, func(a *Accesso) { a.Codice = "000000" }, ErrCodiceErrato, "Il codice non è giusto"},
		{"troppi", risponde("-6", 200), nil, ErrTroppiTentativi, "Troppi tentativi"},
		{"troppe richieste", risponde("-4", 200), nil, ErrTroppiTentativi, "Troppi tentativi"},
		{"bloccato", risponde("-16", 200), nil, gomega.EBLOCKED, "ha bloccato questo account"},
		{"non confermato", risponde("-13", 200), nil, gomega.EINCOMPLETE, "non è ancora confermato"},
		{"server guasto", risponde("", 500), nil, gomega.StatoHTTP(500), "MEGA non risponde in questo momento"},
		{"pagina di un filtro", risponde("<html>", 200), nil, gomega.EBADRESP, "una risposta che non si capisce"},
		{"spento", func(s *servizio) { s.URL = "http://127.0.0.1:1" }, nil, nil, "è stato rifiutato (un firewall lo blocca?)"},
	} {
		t.Run(p.nome, func(t *testing.T) {
			s := nuovoServizio(t)
			s.codice = "123456"
			if p.prepara != nil {
				p.prepara(s)
			}
			a := giusto(s)
			if p.cambia != nil {
				p.cambia(&a)
			}
			c, err := Accedi(ctx, a, s.opzioni())
			if err == nil {
				c.Esci()
				t.Fatal("è entrato")
			}
			if c != nil || p.voluto != nil && !errors.Is(err, p.voluto) || !strings.Contains(err.Error(), p.testo) {
				t.Errorf("errore %q (%v)", err, errors.Unwrap(err))
			}
			if strings.Contains(err.Error(), a.Password) || strings.Contains(err.Error(), s.email) {
				t.Errorf("l'errore dice i dati dell'accesso: %q", err)
			}
		})
	}
	s := nuovoServizio(t)
	s.codice = "123456"
	s.entra(t)
}

// Con un proxy aziendale passa tutto da lì; se il proxy dice di no, l'errore lo spiega.
func TestProxy(t *testing.T) {
	s := nuovoServizio(t)
	via, _ := url.Parse(s.URL) // il finto fa anche da proxy: il nome che si cerca non esiste
	o := s.opzioni()
	o.Proxy, o.URLBase = http.ProxyURL(via), "http://mega.invalid"
	a := Accesso{Email: s.email, Password: s.password}
	c, err := Accedi(ctx, a, o)
	if err != nil {
		t.Fatal(err)
	}
	c.Esci()
	if s.quante("sml") != 1 {
		t.Error("l'uscita non è passata dal proxy")
	}
	o.URLBase = "https://mega.invalid"
	s.seGuasto("/", func(w http.ResponseWriter, r *http.Request) bool {
		w.WriteHeader(http.StatusProxyAuthRequired)
		return r.Method == http.MethodConnect
	})
	if _, err := Accedi(ctx, a, o); err == nil || !strings.Contains(err.Error(), errProxy.Error()) {
		t.Errorf("proxy che rifiuta: %v", err)
	}
}

// MEGA può chiedere una prova di calcolo (HTTP 402): si avvisa e poi si entra.
func TestProvaDiCalcolo(t *testing.T) {
	s := nuovoServizio(t)
	s.seGuasto("us0", func(w http.ResponseWriter, r *http.Request) bool {
		if r.Header.Get("X-Hashcash") != "" {
			return false
		}
		w.Header().Set("X-Hashcash", "1:255:1700000000:"+b64(make([]byte, 48)))
		w.WriteHeader(402)
		return true
	})
	var avvisi atomic.Int32
	o := s.opzioni()
	o.ProvaDiCalcolo = func() { avvisi.Add(1) }
	c, err := Accedi(ctx, Accesso{Email: s.email, Password: s.password}, o)
	if err != nil {
		t.Fatal(err)
	}
	c.Esci()
	if avvisi.Load() != 1 {
		t.Errorf("avvisi: %d", avvisi.Load())
	}
}

// Gli errori dei comandi arrivano con la loro classe, e una risposta malformata non fa cadere il programma.
func TestErroriDeiComandi(t *testing.T) {
	s := nuovoServizio(t)
	c := s.entra(t)
	radice, _ := c.Radice(ctx)
	for _, p := range []struct{ cosa, risposta, classe string }{
		{"/ul", "-5", "altro"},
		{"/ul", "-17", "spazio"},
		{"u", "-17", "spazio"},
		{"u", "-3", "occupato"},
		{"p", `[{"f":[]}]`, "altro"},
		{"p", "-9", "altro"},
		{"/ul", "-15", "accesso"},
		{"u", "-15", "accesso"},
	} {
		s.seGuasto(p.cosa, func(w http.ResponseWriter, r *http.Request) bool {
			w.Write([]byte(p.risposta))
			return true
		})
		if _, err := manda(c, radice, "x", []byte("ciao")); err == nil || Classe(err) != p.classe {
			t.Errorf("%s risponde %s: %v, classe %q invece di %q", p.cosa, p.risposta, err, Classe(err), p.classe)
		}
	}
	if v := nomi(t, c, radice); len(v) != 0 {
		t.Errorf("sono nati %v", v)
	}

	// La risposta si perde dopo che MEGA ha creato il file: go-mega ripete la richiesta e il file resta uno.
	perse := 0
	s.seGuasto("p", func(w http.ResponseWriter, r *http.Request) bool {
		if perse++; perse > 1 {
			return false
		}
		s.servi("p", &perduta{}, r)
		panic(http.ErrAbortHandler)
	})
	if _, err := manda(c, radice, "uno.txt", []byte("ciao")); err != nil {
		t.Error(err)
	}
	if v := nomi(t, c, radice); !slices.Equal(v, []string{"uno.txt"}) {
		t.Errorf("dopo una conferma persa: %v", v)
	}
}

// perduta è una risposta che non arriva a nessuno.
type perduta struct{ h http.Header }

func (p *perduta) Header() http.Header {
	if p.h == nil {
		p.h = http.Header{}
	}
	return p.h
}
func (p *perduta) Write(b []byte) (int, error) { return len(b), nil }
func (p *perduta) WriteHeader(int)             {}

// Il file riletto da MEGA si controlla: un byte cambiato si vede.
func TestScaricoRovinato(t *testing.T) {
	s := nuovoServizio(t)
	c := s.entra(t)
	radice, _ := c.Radice(ctx)
	n, err := manda(c, radice, "x", []byte("un testo qualunque"))
	if err != nil {
		t.Fatal(err)
	}
	s.mu.Lock()
	s.nodo(n.ID).dati[3] ^= 1
	s.mu.Unlock()
	if err := c.Scarica(ctx, n, &bytes.Buffer{}); Classe(err) != "mac" {
		t.Errorf("file rovinato: %v", err)
	}
}

// Chi annulla non aspetta una rete che non risponde.
func TestAnnulla(t *testing.T) {
	vecchia := attesaUscita
	attesaUscita = 200 * time.Millisecond
	defer func() { attesaUscita = vecchia }()
	bloccato := func(cosa string) (*servizio, *account) {
		s := nuovoServizio(t)
		c := s.entra(t)
		s.seGuasto(cosa, func(http.ResponseWriter, *http.Request) bool {
			<-s.basta
			return true
		})
		return s, c
	}
	subito := func(cosa string, f func()) {
		inizio := time.Now()
		if f(); time.Since(inizio) > 2*time.Second {
			t.Errorf("%s: ci ha messo %v", cosa, time.Since(inizio))
		}
	}
	breve, basta := context.WithTimeoutCause(ctx, 100*time.Millisecond, context.Canceled)
	defer basta()

	_, c := bloccato("uq")
	subito("quota", func() {
		if _, err := c.Quota(breve); !errors.Is(err, context.Canceled) {
			t.Errorf("quota annullata: %v", err)
		}
	})
	s, c := bloccato("sml")
	subito("uscita", c.Esci)
	if s.quante("sml") != 1 {
		t.Error("non ha provato a uscire")
	}

	// Accesso annullato mentre MEGA sta per far entrare: si torna subito e la sessione si chiude lo stesso.
	s = nuovoServizio(t)
	avanti, arrivato := make(chan struct{}), make(chan struct{})
	s.seGuasto("f", func(http.ResponseWriter, *http.Request) bool {
		close(arrivato)
		<-avanti
		return false
	})
	entra, annulla := context.WithCancel(ctx)
	go func() {
		<-arrivato
		annulla()
	}()
	if _, err := Accedi(entra, Accesso{Email: s.email, Password: s.password}, s.opzioni()); err == nil || err.Error() != "Accesso annullato." {
		t.Errorf("accesso annullato: %v", err)
	}
	close(avanti)
	for fine := time.Now().Add(10 * time.Second); s.quante("sml") == 0; time.Sleep(20 * time.Millisecond) {
		if time.Now().After(fine) {
			t.Fatal("la sessione è rimasta aperta su MEGA")
		}
	}

	// Annullato durante una prova di calcolo che non finisce mai: il PC smette di farla, e l'accesso va a chiudersi.
	s = nuovoServizio(t)
	var chieste atomic.Int32
	s.seGuasto("us0", func(w http.ResponseWriter, _ *http.Request) bool {
		chieste.Add(1)
		w.Header().Set("X-Hashcash", "1:0:1700000000:"+b64(make([]byte, 48)))
		w.WriteHeader(402)
		return true
	})
	entra, annulla = context.WithCancel(ctx)
	o := s.opzioni()
	o.ProvaDiCalcolo = func() { time.AfterFunc(100*time.Millisecond, annulla) }
	if _, err := Accedi(entra, Accesso{Email: s.email, Password: s.password}, o); err == nil || err.Error() != "Accesso annullato." {
		t.Errorf("accesso annullato: %v", err)
	}
	for fine := time.Now().Add(10 * time.Second); chieste.Load() < 4; time.Sleep(20 * time.Millisecond) { // i 4 tentativi di go-mega
		if time.Now().After(fine) {
			t.Fatalf("il PC fa ancora la prova di calcolo: richieste %d", chieste.Load())
		}
	}
}
