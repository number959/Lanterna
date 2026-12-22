package mega

import (
	"bytes"
	"context"
	"crypto/md5"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"fmt"
	"hash"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	gomega "github.com/t3rm1n4l/go-mega"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// Nomi, limiti e attese del vecchio Vega (§6 di mega.md): i caricamenti fatti con lui si ritrovano.
const (
	radiceMEGA    = "STARNET Vega"
	radiceVecchia = "SalvaDati" // quando il programma si chiamava così

	insieme         = 3 // file alla volta
	giri            = 3
	pausaTraGiri    = 5 * time.Second
	primaAttesa     = 2 * time.Second // raddoppia a ogni tentativo
	attesaMassima   = 30 * time.Second
	attesePerMEGA   = 6 // quante volte si aspetta MEGA occupato
	attesaConferma  = 8 * time.Second
	passoConferma   = 200 * time.Millisecond
	byteProva       = 200 << 10
	fileCampione    = 3
	maxByteCampione = 8 << 20
	// rovinato sta nel diario al posto dell'impronta di un file che su MEGA è arrivato diverso: non è quella di nessuno.
	rovinato = "rovinato"
)

var nomeDiProva = regexp.MustCompile(`^(Polaris|Vega|SalvaDati)_prova_[0-9A-Fa-f]{8}\.tmp$`)

// voce è un file della copia.
type voce struct {
	rel        string // con «/»
	byte       int64
	ns         int64  // data di modifica
	nodo       Nodo   // su MEGA; ID "" finché non c'è
	altri      []Nodo // con lo stesso nome nella stessa cartella, ma di un altro contenuto
	registrato bool   // è già nel diario
	caricato   bool   // da questo lavoro
	impronta   string // SHA-256 di quello che si è spedito, da quando si è chiesto a MEGA di farne un file
	err        error  // perché non è ancora su MEGA
}

// suMEGA è rel come MEGA ne scrive i nomi: mezzo emoji, che Windows accetta, diventa un segnaposto.
func suMEGA(rel string) string { return string([]rune(rel)) }

// remoto è la cartella della copia su MEGA, per percorso relativo. Un percorso può avere più nodi: MEGA permette due
// file o due cartelle con lo stesso nome.
type remoto struct{ cartelle, file map[string][]Nodo }

// erroreNostro ha già il testo per il tecnico; gli altri errori sono di MEGA e li dice Spiega.
type erroreNostro struct {
	testo string
	penna bool // leggendo la copia: al giro dopo può andare
}

func (e *erroreNostro) Error() string { return e.testo }

var (
	errCambiato       = &erroreNostro{testo: "il file sulla penna è cambiato mentre lo caricavo"}
	errNonCorrisponde = &erroreNostro{testo: "il contenuto sulla penna non corrisponde più a quello registrato dalla " +
		"verifica della copia: non l'ho caricato"}
	errSenzaCartella = &erroreNostro{testo: "su MEGA manca la cartella che deve contenerlo"}
	errSparito       = &erroreNostro{testo: "non risulta su MEGA"}
	errRovinato      = &erroreNostro{testo: "riletto da MEGA è diverso dall'originale"}
	errTraffico      = &erroreNostro{testo: "l'account ha finito il traffico per scaricare da MEGA"}
)

func illeggibile(err error) error {
	return &erroreNostro{"non riesco a leggerlo dalla penna: " + copia.Messaggio(err), true}
}

func motivo(err error) string {
	if e := new(erroreNostro); errors.As(err, &e) {
		return e.testo
	}
	return Spiega(err)
}

func eFermata(err error) bool { return errors.As(err, new(*fermata)) }

// perche mette il motivo di err fra prima e dopo; se il lavoro è stato fermato, resta la fermata.
func perche(err error, prima, dopo string) error {
	if eFermata(err) {
		return err
	}
	return &erroreNostro{testo: prima + motivo(err) + dopo}
}

func maiuscola(s string) string {
	r, n := utf8.DecodeRuneInString(s)
	return string(unicode.ToUpper(r)) + s[n:]
}

// madreDi è la cartella di un percorso relativo, "" per quelli in cima.
func madreDi(rel string) string { return rel[:max(0, strings.LastIndexByte(rel, '/'))] }

func sotto(rel, nome string) string {
	if rel == "" {
		return nome
	}
	return rel + "/" + nome
}

func (l *LavoroMEGA) percorso(rel string) string {
	return sistema.PercorsoLungo(filepath.Join(l.dir, filepath.FromSlash(rel)))
}

// prendi controlla che in dir ci sia una copia e la segna come in uso.
func (l *LavoroMEGA) prendi() (libera func(), err error) {
	libera = func() {}
	if _, err := os.Stat(l.percorso("")); err != nil {
		return libera, &erroreNostro{testo: "Non trovo più la cartella della copia: " + l.dir}
	}
	c, ok := formato.Riconosci(l.dir)
	if !ok {
		return libera, &erroreNostro{testo: "In " + l.dir + " non c'è una copia: controlla che l'unità sia collegata."}
	}
	via, err := formato.PrendiBlocco(l.dir, formato.Blocco{PID: os.Getpid(), Avvio: l.amb.Avvio, PC: l.amb.PC, Lavoro: "mega",
		Inizio: l.inizio}, l.amb.Vivo)
	if err == nil {
		libera = via
	} else if !errors.As(err, new(*fs.PathError)) { // su una penna in sola lettura si va avanti senza
		return libera, &erroreNostro{testo: err.Error()}
	}
	l.copia = c
	return libera, nil
}

// lavora fa il caricamento (§6 di mega.md). Un errore ferma tutto; quelli dei singoli file restano nelle voci.
func (l *LavoroMEGA) lavora() error {
	if err := l.leggiCopia(""); err != nil {
		return err
	}
	l.leggiImpronte()
	if err := l.cercaMadre(); err != nil {
		return err
	}
	if err := l.leggiRemoto(); err != nil {
		return err
	}
	if err := l.stessoPC(); err != nil {
		return err
	}
	l.confronta()
	daFare := slices.DeleteFunc(slices.Clone(l.voci), func(v *voce) bool { return v.nodo.ID != "" })
	conto := Conto{File: int64(len(daFare))}
	for _, v := range daFare {
		conto.Byte += v.byte
	}
	if len(daFare) == 0 {
		l.esito.Prova = "non serviva: non c'era nulla da caricare"
	} else if err := l.prepara(conto.Byte); err != nil {
		return err
	}
	l.cominciato = true
	if err := l.creaCartelle(); err != nil {
		return err
	}
	if err := l.registraPresenti(); err != nil {
		return err
	}

	l.partenza = l.amb.Ora()
	l.fase("caricamento", conto)
	for giro := 1; giro <= giri && len(daFare) > 0; giro++ {
		if giro > 1 {
			l.giro = "Riprovo " + formato.Plurale(int64(len(daFare)), "file che non è arrivato.", "file che non sono arrivati.")
			l.messaggio(l.giro)
			if err := l.tempi.Pausa(l.ctx, pausaTraGiri); err != nil {
				return err
			}
		}
		l.passata(daFare)
		if err := context.Cause(l.ctx); err != nil {
			return err
		}
		daFare = slices.DeleteFunc(daFare, func(v *voce) bool {
			e := new(erroreNostro)
			return v.err == nil || errors.As(v.err, &e) && !e.penna
		})
	}
	l.giro = ""
	l.messaggio("")
	l.esito.Velocita = l.velocita()
	return l.controlla()
}

// leggiCopia elenca i file e le cartelle della copia da rel in giù. Tutto parte, anche il rapporto e le impronte, tranne
// i file di questo caricamento, il blocco e quelli rimasti a metà.
func (l *LavoroMEGA) leggiCopia(rel string) error {
	if err := context.Cause(l.ctx); err != nil {
		return err
	}
	figli, err := os.ReadDir(l.percorso(rel))
	if err != nil {
		if !l.raggiungibile() {
			return &erroreNostro{testo: "Non trovo più la cartella della copia: " + l.dir}
		}
		l.problemi = append(l.problemi, ProblemaMEGA{rel, "non riesco a leggere la cartella sulla penna: " + copia.Messaggio(err)})
	}
	for _, f := range figli {
		nome := f.Name()
		if formato.Parziale(nome) || rel == "" && slices.ContainsFunc([]string{formato.NomeStatoMEGA, formato.NomeRapportoMEGA,
			formato.NomeBlocco}, func(n string) bool { return strings.EqualFold(n, nome) }) {
			continue
		}
		r := sotto(rel, nome)
		fi, err := f.Info()
		switch {
		case err != nil:
			l.problemi = append(l.problemi, ProblemaMEGA{r, "non riesco a leggere il file sulla penna: " + copia.Messaggio(err)})
		case sistema.Collegamento(fi): // non si segue, come nel ritorno
		case fi.IsDir():
			l.cartelle = append(l.cartelle, suMEGA(r))
			if err := l.leggiCopia(r); err != nil {
				return err
			}
		default:
			l.voci = append(l.voci, &voce{rel: r, byte: fi.Size(), ns: fi.ModTime().UnixNano()})
		}
	}
	return nil
}

func (l *LavoroMEGA) raggiungibile() bool {
	_, err := os.Stat(l.percorso(""))
	return err == nil
}

// leggiImpronte legge il manifesto. Se non si legge si va avanti senza: è anche lui un file da caricare, e finirà fra
// quelli rimasti fuori.
func (l *LavoroMEGA) leggiImpronte() {
	if l.copia.Manifesto == "" {
		return
	}
	if f, err := os.Open(l.percorso(l.copia.Manifesto)); err == nil {
		defer f.Close()
		l.impronte, _ = formato.LeggiManifesto(f)
	}
}

// fermo ferma il lavoro se err è uno di quelli che riprovare non supera. Dà la causa se il lavoro è fermo.
func (l *LavoroMEGA) fermo(err error) error {
	switch c := Classe(err); {
	case errors.Is(err, gomega.EBLOCKED):
		return l.fermaPer("bloccato")
	case c == "accesso":
		return l.fermaPer("sessione")
	case c == "spazio":
		return l.fermaPer("spazio")
	}
	return context.Cause(l.ctx)
}

// insisti ripete op finché la rete torna (al massimo Tempi.Rete) o MEGA si libera (attesePerMEGA volte). Gli altri
// errori tornano subito.
func (l *LavoroMEGA) insisti(op func() error) error {
	var daQuando time.Time
	occupato, attesa := 0, primaAttesa
	defer func() {
		if attesa > primaAttesa {
			l.messaggio(l.giro)
		}
	}()
	for {
		err := op()
		if err == nil {
			return nil
		}
		if err := l.fermo(err); err != nil {
			return err
		}
		switch Classe(err) {
		case "rete":
			if daQuando.IsZero() {
				daQuando = l.amb.Ora()
			}
			if l.amb.Ora().Sub(daQuando) > l.tempi.Rete {
				return l.fermaPer("rete")
			}
			l.messaggio("La rete non risponde: aspetto e riprovo. " + maiuscola(Spiega(err)) + ".")
		case "occupato":
			if occupato++; occupato > attesePerMEGA {
				return err
			}
			l.messaggio("MEGA è occupato: aspetto e riprovo.")
		default:
			return err
		}
		if err := l.tempi.Pausa(l.ctx, attesa); err != nil {
			return err
		}
		attesa = min(2*attesa, attesaMassima)
	}
}

func (l *LavoroMEGA) figli(n Nodo) (v []Nodo, err error) {
	err = l.insisti(func() (err error) { v, err = l.cloud.Figli(l.ctx, n); return })
	return v, err
}

// creaCartella guarda ogni volta se c'è già: la conferma del tentativo di prima può essersi persa.
func (l *LavoroMEGA) creaCartella(madre Nodo, nome string) (n Nodo, err error) {
	err = l.insisti(func() error {
		figli, err := l.cloud.Figli(l.ctx, madre)
		if err != nil {
			return err
		}
		if i := slices.IndexFunc(figli, func(f Nodo) bool { return f.Cartella && f.Nome == nome }); i >= 0 {
			n = figli[i]
			return nil
		}
		n, err = l.cloud.CreaCartella(l.ctx, madre, nome)
		return err
	})
	return n, err
}

// cercaMadre trova la cartella di MEGA in cui sta, o andrà, quella della copia (§12 di mega.md).
func (l *LavoroMEGA) cercaMadre() error {
	var radice Nodo
	err := l.insisti(func() (err error) { radice, err = l.cloud.Radice(l.ctx); return })
	if err != nil {
		return err
	}
	figli, err := l.figli(radice)
	if err != nil {
		return err
	}
	for _, nome := range []string{radiceMEGA, radiceVecchia} {
		for _, n := range figli {
			if !n.Cartella || n.Nome != nome {
				continue
			}
			dentro, err := l.figli(n)
			if err != nil {
				return err
			}
			if slices.ContainsFunc(dentro, l.dellaCopia) {
				l.fissaMadre(n)
				return nil
			}
			if l.madre.ID == "" && nome == radiceMEGA {
				l.fissaMadre(n)
			}
		}
	}
	return nil
}

func (l *LavoroMEGA) dellaCopia(n Nodo) bool { return n.Cartella && n.Nome == filepath.Base(l.dir) }

func (l *LavoroMEGA) fissaMadre(n Nodo) {
	l.madre = n
	l.mu.Lock()
	defer l.mu.Unlock()
	l.stato.Dove = n.Nome + "/" + filepath.Base(l.dir)
}

// leggiRemoto elenca quello che c'è su MEGA nella cartella della copia. Le cartelle doppie si fondono.
func (l *LavoroMEGA) leggiRemoto() error {
	l.remoto = remoto{map[string][]Nodo{}, map[string][]Nodo{}}
	if l.madre.ID == "" {
		return nil
	}
	var scendi func(n Nodo, rel string) error
	scendi = func(n Nodo, rel string) error {
		l.remoto.cartelle[rel] = append(l.remoto.cartelle[rel], n)
		figli, err := l.figli(n)
		for _, f := range figli {
			switch r := sotto(rel, f.Nome); {
			case strings.Contains(f.Nome, "/"): // su MEGA si può: non è un file nostro
			case !f.Cartella:
				l.remoto.file[r] = append(l.remoto.file[r], f)
			case err == nil:
				err = scendi(f, r)
			}
		}
		return err
	}
	figli, err := l.figli(l.madre)
	for _, f := range figli {
		if l.dellaCopia(f) && err == nil {
			err = scendi(f, "")
		}
	}
	return err
}

// stessoPC non lascia mescolare la copia con quella di un altro PC che su MEGA ha lo stesso nome.
func (l *LavoroMEGA) stessoPC() error {
	nodi := l.remoto.file[formato.NomeRapporto]
	if len(nodi) == 0 || l.copia.Chiave.PC == "" {
		return nil
	}
	n := slices.MaxFunc(nodi, func(a, b Nodo) int { return a.Modifica.Compare(b.Modifica) })
	dati, err := l.scarica(n)
	if err != nil {
		return perche(err, "Su MEGA c'è già una cartella con il nome di questa copia, ma non riesco a leggere il suo rapporto: ",
			". Non ho caricato nulla.")
	}
	if altro := formato.RigheChiave(formato.LeggiTesto(dati)).PC; altro != "" && !strings.EqualFold(altro, l.copia.Chiave.PC) {
		return &erroreNostro{testo: fmt.Sprintf("Su MEGA, in %s, c'è già la copia di un altro PC (%s): questa è di %s. Per "+
			"mandarla, cambia il nome di quella cartella dal sito di MEGA e riprova. Non ho caricato nulla.",
			strings.ReplaceAll(l.stato.Dove, "/", " › "), altro, l.copia.Chiave.PC)}
	}
	return nil
}

func (l *LavoroMEGA) scarica(n Nodo) ([]byte, error) {
	var b bytes.Buffer
	err := l.insisti(func() error {
		b.Reset()
		err := l.cloud.Scarica(l.ctx, n, &b)
		if Classe(err) == "spazio" { // scaricando è il traffico, non lo spazio: non ferma niente
			return errTraffico
		}
		return err
	})
	return b.Bytes(), err
}

// confronta riconosce i file già su MEGA (§7 di mega.md): dal diario, altrimenti da nome, dimensione e data. Un file
// caricato dopo la sua ultima modifica è quello; se le impronte dicono di no si ricarica.
func (l *LavoroMEGA) confronta() {
	diario, _ := LeggiDiario(l.dir, l.cloud.Email()) // se non si legge restano i nomi
	for _, v := range l.voci {
		r, c := diario[v.rel]
		m := l.impronte.Righe[formato.ChiaveRel(v.rel)].Impronta
		if m == "" && r.Byte == v.byte && len(r.Impronta) == 2*sha256.Size {
			// Il manifesto non lo conosce: era aperto durante la copia, e Windows può averne lasciato la data di prima.
			m = l.improntaDi(v)
		}
		diverso := r.Impronta == rovinato || m != "" && len(r.Impronta) == len(m) && r.Impronta != m // con l'md5 non si sa
		stesso := func(n Nodo) bool {
			return !diverso && n.Byte == v.byte && !n.Modifica.Before(time.Unix(0, v.ns).Add(-2*time.Second))
		}
		nodi, i := l.remoto.file[suMEGA(v.rel)], -1
		if c && !diverso && r.Byte == v.byte && r.ModificaNs == v.ns {
			i = slices.IndexFunc(nodi, func(n Nodo) bool { return n.ID == r.Handle && n.Byte == v.byte })
			v.registrato = i >= 0
		}
		if i < 0 {
			i = slices.IndexFunc(nodi, stesso)
		}
		if i >= 0 {
			v.nodo = nodi[i]
		}
		for k, n := range nodi {
			if k != i && !stesso(n) {
				v.altri = append(v.altri, n)
			}
		}
	}
	l.confronto = l.ctx.Err() == nil // un'impronta a metà non dice niente
}

// improntaDi rilegge v dalla penna e ne dà lo SHA-256. Se non si legge fino in fondo l'impronta viene diversa e il file si
// rimanda: il motivo lo dirà il caricamento.
func (l *LavoroMEGA) improntaDi(v *voce) string {
	l.messaggio("Rileggo dalla penna " + v.rel + ": non so se è cambiato dall'ultimo caricamento.")
	defer l.messaggio("")
	h := sha256.New()
	if f, err := os.Open(l.percorso(v.rel)); err == nil {
		defer f.Close()
		for err == nil && l.ctx.Err() == nil { // a pezzi: «Interrompi» non aspetta un file da molti GB
			_, err = io.CopyN(h, f, 1<<20)
		}
	}
	return esadecimale(h)
}

// prepara controlla lo spazio e fa la prova di andata e ritorno: se non va, su MEGA non arriva nessun file.
func (l *LavoroMEGA) prepara(daCaricare int64) error {
	var q Quota
	err := l.insisti(func() (err error) { q, err = l.cloud.Quota(l.ctx); return })
	if err != nil {
		return perche(err, "Non riesco a sapere quanto spazio c'è su MEGA: ", ".")
	}
	if serve := daCaricare + byteProva; q.Totale > 0 && q.Totale < q.Usato+serve {
		return &erroreNostro{testo: fmt.Sprintf("Su MEGA non c'è abbastanza spazio: servono %s e ce ne sono %s liberi (su %s). "+
			"Non ho caricato nulla.", formato.Dimensione(serve), formato.Dimensione(q.Totale-q.Usato), formato.Dimensione(q.Totale))}
	}

	l.fase("prova", Conto{})
	if l.madre.ID == "" {
		var radice Nodo
		err := l.insisti(func() (err error) { radice, err = l.cloud.Radice(l.ctx); return })
		if err == nil {
			radice, err = l.creaCartella(radice, radiceMEGA)
		}
		if err != nil {
			return perche(err, "Non riesco a creare la cartella "+radiceMEGA+" su MEGA: ", ".")
		}
		l.fissaMadre(radice)
	}
	err = l.prova()
	if err != nil && !eFermata(err) {
		err = l.prova()
	}
	if err != nil && !eFermata(err) {
		l.esito.Prova = "non riuscita"
		return &erroreNostro{testo: "La prova di andata e ritorno con MEGA non è riuscita (" + motivo(err) + "). Non ho caricato nulla."}
	}
	return err
}

// prova manda un file piccolo, lo riprende, lo confronta e lo toglie (§10 di mega.md).
func (l *LavoroMEGA) prova() error {
	figli, err := l.figli(l.madre)
	if err != nil {
		return err
	}
	cancella := func(n Nodo) error {
		err := l.insisti(func() error { return l.cloud.Cancella(l.ctx, n) })
		if errors.Is(err, gomega.ENOENT) { // tolto al tentativo di prima: la conferma si era persa
			return nil
		}
		return err
	}
	for _, n := range figli { // rimasti da una prova interrotta
		if !n.Cartella && n.Byte == byteProva && nomeDiProva.MatchString(n.Nome) {
			_ = cancella(n) // se resta non è un problema per questa
		}
	}

	dati := make([]byte, byteProva)
	rand.Read(dati)
	nome := fmt.Sprintf("Polaris_prova_%x.tmp", dati[:4])
	passo := "il file di prova non è partito: "
	n, err := l.invia(l.madre, nome, bytes.NewReader(dati), byteProva, nil, func() error {
		passo = "MEGA non ha confermato il file di prova: "
		return nil
	})
	if err != nil {
		return perche(err, passo, "")
	}
	tornato, err := l.scarica(n)
	resta := cancella(n)
	switch {
	case Classe(err) == "mac":
		return &erroreNostro{testo: "il file di prova è tornato indietro rovinato"}
	case err != nil:
		return perche(err, "il file di prova non è tornato indietro: ", "")
	case !bytes.Equal(tornato, dati):
		return &erroreNostro{testo: "il file di prova è tornato indietro diverso da com'era partito"}
	case eFermata(resta):
		return resta
	case resta != nil:
		l.nota(fmt.Sprintf("Su MEGA, nella cartella %s, è rimasto il file di prova %s: si può cancellare.", l.madre.Nome, nome))
		l.esito.Prova = "riuscita: un file di prova è andato su MEGA ed è tornato indietro identico (ma non si è lasciato togliere)"
	default:
		l.esito.Prova = "riuscita: un file di prova è andato su MEGA, è tornato indietro identico ed è stato tolto"
	}
	return nil
}

// invia manda dim byte di r in un file nuovo di madre. pronto si chiama quando i pezzi sono arrivati tutti e prima che
// il file nasca: se dà errore non nasce. noti sono i file con quel nome che c'erano già.
func (l *LavoroMEGA) invia(madre Nodo, nome string, r io.Reader, dim int64, noti []Nodo, pronto func() error) (n Nodo, err error) {
	var c Caricamento
	if err := l.insisti(func() (err error) { c, err = l.cloud.Apri(l.ctx, madre, nome, dim); return }); err != nil {
		return n, err
	}
	var mandati int64
	defer func() {
		if err != nil {
			l.avanza(0, -mandati)
		}
	}()
	var b []byte
	for i, quanti := range c.Pezzi() {
		b = slices.Grow(b[:0], quanti)[:quanti]
		if _, err := io.ReadFull(r, b); err == io.EOF || err == io.ErrUnexpectedEOF {
			return n, errCambiato
		} else if err != nil {
			return n, illeggibile(err)
		}
		if err := l.insisti(func() error { return c.Manda(l.ctx, i, b) }); err != nil {
			return n, err
		}
		mandati += int64(quanti)
		l.avanza(0, int64(quanti))
	}
	if err := pronto(); err != nil {
		return n, err
	}
	n, err = c.Chiudi(l.ctx)
	if err == nil {
		return n, nil
	}
	if err := l.fermo(err); err != nil {
		return n, err
	}
	// Se la risposta si è persa il file può essere nato lo stesso: rifarlo darebbe un doppione.
	if classe := Classe(err); classe == "rete" || classe == "occupato" {
		for t := time.Duration(0); t < attesaConferma && l.tempi.Pausa(l.ctx, passoConferma) == nil; t += passoConferma {
			if n, ok := l.arrivato(madre, nome, dim, noti); ok {
				return n, nil
			}
		}
	}
	return n, err
}

// arrivato cerca in madre un file con quel nome e quella dimensione che non c'era ancora.
func (l *LavoroMEGA) arrivato(madre Nodo, nome string, dim int64, noti []Nodo) (Nodo, bool) {
	figli, _ := l.cloud.Figli(l.ctx, madre)
	i := slices.IndexFunc(figli, func(n Nodo) bool {
		return !n.Cartella && n.Nome == nome && n.Byte == dim && !conID(noti, n.ID)
	})
	if i < 0 {
		return Nodo{}, false
	}
	return figli[i], true
}

func conID(nodi []Nodo, id string) bool {
	return slices.ContainsFunc(nodi, func(n Nodo) bool { return n.ID == id })
}

// creaCartelle fa su MEGA le cartelle che mancano, anche quelle vuote.
func (l *LavoroMEGA) creaCartelle() error {
	mancano := slices.DeleteFunc(append([]string{""}, l.cartelle...), func(rel string) bool {
		return len(l.remoto.cartelle[rel]) > 0
	})
	if len(mancano) > 0 {
		l.fase("cartelle", Conto{File: int64(len(mancano))})
	}
	for _, rel := range mancano {
		madre, nome := l.madre, filepath.Base(l.dir)
		if rel != "" {
			m := l.remoto.cartelle[madreDi(rel)]
			if len(m) == 0 {
				continue // non si è creata quella di sopra: il problema è il suo
			}
			madre, nome = m[0], path.Base(rel)
		}
		n, err := l.creaCartella(madre, nome)
		switch {
		case eFermata(err):
			return err
		case err != nil && rel == "":
			return perche(err, "Non riesco a creare la cartella "+nome+" su MEGA: ", ".")
		case err != nil:
			l.problemi = append(l.problemi, ProblemaMEGA{rel, "non sono riuscito a creare la cartella su MEGA: " + Spiega(err)})
		default:
			l.remoto.cartelle[rel] = []Nodo{n}
			l.esito.Cartelle++
			l.avanza(1, 0)
		}
	}
	return nil
}

// registraPresenti mette nel diario i file riconosciuti dal nome e finisce le rinomine di un caricamento interrotto.
func (l *LavoroMEGA) registraPresenti() error {
	d, err := apriDiario(l.dir, l.cloud.Email())
	if err != nil {
		l.senzaDiario(err)
	}
	l.diario = d
	for _, v := range l.voci {
		if v.nodo.ID == "" {
			continue
		}
		if !v.registrato {
			d.scrivi(RigaDiario{v.byte, v.ns, v.nodo.ID, "-", v.rel})
		}
		l.rinominaVecchi(v)
	}
	return context.Cause(l.ctx)
}

func (l *LavoroMEGA) senzaDiario(err error) {
	l.nota("Non sono riuscito ad aggiornare sulla penna l'elenco dei file già caricati (" + copia.Messaggio(err) + "): la " +
		"prossima volta Polaris li riconoscerà da nome e dimensione.")
}

// passata manda i file, qualcuno alla volta.
func (l *LavoroMEGA) passata(voci []*voce) {
	coda := make(chan *voce)
	var tutti sync.WaitGroup
	for range insieme {
		tutti.Go(func() {
			for v := range coda {
				l.unFile(v)
			}
		})
	}
	for _, v := range voci {
		coda <- v
	}
	close(coda)
	tutti.Wait()
}

func (l *LavoroMEGA) unFile(v *voce) {
	if l.ctx.Err() != nil {
		return
	}
	l.corrente(v.rel)
	n, err := l.carica(v)
	if err == nil {
		v.nodo, v.caricato, v.err = n, true, nil
		l.diario.scrivi(RigaDiario{v.byte, v.ns, n.ID, v.impronta, v.rel})
		l.avanza(1, 0)
		l.rinominaVecchi(v)
		return
	}
	if e := new(erroreNostro); errors.As(err, &e) && e.penna && !l.raggiungibile() {
		l.fermaPer("penna")
	}
	if l.ctx.Err() == nil { // altrimenti il motivo è la fermata, non il file
		v.err = err
	}
}

// carica manda un file (§9 di mega.md). Quello che la verifica della copia non riconosce più non parte.
func (l *LavoroMEGA) carica(v *voce) (Nodo, error) {
	su := suMEGA(v.rel)
	cartelle, nome := l.remoto.cartelle[madreDi(su)], path.Base(su)
	if len(cartelle) == 0 {
		return Nodo{}, errSenzaCartella
	}
	if v.impronta != "" { // al giro di prima era partito tutto: la conferma può essere arrivata dopo
		if n, ok := l.arrivato(cartelle[0], nome, v.byte, v.altri); ok {
			return n, nil
		}
	}
	f, err := os.Open(l.percorso(v.rel))
	if err != nil {
		return Nodo{}, illeggibile(err)
	}
	defer f.Close()
	uguale := func() error {
		fi, err := f.Stat()
		if err != nil {
			return illeggibile(err)
		}
		if fi.Size() != v.byte || fi.ModTime().UnixNano() != v.ns {
			return errCambiato
		}
		return nil
	}
	if err := uguale(); err != nil {
		return Nodo{}, err
	}
	sha := sha256.New()
	verifica, tutte := sha, io.Writer(sha)
	if l.impronte.Algoritmo == "md5" {
		verifica = md5.New()
		tutte = io.MultiWriter(sha, verifica)
	}
	return l.invia(cartelle[0], nome, io.TeeReader(f, tutte), v.byte, v.altri, func() error {
		if err := uguale(); err != nil {
			return err
		}
		if m, ok := l.impronte.Righe[formato.ChiaveRel(v.rel)]; ok && m.Impronta != esadecimale(verifica) {
			return errNonCorrisponde
		}
		v.impronta = esadecimale(sha)
		return nil
	})
}

func esadecimale(h hash.Hash) string { return fmt.Sprintf("%x", h.Sum(nil)) }

// rinominaVecchi dà «(precedente <data>)» ai file con lo stesso nome ma un altro contenuto: su MEGA non si cancella
// niente (§15 di mega.md).
func (l *LavoroMEGA) rinominaVecchi(v *voce) {
	if len(v.altri) == 0 {
		return
	}
	su := suMEGA(v.rel)
	nome := path.Base(su)
	for _, cartella := range l.remoto.cartelle[madreDi(su)] {
		figli, err := l.figli(cartella)
		for i, n := range figli {
			if n.Nome != nome || !conID(v.altri, n.ID) {
				continue
			}
			nuovo := nomePrecedente(figli, nome, n.Modifica)
			if err = l.insisti(func() error { return l.cloud.Rinomina(l.ctx, n, nuovo) }); err != nil {
				break
			}
			figli[i].Nome = nuovo
			l.mu.Lock()
			l.esito.Rinominati++
			l.mu.Unlock()
		}
		if err != nil && !eFermata(err) {
			l.mu.Lock()
			l.nonRinominati = err
			l.mu.Unlock()
		}
	}
}

// nomePrecedente è il nome, libero fra i figli, per la versione di prima di un file; data è quella del suo caricamento.
func nomePrecedente(figli []Nodo, nome string, data time.Time) string {
	base, est := strings.TrimSuffix(nome, path.Ext(nome)), path.Ext(nome)
	if base == "" { // .gitignore
		base, est = nome, ""
	}
	quando := data.Local().Format("2006-01-02 15.04")
	nuovo := fmt.Sprintf("%s (precedente %s)%s", base, quando, est)
	for i := 2; slices.ContainsFunc(figli, func(n Nodo) bool { return n.Nome == nuovo }); i++ {
		nuovo = fmt.Sprintf("%s (precedente %s, %d)%s", base, quando, i, est)
	}
	return nuovo
}

// controlla rilegge la cartella su MEGA e ne riprende qualche file (§11 di mega.md).
func (l *LavoroMEGA) controlla() error {
	l.fase("controllo", Conto{})
	if err := l.leggiRemoto(); err != nil {
		return err
	}
	var presenti, spariti, doppi int64
	for _, v := range l.voci {
		if v.nodo.ID == "" {
			continue
		}
		c := false
		for _, n := range l.remoto.file[suMEGA(v.rel)] {
			if n.ID == v.nodo.ID {
				c = n.Byte == v.byte
			} else if !conID(v.altri, n.ID) {
				doppi++
			}
		}
		if c {
			presenti++
		} else {
			spariti++
			v.nodo, v.caricato, v.err = Nodo{}, false, errSparito
		}
	}
	if spariti > 0 {
		l.esito.Controllo = formato.Plurale(spariti, "file non risulta su MEGA", "file non risultano su MEGA")
	} else {
		l.esito.Controllo = formato.Plurale(presenti, "file presente su MEGA con la dimensione giusta",
			"file presenti su MEGA con la dimensione giusta")
	}
	if doppi > 0 {
		quanti := "c'è un file doppio"
		if doppi > 1 {
			quanti = "ci sono " + formato.Numero(doppi) + " file doppi"
		}
		l.nota("Su MEGA " + quanti + " con lo stesso nome nella stessa cartella: succede quando una conferma si perde. Dal sito " +
			"di MEGA si può cancellare il doppione, dopo aver controllato qual è quello giusto.")
	}
	if err := l.campione(); err != nil {
		l.esito.Campione = "interrotta"
		return err
	}
	var q Quota
	if l.insisti(func() (err error) { q, err = l.cloud.Quota(l.ctx); return }) == nil { // è solo per il rapporto
		l.esito.Spazio = q
	}
	return context.Cause(l.ctx)
}

// campione riprende da MEGA qualche file caricato adesso e lo confronta con quello che era partito.
func (l *LavoroMEGA) campione() error {
	var caricati int
	var adatti []*voce
	for _, v := range l.voci {
		if v.caricato {
			caricati++
			if v.byte <= maxByteCampione {
				adatti = append(adatti, v)
			}
		}
	}
	if n := len(adatti); n > fileCampione {
		adatti = []*voce{adatti[0], adatti[(n-1)/2], adatti[n-1]}
	}
	switch {
	case caricati == 0:
		l.esito.Campione = "non serviva: in questo giro non è stato caricato nessun file"
		return nil
	case len(adatti) == 0:
		l.esito.Campione = "non fatta: tra i file caricati non ce n'erano di abbastanza piccoli da riscaricare"
		return nil
	}
	var rovinati []string
	var nonLetto error
	for _, v := range adatti {
		dati, err := l.scarica(v.nodo)
		switch {
		case eFermata(err):
			return err
		case Classe(err) == "mac" || err == nil && fmt.Sprintf("%x", sha256.Sum256(dati)) != v.impronta:
			l.rovinato = true
			rovinati = append(rovinati, v.rel)
			// «Riprova» lo deve rimandare: glielo dice il diario o, dove la penna non si scrive, il nome cambiato su MEGA.
			l.diario.scrivi(RigaDiario{v.byte, v.ns, v.nodo.ID, rovinato, v.rel})
			v.altri = append(v.altri, v.nodo)
			l.rinominaVecchi(v)
			v.nodo, v.caricato, v.err = Nodo{}, false, errRovinato
		case err != nil:
			nonLetto = err
		}
	}
	switch n := int64(len(rovinati)); {
	case n == 1:
		l.esito.Campione = "NON riuscita: " + rovinati[0] + " " + errRovinato.testo
	case n > 1:
		l.esito.Campione = "NON riuscita: " + formato.Numero(n) + " file riletti da MEGA sono diversi dagli originali"
	case nonLetto != nil:
		l.esito.Campione = "non completata: " + motivo(nonLetto)
		l.nota("La verifica a campione non è stata completata (" + motivo(nonLetto) + "): i file sono su MEGA, ma non ho potuto " +
			"rileggerne alcuni per confrontarli.")
	default:
		l.esito.Campione = "riuscita: " + formato.Plurale(int64(len(adatti)), "file riscaricato da MEGA e identico all'originale",
			"file riscaricati da MEGA e identici all'originale")
	}
	return nil
}
