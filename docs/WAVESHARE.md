# STARNET Polaris per lo schermo Waveshare

**Stato (26/12/2026): costruita e mai provata sulla scheda**, che arriva verso il 27 gennaio 2027. È per la **ESP32-C5-Touch-LCD-3.5** di Waveshare: schermo da 3,5 pollici
(320 x 480, si tocca), Wi-Fi a 2,4 e 5 GHz, altoparlante, orologio, batteria in alcune versioni. Il disegno è quello scelto da Giovanni il 26/12 fra le proposte (1, 2, 3, 4 e 5).

Si tiene in mano e si cammina: dice come arriva il Wi-Fi in quel punto, e perché. **Ascolta soltanto gli annunci delle reti: non trasmette, non entra nelle reti, non salva niente.**
Spenta, dimentica tutto.

## Le pagine

| Pagina | Come ci si arriva | Che cosa dice |
|---|---|---|
| Apertura | all'accensione | la polvere si stringe e diventa la stella, e suona «Artemis»: cinque secondi di immagini, undici di musica. Un tocco la salta, e la musica sfuma in un secondo |
| Prima di cominciare | subito dopo | si usa solo su reti proprie o di chi ha dato il permesso: finché non si conferma, la radio non ascolta |
| Che rete seguiamo? | dopo la conferma, o toccando il nome in alto | le reti sentite, dalla più forte. Lo stesso nome a 2,4 e a 5 GHz sono due righe |
| La stella | è la prima pagina | quattro risposte (Segnale, Canale, Rumore, Disturbi) e una frase: che cosa succede e che cosa fare |
| Orbita | stella Segnale | il segnale mentre si cammina: più è debole, più si va lontano. La scia tiene 40 secondi, con il dito si torna indietro, e si può ascoltare |
| Arco dei canali | stella Canale | i canali delle due bande da girare con il pollice: più polvere, più affollato. Dice quale è il più libero |
| Rumore | stella Rumore | di quanto il segnale supera il rumore: è questo che decide la velocità |
| Scia del passo | stella Disturbi | il tempo che scende: dove la scia si dirada si perdono annunci, una riga corallo è una disconnessione sospetta (più di 20 ordini in dieci secondi), e se dura restano i puntini lungo il bordo. Un tocco segna la stanza |
| Le stanze | «Le stanze», in basso | si tiene premuto, si sta fermi otto secondi e nasce una stella: più è lontana, più lì il segnale è debole. Se la rete si sente per meno di metà del tempo non nasce, e la pagina lo dice. Fino a dodici; «Togli» chiede conferma |
| Che ore sono? | l'ora in alto a sinistra | si regola a tocchi; la tiene il chip dell'orologio |
| Le spiegazioni | il «?» in alto a destra, in ogni pagina che misura qualcosa | che cos'è, come si legge e che cosa fare, in una schermata. Per segnale, canale e rumore c'è la scala dei giudizi, con «adesso» accanto a quello di quel momento. Si chiude dovunque si tocchi, e intanto l'ascolto continua |

Soglie e parole dei giudizi sono quelle di Polaris (`SCALE` in `core/src/engine/diretta.ts`), le regole sui canali quelle di `core/src/engine/wifi.ts`: `core/test/waveshare.test.ts` controlla
che non si separino.

## Dove sta che cosa

| Parte | Dove | Che cosa fa |
|---|---|---|
| Nucleo | `waveshare/nucleo/` | tutta l'app in C11, senza ESP-IDF, senza virgola mobile e senza memoria dinamica: `aria` (dalle trame ai numeri), `turni` (quale canale ascoltare), `giudizi`, `app` (pagine, dito e, nella tabella `SPIEGA`, le spiegazioni), `segni` e `tela` (il disegno, a strisce), `suono`, `musica` (una tabella di campioni) |
| Aria finta | `waveshare/nucleo/finta.c` | 29 access point inventati che mandano trame 802.11 vere. Serve a prove, foto e pagina; sulla scheda non c'è |
| Scheda | `waveshare/main/` | schermo, dito, espansore, batteria, orologio, altoparlante, radio: un file ciascuno. I piedini sono in `piedini.h`, con la fonte |
| Pagina da toccare | `waveshare/pagina/` | lo stesso nucleo compilato per il browser, in un file HTML solo |
| Musica | `scripts/musica/scheda.py` | taglia da «Artemis» il pezzo dell'accensione e scrive `musica.c` e `musica.h`: undici secondi a un canale e 16 kHz, 361 KB. Il brano intero non sta nel repository |
| Tabelle | `waveshare/caratteri/` | `genera.py` ricava i caratteri da Inter e Saira, `luci.py` le luci e i granelli dentro la stella, dal tracciato del marchio |
| Prove | `waveshare/prove/` | `prova.sh` (gcc, con i controlli sulla memoria), `foto.sh` (pagine e filmati da un copione), `pagina.cjs` (la pagina in Chromium), `solo_ascolto.sh` |

## Costruire e provare

```sh
waveshare/prove/prova.sh           # tutte le prove del nucleo: basta gcc
waveshare/prove/solo_ascolto.sh    # ferma tutto se nel programma compare una funzione che trasmette
waveshare/pagina/monta.sh          # la pagina da toccare: serve clang con il bersaglio wasm32
scripts/build-waveshare.sh         # il programma per la scheda: serve ESP-IDF 5.5.4
```

