package copia

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"syscall"
	"testing"
	"time"

	"lanterna/internal/trasferimento/formato"
	"lanterna/internal/trasferimento/sistema"
)

func scrivi(t *testing.T, p, dati string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(dati), 0o644); err != nil {
		t.Fatal(err)
	}
}

func unitaFinta(fs string, cluster, libero int64) func(string) (sistema.Unita, error) {
	return func(p string) (sistema.Unita, error) {
		return sistema.Unita{Radice: p, Tipo: "rimovibile", FS: fs, Cluster: cluster, Libero: libero, Totale: 1 << 41}, nil
	}
}

// ambienteProva è l'ambiente vero con l'ora fissa (21/12/2026 15:30), nessun utente e una destinazione finta:
// unità rimovibile exFAT, blocchi da 4 KiB, 1 TiB libero, disco del PC non meccanico.
func ambienteProva() Ambiente {
	amb := AmbienteVero("0.14.0")
	amb.PC = "PC-RECEPTION"
	amb.Ora = func() time.Time { return time.Date(2026, 12, 21, 15, 30, 0, 0, time.Local) }
	amb.InfoUnita = unitaFinta("exFAT", 4096, 1<<40)
	amb.Meccanico = func(string) (bool, error) { return false, nil }
	amb.Utenti = func() []Utente { return nil }
	return amb
}

func nulla(int64, string) {}

