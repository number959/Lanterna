package copia

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// Richiesta è quello che il tecnico ha scelto nella pagina.
type Richiesta struct {
	Segni     map[string]bool `json:"segni"`
	Sciolti   map[string]bool `json:"sciolti"`
	Unita     string          `json:"unita"`     // radice della destinazione, "E:\"
	Nome      string          `json:"nome"`      // come l'ha scritto il tecnico
	Aggiorna  string          `json:"aggiorna"`  // copia da aggiornare; "" = nuova
	Verifica  string          `json:"verifica"`  // "completa" | "rapida"
	OneDrive  bool            `json:"oneDrive"`  // scarica i file solo online
	Parallelo int             `json:"parallelo"` // 0 = automatico, 1-16
	Tentativo int             `json:"-"`         // 1, poi +1 a ogni «Riprova»
}

// Selezione è la scelta delle cartelle della richiesta.
func (r Richiesta) Selezione() Selezione { return Selezione{Segni: r.Segni, Sciolti: r.Sciolti} }

// Voce è un file o una cartella del PC da mettere nella copia.
type Voce struct {
	Sorgente  string
	Rel       string // nella copia, con "/"
	Byte      int64
	Modifica  time.Time
	Creazione time.Time
	Attributi uint32
	Zona      int
}

// Escluso è un file o una cartella lasciati fuori di proposito, con la regola.
type Escluso struct {
	Percorso string `json:"percorso"`
	Regola   string `json:"regola"`
	Byte     int64  `json:"byte"`
}

// Avviso chiede conferma prima della copia.
type Avviso struct {
	ID     string   `json:"id"` // "fuori" | "spazio" | "fat32"
	Titolo string   `json:"titolo"`
	Testo  string   `json:"testo"`
	Passi  []string `json:"passi"`
}

// Problema è un file o una cartella rimasti fuori dalla copia, con la causa (cause.go).
type Problema struct {
	Causa     string `json:"causa"`
	Percorso  string `json:"percorso"`
	Cartella  bool   `json:"cartella"`
	Byte      int64  `json:"byte"`
	Quando    string `json:"quando"` // "analisi", "copia", "verifica"
	Codice    uint32 `json:"codice"`
	Messaggio string `json:"messaggio"`
	lato      Lato
}

// Piano è il risultato dell'analisi: cosa copiare e dove.
type Piano struct {
	Cartella     string // percorso completo della copia
	Nuova        bool
	Unita        sistema.Unita
	File         []Voce                  // da copiare adesso
	Presenti     []Voce                  // già nella copia (aggiornamento)
	Manifesto    map[string]formato.Riga // della copia da aggiornare, per ChiaveRel
	Cartelle     []Voce                  // da ricreare, con le date
	Collegamenti []string
	Esclusi      []Escluso
	SoloOnline   []Voce
	Fuori        []string   // cartelle dei profili scelti che Windows tiene altrove e che non sono nella selezione
	NonLette     []Problema // problemi dell'analisi: cartelle illeggibili e nomi uguali a meno delle maiuscole
	Trovati      int64
	ByteTrovati  int64
	Avvisi       []Avviso
	Parallelo    int
	Indice       formato.Indice
}

const (
	margine   = 8 << 20                 // spazio che deve avanzare per non dare l'avviso (§7.2 di motore.md)
	limiteFAT = 0xFFFFFFFF              // file più grande che FAT32 accetta
	stessaOra = 2010 * time.Millisecond // modifiche ancora uguali (§6 di motore.md)
	fileProva = ".polaris-prova"        // file della prova di scrittura
)

var sep = string(filepath.Separator)

