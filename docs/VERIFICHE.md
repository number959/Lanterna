# Verifiche

Cosa è stato verificato, come, e cosa resta da provare. Versione attuale: 0.14.0 (25 dicembre 2026), riassunta nella sezione 26: trasferimento
dati (19), apertura (20), interfaccia nuova (21), Wi-Fi in diretta (22), prova sul PC di Giovanni (23), scelte che restano (24), avvio
automatico e inventario (25), inventario più comodo (27). Le sezioni 17 e 18 descrivono la 0.13.0 e la 0.13.1, la 16 la 0.12.0 (il computer, seconda parte); la sezione 15 descrive
la 0.11.0, con i passi guidati nel piano d'azione e i programmi utili dentro le azioni; la sezione 14 la 0.10.0 (schermate blu come
BlueScreenView, mappa del Wi-Fi per stanza, test di velocità di Internet, certificati dei servizi interni), le sezioni dalla 10
alla 13 le versioni dalla 0.6.0 alla 0.9.0. Fino alla versione 0.2.0 il programma si chiamava LANterna:
le sezioni che descrivono prove precedenti riportano i nomi di allora.

## 1. Test automatici

| Parte | Test | Cosa coprono |
| --- | --- | --- |
| Motore di analisi (`core/`, vitest) | 41 | conversioni frequenza/canale e spettro; soglie di ogni metrica ai bordi (es. -67/-68/-75/-76 dBm); diagnosi incrociate (latenza in casa o dell'operatore, router che ignora i ping o non risponde affatto ma inoltra il traffico, perdite misurate via TCP, traceroute con nodo lento o percorso parziale, ping bloccati ma web funzionante); sicurezza (aperta, WEP, TKIP, WPA3, PMF, WPS); piano d'azione senza duplicati e con i critici in testa; rapporto testuale; **il bundle `engine.js` gira come script ES2015 senza moduli né Intl** (come in goja) e dà lo stesso risultato |
| Reti complesse (`core/test/complex.test.ts`) | 21 | AP della rete (un router dual band non conta due volte), AP propri sullo stesso canale con la soglia di -80 dBm, sticky client e giudizio sul segnale che punta all'AP scelto, roaming (802.1X senza 802.11r, funzioni diverse tra AP, Mobility Domain diversi), AP gemello aperto e varianti della stessa protezione, reti delle stesse radio escluse dai vicini e dal consiglio dei canali; dominio e suffisso DNS (anche suffissi domestici e DNS pubblici), server DHCP, sottorete ampia, MAC condivisi; inventario, segmentazione, servizi critici, autovalutazione con le azioni nel piano; rete dimostrativa Clinica; rapporto con i dettagli entro 90 colonne |
| Guide (`core/test/guides.test.ts`) | 17 | identificativi e capitoli, collegamenti interni, misure e azioni citate esistenti, **ogni misura spiegata in almeno una guida**, markup chiuso, tabelle coerenti, glossario senza doppioni, argomenti sanitari presenti, ricerca |
| Decoder 802.11 (`windows/internal/ie`) | 20 | beacon costruiti **byte per byte**: RSN (WPA2, WPA3, transizione, OWE, Enterprise, valori impliciti), WPA in modalità mista con TKIP, WEP dal bit Privacy, WPS, BSS Load, Country, HT 40 MHz sopra/sotto, VHT 80/160 (codifica moderna e deprecata), HE 6 GHz con campi opzionali, EHT 320 MHz, elementi troncati; roaming da Mobility Domain, RM Enabled Capabilities ed Extended Capabilities (anche troncato) e 802.11r dedotto dagli AKM FT |
| Strutture wlanapi (`windows/internal/wlan`) | 6 | `WLAN_BSS_LIST`, `WLAN_CONNECTION_ATTRIBUTES`, `WLAN_INTERFACE_INFO_LIST` costruite byte per byte: RSSI con segno, frequenza in kHz, velocità in unità da 500 kbit/s, offset IE relativo alla voce e fuori dal buffer, conteggi incoerenti, descrizioni UTF-16 |
| Parser netsh (`windows/internal/netsh`) | 4 | output inglese e italiano, anche con lettere accentate storpiate dalla code page CP850; messaggio di Windows 11 sul permesso di posizione |
| Sonde di rete (`windows/internal/probe`) | 12 | proxy di sistema di Windows (proxy unico o per schema, eccezioni `<local>` e con caratteri jolly); pacchetto DNS confrontato byte per byte, server DNS finto (risposta, REFUSED, SERVFAIL, timeout); router UPnP finto completo (SSDP, descrizione XML, SOAP `GetExternalIPAddress`); filtro degli URL SSDP (solo LAN privata); porte; titolo del pannello; HTTPS |
| Orchestrazione (`windows/internal/collect`) | 8 | analisi completa su piattaforma simulata; traceroute; MTU con ricerca binaria; riserva TCP quando l'ICMP non funziona; interruzione rapida se l'host non risponde; assenza di gateway; PC senza scheda Wi-Fi; scelta del metodo nel monitor |
| Server locale (`windows/internal/server`) | 7 | rifiuto di Host estranei, POST da altre origini e cross-site; CSP; tipi dei file dell'interfaccia (font `woff2`, favicon `ico`, CSS con `nosniff`); ciclo avvio, avanzamento e risultato; ping del monitor; avvii concorrenti; inventario (conferma obbligatoria, solo JSON, rete non adatta, già in corso, non disponibile) e verifiche |
| Infrastruttura (`windows/internal/infra`) | 9 | sottorete da esaminare (/22 intera, ripiego sul /24, reti pubbliche e /31 rifiutate), reti private e MAC casuali, inventario con limite di concorrenza, dispositivi visti solo tramite ARP e nomi, interruzione, verifiche (porta aperta, chiusa o filtrata, ping, nomi risolti preferendo IPv4, destinazioni pubbliche rifiutate), validazione, richiesta e risposta NetBIOS byte per byte |
| Motore in goja (`windows/internal/engine`) | 3 | il vero `engine.js` eseguito nell'interprete dell'exe: rapporto e analisi, formattazione dei numeri con la virgola |

In totale 79 test TypeScript e 69 test Go, questi ultimi eseguiti anche con il race detector. Il conteggio del motore di analisi
(41) comprende i test di tutte le versioni precedenti.

## 2. Strutture di Windows confrontate con gli header ufficiali

Gli offset con cui l'agente legge le strutture restituite da Windows sono stati confrontati con quelli calcolati dal compilatore
sugli header ufficiali (mingw-w64 `wlanapi.h`, `iphlpapi.h`, `icmpapi.h`), con un programma C che stampa `offsetof`/`sizeof`,
eseguito sotto Wine. **Tutti coincidono**:

| Struttura | Dimensione | Campi verificati |
| --- | --- | --- |
| `WLAN_INTERFACE_INFO` | 532 | descrizione @16, stato @528; prima voce della lista @8 |
| `WLAN_CONNECTION_ATTRIBUTES` | 604 | associazione @520 (SSID +0, BSSID +40, PHY +48, qualità +56, rx +60, tx +64), sicurezza @588 (autenticazione +8, cifratura +12) |
| `WLAN_BSS_ENTRY` | 360 | BSSID @40, RSSI @56, capability @88, frequenza @92, rate set @96, offset IE @352, dimensione IE @356; prima voce @8 |
| `ICMP_ECHO_REPLY` (x64) | 40 | stato @4, RTT @8, dati @16, opzioni @24 |
| `IP_OPTION_INFORMATION` (x64) | 16 | flag @2, dati opzioni @8 |
| `MIB_IPNETROW` | 24 | MAC @8, indirizzo @16, tipo @20; prima riga @4 |

Verificati anche opcode (`current_connection` = 7, `channel_number` = 8, `rssi` = 0x10000102) e codici ICMP
(`IP_TTL_EXPIRED_TRANSIT` = 11013, `IP_REQ_TIMED_OUT` = 11010, `IP_PACKET_TOO_BIG` = 11009, `IP_FLAG_DF` = 2).

## 3. L'eseguibile Windows eseguito davvero sotto Wine 9.0

Compilato `LANterna.exe` / `lanterna-cli.exe` (Windows x64) ed eseguito sotto Wine in tre modi.

**Rapporto da riga di comando** (`lanterna-cli report`, `LANterna.exe report`): analisi completa in circa 9 s. Funzionano schede
di rete, gateway, ping al router (20/20), traceroute, DNS di sistema e pubblici, verifica HTTPS, tabella dei vicini, porte del
router e UPnP; il sistema viene riconosciuto come "Wine 9.0, emula Windows 10". Senza scheda Wi-Fi e senza PowerShell, Wi-Fi e
firewall risultano correttamente "non riusciti", con il motivo. Rapporto su file: UTF-8 con BOM e fine riga CRLF.

**Server locale + interfaccia vera in Chromium** (lo stesso motore di WebView2): l'interfaccia incorporata nell'exe avvia da sola
l'analisi, mostra le fasi reali, poi i dati misurati (non la demo); "Nuova analisi" e il monitor in tempo reale funzionano; nessun
errore in console; CSP attiva; `Host` estraneo e `POST` da altra origine rifiutati con 403.

**Finestra grafica su display virtuale** (Xvfb): sotto Wine il runtime WebView2 non esiste, quindi si è collaudata la gestione
della sua assenza: compare solo il messaggio che spiega cosa installare e apre l'interfaccia nel browser; con OK il programma
termina. Simulato anche il caso "runtime presente ma guasto": la finestra vuota viene nascosta e il messaggio resta visibile.

**Versione 0.2.0** (nuova interfaccia), stesse tre prove ripetute con l'exe ricompilato: rapporto in 14 s; con `serve`
l'interfaccia incorporata avvia l'analisi e mostra le 11 fasi reali nella nuova schermata (sotto: il firewall, non leggibile sotto
Wine, è segnato in giallo), poi la panoramica con i dati dell'exe e l'avviso "Analisi completata"; i tre font arrivano dall'exe come
`font/woff2` e risultano caricati; monitor con ping veri, seconda analisi dal pulsante, nessun errore in console con la CSP attiva;
la finestra grafica senza WebView2 mostra il messaggio, serve l'interfaccia su una porta libera e con OK termina.

La schermata di analisi di allora è stata sostituita da quella della versione 0.3.0 (sezione 7).

### Difetti trovati grazie a Wine e corretti

1. `GetAdaptersAddresses` con `GAA_FLAG_INCLUDE_GATEWAYS` e `AF_UNSPEC` restituiva `ERROR_NOT_SUPPORTED`: ora i gateway IPv4 si
   leggono con una seconda chiamata `AF_INET`. Senza questa correzione router e DNS non sarebbero stati individuati.
2. Il monitor mostrava il 100 % di pacchetti persi verso Internet dove l'ICMP è filtrato: ora usa il metodo (ICMP o TCP) che ha
   funzionato durante l'analisi.
3. Il traceroute lanciava tutte le sonde nello stesso istante e gonfiava i tempi dei primi salti (51,8 ms contro 4 ms del ping):
   ora le sonde sono scaglionate e si tiene il minimo di due campioni.
4. Senza WebView2, go-webview2 lasciava aperta una finestra vuota dietro il messaggio: ora il runtime si verifica prima di creare
   la finestra.
5. Distruggere quella finestra provocava un `WM_QUIT` che chiudeva subito il messaggio di avviso: ora la finestra viene nascosta.
6. `GET /api/scan` prima della prima analisi rispondeva 404 (errore in console): ora risponde 204.
7. L'avanzamento da riga di comando ripeteva le stesse righe; il titolo diceva "ottima forma" anche con misure non riuscite; un
   traceroute che non raggiunge la destinazione era descritto come "regolare".

## 4. Interfaccia (versione 0.2.0)

**Librerie effettivamente usate** (licenze lette dai file dei pacchetti installati e riportate per intero in
`THIRD_PARTY_NOTICES.md`; l'elenco è ricavato dalla mappa del bundle, quindi contiene solo ciò che è davvero incluso):

| Libreria | Versione | Licenza | Contributo |
| --- | --- | --- | --- |
| Motion | 13.4.4 | MIT | animazioni: cascate d'entrata, molle, transizioni di pagina, indicatori che scivolano, linee SVG che si tracciano, numeri che si assestano |
| lucide-react | 1.48.0 | ISC (alcune icone derivano da Feather, MIT) | tutte le icone |
| @radix-ui/colors | 3.0.0 | MIT | scale dei colori di stato per i due temi |
| Fontsource: Inter, Space Grotesk, JetBrains Mono | 5.3.0 | SIL OFL 1.1 | caratteri, incorporati nell'exe |

Sono state scelte versioni pubblicate da almeno 14 giorni: Motion 13.5.1 (2 ottobre) è stata esclusa e gli `overrides` di npm
fissano i suoi pacchetti interni. Peso del bundle: JavaScript 468 kB (152 kB compressi), CSS 48 kB (12 kB), font 196 kB.

Tutte le prove in Chromium 141 (lo stesso motore di WebView2), sulla build di produzione:

| Verifica | Come | Esito |
| --- | --- | --- |
| Aspetto | 8 sezioni × tema scuro e chiaro × 1366×900 e 390×844, animazioni attive, screenshot esaminati dopo l'assestamento | nessuno scorrimento orizzontale, nessun elemento rimasto invisibile o fuori dal riquadro, nessun errore in console |
| Animazioni | fotogrammi catturati durante l'analisi (agente simulato con avanzamento passo per passo), l'ingresso della panoramica e il cambio tema | sonde che si accendono in ordine, numeri e anello che si assestano, sezioni in cascata, cerchio del nuovo tema che si apre dal pulsante |
| Accessibilità | axe-core 4.11.4, regole WCAG 2.1 A/AA e buone pratiche, 32 combinazioni (8 sezioni × 2 temi × desktop e mobile) con una scheda aperta | 0 violazioni dopo le correzioni sotto |
| Tastiera | Tab dall'inizio, Invio e Spazio, frecce e Home nel selettore della banda, scorciatoie | "Vai al contenuto" per primo; ordine logico; schede, caselle e interruttori con stato ARIA aggiornato; `2` apre il Wi-Fi, `/` la guida con il cursore nella ricerca; le scorciatoie non scattano mentre si scrive |
| Movimento ridotto | `document.getAnimations()` dopo l'entrata | nessuna animazione in corso su panoramica e monitor; durante l'analisi solo brevi transizioni quando una fase termina |
| Grafica leggera | fotogrammi rallentati ad arte (30 ms di lavoro per fotogramma) | si attiva da sola circa 4,5 s dopo il caricamento con l'etichetta "automatica"; su una pagina fluida resta spenta; la scelta manuale vince sulla misura ed è ricordata; il cambio tema diventa immediato |
| Fluidità | tempi tra fotogrammi in Chromium **senza GPU** (rendering software: il caso peggiore, come macchine virtuali e desktop remoto) | 60 fps mediani da fermi, nel cambio pagina, nel cambio banda e nel monitor; fra 30 e 60 fps, secondo l'esecuzione, all'apertura di una scheda (animazione dell'altezza) e all'ingresso della panoramica; circa 30 fps nella rivelazione circolare del tema |
| Esportazioni e import | pulsanti JSON, Rapporto e Importa | file scaricati con il nome atteso e avviso di conferma; il JSON esportato si reimporta ("File importato"); un JSON qualsiasi viene rifiutato con un avviso |

Difetti trovati con queste prove e corretti prima della consegna:

1. I bagliori di sfondo con `filter: blur(70px)` portavano Chromium senza GPU a 12-15 fps: ora sono gradienti radiali già sfumati,
   mossi solo con `transform` (60 fps).
2. Le icone e il logo dentro la schermata di analisi ereditavano `width: 100%` dalla regola del disegno principale e diventavano enormi.
3. In SVG la `y` di Motion è una traslazione, non l'attributo: le etichette dello spettro finivano al doppio dell'altezza. Il badge
   dei nodi perdeva la posizione, perché la scala animata sostituiva l'attributo `transform`.
4. L'azione evidenziata nel piano restava invisibile (un `animate` proprio interrompeva le varianti ereditate): ora è una classe CSS.
5. Una regola `.ring-num span` rimpiccioliva il numero del punteggio.
6. I numeri delle liste nei pannelli che si aprono in altezza venivano tagliati dall'overflow nascosto.
7. Su mobile le etichette della barra in basso si sovrapponevano: ora sono voci di pari larghezza con nomi brevi, mentre il nome
   completo resta per i lettori di schermo. La barra superiore scorre via con la pagina.
8. Le fasce colorate del misuratore del segnale non coincidevano con le soglie del motore (-75/-67 dBm) e le etichette erano
   equidistanti invece che in scala.
9. Nel tema chiaro i colori di stato Radix (passo 11) sulle superfici color carta arrivavano a 4,1-4,3:1: scuriti del 10 % circa,
   ora sono almeno 4,5:1. Anche la tavolozza delle reti nello spettro ha una variante per il tema chiaro.
10. Tabelle scorrevoli non raggiungibili da tastiera e un livello di titolo saltato nelle schede espandibili (axe-core).
11. Le etichette dello spettro attraversate dalle curve: ora hanno una targhetta del colore di fondo, larga quanto il testo misurato.
12. Un errore introdotto durante il lavoro (hook React chiamato in modo condizionale nel logo) mandava in errore l'avvio di
    un'analisi con il movimento ridotto: trovato dalla relativa prova.

## 5. Cosa non è stato possibile verificare qui

| Parte | Perché | Come è stata coperta | Da provare su un PC |
| --- | --- | --- | --- |
| Lettura delle reti Wi-Fi da una scheda vera | Wine non ha schede Wi-Fi | decoder IE e strutture wlanapi collaudati byte per byte; offset confrontati con gli header ufficiali | sezione Wi-Fi: reti, dBm, larghezze, sicurezza della propria rete |
| Finestra WebView2 su un PC | Wine non ha il runtime | Chromium (stesso motore) e **finestra vera su Windows Server 2025 in CI**, con cattura dello schermo (sotto) | nitidezza con ridimensionamento al 125-150 % e su più monitor |
| Fluidità con una GPU vera | il container e la CI non hanno GPU | misure in rendering software (caso peggiore) e grafica leggera automatica | animazioni a 60 fps anche aprendo le schede; con desktop remoto deve attivarsi la grafica leggera |
| Permesso di posizione (Windows 11 24H2+) | serve Windows 11 con scheda Wi-Fi | messaggio di Windows riconosciuto nei test; errore `ACCESS_DENIED` tradotto in istruzioni | con posizione disattivata deve comparire la spiegazione, attivandola le reti |
| UPnP e porte di un router reale | nessun router domestico nel container | router UPnP simulato nei test | modello del router, porte aperte, IP pubblico |
| Inventario di una rete privata vera | la rete del container è 192.0.2.0/24, che non è privata; la rete della CI non va scansionata | primitive simulate nei test (ritmo, concorrenza, ARP, nomi); sotto Wine verificato il rifiuto della rete non privata; in CI il rifiuto senza conferma | tempi su una /24, dispositivi visti solo tramite ARP, nomi NetBIOS di PC e stampanti |
| Roaming 802.11k/v/r da AP veri | nessuna scheda Wi-Fi | elementi costruiti byte per byte secondo lo standard | funzioni e Mobility Domain degli AP di una rete aziendale; segnalazione dello sticky client camminando |
| Verifiche verso una rete segmentata | nessuna VLAN né firewall interni qui | esiti simulati nei test; sotto Wine verifiche vere (indirizzo pubblico rifiutato, ping senza risposta) | distinzione tra porta chiusa e filtrata attraverso un firewall reale |

## 6. Collaudo su Windows reale (CI)

Il workflow `.github/workflows/ci.yml` esegue tutti i test, compila lo zip (artefatto `LANterna-windows-amd64`) e lo collauda su
una macchina `windows-latest` di GitHub (Windows Server 2025, build 26100, scheda di rete virtuale Hyper-V, nessuna scheda Wi-Fi).

**Prima esecuzione** (commit `5baa2c6`), tutti i passi verdi:

- `version`: rilevato WebView2 153.0.4234.48;
- rapporto: schede lette con `GetAdaptersAddresses` (Ethernet 3, 10.1.0.163/20, gateway 10.1.0.1), DNS di sistema 51 ms contro
  Quad9 8,5 ms, HTTPS in 73 ms, **firewall letto via PowerShell** (tre profili attivi, in uso "Pubblica"), analisi in 9,9 s;
- server locale: `204` prima dell'analisi, analisi completa via API con avanzamento, interfaccia servita con CSP;
- **finestra grafica con WebView2 vero**: processo attivo, titolo "LANterna", 6 processi `msedgewebview2`; la cattura dello schermo
  mostra l'interfaccia con i dati reali della macchina e l'icona di LANterna nella barra delle applicazioni.

Difetti trovati su Windows reale e corretti:

1. Il gateway di Azure non risponde né ai ping né a TCP e LANterna lo dichiarava "router non risponde: rete interrotta" (critico)
   mentre Internet funzionava attraverso di lui. Ora: se il traffico verso Internet passa, il router è vivo per definizione e la
   voce diventa informativa, con la spiegazione.
2. "Anche verso il router ci sono perdite" veniva dedotto da un router che non risponde affatto: il confronto ora si fa solo se il
   router risponde. Le perdite misurate con connessioni TCP (ping bloccati) restano al massimo "da migliorare", con la spiegazione
   del limite; i tentativi TCP sono distanziati di 500 ms.
3. La scheda di rete di una macchina virtuale ("Microsoft Hyper-V Network Adapter") era classificata come virtuale: ora sono
   virtuali solo gli switch ("Hyper-V Virtual Ethernet Adapter", "vEthernet").
4. Windows Server 2025 veniva descritto come "Windows 11" (stessa build): ora si distingue con `ProductType`.
5. La finestra chiedeva 1320×880 pixel anche su uno schermo 1024×768 e, centrata da go-webview2 con aritmetica senza segno, usciva
   a sinistra. Ora la dimensione segue la scala DPI del sistema ed è limitata al 94 % dell'area di lavoro.

**Seconda esecuzione** (commit `d7458a9`), tutti i passi verdi, correzioni confermate: sistema descritto come "Windows Server 2025
(build 26100)"; scheda "Ethernet 3" classificata come cavo (100 Gbit/s); con i tentativi TCP distanziati, 8 risposte su 8 da tutti e
tre i server pubblici (le "perdite" della prima esecuzione dipendevano dai tentativi troppo ravvicinati); router silenzioso ma
funzionante descritto come informazione; punteggio 99/100; la finestra sta interamente nello schermo.

**Terza esecuzione** (commit `4614eb5`, versione 0.2.0 con la nuova interfaccia), tutti i passi verdi: analisi in 9,5 s su
"Windows Server 2025 (build 26100)"; via API tutte le 11 fasi, con la sola "Router: risposta e stabilità" in errore (il gateway di
Azure non risponde né ai ping né a TCP, ed è descritto come informazione); 8 risposte su 8 da ciascuno dei tre server pubblici,
misurate via TCP; finestra WebView2 attiva con titolo "LANterna" e 6 processi `msedgewebview2`. La cattura mostra la nuova
interfaccia nel tema chiaro (quello impostato in Windows su quella macchina), con i font incorporati, il punteggio 99/100 e la
disposizione a tre colonne di una finestra larga circa 950 pixel. La grafica leggera non è scattata, quindi anche su quella
macchina virtuale la mediana dei tempi tra i fotogrammi è rimasta sotto 26 ms.

La cattura di questa esecuzione è stata sostituita da quella della versione 0.3.0 (sezione 7).

## 7. Versione 0.3.0: marchio STARNET e nome STARNET Polaris

**Marchio.** I master del pacchetto STARNET 22 sono copiati in `brand/` senza modifiche: le impronte SHA-256 coincidono con il
`MANIFEST.json` del pacchetto. I tracciati usati dall'interfaccia sono generati da `scripts/brand.mjs`, che verifica anche la
struttura del master (ritagli delle parti ciano, sette lettere). Regole della guida applicate e controllate sulle catture: logo
bianco sui fondi scuri, a colori sui chiari, solo il simbolo negli spazi piccoli, nessuna ombra né deformazione. L'animazione
d'entrata è stata controllata fotogramma per fotogramma nei due temi: la cornice si rivela in senso orario dal vertice alto (nel
tema chiaro compare per primo proprio il tratto ciano), le metà della stella si incastrano, le lettere arrivano in sequenza e
l'ultimo fotogramma è il logo originale.

![Entrata del logo, tema scuro e chiaro](img/intro-marchio.webp)

**Nome ed eseguibili.** `Polaris.exe` (finestra) e `polaris-cli.exe` (console); cartella dei dati di WebView2
`%LOCALAPPDATA%\STARNET Polaris`. Nelle risorse dell'exe ci sono nome, descrizione, `CompanyName` STARNET e versione 0.3.0.
L'icona è il simbolo a colori su piastra bianca, renderizzato dal vettoriale a 9 dimensioni (16-256 px): leggibile sulla barra
delle applicazioni chiara e su quella scura.

**Carattere.** Saira 5.3.0 (OFL 1.1, pubblicato il 19 luglio 2026) sostituisce Space Grotesk per i titoli, con l'asse della larghezza
al 108-125 % per avvicinarsi alla scritta STARNET. Il confronto è stato fatto a schermo con Michroma, Exo 2 e Chakra Petch.
Nell'interfaccia servita dall'exe sotto Wine i titoli risultano in "Saira Variable" al 112 % e i file dei caratteri arrivano
come `font/woff2` e risultano caricati.

**Colori.** Contrasti calcolati prima di applicarli. Nel tema scuro testo e accenti stanno fra 5,4:1 e 17,7:1. Nel tema chiaro
le azioni sono in blu profondo con testo bianco (13,5:1) e i colori di stato sono scuriti quanto basta per restare almeno a
4,5:1 anche sulle superfici tinte. Il blu e il ciano restano al marchio: le informazioni usano l'indaco.

**Stessa batteria della sezione 4**, sulla build finale:

| Verifica | Esito |
| --- | --- |
| Aspetto (8 sezioni × 2 temi × desktop e mobile) | nessuno scorrimento orizzontale, nessun elemento invisibile o fuori dal riquadro, nessun errore in console |
| axe-core 4.11.4, WCAG 2.1 A/AA (32 combinazioni) | 0 violazioni |
| Tastiera | invariata: "Vai al contenuto", ordine logico, frecce e Home nel selettore, Invio e Spazio, scorciatoie `1`…`8` e `/` |
| Movimento ridotto | nessuna animazione in corso dopo l'entrata (anche le stelle dello sfondo si fermano) |
| Grafica leggera | automatica dopo 4,6 s con fotogrammi lenti; scelta manuale ricordata; cambio tema senza transizione |
| Esportazioni e import | file scaricati, JSON reimportato, file estraneo rifiutato con il nuovo nome nel messaggio |
| Fluidità senza GPU | 60 fps mediani da fermi, nei cambi pagina, nell'apertura delle schede, nel cambio banda e nel monitor; circa 30 fps nella rivelazione circolare del tema |

Revisione visiva: due difetti trovati e corretti. Nel grafico della latenza verso Internet Cloudflare e Quad9 avevano quasi lo
stesso viola, e su mobile il marchio spariva insieme alla barra laterale (ora il simbolo resta nella barra superiore).

**Exe sotto Wine nei tre modi**:
- **rapporto**: 14,5 s, intestazione "STARNET Polaris - rapporto di diagnostica di rete";
- **server**:
  - analisi in 14,8 s con le 11 fasi, nella nuova schermata (sotto);
  - favicon servito come `image/x-icon`;
  - monitor con ping veri e seconda analisi dal pulsante;
  - nessun errore in console;
- **finestra senza WebView2**: messaggio con il nuovo nome, interfaccia su una porta libera, chiusura con OK.

![Analisi in corso con l'exe sotto Wine](img/analisi-wine.webp)

**Windows reale (CI, commit `b725f9e`)**, tutti i passi verdi:
- rapporto, server con le API e finestra WebView2 attiva con titolo "STARNET Polaris";
- nella cattura si vedono la nuova icona nella barra del titolo e in quella delle applicazioni, il logo a colori nel tema chiaro
  impostato su quella macchina e il punteggio 99/100 nell'esagono;
- la finestra alta 720 pixel ha mostrato che in fondo alla barra laterale l'interruttore "Grafica leggera" restava fuori vista:
  ora la barra scorre e sugli schermi bassi il logo è più compatto.

![STARNET Polaris su Windows reale](img/windows-reale.webp)

## 8. Versione 0.4.0: guide di rete, reti complesse e strutture sanitarie

**Cosa è nuovo.** La biblioteca di 48 guide con glossario e centro guide (commit `c0c2fb1`); il motore 1.1.0 con le analisi delle
reti con più access point e delle reti aziendali e la categoria Infrastruttura; nell'agente il pacchetto `infra` (inventario e
verifiche su richiesta), la lettura del roaming dai beacon, di dominio, suffisso DNS e server DHCP; nell'interfaccia la sezione
Infrastruttura, gli AP della rete nella sezione Wi-Fi, il monitor di sessione e la rete dimostrativa Clinica (commit `c6d0887`).

**Interfaccia**, prove in Chromium 141 sulla build di produzione, con entrambe le reti dimostrative:

| Verifica | Esito |
| --- | --- |
| Aspetto (9 sezioni × 2 temi × desktop e mobile, reti Casa e Clinica) | nessuno scorrimento orizzontale, nessun elemento invisibile o fuori dal riquadro, nessun errore in console |
| axe-core 4.11.4, WCAG 2.1 A/AA e buone pratiche (36 combinazioni per rete, con una scheda aperta e una risposta data) | 0 violazioni dopo la correzione sotto |
| Percorso interattivo (25 controlli) | tasto `6`; pulsante dell'inventario disattivo finché non si conferma l'autorizzazione; barra di avanzamento; filtro; CSV con intestazione e BOM; esempi delle destinazioni; campi vuoti segnalati; indirizzo pubblico "non verificato"; risposte da tastiera con le frecce; giudizio e azione nel piano; JSON esportato con inventario, verifiche e autovalutazione; risposte conservate dopo il ricaricamento; monitor che continua cambiando sezione, con il pallino nella navigazione e il CSV; AP della rete nella demo Clinica |
| Barra in basso su telefono | nove voci con le etichette a 390 px; sotto 370 px solo le icone (il nome resta per i lettori di schermo); nessuno sbordo a 360 e 320 px |
| Fluidità senza GPU | 60 fps mediani entrando in Infrastruttura, aprendo un'area dell'autovalutazione, rispondendo, durante l'inventario simulato, aggiungendo una destinazione, nel monitor e nella tabella degli AP; p95 di 33 ms solo all'ingresso del monitor |

**Exe 0.4.0 sotto Wine 9.0, nei tre modi:**
- **rapporto**: analisi in 14,1 s;
- **server**, nuove API con l'agente vero:
  - `415` senza corpo JSON, `400` senza conferma, `422` sulla rete del container ("192.0.2.2 non è un indirizzo privato");
  - `403` con `Origin` o `Host` estranei, `400` con una destinazione vuota;
  - verifiche in 1,8 s: indirizzo pubblico e `localhost` non verificati, ping senza risposta "isolato come previsto";
- **interfaccia servita dall'exe** (Chromium):
  - il rifiuto della rete non privata compare come avviso;
  - le verifiche danno gli esiti veri e i giudizi;
  - il monitor misura con ping veri, senza l'avviso della demo;
  - in console resta solo la riga del browser sulla risposta `422`, attesa;
- **finestra senza WebView2**: messaggio con l'indirizzo dell'interfaccia su una porta libera, chiusura con OK.

**Windows reale (CI).** I commit `c6d0887` e `859c820` hanno superato test, build e collaudo su Windows reale (Windows Server 2025,
build 26100). Al collaudo si è aggiunto un controllo prudente delle nuove API, senza scansionare la rete della CI:
- l'agente legge il suffisso DNS della connessione (`…gx.internal.cloudapp.net`), il server DHCP (168.63.129.16, quello della
  piattaforma Azure) e un dominio vuoto, come atteso per una macchina fuori dominio;
- l'inventario senza conferma è rifiutato con `400`;
- la verifica verso il gateway, un ping con `IcmpSendEcho`, dà "nessuna risposta": il gateway di Azure ignora i ping (sezione 6);
- la finestra WebView2 è attiva con il titolo "STARNET Polaris" e 6 processi `msedgewebview2`.

Il rapporto di quella macchina ha mostrato un difetto, corretto nella versione consegnata: la sottorete /20 della rete cloud
portava nel piano "Correggi la separazione tra le zone", un'azione pensata per le eccezioni del test di segmentazione. Ora le
sottoreti ampie rimandano a un'azione propria ("Dividi la rete in zone separate"), con un giudizio condizionale: è una rete
piatta solo se ospita insieme PC, ospiti e dispositivi.

**Difetti trovati e corretti durante il lavoro:**
1. Un router dual band rischiava di contare come due AP: il conteggio ora è per banda.
2. Le reti ospiti e dispositivi trasmesse dallo stesso AP risultavano "reti vicine" sul proprio canale e falsavano il consiglio
   dei canali.
3. Una radio estranea con il nome della rete entrava nel conteggio degli AP e nelle coppie sullo stesso canale.
4. Con più AP i canali da 40 MHz, scelta corretta, erano segnalati come limite di velocità.
5. Con lo sticky client il giudizio sul segnale suggeriva di avvicinarsi al router invece di correggere il roaming.
6. Una rete WPA2-Enterprise era descritta come protetta "da una password lunga".
7. La tabella ARP scartava gli indirizzi che finiscono in .255, validi nelle sottoreti /22 e /23.
8. Lo stato salvato nel browser non seguiva il cambio di chiave: passando da una rete dimostrativa all'altra restavano le
   risposte della prima.
9. Un elenco vuoto delle destinazioni aveva il ruolo di elenco senza voci (axe-core).
10. Testi: "1 sono stati visti", parentesi doppie nelle destinazioni, puntini seguiti dal punto.

**Avvertenze.** Le guide e le domande dell'autovalutazione sono state scritte senza consultare le fonti primarie durante questo
lavoro: articoli, termini di notifica e riferimenti normativi (GDPR, NIS2, dispositivi medicali) sono una sintesi da verificare sui
testi ufficiali e non costituiscono consulenza legale. Inventario, verifiche e lettura del roaming sono collaudati con dati simulati
e sotto Wine, non ancora su una rete aziendale vera (sezione 5).

| AP della rete | Esiti delle verifiche | Autovalutazione |
| --- | --- | --- |
| ![AP della rete](img/ap-rete.webp) | ![Verifiche](img/verifiche.webp) | ![Autovalutazione](img/autovalutazione.webp) |

## 9. Versione 0.5.0: il computer, test di velocità e guida all'uso

**Cosa è nuovo.** Nell'agente i pacchetti `pcinfo` (dati del computer: API native più un unico script PowerShell con uscita JSON)
e `bench` (test di velocità di processore e dischi), due nuove fasi dell'analisi ("Computer: sistema, dischi ed eventi" e
"Computer: carico e processi"), le API `/api/bench` e il comando `polaris-cli bench`. Nel motore 1.2.0 la categoria Computer con
21 metriche e 20 azioni, il calendario di supporto di Windows e il punteggio di PC e rete insieme. Nell'interfaccia la sezione
Computer (10 sezioni, tasti `1`…`0`), l'invito alla guida d'uso e la Guida come icona in alto su telefono. Nella biblioteca due
capitoli nuovi, "Usare STARNET Polaris" (6 guide) e "Il computer" (10 guide), e 33 voci di glossario.

**Test automatici.**

| Insieme | Esito |
| --- | --- |
| Motore e guide (vitest) | 141 test superati, 62 dei quali sul computer: supporto di Windows per versione, edizione e data (12 casi), soglie di RAM, carico, dischi, temperature, usura, spazio, avvio, eventi, antivirus, aggiornamenti, batteria, alimentazione, driver video e test di velocità; demo, rapporto testuale, urgenza del disco nel titolo e nel piano |
| Agente (Go, anche con `-race`) | 92 test superati: interpretazione dell'uscita di PowerShell (con BOM e righe di avviso), tipo di disco, salute, eventi, valori di avvio, pulizia dei percorsi, nomi di Windows, piani di alimentazione, raggruppamento dei processi, test del processore e del disco (con interruzione e file cancellato), spazio insufficiente, API dei test e loro esclusione reciproca con l'analisi |
| Motore in goja | rapporto con dati del computer: date in italiano ("dall'11 novembre 2025", "l'8 ottobre 2026"), codice di arresto spiegato, disco guasto come prima azione |
| `GOOS=windows go vet` | nessun problema |

**Interfaccia**, Chromium 141 sulla build di produzione:
- axe-core, WCAG 2.1 A/AA e buone pratiche, 10 sezioni × 2 temi × desktop e telefono, reti Casa e Clinica: 0 violazioni dopo le
  correzioni sotto;
- test di velocità simulati: avanzamento con fase e velocità, grafico secondo per secondo, risultati, giudizi nella
  valutazione, cronologia;
- barra in basso su telefono con nove voci e la Guida nella barra in alto;
- fluidità senza GPU: 60 fps mediani entrando nella sezione Computer, da fermi, aprendo una scheda e durante i test simulati
  (p95 di 33 ms solo durante il test del processore, quando il grafico si aggiorna).

**Exe 0.5.0 sotto Wine 9.0:**
- **rapporto**: tutte le fasi, compresa quella del computer, con sistema (Wine si presenta come Windows 10 Pro), processore,
  memoria, volumi, alimentazione e processi letti dalle API native; PowerShell in Wine non risponde e la nota lo dice;
- **test da riga di comando**: processore e disco `C:` completati, nessun file `polaris-test-*` rimasto (i valori del disco
  sotto Wine non sono indicativi: Wine passa comunque dalla cache del sistema ospite);
- **API**: `400` senza conferma, `400` con un'unità non valida, `422` con un'unità inesistente, `202` per il processore, `409`
  per un'analisi durante il test, avanzamento, `DELETE` con "test interrotto";
