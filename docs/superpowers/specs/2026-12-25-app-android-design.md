# App Android di Polaris: progetto

25/12/2026. Chiesta da Giovanni: «voglio anche un apk, su android che mi permetta di scansionare la rete per gli ip, che mi faccia un diagramma di rete come nella app,
verifica se possibile usare anche il cellulare per fare da monitor di rete wifi per misurare copertura e potenza segnale e velocità, ovviamente non dimenticare tutte le
spiegazioni inserite nel programma, le voglio anche sul cellulare, sempre in una sezione guida». Avvio approvato il 25/12 («Procedi 2 e 3 e 4 insieme»).
Le ricerche sono in `2026-12-25-ricerche/` (dove `verifiche.md` dice altro, vale quello). Le scelte segnate «[scelta di Claude]» Giovanni non le ha ancora viste.

## 1. In breve

- La stessa Polaris: stessa interfaccia, stesso motore, stessa guida. Cambia chi raccoglie i dati di Android.
- Un'app sola, senza Play Store, per Android 10 (API 29) e successivi, solo telefoni a 64 bit (arm64). `targetSdk 36`. Nome del pacchetto `it.starnet.polaris`,
  nome sotto l'icona «Polaris» [scelta di Claude].
- Niente root, niente annunci, niente dati mandati fuori: escono solo le stesse misure del PC (server pubblici per ping, DNS e `generate_204`, e M-Lab quando si chiede la velocità).
- Nessun SDK di Google: solo pezzi sciolti con licenza Apache 2.0 o BSD, scaricati con l'impronta (§7).

## 2. Le parti

```
┌─────────────── APK it.starnet.polaris ───────────────┐
│ android/  guscio Java: una Activity con la WebView    │
│   │ stdin/stdout, righe JSON (§4)                     │
│ windows/telefono/  agente Go, avviato come processo   │
│   │ http://127.0.0.1:28737, con la chiave             │
│ core/dist  la pagina di sempre, dentro l'agente       │
└───────────────────────────────────────────────────────┘
```

- **Agente** (`windows/telefono/`, `package main`): `GOOS=android GOARCH=arm64 CGO_ENABLED=0 go build`, messo nell'APK come `lib/arm64-v8a/libpolaris.so` e avviato dal guscio.
  La porta è sempre la 28737, come sul PC: `localStorage` è diviso per porta, e lì stanno tema, preferenze e mappa delle stanze. Una libera solo se è occupata.
  Fa tutte le misure di rete con il codice che c'è già. Quello che sa solo Android (Wi-Fi, schede, permessi) glielo dice il guscio.
- **Guscio** (`android/`): Java 11, senza AndroidX. Avvia l'agente, mostra la pagina, legge Wi-Fi e rete da Android, chiede i permessi, salva i file.
- **Pagina** (`core/`): la stessa per PC e telefono. Sa di essere sul telefono da `window.PolarisTelefono` (§5); il motore lo sa da `scan.agent.platform === 'android'`.

## 3. Che cosa si vede sul telefono

Dieci pagine: Panoramica, Telefono (dal 27/12), Wi-Fi, Rete locale, Internet, Router e difese, Infrastruttura, Piano, Monitor, Guida. Non ci sono Computer, Inventario tecnico e Trasferimento dati.

- **Telefono** (27/12): spazio, batteria, prestazioni e sistema, con quello che Android dà a ogni app senza permessi. Che cosa legge e con che soglie: `docs/ANDROID.md`.

- **Scansione degli IP**: con la casella di autorizzazione, solo reti private da /22 a /30. Dà indirizzo, nome, tipo, tempo di risposta e servizi annunciati. Il MAC no: Android lo vieta.
- **Diagramma di rete**: la stessa mappa, anche **a tutto schermo**, con due dita per ingrandire. Nella pagina il dito fa scorrere la pagina, non la mappa.
- **Wi-Fi in diretta, copertura per stanza, velocità**: le stesse pagine; la misura di una stanza dura 30 secondi, perché il telefono rilegge il segnale ogni 3.
- **Guida**: tutta, con le videoguide e la voce, più gli articoli sull'app.
- Senza il permesso di posizione (precisa) e la posizione accesa Android nasconde nome della rete, access point e reti vicine; segnale, velocità, canale e standard si leggono lo stesso.
  La pagina lo spiega e ha il pulsante che apre la richiesta. Senza Wi-Fi (solo dati mobili) dice di collegarsi al Wi-Fi.
- Parole: sul telefono non si legge «questo PC» o «Windows» dove si parla del dispositivo che misura.

## 4. Contratto guscio ⇄ agente

Una riga = un oggetto JSON UTF-8, con `tipo`. Chi riceve un `tipo` che non conosce lo ignora. Fine di stdin = l'agente si chiude (mai processi orfani).
Il guscio lo avvia così: `libpolaris.so --dati <filesDir>` con le variabili `TZ` (fuso del telefono), `TMPDIR` (cacheDir), `HOME` (filesDir) e
`SSL_CERT_DIR=/apex/com.android.conscrypt/cacerts:/system/etc/security/cacerts`. stderr finisce nella schermata degli errori.

