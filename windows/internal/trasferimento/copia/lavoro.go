package copia

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"sync"

	"lanterna/internal/trasferimento/formato"
)

// Stato è quello che la pagina vede di una copia.
type Stato struct {
	Fase        string       `json:"fase"`     // "analisi", "conferma", "copia", "verifica", "finita"
	Verifica    string       `json:"verifica"` // quella con cui è partita: "completa" | "rapida"
	Cartella    string       `json:"cartella"`
	Trovati     int64        `json:"trovati"`
	Corrente    string       `json:"corrente,omitempty"`
	Avanzamento *Avanzamento `json:"avanzamento,omitempty"`
	Avvisi      []Avviso     `json:"avvisi,omitempty"` // fase "conferma"
	Esito       *Esito       `json:"esito,omitempty"`  // fase "finita"
	Errore      string       `json:"errore,omitempty"` // controlli falliti, copia annullata o rapporto non scritto
}

// Lavoro è una copia, in corso o finita.
type Lavoro struct {
	r        Richiesta
	amb      Ambiente
	ctx      context.Context
	ferma    context.CancelFunc
	fatto    chan struct{}
	risposta chan bool // agli avvisi; ha un posto, così Conferma non aspetta

	mu     sync.Mutex
	stato  Stato
	chiede bool // aspetta una risposta agli avvisi
}

var errAnnullata = errors.New("Copia annullata: non è stato copiato nessun file.")

// Avvia comincia la copia e torna subito.
func Avvia(r Richiesta, amb Ambiente) *Lavoro { return avvia(r, amb, Stato{}) }

// avvia comincia la copia. prima è com'era finita quella che si riprova: se questa non riesce a cominciare resta com'era,
// con il suo rapporto e la possibilità di riprovare.
func avvia(r Richiesta, amb Ambiente, prima Stato) *Lavoro {
	r.Tentativo = max(r.Tentativo, 1)
	ctx, ferma := context.WithCancel(context.Background())
	l := &Lavoro{r: r, amb: amb, ctx: ctx, ferma: ferma, fatto: make(chan struct{}), risposta: make(chan bool, 1),
		stato: Stato{Fase: "analisi", Verifica: r.Verifica}}
	go func() {
		defer close(l.fatto)
		defer ferma()
		esito, err := l.lavora()
		l.cambia(func(s *Stato) {
			s.Fase, s.Esito = "finita", esito
			if err != nil {
				s.Errore = err.Error()
			}
			if esito == nil && prima.Esito != nil {
				s.Esito, s.Cartella, s.Errore = prima.Esito, prima.Cartella, "Non posso riprovare adesso. "+s.Errore
				if err == errAnnullata {
					s.Errore = ""
				}
			}
		})
	}()
	return l
}

// Riprova rifà la copia appena finita: i file già copiati sono «già presenti» e si tentano solo gli altri. Dà nil se la
// copia non è finita o non è mai cominciata.
func (l *Lavoro) Riprova() *Lavoro {
	s := l.Stato()
	if s.Esito == nil {
		return nil
	}
	r := l.r
	r.Aggiorna = s.Cartella
	r.Tentativo++
	return avvia(r, l.amb, s)
}

// Stato dà una fotografia del lavoro.
func (l *Lavoro) Stato() Stato {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.stato
}

// Conferma risponde agli avvisi. Dà falso se il lavoro non aspetta una risposta.
func (l *Lavoro) Conferma(continua bool) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if !l.chiede {
		return false
	}
	l.chiede = false
	l.risposta <- continua
	return true
}

// Ferma interrompe il lavoro. Dà falso se era già finito.
func (l *Lavoro) Ferma() bool {
	select {
	case <-l.fatto:
		return false
	default:
		l.ferma()
		return true
	}
}

// Fatto si chiude quando il lavoro è finito.
func (l *Lavoro) Fatto() <-chan struct{} { return l.fatto }

func (l *Lavoro) cambia(f func(*Stato)) {
	l.mu.Lock()
	defer l.mu.Unlock()
	f(&l.stato)
}

