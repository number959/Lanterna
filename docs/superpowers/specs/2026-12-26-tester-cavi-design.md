# Tester dei cavi: progetto

Del 26/12/2026, chiesto da Giovanni il 25/12 («l'analisi dei cavi via dispositivo bluetooth o se addirittura è possibile crearlo da noi»). **Niente è stato
costruito**: qui ci sono scelta, schema, pezzi e anteprima. Che cosa comprare lo decide lui. Parte dalla ricerca `2026-12-25-ricerche/cavi.md` e dalle sue
correzioni in `verifiche.md`; dove i valori sono diversi, valgono questi.

Pagina con l'anteprima, lo schema e i prezzi: «Tester dei cavi», <https://claude.ai/artifact/VbJhJTSvSNWjTnZEKhbgkw>.

## La scelta

| | Il nostro | Pockethernet 2 |
|---|---|---|
| Costo, spedizione compresa | 33,93 €, oltre allo schermo già ordinato | 260,90 € con partita IVA europea, 318,30 € da privato |
| Fili interrotti, scambiati, in corto; corrente nel cavo | sì | sì |
| Coppie divise; distanza dal guasto | no | sì; di solito entro 25 cm fino a 10 m, poi 3 % + 25 cm |
| Esito | sullo schermo in mano | sul telefono via Bluetooth, con rapporto PDF, CSV e JSON |

Consiglio: per lavorare subito il Pockethernet 2, l'unico dei due che dice **dove** è il guasto. Il nostro è un di più che costa poco. Nessuno dei due certifica un
impianto. Un tester di base si trova a 15,33 €.

Se arriva il Pockethernet: Polaris legge il suo file JSON (`format: "pockethernet-report"`, `version: 2`, schema MIT su <https://pockethernet.com/schema/>; l'esempio
pubblicato rispetta lo schema, provato il 26/12). Il file contiene cliente, sede, IP e MAC: è un dato personale e non fidato, da trattare come l'inventario.

## Il circuito

```
EXIO8..15 --[100 kΩ]--+-- filo 1..8, presa RJ45 ==== cavo ==== presa RJ45 --[33k 39k 47k 56k 68k 82k 100k 120k]--+ centro comune,
                      |                                                                                           | legato a nient'altro
                      +--[100 kΩ]-- ingresso ADS1015 (0x48: fili 1-4; 0x49: fili 5-8)
3,3 V --[Zener 3,3 V, fascia verso i 3,3 V]-- massa
```

| Filo (T568B) | Connettore J3 | Convertitore | Resistenza in fondo |
|---|---|---|---|
| 1 bianco-arancio | 6, EXIO8 | A, A0 | 33 kΩ |
| 2 arancio | 8, EXIO9 | A, A1 | 39 kΩ |
| 3 bianco-verde | 10, EXIO10 | A, A2 | 47 kΩ |
| 4 blu | 12, EXIO11 | A, A3 | 56 kΩ |
| 5 bianco-blu | 14, EXIO12 | B, A0 | 68 kΩ |
| 6 verde | 16, EXIO13 | B, A1 | 82 kΩ |
| 7 bianco-marrone | 18, EXIO14 | B, A2 | 100 kΩ |
| 8 marrone | 20, EXIO15 | B, A3 | 120 kΩ |

Moduli: 3,3 V dal piedino 31 (o 32), massa dal 29 (o 30), SDA 27, SCL 25. Schema ufficiale `ESP32-C5-Touch-LCD-3.5.pdf` del 22/09/2026, riletto il 26/12. EXIO8..15 sono
PB0..PB7 del CH32V006K8U7 (I2C 0x24; registri 0x02 direzione, 0x03 uscita, 0x04 ingresso), senza niente in mezzo. Vanno bene tutte e quattro le versioni della scheda.

**Perché 100 kΩ e non più 10 kΩ.** Il CH32V006 regge 4 mA di corrente iniettata per piedino e 20 in tutto (datasheet WCH V1.8, tabella 3-1). Con 10 kΩ, a 57 V ne passano
5,7 e servono sedici diodi; con 100 kΩ 0,57 e i diodi non servono più. In tutto 24 resistenze e uno Zener, dove prima c'erano anche i diodi e resistenze da 1 W.

**PoE.** Lo switch a norma dà corrente solo se fra due coppie trova da 19 a 26,5 kΩ; sotto 15 e sopra 33 deve rifiutare (soglie lette in brevetti che citano lo standard, non
nello standard). Il terminale ne mostra da 42 in su, il tester 50. **Attenzione a cambiare i valori:** con 47 kΩ al posto di 100 il tester ne mostrerebbe 23,5 e lo switch lo
prenderebbe per un apparecchio. Con un alimentatore passivo da 57 V sempre acceso il terminale scalda 77 mW in tutto: bastano resistenze da 0,6 W.

**Lo Zener** serve a scheda spenta con il cavo sotto tensione: al massimo 4,6 mA entrano nei 3,3 V. Da 3,3 V arriva al più a 3,5 V con 5 mA (BZX55C3V3); quello da 3,6 V può
arrivare a 3,8, oltre i 3,6 V ammessi dall'ESP32-C5. L'ha fatto notare ChatGPT, il datasheet lo conferma.

## La misura

1. Otto uscite basse, si leggono gli otto fili: sopra 0,1 V c'è corrente, ci si ferma e lo si dice.
2. Un filo alto e sette bassi, 5 ms d'attesa, le otto tensioni mediate su 20 ms (toglie i 50 Hz); poi il filo dopo. Con i canali letti a giro sta sotto il secondo.
3. Minimi quadrati sui 64 numeri: escono le otto resistenze, e il valore dice quale piedino ha raggiunto ogni filo. Due fili con la stessa tensione in tutte le prove si toccano; tutte
   e quattro le coppie unite vogliono dire porta di rete. Se i conti non tornano lo schermo dice «Non ne sono sicuro» e non indovina.

Prova al calcolatore: `python3 -I docs/superpowers/specs/2026-12-26-tester-cavi-sim.py`. Con resistenze all'1 % 24.000 cavi giusti su 24.000, a 12 e a 16 bit (basta l'ADS1015).
Al 5 % no: 20.390, quasi tutti gli altri «incerti». Un contatto non netto fra due fili si vede fino a 300 kΩ.