**Dal guscio all'agente**

```json
{"tipo":"telefono","modello":"Samsung SM-S918B","android":"16","api":36}
{"tipo":"rete","schede":[{"name":"wlan0","description":"Wi-Fi","kind":"wifi","up":true,"ipv4":["192.168.1.23/24"],"ipv6":[],"gateways":["192.168.1.1"],"dns":["192.168.1.1"],"mtu":1500,"dnsSuffix":"","dhcpServer":"192.168.1.1"}],
 "wifi":"wlan0","predefinita":"wlan0","internet":true,"portale":false,"misurata":false,"vpn":false}
{"tipo":"wifi","acceso":true,"posizione":"precisa","posizioneAccesa":true,"limite":true,
 "collegata":{"ssid":"Casa","bssid":"aa:bb:cc:dd:ee:ff","rssi":-54,"freq":5180,"tx":866,"rx":780,"maxTx":1200,"maxRx":1200,"standard":6,"sicurezza":4}}
{"tipo":"reti","fresche":true,"reti":[{"ssid":"Casa","bssid":"aa:bb:cc:dd:ee:ff","rssi":-54,"freq":5180,"larghezza":80,"centro0":5210,"centro1":0,"standard":6,"capacita":"[WPA2-PSK-CCMP][ESS]","etaMs":900,"ie":"<base64>"}]}
{"tipo":"cercata","id":3,"partita":false,"perche":"limite"}
{"tipo":"sfondo","si":true}
{"tipo":"salute","id":1,"spazio":{"totale":128000000000,"libero":41500000000},
 "batteria":{"percento":87,"stato":2,"presa":2,"salute":2,"decimi":314,"millivolt":4120,"cicli":212,"microampereora":3900000,"mancaMs":1800000},
 "memoria":{"totale":7969177600,"libera":3221225472,"poca":false},
 "sistema":{"caldo":0,"risparmio":false,"patch":"2026-11-05","accesoMs":93600000,"blocco":true,"core":8,"chip":"Google Tensor G4"}}
```

- `schede`: gli stessi nomi JSON di `scan.Adapter`; `kind` è `wifi`, `ethernet`, `mobile` (nuovo) o `virtual` (VPN). `mtu` 0 = Android non lo dice: si omette.
- `rete` si manda all'avvio e a ogni cambio. `wifi` è il nome della scheda Wi-Fi collegata, "" se non c'è; `predefinita` la scheda da cui il telefono esce su Internet.
- `wifi`: all'avvio, quando cambia qualcosa e, se l'agente lo ha chiesto, ogni secondo. `collegata` assente = non collegato. `ssid` e `bssid` vuoti = Android non li dà (permesso o posizione).
  `posizione`: `precisa`, `approssimativa`, `no`. `limite`: il limite delle 4 ricerche ogni 2 minuti è attivo. `standard`: 4, 5, 6, 7 (1 = precedenti, 0 = non detto) come `ScanResult.WIFI_STANDARD_*`.
  `sicurezza`: il numero di `WifiInfo.getCurrentSecurityType()`, -1 se non detto. Velocità assenti = 0.
- `reti`: alla fine di ogni ricerca (anche quelle del telefono) e con `cercata`. `ie` = gli Information Element uno di fila all'altro, `id (1 byte) lunghezza (1 byte) contenuto`; se `idExt` c'è
  (id 255) è il primo byte del contenuto: è il formato che legge `windows/internal/ie`. `fresche` false = la ricerca non è riuscita e l'elenco è quello di prima.
- `cercata`: risposta a `cerca`. `perche`: `limite`, `permesso`, `posizione`, `spento`.
- `sfondo`: l'app è passata in secondo piano (true) o è tornata davanti (false).
- `salute`: risposta a `salute`, con lo stesso `id`. I numeri sono quelli di Android (`BatteryManager`, `PowerManager`), i nomi li dà l'agente. Una parte che non si legge manca. Entro 10 secondi, se no
  l'analisi va avanti e lo scrive tra le misure non riuscite. Mai numeri di serie, né il nome dato al telefono.

**Dall'agente al guscio**

```json
{"tipo":"pronto","indirizzo":"http://127.0.0.1:28737/?k=3f…"}
{"tipo":"cerca","id":3}
{"tipo":"guarda","ogniMs":1000}
{"tipo":"salute","id":1}
```

- `pronto`: la pagina da aprire. La chiave vale una volta sola e diventa un cookie: **senza cookie ogni `/api/` risponde 403**, perché su Android la porta la vedono tutte le app.
- `cerca`: chiede `startScan()`. `guarda`: vuole `{"tipo":"wifi"}` ogni tot millisecondi; 0 = basta così. A riposo, con l'app davanti, `wifi` arriva ogni 2 secondi se è cambiato: è lui che dice la velocità
  del collegamento (`tx`), perché `rete` parte solo quando cambiano le reti e quel numero sarebbe vecchio.

## 5. Contratto guscio ⇄ pagina