// lavora fa tutta la copia: controlli, analisi, conferma degli avvisi, copia e rapporti. Senza esito non si è copiato
// niente; con l'esito, l'errore dice che i rapporti non si sono scritti tutti.
func (l *Lavoro) lavora() (esito *Esito, err error) {
	cartella, u, err := ControllaDestinazione(l.r, l.amb)
	if err != nil {
		return nil, err
	}
	l.cambia(func(s *Stato) { s.Cartella = cartella })
	defer func() {
		if esito == nil && l.r.Aggiorna == "" {
			os.Remove(cartella) // nuova e rimasta vuota
		}
	}()
	libera, err := formato.PrendiBlocco(cartella, formato.Blocco{PID: os.Getpid(), Avvio: l.amb.Avvio, PC: l.amb.PC,
		Lavoro: "copia", Inizio: l.amb.Ora()}, l.amb.Vivo)
	if pe := (*fs.PathError)(nil); errors.As(err, &pe) {
		err = erroreDestinazione(nomeUnita(filepath.Dir(cartella)), "scrivere sulla destinazione", err)
	}
	if err != nil {
		return nil, err
	}
	defer libera()

	p, err := Analizza(l.ctx, l.r, cartella, u, l.amb, func(n int64, corrente string) {
		l.cambia(func(s *Stato) { s.Trovati, s.Corrente = n, corrente })
	})
	if err != nil {
		return nil, errAnnullata
	}
	l.cambia(func(s *Stato) { s.Trovati, s.Corrente = p.Trovati, "" })
	if continua := len(p.Avvisi) == 0 || l.chiedi(p.Avvisi); !continua || l.ctx.Err() != nil {
		return nil, errAnnullata
	}

	l.cambia(func(s *Stato) { s.Fase = "copia" })
	defer l.amb.Sveglia()()
	// Il rapporto e l'elenco di prima non valgono più: se la copia si ferma a metà non devono restare.
	via := []string{formato.NomeRapportoHTML, formato.NomeProblemi}
	if vecchio, err := formato.LeggiIndice(cartella); err == nil {
		unisci(vecchio, p)
	} else {
		via = append(via, formato.NomeManifesto) // del vecchio Vega: con l'indice i suoi «riletti» sembrerebbero veri
	}
	for _, nome := range via {
		os.Remove(filepath.Join(cartella, nome))
	}
	// Se questi non si scrivono non si scriveranno neanche i file, o il rapporto finale: lo dirà quello.
	formato.ScriviAtomico(filepath.Join(cartella, formato.NomeRapporto), rapportoProvvisorio(l.amb, l.amb.Ora()))
	formato.ScriviIndice(cartella, &p.Indice)
	os.WriteFile(filepath.Join(cartella, formato.NomeVentoy), nil, 0o666)
	res := Copia(l.ctx, p, l.r, l.amb, func(a Avanzamento) {
		l.cambia(func(s *Stato) { s.Fase, s.Corrente, s.Avanzamento = a.Fase, a.Corrente, &a })
	})
	rie := riassumi(l.r, l.amb, p, res)
	if rie.esito.Rapporto, err = rie.scrivi(); err != nil {
		err = fmt.Errorf("Non sono riuscito a scrivere il rapporto sulla destinazione: %s", Messaggio(err))
	}
	return &rie.esito, err
}

// chiedi mostra gli avvisi e aspetta la risposta o l'interruzione.
func (l *Lavoro) chiedi(avvisi []Avviso) (continua bool) {
	l.cambia(func(s *Stato) { s.Fase, s.Avvisi, l.chiede = "conferma", avvisi, true })
	select {
	case continua = <-l.risposta:
	case <-l.ctx.Done():
	}
	l.cambia(func(s *Stato) { s.Avvisi, l.chiede = nil, false })
	return continua
}

// unisci tiene nell'indice nuovo quello che di una copia aggiornata resta com'era: le cartelle non scelte questa volta,
// i loro profili e i contrassegni dei file che l'analisi non ha rivisto.
func unisci(vecchio *formato.Indice, p *Piano) {
	nuovo := &p.Indice
	radici, profili := nuovo.Radici, nuovo.Profili
	for _, r := range vecchio.Radici {
		if !slices.ContainsFunc(radici, func(n formato.Radice) bool { return dentro(r.Percorso, n.Percorso) }) {
			nuovo.Radici = append(nuovo.Radici, r)
		}
	}
	for _, u := range vecchio.Profili {
		if !slices.ContainsFunc(profili, func(n formato.Profilo) bool { return chiave(n.Percorso) == chiave(u.Percorso) }) {
			nuovo.Profili = append(nuovo.Profili, u)
		}
	}
	rivisti := map[string]bool{}
	for _, v := range slices.Concat(p.File, p.Presenti) {
		rivisti[v.Rel] = true
	}
	for rel, zona := range vecchio.Zone {
		if !rivisti[rel] {
			if nuovo.Zone == nil {
				nuovo.Zone = map[string]int{}
			}
			nuovo.Zone[rel] = zona
		}
	}
}
