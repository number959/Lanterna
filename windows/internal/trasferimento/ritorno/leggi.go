// Package ritorno rimette sul PC nuovo una copia di Polaris, del vecchio Vega o di SalvaDati.iso, senza mai
// sovrascrivere un file che c'è già.
package ritorno

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// Elemento è un file della copia, con quello che si sa di dove stava sul PC vecchio.
type Elemento struct {
	Rel       string // nella copia, con "/"
	Byte      int64
	Modifica  time.Time
	Creazione time.Time // zero se la copia non la conserva
	Attributi uint32
	Origine   string // percorso originale di Windows, "" se non si sa
	Profilo   string // nome del profilo di provenienza, "" se fuori dai profili
	Nota      string // cartella nota: "Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos", "Favorites"
	Gruppo    string // "profilo", "appdata", "onedrive", "pubblica", "fuori", "pst", "browser", "firme", "note", "thunderbird"
	Radice    string // cartella copiata da fuori dei profili (per le assegnazioni), "" altrimenti
	Resto     string // percorso sotto la cartella nota, il profilo, il gruppo o la radice, con "/"
	Zona      int    // contrassegno «scaricato da Internet», 0 se non c'è
	Impronta  string // dal manifesto, "" se manca
	Escluso   string // regola che lo lascia comunque nella copia: è un collegamento o è rimasto a metà
}

// NonLetta è una cartella o un file della copia che Windows non lascia leggere.
type NonLetta struct {
	Rel string
	Err error
}

// Contenuto è quello che c'è in una copia.
type Contenuto struct {
	Copia     formato.Copia
	Profili   []string
	Elementi  []Elemento
	Vuote     []Elemento // cartelle senza niente dentro: contano solo Rel e la provenienza
	Mancanti  []Elemento // file del manifesto che non ci sono più: contano solo Rel e la provenienza
	Algoritmo string     // "sha256", "md5" o "" (senza manifesto)
	Avvisi    []string   // copia interrotta, in corso, con errori o con file persi; indice o impronte che non si leggono
	NonLette  []NonLetta
}

// note sono le cartelle note con il nome che hanno nel profilo; etichette le stesse con il nome che dà loro l'ISO, che
// non copia a parte i Preferiti.
var (
	note      = []string{"Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos", "Favorites"}
	etichette = map[string]string{"desktop": "Desktop", "documenti": "Documents", "download": "Downloads",
		"immagini": "Pictures", "musica": "Music", "video": "Videos"}
)

const (
	locale = " (cartella locale)" // dell'ISO: la cartella del profilo quando quella nota era altrove
)

type lettore struct {
	*Contenuto
	indice   formato.Indice
	radici   []formato.Radice        // dell'indice, la più precisa per prima
	zone     map[string]int          // ChiaveRel → contrassegno
	impronte map[string]formato.Riga // quelle dei file non ancora trovati
	lettere  bool                    // le cartelle in cima di una lettera sono unità (Polaris e Vega) e non utenti (ISO)
}

