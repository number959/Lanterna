package inventario

import (
	"bytes"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"lanterna/internal/asset"
	"lanterna/internal/xlsx"
)

const (
	fileExcel      = "Inventario.xlsx"
	fileExcelPrima = "Inventario (precedente).xlsx"
)

// ErrExcelAperto: Windows non lascia sostituire un file aperto in Excel.
var ErrExcelAperto = errors.New("Inventario.xlsx o Inventario (precedente).xlsx è aperto in Excel: chiudi Excel e riprova")

var (
	colPostazioni = []string{"Nome postazione", "Stanza", "Utente", "Profili sul PC", "Note", "Nome computer",
		"Dominio o gruppo di lavoro", "Descrizione PC", "Produttore", "Modello", "SKU", "Numero di serie", "UUID",
		"Scheda madre", "Seriale scheda madre", "BIOS", "Processore", "RAM (GB)", "Dischi", "Monitor",
		"Sistema operativo", "Attivazione", "Antivirus", "IP", "MAC", "DHCP o statico", "Gateway", "DNS",
		"Cavo o Wi-Fi", "Stampanti", "Unità di rete", "Cartelle condivise", "Programmi (numero)", "Accesso remoto",
		"Inventariato il"}
	colSeriali      = []string{"Postazione", "Nome computer", "Componente", "Produttore", "Modello", "Numero di serie", "Dettagli"}
	colProgrammi    = []string{"Postazione", "Nome computer", "Programma", "Versione", "Editore", "Installato il", "Per", "Bit"}
	colStampanti    = []string{"Postazione", "Nome computer", "Stampante", "Driver", "Porta", "IP", "Predefinita", "Condivisa", "Nome di condivisione", "Posizione", "Commento"}
	colCondivisioni = []string{"Postazione", "Nome computer", "Tipo", "Nome o lettera", "Percorso", "Descrizione"}
)

// Excel rifà da capo Inventario.xlsx dai file dei PC e da nomi.json; quello di
// prima diventa «Inventario (precedente).xlsx». Dà il percorso del file.
func Excel(dir string) (string, error) {
	mu.Lock()
	defer mu.Unlock()
	if !attivo(dir) {
		return "", ErrNonAttivo
	}
	pcs, n, err := leggiTutti(dir)
	if err != nil {
		return "", err
	}
	var buf bytes.Buffer
	if err := xlsx.Write(&buf, fogli(pcs, n)); err != nil {
		return "", err
	}
	tmp, err := scriviTemp(dir, buf.Bytes())
	if err != nil {
		return "", nonScrivibile(err)
	}
	out := filepath.Join(dir, fileExcel)
	if _, err := os.Stat(out); err == nil {
		if err := rinomina(out, filepath.Join(dir, fileExcelPrima)); err != nil {
			os.Remove(tmp)
			return "", fmt.Errorf("%w (%v)", ErrExcelAperto, senzaPercorso(err))
		}
	}
	if err := rinomina(tmp, out); err != nil {
		os.Remove(tmp)
		return "", nonScrivibile(err)
	}
	return out, nil
}

