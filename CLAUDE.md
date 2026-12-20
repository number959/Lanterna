# Penna USB STARNET: SalvaDati, STARNET Launcher, STARNET Polaris

Questo file passa il lavoro a Claude Code. Raccoglie quello che è stato fatto in una chat su claude.ai fino al
17 novembre 2026 e le prove e correzioni fatte con Claude Code il 13 dicembre 2026. Claude Code lo legge da solo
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

**Percorsi:** gli script ricavano la radice dell'archivio dalla propria posizione, quindi funzionano dovunque si
trovi la cartella; nei test di SalvaDati le variabili `SD_APP`, `SD_HIVE`, `SD_BITLK` e `SD_ISO` cambiano ancora i
percorsi predefiniti. Le cartelle pesanti di prova non sono nell'archivio: si creano sotto la radice, dove gli script
le cercano (`dl/paf2` per i `.paf.exe` scaricati, `dl/polaris` per i pacchetti di prova di Polaris, `launcher/tp2` e
`launcher/tp5` per le penne finte, `launcher/shots` per gli screenshot, `vm` per i dischi delle VM, `testdata/bitlk`,
`consegna`), e `.gitignore` le esclude da git insieme ai prodotti di live-build in `build/live` e alle cartelle
`__pycache__`.

## SalvaDati (ISO avviabile)

- Debian 13 trixie live, amd64, avvio UEFI con Secure Boot e BIOS. Si avvia dal menu di Ventoy.
  Sessione X minima (matchbox), tutto in italiano, mai sospensione. La configurazione fissa è in
  `build/live/config/hooks/normal/9900-salvadati.hook.chroot`.
- Cosa fa l'app:
  - riconosce le installazioni di Windows e i loro utenti, leggendo il registro con hivex;
  - trova anche le cartelle reindirizzate e quelle di OneDrive;
  - sblocca BitLocker con la chiave di ripristino o la password;
  - monta il disco di origine sempre in sola lettura;
  - copia con ripresa, con una verifica facoltativa e un rapporto finale.
- Destinazione: la stessa penna Ventoy o un altro disco. Se la penna è scritta in modalità immagine (DD),
  SalvaDati crea nello spazio libero una partizione exFAT con etichetta "Copie PC". Le cartelle di copia
  si chiamano `SalvaDati_<PC>_<data>`.
- Da riga di comando: `salvadati-cli rileva | analizza | sblocca sda3 CHIAVE | copia sdc1 [--tutto] [--verifica]`.
- Moduli: `sd_windows` (Windows e utenti), `sd_disks` (dischi, montaggio, BitLocker, SMART), `sd_tree`
  (attraversamento), `sd_copy` (copia e rapporto), `sd_model`, `sd_gui`, `sd_icons`, `sd_util`, `sd_cli`.
- **Costruire l'ISO** (serve Debian trixie con `live-build`, da root; su Windows si può usare WSL o una VM):
  1. `build/sync_app.sh`, dopo ogni modifica in `app/salvadati`;
  2. `cd build/live && lb clean && lb build` (`auto/config` contiene le opzioni di `lb config`): il 13/12/2026 circa
     5 minuti. `lb clean` toglie anche l'ISO ma non la cache dei pacchetti: prima chiudi le VM che la usano;
  3. Il risultato `SalvaDati-amd64.hybrid.iso` si rinomina in `SalvaDati.iso`.

  Su un altro Linux (il 13/12/2026 Ubuntu 24.04) si costruisce in un trixie in chroot, dalla radice dell'archivio:
  ```
  R=/srv/trixie-build
  debootstrap --variant=minbase --include=ca-certificates trixie $R http://deb.debian.org/debian/
  chroot $R sh -c 'apt-get update && apt-get install -y live-build debootstrap debian-archive-keyring'
  mkdir -p "$R$PWD" && mount --bind "$PWD" "$R$PWD"          # l'archivio, allo stesso percorso
  mount -t proc proc $R/proc && mount -t sysfs sysfs $R/sys
  mount --rbind /dev $R/dev && mount --make-rslave $R/dev && cp -L /etc/resolv.conf $R/etc/resolv.conf
  build/sync_app.sh
  chroot $R /usr/bin/env -i PATH=/usr/sbin:/usr/bin:/sbin:/bin HOME=/root LANG=C.UTF-8 LC_ALL=C.UTF-8 \
      DEBIAN_FRONTEND=noninteractive /bin/bash -c "cd $PWD/build/live && lb clean && lb build"
  ```
