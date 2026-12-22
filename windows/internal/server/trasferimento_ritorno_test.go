package server

import (
	"context"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/ritorno"
	"lanterna/internal/trasferimento/sistema"
)

// ritornoProva è il server di trasfServer su un PC nuovo, con una copia sulla penna. casa è la cartella dell'utente.
type ritornoProva struct {
	*trasfProva
	amb         ritorno.AmbienteR
	copia, casa string
}

func ritornoServer(t *testing.T) *ritornoProva {
	t.Helper()
	p := &ritornoProva{trasfProva: trasfServer(t)}
	p.copia, p.casa = filepath.Join(p.penna, "SalvaDati_PC-VECCHIO_2026-12-20_0910"), filepath.Join(p.pc, "mario.rossi")
	for rel, dati := range map[string]string{
		formato.NomeRapporto: "STARNET Polaris 0.14.0 - Rapporto della copia\r\nEsito: COMPLETATA CON ERRORI: 1 file non copiato\r\n" +
			"PC di origine: PC-VECCHIO\r\n",
		"C/Users/mario/Documents/lettera.txt": "cara",
		"C/Users/mario/Desktop/a.txt":         "della copia",
		"C/Users/anna/Desktop/b.txt":          "b",
		"D/Dati/c.txt":                        "c",
	} {
		scriviProva(t, filepath.Join(p.copia, filepath.FromSlash(rel)), dati)
	}
	d := ritorno.Destinazioni{Profilo: p.casa, Note: map[string]string{}}
	for _, n := range []string{"Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos", "Favorites"} {
		d.Note[n] = filepath.Join(p.casa, n)
	}
	scriviProva(t, filepath.Join(p.casa, "Desktop", "a.txt"), "del PC nuovo")
	p.amb = ritorno.AmbienteRitornoVero("0.14.0")
	p.amb.PC, p.amb.Utente, p.amb.Ora, p.amb.Meccanico = "PC-NUOVO", "mario.rossi", p.trasfProva.amb.Ora, p.trasfProva.amb.Meccanico
	p.amb.Destinazioni = func() (ritorno.Destinazioni, error) { return d, nil }
	p.amb.UtenteSessione = func() (string, error) { return `PC-NUOVO\mario.rossi`, nil }
	p.amb.UtenteProcesso = p.amb.UtenteSessione
	p.amb.ServerRisponde = func(string, time.Duration) bool { return true }
	p.amb.InfoUnita = func(r string) (sistema.Unita, error) {
		return sistema.Unita{Radice: r, Tipo: "fisso", FS: "NTFS", Libero: 1 << 40, Totale: 1 << 41}, nil
	}
	p.amb.Giornale = filepath.Join(p.d.CartellaDati, "ritorno.giornale")
	p.d.Ritorno = func() ritorno.AmbienteR { return p.amb }
	return p
}

// scelte sono il corpo delle richieste, con il profilo di mario.
func (p *ritornoProva) scelte(t *testing.T) string {
	return jsonDi(t, ritorno.RichiestaRitorno{Copia: p.copia, Scelte: ritorno.Scelte{Profilo: "mario"}})
}

