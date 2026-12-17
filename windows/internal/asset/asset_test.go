package asset

import (
	"encoding/json"
	"reflect"
	"regexp"
	"testing"
)

func TestSeriale(t *testing.T) {
	vuoti := []string{"To be filled by O.E.M.", "Default string", "System Serial Number", "0", "00000000",
		"0123456789", "  none ", "N/A", "", "\x00\x00"}
	for _, s := range vuoti {
		if got := Seriale(s); got != "" {
			t.Errorf("Seriale(%q) = %q, atteso vuoto", s, got)
		}
	}
	if got := Seriale("  ABC 123\r\n"); got != "ABC 123" {
		t.Errorf("Seriale = %q", got)
	}
	if got := Testo("0"); got != "0" {
		t.Errorf("Testo non deve togliere i segnaposto: %q", got)
	}
}

func TestChiave(t *testing.T) {
	casi := []struct {
		a    Asset
		want string
	}{
		{Asset{UUID: "4c4c4544-0042-3510-8051-b4c04f4a3732", Seriale: "ABC"}, "uuid:4C4C4544-0042-3510-8051-B4C04F4A3732"},
		{Asset{UUID: "FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF", Seriale: "ABC123"}, "seriale:ABC123"},
		{Asset{UUID: "00000000-0000-0000-0000-000000000000", Seriale: "To be filled by O.E.M.", Rete: &Rete{MAC: "aa:bb:cc:dd:ee:ff"}}, "mac:AA:BB:CC:DD:EE:FF"},
		{Asset{UUID: "03000200-0400-0500-0006-000700080009"}, ""},
		{Asset{}, ""},
	}
	for _, c := range casi {
		if got := Chiave(&c.a); got != c.want {
			t.Errorf("Chiave(%+v) = %q, atteso %q", c.a, got, c.want)
		}
	}
	if Chiave(nil) != "" {
		t.Error("Chiave(nil) non vuota")
	}
}

func TestNumeroDiSerie(t *testing.T) {
	for _, s := range []string{"Unknown", " unknown ", "Chassis Serial Number", "System Serial Number", "Not Specified",
		"None", "N/A", "123456789", "0123456789", "Default string"} {
		if got := NumeroDiSerie(s); got != "" {
			t.Errorf("NumeroDiSerie(%q) = %q, atteso vuoto", s, got)
		}
	}
	for _, s := range []string{"PF3ABC12", "  PF3ABC12 "} {
		if got := NumeroDiSerie(s); got != "PF3ABC12" {
			t.Errorf("NumeroDiSerie(%q) = %q, atteso PF3ABC12", s, got)
		}
	}
}

// Due PC diversi con il seriale «Unknown» e senza UUID non sono lo stesso PC:
// la chiave ripiega sul MAC.
func TestChiaveSegnaposto(t *testing.T) {
	a := Asset{Seriale: "Unknown", Rete: &Rete{MAC: "aa:bb:cc:00:00:01"}}
	b := Asset{Seriale: "Unknown", Rete: &Rete{MAC: "aa:bb:cc:00:00:02"}}
	if ca, cb := Chiave(&a), Chiave(&b); ca != "mac:AA:BB:CC:00:00:01" || cb != "mac:AA:BB:CC:00:00:02" {
		t.Errorf("Chiave = %q e %q, attese sul MAC", ca, cb)
	}
}

func TestUnisciMancanti(t *testing.T) {
	// La lettura in memoria; chi salva ne passa una copia.
	letto := &Asset{
		NomeComputer: "PC-01",
		Processore:   "Intel Core i5",
		Stampanti:    []Stampante{{Nome: "HP", Porta: "IP_192.168.1.50"}},
		Errori:       map[string]string{"bios": "Accesso negato.", "programmi": "Accesso negato.", "ipStampanti": "Timeout.", "uuid": "Timeout."},
	}
	vecchio := &Asset{
		NomeComputer:  "PC-01",
		Processore:    "Intel Core i3",
		Seriale:       "PF3ABC12",
		BIOS:          "1.12.0 10/05/2023",
		UUID:          "4C4C4544-0042-3510-8051-B4C04F4A3732", // in errore anche qui: non si copia
		Stampanti:     []Stampante{{Nome: "hp", Porta: "ip_192.168.1.50", IP: "192.168.1.50"}},
		Programmi:     []Programma{{Nome: "7-Zip"}, {Nome: "AnyDesk"}, {Nome: "Mozilla Firefox"}},
		AccessoRemoto: []string{"AnyDesk"},
		Errori:        map[string]string{"uuid": "Timeout."},
	}
	nuovo := *letto
	copiate := UnisciMancanti(&nuovo, vecchio)
	if want := []string{"bios", "ipStampanti", "programmi"}; !reflect.DeepEqual(copiate, want) {
		t.Errorf("parti copiate %q, attese %q", copiate, want)
	}
	atteso := Asset{
		NomeComputer:  "PC-01",
		Processore:    "Intel Core i5",
		Seriale:       "PF3ABC12",
		BIOS:          "1.12.0 10/05/2023",
		Stampanti:     []Stampante{{Nome: "HP", Porta: "IP_192.168.1.50", IP: "192.168.1.50"}},
		Programmi:     vecchio.Programmi,
		AccessoRemoto: []string{"AnyDesk"},
		Errori:        map[string]string{"uuid": "Timeout."},
	}
	if !reflect.DeepEqual(nuovo, atteso) {
		t.Errorf("unione diversa.\nottenuta: %+v\nattesa: %+v", nuovo, atteso)
	}
	// La lettura in memoria non cambia: un secondo salvataggio ripete l'unione.
	if len(letto.Errori) != 4 || letto.Stampanti[0].IP != "" || letto.Seriale != "" {
		t.Errorf("lettura in memoria cambiata: %+v", letto)
	}
	if UnisciMancanti(&nuovo, nil) != nil || UnisciMancanti(nil, vecchio) != nil {
		t.Error("unione con un PC mancante")
	}
}

