# Analisi dei cavi di rete RJ45 con Polaris: comprare un tester o costruirlo

**Superata in parte il 26/12/2026** da `../2026-12-26-tester-cavi-design.md`: circuito, resistenze, pezzi e prezzi giusti sono là.

Ricerca del 25/12/2026. Pagine, prezzi e datasheet letti quel giorno, salvo dove è scritto altro.
Nessuna prova su hardware: solo letture, ricerche e una simulazione al calcolatore.

Certezza di ogni dato: **[P]** letto sulla fonte primaria (produttore, datasheet, documentazione ufficiale);
**[S]** fonte secondaria (negozio visto solo in ricerca, forum, blog); **[?]** supposizione o progetto mio, da provare.

---

## 1. Conclusioni

1. **Si può fare in tutti e due i modi.** Per lavorare subito conviene il **Pockethernet 2**; il tester costruito da noi con la
   Waveshare già ordinata è possibile, costa meno, ma va progettato, saldato e provato.
2. **Un solo tester fra quelli visti ha un formato dei risultati pubblico e aperto: il Pockethernet 2.** Ogni rapporto si salva in PDF, CSV
   e JSON, e lo schema del JSON è pubblicato con licenza MIT. In Polaris basta un lettore di quel file: poco lavoro, nessun Bluetooth da
   programmare. Costa 249 € più 11,90 € di spedizione: **260,90 € con partita IVA europea** (inversione contabile), **circa 318,30 € da privato**.
3. **Mappa dei fili costruita da noi: sì, con circa 45 € di pezzi** oltre alla Waveshare. Il terminale all'altro capo è una stella di otto
   resistenze diverse. Nella simulazione, con resistenze all'1 %, tutti i 20.000 cavi provati sono stati letti giusti; al 5 % no.
4. **Le coppie divise non si vedono con la sola continuità**, né con LED né con resistenze: i fili arrivano tutti al posto giusto. Servono la
   diafonia o la capacità fra i fili.
5. **Comandare un PHY con due soli piedini (MDC e MDIO), senza la parte dati, è possibile** secondo i datasheet Microchip, TI e Marvell, e un
   progetto aperto lo fa già con un ESP32. Servono però alimentazioni giuste, un clock a 25 MHz, il reset, le resistenze di configurazione e
   trasformatore con RJ45.
6. **La via più semplice per la distanza dal guasto con la Waveshare non è MDC/MDIO: è un modulo SPI con il Microchip LAN9250** (scheda
   ETH 3 Click, circa 49-71 €). Ha la stessa TDR del LAN8742A, si collega con quattro fili e non chiede saldature sul chip. Limiti: due coppie
   per volta ed errore tipico da 5 a 13 metri se non si conosce il tipo di cavo.
7. **Quattro coppie insieme** chiedono un PHY gigabit (KSZ9031, DP83867, ADIN1300) e quindi una scheda disegnata da noi, oppure un apparecchio
   già fatto: router MikroTik o switch gestito, che Polaris può interrogare in rete.
8. **Nessun tester fatto in casa certifica un cavo.** Categoria 6, diafonia, perdita di inserzione e di ritorno chiedono strumenti di misura
   tarati. Va scritto nel programma.
9. **Senza hardware nuovo si può fare molto:** leggere da qualunque switch gestito la velocità di ogni porta e gli errori FCS (oggi Polaris non
   li legge). Una porta gigabit ferma a 100 Mb/s, o con errori che crescono, indica il cavo sospetto. È sola lettura.
10. **Avviare la prova del cavo su uno switch è una scrittura** e può far cadere il collegamento: contrasta con la regola «sola lettura» di
    Polaris. Serve una decisione di STARNET, con una conferma esplicita ogni volta.
11. **Windows non ha un'API pubblica per la prova del cavo.** Solo Intel offre un comando PowerShell suo, su alcune schede.
12. **Il PoE va messo in conto nel progetto, non solo nelle avvertenze:** una porta MikroTik può dare corrente a tutto quello che sta fra 3 e
    26,5 kΩ, quindi anche a un terminale fatto di resistenze. I pezzi vanno scelti per reggere 57 V in continuo. Mai sulle linee telefoniche.

---

## 2. Consiglio finale e lista della spesa

**Ordine consigliato** (dal migliore rapporto fra spesa, lavoro e utilità):

| Passo | Che cosa si ottiene | Spesa | Lavoro |
|---|---|---|---|
| 1. Velocità ed errori delle porte via SNMP | elenco dei cavi sospetti, su ogni switch gestito, in sola lettura | 0 € | poco |
| 2. Pockethernet 2 e lettore del suo JSON in Polaris | mappa, coppie divise, distanza dal guasto su 4 coppie, PoE, rapporto per cliente | 260,90 € (318,30 € da privato) | poco |
| 3. Mappa dei fili con la Waveshare | tester STARNET con schermo: aperti, corti, scambi, inversioni | circa 45 € | medio |
| 4. Distanza dal guasto con il LAN9250 | metri fino al taglio, due coppie per volta | circa 49-71 € | medio |
| 5. Scheda nostra con PHY gigabit | quattro coppie, tutto in una scatola | non stimata | molto |

