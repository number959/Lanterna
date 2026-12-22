package copia

import (
	"fmt"
	"html"
	"strings"

	"lanterna/internal/trasferimento/formato"
)

// Stile è l'aspetto delle pagine dei rapporti, della copia e del ritorno.
const Stile = `body{margin:0;background:#f3f7fc;color:#071a33;font:15px/1.5 "Segoe UI",system-ui,sans-serif}
main{max-width:980px;margin:0 auto;padding:24px 16px}
h1{font-size:26px;margin:0}h2{font-size:19px;margin:28px 0 8px}h3{font-size:16px;margin:0 0 6px}
p{margin:6px 0}table{border-collapse:collapse;width:100%}td,th{padding:4px 8px 4px 0;vertical-align:top}
td{white-space:pre-line;overflow-wrap:anywhere}th{font-weight:400;text-align:left;white-space:nowrap}td.n{text-align:right;white-space:nowrap}td.r{padding-left:24px}ol,ul{margin:6px 0;padding-left:22px}
.sub,footer{color:#3d5069}.esito{border-left:6px solid;background:#fff;padding:12px 16px;margin:16px 0}
.esito b{font-size:18px}.ok{color:#1c714c}.ko{color:#bf282d}
.g{border-left:4px solid #935600;background:#fff;padding:10px 14px;margin:10px 0}.g.err{border-color:#bf282d}
.g.nota{border-color:#0a6fc2}.files{font:13px/1.5 Consolas,monospace;overflow-wrap:anywhere;margin-top:6px}
.files span{color:#3d5069}footer{margin-top:28px;border-top:1px solid #c5d3e3;padding-top:10px}
@media print{@page{margin:15mm}body{background:#fff;font-size:11pt}main{max-width:none;padding:0}
h2,h3{break-after:avoid}.g,.esito{break-inside:avoid}}`

// colori dell'esito per stato (§14.2 di motore.md).
var colori = map[formato.Stato]string{formato.StatoAvvisi: "#935600", formato.StatoInterrotta: "#bf282d"}

// htmlRapporto è Rapporto_SalvaDati.html (§14.2 di motore.md): lo stesso rapporto, da aprire o stampare. Ogni testo
// passa da html.EscapeString e la pagina non ha script.
func htmlRapporto(s *riepilogo, conCSV bool) []byte {
	var b strings.Builder
	e := html.EscapeString
	w := func(modello string, a ...any) {
		for i, x := range a {
			if t, ok := x.(string); ok {
				a[i] = e(t)
			}
		}
		fmt.Fprintf(&b, modello, a...)
	}
	res, p := s.res, s.p
	durata := formato.Durata(res.Fine.Sub(res.Inizio))
	colore, ok := colori[s.esito.Stato]
	if !ok {
		colore = "#1c714c"
	}
	w("<!DOCTYPE html>\n<html lang=\"it\">\n<head>\n<meta charset=\"utf-8\">\n<title>Rapporto Polaris - %s</title>\n<style>\n",
		s.amb.PC)
	b.WriteString(Stile)
	w("\n</style>\n</head>\n<body>\n<main>\n<h1>Polaris · Rapporto della copia</h1>\n")
	w("<div class=\"sub\">PC <b>%s</b> · utente %s · %s · durata %s</div>\n", s.amb.PC, s.amb.Utente,
		res.Inizio.Format(formatoOra), durata)
	w("<div class=\"esito\" style=\"border-color:%s\"><b>%s</b>", colore, s.esito.Titolo)
	if s.esito.Sotto != "" {
		w("<p>%s</p>", s.esito.Sotto)
	}
	if res.Fatale != "" {
		w("<p class=\"ko\">%s</p>", res.Fatale)
	}
	w("</div>\n")

	w("<h2>Controllo dei conti</h2>\n<table>\n")
	for _, c := range s.conti() {
		classe, dim := "", ""
		if c.dentro {
			classe = "r"
		}
		if c.byte >= 0 {
			dim = formato.Dimensione(c.byte)
		}
		w("<tr><td class=\"%s\">%s</td><td class=\"n\">%s</td><td class=\"n\">%s</td></tr>\n", classe, c.voce,
			formato.Numero(c.n), dim)
	}
	w("</table>\n")
	if t, ok := s.bilancio(); ok {
		w("<p class=\"ok\">✔ I conti tornano: %s.</p>\n", t)
	} else {
		w("<p class=\"ko\">I conti non tornano: %s.</p>\n", t)
	}

	w("<h2>Dati della copia</h2>\n<table>\n")
	riga := func(voce, valore string) { w("<tr><th scope=\"row\">%s</th><td>%s</td></tr>\n", voce, valore) }
	riga("Destinazione", p.Cartella)
	riga("Unità", s.unita())
	riga("Inizio e durata", res.Inizio.Format(formatoOra)+", "+durata+" di lavoro")
	riga("Verifica", s.verifica())
	if res.Velocita > 0 {
		riga("Velocità media", formato.Dimensione(res.Velocita)+"/s")
	}
	riga("Cartelle scelte", strings.Join(s.scelte(), "\n"))
	w("</table>\n")

	if len(s.esito.Gruppi) > 0 {
		w("<h2>Problemi e cosa fare</h2>\n")
	}
	rimando := rimandoCSV(conCSV)
	for i, g := range s.esito.Gruppi {
		classe := "g err"
		if g.Causa.Gravita == "avviso" {
			classe = "g"
		} else if g.Causa.Gravita == "nota" {
			classe = "g nota"
		}
		w("<div class=\"%s\"><h3>%s — %s (%s)</h3>\n<p>%s</p>\n<ol>", classe, g.Causa.Titolo, g.Quantita(),
			formato.Dimensione(g.Byte), g.Causa.Perche)
		for _, passo := range g.Causa.Passi {
			w("<li>%s</li>", passo)
		}
		w("</ol>\n<div class=\"files\">\n")
		for k, pr := range s.problemi[i] {
			if k == 200 {
				w("<div><span>… e altri %s%s</span></div>\n", formato.Numero(int64(len(s.problemi[i])-k)), rimando)
				break
			}
			voce := pr.Percorso
			if pr.Cartella {
				voce = "(cartella) " + voce
			}
			w("<div>%s", voce)
			if d := pr.dettaglio(); d != "" {
				w(" <span>%s</span>", d)
			}
			w("</div>\n")
		}
		w("</div>\n</div>\n")
	}

	if note := s.esito.Note; len(note) > 0 {
		w("<h2>Note</h2>\n")
		for _, n := range note {
			w("<div class=\"g nota\"><h3>%s</h3>\n<p>%s</p>\n", n.Titolo, n.Testo)
			if len(n.Voci) > 0 {
				w("<ul>")
				for _, v := range n.Voci {
					w("<li>%s</li>", v)
				}
				w("</ul>\n")
			}
			w("</div>\n")
		}
	}

	if ee := s.esclusi(); len(ee) > 0 {
		w("<h2>Esclusi di proposito</h2>\n<p>%s</p>\n<table>\n", nonDatiUtente)
		for _, x := range ee {
			w("<tr><td>%s</td><td class=\"n\">%s</td><td>%s</td></tr>\n", x.regola, x.quanti, strings.Join(x.esempi, "\n"))
		}
		w("</table>\n")
	}
	w("<footer>STARNET Polaris %s · rapporto generato il %s.<br>%s</footer>\n</main>\n</body>\n</html>\n", s.amb.Versione,
		s.amb.Ora().Format(formatoOra), primaDiStaccare)
	return []byte(b.String())
}
