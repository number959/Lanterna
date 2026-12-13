# Inventario tecnico con Polaris: progetto

*12 dicembre 2026, aggiornato il 13 · stato: da approvare · versione 3, con l'interfaccia (§7.8); la versione 2 era corretta dopo il controllo dei revisori (§18) · i riferimenti al codice valgono per il commit `20af601`*

## 1. Perché

Il tecnico STARNET va da un cliente, per esempio una clinica, e deve fare l'inventario di quello che c'è:

- ogni dispositivo in rete;
- per ogni PC e server, i dati completi: marca, modello, numeri di serie, programmi, cartelle condivise, unità di rete e stampanti.

Oggi lo fa a mano. Vuole farlo con Polaris, che già analizza il PC e scansiona la rete. Il giro che ha in mente è questo:

1. Su ogni PC apre Polaris dalla pennetta.
2. Polaris salva tutto da solo.
3. Il tecnico dà un nome alla postazione, sul posto o dopo.
4. Alla fine ha un file Excel con le tabelle e un diagramma di rete in cui compaiono i nomi che ha dato.

L'Excel poi lo arricchisce, per esempio con le foto delle postazioni, anche con l'aiuto di Claude.

**Successo.** In una visita a una struttura con qualche decina di PC il tecnico:

- passa da ogni PC con un doppio clic;
- scansiona la rete una volta;
- sistema i nomi;
- se ne va con un Excel completo e corretto.

## 2. Obiettivi

1. Su ogni PC e server, aprendo Polaris dalla pennetta, l'inventario del PC si salva da solo sulla pennetta.
2. Nome della postazione, stanza, utente e note si scrivono sul posto oppure dopo, nella vista d'insieme, anche in ufficio riaprendo un inventario chiuso.
3. La scansione della rete si lancia dalla stessa pagina e finisce nella stessa cartella.
4. In Polaris c'è una vista d'insieme con:
   - tutti i PC e i dispositivi uniti;
   - gli avvisi;
   - un diagramma di rete che si aggiorna con i nomi.
5. Un pulsante crea `Inventario.xlsx`, con i fogli del §10 e il diagramma disegnato dentro.
6. Funziona su Windows 10, Windows 11 e Windows Server 2016 e successivi.

## 3. Non obiettivi

- Niente norme, conformità o adempimenti: è un inventario tecnico. Lo ha chiesto esplicitamente il tecnico.
- Niente invio di dati fra i PC e niente Polaris in ascolto sulla rete locale: i dati viaggiano sulla pennetta.
- Niente installazioni sui PC del cliente. I dati dell'inventario si scrivono solo sulla pennetta. Il profilo di WebView2 che Polaris già crea a ogni avvio (`%LOCALAPPDATA%\STARNET Polaris\WebView2`, `windows/internal/gui/gui_windows.go:33`) resta dov'è e non riceve dati dell'inventario (§12).
- Niente password, chiavi di prodotto, documenti o cronologia degli utenti. Dell'attivazione di Windows si salva solo lo stato.
- Il nome dell'utente collegato non si legge in automatico: è una colonna da riempire a mano. È una scelta proposta al tecnico, che non ha obiettato. I percorsi che contengono un nome utente, per esempio una cartella condivisa sotto `C:\Users\<nome>`, si scrivono come sono, perché servono al tecnico.
- Il rapporto di diagnosi, il documento stampabile e le esportazioni esistenti non cambiano.

## 4. Anti-obiettivi

Cosa renderebbe il lavoro un fallimento anche se funziona:

- numeri di serie che finiscono nel rapporto di diagnosi (`report --json`), nel documento stampabile o nelle esportazioni esistenti;
- dati dell'inventario scritti sul disco del PC del cliente;
- nomi scritti dal tecnico che si perdono quando si rifà l'Excel;
- PC diversi fusi in una sola riga, per esempio per seriali segnaposto o PC clonati;
- PC salvati nell'inventario sbagliato: pennetta usata da un altro cliente, portatile del tecnico;
- un giro più complicato di «doppio clic, nome, chiudi».

## 5. Vincoli

- **Sistemi supportati.** Con Go 1.27.2 (`windows/go.mod:3`) il programma gira su Windows 10, Server 2016 e successivi. Windows 7, 8.1 e Server 2012 R2 non sono supportati.
- **Motore.** Il motore TypeScript gira anche dentro goja. esbuild lo compila per ES2015 (`core/package.json:9`) e trasforma da solo `??` e `?.`, che i sorgenti già usano. Il vincolo vero è un altro: niente `Intl` né `toLocaleString` nel motore, e il bundle deve passare il test `core/test/engine.test.ts:328-336`.
- **Solo lettura.** Solo API Windows documentate, in sola lettura, senza driver.
- **Nessuna dipendenza nuova.** `windows/go.mod` e `core/package.json` restano invariati.
- **Lingua.** Interfaccia e testi in italiano; `windows/LEGGIMI.txt` solo ASCII.
- **Server locale.** Ascolta solo su 127.0.0.1 e rifiuta Host diversi (`windows/internal/server/server.go:55`, `:1465`, `:1499`). Resta così.
- **Test esistenti.** Restano validi:
  - il test che vieta i seriali in PSScript, l'unico script CIM dell'analisi del PC (`windows/internal/pcinfo/win11_test.go:244-249`);
  - il limite di lunghezza dello stesso script (`win11_test.go:235-238`);
  - i controlli della CI sul rapporto (`.github/workflows/ci.yml:174`, `:212`, `:217`). Nessuno cerca la parola «serial»: fermano i seriali solo perché bloccano gli identificativi che li contengono.
- **Browser.** L'interfaccia è compilata per ES2020 (`core/vite.config.ts:10`), quindi non funziona in Internet Explorer né nel vecchio Edge (EdgeHTML).
- **Nome della pagina.** Nella pagina Infrastruttura esiste già un «Inventario della sottorete» (`core/src/ui/infra.tsx:102`), citato anche nelle guide. La voce nuova si chiama **«Inventario tecnico»** per non confondersi.
  - `core/src/guides/video.ts` non si tocca senza rifare l'audio delle frasi cambiate con `scripts/narrazione`: lo impone `core/test/narrazione.test.ts`. L'inventario non ha bisogno di toccarlo.
