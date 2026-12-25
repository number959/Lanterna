# Quanto di Polaris per Windows si riusa su Android

25 dicembre 2026. Repository `number959/Lanterna`, ramo `ccr-9707df92-anhlv0`, letto al commit 500902a e solo letto. Il commit successivo, 93959b5, tocca solo
l'Avvio automatico e i documenti: non cambia niente di quanto segue. Le prove girano su copie, in questa cartella.

**Come leggere:** «provato» = l'ho fatto girare qui. «Dal codice» = l'ho letto nel file indicato. «Suppongo» = manca la prova.
Nessuna prova è stata fatta su un telefono vero: qui non ci sono SDK di Android, emulatore né telefono.

---

## 1. Conclusioni

1. **La strada più corta è la stessa interfaccia, con un adattamento per il telefono.** Non servono pagine nuove. A 390x844 e 412x915, con il tocco, le pagine
   passano già i controlli del progetto (28 + 52 a ogni formato: niente fuori schermo, niente testo tagliato, bersagli di almeno 44 px, contrasto). L'adattamento
   provato cambia circa 70 righe in 9 file; i 1319 test del progetto passano ancora.
2. **Anche l'agente si riusa: è la scoperta che cambia il progetto.** `docs/ANDROID.md` prevede di riscrivere le sonde in Kotlin. Ma l'agente Go è già separato da
   Windows e **si compila per Android così com'è**. Sono circa 7.100 righe di misure, commenti compresi, da non riscrivere (ping, percorso, DNS, UPnP, scansione degli IP, mDNS,
   nomi, certificati, mappa per stanza, diretta, velocità, lettura dei dati Wi-Fi grezzi).
3. **Provato dall'inizio alla fine, su Linux.** L'agente vero, con una «piattaforma telefono» di 178 righe e un ping senza privilegi di 129, in una rete finta di 10
   apparecchi e senza diritti di amministratore: analisi completa senza errori, scansione della /24 in 10,5 secondi, diagramma con 13 elementi, Wi-Fi in
   diretta, misura di una stanza. Tutto comandato a tocchi dalla pagina vera a 390x844.
4. **Il ponte non ha bisogno di porte aperte.** La WebView passa ogni richiesta a una funzione dell'agente nello stesso processo. Provato con Java 21: 48 righe,
   1000 richieste da 8 fili in 31 ms, il file più grande (2,6 MB) in 17-25 ms, nessun socket in ascolto.
5. **«L'interfaccia non cambia di una riga» non è vero**, per tre motivi: la WebView non consegna il corpo delle richieste POST (si aggira in un punto solo); circa
   45 frasi visibili dicono «PC» o «Windows»; tre pagine su dodici (Computer, Inventario, Trasferimento) sul telefono non servono.
6. **Il diagramma funziona anche senza MAC.** Tutto è legato all'indirizzo IP; il MAC aggiunge solo il produttore e il legame con l'access point. Nella prova ogni
   apparecchio è stato riconosciuto dal nome e dai servizi annunciati. Senza nomi né servizi restano «Dispositivo».
7. **Il diagramma è la parte da curare di più sul telefono.** Si apre leggibile (testo da 11 px) ma mostra 10 elementi su 17; intero il testo scende a 4,5 px, a 2,3
   px con 31 elementi. E il dito sulla mappa sposta la mappa, non la pagina: è una trappola di 440 px. Serve una vista a tutto schermo.
8. **Mappa per stanza, diretta e velocità si riusano per intero**, motore e pagine. Dal telefono mancano solo i pacchetti ripetuti. Il test di velocità sui dati
   mobili consuma traffico: va chiesta una conferma a parte.
9. **Le guide arrivano gratis**: testi, glossario, videoguide e voce registrata sono già nel pacchetto (2,8 MB di voce). Ogni guida nuova scritta in
   `core/src/guides/` esce su PC e telefono insieme.
10. **Una trappola da risolvere subito:** Go apre i socket da solo, senza passare dalla libreria di Android. Se il Wi-Fi non ha Internet il telefono può usare i dati
    mobili, e le misure uscirebbero dalla rete sbagliata, proprio nel caso che interessa. Ogni socket va legato alla rete Wi-Fi (funzione ufficiale, 13 punti in 11 file più il ping).
