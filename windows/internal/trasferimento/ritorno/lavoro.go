package ritorno

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// RichiestaRitorno dice quale copia rimettere e con quali scelte.
type RichiestaRitorno struct {
	Copia  string `json:"copia"`
	Scelte Scelte `json:"scelte"`
}

// EsitoRitorno è com'è finito un ritorno.
type EsitoRitorno struct {
	Testo    string           `json:"testo"`    // COMPLETATO, COMPLETATO CON ERRORI, INTERROTTO
	Conteggi map[string]int64 `json:"conteggi"` // per azione: quelle di Fatto e "interrotto"
	DaParte  int64            `json:"daParte"`  // di quelli rimessi o già presenti, quanti stanno in Dati dal PC vecchio
	Rapporto string           `json:"rapporto"` // la pagina da aprire, "" se il rapporto non si è scritto
	Dati     string           `json:"dati"`     // Dati dal PC vecchio, "" se non c'è
	Avvisi   []string         `json:"avvisi"`   // della copia e del piano
	Problemi []Fatto          `json:"problemi"` // al massimo 200
	Gruppi   []copia.Gruppo   `json:"gruppi"`   // tutti i problemi per causa, con i passi
}

// StatoRitorno è quello che la pagina vede di un ritorno.
type StatoRitorno struct {
	Fase        string             `json:"fase"` // "controllo", "scrittura", "finita"
	Avanzamento *copia.Avanzamento `json:"avanzamento,omitempty"`
	Esito       *EsitoRitorno      `json:"esito,omitempty"`  // fase "finita"
	Errore      string             `json:"errore,omitempty"` // perché non è partito o si è fermato, o rapporto non scritto
}

// LavoroRitorno è un ritorno, in corso o finito.
type LavoroRitorno struct {
	r     RichiestaRitorno
	amb   AmbienteR
	ctx   context.Context
	ferma context.CancelCauseFunc // senza motivo quando lo chiede il tecnico
	fatto chan struct{}

	mu      sync.Mutex
	stato   StatoRitorno
	inizio  time.Time // della scrittura
	letti   int64     // dalla copia, per la velocità
	rifiuti int       // scritture non riuscite di fila
}

const (
	rifiutiDiFila = 40 // come nella copia: poi il disco non lavora più
	maxProblemi   = 200
)

var (
	errAnnullato = errors.New("Ritorno annullato: non è stato rimesso nessun file.")
	errStaccata  = errors.New("L'unità con la copia si è scollegata durante il ritorno. Ricollegala e rifai il ritorno: " +
		"i file già rimessi si saltano.")
	errRifiuti = fmt.Errorf("Mi sono fermato dopo %d errori di fila: controlla il disco di questo PC e l'unità con la copia.",
		rifiutiDiFila)

	// mancano dice a quale domanda il tecnico deve ancora rispondere.
	mancano = map[string]string{
		"onedrive": "Alcune cartelle di questo PC stanno in OneDrive: prima scegli dove rimettere i loro file.",
		"server":   "Alcune cartelle di questo PC stanno su un server: prima scegli dove rimettere i loro file.",
	}
)

// StessoUtente dà errore se Polaris non gira con l'utente entrato in Windows: i file finirebbero nel profilo di un
// altro (§7.2, punto 1, del progetto).
func StessoUtente(amb AmbienteR) error {
	sessione, err := amb.UtenteSessione()
	processo, errP := amb.UtenteProcesso()
	switch {
	case err != nil || errP != nil:
		return errors.New("Windows non dice con quale utente è aperto Polaris: per non sbagliare profilo il ritorno non parte.")
	case !strings.EqualFold(sessione, processo):
		return fmt.Errorf("Polaris è aperto con un altro utente di Windows (%s) e non con quello entrato in questa sessione "+
			"(%s): i file finirebbero nel profilo sbagliato.", processo, sessione)
	}
	return nil
}

// Anteprima dice che cosa farebbe il ritorno, senza scrivere niente.
func Anteprima(ctx context.Context, r RichiestaRitorno, amb AmbienteR) (*PianoRitorno, error) {
	_, p, err := prepara(ctx, r, amb)
	return p, err
}