I passi 1 e 2 bastano a un tecnico. I passi 3 e 4 danno un prodotto STARNET. Il 5 ha senso solo se il 3 e il 4 funzionano.
**Se il tester nostro scrive lo stesso JSON del Pockethernet, Polaris ha un solo lettore per tutti e due** [?].

### Strada A: comprare

| Voce | Prezzo | Fonte |
|---|---|---|
| Pockethernet 2 | 249,00 € più spedizione e tasse, «In stock» | [P] <https://pockethernet.com/> |
| Spedizione in Italia (zona EU2) | 11,90 € più IVA | [P] <https://pockethernet.com/shipping-methods/> |
| **Totale con partita IVA nel VIES** | **260,90 €** in inversione contabile | calcolo mio |
| **Totale da privato** | **circa 318,30 €** (IVA 22 %) | calcolo mio |
| Facoltativo: sette terminali numerati (ID 2-8) | 129 € | [P] stesso sito |

### Strada B: costruire (la Waveshare è già ordinata)

| Voce | Prezzo | Fonte |
|---|---|---|
| 2 moduli ADS1115 (8 ingressi analogici) | 5,06 € l'uno, 10,12 € | [P] negozio italiano, «Prodotto disponibile», IVA non precisata accanto al prezzo: <https://www.homotix.it/vendita/moduli-convertitori-adc/ads1115> |
| 2 schedine per presa RJ45 (solo circuito stampato) | 1,54 € l'una, 3,08 € | [P] negozio italiano, IVA inclusa: <https://robot-italy.com/products/bob-00716-sparkfun-rj45-breakout> |
| 2 prese RJ45 da saldare | circa 3 € | [?] |
| 8 resistenze da 10 kΩ e 8 del terminale, 1 %, 0,6 W; 8 da 47 kΩ, 1 % | circa 3 € | [?] |
| 16 diodi Schottky a filo (BAT85), uno Zener da 3,6 V | circa 3 € | [?] |
| Basetta, connettore a 32 poli, fili, due scatoline | circa 10 € | [?] |
| Spedizioni da due negozi | circa 12 € | [?] |
| **Totale mappa dei fili** | **circa 45 €** (13,20 € con prezzo letto, il resto stimato) | |
| Modulo ETH 3 Click (LAN9250), IVA inclusa | 48,54 € (distributore) o 71,20 € (negozio italiano) | [S] visti solo in ricerca: le pagine hanno rifiutato |
| Cavetto adattatore che porta le coppie 4-5 e 7-8 su 1-2 e 3-6 | circa 2 € | [?] |
| **Totale con la distanza dal guasto** | **circa 95-120 €** | |

### Strada C: «TDR già pronta» letta in rete da Polaris

I prezzi del negozio MikroTik comprendono l'IVA tedesca al 19 %, senza spedizione: in Italia cambiano di poco.

| Apparecchio | Coppie | Prezzo | Nota |
|---|---|---|---|
| MikroTik mAP lite | 2, porta 10/100 [?] | 29,90 € IVA tedesca inclusa [P] <https://www.mikrotik-store.eu/en/mikrotik-rbmapl-2nd-map-lite> | è nell'elenco ufficiale dei modelli con prova del cavo |
| Olimex A20-OLinuXino-LIME2-n8G | 4, da confermare | 44,95 €, «In Stock» [P] <https://www.olimex.com/Products/OLinuXino/A20/A20-OLinuXIno-LIME2-n8G/open-source-hardware> | il PHY cambia con la revisione: chiedere prima |
| MikroTik hAP ax² | 4 (non dichiarato, è una porta gigabit) | 97,58 € IVA tedesca inclusa [P] <https://www.mikrotik-store.eu/en/mikrotik-c52ig-5haxd2haxd-tc-hap-ax2> | i forum segnalano risultati non sempre affidabili |
| TP-Link SG2008 | 4 | 105,00 € IVA inclusa, pochi pezzi [P] <https://dnltrading.com/it/tp-link/7508-tp-link-sg2008-omada-8-port-gigabit-smart-switch-6935364010546.html> | precisione dichiarata ±10 m |

---

## 3. Tester in commercio