11. **Codice:** `android/` per il progetto Kotlin, `windows/telefono/` per la parte Go (i pacchetti `internal` si possono usare solo da dentro quel modulo). CI: un lavoro
    nuovo e separato che crea l'APK di prova, senza toccare il collaudo su Windows. L'APK va **nella stessa release**, mai in una release sua.
12. **Prima mossa consigliata:** un APK minimo su un telefono vero (pagina, ponte, ping), perché ciò che resta da provare è tutto lì: SELinux, permessi, fluidità.

---

## 2. Le sette domande

### 2.1 Le chiamate `api/*`

Partono tutte da `core/src/ui/api.ts` (927 righe), con indirizzi relativi. L'unica altra richiesta è `core/src/ui/audio/file.ts:11`, per i suoni inclusi.
Le funzioni che mancano rispondono 501 e **le pagine reggono**: provato visitandole tutte. Se si riusa l'agente Go, queste risposte non si riscrivono:
sono già in `windows/internal/server`.

| Chiamata | Che cosa risponde | Telefono |
|---|---|---|
| GET `api/info` | `{name, version, platform, host}`. Entro 1,5 s, se no parte la dimostrazione | **sì** |
| GET/POST `api/scan` | l'ultimo `Scan` (204 o 404 se non c'è) / ne avvia uno: 202 `{started}`, 409 `{error, busy}` se è già in corso | **sì** |
| GET `api/progress` | `{running, steps: [{id, label, state}], error?}`, chiesto ogni 400 ms | **sì** |
| GET `api/ping?target=` `gateway`, `internet`, `operatore`, `nomi` | `{target, ip, ms}`, con `ms` nullo se non risponde: è la pagina Monitor | **sì** |
| POST/GET `api/inventory` | **scansione degli IP**. Si avvia con `{authorized: true, subnet?}`; risponde `{running, phase, done, total, error?, result?}`. Solo reti private da /22 a /30 | **sì** |
| POST/GET/DELETE `api/wifi/survey` | misura di una stanza. Si avvia con `{room, seconds?, scan?}`; risponde `{running, room, progress, error, result}`: segnale ogni secondo, ping, cambi di access point | **sì** |
| POST/GET/DELETE `api/wifi/diretta`, POST `…/cerca` | Wi-Fi in diretta. `?dopo=N` dà solo le letture nuove: `{attiva, inizio, motivo?, scaduta?, letture, reti, cercato?}` | **sì** |
| POST/GET/DELETE `api/speedtest` | velocità con M-Lab, con `{consent: true}`: `{running, progress, error, result, waitSec, left}`. Una prova ogni 2 minuti, 10 al giorno (429 oltre) | **sì** |
| POST `api/storico` | da `{analisi, stelle}` ai giudizi delle analisi passate sulla stessa rete (striscia del tempo) | **sì**, ma oggi rifiuta: vedi 2.6 |
| POST `api/open` | apre pagine di Windows, sito o pannello del router | in piccola parte (Impostazioni, browser) |
| POST `api/reach`, POST/GET `api/certs`, `api/discover/snmp` | servizi raggiungibili, certificati, SNMP | facoltative: il codice Go c'è, qui non provate |
| `api/discover/l2`, `api/discover/ad` | annunci dello switch, Active Directory | no |
| `api/crashes`, `processes`, `win11/cpus`, `bench`, `space`, `defender`, `cpu/clock`, `sensors` | dati di Windows | no |
| `api/tools*` | cassetta degli attrezzi | no |
| `api/inventario*` (10), `api/trasferimento*` (circa 20) | inventario tecnico, copia dei dati, MEGA | no: da spegnere all'avvio |

**I corpi JSON passano da due funzioni sole** (`postJson`, riga 108, e `chiedi`, riga 794). Anche il salvataggio dei file è in un punto solo: `download()`, riga 867.

### 2.2 I campi dello Scan

Il contratto prevede già il telefono: `Platform` contiene `'android'` (`types.ts:10`), la fonte del Wi-Fi anche, e ogni campo è facoltativo.

