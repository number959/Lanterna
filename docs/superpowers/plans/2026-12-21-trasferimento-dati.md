# Trasferimento dati (il vecchio Vega dentro Polaris): piano di costruzione

> **Per gli agenti:** eseguire il piano un compito alla volta (superpowers:subagent-driven-development o
> superpowers:executing-plans). I passi usano le caselle (`- [ ]`). Ogni compito vede solo sé stesso: il blocco
> **Interfacce** dice nomi e tipi dei compiti vicini.

**Obiettivo:** una pagina «Trasferimento dati» in Polaris con tre schede: copia delle cartelle scelte su una penna o
un disco esterno (formato `SalvaDati_…`, che il launcher e SalvaDati.iso già leggono), ritorno della copia nelle
cartelle del cliente sul PC nuovo senza mai sovrascrivere, caricamento di una copia su MEGA.

**Architettura:** il lavoro lo fanno pacchetti Go in `windows/internal/trasferimento/`. Tutto ciò che chiama Windows sta
in file `*_windows.go` con un ripiego `*_other.go`; il resto riceve le funzioni di sistema da una struttura
`Ambiente`, così la logica si prova su Linux. Il server espone `/api/trasferimento/…`, protette da una chiave casuale
che la finestra riceve all'avvio; la pagina React legge lo stato a intervalli, come l'inventario tecnico. Si consegna in
tre parti, ognuna provata e utilizzabile da sola: copia (compiti 1-15), ritorno (16-22), MEGA (23-28).

**Tecnologie:** Go 1.27.2 (libreria standard, `golang.org/x/sys` e `golang.org/x/text` già nel modulo, go-mega copiato
nel repository), React 18, TypeScript, vitest, PowerShell nella CI su Windows.

**Progetto:** `docs/superpowers/specs/2026-12-21-trasferimento-dati-design.md` («spec»), approvato da Giovanni il
21/12/2026. I rapporti del recupero di Vega sono in `docs/superpowers/specs/2026-12-21-vega-recupero/`: «§N di
motore.md» vuol dire il capitolo N di quel rapporto. Chi esegue legge la spec, questo piano e i capitoli citati nel suo
compito. Dove il piano fissa un nome o un formato che la spec lascia aperto, vale il piano. I testi per l'utente
(messaggi, titoli e passi delle cause, etichette) si prendono dai capitoli citati, adattati al tono di Polaris («Vega»
diventa «Polaris»): non si inventano.

## Mappa dei file

| Percorso | Cosa contiene |
|---|---|
| `windows/internal/trasferimento/formato/` | nome della copia, testi e righe chiave dei rapporti, CSV, scrittura atomica, manifesto, indice, blocco, riconoscimento delle copie |
| `windows/internal/trasferimento/sistema/` | chiamate a Windows (`*_windows.go`) con ripiego (`*_other.go`) |
| `windows/internal/trasferimento/copia/` | albero, misure, selezione, cause, piano, motore, lavoro, rapporti, impostazioni |
| `windows/internal/trasferimento/ritorno/` | lettura delle copie, abbinamento, piano, scrittura senza sovrascrivere, giornale, lavoro, rapporto |
| `windows/internal/trasferimento/mega/` | interfaccia `Cloud`, finto in memoria, adattatore go-mega, caricamento, diario, rapporto |
| `windows/third_party/go-mega/` | copia di go-mega con le modifiche di §19 di mega.md |
| `windows/internal/server/trasferimento.go` | chiave, stato del lavoro, rotte `/api/trasferimento/…` |
| `windows/cmd/lanterna/trasferimento.go` | dipendenze vere del server, chiave, `--pagina=trasferimento` |
| `core/src/ui/trasferimento/` | pagina, schede, albero, stato, stili |
| `core/src/demo/trasferimento.ts` | dati dimostrativi per `npm run dev` |
| `core/src/guides/trasferimento.ts` | capitolo della guida |

## Vincoli globali

- Testi, messaggi, commenti e documenti in italiano; nei passi, i nomi italiani di menu e pulsanti di Windows.
- Gli anti-obiettivi della spec §4 valgono per ogni compito. In pratica: nessun file del PC nuovo sovrascritto,
  spostato o cancellato; nessuna scrittura sul disco del PC vecchio (si apre solo con `GENERIC_READ`); niente cloud
  senza una scelta esplicita; la password di MEGA mai su disco, nei registri, negli errori, nello stato delle API o nei
  rapporti; nessuna API del trasferimento senza la chiave.
- Nel ritorno un file dell'utente nasce solo da `sistema.RinominaSenzaSostituire` (`MoveFileExW` senza
  `MOVEFILE_REPLACE_EXISTING`). `os.Rename` e la scrittura sopra un file esistente sono ammessi solo per i file di
  Polaris dentro la cartella della copia (rapporti, manifesto, indice, `.polaris-parziale` della copia).
- Errori di Windows riconosciuti dal codice (`errors.As` su `syscall.Errno`, `errors.Is(err, windows.ERROR_…)`,
  `errors.Is(err, fs.ErrExist)`), mai dal testo.
- Chiamate a Windows solo in `*_windows.go` (`//go:build windows`) con ripiego in `*_other.go` (`//go:build !windows`).
  Le funzioni che `golang.org/x/sys` v0.30.0 non offre si chiamano con `windows.NewLazySystemDLL(…).NewProc(…)`.
  Niente cgo. `go vet` passa con `GOOS=windows` e `GOARCH` amd64, arm64 e 386.
- Dipendenze: l'unico modulo nuovo è go-mega, copiato nel repository (compito 23). `golang.org/x/text`, già v0.3.8
  nel modulo, diventa diretto. `package.json` e lock invariati. `scripts/notices.sh` deve rigenerare un
  `THIRD_PARTY_NOTICES.md` uguale a quello nel commit.
- Privacy: i dati del trasferimento (nomi utente, percorsi, nomi delle copie) stanno solo nei file della cartella della
  copia o di `Dati dal PC vecchio`, in `%LOCALAPPDATA%\STARNET Polaris\` e nelle risposte di `/api/trasferimento/…`;
  mai in `s.last`, `/api/scan`, rapporto di diagnosi, `report --json`, documento stampabile, localStorage. Nell'indice e
  nelle API niente SID né numeri di serie. I test non stampano nomi utente, SID o percorsi del profilo: la CI li cerca
  nell'output.
- Server: lo stato del trasferimento ha un mutex suo, mai preso insieme a `s.mu` o `invTec.mu`. Un lavoro alla volta
  fra copia, ritorno e caricamento.
- Accanto all'exe non si scrive niente. Impostazioni in `%LOCALAPPDATA%\STARNET Polaris\trasferimento.json`, giornale
  del ritorno in `%LOCALAPPDATA%\STARNET Polaris\ritorno.giornale` (cartella: `os.UserCacheDir()` + `STARNET Polaris`,
  come fanno già speedtest e tools).
- Il contenuto delle copie è un dato: non si esegue nulla che venga da una copia; i testi letti dai rapporti si mostrano
  come testo, mai come HTML.
- File di testo: `Rapporto_*.txt` e `Caricamento_MEGA.txt` UTF-8 con BOM e CRLF; CSV con `;`, BOM e CRLF (dimensioni
  intere); `windows/LEGGIMI.txt` solo ASCII.
- Interfaccia: WCAG 2.1 AA nei due temi, fuoco visibile, gravità con icona e testo, movimento ridotto, niente framework
  CSS, tutte le `fetch` in `api.ts` con percorsi relativi (`'api/…'`), nessun accesso a `window` al caricamento dei
  moduli (i test importano `App.tsx` in node).
- Test di Windows: file `*_windows_test.go`, nome che finisce con `Windows`, scrivono solo in `t.TempDir()`. Il
  pacchetto `./internal/trasferimento/...` entra nella riga `go test … -run 'Windows$'` della CI (compito 14).
- Prima `npm run build` (in `core/`), poi `go test`.
- Commit solo sul branch `ccr-9707df92-anhlv0`, aggiungendo i file per percorso; messaggio in italiano che finisce con
  le righe `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` e
  `Claude-Session: https://claude.ai/code/session_01F7rChLFTzHGSKGbwjwYayv`; mai il nome del modello nel testo.
- Prove sul PC di Giovanni solo con il suo OK, chiesto con AskUserQuestion. Si scrive solo in cartelle di prova create
  apposta, poi cancellate con il suo OK.

## Punti da controllare in revisione

Casi che la spec implica e che è facile rompere; ognuno ha il suo test nel compito indicato.

1. **Penna staccata o piena a metà copia.** La copia si ferma con «si è scollegata» o «40 errori di fila»; nella copia
   non restano `.polaris-parziale`; il rapporto dice INTERROTTA (o resta quello provvisorio, se la penna non c'è più);
   il blocco si libera o si riconosce come abbandonato, e «Aggiorna la copia esistente» riparte (compiti 8 e 9).
2. **Ritorno ripetuto, interrotto o in gara.** Rifare il ritorno non crea doppioni; un ritorno interrotto lascia solo
   `.polaris-parziale` annotati nel giornale, e la ripresa cancella solo quelli; se un altro programma crea lo stesso
   nome fra il controllo e la rinomina, il suo file resta intatto (compiti 19 e 20).
3. **Copie vecchie o di altri.** Rapporto del vecchio Vega con BOM, rapporto UTF-16 o ANSI, manifesto con `\`, `.md5`
   dell'ISO; una cartella `SalvaDati_*` senza rapporto né impronte non è una copia, una cartella con un altro nome ma
   con le impronte lo è (compiti 3 e 17).
4. **Nomi e percorsi veri di Windows.** Accenti, oltre 260 caratteri, nomi riservati (`CON.txt`), punto o spazio in
   fondo, giunzioni che puntano a una cartella superiore (nessun giro infinito), segnaposto di OneDrive che Go mostra
   come `ModeIrregular` (sono file o cartelle, non collegamenti): nessun file perso, ogni correzione nel rapporto
   (compiti 4, 5, 8, 18 e 19).
5. **Un altro programma del PC.** Una richiesta a `/api/trasferimento/…` senza la chiave, con la chiave sbagliata o con
   la chiave nell'indirizzo invece che nel cookie riceve 403; `/api/trasferimento/apri` apre solo copie trovate dal
   server; i dati del trasferimento non compaiono in `/api/scan` né in `report --json` (compiti 10 e 14).

## Ordine e parallelismo

- **Consegna 1, copia.** Indipendenti: 1, 4, 6. Poi 2 e 3 (dopo 1), 5 (dopo 4), 7 (dopo 1-6), 8 → 9 → 10 → 11.
  12 dopo 10 (nomi JSON; con i dati dimostrativi può partire dopo 9), 13 dopo 12, 14 dopo 11 e 13, 15 per ultimo.
- **Consegna 2, ritorno** (dopo 15): 16 → 17 → 18 → 19 → 20 → 21 → 22.
- **Consegna 3, MEGA** (dopo 22): 23 → 24 → 25; 26 dopo 24; 27 dopo 25 e 26; 28 per ultimo.
- Ogni consegna finisce con CI verde, revisione indipendente e push: Giovanni può fermarsi dopo una qualsiasi.

---

## Consegna 1: copia dal PC vecchio

### Compito 1: `formato`, nome della copia e testi dei rapporti

**File:**
- Creare: `windows/internal/trasferimento/formato/nome.go`, `windows/internal/trasferimento/formato/testo.go`
- Modificare: `windows/go.mod` (`golang.org/x/text` diretto)
- Test: `windows/internal/trasferimento/formato/nome_test.go`, `testo_test.go`, `launcher_test.go`

**Interfacce:**
- Produce:

```go
const PrefissoCopia = "SalvaDati_"

func PulisciNome(nome, ripiego string) string        // vuoto → ripiego pulito; ancora vuoto → "PC"
func NomeCopia(nome string, quando time.Time) string // "SalvaDati_" + nome + quando.Format("_2006-01-02_1504")
func NomeLibero(radice, nome string, quando time.Time, esiste func(percorso string) bool) (string, error)

type Stato string // "ok", "note", "avvisi", "incompleta", "interrotta", "sconosciuto"
type Chiave struct {
	Esito  string `json:"esito"`  // valore dopo «Esito:», senza spazi ai lati
	PC     string `json:"pc"`     // valore dopo «PC di origine:»
	Totale string `json:"totale"` // valore dopo «TOTALE:»
	Stato  Stato  `json:"stato"`
}
func LeggiTesto(b []byte) string
func RigheChiave(testo string) Chiave
func StatoDa(esito string) Stato
func RigaSicura(riga string) string
func Dimensione(b int64) string
func Numero(n int64) string
func Durata(d time.Duration) string
```

- [ ] **Passo 1: test che falliscono.**
  - `TestPulisciNome`, con `ripiego = "PC-PROVA"`: i 13 casi di §5 di salvadati.md, colonna «Proposta» senza
    `SalvaDati_` e data: `"PC-RECEPTION"`, `"Studio_Rossi"`, `"Studio_Berte_C"`, `"PC_Ufficio_2"`, `"Rossi_s.r.l"`,
    `"Archivio.vecchio"`, `"Rossi_Bianchi"`, `"Cliente_RossiBianchi_A"`, `"PC-PROVA"` (nome vuoto),
    `"Studio_Associato_Commercialisti_Rossi_Bi"` (da `"Studio Associato Commercialisti Rossi Bianchi e Verdi Napoli"`,
    60 caratteri), `"Ufficio_2026-01-01_1200"`, `"Rossi"` (da `"  .Rossi.  "`), `"Unicode"` (da `"日本 Ünïcödé"`).
  - `TestNomeCopia` e `TestNomeLibero`: `NomeCopia("Studio_Rossi", 20/12/2026 15:30 locale)` =
    `"SalvaDati_Studio_Rossi_2026-12-20_1530"`; con le cartelle delle 15:30 e 15:31 già presenti `NomeLibero` dà quella
    delle 15:32; con `esiste` sempre vero, errore dopo 600 tentativi.
  - `TestLauncher` (`launcher_test.go`): le regole del launcher (`launcher/src/Api.cs:217-258` e `:393` sul branch
    `penna-starnet`, riportate in §3.2-3.5 di salvadati.md) riscritte in Go: elenco con
    `(?i)^SalvaDati_(.+)_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})$`, titolo = gruppo 1 con `_` → spazio, data
    `AAAA-MM-GG HH:MM`; apertura solo se il nome rispetta `^SalvaDati_[^\\/:*?"<>|]+$` e non contiene `..`. Per ognuno
    dei 13 casi, `NomeCopia(PulisciNome(x, "PC-PROVA"), 20/12/2026 15:30)` è elencato con data `2026-12-20 15:30` ed è
    apribile; i titoli sono quelli della colonna «Titolo nel launcher (proposta)».
  - `TestLeggiTesto`: `"Esito: COMPLETATA è\r\n"` scritto in UTF-16LE con BOM, UTF-16BE con BOM, UTF-8 con BOM,
    UTF-16LE senza BOM, UTF-8 senza BOM e Windows-1252 (`è` = `0xE8`) si legge sempre uguale.
  - `TestRigheChiave`: vince la prima riga `Esito:`, l'ultima `PC di origine:` non vuota e l'ultima `TOTALE:`; righe
    con spazi ai lati e fine riga `\r\n` o `\n`; il rapporto dell'ISO (§2.5 di salvadati.md, `PC di origine:  PC-UFFICIO`
    con due spazi) dà `PC == "PC-UFFICIO"`.
  - `TestStatoDa`: `COMPLETATA CON ERRORI: …` → avvisi, `COMPLETATA (con note: …)` → note,
    `COMPLETATA: tutti i 12 file copiati` → ok, `IN CORSO (…)` → incompleta, `INTERROTTA dall'utente: …` → interrotta,
    `COMPLETATA CON ERRORI (vedi elenco sotto)` dell'ISO → avvisi, `""` → sconosciuto.
  - `TestRigaSicura`: `"TOTALE: 3"` → `"· TOTALE: 3"`, `"  esito: x"` → `"·   esito: x"`, `"PC di origine: y"` →
    `"· PC di origine: y"`; `"C:\\Esito: x"` resta uguale.
  - `TestFormatiNumeri`: `Dimensione` 0 → `"0 B"`, 999 → `"999 B"`, 1500 → `"1,5 KB"`, 999950 → `"1,0 MB"`,
    8200000000 → `"8,2 GB"`; `Numero` 0 → `"0"`, 12430 → `"12.430"`, 1234567 → `"1.234.567"`; `Durata` 0 → `"0 s"`,
    9 s → `"9 s"`, 125 s → `"2 min 5 s"`, 3725 s → `"1 h 2 min"`.
- [ ] **Passo 2:** `cd windows && go test ./internal/trasferimento/formato/` → FAIL (funzioni non definite).
- [ ] **Passo 3: implementare.**
  - `PulisciNome`, in quest'ordine: `norm.NFD` (`golang.org/x/text/unicode/norm`) e via i segni diacritici
    (`unicode.Mn`); `ß`→`ss`, `æ`/`Æ`→`ae`/`AE`, `ø`/`Ø`→`o`/`O`, `œ`/`Œ`→`oe`/`OE`, `ł`/`Ł`→`l`/`L`, `đ`/`Đ`→`d`/`D`,
    `þ`/`Þ`→`th`/`TH`; spazio e `_` → `_`; restano solo `a-zA-Z0-9-._`; ogni sequenza di 2 o più caratteri fra `.` e
    `_` diventa `_` se contiene un `_`, altrimenti `.`; via `_` e `.` ai lati; taglio a 40 caratteri e di nuovo via
    `_` e `.` ai lati.
  - `NomeLibero`: aggiunge un minuto per volta, fino a 600 tentativi; mai `_2`.
  - `LeggiTesto` come `Text.ReadAuto` del launcher (`launcher/src/Util.cs:349-357`): BOM UTF-16LE, UTF-16BE, UTF-8;
    UTF-16LE senza BOM se `len(b) ≥ 4 && b[1] == 0 && b[3] == 0 && b[0] != 0`; UTF-8 valido; altrimenti Windows-1252
    (`golang.org/x/text/encoding/charmap`).
  - `StatoDa`: i prefissi nell'ordine della tabella di §15.6 di motore.md.
  - `RigaSicura`: `"· " + riga` se `strings.TrimSpace(riga)` inizia, senza distinguere maiuscole, con `esito:`,
    `pc di origine:` o `totale:`.
  - `Dimensione` come `sizeText` di `core/src/engine/space.ts` (unità decimali, una cifra, virgola); `Numero` come
    `thousands` di `core/src/engine/fmt.ts`; `Durata` con i formati di `fmtDuration` (§13.4 di motore.md).
