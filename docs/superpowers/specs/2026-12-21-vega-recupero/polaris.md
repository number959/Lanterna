# Vega nel modulo di Polaris: cosa si può riusare

Rapporto del 20/12/2026, area «riuso di Polaris». Fa parte del recupero del vecchio STARNET Vega (prima
«SalvaDati per Windows»), di cui restano solo `Vega.exe` e il suo `LEGGIMI.txt`.

**Domanda.** Cosa del progetto Polaris (repository `Lanterna`, modulo Go `lanterna` in `windows/`) può riusare
un Vega nuovo, scritto come secondo programma nello stesso modulo (per esempio `windows/cmd/vega` e
`windows/internal/vega/...`), senza cambiare il comportamento di Polaris?

**Come si legge.** Ogni fatto ha la sua prova tra parentesi:

| Forma | Significato |
|---|---|
| `percorso:riga` | file del repository |
| `penna-starnet:percorso:riga` | stesso file, ma sul branch della penna |
| `Vega.exe @N` | offset in byte dall'inizio dell'exe, esatto: in decimale se viene da `grep -a -b -o -F`, in esadecimale (`@0x…`) se viene dal mio strumento |
| `LEGGIMI di Vega N` | riga del `LEGGIMI.txt` di Vega |
| `file.go:N` dei sorgenti di Vega | funzione e riga ricavate dalla pclntab dell'exe |

Quello che non è dimostrato è scritto come ipotesi. Le proposte non sono decisioni: le decide Giovanni.

---

## 0. In breve

1. **Il vecchio Vega era già fatto con i pezzi di Polaris**, quindi farlo rientrare nel modulo `lanterna` è
   naturale (§3).
   - go-webview2 e go-winloader hanno le stesse versioni.
   - Le risorse dell'exe sono quelle che go-winres mette in `Polaris.exe`: le 9 icone e il gruppo hanno le
     stesse impronte, e nel manifest cambiano solo nome e descrizione.
   - La favicon e i 4 SVG sono uguali byte per byte ai master in `brand/`.
   - `windowSize` e `hideOrphanWindow` hanno gli stessi nomi che in `gui_windows.go`.
   - Il foglio di stile si apre con «Stesso sistema visivo di STARNET Polaris».
2. **Parti che si importano senza toccare Polaris:**
   - `internal/winps`, che usa solo la libreria standard;
   - `internal/probe` per `WinProxy`;
   - `internal/winapi` per `SystemProxy`: è la regola del proxy del vecchio Vega, ma porta con sé 6 pacchetti;
   - il controllo «amministratore», come chiamata diretta a `windows.GetCurrentProcessToken().IsElevated()`;
   - lo strumento go-winres, con lo schema di `winres.json`.
3. **Parti da sistemare prima (oppure da copiare):**
   - la finestra: `internal/gui` ha valori di Polaris scritti fissi in 7 righe (26, 33, 39, 60-62, 75 di
     `gui_windows.go`);
   - la parte generica del server (`guard`, `isLocalHost`, `Listen`, `staticTypes`): è in un pacchetto che si
     porta dietro 32 pacchetti di Polaris, più gosnmp e websocket.
4. **Da non importare:**
   - `internal/server`;
   - `internal/assets`, che metterebbe in Vega.exe tutta l'interfaccia di Polaris.
5. **Dipendenze.** go-mega richiede `golang.org/x/crypto v0.45.0`. L'ho provato con `go get` su una copia del
   go.mod: nello stesso go.mod Polaris passerebbe da x/sys v0.30.0 a v0.38.0 e da x/text v0.3.8 a v0.31.0.
   Polaris usa x/text dentro il motore goja. Ci sono tre strade (§5):
   - accettare l'aggiornamento;
   - togliere x/crypto da go-mega, che ne usa solo pbkdf2 (dalla Go 1.24 è nella libreria standard);
   - fare un modulo annidato `windows/vega`. L'ho provato: importa i pacchetti `internal`, e `./...` di Polaris
     non lo vede.
6. **Una release di Vega non deve mai diventare Latest** (§8). Il launcher della penna legge
   `releases/latest` di `number959/Lanterna`: se diventasse Latest una release di Vega, la penna smetterebbe di
   aggiornare Polaris.
   - Proposta: un workflow a parte, tag `vega-vX.Y.Z`, `--prerelease --latest=false`, bozza come predefinito.
   - Garanzia: secondo la documentazione di GitHub, bozze e prerelease non possono essere Latest.
   - Strada più pulita per la penna: un repository usato solo per le release di Vega.
7. **Sulla penna ci sono due posti possibili** (§9).
   - `Vega.exe` nella radice, come diceva il vecchio LEGGIMI.
   - `PortableApps\STARNETVega`, installato dal launcher. Il launcher tiene da solo i file che il pacchetto
     nuovo non contiene, quindi `Vega.ini` resta se non è nello zip.
   - In tutti e due i casi le copie restano `SalvaDati_<PC>_<data>_<ora>` nella radice, perché le leggono il
     launcher e SalvaDati.iso.
8. **La pagina** (§10, senza decidere). Ci sono due strade:
   - recuperare la vecchia pagina intera (index.html, app.js, style.css, 2 font, 4 SVG, favicon: 345 KiB), che
     documenta 26 endpoint;
   - usare la React di Polaris, che ha due temi, test e componenti già accessibili.
9. **Da scrivere da zero, perché Polaris non le ha** (§11):
   - il riavvio come amministratore (runas);
   - SeBackupPrivilege;
   - il PC tenuto sveglio durante la copia;
   - una sola istanza alla volta;
   - il token di sessione;
   - la pulizia dei dati di WebView2 alla chiusura.
10. **Rischio principale per Polaris** (§12): nello stesso modulo, Vega condivide CI e `go.mod`. Un test di Vega
    che fallisce fa diventare rossa anche la CI di Polaris; un aggiornamento di dipendenze per Vega cambia anche
    l'exe di Polaris.

---

## 1. Metodo, sicurezza e limiti

- **Vega.exe non è mai stato eseguito**, nemmeno con Wine o in un emulatore. L'ho solo letto, in modo statico:
  - `go version -m` per i dati di build (`buildinfo-vega.txt`);
  - un mio programma Go che usa solo la libreria standard (`strumento/main.go`): intestazione PE, risorse,
    pclntab letta con `debug/gosym`, tabelle di `embed.FS`, documenti HTML;
  - `grep -a -b -o -F` per gli offset delle stringhe.
- **Repository solo letto:**
  - `git status --porcelain` dà 0 righe prima e dopo il lavoro;
  - i `go list` lanciati nel repository non scrivono nulla;
  - copia analizzata: branch `ccr-9707df92-anhlv0`, HEAD `12fb4c9abbb9c682ef162f9c8e7a9abf71f6c345`;
  - il branch `penna-starnet` (b506384) l'ho letto con `git show`, senza fetch.
- **Rete:** solo dati pubblici, senza dati personali:
  - proxy.golang.org: metadati e sorgenti dei moduli, salvati in `proxy/` e in `simula/modcache`;
  - docs.github.com: la pagina REST sulle release, salvata in `docs-github/releases.md`.
- **Prove fatte da me, tutte nella mia cartella:**
  - simulazione della scelta delle versioni (MVS) su copie del go.mod (`simula/`);
  - un modulo annidato di prova (`prova-annidato/`);
  - lettura delle risorse del `Polaris.exe` già costruito nel container (`confronto-polaris/`).
  - Ho avviato solo i miei programmini di prova, mai i programmi di Polaris o di Vega.
- **Limiti:**
  - **Riga `go` delle copie.** Nella simulazione l'ho abbassata da `go 1.27.2` a `go 1.24.0`, perché nel
    container c'è go1.24.7 con `GOTOOLCHAIN=local`. La scelta delle versioni non dipende da quella riga.
  - **Numeri di riga.** Sono quelli della copia nel container. Il progetto vero è sul PC di Giovanni e può
    essere più avanti: lì è in corso la correzione dei 19 difetti della revisione 7-17. Prima di costruire,
    ricontrollare le righe citate.

## 2. Materiale esaminato

| File | Impronta SHA-256 | Dimensione | Note |
|---|---|---|---|
| `Vega.exe` | `76062470e007bf99591ac5a597daad633aa8b1f512448e0828ebd60781af072e` | 8.966.656 byte | Go 1.24.7, windows/amd64, modulo `starnet/vega`, sottosistema 2 (GUI) |
| `LEGGIMI.txt` di Vega | `a264530e08474a19d0286716f430777e1a2e5c9589e8cb522f52c7dd8296a46f` | 17.544 byte | 331 righe, UTF-8 con BOM, CRLF, 72 righe non ASCII |
| `windows/winres/icon.ico` di Polaris | `330441d216ca484f29ef088ebdcc06085cd6b8782ffca240692125426b0bf49c` | 125.656 byte | icona dell'exe di Polaris |
| `build/STARNET-Polaris/Polaris.exe` (container) | `ac63a8a1514a08f8a4556bda63cf94e3fcf944f1191bd368fb8fb6443f6085d6` | 27.429.376 byte | costruito il 20/12/2026, usato solo per confrontare le risorse |