func apriCopia(ctx context.Context, percorso string) (*Contenuto, error) {
	cop, ok := formato.Riconosci(percorso)
	if !ok {
		return nil, fmt.Errorf("In %s non c'è una copia: controlla che l'unità sia collegata.", percorso)
	}
	c, err := Leggi(ctx, cop)
	if err != nil {
		return nil, fmt.Errorf("La copia non si legge: %s", copia.Messaggio(err))
	}
	return c, nil
}

// prepara legge la copia e decide dove va ogni file.
func prepara(ctx context.Context, r RichiestaRitorno, amb AmbienteR) (*Contenuto, *PianoRitorno, error) {
	c, err := apriCopia(ctx, r.Copia)
	if err != nil {
		return nil, nil, err
	}
	d, err := amb.Destinazioni()
	if err != nil {
		return nil, nil, fmt.Errorf("Windows non dice dove sono le cartelle dell'utente: %s", copia.Messaggio(err))
	}
	p, err := Pianifica(c, r.Scelte, d, amb)
	return c, p, err
}

// AvviaRitorno comincia il ritorno e torna subito.
func AvviaRitorno(r RichiestaRitorno, amb AmbienteR) *LavoroRitorno {
	ctx, ferma := context.WithCancelCause(context.Background())
	l := &LavoroRitorno{r: r, amb: amb, ctx: ctx, ferma: ferma, fatto: make(chan struct{}), stato: StatoRitorno{Fase: "controllo"}}
	go func() {
		defer close(l.fatto)
		defer ferma(nil)
		esito, err := l.lavora()
		l.mu.Lock()
		defer l.mu.Unlock()
		l.stato.Fase, l.stato.Esito = "finita", esito
		if err != nil {
			l.stato.Errore = err.Error()
		}
	}()
	return l
}

// Stato dà una fotografia del lavoro.
func (l *LavoroRitorno) Stato() StatoRitorno {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.stato
}

// Conferma dà sempre falso: le scelte del ritorno si fanno prima di avviarlo.
func (l *LavoroRitorno) Conferma(bool) bool { return false }

// Ferma interrompe il lavoro. Dà falso se era già finito.
func (l *LavoroRitorno) Ferma() bool {
	select {
	case <-l.fatto:
		return false
	default:
		l.ferma(nil)
		return true
	}
}

// Fatto si chiude quando il lavoro è finito.
func (l *LavoroRitorno) Fatto() <-chan struct{} { return l.fatto }

// lavora fa tutto il ritorno. Senza esito non ha rimesso niente; con l'esito, l'errore dice perché si è fermato o che il
// rapporto non si è scritto.
func (l *LavoroRitorno) lavora() (*EsitoRitorno, error) {
	amb := l.amb
	if err := StessoUtente(amb); err != nil {
		return nil, err
	}
	if _, ok := formato.Riconosci(l.r.Copia); ok { // altrimenti lo dice prepara, senza lasciare un blocco lì
		libera, err := formato.PrendiBlocco(l.r.Copia, l.blocco(), amb.Vivo)
		if err == nil {
			defer libera()
		} else if !errors.As(err, new(*fs.PathError)) { // su una penna in sola lettura si va avanti senza
			return nil, err
		}
	}
	g, chiudi, err := l.giornale()
	if err != nil {
		return nil, err
	}
	defer chiudi()

	c, p, err := prepara(l.ctx, l.r, amb)
	switch {
	case l.ctx.Err() != nil:
		return nil, errAnnullato
	case err != nil:
		return nil, err
	case len(p.Domande) > 0:
		return nil, errors.New(mancano[p.Domande[0]])
	}
	defer sistema.Sveglia()()
	return l.riassumi(c, p, l.scrivi(c, p, g))
}

func (l *LavoroRitorno) blocco() formato.Blocco {
	return formato.Blocco{PID: os.Getpid(), Avvio: l.amb.Avvio, PC: l.amb.PC, Lavoro: "ritorno", Inizio: l.amb.Ora()}
}

