# Catalogo della scheda «Programmi» del vecchio STARNET Vega: rapporto di recupero

Data: 20/12/2026. Area: catalogo dei programmi portatili (scheda «Programmi»).

## In breve

- Il catalogo è dentro Vega.exe come **array statico di 64 record da 0xf8 byte** nella sezione `.data`
  (VA 0xc40cc0, offset nel file 0x8400c0), con un secondo array di **10 categorie** (VA 0xc3c200).
- **Ho ricostruito per intero tutti i 64 programmi**: per ognuno ho letto tutte le 31 parole da 8 byte del
  record, senza parole non spiegate. I conteggi coincidono con il LEGGIMI: 64 programmi, 16 essenziali,
  10 categorie, 46 dallo store di PortableApps, 18 dal sito del produttore, 7 «come amministratore» e proprio
  i 7 nominati alle righe 220-222.
- Il significato di ogni campo non l'ho dedotto dal testo: l'ho confermato dal codice che lo copia nella
  struttura `main.AppView` (con i nomi JSON scritti nell'exe) e da quello che costruisce il link della pagina.
- **Campi richiesti che il catalogo non contiene**: l'icona (Vega la prende dal programma installato, mai dal
  catalogo) e l'avviso «licenza: non per uso in azienda» (viene dal file `appinfo.ini` del pacchetto
  installato). In `catalogo.json` restano vuoti (`icona` e `licenza_non_per_azienda` valgono `null`) e il
  motivo è scritto in `campi_assenti`.
- Risultati: `catalogo.json` (64 oggetti con la prova di ogni campo), `catalogo.md` (leggibile),
  `categorie.json`. Tutti in `/tmp/claude-0/s/562569850086/scratchpad/vega/recupero/catalogo/`.

## 1. File esaminati e regole seguite

| File | Impronta SHA-256 | Note |
|---|---|---|
| `/tmp/claude-0/s/562569850086/scratchpad/vega/estratto/Vega.exe` | `76062470e007bf99591ac5a597daad633aa8b1f512448e0828ebd60781af072e` | 8 966 656 byte; Go 1.24.7, windows/amd64, modulo `starnet/vega`, compilato con `-trimpath`, senza tabella dei simboli ma con pclntab |
| `/tmp/claude-0/s/562569850086/scratchpad/vega/estratto/LEGGIMI.txt` | `a264530e08474a19d0286716f430777e1a2e5c9589e8cb522f52c7dd8296a46f` | letto per intero; sezione «I PROGRAMMI PORTATILI» alle righe 168-241 |

Vega.exe non è mai stato eseguito, in nessun modo. Ho fatto solo letture statiche: intestazioni PE, pclntab,
metadati dei tipi di Go, stringhe e disassemblaggio con `objdump`. Script e risultati stanno solo nella mia
cartella. Il testo trovato nell'exe l'ho trattato come dato.

Strumenti scritti per il lavoro (cartella `strumento/`, modulo Go con la sola libreria standard; `py/`,
Python sempre con `-I`):

- `strumento sezioni|funzioni|dump|catalogo|tipi|intestazioni|esporta`: lettura del PE, nomi delle 7993
  funzioni dalla pclntab (`debug/gosym`), ricerca delle intestazioni di stringa Go (puntatore, lunghezza)
  in `.data` e `.rdata` (5938 trovate, `intestazioni.txt`), metadati dei tipi da `moduledata` (1377
  strutture con nomi dei campi e tag JSON, `tipi_tutti.txt`), decodifica dei record e scrittura dei
  risultati con controlli.
- `py/disasm.py`: disassembla una funzione con `objdump` e annota stringhe, dati di `.data` e funzioni
  chiamate (risultati in `disasm/`). `py/trova.py`: cerca testi nel file.

## 2. Dove sta il catalogo nel file

