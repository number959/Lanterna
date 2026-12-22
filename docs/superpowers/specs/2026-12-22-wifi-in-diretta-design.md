# STARNET Polaris: «Wi-Fi in diretta»

Progetto del 22/12/2026. Stato: **da approvare**. Nessun codice di prodotto è stato scritto. Riletto da un revisore
indipendente, che ha controllato le citazioni nel codice; le sue osservazioni sono già qui dentro.

- Ricerca con le fonti: `2026-12-21-wifi-monitor-ricerca.md` (qui «ricerca §N»).
- Anteprima da toccare, con dati finti: https://claude.ai/artifact/GFh1VWGUF8XkdTGRZr3Hof. I sorgenti sono in
  `2026-12-22-disegno-unico/` (vedi il suo `LEGGIMI.md`).
- **[22/12, dopo la prima anteprima]** Giovanni ha scartato la scena a cono e ha chiesto un solo disegno per tutta Polaris:
  il Wi-Fi in diretta è diventato una delle sue dodici pagine: la costellazione dell'antenna, con quattro stelle (Segnale,
  Canale, Velocità, Protezione).
  I punti che parlano dell'aspetto (§5, §6.2, §6.5, §6.7 e §13.6) raccontano ancora la prima scena: si riscrivono quando il
  disegno nuovo è approvato. Il resto (dati, giudizi, frase, blocchi, sensore, privacy) non cambia.

## 1. In breve

- La sezione «Wi-Fi» prende due schede: **«Analisi»** (quella di oggi) e **«In diretta»** (nuova).
- «In diretta» legge il Wi-Fi una volta al secondo e lo mostra con una scena di puntini di luce: l'access point, il PC e le
  onde tra i due. Ogni cosa che si vede è un valore misurato.
- Accanto, una frase dice **che cosa succede adesso, perché e che cosa fare**, con i numeri veri. Sotto, quattro risposte da
  aprire: arriva forte? quanto corre? chi altro parla? è protetta?
- **Prima consegna**: la pagina con la scheda Wi-Fi del PC. **Seconda consegna**: il sensore XIAO ESP32-C5 attaccato alla
  porta USB, che aggiunge quello che Windows non dice: rumore, margine sul rumore, annunci persi, ordini di disconnessione.

## 2. Perché

Il 21/12 Giovanni (STARNET) ha chiesto: «Lavora su modalità monitor per analisi della rete wifi, trova online i riferimenti
di come farlo e come attuarlo con spiegazione live dei valori etc». La modalità monitor su Windows dipende dal driver, e
quello della sua scheda (Intel BE200) non la offre. Il 22/12, tra una chiavetta e un sensore, ha scelto il sensore: la pagina
«funziona subito con la scheda del PC e poi mostra anche i dati del sensore».

Chi la usa: il tecnico davanti al cliente, con il portatile in mano, che cammina o tocca l'access point e guarda che cosa
cambia. La spiegazione serve a lui per decidere e al cliente per capire.

L'aspetto segue quello che Giovanni ha chiesto il 21/12 per l'interfaccia: innovativo, futuristico, niente design standard.

## 3. Decisioni prese

| Data | Decisione | Chi |
|---|---|---|
| 21/12 | Lavorare alla modalità monitor con la spiegazione in diretta dei valori | Giovanni |
| 22/12 | Il sensore ESP32-C5, non una chiavetta USB; la scheda la ordina lui | Giovanni («Sensore e pagina») |
| 22/12 | Prima si vede il progetto, poi si costruisce | Giovanni (stessa scelta) |
| 22/12 | Tutto il resto di questo documento | proposte di Claude; quelle da guardare sono al §13 |

## 4. Obiettivi, non obiettivi, anti-obiettivi

**Obiettivi**
1. Il tecnico capisce in pochi secondi se il problema è la distanza, il canale, un disturbo, l'access point o la protezione.
2. Ogni valore ha il numero, un giudizio a parole con un'icona, la spiegazione, da dove viene e, se è scarso, che cosa fare.
3. Funziona con la scheda di qualunque PC, senza amministratore e senza driver.
4. Quello che non si può misurare è scritto: «Non misurato», con il motivo.
5. Con il sensore la pagina resta la stessa: si accendono i valori che mancavano.

