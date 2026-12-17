package asset

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/netip"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
)

// grezzo è l'uscita di AssetScript. I nomi dei campi sono le chiavi dello
// script: encoding/json non distingue maiuscole e minuscole.
type grezzo struct {
	Nome, Sessione, UUID, CPU, Versione, UBR testo
	CS                                       struct {
		Utente, Dominio, Gruppo, Produttore, Modello, SKU testo
		InDominio                                         vero
	}
	BIOS   struct{ Seriale, Versione, Rilascio testo }
	Scheda struct{ Produttore, Modello, Seriale testo }
	SO     struct{ Nome, Descrizione, Build testo }
	RAM    lista[struct {
		Slot, Produttore, Modello, Seriale testo
		Byte                               numero
	}]
	Dischi lista[struct {
		Modello, Seriale, Tipo testo
		Byte                   numero
	}]
	Monitor lista[struct {
		Produttore, Nome, Codice, Seriale lista[numero]
		Anno                              numero
	}]
	Rete *struct {
		IP, Gateway, DNS lista[testo]
		MAC, Media       testo
		DHCP             *vero
	}
	Stampanti lista[struct {
		Nome, Driver, Porta, Condivisione, Posizione, Commento testo
		Predefinita, Condivisa, Rete                           vero
	}]
	Porte        lista[struct{ Nome, IP testo }]
	Condivisioni lista[struct {
		Nome, Percorso, Descrizione testo
		Righe                       lista[testo] // dal registro: Path=..., Remark=..., Type=...
	}]
	Unita              lista[struct{ Lettera, Percorso testo }]
	Antivirus, Profili lista[testo]
	Programmi          lista[struct {
		Nome, Versione, Editore, Installato, Padre, Tipo, Per testo
		Sistema, Bit                                          numero
	}]
	Attivazione lista[numero] // LicenseStatus; nil se non letta
	Errori      map[string]testo
}

// testo è un testo dello script. Numeri e valori logici valgono come sono
// scritti; null, elenchi e oggetti valgono testo vuoto.
type testo string

func (t *testo) UnmarshalJSON(b []byte) error {
	switch b[0] {
	case '"':
		return json.Unmarshal(b, (*string)(t))
	case 'n', '[', '{':
		*t = ""
	default:
		*t = testo(b)
	}
	return nil
}

func (t testo) pulito() string        { return Testo(string(t)) }
func (t testo) seriale() string       { return Seriale(string(t)) }
func (t testo) numeroDiSerie() string { return NumeroDiSerie(string(t)) }

// numero è un numero dello script, anche scritto come testo. Quello che non è
// un numero vale zero.
type numero float64

func (n *numero) UnmarshalJSON(b []byte) error {
	f, err := strconv.ParseFloat(strings.TrimSpace(strings.Trim(string(b), `"`)), 64)
	if err != nil || math.IsNaN(f) || math.IsInf(f, 0) {
		f = 0
	}
	*n = numero(f)
	return nil
}

// vero è un valore logico dello script: true, oppure 1 o "True".
type vero bool

func (v *vero) UnmarshalJSON(b []byte) error {
	s := strings.ToLower(strings.Trim(string(b), `"`))
	*v = s == "true" || s == "1"
	return nil
}

// lista è un elenco dello script. ConvertTo-Json di Windows PowerShell può
// scrivere un elenco di un solo elemento come l'elemento stesso: si accetta
// anche così. null è nil, [] un elenco vuoto ma non nil. Un elemento del tipo
// sbagliato resta vuoto, e chi legge lo salta.
type lista[T any] []T

func (l *lista[T]) UnmarshalJSON(b []byte) error {
	switch b[0] {
	case 'n':
		*l = nil
	case '[':
		s := []T{}
		_ = json.Unmarshal(b, &s)
		*l = s
	default:
		var x T
		_ = json.Unmarshal(b, &x)
		*l = lista[T]{x}
	}
	return nil
}