Sezioni (dall'intestazione PE):

| Sezione | VA | Offset nel file | Conversione |
|---|---|---|---|
| `.text` | 0x401000 | 0x600 | offset = VA − 0x400a00 |
| `.rdata` | 0x7a7000 | 0x3a6600 | offset = VA − 0x400a00 |
| `.data` | 0xbba000 | 0x7b9400 | offset = VA − 0x400c00 |

Le due variabili globali che contengono le liste sono due intestazioni di slice in `.data`
(dump con `strumento dump Vega.exe 0xc247d0 8`):

```
0xc247d0 (off 0x823bd0) +0x00000: 0000000000c3c200 ptr->.data      categorie: puntatore
0xc247d8 (off 0x823bd8) +0x00008: 000000000000000a                 lunghezza 10
0xc247e0 (off 0x823be0) +0x00010: 000000000000000a                 capacità 10
0xc247f0 (off 0x823bf0) +0x00020: 0000000000c40cc0 ptr->.data      catalogo: puntatore
0xc247f8 (off 0x823bf8) +0x00028: 0000000000000040                 lunghezza 64
0xc24800 (off 0x823c00) +0x00030: 0000000000000040                 capacità 64
```

- L'array del catalogo va da VA 0xc40cc0 a 0xc44ac0 (offset 0x8400c0-0x843ec0): 64 × 0xf8 = 0x3e00 byte.
  Finisce dove finisce l'area dati di `.data` (fine dei dati 0xc44ac2, da `moduledata`).
- Lo leggono `main.scanApps` (0x6e641c, 0x6e64b2, 0x6e64e0: ciclo con `imul r8,rdi,0xf8` a 0x6e64d1) e
  `main.(*Server).hAppsWeb` (0x6e956d, 0x6e9789-0x6e97fd). Le categorie le legge `main.scanApps` a
  0x6e54af-0x6e54b6 e le mette in `AppsView.Cats`.
- Il tipo Go dell'elemento del catalogo **non** è tra i metadati dei tipi (probabilmente perché l'array è
  statico e non passa mai per un'interfaccia), quindi i nomi originali dei suoi campi non si possono ricavare. Quello delle
  categorie sì: `main.appCat` (VA 0x8255c0, 0x30 byte) con `Key` `json:"key"`, `Title` `json:"title"`,
  `Sub` `json:"sub"`.

## 3. Tracciato del record del catalogo (0xf8 byte)

Il codice di `main.scanApps` da 0x6e65bb a 0x6e66d1 copia i campi del record in una `main.AppView`
(tipo VA 0x8595c0, offset 0x458bc0, 0xe8 byte, 20 campi con tag JSON, `tipi_tutti.txt` riga 5928). Gli
altri campi li usano il riconoscimento e il pulsante della pagina web.

| Offset | Tipo | Contenuto | Campo JSON di `AppView` | Prova nel codice |
|---|---|---|---|---|
| +0x00 | string | ID (per lo store è l'AppID PortableApps, es. `CrystalDiskInfoPortable`; per gli altri un nome breve, es. `SDIO`) | `id` (+0x00) | 0x6e65bb-0x6e65cc |
| +0x10 | string | nome mostrato | `name` (+0x10) | 0x6e65d4-0x6e65e6 |
| +0x20 | string | titolo nello store, solo se diverso da «nome + Portable» (5 record) | `store` (+0x20), calcolato | 0x6e64ef-0x6e6540 |
| +0x30 | string | chiave della categoria | `cat` (+0x30) | 0x6e65fe-0x6e6610 |
| +0x40 | string | «a che cosa serve» | `desc` (+0x40) | 0x6e6618-0x6e662a |
| +0x50 | string | «quando torna utile» | `when` (+0x50) | 0x6e6632-0x6e6644 |
| +0x60 | string | percorso della pagina su portableapps.com (solo store) | nessuno | `hAppsWeb` 0x6e9828-0x6e9840 |
| +0x70 | bool | open source (altrimenti «gratuito») | `open` (+0x60) | 0x6e664c-0x6e6652 |
| +0x78 | string | dimensione: vuota, `medio` o `grande` | `size` (+0x68) | 0x6e665a-0x6e666f |
| +0x88 | bool | essenziale | `top` (+0x78) | 0x6e6677-0x6e6680 |
| +0x90 | []string | alias per il riconoscimento | nessuno | chiavi, 0x6e68ad-0x6e68b5 |
| +0xa8 | string | `sito` per i programmi dal sito del produttore, vuota per lo store | `src` (+0x80) | 0x6e6688-0x6e66a0; test a 0x6e64ef e in `hAppsWeb` a 0x6e9809 |
| +0xb8 | string | produttore (per «dal sito di …») | `maker` (+0x90) | 0x6e66a8-0x6e66c0 |
| +0xc8 | string | URL completo della pagina del produttore | nessuno | `hAppsWeb` 0x6e9816-0x6e981e |
| +0xd8 | []string | nomi di exe, con `*` come jolly | nessuno | lunghezza letta a 0x6e68f0; ricerca in `scanApps.func2` (0x6e8480) |
| +0xf0 | bool | chiede l'amministratore | `admin` (+0xa0) | 0x6e66c8-0x6e66d1 |

Le parole che restano sono lunghezze e capacità delle stringhe e delle slice (+0x08, +0x18, ... +0x80,
+0x98/+0xa0, +0xe0/+0xe8) e il riempimento dopo i bool. In tutti i 64 record i bool valgono solo 0 o 1 e
nessuna parola resta senza spiegazione (controllo in `strumento/record.go` ed `esporta.go`).

Regole fisse controllate su tutti i record: i 18 record con `src = "sito"` hanno URL ed exe e non hanno la
pagina dello store; i 46 dello store hanno la pagina e non hanno URL, produttore né exe.

Il titolo nello store (`AppView.store`) si calcola così (0x6e64ef-0x6e6540): se `src` non è vuoto vale il
nome; altrimenti il campo +0x20, se c'è; altrimenti nome + `" Portable"` (stringa a VA 0x86e53a, offset
0x46db3a). Per i programmi dal sito il valore esiste ma l'interfaccia non lo mostra come titolo dello store.

### Esempio di record grezzo (n. 1, store)

`strumento dump Vega.exe 0xc40cc0 31` (righe a zero tolte):

```
0xc40cc0 (off 0x8400c0) +0x00000: 0000000000878f32 STR 23 "CrystalDiskInfoPortable"
0xc40cd0 (off 0x8400d0) +0x00010: 0000000000872843 STR 15 "CrystalDiskInfo"
0xc40cf0 (off 0x8400f0) +0x00030: 000000000086d7e5 STR 8 "diagnosi"
0xc40d00 (off 0x840100) +0x00040: 0000000000891c58 STR 80 "Legge lo stato di salute (S.M.A.R.T.) di dischi e SSD: buono, a rischio, guasto."
0xc40d10 (off 0x840110) +0x00050: 0000000000893fdd STR 95 "Guardalo prima di una copia: se il disco sta cedendo, salva subito le cartelle più importanti."
0xc40d20 (off 0x840120) +0x00060: 0000000000884fb9 STR 40 "/apps/utilities/crystaldiskinfo_portable"
0xc40d30 (off 0x840130) +0x00070: 0000000000000001          open source
0xc40d48 (off 0x840148) +0x00088: 0000000000000001          essenziale
```

### Esempio di record grezzo (n. 54, dal sito)

```
0xc44018 (off 0x843418) +0x00000: 000000000086a5a1 STR 4 "SDIO"
0xc44028 (off 0x843428) +0x00010: 000000000087e63b STR 30 "Snappy Driver Installer Origin"
0xc44048 (off 0x843448) +0x00030: 000000000086c6f8 STR 7 "sistema"
0xc44058 (off 0x843458) +0x00040: 00000000008940fa STR 95 "Trova e installa i driver che mancano, anche senza Internet se hai scaricato prima i pacchetti."
0xc44068 (off 0x843468) +0x00050: 0000000000893737 STR 91 "I pacchetti di driver pesano decine di GB: scarica solo quelli che servono (rete, chipset)."
0xc44088 (off 0x843488) +0x00070: 0000000000000001          open source
0xc440c0 (off 0x8434c0) +0x000a8: 000000000086a59d STR 4 "sito"
0xc440d0 (off 0x8434d0) +0x000b8: 00000000008711ad STR 13 "Glenn Delahoy"
0xc440e0 (off 0x8434e0) +0x000c8: 000000000088d81e STR 61 "https://www.glenn.delahoy.com/snappy-driver-installer-origin/"
0xc440f0 (off 0x8434f0) +0x000d8: 0000000000c288e0 ptr->.data   exe: 2 elementi
0xc44108 (off 0x843508) +0x000f0: 0000000000000001          amministratore
0xc288e0 (off 0x827ce0): 00000000008728d9 STR 15 "SDIO_x64_R*.exe"   (testo a offset 0x471ed9)
0xc288f0 (off 0x827cf0): 000000000086fb28 STR 11 "SDIO_R*.exe"       (testo a offset 0x46f128)
```

## 4. Le 10 categorie

Array a VA 0xc3c200, 10 record da 0x30 byte (`main.appCat`: chiave, titolo, sottotitolo). L'ordine è
quello in cui l'interfaccia mostra i gruppi (`app.js.txt` righe 1137-1140 e 1167-1175).

| # | Chiave | Titolo | Sottotitolo | Record VA (offset) | Titolo a offset | Programmi |
|---|---|---|---|---|---|---|
| 1 | `diagnosi` | Diagnosi del PC | Capire com'è fatto il computer e se disco, memoria, batteria e temperature sono a posto. | 0xc3c200 (0x83b600) | 0x471e34 | 11 |
| 2 | `recupero` | Recupero dati | Recuperare file e partizioni persi, fare l'immagine di un disco intero. | 0xc3c230 (0x83b630) | 0x470738 | 3 |
| 3 | `sistema` | Sistema e pulizia | Vedere che cosa gira su Windows, sistemare i driver, togliere quello che non serve. | 0xc3c260 (0x83b660) | 0x473815 | 9 |
| 4 | `file` | File e dischi | Cercare, confrontare, comprimere, capire che cosa occupa spazio. | 0xc3c290 (0x83b690) | 0x470745 | 8 |
| 5 | `usb` | Penne e dispositivi USB | Preparare penne avviabili, provarle, vedere che cosa è stato collegato al PC. | 0xc3c2c0 (0x83b6c0) | 0x47851b | 4 |
| 6 | `rete` | Rete | Collegarsi agli apparati, trovare dispositivi, capire dove si perde la linea. | 0xc3c2f0 (0x83b6f0) | 0x469b99 | 10 |
| 7 | `remoto` | Assistenza remota | Collegarsi a un altro PC o farsi mostrare lo schermo di chi chiede aiuto. | 0xc3c320 (0x83b720) | 0x473826 | 2 |
| 8 | `sicurezza` | Sicurezza | Password, dati cifrati, secondo controllo antivirus. | 0xc3c350 (0x83b750) | 0x46da3e | 4 |
| 9 | `documenti` | Documenti e immagini | Aprire, scansionare e sistemare documenti, immagini e schemi su PC che non hanno i programmi. | 0xc3c380 (0x83b780) | 0x4760c4 | 9 |
| 10 | `internet` | Internet e multimedia | Browser e posta «puliti», audio e video. | 0xc3c3b0 (0x83b7b0) | 0x476c7c | 4 |

I 10 titoli coincidono con l'elenco del LEGGIMI (righe 172-174). Le prove complete (VA e offset di chiave,
titolo e sottotitolo) sono in `categorie.json`.

