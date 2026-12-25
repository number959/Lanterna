// Package diretta legge il Wi-Fi una volta al secondo, finché qualcuno guarda
// la pagina: collegamento, segnale, ping al router, contatori della scheda,
// reti vicine. Solo numeri grezzi: i giudizi e le frasi li fa il motore
// (core/src/engine/diretta.ts).
//
// Le letture stanno solo in memoria e solo nelle risposte di
// /api/wifi/diretta: mai nell'analisi, nei rapporti o nello storico.
package diretta

import (
	parole "lanterna/internal/rete" // «rete» è già una funzione delle prove
	"lanterna/internal/survey"
	"lanterna/internal/winapi"
	"lanterna/internal/wlan"
)

// ErrNonDisponibile: la lettura è possibile solo su Windows.
var ErrNonDisponibile error = parole.Errore("il Wi-Fi in diretta si legge solo su Windows, con l'agente")

// Radio è la scheda Wi-Fi letta in diretta. A differenza del sopralluogo può
// anche non essere collegata: Link dà survey.ErrNotConnected e si va avanti.
type Radio interface {
	survey.Radio
	Contatori() (wlan.Contatori, error)
	// Cadute: le disconnessioni segnalate da Windows dall'ultima chiamata.
	Cadute() int
	// Pinger apre un ping che parte da questa scheda, non dal cavo se c'è anche quello.
	Pinger() (winapi.Pinger, error)
}
