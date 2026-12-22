package copia

import (
	"bytes"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"lanterna/internal/trasferimento/formato"
)

const (
	formatoOra = "2006-01-02 15:04:05"
	riga20     = "--------------------"

	primaDiStaccare = "Prima di staccare l'unità: chiudi Polaris e usa «Rimozione sicura dell'hardware» di Windows."
	nonDatiUtente   = "Non sono dati dell'utente e Windows li tiene sempre bloccati: copiarli non servirebbe."
)

// foglio compone un rapporto di testo con righe CRLF. Nessuna riga, tranne le tre chiave, può sembrare al launcher
// una riga chiave: un nome di file con un a capo dentro resta su una riga sola.
type foglio struct{ strings.Builder }

var senzaACapo = strings.NewReplacer("\r\n", " ", "\r", " ", "\n", " ")

func (f *foglio) riga(modello string, a ...any) {
	f.WriteString(formato.RigaSicura(senzaACapo.Replace(fmt.Sprintf(modello, a...))) + "\r\n")
}

// chiave scrive una delle tre righe che leggono il launcher e SalvaDati.iso (§3.3 di salvadati.md).
func (f *foglio) chiave(nome, valore string) {
	f.WriteString(nome + " " + senzaACapo.Replace(valore) + "\r\n")
}

func (f *foglio) titolo(amb Ambiente) {
	t := "STARNET Polaris " + amb.Versione + " - Rapporto della copia"
	f.riga("%s", t)
	f.riga("%s", strings.Repeat("=", utf8.RuneCountInString(t)))
	f.riga("")
}

func (f *foglio) sezione(nome string) {
	f.riga("")
	f.riga("%s", nome)
}

// dati è il testo con la marca UTF-8, come i rapporti del vecchio Vega.
func (f *foglio) dati() []byte { return []byte("\uFEFF" + f.String()) }

// rapportoProvvisorio è il rapporto scritto prima di copiare (§14.6 di motore.md): se la copia si ferma a metà resta
// questo, e il launcher la dice «Non terminata».
func rapportoProvvisorio(amb Ambiente, inizio time.Time) []byte {
	f := &foglio{}
	f.titolo(amb)
	f.chiave("Esito:", "IN CORSO (la copia non è ancora terminata: se leggi questo a copia ferma, è stata interrotta)")
	f.chiave("PC di origine:", amb.PC)
	f.riga("Inizio: %s", inizio.Format(formatoOra))
	f.riga("")
	f.riga("Per completarla: apri Polaris, pagina «Trasferimento dati», scegli questa unità e «Aggiorna la copia esistente».")
	return f.dati()
}

// testoRapporto è Rapporto_SalvaDati.txt (§14.1 di motore.md). conCSV dice se c'è Elenco_problemi.csv.
func testoRapporto(s *riepilogo, conCSV bool) []byte {
	f := &foglio{}
	p, res := s.p, s.res
	f.titolo(s.amb)
	f.chiave("Esito:", s.esito.Testo)
	f.chiave("PC di origine:", s.amb.PC)
	f.riga("Utente: %s (amministratore: %s)", s.amb.Utente, siNo(s.amb.Amministratore))
	f.riga("Inizio: %s   Fine: %s   Tempo di lavoro: %s", res.Inizio.Format(formatoOra), res.Fine.Format(formatoOra),
		formato.Durata(res.Fine.Sub(res.Inizio)))
	f.riga("Destinazione: %s  (%s)", p.Cartella, s.unita())
	f.riga("Verifica: %s", s.verifica())
	f.chiave("TOTALE:", s.totale())
	if res.Velocita > 0 {
		f.riga("Velocità media: %s/s", formato.Dimensione(res.Velocita))
	}
	if s.r.Tentativo > 1 {
		f.riga("Tentativi: %d (questo rapporto descrive lo stato dopo l'ultimo «Riprova»)", s.r.Tentativo)
	}

	f.sezione("CARTELLE SCELTE")
	for _, c := range s.scelte() {
		f.riga("  %s", c)
	}

	f.sezione("CONTROLLO DEI CONTI")
	for _, c := range s.conti() {
		voce := "  " + c.voce + " "
		if c.dentro {
			voce = "    " + c.voce + " "
		}
		voce += strings.Repeat(".", max(3, 46-utf8.RuneCountInString(voce))) + " " + formato.Numero(c.n)
		if c.byte >= 0 {
			voce += "  (" + formato.Dimensione(c.byte) + ")"
		}
		f.riga("%s", voce)
	}
	if b, ok := s.bilancio(); ok {
		f.riga("  I conti tornano: %s.", b)
	} else {
		f.riga("  ATTENZIONE, i conti non tornano: %s.", b)
	}

	if len(s.esito.Gruppi) == 0 {
		f.sezione("PROBLEMI")
		f.riga("  Nessuno.")
	} else {
		f.sezione("PROBLEMI E COSA FARE")
		f.riga(riga20)
	}
	rimando := rimandoCSV(conCSV)
	for i, g := range s.esito.Gruppi {
		avviso := ""
		if g.Causa.Gravita == "avviso" {
			avviso = " [avviso: i file sono nella copia]"
		}
		f.riga("%d. %s - %s (%s)%s", i+1, g.Causa.Titolo, g.quantita(), formato.Dimensione(g.Byte), avviso)
		f.riga("   Perché: %s", g.Causa.Perche)
		f.riga("   Cosa fare:")
		for k, passo := range g.Causa.Passi {
			f.riga("     %d) %s", k+1, passo)
		}
		f.riga("   Elenco:")
		for k, pr := range s.problemi[i] {
			if k == 300 {
				f.riga("     ... e altri %s%s", formato.Numero(int64(len(s.problemi[i])-k)), rimando)
				break
			}
			voce := pr.Percorso
			if pr.Cartella {
				voce = "(cartella) " + voce
			}
			if d := pr.dettaglio(); d != "" {
				voce += "   " + d
			}
			f.riga("     %s", voce)
		}
	}

	if note := s.esito.Note; len(note) > 0 {
		f.sezione("NOTE")
		f.riga("----")
		for _, n := range note {
			f.riga("- %s", n.Titolo)
			f.riga("  %s", n.Testo)
			for _, v := range n.Voci {
				f.riga("    * %s", v)
			}
		}
	}

	if ee := s.esclusi(); len(ee) > 0 {
		f.sezione("ESCLUSI DI PROPOSITO")
		f.riga(riga20)
		f.riga(nonDatiUtente)
		for _, e := range ee {
			f.riga("- %s: %s", e.regola, e.quanti)
			for _, x := range e.esempi {
				f.riga("      %s", x)
			}
		}
	}

	f.sezione("FILE DI QUESTA CARTELLA")
	f.riga("  %s   questo rapporto", formato.NomeRapporto)
	f.riga("  %s  lo stesso rapporto, da aprire nel browser o stampare", formato.NomeRapportoHTML)
	if conCSV {
		f.riga("  %s      l'elenco completo dei problemi (si apre con Excel)", formato.NomeProblemi)
	}
	f.riga("  %s le impronte SHA-256 dei file copiati: servono a ricontrollare la copia in futuro", formato.NomeManifesto)
	f.riga("  %s  l'indice che Polaris usa per rimettere i file sul PC nuovo", formato.NomeIndice)
	f.riga("")
	f.riga(primaDiStaccare)
	return f.dati()
}