- **Tasti rapidi.** Il menu ha i tasti da 1 a 9 e poi 0 (`keyOf`, `core/src/ui/App.tsx:84-85`; gestore a `:506`): bastano per 10 voci, e oggi le voci sono 10. Inventario tecnico è l'undicesima e resta senza tasto. `keyOf` va corretta, perché oggi le darebbe di nuovo «0».

## 6. Approcci considerati

| Approccio | Pro | Contro | Esito |
|---|---|---|---|
| **A.** Tre file `.cmd` sulla pennetta che lanciano `polaris-cli` (scansione, inventario del PC, crea Excel); nomi in un `nomi.csv` | Niente interfaccia da scrivere; va anche senza WebView2 e su Server Core | Nessuna finestra; i nomi si cambiano in un CSV; non è quello che il tecnico vuole | Scartato dal tecnico: «Voglio che si apra Polaris». Resta solo `polaris-cli inventario` come ripiego per i server senza browser moderno (§7.7) |
| **B.** Pagina «Inventario tecnico» dentro Polaris. Salvataggio automatico nella cartella Inventario della pennetta tramite il server locale. Vista d'insieme ed Excel dalla stessa pagina | È il giro che il tecnico ha chiesto; riusa l'analisi all'avvio, la scansione di rete, la mappa e il motore | Più lavoro di interfaccia; sui server senza WebView2 né browser moderno serve il ripiego | **Scelto** |
| **C.** Polaris in ascolto sulla rete: ogni PC manda i dati al portatile del tecnico | Niente giro con la pennetta | L'ascolto in rete oggi è escluso apposta (`server.go:1465`, `:1499`); servono regola del firewall, autenticazione e cifratura: tanto codice e più rischi | Scartato. La variante leggera, cioè salvare in una cartella condivisa invece che sulla pennetta, resta per dopo |

## 7. Come si usa

### 7.1 Cartella dell'inventario

La cartella sta accanto a `Polaris.exe`, quindi sulla pennetta:

```
Inventario/
  inventario.json               nome della struttura, data di creazione, versione del formato, reti già viste
  nomi.json                     per ogni PC o dispositivo: nome postazione, stanza, utente, note, esclusione
  PC/<host>_<chiave>.json       un file per PC o server (§9)
  Rete/<data-ora>.json          una scansione di rete per file
  Vecchi/<NOMEPC>/              uscita dei comandi sui PC con Windows non supportato
  Foto/                         foto delle postazioni, con il nome della postazione
  Inventario.xlsx               creato da Polaris
  Inventario (precedente).xlsx  la versione prima dell'ultima
```

L'inventario è **attivo** quando accanto all'eseguibile esiste `Inventario/inventario.json`.

La cartella segue il modello del kit strumenti, che già scrive accanto all'eseguibile (`windows/internal/tools/portable.go:302-303`) e fa prima un controllo di scrittura (`KitCheck`, `portable.go:459`).

### 7.2 Primo avvio: creare o riaprire l'inventario

Nel menu c'è una voce nuova, **Inventario tecnico** (elenco `NAV`, `core/src/ui/App.tsx:72-83`).

Se l'inventario non è attivo, la pagina spiega a cosa serve e chiede il nome della struttura, per esempio «Clinica San Marco». Poi crea la cartella. Il nome della struttura compare in testa alla pagina, nell'avviso di salvataggio e nel Riepilogo dell'Excel.

Dalla stessa pagina, **«Chiudi l'inventario»** rinomina la cartella in `Inventario - <struttura> - <data>`. Così la pennetta è pronta per un altro cliente.

Quando nessun inventario è attivo, la pagina elenca anche gli inventari chiusi che stanno accanto all'eseguibile, ognuno con **«Riapri»**: la cartella torna a chiamarsi `Inventario`. Serve per sistemare i nomi e rifare l'Excel in ufficio, o per una seconda visita. Per riaprirne uno, quello attivo va prima chiuso.

### 7.3 Su ogni PC e server

1. Doppio clic su `Polaris.exe` dalla pennetta. Il programma lancia l'analisi del PC mentre la finestra si apre (`windows/cmd/lanterna/main.go:1030`). L'interfaccia si aggancia all'analisi in corso (`App.tsx:271-289`, `runScan` in `core/src/ui/api.ts:58-75`).
2. Se l'inventario è attivo, a fine analisi il **server** salva il PC nell'inventario, senza clic. Lo fa nel punto in cui conserva il risultato dell'analisi (`windows/internal/server/server.go:355`), così il salvataggio non dipende dalla finestra e funziona anche nel browser di ripiego. Il server:
   - raccoglie i dati in più (§8);
   - scrive il file;
   - fa comparire nell'interfaccia un avviso fisso, per esempio: «Salvato nell'inventario Clinica San Marco come PC-RECEPTION».

   Finché il salvataggio non è finito, l'avviso dice di non chiudere Polaris. Ogni analisi successiva aggiorna lo stesso file.
3. Nell'avviso e nella pagina ci sono i campi Nome postazione, Stanza, Utente e Note. Si salvano da soli quando cambiano.
4. Il nome proposto è, in quest'ordine:
   1. il nome già dato a quel PC in questo inventario, cercato per chiave o per nome host (§9);
   2. la descrizione del computer (`Win32_OperatingSystem.Description`), se rispetta le regole dei nomi (§8.2);
   3. il nome host.
5. L'avviso ha due pulsanti:
   - **«Annulla»** cancella il file appena scritto e sospende il salvataggio finché Polaris resta aperto. La barra offre allora **«Salva questo PC»**, per tornare indietro;
   - **«Non inventariare questo PC»** (per il portatile del tecnico) cancella il file e segna il PC come escluso in `nomi.json`. Quel PC non si salva più in questo inventario. Ogni volta che Polaris si apre su un PC escluso, la barra lo dice e offre **«Inventaria di nuovo questo PC»**.