| Gruppo | Telefono | Se manca |
|---|---|---|
| `agent`, `adapters` | sì, senza MAC e velocità della porta. Il server DHCP da Android 11 | obbligatori: senza, la pagina rifiuta l'analisi |
| `wifi`: rete, vicine, dati grezzi dello standard | sì, con permesso e posizione accesa | giudizio Wi-Fi assente. Con i permessi negati il testo sbaglia: vedi sotto |
| `gateway`: ping, porte, UPnP, pannello | sì, tranne il MAC | il router di casa e il suo access point escono come due elementi |
| `internet`: ping, percorso, MTU, HTTPS, velocità | sì, tutto: percorso e MTU compresi | area senza voto |
| `dns` | sì | area senza voto |
| `lan.neighbors` (tabella ARP) | **no**, da Android 10 | «Dispositivi visti di recente: 0». Si usa la scansione degli IP |
| `infra`: scansione, servizi, certificati, SNMP | sì | schede vuote con l'invito ad avviarle |
| `infra.discovery` switch e dominio | no | schede assenti |
| `firewall`, `pc` | no | stella «Computer» spenta |

**Il motore non si rompe mai.** Le aree senza dati restano senza voto e non entrano nella media. Con dati da telefono: 67 su 100, 16 azioni, nessun errore.

Tre comportamenti da correggere, visti nelle prove:
- **permessi negati:** scrive «0 a 2,4 GHz, 0 a 5 GHz» e «Il limite è il router», che non è vero;
- **solo dati mobili:** il router dell'operatore diventa «Router» della «Rete di questo PC». Il tipo di scheda «rete mobile» non esiste (`AdapterKind`, `types.ts:56`);
- **avanzamento:** i passi «carico» e «processi» finiscono in errore, perché l'elenco è quello di Windows (`collect.go:145-161`).

### 2.3 Il diagramma della rete

| File (in `core/src/`) | Righe | Compito |
|---|---|---|
| `engine/topology.ts` | 870 | dai dati agli elementi, alle zone e ai collegamenti |
| `engine/devicetype.ts` | 371 | riconosce il tipo di ogni apparecchio |
| `ui/netmap.tsx` | 1373 | mappa, tocco, pannello, percorsi, elenco |
| `ui/netmap-iso.ts`, `ui/isoart*.tsx` | 823 + disegni | posizioni e figure in prospettiva (SVG, non WebGL) |

**Dati che usa:** `adapters` e `gateway` per la propria rete; `infra.inventory` per gli apparecchi; `wifi` per l'access point; `internet.traceroute` per l'operatore.

**Con i soli IP, senza MAC: funziona, provato.** Il contratto lo prevede già per le sottoreti lontane. Che cosa cambia:

| Con la scansione ci sono… | Risultato provato |
|---|---|
| nomi, servizi annunciati (mDNS), UPnP | 9 su 9 riconosciuti: NAS, stampante, TV, Chromecast, telecamera, PC, portatile, access point, router |
| 31 apparecchi in 3 zone, quasi tutti con un nome | 3 senza tipo |
| solo indirizzi | 12 «Dispositivo» senza tipo: stessa forma, poca informazione |

Si perdono il produttore, l'avviso sul MAC casuale e l'unione tra router e access point (il router di casa compare con un secondo «Access point, dedotto»).

### 2.4 Stanze, velocità, diretta

| Funzione | Si riusa | Da adattare |
|---|---|---|
| **Mappa per stanza** | pagina (843 righe), motore (480), misura in Go. **Provata:** 15 letture, ping al router, giudizio | «Portatile aperto sul piano di lavoro» (`wifimap.tsx:446`), l'icona della posizione di Windows, i messaggi di `survey.go` |
| **Wi-Fi in diretta** (monitor) | lettura (141), motore (673), misura in Go. **Provata:** 7 letture, stelle vive | circa 12 frasi. Niente pacchetti ripetuti: la pagina regge. Le reti vicine si aggiornano ogni minuto, dentro il limite di 4 scansioni in 2 minuti |
| **Test di velocità** | pagina (631), motore (469), client M-Lab in Go. **Non provato** contro M-Lab, per scelta del progetto | conferma a parte se la rete è a consumo |

La mappa per stanza salva in `localStorage` e riconosce la rete da telefono, router e nome del Wi-Fi: nessun MAC necessario.

### 2.5 La prova a 390x844 e 412x915

Chromium con telefono emulato (tocco, dati dimostrativi, interfaccia non modificata). Foto di tutte le 12 pagine nei due formati.

**Che cosa non entra**
- Nessuna pagina esce dallo schermo.
- Tabelle dell'inventario e del «traffico passo passo»: più larghe, si scorrono di lato e la terza colonna è tagliata.
- Diagramma: 354x440 px. Il titolo della zona è tagliato a sinistra all'apertura.
- Pagine molto lunghe: Guida 20.555 px, Piano 5.141, Panoramica 4.651, Rete locale 4.539.
- A 390x844 «Apri il piano d'azione» finisce contro la barra in basso; a 412x915 no.