// Leggi elenca i file della copia e dice di ognuno da dove veniva. Le copie di Polaris hanno l'indice; per quelle del
// vecchio Vega e dell'ISO, e per le parti che l'indice non conosce, lo dicono i nomi delle cartelle (§7 di salvadati.md).
// Non segue i collegamenti.
func Leggi(ctx context.Context, c formato.Copia) (*Contenuto, error) {
	l := &lettore{Contenuto: &Contenuto{Copia: c}, zone: map[string]int{}}
	switch c.Chiave.Stato {
	case formato.StatoInterrotta:
		l.avvisa("La copia è stata interrotta: possono mancare dei file.")
	case formato.StatoIncompleta:
		l.avvisa("La copia non è finita: possono mancare dei file.")
	case formato.StatoAvvisi:
		l.avvisa("La copia è finita con errori: i file che mancano sono nel suo rapporto.")
	case formato.StatoSconosciuto:
		l.avvisa("Il rapporto della copia manca o non dice com'è finita: non si sa se è completa.")
	}

	switch i, err := formato.LeggiIndice(c.Percorso); {
	case err == nil:
		l.indice, l.radici = *i, i.Radici
		slices.SortStableFunc(l.radici, func(a, b formato.Radice) int { return len(b.Rel) - len(a.Rel) })
		for rel, z := range i.Zone {
			l.zone[formato.ChiaveRel(rel)] = z
		}
	case !errors.Is(err, fs.ErrNotExist):
		l.avvisa("%s non si legge: da dove venivano i file si capisce solo dai nomi delle cartelle.", formato.NomeIndice)
	}
	if err := l.leggiImpronte(); err != nil {
		l.avvisa("%s non si legge: dei file si può controllare solo la dimensione.", c.Manifesto)
	}
	l.lettere = c.Origine != formato.OrigineISO || l.esiste(formato.NomeManifesto) || l.esiste("SalvaDati_stato.json")

	if err := l.cartella(ctx, ""); err != nil {
		return nil, err
	}
	if n := len(l.NonLette); n > 0 {
		l.avvisa("%s: quello che c'è dentro non torna.",
			quante(n, "cartella della copia non si legge", "cartelle della copia non si leggono"))
	}
	l.mancano()
	for _, e := range l.Elementi {
		if e.Profilo != "" && e.Escluso == "" && !slices.Contains(l.Profili, e.Profilo) {
			l.Profili = append(l.Profili, e.Profilo)
		}
	}
	slices.SortFunc(l.Profili, func(a, b string) int {
		return strings.Compare(strings.ToLower(a), strings.ToLower(b))
	})
	return l.Contenuto, nil
}

func (l *lettore) avvisa(testo string, valori ...any) {
	l.Avvisi = append(l.Avvisi, fmt.Sprintf(testo, valori...))
}

func (l *lettore) esiste(nome string) bool {
	_, err := os.Stat(l.percorso(nome))
	return err == nil
}

func (l *lettore) percorso(rel string) string {
	return sistema.PercorsoLungo(filepath.Join(l.Copia.Percorso, filepath.FromSlash(rel)))
}

func (l *lettore) leggiImpronte() error {
	if l.Copia.Manifesto == "" {
		return nil
	}
	f, err := os.Open(l.percorso(l.Copia.Manifesto))
	if err != nil {
		return err
	}
	defer f.Close()
	m, err := formato.LeggiManifesto(f)
	if err != nil {
		return err
	}
	l.Algoritmo, l.impronte = m.Algoritmo, m.Righe
	if m.Scartate > 0 {
		l.avvisa("In %s %s: di quei file si può controllare solo la dimensione.", l.Copia.Manifesto,
			quante(m.Scartate, "riga non si legge", "righe non si leggono"))
	}
	return nil
}

