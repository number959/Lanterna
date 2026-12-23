# Disegno unico dentro Polaris: progetto

Data: 22/12/2026. Il disegno è approvato da Giovanni («Ok, per i suoni ispirati a Interstellar/ starfield»), con la strada scritta nella
domanda: «Scrivo il progetto e il piano, poi lo porto dentro Polaris». Qui c'è come. L'anteprima da toccare e i sorgenti sono in
`2026-12-22-disegno-unico/`. Le scelte segnate **[scelta di Claude]** non erano nell'anteprima: si cambiano dicendolo.

## 1. Che cosa cambia per chi usa Polaris

- Polaris si apre con il film, e la rete diventa la stella STARNET. La stella scende al suo posto e da lì è l'interfaccia.
- Ogni pagina è una costellazione con quattro stelle: le quattro risposte. Si tocca una stella e ci si entra: il valore, il disegno vivo di quello
  che si misura, che cosa vuol dire, che cosa fare. Si tocca fuori e si torna.
- Il giudizio si vede dalla forma prima che dal colore: quattro punte se sta bene, gonfia e senza punte se no.
- Le schede e le tabelle di oggi restano tutte. Stanno sotto la scena, dentro la stella a cui appartengono: entri in «Disco», scorri e trovi dischi,
  spazio e test del disco.
- Non c'è una seconda interfaccia da scegliere: quella vecchia va via.

## 2. Obiettivi, non obiettivi, che cosa sarebbe un fallimento

**Obiettivi.** Un solo modo di fare per tutte e dodici le pagine; niente di quello che Polaris fa oggi si perde; chi non è tecnico capisce la prima riga;
il tecnico arriva alla tabella in due gesti.

**Non obiettivi.** Il motore, il rapporto di testo, il documento stampabile, il JSON e la riga di comando non cambiano. Il Wi-Fi in diretta ha il suo
progetto (`2026-12-22-wifi-in-diretta-design.md`): qui la pagina Wi-Fi mostra l'analisi e le stanze, poi arriva la lettura al secondo.

**Fallimento.** Un giudizio diverso da quello del rapporto. Un numero inventato. Una funzione di oggi che non si trova più. Una finestra che consuma il
processore mentre si misura il processore.

## 3. Regole che valgono per tutto

1. **La stella non giudica.** Il suo stato è quello peggiore tra i giudizi del motore che le appartengono: critico = problema, avviso = attenzione. Un'informazione
   resta scritta dentro la stella e non la cambia. Nessuna soglia nuova nell'interfaccia.
2. **Niente di inventato.** Quello che non è stato misurato è una stella spenta, con il motivo scritto. I disegni si muovono con i valori veri del rapporto; dove il
   dato manca il disegno lo dice.
3. **Ogni giudizio ha una stella e una frase.** Una prova legge tutti gli identificativi scritti nel motore e fallisce se uno non ha casa.
4. **Tutto quello che si vede nella scena è scritto anche accanto.** La scena è un'immagine per chi usa un lettore di schermo; le righe sono i comandi veri.
5. Restano validi: contrasto WCAG 2.1 AA nei due temi, mai solo il colore, movimento ridotto, niente framework CSS, `fetch` solo in `api.ts`, niente `window` al
   caricamento dei moduli, tastiera (`1`…`9`, `0`, `/`, Esc), l'eccezione di privacy di inventario e trasferimento.

## 4. Com'è fatta una pagina

**La prima schermata.** A sinistra il menu delle dodici costellazioni; accanto la colonna delle parole; il cielo dietro a tutto; in basso a destra la striscia del tempo.
Sotto i 1000 pixel: cielo in alto, parole sotto, barra in fondo che apre il menu. **[revisione, 23/12]** Il cielo resta fermo in alto mentre le parole scorrono; se però la finestra è alta meno di 640 pixel (testo
ingrandito, telefono di traverso) si accorcia e scorre via con la pagina, altrimenti per leggere non resterebbe posto.

**La colonna delle parole.**
- Nome della pagina, di che PC e di quando sono i dati («DESKTOP-SALOTTO, 12 ottobre 14:20» o «rete dimostrativa»), interruttore Cliente e Tecnico.
- La frase: racconta la stella che sta peggio. Sotto, il perché; al Tecnico anche la misura.
- Quattro righe, una per stella: segno, nome, risposta in poche parole, valore.
- I comandi della pagina, sempre nello stesso posto. «Rifai l'analisi» c'è ovunque serva.

