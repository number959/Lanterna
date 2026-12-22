package copia

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"hash"
	"io"
	"io/fs"
	"maps"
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

// Risultato è quello che la copia ha fatto. Ogni file da copiare è copiato oppure ha un problema; i file «modificato»
// sono copiati e hanno anche il problema, che è un avviso.
type Risultato struct {
	Copiati, ByteCopiati       int64
	Velocita                   int64 // byte al secondo della copia, media
	Riletti                    int64 // adesso, identici all'originale
	Verificati, ByteVerificati int64 // riletti adesso o, i già presenti, da una copia di prima
	Diretta                    bool  // rilettura senza cache riuscita su tutti i file
	CartelleCreate             int64
	DateNonConservate          int64
	Problemi                   []Problema
	Manifesto                  map[string]formato.Riga // di tutta la copia, per ChiaveRel
	Fatale                     string                  // interruzione per la destinazione; "" altrimenti
	Interrotta                 bool                    // dall'utente
	DuranteVerifica            bool                    // con tutti i file già nella copia
	Inizio, Fine               time.Time
}

const (
	blocco        = 4 << 20  // buffer di lettura e scrittura (§8.1 di motore.md)
	soglia        = 32 << 20 // da qui in su un file va nella corsia dei grandi e si chiude con Sync
	prealloca     = 8 << 20  // da qui in su la dimensione si fissa prima di scrivere (§9.2)
	rifiutiDiFila = 40       // scritture rifiutate di fila che fermano la copia (§10.3)
)

// lavoratore copia un file per volta con i suoi buffer (tre per leggere in anticipo i file grandi) e lo SHA-256.
type lavoratore struct {
	buf       [][]byte
	h         hash.Hash
	prenotati int64 // spazio tenuto da parte per il suo file (entra)
}

// copiato è quello che si sa di un file del piano.
type copiato struct {
	fatto               bool // copiato o con il suo problema
	ok                  bool // è nella copia
	riletto             bool // dalla destinazione, identico
	sostituito          bool // nella copia non c'è più la versione di prima
	modificato          bool // può essere a metà di una modifica: è cambiato mentre si leggeva, o è aperto
	aperto              bool // un programma lo tiene aperto per scriverci
	impronta            string
	byte                int64
	creazione, modifica time.Time // date messe sulla copia
}

type motore struct {
	ctx       context.Context
	p         *Piano
	amb       Ambiente
	avanza    func(Avanzamento)
	fat       bool
	unita     string              // la destinazione nei messaggi
	rotte     map[string]Problema // cartelle non create, per Rel
	voci      []Voce              // i file da copiare e poi quelli già presenti
	stato     []copiato           // di ogni voce
	manifesto *os.File            // aperto per aggiungere righe; nil se non si può scrivere
	fermo     atomic.Bool         // errore fatale

	mu        sync.Mutex // per quello che segue e per res
	res       *Risultato
	difila    int
	pieno     bool  // lo spazio non basta per tutto: si guarda prima di ogni file
	prenotati int64 // spazio dei file in corso
	indiretta bool  // una rilettura è passata dalla cache
	av        Avanzamento
	inizio    time.Time // della fase
	letti     int64     // byte letti nella fase, per la velocità
}

// Copia copia i file del piano (§8-§11 di motore.md): prima le cartelle, poi i file in parallelo, poi il controllo
// finale e, con la verifica completa, la rilettura dei file copiati adesso e di quelli già presenti che nessuno ha ancora
// riletto; alla fine le date delle cartelle. Si ferma subito se ctx è annullato o se la destinazione si stacca o rifiuta 40
// scritture di fila.
func Copia(ctx context.Context, p *Piano, r Richiesta, amb Ambiente, avanza func(Avanzamento)) *Risultato {
	if avanza == nil {
		avanza = func(Avanzamento) {}
	}
	m := &motore{ctx: ctx, p: p, amb: amb, avanza: avanza, fat: SuFAT(p.Unita.FS),
		unita: nomeUnita(filepath.Dir(p.Cartella)), rotte: map[string]Problema{}, voci: slices.Concat(p.File, p.Presenti),
		res:   &Risultato{Inizio: amb.Ora()},
		pieno: slices.ContainsFunc(p.Avvisi, func(a Avviso) bool { return a.ID == "spazio" })}
	m.stato = make([]copiato, len(m.voci))
	nuovi := make([]int, len(p.File))
	for i := range nuovi {
		nuovi[i] = i
	}
	for i := len(p.File); i < len(m.voci); i++ {
		r := p.Manifesto[formato.ChiaveRel(m.voci[i].Rel)]
		m.stato[i] = copiato{fatto: true, ok: true, riletto: r.Riletto, impronta: r.Impronta, byte: m.voci[i].Byte}
	}
	m.manifesto = apriManifesto(p)
	defer m.manifesto.Close()

	m.creaCartelle()
	m.fase("copia", nuovi, m.res.Inizio)
	m.corsie(nuovi, m.uno)
	m.res.Velocita = m.av.Velocita
	if m.nonTentati() > 0 {
		m.res.Interrotta = ctx.Err() != nil
	} else if finita := m.controllo() && (r.Verifica != "completa" || m.verifica()) && m.dateCartelle(); !finita && ctx.Err() != nil {
		m.res.Interrotta, m.res.DuranteVerifica = true, true
	}
	m.chiudi()
	return m.res
}