// fogli prepara i fogli dell'Excel, una riga per PC (Postazioni) o per
// componente, programma, stampante e condivisione.
func fogli(pcs []pc, n tuttiNomi) []xlsx.Sheet {
	post := xlsx.Sheet{Name: "Postazioni", Header: colPostazioni}
	ser := xlsx.Sheet{Name: "Seriali", Header: colSeriali}
	prog := xlsx.Sheet{Name: "Programmi", Header: colProgrammi}
	stam := xlsx.Sheet{Name: "Stampanti", Header: colStampanti}
	cond := xlsx.Sheet{Name: "Condivisioni", Header: colCondivisioni}
	for _, p := range pcs {
		a, v := p.Asset, nomiDi(p, n)
		utente := v.Utente
		if utente == "" {
			utente = a.Utente
		}
		rete := a.Rete
		if rete == nil {
			rete = &asset.Rete{}
		}
		scheda := a.SchedaMadre
		if scheda == nil {
			scheda = &asset.Componente{}
		}
		var dischi, monitor, stampanti, unita, cartelle []string
		for _, d := range a.Dischi {
			dischi = append(dischi, conDettagli(pezzo(d), gb(d.GB), d.Tipo))
		}
		for _, m := range a.Monitor {
			monitor = append(monitor, conDettagli(pezzo(m), anno(m.Anno)))
		}
		for _, s := range a.Stampanti {
			stampanti = append(stampanti, s.Nome)
		}
		for _, u := range a.UnitaRete {
			unita = append(unita, u.Lettera+" "+u.Percorso)
		}
		for _, c := range a.Condivisioni {
			cartelle = append(cartelle, conDettagli(c.Nome, c.Percorso))
		}
		post.Rows = append(post.Rows, []string{v.Nome, v.Stanza, utente, strings.Join(a.Profili, ", "), v.Note,
			a.NomeComputer, dominio(a), a.Descrizione, a.Produttore, a.Modello, a.SKU, a.Seriale, a.UUID,
			pezzo(*scheda), scheda.Seriale, a.BIOS, a.Processore, numero(a.RAMGB), strings.Join(dischi, "; "),
			strings.Join(monitor, "; "), a.Sistema, a.Attivazione, strings.Join(a.Antivirus, ", "),
			strings.Join(rete.IP, ", "), rete.MAC, dhcp(rete.DHCP), strings.Join(rete.Gateway, ", "),
			strings.Join(rete.DNS, ", "), rete.Collegamento, strings.Join(stampanti, "; "), strings.Join(unita, "; "),
			strings.Join(cartelle, "; "), numero(len(a.Programmi)), strings.Join(a.AccessoRemoto, ", "), quando(p.Salvato)})

		riga := func(r ...string) []string { return append([]string{v.Nome, a.NomeComputer}, r...) }
		componente := func(tipo string, c asset.Componente, dettagli ...string) {
			ser.Rows = append(ser.Rows, riga(tipo, c.Produttore, c.Modello, c.Seriale, unisci(", ", dettagli...)))
		}
		componente("PC", asset.Componente{Produttore: a.Produttore, Modello: a.Modello, Seriale: a.Seriale}, prefisso("SKU ", a.SKU))
		if a.SchedaMadre != nil {
			componente("Scheda madre", *a.SchedaMadre)
		}
		for _, m := range a.RAM {
			componente("RAM", m, m.Posizione, gb(m.GB))
		}
		for _, d := range a.Dischi {
			componente("Disco", d, gb(d.GB), d.Tipo)
		}
		for _, m := range a.Monitor {
			componente("Monitor", m, anno(m.Anno))
		}
		for _, x := range a.Programmi {
			prog.Rows = append(prog.Rows, riga(x.Nome, x.Versione, x.Editore, data(x.Installato), x.Per, numero(x.Bit)))
		}
		for _, s := range a.Stampanti {
			stam.Rows = append(stam.Rows, riga(s.Nome, s.Driver, s.Porta, s.IP, siNo(s.Predefinita), siNo(s.Condivisa),
				s.Condivisione, s.Posizione, s.Commento))
		}
		for _, c := range a.Condivisioni {
			cond.Rows = append(cond.Rows, riga("Cartella condivisa", c.Nome, c.Percorso, c.Descrizione))
		}
		for _, u := range a.UnitaRete {
			cond.Rows = append(cond.Rows, riga("Unità di rete", u.Lettera, u.Percorso, ""))
		}
	}
	return []xlsx.Sheet{post, ser, prog, stam, cond}
}

// pezzo: produttore e modello, senza ripetere il produttore già nel modello.
func pezzo(c asset.Componente) string {
	if c.Produttore == "" || strings.HasPrefix(strings.ToLower(c.Modello), strings.ToLower(c.Produttore)) {
		return c.Modello
	}
	return strings.TrimSpace(c.Produttore + " " + c.Modello)
}

// conDettagli: «Samsung SSD 980 (1000 GB, NVMe)».
func conDettagli(s string, dettagli ...string) string {
	if d := unisci(", ", dettagli...); d != "" {
		return strings.TrimSpace(s + " (" + d + ")")
	}
	return s
}

// unisci unisce i testi non vuoti.
func unisci(sep string, s ...string) string {
	var out []string
	for _, x := range s {
		if x != "" {
			out = append(out, x)
		}
	}
	return strings.Join(out, sep)
}

func dominio(a *asset.Asset) string {
	switch {
	case a.Dominio == "":
		return ""
	case a.InDominio:
		return a.Dominio + " (dominio)"
	}
	return a.Dominio + " (gruppo di lavoro)"
}

func dhcp(b *bool) string {
	switch {
	case b == nil:
		return ""
	case *b:
		return "DHCP"
	}
	return "Statico"
}

func siNo(b bool) string {
	if b {
		return "sì"
	}
	return "no"
}

// numero: vuoto per 0, che qui vuol dire «non letto».
func numero(n int) string {
	if n == 0 {
		return ""
	}
	return strconv.Itoa(n)
}

func gb(n int) string {
	if n == 0 {
		return ""
	}
	return strconv.Itoa(n) + " GB"
}

func anno(n int) string { return prefisso("anno ", numero(n)) }

// prefisso mette p davanti a s, se s non è vuoto.
func prefisso(p, s string) string {
	if s == "" {
		return ""
	}
	return p + s
}

// data: da AAAAMMGG, come lo scrive Windows, a GG/MM/AAAA.
func data(s string) string {
	if t, err := time.Parse("20060102", s); err == nil {
		return t.Format("02/01/2006")
	}
	return s
}

// quando: l'ora del salvataggio, con il fuso di quel momento.
func quando(s string) string {
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		return t.Format("02/01/2006 15:04")
	}
	return s
}
