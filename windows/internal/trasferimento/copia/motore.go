package copia

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"hash"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// Avanzamento dice alla pagina a che punto è la copia.
type Avanzamento struct {
	Fase       string `json:"fase"` // "copia" | "verifica"
	File       int64  `json:"file"`
	FileTotali int64  `json:"fileTotali"`
	Byte       int64  `json:"byte"`
	ByteTotali int64  `json:"byteTotali"`
	Corrente   string `json:"corrente"`
	Velocita   int64  `json:"velocita"` // byte al secondo, media
}

// Risultato è quello che la copia ha fatto. Ogni file del piano è copiato (in Impronte) oppure ha un problema; i file
// «modificato» sono copiati e hanno anche il problema, che è un avviso.
type Risultato struct {
	Copiati, ByteCopiati int64
	Velocita             int64 // byte al secondo della copia, media
	Riletti, ByteRiletti int64
	Diretta              bool // rilettura senza cache riuscita su tutti i file
	CartelleCreate       int64
	DateNonConservate    int64
	Problemi             []Problema
	Impronte             map[string]string // rel → SHA-256, dei file copiati adesso
	Fatale               string            // interruzione per la destinazione; "" altrimenti
	Interrotta           bool              // dall'utente
	DuranteVerifica      bool
	Inizio, Fine         time.Time
}

const (
	blocco        = 4 << 20  // buffer di lettura e scrittura (§8.1 di motore.md)
	soglia        = 32 << 20 // da qui in su un file va nella corsia dei grandi e si chiude con Sync
	prealloca     = 8 << 20  // da qui in su la dimensione si fissa prima di scrivere (§9.2)
	rifiutiDiFila = 40       // scritture rifiutate di fila che fermano la copia (§10.3)
)

// lavoratore copia un file per volta con i suoi buffer (tre per leggere in anticipo i file grandi) e lo SHA-256.
type lavoratore struct {
	buf [][]byte
	h   hash.Hash
}

// copiato è quello che si sa di un file del piano.
type copiato struct {
	fatto               bool // copiato o con il suo problema
	ok                  bool // è nella copia
	impronta            []byte
	byte                int64
	creazione, modifica time.Time // date messe sulla copia
}

type motore struct {
	ctx    context.Context
	p      *Piano
	amb    Ambiente
	avanza func(Avanzamento)
	fat    bool
	unita  string              // la destinazione nei messaggi
	rotte  map[string]Problema // cartelle non create, per Rel
	stato  []copiato
	fermo  atomic.Bool // errore fatale

	mu        sync.Mutex // per quello che segue e per res
	res       *Risultato
	difila    int
	pieno     bool // la destinazione ha detto «spazio esaurito»
	indiretta bool // una rilettura è passata dalla cache
	av        Avanzamento
	inizio    time.Time // della fase
	letti     int64     // byte letti nella fase, per la velocità
}

// Copia copia i file del piano (§8-§11 di motore.md): prima le cartelle, poi i file in parallelo, poi il controllo
// finale e, con la verifica completa, la rilettura; alla fine le date delle cartelle. Si ferma se ctx è annullato
// o se la destinazione si stacca o rifiuta 40 scritture di fila.
func Copia(ctx context.Context, p *Piano, r Richiesta, amb Ambiente, avanza func(Avanzamento)) *Risultato {
	if avanza == nil {
		avanza = func(Avanzamento) {}
	}
	m := &motore{ctx: ctx, p: p, amb: amb, avanza: avanza, fat: suFAT(p.Unita.FS),
		unita: nomeUnita(filepath.Dir(p.Cartella)), rotte: map[string]Problema{}, stato: make([]copiato, len(p.File)),
		res: &Risultato{Inizio: amb.Ora(), Impronte: map[string]string{}}}
	m.creaCartelle()
	tutti := make([]int, len(p.File))
	for i := range tutti {
		tutti[i] = i
	}
	m.fase("copia", tutti, m.res.Inizio)
	m.corsie(tutti, m.uno)
	m.res.Velocita = m.av.Velocita
	m.res.Interrotta = m.nonTentati() > 0 && ctx.Err() != nil
	if !m.fermo.Load() {
		m.controllo()
	}
	if !m.fermo.Load() && !m.res.Interrotta && r.Verifica == "completa" {
		m.verifica()
	}
	if !m.fermo.Load() {
		m.dateCartelle()
	}
	for i, s := range m.stato {
		if s.ok {
			m.res.Impronte[p.File[i].Rel] = hex.EncodeToString(s.impronta)
		}
	}
	m.res.Diretta = m.res.Riletti > 0 && !m.indiretta
	m.res.Fine = amb.Ora()
	return m.res
}

