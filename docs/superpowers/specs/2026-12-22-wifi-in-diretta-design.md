# STARNET Polaris: «Wi-Fi in diretta»

Progetto del 22/12/2026. Riletto da un revisore indipendente, che ha controllato le citazioni nel codice; le sue osservazioni sono già qui dentro.

Stato: la prima consegna è costruita (23/12/2026, piano `plans/2026-12-23-wifi-in-diretta.md`), perché Giovanni ha scelto «Sensore e pagina» e poi ha
chiesto di completare tutto. **Questo documento però non l'ha ancora letto**: quello che non gli va si cambia. I punti cambiati costruendo sono segnati
«[piano, 23/12]»; quelli cambiati dopo la revisione indipendente, «[revisione, 23/12]».

- Ricerca con le fonti: `2026-12-21-wifi-monitor-ricerca.md` (qui «ricerca §N»).
- Anteprima da toccare, con dati finti: https://claude.ai/artifact/GFh1VWGUF8XkdTGRZr3Hof. I sorgenti sono in
  `2026-12-22-disegno-unico/` (vedi il suo `LEGGIMI.md`).
- **[23/12]** Il disegno unico di Polaris è approvato ed è dentro il programma (`2026-12-22-disegno-unico-design.md`): il Wi-Fi in diretta è la
  costellazione dell'antenna che si muove da sola. §1, §5, §6.1, §6.2, §6.5, §6.7, §7.1, §12 e §13 sono riscritti su quel disegno. Dati, giudizi,
  frase, blocchi, sensore e privacy sono quelli di prima.

## 1. In breve

- La pagina «Wi-Fi» diventa viva: la costellazione dell'antenna legge il Wi-Fi **una volta al secondo**. Le quattro stelle restano Segnale, Canale,
  Velocità e Protezione, e cambiano forma mentre ci si sposta. Ogni cosa che si vede è un valore misurato.
- In alto, una frase dice **che cosa succede adesso, perché e che cosa fare**, con i numeri veri. Toccando una stella ci si vola dentro, come nelle
  altre pagine: valore, scala con le soglie, disegno, spiegazione.
- In basso, la striscia del tempo diventa quella degli ultimi 5 minuti: trascinandola la pagina torna a quel secondo.
- **Prima consegna**: la pagina con la scheda Wi-Fi del PC. **Seconda consegna**: il sensore XIAO ESP32-C5 attaccato alla
  porta USB, che aggiunge quello che Windows non dice: rumore, margine sul rumore, annunci persi, ordini di disconnessione.

## 2. Perché

Il 21/12 Giovanni (STARNET) ha chiesto: «Lavora su modalità monitor per analisi della rete wifi, trova online i riferimenti
di come farlo e come attuarlo con spiegazione live dei valori etc». La modalità monitor su Windows dipende dal driver, e
quello della sua scheda (Intel BE200) non la offre. Il 22/12, tra una chiavetta e un sensore, ha scelto il sensore: la pagina
«funziona subito con la scheda del PC e poi mostra anche i dati del sensore».

Chi la usa: il tecnico davanti al cliente, con il portatile in mano, che cammina o tocca l'access point e guarda che cosa
cambia. La spiegazione serve a lui per decidere e al cliente per capire.

L'aspetto è quello approvato da Giovanni il 22/12 per tutta Polaris.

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
- La voce.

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
| **A. La costellazione dell'antenna, viva** (scelta) | Le quattro stelle della pagina Wi-Fi si riscrivono ogni secondo; una frase; dentro ogni stella il suo disegno | È il disegno approvato. La causa si vede guardando: è la stella che si gonfia. Stelle, disegni, scale e striscia ci sono già |
| B. Una scena a parte, con access point, PC e onde | La prima anteprima, a cono | Giovanni l'ha scartata |
| C. Un riquadro per valore | Dieci riquadri con numero, giudizio e grafico | È il «design standard» che non vuole, e non dice quale valore causa il problema |
| D. Solo le righe e la striscia | Quello che resta di A senza WebGL | Serve comunque, e c'è già; da solo non basta |

## 6. La pagina

### 6.1 Dove sta e quando legge