**Che cosa non si tocca bene**

| Mappa | Bersagli | Testo degli IP | Visibili |
|---|---|---|---|
| all'apertura | 74x68 px | 11,2 px | 10 su 17 |
| intera, 17 elementi | 30x27 px | 4,5 px | tutti, illeggibili |
| intera, 31 elementi | 15x14 px | 2,3 px | tutti, illeggibili |

- Un dito sulla mappa la sposta e **la pagina non scorre** (`touch-action: none`, `styles.css:1369`).
- La barra in basso è un pulsante unico, largo quanto lo schermo: si tocca bene.

**Fluidità del cielo WebGL.** Qui la scheda grafica è finta, quindi il numero di fotogrammi con il disegno non vale per un telefono. Vale il lavoro del processore:

| Solo lavoro della pagina | 390x844 | 412x915 |
|---|---|---|
| processore intero | 60 al secondo; 1,5-3,0 ms a fotogramma | 60 al secondo; 1,5-3,2 ms |
| processore rallentato 4 volte | 46-58 al secondo; 6,8-10,8 ms | 47-55 al secondo; 7,3-11,0 ms |
| prima schermata pronta | 0,6 s (1,4 s rallentato) | 0,5 s (1,4 s rallentato) |

Il disegno chiede poco: 13 chiamate, 13-17 mila punti, 1,2-1,4 milioni di pixel, 130-220 kB per fotogramma. La «grafica leggera» si accende da sola quando il disegno
è lento, ma misura 90 fotogrammi e su un telefono molto lento arriva tardi: con il processore rallentato 4 volte, in 3 prove su 4 dopo 9 secondi non era ancora accesa.

**Peso**

| Che cosa | Dimensione |
|---|---|
| JavaScript | 2,57 MB (859 kB compresso) |
| fogli di stile e caratteri | 0,13 + 0,27 MB |
| voce delle videoguide (147 file) | 2,79 MB |
| musica e suoni (4 file) | 1,26 MB |
| **tutta l'interfaccia** | **7,05 MB** |
| agente per telefoni a 64 bit, con l'interfaccia dentro | 19,3 MB (10,1 MB compresso) |

Memoria JavaScript: 24-42 MB in uso.

### 2.6 La strada più corta

**Stessa interfaccia adattata, stesso agente, un guscio Kotlin sottile.**

```
WebView ── shouldInterceptRequest ──> Kotlin ── una funzione JNI ──> agente Go (stesso processo)
                                        │                              ├─ pagine incluse nell'agente
                                        ├─ Wi-Fi, schede, permessi ──> ├─ ping, percorso, IP, mDNS, stanze, velocità
                                        └─ salva, condividi, stampa    └─ stesso Scan di Windows
```

| Strada | Da scrivere | Giudizio |
|---|---|---|
| **A. Stessa interfaccia + agente Go** | circa 70 righe provate, più frasi e mappa; Go 355 righe; Kotlin: attività, permessi, Wi-Fi, salvataggi | **consigliata**: provata in gran parte |
| B. Stessa interfaccia + sonde in Kotlin (`docs/ANDROID.md`) | circa 7.100 righe di misure da riscrivere e tenere uguali | due programmi da mantenere |
| C. Pagine nuove più semplici | testi, schede, menu, prove e disegno a stelle una seconda volta | pagine più corte, ma ogni modifica futura va fatta due volte. Il disegno unico è già approvato. Per accorciare basta tenere chiuse le schede |

**File da toccare**