- [ ] **Passo 4:** `go mod tidy`: in `go.mod` cambia solo `golang.org/x/text`, che diventa diretto;
  `git diff --exit-code go.sum`. Poi `go test ./internal/trasferimento/formato/` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: nome della copia e righe chiave dei rapporti».

### Compito 2: `formato`, i file della copia

**File:**
- Creare in `windows/internal/trasferimento/formato/`: `nomi.go`, `csv.go`, `scrivi.go`, `manifesto.go`, `indice.go`,
  `blocco.go`
- Test: `csv_test.go`, `scrivi_test.go`, `manifesto_test.go`, `indice_test.go`, `blocco_test.go`

**Interfacce:**
- Consuma: niente dai compiti precedenti.
- Produce:

```go
const (
	NomeRapporto     = "Rapporto_SalvaDati.txt"
	NomeRapportoHTML = "Rapporto_SalvaDati.html"
	NomeManifesto    = "Verifica_SalvaDati.sha256"
	NomeManifestoMD5 = "Verifica_SalvaDati.md5"
	NomeProblemi     = "Elenco_problemi.csv"
	NomeIndice       = "SalvaDati_indice.json"
	NomeBlocco       = "Polaris_in_uso.json"
	NomeVentoy       = ".ventoyignore"
	NomeStatoMEGA    = "Caricamento_MEGA.stato"
	NomeRapportoMEGA = "Caricamento_MEGA.txt"
	SuffissoParziale = ".polaris-parziale"
)
func FileDiServizio(rel string) bool // file che Polaris, Vega o l'ISO scrivono nella copia

func ScriviCSV(w io.Writer, intestazione []string, righe [][]string, testo []bool) error
func ScriviAtomico(percorso string, dati []byte) error

func RigaManifesto(hex, rel string) string // "<hex> *<rel con />\n"
type Manifesto struct {
	Algoritmo string            // "sha256" o "md5"
	Impronte  map[string]string // ChiaveRel(rel) → impronta esadecimale minuscola
	Scartate  int               // righe illeggibili
}
func LeggiManifesto(r io.Reader) (Manifesto, error)
func ChiaveRel(rel string) string // minuscole, "/" come separatore, senza "./" o "/" iniziali

type Indice struct {
	Formato int            `json:"formato"` // 1
	PC      string         `json:"pc"`
	Data    time.Time      `json:"data"`
	Profili []Profilo      `json:"profili"`
	Radici  []Radice       `json:"radici"`
	Zone    map[string]int `json:"zone,omitempty"` // rel con "/" → ZoneId
}
type Profilo struct {
	Nome     string            `json:"nome"`     // nome della cartella del profilo
	Percorso string            `json:"percorso"` // C:\Users\mario
	Note     map[string]string `json:"cartelleNote,omitempty"` // "Documents" → percorso vero
	OneDrive string            `json:"oneDrive,omitempty"`
	Attuale  bool              `json:"attuale,omitempty"`
}
type Radice struct {
	Percorso      string `json:"percorso"`  // percorso originale di Windows
	Rel           string `json:"rel"`       // nella copia, con "/"
	Unita         string `json:"unita"`     // "C:" oppure "\\server\condivisione"
	TipoUnita     string `json:"tipoUnita"` // "fisso", "rimovibile", "rete", "ram"
	CartellaNota  string `json:"cartellaNota,omitempty"` // Desktop, Documents, Downloads, Pictures, Music, Videos, Favorites
	Profilo       string `json:"profilo,omitempty"`
	Reindirizzata bool   `json:"reindirizzata,omitempty"`
	InOneDrive    bool   `json:"inOneDrive,omitempty"`
}
func ScriviIndice(dir string, i *Indice) error // atomico
func LeggiIndice(dir string) (*Indice, error)
func RelNellaCopia(percorso string) string

type Blocco struct {
	PID    int       `json:"pid"`
	Avvio  time.Time `json:"avvio"` // creazione del processo
	PC     string    `json:"pc"`
	Lavoro string    `json:"lavoro"` // "copia", "ritorno", "mega"
	Inizio time.Time `json:"inizio"`
}
type OccupataError struct{ Altro Blocco }
func (e *OccupataError) Error() string
func PrendiBlocco(dir string, b Blocco, vivo func(pid int, avvio time.Time) bool) (libera func(), err error)
```

- [ ] **Passo 1: test che falliscono.**
  - `TestScriviCSV`: `ScriviCSV(&b, []string{"A", "B"}, [][]string{{`x"y`, "3"}, {"p;q", ""}}, []bool{true, false})` →
    `"\uFEFFA;B\r\n\"x\"\"y\";3\r\n\"p;q\";\r\n"`: intestazione mai fra virgolette, colonne di testo sempre, le altre
    solo se contengono `;`, `"`, CR o LF.
  - `TestScriviAtomico`: scrive, sostituisce un file esistente, non lascia file temporanei nella cartella; con la
    cartella mancante dà errore e non crea niente.
  - `TestManifesto`: `RigaManifesto(h, "C/Users/a b.txt")` = `h + " *C/Users/a b.txt\n"`. `LeggiManifesto` accetta
    righe con `*` o con due spazi, separatori `\` o `/`, BOM iniziale, CRLF; righe MD5 a 32 cifre (ISO) →
    `Algoritmo "md5"`; righe illeggibili contate in `Scartate`. `ChiaveRel("C\\Users\\A.TXT") == "c/users/a.txt"`,
    `ChiaveRel("./x/y") == "x/y"`.
  - `TestIndice`: andata e ritorno con tutti i campi; nel JSON ci sono esattamente le chiavi elencate sopra e nessuna
    contiene `sid` o `serial`.
  - `TestRelNellaCopia` (funzione di sole stringhe, accetta `\` e `/`): `C:\Users\mario\Desktop` →
    `C/Users/mario/Desktop`, `d:\` → `D`, `\\srv\dati\x` → `Rete/srv/dati/x`, `\\?\C:\a` → `C/a`,
    `\\?\UNC\srv\x` → `Rete/srv/x`, `/tmp/x` → `R/tmp/x` (solo per i test su Linux).
  - `TestBlocco`: il primo `PrendiBlocco` crea `Polaris_in_uso.json` con i campi `pid, avvio, pc, lavoro, inizio`; il
    secondo, con `vivo` vero e lo stesso PC, dà `*OccupataError` con lavoro e ora nel messaggio; con `vivo` falso, con un
    altro PC o con un file illeggibile prende il blocco; `libera()` cancella il file e una seconda chiamata non fa danni.
  - `TestFileDiServizio`: veri i nomi delle costanti nella radice della copia, `SalvaDati_stato.json`,
    `Rapporto_ritorno_PC_2026-12-21_1530.txt` (e `.html`, `.csv`) e gli altri file di §7.4 di salvadati.md; falsi
    `C/Users/mario/Rapporto_SalvaDati.txt` (non è nella radice) e `Documenti/a.txt`.
- [ ] **Passo 2:** `go test ./internal/trasferimento/formato/` → FAIL.
- [ ] **Passo 3: implementare.**
  - `ScriviAtomico`: file temporaneo nella stessa cartella, `Sync`, chiusura, `os.Rename` (sono file di Polaris nella
    copia).
  - `PrendiBlocco`: `os.OpenFile` con `O_CREATE|O_EXCL`; se esiste, lo legge: è abbandonato se è illeggibile, se il PC
    è un altro o se `vivo(pid, avvio)` è falso, e allora lo riscrive. Messaggio: «Su questa copia sta già lavorando un
    altro Polaris (%s, dalle %s): aspetta che finisca o chiudilo.». Commento
    `shortcut: due PC sulla stessa cartella di rete non si vedono, servirebbe un blocco rinnovato a tempo`.
- [ ] **Passo 4:** `go test ./internal/trasferimento/formato/` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: manifesto, indice, CSV e blocco della copia».

### Compito 3: `formato`, riconoscere le copie

**File:**
- Creare: `windows/internal/trasferimento/formato/copie.go`
- Test: `windows/internal/trasferimento/formato/copie_test.go` (le copie finte si scrivono in `t.TempDir()`)

**Interfacce:**
- Consuma: `LeggiTesto`, `RigheChiave`, `Chiave` (compito 1); le costanti dei nomi (compito 2).
- Produce:

```go
type Origine string
const (
	OriginePolaris Origine = "polaris"
	OrigineVega    Origine = "vega"
	OrigineISO     Origine = "iso"
)
type Copia struct {
	Percorso  string    `json:"percorso"` // E:\SalvaDati_…
	Nome      string    `json:"nome"`
	Origine   Origine   `json:"origine"`
	Chiave    Chiave    `json:"chiave"`
	Manifesto string    `json:"manifesto,omitempty"` // nome del file delle impronte, "" se manca
	Data      time.Time `json:"data"`                // dal nome, se c'è; altrimenti modifica della cartella
}
func Riconosci(dir string) (Copia, bool)
func CercaCopie(radici []string) []Copia // primo livello di ogni radice, la più recente per prima
```

- [ ] **Passo 1: test che falliscono.** `TestRiconosci`:
  - copia di Polaris (prima riga `STARNET Polaris 0.15.0 - Rapporto della copia`, BOM, CRLF, `SalvaDati_indice.json`,
    `.sha256`) → `OriginePolaris`, `Chiave.PC == "PC-RECEPTION"`, stato ok;
  - copia del vecchio Vega (prima riga `STARNET Vega per Windows 1.3.0 - Rapporto della copia`, `.sha256`) →
    `OrigineVega`;
  - copia dell'ISO (prima riga `RAPPORTO SALVADATI 1.0`, `.md5`) → `OrigineISO`, PC letto con due spazi;
  - rapporto UTF-16LE con BOM e rapporto ANSI con `è` → letti;
  - `SalvaDati_X_2026-01-01_1200` con dentro solo una foto → non è una copia;
  - `Backup Mario` con `Verifica_SalvaDati.sha256` → è una copia (`OrigineVega`);
  - `Data` dal nome quando segue l'espressione del launcher, altrimenti la data di modifica.

  `TestCercaCopie`: due radici, copie in ordine dalla più recente; una radice che non esiste si salta.
- [ ] **Passo 2:** `go test ./internal/trasferimento/formato/ -run 'Riconosci|CercaCopie'` → FAIL.
- [ ] **Passo 3: implementare.** È una copia se contiene `Rapporto_SalvaDati.txt`, `Verifica_SalvaDati.sha256` o
  `.md5` (spec §7.2 punto 2). Del rapporto si leggono al massimo i primi 256 KiB, come il launcher. Origine: indice →
  polaris; prima riga non vuota che inizia con `RAPPORTO SALVADATI` oppure `.md5` presente → iso; prima riga che inizia
  con `STARNET Polaris` → polaris; altrimenti vega.
- [ ] **Passo 4:** `go test ./internal/trasferimento/formato/` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: riconoscere le copie di Polaris, Vega e SalvaDati.iso».

### Compito 4: `sistema`, le chiamate a Windows della copia

**File:**
- Creare in `windows/internal/trasferimento/sistema/`: `sistema.go` (tipi, costanti, errori), `sistema_windows.go`,
  `sistema_other.go`
- Test: `sistema_test.go` (tutti i sistemi), `sistema_windows_test.go`

**Interfacce:**
- Consuma: `winapi.Elevated()` (`windows/internal/winapi`).
- Produce:

```go
const (
	AttrSolaLettura = 0x1
	AttrNascosto    = 0x2
	AttrSistema     = 0x4
	AttrDirectory   = 0x10
	AttrCifrato     = 0x4000
	AttrSoloOnline  = 0x441000 // OFFLINE | RECALL_ON_OPEN | RECALL_ON_DATA_ACCESS
)
var (
	ErrNonDisponibile = errors.New("non disponibile su questo sistema")
	ErrRifiutato      = errors.New("Windows non ha dato il permesso")
)
type Unita struct {
	Radice     string `json:"radice"`    // "E:\"
	Etichetta  string `json:"etichetta"`
	Tipo       string `json:"tipo"`      // "rimovibile", "fisso", "rete", "ram", "cd", "assente", "altro"
	FS         string `json:"fs"`        // "NTFS", "exFAT", "FAT32"…
	Cluster    int64  `json:"cluster"`   // byte per blocco; 0 = non noto
	Libero     int64  `json:"libero"`
	Totale     int64  `json:"totale"`
	Sistema    bool   `json:"sistema"`    // disco di Windows
	DiPartenza bool   `json:"diPartenza"` // unità di Polaris.exe
	Errore     string `json:"errore,omitempty"`
}
func ElencoUnita() []Unita
func InfoUnita(percorso string) (Unita, error) // percorso qualunque: risale alla radice del volume
func Meccanico(percorso string) (bool, error)   // errore = non si sa
type Modo struct{ Backup bool }
func ApriLettura(percorso string, m Modo) (*os.File, error)
func RileggiSenzaCache(percorso string, h hash.Hash) (diretto bool, err error)
func Sveglia() (fine func())
func PrivilegioBackup() bool
func ImpostaDate(f *os.File, creazione, modifica time.Time) error // creazione zero = non cambia
func ImpostaDateCartella(percorso string, creazione, modifica time.Time) error
func ImpostaAttributi(percorso string, attr uint32) error
func Attributi(fi fs.FileInfo) uint32
func Creazione(fi fs.FileInfo) time.Time
func Collegamento(fi fs.FileInfo) bool
func CartellaNota(nome string) (string, error) // "Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos", "Favorites"
func LeggiZona(percorso string) int            // 0 = nessun contrassegno
func ScriviZona(percorso string, zona int) error
func Amministratore() bool
func Riavvia(argomenti []string) error         // ErrRifiutato se l'utente dice no
func AvvioProcesso() time.Time
func ProcessoVivo(pid int, avvio time.Time) bool
func PercorsoLungo(p string) string
```

- [ ] **Passo 1: test che falliscono.**
  - `TestPercorsoLungo` (sole stringhe, gira ovunque): `C:\a` → `\\?\C:\a`, `\\srv\x` → `\\?\UNC\srv\x`,
    `\\?\C:\a` resta uguale; i percorsi relativi restano uguali.
  - `TestRipieghi` (solo fuori da Windows): `ApriLettura` legge un file; `RileggiSenzaCache` dà la stessa impronta
    SHA-256 della lettura normale; `Collegamento` è vero per un link simbolico; `ImpostaDate` cambia la data di
    modifica; `ProcessoVivo(os.Getpid(), AvvioProcesso())` è vero; `Riavvia` dà `ErrNonDisponibile`.
  - `TestUnitaWindows`: `ElencoUnita()` contiene il disco di sistema con `Sistema` vero e `FS` non vuoto; `InfoUnita`
    su una cartella di `t.TempDir()` dà la stessa radice del disco di sistema; `Meccanico` non va in errore sul disco
    di sistema.
  - `TestLetturaWindows`: `ApriLettura` con `Backup` vero legge un file aperto da un altro handle in scrittura;
    `RileggiSenzaCache` dà l'impronta giusta e `diretto` vero su NTFS; `Sveglia()` e `fine()` non vanno in errore.
  - `TestDateAttributiWindows`: `ImpostaDate` sullo stesso handle rimette creazione e modifica (letti con `Creazione`
    e `ModTime`); `ImpostaDateCartella` fa lo stesso con una cartella; `ImpostaAttributi` mette sola lettura e nascosto
    e `Attributi` li rilegge.
  - `TestCollegamentoWindows`: una giunzione (`cmd /c mklink /J`) e un link simbolico a cartella sono collegamenti; una
    cartella e un file normali no; un `fs.FileInfo` finto con `ModeIrregular` e attributi `0x400000` (segnaposto di
    OneDrive) non è un collegamento.
  - `TestZonaWindows`: `ScriviZona(p, 3)` poi `LeggiZona(p) == 3`; un file senza contrassegno dà 0.
  - `TestCartellaNotaWindows`: `CartellaNota("Documents")` dà una cartella che esiste (senza stamparla).
  - `TestProcessoWindows`: `ProcessoVivo(os.Getpid(), AvvioProcesso())` vero; con `avvio` spostato di un'ora falso;
    con un pid finito (un `cmd /c exit` già terminato) falso.
- [ ] **Passo 2:** `go test ./internal/trasferimento/sistema/` → FAIL.
- [ ] **Passo 3: implementare.** Su Windows:
  - `ElencoUnita`: `GetLogicalDrives`, tipi con `GetDriveType` (§15.5 di motore.md), salta cd, assente e altro, una
    goroutine per unità con 2,5 s al massimo ciascuna; `Sistema` = unità di `%SystemDrive%`; `DiPartenza` = unità di
    `os.Executable()`.
  - `InfoUnita`: `GetVolumePathNameW`, `GetDiskFreeSpaceExW`, `GetVolumeInformationW`, `GetDiskFreeSpaceW` per il
    blocco.
  - `Meccanico`: `\\.\X:` con `IOCTL_STORAGE_QUERY_PROPERTY` (0x2D1400), `StorageDeviceSeekPenaltyProperty` (7),
    byte 8 = `IncursSeekPenalty`; come `queryProperty` in `internal/sensors/sensors_windows.go:218-275`, che non è
    esportata.
  - `ApriLettura`: `CreateFile(PercorsoLungo(p), GENERIC_READ, 7, nil, OPEN_EXISTING, flag, 0)` con
    `FILE_FLAG_SEQUENTIAL_SCAN` (0x08000000) più `FILE_FLAG_BACKUP_SEMANTICS` (0x02000000) se `Backup`; mai
    `FILE_FLAG_OPEN_NO_RECALL`, così un file solo online si scarica quando la copia lo chiede (§10.5 di motore.md).
  - `RileggiSenzaCache`: flag 0x28000000 (`NO_BUFFERING | SEQUENTIAL_SCAN`), buffer da 4 MiB allineato a 4096 e
    letture in multipli di 4096; se il volume rifiuta (`ERROR_INVALID_PARAMETER`) riapre con 0x08000000 e dà
    `diretto` falso.
  - `Sveglia`: una goroutine con `runtime.LockOSThread` chiama `SetThreadExecutionState(0x80000001)`, aspetta `fine`,
    poi `SetThreadExecutionState(0x80000000)`.
  - `PrivilegioBackup`: `AdjustTokenPrivileges` per `SeBackupPrivilege`, poi rilegge i privilegi del token
    (`GetTokenInformation`, `TokenPrivileges`) e dà vero solo se risulta attivo.
  - `ImpostaDate`: `SetFileTime` sull'handle del file; `ImpostaDateCartella`: `CreateFile` con
    `FILE_WRITE_ATTRIBUTES` e `FILE_FLAG_BACKUP_SEMANTICS`, poi `SetFileTime`.
  - `Attributi` e `Creazione` da `fi.Sys().(*syscall.Win32FileAttributeData)`.
  - `Collegamento`: `fi.Mode()&fs.ModeSymlink != 0`, oppure attributo `AttrDirectory` con `!fi.IsDir()` (così Go
    ≥ 1.23 mostra giunzioni e punti di montaggio). Un `ModeIrregular` senza questi casi (segnaposto di OneDrive) non è
    un collegamento.
  - `CartellaNota`: `windows.KnownFolderPath` con `FOLDERID_Desktop`, `_Documents`, `_Downloads`, `_Pictures`,
    `_Music`, `_Videos`, `_Favorites` (tutti in `golang.org/x/sys/windows` v0.30.0).
  - `LeggiZona`/`ScriviZona`: flusso `<percorso>:Zone.Identifier`, testo `[ZoneTransfer]\r\nZoneId=%d\r\n`.
  - `Amministratore` = `winapi.Elevated()`. `Riavvia`: `ShellExecuteW` con verbo `runas` su `os.Executable()` e gli
    argomenti fra virgolette; `ERROR_CANCELLED` (1223) → `ErrRifiutato`.
  - `AvvioProcesso`/`ProcessoVivo`: `GetProcessTimes`; `OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION)`,
    `GetExitCodeProcess` = `STILL_ACTIVE` (259) e creazione entro 1 s da `avvio`.

  Fuori da Windows: `ApriLettura` = `os.Open`; `RileggiSenzaCache` = lettura normale con `diretto` falso; `Sveglia`,
  `ImpostaAttributi`, `ScriviZona` senza effetto; `ImpostaDate`/`ImpostaDateCartella` = `os.Chtimes` con la sola
  modifica; `Attributi` 0; `Creazione` = `ModTime`; `Collegamento` = `ModeSymlink`; `LeggiZona` 0; `ElencoUnita` nil;
  `InfoUnita`, `Meccanico`, `CartellaNota`, `Riavvia` → `ErrNonDisponibile`; `Amministratore` falso; `ProcessoVivo`
  con il segnale 0.
- [ ] **Passo 4:** `go test ./internal/trasferimento/sistema/` → PASS; `GOOS=windows GOARCH=amd64 go vet
  ./internal/trasferimento/...`, poi con arm64 e 386 → ok.
- [ ] **Passo 5: commit** «Trasferimento: chiamate a Windows per la copia».

### Compito 5: `copia`, albero, utenti, misure e selezione

**File:**
- Creare in `windows/internal/trasferimento/copia/`: `selezione.go`, `albero.go`, `utenti_windows.go`,
  `utenti_other.go`, `misure.go`
- Test: `selezione_test.go`, `albero_test.go`, `misure_test.go`, `utenti_windows_test.go`

**Interfacce:**
- Consuma: `sistema.Collegamento`, `sistema.Attributi`, `sistema.AttrSoloOnline`, `sistema.Unita` (compito 4).
- Produce:

```go
type Selezione struct {
	Segni   map[string]bool `json:"segni"`   // cartella → inclusa (con tutto quello che ha sotto, salvo segni più vicini)
	Sciolti map[string]bool `json:"sciolti"` // cartella → includi i file che stanno direttamente lì
}
func (s Selezione) Cartella(dir string) bool // segno più vicino risalendo il percorso; nessuno = falso
func (s Selezione) File(dir string) bool     // Sciolti[dir] se c'è, altrimenti Cartella(dir)
func (s Selezione) Visita(dir string) bool   // Cartella(dir), o un segno vero (anche in Sciolti) più in basso
func (s Selezione) Radici() []string         // percorsi con un segno vero senza un antenato che sia anch'esso radice
func (s Selezione) Vuota() bool