// mancano raccoglie i file che la copia ha avuto e non ha più: le righe del manifesto rimaste senza il loro file. Di quello
// che sta in una cartella che non si legge non si sa.
func (l *lettore) mancano() {
	for _, k := range slices.Sorted(maps.Keys(l.impronte)) {
		rel := path.Clean("/" + strings.ReplaceAll(l.impronte[k].Rel, `\`, "/"))[1:]
		if rel == "" || slices.ContainsFunc(l.NonLette, func(n NonLetta) bool { _, ok := sotto(n.Rel, rel); return ok }) {
			continue
		}
		dir, nome := path.Split(rel)
		base, _ := l.posto(strings.TrimSuffix(dir, "/"))
		l.Mancanti = append(l.Mancanti, base.figlio(rel, nome))
	}
	switch n := len(l.Mancanti); n {
	case 0:
	case 1:
		l.avvisa("Nella copia non c'è più un file: %s.", l.Mancanti[0].Rel)
	default:
		l.avvisa("Nella copia non ci sono più %s file (il primo è %s): li elenca il rapporto del ritorno.", formato.Numero(int64(n)),
			l.Mancanti[0].Rel)
	}
}

func quante(n int, una, tante string) string {
	if n == 1 {
		return "1 " + una
	}
	return formato.Numero(int64(n)) + " " + tante
}

func (l *lettore) cartella(ctx context.Context, rel string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	voci, err := os.ReadDir(l.percorso(rel))
	if err != nil {
		if _, sparita := os.ReadDir(l.percorso("")); rel == "" || sparita != nil {
			return err // la copia non si legge più: non è un problema di una cartella sola
		}
		l.NonLette = append(l.NonLette, NonLetta{rel, err})
	}
	base, iso := l.posto(rel)
	vuota := err == nil && rel != ""
	for _, v := range voci {
		nome := v.Name()
		r := unisci(rel, nome, "/")
		k := formato.ChiaveRel(r)
		impronta := l.impronte[k].Impronta
		delete(l.impronte, k)
		if rel == "" && formato.FileDiServizio(nome) {
			continue
		}
		vuota = vuota && formato.Parziale(nome)
		fi, err := v.Info()
		if err != nil {
			l.NonLette = append(l.NonLette, NonLetta{r, err})
			continue
		}
		if fi.IsDir() {
			if err := l.cartella(ctx, r); err != nil {
				return err
			}
			continue
		}
		e := base.figlio(r, nome)
		e.Byte, e.Modifica, e.Attributi, e.Impronta = fi.Size(), fi.ModTime(), sistema.Attributi(fi), impronta
		if !iso {
			e.Creazione = sistema.Creazione(fi)
		}
		if z, ok := l.zone[k]; ok {
			e.Zona = z
		}
		switch {
		case sistema.Collegamento(fi):
			e.Byte, e.Escluso = 0, regolaCollegamento
		case formato.Parziale(nome):
			e.Escluso = regolaParziale
		}
		l.Elementi = append(l.Elementi, e)
	}
	if vuota {
		base.Rel = rel
		l.Vuote = append(l.Vuote, base)
	}
	return nil
}

// figlio è un file della cartella base.
func (base Elemento) figlio(rel, nome string) Elemento {
	e := base
	e.Rel, e.Resto = rel, unisci(base.Resto, nome, "/")
	if base.Origine != "" {
		e.Origine = unisci(base.Origine, nome, separatore(base.Origine))
	}
	if strings.HasSuffix(strings.ToLower(nome), ".pst") {
		e.Gruppo, e.Nota, e.Resto = "pst", "", nome
	}
	return e
}

// posto dice da dove veniva una cartella della copia: i suoi file hanno in comune tutto tranne il nome. iso è vero per
// le cartelle fatte dall'ISO, che non conserva la data di creazione.
func (l *lettore) posto(rel string) (e Elemento, iso bool) {
	parti := strings.Split(rel, "/")
	if l.lettere && (len(parti[0]) == 1 || strings.EqualFold(parti[0], "Rete")) {
		e = daLettera(parti)
	} else {
		e, iso = daEtichette(parti), true
	}
	for _, r := range l.radici {
		if resto, ok := sotto(r.Rel, rel); ok {
			l.daIndice(&e, r, resto)
			return e, iso
		}
	}
	if e.Nota == "Downloads" {
		e.Zona = 3 // Internet: la copia non conserva il contrassegno (D22)
	}
	return e, iso
}

// daIndice corregge quello che dicono i nomi delle cartelle con quello che sa l'indice di Polaris.
func (l *lettore) daIndice(e *Elemento, r formato.Radice, resto string) {
	e.Origine = r.Percorso
	if resto != "" {
		e.Origine = unisci(r.Percorso, strings.ReplaceAll(resto, "/", separatore(r.Percorso)), separatore(r.Percorso))
	}
	// La cartella nota più precisa che contiene questa. Quella di due utenti insieme (per esempio D:\Documenti) non è di
	// nessuno dei due: resta «fuori», così la ritrova chiunque dei due torni.
	var profilo, nota, dove, dentro string
	condivisa := false
	for _, p := range l.indice.Profili {
		for _, n := range note {
			d := p.Note[n]
			giu, ok := sotto(d, e.Origine)
			switch {
			case d == "" || !ok || len(giu) > len(dentro) && dove != "":
			case dove == "" || len(giu) < len(dentro):
				profilo, nota, dove, dentro, condivisa = p.Nome, n, d, giu, false
			case profilo != p.Nome:
				condivisa = true
			}
		}
	}
	switch {
	case condivisa:
		e.Gruppo, e.Profilo, e.Nota, e.Radice, e.Resto = "fuori", "", "", dove, dentro
		return
	case dove != "":
		e.Gruppo, e.Profilo, e.Nota, e.Radice, e.Resto = "profilo", profilo, nota, "", dentro
		return
	}
	for _, p := range l.indice.Profili {
		if giu, ok := sotto(p.Percorso, e.Origine); ok {
			e.nelProfilo(p.Nome, giu)
			return
		}
	}
	if e.Gruppo == "fuori" && strings.Contains(r.Rel, "/") { // un disco intero si divide già nelle sue cartelle
		e.Radice, e.Resto = r.Percorso, resto
	}
}

// daLettera legge la struttura di Polaris e del vecchio Vega: lettera dell'unità, o «Rete», e poi il percorso vero.
func daLettera(parti []string) Elemento {
	unita, n := strings.ToUpper(parti[0])+`:\`, 2 // la radice è la prima cartella del disco…
	if len(parti[0]) > 1 {
		unita, n = `\\`, 3 // …o la condivisione di un server
	}
	n = min(n, len(parti))
	e := Elemento{
		Gruppo:  "fuori",
		Origine: unita + strings.Join(parti[1:], `\`),
		Radice:  unita + strings.Join(parti[1:n], `\`),
		Resto:   strings.Join(parti[n:], "/"),
	}
	if unita != `\\` && len(parti) > 2 && strings.EqualFold(parti[1], "Users") {
		nome, resto := parti[2], strings.Join(parti[3:], "/")
		if strings.EqualFold(nome, "Public") {
			e.Gruppo, e.Radice, e.Resto = "pubblica", "", resto
			return e
		}
		if unita != `C:\` {
			nome += " (" + unita[:2] + ")"
		}
		e.nelProfilo(nome, resto)
	}
	return e
}

// nelProfilo riempie un Elemento che sta nel profilo di un utente, a resto dalla sua cartella.
func (e *Elemento) nelProfilo(profilo, resto string) {
	e.Gruppo, e.Profilo, e.Nota, e.Radice, e.Resto = "profilo", profilo, "", "", resto
	prima, dopo, _ := strings.Cut(resto, "/")
	switch {
	case strings.EqualFold(prima, "AppData"):
		e.Gruppo, e.Resto = "appdata", dopo
	case strings.HasPrefix(strings.ToLower(prima), "onedrive"):
		e.Gruppo = "onedrive"
	}
	for _, n := range note {
		if strings.EqualFold(prima, n) {
			e.Nota, e.Resto = n, dopo
		}
	}
}

// daEtichette legge la struttura dell'ISO (§2.3 di salvadati.md): una cartella per utente con nomi italiani, più
// «Pubblica», «Altre cartelle in C» e «Partizione …». Con più Windows, sopra c'è una cartella per PC.
func daEtichette(parti []string) Elemento {
	pc := ""
	if !dellISO(parti) && len(parti) > 1 && dellISO(parti[1:]) {
		pc, parti = " ("+parti[0]+")", parti[1:]
	}
	e := Elemento{Gruppo: "fuori", Resto: strings.Join(parti, "/")}
	if lettera, ok := discoISO(parti[0]); ok {
		if lettera != "" {
			return daLettera(append([]string{lettera}, parti[1:]...))
		}
		n := min(2, len(parti))
		e.Radice, e.Resto = strings.Join(parti[:n], `\`), strings.Join(parti[n:], "/")
		return e
	}
	if strings.EqualFold(parti[0], "Pubblica") {
		e.Gruppo, e.Resto = "pubblica", strings.Join(parti[1:], "/")
		return e
	}
	if !dellISO(parti) {
		return e // messa a mano nella copia
	}
	utente, cartella, resto := parti[0]+pc, parti[1], strings.Join(parti[2:], "/")
	e.Profilo, e.Resto = utente, resto
	minuscola := strings.ToLower(cartella)
	switch {
	case etichette[strings.TrimSuffix(minuscola, locale)] != "":
		e.Gruppo, e.Nota = "profilo", etichette[strings.TrimSuffix(minuscola, locale)]
	case minuscola == "altre cartelle del profilo":
		e.nelProfilo(utente, resto)
	case minuscola == "preferiti browser":
		e.Gruppo = "browser"
	case minuscola == "note adesive":
		e.Gruppo = "note"
	case minuscola == "posta":
		// Le cartelle sono «Outlook - file PST» (i .pst li riconosce già l'estensione), «Outlook - firme» e «Thunderbird».
		tipo, dopo, _ := strings.Cut(resto, "/")
		e.Gruppo, e.Resto = "profilo", unisci(cartella, resto, "/")
		if strings.EqualFold(tipo, "Outlook - firme") {
			e.Gruppo, e.Resto = "firme", dopo
		} else if strings.EqualFold(tipo, "Thunderbird") {
			e.Gruppo, e.Resto = "thunderbird", dopo
		}
	default: // OneDrive, OneDrive - Studio…
		e.nelProfilo(utente, unisci(cartella, resto, "/"))
	}
	return e
}

// dellISO dice se una cartella della copia ha la forma che le dà l'ISO.
func dellISO(parti []string) bool {
	if _, ok := discoISO(parti[0]); ok || strings.EqualFold(parti[0], "Pubblica") {
		return true
	}
	if len(parti) < 2 {
		return false
	}
	c := strings.ToLower(parti[1])
	switch c {
	case "altre cartelle del profilo", "preferiti browser", "posta", "note adesive":
		return true
	}
	return etichette[strings.TrimSuffix(c, locale)] != "" || strings.HasPrefix(c, "onedrive")
}

// discoISO riconosce «Altre cartelle in C» e «Partizione D DATI», o «Partizione sda3» se il disco non aveva una lettera.
func discoISO(nome string) (lettera string, ok bool) {
	if l, ok := strings.CutPrefix(nome, "Altre cartelle in "); ok && len(l) == 1 {
		return l, true
	}
	resto, ok := strings.CutPrefix(nome, "Partizione ")
	if l, _, c := strings.Cut(resto, " "); ok && c && len(l) == 1 {
		return l, true
	}
	return "", ok
}

func separatore(p string) string {
	if strings.Contains(p, `\`) {
		return `\`
	}
	return "/"
}

// unisci aggiunge nome a dir, che può essere vuota o finire già con il separatore («D:\»).
func unisci(dir, nome, sep string) string {
	switch {
	case dir == "":
		return nome
	case nome == "":
		return dir
	}
	return strings.TrimSuffix(dir, sep) + sep + nome
}

// sotto dice se p è dir o sta sotto dir, senza badare alle maiuscole né al tipo di barra, e dà il pezzo che resta con
// «/».
func sotto(dir, p string) (resto string, ok bool) {
	d, q := strings.TrimRight(strings.ReplaceAll(dir, `\`, "/"), "/"), strings.ReplaceAll(p, `\`, "/")
	if len(q) < len(d) || !strings.EqualFold(q[:len(d)], d) {
		return "", false
	}
	if q = q[len(d):]; q != "" && q[0] != '/' {
		return "", false
	}
	return strings.Trim(q, "/"), true
}