- Nella pagina «Wi-Fi», senza schede nuove. I fogli sotto le stelle (stanze, access point, spettro, reti, collegamento) restano, coi dati dell'analisi.
- La lettura **parte da sola aprendo la pagina**, come nell'anteprima. Tra i comandi c'è l'interruttore **«In diretta»**, fatto come «Suoni»: la ferma e
  la riprende. Accanto al nome del PC, dove oggi sta la data dell'analisi, si legge «in diretta» oppure «analisi delle 10:42»: si sa sempre da dove
  vengono i numeri.
- Se è in corso l'analisi le stelle aspettano, e la lettura parte quando finisce.
- Finisce uscendo dalla pagina, chiudendo Polaris, o da sola dopo 60 minuti. Non resta attiva di nascosto: così non si scontra con i test.
- «Rifai l'analisi», «Misura qui» e i test fermano prima la lettura, che riprende quando hanno finito. **[piano, 23/12]** La ferma l'agente, non la
  pagina: ogni lavoro che la falserebbe la chiude quando parte, anche da un'altra finestra. **[revisione, 23/12]** Se in quel momento la scheda cerca le reti,
  l'analisi, la misura di una stanza e il test di Internet aspettano che abbia finito, al massimo sei secondi: prima partivano subito, coi tempi
  falsati. La pagina scrive il motivo
  («è partita un'analisi») e la riaccende da sola quando il lavoro è finito. Dopo un'ora, invece, si spegne l'interruttore: riparte solo se lo si tocca.
- Le letture già fatte restano in memoria finché Polaris è aperto: tornando sulla pagina la striscia c'è ancora, con un vuoto.

### 6.2 La scena

È la costellazione dell'antenna che c'è già: l'access point da una parte, questo PC dall'altra, in mezzo tre bande di polvere. In diretta:

| Che cosa si vede | Che cosa vuol dire |
|---|---|
| La forma di ogni stella: quattro punte, tonda, gonfia, spenta | Il giudizio peggiore dei suoi valori, adesso |
| Quanta luce hanno le tre bande | Il segnale, in dBm. **[piano, 23/12]** Si spengono prima quelle lontane dall'antenna, come nel simbolo del Wi-Fi |
| Le perle di luce tra access point e PC: quante sono | La velocità del collegamento. **[piano, 23/12]** Vanno dall'antenna alla stella Velocità |
| Quanto corrono le perle | La risposta del router. **[piano, 23/12]** Se il router smette di rispondere si fermano. **[revisione, 23/12]** Anche se la rete non ha dato un router al PC; se non si può misurare vanno a passo fisso |
| Le perle che si spengono a metà e ripartono | Gli invii ripetuti |
| Le bande che ogni tanto diventano ambra, e le perle che aspettano | **[revisione, 23/12]** Quanto tempo il canale è occupato, compreso il traffico della propria rete: di chi è, dall'occupazione non si sa |
| Le bande spente | Il PC è scollegato |

Dentro le stelle, i disegni che ci sono già (`cielo/disegni.ts`), coi valori del secondo:

| Stella | Che cosa si vede |
|---|---|
| **Segnale** | L'antenna al centro e il PC, una stella tanto più lontana quanto è debole il segnale: camminando si sposta, e lascia la scia degli ultimi 40 secondi. Un altro access point della stessa rete e banda, più forte di almeno 8 dB (**[revisione, 23/12]** all'ultima ricerca e anche adesso), è una seconda antenna coi suoi dBm. **[piano, 23/12]** La scia gira piano attorno all'antenna, così resta leggibile anche da fermi, e si interrompe dove mancano le letture. Col sensore, il rumore è una foschia che sale da terra |
| **Canale** | La banda in uso, una nebulosa per rete, la propria azzurra; quelle che le si sovrappongono davanti, col nome; la cascata scorre accesa per il tempo in cui il canale è occupato. È quella che prima si chiamava vista «Canali» |
| **Velocità** | Il fiume di stelle: più Mbit/s, più corsie; una cometa per ogni risposta del router; quelle perse si spengono in viaggio |
| **Protezione** | La cupola di stelle: **[revisione, 23/12]** intera se va tutto bene, più di metà in meno se c'è qualcosa da sistemare, spenta se la rete non è protetta. Col sensore, ogni ordine di disconnessione è una cometa rossa che la colpisce |

