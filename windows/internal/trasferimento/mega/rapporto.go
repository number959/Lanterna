package mega

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/formato"
)

// chiudi fa l'esito e il rapporto (§14 di mega.md); err è quello che ha fermato tutto. Dà il motivo per cui il rapporto
// non si è scritto.
func (l *LavoroMEGA) chiudi(err error) (errore string) {
	if errDiario := l.diario.chiudi(); errDiario != nil {
		l.senzaDiario(errDiario)
	}
	e, tutti := &l.esito, l.problemi
	var rifiutati, inAttesa int64
	for _, v := range l.voci {
		c := &e.NonCaricati
		switch {
		case v.caricato:
			c = &e.Caricati
		case v.nodo.ID != "":
			c = &e.GiaPresenti
		case v.err != nil:
			tutti = append(tutti, ProblemaMEGA{v.rel, motivo(v.err)})
			if v.err == error(errNonCorrisponde) {
				rifiutati++
			}
		default:
			inAttesa++
		}
		for _, c := range []*Conto{c, &e.Copia} {
			c.File++
			c.Byte += v.byte
		}
	}
	if e.Rinominati > 0 {
		e.Note = append(e.Note, formato.Plurale(e.Rinominati, "file su MEGA c'era", "file su MEGA c'erano")+" già con un contenuto "+
			"diverso: la versione di prima è rimasta, rinominata con «(precedente …)».")
	}
	if l.nonRinominati != nil {
		e.Note = append(e.Note, "Su MEGA alcuni file compaiono due volte con lo stesso nome: la versione nuova è arrivata, ma non "+
			"sono riuscito a rinominare quella di prima ("+Spiega(l.nonRinominati)+").")
	}
	if rifiutati > 0 {
		corrisponde, rovinato, modificato, quello := "corrisponde", "è rovinato", "è stato modificato", "quel file"
		if rifiutati > 1 {
			corrisponde, rovinato, modificato, quello = "corrispondono", "sono rovinati", "sono stati modificati", "quei file"
		}
		e.Note = append(e.Note, fmt.Sprintf("%s file sulla penna non %s più alle impronte registrate dalla verifica della copia: "+
			"vuol dire che si %s dopo la copia (o che %s a mano). «Riprova» non basta. Per rimediare: cancella %s dalla cartella "+
			"della copia, rifai la copia con «Aggiorna la copia esistente» e poi carica di nuovo.",
			formato.Numero(rifiutati), corrisponde, rovinato, modificato, quello))
	}

	ferma, nostro := new(fermata), new(erroreNostro)
	switch {
	case errors.As(err, &ferma):
		e.Testo, e.Causa = "INTERROTTO", ferma.causa
	case errors.As(err, &nostro), err != nil && !l.cominciato:
		e.Testo = "NON AVVIATO"
	case err != nil:
		tutti = append(tutti, ProblemaMEGA{l.stato.Dove, Spiega(err)})
		fallthrough
	case l.rovinato, len(tutti) > 0:
		e.Testo = "COMPLETATO CON ERRORI"
	case len(e.Note) > 0:
		e.Testo = "COMPLETATO (con note)"
	default:
		e.Testo = "COMPLETATO"
	}
	l.titoli(err)

	fine := l.amb.Ora()
	e.Secondi = int64(fine.Sub(l.inizio).Seconds())
	e.Problemi = append(e.Problemi, tutti[:min(len(tutti), 200)]...)
	e.AltriProb = int64(len(tutti) - len(e.Problemi))
	p := filepath.Join(l.dir, formato.NomeRapportoMEGA)
	if e.Testo == "NON AVVIATO" {
		// Il rapporto di un caricamento andato vale di più; e senza una copia nostra lì non si scrive niente.
		if _, err := os.Stat(p); err == nil || l.copia.Nome == "" {
			return ""
		}
	}
	if err := formato.ScriviAtomico(p, l.rapporto(fine.Format(formatoOra), tutti, inAttesa)); err != nil {
		return "Non sono riuscito a scrivere il rapporto del caricamento sulla penna: " + copia.Messaggio(err)
	}
	e.Rapporto = p
	return ""
}