// ControllaDestinazione fa i controlli prima dell'analisi, nell'ordine del vecchio Vega (§4 e §15.6 di motore.md), e
// prepara la cartella della copia: la crea se è nuova e prova a scriverci. Dà il percorso della copia e l'unità.
func ControllaDestinazione(r Richiesta, amb Ambiente) (cartella string, u sistema.Unita, err error) {
	s := r.Selezione()
	if s.Vuota() {
		return "", u, errors.New("Non hai scelto nessuna cartella da copiare.")
	}
	radice := strings.TrimSpace(r.Unita)
	if radice == "" {
		return "", u, errors.New("Scegli dove copiare: collega una penna o un disco esterno.")
	}
	unita := nomeUnita(radice)
	if u, err = amb.InfoUnita(radice); err != nil {
		return "", sistema.Unita{}, fmt.Errorf("La destinazione %s non è raggiungibile: controlla che l'unità sia collegata.", unita)
	}
	if r.Aggiorna != "" {
		cartella, err = daAggiornare(r.Aggiorna, radice, unita)
	} else {
		cartella, err = formato.NomeLibero(radice, formato.PulisciNome(r.Nome, amb.PC), amb.Ora(), func(p string) bool {
			_, err := os.Lstat(p)
			return !errors.Is(err, fs.ErrNotExist)
		})
	}
	if err != nil {
		return "", sistema.Unita{}, err
	}
	// Contano solo le cartelle scelte per intero, e non la radice di un'unità: lì l'analisi salta le copie da sola.
	for _, d := range s.Radici() {
		if s.Cartella(d) && !radiceDiUnita(d) && dentro(cartella, d) {
			return "", sistema.Unita{}, fmt.Errorf("La destinazione è dentro una delle cartelle da copiare (%s): scegli un'altra unità.", d)
		}
	}
	if u.Sistema {
		return "", sistema.Unita{}, fmt.Errorf("La destinazione %s è il disco di Windows: la copia va fatta su un'unità esterna.", unita)
	}
	if r.Aggiorna == "" {
		if err := os.Mkdir(cartella, 0o777); err != nil {
			return "", sistema.Unita{}, erroreDestinazione(unita, "creare la cartella della copia", err)
		}
	}
	if err := provaScrittura(cartella, amb); err != nil {
		if r.Aggiorna == "" {
			os.Remove(cartella) // la cartella appena creata, se è rimasta vuota
		}
		return "", sistema.Unita{}, erroreDestinazione(unita, "scrivere sulla destinazione", err)
	}
	return cartella, u, nil
}

// daAggiornare controlla la copia da aggiornare: una cartella SalvaDati_ nella radice della destinazione, fatta da
// Polaris o dal vecchio Vega. Quelle di SalvaDati.iso non si aggiornano, perché non nascano copie miste (progetto §7.1).
func daAggiornare(dir, radice, unita string) (string, error) {
	dir = filepath.Clean(dir)
	nome := filepath.Base(dir)
	if chiave(filepath.Dir(dir)) != chiave(radice) || !strings.HasPrefix(strings.ToLower(nome), strings.ToLower(formato.PrefissoCopia)) {
		return "", errors.New("La copia da aggiornare non è valida.")
	}
	if fi, err := os.Stat(dir); err != nil || !fi.IsDir() {
		return "", fmt.Errorf("La copia %s non c'è più su %s.", nome, unita)
	}
	switch c, ok := formato.Riconosci(dir); {
	case !ok:
		return "", errors.New("La copia da aggiornare non è valida.")
	case c.Origine == formato.OrigineISO:
		return "", errors.New("Le copie fatte da SalvaDati.iso non si aggiornano: fai una copia nuova.")
	}
	return dir, nil
}

// provaScrittura crea, scrive e cancella un file nella cartella della copia (§4.5 di motore.md).
func provaScrittura(cartella string, amb Ambiente) error {
	p := filepath.Join(cartella, fileProva)
	f, err := amb.Crea(p)
	if err != nil {
		return err
	}
	_, err = f.WriteString("prova di scrittura")
	if e := f.Close(); err == nil {
		err = e
	}
	if e := os.Remove(p); err == nil {
		err = e
	}
	return err
}

// erroreDestinazione spiega un errore della destinazione con i testi di §4.6 di motore.md; la causa si riconosce dal
// codice di Windows.
func erroreDestinazione(unita, azione string, err error) error {
	switch Classifica(err, LatoDestinazione, 0, false) {
	case "protetta":
		return fmt.Errorf("La destinazione %s è protetta da scrittura: non posso %s. Se la penna ha un selettore di blocco, spostalo e riprova.", unita, azione)
	case "accesso":
		return fmt.Errorf("Windows nega l'accesso alla destinazione %s: non posso %s. Scegli un'altra unità, oppure riavvia Polaris come amministratore.", unita, azione)
	case "spazio":
		return fmt.Errorf("La destinazione %s è piena: non posso %s.", unita, azione)
	case "dispositivo":
		return fmt.Errorf("La destinazione %s non risponde: non posso %s. Controlla che sia ben collegata.", unita, azione)
	}
	return fmt.Errorf("Non riesco a %s (%s): %s", azione, unita, Messaggio(err))
}

// nomeUnita è la destinazione come si scrive nei messaggi, senza la barra in fondo («E:»).
func nomeUnita(p string) string { return strings.TrimRight(p, `\/`) }

