# STARNET Polaris: trasferimento dei dati (il vecchio Vega dentro Polaris)

Progetto del 21/12/2026. Stato: **approvato da Giovanni il 21/12/2026**, comprese le scelte segnate «scelta di
Claude». Codice non ancora scritto.

## 1. In breve

- Polaris ha una pagina nuova, **«Trasferimento dati»**, con tre schede:
  - **Copia dal PC vecchio**: copia le cartelle scelte su una penna USB o un disco esterno.
  - **Ritorno sul PC nuovo**: rimette i file della copia nelle cartelle dell'utente.
  - **MEGA**: carica una copia già fatta su un account MEGA.
- La pagina rifà STARNET Vega 1.3.0 (prima «SalvaDati per Windows»). Del vecchio Vega restano solo `Vega.exe` e il
  LEGGIMI, senza sorgenti. **Il ritorno è nuovo**: il vecchio Vega non l'aveva.
- Polaris scrive solo da questa pagina, solo su richiesta e senza mai sovrascrivere un file dell'utente. Il resto
  di Polaris resta in sola lettura.
- Le copie mantengono il formato `SalvaDati_…`, che il launcher STARNET.exe e SalvaDati.iso già leggono.

## 2. Perché

Giovanni (STARNET) fa l'informatico. Quando cambia il PC a un cliente deve fare tre cose:

- spostare i dati dell'utente dal PC vecchio al nuovo, in fretta e senza perderne nessuno;
- tenere una copia di riserva su MEGA;
- avere una prova scritta di cosa è stato copiato e rimesso.

Prima lo faceva con STARNET Vega. Il 20/12 ha chiesto di riprenderlo. Il 21/12 ha scelto di farlo **dentro
Polaris**, così sulla penna resta un solo programma.

Fonti: i rapporti del recupero di `Vega.exe` sono in `2026-12-21-vega-recupero/` (vedi il suo `LEGGIMI.md`). Qui
sotto «§N di motore.md» vuol dire il capitolo N di quel rapporto.

## 3. Decisioni prese