// Parse legge l'uscita di AssetScript: toglie caratteri di controllo e valori
// segnaposto, calcola i GB, decodifica i testi dei monitor, unisce stampanti e
// porte, toglie componenti di sistema e aggiornamenti dai programmi e
// riconosce quelli di accesso remoto. Dà errore se l'uscita non è un oggetto
// JSON con il nome del computer.
func Parse(out []byte) (*Asset, error) {
	i := bytes.IndexByte(out, '{')
	if i < 0 {
		return nil, errors.New("nessun dato in uscita")
	}
	var g grezzo
	if err := json.NewDecoder(bytes.NewReader(out[i:])).Decode(&g); err != nil {
		// Un campo del tipo sbagliato resta vuoto: si tiene il resto.
		var te *json.UnmarshalTypeError
		if !errors.As(err, &te) {
			return nil, fmt.Errorf("uscita non valida: %w", err)
		}
	}
	a := &Asset{
		NomeComputer: g.Nome.pulito(),
		Utente:       g.CS.Utente.pulito(),
		Dominio:      g.CS.Dominio.pulito(),
		InDominio:    bool(g.CS.InDominio),
		Descrizione:  g.SO.Descrizione.pulito(),
		Produttore:   g.CS.Produttore.seriale(),
		Modello:      g.CS.Modello.seriale(),
		SKU:          g.CS.SKU.seriale(),
		Seriale:      g.BIOS.Seriale.numeroDiSerie(),
		BIOS:         bios(g.BIOS.Versione, g.BIOS.Rilascio),
		Processore:   g.CPU.pulito(),
		Sistema:      sistema(&g),
		Attivazione:  attivazione(g.Attivazione),
	}
	if a.NomeComputer == "" {
		return nil, errors.New("uscita senza il nome del computer")
	}
	if a.Utente == "" {
		a.Utente = strings.Trim(g.Sessione.pulito(), `\`) // DOMINIO\nome, anche con una parte vuota
	}
	if gr := g.CS.Gruppo.pulito(); !a.InDominio && gr != "" {
		a.Dominio = gr
	}
	if UUIDValido(string(g.UUID)) {
		a.UUID = g.UUID.seriale()
	}
	if m := (Componente{Produttore: g.Scheda.Produttore.seriale(), Modello: g.Scheda.Modello.seriale(), Seriale: g.Scheda.Seriale.numeroDiSerie()}); m != (Componente{}) {
		a.SchedaMadre = &m
	}

	var ram numero
	for _, m := range g.RAM {
		ram += max(m.Byte, 0)
		c := Componente{Posizione: m.Slot.pulito(), Produttore: m.Produttore.seriale(), Modello: m.Modello.seriale(), Seriale: m.Seriale.numeroDiSerie(), GB: gb(m.Byte, 1<<30)}
		if c != (Componente{}) {
			a.RAM = append(a.RAM, c)
		}
	}
	a.RAMGB = gb(ram, 1<<30)
	for _, d := range g.Dischi {
		// GB da 10⁹ byte, come per i dischi nel resto di Polaris.
		c := Componente{Modello: d.Modello.seriale(), Seriale: d.Seriale.numeroDiSerie(), GB: gb(d.Byte, 1e9), Tipo: d.Tipo.pulito()}
		// I dischi USB non contano, come in scripts/inventario-veloce: tra
		// loro c'è la penna da cui gira Polaris, uguale su ogni PC.
		if c != (Componente{}) && !strings.EqualFold(c.Tipo, "USB") {
			a.Dischi = append(a.Dischi, c)
		}
	}
	for _, m := range g.Monitor {
		c := Componente{Produttore: Seriale(caratteri(m.Produttore)), Modello: Seriale(caratteri(m.Nome)), Seriale: NumeroDiSerie(caratteri(m.Seriale)), Anno: int(m.Anno)}
		if c.Modello == "" {
			c.Modello = Seriale(caratteri(m.Codice)) // pannelli dei portatili: spesso senza nome
		}
		if c != (Componente{}) {
			a.Monitor = append(a.Monitor, c)
		}
	}
	for _, s := range g.Antivirus {
		a.Antivirus = aggiungi(a.Antivirus, s.pulito())
	}

	if r := g.Rete; r != nil {
		n := &Rete{IP: ipv4(r.IP), MAC: r.MAC.pulito(), Gateway: ipv4(r.Gateway)}
		for _, s := range r.DNS {
			n.DNS = aggiungi(n.DNS, s.pulito())
		}
		if r.DHCP != nil {
			d := bool(*r.DHCP)
			n.DHCP = &d
		}
		switch m := r.Media.pulito(); {
		case strings.Contains(m, "802.11"):
			n.Collegamento = "Wi-Fi"
		case strings.Contains(m, "802.3"):
			n.Collegamento = "Cavo"
		}
		a.Rete = n
	}

	ipPorta := map[string]string{}
	for _, p := range g.Porte {
		if ip := p.IP.pulito(); ip != "" {
			ipPorta[strings.ToLower(p.Nome.pulito())] = ip
		}
	}
	for _, s := range g.Stampanti {
		st := Stampante{Nome: s.Nome.pulito(), Driver: s.Driver.pulito(), Porta: s.Porta.pulito(), Predefinita: bool(s.Predefinita),
			Condivisa: bool(s.Condivisa), Condivisione: s.Condivisione.pulito(), Rete: bool(s.Rete), Posizione: s.Posizione.pulito(), Commento: s.Commento.pulito()}
		if st.Nome == "" || stampanteVirtuale.MatchString(st.Nome) {
			continue
		}
		st.IP = ipPorta[strings.ToLower(st.Porta)]
		a.Stampanti = append(a.Stampanti, st)
	}

	for _, c := range g.Condivisioni {
		s := Condivisione{Nome: c.Nome.pulito(), Percorso: c.Percorso.pulito(), Descrizione: c.Descrizione.pulito()}
		tipo := ""
		for _, r := range c.Righe {
			k, v, _ := strings.Cut(string(r), "=")
			switch strings.ToLower(strings.TrimSpace(k)) {
			case "path":
				s.Percorso = Testo(v)
			case "remark":
				s.Descrizione = Testo(v)
			case "type":
				tipo = strings.TrimSpace(v)
			}
		}
		// Come Win32_Share con Type=0: solo le cartelle, non le stampanti.
		if s.Nome != "" && (tipo == "" || tipo == "0") {
			a.Condivisioni = append(a.Condivisioni, s)
		}
	}
	for _, u := range g.Unita {
		if l, p := u.Lettera.pulito(), u.Percorso.pulito(); l != "" || p != "" {
			a.UnitaRete = append(a.UnitaRete, UnitaRete{Lettera: l, Percorso: p})
		}
	}
	for _, p := range g.Profili {
		s := p.pulito()
		a.Profili = aggiungi(a.Profili, s[strings.LastIndexAny(s, `\/`)+1:]) // la cartella, cioè il nome
	}

	visti := map[string]bool{}
	for _, p := range g.Programmi {
		pr := Programma{Nome: p.Nome.pulito(), Versione: p.Versione.pulito(), Editore: p.Editore.pulito(), Installato: p.Installato.pulito(), Per: p.Per.pulito(), Bit: int(p.Bit)}
		if pr.Nome == "" {
			continue
		}
		// Anche i programmi nascosti: alcuni agenti di accesso remoto si
		// registrano come componenti di sistema.
		for _, r := range accessoRemoto {
			if r.re.MatchString(pr.Nome) {
				a.AccessoRemoto = aggiungi(a.AccessoRemoto, r.nome)
			}
		}
		// Esclusi componenti di sistema e aggiornamenti, come nello script
		// inventario-veloce; nome e versione ripetuti si contano una volta.
		chiave := strings.ToLower(pr.Nome) + "\x00" + pr.Versione
		if p.Sistema == 1 || p.Padre.pulito() != "" || aggiornamento.MatchString(p.Tipo.pulito()) || visti[chiave] {
			continue
		}
		visti[chiave] = true
		a.Programmi = append(a.Programmi, pr)
	}
	slices.SortStableFunc(a.Programmi, func(x, y Programma) int {
		return strings.Compare(strings.ToLower(x.Nome), strings.ToLower(y.Nome))
	})

	for k, v := range g.Errori {
		if s := v.pulito(); s != "" {
			if a.Errori == nil {
				a.Errori = map[string]string{}
			}
			a.Errori[k] = s
		}
	}
	return a, nil
}

// gb converte i byte in GB arrotondati; unita è 1e9 o 1<<30.
func gb(b numero, unita float64) int {
	return int(math.Round(float64(max(b, 0)) / unita))
}

// caratteri decodifica un testo di WmiMonitorID: codici di caratteri (UINT16)
// seguiti da zeri.
func caratteri(codici lista[numero]) string {
	var s strings.Builder
	for _, c := range codici {
		if c <= 0 || c > unicode.MaxRune {
			break
		}
		s.WriteRune(rune(c))
	}
	return s.String()
}

// aggiungi accoda s se non è vuoto e non c'è già.
func aggiungi(l []string, s string) []string {
	if s == "" || slices.Contains(l, s) {
		return l
	}
	return append(l, s)
}

// ipv4 tiene solo gli indirizzi IPv4, come lo script inventario-veloce.
func ipv4(l lista[testo]) []string {
	var out []string
	for _, s := range l {
		if ip, err := netip.ParseAddr(s.pulito()); err == nil && ip.Is4() {
			out = aggiungi(out, ip.String())
		}
	}
	return out
}

// sistema compone nome, versione e build, es. «Windows 11 Pro 24H2 (build
// 26100.2605)».
func sistema(g *grezzo) string {
	s := strings.TrimPrefix(g.SO.Nome.pulito(), "Microsoft ")
	if v := g.Versione.pulito(); v != "" {
		s += " " + v
	}
	if b := g.SO.Build.pulito(); b != "" {
		if u := g.UBR.pulito(); u != "" {
			b += "." + u
		}
		s += " (build " + b + ")"
	}
	return strings.TrimSpace(s)
}

// bios unisce versione e data di rilascio, che lo script scrive come
// AAAA-MM-GG e qui diventa GG/MM/AAAA.
func bios(versione, rilascio testo) string {
	d := rilascio.pulito()
	if t, err := time.Parse("2006-01-02", d); err == nil {
		d = t.Format("02/01/2006")
	}
	return strings.TrimSpace(versione.pulito() + " " + d)
}

// statiLicenza descrive LicenseStatus di SoftwareLicensingProduct (0-6).
var statiLicenza = []string{
	"Non attivato",
	"Attivato",
	"Non attivato: periodo di prova iniziale",
	"Da riattivare: hardware cambiato",
	"Copia non originale: periodo di tolleranza",
	"Non attivato: Windows mostra gli avvisi",
	"Non attivato: periodo di tolleranza esteso",
}

// attivazione descrive lo stato di attivazione di Windows. Con più licenze
// (per esempio quella degli aggiornamenti estesi) basta che una sia attiva.
func attivazione(stati lista[numero]) string {
	switch {
	case stati == nil:
		return ""
	case len(stati) == 0:
		return "Nessuna licenza di Windows trovata"
	case slices.Contains(stati, 1):
		return statiLicenza[1]
	}
	if s := int(stati[0]); s >= 0 && s < len(statiLicenza) {
		return statiLicenza[s]
	}
	return fmt.Sprintf("Stato sconosciuto (%v)", float64(stati[0]))
}

// Stampanti virtuali, escluse come nello script inventario-veloce.
var stampanteVirtuale = regexp.MustCompile(`(?i)PDF|XPS|OneNote|Fax`)

// Tipi di voce Uninstall che sono aggiornamenti, non programmi.
var aggiornamento = regexp.MustCompile(`(?i)update|hotfix`)

// accessoRemoto riconosce dal nome i programmi di accesso remoto (colonna
// «Accesso remoto» dell'Excel).
var accessoRemoto = []struct {
	nome string
	re   *regexp.Regexp
}{
	{"AnyDesk", regexp.MustCompile(`(?i)anydesk`)},
	{"TeamViewer", regexp.MustCompile(`(?i)teamviewer`)},
	{"RustDesk", regexp.MustCompile(`(?i)rustdesk`)},
	{"Chrome Remote Desktop", regexp.MustCompile(`(?i)chrome remote desktop`)},
	{"Splashtop", regexp.MustCompile(`(?i)splashtop`)},
	{"UltraVNC", regexp.MustCompile(`(?i)ultravnc`)},
	{"TightVNC", regexp.MustCompile(`(?i)tightvnc`)},
	{"RealVNC", regexp.MustCompile(`(?i)realvnc|\bvnc server`)},
	{"LogMeIn", regexp.MustCompile(`(?i)logmein`)},
	{"ScreenConnect", regexp.MustCompile(`(?i)screenconnect|connectwise control`)},
	{"GoTo", regexp.MustCompile(`(?i)\bgoto`)},
	{"Supremo", regexp.MustCompile(`(?i)\bsupremo\b`)},
	{"Ammyy", regexp.MustCompile(`(?i)ammyy`)},
	{"NoMachine", regexp.MustCompile(`(?i)nomachine`)},
	{"Parsec", regexp.MustCompile(`(?i)\bparsec\b`)},
	{"Zoho Assist", regexp.MustCompile(`(?i)zoho ?assist`)},
	{"RemotePC", regexp.MustCompile(`(?i)remotepc`)},
	{"DWService", regexp.MustCompile(`(?i)dwservice|dwagent`)},
	{"MeshCentral", regexp.MustCompile(`(?i)meshcentral|mesh ?agent`)},
	{"Atera", regexp.MustCompile(`(?i)\batera`)},
	{"NinjaOne", regexp.MustCompile(`(?i)ninjaone|ninjarmm`)},
	{"Datto", regexp.MustCompile(`(?i)\bdatto`)},
}