// dentro dice se p è dir o sta sotto dir, senza badare alle maiuscole.
func dentro(p, dir string) bool {
	p, dir = chiave(p), chiave(dir)
	return p == dir || strings.HasPrefix(p, strings.TrimSuffix(dir, sep)+sep)
}

// SuFAT dice se il file system ha il limite dei 4 GB (§4.5 di motore.md): FAT32, FAT, FAT16, FAT12; exFAT no.
func SuFAT(fs string) bool {
	switch strings.ToUpper(fs) {
	case "FAT32", "FAT", "FAT16", "FAT12":
		return true
	}
	return false
}

// Analizza percorre le cartelle scelte e prepara il piano (§5-§8 di motore.md): cosa copiare, cosa resta fuori e
// perché, cosa c'è già nella copia da aggiornare, gli avvisi su spazio e FAT32 e l'indice per il ritorno. Non segue
// collegamenti né giunzioni. avanza riceve i file trovati e la cartella che sta leggendo.
func Analizza(ctx context.Context, r Richiesta, cartella string, u sistema.Unita, amb Ambiente,
	avanza func(trovati int64, corrente string)) (*Piano, error) {
	a := &analisi{ctx: ctx, s: r.Selezione(), r: r, amb: amb, fat: SuFAT(u.FS), avanza: avanza,
		p: &Piano{Cartella: cartella, Nuova: r.Aggiorna == "", Unita: u, Manifesto: impronteDi(cartella)}}
	radici := a.s.Radici()
	meccanico := false
	for _, d := range radici {
		if err := a.radice(d); err != nil {
			return nil, err
		}
		if m, err := amb.Meccanico(d); err != nil || m {
			meccanico = true
		}
	}
	p := a.p
	p.Parallelo = ScegliParallelo(r.Parallelo, meccanico)
	p.Indice = indice(radici, p, amb)
	p.Fuori = fuori(radici, p.Indice.Profili)
	p.Avvisi = avvisi(p, nomeUnita(filepath.Dir(cartella)), a.fat)
	return p, nil
}

type analisi struct {
	ctx    context.Context
	s      Selezione
	r      Richiesta
	amb    Ambiente
	fat    bool
	avanza func(int64, string)
	p      *Piano
}

// impronteDi legge il manifesto della copia da aggiornare. Senza l'indice la copia è del vecchio Vega, che dava per
// riletti tutti i file: lì non lo è nessuno.
func impronteDi(cartella string) map[string]formato.Riga {
	f, err := os.Open(filepath.Join(cartella, formato.NomeManifesto))
	if err != nil {
		return nil
	}
	defer f.Close()
	m, err := formato.LeggiManifesto(f)
	if err != nil {
		return nil
	}
	if _, err := formato.LeggiIndice(cartella); err != nil {
		for k, r := range m.Righe {
			r.Riletto = false
			m.Righe[k] = r
		}
	}
	return m.Righe
}

// radice parte da una cartella scelta.
func (a *analisi) radice(d string) error {
	fi, err := os.Lstat(sistema.PercorsoLungo(d))
	switch {
	case err != nil:
		a.nonLetta(d, err)
		return nil
	case !fi.IsDir():
		a.p.NonLette = append(a.p.NonLette, Problema{Causa: "altro", Percorso: d, Cartella: true, Quando: "analisi",
			Messaggio: "non è una cartella"})
		return nil
	}
	a.p.Cartelle = append(a.p.Cartelle, a.voce(d, fi, a.amb.Attributi(fi)))
	return a.cartella(d)
}