## 3. Il vecchio Vega usava già i pezzi di Polaris

| Fatto | Prova |
|---|---|
| Stesse versioni di go-webview2 (`v0.0.0-20250406165304-0bcfea011047`) e go-winloader (`v0.0.0-20250406163304-c1995be93bd1`) | `buildinfo-vega.txt`; `windows/go.mod:9` e `:17` |
| Risorse costruite con go-winres, con la stessa icona di Polaris. In Vega.exe e in Polaris.exe le 9 RT_ICON (#1-#9) e il gruppo RT_GROUP_ICON #1 hanno impronte identiche, una per una (es. #1 `0fec453e…`, gruppo `e6d5562c…`). L'icona ricostruita è identica dai due exe (`9499fbb3…`) | `out/risorse.txt`, `confronto-polaris/risorse-polaris.txt`, `out/vega-icona-0.ico`, `confronto-polaris/polaris-icona-0.ico` |
| Manifest generato dallo stesso schema: il confronto cambia solo `assemblyIdentity name` (STARNET.Vega o STARNET.Polaris) e `description` | `diff confronto-polaris/polaris-manifest.xml.txt out/vega-manifest.xml.txt`; RT_MANIFEST di Vega @0x88cad0 (1427 byte) |
| Informazioni di versione in italiano (0x0410) come Polaris: FileVersion 1.3.0.0, CompanyName STARNET, ProductName «STARNET Vega», InternalName vega, OriginalFilename Vega.exe | RT_VERSION di Vega @0x88c780 (844 byte), `out/risorse.txt`; `windows/winres/winres.json:39-48` |
| favicon e 4 SVG uguali byte per byte ai master del marchio | impronte: `ui/favicon.ico` = `brand/STARNET_22_Favicon.ico` = `core/public/favicon.ico` (`0dbec30a…`); `ui/img/logo-bianco.svg` = `brand/STARNET_22_Logo_Bianco.svg` (`db9286a2…`), e così logo colore, simbolo bianco e simbolo colore |
| Finestra scritta come in Polaris: `windowSize` e `hideOrphanWindow` hanno gli stessi nomi che in Polaris | pclntab di Vega: `gui_windows.go:99 main.windowSize`, `:121 main.hideOrphanWindow` (`out/vega-funzioni-main.tsv`); Polaris: `windows/internal/gui/gui_windows.go:85`, `:111` |
| Foglio di stile dichiarato «Stesso sistema visivo di STARNET Polaris» | `out/embed0/ui/style.css.dati:1` |
| Stesso modello di sicurezza del server: controllo dell'Host, dell'Origin e di Sec-Fetch-Site, nosniff, no-store | Vega.exe @4674389 «host non consentito», @4684227 «origine non consentita», @4658170 «Sec-Fetch-Site», @4636064 «nosniff», @4640717 «no-store»; Polaris: `windows/internal/server/server.go:1482-1509` |
| Stessa regola del proxy: proxy statico di Windows, niente PAC | LEGGIMI di Vega 161-163; Vega.exe @4655307 «ProxyOverride», @4655320 «AutoConfigURL», `plat_windows.go:641 main.proxyDiSistema`; Polaris: `windows/internal/winapi/system_windows.go:169-184` |
| Stessa build: `-trimpath`, `CGO_ENABLED=0`, amd64 (per Polaris è l'architettura delle release) | `buildinfo-vega.txt`; `scripts/build-windows.sh:34-35`, `release.yml:80` |

Il vecchio Vega aveva anche una cosa che Polaris non ha: un token di sessione (§4.2 e §11).

## 4. Le parti di Polaris, una per una

Per ogni parte: cosa c'è in Polaris, cosa serviva al vecchio Vega, cosa aggiungere per un secondo programma, e i
rischi per Polaris.

### 4.1 Finestra WebView2: `windows/internal/gui`

**In Polaris:**

- File:
  - `gui.go:7` definisce `var ErrNoWebView2`;
  - `gui_other.go:7-10` fa da sostituto fuori da Windows (stampa l'URL);
  - `gui_windows.go`.
- API:
  - `Run(url string) error` (`gui_windows.go:22-54`): controlla il runtime, apre la finestra e torna quando si
    chiude;
  - `Fallback(url string)` (`:58-65`): apre il browser predefinito con `ShellExecute "open"` (`open`,
    `:67-71`), poi un `MessageBox` che tiene vivo il programma;
  - `Error(msg string)` (`:74-78`);
  - `RuntimeVersion() string` (`:16-19`).
- Funzioni interne:
  - `windowSize` (`:85-104`): 1320×880 alla scala del sistema, al massimo il 94% dell'area di lavoro;
  - `hideOrphanWindow` (`:111-123`).
- Dipendenze: solo `golang.org/x/sys/windows`, go-webview2 e go-winloader, nessun pacchetto `lanterna/...`
  (`GOOS=windows go list -deps ./internal/gui`).
- Valori di Polaris scritti fissi:
  - la variabile `POLARIS_SKIP_WEBVIEW2_CHECK` (`:26`);
  - la cartella dati `%LOCALAPPDATA%\STARNET Polaris\WebView2` (`:33`);
  - il titolo «STARNET Polaris» (`:39`);
  - il messaggio e il titolo del fallback (`:60-62`);
  - il titolo degli errori (`:75`).
- L'icona della finestra è `IconId: 1` (`:42`), cioè la risorsa messa da go-winres.

**Nel vecchio Vega:**

- Funzioni (`gui_windows.go` dei sorgenti di Vega): `webviewDataDir` (23), `guiRun` (31), `runUI` (62),
  `cleanupUI` (87), `windowSize` (99), `hideOrphanWindow` (121).
- Comportamenti dichiarati nel LEGGIMI di Vega:
  - se manca WebView2, Vega si apre nel browser (149-150 e 271-272);
  - «Sul PC non resta nulla: alla chiusura Vega toglie i suoi file temporanei» (284).
- Cartella dati (ipotesi). Le stringhe «LOCALAPPDATA» (Vega.exe @4652108) e «STARNET Vega» (@4652120) sono
  vicine, quindi probabilmente la cartella era `%LOCALAPPDATA%\STARNET Vega`, cancellata da `cleanupUI`.
  Le stringhe di un exe Go però sono messe insieme in un unico blocco: stare vicine non lo dimostra.

**Da aggiungere per Vega:**

- La finestra deve prendere titolo, cartella dati, testi e dimensione come parametri, per esempio
  `RunWith(url, Opzioni{Titolo, CartellaDati, ...})`.
- `Run`, `Fallback` ed `Error` restano involucri con i valori di oggi, così Polaris non cambia.
- Dopo il ritorno di `Run`, Vega cancella la sua cartella dati, con qualche tentativo ripetuto: i processi
  `msedgewebview2` possono tenere aperti dei file per qualche istante (non verificato).
- I valori di Polaris si possono mettere in un file senza vincolo di sistema operativo e provarli con un test
  su Linux.
- Alternativa senza toccare Polaris: copiare `gui_windows.go` (123 righe) in un pacchetto di Vega. Il prezzo è
  che le correzioni future, come quelle di `hideOrphanWindow`, andrebbero fatte due volte.

**Rischi per Polaris:**

- Basso, se gli involucri passano gli stessi valori.
- La cartella non ha test Go.
- La CI prova la finestra solo «non bloccante» (`.github/workflows/ci.yml:1085-1098`, `continue-on-error`):
  un difetto nella finestra di Polaris non farebbe fallire la CI.

### 4.2 Server locale: `windows/internal/server`

**In Polaris, parte generica:**

- `isLocalHost` (`server.go:1473-1480`).
- `guard` (`:1482-1509`):
  - l'Host deve essere `127.0.0.1`, `localhost` o `::1`;
  - per i metodi diversi da GET e HEAD, l'Origin deve essere `http://`+Host;
  - `Sec-Fetch-Site: cross-site` è respinto su `/api/` e sui metodi che scrivono;
  - aggiunge `nosniff` e `no-referrer`, e `no-store` su `/api/`.
- `Listen(port int)` (`:1511-1514`): apre solo `127.0.0.1`; con 0 sceglie una porta libera.
- `staticTypes` con `declareStaticTypes` e `init` (`:103-115`): tipi MIME fissati per `.woff2`, `.ico` e `.ogg`.
  Il commento (`:99-102`) spiega perché: su Windows il registro può cambiare i tipi.
- La CSP sulla pagina (`:1459-1464`): `default-src 'self'; script-src 'self'; style-src 'self'
  'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none';
  form-action 'none'`.
- `Handler` (`:776`) finisce con `return guard(mux)` (`:1470`).
- In `cmd/lanterna/main.go`:
  - `startServer` (`:372-453`) usa `assets.Ready()` (`:373`), `server.Listen(port)` (`:376`) e un
    `http.Server` con `ReadHeaderTimeout` di 10 secondi (`:450`);
  - la finestra usa la porta 0 (`runWindow`, `:1036-1047`);
  - `serve` usa la 8737 (`:1016`).

**Perché non si importa:**

- Solo `Listen` è esportata.
- `server.go` importa direttamente 17 pacchetti `lanterna/...` e, a cascata, 32 pacchetti di Polaris più
  gosnmp, gorilla/websocket e x/sys (`GOOS=windows go list -deps ./internal/server`).
- Per avere `Listen`, Vega si porterebbe dietro mezza Polaris.

**Nel vecchio Vega:**

- Funzioni (`server.go` dei sorgenti di Vega): `newServer` (58), `cookieName` (79), `serve` (85),
  `hostOK` (140), `jsonOut` (183), `readJSON` (194), `hElevate` (471), `hBye` (513), `hQuit` (518),
  `hState` (570).
- In più rispetto a Polaris:
  - l'intestazione `X-Vega` sulle richieste che scrivono (pagina: `app.js:104` e `:1730`; Vega.exe @4632206);
  - la stringa «X-Vega-Token» (@4652156);
  - l'URL d'avvio `http://127.0.0.1:%d/?k=%s` (@4693871), con token nell'URL e poi in un cookie
    (`cookieName`). La pagina non legge il token (in `app.js` non ci sono `cookie` né `?k=`), quindi il
    cookie lo mette il server. Ipotesi: `cookieName` e la stringa dell'URL indicano un cookie, ma non ho visto
    il codice.
- La CSP era più corta: `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline';
  frame-ancestors 'none'` (@4799937). Quella di Polaris è più severa.
- Non c'era `no-referrer`: la stringa non c'è nell'exe.
- Anche il launcher della penna usa un token: token nel frammento dell'URL, intestazione `X-Starnet`, controlli
  su Host, Origin e Sec-Fetch-Site, CSP rigida (`penna-starnet:CLAUDE.md:131-135`).

**Da aggiungere per Vega:**

- Estrarre la parte generica in un pacchetto piccolo, solo libreria standard. Il nome è da decidere, per
  esempio `internal/localweb`, con:
  - `Listen`;
  - `Guard(http.Handler) http.Handler`;
  - `IsLocalHost`;
  - `DichiaraTipi(map[string]string)`;
  - la CSP come costante.
- `server.go` di Polaris chiama le stesse funzioni, quindi il comportamento non cambia.
- `TestGuards` (`server_test.go:110-155`) e `TestStaticTypes` (`:158-182`) passano al pacchetto nuovo.
- Vega mette sopra il suo strato: token e cookie, `X-Vega`, `/api/bye` alla chiusura della pagina.
- Vega deve dichiarare almeno `.woff2`, `.ico` e `.svg`: Go ha `.svg` tra i tipi predefiniti, ma il registro di
  Windows lo può sovrascrivere (`mime/type_windows.go` di go1.24.7: il registro vince sui predefiniti, tranne
  `.js` con `text/plain`).
- Nell'exe vecchio ci sono le stringhe «font/woff2» (@4646874), «font/ttf» (@4640781), «font/otf» (@4640789),
  «image/x-icon» (@4652252) e «image/svg+xml» (@4657504). Tra i nomi delle funzioni c'è `mime.TypeByExtension`
  ma non `mime.AddExtensionType`. Ipotesi: il vecchio Vega scriveva da sé il tipo dei file, invece di
  registrarlo come fa Polaris.

**Rischi per Polaris:**

- Toccare il codice di sicurezza del server.
- Il diff è piccolo e coperto da test che esistono già, se li si sposta.
- Alternativa a rischio zero per Polaris: copiare le circa 45 righe in Vega, accettando due copie che possono
  divergere.

### 4.3 Risorse incorporate: `windows/internal/assets`

**In Polaris:**

- `assets.go` contiene `//go:embed all:dist` (`:11`), `Web() fs.FS` (`:15-18`) e `Ready() bool`
  (`:21-24`).
- `scripts/build-windows.sh:20-24` svuota `dist/` e ci copia `core/dist` ed `engine.js`.
- `.gitignore:4-5` tiene in git solo `.gitkeep`.

**Per Vega:**

- Va fatto un pacchetto suo, per esempio `internal/vega/pagina`, con il suo `//go:embed`. Non va importato
  `assets`: Vega.exe incorporerebbe tutta l'interfaccia di Polaris (il blocco JS da 2,3 MB, i 147 `.ogg` e
  `engine.js`).
- La pagina vecchia usava `ui/` (tabella di `embed.FS` a 0x576e98 in .rdata, 13 voci). Con quella pagina, i
  file statici si possono tenere in git senza passaggi di build.
- Con una pagina costruita da Vite servono una cartella `dist/` ignorata da git, come in Polaris, e una riga in
  più in `.gitignore`.

**Rischi per Polaris:** nessuno, è un pacchetto nuovo.

### 4.4 Icona e manifest: `windows/winres` e go-winres

**In Polaris:**

- `windows/winres/winres.json` (54 righe):
  - icona `#1` = `icon.ico` (`:2-6`);
  - manifest con identità `STARNET.Polaris` (`:11`) e descrizione (`:14`);
  - `"as invoker"` (`:16`), `"per monitor v2"` (`:19`), `long-path-aware` (`:24`), common controls v6 (`:28`);
  - versione 0.13.1 con informazioni in 0410 (`:32-53`).
- `scripts/build-windows.sh:28` lancia `go run github.com/tc-hib/go-winres@v0.3.3 make --in winres/winres.json
  --out cmd/lanterna/rsrc --arch "$ARCH"`. Il risultato, `cmd/lanterna/rsrc_windows_<arch>.syso`, è ignorato
  da git (`.gitignore:10`) e vale solo per i pacchetti di quella cartella.
- go-winres legge i file nominati nel JSON relativamente alla cartella del JSON
  (`go-winres@v0.3.3/resdir.go:387-388`, `loadIcon` a `:574-580`, nella cache dei moduli).
- Ha anche le opzioni `--product-version` e `--file-version` (`main.go:35-36`).

**Nel vecchio Vega:**

- Le risorse hanno la stessa forma (§3):
  - asInvoker;
  - `permonitorv2,system`;
  - longPathAware;
  - Common-Controls 6.0.0.0;
  - solo il GUID di compatibilità di Windows 10 (`out/vega-manifest.xml.txt`).
- Per diventare amministratore Vega si riavviava con «runas» (Vega.exe @4629229; `plat_windows.go:552
  main.relaunchElevated`; `server.go:471 hElevate`; LEGGIMI di Vega 81): il manifest resta asInvoker.

**Da aggiungere per Vega:**

- Un JSON a parte, per esempio `windows/winres/vega.json`, con:
  - `STARNET.Vega`;
  - la descrizione «STARNET Vega - copia verificata dei dati del PC»;
  - Comments, FileDescription, InternalName `vega`, OriginalFilename `Vega.exe`.
- Un passo nella build: `--in winres/vega.json --out cmd/vega/rsrc`.
- Una riga in `.gitignore`: `/windows/cmd/vega/rsrc_windows_*.syso`.
- L'icona può essere la stessa `icon.ico`, come nel vecchio, oppure una propria: la scelta è di Giovanni. Le
  regole dicono «Il marchio è STARNET: non inventarne altri. I master sono in `brand/`» (`CLAUDE.md`).
- Le opzioni di versione di go-winres evitano di scrivere la versione di Vega in un file in più.

**Rischi per Polaris:**

- Nessuno, se `winres.json` resta com'è.
- `release.yml:47` cerca la versione proprio in `windows/winres/winres.json`: un `vega.json` nella stessa
  cartella non disturba.
- Non va invece cambiato `winres.json` per metterci Vega.

### 4.5 Build: `scripts/build-windows.sh`

**In Polaris** (52 righe):

- versione (`:11`, `0.13.1+<commit>` se manca `VERSION`);
- build di `core/` (`:15-18`);
- copia nelle risorse incorporate (`:20-24`);
- go-winres (`:26-28`);
- due exe con `LDFLAGS="-s -w -X main.version=$VERSION"`: `Polaris.exe` con `-H windowsgui` (`:34`) e
  `polaris-cli.exe` da console (`:35`);
- copia di LEGGIMI e notices (`:36`);
- programmi inclusi (`:38-43`);
- zip `STARNET-Polaris-windows-$ARCH.zip` con una sola cartella in cima (`:45-51`).

**Nel vecchio Vega:**

- Un solo exe GUI (sottosistema 2, `out/pe.txt`), nessun exe da console.
- `-trimpath`, `CGO_ENABLED=0`, `GOAMD64=v1` (`buildinfo-vega.txt`).
- Nei dati di build manca `-ldflags`, ma non vuol dire che non ci fosse: con `-trimpath` Go non lo registra
  (`cmd/go/internal/load/pkg.go:2401-2410` di go1.24.7, issue 52372).
- `NumberOfSymbols 0` fa pensare a `-s` (ipotesi).
- Il LEGGIMI parla di un solo file: «Metti Vega.exe sulla penna» (LEGGIMI di Vega 12-13).

**Da aggiungere per Vega:**

- Uno script a parte, per esempio `scripts/build-vega.sh`, che lascia intatto quello di Polaris.
- Passi:
  - pagina, solo se ha una build;
  - copia nel pacchetto di embed;
  - go-winres con `vega.json`;
  - `go build -trimpath -ldflags "-s -w -X main.version=$VERSION -H windowsgui" -o
    build/STARNET-Vega/Vega.exe ./cmd/vega`;
  - LEGGIMI e notices di Vega;
  - zip `STARNET-Vega-windows-amd64.zip` con la sola cartella `STARNET-Vega/` in cima. È la forma che il
    launcher sa installare: exe in cima allo zip o nell'unica cartella (`penna-starnet:launcher/src/Installer.cs:737-742`).
- La versione: come la riga 11, ma con la numerazione di Vega. Il vecchio era alla 1.3.0.0 (RT_VERSION).

**Rischi per Polaris:**

- Nessuno, con uno script separato.
- Modificare `build-windows.sh` potrebbe cambiare lo zip di Polaris. La penna vuole una sola cartella in cima
  con `Polaris.exe` (`CLAUDE.md`, «Release e penna USB»).

### 4.6 CI: `.github/workflows/ci.yml`

**In Polaris:**

- Job `test-build` (`:12-55`):
  - test di `core/` (`:26-31`);
  - build (`:36-37`);
  - licenze allineate (`:38-41`);
  - `go vet` in 4 varianti e `go test -race ./...` (`:42-51`);
  - artefatto `STARNET-Polaris-windows-amd64` (`:52-55`).
- Job `windows-smoke` (`:57-1358`):
  - parte dall'artefatto (`:66-69`) e prova `polaris-cli.exe`;
  - prove native con un elenco esplicito di pacchetti e `-run 'Windows$'` (`:1057-1069`);
  - prove a 32 bit (`:1070-1076`);
  - finestra non bloccante (`:1085-1098`);
  - artefatti del collaudo (`:1350-1358`).

**Con Vega nello stesso modulo:**

- `go vet ./...` e `go test -race ./...` comprendono da soli `cmd/vega` e `internal/vega/...`.
- Un test di Vega che fallisce fa fallire il job di Polaris.
- Con un modulo annidato (§5, strada C) `./...` non vede Vega. L'ho provato:
  - `go list ./...` del modulo esterno elenca `esterno/cmd/primo` ed `esterno/internal/saluto`, non
    `esterno/vega` (`prova-annidato/`);
  - in quel caso servono passi propri per Vega.

**Da aggiungere per Vega:**

- In `test-build`:
  - build di Vega (`scripts/build-vega.sh`);
  - controllo delle sue licenze (§6);
  - artefatto `STARNET-Vega-windows-amd64`.
- Un job nuovo `vega-windows` (`needs: test-build`), separato da `windows-smoke`, perché quel job dura già
  15 minuti e i guasti restano distinti. Dentro:
  - `go test ./internal/vega/... -run 'Windows$'`;
  - avvio non bloccante di `Vega.exe` come a `:1085-1098`.
- Vega non ha un exe da console, quindi la CI lo prova con i test Go. Nel vecchio c'era la variabile
  `VEGA_PROVA_UTENTE` (@4667821): probabilmente un aggancio per le prove, ma non so cosa facesse.
- Meglio non usare un workflow separato con filtri `paths:`: chi cambia codice comune (`gui`, `localweb`) deve
  far girare anche le prove dell'altro programma.

**Rischi per Polaris:** la CI dura di più e si guasta insieme a Vega.

### 4.7 Licenze: `scripts/notices.sh` e `THIRD_PARTY_NOTICES.md`

**In Polaris:**

- Intestazione «STARNET Polaris include…» (`notices.sh:14`).
- Moduli Go presi da `GOOS=windows go list -deps … ./cmd/lanterna` (`:19`): contano solo le dipendenze di
  Polaris.
- Licenza di WebView2Loader (`:28-35`).
- Pacchetti npm presi dalla build di Vite di `core/` (`:37-58`).
- Poi OUI, nomi in codice, narrazione e strumenti.
- Controllo nella CI: `scripts/notices.sh` e poi `git diff --exit-code THIRD_PARTY_NOTICES.md`
  (`ci.yml:38-41`).
- Nel file di oggi x/sys è a `THIRD_PARTY_NOTICES.md:449` (v0.30.0) e x/text a `:481` (v0.3.8).

**Effetto di Vega:**

- Il file di Polaris cambia solo se cambiano le dipendenze di `cmd/lanterna`.
- Con la strada A del §5, le righe 449 e 481 diventerebbero v0.38.0 e v0.31.0: va rigenerato nello stesso
  commit, altrimenti la CI fallisce.

**Da aggiungere per Vega:**

- Un file suo, nel pacchetto come `THIRD_PARTY_NOTICES.md`, per esempio `THIRD_PARTY_NOTICES-Vega.md` nel
  repository.
- Si genera con `notices.sh` reso parametrico (programma, intestazione, file di uscita), oppure con uno
  `scripts/notices-vega.sh`.
- Contenuto:
  - i moduli di `./cmd/vega`: go-webview2 con WebView2Loader, go-winloader, x/sys;
  - go-mega (MIT), dicendo che è modificato;
  - x/crypto (BSD), se resta;
  - i font, se si usa la pagina vecchia;
  - i pacchetti npm, se si usa la React.
- Il vecchio LEGGIMI elenca gli stessi componenti (LEGGIMI di Vega 324-331).
- I due font della pagina vecchia (`inter.woff2`, 48.256 byte; `saira.woff2`, 98.912 byte) non coincidono con
  nessun file di Fontsource presente in Polaris: provenienza e versione sono da documentare. In alternativa si
  usano i file di `@fontsource-variable/inter` e `saira` 5.3.0, già nelle notices di Polaris
  (`THIRD_PARTY_NOTICES.md:513` e `:713`).
- Nella CI, un controllo `git diff --exit-code` anche sul secondo file.

**Rischi per Polaris:**

- Rendere parametrico `notices.sh` può cambiare il file di Polaris; il controllo della CI se ne accorge.
- Dopo la modifica, il file di Polaris deve restare identico byte per byte.

### 4.8 winps

**In Polaris:**

- `winps.go`: `Exe` (`:15-20`), `Env` (`:28-37`), `Explain` (`:42-56`).
- `winps_windows.go:16-…`: `Command(ctx, script, extraEnv...)` con `-NoProfile -NonInteractive
  -ExecutionPolicy Bypass` (`:17`) e senza finestra.
- Test: `TestEnvDropsModulePath` (`winps_test.go:14`), `TestExe` (`:32`), `TestExplain` (`:62`).
- Solo libreria standard. Non c'è `Command` fuori da Windows, quindi chi la chiama dev'essere in un file
  `_windows.go`.

**Nel vecchio Vega:** nessuna stringa «powershell» nell'exe: non lo usava.

**Per Vega:** se servirà PowerShell, si importa `lanterna/internal/winps` così com'è. La regola «PowerShell
sempre tramite `winps`» (`CLAUDE.md`) vale anche per Vega.

**Rischi per Polaris:** nessuno.

### 4.9 Permessi di amministratore, proxy e apertura dei link

**`winapi.Elevated`:**

- Su Windows è `windows.GetCurrentProcessToken().IsElevated()` (`windows/internal/winapi/system_windows.go:38`);
  fuori da Windows `false` (`other.go:18`).
- La stessa chiamata è già scritta direttamente in 6 posti:
  - `pcinfo/native_windows.go:185`, `pcinfo/win11_windows.go:52`;
  - `l2disc/capture_windows.go:43`;
  - `sensors/sensors_windows.go:75`;
  - `tools/tools_windows.go:100` e `:134`;
  - `procs/procs_windows.go:95` e `:201`.
- Importare `winapi` porta con sé 6 pacchetti: netsh, scan, probe, winps, ie, wlan (`go list -deps`). Nessuno
  ha una `init()` (cercato con grep), quindi costa solo spazio nell'exe.
- **Per Vega:** la chiamata diretta a x/sys basta.

**Proxy:**

- `winapi.SystemProxy()` (`system_windows.go:169-184`) legge da HKCU `ProxyEnable`, `ProxyServer` e
  `ProxyOverride`, e dà `nil` se c'è solo il PAC. È esattamente la regola del vecchio Vega (LEGGIMI di Vega
  161-163).
- La parte senza registro è `probe.WinProxy(server, override)` (`windows/internal/probe/proxy.go:30`), che
  dipende solo da `internal/scan`.
- **Per Vega** (MEGA passa dal proxy), due modi:
  - importare `winapi`;
  - leggere il registro in Vega e chiamare `probe.WinProxy`.

**Aprire i link quando il programma è amministratore:**

- `tools_windows.go:100-101` e `OpenRouter` (`:127-151`) passano da `explorer`, così il browser non parte come
  amministratore.
- Il vecchio LEGGIMI lo nomina come problema: «tutti i programmi avviati da lì partono come amministratore»
  (LEGGIMI di Vega 224-226); vedi anche `plat_windows.go:515 main.openExternal`.
- Il trucco è in una funzione non esportata del pacchetto `tools`: va estratto in un pacchetto comune o copiato.

**Rischi per Polaris:** nessuno, se Vega chiama x/sys direttamente o importa `winapi`/`probe` senza modificarli.

### 4.10 Test

**In Polaris:**

- `go test -race ./...` su Linux (`ci.yml:51`).
- Le prove native di Windows girano solo per i pacchetti elencati a mano (`ci.yml:1062`).
- Ci sono test per il server (`server_test.go`: `TestGuards` alla riga 110, `TestStaticTypes` alla 158) e per
  `winps`; nessun test per `gui` e `assets`.
- In `core/` ci sono 47 file di vitest. La regola ES2015 di `core/test/engine.test.ts` vale solo per il motore
  in goja, non per la pagina di Vega, che gira in WebView2.

**Da aggiungere per Vega:**

- i test di `internal/vega/...`, con i nomi di quelli nativi che finiscono in `Windows`;
- i test di guardia e token del server di Vega;
- se `gui` diventa parametrica, un test che fissa i valori di Polaris;
- il test del LEGGIMI in ASCII (§4.11);
- se Vega passa dal launcher, un test sullo zip: una sola cartella in cima con `Vega.exe` e senza `Vega.ini`
  (§9).

**Rischi per Polaris:** nello stesso modulo i test di Vega girano nella CI di Polaris.

### 4.11 La regola del LEGGIMI solo ASCII

**In Polaris:**

- La regola è scritta solo in `CLAUDE.md:117`: «`windows/LEGGIMI.txt` solo ASCII (va nel pacchetto): `file
  windows/LEGGIMI.txt` deve dire `ASCII text`».
- Nessun test e nessun passo della CI la controlla. Cercando «LEGGIMI» si trovano solo `ci.yml:973` (il kit),
  `scripts/build-windows.sh:36` e `windows/internal/tools/portable.go:457-466`.
- Oggi la regola è rispettata:
  - `file windows/LEGGIMI.txt` dà «ASCII text», con 0 righe non ASCII e fine riga LF;
  - le lettere accentate sono scritte con l'apostrofo, per esempio «velocita'» (riga 20) e «c'e'» (riga 27).

**Nel vecchio Vega:**

- Il LEGGIMI è «Unicode text, UTF-8 (with BOM) text, with CRLF line terminators», con 72 righe non ASCII
  (accenti, «», …).
- Applicare la regola vuol dire riscrivere gli accenti come in Polaris, oppure decidere un'eccezione. La penna
  ha lo stesso problema con il LEGGIMI del launcher, «da decidere con Giovanni»
  (`penna-starnet:CLAUDE.md:245-246`).

**Da aggiungere:** un test, Go o una riga nella CI, che rifiuti i byte oltre 0x7F nei LEGGIMI di tutti e due i
programmi. Coprirebbe anche Polaris, oggi senza controllo.

**Rischi per Polaris:** nessuno, anzi aggiunge il controllo che manca.

### 4.12 Altro che si può riusare

- **`attachConsole` e `readSecret`** (`windows/cmd/lanterna/console_windows.go:17-28` e `:32-45`) sono nel
  pacchetto `main`, quindi non si importano. Servono solo se Vega avrà una riga di comando.
- **La variabile della versione** (`var version = "dev"`, `main.go:68-69`, impostata con `-X main.version`): lo
  stesso schema va bene per `cmd/vega`.
- **I file del marchio** (`brand/`): la pagina vecchia li usava già identici (§3).

## 5. Le dipendenze nel modulo comune

**Cosa chiede go-mega.**

- Il vecchio Vega usava `github.com/t3rm1n4l/go-mega v0.0.0-20260717075258-c6acd6a5bd04 => ./terze/go-mega`,
  una copia modificata, con `x/crypto v0.45.0` e `x/sys v0.38.0` (`buildinfo-vega.txt`).
- La versione originale (`simula/modcache/github.com/t3rm1n4l/go-mega@…/go.mod`) dichiara `go 1.24.0` e
  `require golang.org/x/crypto v0.45.0`. Importa da x/crypto solo `golang.org/x/crypto/pbkdf2`, in un solo
  punto (`mega.go:23`, usato a `mega.go:625`).
- Nell'exe vecchio, l'unico pacchetto di x/crypto collegato è `pbkdf2` (`out/vega-pacchetti.tsv`).

**Cosa ho provato.** Su copie di `windows/go.mod` e `go.sum`, con la riga `go` abbassata come detto al §1:

| Copia | Cosa ho fatto | Risultato (`go list -m all`) |
|---|---|---|
| `simula/a` | go.mod di Polaris | 22 righe: x/sys v0.30.0, x/text v0.3.8 |
| `simula/b` | `require` di go-mega, senza tidy | compaiono solo go-mega e x/crypto v0.45.0; x/sys e x/text non cambiano |
| `simula/c` | come b, più x/crypto v0.45.0 come requisito esplicito (come farebbe `go mod tidy`) | x/sys **v0.38.0**, x/text **v0.31.0**; nel grafo anche x/net v0.47.0, x/term v0.37.0, x/sync v0.18.0, x/mod v0.29.0, x/tools v0.38.0 |
| `simula/d` | `go get github.com/t3rm1n4l/go-mega@v0.0.0-20260717075258-c6acd6a5bd04` con un pacchetto che lo importa | `go: upgraded golang.org/x/sys v0.30.0 => v0.38.0`, `go: upgraded golang.org/x/text v0.3.8 => v0.31.0` (`simula/d/get.txt`); il go.mod cambia in 3 righe (`diff simula/a/go.mod simula/d/go.mod`) |

**Cosa vuol dire per Polaris.**

- Nell'exe di Polaris entrano x/sys (`windows`, `windows/registry`, `cpu`) e 11 pacchetti di x/text:
  `language`, `cases`, `collate`, `unicode/norm`, `transform` e altri. x/text serve a goja per le operazioni
  sulle stringhe (`GOOS=windows go list -deps ./cmd/lanterna`).
- x/mod e x/tools cambiano solo nel grafo dei moduli: non entrano nell'exe.
- Tutte le versioni nominate sono pubblicate da più di 14 giorni (`proxy/*.info`):

  | Modulo | Pubblicato il |
  |---|---|
  | x/crypto v0.45.0 | 19/11/2025 |
  | x/sys v0.38.0 | 04/11/2025 |
  | go-mega | 17/07/2026 |

  Per x/text v0.31.0 il dato non l'ho scaricato: x/crypto v0.45.0 lo richiede, quindi è precedente al
  19/11/2025.

**Le tre strade.**

| Strada | Come | Pro | Contro |
|---|---|---|---|
| **A. Stesso go.mod, aggiornamento accettato** | Un commit a parte, prima di Vega, che porta x/sys a v0.38.0 e x/text a v0.31.0; CI completa; notices rigenerati | Un solo modulo, un solo go.sum | Cambia l'exe di Polaris: x/text nuovo dentro goja può cambiare ordinamenti e normalizzazioni del rapporto, ma non l'ho provato. Va deciso con Giovanni. `CLAUDE.md` chiede «go.mod e package.json invariati» per l'inventario: Vega è un altro lavoro, ma è comunque un cambiamento di go.mod |
| **B. Stesso go.mod, go-mega senza x/crypto** | La copia modificata di go-mega (che comunque va ricostruita, perché i sorgenti di `./terze/go-mega` sono persi) usa `crypto/pbkdf2` della libreria standard al posto di `golang.org/x/crypto/pbkdf2`; `replace` verso una cartella del repository | Il grafo di Polaris resta quello di oggi, più il solo go-mega (Polaris non lo importa, quindi l'exe di Polaris non cambia); una dipendenza in meno per Vega | Un `replace` locale non è controllato da `go mod verify`; si cambia un sorgente di terzi (MIT: la nota di modifica va tenuta). Le firme sono diverse: x/crypto `Key(password, salt []byte, iter, keyLen int, h func() hash.Hash) []byte` (`pbkdf2.go:42`), libreria standard `Key[Hash hash.Hash](h func() Hash, password string, salt []byte, iter, keyLength int) ([]byte, error)` (`crypto/pbkdf2/pbkdf2.go:40` di go1.24.7). Che diano lo stesso risultato per il login MEGA non l'ho provato: è lo stesso algoritmo (RFC 2898/8018), ma serve un test |
| **C. Modulo annidato** | `windows/vega/go.mod` con `module lanterna/vega`, `require lanterna v0.0.0-…` e `replace lanterna => ../` | Il go.mod di Polaris non cambia; Vega ha le sue versioni (x/sys v0.38.0 solo per Vega); `./...` di Polaris non vede Vega | Due go.mod e due go.sum da tenere allineati; la CI e `notices` vanno fatti girare anche nel modulo annidato; le versioni comuni possono divergere (Vega costruisce `gui` con x/sys v0.38.0, Polaris con v0.30.0) |

**Prova della strada C** (`prova-annidato/`, solo libreria standard, `GOPROXY=off`):

- Il modulo annidato `esterno/vega`, con `replace esterno => ../`, importa `esterno/internal/saluto`: si
  costruisce e il programmino stampa «vega: ciao dal modulo esterno».
- Il modulo esterno non lo elenca in `./...`.
- Un modulo con un altro nome (`altro`) viene rifiutato: «use of internal package esterno/internal/saluto not
  allowed».

Il terzo punto vuol dire anche questo: **un repository separato per il codice di Vega non potrebbe importare i
pacchetti `internal` di Polaris.** Dovrebbe copiarli. In più `lanterna` non è un percorso scaricabile: non ha
un dominio.

## 6. Le licenze di Vega

- Il pacchetto di Vega deve avere il suo `THIRD_PARTY_NOTICES.md`. Non si scrive a mano: si genera, come per
  Polaris (§4.7).
- Componenti attesi:
  - Go e x/sys (BSD);
  - go-webview2 (MIT) con WebView2Loader di Microsoft (testo in `webviewloader/sdk/LICENSE.txt`, come a
    `notices.sh:28-35`);
  - go-winloader (ISC);
  - go-mega (MIT, «Copyright (c) 2019 Sarath Lakshman», dal `LICENSE` della versione originale), indicato come
    modificato;
  - x/crypto (BSD), solo con le strade A o C;
  - i font (OFL 1.1), solo se restano nella pagina;
  - le librerie npm, solo con la pagina React.
- Il vecchio LEGGIMI cita gli stessi componenti e aggiunge che MEGA è un marchio di Mega Limited (LEGGIMI di
  Vega 324-331).
- Va tenuto aggiornato insieme alle dipendenze, con un controllo `git diff --exit-code` nella CI, come per
  Polaris.

## 7. Modifiche alla CI, riassunto

1. In `test-build` (Linux):
   - «Build di Vega» (`scripts/build-vega.sh`);
   - «Licenze di Vega allineate»;
   - artefatto `STARNET-Vega-windows-amd64`.
2. Il job nuovo `vega-windows` (Windows, `needs: test-build`):
   - prove native di `internal/vega/...`;
   - avvio non bloccante di `Vega.exe`;
   - artefatti del collaudo.
3. Con il modulo annidato (strada C), aggiungere anche `go vet` e `go test -race` in `windows/vega`.
4. Non cambiare i passi esistenti di Polaris.

L'elenco dei controlli per la sicurezza e la privacy di Vega (cosa cercare nell'output, come per Polaris a
`ci.yml` nel collaudo su Windows) appartiene al progetto di Vega e non a questo rapporto.

## 8. Costruire e consegnare Vega senza toccare le release di Polaris

**I fatti:**

- Il workflow Release di Polaris:
  - crea il tag `v$VERSION` (`release.yml:106`) e rifiuta un tag che esiste già (`:49`);
  - ha `draft` falso per default (`:18-22`);
  - non usa `--latest` né `--prerelease` (`:106-110`);
  - scrive il `.sha256` con `sha256sum "$name" > "$name.sha256"` (`:80-83`).
- Il launcher della penna:
  - legge `/repos/number959/Lanterna/releases/latest` (`penna-starnet:launcher/src/Github.cs:100`);
  - se non va, legge il rinvio di `github.com/.../releases/latest` (`:122-132`);
  - accetta solo tag `^v?([0-9]{1,6}(?:\.[0-9]{1,6}){1,3})$` (`:22`, `Version` a `:74-79`).
- Cosa succederebbe se una release di Vega diventasse Latest:
  - con un tag `vega-v1.4.0`, `Version` fallisce sia dall'API sia dal rinvio;
  - con un tag `v1.4.0`, la release non contiene `STARNET-Polaris-1.4.0-windows-amd64.zip` e viene `UserError`
    (`:112`);
  - in tutti e due i casi `CheckItem` ripiega sulla riserva 0.13.1 (`Installer.cs:261-295`, `FallbackTarget`
    `:297-310`): niente aggiornamenti di Polaris e, sulle penne nuove, l'installazione della 0.13.1.
- La documentazione di GitHub (`docs-github/releases.md`):
  - 196-199: «`make_latest` … Drafts and prereleases cannot be set as latest. Defaults to `true` for newly
    published releases.»;
  - 378-379: «The latest release is the most recent non-prerelease, non-draft release…»;
  - lo stesso parametro esiste quando si aggiorna una release (568-571), quindi anche pubblicando una bozza
    dall'interfaccia.
- La guida locale di `gh` 2.89.0: `--latest` «Mark this release as "Latest" (default [automatic based on date
  and version]). --latest=false to explicitly NOT set as latest»; `-p, --prerelease`; `-d, --draft`.

**Proposta 1, stesso repository** (`number959/Lanterna`): un workflow a parte, `release-vega.yml`.

- Avvio a mano con `version` (X.Y.Z) e **`draft` vero per default**, al contrario di quello di Polaris.
- Controlli:
  - il formato della versione;
  - la versione in `windows/winres/vega.json`;
  - le note `docs/release/vega-<versione>.md`;
  - che il tag `vega-v<versione>` non esista.
- Build con `scripts/build-vega.sh` e test.
- Pacchetto `STARNET-Vega-<versione>-windows-amd64.zip` e `<zip>.sha256`, nello stesso formato di Polaris: una
  riga di `sha256sum`, nome senza percorso.
- Comando: `gh release create "vega-v$VERSION" "$zip" "$zip.sha256" --target "$GITHUB_SHA" --title "STARNET
  Vega $VERSION" --notes-file note.md --prerelease --latest=false` (più `--draft` se richiesto).
- Dopo, un controllo: `gh api repos/$GITHUB_REPOSITORY/releases/latest --jq .tag_name` deve ancora corrispondere
  a `^v[0-9]+\.[0-9]+\.[0-9]+$`. Se non corrisponde, il workflow fallisce in modo evidente.
- `concurrency: group: release`, lo stesso di `release.yml:27-29`, così le release dei due programmi non si
  sovrappongono.
- Contro:
  - su GitHub le release di Vega compaiono come «Pre-release»;
  - il launcher non le può installare, perché `releases/latest` di questo repository dev'essere Polaris;
  - non ho provato i flag su un repository vero: avrebbe pubblicato una release.

**Proposta 2, repository solo per le release** (per esempio `number959/STARNET-Vega`). Il codice resta in
Lanterna; il workflow pubblica nell'altro repository.

- Pro:
  - lì i tag possono essere `vX.Y.Z` e Latest è Vega;
  - il launcher installerebbe Vega con il tipo di voce «github» che esiste già, senza cambiare il C#
    (`Github.cs` usa `repo`, `asset`, `eseguibile`, `riserva`; validazioni in
    `penna-starnet:launcher/tools/genera_catalogo.py:420-430`).
- Contro:
  - serve un token con permesso di scrittura su quel repository, conservato come segreto, e quindi da
    rinnovare;
  - l'attivazione non l'ho provata;
  - una «sorgente» di release che non contiene i sorgenti.

**Da evitare:**

- tag `v<X.Y.Z>` per Vega: sono di Polaris e il workflow di Polaris rifiuterebbe una versione già presa;
- release di Vega senza prerelease nello stesso repository;
- pubblicare le bozze v0.11.0 e v0.12.0 (avviso già in `CLAUDE.md`).

## 9. Dove mettere Vega sulla penna

**I fatti:**

- Struttura della penna oggi (`penna-starnet:CLAUDE.md:31-39`): `STARNET.exe`, `STARNET\`, `PortableApps\`
  (con `.ventoyignore`), `PortableApps\STARNETPolaris\`, `SalvaDati.iso`, `SalvaDati_<PC>_<data>\`,
  `LEGGIMI.txt`.
- Il launcher elenca le copie con `Directory.GetDirectories(App.Root, "SalvaDati_*")`
  (`penna-starnet:launcher/src/Api.cs:224`), con il nome
  `^SalvaDati_(.+)_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})$` (`:217`) e `Rapporto_SalvaDati.txt` (`:218`).
- Il vecchio Vega scriveva lo stesso formato, per scelta: LEGGIMI di Vega 32-43 e 298-303. Lo confermano le
  stringhe in Vega.exe: «Rapporto_SalvaDati» @4684095, «Verifica_SalvaDati.sha256» @4693896,
  «Elenco_problemi.csv» @4674275, «Caricamento_MEGA.txt» @4677988.
- La destinazione è la penna da cui parte Vega (LEGGIMI di Vega 28). Il vecchio si metteva «sulla penna»
  (12-13), «accanto a SalvaDati.exe» (292-293).
- I programmi della scheda «Programmi» di Vega stanno nella stessa `PortableApps` del launcher (LEGGIMI di Vega
  318).
- Le impostazioni sono in `Vega.ini` accanto al programma (LEGGIMI di Vega 62).
- Il launcher, aggiornando un programma, sposta nella cartella nuova tutto quello che il pacchetto nuovo non
  contiene (`penna-starnet:launcher/src/Installer.cs:892-906`, riga 906). `conserva` (`Github.cs:63-72`) conta
  solo per le cartelle (`Installer.cs:896`).
- La penna sa già di Vega, come lavoro fuori dal repository (`penna-starnet:CLAUDE.md:282-285`).

**Le possibilità:**

| Posto | Pro | Contro |
|---|---|---|
| **`Vega.exe` nella radice**, accanto a `STARNET.exe` (con `Vega.ini`) | Come nel vecchio LEGGIMI; nessuna modifica al launcher; la «penna di partenza» è ovvia | Aggiornamento a mano; la radice si affolla; la struttura in `penna-starnet:CLAUDE.md:31-39` e il LEGGIMI della penna vanno aggiornati |
| **`PortableApps\STARNETVega\`**, installato dal launcher come Polaris | Aggiornamenti con verifica SHA-256 come Polaris; Vega nella vista Programmi; `Vega.ini` resta da solo se lo zip non lo contiene; `PortableApps` ha già `.ventoyignore` | Serve una sorgente che il launcher sa leggere: la proposta 2 del §8, oppure modifiche al C# per scegliere le release con un prefisso del tag (codice e prove nuovi sulla penna, compreso `tests/sicurezza.py`). Il launcher non aggiorna un programma aperto (`Installer.cs:840-842`). La scheda «Programmi» di Vega dovrà ignorare la propria cartella (da verificare nel progetto di Vega) |
| Dentro `STARNET\` | | No: è la cartella del launcher, per interfaccia, catalogo e dati (`penna-starnet:CLAUDE.md:33`) |

**Le copie restano nella radice, con il formato `SalvaDati_*`, dovunque sia Vega.**

- Il launcher le legge da lì.
- Il suo elenco delle ISO salta `SalvaDati_*` in cima (`Api.cs:203-205`).
- Ventoy invece cerca le ISO in tutta la penna, salvo le cartelle con `.ventoyignore`. Il vecchio Vega non
  sembra scriverlo: la stringa non c'è nell'exe. Una copia con dentro delle `.iso` dell'utente potrebbe quindi
  comparire nel menu di Ventoy. È da verificare con chi segue la penna; non è in quest'area.

## 10. La pagina: React di Polaris o pagina recuperata

Le due possibilità, senza decidere.

**La pagina recuperata (dall'`embed.FS` di Vega.exe):**

- **Struttura:** 13 voci a 0x576e98 in .rdata, cioè 3 cartelle e 10 file (`out/embed.txt`): `ui/app.js`
  (106.552 byte), `ui/index.html` (8.273), `ui/style.css` (44.270), `ui/favicon.ico`, 2 font, 4 SVG. In tutto
  352.782 byte.
- **index.html:**
  - 195 righe; schede «Copia dati», «Programmi» e «MEGA»;
  - finestra modale con `role=dialog` e `aria-modal`, avvisi `aria-live`;
  - opzione «Riduci le animazioni» (`index.html:88`, unico attributo `style` in linea);
  - lo script è caricato a riga 193.
- **app.js:**
  - 1740 righe, JavaScript semplice (`'use strict'` a riga 1, poi una funzione freccia che si chiama da sola);
  - nessun framework, nessun `import`, `eval` o `localStorage`;
  - 25 `async`, 32 `await`, 2 `??`, 150 funzioni freccia, 20 attributi `aria-`;
  - chiede al server 26 endpoint `/api/`: state, start, size, settings, retry, reset, problems, open, info,
    elevate, dir, confirm, cancel, bye, apps, apps/web, apps/platform, apps/run, apps/icon, apps/folder,
    mega/login, mega/logout, mega/state, mega/start, mega/cancel, mega/reset;
  - le cartelle su MEGA: `MEGA_ROOT = 'STARNET Vega', MEGA_ROOT_OLD = 'SalvaDati'` (`app.js:1249`).
- **style.css:**
  - 618 righe; un solo tema, scuro (`color-scheme: dark` a riga 57, nessun `prefers-color-scheme`);
  - `@font-face` per Inter e Saira (righe 6 e 13);
  - `:focus-visible` (101) e `prefers-reduced-motion` (614).

| | Pagina recuperata | React di Polaris (`core/`) |
|---|---|---|
| Fedeltà al vecchio Vega | Totale: è la pagina che Giovanni conosce, con testi e flussi | Da riscrivere: 1740 righe di JS, 618 di CSS e 195 di HTML vanno rifatte in React |
| Specifica del server | Già scritta nei fatti: 26 endpoint, intestazione `X-Vega`, `/api/bye` con keepalive (`app.js:1730`) | Da scrivere nuova (`core/src/ui/api.ts` è di Polaris, 825 righe) |
| Temi e contrasto | Un tema solo. La regola «Contrasto WCAG 2.1 AA nei due temi» (`CLAUDE.md`) chiede di aggiungere il tema chiaro | Due temi già fatti (`core/src/ui/theme.ts`, auto/dark/light, 93 righe) con contrasto curato |
| Accessibilità | Basi presenti: `aria-*`, modale, `aria-live`, `:focus-visible`, movimento ridotto | Componenti già accessibili, come `Modale` (`modale.tsx`, 104 righe, autonomo) |
| Test | Nessuno | vitest (47 file in `core/test`) e TypeScript (`npm run typecheck`) |
| Costruzione | Nessuna: i file vanno in `go:embed` così come sono; Vega si costruisce senza Node | Serve una seconda configurazione di Vite, come c'è già per l'anteprima (`core/vite.preview.config.ts:6-19`, `root: 'preview'`, `outDir: '../dist-preview'`), e Node nella build di Vega |
| Dimensione | 345 KiB con i font | React, react-dom e motion: centinaia di KB in più (non misurato) |
| Legami con Polaris | Nessuno | `core/package.json` e il lock in comune: un aggiornamento per Vega cambia la build di Polaris. `brand.tsx` importa `components.tsx` (`brand.tsx:4`), che importa motore e guide (`components.tsx:16-18`): per riusare il logo animato senza portarsi dietro il motore servono modifiche a file di Polaris |
| Licenze | Font di provenienza sconosciuta (§4.7); il resto è di STARNET (nessun codice di terzi visto in `app.js`, non verificato riga per riga) | Pacchetti npm già nelle notices di Polaris; `notices.sh:37-58` legge però solo la build di Polaris, quindi serve un elenco per Vega |
| Sicurezza della pagina | 8 `innerHTML` e 9 attributi `html:` dell'aiuto `el()` (`app.js:11`), tutti con costanti (icone, sigilli, etichette); a `app.js:1310` entra un numero mandato dal server. Rischio basso, ma da tenere sotto controllo | React non inserisce HTML se non lo si chiede |
| Vincolo ES2015 | Non serve: gira in WebView2, non in goja | Non serve per la pagina; resta solo per il motore |

Una via di mezzo, solo per completezza: tenere la pagina recuperata come specifica e riscriverla in JavaScript
semplice, con le variabili di colore dei due temi di Polaris.

## 11. Funzioni del vecchio Vega che Polaris non ha

Vanno scritte nuove, nel codice di Vega. Prove dalla pclntab (`out/vega-funzioni-main.tsv`) e dalle stringhe:

| Funzione | Prova nel vecchio Vega | Cosa c'è in Polaris |
|---|---|---|
| Riavvio come amministratore | `plat_windows.go:552 main.relaunchElevated`; `server.go:471 hElevate`; «runas» @4629229; LEGGIMI di Vega 81 | Niente: Polaris dice solo se è amministratore |
| Lettura delle cartelle di altri utenti | `plat_windows.go:45 main.enablePrivilege`; «SeBackupPrivilege» @4667804 («SeRestorePrivilege» assente); `plat_windows.go:407 profilesDir`; «ProfilesDirectory» @4667838 | Niente |
| PC sveglio durante la copia | `plat_windows.go:618 main.keepAwake`; «SetThreadExecutionState» @4687315. Il nome non compare in nessun file di x/sys v0.38.0, la versione usata da Vega (`buildinfo-vega.txt:10`, stesso h1 di `simula/modcache`): quindi la chiede il codice di Vega (ipotesi forte) | Niente |
| Una sola istanza | `main.go:51 lockPath`, `:55 existingInstance`, `:80 removeOwnLock`, `plat_windows.go:589 focusWindow`. «CreateMutexW» @4653440 è nell'elenco delle funzioni di x/sys (`windows/zsyscall_windows.go:215` della v0.38.0) e non prova un mutex | Niente |
| Token di sessione | `server.go:79 cookieName`; «X-Vega-Token» @4652156; `http://127.0.0.1:%d/?k=%s` @4693871 | Solo Host, Origin, Sec-Fetch-Site (§4.2) |
| Pulizia dei dati di WebView2 | `gui_windows.go:87 cleanupUI`; LEGGIMI di Vega 284 | Polaris tiene i dati in `%LOCALAPPDATA%\STARNET Polaris\WebView2` (`gui_windows.go:33`) |
| Modalità nel browser | `main.go:137 browserMode` | Simile: `gui.Fallback` (`gui_windows.go:58-65`) |
| Impostazioni accanto all'exe e migrazione | «Vega.ini» @4640765, «SalvaDati.ini» @4655463; LEGGIMI di Vega 62 e 294-295 | Polaris non scrive accanto all'exe (solo il kit `strumenti-scaricati`, su richiesta) |
| Avvio dei programmi portatili | `plat_windows.go:527 launchProgram`; LEGGIMI di Vega 224-226 | La «cassetta degli attrezzi» di Polaris è un'altra cosa; il trucco di `explorer` è riusabile (§4.9) |