// Il tipo di collegamento si riprende solo dalla stessa scheda di rete, l'IP
// di una stampante solo dalla stessa coda sulla stessa porta: altrimenti la
// parte resta in errore, anche se qualche IP si è copiato.
func TestUnisciMancantiStessaSchedaEPorta(t *testing.T) {
	cavo := &Rete{MAC: "aa:bb:cc:00:00:01", IP: []string{"192.168.1.20"}, Collegamento: "Cavo"}
	hp := Stampante{Nome: "HP", Porta: "IP_192.168.1.50", IP: "192.168.1.50"}
	casi := []struct {
		nome           string
		nuovo, vecchio Asset
		copiate        []string
		atteso         Asset
	}{
		{"porta cambiata",
			Asset{Stampanti: []Stampante{{Nome: "HP", Porta: "IP_192.168.1.50"}, {Nome: "Kyocera", Porta: "IP_192.168.1.61"}}, Errori: map[string]string{"ipStampanti": "Timeout."}},
			Asset{Stampanti: []Stampante{hp, {Nome: "Kyocera", Porta: "IP_192.168.1.60", IP: "192.168.1.60"}}},
			nil,
			Asset{Stampanti: []Stampante{hp, {Nome: "Kyocera", Porta: "IP_192.168.1.61"}}, Errori: map[string]string{"ipStampanti": "Timeout."}}},
		{"coda nuova senza porta",
			Asset{Stampanti: []Stampante{{Nome: "HP", Porta: "IP_192.168.1.50"}, {Nome: "Etichette"}}, Errori: map[string]string{"ipStampanti": "Timeout."}},
			Asset{Stampanti: []Stampante{hp}},
			[]string{"ipStampanti"},
			Asset{Stampanti: []Stampante{hp, {Nome: "Etichette"}}, Errori: map[string]string{}}},
		{"PC salvato senza rete",
			Asset{Rete: &Rete{MAC: "aa:bb:cc:00:00:01"}, Errori: map[string]string{"collegamento": "Timeout."}},
			Asset{},
			nil,
			Asset{Rete: &Rete{MAC: "aa:bb:cc:00:00:01"}, Errori: map[string]string{"collegamento": "Timeout."}}},
		{"altra scheda",
			Asset{Rete: &Rete{MAC: "aa:bb:cc:00:00:02"}, Errori: map[string]string{"collegamento": "Timeout."}},
			Asset{Rete: &Rete{MAC: "aa:bb:cc:00:00:01", Collegamento: "Wi-Fi"}},
			nil,
			Asset{Rete: &Rete{MAC: "aa:bb:cc:00:00:02"}, Errori: map[string]string{"collegamento": "Timeout."}}},
		{"stessa scheda",
			Asset{Rete: &Rete{MAC: "AA:BB:CC:00:00:01", IP: []string{"192.168.1.21"}}, Errori: map[string]string{"collegamento": "Timeout."}},
			Asset{Rete: cavo},
			[]string{"collegamento"},
			Asset{Rete: &Rete{MAC: "AA:BB:CC:00:00:01", IP: []string{"192.168.1.21"}, Collegamento: "Cavo"}, Errori: map[string]string{}}},
	}
	for _, c := range casi {
		n := c.nuovo
		if copiate := UnisciMancanti(&n, &c.vecchio); !reflect.DeepEqual(copiate, c.copiate) || !reflect.DeepEqual(n, c.atteso) {
			x, _ := json.Marshal(n)
			t.Errorf("%s: copiate %q, attese %q; ottenuto %s", c.nome, copiate, c.copiate, x)
		}
	}
}

// Con tutte le parti di AssetScript in errore, l'unione dà il PC di prima: la
// tabella copre ogni chiave dello script e ogni campo che le letture riempiono.
func TestUnisciMancantiTutto(t *testing.T) {
	vecchio, err := Parse([]byte(uscitaCompleta))
	if err != nil {
		t.Fatal(err)
	}
	nuovo := &Asset{NomeComputer: vecchio.NomeComputer, Errori: map[string]string{}}
	for _, m := range regexp.MustCompile(`\$e\.(\w+)=`).FindAllStringSubmatch(AssetScript, -1) {
		nuovo.Errori[m[1]] = "errore"
	}
	n := len(nuovo.Errori)
	if copiate := UnisciMancanti(nuovo, vecchio); n < 20 || len(copiate) != n {
		t.Fatalf("chiavi nello script: %d; copiate %q; restano in errore %v", n, copiate, nuovo.Errori)
	}
	nuovo.Errori = nil
	if !reflect.DeepEqual(nuovo, vecchio) {
		x, _ := json.MarshalIndent(nuovo, "", " ")
		y, _ := json.MarshalIndent(vecchio, "", " ")
		t.Errorf("unione diversa.\nottenuta: %s\nattesa: %s", x, y)
	}
}
