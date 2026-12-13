# Penna USB STARNET: SalvaDati, STARNET Launcher, STARNET Polaris

Questo file passa il lavoro a Claude Code. Raccoglie quello che è stato fatto in una chat su claude.ai fino al
17 novembre 2026, con una verifica di Polaris su GitHub del 13 dicembre 2026. Claude Code lo legge da solo
quando si apre questa cartella.

**Dove si trova:** nel branch `penna-starnet` del repository `number959/Lanterna`. È un branch con una storia
sua, separata da Polaris: non va unito agli altri branch. Per lavorarci senza toccare Polaris:
`git fetch origin penna-starnet && git worktree add ../penna-starnet penna-starnet`. Il repository è pubblico.

## Per chi è e come lavorare

- Il progetto è di Giovanni, che fa l'informatico. Scrive in italiano: risposte, interfacce, messaggi e
  documentazione vanno in italiano.
- Non vuole consegne fatte a metà. Prima di dire che una cosa è pronta, provala: test automatici, screenshot
  dell'interfaccia, file aperti davvero. Se qualcosa non si è potuto provare, dillo chiaramente.
- Il marchio è STARNET e viene dal suo software STARNET Polaris. Non inventarne un altro.

## Cos'è

È una penna USB con Ventoy che serve per intervenire sui PC. Contiene:

1. **SalvaDati.iso**, un sistema avviabile che copia sulla penna le cartelle degli utenti di Windows.
2. **STARNET.exe**, un launcher per Windows. Installa e aggiorna 30 programmi portatili di PortableApps.com e
   STARNET Polaris, li avvia con una scheda in italiano, elenca le ISO avviabili e le copie fatte con SalvaDati.
3. **STARNET Polaris**, l'app di diagnostica di PC e rete di Giovanni. È nel repository GitHub
   `number959/Lanterna` e non è in questo archivio: il launcher la scarica dalle release.

Come è organizzata la penna (vedi anche `launcher/pkg/LEGGIMI.txt`, la guida che va sulla penna):

```
STARNET.exe                 launcher
STARNET\                    interfaccia, catalogo, icone, 7-Zip (dati in STARNET\dati)
PortableApps\               programmi installati dal launcher (con .ventoyignore)
PortableApps\STARNETPolaris\
SalvaDati.iso               (Ventoy la mostra nel suo menu)
SalvaDati_<PC>_<data>\      copie fatte da SalvaDati
LEGGIMI.txt
```

## Cartelle di questo archivio

| Cartella | Contenuto |
|---|---|
| `app/salvadati/` | SalvaDati: app Python 3 + Tkinter (circa 5000 righe) |
| `build/live/` | configurazione live-build dell'ISO (`auto/config`, `config/`, `local/`) |
| `build/sync_app.sh` | copia app e caratteri nella configurazione di live-build |
| `tests/` | test di SalvaDati, script per la VM QEMU di prova |
| `testdata/` | `minimal.hive` (registro minimo per il finto Windows); le immagini BitLocker vanno scaricate, vedi sotto |
| `brand/` | marchio STARNET preso da Polaris: SVG, caratteri, script |
| `launcher/src/` | STARNET.exe in C# (`Program`, `Util`, `Web`, `Api`, `Installer`, `Github`) |
| `launcher/ui-src/` | interfaccia: `index.html`, `app.css`, `app.js` (nessuna libreria) |
| `launcher/tools/` | catalogo, interfaccia, marchio, caratteri web, pacchetto zip |
| `launcher/tests/` | test del launcher |
| `launcher/research/` | scelta dei 30 programmi (`selezione.json`) |
| `launcher/pkg/` | albero del pacchetto: `LEGGIMI.txt` e cartella `STARNET` |
| `launcher/build/` | `STARNET.exe` compilato, icona, marchio in linea |

**Percorsi:** gli script usano percorsi assoluti che cominciano con `/home/claude/`, la radice di questo archivio
nell'ambiente dove è stato fatto il lavoro. Su un'altra macchina vanno adattati: `grep -rl /home/claude .`
(sono circa 25 file). Non ci sono le cartelle pesanti di prova: penne finte, pacchetti scaricati, dischi delle VM,
log di live-build.

## SalvaDati (ISO avviabile)

- Debian 13 trixie live, amd64, avvio UEFI con Secure Boot e BIOS. Si avvia dal menu di Ventoy.
  Sessione X minima (matchbox), tutto in italiano, mai sospensione. La configurazione fissa è in
  `build/live/config/hooks/normal/9900-salvadati.hook.chroot`.
- Cosa fa l'app:
  - riconosce le installazioni di Windows e i loro utenti, leggendo il registro con hivex;
  - trova anche le cartelle reindirizzate e quelle di OneDrive;
  - sblocca BitLocker con la chiave di ripristino;
  - monta il disco di origine sempre in sola lettura;
  - copia con ripresa, con una verifica facoltativa e un rapporto finale.