// giornale apre il giornale e cancella quello che un ritorno di prima ha lasciato a metà. Il giornale è uno solo per
// utente e un altro Polaris può star rimettendo un'altra copia: il blocco viene prima, o gli toglieremmo i suoi file.
func (l *LavoroRitorno) giornale() (g *Giornale, chiudi func(), err error) {
	dir := filepath.Dir(l.amb.Giornale)
	errDati := func(err error) error {
		return fmt.Errorf("Non posso scrivere nella cartella dei dati di Polaris (%s): %s", dir, copia.Messaggio(err))
	}
	if err := os.MkdirAll(dir, 0o777); err != nil {
		return nil, nil, errDati(err)
	}
	libera, err := formato.PrendiBlocco(dir, l.blocco(), l.amb.Vivo)
	if errors.As(err, new(*fs.PathError)) {
		return nil, nil, errDati(err)
	}
	if err != nil {
		return nil, nil, errors.New("Su questo PC un altro Polaris sta già facendo un ritorno: aspetta che finisca o chiudilo.")
	}
	if g, err = ApriGiornale(l.amb.Giornale); err != nil {
		libera()
		return nil, nil, errDati(err)
	}
	g.Pulisci(func(disco string) bool { return l.amb.ServerRisponde(disco, attesaServer) }) // quello che resta si toglie la volta dopo
	return g, func() { g.Chiudi(); libera() }, nil
}

// scrivi rimette i file: quelli piccoli da 1 a 16 alla volta e, insieme, uno solo di quelli grandi. Poi le cartelle
// vuote e le date. Dà un Fatto per ogni file, nell'ordine del piano, e in fondo i file che la copia ha perso e le cartelle che
// non sono andate.
func (l *LavoroRitorno) scrivi(c *Contenuto, p *PianoRitorno, g *Giornale) []Fatto {
	w := nuovoScrittore(c, l.r.Scelte, p.Dati, l.amb, g, func(byte int64) {
		l.avanza(func(av *copia.Avanzamento) {
			av.Byte += byte
			l.letti += byte
			if d := l.amb.Ora().Sub(l.inizio).Seconds(); d > 0 {
				av.Velocita = int64(float64(l.letti) / d)
			}
		})
	})
	w.pieno.Store(slices.ContainsFunc(p.Riepiloghi, func(r Riepilogo) bool { return !r.Basta }))
	fatti := make([]Fatto, len(p.Azioni))
	av := copia.Avanzamento{Fase: "scrittura"}
	var piccoli, grandi []int
	for i, a := range p.Azioni {
		switch {
		case a.Escluso != "":
			fatti[i] = w.uno(l.ctx, a, nil)
			continue
		case a.Elemento.Byte >= soglia:
			grandi = append(grandi, i)
		default:
			piccoli = append(piccoli, i)
		}
		av.FileTotali++
		av.ByteTotali += a.Elemento.Byte
	}
	l.mu.Lock()
	l.stato.Fase, l.stato.Avanzamento, l.inizio = "scrittura", &av, l.amb.Ora()
	l.mu.Unlock()

	var wg sync.WaitGroup
	corsie := func(elenco []int, quante int) {
		coda := make(chan int, len(elenco))
		for _, i := range elenco {
			coda <- i
		}
		close(coda)
		for range min(quante, len(elenco)) {
			wg.Go(func() {
				buf := make([]byte, 4<<20)
				for i := range coda {
					if l.ctx.Err() != nil {
						return
					}
					l.avanza(func(av *copia.Avanzamento) { av.Corrente = p.Azioni[i].Elemento.Rel })
					fatti[i] = l.fine(w.uno(l.ctx, p.Azioni[i], buf))
				}
			})
		}
	}
	meccanico, err := l.amb.Meccanico(c.Copia.Percorso)
	corsie(piccoli, copia.ScegliParallelo(l.r.Scelte.Parallelo, meccanico || err != nil))
	corsie(grandi, 1)
	wg.Wait()

	for i, a := range p.Azioni {
		if fatti[i].Azione == "" {
			fatti[i] = Fatto{Azione: "interrotto", Rel: a.Elemento.Rel, Dest: a.Dest, Byte: a.Elemento.Byte}
		}
	}
	cartella := func(rel, dest string, err error) {
		f := Fatto{Rel: rel, Dest: dest, Cartella: true}
		w.sbaglia(&f, err)
		fatti = append(fatti, f)
	}
	for _, e := range p.Mancanti {
		fatti = append(fatti, Fatto{Azione: "errore", Rel: e.Rel, Nota: "nella copia non c'è più", Causa: "mancante"})
	}
	for _, n := range c.NonLette {
		cartella(n.Rel, "", lettura{n.Err})
	}
	for _, a := range p.Vuote {
		if l.ctx.Err() != nil {
			break
		}
		if err := w.cartella(a.Dest, a.Elemento.Rel); err != nil {
			cartella(a.Elemento.Rel, a.Dest, err)
		}
	}
	w.dateCartelle()
	return fatti
}