type Nodo struct {
	Percorso string `json:"percorso"`
	Nome     string `json:"nome"`
	Tipo     string `json:"tipo"` // "cartella", "collegamento" (elencato, non seguito), "sistema" (esclusa)
}
type Utente struct {
	Nome      string `json:"nome"`
	Percorso  string `json:"percorso"`
	Attuale   bool   `json:"attuale"`
	Leggibile bool   `json:"leggibile"` // falso: «serve amministratore»
}
func Figli(dir string) ([]Nodo, error)            // solo cartelle, per nome senza maiuscole
func Dischi(u []sistema.Unita) []Nodo             // fisso, rimovibile, rete, ram; Nome «Etichetta (X:)»
func Utenti() []Utente                            // Windows: ProfileList; altrove nil
func SelezioneIniziale(u []Utente) Selezione      // profilo attuale sì, la sua AppData no
func CartellaDiSistema(nome string, inRadice bool) bool // §5.2 di motore.md

type Conteggio struct {
	Percorso       string `json:"percorso"`
	File           int64  `json:"file"`
	Byte           int64  `json:"byte"`
	SoloOnline     int64  `json:"soloOnline"`
	ByteSoloOnline int64  `json:"byteSoloOnline"`
	NonLette       int64  `json:"nonLette"` // sottocartelle che non si sono potute leggere
	Errore         string `json:"errore,omitempty"`
}
func Conta(ctx context.Context, dir string) Conteggio // al massimo 2 conteggi insieme in tutto il processo
```

- [ ] **Passo 1: test che falliscono** (percorsi costruiti con `filepath.Join`, così girano su Linux e Windows).
  - `TestSelezione`: con `Segni = {mario: true, mario/AppData: false, mario/AppData/Roaming/Thunderbird: true}`:
    `Cartella(mario/Documenti)` vero, `Cartella(mario/AppData/Local)` falso, `Visita(mario/AppData)` vero,
    `Visita(mario/AppData/Local)` falso, `Cartella(mario/AppData/Roaming/Thunderbird/x)` vero, `Radici() == [mario]`.
    Con `Sciolti = {mario/AppData: true}`: `File(mario/AppData)` vero e `Cartella(mario/AppData)` falso. Chiavi scritte
    con maiuscole diverse o con il separatore in fondo danno le stesse risposte. Selezione vuota: `Vuota()` vero,
    `Radici()` nil. `{D/Dati: false, D/Dati/Lavoro: true}` → `Radici() == [D/Dati/Lavoro]`.
  - `TestSelezioneIniziale`: utenti `mario` (attuale) e `anna` → `Segni == {<mario>: true, <mario>/AppData: false}`.
  - `TestFigli`: cartelle `b` e `A`, un file e un link simbolico `link` a una cartella → `A`, `b`, `link`; `link` ha
    `Tipo "collegamento"`; il file non c'è.
  - `TestCartellaDiSistema`: (`$Recycle.Bin`, vero) → vero; (`$Recycle.Bin`, falso) → falso;
    (`SYSTEM VOLUME INFORMATION`, vero) → vero; (`Config.Msi`, vero) → vero; (`Documenti`, vero) → falso.
  - `TestConta`: tre file da 1, 10 e 100 byte in cartelle annidate e un link simbolico a un file grande → `File 3`,
    `Byte 111`; con il contesto già annullato, `Errore` non vuoto.
  - `TestUtentiWindows`: c'è il profilo di `os.UserHomeDir()` con `Attuale` vero; nessun profilo di sistema
    (`systemprofile`, `LocalService`, `NetworkService`); niente stampato.
- [ ] **Passo 2:** `go test ./internal/trasferimento/copia/` → FAIL.
- [ ] **Passo 3: implementare.**
  - Chiave dei segni: `strings.ToLower(filepath.Clean(p))` senza separatore in fondo, salvo la radice di un volume.
  - `Figli`: `os.ReadDir`; `sistema.Collegamento` → «collegamento»; nella radice di un volume i nomi di §5.2 →
    «sistema».
  - `Utenti` su Windows: chiavi `S-1-5-21-*` di `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList`,
    valore `ProfileImagePath` espanso; si saltano le cartelle che non esistono; `Leggibile` = `os.ReadDir` riuscito;
    `Attuale` = uguale, senza maiuscole, a `os.UserHomeDir()`. I SID non escono dalla funzione.
  - `Conta`: `filepath.WalkDir` senza seguire i collegamenti, salta le cartelle di sistema nella radice, conta a parte
    i file con `sistema.AttrSoloOnline`; un semaforo da 2 a livello di pacchetto.
- [ ] **Passo 4:** `go test ./internal/trasferimento/copia/` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: albero, utenti, misure e selezione della copia».

### Compito 6: `copia`, le cause dei problemi

**File:**
- Creare: `windows/internal/trasferimento/copia/cause.go`
- Test: `windows/internal/trasferimento/copia/cause_test.go`

**Interfacce:**
- Produce:

```go
type Causa struct {
	ID      string   `json:"id"`      // "in-uso" … "altro"
	Numero  int      `json:"numero"`  // 1-19, ordine di §10.1 di motore.md
	Titolo  string   `json:"titolo"`
	Gravita string   `json:"gravita"` // "errore", "avviso", "nota"
	Perche  string   `json:"perche"`
	Passi   []string `json:"passi"`
}
var Cause []Causa
func CausaPer(id string) Causa
type Lato int
const (
	LatoPC Lato = iota
	LatoDestinazione
)
func Classifica(err error, lato Lato, attr uint32, destFAT bool) string // id della causa
func CodiceWindows(err error) uint32                                     // 0 se non è un syscall.Errno
func Transitorio(err error) bool                                         // 4, 32, 33, 1450
```

- [ ] **Passo 1: test che falliscono.** `TestClassifica`, con `syscall.Errno(n)`:
  32 e 1224 → `in-uso`; 5 dal PC → `accesso`; 5 dal PC con `attr` 0x4000 → `efs`; 6002 → `efs`;
  23 dal PC → `lettura`, dalla destinazione → `scrittura`; 3 dal PC → `sparito`, dalla destinazione → `percorso`;
  1 dal PC → `speciale`, dalla destinazione → `altro`; 362 → `cloud`; 5 dal PC con `attr` 0x400000 → `cloud`;
  112 → `spazio`; 223 con `destFAT` → `fat32`, senza → `altro`; 225 → `virus`; 19 → `protetta`; 1167 → `dispositivo`;
  206 → `percorso`; 123 → `nome`; 9999 → `altro`; un errore che non è `syscall.Errno` → `altro`.
  `TestCause`: 19 voci con gli id e i titoli di §10.1 nell'ordine; ogni causa di gravità «errore» ha almeno un passo;
  `modificato` è «avviso», `speciale` è «nota». `TestTransitorio`: 4, 32, 33, 1450 veri; 5 falso.
- [ ] **Passo 2:** `go test ./internal/trasferimento/copia/ -run 'Classifica|Cause|Transitorio'` → FAIL.
- [ ] **Passo 3: implementare.** `Classifica` segue §10.2 (ordine dei controlli e tabella) e §10.3 (correzioni con gli
  attributi, `fat32` solo su FAT) di motore.md; titoli, «Perché» e passi parola per parola da §12.3, con «Vega» →
  «Polaris». Funziona con i numeri, quindi anche su Linux.
- [ ] **Passo 4:** `go test ./internal/trasferimento/copia/` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: le cause dei problemi della copia».

### Compito 7: `copia`, piano e controlli prima di copiare

**File:**
- Creare in `windows/internal/trasferimento/copia/`: `ambiente.go`, `piano.go`, `esclusi.go`
- Test: `piano_test.go`, `esclusi_test.go`

**Interfacce:**
- Consuma: `formato.PulisciNome`, `NomeLibero`, `Riconosci`, `RelNellaCopia`, `Indice`, `Radice`, `Profilo`
  (compiti 1-3); `sistema.*` (compito 4); `Selezione`, `Utente`, `CartellaDiSistema` (compito 5).
- Produce:

```go
type Ambiente struct {
	PC             string
	Versione       string // di Polaris, per i rapporti
	Utente         string // utente di Windows, per il rapporto
	Amministratore bool
	Backup         bool   // Amministratore e SeBackupPrivilege attivo
	Ora            func() time.Time
	Attesa         func(time.Duration)
	InfoUnita      func(percorso string) (sistema.Unita, error)
	Meccanico      func(percorso string) (bool, error)
	Apri           func(percorso string, m sistema.Modo) (*os.File, error)
	Crea           func(percorso string) (*os.File, error) // O_CREATE|O_TRUNC|O_WRONLY sulla destinazione
	Rileggi        func(percorso string, h hash.Hash) (bool, error)
	Utenti         func() []Utente
	CartelleNote   func(u Utente) map[string]string
	Vivo           func(pid int, avvio time.Time) bool
	Avvio          time.Time
	Sveglia        func() func()
}
func AmbienteVero(versione string) Ambiente

type Richiesta struct {
	Segni     map[string]bool `json:"segni"`
	Sciolti   map[string]bool `json:"sciolti"`
	Unita     string          `json:"unita"`     // radice della destinazione, "E:\"
	Nome      string          `json:"nome"`      // come l'ha scritto il tecnico
	Aggiorna  string          `json:"aggiorna"`  // copia da aggiornare; "" = nuova
	Verifica  string          `json:"verifica"`  // "completa" | "rapida"
	OneDrive  bool            `json:"oneDrive"`  // scarica i file solo online
	Parallelo int             `json:"parallelo"` // 0 = automatico, 1-16
	Tentativo int             `json:"-"`         // 1, poi +1 a ogni «Riprova»
}
func (r Richiesta) Selezione() Selezione

type Voce struct {
	Sorgente  string
	Rel       string // nella copia, con "/"
	Byte      int64
	Modifica  time.Time
	Creazione time.Time
	Attributi uint32
	Zona      int
}
type Escluso struct {
	Percorso string `json:"percorso"`
	Regola   string `json:"regola"`
	Byte     int64  `json:"byte"`
}
type Avviso struct {
	ID     string   `json:"id"` // "spazio" | "fat32"
	Titolo string   `json:"titolo"`
	Testo  string   `json:"testo"`
	Passi  []string `json:"passi"`
}
type Problema struct {
	Causa     string `json:"causa"`
	Percorso  string `json:"percorso"`
	Cartella  bool   `json:"cartella"`
	Byte      int64  `json:"byte"`
	Quando    string `json:"quando"` // "analisi", "copia", "verifica"
	Codice    uint32 `json:"codice"`
	Messaggio string `json:"messaggio"`
}
type Piano struct {
	Cartella     string // percorso completo della copia
	Nuova        bool
	Unita        sistema.Unita
	File         []Voce // da copiare adesso
	Presenti     []Voce // già nella copia (aggiornamento)
	Cartelle     []Voce // da ricreare, con le date
	Collegamenti []string
	Esclusi      []Escluso
	SoloOnline   []Voce
	NonLette     []Problema
	Trovati      int64
	ByteTrovati  int64
	Avvisi       []Avviso
	Parallelo    int
	Indice       formato.Indice
}
func ControllaDestinazione(r Richiesta, amb Ambiente) (cartella string, u sistema.Unita, err error)
func Analizza(ctx context.Context, r Richiesta, cartella string, u sistema.Unita, amb Ambiente,
	avanza func(trovati int64, corrente string)) (*Piano, error)