- **interfaccia servita dall'exe**: analisi, sezione Computer con la nota su PowerShell, test del processore (25 s reali) e del
  disco con i risultati e i giudizi, interruzione, JSON esportato con i test, test conservati dopo una nuova analisi, nessun
  errore della pagina.

**Difetti trovati e corretti durante il lavoro:**
1. Il registro eventi a livello informativo contiene Ntfs 98 "volume integro" a ogni avvio: ora si leggono solo i livelli
   critico, errore e avviso.
2. Kernel-Power 41 ed EventLog 6008 dello stesso spegnimento venivano sommati.
3. Senza privilegi alcune versioni di Windows restituiscono i contatori di affidabilità vuoti invece di un errore: non contano
   più come dati SMART presenti (e la nota sull'amministratore compare).
4. Un elenco antivirus vuoto e un Centro sicurezza illeggibile erano indistinguibili: ora `[]` e `null`.
5. I valori PowerShell interi (velocità di rotazione `0xFFFFFFFF`, stato dell'antivirus) potevano traboccare: letti come `long`.
6. Il taglio del dettaglio degli eventi poteva spezzare un carattere accentato.
7. La classe `.gauge` del nuovo indicatore dei dischi coincideva con quella dell'esagono del punteggio.
8. Titoli con i due punti doppi ("Spazio libero su D::"), "Errori di lettura corretti" per un contatore che li comprende tutti,
   "quasi libero" anche con il processore al 43 %.
9. axe-core: un `span` dentro un elenco di definizioni; la cascata di 29 azioni del piano durava quasi due secondi (ora ogni
   elenco lungo compare entro 0,6 s).
10. Un'unità inesistente veniva accettata dall'API e falliva solo dopo: ora è rifiutata subito con `422`.

**Windows reale (CI, commit `17e1c5b`)**, tutti i passi verdi su Windows Server 2025 Datacenter 24H2 (build 26100.33438),
AMD EPYC 7763 con 4 thread e 16 GB, eseguito come amministratore:
- **dati del computer** letti davvero, compresi quelli che passano da PowerShell: sistema, edizione e build; core e thread;
  memoria; due dischi virtuali Hyper-V (bus SAS, tipo non dichiarato, integri) collegati ai volumi `C:` e `D:`; registro eventi
  letto, senza eventi rilevanti negli ultimi 30 giorni; tre programmi all'avvio; 81 processi `svchost.exe` raggruppati in una
  riga; piano "High performance"; ultimo aggiornamento del 5/9/2026; nessun riavvio in sospeso;
- l'antivirus arriva dalla riserva `Get-MpComputerStatus`, perché su Windows Server il Centro sicurezza non esiste: Microsoft
  Defender con la protezione in tempo reale disattivata, come sulle macchine della CI. Il giudizio critico e la prima azione del
  piano ("Attiva la protezione antivirus") sono corretti per quella macchina;
- i dischi virtuali non forniscono contatori di affidabilità nemmeno da amministratore: compare la spiegazione invece dei
  valori, e la scheda video Hyper-V è esclusa dal giudizio sui driver;
- **test da riga di comando**: processore 16,1 MB/s con un thread e 50 con quattro; disco `C:` in versione breve con 825 MB/s in
  lettura sequenziale e 3.697 IOPS in lettura casuale 4K, scritture limitate dalla piattaforma; nessun file di prova rimasto;
- **API**: analisi con le 13 fasi, `400` e `422` per le richieste del disco senza conferma o con unità inesistente, test del
  processore completato in 24 s con 20 campioni stabili (finale al 101 % della punta);
- **finestra WebView2** attiva con il titolo "STARNET Polaris" e 6 processi `msedgewebview2`: nella cattura il punteggio di PC e
  rete, il pallino rosso su Computer, il link "Come si usa" e l'invito alla guida.

![STARNET Polaris 0.5.0 su Windows reale](img/windows-reale.webp)

**Avvertenze.** Le date di supporto di Windows (Windows 11 per versione ed edizione, Windows 10 ed ESU), i codici di arresto e le
soglie indicative dei test sono stati scritti senza consultare le fonti durante questo lavoro: vanno verificati sul sito
Microsoft e sono riportati come tali nelle guide. Dischi, eventi, antivirus e aggiornamenti dipendono da PowerShell, che sotto
Wine non è disponibile: su Windows reale li ha verificati la CI, ma su una macchina virtuale, quindi senza contatori SMART né
batteria. Su un PC fisico con dischi veri, batteria ed eventi reali restano da provare. La temperatura del processore non viene
letta.

## 10. Versione 0.6.0: SMART, CrystalDiskMark, scheda tecnica, Defender e programmi inclusi

**Cosa è nuovo.**
- **Agente.** In `pcinfo`:
  - SMART letto direttamente dal disco (attributi ATA con soglie, registro di salute NVMe);
  - scheda tecnica da API native e dallo script.
- **Nuovi pacchetti dell'agente.**
  - `defender`: stato, minacce, scansioni con `MpCmdRun`, API `/api/defender`, comando `polaris-cli defender`;
  - `tools`: cassetta degli attrezzi, API `/api/tools` e `/api/open`.
- **Test del disco.** Usa il profilo di CrystalDiskMark con I/O sovrapposto.
- **Motore 1.2.0.** Sette metriche nuove (canali e velocità della memoria, Secure Boot, TPM, requisiti di Windows 11, minacce,
  protezione di Defender) e quattro azioni.
- **Interfaccia.** Tabella SMART e registro NVMe, griglia di CrystalDiskMark, schede Scheda tecnica, Antivirus e Cassetta degli
  attrezzi.
- **Guide.** 66 guide e 188 voci di glossario.
- **Pacchetto.** Contiene CrystalDiskInfo 9.9.2 e CrystalDiskMark 9.0.3 nella cartella `strumenti`.

**Test automatici.**

| Insieme | Esito |
| --- | --- |
| Motore, guide e catalogo (vitest) | 166 test superati, 84 dei quali sul computer: regole di stato SMART (attributo guasto alla soglia, attributi di attenzione 05, C5, C6, BB, bit di avviso NVMe), errori non correggibili non contati due volte, profilo del disco, memoria e canali, Secure Boot, TPM, Windows 11, minacce e protezione di Defender; il catalogo della cassetta, compresi i programmi inclusi |
| Agente (Go, anche con `-race`) | 116 test superati, tra cui: ATA pass-through e attributi costruiti byte per byte, registro NVMe; profondità di coda reale e interruzione del test del disco; topologia del processore e cache; interpretazione di stato e minacce di Defender ed esclusione reciproca con i test; lista bianca degli strumenti, rilevamento dei programmi installati, programmi inclusi (copia integra, alterata, mancante, architettura senza eseguibile), precedenza della copia verificata; API con codici `404`, `400`, `422` e `409` |
| Coerenza tra le parti | un test dell'agente confronta catalogo, siti e versioni incluse con `core/src/tools.ts`, `scripts/strumenti.sh` e `scripts/notices.sh` |
| Motore in goja | rapporto con SMART, scheda tecnica e Defender |
| `GOOS=windows go vet`, `gofmt`, `tsc` | nessun problema |

**Programmi inclusi: provenienza e integrità.**
- **Fonte.** Il sito ufficiale crystalmark.info rimanda alla pagina SourceForge del produttore.
- **Versioni.** Pubblicate da almeno 14 giorni: CrystalDiskInfo 9.9.2 del 25/07/2026 (la 9.9.3 aveva 8 giorni) e
  CrystalDiskMark 9.0.3 del 23/05/2026.
- **Download.** Il primo tentativo è stato rifiutato da un mirror di SourceForge (risposta `403`, non dal proxy dell'ambiente).
  Il secondo, servito da un altro mirror, è riuscito.
- **Dimensione e MD5.** Coincidono con quelli pubblicati da SourceForge per gli stessi file (8.533.389 byte, MD5
  `f27564837d3a4c77813bc69769bacf5c`; 3.725.706 byte, MD5 `b93d7c56381d0d765a3fc8238da611f0`). L'impronta SHA-256 degli
  archivi è fissata in `scripts/strumenti.sh`.
- **Estrazione.** Dopo l'estrazione i 642 + 242 file sono identici byte per byte a quelli degli archivi, senza file in più.
- **Firma digitale.**
  - Gli eseguibili contengono una firma Authenticode EV emessa da GlobalSign a CrystalMark Inc.: il soggetto è stato letto con
    OpenSSL.
  - Su Windows reale `Get-AuthenticodeSignature` la dà **Valid**.
- **Licenze lette** nell'archivio:
  - MIT per i due programmi e per PolyHook 2.0, win32-darkmode, menubar theme, NVMeInterpreter, SlotSpeedGetter, MailKit,
    MimeKit e DiskSpd;
  - BSD per opus-tools;
  - GCC Runtime Library Exception per libgcc;
  - licenza propria per la libreria AMD_RC2t7, le cui impronte coincidono con quelle dichiarate nel suo file.
- **CPU-Z.** La pagina ufficiale lo dichiara solo "freeware" e non ne concede la ridistribuzione: resta un collegamento.

**Interfaccia**, Chromium 141 sulla build di produzione:
- **axe-core** (WCAG 2.1 A/AA e buone pratiche): 0 violazioni.
  - 10 sezioni × 2 temi × desktop e telefono, reti Casa e Clinica.
  - Sezione Computer con un agente simulato (API intercettate) che riporta una copia inclusa, una alterata e un programma
    installato, in 4 combinazioni di tema e schermo.
- **A 390 px** nessuno scorrimento orizzontale; la tabella SMART diventa un elenco.
- **Immagini aggiornate:** dischi con SMART, test di velocità, scheda tecnica, Antivirus e programmi inclusi.

**Exe 0.6.0 sotto Wine 9.0:**
- **Prove precedenti di questa versione:**
  - test del disco con I/O sovrapposto completato, file di prova cancellato;
  - scheda tecnica letta dalle API native;
  - API di Defender e degli strumenti con i codici attesi.
- **Programmi inclusi**, su una copia del pacchetto. Nessun programma è stato avviato sotto Wine.
  - `/api/tools` riconosce CrystalDiskInfo 9.9.2 e CrystalDiskMark 9.0.3, senza percorsi.
  - Dopo l'aggiunta di un byte a `DiskMark64.exe` la copia risulta alterata e `/api/open` risponde `422` con il messaggio.
  - CPU-Z non installato: `422`. Un percorso al posto dell'identificativo: `404`.
- **Interfaccia servita dall'exe:**
  - badge "Incluso in Polaris" e pulsanti Apri;
  - avviso sulla copia alterata, poi scomparso dopo il ripristino del file;
  - scorciatoie nelle schede Dischi e Test di velocità;
  - nessun errore della pagina, anche a 390 px.

**Difetti trovati e corretti durante il lavoro:**
1. La tabella SMART era troppo larga sui telefoni ed ereditava le maiuscole delle intestazioni: ora compatta e, sugli schermi
   stretti, a elenco.
2. Gli errori non correggibili comparivano due volte, dai contatori di Windows e dagli attributi 187/198.
3. Una regola CSS per il telefono era scritta prima di quella generale e non aveva effetto.
4. L'avanzamento dell'inventario di rete poteva fermarsi a 5 su 6: due goroutine riferivano in ordine inverso.
5. Le dimensioni da 10 TB in su avevano troppi decimali.
6. Nel collaudo in CI `@($null).Count` vale 1 in PowerShell e falsava il numero di attributi SMART stampato.

**Windows reale (CI).** Run 39180459370 sul commit `1eceb50`: tutti i passi verdi su Windows Server 2025 Datacenter 24H2 (build
26100.33438), eseguito come amministratore. Verdi anche i run dei commit precedenti: SMART, profilo di CrystalDiskMark, scheda
tecnica, Defender, cassetta degli attrezzi.
- **Scheda tecnica.**
  - Macchina virtuale Hyper-V, firmware UEFI, Secure Boot disattivato, nessun TPM.
  - Processore AMD famiglia 25 modello 1, con cache L1/L2/L3 e istruzioni fino ad AVX2.
  - Due moduli di memoria virtuali senza velocità dichiarata.
- **SMART.** I dischi virtuali non forniscono attributi: è il comportamento atteso, e compare la spiegazione.
- **Test del disco breve.**

  | Profilo | Lettura MB/s | Scrittura MB/s |
  | --- | --- | --- |
  | SEQ1M Q8T1 | 527,4 | 178,2 |
  | SEQ1M Q1T1 | 406,3 | 176,1 |
  | RND4K Q32T1 | 21,3 (5.208 IOPS) | 2,5 (609 IOPS) |
  | RND4K Q1T1 | 19,4 (4.728 IOPS) | 2,7 (653 IOPS) |

  Nessun file di prova rimasto.
- **Microsoft Defender.**
  - Modalità normale, protezione in tempo reale e da manomissioni disattivate sul runner.
  - Firme 1.461.96.0 di giornata, cronologia vuota.
  - Via API: azione non valida `400`; scansione rapida avviata, test di velocità rifiutato durante la scansione, interruzione
    riuscita.
  - Da riga di comando: scansione rapida completata in 41 s, nessuna nuova minaccia.
- **Programmi inclusi.**
  - Firma **Valid** di CN=CrystalMark Inc. per i due eseguibili.
  - `/api/tools` con le versioni 9.9.2 e 9.0.3.
  - `/api/open` ha avviato `DiskMark64.exe` e `DiskInfo64.exe` dalle loro cartelle (poi chiusi).
  - Con un byte aggiunto a `DiskMark64.exe` la copia è segnalata come alterata, `/api/open` risponde `422` e il programma non
    parte.
- **Finestra WebView2.** Titolo "STARNET Polaris", 6 processi `msedgewebview2`.

**Avvertenze.**
- **Dischi fisici.** SMART e registro NVMe sono verificati con strutture costruite byte per byte e sui dischi virtuali della CI,
  che non hanno attributi: su un PC fisico con dischi SATA e NVMe veri restano da provare.
- **Scheda tecnica.** Core P ed E, moduli di memoria reali e TPM vanno provati su hardware vero.
- **Minacce di Defender.** Le minacce della cronologia sono verificate solo con i test: il runner non ne aveva.
- **Permessi di amministratore.** In CI i programmi inclusi sono partiti senza richiesta, perché il runner è già amministratore.
  Su un PC normale CrystalDiskInfo chiede i permessi; il messaggio per una richiesta annullata è verificato solo con i test.
- **Licenze.** Le condizioni sono riportate come lette nei testi originali. Non sono una consulenza legale: in particolare la
  clausola sulla vendita della libreria AMD_RC2t7 va verificata se Polaris venisse distribuito a pagamento.

## 11. Versione 0.7.0: programmi scaricati, kit senza Internet, documento, animazioni, suoni e velocità dei core

**Cosa è nuovo.**
- **Agente.**
  - `tools.Fetcher`: versioni portable scaricate su richiesta dal sito del produttore (CPU-Z, HWiNFO, AdwCleaner, Microsoft
    Safety Scanner, ESET Online Scanner, Autoruns, Process Explorer, WizTree) e verificate con la firma Authenticode al download
    e a ogni avvio; kit per i PC senza Internet nella cartella `strumenti-scaricati` accanto a Polaris.
  - `cpuclock`: velocità dei core in tempo reale dai contatori delle prestazioni di Windows (PDH), senza driver.
  - `winps`: avvio di Windows PowerShell senza i moduli ereditati da PowerShell 7.
  - Bus nominale del processore (SMBIOS) nella scheda tecnica.
  - API `/api/tools/fetch`, `/api/tools/kit`, `/api/tools/remove`, `/api/cpu/clock`; comandi `polaris-cli report --html`,
    `tools status`, `tools kit`, `clock`.
- **Motore.** Documento stampabile sullo stato del PC (`document.ts`), HTML A4 autonomo, usato anche dall'exe tramite goja.
- **Interfaccia.** Cassetta degli attrezzi con download, conferma, avanzamento e kit; anteprima del documento con stampa, PDF e
  HTML; icone e caricamenti animati; suoni con interruttore; velocità dei core in tempo reale nella scheda tecnica.
- **Guide.** 66 guide e 192 voci di glossario (nuove: Core Speed, Turbo, BCLK, Moltiplicatore).
- **Pacchetto.** BlueScreenView 1.55 si aggiunge a CrystalDiskInfo e CrystalDiskMark nella cartella `strumenti`.

**Test automatici.**

| Insieme | Esito |
| --- | --- |
| Motore, guide, interfaccia (vitest) | 179 test superati, tra cui: documento (sezioni, caselle del piano, logo a colori, nessuna risorsa esterna, filtro di MAC e IP pubblici, stili confinati in `.pdoc`); suoni con un contesto audio finto (note, inviluppi senza clic, preferenza salvata, muti fino al primo gesto, segnali non accavallati); simulazione e storico della velocità dei core |
| Agente (Go, anche con `-race`) | 141 test superati, tra cui: download con server TLS di prova (rimandi, host ammessi, file troppo grandi, pagine web al posto del file, zip con percorsi fuori cartella, impronta, firma attesa e diversa, interruzione, nuovi tentativi); kit (copia nel kit vista da un altro profilo senza rete, precedenza della copia del PC, eliminazione, cartella non scrivibile senza percorsi nel messaggio); cache delle impronte; preparazione del kit via API (coda, pronti, non riusciti, interruzione, eliminazione di un programma in coda rifiutata); ambiente di PowerShell senza `PSModulePath` e prima riga d'errore; frequenza dei core (ordinamento numerico, riserva della nominale, valori assurdi scartati, due raccolte alla prima lettura, cache, chiusura per inattività, riapertura dopo un errore); API `/api/cpu/clock` con `200`, `501` e `503` |
| Coerenza tra le parti | un test dell'agente confronta il catalogo dei download (host, firmatario, versione fissata, scadenza) con `core/src/tools.ts` |
| Download reali (`-tags realnet`, prova manuale) | i sette programmi sotto i 100 MB scaricati dai siti veri con gli stessi rimandi, host, limiti e impronte dell'agente; fuori da Windows la firma non si può verificare e la prova lo dichiara |
| `go vet` (Linux, Windows amd64 e arm64), `gofmt`, `tsc` | nessun problema; `vet` per Windows a 32 bit segnala costanti fuori misura in `pcinfo`, codice precedente: il pacchetto è solo a 64 bit |

**Licenze e provenienza.**
- **BlueScreenView 1.55** (NirSoft): gratuito e ridistribuibile senza modifiche, come dice la sua licenza; archivio con impronta
  SHA-256 fissata in `scripts/strumenti.sh`, testo della licenza in `THIRD_PARTY_NOTICES.md`.
- **Programmi scaricati.** Non sono nel pacchetto: CPU-Z non concede la ridistribuzione, gli altri hanno licenze proprie. Siti,
  firmatari e versioni sono stati verificati il 19/10/2026; il catalogo è in `windows/internal/tools/portable.go`.
- **Alternative open source** con licenze lette il 25/10/2026: [ALTERNATIVE-OPEN-SOURCE.md](ALTERNATIVE-OPEN-SOURCE.md).

**Interfaccia**, Chromium 141 sulla build di produzione, axe-core (WCAG 2.1 A/AA e buone pratiche):
- cassetta con un agente simulato: download in corso, conferma, copie pronte, scadute e alterate; 4 combinazioni di tema e
  schermo;
- documento aperto, in tema scuro e chiaro, desktop e telefono;
- kit: pronto, scelta dei programmi, preparazione in corso con un programma non riuscito, esito; barra con i suoni spenti;
- velocità dei core: demo in tema scuro, chiaro e a 390 px; agente simulato; errore con Riprova;
- audit completo sulla build finale: 10 sezioni × 2 temi × desktop e telefono, reti Casa e Clinica: **0 violazioni**;
- **Comportamento verificato con gli stessi script**: richiesta del kit senza Safety Scanner e senza un programma tolto dalla
  scelta; messaggio finale di avviso con il suo suono; un tocco cambiando sezione, due note aprendo il documento, nessun suono a
  interruttore spento, conferma alla riaccensione; una lettura al secondo della velocità dei core, nessuna lettura in pausa, con
  un'altra scheda aperta o dopo un errore, ripresa con Riprova.

**Windows reale (CI).** Windows Server 2025 Datacenter 24H2 (build 26100.33650) su una macchina virtuale Hyper-V con processore
AMD EPYC 7763 (2 core, 4 thread), eseguito come amministratore. Tutti i passi verdi anche nel run finale 40182647278.
- **Programmi scaricati** (run 40088230616, commit `777f96f`): Autoruns 14.3 (3 MB) con firma di Microsoft Corporation e CPU-Z
  3.01 (5,2 MB) con firma di CPUID scaricati e verificati; Autoruns64 avviato da Polaris; dopo un byte aggiunto
  all'eseguibile la copia risulta alterata, `/api/open` risponde `422`, il programma non parte e la copia si elimina.
- **Kit senza Internet** (run 40144127327, commit `bc0b15c`): kit preparato con Autoruns (9 file in `strumenti-scaricati`);
  da un profilo vuoto e con la rete in uscita bloccata dal firewall per `polaris-cli.exe` e `powershell.exe` (firewall attivo
  su 3 profili) `tools status` vede Autoruns "nel kit", il download di CPU-Z fallisce ("An attempt was made to access a socket
  in a way forbidden by its access permissions") e Autoruns64 parte dal kit con la firma verificata di nuovo.
- **Velocità dei core** (run 40182647278, commit `0779b3b`): da riga di comando tre letture di 3.231, 3.180 e 3.165 MHz, il
  132-130 % della nominale di 2.445 MHz (il turbo del processore è visibile, quindi i valori oltre il 100 % non vengono
  tagliati), un valore per ciascuno dei 4 processori logici; via API 3.216 e poi 3.208 MHz con l'ora aggiornata. Il firmware
  virtuale non dichiara la frequenza del bus: la riga del bus non compare, come previsto.
- **Documento**: `report --html` produce il documento con le sezioni attese e senza indirizzi MAC.

**Exe 0.7.0 sotto Wine 9.0** (build finale):
- `polaris-cli clock` si ferma con un messaggio chiaro: Wine non ha il contatore delle prestazioni del processore (errore PDH
  `0xC0000BB9`, contatore inesistente); `/api/cpu/clock` risponde `501` con lo stesso motivo.
- `/api/tools` elenca gli otto programmi scaricabili, il kit disponibile e i tre programmi inclusi; `tools status` funziona.
- Interfaccia servita dall'exe: nella scheda Processore il riquadro della velocità dei core mostra il motivo e il pulsante
  Riprova; nessun errore della pagina.

**Difetti trovati e corretti durante il lavoro:**
1. Sul collaudo in CI la verifica della firma usciva con codice 1: Polaris avviato da PowerShell 7 ereditava un
   `PSModulePath` con i moduli di PowerShell 7 in testa e `powershell.exe` caricava il `Microsoft.PowerShell.Security` sbagliato.
   Ora `winps` avvia Windows PowerShell senza quella variabile; lo stesso sarebbe successo aprendo Polaris da un terminale
   PowerShell 7.
2. L'elenco dei programmi scaricati ricalcolava lo SHA-256 di ogni eseguibile a ogni lettura, cioè ogni 400 ms durante un
   download: con Safety Scanner (oltre 200 MB) era pesante. Ora l'impronta si ricalcola solo se cambiano dimensione o data;
   prima di ogni avvio resta la verifica della firma.
3. Durante il kit la scheda del programma in corso mostrava "Interrompi il download", che avrebbe fermato tutto il kit: ora si
   interrompe solo dal pannello del kit.
4. Anteprima del documento: intestazione di tabella vuota, area scorrevole non raggiungibile da tastiera, punti di riferimento
   annidati; corretti fino a 0 violazioni.
5. Documento: la prima pagina restava mezza vuota per una regola di interruzione di pagina troppo rigida.
6. Cassetta: due pulsanti "Scarica e apri" mentre la conferma era aperta; barra del documento che andava a capo sui telefoni.
7. Velocità dei core: l'elenco delle barre aveva `role="img"` su un `<ul>` (axe: elementi di elenco senza elenco), il pallino
   "dal vivo" finiva da solo su una riga sui telefoni e con pochi core le barre restavano schiacciate a sinistra.
8. Un test dell'API dei download poteva leggere lo stato prima dell'avanzamento (corsa rilevata con `-race`).

**Avvertenze.**
- **PC mai collegati a Internet.** La verifica della firma usa i certificati già presenti in Windows. In CI ha funzionato con la
  rete bloccata, ma le liste di revoca potevano essere già in cache e i certificati principali erano presenti. Su un PC mai
  collegato potrebbe mancare il certificato principale di un produttore: allora la firma non risulta valida e Polaris non avvia
  il programma (comportamento sicuro, da provare su un PC isolato).
- **Kit su chiavetta.** Provato su disco NTFS in CI, non su una chiavetta FAT32 o exFAT reale.
- **Firme verificate su Windows** per Autoruns e CPU-Z; per gli altri sei programmi download, host e impronte sono provati con i
  siti veri, la firma solo con i test (fuori da Windows non si può verificare).
- **Velocità dei core.** Verificata sulla macchina virtuale della CI, con il turbo visibile. Processori ibridi (core P ed E con
  nominali diverse), bus e moltiplicatore dichiarati da un firmware vero e portatili a batteria vanno provati su PC fisici.
- **Suoni.** Verificati con un contesto audio finto; l'ascolto reale dentro WebView2 resta da provare su un PC.
- **Licenze.** Le condizioni sono riportate come lette nei testi originali; non sono una consulenza legale.

## 12. Versione 0.8.0: monitor dei sensori senza driver, come HWiNFO

**Cosa è nuovo.**
- **Agente.**
  - `pdh`: lettura dei contatori delle prestazioni di Windows estratta in un pacchetto comune (anche per la velocità dei core).
    I contatori senza carattere jolly si leggono con `PdhGetFormattedCounterValue`. Sui Windows senza risorse in inglese i nomi
    degli insiemi della versione 2 si traducono con `PerfEnumerateCounterSet` e `PerfQueryCounterSetRegistrationInfo`.
  - `sensors`: processore (utilizzo, utilità, frequenze, limite di prestazioni, stati C, interrupt e DPC, consumi RAPL dove
    Windows espone Energy Meter), zone termiche ACPI, scheda video (utilizzo per motore e memoria dai contatori; temperatura,
    ventola, potenza, frequenze e tensione dal driver con D3DKMT), memoria, dischi (attività, velocità, tempo di risposta,
    temperatura da Windows o da SMART ogni 30 secondi), rete, batteria (IOCTL della classe batteria) e sistema; ciò che manca
    su un PC finisce in un elenco di note.
  - API `GET /api/sensors`; comando `polaris-cli sensors` con riepilogo (attuale, minimo, massimo, media), `--all`, `--csv`
    scritto riga per riga e `--json` stampato man mano.
- **Interfaccia.** Riquadro Computer > Sensori: riquadri di sintesi, una tabella per dispositivo con attuale, minimo, massimo e
  media, grafico di ogni sensore, righe di dettaglio, pausa, azzeramento, CSV per Excel, avvisi con suono e isteresi, demo
  simulata e dichiarata. La scorciatoia verso HWiNFO compare anche quando HWiNFO è stato scaricato da Polaris.
- **Guide.** 67 guide (nuova: "Sensori in tempo reale") e 199 voci di glossario (nuove: Limite di prestazioni, Zona termica
  ACPI, RAPL, Stati C, DPC, WDDM, HWiNFO).

**Fonti delle interfacce di Windows**, verificate il 30/10/2026 prima di scrivere il codice:
- **Scheda video (D3DKMT).** Valori di `KMTQUERYADAPTERINFOTYPE` (8, 13, 15, 25, 61, 62, 63), strutture e unità (temperatura
  in decimi di °C, potenza in decimi di punto percentuale, frequenze in Hz, tensione in mV) confermati da due copie
  indipendenti delle intestazioni Microsoft (libdxg e le intestazioni incluse in System Informer, con licenza MIT), dalle
  associazioni windows-rs e dall'intestazione di Wine compilata per x86, x64 e ARM64. La pagina di Microsoft Learn elenca i
  valori senza numeri e salta il 14: numerarla per posizione darebbe valori sbagliati.
- **Batteria.** Codici IOCTL, strutture, valori "sconosciuto" e unità confermati da intestazioni mingw-w64, ReactOS e
  windows-sys; filtro delle batterie di sistema come nell'esempio di Microsoft.
- **Temperatura dei dischi.** `StorageDeviceTemperatureProperty` = 52 e strutture verificate con asserzioni compilate sulle
  intestazioni mingw-w64 per tre architetture.
- **Contatori.** Nomi, unità e tipi dalla documentazione di Microsoft; **Energy Meter** (potenza in milliwatt) ha una sola fonte,
  codice di terze parti: va verificato su un PC che lo espone.
- **Windows senza inglese.** Il fallimento di `PdhAddEnglishCounterW` sugli insiemi della versione 2 è documentato e riprodotto
  su Windows 11 in tedesco dal progetto windows_exporter (PR 2709, ottobre 2026), che usa lo stesso rimedio.

**Test automatici.**

| Insieme | Esito |
| --- | --- |
| Motore, guide, interfaccia (vitest) | 189 test superati, tra cui: attuale, minimo, massimo e media, grafici e registro; azzeramento; soglie verso l'alto e verso il basso; avvisi una volta sola, riarmo con margine anche sul tempo di risposta, allarmi prima degli avvisi e rinvio di quelli in eccesso; pause come interruzioni e letture ripetute scartate; CSV con marca UTF-8, punto e virgola, virgola decimale e testi resi sicuri; simulazione della demo coerente con i due PC |
| Agente (Go, anche con `-race`) | 164 test superati, tra cui: costruzione dei gruppi da letture finte (processore e core, potenza RAPL, zone in kelvin e decimi, GPU con più processi e più motori dello stesso tipo, LUID, schede software escluse, memoria, istanze dei dischi, rete senza interfacce virtuali, batteria, sistema); note su ciò che manca; decodifica di batteria, telemetria GPU e temperatura dei dischi da buffer costruiti byte per byte; traduzione dei nomi dei contatori con un registro finto; registro e CSV scritto man mano; chiusura per inattività anche dopo una lettura servita dalla cache (difetto presente anche nella velocità dei core, corretto); API `/api/sensors` con `200`, `501` e `503` |
| `go vet` (Windows amd64, 386 e arm64), `gofmt`, `tsc` | nessun problema nei pacchetti nuovi; `vet` a 32 bit segnala ancora le costanti di `pcinfo`, codice precedente |

**Revisione indipendente.** Tre revisori (agente Go, interfaccia, testi e documentazione) e un secondo revisore per ogni area,
che ha ricontrollato ogni rilievo sul codice: 33 rilievi (alcuni sono lo stesso difetto visto da due aree), 29 confermati e
corretti, 4 scartati (risveglio dei dischi meccanici, già detto nella guida; differenza tra le due simulazioni della demo;
minuscole negli avvisi; descrizione di HWiNFO nel glossario). I principali: fonti che restavano
aperte dopo l'ultima lettura servita dalla cache; registro CSV scritto solo alla fine (perso se il PC si bloccava); nota
sull'amministratore mostrata anche per chiavette USB e dischi virtuali; utilizzo della GPU sommato tra motori dello stesso tipo;
livelli di attenzione e allarme indicati solo dal colore; valori troncati nella tabella tra 641 e 1279 px.

**Interfaccia**, Chromium 141 sulla build di produzione, axe-core (WCAG 2.1 A/AA e buone pratiche):
- monitor nella demo: portatile di casa in tema scuro, ambulatorio in tema chiaro, telefono a 390 px senza scorrimento
  orizzontale della pagina; dettagli, grafico, gruppi chiusi e riaperti, pausa (nessuna lettura in più), azzeramento, CSV
  scaricato e controllato, valori conservati cambiando sezione;
- agente simulato: avviso "Attenzione" con suono quando la temperatura della GPU supera la soglia, riga evidenziata con icona,
  errore `501` con il motivo e Riprova, nessuna lettura dopo l'errore;
- **0 violazioni** sul monitor in tutti gli stati e nell'audit completo delle 10 sezioni × 2 temi × desktop e telefono.

**Exe sotto Wine 9.0.** Wine non implementa `PdhGetFormattedCounterArrayW`: la prima versione si fermava con "unimplemented
function". Ora i contatori senza carattere jolly si leggono uno per uno e quelli che mancano si saltano: `polaris-cli sensors`
mostra memoria e tempo dall'avvio con le note su ciò che manca, il JSON è valido, un percorso CSV sbagliato si segnala subito e
il registro si scrive riga per riga. Con l'exe del pacchetto, l'interfaccia servita dall'agente sotto Wine mostra la sezione
Sensori con memoria e sistema, le note su ciò che manca e nessun errore della pagina; la stessa prova ha trovato una virgola
mancante ("15.7 GB utilizzabili", ora "15,7 GB").

**Windows reale (CI).** Windows Server 2025 Datacenter 24H2 (build 26100.33650) su macchine virtuali Azure con 2 core e 4
thread, eseguito come amministratore; tutte le run dalla 29 alla 34 verdi.
- **Monitor da riga di comando** (run 41106718717, commit `9a2048e`, Intel Xeon Platinum 8370C): processore con utilizzo
  5,2 %, utilità 7,4 %, frequenza effettiva media 3.321 MHz (il 119 % della base, quindi turbo visibile), limite di prestazioni
  100 % e le righe di dettaglio dei 4 processori logici; memoria (16 GB); due dischi con attività, velocità e tempo di risposta;
  due schede di rete; sistema. Note su ciò che manca coerenti con una macchina virtuale: niente Energy Meter, niente zone
  termiche, e la nota sulla scheda video assente perché nessuna scheda viene mostrata. CSV di 3 letture e 47 colonne; via API
  7 gruppi con l'ora aggiornata da una lettura all'altra.
- **Temperatura dei dischi** (run 41101981191, Intel Xeon Platinum 8573C): i due dischi NVMe virtuali di quella macchina
  riportavano 50 °C e 72 °C; i dischi "Msft Virtual Disk" delle run successive non riportano temperatura e la riga non compare.
- **Windows senza inglese, traduzione forzata** con `POLARIS_PDH_LOCALIZED=1` (run 41103576216 e 41106718717): l'insieme
  Processor Information si trova attraverso le funzioni di registrazione della versione 2 e si legge con `PdhAddCounterW`;
  frequenza 3.072 e 3.207 MHz nel monitor, 3.024 e 3.429 MHz nella velocità dei core. Gli insiemi della versione 1 (dischi,
  rete, memoria) non passano da questa strada, come previsto: con la traduzione forzata mancano, nell'uso normale si leggono con
  i nomi inglesi, che per loro esistono su ogni Windows.

**Difetti trovati e corretti durante il lavoro** (oltre ai rilievi della revisione indipendente):
1. Sotto Wine, Polaris si fermava sulla prima lettura dei contatori senza carattere jolly; ora si leggono con la funzione per
   un solo valore.
2. La nota sulla telemetria della scheda video compariva anche senza nessuna scheda mostrata (la macchina virtuale della CI
   ha solo un adattatore video senza motori di calcolo).
3. La velocità dei core della 0.7.0 poteva non funzionare su un Windows installato solo in italiano: ora usa la stessa
   traduzione dei nomi.
4. Valori troncati nella tabella con le colonne fisse; grafico della batteria in valore assoluto; demo con un avviso ogni
   minuto.

**Avvertenze: cosa resta da provare su PC fisici.**
- **Scheda video dedicata.** Temperatura, ventola, potenza, frequenze e tensione dal driver non si possono provare in CI (le
  macchine virtuali non hanno una GPU). Costanti e strutture sono verificate su più fonti e la decodifica è provata con buffer
  costruiti a mano, ma la lettura va confermata su una scheda NVIDIA o AMD recente.
- **Consumi (Energy Meter).** Nome dei canali e unità (milliwatt) hanno una sola fonte: da verificare su un portatile Intel
  recente.
- **Batteria e zone termiche.** Provate con dati costruiti a mano e nella demo, non su un portatile vero.
- **Windows solo in italiano.** La traduzione dei nomi è provata forzandola su Windows in inglese e, da windows_exporter, su
  Windows 11 in tedesco; manca la prova su un'installazione italiana senza risorse in inglese.
- **Dischi SATA e meccanici.** La temperatura SMART da amministratore e il risveglio dei dischi meccanici fermi vanno provati su
  un PC con dischi veri.
- **Ciò che richiede un driver** (temperature e tensioni di processore e scheda madre, ventole) resta escluso per scelta: per
  quei valori c'è HWiNFO.

## 13. Versione 0.9.0: "Cosa occupa spazio", l'analisi dello spazio come WizTree

**Cosa è nuovo.**
- **Agente.** Pacchetto `space`: legge l'elenco delle cartelle di un'unità con `GetFileInformationByHandleEx`
  (`FileIdBothDirectoryInfo`, 64 KB per chiamata, otto lettori in parallelo), senza aprire i file e senza cancellare nulla.
  Spazio allocato e dimensione dei dati, collegamenti fisici della cartella di Windows contati una volta, giunzioni e link
  simbolici non seguiti, file solo online di OneDrive contati a parte e mai aperti, cartelle non leggibili ed errori del disco
  distinti; albero ridotto alle 1500 cartelle più grandi, 100 file più grandi, tipi e categorie, cartelle note di Windows.
  Percorsi senza nomi utente, indirizzi e-mail e SID. API `POST/GET/DELETE /api/space` e `POST /api/space/open` (apre in
  Esplora file solo elementi dell'ultima analisi, per numero); comando `polaris-cli space [C:|cartella] [--top N] [--json]`.
- **Interfaccia.** Computer > Cosa occupa spazio: barra dell'unità, mappa a riquadri a due livelli navigabile anche da
  tastiera, tabella delle cartelle con "Apri", file più grandi con "Mostra", tipi di file, cartelle note in cinque gruppi (si
  libera con Windows, si libera dal programma, da rivedere, da impostazione, non toccare) con cosa sono e come liberarle. Demo
  simulata e dichiarata per il portatile di casa (C: quasi pieno) e per l'ambulatorio (C: e archivio D:).
- **Motore 1.3.0.** Misura "Spazio recuperabile" per unità; lo spazio libero scarso dice dove sta lo spazio; azioni nuove
  (scoprire cosa occupa spazio, rimuovere Windows.old, rivedere download e file grandi, compattare i dischi virtuali); sezione
  nel documento stampabile con totali, tipi e cartelle note, senza nomi di file o di cartelle personali.
- **Guide.** 68 guide (nuova: "Cosa occupa spazio: analisi del disco e pulizia sicura") e 208 voci di glossario (nuove:
  Spazio allocato, Collegamento fisico, File solo online, WinSxS, Windows.old, hiberfil.sys, pagefile.sys, Mappa a riquadri,
  Sensore memoria).

**Fonti delle interfacce di Windows**, verificate il 30/10/2026 prima di scrivere il codice:
- **Struttura `FILE_ID_BOTH_DIR_INFO`.** Scostamenti (0 prossima voce, 24 ultima scrittura, 40 dimensione, 48 spazio
  allocato, 56 attributi, 60 lunghezza del nome, 64 `EaSize`, 96 numero del file, 104 nome) confermati compilando `offsetof`
  sulle intestazioni mingw-w64 con gcc e clang per 386, amd64 e arm64 e confrontati con MS-FSCC; uguali sulle tre
  architetture. La copia interna di Go dichiara `ShortNameLength` a 32 bit (sposta `ShortName`, che Polaris non legge): per
  questo le voci si leggono a scostamenti fissi dal buffer e non con una struttura Go. `EaSize` contiene il tag di reparse
  quando c'è l'attributo, come in `os.ReadDir`.
- **Protocollo.** Fine con `ERROR_NO_MORE_FILES`; la prima lettura della radice di un'unità vuota risponde
  `ERROR_FILE_NOT_FOUND` (documentato in MS-FSA e gestito così anche da Go); classe senza numero del file
  (`FileFullDirectoryInfo`, nome a 68) per i file system che non accettano l'altra.
- **Collegamenti e reparse.** Tutti i nomi di un file con più collegamenti fisici hanno lo stesso numero di file; Esplora
  file somma i collegamenti di WinSxS e ne mostra una dimensione maggiore del reale (documentazione Microsoft). Bit di
  surrogato del nome `0x20000000` (giunzioni, link simbolici, punti di montaggio); attributi dei file solo online
  (`RECALL_ON_DATA_ACCESS`, `OFFLINE`) e `RtlSetProcessPlaceholderCompatibilityMode` (Windows 10 1803+) per vederli.
- **Consigli di pulizia.** Windows.old eliminata da Windows 10 giorni dopo l'aggiornamento (da 2 a 60 con DISM); file
  temporanei non modificati da più di una settimana; Ottimizzazione recapito (3 giorni, 20 % dello spazio disponibile);
  `Dism /AnalyzeComponentStore`, `/StartComponentCleanup` e `/ResetBase`; `powercfg /h /type reduced` e `/h off`; OneDrive
  "Libera spazio"; compattazione dei VHDX solo a macchina spenta. Con una sola fonte o nessuna, e quindi scritti come da
  verificare o con cautela: il percorso della cache di Ottimizzazione recapito (solo un post di Microsoft Q&A),
  `swapfile.sys` (fonte non Microsoft), `$Windows.~WS` (nessuna pagina ufficiale). "Pulizia di Windows Update" riguarda
  l'archivio dei componenti, non `SoftwareDistribution\Download`: quella cartella è tra quelle gestite da Windows.

**Test automatici.**

| Insieme | Esito |
| --- | --- |
| Motore, guide, interfaccia (vitest) | 216 test superati, tra cui: disposizione della mappa (proporzioni, nessuna sovrapposizione, dentro il rettangolo, valori nulli); formati in italiano; catalogo con un testo per ogni cartella nota dell'agente; demo coerenti (somme dell'albero, figli in ordine, nessun nome utente, tipi non più piccoli dei file elencati, spazio non attribuito sotto il 10 %, cartelle note uguali alle loro cartelle); spazio recuperabile, azioni mirate, unità non di sistema, analisi interrotte; documento senza nomi di file; funzioni pure della scheda (durate, riconoscimento del PC dell'analisi, barra dell'unità, note) |
| Agente (Go, anche con `-race`) | 176 test superati, tra cui: analisi di un file system finto con collegamenti fisici tra System32 e WinSxS, giunzione, OneDrive, cartella negata, profili e Cestino; stesso risultato con 1 e con 16 lettori; 1555 cartelle con l'albero ridotto e le somme che tornano; interruzione e avanzamento; decodifica delle voci da buffer costruiti byte per byte (anche `FileFullDirectoryInfo` e numeri di file tutti 1); privacy (profili in Windows.old e su altre unità, e-mail, SID, lettere İ e Ⱥ, nomi comuni); errori del disco, cartelle sparite e permessi distinti; backup d'immagine esclusi dai dischi virtuali; API con avvio, doppio avvio, esclusione dei test di velocità, apertura solo per numero e per analisi, interruzione e errori; testo della riga di comando |
| `go vet` (Windows amd64, 386 e arm64), `gofmt`, `tsc` | nessun problema nei pacchetti nuovi; `vet` a 32 bit segnala ancora le costanti di `pcinfo`, codice precedente |

**Revisione indipendente.** Tre revisori (agente Go, interfaccia, motore e testi) e un secondo revisore per ogni area, che ha
ricontrollato ogni rilievo sul codice, spesso con prove: 35 rilievi, 30 confermati e corretti, 5 scartati (unità scritta dopo
le opzioni nella riga di comando; una lettura dello stato non riuscita; immagini disco contate in due elenchi; avvertenza su
`docker system prune`; controllo informativo del file di paging in CI). I principali:
- **privacy**: nomi dei profili rimasti solo in Windows.old o su altre unità, indirizzi e-mail nei nomi dei file di Outlook e
  SID del Cestino mostrati in chiaro; percorsi storpiati e un blocco con lettere che cambiano lunghezza in minuscolo (İ, Ⱥ);
- **agente**: una corsa sui dati in un test che rendeva la CI instabile; ogni errore di lettura presentato come problema di
  permessi; virgolette di un nome su una chiavetta preparata ad arte passate a Esplora file;
- **interfaccia**: esito perso rimontando la scheda; risultato unito a un rapporto importato o a un'altra demo; fuoco perso
  scendendo nelle cartelle; regione letta dagli screen reader aggiornata ogni 400 ms;
- **testi**: cache dei browser e download di Windows Update presentati come liberabili con gli strumenti di Windows;
  compattazione proposta anche per un backup d'immagine di sistema; "niente da recuperare" su un'analisi interrotta; numeri
  impossibili nella demo dell'ambulatorio.

**Interfaccia**, Chromium 141 sulla build di produzione, axe-core (WCAG 2.1 A/AA e buone pratiche):
- demo del portatile e dell'ambulatorio in tema scuro e chiaro, su desktop e a 390 px: scheda vuota, analisi in corso,
  risultato con le quattro schede, fuoco su un riquadro e discesa con Invio; nessuno scorrimento orizzontale della pagina;
- agente simulato: avanzamento, risultato con "Apri" e "Mostra", apertura che invia solo unità, numero e `startedAt`, errore
  404 mostrato;
- **0 violazioni** in tutti gli stati. Le immagini hanno mostrato tre difetti, corretti: la mappa vuota dopo la discesa in una
  cartella (l'osservatore della larghezza restava sull'elemento rimosso), lo scorrimento orizzontale a 390 px (una griglia
  senza colonna minima) e i riquadri di secondo livello inutili nelle cartelle senza sottocartelle.

**Exe sotto Wine 9.0.** `polaris-cli space C:` legge 845 file e 119 cartelle in meno di un secondo; l'interfaccia servita
dall'exe esegue un'analisi vera con l'agente (unità C: e Z:), senza errori della pagina. La prova ha trovato due difetti,
corretti: il percorso delle cartelle note scritto come nella variabile d'ambiente invece che come sul disco, e il nome della
guida nella riga di comando.

**Windows reale (CI).** Windows Server 2025 (immagine windows-2025-vs2026 20261021.278.1) su una macchina virtuale Azure,
eseguito come amministratore. Run 39 (commit `db20adc`) e run 44 (commit `67c373f`, con le correzioni della revisione):
- **cartella di Windows**: 14,65 GB in 122.840 file e 41.247 cartelle, letti in 51 s la prima volta e in 2 s la seconda
  (cartelle già in memoria); 1,15 GB di collegamenti fisici contati una volta; dati per 26,3 GB contro 14,7 GB occupati, segno che lo spazio allocato delle voci tiene
  conto della compressione dei file di sistema (da confermare con un confronto file per file); 4.434 file di System32 nell'analisi di
  Windows contro i 4.474 nomi di file per .NET; anche analizzando la sola System32 Polaris ne attribuisce 4.463, perché i file con un altro
  nome che viene prima in ordine alfabetico (per esempio in `System32\DriverStore`) si contano una volta, là. Il confronto
  esatto della run 43 era quindi sbagliato come prova: ora è un controllo di buon senso (entro il 2 %) e i conteggi esatti si
  provano su cartelle dal contenuto noto;
- **unità C: intera**: 116,8 GB letti su 128 GB occupati, 1.152.556 file e 208.278 cartelle in 403 s (disco della macchina
  virtuale con operazioni al secondo limitate), 18 cartelle riservate al sistema, nessun nome utente nel JSON; cartelle note:
  cache di Windows Installer 6,4 GB, cache dei pacchetti 1,78 GB, dischi virtuali 0,86 GB (tra cui il `system.vhd` di WSL),
  WinSxS 0,69 GB al netto dei collegamenti;
- **API**: analisi di D: in background (3,2 GB in 1.343 file), apertura di un numero sconosciuto rifiutata con 404,
  interruzione di C: con il risultato parziale (100.562 file letti);
- **cartella NTFS dal contenuto noto** (run 44): esattamente 53 file, 5 cartelle e 6.483.968 byte; la giunzione non è
  seguita, il collegamento fisico fuori dalla cartella di Windows conta con entrambi i nomi, nessuna cartella negata e nessun
  errore; il nome del profilo in `Users` e l'indirizzo e-mail nel nome di un file `.ost` non compaiono nel JSON;
- **FAT32 ed exFAT** (run 44), su dischi virtuali da 100 MB creati con diskpart e montati come unità T e U: la cartella di
  prova risulta esattamente di 21 file, 1 cartella e 635.000 byte su entrambi; la radice ha 22 file come per .NET (con le
  cartelle di sistema create da Windows); nessun errore; il nome del file system è riconosciuto;
- **da amministratore** il messaggio sulle cartelle non leggibili dice che sono riservate al sistema (3 nella cartella di
  Windows, 18 sull'unità), senza il consiglio inutile di riavviare come amministratore; tutte le run dalla 44 in poi verdi.

**Difetti trovati e corretti durante il lavoro** (oltre ai rilievi della revisione):
1. "Unità C::" nella riga di comando e nell'avanzamento.
2. Mappa vuota dopo la discesa in una cartella; titoli dei gruppi in maiuscolo; scorrimento orizzontale a 390 px.
3. Percorso delle cartelle note scritto come nella variabile d'ambiente; nome della guida nella riga di comando.
4. Virgolette mancanti nel passo della CI (run 40, solo lo script di prova); confronto esatto con .NET su System32 (run
   43, premessa sbagliata, vedi sopra).

**Avvertenze: cosa resta da provare su PC fisici.**
- **OneDrive.** I file solo online si riconoscono dagli attributi e `RtlSetProcessPlaceholderCompatibilityMode` li rende
  visibili; la CI non ha OneDrive: va provato su un PC con file solo online.
- **Chiavette vere.** FAT32 ed exFAT sono provati su dischi virtuali in CI; una chiavetta USB fisica (più lenta, rimovibile
  durante la lettura) non è stata provata.
- **Velocità.** Misurata solo sulla macchina virtuale della CI e sotto Wine. WizTree, che da amministratore legge
  direttamente la tabella dei file di NTFS, resta più rapido sui dischi con milioni di file.
- **"Apri in Esplora file".** In CI non c'è un desktop interattivo: provati il rifiuto dei numeri sconosciuti e di altre
  analisi e, con un agente simulato, che l'interfaccia invii solo il numero.
- **Consigli.** Nomi di menu e voci cambiano con gli aggiornamenti di Windows; i flussi alternativi dei file non si contano;
  lo spazio dei file compressi da WOF si legge dalle voci delle cartelle senza aprire i file.

## 14. Versione 0.10.0: schermate blu come BlueScreenView, mappa del Wi-Fi, velocità di Internet e certificati

**Cosa è nuovo.**
- **Schermate blu** (Computer > File delle schermate blu, `polaris-cli crashes`, `GET /api/crashes`): l'agente legge da solo,
  in sola lettura, le impostazioni dei dump (chiave `CrashControl`), i 50 minidump più recenti e l'intestazione di
  `MEMORY.DMP`. Per ogni file data, codice con nome e significato, parametri, versione di Windows e tipo; per i minidump a 64
  bit anche driver caricati, driver scaricati, stack salvato e il driver indicato come indizio, sempre con il metodo. Il
  motore segnala driver e codici ricorrenti, le impostazioni che impediscono di salvare i file e l'accesso che richiede
  l'amministratore; il conteggio resta in "Schermate blu" (il maggiore tra eventi 1001 e minidump del periodo).
- **Mappa del Wi-Fi per stanza** (sezione Wi-Fi, `polaris-cli wifi-survey`, `POST/GET/DELETE /api/wifi/survey`): segnale una
  volta al secondo, cambi di access point e ping al router ogni 200 ms per circa 15 secondi, poi una scansione; un giudizio
  per stanza con le azioni. Corretto anche il riconoscimento della banda a 6 GHz quando il canale arriva senza la frequenza.
- **Velocità di Internet** (sezione Internet, `polaris-cli speedtest --accetto`, `POST/GET/DELETE /api/speedtest`): client
  ndt7 di Measurement Lab scritto dalla specifica, con il consenso chiesto a ogni test; latenza a riposo e sotto carico
  (bufferbloat), ritrasmissioni, server usato. Nessun IP salvato o stampato.
- **Certificati dei servizi interni** (Infrastruttura, `polaris-cli certs`, `POST/GET /api/certs`): lettura del certificato
  durante la negoziazione TLS, solo verso indirizzi privati, con l'attendibilità calcolata da Windows su questo PC.
- **Motore 1.4.0**, 72 guide (nuove: certificati dei servizi interni, file delle schermate blu, Wi-Fi stanza per stanza, test
  di velocità di Internet) e 230 voci di glossario. Nuova dipendenza: `github.com/gorilla/websocket` 1.5.3 (BSD-2-Clause, del
  14/06/2024), solo per il test di velocità.

**Fonti**, verificate prima di scrivere il codice (dal 30/10/2026):
- **Minidump.** Intestazione `DUMP_HEADER64` e sezione triage dai layout pubblici (documentazione Microsoft e fonti aperte),
  senza esaminare binari proprietari; parametri con l'indirizzo per ogni codice dalle pagine dei codici di arresto di
  learn.microsoft.com (0xA, 0xD1, 0x1E, 0x7E, 0x8E, 0x3B, 0x50 e varianti); valori confrontati con un log pubblico di
  `.dumpdebug` (Windows 7 SP1 e Windows 10 19041), per esempio la dimensione del pool di stringhe e la regione dei driver
  scaricati. Pagina "Event ID 41" di Microsoft per il codice di arresto nell'evento Kernel-Power 41.
- **Wi-Fi.** Opcode di `WlanQueryInterface` (`current_connection` 7, `channel_number` 8, `rssi` 0x10000102), `dot11_BSS_type_any`
  3 e scostamenti di `WLAN_BSS_ENTRY` (BSSID 40, RSSI 56, `ullTimestamp` 72, `ullHostTimestamp` 80, frequenza 92, dimensione
  360), `WLAN_CONNECTION_ATTRIBUTES` (associazione 520, qualità +56) **confrontati con le intestazioni mingw-w64** con
  asserzioni statiche, per amd64 (gcc) e per arm64 e 386 (clang): tutti coincidono. Qualità in dBm con la regola lineare
  documentata da Microsoft (0 = -100 dBm, 100 = -50 dBm); jitter come in RFC 5481. Soglie: -67 dBm (Cisco, voce su Wi-Fi),
  -72 dBm (Juniper Mist, copertura predefinita), perdite sotto l'1 % e jitter sotto 30 ms (Microsoft Teams); le altre sono
  dichiarate come scelte di Polaris.
- **Velocità di Internet.** Specifica ndt7 (`ndt-server` v0.25.0: durata di 10 s per verso, chiusura entro 13-15 s, messaggi
  con `TCPInfo` e `BBRInfo`), Locate v2 (token di 60 s, fino a 4 server), informativa e regole d'uso di M-Lab (pubblicazione
  dell'IP, contributo per gli usi commerciali). La libreria ufficiale `ndt7-client-go` (Apache-2.0) dalla versione 0.10 chiede
  Go 1.25.5 e una versione non rilasciata di `gorilla/websocket`: per questo un client proprio.
- **Certificati.** `crypto/tls` di Go (lettura della catena senza rifiutarla, seconda negoziazione limitata a TLS 1.0/1.1) e
  `CertGetCertificateChain` con il solo archivio locale, senza download (`CACHE_ONLY_URL_RETRIEVAL`,
  `DISABLE_AUTH_ROOT_AUTO_UPDATE`).

**Test automatici.**

| Insieme | Esito |
| --- | --- |
| Motore, guide, interfaccia (vitest) | 354 test superati (138 in più della 0.9.0), tra cui: certificati 31 (soglie di scadenza, righe non valide sul campo giusto, porta del Desktop remoto, rapporto mostrato diverso, demo coerenti); schermate blu 28 (codici e famiglie, driver e codici ricorrenti, nessun doppio conteggio con gli eventi, conteggio "non verificabile" quando i file non si leggono e Windows non annota, registro eventi non letto, scheda resa in HTML per le letture interrotte, documento e rapporto senza percorsi, motore ES2015 in `node:vm`); mappa del Wi-Fi 34 (soglie, punto peggiore della stanza, router che ignora i ping, rete diversa rifiutata, alias degli access point senza doppioni e nessun BSSID negli export, mappa importata che non sostituisce quella salvata, dBm stimati dichiarati nel documento, motore ES2015); velocità di Internet 33 (bufferbloat anche con le sonde perse, contate per verso, avvertenze, consenso uguale tra interfaccia e agente, rapporto mostrato diverso, limite giornaliero, nessun IP nel documento); nuova analisi 5 (che cosa passa dal rapporto precedente: solo dall'agente, dallo stesso PC e dalla stessa rete, compresi nome della rete Wi-Fi e MAC del router); avvio dell'analisi 3 (un rifiuto per un'altra attività si mostra invece di sembrare un'analisi finita) |
| Agente (Go, anche con `-race`) | 268 test superati (92 in più), tra cui: minidump costruiti byte per byte a 64 e 32 bit, intestazione sola, dati incoerenti e limiti, driver dal parametro e dallo stack, lettura con permessi negati e interrotta (risultato parziale), e tre giri di fuzzing del parser (da 30 a 60 s) senza errori; misura del Wi-Fi con una radio e un pinger finti (roaming, scollegamento, cambio di rete, router muto, qualità al posto dei dBm, scansione con voci vecchie scartate) e 6 GHz dal solo canale; client ndt7 contro un M-Lab finto in TLS (Locate con 204/429/407/503, più server, token scaduti, upload dai contatori TCP del server, chiusura regolare avviata dal server, chiusura con un codice d'errore, connessione caduta senza chiusura, proxy CONNECT e 407, interruzione, nessun IP, porta, UUID o token nel risultato; limiti salvati su file e condivisi tra agente e riga di comando, file rovinato, cambio di giorno; giudizio della riga di comando uguale a quello del motore su 8 casi comuni); API con validazione, limiti, `Retry-After` ed esclusioni reciproche tra analisi, test della CPU o del disco, misura del Wi-Fi e test di velocità di Internet; certificati con servizi TLS veri su localhost |
| `go vet` (Linux e Windows amd64), `gofmt`, `tsc`, build Windows amd64 e arm64 | nessun problema |

**Revisione indipendente.** Ogni funzione ha avuto un costruttore, un revisore e un correttore separati, ognuno sulla propria
copia del repository; poi una seconda revisione sul codice unito. Rilievi della prima revisione: schermate blu 8 (7 corretti,
uno era un avviso sui conflitti di unione), mappa del Wi-Fi 9 (8 corretti, uno lasciato come scelta dichiarata: come pesare il
10° percentile del segnale), velocità di Internet 9 (tutti corretti). I principali:
- **velocità di Internet**: un bufferbloat grave (coda oltre un secondo, tipica dei collegamenti ADSL e FTTC in upload) risultava
  "contenuto" perché le sonde perse sotto carico venivano scartate; ora contano come "almeno" il tempo di attesa. L'upload
  "misurato dal server" usava un campo che il server vero di M-Lab non manda: ora viene dai contatori TCP del server. Un
  risultato vecchio si univa, riaprendo la pagina, al rapporto di un'altra rete;
- **mappa del Wi-Fi**: un router che ignora i ping rendeva critica ogni stanza (100 % di perdite); la mappa di una rete si
  ritrovava nel rapporto di un'altra con lo stesso gateway 192.168.1.1 (ora conta anche il nome della rete); nessuna stima
  quando la scheda non dà i dBm;
- **schermate blu**: un codice ripetuto spariva se il più frequente era un arresto provocato di proposito; "nessuna schermata
  blu" accanto a minidump recenti quando il registro eventi era stato svuotato; "nessun driver di terze parti" quando Polaris
  salta solo kernel e HAL.
- **Seconda revisione, sul codice unito**: quattro revisori (uno per funzione, uno per i punti di contatto) hanno trovato altri
  14 difetti reali, tutti riprodotti con prove: 3 sulle schermate blu, 2 sulla mappa del Wi-Fi, 4 sul test di velocità e 5 di
  integrazione. Tutti corretti, ognuno con un test che fallisce prima della correzione; poi un verificatore indipendente per
  gruppo ha cercato di smontare le correzioni. I principali:
  - **conteggi onesti**: senza amministratore e con Windows impostato per non annotare le schermate blu, il conteggio diceva
    "nessuna" e "Polaris le conta dai minidump" senza averli letti; ora è "non verificabile". Con il registro eventi non letto,
    i minidump recenti contano lo stesso e il giudizio lo dice;
  - **sonde perse per verso**: un download pulito nascondeva un upload con il 17,5 % di sonde perse e il giudizio diceva
    "contenuta"; la riga di comando non applicava la regola. Ora valgono per ogni verso e Go e TypeScript leggono gli stessi 8
    casi di prova;
  - **nuova analisi**: il test di velocità restava attaccato a un'altra rete con lo stesso indirizzo del router (192.168.1.1);
    inventario e certificati di un rapporto importato di un altro PC passavano nel rapporto di questo; una mappa importata
    sovrascriveva quella salvata; "Nuova analisi" rifiutata durante un test diceva "Analisi completata". Ora passa al rapporto
    nuovo solo ciò che viene dall'agente, dallo stesso PC e dalla stessa rete, e il rifiuto si mostra con il messaggio
    dell'agente;
  - **limiti del test di velocità**: valevano solo in memoria e non da riga di comando; ora sono in un piccolo file (giorno,
    numero, ora dell'ultimo test) condiviso da interfaccia e riga di comando.
  Il verificatore ha trovato un errore introdotto da una correzione (una connessione caduta descritta come "chiusa dal server
  con il codice 1006"), corretto con un test che lo riproduce. La verifica indipendente delle modifiche ai testi (documento e
  guide) non è stata completata per un limite di utilizzo degli agenti: sono state rilette a mano.

**Unione dei tre rami.** Conflitti solo additivi (import, esportazioni del motore, proprietà delle viste, stili, riga di comando,
server). L'unione ha mostrato due lacune, corrette: misura del Wi-Fi e test di velocità di Internet potevano partire insieme
(il traffico del test falsa ping e perdite della misura) e i rifiuti del test della CPU o del disco parlavano di "test di
velocità", ora ambiguo.

**Interfaccia**, Chromium 141 sulla build di produzione, axe-core (WCAG 2.1 A/AA e buone pratiche):
- ogni scheda nuova, durante il lavoro: demo di casa e della clinica, tema scuro e chiaro, 1366 e 390 px, stati iniziale, in
  corso, errore e risultato; agente simulato (lettura delle schermate blu senza e con amministratore, misura del Wi-Fi con
  avanzamento e salvataggio, finestra del consenso con il fuoco intrappolato, Esc e ritorno del fuoco, nessuna richiesta senza
  consenso);
- sulla build finale, l'intera pagina delle sezioni Computer, Wi-Fi, Internet e Infrastruttura, con misura e test simulati:
  **0 violazioni** e nessuno scorrimento orizzontale. Gli unici errori della console sono i 404 voluti dell'agente assente;
- la revisione d'integrazione ha riprodotto in Chromium, con un agente finto, i tre difetti della nuova analisi; il
  verificatore ha confermato che sulla build corretta non si ripresentano.

**Exe sotto Wine 9.0.** `polaris-cli version` dice 0.10.0 con il motore 1.4.0; `crashes` dice che le impostazioni dei dump non
si leggono e che la cartella non c'è (Wine non ha la chiave `CrashControl`); `wifi-survey` esce con codice 1 e "nessuna scheda
Wi-Fi presente", rifiuta una stanza vuota e 30 secondi; `speedtest` senza `--accetto` stampa il consenso e non contatta nessuno.

**Windows reale (CI).** Windows Server 2025 su una macchina virtuale Azure, eseguito come amministratore.
- **Certificati** (run 46-48): la run 47 ha trovato un difetto vero, corretto: "localhost" su Windows si risolve prima in `::1` e
  Polaris provava solo il primo indirizzo; ora prova gli indirizzi privati del nome uno dopo l'altro, prima gli IPv4. Dalla
  run 48 il servizio di prova con un certificato autofirmato risulta letto per indirizzo e per nome, con giorni alla scadenza
  e nome giusti, `untrusted-root` per Windows e `trusted` dopo l'importazione tra le radici del computer; un indirizzo
  pubblico è rifiutato senza collegarsi. La run 45 ha mostrato che il passo "Cosa occupa spazio" può superare i 25 minuti su
  un disco molto lento (cartella di Windows in 198 s invece di 51-64): il limite è salito a 45 minuti.
- **Schermate blu** (run 52): impostazioni lette da Polaris uguali a quelle di PowerShell (`CrashDumpEnabled` 7, dump
  automatico; cartella `%SystemRoot%\Minidump`; `LogEvent` 1), cartella dei minidump assente sul runner, nessun percorso di
  profilo nel JSON, lettura presente nel rapporto completo. **Dump vero di Windows** (run 55): un'istantanea del kernel creata senza
  arresto (la funzione usata da Gestione attività per "Crea file di dump della memoria del kernel in tempo reale"), di 1157 MB,
  con codice 0x161 e parametri scelti dalla prova; Polaris la legge dalla cartella dei minidump e ritrova esattamente codice e
  quattro parametri, 64 bit x64, build 26100 (uguale a quella del sistema), 4 processori (come per .NET), tipo "kernel a
  bitmap", ora giusta, sola intestazione perché non è un minidump. `Get-StorageDiagnosticInfo -IncludeLiveDump` invece non
  riesce a crearla su quella macchina (errore 0x85309c52).
- **Mappa del Wi-Fi** (run 52): il runner non ha il servizio WLAN; la misura finisce in 0,1 s con "il servizio Configurazione
  automatica WLAN (WlanSvc) non è attivo", codice 1, senza errori interni; via API la misura parte e finisce con lo stesso
  messaggio; dati non validi rifiutati con 400.
- **Velocità di Internet** (run 52): senza `--accetto` solo il testo del consenso (1440 caratteri, con l'informativa di M-Lab);
  via API consenso mancante o non `true` rifiutato con 400, 10 test disponibili anche dopo una misura del Wi-Fi.
  L'esclusione reciproca tra misura e test è provata nei test Go. **Nessun test reale verso M-Lab in CI**: pubblicherebbe l'indirizzo del runner.
- Tutte le run dalla 48 in poi verdi: la 51 sul codice unito, la 52 con i passi nuovi, la 55 con il dump vero, la 56 con
  tutte le correzioni della seconda revisione.

**Avvertenze: cosa resta da provare su PC fisici.**
- **Schermate blu.** L'intestazione è provata su un dump vero di Windows Server 2025; la sezione dei minidump con driver e
  stack no: non esistono minidump pubblici con una licenza che ne consenta l'uso, e una schermata blu non si può provocare
  sulle macchine della CI. Quella parte si basa su file costruiti dai layout pubblici e sui valori di un log pubblico; da
  provare su un PC con schermate blu vere, anche ARM64. I permessi
  predefiniti della cartella dei minidump non sono documentati da Microsoft: che serva l'amministratore è il caso osservato
  comunemente, e Polaris lo dice così.
- **Mappa del Wi-Fi.** I runner della CI non hanno Wi-Fi: frequenza di aggiornamento del segnale, ora dell'ultimo ascolto delle
  reti, stima dalla qualità, roaming reale e ping concorrenti vanno provati su un portatile con Wi-Fi e il permesso di
  posizione (Windows 11 24H2).
- **Velocità di Internet.** Mai provato contro M-Lab vero, per scelta. Nomi e unità dei campi `TCPInfo` vengono dalla
  specifica e dal sorgente di `ndt-server`; proxy con PAC o autenticazione NTLM/Kerberos non sono gestiti (il 407 è
  spiegato); i limiti salvati su file non sono un blocco tra processi: due avvii nello stesso istante possono passare entrambi.
- **Decisioni per STARNET.** Le regole d'uso di M-Lab chiedono a chi integra il test un'informativa sulla privacy propria,
  coerente con quella di M-Lab e con una parte sul GDPR, e un contributo agli usi commerciali (hello@measurementlab.net):
  vanno decisi prima di distribuire la versione. Indicazioni generali, da verificare, non una consulenza legale.

## 15. Versione 0.11.0: passi guidati nel piano d'azione e programmi nelle azioni

**Cosa è nuovo.**
- **Passi strutturati** per le 86 azioni (`ActionStep` in `core/src/engine/types.ts`, funzioni in `steps.ts`): 365 passi, di
  cui 110 strutturati; 67 con il pulsante che apre una pagina (in 46 azioni), 44 sul router, 4 su un altro dispositivo, 8
  comandi da copiare, 29 segnati "serve l'amministratore", 14 con il percorso di Windows 10, 3 solo per Windows 10 e 6 solo per
  Windows 11; 85 azioni su 86 con "Come verificare" (manca il confronto con il contratto, dove la verifica è la misura AGCOM).
  Titoli, spiegazioni, impatto e difficoltà sono rimasti identici: confrontati con uno script sul file prima e dopo.
- **Versione di Windows del PC**: dalla build del rapporto (22000 e oltre: Windows 11), poi dal nome; Windows Server e rapporti
  senza dati del PC mostrano entrambi i percorsi. Il piano e il rapporto di testo dicono quale versione seguono e che i nomi sono
  quelli di Windows 11 24H2 o di Windows 10 22H2.
- **Interfaccia** (`ui/plansteps.tsx`): spunta per ogni passo (salvata sul PC), pulsante "Apri …" per la pagina, "Apri il pannello
  del router", comando con "Copia" e accanto come aprire il Prompt dei comandi (normale o come amministratore, la stessa strada
  su Windows 10 e 11), avvertenze, "Come verificare", "Nuova analisi" e "Programmi utili per questa azione" (22 azioni), con lo
  stato e i pulsanti della cassetta e "Vai alla sezione" quando Polaris fa già la stessa cosa.
- **Comando con il driver giusto**: nel passo che cerca il driver ricorrente delle schermate blu il comando
  (`driverquery /v /fo csv | findstr /i <file>`, in CSV perché la tabella taglia le colonne lunghe come il percorso) contiene
  già il nome del file, solo se è un semplice nome `.sys` (lettere, cifre, punto, trattino); un rapporto importato con un nome
  costruito per aggiungere altri comandi lascia il segnaposto, che il passo dice di sostituire.
- **Agente**: 26 pagine in più nella lista bianca (42 in tutto): indirizzi `ms-settings:` dalla tabella "Launch Windows
  Settings" di Microsoft Learn (versione del 2/11/2026) e programmi di Windows senza argomenti. 13 non sono ancora usate dai
  passi e servono alla 0.12.0 (dispositivi, stampanti, BitLocker, account, Desktop remoto, UAC, servizi). `router-panel` apre
  nel browser il gateway dell'ultima analisi, solo IPv4 privato o link-local, in https se il router lo offre; un indirizzo nel
  corpo della richiesta è ignorato.
- **Permesso di posizione per il Wi-Fi** (Windows 11 24H2): il messaggio dell'agente citava un'etichetta non confermata;
  ora usa solo quelle confermate e la sezione Wi-Fi ha il pulsante "Apri le impostazioni della posizione".
- **Motore 1.5.0** (cambiano passi e rapporto di testo). Nessuna dipendenza nuova.

**Etichette italiane di Windows**, verificate l'8/11/2026 da tre ricerche indipendenti: valgono solo se due fonti
indipendenti le confermano (guide italiane come Aranzulla, Navigaweb, SmartWorld, NinjaOne, HTML.it, Fastweb; pagine dei
produttori come ASUS, Dell, Lenovo, Acer, Huawei, Brother), perché le pagine italiane di Microsoft sono in parte tradotte
automaticamente ("Firewall & protezione di rete", "Scarica & installa", "Rete & Internet") e da sole non bastano.
- Etichette corrette rispetto alla bozza: "Protezione fornita dal cloud" (non "basata sul cloud"), "Avvia analisi" (non
  "Analizza ora"), "Attiva/Disattiva Windows Defender Firewall", "Modifica le impostazioni di Controllo dell'account
  utente", "Pulizia file di sistema" (non "Pulisci"), "Installazioni di Windows precedenti", "Riavvia ora e individua
  eventuali problemi", "Migliore efficienza energetica", "Ripristino della rete" (non "Reimpostazione rete"), "Annulla
  memorizzazione" (non "Rimuovi"), "Cronologia applicazioni" in Gestione attività.
- Descritte senza virgolette dopo la revisione indipendente (una sola fonte, due articoli dello stesso sito o fonti in
  disaccordo): "Rimuovi file" e la voce delle installazioni precedenti in Impostazioni, il pulsante "Disinstalla" e la pagina
  dei programmi all'avvio di Windows 10, "Ripristina driver", la sottocartella dei certificati, il nome e il valore nelle
  Informazioni di sistema, il risultato della ricerca e il pulsante "Impostazioni..." per i file di dump, la protezione in
  tempo reale e gli aggiornamenti della protezione di Defender, i servizi di localizzazione (anche "di posizione"), il
  Prompt dei comandi come voce del menu Start, gli esempi inglesi delle proprietà delle schede di rete e del rapporto sulla
  batteria. Restano tra virgolette alcune etichette che le ricerche danno per confermate con conferme sottili (per esempio una
  guida più una pagina di Microsoft coerente con essa): le schede "Avanzate" e "Risparmio energia" di Gestione dispositivi,
  "Schede di rete", "DNS preferito" e "DNS alternativo", i nomi dei profili del firewall.
- Descritte senza virgolette perché non confermate o contese: l'opzione dell'analisi offline di Defender, il nome della
  cronologia della protezione, la sezione del firewall nell'app Sicurezza di Windows, le voci dell'elenco dei file di dump,
  il gruppo dei driver negli aggiornamenti facoltativi, il collegamento di Windows 10 agli aggiornamenti facoltativi, l'albero
  del Visualizzatore eventi ("Registri di Windows" o "Log di Windows"), la voce del menu Start per il Terminale come
  amministratore (per questo i comandi passano dal Prompt dei comandi, con "Esegui come amministratore", confermato), il nome
  della pagina della posizione ("Posizione" o "Percorso") e l'interruttore per le app desktop, i nomi delle modalità e delle
  combinazioni di risparmio energia oltre a "Bilanciato" e "Prestazioni elevate", il pulsante "Riavvia ora" di Windows Update
  (un solo produttore), la pagina "Informazioni" (tre varianti), le proprietà avanzate delle schede di rete (le decide il
  driver, spesso in inglese: per esempio "Preferred Band").
- Non raggiungibili durante la ricerca (403 o 503, non aggirati): tomshw.it, hwupgrade.it, notebookcheck.it,
  community.acer.com, windowsreport.com, epicgames.com, corsair.com, avg.com, support.hp.com e altri; il limite di ricerche per
  turno è finito prima della fine di ogni gruppo, e alcune voci sono rimaste da confermare.

**Test automatici.** vitest: 373 (19 in più della 0.10.0), tra cui 19 sui passi e sulle spunte: versione dalla build e dal nome, testo per
versione, passi di una sola versione, riga del rapporto con comando e avvertenze, ogni pagina nella lista bianca, comandi su
una riga, programmi utili esistenti, pagine di una sola versione non offerte sull'altra, 16 strumenti nella cassetta,
indirizzi del router (accettati e rifiutati), driver nel comando con nomi pericolosi respinti, istruzioni per il Prompt dei
comandi, nota sui nomi (questo PC o PC analizzato), chiave e firma delle spunte, indirizzi con zeri iniziali rifiutati, messaggio
dell'agente sul permesso di posizione letto dal sorgente Go, rapporto di casa (Windows 11) e della clinica (Windows 10) senza
`[object Object]` né segnaposto, con il comando su una riga sua. Go: tutti i pacchetti, con `TestRouterURL`,
`TestRouterPanel` (501, 400 per "app", 422 senza analisi o con un gateway pubblico, 200 con il gateway dell'analisi,
indirizzo nel corpo ignorato), `TestRouterPanelForgetsOldGateway` e `TestLocationHint`, che ora gira anche nella CI su
Linux.

**Interfaccia**, Chromium 141 sulla build di produzione, axe-core (WCAG 2.1 A/AA e buone pratiche): pagina intera del piano
nella demo di casa (Windows 11, 35 azioni, 139 passi) e della clinica (Windows 10, 22 azioni, 97 passi), tema scuro e chiaro,
1366 e 390 px: **0 violazioni**, nessuno scorrimento orizzontale. Con un agente simulato: i pulsanti mandano a `/api/open`
solo `{"tool":"router-panel","target":"site"}` o l'identificativo della pagina; "Copia" mette negli appunti
`driverquery /v | findstr /i acmewlan.sys` (il driver della demo); "Vai alla sezione" porta a Computer; con il Wi-Fi bloccato
dal permesso di posizione la sezione Wi-Fi mostra il pulsante, che chiede `location-privacy`. Unici errori della console: i 404
voluti dell'agente assente.

**Exe sotto Wine 9.0.** `polaris-cli version` dice 0.11.0 con il motore 1.5.0; `report --verbose` segue Windows 10 (la
versione che Wine dichiara): DNS dal pannello classico, ripristino della rete da "Stato", passi solo per Windows 11 nascosti,
la riga sui comandi e la nota sui nomi di Windows 10 22H2.

**Revisione indipendente** (un agente separato, sui due commit della versione): nessun problema bloccante; corretti tutti i
punti, in ordine di importanza:
- le spunte dei passi di un'azione cancellavano quelle delle altre (ogni azione riscriveva l'elenco comune con la sua copia):
  ora una chiave per azione, con la firma dei passi; provato in Chromium, le spunte di due azioni restano dopo il cambio di
  sezione e dopo il ricaricamento;
- `driverquery` in formato tabella taglia il percorso, quindi il nome del driver poteva non comparire: ora in CSV;
- il percorso del DNS per chi usa il cavo indicava una voce che c'è solo per il Wi-Fi; le minacce consentite per errore si
  tolgono dal loro elenco, non dalle esclusioni;
- il test del messaggio sul permesso di posizione non girava mai (solo Windows, e la CI fa i test Go su Linux);
- comando spezzato su due righe nel rapporto di testo, indirizzi con zeri iniziali accettati per la nota del router,
  intestazione "Passi per Windows" sulle azioni tutte sul router, "la versione di questo PC" anche per la demo e i rapporti
  importati, caselle dei passi senza collegamento al testo per i lettori di schermo, avviso del browser per il certificato
  dei router in https non spiegato, attesa fissa di 2 secondi nella prova della CI;
- 13 etichette con una sola fonte o contese (elenco sopra).
La revisione non ha trovato modi per far aprire a Polaris un indirizzo arbitrario o per far finire testo estraneo in un
comando da copiare, né problemi di compatibilità ES2015 del motore.

**Windows reale (CI).** Windows Server 2025 su una macchina virtuale Azure, eseguito come amministratore. Un passo nuovo apre
via API tre pagine (Certificati del computer e Impostazioni di sistema avanzate, usate dai passi, e Controllo dell'account
utente, per la 0.12.0), prova una pagina di Impostazioni e verifica che il pannello del router sia rifiutato come programma
(400) e senza un'analisi (422).
- Run 61 (struttura dei passi) e 63 verdi; nella 63 `services`, `advanced-system` e `uac-settings` aperti con i programmi
  giusti, la pagina di Impostazioni aperta (SystemSettings), il pannello del router rifiutato con 400 e 422.
- Run 62 e 64 rosse sullo stesso punto: dopo l'apertura da Polaris, riuscita, SystemPropertiesAdvanced non risultava in
  esecuzione entro 15 secondi (nella 64 neppure al secondo tentativo). La causa non è accertata: il controllo cercava il
  processo una volta al secondo e non vede un programma che parte e si chiude subito nella sessione non interattiva del
  runner. Dalla 65 la prova registra gli avvii dei processi con l'evento `Win32_ProcessStartTrace`: fallisce solo se Polaris
  non avvia il programma e scrive nel log se il programma si chiude da solo.
- Run 65 verde: Certificati del computer (mmc), Impostazioni di sistema avanzate (SystemPropertiesAdvanced) e Controllo
  dell'account utente (UserAccountControlSettings) in esecuzione, pagina di Impostazioni aperta (SystemSettings), pannello del
  router rifiutato con 400 e 422; verdi anche tutti gli altri passi (rapporto, sensori, spazio, certificati, schermate blu,
  programmi inclusi e scaricati, kit, Defender, finestra con WebView2).
- Nella run 60 la prova dei certificati era fallita perché il servizio TLS di prova in Python non era ancora in ascolto dopo
  2 secondi: ora si aspetta che la porta risponda (commit bdb47ae).

**Pacchetto della release** (GitHub, release v0.11.0 creata come bozza il 9/11/2026 dal workflow Release, run 1, che
rifà test e build in un ambiente pulito): `STARNET-Polaris-0.11.0-windows-amd64.zip`, costruito dal commit 9498bf7 con la
versione `0.11.0`, SHA-256 `644462a15d934f1d809834707819474a47edda7fa548f0200aa0442d6ee4793b` (anche nel file `.sha256`
allegato). Il pacchetto consegnato l'8/11, costruito in locale dal commit fcc5864 (versione `0.11.0+fcc5864`), ha lo stesso
codice, perché i commit successivi cambiano solo la CI e la documentazione, ma un'impronta diversa:
`11cfdedca2e8001227f7a932ce76d50dfa534f94cba6f3113feb9fcd5c78c30f`.

**Avvertenze: cosa resta da provare.**
- **Le etichette non sono state viste su un Windows italiano vero**: il runner della CI è un Windows Server 2025 in inglese.
  Vanno ripercorse su un PC con Windows 11 24H2 e uno con Windows 10 22H2 in italiano; le fonti arrivano al 2026 ma nessuna
  copre con certezza Windows 11 25H2, dove qualche nome può essere cambiato. Il piano lo dice all'utente.
- **Pagine di Impostazioni**: gli indirizzi vengono dalla tabella ufficiale di Microsoft; in CI si aprono solo programmi
  classici, l'app Impostazioni sul runner è una prova non bloccante.
- **Pannello del router**: l'apertura del browser è provata nei test Go con un apri-pagina finto e nella CI solo nei rifiuti;
  da provare su un PC con un router vero (con https e senza).
- **Comandi**: sono comandi standard di Windows e Polaris non li esegue; `chkdsk C: /f` chiede conferma e lavora al riavvio,
  come dice il passo.

## 16. Versione 0.12.0: il computer, seconda parte

**Cosa è nuovo** (motore 1.6.0, 25 voci nuove nel catalogo, 27 azioni nuove, 5 guide nuove: 77 in tutto).
- **Dispositivi e driver** (`pcinfo/devices*.go`, `engine/devices.ts`): dispositivi presenti con SetupAPI
  (`SetupDiGetDevicePropertyW` con le chiavi di `devpkey.h`) e codice di problema solo con `DN_HAS_PROBLEM`
  (`CM_Get_DevNode_Status`); significato dei codici scritto in italiano dalle pagine `CM_PROB_*` di Microsoft Learn; driver di
  terze parti riconosciuti dal nome `oemNNN.inf`; stato dell'integrità del codice da `NtQuerySystemInformation` (classe 0x67).
  Codici hardware ridotti a produttore e modello (VEN/DEV, VID/PID), mai l'identificativo dell'istanza; nomi scelti
  dall'utente (Bluetooth, telefoni, stampanti, scanner) sostituiti dal tipo.
- **Avvio e affidabilità** (`boot*.go`, `engine/boot.ts`): eventi 100-110 e 200-203 di Diagnostics-Performance, 1000 e 1002
  del registro Applicazione (lettura con `wevtapi`, `internal/winevt`), rapporti di Segnalazione errori senza percorsi,
  `Win32_ReliabilityStabilityMetrics` e `Win32_ReliabilityRecords` per l'indice di stabilità.
- **Aggiornamenti e controlli di Windows** (`maint*.go`, `engine/maint.ts`): cronologia di Windows Update dall'oggetto COM
  dell'agente di aggiornamento, codici di errore spiegati, servizi `wuauserv`, `UsoSvc` e `BITS` letti con i soli diritti
  di lettura (`SC_MANAGER_CONNECT`, `SERVICE_QUERY_CONFIG|SERVICE_QUERY_STATUS`) e criteri; esito della Diagnostica memoria
  dagli eventi di MemoryDiagnostics-Results e -Schedule (Microsoft non ne documenta gli identificativi: l'esito con errori
  si riconosce dal livello Errore o dai codici 1102 e 1202), `FSCTL_IS_VOLUME_DIRTY`, `MSFT_Volume.HealthStatus` e controlli
  di Wininit.
- **Protezione dei dati e degli accessi** (`access*.go`, `engine/protect.ts`): `Win32_EncryptableVolume` (della chiave di
  ripristino solo le prime 8 cifre dell'identificativo, mai la password di ripristino), punti di ripristino, eventi di
  Backup e ripristino di Windows, cartelle note dentro OneDrive; account con `NetUserEnum` livello 20 e
  `NetLocalGroupGetMembers` livello 2, di cui escono solo RID e flag; accesso automatico (di `DefaultPassword` solo se
  esiste), Desktop remoto e NLA, Controllo dell'account utente, blocco dello schermo.
- **Stampanti** (`printing_windows.go`, `engine/printing.ts`): `EnumPrintersW` livello 2, `EnumJobsW` livello 1 (solo stato e
  ora dei lavori, mai titoli né utenti), stampante predefinita e servizio di stampa; la porta di una stampante che scrive su
  un file o punta a una condivisione non porta il percorso nel rapporto.
- **Test della RAM con Windows acceso** (`bench/ram*.go`, `ui/ramtest.tsx`): memoria da `VirtualAlloc`, bloccata con
  `VirtualLock` a blocchi da 64 MB dopo aver alzato il working set minimo (con 32 MB di margine), riserva di almeno 1 GB o di
  un ottavo della RAM per Windows, 1 GB al massimo nei processi a 32 bit; otto prove, fermata se la memoria libera scende
  sotto 192 MB; solo su richiesta con conferma, interrompibile.
- **Albero USB** (`pcinfo/usb*.go`, `engine/usb.ts`, `ui/usb.tsx`): controller dalle interfacce `GUID_DEVINTERFACE_USB_HOST_CONTROLLER`
  e hub radice dai figli in Configuration Manager; per ogni hub `IOCTL_USB_GET_NODE_INFORMATION`, `..._HUB_INFORMATION_EX`,
  `..._NODE_CONNECTION_INFORMATION_EX` e `_EX_V2`, `..._PORT_CONNECTOR_PROPERTIES`, `..._NODE_CONNECTION_DRIVERKEY_NAME` e
  `..._NODE_CONNECTION_NAME` per gli hub in cascata. Codici delle richieste, offset e valori confrontati con `usbioctl.h`,
  `usbiodef.h`, `usbspec.h` e `devpkey.h` (intestazioni MinGW, solo per i fatti) e con le pagine di Microsoft Learn
  (9/11/2026): le strutture sono impacchettate a 1 byte e si leggono campo per campo; la velocità SuperSpeed si ricava dai bit
  della V2, come indica Microsoft (il campo Speed arriva a High Speed). Nessuna richiesta ai dispositivi (niente
  `GET_DESCRIPTOR`), nessun numero di serie.
- **Cassetta**: UsbTreeView 4.8.0 incluso (archivi e eseguibili di x64, Win32 e ARM64 verificati con l'impronta; portano
  una firma a nome di Uwe Sieber che Windows, nella CI, non conferma: stato UnknownError, per questo conta l'impronta; ogni
  pacchetto contiene solo quello della sua architettura); Memtest86+ 9.00 scaricabile (impronte degli archivi
  x86_64, i586 e arm64 confrontate con `sha256sum.txt` del sito: coincidono), mostrato in Esplora file invece di essere
  aperto; Rufus 4.15 scaricabile con la firma di Akeo Consulting; HCI MemTest come collegamento. Le versioni sono uscite da
  almeno 14 giorni (Memtest86+ il 15/10/2026, UsbTreeView il 18/10/2026, Rufus il 30/06/2026).

**Fonti delle affermazioni nuove.** Comportamento di Memtest86+ con l'Avvio protetto ("v9.00 and newer are signed, but not by
Microsoft yet") e scrittura dell'immagine così com'è: sito memtest.org; firmatario di Rufus e requisiti: rufus.ie; condizioni
di UsbTreeView: pagina del programma; HCI MemTest ("License: Free", versione Pro a pagamento): hcidesign.com/memtest. La
velocità pratica di un disco in USB 2 (circa 40 MB/s) e l'avviso sulla chiave di BitLocker quando si cambia l'Avvio protetto
sono indicazioni generali, scritte con prudenza ("può").

**Test automatici.** vitest: 430 prima della revisione (57 in più della 0.11.0), 445 dopo, tra cui dispositivi, avvio e stabilità, manutenzione, protezione e
stampanti, test della RAM, albero USB (porte in errore, cause della velocità ridotta, nomi con il produttore, documento senza
identificativi d'istanza, scheda per casa, clinica, macchina virtuale e dati assenti) e cassetta (programmi inclusi e
scaricabili, Memtest86+ senza firmatario solo perché è un file da non aprire). Go: tutti i pacchetti; in più le strutture USB
lette da buffer costruiti a mano con la disposizione a 1 byte, velocità e stati, nomi delle risposte degli hub, tipi dei
dispositivi, maschera dei nomi dei dispositivi portatili, porte delle stampanti, coerenza tra agente, interfaccia,
`scripts/strumenti.sh` e avvisi delle licenze (anche le sottocartelle per architettura). `go vet` con GOOS=windows per amd64,
386 e arm64.

**Interfaccia**, Chromium 141 sulla build di produzione, axe-core (WCAG 2.1 A/AA e buone pratiche): vista Computer intera
nella demo di casa e della clinica, con tutte le schede nuove (dispositivi, avvio e affidabilità, protezione, stampanti, test
della RAM, dispositivi USB), tema scuro e chiaro, 1366 e 390 px: **0 violazioni**, nessuno scorrimento orizzontale, nessun
errore della pagina. Dalle schermate della scheda USB è emerso un "codice 43: codice 43" ripetuto, corretto.

**Exe sotto Wine 9.0** (pacchetto costruito con `scripts/build-windows.sh`, senza i programmi inclusi). `polaris-cli version`
dice 0.12.0 con il motore 1.6.0; `report --quick --json` finisce senza errori e ogni lettura nuova dà un dato o uno stato
dichiarato: 8 dispositivi e l'integrità del codice, albero USB "none", servizio di stampa manuale senza stampanti, un account
locale (quello in uso), accesso automatico spento, screen saver dopo 300 secondi, registro eventi "error" (Wine non
implementa `wevtapi`), cifratura e affidabilità non lette perché PowerShell non c'è (le note lo dicono). `bench ram --quick
--json`: 256 MB provati e tutti bloccati in RAM, 4 thread, 22 passaggi, 0 errori; con `--preset sbagliato` il messaggio
elenca i valori accettati.

**Windows reale (CI)**, Windows Server 2025 Datacenter 24H2 (build 26100.33674) su una macchina virtuale Azure, come
amministratore. Prove nuove nel passo del rapporto (dispositivi, integrità del codice, avvio, programmi, affidabilità,
aggiornamenti, diagnostica memoria, volumi, cifratura, account senza nomi, accessi, servizio di stampa, albero USB senza
identificativi d'istanza), test della RAM breve (`bench ram --quick`), prove native in Go (`-run 'Windows$'`) e controllo della
modalità test con `bcdedit`.
- Run 71 verde: 61 dispositivi, uno con problemi (un dispositivo VMBUS senza driver, codice 28, 0xC0000490), un driver di
  terze parti (Mellanox, `oem5.inf`, `mlx5.sys`, 2023), integrità del codice con la modalità test attiva (confermata da
  `bcdedit`), registro Diagnostics-Performance assente (Windows Server), indice di stabilità 10.
- Run 72, 73 e 74 rosse: `polaris-cli report` andava in violazione di accesso dentro `QueryServiceConfigW`. Causa: il buffer
  da 8 KB era un `[]byte` sullo stack di Go, allineato a 1, e il compilatore l'aveva messo a 4 byte da un confine di 8;
  Windows scriveva la struttura (che contiene puntatori) allineata e la rileggeva dalla posizione spostata (registro rax con
  metà di un puntatore spostata di 32 bit). Ora il buffer è di parole da 8 byte (commit 28b4aec); cercati gli altri buffer
  passati a Windows: gli altri o stanno sul heap, o ricevono dati copiati dal kernel, o si leggono a byte.
- Run 75 rossa: `FSCTL_IS_VOLUME_DIRTY` non rispondeva neppure da amministratore, perché un volume aperto senza diritti va al
  dispositivo e non al file system; ora si apre in lettura, come fa `fsutil dirty query`.
- Run 76 rossa su Linux per una prova del test di velocità indipendente da questa versione: il finto M-Lab contava i byte
  dopo il ritorno del client. Corretta (si aspetta la fine del gestore), e corretta anche una seconda prova fragile trovata in
  locale (un sì/no condiviso tra download e upload, ora un contatore); provate 15 volte, con `-race` e su un solo processore
  sotto carico.
- Run 79: cassetta nuova. UsbTreeView 4.8.0 riconosciuto come copia integra e avviato da Polaris dalla sottocartella x64
  (nessuna versione di altre architetture nel pacchetto; firma a nome di Uwe Sieber, stato UnknownError, solo informativo);
  Rufus 4.15 scaricato dalle release su GitHub (1,9 MB) con la firma di Akeo Consulting verificata; Memtest86+ 9.00 scaricato
  (0,3 MB) con l'impronta del progetto, senza firmatario, e la cartella con `memtest.iso` (6 MB) mostrata in Esplora file.
- Run 77: rapporto completo e prove native verdi. Dati veri: volumi C: e D: non da controllare e sani; cifratura letta (dischi
  non cifrati); punti di ripristino non supportati (Windows Server), nessun backup di Windows; 4 account locali, uno
  amministratore attivo; accesso automatico attivo con la password nel registro, Desktop remoto attivo con NLA sulla porta
  3389, Controllo dell'account utente attivo senza richiesta di conferma agli amministratori (configurazione del runner: sono
  giudizi gravi, e giustamente); servizio di stampa in esecuzione con la sola stampante virtuale Microsoft Print to PDF;
  albero USB "none" (la macchina virtuale non ha controller USB); **test della RAM** su 256 MB di 16 GB, 256 MB bloccati in
  RAM, 4 thread, 29 passaggi in 15 secondi, circa 14 GB/s, 0 errori; prove native: 66 dispositivi (63 con il driver
  completo), servizi, account, accessi, stampanti e albero USB letti senza errori.

**Revisione indipendente.** Due revisori separati (un agente sull'agente Go, uno su motore, interfaccia e testi), senza
modificare il codice, con il compito di cercare difetti e riprodurli. Corretti dopo la revisione:
- *Falsi negativi e giudizi sbagliati*: lo strumento di rimozione malware (KB890830, che si installa ogni mese anche quando i
  cumulativi falliscono) e gli aggiornamenti di .NET, Office e simili facevano risultare "aggiornato" un PC fermo da mesi: ora
  non contano, né nell'agente né nel motore (anche per i rapporti vecchi), e una data futura non nasconde più quelle valide;
  un cumulativo fallito e poi sostituito da quello del mese dopo, o un driver rifiutato con 0x80070103, non risultano più "da
  installare"; gli errori del file system di una chiavetta (volume rimovibile) non vengono più presentati come errori di un
  disco interno; la data simbolica 18/07/1968 dei driver Intel del chipset non vale più "58 anni"; schede di rete e audio
  virtuali con un problema non sono più "gravi"; un blocco dello schermo dopo più di 15 minuti non è più "non impostato";
  backup non letti non sono più "nessun backup"; un dispositivo USB non riconosciuto non pesa più due volte (porta e
  Gestione dispositivi); il giudizio sui dispositivi spiega il più grave.
- *Documento*: le versioni dei driver ("Acme 22.40.0.7") diventavano "[IP pubblico]": ora il filtro degli indirizzi riconosce
  le versioni dal testo intorno (provato anche in goja, il motore dentro l'exe).
- *Testi verificati su fonti Microsoft*: 0xC1900101 è MOSETUP_E_SETUP_PLATFORM e 0xC190020E
  MOSETUP_E_INSTALLDISKSPACE_BLOCK (pagina "Windows 10 upgrade resolution procedures"); la password dell'accesso automatico
  nel registro la legge qualunque utente autenticato, anche da remoto (KB 324737), non solo un amministratore; impostare una
  password non toglie il segno "password non richiesta" (serve `net user <nome> /passwordreq:yes`); 0x800F0922 dipende di
  solito dalla partizione di sistema riservata piena o da una VPN, non dall'archivio dei componenti.
- *Interfaccia*: un test della RAM in corso non viene più ripreso come test del disco e si riprende dopo un ricaricamento; i
  risultati di RAM, processore e disco si aggiungono solo al rapporto del PC su cui il test è partito; pulsanti e messaggi
  giusti per Memtest86+ (mostra la cartella, non "aperto"); testi della cassetta aggiornati (UsbTreeView incluso, Memtest86+
  verificato con l'impronta); stato della durata dell'avvio non più indicato dal solo colore; plurali e doppi due punti
  ("E::") corretti, durate arrotondate ("2 min" invece di "1 min 60 s").
- *Agente*: letture di account, accessi, stampanti, USB e dispositivi con un tempo massimo (una chiamata di Windows bloccata
  non ferma più l'analisi, e lo dice una nota); affidabilità in uno script PowerShell separato con tempi massimi per le
  query; componenti lenti all'avvio senza identificativi d'istanza; stampanti reindirizzate da Desktop remoto (attributo
  PRINTER_ATTRIBUTE_TS, 0x8000 in `winspool.h`) con un nome generico perché il loro nome contiene quello del computer remoto;
  porte delle stampanti ridotte al tipo quando il nome può contenere l'indirizzo MAC; cartelle di altri utenti nei comandi
  come ‹utente›; controller USB in errore elencati; test della RAM più robusto a 32 bit.
- *Confermato corretto, nessuna modifica*: i valori di MSFT_Volume.HealthStatus (0 sano, 1 da analizzare, 2 correzione rapida,
  3 riparazione completa), segnalati come dubbi da un revisore e verificati sulla pagina Microsoft della classe.
- *Lasciato com'è e dichiarato*: su un PC in dominio lontano dalla rete dell'organizzazione la lettura del gruppo
  Administrators può richiedere di riconoscere account di dominio; dopo 15 secondi Polaris rinuncia e lo scrive tra le note.

Dopo le correzioni: vitest 445 test (15 nuovi per i casi della revisione), Go tutti i pacchetti con `go vet` per Linux e per
Windows amd64, 386 e arm64 (più una prova in goja: le versioni dei driver restano nel documento prodotto dall'exe), axe-core
di nuovo sulla vista Computer (0 violazioni, nessuno scorrimento orizzontale: uno introdotto dal testo per i lettori di
schermo nelle tabelle è stato trovato e corretto) e su tutte le sezioni delle due demo, temi chiaro e scuro, 1366 e 390 px.
Nel giro completo è comparso un contrasto di 4,26:1 su un titolo di sezione: era il titolo ancora in dissolvenza (colore
misurato #627792 invece di #526886, che dà 5,4:1); ripetuto ad animazioni finite, nessuna violazione. Run 82 della CI (le
correzioni dell'agente) verde su Windows reale: affidabilità letta dallo script separato (indice 10), account, accessi,
stampa e albero USB letti entro i tempi massimi, nessuna nota di lettura abbandonata.

**CI e pacchetto della release.** Run 83 e 84 della CI (i commit 16caf8e e 9abefed, con le correzioni del motore e
dell'interfaccia e le note di rilascio) verdi su Linux e su Windows reale, compreso il test della RAM breve e le prove native.
Release v0.12.0 creata come bozza il 9/11/2026 dal workflow Release (run 2, che rifà test e build in un ambiente pulito):
`STARNET-Polaris-0.12.0-windows-amd64.zip`, costruito dal commit 9abefed con la versione `0.12.0`, SHA-256
`3f05d41a95d96d6322e65e7aeb25e69266202ffab94651340fb13c49ac2488e8` (anche nel file `.sha256` allegato). Resta una bozza,
visibile solo a chi gestisce il repository: la pubblicazione spetta a STARNET, come per la 0.11.0, dopo la decisione
sull'informativa per il test di velocità con Measurement Lab.

**Avvertenze: cosa resta da provare.**
- **Albero USB con dispositivi veri**: le macchine della CI sono virtuali e senza USB. Codici, offset e stati sono quelli
  delle intestazioni e di Microsoft Learn e il parsing è provato con buffer costruiti a mano, ma il comportamento degli hub
  veri (porte compagne descritte dal firmware, dispositivi USB 3 collegati in USB 2, hub USB 3 esterni che compaiono due volte,
  apertura degli hub senza diritti da utente standard) è da verificare su un PC.
- **Durata dell'avvio**: il registro Diagnostics-Performance non esiste su Windows Server; la lettura degli eventi è provata
  solo con dati costruiti.
- **BitLocker attivo, punti di ripristino, backup di Windows, stampanti fisiche in errore, Diagnostica memoria con un esito**:
  il runner non li ha; provati con dati costruiti.
- **Test della RAM**: in CI solo la versione breve su 256 MB; la versione lunga (con il decadimento dei bit) e l'arresto per
  memoria scarsa sono provati nei test Go, non su un PC con poca RAM libera.
- **Memtest86+ e Rufus**: download e verifica provati nella CI (Rufus dalle release su GitHub, che da questo ambiente di
  sviluppo non si raggiungono: richiesta rifiutata dal proxy, 403, non aggirata); l'avvio da chiavetta, l'Avvio protetto e la
  scrittura in modalità DD non sono stati provati su un PC.
- **Etichette di Windows** nei passi nuovi: come per la 0.11.0, da ripercorrere su un Windows italiano.

## 17. Versione 0.13.0: la rete, vista e spiegata

**Cosa è nuovo** (motore 1.7.0, 6 voci nuove nel catalogo delle misure, 6 azioni nuove, 2 guide nuove: 79 in tutto; 10 schemi
animati nuovi, 17 in tutto; 9 videoguide).
- **Mappa della rete** (`engine/devicetype.ts`, `engine/topology.ts`, `ui/netmap.tsx`): il tipo di ogni dispositivo è un
  punteggio tra segnali indipendenti (ruolo di gateway o firewall, capacità annunciate con LLDP o CDP, ruoli dei servizi
  verificati, DNS e DHCP del PC, vicinanza del MAC al BSSID di una rete Wi-Fi, tipi UPnP, tipi di servizio DNS-SD, ruoli
  NetBIOS, produttore dal MAC, nome, TTL, MAC casuale, nomi dati alle verifiche, nome della VLAN), con confidenza alta da 75
  punti, media da 40 e le ragioni di ciascun tipo. Zone: la rete del PC, le altre sottoreti e VLAN (rotte, Active Directory,
  SNMP, inventari, server del PC, servizi verificati) e le reti Wi-Fi degli stessi access point. Disposizione a dorsale sotto il
  gateway: nessuna linea attraversa una zona. Pacchetti animati con `animateMotion`, fermi con "riduci movimento".
- **Il traffico passo passo** (`engine/traffic.ts`, `ui/traffic.tsx`, `ui/trafficlayout.ts`, `ui/deviceart.tsx`, poi sostituito
  dai disegni isometrici, sotto): sei scene
  (sito web, DHCP, ping al gateway, traceroute, servizi verificati e zone isolate, stampa) costruite dai nodi e dai percorsi
  della mappa e dai valori dell'analisi: tempo di risposta del server DNS, media del ping al gateway e verso Internet, salti
  del traceroute, durata e stato della verifica HTTPS (sito e pagina presi dall'indirizzo verificato), esiti dei servizi e del
  test di segmentazione. Ogni pacchetto ha origine, destinazione, protocollo, una riga di informazioni come in un analizzatore
  di rete e la dimensione tipica; quelli verso una zona isolata che non risponde si fermano al gateway, le risposte da una zona
  che doveva essere isolata sono segnate. Disposizione per distanza dal PC (la strada principale è quella verso Internet), con
  un elenco e una linea comune quando tre o più nodi sono alla stessa distanza e dall'alto in basso sotto i 540 px; animazione
  a fotogrammi, ferma con "riduci movimento" (i pacchetti compaiono già arrivati). Nessun pacchetto viene inviato: è una
  ricostruzione, dichiarata come tale nella pagina e nella guida.
- **Segnali dell'inventario** (`infra/mdns.go`, `ssdp.go`, `multicast*.go`, `netbios.go`): una domanda mDNS one-shot da una
  porta effimera (mai la 5353) a 224.0.0.251, prima la meta-domanda PTR `_services._dns-sd._udp.local` (RFC 6763, 9) poi le
  domande per i tipi trovati; nomi di istanze e di host restano in memoria il tempo di collegare i servizi agli indirizzi e
  nell'inventario finiscono solo i tipi (`_ipp._tcp`); i record TXT non si leggono. Ricerca SSDP a 239.255.255.250:1900 con
  i soli tipi URN e l'intestazione SERVER. TTL della risposta al ping e ruoli dai suffissi dei nomi NetBIOS. Tutto dalla sola
  scheda esaminata e solo per la rete del PC.
- **Produttore dal MAC** (`internal/oui`): elenco pubblico della IEEE Registration Authority (MA-L, MA-M, MA-S) scaricato il
  10/11/2026 da standards-oui.ieee.org (39.906, 6.601 e 7.235 blocchi), incorporato compresso (486 KB) e decompresso al primo
  uso; esclusi i blocchi "Private" e quelli che la IEEE suddivide; vince il blocco più lungo; MAC casuali, di gruppo e nulli
  non hanno produttore. Le pagine della IEEE non indicano una licenza per l'elenco: **condizioni d'uso da verificare**
  (Debian lo ridistribuisce nel pacchetto `ieee-data` con una dichiarazione della IEEE del 2014, riportata in
  `THIRD_PARTY_NOTICES.md`). Nomi abbreviati con regole scritte qui (forme societarie, alias noti).
- **Rotte** (`internal/netdisc`): `GetIpForwardTable2` (MIB_IPFORWARD_ROW2 da 104 byte, letta campo per campo), solo reti
  private da /8 a /30 diverse da quella del PC, con l'origine (DHCP, statica, rete collegata).
- **Annunci dello switch** (`internal/l2disc`): cattura con il modulo NetEventPacketCapture di Windows, senza driver
  aggiuntivi: sessione `Polaris-L2-<pid>` con il provider filtrato sui cinque indirizzi di destinazione di LLDP, CDP/DTP/VTP e
  PVST+, schede cablate in modalità promiscua per la durata dell'ascolto (cambia solo ciò che la scheda accetta, non trasmette
  nulla), poi lettura degli eventi 1001 del file della cattura e decodifica in Go. La sessione e i file temporanei si eliminano
  sempre, anche dopo un'interruzione (secondo script di pulizia, cartelle vecchie rimosse all'avvio successivo). Decodificatori
  per Ethernet II, fino a due etichette 802.1Q, 802.3 LLC/SNAP; LLDP con le estensioni 802.1, 802.3 e LLDP-MED; CDP; DTP; BPDU
  802.1D, 802.1w, 802.1s e PVST+. Numeri di serie scartati (campi LLDP-MED del numero di serie e dell'asset, campo 0x1001 di
  CDP, nomi che sono numeri di serie); descrizioni delle porte e identificativi di tipo alias non si esportano (possono
  contenere nomi di persone).
- **Active Directory** (`internal/netdisc`): uno script PowerShell con ADSI legge gli oggetti `subnet` di Siti e servizi
  (prefisso e sito, nessuna descrizione); errori del controller tradotti dai codici HRESULT.
- **SNMP** (`internal/snmp`): gosnmp v1.47.0 (pubblicato il 23/10/2026, licenza BSD-2-Clause), SNMPv2c o SNMPv3 (USM con
  SHA-1/SHA-2 o MD5, AES-128 o DES), una richiesta alla volta, almeno 50 ms tra una risposta e la successiva, 16 righe per
  GETBULK, al massimo 4.096 righe per tabella e un minuto in tutto. Oggetti letti, controllati sui testi delle MIB:
  SNMPv2-MIB (sysDescr, sysObjectID, sysUpTime, sysName), IF-MIB (ifDescr, ifType, ifName), IP-MIB (ipAddrTable,
  ipNetToMediaTable), BRIDGE-MIB e Q-BRIDGE-MIB (MAC per porta, nomi delle VLAN), CISCO-VTP-MIB (VLAN), LLDP-MIB (vicini e
  indirizzi di gestione). Mai sysContact, sysLocation, ifAlias e descrizioni LLDP. Credenziali: nascoste nella stampa e nel
  JSON delle strutture, cache globale delle chiavi derivate di gosnmp spenta, chiavi azzerate dopo ogni lettura.
- **API e riga di comando** (`server/discover.go`, `cmd/lanterna/discover.go`): `/api/discover/l2`, `/ad`, `/snmp` con
  avanzamento e interruzione; SNMP solo con `"authorized": true` e corpo JSON; le ultime 16 letture, una per dispositivo,
  senza credenziali; `defaultCommunity` segnala che il tecnico ha usato "public" o "private" senza conservarla. `polaris-cli
  discover routes|l2|ad|snmp`: le credenziali SNMP si chiedono senza eco della console o si leggono da variabili d'ambiente,
  mai dagli argomenti; l'indirizzo si controlla prima di chiederle. Inventario di un'altra sottorete privata (da /22 a /30)
  attraverso il router: solo ping, DNS inverso e NetBIOS.
- **Motore della scoperta** (`engine/discovery.ts`): le fonti si uniscono per prefisso e per numero di VLAN; la VLAN 1
  annunciata da SNMP conta solo se usata, le VLAN 1002-1005 di servizio Cisco no; un prefisso che contiene altre reti note
  (una /16 di Active Directory) è un aggregato; la /24 ricavata dall'indirizzo di un server è presunta. Giudizi `lan.vlans`,
  `lan.switchport`, `lan.dtp`, `lan.vlan1`, `lan.stp`, `lan.snmp` con le soglie scritte nel catalogo. Test di segmentazione
  precompilato: fino a due dispositivi noti per rete come "deve essere isolata", i server DNS come "deve rispondere" sulla
  porta 53; mai le interfacce dei router (spesso rispondono anche quando l'isolamento funziona), mai le reti dei server e i
  servizi già verificati come necessari.
- **Videoguide** (`guides/video.ts`, `ui/videoguide.tsx`): Web Speech API con le sole voci locali (`localService`) in
  italiano, Elsa per prima; una frase alla volta, sottotitoli, capitoli, velocità, silenzio e trascrizione; senza voce
  italiana restano i sottotitoli a tempo (14 caratteri al secondo, almeno 2,4 secondi a frase). Nessun testo esce dal PC.
- **Guide**: 10 schemi animati nuovi, inseriti accanto al testo che spiegano, e la guida "Scoprire le VLAN e le altre reti",
  che copre le misure e le azioni nuove; 235 voci di glossario.

**Fonti delle affermazioni nuove.** LLDP: IEEE 802.1AB (intervallo di trasmissione predefinito di 30 secondi) e ANSI/TIA-1057
per LLDP-MED; CDP ogni 60 secondi è il valore predefinito di Cisco; Spanning Tree: priorità predefinita 32768 e tempi (hello
2 s, forward delay 15 s, max age 20 s) da IEEE 802.1D; SNMP: RFC 3414 e i testi delle MIB elencate; mDNS e DNS-SD: RFC 6762 e
6763; Active Directory: struttura di `CN=Subnets,CN=Sites` nella partizione di configurazione. **Da verificare**: il
significato dei byte di stato e di tipo di DTP, che non ha una specifica pubblica (Polaris segue il dissettore di Wireshark e
riporta anche i byte originali); l'evento 1001 e i nomi dei campi `Fragment` e `MiniportIfIndex` del provider di cattura,
ricavati dal codice di etl2pcapng di Microsoft (licenza MIT) e di PSDiscoveryProtocol e non confrontati con il manifest del
provider su un PC; il significato di `-TruncationLength 0` (pacchetto intero), non documentato da Microsoft; l'offset della
VLAN nelle BPDU PVST+ (dal dissettore di Wireshark).

**Test automatici.** vitest: 482 test (37 in più della 0.12.0), tra cui unione delle fonti e VLAN della porta, aggregati e
reti presunte, destinazioni del test di segmentazione (niente router, reti dei server o servizi necessari), giudizi su porta,
DTP, VLAN 1, Spanning Tree e SNMP (community predefinita, porta in trunk, half duplex), mappa con le zone delle VLAN, i siti di
Active Directory, lo switch tra PC e gateway e i tipi dei dispositivi visti via SNMP, documento senza credenziali, videoguide
(voci locali, ripiego sui sottotitoli). Go: tutti i pacchetti, con `go vet` per Linux e per Windows amd64, 386 e arm64 e
`go test -race`; nei pacchetti nuovi 54 prove per `l2disc` (trame costruite byte per byte, limiti contro le trame artefatte,
lettura dell'uscita della cattura), 34 per `snmp` contro un dispositivo SNMP simulato su 127.0.0.1 (anche SNMPv3 con
autenticazione e cifratura vere; il dispositivo finto contiene sysContact, sysLocation, ifAlias e descrizioni LLDP e le prove
verificano che non vengano mai chiesti né restituiti), 10 per `oui`, le API della scoperta (credenziali mai nelle risposte) e
la riga di comando. Durante lo sviluppo, una tantum: fuzzing dei decodificatori (60 secondi, circa 2 milioni di trame) e
dell'uscita della cattura (30 secondi, circa 1,8 milioni), nessun errore. Il motore gira anche in goja con gli stessi giudizi
(prova nuova con annunci, SNMP, Active Directory e inventario remoto).

**Interfaccia**, Chromium sulla build di produzione, axe-core (WCAG 2.1 A e AA): Rete locale con la mappa, Infrastruttura con
"Reti e VLAN" dopo l'ascolto simulato e con i dettagli SNMP aperti, guida della mappa con la videoguida aperta, guide con gli
schemi nuovi a fine animazione; demo di casa e della clinica, temi scuro e chiaro, 1366 e 390 px. Trovati e corretti tre
problemi: il titolo delle note per la sanità a 4,49:1 e l'etichetta del livello "avanzato" a 4,44:1 nel tema chiaro (sfondo
schiarito: ora sopra 4,5:1) e gli schemi che su telefono scorrono in orizzontale senza poter ricevere il focus da tastiera
(ora lo ricevono, solo quando scorrono). Dopo le correzioni: **0 violazioni**, nessuno scorrimento orizzontale della pagina,
nessun errore della pagina. Dalle schermate: la priorità dello Spanning Tree era mostrata con l'estensione (32798 invece di
32768 più la VLAN), i dispositivi delle altre VLAN risultavano quasi tutti "sconosciuti" (ora produttore dal MAC anche via SNMP
e nome della VLAN come indizio: nella demo della clinica da 13 a 1) e il test precompilato proponeva come "da isolare" anche
server che devono rispondere: corretti.

**Exe sotto Wine 9.0** (pacchetto costruito con `scripts/build-windows.sh`, senza i programmi inclusi). `polaris-cli version`
dice 0.13.0 con il motore 1.7.0; `report --quick --json` finisce in 13 secondi senza errori nuovi; `discover routes` legge la
tabella di instradamento (nessuna rete privata oltre a quella del PC); `discover ad` dice `nodomain`; `discover l2 --secondi
10` finisce con un errore in italiano (Wine non ha la cattura di Windows), senza lasciare file; `discover snmp 8.8.8.8
--autorizzato` rifiuta l'indirizzo pubblico prima di chiedere la community (prima la chiedeva: corretto).

**Windows reale (CI)**, Windows Server 2025 Datacenter 24H2 (build 26100.33674) su una macchina virtuale Azure, come
amministratore, con il passo nuovo "Scoperta delle reti e delle VLAN" e l'elenco informativo delle voci.
- Run 88 (commit e9d0555) verde.
- Run 89 e 90 (dea0eda e 12558e7) rosse nel passo della scoperta: tutte le prove erano riuscite, ma il rifiuto SNMP atteso
  lasciava 1 come codice d'uscita di PowerShell, che diventava l'esito del passo. Corretto azzerandolo dopo le prove dei
  rifiuti (commit bd5af85).
- Run 91 (bd5af85) verde: `polaris-cli version` dice "0.13.0+bd5af85 (motore di analisi 1.7.0)", WebView2 156.0.4314.58.
  `discover routes` elenca due reti collegate direttamente (10.1.0.0/20 e 172.20.176.0/20, senza router): nell'analisi il
  motore non ne fa zone, perché non passano da un router della rete del PC. Ascolto degli annunci per 10 secondi sulle schede
  "Ethernet 3" ed "Ethernet 4": nessuna trama (la macchina virtuale non riceve annunci di switch), finito in 13,4 secondi,
  nessuna sessione di cattura e nessun file temporaneo rimasti. Active Directory "nodomain" da riga di comando e via API. SNMP
  rifiutato senza `--autorizzato` e verso 8.8.8.8, la community di prova mai nell'uscita; API della scoperta: richieste non
  valide rifiutate con 400, nessuna lettura SNMP all'avvio. Voci installate: solo inglesi (David, Zira e Mark, SAPI e
  OneCore): la voce Elsa non si è potuta provare; su un PC così le videoguide usano i sottotitoli a tempo.
- Run 92, 93 e 94 (19cdaad, 2bfd39b e 68e33ae: il traffico passo passo, le verifiche e le correzioni della seconda
  revisione) verdi su Linux e su Windows reale, con tutti i passi della scoperta delle reti.

**Revisione indipendente.** Revisori separati dallo sviluppo, senza modificare il codice, hanno cercato difetti nell'agente,
nel motore, nell'interfaccia e nei testi della 0.13.0 e li hanno riprodotti: 17 segnalazioni, tutte corrette (commit bd5af85).
- *Dati attribuiti alla rete sbagliata*: i risultati di ascolto, letture SNMP e inventari si univano anche a un rapporto
  diverso da quello su cui erano partiti (dopo un'altra analisi o l'apertura di un file); ora solo allo stesso rapporto, con
  lo stesso controllo dei test.
- *Test di segmentazione*: tra i dispositivi "da isolare" proposti c'erano indirizzi probabili di router (primo o ultimo
  indirizzo utile della rete, TTL da apparato di rete), che rispondono anche quando l'isolamento funziona: esclusi.
- *Reti scoperte*: le reti collegate di schede virtuali, VPN o di una seconda scheda e le rotte aggregate diventavano zone
  della mappa; ora contano solo le rotte che passano da un router della rete del PC. Con più schede cablate conta la scheda
  principale; i prefissi CIDR si accettano solo interi.
- *Mappa*: nodi doppi quando un secondo router era anche server DNS o lo switch di livello 3 era anche il gateway: corretti.
- *Privacy*: i nomi letti via SNMP passano dallo stesso filtro dei numeri di serie degli annunci; dagli annunci LLDP non si
  esportano più nemmeno gli identificativi di tipo "componente".
- *Riconoscimento*: i produttori dal MAC si confrontano a parola intera (HP non è più HPE); il tipo dei dispositivi
  nell'inventario e nel CSV è lo stesso della mappa.
- *Ascolto dello switch*: il tempo massimo della richiesta non teneva conto della durata della cattura; un ascolto non
  riuscito o interrotto sostituiva un esito buono precedente: ora lo conserva e mostra il messaggio.
- *Interfaccia e riga di comando*: il modulo SNMPv3 senza autenticazione restava bloccato; le credenziali passate da una pipe
  si leggevano solo in parte (ora un solo lettore); nelle videoguide il capitolo della scena corrente non ripartiva, il
  silenzio non fermava subito la frase e i pulsanti a due stati cambiavano etichetta.
- *Testi*: scansioni, DTP, VLAN della voce con LLDP-MED (arriva solo ai dispositivi che si presentano come telefoni),
  grammatica.

Dopo le correzioni: vitest 489 test, Go tutti i pacchetti con `go vet` per Linux e per Windows amd64 e 386 e `go test
-race`. axe-core ripetuto sulla build con le correzioni (Rete locale, Infrastruttura con Reti e VLAN, guida della mappa con la
videoguida aperta; casa e clinica, temi scuro e chiaro, 1366 e 390 px): 0 violazioni, nessuno scorrimento orizzontale,
nessun errore della pagina.

**Il traffico passo passo** (aggiunto dopo la revisione, su un esempio visivo mostrato da STARNET: disegno, nomi e testi sono
di Polaris). Una seconda revisione indipendente, solo su questa parte (motore, disposizione, interfaccia, test), ha
riprodotto 12 difetti con prove usa e getta, tutti corretti:
- *Esiti inventati*: la scena del sito mostrava sempre DNS, TCP, TLS e "204" riusciti, anche con Internet giù, e il ping
  mostrava risposte quando non ce n'erano state. Ora ogni fase segue l'analisi: un server DNS che non risponde ferma il
  pacchetto e la scena ("Il browser si ferma"); una connessione senza risposta, rifiutata o con il certificato non accettato
  si ferma dove si è fermata la verifica HTTPS (dal testo dell'errore); lo stato HTTP è quello vero (anche 407 del proxy); ogni
  richiesta del ping usa il suo campione, con il singolare giusto ("1 risposta"); quando una misura manca la scena lo dice.
- *Ping misurato con TCP*: quando il gateway non risponde all'ICMP l'agente misura con TCP (porte 80, 443 o 53); ora la scena
  lo mostra come TCP e lo spiega.
- *Servizi*: un servizio necessario che rifiuta la connessione era segnato "passa, ma non dovrebbe"; le verifiche non
  eseguite (nome non risolto, indirizzo non privato, errore) risultavano "come previsto". Ora ogni esito ha la sua nota e il
  segnale rosso spetta solo a una risposta da una zona che doveva essere isolata, sul dispositivo isolato; le verifiche fuori
  dai passi (oltre le otto, senza un nodo sulla mappa, non eseguite) sono elencate in un passo finale, nessuna sparisce. Testo
  proprio per una zona isolata nella rete del PC, dove il firewall tra le zone non c'entra.
- *DNS*: si usa il primo server IPv4 della scheda, preferendo quello sulla mappa, con il tempo di quel server e non del primo
  che ha risposto; i DNS IPv6 non compaiono più tra quelli dati dal DHCP; un PC che fa da DNS non manda nulla in rete.
- *Traceroute*: i salti muti non sono più disegnati oltre l'ultimo router che ha risposto (nella clinica si fermano al
  firewall, perché dopo il primo salto nessuno risponde e Internet risponde solo via TCP); i salti oltre il decimo sono detti.
- *Strade*: niente nodi ripetuti (verifica verso il firewall stesso), la strada fino al gateway dai collegamenti della mappa
  anche senza Internet; passi con identificativi unici; NAT descritto secondo la mappa (doppio NAT, CGNAT).
- *Disposizione*: con verifiche nella rete del PC e in altre reti insieme le etichette di un elenco a metà strada si
  riducevano a 6 caratteri e si sovrapponevano; ora quelle colonne hanno più spazio, le linee escono da sotto le etichette e,
  sotto i 760 px, se un indirizzo non sta intero si passa alla disposizione dall'alto in basso (un albero, sul telefono).
- *Tastiera* (un sospetto della revisione, che non l'ha potuto confermare): i pulsanti ‹ › e "Ricomincia" si disattivavano
  all'ultimo passo, e un pulsante disattivato perde il focus. Ora restano raggiungibili (`aria-disabled`); provato in
  Chromium: dopo l'ultimo passo il focus resta sul pulsante.

Test: 26 prove per questa parte (515 vitest in tutto), tra cui i casi della revisione (Internet giù, connessione senza
risposta, 407, certificato rifiutato, verifica assente, ping senza risposte o con una sola, ping via TCP, rifiuto di un
servizio necessario, verifiche non eseguite, la stessa destinazione due volte, zona isolata nella rete del PC, DNS IPv6 e
server DNS senza risposta, salti muti e traceroute lunghi, strade senza doppioni, doppio NAT e CGNAT) e la disposizione:
nodi dentro il palco, etichette senza sovrapposizioni e indirizzi interi da 320 a 1100 px, anche con un elenco a metà strada
(controllato al contrario: con spaziature troppo strette la prova fallisce). axe-core sull'anteprima (temi scuro e chiaro,
1440 e 390 px, inizio, pacchetto in viaggio, vista a sequenza, pacchetto bloccato) e sull'applicazione (Rete locale, demo
della clinica a 1366 px in tema scuro e della casa a 1920 px in tema chiaro): 0 violazioni, nessuno scorrimento orizzontale.
axe lascia "da verificare" il contrasto dei testi dentro i disegni: misurato a mano sulla tavolozza della console, testi da
6,4:1 a 16,8:1, etichette dei protocolli da 8,6:1, linee dei collegamenti 3,6:1 (alzate da 2,6:1 dopo la misura).

**CI e pacchetto della release.** Run 92, 93 e 94 della CI verdi su Linux e su Windows reale (sopra). Release v0.13.0 creata
come bozza il 10/11/2026 dal workflow Release (run 3, che rifà test e build in un ambiente pulito):
`STARNET-Polaris-0.13.0-windows-amd64.zip`, costruito dal commit 68e33ae con la versione `0.13.0`, SHA-256
`b987fcfb80b8fc894a97b920beda830b8286343424f1859e88ec4eebbf715a8a` (anche nel file `.sha256` allegato). Quella bozza non è
mai stata pubblicata ed è stata sostituita dalla release descritta in fondo a questa sezione ("Pubblicazione").

**Mappa e traffico nello stile dell'esempio di STARNET** (dopo la bozza della release, su richiesta: "il grafico come
quello"). La mappa della rete diventa una console blu notte in entrambi i temi, con i colori della pagina ridefiniti al suo
interno (pulsanti, filtri, pannello dei dettagli ed elenco scuri da soli): dispositivi disegnati a linee (gli stessi disegni del
traffico passo passo, con una tinta chiara per gruppo, contrasto ≥ 7:1), zone e collegamenti tratteggiati, scritte
monospaziate, pacchetti con l'etichetta del protocollo (HTTPS, DNS QUERY, TCP con la porta, PING) sul percorso scelto e
puntini sugli altri; dispositivo dedotto con un'ombra tratteggiata sotto il disegno. Il traffico passo passo prende
l'intestazione con la scena in corso e le scene viste, i filtri delle scene (Rete, Applicazioni, Sicurezza), i passi sotto la
scena scelta, dispositivi più grandi disposti come in uno schema, la riga breve sotto l'etichetta del pacchetto ("A?
www.google.com", "52411 → 443") e una scia tratteggiata che avanza nel verso del viaggio (ferma con "riduci movimento"). Test:
28 prove per la vista (517 vitest in tutto), comprese la riga breve di ogni pacchetto delle due demo e la scia; axe-core di
nuovo sull'anteprima (16 stati: temi scuro e chiaro, 1440 e 390 px) e sull'applicazione (Rete locale, Infrastruttura, guida
con la videoguida della mappa; casa e clinica, temi scuro e chiaro, 1366 e 390 px): 0 violazioni, nessuno scorrimento
orizzontale. Run 96 della CI (commit f48e9fb) verde su Linux e su Windows reale. La bozza della release v0.13.0 qui sopra è stata
costruita prima di queste modifiche e non le contiene.

**Mappa e traffico in prospettiva isometrica** (dopo, su richiesta: "guarda come è dinamica, l'angolazione"). I dispositivi
sono disegnati in prospettiva a 30° (`isoprims.tsx`, `isoart*.tsx`: 20 tipi, tre toni per le facce e il contorno nel colore
corrente); i vecchi disegni piatti (`deviceart.tsx`) sono stati tolti. **Traffico passo passo**: all'inizio c'è solo il PC, grande,
con l'indirizzo del sito che si scrive nel fumetto; ogni dispositivo compare un tratto prima che il pacchetto ci arrivi e una
telecamera (zoom logaritmico, 850 ms, più rapida a 2×) allarga l'inquadratura; due corsie per collegamento con le frecce, la strada
del pacchetto passa dentro i nodi intermedi, servizi in colonna con una dorsale, sotto i 600 px la strada scende a zig-zag con le
etichette a destra e il palco cresce. **Mappa**: la disposizione del motore proiettata sul piano isometrico, zone come piattaforme,
percorso scelto su due corsie, entrata con la telecamera che parte vicina al PC e si allontana, telecamera morbida scritta nel
gruppo SVG senza ridisegnare React, ordine di tabulazione di lettura. Con "riduci movimento" niente entra né scorre, in tutte e due.

Due revisioni indipendenti, ognuna con tre revisori (correttezza; movimento, accessibilità e prestazioni; aspetto e schermi stretti)
e un verificatore per revisore che ha provato a smentire ogni segnalazione riproducendola. Traffico: 18 segnalazioni, 14 confermate
(12 difetti distinti, tutti corretti: pacchetto invisibile nel primo viaggio verso dispositivi nuovi e nei passi scelti a mano,
salti tra le corsie ai nodi intermedi, telecamera che scivolava all'apertura, sovrapposizioni sullo schermo stretto con il DNS su un
dispositivo della rete, ventaglio al posto della dorsale, corsie accese che marciavano anche da fermi, telecamera in ritardo sul
pacchetto, etichetta del pacchetto sopra i nomi, corsie dentro il portatile, nomi lunghi tagliati, fumetto attaccato al portatile,
soglia dello schermo stretto), 4 smentite come scelte volute. Mappa: 24 segnalazioni, 19 confermate (16 difetti distinti, tutti
corretti, tra cui il tasto 0 che apriva la Guida, il Tab su dispositivi coperti dal pannello, la scelta azzerata da ogni nuova analisi
della stessa rete, il trascinamento da un dispositivo, la videoguida compatta senza zone e senza pausa delle animazioni, andata e
ritorno sovrapposti verso le altre VLAN, animazioni attive a mappa fuori vista, il problema di un dispositivo non detto al lettore
di schermo), 5 smentite. Un secondo verificatore ha rilanciato le riproduzioni dei revisori dopo le correzioni: 16 su 16 risolti e
una regressione (un filtro di un altro tipo toglieva la scelta di un dispositivo attenuato dalla ricerca), corretta.

Test: 543 vitest (33 per il traffico, 21 per la mappa isometrica), compresi pacchetto visibile su ogni tratto, nessuna sovrapposizione
di disegni ed etichette a fine scena da 300 a 1100 px con le due demo e con il DNS su un Pi-hole, corsie di andata e ritorno mai
sovrapposte in tutti i percorsi delle due demo, firma della rete, titoli delle zone. axe-core: 0 violazioni sulle scene del traffico
(casa e clinica a 1366, 1920 e 390 px) e sulla mappa (30 stati: temi scuro e chiaro, 1440, 390 e 320 px, scelta, filtri e ricerca,
elenco), nessuno scorrimento orizzontale. Fluidità misurata in Chromium senza scheda grafica: traffico, mediana 16,7 ms tra i
fotogrammi nella scena più carica; mappa, 60 fps a riposo e durante il trascinamento, 37-56 fps durante l'entrata; con la mappa
fuori vista il lavoro a riposo scende da circa 240 a circa 80 ms al secondo. Run 99-108 della CI verdi su Linux e su Windows reale
(ultima: run 109, commit e514b5c).

**Pubblicazione.** Su richiesta di STARNET ("Rilasciala", poi la scelta esplicita tra pubblicare e rifare la bozza) la 0.13.0
viene pubblicata dal workflow Release sul commit che contiene questo testo, cioè quello del tag `v0.13.0`: il workflow rifà test
e build in un ambiente pulito, sostituisce la bozza precedente della stessa versione (mai pubblicata, costruita prima della
prospettiva isometrica) e crea la release con il pacchetto e la sua impronta. L'impronta SHA-256 del pacchetto pubblicato è in
fondo alle note della release su GitHub e nel file `.sha256` allegato; il numero della run e l'impronta sono riportati anche in
`docs/PIANO.md` del ramo, aggiornato dopo la pubblicazione. Le release 0.11.0 e 0.12.0 restano bozze. Controlli fatti subito
prima, sul commit e514b5c più i soli testi: versioni allineate (`core/package.json`, `winres.json`: 0.13.0); numeri delle note
ricontati nel codice (79 guide, 235 voci di glossario, 9 videoguide, sei scene del traffico); programmi inclusi e comandi della
riga di comando come nelle note; 543 vitest e build verdi; giro dell'applicazione costruita con le due demo, temi scuro e chiaro,
1366 e 390 px (76 pagine aperte: nessun errore in console, nessuna pagina vuota, nessuno scorrimento orizzontale); scorciatoie
1-9 e 0 verso le dieci sezioni, nessun cambio di sezione mentre si scrive in un campo o premendo 0 sulla mappa; axe-core a
transizioni finite su tutte le sezioni (clinica, scuro a 1366 e 390 px, chiaro a 1366 px): 0 violazioni. Un controllo
indipendente con tre agenti, previsto prima della pubblicazione, non è partito per il limite di utilizzo: i controlli qui sopra
sono stati fatti direttamente, senza un secondo verificatore.

**Esito della pubblicazione** (scritto dopo, sul ramo: il tag `v0.13.0` non contiene questo capoverso). Run 110 della CI verde
su Linux e su Windows reale per il commit 087d277; poi workflow Release run 4 sullo stesso commit, con `draft` spento: test,
build e test dell'agente rifatti in un ambiente pulito, tutti i passi riusciti. Controllato su GitHub subito dopo: release
"STARNET Polaris 0.13.0" pubblicata il 10/11/2026 alle 23:40:24 UTC, non bozza, tag `v0.13.0` sul commit 087d277; allegati
`STARNET-Polaris-0.13.0-windows-amd64.zip` (31 345 265 byte) e il suo `.sha256`; SHA-256 del pacchetto
`bed651c46ba1384c429a975a00b2d70fcfec729e93054b589a4e8646085a1192`, uguale nelle note della release e nell'impronta che GitHub
calcola da sé sul file caricato; la bozza precedente (costruita dal commit 68e33ae) non c'è più; 0.11.0 e 0.12.0 restano bozze.
Non verificato: lo zip pubblicato non è stato scaricato né avviato su un PC. La CI ha collaudato su Windows reale l'eseguibile
costruito dallo stesso commit nella run 110, che è un'altra build rispetto a quella del workflow Release.

**Avvertenze: cosa resta da provare.**
- **Ascolto degli annunci con uno switch vero** (Cisco, HPE Aruba, altri): provato con trame costruite, su milioni di trame
  casuali e su macchine virtuali che non ricevono annunci. Alcune schede di rete con un agente LLDP nel firmware trattengono
  gli annunci e Windows non li vede. Restano da confrontare su un PC i punti segnati sopra tra le fonti: byte di stato e di
  tipo di DTP, evento 1001 e campi del provider di cattura, `-TruncationLength 0`, offset della VLAN nelle BPDU PVST+.
- **Limite noto dell'ascolto**: se il processo di PowerShell della cattura, o Polaris stesso, viene chiuso dall'esterno (per
  esempio da Gestione attività), la sessione di cattura resta registrata in Windows fino all'ascolto successivo, che la
  rimuove; nel frattempo un'altra cattura (per esempio `netsh trace`) la trova attiva. Si toglie anche a mano con
  `Remove-NetEventSession`.
- **SNMP con apparati reali**: provato contro un dispositivo simulato, anche con SNMPv3 autenticato e cifrato. Sugli switch
  Cisco la tabella dei MAC per porta letta senza indicazione della VLAN copre di solito solo la VLAN 1.
- **Active Directory in un dominio**: provata solo su PC fuori dominio (CI, Wine).
- **Voce Elsa**: le macchine della CI hanno solo voci inglesi; la scelta della voce è provata con elenchi costruiti, la voce
  italiana in WebView2 su un Windows in italiano no.
- **Annunci mDNS e SSDP su reti vere**: provati con risposte costruite; il riconoscimento può sbagliare e ogni tipo mostra il
  perché e quanto è sicuro.
- **Fluidità della prospettiva isometrica su un PC vero**: misurata solo in Chromium senza scheda grafica, non in WebView2 su
  Windows con la scheda grafica; l'apertura della mappa della clinica crea circa 2400 elementi SVG in un'unica attività da 60-80 ms.
- **Il traffico passo passo** è una ricostruzione didattica, non una cattura: tempi e indirizzi vengono dall'analisi, ma
  sequenza e dimensioni dei pacchetti sono quelle tipiche dei protocolli (per esempio TLS 1.3 con il messaggio di
  compatibilità Change Cipher Spec) e non sono state confrontate con catture di questi PC.
- **Elenco dei prefissi MAC della IEEE**: condizioni d'uso da verificare.
- **Etichette di Windows** nei testi nuovi: come per le versioni precedenti, da ripercorrere su un Windows italiano.

## 18. Versione 0.13.1: una voce nuova per le videoguide

**Perché.** Le videoguide della 0.13.0 erano lette dalla voce italiana installata in Windows (Microsoft Elsa, sintesi vocale
del sistema). STARNET le ha trovate brutte e ha chiesto altre voci. Le voci di sistema sono quelle: per cambiarle davvero la
narrazione va registrata con un'altra voce e messa nel programma.

**Cosa è nuovo.**
- **Narrazione registrata** (`core/src/guides/narrazione/`, `core/src/guides/narrazione.ts`, `core/src/ui/narrazione.ts`,
  `core/src/ui/videoguide.tsx`): una registrazione Ogg Opus mono a 32 kbit/s per ognuna delle 147 frasi delle nove
  videoguide, 12,2 minuti e 2,8 MB in tutto; l'indice porta dal testo della frase al file e alla durata. Il lettore
  suona la registrazione della frase corrente con un solo elemento audio, a fine frase aspetta 350 ms e passa alla
  successiva; velocità con `playbackRate` (0,85, 1, 1,15); la frase dopo si precarica. Se un file non si carica o l'avvio è
  rifiutato, la frase prosegue a tempo con il sottotitolo. La durata mostrata per ogni videoguida viene dalle registrazioni.
- **Voce di Windows come alternativa**: con voci italiane installate il selettore offre la voce registrata (scelta
  iniziale) e le voci di Windows («Windows: Elsa»); la scelta resta nelle preferenze (`source`). Le voci di Windows sono
  sempre e solo quelle locali (`localService`).
- **Agente** (`internal/server`): tipo `audio/ogg` dichiarato per `.ogg`, perché con `X-Content-Type-Options: nosniff` un
  tipo sbagliato fermerebbe la riproduzione. Le registrazioni sono nell'eseguibile con il resto dell'interfaccia.
- **Come sono fatte le registrazioni** (`scripts/narrazione/`, fuori dal programma): `frasi.mjs` estrae le frasi,
  `genera.py` le registra con uno di tre motori (Qwen3-TTS, Kokoro-82M, Piper), toglie i silenzi, porta tutte le frasi a
  -20 dBFS con picco sotto -1,5 dBFS e poi codifica (la codifica Opus sposta di poco i picchi: sui file finali il massimo
  è 0,86, circa -1,3 dBFS); `pronuncia.py` dice come vanno dette sigle, parole inglesi e numeri;
  `disegna.py` crea una voce da una descrizione; `controlla.py` misura il suono; `ascolto.py` costruisce una pagina per
  ascoltare tutta la narrazione, frase per frase; `crediti.mjs` scrive i crediti nelle note di licenza a partire
  dall'indice. Istruzioni in `scripts/narrazione/LEGGIMI.md`.
- **Due difetti del motore scelto, tenuti a bada da `genera.py`.** Qwen3-TTS campiona, quindi ogni tanto salta o storpia
  una parola e cambia registro da una frase all'altra. Ogni presa viene riascoltata da un riconoscitore vocale e se ne
  misura l'altezza mediana della voce: la frase si rifà con un altro seme, fino a quattro prese, se le parole capite si
  scostano da quelle scritte per più del 4% dei caratteri o se l'altezza si stacca per più del 10% dalla mediana di tutte
  le frasi; si tiene la presa migliore. Il secondo controllo è nato a registrazione in corso: nelle prime 88 frasi,
  registrate senza, l'altezza mediana andava da 220 a 362 Hz (misurata con due metodi, YIN e pYIN, che concordano), cioè
  frasi anche del 35% più acute della mediana; 25 di quelle 88 non passavano il nuovo esame e sono state rifatte. Lo stesso
  difetto c'era nei
  provini delle voci di Qwen3-TTS già consegnati (fino al 22% dalla mediana tra le quattro frasi): sono stati rifatti con
  lo stesso controllo e la pagina è stata aggiornata.

**La voce.** «Giulia»: una voce femminile creata da una descrizione a parole con Qwen3-TTS-12Hz-1.7B-VoiceDesign (una donna
italiana sui trent'anni, voce calda e chiara, tono calmo da narratrice di una guida al programma; il testo esatto è in
`scripts/narrazione/voci/voci.json`). Il modello ha letto con quella voce una frase di prova di nove secondi
(`scripts/narrazione/voci/giulia.flac`) e il modello Base, da 0,6 miliardi di parametri, la riusa per leggere le 147
frasi. Nessuna registrazione di una persona è servita da campione. È la prima delle dieci proposte, scelta da chi ha
fatto il lavoro; l'11/11 STARNET ha deciso di pubblicare la 0.13.1 con questa voce. Cambiare voce vuol dire rifare la
registrazione (un'ora e mezza circa) senza toccare il programma.

**Le voci provate.** Dieci, con le stesse quattro frasi, in una pagina d'ascolto consegnata a STARNET per la scelta:
quattro voci create da una descrizione con Qwen3-TTS (Giulia, Chiara, Marco, Andrea), due voci predefinite di Qwen3-TTS
(Serena, Aiden), due di Kokoro-82M (Sara, Nicola), due di Piper (serena, paola). Licenze controllate sulle pagine dei
modelli l'11/11/2026: Qwen3-TTS Apache-2.0, Kokoro-82M Apache-2.0, dati della voce Piper `paola` CC0-1.0, dati della voce
Piper `serena` CC BY 4.0 (con il credito richiesto). Scartate prima della pagina: Piper `riccardo` (qualità bassa, 16 kHz)
e le altre voci predefinite di Qwen3-TTS provate (Vivian, Ryan, Sohee, Uncle_Fu), nate per altre lingue, che nei primi
provini storpiavano più parole. Non provate: le voci «naturali» in linea di Edge (manderebbero il testo a Microsoft) e i
servizi a pagamento.

**Verifiche fatte.**
- **Test**: 550 test in 33 file con vitest, tutti verdi (sette nuovi); `tsc` senza errori; `go test ./...` verde. Il test
  nuovo `narrazione.test.ts` controlla che ogni frase di `video.ts` abbia la sua registrazione con il testo di oggi, che il
  nome di ogni file sia quello che si ricalcola dalla chiave dell'indice e dal testo della frase (un indice ritoccato a
  mano non passa), che non restino registrazioni di frasi tolte né file fuori dall'indice, che i file siano Ogg Opus veri,
  con durata tra 35 e 140 ms per carattere e peso coerente con la durata, che tutta la narrazione resti sotto 6 MB e che la
  voce creata da una descrizione abbia ancora la sua scheda e il suo campione, con l'impronta SHA-256 scritta nell'indice.
  `go test ./internal/server` controlla che un file `.ogg` esca come `audio/ogg` e, dopo la revisione, che la
  dichiarazione dell'agente vinca su un sistema che riporta un altro tipo (la prova finge un tipo sbagliato per `.ogg`,
  `.woff2` e `.ico`, come potrebbe fare il registro di Windows): prima passava anche togliendo la dichiarazione, perché
  Go 1.27 e le tabelle di Linux conoscono già `.ogg`.
- **Riascolto automatico delle parole** (`genera.py --verifica`, poi `--riascolta` su tutti i file finali): ogni
  registrazione trascritta da Whisper `small` e confrontata con la frase scritta, carattere per carattere, dopo aver tolto
  spazi, accenti e punteggiatura (numeri e unità di misura valgono sia in cifre sia in lettere; dopo la revisione la
  frase capita si porta anche alla forma detta, così una sigla scritta per bene dal riconoscitore non conta come
  scarto). Sui 147 file finali, dopo il rifacimento delle 39 frasi con le parole inglesi (più sotto): 101 frasi capite
  identiche e tutte le altre entro il 4% (la più lontana al 3,8%; quasi sempre è la grafia di sigle e parole inglesi:
  «vilane» per VLAN, «picci» per PC). Prima del rifacimento erano 102 identiche, 43 entro il 4% e 2 oltre: «Si riavvia
  il PC dalla chiavetta…» (5,8%, sceso al 3,3% con il confronto nella forma detta: «PC» capito «Pi, ci»; «Esc
  all'accensione» è capito ancora «scalla accensione», ma nei suoni si sente «esk all'accensione») e «Memtest86+
  lavora fuori da Windows…» (4,4%: «Memtest» capito «Mentre è»; rifatta). Nell'ultima passata della prima
  registrazione, su 81 frasi 29 hanno chiesto una seconda presa, 9 una terza e 7 una quarta. Tra le frasi entro la
  soglia ce ne sono alcune da sentire con le proprie orecchie, perché lo scarto potrebbe essere della voce e non del
  riconoscitore: «millisecondi» capito «millicicondi», «L'inventario parte solo» capito «L'inventario a parte è solo».
  Lo scarto si misura sull'intera frase, quindi in una frase lunga una parola corta saltata resta sotto il 4%: dopo la
  revisione le negazioni («non», «mai», «senza», «nessuno») si contano a parte. Sui file finali, riascoltati di nuovo:
  28 frasi su 147 contengono una negazione e in nessuna il riconoscitore ne ha capita una in meno o una in più.
- **Registro della voce** (`genera.py --riascolta`, sui file finali): altezza mediana delle frasi 269 Hz, da 235 a 295
  (prima del controllo andava da 220 a 362); 146 frasi su 147 entro il 10% dalla mediana, tutte entro il 15%. La più
  bassa («Le reti scoperte diventano destinazioni del test di segmentazione.», 235 Hz, -13%) il modello la legge bassa a
  ogni presa.
- **Controllo del suono** (`controlla.py`, sui file finali): ritmo mediano 59 ms per carattere detto, da 50 a 78 (le più
  lente sono elenchi con molte virgole); volume da -22,9 a -20,1 dBFS (mediana -20,1; la più bassa, «Il traffico di
  questo PC…», rifatta, è a 2,8 dB dalla mediana, sotto la soglia di 3), picco massimo 0,86, pausa interna più lunga 0,71 s;
  impronta della voce (il vettore con cui il modello Base riconosce chi parla) simile alla media in tutte le frasi,
  comprese le 39 rifatte in un'altra sessione e con un'altra installazione: mediana 0,996, minima 0,990. Con la soglia
  dell'altezza corretta dopo la revisione (12% dalla mediana; prima, per come era scritta, scattava solo intorno al 28%)
  lo script segnala una registrazione: «Le reti scoperte…», 235 Hz, la stessa del punto precedente. Nessun'altra oltre le
  soglie.
- **Eseguibile sotto Wine**: `polaris-cli.exe serve` costruito con le registrazioni definitive consegna l'interfaccia con
  la sua CSP e le registrazioni come `audio/ogg`, con le richieste parziali (206); gli stessi 18 controlli del lettore
  passano contro l'eseguibile, e una registrazione caricata attraverso il protocollo di debug suona fino alla fine.
- **Pagine consegnate a STARNET**: i provini delle dieci voci e tutta la narrazione di Giulia frase per frase, con le
  quattro frasi dubbie segnate in cima (`ascolto.py --rapporto`); 20 controlli nel browser sulla seconda, nella forma
  pubblicata (telefono e schermo largo, temi chiaro e scuro). Dopo la revisione la pagina è stata corretta e riprovata
  aperta dal disco, con clic e tasti veri: 16 controlli (documento completo con lingua, codifica e larghezza per i
  telefoni, nessuna richiesta alla rete; pausa nell'attesa tra due frasi e poi clic su una frase, che prima faceva saltare
  alla successiva; fine dell'ultima frase senza errori; Esc per pausa e ripresa; con Tab il fuoco non finisce sotto la
  barra).
- **Lettore nel browser** (Chromium di Playwright, build di produzione): 18 controlli sulla voce registrata (parte la
  registrazione della prima frase, a fine frase parte la successiva dopo circa 350 ms, il sottotitolo la segue, pausa e
  ripresa, velocità 1,15 arrivata all'elemento audio, «solo sottotitoli» senza audio e con avanzamento a tempo, cambio di
  scena, file bloccati: nessun suono ma la guida avanza, nessun errore in pagina) e 13 sul selettore con voci di Windows
  simulate (voce registrata come scelta iniziale, passaggio a Elsa e ritorno, scelta ricordata). axe sul lettore, con
  l'una e con l'altra voce: 0 violazioni (WCAG 2.1 AA e buone pratiche). Dopo la revisione, 22 controlli sulla build di
  produzione con clic veri: due videoguide aperte (avviata la seconda, la prima si ferma, e viceversa); pausa data da
  fuori sull'elemento audio (il lettore passa a fermo e poi riprende); fine frase, pausa e ripresa, cambio di scena e di
  velocità mentre suona; voci di Windows che arrivano mentre suona la registrazione (la frase non riparte); voce di
  Windows scelta ed elenco non ancora arrivato (la registrazione non parte, poi legge Windows; senza voci, dopo un secondo
  parte la registrazione); registrazioni che non si caricano (la guida prosegue a tempo).
- **Note di licenza**: `scripts/notices.sh` rigenerato; la sezione sulla voce viene dall'indice delle registrazioni.
- **CI**: run 112 (commit `ef2b929`, lettore e narrazione con una voce provvisoria) e run 113 (`e4cb26d`) verdi su Linux e
  su Windows reale. Su Linux: test, build e note di licenza allineate all'indice delle registrazioni. Su Windows: nel passo
  «Server locale e API» l'eseguibile consegna una registrazione presa dall'interfaccia come `audio/ogg`, con il contenuto
  di un file Ogg. Nella run 113 la prova non bloccante dell'ascolto dentro la finestra del programma non è riuscita: la
  porta di debug di WebView2 non si è aperta con la variabile d'ambiente prevista. Run 114 (`27d2cd8`), verde: la porta non si
  apre nemmeno con la chiave di registro prevista per le prove, e la prova in Microsoft Edge aveva un errore nello script. Il
  motivo, trovato il 23/12/2026: la macchina della CI gira da amministratore, e allora WebView2 ignora tutte e due. Run 115
  (`12612e8`, la voce Giulia), verde su Linux e su Windows: test, build, note di licenza con i crediti di Giulia, e
  l'eseguibile che consegna una registrazione di Giulia come `audio/ogg`. Run 116 (`02cdb13`), verde: sulla macchina
  Windows della CI **Microsoft Edge 156 senza finestra**, aperto sull'interfaccia servita da `polaris-cli.exe`, dichiara
  di saper leggere `audio/ogg; codecs=opus` («probably»), carica una registrazione di Giulia e la suona fino alla fine
  (4,90 s, a volume zero, con il consenso che nel programma dà il clic su «Guarda la videoguida»).
  Run 117 (`98a3203`), 118 (`c0012bf`, correzioni della revisione), 119 (`8cf42e5`, pronunce e 38 frasi rifatte) e
  120 (`98147a0`, verifica finale): verdi su Linux e su Windows reale. Dalla 118 la prova in Edge sta in un passo suo, che
  fallisce se la registrazione non suona fino alla fine: nella 118, nella 119 e nella 120 ha suonato fino alla fine
  (4,90 s, Edge 156).

**Revisione indipendente prima della pubblicazione.** Cinque revisori (lettore, generatore, strumenti, CI e agente,
documenti), ognuno seguito da un verificatore incaricato di smentire i rilievi; nessuno dei due aveva scritto il codice.
Trenta rilievi in tutto: 25 confermati e 5 smentiti (non erano difetti; dove la proposta era comunque un miglioramento è
stata accolta). I rilievi confermati sono stati corretti prima di pubblicare:
- **Lettore**: due videoguide avviate nella stessa pagina suonavano una sopra l'altra (ora una narrazione alla volta);
  una pausa arrivata da fuori lasciava il lettore «in riproduzione» senza suono; l'arrivo dell'elenco delle voci di
  Windows faceva ripartire la frase registrata in corso, e chi aveva scelto la voce di Windows sentiva l'inizio della
  registrazione finché l'elenco non arrivava; il test dell'indice passava anche con un indice corretto a mano.
- **Generatore**: una parola corta saltata in una frase lunga restava sotto la soglia (ora le negazioni si contano a
  parte; per le altre parole corte il limite resta ed è scritto nel LEGGIMI); le riprese ripetevano gli stessi semi (ora
  un seme nuovo a ogni ripresa, stampato); un'interruzione poteva lasciare l'indice indietro rispetto ai file (ora
  l'indice segue ogni file, con scrittura atomica); alla ripresa l'altezza di riferimento poteva venire da poche prime
  prese; la durata si giudicava solo sui caratteri scritti; numeri oltre 999, decimali con zeri e cifre attaccate alle
  lettere erano letti male o fermavano lo script; `--solo-mancanti` con un modello o un campione diverso rifaceva tutto
  o avrebbe mescolato due voci (ora si ferma e lo dice), come con un indice illeggibile o un elenco di frasi vuoto. Nessuna
  di queste correzioni cambia la forma detta delle 147 frasi né lo scarto misurato sui file finali (ricontrollati). Il
  generatore è stato riprovato dall'inizio alla fine con un motore finto: 22 controlli su registrazione nuova, ripresa,
  frase cambiata, `--rifai`, voce o campione diversi, indice monco, interruzione a metà.
- **Strumenti**: nella pagina di ascolto una pausa nell'attesa tra due frasi seguita da un clic su una frase faceva poi
  saltare alla frase successiva invece di mettere in pausa; la pagina usciva senza l'involucro del documento e caricava i
  caratteri da Google; `controlla.py` segnalava l'altezza solo oltre il 28% circa; i crediti dichiaravano l'origine
  della voce guardando solo il nome del campione (ora anche la sua impronta).
- **CI e agente**: la prova in Edge stampava l'esito senza guardarlo (ora il passo fallisce se la registrazione non suona
  fino alla fine, e sta in un passo suo); la prova Go del tipo `audio/ogg` passava anche senza la dichiarazione. Un
  rilievo non era un difetto: `release.yml` è a posto, e la run 5 del rilascio finita senza creare job non dipende dal file.
- **Documenti**: le note dicevano «più naturale» senza che nessuno avesse ascoltato; il pacchetto cresce di 5,6 MB e non
  di 3 (le registrazioni stanno in tutti e due gli eseguibili: lo zip della 0.13.0 pesa 31.345.265 byte, quello della
  bozza dell'11/11, dal commit 98a3203, 36.907.488; il pacchetto pubblicato è in fondo a questa sezione); nel LEGGIMI
  mancavano Node e libmp3lame tra i requisiti e un comando d'esempio non partiva; l'aiuto di `--lotto` prometteva un
  guadagno non misurato.
- **Smentiti, ma accolti** perché la proposta migliorava comunque le cose: la frase fissa della pagina di ascolto sul
  riconoscitore (ora dipende da `--rapporto`) e il picco «prima della codifica» (ora detto).

**Revisione delle correzioni.** Le correzioni al lettore sono passate da un altro revisore, incaricato di cercare
regressioni. Ne ha trovata una vera: dopo una pausa arrivata da fuori, la ripresa dallo stesso tasto faceva suonare il
resto della frase con la guida ferma (prima delle correzioni la guida proseguiva). Ora la ripresa da fuori fa ripartire
la guida. Due rilievi minori, corretti anch'essi: l'arresto tardivo di un lettore già fermato poteva togliere la parola
alla videoguida appena partita quando legge la voce di Windows (riprodotto dal revisore con il processore rallentato), e
nella CI la prova in Edge si fermava al primo esito di una pagina non ancora caricata invece di riprovare. Nessun
rilievo sulle altre aree guardate (ordine degli eventi, due lettori, voci in ritardo, tasti, test dell'indice, prova Go
con `-race` e ordine casuale). I controlli del lettore nel browser sono ora 26, tutti passati, compresi pausa e ripresa
da fuori.

**Primo ascolto: la pronuncia delle parole inglesi.** L'11/11, in serata, STARNET ha ascoltato la narrazione e ha
segnalato «Wi-Fi» detto male. Whisper non poteva accorgersene: scrive «Wi-Fi» qualunque cosa senta di simile. Per vedere il difetto serve
un riconoscitore di fonemi, che scrive i suoni: `scripts/narrazione/fonemi.py`, con il modello
`facebook/wav2vec2-xlsr-53-espeak-cv-ft`.
- **Che cosa diceva la voce** (tutte le 147 registrazioni ascoltate suono per suono; i conti sono per occorrenza, cioè
  ogni volta che la parola compare, guardata nel suo punto della frase): «Wi-Fi» mai «uai-fai» («uai-fi» 6 volte,
  «ui-fi» 3, «ue-fi» 1); «router» giusto solo 5 volte su 19 («rater» 8, «rauter» 3, e 3 volte incerto: «rate», «rute», «rutir»); «access
  point» con la c dolce 5 volte su 5; «file» letto bene solo 2 volte su 5; «hub» detto «ub» 3 volte su 3; «traceroute»
  con la c dolce; «gigabyte» detto «gigabàt»; «gateway» detto «ghetuai» una volta su 4; «Memtest» detto «mempest» una
  volta su 2. Le altre parole dell'elenco risultavano a posto (firewall, switch, server, computer, Internet, Windows,
  trunk, SuperSpeed, broadcast, ransomware, firmware, BitLocker, gigahertz e megahertz); «megabit» non è nell'elenco e
  non è stato controllato così.
- **Quale pronuncia è giusta.** Due ricerche indipendenti (dizionari di pronuncia; uso reale) e un giudice che le ha
  riconciliate, per venti parole. Fonti lette: Treccani («Wi-Fi» ‹u̯ài fài›, «file» ‹fàil›), DiPI di Canepari («Access»
  con la c dolce marcata come trascurata; «hub» = «ab»), Nuovo De Mauro, Dizionario Olivetti («router» /ˈruter/),
  Wikizionario. Per «router» convivono «rùter» (la sola nei dizionari italiani) e «ràuter» (all'americana): è stata
  scelta la prima, e la scelta resta a STARNET. «Traceroute» non è in nessun dizionario: «treis-rùt» è ricostruita.
- **Quale grafia la fa dire.** 48 grafie provate con la voce Giulia, ognuna con due semi, e ascoltate con lo stesso
  riconoscitore; 10 sono la parola scritta in inglese, per confronto. Scelte: «uài-fài», «rùter», «àkses pòint», «fàil»,
  «àb», «treisrùt», «gigabàit» (regole in `pronuncia.py`); «megabàit» non è stata provata a parte ed è scelta per
  analogia con «gigabàit». «Traceroute» è la meno sicura: con la grafia scelta uno dei due semi dava ancora «traizrut».
  «Gateway» riscritto peggiora; «firmware» e «BitLocker» escono bene sia in inglese sia riscritti, e restano in inglese.
- **Rifacimento.** 39 frasi rifatte: le 34 con una delle parole corrette, le due con «Memtest86+», quella con
  «gigabyte», quella con «megabyte» e, dopo la verifica finale, quella con tre «megahertz», dove il riconoscitore
  sentiva «megaèr» senza la fine; il controllo dei fonemi è entrato nell'esame di ogni presa (`genera.py --pronunce`):
  83 prese in tutto (la frase 3.11 ha avuto quattro giri da sei prese). Una frase ha chiesto più giri («Le
  reti Wi-Fi trasmesse dagli stessi access point di solito sono VLAN separate.»): dopo tre parole inglesi il motore
  leggeva all'inglese anche «separate». Ha ora una regola («separàte»), e la presa tenuta ha parole, pronunce e tono a
  posto.
- **Esito sui file finali.** Con il controllo per occorrenza, il riconoscitore ritrova la pronuncia giusta ogni volta che
  compare una delle 23 parole controllate: 123 occorrenze in 81 frasi (116 coppie parola-frase), tra cui «Wi-Fi»
  «uai-fai» 10 volte su 10, «router» «ruter» 19 su 19, «access point» 5 su 5, «file» 5 su 5, «hub» 3 su 3. Per
  quattro parole dell'elenco (Polaris, Internet, server, hertz) non c'è una pronuncia sbagliata da confrontare: lì il
  controllo dice solo che la giusta si ritrova. La pagina con tutta la narrazione è stata rigenerata e
  ripubblicata: resta segnata una sola frase, per il tono.
- **Verifica finale.** Prima di pubblicare, tre controllori indipendenti (documenti contro i registri, codice degli
  strumenti, lettore e CI), ciascuno seguito da un verificatore. Sugli strumenti il rilievo più serio: il controllo dei
  fonemi cercava la pronuncia giusta in tutta la frase, quindi una parola detta due volte bastava giusta una volta, e una
  sillaba simile in un'altra parola poteva far da pronuncia giusta (sui file di prima del rifacimento erano sfuggiti tre
  «router» sbagliati, uno dei quali «coperto» dalla «rut» di «traceroute»). Ora ogni occorrenza si cerca nel suo punto
  della frase, stimato dalla frase detta: sui file di prima trova anche quei tre, sugli errori costruiti a mano
  (un'occorrenza sostituita con una pronuncia sbagliata) li trova tutti per «router», «Wi-Fi» e «file», e per «hub»
  6 su 12 (5 su 6 per «ub» e «ob», le forme sentite davvero); alcuni casi sono in `prova.py`. Altri tre rilievi minori, corretti: la pena per una pronuncia dubbia era fissa a 0,2
  e poteva far tenere una presa con parole sbagliate (ora vale appena più della soglia delle parole); `--pronunce` senza
  `--verifica` rifaceva prese senza controllarne le parole (ora si ferma e lo dice); la pagina di ascolto taceva «parole
  da controllare» quando c'era una pronuncia segnalata. Sui documenti i numeri sono stati ricontati dai registri e
  corretti (prese, occorrenze, date, picco e volume). Sul lettore un rilievo importante, vero: dopo la
  correzione della ripresa da fuori, l'evento «play» di un avvio chiesto dal lettore stesso, che arriva qualche decina
  di millisecondi dopo, veniva preso per una ripresa, e una Pausa premuta in quell'istante (per esempio subito dopo un
  cambio di frase) veniva annullata: riprodotto 6 volte su 6 con tasti veri. Ora una ripresa vale solo se l'audio sta
  davvero suonando. E uno minore, che c'era già prima: cambiare scena su un lettore fermo zittiva la voce di Windows
  dell'altro lettore; ora da fermo il cambio di scena non ferma nulla. Le prove del controllore (Pausa nell'istante
  critico, anche con il processore rallentato sei volte; due lettori; una sintesi finta che si interrompe come quella
  vera) ora passano tutte, insieme ai 26 controlli del lettore. Su CI e prova Go nessun rilievo: lo script della prova
  in Edge, eseguito in Chromium, su una pagina vuota segnala «pagina non ancora caricata» e riprova, su quella caricata
  suona fino alla fine.

**Strumenti.** Ambienti virtuali Python fuori dal repository; tutti i pacchetti installati hanno almeno 14 giorni (quelli
più recenti sono stati riportati alla versione precedente con `pip install --uploaded-prior-to`): qwen-tts 0.1.1, torch
2.15.0, transformers 4.57.3, faster-whisper 1.2.1, ctranslate2 4.8.4, kokoro-onnx 0.6.1, piper-tts 1.8.0, onnxruntime
1.31.1. Le 39 frasi rifatte il 12/11 sono nate da un'installazione nuova con le stesse versioni (torch 2.15.0 nella
variante per il solo processore, torchaudio 2.11.1): 17 minuti per il giro principale. Tempi su 4 processori senza scheda grafica: Kokoro e Piper leggono tutta la narrazione in pochi minuti;
Qwen3-TTS 0.6B impiega 4,7 secondi per ogni secondo di voce a una frase per volta e 2,7 con otto frasi insieme (misurati); con quattro
insieme, il riascolto e le prese rifatte, la registrazione di Giulia ha chiesto circa un'ora e mezza, in più riprese.

**Pubblicazione.** L'11/11 STARNET ha chiesto di pubblicare la 0.13.1 con la voce Giulia dopo la revisione indipendente
e le sue correzioni; la sera stessa, al primo ascolto, ha segnalato «Wi-Fi», e la pubblicazione è stata fermata finché le
parole inglesi non sono state corrette e verificate (sopra). Il 12/11, alle 10:33 UTC, il workflow Release (run 7) ha
pubblicato la versione dal commit `98147a0`, il primo con la CI verde dopo la verifica finale (run 120): ha rifatto test e
build in un ambiente pulito, ha creato il tag `v0.13.1` e ha sostituito la bozza dell'11/11 (run 6, dal commit `98a3203`,
con le registrazioni e le note di prima delle correzioni), che non è mai stata pubblicata. Pacchetto
`STARNET-Polaris-0.13.1-windows-amd64.zip`, 36.902.514 byte (la 0.13.0 ne pesava 31.345.265), SHA-256
`214c83a1885648e90990789a356bdcdacbe7fa3f48312292cc4843fb8529870a`: è l'impronta scritta in fondo alle note della release e
nel file `.sha256` allegato, e coincide con quella che GitHub calcola da sé sull'allegato. Le release 0.11.0 e 0.12.0
restano bozze.

**Avvertenze: cosa resta da provare.**
- **L'ascolto di una persona è appena cominciato.** Chi ha fatto le registrazioni non può sentirle. STARNET ha
  cominciato ad ascoltare l'11/11 e ha segnalato «Wi-Fi»; il resto non è stato confermato a orecchio, e le frasi rifatte
  sono state verificate solo dai riconoscitori: che ora suonino giuste è da verificare a orecchio. I controlli dicono che le parole si capiscono, che le parole inglesi
  dell'elenco sono dette con i suoni giusti e che le registrazioni si somigliano; non che la voce sia gradevole, né che
  accenti e intonazione siano giusti. Il giudizio è di chi ascolta; una frase che suona male si rifà da sola (`--rifai`).
- **Il riconoscitore di fonemi è un aiuto, non un giudice**: non sente gli accenti («uài-fài» e «uai-fài» per lui sono
  uguali), sbaglia qualche suono (di «router» a volte perde la r finale), la posizione di ogni parola nei suoni è una
  stima, e le parole molto corte, come «hub», le trova solo con i suoni vicini (su 12 errori costruiti a mano per «hub»
  ne vede 6). Controlla le 23 parole dell'elenco: una parola inglese nuova va aggiunta, e una parola
  italiana letta all'inglese, come «separate», la vede solo Whisper.
- **Ascolto dentro la finestra del programma su un PC vero**: la riproduzione è provata in Chromium su Linux e, su
  Windows reale, in Microsoft Edge 156 (run 116), che ha lo stesso motore di WebView2. Dentro la finestra del programma
  non si è potuta provare in automatico, perché nella CI, da amministratore, WebView2 non apre la porta di debug (run 113 e
  114): manca quindi la prova diretta, e manca soprattutto qualcuno che la ascolti dagli altoparlanti di un PC.
- **Il riconoscitore sbaglia a sua volta**, soprattutto su sigle e parole inglesi, e tende a «correggere» ciò che sente:
  può segnalare frasi giuste e non accorgersi di un accento sbagliato. Vale anche per il conto delle negazioni, che
  dipende da ciò che il riconoscitore capisce; e una parola corta che non sia una negazione, saltata in una frase lunga,
  resta sotto la soglia.
- **Pausa e ripresa dai tasti multimediali**: provate fermando e facendo ripartire da fuori l'elemento audio nel
  browser, non con una tastiera vera né dentro la finestra del programma.
- **Licenze dei modelli**: lette sulle pagine dei progetti alla data indicata; i modelli non sono nel pacchetto, che
  contiene solo le registrazioni. Non è una consulenza legale.

## 19. Trasferimento dati

**Perché.** Giovanni ha chiesto dentro Polaris le funzioni del vecchio STARNET Vega, di cui restavano solo l'eseguibile e la
guida: copiare i dati dal PC vecchio su una penna, riportarli sul PC nuovo e mandarli su MEGA. Progetto e piano del
21/12/2026: `docs/superpowers/specs/2026-12-21-trasferimento-dati-design.md` e
`docs/superpowers/plans/2026-12-21-trasferimento-dati.md`. Il lavoro è diviso in tre consegne.

### Consegna 1: copia dal PC vecchio

**Cosa è nuovo.**
- **Pagina «Trasferimento dati»** (`core/src/ui/trasferimento/`): albero di utenti e dischi con la spunta a tre stati, unità,
  nome della copia, aggiornamento di una copia che c'è già, verifica completa o rapida, avanzamento, esito con le cause e i
  passi, «Riprova i file non copiati» e «Riprendi la copia».
- **Agente** (`windows/internal/trasferimento/`): `formato` (nomi, rapporto, impronte e indice, compatibili con il launcher e con
  SalvaDati.iso), `sistema` (chiamate a Windows), `copia` (analisi, motore, rapporti).
- **API** `/api/trasferimento*`: rispondono solo con il cookie della pagina, un segreto casuale. Lo riceve chi apre l'indirizzo
  con la chiave, che è nuova a ogni avvio e vale una volta sola.
- **«Riavvia come amministratore»** per le cartelle degli altri utenti, con Polaris che si riapre sulla stessa pagina.
- **Chiusura con una copia in corso**: Polaris chiede se andare avanti o interromperla.

**Verifiche fatte.**
- **Test su Linux** con il file system vero: selezione, analisi, copia, verifica, ripresa dopo un'interruzione o uno stacco (anche
  con un file rovinato nel frattempo sulla destinazione), quaranta scritture rifiutate di fila, file in uso, aggiornamento, conti,
  rapporti, API e chiave. Ogni regola è stata provata anche al contrario, cambiando il codice di proposito e controllando che un
  test fallisse: le sei modifiche al motore che nessun test vede cambiano solo i tempi, sono equivalenti o riguardano un istante
  che un test non può fermare.
- **Due revisioni indipendenti** della versione 1f0e969, una sul motore e una su server, finestra e pagina: un difetto critico (un
  file già nella copia risultava «identico» senza essere riletto), dodici importanti e undici minori, tutti corretti il 22/12/2026.
- **CI su Windows reale** (Windows Server 2025, da amministratore), verde anche dopo le correzioni a motore, server e finestra
  (commit cb90928): test nativi su unità, letture senza cache, file tenuti aperti da un altro programma, anche per scriverci,
  utenti e profili, date e attributi, collegamenti, zona Internet, cartelle note, una copia intera con file bloccati e la domanda
  alla chiusura, su una finestra di prova senza WebView2. In più un passo con l'eseguibile: senza cookie 403, con il cookie 200, la
  stessa chiave una seconda volta 403; copia con verifica completa da C: a D: di tre file, uno da 40 MB, identici e con date e sola
  lettura; rapporto e impronte; rapporto diagnostico senza dati del trasferimento.
- **Interfaccia** in Chromium con un agente finto, a 1280 pixel nei due temi e a 390: scelte, analisi, conferma, copia,
  interruzione, verifica, esito con errori, rifiuto, errore di apertura, riuscita, nuova copia. Nessuna barra orizzontale,
  tutti i comandi raggiungibili con Tab e mai coperti dal pulsante in fondo. Con 800 sottocartelle spuntate la pagina restava
  bloccata 28 secondi: ora ne servono 7 in tutto, senza blocchi. Dopo le correzioni, con la pagina servita da
  Polaris e le API del trasferimento finte, in tre configurazioni (1280 pixel nei due temi, 390): unità scelta, staccata e
  ricollegata; disco di partenza staccato e ricollegato; «No» alla richiesta di Windows; «Interrompi»; fuoco dopo la fine di una
  copia.

**Avvertenze: cosa resta da provare.**
- Nessuna copia vera su un PC vero (la prova del 22/12, più sotto, è senza penna): penna o disco USB veri, velocità, un disco pieno, un file oltre 4 GB su FAT32, una penna staccata a
  metà copia, OneDrive con file solo online, file cifrati con EFS, l'antivirus che blocca un file.
- «Riavvia come amministratore» su un PC, con la domanda di Windows, con lo stesso account e con un altro. Che la seconda finestra si apra con la prima
  ancora aperta lo prova la CI (§20).
- Il conto delle date non conservate: su Linux e su NTFS le date restano sempre.
- Quanto costano, con molte migliaia di file, il controllo dei file aperti in scrittura e la rilettura dei file già presenti.

**Limiti noti.**
- Un file cambiato si riconosce da dimensione e data: chi le rimette a posto dopo averlo modificato (VeraCrypt con i suoi archivi)
  non si vede. Lo dice anche la guida.
- Permessi e flussi alternativi non si copiano; la zona Internet sta nell'indice della copia.
- Le cartelle dell'utente spostate su un altro disco con Proprietà → Percorso entrano da sole solo per l'utente che sta usando il PC:
  degli altri utenti Windows non dice dove sono. Quelle spostate con una giunzione vanno scelte dal loro disco: il rapporto elenca
  le giunzioni non seguite, con la loro destinazione.
- Nel browser, con Polaris amministratore, un programma già in esecuzione sul PC può ottenere il cookie della pagina
  (`README.md`, «Privacy e sicurezza»).

### Consegna 2: ritorno sul PC nuovo

**Cosa è nuovo.**
- **Scheda «Ritorno sul PC nuovo»**, in cinque passi: scelta della copia, abbinamento, controllo prima di scrivere, ritorno, rapporto.
- **Agente** (`windows/internal/trasferimento/ritorno/`): legge le copie di Polaris, del vecchio Vega e di SalvaDati.iso, decide dove va
  ogni file e lo scrive senza mai sostituire, spostare o cancellare quello che c'è già.
- **Con quale utente**: il ritorno parte solo se Polaris è aperto con l'utente entrato in Windows; altrimenti lo riapre con quello.
- **Rapporto** in testo, pagina ed elenco per Excel, con i problemi per causa e che cosa fare di posta, preferiti, firme e note.

**Verifiche fatte.**
- **Test su Linux** con il file system vero: i tre formati di copia, abbinamento, anteprima, scrittura con un altro programma che prende il
  nome all'ultimo momento, file rovinati, interruzione, penna staccata o in sola lettura, quaranta errori di fila, due Polaris insieme,
  ritorno rifatto, rapporto, API. Una prova intera copia le cartelle di un PC finto con Polaris e le rimette su un altro. Anche qui ogni
  regola è stata provata al contrario: gli errori che nessun test vede sono equivalenti, oppure cambiano la larghezza delle righe del
  rapporto o le parole di un errore.
- **Revisione indipendente** della versione c3c3cb3: nessun difetto critico, quattro importanti e nove minori, tutti corretti il 22/12/2026.
  I quattro importanti: un file sparito dalla penna non veniva segnalato; i collegamenti nascosti di Windows (`Menu Avvio`,
  `Documenti\Immagini`) portavano i file altrove; una mancanza di corrente poteva lasciare file pieni di zeri che al ritorno dopo
  risultavano «già presenti»; con il disco pieno il ritorno andava avanti fino all'ultimo byte.
- **CI su Windows reale** (Windows Server 2025, da amministratore): su NTFS date, attributi, contrassegno di Internet, percorsi lunghi e
  nomi riservati; file del PC di sola lettura o aperti da un altro programma, che restano com'erano; collegamenti nascosti veri; la prova
  intera di andata e ritorno.
- **Interfaccia** in Chromium, con la pagina servita da Polaris e le API del trasferimento finte: 1280 pixel nei due temi, 390 e 320.
  Tutti i passi, spazio che non basta, interruzione, esito con errori, altro utente di Windows, una domanda che compare dopo l'anteprima.
  Nessuna barra orizzontale, il fuoco segue ogni passaggio.

**Avvertenze: cosa resta da provare.**
- Su un PC vero: cartelle in OneDrive o su un server, «Accesso alle cartelle controllato» acceso, un disco davvero pieno, una
  mancanza di corrente vera, la velocità con molte migliaia di file piccoli (ognuno ora si
  forza sul disco prima di avere il suo nome).
- «Riapri Polaris con l'utente di Windows» passa da `explorer.exe`: mai provato con due account veri.
- I nomi di menu e pulsanti di Windows, di Outlook e dei browser citati nel rapporto e nella guida, su un PC in italiano.

**Limiti noti.**
- «Già presente» vuol dire stesso nome, stessa dimensione e stessa data: il contenuto non si rilegge. Lo dice anche il rapporto.
- Un file rimesso e poi modificato sul PC nuovo è diverso da quello della copia: rifacendo il ritorno, quello della copia arriva accanto.
- I collegamenti creati dall'utente si seguono: i file finiscono dove portano.
- Se si preme «Interrompi» dopo l'ultimo file, prima del rapporto, l'esito dice «interrotto» anche se i file ci sono tutti.

### Consegna 3: caricamento su MEGA

**Cosa è nuovo.**
- **Scheda «MEGA»**: accesso con email, password e codice a 6 cifre, elenco delle copie collegate, conferma, caricamento in quattro
  fasi (analisi, prova di andata e ritorno, caricamento, controllo), esito con l'elenco di quello che è rimasto fuori, ripresa.
- **Agente** (`windows/internal/trasferimento/mega/`) sopra **go-mega**, copiata in `windows/third_party/go-mega` con otto modifiche
  elencate in `starnet.go`. Le cartelle su MEGA, il file di ripresa e il rapporto sono quelli del vecchio Vega: i suoi caricamenti a
  metà si riprendono.
- **Password** solo in memoria, il tempo dell'accesso. Chiudendo Polaris la sessione si chiude anche sul servizio.
- **Guida** «Mandare una copia su MEGA», che si apre anche dalla scheda.

**Verifiche fatte.** Nessuna prova ha mai contattato MEGA.
- **Con un account in memoria**, che dà errori a comando: caricamento intero, ripresa (anche di un diario del vecchio Vega), rete che
  cade per secondi e per più di dieci minuti, MEGA occupato, spazio finito, sessione chiusa, account bloccato, conferme perse, file che
  cambia o si rovina sulla penna, copia di un altro PC con lo stesso nome, versioni precedenti, cartelle doppie, penna staccata.
- **Con un server MEGA finto** che parla lo stesso protocollo, cifratura compresa: accesso con e senza codice, prova di calcolo, proxy,
  caricamento intero, guasti a metà di un pezzo, conferma persa, uscita. Il caricamento intero gira anche su Windows nella CI, con un
  percorso di più di 260 caratteri.
- Ogni regola è stata provata al contrario: le prove vedono tutti gli errori messi apposta nell'agente, più di 230.
- **Revisione indipendente** della versione 8b83179, che ha interrotto il caricamento in 122 punti e perso la conferma di 78 file: due
  difetti critici, nessuno importante, tre minori, tutti corretti il 22/12/2026. I due critici facevano dire «Caricamento completato» a
  torto. Un file aperto da un programma durante la copia, aggiornato poi con la stessa dimensione e la stessa data, su MEGA restava nella
  versione di prima. E un file che la verifica a campione aveva trovato rovinato, con «Riprova» passava per già caricato.
- **Interfaccia** in Chromium con la pagina servita da Polaris e le API finte: 1280 pixel nei due temi, 390 e 320. Tutte le fasi, accesso
  rifiutato con il conto alla rovescia, codice, sessione scaduta, ripresa, guida. La password non resta nella pagina dopo il tentativo.

**Avvertenze: cosa resta da provare.**
- **MEGA con un account vero: non provato.** Si prova solo quando Giovanni accede lui, con un suo account di prova: caricamento,
  ripresa dopo aver staccato la rete, uscita e controllo che la sessione sparisca dall'elenco di MEGA.
- La rete di un'azienda con proxy o configurazione automatica, e un antivirus che controlla le connessioni.
- Quanto dura una copia vera, con decine di migliaia di file.
- Il ritorno da una copia riscaricata da MEGA.

**Limiti noti.**
- La verifica a campione riscarica al massimo tre file. Se ne trova di rovinati, «Riprova» rimanda quelli, non gli altri caricati con loro.
- Senza il file di ripresa sulla penna, un file già su MEGA si riconosce da nome, dimensione e data del caricamento.
- Una copia del vecchio Vega senza impronte, riprendendo il caricamento, si rilegge dalla penna: con molti GB ci vuole tempo.
- I file su MEGA portano la data del caricamento: una copia riscaricata da lì non ha più le date originali.
- go-mega non è un programma ufficiale di MEGA: se il servizio cambia, il caricamento può smettere di funzionare fino a un aggiornamento.
- Se Polaris si chiude proprio mentre un accesso sta finendo, la sessione può restare aperta: si chiude dal sito di MEGA.
- Se un caricamento parte da un'altra finestra di Polaris, questa può non mostrarne l'esito; si vede nell'elenco delle copie.

### Prova sul PC di Giovanni, senza penna (22/12/2026)

Windows 11 Pro in italiano, versione di anteprima 26300, utente non amministratore, solo il disco C:. Polaris 0.13.1+293ee60 costruito
lì, nella finestra vera (WebView2 159), guidata dal protocollo degli strumenti di sviluppo.

**Provato.**
- Copia dal PC vecchio, fino alla scelta della destinazione: cartelle e collegamenti di un Windows in italiano con il nome giusto
  («Menu Avvio», «Risorse di rete», «Recenti» segnati come collegamenti che non si seguono), conto esatto di una cartella di 20 file, disco
  di Windows rifiutato come destinazione.
- Ritorno, da una copia di prova fatta a mano su C: 20 file (880,9 MB, uno da 800 MB, uno con un percorso di 317 caratteri) rimessi e
  confrontati con un altro programma: contenuto, date, sola lettura, nascosti e contrassegno di Internet uguali. Rifatto: niente di
  scritto, 20 «già presenti». Rapporto giusto, nessun file lasciato in giro.
- Chiusura della finestra durante un ritorno di 12 GB: la domanda compare; «Sì» e il ritorno finisce con tutti i file; «No» e Polaris si
  chiude subito, restano solo i file interi e il parziale è tolto. Senza lavori in corso si chiude senza domande.
- Schede «Ritorno» e «MEGA» con l'agente vero.
- Test nativi su quel Windows (nome con «Windows»): tutti riusciti. Degli altri, scritti per Linux, alcuni lì falliscono; dei tre che
  potevano nascondere un difetto (`TestVerificaCompleta`, `TestInterrotta`, `TestDestinazioneStaccata`) la causa è nel modo in cui la
  prova simula il guasto.

**Difetto trovato e corretto** (commit 090c0f9 e 293ee60). Su quella versione di anteprima, creare un file o una cartella nuovi passando
da un collegamento risponde sempre «esiste già»: il ritorno provava un nome dopo l'altro senza fermarsi. Ora in quel caso Polaris passa
dalla cartella vera, e i tentativi sono al massimo cento. Resta un caso raro, sulla stessa versione: se il profilo stesso si raggiunge da un
collegamento e la penna è di sola lettura, il rapporto non si scrive, e la pagina lo dice.

**Non provato lì.** La copia vera su penna o disco esterno e il confronto di velocità con robocopy; «Riavvia come amministratore»; l'accesso a
MEGA.

## 20. Apertura

**Perché.** Giovanni, il 23/12/2026: «All ingresso del programma voglio che i componenti del PC siano delle piccole stelle che dopo alcuni giri
leggeri e delicati tra loro vanno a formare la stella di polaris». Prende il posto dell'apertura cinematografica del 22/12 (logo che si apre, ripresa
della rete), che aveva chiesto di cambiare; le trenta versioni guardate prima di scegliere sono in `superpowers/specs/2026-12-22-video-apertura/`.

**Cosa fa** (`core/src/ui/apertura/`):
- `regia.ts`: il copione, solo conti. Nove componenti, come le stelle di quella di Polaris: processore, memoria, disco, scheda video, scheda di rete,
  schermo, scheda madre, porte USB, alimentazione. Uno ogni mezzo secondo si accendono in fondo al cielo e scendono. Girano a coppie, un giro in quattro
  secondi e mezzo, e tutte insieme attorno al processore, un giro in tredici. Finita l'analisi corrono sul contorno della stella e si fermano ognuno su
  una sua stella: memoria, disco, scheda video e scheda di rete alle quattro punte. Poi la stella scende al suo posto nella Panoramica. Con un'analisi
  di nove secondi dura quindici secondi, al minimo quattordici.
- `danza.ts`: il disegno. È il cielo della Panoramica (`Cielo`) prima che ci sia la stella: la sua polvere sta nelle scie dei componenti, e all'unione
  ogni granello va al suo posto. Così l'ultimo fotogramma è la pagina. La vista parte di sbieco e si alza fino a guardare la stella di fronte.
- `apertura.tsx`: quando parte, quando finisce, la misura in corso con quante ne sono finite, «Suoni», «Salta». I colori sono quelli del tema.
- `colonna.ts` e `musica.ts`: la musica, «Artemis» di Scott Buckley (CC BY 4.0), scelta da Giovanni tra trenta. Va a 120 battiti e ripete per tutto
  il brano una figura di sei note che scende (La, Sol diesis, Fa diesis, Re, Do diesis, La), un sedicesimo l'una. Il film ne usa i secondi dal 24 al 49:
  l'inizio mentre arrivano i componenti; un'onda in Re di 12 secondi che gira finché dura l'analisi e, da cupa e piano, si apre a ogni componente
  misurato; il finale, che cresce per un secondo e mezzo e fiorisce quando i componenti si uniscono.
- `core/src/ui/audio/`: tre brani e un file con trenta suoni, 1,3 MB in tutto, scritti da `scripts/musica/genera.py` a partire dal brano, che non sta
  nel repository. Crediti in `THIRD_PARTY_NOTICES.md` e nell'app, in fondo ad «Altro».
- `suoni.ts`: i suoni dell'interfaccia. Le note dell'ostinato sono rifatte come si misurano nel brano: armoniche dispari (la terza a −24 dB, la quinta a
  −37), 30 millesimi di tenuta, 60 dB di caduta in 150, le stesse due ripetizioni a tre e a quattro sedicesimi. Sotto ci sono i suoi accordi: Re maggiore
  per quello che va, il Do diesis minore con cui il brano si spegne per quello che non va. Le quattro stelle sono La, Re, Fa diesis e La.

**Regole.**
- Copre solo l'analisi dell'avvio, una volta per finestra: non quando la pagina si ricarica né quando Polaris si riapre come
  amministratore sul trasferimento. Durante l'apertura l'interfaccia sotto non riceve né clic né tastiera.
- L'unione parte solo quando l'agente ha finito davvero; un componente è tutto acceso quando sono finite le sue misure.
- Con «riduci movimento», grafica leggera o senza WebGL accelerato dalla scheda grafica si va dritti all'interfaccia: il disegno fatto dal
  processore falserebbe la misura del carico. Se i fotogrammi rallentano oltre i 50 millesimi l'apertura si chiude.
- La scelta della struttura dell'inventario si apre mentre i componenti girano, e li tiene fermi finché non si è scelto.
- La musica segue il film, non un orologio suo: se il film rallenta, aspetta o si ferma, aspetta anche lei. L'unione arriva da 1,5 a 2,25 secondi
  dopo la fine dell'analisi: il tempo dell'onda che cresce, fino all'inizio di una figura. Con la scelta della struttura
  aperta si abbassa, a finestra nascosta tace, con «Salta» sfuma. Rispetta l'interruttore dei suoni, che resta com'è all'avvio dopo.
- Nella finestra parte senza clic. I dati di WebView2 stanno in `STARNET Polaris\Finestra`: due finestre sulla stessa cartella devono avere
  gli stessi argomenti, e con la vecchia cartella Polaris non si aprirebbe se è già aperta una versione fino alla 0.13.1.
- Da amministratore WebView2 non legge quell'argomento: la musica aspetta il primo clic, e la finestra usa la cartella `Finestra amministratore`, che ha una
  scelta dei suoni sua.
- Se WebView2 non parte, Polaris lo dice e si apre nel browser.
- L'avviso «Analisi completata» non compare durante l'apertura: sarebbe coperto, e il suo segnale stonerebbe con la musica.

**Verifiche fatte.**
- `core/test/apertura.test.ts` (21 prove). I componenti si accendono uno alla volta e l'unione aspetta la fine vera dell'analisi. Con sette durate, da
  zero a 47 secondi: nessuno scatto, e alla fine ogni componente è su una stella diversa di quella di Polaris. In 40 secondi di giri nessuno va addosso
  a un altro e nessuno attraversa la finestra in meno di due secondi. Ogni nome sta accanto alla sua stella. A 1320×880, 2560×1080 e 390×844 l'ultimo
  fotogramma e la pagina hanno gli stessi puntini nello stesso posto.
- In Chromium con un agente finto (WebGL calcolato dal processore), `core/prove/cielo.cjs film`, 33 prove a 1320 e a 390 punti e nel tema chiaro:
  percorso intero, stella che arriva a meno di un punto da quella della pagina, «Salta», Esc, «Rivedi l'apertura», analisi non riuscita. Il calcolo di
  un fotogramma prende tra 0,6 e 1,3 millesimi di processore (il limite è 2).
- Musica: `core/test/colonna.test.ts` (22 prove: quale brano suona in ogni momento, tempi di `genera.py` uguali a quelli del film, eventi sui sedicesimi,
  brani attaccati al millesimo sullo stesso orologio, attesa che si apre, note in fila, ripresa dal punto giusto dopo una pausa, spegnimento a metà,
  durata vera dei file) e `sound.test.ts` (16). Sui file, montati come nel film con tre giri d'attesa: in tutte le giunte la nota giusta dell'ostinato cade
  sul suo sedicesimo; l'ostinato rifatto somiglia al vero (correlazione tra gli spettri 0,90). Volume come nella pagina d'ascolto scelta da Giovanni,
  −18 LUFS nell'app.
- Sul PC di Giovanni (22/12/2026), nella finestra vera con la scheda grafica Intel e con l'analisi vera, che prende circa nove secondi, ma con
  l'apertura di prima: circa 60 fotogrammi al secondo, attesa più lunga 50 millesimi. L'audio è attivo da subito; spento a metà film resta spento
  all'avvio dopo, che non apre nemmeno l'audio. Due finestre sulla stessa cartella con argomenti diversi: la seconda si chiude da
  sola (codice 2), come previsto; con la cartella nuova Polaris si apre anche accanto a una versione vecchia già aperta.
- Nella CI, con due finestre WebView2 vere aperte insieme, una normale e una da amministratore (`TestDueFinestreWindows`): in quella normale l'audio parte
  senza un clic, in quella da amministratore aspetta.
- L'apertura nuova sul PC di Giovanni (23/12/2026): §23.

**Difetto trovato e corretto** (23/12/2026, commit fd535d5 e a38201b). Dal commit 235e38e «Riavvia come amministratore» poteva non riaprire Polaris: le due
finestre usavano la stessa cartella con argomenti diversi, WebView2 rifiutava la seconda, e go-webview2 non riconosceva l'errore, così Polaris si
chiudeva senza dire niente. La stessa prova, con la cartella in comune, lo rifà.

**Finestra ridotta a icona** (23/12/2026). Nella CI, con una finestra vera ridotta e poi riaperta (`TestRidottaWindows`): prima 66 fotogrammi al secondo; ridotta,
la pagina sa di non vedersi e non ne disegna nessuno; riaperta, ricomincia, larga come prima. Quindi cielo, musica, Wi-Fi in diretta e sensori si fermano. Il
Monitor invece deve continuare, e non lo faceva: in una pagina che non si vede Chromium, dopo cinque minuti, lascia passare i timer una volta al minuto. Corretto
nel commit c8d7e25: il battito del Monitor sta in un Worker, che non rallenta. Provato con l'agente vero in una scheda nascosta di Chromium, con i cinque minuti
accorciati a dieci secondi: prima una misura al minuto, ora una al secondo per tutti i 110 secondi della prova. Nella finestra vera su un PC: §23.

**Trovato, da decidere con Giovanni.** Nella finestra `localStorage` riparte vuoto a ogni avvio, perché cambia la porta: non restano il
tema, la grafica leggera, le guide lette, le spunte del piano e la mappa del Wi-Fi, che la guida dà per salvati sul PC. Corretto solo per i
suoni, che servivano alla musica. *Giovanni ha detto di sì, e il 25/12/2026 è stato corretto per tutto: §24.*

**Da provare.** Un PC lento o vecchio, e uno schermo ad alta frequenza. La musica è misurata, non ascoltata: come suona lo dice Giovanni.

## 21. Interfaccia nuova: la stella ferma e una costellazione per pagina

**Perché.** Giovanni ha chiesto un'interfaccia futuristica con un disegno unico, che ricordi una stella o una costellazione, e ha approvato l'anteprima
il 22/12/2026. Progetto e piano in `superpowers/` (`2026-12-22-disegno-unico`); quello che nell'anteprima non c'era è segnato «[scelta di Claude]».

**Cosa è nuovo** (`core/src/ui/cielo/`):
- La stella STARNET resta ferma e ogni pagina è una costellazione di quattro stelle, una per risposta. Il giudizio si legge dalla forma: quattro punte
  sottili, tonda, gonfia, spenta. Toccando una stella ci si vola dentro: valore, disegno di quello che misura, scala con le soglie, passo del piano.
- Tutte le schede di prima ci sono ancora, sotto la stella a cui appartengono, senza riquadri, ombre né esagoni. I percorsi scritti nelle guide e
  nei programmi («Computer > Disco > Cosa occupa spazio») si controllano contro l'elenco vero.
- Piano, Monitor, Guida, Inventario tecnico e Trasferimento dati hanno la loro costellazione. Il Monitor misura quattro linee invece di due: router,
  primo nodo dell'operatore, DNS in uso, un sito.
- La striscia del tempo: `windows/internal/storico` tiene in `%LOCALAPPDATA%\STARNET Polaris\storico.json` i giudizi delle analisi di quel PC, al massimo
  400 e di solito 60 giorni. Solo giudizi, numeri con la loro unità e una lista chiusa di parole: ogni altro valore l'agente non lo scrive, e le pagine
  che non sono dell'analisi le rifiuta.
- Tolti barra laterale, barra in alto, fondale, schermata di caricamento e la dipendenza `@radix-ui/colors`.

**Regole.**
- Niente è inventato: quello che non si è misurato resta spento, con il motivo. Quello che si vede nella scena c'è anche scritto di fianco.
- Il cielo non si disegna quando non si vede. Con la grafica leggera, il movimento ridotto e durante i test di processore, disco e memoria resta fermo
  e si ridisegna solo quando cambia qualcosa. Senza WebGL 2, o se la scheda grafica si perde e non torna, le righe prendono tutto il posto.
- Lo stato di una stella è il peggiore dei giudizi del motore: l'interfaccia non ne dà di suoi.

**Verifiche fatte** il 23/12/2026.
- Prove automatiche: 62 file e 1159 prove dell'interfaccia e del motore; `go vet` nelle quattro varianti; `go test -race ./...`, 41 pacchetti, nessuna
  prova saltata; licenze identiche (30 componenti).
- Pagina vera in Chromium con un agente finto (`core/prove/cielo.cjs`), scheda grafica simulata: 324 prove in tredici finestre da 360×640 a 1920×1000, cinque
  delle quali basse (nomi che non si coprono, non escono e non finiscono sul numero, stelle che si toccano), 198 dei gesti, 37 del film d'apertura, 75 dei casi
  rari (senza WebGL, scheda grafica persa, test del PC, stampa, due schermi diversi), e tutte le schede aperte in tre finestre e due temi, 48 per misura:
  niente che esce di lato, contrasto WCAG 2.1 AA, bersagli per il dito.
- Quella delle schede ha trovato un errore della pulizia, corretto: due colori del grafico delle reti tolti perché sembravano senza uso.
- Voce delle videoguide: due frasi registrate di nuovo perché parlavano della finestra vecchia. Su 147 registrazioni, tono e volume nella norma per 146; quella
  fuori c'era già. Nessuno le ha ascoltate.
- CI verde su Linux e su Windows Server fino al commit 978d683, l'ultimo di questa parte.

**Revisione indipendente** (23/12/2026). Due revisori che non avevano scritto il codice: uno su dati, giudizi e privacy, uno su scena, apertura e
accessibilità. Corretti, ognuno con una prova che prima falliva:
- *Parole che dicevano il falso.* Un consiglio raccontato come un guasto; un disco caldo o consumato chiamato «sta per rompersi»; SNMPv3 con cifratura
  vecchia detto senza password; «questo PC non è collegato al Wi-Fi» quando Windows negava la lettura o la scheda Wi-Fi non c'è; stelle spente senza il motivo.
- *Piano, Monitor, Trasferimento.* Il piano conta come cose da sistemare solo i guasti, e «Fatto» vale fino all'analisi dopo; il Monitor non chiama guasto
  un agente che non risponde; i file che la copia o il ritorno mettono da parte si leggono accanto al risultato.
- *Striscia del tempo.* Con l'orologio del PC sbagliato la storia non si cancella più; la striscia finisce sempre con l'analisi a schermo.
- *Finestre basse e testo ingrandito* (sotto i 1000 pixel di larghezza e i 640 di altezza): il cielo appiccicato in alto non lasciava posto per leggere.
  Ora scorre via con la pagina. Nelle finestre larghe ma basse i nomi delle stelle non finiscono più sulla striscia e il menu ci sta tutto.
- *Senza WebGL* le parole finivano sulle schede. *Scheda grafica persa e ritrovata*: la scena si pulisce e riparte; dopo otto secondi restano le parole.
- *Test del PC*: il cielo continuava a muoversi mentre si misurava; ora sta fermo, e poi riparte.
- *Tastiera*: il fuoco non si perde più chiudendo una stella, scegliendo dal menu a scomparsa o rivedendo l'apertura; «Altro» si chiude passando oltre col Tab.
- *Trasferimento*: «Avvia la copia» non finisce più sotto le barre in fondo. *Luce rossa*: la stampa esce coi suoi colori.
- *Disegno dello switch*: accendeva sempre la quarta di otto porte; ora la fila non ha porte da contare.
- *Ricerca nella guida* (trovato rifacendo le prove): scrivendo subito dopo aver aperto la ricerca, a volte i risultati non comparivano. Il passaggio animato
  da un pannello all'altro restava a metà; ora il pannello nuovo prende subito il posto del vecchio.
- I difetti minori lasciati sono nel registro del piano e nel rapporto a Giovanni.

**Nella finestra vera** (23/12/2026). La CI apre Polaris con WebView2 su Windows Server, cambia pagina con i tasti da `2` a `0` e fotografa le dieci pagine che
hanno un tasto (tutte tranne Inventario tecnico e Trasferimento dati), con i dati veri di quella macchina: si aprono e si leggono. Guardandole sono uscite
scritte sbagliate, che nelle dimostrazioni non si vedevano; sono corrette, con una prova che prima falliva:
- di un disco a 72 °C la stella diceva «Attenzione 100 %», che è la vita rimasta: ora dice i gradi, e di un disco consumato «vita 8 %»;
- un router che ignora i ping va bene, ma accanto alla stella sana si leggeva «nessuna risposta»: ora «ignora i ping»;
- una parola di stato da sola sembrava quella di tutta la stella, come «Protezione: assente» quando manca solo la protezione dei comandi di gestione, o «Dati e
  accessi: attivo» per l'accesso automatico: accanto alla stella non si scrive più, e dentro la stella si legge per intero;
- nei primi dieci secondi il Monitor diceva insieme «Tutto risponde come al solito» e «Sto imparando come va di solito»: ora dice solo «Tutto risponde».

**Nella finestra vera su un PC**: §23.

**Da provare.** Un telefono vero; un PC lento; lo storico dopo più giorni d'uso; un lettore di schermo; una stampa vera.

## 22. Il Wi-Fi in diretta

**Perché.** Il 21/12/2026 Giovanni ha chiesto un'analisi del Wi-Fi «con spiegazione live dei valori», e il 22/12 ha scelto «Sensore e pagina»: prima la
pagina con la scheda del PC, poi il sensore ESP32-C5, che ordina lui. Progetto (`2026-12-22-wifi-in-diretta-design.md`, non ancora letto da Giovanni) e
piano (`2026-12-23-wifi-in-diretta.md`) in `superpowers/`. Il sensore non c'è ancora: i valori che solo lui misura sono scritti «Non misurato».

**Cosa è nuovo.**
- `windows/internal/diretta`: una lettura al secondo della scheda, cinque ping al secondo dalla scheda al router, i contatori degli invii ripetuti, le disconnessioni
  segnalate da Windows, una ricerca delle reti al minuto. Solo dati grezzi. Quattro chiamate nuove sotto `/api/wifi/diretta`.
- `core/src/engine/diretta.ts`: dalle letture ai valori, alle quattro risposte e a una frase. Non entra in `engine.js`: il rapporto non cambia.
- La costellazione dell'antenna si muove con i valori: bande, perle, attesa in ambra; dentro il Segnale la scia del PC e il secondo access point, dentro
  la Velocità le risposte perse. La striscia del tempo tiene cinque minuti. Comandi «In diretta» e «Cerca le reti».
- Guida «Il Wi-Fi in diretta» e metrica «Invii ripetuti»: la guida nomina ogni valore della pagina, e una prova lo controlla.

**Regole.**
- Le letture stanno solo in memoria: mai nello Scan, in `/api/scan`, nei rapporti, in `storico.json` o in `localStorage`. Una prova nel browser guarda che
  dopo un minuto di letture non sia rimasto niente.
- Un'analisi, un test del PC, il test di Internet, una stanza e l'inventario fermano la lettura quando partono; finiti quelli, la pagina la riaccende.
- La colpa si dà solo a quello che si è misurato. «Va tutto bene» esce solo se nessun valore è da guardare e se router, reti qui attorno e protezione sono
  misurati davvero; se no «Quello che si misura va bene», con quello che manca. Provato anche con letture a caso.
- Le parole non ballano: una novità deve reggere due letture, e vicino a un gradino del segnale si migliora solo dopo dieci. Il lettore di schermo sente la
  frase quando cambia argomento, non a ogni secondo.
- Polaris non trasmette niente di suo: la ricerca delle reti è quella di Windows. Niente frame costruiti, niente traffico degli altri.

**Verifiche fatte** il 23/12/2026.
- Prove automatiche: 65 file e 1311 prove dell'interfaccia e del motore; `go vet` nelle quattro varianti; `go test -race ./...`, 42 pacchetti, nessuna prova
  saltata. La lettura si prova con una radio finta: PC scollegato all'avvio, cambio di access point, cadute lunghe e corte, ricerca in corso, contatori
  che non ci sono, nessuno che guarda, un'ora passata.
- 96 guasti messi apposta nel codice nuovo, uno alla volta, e altri 67 nelle correzioni della revisione: le prove li hanno visti tutti. Quelli che
  all'inizio sfuggivano hanno una prova in più.
- Pagina vera in Chromium con un agente finto: 51 prove della diretta, e quelle del disegno unico rifatte anche con le letture accese (350 in tredici
  finestre, 204 dei gesti, 75 dei casi rari, 52 per misura con tutte le schede aperte).
- Costo: una lettura al secondo costa alla pagina da 2 a 5 millesimi di secondo; un fotogramma della scena viva quanto quello della scena ferma.

**Trovato lanciando nella CI tutte le prove native**, e non più un elenco di cartelle (commit 03de093 e 87a3115). Un ping al PC stesso risultava di 0 ms:
su Windows l'orologio di Go va avanti a scatti, di mezzo millisecondo sulla macchina della CI e, secondo la documentazione, fino a 15,6 su un PC a riposo. Un
ping di 2 ms poteva risultare di 15,6 qui, nel Monitor e nell'analisi. Ora ping, connessioni TCP, DNS e HTTPS si misurano con il contatore di Windows, che va
avanti di un decimo di milionesimo di secondo alla volta. Sul PC di Giovanni quello di Go va a scatti di 0,52 ms.

**Revisione indipendente.** Un revisore che non aveva scritto il codice ha trovato 25 difetti: 3 critici, 12 importanti, 10 minori. Sono corretti tutti, con una
prova che prima falliva; fanno eccezione tre: i testi della guida, la nota che torna a suonare quando il secondo scelto esce dai cinque minuti, e i ping dalla
scheda giusta, che senza Windows non si possono provare (la prova gira solo nella CI). Poi le prove scritte dal revisore sono state rifatte sul codice corretto.
I tre critici: dopo una pausa il router spento poteva restare sotto un «Va tutto bene»; lo stesso «Va tutto bene» con il PC collegato a una rete che non gli
dava un router; la colpa di una caduta presa dal segnale di adesso invece che da quello di allora. Tra gli altri:
- i ping partivano dalla scheda scelta da Windows: con cavo e Wi-Fi insieme si misurava il cavo. Lo stesso difetto c'era in «Misura qui», ed è corretto;
- gli altri access point della propria rete sullo stesso canale non si contavano, e il canale occupato accusava sempre i vicini;
- «Misura qui» premuto mentre la scheda cercava le reti partiva subito, con i tempi falsati: ora aspetta, come l'analisi e il test di Internet;
- con due finestre aperte, o se Windows non rispondeva più, la pagina restava «in diretta» sull'ultimo numero;
- chi usa la tastiera perdeva il posto premendo «Cerca le reti», e il lettore di schermo rileggeva la striscia a ogni secondo.

Un limite noto resta: `adviseChannels`, che sceglie il canale da consigliare, non guarda gli access point della propria rete. Se sono loro ad affollare il canale
il consiglio parla di loro, non di un numero.

**Da provare.** Tutto quello che dipende da una scheda vera: il PC di Giovanni era scollegato dal Wi-Fi e con la posizione spenta. Cioè: se il driver tiene
i contatori degli invii, se durante un cambio di access point Windows segnala una disconnessione, l'icona della posizione, il confronto con
`netsh wlan show interfaces`, una passeggiata con il segnale che cala, un access point che dichiara l'occupazione, i ping con cavo e Wi-Fi collegati insieme, la
velocità che la scheda dice a riposo. Nella finestra vera, sul PC di Giovanni, si è vista solo la pagina con il permesso di posizione spento: lo dice e offre il
comando per accenderlo. Le prove native, lì come nella CI, dicono solo che il ping parte dall'indirizzo chiesto e che il router e l'indirizzo di una scheda si
leggono giusti.

## 23. Prova sul PC di Giovanni e memoria data a Windows

Il 23/12/2026 Polaris è stato provato sul PC di Giovanni: Windows 11 in italiano, WebView2 159, scheda grafica Intel, schermo a 60 Hz, tema chiaro, utente senza
privilegi elevati, rete via cavo a 2,5 Gbit/s, posizione spenta e Wi-Fi scollegato. La finestra vera era guidata dal protocollo degli strumenti di sviluppo.

**Che cosa si è visto.**
- Apertura, misurata tre volte: quindici secondi a 60 fotogrammi al secondo, 99 su 100 entro 17 millesimi, l'attesa più lunga tra 50 e 83. Trenta foto, dalla prima
  stella alla Panoramica: i componenti arrivano, girano, si uniscono e la stella va al suo posto. L'audio parte da solo su due canali.
- Le dodici pagine, con i dati veri di quel PC, a 60 fotogrammi al secondo, nessun fotogramma oltre i 18 millesimi. La pagina intera, non solo il disegno, usa da 1,2
  a 2,6 millesimi di processore per fotogramma; il massimo è in Computer. Si apre ogni stella di ogni pagina, sempre a 60; quelle dell'Inventario aspettano la
  scelta della struttura, e lo dicono. Nessun errore nella pagina.
- Il Monitor ridotto a icona per quasi sette minuti: 60 misure in ogni minuto, mai più di un secondo senza, e riaperto riprende da dov'era.
- Tutte le prove native, 57 con quella nuova; ne resta saltata una, `TestDueFinestreWindows`, che vuole l'amministratore. L'orologio di Go lì va a scatti di 0,52 ms.

**Difetti trovati e corretti**, ognuno con una prova che prima falliva.
- *Finestra vuota* (commit 2c39891). Alla prima apertura la finestra è rimasta bianca. go-webview2 passa a Windows il percorso dei dati e non lo tiene: se intanto Go
  libera la memoria, e l'analisi parte proprio mentre la finestra si apre, al posto del percorso arriva un pezzo dell'analisi. La finestra resta vuota, o Polaris si
  chiude da solo. Ora, finché la finestra non c'è, Go non libera memoria: costa al massimo 72 MB, quanta ne chiede in tutto un'analisi di quel PC. Con la memoria
  sotto pressione (`TestMemoriaWindows`), senza la correzione 7 aperture su 7 non riescono; con la correzione riescono tutte. **La versione pubblicata, la 0.13.1,
  ha questo difetto**: chi lo incontra chiude Polaris e lo riapre. Ce l'ha anche l'ultima versione di go-webview2.
- *Risposte di Windows perse* (commit c61383f). Le funzioni Wi-Fi si chiamavano con una funzione nostra a cui mancava `//go:uintptrescapes`: quando Go sposta lo stack
  durante la chiamata, Windows scrive dov'era prima. `TestCallWindows` ci passa da 500 profondità: prima ne perdeva 5, ora nessuna. Sistemati anche i dati del ping.
- *Servizi in avvio automatico*. Windows riempie un buffer con indirizzi che puntano al buffer stesso; se lo stack si sposta tra la lettura del programma e quella
  dell'account, il secondo indirizzo è vecchio. Quando capita l'account è sbagliato, o Polaris si chiude a metà analisi. È raro, ma con la pulizia della memoria sempre
  in moto e la memoria restituita resa illeggibile (`GOGC=1 GODEBUG=efence=1`) l'analisi vera cadeva lì 8 volte su 8, in meno di un secondo. Corretto, ne
  riescono 8 su 8, e le letture del solo account sono 920.000 senza un errore (`TestServizioStackWindows`). C'era nelle versioni di sviluppo dal 17/11/2026, non
  nella 0.13.1. La CI ora rifà l'analisi in quelle condizioni a ogni commit.
- *Pagina Wi-Fi con la posizione spenta* (commit 8da0b41 e seguenti): scriveva sette volte le stesse istruzioni di otto righe. Ora stanno per intero una volta sola,
  sotto la frase se la finestra è alta, se no nella stella che si apre; altrove c'è «Manca il permesso di posizione», con il comando «Accendi la posizione…», che apre le
  impostazioni di Windows. Lo stesso per la prima analisi in cui Windows chiede il permesso e nessuno risponde. Le quattro risposte restano in vista a tutte le misure
  provate, da 1027×552 a 1320×880, con la posizione spenta prima o dopo l'analisi. Nelle finestre strette, con una stella aperta, le istruzioni sono anche sotto la
  frase: lì la pagina si sposta sulla stella, che deve bastare da sola.
- *«Misura qui» senza fine*. Una funzione Wi-Fi di Windows può non tornare per minuti: visto due volte, la prima volta che si leggeva il Wi-Fi, forse perché Windows
  stava chiedendo il permesso per la posizione. L'analisi e la diretta avevano già un tempo massimo; «Misura qui» e `polaris-cli wifi-survey` no. Ora finiscono lo stesso
  e dicono perché (`TestProtetta`, `TestSurveyBloccata`).
- *Monitor dove i ping sono bloccati*: ogni misura lasciava aperto un handle, 3.600 l'ora per ogni punto misurato, fino alla chiusura di Polaris.
- In Rete locale, sotto «Visti da poco: 20» c'era di nuovo «20».

**Revisione indipendente**, in tre giri, di chi non aveva scritto il codice.
- Il primo, sulle prime tre correzioni: sulla finestra nessun difetto, sul resto cinque, tutti confermati e corretti (i servizi, il Monitor, `wifi-survey` e due sui testi
  della posizione). Un dubbio provato e tolto: anche la versione di WebView2 si legge con lo stesso modo di go-webview2, ma in 68.000 letture sotto pressione non si è
  perso niente.
- Il secondo, su quelle cinque: sei difetti, due nati dalle correzioni stesse. Corretti tutti: le istruzioni in alto toglievano il posto alle quattro risposte; riaccesa la
  posizione, «Misura qui» faceva una misura di venti secondi e poi la buttava, perché l'analisi non aveva la rete a cui unirla (ora la pagina non la offre e la scheda lo dice
  prima); con una stella aperta non si leggeva che la diretta si era fermata; senza WebGL le istruzioni erano scritte due volte; un doppio punto nel giudizio; gli errori di
  `wifi-survey` in inglese. Rifatte sul codice corretto anche le prove scritte dal revisore. Nel resto dell'agente (53 file che chiamano Windows) nessun altro indirizzo a
  rischio.
- Il terzo, sull'ultima correzione: tre difetti, due nati da lì. Corretti: la regola che nelle finestre basse toglie i testi lunghi valeva per ogni pagina, e nascondeva
  il motivo di un caricamento su MEGA che si è fermato (ora vale solo per il Wi-Fi, e chi si ferma porta il motivo anche nella sua stella); con un'analisi fatta a posizione
  spenta, una diretta fermata da altro chiedeva di nuovo la posizione; «Misura qui» su un PC via cavo non diceva di collegarlo al Wi-Fi.
- Un limite del passo nuovo della CI: rende illeggibili gli stack restituiti e gli oggetti grandi, non quelli piccoli.

**Da provare.** Il Wi-Fi in diretta con la scheda collegata e la posizione accesa (§22): Giovanni l'ha rimandato. «Riavvia come amministratore» con la domanda di Windows. Un PC
lento, o con lo schermo ad alta frequenza. La musica è misurata, non ascoltata.

## 24. Le scelte restano da un avvio all'altro

**Che cosa è cambiato** (25/12/2026, commit 0ec12fa). La finestra prendeva una porta a caso, e `localStorage` è diviso per porta. Ora usa sempre la 28737 (28738 da
amministratore, che ha anche una cartella di dati sua). Se è occupata ne prende una libera: quella volta la pagina parte senza le scelte salvate e quelle nuove si
perdono. Restano tema, grafica leggera, guide lette, spunte dei passi, mappa del Wi-Fi, cronologia dei test, autovalutazione, destinazioni e servizi salvati. La spunta
«Fatto» di un'azione vale fino all'analisi dopo, come prima.

Quello che riguarda una rete, ora che resta, non deve seguire il portatile del tecnico da un cliente all'altro: destinazioni, servizi, spunte dei passi e, fuori da un
dominio, autovalutazione si salvano per MAC del router. Senza MAC vale l'indirizzo, e due reti con lo stesso indirizzo si confondono. L'avviso «Il MAC del router è cambiato»
dice che dopo un'altra rete è normale: con il cavo Polaris non sa distinguere un cliente nuovo da un router sostituito.

**Provato nella finestra vera, sul PC di Giovanni** (Windows 11, WebView2 159, utente senza privilegi elevati). Quattro aperture di fila:
- tema scuro e un passo spuntato, e la finestra chiusa subito dopo: alla riapertura, un istante dopo, la porta è la stessa, il tema è scuro già al primo disegno e il passo è spuntato;
- spunta tolta e tema chiaro, e Polaris fermato di colpo, come fa «Riavvia come amministratore»: alla riapertura c'erano anche queste;
- rimesso tutto com'era.

Con due finestre insieme la seconda si apre lo stesso, su un'altra porta. Prove automatiche: la porta chiesta, quella occupata, `serve` che dice che è occupata, la pagina con
`no-cache` (dopo un aggiornamento non deve comparire quella di prima) e le chiavi per rete; prima della correzione fallivano.

**Revisione di ChatGPT e Gemini**, chiesta da Giovanni, sul solo testo della modifica. Accolti: le spunte e l'autovalutazione che sarebbero passate da un cliente all'altro, e il MAC
vuoto. Smentiti dalla prova: le scelte perse chiudendo subito, e la porta ancora occupata riaprendo subito. Lasciati com'erano, perché rari e senza danni: due utenti di Windows con
Polaris aperto insieme e una porta che Windows tiene per sé (quella volta si parte senza le scelte salvate); la vecchia scheda di un browser, dove manca WebView2, che torna a parlare con
Polaris; le liste salvate con `serve`, che si cercano sotto un nome nuovo.

**Da provare.** La mappa del Wi-Fi (quel PC è via cavo: usa la stessa memoria) e la finestra da amministratore.

**Trovati da ChatGPT leggendo il codice**: quattro difetti dell'«Avvio automatico» e dell'«Inventario», corretti lo stesso giorno (§25).

## 25. Avvio automatico: tutti i programmi di una voce. Inventario: i nomi non salvati

**Che cosa è cambiato** (25/12/2026, commit f91cef5 e seguenti). I quattro difetti del §24, che Giovanni ha chiesto di correggere; ognuno ha una prova che prima falliva.
- *Attività pianificate con più azioni.* Se ne mostrava e se ne giudicava una sola. Ora c'è una riga per ogni programma che non è di Windows; nel giudizio l'attività si conta una volta.
- *Comandi `cmd` che avviano più programmi* (`cmd /c A & B`), nelle chiavi Run, nei servizi e nelle attività. Si guardava solo il primo, e se era di Windows la voce spariva
  dall'elenco. Ora si guardano tutti, anche fra parentesi e dopo `start`, `call`, `if` e `for`, con le virgolette lette come fa `cmd`.
- *Shell, Userinit, BootExecute e AppInit sostituiti con un file che non esiste.* Finivano tra i file mancanti, e la scheda dei dirottamenti diceva che erano quelli di Windows. Ora
  sono dirottamenti, e si legge che il file non c'è.
- *«Cambia struttura»* cancellava senza avvisare i nomi scritti nella tabella e non ancora salvati. Ora finché ce ne sono è spento, e accanto c'è scritto che cosa fare.

Il giudizio su una voce dice anche di quale file parla. Un programma scritto con il percorso ma senza estensione non risulta più mancante.

**Provato.**
- `TestCmdWindows` fa eseguire al vero `cmd` ventitré righe con virgolette, separatori, parentesi e deviazioni diverse, e controlla che Polaris legga proprio i programmi che partono. Riuscita sul
  PC di Giovanni; la CI la rifà a ogni commit. Un milione e mezzo di righe a caso, senza un arresto.
- Sul PC di Giovanni l'analisi di prima e quella di adesso elencano le stesse voci, nessuna in più.
- «Cambia struttura» nella finestra vera, sul PC di Giovanni, con una copia di Polaris e un inventario di prova: spento con un nome cambiato e non salvato, acceso di nuovo dopo
  «Annulla le modifiche» e dopo «Salva le modifiche», e nella tabella c'è il nome giusto. L'inventario di prova è stato tolto.
- Gli altri tre casi, con dati finti, nella pagina vera in Chromium.

**Revisione di ChatGPT e Gemini** sul codice pubblicato. Accolti: il programma senza estensione; le parentesi seguite da una deviazione, come in `(A & B) > log.txt`; `pause >nul` contato come
comando da guardare. Smentito dalla prova: un arresto con le virgolette vuote.

**Da provare.** Un'attività di Windows vera con più programmi non di Windows: sul PC di Giovanni non ce ne sono, e Polaris non ne crea.

## 26. Versione 0.14.0

Il codice di processi, avvio automatico e requisiti di Windows 11 c'era dal 17/11/2026; con questa versione si pubblicano anche l'inventario tecnico, il trasferimento
dati, l'interfaccia nuova con l'apertura e il Wi-Fi in diretta. Che cosa si è provato di ognuno sta nelle sezioni da 19 a 25 e nella 27.

**Undici casi rari dell'avvio automatico** (commit 6bf51a7), trovati il 25/12 da tre controlli indipendenti sul lavoro del §25, che ne aveva causati sette:
- un file mancante non fa più dire che la voce «si può togliere» se la stessa voce avvia anche un altro programma; il giudizio dice quale file manca;
- una voce con più programmi si conta una volta sola anche per WMI, Winlogon, IFEO e firme, nel giudizio e nella scheda;
- un programma aggiunto a Shell o Userinit che non esiste non fa più dire che manca quello di Windows, e non si propone di analizzare un file che non c'è;
- nei comandi `cmd`: `%ComSpec%`, `start` con le opzioni prima del titolo e con `/D`, `cd\cartella`, un file fra virgolette con qualunque estensione o senza;
- nelle attività che girano con un altro account un programma con il percorso completo si verifica anche se gli argomenti contengono una variabile, o se accanto ce n'è uno
  senza percorso. Prima un file di SYSTEM senza firma poteva restare senza giudizio.

Ogni caso ha una prova che prima falliva; le righe nuove di `cmd` le esegue anche il vero `cmd` (`TestCmdWindows`).

Rivedendo queste correzioni, ChatGPT e Gemini hanno trovato tutti e due gli stessi due difetti nuovi, corretti prima di pubblicare: `cmd /c "C:\Windows\System32\rundll32 x.dll,Main"` si
leggeva come il nome di un file che manca, e x.dll restava fuori (ora cmd e Polaris guardano tutti e due se il file c'è); in una voce dirottata con il primo file mancante e il secondo presente
non si proponeva più l'analisi con l'antivirus. Scartato: il titolo di `start` da solo preso per un programma, che era così anche prima.

Due controllori di Claude hanno confrontato prima e dopo con voci finte, milioni di righe a caso e un `cmd` simulato, e hanno trovato altri nove casi rari, tutti nati dalle undici
correzioni e tutti corretti con una prova che prima falliva:
- nell'agente: un'attività con virgolette e spazi in più intorno al programma (`" " "cmd.exe" " "`) avrebbe chiuso Polaris; `start C:\"Program Files"\...` con le virgolette in mezzo e
  `start "titolo" /opzione` davano un file che non c'entra; di `cmd /c "C:\nssm\nssm start Servizio"` mancante si diceva mancante l'intera frase; `cmd /c "...\backup.bat - collegamento.lnk"` si
  fermava a `backup.bat`. Adesso fra due sole virgolette Polaris segue la regola di `cmd`: se quel file c'è è quello, se no è un comando (controllato con il vero `cmd`);
- nel motore: un'attesa (`timeout /t 30 & a.exe`) passava per un altro programma; con più voci orfane, una sola faceva dire «non toglierla» di tutte; le attività di due utenti Entra ID, che
  hanno lo stesso nome mascherato, erano contate come una; la scheda contava i programmi e il giudizio le voci.

**Date del supporto di Windows** (25/12/2026). Il giudizio sul sistema operativo usava ancora la vecchia fine degli aggiornamenti estesi (ESU) di Windows 10 per i privati, 13/10/2026:
un PC con Windows 10 Home iscritto e aggiornato risultava «critico». Nel 2026 Microsoft li ha allungati al 12/10/2027, e ci si iscrive ancora. Rilette quel giorno tutte le date sulle pagine
ufficiali (ciclo di vita di Windows 11 Home/Pro ed Enterprise/Education, «release information», fine del supporto ed ESU di Windows 10): le altre erano giuste, mancavano le versioni 26H1 e
26H2. Corretti giudizio, scala, guida e spiegazione dei requisiti. ChatGPT e Gemini hanno confermato le date e trovato che un Windows 10 più vecchio della 22H2, che nel programma non può
entrare, sarebbe sceso da «critico» ad «attenzione»: adesso è «critico» per tutte le edizioni, LTSC a parte. In tutto sette prove che prima fallivano.

**La penna.** L'inventario sta in `Inventario`, accanto a `Polaris.exe`. Letto il codice del launcher della penna: aggiornando Polaris sposta nella versione nuova ogni file e cartella
che il pacchetto non contiene, quindi anche questa. Provato lì con un rapporto salvato accanto a Polaris, non con una cartella `Inventario`.

**Da provare.** La copia su una penna vera e MEGA con un account vero; il Wi-Fi in diretta con la scheda collegata e la posizione accesa; «Riavvia come amministratore» con la domanda di
Windows; un'attività vera con più programmi non di Windows; l'ascolto di musica e suoni.

## 27. Inventario più comodo (25/12/2026)

**Che cosa è cambiato.** Serve a non perdere lavoro durante il giro dal cliente, un PC dopo l'altro con Polaris sulla penna.
- *I PC salvati oggi.* Sopra la tabella si sceglie fra «Tutti» e «Salvati oggi», dal più recente. Quanti sono lo dicono anche la stella «PC salvati» e la barra in fondo alle altre pagine.
  «Salva le modifiche» salva tutte le righe cambiate, e se qualcuna in quella vista non si vede c'è scritto accanto.
- *Due postazioni con lo stesso nome.* Polaris confrontava solo il nome del computer e il numero di serie. Ora avvisa nel dialogo di salvataggio, nella tabella, nella stella e nella frase
  in cima, e guarda anche i nomi cambiati e non ancora salvati; maiuscole e spazi in più non contano. È un avviso: si può salvare lo stesso, e per il PC stesso non scatta.
- *Nomi non salvati.* La pagina dice all'agente solo se ce ne sono (`PUT /api/inventario/sospesi`: sì o no, mai quali), e Polaris lo chiede prima di chiudersi. Finché ce ne sono il «sì» si
  ripete ogni due secondi [revisione, 25/12: il progetto diceva «solo quando cambia»], perché un'altra scheda del browser, appena aperta, dice di no. Se si chiude o si ricarica la scheda di
  un browser lo chiede il browser. «Riavvia come amministratore» e «Riapri con l'utente di Windows», che chiudono Polaris senza domande, restano spenti finché i nomi non sono salvati o
  annullati.

**Un difetto che c'era già.** Con la prima schermata alta fra 781 e 805 punti le quattro risposte del Piano non ci stavano tutte. Con il conto dei PC la barra va su due righe nelle pagine
larghe da circa 1200 a 1320 punti (misurato con «Studio di prova»): passa da 63 a 97 punti, e la prima schermata si abbassa di 34. In una pagina di 1320×880 scende da 817 a 783, e cade
proprio lì: ora le quattro risposte ci stanno, e le righe piccole sotto i titoli a quella misura non si vedono più. La finestra di partenza non ci cade: 1320×880 è la sua misura con i
bordi, e la pagina è circa 1304×841, dove la prima schermata scende da 778 a 744. Nelle pagine larghe da 1000 a 1280 punti, con la prima schermata alta da 786 a 846, qualche risposta si
legge ancora scorrendo, come prima.

**Provato.**
- Prove automatiche: 65 file e 1356 prove dell'interfaccia e del motore, 30 nuove, viste fallire prima del codice; `go vet` nelle quattro varianti; `go test ./...`, 43 pacchetti; `-race` su
  server, inventario e finestra. `TestDomandaChiusura` controlla le frasi, `TestChiusuraConUnLavoro` che la domanda arrivi alla finestra e al browser di riserva, `TestRipiego` che con nomi
  da salvare il browser di riserva non riapra la pagina.
- La pagina vera in Chromium con un agente finto (`core/prove/cielo.cjs casi`): 30 controlli nuovi sul giro dal cliente. La domanda del browser quando si ricarica con un nome non salvato, e
  nessuna domanda quando non c'è niente da perdere; un'altra scheda aperta, e la scheda chiusa; il campo che resta fermo mentre l'avviso va e viene, nella tabella e nel dialogo, a 1280×800,
  1024×700 e 390×844. Le altre prove di `cielo.cjs` restano a posto: 350 misure, 116 casi, 156 fogli, 204 gesti, 129 della diretta.
- La stessa pagina con il server vero in Go, su Linux e con PC inventati: due con lo stesso nome, uno cambiato dalla tabella e scritto nel suo file, l'agente che sente «sì» e «no» al momento
  giusto. Con `nomi.json` rovinato, i nomi dell'OK restano nella tabella e si scrivono quando il file torna a posto.
- Foto a 1280×800 e a 390×844 nei due temi, guardate una per una.
- La finestra vera sul PC di Giovanni (Windows 11, 25/12/2026), con una copia di Polaris in una cartella di prova poi tolta: con un nome scritto e non salvato la X fa comparire una
  domanda sola; «Sì» torna a Polaris e il nome è ancora nel campo, «No» chiude subito; con «Annulla» al posto del salvataggio Polaris si chiude senza domande. Provato anche riaprendo
  Polaris con la struttura già scelta: il dialogo di salvataggio si apre da solo e vale lo stesso.

**Revisione di un'altra IA (ChatGPT) sul codice inviato: 11 osservazioni, 3 accolte e corrette**, ognuna con una prova vista fallire.
- Se la risposta dell'agente si perdeva, la pagina credeva di non averglielo detto: dopo «Annulla» l'agente poteva restare convinto che ci fossero nomi da salvare.
- Con «Sì, sostituiscilo», i nomi già cambiati nella tabella per il PC vecchio sparivano senza avviso. Ora il dialogo parte da quelli, anche quando aggiorna un PC già salvato.
- Dopo l'OK del dialogo, un nome di prima poteva ricomparire nella tabella come modifica da salvare, e coprire quello nuovo.
- Le altre: due schede del browser aperte insieme (poi corretto, qui sotto), la mezzanotte durante il giro, una rilettura che si corregge da sola in due secondi, casi solo supposti.

**Revisione di due aiutanti indipendenti sul codice inviato: 9 difetti, tutti corretti**, quelli del programma ognuno con una prova vista fallire.
- Senza WebView2, con «Sì: torno a Polaris, così li salvi» si apriva una scheda nuova del browser, senza i nomi, e al secondo OK Polaris si chiudeva senza chiedere. Ora con nomi da salvare la
  pagina non si riapre: il messaggio dice di tornare alla scheda già aperta.
- Chiusa la scheda del browser, Polaris credeva che ci fossero ancora nomi da salvare e lo chiedeva a vuoto.
- Se l'OK del dialogo salvava il PC ma non riusciva a scrivere i nomi, quelli appena scritti sparivano. Ora restano nella tabella, note comprese, da salvare.
- Mentre si scriveva un nome che diventava doppio, o smetteva di esserlo, l'avviso spostava il campo fino a 90 punti nella tabella e a 36 nel dialogo: il clic dopo poteva finire sul nome di
  un altro PC. Ora nella tabella la pagina scorre con l'avviso, e il dialogo tiene fermo il bordo alto: senza avvisi sta un po' sopra il centro.
- In «Salvati oggi» il riepilogo diceva «cambiane una» anche se quelle postazioni lì non c'erano: ora aggiunge che si trovano in «Tutti».
- Due PC clonati, con lo stesso nome anche come computer, risultavano con lo stesso nome di se stessi: ora la nota dice «un altro PC», con la stanza se c'è.
- Una prova del giro dal cliente cadeva a caso, per colpa dell'agente finto; e il paragrafo sulla barra, qui sopra, diceva il contrario.

**Da provare.**
- La stessa domanda da amministratore (porta 28738) e su un PC con Windows 10.
- Le correzioni dei due aiutanti nella finestra vera, e il messaggio nuovo su un PC senza WebView2: qui sono provati solo in Chromium e con `TestRipiego`, su Linux.
- Con Polaris aperto in più schede del browser vale l'ultima che ha parlato, e chi ha dei nomi lo ripete ogni due secondi. Ma Chrome ed Edge rallentano una scheda nascosta da più di cinque
  minuti a un giro al minuto (documentazione di Chrome, non provato), e una messa a dormire non parla più: aperta un'altra scheda, Polaris può chiudersi senza chiedere niente.
- Da decidere con Giovanni: con un conto più corto («3 oggi» al posto di «3 PC salvati oggi») la barra resterebbe su una riga nella finestra di partenza. Il testo lungo è quello del progetto
  approvato, e resta.
- «Salvati oggi» si fida dell'orologio di ogni PC: uno con la data sbagliata resta fuori dal conto.

## 28. L'app per Android (25/12/2026)

**Che cosa c'è.** La stessa Polaris in un file APK, per Android 10 e successivi a 64 bit: analisi della rete, ricerca degli apparecchi, diagramma, Wi-Fi in diretta, segnale stanza per
stanza, velocità, piano d'azione e tutta la guida. Come è fatta e quali limiti mette Android: `ANDROID.md`.

**Mai provata su un telefono.** Tutto quello che segue è stato fatto su Linux e in CI. La prima prova vera è di Giovanni, nell'ordine scritto in `ANDROID.md`.

**Provato.**
- Prove automatiche: 73 file e 1455 prove dell'interfaccia e del motore; `go vet` nelle cinque varianti e `go test -race ./...`, 45 pacchetti; 119 del guscio in Robolectric, con le
  classi di Android 10, 13 e 16 e l'agente vero.
- *La pagina, il server e l'agente insieme in una casa finta*: spazi di rete di Linux con un router, un operatore, otto apparecchi che rispondono al ping e due che tacciono, e un guscio
  finto che parla come quello vero. Un telefono di 390×844 in Chromium fa il giro intero: apertura, analisi (4 secondi), nove pagine, ricerca su 254 indirizzi (10 secondi, trovati tutti
  e undici gli apparecchi, telefono compreso), diagramma nella pagina e a tutto schermo, Wi-Fi in diretta, una stanza, un rapporto salvato, guida, permesso negato, solo dati mobili,
  Monitor senza Wi-Fi. Nessuna chiamata a parti del solo PC, nessun errore nella pagina.
- *Lo stesso giro con il programma per ARM che sta nell'APK*, avviato dal caricatore vero di Android (`linker64`, dal codice pubblico di Android) in un emulatore di processore
  (`qemu-user`): stessi esiti. Le sue chiamate di sistema, registrate una per una, sono tutte fra quelle che Android 10, 12, 15 e 16 permettono alle app. Restano fuori il kernel di un
  telefono, SELinux e la scheda Wi-Fi vera.
- La pagina con dati dimostrativi a 360×740, 390×844, 412×915 e 740×360 (`core/prove/cielo.cjs telefono`): 116 controlli per ogni schermo, tutti a posto.
- L'APK si costruisce due volte uguale, byte per byte, e si costruisce anche su GitHub: il lavoro «APK Android (prova)» rifà lì anche le prove del guscio con l'agente vero.

**Revisione indipendente** di ognuna delle quattro parti, fatta da chi non le aveva scritte: 55 segnalazioni (7 sull'agente, 10 sul guscio, 22 sulle pagine, 16 sui testi), alcune
doppie. Le più gravi, tutte corrette con una prova vista fallire prima:
- su una rete aperta, senza il permesso di posizione, l'app diceva «Va tutto bene»: quello che non aveva letto contava come buono;
- la porta cambiava a ogni avvio, e con lei sparivano preferenze e stanze misurate;
- se il Wi-Fi cadeva durante l'analisi, il resto si misurava dai dati mobili senza dirlo; con la scheda vietata da Android lo facevano anche il Monitor e il test di velocità;
- un solo ping perso su venti diventava «1 problema critico» nella rete del cliente;
- con il telefono senza rete il piano cominciava con «riavvia il router»;
- senza permesso, le stanze misurate da un cliente finivano nel rapporto del cliente dopo;
- nel diagramma compariva un access point che non esiste, dato per certo;
- se il motore cadeva l'app ripartiva senza dirlo, e nei dettagli da copiare mancava la causa.

Restano com'erano, con il motivo:
- *un motore che si blocca senza cadere*: mai visto succedere, e controllarlo di continuo costerebbe batteria. Se succede, la pagina dice che Polaris non risponde;
- *la pagina di accesso di alberghi e bar*, se i siti di prova non rispondono affatto: si riconosce solo quando qualcuno risponde al posto loro;
- *sul PC*: l'ora dell'analisi nel documento stampabile è quella di Greenwich (sul telefono è corretta), e nel CSV un nome che comincia con `=` diventa una formula di Excel. Ci sono da
  prima: li decide Giovanni.

**Pareri di altre IA**: ChatGPT sul ping dal telefono, Gemini sulle misure del Wi-Fi e sugli articoli nuovi della guida, qwen sulle frasi che su un telefono sono sbagliate, libero sui
nomi di apparecchi fatti per rompere la pagina. Quello che è stato accolto è stato prima provato o ritrovato in una fonte.

**Da provare su un telefono vero.** Prima di tutto se si apre; poi analisi e ricerca degli apparecchi, le stesse con il Wi-Fi senza Internet e i dati mobili accesi, il Wi-Fi in diretta
camminando, l'installazione su un Samsung con il «Blocco automatico». Non provati in nessun modo: la WebView vera, il tasto e il gesto indietro di Android, la tastiera, la batteria, le
regole SELinux dei produttori, M-Lab dall'app, una VPN vera, una rete con solo IPv6.

## 29. La Guida nuova (26/12/2026)

**Che cosa c'è.** La pagina che Giovanni ha scelto fra le proposte del 25/12: le quattro stelle sono quattro strade già in ordine, con dentro gli articoli, quelli letti e il prossimo;
sotto, tutti i capitoli lungo la Via Lattea, un puntino per articolo; in cima, una ricerca che capisce le domande scritte con parole proprie. La stessa pagina è sul PC e sul telefono.
Con la pagina è arrivato il capitolo «Le basi dell'informatica» (undici articoli; da dove viene ogni frase: `guida-fonti/basi.md`).

**La ricerca**, provata con cinquanta domande scritte da chi non la conosceva e mai usate per costruirla: l'articolo giusto è il primo 40 volte su 50 ed è fra i primi tre 48 volte.
Con la ricerca di prima erano 10 e 11. Un altro aiutante ne ha scritte 118 sue, almeno una per articolo: primo 64 volte su 100, fra i primi tre 87. Tiene conto dei finali delle parole, degli errori di battitura e dei modi di dire («il PC è lento», «lo schermo è blu»). Quello che si scrive
resta nella pagina: non si salva e non esce.

**Provato.**
- Prove automatiche: 75 file e 1587 prove dell'interfaccia e del motore.
- La pagina vera in Chromium (`core/prove/cielo.cjs`), con il dito e con la tastiera: 104 controlli sulla Guida, a schermo di PC e di telefono; 350 misure di testi e stelle a dieci
  grandezze di finestra; 264 gesti, 156 fogli, 116 casi strani e il giro del telefono a 360 e 390 punti (119 l'uno).
- La finestra vera di Polaris sul PC di Giovanni (WebView2): pagina e quattro strade a 60 immagini al secondo, nessun guaio.
- Il tempo della prima lettera scritta: da 197 a 5 millesimi di secondo, e da 1.077 a 39 con un processore sei volte più lento. Le parole da cercare si preparano un po' alla volta.

**Revisione indipendente**: tre revisori che non avevano scritto la pagina, più ChatGPT sul codice. ChatGPT ha trovato 8 difetti, i revisori altri 26; tutti riprodotti, tutti corretti.
Altri due hanno provato a rompere solo la ricerca e solo il disegno della strada: ne sono usciti ritocchi e prove nuove. I difetti più importanti:
- tornando indietro da un articolo la strada si chiudeva e il punto della pagina si perdeva;
- diceva «Strada finita» arrivando all'ultimo articolo anche con altri ancora da leggere;
- un valore rovinato nella memoria del browser lasciava l'app vuota a ogni avvio, e non solo nella Guida;
- con le frecce, sulle schede Guide, Glossario e Misure si cambiava una volta sola;
- cambiando domanda l'elenco delle risposte restava a metà, e Esc su una risposta usciva dalla Guida;
- il pulsante «Copia» dei comandi non si vedeva più da quando c'è il disegno nuovo, in 20 articoli; rimesso, copriva la fine della didascalia: visto nel video, corretto;
- con i colori ad alto contrasto di Windows le parole trovate sparivano.

Restano com'erano, con il motivo: con il telefono girato il nome lungo di una stella in fila può coprire l'inizio della strada, perché più in basso non c'è posto; la ricerca non sa
che cosa vuol dire una lettera da sola («disco C»), né le sigle che la Guida non spiega.

**Non provato**: la pagina su un telefono vero, con un lettore di schermo vero e con i temi a contrasto elevato di un Windows vero. I nomi dei menu nel capitolo nuovo vengono dalla
documentazione di Microsoft: vanno riletti su un Windows in italiano.

## 30. L'app per lo schermo Waveshare (26/12/2026)

**Che cosa c'è.** Un programma a parte per la scheda ESP32-C5-Touch-LCD-3.5, con le cinque proposte scelte da Giovanni: la stella, l'orbita, la scia del passo, l'arco dei canali e le
stanze. Si tiene in mano, si cammina e dice come arriva il Wi-Fi e perché. Ascolta soltanto. Com'è fatta e come si carica: `WAVESHARE.md`.

**La scheda non c'è ancora** (arriva verso il 27 gennaio): tutto quello che segue è provato con un'aria inventata, che manda però trame 802.11 vere alle stesse funzioni che sulla scheda
leggono la radio.

**Provato.**
- Il nucleo, con gcc e i controlli sulla memoria (AddressSanitizer e UBSan): otto gruppi, circa 201.000 controlli. Fra questi: un dito che tocca a caso per migliaia di immagini senza che un testo ne copra
  mai un altro, 200.000 trame rovinate apposta, ore e settimane di accensione, e il passaggio da un access point all'altro mentre si cammina.
- Le soglie, le parole e le regole sui canali confrontate con quelle di Polaris (`core/test/waveshare.test.ts`): 29 prove; in più 160.000 casi presi a caso, nessuna differenza con `wifi.ts`.
- 146 guasti messi apposta nel codice della radio e del suono: 142 visti dalle prove, uno coperto con una prova nuova, gli altri tre non cambiano niente che si veda o si senta.
- La pagina da toccare, in Chromium: 60 controlli con dito, mouse e tastiera, a 390, 400, 700 e 1920 punti di larghezza, con il movimento ridotto, con il suono che parte solo dopo un tocco e senza
  nessuna richiesta di rete. Tiene 20 immagini al secondo anche con un processore sei volte più lento.
- Il programma per la scheda: compilato con l'ESP-IDF 5.5.4, e due costruzioni da zero danno lo stesso file. Su un processore RISC-V simulato (QEMU, ESP32-C3) disegna gli stessi punti di gcc, anche
  con 96 access point intorno. Costa da 6,5 a 8,4 milioni di istruzioni per immagine: la stima è di 39-46 millesimi di secondo sul chip vero, dentro i 50 che servono per 20 immagini al secondo.
- Nel programma non c'è nessuna funzione che trasmette (`solo_ascolto.sh`).

**Revisione indipendente.** Un revisore che non aveva scritto l'app, più la squadra di IA (ChatGPT sulla radio, Gemini sulle frasi, gemma, qwen e il modello libero sulle parole difficili).
Ha trovato difetti veri, corretti ognuno con una prova che prima falliva. I più gravi: un doppio tocco su «Le stanze» cancellava una stanza misurata; con sei access point della stessa rete si restava
26 secondi su quello lontano (ora da uno a tre); dopo 2 ore e 20 sulla stessa pagina lo schermo si svuotava. Poi dieci medi e dieci piccoli. Fra i medi: un access point che cambia canale si ritrova in 8
secondi (erano 21); oltre i 96 access point che stanno in memoria si lascia il più debole e non il più vecchio, se no un canale pieno sembrava libero; un canale coperto da una rete larga non si dice più
libero; la scia e la stella chiamano sospette le stesse disconnessioni; una stanza dove la rete si sente per meno di metà del tempo non nasce, e la pagina lo dice. Le frasi che dicevano più di quello che
si misura sono state riscritte. Le altre proposte della squadra (il riassunto delle stanze da portare via, le stanze di due reti insieme) sono idee per dopo.

**Non provato**: tutto quello che dipende dalla scheda. Colori e verso dello schermo, precisione del dito, reti a 5 GHz e canali radar, valore vero del rumore, annunci persi per davvero,
immagini al secondo, calore, durata della batteria, suono dell'altoparlante. L'elenco delle prime cose da controllare è in `WAVESHARE.md`.

## 31. Schermo Waveshare: le spiegazioni e la musica dell'accensione (26/12/2026)

**Che cosa c'è.** Due richieste di Giovanni dopo la prima consegna (§30): «una breve spiegazione di ogni cosa» e «all'avvio voglio che si senta la musica di Artemis».
- In alto a destra, nelle sette pagine che misurano qualcosa, c'è un «?». Apre una schermata sola: che cos'è, come si legge, che cosa fare. Per segnale, canale e rumore c'è la scala dei giudizi, la stessa
  tabella che il programma usa per giudicare, con «adesso» accanto a quello di quel momento.
- All'accensione suona il pezzo di «Artemis» in cui su Polaris nasce la stella: undici secondi, a un canale e 16 kHz, sulla scheda e nella pagina di prova. L'accordo fiorisce quando la stella è intera. Un tocco
  salta l'apertura e la musica sfuma in un secondo.

**Provato.**
- Il nucleo, con gli stessi otto gruppi: circa 304.700 controlli. Le sette spiegazioni si aprono e si chiudono lasciando la pagina com'era; nessuna scritta ne copre un'altra e nessuna arriva sopra «Torna»; la radio intanto
  ascolta come prima e «Ascolta» continua a suonare. Le tre scale sono provate con 101 valori ciascuna: «adesso» compare una volta sola, accanto al giudizio giusto, e mai se il valore non è misurato.
- La musica: i campioni che escono sono quelli della tabella, una volta sola; il primo tocco la sfuma senza scatti; insieme alle note di «Ascolta» non satura mai. Il livello è vicino a quello delle note.
- La pagina di prova, in Chromium: 68 controlli. Da spenta non disegna e non suona; si accende con un tocco, con il mouse o da tastiera, e la musica parte; finita la musica l'altoparlante si spegne.
- Il programma per la scheda: compilato con l'ESP-IDF 5.5.4, 1,70 MB (erano 1,33) sui 4 che ha a disposizione. Sul processore simulato (QEMU) disegna gli stessi punti di gcc; la spiegazione più lunga costa
  9,6 milioni di istruzioni, circa 19 immagini al secondo: lì non si muove quasi niente.

**Revisione indipendente.** Quattro revisori (i fatti, le parole, il codice della scheda, l'app e la pagina), ognuno seguito da un altro che provava a smentirlo. La squadra di IA del PC non è stata
sentita: il PC di Giovanni non era collegato. Ventiquattro segnalazioni, qualcuna doppia: una smentita, le altre corrette; i difetti di funzionamento hanno ognuno una prova che prima falliva. Quasi
tutte erano nelle frasi, che dicevano più del vero o non si capivano: gli annunci si perdono anche solo per la distanza, la PMF non ferma gli ordini falsi ma li fa ignorare, un microonde disturba solo
i 2,4 GHz, i puntini corallo contano anche gli ordini delle reti vicine. Nel programma: «il punto debole», chiesto nel disegno, non compariva mai, perché con il nome della stanza davanti non ci stava
(ora è nella riga sotto); tenendo il dito sul «?» delle stanze partiva una misura; aprire la spiegazione spegneva «Ascolta».

**Non provato**: la musica dall'altoparlante della scheda. Volume, disturbi e quanto resta delle note basse: un terzo della musica sta sotto i 250 Hz, e un altoparlante così piccolo le rende poco.

## 32. Controllo virus (26/12/2026)

Dal 27/12 prima aggiorna Defender, e dice quando riconosce meno minacce: §34.

**Che cosa c'è.** Giovanni aveva chiesto se nell'app per il PC si poteva mettere un antivirus (25/12). Polaris non ne ha uno suo: fa guardare a Microsoft Defender una penna, un disco o una cartella
(Router e sicurezza > Difese), e la copia di un PC vecchio prima del ritorno (Trasferimento dati > Ritorno sul PC nuovo, passo «Controlla»). Dice che cosa ha trovato, in quale file e che cosa vuol dire.
- Non tocca i file: usa sempre `-DisableRemediation`. Un file con una minaccia resta nella copia: l'anteprima e il ritorno lo lasciano fuori, e il rapporto del ritorno lo elenca.
- I percorsi stanno solo in memoria e li vede solo la pagina con la chiave: mai nell'analisi, nei rapporti di diagnostica, nella striscia del tempo o nel browser.

**Un difetto che c'era già.** Una scansione di Defender che non riusciva a partire (uscita 2, con «hr = 0x…») risultava finita con «nessuna nuova minaccia», anche quella rapida e quella completa. Adesso è
un errore, con il motivo. E la guida diceva che con un altro antivirus Defender passa in modalità passiva: su un PC che non è di un'azienda di solito si spegne.

**Provato.**
- Defender vero su GitHub (Windows Server 2025), a ogni invio: il file di prova EICAR, innocuo, si trova sia da solo, con un nome pieno di caratteri speciali, sia dentro uno zip; i nomi sono quelli giusti e i file
  restano dov'erano. Interrotto dopo sei secondi il controllo della cartella di Windows, Defender smette subito: circa 2 secondi di lavoro durante, quasi zero nei secondi dopo. Una cartella che non c'è e una di rete si
  rifiutano, con il motivo.
- Defender vero sul PC di Giovanni (Windows 11, senza essere amministratore), nella finestra vera di Polaris: la cartella scelta con la finestra di Windows, pulita; il controllo di `C:\Windows`, che continua
  mentre si guarda un'altra pagina; il disco intero, che parte e lavora; tutti e due si interrompono in circa un decimo di secondo; una copia di prova controllata prima del ritorno. Nessun ritorno è partito, e nessun percorso è finito nel browser o nel rapporto.
- Una minaccia finta sul PC di Giovanni (27/12, con il suo sì), nella finestra vera: il file EICAR dentro uno zip si trova in una cartella e dentro una copia di prova, che lo lascia fuori dal
  ritorno («Restano nella copia»). Defender non ne ha tenuto traccia nel suo storico, e i due zip sono stati tolti.
- La finestra di Windows per scegliere (`TestScegliCartellaWindows`), con Polaris davanti e con un altro programma davanti: si annulla, si scrive una cartella con caratteri speciali e si preme «Controlla».
- La pagina in Chromium con un agente finto (`core/prove/cielo.cjs virus`): 34 controlli a 1280×800 e 390×844. Quattordici prove automatiche della scheda, e quelle del server e del piano del ritorno.

**Due difetti trovati provando sul PC.** La scelta della cartella fermava la finestra che aveva davanti, anche di un altro programma: succede quando la pagina è nel browser. Se Polaris si chiudeva a scelta aperta,
quella finestra restava bloccata. È successo durante una prova alla finestra di ChatGPT, che è stata sbloccata. Adesso la scelta ferma solo Polaris; con un altro programma davanti sta sopra a tutto senza bloccarlo.
Il secondo: cambiando pagina durante un controllo e tornando indietro, i pulsanti dei dischi non c'erano più, finché il controllo non finiva.

**Squadra di IA.** ChatGPT ha letto il codice inviato: cinque osservazioni, tutte fondate.
- Corrette: da un'altra finestra il ritorno poteva partire a controllo in corso (ora l'agente lo rifiuta); con due finestre l'esito di un controllo poteva comparire sotto il percorso di un altro; «Interrompi» non
  valeva mentre si ritrovano i nomi con caratteri speciali; la pagina prometteva di guardare dentro tutti gli archivi, e quelli con una password non si possono aprire.
- Non corretta: chiusa e riaperta Polaris, i file trovati prima si dimenticano. Adesso la pagina dice di ripetere il controllo.

Gemma ha letto le frasi della pagina: tre osservazioni, due accolte. Qwen la guida: un consiglio, scartato, perché la guida propone già di far pulire a Defender. Gemini e il modello libero non
sono stati sentiti.

**Non provato.**
- Un virus vero: solo il file di prova EICAR, che è innocuo.
- Una penna vera, una penna tolta a metà controllo, un disco intero fino alla fine.
- Un PC con un altro antivirus, uno con Windows 10, e Polaris da amministratore.

## 33. App Android: la pagina «Telefono» (27/12/2026)

**Che cosa c'è.** Giovanni aveva chiesto di analizzare anche il telefono: spazio, batteria, prestazioni (25/12). La pagina nuova ha quattro stelle, i valori letti e i pulsanti che aprono le Impostazioni
giuste. Che cosa legge e con che soglie: `docs/ANDROID.md`.
- Nessun permesso nuovo. I dati stanno nell'analisi (`scan.phone`), senza numeri di serie e senza l'elenco delle app.
- Quello che Android non dice a una app normale non diventa «bene»: quanto è consumata la batteria e quanto occupa ogni app sono scritti come non detti. Per la batteria c'è una stima della carica piena.
- Nella Panoramica del telefono le punte sono Internet, Wi-Fi, Rete e Telefono: il router sta con la rete. Sul PC non cambia niente, ma il rapporto di un telefono aperto lì ha «Telefono» al posto di «Computer».

**Provato, tutto senza un telefono vero.**
- Il guscio in Robolectric su tre versioni di Android (10, 13 e la più recente): 125 prove, con i dati della salute interi e a metà, e i pulsanti che aprono sette pagine diverse delle Impostazioni.
- L'agente: risposta intera, risposta a metà, guscio che non risponde entro 10 secondi, telefono senza rete.
- I giudizi: sano, malato in tutto, così così, al freddo, con il caricatore sbagliato, con la batteria guasta, che non dice niente. Le scale disegnate nella pagina coincidono con le soglie del motore.
- La pagina in Chromium con un guscio finto, a 360×740, 390×844, 412×915 e 740×360, nei due temi (`core/prove/cielo.cjs telefono`): niente esce dallo schermo, contrasti WCAG 2.1 AA, bersagli da 44 pixel, i
  quattro pulsanti chiamano la pagina giusta. E il rapporto di un telefono aperto sul PC, con le dita e con i tasti (`cielo.cjs gesti`).
- Da un capo all'altro: l'agente vero, compilato per Linux, con un guscio finto che gli risponde e la pagina vera sopra. Dalla risposta del guscio alle quattro stelle i dati combaciano, anche con il telefono
  senza nessuna rete: la rete risulta non misurata, il telefono sì.

**Fonti.** Le costanti e i limiti vengono dalla documentazione di Android; i 45 e i 60 °C della batteria da [Xiaomi](https://www.mi.com/ph/support/faq/details/KA-07107/); i nomi dei menu dalle pagine di aiuto
italiane di Google ([spazio](https://support.google.com/android/answer/7431795?hl=it), [aggiornamenti](https://support.google.com/android/answer/7680439?hl=it),
[blocco](https://support.google.com/android/answer/9079129?hl=it)) e di Samsung.

**Squadra di IA.** ChatGPT ha letto il codice inviato: cinque osservazioni.
- Accolte quattro: una parte delle correzioni di sicurezza arriva da Google Play, e la frase era troppo netta; la memoria che dà Android è «disponibile», non «libera»; «cicli di carica» al posto di «ricariche
  complete»; un arrotondamento che vicino alla soglia cambiava il giudizio sullo spazio.
- Scartata una: chi installa Polaris nel profilo di lavoro vede il blocco di quel profilo, non del telefono.

Gemma ha letto le frasi: tre osservazioni, tutte accolte. Qwen l'articolo della guida: tre, una accolta (cavo e caricatore prima della batteria). Gemini e il modello libero non sono stati sentiti.

**Un difetto che c'era già, corretto il 27/12.** Con il telefono di traverso, nella Guida, il tasto indietro svuotava la ricerca ma la pagina restava più in basso. Le cause erano due:
- di traverso il cielo scorre via con la pagina, e svuotando la ricerca ci si portava all'inizio del testo che gli sta sotto;
- chiuso un articolo, la pagina torna dov'era due fotogrammi dopo: un secondo colpo più svelto svuotava la ricerca, e quel ritorno in ritardo la riportava giù. Adesso lo annulla.

Chi invece cancella la domanda con la tastiera continua a vedere il campo in cui scrive. Provato con `cielo.cjs telefono`, a 740×360 e 390×844.

**Non provato.**
- Un telefono vero: i numeri vanno confrontati con quelli delle Impostazioni, e ogni marca può non dare un dato o dare una pagina diversa.
- La stima della carica piena su una batteria consumata davvero.
- Un telefono che scotta, uno quasi pieno, uno con la memoria bassa: solo dati inventati.

## 34. Defender al massimo (27/12/2026)

**Che cosa c'è.** Prima di ogni «Controllo virus» Polaris fa aggiornare Microsoft Defender, poi dice se riconosce meno minacce: manca Internet, il servizio cloud non risponde, la protezione cloud è spenta, le firme
sono vecchie o non si aggiornano, c'è un altro antivirus. Lo dice già mentre controlla e poi accanto al risultato, che con un avviso non ha più la stella buona. Il controllo si fa sempre: gli avvisi non lo fermano.
- L'aggiornamento ha 5 minuti; senza Internet 30 secondi, perché le firme possono arrivare solo da un server della rete. Se Windows sta già aggiornando Defender, Polaris aspetta.
- Il servizio cloud «risponde» solo con un certificato di Microsoft. «Manca Internet» solo se non si apre nemmeno una connessione: negli altri casi dubbi (proxy automatico, proxy con la password, data del PC sbagliata) dice «non so».
- L'età delle firme si legge dopo l'aggiornamento. Se non sono di oggi si dice di quanti giorni sono, e se Windows non lo dice, che non si sa.
- Polaris non accende la protezione cloud e non cambia impostazioni: dice dove si accende.

**Provato.**
- Defender vero su GitHub (Windows Server 2025), a ogni invio: preparazione in 1,5 secondi con le firme già a posto, in 36 quando ce n'erano di nuove da scaricare. Lì la protezione cloud è spenta, e Polaris lo legge.
- Tre prove dure, sulla stessa macchina usa e getta: con le firme di Defender **tolte** l'aggiornamento dura 26 secondi e il file di prova EICAR si trova; con Defender **già occupato** in una scansione rapida il controllo si fa
  lo stesso, in 2 secondi; con la rete **chiusa dal firewall** Polaris dice che manca Internet, controlla con le firme che ci sono e trova il file di prova, in 5 secondi.
- Defender vero su un PC con Windows 11, senza essere amministratore, anche nella finestra vera di Polaris: preparazione in 3-5 secondi, protezione cloud accesa letta giusta, una cartella, `C:\Windows`, il disco intero e una copia;
  «Interrompi» risponde in un decimo di secondo, e ferma anche l'aggiornamento.
- La pagina in Chromium con un agente finto (`core/prove/cielo.cjs virus`): 54 controlli a 1280×800 e 390×844. Le prove automatiche dell'agente coprono i tempi, un aggiornamento già in corso, il firewall che risponde con
  un certificato suo, il proxy che non fa passare, gli errori di Defender scritti in minuscolo.

**Tre revisori indipendenti e la squadra di IA.** I revisori (agente, pagina, verità delle frasi) hanno riletto il primo e il secondo invio, ChatGPT il primo; altri tre hanno provato a smentirli. Quello che hanno trovato è stato corretto:
- «Manca Internet» compariva anche dietro un proxy con la password o con la data del PC sbagliata, e fermava l'aggiornamento dopo 30 secondi;
- con un altro antivirus la pagina diceva «protezione cloud accesa», anche se in modalità passiva Defender non la usa;
- un firewall che risponde al posto di Microsoft contava come servizio raggiunto;
- firme vecchie prese da un server dell'azienda risultavano «aggiornate»;
- un aggiornamento fallito per un file suo diceva «il percorso non c'è più», come se mancasse la penna;
- finito il controllo, la scheda Antivirus mostrava ancora le firme di prima;
- questi documenti dicevano che niente esce dal PC: con la protezione cloud accesa Defender può mandare a Microsoft informazioni sui file sospetti.

Gemma non ha risposto in dieci minuti. Gemini, qwen e il modello libero non sono stati sentiti.

**Un difetto che c'era già** (§32). Su Windows 11 Defender scrive i suoi errori in minuscolo, e Polaris li spiegava solo in maiuscolo: con un altro antivirus usciva una riga tecnica in inglese. Adesso li spiega.

**Non provato.**
- Un altro antivirus vero e Defender in modalità passiva, un proxy o un firewall aziendale veri, un server degli aggiornamenti dell'azienda, la data del PC sbagliata: solo prove simulate.
- Un proxy scritto solo nelle impostazioni dell'utente, o trovato da solo in rete: Polaris può vedere una cosa e Defender un'altra.
- Windows 10, e una linea lenta con molti aggiornamenti da scaricare.
- Quante minacce in più si riconoscono: i laboratori indipendenti misurano una differenza fra Defender con e senza Internet, Polaris no.

## 35. Disegni di «Router e sicurezza» (27/12/2026)

**Che cosa c'è.** In cima a ognuna delle nove sezioni della pagina c'è un disegno animato, fatto con i dati dell'analisi: il router tra Internet e la rete, le porte che rispondono, gli apparecchi UPnP, il firewall, l'antivirus,
il controllo virus, un anno di Windows Update, i requisiti di Windows 11, la chiave delle protezioni. Sono i primi nove dei 44 disegni mostrati a Giovanni il 27/12/2026. Sotto ogni disegno una riga dice come si legge; chi usa
un lettore di schermo sente le stesse cose a parole.
- I colori e le stelle sono i giudizi del motore, gli stessi della scheda sotto. Una cosa non letta è un anello punteggiato, mai una stella buona.
- Rispetto alle anteprime: «la tua rete» al posto di «casa tua»; il pannello del router non cifrato è «da sapere», come lo giudica il motore; con più apparecchi UPnP c'è un elenco, e chi si annuncia due volte conta una; i mesi di
  cui Windows non tiene memoria sono sbiaditi.
- Il codice è in `core/src/ui/disegni/`: `tela.ts` gli attrezzi, `disegno.tsx` il componente, `router.tsx` i nove disegni di questa pagina.

**Dati sbagliati, visti grazie ai disegni e corretti.**
- La cronologia di Windows Update si riempiva delle firme di Defender, che arrivano più volte al giorno: sul PC di prova cento voci coprivano tre settimane. Ora si leggono cento voci senza contarle.
- Un tentativo fallito che Windows dà per installato risultava «ancora da installare».
- L'aggiornamento mensile dell'app Sicurezza di Windows (KB5007651) contava come un aggiornamento di Windows.
- Il router prendeva marca e modello dal primo apparecchio che si annunciava con UPnP, anche se era una TV: nella sua scheda quando lui non si annunciava, e nel giudizio sulle porte aperte da soli. Adesso conta solo chi apre le
  porte o risponde dal suo indirizzo.
- Il riavvio in sospeso per Windows Update nella scheda era sempre «da sapere»: il motore lo giudica «da sistemare», e adesso la scheda lo segue.

**Un revisore indipendente** ha confrontato i disegni con il motore. Quello che ha trovato è stato corretto, ognuno con la sua prova in `core/test/disegni.test.ts`:
- Windows Update diceva «Aggiornato» anche senza nessun aggiornamento riuscito, e non diceva se il servizio era spento;
- l'antivirus spento era ambra dove il motore dice grave, una minaccia ancora aperta non si vedeva, e delle due scansioni non contava la più recente;
- nei requisiti di Windows 11 il verdetto di Windows Update usciva come «manca: verdetto», e un elenco lungo era tagliato;
- con il firewall letto dal registro la riga diceva «nessuna rete è in uso», che non si sapeva;
- «BitLocker non presente» usciva come «non letta»; con due indirizzi sulla stessa scheda di rete «la tua rete» poteva essere quella sbagliata; la sola porta 8080 bastava per dire che il pannello del router non è cifrato.

**Provato.**
- Sedici prove dei disegni (`core/test/disegni.test.ts`) con i dati dimostrativi di casa e clinica, il PC di un tecnico, uno dove tutto è strano, uno dove non si è letto quasi niente e un telefono: che cosa dicono, che le parole
  stiano dentro il disegno senza toccarsi, che non compaiano nomi di file, percorsi o minacce, che i giudizi siano quelli del motore.
- La pagina vera in Chromium: le prove di `core/prove/cielo.cjs` su misure, fogli, casi, gesti, controllo virus e telefono simulato, tutte a posto.
- Nella finestra vera, su un PC con Windows 11: i nove disegni con i dati di quel PC, 60 immagini al secondo e meno di un millesimo di secondo di processore per immagine. L'analisi non è più lenta di prima.
- Un disegno che non si vede non lavora e non tiene memoria; con il movimento ridotto o con la grafica leggera resta fermo.

**Non provato.**
- Un telefono vero: lì compaiono solo i primi tre disegni, gli altri leggono Windows.
- Un PC con anni di aggiornamenti: per trovare cento voci senza le firme se ne chiedono a Windows fino a mille, e l'attesa massima resta 40 secondi per tutta la lettura.
- Un altro antivirus vero, Defender in modalità passiva, il firewall letto dal registro e Windows 10: solo dati simulati.
- Un lettore di schermo: le parole sono controllate, non ascoltate. La squadra di IA non è stata sentita.
