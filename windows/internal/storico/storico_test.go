package storico

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

var adesso = time.Date(2026, 12, 23, 9, 0, 0, 0, time.UTC)

func voce(giorniFa int, rete, valore string) Voce {
	s := [2]string{"ok", valore}
	return Voce{Quando: adesso.AddDate(0, 0, -giorniFa), Rete: rete, Stelle: map[string][][2]string{"pc": {s, s, s, {"problema", "4 %"}}}}
}

func aggiungi(t *testing.T, dir string, v Voce) []Voce {
	t.Helper()
	vv, err := Aggiungi(dir, v, adesso)
	if err != nil {
		t.Fatal(err)
	}
	return vv
}

// Solo le analisi di quella rete, dalla più vecchia; la stessa analisi si riscrive, non si ripete.
func TestAggiungi(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "non c'è ancora")
	aggiungi(t, dir, voce(1, "aa", "38 s"))
	aggiungi(t, dir, voce(0, "bb", "40 s"))
	vv := aggiungi(t, dir, voce(5, "aa", "50 s"))
	if len(vv) != 2 || vv[0].Stelle["pc"][0][1] != "50 s" || vv[1].Stelle["pc"][0][1] != "38 s" {
		t.Fatalf("voci della rete aa: %+v", vv)
	}
	vv = aggiungi(t, dir, voce(1, "aa", "39 s"))
	if len(vv) != 2 || vv[1].Stelle["pc"][0][1] != "39 s" {
		t.Fatalf("la stessa analisi va riscritta: %+v", vv)
	}
	if vv = aggiungi(t, dir, voce(2, "bb", "41 s")); len(vv) != 2 {
		t.Fatalf("la rete bb ha perso le sue voci: %+v", vv)
	}
}

// Al massimo 400 voci e 60 giorni; una data nel futuro (l'orologio era sbagliato) non resta per sempre.
func TestLimiti(t *testing.T) {
	dir := t.TempDir()
	aggiungi(t, dir, voce(59, "aa", "3 s"))
	aggiungi(t, dir, voce(1, "bb", "5 s")) // si contano anche le analisi delle altre reti
	aggiungi(t, dir, voce(61, "aa", "1 s"))
	aggiungi(t, dir, voce(-3, "aa", "2 s"))
	vv := aggiungi(t, dir, voce(2, "aa", "4 s"))
	if len(vv) != 2 || vv[0].Stelle["pc"][0][1] != "3 s" || vv[1].Stelle["pc"][0][1] != "4 s" {
		t.Fatalf("restano voci fuori dai 60 giorni: %+v", vv)
	}
	for i := range massimo + 5 {
		v := voce(0, "aa", "4 s")
		v.Quando = adesso.Add(-time.Duration(massimo+5-i) * time.Minute)
		vv = aggiungi(t, dir, v)
	}
	if len(vv) != massimo || !vv[massimo-1].Quando.Equal(adesso.Add(-time.Minute)) {
		t.Fatalf("%d voci, l'ultima del %v", len(vv), vv[len(vv)-1].Quando)
	}
}

// Un orologio sbagliato (la batteria della scheda madre è scarica) non cancella le analisi già fatte: se sono quasi tutte fuori
// dai 60 giorni, a sbagliare è lui. Tornato giusto, se ne va la voce che ha scritto.
func TestOrologio(t *testing.T) {
	for nome, sbagliato := range map[string]time.Time{"indietro": time.Date(2020, 1, 1, 0, 3, 0, 0, time.UTC), "avanti": adesso.AddDate(1, 0, 0)} {
		dir := t.TempDir()
		for i := range 30 {
			aggiungi(t, dir, voce(30-i, "aa", "38 s"))
		}
		v := voce(0, "aa", "9 s")
		v.Quando = sbagliato
		vv, err := Aggiungi(dir, v, sbagliato)
		if err != nil || len(vv) != 31 {
			t.Fatalf("orologio %s: restano %d voci su 31 (%v)", nome, len(vv), err)
		}
		vv = aggiungi(t, dir, voce(0, "aa", "38 s"))
		if len(vv) != 31 || !vv[30].Quando.Equal(adesso) || vv[0].Quando.Year() == 2020 {
			t.Fatalf("orologio %s, poi giusto: %d voci, dalla %v alla %v", nome, len(vv), vv[0].Quando, vv[len(vv)-1].Quando)
		}
	}
}

// Una voce che la pagina non saprebbe disegnare si perde da sola, le altre restano.
func TestVoceRovinata(t *testing.T) {
	dir := t.TempDir()
	aggiungi(t, dir, voce(2, "aa", "38 s"))
	file := filepath.Join(dir, nomeFile)
	b, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	buone := `[["ok",""],["ok",""],["ok",""],["ok",""]]`
	for _, rotta := range []string{
		`{"quando":"2026-12-22T09:00:00Z","rete":"aa","stelle":null}`,
		`{"quando":"2026-12-22T09:00:00Z","rete":"aa","stelle":{"pc":[["ok",""]]}}`,
		`{"quando":"2026-12-22T09:00:00Z","rete":"aa","stelle":{"pc":null}}`,
		`{"quando":"2026-12-22T09:00:00Z","rete":"aa","stelle":{"pc":[["mario",""],["ok",""],["ok",""],["ok",""]]}}`,
		`{"rete":"aa","stelle":{"pc":` + buone + `}}`,
	} {
		if err := os.WriteFile(file, []byte(strings.Replace(string(b), `{"voci":[`, `{"voci":[`+rotta+`,`, 1)), 0o600); err != nil {
			t.Fatal(err)
		}
		if vv := aggiungi(t, dir, voce(0, "aa", "40 s")); len(vv) != 2 || vv[0].Stelle["pc"][0][1] != "38 s" {
			t.Errorf("con la voce %s: %+v", rotta, vv)
		}
	}
	// E quello che è scritto nel file passa dallo stesso filtro di quello che arriva.
	if err := os.WriteFile(file, []byte(strings.Replace(string(b), "38 s", "MARIO-PC", 1)), 0o600); err != nil {
		t.Fatal(err)
	}
	if vv := aggiungi(t, dir, voce(0, "aa", "40 s")); len(vv) != 2 || vv[0].Stelle["pc"][0][1] != "" {
		t.Errorf("dal file esce un nome: %+v", vv)
	}
}