## 12. Rischi per Polaris, riassunto

| Cambiamento | Cosa può succedere a Polaris | Come evitarlo |
|---|---|---|
| Dipendenze di Vega nello stesso `go.mod` | Cambiano x/sys e x/text dentro `Polaris.exe` (§5) | Strada B o C; con la A, un commit a parte, CI completa e notices rigenerati |
| `gui` parametrica | Titolo, cartella dati o testi di Polaris cambiano senza che la CI se ne accorga (`ci.yml:1085-1098` non blocca) | Involucri con i valori di oggi e un test che li fissa |
| `guard` spostato in un pacchetto comune | Difetto nella sicurezza del server | Spostare anche `TestGuards` e `TestStaticTypes`; codice identico |
| CI comune | Rosso condiviso, durata più lunga | Job separati per Vega; oppure modulo annidato |
| `notices.sh` parametrico | `THIRD_PARTY_NOTICES.md` di Polaris cambia | Il controllo `git diff` della CI lo vede; uscita identica byte per byte |
| `build-windows.sh` modificato | Lo zip di Polaris cambia forma e la penna se ne accorge | Script separato per Vega |
| Release di Vega nello stesso repository | Diventa Latest e la penna non aggiorna più Polaris (§8) | `--prerelease --latest=false`, controllo dopo la pubblicazione, oppure repository delle release separato |
| Tag | Conflitto con `v<X.Y.Z>` di Polaris (`release.yml:49`) | Prefisso `vega-v` |
| `winres.json` | `release.yml:47` legge la versione lì | `vega.json` separato |
| `core/package.json` in comune (solo con la pagina React) | Una dipendenza per Vega cambia l'interfaccia di Polaris | Decidere con Giovanni; oppure cartella separata per la pagina di Vega |