6. **Rete diversa.** L'inventario ricorda le reti dei PC già salvati: MAC del gateway e dominio. Se un PC ha un gateway mai visto, Polaris salva senza chiedere solo se il PC sta in un dominio già visto. Altrimenti non salva e chiede: «Questo PC sembra di un'altra rete. Salvarlo nell'inventario Clinica San Marco?», con tre pulsanti:
   - **«Salva qui»**: salva, e da quel momento il gateway conta come già visto;
   - **«Non salvare»**;
   - **«Chiudi l'inventario e aprine uno nuovo»**: chiude quello attivo, chiede il nome della nuova struttura e ci salva questo PC.

   La domanda mostra i dati delle due reti: router, dominio o gruppo di lavoro, ultimo PC salvato. Finché non si sceglie, il PC non è salvato.

   Serve contro la pennetta rimasta attiva da un cliente all'altro. Nel giro normale non aggiunge clic. Il primo PC dell'inventario e i PC senza gateway si salvano senza chiedere.
7. Si chiude Polaris. Se si riapre sullo stesso PC, il file si aggiorna (stessa chiave e stesso nome host) e non si duplica.

Non serve «Esegui come amministratore». Anzi, senza elevazione si vedono le unità di rete collegate e i programmi per utente di chi usa il PC. Da amministratore si aggiunge lo stato di BitLocker. Se lo stesso PC si salva in tutti e due i modi, i dati si uniscono (§9). Il file registra se l'esecuzione era elevata (`windows/internal/collect/collect.go:239-240`).

### 7.4 Scansione della rete

Nella pagina, **«Scansiona la rete»** usa la scansione che esiste già: `POST /api/inventory` (`server.go:865-904`), con la stessa conferma `authorized`. Il risultato si salva anche in `Inventario/Rete/`.

Conviene lanciarla da un PC del cliente o dal server. Se parte dal portatile del tecnico, nel diagramma quel PC compare come «PC della scansione».

### 7.5 Vista d'insieme

La pagina **«Inventario tecnico»** è la vista d'insieme, senza schede. Si apre da qualunque PC, di solito dal portatile a fine giro, e contiene:

- **la tabella** di PC e dispositivi uniti (§9). Nome postazione, Stanza, Utente e Note si modificano lì e si salvano in `nomi.json`;
- **gli avvisi**:
  - PC Windows visti in rete ma non ancora inventariati;
  - stessa chiave su PC con nomi host diversi: UUID o seriale di fabbrica, oppure PC clonati;
  - stesso nome host con chiavi diverse: forse è lo stesso PC salvato due volte;
  - seriali o nomi di postazione ripetuti;
  - stesso IP su due MAC;
  - PC nella cartella `Vecchi`;
- **il diagramma della rete** con i nomi del tecnico, che si aggiorna mentre si scrive (§11);
- **i pulsanti** «Crea Excel», «Apri Excel» e «Apri cartella».

Ogni PC della tabella ha anche **«Elimina questo salvataggio»**, che cancella il suo file: è il modo di risolvere i doppioni segnalati dagli avvisi.

### 7.6 Crea Excel

**«Crea Excel»** rifà `Inventario.xlsx` da capo partendo dalla cartella. La versione precedente diventa `Inventario (precedente).xlsx`.

Se il file è aperto in Excel, e quindi bloccato, Polaris lo dice e non tocca niente.

I dati del tecnico stanno in `nomi.json` e nella cartella `Foto`, non nell'Excel. La pagina lo dice: le modifiche fatte a mano nell'Excel si perdono quando lo si rifà.

### 7.7 Server senza WebView2 e PC non supportati

**Windows Server 2016 e successivi con WebView2.** Funziona come sui PC.

**Senza WebView2.** Polaris apre l'interfaccia nel browser predefinito (`windows/internal/gui/gui_windows.go:56-70`):

- con Chrome o con Edge basato su Chromium funziona tutto;
- con Internet Explorer o con il vecchio Edge l'interfaccia non parte (§5).

Ci sono due ripieghi:

- `polaris-cli inventario [--nome "..."] [--stanza "..."]`, che fa la stessa raccolta e scrive lo stesso file. Vale anche per Server Core. Se la rete sembra diversa (§7.3) non salva e lo dice; si ripete con `--salva-comunque`.
- Il tecnico installa WebView2 Runtime, che è gratuito. È una scelta sua: Polaris non installa nulla.

**Windows 7, 8.1, Server 2008 R2 e 2012 R2.** Sulla pennetta c'è `Inventario PC vecchi.cmd`, con fine riga CRLF. Oggi la build copia i file così come sono (`scripts/build-windows.sh:36`): la conversione in CRLF del `.cmd` va aggiunta lì. Lo script salva in `Inventario/Vecchi/<NOMEPC>/` l'uscita di comandi di sola lettura:

- `systeminfo /fo csv`;
- `wmic bios get serialnumber`;
- `wmic csproduct get uuid`;
- `net share`;
- `net use`;
- `wmic printer get name,drivername,portname,shared,sharename`;
- `reg query` delle chiavi Uninstall.

Nell'Excel quel PC compare dalla scansione di rete, con il nome dato nella vista d'insieme. Leggere quei file per riempire la riga è per dopo.

### 7.8 Interfaccia

Il mockup è in `docs/superpowers/specs/2026-12-12-inventario-interfaccia.html`. Si apre in un browser, anche senza rete, e mostra tutti gli stati della pagina e della barra. Usa i colori, i caratteri e i componenti di Polaris, alla misura della finestra: 1320×880 (`windows/internal/gui/gui_windows.go:93`).

**La barra in fondo.**

- Dopo l'analisi compare su ogni pagina una barra fissa in fondo al contenuto. Non copre il menu laterale e resta finché Polaris è aperto. La freccia a destra la riduce a una riga.
- La barra si legge come una frase: «Salvato nell'inventario Clinica San Marco come Accettazione 1». Il nome è il campo.
- Durante il salvataggio il campo ha già il fuoco e il nome proposto è selezionato: si scrive e basta. Il nome si salva con Invio o uscendo dal campo. Sotto ci sono Stanza, Utente e Note, facoltativi.
- Lo stato è scritto a parole: «Non chiudere Polaris» mentre salva, «Puoi chiudere Polaris» alla fine. Il colore lo conferma: rosso per gli errori, ambra per la rete diversa.
- «Annulla» e «Non inventariare questo PC» stanno nella barra e lì si disfano (§7.3).
- Nella pagina Inventario tecnico la barra parte ridotta e la riga di questo PC è evidenziata (`tr.mine`).