**Non obiettivi** (restano fuori)
- Modalità monitor con la scheda del PC, Npcap, chiavette USB (ricerca, strade B e C).
- Salvare le misure, esportarle in CSV, metterle nel rapporto. Il monitor lungo con CSV è già nel piano 0.15.0.
- La banda 6 GHz con il sensore: il chip non la riceve. La scheda del PC invece la mostra.
- Il sensore da solo con batteria o display (`docs/ESP32.md`): resta un progetto a parte.
- Suoni e voce.

**Anti-obiettivi** (se succedono, il lavoro è fallito anche se tutto funziona)
- Trasmettere frame costruiti: niente deauth, niente prove di attacco. Il sensore non trasmette mai. La ricerca delle reti
  fatta dal PC è quella normale di Windows, che può mandare le sue solite richieste.
- Leggere o contare i frame dati degli altri, anche solo le intestazioni.
- Mostrare o salvare indirizzi MAC di dispositivi.
- Una frase sicura di sé dove c'è solo un'ipotesi: le deduzioni si scrivono come tali («non sembra Wi-Fi», «di solito»).
- «Va tutto bene» accanto a un valore ambra o rosso.
- Una frase che balla ogni secondo e non si riesce a leggere.

## 5. Come si poteva fare

| | Che cosa sarebbe | Perché sì o no |
|---|---|---|
| **A. Una scena viva con la spiegazione accanto** (scelta) | Una sola immagine che si muove con i valori, una frase, quattro risposte da aprire | Si capisce la causa guardando; è la lingua dell'apertura e delle idee che gli sono piaciute. Costa di più |
| B. Un riquadro per valore, come le altre pagine | Dieci riquadri con numero, giudizio e grafico | Costa poco, ma è il «design standard» che Giovanni ha rifiutato, e non dice quale valore causa il problema |
| C. Solo testo e una linea, come il Monitor | Una tabella che si aggiorna | È quello che resta di A quando manca la grafica 3D: ci serve comunque, ma da solo non basta |

## 6. La pagina

### 6.1 Dove sta e quando legge

- `WifiView` (`core/src/ui/views.tsx`) prende in cima il selettore a schede che c'è già (`Segmented`, in
  `core/src/ui/components.tsx`): «Analisi», «In diretta». Il menu laterale non cambia: 12 voci ci stanno appena.
- La lettura **parte da sola aprendo la scheda**, come il Monitor, e finisce con «Ferma», cambiando scheda o sezione,
  chiudendo Polaris, o da sola dopo 60 minuti. Non resta attiva di nascosto: così non si scontra con l'analisi e con i test.
- Le letture già fatte restano in memoria finché Polaris è aperto: tornando sulla pagina la scia c'è ancora, con un vuoto.
- Finché la lettura è in corso l'analisi, i test del PC, l'inventario della rete, il test di velocità e la mappa per stanza
  rispondono «Wi-Fi in diretta in corso: fermala e riprova». Se è in corso uno di loro, la pagina dice quale e offre
  «Riprova». Come fa già il sopralluogo.

### 6.2 La scena

Due viste, da scegliere in alto a destra: **«Collegamento»** e **«Canali»**.

«Collegamento»: access point, PC e quello che c'è nell'aria.

| Che cosa si vede | Che cosa vuol dire |
|---|---|
| Quanta luce hanno le onde quando arrivano al PC, e il loro colore | Il segnale, in dBm |
| Le comete tra PC e access point: quante sono | La velocità del collegamento |
| Quanto corrono le comete | La risposta del router |
| Le comete che scoppiano a metà e ripartono | Gli invii ripetuti |
| Le stelle ambra con il nome, e le loro onde | Le reti forti sullo stesso canale. Parla una alla volta: quando tocca a un'altra, le comete del PC aspettano |
| Per quanto tempo parlano le altre | L'occupazione del canale |
| Un secondo access point, più vicino, con i suoi dBm | Un access point della stessa rete e banda, più forte di almeno 8 dB |
| L'onda che si sposta sull'altro access point | Il cambio di access point |
| La neve | Il rumore. Solo con il sensore: senza, non si disegna niente |
| I dardi rossi sul PC | Gli ordini di disconnessione. Solo con il sensore |

Colori come una temperatura, come nell'apertura: azzurro e bianco bene, ambra così così, rosso male. Il colore non è mai
l'unico segnale: lo stesso giudizio è sempre scritto accanto con un'icona.