| Tester | Collegamento | Mappa / divise / distanza | Risultati in un file | Protocollo pubblico | Prezzo |
|---|---|---|---|---|---|
| **Pockethernet 2** | Bluetooth, app Android e iPhone [P] | sì / sì, dal grafico di diafonia / sì [P] | **PDF, CSV, JSON con schema MIT** [P] | formato sì; protocollo Bluetooth non trovato | 249 € più IVA e spedizione [P] |
| Pockethernet 1 | Bluetooth | sì / – / sì | PDF [S] | **sì, ricostruito da un progetto aperto MIT** [P] | non più in vendita sul sito |
| TREND PoE Pro (R158006) | Bluetooth, app gratuita e cloud [S] | sì / sì / sì [S] | PDF dal cloud [S] | no | 674,50 $ negli USA, 808,73 $ netti da un distributore europeo; nessun prezzo in euro [S] |
| NOYAFA NF-8601S | nessuna app trovata; scheda di memoria [P] | sì / non dichiarata / sì, da 5 a 500 m [P] | sì, su scheda; nel modello NF-8601 «TXT format» [P] | formato non documentato | 139,99 $ sul sito [P]; 177-257 € in Italia [S] |
| Fluke LinkIQ | USB verso LinkWare PC [P] | sì / sì / sì, fino a 305 m [P] | PDF, TXT, CSV da LinkWare [S] | no | da 2.585 € più IVA [S] |
| TREND SignalTEK 10G | Wi-Fi, app AnyWARE [S] | sì | PDF e CSV [S] | no | listino 3.600-7.685 $ [S] |
| netool.io Pro2 / Lite | Bluetooth e Wi-Fi [P] | **no**: analizza la rete, non il cavo [P] | JSON, API in sola lettura [P] | sì, OpenAPI [P] | 299 $ / 219 $ [P] |
| Patch App & Go | Bluetooth [P], app per iPhone [S] | sì / sì / no [S] | PDF [P] <https://questtechnologyintl.com/product/patch-app-go-network-tester/> | no | trovato solo in negozi USA |

### Pockethernet 2: i dati che contano

- «Each report is saved as a PDF, a CSV and a JSON file» [P] <https://pockethernet.com/manual> (app 22 del 05/12/2026, firmware 32 del 23/11/2026).
- «Everything in this folder is under the MIT licence» [P] <https://pockethernet.com/schema/>: JSON Schema draft-07, `format: "pockethernet-report"`,
  `version: 2`. Dentro: `tests.wiremap.data.classification`, `tests.tdr.data.pairs[]` con `pair`, `status`, `distance_m`, le curve con `start_m` e
  `step_m`, `settings.nvp_percent`, i campi `fields` (cliente, sito, porta), l'esito in `result`.
- «The app sends a report to your server as an HTTPS POST of its JSON» [P], stesso indirizzo, firmato con HMAC-SHA256. **Per Polaris è più semplice
  importare il file**: l'invio diretto chiede un server HTTPS raggiungibile dal telefono.
- Precisione: «Accuracy: up to 10 m (33 ft), typically within 25 cm (10 in). Beyond 10 m, typically within 3 % + 25 cm (10 in).» [P] manuale.
- Prova di un utente dell'8/12/2025: soddisfatto dopo circa otto mesi («+/-1m is totally fine»); critica i LED poco chiari, l'app che non ripete
  l'ultima prova con un tocco, l'assenza della prova BER [S] <https://solariz.de/posts/25/pockethernet-v2-test/>.
- Divieti del produttore: niente reti telefoniche, niente cavi che escono dall'edificio [P] manuale.

### Pockethernet 1

Servizio BLE `59710d3d-d96a-4666-ac17-e7f61ba52480`, comandi 3 (collegamento), 48 (mappa), 49 (PoE), 52 (connessione)
[P per il progetto] <https://gitlab.com/MartijnBraam/pockethernet-protocol>, libreria Python 0.7.0 MIT <https://pypi.org/project/pockethernet/>.
La distanza dal guasto non è fra i comandi ricostruiti. Ha senso solo se se ne trova uno usato a poco.

---

## 4. Costruirlo da noi

### 4.1 La scheda Waveshare: che cosa resta libero

- L'ESP32-C5 **non ha una porta Ethernet interna**: ESP-IDF per il C5 parla solo di moduli esterni SPI, «ESP-IDF provides a set of consistent and
  flexible APIs to support external SPI-Ethernet modules.» [P]
  <https://docs.espressif.com/projects/esp-idf/en/stable/esp32c5/api-reference/network/esp_eth.html>.
- Connettore a 32 piedini, passo 2,54 mm. Letto dall'etichetta nella foto ufficiale: GPIO0, GPIO1, GPIO9, GPIO28 (pulsante BOOT), TX, RX, SDA, SCL,
  otto linee E8-E15 dell'espansore, un ingresso ADC, 5V, 3V3, BAT
  [P] <https://docs.waveshare.com/assets/images/C5-3.5-Interfaces-96950f2d84457f0b7c957e3c5f278dd3.webp>. **La foto è della versione con fotocamera
  (-C): va ricontrollata sulla scheda arrivata.**
