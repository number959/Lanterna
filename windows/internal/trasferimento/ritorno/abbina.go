package ritorno

import (
	"context"
	"fmt"
	"path"
	"slices"
	"strings"
	"time"
	"unicode"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/formato"
)

// Scelte sono le risposte del tecnico prima del ritorno.
type Scelte struct {
	Profilo         string            `json:"profilo"`         // profilo della copia per l'utente attuale
	Assegnate       map[string]string `json:"assegnate"`       // Radice di un elemento «fuori» → cartella nota
	InOriginale     []string          `json:"inOriginale"`     // radici «fuori» da rimettere al loro posto
	OneDrive        string            `json:"oneDrive"`        // "", "onedrive", "dati"
	Server          string            `json:"server"`          // "", "server", "dati"
	VecchiaOneDrive bool              `json:"vecchiaOneDrive"` // metti da parte la vecchia cartella OneDrive
	AppData         bool              `json:"appData"`         // metti da parte la vecchia AppData
	NascostiSistema bool              `json:"nascostiSistema"` // rimetti anche i file nascosti e di sistema insieme
	Rileggi         bool              `json:"rileggi"`         // rileggi i file scritti
	Zona            bool              `json:"zona"`            // rimetti il contrassegno di Internet; all'inizio sì
	Parallelo       int               `json:"parallelo"`
	Infetti         []string          `json:"-"` // file della copia con una minaccia, dal controllo virus: li mette il server
}

// nomeDati è la cartella nel profilo dove si mette da parte quello che non ha un posto sul PC nuovo.
const nomeDati = "Dati dal PC vecchio"

// attesaServer è il tempo che si dà a un server per rispondere.
const attesaServer = 3 * time.Second

// Regole di esclusione che dipendono dalle scelte; quelle fisse sono in EsclusoDalRitorno.
const (
	regolaAltro        = "profilo di un altro utente"
	regolaAppData      = "AppData del vecchio profilo"
	regolaOneDrive     = "vecchia cartella OneDrive"
	regolaNascosti     = "nascosto e di sistema"
	regolaCollegamento = "collegamento, che il ritorno non segue"
	regolaParziale     = "file rimasto a metà"
	regolaVirus        = "minaccia trovata da Microsoft Defender"
	mancaOneDrive      = "manca una scelta: OneDrive"
	mancaServer        = "manca una scelta: server"
)

// italiane sono le cartelle note con il nome che hanno in Dati dal PC vecchio.
var italiane = map[string]string{"Desktop": "Desktop", "Documents": "Documenti", "Downloads": "Download",
	"Pictures": "Immagini", "Music": "Musica", "Videos": "Video", "Favorites": "Preferiti"}

// daParte sono i gruppi che vanno in Dati dal PC vecchio, con la loro cartella.
var daParte = map[string]string{"pubblica": "Pubblica", "browser": "Preferiti dei browser", "firme": "Firme di Outlook",
	"note": "Note adesive", "thunderbird": "Thunderbird", "appdata": "AppData (solo da consultare)"}

// somiglia dice a quale cartella nota fanno pensare le parole del nome di una cartella.
var somiglia = map[string]string{
	"desktop": "Desktop", "scrivania": "Desktop",
	"documenti": "Documents", "documents": "Documents",
	"download": "Downloads", "downloads": "Downloads", "scaricati": "Downloads",
	"immagini": "Pictures", "pictures": "Pictures", "foto": "Pictures", "fotografie": "Pictures",
	"musica": "Music", "music": "Music",
	"video": "Videos", "videos": "Videos", "filmati": "Videos",
	"preferiti": "Favorites", "favorites": "Favorites",
}

// Suggerisci propone le scelte iniziali. Il profilo è già scelto solo se nella copia ce n'è uno: fra due sceglie il
// tecnico. Le cartelle di fuori dai profili si suggeriscono dal nome.
func Suggerisci(c *Contenuto) Scelte {
	s := Scelte{Zona: true, Assegnate: map[string]string{}, InOriginale: []string{}}
	if len(c.Profili) == 1 {
		s.Profilo = c.Profili[0]
	}
	for _, e := range c.Elementi {
		if e.Radice == "" {
			continue
		}
		nome := strings.ToLower(e.Radice[strings.LastIndexAny(strings.TrimRight(e.Radice, `\/`), `\/`)+1:])
		for _, parola := range strings.FieldsFunc(nome, func(r rune) bool { return !unicode.IsLetter(r) }) {
			if n := somiglia[parola]; n != "" {
				s.Assegnate[e.Radice] = n
			}
		}
	}
	return s
}

