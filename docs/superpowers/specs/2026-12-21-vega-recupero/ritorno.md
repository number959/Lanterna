# STARNET Vega: rimettere i file sul PC nuovo («ritorno»)

Ricerca per il progetto del nuovo Vega, area «ritorno». Scritta il 20/12/2026.
Dice come funziona Windows 10/11 in ogni punto, cosa fanno gli strumenti di migrazione di
Microsoft (USMT) e cosa propongo come comportamento predefinito, che **non cancella mai nulla**.
In fondo ci sono le decisioni da prendere (§9), l'indice delle prove (§10) e quello che non sono
riuscito a ricavare (§11).

## 0. Come leggere le prove

- **Vega.exe** (8.966.656 byte, `/tmp/claude-0/s/562569850086/scratchpad/vega/estratto/Vega.exe`)
  l'ho letto solo staticamente: tabella pclntab di Go (Go 1.24.7, windows/amd64), stringhe,
  disassemblato con objdump. **Non l'ho mai eseguito.** Il sorgente non c'è: file e righe sono quelli
  che l'exe registra nella pclntab.
- Sigle:
  - `[LEGGIMI r. N]`: riga di `estratto/LEGGIMI.txt` (il LEGGIMI di Vega).
  - `[exe 0xNNN]`: offset nel file Vega.exe (stringhe e dati).
  - `[exe fn nome, VA 0x…, file 0x…, sorgente.go:righe]`: funzione Go. Per la sezione .text
    vale offset = VA − 0x400a00.
  - `[ISO file.py:N]`: sorgente di SalvaDati.iso, branch `penna-starnet`, commit `b506384`, cartella
    `app/salvadati/`. L'ho letto con `git show`, senza toccare il repository; le copie sono in
    `ritorno/sd_*.py.txt`.
  - `[launcher Api.cs:N]`: `launcher/src/Api.cs` dello stesso commit.
  - Le fonti esterne (Microsoft Learn e supporto Microsoft) hanno il link accanto.
- Una frase con una prova è un fatto letto. «(dedotto)» indica una mia conclusione, «(da verificare)»
  una cosa che non ho potuto confermare. **Non ho provato nulla su un Windows vero.**

## 1. In breve

1. Il vecchio Vega **non ha una funzione di ritorno.** Nell'exe «andata e ritorno» riguarda solo la
   prova di caricamento su MEGA [exe 0x4874b2, 0x4ef1ff]; «nuovo PC» compare solo nel consiglio su
   OneDrive [exe 0x49459c]. Il ritorno è tutto da progettare.
2. Sulla chiavetta ci sono **due formati di copia diversi**: quello del vecchio Vega (`C\Users\mario\…`,
   SHA-256, data di creazione e attributi conservati) e quello di SalvaDati.iso (una cartella per
   utente con nomi italiani, MD5, niente data di creazione, niente attributi). Il ritorno deve leggerli
   tutti e due (§2).
3. Il modo più sicuro: Vega aperto **senza amministratore dall'utente che userà il PC**. Si scrive nelle
   sue cartelle note (`SHGetKnownFolderPath` con token NULL), già risolte se sono su OneDrive o su un
   server. Il proprietario dei file è giusto e i permessi si ereditano (§3, §4).
4. Con un'elevazione «sopra la spalla» (utente standard e password dell'amministratore) il processo è
   dell'amministratore: i file finirebbero nel suo profilo. Il vecchio Vega controlla già l'utente della
   sessione con WTS [exe fn sessionUser]; il ritorno deve fermarsi in quel caso (§3).
5. **Mai sovrascrivere.** Un file uguale si salta; un file diverso, più nuovo o più vecchio, resta
   com'è e quello del PC vecchio arriva accanto con un nome nuovo, come fa USMT con `(1)` (§5).
6. Scrittura sicura: file temporaneo, poi rinomina **senza sostituzione**. In Go `os.Rename` sostituisce
   il file di destinazione, quindi non va usato per l'ultimo passo (§5, D8).
7. Prima i dati, poi le date (`SetFileTime`), alla fine gli attributi (sola lettura, nascosto,
   sistema). Per le copie della ISO la data di creazione non c'è: non si inventa (§5).
8. Non si rimettono AppData, NTUSER.DAT, UsrClass.dat, cache, `.ost`, file di blocco `~$` e, per
   impostazione, nemmeno la vecchia cartella OneDrive (§6).
9. Le cartelle fuori dal profilo (`D\Dati`) vanno per impostazione in
   `%USERPROFILE%\Dati dal PC vecchio\D\Dati`. Tornano in `D:\Dati` solo se D: è un disco fisso locale,
   non la chiavetta, e il tecnico conferma (§7).
10. Se le cartelle del PC nuovo sono su OneDrive, il ritorno **carica tutto nel cloud**: bisogna dirlo
    prima, con i GB, e chiedere (§3, D4).
11. Le copie su exFAT o FAT32 **perdono il «Mark of the Web»** (Microsoft: vale solo su NTFS). I file
    della cartella Download tornano senza la protezione di Office e di SmartScreen (§5, D22).
12. Velocità: 4 file alla volta, 2 se la sorgente è un disco meccanico o non si sa, i file grandi uno
    alla volta. Così fa già il vecchio Vega [exe fn pickThreads]. Per confronto, robocopy usa 8 thread
    con `/MT`. L'antivirus rallenta soprattutto i file piccoli (§8).

## 2. Cosa trova il ritorno sulla chiavetta

### 2.1 Copie del vecchio Vega

- **Nome della cartella:** `SalvaDati_<nome PC>_<AAAA-MM-GG>_<hhmm>` [LEGGIMI r. 32-43]. Prefisso
  `SalvaDati_` [exe 0x46e604], formato Go `2006-01-02_1504` [exe 0x471f6f]
  [exe fn backupFolderName, VA 0x712c40, file 0x312240, model.go:243-244]. Il formato resta per
  compatibilità con il launcher e con SalvaDati.iso [LEGGIMI r. 298-303].
