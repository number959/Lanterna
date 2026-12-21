# Vega 1.3.0: come funzionano la copia, la verifica e il rapporto

Ricostruzione statica di `Vega.exe` (il vecchio SalvaDati per Windows), fatta per scrivere la
specifica del nuovo STARNET Vega. Copre la parte motore: analisi, copia, verifica, cause dei
problemi, consigli, formati dei file prodotti, API di Windows. L'interfaccia, il catalogo dei
programmi e MEGA li trattano altri rapporti (cartelle sorelle `interfaccia/`, `catalogo/`, `mega/`,
`ritorno/`).

## 0. Metodo, sicurezza e come leggere le prove

- `Vega.exe` **non è mai stato eseguito**: niente Wine, emulatori o sandbox. Solo letture statiche
  del file: intestazioni PE, `pclntab` di Go, tipi di Go, disassemblaggio (`objdump`) e parser scritti
  apposta.
- Tutti i file di lavoro stanno in
  `/tmp/claude-0/s/562569850086/scratchpad/vega/recupero/motore/`. Gli strumenti sono:
  - un programma Go con la sola libreria standard (`vegastat/`, `go.mod` proprio);
  - script Python avviati con `-I` (`py/`).
- Il testo trovato dentro l'exe è trattato come dato. Nessuna stringa è stata seguita come istruzione.

**Come leggere le prove.**

| Notazione | Significato |
|---|---|
| `copy.go:258` | File e riga del sorgente originale, letti dalla `pclntab` (tabelle PC→riga di Go). È la prova principale: ogni istruzione dell'exe sa da che riga viene. |
| `VA 0x6ec620` | Indirizzo virtuale nell'immagine. Base `0x400000`. `.text` sta a VA `0x401000` (file `0x600`), `.rdata` a VA `0x7a7000` (file `0x3a6600`), `.data` a VA `0xbba000` (file `0x7b9400`). |
| `off 0x83bde0` | Posizione nel file `Vega.exe`. |
| «testo» | Stringa estratta così com'è dall'exe. |

Gli intervalli VA delle funzioni sono nell'appendice A e in `funzioni.txt`. I listati annotati
`an_*.txt` mostrano ogni istruzione con file:riga, catena di inline e stringhe risolte.

**Grado di certezza.** Dove una cosa è dedotta e non letta direttamente, il testo dice
«probabile» o «non verificato». L'elenco completo di ciò che manca è al §17.

## 1. Il programma

| Fatto | Prova |
|---|---|
| Versione «1.3.0» | Stringa globale a VA `0xc22b50` (off `0x821f50`), usata in `job.go:535`, `report.go:20`, `summary.go:143`, `tree.go:188` |
| Go 1.24.7, windows/amd64, modulo `starnet/vega`, compilato con `-trimpath` | buildinfo dell'exe |
| `pclntab` | pcHeader a VA `0x991200` (off `0x590800`); moduledata a VA `0xbc19e0`; 7993 funzioni |
| 22 file sorgenti | advice, apps, catalog, cats, copy, gui_windows, job, main, megacarica, megaesito, megarete, megaserver, megasess, model, peinfo, plat_windows, report, scan, server, summary, tree, verify |
| Dipendenze | go-webview2, go-winloader, go-mega (copia modificata), x/crypto v0.45.0, x/sys v0.38.0 |

Il motore sta in `job.go`, `scan.go`, `copy.go`, `verify.go`, `cats.go`, `advice.go`, `summary.go`,
`report.go`, `plat_windows.go`, `model.go` e in parte `tree.go`.

## 2. Le strutture dati

Ricostruite dai descrittori di tipo di Go (`tipi.txt`) e dagli offset usati nel codice.

### 2.1 La richiesta dall'interfaccia: `JobRequest`

Chiavi JSON:

| Chiave | Contenuto |
|---|---|
| `include` | `[]SelItem{path, files bool}`; `files` vero = della cartella si copiano solo i file sciolti |
| `exclude` | percorsi esclusi |
| `dest` | unità di destinazione |
| `mode` | «nuova» o «aggiorna» |
| `folder` | cartella da aggiornare |
| `verify` | «rapida» o «completa» |
| `cloud` | «salta» o «scarica» |
| `threads` | copie in parallelo |

Valori predefiniti (`newJob`, `job.go:242-254`):

- `verify` è «rapida» solo se vale «rapida», altrimenti «completa»;
- `cloud` è «scarica» solo se vale «scarica», altrimenti «salta»;
- `mode` è «aggiorna» solo se vale «aggiorna», altrimenti «nuova»;
- la fase iniziale è «analisi».

### 2.2 Il lavoro: `Job` (992 byte)

| Gruppo | Campi (offset) |
|---|---|
| Identità | `sel`, `pc`, `user`, `admin` (+0xb0), `startNs` |
| Destinazione | `destRoot` (+0xd8), `destDir` (+0xe8), `destVol VolInfo` (+0xf8: Root, FS +0x108, Label, Kind, Total, Free, Cluster +0x148), `fat32` (+0x150) |
| Controllo | `ctl`, `userStop` (+0x160), `confirmCh`, `mu` (+0x170), `phase`, `fatalMsg` |
| Elenchi | `problems`, `recentP`, `links`, `excl`, `exclKeys`, `warnings`, `summary`, `round` (+0x230: il numero di «Riprova») |
| Registri | `dirs []dirRec` (+0x250), `files []fileRec` (+0x268), `hashes [][32]byte` (+0x280) |
| Contatori | analisi, copia (`copyTotal*`, `copyDone*`, `copySkipBytes`, `copyFailFiles`), verifica (`verTotal*`, `verDone*`, `verIndirect` +0x310) |
| Indicatori | `diskFull` (+0x314), `destFailRun` (+0x318), `timeNotKept` (+0x320), `timesViaPath` (+0x328), `timeChecks` (+0x330), `threads` (+0x338), `srcHDD` (+0x340) |
| Prove | `hookOpen`, `hookAfterCopy`, `hookMidCopy`, `hookWrite`, `hookAfterScan` (agganci per i test) |

### 2.3 I record di file e cartelle

**`fileRec`** (56 byte): `name`, `size` (+16), `mtime` (+24), `ctime` (+32), `dir int32` (+40),
`attrs` (+44), `st` (+48), `cat` (+49), `flags` (+50). Nei `flags` il valore 1 vuol dire impronta
calcolata, il valore 2 file verificato.

Stati `st`:

| st | Significato | Prova |
|---|---|---|
| 0 | da copiare | |
| 1 | copiato | |
| 2 | già presente nella copia | `matchExisting`, VA `0x72a0b2` |
| 3 | non copiato (errore) | |
| 4 | escluso di proposito | |
| 5 | solo online su OneDrive, non copiato | `scan.go:214` |

**`dirRec`** (64 byte): `src`, `dst` (+0x10), `attrs` (+32), `made` (+36), `bad` (+37),
`badCat` (+38), `badCod` (+40), `badMsg` (+48).

**`problem`** (72 byte): `file int32` (−1 per una cartella), `path`, `cat` (+24), `phase` (+25),
`code` (+28), `msg` (+32), `isDir` (+48), `size` (+56), `attrs` (+64).

La fase del problema si traduce in testo con `phaseName` (`summary.go:117-124`), chiamata da
`problemView` (`summary.go:131`). Lo stampo statico a VA `0x972c48` ha fase 1 ed è usato
dall'analisi, quindi 1 = analisi.

| Fase | Testo |
|---|---|
| 1 | «analisi» |
| 2 | «lettura dal PC» |
| 3 | «scrittura sulla destinazione» |
| 4 | «verifica sulla destinazione» |

**Altri tipi.**

- `Warning`: `{key, block, title, text, steps}`.
- `SizeInfo`: `{files, bytes, cloudFiles, cloudBytes, denied, partial}`.
- `RecentProblem`: `{path, title, sev, msg}`.
- `VolInfo`: `{Root, FS, Label, Kind, Total, Free, Cluster}`.
- `worker`: `{id, buf, bufs, h, sum}`.

## 3. Le fasi del lavoro

### 3.1 Sequenza

`run` (`job.go:455-484`, VA `0x6f27c0`) fa nell'ordine:

1. Blocca il mutex e chiama `keepAwake` (il PC non va in sospensione).
2. `setPhase("analisi")`, poi `scan()`.
3. Solo in modalità «aggiorna»: `matchExisting()` (`job.go:469`).
4. Solo con verifica «completa»: crea `hashes` con un'impronta per file (`job.go:472`).
5. `resetCopyCounters` e `pickThreads`.
6. `preflight()`. Se restituisce falso, chiama `abortBeforeCopy`: esito «annullata», cancella la
   cartella se è vuota e solo in modalità nuova (`removeIfEmpty`, `job.go:427-428`, chiamata in
   `job.go:494`), poi `finish`.
7. `writeProgressStub`: scrive subito un rapporto «IN CORSO» (§13.6).
8. `copyAndVerify`, poi `finish`.

`copyAndVerify` (`job.go:501-518`) fa:

1. Fase «copia»: `makeDirs`, poi `copyAll` (`job.go:502`).
2. Se c'è un errore fatale, si ferma.
3. Fase «chiusura»: `finalFlush` e `inventoryCheck` (`job.go:508`).
4. Fase «verifica»: `verifyAll`, solo con verifica «completa» e se il lavoro non è stato fermato
   (`job.go:511-512`).
5. Se c'è un errore fatale, si ferma.
6. `applyDirAttrs`: gli attributi delle cartelle si mettono alla fine.

**I nomi delle fasi** sono «analisi», «conferma», «copia», «chiusura», «verifica», «finito».

