// Package asset legge i dati del PC per l'inventario tecnico: utente collegato,
// numeri di serie, programmi, stampanti e condivisioni.
//
// Questi dati vanno solo nel file del PC dentro la cartella Inventario, accanto
// a Polaris.exe. Mai nello Scan, nel rapporto o nel documento stampabile: per
// questo non stanno nel pacchetto scan e lo script che li legge (AssetScript)
// è separato da pcinfo.PSScript.
package asset

import (
	"maps"
	"regexp"
	"slices"
	"strings"
	"unicode"
)

// Asset è la sezione «asset» del file di un PC nell'inventario.
type Asset struct {
	Utente         string            `json:"utente,omitempty"`  // utente collegato, DOMINIO\nome
	Profili        []string          `json:"profili,omitempty"` // cartelle dei profili sul PC
	NomeComputer   string            `json:"nomeComputer,omitempty"`
	Dominio        string            `json:"dominio,omitempty"` // nome del dominio o del gruppo di lavoro
	InDominio      bool              `json:"inDominio,omitempty"`
	Descrizione    string            `json:"descrizione,omitempty"` // descrizione del PC in Windows
	Produttore     string            `json:"produttore,omitempty"`
	Modello        string            `json:"modello,omitempty"`
	SKU            string            `json:"sku,omitempty"`
	Seriale        string            `json:"seriale,omitempty"` // numero di serie del PC (BIOS)
	UUID           string            `json:"uuid,omitempty"`
	SchedaMadre    *Componente       `json:"schedaMadre,omitempty"`
	BIOS           string            `json:"bios,omitempty"` // versione e data
	Processore     string            `json:"processore,omitempty"`
	RAMGB          int               `json:"ramGB,omitempty"`
	RAM            []Componente      `json:"ram,omitempty"`
	Dischi         []Componente      `json:"dischi,omitempty"`
	Monitor        []Componente      `json:"monitor,omitempty"`
	Sistema        string            `json:"sistema,omitempty"`     // es. Windows 11 Pro 24H2 (build 26100.2605)
	Attivazione    string            `json:"attivazione,omitempty"` // es. Attivato
	Antivirus      []string          `json:"antivirus,omitempty"`
	Rete           *Rete             `json:"rete,omitempty"`
	Stampanti      []Stampante       `json:"stampanti,omitempty"`
	UnitaRete      []UnitaRete       `json:"unitaRete,omitempty"`
	Condivisioni   []Condivisione    `json:"condivisioni,omitempty"`
	Programmi      []Programma       `json:"programmi,omitempty"`
	AccessoRemoto  []string          `json:"accessoRemoto,omitempty"`  // programmi di accesso remoto, riconosciuti dal nome
	Amministratore bool              `json:"amministratore,omitempty"` // letto con i diritti di amministratore
	Errori         map[string]string `json:"errori,omitempty"`         // parte non letta → motivo
}

// Componente è un pezzo con il suo numero di serie: scheda madre, modulo di RAM,
// disco o monitor.
type Componente struct {
	Posizione  string `json:"posizione,omitempty"` // RAM: slot
	Produttore string `json:"produttore,omitempty"`
	Modello    string `json:"modello,omitempty"`
	Seriale    string `json:"seriale,omitempty"`
	GB         int    `json:"gb,omitempty"`
	Tipo       string `json:"tipo,omitempty"` // disco: interfaccia (SCSI, IDE, USB...)
	Anno       int    `json:"anno,omitempty"` // monitor: anno di fabbricazione
}

// Rete è la scheda di rete principale, quella con il gateway.
type Rete struct {
	IP           []string `json:"ip,omitempty"`
	MAC          string   `json:"mac,omitempty"`
	DHCP         *bool    `json:"dhcp,omitempty"`
	Gateway      []string `json:"gateway,omitempty"`
	DNS          []string `json:"dns,omitempty"`
	Collegamento string   `json:"collegamento,omitempty"` // Cavo o Wi-Fi
}