- L'esempio ufficiale «configures EXIO8-EXIO15 as outputs» [P] <https://docs.waveshare.com/ESP32-C5-Touch-LCD-3.5/Arduino>: otto uscite, una per filo.
- GPIO0, GPIO1 e GPIO9 non sono piedini di avvio: lo sono 2, 3, 7, 25, 26, 27 e 28 [P] datasheet ESP32-C5
  <https://www.espressif.com/sites/default/files/documentation/esp32-c5_datasheet_en.pdf>. Solo GPIO1, fra quelli liberi, è un ingresso analogico
  del chip: per otto fili servono gli ADS1115.
- Indirizzi I²C: espansore a 0x24, ADS1115 a 0x48 e 0x49, nessun conflitto [P].

### 4.2 Mappa dei fili: circuito proposto [?]

```
E8..E15 --[10 kΩ 0,6 W]--+-- filo 1..8 della presa locale ==== cavo ==== filo 1..8 --[R1..R8]--+
   |                     |                                                                      |
 diodi verso 3V3 e GND   +--[47 kΩ]-- ingresso ADS1115 (0x48: fili 1-4, 0x49: fili 5-8)    centro comune,
                                                                                           non collegato ad altro
Terminale: R1..R8 = 3,3k 3,9k 4,7k 5,6k 6,8k 8,2k 10k 12k (serie E12, 1 %, 0,6 W)
```

Come funziona: si mette alto un filo e bassi gli altri sette, si leggono le otto tensioni, si ripete per gli otto fili. Dalla caduta sulla
resistenza da 10 kΩ si ricava la corrente di ogni filo; per ogni filo vale `V filo = V centro + corrente × R del terminale`. Con i minimi quadrati
escono le otto resistenze, e ogni resistenza dice **a quale piedino remoto** arriva quel filo. La somma delle otto letture deve fare la tensione di
alimentazione: se non torna, c'è altro collegato.

| Che cosa si legge | Che cosa vuol dire |
|---|---|
| tutte le resistenze al loro posto | cavo diritto |
| due resistenze scambiate nella stessa coppia (1-2) | coppia invertita |
| coppie intere scambiate (1-2 con 3-6) | cavo incrociato, o presa T568A da una parte e B dall'altra |
| altro scambio | fili scambiati |
| filo che copia il suo pilota, senza corrente | aperto |
| **due fili pilotati in modo opposto con la stessa tensione** | **in corto fra loro** |
| 1-2, 3-6, 4-5 e 7-8 tutti «in corto» | non è un guasto: l'altro capo è su una porta di rete (trasformatore) |
| tensione presente con tutto spento | cavo alimentato: fermarsi e dirlo |
| solo due fili buoni | si vede la coppia di resistenze, ma non quale filo è quale |

Il falso corto sulle porte lo descrive anche il produttore del Pockethernet: «Against a switch or computer port, Wiremap shows shorts, because of the
port's transformer.» [P].

**Simulazione** (`script/mappa_sim.py`, solo calcolatore): cavi da 0,5 a 100 m, ordine dei fili casuale, da 0 a 5 fili aperti, uno o due corti in punti
qualunque, errori del convertitore e dell'uscita del chip.

| Tolleranza delle resistenze | Letture giuste | Scarto massimo sulla resistenza |
|---|---|---|
| 1 % | 20.000 su 20.000 | 3,1 % (due valori vicini distano almeno il 18 %) |
| 2 % | 20.000 su 20.000 | 5,3 % |
| 5 % | dal 97,8 al 99,6 % secondo il caso (corti sempre riconosciuti) | oltre soglia |

Non simulati: disturbo a 50 Hz raccolto da un cavo lungo (rimedio: media su 20 ms), saldature e contatti cattivi, dispersione dei diodi.

### 4.3 Perché le coppie divise non si vedono, e come vederle

Una coppia divisa ha tutti i fili sul piedino giusto, ma due fili che lavorano insieme non sono intrecciati insieme. Fluke Networks: «The problem with a
split pair is that a simple DC continuity test will still pass.» e la prova di diafonia fallisce in modo netto
[P] <https://www.flukenetworks.com/blog/cabling-chronicles/wire-map-testing-it-s-not-all-about-color>.

Il modo economico è la **capacità fra i fili**: due fili intrecciati fra loro ne hanno di più. Lo usa CAMI Research: «We accomplish this by means of
capacitance measurement.», su cavi di almeno circa 1,8 m [P]
<https://www.camiresearch.com/Campaigns/Web-Articles/verifying-twist-pair-relationships-with-a-continuity-tester.html>. Il tester CableMaster 500 fa la
prova quando tutti i fili superano 4 piedi (1,2 m) e con lo stesso metodo misura la lunghezza [P]
<https://www.direktronik.se/globalassets/_product-images--pdf/1.-natverk/1.4-testanalys/37-natverkstester/12-1400_cm500-um.pdf>.
Un Cat 5e ha al massimo 5,6 nF ogni 100 m [S]. Per noi [?]: un oscillatore TLC555 e due commutatori 74HC4051, con l'altro capo staccato. Darebbe anche la
lunghezza delle quattro coppie, senza PHY. Da provare: è un'estensione, non è nel costo del capitolo 2.