## 5. I 64 programmi

Ordine del catalogo (colonna #). L'interfaccia mostra le categorie nell'ordine della sezione 4 e dentro ogni
categoria i programmi nell'ordine del catalogo (`app.js.txt` righe 1164-1175: filtro per `cat`, nessun
ordinamento). «Da»: store = store di PortableApps; sito = sito del produttore (nome del produttore tra
parentesi). Il nome del produttore è quello che il programma mostra nell'etichetta «dal sito di …».
I testi «a che cosa serve» e «quando torna utile» di tutti i 64 sono in `catalogo.md` e `catalogo.json`.
Per tutti valgono anche ID, nome e titolo nello store normalizzati (sezione 7): la colonna «Riconoscimento
oltre al nome» elenca solo alias e nomi di exe. «Nome a offset» è l'offset nel file del testo del nome.

| # | Nome | Categoria | Ess. | Da | Admin | Pagina ufficiale | Riconoscimento oltre al nome | Record VA (offset) | Nome a offset |
|---|---|---|---|---|---|---|---|---|---|
| 1 | CrystalDiskInfo | diagnosi | sì | store |  | <https://portableapps.com/apps/utilities/crystaldiskinfo_portable> |  | 0xc40cc0 (0x8400c0) | 0x471e43 |
| 2 | CPU-Z | diagnosi | sì | store |  | <https://portableapps.com/apps/utilities/cpu-z-portable> |  | 0xc40db8 (0x8401b8) | 0x46a225 |
| 3 | HWMonitor | diagnosi | sì | store |  | <https://portableapps.com/apps/utilities/hwmonitor-portable> |  | 0xc40eb0 (0x8402b0) | 0x46da50 |
| 4 | GPU-Z | diagnosi |  | store |  | <https://portableapps.com/apps/utilities/gpu-z-portable> |  | 0xc40fa8 (0x8403a8) | 0x46a22a |
| 5 | CrystalDiskMark | diagnosi |  | store |  | <https://portableapps.com/apps/utilities/crystaldiskmark_portable> |  | 0xc410a0 (0x8404a0) | 0x471e52 |
| 6 | QuickMemoryTestOK | diagnosi |  | store |  | <https://portableapps.com/apps/utilities/quickmemorytestok-portable> |  | 0xc41198 (0x840598) | 0x473848 |
| 7 | WhyNotWin11 | diagnosi |  | store |  | <https://portableapps.com/apps/utilities/whynotwin11-portable> |  | 0xc41290 (0x840690) | 0x46f0a4 |
| 8 | Process Explorer | sistema | sì | store |  | <https://portableapps.com/apps/utilities/process-explorer-portable> |  | 0xc41388 (0x840788) | 0x472a55 |
| 9 | Autoruns | sistema | sì | store |  | <https://portableapps.com/apps/utilities/autoruns-portable> |  | 0xc41480 (0x840880) | 0x46cdfd |
| 10 | Process Monitor | sistema |  | store |  | <https://portableapps.com/apps/utilities/process-monitor-portable> |  | 0xc41578 (0x840978) | 0x471e61 |
| 11 | Revo Uninstaller | sistema |  | store |  | <https://portableapps.com/apps/utilities/revo_uninstaller_portable> |  | 0xc41670 (0x840a70) | 0x472a75 |
| 12 | BleachBit | sistema |  | store |  | <https://portableapps.com/apps/utilities/bleachbit_portable> |  | 0xc41768 (0x840b68) | 0x46da59 |
| 13 | Everything | file | sì | store |  | <https://portableapps.com/apps/utilities/everything-portable> |  | 0xc41860 (0x840c60) | 0x46e55a |
| 14 | WinDirStat | file | sì | store |  | <https://portableapps.com/apps/utilities/windirstat_portable> |  | 0xc41958 (0x840d58) | 0x46e564 |
| 15 | 7-Zip | file | sì | store |  | <https://portableapps.com/apps/utilities/7-zip_portable> |  | 0xc41a50 (0x840e50) | 0x46a22f |
| 16 | WinMerge | file |  | store |  | <https://portableapps.com/apps/utilities/winmerge_portable> |  | 0xc41b48 (0x840f48) | 0x46ce05 |
| 17 | Rapid CRC Unicode | file |  | store |  | <https://portableapps.com/apps/utilities/rapid-crc-unicode-portable> |  | 0xc41c40 (0x841040) | 0x47386a |
| 18 | Explorer++ | file |  | store |  | <https://portableapps.com/apps/utilities/explorerplusplus_portable> | alias: `Explorer++Portable`, `Explorer++` | 0xc41d38 (0x841138) | 0x46e56e |
| 19 | Rufus | usb | sì | store |  | <https://portableapps.com/apps/utilities/rufus-portable> |  | 0xc41e30 (0x841230) | 0x46a234 |
| 20 | Ventoy | usb |  | store |  | <https://portableapps.com/apps/utilities/ventoy-portable> |  | 0xc41f28 (0x841328) | 0x46adb6 |
| 21 | PuTTY | rete | sì | store |  | <https://portableapps.com/apps/internet/putty_portable> |  | 0xc42020 (0x841420) | 0x46a239 |
| 22 | WinSCP | rete | sì | store |  | <https://portableapps.com/apps/internet/winscp_portable> |  | 0xc42118 (0x841518) | 0x46adbc |
| 23 | Angry IP Scanner | rete | sì | store |  | <https://portableapps.com/apps/utilities/angry-ip-scanner-portable> |  | 0xc42210 (0x841610) | 0x472a95 |
| 24 | WinMTR | rete |  | store |  | <https://portableapps.com/apps/utilities/winmtr_portable> |  | 0xc42308 (0x841708) | 0x46adc2 |
| 25 | TCPView | rete |  | store |  | <https://portableapps.com/apps/utilities/tcpview-portable> |  | 0xc42400 (0x841800) | 0x46bcff |
| 26 | KeePassXC | sicurezza | sì | store |  | <https://portableapps.com/apps/utilities/keepassxc-portable> |  | 0xc424f8 (0x8418f8) | 0x46da62 |
| 27 | VeraCrypt | sicurezza |  | store |  | <https://portableapps.com/apps/security/veracrypt-portable> |  | 0xc425f0 (0x8419f0) | 0x46da6b |
| 28 | Trellix Stinger | sicurezza |  | store |  | <https://portableapps.com/apps/security/trellix-stinger-portable> | alias: `McAfeeStingerPortable`, `Trelix Stinger`, `McAfee Stinger` | 0xc426e8 (0x841ae8) | 0x471e7f |
| 29 | Notepad++ | documenti | sì | store |  | <https://portableapps.com/apps/development/notepadpp_portable> | alias: `Notepad++Portable`, `Notepad++` | 0xc427e0 (0x841be0) | 0x46da74 |
| 30 | Sumatra PDF | documenti | sì | store |  | <https://portableapps.com/apps/office/sumatra_pdf_portable> |  | 0xc428d8 (0x841cd8) | 0x46f0af |
| 31 | NAPS2 | documenti |  | store |  | <https://portableapps.com/apps/graphics_pictures/naps2-portable> |  | 0xc429d0 (0x841dd0) | 0x46a243 |
| 32 | PDF Arranger | documenti |  | store |  | <https://portableapps.com/apps/office/pdf-arranger-portable> |  | 0xc42ac8 (0x841ec8) | 0x46fba4 |
| 33 | LibreOffice | documenti |  | store |  | <https://portableapps.com/apps/office/libreoffice_portable> |  | 0xc42bc0 (0x841fc0) | 0x46f0ba |
| 34 | ShareX | documenti |  | store |  | <https://portableapps.com/apps/graphics_pictures/sharex-portable> |  | 0xc42cb8 (0x8420b8) | 0x46adce |
| 35 | Firefox | internet |  | store |  | <https://portableapps.com/apps/internet/firefox_portable> | alias: `Mozilla Firefox` | 0xc42db0 (0x8421b0) | 0x46bd06 |
| 36 | Google Chrome | internet |  | store |  | <https://portableapps.com/apps/internet/google_chrome_portable> |  | 0xc42ea8 (0x8422a8) | 0x4707a0 |
| 37 | Thunderbird | internet |  | store |  | <https://portableapps.com/apps/internet/thunderbird_portable> | alias: `Mozilla Thunderbird` | 0xc42fa0 (0x8423a0) | 0x46f0c5 |
| 38 | VLC | internet |  | store |  | <https://portableapps.com/apps/music_video/vlc_portable> | alias: `VLC Media Player` | 0xc43098 (0x842498) | 0x469888 |
| 39 | RAMMap | sistema |  | store |  | <https://portableapps.com/node/58309> |  | 0xc43190 (0x842590) | 0x46add4 |
| 40 | System Informer | sistema |  | store |  | <https://portableapps.com/node/70793> |  | 0xc43288 (0x842688) | 0x471eac |
| 41 | grepWin | file |  | store |  | <https://portableapps.com/apps/utilities/grepwin-portable> |  | 0xc43380 (0x842780) | 0x46bd0d |
| 42 | FileZilla | rete |  | store |  | <https://portableapps.com/node/57960> |  | 0xc43478 (0x842878) | 0x46da7d |
| 43 | MicroSIP | rete |  | store |  | <https://portableapps.com/node/57879> |  | 0xc43570 (0x842970) | 0x46ce0d |
| 44 | JPEGView | documenti |  | store |  | <https://portableapps.com/node/57779> |  | 0xc43668 (0x842a68) | 0x46ce15 |
| 45 | paint.net | documenti |  | store |  | <https://portableapps.com/apps/graphics_pictures/paintdotnet-portable> | alias: `paint.net`, `Paint.NET`, `PaintDotNet` | 0xc43760 (0x842b60) | 0x46da86 |
| 46 | Draw.io | documenti |  | store |  | <https://portableapps.com/apps/graphics_pictures/drawio-portable> | alias: `Draw.io`, `drawio`, `diagrams.net` | 0xc43858 (0x842c58) | 0x46bd14 |
| 47 | PhotoRec | recupero | sì | sito (CGSecurity) | sì | <https://www.cgsecurity.org/wiki/TestDisk_Download> | exe: `qphotorec_win.exe`, `photorec_win.exe` | 0xc43950 (0x842d50) | 0x46ce1d |
| 48 | TestDisk | recupero |  | sito (CGSecurity) | sì | <https://www.cgsecurity.org/wiki/TestDisk_Download> | exe: `testdisk_win.exe` | 0xc43a48 (0x842e48) | 0x46ce25 |
| 49 | Disk2vhd | recupero |  | sito (Microsoft Sysinternals) | sì | <https://learn.microsoft.com/sysinternals/downloads/disk2vhd> | exe: `disk2vhd64.exe`, `disk2vhd.exe` | 0xc43b40 (0x842f40) | 0x46ce2d |
| 50 | BlueScreenView | diagnosi |  | sito (NirSoft) | sì | <https://www.nirsoft.net/utils/blue_screen_view.html> | exe: `BlueScreenView.exe` | 0xc43c38 (0x843038) | 0x4712e2 |
| 51 | BatteryInfoView | diagnosi |  | sito (NirSoft) |  | <https://www.nirsoft.net/utils/battery_information_view.html> | exe: `BatteryInfoView.exe` | 0xc43d30 (0x843130) | 0x471eca |
| 52 | FullEventLogView | diagnosi |  | sito (NirSoft) |  | <https://www.nirsoft.net/utils/full_event_log_view.html> | exe: `FullEventLogView.exe` | 0xc43e28 (0x843228) | 0x472af5 |
| 53 | Prime95 | diagnosi |  | sito (GIMPS) |  | <https://www.mersenne.org/download/> | exe: `prime95.exe` | 0xc43f20 (0x843320) | 0x46bd22 |
| 54 | Snappy Driver Installer Origin | sistema |  | sito (Glenn Delahoy) | sì | <https://www.glenn.delahoy.com/snappy-driver-installer-origin/> | exe: `SDIO_x64_R*.exe`, `SDIO_R*.exe` | 0xc44018 (0x843418) | 0x47dc3b |
| 55 | DriverStore Explorer | sistema |  | sito (lostindark) | sì | <https://github.com/lostindark/DriverStoreExplorer/releases/latest> | exe: `Rapr.exe` | 0xc44110 (0x843510) | 0x476100 |
| 56 | HxD | file |  | sito (Maël Hörz) |  | <https://mh-nexus.de/en/hxd/> | exe: `HxD64.exe`, `HxD32.exe`, `HxD.exe` | 0xc44208 (0x843608) | 0x46988b |
| 57 | H2testw | usb |  | sito (c't (heise)) |  | <https://www.heise.de/download/product/h2testw-50539> | exe: `h2testw.exe` | 0xc44300 (0x843700) | 0x46bd30 |
| 58 | USBDeview | usb |  | sito (NirSoft) |  | <https://www.nirsoft.net/utils/usb_devices_view.html> | exe: `USBDeview.exe` | 0xc443f8 (0x8437f8) | 0x46daaa |
| 59 | Wireshark | rete |  | sito (Wireshark Foundation) |  | <https://www.wireshark.org/download.html> | alias: `WiresharkPortable64`, `WiresharkPortable`, `Wireshark Portable`; exe: `WiresharkPortable64.exe`, `WiresharkPortable.exe` | 0xc444f0 (0x8438f0) | 0x46dab3 |
| 60 | WifiInfoView | rete |  | sito (NirSoft) |  | <https://www.nirsoft.net/utils/wifi_information_view.html> | exe: `WifiInfoView.exe` | 0xc445e8 (0x8439e8) | 0x46fbc8 |
| 61 | Tftpd64 | rete |  | sito (Ph. Jounin) |  | <https://github.com/PJO2/tftpd64/releases> | exe: `tftpd64.exe` | 0xc446e0 (0x843ae0) | 0x46bd37 |
| 62 | RustDesk | remoto |  | sito (RustDesk) |  | <https://github.com/rustdesk/rustdesk/releases/latest> | exe: `rustdesk*.exe` | 0xc447d8 (0x843bd8) | 0x46ce3d |
| 63 | mRemoteNG | remoto |  | sito (mRemoteNG) |  | <https://github.com/mRemoteNG/mRemoteNG/releases> | exe: `mRemoteNG.exe` | 0xc448d0 (0x843cd0) | 0x46dabc |
| 64 | Microsoft Safety Scanner | sicurezza |  | sito (Microsoft) | sì | <https://learn.microsoft.com/defender-endpoint/safety-scanner-download> | alias: `mssPortable`; exe: `msert*.exe` | 0xc449c8 (0x843dc8) | 0x4794ec |

Numeri che tornano con il LEGGIMI e con il codice:

| Dato | Valore ricavato | Riscontro |
|---|---|---|
| Programmi | 64 | LEGGIMI riga 172; lunghezza della slice a 0xc247f8 |
| Essenziali | 16: CrystalDiskInfo, CPU-Z, HWMonitor, Process Explorer, Autoruns, Everything, WinDirStat, 7-Zip, Rufus, PuTTY, WinSCP, Angry IP Scanner, KeePassXC, Notepad++, Sumatra PDF, PhotoRec | LEGGIMI righe 172-173 |
| Categorie | 10 | LEGGIMI righe 173-174; slice a 0xc247d8 |
| Dallo store | 46 | LEGGIMI riga 182 |
| Dal sito del produttore | 18 | LEGGIMI riga 199 |
| Come amministratore | 7: PhotoRec, TestDisk, Disk2vhd, Snappy Driver Installer Origin, DriverStore Explorer, BlueScreenView, Microsoft Safety Scanner | LEGGIMI righe 220-222, stessi nomi |
| Etichetta «open source» / «gratuito» | 40 / 24 | bool +0x70; `app.js.txt` riga 1095 |
| Dimensione `medio` («oltre 100 MB») | KeePassXC, Trellix Stinger, NAPS2, PDF Arranger, VLC | `app.js.txt` riga 1098 |
| Dimensione `grande` («centinaia di MB») | LibreOffice, ShareX, Firefox, Google Chrome, Thunderbird, paint.net, Draw.io, Wireshark | `app.js.txt` riga 1099 |
| Con alias | 10: Explorer++, Trellix Stinger, Notepad++, Firefox, Thunderbird, VLC, paint.net, Draw.io, Wireshark, Microsoft Safety Scanner | campo +0x90 |
| Con nomi di exe | i 18 dal sito | campo +0xd8 |
| Con titolo nello store scritto a parte | 5: Explorer++ («Explorer++ Portable»), Firefox («Mozilla Firefox, Portable Edition»), Thunderbird («Mozilla Thunderbird, Portable Edition»), VLC («VLC Media Player Portable»), paint.net («paint.net Portable») | campo +0x20 |
| Data dell'elenco | «novembre 2026» | stringa a VA 0x871222 (offset 0x470822), copiata in `AppsView.checked` a 0x6e53e8-0x6e53ff; LEGGIMI riga 239; `app.js.txt` riga 1184 «Elenco preparato a …» |

## 6. Pagina ufficiale: come Vega costruisce il link

`main.(*Server).hAppsWeb` (0x6e94e0) risponde a `/api/apps/web` con `{ok, url}` e apre il browser con
`main.openExternal`. Secondo il valore di `what` (confronti a 0x6e954c-0x6e95c6):

- `piattaforma` → `https://portableapps.com/download` (VA 0x8808ef, offset 0x47feef, 33 byte): pulsante
  «Apri la pagina di download» (LEGGIMI riga 185).
- `elenco` → `https://portableapps.com/apps` (VA 0x87d8ba, offset 0x47ceba, 29 byte).
- `programma` + `id` → cerca l'ID nel catalogo; se il campo +0xa8 non è vuoto usa l'URL +0xc8, altrimenti
  `https://portableapps.com` (VA 0x879f1c, offset 0x47951c, 24 byte) + il percorso +0x60
  (0x6e9809-0x6e9840).
- Se `what` non è uno dei tre, o l'ID non è nel catalogo, l'indirizzo resta vuoto e risponde con errore 400
  «richiesta non valida» (test a 0x6e95e0, testo a VA 0x876b3c). Se il browser non si apre: errore 500
  «Non riesco ad aprire il browser: … . L'indirizzo è …» (VA 0x880910 e 0x874336, a 0x6e96e7-0x6e9737).

Per questo in `catalogo.json` la `url_pagina_ufficiale` dei 46 programmi dello store è
`https://portableapps.com` + `pagina_store`. Cinque usano un numero di nodo invece di `/apps/...`:
RAMMap (`/node/58309`), System Informer (`/node/70793`), FileZilla (`/node/57960`), MicroSIP
(`/node/57879`), JPEGView (`/node/57779`).

Nell'interfaccia (`app.js.txt` righe 1108-1122, funzione `web` a riga 1108): «Pagina ufficiale» per lo
store quando il programma manca, «Sito ufficiale» per i programmi dal sito (sia quando manca sia quando
c'è, per controllare la versione).

## 7. Come Vega riconosce un programma sulla penna

Funzioni: `main.locateApps` (0x6e4760) trova la cartella; `main.scanApps` (0x6e5240) la esamina;
`main.readApp` (0x6e34a0) legge ogni sottocartella; `main.normApp` (0x6e42e0) normalizza i nomi;
`main.matchExe` (0x6e4540) confronta i nomi di exe. Il LEGGIMI lo descrive alle righe 210-215 e 228-231.

1. **Cosa salta.** Nella cartella PortableApps: la cartella `PortableApps.com` (confronto senza maiuscole a
   0x6e56e0) è la Piattaforma: è installata se c'è `PortableApps.com\PortableAppsPlatform.exe` (0x6e5721-
   0x6e5754) e la versione viene da `App\AppInfo\appinfo.ini`, sezione `[Version]`, `DisplayVersion`
   (0x6e57b5-0x6e598b). Salta `CommonFiles` (0x6e5bbf-0x6e5bcb). Controlla anche `Start.exe`
   (0x6e5aa5-0x6e5b1a): a che cosa serva quel controllo non l'ho tracciato. Esamina al massimo 600 cartelle
   (`cmp rdx,0x258` a 0x6e5c20).
2. **Nome della cartella.** `readApp` toglie `Portable` dalla fine del nome della cartella, con le maiuscole
   esatte (confronto degli ultimi 8 byte a 0x6e3514-0x6e3532; se resterebbe vuoto tiene il nome intero):
   è la `key` del programma trovato (`main.foundApp`, VA 0x851be0: key, dir, id, name, desc, version, exe,
   icon, exeIcon, paf, noBiz, admin, where).
3. **Pacchetto PortableApps.** Se c'è `App\AppInfo\appinfo.ini` (percorso costruito a 0x6e366d-0x6e387b),
   `readApp` legge: `[Details]` `AppID`, `Name`, `Description` (0x6e38c6-0x6e3984); `[Version]`
   `DisplayVersion`, altrimenti `PackageVersion` (0x6e39c8-0x6e3a34); `[License]` `CommercialUse`: se vale
   `false` imposta `noBiz` (0x6e3a78-0x6e3aaf); `[Control]` `Start`, il programma da avviare
   (0x6e3ae0-0x6e3afb). I nomi sono scritti in minuscolo nell'exe (`details`, `appid`, `commercialuse`...):
   ne deduco che `main.parseINI` confronti senza maiuscole, ma non l'ho tracciato.
4. **Exe di una cartella.** `main.exeNames` (0x6e2c80) legge la cartella e tiene i file che passano
   `main.safeExeName` (0x6e28a0): nome non vuoto, al massimo 200 caratteri, senza `\/:*?"<>|`
   (VA 0x86e51f), che non inizia con il punto, con estensione `.exe` senza badare alle maiuscole
   (0x6e2965-0x6e2971); li ordina per nome in minuscolo (due `sort.Slice` con `strings.ToLower`).
   Per scegliere quale avviare, `main.bestExe` (0x6e3140) prende l'exe che senza estensione ha uno dei nomi
   indicati, per esempio quello della cartella (`strings.EqualFold` a 0x6e33e0); se non c'è, il primo che non
   inizia con `unins` e non contiene `uninstall` (0x6e3223-0x6e3254); se non c'è neanche quello, il primo.
5. **Cartelle senza pacchetto.** Una cartella senza `appinfo.ini` ma con degli exe diventa una
   `main.progDir` (VA 0x825a40: key, dir, exes; aggiunta a 0x6e5f35-0x6e5f40). Gli exe sciolti nella cartella
   PortableApps formano la `progDir` di chiave `*` (0x6e6112), al massimo 200 (`cmp rbx,0xc8` a 0x6e60e0).
   Esistono anche chiavi `cartella/sottocartella` (ricerca di `/` a 0x6e70c6 e 0x6e7194,
   `main.(*progDir).top` a 0x6e1d00): è il caso «ZIP estratto dentro una cartella» del LEGGIMI (righe
   210-211). La profondità massima non l'ho verificata.
6. **Chiavi del catalogo.** Per ogni voce del catalogo `scanApps` mette in una mappa le chiavi normalizzate
   di ID, nome, titolo nello store (calcolato come nella sezione 3) e di ogni alias (0x6e6780-0x6e68b5).
   `normApp`: tutto in minuscolo; toglie in fondo, ripetendo con `TrimSpace`, `", portable edition"`
   (VA 0x874ebc, 0x12 byte), `" portable edition"` (VA 0x874325, 0x11 byte) e `"portable"` (VA 0x86d8dd,
   8 byte); tiene solo `a-z`, `0-9` e `+`. Esempi provati con la mia copia della funzione:
   «Mozilla Firefox, Portable Edition» → `mozillafirefox`, «CrystalDiskInfoPortable» → `crystaldiskinfo`,
   «Notepad++Portable» → `notepad++`. Le chiavi di ogni programma sono in `riconoscimento.chiavi_normalizzate`.
7. **Confronto.** Un programma trovato corrisponde a una voce se `normApp(key)` è tra le chiavi, oppure se
   ha un AppID e `normApp(AppID)` è tra le chiavi, oppure se è un pacchetto PortableApps e `normApp(Name)` è
   tra le chiavi (0x6e7a96-0x6e7bf3).
8. **Nomi di exe (i 18 dal sito).** Se la voce ha nomi di exe e la corrispondenza non viene da un pacchetto
   PortableApps, la chiusura `scanApps.func2` (0x6e8480) cerca negli exe delle `progDir` quelli per cui
   `path.Match(minuscolo(nome nel catalogo), minuscolo(nome del file))` è vero (`matchExe`, 0x6e4540); tra più
   copie sceglie quella modificata più di recente (`os.Stat` e `time.Time.After`) e conta le copie
   (`AppView.copies`, etichetta «N copie: apro la più recente», `app.js.txt` riga 1100; LEGGIMI righe
   214-215). La versione mostrata accanto al nome la legge dal file exe (`main.exeInfoOf`, chiamata a
   0x6e69a2; LEGGIMI righe 211-212). L'ordine di precedenza tra due nomi della stessa voce (es.
   `HxD64.exe` e `HxD32.exe` presenti insieme) non l'ho tracciato.
