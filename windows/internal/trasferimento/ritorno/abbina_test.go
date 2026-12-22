package ritorno

import (
	"maps"
	"testing"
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