func (m *motore) dest(rel string) string { return filepath.Join(m.p.Cartella, filepath.FromSlash(rel)) }

// fermata dice se smettere di prendere file: errore fatale o interruzione.
func (m *motore) fermata() bool { return m.fermo.Load() || m.ctx.Err() != nil }

// fatale ferma la copia per la destinazione (§10.3 di motore.md); vale il primo motivo.
func (m *motore) fatale(cosa string) {
	m.mu.Lock()
	if m.res.Fatale == "" {
		m.res.Fatale = "La destinazione " + m.unita + " " + cosa + "."
	}
	m.mu.Unlock()
	m.fermo.Store(true)
}

// viva dice se la cartella della copia c'è ancora (destAlive, job.go:450 del vecchio Vega).
func (m *motore) viva() bool {
	fi, err := os.Stat(sistema.PercorsoLungo(m.p.Cartella))
	return err == nil && fi.IsDir()
}

// creaCartelle crea le cartelle della copia, dalle più alte (§9.4 di motore.md). Una cartella che non si crea va
// fra i problemi e i suoi file non si tentano.
func (m *motore) creaCartelle() {
	for _, v := range m.p.Cartelle {
		d := sistema.PercorsoLungo(m.dest(v.Rel))
		err := os.Mkdir(d, 0o777)
		if errors.Is(err, fs.ErrNotExist) { // la cartella scelta: mancano quelle sopra
			err = os.MkdirAll(d, 0o777)
		}
		if err == nil {
			m.res.CartelleCreate++
			continue
		}
		if fi, e := os.Stat(d); e == nil && fi.IsDir() {
			continue // c'era già
		}
		if !m.viva() {
			m.fatale("si è scollegata mentre creavo le cartelle")
			return
		}
		pr := Problema{Causa: Classifica(err, LatoDestinazione, 0, m.fat), Percorso: v.Sorgente, Cartella: true,
			Quando: "copia", Codice: CodiceWindows(err), Messaggio: messaggio(err)}
		m.pieno = m.pieno || pr.Causa == "spazio"
		m.rotte[v.Rel] = pr
		m.res.Problemi = append(m.res.Problemi, pr)
	}
}

// fase comincia una fase dell'avanzamento con i file di elenco.
func (m *motore) fase(nome string, elenco []int, inizio time.Time) {
	m.av = Avanzamento{Fase: nome, FileTotali: int64(len(elenco))}
	for _, i := range elenco {
		m.av.ByteTotali += m.p.File[i].Byte
	}
	m.inizio, m.letti = inizio, 0
	m.avanza(m.av) // la pagina vede subito la fase nuova
}

// segnala passa l'avanzamento alla pagina; si chiama con m.mu.
func (m *motore) segnala(corrente string) {
	m.av.Corrente = corrente
	if d := m.amb.Ora().Sub(m.inizio); d > 0 {
		m.av.Velocita = int64(float64(m.letti) / d.Seconds())
	}
	m.avanza(m.av)
}

// corsie fa fai sui file di elenco: fino a p.Parallelo lavoratori per i file sotto i 32 MiB e, insieme, uno solo
// per quelli più grandi, con tre buffer per leggere in anticipo (§8.1 di motore.md).
func (m *motore) corsie(elenco []int, fai func(*lavoratore, int)) {
	var piccoli, grandi []int
	for _, i := range elenco {
		if m.p.File[i].Byte >= soglia {
			grandi = append(grandi, i)
		} else {
			piccoli = append(piccoli, i)
		}
	}
	var wg sync.WaitGroup
	lavora := func(coda []int, prossimo *atomic.Int64, buffer int) {
		defer wg.Done()
		w := &lavoratore{buf: make([][]byte, buffer), h: sha256.New()}
		for k := range w.buf {
			w.buf[k] = make([]byte, blocco)
		}
		for k := int(prossimo.Add(1) - 1); k < len(coda) && !m.fermata(); k = int(prossimo.Add(1) - 1) {
			fai(w, coda[k])
		}
	}
	var p, g atomic.Int64
	for range min(max(m.p.Parallelo, 1), len(piccoli)) {
		wg.Add(1)
		go lavora(piccoli, &p, 1)
	}
	if len(grandi) > 0 {
		wg.Add(1)
		go lavora(grandi, &g, 3)
	}
	wg.Wait()
}