**La pagina Inventario tecnico.**

- In alto c'è il nome della struttura con una frase di conti, per esempio: «26 PC e 2 server salvati. In rete anche 43 dispositivi, di cui 9 stampanti. Restano 5 avvisi e 30 righe senza nome». «5 avvisi» e «30 righe senza nome» sono link che filtrano la tabella.
- Accanto ci sono Crea Excel, Apri Excel e Apri cartella. Se l'Excel è più vecchio degli ultimi nomi, una riga lo dice.
- Una sola tabella: Dispositivo, IP, Nome postazione, Stanza, Utente, Note. Sopra ci sono il filtro di testo e i chip con i conti.
- L'intestazione della tabella resta ferma. Oggi in Polaris non succede: `th` è sticky dentro `.table-wrap`, che scorre in orizzontale (`core/src/ui/styles.css:481`, `:484`), quindi scorrendo la pagina esce dallo schermo. Qui va risolto.
- Gli avvisi del §7.5 sono fasce dentro la tabella, con sotto le righe interessate, già modificabili. Quando il problema è risolto la fascia diventa verde («Risolto: …») e i conti scendono.
- Nomi da tastiera: Invio passa alla riga sotto, Maiusc+Invio a quella sopra, Esc rimette il valore di prima. Una riga di aiuto sopra la tabella lo spiega. All'apertura il fuoco va sulla prima cella senza nome.
- Il cestino («Elimina questo salvataggio») e «Chiudi l'inventario» chiedono conferma sul pulsante stesso per 4 secondi, come «Azzera» in Infrastruttura (`core/src/ui/infra.tsx:846`, `:882`).

**Il diagramma.**

- Nella pagina c'è un'anteprima: router, switch e le colonne Server, Postazioni e Stampanti con i primi nomi. «Ingrandisci» apre il diagramma intero.
- Il diagramma intero è una vista piatta, lo stesso disegno del foglio Diagramma dell'Excel: una colonna per gruppo (Rete e server, Postazioni, Stampanti, Telefoni, Altro). I nomi vanno a capo invece di essere tagliati.
- Si sceglie un dispositivo e una striscia in alto mostra Nome postazione, Stanza, Utente e Note. Il disegno cambia mentre si scrive.

**Errori.**

- Pennetta piena, protetta o staccata: la barra diventa rossa e dice «Non salvato». Una riga spiega la causa e cosa fare. «Riprova» ha il fuoco e il nome scritto resta.
- Rete diversa (§7.3): la barra diventa ambra e mostra i dati delle due reti.
- Excel aperto in Excel: avviso rosso sotto «Crea Excel». Il file di prima non cambia.

**Componenti e stile.**

- Di Polaris, senza modifiche: scheda, intestazione con esagono e regole (`infra-intro`), avvisi, campi, chip, pulsanti, tabella, `tr.mine`, avanzamento, HexLoader, toast, `kbd`, conferma `consent`, console della mappa.
- Nuovi: la barra, il campo nome dentro la frase, le fasce d'avviso, le celle modificabili, il diagramma piatto con la sua striscia di campi.
- Caratteri: Saira per i titoli e per il nome nella barra, Inter per il resto, JetBrains Mono solo per i dati della macchina (IP, MAC, nomi automatici, UUID).
- Movimento: solo l'esagono della barra, che a salvataggio finito chiude il tratto e mostra la spunta. Con la riduzione del movimento non si muove niente.
- Una deroga: il segnaposto dei campi è pieno. All'80%, come in Polaris (`core/src/ui/styles.css:868`), nel tema chiaro arriva a 3,7:1.

**Controlli fatti sul mockup**, in Chromium e nei due temi:

- giro con Tab in 12 stati, con il fuoco sempre visibile;
- contrasto dei testi di almeno 4,5:1; il più debole è 4,70:1, nel tema chiaro;
- nessuno scorrimento orizzontale a 960 e a 1320 px;
- nessuna animazione con la riduzione del movimento.

**Punti aperti**, da decidere costruendo:

- le intestazioni delle tabelle sono in maiuscolo, come in tutto Polaris;
- il pulsante principale disabilitato si riconosce poco, come in tutto Polaris;
- scorrendo la tabella, l'anteprima del diagramma esce dalla vista;
- con molti dispositivi il diagramma intero è molto alto, e a 960 px le ultime colonne vanno sotto;
- durante un errore della pennetta non si vede quante modifiche aspettano di essere salvate.

## 8. Dati raccolti per ogni PC

Il file del PC contiene:

- **una copia ridotta del rapporto** che Polaris già produce: agente, scheda tecnica, dischi, rete locale e Wi-Fi. Restano fuori le sezioni pesanti: eventi, processi, avvio automatico e arresti;
- **la nuova sezione `asset`** (tabella sotto);
- **lo stato del PC**: voto e frase di sintesi dell'analisi, calcolati al momento del salvataggio;
- **i testi del tecnico** (nome, stanza, utente, note) al momento del salvataggio.

### 8.1 Dati che il rapporto ha già (si riusano)

Il contratto è lo `Scan` (`windows/internal/scan/scan.go:8-26` ↔ `Scan` in `core/src/engine/types.ts`):

- **identità**, in `agent` (`scan.go:28-39`): nome host (`collect.go:233`) e dominio (`windows/internal/winapi/system_windows.go:42-49`). Il dominio è il suffisso DNS primario, non il gruppo di lavoro, che si legge a parte (§8.2);
- **hardware, sistema e protezione**, in `PcData` (`scan.go:606-680` ↔ `types.ts:852-918`): produttore, modello e telaio; BIOS, firmware e Secure Boot; CPU; RAM con moduli (produttore e codice); dischi (modello, tipo, salute, spazio); scheda video; sistema operativo e aggiornamenti; antivirus; BitLocker (solo da amministratore); TPM; idoneità a Windows 11;
- **rete**: schede di rete con IP, MAC, DHCP, gateway e DNS, in `adapters`; vicini della tabella ARP, in `lan` (`collect.go:483-499`);
- **stampanti**, in `PcData`: nel rapporto restano nome e driver, e la porta passa da `PrinterPort` (`pcinfo/access.go:134-150`). Commento, posizione, condivisione e connessioni restano fuori (`pcinfo/printing_windows.go:25-26` e `:158-191`). L'inventario le rilegge complete (§8.2).

