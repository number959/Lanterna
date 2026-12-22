package copia

import (
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"lanterna/internal/trasferimento/sistema"
)

func TestSelezione(t *testing.T) {
	j := filepath.Join
	sep := string(filepath.Separator)
	mario := "mario"
	casi := map[string]Selezione{
		"normale": {
			Segni: map[string]bool{
				mario:               true,
				j(mario, "AppData"): false,
				j(mario, "AppData", "Roaming", "Thunderbird"): true,
			},
			Sciolti: map[string]bool{j(mario, "AppData"): true},
		},
		// Le stesse chiavi con altre maiuscole e il separatore in fondo.
		"variante": {
			Segni: map[string]bool{
				"MARIO" + sep:               true,
				j("Mario", "APPDATA") + sep: false,
				j("mario", "appdata", "roaming", "THUNDERBIRD"): true,
			},
			Sciolti: map[string]bool{j("MARIO", "appData") + sep: true},
		},
	}
	for nome, s := range casi {
		for _, c := range []struct {
			cosa      string
			got, want bool
		}{
			{"Cartella(mario/Documenti)", s.Cartella(j(mario, "Documenti")), true},
			{"Cartella(mario/AppData/Local)", s.Cartella(j(mario, "AppData", "Local")), false},
			{"Visita(mario/AppData)", s.Visita(j(mario, "AppData")), true},
			{"Visita(mario/AppData/Local)", s.Visita(j(mario, "AppData", "Local")), false},
			{"Cartella(mario/AppData/Roaming/Thunderbird/x)", s.Cartella(j(mario, "AppData", "Roaming", "Thunderbird", "x")), true},
			{"Cartella(anna)", s.Cartella("anna"), false},
			{"Visita(mar)", s.Visita("mar"), false},
			{"File(mario/AppData)", s.File(j(mario, "AppData")), true},
			{"Cartella(mario/AppData)", s.Cartella(j(mario, "AppData")), false},
			{"File(mario/Documenti)", s.File(j(mario, "Documenti")), true},
			{"File(mario/AppData/Local)", s.File(j(mario, "AppData", "Local")), false},
			{"Vuota()", s.Vuota(), false},
		} {
			if c.got != c.want {
				t.Errorf("%s: %s = %v, voluto %v", nome, c.cosa, c.got, c.want)
			}
		}
		if r := s.Radici(); len(r) != 1 || !strings.EqualFold(r[0], mario) {
			t.Errorf("%s: Radici() = %q, voluto [mario]", nome, r)
		}
	}

	var vuota Selezione
	soloNo := Selezione{Segni: map[string]bool{mario: false}}
	for _, s := range []Selezione{vuota, soloNo} {
		if !s.Vuota() || s.Radici() != nil {
			t.Errorf("selezione senza segni veri %+v: Vuota() %v, Radici() %q", s, s.Vuota(), s.Radici())
		}
	}

	s := Selezione{Segni: map[string]bool{j("D", "Dati"): false, j("D", "Dati", "Lavoro"): true, "C": true}}
	if r := s.Radici(); !reflect.DeepEqual(r, []string{"C", j("D", "Dati", "Lavoro")}) {
		t.Errorf("Radici() = %q, voluto [C D/Dati/Lavoro]", r)
	}

	// Solo i file sciolti di una cartella: è una scelta, e la cartella è una radice.
	s = Selezione{Sciolti: map[string]bool{j("D", "Dati"): true}}
	if s.Vuota() || !reflect.DeepEqual(s.Radici(), []string{j("D", "Dati")}) ||
		!s.Visita("D") || !s.Visita(j("D", "Dati")) || s.Visita(j("D", "Dati", "Lavoro")) ||
		!s.File(j("D", "Dati")) || s.Cartella(j("D", "Dati")) {
		t.Errorf("solo file sciolti: Vuota %v, Radici %q, Visita(D) %v, Visita(D/Dati) %v, Visita(D/Dati/Lavoro) %v",
			s.Vuota(), s.Radici(), s.Visita("D"), s.Visita(j("D", "Dati")), s.Visita(j("D", "Dati", "Lavoro")))
	}
}

func TestSelezioneIniziale(t *testing.T) {
	mario := filepath.Join("Users", "mario")
	note := func(u Utente) map[string]string { // le cartelle di mario, e di anna, che stanno anche su altri dischi
		return map[string]string{"Desktop": filepath.Join(u.Percorso, "Desktop"), "Documents": filepath.Join("D", u.Nome, "Documenti"),
			"Pictures": filepath.Join("E", "Foto di "+u.Nome), "Music": filepath.Join("Z", u.Nome), "Videos": `\\server\` + u.Nome}
	}
	s := SelezioneIniziale([]Utente{
		{Nome: "anna", Percorso: filepath.Join("Users", "anna")},
		{Nome: "mario", Percorso: mario, Attuale: true, Leggibile: true},
	}, note, []sistema.Unita{{Radice: "Users", Tipo: "fisso"}, {Radice: "D", Tipo: "fisso"}, {Radice: "E", Tipo: "rimovibile"}, {Radice: "Z", Tipo: "rete"}})
	if want := map[string]bool{mario: true, filepath.Join(mario, "AppData"): false, filepath.Join("D", "mario", "Documenti"): true,
		filepath.Join("E", "Foto di mario"): true}; !reflect.DeepEqual(s.Segni, want) {
		t.Errorf("Segni = %v, voluto %v", s.Segni, want)
	}
	if s.Sciolti == nil {
		t.Error("Sciolti è nil: nel JSON diventerebbe null")
	}
}