### 4.4 Distanza dal guasto con la TDR di un chip Ethernet

| Chip | Coppie | Registri pubblici | Portata e precisione dichiarate |
|---|---|---|---|
| Microchip **KSZ9031RNX** | 4 | sì: registro 12h | né formula né precisione nel datasheet; nel kernel Linux 0,4 m per unità, quindi al massimo 102 m (calcolo mio) |
| Microchip **KSZ8081** | 2 | sì: 1Dh | «D (distance to cable fault) = 0.38 x (Register 1Dh, bits [8:0])», in metri; bit «cavo sotto 10 m»; precisione non dichiarata |
| Microchip **LAN8742A** | 2 | sì: 25, 27, 28 | errore tipico su cavo aperto fino a 100 m: ±5 (5e), ±9 (6), ±13 m (5) se il tipo è ignoto; ±3-6 m se è noto. Tabelle fino a 160 m |
| Microchip **LAN9250** (SPI) | 2 | sì, gli stessi | come sopra; collegamento attivo a 100 Mb/s: lunghezza fino a 120 m, ±20 m |
| Microchip **KSZ8851SNL** (SPI) | 2 | sì: F4h | 200 m, ±2 m; 0,4 m per unità |
| TI **DP83867** | 4 | sì, con la nota SNLA334 | «± 1m accuracy», oltre 100 m |
| TI **DP83822**, DP83825, DP83826 | 2 | sì | DP83822: ±1 m |
| Marvell **88E1512** | 4 | **no**: funzione dichiarata, registri assenti dal datasheet pubblico; ci sono nel kernel Linux | non dichiarate nel documento pubblico |
| Analog Devices **ADIN1300 / ADIN1200** | 4 / 2 | sito del produttore non accessibile; registri nel kernel Linux | circa ±2 m [S] |
| Realtek **RTL8211F** | – | **nessuna prova pubblica**; nel kernel Linux 7.4 c'è solo per il RTL8224 | – |
| Microchip **LAN8720A** (le schedine da 10 €) | – | **no**: nel datasheet la TDR non c'è | – |

Fonti [P]: KSZ9031 <https://ww1.microchip.com/downloads/en/DeviceDoc/00002117F.pdf>; KSZ8081 <https://ww1.microchip.com/downloads/en/DeviceDoc/00002202C.pdf>;
LAN8742A <https://ww1.microchip.com/downloads/en/DeviceDoc/DS_LAN8742_00001989A.pdf>; LAN9250 <https://ww1.microchip.com/downloads/en/DeviceDoc/00001913A.pdf>;
KSZ8851SNL <https://docs.rs-online.com/7f7c/0900766b80d910a8.pdf>; DP83867 <https://www.ti.com/lit/ds/symlink/dp83867ir.pdf> e
<https://www.ti.com/lit/pdf/snla334>; DP83822 <https://www.ti.com/lit/ds/symlink/dp83822i.pdf> e <https://www.ti.com/lit/pdf/snla253>; 88E1512
<https://www.marvell.com/content/dam/marvell/en/public-collateral/phys-transceivers/marvell-phys-transceivers-alaska-88e151x-datasheet.pdf>; LAN8720A
<https://ww1.microchip.com/downloads/en/DeviceDoc/00002165B.pdf>; Linux 7.4 <https://cdn.kernel.org/pub/linux/kernel/v7.x/linux-7.4.tar.xz>,
cartella `drivers/net/phy` (GPL: si usano i fatti, non si copia il codice).

**Lunghezza minima:** nessun datasheet letto dà un minimo in metri. Il KSZ8081 segnala solo «sotto 10 m». Con errori di 5-13 m, un LAN9250 non serve
per una patch corta.

### 4.5 L'idea dei due piedini (MDC e MDIO): regge?

**Sì, secondo i datasheet.**

- KSZ9031: «MDC clock frequencies generated from bit banging with GPIO pin in the 10s/100s of Hertz» [P]: il clock può essere lentissimo e fatto a mano.
- LAN8742A: i tempi richiesti «allow this interface to be easily driven by the I/O port of a microcontroller» [P].
- DP83867: MDC non deve essere continuo; 88E1512: da 0 a 12 MHz [P].
- **Prova pratica:** il progetto aperto ND-1 (MIT) usa un ESP32 e un LAN8742: «you can drive it straight over the PHY management bus». Stato al 25/12/2026:
  «working prototype», con le schede definitive ancora in prova. Vede solo due coppie [P] <https://nd1.networkgoblin.dev/>.

**Che cosa serve comunque attorno al chip:**