func ScegliParallelo(scelto int, meccanico bool) int
func GiaPresente(v Voce, fi fs.FileInfo, fat bool) bool
func Regola(dir, nome string, byte int64, inRadice bool) string // "" = non escluso
```

- [ ] **Passo 1: test che falliscono** (su `t.TempDir()`, con un `Ambiente` finto).
  - `TestControllaDestinazione`, un caso per controllo, nell'ordine di §15 e §4.6 di motore.md: selezione vuota →
    «Non hai scelto nessuna cartella da copiare.»; `Unita` vuota → «Scegli dove copiare: collega una penna o un disco
    esterno.»; `InfoUnita` in errore → messaggio con «non è raggiungibile»; destinazione dentro una cartella scelta →
    «La destinazione è dentro una delle cartelle da copiare»; `Unita.Sistema` → «è il disco di Windows: la copia va
    fatta su un'unità esterna»; cartella non scrivibile (salta se il test gira come root) → errore della prova di
    scrittura e nessun `.polaris-prova` rimasto; caso buono → cartella `SalvaDati_<nome>_<data>_<ora>` creata.
  - `TestNomeInAnalisi`: `Nome "Studio Rossi"` con la cartella delle 15:30 già presente → `…_Studio_Rossi_<data>_1531`.
    `Aggiorna` su una copia dell'ISO → errore con «SalvaDati.iso» («Le copie fatte da SalvaDati.iso non si aggiornano:
    fai una copia nuova.»); su una copia di Polaris → `Cartella == Aggiorna`, `Nuova` falso.
  - `TestAnalizza`: albero `mario/NTUSER.DAT`, `mario/ntuser.dat.LOG1`, `mario/Documenti/a.txt` (10 B),
    `mario/Documenti/~$a.docx` (162 B), `mario/Documenti/~$grosso.docx` (5000 B), `mario/AppData/Local/x`, link
    `mario/link`; segni `{mario: true, mario/AppData: false}` → `File` = `a.txt` e `~$grosso.docx` con
    `Rel == formato.RelNellaCopia(sorgente)`; `Esclusi` = i due `ntuser` (regola del registro) e `~$a.docx` (regola di
    Office); `Collegamenti` = `[mario/link]`; `AppData` non visitata; `Trovati == 5`; indice con una radice `mario`.
  - `TestEsclusi` (`Regola`): `hiberfil.sys`, `pagefile.sys`, `swapfile.sys`, `dumpstack.log`, `dumpstack.log.tmp`
    esclusi solo con `inRadice`; `NTUSER.DAT`, `ntuser.dat.LOG2`, `ntuser.ini`, `ntuser.pol` solo in una cartella che
    contiene `NTUSER.DAT`; `UsrClass.dat` solo con `\microsoft\windows` nel percorso; `~$x.docx` da 4096 B escluso, da
    4097 B no; le cartelle `SalvaDati_*` escluse solo sull'unità della destinazione, la copia stessa sempre. Testi delle
    regole da §5.4 di motore.md.
  - `TestAvvisoSpazio`: con `Libero = serve + 8 MiB − 1` c'è l'avviso «spazio» e il testo contiene «mancano circa»;
    con `+ 8 MiB` no; con blocchi da 64 KiB e molti file piccoli il testo contiene «blocchi da».
  - `TestAvvisoFAT32`: `FS "FAT32"` e un file sparso da 5 GB (`Truncate`) → avviso «fat32», file fuori dal conto
    dello spazio; con `FS "exFAT"` niente avviso.
  - `TestSoloOnline`: con `OneDrive` falso un file con `AttrSoloOnline` (attributi finti tramite un `Ambiente` di prova
    che li forza) finisce in `SoloOnline`; con `OneDrive` vero in `File`.
  - `TestGiaPresente`: stessa dimensione e modifica +2 s → vero; +2,02 s → falso; FAT e +3600 s → vero; dimensione
    diversa → falso.
  - `TestScegliParallelo`: (0, falso) → 4; (0, vero) → 2; (20, _) → 16; (1, _) → 1.
- [ ] **Passo 2:** `go test ./internal/trasferimento/copia/` → FAIL.
- [ ] **Passo 3: implementare.**
  - `ControllaDestinazione`: i controlli di §4.1 e §15 nell'ordine dei test, testi di §4.6; la prova di scrittura crea,
    scrive e cancella `.polaris-prova`. Il nome: `NomeLibero(radice, PulisciNome(r.Nome, amb.PC), amb.Ora(), …)`.
  - `Analizza`: parte da `Selezione.Radici()`; scende in una cartella solo se `Visita` è vero; prende i file sciolti solo
    se `File(dir)` è vero; non segue i collegamenti; segna le cartelle illeggibili in `NonLette`; con l'aggiornamento
    confronta ogni file con quello nella copia (`GiaPresente`, nome senza maiuscole). Per sapere se un file è sul FAT
    usa `u.FS`.
  - Spazio e FAT32 come §7.1-7.3 di motore.md: blocco `cl` = `u.Cluster` o 4096; ogni file conta `ceil(size/cl)·cl`,
    ogni cartella `cl`; avviso se `libero < serve + 8 MiB`; nota sui blocchi se `dati + dati/4 < serve` e
    `cl ≥ 32 KiB`; FAT = FAT32, FAT, FAT16, FAT12 (non exFAT), limite `0xFFFFFFFF` byte.
  - Parallelo: `ScegliParallelo(r.Parallelo, …)` con `meccanico` vero se un'unità di partenza è meccanica o non si sa.
  - Indice (spec §8): una `Radice` per ogni radice della selezione; `Profili` dagli utenti il cui profilo contiene una
    radice o sta sotto una radice, con `CartelleNote` da `amb.CartelleNote` (utente attuale: `sistema.CartellaNota`;
    altri utenti: le sottocartelle predefinite che esistono); `Reindirizzata` se la cartella nota non sta sotto il
    profilo; `Zone` dai file con `Zona > 0` (`sistema.LeggiZona`).
- [ ] **Passo 4:** `go test ./internal/trasferimento/copia/` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: piano della copia e controlli della destinazione».

### Compito 8: `copia`, il motore

**File:**
- Creare: `windows/internal/trasferimento/copia/motore.go`
- Test: `windows/internal/trasferimento/copia/motore_test.go`, `motore_windows_test.go`

**Interfacce:**
- Consuma: `Piano`, `Voce`, `Problema`, `Richiesta`, `Ambiente` (compito 7); `Classifica`, `Transitorio`,
  `CodiceWindows` (compito 6); `formato.SuffissoParziale`; `sistema.ImpostaDate`, `ImpostaDateCartella`,
  `ImpostaAttributi`.
- Produce:

```go
type Avanzamento struct {
	Fase       string `json:"fase"` // "copia" | "verifica"
	File       int64  `json:"file"`
	FileTotali int64  `json:"fileTotali"`
	Byte       int64  `json:"byte"`
	ByteTotali int64  `json:"byteTotali"`
	Corrente   string `json:"corrente"`
	Velocita   int64  `json:"velocita"` // byte al secondo, media
}
type Risultato struct {
	Copiati, ByteCopiati int64
	Riletti              int64
	Diretta              bool              // rilettura senza cache riuscita su tutti i file
	CartelleCreate       int64
	DateNonConservate    int64
	Problemi             []Problema
	Impronte             map[string]string // rel → SHA-256, dei file copiati adesso
	Fatale               string            // interruzione per la destinazione; "" altrimenti
	Interrotta           bool              // dall'utente
	DuranteVerifica      bool
	Inizio, Fine         time.Time
}
func Copia(ctx context.Context, p *Piano, r Richiesta, amb Ambiente, avanza func(Avanzamento)) *Risultato
```

- [ ] **Passo 1: test che falliscono** (Linux, `t.TempDir()`; `amb.Attesa` registra le pause senza aspettare).
  - `TestCopiaSemplice`: 50 file di varie misure, uno da 40 MiB → tutti copiati, contenuto e data di modifica uguali,
    `Impronte` uguali allo SHA-256 dei file, nessun `.polaris-parziale` rimasto.
  - `TestCopiaParallelo`: con `amb.Apri` che conta le aperture contemporanee, al massimo `p.Parallelo` file piccoli
    insieme e mai due file da 32 MiB o più insieme.
  - `TestFileInUso`: `Apri` dà `syscall.Errno(32)` due volte e poi riesce → copiato, pause registrate 300 ms e 600 ms;
    sempre 32 → `Problema` `in-uso` dopo 3 tentativi.
  - `TestFileModificato`: il file cambia mentre si legge → un nuovo tentativo dopo 400 ms; se cambia ancora, resta
    nella copia con `Problema` `modificato`.
  - `TestDestinazioneStaccata`: dopo 10 file la cartella della copia diventa un file normale → `Fatale` con «si è
    scollegata durante la copia», i file dopo non si tentano.
  - `TestQuarantaErrori`: `amb.Crea` dà `syscall.Errno(29)` sempre → `Fatale` con «non accetta più scritture: 40
    errori di fila»; con 39 errori e poi un successo, niente `Fatale`.
  - `TestSpazioFinito`: `amb.Crea` dà 112 su un file → causa `spazio`, poi i file che non entrano nello spazio rimasto
    falliscono subito con `spazio` (§9.1 di motore.md).
  - `TestVerificaCompleta`: `amb.Rileggi` dà un'impronta sbagliata la prima volta per un file → ricopiato e giusto;
    sempre sbagliata → il file si cancella dalla copia e c'è `Problema` `verifica` con «riletto dalla destinazione, il
    contenuto è diverso dall'originale».
  - `TestVerificaRapida`: nessuna rilettura; un file cancellato dalla copia prima del controllo finale → `Problema`
    `verifica` (§11.1).
  - `TestInterrotta`: contesto annullato dopo 5 file → `Interrotta`, nessun `.polaris-parziale`, i file già copiati
    intatti.
  - `TestAggiornaNonCancella`: un file della copia che non c'è più sul PC resta; un file aggiornato con la sola lettura
    nella copia si riscrive.
  - `TestCopiaWindows`: file con sola lettura e nascosto, percorso oltre 260 caratteri, nome con accenti
    (`perché è.txt`), data di creazione nel 2020 → attributi e date rimessi; con `Backup` vero (la CI è
    amministratore) la lettura funziona; una giunzione che punta alla cartella madre è in `Collegamenti` e non si
    segue; un file `a.` (creato con `\\?\`) accanto a un file `a`: nella copia ci sono tutti e due, oppure `a.` è fra i
    problemi con la causa `nome`, e `a` non viene mai sovrascritto.
- [ ] **Passo 2:** `go test ./internal/trasferimento/copia/ -run 'Copia|File|Destinazione|Quaranta|Spazio|Verifica|Interrotta|Aggiorna'`
  → FAIL.
- [ ] **Passo 3: implementare** (§8-§11 di motore.md).
  - `p.Parallelo` lavoratori per i file sotto i 32 MiB; una corsia sola per quelli da 32 MiB in su, con lettura
    anticipata di 3 blocchi da 4 MiB; buffer da 4 MiB per lavoratore.
  - Ogni file: `amb.Apri` (con `Backup` se `amb.Backup`), `amb.Crea("<dest>" + SuffissoParziale)`, SHA-256 mentre si
    legge, `Truncate(size)` da 8 MiB, `Sync` da 32 MiB, `sistema.ImpostaDate` sull'handle prima di chiuderlo,
    `os.Rename` sul nome finale (file di Polaris nella copia), poi attributi `attr & 0x7`. Nell'aggiornamento, prima di
    rinominare, si tolgono gli attributi al file vecchio della copia. Sulla destinazione ogni percorso passa da
    `sistema.PercorsoLungo`, anche in `os.Rename`: senza `\\?\` Windows toglie punti e spazi in fondo e `a.` finirebbe
    sopra `a`.
  - Errori: `Transitorio` → 3 tentativi con pause di 300 e 600 ms; poi `Classifica`. File cambiato (dimensione o
    modifica prima e dopo) → un tentativo dopo 400 ms, poi `modificato`. File oltre 4 GB su FAT → `fat32` senza
    provare. Dopo un errore di scrittura: se la cartella della copia non è più una cartella → `Fatale` e causa
    `dispositivo`; `scrittura`, `dispositivo` e `protetta` di fila contano verso 40, un successo azzera (§10.3). Un file
    fallito non lascia il suo `.polaris-parziale`.
  - Cartelle create alla fine con le date, dalla più profonda (`ImpostaDateCartella`).
  - Verifica completa (§11.2): rilegge i file copiati adesso con `amb.Rileggi` e confronta; diverso → ricopia una
    volta; ancora diverso → cancella e segnala. Controllo rapido (§11.1) sempre: presenza e dimensione di `File` e
    `Presenti`.
- [ ] **Passo 4:** `go test -race ./internal/trasferimento/copia/` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: motore della copia in parallelo con verifica».

### Compito 9: `copia`, lavoro, rapporti e impostazioni

**File:**
- Creare in `windows/internal/trasferimento/copia/`: `lavoro.go`, `esito.go`, `rapporto.go`, `rapporto_html.go`,
  `impostazioni.go`
- Test: `lavoro_test.go`, `rapporto_test.go`, `impostazioni_test.go`

**Interfacce:**
- Consuma: tutto il pacchetto `copia` (compiti 5-8); `formato.*` (compiti 1-3).
- Produce:

```go
type Gruppo struct {
	Causa  Causa    `json:"causa"`
	File   int64    `json:"file"`
	Byte   int64    `json:"byte"`
	Esempi []string `json:"esempi"` // al massimo 20 percorsi
}
type Esito struct {
	Testo       string        `json:"testo"` // valore della riga «Esito:»
	Stato       formato.Stato `json:"stato"`
	Copiati     int64         `json:"copiati"`
	GiaPresenti int64         `json:"giaPresenti"`
	NonCopiati  int64         `json:"nonCopiati"`
	Esclusi     int64         `json:"esclusi"`
	SoloOnline  int64         `json:"soloOnline"`
	Byte        int64         `json:"byte"`
	Gruppi      []Gruppo      `json:"gruppi"`
	Rapporto    string        `json:"rapporto"` // percorso del .txt
}
type Stato struct {
	Fase        string       `json:"fase"` // "analisi", "conferma", "copia", "verifica", "finita"
	Cartella    string       `json:"cartella"`
	Trovati     int64        `json:"trovati"`
	Corrente    string       `json:"corrente,omitempty"`
	Avanzamento *Avanzamento `json:"avanzamento,omitempty"`
	Avvisi      []Avviso     `json:"avvisi,omitempty"` // fase "conferma"
	Esito       *Esito       `json:"esito,omitempty"`  // fase "finita"
	Errore      string       `json:"errore,omitempty"` // controlli falliti o copia annullata
}
type Lavoro struct{ /* privato */ }
func Avvia(r Richiesta, amb Ambiente) *Lavoro
func (l *Lavoro) Riprova() *Lavoro // stessa richiesta, Aggiorna = la copia appena fatta, Tentativo+1
func (l *Lavoro) Stato() Stato
func (l *Lavoro) Conferma(continua bool) bool // falso se non aspetta una conferma
func (l *Lavoro) Ferma() bool                 // vero se stava lavorando
func (l *Lavoro) Fatto() <-chan struct{}

type Impostazioni struct {
	Verifica  string `json:"verifica"`  // "completa" (predefinita) | "rapida"
	OneDrive  bool   `json:"oneDrive"`
	Parallelo int    `json:"parallelo"` // 0 = automatico
}
func CartellaDati() string // os.UserCacheDir() + "STARNET Polaris"
func LeggiImpostazioni(dir string) Impostazioni
func SalvaImpostazioni(dir string, i Impostazioni) error // trasferimento.json, atomico
```

- [ ] **Passo 1: test che falliscono** (Linux, `Ambiente` finto con sorgenti e «unità» in `t.TempDir()`).
  - `TestLavoroCompleto`: fasi analisi → copia → verifica → finita; nella cartella: `Rapporto_SalvaDati.txt` (BOM,
    CRLF, prima riga `STARNET Polaris <versione> - Rapporto della copia`, righe `Esito:`, `PC di origine:` e `TOTALE:`
    una volta sola ciascuna e nei primi 4000 caratteri, esito che inizia con «COMPLETATA: tutti i 3 file copiati e
    verificati»), `Rapporto_SalvaDati.html`, manifesto con 3 righe `<64 cifre> *<rel>` ordinate, indice, `.ventoyignore`
    vuoto, niente CSV, niente `Polaris_in_uso.json`; `formato.Riconosci` dà origine polaris e stato ok. I conti
    tornano: `Copiati + GiaPresenti + NonCopiati + Esclusi + SoloOnline` è uguale ai file trovati dall'analisi (anche
    in `TestProblemiCSV` e `TestRiprova`).
  - `TestDestinazionePersa`: `amb.Crea` dà sempre `syscall.Errno(29)` → esito che inizia con «INTERROTTA», nessun
    `.polaris-parziale`, blocco liberato; un nuovo `Avvia` con `Aggiorna` su quella copia parte.
  - `TestRapportoProvvisorio`: con `amb.Apri` fermo su un canale, durante la fase «copia» il rapporto ha
    `Esito: IN CORSO (…)` e `formato.Riconosci` dà stato «incompleta»; indice e `.ventoyignore` ci sono già.
  - `TestConferma`: `Libero` basso → fase «conferma» con l'avviso «spazio»; `Conferma(false)` → finita con `Errore`
    «Copia annullata: non è stato copiato nessun file.» e la cartella nuova (vuota) cancellata; `Conferma(true)` copia.
  - `TestFerma`: `Ferma()` durante la copia → esito «INTERROTTA dall'utente: …», rapporto finale scritto, blocco
    liberato.
  - `TestProblemiCSV`: un file sempre in uso → `Elenco_problemi.csv` con BOM, l'intestazione
    `Gravità;Causa;Tipo;Percorso;Dimensione (byte);Quando;Codice di Windows;Messaggio` e una riga con codice `32`;
    esito «COMPLETATA CON ERRORI: …»; il rapporto ha il gruppo «File aperti da un programma» con «Perché» e passi.
  - `TestRiprova`: primo giro con un file che fallisce una volta; `l.Riprova()` copia solo quello e il rapporto ha
    «Tentativi: 2 (…)».
  - `TestRigheSicure`: una cartella scelta che si chiama `Esito: finto` → nel rapporto una sola riga che, senza spazi
    ai lati, inizia con `Esito:`.
  - `TestBloccoCopia`: un secondo `Avvia` con `Aggiorna` sulla stessa copia mentre il primo lavora → `Errore` con il
    messaggio di `OccupataError`.
  - `TestImpostazioni`: file mancante → `{completa, false, 0}`; andata e ritorno; JSON rovinato → predefinite;
    `Parallelo` fuori da 0-16 riportato nei limiti.
- [ ] **Passo 2:** `go test ./internal/trasferimento/copia/ -run 'Lavoro|Rapporto|Conferma|Ferma|Problemi|Riprova|Righe|Blocco|Impostazioni'`
  → FAIL.
- [ ] **Passo 3: implementare.**
  - Il lavoro, in una goroutine: `ControllaDestinazione`, `formato.PrendiBlocco` (lavoro «copia»), `Analizza`; con
    avvisi, fase «conferma» finché arriva `Conferma` o `Ferma`; poi rapporto provvisorio (§14.6 di motore.md, con
    «Per completarla: apri Polaris, pagina «Trasferimento dati», scegli questa unità e «Aggiorna la copia
    esistente».»), indice e `.ventoyignore`; `amb.Sveglia()` per tutta la copia; `Copia`; manifesto (impronte nuove
    più quelle dei «già presenti» prese dal manifesto vecchio; un «già presente» senza impronta resta fuori, e il
    ritorno controllerà solo la dimensione), CSV solo con problemi, rapporti `.txt` e `.html` con `ScriviAtomico`,
    indice aggiornato; il blocco si libera sempre, anche dopo un errore.
  - Esito nell'ordine di §13.2 di motore.md, note di §13.3, gruppi di §13.1.
  - `.txt` come §14.1: «STARNET Vega per Windows» → «STARNET Polaris», «Vega» → «Polaris»; in «FILE DI QUESTA
    CARTELLA» la riga del manifesto c'è sempre e si aggiunge «  SalvaDati_indice.json  l'indice che Polaris usa per
    rimettere i file sul PC nuovo»; ultima riga «Prima di staccare l'unità: chiudi Polaris e usa «Rimozione sicura
    dell'hardware» di Windows.». Ogni riga, tranne le tre righe chiave, passa da `formato.RigaSicura`. Numeri,
    dimensioni e durate con `formato.Numero`, `Dimensione`, `Durata`.
  - `.html` come §14.2, con `<h1>Polaris · Rapporto della copia</h1>`, `lang="it"`, stile in linea adatto alla
    stampa, nessuno script, ogni testo passato da `html.EscapeString`.
  - CSV come §14.3 (colonne fra virgolette: Gravità, Causa, Percorso, Quando, Messaggio; codice vuoto se 0).
- [ ] **Passo 4:** `go test -race ./internal/trasferimento/...` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: lavoro della copia, rapporti e impostazioni».

### Compito 10: server, chiave e rotte della copia

**File:**
- Creare: `windows/internal/server/trasferimento.go`
- Modificare: `windows/internal/server/server.go` (campi, chiave in «GET /», `s.trasferimentoRoutes(mux)` prima di
  `return guard(mux)`)
- Test: `windows/internal/server/trasferimento_test.go`

**Interfacce:**
- Consuma: `copia.*` (compiti 5-9); `formato.CercaCopie`, `Riconosci`, `PulisciNome`, `NomeLibero`, `Copia`
  (compiti 1-3); `sistema.Unita`, `ErrRifiutato` (compito 4).
- Produce:

```go
// campi nuovi di Server
Chiave        string            // chiave della pagina; "" = API del trasferimento spente (501)
Trasferimento *TrasferimentoDip // nil = spente (501)
trasf         trasfJob          // mutex suo; lavoro in corso o ultimo finito, con il tipo