// fine conta un file finito. Dopo un errore guarda se la copia c'è ancora, e si ferma se gli errori del disco sono troppi
// di fila. Gli accessi negati non contano: possono riguardare una cartella sola.
func (l *LavoroRitorno) fine(f Fatto) Fatto {
	if f.Azione == "errore" {
		if _, err := os.Stat(l.r.Copia); err != nil {
			f.Causa = "dispositivo"
			l.ferma(errStaccata)
		}
	}
	l.avanza(func(av *copia.Avanzamento) {
		if f.Azione != "" {
			av.File++
			av.Byte += f.Byte - f.letti
		}
		switch f.Azione {
		case "creato", "rinominato", "rovinato":
			l.rifiuti = 0
		case "errore":
			if g := gruppoDi(&f); g == "scrittura" || g == "dispositivo" {
				l.rifiuti++
			}
		}
		if l.rifiuti == rifiutiDiFila {
			l.ferma(errRifiuti)
		}
	})
	return f
}

// avanza cambia l'avanzamento. Ne fa uno nuovo: quello di prima può averlo in mano la pagina.
func (l *LavoroRitorno) avanza(cambia func(*copia.Avanzamento)) {
	l.mu.Lock()
	defer l.mu.Unlock()
	av := *l.stato.Avanzamento
	cambia(&av)
	l.stato.Avanzamento = &av
}

// riassumi fa l'esito e scrive il rapporto.
func (l *LavoroRitorno) riassumi(c *Contenuto, p *PianoRitorno, fatti []Fatto) (*EsitoRitorno, error) {
	e := &EsitoRitorno{Testo: "COMPLETATO", Conteggi: map[string]int64{}, Problemi: []Fatto{}, Gruppi: gruppi(fatti, l.amb),
		Avvisi: append(append([]string{}, c.Avvisi...), p.Avvisi...)}
	for i, f := range fatti {
		e.Conteggi[f.Azione]++
		if i < len(p.Azioni) && p.Azioni[i].Base == p.Dati && f.Nota != notaRovinato &&
			(f.Azione == "creato" || f.Azione == "rinominato" || f.Azione == "presente") {
			e.DaParte++
		}
		if gruppoDi(&f) != "" {
			e.Testo = "COMPLETATO CON ERRORI"
			if len(e.Problemi) < maxProblemi {
				e.Problemi = append(e.Problemi, f)
			}
		}
	}
	var errori []string
	if perche := context.Cause(l.ctx); perche != nil {
		e.Testo = "INTERROTTO"
		if perche != context.Canceled { // non l'ha chiesto il tecnico
			errori = append(errori, perche.Error())
		}
	}
	r := &rapporto{amb: l.amb, s: l.r.Scelte, c: c, p: p, fatti: fatti, esito: e, inizio: l.inizio, fine: l.amb.Ora(),
		fermo: strings.Join(errori, " ")}
	var err error
	if e.Rapporto, err = r.salva(); err != nil {
		errori = append(errori, "Non sono riuscito a scrivere il rapporto: "+copia.Messaggio(err))
	}
	if fi, err := os.Stat(sistema.PercorsoLungo(p.Dati)); err == nil && fi.IsDir() {
		e.Dati = p.Dati
	}
	if len(errori) > 0 {
		return e, errors.New(strings.Join(errori, " "))
	}
	return e, nil
}
