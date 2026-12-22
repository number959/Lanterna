package ritorno

import (
	"bytes"
	"context"
	"crypto/md5"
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
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// Fatto è quello che il ritorno ha fatto di un file della copia.
type Fatto struct {
	Azione string `json:"azione"` // "creato", "presente", "rinominato", "escluso", "rovinato", "errore"; "" se interrotto
	Rel    string `json:"rel"`
	Dest   string `json:"dest"`
	Byte   int64  `json:"byte"`
	Nota   string `json:"nota"`
	Causa  string `json:"causa"` // di un errore, come in copia.Classifica
	Codice uint32 `json:"codice"`
	// Cartella è vero per i problemi di una cartella: i file hanno ognuno il suo Fatto, le cartelle solo se non vanno.
	Cartella bool  `json:"cartella,omitempty"`
	letti    int64 // byte letti davvero dalla copia
}

const (
	soglia       = 32 << 20 // da qui in su un file si scrive senza cache, e uno alla volta
	prealloca    = 8 << 20  // da qui in su lo spazio si prende prima di scrivere: se non basta, l'errore è subito
	minimo       = 1e9      // byte che restano liberi sul disco: senza spazio Windows non funziona più bene
	notaRovinato = "rovinato sulla penna"
)

var (
	errRovinato = errors.New("l'impronta non è quella della copia")
	errVerifica = errors.New("riletto dal disco, il contenuto è diverso da quello della penna")
	errCartella = errors.New("al posto della cartella c'è un file")
	errSpazio   = errors.New("non ci sta: sul disco resterebbe meno di 1 GB libero")
)

// lettura è un errore dalla parte della copia.
type lettura struct{ error }

func (l lettura) Unwrap() error { return l.error }

// scrittore rimette sul PC nuovo i file della copia, anche più di uno insieme, e non cambia mai un file che c'è già
// (§7.2, punti 6, 7, 10 e 11, del progetto).
type scrittore struct {
	c     *Contenuto
	s     Scelte
	dati  string // Dati dal PC vecchio
	amb   AmbienteR
	g     *Giornale
	letti func(byte int64) // a ogni blocco letto
	fat   bool             // la copia sta su FAT: le date possono avere un'ora di differenza
	pieno atomic.Bool      // lo spazio può non bastare: si guarda prima di ogni file

	mu     sync.Mutex
	create map[string]string // cartella creata adesso → la sua nella copia
}

// tentativi è quanti nomi si provano prima di arrendersi: un disco che dice sempre «esiste già» non ferma il ritorno.
const tentativi = 100

func nuovoScrittore(c *Contenuto, s Scelte, dati string, amb AmbienteR, g *Giornale, letti func(int64)) *scrittore {
	penna, _ := amb.InfoUnita(c.Copia.Percorso)
	return &scrittore{c: c, s: s, dati: dati, amb: amb, g: g, letti: letti, fat: copia.SuFAT(penna.FS), create: map[string]string{}}
}

// uno rimette un file. Un file rovinato sulla penna non va fra quelli dell'utente ma in Rovinati sulla penna.
func (w *scrittore) uno(ctx context.Context, a Azione, buf []byte) Fatto {
	f := Fatto{Rel: a.Elemento.Rel, Byte: a.Elemento.Byte, Nota: a.Nota}
	if a.Escluso != "" {
		f.Azione, f.Nota = "escluso", a.Escluso
		return f
	}
	err := w.scrivi(ctx, &a.Elemento, a.Dest, buf, &f)
	if errors.Is(err, errRovinato) {
		rel, _ := correggi(a.Elemento.Rel)
		e := a.Elemento
		e.Impronta = ""
		if err = w.scrivi(ctx, &e, nelPC(w.dati, "Rovinati sulla penna/"+rel), buf, &f); f.Azione != "presente" {
			f.Azione = "rovinato"
		}
		f.Nota = notaRovinato
	}
	switch {
	case ctx.Err() != nil && err != nil:
		f.Azione = ""
	case err != nil:
		w.sbaglia(&f, err)
	}
	return f
}

// sbaglia scrive in f perché un file o una cartella non è tornato.
func (w *scrittore) sbaglia(f *Fatto, err error) {
	f.Azione, f.Nota, f.Causa, f.Codice = "errore", copia.Messaggio(err), causa(err), copia.CodiceWindows(err)
	if f.Causa == "spazio" {
		w.pieno.Store(true)
	}
	// A un programma che non conosce, «Accesso alle cartelle controllato» risponde «file non trovato» quando crea un file.
	if f.Causa == "sparito" && w.amb.AccessoControllato() {
		f.Causa = "accesso"
	}
}

// causa dà il gruppo di un errore, con i nomi di copia.Cause. Nel ritorno si legge dalla penna e si scrive sul PC.
func causa(err error) string {
	id := copia.Classifica(err, copia.LatoDestinazione, 0, false)
	switch {
	case errors.Is(err, errVerifica):
		return "verifica"
	case errors.Is(err, errSpazio):
		return "spazio"
	case errors.As(err, new(lettura)) && id != "dispositivo" && id != "virus":
		return "lettura" // anche un accesso negato: le cartelle protette del PC non c'entrano
	}
	return id
}

// scrivi mette il file e in dest, o accanto con un altro nome se lì ce n'è uno diverso, e scrive in f com'è andata.
// Passa da un file parziale: le cartelle dell'utente non vedono mai un file a metà.
func (w *scrittore) scrivi(ctx context.Context, e *Elemento, dest string, buf []byte, f *Fatto) (err error) {
	uguale := func(v voce) bool { return v.uguale(e, w.fat) }
	arriva, n, presente, err := nomeLibero(dest, uguale, sulPC)
	if f.Dest = arriva; err != nil {
		return err
	}
	if presente {
		f.Azione = "presente"
		return nil
	}

	if w.pieno.Load() {
		if u, err := w.amb.disco(cartellaDi(dest)); err == nil && u.Libero-e.Byte < minimo {
			return errSpazio
		}
	}
	src, err := sistema.ApriLettura(filepath.Join(w.c.Copia.Percorso, filepath.FromSlash(e.Rel)), sistema.Modo{})
	if err != nil {
		return lettura{err}
	}
	defer src.Close()
	if err := w.cartella(cartellaDi(dest), path.Dir(e.Rel)); err != nil {
		return err
	}
	parziale, dst, err := w.apriParziale(dest, e.Byte >= soglia)
	if err != nil {
		return err
	}
	defer func() {
		dst.Close()
		if (err != nil || presente) && os.Remove(sistema.PercorsoLungo(parziale)) != nil {
			return // resta nel giornale: ci pensa Pulisci
		}
		w.g.Togli(parziale)
	}()

	h := w.impronta()
	if err := w.riversa(ctx, dst, src, h, e.Byte, buf, f); err != nil {
		return err
	}
	if e.Impronta != "" && !strings.EqualFold(hex.EncodeToString(h.Sum(nil)), e.Impronta) {
		return errRovinato
	}
	// Il contrassegno prima delle date, che cambierebbe, e tutto prima del nome vero.
	if w.s.Zona && e.Zona != 0 {
		if u, _ := w.amb.InfoUnita(cartellaDi(dest)); u.FS == "NTFS" && w.amb.SegnaZona(parziale, e.Zona) != nil {
			f.Nota = unisci(f.Nota, "senza il contrassegno di Internet", ", ")
		}
	}
	if w.amb.Date(dst, e.Creazione, e.Modifica) != nil {
		f.Nota = unisci(f.Nota, "senza la data originale", ", ")
	}
	// Prima i dati sul disco e poi il nome: se manca la corrente, un file con il nome, la dimensione e la data giusti ma
	// pieno di zeri passerebbe per buono, anche rifacendo il ritorno.
	if err := w.amb.Sincronizza(dst); err != nil {
		return err
	}
	if err := dst.Close(); err != nil {
		return err
	}
	if w.s.Rileggi {
		riletto := w.impronta()
		if _, err := w.amb.Rileggi(sistema.PercorsoLungo(parziale), riletto); err != nil {
			return err
		}
		if !bytes.Equal(riletto.Sum(nil), h.Sum(nil)) {
			return errVerifica
		}
	}
	for i := 1; ; i++ {
		err := w.rinomina(parziale, arriva)
		if err == nil {
			break
		}
		if !errors.Is(err, fs.ErrExist) || i == tentativi {
			return err
		}
		// Nel frattempo il nome è stato preso, da un altro programma o da un altro file della copia.
		arriva, n, presente, err = nomeLibero(dest, uguale, sulPC)
		if f.Dest = arriva; err != nil {
			return err
		}
		if presente {
			f.Azione = "presente"
			return nil
		}
	}
	if a := e.Attributi & 7; a != 0 { // sola lettura, nascosto, sistema
		sistema.ImpostaAttributi(arriva, a)
	}
	f.Azione, f.Dest = "creato", arriva
	if n > 0 {
		f.Azione, f.Nota = "rinominato", unisci(notaDiverso, f.Nota, ", ")
	}
	return nil
}

// riversa copia il contenuto e ne fa l'impronta. Senza le impronte della copia resta il controllo della dimensione.
func (w *scrittore) riversa(ctx context.Context, dst *os.File, src io.Reader, h hash.Hash, attesi int64, buf []byte, f *Fatto) error {
	if attesi >= prealloca {
		if err := dst.Truncate(attesi); err != nil {
			return err
		}
	}
	var n int64
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		k, err := src.Read(buf)
		n += int64(k)
		if _, err := dst.Write(buf[:k]); err != nil {
			return err
		}
		h.Write(buf[:k])
		f.letti += int64(k)
		w.letti(int64(k))
		if err == io.EOF {
			break
		}
		if err != nil {
			return lettura{err}
		}
	}
	if n != attesi {
		return lettura{fmt.Errorf("sulla penna si leggono %s byte invece di %s", formato.Numero(n), formato.Numero(attesi))}
	}
	return nil
}