## 13. Cosa non sono riuscito a ricavare

1. **I sorgenti della copia modificata di go-mega** (`./terze/go-mega`, con il file `starnet.go`). Ne restano
   solo le funzioni compilate. L'elenco delle «poche modifiche elencate nei sorgenti» (LEGGIMI di Vega 327-328)
   è perso.
2. **Le opzioni esatte della build vecchia.**
   - `-ldflags` non è registrato per via di `-trimpath`.
   - `-H windowsgui` lo deduco dal sottosistema 2; `-s` da `NumberOfSymbols 0`. Sono deduzioni.
   - Il JSON di go-winres e lo script di build di Vega non ci sono: ne vedo solo il risultato.
3. **La cartella dati di WebView2 del vecchio Vega**, e se la cancellasse davvero (`cleanupUI` esiste; le
   stringhe sono solo vicine).
4. **A cosa servissero `starnet-vega.json`** (@4667719) **e `VEGA_PROVA_UTENTE`** (@4667821).
5. **Come funzionasse l'istanza unica:** file di blocco o altro. Ho solo i nomi delle funzioni.
6. **Le dimensioni della finestra** del vecchio Vega: `windowSize` esiste, i valori no.
7. **Provenienza e versione dei due font** `inter.woff2` e `saira.woff2`: non coincidono con Fontsource 5.3.0
   né con i file della penna, e senza Brotli non ho letto le loro tabelle dei nomi.