// uno copia il file i (§9.1 di motore.md): prima i casi che non si tentano; poi fino a tre tentativi se è in uso e
// uno in più dopo 400 ms se cambia mentre si legge. Se la copia viene interrotta il file resta da copiare.
func (m *motore) uno(w *lavoratore, i int) {
	v := m.p.File[i]
	if c, ok := m.rotte[path.Dir(v.Rel)]; ok {
		m.fine(i, false, &Problema{Causa: c.Causa, Codice: c.Codice,
			Messaggio: "la cartella non è stata creata sulla destinazione: " + c.Messaggio})
		return
	}
	if m.fat && v.Byte > limiteFAT {
		m.fine(i, false, &Problema{Causa: "fat32"})
		return
	}
	if m.senzaSpazio(v.Byte) {
		m.fine(i, false, &Problema{Causa: "spazio"})
		return
	}
	cambiato, riuscito, inUso := false, false, 0
	for {
		c, lato, err := m.tentativo(w, v, &m.stato[i])
		if err == nil {
			riuscito = true
			if c && !cambiato && m.ctx.Err() == nil {
				cambiato = true
				m.amb.Attesa(400 * time.Millisecond)
				continue
			}
			cambiato = c
			break
		}
		if riuscito || m.ctx.Err() != nil {
			break // resta la copia di prima, fatta mentre il file cambiava; o la copia è stata interrotta
		}
		if Transitorio(err) && inUso < 2 {
			inUso++
			m.amb.Attesa(time.Duration(inUso) * 300 * time.Millisecond)
			continue
		}
		m.fine(i, false, m.errore(err, lato, v))
		return
	}
	switch {
	case !riuscito:
		return
	case cambiato:
		m.fine(i, true, &Problema{Causa: "modificato"})
	default:
		m.fine(i, true, nil)
	}
}

// fine chiude il file i nell'avanzamento: copiato (ok) o no, con il suo problema se c'è.
func (m *motore) fine(i int, ok bool, pr *Problema) {
	v, s := m.p.File[i], &m.stato[i]
	m.mu.Lock()
	defer m.mu.Unlock()
	s.fatto, s.ok = true, ok
	if ok {
		m.difila = 0
		m.res.Copiati++
		m.res.ByteCopiati += s.byte
	}
	if pr != nil {
		pr.Percorso, pr.Byte, pr.Quando = v.Sorgente, v.Byte, "copia"
		m.res.Problemi = append(m.res.Problemi, *pr)
	}
	m.av.File++
	m.av.Byte += v.Byte
	m.segnala(v.Sorgente)
}

// nonTentati segna «non-tentato» i file che la copia, fermata, non ha raggiunto, e dice quanti sono.
func (m *motore) nonTentati() int {
	n := 0
	for i, v := range m.p.File {
		if !m.stato[i].fatto {
			m.res.Problemi = append(m.res.Problemi, Problema{Causa: "non-tentato", Percorso: v.Sorgente, Byte: v.Byte,
				Quando: "copia"})
			n++
		}
	}
	return n
}

// senzaSpazio dice, dopo uno «spazio esaurito», se il file non entra nello spazio rimasto (§9.1 di motore.md).
func (m *motore) senzaSpazio(n int64) bool {
	m.mu.Lock()
	pieno := m.pieno
	m.mu.Unlock()
	if !pieno {
		return false
	}
	u, err := m.amb.InfoUnita(m.p.Cartella)
	return err == nil && u.Libero < n+1<<20
}