type TrasferimentoDip struct {
	Ambiente     func() copia.Ambiente
	Unita        func() []sistema.Unita
	Utenti       func() []copia.Utente
	Figli        func(dir string) ([]copia.Nodo, error)
	Conta        func(ctx context.Context, dir string) copia.Conteggio
	CartellaDati string                              // impostazioni
	Apri         func(percorso string, seleziona bool) error // space.Open
	Riavvia      func() error                        // nil = non si può riavviare (serve)
	Esci         func()                              // chiude Polaris dopo un riavvio riuscito
}
func (s *Server) ChiudiTrasferimento(attesa time.Duration) // ferma il lavoro e aspetta al massimo attesa
```

Rotte (tutte con la chiave; errori `{"error": …}`):

| Metodo e percorso | Corpo | Risposta |
|---|---|---|
| GET `/api/trasferimento` | | `{amministratore, pc, riavvio, lavoro}`; `lavoro` = `{tipo, inCorso, stato}` o `null` |
| GET `/api/trasferimento/unita` | | `{unita, copie, proposta}`: proposta come §15.6 di motore.md |
| GET `/api/trasferimento/copia/albero` | | `{utenti, dischi, selezione}` (`SelezioneIniziale`) |
| GET `/api/trasferimento/copia/albero?percorso=` | | `{nodi}`; cartella illeggibile → 422 con il motivo |
| POST `/api/trasferimento/copia/misure` | `{percorsi}` (al massimo 50) | `{misure}` |
| POST `/api/trasferimento/copia/nome` | `{unita, nome}` | `{nome, percorso}` (nome pulito e cartella che avrà la copia) |
| GET, PUT `/api/trasferimento/impostazioni` | `Impostazioni` | `Impostazioni` |
| POST `/api/trasferimento/copia` | `copia.Richiesta` | 202 `{started: true}`; 409 se c'è un lavoro |
| POST `/api/trasferimento/copia/riprova` | | 202; 409 senza una copia finita o con un lavoro in corso |
| POST `/api/trasferimento/lavoro/conferma` | `{continua}` | 200 `{}`; 409 se non aspetta una conferma |
| DELETE `/api/trasferimento/lavoro` | | 200 `{stopping}` |
| POST `/api/trasferimento/apri` | `{cosa: "copia" \| "rapporto", percorso}` | 204; 403 se il percorso non è una copia trovata dal server |
| POST `/api/trasferimento/amministratore` | | 200 `{riavvio: true}` e poi `Esci`; `{riavvio: false}` con `ErrRifiutato`; 409 con un lavoro in corso; 501 senza `Riavvia` |

- [ ] **Passo 1: test che falliscono** (aiuto nuovo `doChiave`, come `doBody` più il cookie `polaris-chiave`).
  - `TestTrasferimentoChiave`: senza cookie → 403 JSON «La pagina non ha la chiave di Polaris: chiudi Polaris e
    riaprilo.»; cookie sbagliato → 403; chiave solo nell'indirizzo (`/api/trasferimento?k=<chiave>`) → 403; cookie
    giusto → 200. `GET /?k=<chiave>` → 303 su `/` con `Set-Cookie` che ha `Path=/`, `HttpOnly`, `SameSite=Strict`;
    `GET /?k=<chiave>&pagina=trasferimento` → 303 su `/?pagina=trasferimento`; `GET /?k=sbagliata` → 303 senza cookie.
    Host estraneo, `Sec-Fetch-Site: cross-site` e Origin estraneo → 403 anche con il cookie (`guard`). `/api/info`
    risponde come prima senza cookie.
  - `TestTrasferimentoNonDisponibile`: `Trasferimento` nil o `Chiave` vuota → 501.
  - `TestTrasferimentoCopia` (dipendenze finte su `t.TempDir()`): POST copia → 202; un secondo POST → 409; GET finché
    `stato.fase == "finita"`; DELETE durante un'altra copia → `{stopping: true}`.
  - `TestTrasferimentoApri`: un percorso che non è una copia (anche `..` o una cartella qualunque) → 403 e `Apri` mai
    chiamata; una copia vera su un'«unità» finta → `Apri` chiamata con quel percorso; `rapporto` →
    `<copia>\Rapporto_SalvaDati.html`.
  - `TestTrasferimentoNome`: `{unita: <tmp>, nome: "Studio Bertè & C."}` → `nome "Studio_Berte_C"`, percorso dentro
    l'unità che inizia con `SalvaDati_Studio_Berte_C_`.
  - `TestTrasferimentoAmministratore`: `Riavvia` riuscita → `{riavvio: true}` ed `Esci` chiamata; con un lavoro in
    corso → 409; `ErrRifiutato` → `{riavvio: false}`; `Riavvia` nil → 501.
  - `TestTrasferimentoPrivacy`: dopo un'analisi finta (`analisiFinta`) e una copia, il corpo di `/api/scan` non contiene
    né il percorso delle sorgenti né `SalvaDati_`.
- [ ] **Passo 2:** `cd windows && go test ./internal/server/ -run Trasferimento` → FAIL.
- [ ] **Passo 3: implementare.**
  - In «GET /»: con `k` nella query, confronto con `subtle.ConstantTimeCompare`; giusta → cookie e 303; sbagliata → 303
    senza cookie. Senza `k`, file come prima.
  - `rottaT(pattern, h)`: 501 se `Trasferimento` è nil o `Chiave` è vuota; 403 se il cookie `polaris-chiave` non è
    uguale alla chiave (`subtle.ConstantTimeCompare`); poi `h`, con gli errori in `{"error": …}`.
  - `trasfJob`: mutex, tipo («copia», poi «ritorno» e «mega»), funzioni `stato`, `conferma`, `ferma`, `fatto` del
    lavoro corrente; mai `s.mu` o `invTec.mu` dentro.
  - `/apri`: il percorso vale solo se `formato.Riconosci` lo accetta ed è una cartella del primo livello di una
    radice di `Unita()`.
  - `/amministratore`: risponde, poi chiama `Esci` in una goroutine dopo 500 ms, così la risposta arriva alla pagina.
- [ ] **Passo 4:** `go test -race ./internal/server/` → PASS (anche i test che c'erano).
- [ ] **Passo 5: commit** «Trasferimento: chiave della pagina e API della copia».

### Compito 11: `main`, chiave, pagina iniziale e chiusura

**File:**
- Creare: `windows/cmd/lanterna/trasferimento.go`
- Modificare: `windows/cmd/lanterna/main.go` (`startServer`, scelta del comando, `runWindow`, `runServe`)
- Test: `windows/cmd/lanterna/trasferimento_test.go`

**Interfacce:**
- Consuma: `server.TrasferimentoDip`, `Server.Chiave`, `ChiudiTrasferimento` (compito 10); `copia.AmbienteVero`,
  `Utenti`, `Figli`, `Conta`, `CartellaDati` (compiti 5-9); `sistema.ElencoUnita`, `Riavvia` (compito 4); `space.Open`.
- Produce:

```go
func nuovaChiave() string                                  // 32 byte da crypto/rand in esadecimale (64 caratteri)
func indirizzoFinestra(base, chiave, pagina string) string // base + "?k=" + chiave [+ "&pagina=" + pagina]
func paginaIniziale(args []string) (pagina string, resto []string)
func dipTrasferimento(finestra bool, esci func()) *server.TrasferimentoDip // finestra falso: Riavvia nil
```

- [ ] **Passo 1: test che falliscono.** `TestNuovaChiave`: 64 cifre esadecimali, due chiamate diverse.
  `TestPaginaIniziale`: `["--pagina=trasferimento"]` → `("trasferimento", [])`; `["--pagina=altro"]` → `("", [])`;
  `["report", "--json"]` → `("", ["report", "--json"])`. `TestIndirizzoFinestra`: `("http://127.0.0.1:5000/", "ab", "")`
  → `"http://127.0.0.1:5000/?k=ab"`; con `"trasferimento"` → `"…/?k=ab&pagina=trasferimento"`.
- [ ] **Passo 2:** `go test ./cmd/lanterna/ -run 'NuovaChiave|PaginaIniziale|IndirizzoFinestra'` → FAIL.
- [ ] **Passo 3: implementare.**
  - `paginaIniziale` si chiama prima di `attachConsole`: `Polaris.exe --pagina=trasferimento` apre la finestra senza
    console e senza «comando sconosciuto».
  - `startServer` imposta `Chiave: nuovaChiave()` e `Trasferimento`.
  - `runWindow(pagina)`: con «trasferimento» non chiama `srv.Start()` (niente analisi automatica); apre
    `indirizzoFinestra(url, srv.Chiave, pagina)`, anche in `gui.Fallback`; quando `gui.Run` torna,
    `srv.ChiudiTrasferimento(10 * time.Second)`.
  - `runServe`: la riga «in ascolto su» stampa l'indirizzo con la chiave; con Ctrl+C `ChiudiTrasferimento`. La CI usa
    indirizzi fissi e non legge questa riga, quindi non cambia nulla per lei.
  - `Riavvia` = `sistema.Riavvia([]string{"--pagina=trasferimento"})`; `Esci` = `ChiudiTrasferimento` e `os.Exit(0)`.
- [ ] **Passo 4:** `go test ./cmd/lanterna/` → PASS; `GOOS=windows go vet ./cmd/lanterna/` (amd64, arm64, 386) → ok.
- [ ] **Passo 5: commit** «Trasferimento: chiave e apertura della pagina da Polaris.exe».

### Compito 12: interfaccia, tipi, API, stato e pagina

**File:**
- Creare: `core/src/ui/trasferimento/tipi.ts`, `stato.ts`, `pagina.tsx`, `trasferimento.css`;
  `core/src/demo/trasferimento.ts`
- Modificare: `core/src/ui/api.ts`, `core/src/ui/App.tsx`, `core/src/ui/views.tsx`
- Test: `core/test/trasferimento.test.ts`, `core/test/trasferimento-ui.test.ts`

**Interfacce:**
- Consuma: i nomi JSON dei compiti 4-10.
- Produce:
  - `tipi.ts`: `Unita`, `Copia`, `Chiave`, `Nodo`, `Utente`, `Conteggio`, `Selezione`, `Impostazioni`,
    `RichiestaCopia`, `Avviso`, `Avanzamento`, `Causa`, `Gruppo`, `EsitoCopia`, `StatoCopia`, `InfoTrasferimento`, con
    gli stessi nomi di campo del Go.
  - `api.ts`, tutte con `chiedi`: `trasferimentoInfo()`, `trasferimentoUnita()`, `alberoCopia(percorso?)`,
    `misureCopia(percorsi)`, `nomeCopia(unita, nome)`, `leggiImpostazioni()`, `salvaImpostazioni(i)`,
    `avviaCopia(r)`, `riprovaCopia()`, `confermaLavoro(continua)`, `fermaLavoro()`, `apriCopia(cosa, percorso)`,
    `riavviaAmministratore()`.
  - `stato.ts`: `trasferimento()` (archivio a livello di modulo, come `inventario()` in `inventario.tsx`) con `leggi`,
    `ascolta`, `tick`, `dopoAzione`; `useTrasferimento(agente: boolean)`; `useIstantaneaTrasferimento(t)` con
    `useSyncExternalStore`.
  - `pagina.tsx`: `TrasferimentoView({ agente }: { agente: boolean })`.

- [ ] **Passo 1: test che falliscono.**
  - `trasferimento.test.ts` (archivio, `vi.stubGlobal('fetch')`, `vi.useFakeTimers`): il primo `tick` chiede
    `api/trasferimento`; con `lavoro.inCorso` vero chiede di nuovo ogni 1000 ms; senza lavoro, ogni 2000 ms per 30 s
    dopo un'azione e poi si ferma; con `agente` falso nessuna `fetch` e i dati di `demo/trasferimento.ts`; un 403
    mette in `errore` il messaggio del server.
  - `trasferimento-ui.test.ts` (`renderToStaticMarkup`): con i dati dimostrativi la pagina ha «Trasferimento dati»,
    «Copia dal PC vecchio», il pulsante «Riavvia come amministratore» e nessun `role="tablist"` (c'è una scheda sola);
    con `amministratore` vero ha «Polaris è aperto come amministratore» e niente pulsante.
- [ ] **Passo 2:** `cd core && npx vitest run test/trasferimento` → FAIL.
- [ ] **Passo 3: implementare.**
  - Menu: dopo l'inventario, `{ id: 'trasferimento', label: 'Trasferimento dati', short: 'Trasferimento', icon:
    ArrowLeftRight }` (lucide-react); `View` con `'trasferimento'`. È la dodicesima voce: nessun tasto rapido
    (`keyOf`).
  - `App.tsx`: il ramo `view === 'trasferimento' && agent !== undefined` viene **prima** di `scanning`, così
    un'analisi non smonta la pagina; niente striscia «dati dimostrativi» su questa pagina, come per `monitor`; un
    `useEffect` all'avvio legge `?pagina=trasferimento` da `location.search`, sceglie la pagina e chiama
    `history.replaceState(null, '', location.pathname)`.
  - `pagina.tsx`: intestazione con pulsante o scritta dell'amministratore (`riavviaAmministratore`); `Segmented` solo
    con almeno due schede; ogni scheda riceve `occupata` (testo del lavoro in corso su un'altra scheda) e allora non
    lascia partire niente. Errore del server in un `.notice.alert` con icona e testo.
  - Con `npm run dev` collegato a `polaris-cli serve` le API del trasferimento rispondono 403 (manca il cookie): la
    pagina mostra il messaggio. Si prova dall'indirizzo stampato da `serve`.
- [ ] **Passo 4:** `npm run typecheck && npm test` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: pagina, menu e stato nell'interfaccia».

### Compito 13: interfaccia, scheda Copia con l'albero a tre stati

**File:**
- Creare: `core/src/ui/trasferimento/selezione.ts`, `albero.tsx`, `copia.tsx`
- Modificare: `core/src/ui/trasferimento/pagina.tsx`, `trasferimento.css`, `core/src/demo/trasferimento.ts`
- Test: `core/test/trasferimento-selezione.test.ts`, `core/test/trasferimento-copia-ui.test.ts`

**Interfacce:**
- Consuma: `api.ts`, `tipi.ts`, `stato.ts` (compito 12); `thousands` (`core/src/engine/fmt.ts`), `sizeText`
  (`core/src/engine/space.ts`); `Modale`, `Segmented`, `SevIcon`.
- Produce:

```ts
export function chiave(p: string): string // minuscole, "\" come separatore, senza "\" in fondo salvo "c:\"
export function statoCasella(s: Selezione, percorso: string): 'true' | 'false' | 'mixed'
export function statoSciolti(s: Selezione, percorso: string): boolean
export function segna(s: Selezione, percorso: string, incluso: boolean): Selezione        // toglie i segni sotto
export function segnaSciolti(s: Selezione, percorso: string, incluso: boolean): Selezione
export function SchedaCopia(props: { occupata?: string }): JSX.Element
```

- [ ] **Passo 1: test che falliscono.**
  - `trasferimento-selezione.test.ts`: gli stessi casi di `TestSelezione` del compito 5, con percorsi Windows; `segna`
    su una cartella toglie i segni e i «sciolti» sotto; `mixed` quando sotto c'è un segno opposto;
    `chiave("C:\\Users\\Mario\\") === "c:\\users\\mario"`, `chiave("C:\\") === "c:\\"`.
  - `trasferimento-copia-ui.test.ts` (dati dimostrativi, `Modale` simulata come negli altri test): il profilo con
    AppData esclusa ha `role="checkbox"` con `aria-checked="mixed"` e `aria-label="Includi nella copia"`; la riga «File
    sciolti in questa cartella» ha `aria-label="Includi i file sciolti"`; il disco di Windows è disabilitato con «è il
    disco di Windows»; «Avvia la copia» è disabilitato senza unità; in fase «conferma» c'è il titolo «Sulla
    destinazione non c'è abbastanza spazio» con «Continua lo stesso» e «Annulla»; in fase «finita» con errori c'è
    «Riprova i file non copiati».
- [ ] **Passo 2:** `npx vitest run test/trasferimento` → FAIL.
- [ ] **Passo 3: implementare** (testi di §6.3-6.7 di interfaccia.md; disposizione della spec §7.1, una colonna sotto
  i 900 px).
  - Albero: due gruppi, «Utenti di questo PC» e «Tutti i dischi, cartella per cartella»; figli caricati all'apertura
    (`alberoCopia`); `aria-expanded` sul pulsante che apre; casella `<button role="checkbox">`; note «utente attuale»,
    «serve amministratore», «collegamento: non si segue», «esclusa»; numero di file e spazio delle cartelle spuntate e
    visibili (`misureCopia`, due per volta), «solo online» a parte.
  - Destinazione: elenco delle unità aggiornato ogni 3 s mentre non c'è un lavoro, proposta già scelta; campo «Nome
    della copia» con il percorso completo sotto (`nomeCopia`, 300 ms dopo l'ultima battuta); «Nuova copia» oppure
    «Aggiorna la copia del …» solo per le copie con `chiave.pc` uguale al PC e origine diversa da «iso»; verifica,
    OneDrive e «Opzioni avanzate» (file in parallelo: automatico o da 1 a 16) salvati con `salvaImpostazioni`.
  - Copie già presenti: «Apri», «Rapporto» (`apriCopia`) e «MEGA» (disabilitato fino al compito 27).
  - Durante il lavoro: barra come `discovery.tsx:319-330` (`.infra-progress`, `.progress.live`, `role="progressbar"`),
    file corrente, velocità, «Interrompi» con conferma in una `Modale`. Fase «conferma»: `Modale` con gli avvisi.
    Fase «finita»: esito con icona e testo secondo lo stato, gruppi con «Perché» e passi, «Apri la copia», «Apri il
    rapporto», «Riprova i file non copiati».
- [ ] **Passo 4:** `npm run typecheck && npm test && npm run build` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: scheda Copia con l'albero a tre stati».

### Compito 14: guida, documenti e CI della copia

**File:**
- Creare: `core/src/guides/trasferimento.ts`
- Modificare: `core/src/guides/types.ts`, `core/src/guides/index.ts`, `core/src/guides/uso.ts`, `README.md`,
  `windows/LEGGIMI.txt`, `CLAUDE.md`, `docs/VERIFICHE.md`, `.github/workflows/ci.yml`
- Test: `core/test/guides.test.ts` (quelli che ci sono devono passare)

- [ ] **Passo 1: guida.** Capitolo `trasferimento` («Trasferimento dati») in `ChapterId` e `CHAPTERS`; guida
  `trasferimento-copia`, senza videoguida: cosa si copia, nome della copia, verifica completa e rapida, problemi e cosa
  fare, amministratore per gli altri utenti, «Rimozione sicura dell'hardware». Testi dal LEGGIMI di Vega («COME SI
  USA», «LA VERIFICA», «SE QUALCOSA NON SI COPIA», «PER ANDARE VELOCE») in `2026-12-21-vega-recupero/`.
- [ ] **Passo 2: risposta «Polaris modifica qualcosa sul PC o sulla rete?»** in `uso.ts`: aggiungere che la pagina
  «Trasferimento dati» scrive solo quando si avvia una copia, e solo sull'unità scelta. Restano le parti che
  `guides.test.ts` chiede (`solo con un tuo comando`, `«OK, salva»`, `«Nuova struttura»`, `«Aggiorna Excel»`) e non
  compare `pulsante della pagina Inventario tecnico`. `npx vitest run test/guides.test.ts` → PASS.
- [ ] **Passo 3: documenti.** README: funzione, eccezione alla sola lettura, privacy. `windows/LEGGIMI.txt`: sezione
  «TRASFERIMENTO DATI» solo ASCII (`file windows/LEGGIMI.txt` → `ASCII text`). `CLAUDE.md`: regole «Sola lettura» e
  «Privacy del rapporto» come la spec §5, cartella `windows/internal/trasferimento/` nella tabella, stato del lavoro.
  `docs/VERIFICHE.md`: sezione «## 19. Trasferimento dati» con la consegna 1 (cosa è provato su Linux, nella CI su
  Windows e sul PC, cosa no).
- [ ] **Passo 4: CI.** In `.github/workflows/ci.yml`:
  - `./internal/trasferimento/...` nella riga `go test … -run 'Windows$'`;
  - un passo nuovo nel collaudo su Windows: `polaris-cli.exe serve --port 8745` con
    `-RedirectStandardOutput`; si legge la chiave dalla riga stampata (`k=([0-9a-f]{64})`); `GET /api/trasferimento`
    senza cookie → 403; `GET /?k=<chiave>` con una `WebSession` → cookie; con il cookie → 200; copia di
    `$env:TEMP\prova-trasferimento` (3 file, uno in sola lettura) su `D:\` con `verifica: "completa"`; si aspetta
    `finita`; prima riga e `Esito: COMPLETATA` nel rapporto, 3 righe nel manifesto; `polaris-cli.exe report --json`
    non contiene `SalvaDati_` né `prova-trasferimento`; alla fine si cancella la copia e si ferma il processo avviato.
- [ ] **Passo 5:** `cd core && npm run typecheck && npm test`; `git diff --check`. Commit «Trasferimento: guida,
  documenti e collaudo della copia».

### Compito 15: verifica finale della consegna 1 e prova sul PC

- [ ] **Passo 1: tutte le verifiche.** `cd core && npm ci && npm run typecheck && npm test && npm run build`;
  `cd windows && go vet ./...`, poi con `GOOS=windows` e `GOARCH` amd64, arm64 e 386; `go test -race ./...`;
  `scripts/notices.sh && git diff --exit-code THIRD_PARTY_NOTICES.md`; `STRUMENTI=no scripts/build-windows.sh`.
- [ ] **Passo 2:** push e CI verde su tutti e due i lavori (Linux e Windows).
- [ ] **Passo 3: revisione indipendente** della consegna (superpowers:requesting-code-review), con i «Punti da
  controllare in revisione» 1, 3, 4 e 5. Correzioni, verifiche, push.
- [ ] **Passo 4: prova sul PC**, con l'OK di Giovanni: build sul PC, `Polaris.exe` con WebView2, pagina aperta dal
  menu e con «Riavvia come amministratore» (solo se Giovanni accetta la richiesta di Windows); copia di una cartella di
  prova creata apposta (20 file) sulla sua penna; rapporto aperto; una volta sola, sugli stessi dati, confronto di
  velocità con `robocopy /MT:8 /J` (spec §11) in un'altra cartella di prova sulla penna; poi copie e cartella di prova
  cancellate con il suo OK.
- [ ] **Passo 5:** risultati in `docs/VERIFICHE.md` §19 (provato e non provato, come le altre sezioni); commit
  «Trasferimento: verifiche della consegna 1» e push.

---

## Consegna 2: ritorno sul PC nuovo

### Compito 16: `sistema` per il ritorno

**File:**
- Modificare in `windows/internal/trasferimento/sistema/`: `sistema.go`, `sistema_windows.go`, `sistema_other.go`
- Test: `sistema_test.go`, `sistema_windows_test.go`

**Interfacce:**
- Produce:

```go
func UtenteSessione() (string, error) // "DOMINIO\utente" della sessione di Windows del processo (WTS)
func UtenteProcesso() (string, error) // "DOMINIO\utente" del token del processo
func RinominaSenzaSostituire(da, a string) error // destinazione esistente → errors.Is(err, fs.ErrExist)
func CreaNuovo(percorso string, scritturaDiretta bool) (*os.File, error) // esistente → errors.Is(err, fs.ErrExist)
func ServerRisponde(percorso string, attesa time.Duration) bool
func AccessoControllatoAttivo() bool
func RiapriDaExplorer() error // explorer.exe apre Polaris.exe con l'utente collegato a Windows
```

- [ ] **Passo 1: test che falliscono.** `TestRinominaSenzaSostituire` (tutti i sistemi): con la destinazione presente →
  errore `fs.ErrExist` e i due file intatti; senza → spostato. `TestCreaNuovo`: un file che c'è già → `fs.ErrExist` e
  contenuto intatto. `TestServerRisponde`: una cartella di `t.TempDir()` → vero; un percorso che non c'è → falso.
  `TestRinominaWindows` e `TestCreaNuovoWindows`: gli stessi casi, anche con percorsi oltre 260 caratteri (la CI su
  Windows esegue solo i test che finiscono con `Windows`). `TestUtenteWindows`: `UtenteSessione() == UtenteProcesso()`
  nella CI, senza stampare i valori. `TestServerRispondeWindows`: `\\192.0.2.1\prova` con 1 s → falso in meno di 3 s.
- [ ] **Passo 2:** `go test ./internal/trasferimento/sistema/` → FAIL.
- [ ] **Passo 3: implementare.** `RinominaSenzaSostituire`: `MoveFileExW(da, a, MOVEFILE_WRITE_THROUGH)` (0x8), mai
  `MOVEFILE_REPLACE_EXISTING`; fuori da Windows `os.Link` e poi `os.Remove`. `CreaNuovo`: `CreateFile` con
  `GENERIC_WRITE`, `CREATE_NEW` e, con `scritturaDiretta`, `FILE_FLAG_WRITE_THROUGH` (0x80000000), che vale come «senza
  cache» per i file grandi del ritorno (commento `shortcut: WRITE_THROUGH e non NO_BUFFERING, che vorrebbe blocchi
  allineati; da rivedere se la prova di velocità lo chiede`); fuori da Windows `os.OpenFile` con
  `O_CREATE|O_EXCL|O_WRONLY`. Le due funzioni passano i percorsi da `PercorsoLungo`. `UtenteSessione`:
  `WTSQuerySessionInformationW` con `WTS_CURRENT_SESSION`, `WTSUserName` e `WTSDomainName`. `UtenteProcesso`:
  `GetTokenUser` e `LookupAccount`. `ServerRisponde`: `os.Stat` in una goroutine con `attesa` al massimo.
  `AccessoControllatoAttivo`: `EnableControlledFolderAccess == 1` in `HKLM\SOFTWARE\Microsoft\Windows Defender\Windows
  Defender Exploit Guard\Controlled Folder Access`; se non si legge, falso. `RiapriDaExplorer`: `%SystemRoot%\explorer.exe`
  con il percorso di `os.Executable()`, come `explorerPath` in `internal/tools/tools_windows.go:176`. Fuori da Windows:
  `ErrNonDisponibile` dove serve, `AccessoControllatoAttivo` falso.
- [ ] **Passo 4:** `go test ./internal/trasferimento/sistema/` → PASS; `go vet` con i tre `GOARCH` di Windows.
- [ ] **Passo 5: commit** «Trasferimento: chiamate a Windows per il ritorno».

### Compito 17: `ritorno`, leggere le copie

**File:**
- Creare: `windows/internal/trasferimento/ritorno/leggi.go`
- Test: `windows/internal/trasferimento/ritorno/leggi_test.go` (copie finte dei tre formati in `t.TempDir()`)

**Interfacce:**
- Consuma: `formato.Copia`, `Riconosci`, `LeggiIndice`, `LeggiManifesto`, `ChiaveRel`, `FileDiServizio`,
  `SuffissoParziale` (compiti 1-3).
- Produce:

```go
type Elemento struct {
	Rel       string    // nella copia, con "/"
	Byte      int64
	Modifica  time.Time
	Creazione time.Time // zero se la copia non la conserva
	Attributi uint32
	Origine   string    // percorso originale di Windows, "" se non si sa
	Profilo   string    // nome del profilo di provenienza, "" se fuori dai profili
	Nota      string    // cartella nota: "Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos", "Favorites"
	Gruppo    string    // "profilo", "appdata", "onedrive", "pubblica", "fuori", "pst", "browser", "firme", "note", "thunderbird"
	Radice    string    // radice copiata da fuori dei profili (per le assegnazioni), "" altrimenti
	Zona      int
	Impronta  string    // dal manifesto, "" se manca
}
type Contenuto struct {
	Copia     formato.Copia
	Profili   []string
	Elementi  []Elemento
	Algoritmo string   // "sha256", "md5" o "" (senza manifesto)
	Avvisi    []string // copia interrotta, in corso o con errori
}
func Leggi(ctx context.Context, c formato.Copia) (*Contenuto, error)
```

- [ ] **Passo 1: test che falliscono.** `TestLeggiPolaris`: con l'indice, `C/Users/mario/Documents/a.txt` ha
  `Origine C:\Users\mario\Documents\a.txt`, `Profilo mario`, `Nota Documents`; con Documenti reindirizzata
  (`cartelleNote["Documents"] = "D:\\Documenti"`) un file in `D/Documenti/` ha `Nota Documents`; `Zona` dall'indice;
  `Impronta` dal manifesto. `TestLeggiVega`: cartelle-lettera e manifesto con `\` → profilo, note per nome predefinito,
  `AppData` → `appdata`, `OneDrive*` → `onedrive`, `Users/Public` → `pubblica`, `D/Dati/x` → `fuori` con
  `Radice D:\Dati`. `TestLeggiISO`: struttura di §2.3 di salvadati.md con `.md5` → `Documenti` → `Documents`,
  `Immagini` → `Pictures`, `Preferiti browser/Chrome - Default/Bookmarks` → `browser`, `Posta/Outlook - file PST` →
  `pst`, `Note adesive` → `note`, `Altre cartelle in D` → `fuori`, `Algoritmo "md5"`. In tutti: i file di servizio,
  `*.polaris-parziale` e `*.vega-parziale` non sono fra gli elementi; una copia con esito `INTERROTTA` ha un avviso.
- [ ] **Passo 2:** `go test ./internal/trasferimento/ritorno/` → FAIL.
- [ ] **Passo 3: implementare.** Polaris: origine dalla radice dell'indice con il `Rel` più lungo che fa da prefisso,
  profilo e nota dai `Profili`. Vega: §4.3 e §7.3 di salvadati.md. ISO: §2.3 e §7.2 di salvadati.md. Avvisi con i testi
  della spec §7.2 punto 2.
- [ ] **Passo 4:** `go test ./internal/trasferimento/ritorno/` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: lettura delle copie per il ritorno».

### Compito 18: `ritorno`, abbinamento e piano

**File:**
- Creare in `windows/internal/trasferimento/ritorno/`: `ambiente.go`, `abbina.go`, `piano.go`, `nomi.go`
- Test: `abbina_test.go`, `piano_test.go`, `nomi_test.go`

**Interfacce:**
- Consuma: `Elemento`, `Contenuto` (compito 17); `sistema.*` (compiti 4 e 16).
- Produce:

```go
type Destinazioni struct {
	Profilo  string            // %USERPROFILE%
	Note     map[string]string // "Desktop" → percorso vero
	OneDrive string            // "" se l'utente non ha OneDrive
}
type AmbienteR struct {
	PC, Versione, Utente string
	Amministratore       bool
	Ora                  func() time.Time
	Attesa               func(time.Duration)
	Destinazioni         func() (Destinazioni, error)
	UtenteSessione       func() (string, error)
	UtenteProcesso       func() (string, error)
	InfoUnita            func(percorso string) (sistema.Unita, error)
	Meccanico            func(percorso string) (bool, error)
	ServerRisponde       func(percorso string, attesa time.Duration) bool
	Rinomina             func(da, a string) error // sistema.RinominaSenzaSostituire
	Rileggi              func(percorso string, h hash.Hash) (bool, error)
	AccessoControllato   func() bool
	Giornale             string // percorso del giornale
	Vivo                 func(pid int, avvio time.Time) bool
	Avvio                time.Time
}
func AmbienteRitornoVero(versione string) AmbienteR

