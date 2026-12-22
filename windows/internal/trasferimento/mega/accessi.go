package mega

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/url"
	"slices"
	"strings"
	"syscall"
	"time"

	gomega "github.com/t3rm1n4l/go-mega"
)

// Accesso sono i dati scritti dal cliente: servono solo per entrare e non si conservano.
type Accesso struct{ Email, Password, Codice string }

// Motivi per cui MEGA non fa entrare. L'errore di Accedi ha il testo per il tecnico e si riconosce con errors.Is.
var (
	ErrAccesso         = errors.New("email o password sbagliate")
	ErrCodice          = errors.New("serve il codice della verifica in due passaggi")
	ErrCodiceErrato    = errors.New("codice della verifica in due passaggi sbagliato")
	ErrTroppiTentativi = errors.New("troppi tentativi di accesso")
)

type erroreMEGA struct {
	testo  string
	motivo error
}

func (e *erroreMEGA) Error() string { return e.testo }
func (e *erroreMEGA) Unwrap() error { return e.motivo }

// erroreAccesso dà all'errore di un accesso il testo di §5 di mega.md. pac dice se Windows ha un proxy automatico.
func erroreAccesso(err error, pac bool) error {
	per := func(motivo error, testo string) error { return &erroreMEGA{testo, motivo} }
	switch {
	case errors.Is(err, gomega.EMFAREQUIRED):
		return per(ErrCodice, "Questo account ha la verifica in due passaggi: scrivi il codice a 6 cifre dell'app di autenticazione.")
	case errors.Is(err, gomega.EFAILED):
		return per(ErrCodiceErrato, "Il codice non è giusto o è scaduto: aspetta il prossimo e riscrivilo.")
	case errors.Is(err, gomega.ENOENT):
		return per(ErrAccesso, "Email o password non corrette.")
	case errors.Is(err, gomega.ETOOMANY), errors.Is(err, gomega.ERATELIMIT):
		return per(ErrTroppiTentativi, "Troppi tentativi di accesso: MEGA chiede di aspettare. Riprova tra un'ora.")
	case errors.Is(err, gomega.EINCOMPLETE):
		return per(err, "L'account non è ancora confermato: apri il link che MEGA ha mandato per email.")
	case errors.Is(err, gomega.EBLOCKED):
		return per(err, "MEGA ha bloccato questo account. Entra da mega.nz con un browser per vedere il motivo.")
	case errors.Is(err, context.Canceled):
		return per(err, "Accesso annullato.")
	}
	switch Classe(err) {
	case "rete":
		t := "Non riesco a collegarmi a MEGA: " + Spiega(err) + "."
		if pac {
			t += " Questo PC usa una configurazione automatica del proxy che Polaris non sa leggere: prova da un'altra rete."
		}
		return per(err, t)
	case "occupato":
		return per(err, "MEGA non risponde in questo momento. Riprova tra qualche minuto.")
	}
	return per(err, "L'accesso non è riuscito: "+Spiega(err)+".")
}

// Accessi conta gli accessi sbagliati di fila, per non far bloccare l'account a forza di prove.
type Accessi struct {
	sbagliati int
	fino      time.Time
}

var attese = []time.Duration{5 * time.Second, 15 * time.Second, time.Minute, 5 * time.Minute}

// Attesa è quanto manca prima di poter riprovare.
func (a *Accessi) Attesa(ora time.Time) time.Duration { return max(0, a.fino.Sub(ora)) }

// Esito registra com'è finito un accesso: err è quello di Accedi.
func (a *Accessi) Esito(err error, ora time.Time) {
	switch {
	case err == nil:
		*a = Accessi{}
	case errors.Is(err, ErrTroppiTentativi):
		a.fino = ora.Add(15 * time.Minute)
	case errors.Is(err, ErrAccesso), errors.Is(err, ErrCodiceErrato):
		a.fino = ora.Add(attese[min(a.sbagliati, len(attese)-1)])
		a.sbagliati++
	}
}

func uno(err error, tra ...error) bool {
	return slices.ContainsFunc(tra, func(e error) bool { return errors.Is(err, e) })
}

// Classe dice che cosa fare di un errore di Cloud: «rete» e «occupato» si riprovano, «accesso» e «spazio» fermano il
// caricamento, «mac» è un file tornato rovinato, «altro» vale solo per quel file.
func Classe(err error) string {
	var pezzo *gomega.PezzoRifiutato
	var stato gomega.StatoHTTP
	switch {
	case err == nil:
		return ""
	case uno(err, gomega.ESID, gomega.EBLOCKED, errFinita):
		return "accesso"
	case uno(err, gomega.EOVERQUOTA, gomega.EGOINGOVERQUOTA):
		return "spazio"
	case errors.As(err, &pezzo):
		return "altro"
	case uno(err, gomega.EAGAIN, gomega.ERATELIMIT, gomega.ETEMPUNAVAIL, gomega.ETOOMANY, gomega.ETOOMANYCONNECTIONS,
		gomega.EINTERNAL), errors.As(err, &stato):
		return "occupato"
	case errors.Is(err, gomega.EMACMISMATCH):
		return "mac"
	case diRete(err):
		return "rete"
	}
	return "altro"
}

