# STARNET Polaris (repository Lanterna)

Questo file passa il lavoro a Claude Code, che lo legge da solo. Descrive il progetto al 13/12/2026: comandi,
test e dati di GitHub citati qui sono stati verificati quel giorno. Lo stato dell'inventario tecnico è del
20/12/2026: da quel giorno lo sviluppo si fa sul PC di Giovanni, non più in cloud
(`docs/superpowers/plans/2026-12-20-passaggio-al-pc.md`).

**Dove si trova:** repository pubblico `number959/Lanterna`, branch `ccr-9707df92-anhlv0` (il predefinito).
Repository e modulo Go (`lanterna`) tengono il vecchio nome LANterna.

**Il branch `penna-starnet` è un altro progetto:** la penna USB STARNET (SalvaDati e il launcher STARNET.exe).
Ha una storia sua: non va unito agli altri branch. Si apre in una cartella a parte, che ha il suo `CLAUDE.md`:
`git fetch origin penna-starnet && git worktree add ../penna-starnet penna-starnet`.

## Per chi è e come lavorare

### Una cosa alla volta, con il suo sì (regola di Giovanni del 23/12/2026: viene prima di tutte le altre)

1. **Prima di cominciare** scrivi che cosa fai, a che cosa gli serve e quanto tempo ci vuole, attese comprese. Poi aspetta il suo sì. Un'attività è
   una cosa sola, che alla fine lui può vedere o usare.
2. **Appena finita, fermati**: che cosa hai fatto, che cosa può vedere o usare adesso, quanto ci hai messo davvero. Poi chiedi che cosa fare dopo, con
   il tempo di ogni scelta.
3. **Se il tempo stimato sta per finire**, o il lavoro cambia, fermati e dillo prima di andare avanti.
4. **Niente parte da solo**: revisioni, giri di prove in più e correzioni di difetti trovati per strada si propongono, con il loro tempo. Le prove della
   cosa appena fatta fanno parte dell'attività e della sua stima.
5. Vale anche quando dice «vai, fai tutto»: il lavoro si divide in attività, e ci si ferma alla fine di ognuna.

### Il resto

- Il progetto è di Giovanni. Scrive in italiano: risposte, interfacce, messaggi, commenti e documentazione
  vanno in italiano.
- **A ogni consegna vuole vedere e sentire** quello che è cambiato, dal telefono: foto delle pagine, video, musica (25/12/2026).
- **Per tutti i compiti si usa la squadra di IA, tutta** (25/12/2026): in consultazione dal suo PC ChatGPT, Gemini e i modelli locali gemma, qwen e libero (lenti: uno alla volta, richieste corte),
  oltre agli aiutanti di Claude. Le risposte sono pareri da provare; mai dati suoi o dei clienti a ChatGPT e Gemini.
- Non vuole consegne fatte a metà. Prima di dire che una cosa è pronta, provala davvero. Quello che non si è
  potuto provare va detto chiaramente, come fa `docs/VERIFICHE.md`.
- Ogni versione: ricerca, costruzione, revisione indipendente, verifiche (Wine e CI su Windows),
  documentazione, pacchetto con impronta SHA-256 (`docs/PIANO.md`).
- Il marchio è STARNET: non inventarne altri. I master sono in `brand/` e non si ricopiano a mano.
- Niente norme o conformità nell'inventario tecnico (spec §3; ricerca sulle norme tolta nel commit `20af601`).
  Le guide su NIS2 e GDPR (`privacy-normativa-sanita`, richiesta da `core/test/guides.test.ts`) restano: chiedi
  a Giovanni prima di toglierle.

## Cos'è

STARNET Polaris è l'app di diagnostica di PC e rete di Giovanni, per Windows 10 e 11 a 64 bit. Lo stesso
programma fa da finestra (`Polaris.exe`, con WebView2) e da riga di comando (`polaris-cli.exe report`, `serve`,
`bench`, `speedtest`, `win11` e altri). L'interfaccia è servita su `127.0.0.1`: la finestra usa sempre la porta 28737
(28738 da amministratore), perché `localStorage` è diviso per porta, e una libera se è occupata; `serve`
usa la 8737 se manca `--port`. I dati restano sul PC, salvo il test di velocità con M-Lab e
il caricamento di una copia su MEGA, che sceglie l'utente.

