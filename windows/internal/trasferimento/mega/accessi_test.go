package mega

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/url"
	"os"
	"syscall"
	"testing"
	"time"

	gomega "github.com/t3rm1n4l/go-mega"
)

func TestAccessi(t *testing.T) {
	ora := time.Date(2026, 12, 22, 10, 0, 0, 0, time.UTC)
	var a Accessi
	if d := a.Attesa(ora); d != 0 {
		t.Errorf("all'inizio si aspetta %v", d)
	}
	// La richiesta del codice, la rete e il resto non contano come tentativi sbagliati.
	for _, err := range []error{ErrCodice, errors.New("rete assente")} {
		if a.Esito(err, ora); a.Attesa(ora) != 0 {
			t.Errorf("%v: si aspetta %v", err, a.Attesa(ora))
		}
	}
	for i, s := range []int{5, 15, 60, 300, 300} {
		err := ErrAccesso
		if i%2 == 1 {
			err = ErrCodiceErrato
		}
		a.Esito(fmt.Errorf("accesso: %w", err), ora)
		if d := a.Attesa(ora); d != time.Duration(s)*time.Second {
			t.Errorf("errore %d: si aspetta %v, voluti %d s", i+1, d, s)
		}
		if d := a.Attesa(ora.Add(time.Duration(s) * time.Second)); d != 0 {
			t.Errorf("errore %d: finita l'attesa mancano ancora %v", i+1, d)
		}
	}
	if a.Esito(ErrTroppiTentativi, ora); a.Attesa(ora) != 15*time.Minute {
		t.Errorf("troppi tentativi: %v", a.Attesa(ora))
	}
	if a.Esito(nil, ora); a.Attesa(ora) != 0 {
		t.Errorf("dopo un accesso riuscito si aspetta %v", a.Attesa(ora))
	}
	if a.Esito(ErrAccesso, ora); a.Attesa(ora) != 5*time.Second {
		t.Errorf("l'accesso riuscito non ha azzerato il conto: %v", a.Attesa(ora))
	}
}

// casiErrore sono gli errori di §8.4-§8.6 e §16 di mega.md con la loro classe e il testo per il tecnico.
func casiErrore() []struct {
	err          error
	classe, dice string
} {
	diRete := func(err error) error {
		return &url.Error{Op: "Post", URL: "https://g.api.mega.co.nz/cs?id=1&sid=SEGRETO", Err: err}
	}
	winsock := func(n int) error {
		return diRete(&net.OpError{Op: "dial", Net: "tcp", Err: os.NewSyscallError("connectex", syscall.Errno(n))})
	}
	return []struct {
		err          error
		classe, dice string
	}{
		{gomega.ESID, "accesso", "la sessione con MEGA non vale più: bisogna accedere di nuovo"},
		{errFinita, "accesso", "la sessione con MEGA è chiusa"},
		{gomega.EBLOCKED, "accesso", "MEGA ha bloccato l'account"},
		{gomega.EOVERQUOTA, "spazio", "lo spazio su MEGA è finito"},
		{gomega.EGOINGOVERQUOTA, "spazio", "lo spazio su MEGA è finito"},
		{gomega.EAGAIN, "occupato", "MEGA è occupato o non risponde"},
		{gomega.ERATELIMIT, "occupato", "MEGA è occupato o non risponde"},
		{gomega.ETEMPUNAVAIL, "occupato", "MEGA è occupato o non risponde"},
		{gomega.ETOOMANY, "occupato", "MEGA è occupato o non risponde"},
		{gomega.ETOOMANYCONNECTIONS, "occupato", "MEGA è occupato o non risponde"},
		{gomega.EINTERNAL, "occupato", "MEGA è occupato o non risponde"},
		{gomega.StatoHTTP(500), "occupato", "MEGA è occupato o non risponde"},
		{gomega.EMACMISMATCH, "mac", "il file riletto da MEGA non supera il controllo di integrità"},
		// Lo stesso codice, detto dal server dei file per un pezzo, vuol dire ricominciare il file; tranne quelli che
		// fermano tutto.
		{&gomega.PezzoRifiutato{Err: gomega.EAGAIN}, "altro", "MEGA ha rifiutato un pezzo del file: va rispedito da capo"},
		{&gomega.PezzoRifiutato{Err: gomega.EOVERQUOTA}, "spazio", "lo spazio su MEGA è finito"},
		{&gomega.PezzoRifiutato{Err: gomega.ESID}, "accesso", "la sessione con MEGA non vale più: bisogna accedere di nuovo"},
		{gomega.ENOENT, "altro", "MEGA non trova più l'elemento richiesto"},
		{gomega.EEXPIRED, "altro", "l'indirizzo di caricamento è scaduto"},
		{gomega.EFAILED, "altro", "MEGA chiede di ricominciare il caricamento del file"},
		{gomega.EACCESS, "altro", "MEGA nega l'accesso a questo elemento"},
		{gomega.EKEY, "altro", "MEGA non accetta la chiave del file"},
		{gomega.EBADRESP, "altro", "MEGA ha dato una risposta che non si capisce"},
		{&json.SyntaxError{}, "altro", "MEGA ha dato una risposta che non si capisce"},
		{errors.New("boh"), "altro", "MEGA ha risposto: boh"},
		{context.Canceled, "altro", "operazione annullata"},

		{errStallo, "rete", "la rete non risponde più"},
		{diRete(errStallo), "rete", "la rete non risponde più"},
		{diRete(&net.OpError{Op: "dial", Err: &net.DNSError{Err: "no such host", Name: "g.api.mega.co.nz"}}), "rete",
			"non trovo l'indirizzo di MEGA: questo PC è collegato a Internet?"},
		{diRete(&tls.CertificateVerificationError{Err: x509.UnknownAuthorityError{}}), "rete",
			"il collegamento sicuro con MEGA non è valido (certificato non riconosciuto): di solito è un filtro o un " +
				"antivirus che intercetta la connessione, oppure la data del PC è sbagliata"},
		{diRete(&net.OpError{Op: "proxyconnect", Net: "tcp", Err: syscall.ECONNREFUSED}), "rete",
			"il proxy di questa rete non lascia passare il collegamento con MEGA"},
		{diRete(errProxy), "rete", "il proxy di questa rete non lascia passare il collegamento con MEGA"},
		{winsock(10061), "rete", "il collegamento con MEGA è stato rifiutato (un firewall lo blocca?)"},
		{diRete(syscall.ECONNREFUSED), "rete", "il collegamento con MEGA è stato rifiutato (un firewall lo blocca?)"},
		{winsock(10051), "rete", "questo PC non è collegato a Internet"},
		{winsock(10065), "rete", "questo PC non è collegato a Internet"},
		{winsock(10050), "rete", "questo PC non è collegato a Internet"},
		{winsock(10060), "rete", "MEGA non risponde: la rete è assente o molto lenta"},
		{diRete(context.DeadlineExceeded), "rete", "MEGA non risponde: la rete è assente o molto lenta"},
		{winsock(10054), "rete", "il collegamento con MEGA è caduto"},
		{diRete(io.EOF), "rete", "il collegamento con MEGA è caduto"},
		{io.ErrUnexpectedEOF, "rete", "il collegamento con MEGA è caduto"},
		{diRete(errors.New("altro guasto")), "rete", "il collegamento con MEGA non funziona (altro guasto)"},
	}
}

