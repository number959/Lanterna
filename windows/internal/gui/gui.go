// Package gui apre la finestra nativa che ospita l'interfaccia.
package gui

import "errors"

// ErrNoWebView2 indica che il runtime Microsoft Edge WebView2 manca o non parte.
var ErrNoWebView2 = errors.New("runtime WebView2 non disponibile")

// ripiego è il giro di Fallback, senza Windows. Con nomi da salvare la pagina non si riapre: sono nella scheda già aperta, e una
// nuova davanti non li avrebbe.
func ripiego(indirizzo, domanda func() string, sospesi func() bool, apri, avvisa func(string), chiedi func(string) bool) {
	const chiudi = "\n\nPremi OK per chiudere STARNET Polaris."
	for {
		if url := indirizzo(); sospesi() {
			avvisa("I nomi da salvare sono nella scheda di Polaris già aperta nel browser: torna lì e salvali.\n\n" +
				"Se quella scheda non c'è più, Polaris si riapre con questo indirizzo:\n\n" + url + chiudi)
		} else {
			apri(url)
			avvisa("Su questo PC il componente Microsoft Edge WebView2 manca o non parte, quindi STARNET Polaris si è aperto nel browser:\n\n" + url +
				"\n\nPer la finestra integrata installa \"WebView2 Runtime\" dal sito Microsoft (gratuito)." + chiudi)
		}
		if testo := domanda(); testo == "" || !chiedi(testo) {
			return
		}
	}
}