Dal 25/12/2026 c'è anche **l'app per Android** (`docs/ANDROID.md`): la stessa pagina e lo stesso agente Go, avviato come processo da un guscio Java. Ha dieci pagine: al posto
di Computer c'è «Telefono» (spazio, batteria, prestazioni, sistema; 27/12/2026), e mancano Inventario e Trasferimento, che leggono Windows.

Dal 26/12/2026 c'è **l'app per lo schermo Waveshare** da 3,5 pollici (`docs/WAVESHARE.md`): un programma a parte, in C, che si tiene in mano e ascolta il Wi-Fi senza
trasmettere. Mai provata sulla scheda, che arriva verso il 27/1/2027.

Principio (`docs/ARCHITETTURA.md`): **le sonde misurano, il nucleo interpreta.** L'agente Go (`windows/`)
raccoglie solo dati grezzi in uno **Scan**; il motore TypeScript (`core/src/engine`) li spiega. L'exe esegue con
goja lo stesso `engine.js`, quindi il rapporto da riga di comando è uguale a quello dell'interfaccia.

- Contratto: `windows/internal/scan/scan.go` e `core/src/engine/types.ts`. Nomi JSON identici, schema 1 da
  tutti e due i lati. Nessun test li confronta: si cambiano insieme, a mano.
- Ogni campo è facoltativo: se una sonda non misura, scrive il motivo in `errors` e il motore mostra «non
  misurato».

## Cartelle