Non vede: coppie divise, distanza, schermatura, a quale dei due capi è il guasto; di due fili in corto non sa dire se sono anche scambiati fra loro.
**Mai sulle linee telefoniche.**

## I pezzi

Reichelt, 26/12/2026, IVA compresa, tutti disponibili: 2 moduli Soldered ADS1015 (`DEBO ADC 12BIT`, 6,36 €), 17 resistenze da 100 kΩ (0,09), 33 kΩ (0,09), 39, 47, 56, 68, 82 e
120 kΩ (0,07 l'una), Zener `ZF 3,3` (0,05), 2 prese Keystone Cat. 5e (1,23), basetta da 700 fori (3,07), cavetti `DEBO KABELSET` (3,64). Parti 23,98 €, spedizione GLS 9,95:
**33,93 €**. Conviene ordinarli quando arriva la scheda. Da saldare per la prima prova: i 20 piedini dei moduli e un ponticello (JP3, JP4 o JP5) per portarne uno a 0x49.

## Nell'app

Una pagina in più, «Cavo», nell'app per lo schermo: otto stelle «qui», otto «in fondo», unite da fili di polvere. Nove casi, disegnati con il nucleo vero e già approvabili dalla
pagina di anteprima. Resta la regola dell'app: non trasmette e non salva niente, quindi niente Bluetooth.

## Da vedere quando arriva la scheda

Se J3 è maschio o femmina; se il programma del CH32V006 lascia usare EXIO8..15 come uscite; quale ponticello dà 0x49; ronzio, cavi lunghi e contatti veri; il comportamento con un
alimentatore PoE passivo (prima il terminale da solo, poi il tester spento, poi acceso).