// errore dà il problema di un file non copiato (§10.3 di motore.md). Sulla destinazione controlla che la copia ci
// sia ancora e conta le scritture rifiutate di fila.
func (m *motore) errore(err error, lato Lato, v Voce) *Problema {
	pr := &Problema{Causa: Classifica(err, lato, v.Attributi, m.fat), Codice: CodiceWindows(err), Messaggio: messaggio(err)}
	if lato != LatoDestinazione {
		return pr
	}
	if !m.viva() {
		pr.Causa = "dispositivo"
		m.fatale("si è scollegata durante la copia")
	}
	m.mu.Lock()
	switch pr.Causa {
	case "spazio":
		m.pieno = true
	case "scrittura", "dispositivo", "protetta":
		m.difila++
	}
	troppi := m.difila >= rifiutiDiFila
	m.mu.Unlock()
	if troppi {
		m.fatale(fmt.Sprintf("non accetta più scritture: %d errori di fila", rifiutiDiFila))
	}
	return pr
}

// tentativo copia v una volta (§9.2 di motore.md): sorgente, file parziale, dati con lo SHA-256, date sullo stesso
// handle, nome finale, attributi. lato dice da che parte è l'errore; cambiato che il file del PC è cambiato mentre
// si leggeva. Se non riesce il file parziale non resta; se riesce, s ha impronta, byte e date.
func (m *motore) tentativo(w *lavoratore, v Voce, s *copiato) (cambiato bool, lato Lato, err error) {
	src, err := m.amb.Apri(v.Sorgente, sistema.Modo{Backup: m.amb.Backup})
	if err != nil {
		return false, LatoPC, err
	}
	defer src.Close()
	prima, err := src.Stat()
	if err != nil {
		return false, LatoPC, err
	}
	if prima.IsDir() {
		return false, LatoPC, errors.New("al posto del file ora c'è una cartella")
	}
	// Sempre \\?\: senza, Windows toglie punti e spazi in fondo ai nomi e «a.» finirebbe sopra «a».
	dest := sistema.PercorsoLungo(m.dest(v.Rel))
	parziale := dest + formato.SuffissoParziale
	dst, err := m.amb.Crea(parziale)
	if err != nil {
		return false, LatoDestinazione, err
	}
	finito := false
	defer func() {
		if !finito {
			dst.Close()
			os.Remove(parziale)
		}
	}()
	n, lato, err := m.dati(w, src, dst, prima.Size(), v.Sorgente)
	if err != nil {
		return false, lato, err
	}
	dopo, err := src.Stat()
	if err != nil {
		return false, LatoPC, err
	}
	creazione, modifica := sistema.Creazione(prima), prima.ModTime()
	sistema.ImpostaDate(dst, creazione, modifica) // se non resta, lo vede il controllo finale
	if n >= soglia {
		if err := dst.Sync(); err != nil {
			return false, LatoDestinazione, err
		}
	}
	if err := dst.Close(); err != nil {
		return false, LatoDestinazione, err
	}
	if err := rinomina(parziale, dest); err != nil {
		return false, LatoDestinazione, err
	}
	finito = true
	if a := v.Attributi & 7; a != 0 { // sola lettura, nascosto, sistema
		sistema.ImpostaAttributi(dest, a)
	}
	s.impronta, s.byte, s.creazione, s.modifica = w.h.Sum(nil), n, creazione, modifica
	return dopo.Size() != prima.Size() || !dopo.ModTime().Equal(prima.ModTime()), 0, nil
}

// dati copia il contenuto e ne fa lo SHA-256 (§9.2 di motore.md). Dagli 8 MiB la dimensione si fissa prima di
// scrivere e si corregge se il file è cambiato. Una copia interrotta si ferma al blocco dopo.
func (m *motore) dati(w *lavoratore, src io.Reader, dst *os.File, size int64, corrente string) (n int64, lato Lato, err error) {
	if size >= prealloca {
		if err := dst.Truncate(size); err != nil {
			return 0, LatoDestinazione, err
		}
	}
	w.h.Reset()
	errL, errS := anticipa(src, w.buf, func(b []byte) error {
		if err := m.ctx.Err(); err != nil {
			return err
		}
		w.h.Write(b)
		if _, err := dst.Write(b); err != nil {
			return err
		}
		n += int64(len(b))
		m.mu.Lock()
		m.av.Byte += int64(len(b))
		m.letti += int64(len(b))
		m.segnala(corrente)
		m.mu.Unlock()
		return nil
	})
	m.mu.Lock()
	m.av.Byte -= n // fine conta il file intero
	m.mu.Unlock()
	switch {
	case errL != nil:
		return n, LatoPC, errL
	case errS != nil:
		return n, LatoDestinazione, errS
	case n != size && size >= prealloca:
		return n, LatoDestinazione, dst.Truncate(n)
	}
	return n, 0, nil
}