// cartella legge una cartella da copiare: i file, se si prendono quelli sciolti, e le sottocartelle da visitare.
func (a *analisi) cartella(dir string) error {
	if err := a.ctx.Err(); err != nil {
		return err
	}
	a.avanza(a.p.Trovati, dir)
	voci, err := os.ReadDir(sistema.PercorsoLungo(dir))
	if err != nil {
		a.nonLetta(dir, err)
		return nil
	}
	inRadice, file := radiceDiUnita(dir), a.s.File(dir)
	stessaUnita := strings.EqualFold(filepath.VolumeName(dir), filepath.VolumeName(a.p.Cartella))
	var giaCopia map[string]fs.FileInfo
	if file && !a.p.Nuova {
		giaCopia = nellaCopia(filepath.Join(a.p.Cartella, filepath.FromSlash(formato.RelNellaCopia(dir))))
	}
	visti := map[string]bool{} // nomi in minuscolo di quello che va nella copia
	for _, v := range voci {
		p := filepath.Join(dir, v.Name())
		fi, err := v.Info()
		if err != nil {
			continue // sparito mentre leggevo la cartella
		}
		attr := a.amb.Attributi(fi)
		switch {
		case sistema.Collegamento(fi):
			if attr&sistema.AttrDirectory != 0 && a.s.Visita(p) || attr&sistema.AttrDirectory == 0 && file {
				a.p.Collegamenti = append(a.p.Collegamenti, p)
			}
		case fi.IsDir():
			if !a.s.Visita(p) {
				continue
			}
			if regola := regolaCartella(dir, v.Name(), inRadice, stessaUnita, a.p.Cartella); regola != "" {
				a.p.Esclusi = append(a.p.Esclusi, Escluso{Percorso: p, Regola: regola})
				continue
			}
			if a.doppio(visti, p, v.Name(), true, 0) {
				continue
			}
			a.p.Cartelle = append(a.p.Cartelle, a.voce(p, fi, attr))
			if err := a.cartella(p); err != nil {
				return err
			}
		case file:
			a.file(dir, p, fi, attr, inRadice, visti, giaCopia)
		}
	}
	return nil
}

// file mette un file nel piano (§5.3 e §6 di motore.md): escluso, solo online, con un nome doppio, già nella copia o
// da copiare.
func (a *analisi) file(dir, p string, fi fs.FileInfo, attr uint32, inRadice bool, visti map[string]bool,
	giaCopia map[string]fs.FileInfo) {
	a.p.Trovati++
	a.p.ByteTrovati += fi.Size()
	if regola := Regola(dir, fi.Name(), fi.Size(), inRadice); regola != "" {
		a.p.Esclusi = append(a.p.Esclusi, Escluso{Percorso: p, Regola: regola, Byte: fi.Size()})
		return
	}
	v := a.voce(p, fi, attr)
	if attr&sistema.AttrSoloOnline != 0 && !a.r.OneDrive {
		a.p.SoloOnline = append(a.p.SoloOnline, v)
		return
	}
	if a.doppio(visti, p, fi.Name(), false, fi.Size()) {
		return
	}
	v.Zona = sistema.LeggiZona(p)
	// Senza impronta non si sa se quello nella copia è intero. Di un file aperto per scriverci la data non dice niente:
	// Windows la aggiorna quando il programma lo chiude.
	c, ok := giaCopia[strings.ToLower(fi.Name())]
	if ok && GiaPresente(v, c, a.fat) && a.p.Manifesto[formato.ChiaveRel(v.Rel)].Impronta != "" && !a.amb.InScrittura(p) {
		a.p.Presenti = append(a.p.Presenti, v)
	} else {
		a.p.File = append(a.p.File, v)
	}
}

// doppio dice se nella stessa cartella c'è già un file o una cartella con quel nome, diverso solo per le maiuscole: succede
// sui NAS e con WSL. Sulla destinazione sarebbero la stessa cosa: il secondo resta fuori, con il suo problema.
func (a *analisi) doppio(visti map[string]bool, p, nome string, cartella bool, byte int64) bool {
	k := strings.ToLower(nome)
	if visti[k] {
		a.p.NonLette = append(a.p.NonLette, Problema{Causa: "nome", Percorso: p, Cartella: cartella, Byte: byte, Quando: "analisi",
			Messaggio: "nella stessa cartella c'è già lo stesso nome, diverso solo per maiuscole e minuscole"})
		return true
	}
	visti[k] = true
	return false
}

func (a *analisi) voce(p string, fi fs.FileInfo, attr uint32) Voce {
	return Voce{Sorgente: p, Rel: formato.RelNellaCopia(p), Byte: fi.Size(), Modifica: fi.ModTime(),
		Creazione: sistema.Creazione(fi), Attributi: attr}
}

func (a *analisi) nonLetta(dir string, err error) {
	causa := Classifica(err, LatoPC, 0, false)
	if causa == "speciale" { // lo sono i file: di una cartella non si sa che cosa resta fuori
		causa = "altro"
	}
	a.p.NonLette = append(a.p.NonLette, Problema{Causa: causa, Percorso: dir, Cartella: true, Quando: "analisi",
		Codice: CodiceWindows(err), Messaggio: Messaggio(err)})
}

