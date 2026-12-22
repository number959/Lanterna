package mega

import (
	"context"
	"path/filepath"
	"sync"
	"time"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/formato"
)

// Tempi sono le attese del caricamento; nei test passano subito.
type Tempi struct {
	Pausa func(ctx context.Context, d time.Duration) error // se ctx finisce dà la sua causa
	Rete  time.Duration                                    // quanto può mancare la rete prima di fermarsi
}

// TempiVeri sono quelli del vecchio Vega.
func TempiVeri() Tempi {
	return Tempi{Rete: 10 * time.Minute, Pausa: func(ctx context.Context, d time.Duration) error {
		select {
		case <-ctx.Done():
			return context.Cause(ctx)
		case <-time.After(d):
			return nil
		}
	}}
}

// Conto è un numero di file con la loro dimensione.
type Conto struct {
	File int64 `json:"file"`
	Byte int64 `json:"byte"`
}

// ProblemaMEGA è un file rimasto fuori, o una cartella che non si legge o non si crea.
type ProblemaMEGA struct {
	Percorso string `json:"percorso"` // nella copia
	Motivo   string `json:"motivo"`
}

// EsitoMEGA è com'è finito un caricamento.
type EsitoMEGA struct {
	Testo       string         `json:"testo"` // valore della riga «Esito:»
	Titolo      string         `json:"titolo"`
	Sotto       string         `json:"sotto"`
	Causa       string         `json:"causa,omitempty"` // INTERROTTO: una chiave di fermate
	Copia       Conto          `json:"copia"`
	Caricati    Conto          `json:"caricati"` // adesso
	GiaPresenti Conto          `json:"giaPresenti"`
	NonCaricati Conto          `json:"nonCaricati"`
	Rinominati  int64          `json:"rinominati"` // versioni di prima, ora «(precedente …)»
	Cartelle    int64          `json:"cartelle"`   // create adesso nella cartella della copia, lei compresa
	Prova       string         `json:"prova"`      // di andata e ritorno; "" se non ci si è arrivati, come le due sotto
	Controllo   string         `json:"controllo"`
	Campione    string         `json:"campione"`
	Problemi    []ProblemaMEGA `json:"problemi"` // al massimo 200; tutti nel rapporto
	AltriProb   int64          `json:"altriProblemi"`
	Note        []string       `json:"note"`
	Secondi     int64          `json:"secondi"`
	Velocita    int64          `json:"velocita"` // byte al secondo
	Spazio      Quota          `json:"spazio"`   // alla fine; Totale 0 = non si sa
	Rapporto    string         `json:"rapporto"` // percorso, "" se non si è scritto
}

// StatoMEGA è quello che la pagina vede di un caricamento.
type StatoMEGA struct {
	Fase        string             `json:"fase"`     // "analisi", "prova", "cartelle", "caricamento", "controllo", "finita"
	Cartella    string             `json:"cartella"` // la copia, sulla penna
	Dove        string             `json:"dove"`     // "STARNET Vega/<cartella della copia>"
	Account     string             `json:"account"`
	Avanzamento *copia.Avanzamento `json:"avanzamento,omitempty"`
	Messaggio   string             `json:"messaggio,omitempty"` // «La rete non risponde: aspetto e riprovo…»
	Esito       *EsitoMEGA         `json:"esito,omitempty"`     // fase "finita"
	Errore      string             `json:"errore,omitempty"`    // il rapporto non si è scritto
}

// LavoroMEGA è un caricamento, in corso o finito.
type LavoroMEGA struct {
	dir   string
	cloud Cloud
	amb   copia.Ambiente
	tempi Tempi
	ctx   context.Context
	ferma context.CancelCauseFunc // la causa è una *fermata
	fatto chan struct{}

	copia      formato.Copia
	impronte   formato.Manifesto
	voci       []*voce
	cartelle   []string // della copia, prima le madri
	madre      Nodo     // «STARNET Vega» o «SalvaDati» su MEGA; ID "" finché non c'è
	remoto     remoto
	diario     *diario
	confronto  bool   // si sa quali file ci sono già
	cominciato bool   // la prova è passata: da qui su MEGA arrivano file
	rovinato   bool   // un file riletto da MEGA è diverso
	giro       string // il messaggio da mostrare quando la rete va

	mu       sync.Mutex
	stato    StatoMEGA
	esito    EsitoMEGA // quello che si sa finora
	problemi []ProblemaMEGA
	inizio   time.Time
	partenza time.Time // del primo file
	spediti  int64     // byte mandati davvero, per la velocità
	// nonRinominati è il motivo per cui una versione di prima ha ancora il nome di quella nuova.
	nonRinominati error
}