// Profilo è un utente del PC vecchio.
type Profilo struct {
	Nome string `json:"nome"`
	Quanti
}

// Radice è una cartella che sul PC vecchio stava fuori dai profili.
type Radice struct {
	Radice string `json:"radice"`
	Quanti
	PuoTornare bool `json:"puoTornare"` // dov'era
}

// Lettura è quello che la pagina mostra di una copia prima dell'abbinamento.
type Lettura struct {
	Origine   formato.Origine `json:"origine"`
	Profili   []Profilo       `json:"profili"`
	Radici    []Radice        `json:"radici"`
	Suggerite Scelte          `json:"suggerite"`
	Avvisi    []string        `json:"avvisi"`
}

// Esamina legge una copia e dice di chi sono i suoi file, che cosa stava fuori dai profili e le scelte da proporre.
func Esamina(ctx context.Context, percorso string, amb AmbienteR) (*Lettura, error) {
	c, err := apriCopia(ctx, percorso)
	if err != nil {
		return nil, err
	}
	l := &Lettura{Origine: c.Copia.Origine, Profili: []Profilo{}, Radici: []Radice{}, Suggerite: Suggerisci(c), Avvisi: append([]string{}, c.Avvisi...)}
	for _, p := range c.Profili {
		l.Profili = append(l.Profili, Profilo{Nome: p})
	}
	for _, e := range c.Elementi {
		if e.Escluso != "" {
			continue
		}
		if e.Profilo != "" {
			i := slices.IndexFunc(l.Profili, func(p Profilo) bool { return p.Nome == e.Profilo })
			l.Profili[i].aggiungi(e.Byte)
		}
		if e.Radice == "" {
			continue
		}
		i := slices.IndexFunc(l.Radici, func(r Radice) bool { return r.Radice == e.Radice })
		if i < 0 {
			i = len(l.Radici)
			l.Radici = append(l.Radici, Radice{Radice: e.Radice, PuoTornare: puoTornare(e.Radice, c.Copia, amb)})
		}
		l.Radici[i].aggiungi(e.Byte)
	}
	return l, nil
}

// posto è una cartella nota del PC nuovo, con la destinazione secondo le scelte.
type posto struct {
	dir      string // destinazione, "" se manca una scelta
	manca    string // regola, se manca una scelta
	avviso   string // perché i suoi file vanno in Dati dal PC vecchio senza chiederlo
	oneDrive bool   // la cartella vera sta in OneDrive…
	server   bool   // …o su un server che risponde
}

// abbinatore dice dove va ogni file della copia (§7.2, punti 3, 4 e 5, del progetto).
type abbinatore struct {
	s         Scelte
	d         Destinazioni
	amb       AmbienteR
	dati      string // Dati dal PC vecchio
	posta     string // per i .pst
	note      map[string]posto
	originali map[string]bool   // radici che possono tornare al loro posto, fra quelle chieste
	cartelle  map[string]string // cartella prevista → quella vera (cartella)
	infetti   map[string]bool   // Rel, in minuscolo
}

func nuovoAbbinatore(c *Contenuto, s Scelte, d Destinazioni, amb AmbienteR) *abbinatore {
	a := &abbinatore{s: s, d: d, amb: amb, dati: nelPC(d.Profilo, nomeDati), note: map[string]posto{},
		originali: map[string]bool{}, cartelle: map[string]string{}, infetti: map[string]bool{}}
	for _, f := range s.Infetti {
		if rel, ok := sotto(c.Copia.Percorso, f); ok {
			a.infetti[strings.ToLower(rel)] = true
		}
	}
	risposte := map[string]bool{} // disco o condivisione → risponde
	for _, n := range note {
		a.note[n] = a.cartellaNota(n, risposte)
	}
	a.posta = nelPC(d.Profilo, "File di Outlook (dal PC vecchio)")
	if doc := a.note["Documents"]; !doc.oneDrive && !doc.server && doc.dir == d.Note["Documents"] {
		a.posta = nelPC(doc.dir, "File di Outlook")
	}
	for _, r := range s.InOriginale {
		a.originali[r] = puoTornare(r, c.Copia, amb)
	}
	return a
}

