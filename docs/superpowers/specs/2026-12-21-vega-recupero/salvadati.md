# Formati delle copie SalvaDati: cosa deve rispettare il nuovo Vega

Rapporto del recupero «salvadati», 20/12/2026. Fonti: il progetto della penna (SalvaDati.iso in Python, launcher
STARNET.exe in C#) e il vecchio `Vega.exe`, letto solo in modo statico.

- `Vega.exe` non è mai stato eseguito, in nessun modo.
- Il repository della penna non è stato modificato.
- Script, file di lavoro e risultati stanno tutti in
  `/tmp/claude-0/s/562569850086/scratchpad/vega/recupero/salvadati/`.

---

## 0. In breve

1. **Nome della cartella:** `SalvaDati_<nome>_<AAAA-MM-GG>_<HHMM>`.
   - Il prefisso è esattamente `SalvaDati_`, maiuscole comprese.
   - Data e ora stanno in fondo e dopo non c'è niente. L'ora è locale, senza secondi.
   - Così lo scrivono l'ISO (`sd_copy.py` L54-60) e il vecchio Vega (`main.backupFolderName`, VA 0x712c40).
   - Così lo legge il launcher (`Api.cs` L217).
2. **Posizione:** la cartella sta nella radice dell'unità. Il launcher cerca solo nella cartella di STARNET.exe
   (`Api.cs` L224, `Program.cs` L101).
3. **Due copie nello stesso minuto:**
   - Il vecchio Vega sposta l'ora avanti di un minuto, fino a 600 volte, quindi il nome resta leggibile.
   - L'ISO aggiunge `_2`, `_3`. Il launcher non riconosce più il nome: come titolo mostra il resto del nome, come
     data quella della cartella.
   - Il nuovo Vega deve fare come il vecchio.
4. **Rapporto:** `Rapporto_SalvaDati.txt`, in UTF-8 con BOM e a capo CRLF.
   - Il launcher legge tre righe:
     - la prima `Esito:`;
     - l'ultima `PC di origine:` non vuota;
     - l'ultima `TOTALE:`.
   - Lo stato si ricava dall'inizio dell'esito, in quest'ordine:

     | Inizio dell'esito | Stato |
     |---|---|
     | `COMPLETATA CON ERRORI` | avvisi |
     | `COMPLETATA (` | note |
     | `COMPLETATA` | ok |
     | `IN CORSO` | non terminata |
     | `INTERROTTA` | interrotta |

5. **Rapporto provvisorio:** prima di copiare si scrive un rapporto con `Esito: IN CORSO ...`, sostituito alla fine.
   Lo fanno sia l'ISO (`sd_copy.py` L207) sia il vecchio Vega (`writeProgressStub`).
6. **Nome scelto dal tecnico:** funziona con tutti i lettori se si pulisce così:
   - lettere ASCII, cifre, `-` e `.` restano; spazio e `_` diventano `_` (regola del vecchio Vega);
   - in più i punti doppi diventano uno solo, perché il launcher non apre gli id che contengono `..`
     (`Api.cs` L393).
   - La riga `PC di origine:` deve restare il nome vero del PC: il launcher la mostra come titolo al posto del nome
     della cartella.
7. **Manifesto:**
   - Il vecchio Vega scrive `Verifica_SalvaDati.sha256` (SHA-256); l'ISO scrive `Verifica_SalvaDati.md5` (MD5).
   - La riga è la stessa: `<impronta esadecimale minuscola> *<percorso relativo con />` più LF, senza BOM.
   - Si controllano con `sha256sum -c` e `md5sum -c`.
8. **Struttura dentro la copia:** è diversa nei due programmi.
   - L'ISO raggruppa per utente ed etichetta italiana: `<utente>/Documenti/...`, `Pubblica/...`,
     `Altre cartelle in C/...`.
   - Il vecchio Vega ricopia i percorsi veri: `C\Users\<utente>\Documents\...`, `D\Dati\...`,
     `Rete\<server>\<condivisione>\...`.
   - Il ritorno deve riconoscere le due forme. La prima riga del rapporto dice quale programma ha fatto la copia.
9. **Penna Ventoy:** l'ISO mette un `.ventoyignore` vuoto nella cartella della copia. Il vecchio Vega no: la stringa
   non c'è nell'exe. Il nuovo Vega dovrebbe metterlo.
10. **Copie miste:** succedono nei due sensi.
    - L'ISO propone «Riprendi» su qualunque cartella `SalvaDati_<nome PC>_...` dello stesso PC, anche se l'ha fatta
      Vega, e ci scrive dentro la sua struttura.
    - Il vecchio Vega propone «Aggiorna la copia esistente» per le copie dello stesso PC nella radice dell'unità
      scelta, anche se le ha fatte l'ISO (fino a 3; §4.11, §7.7).
    - Il ritorno deve accettare una cartella con dentro tutte e due le strutture.

---

## 1. Fonti e metodo

**Penna.**
- Cartella `/home/user/penna-starnet`, branch `penna-starnet`, HEAD `b506384` (20/12/2026 01:16 UTC), nessuna modifica
  locale.
- Il codice dell'ISO è identico a quello messo nell'immagine. Il confronto con `cmp` tra `app/salvadati/*.py` e
  `build/live/config/includes.chroot_after_packages/opt/salvadati/` dà sd_copy, sd_util, sd_windows, sd_model, sd_gui
  e sd_cli identici.

**Prove vere fatte in questa sessione, nella mia cartella.**
- `prova_iso.py`:
  - prende una copia del codice dell'ISO (`prova_iso/app/`) e fa una copia vera di un profilo finto, con verifica e con
    `.ventoyignore`;
  - rilegge il risultato con le regole del launcher riscritte in Python.
  - Uscita: `prova_iso_uscita.txt`.
- `prova_nomi.py`: passa 13 nomi del tecnico nelle regole dell'ISO, del vecchio Vega e di una proposta. Uscita:
  `prova_nomi_uscita.txt`.
- Il launcher C# non è stato eseguito: le sue regole vengono dal sorgente.

**Vega.exe.**
- Go 1.24.7, windows/amd64, modulo `starnet/vega`, compilato con `-trimpath`.
- Non ha la tabella dei simboli ma ha la pclntab. Nomi delle funzioni e righe dei sorgenti (es. `main.backupFolderName` =
  `starnet/vega/model.go:243`) vengono dal mio lettore di pclntab (`pcln/`, solo libreria standard).
- Il resto viene da letture di byte, `objdump` su intervalli scelti e script miei. Il testo trovato nell'exe è trattato
  come dato.

**Indirizzi.**
- Per `.text` e `.rdata`, offset nel file = VA − 0x400A00 (`.text` VA 0x401000 = file 0x600; `.rdata` VA 0x7A7000 =
  file 0x3A6600).
- Le stringhe sono citate come «VA / file». Si ricontrollano con:
  `python3 -I leggi_va.py Vega.exe <VA> <lunghezza>` oppure `python3 -I cerca.py Vega.exe 0 "<testo>"`.

---

## 2. La copia di SalvaDati.iso

### 2.1 Dove nasce

- **Posizione della cartella:**
  - `CopyJob(build_plan(items), dest.mnt, folder, meta, ...)` (`sd_gui.py` L1039; `sd_cli.py` L113): la cartella nasce
    nella radice del volume scelto.
  - `self.backup_dir = os.path.join(dest_root, folder_name)` (`sd_copy.py` L98).
- **Volumi possibili:**
  - Penna Ventoy: la partizione exFAT, accanto alle ISO (testo d'aiuto `sd_gui.py` L72-73).
  - Penna fatta in modalità immagine (DD): la partizione exFAT «Copie PC» (`sd_disks.py` L16 e L710; `CLAUDE.md` della
    penna L78-80).
  - Disco esterno: la radice del disco.
- Il launcher vede le copie solo se stanno nella cartella di STARNET.exe (§3.1).

### 2.2 Nome

```python
# app/salvadati/sd_copy.py L54-60
def backup_folder_name(pc, dest_root=None):
    from sd_util import safe_name
    name = "%s%s_%s" % (FOLDER_PREFIX, safe_name(pc or "PC", 40).replace(" ", "_"), time.strftime("%Y-%m-%d_%H%M"))
    out, n = name, 2
    while dest_root and os.path.lexists(os.path.join(dest_root, out)):   # nuova copia nello stesso minuto
        out, n = "%s_%d" % (name, n), n + 1
    return out
```

- **Prefisso:** `FOLDER_PREFIX = "SalvaDati_"` (`sd_copy.py` L16).
- **Nome del PC:** è `meta["pc"]` (`sd_model.py` L338-341). Si prende, nell'ordine:
  1. il primo ComputerName letto dal registro delle installazioni copiate (`sd_windows.py` L258);
  2. il ComputerName del Windows che sta sullo stesso disco;
  3. `PC`.
- **Pulizia:** `safe_name(s, 40)` (`sd_util.py` L105-110), poi gli spazi diventano `_`.
  - I caratteri `<>:"/\|?*` e quelli sotto il 32 diventano `_`.
  - Spazi e punti ai bordi spariscono; un nome vuoto diventa `senza_nome`; il nome si tronca a 40 caratteri.
  - **Gli accenti restano.**
  - Test: `"PC con: spazi"` dà un nome che inizia con `SalvaDati_PC_con__spazi_` (`tests/test_unit.py` L785-788).
- **Data e ora:**
  - L'ora è quella locale della live: `%Y-%m-%d_%H%M`, cioè ore e minuti senza secondi.
  - La live usa il fuso Europe/Rome e legge l'orologio del PC come ora locale, come fa Windows
    (`build/live/config/hooks/normal/9900-salvadati.hook.chroot` L14-17: `/etc/localtime`, `/etc/timezone`,
    `adjtime` con `LOCAL`).
- **Due copie nello stesso minuto:** il nome prende `_2`, `_3`... (`sd_copy.py` L57-59; `tests/test_unit.py` L794-803).
  - Provato: `prova_iso_uscita.txt` dà `SalvaDati_PC-PROVA_2026-12-20_1821` e poi `SalvaDati_PC-PROVA_2026-12-20_1821_2`.
- **Documentazione indietro:** questi testi scrivono `SalvaDati_<nome PC>_<data>` senza l'ora:
  - `sd_gui.py` L75;
  - `CLAUDE.md` della penna, L37 e L80;
  - `launcher/pkg/LEGGIMI.txt`, L19 e L95.

### 2.3 Struttura dentro la cartella

**Come si forma il percorso.**
- Ogni file finisce in `backup_dir / prefisso / part.dst` (`sd_copy.py` L239).
- Il prefisso c'è solo se si copiano più installazioni di Windows (`sd_model.py` L312-326). Allora vale
  `<nome installazione>/`, con il nome formato così (`sd_windows.py` L204-205):
  - `safe_name(ComputerName)`, oppure `Windows` se manca il ComputerName;
  - più ` (Windows.old)` per l'installazione vecchia.

**Nome della cartella utente (`<utente>`).**
- È `safe_name(user.name)` (`sd_windows.py` L388).
- `user.name` è il nome della cartella del profilo, presa da `ProfileImagePath` (L305-315) o dalle cartelle di `Users`
  che contengono `NTUSER.DAT` (L316-327).
- Per l'utente pubblico è `Pubblica` (L334).

| Percorso nella copia | Cosa contiene | Fonte |
|---|---|---|
| `<utente>/Desktop`, `Documenti`, `Download`, `Immagini`, `Video`, `Musica` | la cartella nota, presa dove la indica Windows (anche reindirizzata in OneDrive o su un altro disco) | `sd_windows.py` L15-23 (etichette), L458 |
| `<utente>/<etichetta> (cartella locale)` | la vecchia cartella locale, se quella nota è reindirizzata e la locale ha ancora file | L460-469 |
| `<utente>/<nome della cartella OneDrive>` | OneDrive senza le cartelle note che contiene (già copiate sopra) | L477-484 |
| `<utente>/Altre cartelle del profilo` | il resto del profilo, senza AppData, `ntuser*` e cartelle che iniziano con `.` | L503-506 |
| `<utente>/Preferiti browser/<Chrome, Edge o Brave> - <profilo>/Bookmarks` (e `Bookmarks.bak`) | preferiti dei browser Chromium | L522-535 |
| `<utente>/Preferiti browser/Opera/Bookmarks` | preferiti di Opera | L538 |
| `<utente>/Preferiti browser/Firefox - <profilo>/` | l'intero profilo Firefox, senza cache | L539-546 |
| `<utente>/Posta/Outlook - file PST` | solo i `.pst` | L564 |
| `<utente>/Posta/Outlook - firme` | firme di Outlook | L567 |
| `<utente>/Posta/Thunderbird` | profilo di Thunderbird | L570 |
| `<utente>/Note adesive/plum.sqlite*`, `StickyNotes.snt` | Note adesive | L588, L591 |
| `Pubblica/<etichetta>` | le cartelle note dell'utente pubblico (niente extra: L474-475) | L334, L388 |
| `Altre cartelle in <lettera>` | cartelle create a mano nella radice dell'unità (non scelte all'inizio) | L614-617 |
| `Partizione <lettera ed etichetta>` | un'intera partizione dati (non scelta all'inizio) | L621-628 |