### 8.2 Dati nuovi (sezione `asset`, solo nel file dell'inventario)

I permessi sono stati controllati sulla documentazione Microsoft (§18).

| Dato | Fonte (API documentate) | Serve l'amministratore? |
|---|---|---|
| Seriale del PC, UUID, SKU | `Win32_BIOS.SerialNumber`, `Win32_ComputerSystemProduct.UUID`, `Win32_ComputerSystem.SystemSKUNumber` | no |
| Gruppo di lavoro o dominio, descrizione del computer | `Win32_ComputerSystem` (`Workgroup`, `PartOfDomain`), `Win32_OperatingSystem.Description` | no |
| Seriale della scheda madre | `Win32_BaseBoard.SerialNumber` | no |
| Seriali dei moduli RAM | `Win32_PhysicalMemory.SerialNumber` | no |
| Seriali dei dischi | `IOCTL_STORAGE_QUERY_PROPERTY` sul disco aperto senza diritti, come già fa `openDisk(n, 0)` (`windows/internal/pcinfo/smart_windows.go:95`). In più va letto `SerialNumberOffset`, che oggi il codice non legge. Riserva: `Win32_DiskDrive.SerialNumber`, che dà lo stesso dato | no, dedotto dalla documentazione: da provare con un utente normale |
| Monitor: produttore e modello | la struttura del nome del monitor che Polaris già chiede (`pcinfo/display_windows.go:62`). `parseTargetName` (`pcinfo/display.go:146`) oggi legge solo percorso e tipo: va estesa a produttore, codice prodotto e nome | no |
| Monitor: seriale e anno | `WmiMonitorID` (spazio `root\wmi`) | non documentato: da provare con un utente normale. Se l'accesso è negato, il dato resta vuoto |
| Attivazione di Windows | `SoftwareLicensingProduct`, righe con `PartialProductKey` non nullo; la riga di Windows si riconosce dal nome. Si salva solo `LicenseStatus`, mai la chiave parziale. È lenta: va per ultima e con un timeout | no |
| Programmi installati: nome, versione, editore, data, per tutti o per utente, 32 o 64 bit | chiavi Uninstall di HKLM e HKCU, esclusi componenti di sistema e aggiornamenti. Si parte da `uninstallEntries` (`windows/internal/tools/tools_windows.go:20-54`), che oggi restituisce solo nome, versione, cartella e icona: vanno aggiunti editore, data, `SystemComponent`, `ParentKeyName` e la chiave d'origine. Le viste a 64 e 32 bit si aprono con `KEY_WOW64_64KEY` e `KEY_WOW64_32KEY`, non con il percorso `WOW6432Node` | no; HKCU è quello dell'account che esegue |
| Cartelle condivise: nome, percorso, descrizione, tipo, se amministrativa | `NetShareEnum` livello 2 di netapi32, già caricata in `windows/internal/pcinfo/access_windows.go:18` (il proc va dichiarato). Se la risposta è «accesso negato» si ripiega sul livello 1 e il percorso resta vuoto | no per chi è collegato al PC, anche in Desktop remoto. Il percorso chiede l'amministratore solo nelle esecuzioni non interattive: PowerShell remoto, PsExec, attività pianificate |
| Unità di rete collegate e ricordate | `WNetOpenEnum` / `WNetEnumResource` (mpr.dll), con `RESOURCE_CONNECTED` e `RESOURCE_REMEMBERED` | no. Le collegate si vedono solo dalla sessione che esegue: con «Esegui come amministratore» non si vedono |
| Stampanti complete: nome, driver (cioè il modello), porta, IP della porta, nome di condivisione, posizione, commento, predefinita, connessioni `\\server\coda` | `enumPrinters` senza anonimizzazione (`windows/internal/pcinfo/printing_windows.go:59`, struttura `printerInfo2` a `:27`), sia per le stampanti locali sia per le connessioni, che oggi si contano soltanto (`:189-191`). In più `Win32_TCPIPPrinterPort.HostAddress` | no; le connessioni sono per utente |
| Ruoli del server | `Win32_ServerFeature`: deprecata ma presente sui server; sui client non esiste | non documentato: da provare con un utente normale |
| Programmi di accesso remoto (TeamViewer, AnyDesk, RustDesk, VNC…) | dall'elenco dei programmi, per nome. Il modello è `tools.Detect` (`windows/internal/tools/tools.go:133-150`), ma il suo catalogo non ha questi programmi: serve un elenco nuovo | no |

**Regole**

- **Script separato.** Le letture WMI nuove stanno in uno script PowerShell separato (AssetScript), le altre in funzioni Go nuove. Non entrano in PSScript (`windows/internal/pcinfo/pcinfo.go:35-57`): così il rapporto resta senza seriali e il test di §5 resta valido. AssetScript passa sulla riga di comando come PSScript, senza file temporanei, e ha un test sulla lunghezza come quello di `win11_test.go:235-238`.
- **Errori isolati.** Ogni query ha il suo timeout. Un errore lascia vuoto quel dato, non tutta la sezione. Oggi uno script che scade perde tutta la sua uscita: PSScript ha un limite di 40 secondi e il JSON esce solo alla fine (`pcinfo/native_windows.go:320-332`), e `pcinfo/within.go:12` copre solo le letture native.
- **Valori segnaposto.** Diventano vuoti, con la nota «non impostato dal produttore». Per esempio: «To be filled by O.E.M.», «Default string», «System Serial Number», «0», «0123456789»; UUID tutto F o tutto 0 (Windows dà tutto 0 quando l'UUID non c'è); l'UUID `03000200-0400-0500-0006-000700080009` delle schede madri con DMI non programmato.
- **Percorsi.** Si scrivono come sono, anche se contengono il nome di un utente (§3).
- **Testi del tecnico.**
  - Nome, stanza e utente: da 1 a 40 caratteri, con le stesse regole di `survey.Room` (`windows/internal/survey/stats.go:39-56`). I messaggi d'errore vanno adattati, perché parlano di «stanza».
  - Note: fino a 500 caratteri.
  - In nessun campo sono ammessi caratteri di controllo.
  - La descrizione del computer si propone come nome solo se rispetta queste regole.