Esce `build/STARNET-Polaris-Waveshare-<versione>.bin`, un file solo, con il suo `.sha256` e le licenze di quello che c'è dentro. `waveshare/prove/qemu/misura.sh` conta le istruzioni di
un'immagine su un ESP32-C3 simulato e controlla che i punti siano gli stessi di gcc.

**La musica** è «Artemis» di Scott Buckley, [www.scottbuckley.com.au](https://www.scottbuckley.com.au/library/artemis/), con licenza
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.it): qui è tagliata, sfumata, a un canale e a 16 kHz. Il credito sta nell'apertura, nelle licenze che accompagnano il programma e
nella pagina di prova: non si toglie.

## Metterla sulla scheda

1. Collega la scheda al PC con un cavo USB-C che porti anche i dati.
2. Con Edge o Chrome apri la pagina di Espressif, chi fa il chip: `https://espressif.github.io/esptool-js/`. Premi «Connect» e scegli la porta (di solito «USB JTAG/serial debug unit»).
3. In «Flash Address» scrivi `0x0`, con «File» scegli il `.bin` e premi «Program». Alla fine stacca e riattacca il cavo.
4. Se la porta non compare, tieni premuto BOOT mentre colleghi il cavo.

Da riga di comando: `python -m esptool --chip esp32c5 --port COMx write_flash 0x0 <file>.bin`. Il programma di fabbrica si rimette allo stesso modo: è nel repository di Waveshare
(`waveshareteam/ESP32-C5-Touch-LCD-3.5`), cartella `firmware`.

**Accendere e spegnere.** PWR breve per accendere (se non parte, tienilo due secondi), PWR tenuto premuto 4-6 secondi per spegnere. Lo fa il chip della batteria, senza il programma.

## Se un pezzo non risponde

Il controllo si fa all'accensione. La frase compare nella pagina del permesso, sulla stella e sulla seriale; se i guasti sono più di uno si dice il più grave.

| Frase | Che cosa succede |
|---|---|
| «Lo schermo non parte.», «Il chip di schermo e luce non risponde.» | resta buio: si legge solo sulla seriale |
| «La radio non parte.» | l'elenco delle reti resta vuoto |
| «Il vetro non sente il dito.» | ci si ferma al permesso, e la radio non ascolta |
| «La batteria non si legge.» | al posto della percentuale c'è «USB», come sulle versioni senza batteria |
| «L’orologio non risponde.» | al posto dell'ora c'è «Ora». Se è solo da regolare c'è «Ora» senza la frase |
| «L’altoparlante non risponde.» | mancano la musica e «Ascolta» |

**La batteria** si carica come con il programma di fabbrica: 200 mA, fino a 4,1 V. È l'unica cosa che si scrive nel suo chip; le tensioni della scheda non si toccano.

## La radio: che cosa è sicuro e che cosa no

- **Nel programma non c'è nessuna funzione che trasmette**: `solo_ascolto.sh` lo controlla a ogni prova. La modalità è `WIFI_MODE_NULL`, quella che Espressif indica per chi ascolta soltanto, e la
  potenza è comunque al minimo. Espressif non scrive però da nessuna parte che il chip non emetta mai niente da solo: per dirlo con certezza serve uno strumento che lo misuri.
- Si tengono solo gli annunci (beacon e risposte alle ricerche) e il **conto** degli ordini di disconnessione. Le trame dei dispositivi si scartano senza guardarle e nessun indirizzo si mostra.
- **Una radio sola, un canale per volta**: segue la rete per 880 millesimi di secondo ogni secondo, il resto lo passa su un altro canale. Se la rete tace da tre secondi la cerca
  più in fretta: tutti i canali in dieci secondi. Gli annunci persi si contano solo mentre ascolta quello giusto.
- **Il rumore** lo dice il chip, e la sua unità sul C5 non è documentata: Polaris la legge come dBm e scarta i valori impossibili. Va confrontato con uno strumento prima di fidarsi.
- Una rete a 80 o 160 MHz si ascolta sul suo canale principale, dove manda gli annunci.

## Da controllare con la scheda in mano, in quest'ordine

1. Lo schermo si accende con i colori giusti e il testo dritto; il dito risponde dove si tocca, anche agli angoli. PWR la spegne e la riaccende, con e senza cavo.
2. Compaiono le reti a 2,4 GHz e quelle a 5 GHz, anche sui canali 52-64 e 100-140. Se a 5 GHz non arriva niente, il sospetto è una segnalazione sul C5: il tipo delle trame può essere sbagliato, e
   il filtro le scarterebbe.
3. Fermi a due metri dall'access point per un minuto: quanti annunci si perdono? Ci si aspetta quasi zero.
4. Il segnale accanto a quello di un telefono e di un PC nello stesso punto: qualche dB di differenza è normale.
5. Il rumore: fra −100 e −85 dBm, e sale accendendo un forno a microonde.
6. Le immagini al secondo (le scrive sulla seriale USB ogni 10 secondi): se ne aspettano 20, il massimo è 21 perché una intera ci mette 46 millesimi ad arrivare allo schermo. Poi la
   memoria libera (se ne aspettano una quarantina di KB) e quanto dura la batteria.
7. L'altoparlante: la musica dell'accensione (volume, disturbi, e se l'accordo fiorisce quando si accende la stella), poi «Ascolta».