| File | Che cosa | Stato |
|---|---|---|
| `core/src/ui/telefono.ts` (nuovo, 8 righe) | interruttore unico: `TELEFONO`, `QUI` («PC» o «telefono»), `PAGINE` | provato |
| `core/src/ui/api.ts` | corpo anche nell'intestazione `X-Corpo`; `download()` verso il salvataggio di Android | corpo provato |
| `core/src/ui/App.tsx`, `ui/cielo/menu.tsx` | 9 pagine invece di 12; niente inventario e trasferimento | provato |
| `core/src/engine/topology.ts` | «questo telefono», figura del telefono; niente router finto con i dati mobili | prima parte provata |
| `ui/netmap.tsx`, `ui/infra.tsx`, `ui/cielo/fogli.tsx`, `ui/cielo/stelle.ts` | parole | provato in parte |
| `ui/netmap.tsx`, `ui/styles.css:1369` | mappa a tutto schermo, scorrimento della pagina | da fare |
| `ui/cielo/stelle.ts:433-438` | quarta stella della Panoramica: «Computer» sul telefono resta spenta | **da decidere** (proposta: «Wi-Fi») |
| `engine/diretta.ts`, `engine/survey.ts`, `engine/analyze.ts`, `ui/wifimap.tsx`, `ui/views.tsx`, `ui/cielo/frasi.ts`, `tools.ts` | circa 45 frasi e il messaggio sui permessi | da fare |
| `ui/document.tsx:50` | stampa con il servizio di Android | da fare |
| `ui/fx.ts` | grafica leggera prima, sui telefoni lenti | dopo la prova su un telefono |
| `core/src/guides/uso.ts`, `wifi.ts` | come si usa l'app; il resto delle guide resta uguale | da fare |
| `core/test/`, `core/prove/cielo.cjs` | un test dell'interruttore; prove con `?telefono` | da fare |
| `windows/internal/collect/collect.go` | piattaforma (provata); passi di Windows; messaggio alla riga 306 | in parte |
| `windows/internal/server/server.go:822` | piattaforma (provata); nome del telefono: `os.Hostname` non basta | in parte |
| `windows/internal/server/storico.go:17,46` | oggi risponde 403 senza la chiave della finestra e riconosce la rete dal MAC del router: sul telefono serve un'altra sigla (nome del Wi-Fi e IP del router) | da fare |
| `probe/ports.go`, `upnp.go`, `dns.go`, `web.go`, `collect.go:102`, `infra.go:66`, `netbios.go:160`, `multicast.go:47`, `certs.go:77`, `speedtest/locate.go`, `ndt7.go` | legare i socket alla rete Wi-Fi | da fare |
| `docs/ANDROID.md` | le correzioni qui sotto | da fare |

**Che cosa correggere in `docs/ANDROID.md`**
- «L'interfaccia non cambia di una riga»: vedi la conclusione 5.
- Percorso con `/system/bin/ping`: non serve. Lo stesso socket ICMP senza privilegi legge anche i router di passaggio (provato su Linux).
- «Nessun MTU con bit DF affidabile»: su Linux è provato il contrario, 1492 su una linea impostata a 1492.
- Lettura dei dati Wi-Fi grezzi: niente versione in Kotlin, si usa `windows/internal/ie`.
- Dispositivi in rete: manca la scansione degli IP, che serve al diagramma.
- Permessi: manca `ACCESS_LOCAL_NETWORK` di Android 17.
- `getMtu()` risponde 0 quando il valore è quello normale: 0 non è un MTU, va lasciato vuoto.

**Scelte da fare**
- *Ponte.* Consigliato: libreria Go (`-buildmode=c-shared`) con una funzione JNI, provata qui con Java. Serve l'NDK, nessuna dipendenza nuova. Alternativa:
  `gomobile bind`, ufficiale, ma aggiunge un modulo. Da evitare una porta su 127.0.0.1: la raggiungerebbero le altre app, e ci passano nome e posizione del Wi-Fi.
- *Ritmo della scansione.* Con gli 8 posti di oggi la /24 ha richiesto 23,3 s; con 24 posti, allo stesso ritmo di 30 richieste al secondo, 10,2-10,5 s.
- *Versione di Android dichiarata.* Dalla 37 (Android 17) serve il permesso `ACCESS_LOCAL_NETWORK`: conviene prevederlo subito, con la spiegazione prima della richiesta.
- *Librerie Android.* Le pagine le dà l'agente, quindi `androidx.webkit` può non servire. Serve solo se i file si salvano con `addWebMessageListener`.

### 2.7 Dove mettere il codice e la CI

```
android/                    progetto Gradle e Kotlin: attività, WebView, permessi, Wi-Fi, salvataggi
windows/telefono/           Go: piattaforma, radio, ping senza privilegi, ponte (con i loro test)
scripts/build-android.sh    interfaccia → agente per arm64 (e x86_64 per l'emulatore) → APK
```

La parte Go sta sotto `windows/` per forza: Go permette di usare i pacchetti `internal` solo dall'interno dello stesso ramo di cartelle.

**Aggiunte alla CI**