type Scelte struct {
	Profilo         string            `json:"profilo"`        // profilo della copia per l'utente attuale
	Assegnate       map[string]string `json:"assegnate"`      // Radice di un elemento «fuori» → cartella nota
	InOriginale     []string          `json:"inOriginale"`    // radici «fuori» da rimettere al loro posto
	OneDrive        string            `json:"oneDrive"`       // "", "onedrive", "dati"
	Server          string            `json:"server"`         // "", "server", "dati"
	VecchiaOneDrive bool              `json:"vecchiaOneDrive"`
	AppData         bool              `json:"appData"`
	NascostiSistema bool              `json:"nascostiSistema"`
	Rileggi         bool              `json:"rileggi"`
	Zona            bool              `json:"zona"` // predefinita vera
	Parallelo       int               `json:"parallelo"`
}
type Azione struct {
	Elemento Elemento
	Dest     string // percorso previsto
	Escluso  string // regola, "" se si scrive
	Nota     string // nome corretto, percorso lungo
}
type Riepilogo struct {
	Dest        string `json:"dest"`
	File        int64  `json:"file"`
	Byte        int64  `json:"byte"`
	Presenti    int64  `json:"presenti"`
	Conflitti   int64  `json:"conflitti"`
	NomiCorretti int64 `json:"nomiCorretti"`
	Lunghi      int64  `json:"lunghi"`
	Esclusi     int64  `json:"esclusi"`
	Libero      int64  `json:"libero"`
	Margine     int64  `json:"margine"`
	Basta       bool   `json:"basta"`
}
type PianoRitorno struct {
	Azioni     []Azione    `json:"-"`
	Riepiloghi []Riepilogo `json:"riepiloghi"`
	Domande    []string    `json:"domande"` // "onedrive", "server": scelte che mancano
	Dati       string      `json:"dati"`    // %USERPROFILE%\Dati dal PC vecchio
}
func Suggerisci(c *Contenuto) Scelte
func Pianifica(c *Contenuto, s Scelte, d Destinazioni, amb AmbienteR) (*PianoRitorno, error)
func CorreggiNome(nome string) (string, bool)
func EsclusoDalRitorno(rel string, byte int64, radiceNotaEsistente bool) string // D14; "" = si scrive
func Margine(totale int64) int64                   // max(2 GB, 5% del disco)
func NomeDalPCVecchio(nome string, n int) string   // n ≥ 1
```

- [ ] **Passo 1: test che falliscono.**
  - `TestCorreggiNome`: `a<b>.txt` → `a_b_.txt`; `nome. ` → `nome`; `CON` → `CON_`; `CON.txt` → `CON_.txt`;
    `lpt9.log` → `lpt9_.log`; `COM10` resta; un carattere di controllo → `_`; il secondo valore è vero solo se cambia.
  - `TestEsclusoDalRitorno`: `NTUSER.DAT`, `ntuser.dat.LOG1`, `UsrClass.dat`, `~$x.docx` da 4096 B, `Thumbs.db`,
    `ehthumbs.db`, `x.ost`, `a.polaris-parziale`, `a.vega-parziale` esclusi; `~$x.docx` da 4097 B no; `desktop.ini`
    escluso solo nella radice di una cartella nota che esiste già.
  - `TestMargine`: disco da 10 GB → 2 GB; da 100 GB → 5 GB.
  - `TestNomeDalPCVecchio`: (`a.txt`, 1) → `a (dal PC vecchio).txt`; (`a.txt`, 2) → `a (dal PC vecchio 2).txt`;
    (`LEGGIMI`, 1) → `LEGGIMI (dal PC vecchio)`; (`.gitignore`, 1) → `.gitignore (dal PC vecchio)`.
  - `TestSuggerisci`: un solo profilo → scelto; due → nessuno; una radice «fuori» `D:\Documenti` → suggerita
    `Documents`.
  - `TestPianifica` (copia Vega finta, destinazioni in `t.TempDir()`): `Desktop/a.txt` → nella cartella nota
    Desktop; `Documents/b.pdf` → Documents; un `.pst` → `Documents\File di Outlook\`; AppData e vecchia OneDrive
    escluse senza le opzioni e in `Dati dal PC vecchio\AppData (solo da consultare)` e `…\OneDrive` con le opzioni;
    `D:\Dati\y.txt` → `Dati dal PC vecchio\D\Dati\y.txt`; la cartella pubblica → `Dati dal PC vecchio\Pubblica`; un
    altro profilo → escluso con «profilo di un altro utente». Documents dentro OneDrive → `Domande` contiene
    «onedrive» e nessuna azione va in Documents; con `OneDrive "dati"` i file vanno in `Dati dal PC vecchio\Documenti`;
    con Documents dentro OneDrive i `.pst` vanno in `%USERPROFILE%\File di Outlook (dal PC vecchio)`. Una cartella
    nota su `\\server` che non risponde → «dati» senza chiedere. Con poco spazio, `Basta` falso. Il resto del
    profilo va nello stesso percorso relativo (`mario/Progetti/x.txt` → `%USERPROFILE%\Progetti\x.txt`); nessuna
    azione ha `Dest` dentro `%USERPROFILE%\AppData`. Un file nascosto e di sistema insieme → escluso con «nascosto e
    di sistema» e contato in `Esclusi`; con `NascostiSistema` si scrive. Una destinazione di 270 caratteri → `Nota`
    «percorso lungo» e `Lunghi` 1; dentro OneDrive la nota scatta solo oltre 400 caratteri.
- [ ] **Passo 2:** `go test ./internal/trasferimento/ritorno/` → FAIL.
- [ ] **Passo 3: implementare** le regole 3, 4, 5, 8 e 9 della spec §7.2. Le cartelle note nei nomi italiani di
  `Dati dal PC vecchio`: Desktop, Documenti, Download, Immagini, Musica, Video, Preferiti. I file di browser, firme,
  note e Thunderbird vanno in `Dati dal PC vecchio\` (`Preferiti dei browser`, `Firme di Outlook`, `Note adesive`,
  `Thunderbird`). Una radice va in `InOriginale` solo se è su un disco fisso locale diverso da quello della copia. Lo
  spazio si conta per volume (`InfoUnita`). `AmbienteRitornoVero`: `Destinazioni` con `os.UserHomeDir()`,
  `sistema.CartellaNota` per le 7 cartelle e `OneDrive` dalla variabile d'ambiente `OneDrive` (commento
  `shortcut: solo l'account OneDrive predefinito; con due account servirebbe HKCU\Software\Microsoft\OneDrive\Accounts`).
  Una cartella è «dentro OneDrive» se il suo percorso sta sotto `Destinazioni.OneDrive`.