// fermata è il motivo per cui un caricamento si interrompe.
type fermata struct{ causa, testo string }

func (f *fermata) Error() string { return f.testo }

var fermate = map[string]string{
	"utente":   "L'hai fermato tu.",
	"rete":     "La rete è mancata troppo a lungo.",
	"sessione": "La sessione con MEGA si è chiusa: accedi di nuovo e riprendi.",
	"spazio":   "Lo spazio su MEGA è finito: libera spazio o passa a un piano più grande, poi riprendi.",
	"bloccato": "MEGA ha bloccato l'account: entra da mega.nz con un browser per vedere il motivo.",
	"penna":    "L'unità con la copia non è più raggiungibile: ricollegala e riprendi.",
}

// fermaPer ferma il lavoro e dà la causa: la prima, se era già fermo.
func (l *LavoroMEGA) fermaPer(causa string) error {
	l.ferma(&fermata{causa, fermate[causa]})
	return context.Cause(l.ctx)
}

// AvviaCaricamento comincia a mandare su MEGA la copia che sta in dir e torna subito. Rifatto sulla stessa copia
// riprende: carica solo quello che manca.
func AvviaCaricamento(dir string, c Cloud, amb copia.Ambiente, t Tempi) *LavoroMEGA {
	ctx, ferma := context.WithCancelCause(context.Background())
	l := &LavoroMEGA{dir: dir, cloud: c, amb: amb, tempi: t, ctx: ctx, ferma: ferma, fatto: make(chan struct{}),
		inizio: amb.Ora(), esito: EsitoMEGA{Problemi: []ProblemaMEGA{}, Note: []string{}},
		stato: StatoMEGA{Fase: "analisi", Cartella: dir, Dove: radiceMEGA + "/" + filepath.Base(dir), Account: c.Email()}}
	go func() {
		defer close(l.fatto)
		defer ferma(nil)
		defer amb.Sveglia()()
		libera, err := l.prendi()
		if err == nil {
			err = l.lavora()
		}
		errore := l.chiudi(err)
		libera()
		l.mu.Lock()
		defer l.mu.Unlock()
		l.stato.Fase, l.stato.Esito, l.stato.Errore, l.stato.Messaggio = "finita", &l.esito, errore, ""
	}()
	return l
}

// Stato dà una fotografia del caricamento.
func (l *LavoroMEGA) Stato() StatoMEGA {
	l.mu.Lock()
	defer l.mu.Unlock()
	s := l.stato
	if s.Avanzamento != nil {
		a := *s.Avanzamento
		s.Avanzamento = &a
	}
	return s
}

// Ferma interrompe il caricamento. Dà falso se era già finito.
func (l *LavoroMEGA) Ferma() bool {
	select {
	case <-l.fatto:
		return false
	default:
		l.fermaPer("utente")
		return true
	}
}

// Fatto si chiude quando il caricamento è finito.
func (l *LavoroMEGA) Fatto() <-chan struct{} { return l.fatto }

// Conferma c'è perché ce l'hanno gli altri lavori: qui non si chiede niente.
func (l *LavoroMEGA) Conferma(bool) bool { return false }

// fase cambia fase; se ha qualcosa da contare l'avanzamento riparte da zero.
func (l *LavoroMEGA) fase(nome string, c Conto) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.stato.Fase = nome
	if c.File > 0 {
		l.stato.Avanzamento = &copia.Avanzamento{Fase: nome, FileTotali: c.File, ByteTotali: c.Byte}
	}
}

func (l *LavoroMEGA) messaggio(testo string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.stato.Messaggio = testo
}

func (l *LavoroMEGA) corrente(rel string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.stato.Avanzamento.Corrente = rel
}

// avanza conta quello che è arrivato su MEGA; i byte di un file che non ce l'ha fatta si tolgono.
func (l *LavoroMEGA) avanza(file, byte int64) {
	l.mu.Lock()
	defer l.mu.Unlock()
	a := l.stato.Avanzamento
	if a == nil { // la prova
		return
	}
	a.File += file
	a.Byte += byte
	l.spediti += max(0, byte)
	a.Velocita = l.velocita()
}

// velocita è la media dal primo file; si chiama con mu preso, o quando non parte più niente.
func (l *LavoroMEGA) velocita() int64 {
	if s := l.amb.Ora().Sub(l.partenza).Seconds(); s > 0 {
		return int64(float64(l.spediti) / s)
	}
	return 0
}

func (l *LavoroMEGA) nota(testo string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.esito.Note = append(l.esito.Note, testo)
}