Le quattro stelle rispondono alle quattro domande del §6.4: Segnale «Arriva forte?», Canale «Chi altro parla?», Velocità «Quanto corre?», Protezione «È
protetta?».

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
| 13 | Niente di tutto questo | «Va tutto bene.» **[revisione, 23/12]** Se router, reti qui attorno o protezione non sono misurati: «Quello che si misura va bene.», e che cosa manca |

I testi completi sono in `valori.mjs` dell'anteprima, uno per caso; `prova-frase.mjs` li stampa e controlla le regole qui sotto,
anche con 40.000 letture a caso.

Regole:
- **Se un sintomo è più grave della causa**, la frase resta quella della causa, il perché dice il sintomo e il colore è il
  suo: «Il segnale è sufficiente: -70 dBm. Il router non risponde a 8 prove su 100.»
- **«Va tutto bene» esce solo se nessun valore è ambra o rosso.** È un test. **[revisione, 23/12]** E solo se quello che conta è stato misurato davvero.
- **[revisione, 23/12]** **Un router che non risponde più è sempre la frase** («Il router ha smesso di rispondere.»): la causa, se si vede, passa nel perché. Prima,
  dopo una pausa della lettura, il router spento poteva restare sotto un «Va tutto bene».
- **[revisione, 23/12]** **Il PC collegato a una rete che non gli dà un router** ha una frase sua: «Il PC è collegato, ma la rete non gli ha dato un router.»
- **[revisione, 23/12]** **Il canale occupato non accusa i vicini**: nel conto c'è anche il traffico della propria rete, e la frase lo dice. Gli altri access point
  della propria rete sullo stesso canale si contano, e si chiamano per quello che sono. Il consiglio tiene conto dei canali radar e della larghezza.
- Una causa nuova deve reggere **due letture di fila** e la frase vecchia deve essere rimasta almeno **3 secondi**. I fatti
  invece si dicono subito. I numeri dentro la frase si aggiornano a ogni lettura.
- **[piano, 23/12]** Vicino a un gradino del segnale (meno di 3 dB sopra) stella e frase migliorano solo dopo **dieci letture**; il peggio non aspetta.
  Da fermi il segnale va e viene di qualche dB, e a -72 il giudizio cambiava ogni due secondi.
- **Una caduta** sono tre letture di fila senza collegamento. Una o due possono essere un cambio di access point (il
  sopralluogo tollera le stesse due): la frase resta quella di prima. Conta anche una disconnessione più corta, se la segnala
  Windows (§7.2) e il PC torna sullo stesso access point.