9. **Fuori elenco.** I programmi non riconosciuti finiscono in «Altri programmi sulla penna»
   (`AppsView.others`): nome dal `Name` del pacchetto senza `", Portable Edition"` (0x6e6ece) e
   `" Portable"` (0x6e6f5d), altrimenti la chiave; ordinati per nome in minuscolo (`scanApps.func7`,
   0x6e7f40, con `sort.SliceStable` a 0x6e7569). Un exe sciolto che finisce in `.paf.exe` riceve la nota
   «Installatore in formato PortableApps: aprilo per installare o aggiornare il programma sulla penna.»
   (VA 0x89475f, offset 0x493d5f, 98 byte; assegnata a 0x6e793e-0x6e794a).
10. **Amministratore.** Il bool +0xf0 passa a `foundApp.admin`; all'avvio `main.(*Server).hAppsRun` legge
    `admin` e, se a Windows si risponde di no, risponde «Avvio annullato: alla richiesta di Windows è stato
    risposto di no.» (VA 0x88f472, offset 0x48ea72, usata a 0x6e911d). L'interfaccia mostra «come
    amministratore» (`app.js.txt` riga 1097; LEGGIMI righe 220-226). Come venga chiesta l'elevazione non
    l'ho tracciato.

## 8. Note speciali richieste