- **Test** (in `tests/`; serve un Python con `tkinter` e `hivex`, cioè `python3-tk` e `python3-hivex` della
  stessa versione: il 13/12/2026 si è usato `/usr/bin/python3.12`). Il 13/12/2026 tutti ok, anche con
  `LANG=it_IT.UTF-8 LANGUAGE=it_IT:it`:
  - `test_unit.py`, 80 test: base, BitLocker (anche le risposte di cryptsetup 2.7.5), registro, rilevamento, copia,
    modello;
  - `test_gui.py`, 28 test: interfaccia su Xvfb;
  - `test_chiavetta.py`, 4 test: chiavetta DD con l'ISO costruita, servono root e dispositivi loop;
  - `test_core.py`, 87 controlli, con un finto disco Windows creato da `mkfake.py`.
  - Le immagini BitLocker di prova non sono qui: sono del progetto cryptsetup (licenza GPL). Prendi
    `tests/bitlk-images.tar.xz` da https://gitlab.com/cryptsetup/cryptsetup ed estrailo in `testdata/bitlk/`
    (ne esce `bitlk-images/`).
  - **Prove in QEMU** (`vm.sh`, `qmp.py`, `ser.py`, `push.py`): `/usr/bin/python3.12 tests/mkfake.py
    testdata/minimal.hive vm/fakeC`, poi `tests/mkdisks.sh` (servono ntfs-3g, gdisk, dosfstools, mtools ed
    exfatprogs) crea in `vm/` il disco del PC con un finto Windows 11 (`disk1.img`), un disco con due partizioni
    BitLocker (`disk2.img`) e un disco esterno exFAT "BACKUP" (`dest.img`). `RES=1280x800 tests/vm.sh
    uefi|uefi-sb|bios` avvia la VM con l'ISO e i tre dischi; `qmp.py /tmp/vm-qmp.sock shot|click|type|key|quit`
    la pilota.
  - **Collaudo del 13/12/2026** con l'ISO delle Consegne, in UEFI: Windows e utenti riconosciuti, sblocco BitLocker
    con la chiave di ripristino, copia di 29 file (304 MB) con verifica, rapporto, rimozione sicura, spegnimento.
    I 29 file sono identici all'origine, `md5sum -c` del file di impronte dà 29 OK, `disk1.img` e `disk2.img`
    restano identici. In BIOS l'app arriva alla schermata principale e si spegne; con Secure Boot arriva all'app.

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
  python3 -I tools/scarica_paf.py pkg/STARNET/catalogo.json ../dl/paf2    # .paf.exe e _scaricati.json
  python3 -I tools/genera_catalogo.py pkg/STARNET/catalogo.json ../dl/paf2/_scaricati.json tools/admin.json
  python3 -I tools/build_ui.py          # ui-src -> pkg/STARNET/ui
  python3 -I tools/pacchetto.py         # copia l'exe in pkg, poi -> consegna/STARNET-Launcher.zip
  ```
  `scarica_paf.py` scarica l'ultima versione dei 30 programmi e ne controlla la SHA-256 pubblicata;
  `genera_catalogo.py` ne scrive file, versione e impronta nel campo «riserva» del catalogo. Compilato così, da
  `launcher/` con `src/*.cs`, `mcs` 6.8 rifà lo stesso exe byte per byte; con altri percorsi l'impronta cambia.
  In alternativa si può fare un progetto SDK per net48 con `dotnet build`.
- **Opzioni di STARNET.exe per le prove:** `--radice --senza-browser --porta --token --attesa --prima-attesa
  --prova-avvio <log> --browser --7z --temp --verboso --prova-errore <AppID> --prova-github <url>`.
- **Test** (in `launcher/tests/`, con Mono, Python, Playwright e Chrome). Usano porte e file fissi in `/tmp` e le
  penne finte `launcher/tp2` e `launcher/tp5`: si lanciano uno alla volta. `prepara_penna.py <penna>` crea una
  penna finta senza programmi (con ISO e copie SalvaDati finte); `avvia_server.sh <penna> <porta> [opzioni]` avvia
  STARNET.exe con Mono e la chiave di prova (registro in `/tmp/server-<porta>.log`); `api.py <porta> controlla` e
  `api.py <porta> installa [id,id...]` usano le API. Dalla radice dell'archivio:
  ```
  python3 -I launcher/tests/prova_pa_offline.py                # penna tp5: alla fine ha anche PuTTY
  bash launcher/tests/avvia_server.sh launcher/tp5 8870 && python3 -I launcher/tests/sicurezza.py 8870
  bash launcher/tests/prepara_pacchetti_polaris.sh dl/polaris  # 0.13.1 vera da GitHub e tre pacchetti finti
  python3 -I launcher/tests/prova_polaris.py "$PWD/dl/polaris" # rifà la penna tp2; porte 8812 e 8899
  python3 -I launcher/tests/prepara_penna.py launcher/tp2      # penna vuota; rifalla prima di percorso_utente.py
  http_proxy=<proxy, se serve> bash launcher/tests/avvia_server.sh launcher/tp2 8813
  python3 -I launcher/tests/percorso_polaris.py 8813
  ```
  Il server resta acceso: si ferma con `pkill -f '^mono .*STARNET.exe --radice <penna> '`.

  | Test | Cosa prova | Esito al 13/12/2026 |
  |---|---|---|
  | `prova_pa_offline.py` + `banco_pa.cs` | motore PortableApps senza rete; usa i `.paf.exe` della «riserva» del catalogo in `dl/paf2` | 16/16 |
  | `sicurezza.py <porta>` | sicurezza del server; sulla penna serve PuTTYPortable, se no 2 controlli falliscono | 42/42; in `unshare -n` 41 ok e 1 saltato |
  | `prova_polaris.py <pacchetti>` | Polaris con un GitHub finto (`finto_github.py`) | 53/53 |
  | `percorso_polaris.py <porta>` | percorso nell'interfaccia con il download vero da GitHub | 14/14 |
  | `percorso_utente.py <porta>` | installa tutto da una penna vuota e usa l'interfaccia; esce con 1 se qualcosa non si installa o la selezione finale è sbagliata | 27 installati su 31 (vedi Stato) |
  | `verifica_installazione.py <penna>` | penna installata; esce sempre con 0 | 27 OK, 4 mancanti |
  | `screens.py <porta> <foto> [LxA] [azioni]` | screenshot | ok |

## Marchio

Colori del launcher: fondo `#04122a`, ciano `#00b9fe`. Caratteri: Saira e Inter, in sottoinsiemi "SD", con
licenza OFL. Le tessere sono esagoni con la faccetta ciano, come nel simbolo STARNET. Il simbolo va usato
senza ombre né effetti, nella versione bianca sui fondi scuri: sono le regole del marchio di Polaris.

## Ambiente di prova

Il 13/12/2026 le prove sono state fatte in un container Ubuntu 24.04, da root, senza KVM. Da sapere:

- **Proxy:** Mono legge solo `http_proxy`, non `HTTPS_PROXY`. Dietro un proxy il launcher si avvia con
  `http_proxy=<indirizzo del proxy>` (il 13/12/2026 `http://127.0.0.1:40539`). Quel proxy rispondeva 405
  all'HTTP in chiaro.
- **BitLocker:** il kernel del container non ha device-mapper, quindi `cryptsetup open` non funziona sull'host:
  lo sblocco si prova nella VM, che ha il suo kernel. Sull'host funziona `cryptsetup open --test-passphrase`.
- **QEMU senza KVM:** l'app compare dopo 4-5 minuti. Con `RES=1366x768`, il valore predefinito di
  `tests/vm.sh`, lo screendump di QEMU dichiara 1360 pixel di larghezza ma le righe sono di 1366, e la foto esce
  storta: usa `RES=1280x800`, oppure rileggi i dati grezzi con `convert -size 1366x<righe> -depth 8 rgb:<file>`.
- **ISO:** in un trixie in chroot, vedi «Costruire l'ISO».
- **Playwright:** i test aprono Chrome (`channel="chrome"`); il 13/12/2026 `google-chrome` era il Chromium di
  Playwright (Chrome for Testing 158).

## Stato e cose da verificare

- **Lavoro del 13/12/2026 con Claude Code:** tolti i percorsi `/home/claude` (25 file) e aggiunto `.gitignore`;
  catalogo rigenerato (nuove «riserva» per Process Explorer, KeePassXC, Trellix Stinger, Notepad++ e Firefox;
  Polaris resta 0.13.1); launcher corretto (selezione dopo un'installazione con errori, messaggio d'impronta con
  il nome del file e del server, test); SalvaDati corretto (con una chiave di ripristino o una password BitLocker
  sbagliata dice quale delle due non va, anche con il sistema in italiano); ISO e zip rifatti.
- **Download dei 30 programmi:** rifatto il 13/12/2026. `tools/scarica_paf.py` ha scaricato i 30 `.paf.exe` con
  la SHA-256 pubblicata (30 su 30). Dal launcher, con `percorso_utente.py` sul catalogo intero, se ne installano
  27 su 31. I 4 errori non dipendono dalla penna:
  - Process Monitor e Autoruns: gli zip di `download.sysinternals.com` sono cambiati (data del server 10/12 e
    9/12/2026) e i pacchetti di PortableApps.com hanno ancora le impronte vecchie. Il blocco è giusto: si
    installeranno quando PortableApps.com aggiornerà i pacchetti.
  - TCPView e Trellix Stinger: alcuni file aggiuntivi (lo zip «legacy» di TCPView, `stinger32.exe` e
    `stinger64.exe`) vengono solo da `http://downloads.portableapps.com`. Il launcher prova prima l'https, poi
    l'http: attraverso il proxy dell'ambiente l'https falliva nell'handshake TLS e l'http riceveva 405. Da provare
    su un PC vero, con il controllo MD5 dello zip di TCPView.
- **Da sistemare nel launcher** (già così prima del 13/12/2026):
  - dopo un ricaricamento della pagina le righe in «Errore» non restano selezionate
    (`launcher/ui-src/app.js:572-574`): da decidere;
  - il messaggio «1 installati, 1 con errori.» (`launcher/src/Installer.cs:417`);
  - `verifica_installazione.py` esce sempre con 0, anche con «PROBLEMI: 4»;
  - `launcher/pkg/LEGGIMI.txt` è UTF-8 con BOM e ha 17 righe non ASCII, per scelta di `tools/pacchetto.py:8-10`
    (Blocco note), mentre la regola di Polaris vuole i LEGGIMI solo ASCII: da decidere con Giovanni.
- **Da sistemare in SalvaDati:**
  - le password BitLocker con lettere non ASCII (per esempio «£») non si aprono né con cryptsetup 2.7.5 né con
    dislocker 0.7.3, e l'app risponde «Password non corretta.», che inganna. La chiave di ripristino funziona;
  - `app/salvadati/sd_disks.py:811` legge «codice 1 senza messaggi» di cryptsetup come chiave sbagliata. Secondo
    il sorgente di cryptsetup succede anche con un volume protetto solo dal TPM o con un errore di dm-crypt: l'app
    direbbe «non corretta» senza provare dislocker. Da verificare su un volume vero;
  - con Secure Boot il menu di GRUB è di solo testo, senza tema e con l'aiuto in inglese; senza Secure Boot ha il
    tema STARNET ed è in italiano. Causa da cercare;
  - `blockdev --setro` va solo sulle partizioni montate o sbloccate (`sd_disks.py:566` e `:792`): il disco intero
    e le altre partizioni restano scrivibili dal Terminale. Proposta: `--setro` su tutto il disco d'origine;
  - a 1280x800 l'albero taglia il testo nella prima colonna e nelle Note (`sd_gui.py:368-371` e `:444-454`);
  - minori: il montaggio FUSE di dislocker risulta `rw` in `/proc/mounts`, anche se i dispositivi sotto sono in
    sola lettura; «Documenti (vecchia cartella locale)» dell'albero diventa «(cartella locale)» sul disco esterno
    (`sd_windows.py:464-465`).
- **Strumenti di prova:**
  - `tests/vm.sh:42` mette `bootindex=0` anche nel modo `kernel`, e QEMU 8.2.2 non parte («The bootindex 0 has
    already been used»);
  - `tests/mkdisks.sh:82` crea `$RECYCLE.BIN` nella cartella corrente invece che in DATI (manca `$M/`);
  - DATI è di 400 MB (`mkdisks.sh:79` e `:103`), sotto la soglia di 1 GiB di `sd_model.py:189`: il gruppo «Altre
    partizioni» non si prova;
  - le immagini BitLocker di cryptsetup hanno solo i metadati: l'NTFS sbloccato non si monta, quindi nelle prove
    nessun file esce da BitLocker;
  - QEMU dà l'orologio in UTC e la live lo legge come ora locale, come Windows: nella VM l'ora italiana è indietro
    di un'ora. Proposta: `-rtc base=localtime` in `vm.sh`.
- **Launcher mai provato su un Windows vero:** tutte le prove sono fatte con Mono su Linux e l'interfaccia in
  Chromium. Su un PC vero vanno controllati:
  - la finestra di Edge in modalità app;
  - "Avvia come amministratore" (UAC);
  - il blocco degli aggiornamenti quando un programma è aperto;
  - lo zip bloccato da Windows (il LEGGIMI spiega "Sblocca");
  - TCPView e Trellix Stinger (vedi sopra);
  - il messaggio d'impronta con GitHub vero: dopo i rinvii nominerà il server del CDN, non github.com.
- **SalvaDati mai provato su un PC vero:** avvio da Ventoy, volume BitLocker fatto da Windows (copia di file,
  password, solo TPM), copia interrotta o con il disco esterno pieno o scollegato, tempi reali.
- **Polaris su GitHub:** al 13 dicembre 2026 l'ultima release è ancora la 0.13.1.
- **Altri lavori di Giovanni, non in questo archivio:** in altre chat ha chiesto una versione portatile per
  Windows di SalvaDati, poi rinominata "STARNET Vega", con caricamento su MEGA. Ha chiesto anche un menu
  avviabile per scegliere le ISO, "MultiAvvio", per cui ha scelto il nome "Sirio" ma non vuole ancora che il
  cambio venga applicato. Chiedi a lui i file di quei lavori se servono.

## Consegne (file pronti al 13/12/2026)

Lo zip e l'ISO non sono in git (`.gitignore`); `STARNET.exe` sì, in `launcher/build` e `launcher/pkg`. Se si
ricostruiscono, le impronte vanno aggiornate qui.

- `consegna/STARNET-Launcher.zip`: 1168398 byte, 24 file, sha256
  `19a302e04bfe3d89944cd35a551eee873581790f5ac1caadd8461ff59be77e99`. Contiene `STARNET.exe`, uguale a
  `launcher/build` e `launcher/pkg`: 131072 byte, sha256
  `d6c9b0a347b5efbffdf0d4e32a3f9fec14e229575950ce9398ac9acd54940638`.
- `build/live/SalvaDati-amd64.hybrid.iso` (sulla penna `SalvaDati.iso`): 252905472 byte, sha256
  `98c23465752d88776bbe8f04c2783fd0ddddf199d441fccae6c7543dff8ea12d`.