func TestClasse(t *testing.T) {
	for _, c := range casiErrore() {
		if v := Classe(c.err); v != c.classe {
			t.Errorf("%v: classe %q, voluta %q", c.err, v, c.classe)
		}
		// Né l'indirizzo né l'id di sessione finiscono nel testo per il tecnico.
		if v := Spiega(c.err); v != c.dice {
			t.Errorf("%v:\n  dice  %q\n  vuole %q", c.err, v, c.dice)
		}
	}
	if Classe(nil) != "" || Spiega(nil) != "" {
		t.Error("nessun errore non ha classe né testo")
	}
}

func TestErroreAccesso(t *testing.T) {
	for _, c := range []struct {
		err    error
		voluto error
		testo  string
	}{
		{gomega.EMFAREQUIRED, ErrCodice, "Questo account ha la verifica in due passaggi: scrivi il codice a 6 cifre dell'app di autenticazione."},
		{gomega.EFAILED, ErrCodiceErrato, "Il codice non è giusto o è scaduto: aspetta il prossimo e riscrivilo."},
		{gomega.ENOENT, ErrAccesso, "Email o password non corrette."},
		{gomega.ETOOMANY, ErrTroppiTentativi, "Troppi tentativi di accesso: MEGA chiede di aspettare. Riprova tra un'ora."},
		{gomega.ERATELIMIT, ErrTroppiTentativi, "Troppi tentativi di accesso: MEGA chiede di aspettare. Riprova tra un'ora."},
		{gomega.EINCOMPLETE, nil, "L'account non è ancora confermato: apri il link che MEGA ha mandato per email."},
		{gomega.EBLOCKED, nil, "MEGA ha bloccato questo account. Entra da mega.nz con un browser per vedere il motivo."},
		{context.Canceled, nil, "Accesso annullato."},
		{gomega.StatoHTTP(503), nil, "MEGA non risponde in questo momento. Riprova tra qualche minuto."},
		{errStallo, nil, "Non riesco a collegarmi a MEGA: la rete non risponde più."},
		{gomega.EKEY, nil, "L'accesso non è riuscito: MEGA non accetta la chiave del file."},
	} {
		err := erroreAccesso(c.err, false)
		if err.Error() != c.testo {
			t.Errorf("%v:\n  dice  %q\n  vuole %q", c.err, err, c.testo)
		}
		if c.voluto != nil && !errors.Is(err, c.voluto) {
			t.Errorf("%v non è %v", err, c.voluto)
		}
	}
	const pac = "Non riesco a collegarmi a MEGA: la rete non risponde più. Questo PC usa una configurazione automatica " +
		"del proxy che Polaris non sa leggere: prova da un'altra rete."
	if err := erroreAccesso(errStallo, true); err.Error() != pac {
		t.Errorf("con il proxy automatico: %q", err)
	}
}