func (w *scrittore) impronta() hash.Hash {
	if w.c.Algoritmo == "md5" {
		return md5.New()
	}
	return sha256.New()
}

// apriParziale crea il file parziale di dest e lo annota nel giornale. Un parziale che c'è già non si tocca: è di un
// altro file della copia che va allo stesso posto, o di un ritorno di cui si è perso il giornale.
func (w *scrittore) apriParziale(dest string, grande bool) (string, *os.File, error) {
	dir, nome := cartellaDi(dest), nomeDi(dest)
	for i := 1; ; i++ {
		coda := formato.SuffissoParziale
		if i > 1 {
			coda = "." + strconv.Itoa(i) + coda
		}
		p := nelPC(dir, formato.Accorcia(nome, 255-formato.Lunghezza(coda))+coda)
		f, err := sistema.CreaNuovo(p, grande)
		if errors.Is(err, fs.ErrExist) && i < tentativi {
			continue
		}
		if err == nil {
			if err = w.g.Annota(p); err == nil {
				return p, f, nil
			}
			f.Close()
			os.Remove(sistema.PercorsoLungo(p))
		}
		return "", nil, err
	}
}

// cartella crea una cartella e quelle che le mancano sopra. rel è la sua nella copia: finché i nomi sono gli stessi,
// salendo, ricorda la corrispondenza, e alla fine dateCartelle rimette le date.
func (w *scrittore) cartella(dir, rel string) error {
	fi, err := os.Stat(sistema.PercorsoLungo(dir))
	if err == nil && !fi.IsDir() {
		return errCartella
	}
	if !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	if n, _ := CorreggiNome(path.Base(rel)); n != nomeDi(dir) {
		rel = "" // da qui in su è una cartella del ritorno, non della copia
	}
	if sopra := cartellaDi(dir); sopra != dir {
		if err := w.cartella(sopra, path.Dir(rel)); err != nil {
			return err
		}
	}
	if err := sistema.CreaCartella(dir); err != nil {
		if errors.Is(err, fs.ErrExist) {
			return nil // creata adesso per un altro file
		}
		return err
	}
	if rel != "" {
		w.mu.Lock()
		w.create[dir] = rel
		w.mu.Unlock()
	}
	return nil
}

