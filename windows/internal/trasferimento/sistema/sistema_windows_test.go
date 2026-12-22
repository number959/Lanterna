package sistema

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"

	"golang.org/x/sys/windows"
)

func TestUnitaWindows(t *testing.T) {
	unita := ElencoUnita()
	var sistema *Unita
	for i := range unita {
		if unita[i].Sistema {
			sistema = &unita[i]
		}
	}
	if sistema == nil || sistema.FS == "" || sistema.Totale <= 0 ||
		!strings.EqualFold(sistema.Radice, os.Getenv("SystemDrive")+`\`) {
		t.Fatalf("disco di sistema non trovato: %+v", unita)
	}
	t.Logf("unità: %+v", unita)

	dir := t.TempDir()
	u, err := InfoUnita(dir)
	if err != nil || !strings.EqualFold(u.Radice, filepath.VolumeName(dir)+`\`) || u.FS == "" || u.Totale <= 0 {
		t.Errorf("InfoUnita sulla cartella temporanea (volume %s): %+v (%v)", filepath.VolumeName(dir), u, err)
	}

	meccanico, err := Meccanico(sistema.Radice)
	switch {
	case err == nil:
		t.Logf("disco di sistema meccanico: %v", meccanico)
	case errors.Is(err, windows.ERROR_GEN_FAILURE):
		// Il disco virtuale della CI non risponde alla domanda: per la copia vale «non si sa» (2 file insieme).
		t.Logf("il disco di sistema non dice se è meccanico: %v", err)
	default:
		t.Errorf("Meccanico sul disco di sistema: %v", err)
	}
}

func TestLetturaWindows(t *testing.T) {
	p := filepath.Join(t.TempDir(), "in uso.bin")
	dati := append(bytes.Repeat([]byte("Polaris "), 1<<20), "coda non allineata"...) // 8 MiB e qualcosa
	altro, err := os.OpenFile(p, os.O_CREATE|os.O_RDWR, 0o666)
	if err != nil {
		t.Fatal(err)
	}
	defer altro.Close() // resta aperto in scrittura per tutto il test
	if _, err := altro.Write(dati); err != nil {
		t.Fatal(err)
	}
	if err := altro.Sync(); err != nil {
		t.Fatal(err)
	}

	f, err := ApriLettura(p, Modo{Backup: true})
	if err != nil {
		t.Fatalf("ApriLettura di un file aperto in scrittura: %v", err)
	}
	letti, err := io.ReadAll(f)
	f.Close()
	if err != nil || !bytes.Equal(letti, dati) {
		t.Errorf("letti %d byte su %d (%v)", len(letti), len(dati), err)
	}

	h := sha256.New()
	diretto, err := RileggiSenzaCache(p, h)
	if voluta := sha256.Sum256(dati); err != nil || !diretto || !bytes.Equal(h.Sum(nil), voluta[:]) {
		t.Errorf("RileggiSenzaCache: diretto %v, impronta %x (%v)", diretto, h.Sum(nil), err)
	}

	fine := Sveglia()
	fine()
	fine() // la seconda volta non fa niente

	if Amministratore() && !PrivilegioBackup() {
		t.Error("amministratore senza SeBackupPrivilege attivo")
	}
}

// Un file che un altro programma tiene in esclusiva per scriverci non si apre, nemmeno con il privilegio di backup: così
// la copia lo riconosce come «in uso». Se lo tiene in sola lettura, con quel privilegio Windows può lasciarlo aprire
// (Windows Server 2025 lo fa): la copia lo legge, e il contenuto non cambia perché nessuno può scriverci. I messaggi
// dicono solo il codice di Windows: il percorso contiene il nome dell'utente.
func TestInUsoWindows(t *testing.T) {
	t.Logf("privilegio di backup: %v", PrivilegioBackup())
	for _, c := range []struct {
		nome    string
		accesso uint32
	}{{"lettura", windows.GENERIC_READ}, {"lettura e scrittura", windows.GENERIC_READ | windows.GENERIC_WRITE}} {
		p := filepath.Join(t.TempDir(), "posta.pst")
		if err := os.WriteFile(p, []byte("posta"), 0o644); err != nil {
			t.Fatal(err)
		}
		nome, err := windows.UTF16PtrFromString(p)
		if err != nil {
			t.Fatal(err)
		}
		h, err := windows.CreateFile(nome, c.accesso, 0, nil, windows.OPEN_EXISTING, 0, 0)
		if err != nil {
			t.Fatal(err)
		}
		for _, backup := range []bool{false, true} {
			f, err := ApriLettura(p, Modo{Backup: backup})
			if err == nil {
				f.Close()
			}
			var codice syscall.Errno
			errors.As(err, &codice)
			if aperto := err == nil && backup && c.accesso == windows.GENERIC_READ; !aperto && codice != windows.ERROR_SHARING_VIOLATION {
				t.Errorf("tenuto in %s, aperto con Backup %v: codice %d, voluto 32", c.nome, backup, codice)
			}
		}
		if err := windows.CloseHandle(h); err != nil {
			t.Errorf("l'handle del file tenuto in %s era già chiuso: %v", c.nome, err)
		}
	}
}

// Un gestionale tiene aperto il suo archivio per scriverci e lascia che gli altri lo leggano: la copia ci riesce, ma deve
// accorgersene. Chi lo tiene aperto solo per leggere non conta.
func TestInScritturaWindows(t *testing.T) {
	PrivilegioBackup()
	p := filepath.Join(t.TempDir(), "archivio.mdb")
	controlla := func(caso string, voluto bool) {
		t.Helper()
		for _, backup := range []bool{false, true} {
			if got := InScrittura(p, Modo{Backup: backup}); got != voluto {
				t.Errorf("%s, con Backup %v: %v", caso, backup, got)
			}
		}
	}
	controlla("file che non c'è", false)
	if err := os.WriteFile(p, []byte("archivio"), 0o644); err != nil {
		t.Fatal(err)
	}
	controlla("chiuso", false)
	nome, err := windows.UTF16PtrFromString(p)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct {
		caso    string
		accesso uint32
		voluto  bool
	}{{"aperto per leggere", windows.GENERIC_READ, false}, {"aperto per scrivere", windows.GENERIC_READ | windows.GENERIC_WRITE, true}} {
		h, err := windows.CreateFile(nome, c.accesso, condivisione, nil, windows.OPEN_EXISTING, 0, 0)
		if err != nil {
			t.Fatal(err)
		}
		nostro, err := ApriLettura(p, Modo{}) // la copia lo guarda mentre lo sta leggendo
		if err != nil {
			t.Fatalf("%s: codice %d", c.caso, err.(*fs.PathError).Err)
		}
		controlla(c.caso, c.voluto)
		nostro.Close()
		windows.CloseHandle(h)
		controlla(c.caso+" e poi richiuso", false)
	}
}

// Nella CI l'utente collegato e quello del processo sono lo stesso. I valori non si stampano: la CI li cerca nell'output.
func TestUtenteWindows(t *testing.T) {
	var sessione uint32
	if err := windows.ProcessIdToSessionId(uint32(os.Getpid()), &sessione); err != nil {
		t.Fatal(err)
	}
	p, err := UtenteProcesso()
	if err != nil || strings.Count(p, `\`) != 1 {
		t.Fatalf("utente del processo non trovato o senza dominio (%v)", err)
	}
	s, err := UtenteSessione()
	switch {
	case sessione == 0: // servizi di Windows: nessuno è collegato
		t.Logf("sessione 0, utente collegato: %v", err)
	case err != nil || !strings.EqualFold(s, p):
		t.Errorf("sessione %d: l'utente collegato non è quello del processo (%v)", sessione, err)
	}
	if AltroProfilo() != "" {
		t.Error("AltroProfilo dà una cartella anche se l'utente è lo stesso")
	}
	if casa, err := os.UserHomeDir(); err != nil || !strings.EqualFold(profiloDi(p), casa) {
		t.Error("il profilo dell'utente del processo non è quello di os.UserHomeDir")
	}
}

func TestDateAttributiWindows(t *testing.T) {
	dir := t.TempDir()
	creazione := time.Date(2001, 2, 3, 4, 5, 6, 700, time.UTC)
	modifica := time.Date(2011, 12, 13, 14, 15, 16, 0, time.UTC)

	p := filepath.Join(dir, "a.txt")
	f, err := os.Create(p)
	if err != nil {
		t.Fatal(err)
	}
	f.WriteString("x")
	err = ImpostaDate(f, creazione, modifica)
	f.Close()
	if fi, _ := os.Stat(p); err != nil || !Creazione(fi).Equal(creazione) || !fi.ModTime().Equal(modifica) {
		t.Errorf("ImpostaDate: creazione %v, modifica %v (%v)", Creazione(fi), fi.ModTime(), err)
	}
	// Creazione zero: resta quella di prima.
	f, err = os.OpenFile(p, os.O_WRONLY, 0)
	if err != nil {
		t.Fatal(err)
	}
	err = ImpostaDate(f, time.Time{}, modifica.Add(time.Hour))
	f.Close()
	if fi, _ := os.Stat(p); err != nil || !Creazione(fi).Equal(creazione) || !fi.ModTime().Equal(modifica.Add(time.Hour)) {
		t.Errorf("ImpostaDate senza creazione: creazione %v, modifica %v (%v)", Creazione(fi), fi.ModTime(), err)
	}

	cartella := filepath.Join(dir, "cartella")
	if err := os.Mkdir(cartella, 0o777); err != nil {
		t.Fatal(err)
	}
	err = ImpostaDateCartella(cartella, creazione, modifica)
	if fi, _ := os.Stat(cartella); err != nil || !Creazione(fi).Equal(creazione) || !fi.ModTime().Equal(modifica) {
		t.Errorf("ImpostaDateCartella: creazione %v, modifica %v (%v)", Creazione(fi), fi.ModTime(), err)
	}

	if err := ImpostaAttributi(p, AttrSolaLettura|AttrNascosto); err != nil {
		t.Fatal(err)
	}
	if fi, _ := os.Stat(p); Attributi(fi)&(AttrSolaLettura|AttrNascosto) != AttrSolaLettura|AttrNascosto {
		t.Errorf("attributi %#x, voluti sola lettura e nascosto", Attributi(fi))
	}
	if err := ImpostaAttributi(p, 0); err != nil {
		t.Fatal(err)
	}
	if fi, _ := os.Stat(p); Attributi(fi)&(AttrSolaLettura|AttrNascosto) != 0 {
		t.Errorf("attributi %#x dopo averli tolti", Attributi(fi))
	}
}

// infoFinta è un fs.FileInfo con modo e attributi scelti dal test.
type infoFinta struct {
	modo fs.FileMode
	attr uint32
}

func (i infoFinta) Name() string       { return "segnaposto" }
func (i infoFinta) Size() int64        { return 0 }
func (i infoFinta) Mode() fs.FileMode  { return i.modo }
func (i infoFinta) ModTime() time.Time { return time.Time{} }
func (i infoFinta) IsDir() bool        { return i.modo.IsDir() }
func (i infoFinta) Sys() any           { return &syscall.Win32FileAttributeData{FileAttributes: i.attr} }

func TestCollegamentoWindows(t *testing.T) {
	dir := t.TempDir()
	cartella := filepath.Join(dir, "cartella")
	file := filepath.Join(dir, "file.txt")
	giunzione := filepath.Join(dir, "giunzione")
	link := filepath.Join(dir, "link")
	if err := os.Mkdir(cartella, 0o777); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, []byte("x"), 0o666); err != nil {
		t.Fatal(err)
	}
	if out, err := exec.Command("cmd", "/c", "mklink", "/J", giunzione, cartella).CombinedOutput(); err != nil {
		t.Fatalf("mklink /J: %v %s", err, out)
	}
	casi := map[string]bool{giunzione: true, cartella: false, file: false}
	if err := os.Symlink(cartella, link); err != nil {
		t.Logf("link simbolico non provato: serve l'amministratore o la modalità sviluppatore (%v)", err)
	} else {
		casi[link] = true
	}
	for p, voluto := range casi {
		if fi, err := os.Lstat(p); err != nil || Collegamento(fi) != voluto {
			t.Errorf("Collegamento(%s) diverso da %v (%v)", filepath.Base(p), voluto, err)
		}
	}
	if Collegamento(infoFinta{modo: fs.ModeIrregular, attr: 0x400000}) {
		t.Error("il segnaposto di OneDrive risulta un collegamento")
	}
}

func TestZonaWindows(t *testing.T) {
	p := filepath.Join(t.TempDir(), "scaricato.exe")
	if err := os.WriteFile(p, []byte("x"), 0o666); err != nil {
		t.Fatal(err)
	}
	if z := LeggiZona(p); z != 0 {
		t.Errorf("file senza contrassegno: zona %d", z)
	}
	if err := ScriviZona(p, 3); err != nil {
		t.Fatal(err)
	}
	if z := LeggiZona(p); z != 3 {
		t.Errorf("zona %d, voluta 3", z)
	}
}

func TestCartellaNotaWindows(t *testing.T) {
	p, err := CartellaNota("Documents")
	if err != nil {
		t.Fatal(err)
	}
	if st, err := os.Stat(p); err != nil || !st.IsDir() {
		t.Error("la cartella Documenti non esiste") // senza stamparla: contiene il nome dell'utente
	}
	if _, err := CartellaNota("Nessuna"); err == nil {
		t.Error("cartella nota inventata accettata")
	}
	// La cartella dell'utente la dice Windows, non la variabile d'ambiente.
	casa, err := os.UserHomeDir()
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("USERPROFILE", t.TempDir())
	if p, err := CartellaNota("Profile"); err != nil || !strings.EqualFold(p, casa) {
		t.Errorf("la cartella dell'utente non è quella vera (%v)", err)
	}
}

// Windows mette i collegamenti con i nomi di una volta, nascosti e di sistema, nel disco e in ogni profilo.
func TestGiunzioneNascostaWindows(t *testing.T) {
	dir := t.TempDir()
	cartella, giunzione := filepath.Join(dir, "cartella"), filepath.Join(dir, "giunzione")
	if err := os.Mkdir(cartella, 0o777); err != nil {
		t.Fatal(err)
	}
	if out, err := exec.Command("cmd", "/c", "mklink", "/J", giunzione, cartella).CombinedOutput(); err != nil {
		t.Fatalf("mklink /J: %v %s", err, out)
	}
	controlla := func(p string, voluto bool) {
		t.Helper()
		if g := GiunzioneNascosta(p); g != voluto {
			t.Errorf("%s: %v, voluto %v", filepath.Base(p), g, voluto)
		}
	}
	controlla(os.Getenv("SystemDrive")+`\Documents and Settings`, true)
	controlla(giunzione, false) // l'ha fatta l'utente: si segue
	controlla(cartella, false)
	controlla(filepath.Join(dir, "non c'è"), false)
	for _, p := range []string{giunzione, cartella} {
		if err := ImpostaAttributi(p, AttrNascosto|AttrSistema); err != nil {
			t.Fatal(err)
		}
	}
	controlla(giunzione, true)
	controlla(cartella, false)
	if err := ImpostaAttributi(giunzione, AttrNascosto); err != nil {
		t.Fatal(err)
	}
	controlla(giunzione, false)
}

func TestProcessoWindows(t *testing.T) {
	avvio := AvvioProcesso()
	if avvio.IsZero() || !ProcessoVivo(os.Getpid(), avvio) {
		t.Fatalf("questo processo non risulta vivo (avvio %v)", avvio)
	}
	if ProcessoVivo(os.Getpid(), avvio.Add(time.Hour)) {
		t.Error("con l'ora di avvio sbagliata risulta vivo")
	}

	figlio := exec.Command("ping", "-n", "30", "127.0.0.1")
	if err := figlio.Start(); err != nil {
		t.Fatal(err)
	}
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, uint32(figlio.Process.Pid))
	if err != nil {
		t.Fatal(err)
	}
	nato, err := creazioneProcesso(h)
	windows.CloseHandle(h)
	if err != nil {
		t.Fatal(err)
	}
	if !ProcessoVivo(figlio.Process.Pid, nato) {
		t.Error("un altro processo vivo non risulta vivo")
	}
	figlio.Process.Kill()
	figlio.Wait()
	if ProcessoVivo(figlio.Process.Pid, nato) {
		t.Error("un processo finito risulta vivo")
	}
}

// cartellaLunga crea in dir una cartella con un percorso oltre i 260 caratteri.
func cartellaLunga(t *testing.T, dir string) string {
	t.Helper()
	lunga := filepath.Join(dir, strings.Repeat("a", 120), strings.Repeat("b", 120), strings.Repeat("c", 60))
	if err := os.MkdirAll(PercorsoLungo(lunga), 0o777); err != nil {
		t.Fatalf("cartella lunga non creata: errore %d", codice(err))
	}
	return lunga
}

func TestRinominaWindows(t *testing.T) {
	provaRinomina(t, t.TempDir())
	provaRinomina(t, cartellaLunga(t, t.TempDir()))
}

func TestCreaNuovoWindows(t *testing.T) {
	for _, dir := range []string{t.TempDir(), cartellaLunga(t, t.TempDir()), giunzioneProva(t)} {
		provaCreaNuovo(t, dir)
		provaCreaCartella(t, dir)
	}
}

// giunzioneProva dà una giunzione verso una cartella nuova.
func giunzioneProva(t *testing.T) string {
	t.Helper()
	dir := filepath.Join(t.TempDir(), "giunzione")
	if err := exec.Command("cmd", "/c", "mklink", "/J", dir, t.TempDir()).Run(); err != nil {
		t.Fatalf("mklink /J: %v", err)
	}
	return dir
}

func TestServerRispondeWindows(t *testing.T) {
	if !ServerRisponde(t.TempDir(), 10*time.Second) {
		t.Error("una cartella che c'è non risponde")
	}
	// 192.0.2.0/24 è riservato agli esempi: non risponde nessuno, e Windows aspetterebbe molti secondi.
	inizio := time.Now()
	if ServerRisponde(`\\192.0.2.1\prova`, time.Second) {
		t.Error("un server che non c'è risponde")
	}
	if d := time.Since(inizio); d > 3*time.Second {
		t.Errorf("risposta dopo %v, voluta entro 3 s", d)
	}
}