// chiudi mette nel risultato quello che si sa dei file: gli avvisi, quanti sono verificati e il manifesto della copia, dove
// restano le righe dei file che questa volta non c'entrano o che non si sono potuti aggiornare.
func (m *motore) chiudi() {
	res := m.res
	res.Manifesto = map[string]formato.Riga{}
	maps.Copy(res.Manifesto, m.p.Manifesto)
	for i, v := range m.voci {
		s, k := m.stato[i], formato.ChiaveRel(v.Rel)
		if r, ok := m.riga(i); ok {
			res.Manifesto[k] = r
		} else if s.sostituito {
			delete(res.Manifesto, k)
		}
		if s.ok && s.riletto {
			res.Verificati++
			res.ByteVerificati += s.byte
		}
		if s.ok && s.modificato {
			pr := Problema{Causa: "modificato", Percorso: v.Sorgente, Byte: v.Byte, Quando: "copia"}
			if s.aperto {
				pr.Messaggio = "un programma lo tiene aperto per scriverci"
			}
			res.Problemi = append(res.Problemi, pr)
		}
	}
	res.Diretta = res.Riletti > 0 && !m.indiretta
	res.Fine = m.amb.Ora()
}

// apriManifesto riscrive il manifesto senza i file che stanno per cambiare e lo lascia aperto, per aggiungere una riga alla
// volta: se la penna si stacca o Polaris si chiude di colpo, quello che c'è scritto resta vero. Se non si può riscrivere si
// toglie: con le impronte vecchie il ritorno direbbe rovinati i file nuovi.
func apriManifesto(p *Piano) *os.File {
	righe := maps.Clone(p.Manifesto)
	for _, v := range p.File {
		delete(righe, formato.ChiaveRel(v.Rel))
	}
	nome := filepath.Join(p.Cartella, formato.NomeManifesto)
	if formato.ScriviAtomico(nome, testoManifesto(righe)) != nil {
		os.Remove(nome)
		return nil
	}
	f, _ := os.OpenFile(nome, os.O_WRONLY|os.O_APPEND, 0)
	return f
}

// riga è la riga del manifesto del file i. Non ce l'ha chi non è nella copia o può essere a metà di una modifica: così la
// prossima volta si ricopia.
func (m *motore) riga(i int) (formato.Riga, bool) {
	s := m.stato[i]
	return formato.Riga{Rel: m.voci[i].Rel, Impronta: s.impronta, Riletto: s.riletto}, s.ok && !s.modificato
}

// annota aggiunge al manifesto la riga del file i; si chiama con m.mu. Se non si scrive, la prossima volta il file si
// ricopia.
func (m *motore) annota(i int) {
	if r, ok := m.riga(i); ok {
		m.manifesto.WriteString(r.String())
	}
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
		if m.fermata() {
			return
		}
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
			Quando: "copia", Codice: CodiceWindows(err), Messaggio: Messaggio(err), lato: LatoDestinazione}
		m.pieno = m.pieno || pr.Causa == "spazio"
		m.rotte[v.Rel] = pr
		m.res.Problemi = append(m.res.Problemi, pr)
	}
}