// nellaCopia legge una cartella della copia da aggiornare: nome in minuscolo → file. Se manca, è vuota.
func nellaCopia(dir string) map[string]fs.FileInfo {
	voci, _ := os.ReadDir(sistema.PercorsoLungo(dir))
	m := make(map[string]fs.FileInfo, len(voci))
	for _, v := range voci {
		if fi, err := v.Info(); err == nil {
			m[strings.ToLower(v.Name())] = fi
		}
	}
	return m
}

// GiaPresente dice se il file della copia (fi) è già quello del PC (§6 di motore.md): stessa dimensione e modifica
// entro 2,01 s; su FAT anche con un'ora esatta di differenza, per l'ora legale.
func GiaPresente(v Voce, fi fs.FileInfo, fat bool) bool {
	return !fi.IsDir() && fi.Size() == v.Byte && StessaData(fi.ModTime(), v.Modifica, fat)
}

// StessaData dice se due date di modifica sono ancora la stessa: entro 2,01 s, o con un'ora esatta di differenza se uno
// dei due file sta su FAT, che non conosce l'ora legale.
func StessaData(a, b time.Time, fat bool) bool {
	d := a.Sub(b).Abs()
	return d <= stessaOra || fat && (d-time.Hour).Abs() <= stessaOra
}

// ScegliParallelo dice quanti file piccoli copiare insieme (§8.2 di motore.md): la scelta del tecnico, da 1 a 16;
// senza scelta 4, oppure 2 se un disco di partenza è meccanico o non si sa.
func ScegliParallelo(scelto int, meccanico bool) int {
	switch {
	case scelto > 0:
		return min(scelto, 16)
	case meccanico:
		return 2
	}
	return 4
}

// cluster è la dimensione dei blocchi della destinazione.
func (p *Piano) cluster() int64 {
	if p.Unita.Cluster > 0 {
		return p.Unita.Cluster
	}
	return 4096
}

// ingombro è quanto occupa sulla destinazione un file di n byte, a blocchi interi.
func (p *Piano) ingombro(n int64) int64 {
	cl := p.cluster()
	return (n + cl - 1) / cl * cl
}

// riserva è lo spazio che i file lasciano a rapporti, manifesto e indice.
func (p *Piano) riserva() int64 { return 1<<20 + int64(len(p.File)+len(p.Presenti))<<10 }

// avvisi sono gli avvisi prima della copia (§7 di motore.md): spazio e file troppo grandi per FAT32. unita è la
// destinazione come si scrive nei messaggi.
func avvisi(p *Piano, unita string, fat bool) []Avviso {
	cl := p.cluster()
	var n, dati, serve, grandi, byteGrandi int64
	for _, v := range p.File {
		if fat && v.Byte > limiteFAT {
			grandi++
			byteGrandi += v.Byte
			continue
		}
		n++
		dati += v.Byte
		serve += p.ingombro(v.Byte)
	}
	serve += int64(len(p.Cartelle)) * cl
	var av []Avviso
	if len(p.Fuori) > 0 {
		a := Avviso{ID: "fuori", Titolo: "Alcune cartelle dell'utente stanno fuori dal suo profilo",
			Testo: "Windows le tiene altrove e non sono fra quelle scelte: " + strings.Join(p.Fuori, ", ") + ".",
			Passi: []string{"Per copiarle annulla e spuntale in «Tutti i dischi, cartella per cartella».",
				"Oppure continua: nella copia non ci saranno."}}
		if slices.ContainsFunc(p.Fuori, func(d string) bool { return strings.HasPrefix(d, `\\`) }) {
			a.Passi = append(a.Passi, `Quelle che cominciano con \\ non sono su questo PC: restano sul server.`)
		}
		av = append(av, a)
	}
	if libero, margine := p.Unita.Libero, max(margine, p.riserva()); n > 0 && libero < serve+margine {
		a := Avviso{ID: "spazio", Titolo: "Sulla destinazione non c'è abbastanza spazio",
			Testo: fmt.Sprintf("Le cartelle scelte occupano circa %s, su %s ce ne sono %s liberi: mancano circa %s.",
				formato.Dimensione(serve), unita, formato.Dimensione(libero), formato.Dimensione(serve-libero+margine)),
			Passi: []string{
				"Annulla e libera spazio sull'unità, oppure togli qualche cartella dalla selezione.",
				"Oppure continua: Polaris copia quello che entra e segna nel rapporto i file rimasti fuori. Dopo aver " +
					"liberato spazio basta premere «Riprova i file non copiati».",
			}}
		if dati+dati/4 < serve && cl >= 32<<10 {
			a.Passi = append(a.Passi, fmt.Sprintf("Nota: questa unità usa blocchi da %s, quindi ogni file, anche "+
				"minuscolo, occupa almeno %s. I dati sono %s ma sull'unità ne occuperebbero %s. Formattata NTFS (o exFAT "+
				"con unità di allocazione più piccola) ne servirebbe molto meno.", formato.Dimensione(cl),
				formato.Dimensione(cl), formato.Dimensione(dati), formato.Dimensione(serve)))
		}
		av = append(av, a)
	}
	if grandi > 0 {
		quanti := formato.Numero(grandi) + " file"
		av = append(av, Avviso{ID: "fat32", Titolo: quanti + " oltre i 4 GB non possono stare su questa unità",
			Testo: fmt.Sprintf("%s è formattata %s, che non accetta file più grandi di 4 GB. Resterebbero fuori %s (%s).",
				unita, p.Unita.FS, quanti, formato.Dimensione(byteGrandi)),
			Passi: []string{
				"Per tenere quello che c'è già sull'unità: apri il Prompt dei comandi come amministratore e scrivi  " +
					"convert " + unita + " /FS:NTFS  (trasforma FAT32 in NTFS senza cancellare nulla).",
				"Oppure salva altrove il contenuto dell'unità e formattala: Esplora file → tasto destro sull'unità → " +
					"Formatta → File system «exFAT» (o NTFS).",
				"Se continui adesso, quei file restano fuori dalla copia e vengono elencati nel rapporto.",
			}})
	}
	return av
}