// analizza prepara la destinazione e analizza la richiesta.
func analizza(t *testing.T, r Richiesta, amb Ambiente) *Piano {
	t.Helper()
	cartella, u, err := ControllaDestinazione(r, amb)
	if err != nil {
		t.Fatal(err)
	}
	p, err := Analizza(context.Background(), r, cartella, u, amb, nulla)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

// copiaPolaris crea in dest una copia fatta da Polaris: rapporto e indice.
func copiaPolaris(t *testing.T, dest, nome string) string {
	t.Helper()
	dir := filepath.Join(dest, nome)
	scrivi(t, filepath.Join(dir, formato.NomeRapporto), "\ufeffSTARNET Polaris 0.14.0 - Rapporto della copia\r\n")
	scrivi(t, filepath.Join(dir, formato.NomeIndice), "{}")
	return dir
}

func sorgenti(v []Voce) []string {
	var s []string
	for _, x := range v {
		s = append(s, x.Sorgente)
	}
	slices.Sort(s)
	return s
}

func TestControllaDestinazione(t *testing.T) {
	base := t.TempDir()
	mario, dest := filepath.Join(base, "mario"), filepath.Join(base, "penna")
	scrivi(t, filepath.Join(mario, "a.txt"), "a")
	if err := os.Mkdir(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	segni := map[string]bool{mario: true}
	staccata := func(a *Ambiente) {
		a.InfoUnita = func(string) (sistema.Unita, error) { return sistema.Unita{}, syscall.Errno(21) }
	}
	diWindows := func(a *Ambiente) {
		a.InfoUnita = func(p string) (sistema.Unita, error) {
			return sistema.Unita{Radice: p, Tipo: "fisso", FS: "NTFS", Libero: 1 << 40, Sistema: true}, nil
		}
	}
	bloccata := func(a *Ambiente) {
		a.Crea = func(string) (*os.File, error) { return nil, syscall.Errno(19) } // ERROR_WRITE_PROTECT
	}
	casi := []struct {
		nome   string
		r      Richiesta
		cambia func(*Ambiente)
		vuole  string
	}{
		{"niente da copiare", Richiesta{Unita: dest}, nil, "Non hai scelto nessuna cartella da copiare."},
		{"solo cartelle tolte", Richiesta{Segni: map[string]bool{mario: false}, Unita: dest}, nil,
			"Non hai scelto nessuna cartella da copiare."},
		{"destinazione non scelta", Richiesta{Segni: segni, Unita: " "}, nil,
			"Scegli dove copiare: collega una penna o un disco esterno."},
		{"unità staccata", Richiesta{Segni: segni, Unita: dest}, staccata,
			"La destinazione " + dest + " non è raggiungibile: controlla che l'unità sia collegata."},
		{"destinazione dentro la selezione", Richiesta{Segni: map[string]bool{base: true}, Unita: dest}, nil,
			"La destinazione è dentro una delle cartelle da copiare (" + base + "): scegli un'altra unità."},
		{"disco di Windows", Richiesta{Segni: segni, Unita: dest}, diWindows,
			"è il disco di Windows: la copia va fatta su un'unità esterna"},
		{"penna bloccata", Richiesta{Segni: segni, Unita: dest}, bloccata, "La destinazione " + dest +
			" è protetta da scrittura: non posso scrivere sulla destinazione. Se la penna ha un selettore di blocco, " +
			"spostalo e riprova."},
	}
	for _, c := range casi {
		t.Run(c.nome, func(t *testing.T) {
			amb := ambienteProva()
			if c.cambia != nil {
				c.cambia(&amb)
			}
			cartella, _, err := ControllaDestinazione(c.r, amb)
			if err == nil || !strings.Contains(err.Error(), c.vuole) {
				t.Fatalf("errore %v, voglio %q", err, c.vuole)
			}
			if cartella != "" {
				t.Errorf("cartella %q insieme all'errore", cartella)
			}
			if voci, _ := os.ReadDir(dest); len(voci) > 0 {
				t.Errorf("sulla destinazione è rimasto %s", voci[0].Name())
			}
		})
	}

	nuova := func(t *testing.T, r Richiesta, nome string) {
		t.Helper()
		cartella, u, err := ControllaDestinazione(r, ambienteProva())
		if err != nil {
			t.Fatal(err)
		}
		if want := filepath.Join(dest, nome); cartella != want {
			t.Errorf("cartella %q, voglio %q", cartella, want)
		}
		if u.Tipo != "rimovibile" || u.FS != "exFAT" {
			t.Errorf("unità %+v", u)
		}
		// Creata e vuota: la prova di scrittura non lascia niente.
		if voci, err := os.ReadDir(cartella); err != nil || len(voci) != 0 {
			t.Errorf("cartella della copia: %v, %d voci", err, len(voci))
		}
		if err := os.Remove(cartella); err != nil {
			t.Fatal(err)
		}
	}
	t.Run("copia nuova con il nome del PC", func(t *testing.T) {
		nuova(t, Richiesta{Segni: segni, Unita: dest}, "SalvaDati_PC-RECEPTION_2026-12-21_1530")
	})
	// Come nel vecchio Vega contano solo le cartelle scelte per intero e non la radice di un'unità: lì l'analisi salta
	// da sola le cartelle SalvaDati_.
	t.Run("solo i file sciolti della cartella che contiene la destinazione", func(t *testing.T) {
		nuova(t, Richiesta{Sciolti: map[string]bool{base: true}, Unita: dest}, "SalvaDati_PC-RECEPTION_2026-12-21_1530")
	})
	t.Run("radice di un'unità", func(t *testing.T) {
		radice := filepath.VolumeName(dest) + string(filepath.Separator)
		nuova(t, Richiesta{Segni: map[string]bool{radice: true}, Unita: dest}, "SalvaDati_PC-RECEPTION_2026-12-21_1530")
	})
	t.Run("copia da aggiornare che non si può scrivere", func(t *testing.T) {
		if runtime.GOOS == "windows" || os.Geteuid() == 0 {
			t.Skip("qui i permessi della cartella non fermano la scrittura")
		}
		vecchia := copiaPolaris(t, dest, "SalvaDati_PC-RECEPTION_2026-12-20_1000")
		if err := os.Chmod(vecchia, 0o555); err != nil {
			t.Fatal(err)
		}
		defer os.Chmod(vecchia, 0o755)
		_, _, err := ControllaDestinazione(Richiesta{Segni: segni, Unita: dest, Aggiorna: vecchia}, ambienteProva())
		if err == nil || !strings.Contains(err.Error(), "scrivere sulla destinazione") {
			t.Fatalf("errore %v, voglio quello della prova di scrittura", err)
		}
		if _, err := os.Lstat(filepath.Join(vecchia, ".polaris-prova")); !errors.Is(err, fs.ErrNotExist) {
			t.Errorf(".polaris-prova è rimasto: %v", err)
		}
	})
}

func TestCopiaDaAggiornare(t *testing.T) {
	base := t.TempDir()
	mario, dest := filepath.Join(base, "mario"), filepath.Join(base, "penna")
	scrivi(t, filepath.Join(mario, "a.txt"), "a")
	finta := filepath.Join(dest, "SalvaDati_finta")
	if err := os.MkdirAll(finta, 0o755); err != nil {
		t.Fatal(err)
	}
	casi := []struct{ aggiorna, vuole string }{
		{finta, "La copia da aggiornare non è valida."},
		{copiaPolaris(t, dest, "Altro"), "La copia da aggiornare non è valida."},
		{copiaPolaris(t, filepath.Join(base, "altrove"), "SalvaDati_PC_2026-12-20_1000"),
			"La copia da aggiornare non è valida."},
		{filepath.Join(dest, "SalvaDati_PC_2026-11-01_0900"),
			"La copia SalvaDati_PC_2026-11-01_0900 non c'è più su " + dest + "."},
	}
	for _, c := range casi {
		r := Richiesta{Segni: map[string]bool{mario: true}, Unita: dest, Aggiorna: c.aggiorna}
		if _, _, err := ControllaDestinazione(r, ambienteProva()); err == nil || err.Error() != c.vuole {
			t.Errorf("%s: errore %v, voglio %q", c.aggiorna, err, c.vuole)
		}
	}
}

func TestNomeInAnalisi(t *testing.T) {
	base := t.TempDir()
	mario, dest := filepath.Join(base, "mario"), filepath.Join(base, "penna")
	scrivi(t, filepath.Join(mario, "a.txt"), "a")
	if err := os.MkdirAll(filepath.Join(dest, "SalvaDati_Studio_Rossi_2026-12-21_1530"), 0o755); err != nil {
		t.Fatal(err)
	}
	amb := ambienteProva()
	r := Richiesta{Segni: map[string]bool{mario: true}, Unita: dest, Nome: "Studio Rossi"}
	p := analizza(t, r, amb)
	if want := filepath.Join(dest, "SalvaDati_Studio_Rossi_2026-12-21_1531"); p.Cartella != want || !p.Nuova {
		t.Errorf("cartella %q (nuova %v), voglio %q nuova", p.Cartella, p.Nuova, want)
	}

	iso := filepath.Join(dest, "SalvaDati_PC_2026-12-01_0900")
	scrivi(t, filepath.Join(iso, formato.NomeManifestoMD5), "")
	r.Aggiorna = iso
	const noISO = "Le copie fatte da SalvaDati.iso non si aggiornano: fai una copia nuova."
	if _, _, err := ControllaDestinazione(r, amb); err == nil || err.Error() != noISO {
		t.Errorf("copia dell'ISO: errore %v, voglio %q", err, noISO)
	}

	r.Aggiorna = copiaPolaris(t, dest, "SalvaDati_PC-RECEPTION_2026-12-20_1000")
	if p = analizza(t, r, amb); p.Cartella != r.Aggiorna || p.Nuova {
		t.Errorf("aggiornamento: cartella %q (nuova %v), voglio %q", p.Cartella, p.Nuova, r.Aggiorna)
	}
}

func TestAnalizza(t *testing.T) {
	base := t.TempDir()
	mario, dest := filepath.Join(base, "mario"), filepath.Join(base, "penna")
	doc := filepath.Join(mario, "Documenti")
	scrivi(t, filepath.Join(mario, "NTUSER.DAT"), strings.Repeat("r", 100))
	scrivi(t, filepath.Join(mario, "ntuser.dat.LOG1"), strings.Repeat("r", 50))
	scrivi(t, filepath.Join(doc, "a.txt"), strings.Repeat("a", 10))
	scrivi(t, filepath.Join(doc, "~$a.docx"), strings.Repeat("o", 162))
	scrivi(t, filepath.Join(doc, "~$grosso.docx"), strings.Repeat("g", 5000))
	scrivi(t, filepath.Join(mario, "AppData", "Local", "x"), "x")
	if err := os.Mkdir(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(mario, "link")
	if err := os.Symlink(doc, link); err != nil {
		t.Skipf("link simbolici non permessi qui: %v", err)
	}
	r := Richiesta{Segni: map[string]bool{mario: true, filepath.Join(mario, "AppData"): false}, Unita: dest}
	p := analizza(t, r, ambienteProva())

	if got, want := sorgenti(p.File), []string{filepath.Join(doc, "a.txt"), filepath.Join(doc, "~$grosso.docx")}; !slices.Equal(got, want) {
		t.Errorf("File %q, voglio %q", got, want)
	}
	for _, v := range p.File {
		if v.Rel != formato.RelNellaCopia(v.Sorgente) || v.Byte != map[string]int64{"a.txt": 10, "~$grosso.docx": 5000}[filepath.Base(v.Sorgente)] {
			t.Errorf("voce %+v", v)
		}
	}
	esclusi := map[string]string{}
	for _, e := range p.Esclusi {
		esclusi[filepath.Base(e.Percorso)] = e.Regola
	}
	if want := map[string]string{"NTUSER.DAT": testoRegistro, "ntuser.dat.LOG1": testoRegistro, "~$a.docx": testoOffice}; !maps.Equal(esclusi, want) {
		t.Errorf("Esclusi %v, voglio %v", esclusi, want)
	}
	if !slices.Equal(p.Collegamenti, []string{link}) {
		t.Errorf("Collegamenti %q, voglio %q", p.Collegamenti, link)
	}
	if got := sorgenti(p.Cartelle); !slices.Equal(got, []string{mario, doc}) {
		t.Errorf("Cartelle %q, voglio la radice e Documenti (AppData non si visita)", got)
	}
	if p.Trovati != 5 || p.ByteTrovati != 100+50+10+162+5000 {
		t.Errorf("trovati %d file, %d byte; voglio 5 e 5322", p.Trovati, p.ByteTrovati)
	}
	if len(p.Indice.Radici) != 1 || p.Indice.Radici[0].Percorso != mario || p.Indice.Radici[0].Rel != formato.RelNellaCopia(mario) {
		t.Errorf("radici dell'indice %+v", p.Indice.Radici)
	}
	if p.Indice.Formato != 1 || p.Indice.PC != "PC-RECEPTION" || !p.Indice.Data.Equal(ambienteProva().Ora()) {
		t.Errorf("indice %+v", p.Indice)
	}
	if p.Parallelo != 4 || len(p.Avvisi) != 0 || len(p.NonLette) != 0 || len(p.SoloOnline) != 0 || len(p.Presenti) != 0 {
		t.Errorf("parallelo %d, avvisi %v, non lette %v, solo online %v, presenti %v", p.Parallelo, p.Avvisi,
			p.NonLette, p.SoloOnline, p.Presenti)
	}
}

// Selezione con il trattino: AppData si visita solo per arrivare a Roaming, i suoi file sciolti restano fuori;
// Documenti senza i suoi file sciolti ma con le sottocartelle.
func TestSelezioneParziale(t *testing.T) {
	base := t.TempDir()
	mario, dest := filepath.Join(base, "mario"), filepath.Join(base, "penna")
	appData, roaming, doc := filepath.Join(mario, "AppData"), filepath.Join(mario, "AppData", "Roaming"), filepath.Join(mario, "Documenti")
	for _, f := range []string{filepath.Join(mario, "a.txt"), filepath.Join(appData, "sciolto.dat"),
		filepath.Join(appData, "Local", "x"), filepath.Join(roaming, "r.txt"), filepath.Join(doc, "d.txt"),
		filepath.Join(doc, "sotto", "s.txt")} {
		scrivi(t, f, "x")
	}
	if err := os.Mkdir(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	r := Richiesta{Segni: map[string]bool{mario: true, appData: false, roaming: true}, Sciolti: map[string]bool{doc: false},
		Unita: dest}
	p := analizza(t, r, ambienteProva())
	if got, want := sorgenti(p.File), []string{filepath.Join(roaming, "r.txt"), filepath.Join(doc, "sotto", "s.txt"),
		filepath.Join(mario, "a.txt")}; !slices.Equal(got, want) {
		t.Errorf("File %q, voglio %q", got, want)
	}
	if got, want := sorgenti(p.Cartelle), []string{mario, appData, roaming, doc, filepath.Join(doc, "sotto")}; !slices.Equal(got, want) {
		t.Errorf("Cartelle %q, voglio %q", got, want)
	}
	if p.Trovati != 3 {
		t.Errorf("trovati %d, voglio 3: i file sciolti non scelti non si contano", p.Trovati)
	}
}

func TestIndice(t *testing.T) {
	base := t.TempDir()
	mario, anna, luca := filepath.Join(base, "Users", "mario"), filepath.Join(base, "Users", "anna"), filepath.Join(base, "Users", "luca")
	documenti := filepath.Join(mario, "Documenti")
	scrivania := filepath.Join(base, "Altrove", "Scrivania")
	foto := filepath.Join(mario, "OneDrive", "Foto")
	condivisa, lavoro := filepath.Join(base, "Condivisa"), filepath.Join(base, "Luca", "Scrivania", "Lavoro")
	for _, d := range []string{documenti, scrivania, foto, filepath.Join(condivisa, "Anna"), lavoro, filepath.Join(base, "Users", "pino")} {
		scrivi(t, filepath.Join(d, "x.txt"), "x")
	}
	dest := filepath.Join(base, "penna")
	if err := os.Mkdir(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	amb := ambienteProva()
	amb.Utenti = func() []Utente {
		return []Utente{{Nome: "anna", Percorso: anna, Leggibile: true}, {Nome: "mario", Percorso: mario, Attuale: true, Leggibile: true},
			{Nome: "luca", Percorso: luca, Leggibile: true}, {Nome: "pino", Percorso: filepath.Join(base, "Users", "pino"), Leggibile: true}}
	}
	// Anna e Luca c'entrano solo per le cartelle reindirizzate: la cartella scelta contiene Documenti di Anna e sta
	// dentro la Scrivania di Luca. Pino non c'entra.
	note := map[string]map[string]string{
		"mario": {"Documents": documenti, "Desktop": scrivania},
		"anna":  {"Documents": filepath.Join(condivisa, "Anna")},
		"luca":  {"Desktop": filepath.Join(base, "Luca", "Scrivania")},
	}
	amb.CartelleNote = func(u Utente) map[string]string { return note[u.Nome] }
	segni := map[string]bool{documenti: true, scrivania: true, foto: true, condivisa: true, lavoro: true}
	p := analizza(t, Richiesta{Segni: segni, Unita: dest}, amb)

	var nomi []string
	for _, x := range p.Indice.Profili {
		nomi = append(nomi, x.Nome)
		if !maps.Equal(x.Note, note[x.Nome]) || x.Attuale != (x.Nome == "mario") {
			t.Errorf("profilo %+v", x)
		}
	}
	if !slices.Equal(nomi, []string{"anna", "mario", "luca"}) {
		t.Errorf("profili %q, voglio anna, mario e luca", nomi)
	}
	radici := map[string]formato.Radice{}
	for _, r := range p.Indice.Radici {
		radici[r.Percorso] = r
	}
	radice := func(p string) formato.Radice {
		return formato.Radice{Percorso: p, Rel: formato.RelNellaCopia(p), Unita: filepath.VolumeName(p), TipoUnita: "rimovibile", Profilo: "mario"}
	}
	rd, rs, rf, rc, rl := radice(documenti), radice(scrivania), radice(foto), radice(condivisa), radice(lavoro)
	rd.CartellaNota = "Documents"
	rs.CartellaNota, rs.Reindirizzata = "Desktop", true
	rf.InOneDrive = true
	rc.Profilo, rl.Profilo = "", ""
	if want := map[string]formato.Radice{documenti: rd, scrivania: rs, foto: rf, condivisa: rc, lavoro: rl}; !maps.Equal(radici, want) {
		t.Errorf("radici\n%+v\nvoglio\n%+v", radici, want)
	}
}

// Chi sceglie un profilo intero crede di copiare anche le cartelle che Windows tiene altrove: se non sono scelte lo si dice.
func TestCartelleFuoriDalProfilo(t *testing.T) {
	base := t.TempDir()
	mario, anna, dati := filepath.Join(base, "Users", "mario"), filepath.Join(base, "Users", "anna"), filepath.Join(base, "Dati")
	documenti, foto, server := filepath.Join(dati, "Documenti"), filepath.Join(base, "Foto"), `\\server\mario\Musica`
	for _, dir := range []string{filepath.Join(mario, "Desktop"), anna, documenti, foto} {
		scrivi(t, filepath.Join(dir, "x.txt"), "x")
	}
	amb := ambienteProva()
	amb.Utenti = func() []Utente { return []Utente{{Nome: "mario", Percorso: mario}, {Nome: "anna", Percorso: anna}} }
	amb.CartelleNote = func(u Utente) map[string]string {
		if u.Nome == "anna" {
			return map[string]string{"Desktop": filepath.Join(anna, "Desktop")}
		}
		return map[string]string{"Desktop": filepath.Join(mario, "Desktop"), "Documents": documenti, "Music": server, "Pictures": foto}
	}
	for i, x := range []struct {
		segni  map[string]bool
		volute []string
	}{
		{map[string]bool{mario: true}, []string{documenti, foto, server}},
		{map[string]bool{filepath.Join(base, "Users"): true, dati: true}, []string{foto, server}},
		{map[string]bool{mario: true, dati: true, documenti: false, foto: true}, []string{server}}, // Documenti tolti apposta
		{map[string]bool{filepath.Join(mario, "Desktop"): true}, nil},                              // non il profilo intero
		{map[string]bool{anna: true}, nil},
	} {
		dest := filepath.Join(base, fmt.Sprintf("penna%d", i))
		if err := os.Mkdir(dest, 0o755); err != nil {
			t.Fatal(err)
		}
		p := analizza(t, Richiesta{Segni: x.segni, Unita: dest}, amb)
		if !slices.Equal(p.Fuori, x.volute) {
			t.Errorf("%d: fuori %q, volute %q", i, p.Fuori, x.volute)
		}
		if len(x.volute) == 0 {
			if len(p.Avvisi) != 0 {
				t.Errorf("%d: avvisi %+v", i, p.Avvisi)
			}
			continue
		}
		if len(p.Avvisi) != 1 || p.Avvisi[0].ID != "fuori" || !strings.HasSuffix(p.Avvisi[0].Testo, ": "+strings.Join(x.volute, ", ")+".") ||
			!strings.Contains(strings.Join(p.Avvisi[0].Passi, ""), "restano sul server") {
			t.Errorf("%d: avvisi %+v", i, p.Avvisi)
		}
	}
	if a := avvisi(&Piano{Fuori: []string{documenti}}, "E:", false); len(a) != 1 || strings.Contains(strings.Join(a[0].Passi, ""), "server") {
		t.Errorf("senza cartelle su un server: %+v", a)
	}
}

// Una cartella scelta che contiene dei profili li porta tutti nell'indice.
func TestIndiceProfiliSotto(t *testing.T) {
	base := t.TempDir()
	utenti, dest := filepath.Join(base, "Users"), filepath.Join(base, "penna")
	for _, d := range []string{filepath.Join(utenti, "anna"), filepath.Join(utenti, "mario"), filepath.Join(base, "Altri", "zeno")} {
		scrivi(t, filepath.Join(d, "x.txt"), "x")
	}
	if err := os.Mkdir(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	amb := ambienteProva()
	amb.Utenti = func() []Utente {
		return []Utente{{Nome: "anna", Percorso: filepath.Join(utenti, "anna")}, {Nome: "mario", Percorso: filepath.Join(utenti, "mario")},
			{Nome: "zeno", Percorso: filepath.Join(base, "Altri", "zeno")}}
	}
	p := analizza(t, Richiesta{Segni: map[string]bool{utenti: true}, Unita: dest}, amb)
	var nomi []string
	for _, x := range p.Indice.Profili {
		nomi = append(nomi, x.Nome)
	}
	if !slices.Equal(nomi, []string{"anna", "mario"}) || len(p.Indice.Radici) != 1 || p.Indice.Radici[0].Profilo != "" {
		t.Errorf("profili %q, radici %+v; voglio anna e mario, e la radice di nessuno", nomi, p.Indice.Radici)
	}
}

func TestAnalisiInterrotta(t *testing.T) {
	base := t.TempDir()
	mario, dest := filepath.Join(base, "mario"), filepath.Join(base, "penna")
	scrivi(t, filepath.Join(mario, "a.txt"), "a")
	if err := os.Mkdir(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	r := Richiesta{Segni: map[string]bool{mario: true}, Unita: dest}
	amb := ambienteProva()
	cartella, u, err := ControllaDestinazione(r, amb)
	if err != nil {
		t.Fatal(err)
	}
	ctx, annulla := context.WithCancel(context.Background())
	annulla()
	if p, err := Analizza(ctx, r, cartella, u, amb, nulla); p != nil || !errors.Is(err, context.Canceled) {
		t.Errorf("piano %v, errore %v; voglio l'analisi interrotta", p, err)
	}
}

func TestCartelleNote(t *testing.T) {
	casa := t.TempDir()
	for _, d := range []string{"Documents", "Pictures"} {
		if err := os.Mkdir(filepath.Join(casa, d), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	scrivi(t, filepath.Join(casa, "Music"), "non è una cartella")
	want := map[string]string{"Documents": filepath.Join(casa, "Documents"), "Pictures": filepath.Join(casa, "Pictures")}
	// Fuori da Windows anche per l'utente attuale valgono le cartelle con il nome predefinito.
	for _, attuale := range []bool{false, true} {
		if runtime.GOOS == "windows" && attuale {
			continue // su Windows lo prova TestCartelleNoteWindows
		}
		if got := cartelleNote(Utente{Nome: "anna", Percorso: casa, Attuale: attuale}); !maps.Equal(got, want) {
			t.Errorf("attuale %v: cartelle note %v, voglio %v", attuale, got, want)
		}
	}
}

func TestAnalisiNonLette(t *testing.T) {
	base := t.TempDir()
	sparita, unFile, dest := filepath.Join(base, "sparita"), filepath.Join(base, "file.txt"), filepath.Join(base, "penna")
	scrivi(t, unFile, "x")
	if err := os.Mkdir(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	p := analizza(t, Richiesta{Segni: map[string]bool{sparita: true, unFile: true}, Unita: dest}, ambienteProva())
	want := []Problema{
		{Causa: "altro", Percorso: unFile, Cartella: true, Quando: "analisi", Messaggio: "non è una cartella"},
		{Causa: "sparito", Percorso: sparita, Cartella: true, Quando: "analisi", Codice: 2, Messaggio: syscall.Errno(2).Error()},
	}
	if !slices.Equal(p.NonLette, want) {
		t.Errorf("non lette\n%+v\nvoglio\n%+v", p.NonLette, want)
	}
	if len(p.Cartelle) != 0 || len(p.Indice.Radici) != 2 {
		t.Errorf("cartelle %v, radici dell'indice %d", p.Cartelle, len(p.Indice.Radici))
	}

	if runtime.GOOS == "windows" || os.Geteuid() == 0 {
		t.Skip("qui i permessi della cartella non fermano la lettura")
	}
	chiusa := filepath.Join(base, "mario", "chiusa")
	scrivi(t, filepath.Join(chiusa, "a.txt"), "a")
	if err := os.Chmod(chiusa, 0); err != nil {
		t.Fatal(err)
	}
	defer os.Chmod(chiusa, 0o755)
	p = analizza(t, Richiesta{Segni: map[string]bool{filepath.Join(base, "mario"): true}, Unita: dest}, ambienteProva())
	if len(p.NonLette) != 1 || p.NonLette[0].Percorso != chiusa || !p.NonLette[0].Cartella || p.NonLette[0].Codice != uint32(syscall.EACCES) {
		t.Errorf("non lette %+v, voglio la cartella chiusa", p.NonLette)
	}
}

// Due file con lo stesso nome a meno delle maiuscole sarebbero un file solo sulla destinazione (§5.3 di motore.md):
// si copia il primo e l'altro resta fuori con la causa «nome».
func TestNomiUgualiMaiuscole(t *testing.T) {
	base := t.TempDir()
	mario, dest := filepath.Join(base, "mario"), filepath.Join(base, "penna")
	scrivi(t, filepath.Join(mario, "Nota.txt"), "1")
	scrivi(t, filepath.Join(mario, "nota.txt"), "22")
	if voci, _ := os.ReadDir(mario); len(voci) != 2 {
		t.Skip("qui maiuscole e minuscole sono lo stesso nome")
	}
	if err := os.Mkdir(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	p := analizza(t, Richiesta{Segni: map[string]bool{mario: true}, Unita: dest}, ambienteProva())
	if got := sorgenti(p.File); !slices.Equal(got, []string{filepath.Join(mario, "Nota.txt")}) {
		t.Errorf("File %q", got)
	}
	want := []Problema{{Causa: "nome", Percorso: filepath.Join(mario, "nota.txt"), Byte: 2, Quando: "analisi",
		Messaggio: "nella stessa cartella c'è già lo stesso nome, diverso solo per maiuscole e minuscole"}}
	if !slices.Equal(p.NonLette, want) || p.Trovati != 2 {
		t.Errorf("problemi %+v, trovati %d", p.NonLette, p.Trovati)
	}
}

func TestAggiornaGiaPresenti(t *testing.T) {
	base := t.TempDir()
	mario, dest := filepath.Join(base, "mario"), filepath.Join(base, "penna")
	uguale, cambiato, nuovo := filepath.Join(mario, "Uguale.txt"), filepath.Join(mario, "cambiato.txt"), filepath.Join(mario, "nuovo.txt")
	scrivi(t, uguale, "uguale")
	scrivi(t, cambiato, "versione nuova")
	scrivi(t, nuovo, "nuovo")
	vecchia := copiaPolaris(t, dest, "SalvaDati_PC-RECEPTION_2026-12-20_1000")
	nella := func(p string) string { return filepath.Join(vecchia, filepath.FromSlash(formato.RelNellaCopia(p))) }
	// Nella copia il nome può avere altre maiuscole: per Windows è lo stesso file.
	scrivi(t, filepath.Join(filepath.Dir(nella(uguale)), "uguale.TXT"), "uguale")
	scrivi(t, nella(cambiato), "vecchia")
	quando := time.Now().Add(-time.Hour).Truncate(time.Second)
	for _, p := range []string{uguale, filepath.Join(filepath.Dir(nella(uguale)), "uguale.TXT"), cambiato, nella(cambiato)} {
		if err := os.Chtimes(p, quando, quando); err != nil {
			t.Fatal(err)
		}
	}
	manifesto := ""
	for _, p := range []string{uguale, cambiato} {
		manifesto += formato.Riga{Rel: formato.RelNellaCopia(p), Impronta: strings.Repeat("ab", 32), Riletto: true}.String()
	}
	scrivi(t, filepath.Join(vecchia, formato.NomeManifesto), manifesto)
	r := Richiesta{Segni: map[string]bool{mario: true}, Unita: dest, Aggiorna: vecchia}
	p := analizza(t, r, ambienteProva())
	if got := sorgenti(p.Presenti); !slices.Equal(got, []string{uguale}) {
		t.Errorf("Presenti %q", got)
	}
	if got := sorgenti(p.File); !slices.Equal(got, []string{cambiato, nuovo}) {
		t.Errorf("File %q", got)
	}
	if r := p.Manifesto[formato.ChiaveRel(formato.RelNellaCopia(uguale))]; !r.Riletto {
		t.Errorf("nel manifesto %+v", r)
	}

	// Senza impronta non si sa se quello nella copia è intero: si ricopia.
	if err := os.Remove(filepath.Join(vecchia, formato.NomeManifesto)); err != nil {
		t.Fatal(err)
	}
	if p := analizza(t, r, ambienteProva()); len(p.Presenti) != 0 || len(p.File) != 3 {
		t.Errorf("senza manifesto: presenti %q, da copiare %q", sorgenti(p.Presenti), sorgenti(p.File))
	}
}

func TestAvvisoSpazio(t *testing.T) {
	base := t.TempDir()
	mario, dest := filepath.Join(base, "mario"), filepath.Join(base, "penna")
	scrivi(t, filepath.Join(mario, "a.txt"), strings.Repeat("a", 10))
	scrivi(t, filepath.Join(mario, "sotto", "b.bin"), strings.Repeat("b", 5000))
	if err := os.Mkdir(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	// Con blocchi da 4 KiB: 2 cartelle (mario e sotto) da un blocco, a.txt in un blocco, b.bin in due.
	const serve = 2*4096 + 4096 + 2*4096
	r := Richiesta{Segni: map[string]bool{mario: true}, Unita: dest}
	for _, libero := range []int64{serve + 8<<20 - 1, serve + 8<<20} {
		amb := ambienteProva()
		amb.InfoUnita = unitaFinta("exFAT", 4096, libero)
		p := analizza(t, r, amb)
		if libero == serve+8<<20 {
			if len(p.Avvisi) != 0 {
				t.Errorf("libero %d: avvisi %+v, non ne voglio", libero, p.Avvisi)
			}
			continue
		}
		testo := fmt.Sprintf("Le cartelle scelte occupano circa %s, su %s ce ne sono %s liberi: mancano circa %s.",
			formato.Dimensione(serve), dest, formato.Dimensione(libero), formato.Dimensione(1))
		if len(p.Avvisi) != 1 || p.Avvisi[0].ID != "spazio" || p.Avvisi[0].Titolo != "Sulla destinazione non c'è abbastanza spazio" ||
			p.Avvisi[0].Testo != testo || len(p.Avvisi[0].Passi) != 2 || !strings.Contains(p.Avvisi[0].Passi[1], "Polaris copia quello che entra") {
			t.Errorf("libero %d: avvisi %+v, voglio «spazio» con %q", libero, p.Avvisi, testo)
		}
	}

	piccoli := filepath.Join(base, "piccoli")
	for i := range 20 {
		scrivi(t, filepath.Join(piccoli, fmt.Sprintf("f%02d.txt", i)), strings.Repeat("p", 100))
	}
	amb := ambienteProva()
	amb.InfoUnita = unitaFinta("exFAT", 64<<10, 1<<20)
	p := analizza(t, Richiesta{Segni: map[string]bool{piccoli: true}, Unita: dest}, amb)
	if len(p.Avvisi) != 1 || p.Avvisi[0].ID != "spazio" || len(p.Avvisi[0].Passi) != 3 || !strings.Contains(p.Avvisi[0].Passi[2], "blocchi da") {
		t.Errorf("blocchi da 64 KiB: avvisi %+v, voglio «spazio» con la nota sui blocchi", p.Avvisi)
	}

	// Con tanti file crescono anche il manifesto e gli elenchi: 1 MiB, più 1 KiB per ogni file.
	tanti := &Piano{Unita: sistema.Unita{Cluster: 4096, Libero: 21<<20 - 1}, File: make([]Voce, 15<<10), Presenti: make([]Voce, 5<<10)}
	if a := avvisi(tanti, "E:", false); len(a) != 1 || a[0].ID != "spazio" {
		t.Errorf("20.480 file e quasi 21 MiB liberi: avvisi %+v", a)
	}
	tanti.Unita.Libero++
	if a := avvisi(tanti, "E:", false); len(a) != 0 {
		t.Errorf("20.480 file e 21 MiB liberi: avvisi %+v", a)
	}
}

func TestAvvisoFAT32(t *testing.T) {
	base := t.TempDir()
	mario, dest := filepath.Join(base, "mario"), filepath.Join(base, "penna")
	scrivi(t, filepath.Join(mario, "a.txt"), "a")
	f, err := os.Create(filepath.Join(mario, "disco.vhdx"))
	if err != nil {
		t.Fatal(err)
	}
	if err := f.Truncate(5 << 30); err != nil {
		t.Fatal(err)
	}
	f.Close()
	if err := os.Mkdir(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	r := Richiesta{Segni: map[string]bool{mario: true}, Unita: dest}

	// Su FAT32 il file da 5 GB non entra nel conto dello spazio: con 1 GiB libero c'è solo l'avviso «fat32».
	amb := ambienteProva()
	amb.InfoUnita = unitaFinta("FAT32", 32<<10, 1<<30)
	p := analizza(t, r, amb)
	testo := fmt.Sprintf("%s è formattata FAT32, che non accetta file più grandi di 4 GB. Resterebbero fuori 1 file (%s).",
		dest, formato.Dimensione(5<<30))
	if len(p.Avvisi) != 1 || p.Avvisi[0].ID != "fat32" || p.Avvisi[0].Titolo != "1 file oltre i 4 GB non possono stare su questa unità" ||
		p.Avvisi[0].Testo != testo || len(p.Avvisi[0].Passi) != 3 || !strings.Contains(p.Avvisi[0].Passi[0], "convert "+dest+" /FS:NTFS") {
		t.Errorf("FAT32: avvisi %+v", p.Avvisi)
	}
	if len(p.File) != 2 {
		t.Errorf("File %d, voglio 2: il file grande lo salta il motore", len(p.File))
	}

	// Su exFAT il file entra nel conto: con 1 GiB libero manca spazio, e niente «fat32».
	amb.InfoUnita = unitaFinta("exFAT", 32<<10, 1<<30)
	if p = analizza(t, r, amb); len(p.Avvisi) != 1 || p.Avvisi[0].ID != "spazio" {
		t.Errorf("exFAT: avvisi %+v, voglio solo «spazio»", p.Avvisi)
	}
}

func TestSoloOnline(t *testing.T) {
	base := t.TempDir()
	mario, dest := filepath.Join(base, "mario"), filepath.Join(base, "penna")
	online, locale := filepath.Join(mario, "online.docx"), filepath.Join(mario, "locale.txt")
	scrivi(t, online, strings.Repeat("o", 100))
	scrivi(t, locale, "l")
	if err := os.Mkdir(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, scarica := range []bool{false, true} {
		amb := ambienteProva()
		amb.Attributi = func(fi fs.FileInfo) uint32 {
			if fi.Name() == "online.docx" {
				return 0x400000 // FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS
			}
			return 0
		}
		p := analizza(t, Richiesta{Segni: map[string]bool{mario: true}, Unita: dest, OneDrive: scarica}, amb)
		file, solo := []string{locale}, []string{online}
		if scarica {
			file, solo = []string{locale, online}, nil
		}
		if !slices.Equal(sorgenti(p.File), file) || !slices.Equal(sorgenti(p.SoloOnline), solo) || p.Trovati != 2 {
			t.Errorf("scarica %v: File %q, SoloOnline %q, trovati %d", scarica, sorgenti(p.File), sorgenti(p.SoloOnline), p.Trovati)
		}
	}
}

type infoFinta struct {
	byte     int64
	modifica time.Time
	cartella bool
}

func (f infoFinta) Name() string       { return "x" }
func (f infoFinta) Size() int64        { return f.byte }
func (f infoFinta) Mode() fs.FileMode  { return 0 }
func (f infoFinta) ModTime() time.Time { return f.modifica }
func (f infoFinta) IsDir() bool        { return f.cartella }
func (f infoFinta) Sys() any           { return nil }

func TestGiaPresente(t *testing.T) {
	ora := time.Date(2026, 12, 21, 15, 30, 0, 0, time.UTC)
	v := Voce{Byte: 10, Modifica: ora}
	casi := []struct {
		fi    infoFinta
		fat   bool
		vuole bool
	}{
		{infoFinta{10, ora.Add(2 * time.Second), false}, false, true},
		{infoFinta{10, ora.Add(-2 * time.Second), false}, false, true},
		{infoFinta{10, ora.Add(2020 * time.Millisecond), false}, false, false},
		{infoFinta{10, ora.Add(time.Hour), false}, true, true},
		{infoFinta{10, ora.Add(-time.Hour - 2*time.Second), false}, true, true},
		{infoFinta{10, ora.Add(time.Hour), false}, false, false},
		{infoFinta{10, ora.Add(time.Hour + 2020*time.Millisecond), false}, true, false},
		{infoFinta{11, ora, false}, false, false},
		{infoFinta{10, ora, true}, false, false},
	}
	for _, c := range casi {
		if got := GiaPresente(v, c.fi, c.fat); got != c.vuole {
			t.Errorf("%d byte, %v dopo, FAT %v, cartella %v: %v, voglio %v", c.fi.byte, c.fi.modifica.Sub(ora), c.fat,
				c.fi.cartella, got, c.vuole)
		}
	}
}

func TestScegliParallelo(t *testing.T) {
	casi := []struct {
		scelto    int
		meccanico bool
		vuole     int
	}{{0, false, 4}, {0, true, 2}, {-3, false, 4}, {20, false, 16}, {20, true, 16}, {1, false, 1}, {1, true, 1}, {7, true, 7}}
	for _, c := range casi {
		if got := ScegliParallelo(c.scelto, c.meccanico); got != c.vuole {
			t.Errorf("ScegliParallelo(%d, %v) = %d, voglio %d", c.scelto, c.meccanico, got, c.vuole)
		}
	}
}

func TestParalleloDisco(t *testing.T) {
	base := t.TempDir()
	mario, dest := filepath.Join(base, "mario"), filepath.Join(base, "penna")
	scrivi(t, filepath.Join(mario, "a.txt"), "a")
	if err := os.Mkdir(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	r := Richiesta{Segni: map[string]bool{mario: true}, Unita: dest}
	for _, c := range []struct {
		meccanico func(string) (bool, error)
		vuole     int
	}{
		{func(string) (bool, error) { return true, nil }, 2},
		{func(string) (bool, error) { return false, errors.New("non si sa") }, 2},
	} {
		amb := ambienteProva()
		amb.Meccanico = c.meccanico
		if p := analizza(t, r, amb); p.Parallelo != c.vuole {
			t.Errorf("parallelo %d, voglio %d", p.Parallelo, c.vuole)
		}
	}
}