| Nota | Dove sta | Prova |
|---|---|---|
| HxD arriva con un programma che chiede dove metterlo | testo «quando» del record n. 56: «Lo ZIP «portable» contiene un programma che chiede dove metterlo: indica una cartella in PortableApps.» | offset 0x49446d; LEGGIMI righe 207-209 |
| Wireshark: stessa cosa, e Npcap | testo «quando» del record n. 59: «Scarica la voce «PortableApps» e installala in PortableApps. Per catturare serve Npcap sul PC.» | offset 0x493877; LEGGIMI righe 207-209 |
| Licenza non per uso in azienda | **non è nel catalogo**: è `noBiz`, letto da `[License] CommercialUse=false` del pacchetto installato | `readApp` 0x6e3a78-0x6e3aaf; `app.js.txt` riga 1101; LEGGIMI righe 233-237 |
| Avvertenze generali sulla licenza | piè di pagina dell'elenco: «"Gratuito" non vuol dire sempre libero per l'uso in azienda…» | `app.js.txt` riga 1184 |
| RustDesk: server pubblici | «Di serie passa dai server pubblici di RustDesk: in azienda conviene un server proprio.» | offset 0x4924ff |
| Microsoft Safety Scanner scade | «Ogni copia scade dopo 10 giorni: riscaricala prima di usarla. Non sostituisce l'antivirus.» | offset 0x492bcf |
| TestDisk nello ZIP di PhotoRec | «… Sta nello stesso ZIP di PhotoRec.» e stesso URL | offset 0x4918ef |
| Trellix Stinger e il vecchio nome | alias `McAfeeStingerPortable`, `Trelix Stinger` (scritto con una sola «l», così nell'exe), `McAfee Stinger` | campo +0x90 del record n. 28 |
| Nomi con jolly | SDIO (`SDIO_x64_R*.exe`, `SDIO_R*.exe`), RustDesk (`rustdesk*.exe`), Safety Scanner (`msert*.exe`) | campo +0xd8; esempio nella sezione 3 |

Le note di ogni programma sono in `note_speciali` di `catalogo.json`. Le ho scritte solo da fatti presenti
nel record o nel LEGGIMI, sempre con la fonte.

## 9. Icona

Il catalogo non contiene icone: nessun campo del record punta a un'immagine e tra le risorse PE ci sono solo
le 9 icone del programma stesso (gruppo 1), il manifest e la versione. L'icona di un programma la prende dal
programma installato: il primo che esiste tra `App\AppInfo\appicon_75.png`, `appicon_128.png`,
`appicon_32.png`, `appicon_16.png` (`readApp` 0x6e3d8d-0x6e3dde, ciclo di 4 a 0x6e3e28), altrimenti
l'icona dell'exe; l'interfaccia la chiede a `/api/apps/icon?key=…` solo se il programma è installato
(`app.js.txt` righe 1086-1092). Se manca mostra una sigla: le prime due lettere o cifre ASCII del nome
(`app.js.txt` riga 1085); la riporto in `sigla_senza_icona`.

## 10. Come l'interfaccia usa il catalogo (dalla pagina estratta)

`ui/app.js` è dentro l'exe (tabella di `embed.FS` in `.rdata` a VA 0x977898; file a offset 0x4d98a0,
106 552 byte, SHA-256 `29423b64fc6179b0aad5ca067eb7f3b9e9e9cd4da46ca7e2095131a9dc7814f2`), estratto in
`ui_estratta/app.js.txt`.

