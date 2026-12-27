# STARNET Polaris per Android

**Stato (27/12/2026): costruita e mai provata su un telefono.** Si installa dal file APK, senza Play Store e senza root, su
Android 10 o successivo a 64 bit (arm64). Contratti e scelte: [progetto](superpowers/specs/2026-12-25-app-android-design.md).
Fatti, fonti e misure: `superpowers/specs/2026-12-25-ricerche/` (`android-rete.md`, `android-wifi.md`, `riuso.md`; dove
`verifiche.md` dice altro, vale `verifiche.md`).

## Dove sta che cosa

| Parte | Dove | Che cosa fa |
|---|---|---|
| Guscio | `android/` (Java 11, senza AndroidX) | finestra con la pagina, permessi, stato del Wi-Fi e della rete, salute del telefono (`Salute.java`), salvataggio dei file; avvia l'agente |
| Agente | `windows/telefono/` | lo stesso agente Go del PC, compilato per Android: nell'APK è `lib/arm64-v8a/libpolaris.so` e gira come processo |
| Rete dal Wi-Fi | `windows/internal/rete/` | ogni connessione dell'agente passa da qui e resta legata al Wi-Fi |
| Pagina | `core/src/ui/`, ponte in `telefono.ts` | la stessa del PC, adattata allo schermo e al tocco |
| Motore | `core/src/engine/`: `dispositivo.ts`, `kb/telefono.ts`, `telefono.ts` | gli stessi giudizi; dice «telefono» e propone solo quello che su un telefono si può fare. `telefono.ts` giudica il telefono stesso |
| Guida | `core/src/guides/telefono.ts` | sei articoli per chi usa l'app |

Il guscio e l'agente si parlano con righe JSON (progetto, §4): il guscio manda quello che solo Android sa, cioè schede, Wi-Fi e
reti vicine; l'agente misura e serve la pagina su `127.0.0.1`, con una chiave nell'indirizzo che diventa un cookie. Senza
risponde 403, così le altre app del telefono non leggono niente. Lo Scan è quello di sempre, con `agent.platform` = `android`.

**Chi aggiunge una frase** al motore o alle pagine usa `qui(scan)` o `QUI`, che valgono «PC» o «telefono». Una metrica spiegata in
un altro modo sul telefono sta in `kb/telefono.ts`, con `@telefono` in fondo al nome. `core/test/telefono-parole.test.ts` e
`telefono-pagine.test.ts` cercano in tutti i testi le parole che su un telefono sono sbagliate; le eccezioni sono poche e scritte
con il motivo in `telefonocasi.ts`.

## La pagina «Telefono»

Dal 27/12/2026: spazio, batteria, prestazioni e sistema del telefono che misura. Non chiede permessi nuovi. L'agente fa la domanda (`salute`) al guscio a ogni analisi, anche senza rete, e la risposta
finisce in `scan.phone`; il motore ne ricava nove giudizi (`phone.*`) e sei azioni. Si vede nella pagina, nella quarta stella della Panoramica, nel rapporto di testo e nel documento da stampare. Il
rapporto di un telefono aperto sul PC ha «Telefono» al posto di «Computer».

| Stella | Che cosa legge | Quando avvisa |
|---|---|---|
| Spazio | memoria interna totale e libera (`StorageStatsManager`) | meno del 10 % e meno di 10 GB; grave sotto il 5 % e 2 GB |
| Batteria | carica, stato, salute dichiarata, temperatura, tensione, cicli di carica (da Android 14), carica in mAh | guasto dichiarato; oltre 45 °C, grave da 60 °C |
| Prestazioni | memoria e segnale di memoria bassa, freno per il calore (`getCurrentThermalStatus`), risparmio energetico, processore | memoria bassa; freno forte, grave da critico in su |
| Sistema | data delle correzioni di sicurezza, blocco dello schermo, da quanto è acceso | correzioni di più di 183 giorni; nessun blocco |

