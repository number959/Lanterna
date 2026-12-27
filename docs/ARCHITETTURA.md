# Architettura

Il programma si chiamava LANterna fino alla versione 0.2.0: il repository e il modulo Go (`lanterna/...`) conservano quel
nome, che non compare più all'utente.

```
            ┌──────────────────────────── core/ (TypeScript) ────────────────────────────┐
            │  engine/   motore di analisi puro, senza DOM                                │
            │    types.ts       contratto dati Scan → Analysis                            │
            │    kb/metrics.ts  cos'è, come si legge (soglie), perché conta, limiti      │
            │    kb/actions.ts  catalogo azioni correttive condiviso                      │
            │    kb/assessment.ts  autovalutazione: aree, domande, punteggi               │
            │    analyze.ts     diagnosi, punteggi, piano d'azione                        │
            │    pc.ts          computer: Windows e supporto, dischi, eventi, test        │
            │    crash.ts       file delle schermate blu: codici, driver ricorrenti       │
            │    devices.ts     dispositivi e driver, firma dei driver                    │
            │    boot.ts        avvio, programmi che si chiudono, stabilità               │
            │    maint.ts       aggiornamenti falliti, memoria, file system               │
            │    protect.ts     cifratura, ripristino, backup, account                    │
            │    printing.ts    stampanti e code di stampa                                │
            │    usb.ts         albero USB: porte in errore, velocità                     │
            │    certs.ts       certificati dei servizi interni                           │
            │    survey.ts      mappa del Wi-Fi per stanza                                │
            │    diretta.ts     Wi-Fi in diretta: dalle letture alle parole (non in engine.js)│
            │    speedtest.ts   velocità di Internet (M-Lab ndt7), bufferbloat            │
            │    wifi.ts        canali, spettro, interferenza, AP della rete              │
            │    devicetype.ts  tipo di ogni dispositivo dai segnali, con le ragioni      │
            │    topology.ts    mappa della rete: zone, collegamenti, percorsi, posizioni │
            │    discovery.ts   reti e VLAN scoperte, giudizi, test di segmentazione      │
            │    traffic.ts     il traffico passo passo: pacchetti ricostruiti per scena  │
            │    report.ts      rapporto testuale                                         │
            │    document.ts    documento stampabile: HTML A4 autonomo                    │
            │  guides/  104 guide come dati tipizzati, glossario, ricerca, videoguide     │
            │  demo/     PC e reti dimostrative Casa e Clinica, simulazioni               │
            │  ui/       interfaccia React (animazioni, suoni, grafici SVG, 10 viste)     │
            └───────────────▲───────────────────────────────▲────────────────────────────┘
                            │ stesso bundle                  │ engine.js (IIFE ES2015)
             interfaccia    │                                │
   ┌────────────────────────┴───────────┐     ┌──────────────┴───────────────┐
   │ WebView2 / browser / WebView       │     │ goja (interprete JS in Go)   │
   └────────────────────────▲───────────┘     └──────────────▲───────────────┘
                            │ HTTP /api (127.0.0.1)          │ JSON
   ┌────────────────────────┴───────────────────────────────┴───────────────┐
   │ windows/  agente Go: sonde → Scan (JSON)                                  │
   │   winapi/  wlanapi, IcmpSendEcho, GetAdaptersAddresses, ARP, firewall   │
   │   wlan/ ie/ netsh/  interpretazione byte per byte, collaudata ovunque   │
   │   probe/   DNS, UPnP/SSDP, porte e pannello del router, HTTPS          │
   │   infra/   inventario e verifiche su richiesta, ritmo prudente          │
   │   oui/     produttore dal MAC: elenco pubblico IEEE incorporato         │
   │   netdisc/ rotte verso altre reti, sottoreti di Active Directory        │
   │   l2disc/  annunci dello switch (LLDP, CDP, DTP, STP), solo ascolto     │
   │   snmp/    lettura SNMP v2c/v3 in sola lettura, su richiesta            │
   │   certs/   certificati TLS dei servizi interni, su richiesta            │
   │   survey/  mappa del Wi-Fi: un punto per volta, su richiesta           │
   │   diretta/ Wi-Fi in diretta: una lettura al secondo, solo dati         │
   │   speedtest/ client ndt7 di M-Lab, solo con il consenso                │
   │   crash/   file delle schermate blu (minidump), in sola lettura        │
   │   pcinfo/  dati del computer: API native + uno script PowerShell        │
   │   winevt/  registro eventi di Windows (wevtapi), in sola lettura        │
   │   bench/   test di processore, dischi e RAM, su richiesta               │
   │   pdh/     contatori delle prestazioni di Windows (nomi inglesi)       │
   │   cpuclock/ velocità dei core in tempo reale dai contatori PDH          │
   │   sensors/ monitor dei sensori senza driver: PDH, D3DKMT, batteria     │
   │   space/   cosa occupa spazio: elenco delle cartelle in parallelo       │
   │   defender/ Microsoft Defender: stato, minacce, scansioni a richiesta   │
   │   tools/   cassetta degli attrezzi: inclusi, scaricati, kit, lista bianca │
   │   winps/   avvio di Windows PowerShell senza moduli ereditati           │
   │   collect/ orchestrazione parallela con avanzamento reale               │
   │   server/  API locale + interfaccia incorporata                         │
   └──────────────────────────────────────────────────────────────────────────┘
   Android (guscio Java con l'agente Go come processo) produce lo stesso Scan; la sonda fissa ESP32 (firmware ESP-IDF) lo produrrà.
   Lo schermo Waveshare no: ascolta il Wi-Fi, non fa analisi e non salva niente. Ha un nucleo suo in C (`waveshare/`, WAVESHARE.md),
   con soglie e regole sui canali uguali a quelle del motore: lo controlla `core/test/waveshare.test.ts`.
```

## Principio: le sonde misurano, il nucleo interpreta

Ogni piattaforma produce uno `Scan` (`core/src/engine/types.ts`, rispecchiato in `windows/internal/scan/scan.go`) con **soli dati
grezzi**. Le spiegazioni, le soglie, i punteggi e il piano d'azione stanno solo nel motore TypeScript, così:

- un valore è spiegato allo stesso modo su Windows, Android e sulla sonda ESP32;
- il rapporto da riga di comando dell'exe è identico a quello dell'interfaccia: l'exe esegue lo **stesso** `engine.js` con goja;
- un rapporto JSON salvato su una piattaforma si apre nell'interfaccia di un'altra (pulsante *Importa*).

Ogni campo dello `Scan` è facoltativo: una sonda che non sa misurare qualcosa lo omette e registra il motivo in `errors`; il
motore lo mostra come "non misurato" invece di inventare un giudizio.

## Motore di analisi