// anticipa legge src a blocchi nei buffer liberi mentre scrivi usa quelli già letti, in ordine (§8.4 di
// motore.md); con un buffer solo legge e scrive a turno. Dopo un errore di scrittura la lettura si ferma.
func anticipa(src io.Reader, bufs [][]byte, scrivi func([]byte) error) (errL, errS error) {
	pieni, liberi := make(chan []byte, len(bufs)), make(chan []byte, len(bufs))
	for _, b := range bufs {
		liberi <- b
	}
	basta := make(chan struct{})
	go func() {
		defer close(pieni)
		for {
			var b []byte
			select {
			case b = <-liberi:
			case <-basta:
				return
			}
			n, err := io.ReadFull(src, b)
			if n > 0 {
				pieni <- b[:n] // c'è sempre posto: i buffer sono tanti quanti i posti
			}
			if err != nil {
				if err != io.EOF && err != io.ErrUnexpectedEOF {
					errL = err
				}
				return
			}
		}
	}()
	for b := range pieni {
		if errS == nil {
			if errS = scrivi(b); errS != nil {
				close(basta)
			}
		}
		liberi <- b[:cap(b)]
	}
	return errL, errS
}

// rinomina mette il file parziale al posto di quello finale. Se c'è già un file (aggiornamento, nuovo tentativo) che
// Windows non sostituisce perché è di sola lettura, gli toglie gli attributi e riprova.
func rinomina(da, a string) error {
	if os.Rename(da, a) == nil {
		return nil
	}
	sistema.ImpostaAttributi(a, 0)
	return os.Rename(da, a)
}

// controllo è il controllo finale, sempre fatto (§11.1 di motore.md): ogni file copiato adesso o già presente deve
// esserci con la sua dimensione; a quelli copiati adesso si rimette la data, se non è rimasta.
func (m *motore) controllo() {
	elenchi := map[string]map[string]fs.FileInfo{}
	guarda := func(v Voce) (fs.FileInfo, bool) {
		dir := filepath.Dir(m.dest(v.Rel))
		e, ok := elenchi[dir]
		if !ok {
			e = nellaCopia(sistema.PercorsoLungo(dir))
			if len(e) == 0 && !m.viva() {
				m.fatale("si è scollegata durante il controllo finale")
			}
			elenchi[dir] = e
		}
		fi, ok := e[strings.ToLower(path.Base(v.Rel))]
		return fi, ok
	}
	for i, v := range m.p.File {
		s := &m.stato[i]
		if !s.ok {
			continue
		}
		fi, c := guarda(v)
		if m.fermo.Load() {
			return
		}
		if pr := m.assente(v, fi, c, s.byte); pr != nil {
			m.togli(i, *pr)
			continue
		}
		if fuoriData(fi, s.modifica) { // ImpostaDateCartella vale anche per i file: le date per percorso
			d := m.dest(v.Rel)
			sistema.ImpostaDateCartella(d, s.creazione, s.modifica)
			if fi, err := os.Lstat(sistema.PercorsoLungo(d)); err != nil || fuoriData(fi, s.modifica) {
				m.res.DateNonConservate++
			}
		}
	}
	for _, v := range m.p.Presenti {
		fi, c := guarda(v)
		if m.fermo.Load() {
			return
		}
		if pr := m.assente(v, fi, c, v.Byte); pr != nil {
			m.res.Problemi = append(m.res.Problemi, *pr)
		}
	}
}

// assente dà il problema di un file che nella copia manca o non ha la dimensione attesa; quello sbagliato si toglie.
func (m *motore) assente(v Voce, fi fs.FileInfo, c bool, attesa int64) *Problema {
	pr := &Problema{Causa: "verifica", Percorso: v.Sorgente, Byte: v.Byte, Quando: "verifica"}
	switch {
	case !c:
		pr.Messaggio = "il file non risulta sulla destinazione"
	case fi.Size() != attesa:
		os.Remove(sistema.PercorsoLungo(m.dest(v.Rel)))
		pr.Messaggio = fmt.Sprintf("sulla destinazione è di %s invece di %s", formato.Dimensione(fi.Size()),
			formato.Dimensione(attesa))
	default:
		return nil
	}
	return pr
}