**Aperta una stella.** Il numero scritto con la sua luce, il disegno, la scala con il punto dove sta il valore, il perché, la misura, che cosa fare, e il pulsante che porta al passo
del piano. Poi gli altri giudizi della stessa stella, uno per riga. In fondo «Tabelle e strumenti»: porta ai fogli.

**I fogli** (le schede di oggi). Si scorre sotto la prima schermata. Con una stella aperta ci sono i suoi; con nessuna aperta, quelli che non appartengono a una stella (scheda tecnica,
cassetta degli attrezzi, mappa della rete). Il menu resta fermo a sinistra. Stesso contenuto e stesse funzioni di oggi, senza più riquadri: fili sottili, titoli leggeri, niente ombre
né angoli tondi.

**Il menu.** Le dodici figure, spezzate dove c'è un guasto. In fondo «Suoni», «Luce rossa» e «Altro»: tema, grafica leggera, rivedi l'apertura, apri un rapporto, versioni.
**[scelta di Claude]** «Altro» raccoglie quello che oggi è sparso tra barra in alto e piede della barra laterale.

**Salvare.** «Salva il rapporto» nella Panoramica apre le tre forme di oggi: documento da stampare, rapporto di testo, dati JSON.

## 5. Le stelle di ogni pagina

I giudizi del motore vanno così. L'asterisco vale per tutti quelli che cominciano in quel modo.

| Pagina | Stella | Giudizi | Fogli |
|---|---|---|---|
| Panoramica | Internet, Sicurezza, Rete, Computer | il peggiore delle pagine che riassume; toccarla porta alla pagina | tutti i giudizi; misure non riuscite |
| Computer | Avvio | `pc.boot*`, `pc.startup`, `pc.autoruns.*`, `pc.reboot`, `pc.uptime`, `pc.power` | avvio, programmi all'avvio, avvio automatico |
| | Memoria | `pc.ram*`, `pc.memdiag`, `pc.cpuload`, `pc.cpubench`, `pc.procs.unreadable` | processi, test della RAM, velocità |
| | Disco | `pc.space*`, `pc.disk*`, `pc.systemdisk`, `pc.fs`, `pc.events.disk` | dischi, che cosa occupa spazio, velocità |
| | Stabilità | `pc.events.*`, `pc.crash.*`, `pc.apps`, `pc.reliability`, `pc.devices`, `pc.drivers.*`, `pc.gpu`, `pc.battery`, `pc.printers`, `pc.usb.*` | affidabilità, schermate blu, eventi, sensori, dispositivi, USB, stampanti |
| | (nessuna) | | chi è il PC, scheda tecnica, dettagli, cassetta degli attrezzi |
| Wi-Fi | Segnale | `wifi.rssi`, `wifi.band`, `wifi.sticky`, `wifi.roaming`, `wifi.aps`, `wifi.room.*`, `wifi.unavailable` | stanze, access point della rete |
| | Canale | `wifi.cochannel`, `wifi.overlap24`, `wifi.owncochannel`, `wifi.bssload`, `wifi.width`, `wifi.networks` | spettro, reti visibili |
| | Velocità | `wifi.linkrate`, `wifi.phy` | connessione attuale |
| | Protezione | `wifi.security`, `wifi.pmf`, `wifi.wps`, `wifi.mixedsec` | |
| Rete locale | Risposta | `lan.gwlatency`, `lan.gwloss`, `lan.jitter`, `lan.gateway` | tratto PC-router |
| | Cavi | `lan.linkspeed.*` | scheda in uso, tutte le schede |
| | Porte | `lan.switchport`, `lan.vlan1`, `lan.dtp`, `lan.stp` | reti e VLAN |
| | Apparecchi | `lan.neighbors`, `lan.address`, `lan.dupmac`, `lan.subnet`, `lan.ipv6`, `lan.domain`, `infra.inventory*` | inventario della sottorete, dispositivi visti |
| | (nessuna) | | mappa della rete, traffico passo passo |
| Internet e DNS | Sito | `net.latency`, `net.loss`, `net.jitter`, `net.http` | latenza |
| | Percorso | `net.trace`, `net.mtu` | percorso |
| | Nomi (DNS) | `dns.*` | tempi del DNS |
| | Linea | `net.speed*`, `net.bufferbloat` | test di velocità |
| Router e sicurezza | Porte | `router.port*`, `router.web` | il router, i suoi servizi |
| | UPnP | `router.upnp` | dispositivi UPnP |
| | Difese | `sec.firewall`, `pc.av`, `pc.defender`, `pc.threats`, `pc.updates*`, `pc.os`, `pc.win11`, `pc.procs.*` | firewall, antivirus, aggiornamenti, requisiti di Windows 11 |
| | Dati e accessi | `pc.encryption`, `pc.secureboot`, `pc.tpm`, `pc.uac`, `pc.autologon`, `pc.lock`, `pc.accounts`, `pc.rdp`, `pc.backup`, `pc.restore` | protezione dei dati e degli accessi |
| Infrastruttura | Apparati | `lan.snmp.*` | reti e VLAN scoperte |
| | Separazione | `infra.seg`, `lan.vlans` | segmentazione |
| | Servizi | `infra.services`, `infra.cert.*` | servizi critici, certificati |
| | Autovalutazione | `assess.*`, `infra.assessment` | autovalutazione |

