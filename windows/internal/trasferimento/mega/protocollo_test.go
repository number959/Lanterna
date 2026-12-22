package mega

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/formato"
)

// Il caricamento intero con go-mega vero contro il server finto: i casi di §21.2 di mega.md che l'account in memoria non
// può dire. Quelli dell'accesso, della rete e dei singoli comandi sono in gomega_test.go e rete_test.go.
type provaVera struct {
	t   *testing.T
	s   *servizio
	c   *account
	dir string
}

func nuovaProvaVera(t *testing.T, file map[string]string) *provaVera {
	s := nuovoServizio(t)
	return &provaVera{t, s, s.entra(t), nuovaCopia(t, file)}
}

func (p *provaVera) carica(esito string) *EsitoMEGA {
	p.t.Helper()
	o := &orologio{ora: time.Date(2026, 12, 22, 9, 0, 0, 0, time.Local)}
	l := AvviaCaricamento(p.dir, p.c, copia.Ambiente{PC: "PC-TECNICO", Versione: "prova", Ora: o.Ora,
		Vivo: func(int, time.Time) bool { return true }, Sveglia: func() func() { return func() {} }},
		Tempi{Rete: 10 * time.Minute, Pausa: func(ctx context.Context, d time.Duration) error {
			if d <= primaAttesa { // intanto arrivano gli eventi di MEGA, che hanno i loro tempi
				time.Sleep(min(d, time.Second))
			}
			return o.Pausa(ctx, d)
		}})
	select {
	case <-l.Fatto():
	case <-time.After(60 * time.Second):
		p.t.Fatalf("il caricamento non finisce: %+v", l.Stato())
	}
	e := l.Stato().Esito
	if e.Testo != esito {
		p.t.Fatalf("esito %s invece di %s: %s %s %+v %q", e.Testo, esito, e.Titolo, e.Sotto, e.Problemi, e.Note)
	}
	return e
}

// comandi dà quante volte sono arrivati i comandi dall'ultima volta che si è chiesto.
func (p *provaVera) comandi() map[string]int {
	p.s.mu.Lock()
	defer p.s.mu.Unlock()
	m := map[string]int{}
	for _, c := range p.s.comandi {
		m[c]++
	}
	p.s.comandi = nil
	return m
}

// uguali riscarica tutto con un accesso nuovo, come farebbe il cliente.
func (p *provaVera) uguali(voluti map[string]string) {
	p.t.Helper()
	c := p.s.entra(p.t)
	m := map[string]string{}
	var scendi func(n Nodo, dove string)
	scendi = func(n Nodo, dove string) {
		figli, err := c.Figli(ctx, n)
		if err != nil {
			p.t.Error(err)
		}
		cartelle := map[string]bool{}
		for _, f := range figli {
			if f.Cartella {
				if cartelle[f.Nome] {
					p.t.Errorf("la cartella %s c'è due volte", dove+f.Nome)
				}
				cartelle[f.Nome] = true
				scendi(f, dove+f.Nome+"/")
				continue
			}
			var b bytes.Buffer
			if err := c.Scarica(ctx, f, &b); err != nil {
				p.t.Errorf("%s: %v", dove+f.Nome, err)
			}
			if _, doppio := m[dove+f.Nome]; doppio {
				p.t.Errorf("%s c'è due volte", dove+f.Nome)
			}
			m[dove+f.Nome] = b.String()
		}
	}
	r, _ := c.Radice(ctx)
	scendi(r, "")
	if maps.Equal(m, voluti) {
		return
	}
	for k, v := range voluti {
		if x, c := m[k]; !c || x != v {
			p.t.Errorf("%s: su MEGA %v con %d byte invece di %d", k, c, len(x), len(v))
		}
		delete(m, k)
	}
	for k := range m {
		p.t.Errorf("in più su MEGA: %s", k)
	}
}

// registro raccoglie quello che finisce nel registro del programma.
type registro struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (r *registro) Write(b []byte) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.b.Write(b)
}

