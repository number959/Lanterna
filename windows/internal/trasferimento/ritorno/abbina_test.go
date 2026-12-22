package ritorno

import (
	"context"
	"encoding/json"
	"maps"
	"slices"
	"strings"
	"testing"

	"lanterna/internal/trasferimento/formato"
)

func TestSuggerisci(t *testing.T) {
	fuori := func(radici ...string) (e []Elemento) {
		for _, r := range radici {
			e = append(e, Elemento{Gruppo: "fuori", Radice: r})
		}
		return e
	}
	s := Suggerisci(&Contenuto{Profili: []string{"mario"}, Elementi: fuori(`D:\Documenti`, `D:\Foto Mario`, `D:\Fotocopie`,
		`D:\Lavoro`, `D:\`, `\\nas\Musica`, `Partizione sda3\Download`, "")})
	if s.Profilo != "mario" {
		t.Errorf("un profilo solo: scelto %q", s.Profilo)
	}
	voluti := map[string]string{`D:\Documenti`: "Documents", `D:\Foto Mario`: "Pictures", `\\nas\Musica`: "Music",
		`Partizione sda3\Download`: "Downloads"}
	if !maps.Equal(s.Assegnate, voluti) {
		t.Errorf("cartelle suggerite %v, volute %v", s.Assegnate, voluti)
	}
	if !s.Zona || s.AppData || s.VecchiaOneDrive || s.NascostiSistema || s.Rileggi || s.OneDrive != "" || s.Server != "" ||
		len(s.InOriginale) != 0 || s.Parallelo != 0 {
		t.Errorf("all'inizio è acceso solo il contrassegno di Internet: %+v", s)
	}

	if s := Suggerisci(&Contenuto{Profili: []string{"anna", "mario"}}); s.Profilo != "" {
		t.Errorf("due profili: scelto %q, deve sceglierlo il tecnico", s.Profilo)
	}
}

// Quello che la pagina mostra di una copia prima dell'abbinamento.
func TestEsamina(t *testing.T) {
	x := lavoroProva(t, map[string]string{
		formato.NomeRapporto:                  rapportoVega + "Esito: INTERROTTA\r\nPC di origine: PC-VECCHIO\r\n",
		"C/Users/mario/Documents/a.txt":       "tre",
		"C/Users/mario/AppData/Roaming/x.dat": "12345",
		"C/Users/anna/Desktop/b.txt":          "b",
		"C/Users/Public/Documents/c.txt":      "c",
		"C/Windows/d.ini":                     "d",
		"D/Documenti vecchi/2020/uno.txt":     "uno",
		"D/Documenti vecchi/due.txt":          "due2",
		"F/Foto/e.jpg":                        "e",
		"Rete/nas/Ufficio/f.txt":              "f",
		"messo a mano.txt":                    "g",
		// Quello che resta comunque nella copia non si conta.
		"C/Users/mario/Documents/b.txt.vega-parziale": "a metà",
		"D/Documenti vecchi/tre.txt.polaris-parziale": "a metà",
	})
	l, err := Esamina(context.Background(), x.c.Copia.Percorso, x.amb)
	if err != nil {
		t.Fatal(err)
	}
	if l.Origine != formato.OrigineVega || !slices.Equal(l.Avvisi, []string{"La copia è stata interrotta: possono mancare dei file."}) {
		t.Errorf("origine %q, avvisi %q", l.Origine, l.Avvisi)
	}
	if voluti := []Profilo{{"anna", Quanti{1, 1}}, {"mario", Quanti{2, 8}}}; !slices.Equal(l.Profili, voluti) {
		t.Errorf("profili %+v, voluti %+v", l.Profili, voluti)
	}
	// Le cartelle di Windows, i dischi rimovibili e la rete non tornano al loro posto.
	if voluti := []Radice{{`C:\Windows`, Quanti{1, 1}, false}, {`D:\Documenti vecchi`, Quanti{2, 7}, true}, {`F:\Foto`, Quanti{1, 1}, false},
		{`\\nas\Ufficio`, Quanti{1, 1}, false}}; !slices.Equal(l.Radici, voluti) {
		t.Errorf("radici %+v, volute %+v", l.Radici, voluti)
	}
	if s := l.Suggerite; s.Profilo != "" || s.Assegnate[`D:\Documenti vecchi`] != "Documents" || s.Assegnate[`F:\Foto`] != "Pictures" {
		t.Errorf("suggerite %+v", s)
	}

	// La pagina scorre gli elenchi: vuoti sì, null no.
	vuota := lavoroProva(t, map[string]string{formato.NomeRapporto: finitaVega})
	l, err = Esamina(context.Background(), vuota.c.Copia.Percorso, vuota.amb)
	if err != nil {
		t.Fatal(err)
	}
	if b, _ := json.Marshal(l); strings.Contains(string(b), "null") {
		t.Errorf("copia vuota: %s", b)
	}
	if _, err := Esamina(context.Background(), t.TempDir(), x.amb); err == nil || !strings.Contains(err.Error(), "non c'è una copia") {
		t.Errorf("una cartella qualunque: %v", err)
	}
}