// Stampante è una coda di stampa del PC.
type Stampante struct {
	Nome         string `json:"nome"`
	Driver       string `json:"driver,omitempty"`
	Porta        string `json:"porta,omitempty"`
	IP           string `json:"ip,omitempty"` // indirizzo della porta TCP/IP
	Predefinita  bool   `json:"predefinita,omitempty"`
	Condivisa    bool   `json:"condivisa,omitempty"`
	Condivisione string `json:"condivisione,omitempty"`
	Rete         bool   `json:"rete,omitempty"` // coda di un server di stampa
	Posizione    string `json:"posizione,omitempty"`
	Commento     string `json:"commento,omitempty"`
}

// UnitaRete è un'unità di rete collegata, per esempio Z: → \\server\dati.
type UnitaRete struct {
	Lettera  string `json:"lettera"`
	Percorso string `json:"percorso"`
}

// Condivisione è una cartella condivisa dal PC.
type Condivisione struct {
	Nome        string `json:"nome"`
	Percorso    string `json:"percorso,omitempty"`
	Descrizione string `json:"descrizione,omitempty"`
}

// Programma è un programma installato.
type Programma struct {
	Nome       string `json:"nome"`
	Versione   string `json:"versione,omitempty"`
	Editore    string `json:"editore,omitempty"`
	Installato string `json:"installato,omitempty"` // AAAAMMGG, come lo scrive Windows
	Per        string `json:"per,omitempty"`        // tutti o utente
	Bit        int    `json:"bit,omitempty"`        // 32 o 64
}

// Testo toglie i caratteri di controllo e gli spazi in più.
func Testo(s string) string {
	s = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || r == unicode.ReplacementChar {
			return ' '
		}
		return r
	}, s)
	return strings.Join(strings.Fields(s), " ")
}

var segnaposto = regexp.MustCompile(`(?i)^(to be filled by o\.?e\.?m\.?|default string|system serial number|system product name|system manufacturer|system version|not specified|not applicable|not available|none|n/?a|0+|0123456789|1234567890|x+|\.+|-+)$`)

// Seriale è Testo che lascia vuoti i valori segnaposto dei produttori
// («To be filled by O.E.M.», «Default string», «0»...). Va usato per
// produttori e modelli (per i numeri di serie c'è NumeroDiSerie), non per nomi
// di programmi o percorsi.
func Seriale(s string) string {
	s = Testo(s)
	if segnaposto.MatchString(s) {
		return ""
	}
	return s
}

// Segnaposto dei soli numeri di serie, oltre a quelli di Seriale: «Unknown», per
// esempio, è anche il produttore di molti moduli di RAM, e lì resta.
var serialeFinto = regexp.MustCompile(`(?i)^(unknown|chassis serial number|123456789)$`)

// NumeroDiSerie è Seriale che lascia vuoti anche i segnaposto dei soli numeri
// di serie: due PC con il seriale «Unknown» non sono lo stesso PC.
func NumeroDiSerie(s string) string {
	if s = Seriale(s); serialeFinto.MatchString(s) {
		return ""
	}
	return s
}

var uuidFinto = regexp.MustCompile(`(?i)^[0-]+$|^[f-]+$`)

// UUIDValido dice se l'UUID identifica davvero il PC: non vuoto, non fatto solo
// di 0 o di F, non quello d'esempio di molte schede madri.
func UUIDValido(u string) bool {
	u = Seriale(u)
	return u != "" && !uuidFinto.MatchString(u) && !strings.EqualFold(u, "03000200-0400-0500-0006-000700080009")
}

// Chiave sceglie l'identità del PC nell'inventario: UUID valido, altrimenti
// seriale del BIOS, altrimenti MAC della scheda principale. Vuota se non c'è
// nessuno dei tre.
func Chiave(a *Asset) string {
	if a == nil {
		return ""
	}
	if UUIDValido(a.UUID) {
		return "uuid:" + strings.ToUpper(Seriale(a.UUID))
	}
	if s := NumeroDiSerie(a.Seriale); s != "" {
		return "seriale:" + s
	}
	if a.Rete != nil {
		if m := Seriale(a.Rete.MAC); m != "" {
			return "mac:" + strings.ToUpper(m)
		}
	}
	return ""
}