func TestTrasferimentoRitorno(t *testing.T) {
	p := ritornoServer(t)
	var info struct {
		Copie        []formato.Copia `json:"copie"`
		Utente       string          `json:"utente"`
		StessoUtente bool            `json:"stessoUtente"`
		Motivo       string          `json:"motivo"`
		Riapri       bool            `json:"riapri"`
	}
	p.chiede(t, "GET", "/api/trasferimento/ritorno", "", 200, &info)
	if len(info.Copie) != 1 || info.Copie[0].Percorso != p.copia || info.Utente != "mario.rossi" || !info.StessoUtente || info.Motivo != "" ||
		info.Riapri {
		t.Errorf("copie da rimettere: %+v", info)
	}

	var letta ritorno.Lettura
	p.chiede(t, "POST", "/api/trasferimento/ritorno/leggi", jsonDi(t, map[string]string{"copia": p.copia}), 200, &letta)
	if len(letta.Profili) != 2 || letta.Profili[1].Nome != "mario" || len(letta.Radici) != 1 || letta.Radici[0].Radice != `D:\Dati` ||
		len(letta.Avvisi) != 1 {
		t.Errorf("copia letta: %+v", letta)
	}
	manca := filepath.Join(p.penna, "manca")
	nonCe := "In " + manca + " non c'è una copia: controlla che l'unità sia collegata."
	p.rifiuta(t, "POST", "/api/trasferimento/ritorno/leggi", jsonDi(t, map[string]string{"copia": manca}), 422, nonCe)

	var piano ritorno.PianoRitorno
	p.chiede(t, "POST", "/api/trasferimento/ritorno/anteprima", p.scelte(t), 200, &piano)
	if len(piano.Riepiloghi) != 3 || len(piano.Esempi) != 1 || piano.Dati != filepath.Join(p.casa, "Dati dal PC vecchio") {
		t.Errorf("anteprima: %+v", piano)
	}
	p.rifiuta(t, "POST", "/api/trasferimento/ritorno/anteprima", jsonDi(t, ritorno.RichiestaRitorno{Copia: manca}), 422, nonCe)

	// La pagina ha lasciato perdere: la lettura della copia si ferma.
	persa := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, ferma := context.WithCancel(r.Context())
		ferma()
		p.h.ServeHTTP(w, r.WithContext(ctx))
	})
	for _, via := range []string{"leggi", "anteprima"} {
		if r := doChiave(t, persa, "POST", "/api/trasferimento/ritorno/"+via, p.scelte(t)); r.Code != 422 {
			t.Errorf("%s senza più nessuno che aspetta: %d", via, r.Code)
		}
	}

	// Prima del ritorno non c'è niente da aprire.
	p.rifiuta(t, "POST", "/api/trasferimento/apri", `{"cosa":"dati"}`, 404, "Non c'è un ritorno finito.")
	p.chiede(t, "POST", "/api/trasferimento/ritorno", p.scelte(t), 202, nil)
	l := p.finito(t)
	if l.Tipo != "ritorno" || p.s.LavoroInCorso() != "" {
		t.Errorf("lavoro finito: %+v", l)
	}
	for rel, voluto := range map[string]string{"Documents/lettera.txt": "cara", "Desktop/a.txt": "del PC nuovo",
		"Desktop/a (dal PC vecchio).txt": "della copia", "Dati dal PC vecchio/D/Dati/c.txt": "c"} {
		if b, _ := os.ReadFile(filepath.Join(p.casa, filepath.FromSlash(rel))); string(b) != voluto {
			t.Errorf("%s: %q invece di %q", rel, b, voluto)
		}
	}

	// Che cosa si apre lo decide il server: il percorso della richiesta non conta.
	for _, cosa := range []string{"dati", "rapporto-ritorno"} {
		p.chiede(t, "POST", "/api/trasferimento/apri", jsonDi(t, map[string]string{"cosa": cosa, "percorso": "calc.exe"}), 204, nil)
	}
	if len(p.aperti) != 2 || p.aperti[0] != piano.Dati || filepath.Dir(p.aperti[1]) != p.copia || !strings.HasSuffix(p.aperti[1], ".html") {
		t.Errorf("aperti %q", p.aperti)
	}
	os.RemoveAll(piano.Dati)
	p.rifiuta(t, "POST", "/api/trasferimento/apri", `{"cosa":"dati"}`, 404, "Non lo trovo più: "+piano.Dati)
}

// Un lavoro alla volta, con il nome di quello che c'è.
func TestTrasferimentoUnoAllaVolta(t *testing.T) {
	p := ritornoServer(t)
	entra, via := make(chan struct{}, 1), make(chan struct{})
	vere := p.amb.Destinazioni
	p.amb.Destinazioni = func() (ritorno.Destinazioni, error) {
		entra <- struct{}{}
		<-via
		return vere()
	}
	p.d.Riavvia = func() error { t.Error("riaperto con un ritorno in corso"); return nil }
	p.chiede(t, "POST", "/api/trasferimento/ritorno", p.scelte(t), 202, nil)
	aspetta(t, entra, "il ritorno")
	if l := p.s.LavoroInCorso(); l != "ritorno" {
		t.Errorf("lavoro in corso %q", l)
	}
	const gia = "C'è già un ritorno in corso."
	p.rifiuta(t, "POST", "/api/trasferimento/copia", p.richiesta(t), 409, gia)
	p.rifiuta(t, "POST", "/api/trasferimento/copia/riprova", "", 409, gia)
	p.rifiuta(t, "POST", "/api/trasferimento/ritorno", p.scelte(t), 409, gia)
	p.rifiuta(t, "POST", "/api/trasferimento/amministratore", "", 409, "Aspetta la fine del ritorno.")
	p.rifiuta(t, "POST", "/api/trasferimento/lavoro/conferma", `{"continua":true}`, 409, "Non c'è nulla da confermare.")
	p.rifiuta(t, "POST", "/api/trasferimento/apri", `{"cosa":"dati"}`, 404, "Non c'è un ritorno finito.")
	p.chiede(t, "DELETE", "/api/trasferimento/lavoro", "", 200, nil)
	close(via)
	if l := p.finito(t); l.Stato.Errore != "Ritorno annullato: non è stato rimesso nessun file." {
		t.Errorf("dopo Interrompi: %+v", l)
	}
	// Un ritorno finito non è una copia da riprendere.
	p.rifiuta(t, "POST", "/api/trasferimento/copia/riprova", "", 409, errNoRiprova.Error())

	fermo, avanti := p.ferma(t)
	p.chiede(t, "POST", "/api/trasferimento/copia", p.richiesta(t), 202, nil)
	aspetta(t, fermo, "la lettura del primo file")
	p.rifiuta(t, "POST", "/api/trasferimento/ritorno", p.scelte(t), 409, "C'è già una copia in corso.")
	avanti()
	p.finito(t)
}