1. In «Test e build (Linux)», dopo le altre righe di `go vet`. Provata qui sul modulo intero non modificato, senza errori:
   ```yaml
   GOOS=android GOARCH=arm64 CGO_ENABLED=0 go vet ./...   # nella cartella windows/
   ```
   Il ping senza privilegi si prova con `go test` su Linux: è lo stesso socket. Serve `net.ipv4.ping_group_range` aperto, com'è qui; se è chiuso il test si salta e lo dice.
2. Un lavoro nuovo, che non blocca il collaudo su Windows:
   ```yaml
   android:
     name: App Android (APK di prova)
     runs-on: ubuntu-24.04
     steps:
       - uses: actions/checkout@v4
       - uses: actions/setup-node@v4      # come in test-build
       - uses: actions/setup-go@v5        # come in test-build
       - uses: actions/setup-java@v4
         with: { distribution: temurin, java-version: 17 }
       - run: scripts/build-android.sh
       - run: ./gradlew --no-daemon testDebugUnitTest lintDebug assembleDebug
         working-directory: android
       - uses: actions/upload-artifact@v4
         with: { name: STARNET-Polaris-android, path: 'android/app/build/outputs/apk/debug/*.apk' }
   ```
3. Facoltativo: `cielo.cjs misure` e `fogli` a 390x844 e 412x915. Oggi la CI non le esegue, a nessun formato.

**Le regole di CLAUDE.md, una per una**

| Regola | Come si rispetta |
|---|---|
| dipendenze di almeno 14 giorni | plugin Android 9.5.3 (25/11/2026), con Gradle 9.6.0 e Java 17; `androidx.webkit` 1.18.0 (21/10/2026) se serve |
| `THIRD_PARTY_NOTICES.md` generato | l'agente per telefono usa 5 moduli, **tutti già nell'elenco**. `scripts/notices.sh` va esteso solo se entrano librerie Android |
| tipi uguali in Go e TypeScript | nessun campo nuovo obbligatorio; la rete mobile vuole un tipo di scheda, da tutti e due i lati |
| pacchetti prodotti fuori dal repository | in `.gitignore`: `android/.gradle/`, `android/**/build/`, `android/local.properties`, `*.jks`, `*.keystore`, `*.apk`, `jniLibs/` |
| penna USB | sceglie il file per **nome esatto** (`Github.cs`, ramo della penna): un APK in più nella stessa release non la disturba. Una release con il solo APK, se diventa Latest, **la rompe** |
| tag solo `v<X.Y.Z>` | l'APK segue la versione di Polaris |
| privacy | le letture in diretta non vanno in archivio, come su Windows. Nome e BSSID del Wi-Fi restano nel telefono, salvo i rapporti che l'utente salva |
| pubblicazione | APK di prova nella CI; quello firmato solo quando lo decide STARNET. La chiave di firma mai nel repository |

---

## 3. I fatti, con le fonti

### 3.1 Dal codice e dalle prove

| Fatto | Dove |
|---|---|
| L'agente è fatto per compilarsi fuori da Windows | `windows/internal/winapi/winapi.go`: «Sugli altri sistemi le funzioni restituiscono ErrUnsupported, così il resto del programma (e i test) compila ovunque.» |
| L'agente intero, non modificato, si compila per Android arm64 | provato: `GOOS=android GOARCH=arm64 CGO_ENABLED=0 go build ./cmd/lanterna`, 21,1 MB. Per arm a 32 bit e x86_64 serve l'NDK: «requires external (cgo) linking, but cgo is not enabled» |
| Inventario senza MAC già previsto | `core/src/engine/types.ts`, su `remote`: «solo ping, DNS inverso e NetBIOS, senza MAC (la tabella ARP non arriva oltre il router)» |
| L'agente non elenca mai le schede con Go | nessun `net.Interfaces` fuori dai file di Windows: il divieto di Android 11 non lo tocca |
| La copia adattata passa i test | provato: `Test Files 65 passed (65)`, `Tests 1319 passed (1319)`; `go test` di 5 pacchetti |
| Analisi vera senza privilegi | provato: `errors: []`, 5,0 s, ping 20 su 20, percorso 192.168.1.1 → 100.64.0.1 → 1.1.1.1, MTU 1492 |
| La penna cerca il nome esatto | `launcher/src/Github.cs`, ramo `penna-starnet`: «if (n == t.File) zip = a;» |