- Righe 1082-1125 (`appRow`): nome e versione, «a che cosa serve», «quando torna utile», dove sta
  (`PortableApps\…`), etichette (riga 1094 essenziale, 1095 open source o gratuito, 1096 «dal sito di …»,
  1097 come amministratore, 1098-1099 dimensione, 1100 copie, 1101 licenza), pulsanti «Apri», «Sito
  ufficiale», «Pagina ufficiale», stati «Da scaricare» e «Da reinstallare».
- Righe 1003-1033 (`showMissing`, «Che cosa manca sulla penna»): i mancanti dello store in ordine di
  titolo nello store con `localeCompare(…, 'it')` (riga 1005), «come li trovi nella Piattaforma scegliendo
  «Per Titolo»» (riga 1023), copia negli appunti una riga per programma con `\r\n` (riga 1013), pulsante per
  i soli essenziali (riga 1017); i mancanti dal sito in ordine di nome con il produttore (righe 1006, 1030).
- Righe 1127-1149: indice a sinistra con «Tutto l'elenco», «Essenziali», le 10 categorie, «Store
  PortableApps», «Sito del produttore», «Altri sulla penna»; filtro Tutti / Mancano / Ci sono; ricerca su
  nome, titolo nello store, produttore e testi (riga 1153).
- Riga 966: con la scheda aperta rilegge `/api/apps` ogni 4 secondi (LEGGIMI riga 231).