- **Se prima di cadere il segnale era sotto -72 dBm** la colpa è della distanza, e la frase lo dice (**[revisione, 23/12]** di ogni caduta conta il segnale che
  c'era prima di quella; se alcune sono lontane e altre no, «la distanza da sola non le spiega»). Altrimenti dice che non è
  la distanza e, senza sensore, che chi ha chiuso non si vede.
- **La colpa si dà solo a quello che si è misurato.** Senza sensore nessuna frase esclude il rumore: dove serve aggiunge «Un
  disturbo nell'aria, da qui, non si vede.»
- Il lettore di schermo sente la frase solo quando cambia, non a ogni numero.
- Le letture fatte durante una ricerca delle reti (§7.4) non contano per risposta del router, perdite e invii ripetuti.
- Se cambia la rete (un altro nome) le finestre ripartono da zero e la striscia segna il punto.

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
fondo a ogni risposta un collegamento alla guida. **[revisione, 23/12]** Il passo del piano d'azione qui non c'è: è dell'analisi, e può parlare di un'altra misura o
di un'altra rete. Resta nella pagina «Piano».

### 6.5 La striscia del tempo

È quella che c'è già (`cielo/tempo.tsx`), con le letture al posto delle analisi: gli ultimi **5 minuti**, 300 letture, una fila di puntini per stella.
Si vede quando il segnale ha ceduto e quale stella ha ceduto prima. Le cadute sono vuoti. **[piano, 23/12]** Le ricerche delle reti non si segnano: sulla
striscia si leggevano come guasti; mentre cerca lo scrive la pagina. Trascinandola, o con le
frecce, Pag su e giù, Inizio e Fine, tutta la pagina torna a quel secondo: «38 secondi fa». «Adesso» riporta alla diretta.

Con la lettura spenta la striscia torna quella delle analisi passate. Le letture non finiscono mai in `storico.json`.

### 6.6 Quando manca qualcosa

| Situazione | Che cosa dice la pagina |
|---|---|
| Nessuna scheda Wi-Fi | «Questo PC non ha una scheda Wi-Fi.» Con il sensore collegato, resta accesa la stella Canale |
| Servizio WLAN spento o assente | Il messaggio che Polaris usa già: «il servizio Configurazione automatica WLAN (WlanSvc) non è attivo» |
| Scheda spenta o mai collegata | «Il PC non è collegato al Wi-Fi.» La lettura continua e la pagina si accende da sola quando si collega. **[piano, 23/12]** Le quattro stelle dicono «Non in uso»: l'elenco delle reti attorno è già nel foglio dello spettro |
| Windows nega la posizione | Il testo che Polaris usa già (`LocationHint`), con i passi in Impostazioni |
| Il router non ha mai risposto ai ping | «Non misurata: il router non risponde ai ping.» Nessun giudizio e nessuna perdita, come nel sopralluogo |
| Il router rispondeva e adesso tace | È un problema vero: «Il router ha smesso di rispondere.» (riga 9), come nel sopralluogo quando risponde in un'altra stanza |
| **[revisione, 23/12]** La rete non ha dato un router al PC | La frase lo dice, stella Velocità «Senza router», attenzione: di solito è il DHCP che non risponde |
| **[revisione, 23/12]** Il proprio access point non è nell'elenco delle reti | I valori del canale e della protezione sono «Non misurato», con il motivo: non si giudica un canale senza sapere quale |
| **[revisione, 23/12]** Da dieci secondi non arriva una lettura | La pagina torna alle stelle dell'analisi e scrive che Windows non risponde |
| Il driver non tiene i contatori | «Non misurato: il driver di questa scheda non li conta.» |
| L'access point non dichiara occupazione e dispositivi | «Non misurato: questo access point non lo dichiara.» |
| L'ultima ricerca riuscita ha più di 90 secondi | **[piano, 23/12]** I valori che vengono dall'elenco sono «Non misurato», con il motivo: un numero vecchio accanto a quelli del secondo confonde |
| Programma chiuso o agente fermo | Il messaggio che le altre pagine usano già |

### 6.7 Aspetto

È quello di tutta Polaris, senza eccezioni (`2026-12-22-disegno-unico-design.md`, §7 e §10): polvere di stelle, segni con forma e parole, i due temi (nel
chiaro il cielo è una carta stampata), «Luce rossa», tastiera, bersagli da 44 px. Un solo motore di luce, `cielo/luce.ts`.

- I valori scorrono, non saltano: la scena va verso il numero nuovo in meno di un secondo. Il numero scritto cambia subito.
- **Movimento ridotto** o **grafica leggera**: il cielo è fermo e si ridisegna a ogni lettura.
- **Senza WebGL**: restano frase, righe, scale e striscia. Nessun valore vive solo nel disegno.
- Il limite resta quello di tutte le pagine: 2 millesimi di processore a fotogramma.
- I suoni sono quelli che ci sono: una stella che peggiora o guarisce suona la sua nota, al massimo una ogni 3 secondi.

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
| `core/src/ui/diretta.ts` (nuovo) | Chiede le letture all'agente, una volta al secondo, e tiene le ultime 300: come `monitor.ts` per i ping |
| `core/src/ui/cielo/` | `stelle.ts`: le quattro stelle da una lettura, coi disegni e le scale che ci sono già. `disegni.ts`: scia del PC, secondo access point, comete perse. `cielo.ts`: perle e bande mosse dai valori. `tempo.tsx`: letture al posto delle analisi |

Vale il principio di Polaris: le sonde misurano, il motore interpreta. Ogni lettura porta i dati grezzi del suo secondo
(tempi dei ping, valori dei contatori, se c'era una ricerca in corso); **le finestre di 15 secondi le calcola il motore**.

### 7.2 Che cosa si legge e ogni quanto

- **Ogni secondo**: collegamento, segnale, velocità, canale, access point (`Link`). Da Windows 11 24H2 questa lettura usa il
  permesso della posizione: finché la pagina legge, l'icona della posizione può restare accesa vicino all'orologio. La pagina
  lo dice.
- **Ogni 200 ms**: un ping al gateway della scheda Wi-Fi, solo verso indirizzi privati, come nel sopralluogo. **[piano, 23/12]** A raffiche di cinque, una
  per lettura; le risposte arrivano nella lettura dopo, o in quella ancora dopo se il router tarda. **[revisione, 23/12]** Partono dall'indirizzo della scheda
  Wi-Fi ([IcmpSendEcho2Ex](https://learn.microsoft.com/windows/win32/api/icmpapi/nf-icmpapi-icmpsendecho2ex)): con cavo e Wi-Fi nella stessa rete Windows
  avrebbe scelto il cavo, e si misurava quello. Vale anche per «Misura qui».
- **Dopo ogni ricerca** (§7.4) e poi ogni 5 secondi: l'elenco delle reti che Windows ha già (`Networks`). Da qui vengono i
  vicini, l'occupazione, i dispositivi, la protezione e l'età di ogni voce. **[revisione, 23/12]** Si rilegge anche appena cambia l'access point: il numero del canale da
  solo non distingue i 2,4 dai 6 GHz.
- **Quando succede**: le disconnessioni, dalle notifiche ACM di `WlanRegisterNotification`: servono a contare anche quelle
  più corte di un secondo. La funzione chiamata da Windows copia il codice e torna subito. Se la registrazione non riesce si
  va avanti senza. **Il motivo** Microsoft lo garantisce solo per i collegamenti non riusciti
  ([WLAN_CONNECTION_NOTIFICATION_DATA](https://learn.microsoft.com/windows/win32/api/wlanapi/ns-wlanapi-wlan_connection_notification_data)).
  **[piano, 23/12]** Per le disconnessioni quindi non lo dice mai, e non si legge: la pagina non lo promette. Le notifiche MSM no: chiedono un permesso in più.

### 7.3 Invii ripetuti

`wlan_intf_opcode_statistics`: aumento di `ullRetryCount` diviso aumento di `ullTransmittedFrameCount`, sommando i contatori
di tutti i PHY, sugli ultimi 15 secondi. Se in 5 secondi i frame trasmessi non aumentano, mentre i ping partono, il driver
non tiene i contatori: «non misurato». Con meno di 50 frame trasmessi nella finestra: «non misurato: troppo poco traffico».
Che i driver li riempiano davvero **non è verificato** (ricerca): si vede sul PC di Giovanni.

### 7.4 La ricerca delle reti

**All'avvio, insieme alla prima lettura, poi ogni 60 secondi e con il pulsante «Cerca le reti»** ([piano, 23/12]: «di nuovo», la prima volta, non vuol dire niente). Senza ricerche Windows, da
collegato, può non aggiornare più l'elenco: i vicini sparirebbero e la pagina direbbe «canale libero» a torto. Più spesso no:
ogni ricerca (fino a 4 secondi) rallenta la rete, e può far cambiare access point al PC prima del solito, cioè nascondere
proprio il difetto che si sta cercando.

Durante la ricerca vale l'elenco di prima, perché Windows può svuotarlo mentre cerca; le letture sono segnate e la pagina
scrive «Cerco le reti». Il confronto tra access point usa l'ultima ricerca e la frase lo dice («all'ultima ricerca, arrivava
a -56»).

### 7.5 API

| Chiamata | Risposta |
|---|---|
| `POST /api/wifi/diretta` | 202; 409 con il motivo se è in corso un altro lavoro; 501 se la lettura non c'è; **[piano, 23/12]** 503 se la scheda non si apre |
| `GET /api/wifi/diretta?dopo=<n>` | stato, letture con numero maggiore di `n`, elenco delle reti. **[piano, 23/12]** L'elenco c'è sempre, e `scaduta` dice che è passata un'ora. **[revisione, 23/12]** `inizio` dice quando è partita: riaccesa, conta le letture di nuovo da 1 |
| `POST /api/wifi/diretta/cerca` | 202; 409 se non è attiva o sta già cercando |
| `DELETE /api/wifi/diretta` | ferma |

- La pagina chiede una volta al secondo. **Se nessuno chiede per 15 secondi il lavoro si ferma da solo.** Durata massima 60
  minuti. Il server tiene le ultime 300 letture.
- Le letture hanno un tipo loro, uguale in Go e in TypeScript. **Non entrano nello Scan**: niente schema nuovo, niente in
  `s.last`, in `/api/scan` o nei rapporti.
- Ordine dei blocchi: come `startSurvey` (`mu`, `benchMu`, `invMu`, `speedMu`, `survey.mu`), con il lucchetto nuovo per
  ultimo. Le prove sono in `server/diretta_test.go`.

## 8. Il sensore (seconda consegna)

Ha un suo piano, che si scrive quando la scheda è arrivata. Qui c'è quello che serve per non sbagliare la prima.

- **Scheda**: XIAO ESP32-C5 di Seeed Studio. 2,4 e 5 GHz, un canale alla volta. **L'antenna nella scatola è solo per i 2,4 GHz**: per sentire
  anche i 5 ne serve una a doppia banda con attacco U.FL (IPEX). Più un cavo USB-C che porti anche i dati. Nella documentazione
  ESP-IDF 5.5.1 il chip dichiara segnale e **rumore** per ogni frame ricevuto (`noise_floor` in `esp_wifi_he_types.h`,
  `SOC_WIFI_SUPPORT_5G` in `soc_caps.h`): è la conferma che mancava alla ricerca.
- **Programma del sensore**: in C con ESP-IDF, cartella nuova del repository. Ascolto promiscuo con il filtro sui soli frame
  di gestione. Dagli annunci e dalle risposte alle ricerche legge i campi pubblici; deauth e disassoc li conta. Tutto il
  resto lo scarta nel sensore, senza mandarlo al PC.
- **Turni**: 8 secondi su 10 sul canale del PC, 2 in giro sugli altri canali (120 ms ciascuno, più di un intervallo tra due
  annunci). Con la stella Canale aperta, metà e metà. Così i vicini si aggiornano di continuo e il PC non cerca più.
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
invii ripetuti, regolarità delle risposte, canali radar. **[piano, 23/12]** La guida è «Il Wi-Fi in diretta» (`wifi-in-diretta`): spiega la scena e ogni
valore, e ci si arriva da ogni stella; di nuovo c'è solo la metrica degli invii ripetuti (`wifi.retry`), le altre c'erano già. Con la seconda consegna: annunci dell'access point e ordini di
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

Un progetto in due consegne. La prima tocca la lettura (Go), i conti dalle letture alla frase, le quattro stelle e le guide: una decina di compiti, meno di
prima perché scena, scale e striscia ci sono già. La seconda ha un piano suo. Versione: sta nella 0.15.0 «Rete» (`docs/PIANO.md`), ma il codice entra nel
branch appena è pronto.

## 13. Scelte di Claude da guardare

1. Niente scheda nuova: è la pagina «Wi-Fi» che diventa viva. L'analisi resta nei fogli sotto le stelle.
2. La lettura parte da sola aprendo la pagina e si ferma quando si esce. Il Monitor dei ping invece continua: qui no, per non
   scontrarsi con l'analisi e i test. Con Windows 11 24H2 si accende l'icona della posizione vicino all'orologio.
3. Niente si salva e niente entra nel rapporto.
4. I nomi delle reti vicine si vedono, ma solo in questa pagina. (L'elenco delle reti li mostra già oggi.)
5. Le reti vicine si cercano ogni minuto e quando lo si chiede. Ogni ricerca rallenta la rete per qualche secondo.
6. In diretta le stelle dicono come va adesso, e possono non coincidere con l'analisi di dieci minuti fa: in alto è scritto quale delle due si guarda.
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