- [ ] **Passo 4:** `go test ./internal/trasferimento/ritorno/` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: abbinamento e piano del ritorno».

### Compito 19: `ritorno`, scrittura senza sovrascrivere e giornale

**File:**
- Creare in `windows/internal/trasferimento/ritorno/`: `giornale.go`, `scrivi.go`
- Test: `giornale_test.go`, `scrivi_test.go`, `scrivi_windows_test.go`

**Interfacce:**
- Consuma: `Azione`, `Scelte`, `AmbienteR`, `NomeDalPCVecchio` (compito 18); `Contenuto` (17); `sistema.CreaNuovo`,
  `ImpostaDate`, `ImpostaAttributi`, `ScriviZona`, `PercorsoLungo` (compiti 4 e 16).
- Produce:

```go
type Giornale struct{ /* privato */ }
func ApriGiornale(percorso string) (*Giornale, error)
func (g *Giornale) Annota(parziale string) error         // prima di creare il file
func (g *Giornale) Togli(parziale string) error          // dopo la rinomina o la cancellazione
func (g *Giornale) Pulisci() (cancellati int, err error) // cancella solo i parziali annotati e non tolti
type Fatto struct {
	Azione string // "creato", "presente", "rinominato", "escluso", "rovinato", "errore"
	Rel    string
	Dest   string
	Byte   int64
	Nota   string
	Codice uint32
}
func ScriviUno(ctx context.Context, a Azione, c *Contenuto, s Scelte, dati string, amb AmbienteR, g *Giornale) Fatto
```

- [ ] **Passo 1: test che falliscono.**
  - `TestMaiSovrascrivere`: destinazione con un file diverso → resta com'è e arriva `a (dal PC vecchio).txt`
    («rinominato»); rifatto → «presente», nessun `(dal PC vecchio 2)`; destinazione con un file uguale (dimensione e
    data ±2 s) → «presente»; con `(dal PC vecchio)` già presente e diverso → `(dal PC vecchio 2)`.
  - `TestGara`: `amb.Rinomina` finto crea il file di destinazione appena prima di chiamare quella vera → il file
    dell'«altro programma» resta intatto e il nostro diventa `(dal PC vecchio)`.
  - `TestRovinato`: impronta del manifesto diversa dai dati → il file finisce in
    `Dati dal PC vecchio\Rovinati sulla penna\<rel>`, non nella cartella dell'utente, azione «rovinato»; rifatto →
    «presente».
  - `TestSenzaImpronta`: senza manifesto si controlla solo la dimensione e il file si crea.
  - `TestGiornale`: annotati `a` e `b`, tolto `a`; `Pulisci` cancella solo il parziale di `b`; un
    `x.polaris-parziale` non annotato non si tocca mai.
  - `TestScriviWindows`: sola lettura, nascosto e sistema rimessi come nella copia; creazione rimessa per
    una copia Vega e non per una dell'ISO; `Zone.Identifier` con `ZoneId=3` per un file della vecchia Download;
    percorso oltre 260 caratteri scritto; `CON.txt` → `CON_.txt` con la nota.