## 11. Controlli fatti

`strumento esporta` si ferma se uno di questi controlli non torna; l'ultima esecuzione (20/12/2026) ha
stampato «controlli superati: 64 programmi (46 store, 18 sito), 16 essenziali, 7 amministratore, 40 open
source, 10 categorie». `go vet` sul modulo: nessun avviso.

- 10 categorie e 64 programmi. In più `limitiCatalogo`, che parte da un record in mezzo all'array
  (0xc43950) e si allarga avanti e indietro finché i record restano validi, senza guardare l'intestazione
  della slice, trova esattamente la stessa estensione: 64 record da 0xc40cc0.
- Ogni chiave di categoria dei record è una delle 10.
- 46 store e 18 sito; 16 essenziali; 7 amministratore e proprio i 7 nomi del LEGGIMI.
- Ogni bool vale 0 o 1; i campi dei record dal sito e dello store rispettano le regole della sezione 3;
  la dimensione è solo vuota, `medio` o `grande`.
- La mia `normApp` dà i risultati attesi sugli esempi della sezione 7.
- Nessun indirizzo e-mail nei risultati.
- Controllo indipendente in Python, senza il lettore Go (`py/controllo.py`, eseguito con `python3 -I`):
  rilegge le due intestazioni di slice, i 64 record, i conteggi, i 7 nomi «come amministratore» e i 10
  testi citati con il loro indirizzo (URL di portableapps.com, «novembre 2026», suffissi di `normApp`,
  «richiesta non valida», caratteri vietati di `safeExeName`). Esito: ok.

