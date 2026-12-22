package main

import (
	"io"
	"net/http"
	"net/http/cookiejar"
	"slices"
	"strings"
	"testing"
	"time"

	"lanterna/internal/assets"
)

func TestPaginaIniziale(t *testing.T) {
	for _, c := range []struct {
		args   []string
		pagina string
		resto  []string
	}{
		{[]string{"--pagina=trasferimento"}, "trasferimento", nil},
		{[]string{"--pagina=altro"}, "", nil},
		{[]string{"report", "--json"}, "", []string{"report", "--json"}},
		{nil, "", nil},
	} {
		if pagina, resto := paginaIniziale(c.args); pagina != c.pagina || !slices.Equal(resto, c.resto) {
			t.Errorf("%v: pagina %q, resto %v", c.args, pagina, resto)
		}
	}
}

func TestIndirizzoFinestra(t *testing.T) {
	const base = "http://127.0.0.1:5000/"
	for pagina, want := range map[string]string{
		"":              base + "?k=ab",
		"trasferimento": base + "?k=ab&pagina=trasferimento",
	} {
		if got := indirizzoFinestra(base, "ab", pagina); got != want {
			t.Errorf("pagina %q: %s, voluto %s", pagina, got, want)
		}
	}
}

// Solo la finestra può riaprirsi come amministratore: con «serve» la pagina non lo propone.
func TestDipTrasferimento(t *testing.T) {
	if d := dipTrasferimento(false, nil); d.Riavvia != nil || d.Riapri != nil {
		t.Error("«serve» propone di riaprire Polaris")
	}
	uscito := false
	d := dipTrasferimento(true, func() { uscito = true })
	if d.Riavvia == nil || d.Riapri == nil || d.Ambiente == nil || d.Ritorno == nil || d.Unita == nil || d.Utenti == nil ||
		d.Figli == nil || d.Conta == nil || d.Apri == nil || d.MEGA == nil || d.TempiMEGA.Pausa == nil || d.TempiMEGA.Rete != 10*time.Minute {
		t.Errorf("mancano delle funzioni: %+v", d)
	}
	if d.Esci(); !uscito {
		t.Error("Esci non chiude Polaris")
	}
}

// Come il vecchio Vega: chiudere la finestra non ferma una copia senza chiederlo.
func TestDomandaChiusura(t *testing.T) {
	if d := domandaChiusura(""); d != "" {
		t.Errorf("senza lavori in corso: %q", d)
	}
	if d := domandaChiusura("copia"); !strings.Contains(d, "Sì: ") || !strings.Contains(d, "No: interrompo la copia ed esco.") {
		t.Errorf("con una copia in corso: %q", d)
	}
	if d := domandaChiusura("ritorno"); !strings.HasPrefix(d, "Il ritorno è ancora in corso.") ||
		!strings.Contains(d, "Sì: ") || !strings.Contains(d, "No: interrompo il ritorno ed esco.") {
		t.Errorf("con un ritorno in corso: %q", d)
	}
	if d := domandaChiusura("mega"); !strings.HasPrefix(d, "Il caricamento su MEGA è ancora in corso.") || !strings.Contains(d, "Sì: ") ||
		!strings.HasSuffix(d, "No: interrompo il caricamento ed esco. Quello che è già su MEGA resta e il caricamento si può riprendere.") {
		t.Errorf("con un caricamento in corso: %q", d)
	}
}

// Il programma intero: l'indirizzo con la chiave apre le API del trasferimento, senza si resta fuori.
func TestAvvioConChiave(t *testing.T) {
	if !assets.Ready() {
		t.Skip("manca l'interfaccia: prima npm run build")
	}
	srv, base, err := startServer(0, true)
	if err != nil {
		t.Fatal(err)
	}
	biscotti, _ := cookiejar.New(nil)
	c := &http.Client{Jar: biscotti}
	leggi := func(u string) (int, string) {
		r, err := c.Get(u)
		if err != nil {
			t.Fatal(err)
		}
		defer r.Body.Close()
		b, _ := io.ReadAll(r.Body)
		return r.StatusCode, string(b)
	}
	if codice, _ := leggi(base + "api/trasferimento"); codice != http.StatusForbidden {
		t.Errorf("senza la chiave: %d, voluto 403", codice)
	}
	if codice, _ := leggi(indirizzoFinestra(base, srv.NuovaChiave(), paginaTrasferimento)); codice != http.StatusOK {
		t.Errorf("la pagina con la chiave: %d", codice)
	}
	if codice, corpo := leggi(base + "api/trasferimento"); codice != http.StatusOK || !strings.Contains(corpo, `"riavvio":true`) {
		t.Errorf("con la chiave: %d %s", codice, corpo)
	}
}