// cartellaNota decide dove vanno i file di una cartella nota: al suo posto, o in Dati dal PC vecchio se sul PC nuovo
// non c'è, se il server non risponde o se l'ha scelto il tecnico. In OneDrive e su un server serve la sua scelta.
func (a *abbinatore) cartellaNota(n string, risposte map[string]bool) posto {
	vera, daParte := a.d.Note[n], nelPC(a.dati, italiane[n])
	if vera == "" {
		return posto{dir: daParte, avviso: fmt.Sprintf(
			"Windows non dice dov'è la cartella %s: i suoi file vanno in «%s».", italiane[n], nomeDati)}
	}
	disco := discoDi(vera)
	if _, chiesto := risposte[disco]; !chiesto {
		risposte[disco] = a.amb.ServerRisponde(disco, attesaServer)
	}
	if !risposte[disco] {
		return posto{dir: daParte, avviso: fmt.Sprintf(
			"La cartella %s è in %s, che non risponde: i suoi file vanno in «%s».", italiane[n], vera, nomeDati)}
	}
	p := posto{dir: vera, oneDrive: a.inOneDrive(vera)}
	scelta, manca := a.s.OneDrive, mancaOneDrive
	if !p.oneDrive {
		u, _ := a.amb.InfoUnita(disco)
		p.server = strings.HasPrefix(vera, `\\`) || u.Tipo == "rete"
		scelta, manca = a.s.Server, mancaServer
	}
	switch {
	case !p.oneDrive && !p.server, scelta == domande[manca]: // «onedrive» e «server»: si rimettono lì
	case scelta == "dati":
		p.dir = daParte
	default:
		p.dir, p.manca = "", manca
	}
	return p
}

// inOneDrive dice se una cartella del PC nuovo sta in OneDrive, che la caricherebbe nel cloud: lo dicono le variabili
// di Windows, o il nome della cartella nel profilo se OneDrive non è ancora partito.
func (a *abbinatore) inOneDrive(p string) bool {
	for _, o := range a.d.OneDrive {
		if _, ok := sotto(o, p); ok {
			return true
		}
	}
	resto, ok := sotto(a.d.Profilo, p)
	return ok && strings.HasPrefix(strings.ToLower(resto), "onedrive")
}