// dateCartelle rimette date e attributi delle cartelle create: scriverci dentro li ha cambiati. Quelle che c'erano già
// restano come sono.
func (w *scrittore) dateCartelle() {
	for dir, rel := range w.create {
		fi, err := os.Stat(sistema.PercorsoLungo(filepath.Join(w.c.Copia.Percorso, filepath.FromSlash(rel))))
		if err != nil {
			continue
		}
		var creazione time.Time
		if w.c.Copia.Origine != formato.OrigineISO {
			creazione = sistema.Creazione(fi)
		}
		sistema.ImpostaDateCartella(dir, creazione, fi.ModTime())
		if a := sistema.Attributi(fi) & 7; a != 0 {
			sistema.ImpostaAttributi(dir, a)
		}
	}
}

// rinomina dà al parziale il nome vero. Un antivirus può tenere aperto per un momento il file appena scritto.
func (w *scrittore) rinomina(da, a string) error {
	for i := 1; ; i++ {
		err := w.amb.Rinomina(da, a)
		if i == 3 || !copia.Transitorio(err) && copia.CodiceWindows(err) != 5 {
			return err
		}
		w.amb.Attesa(time.Duration(i) * 300 * time.Millisecond)
	}
}

// sulPC guarda che cosa c'è già sul PC nuovo.
func sulPC(p string) (voce, error) {
	fi, err := os.Lstat(sistema.PercorsoLungo(p))
	if err != nil {
		return voce{}, err
	}
	return voce{fi.Size(), fi.ModTime(), fi.IsDir()}, nil
}

// cartellaDi e nomeDi dividono un percorso del PC nuovo; la cartella di «C:\» è ancora «C:\».
func cartellaDi(p string) string {
	i := strings.LastIndexAny(p, `\/`)
	if i == 2 && p[1] == ':' || i == 0 {
		return p[:i+1]
	}
	return p[:max(i, 0)]
}

func nomeDi(p string) string { return p[strings.LastIndexAny(p, `\/`)+1:] }