// fuori dà le cartelle note che stanno fuori da un profilo scelto per intero e che nessuna cartella scelta contiene.
func fuori(radici []string, profili []formato.Profilo) (via []string) {
	scelta := func(p string) bool { return slices.ContainsFunc(radici, func(d string) bool { return dentro(p, d) }) }
	for _, x := range profili {
		for _, k := range chiaviNote {
			if n := x.Note[k]; n != "" && scelta(x.Percorso) && !scelta(n) {
				via = append(via, n)
			}
		}
	}
	return via
}

// indice è l'indice per il ritorno (progetto §8): da dove viene ogni cartella copiata, i profili che c'entrano con le
// loro cartelle note e i file scaricati da Internet.
func indice(radici []string, p *Piano, amb Ambiente) formato.Indice {
	i := formato.Indice{Formato: 1, PC: amb.PC, Data: amb.Ora()}
	type profilo struct {
		u    Utente
		note map[string]string
	}
	var profili []profilo
	for _, u := range amb.Utenti() {
		note := amb.CartelleNote(u)
		for _, d := range radici {
			if legato(d, u.Percorso, note) {
				profili = append(profili, profilo{u, note})
				i.Profili = append(i.Profili, formato.Profilo{Nome: u.Nome, Percorso: u.Percorso, Note: note, Attuale: u.Attuale})
				break
			}
		}
	}
	for _, d := range radici {
		r := formato.Radice{Percorso: d, Rel: formato.RelNellaCopia(d), Unita: filepath.VolumeName(d)}
		if info, err := amb.InfoUnita(d); err == nil {
			r.TipoUnita = info.Tipo
		}
		for _, x := range profili {
			if dentro(d, x.u.Percorso) {
				r.Profilo = x.u.Nome
				if rel, err := filepath.Rel(x.u.Percorso, d); err == nil {
					r.InOneDrive = strings.HasPrefix(strings.ToLower(strings.SplitN(rel, sep, 2)[0]), "onedrive")
				}
			}
			for _, k := range chiaviNote {
				if n, ok := x.note[k]; ok && chiave(n) == chiave(d) {
					r.CartellaNota, r.Profilo, r.Reindirizzata = k, x.u.Nome, !dentro(n, x.u.Percorso)
				}
			}
		}
		i.Radici = append(i.Radici, r)
	}
	for _, elenco := range [][]Voce{p.File, p.Presenti} {
		for _, v := range elenco {
			if v.Zona > 0 {
				if i.Zone == nil {
					i.Zone = map[string]int{}
				}
				i.Zone[v.Rel] = v.Zona
			}
		}
	}
	return i
}

// legato dice se la cartella scelta d c'entra con un profilo: lo contiene, ci sta dentro, oppure è (o contiene) una
// sua cartella nota, anche reindirizzata fuori dal profilo.
func legato(d, profilo string, note map[string]string) bool {
	if dentro(d, profilo) || dentro(profilo, d) {
		return true
	}
	for _, n := range note {
		if dentro(d, n) || dentro(n, d) {
			return true
		}
	}
	return false
}