- «conferma» la imposta `preflight` (`job.go:635`).
- «finito» lo impostano `finish` (`job.go:774`) e `rescue.func1` (`job.go:538`).
- `setPhase` scrive nel registro «fase %s (a %s dall'inizio)» (`job.go:291`).
- `finish` scrive «fine lavoro (a %s dall'inizio)» (`job.go:763`).
- Ogni riga del registro inizia con l'ora nel formato «15:04:05.000 » (`logf`, `job.go:839`).
- Il registro scrive su un `io.Writer` globale (VA `0xc44af8`) impostato in `main.go:94`. Che sia il
  file del parametro `--log` letto da `parseArgs` (`main.go:17-37`) non è verificato.

### 3.2 Errori interni

Due recuperi trasformano un `panic` in errore fatale:

- `rescue` (`job.go:522-543`) scrive «panic: %v\n%s» e imposta «Errore interno di Vega: %v. Quello
  che era già stato copiato resta sulla destinazione.».
- `workerGuard` (`copy.go:173-174`) scrive «panic in una copia: %v\n%s» con lo stesso messaggio.

`rescue.func1` scrive comunque il riepilogo: esito «interrotta», titolo «Copia interrotta», testo
«INTERROTTA: …». Se non riesce, scrive «Il rapporto non è stato scritto.».

### 3.3 Fine del lavoro

`finish` (`job.go:751-777`) scrive i rapporti. In caso di errore:

- «Non sono riuscito a scrivere il rapporto sulla destinazione: » seguito dall'errore;
- oppure «Il rapporto non è stato scritto perché la destinazione non è raggiungibile.»
  (`job.go:767-770`).

## 4. La cartella della copia (`prepare`, `job.go:349-423`)

### 4.1 Controlli iniziali, in ordine

1. Nessuna cartella scelta: «Non hai scelto nessuna cartella da copiare.» (`job.go:351`).
2. Destinazione vuota dopo `cleanPath`: «Scegli dove copiare: collega una penna o un disco esterno.»
   (`:355`).
3. `os.Stat` fallisce o non è una cartella: «La destinazione %s non è raggiungibile: controlla che
   l'unità sia collegata.» (`:359`).

### 4.2 Modalità «aggiorna» (`job.go:362-371`)

- Il nome è `req.Folder`. Deve iniziare con «SalvaDati_» e non contenere `\ / :`. Il confronto non
  bada alle maiuscole: `strings.HasPrefix(ToLower(folder), ToLower("SalvaDati_"))` più
  `IndexAny(folder, "\\/:") < 0` (VA `0x6f17ae`-`0x6f182c`). Se non va: «La copia da aggiornare non
  è valida.».
- `destDir = dest\nome`. Se `Stat` fallisce: «La copia %s non c'è più su %s.» (`:369`).

### 4.3 Modalità «nuova» (`job.go:373-382`)

1. Parte dall'ora di inizio `t`.
2. Prova fino a 600 nomi (`0x258`): `backupFolderName(pc, t)`. Se `os.Lstat` dice che il nome non
   esiste, lo usa; altrimenti aggiunge un minuto (`0xdf8475800` ns = 60 s) e riprova.
3. Se tutti i 600 nomi esistono: «Non riesco a scegliere un nome per la cartella della copia.»
   (`:382`).

**In modalità nuova `req.Folder` non viene letto.** Oggi il tecnico non può scegliere il nome
(vedi §16).

### 4.4 Formato del nome

**`backupFolderName`** (`model.go:243-244`): «SalvaDati_» + `safePCName(pc)` + «_» +
`t.Format("2006-01-02_1504")`. Esempio del LEGGIMI: `SalvaDati_PC-RECEPTION_2026-11-22_2310`.

**`safePCName`** (`model.go:221-238`):

- tiene lettere ASCII, cifre, «-» e «.»;
- trasforma lo spazio e «_» in «_»;
- scarta ogni altro carattere, lettere accentate comprese;
- toglie «_» e «.» all'inizio e alla fine;
- se il risultato è vuoto usa «PC»;
- tronca a 40 byte.

**Come le copie si riconoscono dopo** (`tree.go:299`):
`(?i)^SalvaDati_(.+)_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})$`.

### 4.5 Altri controlli e preparazione

- **Destinazione dentro le sorgenti** (`job.go:386-393`). Per ogni cartella scelta senza
  l'opzione solo file, se `destDir` è uguale alla cartella o inizia con cartella+«\», e la cartella non è la
  radice di un volume: «La destinazione è dentro una delle cartelle da copiare (%s): scegli un'altra
  unità.».
- **Creazione** (`job.go:397`): `os.MkdirAll(destDir, 0777)`. In caso di errore,
  `destError("creare la cartella della copia")`.
- **Prova di scrittura** (`job.go:400-414`):
  1. crea `destDir\.vega-prova` (flag `0x241` = O_WRONLY|O_CREATE|O_TRUNC, permessi 0666);
  2. scrive i 18 byte «prova di scrittura»;
  3. chiude e cancella il file.

  Il testo di prova non è una stringa in `.rdata`: è scritto con valori immediati («prova di»,
  «ova di s», «crittura» sovrapposti, VA `0x6f2007`). Se qualcosa fallisce: `removeIfEmpty`
  (`job.go:427-428`: `os.Remove(destDir)` se la modalità non è «aggiorna»; Windows toglie solo
  cartelle vuote), poi `destError("scrivere sulla destinazione")`.
- **Spazio** (`job.go:416-418`): `volumeStat` riempie `destVol`. In caso di errore,
  `destError("leggere lo spazio libero della destinazione")`.
- **FAT** (`job.go:421-422`): `fat32` è vero se `ToUpper(FS)` è FAT32, FAT, FAT16 o FAT12.
  **exFAT non è compreso.**

### 4.6 Messaggi di `destError` (`job.go:438-446`)

Il primo `%s` è l'unità, il secondo l'azione:

- «La destinazione %s è protetta da scrittura: non posso %s. Se la penna ha un selettore di blocco,
  spostalo e riprova.»
- «Windows nega l'accesso alla destinazione %s: non posso %s. Scegli un'altra unità, oppure riavvia
  Vega come amministratore.»
- «La destinazione %s è piena: non posso %s.»
- «La destinazione %s non risponde: non posso %s. Controlla che sia ben collegata.»
- «Non riesco a %s (%s): %s» (tutti gli altri casi)

### 4.7 Dove va ogni file dentro la copia

**`destRelFor`** (`model.go:193-218`):

- «/» diventa «\»;
- `\\?\UNC\server\…` diventa `\\server\…`; il prefisso `\\?\` si toglie;
- `\\server\condivisione\…` diventa `Rete\server\condivisione\…`;
- `X:\…` diventa la lettera maiuscola seguita da `\…` (per esempio `C\Users\…`);
- un risultato vuoto diventa «radice».

**`relPath`** (`job.go:790-796`): il percorso usato nel `.sha256` è
`filepath.Rel(destDir, dirs[f.dir].dst\nome)` con le barre «/».

## 5. L'analisi (`scan`, `scanTree`, `scanDir`; `scan.go:85-233`)

### 5.1 Per ogni cartella (`scanDir`, VA `0x727fe0`)

1. `readDirAll`. Se fallisce: `dirProblem` (fase 1, codice di Windows, causa da `winCatFor`).
2. Ordina le voci.
3. `isRoot = isVolumeRoot(dir)` (`scan.go:140`).
4. **NTUSER.DAT**: un ciclo cerca una voce di nome «NTUSER.DAT» (EqualFold) (`scan.go:143-144`,
   VA `0x728224`). Se la trova, l'indicatore di cartella di un profilo è vero
   (`setg r9b` e `mov BYTE PTR [rsp+0x64],r9b` a VA `0x728e35`-`0x728e39`; il valore passa a
   `fileRule` a VA `0x72924f`).
5. `destSuStessaUnità = isRoot && volumeRootOf(dir) == volumeRootOf(destDir)` (`scan.go:150`).
6. Indicatore che dice se si copiano i file sciolti di questa cartella, dalla mappa di selezione: le chiavi
   con prefisso «f|» le crea `newSelection` (`model.go:123-124`). Il collegamento con
   `scan.go:151` è una lettura probabile.
7. Se ci sono più voci, una mappa scopre i nomi uguali a meno di maiuscole (`scan.go:153-154`).
   Il controllo dipende da una variabile globale a VA `0xbba500` che vale 1 nell'immagine ed è solo
   letta (VA `0x72840f`), quindi è sempre attivo.

### 5.2 Sottocartelle

- **Radice di un volume, cartelle di sistema** (`dirRule`, `scan.go:41-43`, confronti su
  immediati a VA `0x7287bd`-`0x7288f7`). Sono escluse con la regola «Cartelle di sistema (Cestino,
  punti di ripristino)» (`scan.go:178`):
  - recycler
  - config.msi
  - $winreagent
  - $recycle.bin
  - $windows.~bt
  - $windows.~ws
  - system volume information
- **La cartella della copia stessa**, o (se la sorgente è la stessa unità della destinazione) una
  cartella che inizia con «SalvaDati_». È esclusa con la regola «Copie già presenti sull'unità
  (cartelle SalvaDati_…)» (`scan.go:181-182`).
- **Esclusa dall'utente** nella mappa di selezione: saltata (`scan.go:185`).
- **Già scelta come radice separata**: saltata, per non contarla due volte (`scan.go:188`; lettura
  probabile).
- **Giunzione o link simbolico di cartella** (`isLinkDir`, `plat_windows.go:91-95`): registrata con
  `addLink(isDir=true)` (`scan.go:169-172`, `:236-256`) e **non seguita**. Il bersaglio letto con
  `os.readlink` perde il prefisso `\??\` (`scan.go:245-247`: `cmp DWORD PTR [rax],0x5c3f3f5c` a
  VA `0x729671`).
- Le altre vanno in coda (`scan.go:191`).

### 5.3 File

1. **Link simbolico** (`ModeSymlink`, bit 27): `addLink(false)`, non copiato (`scan.go:194-196`).
2. Controllo della selezione per singolo file (`scan.go:198-202`; lettura probabile).
3. Conteggio dei file trovati (`scan.go:205`).
4. **Regola di esclusione** (`fileRule`, `scan.go:21-37`, VA `0x727320`). Se dà una regola, il file
   prende `st=4` e passa da `addExcluded(regola, dimensione)` (`scan.go:210-212`).
5. **OneDrive solo online.** Se `attrs & 0x441000` è diverso da zero (OFFLINE 0x1000 |
   RECALL_ON_OPEN 0x40000 | RECALL_ON_DATA_ACCESS 0x400000) e l'opzione cloud non è «scarica», il
   file prende `st=5` e non si copia (`scan.go:213-214`).
6. **Nomi uguali a meno di maiuscole.** Il file prende `st=3`, `cat=6` («nome») e un problema dallo
   stampo a VA `0x972c48` (cat 6, fase 1) con il testo «nella stessa cartella c'è un altro file con
   lo stesso nome, diverso solo per maiuscole e minuscole» (VA `0x8949ae`, `scan.go:216-227`).
7. Somma della dimensione (`scan.go:229`) e aggiunta del `fileRec` (`scan.go:231`).

### 5.4 Le regole di `fileRule`

Il nome è confrontato in minuscolo.

| Condizione | File | Regola |
|---|---|---|
| Radice di un volume | hiberfil.sys, pagefile.sys, swapfile.sys, dumpstack.log, dumpstack.log.tmp (`scan.go:24`) | «File di sistema di Windows (registro dell'utente, memoria virtuale)» |
| Cartella che contiene NTUSER.DAT | nome che inizia con «ntuser.dat», oppure ntuser.ini, ntuser.pol (`scan.go:28`) | stessa regola |
| Ovunque | nome che inizia con «usrclass.dat» in un percorso che contiene «\microsoft\windows» (`scan.go:31`) | stessa regola |
| Ovunque | nome che inizia con «~$» e dimensione ≤ 4096 byte (`scan.go:35`) | «File di blocco temporanei di Office (~$...)» |

Ogni regola tiene il conto `exclCount{n, bytes, ex}` per il rapporto.

**Errori di analisi.** «non è una cartella» quando una radice scelta non è una cartella
(`scan.go:101`).

## 6. «Aggiorna la copia esistente» (`matchExisting`, `scan.go:300-326`)

1. Considera solo i file con `st=0`.
2. Per ogni cartella di destinazione chiama `listDest` (`scan.go:328-339`): legge la cartella in una
   mappa con chiave `normKey(nome)`, cioè il nome in minuscolo.
3. Se la voce esiste, non è una cartella, ha la stessa dimensione e `sameTime(mtime della copia,
   mtime dell'originale)`, il file prende `st=2` (già presente) e non si ricopia.

**`sameTime`** (`scan.go:346-359`):

- uguali se la differenza è al massimo 2,01 s (`0x77ce2a80` ns);
- su FAT32 sono uguali anche se la differenza, tolta un'ora (3600 s), resta entro 2,01 s (cambio
  dell'ora legale).

**La modalità aggiorna non cancella** dalla copia i file che sull'originale non ci sono più: non c'è
nessuna chiamata di rimozione per questo caso.

## 7. Il controllo prima della copia (`preflight`, `job.go:577-645`, VA `0x6f34a0`)

### 7.1 Calcolo

1. `cl = destVol.Cluster`; se vale 0 o meno, `cl = 4096` (`job.go:579`, `:595`).
2. Per ogni file con `st=0` (`job.go:583-595`):
   - se la destinazione è FAT e il file supera `0xFFFFFFFF` byte: conta `nGrandi`, somma `bGrandi`,
     e passa al file dopo;
   - altrimenti: `n++`, `dati += size`, `serve += ceil(size/cl)·cl`.
3. `serve += numero di cartelle · cl` (`job.go:597`).
4. `libero = freeSpace(destDir)` (`job.go:600`).

### 7.2 Avviso «spazio»

Si dà se `freeSpace` non dà errore, `n > 0` e `libero < serve + 8 MiB` (`0x800000`)
(`job.go:601`). Lo stampo statico è a VA `0x973230`: key «spazio», block = vero, titolo «Sulla
destinazione non c'è abbastanza spazio».

- Testo (`job.go:604`): «Le cartelle scelte occupano circa %s, su %s ce ne sono %s liberi: mancano
  circa %s.». Gli argomenti sono `fmtSize(serve)`, `destRoot`, `fmtSize(libero)` e
  `fmtSize(serve − libero + 8 MiB)` (VA `0x6f3684`-`0x6f36a0`).
- Passi:
  1. «Annulla e libera spazio sull'unità, oppure togli qualche cartella dalla selezione.»
  2. «Oppure continua: Vega copia quello che entra e segna nel rapporto i file rimasti fuori. Dopo
     aver liberato spazio basta premere «Riprova i file non copiati».»
- Se `dati + dati/4 < serve` (cioè l'ingombro supera il 125% dei dati) e `cl ≥ 32 KiB`
  (`0x8000`), si aggiunge il passo: «Nota: questa unità usa blocchi da %s, quindi ogni file, anche
  minuscolo, occupa almeno %s. I dati sono %s ma sull'unità ne occuperebbero %s. Formattata NTFS (o
  exFAT con unità di allocazione più piccola) ne servirebbe molto meno.» (`job.go:610-612`,
  VA `0x6f3838`-`0x6f3872`).

### 7.3 Avviso «fat32»

Si dà se `nGrandi > 0` (`job.go:616-621`). Lo stampo è a VA `0x973280`: key «fat32», block = vero.

- Titolo (`job.go:618`): «%s oltre i 4 GB non possono stare su questa unità» (il `%s` è
  `plural(nGrandi, "file")`).
- Testo (`job.go:619`): «%s è formattata %s, che non accetta file più grandi di 4 GB. Resterebbero
  fuori %s (%s).» Gli argomenti sono `destRoot`, FS, numero di file e `fmtSize(bGrandi)`.
- Passi: `fat32Steps(destRoot, true)` (`job.go:649-660`). L'unità è senza «\» o «/» finali.
  1. «Per tenere quello che c'è già sull'unità: apri il Prompt dei comandi come amministratore e
     scrivi  convert %s /FS:NTFS  (trasforma FAT32 in NTFS senza cancellare nulla).»
  2. «Oppure salva altrove il contenuto dell'unità e formattala: Esplora file → tasto destro
     sull'unità → Formatta → File system «exFAT» (o NTFS).»
  3. Con `true` (prima della copia): «Se continui adesso, quei file restano fuori dalla copia e
     vengono elencati nel rapporto.». Con `false` (nel consiglio dopo la copia): «Poi premi
     «Riprova i file non copiati».».

### 7.4 Conferma (`job.go:624-645`)

1. Gli avvisi si aggiungono a `Job.warnings` sotto mutex.
2. Se almeno uno blocca, la fase diventa «conferma» e il lavoro aspetta con `select` su
   `ctx.Done()` e `confirmCh`.
3. Se arriva vero, continua.
4. Se arriva falso, imposta `userStop`, annulla e restituisce falso: la copia viene annullata.
5. Se il contesto finisce, restituisce falso.
6. Senza avvisi bloccanti, restituisce vero.

## 8. Il parallelismo

### 8.1 Suddivisione e corsie

**`copyAll`** (`copy.go:96-111`): i file con `st=0` da 32 MiB in su (`0x2000000`) vanno nell'elenco
«grandi», gli altri in «piccoli». Poi chiama `runLanes(piccoli, grandi, copyOne)`.

**`runLanes`** (`copy.go:114-165`):

- `N = threads`, al massimo il numero di file piccoli;
- un canale di indici con capacità 64;
- N lavoratori `newWorker(i, false)` sui file piccoli;
- **in parallelo** una goroutine `newWorker(1000, true)` copia i file grandi **uno alla volta**.

**`newWorker`** (`copy.go:34-39`): un buffer da 4 MiB e un hasher SHA-256. Il lavoratore dei file
grandi ha 3 buffer da 4 MiB per la lettura anticipata.

### 8.2 Quante copie in parallelo (`pickThreads`, `job.go:546-572`)

1. Se `req.Threads > 0`, usa quel valore, limitato fra 1 e 16.
2. Altrimenti, se `seekPenalty` dice che il disco di **almeno una** cartella scelta è rotante:
   `srcHDD=true`, 2 copie.
3. Altrimenti 4 copie.

### 8.3 Come si riconosce un disco rotante (`seekPenalty`, `plat_windows.go:460-493`)

1. Apre `\\.\C:` (la lettera della cartella) con `CreateFile`: accesso 0, condivisione 3,
   OPEN_EXISTING.
2. Chiama `DeviceIoControl(IOCTL_STORAGE_QUERY_PROPERTY = 0x2D1400)` con PropertyId 7
   (StorageDeviceSeekPenaltyProperty).
3. Servono almeno 9 byte di risposta. L'indicatore `IncursSeekPenalty` è il byte all'offset 8.

### 8.4 Lettura anticipata (`pumpAhead`, `copy.go:522-623`)

Per i file da 32 MiB in su copiati dal lavoratore grande:

- una goroutine legge in 3 buffer da 4 MiB;
- un canale di blocchi passa i dati a chi scrive.

Lo stesso schema c'è in verifica (`hashAhead`, `verify.go:240-306`).

## 9. La copia di un file

### 9.1 `copyOne` (`copy.go:187-254`, VA `0x6eba40`)

1. **La cartella non è stata creata.** Il file fallisce con la causa della cartella, fase 3, e
   «la cartella non è stata creata sulla destinazione: » + messaggio (`copy.go:193`).
2. **FAT e file oltre `0xFFFFFFFF`**: cat 7 («fat32»), fase 3, senza provare.
3. **Destinazione già piena** (`diskFull`) e `freeSpace < size + 1 MiB`: cat 8 («spazio») senza
   provare.
4. `setCur`, poi il ciclo dei tentativi:
   - **file cambiato durante la copia, primo tentativo**: toglie i byte contati, aspetta 400 ms e
     riprova **una volta**;
   - **errore transitorio** e tentativo < 2: aspetta (tentativo · 300 + 300) ms, cioè 300 ms poi
     600 ms, e riprova. In tutto sono **3 tentativi**. Gli errori transitori sono {4, 32, 33, 1450}
     (`cats.go:146`, insieme globale a VA `0xc44af0` riempito in `main.init` a VA
     `0x6df86d`-`0x6df8c4`; lo usa `codeTransient` in `copy.go:225`);
   - **altro errore**: `classifyFailure`.
5. **Riuscita**:
   - `destFailRun = 0`, `st=1`, `cat=0`;
   - se il file risulta ancora cambiato: cat 15 («modificato», **avviso**) e un problema in fase 2,
     ma il file resta nella copia;
   - l'elenco dei file copiati di recente (sotto `recentMu`) serve a `finalFlush`: a 4000 voci si
     taglia a 2000.

### 9.2 `copyAttempt` (`copy.go:342-467`, VA `0x6ecda0`)

1. `openSource` (§14.1). Gli errori sono in fase 2.
2. `Stat` della sorgente. Se ora è una cartella: «al posto del file ora c'è una cartella»
   (`copy.go:366`).
3. `createDest` (sotto). Gli errori sono in fase 3. Se il tentativo fallisce, la funzione differita
   chiude e cancella il file parziale.
4. **Preallocazione**: dagli 8 MiB in su, `Truncate(size)` prima di scrivere.
5. `pump` (`copy.go:472-515`): `ReadFull` a blocchi da 4 MiB, aggiorna lo SHA-256 e scrive. Il file
   grande va con `pumpAhead`.
6. Nuovo `Stat` della sorgente: se dimensione o mtime sono cambiati, il file è «cambiato».
7. Se i byte copiati `n` sono diversi da `size` e il file supera gli 8 MiB: `Truncate(n)`.
8. **Date**:
   - se `!timesViaPath`, `setHandleTimes(dst, ctime, mtime)`;
   - da 32 MiB in su, `Sync`;
   - `Close`;
   - se `timesViaPath`, `setPathTimes`;
   - altrimenti, per i primi 20 file (`timeChecks`): `Lstat` della copia e confronto. Se la
     differenza supera 2,01 s, `setPathTimes`; se dopo coincide, `timesViaPath = true` per tutti i
     file successivi.
9. **Attributi**: se `attrs & 7 ≠ 0` (READONLY|HIDDEN|SYSTEM), `setAttrs(dst, attrs & 7)`.
10. Aggiorna totali e dimensione.
11. Con verifica completa: salva l'impronta in `hashes[idx]`, `flags |= 1`, `flags &^= 2`.

### 9.3 `createDest` (`copy.go:314-331`)

1. `os.OpenFile(0x241, 0666)`.
2. Se l'errore è `ErrPermission` (globale a VA `0xc45300`) e il percorso non è una cartella:
   `setAttrs(NORMAL 0x80)`, `Remove` e nuovo tentativo. Così si sovrascrive una copia vecchia di
   sola lettura.
3. Se l'errore è `ErrNotExist` (VA `0xc45320`): `MkdirAll(Dir, 0777)` e nuovo tentativo.
4. `removeDest` è `os.Remove`.

### 9.4 Cartelle

**`makeDirs`** (`copy.go:44-80`):

- `Mkdir 0777`. Gestisce la cartella già esistente (con `Stat` e `IsDir`) e il genitore mancante
  (`MkdirAll`).
  Se riesce, `made=1`.
- Se fallisce: `bad=1`, `badCat = winCatFor(codice, fase 3)` oppure 19 («altro»).
- Se la destinazione non risponde più: errore fatale «La destinazione X si è scollegata mentre
  creavo le cartelle.» (`copy.go:69`). Qui e nei messaggi simili X è `destRoot`: il testo è «La
  destinazione » + `destRoot` + « si è scollegata…», unito con `runtime.concatstring3` (per
  esempio VA `0x6ec945`-`0x6ec976` in `classifyFailure`).
- Con cat 8: `diskFull`. Poi un problema per la cartella.

**`applyDirAttrs`** (`copy.go:84-92`): alla fine, per le cartelle create con `attrs & 7` e sorgente
che non è la radice di un volume, `setAttrs(dst, attrs & 7)`.

### 9.5 Cosa si conserva e cosa no

| Cosa | Conservato? | Prova |
|---|---|---|
| Data di creazione e di modifica dei file | Sì. Ultimo accesso = modifica | `setHandleTimes`, `plat_windows.go:144-151` |
| Attributi sola lettura, nascosto, sistema dei file | Sì | `copy.go`, `setAttrs` |
| Attributi sola lettura, nascosto, sistema delle cartelle | Sì, alla fine | `applyDirAttrs` |
| Date delle cartelle | **No**: nessuna `SetFileTime` sulle cartelle | `makeDirs`, `applyDirAttrs` |
| Permessi (ACL), proprietario | **No**: nessuna `SetSecurityInfo`, `SetFileSecurity`, `BackupWrite` | §15 |
| Flussi alternativi (ADS) | **No**: si copia solo il flusso principale con Read/Write | §15 |
| Archivio, compresso, sparse e altri attributi | **No**: si usa solo `attrs & 7` | `copy.go` |

### 9.6 Prima della verifica (`finalFlush`, `copy.go:632-662`)

Solo con verifica completa:

1. `flushVolume` (`plat_windows.go:499-512`) apre `\\.\X:` con GENERIC_WRITE e condivisione 3,
   poi chiama `FlushFileBuffers`.
2. Se non riesce: `Sync` dei file copiati negli ultimi 8 secondi, al massimo 300.

## 10. Gli errori: cause, interruzioni

### 10.1 La tabella delle cause (`Cat`)

Sta in `.data` a VA `0xc3c9e0` (off `0x83bde0`), 20 voci da 48 byte (key, titolo, gravità). La voce
0 è vuota.

| # | key | Titolo | Gravità |
|---|---|---|---|
| 1 | in-uso | File aperti da un programma | errore |
| 2 | accesso | Accesso negato | errore |
| 3 | efs | File cifrati con EFS di Windows | errore |
| 4 | sparito | File non più presenti al momento della copia | errore |
| 5 | percorso | Percorso troppo lungo o non raggiungibile | errore |
| 6 | nome | Nome non accettato dalla destinazione | errore |
| 7 | fat32 | File più grandi di 4 GB su una destinazione FAT32 | errore |
| 8 | spazio | Spazio esaurito sulla destinazione | errore |
| 9 | lettura | Errori di lettura dal disco del PC | errore |
| 10 | scrittura | Errori di scrittura sulla destinazione | errore |
| 11 | dispositivo | Destinazione scollegata durante la copia | errore |
| 12 | protetta | Destinazione protetta da scrittura | errore |
| 13 | cloud | File di OneDrive che non si sono scaricati | errore |
| 14 | virus | File bloccati dall'antivirus | errore |
| 15 | modificato | File modificati mentre venivano copiati | avviso |
| 16 | verifica | Copia non identica all'originale | errore |
| 17 | speciale | File speciali di sistema (non sono dati) | nota |
| 18 | non-tentato | File non ancora copiati (copia interrotta) | errore |
| 19 | altro | Altri errori | errore |

### 10.2 Dal codice di Windows alla causa (`winCatFor`, `cats.go:160-189`, VA `0x6ea440`)

I controlli seguono quest'ordine:

1. **Errori del supporto** {23, 27, 30, 121, 483, 1117, 1127, 1128, 1392, 1393} (`cats.go:132-142`):
   «scrittura» sul lato destinazione, «lettura» altrimenti.
2. **Codici di OneDrive**: 358, 362-366, 374-383, 386-398, 404 e 426 danno «cloud».
3. **Da 6000 a 6022** (errori EFS): «efs».
4. **Codici 1 e 50**: «altro» sul lato destinazione, «speciale» altrimenti.
5. **Codice 3** (percorso non trovato): «percorso» sul lato destinazione, «sparito» altrimenti.
6. **Mappa** (`cats.go:93`): codici a VA `0x974680` (off `0x573c80`), cause a VA `0x96ff22`
   (off `0x56f522`). Se il codice non c'è: «altro».

| Codici di Windows | Causa |
|---|---|
| 2 | sparito |
| 5, 1314 | accesso |
| 19 | protetta |
| 20, 21, 31, 53, 55, 59, 64, 67, 433, 1006, 1167, 1617 | dispositivo |
| 29 | scrittura |
| 32, 33, 1224 | in-uso |
| 39, 112, 1295 | spazio |
| 123, 267 | nome |
| 161, 206 | percorso |
| 223 | fat32 |
| 225, 226 | virus |
| 1920, 4390, 4392-4394 | speciale |

### 10.3 Correzioni in `classifyFailure` (`copy.go:258-295`, VA `0x6ec620`)

1. `cat = winCatFor(codice, fase)`. Con codice 0: «altro».
2. **Fase 2 (sorgente):**
   - «accesso» su un file con attributo ENCRYPTED `0x4000` diventa «efs»;
   - un file con `attrs & 0x441000` e causa «altro», «accesso», «lettura» o «dispositivo» diventa
     «cloud».
3. «fat32» su una destinazione che non è FAT diventa «altro».
4. **Fase 3 (destinazione):**
   - se `destAlive` (`os.Stat(destDir)`, `job.go:450`) fallisce: cat 11 ed errore fatale «La
     destinazione X si è scollegata durante la copia.» (`copy.go:280`);
   - con cat 8: `diskFull = true` (i file dopo falliscono subito se non c'è spazio, §9.1);
   - con cat 10, 11 o 12: `destFailRun++`. Arrivato a 40: errore fatale «La destinazione X non
     accetta più scritture: 40 errori di fila.» (`copy.go:289`). Il contatore torna a 0 a ogni
     copia riuscita.
5. Poi `failFile`.

### 10.4 `failFile` (`copy.go:297-310`)

1. `copySkipBytes += size`.
2. Con cat 17 («speciale»): il file prende `st=4` e passa da `addExcluded("File speciali di sistema
   (non sono file normali)")` (`copy.go:303`). Quindi va fra gli esclusi, non fra i problemi.
3. Altrimenti: `st=3`, `copyFailFiles++`, `addProblem`.

### 10.5 Riepilogo dei casi chiesti

| Caso | Come lo tratta Vega 1.3.0 | Prova |
|---|---|---|
| File in uso | 3 tentativi con pause di 300 e 600 ms solo per i codici transitori 4, 32, 33 e 1450. Poi causa «in-uso» (32, 33, 1224) | `copy.go:225`, `cats.go:146` |
| Più di 4 GB su FAT32 | Avviso con conferma prima di copiare. In copia, cat 7 senza provare. Il codice 223 dà «fat32» | `job.go:616-621`, §9.1 |
| EFS | Nessuna lettura «raw». L'accesso negato su un file ENCRYPTED, o i codici 6000-6022, danno «efs» | `copy.go:258-295`; nessuna `ReadEncryptedFileRaw` nell'exe |
| Antivirus | Codici 225 e 226 danno «virus» | mappa `cats.go:93` |
| File modificati durante la copia | Confronto di dimensione e mtime prima e dopo. Un nuovo tentativo dopo 400 ms. Poi avviso cat 15 e il file resta nella copia | §9.1, §9.2 |
| Percorsi lunghi | In lettura, verifica, date e attributi il prefisso `\\?\` / `\\?\UNC\` si aggiunge esplicitamente (`longPath`, `plat_windows.go:69-75`, chiamato in `:99`, `:116`, `:131`, `:155`, `:176`). La scrittura usa `os.OpenFile` e `os.MkdirAll`, dove il prefisso è gestito dalla libreria di Go (non verificato nell'exe). I codici 161 e 206, e 3 sul lato destinazione, danno «percorso» | listati `an_plat.txt` |
| Destinazione scollegata | Errore fatale in copia, creazione cartelle, controllo finale e verifica | §10.3, §11 |
| 40 scritture rifiutate di fila | Errore fatale | §10.3 |
| OneDrive solo online | Saltati in analisi (`st=5`) se l'opzione è «salta». Con «scarica» si aprono normalmente: senza `FILE_FLAG_OPEN_NO_RECALL`, così Windows li scarica. Un download fallito dà «cloud» | §5.3, §14.1 |

## 11. Il controllo finale e la verifica

### 11.1 Controllo rapido, sempre fatto (`inventoryCheck`, `verify.go:13-48`)

Per ogni file con `st` 1 o 2, legge la cartella di destinazione con `listDest`.

1. **Cartella illeggibile e destinazione sparita**: errore fatale «La destinazione X si è scollegata
   durante il controllo finale.» (`verify.go:28`).
2. **File assente**: `unCopy` con «il file non risulta sulla destinazione» (`verify.go:35`).
3. **Dimensione diversa**: cancella la copia, poi `unCopy` (cat 16, fase 4) con «sulla destinazione
   è di %s invece di %s» (`verify.go:39`).
4. **Data diversa**: `setPathTimes`. Se resta diversa, `timeNotKept++` (finisce nella nota «date»,
   §12.4).

**`unCopy`** (`verify.go:75-86`): `st=3`, aggiorna i contatori, `addProblem`.

### 11.2 Verifica completa con SHA-256 (`verifyAll`, `verifyOne`, `hashDest`; `verify.go:90-210`)

**`verifyAll`** (`verify.go:90-112`):

- prende i file con `st=1`, impronta calcolata (`flags & 1`) e non ancora verificati
  (`!(flags & 2)`);
- li divide alla soglia dei 32 MiB, avvia il campionatore della velocità e chiama
  `runLanes(verifyOne)`, con le stesse corsie della copia.

**`verifyOne`** (`verify.go:114-169`):

1. `hashDest`. Se l'impronta coincide con quella calcolata in copia: `flags |= 2`.
2. **Prima differenza**: ricopia il file con `copyAttempt`.
   - Se la ricopia fallisce: cancella la copia, poi `unCopy` con «alla verifica la copia non
     coincideva e il nuovo tentativo è fallito: » + messaggio (`verify.go:145`).
   - Se riesce: verifica di nuovo.
3. **Seconda differenza**: cancella la copia, poi `unCopy`:
   - contenuto diverso: cat 16, fase 4, «riletto dalla destinazione, il contenuto è diverso
     dall'originale» (`verify.go:157`);
   - errore di lettura: cat 11 o 10 se `winCatFor` dà una di queste, altrimenti 16, con «la
     destinazione non lascia rileggere il file: » + messaggio (`verify.go:159`).
4. Destinazione sparita: errore fatale «La destinazione X si è scollegata durante la verifica.»
   (`verify.go:167`).

**`hashDest`** (`verify.go:174-210`): la rilettura **senza la cache di Windows**.

1. `openVerify` apre con `FILE_FLAG_NO_BUFFERING | FILE_FLAG_SEQUENTIAL_SCAN` (`0x28000000`)
   (`plat_windows.go:115-127`).
2. Se l'apertura diretta fallisce: `openBuffered` (`0x08000000`, solo lettura sequenziale) e
   `verIndirect = true`.
3. Se la lettura diretta dà errore: chiude, riapre con la cache e rifà l'impronta.
4. Da 32 MiB in su, con il lavoratore grande, legge in anticipo (`hashAhead`).

`verIndirect` cambia il testo della verifica nel rapporto (§13.1).

## 12. «Riprova i file non copiati» e la ripresa

### 12.1 `retry` (`job.go:664-728`, VA `0x6f4300`)

1. `keepAwake`, nuovo contesto, azzeramenti sotto mutex, fase «analisi», nuova ora d'inizio.
2. Se la destinazione non risponde: errore fatale «La destinazione %s non è collegata: ricollegala e
   premi di nuovo «Riprova».» (`job.go:689`), poi `finish`.
3. Tornano da copiare (`st=0`, `cat=0`, `flags=0`) i file con `st=3` e quelli con `st=1` e cat 15
   («modificato») (`job.go:694-699`).
4. Tutte le cartelle tornano `made=0` e `bad=0` (`job.go:702-704`).
5. `recheckCopied` (`job.go:706`, sotto), poi azzera il misuratore di velocità.
6. **Cartelle non lette.** Per ogni problema della volta prima che è una cartella (`isDir`) in fase
   1, cioè una cartella che l'analisi non era riuscita a leggere, chiama `rescanDir(percorso)`
   (`job.go:710-715`, VA `0x6f4894`-`0x6f48c3`).
7. Allunga `hashes` per i nuovi file (`job.go:718-721`), `resetCopyCounters`, `copyAndVerify`,
   `finish`.

**`recheckCopied`** (`verify.go:53-71`): per ogni file con `st` 1 o 2, legge la cartella di
destinazione (una volta per cartella). Se il file manca o ha un'altra dimensione: `st=0`, `cat=0`,
`flags=0`, quindi si ricopia.

**`rescanDir`** (`scan.go:260-296`):

1. Raccoglie le cartelle già note.
2. Ritrova la cartella con `os.Stat`; se fallisce, di nuovo `dirProblem`.
3. Rifà `scanDir` sulla cartella e sulle sottocartelle nuove, saltando quelle già note.

### 12.2 Dopo la chiusura di Vega

La ripresa a freddo è la modalità «aggiorna» (§6) sulla stessa cartella. I testi la indicano:

- nel rapporto provvisorio: «Per completarla: apri Vega.exe, scegli questa unità e «Aggiorna la
  copia esistente».» (`report.go:25`);
- nei consigli di «dispositivo» e «non-tentato» (§12.3).

Nel riepilogo di una verifica interrotta il pulsante si chiama «Riprendi la copia»
(`summary.go:345`).

### 12.3 I consigli, parola per parola

Ogni gruppo di problemi del rapporto ha un **Perché** e dei passi **Cosa fare**, prodotti da
`adviceFor` (`advice.go:29-188`, VA `0x6e0440`).

**Come funziona `adviceFor`.**

- Riceve la causa e un contesto costruito in `buildSummary` (`summary.go:233-268`):
  - Vega amministratore sì/no;
  - `destRoot` e FS;
  - i programmi indovinati e l'indicatore «database»;
  - il numero di cartelle del gruppo;
  - il numero di problemi sul lato destinazione (fase 3 o 4);
  - la cartella comune;
  - la dimensione del cluster;
  - numero e byte del gruppo.
- Sceglie il caso con una tabella di salti a VA `0x974720` (off `0x573d20`), indicizzata con causa
  − 1. La causa 17 («speciale») e la 19 («altro») vanno al caso predefinito.
- Nei testi, «l'unità» è `destRoot` senza «\» o «/» finali (`advice.go:30`). Se è vuota diventa
  «E:» (VA `0x86a16f`, `advice.go:110`).
- I programmi indovinati si uniscono con «, ».

**1. in-uso** (`advice.go:37-47`)

- Perché: «Windows non lascia leggere questi file perché un programma li tiene aperti in modo
  esclusivo.»
- Cosa fare:
  1. Se Vega ha riconosciuto dei programmi: «Chiudi sul PC: » + programmi + «. Controlla anche le
     icone vicino all'orologio e, in Gestione attività (Ctrl+Maiusc+Esc), che il programma non sia
     rimasto tra i processi.». Altrimenti: «Chiudi i programmi aperti sul PC, soprattutto quelli
     che lavorano su questi file. Controlla anche le icone vicino all'orologio.»
  2. «Premi «Riprova i file non copiati»: Vega copia solo quelli che mancano.»
  3. «Se non sai quale programma li blocca: Start → scrivi «resmon» → Monitoraggio risorse → scheda
     CPU → «Handle associati» → scrivi il nome del file nella casella di ricerca. Compare il
     programma che lo tiene aperto.»
  4. Solo se fra i file ci sono database: «Tra questi ci sono file di database: non vanno copiati «a
     caldo». Fai il backup dal programma che li usa oppure ferma il suo servizio (services.msc), poi
     riprova.»
  5. «Se restano bloccati a programmi chiusi, riavvia il PC e apri Vega prima di ogni altro
     programma.»

**2. accesso** (`advice.go:49-78`)

*Tutti i problemi del gruppo sono sul lato destinazione* (`advice.go:49-56`):

- Perché: «Windows nega la scrittura in questi punti della destinazione.»
- Cosa fare:
  1. «Controlla che l'unità non sia protetta da scrittura e che la cartella della copia non sia
     aperta o bloccata da un altro programma.»
  2. «Se la destinazione è un disco NTFS usato su un altro PC, riavvia Vega come amministratore.»
  3. «Poi premi «Riprova i file non copiati».»

*Altrimenti, lato PC* (`advice.go:59-60`):

- Perché: «Windows nega la lettura: sono cartelle di un altro utente del PC o file con permessi
  ristretti.». Se nel gruppo ci sono cartelle si aggiunge: « Delle cartelle non lette Vega non ha
  potuto vedere il contenuto: quello che c'è dentro non è nella copia.»
- Cosa fare, se Vega **non** è amministratore (`advice.go:63-65`):
  1. «Premi «Riavvia come amministratore» nella barra in alto e ripeti la copia: da amministratore
     Vega legge anche le cartelle degli altri utenti e i file protetti.»
  2. «Se Windows chiede una password, serve quella di un account amministratore del PC.»
- Cosa fare, se Vega è già amministratore (`advice.go:69-78`):
  1. «Vega è già amministratore: questi elementi hanno permessi che escludono anche gli
     amministratori.»
  2. «Apri il Prompt dei comandi come amministratore e prendi possesso della cartella:  takeown /F
     "%s" /R /A»
  3. «Poi concedi la lettura agli amministratori:  icacls "%s" /grant *S-1-5-32-544:F /T»
  4. «Premi «Riprova i file non copiati».»
  5. «Attenzione: questi due comandi cambiano i permessi sul PC di origine. Usali solo se il PC è
     tuo o sei autorizzato a farlo.»

  `%s` è la cartella comune ai primi 400 problemi del gruppo (`commonParent`, `advice.go:241-267`;
  limite 400 a `summary.go:256`). Se non c'è, si usa il segnaposto `C:\percorso\della\cartella`
  (26 byte, VA `0x87b5d6`, `advice.go:70-75`).

**3. efs** (`advice.go:82-85`)

- Perché: «Questi file sono cifrati con EFS, la cifratura di Windows legata all'utente che li ha
  creati: un altro utente, anche amministratore, non può leggerli.»
- Cosa fare:
  1. «Accedi a Windows con l'utente proprietario dei file e apri Vega da lì: per lui si leggono
     normalmente e nella copia arrivano in chiaro.»
  2. «Se quell'utente non può più accedere, serve il suo certificato EFS con la chiave privata (un
     file .pfx salvato in passato con «cipher /x» o esportato da certmgr.msc → Personale →
     Certificati).»
  3. «Senza quell'utente e senza quel certificato i file non sono recuperabili: non è un limite di
     Vega.»

**4. sparito** (`advice.go:89-91`)

- Perché: «Tra l'analisi e la copia questi file sono stati cancellati, spostati o rinominati.
  Succede con i file temporanei e quando sul PC ci sono programmi aperti.»
- Cosa fare:
  1. «Di solito non c'è nulla da fare: guarda l'elenco e controlla che non ci sia qualcosa che ti
     serve.»
  2. «Se un file ti serve ed esiste ancora, premi «Riprova i file non copiati».»

**5. percorso** (`advice.go:95-97`)

- Perché: «La destinazione non accetta questi percorsi: sono troppo lunghi oppure la cartella che li
  contiene non si è potuta creare.»
- Cosa fare:
  1. «Guarda nell'elenco il messaggio di Windows accanto a ogni file.»
  2. «Se il percorso è lunghissimo, accorcia sul PC il nome delle cartelle più esterne (bastano
     quelle) e premi «Riprova i file non copiati».»

**6. nome** (`advice.go:101-104`)

- Perché: «La destinazione non accetta il nome di questi file.»
- Cosa fare:
  1. «Rinomina il file sul PC: togli i caratteri  \ / : * ? " < > |  e gli spazi o i punti alla
     fine del nome.»
  2. «Se due file della stessa cartella hanno lo stesso nome e cambiano solo le maiuscole,
     rinominane uno: sulle penne e sui dischi esterni quei due nomi sono lo stesso file.»
  3. «Poi premi «Riprova i file non copiati».»

**7. fat32** (`advice.go:107-108`)

- Perché: «La destinazione %s è formattata FAT32, che non accetta file più grandi di 4 GB.» (`%s` è
  l'unità)
- Cosa fare: `fat32Steps(destRoot, false)` (VA `0x6e0b73`: `xor ecx,ecx`). Sono i due passi del
  §7.3 (convert e formattazione), più «Poi premi «Riprova i file non copiati».».

**8. spazio** (`advice.go:110-116`)

- Perché: «Sulla destinazione %s è finito lo spazio: sono rimasti fuori %s (%s).» Gli argomenti sono
  l'unità, `plural(n,"file")` e `fmtSize(byte)`.
- Cosa fare:
  1. «Libera spazio sull'unità (o collegane una più capiente).»
  2. «Premi «Riprova i file non copiati»: riparte da dove si è fermato, senza ricopiare quello che
     c'è già.»
  3. Solo se il cluster è di almeno 64 KiB (`cmp rcx,0x10000`, VA `0x6e0d13`): «Questa unità usa
     blocchi da %s: ogni file, anche minuscolo, occupa almeno %s. Con tanti file piccoli conviene
     formattarla NTFS, oppure exFAT con unità di allocazione più piccola.»

**9. lettura** (`advice.go:120-124`)

- Perché: «Windows non è riuscito a leggere questi file dal disco del PC (errore di lettura o file
  system danneggiato). Spesso è il primo segno di un disco che sta cedendo.»
- Cosa fare:
  1. «Controlla subito la salute del disco con STARNET Polaris o con CrystalDiskInfo: se lo stato è
     «Attenzione» o «A rischio» il disco va sostituito. Tutto quello che si leggeva è già nella
     copia.»
  2. «Premi «Riprova i file non copiati»: a volte al secondo tentativo il disco riesce a leggerli.»
  3. «Non lanciare «chkdsk /r» adesso: su un disco che sta cedendo può peggiorare le cose. A dati
     salvati, «chkdsk C: /scan» controlla il file system senza riavviare.»
  4. «Per i file che restano illeggibili serve un recupero a basso livello: avvia il PC dalla penna
     con SalvaDati.iso, la versione avviabile, oppure clona il disco con ddrescue, che salta i
     settori rovinati.»

**10. scrittura** (`advice.go:128-131`)

- Perché: «La destinazione ha dato errori mentre scrivevo o rileggevo questi file. Di solito è la
  porta o il cavo USB, oppure l'unità che sta cedendo.»
- Cosa fare:
  1. «Collega l'unità a una porta USB sul retro del PC, senza hub né prolunghe, e premi «Riprova i
     file non copiati».»
  2. «Controlla il file system della destinazione: Prompt dei comandi come amministratore →  chkdsk
     %s /f»
  3. «Se gli errori tornano su file diversi, l'unità è difettosa o ha una capacità falsa: provala
     con H2testw e sostituiscila. Non fidarti di quella copia.»

**11. dispositivo** (`advice.go:135-138`)

- Perché: «L'unità di destinazione è sparita a metà lavoro: si è staccata o si è spenta.»
- Cosa fare:
  1. «Ricollegala a una porta USB del PC, meglio sul retro e senza hub. Un disco esterno senza
     alimentatore ha bisogno di una porta USB 3 (blu) o di un hub alimentato.»
  2. «Premi «Riprova i file non copiati». Se hai chiuso Vega, riaprilo e scegli «Aggiorna la copia
     esistente»: riprende dai file mancanti.»
  3. «Se si scollega da sola: Pannello di controllo → Opzioni risparmio energia → Modifica
     impostazioni combinazione → Cambia impostazioni avanzate risparmio energia → Impostazioni USB →
     Impostazione di sospensione selettiva USB → Disabilitata.»

**12. protetta** (`advice.go:142-145`)

- Perché: «La destinazione è in sola lettura: Windows non lascia scriverci.»
- Cosa fare:
  1. «Se la penna o la scheda SD ha un selettore di blocco (lock), spostalo.»
  2. «Prompt dei comandi come amministratore:  diskpart  →  list disk  →  select disk N (il numero
     della penna: controlla la dimensione!)  →  attributes disk clear readonly»
  3. «Se la penna è diventata di sola lettura da sola, la memoria è a fine vita: va sostituita.»

**13. cloud** (`advice.go:149-152`)

- Perché: «Questi file stanno su OneDrive e non sul PC: per copiarli Windows doveva scaricarli, e il
  download non è riuscito (OneDrive chiuso, non connesso o senza Internet).»
- Cosa fare:
  1. «Apri OneDrive (l'icona della nuvola vicino all'orologio) e controlla che sia connesso e
     sincronizzato.»
  2. «In Esplora file: tasto destro sulla cartella di OneDrive → «Mantieni sempre su questo
     dispositivo». A download finito premi «Riprova i file non copiati».»
  3. «In alternativa lasciali nel cloud: si ritrovano accedendo a OneDrive con lo stesso account dal
     nuovo PC.»

**14. virus** (`advice.go:156-158`)

- Perché: «L'antivirus ha impedito di leggere questi file perché li considera infetti o
  indesiderati.»
- Cosa fare:
  1. «Guarda che cosa ha trovato: Sicurezza di Windows → Protezione da virus e minacce → Cronologia
     protezione.»
  2. «Non forzare la copia. Solo se sei certo che sia un falso allarme, consenti il file da quella
     schermata e premi «Riprova i file non copiati».»

**15. modificato** (`advice.go:162-188`)

- Perché: «Questi file sono nella copia, ma cambiavano mentre venivano letti (programma aperto,
  posta in arrivo, registri): la copia potrebbe essere stata presa a metà di una modifica.»
- Cosa fare:
  1. «Chiudi i programmi che li usano.». Se Vega ha riconosciuto dei programmi, diventa «Chiudi sul
     PC: » + programmi + «.» (`advice.go:166-167`).
  2. «Premi «Riprova i file non copiati»: vengono ricopiati anche questi.»

**16. verifica** (`advice.go:171-173`)

- Perché: «Dopo la copia Vega ha riletto questi file dalla destinazione e non coincidevano con
  l'originale, anche dopo averli ricopiati una seconda volta. Le copie difettose sono state
  eliminate, per non confonderle con quelle buone.»
- Cosa fare:
  1. «Cambia porta USB (direttamente sul PC, niente hub) e premi «Riprova i file non copiati».»
  2. «Se succede ancora, la destinazione è difettosa o ha una capacità falsa: controllala con
     H2testw oppure con  chkdsk %s /f  e usa un'altra unità.»

**18. non-tentato** (`advice.go:177-179`)

- Perché: «La copia si è fermata prima di arrivare a questi file.»
- Cosa fare:
  1. «Premi «Riprova i file non copiati» per completarla: quello che è già stato copiato resta e non
     viene rifatto.»
  2. «Se hai chiuso Vega: riaprilo, scegli la stessa unità e «Aggiorna la copia esistente».»

**17. speciale e 19. altro** (caso predefinito, `advice.go:183-185`)

- Perché: «Windows ha rifiutato questi file con un errore che non rientra nei casi comuni: codice e
  messaggio sono accanto a ogni file.» (124 byte, VA `0x895b42`)
- Cosa fare:
  1. «Premi «Riprova i file non copiati».»
  2. «Se l'errore resta, prova a copiare a mano uno di questi file con Esplora file: il messaggio
     che compare indica la causa esatta.»

### 12.4 Come si indovina il programma (`guessProgram`, `advice.go:192-237`)

Riceve il percorso in minuscolo, con «/» trasformata in «\». Esamina solo i primi 4000 problemi di
ogni gruppo (`summary.go:247`, `cmp rsi,0xfa0`).

| Estensione o percorso | Programma | Database |
|---|---|---|
| .ost, .pst | Outlook | no |
| .ldb, .mdb, .accdb, .laccdb | Access | sì |
| .ldf, .mdf, .ndf | SQL Server | sì |
| .fdb, .gdb | Firebird | sì |
| .ibd, .myd, .myi | MySQL/MariaDB | sì |
| .vhd, .vdi, .vhdx, .vmdk, .avhdx | «la macchina virtuale accesa» | no |
| `\thunderbird\` | Thunderbird | no |
| `\mozilla\firefox\` | Firefox | no |
| `\google\chrome\` | Chrome | no |
| `\microsoft\edge\` | Edge | no |
| `\microsoft\teams\` oppure «msteams» | Teams | no |
| `\microsoft\onedrive\` | OneDrive | no |
| `\microsoft\outlook\` | Outlook | no |
| `\whatsapp` | WhatsApp | no |
| `\telegram desktop\` | Telegram | no |
| .xls, .xlsb, .xlsm, .xlsx | Excel | no |
| .doc, .docm, .docx | Word | no |
| .ppt, .pptx | PowerPoint | no |

La colonna «database» viene dal valore restituito in `cl` (`mov ecx,0x1` oppure `xor ecx,ecx` prima
di ogni `ret`, VA `0x6e1446`-`0x6e18da`).

## 13. Il riepilogo e l'esito (`buildSummary`, `summary.go:139-407`)

### 13.1 Gruppi di problemi

Per ogni causa, `buildSummary` costruisce un gruppo `{key, title, sev, count, bytes, dirs, why,
steps, examples[]}` (`summary.go:228-269`).

- Gli esempi salvati nel JSON sono al massimo 6 per gruppo (`summary.go:261`,
  `cmp [rsp+0x468],0x6`; lettura probabile). Ogni esempio è `{path, size, msg, code, dir, when}`.
- Il testo dell'esito conta solo i gruppi di gravità «errore» (`summary.go:324`).
- Con verifica completa si aggiunge « e verificati» (`summary.go:331`).

### 13.2 La scelta dell'esito

Le condizioni si provano in quest'ordine.

| # | Condizione | outcome | Esito (riga del TXT) | Titolo | Sottotitolo | Prova |
|---|---|---|---|---|---|---|
| 1 | Errore fatale | interrotta | «INTERROTTA: » + messaggio | «Copia interrotta» | — | `summary.go:336-338` |
| 2 | Fermata dall'utente durante la verifica (nessun errore, verifica completa, verificati < da copiare) | interrotta | «INTERROTTA dall'utente durante la verifica: %s copiati, %s riletti e confrontati» | «Verifica interrotta» | «I %s file sono tutti nella copia, ma solo %s sono stati riletti e confrontati con l'originale. «Riprendi la copia» completa la verifica.» | `summary.go:340-345` |
| 3 | Fermata dall'utente | interrotta | «INTERROTTA dall'utente: %s copiati, %s ancora da copiare» | «Copia interrotta» | «L'hai fermata tu: %s sono nella copia, ne mancano %s.» | `summary.go:347-350` |
| 4 | Gruppi di errori | errori | «COMPLETATA CON ERRORI: » + elenco unito con «, » e « e » | «Copia completata, ma » + … | «%s sono nella copia%s. Qui sotto trovi che cosa è rimasto fuori e come recuperarlo.» | `summary.go:352-362` |
| 5 | Solo note | note | «COMPLETATA (con note: » + … + «)» | «Copia completata» | «%s copiati%s. Ci sono alcune note da leggere qui sotto.» | `summary.go:364-380` |
| 6a | Tutto bene, nessun file | ok | «COMPLETATA: nelle cartelle scelte non c'erano file da copiare» | «Copia completata» | «Nelle cartelle scelte non c'erano file da copiare.» | `summary.go:385-386` |
| 6b | Tutto bene, tutti già presenti | ok | «COMPLETATA: la copia era già aggiornata» | «Copia completata» | «Tutti i %s file erano già nella copia, identici.» | `summary.go:388-389` |
| 6c | Tutto bene, gli altri casi | ok | «COMPLETATA: tutti i %s file copiati%s» | «Copia completata» | «Tutti i %s file sono nella copia%s.» | `summary.go:391-394` |

**Altri campi.**

- `totale`: «copiati %s file, %s» (`summary.go:405`).
- `balance`: «%s da copiare = %s copiati + %s già presenti + %s non copiati» (`summary.go:193`).
- Una cartella con solo i file sciolti porta il suffisso «  (solo i file sciolti)»
  (`summary.go:157`).

**`verSub`** (`summary.go:410-420`) completa le frasi con:

- « (presenza e dimensione controllate)», con verifica rapida;
- «, riletti dalla destinazione e identici all'originale»;
- « (%s riletti e identici all'originale)».

### 13.3 Le note

| key | Titolo | Testo | Passi |
|---|---|---|---|
| cloud | «%s solo online su OneDrive non copiati (%s)» | «Questi file non occupano spazio sul PC: stanno nel cloud e sul PC c'è solo il segnaposto. Non sono nella copia, ma sono al sicuro su OneDrive.» | «Per averli nella copia: in Esplora file, tasto destro sulla cartella di OneDrive → «Mantieni sempre su questo dispositivo»; a download finito rifai la copia con «Aggiorna la copia esistente».» / «Oppure nelle opzioni scegli «Scarica e copia anche i file solo online»: Vega li fa scaricare a Windows man mano (servono Internet, OneDrive acceso e spazio libero sul PC).» (`summary.go:274-279`) |
| link | «%s non seguiti» | «Sono collegamenti (giunzioni o link simbolici) che puntano a un'altra posizione: Vega non li segue, per non copiare due volte gli stessi dati e non girare in tondo. Se ti servono i dati a cui puntano, seleziona direttamente quella cartella.» | Le voci sono origine + «  →  » + destinazione, poi «… e altri %s» (`summary.go:283-292`) |
| presenti | «%s già presenti nella copia» | «Avevano la stessa dimensione e la stessa data di modifica dell'originale, quindi non sono stati ricopiati. La verifica con impronta riguarda i file copiati in questa esecuzione.» | — (`summary.go:300-302`) |
| date | «%s con la data di modifica non conservata» | «Il contenuto è stato copiato, ma la destinazione non ha accettato la data di modifica originale (capita con date fuori dall'intervallo 1980–2107 su penne FAT/exFAT).» | — (`summary.go:305-307`) |

### 13.4 Funzioni di testo

**`plural`** (`model.go:312-315`) scrive «1 X» oppure `fmtInt(n)` + « » + X. Le parole usate sono:

- file
- cartella
- cartella non letta
- collegamento
- collegamento non seguito
- data non conservata
- file modificato durante la copia
- file non copiato
- file riscaricato
- file solo online non copiato
- altro file

**`fmtSize`** (`model.go:268-284`): «%d byte», «%.0f KB», «%.1f MB», «%.2f GB», «%.2f TB».

**`fmtDuration`** (`model.go:289-301`): «%d h %d min», «%d min %d s», «%d s»; «—» quando manca;
«/s» per la velocità.

## 14. I file prodotti

`writeReports` (`report.go:29-48`, VA `0x71ab80`) scrive nell'ordine:

1. `Rapporto_SalvaDati.txt`
2. `Rapporto_SalvaDati.html`
3. `Elenco_problemi.csv`
4. `Verifica_SalvaDati.sha256`, solo se `hashes ≠ nil`, cioè con verifica completa
5. `SalvaDati_stato.json`, con `json.MarshalIndent(summary, "", "  ")`

Tutti stanno nella cartella della copia.

### 14.1 `Rapporto_SalvaDati.txt` (`writeTxt`, `report.go:70-229`)

**Codifica.** UTF-8 con BOM (`report.go:229`). Ogni riga termina con «\r\n»: la funzione interna
della riga 72 aggiunge `\r\n` a ogni `Sprintf`.

**Righe in ordine:**

1. «STARNET Vega per Windows » + versione + « - Rapporto della copia», sottolineata da tanti «=»
   quanti sono i caratteri (`report.go:73-75`).
2. «Esito: %s»
3. «PC di origine: %s»
4. «Utente: %s (amministratore: %s)», con «sì» o «no» (`report.go:83`, VA `0x71b711`: lunghezza 3
   o 2)
5. «Inizio: %s   Fine: %s   Tempo di lavoro: %s» (date nel formato `2006-01-02 15:04:05`,
   `summary.go:144`)
6. «Destinazione: %s  (%s%s)»: cartella della copia (`DestDir`), file system (`DestFS`) e, se c'è
   un'etichetta, «, etichetta "» + etichetta + «"» (`report.go:86-89`; campi +0xc8, +0xe8, +0xf8
   del `Summary`)
7. «Verifica: %s», con il testo di `verifyText` (`report.go:59-67`):
   - rapida: «rapida (controllate presenza e dimensione di ogni file sulla destinazione)»;
   - completa: «completa: %s file %s e confrontati con l'originale tramite impronta SHA-256», dove
     il secondo `%s` è «riletti direttamente dal dispositivo, senza passare dalla memoria di
     Windows,» (lettura diretta) oppure «riletti dalla destinazione» (se `verIndirect`).
8. «TOTALE: %s»
9. «Velocità media: %s», solo se la velocità c'è (`report.go:92`: lunghezza di `AvgSpeed`)
10. Solo dopo un «Riprova» (`Round` > 1, `report.go:95`): «Tentativi: %d (questo rapporto descrive
    lo stato dopo l'ultimo «Riprova»)»
11. «Attenzione: %s» con il campo `reportError`, solo se non è vuoto (`report.go:98-99`:
    `cmp QWORD PTR [rdx+0x298],0`, lunghezza di `ReportError` a +656). `finish` lo riempie dopo
    `writeReports` (`job.go:766-770`) e `rescue.func1` con «Il rapporto non è stato scritto.»: nel
    flusso normale il TXT appena scritto non ha questa riga. Chi riscriva il rapporto con il campo
    già pieno non è stato cercato.

**Sezioni:**

- **«CARTELLE SCELTE»** (`report.go:102`): una riga «  %s» per cartella.
- **«CONTROLLO DEI CONTI»** (`report.go:107`): righe «  %s%s  (%s)», con i puntini di `dots()`
  come riempitivo (`report.go:51-56`). Le etichette (`report.go:109-121`) sono:
  - «File trovati nelle cartelle scelte»
  - «Esclusi di proposito (file di sistema)»
  - «Solo online su OneDrive, non copiati»
  - «Da copiare»
  - «copiati adesso» (rientrata di 4 spazi)
  - «già presenti nella copia» (rientrata)
  - «NON copiati» (rientrata)
  - «Riletti e identici all'originale» (solo con verifica completa)
  - «Cartelle ricreate»
  - «Cartelle NON lette (contenuto non visto)»

  Chiude con «  I conti tornano: %s.» oppure «  ATTENZIONE, i conti non tornano: %s.»
  (`report.go:124`, `:126`).
- **«PROBLEMI E COSA FARE»** con «--------------------» (`report.go:131-132`). Per ogni gruppo:
  - «%d. %s - %s (%s)%s»: numero, titolo, quantità e dimensione; per la gravità «avviso» il suffisso
    è « [avviso: i file sono nella copia]» (`report.go:144`);
  - «   Perché: %s»;
  - «   Cosa fare:», poi «     %d) %s» per ogni passo;
  - «   Elenco:», poi al massimo **300** righe per gruppo (`report.go:161`, `cmp rbx,0x12c`). Ogni
    riga è «     %s%s%s» (`report.go:181`): «(cartella) » se è una cartella, il percorso e una
    parentesi (`report.go:167-175`). Con un codice di Windows la parentesi è «   [» + «codice %d»
    + (se c'è un messaggio) «: » + messaggio + «]»; senza codice è «   [» + messaggio + «]»; senza
    codice né messaggio non c'è;
  - oltre le 300: «     ... e altri %s: l'elenco completo è in %s», con `Elenco_problemi.csv`.

  Senza problemi la sezione è «PROBLEMI» con «  Nessuno.».
- **«NOTE»** con «----»: «- %s» per il titolo, «  %s» per il testo, «    * %s» per i passi o le voci,
  «      %s».
- **«ESCLUSI DI PROPOSITO»** con «--------------------». La frase «Non sono dati dell'utente e
  Windows li tiene sempre bloccati: copiarli non servirebbe.», poi «- %s: %s» per regola, con
  esempi «      %s».
- **«FILE DI QUESTA CARTELLA»**:
  - «  %s   questo rapporto»
  - «  %s  lo stesso rapporto, da aprire nel browser o stampare»
  - «  %s      l'elenco completo dei problemi (si apre con Excel)»
  - solo con verifica completa: «  %s le impronte SHA-256 dei file copiati: servono a ricontrollare
    la copia in futuro»
- **Ultima riga**: «Prima di staccare l'unità: chiudi Vega e usa «Rimozione sicura dell'hardware»
  di Windows.»

### 14.2 `Rapporto_SalvaDati.html` (`writeHTML`, `report.go:337-510`)

Le stringhe sono tutte in `html_stringhe.txt`, CSS compreso.

**Colore e titolo dell'esito:**

| outcome | Titolo | Colore |
|---|---|---|
| note | Completata con note | #1c714c |
| errori | Completata con errori | #935600 |
| interrotta | Interrotta | #bf282d |
| altri | Completata | #1c714c |

**Struttura:**

- **Logo.** `ui/img/logo-colore.svg` incorporato, con `width="1228" height="1014"` sostituito da
  `width="92" height="76"` (`report.go:349-354`).
- **Testa.** Inizia con «<!DOCTYPE html><html lang="it">», poi «<title>Rapporto Vega - » e il CSS
  in linea:
  - sfondo #f3f7fc, testo #071a33;
  - font «Segoe UI»;
  - larghezza massima 980px;
  - gruppi `.g` (#935600), `.g.err` (#bf282d), `.g.nota` (#0a6fc2);
  - regole `@media print`.
- **Intestazione** (`report.go:379-380`). «<h1>Vega · Rapporto della copia</h1>», poi una riga che
  inizia con «<div class="sub">PC <b>» con PC, utente, data e « · durata ».
- **Esito.** `<div class="esito"><b>titolo</b><p>… . …</p></div>`. Con errore fatale si aggiunge
  `<p class="ko">`.
- **«Controllo dei conti»** (`report.go:392-405`). Stesse etichette del TXT, ma la riga della
  verifica è «Riletti dalla destinazione e identici all'originale». Chiude con `<p class="ok">✔ I conti tornano: …` oppure
  `<p class="ko">I conti non tornano: …`.
- **«Dati della copia»** (`report.go:416`). Righe Destinazione, Unità, Inizio e durata (« di
  lavoro»), Verifica, Velocità media, Cartelle scelte.
- **«Problemi e cosa fare»** (`report.go:428`). Per gruppo:
  - un `<div>` di classe «g» (avviso) o «g err» (errore) (`report.go:434-437`), poi
    `<h3>titolo — N (dimensione)</h3>`, il perché e `<ol><li>…</ol>`;
  - `<div class="files">` con al massimo **200** voci per gruppo (`report.go:456`,
    `cmp rbx,0xc8`): un `<div>` con il percorso e, in uno `<span>`, codice e messaggio;
  - oltre: «<div><span>… e altri » + N + «: l'elenco completo è in » + nome del CSV +
    «</span></div>».
- **Note.** «<div class="g nota"><h3>» (`report.go:483`).
- **«Esclusi di proposito»** (`report.go:502`). Una tabella con la stessa frase del TXT.
- **Piede** (`report.go:508-509`, `concatstrings` di 7 pezzi a VA `0x724f01`). «<footer>» +
  «STARNET Vega» + « per Windows » + versione + « · rapporto generato il » + data + «.<br>Prima di
  staccare l'unità: chiudi Vega e usa «Rimozione sicura dell'hardware» di
  Windows.</footer></div></body></html>».

### 14.3 `Elenco_problemi.csv` (`writeProblemsCSV`, `report.go:250-283`)

- Senza problemi, cancella un eventuale file vecchio (`os.Remove`, `report.go:256`) e non lo
  ricrea.
- Altrimenti `os.Create` e un `bufio` da 256 KiB.
- **Intestazione** (86 byte, `report.go:264`): BOM UTF-8, poi
  `Gravità;Causa;Tipo;Percorso;Dimensione (byte);Quando;Codice di Windows;Messaggio` e CRLF.
- **Righe**: `%s;%s;%s;%s;%d;%s;%s;%s` e CRLF (`report.go:276`). Contengono **tutti** i problemi:

| Colonna | Contenuto | Tra virgolette? |
|---|---|---|
| Gravità | errore / avviso / nota | sì |
| Causa | titolo della causa | sì |
| Tipo | «file» o «cartella» | no |
| Percorso | percorso | sì |
| Dimensione (byte) | intero senza separatori | no |
| Quando | analisi / lettura dal PC / scrittura sulla destinazione / verifica sulla destinazione | sì |
| Codice di Windows | vuoto se 0, altrimenti il numero (`%d`, `report.go:274`) | no |
| Messaggio | messaggio di Windows | sì |

- **`csvField`** (`report.go:247`): mette sempre il campo tra virgolette e raddoppia le «"».
- Separatore «;». **Niente virgola decimale**: le dimensioni sono intere.

### 14.4 `Verifica_SalvaDati.sha256` (`writeManifest`, `report.go:289-330`)

1. Legge il file vecchio, se c'è. Divide in righe con «\n» e toglie «\r» (`report.go:293-294`).
   Tiene le righe più lunghe di 66 caratteri con « » in posizione 64 e «*» in 65, nella mappa
   `vecchio[percorso] = impronta`.
2. Per ogni file con `st=1` e impronta: 64 cifre esadecimali minuscole, « *», il percorso relativo
   con «/» e LF (`report.go:311-322`, cifre «0123456789abcdef»).
3. Per i file con `st=2` (già presenti) riusa l'impronta vecchia, se c'è.
4. **Senza BOM, righe LF.** È il formato binario di `sha256sum` (con `*`), con percorsi relativi
   alla cartella della copia.

### 14.5 `SalvaDati_stato.json` (`report.go:29-48`)

È il `Summary` serializzato con rientro di due spazi. Le chiavi, in ordine:

- version, outcome, esito, title, sub, pc, user, admin, started, finished, duration, seconds, round;
- destRoot, destDir, destName, destFS, destLabel, destKind, mode, verify, verifyDirect, cloud,
  threads, srcHDD;
- found, foundBytes, excluded, excludedBytes, cloudOnly, cloudBytes, todo, todoBytes, copied,
  copiedBytes, present, presentBytes, failed, failedBytes, warned, verified, verifiedBytes;
- dirs, dirsUnread, dirsNotMade, timeNotKept, avgSpeed, balanceOK, balance;
- groups[]{key, title, sev, count, bytes, dirs, why, steps, examples[]{path, size, msg, code, dir,
  when}};
- notes[]{key, title, text, steps, items};
- exclRules[]{rule, count, bytes, examples};
- fatal (omitempty), canRetry, reportError (omitempty), selected, totale.

### 14.6 Rapporto provvisorio (`writeProgressStub`, `report.go:18-27`)

Prima della copia scrive `Rapporto_SalvaDati.txt` con BOM:

```
STARNET Vega per Windows 1.3.0 - Rapporto della copia
=====================================================

Esito: IN CORSO (la copia non è ancora terminata: se leggi questo a copia ferma, è stata interrotta)
PC di origine: <pc>
Inizio: <2006-01-02 15:04:05>

Per completarla: apri Vega.exe, scegli questa unità e «Aggiorna la copia esistente».
```

I testi sono parola per parola (`report.go:20-25`). Le righe vuote vengono dalle sequenze di due CRLF
nelle stringhe di `report.go:21` e `:25`.

`listCopies` (`tree.go:304-360`) legge proprio questo file per classificare le copie trovate su
un'unità (§15.6).

### 14.7 `Vega.ini` (`tree.go:582-668`)

**Posizione e valori predefiniti.** Il file sta accanto all'exe (`exeDir()`). Valori predefiniti:
verifica completa, onedrive salta, animazioni normali, copie_in_parallelo 0 (automatico).

**Migrazione.**

1. Si legge `Vega.ini`.
2. Se non esiste, si legge `SalvaDati.ini`. Se la lettura riesce, lo si interpreta e si chiama
   `saveSettingsIn`, che scrive `Vega.ini` (`tree.go:639-640`).
3. `SalvaDati.ini` non viene cancellato: nessuna `Remove`.

**Lettura.**

- divide in righe con «\n», `TrimSpace`, `Cut` su «=»;
- chiave e valore in minuscolo e senza spazi; le righe senza «=» si ignorano;
- `verifica` = rapida | completa;
- `onedrive` = salta | scarica;
- `animazioni` = ridotte | normali;
- `copie_in_parallelo` = solo cifre (altrimenti 0), accettato fino a 16.

**Scrittura.** `os.WriteFile`, senza BOM, CRLF. Un valore non valido si scrive come predefinito:

```
; Impostazioni di STARNET Vega (si possono cambiare dal programma)
verifica=<rapida|completa>
onedrive=<salta|scarica>
copie_in_parallelo=<n>
animazioni=<ridotte|normali>
```

Le stesse impostazioni passano all'interfaccia in JSON: `{verify, cloud, threads, motion}`.

### 14.8 Altri file

- **`.ventoyignore`: non esiste.** Una ricerca senza maiuscole su tutto l'exe trova «ventoy» solo
  nel catalogo dei programmi (off `0x46adb6`, `0x471264`, `0x47e76d`).
- **`.vega-prova`**: file temporaneo della prova di scrittura, cancellato subito (§4.5).
- **`Caricamento_MEGA.txt` / `.stato`**: li scrive la parte MEGA (rapporto `mega/`). Il server li
  apre insieme ai rapporti (`hOpen`).
- **Lock di istanza**: `starnet-vega.json` (`main.go:51`); parte dell'interfaccia, non approfondita
  qui.

## 15. API di Windows, privilegi, unità

### 15.1 Aperture di file (`plat_windows.go`)

| Funzione | Riga | Accesso | Condivisione | Disposizione | Flag |
|---|---|---|---|---|---|
| `openSource` | 98-109 | GENERIC_READ | 7 (lettura, scrittura, cancellazione) | OPEN_EXISTING | `0x0A000000` = BACKUP_SEMANTICS \| SEQUENTIAL_SCAN |
| `openVerify` | 115-127 | GENERIC_READ | 7 | OPEN_EXISTING | `0x28000000` = NO_BUFFERING \| SEQUENTIAL_SCAN; se fallisce, alla riga 126 si ripiega su `openBuffered` |
| `openBuffered` | 130-141 | GENERIC_READ | 7 | OPEN_EXISTING | `0x08000000` |
| `setPathTimes` | 154-172 | `0x100` (FILE_WRITE_ATTRIBUTES) | 7 | OPEN_EXISTING | BACKUP_SEMANTICS, poi `SetFileTime` |

Altre funzioni:

- `setHandleTimes` (`144-151`): `SetFileTime(creazione, accesso = modifica, scrittura = modifica)`.
- `setAttrs` (`175-183`): `SetFileAttributes(attrs)`, oppure 0x80 se `attrs` vale 0.
- La scrittura delle copie passa da `os.OpenFile`, `os.Mkdir`, `os.MkdirAll` e `os.Remove`.

### 15.2 Privilegi

**`platInit`** (`plat_windows.go:40-43`):

1. `SetErrorMode(0x8001)` = SEM_FAILCRITICALERRORS | SEM_NOOPENFILEERRORBOX: niente finestre di
   errore di Windows per le unità assenti.
2. `enablePrivilege("SeBackupPrivilege")` (`45-61`): `OpenProcessToken(0x28)`,
   `LookupPrivilegeValue`, `AdjustTokenPrivileges` con SE_PRIVILEGE_ENABLED.

Il privilegio di backup, insieme a `BACKUP_SEMANTICS` nelle aperture, fa leggere a un amministratore
anche file e cartelle senza permesso di lettura. **SeRestorePrivilege non è chiesto**: la stringa
non è stata trovata.

**`isAdmin`** (`380-386`): se la variabile `VEGA_PROVA_UTENTE` vale «1» risponde falso (serve alle
prove); altrimenti controlla se il token è elevato (`Token.IsElevated`).

### 15.3 «Riavvia come amministratore»

**`relaunchElevated`** (`plat_windows.go:552-565`): `ShellExecute` con il verbo «runas" su
`os.Executable()`. Gli argomenti passano da `syscall.EscapeArg` e sono uniti con « »; la cartella di
lavoro è quella dell'exe; mostra la finestra (SW 1).

**`hElevate`** (`server.go:471-499`):

- rifiuta se c'è una copia in corso («Aspetta la fine della copia.») o un caricamento MEGA («Aspetta
  la fine del caricamento su MEGA.»);
- passa «--takeover», «--profilo=…» ed «--extra=a|b»;
- se Windows non concede i permessi risponde 409 con «Windows non ha concesso i permessi di
  amministratore (richiesta annullata).»;
- se riesce risponde `{"ok": true}` e dopo 400 ms (`0x17d78400` ns) chiude il server (`shutdown`).

### 15.4 Altre chiamate

- **`keepAwake`** (`618-630`): su un thread bloccato, `SetThreadExecutionState(0x80000001 =
  ES_CONTINUOUS|ES_SYSTEM_REQUIRED)` finché non arriva un segnale sul canale, poi `0x80000000`. Il
  PC non dorme; lo schermo può spegnersi.
- **`sessionUser`** (`392-404`): `WTSQuerySessionInformationW(0, 0xFFFFFFFF, 5 = WTSUserName)` e
  `WTSFreeMemory`.
- **LazyProc chiamate** (`lazyprocs.txt`; i nomi delle DLL non si leggono staticamente, §17):

  | Proc | Usata da |
  |---|---|
  | FindWindowW, ShowWindow | `hideOrphanWindow`, `focusWindow` |
  | IsIconic, SetForegroundWindow | `focusWindow` |
  | SetErrorMode | `platInit` |
  | GetDiskFreeSpaceW | `volumeStat` |
  | WTSQuerySessionInformationW, WTSFreeMemory | `sessionUser` |
  | SetThreadExecutionState | `keepAwake` |
  | GetDpiForSystem, SystemParametersInfoW | `windowSize` |

- **Funzioni di x/sys/windows collegate nell'exe**: CreateFile, SetFileTime, SetFileAttributes,
  OpenProcessToken, LookupPrivilegeValue, AdjustTokenPrivileges, GetTokenInformation,
  Token.IsElevated, Token.KnownFolderPath, ShellExecute, FlushFileBuffers, DeviceIoControl,
  GetDriveType, GetDiskFreeSpaceEx, GetVolumeInformation, GetLogicalDrives, CloseHandle,
  FormatMessage, CoTaskMemFree, MessageBox, GetWindowThreadProcessId, LoadLibrary e simili, e le
  conversioni UTF16.

**Assenze verificate** (conteggio con `grep -a -c -F` nell'exe):

- VssApi, CreateVssBackupComponents, GLOBALROOT, HarddiskVolumeShadowCopy, vssadmin: 0;
- ReadEncryptedFileRaw e OpenEncryptedFileRaw: 0;
- BackupRead e BackupWrite: 0;
- CopyFileExW e CopyFile2: 0;
- FindFirstStreamW: 0.

`SetSecurityInfo`, `GetSecurityInfo` e `SetFileInformationByHandle` compaiono una volta come nomi
nella tabella di x/sys/windows. I loro involucri **non** sono collegati: non compaiono fra le
funzioni in `funcs.tsv`.

**Quindi il vecchio Vega non usa le copie shadow (VSS)**: un file aperto in esclusiva resta non
copiato. Non copia EFS «raw», permessi o flussi alternativi.

### 15.5 Unità

**`driveKind`** (`240-259`), da `GetDriveType`:

| Valore | Tipo |
|---|---|
| 1 | assente |
| 2 | rimovibile |
| 3 | fisso |
| 4 | rete |
| 5 | cd |
| 6 | ram |
| altro | altro |

**`listVolumes`** (`308-359`):

1. `GetLogicalDrives` e radici «X:\».
2. Salta cd, assente e altro.
3. Una goroutine per unità, raccolte con `select` e un timer di 2,5 s (`0x9502f900` ns).

**`volumeStat`** (`262-289`) e **`freeSpace`** (`292-302`): `GetDiskFreeSpaceEx` e informazioni del
volume; su un percorso senza unità, «percorso senza unità».

### 15.6 Disco di Windows, unità di partenza, copie trovate

**`buildInfo`** (`tree.go:187-288`):

- `sysRoot = Getenv("SystemDrive") + "\"` (`systemRoot`, `plat_windows.go:363-367`).
- `exeRoot = volumeRootOf(exeDir())` (`tree.go:193-194`).
- Per ogni volume: `isSystem`, `isExe` e **`usable = !isSystem`** (`tree.go:253`). Il disco di
  Windows non si può scegliere come destinazione, con il motivo «è il disco di Windows: la copia va
  fatta su un'unità esterna» (`tree.go:255`) e l'etichetta «Disco di Windows (X:)» (`tree.go:263`).
  Le altre unità sono «etichetta (X:)».
- `driveSub` (`tree.go:291-296`) scrive «disco», «unità rimovibile», «unità di rete», «disco RAM»,
  con «, » e « usati su ».
- **Destinazione proposta**:
  1. l'unità utilizzabile da cui è partito Vega (`isExe`, `tree.go:270-271`), cioè la penna;
  2. altrimenti la prima utilizzabile di tipo «rimovibile», poi «fisso», poi «rete»
     (`tree.go:274-278`).
- Per ogni unità utilizzabile chiama `listCopies` (`tree.go:283-285`).

**`listCopies`** (`tree.go:304-360`):

1. Trova le cartelle che corrispondono all'espressione del §4.4.
2. Legge `Rapporto_SalvaDati.txt` (toglie il BOM, divide con «\n») e prende «Esito:», «PC di
   origine:», «TOTALE:».
3. Classifica secondo l'inizio dell'esito:

| Esito inizia con | Classe |
|---|---|
| «COMPLETATA CON ERRORI» | avvisi |
| «COMPLETATA (» | note |
| «COMPLETATA» | ok |
| «IN CORSO» | incompleta |
| «INTERROTTA» | interrotta |
| altro | sconosciuto |

### 15.7 Albero utenti e cartelle con i conteggi (`tree.go:110-572`)

**Profili** (`listProfiles`, `primaryProfile`, `tree.go:130-184`):

- La cartella dei profili viene dal registro (`ProfileList` / `ProfilesDirectory`), altrimenti
  «Users».
- Profili saltati: default, default user, all users, defaultuser0, defaultuser100000,
  wdagutilityaccount, defaultapppool.
- Pubblica: «pubblico» / «Pubblica» / «cartelle condivise tra tutti gli utenti».
- Altri testi:
  - «l'utente che sta usando il PC»
  - «serve riavviare come amministratore»
  - «altro utente di questo PC»
  - «altra» / «cartella senza un profilo utente»
  - «reindirizzata» / «fuori dal profilo: »

**Nomi italiani delle cartelle note** (`map.init.2-3`, `tree.go:110-119`):

| Cartella | Nome mostrato |
|---|---|
| desktop | Desktop |
| documents | Documenti |
| downloads | Download |
| pictures | Immagini |
| music | Musica |
| videos | Video |
| favorites | Preferiti |
| contacts | Contatti |
| links | Collegamenti |
| saved games | Giochi salvati |
| searches | Ricerche |
| 3d objects | Oggetti 3D |
| appdata | AppData (dati dei programmi) |

**`listDir`** (`tree.go:364-433`) segna:

- i collegamenti: «collegamento: non viene seguito»;
- le cartelle di sistema: «cartella di sistema: non contiene dati dell'utente»;
- le copie: «è una copia dei dati già fatta»;
- OneDrive: « (cartella di OneDrive)».

**Conteggi** (`sizer`, `tree.go:463-572`):

- `SizeInfo{files, bytes, cloudFiles, cloudBytes, denied, partial}` per cartella, in cache per
  `normKey`.
- Un semaforo con capacità **2** limita i calcoli contemporanei: `newSizer` (`tree.go:463`, inline in
  `newServer` a `server.go:63`) crea il canale con `mov ebx,0x2` a VA `0x72a339`.
- `walk` (`tree.go:501-572`) segue le stesse regole dell'analisi:
  - `fileRule`, compresa NTUSER.DAT (`tree.go:520`, `:549`);
  - `dirRule` alla radice (`:538`);
  - niente cartelle «SalvaDati_» (`:539`);
  - niente collegamenti (`isLinkDir`, `:538`);
  - `attrs & 0x441000` conta come cloud (`:555`);
  - le cartelle illeggibili contano in `denied` (`:513-514`).

## 16. Conseguenze per il nuovo Vega

Sono fatti dell'exe, non decisioni.

### 16.1 Nome della cartella scelto dal tecnico

Nel vecchio Vega il nome è fisso in quattro punti:

1. `prepare` lo costruisce da solo in modalità nuova e ignora `folder` (§4.3).
2. «aggiorna» accetta solo nomi che iniziano con «SalvaDati_» (§4.2).
3. L'analisi esclude come «copie già presenti» solo le cartelle «SalvaDati_…» alla radice
   dell'unità di destinazione (§5.2). La cartella della copia corrente è esclusa comunque, per
   percorso.
4. `listCopies`, l'espressione di `tree.go:299` e `sizer.walk`/`listDir` riconoscono solo
   `SalvaDati_<PC>_<data>_<ora>` (§15.6, §15.7).

Un nome libero deve cambiare tutti e quattro. Altrimenti, per esempio, una copia con nome libero
non compare fra le copie da aggiornare e si ricopierebbe dentro sé stessa se fosse sulla stessa
unità della sorgente.

### 16.2 Ritorno dei file sul PC nuovo

Il vecchio Vega non ha nessuna funzione di ritorno. Il ritorno potrà riusare:

- `Verifica_SalvaDati.sha256` (percorsi relativi, formato `sha256sum`);
- `destRelFor`, per ricostruire il percorso originale: `C\Users\…` diventa `C:\Users\…`;
  `Rete\server\…` diventa `\\server\…`; «radice».

## 17. Cosa non si è potuto recuperare, o è incerto

1. **I nomi delle DLL delle LazyProc.** Il puntatore alla `LazyDLL` è 0 nell'immagine e viene
   riempito da `main.init` a runtime. I nomi delle funzioni sono certi, la DLL no (per le API note
   è ovvia: user32, kernel32, wtsapi32).
2. **Il comportamento a runtime.** Niente è stato eseguito. Tempi, ordine reale dei lavoratori,
   esito su hardware vero, testi resi dall'interfaccia: non osservati.
3. **I dettagli di `newSelection`** (`model.go:89-137`): la semantica esatta della selezione per
   singolo file (`scan.go:198-202`) e del salto delle radici già scelte (`scan.go:188`) è una
   lettura probabile, non verificata istruzione per istruzione.
4. **`listVolumes`**: che cosa succede alle unità che rispondono dopo i 2,5 s (scartate o segnate)
   non è chiarito.
5. **`isLinkDir`** (`plat_windows.go:91-95`): non è verificato quali tag di reparse considera
   collegamenti. Per esempio, non è chiaro come tratta le cartelle di OneDrive o i punti di
   montaggio.
6. **Colori dell'HTML.** Le lunghezze delle stringhe di colore sono state assunte di 7 caratteri
   («#rrggbb»).
7. **Alcune stringhe di cui non si è risolta la lunghezza** («str?» in `stringhe_per_file.txt`,
   circa 405): i testi citati in questo rapporto sono stati ricontrollati uno per uno sull'exe
   (§18), ma nei listati restano frammenti senza lunghezza certa. Il ramo «   [» senza codice di
   `writeTxt` (`report.go:169`, VA `0x721cb0`) è letto dal flusso, non dalla lunghezza.
   Non è stato cercato chi riscriva il rapporto con `reportError` già pieno (§14.1).
8. **`Vega.ini`**: il valore scritto per `copie_in_parallelo` oltre 16 (limitato, ma a quanto non è
   verificato) e i permessi del file con `os.WriteFile`.
9. **Esempi per gruppo nel JSON**: il limite 6 (`summary.go:261`) è una lettura probabile del
   confronto.
10. **La cache di `sizer.walk`**: c'è una soglia di 400 000 (`cmp r9,0x61a80`, `tree.go:566`) che
    non è stata interpretata.
11. **Il registro**: dove scrive il registro (`main.go:94`; forse `--log`) non è approfondito. Spetta al
    rapporto dell'interfaccia.
12. **Interfaccia, catalogo, MEGA, server HTTP, WebView2**: fuori da quest'area, salvo i punti
    citati.

## 18. Artefatti e come rifare le prove

Tutti in `/tmp/claude-0/s/562569850086/scratchpad/vega/recupero/motore/`.

**Strumenti:**

- `vegastat/` e `vegastat.bin`: programma Go, solo libreria standard.
  - Comandi: `funcs`, `types`, `refs`, `data`, `annot`.
  - Esempio: `./vegastat.bin annot <Vega.exe> disasm.txt 'main.(*Job).copyOne'`.
- `py/pe.py` (lettura PE), `py/cattab.py` e `py/winmap.py` (tabella delle cause e mappa dei codici),
  `py/lazyprocs.py` (nomi delle LazyProc), `py/rng.py` (estrae un intervallo di indirizzi da un
  listato). Tutti con `python3 -I` e percorsi come argomenti.
- Verifica del rapporto: `py/citazioni.py` (ogni testo tra «» deve essere nell'exe), `py/cerca.py`
  (cerca stringhe con `\n`, `\r`, BOM), `py/righe.py` (ogni `file.go:N` citato deve esistere nella
  `pclntab`), `py/coppie.py` (testo citato e riga citata devono combaciare in `riferimenti.tsv`).

**Esito della verifica (20/12/2026).**

- 353 testi diversi tra «»: 341 sono nell'exe così come sono. I 12 restanti: due parole mie
  («probabile», «non verificato»); due con `\n` scritto come testo, trovati con l'a capo vero; uno
  con «…»; i cinque messaggi con la X al posto di `destRoot` e il loro frammento, trovati come pezzi
  separati (§9.4); «prova di scrittura», che sta in valori immediati (VA `0x6f2007`). Anche i nomi
  brevi di `fileRule`, `dirRule` e `guessProgram` stanno in immediati di `movabs`/`cmp`, decodificati
  uno per uno.
- 360 riferimenti `file.go:N`: tutte le righe esistono nella `pclntab`.
- 136 coppie testo-riga controllate in `riferimenti.tsv`: dove la riga era quella di un paragrafo
  vicino, è stata aggiunta la riga giusta.

**Risultati:**

| File | Contenuto |
|---|---|
| `funzioni.txt`, `funcs.tsv` | funzioni da `pclntab` con file e righe |
| `tipi.txt` | strutture |
| `disasm.txt` | disassemblaggio |
| `riferimenti.tsv` | 17473 riferimenti a stringhe, tipi, globali e chiamate |
| `stringhe_per_file.txt` | stringhe per file sorgente e riga |
| `tabelle.txt` | tabelle statiche di stringhe |
| `html_stringhe.txt` | testi e CSS dell'HTML |
| `lazyprocs.txt` | chiamate alle LazyProc |
| `an_*.txt` | listati annotati usati in questo rapporto: copia, analisi, verifica, consigli, controllo preliminare, riepilogo, rapporto, impostazioni, unità, privilegi |

## Appendice A: intervalli delle funzioni citate

Da `funcs.tsv`: inizio-fine VA, nome, file:righe. Le funzioni inline (`sameTime`, `dirRule`,
`destAlive`, `removeIfEmpty`, `codeTransient`) non hanno un intervallo proprio: le righe citate
vengono dalla catena di inline nei listati.

```
0x6e0440-0x6e1380  main.adviceFor                 advice.go:29-188
0x6e1380-0x6e1920  main.guessProgram              advice.go:192-237
0x6e1920-0x6e1d00  main.commonParent              advice.go:241-267
0x6ea440-0x6ea5c0  main.winCatFor                 cats.go:160-189
0x6ea5c0-0x6ea780  main.newWorker                 copy.go:34-39
0x6ea780-0x6eabe0  main.(*Job).makeDirs           copy.go:44-80
0x6eabe0-0x6eace0  main.(*Job).applyDirAttrs      copy.go:84-92
0x6eace0-0x6eaf40  main.(*Job).copyAll            copy.go:96-111
0x6eaf40-0x6eb280  main.(*Job).runLanes           copy.go:114-165
0x6eba40-0x6ec5c0  main.(*Job).copyOne            copy.go:187-254
0x6ec620-0x6ec9e0  main.(*Job).classifyFailure    copy.go:258-295
0x6ec9e0-0x6ecba0  main.(*Job).failFile           copy.go:297-310
0x6ecba0-0x6ecd20  main.createDest                copy.go:314-331
0x6ecda0-0x6edc60  main.(*Job).copyAttempt        copy.go:342-467
0x6edda0-0x6ee2a0  main.(*Job).pump               copy.go:472-515
0x6ee2a0-0x6eeb00  main.(*Job).pumpAhead          copy.go:522-623
0x6ef060-0x6ef500  main.(*Job).finalFlush         copy.go:632-662
0x6f0420-0x6f07a0  main.newJob                    job.go:233-260
0x6f0a00-0x6f0c00  main.(*Job).setPhase           job.go:286-292
0x6f0f80-0x6f13c0  main.(*Job).addProblem         job.go:319-329
0x6f13c0-0x6f16a0  main.(*Job).addExcluded        job.go:331-345
0x6f16a0-0x6f23a0  main.(*Job).prepare            job.go:349-423
0x6f23a0-0x6f27c0  main.(*Job).destError          job.go:432-446
0x6f27c0-0x6f2a60  main.(*Job).run                job.go:455-484
0x6f2b20-0x6f2ca0  main.(*Job).abortBeforeCopy    job.go:489-499
0x6f2ca0-0x6f2dc0  main.(*Job).copyAndVerify      job.go:501-518
0x6f2dc0-0x6f2f80  main.(*Job).rescue             job.go:522-543
0x6f32a0-0x6f34a0  main.(*Job).pickThreads        job.go:546-572
0x6f34a0-0x6f4160  main.(*Job).preflight          job.go:577-645
0x6f4160-0x6f4300  main.fat32Steps                job.go:649-660
0x6f4300-0x6f4a80  main.(*Job).retry              job.go:664-728
0x6f4b40-0x6f4be0  main.(*Job).resetCopyCounters  job.go:730-748
0x6f4be0-0x6f5000  main.(*Job).finish             job.go:751-777
0x6f5000-0x6f5160  main.(*Job).relPath            job.go:790-796
0x6f5740-0x6f5840  main.logf                      job.go:837-841
0x712060-0x712100  main.cleanPath                 model.go:75-86
0x712100-0x712720  main.newSelection              model.go:89-137
0x712880-0x712ac0  main.destRelFor                model.go:193-218
0x712ac0-0x712c40  main.safePCName                model.go:221-238
0x712c40-0x712d20  main.backupFolderName          model.go:243-244
0x712ee0-0x713160  main.fmtSize                   model.go:268-284
0x713160-0x713360  main.fmtDuration               model.go:289-301
0x716540-0x7165a0  main.platInit                  plat_windows.go:40-43
0x7165a0-0x716780  main.enablePrivilege           plat_windows.go:45-61
0x7167e0-0x7168a0  main.entryMeta                 plat_windows.go:78-86
0x7168a0-0x716940  main.isLinkDir                 plat_windows.go:91-95
0x716940-0x716bc0  main.openSource                plat_windows.go:98-109
0x716bc0-0x716de0  main.openVerify                plat_windows.go:115-127
0x716de0-0x717060  main.openBuffered              plat_windows.go:130-141
0x717060-0x717140  main.setHandleTimes            plat_windows.go:144-151
0x717140-0x717400  main.setPathTimes              plat_windows.go:154-172
0x717460-0x717580  main.setAttrs                  plat_windows.go:175-183
0x717700-0x7177e0  main.isVolumeRoot              plat_windows.go:235-237
0x7177e0-0x717900  main.driveKind                 plat_windows.go:240-259
0x717900-0x717ee0  main.volumeStat                plat_windows.go:262-289
0x717ee0-0x717fc0  main.freeSpace                 plat_windows.go:292-302
0x717fc0-0x718800  main.listVolumes               plat_windows.go:308-359
0x718ae0-0x718b40  main.isAdmin                   plat_windows.go:380-386
0x718b40-0x718cc0  main.sessionUser               plat_windows.go:392-404
0x719480-0x719680  main.seekPenalty               plat_windows.go:460-493
0x7196e0-0x719860  main.flushVolume               plat_windows.go:499-512
0x719a80-0x719ca0  main.relaunchElevated          plat_windows.go:552-565
0x719ee0-0x719fe0  main.keepAwake                 plat_windows.go:618-630
0x71a3a0-0x71ab80  main.(*Job).writeProgressStub  report.go:18-27
0x71ab80-0x71ad60  main.(*Job).writeReports       report.go:29-48
0x71ae20-0x71af20  main.verifyText                report.go:59-67
0x71af20-0x722260  main.(*Job).writeTxt           report.go:70-229
0x722260-0x722b00  main.(*Job).writeProblemsCSV   report.go:250-283
0x722b00-0x7230e0  main.(*Job).writeManifest      report.go:289-330
0x7230e0-0x726da0  main.(*Job).writeHTML          report.go:337-510
0x727320-0x727620  main.fileRule                  scan.go:21-37
0x727c00-0x727ce0  main.(*Job).scan               scan.go:85-92
0x727ce0-0x727fe0  main.(*Job).scanTree           scan.go:94-117
0x727fe0-0x7294c0  main.(*Job).scanDir            scan.go:122-233
0x7295a0-0x7298c0  main.(*Job).addLink            scan.go:236-256
0x7298c0-0x729e00  main.(*Job).rescanDir          scan.go:260-296
0x729e00-0x72a120  main.(*Job).matchExisting      scan.go:300-326
0x72a120-0x72a260  main.listDest                  scan.go:328-339
0x736740-0x736ce0  main.(*Server).hElevate        server.go:471-499
0x738160-0x7383c0  main.(*Job).problemView        summary.go:130-135
0x7383c0-0x73c9e0  main.(*Job).buildSummary       summary.go:139-407
0x73ca40-0x73cb40  main.verSub                    summary.go:410-420
0x73d440-0x73f440  main.buildInfo                 tree.go:187-288
0x73f800-0x740580  main.listCopies                tree.go:304-360
0x740620-0x741360  main.listDir                   tree.go:364-433
0x741b80-0x7427e0  main.(*sizer).walk             tree.go:501-572
0x742980-0x743100  main.loadSettingsIn            tree.go:590-642
0x743100-0x7435e0  main.saveSettingsIn            tree.go:645-668
0x7435e0-0x743ee0  main.(*Job).inventoryCheck     verify.go:13-48
0x743ee0-0x744080  main.(*Job).recheckCopied      verify.go:53-71
0x744080-0x7443a0  main.(*Job).unCopy             verify.go:75-86
0x7443a0-0x744660  main.(*Job).verifyAll          verify.go:90-112
0x744660-0x744fa0  main.(*Job).verifyOne          verify.go:114-169
0x745000-0x7453a0  main.(*Job).hashDest           verify.go:174-210
0x745620-0x745a60  main.(*Job).hashAhead          verify.go:240-306
```