// UnisciMancanti riempie le parti che la lettura nuova non ha letto (le chiavi
// di nuovo.Errori, una per ogni try/catch di AssetScript) con quelle del PC
// già salvato, se lui le aveva lette: un errore passeggero non cancella
// seriale, UUID o programmi. Le parti copiate escono da nuovo.Errori e la
// funzione le dà in ordine. Il tipo di collegamento vale solo per la stessa
// scheda di rete, l'IP solo per la stessa coda sulla stessa porta: se non si
// ritrovano, la parte resta in errore. Cambia solo i campi di nuovo, non le
// mappe, gli elenchi e le strutture a cui punta: chi passa una copia
// (c := *a) lascia intatta la lettura a.
func UnisciMancanti(nuovo, vecchio *Asset) []string {
	if nuovo == nil || vecchio == nil {
		return nil
	}
	n, v := nuovo, vecchio
	errori := maps.Clone(n.Errori)
	var copiate []string
	// Ordine fisso: rete e stampanti prima del collegamento e degli IP, che
	// guardano la scheda e le code dopo la copia. Le chiavi sconosciute restano.
	for _, k := range []string{"computer", "uuid", "bios", "schedaMadre", "processore", "ram", "dischi", "monitor",
		"sistema", "versione", "antivirus", "rete", "collegamento", "stampanti", "ipStampanti", "condivisioni",
		"unitaRete", "profili", "programmi", "attivazione"} {
		if _, manca := n.Errori[k]; !manca {
			continue
		}
		if _, perso := v.Errori[k]; perso {
			continue
		}
		switch k {
		case "computer":
			n.Utente, n.Dominio, n.InDominio, n.Produttore, n.Modello, n.SKU = v.Utente, v.Dominio, v.InDominio, v.Produttore, v.Modello, v.SKU
		case "uuid":
			n.UUID = v.UUID
		case "bios":
			n.Seriale, n.BIOS = v.Seriale, v.BIOS
		case "schedaMadre":
			n.SchedaMadre = v.SchedaMadre
		case "processore":
			n.Processore = v.Processore
		case "ram":
			n.RAM, n.RAMGB = v.RAM, v.RAMGB
		case "dischi":
			n.Dischi = v.Dischi
		case "monitor":
			n.Monitor = v.Monitor
		case "sistema":
			n.Sistema, n.Descrizione = v.Sistema, v.Descrizione
		case "versione": // la descrizione viene da Win32_OperatingSystem, cioè da «sistema»
			n.Sistema = v.Sistema
		case "antivirus":
			n.Antivirus = v.Antivirus
		case "collegamento":
			if n.Rete == nil || v.Rete == nil || n.Rete.MAC == "" || !strings.EqualFold(n.Rete.MAC, v.Rete.MAC) {
				continue // scheda mancante in una delle due letture, o diversa (MAC)
			}
			r := *n.Rete
			r.Collegamento = v.Rete.Collegamento
			n.Rete = &r
		case "rete":
			n.Rete = v.Rete
		case "stampanti":
			n.Stampanti = v.Stampanti
		case "ipStampanti":
			// L'IP è quello della porta: vale per la stessa coda sulla stessa porta.
			// Una coda con porta che il PC salvato non aveva lascia la parte in errore.
			n.Stampanti = slices.Clone(n.Stampanti)
			tutte := true
			for i, s := range n.Stampanti {
				j := slices.IndexFunc(v.Stampanti, func(w Stampante) bool {
					return strings.EqualFold(s.Nome, w.Nome) && strings.EqualFold(s.Porta, w.Porta)
				})
				if j >= 0 {
					n.Stampanti[i].IP = v.Stampanti[j].IP
				}
				tutte = tutte && (j >= 0 || s.Porta == "")
			}
			if !tutte {
				continue
			}
		case "condivisioni":
			n.Condivisioni = v.Condivisioni
		case "unitaRete":
			n.UnitaRete = v.UnitaRete
		case "profili":
			n.Profili = v.Profili
		case "programmi":
			n.Programmi, n.AccessoRemoto = v.Programmi, v.AccessoRemoto
		case "attivazione":
			n.Attivazione = v.Attivazione
		}
		delete(errori, k)
		copiate = append(copiate, k)
	}
	n.Errori = errori
	slices.Sort(copiate)
	return copiate
}