func (l *LavoroMEGA) titoli(err error) {
	e := &l.esito
	dove := "nella cartella " + strings.ReplaceAll(l.stato.Dove, "/", " › ")
	su := e.Caricati.File + e.GiaPresenti.File
	fuori := e.Copia.File - su
	sono := func(n int64) string {
		if n == 1 {
			return "è"
		}
		return "sono"
	}
	switch {
	case e.Testo == "NON AVVIATO":
		e.Titolo, e.Sotto = "Caricamento non avviato", motivo(err)
		if !errors.As(err, new(*erroreNostro)) {
			e.Sotto = maiuscola(e.Sotto) + ". Non ho caricato nulla."
		}
	case e.Testo == "INTERROTTO" && !l.confronto:
		e.Titolo, e.Sotto = "Caricamento interrotto", err.Error()+" Non ho caricato nulla."
	case e.Testo == "INTERROTTO":
		resta := "restano "
		if su == 1 {
			resta = "resta "
		}
		e.Titolo = "Caricamento interrotto"
		e.Sotto = err.Error() + " Su MEGA " + resta + formato.Numero(su) + " file di " + formato.Numero(e.Copia.File) + ", " + dove +
			". «Riprendi» carica solo quello che manca."
	case l.rovinato:
		e.Titolo = "Caricamento finito, ma la verifica non torna"
		e.Sotto = "Un file riletto da MEGA è risultato diverso dall'originale: non fidarti di questo caricamento finché «Riprova» " +
			"non va a buon fine."
	case fuori > 0:
		e.Titolo = "Caricamento finito, ma " + formato.Numero(fuori) + " file non " + sono(fuori) + " su MEGA"
		e.Sotto = formato.Numero(su) + " file su " + formato.Numero(e.Copia.File) + " " + sono(su) + " " + dove +
			". Qui sotto c'è l'elenco di quelli rimasti fuori, con il motivo."
	case e.Testo == "COMPLETATO CON ERRORI":
		e.Titolo = "Caricamento finito, con problemi"
		e.Sotto = "I file sono " + dove + ", ma qualcosa non è andato come doveva: l'elenco è qui sotto."
	default:
		e.Titolo = "Caricamento completato"
		e.Sotto = "Tutti i " + formato.Numero(su) + " file della copia (" + formato.Dimensione(e.Copia.Byte) + ") sono su MEGA, " + dove + "."
		if su == 1 {
			e.Sotto = "L'unico file della copia è su MEGA, " + dove + "."
		}
		if e.Caricati.File == 0 {
			e.Sotto += " C'erano già tutti: non ho dovuto caricare nulla."
		} else if e.GiaPresenti.File > 0 {
			e.Sotto += fmt.Sprintf(" %s caricati adesso, %s c'erano già.", formato.Numero(e.Caricati.File), formato.Numero(e.GiaPresenti.File))
		}
	}
}

const formatoOra = "02/01/2006 15:04"

// rapporto è Caricamento_MEGA.txt (§13.2 di mega.md). inAttesa sono i file a cui non si è arrivati.
func (l *LavoroMEGA) rapporto(fine string, problemi []ProblemaMEGA, inAttesa int64) []byte {
	e := &l.esito
	var b strings.Builder
	riga := func(modello string, a ...any) { fmt.Fprintf(&b, modello+"\r\n", a...) }
	titolo := "STARNET Polaris " + l.amb.Versione + " - Caricamento su MEGA"
	riga("%s", titolo)
	riga("%s\r\n", strings.Repeat("=", utf8.RuneCountInString(titolo)))
	riga("Esito: %s", e.Testo)
	riga("%s. %s\r\n", e.Titolo, e.Sotto)
	riga("Copia: %s", l.dir)
	riga("Account MEGA: %s", l.stato.Account)
	riga("Cartella su MEGA: Cloud Drive/%s", l.stato.Dove)
	riga("Inizio: %s   Fine: %s   Durata: %s", l.inizio.Format(formatoOra), fine, formato.Durata(l.amb.Ora().Sub(l.inizio)))
	if e.Velocita > 0 {
		riga("Velocità media: %s/s", formato.Dimensione(e.Velocita))
	}
	if e.Spazio.Totale > 0 {
		riga("Spazio su MEGA: %s occupati su %s", formato.Dimensione(e.Spazio.Usato), formato.Dimensione(e.Spazio.Totale))
	}

	riga("\r\nCONTI")
	voce := func(nome string) string {
		return "  " + nome + " " + strings.Repeat(".", max(3, 40-utf8.RuneCountInString(nome))) + " "
	}
	for _, c := range []struct {
		nome string
		c    Conto
	}{{"File nella copia", e.Copia}, {"  caricati adesso", e.Caricati}, {"  già presenti su MEGA", e.GiaPresenti},
		{"  non caricati", e.NonCaricati}} {
		riga("%s%s  (%s)", voce(c.nome), formato.Numero(c.c.File), formato.Dimensione(c.c.Byte))
	}
	riga("%s%s", voce("Cartelle create su MEGA"), formato.Numero(e.Cartelle))
	riga("%s%s", voce("Versioni precedenti rinominate"), formato.Numero(e.Rinominati))

	riga("\r\nCONTROLLI")
	for _, c := range [][2]string{{"Prova di andata e ritorno", e.Prova}, {"Controllo finale", e.Controllo},
		{"Verifica a campione", e.Campione}} {
		if c[1] == "" {
			c[1] = "non fatto"
		}
		riga("  %s: %s", c[0], c[1])
	}
	if len(e.Note) > 0 {
		riga("\r\nNOTE")
		for _, n := range e.Note {
			riga("  - %s", n)
		}
	}
	if len(problemi) > 0 {
		riga("\r\nFILE E CARTELLE CON PROBLEMI (%s)", formato.Numero(int64(len(problemi))))
		for _, p := range problemi {
			riga("  %s\r\n      %s", p.Percorso, p.Motivo)
		}
	}
	if e.Testo == "INTERROTTO" && inAttesa > 0 {
		riga("\r\nIl caricamento si è fermato prima di arrivare a %s file: «Riprendi» riparte da lì.", formato.Numero(inAttesa))
	}
	riga("\r\nDA SAPERE")
	riga("  - I file viaggiano e restano su MEGA cifrati con la chiave dell'account, come quelli caricati dai programmi di MEGA.")
	riga("  - Su MEGA i file portano la data del caricamento, non quella originale: la data originale resta nella copia sulla penna.")
	riga("  - Insieme alla copia vengono caricati il suo rapporto e, se la copia è stata fatta con la verifica completa, il file")
	riga("    Verifica_SalvaDati.sha256 con le impronte SHA-256: serve a controllare i file dopo averli riscaricati.")
	riga("  - Polaris non cancella nulla su MEGA: se un file c'era già con un altro contenuto, la versione di prima resta, rinominata.")
	return []byte("\uFEFF" + b.String())
}