## 9. Unione di PC e rete

- **Chiave del PC.** In quest'ordine: UUID SMBIOS valido, seriale BIOS valido, MAC della scheda principale (non casuale).
- **Una riga per PC.** Una riga corrisponde alla coppia chiave e nome host, cioè a un file di `PC/`. Non c'è fusione automatica:
  - stessa chiave con nomi host diversi: due righe e un avviso. Succede con gli UUID di fabbrica sfuggiti al filtro e con i PC clonati;
  - stesso nome host con chiavi diverse: due righe e l'avviso «forse è lo stesso PC». Succede se una lettura fallisce e la chiave ripiega sul seriale o sul MAC.

  Il tecnico risolve con «Elimina questo salvataggio» (§7.5). I nomi non si perdono: la riga nuova propone il nome di quella con la stessa chiave o lo stesso nome host. Le correzioni non si salvano a parte: in `nomi.json` non ci sono unioni né separazioni.
- **Normale e da amministratore.** Se lo stesso PC si salva in tutti e due i modi, i dati si uniscono:
  - unità di rete, programmi per utente e stampanti collegate vengono dal salvataggio senza elevazione, perché quello elevato può vedere un altro account o un'altra sessione;
  - BitLocker viene da quello elevato;
  - il resto viene dal più recente (`agent.startedAt`).

  Se c'è solo il salvataggio da amministratore, i dati per utente portano la nota «letti da amministratore». Il formato, un file o due, lo sceglie il costruttore.
- **Aggancio PC ↔ dispositivo trovato in rete.** In quest'ordine:
  1. per MAC, minuscolo con i due punti in tutte e due le fonti. Schede di rete (`windows/internal/winapi/net_windows.go:110-112`) e tabella ARP (`:245`) escono dalla stessa funzione che usa l'inventario della sottorete (`infra/infra.go:59`, `inventory.go:215`, `server.go:428`);
  2. per IP;
  3. per nome: DNS o NetBIOS, senza maiuscole, primo blocco, 15 caratteri.
- **Dispositivi senza PC.**
  - Chiave: il MAC se non è casuale, altrimenti l'IP. I dispositivi della scansione hanno già il campo `randomMac` (`scan.go:473`, calcolato da `infra.RandomMAC`, `infra/infra.go:122-125`). Per i MAC delle tabelle ARP dei PC si calcola come in `topology.ts:228`.
  - Tipo: da `classifyHost` (`core/src/engine/devicetype.ts:292`).
  - Nome: quello del tecnico, altrimenti l'etichetta automatica.
- **Più dispositivi trovati.** Si uniscono tutte le scansioni in `Rete/` e le tabelle ARP dei PC salvati, così compaiono anche i dispositivi spenti durante la scansione.
- **Dove sta il codice.** L'unione e le righe dei fogli vanno nel motore (`core/src/engine/`), accanto a `classifyHost` e `buildNetworkMap`, con i loro test.

## 10. Excel

**Come si scrive.**

- Lo scrive il server in Go con `archive/zip` ed `encoding/xml`, senza librerie. Le righe e il disegno li calcola il motore.
- Le celle sono testo inline, quindi mai formule.
- Prima riga bloccata, filtro automatico e larghezze ragionevoli.
- Si rispettano i limiti di Excel: 32.767 caratteri per cella, nomi dei fogli di 31 caratteri al massimo, niente caratteri di controllo nell'XML.

| Foglio | Contenuto |
|---|---|
| Riepilogo | Struttura, data, sottoreti esaminate, numero di postazioni, dispositivi per tipo, stampanti; avvisi del §7.5 |
| Postazioni | Una riga per PC: Nome postazione, Stanza, Utente, Nome computer, Dominio o gruppo di lavoro, Tipo, Produttore, Modello, SKU, Numero di serie, UUID, Scheda madre e seriale, BIOS, Processore, RAM, Dischi, Scheda video, Monitor, Sistema operativo e build, Attivazione, Antivirus, BitLocker, TPM, Secure Boot, Windows 11, Salute e spazio dei dischi, IP, MAC, DHCP o statico, Gateway, DNS, Cavo o Wi-Fi, Stampanti, Cartelle condivise, Unità di rete, Numero di programmi, Accesso remoto, Stato (voto e frase), Inventariato il, Salvato come (normale, amministratore o entrambi), Foto, Note |
| Dispositivi | Nome, Tipo, IP, MAC, MAC casuale, Produttore (dal MAC), Nome DNS, Nome NetBIOS, Servizi, Postazione collegata, Stanza, Note, Visto da |
| Stampanti | Una riga per stampante fisica: Nome, Modello (driver), Collegamento (rete, USB, condivisa, WSD), IP, Porta, Server e coda, Nome di condivisione, Posizione, Commento, Usata da, Predefinita su, Dispositivo in rete |
| Programmi | Una riga per programma e per PC: Postazione, Nome computer, Programma, Versione, Editore, Installato il, Per (tutti o utente), 32 o 64 bit |
| Condivisioni | Postazione, Nome computer, Tipo (cartella condivisa, unità di rete, stampante condivisa), Nome o lettera, Percorso, Descrizione, Amministrativa |
| Seriali | Una riga per componente: Postazione, Nome computer, Componente, Produttore, Modello, Numero di serie, Dettagli |
| Rete | Collegamenti del diagramma: Da, A, Tipo, Segmento, IP |
| Diagramma | Il disegno della rete con forme e connettori di Excel (DrawingML), modificabile |

**Stampanti.** Le code di stampa dei PC si uniscono ai dispositivi in rete per IP della porta, oppure per server e coda.

**Foto.** Il file `Foto/<Nome postazione>.jpg` (o `.png`) è collegato dalla colonna Foto con un collegamento ipertestuale relativo.

