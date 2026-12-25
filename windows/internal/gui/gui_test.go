package gui

import (
	"fmt"
	"slices"
	"strings"
	"testing"
)

// Senza WebView2 la pagina sta nel browser. Con «Sì» si riapre, ma non se ha nomi da salvare: sono nella scheda già aperta, e
// una nuova davanti non li avrebbe.
func TestRipiego(t *testing.T) {
	var aperte, messaggi []string
	n, testo, sospesi := 0, "La copia è ancora in corso.", false
	indirizzo := func() string { n++; return fmt.Sprintf("http://127.0.0.1:28737/?k=%d", n) }
	giro := func(risposta bool, dopo ...func()) {
		aperte, messaggi, n = nil, nil, 0
		ripiego(indirizzo, func() string { return testo }, func() bool { return sospesi },
			func(url string) { aperte = append(aperte, url) },
			func(m string) { // il tecnico legge, fa qualcosa nella pagina, poi preme OK
				if messaggi = append(messaggi, m); len(messaggi) <= len(dopo) {
					dopo[len(messaggi)-1]()
				}
			},
			func(domanda string) bool {
				if domanda != testo {
					t.Errorf("domanda %q", domanda)
				}
				return risposta
			})
	}

	giro(true, func() {}, func() { sospesi = true }, func() { testo, sospesi = "", false })
	if want := []string{"http://127.0.0.1:28737/?k=1", "http://127.0.0.1:28737/?k=2"}; !slices.Equal(aperte, want) {
		t.Errorf("pagine aperte %q", aperte)
	}
	if len(messaggi) != 3 || !strings.Contains(messaggi[1], "WebView2 Runtime") || !strings.Contains(messaggi[1], aperte[1]) {
		t.Fatalf("messaggi %q", messaggi)
	}
	// L'indirizzo resta, per quando quella scheda non c'è più.
	if m := messaggi[2]; !strings.HasPrefix(m, "I nomi da salvare sono nella scheda di Polaris già aperta nel browser") ||
		!strings.Contains(m, "/?k=3\n") || !strings.HasSuffix(m, "Premi OK per chiudere STARNET Polaris.") {
		t.Errorf("con nomi da salvare: %q", m)
	}

	testo = "Il ritorno è ancora in corso."
	if giro(false); len(messaggi) != 1 {
		t.Errorf("risposto No, i messaggi sono %d", len(messaggi))
	}
}