Il resto delle pagine non viene dai giudizi:

- **Piano d'azione.** Le quattro stelle sono le prime quattro azioni del piano, nell'ordine del motore. Dentro: attorno al guasto i giudizi che quell'azione sistema (`PlanItem.findings`), poi i passi di
  oggi con i loro pulsanti. «Fatto» usa le spunte di oggi: la stella guarisce e sotto resta scritto «Segnato da te: rifai l'analisi per la conferma». Finite le quattro arrivano le altre. Nei fogli il piano intero.
- **Monitor.** Sito, Nomi (DNS), Operatore, Router: una misura al secondo per ciascuno. La nebbia è la mediana e la variabilità della sessione. «Avvia», «Pausa», «Azzera», «Salva CSV», «Ascolta le risposte».
  Una linea che non si sa misurare (nodo dell'operatore o DNS sconosciuti) è una stella spenta, col motivo; un router o un operatore che ignorano i ping non sono un guasto.
- **Guida.** Il giudizio più grave, tra quelli con una scala, detto in quattro modi, con testi che ci sono già: il valore grezzo, il valore con la sua scala, il verdetto del motore, la frase semplice. Nei fogli tutta la guida di oggi. `/` porta alla ricerca. Guida e Monitor si aprono anche senza un'analisi.
- **Inventario tecnico.** Questo PC, PC salvati, In rete, Foglio Excel. Il disegno è il palazzo: una stanza per ogni «Stanza» del foglio, una colonna di luce per ogni PC. Nei fogli la pagina di oggi.
  «Salva questo PC…» e «Aggiorna Excel» sono comandi della pagina, quindi lì la barra in fondo non c'è; dalle stelle si va alla tabella dei PC e alla rete.
- **Trasferimento dati.** Lettura, Copia, Controllo, Ritorno, dallo stato vero del lavoro: una stella alla volta si riempie, poi resta accesa. Un file rovinato esce di lato al Controllo. Il caricamento su MEGA si vede
  sulla seconda e sulla terza stella (il viaggio e la rilettura). Entrare in una stella apre la scheda giusta, e le tre schede sono anche comandi. Lo stato si segue da ogni pagina: finché un lavoro corre, nel menu la sua
  costellazione batte. Nel cielo non ci sono mai nomi di file, di utenti o l'indirizzo dell'account.

**Differenze dall'anteprima approvata, perché lì i dati erano finti [scelta di Claude]:**
- *Infrastruttura*: carico del firewall, dischi del NAS e ventole del server Polaris non li legge. Le quattro stelle sono le quattro cose che sa dire davvero.
- *Router e sicurezza*: «Firewall» diventa «Difese» (dentro ci sono anche antivirus e aggiornamenti) e «Cifratura» diventa «Dati e accessi».
- *Panoramica*: «Rete di casa» diventa «Rete», perché Polaris va anche nelle cliniche; «Router» diventa «Sicurezza», perché quella punta riassume la pagina «Router e sicurezza» e può parlare di Windows. Sotto le stelle si legge «3 problemi, 17 avvisi», gli stessi numeri del rapporto.
- *Inventario*: il foglio ha le stanze, non i piani. Le stelle sono le quattro cose che Polaris sa: questo PC, i PC salvati, la rete, il foglio Excel.
- *Piano*: le stelle sono numerate e quattro per volta; i consigli sono stelle sane, e «Fatto» si può togliere. **[revisione, 23/12]** Si contano come cose da sistemare solo i guasti, non i consigli; «Fatto» vale per l'analisi in cui è stato segnato: se dopo quella nuova la cosa c'è ancora, torna da fare.
- Il punteggio da 0 a 100 non apre più la pagina: resta nella misura del Tecnico, nel rapporto e nel documento.

## 6. Le parole

`frasi.ts` ha una voce per ogni giudizio del motore: la risposta in poche parole per l'avviso e per il critico («Si sta riempiendo», «È quasi pieno»), la stella a cui appartiene, e se serve il valore breve da scrivere con la luce.
Il resto viene dal motore, senza riscriverlo: il perché è la prima frase del `verdict`, la misura è `title` più `value`, che cosa fare è il titolo dell'azione del piano. Quando una stella sta bene parla la sua misura
principale («Ha spazio», «92 GB liberi su 237»). Se la misura principale manca: «Non misurato» e il motivo preso da `errors`.

Il Cliente vede risposta, valore e perché. Il Tecnico vede anche la misura, i valori sotto le stelle e la fonte.

## 7. Tutto è fatto di stelle

Giovanni, il 22/12 sera: «Migliora pure le altre schermata, in linea con il design che abbiamo stabilito dall' inizio!!!», «Non modificare ovviamente quello che
abbiamo già fatto», «Non perdere di vista il tema delle stelle». La stella della Panoramica resta com'era; le altre undici pagine sono diventate della sua stessa materia.
Il come è **[scelta di Claude]**.

- **Le costellazioni hanno un corpo di luce** (`corpi.ts`), della stessa polvere della stella STARNET: la vera stella STARNET accesa sullo schermo del portatile, tre bande di polvere per il
  Wi-Fi, la casa illuminata da dentro, il globo che gira, lo scudo con la stella, i dodici ripiani dell'armadio, la scia della spunta, l'aurora sotto il battito, le righe del libro, le finestre accese
  del palazzo, il ponte di notte. Ogni stella della pagina accende la polvere che ha vicino: bianca e un poco azzurra se sta bene, del suo colore e in frantumi se sta male.
  Sedici granelli alla volta brillano piano con le quattro punte del marchio.
- **Dentro le stelle** (`disegni.ts`) niente spigoli, griglie o esagoni: polvere, stelle piccole, aurore. Lo scudo è una cupola di diciannove stelle attorno a una stella; le difese sono aurore una
  davanti all'altra; i cavi trecce di polvere; la velocità un fiume di stelle; i certificati colonne di polvere con una stella in cima. Il significato di ogni disegno non è cambiato: è la tabella qui sotto.
- **I nomi** hanno un alone scuro dietro e stanno per intero sopra il loro punto, così si leggono anche sulla polvere e non coprono la stella. Sul Piano due nomi hanno cambiato lato.
- **Dentro una stella** un nome non copre mai il numero scritto con la luce e non finisce a più di tre righe dal suo punto: se non c'è posto non si scrive, e si legge nelle tabelle. Tra gli
  apparecchi se ne leggono al massimo sette, sparsi sulle orbite; «questo PC» c'è sempre. Una stella spenta dice solo il motivo, una volta, senza descrivere un disegno che non c'è.

### I dati che muovono i disegni

| Disegno | Da dove si muove |
|---|---|
| scie (Avvio) | programmi all'avvio attivi, componenti lenti, durata dell'ultimo avvio |
| cristallo (Memoria) | percentuale in uso |
| disco | spazio usato e libero dell'unità peggiore |
| giorni (Stabilità) | schermate blu e arresti con la loro data e ora, ultimi 30 giorni |
| segnale, canale, corsie, scudo (Wi-Fi) | RSSI, reti vicine con canale e forza, velocità negoziata, protezione |
| corde (Risposta) | tempi veri di router e apparecchi (dall'inventario, se c'è) |
| coppie (Cavi) | velocità della scheda: a 100 Mbit/s lavorano due coppie su quattro |
| interruttore (Porte) | switch e porta letti con LLDP o CDP. **[revisione, 23/12]** Quante porte ha lo switch non si sa: si accende solo quella del PC, il resto è polvere |
| stelle (Apparecchi) | un'orbita per apparecchio: piena se risponde, tratteggiata se visto solo di passaggio |
| sito, salti, domande, corsie (Internet) | latenza e perdite, traceroute, tempi del DNS, test di velocità |
| porte, scudo, muro, combinazione (Router) | porte aperte, UPnP, profili del firewall, stato della cifratura |
| unità (Apparati) | apparati letti con SNMP: nome, porte, VLAN |
| recinti (Separazione) **nuovo** | le reti che devono stare separate, e quella che si raggiunge |
| candele (Servizi) **nuovo** | certificati con i giorni che restano |
| gradini (Autovalutazione) **nuovo** | punteggio per area |
| catena, andamento, righe, piano, convoglio | piano, monitor, guida, inventario, trasferimento |

## 8. Il tempo

La striscia c'è solo dove c'è una storia vera:

- **Monitor**: le misure della sessione, un puntino ogni pochi secondi; un guasto di tre secondi si vede anche in dodici ore. Una misura passata resta lì mentre il tempo va avanti.
- **Inventario**: niente striscia **[scelta di Claude]**. Dei PC salvati Polaris tiene solo l'ultima versione: un giorno passato avrebbe numeri sbagliati. Le date sono nella tabella.
- **Panoramica e pagine dell'analisi**: le analisi già fatte su questo PC e su questa rete, fino a 60 giorni. Un punto pieno per ogni analisi; in mezzo puntini spenti, perché tra un'analisi e l'altra Polaris non sa. Trascinare
  salta da un'analisi all'altra: le stelle tornano com'erano quel giorno e la colonna lo dice. Dentro una stella si legge anche come sta adesso. Entrando in una stella della Panoramica si resta in quel giorno;
  cambiando pagina dal menu, o con un'analisi nuova, si torna ad adesso. Le tabelle sotto restano quelle di adesso, ed è scritto.
- Con una sola analisi la striscia non c'è.

**Dove si tiene [scelta di Claude].** L'agente scrive `storico.json` in `%LOCALAPPDATA%\STARNET Polaris`: per ogni analisi la data, una sigla della rete e, per ogni stella, giudizio e valore breve. Niente nomi, percorsi, indirizzi o seriali. Al
massimo 400 analisi e 60 giorni; **[revisione, 23/12]** se però quasi tutte risultano fuori dai 60 giorni, a sbagliare è l'orologio del PC (o il PC è rimasto fermo due mesi) e non se ne cancella nessuna. La striscia
finisce sempre con l'analisi che si sta guardando: le date più avanti le ha scritte un orologio sbagliato. Le stelle le calcola l'interfaccia e le manda all'agente (`POST /api/storico`, con la chiave della finestra), che aggiunge data e sigla dal suo rapporto, tiene solo numeri con la loro
unità e poche parole fisse («spento», «non cifrato»; ogni altra si perde) e risponde con le analisi della stessa rete. Se il MAC del router non si sa, la rete non si riconosce: non si scrive niente. Rapporti importati e dimostrazioni non si registrano. Dalla penna, sul PC di un cliente, la storia resta su quel PC.

## 9. L'apertura e i suoni

- **Il film**, chiesto da Giovanni il 23/12/2026 dopo aver visto le trenta versioni di `2026-12-22-video-apertura/`: «All ingresso del programma voglio che i componenti del PC siano delle piccole stelle che dopo
  alcuni giri leggeri e delicati tra loro vanno a formare la stella di polaris». I componenti si accendono uno alla volta in fondo al cielo, scendono e girano a coppie, con una scia di polvere, attorno al processore.
  Finita l'analisi ognuno va al suo posto e la polvere delle scie riempie la stella, che scende su quella della Panoramica: l'ultimo fotogramma è la pagina, puntino per puntino. Il logo e la ripresa della rete non ci
  sono più. Con un errore, con «Salta» o con Esc si va dritti all'interfaccia.
- **[scelta di Claude]** I componenti sono nove, come le stelle di quella di Polaris: il processore è il cuore; memoria, disco, scheda video e scheda di rete vanno alle quattro punte; schermo, scheda madre, porte USB e
  alimentazione agli angoli interni. Il nome si legge accanto alla stella per due secondi e mezzo, quando arriva. I giri durano quanto l'analisi vera, e comunque una decina di secondi; una stella è tutta accesa quando
  sono finite le sue misure. I colori sono quelli del tema della pagina. Al posto dell'altoparlante c'è «Suoni», l'interruttore del menu.
- Musica: «Artemis» di Scott Buckley (CC BY 4.0), scelta da Giovanni il 22/12 tra trenta («Va bene artemis, basati su quella anche per gli effetti audio nel resto della app»). È in Polaris dal 23/12, al
  posto di «Stella polare», bocciata («Orribile questa traccia»).
- Durante una nuova analisi il raggio della stella polare fa il giro e ogni stella si riscrive quando finiscono le sue sonde, non prima.
- I suoni sono in `suoni.ts` e nel file `audio/suoni.ogg`: entrare in una stella, tornare, girare pagina, riscrivere, guarire, spostare il tempo. Vengono da «Artemis»: le sei note che ripete, la sua eco, i suoi
  accordi. Le quattro stelle sono La, Re, Fa diesis e La; quella che sta male è stonata; quello che non va ha sotto l'accordo scuro con cui il brano si spegne.

## 10. Temi, grafica leggera, movimento ridotto

- **Chiaro**: il cielo diventa una carta stellare stampata. È la stessa scena con i colori rovesciati (`invert(1) hue-rotate(180deg)` sulla tela); le parole usano i colori chiari di oggi. Provato il 22/12/2026 sull'anteprima.
- **Luce rossa**: filtro su tutta la pagina, vale fino alla chiusura.
- **Grafica leggera** e **movimento ridotto**: il cielo è fermo e si ridisegna solo quando cambia qualcosa. **Senza WebGL**: niente scena, le righe prendono tutto il posto.
  **[revisione, 23/12]** Lo stesso se la scheda grafica si perde (driver che riparte, desktop remoto) e dopo otto secondi non è tornata.
- Il cielo non si disegna quando la prima schermata non si vede e quando la finestra è nascosta. **[revisione, 23/12]** Durante i test del processore, del disco e della memoria resta fermo, come con la grafica
  leggera. Limite: 2 millesimi di processore a fotogramma.

## 11. Codice

Cartella nuova `core/src/ui/cielo/`:

| File | Che cosa fa |
|---|---|
| `luce.ts`, `lib.ts`, `figure.ts`, `cielo.ts`, `disegni.ts` | la scena, portata dall'anteprima in TypeScript |
| `frasi.ts` | un giudizio → stella, risposta, valore breve |
| `stelle.ts` | rapporto e analisi → le quattro stelle di una pagina. Solo conti, senza DOM |
| `fogli.tsx` | quali schede stanno in quale stella |
| `palco.tsx`, `tempo.tsx`, `scala.tsx`, `segno.tsx`, `menu.tsx`, `pagina.tsx`, `cielo.css` | la pagina |

`App.tsx` tiene lo stato di oggi e perde barra laterale, barra in alto e fondale. `Overview`, `ScanOrbit` e le icone del menu vanno via. Agente: `GET /api/ping` accetta anche `operatore` e `nomi`; `POST /api/storico`.
Nessuna dipendenza nuova.

## 12. Prove

- `stelle.ts` e `frasi.ts`: ogni identificativo del motore ha casa e frase; lo stato di ogni stella coincide con il motore su Casa, Clinica e un rapporto vuoto; nessun «undefined» o «NaN» nei testi.
- Disegni: con dati veri, vuoti e al limite danno solo numeri finiti e non superano il numero di punti previsto.
- Pagina vera in Chromium (`npm run build` più agente finto): le prove dell'anteprima (`prova.js`) portate sul prodotto, nelle sette misure e nei due temi; ogni scheda di oggi si raggiunge.
- Agente: limiti, scrittura sicura e pulizia di `storico.json`; ping dei bersagli nuovi.
- Poi il PC di Giovanni, nella finestra vera.

## 13. Ordine di consegna

1. La scena, le stelle e le parole, con le prove.
2. La pagina nuova per Panoramica, Computer, Wi-Fi, Rete, Internet, Router, Infrastruttura; fogli; temi; apertura.
3. Piano, Monitor, Guida, Inventario, Trasferimento.
4. Storico e striscia del tempo.
5. Revisione indipendente, prova sul PC, documenti.

Dopo: Wi-Fi in diretta, col suo progetto, già riscritto su questo disegno e da approvare.