func diRete(err error) bool {
	var u *url.Error
	var o *net.OpError
	return uno(err, errStallo, io.EOF, io.ErrUnexpectedEOF) || errors.As(err, &u) || errors.As(err, &o)
}

var spiegazioni = []struct {
	err   error
	testo string
}{
	{errFinita, "la sessione con MEGA è chiusa"},
	{gomega.ESID, "la sessione con MEGA non vale più: bisogna accedere di nuovo"},
	{gomega.EBLOCKED, "MEGA ha bloccato l'account"},
	{gomega.ENOENT, "MEGA non trova più l'elemento richiesto"},
	{gomega.EEXPIRED, "l'indirizzo di caricamento è scaduto"},
	{gomega.EFAILED, "MEGA chiede di ricominciare il caricamento del file"},
	{gomega.EACCESS, "MEGA nega l'accesso a questo elemento"},
	{gomega.EKEY, "MEGA non accetta la chiave del file"},
	{gomega.EMACMISMATCH, "il file riletto da MEGA non supera il controllo di integrità"},
	{gomega.EBADRESP, "MEGA ha dato una risposta che non si capisce"},
	{context.Canceled, "operazione annullata"},
}

// Spiega è il motivo di un errore di Cloud, da mettere in mezzo a una frase. Non dice mai l'indirizzo della richiesta,
// che contiene la chiave della sessione.
func Spiega(err error) string {
	var pezzo *gomega.PezzoRifiutato
	var json1 *json.SyntaxError
	var json2 *json.UnmarshalTypeError
	switch c := Classe(err); {
	case err == nil:
		return ""
	case c == "spazio":
		return "lo spazio su MEGA è finito"
	case c == "occupato":
		return "MEGA è occupato o non risponde"
	case c == "rete":
		return spiegaRete(err)
	case c != "accesso" && errors.As(err, &pezzo):
		return "MEGA ha rifiutato un pezzo del file: va rispedito da capo"
	case errors.As(err, &json1), errors.As(err, &json2):
		err = gomega.EBADRESP
	}
	for _, s := range spiegazioni {
		if errors.Is(err, s.err) {
			return s.testo
		}
	}
	return "MEGA ha risposto: " + err.Error()
}

// spiegaRete riconosce gli errori dal tipo e dal numero: su Windows il testo è nella lingua del sistema. I numeri sono
// quelli di Winsock, che non coincidono con le costanti di syscall.
func spiegaRete(err error) string {
	var dns *net.DNSError
	var cert *tls.CertificateVerificationError
	var op *net.OpError
	var tempo interface{ Timeout() bool }
	var n syscall.Errno
	errors.As(err, &n)
	fraQuesti := func(codici ...syscall.Errno) bool { return n != 0 && slices.Contains(codici, n) }
	switch {
	case errors.Is(err, errStallo):
		return errStallo.Error()
	case errors.As(err, &dns):
		return "non trovo l'indirizzo di MEGA: questo PC è collegato a Internet?"
	case errors.As(err, &cert):
		return "il collegamento sicuro con MEGA non è valido (certificato non riconosciuto): di solito è un filtro o un " +
			"antivirus che intercetta la connessione, oppure la data del PC è sbagliata"
	case errors.Is(err, errProxy), errors.As(err, &op) && strings.HasPrefix(op.Op, "proxy"):
		return errProxy.Error()
	case fraQuesti(10061, syscall.ECONNREFUSED):
		return "il collegamento con MEGA è stato rifiutato (un firewall lo blocca?)"
	case fraQuesti(10050, 10051, 10065, syscall.ENETDOWN, syscall.ENETUNREACH, syscall.EHOSTUNREACH):
		return "questo PC non è collegato a Internet"
	case fraQuesti(10060), errors.As(err, &tempo) && tempo.Timeout():
		return "MEGA non risponde: la rete è assente o molto lenta"
	case fraQuesti(10053, 10054, syscall.ECONNRESET, syscall.ECONNABORTED, syscall.EPIPE), uno(err, io.EOF, io.ErrUnexpectedEOF, net.ErrClosed):
		return "il collegamento con MEGA è caduto"
	}
	var u *url.Error
	if errors.As(err, &u) {
		err = u.Err
	}
	return "il collegamento con MEGA non funziona (" + err.Error() + ")"
}
