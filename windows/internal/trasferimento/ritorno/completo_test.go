package ritorno

import (
	"errors"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"lanterna/internal/trasferimento/copia"
	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

func TestAndataERitorno(t *testing.T) { andataERitorno(t, t.TempDir()) }

// Le altre prove girano su un PC finto: qui si guarda che quello vero non sostituisca mai un file e forzi davvero i dati.
func ambienteVero(t *testing.T) {
	amb, dir := AmbienteRitornoVero("prova"), t.TempDir()
	nuovo, cliente := filepath.Join(dir, "nuovo"), filepath.Join(dir, "del cliente")
	for _, p := range []string{nuovo, cliente} {
		if err := os.WriteFile(p, []byte(filepath.Base(p)), 0o666); err != nil {
			t.Fatal("non scrivo i file di prova")
		}
	}
	if err := amb.Rinomina(nuovo, cliente); !errors.Is(err, fs.ErrExist) {
		t.Errorf("rinominare su un nome occupato: codice %d", copia.CodiceWindows(err))
	}
	if b, _ := os.ReadFile(cliente); string(b) != "del cliente" {
		t.Errorf("il file del cliente adesso è %q", b)
	}
	f, _ := os.Create(filepath.Join(dir, "chiuso"))
	f.Close()
	if amb.Sincronizza(f) == nil {
		t.Error("i dati non si forzano sul disco")
	}
}

func TestAmbienteVero(t *testing.T) { ambienteVero(t) }

// andataERitorno copia con Polaris le cartelle di un PC vecchio, che sta in base, e le rimette su quello nuovo: il
// ritorno deve capire da solo quello che ha scritto la copia. Non stampa percorsi, che nella CI contengono il nome
// dell'utente.
func andataERitorno(t *testing.T, base string) {
	casa, foto, dati := filepath.Join(base, "vecchio", "mario"), filepath.Join(base, "vecchio", "Foto di famiglia"), filepath.Join(base, "vecchio", "Gestionale")
	penna := filepath.Join(base, "penna")
	lontano := strings.Repeat("cartella lunga/", 20) + "file.txt"
	creazione := time.Date(2019, 3, 4, 5, 6, 7, 0, time.UTC)
	// Per ogni file del PC vecchio, dove torna. Immagini era stata spostata fuori dal profilo.
	torna := map[string]string{
		casa + "/Documents/lettera.txt":        "Documents/lettera.txt",
		casa + "/Documents/sola lettura.txt":   "Documents/sola lettura.txt",
		casa + "/Documents/" + lontano:         "Documents/" + lontano,
		casa + "/Downloads/scaricato.exe":      "Downloads/scaricato.exe",
		casa + "/Progetti/2024/piano.txt":      "Progetti/2024/piano.txt",
		foto + "/2024/mare.jpg":                "Pictures/2024/mare.jpg",
		dati + "/archivio.db":                  "Dati dal PC vecchio/" + formato.RelNellaCopia(dati) + "/archivio.db",
		casa + "/AppData/Roaming/programma.db": "",
	}
	errori := func(cosa string, p string, err error) {
		if err != nil {
			t.Helper()
			t.Fatalf("%s di %s: codice %d", cosa, filepath.Base(p), copia.CodiceWindows(err))
		}
	}
	for da := range torna {
		p := sistema.PercorsoLungo(filepath.FromSlash(da))
		errori("cartella", p, os.MkdirAll(filepath.Dir(p), 0o777))
		errori("scrittura", p, os.WriteFile(p, []byte(path.Base(da)), 0o666))
		if strings.HasSuffix(da, ".exe") {
			errori("contrassegno", p, sistema.ScriviZona(p, 3))
		}
		errori("date", p, sistema.ImpostaDateCartella(p, creazione, ieri))
	}
	errori("cartella", penna, os.Mkdir(penna, 0o777))
	protetto := filepath.Join(casa, "Documents", "sola lettura.txt")
	errori("attributi", protetto, sistema.ImpostaAttributi(protetto, sistema.AttrSolaLettura))

	amb := copia.AmbienteVero("0.15.0")
	amb.InfoUnita = func(string) (sistema.Unita, error) {
		return sistema.Unita{Radice: `E:\`, Tipo: "rimovibile", FS: "NTFS", Cluster: 4096, Libero: 1 << 40, Totale: 1 << 41}, nil
	}
	amb.Meccanico = func(string) (bool, error) { return false, nil }
	amb.Utenti = func() []copia.Utente {
		return []copia.Utente{{Nome: "mario", Percorso: casa, Attuale: true, Leggibile: true}}
	}
	amb.CartelleNote = func(copia.Utente) map[string]string {
		return map[string]string{"Documents": filepath.Join(casa, "Documents"), "Downloads": filepath.Join(casa, "Downloads"), "Pictures": foto}
	}
	segni := copia.SelezioneIniziale(amb.Utenti(), amb.CartelleNote, nil).Segni
	segni[foto], segni[dati] = true, true
	l := copia.Avvia(copia.Richiesta{Segni: segni, Unita: penna, Nome: "PC vecchio", Verifica: "completa"}, amb)
	select {
	case <-l.Fatto():
	case <-time.After(30 * time.Second):
		t.Fatalf("la copia non finisce: è nella fase %q", l.Stato().Fase)
	}
	s := l.Stato()
	if s.Esito == nil {
		t.Fatal("la copia non ha un esito")
	} else if s.Errore != "" || s.Esito.Stato != formato.StatoOK || s.Esito.Copiati != 7 {
		t.Fatalf("copia con errori (rapporto non scritto: %v): %s", s.Errore != "", s.Esito.Testo)
	}
	cop, ok := formato.Riconosci(s.Cartella)
	if !ok || cop.Origine != formato.OriginePolaris {
		t.Fatal("il ritorno non riconosce la copia")
	}

	x := lavoroProva(t, map[string]string{formato.NomeRapporto: finitaVega})
	x.c.Copia, x.s.Rileggi = cop, true
	t.Cleanup(func() { // le cartelle temporanee si cancellano solo senza sola lettura
		for _, p := range []string{protetto, filepath.Join(cop.Percorso, formato.RelNellaCopia(protetto)), filepath.Join(x.d.Note["Documents"], filepath.Base(protetto))} {
			sistema.ImpostaAttributi(sistema.PercorsoLungo(p), 0)
		}
	})
	letta, err := Esamina(t.Context(), cop.Percorso, x.amb)
	if err != nil {
		t.Fatalf("lettura: codice %d", copia.CodiceWindows(err))
	}
	if len(letta.Profili) != 1 || letta.Profili[0].Nome != "mario" || len(letta.Radici) != 1 || letta.Radici[0].Radice != dati || len(letta.Avvisi) != 0 {
		t.Errorf("letti %d profili, %d cartelle di fuori, %d avvisi", len(letta.Profili), len(letta.Radici), len(letta.Avvisi))
	}
	x.s = letta.Suggerite
	x.s.Rileggi = true
	r := x.finito(x.avvia())
	controllaConteggi(t, r, "COMPLETATO", map[string]int64{"creato": 7})

	file, voluti := x.sulPC(), 0
	for da, a := range torna {
		if a == "" {
			continue
		}
		voluti++
		nome := path.Base(a)
		if file[a] != nome {
			t.Errorf("%s non è al suo posto, o è diverso", nome)
			continue
		}
		p := sistema.PercorsoLungo(filepath.Join(x.d.Profilo, filepath.FromSlash(a)))
		fi, err := os.Lstat(p)
		errori("lettura", p, err)
		if !fi.ModTime().Equal(ieri) {
			t.Errorf("%s: data %v, voluta %v", nome, fi.ModTime(), ieri)
		}
		if runtime.GOOS != "windows" {
			continue
		}
		if g := sistema.Creazione(fi); !g.Equal(creazione) {
			t.Errorf("%s: creazione %v, voluta %v", nome, g, creazione)
		}
		if g := sistema.Attributi(fi)&sistema.AttrSolaLettura != 0; g != strings.HasPrefix(nome, "sola") {
			t.Errorf("%s: sola lettura %v", nome, g)
		}
		if z := sistema.LeggiZona(p); (z == 3) != strings.HasSuffix(da, ".exe") {
			t.Errorf("%s: contrassegno di Internet %d", nome, z)
		}
	}
	if len(file) != voluti {
		t.Errorf("sul PC nuovo %d file, voluti %d", len(file), voluti)
	}

	// Rifatto subito, il ritorno trova tutto al suo posto.
	controllaConteggi(t, x.finito(x.avvia()), "COMPLETATO", map[string]int64{"presente": 7})
}
