//go:build windows

package sistema

import (
	"encoding/binary"
	"errors"
	"fmt"
	"hash"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"

	"lanterna/internal/winapi"
)

var (
	kernel32                    = windows.NewLazySystemDLL("kernel32.dll")
	procGetDiskFreeSpaceW       = kernel32.NewProc("GetDiskFreeSpaceW")
	procSetThreadExecutionState = kernel32.NewProc("SetThreadExecutionState")
	procWTSQuerySessionInfo     = windows.NewLazySystemDLL("wtsapi32.dll").NewProc("WTSQuerySessionInformationW")
)

const (
	flagSequenziale = 0x08000000 // FILE_FLAG_SEQUENTIAL_SCAN
	flagBackup      = 0x02000000 // FILE_FLAG_BACKUP_SEMANTICS
	flagSenzaCache  = 0x20000000 // FILE_FLAG_NO_BUFFERING
	// Gli altri programmi possono continuare a leggere, scrivere e cancellare il file.
	condivisione = windows.FILE_SHARE_READ | windows.FILE_SHARE_WRITE | windows.FILE_SHARE_DELETE

	ioctlStorageQueryProperty = 0x2D1400
	storageDeviceSeekPenalty  = 7
	stillActive               = 259
)

// ElencoUnita elenca le unità di Windows, senza lettori di CD e unità
// assenti. Le unità rispondono in parallelo, entro 2,5 s: una cartella di
// rete lenta resta con l'errore e non blocca le altre.
func ElencoUnita() []Unita {
	maschera, err := windows.GetLogicalDrives()
	if err != nil {
		return nil
	}
	var unita []Unita
	for i := 0; i < 26; i++ {
		if maschera&(1<<i) == 0 {
			continue
		}
		radice := string(rune('A'+i)) + `:\`
		switch tipo := tipoUnita(radice); tipo {
		case "cd", "assente", "altro":
		default:
			unita = append(unita, Unita{Radice: radice, Tipo: tipo, Errore: "L'unità non risponde."})
		}
	}
	type risposta struct {
		i int
		u Unita
	}
	risposte := make(chan risposta, len(unita))
	for i, u := range unita {
		go func() {
			info, err := InfoUnita(u.Radice)
			if err != nil {
				info = Unita{Radice: u.Radice, Tipo: u.Tipo, Errore: err.Error()}
			}
			risposte <- risposta{i, info}
		}()
	}
	scadenza := time.NewTimer(2500 * time.Millisecond)
	defer scadenza.Stop()
	for range unita {
		select {
		case r := <-risposte:
			unita[r.i] = r.u
		case <-scadenza.C:
			return unita
		}
	}
	return unita
}

func tipoUnita(radice string) string {
	p, err := windows.UTF16PtrFromString(radice)
	if err != nil {
		return "altro"
	}
	switch windows.GetDriveType(p) {
	case windows.DRIVE_NO_ROOT_DIR:
		return "assente"
	case windows.DRIVE_REMOVABLE:
		return "rimovibile"
	case windows.DRIVE_FIXED:
		return "fisso"
	case windows.DRIVE_REMOTE:
		return "rete"
	case windows.DRIVE_CDROM:
		return "cd"
	case windows.DRIVE_RAMDISK:
		return "ram"
	}
	return "altro"
}

// radiceDi è il punto di montaggio del volume che contiene percorso: "C:\",
// "\\server\condivisione\" o una cartella dove è montato un disco.
func radiceDi(percorso string) (string, error) {
	p, err := windows.UTF16PtrFromString(percorso)
	if err != nil {
		return "", err
	}
	buf := make([]uint16, 1024)
	if err := windows.GetVolumePathName(p, &buf[0], uint32(len(buf))); err != nil {
		return "", err
	}
	return windows.UTF16ToString(buf), nil
}

func stessaRadice(radice, percorso string) bool {
	r, err := radiceDi(percorso)
	return err == nil && strings.EqualFold(r, radice)
}

// InfoUnita descrive il volume che contiene percorso, anche se percorso è una
// cartella qualunque. Non legge il numero di serie del volume.
func InfoUnita(percorso string) (Unita, error) {
	radice, err := radiceDi(percorso)
	if err != nil {
		return Unita{}, err
	}
	r, err := windows.UTF16PtrFromString(radice)
	if err != nil {
		return Unita{}, err
	}
	u := Unita{Radice: radice, Tipo: tipoUnita(radice), Sistema: stessaRadice(radice, os.Getenv("SystemDrive")+`\`)}
	if exe, err := os.Executable(); err == nil {
		u.DiPartenza = stessaRadice(radice, exe)
	}
	var libero, totale, liberoTutti uint64
	if err := windows.GetDiskFreeSpaceEx(r, &libero, &totale, &liberoTutti); err != nil {
		return u, err
	}
	u.Libero, u.Totale = int64(libero), int64(totale)
	var etichetta, nomeFS [windows.MAX_PATH + 1]uint16
	if windows.GetVolumeInformation(r, &etichetta[0], uint32(len(etichetta)), nil, nil, nil, &nomeFS[0], uint32(len(nomeFS))) == nil {
		u.Etichetta, u.FS = windows.UTF16ToString(etichetta[:]), windows.UTF16ToString(nomeFS[:])
	}
	var settori, byteSettore, liberi, tutti uint32
	if ok, _, _ := procGetDiskFreeSpaceW.Call(uintptr(unsafe.Pointer(r)), uintptr(unsafe.Pointer(&settori)),
		uintptr(unsafe.Pointer(&byteSettore)), uintptr(unsafe.Pointer(&liberi)), uintptr(unsafe.Pointer(&tutti))); ok != 0 {
		u.Cluster = int64(settori) * int64(byteSettore)
	}
	return u, nil
}

// Meccanico dice se il disco che contiene percorso è meccanico (ha tempi di
// ricerca). Un errore vuol dire che non si sa, per esempio su una cartella di
// rete.
func Meccanico(percorso string) (bool, error) {
	radice, err := radiceDi(percorso)
	if err != nil {
		return false, err
	}
	if len(radice) != 3 || radice[1] != ':' {
		return false, fmt.Errorf("%s non è un disco con una lettera", radice)
	}
	p, err := windows.UTF16PtrFromString(`\\.\` + radice[:2])
	if err != nil {
		return false, err
	}
	// Handle senza diritti di accesso: non servono permessi di amministratore.
	h, err := windows.CreateFile(p, 0, windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE, nil, windows.OPEN_EXISTING, 0, 0)
	if err != nil {
		return false, err
	}
	defer windows.CloseHandle(h)
	var domanda, risposta [12]byte // STORAGE_PROPERTY_QUERY e DEVICE_SEEK_PENALTY_DESCRIPTOR
	binary.LittleEndian.PutUint32(domanda[0:], storageDeviceSeekPenalty)
	var n uint32
	if err := windows.DeviceIoControl(h, ioctlStorageQueryProperty, &domanda[0], uint32(len(domanda)),
		&risposta[0], uint32(len(risposta)), &n, nil); err != nil {
		return false, err
	}
	if n < 9 {
		return false, errors.New("il disco non dice se è meccanico")
	}
	return risposta[8] != 0, nil // IncursSeekPenalty
}

func apri(percorso string, condivisione, flag uint32) (*os.File, error) {
	p, err := windows.UTF16PtrFromString(PercorsoLungo(percorso))
	if err != nil {
		return nil, err
	}
	h, err := windows.CreateFile(p, windows.GENERIC_READ, condivisione, nil, windows.OPEN_EXISTING, flag, 0)
	if err != nil {
		return nil, &fs.PathError{Op: "open", Path: percorso, Err: err}
	}
	return os.NewFile(uintptr(h), percorso), nil
}

// ApriLettura apre un file da copiare, per una lettura dall'inizio alla fine,
// senza impedire agli altri programmi di usarlo. Con Backup legge anche i file
// che i permessi non lascerebbero leggere, se SeBackupPrivilege è attivo.
// Niente FILE_FLAG_OPEN_NO_RECALL: un file solo online di OneDrive si scarica.
func ApriLettura(percorso string, m Modo) (*os.File, error) {
	return apri(percorso, condivisione, flagSequenziale|m.flag())
}

func (m Modo) flag() uint32 {
	if m.Backup {
		return flagBackup
	}
	return 0
}

// InScrittura dice se un programma tiene aperto il file per scriverci. Finché
// non lo chiude, Windows non ne aggiorna la data: dalla data il file sembra
// quello di prima. Per saperlo si apre e si richiude subito, in lettura,
// chiedendo che nessun altro lo abbia aperto in scrittura.
func InScrittura(percorso string, m Modo) bool {
	f, err := apri(percorso, windows.FILE_SHARE_READ|windows.FILE_SHARE_DELETE, m.flag())
	if err != nil {
		return errors.Is(err, windows.ERROR_SHARING_VIOLATION)
	}
	f.Close()
	return false
}

// RileggiSenzaCache rilegge il file dal disco, senza la cache di Windows, e
// lo passa in h: serve alla verifica completa. Se il volume non accetta la
// lettura diretta (alcune unità di rete) rilegge normalmente e diretto è
// falso.
func RileggiSenzaCache(percorso string, h hash.Hash) (diretto bool, err error) {
	err = rileggi(percorso, h, flagSenzaCache|flagSequenziale)
	if !errors.Is(err, windows.ERROR_INVALID_PARAMETER) {
		return err == nil, err
	}
	h.Reset()
	return false, rileggi(percorso, h, flagSequenziale)
}

func rileggi(percorso string, h hash.Hash, flag uint32) error {
	f, err := apri(percorso, condivisione, flag)
	if err != nil {
		return err
	}
	defer f.Close()
	// Senza cache si legge in blocchi multipli di 4096 byte, in memoria allineata a 4096.
	buf := make([]byte, 4<<20+4096)
	if o := int(uintptr(unsafe.Pointer(&buf[0])) & 4095); o != 0 {
		buf = buf[4096-o:]
	}
	_, err = io.CopyBuffer(h, struct{ io.Reader }{f}, buf[:4<<20])
	return err
}

// Sveglia impedisce al PC di andare in sospensione finché non si chiama fine;
// lo schermo può spegnersi. Lo stato vale per il thread che lo chiede: per
// questo una goroutine resta sullo stesso thread fino alla fine.
func Sveglia() (fine func()) {
	basta, finito := make(chan struct{}), make(chan struct{})
	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		procSetThreadExecutionState.Call(0x80000001) // ES_CONTINUOUS | ES_SYSTEM_REQUIRED
		<-basta
		procSetThreadExecutionState.Call(0x80000000) // ES_CONTINUOUS
		close(finito)
	}()
	var una sync.Once
	return func() {
		una.Do(func() {
			close(basta)
			<-finito
		})
	}
}

// PrivilegioBackup attiva SeBackupPrivilege e dice se risulta davvero attivo:
// c'è solo quando Polaris gira come amministratore.
func PrivilegioBackup() bool {
	var t windows.Token
	if windows.OpenProcessToken(windows.CurrentProcess(), windows.TOKEN_ADJUST_PRIVILEGES|windows.TOKEN_QUERY, &t) != nil {
		return false
	}
	defer t.Close()
	nome, _ := windows.UTF16PtrFromString("SeBackupPrivilege")
	var luid windows.LUID
	if windows.LookupPrivilegeValue(nil, nome, &luid) != nil {
		return false
	}
	nuovi := windows.Tokenprivileges{PrivilegeCount: 1}
	nuovi.Privileges[0] = windows.LUIDAndAttributes{Luid: luid, Attributes: windows.SE_PRIVILEGE_ENABLED}
	if windows.AdjustTokenPrivileges(t, false, &nuovi, 0, nil, nil) != nil {
		return false
	}
	// AdjustTokenPrivileges riesce anche quando il privilegio manca: si rilegge il token.
	var n uint32
	windows.GetTokenInformation(t, windows.TokenPrivileges, nil, 0, &n)
	if n == 0 {
		return false
	}
	buf := make([]byte, n)
	if windows.GetTokenInformation(t, windows.TokenPrivileges, &buf[0], n, &n) != nil {
		return false
	}
	for _, p := range (*windows.Tokenprivileges)(unsafe.Pointer(&buf[0])).AllPrivileges() {
		if p.Luid == luid && p.Attributes&windows.SE_PRIVILEGE_ENABLED != 0 {
			return true
		}
	}
	return false
}

// filetime converte senza passare dai nanosecondi, che non bastano prima del
// 1678: Windows conta da 1601.
func filetime(t time.Time) windows.Filetime {
	n := (t.Unix()+11644473600)*10000000 + int64(t.Nanosecond())/100
	if n < 0 {
		n = 0
	}
	return windows.Filetime{LowDateTime: uint32(n), HighDateTime: uint32(n >> 32)}
}

func daFiletime(ft syscall.Filetime) time.Time {
	n := int64(ft.HighDateTime)<<32 | int64(ft.LowDateTime)
	return time.Unix(n/10000000-11644473600, n%10000000*100)
}

func impostaDate(h windows.Handle, creazione, modifica time.Time) error {
	m := filetime(modifica)
	var c *windows.Filetime
	if !creazione.IsZero() {
		f := filetime(creazione)
		c = &f
	}
	return windows.SetFileTime(h, c, nil, &m)
}

// ImpostaDate rimette le date di un file aperto in scrittura; con creazione
// zero lascia quella che c'è.
func ImpostaDate(f *os.File, creazione, modifica time.Time) error {
	return impostaDate(windows.Handle(f.Fd()), creazione, modifica)
}

// ImpostaDateCartella fa lo stesso con una cartella.
func ImpostaDateCartella(percorso string, creazione, modifica time.Time) error {
	p, err := windows.UTF16PtrFromString(PercorsoLungo(percorso))
	if err != nil {
		return err
	}
	h, err := windows.CreateFile(p, windows.FILE_WRITE_ATTRIBUTES, condivisione, nil, windows.OPEN_EXISTING, flagBackup, 0)
	if err != nil {
		return &fs.PathError{Op: "open", Path: percorso, Err: err}
	}
	defer windows.CloseHandle(h)
	return impostaDate(h, creazione, modifica)
}

// ImpostaAttributi mette gli attributi; 0 li toglie tutti.
func ImpostaAttributi(percorso string, attr uint32) error {
	if attr == 0 {
		attr = windows.FILE_ATTRIBUTE_NORMAL
	}
	p, err := windows.UTF16PtrFromString(PercorsoLungo(percorso))
	if err != nil {
		return err
	}
	return windows.SetFileAttributes(p, attr)
}

// Attributi sono gli attributi di Windows del file letto con os.Stat,
// os.Lstat o una voce di cartella.
func Attributi(fi fs.FileInfo) uint32 {
	if d, ok := fi.Sys().(*syscall.Win32FileAttributeData); ok {
		return d.FileAttributes
	}
	return 0
}

// Creazione è la data di creazione del file.
func Creazione(fi fs.FileInfo) time.Time {
	if d, ok := fi.Sys().(*syscall.Win32FileAttributeData); ok {
		return daFiletime(d.CreationTime)
	}
	return fi.ModTime()
}

// Collegamento dice se fi è un link simbolico, una giunzione o un punto di
// montaggio: la copia non li segue. Go li mostra senza ModeDir ma con
// l'attributo di cartella. Un segnaposto di OneDrive (ModeIrregular senza
// quell'attributo) non è un collegamento.
func Collegamento(fi fs.FileInfo) bool {
	return fi.Mode()&fs.ModeSymlink != 0 || (Attributi(fi)&AttrDirectory != 0 && !fi.IsDir())
}

var cartelleNote = map[string]*windows.KNOWNFOLDERID{
	"Desktop":   windows.FOLDERID_Desktop,
	"Documents": windows.FOLDERID_Documents,
	"Downloads": windows.FOLDERID_Downloads,
	"Pictures":  windows.FOLDERID_Pictures,
	"Music":     windows.FOLDERID_Music,
	"Videos":    windows.FOLDERID_Videos,
	"Favorites": windows.FOLDERID_Favorites,
	"Profile":   windows.FOLDERID_Profile,
}

// CartellaNota è il percorso vero di una cartella nota dell'utente che fa
// girare Polaris, anche se è stata spostata (per esempio in OneDrive).
func CartellaNota(nome string) (string, error) {
	id, ok := cartelleNote[nome]
	if !ok {
		return "", fmt.Errorf("cartella nota sconosciuta: %s", nome)
	}
	return windows.KnownFolderPath(id, 0)
}

// LeggiZona legge il contrassegno «scaricato da Internet» (ZoneId nel flusso
// Zone.Identifier); 0 se non c'è. Gli indirizzi che il flusso può contenere
// non si leggono.
func LeggiZona(percorso string) int {
	b, err := os.ReadFile(PercorsoLungo(percorso) + ":Zone.Identifier")
	if err != nil {
		return 0
	}
	for _, riga := range strings.Split(string(b), "\n") {
		if v, ok := strings.CutPrefix(strings.TrimSpace(riga), "ZoneId="); ok {
			z, _ := strconv.Atoi(strings.TrimSpace(v))
			return z
		}
	}
	return 0
}

// ScriviZona rimette il contrassegno «scaricato da Internet».
func ScriviZona(percorso string, zona int) error {
	return os.WriteFile(PercorsoLungo(percorso)+":Zone.Identifier",
		[]byte(fmt.Sprintf("[ZoneTransfer]\r\nZoneId=%d\r\n", zona)), 0o666)
}

// Amministratore dice se Polaris gira come amministratore.
func Amministratore() bool { return winapi.Elevated() }

// RinominaSenzaSostituire sposta un file solo se il nome nuovo è libero: altrimenti dà un errore con fs.ErrExist e i due
// file restano com'erano. os.Rename su Windows invece sostituisce. Il nome non si forza sul disco: chi la chiama forza prima
// i dati, e se manca la corrente resta al massimo il nome di prima.
func RinominaSenzaSostituire(da, a string) error {
	d, err := windows.UTF16PtrFromString(PercorsoLungo(da))
	if err != nil {
		return err
	}
	n, err := windows.UTF16PtrFromString(PercorsoLungo(a))
	if err != nil {
		return err
	}
	return windows.MoveFileEx(d, n, 0)
}

// cartellaVera è il percorso di una cartella senza i collegamenti che attraversa. filepath.EvalSymlinks lascia le giunzioni.
func cartellaVera(dir string) (string, error) {
	p, err := windows.UTF16PtrFromString(PercorsoLungo(dir))
	if err != nil {
		return "", err
	}
	h, err := windows.CreateFile(p, 0, condivisione, nil, windows.OPEN_EXISTING, windows.FILE_FLAG_BACKUP_SEMANTICS, 0)
	if err != nil {
		return "", err
	}
	defer windows.CloseHandle(h)
	buf := make([]uint16, windows.MAX_LONG_PATH)
	n, err := windows.GetFinalPathNameByHandle(h, &buf[0], uint32(len(buf)), 0)
	if err != nil {
		return "", err
	}
	return windows.UTF16ToString(buf[:n]), nil
}

// AccessoControllatoAttivo dice se è acceso «Accesso alle cartelle controllato» di Sicurezza di Windows, che non lascia
// scrivere i programmi che non conosce in Documenti, Immagini e nelle altre cartelle protette.
func AccessoControllatoAttivo() bool {
	k, err := registry.OpenKey(registry.LOCAL_MACHINE,
		`SOFTWARE\Microsoft\Windows Defender\Windows Defender Exploit Guard\Controlled Folder Access`, registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer k.Close()
	v, _, err := k.GetIntegerValue("EnableControlledFolderAccess")
	return err == nil && v == 1
}

// Riavvia rilancia Polaris come amministratore, con la finestra del Controllo
// account utente, e gli argomenti dati. Se l'utente dice no: ErrRifiutato.
func Riavvia(argomenti []string) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	parti := make([]string, len(argomenti))
	for i, a := range argomenti {
		parti[i] = syscall.EscapeArg(a)
	}
	verbo, _ := windows.UTF16PtrFromString("runas")
	file, err := windows.UTF16PtrFromString(exe)
	if err != nil {
		return err
	}
	arg, err := windows.UTF16PtrFromString(strings.Join(parti, " "))
	if err != nil {
		return err
	}
	err = windows.ShellExecute(0, verbo, file, arg, nil, windows.SW_SHOWNORMAL)
	if errors.Is(err, windows.ERROR_CANCELLED) {
		return ErrRifiutato
	}
	return err
}

// RiapriDaExplorer apre un altro Polaris con l'utente collegato a Windows, anche quando questo gira con un altro account.
// Esplora file apre i programmi con l'utente della sessione, ma non passa argomenti.
func RiapriDaExplorer() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	return exec.Command(winapi.ExplorerPath(), exe).Start()
}

// UtenteSessione è l'utente collegato a Windows nella sessione di Polaris, "DOMINIO\utente".
func UtenteSessione() (string, error) {
	nome, err := infoSessione(5) // WTSUserName
	if err != nil {
		return "", err
	}
	if nome == "" {
		return "", errors.New("nessun utente è collegato in questa sessione di Windows")
	}
	dominio, err := infoSessione(7) // WTSDomainName
	return dominio + `\` + nome, err
}

func infoSessione(classe uintptr) (string, error) {
	var testo *uint16
	var n uint32
	// 0 = questo PC; ^0 = WTS_CURRENT_SESSION
	if ok, _, err := procWTSQuerySessionInfo.Call(0, uintptr(^uint32(0)), classe, uintptr(unsafe.Pointer(&testo)),
		uintptr(unsafe.Pointer(&n))); ok == 0 {
		return "", err
	}
	defer windows.WTSFreeMemory(uintptr(unsafe.Pointer(testo)))
	return windows.UTF16PtrToString(testo), nil
}

// UtenteProcesso è l'utente con cui gira Polaris, "DOMINIO\utente". Risponde Windows da solo, senza cercare un
// controller di dominio.
func UtenteProcesso() (string, error) {
	buf := make([]uint16, 1024)
	n := uint32(len(buf))
	if err := windows.GetUserNameEx(windows.NameSamCompatible, &buf[0], &n); err != nil {
		return "", err
	}
	return windows.UTF16ToString(buf), nil
}

// AltroProfilo è la cartella del profilo dell'utente collegato a Windows quando Polaris gira con un altro account, per
// esempio quello dell'amministratore chiesto da Windows a un utente normale. Altrimenti, o se non si trova, è "".
func AltroProfilo() string {
	collegato, errS := UtenteSessione()
	mio, errP := UtenteProcesso()
	if errS != nil || errP != nil || strings.EqualFold(collegato, mio) {
		return ""
	}
	return profiloDi(collegato)
}

func profiloDi(utente string) string {
	sid, _, _, err := windows.LookupSID("", utente)
	if err != nil {
		return ""
	}
	return PercorsoProfilo(sid.String())
}

// ProfileList ha una chiave, con il SID per nome, per ogni utente che ha un profilo su questo PC.
const ProfileList = `SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList`

// PercorsoProfilo legge ProfileImagePath (di solito «%SystemDrive%\Users\nome») e lo espande; "" se non c'è.
func PercorsoProfilo(sid string) string {
	k, err := registry.OpenKey(registry.LOCAL_MACHINE, ProfileList+`\`+sid, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer k.Close()
	p, _, err := k.GetStringValue("ProfileImagePath")
	if err != nil || p == "" {
		return ""
	}
	if e, err := registry.ExpandString(p); err == nil {
		p = e
	}
	return filepath.Clean(p)
}

func creazioneProcesso(h windows.Handle) (time.Time, error) {
	var creazione, fine, kernel, utente windows.Filetime
	if err := windows.GetProcessTimes(h, &creazione, &fine, &kernel, &utente); err != nil {
		return time.Time{}, err
	}
	return daFiletime(syscall.Filetime(creazione)), nil
}

// AvvioProcesso è l'ora in cui Windows ha creato questo processo: con il PID
// distingue questo Polaris da un processo nuovo che riceve lo stesso numero.
func AvvioProcesso() time.Time {
	t, _ := creazioneProcesso(windows.CurrentProcess())
	return t
}

// ProcessoVivo dice se il processo pid c'è ancora ed è nato entro un secondo
// da avvio. Un processo di un altro utente che Windows non lascia vedere
// conta come non vivo: non può essere un Polaris di questo utente.
func ProcessoVivo(pid int, avvio time.Time) bool {
	if pid <= 0 {
		return false
	}
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, uint32(pid))
	if err != nil {
		return false
	}
	defer windows.CloseHandle(h)
	var codice uint32
	if windows.GetExitCodeProcess(h, &codice) != nil || codice != stillActive {
		return false
	}
	nato, err := creazioneProcesso(h)
	if err != nil {
		return false
	}
	d := nato.Sub(avvio)
	return d > -time.Second && d < time.Second
}