### 3.2 Dalle pagine ufficiali

| Fatto | Pagina (aggiornata al) | Frase |
|---|---|---|
| La richiesta intercettata non ha il corpo | [WebResourceRequest](https://developer.android.com/reference/android/webkit/WebResourceRequest) (17/12/2026) | elenca solo `getMethod`, `getRequestHeaders`, `getUrl`, `hasGesture`, `isForMainFrame`, `isRedirect` |
| Le intestazioni invece passano | stessa pagina | «Gets the headers associated with the request.» |
| L'intercettazione non è sul filo dell'interfaccia | [WebViewClient](https://developer.android.com/reference/android/webkit/WebViewClient) (17/12/2026) | «This method is called on a thread other than the UI thread»; non vale per gli indirizzi `blob:` |
| Codici ammessi nella risposta | [WebResourceResponse](https://developer.android.com/reference/android/webkit/WebResourceResponse) (17/12/2026) | «the status code needs to be in the ranges [100, 299], [400, 599].» |
| La tabella ARP non si legge | [Android 10, privacy](https://developer.android.com/about/versions/10/privacy/changes) (24/12/2026) | «On devices that run Android 10 or higher, apps cannot access /proc/net» |
| Niente MAC, neanche il proprio | [Identificatori](https://developer.android.com/identity/user-data-ids) (24/12/2026) | «NetworkInterface.getHardwareAddress() returns null for every interface.» |
| Il ping senza privilegi è permesso alle app | [AOSP, net.te](https://android.googlesource.com/platform/system/sepolicy/+/refs/heads/main/private/net.te) | «allow netdomain self:{ icmp_socket udp_socket rawip_socket } create_socket_perms;» |
| Android 17 chiede un permesso per la rete locale | [Local network](https://developer.android.com/privacy-and-security/local-network-permission) (4/12/2026) | «local network protections are enforced for apps targeting Android 17 or higher.» |
| Legare il processo a una rete agisce sulla funzione `socket()` della libreria | [AOSP, NetdClient.cpp](https://android.googlesource.com/platform/system/netd/+/refs/heads/main/client/NetdClient.cpp) | «HOOK_ON_FUNC(function, libcSocket, netdClientSocket);» |
| Un singolo socket si lega così | [NDK, networking](https://developer.android.com/ndk/reference/group/networking) (1/12/2026) | «Set the network to be used by the given socket file descriptor.» |
| MTU e server DHCP | [LinkProperties](https://developer.android.com/reference/android/net/LinkProperties) (17/12/2026) | «Note that if the default is being used this will return 0.»; `getDhcpServerAddress`: «Added in API level 30» |
| Rete a consumo | [ConnectivityManager](https://developer.android.com/reference/android/net/ConnectivityManager) (17/12/2026) | «You should check this before doing large data transfers, and warn the user» |
| `localStorage` va acceso | [WebSettings](https://developer.android.com/reference/android/webkit/WebSettings) (17/12/2026) | «Sets whether the DOM storage API is enabled. The default value is false.» |
| La musica vuole un tocco, se non si cambia | stessa pagina | «Sets whether the WebView requires a user gesture to play media. The default is true.» |
| L'importazione di un file va scritta | [WebChromeClient](https://developer.android.com/reference/android/webkit/WebChromeClient) (17/12/2026) | «The default behavior is that WebView will cancel all file requests.» |
| L'app sta sotto le barre del telefono | [Android 16](https://developer.android.com/about/versions/16/behavior-changes-16) (24/12/2026) | «your app can't opt-out of going edge-to-edge.» |
| La WebView si aggiorna da sola | [WebView, Chrome](https://developer.chrome.com/docs/webview) (18/12/2024) | «WebView auto-updates for mobile devices.» |
| La pagina vuole la WebView 111 o successiva | [color-mix](https://developer.chrome.com/docs/css-ui/css-color-mix) (30/1/2023) | tabella dei browser: Chrome 111. Gli altri requisiti sono più bassi (105 per `@container` e `:has()`, 108 per `svh`) |
| Librerie a 16 KB, per il Play Store | [Page sizes](https://developer.android.com/guide/practices/page-sizes) (9/12/2026) | «all apps targeting Android 15 (API level 35) and higher must support 16 KB memory page sizes on 64-bit devices on Google Play». L'eseguibile Go è già allineato a 64 KB; la libreria fatta con l'NDK va controllata |
| `gomobile` produce una libreria Android | [gomobile](https://pkg.go.dev/golang.org/x/mobile/cmd/gomobile) (10/12/2026) | «For -target android, the bind command produces an AAR» |
| Plugin Android 9.5 | [AGP 9.5](https://developer.android.com/build/releases/agp-9-5-0-release-notes) (24/12/2026) | «The maximum API level that Android Gradle plugin 9.5 supports is API level 37.» Gradle 9.6.0, JDK 17, NDK 28.2 |

---

## 4. Limiti

- **Niente telefono vero.** Rete, ponte e pagina sono provati su Linux e Chromium. Android ha le stesse chiamate di sistema, ma aggiunge SELinux, permessi, risparmio
  energetico e la grafica del telefono.
- **Dati Wi-Fi finti.** Segnale e reti venivano da un file, come li manderebbe Kotlin. La parte Kotlin non è scritta.
- **Rete di prova senza ritardi.** I ping durano centesimi di millisecondo. I tempi della scansione sono invece realistici: dipendono dal ritmo e da chi non risponde.
- **Frasi contate, non riscritte.** Circa 45 da adattare fra quelle che si vedono sul telefono; nei file indicati le righe che nominano PC o Windows sono 151, molte su pagine che
  il telefono non apre.
- **Salvataggio, stampa e apertura di pagine** vanno scritti per Android: gli indirizzi `blob:` non arrivano all'intercettazione.
- **Senza permessi la pagina Wi-Fi** nelle foto `foto/390-senza` mostra una diretta dimostrativa: per quella sola pagina non sono indicative.

## 5. Che cosa non si è potuto verificare

1. Ping senza privilegi, percorso e MTU su un telefono: la regola di SELinux lo permette, la prova manca.
2. Fluidità vera e consumo di batteria del cielo WebGL.
3. L'APK: non costruito. L'SDK chiede di accettare una licenza, che qui non potevo accettare.
4. Se la macchina `ubuntu-24.04` della CI ha già SDK e NDK di Android, e quale versione di `setup-java` usare: le pagine sono su GitHub, che non potevo aprire.
5. Certificati: Go legge `/system/etc/security/cacerts`. Se sui telefoni recenti quell'elenco è aggiornato non è verificato.
6. Che Go ignori la rete scelta per il processo è una **deduzione**: Android aggancia la funzione della libreria, Go chiama direttamente il sistema. Va provato con il Wi-Fi senza
   Internet e i dati mobili accesi.
7. Voce, musica e videoguide dentro la WebView; `window.print()`.
8. Il test di velocità dal telefono contro M-Lab.
9. Se `X-Corpo` ha un limite di lunghezza nella WebView. I corpi usati dal telefono sono piccoli, sotto pochi kB.

---

## 6. Le prove: dove sono e come si ripetono

Tutto in `ricerca/riuso/` (cartella temporanea: quello che serve va copiato).

| Che cosa | File |
|---|---|
| **Adattamento provato, pronto da applicare** | `adattamento-prova.patch` (interfaccia e 2 file Go) |
| Prototipo Go: piattaforma e radio, ping, ponte | `agente/windows/cmd/telefono/main.go`, `ping_linux.go`, `ponte.go` |
| Prova del ponte da Java | `prove/ponte/Ponte.java`; esito in `ponte.txt` |
| Agente vero con la pagina a 390x844 | `foto/foglio-vero-1.png`, `foto/foglio-vero-2.png`; esito in `vero.txt` |
| Tutte le pagine con dati dimostrativi | `foto/390/`, `foto/412/`; riassunti `foto/foglio-390-1.png`, `-2`, `-3`, `foto/foglio-412.png` |
| Diagramma a tocchi | `foto/foglio-mappa.png` |
| Fluidità | `fluido-390-solojs-scarico.txt`, `fluido-412-solojs.txt`, `fluido-390.txt` |
| Chiamate fatte visitando le pagine | `chiamate-telefono.txt` |

```bash
cd ricerca/riuso/prove && export NODE_PATH=$(npm root -g)
unshare -n -m -p -f --mount-proc bash rete.sh bash $PWD/vero.sh     # rete finta, agente vero, pagina comandata a tocchi
SOLO_JS=1 node fluido.cjs 390 844 3                                 # solo lavoro del processore
```

Il prototipo è codice di prova: dati da un file, nessun test suo. Va riscritto con i test, non copiato così com'è.