func caricamentoVero(t *testing.T) {
	reg := &registro{}
	log.SetOutput(reg)
	defer log.SetOutput(os.Stderr)
	file := map[string]string{
		"C/grande.bin": strings.Repeat("0123456789abcdef", 50_000), // 800.000 byte: tre pezzi
		"C/Users/Mario/" + strings.Repeat("una cartella dal nome lungo/", 10) + "in fondo.txt": "più di 260 caratteri",
	}
	for i := range 6 {
		file[fmt.Sprintf("C/Users/Mario/%d è.txt", i)] = strings.Repeat("x", i*1000) // anche uno vuoto
	}
	p := nuovaProvaVera(t, file)
	var ora, insiemeVisti atomic.Int32
	p.s.seGuasto("/ul", func(http.ResponseWriter, *http.Request) bool {
		n := ora.Add(1)
		defer ora.Add(-1)
		for m := insiemeVisti.Load(); n > m && !insiemeVisti.CompareAndSwap(m, n); m = insiemeVisti.Load() {
		}
		time.Sleep(30 * time.Millisecond)
		return false
	})
	e := p.carica("COMPLETATO")
	if n := insiemeVisti.Load(); n != 3 {
		t.Errorf("file in partenza insieme: %d", n)
	}
	if m := p.comandi(); m["d"] != 1 || m["u"] != 11 { // la prova, gli 8 file, il rapporto e le impronte
		t.Errorf("comandi: %v", m)
	}
	p.uguali(attesi(radiceMEGA, p.dir))

	// La password non resta da nessuna parte.
	stato, _ := json.Marshal(e)
	testi := map[string][]byte{"registro": reg.b.Bytes(), "stato": stato}
	for _, nome := range []string{formato.NomeRapportoMEGA, formato.NomeStatoMEGA} {
		b, err := os.ReadFile(filepath.Join(p.dir, nome))
		if err != nil {
			t.Error(err)
		}
		testi[nome] = b
	}
	for dove, b := range testi {
		if bytes.Contains(b, []byte(p.s.password)) {
			t.Errorf("la password è in %s", dove)
		}
	}

	// Rifatto: su MEGA non cambia niente. Con un file cambiato parte solo lui, e quello di prima si rinomina.
	p.comandi()
	p.carica("COMPLETATO")
	if m := p.comandi(); m["u"]+m["p"]+m["a"]+m["d"]+m["/ul"] != 0 {
		t.Errorf("rifatto subito: comandi %v", m)
	}
	voluti := attesi(radiceMEGA, p.dir)
	scriviFile(t, p.dir, "C/Users/Mario/1 è.txt", "nuovo")
	os.Remove(filepath.Join(p.dir, formato.NomeManifesto)) // altrimenti non corrisponderebbe più
	e = p.carica("COMPLETATO (con note)")
	if m := p.comandi(); m["u"] != 2 || m["a"] != 1 || m["d"] != 1 || e.Rinominati != 1 { // con la prova
		t.Errorf("con un file cambiato: comandi %v, rinominati %d", m, e.Rinominati)
	}
	const cambiato = radiceMEGA + "/" + nomeCopia + "/C/Users/Mario/1 è"
	for _, n := range p.s.nodi {
		if n.Byte == 1000 {
			voluti[cambiato+" (precedente "+time.Unix(n.Data, 0).Format("2006-01-02 15.04")+").txt"] = voluti[cambiato+".txt"]
		}
	}
	voluti[cambiato+".txt"] = "nuovo"
	p.uguali(voluti)
}

func TestCaricamentoVero(t *testing.T) { caricamentoVero(t) }

// Un file che la verifica della copia non riconosce più non nasce su MEGA: il comando che lo crea non parte.
func TestManifestoVero(t *testing.T) {
	p := nuovaProvaVera(t, diUtente)
	scriviFile(t, p.dir, "C/Users/Mario/a.txt", "cia0")
	p.carica("COMPLETATO CON ERRORI")
	if m := p.comandi(); m["u"] != 6 || m["p"] != 11 { // prova, 6 cartelle con STARNET Vega, 4 file
		t.Errorf("comandi: %v", m)
	}
	voluti := attesi(radiceMEGA, p.dir)
	delete(voluti, radiceMEGA+"/"+nomeCopia+"/C/Users/Mario/a.txt")
	p.uguali(voluti)
}

func TestSpazioVero(t *testing.T) {
	p := nuovaProvaVera(t, diUtente)
	p.s.totale = byteProva
	p.carica("NON AVVIATO")
	if m := p.comandi(); m["u"]+m["p"] != 0 {
		t.Errorf("comandi: %v", m)
	}
}