func fuoriData(fi fs.FileInfo, t time.Time) bool { return fi.ModTime().Sub(t).Abs() > stessaOra }

// togli segna che il file i non è più nella copia, con il suo problema.
func (m *motore) togli(i int, pr Problema) {
	v, s := m.p.File[i], &m.stato[i]
	m.mu.Lock()
	defer m.mu.Unlock()
	s.ok = false
	m.res.Copiati--
	m.res.ByteCopiati -= s.byte
	pr.Percorso, pr.Byte = v.Sorgente, v.Byte
	m.res.Problemi = append(m.res.Problemi, pr)
}

// verifica rilegge senza cache i file copiati adesso, con le corsie della copia, e li confronta con l'impronta
// fatta leggendo dal PC (§11.2 di motore.md).
func (m *motore) verifica() {
	var elenco []int
	for i := range m.p.File {
		if m.stato[i].ok {
			elenco = append(elenco, i)
		}
	}
	m.fase("verifica", elenco, m.amb.Ora())
	m.corsie(elenco, m.rilettura)
	if m.av.File < m.av.FileTotali && m.ctx.Err() != nil {
		m.res.Interrotta, m.res.DuranteVerifica = true, true
	}
}

// rilettura verifica il file i: se la copia è diversa la rifà una volta; se è ancora diversa, o non si rilegge, la
// toglie dalla copia.
func (m *motore) rilettura(w *lavoratore, i int) {
	v, s := m.p.File[i], &m.stato[i]
	d := sistema.PercorsoLungo(m.dest(v.Rel))
	for prova := 0; ; prova++ {
		w.h.Reset()
		diretta, err := m.amb.Rileggi(d, w.h)
		if err == nil && bytes.Equal(w.h.Sum(nil), s.impronta) {
			m.riletta(i, diretta, nil)
			return
		}
		pr := &Problema{Causa: "verifica", Quando: "verifica",
			Messaggio: "riletto dalla destinazione, il contenuto è diverso dall'originale"}
		if err != nil {
			pr.Codice, pr.Messaggio = CodiceWindows(err), "la destinazione non lascia rileggere il file: "+messaggio(err)
			if c := Classifica(err, LatoDestinazione, 0, m.fat); c == "scrittura" || c == "dispositivo" {
				pr.Causa = c
			}
		}
		if prova == 0 {
			_, _, err = m.tentativo(w, v, s)
			if err == nil {
				continue
			}
			if m.ctx.Err() == nil {
				pr.Codice = CodiceWindows(err)
				pr.Messaggio = "alla verifica la copia non coincideva e il nuovo tentativo è fallito: " + messaggio(err)
			}
		}
		if !m.viva() {
			m.fatale("si è scollegata durante la verifica")
			return
		}
		os.Remove(d)
		m.riletta(i, false, pr)
		return
	}
}

// riletta chiude la verifica del file i: identico, oppure tolto dalla copia con il suo problema.
func (m *motore) riletta(i int, diretta bool, pr *Problema) {
	if pr != nil {
		m.togli(i, *pr)
	}
	v := m.p.File[i]
	m.mu.Lock()
	defer m.mu.Unlock()
	if pr == nil {
		m.res.Riletti++
		m.res.ByteRiletti += m.stato[i].byte
		m.indiretta = m.indiretta || !diretta
	}
	m.av.File++
	m.av.Byte += v.Byte
	m.letti += m.stato[i].byte
	m.segnala(v.Sorgente)
}

// dateCartelle rimette date e attributi delle cartelle, dalla più profonda: scrivere un file in una cartella ne
// cambia la data (§9.4-§9.5 di motore.md). Alla radice di un'unità gli attributi non si mettono.
func (m *motore) dateCartelle() {
	for _, v := range slices.Backward(m.p.Cartelle) {
		if _, rotta := m.rotte[v.Rel]; rotta {
			continue
		}
		d := m.dest(v.Rel)
		sistema.ImpostaDateCartella(d, v.Creazione, v.Modifica)
		if a := v.Attributi & 7; a != 0 && !radiceDiUnita(v.Sorgente) {
			sistema.ImpostaAttributi(d, a)
		}
	}
}