// dove dice la cartella di destinazione di un file e il suo percorso lì dentro, con «/»; oppure la regola che lo esclude.
// Con una regola, dir c'è se il file andrebbe in una cartella precisa.
func (a *abbinatore) dove(e Elemento) (dir, resto, regola string) {
	if e.Profilo != "" && e.Profilo != a.s.Profilo {
		return "", "", regolaAltro
	}
	if a.originali[e.Radice] {
		resto, _ := sotto(e.Radice, e.Origine)
		return e.Radice, resto, ""
	}
	if p, ok := a.note[a.notaDi(e)]; ok {
		return p.dir, e.Resto, p.manca
	}
	switch e.Gruppo {
	case "profilo":
		return a.d.Profilo, e.Resto, ""
	case "pst":
		return a.posta, e.Resto, ""
	case "appdata":
		if !a.s.AppData {
			return "", "", regolaAppData
		}
	case "onedrive":
		if !a.s.VecchiaOneDrive {
			return "", "", regolaOneDrive
		}
		return a.dati, e.Resto, "" // il primo pezzo è il nome della cartella OneDrive
	case "fuori":
		radice := strings.ReplaceAll(e.Radice, `\`, "/") // senza origine: una partizione dell'ISO, o un file messo a mano
		if e.Origine != "" {
			radice = formato.RelNellaCopia(e.Radice)
		}
		return a.dati, unisci(radice, e.Resto, "/"), ""
	}
	return a.dati, unisci(daParte[e.Gruppo], e.Resto, "/"), ""
}

// destino è dove, più le regole che non dipendono dal posto: i file che non tornano mai, i collegamenti e i file nascosti.
func (a *abbinatore) destino(e Elemento) (dir, resto, regola string) {
	dir, resto, regola = a.dove(e)
	if regola != "" && domande[regola] == "" {
		return dir, resto, regola
	}
	nota := a.notaDi(e)
	inNota := nota != "" && dir == a.d.Note[nota] && !strings.Contains(resto, "/")
	switch fissa := EsclusoDalRitorno(e.Rel, e.Byte, inNota); {
	case a.infetti[strings.ToLower(e.Rel)]:
		regola = regolaVirus
	case e.Escluso != "":
		regola = e.Escluso
	case fissa != "":
		regola = fissa
	case e.Attributi&nascostoSistema == nascostoSistema && !a.s.NascostiSistema:
		regola = regolaNascosti
	}
	return dir, resto, regola
}

// cartella è la cartella resto, con «/», dentro dir. Dove sul PC nuovo c'è un collegamento nascosto di Windows prende un
// altro nome: passandoci, i file finirebbero altrove, anche in AppData.
func (a *abbinatore) cartella(dir, resto string) string {
	if resto == "" {
		return dir
	}
	prevista := nelPC(dir, resto)
	if vera, ok := a.cartelle[prevista]; ok {
		return vera
	}
	sopra, nome := path.Split(resto)
	sopra = a.cartella(dir, strings.TrimSuffix(sopra, "/"))
	vera := nelPC(sopra, nome)
	for n := 1; a.amb.Giunzione(vera); n++ {
		vera = nelPC(sopra, NomeDalPCVecchio(nome, n))
	}
	a.cartelle[prevista] = vera
	return vera
}

// puoTornare dice se una cartella copiata da fuori dei profili può tornare dov'era: solo su un disco fisso del PC nuovo,
// diverso da quello della copia, e mai nelle cartelle di Windows e dei programmi, nemmeno passando da un suo collegamento
// nascosto. radice viene dalla copia, che può essere messa ad arte: nomi come «..» non passano.
func puoTornare(radice string, c formato.Copia, amb AmbienteR) bool {
	disco := discoDi(radice)
	resto, _ := sotto(disco, radice)
	if _, storto := correggi(resto); storto || !strings.HasSuffix(disco, `:\`) {
		return false
	}
	u, err := amb.InfoUnita(disco)
	if err != nil || u.Tipo != "fisso" || u.Sistema && resto == "" { // in C:\ solo un amministratore crea file
		return false
	}
	penna, err := amb.InfoUnita(c.Percorso)
	if err != nil || strings.EqualFold(penna.Radice, u.Radice) {
		return false
	}
	for p := resto; p != "."; p = path.Dir(p) {
		if amb.Giunzione(nelPC(disco, p)) {
			return false
		}
	}
	prima, _, _ := strings.Cut(strings.ToLower(resto), "/")
	return !slices.Contains(cartelleDiWindows, prima) && !strings.HasPrefix(prima, "$") && !copia.CartellaDiSistema(prima, true)
}

// cartelleDiWindows sono quelle nella radice del disco, anche con i nomi di Windows XP e di Windows in italiano.
var cartelleDiWindows = []string{"windows", "windows.old", "program files", "program files (x86)", "programdata", "users",
	"recovery", "boot", "efi", "perflogs", "documents and settings", "programmi", "programmi (x86)", "msocache", "inetpub",
	"onedrivetemp"}

// discoDi è la radice del disco («C:\») o la condivisione («\\server\cartella\») di un percorso di Windows.
func discoDi(p string) string {
	if len(p) > 1 && p[1] == ':' {
		return p[:2] + `\`
	}
	if !strings.HasPrefix(p, `\\`) {
		return p
	}
	parti := strings.SplitN(p[2:], `\`, 3)
	return `\\` + strings.Join(parti[:min(2, len(parti))], `\`) + `\`
}

// nelPC unisce a una cartella del PC nuovo un percorso con «/».
func nelPC(dir, resto string) string {
	sep := separatore(dir)
	return unisci(dir, strings.ReplaceAll(resto, "/", sep), sep)
}