| | Chip a 2 coppie (LAN8742A, KSZ8081, DP83822) | Chip a 4 coppie (KSZ9031, DP83867) |
|---|---|---|
| Alimentazione | 3,3 V, il resto lo fa il chip | KSZ9031: 3,3 V più 1,2 V con un MOSFET esterno; DP83867: 2,5 V, 1,0 V e tensione di I/O |
| Clock | cristallo o oscillatore da 25 MHz | uguale |
| Configurazione all'accensione | resistenze su pochi piedini | KSZ9031: MODE[3:0] in modalità RGMII anche se i dati non si usano, e indirizzo del PHY |
| Altro | reset, resistenza su MDIO, resistenza di polarizzazione, trasformatore con RJ45 | uguale, con trasformatore a 4 coppie |
| Montaggio | contenitori QFN: aria calda o scheda già montata | uguale, più difficile |

**Come si fa una misura** (LAN8742A e LAN9250) [P]: forzare 100 Mb/s in duplex pieno (registro 0 = 0x2100), togliere l'Auto-MDIX scegliendo la coppia (registro 27 = 0x8000 o
0xA000), avviare (registro 25 = 0x8000), aspettare il bit 8, leggere il tipo nei bit 10:9 e la lunghezza nei bit 7:0, moltiplicare per la costante del cavo
(aperto: 0,769 se ignoto, 0,745 Cat 6, 0,76 Cat 5e, 0,85 Cat 5).

**Condizione comune:** il cavo va provato **staccato dall'altro capo**. TI: «TDR can be used only when the Link is down» [P]. Se l'altro capo è su una porta spenta l'eco è debole.

### 4.6 Schede già pronte che si comprano in Europa

| Scheda | Chip e coppie | Prezzo | MDC/MDIO raggiungibili? |
|---|---|---|---|
| **ETH 3 Click (MIKROE-2850)** | LAN9250, 2 | 48,54 € o 71,20 € IVA inclusa [S] | non servono: tutti i registri via SPI. **La più adatta alla Waveshare** |
| STM32 Nucleo-144 (es. NUCLEO-F767ZI) | LAN8742A, 2 | 40,87 € IVA inclusa, disponibile [P] <https://www.reichelt.com/de/en/shop/product/nucleo-144_arm_cortex_m4f_stm32_f7_series-357469?r=1> | sì, ma li comanda il suo processore (PA2 e PC1): diventa un tester a sé, collegato via USB [P] <https://docs.rs-online.com/0f92/0900766b8159ac04.pdf> |
| Teensy 4.1 con kit Ethernet | DP83825, 2 | non letto | li comanda il suo processore; kit da saldare [P] <https://www.pjrc.com/store/teensy41.html>, <https://www.pjrc.com/store/ethernet_kit.html> |
| Olimex A20-OLinuXino-LIME2 | KSZ9031 in alcune revisioni, 4 [S] | 44,95 € [P] | li comanda Linux: `ethtool --cable-test` |
| Kit EVAL-ADIN1300FMCZ | ADIN1300, 4 | 193,60 € più IVA [S] | sì, con adattatore MDIO nel kit [S] |
| DP83822EVM, DP83867ERGZ-R-EVM | 2 e 4 | 239-265 $ [S] | da verificare |

Schede economiche con KSZ9031 o 88E1512 e MDC/MDIO su un connettore: **non trovate**.

Collegamento del LAN9250 alla Waveshare [?]: SPI su GPIO0, GPIO1 e GPIO9, selezione su TX; la mappa dei fili occupa E8-E15 e l'I²C. Non ho trovato un driver
ESP-IDF per il LAN9250: per la sola TDR bastano letture e scritture dei registri. **Due prese RJ45 separate**: la mappa tocca i fili direttamente, la TDR passa dal trasformatore.

### 4.7 Protezioni indispensabili

| Pericolo | Che cosa dicono le fonti | Che cosa facciamo [?] |
|---|---|---|
| **PoE normato (af/at/bt), fino a 57 V** | la porta prima cerca un carico vero: «The low power levels used during detection are unlikely to damage devices not designed for PoE.»; firma valida fra 23,75 e 26,25 kΩ [P] <https://www.ti.com/lit/ds/symlink/tps23753a.pdf> | terminale fra 4,2 e 9,2 kΩ e tester circa 10 kΩ: lontani dalla firma |
| **PoE passivo o MikroTik** | «For powering, there should be resistance in the range from 3kΩ to 26.5kΩ.» [P] <https://manual.mikrotik.com/docs/hardware/poe-out/>: **può alimentare anche il nostro terminale** | tutto regge 57 V in continuo, anche su quattro coppie: al massimo 0,32 W sulla resistenza più carica del terminale, 0,32 W e 5,7 mA su quelle da 10 kΩ. Perciò 0,6 W, non i soliti 0,25 W |
| Corrente che entra nella scheda dai diodi | – | Zener da 3,6 V fra 3,3 V e massa; 47 kΩ davanti a ogni ingresso |
| **Linea telefonica** | suoneria «typically 70-90 Vrms» sopra una batteria di -48 V [P] <https://www.juniper.net/documentation/us/en/hardware/ctp2000/topics/concept/ctp2000-im-fxs-fxo.html> | non si protegge: **vietato**, scritto sulla scatola e nell'app |
| Scariche elettrostatiche e cavi lunghi carichi | il Pockethernet vieta i cavi che escono dall'edificio [P] | stesso divieto; resistenze e diodi limitano la scarica; diodi TVS sulla presa se si va oltre il prototipo |
| Massa del PC | – | cavi sconosciuti: usare la batteria, non la USB collegata al PC |