// rimandoCSV completa «e altri N» quando c'è il CSV con l'elenco completo.
func rimandoCSV(conCSV bool) string {
	if conCSV {
		return ": l'elenco completo è in " + formato.NomeProblemi
	}
	return ""
}

func siNo(v bool) string {
	if v {
		return "sì"
	}
	return "no"
}

// unita è il file system della destinazione, con l'etichetta se c'è.
func (s *riepilogo) unita() string {
	u := s.p.Unita
	if u.Etichetta == "" {
		return u.FS
	}
	return fmt.Sprintf("%s, etichetta \"%s\"", u.FS, u.Etichetta)
}

// csvProblemi è Elenco_problemi.csv (§14.3 di motore.md), con tutti i problemi nell'ordine dei gruppi.
func csvProblemi(s *riepilogo) []byte {
	var rr [][]string
	for i, g := range s.esito.Gruppi {
		for _, pr := range s.problemi[i] {
			tipo, codice := "file", ""
			if pr.Cartella {
				tipo = "cartella"
			}
			if pr.Codice != 0 {
				codice = strconv.FormatUint(uint64(pr.Codice), 10)
			}
			rr = append(rr, []string{g.Causa.Gravita, g.Causa.Titolo, tipo, pr.Percorso, strconv.FormatInt(pr.Byte, 10),
				pr.Quando, codice, pr.Messaggio})
		}
	}
	var b bytes.Buffer // non dà mai errore
	formato.ScriviCSV(&b, []string{"Gravità", "Causa", "Tipo", "Percorso", "Dimensione (byte)", "Quando",
		"Codice di Windows", "Messaggio"}, rr, []bool{true, true, false, true, false, true, false, true})
	return b.Bytes()
}

// manifesto è Verifica_SalvaDati.sha256, in ordine di percorso: le impronte dei file copiati adesso e, per quelli già
// presenti, quelle del manifesto vecchio. Un file già presente senza impronta resta fuori, e il ritorno ne controllerà
// solo la dimensione.
func manifesto(s *riepilogo) []byte {
	impronte := maps.Clone(s.res.Impronte)
	if impronte == nil {
		impronte = map[string]string{}
	}
	if f, err := os.Open(filepath.Join(s.p.Cartella, formato.NomeManifesto)); err == nil {
		vecchio, err := formato.LeggiManifesto(f)
		f.Close()
		for _, v := range s.p.Presenti {
			if h := vecchio.Impronte[formato.ChiaveRel(v.Rel)]; err == nil && h != "" && !s.persi[v.Sorgente] {
				impronte[v.Rel] = h
			}
		}
	}
	var b strings.Builder
	for _, rel := range slices.Sorted(maps.Keys(impronte)) {
		b.WriteString(formato.RigaManifesto(impronte[rel], rel))
	}
	return []byte(b.String())
}

// scrivi mette nella copia i rapporti, il manifesto e l'indice (§14 di motore.md). Se un file non si scrive prova
// con gli altri: meglio un rapporto senza HTML che niente. Dà il percorso del rapporto, "" se non si è scritto.
func (s *riepilogo) scrivi() (rapporto string, err error) {
	dir := s.p.Cartella
	salva := func(nome string, dati []byte) bool {
		e := formato.ScriviAtomico(filepath.Join(dir, nome), dati)
		if err == nil {
			err = e
		}
		return e == nil
	}
	conCSV := len(s.esito.Gruppi) > 0
	if conCSV {
		conCSV = salva(formato.NomeProblemi, csvProblemi(s))
	} else {
		os.Remove(filepath.Join(dir, formato.NomeProblemi)) // l'elenco di una copia di prima
	}
	salva(formato.NomeManifesto, manifesto(s))
	if e := formato.ScriviIndice(dir, &s.p.Indice); err == nil {
		err = e
	}
	salva(formato.NomeRapportoHTML, htmlRapporto(s, conCSV))
	if salva(formato.NomeRapporto, testoRapporto(s, conCSV)) {
		rapporto = filepath.Join(dir, formato.NomeRapporto)
	}
	return rapporto, err
}
