package inventario

import (
	"encoding/json"
	"errors"
)

// errSenzaMotore: il server non ha potuto caricare il motore di analisi.
var errSenzaMotore = errors.New("motore di analisi non disponibile")

// Motore è la parte del motore TypeScript che serve all'inventario
// (*engine.Engine). Il server la passa al pacchetto; i test usano un motore
// finto. I nomi JSON dei tipi qui sotto sono quelli di core/src/engine/inventario.ts.
type Motore interface {
	// Riassunto dà {"riassunto": Riassunto, "html": documento stampabile} di
	// un'analisi; generato ha il formato di report --html.
	Riassunto(scanJSON []byte, versione, generato string) ([]byte, error)
	// Rete dà l'EsitoRete di un IngressoRete.
	Rete(ingresso []byte) ([]byte, error)
}

// Riassunto è il riassunto di un PC (spec 6.10). Un campo senza dati vale «—».
type Riassunto struct {
	Voto         string     `json:"voto"` // "72 su 100, discreta"
	Frase        string     `json:"frase"`
	Problemi     []Problema `json:"problemi"`
	SchedaVideo  string     `json:"schedaVideo"`
	SaluteDischi string     `json:"saluteDischi"`
	Spazio       string     `json:"spazio"`
	BitLocker    string     `json:"bitlocker"`
	TPM          string     `json:"tpm"`
	SecureBoot   string     `json:"secureBoot"`
	Windows11    string     `json:"windows11"` // «—» su Windows Server
}

// Problema è un risultato dell'analisi con gravità «Critico» o «Attenzione».
type Problema struct {
	Gravita  string `json:"gravita"`
	Area     string `json:"area"`
	Problema string `json:"problema"`
	CosaFare string `json:"cosaFare"`
}

// IngressoRete sono i PC salvati, le scansioni salvate e, prima dell'OK, la
// scansione nuova.
type IngressoRete struct {
	PC        []PCRete    `json:"pc"`
	Scansioni []Scansione `json:"scansioni"`
	Nuova     *Scansione  `json:"nuova,omitempty"`
}

// PCRete è un PC salvato con l'identità di rete della sua analisi.
type PCRete struct {
	ID           string   `json:"id"`
	Nome         string   `json:"nome"`
	Stanza       string   `json:"stanza"`
	NomeComputer string   `json:"nomeComputer"`
	MAC          []string `json:"mac"`
	IPv4         []string `json:"ipv4"` // in CIDR
}

// Scansione è una scansione di rete: Inventory è infra.inventory della Scan.
type Scansione struct {
	File         string          `json:"file,omitempty"`
	Salvato      string          `json:"salvato"`
	NomeComputer string          `json:"nomeComputer"`
	Inventory    json.RawMessage `json:"inventory"`
}

// EsitoRete è la rete dell'inventario calcolata dal motore. Scan (null senza
// scansioni) e Opzioni sono per la mappa della pagina; Anteprima c'è solo con
// la scansione nuova.
type EsitoRete struct {
	Dispositivi  []Dispositivo          `json:"dispositivi"`
	Postazioni   map[string]VistoInRete `json:"postazioni"` // per id del PC
	Collegamenti []Collegamento         `json:"collegamenti"`
	Mappa        Mappa                  `json:"mappa"`
	Scan         json.RawMessage        `json:"scan"`
	Opzioni      json.RawMessage        `json:"opzioni"`
	Reti         []string               `json:"reti"`
	Anteprima    *Anteprima             `json:"anteprima,omitempty"`
}

// Dispositivo è una riga del foglio dei dispositivi di rete.
type Dispositivo struct {
	Nome           string `json:"nome"`
	Tipo           string `json:"tipo"`
	IP             string `json:"ip"`
	MAC            string `json:"mac"`
	MACCasuale     bool   `json:"macCasuale"`
	Produttore     string `json:"produttore"`
	DNS            string `json:"dns"`
	NetBIOS        string `json:"netbios"`
	Servizi        string `json:"servizi"`
	Postazione     string `json:"postazione"`
	Stanza         string `json:"stanza"`
	RiconosciutoDa string `json:"riconosciutoDa"` // "", "MAC", "IP" o "nome"
	Rete           string `json:"rete"`
	VistoDa        string `json:"vistoDa"`
	UltimaVolta    string `json:"ultimaVolta"`
}

// VistoInRete è lo stato di un PC salvato nelle scansioni.
type VistoInRete struct {
	Stato string `json:"stato"` // "visto", "non visto" o "non controllato"
	IP    string `json:"ip"`
	MAC   string `json:"mac"`
	Come  string `json:"come"`
}

// Collegamento è una riga del foglio Rete.
type Collegamento struct {
	Da   string `json:"da"`
	A    string `json:"a"`
	Tipo string `json:"tipo"`
	Zona string `json:"zona"`
	IP   string `json:"ip"`
}

// Mappa è la mappa da disegnare nell'Excel, con coordinate intere.
type Mappa struct {
	Larghezza int          `json:"larghezza"`
	Altezza   int          `json:"altezza"`
	Zone      []ZonaMappa  `json:"zone"`
	Nodi      []NodoMappa  `json:"nodi"`
	Linee     []LineaMappa `json:"linee"`
}

// ZonaMappa è una zona: X e Y sono l'angolo in alto a sinistra.
type ZonaMappa struct {
	ID   string `json:"id"`
	Nome string `json:"nome"`
	X    int    `json:"x"`
	Y    int    `json:"y"`
	W    int    `json:"w"`
	H    int    `json:"h"`
}

// NodoMappa è un dispositivo: X e Y sono il centro.
type NodoMappa struct {
	ID   string `json:"id"`
	Nome string `json:"nome"`
	IP   string `json:"ip"`
	Tipo string `json:"tipo"`
	X    int    `json:"x"`
	Y    int    `json:"y"`
}

// LineaMappa unisce due id di zone o nodi.
type LineaMappa struct {
	Da string `json:"da"`
	A  string `json:"a"`
}

// Anteprima è il riepilogo di una scansione nuova, prima dell'OK.
type Anteprima struct {
	Dispositivi  int      `json:"dispositivi"`
	Gia          int      `json:"gia"`
	Nuovi        int      `json:"nuovi"`
	Abbinati     int      `json:"abbinati"`
	PCNonSalvati []NomeIP `json:"pcNonSalvati"`
	PCNonVisti   []string `json:"pcNonVisti"`
}

// NomeIP è un PC trovato in rete ma non salvato.
type NomeIP struct {
	Nome string `json:"nome"`
	IP   string `json:"ip"`
}
