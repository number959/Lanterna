package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/cookiejar"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"lanterna/internal/assets"
	"lanterna/internal/gui"
	"lanterna/internal/server"
	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/mega"
	"lanterna/internal/trasferimento/sistema"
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
	if d := domandaChiusura("", false); d != "" {
		t.Errorf("senza lavori in corso: %q", d)
	}
	if d := domandaChiusura("copia", false); !strings.Contains(d, "Sì: ") || !strings.Contains(d, "No: interrompo la copia ed esco.") {
		t.Errorf("con una copia in corso: %q", d)
	}
	if d := domandaChiusura("ritorno", false); !strings.HasPrefix(d, "Il ritorno è ancora in corso.") ||
		!strings.Contains(d, "Sì: ") || !strings.Contains(d, "No: interrompo il ritorno ed esco.") {
		t.Errorf("con un ritorno in corso: %q", d)
	}
	if d := domandaChiusura("mega", false); !strings.HasPrefix(d, "Il caricamento su MEGA è ancora in corso.") || !strings.Contains(d, "Sì: ") ||
		!strings.HasSuffix(d, "No: interrompo il caricamento ed esco. Quello che è già su MEGA resta e il caricamento si può riprendere.") {
		t.Errorf("con un caricamento in corso: %q", d)
	}
	if d := domandaChiusura("", true); d != "Nell'inventario ci sono nomi cambiati e non salvati.\n\n"+
		"Sì: torno a Polaris, così li salvi.\nNo: esco, e quei nomi si perdono." {
		t.Errorf("con nomi non salvati: %q", d)
	}
	for _, lavoro := range []string{"copia", "ritorno", "mega"} {
		if d := domandaChiusura(lavoro, true); d != domandaChiusura(lavoro, false)+" I nomi cambiati nell'inventario e non salvati si perdono." {
			t.Errorf("%s e nomi non salvati: %q", lavoro, d)
		}
	}
}

// Con un lavoro in corso, o con nomi dell'inventario non salvati, Polaris chiede prima di chiudersi, con la finestra e senza
// WebView2; e se si chiude ferma bene il lavoro: il rapporto c'è.
func TestChiusuraConUnLavoro(t *testing.T) {
	if !assets.Ready() {
		t.Skip("manca l'interfaccia: prima npm run build")
	}
	for _, webview := range []bool{true, false} {
		srv, base, err := startServer(0, true)
		if err != nil {
			t.Fatal(err)
		}
		penna := t.TempDir()
		dir := filepath.Join(penna, "SalvaDati_PC-PROVA_2026-12-20_0910")
		if err := errors.Join(os.Mkdir(dir, 0o777), os.WriteFile(filepath.Join(dir, formato.NomeRapporto),
			[]byte("Esito: COMPLETATA\r\nPC di origine: PC-PROVA\r\n"), 0o666)); err != nil {
			t.Fatal(err)
		}
		conto := mega.NuovoFinto("copie@esempio.it", 1<<30)
		conto.Inietta("Radice", 1, io.EOF) // appena comincia il caricamento la rete se ne va…
		d := srv.Trasferimento
		d.Unita = func() []sistema.Unita { return []sistema.Unita{{Radice: penna, Tipo: "rimovibile", FS: "exFAT"}} }
		d.MEGA = func(context.Context, mega.Accesso, func()) (mega.Cloud, error) { return conto, nil }
		d.TempiMEGA = mega.Tempi{Rete: time.Hour, Pausa: func(ctx context.Context, _ time.Duration) error { // …e non torna
			<-ctx.Done()
			return context.Cause(ctx)
		}}
		usa := func(indirizzo string, domanda func() string) {
			biscotti, _ := cookiejar.New(nil)
			c := &http.Client{Jar: biscotti}
			if r, err := c.Get(indirizzo); err != nil {
				t.Fatal(err)
			} else {
				r.Body.Close()
			}
			manda := func(metodo, api, corpo string) {
				q, _ := http.NewRequest(metodo, base+"api/"+api, strings.NewReader(corpo))
				q.Header.Set("Content-Type", "application/json")
				r, err := c.Do(q)
				if err != nil {
					t.Fatal(err)
				}
				b, _ := io.ReadAll(r.Body)
				r.Body.Close()
				if r.StatusCode/100 != 2 {
					t.Fatalf("%s: %d %s", api, r.StatusCode, b)
				}
			}
			if v := domanda(); v != "" {
				t.Errorf("senza lavori chiede %q", v)
			}
			manda("PUT", "inventario/sospesi", `{"sospesi":true}`)
			if v := domanda(); v != domandaChiusura("", true) {
				t.Errorf("con nomi non salvati chiede %q", v)
			}
			copia, _ := json.Marshal(map[string]string{"copia": dir})
			manda("POST", "trasferimento/mega/accesso", `{"email":"copie@esempio.it","password":"x"}`)
			manda("POST", "trasferimento/mega", string(copia))
			if v := domanda(); v != domandaChiusura("mega", true) {
				t.Errorf("con un caricamento in corso e nomi non salvati chiede %q", v)
			}
			manda("PUT", "inventario/sospesi", `{"sospesi":false}`)
			if v := domanda(); v != domandaChiusura("mega", false) {
				t.Errorf("con un caricamento in corso chiede %q", v)
			}
		}
		err = finestra(srv, base, paginaTrasferimento, func(indirizzo string, domanda func() string) error {
			if !webview {
				return gui.ErrNoWebView2
			}
			usa(indirizzo, domanda)
			return nil
		}, func(indirizzo, domanda func() string, sospesi func() bool) {
			usa(indirizzo(), func() string {
				v := domanda()
				if s := sospesi(); s != (v == domandaChiusura("", true) || v == domandaChiusura("mega", true)) {
					t.Errorf("nomi da salvare %v, ma chiede %q", s, v)
				}
				return v
			})
		})
		if err != nil {
			t.Error(err)
		}
		if b, err := os.ReadFile(filepath.Join(dir, formato.NomeRapportoMEGA)); !strings.Contains(string(b), "INTERROTTO") {
			t.Errorf("WebView2 %v: il caricamento non si è fermato bene: %v %s", webview, err, b)
		}
	}
}

// La pagina ricorda tema, spunte e mappa del Wi-Fi in localStorage, che è diviso per porta: la finestra riapre sempre sulla
// stessa. Se è già presa, da un'altra finestra o da un altro programma, si apre lo stesso.
func TestPortaFinestra(t *testing.T) {
	if !assets.Ready() {
		t.Skip("manca l'interfaccia: prima npm run build")
	}
	if p := portaFinestra(); p <= 1024 || p >= 49152 || p == 8737 {
		t.Errorf("porta %d: 0 e quelle da 49152 Windows le dà a caso, la 8737 è di serve", p)
	}
	ln, err := server.Listen(0) // una libera: quella vera può averla un Polaris aperto su questo PC
	if err != nil {
		t.Fatal(err)
	}
	porta := ln.Addr().(*net.TCPAddr).Port
	ln.Close()
	_, prima, err := startServer(porta, true)
	if err != nil || prima != "http://127.0.0.1:"+strconv.Itoa(porta)+"/" {
		t.Errorf("porta %d libera: %s %v", porta, prima, err)
	}
	if _, seconda, err := startServer(porta, true); err != nil || seconda == prima {
		t.Errorf("porta %d occupata: %s %v", porta, seconda, err)
	}
	if _, _, err := startServer(porta, false); err == nil {
		t.Error("serve non dice che la porta scelta è occupata")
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