Aprendo una delle quattro risposte la scena si avvicina alla parte di cui si parla e il resto si abbassa. Toccando la scena
si apre la risposta di quella parte.

«Canali»: i canali della banda in uso, da sinistra a destra, e il tempo che scorre verso il fondo. La propria rete è
azzurra, le altre ambra, rosso dove una rete forte copre la propria. I nomi stanno in cima alle onde. Un secondo selettore
passa da 2,4 a 5 e a 6 GHz, se ci sono reti in quella banda.

**Nomi degli access point**: «AP A», «AP B», come nella mappa per stanza, nell'ordine in cui si incontrano. Un BSSID nuovo
nella **stessa banda** è un altro access point. In un'**altra banda** può essere lo stesso apparecchio, e dai soli BSSID non
si può sapere: la pagina parla solo della banda («è passato dai 5 ai 2,4 GHz») e nella scena l'access point resta uno.

### 6.3 La frase

Tre righe: **che cosa succede** (grande), **perché**, **che cosa fare**. Vince la causa, non il sintomo.

| | Quando | Che cosa succede |
|---|---|---|
| | **I fatti: vincono sempre, in quest'ordine, e si dicono subito** | |
| 1 | Più di 20 ordini di disconnessione in 10 secondi (sensore) | «Qualcuno sta buttando fuori i dispositivi.» |
| 2 | 2 o più cadute nell'ultimo minuto | «La rete è caduta 3 volte in un minuto.» |
| 3 | Scollegato adesso, oppure tornato da meno di 12 secondi | «Il PC si è appena scollegato.» / «Il PC si è scollegato per 3 secondi, poi è tornato.» |
| 4 | Cambio di access point o di banda negli ultimi 12 secondi | «Il PC è passato da AP A ad AP B.» / «Il PC è passato dai 5 ai 2,4 GHz.» |
| | **Le cause: vince la più grave; a parità, la prima** | |
| 5 | Rumore sopra -85 dBm (sensore): problema | «C'è un disturbo che non sembra Wi-Fi.» |
| 6 | Segnale sotto -67 dBm e un altro access point della stessa rete e banda più forte di almeno 8 dB: come il segnale, almeno attenzione | «Il PC è rimasto attaccato all'access point lontano.» |
| 7 | Segnale sotto -67 dBm: grave quanto dice la sua scala | «Il segnale sta calando: era -53, adesso è -68 dBm.» se in 20 secondi ha perso più di 6 dB, altrimenti «Il segnale è debole: -74 dBm.» |
| 8 | Canale occupato oltre il 40 % (attenzione) o il 70 % (problema). Se l'access point non lo dichiara: 4 o più reti forti (attenzione) | «Il canale 6 è occupato 72 secondi su 100.» / «Sul canale 6 ci sono cinque reti, contando la tua.» |
| | **I sintomi senza una causa in vista: vince il più grave; a parità, il primo** | |
| 9 | Il router ha smesso di rispondere, o perde più dell'1 % | «Il router ha smesso di rispondere.» / «Il router non risponde a 8 prove su 100.» |
| 10 | Invii ripetuti oltre il 10 % | «Il PC deve rispedire 32 invii su 100.» |
| 11 | Qualunque altro valore ambra o rosso | La frase di quel valore: «Il collegamento va piano: 40 Mbit/s.» |
| | **La protezione, solo se il resto va** | |
| 12 | Rete aperta, WEP, WPA o TKIP; PMF assente | «La rete è aperta.» / «Il collegamento va bene, la protezione è a metà.» |
| 13 | Niente di tutto questo | «Va tutto bene.» |

I testi completi sono in `valori.mjs` dell'anteprima, uno per caso; `prova-frase.mjs` li stampa e controlla le regole qui sotto,
anche con 40.000 letture a caso.

Regole:
- **Se un sintomo è più grave della causa**, la frase resta quella della causa, il perché dice il sintomo e il colore è il
  suo: «Il segnale è sufficiente: -70 dBm. Il router non risponde a 8 prove su 100.»
- **«Va tutto bene» esce solo se nessun valore è ambra o rosso.** È un test.
- Una causa nuova deve reggere **due letture di fila** e la frase vecchia deve essere rimasta almeno **3 secondi**. I fatti
  invece si dicono subito. I numeri dentro la frase si aggiornano a ogni lettura.