## 11. Diagramma

**Da dove si parte.** `buildNetworkMap` e `layoutMap` (`core/src/engine/topology.ts:178` e `:740-830`) già calcolano nodi, segmenti, collegamenti e posizioni. `buildNetworkMap` però riceve un solo `Scan`, cioè un PC con la sua scansione. Per l'inventario serve uno `Scan` composto, con le scansioni di `Rete/` e i vicini ARP dei PC, oppure un ingresso nuovo (§17).

**Cosa manca.** Oggi l'etichetta di un nodo viene solo da `labelOf` (`topology.ts:135-140`, usata a `:259`): primo blocco del nome DNS, poi NetBIOS, poi produttore, poi tipo. I nomi dati alle verifiche di raggiungibilità (`:192-198`) contano solo per tipo, ruoli e VLAN. Il nome del tecnico va portato:

- nell'etichetta del nodo;
- anche in `ctx.labels`, così un nome come «Stampante …» aggiunge 45 punti al tipo stampante (`devicetype.ts:309-311`). Può cambiare il tipo, ma non sempre: vince il tipo con più punti.

**Dove si vede.**

- **In Polaris:** una vista piatta, lo stesso disegno del foglio Diagramma, con un'anteprima nella vista d'insieme. Si aggiorna mentre si scrivono i nomi (§7.8). La mappa isometrica esistente (`core/src/ui/netmap.tsx`) resta nella pagina Rete locale.
- **Nell'Excel:** lo stesso disegno nel foglio Diagramma, con forme che portano nome e IP, connettori dritti e colori per tipo.

**Limite della prima versione.** I dispositivi della rete locale sono appesi alla barra della rete (`topology.ts:646-649`). Le porte vere degli switch (LLDP, CDP, SNMP) vengono dopo.

## 12. Sicurezza e affidabilità

- **Endpoint nuovi.** Stanno solo sul server locale esistente, con gli stessi controlli di Host e Origin.
  - Il server scrive solo dentro `Inventario/`, accanto all'eseguibile. Fuori da lì rinomina solo le cartelle `Inventario - <struttura> - <data>`, per chiudere e riaprire.
  - I nomi dei file li genera il server. Dal client arrivano solo testi validati, mai percorsi.
- **Script PowerShell costanti.** Nessun testo del tecnico entra negli script.
- **Niente dati sul PC del cliente.**
  - I dati dell'inventario non vanno nel localStorage dell'interfaccia, che sta nel profilo WebView2 sul disco del PC.
  - Le risposte di `/api/` hanno già `Cache-Control: no-store` (`server.go:1491`).
  - AssetScript non usa file temporanei (§8.2).
- **Scrittura sicura.**
  - Scrittura atomica: file temporaneo nella stessa cartella della pennetta, poi rinomina.
  - Controllo di scrittura prima di iniziare.
  - Messaggi chiari se la pennetta è piena, protetta o staccata.
- **Pennetta da custodire.** I file dell'inventario contengono seriali, MAC, percorsi delle condivisioni e programmi di tutti i PC. Il LEGGIMI dice di custodire la pennetta. Niente password né chiavi di prodotto.
- **Test di separazione.** Un test verifica che `report --json` e il documento stampabile non contengano la sezione `asset`. La CI fa lo stesso controllo su `scan.json`.

## 13. Testi da aggiornare

Promesse «niente numeri di serie» nei testi:

- diventa falsa solo `README.md:470` («i numeri di serie dei dischi non vengono letti»): va precisato che vale per il rapporto;
- `core/src/guides/uso.ts:206` dice che Polaris «non registra numeri di serie né password» parlando del rapporto: si aggiunge «nel rapporto»;
- restano vere e non si toccano: `README.md:162`, `:216`, `:464`; `windows/LEGGIMI.txt:255`, `:272`; `docs/ARCHITETTURA.md:211`, `:301`, `:311`, `:314`, `:321`; `core/src/ui/devices.tsx:208`; `core/src/guides/pc.ts:381`.

In più servono:

- in `docs/ARCHITETTURA.md`, la descrizione di AssetScript e della cartella Inventario;
- nel LEGGIMI, come si usa l'inventario e l'avviso di custodire la pennetta;
- una voce nella guida d'uso;
- il collaudo in `docs/VERIFICHE.md`.

## 14. Prima versione e dopo

**Prima versione.** Tutto quello che c'è sopra, compreso:

- l'elenco dei PC visti in rete e non inventariati;
- lo stato di ogni PC;
- l'idoneità a Windows 11;
- salute e spazio dei dischi;
- i programmi di accesso remoto;
- i dispositivi presi dalle tabelle ARP;
- le foto collegate;
- la riapertura di un inventario chiuso;
- il controllo della rete diversa;
- l'unione dei salvataggi normale e da amministratore.

**Dopo, se serve:**

- confronto con la visita precedente;
- stampanti via SNMP: modello, seriale e contatore pagine;
- porta dello switch di ogni PC;
- piano degli IP;
- PC del dominio non ancora visitati;
- collegamento alla garanzia del produttore;
- etichette da stampare;
- più VLAN nello stesso diagramma;
- modello dei dispositivi da UPnP;
- gruppo di lavoro dei dispositivi da NetBIOS;
- correzione a mano del tipo di un dispositivo;
- seriali dalla tabella SMBIOS grezza (`GetSystemFirmwareTable`), quando WMI non li dà;
- indirizzo delle porte di stampa via Xcv, se `Win32_TCPIPPrinterPort` non basta;
- salvataggio in una cartella condivisa;
- lettura dei file dei PC vecchi;
- diagramma come immagine per Word.

## 15. Collaudo

- **Test Go:**
  - lo scrittore xlsx: si riapre con `archive/zip` e se ne leggono gli XML;
  - la lettura dell'uscita di AssetScript e la sua lunghezza sulla riga di comando;
  - il filtro dei segnaposto;
  - la scelta della chiave;
  - il controllo della rete diversa;
  - la scrittura atomica;
  - il controllo dei percorsi, compresi chiudi e riapri.