I 45 e i 60 °C sono quelli che [Xiaomi](https://www.mi.com/ph/support/faq/details/KA-07107/) pubblica per i suoi telefoni; le altre soglie sono di Polaris, e la guida lo dice. I nomi dei menu nelle
azioni vengono dalle pagine di aiuto italiane di Google e di Samsung.

Che cosa Android non dà a una app normale, e quindi si scrive «non detto» invece di «bene»: quanto è consumata la batteria (la «carica piena stimata» divide i mAh di adesso per la percentuale, solo sopra
il 20 %), quanto occupa e quanto consuma ogni app. I pulsanti delle schede portano alle pagine delle Impostazioni che lo mostrano.

## Costruire e provare

```sh
scripts/build-android.sh      # Linux con Go, Node.js, JDK 17 o più, Python 3 e curl
scripts/android/prove.sh      # il guscio in Robolectric, senza telefono (JDK 21)
```

- Non serve l'SDK di Google: gli strumenti si scaricano a versione fissa e si controllano con SHA-256.
- Esce `build/STARNET-Polaris-<versione>-android.apk`, con il suo `.sha256`, se `CHIAVE_FILE` e `CHIAVE_PW` indicano la chiave di
  STARNET. Senza, si usa una chiave di prova: il file finisce in `-android-prova.apk`, e per passare alla versione definitiva
  l'app va disinstallata. La chiave di prova nasce e muore lì, tranne con `CHIAVE_PROVA=<file .p12>`, che la conserva: così ogni
  prova si installa sopra quella di prima.
- **La chiave di STARNET nasce una volta sola, sul PC di Giovanni, e non entra mai nel repository.** Chi la perde non può più
  aggiornare l'app sui telefoni che l'hanno già.

## I limiti di Android, e perché

| Che cosa | Sul telefono | Perché |
|---|---|---|
| MAC e produttore degli apparecchi | non ci sono | da Android 10 le app non leggono `/proc/net/arp`; con `targetSdk` 32 o più è chiuso anche `RTM_GETNEIGH` |
| Rumore, margine sul rumore, invii ripetuti | non misurati | le API sono solo per le app di sistema |
| Modalità monitor | impossibile | vuole root e una radio che lo permetta: è il lavoro del sensore ESP32 |
| Nome della rete, access point, reti vicine | con la posizione **precisa** concessa e **accesa** | vale anche con `NEARBY_WIFI_DEVICES`, che quindi non si chiede. Segnale, canale e velocità si leggono anche senza; da Android 12 anche se la rete è aperta o protetta |
| Segnale | circa ogni 3 secondi, solo a schermo acceso | è il ritmo del sistema. Con Android 17 la velocità cambia solo oltre il 20 % |
| Ricerca delle reti | 4 ogni 2 minuti | limite del sistema; quelle a 6 GHz possono mancare |
| Ping | sì, come sul PC | ICMP senza privilegi (`SOCK_DGRAM`): il comando `ping` non serve. `IP_RECVERR` distingue chi tace da chi non c'è. Nell'analisi partono ogni 100 ms, non ogni 250, così la radio non si addormenta; una serie con perdite si ripete una volta |
| MTU del percorso | sì, come sul PC | dagli errori ICMP dello stesso socket. Quella della scheda può mancare: Android dà 0 |
| Wi-Fi senza Internet | misurato lo stesso | Android manderebbe tutto sui dati mobili: le connessioni si legano al Wi-Fi (`SO_BINDTODEVICE`). Se non riesce, l'app chiede di spegnere i dati mobili |
| Server DHCP | da Android 11 | su Android 10 Polaris non lo legge ancora: lo darebbe `WifiManager.getDhcpInfo()` |
| Attendibilità dei certificati | non verificata | la dice Windows. Scadenza, nomi, emittente e TLS si leggono |
| Batteria consumata, spazio e consumo di ogni app | non ci sono | sono per le app di sistema o vogliono permessi che si danno a mano |
| Computer, Inventario tecnico, Trasferimento dati | non ci sono | leggono Windows |

## Da provare sul telefono, in quest'ordine

1. L'app si apre.
2. Analisi e scansione degli indirizzi (per una /24 ci aspettiamo 5-10 secondi, mai misurati).
3. La stessa cosa con il Wi-Fi senza Internet e i dati mobili accesi.
4. Pagina «Telefono»: i numeri si confrontano con quelli delle Impostazioni, e ogni pulsante deve aprire la pagina che dice.
5. Wi-Fi in diretta camminando: ritmo dei 3 secondi e cambio di access point.
6. Installazione su un Samsung con il «Blocco automatico».

Se qualcosa non riesce, il motivo è nella Panoramica, tra le «Misure non riuscite», o nella schermata d'errore del guscio: basta
una foto.

## Fuori da questa versione

Piantina con la copertura, velocità verso il PC nella stessa rete, telefoni a 32 bit, condivisione diretta dei rapporti,
aggiornamenti automatici, Play Store, collegamento al sensore ESP32.
