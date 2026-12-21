# Catalogo della scheda «Programmi» del vecchio STARNET Vega

Generato da `strumento esporta` leggendo Vega.exe (sha256 76062470e007bf99591ac5a597daad633aa8b1f512448e0828ebd60781af072e). Ordine di visualizzazione: categorie nell'ordine sotto, e dentro ogni categoria l'ordine del catalogo (colonna #). Le prove complete (VA e offset di ogni campo) sono in catalogo.json.

## Diagnosi del PC (`diagnosi`, 11 programmi)

Capire com'è fatto il computer e se disco, memoria, batteria e temperature sono a posto.

### 1. CrystalDiskInfo

- ID: `CrystalDiskInfoPortable`; provenienza: store PortableApps
- Essenziale: sì; amministratore: no; licenza: open source
- A che cosa serve: Legge lo stato di salute (S.M.A.R.T.) di dischi e SSD: buono, a rischio, guasto.
- Quando torna utile: Guardalo prima di una copia: se il disco sta cedendo, salva subito le cartelle più importanti.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/crystaldiskinfo_portable>
- Titolo nello store («Per Titolo»): CrystalDiskInfo Portable
- Riconoscimento: chiavi `crystaldiskinfo`
- Prova: record a VA 0xc40cc0, offset nel file 0x8400c0

### 2. CPU-Z

- ID: `CPU-ZPortable`; provenienza: store PortableApps
- Essenziale: sì; amministratore: no; licenza: gratuito
- A che cosa serve: Dice che processore, scheda madre e memoria monta il PC, banco per banco.
- Quando torna utile: Prima di comprare RAM o di decidere se un PC regge un aggiornamento.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/cpu-z-portable>
- Titolo nello store («Per Titolo»): CPU-Z Portable
- Riconoscimento: chiavi `cpuz`
- Prova: record a VA 0xc40db8, offset nel file 0x8401b8

### 3. HWMonitor

- ID: `HWMonitorPortable`; provenienza: store PortableApps
- Essenziale: sì; amministratore: no; licenza: gratuito
- A che cosa serve: Mostra in diretta temperature, ventole e tensioni.
- Quando torna utile: PC che si spegne da solo o fa rumore: qui vedi se scalda troppo.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/hwmonitor-portable>
- Titolo nello store («Per Titolo»): HWMonitor Portable
- Riconoscimento: chiavi `hwmonitor`
- Prova: record a VA 0xc40eb0, offset nel file 0x8402b0

### 4. GPU-Z

- ID: `GPU-ZPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: gratuito
- A che cosa serve: Tutti i dati della scheda video: modello, memoria, temperatura, driver.
- Quando torna utile: Problemi con monitor, risoluzione o driver video.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/gpu-z-portable>
- Titolo nello store («Per Titolo»): GPU-Z Portable
- Riconoscimento: chiavi `gpuz`
- Prova: record a VA 0xc40fa8, offset nel file 0x8403a8

### 5. CrystalDiskMark

- ID: `CrystalDiskMarkPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Misura la velocità reale di dischi, SSD e penne USB.
- Quando torna utile: Per capire se una penna è lenta o se la porta USB lavora davvero in USB 3.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/crystaldiskmark_portable>
- Titolo nello store («Per Titolo»): CrystalDiskMark Portable
- Riconoscimento: chiavi `crystaldiskmark`
- Prova: record a VA 0xc410a0, offset nel file 0x8404a0

### 6. QuickMemoryTestOK

- ID: `QuickMemoryTestOKPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: gratuito
- A che cosa serve: Mette sotto sforzo la RAM per trovare banchi difettosi.
- Quando torna utile: Schermate blu, blocchi casuali, file che si rovinano senza motivo.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/quickmemorytestok-portable>
- Titolo nello store («Per Titolo»): QuickMemoryTestOK Portable
- Riconoscimento: chiavi `quickmemorytestok`
- Prova: record a VA 0xc41198, offset nel file 0x840598

### 7. WhyNotWin11

- ID: `WhyNotWin11Portable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Controlla punto per punto se il PC può passare a Windows 11 e che cosa manca.
- Quando torna utile: Per decidere quali PC si aggiornano e quali vanno sostituiti.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/whynotwin11-portable>
- Titolo nello store («Per Titolo»): WhyNotWin11 Portable
- Riconoscimento: chiavi `whynotwin11`
- Prova: record a VA 0xc41290, offset nel file 0x840690

### 50. BlueScreenView

- ID: `BlueScreenView`; provenienza: sito del produttore (dal sito di NirSoft)
- Essenziale: no; amministratore: sì; licenza: gratuito
- A che cosa serve: Elenca le schermate blu del PC: data, codice d'errore e driver che probabilmente le ha causate.
- Quando torna utile: PC che si riavvia da solo: vedi se la colpa è sempre dello stesso driver.
- Pagina ufficiale: <https://www.nirsoft.net/utils/blue_screen_view.html>
- Riconoscimento: chiavi `bluescreenview`; exe `BlueScreenView.exe`
- Prova: record a VA 0xc43c38, offset nel file 0x843038

### 51. BatteryInfoView

- ID: `BatteryInfoView`; provenienza: sito del produttore (dal sito di NirSoft)
- Essenziale: no; amministratore: no; licenza: gratuito
- A che cosa serve: Stato della batteria dei portatili: capacità di progetto e attuale, usura, cicli di carica.
- Quando torna utile: Per decidere se la batteria di un portatile è da cambiare.
- Pagina ufficiale: <https://www.nirsoft.net/utils/battery_information_view.html>
- Riconoscimento: chiavi `batteryinfoview`; exe `BatteryInfoView.exe`
- Prova: record a VA 0xc43d30, offset nel file 0x843130

### 52. FullEventLogView

- ID: `FullEventLogView`; provenienza: sito del produttore (dal sito di NirSoft)
- Essenziale: no; amministratore: no; licenza: gratuito
- A che cosa serve: Mostra in una sola tabella gli eventi di tutti i registri di Windows, con ricerca ed esportazione.
- Quando torna utile: Per vedere che cosa è successo sul PC intorno all'ora di un blocco o di un errore.
- Pagina ufficiale: <https://www.nirsoft.net/utils/full_event_log_view.html>
- Riconoscimento: chiavi `fulleventlogview`; exe `FullEventLogView.exe`
- Prova: record a VA 0xc43e28, offset nel file 0x843228

### 53. Prime95

- ID: `Prime95`; provenienza: sito del produttore (dal sito di GIMPS)
- Essenziale: no; amministratore: no; licenza: gratuito
- A che cosa serve: Mette il processore sotto sforzo massimo: se il PC è instabile, sbaglia i calcoli o si blocca.
- Quando torna utile: Con HWMonitor aperto, per scovare surriscaldamenti. Scegli «Just Stress Testing».
- Pagina ufficiale: <https://www.mersenne.org/download/>
- Riconoscimento: chiavi `prime95`; exe `prime95.exe`
- Prova: record a VA 0xc43f20, offset nel file 0x843320

## Recupero dati (`recupero`, 3 programmi)

Recuperare file e partizioni persi, fare l'immagine di un disco intero.

### 47. PhotoRec

- ID: `PhotoRec`; provenienza: sito del produttore (dal sito di CGSecurity)
- Essenziale: sì; amministratore: sì; licenza: open source
- A che cosa serve: Recupera file cancellati, o da dischi, penne e schede rovinati, riconoscendoli dal contenuto.
- Quando torna utile: Fai salvare i file recuperati su un'altra unità, mai su quella da cui li recuperi.
- Pagina ufficiale: <https://www.cgsecurity.org/wiki/TestDisk_Download>
- Riconoscimento: chiavi `photorec`; exe `qphotorec_win.exe`, `photorec_win.exe`
- Prova: record a VA 0xc43950, offset nel file 0x842d50

### 48. TestDisk

- ID: `TestDisk`; provenienza: sito del produttore (dal sito di CGSecurity)
- Essenziale: no; amministratore: sì; licenza: open source
- A che cosa serve: Ritrova partizioni sparite e ripara tabella delle partizioni e settori di avvio.
- Quando torna utile: Disco che risulta «non inizializzato» o vuoto. Sta nello stesso ZIP di PhotoRec.
- Pagina ufficiale: <https://www.cgsecurity.org/wiki/TestDisk_Download>
- Riconoscimento: chiavi `testdisk`; exe `testdisk_win.exe`
- Nota: Sta nello stesso ZIP di PhotoRec e ha la stessa pagina di download (testo «quando» e URL del record).
- Prova: record a VA 0xc43a48, offset nel file 0x842e48

### 49. Disk2vhd

- ID: `Disk2vhd`; provenienza: sito del produttore (dal sito di Microsoft Sysinternals)
- Essenziale: no; amministratore: sì; licenza: gratuito
- A che cosa serve: Fa l'immagine VHD di un disco intero mentre Windows è acceso.
- Quando torna utile: Per conservare un PC «com'è» prima di dismetterlo. Non lavora sui volumi con BitLocker attivo.
- Pagina ufficiale: <https://learn.microsoft.com/sysinternals/downloads/disk2vhd>
- Riconoscimento: chiavi `disk2vhd`; exe `disk2vhd64.exe`, `disk2vhd.exe`
- Prova: record a VA 0xc43b40, offset nel file 0x842f40

## Sistema e pulizia (`sistema`, 9 programmi)

Vedere che cosa gira su Windows, sistemare i driver, togliere quello che non serve.

### 8. Process Explorer

- ID: `ProcessExplorerPortable`; provenienza: store PortableApps
- Essenziale: sì; amministratore: no; licenza: gratuito
- A che cosa serve: Gestione attività potenziata, di Microsoft: ogni programma in esecuzione e i file che tiene aperti.
- Quando torna utile: File «in uso» che non si copia: dal menu Find cerchi il nome e scopri chi lo blocca.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/process-explorer-portable>
- Titolo nello store («Per Titolo»): Process Explorer Portable
- Riconoscimento: chiavi `processexplorer`
- Prova: record a VA 0xc41388, offset nel file 0x840788

### 9. Autoruns

- ID: `AutorunsPortable`; provenienza: store PortableApps
- Essenziale: sì; amministratore: no; licenza: gratuito
- A che cosa serve: Elenca tutto quello che parte da solo con Windows e permette di disattivarlo.
- Quando torna utile: PC lento all'avvio, o un programma indesiderato che torna sempre.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/autoruns-portable>
- Titolo nello store («Per Titolo»): Autoruns Portable
- Riconoscimento: chiavi `autoruns`
- Prova: record a VA 0xc41480, offset nel file 0x840880

### 10. Process Monitor

- ID: `ProcessMonitorPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: gratuito
- A che cosa serve: Registra in diretta ogni accesso a file e registro fatto dai programmi.
- Quando torna utile: Per capire perché un programma dà errore o «accesso negato».
- Pagina ufficiale: <https://portableapps.com/apps/utilities/process-monitor-portable>
- Titolo nello store («Per Titolo»): Process Monitor Portable
- Riconoscimento: chiavi `processmonitor`
- Prova: record a VA 0xc41578, offset nel file 0x840978

### 11. Revo Uninstaller

- ID: `RevoUninstallerPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: gratuito
- A che cosa serve: Disinstalla i programmi e ripulisce i resti che lasciano in giro.
- Quando torna utile: Quando la disinstallazione normale fallisce o lascia pezzi.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/revo_uninstaller_portable>
- Titolo nello store («Per Titolo»): Revo Uninstaller Portable
- Riconoscimento: chiavi `revouninstaller`
- Prova: record a VA 0xc41670, offset nel file 0x840a70

### 12. BleachBit

- ID: `BleachBitPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Cancella file temporanei, cache e cronologie per liberare spazio.
- Quando torna utile: Disco pieno prima di un aggiornamento. Controlla le voci prima di confermare.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/bleachbit_portable>
- Titolo nello store («Per Titolo»): BleachBit Portable
- Riconoscimento: chiavi `bleachbit`
- Prova: record a VA 0xc41768, offset nel file 0x840b68

### 39. RAMMap

- ID: `RAMMapPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: gratuito
- A che cosa serve: Mostra come Windows sta usando la memoria fisica: processi, cache dei file, driver.
- Quando torna utile: PC con la RAM sempre piena senza un colpevole evidente in Gestione attività.
- Pagina ufficiale: <https://portableapps.com/node/58309>
- Titolo nello store («Per Titolo»): RAMMap Portable
- Riconoscimento: chiavi `rammap`
- Nota: La pagina dello store è indicata come numero di nodo di portableapps.com (/node/58309), non come /apps/...
- Prova: record a VA 0xc43190, offset nel file 0x842590

### 40. System Informer

- ID: `SystemInformerPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Gestione attività avanzata: processi, servizi, rete e disco, con grafici e ricerca degli handle.
- Quando torna utile: Alternativa open source a Process Explorer; è l'erede di Process Hacker.
- Pagina ufficiale: <https://portableapps.com/node/70793>
- Titolo nello store («Per Titolo»): System Informer Portable
- Riconoscimento: chiavi `systeminformer`
- Nota: La pagina dello store è indicata come numero di nodo di portableapps.com (/node/70793), non come /apps/...
- Prova: record a VA 0xc43288, offset nel file 0x842688

### 54. Snappy Driver Installer Origin

- ID: `SDIO`; provenienza: sito del produttore (dal sito di Glenn Delahoy)
- Essenziale: no; amministratore: sì; licenza: open source
- A che cosa serve: Trova e installa i driver che mancano, anche senza Internet se hai scaricato prima i pacchetti.
- Quando torna utile: I pacchetti di driver pesano decine di GB: scarica solo quelli che servono (rete, chipset).
- Pagina ufficiale: <https://www.glenn.delahoy.com/snappy-driver-installer-origin/>
- Riconoscimento: chiavi `sdio`, `snappydriverinstallerorigin`; exe `SDIO_x64_R*.exe`, `SDIO_R*.exe`
- Nota: Riconosciuto con un nome di exe con jolly: SDIO_x64_R*.exe, SDIO_R*.exe.
- Prova: record a VA 0xc44018, offset nel file 0x843418

### 55. DriverStore Explorer

- ID: `DriverStoreExplorer`; provenienza: sito del produttore (dal sito di lostindark)
- Essenziale: no; amministratore: sì; licenza: open source
- A che cosa serve: Elenca i driver non Microsoft presenti su Windows, li esporta in una cartella e toglie i vecchi.
- Quando torna utile: Prima di reinstallare un PC esporta i driver: non dovrai ricercarli uno per uno.
- Pagina ufficiale: <https://github.com/lostindark/DriverStoreExplorer/releases/latest>
- Riconoscimento: chiavi `driverstoreexplorer`; exe `Rapr.exe`
- Prova: record a VA 0xc44110, offset nel file 0x843510

## File e dischi (`file`, 8 programmi)

Cercare, confrontare, comprimere, capire che cosa occupa spazio.

### 13. Everything

- ID: `EverythingPortable`; provenienza: store PortableApps
- Essenziale: sì; amministratore: no; licenza: gratuito
- A che cosa serve: Trova qualsiasi file per nome in un istante, su tutto il disco.
- Quando torna utile: Quando qualcuno «non trova più» un documento.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/everything-portable>
- Titolo nello store («Per Titolo»): Everything Portable
- Riconoscimento: chiavi `everything`
- Prova: record a VA 0xc41860, offset nel file 0x840c60

### 14. WinDirStat

- ID: `WinDirStatPortable`; provenienza: store PortableApps
- Essenziale: sì; amministratore: no; licenza: open source
- A che cosa serve: Mostra a colpo d'occhio che cosa occupa lo spazio sul disco.
- Quando torna utile: Disco pieno: trovi subito le cartelle più pesanti. Utile anche per stimare una copia.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/windirstat_portable>
- Titolo nello store («Per Titolo»): WinDirStat Portable
- Riconoscimento: chiavi `windirstat`
- Prova: record a VA 0xc41958, offset nel file 0x840d58

### 15. 7-Zip

- ID: `7-ZipPortable`; provenienza: store PortableApps
- Essenziale: sì; amministratore: no; licenza: open source
- A che cosa serve: Apre e crea archivi compressi: ZIP, 7z, RAR (solo apertura), ISO e molti altri.
- Quando torna utile: Anche per creare archivi protetti da password.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/7-zip_portable>
- Titolo nello store («Per Titolo»): 7-Zip Portable
- Riconoscimento: chiavi `7zip`
- Prova: record a VA 0xc41a50, offset nel file 0x840e50

### 16. WinMerge

- ID: `WinMergePortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Confronta due file o due cartelle e mostra le differenze.
- Quando torna utile: Per controllare a mano che due cartelle siano davvero uguali.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/winmerge_portable>
- Titolo nello store («Per Titolo»): WinMerge Portable
- Riconoscimento: chiavi `winmerge`
- Prova: record a VA 0xc41b48, offset nel file 0x840f48

### 17. Rapid CRC Unicode

- ID: `RapidCRCUnicodePortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Calcola e verifica le impronte dei file (MD5, SHA-1, SHA-256).
- Quando torna utile: Per verificare che un file scaricato o copiato sia identico all'originale.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/rapid-crc-unicode-portable>
- Titolo nello store («Per Titolo»): Rapid CRC Unicode Portable
- Riconoscimento: chiavi `rapidcrcunicode`
- Prova: record a VA 0xc41c40, offset nel file 0x841040

### 18. Explorer++

- ID: `ExplorerPlusPlusPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Esplora file a schede, leggero, che non dipende da Esplora risorse.
- Quando torna utile: Quando Esplora risorse di Windows si blocca o va in crash.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/explorerplusplus_portable>
- Titolo nello store («Per Titolo»): Explorer++ Portable
- Riconoscimento: chiavi `explorerplusplus`, `explorer++`; alias `Explorer++Portable`, `Explorer++`
- Prova: record a VA 0xc41d38, offset nel file 0x841138

### 41. grepWin

- ID: `grepWinPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Cerca (e sostituisce) un testo dentro i file di una cartella, anche con espressioni regolari.
- Quando torna utile: Per trovare in quale file di log o di configurazione compare una parola.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/grepwin-portable>
- Titolo nello store («Per Titolo»): grepWin Portable
- Riconoscimento: chiavi `grepwin`
- Prova: record a VA 0xc43380, offset nel file 0x842780

### 56. HxD

- ID: `HxD`; provenienza: sito del produttore (dal sito di Maël Hörz)
- Essenziale: no; amministratore: no; licenza: gratuito
- A che cosa serve: Editor esadecimale: guarda byte per byte dentro file di qualsiasi dimensione, dischi e memoria.
- Quando torna utile: Lo ZIP «portable» contiene un programma che chiede dove metterlo: indica una cartella in PortableApps.
- Pagina ufficiale: <https://mh-nexus.de/en/hxd/>
- Riconoscimento: chiavi `hxd`; exe `HxD64.exe`, `HxD32.exe`, `HxD.exe`
- Nota: Arriva con un programma che chiede dove metterlo: indicare una cartella dentro PortableApps (LEGGIMI righe 207-209; testo «quando» del record).
- Prova: record a VA 0xc44208, offset nel file 0x843608

## Penne e dispositivi USB (`usb`, 4 programmi)

Preparare penne avviabili, provarle, vedere che cosa è stato collegato al PC.

### 19. Rufus

- ID: `RufusPortable`; provenienza: store PortableApps
- Essenziale: sì; amministratore: no; licenza: open source
- A che cosa serve: Crea penne USB avviabili da un file ISO: Windows, Linux, dischi di ripristino.
- Quando torna utile: Per reinstallare Windows o avviare un PC che non parte. Cancella la penna che gli indichi.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/rufus-portable>
- Titolo nello store («Per Titolo»): Rufus Portable
- Riconoscimento: chiavi `rufus`
- Prova: record a VA 0xc41e30, offset nel file 0x841230

### 20. Ventoy

- ID: `VentoyPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Prepara una penna su cui basta copiare più file ISO per avviarli da un menu.
- Quando torna utile: Attenzione: la preparazione cancella la penna scelta. Non usarla su questa.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/ventoy-portable>
- Titolo nello store («Per Titolo»): Ventoy Portable
- Riconoscimento: chiavi `ventoy`
- Prova: record a VA 0xc41f28, offset nel file 0x841328

### 57. H2testw

- ID: `H2testw`; provenienza: sito del produttore (dal sito di c't (heise))
- Essenziale: no; amministratore: no; licenza: gratuito
- A che cosa serve: Riempie una penna o una scheda di dati di prova e li rilegge: scopre capacità false e celle guaste.
- Quando torna utile: Da fare su ogni penna nuova prima di affidarle una copia. La pagina è in tedesco.
- Pagina ufficiale: <https://www.heise.de/download/product/h2testw-50539>
- Riconoscimento: chiavi `h2testw`; exe `h2testw.exe`
- Prova: record a VA 0xc44300, offset nel file 0x843700

### 58. USBDeview

- ID: `USBDeview`; provenienza: sito del produttore (dal sito di NirSoft)
- Essenziale: no; amministratore: no; licenza: gratuito
- A che cosa serve: Elenca i dispositivi USB collegati adesso e in passato, con numero di serie e date.
- Quando torna utile: Per capire quale penna è stata usata su un PC, o togliere un dispositivo che dà problemi.
- Pagina ufficiale: <https://www.nirsoft.net/utils/usb_devices_view.html>
- Riconoscimento: chiavi `usbdeview`; exe `USBDeview.exe`
- Prova: record a VA 0xc443f8, offset nel file 0x8437f8

## Rete (`rete`, 10 programmi)

Collegarsi agli apparati, trovare dispositivi, capire dove si perde la linea.

### 21. PuTTY

- ID: `PuTTYPortable`; provenienza: store PortableApps
- Essenziale: sì; amministratore: no; licenza: open source
- A che cosa serve: Terminale SSH, Telnet e seriale.
- Quando torna utile: Per collegarti a switch, router, firewall e server Linux.
- Pagina ufficiale: <https://portableapps.com/apps/internet/putty_portable>
- Titolo nello store («Per Titolo»): PuTTY Portable
- Riconoscimento: chiavi `putty`
- Prova: record a VA 0xc42020, offset nel file 0x841420

### 22. WinSCP

- ID: `WinSCPPortable`; provenienza: store PortableApps
- Essenziale: sì; amministratore: no; licenza: open source
- A che cosa serve: Trasferisce file via SFTP, SCP e FTP, con due pannelli affiancati.
- Quando torna utile: Per scaricare o caricare file su server e NAS.
- Pagina ufficiale: <https://portableapps.com/apps/internet/winscp_portable>
- Titolo nello store («Per Titolo»): WinSCP Portable
- Riconoscimento: chiavi `winscp`
- Prova: record a VA 0xc42118, offset nel file 0x841518

### 23. Angry IP Scanner

- ID: `AngryIPScannerPortable`; provenienza: store PortableApps
- Essenziale: sì; amministratore: no; licenza: open source
- A che cosa serve: Scansiona un intervallo di indirizzi IP e trova i dispositivi accesi in rete.
- Quando torna utile: Per trovare l'indirizzo di una stampante o di un apparato.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/angry-ip-scanner-portable>
- Titolo nello store («Per Titolo»): Angry IP Scanner Portable
- Riconoscimento: chiavi `angryipscanner`
- Prova: record a VA 0xc42210, offset nel file 0x841610

### 24. WinMTR

- ID: `WinMTRPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Unisce ping e traceroute: mostra in quale passaggio la linea rallenta o perde pacchetti.
- Quando torna utile: Rete lenta o collegamento che cade: lo lasci girare qualche minuto.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/winmtr_portable>
- Titolo nello store («Per Titolo»): WinMTR Portable
- Riconoscimento: chiavi `winmtr`
- Prova: record a VA 0xc42308, offset nel file 0x841708

### 25. TCPView

- ID: `TCPViewPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: gratuito
- A che cosa serve: Mostra in diretta le connessioni di rete aperte e quale programma le usa.
- Quando torna utile: Per vedere quale programma sta parlando con l'esterno.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/tcpview-portable>
- Titolo nello store («Per Titolo»): TCPView Portable
- Riconoscimento: chiavi `tcpview`
- Prova: record a VA 0xc42400, offset nel file 0x841800

### 42. FileZilla

- ID: `FileZillaPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Client FTP, FTPS e SFTP a due pannelli, con l'elenco dei siti salvati.
- Quando torna utile: Per chi lo preferisce a WinSCP o ha già un elenco di siti di FileZilla.
- Pagina ufficiale: <https://portableapps.com/node/57960>
- Titolo nello store («Per Titolo»): FileZilla Portable
- Riconoscimento: chiavi `filezilla`
- Nota: La pagina dello store è indicata come numero di nodo di portableapps.com (/node/57960), non come /apps/...
- Prova: record a VA 0xc43478, offset nel file 0x842878

### 43. MicroSIP

- ID: `MicroSIPPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Telefono SIP leggero per il PC: chiama e riceve come un interno del centralino.
- Quando torna utile: Per provare un interno o una linea VoIP senza toccare i telefoni.
- Pagina ufficiale: <https://portableapps.com/node/57879>
- Titolo nello store («Per Titolo»): MicroSIP Portable
- Riconoscimento: chiavi `microsip`
- Nota: La pagina dello store è indicata come numero di nodo di portableapps.com (/node/57879), non come /apps/...
- Prova: record a VA 0xc43570, offset nel file 0x842970

### 59. Wireshark

- ID: `Wireshark`; provenienza: sito del produttore (dal sito di Wireshark Foundation)
- Essenziale: no; amministratore: no; licenza: open source; dimensione: centinaia di MB
- A che cosa serve: Analizzatore di rete: cattura i pacchetti e li mostra protocollo per protocollo.
- Quando torna utile: Scarica la voce «PortableApps» e installala in PortableApps. Per catturare serve Npcap sul PC.
- Pagina ufficiale: <https://www.wireshark.org/download.html>
- Riconoscimento: chiavi `wireshark`, `wiresharkportable64`; alias `WiresharkPortable64`, `WiresharkPortable`, `Wireshark Portable`; exe `WiresharkPortable64.exe`, `WiresharkPortable.exe`
- Nota: Arriva con un programma che chiede dove metterlo: indicare una cartella dentro PortableApps (LEGGIMI righe 207-209; testo «quando» del record: voce «PortableApps» della pagina di download).
- Nota: Per catturare serve Npcap installato sul PC (testo «quando» del record).
- Nota: Etichetta «centinaia di MB» (dimensione «grande», app.js righe 1098-1099).
- Prova: record a VA 0xc444f0, offset nel file 0x8438f0

### 60. WifiInfoView

- ID: `WifiInfoView`; provenienza: sito del produttore (dal sito di NirSoft)
- Essenziale: no; amministratore: no; licenza: gratuito
- A che cosa serve: Mostra le reti Wi-Fi nei dintorni: canale, banda, potenza del segnale, standard e sicurezza.
- Quando torna utile: Per scegliere il canale o trovare zone scoperte. Su Windows 11 24H2 va attivata la posizione.
- Pagina ufficiale: <https://www.nirsoft.net/utils/wifi_information_view.html>
- Riconoscimento: chiavi `wifiinfoview`; exe `WifiInfoView.exe`
- Prova: record a VA 0xc445e8, offset nel file 0x8439e8

### 61. Tftpd64

- ID: `Tftpd64`; provenienza: sito del produttore (dal sito di Ph. Jounin)
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Server TFTP, DHCP, DNS, SNTP e Syslog in un solo programma.
- Quando torna utile: Per aggiornare il firmware di switch, telefoni e access point. Prendi lo ZIP «portable».
- Pagina ufficiale: <https://github.com/PJO2/tftpd64/releases>
- Riconoscimento: chiavi `tftpd64`; exe `tftpd64.exe`
- Prova: record a VA 0xc446e0, offset nel file 0x843ae0

## Assistenza remota (`remoto`, 2 programmi)

Collegarsi a un altro PC o farsi mostrare lo schermo di chi chiede aiuto.

### 62. RustDesk

- ID: `RustDesk`; provenienza: sito del produttore (dal sito di RustDesk)
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Assistenza remota open source: chi chiede aiuto ti detta ID e password e tu vedi il suo schermo.
- Quando torna utile: Di serie passa dai server pubblici di RustDesk: in azienda conviene un server proprio.
- Pagina ufficiale: <https://github.com/rustdesk/rustdesk/releases/latest>
- Riconoscimento: chiavi `rustdesk`; exe `rustdesk*.exe`
- Nota: Riconosciuto con un nome di exe con jolly: rustdesk*.exe.
- Prova: record a VA 0xc447d8, offset nel file 0x843bd8

### 63. mRemoteNG

- ID: `mRemoteNG`; provenienza: sito del produttore (dal sito di mRemoteNG)
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Raccoglie in una finestra a schede le connessioni RDP, VNC, SSH e Telnet, con l'elenco dei PC.
- Quando torna utile: Prendi lo ZIP «portable»: tiene elenco e impostazioni nella sua cartella, sulla penna.
- Pagina ufficiale: <https://github.com/mRemoteNG/mRemoteNG/releases>
- Riconoscimento: chiavi `mremoteng`; exe `mRemoteNG.exe`
- Prova: record a VA 0xc448d0, offset nel file 0x843cd0

## Sicurezza (`sicurezza`, 4 programmi)

Password, dati cifrati, secondo controllo antivirus.

### 26. KeePassXC

- ID: `KeePassXCPortable`; provenienza: store PortableApps
- Essenziale: sì; amministratore: no; licenza: open source; dimensione: oltre 100 MB
- A che cosa serve: Gestore di password: un archivio cifrato che si apre con una sola password principale.
- Quando torna utile: Le credenziali restano in un file cifrato sulla penna, non in chiaro.
- Pagina ufficiale: <https://portableapps.com/apps/utilities/keepassxc-portable>
- Titolo nello store («Per Titolo»): KeePassXC Portable
- Riconoscimento: chiavi `keepassxc`
- Nota: Etichetta «oltre 100 MB» (dimensione «medio», app.js righe 1098-1099).
- Prova: record a VA 0xc424f8, offset nel file 0x8418f8

### 27. VeraCrypt

- ID: `VeraCryptPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Crea «casseforti» cifrate, in un file o su un'intera unità, che si aprono solo con la password.
- Quando torna utile: Per portare in giro dati riservati. Sul PC servono i permessi di amministratore.
- Pagina ufficiale: <https://portableapps.com/apps/security/veracrypt-portable>
- Titolo nello store («Per Titolo»): VeraCrypt Portable
- Riconoscimento: chiavi `veracrypt`
- Prova: record a VA 0xc425f0, offset nel file 0x8419f0

### 28. Trellix Stinger

- ID: `TrellixStingerPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: gratuito; dimensione: oltre 100 MB
- A che cosa serve: Scanner antivirus a richiesta (l'ex McAfee Stinger): cerca e rimuove i malware più diffusi.
- Quando torna utile: Secondo parere su un PC sospetto. Non sostituisce l'antivirus installato.
- Pagina ufficiale: <https://portableapps.com/apps/security/trellix-stinger-portable>
- Titolo nello store («Per Titolo»): Trellix Stinger Portable
- Riconoscimento: chiavi `trellixstinger`, `mcafeestinger`, `trelixstinger`; alias `McAfeeStingerPortable`, `Trelix Stinger`, `McAfee Stinger`
- Nota: Alias per il vecchio nome McAfee Stinger; uno degli alias è scritto «Trelix Stinger» (una sola l), così com'è nel programma.
- Nota: Etichetta «oltre 100 MB» (dimensione «medio», app.js righe 1098-1099).
- Prova: record a VA 0xc426e8, offset nel file 0x841ae8

### 64. Microsoft Safety Scanner

- ID: `SafetyScanner`; provenienza: sito del produttore (dal sito di Microsoft)
- Essenziale: no; amministratore: sì; licenza: gratuito
- A che cosa serve: Scanner antimalware di Microsoft che non si installa: cerca e rimuove le minacce note.
- Quando torna utile: Ogni copia scade dopo 10 giorni: riscaricala prima di usarla. Non sostituisce l'antivirus.
- Pagina ufficiale: <https://learn.microsoft.com/defender-endpoint/safety-scanner-download>
- Riconoscimento: chiavi `safetyscanner`, `microsoftsafetyscanner`, `mss`; alias `mssPortable`; exe `msert*.exe`
- Nota: Riconosciuto con un nome di exe con jolly: msert*.exe.
- Prova: record a VA 0xc449c8, offset nel file 0x843dc8

## Documenti e immagini (`documenti`, 9 programmi)

Aprire, scansionare e sistemare documenti, immagini e schemi su PC che non hanno i programmi.

### 29. Notepad++

- ID: `NotepadPlusPlusPortable`; provenienza: store PortableApps
- Essenziale: sì; amministratore: no; licenza: open source
- A che cosa serve: Editor di testo per file di configurazione, log, script e CSV.
- Quando torna utile: Molto meglio del Blocco note quando devi leggere un log o correggere una configurazione.
- Pagina ufficiale: <https://portableapps.com/apps/development/notepadpp_portable>
- Titolo nello store («Per Titolo»): Notepad++ Portable
- Riconoscimento: chiavi `notepadplusplus`, `notepad++`; alias `Notepad++Portable`, `Notepad++`
- Prova: record a VA 0xc427e0, offset nel file 0x841be0

### 30. Sumatra PDF

- ID: `SumatraPDFPortable`; provenienza: store PortableApps
- Essenziale: sì; amministratore: no; licenza: open source
- A che cosa serve: Lettore PDF leggerissimo; apre anche ePub, XPS e DjVu.
- Quando torna utile: Per aprire un PDF su un PC senza lettore, senza installare nulla.
- Pagina ufficiale: <https://portableapps.com/apps/office/sumatra_pdf_portable>
- Titolo nello store («Per Titolo»): Sumatra PDF Portable
- Riconoscimento: chiavi `sumatrapdf`
- Prova: record a VA 0xc428d8, offset nel file 0x841cd8

### 31. NAPS2

- ID: `NAPS2Portable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source; dimensione: oltre 100 MB
- A che cosa serve: Scansiona da scanner o multifunzione e salva in PDF, anche ricercabile (OCR).
- Quando torna utile: Per provare uno scanner o digitalizzare documenti al volo.
- Pagina ufficiale: <https://portableapps.com/apps/graphics_pictures/naps2-portable>
- Titolo nello store («Per Titolo»): NAPS2 Portable
- Riconoscimento: chiavi `naps2`
- Nota: Etichetta «oltre 100 MB» (dimensione «medio», app.js righe 1098-1099).
- Prova: record a VA 0xc429d0, offset nel file 0x841dd0

### 32. PDF Arranger

- ID: `PDFArrangerPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source; dimensione: oltre 100 MB
- A che cosa serve: Unisce, divide, ruota e riordina le pagine dei PDF.
- Quando torna utile: Per sistemare un PDF senza programmi a pagamento.
- Pagina ufficiale: <https://portableapps.com/apps/office/pdf-arranger-portable>
- Titolo nello store («Per Titolo»): PDF Arranger Portable
- Riconoscimento: chiavi `pdfarranger`
- Nota: Etichetta «oltre 100 MB» (dimensione «medio», app.js righe 1098-1099).
- Prova: record a VA 0xc42ac8, offset nel file 0x841ec8

### 33. LibreOffice

- ID: `LibreOfficePortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source; dimensione: centinaia di MB
- A che cosa serve: Suite da ufficio completa: apre e modifica documenti Word, Excel e PowerPoint.
- Quando torna utile: Su PC senza Office.
- Pagina ufficiale: <https://portableapps.com/apps/office/libreoffice_portable>
- Titolo nello store («Per Titolo»): LibreOffice Portable
- Riconoscimento: chiavi `libreoffice`
- Nota: Etichetta «centinaia di MB» (dimensione «grande», app.js righe 1098-1099).
- Prova: record a VA 0xc42bc0, offset nel file 0x841fc0

### 34. ShareX

- ID: `ShareXPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source; dimensione: centinaia di MB
- A che cosa serve: Cattura lo schermo, in immagine o in video, e ci aggiunge frecce e note.
- Quando torna utile: Per documentare un errore o preparare istruzioni per i colleghi.
- Pagina ufficiale: <https://portableapps.com/apps/graphics_pictures/sharex-portable>
- Titolo nello store («Per Titolo»): ShareX Portable
- Riconoscimento: chiavi `sharex`
- Nota: Etichetta «centinaia di MB» (dimensione «grande», app.js righe 1098-1099).
- Prova: record a VA 0xc42cb8, offset nel file 0x8420b8

### 44. JPEGView

- ID: `JPEGViewPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source
- A che cosa serve: Visualizzatore di immagini veloce e leggero, con correzioni rapide.
- Quando torna utile: Per sfogliare foto e scansioni dove il visualizzatore di Windows non va.
- Pagina ufficiale: <https://portableapps.com/node/57779>
- Titolo nello store («Per Titolo»): JPEGView Portable
- Riconoscimento: chiavi `jpegview`
- Nota: La pagina dello store è indicata come numero di nodo di portableapps.com (/node/57779), non come /apps/...
- Prova: record a VA 0xc43668, offset nel file 0x842a68

### 45. paint.net

- ID: `PaintDotNetPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: gratuito; dimensione: centinaia di MB
- A che cosa serve: Editor di immagini semplice ma completo: ritagli, ridimensionamenti, livelli.
- Quando torna utile: Per sistemare al volo una foto o una schermata. Solo Windows 10 e 11 a 64 bit.
- Pagina ufficiale: <https://portableapps.com/apps/graphics_pictures/paintdotnet-portable>
- Titolo nello store («Per Titolo»): paint.net Portable
- Riconoscimento: chiavi `paintdotnet`, `paintnet`; alias `paint.net`, `Paint.NET`, `PaintDotNet`
- Nota: Etichetta «centinaia di MB» (dimensione «grande», app.js righe 1098-1099).
- Prova: record a VA 0xc43760, offset nel file 0x842b60

### 46. Draw.io

- ID: `DrawioPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source; dimensione: centinaia di MB
- A che cosa serve: Disegna schemi e diagrammi: reti, diagrammi di flusso, organigrammi.
- Quando torna utile: Per lo schema di rete da allegare a una relazione. Lavora senza Internet, su Windows 10 e 11.
- Pagina ufficiale: <https://portableapps.com/apps/graphics_pictures/drawio-portable>
- Titolo nello store («Per Titolo»): Draw.io Portable
- Riconoscimento: chiavi `drawio`, `diagramsnet`; alias `Draw.io`, `drawio`, `diagrams.net`
- Nota: Etichetta «centinaia di MB» (dimensione «grande», app.js righe 1098-1099).
- Prova: record a VA 0xc43858, offset nel file 0x842c58

## Internet e multimedia (`internet`, 4 programmi)

Browser e posta «puliti», audio e video.

### 35. Firefox

- ID: `FirefoxPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source; dimensione: centinaia di MB
- A che cosa serve: Browser completo che tiene profilo e cronologia sulla penna, non sul PC.
- Quando torna utile: Per provare un sito con un browser pulito, senza le estensioni dell'utente.
- Pagina ufficiale: <https://portableapps.com/apps/internet/firefox_portable>
- Titolo nello store («Per Titolo»): Mozilla Firefox, Portable Edition
- Riconoscimento: chiavi `firefox`, `mozillafirefox`; alias `Mozilla Firefox`
- Nota: Etichetta «centinaia di MB» (dimensione «grande», app.js righe 1098-1099).
- Prova: record a VA 0xc42db0, offset nel file 0x8421b0

### 36. Google Chrome

- ID: `GoogleChromePortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: gratuito; dimensione: centinaia di MB
- A che cosa serve: Chrome in versione portatile.
- Quando torna utile: Per capire se un problema su un sito dipende dal browser dell'utente.
- Pagina ufficiale: <https://portableapps.com/apps/internet/google_chrome_portable>
- Titolo nello store («Per Titolo»): Google Chrome Portable
- Riconoscimento: chiavi `googlechrome`
- Nota: Etichetta «centinaia di MB» (dimensione «grande», app.js righe 1098-1099).
- Prova: record a VA 0xc42ea8, offset nel file 0x8422a8

### 37. Thunderbird

- ID: `ThunderbirdPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source; dimensione: centinaia di MB
- A che cosa serve: Programma di posta portatile.
- Quando torna utile: Per controllare una casella senza configurare nulla sul PC.
- Pagina ufficiale: <https://portableapps.com/apps/internet/thunderbird_portable>
- Titolo nello store («Per Titolo»): Mozilla Thunderbird, Portable Edition
- Riconoscimento: chiavi `thunderbird`, `mozillathunderbird`; alias `Mozilla Thunderbird`
- Nota: Etichetta «centinaia di MB» (dimensione «grande», app.js righe 1098-1099).
- Prova: record a VA 0xc42fa0, offset nel file 0x8423a0

### 38. VLC

- ID: `VLCPortable`; provenienza: store PortableApps
- Essenziale: no; amministratore: no; licenza: open source; dimensione: oltre 100 MB
- A che cosa serve: Riproduce praticamente ogni formato audio e video.
- Quando torna utile: Per provare casse e cuffie o aprire un video che «non si apre».
- Pagina ufficiale: <https://portableapps.com/apps/music_video/vlc_portable>
- Titolo nello store («Per Titolo»): VLC Media Player Portable
- Riconoscimento: chiavi `vlc`, `vlcmediaplayer`; alias `VLC Media Player`
- Nota: Etichetta «oltre 100 MB» (dimensione «medio», app.js righe 1098-1099).
- Prova: record a VA 0xc43098, offset nel file 0x842498