`window.PolarisTelefono`, un `@JavascriptInterface` presente solo nell'app (la WebView apre solo le pagine dell'agente; gli altri indirizzi vanno al browser). Metodi:

| Metodo | Che cosa fa |
|---|---|
| `stato(): string` | JSON `{"modello","android","api","versione","posizione":"precisa\|approssimativa\|no","chiedibile":bool,"posizioneAccesa":bool,"rete":"wifi\|cavo\|mobile\|nessuna","predefinita":"wifi\|cavo\|mobile\|nessuna","misurata":bool}`; `chiedibile` false = Android non mostra più la richiesta, si passa dalle impostazioni |
| `chiediPosizione()` | la finestra di Android per il permesso |
| `impostazioni(quale)` | `posizione`, `app`, `wifi`, `spazio`, `batteria`, `sicurezza`, `sistema`; se il telefono non ha quella pagina si apre la prima delle Impostazioni |
| `salva(nome, tipo, base64): boolean` | la finestra di Android «Salva in…», poi scrive il file |
| `schermoAcceso(si)` | tiene acceso lo schermo durante una misura |
| `tema(scuro)` | colore delle barre di sistema |

Quando cambia qualcosa in `stato()` il guscio lancia sulla pagina l'evento `polaris-telefono`; dopo `salva` l'evento `polaris-salvato` con `detail` `{"esito":"salvato|annullato|errore","motivo":""}`.
Il tasto indietro: il guscio chiama `window.polarisIndietro?.()`; se la pagina risponde `true` ha chiuso lei qualcosa, se no l'app va in secondo piano.

## 6. La rete, sul telefono

- **Sempre dal Wi-Fi.** Se il Wi-Fi non ha Internet, Android manda il traffico sui dati mobili e la rete locale sembra vuota: proprio il guasto da cercare. Ogni socket dell'agente si lega alla scheda Wi-Fi
  (`SO_BINDTODEVICE`, un punto solo: `windows/internal/rete`). Dove il telefono lo rifiuta (`EPERM`, kernel vecchi) si va avanti senza solo se `predefinita` è il Wi-Fi; se no le misure della rete locale non partono,
  perché darebbero la diagnosi della rete sbagliata: «Il telefono sta usando i dati mobili: spegnili e ripeti l'analisi».
- **Nomi**: Android non ha `resolv.conf`; un solo risolutore per tutto l'agente, con i DNS di `rete`.
- **Ping**: ICMP senza privilegi (`SOCK_DGRAM`, `IPPROTO_ICMP`) con `IP_RECVERR`: percorso e MTU compresi.
- **Scansione**: un giro solo per tutti gli indirizzi. Un indirizzo vuoto dà l'errore `EHOSTUNREACH` dopo circa 3 secondi; chi non risponde e non dà errore c'è, ma tace. Un ping ogni 10 ms, gli errori letti di
  continuo, un secondo giro per chi dorme. Il kernel limita gli errori (1000 al secondo, raffica 50): oltre comparirebbero apparecchi che non esistono, e una prova con una /24 finta lo deve coprire.
- **Rapporto**: `agent.platform` = `android`, `agent.host` = modello, `agent.os` = «Android 16 (API 36)». Niente MAC, niente nome scelto dall'utente.
- Le letture del Wi-Fi in diretta restano fuori da Scan, rapporti, storico e localStorage, come sul PC.

## 7. Costruzione, firma, prove

- `scripts/build-android.sh` fa tutto su Linux con Java 17 o più e Go, senza SDK: aapt2 9.5.3, R8 9.6.1, apksig 9.5.3, le classi di Android da Robolectric (`android-all` 17), ognuno con la sua impronta SHA-256.
  Esce `build/STARNET-Polaris-<versione>-android.apk` con il suo `.sha256`.
- Firma v2 e v3 con la chiave indicata da `CHIAVE_FILE` e `CHIAVE_PW`. Senza, una **chiave di prova**: l'APK si installa, ma per passare alla versione definitiva va disinstallato. Nasce in quel momento, oppure
  resta nel file indicato da `CHIAVE_PROVA`, così ogni prova si installa sopra quella di prima e non si perdono stanze e storico.
  La chiave definitiva nasce una volta sola sul PC di Giovanni, mai nel repository.
- CI: `GOOS=android GOARCH=arm64 CGO_ENABLED=0 go vet ./...` con gli altri; un lavoro a parte che costruisce l'APK di prova e lo carica come artefatto.
- Prove senza telefono: l'agente su una /24 finta; il guscio vero in Robolectric con l'agente vero per Linux; la pagina vera in Chromium a 390×844 e 412×915 con il tocco.
- Prove sul telefono di Giovanni, in quest'ordine: 1) si apre; 2) analisi e scansione degli IP; 3) la stessa con il Wi-Fi senza Internet e i dati mobili accesi; 4) Wi-Fi in diretta camminando; 5) installazione con il «Blocco automatico» di Samsung.

## 8. Fuori da questa versione

Piantina da toccare, velocità verso il PC, reti a 32 bit, condivisione diretta (WhatsApp, posta), aggiornamenti automatici, Play Store, sensore ESP32.