- **Test del motore:** unione, compresi i casi della stessa chiave con nomi diversi e dello stesso nome con chiavi diverse; unione normale e da amministratore; righe dei fogli; avvisi; diagramma con i nomi. Il bundle passa `engine.test.ts:328-336`.
- **Interfaccia:** in Chromium, che è lo stesso motore di WebView2, con dati di prova. Si ripetono i controlli fatti sul mockup (§7.8): Tab e fuoco visibile, contrasto, 960 px, riduzione del movimento.
- **Windows reale:**
  - la CI gira su `windows-latest` (`ci.yml:60`), oggi Windows Server 2025 (`docs/VERIFICHE.md:153`, `:374`). Lì salva un PC con `polaris-cli inventario`, crea l'Excel e controlla che `scan.json` non abbia la sezione `asset`;
  - prova a mano su un PC Windows 10 o 11 con un utente **non amministratore**, per i dati da provare: seriali dei dischi e `WmiMonitorID`;
  - se possibile, prova su un Server 2016, 2019 o 2022, anche per `Win32_ServerFeature` con un utente non amministratore;
  - l'Excel va aperto almeno una volta in Excel vero.

## 16. Decisioni prese senza chiedere (da controllare)

1. La cartella `Inventario` sta accanto a `Polaris.exe`. L'inventario è attivo se esiste `inventario.json`.
2. Il salvataggio parte da solo a fine analisi, ed è il server a farlo. L'avviso offre «Annulla» e «Non inventariare questo PC».
3. Quando si crea l'inventario si chiede il nome della struttura. «Chiudi l'inventario» archivia la cartella e «Riapri» la riporta attiva.
4. Nome proposto: nome già dato, poi descrizione del computer, poi nome host.
5. Nomi, stanze, utenti e note stanno in `nomi.json`: si modificano nell'avviso e nella vista d'insieme.
6. L'Excel si rifà da capo; la versione precedente resta come copia.
7. Il diagramma sta dentro l'Excel, fatto di forme. In Polaris c'è un'anteprima che si aggiorna.
8. Lo scrittore xlsx è in Go con la libreria standard; righe e disegno vengono dal motore.
9. Il nome dell'utente collegato non si legge: la colonna Utente si riempie a mano. I percorsi che contengono un nome utente si scrivono come sono.
10. Sui server senza browser moderno si usa `polaris-cli inventario`. Sui PC con Windows non supportato si usa `Inventario PC vecchi.cmd`.
11. Chiave del PC: UUID, poi seriale BIOS, poi MAC. Una riga per coppia chiave e nome host: i doppioni danno un avviso e si risolvono con «Elimina questo salvataggio», senza fusioni automatiche.
12. I seriali stanno solo nella sezione `asset`, raccolta da uno script separato. Il rapporto non cambia.
13. Le foto stanno nella cartella `Foto`, con il nome della postazione, e l'Excel le collega.
14. La voce di menu si chiama «Inventario tecnico» e non ha tasto rapido.
15. Un PC di una rete mai vista si salva solo dopo conferma, salvo che stia in un dominio già visto.
16. Se un PC si salva sia normale sia da amministratore, i dati per utente vengono dal salvataggio normale e BitLocker da quello elevato.
17. Il profilo di WebView2 resta in `%LOCALAPPDATA%`, come oggi; i dati dell'inventario non ci entrano.
18. Il nome dato dal tecnico conta anche per il tipo del dispositivo nel diagramma.
19. Dell'attivazione si salva solo lo stato; la riga di Windows si riconosce dal nome.
20. Ruoli del server da `Win32_ServerFeature`; se non risponde, il dato resta vuoto.
21. L'avviso di salvataggio è una barra in fondo a ogni pagina, scritta come una frase in cui il nome è il campo, con lo stato a parole (§7.8).
22. La vista d'insieme è la pagina stessa, senza schede: gli avvisi sono fasce dentro la tabella, i conti filtrano, i nomi si scrivono da tastiera.
23. Il diagramma in Polaris è una vista piatta, uguale al foglio Diagramma; nella pagina c'è un'anteprima ridotta.
24. Dalla barra si torna indietro: «Salva questo PC» dopo «Annulla», «Inventaria di nuovo questo PC» dopo l'esclusione.
25. Il segnaposto dei campi della pagina è pieno, per il contrasto nel tema chiaro. Nel resto di Polaris resta com'è.
26. Nel menu una linea separa «Inventario tecnico» dalle aree di analisi. Si può togliere senza danno.

## 17. Cosa resta al costruttore

- Il formato preciso dei file JSON e degli endpoint, compreso il salvataggio normale e da amministratore (un file o due).
- I componenti React, seguendo §7.8 e il mockup.
- I punti aperti dell'interfaccia (§7.8).
- Dove nasce l'XML del disegno: nel motore o in Go.
- Come dare l'insieme a `buildNetworkMap`: `Scan` composto o ingresso nuovo.
- L'ordine dei lavori e la suddivisione in passi.

## 18. Controllo dei revisori

Il 12 dicembre tre revisori indipendenti hanno letto la prima versione:

- uno ha cercato le domande che farebbe chi deve costruirlo;
- uno ha controllato ogni riferimento al codice;
- uno ha controllato sulla documentazione Microsoft i permessi delle API.

Esito:

- **Riferimenti al codice.** Ne ha controllati 40.
  - 2 erano sbagliati e sono corretti: la build non converte nulla in CRLF (§7.7); le etichette del diagramma non vengono dalle verifiche (§11).
  - 7 erano imprecisi e sono precisati: `video.ts`, avvio dell'analisi, contratto dei dati, stampanti nel rapporto, MAC, `randomMac`, effetto dei nomi sul tipo.
  - Altri 3 errori corretti: `??` e `?.` nel motore (§5), il vecchio Edge (§7.7), la lettura dei seriali dei dischi (§8.2).
- **Permessi.** Quasi tutto si legge senza amministratore. Il percorso delle cartelle condivise non lo chiede a chi è collegato al PC. Restano da provare con un utente normale: seriali dei dischi, `WmiMonitorID`, `Win32_ServerFeature`.
- **Domande di chi costruisce.** Sono 6, tutte decise qui senza chiedere al tecnico: §16, punti 3, 9, 11, 15, 16 e 17.