- Ogni misura diventa un `Finding` con gravità (`ok`, `info`, `warn`, `crit`, `unknown`), un verdetto contestuale ("-71 dBm: segnale
  debole…") e le azioni che lo risolvono.
- La knowledge base (`kb/metrics.ts`) contiene per ogni metrica la scala di lettura con le stesse soglie usate dal motore:
  l'interfaccia evidenzia la fascia in cui cade il valore misurato.
- Le diagnosi incrociano le misure: latenza alta verso Internet con router reattivo → linea o operatore; anche verso il router →
  problema in casa. Un router che ignora i ping ma risponde su altre porte non è "guasto". Un traceroute con un solo nodo lento non
  è un'anomalia.
- Il piano d'azione unisce le azioni ripetute (es. *Avvicina il dispositivo al router* risolve segnale, perdite e jitter) e le
  ordina per gravità, impatto, numero di problemi risolti e facilità.
- I passi delle azioni (`kb/actions.ts`, `steps.ts`) sono testo semplice oppure strutturati (`ActionStep`): testo per Windows 11,
  variante `win10`, pagina da aprire (`open`, un identificativo della lista bianca o `router-panel`), comando da copiare (`cmd`),
  `admin`, `where` (`router` o `device`) e `only` per i passi di una sola versione; ogni azione può avere `check` ("Come
  verificare"). `windowsMajor` ricava la versione dalla build del rapporto (22000 e oltre: Windows 11), poi dal nome; senza
  versione si mostrano entrambi i percorsi. Nei comandi `{driver}` diventa il driver ricorrente nelle schermate blu
  (`stepVars`/`stepCmd`), solo se è un semplice nome di file `.sys`, altrimenti resta un segnaposto: il comando finisce nel
  Prompt dei comandi di chi lo incolla. L'interfaccia (`ui/plansteps.tsx`) mostra per ogni passo la spunta, il pulsante che apre
  la pagina, il comando con "Copia" e le avvertenze, e per ogni azione i programmi utili (`ACTION_APPS` in `tools.ts`). Le
  spunte restano in `localStorage`, una chiave per PC, rete e azione, con la firma dei passi (`stepsSig`): se una versione
  successiva cambia i passi di un'azione, le spunte vecchie si azzerano invece di finire sul passo sbagliato. Nel rapporto di
  testo il comando sta su una riga sua, intero.
- Il consiglio sui canali stima l'interferenza dallo spettro occupato da ogni rete, pesato per potenza e per il carico dichiarato
  (BSS Load). A 2,4 GHz consiglia solo 1, 6 o 11; a 5 GHz preferisce 36-48, poi i blocchi DFS, per ultimo 149-161 (in Italia/UE
  ammesso solo a bassa potenza). Le altre reti trasmesse dalle stesse radio (ospiti, dispositivi: BSSID che differiscono solo
  nell'ultima cifra o nel primo ottetto) non contano come interferenza.
- **Reti con più access point.** Gli AP della rete collegata si stimano contando le radio per banda (un router dual band conta
  uno); le radio con una protezione di famiglia diversa non sono AP della rete ma un possibile AP gemello, segnalato a parte. Il
  motore controlla AP propri sullo stesso canale che si ricevono entrambi sopra -80 dBm, il PC agganciato a un AP debole quando
  uno della stessa banda è più forte di almeno 10 dB (il giudizio sul segnale allora punta all'AP scelto, non alla copertura) e
  il roaming assistito (802.11k/v/r, uniformità tra AP, Mobility Domain).
- **Reti aziendali.** Un dominio (o un suffisso DNS non domestico con soli DNS interni) cambia i consigli: niente DNS pubblici sul
  PC, ma il DNS interno da potenziare. Sottoreti da /20 in su sono indicate come probabile rete piatta; lo stesso MAC per più
  indirizzi è un avviso se riguarda il router.
- **Infrastruttura.** Inventario, verifiche e autovalutazione entrano nello `Scan` (`infra`) e diventano giudizi di una categoria
  propria, che conta nel punteggio solo quando ci sono dati: segmentazione violata e servizi critici irraggiungibili sono critici;
  ogni area dell'autovalutazione ha un punteggio pesato e porta nel piano le azioni mancanti.
- **Computer** (`pc.ts`). La categoria `pc` pesa nel punteggio quanto il Wi-Fi, così il punteggio descrive PC e rete insieme;
  antivirus e aggiornamenti sono giudizi della categoria `security` ma si mostrano nella sezione Computer. Il supporto di Windows
  si valuta sulla data dell'analisi con un calendario per versione ed edizione (Windows 11 Home/Pro 24 mesi, Enterprise/Education
  36; Windows 10 con ESU; LTSC e Server da verificare), condiviso con la guida che lo riporta. Kernel-Power 41 ed EventLog 6008
  descrivono lo stesso spegnimento e non si sommano; gli errori di disco si collegano al disco del dettaglio (`HarddiskN`) e su
  unità USB valgono come semplice informazione. I test di velocità si confrontano con le soglie del tipo di unità (NVMe, SATA,
  HDD, USB). Un disco con guasto previsto diventa il problema più urgente del titolo e l'azione *copia i dati* sale in cima al
  piano (`URGENT_ACTIONS`). Date in italiano con la preposizione giusta ("dall'11 novembre"), senza `Intl` perché il motore gira
  anche in goja.
- **Documento stampabile** (`document.ts`). `documentParts` produce titolo, CSS e corpo; `renderDocument` li unisce in un HTML
  autonomo (nessuno script, immagine o collegamento esterno) in formato A4. Lo usano l'interfaccia (anteprima, stampa, file HTML)
  e l'exe (`report --html`, attraverso goja: per questo è scritto in ES2015 senza `Intl`). Tutti gli stili stanno sotto `.pdoc`,
  così l'anteprima non tocca il resto della pagina, salvo `@page`. I testi passano da un filtro che toglie indirizzi MAC e IPv4
  pubblici (restano gli indirizzi privati, i resolver 1.1.1.1, 8.8.8.8 e 9.9.9.9 e i numeri di versione); il logo è quello a
  colori, su fondo chiaro.

## Interfaccia

L'identità visiva viene dal marchio STARNET (`brand/`): blu profondo `#022D62` e ciano `#00B9FE`, e la stella a quattro punte. Un solo
disegno per tutta l'applicazione (progetto in `superpowers/specs/2026-12-22-disegno-unico-design.md`): **la stella STARNET resta ferma, come la
stella polare, e ogni pagina è una costellazione di quattro stelle che le gira attorno**. Il logo si usa solo nelle due versioni previste
dalla sua guida (bianco sui fondi scuri, a colori sui chiari), mai con ombre o deformazioni.

React 18 con un piccolo insieme di librerie, ciascuna con un compito preciso (versioni e licenze in `THIRD_PARTY_NOTICES.md`):

| Libreria | A cosa serve |
| --- | --- |
| Motion 13 (`motion/react`, MIT) | le animazioni delle schede: pannelli che si aprono, molle fisiche, `AnimatePresence`, indicatori che scivolano (`layoutId`), tracciamento delle linee SVG (`pathLength`) |
| Lucide (`lucide-react`, ISC) | le poche icone rimaste (frecce, cestino, dispositivi nella mappa e nei diagrammi): si importano solo quelle usate |
| Fontsource (font OFL-1.1) | Inter (testo), Saira con l'asse della larghezza (titoli e numeri grandi in versione estesa, vicina alla scritta STARNET), JetBrains Mono (valori misurati); solo i sottoinsiemi latini, incorporati nell'exe (~270 kB) |

Organizzazione di `core/src/ui/`:

- `cielo/`: la prima schermata di ogni pagina.
  - `luce.ts` disegna puntini di luce con WebGL 2 (senza, la scena non c'è e le righe prendono tutto il posto); `lib.ts` ha i conti sui vettori.
  - `figure.ts`: le tredici costellazioni (dodici pagine: «Computer» o «Telefono» secondo chi ha misurato), con le quattro stelle grandi al primo posto. Le stesse figure sono le icone del menu.
  - `cielo.ts`: la scena. Stella polare, costellazione, salute delle stelle, volo dentro una stella, cielo che gira cambiando pagina, raggio della
    nuova analisi. `corpi.ts`: i corpi di luce (una stella sana, una gonfia). `disegni.ts`: che cosa si vede dentro ogni stella, meno di 6.000
    puntini ciascuno.
  - `stelle.ts` e `stelle-altre.ts`: dal rapporto e dai giudizi del motore alle quattro stelle di ogni pagina (`quadro`). Solo conti, senza DOM.
    Lo stato di una stella è sempre quello del motore, il peggiore dei suoi giudizi; quello che non è misurato resta spento con il motivo.
    `frasi.ts` dà a ogni identificativo del motore la sua stella e le parole semplici: una prova fallisce se ne manca uno.
  - `palco.tsx` mette la scena nella pagina e la ferma quando non si vede, durante i test del processore e del disco, con la grafica leggera e con
    il movimento ridotto. `pagina.tsx` scrive frase, righe e comandi; `menu.tsx`, `tempo.tsx` (la striscia del tempo), `scala.tsx` (le soglie),
    `segno.tsx` (la forma di ogni giudizio).
  - `fogli.tsx`: quali schede stanno in quale stella. Ogni scheda è nominata una volta sola; i percorsi scritti nelle guide e nei programmi
    si controllano contro questo elenco.
- `storico.ts`: a ogni analisi manda all'agente i giudizi delle quattro stelle di sette pagine e riceve la storia di questo PC
  (`POST /api/storico`): solo giudizi, numeri con la loro unità e una lista chiusa di parole.
- `brand.tsx` e `brand-paths.ts`: il marchio disegnato con i tracciati originali (generati da `scripts/brand.mjs` a partire dagli SVG
  ufficiali, mai ricopiati a mano), senza animazioni.

- `videoguide.tsx` e `narrazione.ts`: il lettore delle videoguide. La narrazione è registrata, una registrazione Ogg Opus per
  frase in `guides/narrazione/` con l'indice `guides/narrazione.ts` (dal testo della frase al file e alla durata), generati
  una volta da `scripts/narrazione` con una voce sintetica: il lettore suona la registrazione della frase corrente con un solo
  elemento audio, a fine frase aspetta 350 ms e passa alla successiva, e se un file non si carica prosegue a tempo con i
  sottotitoli. In alternativa legge con una voce italiana di Windows (sintesi vocale del sistema, solo voci installate).
  Suona una videoguida alla volta (quella che parte ferma l'altra); una pausa data da fuori, per esempio dal tasto
  multimediale della tastiera, ferma anche la guida, e la ripresa dallo stesso tasto la fa ripartire. Un test tiene allineati frasi, indice e file (il nome di ogni file si
  ricalcola dal testo della frase); l'agente consegna i file come `audio/ogg`.

- `motion.ts`: il linguaggio del movimento in un solo posto. Curva di uscita lunga per ciò che entra, curva simmetrica e breve per
  ciò che esce, tre molle (`snappy` per pressioni e indicatori, `smooth` per pannelli e layout, `gentle` per numeri e grafici).
  Tempi: 150-200 ms le microinterazioni, 300-450 ms le transizioni, 600-1200 ms i dati.
- `styles.css` e `cielo/cielo.css`: token di colore per i due temi; nessun framework CSS. Niente riquadri né ombre: separano lo spazio, una linea
  sottile e la grandezza delle parole. Nel tema chiaro la scena è la stessa con i colori rovesciati, come una carta stellare stampata.
- `theme.ts`: tema automatico, scuro o chiaro (classi `dark`/`light` su `<html>`); il cambio usa le View
  Transitions con un cerchio che si apre dal pulsante.
- `fx.ts`: grafica leggera. Misura la mediana del tempo tra i fotogrammi nei primi secondi; se supera 26 ms (meno di ~38 fps) il cielo
  resta fermo e si ridisegna solo quando cambia qualcosa, e spariscono le animazioni pesanti e la rivelazione circolare del tema. La scelta
  manuale, in «Altro», vince sulla misura ed è ricordata.
- `charts.tsx`: grafici SVG disegnati alla larghezza reale del contenitore (1 unità = 1 pixel, testi mai deformati), curve monotone
  che non inventano picchi; il monitor scorre in modo continuo invece che a scatti.
- `guides.tsx` e `diagrams.tsx`: la Guida e i diagrammi SVG animati all'ingresso nella vista, fermi con "riduci movimento". `Domande` è la ricerca in
  cima alla pagina (`guides/cerca.ts`): i risultati prendono il posto delle quattro strade. `Tappe` sono gli articoli di una strada, dentro la sua stella
  (`guides/percorsi.ts`, `quadroGuida`). `Capitoli` è l'elenco lungo la Via Lattea, `Reader` il lettore: un articolo è letto quando si arriva in fondo
  (`polaris.guide.read`). `g:<guida>@<strada>` apre un articolo dentro una strada: precedente e successiva sono i suoi.
- `certs.tsx`: "Servizi con connessione cifrata" nell'Infrastruttura. I servizi si ricordano per rete (gateway); il controllo in
  corso e l'ultimo errore vivono a livello di modulo. Il risultato entra nel rapporto in `infra.certs` solo se il rapporto
  mostrato è ancora quello della stessa rete e della stessa origine (`addCerts` con `sameCertTarget`, come per lo spazio).
  Giudizi e soglie in `engine/certs.ts`; nella demo `simulatedCerts` produce esiti coerenti con l'analisi.
- `crashes.tsx`: "File delle schermate blu" nel Computer. Mostra i minidump dal più recente con codice, significato, parametri e
  driver indicato (sempre con il metodo, mai come certezza), le impostazioni dei dump e, senza amministratore, codice e
  parametri dell'evento 1001. "Rileggi i file" chiede una lettura nuova (`GET /api/crashes`), che entra nel rapporto in
  `pc.crashes` solo se il rapporto mostrato è ancora quello dello stesso PC e della stessa analisi (`addCrashes` con
  `sameCrashTarget`). Giudizi in `engine/crash.ts`: il conteggio delle schermate blu resta in `pc.events.bsod` (il maggiore tra
  eventi 1001 e minidump nel periodo, mai la somma); i giudizi nuovi riguardano driver e codici ricorrenti, impostazioni e
  accesso ai file.
- `devices.tsx`, `stability.tsx`, `maint.tsx`, `protect.tsx` (dalla 0.12.0): Gestione dispositivi e driver, avvio e affidabilità,
  aggiornamenti e controlli di Windows, protezione dei dati e degli accessi, stampanti. Solo presentazione: i dati arrivano
  dall'analisi (`pc.devices`, `pc.boot`, `pc.apps`, `pc.reliability`, `pc.updates`, `pc.memDiag`, `pc.fsChecks`, `pc.encryption`,
  `pc.backup`, `pc.accounts`, `pc.access`, `pc.printing`), i giudizi da `engine/devices.ts`, `boot.ts`, `maint.ts`, `protect.ts` e
  `printing.ts`. Nell'agente: SetupAPI e Configuration Manager per i dispositivi, `NtQuerySystemInformation` per l'integrità del
  codice, il registro eventi con `wevtapi` (`internal/winevt`), uno script PowerShell per Monitoraggio affidabilità, Windows
  Update, BitLocker, punti di ripristino e backup, `NetUserEnum` e `NetLocalGroupGetMembers` per gli account (solo RID e flag),
  `winspool` per le stampanti, Gestione servizi con i soli diritti di lettura. Le strutture con puntatori passate a Windows
  stanno in memoria allineata (un `[]byte` sullo stack di Go è allineato a 1: in CI ha fatto fallire `QueryServiceConfigW`).
- `ramtest.tsx`: "Test della RAM con Windows acceso". Lo stato vive a livello di modulo (il test continua cambiando pagina);
  `POST /api/bench` con `kind: "ram"` e conferma. Nell'agente (`internal/bench/ram*.go`) la memoria arriva da `VirtualAlloc`,
  fuori dal garbage collector, ed è bloccata in RAM con `VirtualLock` a blocchi da 64 MB dopo aver alzato il working set
  minimo; le prove girano su tutti i processori e il test si ferma se la memoria libera di Windows scende sotto 192 MB.
- `usb.tsx`: "Dispositivi USB", l'albero come liste annidate. Nell'agente (`internal/pcinfo/usb*.go`) controller e hub radice
  si trovano con le interfacce dei dispositivi e i genitori di Configuration Manager; ogni hub si apre senza diritti di
  lettura o scrittura e risponde alle richieste `IOCTL_USB_GET_*` (stato e velocità della porta, protocolli, porta compagna,
  chiave del driver per collegare il dispositivo di Gestione dispositivi). Le strutture di `usbioctl.h` sono impacchettate a
  1 byte e si leggono campo per campo; nessuna richiesta arriva ai dispositivi, nessun numero di serie esce dall'agente.
- `wifimap.tsx`: "Mappa del Wi-Fi per stanza" nella sezione Wi-Fi. La misura in corso vive a livello di modulo; il risultato
  entra in `wifi.survey` solo se il rapporto mostrato è dello stesso PC, dello stesso gateway e della stessa rete Wi-Fi (SSID),
  e se la misura è stata fatta su quella rete (`addSurvey`, `surveyRefusal`). Con l'agente la mappa resta in `localStorage`
  per PC, gateway e rete; negli export JSON i BSSID della rete diventano "AP A", "AP B" (`surveyForExport`). Giudizi in
  `engine/survey.ts`, uno per stanza (`wifi.room.<stanza>`), con il punto peggiore della stanza.
- `diretta.ts` e `cielo/stelle-vive.ts`: "Il Wi-Fi in diretta". Con la pagina Wi-Fi aperta l'interfaccia chiede le letture una volta al
  secondo e le tiene in memoria (300, cinque minuti): mai nello `Scan`, in `/api/scan`, nei rapporti, in `storico.json` o in
  `localStorage`. L'agente (`internal/diretta`) dà solo i dati grezzi del secondo; `engine/diretta.ts` ne fa valori, quattro risposte e
  una frase, con le finestre di 15 secondi, i gradini del sopralluogo e dell'analisi, e la regola che una causa si nomina solo se si è
  misurata. Sono funzioni pure: `momento(letture, reti, cercato, prima)` dà il secondo da mostrare, e la striscia del tempo li scorre. La
  lettura si ferma 15 secondi dopo l'ultima richiesta, dopo un'ora o dopo cinque errori di fila, e quando parte un lavoro che
  falserebbe (analisi, test del PC, test di Internet, stanza, inventario): quando finisce la pagina la riaccende. Se in quel momento la
  scheda cerca le reti, analisi, stanza e test di Internet aspettano che abbia finito (`lasciaLaScheda`, al massimo 6 secondi). Nella dimostrazione
  `demo/diretta.ts` fa da agente, con letture simulate e dette tali. La scena sta in `cielo.ts` (`Aria`: bande, perle, attesa).
- `speedtest.tsx`: "Velocità di Internet" nella sezione Internet. Prima di ogni test reale una finestra modale di consenso
  (fuoco intrappolato, Esc chiude, casella da spuntare ogni volta); il testo coincide con quello dell'agente (verificato da un
  test). Durante il test fasi, Mbit/s e latenza dal vivo; alla fine download, upload, latenza a riposo e sotto carico,
  bufferbloat (icona e testo), server, avvertenze. Il risultato entra in `internet.speed` solo per lo stesso PC e la stessa
  rete (`addSpeed`, `sameSpeedTarget`) e, riaprendo la pagina, solo se il test è successivo all'analisi mostrata
  (`speedFitsScan`). Nella demo il test è simulato, senza rete e senza consenso, e dichiarato.
- `infra.tsx`: la sezione Infrastruttura. L'inventario vive a livello di modulo, quindi prosegue anche cambiando pagina; senza
  agente (demo) inventario e verifiche sono simulati da `demo/simulate.ts` e dichiarati come tali; con un rapporto importato si
  consultano solo i risultati salvati.
- `anim.tsx`: il caricamento (`Caricamento`, una stellina che si accende) e i segnaposto con riflesso (`Skeleton`), sotto
  `prefers-reduced-motion: no-preference`.
- `audio/`: la musica dell'apertura (`inizio`, `attesa`, `finale`) e i suoni (`suoni`), quattro file Ogg Opus da 1,3 MB in tutto, ricavati da
  «Artemis» di Scott Buckley (CC BY 4.0). Li scrive `scripts/musica/genera.py` insieme a `indice.ts`, che dice dove sta ogni suono; `file.ts` li
  prende dall'agente e li decodifica.
  `suoni.ts`: di quali pezzi è fatto ogni suono dell'interfaccia. `sound.ts`: quando suona. Stato fuori da React
  (`useSyncExternalStore`) così che messaggi e monitor possano suonare; preferenza in `localStorage` e in un cookie, che vale anche
  la volta in cui la porta della finestra è occupata e Polaris ne prende un'altra. In un browser il contesto audio si sblocca al
  primo clic o tasto e finché è sospeso i suoni si saltano invece di accumularsi; nella finestra parte da subito
  (`--autoplay-policy=no-user-gesture-required`, dato a WebView2 con `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` in `gui_windows.go`). Da amministratore
  WebView2 non legge quella variabile: la musica aspetta il primo clic, e la finestra ha una cartella di dati sua (`Finestra amministratore`), perché due
  finestre con argomenti diversi non possono stare sulla stessa.
- `apertura/`: il film dell'avvio: i componenti del PC, piccole stelle che girano tra loro e formano la stella di Polaris. `regia.ts` dice dove sta
  ognuno a ogni secondo. `danza.ts` lo disegna, ed è un `Cielo`: la polvere della stella della Panoramica sta nelle scie dei componenti finché non si
  uniscono, così l'ultimo fotogramma è già la pagina. `colonna.ts` dice quale brano suona in quel momento, da che punto, e quanto è piena l'attesa; `musica.ts` fa partire i brani tutti sullo stesso orologio, quello dell'audio, li rimette in riga se il film scivola di oltre un
  decimo di secondo, apre il filtro dell'attesa a ogni componente misurato e li lega all'interruttore dei suoni, alle pause e a «Salta».
  Alla fine la stella del film scende sulla stella della Panoramica (`cielo.posto()`), e il cielo si scopre.
- `document.tsx`: anteprima del documento in un dialogo; "Stampa o salva PDF" aggiunge a `<html>` la classe `pdoc-printing`, che
  in stampa nasconde tutto tranne il documento.
- `clock.tsx`: velocità dei core in tempo reale nella scheda tecnica. Una lettura al secondo solo mentre il riquadro è montato e la
  pagina visibile; pausa; dopo un errore le letture si fermano fino a Riprova; nella demo valori simulati e dichiarati.
- `space.tsx`: "Cosa occupa spazio". L'analisi in corso vive fuori da React (come i test di velocità) e continua cambiando
  sezione; all'apertura si riprende quella avviata da un'altra finestra. Il risultato entra nel rapporto in `pc.space` (uno per
  unità, il più recente). Barra dell'unità (file letti, non attribuito, libero), mappa a riquadri a due livelli con la
  disposizione "squarified" di Bruls, Huizing e van Wijk (`treemap.ts`, funzione pura provata in `test/space.test.ts`): area
  proporzionale allo spazio, 2 px tra i riquadri, un solo colore a due intensità, tratteggio per le voci riassunte; una cartella
  che ha quasi tutto in una sottocartella mostra al secondo livello il contenuto di quella. Il contenitore misurato resta lo
  stesso e cambia solo lo strato interno, così la larghezza non si perde scendendo di livello. Suggerimento al passaggio o al
  fuoco; la tabella sotto è l'alternativa accessibile con tutti i valori. Schede per file più grandi, tipi di file e cartelle
  note (catalogo `SPACE_HINTS` in `engine/space.ts`, con il rischio: si libera con Windows, da rivedere, da impostazione, non
  toccare). "Apri" e "Mostra" passano all'agente solo l'unità e il numero dell'elemento. Nella demo `demo/space.ts` produce
  analisi plausibili e deterministiche per i due PC, già con i percorsi ripuliti.
- `sensors.tsx`: monitor dei sensori come HWiNFO. Una lettura al secondo mentre la sezione Computer è montata e la pagina
  visibile; per ogni sensore attuale, minimo, massimo, media e gli ultimi 120 secondi per il grafico; registro delle letture fino
  a un'ora per il CSV (punto e virgola, virgola decimale, marca UTF-8). La sessione resta in memoria cambiando sezione, separata
  per sorgente (agente o demo). Avvisi con isteresi: una temperatura sopra l'attenzione o un sensore in allarme, ripetuti solo
  dopo un rientro con margine (2 °C, 3 punti o il 15 % della soglia); prima gli allarmi, al massimo due per lettura, e quelli non
  mostrati arrivano alla lettura dopo. Le pause compaiono nei grafici come interruzioni; una lettura con la stessa ora della
  precedente si scarta. Nella demo letture simulate e coerenti con i due PC (il portatile si scalda e
  limita il processore; la grafica integrata non ha telemetria). Le funzioni pure sono provate in `test/sensors.test.ts`.
- `toolbox.tsx`: stato della cassetta condiviso a livello di modulo (una richiesta alla volta, rilettura ogni 400 ms durante un
  download anche cambiando sezione), conferma prima di scaricare, avanzamento, pannello del kit con coda ed esito.
- `monitor.ts`: la sessione del monitor appartiene all'App e continua fra le pagine; quattro linee (router, operatore, DNS, sito),
  dove `null` è una risposta persa e un valore assente una linea che non si sa misurare. Riepilogo dell'intera sessione (mediana e
  scarto, media, 95° percentile, massimo con l'ora, perdite, interruzioni di almeno tre risposte consecutive, picchi oltre 2,5
  volte il valore tipico); le quattro stelle le scrive `quadroMonitor` in `cielo/stelle-altre.ts`.
  CSV per i fogli di calcolo italiani (`;` e virgola decimale). Tre misure perse di fila suonano un richiamo, il ritorno della
  connessione un segnale di via libera. Il battito di ogni secondo viene da un Worker (`battito.ts`): a finestra nascosta i timer della
  pagina rallentano fino a uno al minuto, i suoi no.
- `isoprims.tsx`, `isoart.tsx`, `isoart-net.tsx`, `isoart-home.tsx` (dalla 0.13.0): i dispositivi in prospettiva isometrica (30°),
  uno per tipo, disegnati a linee nel colore corrente con tre toni per le facce, appoggiati sul punto a terra del nodo
  (`IsoDevice`, `isoTop` per l'altezza). Li usano la mappa e il traffico passo passo.
- `netmap.tsx` e `netmap-iso.ts`: la mappa della rete. La disposizione del motore (`engine/topology.ts`) si proietta sul piano a
  30° (`spaceMap`, `buildScene`): le zone diventano piattaforme con il titolo in un punto libero, i percorsi seguono gli assi della
  griglia, il percorso scelto ha due corsie (andata e ritorno) con le frecce e il pacchetto con l'etichetta. All'apertura la
  telecamera parte vicina a questo PC e si allontana mentre zone e dispositivi entrano in ordine di distanza; la telecamera scrive
  la trasformazione direttamente nel gruppo SVG dentro `requestAnimationFrame`, senza far ridisegnare React. Con "riduci
  movimento" niente entra, niente scorre e lo zoom è immediato. Le funzioni pure (proiezione, titoli, corsie, inquadrature,
  entrata) sono provate in `test/netmap-iso.test.ts`.
- `traffic.tsx` e `trafficlayout.ts`: il traffico passo passo. Le scene vengono da `engine/traffic.ts`; la vista della rete mette i
  nodi su una griglia isometrica (`isoScene`: strada principale a zig-zag, servizi in colonna con una dorsale comune, schermo
  stretto dall'alto in basso) e li mostra quando il primo pacchetto va verso di loro (`revealed`); una telecamera con zoom
  logaritmico (`sceneCamera`, `lerpCamera`) inquadra quelli già comparsi con le etichette intere. Le etichette si accorciano solo
  se toccherebbero altro, mai negli indirizzi (`frameScene`); prove in `test/traffic.test.ts`.
- Autovalutazione e destinazioni delle verifiche restano in `localStorage`, separate per contesto (rete, demo); l'App le unisce
  allo `Scan` prima dell'analisi e delle esportazioni. Il MAC del router di ogni rete è ricordato per segnalare un cambio, e distingue
  una rete dall'altra (`reteDi`) nelle destinazioni, nei servizi, nelle spunte dei passi e, fuori da un dominio, nell'autovalutazione:
  il portatile del tecnico non deve portare da un cliente all'altro quello che ha segnato.
- `localStorage` è diviso per porta: la finestra usa sempre la stessa (`portaFinestra` in `cmd/lanterna/main.go`: 28737, 28738 da
  amministratore, che ha anche una cartella di dati sua). Se è occupata, per esempio da un'altra finestra di Polaris, ne prende una
  libera, e quella volta la pagina parte senza le preferenze salvate. La pagina si serve con `Cache-Control: no-cache`.

Accessibilità: navigazione completa da tastiera (scorciatoie `1`…`9` e `/`, ignorate mentre si scrive; frecce nei selettori a
segmenti e nei gruppi di risposte; collegamento "Vai al contenuto"), ruoli e stati ARIA su schede espandibili, interruttori e caselle, tabelle scorrevoli
raggiungibili con Tab, contrasto WCAG 2.1 AA in entrambi i temi, `prefers-reduced-motion` e `prefers-reduced-transparency`
rispettati. Le scelte sono state verificate con axe-core: [VERIFICHE.md](VERIFICHE.md).

## Agente Windows

| Misura | Come | Note |
| --- | --- | --- |
| Wi-Fi | `WlanGetNetworkBssList` + decodifica degli IE 802.11 (RSN, WPA, WPS, HT/VHT/HE/EHT Operation, BSS Load, Country) | dBm reali e larghezza effettiva; riserva `netsh wlan show interfaces` (it/en, tollerante alla code page) |
| Schede | `GetAdaptersAddresses` | ordinate come le sceglie Windows; gateway IPv4 anche dove `INCLUDE_GATEWAYS` è supportato solo con `AF_INET` |
| Ping, traceroute, MTU | `IcmpSendEcho` | nessun privilegio richiesto; traceroute con sonde scaglionate in parallelo; MTU con bit DF e ricerca binaria; riserva TCP se l'ICMP è filtrato |
| Dispositivi | `GetIpNetTable` | esclusi broadcast e multicast |
| Firewall | PowerShell `Get-NetFirewallProfile -PolicyStore ActiveStore` + `Get-NetConnectionProfile` | riserva sul registro (criteri inclusi) |
| DNS | richieste UDP costruite a mano, mediana su 5 nomi | NXDOMAIN conta come risposta |
| UPnP | SSDP + descrizione XML + `GetExternalIPAddress` | si contattano solo URL http della LAN privata |
| Router | connessione TCP alle porte di gestione comuni del **solo gateway**; intestazione e titolo del pannello | nessuna autenticazione |
| Roaming | IE 54 (Mobility Domain e FT su DS), 70 (RM Enabled Capabilities, Neighbor Report) e 127 (Extended Capabilities, BSS Transition); AKM FT | per ogni rete visibile, dagli stessi beacon |
| Dominio e DHCP | `GetComputerNameExW(ComputerNameDnsDomain)`; suffisso DNS e `Dhcpv4Server` da `GetAdaptersAddresses` | il server DHCP solo se la struttura restituita lo contiene |
| Inventario (su richiesta) | `IcmpSendEcho` a ogni indirizzo della sottorete (circa 30 al secondo, 8 in parallelo), poi `GetIpNetTable`, DNS inverso e richiesta NetBIOS *node status* (UDP 137) ai soli dispositivi trovati; durante il ping una domanda mDNS (224.0.0.251) e una ricerca SSDP (239.255.255.250) dalla scheda esaminata, con TTL, ruoli NetBIOS e produttore dal MAC (`internal/oui`, elenco IEEE incorporato) | solo reti private; oltre /22 solo il blocco /24 del PC; interruzione dopo 4 minuti; dei servizi mDNS solo i tipi, mai nomi di istanze o di host; un'altra sottorete si esamina solo con ping, DNS inverso e NetBIOS |
| Rotte | `GetIpForwardTable2` | solo reti private diverse da quella del PC, con l'origine (DHCP, statica, rete collegata) |
| Annunci dello switch (su richiesta) | cattura con il modulo NetEventPacketCapture di Windows (`New-NetEventSession`, filtro sui soli indirizzi di destinazione di LLDP, CDP/DTP/VTP e PVST+), lettura degli eventi della cattura e decodifica in Go (`internal/l2disc`) | solo da amministratore e sulle schede cablate; Polaris non trasmette nulla; la sessione e i file temporanei si eliminano sempre, anche dopo un'interruzione; descrizioni delle porte, alias e numeri di serie non si esportano |
| Active Directory (su richiesta) | PowerShell con ADSI: oggetti `subnet` sotto `CN=Subnets,CN=Sites` della partizione di configurazione | solo per i PC in un dominio; nessuna descrizione degli oggetti |
| SNMP (su richiesta) | gosnmp v1.47.0, SNMPv2c o v3 (USM): GET e GETBULK su SNMPv2-MIB, IF-MIB, IP-MIB, BRIDGE-MIB, Q-BRIDGE-MIB, CISCO-VTP-MIB e LLDP-MIB | una richiesta alla volta, almeno 50 ms tra una risposta e la successiva, al massimo un minuto; solo indirizzi IPv4 privati; niente sysContact, sysLocation, ifAlias e descrizioni LLDP; chiavi derivate dalle password azzerate dopo la lettura |
| Verifiche (su richiesta) | connessione TCP alla porta indicata (aperta, chiusa con rifiuto, filtrata) o due ping; nomi risolti prima, preferendo IPv4 | solo destinazioni private, al massimo 64, 4 alla volta |
| Certificati (su richiesta) | `crypto/tls` di Go con `InsecureSkipVerify` e `VerifyConnection` per leggere la catena senza rifiutarla; seconda negoziazione limitata a TLS 1.0/1.1 (`tls.InsecureCipherSuites`) per sapere se il servizio li accetta ancora; con TLS 1.3 la richiesta di un certificato client si vede da una lettura di un secondo dopo la negoziazione; SMTP con `EHLO` (l'indirizzo IP del PC, mai il nome) e `STARTTLS` sulle porte 25 e 587. Attendibilità con `CertGetCertificateChain` (archivio dell'utente, intermedi della catena in un archivio in memoria, uso `serverAuth`, `CACHE_ONLY_URL_RETRIEVAL`, `DISABLE_AUTH_ROOT_AUTO_UPDATE`: niente download) e stato tradotto in attendibile, radice non riconosciuta, catena incompleta, firma non valida, uso non previsto, revocato o non attendibile per scelta; scadenza calcolata dalle date | solo indirizzi privati, loopback e link-local: un nome deve portare solo a indirizzi privati e si provano, prima gli IPv4, finché uno risponde; al massimo 20 servizi, 4 alla volta, 3 s per collegarsi e 6 s per la negoziazione; si chiude subito, senza inviare dati (per la posta solo `EHLO` e `STARTTLS`) |
| Computer: sistema | `RtlGetVersion`, registro (`CurrentVersion`, `CentralProcessor`, `HiberbootEnabled`, chiavi dei riavvii in sospeso), `GetTickCount64`, `GlobalMemoryStatusEx`, `GetSystemPowerStatus`, `PowerGetActiveScheme` | Windows 11 riconosciuto dalla build (il registro dice ancora "Windows 10") |
| Computer: volumi | `GetLogicalDriveStrings`, `GetDriveType`, `GetDiskFreeSpaceEx`, `GetVolumeInformation` | solo dischi locali e rimovibili: niente unità di rete o CD |
| Computer: avvio e processi | chiavi `Run` (utente, computer, 32 bit), cartelle di esecuzione automatica, `StartupApproved`; Toolhelp32 + `GetProcessTimes` + `K32GetProcessMemoryInfo` su 1,5 s a fine analisi | cartella dell'utente sostituita da `%USERPROFILE%`; processi raggruppati per nome |
| Mappa del Wi-Fi (su richiesta) | un handle `WlanOpenHandle` per tutta la misura; ogni secondo `WlanQueryInterface` con `wlan_intf_opcode_current_connection` (BSSID, qualità, velocità radio, PHY), `channel_number` e `rssi` (0x10000102, dBm); se la scheda non dà i dBm si stimano dalla qualità (0-100 → da -100 a -50 dBm, come documenta Microsoft) e lo si dichiara. In parallelo un ping al gateway IPv4 della scheda Wi-Fi (`GetAdaptersAddresses`, stesso GUID) ogni 200 ms, 32 byte, 1 s di attesa, con `IcmpSendEcho2Ex` che parte dall'indirizzo della scheda: con cavo e Wi-Fi nella stessa rete Windows sceglierebbe il cavo. Alla fine un solo `WlanScan`, 4 s di attesa e `WlanGetNetworkBssList` con l'ora dell'ultimo ascolto di ogni voce (`ullHostTimestamp`) | sola lettura: nessuna impostazione della scheda cambiata. Ping solo a un gateway privato o link-local. Scostamenti di `WLAN_BSS_ENTRY` (tempo a 80, frequenza a 92, dimensione 360) e valori degli opcode confrontati con gli header mingw-w64 su amd64, arm64 e 386. Statistiche: mediana, 10° percentile (rango più vicino), escursione, perdite, mediana e 95° percentile dei tempi, jitter (RFC 5481); voci della scansione sentite più di 10 s prima scartate; dei vicini solo conteggi, canali e dBm. Non si sovrappone ad analisi, inventario, test della CPU o del disco e test di velocità di Internet |
| Wi-Fi in diretta (con la pagina aperta) | un handle `WlanOpenHandle` per tutta la lettura, anche con il PC scollegato. Ogni secondo le stesse domande della mappa, più `wlan_intf_opcode_statistics` (0x10000101): `WLAN_STATISTICS` letta byte per byte, `ullTransmittedFrameCount` e `ullRetryCount` sommati sulle radio (`PhyCounters` dal byte 224, 144 byte l'una). Le disconnessioni da `WlanRegisterNotification` (fonte ACM, codice 21): servono solo a contarle, il motivo Windows non lo dà. Ping come nella mappa, dall'indirizzo della scheda al suo gateway, a raffiche di cinque; gateway e indirizzo si rileggono quando il PC si collega e ogni 5 letture. `WlanScan` all'avvio, ogni 60 letture o su richiesta; `WlanGetNetworkBssList` dopo ogni ricerca, ogni 5 letture e appena cambia l'access point | sola lettura. Ping solo a un gateway privato o link-local. I contatori li tiene il driver: se non si muovono il valore resta non misurato. Scostamenti confrontati con la documentazione Microsoft, mai provati su una scheda vera |
| Velocità di Internet (su richiesta, con consenso) | client ndt7 scritto dalla specifica pubblica di M-Lab con `gorilla/websocket`: Locate v2 (`locate.measurementlab.net`, fino a 4 server provati in ordine, token rinnovati dopo 55 s), WebSocket `wss` con il sottoprotocollo `net.measurementlab.ndt.v7`, download di 10 s con `early_exit=250`, upload di 10 s con un tetto di 250 MB; `client_name` e `client_version` nell'indirizzo, `User-Agent` `starnet-polaris/<versione>`. Latenza a riposo per 5 s, poi sonde ICMP verso 1.1.1.1 (TCP se l'ICMP non risponde) anche durante i trasferimenti; una sonda persa sotto carico vale quanto l'attesa (1 s) e il valore diventa "almeno". Upload dai contatori TCP del server (`TCPInfo.BytesReceived` ed `ElapsedTime`), altrimenti dal conteggio del PC | proxy di sistema come per i download (407 spiegato, NTLM e PAC non gestiti); dell'esito di M-Lab non si leggono IP, porta e UUID del test. Limiti condivisi da interfaccia e riga di comando: un test ogni 2 minuti e 10 al giorno, salvati in `%LOCALAPPDATA%\STARNET Polaris\limiti-test-velocita.json` con il solo giorno, il numero di test e l'ora dell'ultimo (scrittura atomica; se il file non si legge o non si scrive valgono in memoria); un test che non ha raggiunto M-Lab non conta. Non è un blocco tra processi: due avvii nello stesso istante possono passare entrambi Non si sovrappone ad analisi, test della CPU o del disco e misura del Wi-Fi |
| Computer: dischi, eventi, sicurezza | un solo script PowerShell nascosto (vedi sotto) con uscita JSON: `Get-PhysicalDisk`, `Get-Partition`, `Get-StorageReliabilityCounter` (da amministratore), classi batteria di `root/wmi`, `Get-WinEvent` (livelli 1-3, 30 giorni, 14 codici), `root/SecurityCenter2` con riserva `Get-MpComputerStatus`, `Get-HotFix`, `Win32_Processor`, `Win32_VideoController` | ogni sezione protetta da `try`; timeout di 40 s; niente numeri di serie |
| Computer: SMART (da amministratore) | apertura del disco fisico in sola lettura, in parallelo allo script; `IOCTL_STORAGE_QUERY_PROPERTY` per il tipo di bus e, sugli NVMe, per il registro di salute (log 02h); sui SATA `IOCTL_ATA_PASS_THROUGH` (comandi SMART READ DATA e READ THRESHOLDS) con riserva `SMART_RCV_DRIVE_DATA` | stato Buono/Attenzione/Critico con le regole di CrystalDiskInfo: attributo guasto se l'attuale scende alla soglia; 05, C5, C6 e BB non nulli danno "Attenzione"; bit di avviso critico NVMe |
| Computer: file delle schermate blu | chiave `CrashControl` del registro in sola lettura (tipo di dump, cartella e file con le variabili espanse, riavvio, sovrascrittura, registrazione nell'evento); elenco dei `.dmp` della cartella dei minidump (i 50 più recenti) e intestazione di `MEMORY.DMP`, aperti in sola lettura con condivisione completa. Intestazione `DUMP_HEADER64` (firme `PAGE` e `DU64`, 0x2000 byte: codice a 0x38, parametri da 0x40, tipo a 0xF98, ora a 0xFA8) o a 32 bit (`DUMP`); per i minidump a 64 bit la sezione triage a 0x2000 con i driver caricati (voci da 0x90 byte, nomi UTF-16 dal pool di stringhe), i driver scaricati e lo stack salvato. Driver indicato: il parametro con l'indirizzo che Microsoft documenta per il codice (0xA e 0xD1: P4; 0x1E, 0x7E, 0x8E, 0x3B e varianti: P2; 0x50: P3), altrimenti il primo indirizzo dello stack in un modulo fuori dal nucleo (kernel, HAL, PSHED); niente per 0x124 e per gli arresti provocati di proposito | layout da documentazione pubblica e fonti aperte, nessun binario proprietario esaminato; ogni lettura controllata nei limiti (al massimo 64 MiB, 2048 driver, 1 MiB di stringhe, 64 KiB di stack), con un'incoerenza restano i soli dati dell'intestazione e il motivo; dump a 32 bit, kernel e completi: solo intestazione. Senza amministratore la cartella di solito non si legge: `needsAdmin`, mai un errore dell'analisi. Durante l'analisi 10 s più 3 di tolleranza, poi il risultato parziale. Nomi dei driver e dei file senza percorsi, nomi utente tolti dalle impostazioni; date dei driver mai mostrate |
| Computer: scheda tecnica | `GetLogicalProcessorInformationEx` (core per classe di efficienza, cache per livello e tipo), istruzioni lette con CPUID, `GetFirmwareType`, Secure Boot dal registro, memoria video dal registro (`qwMemorySize`); nello script `Win32_ComputerSystem`, `Win32_BaseBoard`, `Win32_BIOS`, `Win32_PhysicalMemory`, `Win32_PhysicalMemoryArray`, TPM da `Win32_PnPEntity` | sola lettura; niente numeri di serie |
| Microsoft Defender | `Get-MpComputerStatus`, `Get-MpThreat` e `Get-MpThreatDetection` nello script; su richiesta `MpCmdRun.exe -Scan -ScanType 1\|2`, `-SignatureUpdate`, `-Scan -Cancel`, poi nuova lettura di stato e minacce | delle minacce solo nome, gravità, stato e date: niente percorsi dei file né nomi utente; non si sovrappone ai test di velocità |
| Controllo virus (su richiesta) | `MpCmdRun.exe -Scan -ScanType 3 -File <percorso> -DisableRemediation`: Defender guarda anche gli archivi e le cartelle escluse, elenca le minacce nell'uscita e non tocca i file. L'uscita è in Latin-1 con `?` al posto degli altri caratteri: i nomi veri si ritrovano leggendo le cartelle. Il codice 2 vale sia per «trovate» sia per «non riuscita»: decide la riga `hr = 0x…`. Prima si prepara: `-SignatureUpdate` (5 minuti al massimo, 30 secondi se manca Internet; se Windows sta già aggiornando, `0x80070652`, riprova ogni 10 secondi) e intanto una richiesta a `wdcp.microsoft.com` (se non risponde, anche ai due indirizzi `generate_204`, per sapere se Internet c'è); poi `MAPSReporting` (protezione cloud) e lo stato di Defender, com'è dopo l'aggiornamento. Il servizio cloud «risponde» solo con un certificato di Microsoft: un firewall che apre le connessioni cifrate ci mette il suo, e Defender lo rifiuta. «Manca Internet» solo se non si apre nessuna connessione: con un proxy automatico, un proxy che vuole la password o la data del PC sbagliata la risposta è «non so». Se la preparazione non riesce il controllo si fa lo stesso, e la pagina lo dice | solo unità con la lettera, mai di rete; i percorsi trovati restano in memoria e vanno solo alla pagina con la chiave della finestra. Il server ricorda i file infetti: il ritorno li lascia nella copia |
| Cassetta degli attrezzi | `ShellExecute` di una voce della lista bianca (comando di Windows, indirizzo `ms-settings:`, programma trovato tra le voci di disinstallazione con un eseguibile ammesso, programma incluso o scaricato, sito https del produttore), con la cartella del programma come cartella di lavoro | da amministratore i siti si aprono tramite Esplora risorse, con i permessi normali; i programmi inclusi in `strumenti/` partono solo se l'eseguibile ha l'impronta SHA-256 scritta nell'agente; precedenza: incluso, poi scaricato, poi installato |
| Versioni portable (su richiesta) | `tools.Fetcher`: download https con il proxy di sistema, host ammessi controllati a ogni rimando, cookie (i mirror di SourceForge li usano), fino a 3 tentativi; limite di dimensione, risposte HTML scartate; estrazione dello zip con `filepath.IsLocal` e limite totale; impronta SHA-256 dell'archivio per le versioni fissate; firma Authenticode (`Get-AuthenticodeSignature`: stato `Valid` e nome del firmatario uguale a quello atteso) al download e prima di ogni avvio | in `%LOCALAPPDATA%\STARNET Polaris\strumenti\<id>` con `polaris.json` (impronta dell'eseguibile, versione, firmatario, data, indirizzo); l'impronta si ricalcola solo se cambiano dimensione o data del file; Safety Scanner scade dopo 10 giorni |
| Kit per i PC senza Internet (su richiesta) | lo stesso `Fetcher` scrive in `strumenti-scaricati` accanto all'exe (con un LEGGIMI); `Find` cerca nella cartella del PC e nel kit e preferisce la prima copia integra, prima quella del PC | la cartella deve essere scrivibile (verifica prima di partire, messaggi senza percorsi); sui PC senza rete valgono le stesse verifiche: impronta registrata e firma |
| Velocità dei core (dal vivo) | PDH con `PdhAddEnglishCounterW` (nomi uguali in ogni lingua): `\Processor Information(*)\% Processor Performance`, `Processor Frequency` e `% Processor Time`, letti con `PdhGetFormattedCounterArrayW` e `PDH_FMT_NOCAP100` (il turbo supera il 100 %); frequenza di un core = nominale × prestazioni / 100, media dall'istanza `_Total` come Gestione attività | i contatori si aprono alla prima lettura (due raccolte a 250 ms), letture ravvicinate condividono il campione, chiusura dopo un minuto senza letture; nominale di riserva da `~MHz` nel registro; bus nominale da SMBIOS (`Win32_Processor.ExternalClock`); nessun driver |
| Sensori (dal vivo) | una sola query PDH con i contatori di `Processor Information` (utilizzo, utilità, prestazioni, frequenza, `% Performance Limit`, stati C, interrupt e DPC), `Energy Meter` (potenza RAPL in mW, se c'è), `Thermal Zone Information` (kelvin e decimi di kelvin, limite passivo), `GPU Engine` e `GPU Adapter Memory` (utilizzo per motore sommato sui processi, poi il motore più impegnato, come Gestione attività), `PhysicalDisk`, `Network Interface`, `Memory`, `Paging File` e `System`; i contatori senza carattere jolly si leggono con `PdhGetFormattedCounterValue`. Scheda video da gdi32: `D3DKMTEnumAdapters2`, `D3DKMTQueryAdapterInfo` con `KMTQAITYPE_ADAPTERTYPE` (si saltano gli adattatori software), `DRIVERVERSION` (≥ WDDM 2.4), `NODEMETADATA` (motore 3D), `ADAPTERPERFDATA` (temperatura in decimi di °C, ventola, potenza in decimi di punto percentuale, frequenza della memoria), `NODEPERFDATA` (frequenza e tensione) e `ADAPTERPERFDATA_CAPS` (soglie). Batteria con le IOCTL della classe batteria (`CM_Get_Device_Interface_List`, `IOCTL_BATTERY_QUERY_TAG`, `QUERY_INFORMATION`, `QUERY_STATUS`), solo batterie di sistema. Memoria con `GlobalMemoryStatusEx`; modello e tipo dei dischi con `IOCTL_STORAGE_QUERY_PROPERTY` senza diritti; temperatura dei dischi ogni 30 secondi in un goroutine, prima con `StorageDeviceTemperatureProperty` (handle senza diritti; NVMe, con le soglie dichiarate dal disco) e poi dai dati SMART. I nomi inglesi dei contatori della versione 2 (insiemi registrati con un manifesto) non esistono sui Windows senza risorse in inglese: se `PdhAddEnglishCounterW` risponde `PDH_CSTATUS_NO_OBJECT` o `NO_COUNTER`, `pdh` trova l'insieme per nome inglese con `PerfEnumerateCounterSet` e `PerfQueryCounterSetRegistrationInfo` (lingua 0x0409), ne legge i nomi nelle lingue dell'interfaccia e riprova con `PdhAddCounterW` (vale anche per la velocità dei core); `POLARIS_PDH_LOCALIZED=1` forza questa strada per le prove | come per la velocità dei core: apertura alla prima lettura (due raccolte a 500 ms), letture ravvicinate condividono il campione, chiusura di contatori, schede video e goroutine dopo un minuto senza letture; ciò che manca su un PC finisce in `missing`; nessun driver |
| Cosa occupa spazio (su richiesta) | `CreateFile` della cartella con `FILE_LIST_DIRECTORY`, condivisione completa e `FILE_FLAG_BACKUP_SEMANTICS`, prefisso `\\?\` per i percorsi lunghi; `GetFileInformationByHandleEx` con `FileIdBothDirectoryInfo` e un buffer di 64 KB: ogni chiamata restituisce molte voci con dimensione, spazio allocato, attributi, numero del file e, per i punti di reparse, il tag (nel campo `EaSize`, come in `os.ReadDir`). Le voci si leggono a scostamenti fissi con `encoding/binary` (0 prossima voce, 24 ultima scrittura, 40 dimensione, 48 spazio allocato, 56 attributi, 60 lunghezza del nome, 64 tag, 96 numero del file, 104 nome), uguali su 386, amd64 e arm64. La prima lettura di una cartella vuota senza `.` e `..` (radice di un'unità vuota) risponde `ERROR_FILE_NOT_FOUND`, trattato come fine; se il file system non accetta la classe con il numero del file (`ERROR_INVALID_PARAMETER`, `NOT_SUPPORTED`, `INVALID_FUNCTION`, `INVALID_LEVEL`) si rilegge con `FileFullDirectoryInfo` (nome a 68, nessun numero), come fa `os.ReadDir`. Errori distinti: cartella sparita durante l'analisi (`FILE_NOT_FOUND`, `PATH_NOT_FOUND`: non si conta), non leggibile con i permessi (`ACCESS_DENIED`, `PRIVILEGE_NOT_HELD`, `SHARING_VIOLATION`: `denied`), altri errori del disco o del file system (`errors`). Otto lettori su una coda LIFO; non si seguono i tag con il bit di surrogato del nome (`0x20000000`: giunzioni, link simbolici, punti di montaggio), si scende invece nelle cartelle di OneDrive e simili. File solo online: `RECALL_ON_DATA_ACCESS` (`0x400000`) od `OFFLINE`; all'avvio `RtlSetProcessPlaceholderCompatibilityMode(2)` di ntdll (da Windows 10 1803) li mostra per quello che sono invece di mascherarli. Unità con `GetDriveType` (solo fisse e rimovibili), `GetDiskFreeSpaceEx`, `GetVolumeInformation` (solo il nome del file system, niente numero di serie); percorsi dell'utente da variabili d'ambiente espansi con `GetLongPathName`. Apertura in Esplora file con `ShellExecute` di `explorer.exe` e `"percorso"` o `/select,"percorso"`, rifiutando i percorsi con virgolette o caratteri di controllo (possibili su una chiavetta preparata ad arte) | collegamenti fisici sotto la cartella di Windows contati una volta: si raggruppano per numero del file e il proprietario è il percorso minore in ordine alfabetico (risultato uguale con 1 o 16 lettori); numeri 0 e tutti 1 esclusi. Albero ridotto a 1500 cartelle (le più grandi prima, al massimo 40 figlie per cartella, soglia di visibilità pari al maggiore tra 1 MiB e un duemillesimo del totale, figlie della radice sempre visibili), il resto riassunto; 100 file più grandi; 30 estensioni e categorie. I percorsi veri restano nell'agente (per aprire le cartelle); nel risultato il profilo diventa `%USERPROFILE%`; i nomi in una cartella `Users` vicina alla radice (anche in `Windows.old`, su altre unità o nei backup) diventano `‹utente N›` in ordine alfabetico, o `%USERNAME%` se sono di chi usa Polaris; gli stessi nomi si nascondono anche dentro i nomi di file e cartelle come parole intere (non quelli comuni come Temp, User, Studio); gli indirizzi e-mail (file `.ost` e `.pst` di Outlook) diventano `‹e-mail›` e i SID del Cestino `S-1-5-21-…-<numero dell'account>`. I confronti usano `strings.EqualFold` parte per parte, senza posizioni calcolate su `strings.ToLower` (lettere come İ cambiano lunghezza). Windows.old e i file d'aggiornamento sono cartelle note solo sull'unità di Windows; i dischi virtuali in `WindowsImageBackup` (backup d'immagine) non contano tra quelli da compattare. Ctrl+C o `DELETE /api/space` restituiscono i valori letti fino a quel momento (`partial`); limite di 30 minuti |
| Test del processore (su richiesta) | `compress/flate` su un testo sintetico deterministico: 3 s con un thread, 20 s con tutti, campioni al secondo | punta = migliore media su 3 s nella prima metà; finale = media dell'ultimo quarto |
| Test del disco (su richiesta) | `CreateFile` con `FILE_FLAG_NO_BUFFERING`, `FILE_FLAG_DELETE_ON_CLOSE` e `FILE_FLAG_OVERLAPPED`; ogni richiesta in coda è una goroutine con la sua `OVERLAPPED` e il suo evento (`GetOverlappedResult`); profilo di CrystalDiskMark: SEQ1M Q8T1, SEQ1M Q1T1, RND4K Q32T1, RND4K Q1T1, 4 s per misura | file fino a 1 GiB (o ciò che si scrive in 15 s), almeno 2 GiB lasciati liberi, buffer allineati a 4 KiB e dati non comprimibili |

Gli script PowerShell (dati del PC, Defender, firewall, verifica delle firme) passano da `winps`: `powershell.exe` dalla cartella
di sistema, mai un omonimo nel `PATH`, senza finestra e senza la variabile `PSModulePath`. Se Polaris viene avviato da
PowerShell 7 la eredita con i moduli di PowerShell 7 in testa, e Windows PowerShell proverebbe a caricare quelli (per esempio
`Microsoft.PowerShell.Security`, fatto per .NET Core); senza la variabile usa i propri percorsi predefiniti. All'errore di uno
script si aggiunge la prima riga scritta da PowerShell.

Modalità del programma: `Polaris.exe` (finestra), `report` (anche `--html`), `serve`, `bench cpu`, `bench disk`, `bench ram` (`--preset`, `--quick`),
`defender status|quick|full|update`, `tools status|kit`, `clock` e `sensors` (anche `--csv`), `space`, `certs`, `crashes`,
`wifi-survey` e `speedtest` (senza `--accetto` mostra solo il consenso). La finestra usa WebView2; se il runtime manca (o non
funziona) STARNET Polaris lo dice con un messaggio e apre l'interfaccia nel browser predefinito. Con la finestra ridotta a icona la
pagina sa di non vedersi: cielo, musica, Wi-Fi in diretta e sensori si fermano, il Monitor e i lavori dell'agente no. `Polaris.exe` è compilato come
applicazione grafica e si aggancia alla console del prompt quando riceve un comando; `polaris-cli.exe` è la stessa cosa compilata
per la console, comoda negli script.

## API locale

| Metodo e percorso | Risposta |
| --- | --- |
| `GET /api/info` | nome, versione, piattaforma, host |
| `GET /api/scan` | ultimo `Scan`, oppure `204` se non c'è ancora |
| `POST /api/scan` | `202` avvia un'analisi, `409` se è già in corso o se è in corso un test di velocità, una misura del Wi-Fi o il test di velocità di Internet |
| `GET /api/progress` | fasi dell'analisi con stato reale (`pending`, `running`, `done`, `error`) |
| `GET /api/ping?target=gateway\|internet\|operatore\|nomi` | un singolo tempo di risposta per il monitor; usa la riserva TCP se nell'analisi l'host rispondeva solo così. `operatore` è il primo nodo pubblico del percorso misurato dall'analisi, `nomi` una domanda al DNS in uso; 404 se l'analisi non li ha trovati |
| `POST /api/storico` | con la chiave della finestra; corpo `{"analisi": <startedAt dell'ultima analisi>, "stelle": {"overview": [[giudizio, valore breve], …quattro], …}}`: le stelle entrano in `storico.json`, nella cartella dei dati (`internal/storico`: solo giudizi, numeri con la loro unità e poche parole fisse; 400 analisi, 60 giorni se l'orologio del PC va d'accordo con almeno metà di quelle già scritte), e la risposta sono le analisi della stessa rete, dalla più vecchia; `400` con dati non validi, `403` senza chiave, `409` se non sono dell'ultima analisi, `[]` senza scrivere se il MAC del router non si sa |
| `POST /api/inventory` | corpo `{"authorized": true}`: `202` avvia l'inventario della sottorete del PC; `400` senza conferma, `415` senza JSON, `422` se la rete non è privata o non ha altri indirizzi, `409` se è già in corso |
| `GET /api/inventory` | avanzamento (`ping`, poi `nomi`), eventuale errore e ultimo inventario |
| `POST /api/reach` | corpo `{"targets": [{"label", "host", "port", "expect": "reachable"\|"isolated"}]}`: esiti delle verifiche (sincrono, al massimo 2 minuti); `400` se le destinazioni non sono valide, `409` se ne è già in corso una |
| `GET /api/reach` | ultime verifiche, oppure `204` |
| `POST /api/certs` | corpo `{"targets": [{"label", "host", "port"}]}` (`host` anche come `nome:porta` o `https://…`, porta predefinita 443): esito per ogni servizio (sincrono, al massimo 2 minuti, 4 servizi alla volta); `400` se i servizi non sono validi (più di 20, porta fuori intervallo, nome non valido), `409` se ne è già in corso uno, `501` se non disponibile |
| `GET /api/certs` | ultimo controllo dei certificati, oppure `204` |
| `GET /api/crashes` | lettura nuova di impostazioni e file delle schermate blu (`CrashData`: `settings`, `folder`, `needsAdmin`, `total`, `dumps`, `memoryDump`, `partial`); le richieste si fanno una alla volta, al massimo 20 s; `501` se non disponibile, `500` se la lettura non riesce |
| `POST /api/wifi/survey` | corpo `{"room": "Studio", "seconds": 15, "scan": true}` (stanza da 1 a 40 caratteri, da 10 a 20 secondi): `202` avvia la misura di un punto; `400` con dati non validi, `409` se c'è già una misura, un'analisi, un inventario, un test della CPU o del disco o il test di velocità di Internet, `501` se non disponibile |
| `GET /api/wifi/survey` | misura in corso con fase (`misura`, `scansione`), secondi, letture del segnale, cambi di access point e ping; eventuale errore ed esito dell'ultima (`SurveySample`) |
| `DELETE /api/wifi/survey` | interrompe la misura |
| `POST /api/wifi/diretta` | `202` accende la lettura del Wi-Fi in diretta (anche se era già accesa); `409` con il motivo durante un'analisi, un test del PC, il test di velocità di Internet, una misura per stanza o l'inventario della rete; `503` se non c'è una scheda da leggere; `501` se non disponibile |
| `GET /api/wifi/diretta?dopo=N` | `attiva`, `inizio` (riaccesa ne ha un altro, e conta le letture di nuovo da 1), `motivo` se si è fermata (`scaduta` se è passata un'ora), `letture` con numero maggiore di N, `reti` vicine e `cercato`, l'ora dell'ultima ricerca riuscita. Chi non chiede per 15 secondi la spegne |
| `POST /api/wifi/diretta/cerca` | `202` cerca le reti; `409` se la lettura è ferma o sta già cercando |
| `DELETE /api/wifi/diretta` | spegne la lettura |
| `POST /api/speedtest` | corpo `{"consent": true}` (esattamente `true`): `202` avvia il test con M-Lab; `400` senza consenso, `415` senza JSON, `403` da un'altra origine, `409` se c'è già un test, un'analisi, un test della CPU o del disco o una misura del Wi-Fi, `429` con `Retry-After` per i limiti (un test ogni 2 minuti, 10 al giorno), `501` se non disponibile |
| `GET /api/speedtest` | test in corso con fase (`locate`, `idle`, `download`, `upload`), Mbit/s e latenza; eventuale errore, esito dell'ultimo (`SpeedTest`, senza IP), secondi di attesa e test rimasti oggi |
| `DELETE /api/speedtest` | interrompe il test |
| `POST /api/inventory` con `subnet` | `{"authorized": true, "subnet": "10.20.50.0/24"}`: inventario di un'altra sottorete privata (da /22 a /30) attraverso il router: solo ping, DNS inverso e NetBIOS, senza mDNS, SSDP e MAC |
| `POST /api/discover/l2` | corpo `{"seconds": 61}` (da 10 a 180): `202` avvia l'ascolto passivo degli annunci dello switch (LLDP, CDP, DTP, Spanning Tree) sulle schede cablate con la cattura di Windows (NetEventPacketCapture); senza privilegi l'esito è `admin`; `400` con durata non valida, `409` se è già in corso |
| `GET /api/discover/l2` | ascolto in corso (secondi trascorsi e previsti) o esito (`L2Discovery`: switch, porta, VLAN, DTP, Spanning Tree) |
| `DELETE /api/discover/l2` | interrompe l'ascolto, chiudendo la sessione di cattura |
| `POST /api/discover/ad` | corpo `{}`: legge le sottoreti di Active Directory (Siti e servizi) con una interrogazione al controller di dominio; `GET` l'esito (`ok`, `nodomain`, `unreachable`, `denied`, `error`) |
| `POST /api/discover/snmp` | corpo `{"target": "10.0.0.2", "authorized": true, "creds": {"version": "3", "user": "...", "auth": "SHA256", "authPass": "...", "priv": "AES", "privPass": "..."}}` (o `{"version": "2c", "community": "..."}`): lettura in sola lettura, una richiesta alla volta, solo verso un indirizzo IPv4 privato. Le credenziali restano in memoria per la durata della lettura; mai nelle risposte né nei messaggi. `400` senza autorizzazione |
| `GET /api/discover/snmp` | lettura in corso con il passo, ultimo errore con il tipo (`timeout`, `auth`, `notPrivate`...), esiti delle ultime 16 letture, uno per dispositivo; `defaultCommunity` dice se era stata usata una community predefinita (senza conservarla). `DELETE` interrompe |
| `POST /api/bench` | corpo `{"kind": "cpu"}`, `{"kind": "disk", "drive": "C:", "confirm": true}` oppure `{"kind": "ram", "preset": "quick", "confirm": true}` (preset `quick`, `standard` o `long`: 3, 10 o 30 minuti): `202` avvia il test; `400` senza conferma, con unità o durata non valida, `422` se l'unità non è un disco locale o rimovibile, `409` se c'è un test, un'analisi, un'analisi dello spazio, una misura del Wi-Fi o il test di velocità di Internet in corso |
| `GET /api/bench` | test in corso con fase e avanzamento (campioni al secondo per il processore), eventuale errore e ultimi risultati |
| `DELETE /api/bench` | interrompe il test in corso; il file temporaneo del test del disco viene cancellato |
| `POST /api/defender` | corpo `{"action": "quick"\|"full"\|"update"}`, oppure `{"action": "custom", "path": "E:\\"}` per il controllo virus, che vuole il cookie della finestra (`403` senza): `202` avvia l'operazione; `400` per un'azione non valida, `422` se Defender non è disponibile, `409` se c'è già un'operazione o un test di velocità in corso |
| `GET /api/defender` | operazione in corso, eventuale errore ed esito dell'ultima (con stato e minacce riletti). Percorso ed esito del controllo virus ci sono solo con il cookie della finestra; `prep` dice con che cosa guarda (firme, protezione cloud, rete) e compare quando il controllo vero comincia, con `startedAt` che riparte da lì |
| `POST /api/defender/cartella` | apre la finestra di Windows per scegliere una cartella e risponde quando si chiude: `{"path": "…"}`, vuoto se si annulla; `403` senza il cookie della finestra, `501` se non disponibile |
| `DELETE /api/defender` | interrompe l'operazione in corso, anche l'aggiornamento delle firme prima di un controllo virus |
| `GET /api/cpu/clock` | frequenza effettiva dei core in questo istante: media, core più veloce, nominale, percentuale, carico e valori per processore logico; `501` se i contatori non esistono, `503` se la lettura non riesce |
| `GET /api/sensors` | lettura di tutti i sensori: `at`, `groups` (per dispositivo: `id`, `kind`, `name`, `sub`, `sensors` con `id` stabile, `label`, `value`, `unit`, soglie `warn` e `crit`, `below` per le soglie verso il basso, `detail` per le righe di dettaglio) e `missing` (ciò che su questo PC non si legge); `501` se le fonti non esistono, `503` se la lettura non riesce |
| `POST /api/space` | corpo `{"drive": "C:"}`: `202` avvia l'analisi dello spazio dell'unità in background; `400` con un'unità non valida, `415` senza JSON, `409` se è già in corso o c'è un test di velocità, `501` se non disponibile. Un'unità inesistente o di rete risulta come errore nello stato |
| `GET /api/space` | analisi in corso con l'avanzamento (`dirs`, `files`, `alloc`, `elapsedMs`), eventuale errore e risultato dell'ultima (`SpaceReport`, anche parziale); all'avvio di una nuova analisi il risultato precedente si toglie |
| `DELETE /api/space` | interrompe l'analisi: restano i valori letti (`partial`) |
| `POST /api/space/open` | corpo `{"drive": "C:", "id": 12, "file": false, "startedAt": "..."}` (`startedAt` dell'analisi mostrata: i numeri valgono solo per quella): apre in Esplora file una cartella dell'ultima analisi di quell'unità, o la cartella di un file con il file selezionato (`file: true`); dall'interfaccia arriva solo il numero, mai un percorso. `404` se l'elemento non c'è (per esempio dopo un riavvio dell'agente), `501` se non disponibile, `500` se Esplora file non si apre |
| `GET /api/tools` | programmi della cassetta installati (`installed`), inclusi nel pacchetto (`bundled`) e scaricati (`portable`, con `kit` per le copie del kit e `expired` per quelle scadute), con `problem` se l'eseguibile non è quello verificato; programmi scaricabili su questo PC (`fetchable`), disponibilità del kit (`kit`) e download in corso o concluso (`fetch`: programma, byte, totale, errore; per il kit anche `queue`, `ready` e `failed`). Mai percorsi |
| `POST /api/tools/fetch` | corpo `{"tool": "<id>"}`: `202` avvia il download della versione portable; `404` fuori catalogo, `400` se il programma non ha una versione portable per questo PC, `409` se c'è già un download, `501` se l'agente non scarica |
| `POST /api/tools/kit` | corpo `{"tools": ["<id>", ...]}`: `202` avvia la preparazione del kit (duplicati ignorati); `404` e `400` come sopra, `400` con elenco vuoto, `422` se la cartella di Polaris non è scrivibile, `409` se c'è già un download |
| `DELETE /api/tools/fetch` | interrompe il download o la preparazione del kit |
| `POST /api/tools/remove` | corpo `{"tool": "<id>"}`: elimina la copia scaricata (prima quella del PC, poi quella del kit); `409` se è in download o in coda |
| `POST /api/open` | corpo `{"tool": "<id>", "target": "app"\|"site"}`: apre uno strumento o una pagina di Windows (le 42 voci di `WindowsTools`: indirizzi `ms-settings:` della tabella ufficiale di Microsoft Learn e programmi di Windows senza argomenti), un programma (la copia inclusa se integra, poi quella scaricata, con la firma verificata di nuovo, poi quella installata) o il sito ufficiale; `404` per un identificativo fuori dalla lista bianca, `400` per una destinazione non valida, `422` se il programma non c'è o la copia è alterata, `409` se la richiesta dei permessi di amministratore viene annullata. Con `"tool": "router-panel"` (solo `"target": "site"`, altrimenti `400`) apre nel browser il gateway dell'ultima analisi, in https se il router lo offre: `422` se non c'è un'analisi o se il gateway non è un IPv4 privato o link-local, `501` se l'agente non apre il browser; un indirizzo nel corpo della richiesta viene ignorato |

Sicurezza: ascolto solo su `127.0.0.1`; richieste con `Host` diverso da localhost rifiutate (DNS rebinding); `POST` con `Origin`
estranea o `Sec-Fetch-Site: cross-site` rifiutate (CSRF); i `POST` di inventario e verifiche accettano solo corpi
`application/json` fino a 64 kB, che una pagina di un altro sito non può inviare senza un preflight CORS (lo stesso vale per i
test di velocità, Defender e l'apertura degli strumenti, e `DELETE` richiede comunque un preflight); `/api/open` riceve solo
identificativi, mai percorsi o comandi; i download seguono solo https e gli host del programma, anche nei rimandi, e un
programma scaricato parte solo con la firma dell'editore atteso; CSP restrittiva
sull'interfaccia; nessuna intestazione CORS. La sonda ESP32 ed
eventuali altri agenti esporranno la stessa API, quindi l'interfaccia non cambia.

## Scelte e alternative scartate

- **Go invece di C#/.NET**: un solo eseguibile statico, nessun runtime da installare, compilazione incrociata da qualunque sistema.
- **WebView2 invece di Electron**: l'eseguibile pesa circa 26 MB (nella 0.13.1, con interfaccia, caratteri e narrazione delle
  videoguide incorporati) invece di ~150 MB; il motore di rendering è lo stesso Chromium.
- **goja invece di riscrivere il motore in Go**: una sola implementazione delle spiegazioni e delle soglie.
- **Client ndt7 proprio invece di `m-lab/ndt7-client-go`**: la libreria ufficiale (Apache-2.0) dalla versione 0.10 chiede Go
  1.25.5 e una versione non rilasciata di `gorilla/websocket`, più altri moduli di M-Lab. Il protocollo è breve e pubblico: un
  client minimo scritto dalla specifica, con la sola `gorilla/websocket` 1.5.3 (BSD-2-Clause, rilasciata il 14/06/2024), legge
  solo i campi che servono e non tocca quelli che identificano il PC.
- **Minidump letti in Go invece di `dbghelp.dll`**: `MiniDumpReadDumpStream` di `dbghelp` legge i dump dei programmi (formato
  `MDMP`), non quelli del kernel scritti dalle schermate blu; per questi servirebbe il motore di debug di WinDbg (`dbgeng`), con
  i simboli e molto più codice. I pochi campi che servono si leggono dai layout pubblici, con i limiti detti sopra.
- **IcmpSendEcho invece di `ping.exe`**: niente output localizzato da interpretare, nessuna finestra di console, tempi sotto il millisecondo.
- **Un cronometro nostro per le misure brevi** (`internal/cronometro`, cioè `QueryPerformanceCounter`): su Windows l'orologio di Go va avanti a ogni tic
  del sistema, anche di 15,6 ms alla volta, e con `time.Since` un ping di 2 ms poteva risultare di 0 o di 15,6. Lo usano ping, connessioni TCP, DNS e HTTPS.
- **Motion invece di GSAP**: copre da sola animazioni React, layout e SVG; GSAP avrebbe duplicato le stesse funzioni con una licenza
  propria non OSI. Nessun framework CSS (Tailwind, shadcn/ui, daisyUI): i componenti sono pochi e su misura, e i token CSS bastano.
- **SVG disegnato a mano invece di Three.js, Lottie o particelle**: grafici e schermata di analisi rappresentano dati veri; una scena
  3D o un'animazione preconfezionata avrebbero aggiunto peso senza informazione. Niente scorrimento "morbido" simulato (Lenis):
  quello nativo di WebView2 è già fluido e rispetta le impostazioni di accessibilità.