| Cartella | Contenuto |
|---|---|
| `windows/cmd/lanterna/` | main dell'agente: finestra e comandi |
| `windows/telefono/` | main dell'agente per Android: parla con il guscio a righe JSON |
| `windows/internal/` | `rete` (da qui passa ogni connessione: sul telefono la lega al Wi-Fi), `collect` (Scan), `engine` (goja), `server`, `gui`, `tools` (cassetta), sonde di rete (`probe`, `wlan`, `netdisc`, `snmp`...), `diretta` (il Wi-Fi letto ogni secondo) e del PC (`pcinfo`, `procs`, `autoruns`, `bench`, `win11`...), `storico` (i giudizi delle analisi già fatte) |
| `windows/internal/trasferimento/` | «Trasferimento dati»: `formato` (nomi, rapporto e impronte delle copie SalvaDati), `sistema` (chiamate a Windows), `copia` (albero, analisi, motore, rapporti), `ritorno` (lettura di una copia, piano, scrittura sul PC nuovo), `mega` (accesso, rete, caricamento e rapporto) |
| `windows/third_party/go-mega/` | copia di go-mega con le modifiche di STARNET, segnate `// STARNET` ed elencate in `starnet.go`; `replace` in `go.mod` |
| `android/` | guscio dell'app Android: Java 11, senza AndroidX, una finestra con la pagina |
| `waveshare/` | app per lo schermo Waveshare (ESP32-C5): `nucleo/` (tutta l'app in C11, senza ESP-IDF), `main/` (la scheda), `pagina/` (lo stesso nucleo nel browser), `prove/`, `caratteri/` |
| `windows/winres/` | icona e `winres.json` (manifest e versione) |
| `core/src/engine/` | motore senza DOM; `global.ts` è l'ingresso per goja; `telefono.ts` giudica il telefono (`scan.phone`), `pc.ts` il computer (`scan.pc`) |
| `core/src/ui/` | interfaccia React |
| `core/src/ui/cielo/` | la prima schermata di ogni pagina: costellazioni, stelle, disegni dentro le stelle, parole semplici, quali schede stanno in quale stella |
| `core/src/ui/disegni/` | i disegni in cima alle sezioni: `tela.ts` gli attrezzi, `disegno.tsx` il componente, `router.tsx` i nove di «Router e sicurezza» |
| `core/prove/cielo.cjs` | prove e foto della pagina vera in Chromium, con un agente finto (servono `npm run build` e Playwright) |
| `core/src/guides/` | guide; `percorsi.ts` le quattro strade di lettura, `cerca.ts` la ricerca con parole proprie; `narrazione/` ha i 147 `.ogg` delle videoguide |
| `core/src/ui/audio/` | musica dell'apertura e suoni: quattro `.ogg` e `indice.ts`, scritti da `scripts/musica/genera.py` |
| `core/src/demo/` | scansioni dimostrative (Casa, Clinica) |
| `scripts/` | `build-windows.sh`, `build-android.sh` e `android/` (APK senza l'SDK di Google, prove del guscio), `strumenti.sh` (programmi inclusi), `notices.sh` (licenze), `brand.mjs`, `narrazione/`, `musica/` (ricava musica e suoni da «Artemis», anche l'accensione dello schermo Waveshare) |
| `docs/` | `ARCHITETTURA`, `VERIFICHE`, `PIANO`, `release/` (note), `superpowers/specs/` (inventario), `ANDROID` (l'app), `WAVESHARE` (l'app per lo schermo), `ESP32` (la sonda fissa: solo progetto) |
| `brand/` | master del marchio, copiati senza modifiche dal pacchetto ufficiale |

Tutto quello che la build produce è in `.gitignore`.

## Costruire e provare

Servono Node.js 20+ (CI e release usano il 22) e Go 1.27.2, scritto in `windows/go.mod`: un Go più vecchio
passa da solo alla 1.27.2 (`GOTOOLCHAIN=auto`). Per i programmi inclusi servono `curl` e `unzip`, o Python 3.

**Prima `npm run build`, poi `go test`:** il test del motore in goja legge `core/dist-engine/engine.js` e, se
manca, si salta da solo.

Provati il 23/12/2026 su Linux, tutti riusciti:

| Comando | Esito |
|---|---|
| `cd core && npm ci` | 113 pacchetti |
| `npm run typecheck` | ok |
| `npm test` | 79 file, 1660 test (27/12) |
| `npm run build` | `dist/` e `dist-engine/engine.js` (Vite avvisa per il blocco da 2,5 MB) |
| `cd windows && go mod verify` | all modules verified |
| `go vet ./...`, poi con `GOOS=windows` e `GOARCH` amd64, arm64 e 386 | ok (le 4 varianti della CI, più `GOOS=android GOARCH=arm64`) |
| `go test -race ./...` | 45 pacchetti ok, 3 senza test, nessuno saltato |
| `VERSION=0.14.0 STRUMENTI=no scripts/build-windows.sh` | `build/STARNET-Polaris/` e lo zip, senza `strumenti/` |
| `scripts/notices.sh` | 31 componenti, file identico |
| `scripts/build-android.sh` (Linux, JDK 17+) | `build/STARNET-Polaris-<versione>-android-prova.apk` e `.sha256` |
| `scripts/android/prove.sh` (JDK 21) | 125 prove del guscio in Robolectric (27/12) |
| `waveshare/prove/prova.sh` (gcc) | otto gruppi di prove del nucleo, con i controlli sulla memoria (26/12) |
| `waveshare/pagina/monta.sh` (clang) | `build/waveshare-pagina/prova-waveshare.html`, un file solo |
| `scripts/build-waveshare.sh` (ESP-IDF 5.5.4) | `build/STARNET-Polaris-Waveshare-<versione>.bin`, `.sha256` e licenze |

- `scripts/build-windows.sh`: build di `core/`, risorse con go-winres, `Polaris.exe` (GUI) e `polaris-cli.exe`
  (console), programmi inclusi, zip. Versione: `VERSION`, altrimenti `0.14.0+<commit>`. `STRUMENTI=no` salta i
  programmi inclusi (CrystalDiskInfo, CrystalDiskMark, BlueScreenView, UsbTreeView), che
  `scripts/strumenti.sh` scarica e verifica con SHA-256.
- I test con `//go:build windows` girano solo su Windows (li prova la CI); gli `.exe` anche sotto Wine, senza
  WebView2 (`docs/VERIFICHE.md` §3).
- `npm run dev` apre l'interfaccia con dati dimostrativi su `http://localhost:5173`.

**CI** (`ci.yml`: push, pull request o a mano). «Test e build (Linux)» rifà i comandi della tabella (non
`go mod verify`) e carica il pacchetto, con i programmi inclusi, come artefatto. «Collaudo su Windows reale»
gira su una macchina virtuale di GitHub (Windows Server 2025, senza Wi-Fi), non su un PC: prova
`polaris-cli.exe`, i test nativi, quelli a 32 bit, la privacy dell'output e, per ultime e non bloccanti, tre prove dure di Defender (firme tolte, già occupato, senza Internet). Dura 1,5 minuti su Linux, 15 su
Windows. «APK Android (prova)» costruisce l'APK con una chiave usa e getta e prova il guscio. `waveshare.yml` («App Waveshare (prova)») parte solo se cambia
`waveshare/`: prove, pagina e programma per la scheda con l'ESP-IDF ufficiale.

## Regole del codice

- **Motore in ES2015.** `build:engine` ne fa con esbuild un IIFE ES2015 per goja; `core/test/engine.test.ts`
  vieta nel bundle `async`/`await`, `??`, `?.` e `toLocaleString`, poi lo esegue. Nei sorgenti `??` e `?.`
  vanno bene (esbuild li trasforma); `Intl`, lookbehind nelle regex e operazioni sui bit oltre 31 bit no;
  `indexOf` al posto di `includes`. L'interfaccia è compilata per es2020.
- **Privacy del rapporto.** `Cleaner` (`windows/internal/pcinfo/privacy.go`) toglie profili, SID, e-mail, IP
  pubblici e nome utente da percorsi e righe di comando. Mai la riga di comando dei processi. Niente numeri di
  serie nello script CIM `PSScript` (`pcinfo.go`): niente EDID, `WmiMonitorID`, `SerialNumber`. Il documento
  stampabile maschera MAC e IP pubblici. La CI su Windows cerca nell'output nome utente, SID completi e ID dei
  dispositivi. «Trasferimento dati» ha un'eccezione, come l'inventario tecnico: nomi utente e percorsi stanno solo nei
  file dentro la cartella della copia, in `Dati dal PC vecchio` e nelle API della pagina (`/api/trasferimento*`, con la
  chiave della finestra); mai in `s.last`, `/api/scan`, nei rapporti, nel documento stampabile o in localStorage. Lo stesso vale per i percorsi del
  «Controllo virus», che stanno solo in memoria e in `/api/defender`, con la chiave. In `storico.json` (la striscia del tempo) stanno solo giudizi,
  numeri con la loro unità e una lista chiusa di parole; le stelle di Inventario e Trasferimento non ci vanno mai.
- **Sola lettura, tranne la pagina «Trasferimento dati».** Lì la copia parte solo quando il tecnico la avvia e scrive solo
  sull'unità scelta, in una cartella `SalvaDati_*`; il PC da copiare si apre solo in lettura (`GENERIC_READ`). Il ritorno
  parte solo con «Avvia il ritorno» e scrive nelle cartelle dell'utente senza mai sostituire, spostare o cancellare un file:
  ogni file nasce con `sistema.RinominaSenzaSostituire`, mai con `os.Rename`, che sostituisce. Il «Controllo virus» passa a Defender sempre
  `-DisableRemediation`: dice che cosa trova e non tocca i file; prima gli fa aggiornare le firme (con loro può arrivare anche il motore), l'unica cosa che cambia sul PC. Ovunque: API di Windows
  documentate, nessun driver in kernel. La cartella del programma resta portatile: i dati vanno in
  `%LOCALAPPDATA%\STARNET Polaris`; accanto all'exe va solo il kit `strumenti-scaricati`, su richiesta.
- **Rete e sistema.** Inventario e verifiche solo su richiesta e con conferma, verso indirizzi privati, senza
  scansioni di porte; le misure contattano anche resolver pubblici e `generate_204` (`README.md`, «Privacy e sicurezza»), e il «Controllo virus» `wdcp.microsoft.com`.
  MEGA si contatta solo dalla scheda MEGA, dopo l'accesso fatto dall'utente: `g.api.mega.co.nz` e i server che indica. La
  password non si scrive mai, nemmeno in errori e registri, e nessun test usa la rete vera di MEGA.
  PowerShell sempre tramite `winps`. I tempi brevi (ping, connessioni, risposte) si misurano con `cronometro.Parte()`, mai con
  `time.Since`, che su Windows va avanti a scatti.
- **Indirizzi dati a Windows.** `uintptr(unsafe.Pointer(&x))` si scrive solo negli argomenti della chiamata, mai in una variabile; una funzione nostra che inoltra
  `...uintptr` vuole `//go:uintptrescapes`. Se no Go sposta o libera la memoria mentre Windows la usa. go-webview2 non lo rispetta: per questo `gui.crea` ferma la
  pulizia della memoria finché la finestra non c'è (`TestMemoriaWindows`, `TestCallWindows`). Se Windows scrive in un buffer indirizzi che puntano al buffer
  stesso, si leggono tutti insieme in variabili puntatore, prima di ogni altra chiamata. Questi errori sono rari: `GODEBUG=efence=1 GOGC=1` fa cadere subito quelli sullo stack.
- **App Android.** Ogni frase del motore e delle pagine deve valere anche sul telefono: `qui(scan)` o `QUI` («PC» o «telefono»), spiegazioni diverse in `kb/telefono.ts`; i test
  `telefono-*.test.ts` cercano le parole sbagliate. Una cosa non letta (permesso, soli dati mobili, VPN) si dice «non misurata», mai «bene». Mai MAC, nomi delle reti o indirizzi nei registri.
  L'SDK di Google chiede di accettare una licenza: la decide Giovanni, intanto non serve. `CHIAVE_PROVA=<file>` tiene la stessa chiave fra una prova e l'altra; la chiave vera nasce una
  volta sola sul PC di Giovanni e non entra mai nel repository.
- **Disegni delle sezioni.** Un disegno per sezione, una funzione pura `quadro…` che dà `frase` (come si legge), `detto` (le stesse cose a parole, per chi ascolta) e `dipingi`. I colori sono i giudizi del motore, gli
  stessi della scheda; una cosa non letta è un anello punteggiato, mai una stella buona; niente nomi di file, percorsi o minacce. `core/test/disegni.test.ts` controlla parole, sovrapposizioni e casi strani.
- **Schermo Waveshare.** La radio ascolta e basta: `waveshare/prove/solo_ascolto.sh` ferma tutto se compare una funzione che trasmette. Solo trame di gestione, degli ordini di
  disconnessione solo il conto; mai nomi di reti o indirizzi sulla seriale, niente salvato. Il nucleo non usa virgola mobile né memoria dinamica. Soglie, parole e regole sui canali sono
  quelle di Polaris: le lega `core/test/waveshare.test.ts`. Un valore non misurato si dice «non misurato», e le frasi dicono solo quello che si è misurato. Ogni pagina che misura ha il suo «?»: se cambia
  la pagina, cambia la sua spiegazione (`SPIEGA` in `app.c`). All'accensione suona «Artemis»: `musica.c` lo scrive `scripts/musica/scheda.py`, e il credito resta nell'apertura.
- **Dipendenze e licenze.** Solo versioni pubblicate da almeno 14 giorni, anche per i programmi inclusi.
  `THIRD_PARTY_NOTICES.md` non si scrive a mano: si aggiorna `scripts/notices.sh` e si rigenera (la CI fallisce
  se non è allineato). Per l'inventario `go.mod` e `package.json` restano invariati.
- **`windows/LEGGIMI.txt` solo ASCII** (va nel pacchetto): `file windows/LEGGIMI.txt` deve dire `ASCII text`.
- **`core/src/guides/video.ts`:** ogni frase ha la sua registrazione Ogg Opus (nome `sha1(chiave|testo)`,
  niente orfani, meno di 6 MB in tutto). Non cambiare una frase senza rifare l'audio con
  `scripts/narrazione/genera.py`: `core/test/narrazione.test.ts` lo controlla.
- **Cassetta degli attrezzi coerente in tre posti:** `core/src/tools.ts`, `windows/internal/tools` e
  `scripts/strumenti.sh` (più i crediti in `scripts/notices.sh`): lo verificano i test Go di `internal/tools`.
  Si controllano i programmi inclusi solo con l'impronta SHA-256 scritta nell'agente, quelli scaricati con la
  firma Authenticode (al download e a ogni avvio) e l'impronta dell'archivio delle versioni fissate.
- **Testi e accessibilità.** Rapporto di testo con righe di 90 caratteri al massimo; CSV con `;`, virgola
  decimale e BOM; ogni metrica spiegata in una guida; nei passi i nomi italiani di menu e pulsanti di
  Windows. Contrasto WCAG 2.1 AA nei due temi, gravità con icona e testo (mai solo il colore), movimento
  ridotto, niente framework CSS.

## Release e penna USB

1. Porta la versione nuova in `core/package.json` (e nel lock), `windows/winres/winres.json`,
   `scripts/build-windows.sh:11` e `core/preview/main.tsx:59`. `ENGINE_VERSION` del motore (oggi 1.8.0) ha una
   numerazione sua. Rileggi sul sito Microsoft le date di supporto in `core/src/engine/pc.ts`: scadono in silenzio.
2. Scrivi `docs/release/<versione>.md` (sezioni Novità, Come si usa, Verifiche, Da sapere) e la sezione della
   versione in `docs/VERIFICHE.md`.
3. Aspetta la CI verde sul commit. Il workflow Release non la controlla e prova meno: niente `-race`, 2 `go vet`
   su 4, niente licenze, niente collaudo su Windows.
4. Lancia a mano il workflow Release con `version` = `X.Y.Z` e **`draft` = true**: il default è false e pubblica
   subito. La pubblicazione la decide STARNET (`docs/PIANO.md:16-17`).

Il workflow rifiuta note mancanti, tag già esistenti e versioni diverse in `core/package.json` o `winres.json`.
Produce `STARNET-Polaris-<versione>-windows-amd64.zip` (solo amd64: cartella `STARNET-Polaris/` con i due exe,
`LEGGIMI.txt`, `THIRD_PARTY_NOTICES.md` e `strumenti/`) e `<zip>.sha256`. Una bozza mai pubblicata della stessa
versione viene sostituita; una pubblicata non si tocca.

**La penna USB.** Il launcher STARNET.exe (branch `penna-starnet`) installa e aggiorna Polaris dalle release in
`PortableApps\STARNETPolaris`; il 13/12/2026 le sue attese coincidono con la v0.13.1. Per non romperlo:

- Il repository resta pubblico e con questo nome: il launcher legge `releases/latest` senza token, dall'API o
  dal rinvio della pagina.
- Tag `v<X.Y.Z>`, solo numeri: niente `-rc1` o `-beta`. Nome del pacchetto invariato, architettura compresa:
  se cambia, va aggiornato `asset` in `launcher/tools/genera_catalogo.py` sul branch della penna.
- Sempre il `.sha256`: una riga di `sha256sum`, nome senza percorso, uguale al `digest` di GitHub. La penna si
  ferma se l'impronta non è valida, se il nome è di un altro file o ha un percorso, o se non coincide col
  `digest`; senza `.sha256` usa il solo `digest`.
- Nello zip una sola cartella in cima, con `Polaris.exe` con questo nome. Niente cartelle `App` o
  `strumenti-scaricati` nel pacchetto. Non pubblicare un pacchetto fatto con `STRUMENTI=no`: i file tolti
  restano sulla penna dopo l'aggiornamento.
- Il launcher conserva `strumenti-scaricati` negli aggiornamenti. Se Polaris salva altro accanto all'exe, o la
  cartella cambia nome, va aggiornato `conserva` nel catalogo della penna.
- Le penne vedono solo la release segnata Latest e propongono qualunque versione diversa da quella installata,
  anche più vecchia: Latest deve essere sempre la più alta. Una correzione di una versione vecchia va pubblicata
  a mano con `--latest=false` (il workflow non lo prevede; non provato). Non pubblicare le bozze v0.11.0 e
  v0.12.0: secondo la documentazione dell'API diventerebbero Latest.
- L'APK va nella stessa release dello zip, mai in una sua: se una release con il solo APK diventa Latest, la penna non trova più Polaris. Un APK con la chiave di prova non si pubblica.
- Non cancellare né sostituire la release v0.13.1 e i suoi due file: sono la riserva del catalogo della penna.
- Polaris non si aggiorna da solo; se un giorno lo farà, dalla penna non deve sostituire i propri file, o deve
  aggiornare anche `App\AppInfo\appinfo.ini`.
- Dopo una release nuova si aggiorna anche la penna, sul suo branch: `riserva` del catalogo, il suo
  `CLAUDE.md`, il test `percorso_polaris.py`; e le icone, se cambia `windows/winres/icon.ico`.

**SalvaDati** (branch `penna-starnet`) è `SalvaDati.iso` nel menu di Ventoy della penna: copia in sola lettura
le cartelle degli utenti di Windows, anche con BitLocker.

## Stato e cose da verificare

- **Release:** l'ultima pubblicata è la v0.13.1 (12/11/2026, commit `98147a0`). v0.11.0 e v0.12.0 sono
  bozze, senza tag.
- **0.14.0 in bozza dal 25/12/2026** (`docs/release/0.14.0.md`, `docs/VERIFICHE.md` §26): la pubblica Giovanni. Una build fatta dal repository si presenta come
  `0.14.0+<commit>`.
- **Piano** (`docs/PIANO.md`): 0.15.0 rete, 0.16.0 tecnici e strutture, 0.17.0 inglese, poi la sonda ESP32 (l'app Android e quella per lo schermo Waveshare sono arrivate prima, il 25 e il 26/12/2026).
  Decisioni aperte di STARNET: privacy e contributo per M-Lab, licenza (se Polaris si vende, BlueScreenView
  esce dal pacchetto), uscita dall'Italia.
- **Inventario tecnico:** spec e mockup (12-13/12/2026) in `docs/superpowers/specs/`, versione 3.
  Giovanni l'ha approvata il 13/12/2026 con una modifica: il nome utente si legge in automatico.
  Prima consegna fatta: istruzioni in `docs/superpowers/plans/2026-12-13-inventario-prima-consegna.md`, codice
  in `windows/internal/asset`, `windows/internal/inventario`, `windows/internal/server/inventario.go` e
  `core/src/ui/inventario.tsx` (l'«Inventario della sottorete» è altro). Seconda consegna in corso: progetto e
  piano del 17/12/2026 in `docs/superpowers/` (`2026-12-17-inventario-seconda-consegna`); Giovanni ha approvato
  il funzionamento e scelto una cartella per struttura. Il 20/12/2026 erano fatti tutti i compiti 1-17 (commit
  85604d9) e tutti rivisti: le correzioni della revisione dei 7-17 sono arrivate in due giri, ciascuno con una
  verifica indipendente (ultimo commit di codice 9caf651). Mai provati su un PC vero e con WebView2. I punti
  cambiati nella spec approvata sono segnati «[revisione, 20/12]» e Giovanni non li ha ancora letti. Il flusso
  sta nell'interfaccia di Polaris; la sua eccezione di privacy (nomi utente nei percorsi, seriali in una
  sezione `asset` separata) vale solo lì.
- **Trasferimento dati** (il vecchio STARNET Vega dentro Polaris): progetto approvato da Giovanni il 21/12/2026 e piano in
  `docs/superpowers/` (`2026-12-21-trasferimento-dati`, compiti 1-28; recupero di Vega in `specs/2026-12-21-vega-recupero/`). Al
  22/12/2026 sono fatti e rivisti la copia dal PC vecchio (compiti 1-14), il ritorno sul PC nuovo (16-22) e MEGA (23-28).
  Il ritorno, la chiusura e le schede sono provati anche sul PC di Giovanni, senza penna. Mancano la copia vera su una penna
  (compito 15) e un account MEGA vero, dove accede solo Giovanni. Provato e non provato: `docs/VERIFICHE.md` §19. I punti cambiati nel progetto approvato sono segnati «[revisione, 22/12]»
  e Giovanni non li ha ancora letti.
- **Apertura:** `core/src/ui/apertura/`, `docs/VERIFICHE.md` §20. Dal 23/12/2026 i componenti del PC sono piccole stelle che girano tra loro e formano la
  stella di Polaris, come ha chiesto Giovanni. La musica è «Artemis» di Scott Buckley, scelta da lui: CC BY 4.0, il credito va sempre mostrato
  (`THIRD_PARTY_NOTICES.md` e «Altro» nell'app) e il brano intero non sta nel repository. Anche i suoni vengono da lì. Provata nella finestra vera sul PC
  di Giovanni il 23/12/2026 (§23); la musica è misurata, non ascoltata.
- **Interfaccia nuova:** un solo disegno per tutta Polaris, la stella STARNET ferma e una costellazione per pagina, sempre con quattro stelle.
  Approvato da Giovanni il 22/12/2026; dal 23/12/2026 è dentro Polaris (`core/src/ui/cielo/`, `docs/VERIFICHE.md` §21, piano
  `2026-12-22-disegno-unico`). Le differenze dall'anteprima sono segnate «[scelta di Claude]» nel progetto e Giovanni non le ha ancora lette. Tutto
  quello che si aggiunge segue quel disegno: polvere di stelle, niente riquadri, ombre, esagoni o coni. Provata nella finestra vera sul PC di Giovanni
  il 23/12/2026 (§23): tutte le pagine e tutte le stelle.
- **Wi-Fi in diretta** (quello che Giovanni chiama «modalità monitor»): prima consegna fatta il 23/12/2026 (piano `2026-12-23-wifi-in-diretta`,
  `docs/VERIFICHE.md` §22). Con la pagina Wi-Fi aperta le quattro stelle seguono la scheda del PC. Motore in `core/src/engine/diretta.ts`, che non deve
  finire in `engine.js`; tipi gemelli `diretta.Lettura` in Go e `LetturaWifi` in TypeScript, da cambiare insieme. Le letture non vanno mai nello Scan, nei
  rapporti, in `storico.json` o in localStorage, e Polaris non trasmette niente di suo. Il progetto non è ancora stato letto da Giovanni; mai provato con una
  scheda vera collegata e con la posizione accesa. Revisione indipendente fatta: 25 difetti, corretti (punti segnati «[revisione, 23/12]» nel progetto). Seconda consegna: il sensore
  ESP32-C5 collegato a Polaris, con un piano suo.
- **La v0.13.1 pubblicata può aprirsi con la finestra vuota, o chiudersi da sola**: a volte, non sempre (`docs/VERIFICHE.md` §23). Corretto il 23/12/2026 nelle
  versioni di sviluppo; una versione corretta da pubblicare la decide Giovanni.
- **Chiesti da Giovanni il 25/12/2026, in quest'ordine:** inventario più comodo (PC salvati oggi, postazioni con lo stesso nome, avviso prima di chiudere con nomi non salvati), fatto il 25/12
  (`docs/VERIFICHE.md` §27); app Android con scansione degli IP, diagramma di rete, guida, segnale, copertura e velocità del Wi-Fi, consegnata il
  25/12 come versione di prova e mai provata su un telefono (`docs/ANDROID.md`, `docs/VERIFICHE.md` §28; contratti in `docs/superpowers/specs/2026-12-25-app-android-design.md`); guida completa su reti, PC e informatica, sul PC e sul telefono: pagina nuova e capitolo sulle basi fatti il 26/12
  (`docs/VERIFICHE.md` §29), gli altri capitoli del piano si propongono uno alla volta; programma per la scheda Waveshare ESP32-C5-Touch-LCD-3.5, che ha ordinato: costruito il 26/12 e provato solo con un'aria inventata (`docs/WAVESHARE.md`, `docs/VERIFICHE.md` §30; il disegno è quello delle proposte 1-5, scelte da lui), con le spiegazioni e la musica all'accensione chieste lo stesso giorno (§31); tester dei cavi: progetto fatto il 26/12 (`docs/superpowers/specs/2026-12-26-tester-cavi-design.md`), niente costruito, che cosa comprare lo decide lui; «Controllo virus» sul PC con Microsoft Defender, fatto il 26/12 (`docs/VERIFICHE.md` §32), che dal 27/12 prima aggiorna Defender e dice quando riconosce meno minacce (§34); pagina «Telefono» su Android, fatta il 27/12 e mai provata su un telefono (`docs/VERIFICHE.md` §33); un disegno per ognuna delle 44 sezioni: anteprime viste il 27/12, dentro Polaris i nove di «Router e sicurezza» (§35), le altre pagine una alla volta con il suo sì; prova vera del trasferimento con una penna.
  Le ricerche di fattibilità sono in `docs/superpowers/specs/2026-12-25-ricerche/`: si parte da lì.
- **Aggiornamenti automatici di Polaris da GitHub:** chiesti da Giovanni in chat e messi in pausa; la
  funzione non c'è. In che versione: da decidere con lui (`docs/PIANO.md:18` dà alla 0.14.0 altro).
- **Mai provato** (`docs/VERIFICHE.md` §5, «Da sapere» delle note): hardware e reti vere, un Windows in
  italiano (voce Elsa), M-Lab vero (per scelta), l'ascolto completo della narrazione 0.13.1, lo zip 0.13.0
  avviato su un PC.
- **Il 13/12/2026** sono riusciti anche `scripts/strumenti.sh`, `npm run dev` e la build arm64; non provati
  l'avvio degli `.exe` e Node 20.
- **Documenti indietro:** `docs/ALTERNATIVE-OPEN-SOURCE.md` usa la vecchia numerazione delle versioni.
- **IP pubblico:** quello dichiarato dal router via UPnP resta nel rapporto di testo e nel JSON
  (`analyze.ts:1264`); lo maschera solo il documento stampabile.