- **Una caduta** sono tre letture di fila senza collegamento. Una o due possono essere un cambio di access point (il
  sopralluogo tollera le stesse due): la frase resta quella di prima. Conta anche una disconnessione più corta, se la segnala
  Windows (§7.2) e il PC torna sullo stesso access point.
- **Se prima di cadere il segnale era sotto -72 dBm** la colpa è della distanza, e la frase lo dice. Altrimenti dice che non è
  la distanza e, senza sensore, che chi ha chiuso non si vede.
- **La colpa si dà solo a quello che si è misurato.** Senza sensore nessuna frase esclude il rumore: dove serve aggiunge «Un
  disturbo nell'aria, da qui, non si vede.»
- Il lettore di schermo sente la frase solo quando cambia, non a ogni numero.
- Le letture fatte durante una ricerca delle reti (§7.4) non contano per risposta del router, perdite e invii ripetuti.
- Se cambia la rete (un altro nome) le finestre ripartono da zero e la scia segna il punto.

### 6.4 Le quattro risposte e i valori

Ogni risposta ha un titolo che cambia con i valori («Arriva forte», «Arriva, ma c'è rumore», «Quasi non arriva») e una riga
con i numeri principali. Il giudizio della risposta è il peggiore dei suoi valori.

Le soglie sono quelle che Polaris usa già. Segnale e router: il sopralluogo (`core/src/engine/survey.ts`). Velocità,
occupazione e protezione: l'analisi (`core/src/engine/analyze.ts`). Per il segnale il sopralluogo ha cinque gradini e
l'analisi tre, quindi tra -68 e -80 dBm le parole non coincidono: succede già oggi, e qui vale il sopralluogo.

| Valore | Giudizio | Da dove viene |
|---|---|---|
| **Arriva forte?** | | |
| Segnale (dBm) | ottimo da -60, buono da -67, sufficiente da -72, debole da -80, molto debole sotto | scheda, ogni secondo. Se la scheda non dà i dBm: stima dalla qualità, e la pagina scrive «stimato» |
| Rumore (dBm) | basso fino a -92 (Cisco), un po' alto fino a -85, alto sopra (scelte di Polaris) | sensore |
| Margine sul rumore (dB) | largo da 25, al limite da 20 (Cisco Meraki), stretto da 10, quasi nullo sotto | segnale meno rumore |
| Access point | nessun giudizio: quale è, quanti cambi, se ce n'è uno più forte. Sopra -67 dBm: «ma il segnale di adesso basta», come l'analisi | scheda ed elenco delle reti |
| **Quanto corre?** | | |
| Velocità del collegamento, ricezione e invio (Mbit/s) | alta da 400, adeguata da 144, limitata da 54, molto bassa sotto. Il giudizio usa la più alta degli ultimi 15 secondi: a riposo la scheda la abbassa da sola | scheda, ogni secondo. Accanto, la velocità vera attesa: da metà a due terzi |
| Risposta del router (ms) | mediana degli ultimi 15 secondi: pronta fino a 20, lenta fino a 50, molto lenta oltre. **Ambra o rosso solo se intanto si perde qualcosa**: il router risponde quando ha tempo (sopralluogo, guida `wifi-stanza-per-stanza`) | 5 ping al secondo |
| Regolarità delle risposte (jitter, ms) | sotto 10 regolari, sotto 30 irregolari, da 30 molto irregolari | stessi ping |
| Risposte perse (%) | fino a 1 bene, sotto 5 qualcuna, da 5 troppe | stessi ping |
| Invii ripetuti (%) | fino a 10 normali, fino a 20 tanti, oltre troppi (7signal, Cisco) | contatori della scheda, §7.3 |
| Annunci arrivati (su 10) | nessun giudizio: non c'è una soglia affidabile | sensore |
| **Chi altro parla?** | | |
| Reti forti sul tuo canale (oltre -75 dBm) | 0 libero, 1-3 condiviso (nota, non avviso), 4 o più affollato: attenzione, ma solo nota se l'access point dichiara il canale occupato fino al 40 % | elenco delle reti: `cochannel` dopo aver tolto con `siblingOf` le altre reti degli stessi access point, come l'analisi |
| Canale occupato (%) | fino a 40 scorrevole, fino a 70 trafficato, oltre intasato | dichiarato dall'access point (BSS Load) |
| Dispositivi collegati | nessun giudizio | dichiarato dall'access point |
| Canale, larghezza, banda | come nell'analisi. **A 5 GHz**, canali da 52 a 144: «canale radar: se l'access point sente un radar deve spostarsi e la rete resta muta per un minuto o più» | scheda ed elenco delle reti |
| **È protetta?** | | |
| Protezione | come nell'analisi | annunci dell'access point |
| Protezione degli ordini (PMF) | assente: da sistemare. Supportata o obbligatoria: bene | annunci dell'access point |
| Ordini di disconnessione (in 10 secondi) | oltre 20 «a raffica» (scelta di Polaris, da tarare con il sensore) | sensore |

Sulle reti forti l'analisi è più severa (1-3 attenzione, 4 o più problema) perché vede un momento solo. Qui c'è l'occupazione
in diretta, che è la misura più diretta, e decide lei.

Ogni valore con una scala mostra una **scala viva**: i gradini, il punto di adesso e la traccia dei 40 secondi prima. In
fondo a ogni risposta un collegamento alla guida.

### 6.5 La scia

Sotto la scena, gli ultimi **5 minuti** (300 letture): il segnale sopra, il rumore sotto se c'è il sensore; in mezzo si vede
il margine. Le cadute sono colonne rosse, i cambi di access point colonne azzurre, le ricerche delle reti una fascia grigia.
Trascinando, tutta la pagina torna a quel momento: «38 secondi fa, torna in diretta». Da tastiera: frecce, Pag su e giù,
Inizio e Fine.

### 6.6 Quando manca qualcosa

| Situazione | Che cosa dice la pagina |
|---|---|
| Nessuna scheda Wi-Fi | «Questo PC non ha una scheda Wi-Fi.» Con il sensore collegato, resta la vista «Canali» |
| Servizio WLAN spento o assente | Il messaggio che Polaris usa già: «il servizio Configurazione automatica WLAN (WlanSvc) non è attivo» |
| Scheda spenta o mai collegata | «Il PC non è collegato al Wi-Fi.» La lettura continua e la pagina si accende da sola quando si collega. «Canali» funziona se Windows dà l'elenco |
| Windows nega la posizione | Il testo che Polaris usa già (`LocationHint`), con i passi in Impostazioni |
| Il router non ha mai risposto ai ping | «Non misurata: il router non risponde ai ping.» Nessun giudizio e nessuna perdita, come nel sopralluogo |
| Il router rispondeva e adesso tace | È un problema vero: «Il router ha smesso di rispondere.» (riga 9), come nel sopralluogo quando risponde in un'altra stanza |
| Il driver non tiene i contatori | «Non misurato: il driver di questa scheda non li conta.» |
| L'access point non dichiara occupazione e dispositivi | «Non misurato: questo access point non lo dichiara.» |
| L'ultima ricerca riuscita ha più di 90 secondi | I valori dell'elenco restano scritti con la loro età («letto 2 minuti fa»), senza giudizio e fuori dalla frase |
| Programma chiuso o agente fermo | Il messaggio che le altre pagine usano già |

### 6.7 Aspetto

- **La pagina «In diretta» è scura in tutti e due i temi**, come lo schermo di un cinema: la luce si vede solo sul buio. Il
  resto di Polaris segue il tema scelto. Fondo `#020a18`, testo `#eaf3ff`, testo secondario `#a9b8cd`: contrasto AA.
- Caratteri di Polaris: Saira leggero per la frase, i titoli e i numeri; Inter per il resto.
- Da 860 px in su la scena riempie la pagina e il testo sta a sinistra; sotto, la scena resta ferma in alto e il testo
  scorre. Nella finestra di Polaris vale quasi sempre il primo caso.
- **Movimento ridotto** o **grafica leggera** (`core/src/ui/fx.ts`): la scena non si anima, si ridisegna a ogni lettura.
- **Senza WebGL**: restano frase, risposte, scale e scia. Nessun valore vive solo nel disegno.
- Tutto da tastiera; bersagli da 44 px; la scena ha un testo alternativo.
- Le forme (access point, PC) vengono da `core/src/ui/apertura/modelli.ts`. La luce dell'anteprima è un motore WebGL 2 di
  circa 370 righe (`luce.js`); quello dell'apertura è WebGL 1 (`rete.ts`). Chi costruisce prova prima ad allargare quello
  dell'apertura: due motori uguali in Polaris non servono. In ogni caso è codice nuovo da contare nel piano.

### 6.8 Dati dimostrativi

In modalità dimostrativa la pagina funziona con letture simulate, dette tali, che partono dai dati che ci sono già. Casa
(-71 dBm, canale al 62 %) mostra il canale affollato; Clinica (-76 dBm, un altro access point a -58) mostra l'access point
lontano e poi il cambio. I simulatori dell'anteprima (`simula.mjs`) sono il punto di partenza.

## 7. Da dove vengono i dati (prima consegna)

### 7.1 Chi fa che cosa

| Pezzo | Compito |
|---|---|
| `windows/internal/survey` | Un'**apertura nuova** della scheda, accanto a `openRadio`: quella di oggi rifiuta un PC non collegato e legge il gateway una volta sola. La nuova accetta la scheda scollegata e rilegge il gateway quando il PC si collega |
| `windows/internal/diretta` (nuovo) | Un lavoro che legge e basta, senza giudizi. Usa l'interfaccia `survey.Radio`, più i contatori e le notifiche; si prova con una radio finta |
| `windows/internal/winapi`, `windows/internal/wlan` | Chiamata e lettura di `WLAN_STATISTICS`; notifiche ACM |
| `windows/internal/server/diretta.go` (nuovo) | API e blocchi con gli altri lavori, sul modello di `survey.go` |
| `core/src/engine/diretta.ts` (nuovo) | Dalle letture ai valori, alle risposte e alla frase. Funzioni pure, con test. Non entra in `engine.js` |
| `core/src/ui/diretta/` (nuovo) | Pagina, scena, scale, scia |

Vale il principio di Polaris: le sonde misurano, il motore interpreta. Ogni lettura porta i dati grezzi del suo secondo
(tempi dei ping, valori dei contatori, se c'era una ricerca in corso); **le finestre di 15 secondi le calcola il motore**.

### 7.2 Che cosa si legge e ogni quanto

- **Ogni secondo**: collegamento, segnale, velocità, canale, access point (`Link`). Da Windows 11 24H2 questa lettura usa il
  permesso della posizione: finché la pagina legge, l'icona della posizione può restare accesa vicino all'orologio. La pagina
  lo dice.
- **Ogni 200 ms**: un ping al gateway della scheda Wi-Fi, solo verso indirizzi privati, come nel sopralluogo.
- **Dopo ogni ricerca** (§7.4) e poi ogni 5 secondi: l'elenco delle reti che Windows ha già (`Networks`). Da qui vengono i
  vicini, l'occupazione, i dispositivi, la protezione e l'età di ogni voce.
- **Quando succede**: le disconnessioni, dalle notifiche ACM di `WlanRegisterNotification`: servono a contare anche quelle
  più corte di un secondo. La funzione chiamata da Windows copia il codice e torna subito. Se la registrazione non riesce si
  va avanti senza. **Il motivo** Microsoft lo garantisce solo per i collegamenti non riusciti
  ([WLAN_CONNECTION_NOTIFICATION_DATA](https://learn.microsoft.com/windows/win32/api/wlanapi/ns-wlanapi-wlan_connection_notification_data)):
  se arriva un codice diverso da zero la pagina aggiunge il testo di Windows (`WlanReasonCodeToString`), altrimenti non dice
  niente. Le notifiche MSM no: chiedono un permesso in più.

### 7.3 Invii ripetuti

`wlan_intf_opcode_statistics`: aumento di `ullRetryCount` diviso aumento di `ullTransmittedFrameCount`, sommando i contatori
di tutti i PHY, sugli ultimi 15 secondi. Se in 5 secondi i frame trasmessi non aumentano, mentre i ping partono, il driver
non tiene i contatori: «non misurato». Con meno di 50 frame trasmessi nella finestra: «non misurato: troppo poco traffico».
Che i driver li riempiano davvero **non è verificato** (ricerca): si vede sul PC di Giovanni.

### 7.4 La ricerca delle reti

**All'avvio, insieme alla prima lettura, poi ogni 60 secondi e con il pulsante «Cerca di nuovo».** Senza ricerche Windows, da
collegato, può non aggiornare più l'elenco: i vicini sparirebbero e la pagina direbbe «canale libero» a torto. Più spesso no:
ogni ricerca (fino a 4 secondi) rallenta la rete, e può far cambiare access point al PC prima del solito, cioè nascondere
proprio il difetto che si sta cercando.

Durante la ricerca vale l'elenco di prima, perché Windows può svuotarlo mentre cerca; le letture sono segnate e la pagina
scrive «Cerco le reti». Il confronto tra access point usa l'ultima ricerca e la frase lo dice («all'ultima ricerca, arrivava
a -56»).

### 7.5 API

| Chiamata | Risposta |
|---|---|
| `POST /api/wifi/diretta` | 202; 409 con il motivo se è in corso un altro lavoro; 501 se la lettura non c'è |
| `GET /api/wifi/diretta?dopo=<n>` | stato, letture con numero maggiore di `n`, elenco delle reti se è cambiato |
| `POST /api/wifi/diretta/cerca` | 202; 409 se non è attiva o sta già cercando |
| `DELETE /api/wifi/diretta` | ferma |

- La pagina chiede una volta al secondo. **Se nessuno chiede per 15 secondi il lavoro si ferma da solo.** Durata massima 60
  minuti. Il server tiene le ultime 300 letture.
- Le letture hanno un tipo loro, uguale in Go e in TypeScript. **Non entrano nello Scan**: niente schema nuovo, niente in
  `s.last`, in `/api/scan` o nei rapporti.
- Ordine dei blocchi: come `startSurvey` (`mu`, `benchMu`, `invMu`, `speedMu`, `survey.mu`), con il lucchetto nuovo per
  ultimo. Il caso si aggiunge a `exclusive_test.go`.

## 8. Il sensore (seconda consegna)

Ha un suo piano, che si scrive quando la scheda è arrivata. Qui c'è quello che serve per non sbagliare la prima.

- **Scheda**: XIAO ESP32-C5 di Seeed Studio, con la sua antenna. 2,4 e 5 GHz, un canale alla volta. Nella documentazione
  ESP-IDF 5.5.1 il chip dichiara segnale e **rumore** per ogni frame ricevuto (`noise_floor` in `esp_wifi_he_types.h`,
  `SOC_WIFI_SUPPORT_5G` in `soc_caps.h`): è la conferma che mancava alla ricerca.
- **Programma del sensore**: in C con ESP-IDF, cartella nuova del repository. Ascolto promiscuo con il filtro sui soli frame
  di gestione. Dagli annunci e dalle risposte alle ricerche legge i campi pubblici; deauth e disassoc li conta. Tutto il
  resto lo scarta nel sensore, senza mandarlo al PC.
- **Turni**: 8 secondi su 10 sul canale del PC, 2 in giro sugli altri canali (120 ms ciascuno, più di un intervallo tra due
  annunci). Con la vista «Canali» aperta, metà e metà. Così i vicini si aggiornano di continuo e il PC non cerca più.
- **Collegamento**: porta seriale USB. Windows carica il driver da solo (`Usbser.sys`). Una riga JSON al secondo; Polaris
  manda al sensore il canale e l'access point da seguire. Nessuna libreria nuova in Polaris: si usano le API seriali di
  Windows.
- **Prima di partire** una conferma scritta: la rete è del cliente o c'è il suo permesso.
- **Il primo caricamento del programma** nel sensore si fa dal PC di Giovanni con lo strumento di Espressif, con il suo OK.
- **Prima di fidarsi, da provare sulla scheda vera**: che il rumore dichiarato sia sensato; un difetto segnalato da un utente
  (il tipo di frame dato dal chip non sempre coincide con quello scritto nel frame); quanti annunci si perdono in condizioni
  normali; il conteggio dei deauth scollegando un telefono dalla propria rete, senza trasmettere nulla di falso.
- **Limiti da scrivere nella pagina**: il rumore è quello che c'è dove sta il sensore, non dentro l'antenna del PC; a 6 GHz
  il sensore non sente; con la PMF attiva gli ordini di disconnessione veri sono cifrati e possono non essere contati.

## 9. Privacy e limiti

Dalla ricerca §6 (non è un parere legale).

- Solo reti del cliente, o con la sua autorizzazione.
- Mai frame costruiti. Mai frame dati. Mai contenuti.
- Nessun indirizzo MAC nella pagina: gli access point della propria rete si chiamano AP A, AP B; delle altre reti si vede il
  nome, che è pubblico, il canale e il segnale. Le reti nascoste sono «rete nascosta».
- Niente su disco. Alla chiusura le letture spariscono. I nomi delle reti vicine non entrano in nessun rapporto.
- I test e la CI non stampano nomi di reti né indirizzi.

## 10. Guide

Ogni valore va spiegato in una guida (`CLAUDE.md`). Voci nuove nella base di conoscenza e nella guida del capitolo Wi-Fi:
invii ripetuti, regolarità delle risposte, canali radar. Con la seconda consegna: annunci dell'access point e ordini di
disconnessione, e si correggono i tre punti che oggi dicono, giustamente, che Polaris non può misurare il rumore
(`kb/metrics.ts`, voce `wifi.rssi`; `guides/wifi.ts`, due volte). Le frasi delle videoguide (`video.ts`) non si toccano.

## 11. Come si prova

| Dove | Che cosa |
|---|---|
| Test in Go | Lettura di `WLAN_STATISTICS` e delle notifiche con byte finti; il lavoro con una radio finta: PC scollegato all'avvio, cambio di access point, cadute lunghe e corte, posizione negata, contatori fermi, ricerca in corso, elenco svuotato durante la ricerca, fine dopo 15 secondi senza richieste; 202, 409, 501; niente nello Scan |
| Test in TypeScript | Ogni soglia sul suo confine; ogni riga del §6.3; «Va tutto bene» mai accanto a un valore ambra o rosso, anche con letture a caso; la frase che non balla; «non misurato» per ogni valore |
| Test della pagina | Ogni riga del §6.6, tastiera, movimento ridotto, senza WebGL |
| Chromium | Fotografie a 1200×800, 950 e 390 px, tema chiaro e scuro |
| CI su Windows | La macchina non ha il servizio WLAN: la pagina riceve «il servizio Configurazione automatica WLAN (WlanSvc) non è attivo» e nessun errore interno |
| PC di Giovanni | **Serve che il PC sia collegato a un Wi-Fi**: oggi è scollegato e la posizione è spenta. Confronto con `netsh wlan show interfaces`, contatori della Intel BE200, una passeggiata con il segnale che cala |

Quello che non si riesce a provare finisce in `docs/VERIFICHE.md`, come sempre.

## 12. Quanto è grande

Un progetto in due consegne. La prima tocca la lettura (Go), il motore, la pagina con la sua luce e le guide: una dozzina di
compiti. La seconda ha un piano suo. Versione: sta nella 0.15.0 «Rete» (`docs/PIANO.md`), ma il codice entra nel branch
appena è pronto.

## 13. Scelte di Claude da guardare

1. La pagina sta dentro «Wi-Fi» come seconda scheda, non nel menu.
2. La lettura parte da sola aprendo la scheda e si ferma quando si esce. Il Monitor dei ping invece continua: qui no, per non
   scontrarsi con l'analisi e i test.
3. Niente si salva e niente entra nel rapporto.
4. I nomi delle reti vicine si vedono, ma solo in questa pagina. (L'elenco delle reti in «Analisi» li mostra già oggi.)
5. Le reti vicine si cercano ogni minuto e quando lo si chiede. Ogni ricerca rallenta la rete per qualche secondo.
6. La pagina è scura anche con il tema chiaro.
7. Il sensore guarda solo i frame di gestione. Per misurare da sé quanto è occupato un canale dovrebbe contare anche i frame
   dati degli altri: non lo fa, e per l'occupazione resta il valore dichiarato dall'access point.
8. Oltre 20 ordini di disconnessione in 10 secondi la pagina parla di attacco: numero da tarare con il sensore vero.

## 14. Che cosa non si sa ancora

- Se il driver della Intel BE200 riempie i contatori degli invii ripetuti.
- Quanti access point dei clienti dichiarano l'occupazione del canale.
- Ogni quanto il driver aggiorna da solo l'elenco delle reti, e se durante un cambio di access point Windows segnala una
  disconnessione: la regola delle cadute (§6.3) funziona in tutti e due i casi.
- Se il rumore dato dal sensore è affidabile: si vede solo con la scheda in mano.
- Con il Wi-Fi 7 e più collegamenti insieme, Windows ne racconta uno solo: la pagina mostra quello.