- Destinazione: la stessa penna Ventoy o un altro disco. Se la penna è scritta in modalità immagine (DD),
  SalvaDati crea nello spazio libero una partizione exFAT con etichetta "Copie PC". Le cartelle di copia
  si chiamano `SalvaDati_<PC>_<data>`.
- Da riga di comando: `salvadati-cli rileva | analizza | sblocca sda3 CHIAVE | copia sdc1 [--tutto] [--verifica]`.
- Moduli: `sd_windows` (Windows e utenti), `sd_disks` (dischi, montaggio, BitLocker, SMART), `sd_tree`
  (attraversamento), `sd_copy` (copia e rapporto), `sd_model`, `sd_gui`, `sd_icons`, `sd_util`, `sd_cli`.
- **Costruire l'ISO** (serve Debian trixie con `live-build`, da root; su Windows si può usare WSL o una VM):
  1. `build/sync_app.sh`
  2. `cd build/live && lb build` (`auto/config` contiene le opzioni di `lb config`)
  3. Il risultato `SalvaDati-amd64.hybrid.iso` si rinomina in `SalvaDati.iso`.
- **Test** (in `tests/`; serve un Python con `tkinter` e `hivex`, cioè `python3-tk` e `python3-hivex` della
  stessa versione: il 13/12/2026 si è usato `/usr/bin/python3.12`):
  - `test_unit.py`, 77 test: base, BitLocker, registro, rilevamento, copia, modello (tutti ok il 13/12/2026);
  - `test_gui.py`, 28 test: interfaccia su Xvfb (tutti ok il 13/12/2026);
  - `test_chiavetta.py`, 4 test: chiavetta DD, servono root e dispositivi loop;
  - `test_core.py` con un finto disco Windows creato da `mkfake.py` (tutto ok il 13/12/2026).
  - Le immagini BitLocker di prova non sono qui: sono del progetto cryptsetup (licenza GPL). Prendi
    `tests/bitlk-images.tar.xz` da https://gitlab.com/cryptsetup/cryptsetup ed estrailo in `testdata/bitlk/`
    (ne esce `bitlk-images/`).
  - Le prove di avvio vere sono state fatte in QEMU (`vm.sh`, `qmp.py`, `ser.py`, `push.py`). I dischi delle VM
    non sono inclusi.

## STARNET Launcher (STARNET.exe)

- C# per .NET Framework 4.8 (Windows 10/11): un solo exe di circa 130 KB.
- Funzionamento:
  - avvia un server HTTP solo su 127.0.0.1;
  - la finestra è Edge in modalità `--app`, con un profilo suo in `%LOCALAPPDATA%\StarnetLauncher`;
  - si chiude da solo quando si chiude la finestra (connessione SSE `/api/eventi`).
- Sicurezza, già verificata con `tests/sicurezza.py` (42 controlli), da non indebolire:
  - token nel frammento dell'URL, intestazione `X-Starnet`;
  - controlli su Host, Origin e Sec-Fetch-Site;
  - CSP rigida;
  - pagine web solo su portableapps.com e sul repository di Polaris.
- Viste: Programmi (Polaris in cima in grande, poi 30 programmi in categorie), Avvio da USB (ISO sulla penna),
  Copie SalvaDati, Installa e aggiorna.
- **Motore di installazione:** sostituisce l'installatore di PortableApps.com, che in modalità silenziosa
  funziona solo con la loro piattaforma. Passi:
  1. scarica da `redir2` e verifica la SHA-256 pubblicata sulla pagina del programma;
  2. estrae il `.paf.exe` con 7-Zip;
  3. applica le regole di `installer.ini` (`[DownloadFiles]`, Preserve/Remove, `RemoveAppDirectory`);
  4. conserva sempre `Data`;
  5. sostituisce la cartella con ripristino in caso di errore e recupero all'avvio dopo un'interruzione
     (`PortableApps\.starnet-tmp`).
- Senza sito raggiungibile, il controllo segna "Non verificato" e non propone mai di tornare alla versione
  salvata nel catalogo, che può essere più vecchia.
- **Polaris:**
  - Versione: dall'API di GitHub (`/repos/number959/Lanterna/releases/latest`). Se l'API non risponde, dal
    rinvio di `github.com/.../releases/latest`; in ultima istanza dalla 0.13.1 salvata nel catalogo, con
    la sua impronta.
  - Pacchetto: `STARNET-Polaris-<versione>-windows-amd64.zip`, installato solo se coincide con il file
    `.sha256` della release (e con il campo `digest` dell'API quando c'è).
  - Installazione in `PortableApps\STARNETPolaris`, con `App\AppInfo\appinfo.ini` e le icone scritti dal launcher.
  - Negli aggiornamenti resta il kit per i PC senza Internet (`strumenti-scaricati`).
  - Se Giovanni cambia il nome dei pacchetti nelle release, va aggiornato `asset` in
    `launcher/tools/genera_catalogo.py`.