Esempi attesi dal test di integrazione (`tests/test_core.py` L120-131), con nomi finti:
- `mario.rossi/Documenti/contratto.pdf`, che sul PC finto sta in `Users/mario.rossi/OneDrive - <org>/Documenti/`
  (L145-147);
- `mario.rossi/Documenti (cartella locale)/vecchio.docx`;
- `mario.rossi/Preferiti browser/Chrome - Default/Bookmarks`;
- `Pubblica/Documenti/condiviso.txt`;
- `Altre cartelle in C/Scansioni/scan001.pdf`.

Nella copia non ci sono `desktop.ini`, `Thumbs.db` e i `~$` piccoli (`sd_tree.py` L21 e L174; `tests/test_core.py` L134).

### 2.4 File che l'ISO mette nella cartella della copia

| File | Quando | Formato | Fonte |
|---|---|---|---|
| `Rapporto_SalvaDati.txt` | sempre (provvisorio all'inizio, finale alla fine) | UTF-8 con BOM, CRLF, scritto in `.tmp` e poi rinominato | `sd_copy.py` L14, L207, L569-574 |
| `Rapporto_SalvaDati.txt.tmp` | solo per un attimo, durante la scrittura | come sopra | L571-574 |
| `Verifica_SalvaDati.md5` | solo con «verifica» attiva | UTF-8 senza BOM, LF | L15, L208-210, L405-409 |
| `.ventoyignore` | solo se la destinazione è la penna Ventoy | vuoto, non nascosto | L202-206; `sd_gui.py` L1038; `sd_cli.py` L114; test `test_unit.py` L970-976 |

L'ISO non scrive altro: niente HTML, CSV o JSON. Provato: l'elenco dei file è in `prova_iso_uscita.txt`.

### 2.5 Il rapporto dell'ISO riga per riga

Funzione `_write_report`, `sd_copy.py` L480-575.

| Riga | Testo | Fonte |
|---|---|---|
| 1 | `RAPPORTO SALVADATI 1.0` | L483; `VERSION = "1.0"` in `sd_util.py` L9 |
| 2 | 72 volte `=` | L484 |
| 3 | `Esito: <esito>` (valori sotto) | L485-492 |
| 4 | `Inizio: GG/MM/AAAA HH:MM   Fine: GG/MM/AAAA HH:MM   Durata: <durata>`; nel provvisorio `Fine: -   Durata: -` | L494-496; `fmt_datetime` in `sd_util.py` L97 |
| 5 | vuota | L497 |
| 6 | `PC di origine:  <pc>` (due spazi dopo i due punti) | L498 |
| | `Sistema:        <Windows (partizione, disco)>`, una riga per installazione | L499-500; `sd_model.py` L342 |
| | `Disco origine:  <descrizione>[ - S/N <numero di serie>]`, una riga per disco | L501-502; `sd_model.py` L343-348 |
| | `Destinazione:   <disco - volume>` | L503 |
| | `Cartella:       <nome della cartella>` | L504 |
| | `Verifica:       attiva (... impronte MD5 in Verifica_SalvaDati.md5)`, solo con la verifica | L505-507 |
| | vuota, `CONTENUTO`, 72 volte `-` | L508-510 |
| | per ogni voce, il titolo `<proprietario> - <etichetta>`: il proprietario è il nome dell'utente, con l'account tra parentesi se diverso | L511-514; `sd_model.py` L177, L184, L192; `sd_windows.py` L163-169 |
| | fino a 6 righe `    da: <percorso Windows>`, poi `    ... e altre N posizioni` | L515-518 |
| | `    copiati: N file (dim)[; gia' presenti da una copia precedente: N file (dim)]`; nel provvisorio `    previsti: N file (dim)` | L519-527 |
| | vuota | L528 |
| solo nel finale | `TOTALE: copiati N file (dim)`: sono **solo i file copiati in questo giro** | L530 |
| | `        gia' presenti e non ricopiati: N file (dim)`, se ce ne sono | L531-533 |
| | `        verificati identici all'originale: N file`, con la verifica e se non è interrotta | L534-535 |
| | `FILE NON COPIATI O CON PROBLEMI`, 72 volte `-`, righe `<categoria>: N file (dim)`; oppure `Nessun file escluso o con errori.` | L537-547; categorie L18-30 |
| | per ogni categoria, `[<categoria>]` e righe `  <percorso>   (<dim>, <messaggio>)`, poi `  ... e altri N file` | L548-560 |
| | `Note:` e due o tre righe `- ...` | L561-566 |
| ultima | `Creato da SalvaDati 1.0 il GG/MM/AAAA HH:MM` | L567-568 |

**Valori di `Esito`** (L485-492; il risultato si decide in L147-166):

| Risultato | Testo dell'esito |
|---|---|
| provvisorio | `IN CORSO (se leggi questa riga la copia non e' terminata)` |
| ok | `COMPLETATA` |
| warn (solo file «solo online» o OneDrive non leggibili) | `COMPLETATA (alcuni file OneDrive non erano presenti sul PC: vedi sotto)` |
| error | `COMPLETATA CON ERRORI (vedi elenco sotto)` |
| cancelled | `INTERROTTA dall'utente` |
| fatal | `INTERROTTA: <motivo>` |
| altro | `INTERROTTA` |

**Numeri** (`sd_util.py` L59-82):
- Migliaia col punto: `fmt_int`.
- Dimensioni in base 1024 (`fmt_size`):
  - unità byte, KB, MB, GB, TB, PB;
  - 2 decimali sotto 10, 1 sotto 100, nessuno sopra;
  - zeri finali tolti e virgola decimale.
- Esempio vero: `copiati: 3 file (4,89 KB)` e `TOTALE: copiati 4 file (4,9 KB)` (`prova_iso_uscita.txt`).

**Privacy:** il rapporto dell'ISO può contenere l'account dell'utente (anche un indirizzo e-mail, nel titolo delle voci)
e il numero di serie dei dischi del PC.

### 2.6 Il manifesto MD5 dell'ISO

```python
# app/salvadati/sd_copy.py L405-409
def _manifest_line(self, manifest, digest, dst):
    rel = os.path.relpath(dst, self.backup_dir)
    if "\n" in rel or "\\" in rel:
        return
    manifest.write("%s *%s\n" % (digest, rel))
```

- **Apertura:** il file si apre in modalità `"w"`, con `encoding="utf-8"` e `newline="\n"` (L208-210). A ogni giro
  si riscrive da capo.
- **Impronte:** MD5, scritte con `hexdigest()`, quindi minuscole (L411-424).
- **File già presenti** (ripresa): con la verifica, l'ISO rilegge l'originale per avere l'impronta (L306-310).
- **Percorso:** relativo alla cartella della copia, con `/`. I nomi con `\` o con un a capo non entrano nel manifesto.
- **Controllo:** l'ISO rilegge il manifesto con `^([0-9a-f]{32}) \*(.*)$` (L440). Un test lo verifica con
  `md5sum -c` (`tests/test_unit.py` L693-700).
- **Esempio vero:** `437175ba4191210ee004e1d937494d09 *utente/Documenti/contratto.pdf`
  (`prova_iso_uscita.txt`: niente BOM, niente CR). `md5sum -c` sulla copia prodotta dà `OK` per tutti e 4 i file.

### 2.7 Ripresa e «Riprendi»

**`find_previous`** (`sd_copy.py` L63-88):
- Cerca nella radice le cartelle che iniziano con `SalvaDati_<safe_name(pc,40) con spazi→_>_`.
- Le ordina al contrario per nome.
- Di ognuna legge i primi 4000 caratteri del rapporto (`utf-8-sig`) e si ferma alla prima riga `Esito:`:
  - `IN CORSO...` o `INTERROTTA...` contano come «interrotta»;
  - ogni altro esito come «completata»;
  - senza rapporto: «interrotta».

**La finestra** (`sd_gui.py` L1025-1036):
- Se trova copie, propone «Riprendi» sulla prima dell'elenco, cioè quella col nome più alto, oppure «Nuova copia».
- Con `_2` la prima è proprio quella col `_2` (provato: `find_previous` in `prova_iso_uscita.txt`).
- La finestra mostra data ed esito, **non quale programma ha fatto la copia**.

**Ripresa** (`sd_copy.py` L304-313):
- Un file già presente con la stessa dimensione e una data che differisce al massimo di 2 secondi non si ricopia.
- Date conservate:
  - dei file: `os.utime` (L365);
  - delle cartelle: rimesse alla fine (L226-230).
- Attributi di Windows (sola lettura, nascosto): l'ISO non li salva.

---

## 3. Cosa legge il launcher STARNET.exe

Sorgente: `launcher/src/Api.cs` (con `Util.cs`, `Program.cs` e `ui-src/app.js`).

### 3.1 Dove cerca e come elenca

**Dove cerca.**
- La radice è la cartella dell'exe, oppure `--radice` nelle prove (`Program.cs` L101).
- `Scan.Backups()` (`Api.cs` L220-267): `Directory.GetDirectories(App.Root, "SalvaDati_*")`, solo un livello.
  - Su Windows lo schema non distingue maiuscole e minuscole.
  - Le copie su un altro disco o in sottocartelle non si vedono.

**Cosa invia all'interfaccia.**
- Arriva a `GET /api/stato` come `st["copie"]` (L300, L351).
- Ogni voce ha `cartella`, `pc`, `data`, `rapporto` (vero/falso), `stato`, `esito` e `totale`.
- Ordine: per `data` decrescente, confrontando le stringhe (L265).
- La data è `yyyy-MM-dd HH:mm`:
  - viene dal nome della cartella;
  - se il nome non torna con l'espressione, dalla data di ultima modifica della cartella (`SafeTime`, L269-273).
- L'interfaccia la mostra con `Intl.DateTimeFormat('it-IT', …)` (`app.js` L10, L65-69).

### 3.2 Nome: l'espressione regolare

```csharp
// launcher/src/Api.cs L217-218
static readonly Regex BackupName = new Regex(@"^SalvaDati_(.+)_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})$", RegexOptions.IgnoreCase);
public const string Report = "Rapporto_SalvaDati.txt";
```

- **Il nome torna** (L230-235):
  - `pc` è il gruppo 1, con ogni `_` sostituito da uno spazio;
  - `data` è `AAAA-MM-GG HH:MM`.
  - Il gruppo 1 è «avido»: un nome con dei `_`, o che finisce con qualcosa simile a una data, funziona lo stesso.
    L'ultima data in fondo vince (provato in `prova_nomi_uscita.txt`, caso «sembra una data»).
- **Il nome non torna** (es. il `_2` dell'ISO):
  - `pc` è `name.Substring(10)`, cioè tutto il resto, data compresa e senza sostituire i `_`;
  - `data` è la data della cartella.
  - Provato: `prova_iso_uscita.txt`, seconda voce.

### 3.3 Campi letti dal rapporto

**Come legge** (L237-252):
- Trova il rapporto con `Fs.FindCI(dir, "Rapporto_SalvaDati.txt")`, che non distingue maiuscole e minuscole
  (`Util.cs` L371-382).
- Legge **i primi 256 KB** (`ReadHead`, L275-290) e li decodifica con `Text.ReadAuto` (`Util.cs` L349-357), che
  riconosce:
  - BOM UTF-16LE, UTF-16BE e UTF-8;
  - UTF-16 senza BOM;
  - poi prova UTF-8 rigoroso, altrimenti ANSI.
- Divide sul carattere `\n` e fa `Trim()` di ogni riga: anche le righe rientrate contano.

**Cosa prende da ogni riga** (confronto esatto, con maiuscole):

| Inizio della riga | Cosa prende | Quale vince |
|---|---|---|
| `Esito:` | `esito` = il resto della riga, senza spazi ai bordi | **la prima** (`&& esito == ""`) |
| `PC di origine:` | sostituisce il `pc` preso dal nome della cartella, se il resto non è vuoto | l'ultima non vuota |
| `TOTALE:` | `totale` | l'ultima |

- Se la lettura va in errore, l'esito diventa `rapporto non leggibile: <messaggio>` (L252).
- La riga `Inizio:` non si legge: la data viene sempre dal nome della cartella.

### 3.4 Stato ed etichette nell'interfaccia

`Api.cs` L253-258 confronta l'esito in maiuscolo, in quest'ordine. Le etichette vengono da `app.js` L779-782.

| L'esito inizia con | `stato` | Etichetta nell'interfaccia |
|---|---|---|
| `COMPLETATA CON ERRORI` | `avvisi` | Completata con errori |
| `COMPLETATA (` | `note` | Completata, con note |
| `COMPLETATA` | `ok` | Completata |
| `IN CORSO` | `incompleta` | Non terminata |
| `INTERROTTA` | `interrotta` | Interrotta |
| altro, o nessun rapporto | `sconosciuto` | Senza rapporto |

**Cosa mostra la scheda di ogni copia** (`vistaCopie`, `app.js` L784-809):
- titolo `c.pc`, in grande, e sotto `c.cartella`;
- la data;
- la pastiglia dello stato, con l'esito intero come suggerimento;
- il totale, con `copiati ` iniziale scritto `Copiati `;
- i pulsanti «Apri la cartella» e, se c'è il rapporto, «Leggi il rapporto».

### 3.5 Apertura: i controlli sugli id

```csharp
// launcher/src/Api.cs L393-399 (POST /api/apri, cosa = "copia" o "rapporto")
if (!Regex.IsMatch(id, @"^SalvaDati_[^\\/:*?""<>|]+$") || id.Contains("..")) return No("Copia non valida.");
string dir = Path.Combine(App.Root, id);
if (!Directory.Exists(dir)) return No("La cartella della copia non c'è più.");
if (what == "copia") { err = Shell.OpenFolder(dir, null); break; }
string rp = Fs.FindCI(dir, Scan.Report);
if (!File.Exists(rp)) return No("Questa copia non ha il rapporto.");
err = Shell.OpenFile(rp);
```

- **Prefisso:** il controllo **distingue le maiuscole**. Una cartella `salvadati_...` o `SALVADATI_...` compare
  nell'elenco (§3.1) ma risponde «Copia non valida.».
- **Caratteri vietati:** `\ / : * ? " < > |`. Spazi, accenti, virgole, `&` e `_` passano.
- **Punti doppi:** **ogni** `..`, anche in mezzo al nome (es. `Archivio..vecchio`), fa rifiutare l'id. La copia si
  vede ma non si apre (provato in `prova_nomi_uscita.txt`).
- **Fine riga:** senza opzioni, `$` di .NET accetta anche un `\n` finale. Il controllo successivo `Directory.Exists`
  però fallisce, quindi non è un rischio.
- **Come apre:**
  - «Apri la cartella» lancia `explorer.exe "<radice>\<id>"`, col percorso tra virgolette (`Shell.OpenFolder`,
    L487-500).
  - «Leggi il rapporto» apre **solo il .txt**, con il programma predefinito (`Shell.OpenFile`, L503-508). L'HTML del
    vecchio Vega non si usa.
- **Test di sicurezza:** `launcher/tests/sicurezza.py` L45-47 controlla che vengano rifiutati `../STARNET`,
  `SalvaDati_..\..\x` e `SalvaDati_X/../../etc`.

### 3.6 Altri punti che toccano le copie

- **Elenco delle ISO** (`IsoWalk`, `Api.cs` L177-208): salta ogni cartella che contiene `.ventoyignore` (L180) e, in
  radice, ogni cartella che inizia con `SalvaDati_` (L202-205). Le ISO dentro le copie non finiscono mai nell'elenco
  del launcher, con o senza `.ventoyignore`.
- **A cosa serve `.ventoyignore`:** al menu di Ventoy (commento in `sd_gui.py` L1038: «Ventoy non elenca le ISO
  copiate»). Il launcher crea lo stesso file, nascosto, in `PortableApps` e `STARNET` (`Program.cs` L147-148;
  `Util.cs` L459-469).

### 3.7 Nome scelto dal tecnico: cosa succede nel launcher

Il caso è `SalvaDati_<nome>_<data>_<ora>`. La tabella completa, provata, è al §5.

| Cosa c'è nel nome | Elenco (espressione L217) | Titolo | Apertura (L393) |
|---|---|---|---|
| spazi | ok | invariato | ok (`explorer.exe` riceve il percorso tra virgolette) |
| `_` | ok (gruppo avido) | ogni `_` diventa uno spazio | ok |
| accenti | ok | invariato | ok |
| `..` | ok | invariato | **rifiutata** |
| `\ / : * ? " < > \|` | non possono esistere in un nome di cartella Windows | — | — |
| prefisso con maiuscole diverse | elencata | — | **rifiutata** |
| qualcosa dopo l'ora (es. `_2`) | **non torna**: titolo = resto del nome, data = data della cartella | — | ok |
| virgole | ok | invariato | passa il controllo; con `explorer.exe` non provato |

- **Il titolo:** se nel rapporto c'è `PC di origine: <nome PC>`, il titolo diventa il nome del PC e il nome scelto dal
  tecnico resta visibile solo nella riga della cartella (L248).
- **Da decidere con Giovanni:** se il titolo deve essere il nome scelto, il nuovo Vega dovrebbe scrivere lì un testo
  diverso dal nome del PC. Così però cambia il significato della riga, che l'ISO non usa ma il vecchio Vega forse sì
  (§9).

---

## 4. Il vecchio Vega, ricavato dall'exe

### 4.1 Nome e doppioni

**`main.backupFolderName`** (`model.go:243`, VA 0x712c40-0x712d20).
- Chiama `safePCName`, poi `time.Time.Format` con il formato `2006-01-02_1504` (VA 0x87296f / file 0x471f6f, lungo
  0xf).
- Poi `runtime.concatstring4` unisce quattro pezzi:
  - `SalvaDati_` (VA 0x86f004 / file 0x46e604);
  - il nome pulito;
  - `_` (VA 0x96a7e0 / file 0x569de0);
  - la data.
- Risultato: `SalvaDati_<nome>_<AAAA-MM-GG>_<HHMM>`.

**`main.safePCName`** (`model.go:221`, VA 0x712ac0-0x712c40). Ogni carattere si decodifica con `runtime.decoderune`:
- `a-z`, `A-Z` e `0-9` restano (confronti a 0x712b27-0x712b44);
- `-` e `.` restano (`cmp $0x2d`, `cmp $0x2e` a 0x712b46 e 0x712b4b);
- spazio e `_` diventano `_` (`cmp $0x20`, `cmp $0x5f`, poi `WriteRune('_')` a 0x712b5a-0x712b64);
- **tutto il resto sparisce**, accenti compresi (`jne 0x712aec`).

Poi:
- `strings.Trim(s, "_.")` (insieme `_.` a VA 0x86a193 / file 0x469793, letto `_.PC`);
- se il nome è vuoto diventa `PC` (VA 0x86a195);
- si tronca a 40 byte (`cmp $0x28,%rbx` a 0x712be0).

C'è anche l'anteprima del nome nell'interfaccia, `folderExample()` (file 0x004df11b):
`INFO.pc.replace(/[^A-Za-z0-9.\-_ ]/g, '').replace(/ /g, '_') || 'PC'`, poi `'SalvaDati_' + pc + '_' + anno-mese-giorno + '_' + ore e minuti`.
È solo un'anteprima: non toglie `_` e `.` ai bordi e non tronca a 40.

**Doppioni: `main.(*Job).prepare`** (`job.go:349`, VA 0x6f16a0-0x6f23a0). Per una copia nuova c'è un ciclo:
1. `name = backupFolderName(pc, t)` (call a 0x6f1bd5);
2. `os.Lstat(dest + "\" + name)`;
3. se il nome è libero lo usa, altrimenti `t = t.Add(60 s)` (`movabs $0xdf8475800` = 60·10⁹ ns, a 0x6f1b39).

- Al massimo 600 tentativi (`cmp $0x258` a 0x6f1b84). Poi esce
  «Non riesco a scegliere un nome per la cartella della copia.» (VA 0x88cff9 / file 0x48c5f9).
- **Non c'è mai un suffisso `_2`.** Il nome resta nella forma che il launcher capisce. L'ora del nome può però essere
  avanti di qualche minuto rispetto all'avvio.

### 4.2 Destinazione e controlli in `prepare`

**Destinazione.**
- Una destinazione vuota dà «Scegli dove copiare: collega una penna o un disco esterno.» (VA 0x88cbde).
- Se `os.Stat` fallisce: «La destinazione %s non è raggiungibile...» (VA 0x891723).

**Modo «aggiorna»** (`movabs $0x616e726f69676761` = `aggiorna`, a 0x6f1783):
- Il nome della copia scelta, in minuscolo, deve iniziare con `salvadati_` e non contenere `\`, `/` o `:`
  (`strings.IndexAny` con `\/:` a VA 0x86a29d).
  - Se no: «La copia da aggiornare non è valida.» (VA 0x8834ee / file 0x482aee).
- La cartella deve esistere, altrimenti «La copia %s non c'è più su %s.» (VA 0x87fc69).
- **Nient'altro:** `prepare` non controlla chi ha fatto la copia.

**Destinazione dentro le cartelle da copiare.**
- Esce «La destinazione è dentro una delle cartelle da copiare (%s)...» (VA 0x892bff).
- È ammesso se la sorgente è la radice di un'unità (`main.isVolumeRoot`, call a 0x6f1e20).

**Prova di scrittura.**
- `os.MkdirAll(..., 0777)`, poi il file **`.vega-prova` nella cartella della copia** (VA 0x86fbcd / file 0x46f1cd).
  - Si crea con `OpenFile(0x241, 0666)`, cioè `O_WRONLY|O_CREATE|O_TRUNC`, e contiene «prova di scrittura»
    (`movabs` a 0x6f2005-0x6f2020).
  - Poi si cancella.
- Se qualcosa fallisce, la cartella appena creata si toglie.

**Posizione.** Le destinazioni sono unità:
- LEGGIMI L28-29: «La penna da cui è partito Vega è già scelta. Le altre unità collegate compaiono da sole»;
- `main.copiaValida` (`megaserver.go:270`, VA 0x70f8c0) accetta solo unità dell'elenco `listVolumes`.
- La copia nasce quindi nella radice dell'unità.

### 4.3 Struttura: `main.destRelFor`

`model.go:193`, VA 0x712880-0x712ac0, chiamata da `main.(*Job).addDir` (`scan.go:63`, call a 0x727804).

1. Ogni `/` diventa `\` (`strings.Replace` a 0x7128c0).
2. Il prefisso lungo dei percorsi di rete diventa `\\`: `\\?\UNC\` (`movabs $0x5c434e555c3f5c5c` a 0x7128cb) è
   sostituito con `\\` (VA 0x86a175).
3. Un prefisso `\\?\` (`cmpl $0x5c3f5c5c` a 0x71291e) si toglie.
4. Le unità di rete: `\\server\condivisione\...` diventa `Rete\` (VA 0x86acde / file 0x46a2de, 5 byte) più
   `TrimLeft(p, "\")`, poi `TrimRight` dei `\` finali (0x7129f2-0x712a2a).
5. Le lettere di unità (`p[1] == ':'`, `cmpb $0x3a` a 0x712970): `X:\percorso` diventa `ToUpper(X) + "\" + Trim(resto,
   "\")`. Per la radice di un'unità resta solo la lettera.
6. Altri percorsi: `Trim(p, "\")`. Il ramo non Windows usa `Trim(p, "/")` oppure `radice` (VA 0x86b864).

**Risultato:**
- `C:\Users\<utente>\Documents\x.txt` finisce in `<copia>\C\Users\<utente>\Documents\x.txt`;
- `\\NAS\Dati\y` finisce in `<copia>\Rete\NAS\Dati\y`.

Il LEGGIMI (L32-38) lo conferma: `C\Users\mario\Desktop\...`, `C\Users\mario\Documents\...`, `D\Dati\...`. I nomi delle
cartelle sono **quelli veri su disco**, cioè inglesi (`Documents`, `Pictures`...), non le etichette italiane.

### 4.4 File che il vecchio Vega mette nella cartella della copia

**`main.(*Job).writeReports`** (`report.go:29`, VA 0x71ab80) è chiamata da `main.(*Job).finish` (`job.go:751`) e
scrive, in quest'ordine:
1. `writeTxt`;
2. `writeHTML`;
3. `writeProblemsCSV`;
4. `writeManifest`, solo se la lista delle impronte non è vuota;
5. `json.MarshalIndent` di `main.Summary`.

Il rapporto provvisorio lo scrive `main.(*Job).writeProgressStub` (`report.go:18`), chiamata da `main.(*Job).run`
(`job.go:455`, call a 0x6f296f).

| File | Quando | Formato | Prova |
|---|---|---|---|
| `Rapporto_SalvaDati.txt` | provvisorio all'inizio, finale alla fine | BOM (VA 0x86a2ac) + testo, CRLF; scritto direttamente con `os.WriteFile`, non in modo atomico (0x720258-0x720288) | file 0x0047793f |
| `Rapporto_SalvaDati.html` | alla fine | da aprire o stampare (struttura non analizzata) | file 0x00478674; LEGGIMI L39 |
| `Verifica_SalvaDati.sha256` | con la verifica completa | §4.8 | file 0x00479f88 |
| `Elenco_problemi.csv` | solo se ci sono problemi; altrimenti `os.Remove` | §4.9 | file 0x004752e3; LEGGIMI L42 |
| `SalvaDati_stato.json` | alla fine | `json.MarshalIndent(..., "", "  ")`, `os.WriteFile` 0666, senza BOM | file 0x004761c8 |
| `Caricamento_MEGA.txt`, `Caricamento_MEGA.stato` | dopo un caricamento su MEGA | non analizzati (area MEGA) | file 0x00476164, 0x004778bb; LEGGIMI L43, L125-126 |
| `.vega-prova` | solo per un attimo, in `prepare` | «prova di scrittura» | file 0x0046f1cd |

`.ventoyignore`: **zero occorrenze** in `Vega.exe`. L'unica stringa `ventoy` (file 0x0047e76d) è l'indirizzo di
PortableApps `/apps/utilities/ventoy-portable`. `Verifica_SalvaDati.md5` e `RAPPORTO SALVADATI`: zero occorrenze.

### 4.5 Rapporto provvisorio (`writeProgressStub`, VA 0x71a3a0-0x71ab80)

```text
STARNET Vega per Windows <versione> - Rapporto della copia
=========================================================   (tanti = quanti i caratteri del titolo: countrunes + strings.Repeat)

Esito: IN CORSO (la copia non è ancora terminata: se leggi questo a copia ferma, è stata interrotta)
PC di origine: <pc>
Inizio:   <AAAA-MM-GG HH:MM:SS>

Per completarla: apri Vega.exe, scegli questa unità e «Aggiorna la copia esistente».
```

Prove:

| Pezzo | VA / file |
|---|---|
| `STARNET Vega per Windows ` | VA 0x87a9d3 / file 0x479fd3 |
| ` - Rapporto della copia` | VA 0x87905d |
| `Esito: IN CORSO (...)\r\n` | VA 0x89500d / file 0x49460d |
| `PC di origine: ` | VA 0x87297e |
| `Inizio:   ` (10 byte) | VA 0x86d975 |
| formato `2006-01-02 15:04:05` | VA 0x875cd0 / file 0x4752d0 |
| riga «Per completarla...» | VA 0x8938fe / file 0x492efe |

Il file si scrive con `os.WriteFile`: BOM più testo.

### 4.6 Rapporto finale (`main.(*Job).writeTxt`, `report.go:70`, VA 0x71af20-0x722260)

Formati in ordine di uso. L'elenco completo, con l'indirizzo della chiamata, è in `writeTxt_stringhe.txt`.

| Riga | Formato | VA |
|---|---|---|
| titolo | `STARNET Vega per Windows ` + versione + ` - Rapporto della copia`, poi la riga di `=` | 0x87a9d3, 0x87905d |
| esito | `Esito: %s` | 0x86e594 |
| PC | `PC di origine: %s` (uno spazio dopo i due punti) | 0x8743cf |
| utente | `Utente: %s (amministratore: %s)` | 0x87f217 |
| tempi | `Inizio: %s   Fine: %s   Tempo di lavoro: %s` (date `AAAA-MM-GG HH:MM:SS`) | 0x886dce |
| destinazione | `Destinazione: %s  (%s%s)` (con `, etichetta "…"`) | 0x879fac, 0x8712e5 |
| verifica | `Verifica: %s` | 0x8706f4 |
| totale | `TOTALE: %s` (una sola volta) | 0x86f054 |
| velocità | `Velocità media: %s` | 0x875caa |
| tentativi | `Tentativi: %d (questo rapporto descrive lo stato dopo l'ultimo «Riprova»)` | 0x890e26 |
| avviso | `Attenzione: %s` | 0x871da6 |

**Sezioni del rapporto finale:**
- `CARTELLE SCELTE` (VA 0x87298d), con righe `  %s`.
- `CONTROLLO DEI CONTI` (0x875cf6), con le voci:
  - «File trovati nelle cartelle scelte»;
  - «Esclusi di proposito (file di sistema)»;
  - «Solo online su OneDrive, non copiati»;
  - «Da copiare», «copiati adesso», «già presenti nella copia», «NON copiati»;
  - «Riletti e identici all'originale»;
  - «Cartelle ricreate», «Cartelle NON lette (contenuto non visto)»;
  - in fondo `  I conti tornano: %s.` oppure `  ATTENZIONE, i conti non tornano: %s.`.
- `PROBLEMI E COSA FARE` (0x876bdc) oppure `PROBLEMI` (0x86d985) con `  Nessuno.`. Ogni gruppo ha:
  - il titolo `%d. %s - %s (%s)%s`;
  - poi `   Perché: %s`, `   Cosa fare:` ed `   Elenco:`;
  - poi `     ... e altri %s: l'elenco completo è in %s`.
- `NOTE` (0x86a5d9).
- `ESCLUSI DI PROPOSITO` (0x876c04).
- `FILE DI QUESTA CARTELLA` (0x87908b): descrive `.txt`, `.html`, `.csv` e, con la verifica completa, il
  `.sha256`.

L'ultima riga è «Prima di staccare l'unità: chiudi Vega e usa «Rimozione sicura dell'hardware» di Windows.»
(VA 0x893b24).

Le date (`started`, `finished`) usano lo stesso formato `2006-01-02 15:04:05` (`buildSummary`, riferimenti a 0x7384e7
e 0x738520).

### 4.7 Valori di `Esito` (`main.(*Job).buildSummary`, `summary.go:139`, VA 0x7383c0-0x73c9e0)

| Codice | Stringa (VA / file) | `outcome` nel JSON |
|---|---|---|
| 0x73a747 | `INTERROTTA: ` + motivo (VA 0x870670 / file 0x46fc70) | `interrotta` (VA 0x86efc8) |
| 0x73a953 | `INTERROTTA dall'utente durante la verifica: %s copiati, %s riletti e confrontati` (0x891de8) | `interrotta` |
| 0x73ac4f | `INTERROTTA dall'utente: %s copiati, %s ancora da copiare` (0x88c340 / file 0x48b940) | `interrotta` |
| 0x73b092 | `COMPLETATA CON ERRORI: ` (0x879115 / file 0x478715, 0x17 byte) + elenco unito con `, ` (0x86a171) | `errori` (0x86b7f8) |
| 0x73b77f | `COMPLETATA (con note: ` (0x8783d9, 0x16 byte) + elenco + `)` | `note` (0x86a5ad) |
| 0x73b97c | `COMPLETATA: nelle cartelle scelte non c'erano file da copiare` (0x88da43) | `ok` (0x86a16b) |
| 0x73b9ea | `COMPLETATA: la copia era già aggiornata` (0x885199) | `ok` |
| 0x73bae8 | `COMPLETATA: tutti i %s file copiati%s` (0x8835cc) | `ok` |
| provvisorio | `IN CORSO (la copia non è ancora terminata: ...)` (§4.5) | — |

Tutti cominciano con i prefissi che il launcher conosce (§3.4). Lo stato viene giusto anche per il vecchio Vega.

### 4.8 `TOTALE`, numeri e manifesto SHA-256

**`TOTALE`:**
- La riga è `fmt.Sprintf("copiati %s file, %s", fmtInt(copiati + già presenti), fmtSize(byte copiati + byte già
  presenti))` (formato a VA 0x875db4 / file 0x4753b4; `buildSummary` 0x73bd08-0x73bded).
- Conta **tutta la copia**, compresi i file già presenti. Nell'ISO conta solo il giro, e la dimensione sta tra
  parentesi.

**Numeri:**
- `main.fmtInt` (`model.go:249`) separa le migliaia col punto (`movb $0x2e` a 0x712e31).
- `main.fmtSize` (`model.go:268`) lavora in base 1024 e mette la virgola decimale (`.` sostituito da `,`: VA
  0x96a778 → 0x86a15c). Formati:

  | Dimensione | Formato | VA |
  |---|---|---|
  | sotto 1024 byte | `%d byte` | 0x86c7ed |
  | sotto 1 MiB | `%.0f KB` | 0x86c7f4 |
  | sotto 1 GiB | `%.1f MB` | 0x86c7fb |
  | sotto 1 TiB | `%.2f GB` | 0x86c802 |
  | oltre | `%.2f TB` | 0x86c809 |

  Le soglie sono i double a VA 0x96bee8, 0x96bef8 e 0x96bf00. Gli zeri finali non si tolgono: 37,4 GB diventa
  `37,40 GB` (l'ISO scrive `37,4 GB`).

**`main.(*Job).writeManifest`** (`report.go:289`, VA 0x722b00-0x7230e0):
- **Percorso:** `<copia>\Verifica_SalvaDati.sha256` (VA 0x87a988).
- **Manifesto vecchio** (0x723040-0x723080): lo legge e lo divide sugli `\n`, togliendo i `\r`.
  - Ogni riga lunga più di 66 caratteri, con `[64] == ' '` e `[65] == '*'`, entra in una mappa:
    `mappa[riga[66:]] = riga[:64]`.
- **Scrittura:** `os.OpenFile(0x242 = O_RDWR|O_CREATE|O_TRUNC, 0666)`, con un `bufio` da 256 KB.
- **Per ogni file:**
  - se è copiato e ha l'impronta: esadecimale minuscolo (tabella `0123456789abcdef` a VA 0x873565) dei 32 byte
    SHA-256, poi ` *` (VA 0x86a1a1), poi il percorso relativo, poi `\n`;
  - se è già presente: riusa l'impronta vecchia dalla mappa.
- Niente BOM, solo LF.
- **Percorso relativo** (`main.(*Job).relPath`, `job.go:790`, VA 0x6f5000): `filepath.Rel(cartella copia, radice +
  "\" + nome)`, poi `\` diventa `/` (`replaceStringByte`, 0x6f50fe-0x6f5108). Esempio:
  `<64 hex> *C/Users/<utente>/Documents/x.txt`.

### 4.9 `Elenco_problemi.csv` (`main.(*Job).writeProblemsCSV`, `report.go:250`)

- **Intestazione**, con BOM (VA 0x893057 / file 0x492657):
  `Gravità;Causa;Tipo;Percorso;Dimensione (byte);Quando;Codice di Windows;Messaggio`, poi CRLF.
- **Righe:** `%s;%s;%s;%s;%d;%s;%s;%s\r\n` (VA 0x87aa69 / file 0x47a069).
  - Gravità, Causa, Percorso, Quando e Messaggio stanno tra virgolette, con `""` al posto delle virgolette interne.
  - Tipo è `file` o `cartella`, senza virgolette.
  - Codice è un numero oppure vuoto.

### 4.10 `SalvaDati_stato.json` (tipo `main.Summary`, 712 byte)

Decodificato con `tipo_go.py` dal descrittore di tipo a VA 0x866e60 (il tipo `*main.Summary` è a VA 0x7c9c00). Nomi JSON nell'ordine:

- **Intestazione:** `version`, `outcome`, `esito`, `title`, `sub`, `pc`, `user`, `admin` (bool).
- **Tempi:** `started`, `finished`, `duration`, `seconds`, `round`.
- **Destinazione:** `destRoot`, `destDir`, `destName`, `destFS`, `destLabel`, `destKind`.
- **Impostazioni:** `mode`, `verify`, `verifyDirect`, `cloud`, `threads`, `srcHDD`.
- **Conteggi:** `found`, `foundBytes`, `excluded`, `excludedBytes`, `cloudOnly`, `cloudBytes`, `todo`, `todoBytes`,
  `copied`, `copiedBytes`, `present`, `presentBytes`, `failed`, `failedBytes`, `warned`, `verified`, `verifiedBytes`,
  `dirs`, `dirsUnread`, `dirsNotMade`, `timeNotKept`, `avgSpeed`, `balanceOK`, `balance`.
- **Liste:**
  - `groups`: `[{key, title, sev, count, bytes, dirs, why, steps[], examples[{path, size, msg, code, dir, when}]}]`;
  - `notes`: `[{key, title, text, steps[], items[]}]`;
  - `exclRules`: `[{rule, count, bytes, examples[]}]`.
- **Chiusura:** `fatal`, `canRetry`, `reportError`, **`selected`** (le cartelle scelte, `[]string`), `totale`.

`user` e `pc` sono dati del PC e dell'utente: il ritorno non deve mostrarli fuori dalla copia.

### 4.11 Come il vecchio Vega elenca ed esclude le copie

**`main.listCopies(dir, pc string)`** (`tree.go:304`, VA 0x73f800-0x740580):
- **Chi la chiama:** `main.buildInfo` (`tree.go:187`), una volta per unità (ciclo a 0x73f122-0x73f18d; salta le unità
  che hanno falso un campo booleano, controllato a 0x73f153, che non ho decodificato). I due argomenti sono salvati a
  0x73f81d-0x73f835.
  - `dir` è la radice dell'unità.
  - `pc` è il nome di questo PC, da `main.hostName` (`plat_windows.go:370`, VA 0x718aa0):
    `os.Getenv("COMPUTERNAME")` (VA 0x8706e8 / file 0x46fce8) e, se è vuoto, `os.Hostname` (chiamata a 0x718acc).
    `buildInfo` lo chiama a 0x73d493, lo copia a 0x73d5b1-0x73d5c9 e lo passa a 0x73f17d-0x73f18d.
- **Cosa restituisce:** una `main.CopyView` per copia (tipo a VA 0x8534c0, 184 byte), azzerata per ogni cartella a
  0x73f96f. È quello che l'interfaccia legge in `INFO.copies`.
  - Il tipo l'ho trovato dal nome del campo: `SamePC` con il tag `json:"samePC"` sta a file 0x3b9c28; il campo che lo
    punta è a file 0x452bf8; l'elenco dei campi è a VA 0x853520. Decodificato con `tipo_go.py`.

  | Offset | Campo Go | JSON | Tipo |
  |---|---|---|---|
  | 0x00 | `Root` | `root` | string |
  | 0x10 | `Folder` | `folder` | string |
  | 0x20 | `PC` | `pc` | string |
  | 0x30 | `Date` | `date` | string |
  | 0x40 | `State` | `state` | string |
  | 0x50 | `Esito` | `esito` | string |
  | 0x60 | `Totale` | `totale` | string |
  | 0x70 | `Report` | `report` | bool |
  | 0x71 | `HTML` | `html` | bool |
  | 0x72 | `SamePC` | `samePC` | bool |
  | 0x78-0xa8 | `Mega`, `MegaQuando`, `MegaAccount`, `MegaDove` | stessi nomi in minuscolo, `omitempty` | string |

  Nel codice la struct sta a 0x158(%rsp): `pc` a 0x178, `date` a 0x188, `state` a 0x198, `esito` a 0x1a8, `totale`
  a 0x1b8, `samePC` a 0x1ca, i campi MEGA da 0x1d0.
- Legge le cartelle che, in minuscolo, iniziano con `salvadati_`.
- Usa la stessa espressione del launcher (file 0x0048c5be):
  `(?i)^SalvaDati_(.+)_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})$`.
  - Se torna:
    - `pc` è il gruppo 1 con `_` sostituito da uno spazio (`strings.Replace` a 0x73fa4b);
    - `date` è `AAAA-MM-GG hh:mm`: `concatstrings` di 9 pezzi a 0x73fbb4, con `-` (VA 0x86a15a), lo spazio
      (VA 0x96bea0) e `:` (VA 0x96a808).
  - Se no: `pc` è `nome[10:]` (0x73fbe3-0x73fc11) e `date` resta vuota. Il launcher invece usa la data della cartella.
- `state` parte da `sconosciuto` (VA 0x86fc0f, a 0x73f9d7).
- Controlla con `os.Stat` se c'è l'HTML.
- Del `.txt` legge **i primi 64 KB** (`mov $0x10000` a 0x73fdb8 e 0x73fdd0). Toglie il BOM, divide sugli `\n`, fa
  `TrimSpace` di ogni riga.
- Righe del rapporto, lette in avanti (0x740308-0x7404a1):
  - `Esito:` (VA 0x86b840 / file 0x46ae40): solo se `esito` è ancora vuoto (`cmpq $0x0,0x1b0(%rsp)` a 0x740389),
    quindi vince la prima;
  - `PC di origine:` (VA 0x871e4e / file 0x47144e): `TrimSpace(riga[14:])`; se non è vuoto prende il posto di `pc`
    (0x740491), quindi vince l'ultima non vuota;
  - `TOTALE:` (VA 0x86c85d / file 0x46be5d): `TrimSpace(riga[7:])`, salvato ogni volta (0x740454), quindi vince
    l'ultima.
  - Sono le regole del launcher (§3.3).
- `state` si ricava con la stessa scala di prefissi in maiuscolo del launcher (`IN CORSO` a 0x73fff6).
- **`samePC`** (0x7400b4-0x740136, salvato a 0x1ca(%rsp), cioè `CopyView.SamePC`), con il `pc` finale:
  `EqualFold(pc, nomeDelPC)` oppure `EqualFold(strings.Replace(pc, " ", "_", -1), safePCName(nomeDelPC))`.
- Poi `megaDiCopia` (0x74014d) e `sort.Slice`. Il confronto `listCopies.func1` (`tree.go:359`, VA 0x740580) prende
  `date` (offset 0x30) con `runtime.cmpstring` e mette prima la data più grande, cioè la più recente. Le copie senza
  data vanno in fondo.

**L'interfaccia propone «Aggiorna»** (JavaScript dentro l'exe, file 0x4dea86-0x4def34):

```js
// Aggiornare una copia già fatta dallo stesso PC?
const mine = (INFO.copies || []).filter(c => c.root === dest && c.samePC).slice(0, 3);
```

- Propone le prime 3 copie dell'elenco (quindi le più recenti) che stanno nella radice dell'unità scelta
  (`c.root === dest`) e hanno `samePC`.
- Ogni proposta è un pulsante «Aggiorna la copia esistente» (file 0x4dedde) «del <data>», con lo stato e la nota
  «copia solo i file nuovi, cambiati o mancanti» (file 0x4dee63).
- Se la cartella scelta non è più tra queste, torna a «Nuova copia» (file 0x4deb3e).
- Il controllo vero lo fa poi `prepare` (§4.2): nome che inizia con `salvadati_` e senza `\ / :`.

**`main.copiaValida`** (`megaserver.go:270`):
- la destinazione deve essere una delle unità di `listVolumes`, senza distinguere maiuscole e minuscole e dopo
  `cleanPath`;
- il nome deve iniziare con `salvadati_`, in qualunque maiuscola, e non contenere `\ / :`.

**`main.(*Job).scanDir`** (`scan.go:122`):
- Vale per la radice di un'unità (`dir` uguale a `VolumeName + "\"`, senza distinguere maiuscole e minuscole).
- Esclude le voci che iniziano con `salvadati_` e la cartella della copia stessa, con il motivo «Copie già presenti
  sull'unità (cartelle SalvaDati_…)» (VA 0x88c308 / file 0x48b908).

---

## 5. Nome scelto dal tecnico: `SalvaDati_<nome>_<data>_<ora>`

Uscita vera di `prova_nomi.py`. La data è fissa (`_2026-12-20_1530`) e il PC di ripiego è `PC-PROVA`. Colonne:
- **ISO:** codice vero (`safe_name`).
- **Vecchio Vega:** `safePCName` riscritta dal disassemblato.
- **Proposta:** regola del vecchio Vega, più accenti tolti senza perdere la lettera, più punti e `_` ripetuti ridotti a
  uno.

«NON si apre» vuol dire: il launcher la elenca ma risponde «Copia non valida.».

| Caso | Nome scritto | ISO | Vecchio Vega | Proposta | Titolo nel launcher (proposta) |
|---|---|---|---|---|---|
| normale | `PC-RECEPTION` | `SalvaDati_PC-RECEPTION_…` | `SalvaDati_PC-RECEPTION_…` | `SalvaDati_PC-RECEPTION_…` | PC-RECEPTION |
| spazi | `Studio Rossi` | `SalvaDati_Studio_Rossi_…` | `SalvaDati_Studio_Rossi_…` | `SalvaDati_Studio_Rossi_…` | Studio Rossi |
| accenti | `Studio Bertè & C.` | `SalvaDati_Studio_Bertè_&_C_…` | `SalvaDati_Studio_Bert__C_…` | `SalvaDati_Studio_Berte_C_…` | Studio Berte C |
| trattini bassi | `PC_Ufficio_2` | `SalvaDati_PC_Ufficio_2_…` | uguale | uguale | PC Ufficio 2 |
| punti | `Rossi s.r.l.` | `SalvaDati_Rossi_s.r.l_…` | uguale | uguale | Rossi s.r.l |
| punti doppi | `Archivio..vecchio` | `SalvaDati_Archivio..vecchio_…` (NON si apre) | uguale (NON si apre) | `SalvaDati_Archivio.vecchio_…` | Archivio.vecchio |
| virgola | `Rossi, Bianchi` | `SalvaDati_Rossi,_Bianchi_…` | `SalvaDati_Rossi_Bianchi_…` | `SalvaDati_Rossi_Bianchi_…` | Rossi Bianchi |
| caratteri vietati | `Cliente: Rossi/Bianchi "A"` | `SalvaDati_Cliente__Rossi_Bianchi__A__…` | `SalvaDati_Cliente_RossiBianchi_A_…` | `SalvaDati_Cliente_RossiBianchi_A_…` | Cliente RossiBianchi A |
| vuoto | (niente) | `SalvaDati_PC_…` | `SalvaDati_PC_…` | `SalvaDati_PC-PROVA_…` (nome del PC) | PC-PROVA |
| lungo (60) | `Studio Associato Commercialisti Rossi …` | troncato a 40 | troncato a 40 | troncato a 40 | Studio Associato Commercialisti Rossi Bi |
| sembra una data | `Ufficio_2026-01-01_1200` | `SalvaDati_Ufficio_2026-01-01_1200_2026-12-20_1530` | uguale | uguale | Ufficio 2026-01-01 1200 (la data letta è l'ultima) |
| spazi e punti ai bordi | `  .Rossi.  ` | `SalvaDati_Rossi_…` | uguale | uguale | Rossi |
| non latino | `日本 Ünïcödé` | `SalvaDati_日本_Ünïcödé_…` | `SalvaDati_ncd_…` | `SalvaDati_Unicode_…` | Unicode |

Lo script controlla con `assert` tre cose per ogni nome della proposta:
1. il launcher lo elenca con la data giusta, lo apre, e il gruppo 1 è il nome pulito;
2. è un nome valido in Windows;
3. passa i controlli del vecchio Vega (`salvadati_` all'inizio e niente `\ / :`).

**Cosa ne segue.**
- **Punti doppi:** oggi sia l'ISO sia il vecchio Vega possono fare una cartella che il launcher non apre. Succede solo
  se il nome del PC contiene `..`, cosa rara. Con un nome scritto a mano diventa probabile: il nuovo Vega deve ridurli.
- **Accenti:**
  - L'ISO li tiene, il vecchio Vega li toglie.
  - Il launcher li accetta. Anche il vecchio Vega li accetta nelle copie altrui: l'espressione usa `.+` e i controlli
    guardano solo il prefisso e `\ / :`.
  - Toglierli senza perdere la lettera (è→e) dà nomi leggibili e solo ASCII. Tenerli funziona con tutti i lettori che
    ho controllato.
  - **Da decidere con Giovanni.**
- **Virgole:** i controlli le accettano. Il comportamento di `explorer.exe` con una virgola nel percorso tra virgolette
  non l'ho provato: la proposta le toglie.
- **Doppioni:** a un nome scelto si applica la stessa regola del vecchio Vega, cioè +1 minuto e mai `_2`.
- **Copie precedenti dello stesso PC:** non si riconoscono più dal nome della cartella. Il nuovo Vega deve usare
  `PC di origine:` nel rapporto (o `pc` nel JSON).
  - Il vecchio Vega fa già così: `samePC` usa il `pc` preso da `PC di origine:`, se la riga c'è (§4.11).
  - Quindi propone «Aggiorna» anche per una copia col nome scelto, purché il rapporto abbia il nome vero del PC.
- **Incroci con l'ISO:** l'ISO propone «Riprendi» su una cartella col nome scelto solo se il nome inizia con il nome
  del PC seguito da `_`. Esempio: `PC-RECEPTION_Mario` su un PC chiamato `PC-RECEPTION`.

---

## 6. ISO e vecchio Vega a confronto

| Aspetto | SalvaDati.iso | Vecchio Vega |
|---|---|---|
| Nome | `SalvaDati_<safe_name(pc,40), spazi→_>_<AAAA-MM-GG>_<HHMM>` (§2.2) | `SalvaDati_<safePCName(pc)>_<AAAA-MM-GG>_<HHMM>` (§4.1) |
| Pulizia | i caratteri vietati diventano `_`; gli accenti restano | solo `[A-Za-z0-9.-]`; spazio e `_` diventano `_`; il resto sparisce |
| Stesso minuto | `_2`, `_3` (il launcher non legge più nome e data) | +1 minuto, fino a 600 volte |
| Posizione | radice del volume scelto | radice dell'unità scelta |
| Struttura | `<utente>/<etichetta italiana>/...`, `Pubblica/...`, `Altre cartelle in C/...`, `Partizione ...`; più `<PC>/` se le installazioni sono più d'una | `<lettera>\<percorso vero>` e `Rete\<server>\<condivisione>\...` |
| Utente | nome della cartella del profilo (`safe_name`) o `Pubblica` | nome della cartella del profilo, dentro `C\Users\` |
| Cartelle note | etichette italiane (`Documenti`, `Immagini`...) anche se reindirizzate | nomi veri su disco (`Documents`, `Pictures`...) o il percorso del reindirizzamento (`D\Dati`) |
| Rapporto `.txt` | BOM, CRLF, scrittura atomica (`.tmp` poi rinomina) | BOM, CRLF, `os.WriteFile` diretto |
| Prima riga | `RAPPORTO SALVADATI 1.0` | `STARNET Vega per Windows <versione> - Rapporto della copia` |
| Esito | §2.5 | §4.7 |
| `PC di origine:` | due spazi dopo i due punti | uno spazio |
| Date nel rapporto | `GG/MM/AAAA HH:MM` | `AAAA-MM-GG HH:MM:SS` |
| `TOTALE:` | `copiati N file (dim)`, solo il giro | `copiati N file, dim`, copiati più già presenti |
| Dimensioni | 2, 1 o 0 decimali secondo la grandezza, zeri finali tolti | KB 0 decimali, MB 1, GB e TB 2 |
| Manifesto | `Verifica_SalvaDati.md5`, MD5, solo con «verifica»; riscritto a ogni giro | `Verifica_SalvaDati.sha256`, SHA-256, solo con verifica completa; unisce le impronte vecchie |
| Riga del manifesto | `<32 hex> *<relativo con />` + LF | `<64 hex> *<relativo con />` + LF |
| Altri file | `.ventoyignore` (solo su Ventoy) | `.html`, `Elenco_problemi.csv`, `SalvaDati_stato.json`, file `Caricamento_MEGA.*`, `.vega-prova` per un attimo |
| Date e attributi | data di modifica di file e cartelle; niente attributi | data di modifica e attributi sola lettura e nascosto (lo dice il LEGGIMI L45-47; non verificato nel codice) |
| Esclusi | `desktop.ini`, `Thumbs.db`, `~$` piccoli, AppData... | «Esclusi di proposito (file di sistema)»: regole non ricavate |

---

## 7. Cosa serve al ritorno sul PC nuovo

### 7.1 Riconoscere chi ha fatto la copia

1. **Prima riga di `Rapporto_SalvaDati.txt`.** Tolto il BOM:
   - `RAPPORTO SALVADATI` → **ISO**;
   - `STARNET Vega per Windows` → **vecchio Vega** (anche il provvisorio);
   - altro, o rapporto assente → sconosciuto. Può essere una copia di «SalvaDati per Windows» fino alla 1.3, il cui
     formato non ho, oppure una copia mai partita.
2. **File di contorno, come conferma:**
   - `Verifica_SalvaDati.md5` → ISO;
   - `Verifica_SalvaDati.sha256`, `SalvaDati_stato.json`, `Rapporto_SalvaDati.html`, `Elenco_problemi.csv` → Vega;
   - `.ventoyignore` dice solo che la penna è Ventoy (in futuro lo scriverà anche il nuovo Vega).
3. **Struttura, se le prime due cose mancano o non bastano:**
   - cartelle in cima con una sola lettera (`C`, `D`...) o `Rete` → Vega;
   - cartelle utente con dentro le etichette italiane (`Documenti`, `Desktop`, `Altre cartelle del profilo`...),
     `Pubblica`, `Altre cartelle in <lettera>` o `Partizione ...` → ISO.
   - Con più installazioni l'ISO aggiunge un livello `<PC>/` sopra gli utenti.
4. **Copia mista:** se ci sono tutte e due le forme (§7.7), ogni voce in cima si tratta col proprio tipo.

**Esito e data.**
- Esito: si legge come il launcher (§3.3-3.4). Prima di restituire una copia `IN CORSO` o `INTERROTTA` bisogna
  avvisare.
- Data: conviene prenderla dal nome della cartella, perché i due formati interni sono diversi.
- Lettura del nome: un'espressione che accetta anche il `_<n>` finale dell'ISO, solo per leggere:
  `(?i)^SalvaDati_(.+)_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(?:_(\d+))?$`.

### 7.2 Leggere una copia dell'ISO

- **Utente:** `<utente>` è il nome della **cartella del profilo vecchio**. Sul PC nuovo l'utente può chiamarsi in un
  altro modo: il tecnico deve scegliere chi riceve.
- **Cartelle note:** si mettono dove le indica Windows sul PC nuovo (`SHGetKnownFolderPath`), così si rispettano
  eventuali reindirizzamenti, per esempio OneDrive.

| Nella copia | Sul PC nuovo (proposta) |
|---|---|
| `<utente>/Desktop` | `FOLDERID_Desktop` dell'utente scelto |
| `<utente>/Documenti` | `FOLDERID_Documents` |
| `<utente>/Download` | `FOLDERID_Downloads` |
| `<utente>/Immagini` | `FOLDERID_Pictures` |
| `<utente>/Video` | `FOLDERID_Videos` |
| `<utente>/Musica` | `FOLDERID_Music` |
| `<utente>/<etichetta> (cartella locale)` | la stessa cartella nota, oppure una sottocartella per non sovrascrivere: **da decidere** |
| `<utente>/OneDrive…` (nome vero della cartella) | la cartella OneDrive del PC nuovo, se c'è; altrimenti una cartella nel profilo: **da decidere** |
| `<utente>/Altre cartelle del profilo/<x>` | `%USERPROFILE%\<x>` |
| `<utente>/Preferiti browser/...` | non in automatico (i browser devono essere chiusi e il profilo può essere diverso): una cartella da cui importare |
| `<utente>/Posta/Outlook - file PST` | una cartella scelta (es. dentro Documenti), poi si apre da Outlook |
| `<utente>/Posta/Outlook - firme` | `%APPDATA%\Microsoft\Signatures` |
| `<utente>/Posta/Thunderbird` | non in automatico: è un profilo intero |
| `<utente>/Note adesive/...` | non in automatico |
| `Pubblica/<etichetta>` | le cartelle pubbliche (`FOLDERID_PublicDocuments` ecc.) |
| `Altre cartelle in <lettera>/...` | la radice di quell'unità (servono i permessi) oppure una cartella scelta |
| `Partizione <...>/...` | una cartella scelta |

### 7.3 Leggere una copia del vecchio Vega

- **Profilo:** `<lettera>\Users\<utente>\<resto>` va nel profilo dell'utente scelto. Il nome fisico è sempre `Users`,
  anche se Windows lo mostra come «Utenti».
- **Cartelle note:** subito dopo l'utente ci sono i nomi inglesi veri su disco: `Desktop`, `Documents`, `Downloads`,
  `Pictures`, `Videos`, `Music` (LEGGIMI L36-37). Vanno nelle cartelle note del PC nuovo, come al §7.2.
- **OneDrive:** `OneDrive…` va nella cartella OneDrive del PC nuovo, se c'è.
- **Il resto del profilo** va nel profilo nuovo, con le stesse sottocartelle. AppData normalmente non c'è (LEGGIMI
  L26-27: «senza AppData»).
- **Altre unità** (`D\Dati\...`): la stessa lettera, se esiste e non è il disco di sistema, oppure una cartella
  scelta. Si decide con il tecnico.
- **`Rete\...`:** mai scrivere in rete in automatico. Si propone una cartella locale.
- **Reindirizzamenti persi:** una cartella nota reindirizzata sul vecchio PC (es. Documenti in `D:\Dati`) è finita in
  `D\Dati`. Nella copia non ho trovato nulla che dica che era «Documenti».
  - `selected` in `SalvaDati_stato.json` elenca le cartelle scelte e si può mostrare al tecnico, ma non dice quale
    cartella nota fosse.
  - Il nuovo Vega deve scriverlo nelle sue copie (§8).

### 7.4 File di servizio da non restituire

Si saltano **solo nella cartella principale della copia**. Più in basso un file con lo stesso nome è un file
dell'utente.

| File | Chi lo scrive |
|---|---|
| `Rapporto_SalvaDati.txt` | entrambi |
| `Rapporto_SalvaDati.txt.tmp` | ISO, se la scrittura si è interrotta |
| `Rapporto_SalvaDati.html` | Vega |
| `Verifica_SalvaDati.md5` | ISO |
| `Verifica_SalvaDati.sha256` | Vega |
| `Elenco_problemi.csv` | Vega |
| `SalvaDati_stato.json` | Vega |
| `Caricamento_MEGA.txt`, `Caricamento_MEGA.stato` | Vega |
| `.ventoyignore` | ISO (e il nuovo Vega) |
| `.vega-prova` | Vega, se si è fermato a metà della prova |

Conviene saltare anche `desktop.ini` in cima alle cartelle note: altrimenti cambia il nome mostrato delle cartelle del
PC nuovo. L'ISO non lo copia; il vecchio Vega non lo so (§9).

### 7.5 Controllare prima di restituire

- **Riconoscere il manifesto:**
  - righe `^[0-9a-f]{32} \*(.+)$` → MD5 (ISO);
  - righe `^[0-9a-f]{64} \*(.+)$` → SHA-256 (Vega).
  - Il percorso usa `/` e va unito alla cartella della copia.
- **Validare ogni percorso** prima di usarlo. La penna è un dato non fidato. Si rifiutano:
  - i percorsi assoluti;
  - i segmenti `..`;
  - i `:`, che su Windows indicano flussi alternativi o unità.
- **File che mancano:**
  - Nel manifesto di Vega restano le impronte vecchie dei file «già presenti» (§4.8).
  - Nell'ISO il manifesto si riscrive per intero a ogni giro (§2.6).
  - Un file elencato che manca va segnalato, non è un errore del programma.

### 7.6 Date e attributi

- **Date:** dopo la scrittura si rimette la data di modifica.
  - ISO: c'è per file e cartelle. La precisione dipende dal disco della copia: exFAT 10 ms, FAT32 2 s.
  - Vega: c'è anche la data, e in più gli attributi sola lettura e nascosto (secondo il LEGGIMI).
- **Attributi:** dalle copie dell'ISO non si possono rimettere, perché non ci sono.

### 7.7 Copie miste e casi limite

- **L'ISO riprende una copia di Vega.**
  - `find_previous` cerca `SalvaDati_<safe_name(pc)>_` (§2.7). Per un nome di PC normale (lettere, cifre, `-`)
    `safe_name` e `safePCName` danno lo stesso risultato.
  - Quindi, se la copia di Vega è la più recente, l'ISO la propone per «Riprendi».
  - Se il tecnico accetta:
    - l'ISO scrive `<utente>/<etichetta>/...` accanto a `C\Users\...`;
    - sostituisce il `.txt` con il suo formato;
    - lascia `.html`, `.sha256` e `.json` di Vega, che ora descrivono il giro precedente.
  - Il ritorno deve fidarsi della prima riga del `.txt` per l'ultimo giro e trattare le due strutture separatamente.
- **Il vecchio Vega propone di aggiornare una copia dell'ISO.**
  - Il `PC di origine:` dell'ISO è il nome del computer letto dal registro di Windows
    (`ControlSet...\Control\ComputerName\ComputerName`, `sd_windows.py` L255-258; `sd_model.py` L338-341).
    `%COMPUTERNAME%`, che Vega usa, viene dallo stesso nome, e `samePC` confronta senza maiuscole (§4.11).
  - Quindi una copia dell'ISO dello stesso PC, nella radice dell'unità scelta, compare tra le «Aggiorna la copia
    esistente». `prepare` la accetta (§4.2).
  - Se il tecnico la sceglie, Vega:
    - scrive `C\Users\...` accanto a `<utente>/<etichetta>/`. I percorsi delle due strutture in pratica non
      coincidono mai, quindi per Vega mancano tutti i file e li ricopia: la cartella contiene gli stessi file due
      volte (deduzione dalla nota «copia solo i file nuovi, cambiati o mancanti» e da `destRelFor`, §4.3);
    - riscrive il `.txt` con il suo formato;
    - aggiunge `.sha256`, `.html`, `.json` e, se ci sono problemi, il `.csv`;
    - lascia il `.md5` e il `.ventoyignore` dell'ISO: il `.md5` descrive ancora solo i file dell'ISO.
  - È ricavato dal codice e non provato: Vega non è stato eseguito.
- **Il nome `_2` dell'ISO:** nome e data non tornano. Da leggere con l'espressione del §7.1.
- **Più installazioni nell'ISO:** c'è un livello `<PC>/` o `<PC> (Windows.old)/` in più.
- **Il contenuto della copia non è fidato.**
  - Mai seguire i punti di reparse (giunzioni, collegamenti) trovati nella copia.
  - Mai scrivere fuori dalle cartelle di destinazione scelte.
  - Mai restituire in cartelle di sistema (`C\Windows`, `C\Program Files`...), che una copia di Vega può contenere se
    il tecnico le ha scelte.
- **Copie di SalvaDati per Windows fino alla 1.3:** secondo il LEGGIMI (L296-303) Vega le gestisce come le sue. Il
  formato non è verificato.

---

## 8. Raccomandazioni per il formato del nuovo Vega

1. **Nome:**
   - `SalvaDati_<nome>_<AAAA-MM-GG>_<HHMM>`, con il prefisso esatto e l'ora locale.
   - `<nome>` è il nome scelto, pulito come nella proposta del §5, oppure, se manca, il nome del PC pulito come nel
     vecchio Vega. Al massimo 40 caratteri.
   - Doppione: +1 minuto, come il vecchio `prepare`. Mai suffissi.
2. **Posizione:** nella radice dell'unità scelta. Sulla penna è la cartella di STARNET.exe, quindi il launcher la vede.
3. **Rapporto `.txt`:**
   - BOM UTF-8 e CRLF; nei primi 4000 caratteri le righe chiave (l'ISO ne legge 4000, il vecchio Vega 64 KB, il
     launcher 256 KB).
   - Prima riga `STARNET Vega per Windows <versione> - Rapporto della copia`: dice quale programma ha fatto la copia.
   - `Esito:` una sola volta, all'inizio, con i prefissi del §3.4. Attenzione: un esito nuovo che inizia con
     `COMPLETATA` ma non con `COMPLETATA (` o `COMPLETATA CON ERRORI` risulta «Completata».
   - `PC di origine: <nome vero del PC>` una sola volta.
   - `TOTALE: copiati N file, dim` una sola volta.
   - Nessun'altra riga che, tolti gli spazi ai bordi, inizi con `Esito:`, `PC di origine:` o `TOTALE:`.
   - Scrittura atomica: file temporaneo e poi rinomina, come l'ISO (il vecchio Vega non lo fa).
4. **Rapporto provvisorio** `Esito: IN CORSO ...` prima di copiare, come fanno oggi tutti e due.
5. **Manifesto:** `Verifica_SalvaDati.sha256` nello stesso formato. `sha256sum -c` lo deve accettare.
6. **`.ventoyignore`:**
   - Vuoto, nella cartella della copia, quando la destinazione è una penna Ventoy. Altrimenti le ISO copiate dal PC
     compaiono nel menu di Ventoy.
   - Per riconoscere Ventoy da Windows si può cercare la partizione `VTOYEFI` o la cartella `ventoy` in radice: è un
     suggerimento, non verificato.
7. **Esclusioni:** quando si copia la radice di un'unità, saltare le cartelle `SalvaDati_*` e la copia stessa, come il
   vecchio `scanDir`.
8. **Copie dello stesso PC:** si trovano con `PC di origine:` (o `pc` nel JSON), non col nome della cartella.
9. **Pensare al ritorno già al momento della copia.** Per esempio in `SalvaDati_stato.json`, tenendo i campi del vecchio
   `main.Summary`, scrivere per ogni cartella copiata:
   - il percorso Windows originale;
   - se è una cartella nota, quale (`FOLDERID`);
   - il nome della cartella del profilo.
   - Niente SID né numeri di serie.
10. **Copie fatte dall'ISO:** il vecchio Vega le propone per «Aggiorna» come le sue (§4.11, §7.7). Il nuovo Vega
    deve riconoscerle (prima riga `RAPPORTO SALVADATI`) e avvisare prima di aggiornarle, o proporre una copia nuova,
    per non creare copie miste.
11. **Mai `..` nel nome** (il launcher non apre la copia) e mai un prefisso con maiuscole diverse.

---

## 9. Cosa non sono riuscito a ricavare

1. **«Aggiorna» del vecchio Vega su una copia dell'ISO:** che l'interfaccia la proponga è ricavato dal codice
   (§4.11, §7.7), non provato. Non ho cercato nel codice se in quel modo Vega cancella o sposta i file che non
   riconosce, né come decide che un file è «cambiato».
2. **Esclusioni del vecchio Vega:** quali file e cartelle salta «di proposito» e se copia `desktop.ini`.
3. **Attributi e date delle cartelle nel vecchio Vega:** solo dal LEGGIMI (L45-47), non visti nel codice.
4. **Versione del vecchio Vega**, che va nella prima riga del rapporto. L'unica risorsa di versione trovata è quella di
   WebView2Loader incluso nell'exe.
5. **Struttura di `Rapporto_SalvaDati.html`** (`writeHTML`, VA 0x7230e0-0x726da0): non analizzata.
6. **Formati di `Caricamento_MEGA.txt` e `.stato`:** sono dell'area MEGA, non miei.
7. **Formato di `selected` e delle altre stringhe del JSON:** ho solo nomi e tipi, non esempi. Non so se il vecchio Vega
   rilegge `SalvaDati_stato.json` delle copie già fatte.
8. **Copie di SalvaDati per Windows fino alla 1.3:** formato e prima riga del rapporto sconosciuti (l'exe non c'è).
9. **`explorer.exe` con virgole o altri segni** nel nome della cartella: non provato (qui non c'è Windows).
10. **Il launcher non è stato eseguito:** il suo comportamento viene dal sorgente, riscritto in Python.
    - L'ISO è stata eseguita davvero, ma solo sul suo codice Python, in Linux, su dati finti: niente disco Windows,
      exFAT o Ventoy veri.
    - In questa sessione non ho rifatto i test della penna (`tests/`).
11. **Reindirizzamenti nelle copie del vecchio Vega:** non ho trovato dove (e se) salva quale cartella nota fosse una
    cartella copiata.

---

## 10. Artefatti

Tutti in `/tmp/claude-0/s/562569850086/scratchpad/vega/recupero/salvadati/`.

| Percorso | Cosa |
|---|---|
| `RAPPORTO.md` | questo rapporto |
| `prova_iso.py` | copia vera con il codice dell'ISO su dati finti, poi lettura con le regole del launcher; con `assert` |
| `prova_iso_uscita.txt` | uscita di `prova_iso.py`: nome, `_2`, file, rapporto provvisorio e finale, manifesto, voci del launcher |
| `prova_iso/app/` | copia di `app/salvadati/*.py` della penna, usata da `prova_iso.py` e `prova_nomi.py` |
| `prova_iso/lavoro/` | il profilo finto e la copia prodotta dalla prova |
| `prova_nomi.py` | 13 nomi del tecnico con le regole di ISO, vecchio Vega e proposta, letti con le regole del launcher; con `assert` |
| `prova_nomi_uscita.txt` | la tabella del §5 |
| `pcln/` (`go.mod`, `main.go`, `pcln`) | lettore della pclntab di Vega.exe (solo libreria standard) |
| `funzioni_main.tsv`, `funzioni_tutte.tsv` | funzioni di Vega.exe con indirizzi e righe dei sorgenti (514 di `main`, 7993 in tutto) |
| `tipo_go.py` | decodifica i descrittori di tipo Go (`abi.Type`) e i campi delle struct con i tag JSON |
| `cerca.py`, `leggi_va.py`, `xref.py`, `stringhe_funzione.py` | ricerca di stringhe, lettura a un indirizzo, riferimenti `lea`, stringhe usate da una funzione |
| `writeTxt_stringhe.txt` | tutte le stringhe usate da `main.(*Job).writeTxt`, con l'indirizzo della chiamata |
| `dis/*.txt` | disassemblati delle funzioni citate (`backupFolderName`, `safePCName`, `prepare`, `destRelFor`, `writeProgressStub`, `writeReports`, `writeTxt`, `writeManifest`, `writeProblemsCSV`, `relPath`, `fmtIntSize`, `buildSummary`, `listCopies`, `copiaValida`, `scanDir`...) |