- [ ] **Passo 2:** `go test ./internal/trasferimento/ritorno/` → FAIL.
- [ ] **Passo 3: implementare** `ScriviUno` (spec §7.2 punti 6, 7, 10 e 11):
  1. per `n = 0, 1, …` il nome è `a.Dest` oppure `NomeDalPCVecchio(a.Dest, n)`: se non esiste si scrive lì; se esiste
     ed è uguale (dimensione e data ±2 s; ±3600 s esatti se la copia è su FAT) → «presente»; se è diverso, `n + 1`;
  2. `Annota`, poi `<nome>.polaris-parziale` con `sistema.CreaNuovo` (`scritturaDiretta` per i file da 32 MiB in su);
     dati dalla penna (aperta in sola lettura) con l'impronta del manifesto calcolata mentre si legge; `Sync` per i
     file grandi; date con `ImpostaDate` sull'handle (creazione solo per copie di Polaris e del vecchio Vega);
  3. impronta diversa → il parziale va in `Rovinati sulla penna` con la stessa regola del punto 1;
  4. `amb.Rinomina(parziale, nome)`; con `fs.ErrExist` si torna al punto 1 con lo stesso parziale (se il nuovo file
     è uguale, il parziale si cancella e l'azione è «presente»);
  5. attributi `Attributi & 0x7` (i file nascosti e di sistema insieme arrivano qui solo con `NascostiSistema`, compito
     18), contrassegno se `Zona` e il volume è NTFS (indice per le copie di Polaris, `ZoneId=3` per la vecchia
     Download delle altre), `Togli`; con `Rileggi`, rilettura senza cache.
- [ ] **Passo 4:** `go test -race ./internal/trasferimento/ritorno/` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: scrittura del ritorno senza mai sovrascrivere».

### Compito 20: `ritorno`, lavoro e rapporto

**File:**
- Creare in `windows/internal/trasferimento/ritorno/`: `lavoro.go`, `rapporto.go`
- Test: `lavoro_test.go`

**Interfacce:**
- Consuma: compiti 16-19; `copia.Avanzamento` (compito 8); `formato.PrendiBlocco`, `ScriviCSV`, `ScriviAtomico`,
  `RigaSicura`.
- Produce:

```go
type RichiestaRitorno struct {
	Copia  string `json:"copia"`
	Scelte Scelte `json:"scelte"`
}
type EsitoRitorno struct {
	Testo    string           `json:"testo"` // COMPLETATO, COMPLETATO CON ERRORI, INTERROTTO
	Conteggi map[string]int64 `json:"conteggi"` // per azione
	Rapporto string           `json:"rapporto"`
	Dati     string           `json:"dati"`
	Problemi []Fatto          `json:"problemi"` // al massimo 200
}
type StatoRitorno struct {
	Fase        string        `json:"fase"` // "controllo", "scrittura", "finita"
	Avanzamento *copia.Avanzamento `json:"avanzamento,omitempty"`
	Esito       *EsitoRitorno `json:"esito,omitempty"`
	Errore      string        `json:"errore,omitempty"`
}
func Anteprima(ctx context.Context, r RichiestaRitorno, amb AmbienteR) (*PianoRitorno, error)
func AvviaRitorno(r RichiestaRitorno, amb AmbienteR) *LavoroRitorno
// LavoroRitorno: Stato() StatoRitorno, Ferma() bool, Fatto() <-chan struct{}, Conferma(bool) bool (sempre falso)
```

- [ ] **Passo 1: test che falliscono.** `TestRitornoCompleto`: file dove la spec li vuole, `Rapporto_ritorno_<PC>_<data>.txt`,
  `.html` e `.csv` nella cartella della copia; CSV con BOM e intestazione
  `Azione;Percorso nella copia;Percorso sul PC;Dimensione (byte);Nota`; rifatto → tutto «presente», nessun file nuovo.
  `TestUtenteDiverso`: `UtenteSessione` diverso da `UtenteProcesso` → `Errore` con «un altro utente di Windows» e
  niente scritto. `TestRitornoInterrotto`: `Ferma` a metà → nessun `.polaris-parziale` rimasto, esito INTERROTTO;
  rifatto, nessun doppione. `TestPennaSoloLettura` (salta come root): rapporti in `Dati dal PC vecchio`.
  `TestDomandeAperte`: con una domanda senza risposta il lavoro non parte (`Errore`).
- [ ] **Passo 2:** `go test ./internal/trasferimento/ritorno/ -run 'Ritorno|Utente|Penna|Domande'` → FAIL.
- [ ] **Passo 3: implementare.** Ordine: stesso utente (spec §7.2 punto 1), `Pulisci` del giornale, blocco sulla copia
  (se la penna è in sola lettura si va avanti senza), `Leggi`, `Pianifica`, scrittura con da 1 a 16 file alla volta
  (4, oppure 2 se l'unità della copia è meccanica o non si sa; file grandi uno alla volta), date delle cartelle create
  alla fine. Rapporto: titolo `STARNET Polaris <versione> - Rapporto del ritorno`; PC nuovo, utente, amministratore
  sì/no, copia e sua origine; conti per azione e per destinazione; problemi con i passi (accesso negato con
  `AccessoControllato` vero → spiegazione di «Accesso alle cartelle controllato» con i nomi italiani di Sicurezza di
  Windows); nomi corretti; nascosti e di sistema non rimessi; file messi da parte con le istruzioni. Nel rapporto del
  ritorno nessuna riga inizia con `Esito:`, `PC di origine:` o `TOTALE:` (si scrive «Risultato:» e «Copia del PC:»).
- [ ] **Passo 4:** `go test -race ./internal/trasferimento/...` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: lavoro e rapporto del ritorno».

### Compito 21: server e interfaccia del ritorno

**File:**
- Modificare: `windows/internal/server/trasferimento.go` (+ test), `windows/cmd/lanterna/trasferimento.go`,
  `core/src/ui/api.ts`, `core/src/ui/trasferimento/tipi.ts`, `pagina.tsx`, `core/src/demo/trasferimento.ts`
- Creare: `core/src/ui/trasferimento/ritorno.tsx`
- Test: `windows/internal/server/trasferimento_test.go`, `core/test/trasferimento-ritorno-ui.test.ts`

**Interfacce:**
- Consuma: compiti 17-20; `TrasferimentoDip` (compito 10), che riceve `Ritorno func() ritorno.AmbienteR` e
  `Riapri func() error` (`sistema.RiapriDaExplorer`, poi `Esci`).
- Produce le rotte:

| Metodo e percorso | Corpo | Risposta |
|---|---|---|
| GET `/api/trasferimento/ritorno` | | `{copie, stessoUtente}` |
| POST `/api/trasferimento/ritorno/leggi` | `{copia}` | `{profili, suggerite, avvisi, origine, radici}` |
| POST `/api/trasferimento/ritorno/anteprima` | `RichiestaRitorno` | `{riepiloghi, domande, dati, esempi}` (al massimo 200 conflitti e nomi corretti) |
| POST `/api/trasferimento/ritorno` | `RichiestaRitorno` | 202; 409 con un lavoro in corso |
| POST `/api/trasferimento/riapri` | | `{riapri: true}` e poi `Esci`; 409 se l'utente è lo stesso |
| POST `/api/trasferimento/apri` | `{cosa: "dati" \| "rapporto-ritorno"}` | 204; percorsi decisi dal server, mai dal corpo |

- [ ] **Passo 1: test che falliscono.** Server: le rotte con dipendenze finte; `riapri` → 409 con lo stesso utente;
  `apri` con `cosa: "dati"` e un `percorso` nel corpo apre comunque solo `Dati dal PC vecchio`. Interfaccia (dati
  dimostrativi): passo 1 con la copia «con errori» segnata da icona e testo; passo 3 con la domanda su OneDrive con due
  scelte e nessuna già selezionata, «Avvia il ritorno» disabilitato finché manca la risposta; con utente diverso,
  avviso e «Riapri Polaris con l'utente di Windows».
- [ ] **Passo 2:** `go test ./internal/server/ -run Ritorno` e `npx vitest run test/trasferimento-ritorno` → FAIL.
- [ ] **Passo 3: implementare.** Scheda «Ritorno sul PC nuovo» a cinque passi (spec §7.2): 1 Scegli la copia, 2 Abbina
  (profilo; cartelle da fuori con il suggerimento), 3 Controlla (anteprima per destinazione, domande, opzioni: vecchia
  OneDrive, AppData, nascosti e di sistema, «Rileggi i file scritti», contrassegno «scaricato da Internet»), 4 Ritorno
  (barra, «Interrompi» con conferma), 5 Rapporto («Apri Dati dal PC vecchio», «Apri il rapporto»). Ora le schede sono
  due e il `Segmented` compare.
- [ ] **Passo 4:** `go test -race ./internal/server/`, `npm run typecheck && npm test` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: scheda e API del ritorno».

### Compito 22: guida, documenti, CI e prova del ritorno

- [ ] **Passo 1:** guida `trasferimento-ritorno`: account del cliente, cosa va dove, mai sovrascrivere, OneDrive,
  server, «Accesso alle cartelle controllato» con i nomi italiani di Sicurezza di Windows, cosa fare dei preferiti dei
  browser, di Firefox, delle firme e delle note adesive.
- [ ] **Passo 2:** README, `windows/LEGGIMI.txt` (ASCII), `CLAUDE.md`, `docs/VERIFICHE.md` §19 con la consegna 2.
- [ ] **Passo 3: CI.** Il ritorno si prova nella CI solo con i test Go `*Windows` (cartelle note e utente della
  sessione finti in `t.TempDir()`): nessun passo PowerShell chiama l'API del ritorno, che scriverebbe nel profilo vero
  del runner. Aggiungere `TestRitornoCompletoWindows`: una copia fatta con `copia.Avvia` e poi rimessa con
  `AvviaRitorno` in destinazioni finte, con date, attributi e contrassegno controllati.
- [ ] **Passo 4:** tutte le verifiche del compito 15, push, CI verde, revisione indipendente con i punti 2, 3 e 4.
- [ ] **Passo 5: prova sul PC**, con l'OK di Giovanni: ritorno di una copia di prova fatta solo da cartelle fuori dal
  profilo (per esempio `C:\ProvaTrasferimento`), che finisce tutta in `Dati dal PC vecchio`; controllo; poi tutto
  cancellato con il suo OK. Risultati in `VERIFICHE.md`; commit «Trasferimento: verifiche della consegna 2» e push.

---

## Consegna 3: MEGA

### Compito 23: go-mega nel repository

**File:**
- Creare: `windows/third_party/go-mega/` (sorgenti senza i test originali, `LICENSE`, `go.mod`, `starnet.go`,
  `starnet_test.go`)
- Modificare: `.github/workflows/ci.yml` (vet e test del modulo copiato nel lavoro Linux)

**Interfacce:**
- Produce: il modulo `github.com/t3rm1n4l/go-mega` in `windows/third_party/go-mega`, con in più
  `(*Mega) Ferma()`, `(*Mega) Logout() error`, `(*MegaFS) Children(n *Node) ([]*Node, error)` e le correzioni di §19 di
  mega.md. Lo usa il compito 24.

- [ ] **Passo 1: scaricare** in una cartella nuova e vuota del blocco note, con una `GOMODCACHE` vuota:
  `go mod download -json github.com/t3rm1n4l/go-mega@v0.0.0-20261202162641-a908fc347dec`. Controllare che `Time` sia
  del 2/12/2026 e che il suo `go.mod` chieda solo `golang.org/x/crypto`. Se chiede altro, fermarsi e chiedere a
  Giovanni (spec §7.3 punto 8).
- [ ] **Passo 2: copiare** i `.go` senza `*_test.go` (usano la rete) e `LICENSE` (MIT). `go.mod` della copia:
  `module github.com/t3rm1n4l/go-mega` e `go 1.24`, senza `require`. `golang.org/x/crypto/pbkdf2` → `crypto/pbkdf2`
  (`pbkdf2.Key(sha512.New, …)` restituisce anche un errore, da passare avanti). `cd windows/third_party/go-mega &&
  go build ./...` → ok. Commit «go-mega: copia della versione del 2/12/2026 senza x/crypto».
- [ ] **Passo 3: test che falliscono** in `starnet_test.go`: `codiceNelCorpo([]byte(" -9 "))` → `(-9, true)`;
  `"-"`, `"abc"` e `""` → falso; due `casuale32()` di fila diversi; `Children(nil)` → `EARGS`; dopo `Ferma()` il ciclo
  di `pollEvents` esce subito (con un `Mega` senza rete). `go test ./...` nella cartella → FAIL.
- [ ] **Passo 4: implementare** le 7 modifiche e `starnet.go` della tabella di §19 di mega.md. `go vet ./... &&
  go test ./...` nella cartella → PASS. Nel lavoro Linux della CI, un passo
  `cd windows/third_party/go-mega && go vet ./... && go test ./...`.
- [ ] **Passo 5: commit** «go-mega: le modifiche di STARNET per il caricamento».

### Compito 24: `mega`, interfaccia `Cloud`, finto in memoria e adattatore

**File:**
- Creare in `windows/internal/trasferimento/mega/`: `cloud.go`, `accessi.go`, `finto.go`, `gomega.go`
- Modificare: `windows/go.mod` (`require` e `replace`), `THIRD_PARTY_NOTICES.md` (rigenerato con
  `scripts/notices.sh`)
- Test: `finto_test.go`, `accessi_test.go`

**Interfacce:**
- Consuma: go-mega copiato (compito 23).
- Produce:

```go
type Nodo struct {
	ID       string
	Nome     string
	Cartella bool
	Byte     int64
	Modifica time.Time
}
type Quota struct{ Usato, Totale int64 }
type Cloud interface {
	Radice() (Nodo, error)
	Figli(n Nodo) ([]Nodo, error)
	CreaCartella(madre Nodo, nome string) (Nodo, error)
	// prima si chiama dopo l'ultimo byte e prima della chiusura del caricamento: un errore lo annulla.
	Carica(ctx context.Context, madre Nodo, nome string, r io.Reader, byte int64, prima func() error, avanza func(int64)) (Nodo, error)
	Scarica(ctx context.Context, n Nodo, w io.Writer) error
	Rinomina(n Nodo, nome string) error
	Cancella(n Nodo) error
	Quota() (Quota, error)
	Esci() error // sml, al massimo 6 s
	Email() string
}
type Accesso struct{ Email, Password, Codice string }
type OpzioniRete struct {
	Proxy     func(*http.Request) (*url.URL, error) // winapi.SystemProxy
	UserAgent string                                // "STARNET-Polaris/<versione> (go-mega)"
	URLBase   string                                // solo nei test
}
func Accedi(ctx context.Context, a Accesso, o OpzioniRete) (Cloud, error)
var (
	ErrAccesso, ErrCodice, ErrTroppiTentativi, ErrProvaDiCalcolo error // accesso: dati sbagliati, codice a 6 cifre, troppi tentativi, HTTP 402
)
func Classe(err error) string // "rete", "occupato", "accesso", "spazio", "mac", "altro" (§8.4 di mega.md)
func Spiega(err error) string // testo per l'utente (§8.5)

type Accessi struct{ /* privato */ }
func (a *Accessi) Attesa(ora time.Time) time.Duration // quanto manca prima di poter riprovare
func (a *Accessi) Esito(err error, ora time.Time)     // dopo un accesso: 5, 15, 60, poi 300 s; troppi tentativi 15 min; riuscito azzera

type Finto struct{ /* privato */ }
func NuovoFinto(email string, totale int64) *Finto  // implementa Cloud
func (f *Finto) Inietta(op string, n int, err error) // le prossime n chiamate di op falliscono con err
```

- [ ] **Passo 1: test che falliscono.** `TestFinto`: cartelle, caricamento, figli, scaricamento uguale, rinomina,
  cancellazione, quota che cresce; `prima` che dà errore → nessun nodo nuovo; `Inietta("Carica", 2, err)` → due
  fallimenti e poi riesce. `TestAccessi`: quattro errori di accesso di fila → attese 5, 15, 60, 300 s;
  `ErrTroppiTentativi` → 15 min; un accesso riuscito azzera. `TestClasse`: gli errori di go-mega di §8.4 danno la loro
  classe.
- [ ] **Passo 2:** `go test ./internal/trasferimento/mega/` → FAIL.
- [ ] **Passo 3: implementare.** `gomega.go`: client HTTP con `Proxy` e `UserAgent`, `SetRetries(3)`, `SetAPIUrl` solo
  con `URLBase`, `MultiFactorLogin` quando c'è il codice; dopo l'accesso `Accesso.Password` non resta in nessuna
  struttura; `Carica` calcola lo SHA-256 mentre legge e chiama `prima` prima di `Finish`. `go.mod`:
  `require github.com/t3rm1n4l/go-mega v0.0.0-20261202162641-a908fc347dec` e
  `replace github.com/t3rm1n4l/go-mega => ./third_party/go-mega`; `go mod tidy`; `scripts/notices.sh` (se non trova la
  licenza nella cartella del `replace`, aggiornare lo script, non il file a mano).
- [ ] **Passo 4:** `go test ./internal/trasferimento/mega/` → PASS; `scripts/notices.sh` due volte di fila dà lo stesso
  file, con go-mega e la licenza MIT; `GOOS=windows go vet ./...` con i tre `GOARCH`.
- [ ] **Passo 5: commit** «Trasferimento: interfaccia MEGA, finto per i test e adattatore go-mega».

### Compito 25: `mega`, il caricamento

**File:**
- Creare in `windows/internal/trasferimento/mega/`: `diario.go`, `carica.go`, `rapporto.go`, `lavoro.go`
- Test: `diario_test.go`, `carica_test.go`

**Interfacce:**
- Consuma: `Cloud`, `Finto`, `Classe`, `Spiega` (compito 24); `formato.Riconosci`, `LeggiManifesto`, `RigheChiave`,
  `FileDiServizio`, `PrendiBlocco`, `ScriviAtomico` (compiti 1-3).
- Produce:

```go
type Tempi struct {
	Ora   func() time.Time
	Pausa func(ctx context.Context, d time.Duration) error
	Rete  time.Duration // 10 min di errori di rete, poi ci si ferma
}
type RigaDiario struct {
	Byte       int64
	ModificaNs int64
	Handle     string
	Impronta   string // "-" se non c'è
	Rel        string
}
func LeggiDiario(dir, email string) (map[string]RigaDiario, error) // solo la sezione dell'account
type EsitoMEGA struct {
	Testo       string   `json:"testo"` // COMPLETATO, COMPLETATO (con note), COMPLETATO CON ERRORI, INTERROTTO, NON AVVIATO
	Caricati    int64    `json:"caricati"`
	GiaPresenti int64    `json:"giaPresenti"`
	Rinominati  int64    `json:"rinominati"`
	NonCaricati int64    `json:"nonCaricati"`
	Rapporto    string   `json:"rapporto"`
	Problemi    []string `json:"problemi"`
}
type StatoMEGA struct {
	Fase       string     `json:"fase"` // "analisi", "prova", "cartelle", "caricamento", "controllo", "finito"
	File       int64      `json:"file"`
	FileTotali int64      `json:"fileTotali"`
	Byte       int64      `json:"byte"`
	ByteTotali int64      `json:"byteTotali"`
	Corrente   string     `json:"corrente,omitempty"`
	Messaggio  string     `json:"messaggio,omitempty"` // «Riprovo 2 file che non sono andati.»
	Esito      *EsitoMEGA `json:"esito,omitempty"`
	Errore     string     `json:"errore,omitempty"`
}
func AvviaCaricamento(copia string, c Cloud, t Tempi, versione string) *LavoroMEGA
// LavoroMEGA: Stato() StatoMEGA, Ferma() bool, Fatto() <-chan struct{}, Conferma(bool) bool (sempre falso)
```

- [ ] **Passo 1: test che falliscono** (`Finto`, `Tempi` finti).
  - `TestCaricamentoCompleto`: copia di Polaris con 5 file e manifesto → su MEGA `STARNET Vega/<nome della copia>/…`
    con tutti i file; diario con `SalvaDati-MEGA 1`, una riga `A` e 5 righe `F`; `Caricamento_MEGA.txt` con esito
    COMPLETATO; il file di prova non resta; i file di servizio (`Caricamento_MEGA.*`, blocco) non si caricano.
  - `TestRipresa`: errori di rete iniettati oltre i tentativi dopo 2 file → INTERROTTO; il secondo giro carica solo i 3
    mancanti. `TestRipresaVega`: diario scritto dal vecchio Vega (§13.1 di mega.md) → si riprende; senza diario si
    riconoscono i file da nome e dimensione.
  - `TestRadici`: su MEGA c'è `SalvaDati/<nome della copia>` → si usa quella; nessuna delle due → si crea
    `STARNET Vega` (§12 di mega.md).
  - `TestAltroPC`: cartella omonima su MEGA con un rapporto di un altro `PC di origine:` → NON AVVIATO, niente
    caricato.
  - `TestPrecedente`: file con lo stesso nome e contenuto diverso → il vecchio diventa
    `x (precedente 2026-11-30 10.15).txt` con la data del nodo vecchio; nulla cancellato; con quel nome già preso,
    `x (precedente 2026-11-30 10.15, 2).txt`.
  - `TestManifestoCambiato`: un file cambiato dopo la copia (impronta diversa) non si carica ed è fra i problemi.
  - `TestSpazioMEGA`: quota insufficiente (`totale < usato + daCaricare + 204800`) → NON AVVIATO.
  - `TestCampione`: 7 file da meno di 8 MiB caricati → si riscaricano gli indici 0, 3 e 6.
  - `TestProva`: il file di prova `Polaris_prova_<8 cifre esadecimali>.tmp` da 204800 byte va e torna; prima si
    tolgono i vecchi `Polaris_prova_`, `Vega_prova_` e `SalvaDati_prova_` di 204800 byte esatti; una prova fallita due
    volte → NON AVVIATO con «…Non ho caricato nulla.».
- [ ] **Passo 2:** `go test ./internal/trasferimento/mega/` → FAIL.
- [ ] **Passo 3: implementare** come §6-§15 di mega.md: fasi, tre file alla volta e tre giri con «Riprovo %s che non
  %s.» e 5 s di pausa, nuovi tentativi di `insisti` (2 s raddoppiati fino a 30 s; stop dopo `Tempi.Rete` di errori di
  rete o 6 volte «occupato»), controllo finale con le dimensioni e il campione SHA-256, diario `Caricamento_MEGA.stato`
  in aggiunta e riscritto se manca l'intestazione, rapporto `Caricamento_MEGA.txt` (§13.2, BOM e CRLF, titolo
  `STARNET Polaris <versione> - Caricamento su MEGA`). Blocco sulla copia (lavoro «mega»). L'email dell'account va nel
  diario e nel rapporto (spec §7.3 punto 6); nessun'altra informazione dell'accesso.
- [ ] **Passo 4:** `go test -race ./internal/trasferimento/mega/` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: caricamento su MEGA con ripresa e rapporto».

### Compito 26: server MEGA finto per le prove di protocollo

**File:**
- Creare: `windows/internal/trasferimento/mega/servizio_test.go` (server finto), `gomega_test.go`

**Interfacce:**
- Consuma: `Accedi`, `OpzioniRete`, `AvviaCaricamento` (compiti 24-25).

- [ ] **Passo 1: server finto** in `net/http/httptest`, come §21.2 di mega.md: comandi `us0`, `us` (PBKDF2-HMAC-SHA512,
  100000 giri, 32 byte; RSA; `csid` da 43 byte), `ug`, `uq`, `f` (radici di tipo 2, 3 e 4), `u`, `p`, `g`, `a`, `m`,
  `d`, `sml`, percorsi `/ul/`, `/dl/`, `/sc`, `/wait`, e la risposta 402 con `X-Hashcash`.
- [ ] **Passo 2: test che falliscono:** i 20 casi di §21.2, con l'adattatore vero (`Accedi` con `URLBase`) e
  `AvviaCaricamento`; in più: ogni richiesta passa da `OpzioniRete.Proxy` (una funzione che le conta) e ha lo
  `User-Agent` `STARNET-Polaris/<versione> (go-mega)`; `Esci` manda `sml`; la password non compare in nessun log del
  test.
- [ ] **Passo 3:** correggere l'adattatore o il caricamento finché i casi passano. Nessun test contatta la rete vera.
- [ ] **Passo 4:** `go test -race ./internal/trasferimento/mega/` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: prove di protocollo con un server MEGA finto».

### Compito 27: server e interfaccia MEGA

**File:**
- Modificare: `windows/internal/server/trasferimento.go` (+ test), `windows/cmd/lanterna/trasferimento.go`,
  `core/src/ui/api.ts`, `core/src/ui/trasferimento/tipi.ts`, `pagina.tsx`, `copia.tsx` (pulsante «MEGA»),
  `core/src/demo/trasferimento.ts`
- Creare: `core/src/ui/trasferimento/mega.tsx`
- Test: `windows/internal/server/trasferimento_test.go`, `core/test/trasferimento-mega-ui.test.ts`

**Interfacce:**
- Consuma: compiti 24-25; `TrasferimentoDip` riceve `MEGA func(ctx context.Context, a mega.Accesso) (mega.Cloud,
  error)` e `TempiMEGA mega.Tempi`. La sessione MEGA (al massimo una) e `mega.Accessi` stanno nel server, sotto il mutex
  del trasferimento; `ChiudiTrasferimento` chiama anche `Esci` della sessione.
- Produce le rotte:

| Metodo e percorso | Corpo | Risposta |
|---|---|---|
| GET `/api/trasferimento/mega` | | `{accesso, email, attesa}` (attesa in secondi) |
| POST `/api/trasferimento/mega/accesso` | `{email, password, codice}` | 200 `{email}`; 401 `{error, codice, attesa}`; 429 durante l'attesa |
| POST `/api/trasferimento/mega/esci` | | 200 `{}` |
| POST `/api/trasferimento/mega` | `{copia}` | 202; 409 con un lavoro in corso o senza accesso; 403 se la copia non è fra quelle trovate dal server |

- [ ] **Passo 1: test che falliscono.** Server: con un `MEGA` finto la password non compare in nessuna risposta né
  nell'output di `log` catturato; un accesso sbagliato dà `attesa` 5 e una seconda richiesta subito dopo 429; il
  caricamento parte solo con l'accesso fatto; `ChiudiTrasferimento` chiama `Esci`. Interfaccia: il campo della
  password ha `type="password"` e `autocomplete="off"`, come il modulo; il campo del codice compare solo quando il
  server lo chiede; l'esito NON AVVIATO di un'altra copia mostra la spiegazione.
- [ ] **Passo 2:** `go test ./internal/server/ -run MEGA` e `npx vitest run test/trasferimento-mega` → FAIL.
- [ ] **Passo 3: implementare.** Scheda «MEGA» con i testi di §18 di mega.md: accesso (email, password, codice),
  attesa con il conto alla rovescia, copie trovate con «Carica su MEGA», fasi con la barra, esito, «Esci da MEGA». Il
  pulsante «MEGA» della scheda Copia apre questa scheda con la copia già scelta. La password resta solo nello stato del
  componente e si svuota dopo l'invio. Il salvataggio delle password di WebView2 è già spento per impostazione
  (`IsPasswordAutosaveEnabled` falso); non serve altro codice.
- [ ] **Passo 4:** `go test -race ./internal/server/`, `npm run typecheck && npm test && npm run build` → PASS.
- [ ] **Passo 5: commit** «Trasferimento: scheda e API di MEGA».

### Compito 28: guida, documenti, CI e verifica finale

- [ ] **Passo 1:** guida `trasferimento-mega` (cosa si carica e dove, prova di andata e ritorno, ripresa, «precedente»,
  spazio, account del cliente o di STARNET, uscita da MEGA).
- [ ] **Passo 2: documenti.** README: indirizzi contattati, cioè l'API di MEGA usata da go-mega (`g.api.mega.co.nz`) e i
  server dei file che MEGA indica, solo dalla scheda MEGA. `windows/LEGGIMI.txt` (ASCII). `CLAUDE.md`: regola «Rete e
  sistema» e stato del lavoro. `docs/VERIFICHE.md` §19 con la consegna 3.
- [ ] **Passo 3: tutte le verifiche** del compito 15, più `cd windows/third_party/go-mega && go vet ./... && go test
  ./...`; push; CI verde.
- [ ] **Passo 4: revisione indipendente di tutto il lavoro** (dall'inizio del piano), con i cinque «Punti da controllare
  in revisione»; correzioni, verifiche, push.
- [ ] **Passo 5: prova sul PC**, solo se Giovanni accede lui con un suo account di prova (chiederlo con
  AskUserQuestion): caricamento della copia di prova, ripresa dopo aver staccato la rete, uscita. Altrimenti in
  `VERIFICHE.md`: «MEGA con un account vero: non provato». Commit «Trasferimento: verifiche finali» e push.