Prima di ogni prova: tutte le uscite spente, lettura degli otto fili, stop se c'è tensione.

### 4.8 Come arrivano i risultati a Polaris [?]

- **PC:** la via più corta è la USB (la Waveshare ha una porta seriale USB); oppure un file JSON.
- **Telefono:** Bluetooth LE, con una caratteristica per il comando e una per il risultato.
- Stesso formato del Pockethernet: Polaris e l'app Android leggono un solo schema. Il contenuto va trattato come dato non fidato e controllato.

---

## 5. Che cosa un tester fatto in casa non può fare

- **Certificare Cat 5e, Cat 6 o superiori.** Fluke: «For copper, this includes parameters that go well beyond basic length, continuity and wiremap testing.»:
  perdita di inserzione, perdita di ritorno, diafonia, misurate su tutta la banda con precisione di Livello III o superiore. «certification testing is your
  only option» se il lavoro va dimostrato [P] <https://www.flukenetworks.com/blog/cabling-chronicles/certification-vs-qualification-closer-look>.
- Garantire una velocità: si può dire «i fili sono al posto giusto», non «questo cavo regge 10 Gb/s».
- Misurare al centimetro: con i chip a 2 coppie l'errore è di metri.
- Trovare difetti leggeri (cavo schiacciato, connettore ossidato, coppia svolta per troppi centimetri).
- Provare un cavo in uso: la mappa vuole il terminale all'altro capo, la TDR vuole il cavo staccato.
- Portare un marchio CE senza le sue prove: come prototipo interno va bene, venderlo è un altro lavoro [?].

---

## 6. Senza hardware nuovo

### 6.1 Lettura sicura da ogni switch gestito (consigliata)

Oggetti standard, sola lettura, validi per tutte le marche:

| Oggetto | OID | Serve a |
|---|---|---|
| `ifHighSpeed` | 1.3.6.1.2.1.31.1.1.1.15 | porta gigabit ferma a 100 Mb/s: spesso mancano due coppie |
| `ifInErrors` | 1.3.6.1.2.1.2.2.1.14 | errori in arrivo |
| `dot3StatsFCSErrors` | 1.3.6.1.2.1.10.7.2.1.3 | pacchetti rovinati: cavo, connettore o disturbo |

Fonti [P]: <https://www.rfc-editor.org/rfc/rfc2863.txt>, <https://www.rfc-editor.org/rfc/rfc3635.txt>. Polaris ha già un client SNMP in sola lettura
(`windows/internal/snmp`), ma **oggi non legge nessuno dei tre**: li ho cercati nel codice.

### 6.2 Diagnosi del cavo negli switch, via SNMP

| Marca | Ramo | Avvio della prova | Dati per coppia |
|---|---|---|---|
| Cisco | 1.3.6.1.4.1.9.9.390 | scrittura su `ccdTdrIfAction` | sì, con precisione e unità. Le righe esistono solo se c'è un risultato valido: **leggerle è sicuro** |
| HP / Aruba AOS-S | 1.3.6.1.4.1.11.2.14.11.5.1.82 | scrittura su `hpicfXcvrDiagnosticsUpdate` | sì: stato, lunghezza, guasto, polarità |
| D-Link | 1.3.6.1.4.1.171.12.58 | scrittura su `swEtherCableDiagAction` | sì: stato e lunghezza |
| TP-Link | 1.3.6.1.4.1.11863.6.8 | **anche una semplice lettura**: «When you read the object, the switch will automatically test the cable and returns the test results.», solo sulle porte senza collegamento; seconda via con scrittura, e lettura dell'ultimo risultato | sì, ±10 m |
| Netgear e Dell (FASTPATH) | 1.3.6.1.4.1.4526.10.1.4 | scrittura su `agentCableTesterStatus` | no: un esito e una lunghezza |
| Zyxel | 1.3.6.1.4.1.890.1.15.3.112 | scrittura su `zyCableDiagnosticPortAction` | sì |

Fonti [P]: <https://mibs.observium.org/mib/CISCO-CABLE-DIAG-MIB/>, <https://mibs.observium.org/mib/HP-ICF-TRANSCEIVER-MIB/>,
<https://mibs.observium.org/mib/CABLE-DIAG-MIB/>, <https://mibs.observium.org/mib/ZYXEL-CABLE-DIAG-MIB/> (copie delle MIB dei produttori),
<https://oid-base.com/get-md/1.3.6.1.4.1.4526.1.7.1.4.1>,
<https://www.tp-link.com/us/configuration-guides/key_points_of_managing_the_switch_via_snmp/?configurationId=20745>.