## 12. Quello che non ho ricavato o che resta incerto

1. **Icona**: non esiste nel catalogo (sezione 9). Campo `icona` = `null` per tutti i 64, motivo in
   `campi_assenti.icona`.
2. **«Licenza: non per uso in azienda»**: non è un dato del catalogo; dipende dal pacchetto installato.
   Nessun programma dell'elenco ha un avviso di licenza scritto nel record. Campo
   `licenza_non_per_azienda` = `null`, motivo in `campi_assenti`.
3. **Nomi originali dei campi Go** del record del catalogo: il tipo non è nei metadati. I nomi in
   `catalogo.json` sono miei, scelti in base ai tag JSON di `main.AppView`.
4. **File sorgente**: la pclntab nomina `catalog.go` e `cats.go`, ma i dati statici non hanno righe di codice
   collegate: che il catalogo stesse proprio lì è probabile, non provato.
5. **Riconoscimento, dettagli non tracciati**: profondità massima delle sottocartelle esaminate; precedenza
   tra più nomi di exe della stessa voce; a che cosa serva il controllo di `Start.exe`; come `locateApps`
   sceglie l'unità e la cartella PortableApps (`main.locateApps` e `sortVolumes` non disassemblati a fondo);
   se `parseINI` ignora le maiuscole (dedotto, non visto).
6. **URL non verificati in rete**: sono quelli scritti nell'exe a novembre 2026. Non ho controllato che
   rispondano ancora, in particolare le 5 pagine `/node/NNNNN` dello store.
7. **Versioni dei programmi**: il catalogo non ne contiene; Vega le legge sulla penna (appinfo.ini o
   risorsa versione dell'exe).

## 13. Artefatti

Tutti in `/tmp/claude-0/s/562569850086/scratchpad/vega/recupero/catalogo/`:

| Percorso | Che cosa è |
|---|---|
| `catalogo.json` | i 64 programmi, campi richiesti più `confidenza`, `prova` (VA e offset di ogni campo) e `campi_assenti` (perché un campo è vuoto) |
| `catalogo.md` | lo stesso catalogo in forma leggibile, per categoria |
| `categorie.json` | le 10 categorie con le prove |
| `strumento/` | il lettore in Go (sola libreria standard) che produce tutto; `strumento esporta Vega.exe <cartella>` rifà i risultati con i controlli |
| `py/disasm.py`, `py/trova.py`, `py/controllo.py` | disassemblaggio annotato, ricerca di testi, controllo indipendente dei fatti del rapporto |
| `disasm/` | disassemblaggio annotato delle funzioni citate (`main.scanApps.s`, `main.readApp.s`, `main.Server.hAppsWeb.s`...) |
| `ui_estratta/` | `app.js.txt`, `index.html.txt`, `style.css.txt` estratti dall'exe |
| `intestazioni.txt`, `funzioni_tutte.txt`, `funzioni_main.txt`, `tipi_tutti.txt`, `strings_all.txt`, `grezzo_catalogo.json` | file di lavoro: intestazioni di stringa, funzioni, tipi, stringhe, prima decodifica |
| `tabella_rapporto.md`, `tabella_categorie.md` | tabelle generate da `catalogo.json` e incluse qui |
