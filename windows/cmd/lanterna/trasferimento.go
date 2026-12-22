package main

import (
	"strings"
	"sync"
	"time"

	"lanterna/internal/server"
	"lanterna/internal/space"
	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/ritorno"
	"lanterna/internal/trasferimento/sistema"
)

const (
	paginaTrasferimento = "trasferimento"
	// attesaChiusura è il tempo che Polaris dà a un lavoro per fermarsi bene e scrivere il rapporto.
	attesaChiusura = 10 * time.Second
)

// indirizzoFinestra è l'indirizzo da aprire: il server sposta la chiave in un cookie e la toglie.
func indirizzoFinestra(base, chiave, pagina string) string {
	u := base + "?k=" + chiave
	if pagina != "" {
		u += "&pagina=" + pagina
	}
	return u
}

// domandaChiusura è quello che Polaris chiede prima di chiudersi con un lavoro in corso; "" se non ce n'è.
func domandaChiusura(lavoro string) string {
	const avanti = " è ancora in corso.\n\nSì: va avanti, e Polaris resta aperto.\nNo: interrompo "
	switch lavoro {
	case "copia":
		return "La copia" + avanti + "la copia ed esco. Quello che è già stato copiato resta e la copia si può riprendere."
	case "ritorno":
		return "Il ritorno" + avanti + "il ritorno ed esco. I file già rimessi restano e il ritorno si può rifare: quelli si saltano."
	}
	return ""
}

// paginaIniziale toglie dagli argomenti «--pagina=…», che Polaris passa a se stesso quando si riapre come
// amministratore. Una pagina che non conosce apre la finestra normale.
func paginaIniziale(args []string) (pagina string, resto []string) {
	if len(args) == 0 {
		return "", args
	}
	p, ok := strings.CutPrefix(args[0], "--pagina=")
	switch {
	case !ok:
		return "", args
	case p != paginaTrasferimento:
		return "", args[1:]
	}
	return p, args[1:]
}

// dipTrasferimento collega il server alle funzioni del PC. Solo la finestra di Polaris si può riaprire, come
// amministratore o con l'utente di Windows; esci la chiude.
func dipTrasferimento(finestra bool, esci func()) *server.TrasferimentoDip {
	d := &server.TrasferimentoDip{
		// La pagina lo chiede ogni secondo e non cambia finché Polaris è aperto.
		Ambiente:     sync.OnceValue(func() copia.Ambiente { return copia.AmbienteVero(version) }),
		Unita:        sistema.ElencoUnita,
		Utenti:       copia.Utenti,
		Figli:        copia.Figli,
		Conta:        copia.Conta,
		Ritorno:      sync.OnceValue(func() ritorno.AmbienteR { return ritorno.AmbienteRitornoVero(version) }),
		CartellaDati: copia.CartellaDati(),
		Apri:         space.Open,
		Esci:         esci,
	}
	if finestra {
		d.Riavvia = func() error { return sistema.Riavvia([]string{"--pagina=" + paginaTrasferimento}) }
		d.Riapri = sistema.RiapriDaExplorer
	}
	return d
}