- **Compilare:** il codice usa C# 6 (stringhe `$"..."`, membri `=>`). Il `csc.exe` compreso in .NET Framework
  arriva solo a C# 5, quindi non basta. Si è usato `mcs` di Mono (su Windows con WSL, `apt install mono-mcs`):
  ```
  cd launcher
  mcs -sdk:4.5 -target:winexe -platform:anycpu -optimize+ -r:System.dll -r:System.Core.dll \
      -win32icon:build/starnet.ico -out:build/STARNET.exe src/*.cs
  python3 -I tools/genera_catalogo.py pkg/STARNET/catalogo.json <scaricati.json> tools/admin.json
  python3 -I tools/build_ui.py          # ui-src -> pkg/STARNET/ui
  python3 -I tools/pacchetto.py         # -> STARNET-Launcher.zip
  ```
  In alternativa si può fare un progetto SDK per net48 con `dotnet build`.
- **Opzioni di STARNET.exe per le prove:** `--radice --senza-browser --porta --token --attesa --prima-attesa
  --prova-avvio <log> --browser --7z --temp --verboso --prova-errore <AppID> --prova-github <url>`.
- **Test** (in `launcher/tests/`, con Mono, Python, Playwright e Chrome):

  | Test | Cosa prova | Esito al 17/11 |
  |---|---|---|
  | `sicurezza.py` | sicurezza del server | 42/42 |
  | `prova_polaris.py` | Polaris con un GitHub finto (`finto_github.py`); i pacchetti si preparano con `prepara_pacchetti_polaris.sh` | 53/53 |
  | `percorso_polaris.py` | percorso nell'interfaccia con il download vero da GitHub | 14/14 |
  | `prova_pa_offline.py` + `banco_pa.cs` | motore PortableApps senza rete; servono i `.paf.exe` di KeePassXC, Notepad++ e PuTTY già scaricati | 16/16 |
  | `percorso_utente.py` | percorso nell'interfaccia | |
  | `verifica_installazione.py` | penna installata | |
  | `screens.py` | screenshot | |

  Gli altri script (`prepara_penna.py`, `avvia_server.sh`, `api.py`) servono a preparare le prove.

## Marchio

Colori del launcher: fondo `#04122a`, ciano `#00b9fe`. Caratteri: Saira e Inter, in sottoinsiemi "SD", con
licenza OFL. Le tessere sono esagoni con la faccetta ciano, come nel simbolo STARNET. Il simbolo va usato
senza ombre né effetti, nella versione bianca sui fondi scuri: sono le regole del marchio di Polaris.

## Stato e cose da verificare

- **Launcher mai provato su un Windows vero nella chat:** tutte le prove sono state fatte con Mono su Linux e
  l'interfaccia in Chrome. Su un PC vero vanno controllati:
  - la finestra di Edge in modalità app;
  - "Avvia come amministratore" (UAC);
  - il blocco degli aggiornamenti quando un programma è aperto;
  - lo zip bloccato da Windows (il LEGGIMI spiega "Sblocca").
- **Download dei 30 programmi:** dopo le modifiche per Polaris non si è potuto ripetere il download vero da
  portableapps.com, che il 17 novembre non rispondeva dall'ambiente di prova. Il motore è stato riprovato
  senza rete con i pacchetti originali. Prima cosa da fare su un PC: "Controlla gli aggiornamenti" e
  installa qualche programma.
- **Polaris su GitHub:** al 13 dicembre 2026 l'ultima release è ancora la 0.13.1.
- **Altri lavori di Giovanni, non in questo archivio:** in altre chat ha chiesto una versione portatile per
  Windows di SalvaDati, poi rinominata "STARNET Vega", con caricamento su MEGA. Ha chiesto anche un menu
  avviabile per scegliere le ISO, "MultiAvvio", per cui ha scelto il nome "Sirio" ma non vuole ancora che il
  cambio venga applicato. Chiedi a lui i file di quei lavori se servono.

## Consegne della chat (file pronti)

- `STARNET-Launcher.zip`: sha256 `f4648886e1ae45012a04ca5f8679a5433b9b5597bc696170b635cef0145f7d13`.
  Contiene `STARNET.exe` con sha256 `b094cacca2bd698179cd70ee51011ab011512b23debc2bed7adb9caed507f1d9`.
- `SalvaDati.iso`: sha256 `b811f663edb609cca2721337e14bdf6cf579647eac59f88d2eb5bb32e1d0151e`.
