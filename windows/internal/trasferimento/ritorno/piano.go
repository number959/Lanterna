package ritorno

import (
	"cmp"
	"errors"
	"io/fs"
	"os"
	"slices"
	"strings"
	"time"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

// Azione è quello che il ritorno farà di un file della copia.
type Azione struct {
	Elemento Elemento
	Base     string // cartella di destinazione, la stessa di Riepilogo.Dest
	Dest     string // percorso previsto, "" se escluso
	Escluso  string // regola, "" se si scrive
	Nota     string // nome corretto, percorso lungo
}

// Riepilogo è una cartella di destinazione nell'anteprima.
type Riepilogo struct {
	Dest         string `json:"dest"`
	File         int64  `json:"file"` // da scrivere
	Byte         int64  `json:"byte"`
	Presenti     int64  `json:"presenti"`
	Conflitti    int64  `json:"conflitti"` // da scrivere con «(dal PC vecchio)»
	NomiCorretti int64  `json:"nomiCorretti"`
	Lunghi       int64  `json:"lunghi"`
	Esclusi      int64  `json:"esclusi"`
	Libero       int64  `json:"libero"` // sul suo disco; 0 se non si sa
	Margine      int64  `json:"margine"`
	Basta        bool   `json:"basta"` // per tutto quello che va su quel disco
}

// Quanti conta dei file.
type Quanti struct {
	File int64 `json:"file"`
	Byte int64 `json:"byte"`
}

func (q *Quanti) aggiungi(byte int64) {
	q.File++
	q.Byte += byte
}

// Esclusi sono i file che una regola lascia sulla penna.
type Esclusi struct {
	Regola string `json:"regola"`
	Quanti
}

// Esempio è un file che arriva con un nome diverso.
type Esempio struct {
	Rel  string `json:"rel"`
	Dest string `json:"dest"`
	Nota string `json:"nota"`
}

// PianoRitorno è l'anteprima del ritorno: cosa finisce dove.
type PianoRitorno struct {
	Azioni     []Azione    `json:"-"`
	Vuote      []Azione    `json:"-"` // cartelle vuote da creare
	Riepiloghi []Riepilogo `json:"riepiloghi"`
	Avvisi     []string    `json:"avvisi"`   // cartelle del PC nuovo che non si raggiungono
	Domande    []string    `json:"domande"`  // "onedrive", "server": scelte che mancano
	OneDrive   Quanti      `json:"oneDrive"` // file delle cartelle che sul PC nuovo stanno in OneDrive
	Server     Quanti      `json:"server"`   // file delle cartelle che sul PC nuovo stanno su un server
	Esclusi    []Esclusi   `json:"esclusi"`
	Esempi     []Esempio   `json:"esempi"` // i primi 200 conflitti e nomi corretti
	Dati       string      `json:"dati"`   // %USERPROFILE%\Dati dal PC vecchio
}

const (
	notaNome     = "nome corretto"
	notaLungo    = "percorso lungo"
	notaDiverso  = "c'è già un file diverso"
	maxEsempi    = 200
	limiteLungo  = 259 // oltre, molti programmi non aprono il file
	limiteNuvola = 400 // oltre, OneDrive non lo carica

	nascostoSistema = sistema.AttrNascosto | sistema.AttrSistema
)

// domande sono le regole che aspettano una risposta del tecnico, con il nome della domanda.
var domande = map[string]string{mancaOneDrive: "onedrive", mancaServer: "server"}

// voce è un file o una cartella che c'è già sul PC nuovo.
type voce struct {
	byte     int64
	modifica time.Time
	cartella bool
}

func (v voce) uguale(e *Elemento, fat bool) bool {
	return !v.cartella && v.byte == e.Byte && copia.StessaData(v.modifica, e.Modifica, fat)
}

// nomeLibero cerca il nome con cui arriva un file: quello previsto oppure, se ce n'è già uno diverso, «(dal PC vecchio)»,
// «(dal PC vecchio 2)» e così via. n è il numero del nome; presente dice che lì c'è già un file uguale. guarda dà
// fs.ErrNotExist se il nome è libero.
func nomeLibero(dest string, uguale func(voce) bool, guarda func(string) (voce, error)) (p string, n int, presente bool, err error) {
	taglio := strings.LastIndexAny(dest, `\/`) + 1
	for p = dest; ; p = dest[:taglio] + NomeDalPCVecchio(dest[taglio:], n) {
		v, err := guarda(p)
		if errors.Is(err, fs.ErrNotExist) {
			return p, n, false, nil
		}
		if err != nil {
			return p, n, false, err
		}
		if uguale(v) {
			return p, n, true, nil
		}
		n++
	}
}

// Pianifica decide dove va ogni file della copia e prepara l'anteprima. Non scrive niente.
func Pianifica(c *Contenuto, s Scelte, d Destinazioni, amb AmbienteR) (*PianoRitorno, error) {
	if s.Profilo != "" && !slices.Contains(c.Profili, s.Profilo) {
		return nil, errors.New("Il profilo scelto non è nella copia.")
	}
	if d.Profilo == "" {
		return nil, errors.New("Windows non dice qual è la cartella dell'utente.")
	}
	a := nuovoAbbinatore(c, s, d, amb)
	p := &PianoRitorno{Azioni: make([]Azione, 0, len(c.Elementi)), Avvisi: []string{}, Domande: []string{},
		Esclusi: []Esclusi{}, Esempi: []Esempio{}, Dati: a.dati}
	penna, _ := amb.InfoUnita(c.Copia.Percorso)
	fat := copia.SuFAT(penna.FS)
	pc := elenchi{}
	riepiloghi := map[string]*Riepilogo{}
	esclusi := map[string]*Esclusi{}
	escludi := func(az *Azione, regola string) {
		az.Escluso, az.Dest, az.Nota = regola, "", ""
		if esclusi[regola] == nil {
			esclusi[regola] = &Esclusi{Regola: regola}
		}
		esclusi[regola].aggiungi(az.Elemento.Byte)
	}

	for _, e := range c.Elementi {
		p.Azioni = append(p.Azioni, Azione{Elemento: e})
		az := &p.Azioni[len(p.Azioni)-1]
		dir, resto, regola := a.dove(e)
		nota := a.notaDi(e)
		posto := a.note[nota]
		domanda := domande[regola]
		r := riepiloghi[dir]
		if r == nil && dir != "" {
			r = &Riepilogo{Dest: dir}
			riepiloghi[dir] = r
		}
		if regola == "" || domanda != "" {
			inNota := nota != "" && dir == d.Note[nota] && !strings.Contains(resto, "/")
			if fissa := EsclusoDalRitorno(e.Rel, e.Byte, inNota); fissa != "" {
				regola, domanda = fissa, ""
			} else if e.Attributi&nascostoSistema == nascostoSistema && !s.NascostiSistema {
				regola, domanda = regolaNascosti, ""
			}
		}
		if regola != "" && domanda == "" {
			escludi(az, regola)
			if r != nil {
				r.Esclusi++
			}
			continue
		}
		switch { // le domande contano i loro file anche dopo la risposta
		case posto.oneDrive:
			p.OneDrive.aggiungi(e.Byte)
		case posto.server:
			p.Server.aggiungi(e.Byte)
		}
		if posto.avviso != "" && !slices.Contains(p.Avvisi, posto.avviso) {
			p.Avvisi = append(p.Avvisi, posto.avviso)
		}
		if domanda != "" {
			az.Escluso = regola
			if !slices.Contains(p.Domande, domanda) {
				p.Domande = append(p.Domande, domanda)
			}
			continue
		}

		resto, corretto := correggi(resto)
		az.Dest = nelPC(dir, resto)
		if _, ok := sotto(nelPC(d.Profilo, "AppData"), az.Dest); ok {
			escludi(az, regolaAppData) // un nome corretto, o una radice messa ad arte: lì non si scrive mai
			continue
		}
		az.Base = dir
		if corretto {
			az.Nota = notaNome
			r.NomiCorretti++
		}
		limite := limiteLungo
		if a.inOneDrive(az.Dest) {
			limite = limiteNuvola
		}
		if formato.Lunghezza(az.Dest) > limite {
			az.Nota = unisci(az.Nota, notaLungo, ", ")
			r.Lunghi++
		}
		arriva, n, presente, _ := nomeLibero(az.Dest, func(v voce) bool { return v.uguale(&e, fat) }, pc.guarda)
		if presente {
			r.Presenti++
			continue
		}
		pc.aggiungi(arriva, voce{byte: e.Byte, modifica: e.Modifica}) // per gli altri file della copia che vanno lì
		r.File++
		r.Byte += e.Byte
		if n > 0 {
			r.Conflitti++
		}
		if (n > 0 || corretto) && len(p.Esempi) < maxEsempi {
			x := Esempio{Rel: e.Rel, Dest: arriva, Nota: notaNome}
			if n > 0 {
				x.Nota = notaDiverso
			}
			p.Esempi = append(p.Esempi, x)
		}
	}

	for _, e := range c.Vuote {
		dir, resto, regola := a.dove(e)
		resto, _ = correggi(resto)
		dest := nelPC(dir, resto)
		if _, ok := sotto(nelPC(d.Profilo, "AppData"), dest); regola == "" && !ok {
			p.Vuote = append(p.Vuote, Azione{Elemento: e, Dest: dest})
		}
	}

	for _, x := range esclusi {
		p.Esclusi = append(p.Esclusi, *x)
	}
	slices.SortFunc(p.Esclusi, func(a, b Esclusi) int {
		return cmp.Or(cmp.Compare(b.File, a.File), strings.Compare(a.Regola, b.Regola))
	})
	p.Riepiloghi = a.ordina(riepiloghi)
	a.spazio(p.Riepiloghi)
	return p, nil
}

// notaDi è la cartella nota del PC nuovo che riceve un file, "" se non ce n'è una.
func (a *abbinatore) notaDi(e Elemento) string {
	switch {
	case a.originali[e.Radice]:
		return ""
	case e.Gruppo == "fuori":
		return a.s.Assegnate[e.Radice]
	}
	return e.Nota
}

// ordina mette le destinazioni nell'ordine delle cartelle note, poi il profilo, la posta, i dati messi da parte e le
// cartelle tornate al loro posto.
func (a *abbinatore) ordina(m map[string]*Riepilogo) []Riepilogo {
	var ordine []string
	for _, n := range note {
		ordine = append(ordine, a.note[n].dir)
	}
	ordine = append(append(ordine, a.d.Profilo, a.posta, a.dati), a.s.InOriginale...)
	tutti := []Riepilogo{}
	for _, dir := range ordine {
		if r := m[dir]; r != nil {
			tutti = append(tutti, *r)
			delete(m, dir)
		}
	}
	return tutti
}

// spazio scrive in ogni riepilogo lo spazio libero del suo disco, e se basta per tutto quello che ci va.
func (a *abbinatore) spazio(rr []Riepilogo) {
	servono := map[string]int64{}
	dischi := make([]sistema.Unita, len(rr))
	for i, r := range rr {
		// La cartella può non esserci ancora: il disco è quello del profilo o della cartella nota.
		dove := r.Dest
		if _, ok := sotto(a.d.Profilo, dove); ok && dove != a.d.Profilo && !slices.ContainsFunc(note, func(n string) bool { return a.d.Note[n] == dove }) {
			dove = a.d.Profilo
		}
		u, err := a.amb.InfoUnita(dove)
		if err != nil {
			u, err = a.amb.InfoUnita(discoDi(dove))
		}
		if err != nil {
			u = sistema.Unita{}
		}
		dischi[i] = u
		servono[u.Radice] += r.Byte
	}
	for i := range rr {
		u := dischi[i]
		rr[i].Libero, rr[i].Margine = u.Libero, Margine(u.Totale)
		rr[i].Basta = u.Totale == 0 || servono[u.Radice] <= u.Libero-rr[i].Margine
	}
}

// correggi corregge i nomi di un percorso con «/», uno per uno.
func correggi(resto string) (string, bool) {
	if resto == "" {
		return "", false
	}
	parti, cambiato := strings.Split(resto, "/"), false
	for i, n := range parti {
		c, si := CorreggiNome(n)
		parti[i], cambiato = c, cambiato || si
	}
	return strings.Join(parti, "/"), cambiato
}

// elenchi tiene il contenuto delle cartelle del PC nuovo già lette, con i nomi in minuscolo come li confronta Windows.
type elenchi map[string]map[string]voce

func (m elenchi) cartella(p string) (map[string]voce, string) {
	i := strings.LastIndexAny(p, `\/`)
	dir := strings.ToLower(p[:i+1])
	if m[dir] == nil {
		m[dir] = map[string]voce{}
		voci, _ := os.ReadDir(sistema.PercorsoLungo(p[:i+1]))
		for _, v := range voci {
			if fi, err := v.Info(); err == nil {
				m[dir][strings.ToLower(v.Name())] = voce{fi.Size(), fi.ModTime(), fi.IsDir()}
			}
		}
	}
	return m[dir], strings.ToLower(p[i+1:])
}

func (m elenchi) guarda(p string) (voce, error) {
	dir, nome := m.cartella(p)
	if v, ok := dir[nome]; ok {
		return v, nil
	}
	return voce{}, fs.ErrNotExist
}

func (m elenchi) aggiungi(p string, v voce) {
	dir, nome := m.cartella(p)
	dir[nome] = v
}