func TestGuastiVeri(t *testing.T) {
	file := map[string]string{"C/a.txt": "ciao", "C/grande.bin": strings.Repeat("0123456789abcdef", 20_000)} // 320.000 byte: due pezzi
	secondoPezzo := func(r *http.Request) bool {
		return strings.HasSuffix(r.URL.Path, "/131072") && r.ContentLength == 320_000-131_072
	}
	// alSecondoPezzo fa rispondere così, per un certo numero di volte, a chi manda il secondo pezzo di grande.bin.
	alSecondoPezzo := func(p *provaVera, volte int, stato int, corpo string) (viste *atomic.Int32) {
		viste = new(atomic.Int32)
		p.s.seGuasto("/ul", func(w http.ResponseWriter, r *http.Request) bool {
			if !secondoPezzo(r) || int(viste.Add(1)) > volte {
				return false
			}
			w.WriteHeader(stato)
			w.Write([]byte(corpo))
			return true
		})
		return viste
	}

	t.Run("un pezzo che non passa si rimanda", func(t *testing.T) {
		p := nuovaProvaVera(t, file)
		viste := alSecondoPezzo(p, 6, 500, "") // go-mega insiste 4 volte da sola: le altre sono nostre
		p.carica("COMPLETATO")
		if m := p.comandi(); m["u"] != 5 || viste.Load() != 7 { // la prova, i 2 file, il rapporto e le impronte
			t.Errorf("comandi %v, il pezzo è partito %d volte", m, viste.Load())
		}
		p.uguali(attesi(radiceMEGA, p.dir))
	})
	t.Run("un pezzo rifiutato fa ripartire il file", func(t *testing.T) {
		p := nuovaProvaVera(t, file)
		viste := alSecondoPezzo(p, 1, 200, "-5")
		p.carica("COMPLETATO")
		if m := p.comandi(); m["u"] != 6 || viste.Load() != 2 {
			t.Errorf("comandi %v, il pezzo è partito %d volte", m, viste.Load())
		}
		p.uguali(attesi(radiceMEGA, p.dir))
	})
	for causa, corpo := range map[string]string{"sessione": "-15", "bloccato": "-16", "spazio": "-17"} {
		t.Run("fermato: "+causa, func(t *testing.T) {
			p := nuovaProvaVera(t, file)
			alSecondoPezzo(p, 1, 200, corpo)
			if e := p.carica("INTERROTTO"); e.Causa != causa {
				t.Errorf("%+v", e)
			}
			p.c = p.s.entra(t) // accesso nuovo: si riprende da lì
			p.carica("COMPLETATO")
			p.uguali(attesi(radiceMEGA, p.dir))
		})
	}
	// rovina cambia un byte dei file di quella dimensione prima che si scarichino.
	rovina := func(p *provaVera, byte int64) {
		fatti := map[string]bool{}
		p.s.seGuasto("/dl", func(w http.ResponseWriter, r *http.Request) bool {
			p.s.mu.Lock()
			defer p.s.mu.Unlock()
			for _, n := range p.s.nodi {
				if n.Byte == byte && !fatti[n.Hash] {
					fatti[n.Hash] = true
					n.dati[1000] ^= 1
				}
			}
			return false
		})
	}
	t.Run("il file di prova torna rovinato", func(t *testing.T) {
		p := nuovaProvaVera(t, file)
		rovina(p, byteProva)
		if e := p.carica("NON AVVIATO"); !strings.Contains(e.Sotto, "(il file di prova è tornato indietro rovinato). Non ho caricato nulla.") {
			t.Errorf("%q", e.Sotto)
		}
		p.uguali(map[string]string{})
	})
	t.Run("un file caricato torna rovinato", func(t *testing.T) {
		p := nuovaProvaVera(t, file)
		rovina(p, 320_000)
		if e := p.carica("COMPLETATO CON ERRORI"); e.Campione != "NON riuscita: C/grande.bin riletto da MEGA è diverso dall'originale" {
			t.Errorf("%+v", e)
		}
		p.s.seGuasto("/dl", func(http.ResponseWriter, *http.Request) bool { return false })
		if e := p.carica("COMPLETATO"); e.Caricati.File != 1 { // «Riprova»
			t.Errorf("%+v", e)
		}
		c, quella := p.s.entra(t), Nodo{}
		for _, nome := range []string{"", radiceMEGA, nomeCopia, "C"} { // quello rovinato è ancora lì, con un altro nome
			if nome == "" {
				quella, _ = c.Radice(ctx)
				continue
			}
			figli, _ := c.Figli(ctx, quella)
			quella = figli[slices.IndexFunc(figli, func(n Nodo) bool { return n.Nome == nome })]
		}
		figli, _ := c.Figli(ctx, quella)
		i := slices.IndexFunc(figli, func(n Nodo) bool { return strings.HasPrefix(n.Nome, "grande (precedente ") && n.Byte == 320_000 })
		if i < 0 {
			t.Fatalf("il file rovinato non c'è: %+v", figli)
		}
		if err := c.Cancella(ctx, figli[i]); err != nil {
			t.Error(err)
		}
		p.uguali(attesi(radiceMEGA, p.dir))
	})
}