// Un file rovinato non si butta e non ferma niente: resta di fianco e si riparte da vuoto.
func TestFileRovinato(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, nomeFile)
	if err := os.WriteFile(file, []byte(`{"voci": [{"quando"`), 0o600); err != nil {
		t.Fatal(err)
	}
	if vv := aggiungi(t, dir, voce(0, "aa", "38 s")); len(vv) != 1 {
		t.Fatalf("dopo un file rovinato: %+v", vv)
	}
	if b, err := os.ReadFile(file + ".rotto"); err != nil || !strings.Contains(string(b), `"quando"`) {
		t.Fatalf("il file rovinato non è rimasto: %v", err)
	}
}

// Nel file finiscono solo giudizi e numeri con la loro unità: qualunque altra parola si perde.
func TestSoloNumeri(t *testing.T) {
	for _, buono := range []string{"", "38 s", "−79 dBm", "<1 ms", "5,0 %", "1 min 42 s", "3 su 5", "12 dispositivi", "172 Mbit/s", "4 avvisi", "1 volta", "1 evento", "1 giorno fa", "porta 443", "non cifrato", "spento", "Wi-Fi 4", "22H2", "31,4 °C", "3,0 GB", "buona", "troppo fredda", "freno moderato", "42 giorni fa"} {
		if got := pulisci(buono); got != buono {
			t.Errorf("%q è diventato %q", buono, got)
		}
	}
	for _, no := range []string{"MARIO-PC", "192.168.1.1", "aa:bb:cc:dd:ee:ff", "C:\\Users", "mario", "tizio@esempio.it", "5CG1234XYZ", "12345678901", "acceso mario", "1 mario", "fe80::1", "Wi-Fi Mario", "freno mario", "buona mario"} {
		if got := pulisci(no); got != "" {
			t.Errorf("%q resta scritto: %q", no, got)
		}
	}
	dir := t.TempDir()
	aggiungi(t, dir, voce(0, "aa", "MARIO-PC"))
	b, err := os.ReadFile(filepath.Join(dir, nomeFile))
	if err != nil || strings.Contains(string(b), "MARIO") {
		t.Fatalf("nel file c'è un nome (%v)", err)
	}
}

func TestVociNonValide(t *testing.T) {
	quattro := [][2]string{{"ok", ""}, {"ok", ""}, {"ok", ""}, {"ok", ""}}
	molte := map[string][][2]string{}
	for _, p := range strings.Split("abcdefghijklm", "") {
		molte["pagina"+p] = quattro
	}
	for nome, stelle := range map[string]map[string][][2]string{
		"nessuna pagina":   {},
		"troppe pagine":    molte,
		"tre stelle":       {"pc": quattro[:3]},
		"pagina strana":    {"../pc": quattro},
		"un nome":          {"mario": quattro},
		"Trasferimento":    {"trasferimento": quattro},
		"Inventario":       {"inventario": quattro},
		"giudizio strano":  {"pc": {{"ok", ""}, {"mario", ""}, {"ok", ""}, {"ok", ""}}},
		"giudizio mancato": {"pc": {{"attesa", ""}, {"ok", ""}, {"ok", ""}, {"ok", ""}}},
	} {
		dir := t.TempDir()
		if _, err := Aggiungi(dir, Voce{Quando: adesso, Stelle: stelle}, adesso); err == nil {
			t.Errorf("%s: accettata", nome)
		}
		if _, err := os.Stat(filepath.Join(dir, nomeFile)); err == nil {
			t.Errorf("%s: ha scritto il file", nome)
		}
	}
}

// La sigla distingue le reti e non contiene l'indirizzo del router.
func TestSigla(t *testing.T) {
	a, b := Sigla("AA:BB:CC:00:11:22"), Sigla("aa-bb-cc-00-11-22")
	if a != b || len(a) != 8 || a == Sigla("aa:bb:cc:00:11:23") {
		t.Fatalf("sigle: %q e %q", a, b)
	}
	if strings.Contains("aabbcc001122", a) || Sigla("") != "" {
		t.Fatalf("la sigla %q dice l'indirizzo, o c'è senza indirizzo", a)
	}
}

func TestSiglaRete(t *testing.T) {
	a := SiglaRete("Casa", "192.168.1.1")
	if len(a) != 8 || a != SiglaRete("Casa", "192.168.1.1") || a == SiglaRete("Casa", "192.168.0.1") || a == SiglaRete("Casa2", "192.168.1.1") {
		t.Errorf("sigla %q", a)
	}
	if SiglaRete("", "192.168.1.1") != "" || SiglaRete("Casa", "") != "" {
		t.Error("senza nome o senza router la rete non si riconosce")
	}
}