8. **`--prerelease --latest=false` su un repository vero:** non provato, perché avrebbe pubblicato una
   release. Ho solo la documentazione di GitHub e la guida di `gh`.
9. **Se x/text v0.31.0 cambia il rapporto di Polaris** (ordinamenti, normalizzazione in goja): servirebbe
   costruire e provare il repository con il go.mod aggiornato, e il repository era in sola lettura.
10. **Se `crypto/pbkdf2` dà per il login MEGA lo stesso risultato di x/crypto:** stesso algoritmo, ma non
    provato. Per le regole del compito potevo usare solo la libreria standard.
11. **La copia del progetto sul PC di Giovanni:** non l'ho guardata. Le righe citate sono quelle della copia
    nel container.
12. **La data di pubblicazione di x/text v0.31.0:** non scaricata. È precedente a x/crypto v0.45.0
    (19/11/2025), che la richiede.
13. **Se `SetThreadExecutionState` fosse chiamata davvero da `keepAwake`:** è molto probabile (nome e stringa),
    ma non ho disassemblato la funzione.
14. **Come si comporta il launcher con una seconda voce «github»** (per esempio Vega in
    `PortableApps\STARNETVega`): le validazioni lo permettono (`genera_catalogo.py:420-430`), ma non l'ho
    provato.