| Data | Decisione | Chi |
|---|---|---|
| 20/12 | I sorgenti di Vega non ci sono: si riscrive da zero | Giovanni («Non li ho») |
| 20/12 | Si fa tutto subito: copia, ritorno, MEGA (e i programmi, poi spostati nel launcher, riga sotto) | Giovanni («Tutto subito») |
| 21/12 | Vega diventa una pagina di Polaris, non un programma separato. Polaris non è più in sola lettura per questa pagina; MEGA porta una libreria nuova | Giovanni («Dentro Polaris»; sostituisce «In Vega» del 20/12) |
| 21/12 | Il ritorno si fa collegati a Windows con l'account del cliente, cioè di chi userà il PC nuovo | Giovanni («Account del cliente») |
| 21/12 | La scheda «Programmi» non va in Polaris: i programmi restano nel launcher STARNET.exe. L'elenco del launcher passerà da 31 ai 64 del vecchio Vega in un lavoro a parte, sul branch della penna | Giovanni («Solo nel launcher») |
| 21/12 | Come si costruisce: tutto nel processo di Polaris, pagina in React (§6) | Claude, comunicata a Giovanni |
| 21/12 | Nome della copia: `SalvaDati_<nome>_<AAAA-MM-GG>_<HHMM>`, con il nome scelto dal tecnico (all'inizio il nome del PC). Gli accenti si tolgono senza perdere la lettera | Claude, comunicata a Giovanni |
| 21/12 | Una chiave segreta protegge le richieste della pagina al server di Polaris (§10) | Claude, comunicata a Giovanni |
| 21/12 | Velocità: un motore di copia di Polaris, con più file in parallelo. rustyfiles è un programma per sfogliare i file e non si può usare dentro Polaris | Claude, comunicata a Giovanni |

Le altre scelte, segnate «(scelta di Claude)» nel testo, non sono state chieste a Giovanni una per una: le ha
approvate con il progetto il 21/12/2026.

## 4. Obiettivi, non obiettivi, anti-obiettivi

**Obiettivi**
1. La copia fa quello che faceva il vecchio Vega (LEGGIMI di Vega, «COME SI USA», «LA VERIFICA», «SE QUALCOSA NON SI
   COPIA», «PER ANDARE VELOCE»).
2. Il ritorno rimette nelle cartelle del cliente, sul PC nuovo, le copie fatte da Polaris, dal vecchio Vega e da
   SalvaDati.iso.
3. MEGA fa quello che faceva il vecchio Vega e riprende i caricamenti che il vecchio Vega aveva iniziato.
4. Il launcher della penna e SalvaDati.iso riconoscono le copie nuove come riconoscevano le vecchie.
5. Alla fine di ogni lavoro c'è un rapporto da stampare che spiega cosa è successo a ogni file.

**Non obiettivi** (restano fuori)
- La scheda «Programmi»: resta nel launcher.
- Il ritorno direttamente da MEGA. Per riprendere una copia da MEGA la si scarica prima dal sito o con un
  programma di MEGA.
- La copia diretta da un PC all'altro in rete, senza penna o disco.
- Rimettere impostazioni e dati dei programmi, cioè AppData, come fa USMT. Si possono solo mettere da parte.
- Il ritorno nel profilo di un altro utente.
- Copie pianificate o periodiche.
- Convertire i preferiti dei browser in un file da importare.

**Anti-obiettivi** (sono un fallimento anche se tutto il resto funziona)
- Sovrascrivere, spostare o cancellare un file che è già sul PC nuovo.
- Modificare qualunque cosa sul PC vecchio.
- Caricare dati nel cloud senza una scelta esplicita: né su MEGA né su OneDrive.
- Scrivere la password di MEGA da qualche parte, anche nei registri.
- Far finire nomi utente e percorsi del trasferimento nei rapporti di diagnosi di Polaris.
- Rompere il riconoscimento delle copie nel launcher o gli aggiornamenti di Polaris dalla penna.
- Dare a un altro programma del PC un modo per copiare file usando Polaris, soprattutto quando Polaris è
  amministratore.

## 5. Vincoli

**Regole di `CLAUDE.md` che valgono così come sono.**
- Italiano in tutto: interfaccia, messaggi e documenti. Nei passi, i nomi italiani di menu e pulsanti di Windows.
- Contrasto WCAG 2.1 AA nei due temi, gravità con icona e testo, movimento ridotto, niente framework CSS.
- Dipendenze pubblicate da almeno 14 giorni. `THIRD_PARTY_NOTICES.md` si rigenera con `scripts/notices.sh`.
- `windows/LEGGIMI.txt` solo ASCII. PowerShell solo tramite `winps`, se serve.
- API di Windows documentate, nessun driver.
- Accanto all'exe non si scrive niente di nuovo. Le impostazioni della pagina vanno in
  `%LOCALAPPDATA%\STARNET Polaris\`.
- CSV con `;`, virgola decimale e BOM.
- Il motore in goja non è coinvolto, quindi il vincolo ES2015 non tocca questo lavoro.

**Regole di `CLAUDE.md` che cambiano** (il piano le aggiorna; testi da rifinire)
- «Sola lettura» diventa: sola lettura, **tranne la pagina «Trasferimento dati»**. Lì la copia scrive solo
  sull'unità scelta, il ritorno scrive nelle cartelle dell'utente senza sovrascrivere, e MEGA carica solo quando lo
  si chiede.
- «Privacy del rapporto»: la pagina ha un'eccezione, come l'inventario tecnico. Nomi utente e percorsi stanno solo
  nei file dentro la cartella della copia e nelle API della pagina; mai in `s.last`, `/api/scan`, nei rapporti,
  nel documento stampabile o in localStorage.
- «Rete e sistema» e l'elenco degli indirizzi contattati nel README: si aggiungono i server di MEGA, contattati
  solo dalla scheda MEGA.

**Windows**
- Windows 10 e 11 a 64 bit, anche in italiano. Gli errori si riconoscono dal codice (`syscall.Errno`, HRESULT),
  **mai dal testo**: sul PC di Giovanni, in italiano, dei test sono già falliti per questo (porta chiusa
  riconosciuta dal testo inglese invece che dal numero 10061).
- Polaris di solito non è amministratore. Per leggere le cartelle di altri utenti serve «Riavvia come
  amministratore» (§9).

**Penna e release**
- Il launcher riconosce le copie con `^SalvaDati_(.+)_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})$` e apre solo i nomi
  che rispettano `^SalvaDati_[^\\/:*?"<>|]+$` senza `..` (branch penna, `launcher/src/Api.cs:217` e `:393`).
- Il pacchetto di Polaris non cambia: stessi file, stessa forma, solo amd64.

## 6. Approcci considerati

| | 1. Tutto nel processo di Polaris (scelto) | 2. Copia in un processo a parte | 3. Vecchia pagina di Vega |
|---|---|---|---|
| Cos'è | Pagina React in `core/src/ui`; copia, ritorno e MEGA in pacchetti Go dentro l'agente | Stessa pagina, ma la copia gira in `polaris-cli.exe` lanciato a parte, da amministratore solo quando serve | La pagina incorporata in `Vega.exe` (HTML, JS e CSS) messa così com'è in Polaris, con un server che imita le sue 26 API |
| A favore | Un solo programma; usa temi, componenti accessibili, test e server di Polaris; funziona come il vecchio Vega | La finestra non diventa mai amministratore | È la pagina che Giovanni conosce, con i suoi testi |
| Contro | Da amministratore tutto Polaris gira come amministratore (come faceva il vecchio Vega) | Il doppio dei pezzi da coordinare: avanzamento, interruzione ed errori fra due processi; più prove | Un solo tema, scuro, mentre la regola chiede due temi; nessun test; aspetto diverso dal resto di Polaris |

Scelta: **1** (scelta di Claude). È la più semplice tra quelle che rispettano le regole di Polaris. Il rischio
dell'amministratore lo copre la chiave del §10.

Dentro l'approccio 1 serviva una seconda scelta: **come far entrare go-mega**.
- **Scelta: una copia locale di go-mega senza `golang.org/x/crypto`.** go-mega usa x/crypto solo per pbkdf2, che
  dalla Go 1.24 è nella libreria standard (`crypto/pbkdf2`). Polaris usa Go 1.27.2, quindi va bene.
- **Scartato: accettare x/crypto v0.45.0.** Porterebbe x/sys da v0.30.0 a v0.38.0 e x/text da v0.3.8 a v0.31.0
  dentro tutto Polaris, e x/text lo usa il motore goja (§0 punto 5 di polaris.md).

## 7. La pagina

Una voce nuova del menu, dopo «Inventario tecnico»: `{ id: 'trasferimento', label: 'Trasferimento dati', short:
'Trasferimento' }`. È la dodicesima voce, quindi non ha tasto rapido: i tasti arrivano alla decima
(`core/src/ui/App.tsx`, `NAV` e `keyOf`).

```
 Trasferimento dati                                  [Riavvia come amministratore]
 [ Copia dal PC vecchio ] [ Ritorno sul PC nuovo ] [ MEGA ]
 ───────────────────────────────────────────────────────────────────────────────
 (contenuto della scheda)
```

- Il pulsante «Riavvia come amministratore» si vede solo se Polaris non è amministratore. Con Polaris
  amministratore, la pagina mostra la scritta «Polaris è aperto come amministratore».
- Mentre un lavoro è in corso (copia, ritorno o caricamento), le altre due schede dicono che cosa è in corso e non
  lasciano partire un altro lavoro.
- Si usano i componenti di Polaris: modale, avvisi, temi, movimento ridotto. «Riduci le animazioni» del vecchio
  Vega non serve: c'è già la preferenza degli effetti di Polaris.
- In `npm run dev` la pagina funziona con dati dimostrativi, come le altre pagine.

### 7.1 Copia dal PC vecchio

Rifà le schermate del vecchio Vega (§6.3-6.7 di interfaccia.md) con i componenti di Polaris.

```
 Cosa copiare                                        Dove copiare
 ▾ Utenti di questo PC                               (•) KINGSTON (E:)  exFAT, 41 GB liberi su 58
   ☑ mario  utente attuale    12.430 file  8,2 GB    ( ) Disco esterno (F:) NTFS, 900 GB liberi
     ☑ Desktop  ☑ Documenti  ☐ AppData …             Nome della copia [PC-RECEPTION        ]
   ☐ anna   serve amministratore                     La copia va in E:\SalvaDati_PC-RECEPTION_2026-12-21_1530
 ▸ Tutti i dischi, cartella per cartella             (•) Nuova copia  ( ) Aggiorna la copia del 20/12
                                                     Come: (•) Verifica completa ( ) Verifica rapida
 Nella copia: 12.430 file, 8,2 GB                    ☐ Scarica anche i file «solo online» di OneDrive
                                                     ▸ Opzioni avanzate (file in parallelo)
                                                                         [ Avvia la copia ]
 Copie già presenti sulle unità collegate: …  [Apri] [Rapporto] [MEGA]
```

Regole, come nel vecchio Vega salvo dove è scritto «nuovo»:

1. **Cosa copiare.** È un albero con due gruppi: «Utenti di questo PC» e «Tutti i dischi, cartella per cartella».
   - All'apertura è già scelto il profilo dell'utente attuale, senza AppData. Se Desktop, Documenti o le altre sue cartelle
     sono state spostate su un altro disco del PC, sono scelte anche quelle; se restano fuori da un profilo scelto per intero,
     Polaris lo dice prima di copiare e nel rapporto [revisione, 22/12].
   - Accanto alle cartelle scelte ci sono il numero di file e lo spazio [revisione, 22/12]: si contano al massimo due
     cartelle per volta, e i file «solo online» di OneDrive a parte.
   - Spunta piena, trattino e «File sciolti» funzionano come in §6.3 di interfaccia.md.
   - Collegamenti e giunzioni si elencano ma non si seguono. Le cartelle di sistema nella radice di un'unità si
     escludono: Cestino, punti di ripristino, `$WINDOWS.~BT` e le altre di §5.2 di motore.md.
2. **Dove copiare.**
   - Le unità collegate compaiono da sole. È già scelta quella da cui è partito Polaris, se si può usare.
   - Dopo una scelta Polaris non passa da solo a un'altra unità: se quella scelta si stacca, aspetta che torni
     [revisione, 22/12].
   - Il disco di Windows non si può scegliere.
   - Le regole di quali unità si possono usare sono quelle del vecchio Vega (§15 di motore.md).
3. **Nome della copia (nuovo).** Si chiama `SalvaDati_<nome>_<AAAA-MM-GG>_<HHMM>`, con l'ora locale.
   - Il campo «Nome» propone il nome del PC.
   - Il nome si pulisce come nella colonna «Proposta» di §5 di salvadati.md: accenti tolti senza perdere la
     lettera; caratteri vietati, virgole ed `&` tolti; spazi diventati `_`; punti e `_` ripetuti ridotti a uno;
     al massimo 40 caratteri.
   - Se il nome pulito resta vuoto, si usa il nome del PC.
   - Se la cartella esiste già, si aggiunge un minuto, mai `_2`.
   - Sotto il campo si vede il percorso completo che avrà la copia.
4. **Nuova copia o aggiornamento.**
   - Il programma propone «Aggiorna la copia esistente» per le copie dello stesso PC. Le riconosce da
     `PC di origine:` nel rapporto, non dal nome della cartella.
   - L'aggiornamento copia solo i file nuovi, cambiati o mancanti, e non cancella nulla dalla copia. Un file conta come
     già presente solo se la copia ne ha l'impronta; con la verifica completa si rilegge anche lui, se nessuna copia di
     prima lo ha già fatto [revisione, 22/12].
   - Una copia fatta da SalvaDati.iso non si aggiorna: si propone una copia nuova, così non nascono copie miste
     (scelta di Claude).
5. **Verifica.**
   - Completa, già scelta: mentre legge ogni file dal PC ne calcola l'impronta SHA-256. A fine copia lo rilegge
     dalla destinazione senza passare dalla cache e confronta. Se l'impronta è diversa, ricopia il file una volta;
     se è ancora diversa, cancella la copia difettosa e lo segnala.
   - Rapida: controlla solo che ogni file ci sia e abbia la dimensione giusta.
   - Il controllo dei conti c'è sempre: ogni file trovato risulta copiato, già presente, escluso di proposito
     oppure non copiato, con il motivo.
6. **Prima di copiare**: controllo dello spazio (con il margine e la nota sui blocchi grandi) e dei file oltre
   4 GB su FAT32. Gli avvisi chiedono conferma (§7 di motore.md).
7. **Durante la copia.**
   - Quattro file piccoli alla volta, due se il disco del PC è meccanico o non si sa. Nelle opzioni avanzate si
     sceglie da 1 a 16. I file grandi vanno uno alla volta, con lettura anticipata.
   - Il PC resta sveglio: niente sospensione.
   - «Interrompi» chiede conferma, e così la chiusura di Polaris, come nel vecchio Vega [revisione, 22/12].
8. **Errori.**
   - Un file non ferma mai la copia: si segna e si va avanti. Un file in uso si ritenta tre volte.
   - La copia si ferma da sola solo se la destinazione viene staccata o rifiuta 40 scritture di fila.
   - Alla fine i problemi sono raggruppati per causa, ciascuno con i passi per risolverlo (le cause di §10 di
     motore.md).
   - «Riprova i file non copiati» copia solo quelli rimasti fuori.
9. **Esclusi di proposito** (§5.4 di motore.md):
   - il registro dell'utente (`NTUSER.DAT` e i suoi file);
   - i file di memoria di Windows;
   - il Cestino;
   - i file di blocco di Office (`~$…`);
   - le cartelle `SalvaDati_*` sulla stessa unità della destinazione, e la copia stessa.
10. **Con Polaris amministratore**: SeBackupPrivilege e apertura con `FILE_FLAG_BACKUP_SEMANTICS`, così si leggono
    anche le cartelle degli altri utenti. Il disco del PC si apre sempre e solo in lettura.
11. **Le impostazioni** (verifica, OneDrive, file in parallelo) si salvano in
    `%LOCALAPPDATA%\STARNET Polaris\trasferimento.json`. `Vega.ini` non si legge.

### 7.2 Ritorno sul PC nuovo

Si fa con Polaris aperto da Windows con l'account del cliente, di norma senza amministratore. Le proposte D1-D25 di
§9 di ritorno.md diventano le regole qui sotto. Dove una proposta lasciava una scelta aperta, la scelta è segnata.

```
 1 Scegli la copia → 2 Abbina → 3 Controlla → 4 Ritorno → 5 Rapporto

 Copie trovate sulle unità collegate
 (•) SalvaDati_PC-RECEPTION_2026-12-21_1530  E:  completata  Polaris  8,2 GB
 ( ) SalvaDati_UFFICIO2_2026-11-30_0910      E:  con errori   SalvaDati.iso  3,1 GB  ⚠
                                                               [ Avanti ]
```

1. **Chi lo esegue (D1; scelta di Claude dopo la revisione).**
   - Il ritorno parte solo se Polaris gira con lo stesso utente collegato a Windows in questa sessione (WTS).
   - Se l'utente è diverso, il ritorno non parte. Succede con l'elevazione «sopra la spalla», cioè la password di
     un altro amministratore, o con «Esegui come altro utente». La scheda spiega perché e offre «Riapri Polaris
     con l'utente di Windows»: lo riapre tramite `explorer.exe`, che non passa argomenti, e chiude quello aperto.
   - Polaris amministratore **con lo stesso utente** va bene: per esempio con il controllo dell'account (UAC)
     spento, con l'account Administrator integrato o dopo «Riavvia come amministratore» dallo stesso account.
     Lì anche `explorer.exe` è amministratore, quindi bloccare vorrebbe dire non poter mai fare il ritorno. I file
     nuovi prendono i permessi ereditati dalla cartella, quindi l'utente li apre e li cambia, anche se Windows può
     segnare come proprietario il gruppo Administrators. Il rapporto dice che Polaris era amministratore.
   - Le cartelle di destinazione si leggono con `SHGetKnownFolderPath` sul processo stesso.
2. **Scegliere la copia (D20).**
   - Una cartella nella radice di un'unità collegata è una copia se contiene `Rapporto_SalvaDati.txt` oppure
     `Verifica_SalvaDati.sha256` o `.md5`. Il nome da solo non basta.
   - Il formato si riconosce così: Polaris (con l'indice del §8), vecchio Vega (cartelle-lettera, come
     `C\Users\…`) oppure SalvaDati.iso (una cartella per utente con nomi italiani).
   - Se l'esito della copia è `INTERROTTA`, `IN CORSO` o `COMPLETATA CON ERRORI`, si avvisa prima di partire.
3. **Abbinare (D2).**
   - Si elencano i profili presenti nella copia. Il tecnico ne sceglie uno per l'utente attuale; se c'è un solo
     profilo è già scelto. Non si abbina niente in silenzio per nome.
   - Le 7 cartelle note (Desktop, Documenti, Download, Immagini, Musica, Video, Preferiti) vanno nelle cartelle
     note dell'utente.
   - Il resto del profilo va nello stesso percorso relativo, senza AppData e senza le cartelle OneDrive.
   - Le cartelle copiate da fuori del profilo si possono assegnare a mano a una cartella nota («questa era
     Documenti?»). Quando il nome somiglia a una cartella nota, il programma lo suggerisce.
4. **Dove finisce il resto (D5, D15, D16, D17).** Il ritorno crea la cartella `%USERPROFILE%\Dati dal PC vecchio`
   e ci mette, per impostazione:
   - le cartelle copiate da fuori del profilo, in `<lettera o Rete>\<percorso>`. Tornano nella posizione
     originale solo se è un disco fisso locale diverso dalla penna e il tecnico lo conferma;
   - la cartella pubblica, in `Pubblica`;
   - i file rovinati sulla penna, in `Rovinati sulla penna` (punto 10);
   - con le opzioni, che all'inizio sono spente:
     - la vecchia cartella OneDrive, in `OneDrive`;
     - AppData, in `AppData (solo da consultare)`, con la spiegazione che le password salvate non funzionano su un
       altro PC.
   - Nella AppData del PC nuovo non si scrive mai.
   - Ogni `.pst` va in `Documenti\File di Outlook`. Se Documenti è dentro OneDrive, va invece in
     `%USERPROFILE%\File di Outlook (dal PC vecchio)`.
   - Preferiti dei browser, profilo di Firefox, firme e Note adesive non si scrivono nei programmi: si mettono da
     parte, con le istruzioni.
   - Windows tiene nel disco e in ogni profilo dei collegamenti nascosti con i nomi di una volta (`Menu Avvio`,
     `Documenti\Immagini`, `Documents and Settings`…), che portano altrove, anche in AppData. Il ritorno non ci passa
     mai: una cartella della copia con lo stesso nome ne prende un altro, `Menu Avvio (dal PC vecchio)`, e una
     cartella di fuori non torna al suo posto passando da lì. I collegamenti fatti dall'utente invece si seguono
     [revisione, 22/12].
5. **Controlla (D4, D6, D18).** Prima di scrivere, un'anteprima mostra per ogni destinazione:
   - file e GB, già presenti, conflitti con il nome che riceveranno, nomi corretti, percorsi lunghi, esclusi;
   - lo spazio libero (`GetDiskFreeSpaceExW`), con un margine pari al più grande fra 2 GB e il 5% del disco
     (scelta di Claude, proposta in D18). Se non basta la pagina lo dice e chiede. Continuando, si rimettono i file
     che ci stanno lasciando sempre libero almeno 1 GB, come fa la copia; gli altri restano nella copia e sono nel
     rapporto [revisione, 22/12].

   Due casi chiedono una scelta:
   - **Cartelle del PC nuovo dentro OneDrive.** Il programma dice quanti file e GB verranno caricati nel cloud e
     offre due scelte, senza nessuna già selezionata: «Rimetti nelle cartelle di OneDrive (verranno caricate)»
     oppure «Rimetti in Dati dal PC vecchio».
   - **Cartelle su un server.** Il programma avvisa. Si continua solo se il server risponde; altrimenti si
     sceglie `Dati dal PC vecchio`.
6. **Mai sovrascrivere (D7, D8).**

   | Sul PC nuovo | Cosa succede |
   |---|---|
   | il file non c'è | si crea |
   | c'è ed è uguale (dimensione e data ±2 s; ±1 h esatta se la copia è su FAT) | si salta: «già presente» |
   | c'è ed è diverso | resta com'è; quello della copia arriva accanto come `nome (dal PC vecchio).ext`, poi `(dal PC vecchio 2)` e così via |
   | c'è già un `nome (dal PC vecchio…)` uguale | si salta, così rifare il ritorno non crea doppioni |

   - Non c'è l'opzione «sostituisci».
   - Ogni file si scrive prima in `<nome>.polaris-parziale`. Poi si rinomina con `MoveFileExW` **senza**
     `MOVEFILE_REPLACE_EXISTING`: in Go non si usa `os.Rename`, che sostituisce. Se nel frattempo il nome è stato
     preso, vale la tabella.
   - Prima di dare il nome, i dati di ogni file si forzano sul disco (`FlushFileBuffers`). NTFS non lo garantisce: se
     manca la corrente può restare un file con il nome, la dimensione e la data giusti ma pieno di zeri, che al
     ritorno dopo risulterebbe «già presente» [revisione, 22/12].
   - Un giornale registra i file temporanei. Alla ripresa si cancellano solo i `.polaris-parziale` registrati lì. Quelli
     su un disco o un server che non risponde restano nel giornale per la volta dopo [revisione, 22/12].
7. **Date e attributi (D9, D10, D11).**
   - Prima i dati, poi le date con `SetFileTime` sullo stesso handle, infine gli attributi (sola lettura, nascosto,
     sistema).
   - La data di creazione si rimette solo per le copie di Polaris e del vecchio Vega.
   - Le date delle cartelle create si rimettono alla fine. Le cartelle che c'erano già non cambiano.
   - I file insieme nascosti e di sistema non si rimettono: si elencano, e un'opzione li prende.
8. **Nomi e percorsi (D12, D13).**
   - Si scrive con i percorsi `\\?\`. Oltre 259 caratteri il file si scrive lo stesso, con un avviso; dentro
     OneDrive l'avviso scatta oltre 400.
   - I nomi non validi in Windows si correggono: mai scartare il file. Ogni correzione va nel rapporto.
9. **Esclusioni fisse (D14)**:
   - `NTUSER*`, `UsrClass.dat`;
   - i `~$…` fino a 4 KB, `Thumbs.db`, `ehthumbs.db`;
   - i `.ost`;
   - i `*.polaris-parziale` e i `*.vega-parziale`;
   - i collegamenti che si trovano nella copia, che non si seguono [revisione, 22/12];
   - il `desktop.ini` nella radice di una cartella nota che esiste già.
10. **Verifica (D19).**
    - L'impronta si calcola mentre si legge dalla penna e si confronta con `Verifica_SalvaDati.sha256` (Polaris e
      vecchio Vega) o `.md5` (ISO). Il lettore accetta sia `\` sia `/`.
    - Un file con impronta diversa non va nelle cartelle dell'utente. Si scrive in
      `Dati dal PC vecchio\Rovinati sulla penna\<percorso>` e nel rapporto e nel CSV risulta «rovinato sulla
      penna» (scelta di Claude dopo la revisione). Il motivo: spesso la penna è l'unica copia rimasta, e un file
      rovinato in parte si apre ancora. Rifacendo il ritorno, se lì c'è già un file uguale, si salta.
    - Se il file delle impronte non c'è, si controlla solo la dimensione, e il rapporto lo dice.
    - Un file che l'elenco delle impronte ha e la copia non ha più si segnala: nell'avviso del passo 2 e, se il
      ritorno l'avrebbe rimesso, fra i problemi del rapporto. Allora l'esito è «completato con errori»
      [revisione, 22/12].
    - L'opzione «Rileggi i file scritti», spenta all'inizio, rilegge senza cache ciò che è stato scritto.
11. **Mark of the Web (D22).** Sui dischi NTFS il contrassegno «scaricato da Internet» (`Zone.Identifier`) si
    rimette:
    - per le copie di Polaris, esattamente come dice l'indice del §8;
    - per le altre copie, con `ZoneId=3` ai file che vengono dalla vecchia cartella Download.

    Un'opzione, accesa all'inizio, lo spegne.
12. **Velocità (D23).**
    - Da 1 a 16 file alla volta. All'inizio 4, oppure 2 se la penna o il disco della copia è meccanico o non si sa.
    - I file grandi uno alla volta, senza cache.
    - Nessuna esclusione dell'antivirus.
13. **Accesso alle cartelle controllato (D24).** Se Windows rifiuta la scrittura in una cartella protetta, la pagina
    spiega come consentire Polaris. Non cambia niente da sola.
14. **Rapporto (D25).**
    - `Rapporto_ritorno_<PC nuovo>_<AAAA-MM-GG>_<HHMM>.txt` e `.html` vanno nella cartella della copia, accanto
      agli altri rapporti, senza toccare i file della copia.
    - In più, un CSV con l'azione fatta su ogni file: creato, già presente, rinominato, escluso, rovinato, errore.
    - Se la penna è in sola lettura, tutto va in `Dati dal PC vecchio`.
    - Alla fine, i pulsanti «Apri Dati dal PC vecchio» e «Apri il rapporto».

### 7.3 MEGA

Rifà la scheda del vecchio Vega (§6.9 di interfaccia.md; §1-18 di mega.md; LEGGIMI di Vega, «MANDARE UNA COPIA SU
MEGA»).

1. **Accesso.**
   - Email, password e, se l'account lo chiede, il codice a 6 cifre (go-mega `MultiFactorLogin`).
   - La password non si scrive da nessuna parte, nemmeno nei registri. Nei campi della pagina il browser non deve
     poterla salvare (`autocomplete` adatto e salvataggio password di WebView2 spento).
   - Dopo un accesso sbagliato si aspetta 5, 15, 60 e poi 300 s. Se MEGA risponde che ci sono troppi tentativi,
     15 minuti. Se MEGA chiede la prova di calcolo (HTTP 402), compare un messaggio.
   - Alla chiusura di Polaris si esce da MEGA e la sessione si chiude anche sul servizio (`sml`).
2. **Cosa si carica.**
   - Solo una copia già fatta, su un'unità collegata, riconosciuta dal contenuto come nel ritorno (punto 2 del
     §7.2) e non solo dal prefisso.
   - Su MEGA va in `Cloud Drive › STARNET Vega › <nome della cartella della copia>`. Restano `STARNET Vega` e la
     continuità con `SalvaDati` (§12 di mega.md), così i caricamenti vecchi si ritrovano.
   - **Nuovo:** se su MEGA c'è già una cartella con lo stesso nome ma è di un'altra copia (un altro
     `PC di origine:` nel suo rapporto), il caricamento non parte e la pagina lo spiega (scelta di Claude).
3. **Fasi**: analisi, poi prova di andata e ritorno con un file da 200 KiB, poi cartelle, poi caricamento (tre file
   alla volta, tre giri), poi controllo (dimensioni, più un campione riscaricato e confrontato con SHA-256), poi
   fine.
   - Lo spazio deve bastare prima di partire.
   - Un file che non corrisponde più a `Verifica_SalvaDati.sha256` non si carica.
   - [revisione, 22/12] Un file del campione arrivato diverso si rinomina `(precedente <data>)` e «Riprova» lo rimanda:
     il vecchio Vega lo prendeva per già caricato.
4. **Non cancella mai.** Toglie solo il proprio file di prova. Se su MEGA c'è già un file con contenuto diverso, il
   vecchio resta, rinominato `(precedente <data>)`.
5. **Ripresa.** `Caricamento_MEGA.stato` nella cartella della copia, nello stesso formato del vecchio Vega
   (intestazione `SalvaDati-MEGA 1`), così si riprendono anche i caricamenti del vecchio Vega. Se il file manca,
   si riconoscono i file da nome e dimensione.
   - [revisione, 22/12] Un file già caricato che non ha la riga in `Verifica_SalvaDati.sha256` si rilegge dalla penna:
     un programma lo teneva aperto durante la copia, e dimensione e data possono essere ancora quelle di prima.
   - Se la rete cade, si riprova per dieci minuti, poi ci si ferma.
   - L'esito si scrive in `Caricamento_MEGA.txt`.
6. **L'email dell'account** si scrive in `Caricamento_MEGA.txt` e nel file `.stato`, come faceva il vecchio Vega:
   serve per riprendere con lo stesso account (scelta di Claude, §23 punto 4 di mega.md).
7. **Rete.**
   - Si usa il proxy di Windows con la regola di `winapi.SystemProxy` (se c'è solo lo script PAC, collegamento
     diretto).
   - Si contattano solo l'API di MEGA usata da go-mega e i server dei file che MEGA indica, e solo dalla scheda
     MEGA.
8. **go-mega.**
   - `github.com/t3rm1n4l/go-mega` alla pseudo-versione `v0.0.0-20261202162641-a908fc347dec`, del 2/12/2026,
     quindi pubblicata da più di 14 giorni.
   - Va copiata nel repository, per esempio in `windows/third_party/go-mega`, con `replace` in `windows/go.mod`.
   - Sulla copia si rifanno le 7 modifiche e il file `starnet.go` di §19 di mega.md, e si toglie x/crypto (§6).
   - Licenza MIT: va nei crediti tramite `notices.sh`.
   - Se la copia porta con sé altre dipendenze oltre a quelle che Polaris ha già, ci si ferma e si chiede.

## 8. Formato della copia

È uguale a quello del vecchio Vega, così il launcher e SalvaDati.iso la riconoscono (§8 di salvadati.md). In più c'è
un indice per il ritorno.

```
E:\SalvaDati_PC-RECEPTION_2026-12-21_1530\
   C\Users\mario\Desktop\...        stessa struttura del PC (lettera dell'unità, poi il percorso)
   D\Dati\...
   Rete\server\cartella\...         cartelle di rete
   Rapporto_SalvaDati.txt           righe chiave nei primi 4000 caratteri
   Rapporto_SalvaDati.html          da aprire o stampare
   Verifica_SalvaDati.sha256        formato sha256sum, percorsi relativi
   Elenco_problemi.csv              solo se qualcosa è rimasto fuori
   SalvaDati_indice.json            nuovo: indice per il ritorno
   .ventoyignore                    vuoto
   Caricamento_MEGA.txt / .stato    dopo un caricamento
   Rapporto_ritorno_<PC>_<data>.*   dopo un ritorno
```

- **`Rapporto_SalvaDati.txt`**
  - BOM UTF-8 e CRLF.
  - Prima riga: `STARNET Polaris <versione> - Rapporto della copia`.
  - Le righe `Esito:`, `PC di origine: <nome vero del PC>` e `TOTALE: copiati N file, <dimensione>` compaiono una
    volta sola, nei primi 4000 caratteri. Nessun'altra riga inizia così.
  - Prima della copia si scrive un rapporto provvisorio con `Esito: IN CORSO`.
  - Il rapporto si scrive su un file temporaneo e poi si rinomina.
  - I valori dell'esito sono quelli di §3.4 di salvadati.md.
- **`SalvaDati_indice.json`** (scelta di Claude; D21 di ritorno.md e §8 punto 9 di salvadati.md) contiene:
  - la versione del formato, il PC di origine e la data;
  - per ogni cartella copiata: il percorso originale di Windows, la cartella nota (`FOLDERID`) se lo è, il nome
    della cartella del profilo, se era reindirizzata o dentro OneDrive, la lettera e il tipo dell'unità;
  - i file che avevano il contrassegno «scaricato da Internet», con il solo `ZoneId` (niente indirizzi).

  Non contiene **SID né numeri di serie**.
- **`.ventoyignore`** si scrive sempre (scelta di Claude). Su una penna Ventoy impedisce che le ISO copiate dal PC
  compaiano nel menu di avvio. Sulle altre unità non ha effetto, quindi non serve riconoscere Ventoy.

## 9. Come è fatto

**Go** (in `windows/internal/trasferimento/`; i nomi esatti li sceglie chi costruisce)
- `formato`: nome della copia, rapporti `.txt` e `.html`, CSV, manifesto, indice, lettura delle copie di Polaris,
  del vecchio Vega e dell'ISO, riconoscimento delle copie. Lo usano tutte e tre le schede.
- `copia`: analisi dell'albero, piano, motore in parallelo, verifica, riprova, aggiornamento.
- `ritorno`: abbinamento, piano, anteprima, scrittura senza sovrascrivere, giornale.
- `mega`: la logica del caricamento passa da un'interfaccia piccola (radice, figli, crea cartella, carica, scarica,
  rinomina, cancella, quota), con due implementazioni: go-mega e un finto in memoria per i test (§21 di mega.md).
  Le durate si possono cambiare nei test.
- Le parti che toccano Windows stanno in file `_windows.go`, con un ripiego per gli altri sistemi. Sono: privilegi,
  `BACKUP_SEMANTICS`, `SetFileTime`, `MoveFileExW`, cartelle note, unità (file system, blocchi, disco meccanico),
  `SetThreadExecutionState`, utente della sessione (WTS) e riavvii da amministratore e senza. Così tutta la logica
  si prova anche su Linux.
- Il disco del PC vecchio si apre solo in lettura. Nel ritorno, la penna si apre solo in lettura (tranne i
  rapporti).

**Server** (`windows/internal/server/trasferimento.go`)
- Le API stanno sotto `/api/trasferimento/…`. Lo stato si legge a intervalli, come per l'inventario.
- Copia, ritorno e caricamento si escludono: uno alla volta. Lo stato del trasferimento ha un mutex suo, che non si
  prende mai insieme a `s.mu` o `invTec.mu`.
- Su una copia lavora un solo lavoro alla volta, anche fra due Polaris aperti: c'è un file di blocco nella cartella
  della copia, e un blocco abbandonato si riconosce.
- Ogni richiesta a queste API chiede la chiave del §10.

**Amministratore**
- «Riavvia come amministratore» rilancia lo stesso `Polaris.exe` con `ShellExecuteW` e il verbo `runas`, con un
  argomento che riapre la pagina del trasferimento. Se il nuovo processo parte, il vecchio si chiude; se l'utente
  dice no a Windows, non cambia nulla.
- «Riapri Polaris con l'utente di Windows» (solo per il ritorno, quando l'utente di Polaris è diverso da quello
  della sessione) passa da `explorer.exe`, come fa già la cassetta degli attrezzi per i link (`tools_windows.go`).
- Il controllo «amministratore» usa `windows.GetCurrentProcessToken().IsElevated()`. Polaris lo fa già.

**Interfaccia** (`core/src/ui/`)
- Una cartella o un file per la pagina, la voce del menu e le funzioni in `api.ts`.
- I testi partono da quelli del vecchio Vega (interfaccia.md e mega.md riportano tutti quelli della pagina), adattati
  al tono di Polaris.
- Un capitolo della Guida spiega copia, ritorno e MEGA, con i nomi italiani dei menu di Windows. Senza videoguida.

**Documenti**: README (funzione e indirizzi contattati), `windows/LEGGIMI.txt` (ASCII), `CLAUDE.md` (le regole del
§5), notices.

## 10. Sicurezza e privacy

- **Chiave della pagina** (nuovo).
  - All'avvio il server crea una chiave casuale da 32 byte.
  - La finestra apre `http://127.0.0.1:<porta>/?k=<chiave>`. Il server dà un cookie `HttpOnly`, `SameSite=Strict`, e
    ripulisce l'indirizzo.
  - La chiave vale una volta sola e il cookie è un altro segreto casuale: il browser scrive gli indirizzi su disco, e da
    lì li leggerebbe anche un programma senza privilegi [revisione, 22/12].
  - Le API `/api/trasferimento/…` rifiutano le richieste senza il cookie giusto.
  - `polaris-cli serve` stampa l'indirizzo con la chiave.
  - Le altre API di Polaris non cambiano.
  - Perché: l'indirizzo 127.0.0.1 lo raggiungono tutti i programmi e tutti gli utenti del PC. Senza la chiave, uno
    di loro potrebbe chiedere a un Polaris amministratore di copiare file di altri utenti.
  - Limite, solo nel browser (`serve`, o PC senza WebView2) [revisione, 22/12]: i cookie di 127.0.0.1 valgono per tutte le
    porte, quindi un programma già in esecuzione può far aprire al browser una sua pagina e ricevere quello di Polaris. La
    pagina resta accesa lo stesso, anche da amministratore: spegnerla toglierebbe le cartelle degli altri utenti proprio
    sui PC vecchi senza WebView2.
- La protezione che c'è già (`guard`: host, Origin, Sec-Fetch-Site; `server.go:1482`) resta.
- La password di MEGA vive solo in memoria, il tempo dell'accesso. Non va nei registri, negli errori o nei rapporti.
- I dati del trasferimento non entrano mai nei dati di diagnosi (§5).
- Il contenuto delle copie è un dato: non si esegue mai niente che venga da una copia.

## 11. Prove

**Su Linux** (CI e container)
- Il nome della copia: i 13 casi di §5 di salvadati.md.
- Il riconoscimento della copia secondo le regole del launcher, riscritte in Go dalle espressioni di
  `Api.cs:217-258` e `:393`. Le copie nuove devono risultare elencate, con la data giusta, e apribili.
- Il riconoscimento delle copie dell'ISO: prima riga `RAPPORTO SALVADATI`.
- La lettura dei manifesti: SHA-256 e MD5, con `\` e con `/`.
- Il ritorno su un file system finto: nomi in conflitto, ripetizione senza doppioni, esclusioni, correzione dei
  nomi.
- MEGA con il finto in memoria (errori iniettati, orologio finto) e con un server MEGA finto in `httptest`
  (§21.2 di mega.md).

**Su Windows nella CI** (Windows Server 2025, da amministratore)
- Copie vere in cartelle temporanee, anche con `BACKUP_SEMANTICS`.
- Date, attributi, rinomina senza sostituzione.
- Percorsi lunghi, nomi non validi, contrassegno su NTFS.
- Ritorno dall'inizio alla fine con cartelle note finte. La funzione che le legge e quella che dà l'utente della
  sessione si possono sostituire nei test. Così la CI, che gira da amministratore, prova il ritorno senza mai
  scrivere nel profilo vero.

**Sul PC di Giovanni** (Windows 11 in italiano, senza amministratore), sempre con il suo OK
- La pagina nella finestra vera, con WebView2.
- Una copia di una cartella di prova su una penna.
- Un ritorno di prova solo in un account di prova o con una copia di prova che finisce tutta in
  `Dati dal PC vecchio`; dopo, si cancella tutto.

**Non provato, salvo diversa decisione di Giovanni**
- MEGA con un account vero. Si prova solo se Giovanni accede lui con un suo account di prova; la password non
  passa mai da Claude.
- Copie da PC con altri utenti e con file cifrati con EFS.

Il confronto di velocità con `robocopy /MT:8 /J` si fa una volta sola, sugli stessi dati di prova (D23).

## 12. Lasciato a chi costruisce

- La forma delle API, i nomi interni, la divisione in file, i componenti React.
- La disposizione esatta delle schermate e i testi, partendo da interfaccia.md e mega.md.
- I dati dimostrativi per `npm run dev`.
- Come riconoscere un blocco abbandonato nella cartella della copia.
- L'ordine delle consegne nel piano. Ogni consegna deve essere provata e utilizzabile da sola: per esempio prima la
  copia, poi il ritorno, poi MEGA.

## 13. Fuori da questo progetto

- **In quale versione di Polaris esce.** La 0.14.0 non è ancora chiusa (`docs/PIANO.md`). Decidono Giovanni e
  STARNET.
- **Firma digitale di Polaris** (D24 di ritorno.md). Aiuterebbe con l'antivirus e con l'accesso alle cartelle
  controllato. Decide STARNET.
- **Elenco dei programmi del launcher**, da 31 a 64: lavoro a parte, sul branch della penna. Il LEGGIMI del
  vecchio Vega avvertiva che il launcher scarica da solo dai server di PortableApps, cosa che le regole di
  PortableApps non consentono ai programmi di altri: va guardato in quel lavoro.
