package main

import (
	"context"
	"strings"
	"sync"
	"time"

	"lanterna/internal/probe"
	"lanterna/internal/server"
	"lanterna/internal/space"
	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/mega"
	"lanterna/internal/trasferimento/ritorno"
	"lanterna/internal/trasferimento/sistema"
	"lanterna/internal/winapi"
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

// domandaChiusura è quello che Polaris chiede prima di chiudersi con un lavoro in corso o con nomi dell'inventario non
// salvati (sospesi); "" se non c'è niente da perdere.
func domandaChiusura(lavoro string, sospesi bool) string {
	const avanti = " è ancora in corso.\n\nSì: va avanti, e Polaris resta aperto.\nNo: interrompo "
	nomi := ""
	if sospesi {
		nomi = " I nomi cambiati nell'inventario e non salvati si perdono."
	}
	switch lavoro {
	case "copia":
		return "La copia" + avanti + "la copia ed esco. Quello che è già stato copiato resta e la copia si può riprendere." + nomi
	case "ritorno":
		return "Il ritorno" + avanti + "il ritorno ed esco. I file già rimessi restano e il ritorno si può rifare: quelli si saltano." + nomi
	case "mega":
		return "Il caricamento su MEGA" + avanti + "il caricamento ed esco. Quello che è già su MEGA resta e il caricamento si può riprendere." + nomi
	}
	if sospesi {
		return "Nell'inventario ci sono nomi cambiati e non salvati.\n\nSì: torno a Polaris, così li salvi.\nNo: esco, e quei nomi si perdono."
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
		Ambiente: sync.OnceValue(func() copia.Ambiente { return copia.AmbienteVero(version) }),
		Unita:    sistema.ElencoUnita,
		Utenti:   copia.Utenti,
		Figli:    copia.Figli,
		Conta:    copia.Conta,
		Ritorno:  sync.OnceValue(func() ritorno.AmbienteR { return ritorno.AmbienteRitornoVero(version) }),
		MEGA: func(ctx context.Context, a mega.Accesso, provaDiCalcolo func()) (mega.Cloud, error) {
			return mega.Accedi(ctx, a, mega.OpzioniRete{Proxy: probe.HTTPProxy, PAC: winapi.ProxyAutomatico(),
				UserAgent: "STARNET-Polaris/" + version + " (go-mega)", ProvaDiCalcolo: provaDiCalcolo})
		},
		TempiMEGA:    mega.TempiVeri(),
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