- La guida TP-Link vale per «T1500G-8T v2 or above», e la guida ai comandi scrive «T1500G-8T(TL-SG2008) 2.0» [P]
  <https://static.tp-link.com/2018/201804/20180420/1910012396_T1500_CLI.pdf>: lo SG2008 ha la prova del cavo. Che la versione venduta oggi usi lo stesso ramo SNMP **non è verificato**.
- TP-Link avverte che la prova può disturbare la porta, che non va fatta sul cavo che porta al PC e che «At 100 Mbps, unused wire pairs may be incorrectly
  reported as Normal» [P] <https://support.omadanetworks.com/au/document/35066/>. Un «Normale» a 100 Mb/s quindi non basta.
- **MikroTik**: non ho trovato un oggetto SNMP per la prova; c'è un comando proprio, «Detects broken and short-circuited cable pairs and the distance to the problem. Only on some devices»
  [P] <https://manual.mikrotik.com/docs/cli-reference/interface/ethernet/cable-test/>. Si può chiedere con l'API REST (POST) [P per la REST, ? per questo
  comando]. Un utente con hAP lite trova i risultati «completely crazy» [S] <https://forum.mikrotik.com/t/cable-test-on-hap-lite-pure-madness/181813>.

### 6.3 La scheda di rete del PC

- **Intel:** pacchetto PROSet e comando `Test-IntelNetDiagnostics`. «The Cable Test is not supported on all adapters and will not run on Direct Attached
  Cables (DAC) or Fiber.»; le I225 non sono supportate su Windows [P, guida di marzo 2021]
  <https://dl.dell.com/manuals/all-products/esuprt_data_center_infra_int/esuprt_data_center_infra_network_adapters/intel-pro-adapters_Users-Guide_en-us.pdf>.
- **Realtek:** solo un programma diffuso da siti terzi; nessuna documentazione né API ufficiale trovata.
- **Windows:** nell'indice NDIS, in `MSFT_NetAdapter` e nel modulo PowerShell NetAdapter non c'è una prova del cavo [P]
  <https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/_netvista/>,
  <https://learn.microsoft.com/en-us/windows/win32/fwp/wmi/netadaptercimprov/msft-netadapter>.
- Resta utile quello che Polaris già segnala: scheda gigabit collegata a 100 Mb/s.

---

## 7. Decisioni che spettano a STARNET

1. Comprare il Pockethernet 2, costruire il nostro, o tutti e due.
2. Se Polaris può **avviare** la prova del cavo su switch e router (è una scrittura e può interrompere la porta), con conferma ogni volta, oppure solo leggere.
3. Se il tester nostro deve restare interno o diventare un prodotto: nel secondo caso servono prove e marcatura CE.

---

## 8. Quello che non ho potuto verificare

- **Nessuna misura vera.** Circuito, valori delle resistenze e protezioni sono provati solo nel calcolatore o sui datasheet.
- La scheda Waveshare: piedini letti da una foto della versione con fotocamera; corrente e tipo delle uscite E8-E15 non documentati.
- Prezzi del modulo ETH 3 Click, dei kit TI e Analog Devices, del TREND, del Fluke e del NOYAFA in Italia: visti solo nei risultati di ricerca.
  I prezzi dei componenti minuti sono stime mie.
- I sette file dello schema JSON del Pockethernet: il sito li ha rifiutati; ho letto solo la pagina che li descrive.
- Il protocollo Bluetooth del Pockethernet 2: nessuna documentazione trovata.
- I datasheet Analog Devices e il sito Microchip principale: accesso rifiutato. Per ADIN1300 e ADIN1200 valgono il kernel Linux e una fonte secondaria.
- Quale PHY monta oggi la Olimex LIME2: va chiesto al produttore prima di comprarla.
- Che il comando `cable-test` di MikroTik risponda bene via REST, e che il hAP ax² riporti quattro coppie.
- Che lo SG2008 di oggi usi gli stessi OID del 2018-2019.
- Che gli switch Zyxel GS1900, i più comuni, abbiano la MIB della prova del cavo.
- Non ho controllato i tester di marca Klein, Softing e NetAlly oltre a listini e confronti, né la TDR nel W5500.

## 9. Materiale di lavoro

Cartella `ricerca/cavi/`: `pagine/`, `pdf/`, `mib/`, `fluke/`, `mappa/`, `schede/`, `rfc/`, `kernel/` (copie delle
fonti), `script/mappa_sim.py` (simulazione), `script/frasi.py` (controlla che le frasi citate stiano davvero nelle copie).
La cartella è temporanea: quello che serve va copiato nel progetto.