## 14. File di lavoro

Tutti in `/tmp/claude-0/s/562569850086/scratchpad/vega/recupero/polaris/`:

- `buildinfo-vega.txt`, `impronte-input.txt`: dati di build e impronte dei due file di Vega.
- `strumento/` (`go.mod`, `main.go`, `analisi`): il mio lettore di PE, risorse, pclntab e `embed.FS`, con la
  sola libreria standard.
- `out/pe.txt`, `out/risorse.txt`, `out/vega-manifest.xml.txt`, `out/vega-icona-0.ico`: intestazione e risorse
  di Vega.exe.
- `out/vega-funzioni-main.tsv`, `out/vega-pacchetti.tsv`, `out/vega-file-sorgente.txt`: funzioni con file e
  riga, pacchetti e file sorgente dalla pclntab.
- `out/embed.txt`, `out/embed0/`, `out/embed1/`: la tabella di `embed.FS` e i 10 file della pagina, con
  suffisso `.dati`.
- `out/html.txt`, `out/vega-pagina-1.html.txt`: i documenti HTML trovati. Il «documento 0» era una stringa di
  `net/http`: l'ho cancellato. Anche `out/embed2-4` erano falsi positivi (nomi di exe e stringhe di `sync`) e
  li ho cancellati.
- `confronto-polaris/`: le risorse di `Polaris.exe` lette con lo stesso strumento, per il confronto del §3.
- `simula/` (a, b, c, d, `modcache`): la simulazione della scelta delle versioni (§5).
- `prova-annidato/`: la prova del modulo annidato e del divieto sui pacchetti `internal` (§5).
- `proxy/`: metadati dei moduli da proxy.golang.org.
- `docs-github/releases.md`: la pagina REST di GitHub sulle release (§8).