// Con un altro utente di Windows il ritorno non parte e si propone di riaprire Polaris con quello giusto.
func TestTrasferimentoRiapri(t *testing.T) {
	p := ritornoServer(t)
	const riapri = "/api/trasferimento/riapri"
	p.chiede(t, "POST", riapri, "", http.StatusNotImplemented, nil)
	var chiamate []string
	esito := error(nil)
	uscito := make(chan struct{}, 1)
	p.d.Riapri = func() error { chiamate = append(chiamate, "riapri"); return esito }
	p.d.Riavvia = func() error { chiamate = append(chiamate, "riavvia"); return nil }
	p.d.Esci = func() { uscito <- struct{}{} }
	p.rifiuta(t, "POST", riapri, "", 409, "Polaris è già aperto con l'utente di Windows.")
	if len(chiamate) != 0 {
		t.Fatalf("riaperto con lo stesso utente: %q", chiamate)
	}

	p.amb.UtenteProcesso = func() (string, error) { return `PC-NUOVO\Amministratore`, nil }
	var info map[string]any
	p.chiede(t, "GET", "/api/trasferimento/ritorno", "", 200, &info)
	if m, _ := info["motivo"].(string); info["stessoUtente"] != false || info["riapri"] != true || !strings.Contains(m, `PC-NUOVO\Amministratore`) {
		t.Errorf("utente diverso: %v", info)
	}
	p.chiede(t, "POST", "/api/trasferimento/ritorno", p.scelte(t), 202, nil)
	if l := p.finito(t); !strings.HasPrefix(l.Stato.Errore, "Polaris è aperto con un altro utente di Windows") {
		t.Errorf("ritorno con un altro utente: %+v", l)
	}

	esito = errors.New("motivo")
	p.rifiuta(t, "POST", riapri, "", 500, "Windows non è riuscito ad aprirlo: motivo")
	esito = nil
	if b := p.chiede(t, "POST", riapri, "", 200, nil); strings.TrimSpace(b) != `{"riapri":true}` {
		t.Errorf("riaperto: %s", b)
	}
	// Fino alla chiusura non parte altro.
	p.rifiuta(t, "POST", "/api/trasferimento/ritorno", p.scelte(t), 409, "Polaris si sta riaprendo.")
	p.rifiuta(t, "POST", riapri, "", 409, "Polaris si sta riaprendo.")
	aspetta(t, uscito, "la chiusura di Polaris")
	if !slices.Equal(chiamate, []string{"riapri", "riapri"}) {
		t.Errorf("chiamate %q", chiamate)
	}
}

// I dati del ritorno stanno solo nelle sue API e nei file della copia.
func TestRitornoPrivacy(t *testing.T) {
	p := ritornoServer(t)
	analisiFinta(t, p.s, scanMinimo("2026-12-21T10:00:00Z"))
	p.chiede(t, "POST", "/api/trasferimento/ritorno", p.scelte(t), 202, nil)
	p.finito(t)
	for _, url := range []string{"/api/info", "/api/scan", "/api/progress", "/api/inventory", "/api/inventario", "/api/bench", "/api/space",
		"/api/tools", "/api/reach", "/api/certs", "/api/wifi/survey", "/api/speedtest", "/api/defender"} {
		corpo := doChiave(t, p.h, "GET", url, "").Body.String()
		for _, x := range []string{"SalvaDati_", "mario", "lettera.txt", "PC-VECCHIO"} {
			if strings.Contains(corpo, x) {
				t.Errorf("%s contiene %q", url, x)
			}
		}
	}
}
