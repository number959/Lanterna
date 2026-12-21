package formato

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"
	"time"
)

func chiaviJSON(t *testing.T, dati []byte) []string {
	t.Helper()
	var m map[string]json.RawMessage
	if err := json.Unmarshal(dati, &m); err != nil {
		t.Fatal(err)
	}
	var chiavi []string
	for k := range m {
		chiavi = append(chiavi, k)
	}
	sort.Strings(chiavi)
	return chiavi
}

func TestIndice(t *testing.T) {
	dir := t.TempDir()
	if _, err := LeggiIndice(dir); !errors.Is(err, fs.ErrNotExist) {
		t.Errorf("copia senza indice: %v, voluto fs.ErrNotExist", err)
	}
	i := &Indice{
		Formato: 1,
		PC:      "PC-MARIO",
		Data:    time.Date(2026, 12, 21, 15, 30, 0, 0, time.UTC),
		Profili: []Profilo{{
			Nome: "mario", Percorso: `C:\Users\mario`, Note: map[string]string{"Documents": `D:\Documenti`},
			OneDrive: `C:\Users\mario\OneDrive`, Attuale: true,
		}},
		Radici: []Radice{{
			Percorso: `C:\Users\mario\Desktop`, Rel: "C/Users/mario/Desktop", Unita: "C:", TipoUnita: "fisso",
			CartellaNota: "Desktop", Profilo: "mario", Reindirizzata: true, InOneDrive: true,
		}},
		Zone: map[string]int{"C/Users/mario/Downloads/a.exe": 3},
	}
	if err := ScriviIndice(dir, i); err != nil {
		t.Fatal(err)
	}
	letto, err := LeggiIndice(dir)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(letto, i) {
		t.Errorf("letto %+v\nvoluto %+v", letto, i)
	}

	dati, err := os.ReadFile(filepath.Join(dir, NomeIndice))
	if err != nil {
		t.Fatal(err)
	}
	var grezzo struct {
		Profili []json.RawMessage `json:"profili"`
		Radici  []json.RawMessage `json:"radici"`
	}
	if err := json.Unmarshal(dati, &grezzo); err != nil || len(grezzo.Profili) != 1 || len(grezzo.Radici) != 1 {
		t.Fatalf("indice scritto: %s (%v)", dati, err)
	}
	for _, c := range []struct {
		nome   string
		dati   []byte
		voluto string
	}{
		{"indice", dati, "data formato pc profili radici zone"},
		{"profilo", grezzo.Profili[0], "attuale cartelleNote nome oneDrive percorso"},
		{"radice", grezzo.Radici[0], "cartellaNota inOneDrive percorso profilo reindirizzata rel tipoUnita unita"},
	} {
		chiavi := chiaviJSON(t, c.dati)
		if strings.Join(chiavi, " ") != c.voluto {
			t.Errorf("chiavi di %s: %v, volute %s", c.nome, chiavi, c.voluto)
		}
		for _, k := range chiavi {
			if l := strings.ToLower(k); strings.Contains(l, "sid") || strings.Contains(l, "serial") {
				t.Errorf("chiave vietata in %s: %s", c.nome, k)
			}
		}
	}
}

func TestRelNellaCopia(t *testing.T) {
	for percorso, rel := range map[string]string{
		`C:\Users\mario\Desktop`: "C/Users/mario/Desktop",
		`d:\`:                    "D",
		`C:/Users/x/`:            "C/Users/x",
		`\\srv\dati\x`:           "Rete/srv/dati/x",
		`\\?\C:\a`:               "C/a",
		`\\.\C:\a`:               "C/a",
		`\\?\UNC\srv\x`:          "Rete/srv/x",
		"/tmp/x":                 "R/tmp/x",
	} {
		if r := RelNellaCopia(percorso); r != rel {
			t.Errorf("RelNellaCopia(%q) = %q, voluto %q", percorso, r, rel)
		}
	}
}
