// Package asset legge i dati del PC per l'inventario tecnico: utente collegato,
// numeri di serie, programmi, stampanti e condivisioni.
//
// Questi dati vanno solo nel file del PC dentro la cartella Inventario, accanto
// a Polaris.exe. Mai nello Scan, nel rapporto o nel documento stampabile: per
// questo non stanno nel pacchetto scan e lo script che li legge (AssetScript)
// è separato da pcinfo.PSScript.
package asset

import (
	"regexp"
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
// («To be filled by O.E.M.», «Default string», «0»...). Va usato per numeri di
// serie, produttori e modelli, non per nomi di programmi o percorsi.
func Seriale(s string) string {
	s = Testo(s)
	if segnaposto.MatchString(s) {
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
	if s := Seriale(a.Seriale); s != "" {
		return "seriale:" + s
	}
	if a.Rete != nil {
		if m := Seriale(a.Rete.MAC); m != "" {
			return "mac:" + strings.ToUpper(m)
		}
	}
	return ""
}