// Un nome di Windows può avere mezzo emoji: su MEGA ci va un segnaposto, ma il file e la cartella restano quelli.
func nomiMezzoEmoji(t *testing.T) {
	const mezzo = "\xed\xa0\xbd"
	const foto = "C/festa " + mezzo + ".jpg"
	p := nuovaProvaVera(t, map[string]string{foto: "una foto", "C/viaggio " + mezzo + "/1.jpg": "altra foto"})
	su := func() map[string]string {
		m := map[string]string{}
		for rel, testo := range attesi(radiceMEGA, p.dir) {
			m[strings.ReplaceAll(rel, mezzo, "\ufffd\ufffd\ufffd")] = testo
		}
		return m
	}
	p.carica("COMPLETATO")
	p.uguali(su())
	p.comandi()
	if e := p.carica("COMPLETATO"); e.GiaPresenti.File != 4 || p.comandi()["p"] != 0 {
		t.Errorf("rifatto subito: %+v", e)
	}
	p.uguali(su())

	voluti := su()
	delete(voluti, radiceMEGA+"/"+nomeCopia+"/C/festa \ufffd\ufffd\ufffd.jpg")
	scriviFile(t, p.dir, foto, "ritoccata")
	os.Remove(filepath.Join(p.dir, formato.NomeManifesto)) // altrimenti non corrisponderebbe più
	if e := p.carica("COMPLETATO (con note)"); e.Caricati.File != 1 || e.Rinominati != 1 {
		t.Errorf("con un file cambiato: %+v", e)
	}
	for _, n := range p.s.nodi {
		if n.Byte == int64(len("una foto")) {
			voluti[radiceMEGA+"/"+nomeCopia+"/C/festa \ufffd\ufffd\ufffd (precedente "+
				time.Unix(n.Data, 0).Format("2006-01-02 15.04")+").jpg"] = "una foto"
		}
	}
	maps.Copy(voluti, su())
	p.uguali(voluti)
}

func TestNomiMezzoEmoji(t *testing.T) { nomiMezzoEmoji(t) }

// MEGA crea il file, o la cartella, ma la risposta si perde tutte le volte che go-mega la chiede: arriva con gli eventi,
// si riconosce e non nasce un doppione.
func TestConfermaPersaVera(t *testing.T) {
	for _, tipo := range []int{0, 1} {
		p := nuovaProvaVera(t, map[string]string{"Foto/solo.txt": "ciao"})
		perse := 0
		var mu sync.Mutex
		p.s.seGuasto("p", func(w http.ResponseWriter, r *http.Request) bool {
			mu.Lock()
			defer mu.Unlock()
			var c []struct{ N []struct{ T int } }
			json.Unmarshal(corpoDi(r), &c)
			if perse == 4 || c[0].N[0].T != tipo || p.s.quante("d") == 0 { // dopo la prova
				return false
			}
			perse++
			p.s.servi("p", &perduta{}, r)
			panic(http.ErrAbortHandler)
		})
		p.carica("COMPLETATO")
		if perse != 4 {
			t.Errorf("tipo %d: risposte perse %d", tipo, perse)
		}
		p.uguali(attesi(radiceMEGA, p.dir))
	}
}