- **Struttura:** il percorso originale, con la lettera dell'unità senza i due punti:
  `C\Users\mario\Desktop\…`, `C\Users\mario\Documents\…`, `D\Dati\…` [LEGGIMI r. 36-38]. Le cartelle
  di rete diventano `Rete\server\condivisione\…` (stringa `Rete\` [exe 0x46a2de]); la radice di
  un'unità si chiama «radice» [exe 0x46ae64]
  [exe fn destRelFor, VA 0x712880, file 0x311e80, model.go:193-218].
- **File accanto ai dati:** `Rapporto_SalvaDati.html` e `.txt` [LEGGIMI r. 39-40; exe 0x478674,
  0x47793f], `Verifica_SalvaDati.sha256` [LEGGIMI r. 41], `Elenco_problemi.csv` e
  `Caricamento_MEGA.txt` [LEGGIMI r. 42-43]. Il file delle impronte c'è **solo con la verifica
  completa**: «…e, con la verifica completa, Verifica_SalvaDati.sha256 con le impronte dei file»
  [exe 0x4e04ad]. La verifica rapida controlla solo presenza e dimensione [LEGGIMI r. 60-61].
- **Rapporto .txt:** UTF-8 con BOM (costante U+FEFF in writeTxt). Le righe sono, in ordine:
  `Esito: %s`, `PC di origine: %s`, `Utente: %s (amministratore: %s)`, `Inizio…`,
  `Destinazione: %s  (%s%s)`, `Verifica: %s`, `TOTALE: %s`, poi la sezione `CARTELLE SCELTE` con una
  riga `  %s` per cartella [exe fn (*Job).writeTxt, VA 0x71af20, file 0x31a520, report.go:70-236;
  stringhe estratte dal disassemblato, file `ritorno/writeTxt.dis`]. Copia non finita:
  «Esito: IN CORSO (la copia non è ancora terminata…» [exe 0x494614].
- **Impronte:** una riga `<64 cifre esadecimali> *<percorso relativo>` per file. Riscrivendo, Vega
  unisce le righe già presenti: tiene quelle lunghe almeno 66 caratteri, con lo spazio al 65° e
  l'asterisco al 66° [exe fn (*Job).writeManifest, VA 0x722b00, file 0x322100, report.go:289-330].
  Separatore nel percorso: probabilmente `\`, perché non ho visto né una costante `/` né `ToSlash`
  (da verificare).
- **Date:** `SetFileTime(handle, creazione se presente, accesso = modifica, modifica)`. Quindi la data
  di creazione si conserva e l'ultimo accesso diventa uguale all'ultima modifica
  [exe fn setHandleTimes, VA 0x717060, file 0x316660, plat_windows.go:144-151]. Sui primi 20 file
  Vega controlla la data scritta: se differisce di più di 2,01 s, la riscrive aprendo il file per
  percorso [exe fn setPathTimes, VA 0x717140, file 0x316740]. Il LEGGIMI conferma: «Si conservano
  le date di modifica e gli attributi (sola lettura, nascosto)» [LEGGIMI r. 45-47].
- **Attributi:** solo sola lettura, nascosto e sistema (maschera 0x7). L'archivio non si conserva
  [exe fn setAttrs, VA 0x717460, file 0x316a60; exe fn (*Job).applyDirAttrs, VA 0x6eabe0,
  file 0x2ea1e0, copy.go:84-92]. Prima di riscrivere un file nella copia Vega toglie la sola lettura
  [exe fn createDest, VA 0x6ecba0, file 0x2ec1a0, copy.go:314-331].
- **Esclusi di proposito** [exe fn fileRule, VA 0x727320, file 0x326920, scan.go:21-37;
  LEGGIMI r. 85-87]:
  - nella radice dell'unità: hiberfil.sys, pagefile.sys, swapfile.sys, dumpstack.log e
    dumpstack.log.tmp [exe 0x4739f1];
  - nella radice del profilo: i file che iniziano con ntuser.dat [exe 0x46e6d6], ntuser.ini e
    ntuser.pol;
  - usrclass.dat [exe 0x46fd18] sotto `\microsoft\windows` [exe 0x474570];
  - i file `~$` fino a 4096 byte, «File di blocco temporanei di Office» [exe 0x4863f9];
  - le cartelle $recycle.bin, config.msi, $winreagent, $windows.~bt e $windows.~ws.
- **Collegamenti:** le giunzioni e i link simbolici non si seguono [exe 0x4977aa, 0x47963c].
- **Flussi alternativi e permessi (ACL): non copiati** (dedotto). Nell'exe non ci sono `BackupRead`,
  `FindFirstStreamW` o `CopyFileEx`, e `SetNamedSecurityInfoW` compare solo come nome [exe 0x47734b].
- **OneDrive:** i file «solo online» si saltano per impostazione; un'opzione li scarica
  [LEGGIMI r. 82-84].
- **«Aggiorna la copia esistente»** [LEGGIMI r. 76]
  [exe fn (*Job).matchExisting, VA 0x729e00, file 0x329400, scan.go:300-359]. Un file è già presente
  se ha la stessa dimensione e la data di modifica entro 2,01 s (costante 0x77ce2a80 ns). Se la
  destinazione è FAT accetta anche una differenza di **1 h ± 2,01 s** (costante
  0xfffffcb9cf476000 = −3600 s). Il segnale «FAT» (Job+0x150) lo scrive Job.prepare a VA 0x6f2324
  (file 0x2f1924, job.go:271-428) dopo aver confrontato il nome del file system, in maiuscolo, con
  «FAT32», «FAT», «FAT16» e «FAT12». **exFAT non è compreso.**
- Il vecchio Vega non nomina mai `Verifica_SalvaDati.md5`: non ho trovato la stringa. Quindi (dedotto)
  non verifica le copie fatte da SalvaDati.iso.

### 2.2 Copie di SalvaDati.iso (versione avviabile)

- **Nome:** `SalvaDati_<PC>_<AAAA-MM-GG>_<hhmm>`, con `_2`, `_3`… se cade nello stesso minuto
  [ISO sd_copy.py:54-60].
- **Struttura:** `cartella copia / [prefisso] / part.dst` [ISO sd_copy.py:239]:
  - `<utente>/Desktop|Documenti|Download|Immagini|Video|Musica`, con i nomi italiani
    [ISO sd_windows.py:15-23, 458];
  - `<utente>/<etichetta> (cartella locale)`: i file rimasti nella vecchia cartella locale quando la
    cartella era reindirizzata [ISO sd_windows.py:461-470];
  - `<utente>/<nome della cartella OneDrive>`: i file OneDrive presenti sul PC, meno le cartelle note
    già copiate [ISO sd_windows.py:477-485];
  - `<utente>/Altre cartelle del profilo`, senza ntuser* e senza le cartelle che iniziano con il
    punto [ISO sd_windows.py:503-506];
  - `<utente>/Preferiti browser/…`: il file Bookmarks di Chrome, Edge, Brave e Opera; per Firefox
    tutto il profilo [ISO sd_windows.py:534, 543];
  - `<utente>/Posta/Outlook - file PST` (solo `.pst` da `AppData\Local\Microsoft\Outlook`),
    `Posta/Outlook - firme` e `Posta/Thunderbird` [ISO sd_windows.py:564-570];
  - `<utente>/Note adesive/…` [ISO sd_windows.py:588];
  - `Altre cartelle in C` [ISO sd_windows.py:615] e `Partizione <nome>` [ISO sd_windows.py:624];
  - la cartella pubblica come utente «Pubblica» [ISO sd_windows.py:334, 388];
  - il prefisso `<nome PC>/` o `<nome PC> (Windows.old)/` compare solo se si copiano più
    installazioni di Windows [ISO sd_model.py:312-326; sd_windows.py:204-205].
- **Impronte:** `Verifica_SalvaDati.md5` (MD5, 32 cifre), scritto solo se la verifica è attiva
  [ISO sd_copy.py:15, 209-210]. I percorsi usano `/`; le righe con `\` o un a capo nel nome si
  saltano [ISO sd_copy.py:406-410].
- **Rapporto:** solo `Rapporto_SalvaDati.txt` [ISO sd_copy.py:14]. Contiene le righe `Esito:`,
  `PC di origine:  …` e la sezione `CONTENUTO`, con `da: <percorso Windows>` per ogni voce
  [ISO sd_copy.py:479-530].
- **Date:** solo accesso e modifica (`os.utime`), quindi la data di creazione sulla chiavetta è quella
  della copia [ISO sd_copy.py:365]. Le date delle cartelle si rimettono alla fine
  [ISO sd_copy.py:225-229].
- **Attributi DOS: non rimessi.** Quelli NTFS si leggono solo per riconoscere i file cifrati con EFS
  [ISO sd_tree.py:25-28].
- **Ripresa:** un file è già presente se ha la stessa dimensione e la data entro 2,0 s
  [ISO sd_copy.py:306].

### 2.3 Confronto

| | Vecchio Vega | SalvaDati.iso |
|---|---|---|
| Struttura | `C\Users\<nome>\Documents\…` (nomi fisici inglesi) | `<utente>\Documenti\…` (nomi italiani) |
| Fuori dal profilo | `D\Dati\…`, `Rete\server\…` | `Altre cartelle in C`, `Partizione …` |
| Impronte | SHA-256, `\` (da verificare), solo con verifica completa | MD5, `/`, solo con verifica |
| Rapporto | .html e .txt | solo .txt |
| Data di creazione | conservata | data della copia |
| Ultimo accesso | = ultima modifica | originale |
| Attributi | sola lettura, nascosto, sistema | nessuno |
| Già presente | dimensione e data ±2,01 s (+1 h su FAT) | dimensione e data ±2,0 s |
| AppData | no (scelta predefinita [LEGGIMI r. 22-27]) | in parte: preferiti, PST, firme, Thunderbird, note |

### 2.4 Come le vede il launcher STARNET

Il launcher elenca solo le cartelle `SalvaDati_*` nella radice della chiavetta [launcher Api.cs:224].
Da nome e data ricava il PC con l'espressione `^SalvaDati_(.+)_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})$`
[launcher Api.cs:217]; se il nome non corrisponde, usa la data della cartella. Dal `.txt` legge
`Esito:`, `PC di origine:` e `TOTALE:` [launcher Api.cs:247-258]. Due conseguenze:

- una copia con un nome scelto dal tecnico (novità del nuovo Vega) **non compare nel launcher**;
- il suffisso `_2` della ISO non corrisponde all'espressione: il launcher ripiega sulla data della
  cartella (dedotto dal codice, non provato).

### 2.5 Fonti

Solo prove interne (§10).

## 3. Utente diverso e cartelle note

### Come funziona

- **Nome della cartella del profilo ≠ nome dell'utente.** Sul PC vecchio `C:\Users\mario`, sul nuovo
  `C:\Users\mario.rossi`. Con un account Microsoft la cartella prende le prime 5 lettere dell'e-mail
  (lo dicono solo risposte di Microsoft Q&A, non la documentazione:
  <https://learn.microsoft.com/answers/a/12256811>). Il vecchio Vega cerca il profilo principale con
  USERPROFILE, l'utente della sessione WTS, USERNAME e il prefisso `nome.`, per profili come
  `mario.PC` [exe fn primaryProfile, VA 0x73d100, file 0x33c700, tree.go:167-184]. L'elenco dei
  profili viene dal registro, ProfileList [exe 0x48b8fd] e ProfilesDirectory
  [exe fn profilesDir, VA 0x718d40, file 0x318340, plat_windows.go:363-420]. Vega salta Public e
  i profili senza NTUSER.DAT [exe fn listProfiles, VA 0x73cb40, file 0x33c140, tree.go:130-161]; nella
  lista ci sono anche `default user` e `defaultuser0` [exe 0x46fc1c].
- **Cartelle note.** `SHGetKnownFolderPath(FOLDERID_…, flag, hToken, …)` dà il percorso vero, compreso
  il reindirizzamento. Con `hToken = NULL` dà la cartella dell'utente del processo. Per un altro utente
  servono il suo token (TOKEN_QUERY e TOKEN_IMPERSONATE) e il suo hive del registro caricato; con
  `hToken = -1` dà l'utente predefinito (Default User), che serve solo agli amministratori
  (<https://learn.microsoft.com/windows/win32/api/shlobj_core/nf-shlobj_core-shgetknownfolderpath>).
  Il token di un altro utente connesso si ottiene con `WTSQueryUserToken`, ma solo da LocalSystem con
  SE_TCB_NAME, cioè da un servizio, non da un programma per quanto elevato
  (<https://learn.microsoft.com/windows/win32/api/wtsapi32/nf-wtsapi32-wtsqueryusertoken>).
- **Le cartelle note del vecchio Vega:** 7 GUID nella sezione dati [exe 0x7ba280-0x7ba2e0]: Desktop
  `B4BFCC3A-…`, Documenti `FDD39AD0-…`, Preferiti `1777F761-…`, Immagini `33E28130-…`, Musica
  `4BD8D571-…`, Video `18989B1D-…` e Download `374DE290-…`. Vega chiama `KnownFolderPath` con il
  token del processo e il flag 0x4000 (KF_FLAG_DONT_VERIFY), e segna come «reindirizzata» una
  cartella fuori dal profilo [exe fn redirectedFolders, VA 0x718fc0, file 0x3185c0,
  plat_windows.go:428-456]. I tipi di nodo sono `disco`, `profilo`, `pubblico`, `reindirizzata` e
  `altra` [exe 0x4dd957].
- **SalvaDati.iso** non ha token (gira da Linux): legge `User Shell Folders` e poi `Shell Folders` da
  NTUSER.DAT con hivex [ISO sd_windows.py:404-436]. È l'unico modo senza token, ma quelle chiavi non
  sono l'interfaccia documentata.
- **Elevazione.** Un amministratore lavora con il token filtrato. Un utente standard che chiede
  l'elevazione scrive la password di un amministratore, e il programma gira **come quell'account**
  (<https://learn.microsoft.com/windows/security/application-security/application-control/user-account-control/how-it-works>,
  <https://learn.microsoft.com/windows/win32/dxtecharts/user-account-control-for-game-developers>).
  In quel caso `SHGetKnownFolderPath(NULL)` restituisce i Documenti dell'amministratore. Il vecchio
  Vega confronta l'utente del processo con quello della sessione (`WTSQuerySessionInformationW`,
  classe WTSUserName = 5) [exe fn sessionUser, VA 0x718b40, file 0x318140, plat_windows.go:392-404]
  e si riavvia elevato con ShellExecute «runas» [exe fn relaunchElevated, VA 0x719a80,
  plat_windows.go:552-565]. `VEGA_PROVA_UTENTE` [exe 0x4739ad] sembra un modo di forzare l'utente
  nelle prove (dedotto).
- **OneDrive, spostamento delle cartelle note (KFM).** Desktop, Documenti e Immagini (con Screenshot
  e Rullino) possono stare dentro OneDrive; tutto quello che ci entra viene caricato, con effetti
  sulla rete (<https://learn.microsoft.com/sharepoint/redirect-known-folders>). Limiti di OneDrive:
  nomi non validi, come quelli che iniziano con `~$`; si consigliano al massimo 300.000 elementi
  sincronizzati; il percorso in SharePoint arriva al massimo a 400 caratteri; i `.pst` sono supportati
  ma sincronizzati meno spesso
  (<https://support.microsoft.com/office/restrictions-and-limitations-in-onedrive-and-sharepoint-64883a5d-228e-48f5-b3d2-eb39e07630fa>).
- **Reindirizzamento su server (Folder Redirection).** Le cartelle sono su `\\server\…`; File offline
  è attivo per impostazione
  (<https://learn.microsoft.com/windows-server/storage/folder-redirection/folder-redirection-rup-overview>).

### Cosa fanno gli strumenti di migrazione (USMT)

- ScanState raccoglie, LoadState rimette. MigUser.xml prende tutto il profilo (Documenti, Video,
  Musica, Immagini, Desktop, menu Start, Preferiti), le cartelle pubbliche e, sui dischi fissi, i file
  con certe estensioni (anche `.pst`). Migra anche gli ACL delle cartelle indicate
  (<https://learn.microsoft.com/windows/deployment/usmt/usmt-what-does-usmt-migrate>).
- Utenti diversi: LoadState li abbina **in modo esplicito**, con `/mu:vecchio:nuovo`; `/lac` crea gli
  account locali mancanti. Va eseguito come amministratore, altrimenti migra solo il profilo connesso
  (<https://learn.microsoft.com/windows/deployment/usmt/usmt-loadstate-syntax>; stessa pagina «What
  does USMT migrate»).
- **USMT supporta solo PC uniti a un dominio Active Directory, non quelli uniti a Microsoft Entra**
  (<https://learn.microsoft.com/windows/deployment/upgrade/windows-upgrade-and-migration-considerations>).
  Per i PC di casa e degli studi, i clienti di STARNET, non è una strada: anche per questo serve il
  ritorno di Vega (dedotto).

### Proposta

Vega si apre sul PC nuovo **senza amministratore, dall'utente che userà il PC**. Le destinazioni delle
cartelle note vengono da `SHGetKnownFolderPath(…, NULL)`. Se il processo è elevato e il suo utente è
diverso da quello della sessione, la destinazione «questo utente» si blocca con una spiegazione. Il
profilo vecchio si abbina all'utente nuovo in una schermata esplicita, mai per solo nome (D1-D3).

## 4. Scrivere nel profilo: il proprio e quello di un altro

### Come funziona

- **Il proprio profilo:** l'utente ha il controllo completo e scrive senza amministratore (dedotto dai
  permessi predefiniti del profilo; da verificare con `icacls` su un PC).
- **Proprietario dei file nuovi:** è il «default owner» del token che li crea
  (<https://learn.microsoft.com/windows/win32/secauthz/owner-of-a-new-object>). Per i membri del
  gruppo Administrators il sistema mette di solito come proprietario il **gruppo Administrators**, non
  l'utente
  (<https://learn.microsoft.com/windows/win32/ad/how-security-descriptors-are-set-on-new-directory-objects>;
  per i file: <https://learn.microsoft.com/windows-server/identity/ad-ds/manage/understand-security-groups>,
  «If members of the group create other objects, such as files, the default owner is the
  Administrators group»). Si cambia con il criterio «Oggetti di sistema: proprietario predefinito per
  gli oggetti creati dai membri del gruppo Administrators»
  (<https://learn.microsoft.com/dynamics-gp/installation/securityplanning>). Su Windows 10/11 client
  non ho trovato una pagina ufficiale con il valore predefinito (da verificare).
  - Conseguenza: un ritorno **elevato** nel proprio profilo crea file con proprietario
    «Administrators» (dedotto). L'accesso dell'utente resta, grazie ai permessi ereditati.
- **Impostare il proprietario:** con SE_RESTORE_NAME attivo o con WRITE_OWNER si può mettere come
  proprietario qualunque utente valido (stessa pagina «Owner of a New Object»). Il vecchio Vega attiva
  solo `SeBackupPrivilege` [exe 0x47399c; exe fn enablePrivilege, VA 0x7165a0, plat_windows.go:45-61];
  `SeRestorePrivilege` non c'è.
- **Permessi:** un file creato o copiato eredita i permessi della cartella che lo riceve. L'unica
  eccezione è lo spostamento nello stesso volume
  (<https://learn.microsoft.com/troubleshoot/windows-client/windows-security/permissions-on-copying-moving-files>).
  Sulla chiavetta exFAT o FAT32 non ci sono ACL né proprietari
  (<https://learn.microsoft.com/windows/win32/fileio/filesystem-functionality-comparison>), e il vecchio
  Vega non li copia neanche su NTFS (§2.1): il ritorno **non ha permessi da rimettere**.
- **Il profilo di un altro utente:** serve l'elevazione [LEGGIMI r. 81, per la copia; per il ritorno
  dedotto]. Il profilo esiste solo dopo il primo accesso (ProfileList; Vega vuole NTUSER.DAT
  [exe fn listProfiles]). Le sue cartelle note: vedi §3 (token o hive caricato). Caricare il suo
  NTUSER.DAT con `RegLoadKey` richiede SE_RESTORE_NAME e SE_BACKUP_NAME
  (<https://learn.microsoft.com/windows/win32/api/winreg/nf-winreg-regloadkeyw>). Se l'hive resta
  caricato, per esempio dopo un errore, il file resta bloccato (rischio dedotto, da verificare).
- **USMT:** LoadState elevato scrive in tutti i profili, abbinati con `/mu`.

### Proposta

- Il proprio profilo **senza elevazione**: proprietario giusto, permessi ereditati.
- Un altro utente solo per scelta esplicita, con Vega elevato, e solo se ha già un profilo. Per ogni
  file e cartella creati si imposta come proprietario quell'utente (SeRestorePrivilege). Non si carica
  il suo hive. Per sapere dove sono le sue cartelle note si legge `HKU\<SID>` solo se è connesso;
  altrimenti tutto va in `<suo profilo>\Dati dal PC vecchio`, e Vega dice dove.
- Nell'interfaccia: «Meglio entrare con l'account di quell'utente e fare il ritorno da lì» (D3).

## 5. Date, attributi, nomi, percorsi lunghi, file già presenti

### Date

- NTFS conserva le date in UTC; FAT le conserva in ora locale. Su FAT la creazione ha una risoluzione
  di 10 ms, la modifica di 2 s, l'ultimo accesso di un giorno. «L'unica garanzia sulla data di un file
  è che sia corretta quando si chiude l'handle che l'ha cambiata»
  (<https://learn.microsoft.com/windows/win32/sysinfo/file-times>). Le date di exFAT sono descritte in
  MS-FSA
  (<https://learn.microsoft.com/openspecs/windows_protocols/ms-fsa/4e3695bd-7574-4f24-a223-b4679c065b63>).
- `SetFileTime` vuole FILE_WRITE_ATTRIBUTES. Su FAT la data letta dopo può differire da quella scritta
  (<https://learn.microsoft.com/windows/win32/api/fileapi/nf-fileapi-setfiletime>).
- In Go `os.Chtimes` mette solo accesso e modifica; per la creazione serve `SetFileTime`, come fa il
  vecchio Vega [exe fn setHandleTimes] (dedotto dall'interfaccia di Go).
- Su FAT un cambio di fuso o di ora legale sposta le date di un'ora; robocopy ha `/FFT` per le date a
  2 s e `/DST` per le differenze di un'ora
  (<https://learn.microsoft.com/windows-server/administration/windows-commands/robocopy>). Il vecchio
  Vega tollera 1 h solo su FAT, non su exFAT [exe fn matchExisting; Job.prepare].
- USMT non dice niente di specifico sulle date (non l'ho trovato).

### Attributi

- La sola lettura **non vale sulle cartelle**
  (<https://learn.microsoft.com/windows/win32/fileio/file-attribute-constants>). Su una cartella
  segnala che va letto il suo `desktop.ini`, che dà nome tradotto e icona
  (<https://learn.microsoft.com/windows/win32/shell/how-to-customize-folders-with-desktop-ini>).
  KB5094126 (giugno 2026) avrebbe ristretto l'uso di `desktop.ini` scaricati o remoti (solo una
  risposta Q&A, <https://learn.microsoft.com/answers/a/12822842>; da verificare).
- Robocopy avverte: copiando dalla radice di un'unità, la cartella di destinazione prende gli
  attributi nascosto e sistema (pagina robocopy, «Remarks»).
- `CopyFileEx` conserva attributi e flussi alternativi e fallisce se la destinazione è nascosta o di
  sola lettura
  (<https://learn.microsoft.com/windows/win32/api/winbase/nf-winbase-copyfileexw>). Per il ritorno
  non serve: la sorgente su exFAT non ha flussi alternativi.
- USMT **non migra i file che sono insieme nascosti e di sistema** con GenerateDocPatterns
  (<https://learn.microsoft.com/windows/deployment/usmt/understanding-migration-xml-files>).
- EFS: un file cifrato copiato dal vecchio Vega mentre l'utente è connesso arriva in chiaro su exFAT
  (dedotto: exFAT non ha EFS). USMT per impostazione si ferma sui file cifrati
  (<https://learn.microsoft.com/windows/deployment/usmt/usmt-best-practices>). Il ritorno non cifra.

### Mark of the Web

«Mark of the Web only applies to files saved on an NTFS file system, not files saved to FAT32
formatted devices»
(<https://learn.microsoft.com/microsoft-365-apps/security/internet-macros-blocked>). Il contrassegno
è il flusso `Zone.Identifier` (ZoneId=3 = Internet), e exFAT e FAT32 non hanno flussi alternativi
(pagina «filesystem functionality comparison»). Il vecchio Vega non copia i flussi neanche su NTFS
(§2.1). Quindi i file della cartella Download tornano senza contrassegno: Office non blocca le loro
macro e SmartScreen non avvisa (dedotto da quella pagina).

### Percorsi lunghi e nomi

- MAX_PATH è 260 caratteri; con il prefisso `\\?\` si arriva a circa 32.767; da Windows 10 1607 c'è
  LongPathsEnabled con i programmi dichiarati compatibili
  (<https://learn.microsoft.com/windows/win32/fileio/maximum-file-path-limitation>). Molti programmi
  non aprono percorsi più lunghi di 260 (da verificare per Esplora file di Windows 11 recente).
- Il vecchio Vega usa `\\?\` e `\\?\UNC\` [exe 0x469bb9, 0x46cecd]. Il pacchetto `os` di Go aggiunge
  il prefisso da solo ai percorsi assoluti lunghi (comportamento della libreria, non provato qui).
- **La base cambia nel ritorno:** `C:\Users\mario\Documents` (24 caratteri) può diventare
  `C:\Users\mario.rossi\OneDrive\Documenti` (39). Un percorso che stava sotto i 260 caratteri può
  superarli.
- Nomi riservati (CON, PRN, AUX, NUL, COM1-9, LPT1-9), caratteri vietati `<>:"/\|?*` e 0-31, punti e
  spazi in fondo al nome
  (<https://learn.microsoft.com/windows/win32/fileio/naming-a-file>). Le copie del vecchio Vega vengono
  da Windows e di solito non ne hanno; quelle di SalvaDati.iso vengono da Linux e possono averne:
  la ISO ha una categoria «Nome non valido per il disco di destinazione» [ISO sd_copy.py:26].

### File già presenti

- USMT, se c'è un conflitto, **rinomina il file che arriva** in `NomeOriginale(1).estensione`
  (<https://learn.microsoft.com/windows/deployment/usmt/usmt-conflicts-and-precedence>).
- Robocopy `/XC /XN /XO` salta i file cambiati, più nuovi e più vecchi, cioè copia solo quelli che
  mancano (pagina robocopy).
- `CreateFileW` con CREATE_NEW fallisce se il file esiste già (ERROR_FILE_EXISTS)
  (<https://learn.microsoft.com/windows/win32/api/fileapi/nf-fileapi-createfilew>). `MoveFileExW`
  senza MOVEFILE_REPLACE_EXISTING non sostituisce un file che esiste
  (<https://learn.microsoft.com/windows/win32/api/winbase/nf-winbase-movefileexw>). In Go
  `os.Rename` **sostituisce** il file di destinazione
  (<https://pkg.go.dev/os#Rename>, «If newpath already exists and is not a directory, Rename replaces
  it»).

### Proposta

1. **File nuovo:** si scrive con un nome temporaneo (CREATE_NEW), poi si rinomina senza sostituzione.
2. **File che esiste ed è uguale** (stessa dimensione e data di modifica entro 2 s, o 1 h ± 2 s se
   la copia è su FAT): si salta e si conta come «già presente». È il criterio del vecchio Vega.
3. **File che esiste ed è diverso**, in qualunque verso: quello del PC nuovo resta com'è e quello del
   PC vecchio arriva come `nome (dal PC vecchio).ext`. Se un file con quel nome c'è già ed è uguale, si
   salta: così rifare il ritorno non crea doppioni.
4. **Ordine:** dati, poi date sullo stesso handle, chiusura, attributi. Per le copie della ISO la data
   di creazione resta quella del ritorno, come fa Esplora file.
5. **Percorsi:** quelli oltre 259 caratteri si scrivono comunque, ma vanno elencati in anteprima e
   nel rapporto.
6. **Nomi non validi:** si correggono (`_` al posto dei caratteri vietati, via i punti e gli spazi in
   fondo, `_` dopo i nomi riservati), si elencano e il file non si scarta mai.

Dettagli in D7-D13.

## 6. File da non rimettere

### Come funziona

- `NTUSER.DAT` è l'hive dell'utente, montato come HKCU
  (<https://learn.microsoft.com/windows/win32/shell/about-user-profiles>); `UsrClass.dat` sta in
  `AppData\Local\Microsoft\Windows`
  (<https://learn.microsoft.com/troubleshoot/windows-server/user-profiles-and-logon/desktop-location-unavailable>).
  Hanno senso solo nel loro profilo.
- **DPAPI:** «Typically, only a user with the same logon credential as the user who encrypted the
  data can decrypt the data. In addition, the encryption and decryption usually must be done on the
  same computer»
  (<https://learn.microsoft.com/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata>). Le password e i
  dati protetti con DPAPI che stanno in AppData non si leggono sul PC nuovo (dedotto: browser basati
  su Chromium e altri programmi usano DPAPI, da verificare programma per programma).
- **USMT** non migra le impostazioni delle app dello Store, quelle di versioni diverse dello stesso
  programma (salvo Office), stampanti, driver, password, eseguibili e DLL. Per i documenti esclude
  AppData (GenerateDocPatterns). Fonti: pagine «What does USMT migrate» e «Understanding migration XML
  files»; password: «USMT best practices».
- **Outlook:** il `.ost` è una cache che si ricrea, in `AppData\Local\Microsoft\Outlook`
  (<https://learn.microsoft.com/troubleshoot/outlook/synchronization/synchronization-issues-occur-in-outlook-owa>).
  Il `.pst` sta in `Documenti\File di Outlook` (2016 e successivi) o in AppData (versioni vecchie); il
  nuovo Outlook ha bisogno di Outlook classico per aprirlo
  (<https://support.microsoft.com/office/introduction-to-outlook-data-files-pst-and-ost-222eaf92-a995-45d9-bde2-f331f60e2790>).
  Un `.pst` o un `.ost` su un'unità rimovibile o di rete non è supportato
  (<https://learn.microsoft.com/troubleshoot/outlook/data-files/cannot-add-pst-or-ost-file-on-non-local-drive>).
- **OneDrive:** i file della vecchia cartella OneDrive tornano con l'accesso allo stesso account. Il
  vecchio Vega lo dice già: «In alternativa lasciali nel cloud: si ritrovano accedendo a OneDrive con
  lo stesso account dal nuovo PC» [exe 0x494579]. Riconosce la cartella dal percorso
  `\microsoft\onedrive\` [exe 0x476133].

### Proposta

| Cosa | Comportamento predefinito |
|---|---|
| NTUSER.DAT*, ntuser.ini, ntuser.pol, UsrClass.dat | mai (anche se nella copia ci fossero) |
| File `~$` fino a 4 KB, `Thumbs.db`, `ehthumbs.db` | mai (blocchi di Office e cache) |
| `desktop.ini` nella radice di una cartella nota esistente | si tiene quello del PC nuovo |
| File nascosti e di sistema insieme | no, elencati, con un'opzione per prenderli (come USMT) |
| AppData | mai nella AppData del PC nuovo; opzione «metti da parte» |
| `.ost` | mai (si ricrea) |
| `.pst` | sì, in una cartella locale (D16) |
| Preferiti dei browser, profilo Firefox, Note adesive (copie ISO) | messi da parte, con istruzioni (D16) |
| Vecchia cartella OneDrive | no, elencata nel rapporto; opzione «metti da parte» (D5) |

Ogni esclusione compare nel rapporto con numero di file e dimensione. **Nulla si cancella**: i file
restano sulla chiavetta.

## 7. Cartelle fuori dal profilo (D:\Dati e simili)

### Come funziona

- Nella copia del vecchio Vega una cartella `D:\Dati` diventa `D\Dati` [LEGGIMI r. 38; exe fn
  destRelFor]. Sul PC nuovo D: può mancare, essere un lettore di schede o un DVD, essere **la chiavetta
  stessa** o un altro disco (dedotto: le lettere si assegnano a ogni PC).
- Una cartella di rete diventa `Rete\server\…` [exe 0x46a2de]; il server può non esistere più.
- Una cartella creata nella radice di C: eredita i permessi di C:\, che di solito lasciano leggere
  tutti gli utenti del PC (da verificare con `icacls C:\`). Una cartella nel profilo la vedono solo
  l'utente e gli amministratori.
- USMT migra anche i file nella radice dei dischi fissi e i file con certe estensioni fuori dal
  profilo, ma non gli ACL delle cartelle fuori dal profilo (pagine «Understanding migration XML files»
  e «What does USMT migrate»).

### Proposta

Per impostazione: `%USERPROFILE%\Dati dal PC vecchio\<lettera>\<percorso>`, cioè sempre locale, mai in
OneDrive, senza amministratore e privato. «Nella stessa posizione» si può scegliere solo se:

- l'unità esiste ed è un disco fisso locale (`GetDriveTypeW` = DRIVE_FIXED);
- non è il volume da cui si legge la copia;
- ha spazio;
- il tecnico conferma, vedendo etichetta e dimensione dell'unità.

Le cartelle di rete non si riscrivono in rete per impostazione. La cartella pubblica (`C\Users\Public`
o «Pubblica») va per impostazione in `Dati dal PC vecchio\Pubblica`: se un utente standard possa
scrivere nelle cartelle pubbliche è da verificare (D17).

## 8. Velocità, antivirus, verifica

### Come funziona

- **Vecchio Vega:** quattro file piccoli alla volta (due se il disco del PC è meccanico), i file
  grandi uno alla volta, lettura anticipata; consiglia USB 3, SSD, exFAT o NTFS e non FAT32
  [LEGGIMI r. 246-252]. Il numero di file si sceglie da 1 a 16 (chiave `copie_in_parallelo=`
  [exe 0x4753da], campo Job+0x80); altrimenti decide seekPenalty con `\\.\X:` e DeviceIoControl
  0x2d1400 (IOCTL_STORAGE_QUERY_PROPERTY): 2 per un disco meccanico, 4 per gli altri
  [exe fn (*Job).pickThreads, VA 0x6f32a0, file 0x2f28a0, job.go:546-572; exe fn seekPenalty,
  VA 0x719480, plat_windows.go:460-493]. Il descrittore della penalità di ricerca c'è da Windows 7
  (<https://learn.microsoft.com/windows/win32/api/winioctl/ns-winioctl-device_seek_penalty_descriptor>).
  Se i box USB lo passano o no è da verificare.
- **Nel ritorno la sorgente è la chiavetta o il disco esterno** (spesso un disco meccanico USB) e la
  destinazione è l'SSD del PC nuovo. Il limite è la lettura dalla chiavetta (dedotto).
- **Robocopy:** `/MT` ha 8 thread come valore predefinito (da 1 a 128); `/J` copia senza cache ed è
  consigliato per i file molto grandi; `/R` predefinito 1.000.000 tentativi, `/W` 30 s; codici di
  uscita da 8 in su sono errori (pagina robocopy).
- **Antivirus:** con la protezione in tempo reale i file si analizzano prima dell'accesso
  (<https://learn.microsoft.com/defender-endpoint/mdav-scan-best-practices>). Il calcolo dell'impronta
  dei file grandi in copia costa
  (<https://learn.microsoft.com/defender-endpoint/troubleshoot-performance-issues>).
- **Accesso alle cartelle controllato:** protegge Documenti, Preferiti, Musica, Immagini, Video e le
  pubbliche, segue i reindirizzamenti, anche OneDrive, e blocca le app non attendibili per diffusione
  e reputazione
  (<https://learn.microsoft.com/defender-endpoint/controlled-folder-access-overview>). Per impostazione
  è spento (EnableControlledFolderAccess = 0)
  (<https://learn.microsoft.com/defender-endpoint/controlled-folder-access-configure>). Un Vega nuovo e
  poco diffuso può essere bloccato proprio nei Documenti (dedotto).
- **Verifica del vecchio Vega:** SHA-256 durante la lettura, poi rilettura dalla chiavetta senza la
  cache di Windows, una seconda copia e l'eliminazione della copia difettosa [LEGGIMI r. 52-59].

### Proposta

- File da leggere in parallelo, in base alla **sorgente**: 2 se è meccanica o non si sa, 4 se non è
  meccanica; manuale da 1 a 16. I file grandi uno alla volta e senza cache.
- Robocopy `/MT:8 /J` serve solo come riferimento nel collaudo, non come motore.
- Nessuna esclusione dell'antivirus. Se l'Accesso alle cartelle controllato blocca, Vega lo spiega
  con i nomi italiani dei menu.
- Impronta calcolata mentre si legge e confrontata con il file `.sha256` o `.md5` se c'è. Un file
  che non corrisponde non si rimette con il nome vero (D19).

## 9. Decisioni da prendere

Ogni decisione ha una proposta, il motivo e le fonti. «Prove» rimanda al §10.

### D1. Chi esegue il ritorno

- **Proposta:** il ritorno nel proprio profilo si fa con Vega **senza amministratore**, aperto
  dall'utente che userà il PC. Le destinazioni vengono da `SHGetKnownFolderPath(FOLDERID_…, 0, NULL)`.
  Se il processo è elevato e il suo utente è diverso da quello della sessione (WTS), la destinazione
  «questo utente» si blocca: Vega spiega e propone di riaprirsi senza elevazione o di scegliere
  l'utente in modo esplicito (D3).
- **Motivo:** con il token NULL si ha la cartella dell'utente del processo; con l'elevazione «sopra la
  spalla» quell'utente è l'amministratore. Elevati, i file nuovi avrebbero come proprietario il gruppo
  Administrators.
- **Fonti:** SHGetKnownFolderPath; UAC «how it works»; «How security descriptors are set on new
  directory objects»; «Active Directory security groups»; prove sessionUser [exe VA 0x718b40,
  plat_windows.go:392-404] e LEGGIMI r. 81.

### D2. Abbinare il profilo vecchio all'utente nuovo

- **Proposta:** una schermata elenca i profili della copia: `C\Users\<nome>` nel formato Vega,
  `<utente>\` nel formato ISO, e il nome nella riga `Utente:` del rapporto Vega. Per ciascuno il
  tecnico sceglie l'utente del PC nuovo. Preselezione: l'utente connesso se nella copia c'è un solo
  profilo. Nessun abbinamento silenzioso per nome; un profilo non abbinato non si rimette. Le
  cartelle sono abbinate così:
  - le 7 cartelle note (Desktop, Documenti, Download, Immagini, Musica, Video, Preferiti) vanno nelle
    cartelle note dell'utente nuovo. Formato Vega: nomi fisici `Desktop`, `Documents`, `Downloads`,
    `Pictures`, `Music`, `Videos`, `Favorites`; formato ISO: etichette `Desktop`, `Documenti`,
    `Download`, `Immagini`, `Musica`, `Video` [ISO sd_windows.py:15-23];
  - il resto del profilo vecchio va nello stesso percorso relativo del profilo nuovo, senza AppData
    e senza le cartelle OneDrive;
  - le radici copiate da fuori del profilo si possono assegnare a mano («questa era Documenti?»),
    con un suggerimento quando il nome somiglia a una cartella nota.
- **Motivo:** cartelle del profilo con nomi diversi; più profili nella stessa copia; nelle copie Vega
  una cartella reindirizzata compare come `D\Documenti` e solo il rapporto, in testo libero, dice
  cos'era. USMT abbina gli utenti in modo esplicito (`/mu`).
- **Fonti:** USMT LoadState (`/mu`); prove primaryProfile [exe VA 0x73d100], redirectedFolders
  [exe VA 0x718fc0], GUID [exe 0x7ba280-0x7ba2e0], writeTxt (`CARTELLE SCELTE`).

### D3. Ritorno nel profilo di un altro utente

- **Proposta:** solo per scelta esplicita, con Vega elevato, e solo per un utente con profilo già
  creato (ProfileList e NTUSER.DAT). Nessun `RegLoadKey` del suo hive. Le destinazioni:
  - se l'utente è connesso, le sue cartelle note da `HKU\<SID>\…\User Shell Folders`;
  - altrimenti tutto in `<suo profilo>\Dati dal PC vecchio`.
  Il proprietario di ogni file e cartella creati diventa quell'utente (SeRestorePrivilege). Un utente
  che non ha mai fatto l'accesso viene rifiutato («fallo entrare una volta»). Si consiglia sempre di
  fare il ritorno dal suo account.
- **Motivo:** `SHGetKnownFolderPath` vuole il token dell'utente e il suo hive; il token si ottiene
  solo da LocalSystem; `RegLoadKey` richiede due privilegi e lasciare un hive caricato è un rischio; i
  file creati da un amministratore non appartengono all'utente.
- **Fonti:** SHGetKnownFolderPath; WTSQueryUserToken; RegLoadKey; «Owner of a New Object»; la ISO
  legge User Shell Folders [ISO sd_windows.py:404-436].

### D4. Cartelle del PC nuovo dentro OneDrive

- **Proposta:** se una cartella nota di destinazione sta dentro OneDrive, prima di partire Vega mostra
  quanti file e GB verranno caricati e offre due scelte senza preselezione: «Rimetti nelle cartelle di
  OneDrive: verranno caricate nel cloud» oppure «Rimetti in `Dati dal PC vecchio`, sul PC». Avvisa
  anche oltre 300.000 elementi e per i percorsi più lunghi di 400 caratteri.
- **Motivo:** con KFM tutto viene caricato (spazio di OneDrive, rete, limiti). Sono dati privati: il
  cloud lo deve scegliere l'utente, come per M-Lab in Polaris.
- **Fonti:** «Redirect known folders»; «Restrictions and limitations in OneDrive and SharePoint».

### D5. La vecchia cartella OneDrive nella copia

- **Proposta:** per impostazione non si rimette. Il rapporto dice quanti file e quanti GB, e che
  tornano con l'accesso allo stesso account. L'opzione «metti da parte» la copia in
  `Dati dal PC vecchio\OneDrive`, fuori da OneDrive.
- **Motivo:** rimetterla dentro il nuovo OneDrive crea doppioni e conflitti con i file che scendono
  dal cloud; la copia resta comunque sulla chiavetta.
- **Fonti:** LEGGIMI r. 82-84; exe 0x494579, 0x476133; limiti di OneDrive.

### D6. Cartelle del PC nuovo su un server

- **Proposta:** se la destinazione è `\\server\…`, Vega avvisa e chiede. Si continua solo se il server
  risponde; in alternativa si sceglie `Dati dal PC vecchio`.
- **Motivo:** si scrive in rete, File offline è attivo, i permessi sono del server.
- **Fonti:** «Folder Redirection, Offline Files, and Roaming User Profiles overview».

### D7. Mai sovrascrivere: la regola dei file già presenti

- **Proposta:**

  | Situazione | Cosa fa Vega |
  |---|---|
  | Il file non c'è | lo crea (CREATE_NEW) |
  | C'è ed è uguale (dimensione e data ±2 s; ±1 h esatta se la copia è su FAT) | lo salta, «già presente» |
  | C'è ed è diverso, più nuovo o più vecchio | tiene il file del PC nuovo e scrive `nome (dal PC vecchio).ext`, poi `(dal PC vecchio 2)`… |
  | C'è già un `nome (dal PC vecchio…)` uguale | lo salta, così rifare il ritorno non crea doppioni |

  Nella prima versione non c'è l'opzione «sostituisci». Un'opzione «confronto completo» calcola
  l'impronta anche del file sul PC nuovo.
- **Motivo:** non si perde mai il file del PC nuovo. USMT rinomina in `(1)`; robocopy `/XC /XN /XO`
  copia solo i file che mancano; il criterio «uguale» è quello del vecchio Vega.
- **Fonti:** «USMT conflicts and precedence»; robocopy; «File times»; prova matchExisting
  [exe VA 0x729e00] e flag FAT [exe VA 0x6f2324].
- **Da decidere:** il testo del suffisso. `(dal PC vecchio)` è più chiaro di `(2)` (Esplora file) o
  `(1)` (USMT).

### D8. Scrittura con file temporaneo e rinomina senza sostituzione

- **Proposta:** si scrive in `<nome>.vega-parziale`, poi `MoveFileExW` **senza**
  MOVEFILE_REPLACE_EXISTING; se il nome nel frattempo è stato preso, vale D7. In Go niente `os.Rename`
  per l'ultimo passo. Un giornale della sessione registra i temporanei; alla ripresa si eliminano
  solo i `.vega-parziale` di quel giornale.
- **Motivo:** se la chiavetta si stacca non restano file troncati con il nome vero, e nessun file
  dell'utente viene toccato. Il vecchio Vega elimina già la propria copia difettosa [LEGGIMI r. 55-59].
- **Fonti:** CreateFileW; MoveFileExW; documentazione Go di `os.Rename`.

### D9. Date

- **Proposta:** si scrivono i dati, poi `SetFileTime` sullo stesso handle: creazione (solo per le
  copie Vega), ultimo accesso e ultima modifica presi dal file della chiavetta; poi si chiude. Come il
  vecchio Vega, si controllano i primi 20 file e, se serve, si riscrive per percorso. Le date delle
  cartelle create si rimettono alla fine; quelle delle cartelle già esistenti non si toccano.
  Per le copie della ISO la data di creazione resta quella del ritorno.
- **Motivo:** la data di modifica va scritta dopo i dati ed è garantita alla chiusura. Nelle copie
  della ISO la data di creazione è quella della copia: rimetterla sarebbe falso.
- **Fonti:** «File times»; SetFileTime; prove setHandleTimes [exe VA 0x717060] e ISO sd_copy.py:365.

### D10. Attributi

- **Proposta:** si rimettono solo sola lettura, nascosto e sistema, dopo le date. Mai archivio,
  cifrato o compresso. Le cartelle già esistenti, come Documenti, non cambiano attributi. Alle
  cartelle create si rimettono gli attributi della copia, tranne quelli di una radice di unità. Le
  cartelle di servizio, come `Dati dal PC vecchio`, non diventano mai nascoste o di sistema.
- **Motivo:** la sola lettura di una cartella attiva `desktop.ini`; robocopy segnala il caso della
  radice che diventa nascosta e di sistema. Il vecchio Vega copia proprio quei tre attributi.
- **Fonti:** «File attribute constants»; desktop.ini; robocopy; prova applyDirAttrs
  [exe VA 0x6eabe0, copy.go:84-92].

### D11. File nascosti e di sistema insieme

- **Proposta:** per impostazione non si rimettono; si elencano, con un'opzione per prenderli.
- **Motivo:** è la scelta di USMT; di solito sono file di servizio di Windows (dedotto).
- **Fonti:** «Understanding migration XML files».

### D12. Percorsi lunghi

- **Proposta:** si usano i percorsi `\\?\`. In anteprima si calcola la lunghezza finale con la nuova
  base. Oltre 259 caratteri il file si scrive comunque, con un avviso e l'elenco nel rapporto; dentro
  OneDrive oltre 400 caratteri si avvisa che non si sincronizzerà.
- **Motivo:** la base del percorso cambia da PC a PC; molti programmi non aprono percorsi lunghi.
- **Fonti:** «Maximum path length limitation»; limiti di OneDrive; prove 0x469bb9 e 0x46cecd.

### D13. Nomi non validi in Windows

- **Proposta:** il nome si corregge, il file non si scarta mai. I caratteri vietati diventano `_`, i
  punti e gli spazi in fondo si tolgono, un nome riservato prende `_`. Ogni rinomina va nel rapporto.
  Non si creano nomi non validi con `\\?\`.
- **Motivo:** le copie della ISO, fatte da Linux, possono avere nomi che Esplora file non sa aprire né
  cancellare.
- **Fonti:** «Naming files, paths, and namespaces»; ISO sd_copy.py:26.

### D14. Esclusioni fisse

- **Proposta:** la tabella del §6: NTUSER*, UsrClass.dat, `~$` fino a 4 KB, Thumbs.db, ehthumbs.db,
  `.ost`, `*.vega-parziale` e il `desktop.ini` della radice di una cartella nota esistente.
- **Motivo:** sono file legati al profilo o al PC, cache o blocchi.
- **Fonti:** «About user profiles»; pagina su UsrClass.dat; pagina Outlook sul `.ost`; prova fileRule
  [exe VA 0x727320].

### D15. AppData

- **Proposta:** non si scrive mai nella AppData del PC nuovo. Se la copia la contiene, l'opzione
  «metti da parte» la copia in `Dati dal PC vecchio\AppData (solo da consultare)` e spiega che le
  password salvate e altri dati protetti non funzionano su un altro PC.
- **Motivo:** DPAPI lega i dati all'utente e al PC; USMT migra solo le impostazioni di programmi noti
  e della stessa versione.
- **Fonti:** CryptProtectData; «What does USMT migrate»; LEGGIMI r. 22-27.

### D16. Posta e dati di programmi (soprattutto copie della ISO)

- **Proposta:**
  - `.pst`: in `Documenti\File di Outlook` se Documenti è locale; se Documenti è su OneDrive, in
    `%USERPROFILE%\File di Outlook (dal PC vecchio)`. Mai aperti dalla chiavetta. Se c'è solo il
    nuovo Outlook, Vega dice che serve Outlook classico.
  - Preferiti dei browser, profilo Firefox, firme e Note adesive: messi da parte in
    `Dati dal PC vecchio\…`, con istruzioni, mai scritti dentro i programmi.
  - Da decidere: convertire i file Bookmarks in un HTML importabile da ogni browser.
- **Motivo:** un `.pst` su un'unità rimovibile non è supportato e in OneDrive si sincronizza male;
  scrivere nei profili dei programmi vorrebbe dire sovrascrivere.
- **Fonti:** pagine Outlook (`.pst`, `.ost`, unità non locali); limiti di OneDrive; ISO
  sd_windows.py:534-594.

### D17. Cartelle fuori dal profilo, rete e cartella pubblica

- **Proposta:** per impostazione in `%USERPROFILE%\Dati dal PC vecchio\<lettera o Rete>\<percorso>`.
  «Nella stessa posizione» solo per un disco fisso locale diverso dalla chiavetta, con conferma (§7).
  La cartella pubblica in `Dati dal PC vecchio\Pubblica`; le cartelle pubbliche del PC nuovo solo su
  scelta. Alla fine Vega offre «Apri la cartella».
- **Motivo:** le lettere delle unità cambiano; la radice di C: è leggibile da tutti (da verificare);
  il profilo è privato e non chiede l'amministratore.
- **Fonti:** LEGGIMI r. 36-38; prove destRelFor [exe VA 0x712880] e `Rete\` [exe 0x46a2de];
  GetDriveTypeW.

### D18. Anteprima e spazio libero

- **Proposta:** prima di scrivere Vega mostra, per ogni destinazione: file, GB, già presenti,
  conflitti (con il nuovo nome), nomi corretti, percorsi lunghi ed esclusioni. Controlla lo spazio con
  `GetDiskFreeSpaceExW` (lo spazio disponibile per l'utente). Margine da decidere: io propongo il più
  grande tra 2 GB e il 5% del disco.
- **Motivo:** il tecnico decide prima, non dopo; un disco pieno a metà ritorno lascia il lavoro a
  metà.
- **Fonti:** GetDiskFreeSpaceExW
  (<https://learn.microsoft.com/windows/win32/api/fileapi/nf-fileapi-getdiskfreespaceexw>).

### D19. Verifica durante il ritorno

- **Proposta:**
  - Si calcola l'impronta mentre si legge dalla chiavetta e la si confronta con
    `Verifica_SalvaDati.sha256` (Vega) o `.md5` (ISO). Il lettore accetta `\` e `/`.
  - Un file con impronta diversa non si rimette con il nome vero: si segna «rovinato sulla
    chiavetta».
  - Senza file delle impronte si controlla solo la dimensione, e il rapporto lo dice.
  - L'opzione «rileggi i file scritti» rilegge senza cache, come la verifica completa.
- **Motivo:** la chiavetta è il punto debole; la verifica rapida non crea le impronte; la ISO salta i
  nomi con `\`.
- **Fonti:** LEGGIMI r. 52-61; prove writeManifest [exe VA 0x722b00] ed exe 0x4e04ad;
  ISO sd_copy.py:406-450.

### D20. Riconoscere le copie

- **Proposta:** una cartella di primo livello della chiavetta è una copia se contiene
  `Rapporto_SalvaDati.txt` o `Verifica_SalvaDati.sha256`/`.md5`: il prefisso non basta, perché il
  nuovo Vega lascerà scegliere il nome.
  - Il formato si riconosce dalle cartelle-lettera (Vega) o dalle cartelle-utente con nomi italiani
    (ISO).
  - Da `Esito:`, `PC di origine:` e `Utente:` si ricavano lo stato della copia e il nome del PC.
  - Con `INTERROTTA`, `IN CORSO` o `COMPLETATA CON ERRORI` si avvisa prima di partire.
  - **Da coordinare con l'area «nome della copia»:** oggi il launcher vede solo `SalvaDati_*`.
- **Motivo:** compatibilità con le copie vecchie e con quelle con nome scelto.
- **Fonti:** prove listCopies [exe VA 0x73f800, tree.go:304-360; stringhe 0x476da2, 0x46fd54,
  0x46e758]; launcher Api.cs:217-258; ISO sd_copy.py:56-92, 479-530.

### D21. Un indice leggibile dal programma, scritto dal nuovo Vega durante la copia

- **Proposta:** un file accanto al rapporto (nome da decidere) con:
  - la versione del formato e il PC di origine;
  - per ogni radice copiata: percorso originale, KNOWNFOLDERID se è una cartella nota, utente (nome e
    SID), se era reindirizzata o in OneDrive, lettera e tipo di unità;
  - in opzione, per ogni file, il contenuto di `Zone.Identifier`.
- **Motivo:** il vecchio Vega queste cose le sa durante la copia [exe fn redirectedFolders], ma le
  scrive solo nel rapporto, in testo libero. Il ritorno dovrebbe indovinarle.
- **Fonti:** prove redirectedFolders e writeTxt; exe 0x4753c7 («fuori dal profilo:») e 0x47873a
  («(cartella di OneDrive)»).

### D22. Mark of the Web

- **Proposta:** sulle destinazioni NTFS si rimette `Zone.Identifier` con ZoneId=3 ai file che
  arrivano dalla vecchia cartella Download, con un'opzione per spegnerlo. Con le copie del nuovo Vega
  si rimette esattamente il contrassegno salvato (D21).
- **Motivo:** su exFAT e FAT32 il contrassegno si perde; senza di esso Office non blocca le macro dei
  file presi da Internet.
- **Fonti:** «Macros from the internet are blocked by default in Office»; «File system functionality
  comparison».
- **Alternativa:** nessun contrassegno, solo un avviso nel rapporto. È meno sicura.

### D23. Velocità

- **Proposta:** come nel §8. Da 1 a 16 file alla volta (predefinito 2 o 4 secondo la sorgente), i file
  grandi uno alla volta e senza cache, nessuna esclusione dell'antivirus; nel collaudo si confronta
  con `robocopy /MT:8 /J` sugli stessi dati.
- **Motivo:** è il criterio provato dal vecchio Vega, applicato alla sorgente del ritorno.
- **Fonti:** LEGGIMI r. 246-252; prove pickThreads [exe VA 0x6f32a0] e seekPenalty [exe VA 0x719480];
  robocopy; pagine Defender.

### D24. Accesso alle cartelle controllato

- **Proposta:** se `WriteFile` o `CreateFile` falliscono con accesso negato dentro una cartella
  protetta e la funzione è attiva, Vega spiega come consentire l'app; non cambia nulla da solo.
- **Da decidere con STARNET:** firmare Vega.exe aiuterebbe la reputazione.
- **Fonti:** pagine «Controlled folder access overview» e «Configure».

### D25. Rapporto del ritorno

- **Proposta:** `Rapporto_ritorno_<PC nuovo>_<data>.txt` e `.html` nella cartella della copia, accanto
  agli altri rapporti, senza toccare i file della copia. Più un CSV delle azioni (creato, già
  presente, rinominato, escluso, rovinato, errore), con `;` e BOM come in Polaris. Se la chiavetta è
  in sola lettura, il rapporto va in `Dati dal PC vecchio`.
- **Motivo:** prova di cosa è stato fatto; serve anche a riprendere un ritorno interrotto.
- **Fonti:** LEGGIMI r. 39-43; regole dei testi in `CLAUDE.md` del repository.

## 10. Indice delle prove

### Vega.exe: funzioni

pclntab letta con lo strumento `ritorno/strumenti/pcln`.

| Funzione | VA | Offset nel file | Sorgente |
|---|---|---|---|
| (*Job).applyDirAttrs | 0x6eabe0 | 0x2ea1e0 | copy.go:84-92 |
| createDest | 0x6ecba0 | 0x2ec1a0 | copy.go:314-331 |
| (*Job).copyAttempt | 0x6ecda0 | 0x2ec3a0 | copy.go:342-467 |
| (*Job).prepare (flag FAT a 0x6f2324) | 0x6f16a0 | 0x2f0ca0 | job.go:271-428 |
| (*Job).pickThreads | 0x6f32a0 | 0x2f28a0 | job.go:546-572 |
| destRelFor | 0x712880 | 0x311e80 | model.go:193-218 |
| backupFolderName | 0x712c40 | 0x312240 | model.go:243-244 |
| enablePrivilege | 0x7165a0 | 0x315ba0 | plat_windows.go:45-61 |
| setHandleTimes | 0x717060 | 0x316660 | plat_windows.go:144-151 |
| setPathTimes | 0x717140 | 0x316740 | plat_windows.go (69-172, con codice in linea) |
| setAttrs | 0x717460 | 0x316a60 | plat_windows.go (69-183, con codice in linea) |
| isAdmin | 0x718ae0 | 0x3180e0 | plat_windows.go:380-386 |
| sessionUser | 0x718b40 | 0x318140 | plat_windows.go:392-404 |
| profilesDir | 0x718d40 | 0x318340 | plat_windows.go:363-420 |
| currentProfile | 0x718f80 | 0x318580 | plat_windows.go:423 |
| redirectedFolders | 0x718fc0 | 0x3185c0 | plat_windows.go:428-456 |
| seekPenalty | 0x719480 | 0x318a80 | plat_windows.go:460-493 |
| relaunchElevated | 0x719a80 | 0x319080 | plat_windows.go:552-565 |
| (*Job).writeTxt | 0x71af20 | 0x31a520 | report.go:70-236 |
| (*Job).writeManifest | 0x722b00 | 0x322100 | report.go:289-330 |
| fileRule | 0x727320 | 0x326920 | scan.go:21-37 |
| (*Job).matchExisting | 0x729e00 | 0x329400 | scan.go:300-359 |
| listProfiles | 0x73cb40 | 0x33c140 | tree.go:130-161 |
| primaryProfile | 0x73d100 | 0x33c700 | tree.go:167-184 |
| listCopies | 0x73f800 | 0x33ee00 | tree.go:304-360 |

### Vega.exe: istruzioni e costanti chiave

- **matchExisting:** a 0x72a061 e 0x72a0a9 `cmp …,0x77ce2a80` (2,01 s); a 0x72a072, 0x72a08f e
  0x72a0b9 `movabs r9,0xfffffcb9cf476000` (−3600 s); a 0x72a086 `cmp BYTE PTR [rcx+0x150],0x0` (flag
  FAT). Disassemblato in `ritorno/matchExisting.dis`.
- **prepare:** da 0x6f22a8 a 0x6f2315 i confronti con «FAT3»+«2», «FA»+«T», «FAT1»+«6» e
  «FAT1»+«2»; a 0x6f2324 `mov BYTE PTR [rdx+0x150],cl`.

### Vega.exe: stringhe

Offset nel file, letti con `ritorno/strumenti/cerca.py`.

| Offset | Testo (estratto) |
|---|---|
| 0x46e604 | `SalvaDati_` |
| 0x471f6f | `2006-01-02_1504` |
| 0x46a2de | `Rete\` |
| 0x46ae64 | `radice` |
| 0x469bb9, 0x46cecd | `\\?\`, `\\?\UNC\` |
| 0x4739f1 | `dumpstack.log.tmp` |
| 0x46e6d6 | `ntuser.dat` |
| 0x46fd18, 0x474570 | `usrclass.dat`, `\microsoft\windows` |
| 0x4863f9 | «File di blocco temporanei di Office» |
| 0x4977aa | «Sono collegamenti (giunzioni o link simbolici)… Vega non li segue…» |
| 0x47963c | «collegamento non seguito» |
| 0x47734b | `SetNamedSecurityInfoW` (solo nome) |
| 0x48b8fd | ProfileList |
| 0x46fc1c | `defaultuser0` |
| 0x4739ad, 0x47399c | `VEGA_PROVA_UTENTE`, `SeBackupPrivilege` |
| 0x4dd957 | `'disco','profilo','pubblico','reindirizzata','altra'` |
| 0x4753c7, 0x47873a | «fuori dal profilo:», «(cartella di OneDrive)» |
| 0x494579 | «In alternativa lasciali nel cloud…» |
| 0x476133 | `\microsoft\onedrive\` |
| 0x4753da | `copie_in_parallelo=` |
| 0x478674, 0x47793f | `Rapporto_SalvaDati.html`, `Rapporto_SalvaDati.txt` |
| 0x4e04ad | «…con la verifica completa, Verifica_SalvaDati.sha256…» |
| 0x476da2, 0x46fd54, 0x46e758 | «COMPLETATA CON ERRORI», «COMPLETATA (», «incompleta» |
| 0x494614 | «Esito: IN CORSO (la copia non è ancora terminata…» |
| 0x4874b2, 0x4ef1ff | «prova di andata e ritorno» (solo MEGA) |
| 0x49459c | «…accedendo a OneDrive con lo stesso account dal nuovo PC» |
| 0x7ba280-0x7ba2e0 | i 7 GUID delle cartelle note (sezione .data) |

### Altre prove

- **LEGGIMI:** righe 22-29, 32-43, 45-47, 52-62, 65-79 (76), 81, 82-84, 85-87, 246-257, 287-303,
  313-317.
- **SalvaDati.iso (commit b506384):**
  - sd_copy.py: 14-16, 19-32, 54-92, 209-239, 306, 365, 373, 406-450, 479-575;
  - sd_windows.py: 15-41, 204-205, 334, 388, 404-506, 534-628;
  - sd_model.py: 312-326; sd_tree.py: 25-28.
- **Launcher:** Api.cs 196-260 (217, 224, 242-258).

## 11. Cosa non sono riuscito a ricavare (incertezze)

1. **Nulla è provato su Windows.** Non ho scritto né eseguito codice di ritorno; tutte le proposte
   vanno collaudate su Windows 10 e 11 veri (in italiano), con exFAT, NTFS e FAT32.
2. **Separatore nel `.sha256` del vecchio Vega:** probabilmente `\` (nessun `/` o `ToSlash` visto in
   writeManifest), non confermato. Il lettore del ritorno deve accettare tutti e due.
3. **La riga `CARTELLE SCELTE` del rapporto:** il formato è `  %s`; non ho decodificato l'argomento,
   probabilmente il percorso originale.
4. **Proprietario predefinito degli oggetti creati da un amministratore elevato su Windows 10/11
   client:** le pagine trovate parlano di Active Directory e di Windows Server; la pagina del criterio
   non l'ho potuta aprire (404).
5. **Permessi predefiniti** di `C:\` (chi legge le cartelle create nella radice) e di
   `C:\Users\Public` (se un utente standard ci scrive): da verificare con `icacls`.
6. **Flussi alternativi e ACL** non copiati dal vecchio Vega: dedotto dall'assenza delle API, non da
   un file di prova.
7. **Nome della cartella del profilo con un account Microsoft** (prime 5 lettere dell'e-mail): solo
   risposte di Microsoft Q&A.
8. **KB5094126 e `desktop.ini`:** solo una risposta Q&A, effetto non verificato.
9. **I box USB** passano la richiesta della penalità di ricerca? Se no, il numero di file in parallelo
   cade sul valore «non si sa».
10. **Esplora file di Windows 11 e i percorsi oltre 260 caratteri:** non verificato; il prefisso
    automatico di Go nei percorsi lunghi non l'ho provato.
11. **DPAPI nei programmi** (quali dati di AppData sono davvero illeggibili altrove): ho la regola di
    DPAPI, non l'elenco programma per programma.
12. **L'elenco completo dei profili saltati** dal vecchio Vega: ho visto `default user` e
    `defaultuser0`, non tutto l'elenco.
13. **Il launcher e i nomi scelti dal tecnico:** dal codice risulta che non li vede (Api.cs:224); non
    l'ho provato. Lo stesso vale per il suffisso `_2` della ISO.
14. **Le date su exFAT** (fuso e risoluzione) non le ho lette nel dettaglio in MS-FSA. Che il vecchio
    Vega escluda exFAT dalla tolleranza di un'ora è un fatto; il motivo l'ho dedotto.

## 12. File di lavoro

Tutti in `/tmp/claude-0/s/562569850086/scratchpad/vega/recupero/ritorno/`:

- `strumenti/pcln/` (`go.mod`, `main.go`, binario `pcln`): lettore della pclntab, solo libreria
  standard di Go;
- `strumenti/cerca.py`: ricerca di stringhe con offset;
- `strumenti/dis.py`: disassemblato annotato di una funzione;
- `funzioni_main.txt` (514 funzioni `main.*`) e `funzioni_tutte.txt` (7993 funzioni);
- `writeTxt.dis` e `matchExisting.dis`: disassemblati usati come prova;
- `sd_copy.py.txt`, `sd_model.py.txt`, `sd_tree.py.txt`, `sd_windows.py.txt`: copie di lettura dei
  sorgenti di SalvaDati.iso (commit b506384).