// fase comincia una fase dell'avanzamento con i file di elenco.
func (m *motore) fase(nome string, elenco []int, inizio time.Time) {
	m.av = Avanzamento{Fase: nome, FileTotali: int64(len(elenco))}
	for _, i := range elenco {
		m.av.ByteTotali += m.voci[i].Byte
	}
	m.inizio, m.letti = inizio, 0
	m.avanza(m.av) // la pagina vede subito la fase nuova
}

// avanti conta i byte appena letti di un file.
func (m *motore) avanti(n int, corrente string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.av.Byte += int64(n)
	m.letti += int64(n)
	m.segnala(corrente)
}

// indietro toglie dalla barra i byte di un file contati con avanti: alla fine il file si conta intero.
func (m *motore) indietro(n int64) {
	m.mu.Lock()
	m.av.Byte -= n
	m.mu.Unlock()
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
		if m.voci[i].Byte >= soglia {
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
	v, s := m.voci[i], &m.stato[i]
	if c, ok := m.rotte[path.Dir(v.Rel)]; ok {
		m.fine(i, false, &Problema{Causa: c.Causa, Codice: c.Codice, lato: LatoDestinazione,
			Messaggio: "la cartella non è stata creata sulla destinazione: " + c.Messaggio})
		return
	}
	if m.fat && v.Byte > limiteFAT {
		m.fine(i, false, &Problema{Causa: "fat32"})
		return
	}
	if !m.entra(w, v.Byte) {
		m.fine(i, false, &Problema{Causa: "spazio"})
		return
	}
	defer m.preso(w)
	ripreso, inUso := false, 0
	for {
		lato, err := m.tentativo(w, v, s)
		switch {
		case err == nil && s.modificato && !s.aperto && !ripreso && m.ctx.Err() == nil:
			ripreso = true
			m.amb.Attesa(400 * time.Millisecond)
		case err == nil, s.sostituito: // se non si riesce a riprenderlo resta la copia fatta mentre cambiava
			m.fine(i, true, nil)
			return
		case m.ctx.Err() != nil:
			return
		case Transitorio(err) && inUso < 2:
			inUso++
			m.amb.Attesa(time.Duration(inUso) * 300 * time.Millisecond)
		default:
			m.fine(i, false, m.errore(err, lato, v))
			return
		}
	}
}

// fine chiude il file i nell'avanzamento: copiato (ok) o no, con il suo problema se c'è.
func (m *motore) fine(i int, ok bool, pr *Problema) {
	v, s := m.voci[i], &m.stato[i]
	m.mu.Lock()
	defer m.mu.Unlock()
	s.fatto, s.ok = true, ok
	if ok {
		m.difila = 0
		m.res.Copiati++
		m.res.ByteCopiati += s.byte
		m.annota(i)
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

// entra dice se un file di n byte ci sta e gli tiene da parte lo spazio, contando i file in corso che non lo hanno ancora
// preso. Resta libero il posto dei rapporti, che devono dire che cosa è rimasto fuori. Si guarda solo se lo spazio non
// basta per tutto (§9.1 di motore.md).
func (m *motore) entra(w *lavoratore, n int64) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	if !m.pieno {
		return true
	}
	n = m.p.ingombro(n)
	if u, err := m.amb.InfoUnita(m.p.Cartella); err == nil && u.Libero < m.prenotati+n+m.p.riserva() {
		return false
	}
	w.prenotati = n
	m.prenotati += n
	return true
}

// preso dice che il file di w ha già il suo spazio, o non gli serve più.
func (m *motore) preso(w *lavoratore) {
	m.mu.Lock()
	m.prenotati -= w.prenotati
	w.prenotati = 0
	m.mu.Unlock()
}

// errore dà il problema di un file non copiato (§10.3 di motore.md). Sulla destinazione controlla che la copia ci
// sia ancora e conta le scritture rifiutate di fila.
func (m *motore) errore(err error, lato Lato, v Voce) *Problema {
	pr := &Problema{Causa: Classifica(err, lato, v.Attributi, m.fat), Codice: CodiceWindows(err), Messaggio: Messaggio(err), lato: lato}
	if lato != LatoDestinazione {
		if pr.Causa == "speciale" && v.Byte > 0 { // i file speciali sono vuoti: qui dei dati restano fuori
			pr.Causa = "altro"
		}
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
// handle, nome finale, attributi. lato dice da che parte è l'errore. Se non riesce il file parziale non resta e s non
// cambia; se riesce, s ha impronta, byte, date e se la copia può essere a metà di una modifica.
func (m *motore) tentativo(w *lavoratore, v Voce, s *copiato) (lato Lato, err error) {
	src, err := m.amb.Apri(v.Sorgente, sistema.Modo{Backup: m.amb.Backup})
	if err != nil {
		return LatoPC, err
	}
	defer src.Close()
	prima, err := src.Stat()
	if err != nil {
		return LatoPC, err
	}
	if prima.IsDir() {
		return LatoPC, errors.New("al posto del file ora c'è una cartella")
	}
	// Sempre \\?\: senza, Windows toglie punti e spazi in fondo ai nomi e «a.» finirebbe sopra «a».
	dest := sistema.PercorsoLungo(m.dest(v.Rel))
	parziale := sistema.PercorsoLungo(m.dest(path.Join(path.Dir(v.Rel), formato.NomeParziale(path.Base(v.Rel)))))
	dst, err := m.amb.Crea(parziale)
	if err != nil {
		return LatoDestinazione, err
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
		return lato, err
	}
	aperto := m.amb.InScrittura(v.Sorgente) // finché è aperto, Windows può non dire che è cambiato
	dopo, err := src.Stat()
	if err != nil {
		return LatoPC, err
	}
	creazione, modifica := sistema.Creazione(prima), prima.ModTime()
	sistema.ImpostaDate(dst, creazione, modifica) // se non resta, lo vede il controllo finale
	if n >= soglia && m.ctx.Err() == nil {        // può durare a lungo: chi ha interrotto non lo aspetta
		if err := dst.Sync(); err != nil {
			return LatoDestinazione, err
		}
	}
	if err := dst.Close(); err != nil {
		return LatoDestinazione, err
	}
	if err := rinomina(parziale, dest); err != nil {
		return LatoDestinazione, err
	}
	finito = true
	if a := v.Attributi & 7; a != 0 { // sola lettura, nascosto, sistema
		sistema.ImpostaAttributi(dest, a)
	}
	s.sostituito, s.aperto = true, aperto
	s.modificato = aperto || dopo.Size() != prima.Size() || !dopo.ModTime().Equal(prima.ModTime())
	s.impronta, s.byte, s.creazione, s.modifica = hex.EncodeToString(w.h.Sum(nil)), n, creazione, modifica
	return 0, nil
}

// dati copia il contenuto e ne fa lo SHA-256 (§9.2 di motore.md). Dagli 8 MiB la dimensione si fissa prima di
// scrivere e si corregge se il file è cambiato. Una copia interrotta si ferma al blocco dopo.
func (m *motore) dati(w *lavoratore, src io.Reader, dst *os.File, size int64, corrente string) (n int64, lato Lato, err error) {
	if size >= prealloca {
		if err := dst.Truncate(size); err != nil {
			return 0, LatoDestinazione, err
		}
		m.preso(w) // Windows lo spazio lo ha già dato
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
		m.avanti(len(b), corrente)
		return nil
	})
	m.indietro(n)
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
// esserci con la sua dimensione; a quelli copiati adesso si rimette la data, se non è rimasta. Dà falso se si ferma prima.
func (m *motore) controllo() bool {
	elenchi := map[string]map[string]fs.FileInfo{}
	for i, v := range m.voci {
		if m.fermata() {
			return false
		}
		s := &m.stato[i]
		if !s.ok {
			continue
		}
		dir := filepath.Dir(m.dest(v.Rel))
		e, letta := elenchi[dir]
		if !letta {
			e = nellaCopia(dir)
			if len(e) == 0 && !m.viva() {
				m.fatale("si è scollegata durante il controllo finale")
				return false
			}
			elenchi[dir] = e
		}
		fi, c := e[strings.ToLower(path.Base(v.Rel))]
		if pr := m.assente(v, fi, c, s.byte); pr != nil {
			m.togli(i, *pr)
			continue
		}
		if i < len(m.p.File) && fuoriData(fi, s.modifica) { // ImpostaDateCartella vale anche per i file: le date per percorso
			d := m.dest(v.Rel)
			sistema.ImpostaDateCartella(d, s.creazione, s.modifica)
			if fi, err := os.Lstat(sistema.PercorsoLungo(d)); err != nil || fuoriData(fi, s.modifica) {
				m.res.DateNonConservate++
			}
		}
	}
	return true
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
	v, s := m.voci[i], &m.stato[i]
	m.mu.Lock()
	defer m.mu.Unlock()
	s.ok, s.sostituito = false, true
	if i < len(m.p.File) {
		m.res.Copiati--
		m.res.ByteCopiati -= s.byte
	}
	pr.Percorso, pr.Byte = v.Sorgente, v.Byte
	m.res.Problemi = append(m.res.Problemi, pr)
}

// verifica rilegge senza cache, con le corsie della copia, i file che nessuno ha ancora riletto e li confronta con
// l'impronta fatta leggendo dal PC (§11.2 di motore.md). Dà falso se si ferma prima.
func (m *motore) verifica() bool {
	var elenco []int
	for i, s := range m.stato {
		if s.ok && !s.riletto {
			elenco = append(elenco, i)
		}
	}
	m.fase("verifica", elenco, m.amb.Ora())
	m.corsie(elenco, m.rilettura)
	return m.av.File == m.av.FileTotali
}

// rilettore è lo SHA-256 di una rilettura: porta avanti la barra e si ferma appena la copia si interrompe.
type rilettore struct {
	hash.Hash
	m        *motore
	corrente string
	letti    int64
}

func (r *rilettore) Write(b []byte) (int, error) {
	if err := r.m.ctx.Err(); err != nil {
		return 0, err
	}
	r.letti += int64(len(b))
	r.m.avanti(len(b), r.corrente)
	return r.Hash.Write(b)
}

func (r *rilettore) Reset() {
	r.m.indietro(r.letti)
	r.letti = 0
	r.Hash.Reset()
}

// rilettura verifica il file i: se la copia è diversa la rifà una volta; se è ancora diversa, o non si rilegge, la
// toglie dalla copia. Se la copia viene interrotta il file resta da rileggere.
func (m *motore) rilettura(w *lavoratore, i int) {
	v, s := m.voci[i], &m.stato[i]
	d := sistema.PercorsoLungo(m.dest(v.Rel))
	h := &rilettore{Hash: w.h, m: m, corrente: v.Sorgente}
	for prova := 0; ; prova++ {
		h.Reset()
		diretta, err := m.amb.Rileggi(d, h)
		letta := hex.EncodeToString(h.Sum(nil))
		h.Reset()
		if err == nil && letta == s.impronta {
			m.riletta(i, diretta, nil)
			return
		}
		if m.ctx.Err() != nil {
			return
		}
		pr := &Problema{Causa: "verifica", Quando: "verifica",
			Messaggio: "riletto dalla destinazione, il contenuto è diverso dall'originale"}
		if err != nil {
			pr.Codice, pr.Messaggio = CodiceWindows(err), "la destinazione non lascia rileggere il file: "+Messaggio(err)
			if c := Classifica(err, LatoDestinazione, 0, m.fat); c == "scrittura" || c == "dispositivo" {
				pr.Causa = c
			}
		}
		if prova == 0 {
			_, err = m.tentativo(w, v, s)
			if err == nil {
				continue
			}
			if m.ctx.Err() == nil {
				pr.Codice = CodiceWindows(err)
				pr.Messaggio = "alla verifica la copia non coincideva e il nuovo tentativo è fallito: " + Messaggio(err)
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
	v, s := m.voci[i], &m.stato[i]
	m.mu.Lock()
	defer m.mu.Unlock()
	if pr == nil {
		s.riletto = true
		m.res.Riletti++
		m.indiretta = m.indiretta || !diretta
		m.annota(i)
	}
	m.av.File++
	m.av.Byte += v.Byte
	m.segnala(v.Sorgente)
}

// dateCartelle rimette date e attributi delle cartelle, dalla più profonda: scrivere un file in una cartella ne
// cambia la data (§9.4-§9.5 di motore.md). Alla radice di un'unità gli attributi non si mettono. Dà falso se si ferma
// prima.
func (m *motore) dateCartelle() bool {
	for _, v := range slices.Backward(m.p.Cartelle) {
		if m.fermata() {
			return false
		}
		if _, rotta := m.rotte[v.Rel]; rotta {
			continue
		}
		d := m.dest(v.Rel)
		sistema.ImpostaDateCartella(d, v.Creazione, v.Modifica)
		if a := v.Attributi & 7; a != 0 && !radiceDiUnita(v.Sorgente) {
			sistema.ImpostaAttributi(d, a)
		}
	}
	return true
}
