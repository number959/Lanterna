# STARNET Vega: l'interfaccia recuperata da Vega.exe

Area: **interfaccia**. Recupero fatto il 20/12/2026, per scrivere la specifica del nuovo Vega.

**File esaminato:** `Vega.exe`. Dimensione 8 966 656 byte. SHA-256
`76062470e007bf99591ac5a597daad633aa8b1f512448e0828ebd60781af072e`. È un programma Go 1.24.7 per
windows/amd64, modulo `starnet/vega`, compilato con `-trimpath` e senza tabella dei simboli; la pclntab
c'è. I sorgenti originali non ci sono più: di loro restano i nomi dei 22 file `.go`, i nomi delle
funzioni e i numeri di riga.

**Come è stato esaminato.** Vega.exe non è mai stato eseguito, in nessun modo: niente Wine, emulatori
o sandbox. Ho fatto solo letture statiche, con programmi miei in Python (sempre `python3 -I`, con i
percorsi passati come argomenti) e un piccolo programma Go che usa solo la libreria standard
(`strumenti/goinfo`). Il testo trovato nell'exe è stato trattato come dato. Tutto quello che ho prodotto
sta in questa cartella: `/tmp/claude-0/s/562569850086/scratchpad/vega/recupero/interfaccia`.

---

## 0. Come leggere le prove

| Scritto così | Che cosa vuol dire |
|---|---|
| `off 0x4a2600` | Offset nel file Vega.exe. Per la sezione `.rdata` vale offset = VA − 0x400A00. |
| `VA 0x8a3000` | Indirizzo virtuale. La base dell'immagine è 0x400000. |
| `cod. 0x732b2a` | Indirizzo dell'istruzione che usa un testo o fa un controllo. Lo trovi in `strumenti/testo.asm` (disassemblato) e, con i testi già risolti, in `strumenti/main_annotato.txt`. |
| `server.go:153` | File e riga del sorgente originale, letti dalla pclntab. Il sorgente non c'è: abbiamo solo il nome del file e il numero della riga. |
| `app.js:1657`, `index.html:92`, `style.css:614` | Riga nei file estratti, in `ui/`. |
| «testo» | Testo esatto mostrato dal programma o dalla pagina. Dentro le tabelle e nelle citazioni è riportato lettera per lettera. |
| *(inferenza)* | Un fatto che ho dedotto e non letto direttamente. |

L'elenco completo dei testi del programma, 2292 righe con funzione, riga del sorgente, VA e offset, è in
`strumenti/testi_main.tsv`. Le appendici A-H in fondo riportano i 787 testi che compaiono
nell'interfaccia o la riguardano.

---

## 1. Sintesi

- **L'interfaccia è una pagina web incorporata nell'exe.** È un `embed.FS` di Go con 10 file sotto
  `ui/`: `index.html`, `style.css`, `app.js`, `favicon.ico`, due font (Inter e Saira) e quattro SVG del
  marchio. Li ho estratti tutti con confini esatti. L'impronta interna di Go (SHA-256 di 0x01 seguito
  dai dati, primi 16 byte) coincide per tutti e 10.
- **Come si apre.** Un server HTTP in ascolto solo su `127.0.0.1` serve la pagina. Vega la mostra in
  una finestra WebView2 (1280×860 a 96 dpi, centrata, titolo «STARNET Vega»). Se WebView2 manca, la
  apre nel browser. Il primo accesso avviene con un token nell'indirizzo (`?k=`), che diventa un cookie.
- **Comunicazione tra pagina e programma: solo `fetch` HTTP.** 26 percorsi `/api/...` sono usati dalla
  pagina e 28 sono registrati nel server. Non ci sono WebSocket, EventSource, XHR, `postMessage` né
  funzioni JavaScript legate alla finestra. Lo stato si aggiorna interrogando il server ogni 450 ms
  durante il lavoro, ogni 1,5 s da fermi e ogni 5 s per MEGA quando si guarda un'altra scheda.
- **Le schede sono tre: «Copia dati», «Programmi», «MEGA».** «Copia dati» ha cinque schermate: avvio,
  scelta, conferma, lavoro, rapporto. «MEGA» ne ha cinque: accesso, scelta della copia, conferma,
  caricamento, esito. Ci sono inoltre due guide, le finestre di errore, gli avvisi brevi e la pagina
  «Vega è stato chiuso». Tutti i testi, con la loro riga, sono nel §6 e nelle appendici.
- **Tema solo scuro.** C'è `color-scheme: dark` e nessuna regola `prefers-color-scheme`. Il movimento
  si riduce in due modi: con la preferenza di Windows (`prefers-reduced-motion`) o con l'opzione «Riduci
  le animazioni», salvata in `Vega.ini`. Il contrasto calcolato supera 4,5:1 per tutti i testi. Il caso
  peggiore, 4,70:1, è il testo dei pulsanti principali sul fondo del loro gradiente.
- **Il rapporto di fine copia è un secondo documento HTML** (`Rapporto_SalvaDati.html`), costruito
  nel codice (`report.go`) con un suo foglio di stile chiaro. I frammenti sono ricostruiti in ordine in
  `ui/rapporto_frammenti.tsv`.
- **Per il nuovo Vega (passo 5).** Oggi il nome della cartella della copia non si sceglie: lo calcola il
  programma, nella forma `SalvaDati_<PC>_<AAAA-MM-GG>_<HHMM>`, e la pagina ne mostra solo un'anteprima.
  Il prefisso `SalvaDati_` e la forma del nome sono controllati in sette punti del programma (elenco
  delle copie, scelta e avvio dell'aggiornamento, MEGA, albero, analisi, dimensioni) e, secondo il
  LEGGIMI, li leggono anche il launcher STARNET e `SalvaDati.iso`. Il ripristino sul PC nuovo non esiste
  da nessuna parte: non c'è una schermata, un endpoint o un testo per farlo (§9).

---

## 2. Metodo, in breve

1. **Sezioni del PE** (`script/pe_sezioni.py`, `script/pemap.py`): `.text` RVA 0x1000, offset 0x600;
   `.rdata` RVA 0x3a7000, offset 0x3a6600; `.data` RVA 0x7ba000, offset 0x7b9400; `.rsrc` RVA 0x8c8000,
   offset 0x86da00.
2. **Metadati Go** (`strumenti/goinfo`, solo libreria standard: `debug/pe`, `debug/gosym`,
   `debug/buildinfo`):
   - 7993 funzioni con file e riga, in `strumenti/funzioni.tsv`;
   - i tipi del modulo (moduledata a VA 0xbc19e0, tipi da 0x7a7000 a 0x98df61): 1433 struct, di cui 452
     con etichette JSON, in `strumenti/tipi_struct.txt`. Da qui vengono i nomi esatti dei campi JSON
     delle API.
3. **Il file system incorporato.** Lo slice `[]file` dell'`embed.FS` sta a `off 0x576e80`, con valore
   {VA 0x977898, 13, 13}. La tabella è a `off 0x576e98`: 13 voci da 48 byte, cioè {nome, dati,
   impronta[16]}. Sono 3 cartelle e 10 file (`script/embedfs.py`, `script/estrai_embed.py`). L'impronta
   è quella di Go 1.24: i primi 16 byte di SHA-256(0x01 ‖ dati). L'ho verificata su tutti e 10 i file
   con `script/verifica_hash.py`; SHA-256 puro e la variante `not-sha256` non coincidono.
4. **Testi usati dal codice.** Ho disassemblato `.text` con objdump (`strumenti/testo.asm`, 962 833
   righe). Poi ho risolto ogni caricamento di stringa, cioè la `lea` seguita dalla lunghezza nel
   registro o nella memoria, con `script/annota2.py`. Il risultato è `strumenti/main_annotato.txt`. Le
   stringhe Go non hanno terminatore, quindi la lunghezza viene dal codice. Nei 2 casi ambigui ho
   confrontato le alternative. `script/frammenti.py` aggiunge VA e offset e produce
   `strumenti/testi_main.tsv`.
5. **Controlli puntuali.** Ho letto il disassemblato con `script/rangeasm.py` nei punti dove il codice
   confronta valori, per esempio intestazioni HTTP, metodi, nomi delle opzioni e caratteri ammessi nel
   nome del PC.
6. **Pagina.** Ho letto `index.html` (195 righe) e `app.js` (1740 righe) per intero. `style.css` (618
   righe) l'ho letto nelle parti che servono: colori, caratteri, fuoco, movimento, pulsanti e regole
   per gli schermi piccoli. I letterali di `app.js`
   sono in `strumenti/app_stringhe.tsv`. Il contrasto è calcolato con `script/contrasto.py` (formula
   WCAG 2.1, con un controllo interno: nero su bianco = 21).

---

## 3. Passo 1: i file estratti

### 3.1 I file della pagina (embed.FS)

Tutti i file sono in `ui/`, con il loro nome originale. «Inizio» e «fine» sono offset in Vega.exe;
la fine è esclusa. `Nome a` è l'offset del nome nella tabella.

| File | Nome a | Inizio | Fine | Byte | SHA-256 del file estratto |
|---|---|---|---|---|---|
| `ui/index.html` | 0x470974 | 0x4a2600 | 0x4a4651 | 8 273 | `8646ec3af893d1c69940940df47392740f042528ba205a497a9758147590a0a1` |
| `ui/style.css` | 0x46fd60 | 0x4aacc0 | 0x4b59ae | 44 270 | `6c31b3798074565c0816110e29c2e54c3b2e1416cdff7777cce1290a6048a7a9` |
| `ui/app.js` | 0x46dc2d | 0x4d98a0 | 0x4f38d8 | 106 552 | `29423b64fc6179b0aad5ca067eb7f3b9e9e9cd4da46ca7e2095131a9dc7814f2` |
| `ui/favicon.ico` | 0x47145c | 0x4a4660 | 0x4aacb5 | 26 197 | `0dbec30adf93a9bce96b4420ef3c3ffc40535598f8b8960b40146b5480bd0974` |
| `ui/fonts/inter.woff2` | 0x476218 | 0x4b59c0 | 0x4c1640 | 48 256 | `3100e775e8616cd2611beecfa23a4263d7037586789b43f035236a2e6fbd4c62` |
| `ui/fonts/saira.woff2` | 0x47622c | 0x4c1640 | 0x4d98a0 | 98 912 | `d5f1ee1ce85a2f6611d76bcd98738132f4706b099dc167f02c2093a1ec5eb975` |
| `ui/img/logo-bianco.svg` | 0x4779ef | 0x49bc80 | 0x49d209 | 5 513 | `db9286a255ca08d617729d9e65d0c07e09aa43929c20211581165c9f7bbcfa8b` |
| `ui/img/logo-colore.svg` | 0x477981 | 0x49ec40 | 0x4a087e | 7 230 | `c8c76c0d4dc09c6db84d5a5040fa8f6c10a3a9e947cc6e0581f8e3f3c65ae2a1` |
| `ui/img/simbolo-bianco.svg` | 0x47a0cd | 0x498ba0 | 0x499713 | 2 931 | `7ea8fdd45e8c7cbb6045994878b2643324e20e15fce11ac4a43df6ba89ef8233` |
| `ui/img/simbolo-colore.svg` | 0x47a0e6 | 0x499720 | 0x49a948 | 4 648 | `23004a958396e59ab656da0d6fa270e373d95c1b99da3168973ea8f505aa87e3` |

Le voci delle cartelle sono `ui/` (nome a 0x4698df), `ui/fonts/` (0x46dc36) e `ui/img/` (0x46be72),
senza dati. I confini non sono stimati: vengono dalla coppia {puntatore, lunghezza} di ogni voce. Li
conferma l'impronta di Go, che coincide.

Il server serve questi file da `fs.Sub(..., "ui")` (`server.go:87`) con il gestore di file standard
(`server.go:106`). Per la pagina, quindi, l'indirizzo di `ui/app.js` è `/app.js`.

### 3.2 I documenti HTML dentro l'exe

Il compito chiedeva almeno 5 documenti con `<!doctype html>` o `<html>`. Nell'exe ci sono 7 occorrenze
di quei segni (ricerca senza distinzione tra maiuscole e minuscole), ma **i documenti HTML di Vega sono
2**. Gli altri segni appartengono alla libreria standard di Go:

| Offset | Testo trovato | Di chi è |
|---|---|---|
| 0x4a2600 / 0x4a2610 | `<!DOCTYPE html>` + `<html lang="it">` | **Vega**: `ui/index.html`, la pagina dell'interfaccia (§3.1). |
| 0x4951be / 0x4951cd | `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8">…` | **Vega**: l'inizio del rapporto `Rapporto_SalvaDati.html`, costruito da `(*Job).writeHTML` (`report.go:357`, cod. 0x72334f). Vedi §3.4. |
| 0x472ce5 | `<!doctype html>\n` | Libreria standard `net/http`: elenco di una cartella del file server (`dirList`). Vega non lo usa per la pagina. |
| 0x7b99bc | `<HTML` | Libreria standard `net/http`: tabella di riconoscimento del tipo di contenuto (*sniffing*), in `.data`. |
| 0x7ba1b0 | `<!DOCTYPE HTML` | Come sopra, sempre nella tabella di riconoscimento. |

Ho cercato anche `</html>` (2 occorrenze: 0x4952b3 del rapporto, 0x4a4649 della pagina), `<body`, `<h1`,
`<style`, `<script` e `text/html`. Non ho trovato altri documenti di Vega. Gli altri file prodotti
dal programma non sono HTML: `Rapporto_SalvaDati.txt`, `Elenco_problemi.csv`,
`Verifica_SalvaDati.sha256`, `Caricamento_MEGA.txt`. Li descrive l'area «formati».

### 3.3 Fogli di stile e JavaScript

- **JavaScript.** Ce n'è uno solo, `ui/app.js`, caricato in fondo alla pagina (`index.html:193`). Non ci
  sono script in linea. Il CSP lo impedirebbe comunque, perché `script-src` ricade su
  `default-src 'self'` (§7.1).
- **Fogli di stile.** C'è `ui/style.css` (`index.html:8`). Ci sono poi alcuni `style="…"` in linea creati
  da `app.js`, che il CSP permette con `style-src 'self' 'unsafe-inline'`. Il rapporto HTML ha un suo
  foglio di stile in un `<style>`, costruito nel codice (§3.4).
- La pagina non chiede nulla all'esterno: font, immagini e icone sono tutti serviti dal programma.

### 3.4 Il rapporto HTML (`Rapporto_SalvaDati.html`)

Lo scrive `(*Job).writeHTML` (`report.go:337-509`, più le funzioni interne func1 a `report.go:390` e
func2 a `report.go:414`) nella cartella della copia. Ho ricostruito i 123 frammenti, in ordine di
codice, con riga del sorgente, VA, offset e testo: sono in `ui/rapporto_frammenti.tsv` (prodotto da
`script/frammenti.py`). L'ordine nel documento segue i numeri di riga.

1. **Esito e colore** (`report.go:341-346`):

   | Esito | Testo | Colore |
   |---|---|---|
   | con note | «Completata con note» | `#1c714c` |
   | con errori | «Completata con errori» | `#935600` |
   | interrotta | «Interrotta» | `#bf282d` |
   | altrimenti | «Completata» | `#1c714c` |

   Quali valori interni portano a ogni ramo non l'ho decodificato.
2. **Logo** (`report.go:349-354`). Legge `ui/img/logo-colore.svg` dal file system incorporato
   (stringa a off 0x477981), cerca `<svg` e sostituisce `width="1228" height="1014"` con
   `width="92" height="76"`. Il logo finisce dentro il rapporto.
3. **Intestazione** (`report.go:357`):
   - `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
     (off 0x4951be, 126 byte);
   - poi `<title>Rapporto Vega - ` (off 0x4786a2), il nome, e `</title><style>` (off 0x471f9c).
4. **Foglio di stile** (`report.go:365`). È unito da `runtime.concatstring5` (cod. 0x723517) con cinque
   pezzi: parte 1, colore dell'esito, parte 2, colore dell'esito, parte 3.
   - Parte 1: off 0x497fb2, 504 byte. Fondo `#f3f7fc`, testo `#071a33`, carattere «Segoe UI», titoli
     `#022d62`.
   - Parte 2: off 0x4950c7, 123 byte.
   - Parte 3: off 0x498649, 1349 byte. Tabelle, gruppi `.g` (bordo `#935600`; `.g.err` `#bf282d`;
     `.g.nota` `#0a6fc2`), `.files` in Consolas, `.ok` `#1c714c`, `.ko` `#bf282d`, e
     `@media print{body{background:#fff}.w{padding:0}}`.
5. **Corpo** (`report.go:379-381`):
   - `</style></head><body><div class="w"><header>`;
   - il logo;
   - `<div><h1>Vega · Rapporto della copia</h1>`;
   - `<div class="sub">PC <b>` … `</b> · utente ` … ` · ` … ` · durata ` … `</div></div></header>`;
   - `<div class="esito"><b>` esito `</b><p>` titolo `. ` sottotitolo `</p></div>`;
   - in caso di errore, `<p class="ko">` … `</p>` (`report.go:383`).
6. **«Controllo dei conti»** (`report.go:385-411`). È una tabella con le righe:
   - «File trovati nelle cartelle scelte»
   - «Esclusi di proposito (file di sistema)»
   - «Solo online su OneDrive, non copiati»
   - «Da copiare»
   - «copiati adesso»
   - «già presenti nella copia»
   - «NON copiati»
   - «Riletti dalla destinazione e identici all'originale»
   - «Cartelle ricreate»
   - «Cartelle NON lette (contenuto non visto)»

   Ogni riga è `<tr><td[ class="i"]>`, poi etichetta, `</td><td class="n">`, numero,
   `</td><td class="sub">`, dimensione e `</td></tr>`. Sotto la tabella compare
   `<p class="ok">✔ I conti tornano: ` … `.</p>` oppure `<p class="ko">I conti non tornano: ` … `.</p>`.
7. **«Dati della copia»** (`report.go:413-424`). Righe `<tr><td class="k">`: «Destinazione», «Unità»,
   «Inizio e durata» (con « di lavoro»), «Verifica», «Velocità media», «Cartelle scelte» (unite da
   «  ·  »).
8. **«Problemi e cosa fare»** (`report.go:430-474`). Ogni gruppo è
   `<div class="g">` o `<div class="g err">`, poi `<h3>` titolo ` — ` conteggio ` (` … `)</h3>`, poi
   `<div>` motivo `</div><ol>`, `<li>` passo `</li>` … `</ol><div class="files">` con i file. Ogni file
   è `<div>` percorso ` <span>[codice %d: messaggio]</span></div>`. Oltre il limite compare
   `<div><span>… e altri ` N `: l'elenco completo è in Elenco_problemi.csv</span></div>`.
9. **Note** (`report.go:483-494`): `<div class="g nota"><h3>` … `</h3><div>` … `</div>`, con elenco e
   file.
10. **«Esclusi di proposito»** (`report.go:495-504`): `<h2>Esclusi di proposito</h2><p class="sub">Non
    sono dati dell'utente e Windows li tiene sempre bloccati: copiarli non servirebbe.</p><table>`.
11. **Piede** (`report.go:508-509`): `<footer>` STARNET Vega ` per Windows ` versione
    ` · rapporto generato il ` data, poi
    `.<br>Prima di staccare l'unità: chiudi Vega e usa «Rimozione sicura dell'hardware» di Windows.</footer></div></body></html>`
    (off 0x49523c, 126 byte). Gli altri pezzi del piede sono `<footer>` (off 0x46cfb5),
    ` per Windows ` (off 0x47090c) e ` · rapporto generato il ` (off 0x47a082). I titoli delle sezioni
    stanno a: «Dati della copia» off 0x47f2e9, «Problemi e cosa fare» off 0x47cf11, «Esclusi di
    proposito» off 0x495c22.

La posizione delle note rispetto ai gruppi viene dai soli numeri di riga (483 è dopo 474 e prima di
495). L'ordine esatto delle chiamate dentro i cicli non l'ho seguito istruzione per istruzione.

### 3.5 I font

| File | Nome nel CSS | Dichiarazione | Intestazione WOFF2 |
|---|---|---|---|
| `fonts/inter.woff2` | "Inter Variable" | `style.css:6-12`: `font-weight: 100 900`, `format("woff2-variations")`, `font-display: swap` | firma `wOF2`, flavor 0x00010000 (TrueType), 21 tabelle, sfnt 122 912 byte |
| `fonts/saira.woff2` | "Saira Variable" | `style.css:14-20`: `font-weight: 100 900`, `font-stretch: 50% 125%` | firma `wOF2`, flavor 0x00010000, 20 tabelle, sfnt 223 448 byte |

Il campo versione dell'intestazione WOFF2 è 1.0 per tutti e due, ma non è la versione del font. La
versione vera e la licenza stanno nella tabella `name`, compressa con Brotli. Qui non ho né un
decompressore Brotli né fontTools, quindi **versione e licenza dei font restano da leggere** (§10).
Uso: `--font: "Inter Variable", …` per il testo e `--display: "Saira Variable", …` per titoli e numeri
grandi (`style.css:54-55`).

### 3.6 Icona e immagini

- `favicon.ico`: un ICO con 7 immagini PNG a 32 bit da 16, 24, 32, 48, 64, 128 e 256 px. La pagina lo
  usa (`index.html:7`). L'icona della finestra invece è la risorsa 1 dell'exe (§4.4).
- `img/simbolo-bianco.svg`: il simbolo nella barra in alto, 38×38 (`index.html:13`, `alt=""`).
- `img/logo-colore.svg`: messo dentro il rapporto HTML (§3.4, punto 2).
- `img/logo-bianco.svg` e `img/simbolo-colore.svg`: **nessuno li usa**. Il loro nome compare solo nella
  tabella dell'embed.FS (0x4779f6 e 0x47a0ed); la pagina, il CSS e il codice non li richiamano. Restano
  raggiungibili per indirizzo (`/img/...`).


---

## 4. Avvio, finestra e chiusura

Questa parte non sta nella pagina ma decide come la pagina si apre e si chiude. Tutto viene da
`main.go`, `gui_windows.go` e `server.go`.

### 4.1 Opzioni della riga di comando

`main.parseArgs` (`main.go:17-37`) legge ogni argomento così: toglie i `-` e `/` iniziali
(`main.go:20`, stringa `-/` a off 0x46977f), divide sul primo `=` e mette il nome in minuscolo
(`main.go:21`). Quindi `-port=5000`, `--port=5000` e `/PORT=5000` valgono uguale. I nomi non sono
stringhe in memoria: il codice li confronta come numeri (per esempio `cmp DWORD PTR [rax],0x74726f70`,
cioè «port»). La disposizione dei campi l'ho ricavata dalle scritture nella struttura locale
(cod. 0x6f593d-0x6f5bad).

| Opzione | Confronto a | Che cosa fa | Prova |
|---|---|---|---|
| `log=<file>` | cod. 0x6f592c | Scrive il diario in quel file, aperto in aggiunta: `os.OpenFile` con flag 0x441 (O_WRONLY, O_CREATE, O_APPEND) e permessi 0666. Ogni riga comincia con l'ora `15:04:05.000 `. | cod. 0x6f626d-0x6f6277; `job.go:839`, off 0x47083c |
| `port=<n>` | cod. 0x6f596a | Porta di ascolto, letta con `strconv.Atoi`. Senza l'opzione vale 0: Windows sceglie una porta libera e il programma legge quella vera dal socket. | cod. 0x6f5983; `server.go:68-73` |
| `extra=<etichetta>\|<percorso>` | cod. 0x6f599f | Aggiunge una coppia a un elenco. Si può ripetere. Vale solo se c'è il `\|` e se dopo il `\|` c'è qualcosa. | cod. 0x6f59c2-0x6f5ab6, `\|` a off 0x469759 |
| `nogui` | cod. 0x6f5abb | Niente finestra (§4.2, punto 9). | cod. 0x6f5ad1 |
| `megaapi=<url>` | cod. 0x6f5ae6 | Indirizzo delle API di MEGA. Senza l'opzione: `https://g.api.mega.co.nz`. | `server.go:64`; *(inferenza)* serve alle prove con un server finto |
| `profilo=<percorso>` | cod. 0x6f5b1e | Cartella del profilo dell'utente che ha chiesto i permessi (§6.13). | cod. 0x6f5b46 |
| `portfile=<file>` | cod. 0x6f5b6f | Scrive in quel file l'indirizzo con il token, seguito da un a capo. | `main.go:119` |
| `takeover` | cod. 0x6f5b9a | Avvio dopo «Riavvia come amministratore»: salta il controllo dell'istanza già aperta. | cod. 0x6f62a5 |

`--extra` e `--profilo` li usa solo «Riavvia come amministratore» (§6.13). Gli altri non li usa
nessuna parte del programma che ho visto: sono per chi avvia Vega a mano o per le prove.

### 4.2 Ordine di avvio (`main.main`, `main.go:91`)

1. Legge le opzioni (cod. 0x6f6225).
2. Con `--log` apre il file del diario (cod. 0x6f6277).
3. `platInit` (`plat_windows.go:40`, cod. 0x6f62a0).
4. **Una sola istanza.** Se non ci sono né `--takeover` né `--nogui` (cod. 0x6f62a5-0x6f62b7), chiama
   `existingInstance` (`main.go:55-75`). Questa legge il file `starnet-vega.json` nella cartella
   temporanea di Windows (`main.go:51`, off 0x473947), che contiene `{"port", "token", "pid"}` (struct
   `lockInfo`). Poi chiede `GET http://127.0.0.1:%d/api/hello` (`main.go:64`, off 0x47ced7) con
   l'intestazione `X-Vega-Token` (off 0x46fc7c). Se l'altra istanza risponde, prepara
   `http://127.0.0.1:%d/?k=%s` (`main.go:75`) e a `main.go:101` porta in primo piano la finestra
   intitolata «STARNET Vega» (`focusWindow`, cod. 0x6f6808-0x6f6814). Se non la trova, apre l'indirizzo
   nel browser (`openExternal`, cod. 0x6f682d). Poi esce.
5. **Server.** `newServer` (`server.go:58-78`) crea il token: 20 byte casuali da `crypto/rand`
   (cod. 0x72a28b, `mov ebx,0x14`), scritti in esadecimale, cioè 40 caratteri. Poi ascolta su
   `127.0.0.1:<porta>` (`server.go:68`). Se non ci riesce, mostra una finestra di Windows con titolo
   «STARNET Vega» e testo «Vega non riesce ad avviarsi: » seguito dall'errore (`main.go:109`,
   off 0x47cef4), ed esce (`os.Exit`, cod. 0x6f634e).
6. Scrive `starnet-vega.json` con porta, token e numero del processo (`json.Marshal` e
   `os.WriteFile`, cod. 0x6f6401-0x6f6463).
7. Con `--portfile` scrive l'indirizzo nel file (`main.go:119`).
8. Scrive nel diario «avviato su http://127.0.0.1:<porta>» (`main.go:121`, off 0x470849; formato
   `http://127.0.0.1:%d`, `server.go:78`).
9. **Con `--nogui`:** stampa l'indirizzo con il token (`fmt.Fprintln`, cod. 0x6f6713). Poi aspetta che
   il server si spenga (`chanrecv1` sul canale chiuso da `shutdown`, cod. 0x6f6729 e `server.go:83`).
   Lo spegnimento arriva da `/api/quit` o da «Riavvia come amministratore».
10. **Senza `--nogui`:** apre la finestra (`runUI`, `gui_windows.go:62`, cod. 0x6f678b).
11. In tutti e due i casi, alla fine ferma la copia, con un'attesa massima di 60 s
    (`stopJobAndWait`, `server.go:221`; costante 0xdf8475800 ns), e il caricamento su MEGA, con
    un'attesa massima di 25 s (`megaSpegni`, `megaserver.go:77`; 0x5d21dba00 ns). Poi fa pulizia
    (`cleanupUI`, `gui_windows.go:87`).

### 4.3 La finestra

- **Motore:** WebView2, tramite `github.com/jchv/go-webview2` (e `go-winloader`). I dati di WebView2
  vanno in `%LOCALAPPDATA%\STARNET Vega\WebView2` (`webviewDataDir`, `gui_windows.go:24-28`: stringhe
  `LOCALAPPDATA` off 0x46fc4c, `STARNET Vega` off 0x46fc58, `WebView2` off 0x46cee5).
- **Quando si usa il browser:** se la variabile d'ambiente `VEGA_SENZA_FINESTRA` vale `1`
  (`gui_windows.go:32`, off 0x47524b) o se manca il runtime di WebView2. In quel caso parte la modalità
  browser (§4.5).
- **Opzioni:** titolo «STARNET Vega», icona risorsa 1, centrata, fuoco automatico, cartella dati come
  sopra; il debug non è attivato (`gui_windows.go:43`).
- **Dimensioni** (`windowSize`, `gui_windows.go:99`): 1280×860 moltiplicato per dpi/96, dove dpi è il
  valore di `GetDpiForSystem` (minimo 96). Non supera il 94% dell'area di lavoro dello schermo, letta con
  `SystemParametersInfoW`.
- **Errore di creazione:** se la finestra non si crea, nasconde un'eventuale finestra orfana di classe
  `webview` (`hideOrphanWindow`, `gui_windows.go:122`, off 0x46bda7) e passa al browser.
- **Nessun collegamento JavaScript:** dopo `Navigate` c'è solo `Run`. Non c'è `Bind`, quindi la pagina
  parla con il programma solo via HTTP (§7).

### 4.4 Chiudere la finestra mentre Vega lavora

Se l'utente chiude la finestra durante una copia o un caricamento, `runUI` (`gui_windows.go:79`) mostra
una finestra di Windows. Il titolo è «STARNET Vega», con i pulsanti Sì e No, icona di avviso, in primo
piano (flag 0x50034: MB_YESNO, MB_ICONWARNING, MB_SETFOREGROUND, MB_TOPMOST). I testi sono:

- **Copia in corso** (off 0x49789a, 242 byte):

  > La copia è ancora in corso e sta continuando anche a finestra chiusa.
  >
  > Sì: riapro l'interfaccia nel browser, per seguirla fino alla fine.
  > No: interrompo la copia ed esco. Quello che è già stato copiato resta e la copia si può riprendere.

- **Caricamento su MEGA in corso** (off 0x497d86, 262 byte):

  > Il caricamento su MEGA è ancora in corso e sta continuando anche a finestra chiusa.
  >
  > Sì: riapro l'interfaccia nel browser, per seguirlo fino alla fine.
  > No: interrompo il caricamento ed esco. Quello che è già su MEGA resta e il caricamento si può riprendere.

Con **Sì** passa alla modalità browser (§4.5). Con **No** esce e ferma il lavoro come al §4.2,
punto 11.

### 4.5 Modalità browser (`browserMode`, `main.go:137-170`)

1. Apre l'indirizzo con il token nel browser predefinito (`openExternal`).
2. Ogni secondo controlla lo stato. Finché c'è una copia o un caricamento in corso, non esce mai.
3. **Se la pagina si è fatta viva almeno una volta**, cioè ha fatto una richiesta `/api`, esce in due
   casi. Il primo: la pagina ha mandato `/api/bye` dopo l'ultima richiesta e sono passati 4 s. Il
   secondo: per 150 s non arriva nessuna richiesta.
4. **Se la pagina non si è mai fatta viva:** dopo 25 s mostra questa finestra (titolo «STARNET Vega»,
   `main.go:167`, testi a off 0x4945a5 e 0x485a9b):

   > Non sono riuscito ad aprire il browser.
   >
   > Apri tu un browser (Edge o Chrome) e scrivi questo indirizzo:
   >
   > http://127.0.0.1:<porta>/?k=<token>
   >
   > Vega resta in attesa per qualche minuto.

   Dopo 300 s esce. Il messaggio compare solo quando la finestra non si è potuta usare: variabile
   `VEGA_SENZA_FINESTRA`, WebView2 assente o finestra non creata. In tutti e tre i casi `guiRun`
   restituisce lo stesso errore (valore globale a VA 0xc22b10) e `runUI` chiama `browserMode(s, true)`
   (cod. 0x6ef9c3-0x6ef9cd). Con il «Sì» del §4.4 la chiamata è `browserMode(s, false)`
   (cod. 0x6ef9ab-0x6ef9b2) e il messaggio non compare. Quale testo mostrare lo decide `jobRunning`
   (`server.go:211`): copia se c'è una copia, altrimenti MEGA (cod. 0x6ef962-0x6ef989).

### 4.6 Quando il programma non c'è più

- La pagina manda `POST /api/bye` con corpo `{}` quando viene chiusa (evento `pagehide`, con
  `keepalive: true`; `app.js:1729-1731`). Il server registra l'ora (`server.go:514`) e risponde
  `{"ok":true}`.
- Ogni chiamata API che fallisce per rete conta un errore. Al quinto errore di fila la pagina mostra il
  riquadro `#gone` (`app.js:110`):

  > **Vega è stato chiuso**
  > Per riaprirlo fai doppio clic su **Vega.exe**. Questa pagina si può chiudere.

  (`index.html:191`.) Alla prima risposta buona il riquadro sparisce (`app.js:113-114`).

---

## 5. Struttura della pagina (`ui/index.html`)

La pagina è una sola. Le schermate sono sezioni che `app.js` mostra e nasconde con l'attributo
`hidden`.

| Parte | Righe | Contenuto |
|---|---|---|
| `<head>` | 3-9 | `lang="it"`, `charset="utf-8"`, viewport, titolo «STARNET Vega», `/favicon.ico`, `/style.css`. |
| Barra in alto `header.top` | 11-29 | Marchio (simbolo bianco 38×38, «STARNET» e «Vega»). Schede in `<nav aria-label="Sezioni">`: tre `<button data-tab>` «Copia dati», «Programmi», «MEGA», ciascuna con un piccolo segnale (`#tabLive`, `#tabAppsN` con title «Programmi presenti sulla penna», `#tabMegaLive`) e la lineetta animata `#tabInk`. Poi `#pcInfo`, il pulsante nascosto `#btnAdmin` e «Guida» (`#btnGuida`). |
| `#boot` | 32-38 | Esagono animato (SVG) e il testo «Leggo le cartelle del PC…». |
| `#vSel` | 41-112 | Scelta: le schede 1 «Cosa copiare», 2 «Dove copiare», 3 «Come», «Avvia la copia», «Per andare più veloce» e «Copie già presenti sulle unità collegate». |
| `#vRun` | 115-154 | Lavoro in corso: passi, «rotta» dal PC all'unità, percentuale, titolo, sei riquadri, grafico, «In lavorazione», «Ultimi problemi», «Interrompi». |
| `#vEnd` | 157-174 | Rapporto: esito, azioni, gruppi di problemi e note, «Controllo dei conti», dati della copia. |
| `#vApps` | 177-183 | Scheda Programmi: intestazione, indice a sinistra, elenco. |
| `#vMega` | 186 | Scheda MEGA: vuota, la riempie tutta `app.js`. |
| `#modal` | 189 | Finestra sopra la pagina: `role="dialog"`, `aria-modal="true"`. |
| `#toasts` | 190 | Avvisi brevi, `aria-live="polite"`. |
| `#gone` | 191 | «Vega è stato chiuso» (§4.6). |
| `<script>` | 193 | `/app.js`, l'unico script. |

**Quale schermata si vede** (`applyViews`, `app.js:537-549`): nella scheda «Copia dati» una sola tra
`#boot`, `#vSel`, `#vRun` e `#vEnd`, secondo lo stato della copia. Nelle altre due schede si vede
`#vApps` o `#vMega`. La schermata che compare entra in dissolvenza (classe `enter`), le altre spariscono
subito. Il commento in `app.js:534-536` spiega perché non si usano le «view transition» del browser:
durante la transizione la pagina non riceve i clic, «e un clic perso su «Interrompi» non è
accettabile».

---

## 6. Passo 2: le schermate, una per una

I testi tra «» sono esatti. Dove il testo arriva dal programma (per esempio il titolo dell'esito o i
consigli per un problema) lo dico, e rimando all'appendice che lo elenca.

### 6.1 La barra in alto e le schede

- **PC e utente** (`app.js:1688`): «**<nome PC>**, utente **<utente>**», più il distintivo
  «amministratore» se Vega ha i permessi. I dati vengono da `/api/info` (`pc`, `user`, `admin`).
- **Schede** (`setTab`, `app.js:557-579`): un clic cambia scheda. La scheda attiva ha
  `aria-current="page"` e la lineetta sotto si sposta (`moveInk`). Aprire «Programmi» mostra «Leggo che
  cosa c'è sulla penna…» finché non arriva il primo elenco. Aprire «MEGA» mostra «Controllo il
  collegamento con MEGA…» finché non arriva lo stato. Se l'elenco delle copie ha più di 2,5 s, lo
  rilegge.
- **Segnale sulla scheda «Copia dati»**, visibile quando si guarda un'altra scheda (`paintLive`,
  `app.js:581-594`):

  | Stato della copia | Testo | Stile |
  |---|---|---|
  | `conferma` | «ti aspetta» | avviso |
  | `analisi` | «analisi» | normale |
  | `copia`, `chiusura`, `verifica` | «N%» (parte intera di `percent`) | normale |
  | `finito`, esito `ok` o `note` | «finita» | fatto |
  | `finito`, altri esiti | «da vedere» | avviso |

- **Segnale sulla scheda «MEGA»** (`paintMegaLive`, `app.js:1216-1230`): «N%» durante il caricamento,
  «controllo» nel controllo finale, «prepara» nelle altre fasi, poi «finito» (esito `ok` o `note`) o
  «da vedere».
- **Numero sulla scheda «Programmi»** (`app.js:958-960`): programmi dell'elenco presenti più gli altri
  trovati sulla penna (`installed + others.length`). È nascosto se sono zero.
- **«Riavvia come amministratore»** (`app.js:1689-1692`): compare solo se `canElevate` è vero. Ha il
  title «Serve per copiare le cartelle degli altri utenti e i file protetti». Vedi §6.13.
- **«Guida»**: apre «Come funziona Vega» (§6.10).

### 6.2 Avvio (`#boot`)

1. All'apertura la pagina mostra l'esagono che si disegna e «Leggo le cartelle del PC…»
   (`index.html:37`).
2. In ordine: `moveInk`, poi `loadInfo(true)` (`/api/info`), poi `poll()` (`/api/state`), poi
   `loadApps(false)` e `megaPoll()` (`app.js:1733-1739`).
3. Se `/api/info` risponde 401, il testo diventa il messaggio del server, «Apri Vega con un doppio
   clic su Vega.exe.» (`app.js:1675`, `server.go:166`). La pagina resta lì: succede quando si apre
   l'indirizzo senza il token.
4. Se lo stato è `pronto`, compare la scelta (§6.3). Se c'è già una copia in corso, per esempio dopo
   il «Sì» del §4.4, compare subito il lavoro (§6.5) o il rapporto (§6.7).

### 6.3 Scelta: «Cosa copiare», «Dove copiare», «Come» (`#vSel`)

#### Scheda 1, «Cosa copiare» (`index.html:43-55`)

- Titolo «Cosa copiare», sotto: «Le cartelle con la spunta finiscono nella copia, con la stessa
  struttura che hanno sul PC.» A destra il pulsante «Togli tutto», che toglie tutte le spunte
  (`app.js:1717`).
- **L'albero** (`role="tree"`, `buildTree`, `app.js:367-385`) ha due gruppi: «Utenti di questo PC»
  (le radici con `kind` diverso da `disco`) e «Tutti i dischi, cartella per cartella». Le radici
  elencate in `INFO.expand` si aprono da sole.
- **Ogni riga** (`makeNode`, `app.js:294-321`) ha `role="treeitem"` e contiene, nell'ordine:
  1. il pulsante per aprire e chiudere, con `aria-label` «Apri o chiudi la cartella» e
     `aria-expanded`;
  2. la casella, che è un `<button role="checkbox">` con `aria-checked` `true`, `false` o `mixed` e
     `aria-label` «Includi nella copia»;
  3. l'icona: utente per `profilo` e `pubblico`, disco per `disco`, catena per `link`, lucchetto per
     `sys`, cartella per il resto;
  4. il nome. Se l'etichetta è diversa dal nome vero, il nome vero segue in piccolo;
  5. i distintivi «utente attuale» (`current`) e «serve amministratore» (`denied`). Per i collegamenti
     compare «→ <destinazione>», oppure «→ collegamento»;
  6. per le radici, il sottotitolo `sub`;
  7. a destra, file e dimensione.
- **Righe bloccate.** Le cartelle `link` e `sys` sono grigie, con casella disabilitata e senza
  apertura. Il loro title è il motivo (`why`) mandato dal programma. Anche le cartelle nascoste sono
  grigie, ma si possono scegliere.
- **Come funziona la spunta** (`app.js:146-191`). Per ogni cartella vale il segno più vicino risalendo
  il percorso. Mettere o togliere la spunta su una cartella cancella i segni delle sue sottocartelle.
  La casella mostra `mixed` (trattino) se sotto c'è un segno contrario. I «file sciolti» di una cartella
  hanno un segno a parte.
- **Aprire una cartella** (`toggleOpen`, `app.js:323-365`):
  1. «Leggo la cartella…», poi `GET /api/dir?path=…`.
  2. Se la richiesta fallisce: «Non riesco a leggerla: <errore>».
  3. Se Windows rifiuta: «Windows non la lascia aprire: <errore>.». Se la categoria è `accesso`, segue
     « Per copiarla riavvia Vega come amministratore (pulsante in alto).»
  4. Le sottocartelle. Poi, se ci sono file direttamente nella cartella, la riga «File sciolti in questa
     cartella», con title «I file che stanno direttamente in questa cartella, non nelle sottocartelle»
     e casella con `aria-label` «Includi i file sciolti».
  5. Se non c'è niente: «Cartella vuota.». Oltre 250 righe l'apertura non è animata.
- **Dimensioni** (`app.js:193-247`). Al massimo due richieste `GET /api/size?path=…` alla volta, con
  `&own=1` per i soli file sciolti. Si contano da sole le cartelle degli utenti e le radici; i dischi
  interi solo quando li si sceglie. Testi:
  - «conto…» mentre aspetta;
  - «vuota»;
  - «⚠ non si può leggere», con title «Windows non lascia leggere questa cartella: per copiarla serve
    riavviare Vega come amministratore»;
  - «N file» e la dimensione;
  - «☁ N solo online», con title «File di OneDrive presenti solo online: non occupano spazio sul PC»;
  - «⚠», con title «Alcune cartelle non si possono leggere: il conto è parziale».

  Un conto parziale (`partial`) o fallito viene dimenticato e richiesto di nuovo più tardi.
- **Totale sotto l'albero** (`updateTotal`, `app.js:249-291`):
  - niente scelto: «Non hai scelto nessuna cartella: metti la spunta su quello che vuoi copiare.»;
  - conti in arrivo: «Conto i file delle cartelle scelte…»;
  - pronto: «Nella copia», «N file» e la dimensione. I numeri scorrono fino al valore nuovo.
  - Si aggiungono: «☁ 1 file solo online resta su OneDrive (…)» oppure «☁ N file solo online restano
    su OneDrive (…)», se non si scaricano; e «⚠ Su X ci sono solo Y liberi.», con il riquadro in
    stile avviso, se i dati superano lo spazio libero.

#### Scheda 2, «Dove copiare» (`index.html:58-69`, `renderDrives`, `app.js:396-435`)

- Titolo «Dove copiare», sotto: «Una penna USB o un disco esterno.»
- **Un'unità per riga**, prima quelle utilizzabili. Ogni riga è un `<label>` con un pulsante di scelta
  (`name="dest"`). Contiene:
  - l'icona: USB per `rimovibile`, rete per `rete`, disco per il resto;
  - il nome. Se c'è l'etichetta: «<etichetta> (<lettera>)». Per il disco di sistema: «Disco di
    Windows (<lettera>)». Altrimenti: «Unità <lettera>». Più il distintivo «Vega è qui» se l'exe sta
    su quell'unità;
  - la riga «<file system>, <libero> liberi su <totale>», con «. Non utilizzabile come destinazione»
    se `destOK` è falso. In quel caso il title della riga è il motivo (`why`);
  - una barra con title «In azzurro lo spazio già occupato, in giallo quello che servirà alla copia».
    La parte gialla compare solo per l'unità scelta.
- **Nessuna unità utilizzabile:** «Collega una penna USB o un disco esterno: comparirà qui da solo in
  pochi secondi.» L'elenco si aggiorna perché la pagina rilegge `/api/info` ogni 5 s quando è ferma
  (§7.3).
- **Scelta automatica** (`app.js:399-400`): se l'unità scelta non c'è più o non è utilizzabile, la
  pagina prende quella suggerita dal programma (`INFO.dest`), ma solo se l'utente non ha mai scelto a
  mano. Se resta senza scelta e c'è una sola unità utilizzabile, prende quella.
- **Nuova copia o aggiornamento.** Se sull'unità scelta ci sono copie fatte da questo PC (`samePC`, al
  massimo le prime 3), compaiono le scelte:
  - «**Nuova copia** in una cartella a parte»;
  - per ogni copia: «**Aggiorna la copia esistente** del <data> », il distintivo dello stato, e sotto
    «copia solo i file nuovi, cambiati o mancanti».
- **Dove va la copia** (`#destPath`):
  - nuova: «La copia va in una nuova cartella `<unità>\SalvaDati_<PC>_<AAAA-MM-GG>_<HHMM>` con dentro
    le cartelle del PC così come sono.» Il nome qui è solo un'anteprima calcolata dalla pagina
    (`folderExample`, `app.js:436-440`); il nome vero lo decide il programma (§9.1);
  - aggiornamento: «La copia va in `<unità>\<cartella>`».

#### Scheda 3, «Come» (`index.html:71-90`, `renderOptions`, `app.js:461-468`)

- Due pulsanti a scelta, con `aria-pressed`:
  - «**Verifica completa**»: «A fine copia rilegge ogni file dalla destinazione e lo confronta con
    l'originale. La più sicura.»
  - «**Verifica rapida**»: «Controlla che ogni file ci sia e abbia la dimensione giusta. Più veloce,
    non si accorge di un contenuto rovinato.»
- Casella «Scarica e copia anche i file «solo online» di OneDrive *(servono Internet e OneDrive
  acceso)*».
- **«Opzioni avanzate»** (`<details>`):
  - «Copie in parallelo dei file piccoli», un elenco con «Automatico (consigliato)» (valore 0), 1, 2,
    4, 8 e 16;
  - la nota «In automatico Vega ne usa 4, oppure 2 se il disco del PC è meccanico. I file grandi vanno
    sempre uno alla volta, con lettura anticipata.»;
  - la casella «Riduci le animazioni *(per i PC lenti)*» (§6.14).
- Verifica, OneDrive e copie in parallelo restano nella pagina finché non parte la copia. Il programma
  li salva in `Vega.ini` quando riceve `/api/start` (`server.go:303-305`). «Riduci le animazioni»
  invece si salva subito con `/api/settings` (§6.14).

#### «Avvia la copia» e i consigli

- **«Avvia la copia»** (`index.html:92`) è disabilitato finché non c'è almeno una spunta e
  un'unità. Con la finestra stretta resta attaccato in fondo allo schermo (`position: sticky`,
  `style.css:599`).
- Un clic (`start`, `app.js:511-527`) disabilita il pulsante e manda `POST /api/start` (§7.4). Se va
  bene, interroga subito lo stato. Se il programma rifiuta, il messaggio compare sotto il pulsante
  (`#startErr`) e il pulsante torna attivo. I messaggi possibili sono in §7.4, tabella `/api/start`.
- **«Per andare più veloce»** (`<details>`, `index.html:95-104`), cinque consigli:
  1. «Usa una porta **USB 3** (di solito blu) direttamente sul PC: niente hub, niente porte frontali se
     puoi.»
  2. «La velocità la decide soprattutto la penna: un **SSD esterno** o un disco USB 3 è molte volte più
     veloce di una penna economica, soprattutto con tanti file piccoli.»
  3. «Formatta l'unità **exFAT** o **NTFS**, non FAT32 (che non accetta file oltre 4 GB).»
  4. «Su Windows: Gestione dispositivi → Unità disco → la tua unità → Proprietà → Criteri →
     **«Prestazioni migliori»**. Poi però stacca sempre con «Rimozione sicura dell'hardware».»
  5. «Chiudi i programmi sul PC: i file aperti non si copiano e l'antivirus rallenta meno.»

#### «Copie già presenti sulle unità collegate» (`index.html:108-111`, `renderCopies`, `app.js:444-456`)

La scheda compare solo se il programma ha trovato copie. Per ogni copia:

- il nome del PC e il percorso della cartella;
- la data;
- il distintivo dello stato (`STATES`, `app.js:441`):

  | `state` | Testo | Stile |
  |---|---|---|
  | `ok` | «completata» | ok |
  | `note` | «completata con note» | info |
  | `avvisi` | «con errori» | avviso |
  | `incompleta` | «non terminata» | critico |
  | `interrotta` | «interrotta» | critico |
  | altro | «esito non noto» | neutro |

- il totale (`totale`), se c'è;
- se la copia è già stata caricata, il distintivo MEGA (§6.9), con title «Il <quando>, account
  <account>»;
- i pulsanti «Apri la cartella» (`/api/open` con `what: "copia"`), «Rapporto» (solo se esiste,
  `what: "copia-rapporto"`) e «MEGA». Il title di «MEGA» è «Manda questa copia su un account MEGA»,
  oppure «Ultimo caricamento: <stato>, il <quando>». «MEGA» porta alla scheda MEGA con questa copia già
  scelta (`megaGo`, `app.js:1645-1650`).
- Se l'apertura fallisce, compare la finestra «Non riesco ad aprirlo» con il messaggio e «Chiudi».

### 6.4 «Prima di copiare, una cosa da sapere» (conferma)

Dopo l'analisi il programma controlla lo spazio e il file system (`(*Job).preflight`,
`job.go:600-636`). Se trova un problema, passa alla fase `conferma` e aspetta una risposta
(`job.go:635-636`). La pagina apre allora questa finestra (`showConfirm`, `app.js:779-791`); se l'utente
sta guardando un'altra scheda, torna su «Copia dati».

- Titolo: «Prima di copiare, una cosa da sapere».
- Un riquadro per ogni avviso (`warnings`), con titolo, testo ed elenco dei passi. Gli avvisi possibili
  sono due. Le strutture stanno in `.rdata`: off 0x572830 per `spazio` e off 0x572880 per `fat32`.

  | Chiave | Titolo | Testo | Passi |
  |---|---|---|---|
  | `spazio` | «Sulla destinazione non c'è abbastanza spazio» (off 0x487476) | «Le cartelle scelte occupano circa %s, su %s ce ne sono %s liberi: mancano circa %s.» (`job.go:604`). Si può aggiungere la nota sui blocchi dell'unità che comincia con «Nota: questa unità usa blocchi da %s…» (`job.go:611`). | «Annulla e libera spazio sull'unità, oppure togli qualche cartella dalla selezione.» e «Oppure continua: Vega copia quello che entra e segna nel rapporto i file rimasti fuori. Dopo aver liberato spazio basta premere «Riprova i file non copiati».» (`job.go:607-608`) |
  | `fat32` | «%s oltre i 4 GB non possono stare su questa unità», dove %s è «1 file» o «N file» (`job.go:618`) | «%s è formattata %s, che non accetta file più grandi di 4 GB. Resterebbero fuori %s (%s).» (`job.go:619`) | da `fat32Steps` (`job.go:650-658`): il comando `convert %s /FS:NTFS`, la formattazione exFAT o NTFS, «Se continui adesso, quei file restano fuori dalla copia e vengono elencati nel rapporto.» e «Poi premi «Riprova i file non copiati».» |

  Gli avvisi hanno anche un campo `block`, vero per tutti e due, che la pagina non usa. I testi
  completi sono nell'appendice C.
- Pulsanti: «Annulla la copia» e «Continua comunque». Quest'ultimo è il pulsante principale, quindi
  riceve il fuoco all'apertura (`modal`, `app.js:478-484`).
- La finestra non si chiude con Esc né con un clic sullo sfondo (`confirmOpen`, `app.js:1722-1723`).
- Ogni pulsante chiude la finestra e manda `POST /api/confirm` con `{"go": true}` o `{"go": false}`.
  Gli errori si ignorano: decide lo stato successivo.
- **Con «Continua comunque»** la copia prosegue.
- **Con «Annulla la copia»**, `(*Job).abortBeforeCopy` (`job.go:489-497`, cod. 0x6f2b20) cancella la
  cartella della copia appena creata. Lo fa solo per una copia nuova e con `os.Remove`, che toglie solo
  cartelle vuote. Poi mette la fase `annullata`, senza rapporto. Alla richiesta successiva `/api/state`
  vede `annullata`, dimentica il lavoro e risponde `pronto` (`server.go:572-582`, cod. 0x737170-0x737221).
  La pagina torna alla scelta, con le spunte di prima.
- **Difetto visto nel codice** *(inferenza: non provato)*: dopo «Annulla la copia» la variabile
  `confirmOpen` resta vera, perché si azzera solo in `renderRun` e `renderEnd`. Finché non parte un'altra
  copia, le altre finestre (per esempio la Guida) non si chiudono con Esc né con un clic sullo sfondo,
  ma solo con il loro pulsante.

### 6.5 Il lavoro in corso (`#vRun`, `renderRun`, `app.js:704-777`)

- **Passi** in alto: «Analisi», «Copia», «Verifica» (con la verifica completa) oppure «Controllo»
  (con la verifica rapida), «Rapporto». Quello in corso ha la classe `on`, quelli finiti `done`.
- **Rotta:** a sinistra il nome del PC con sotto «origine». A destra il nome dell'unità di
  destinazione (come in §6.3) oppure «Unità esterna», con sotto «destinazione». In mezzo una barra con
  strisce che scorrono a velocità proporzionale alla velocità vera (animazione di 900 ms, fattore tra
  0,35 e 3; `setFlow`, `app.js:657-667`). Durante la verifica le strisce vanno all'indietro.
- **Numero grande:** in analisi è il numero dei file trovati («file trovato» o «file trovati»), dopo è
  la percentuale.
- **Testi e riquadri per fase:**

  | Fase | Titolo | Sotto il titolo | Riquadri |
  |---|---|---|---|
  | `analisi`, `conferma` | «Analisi: conto i file da copiare…» oppure, dal secondo giro, «Riprovo: controllo che cosa manca…» | la cartella in lettura (`scanCur`) | «cartelle lette», «dati da copiare», «trascorso», «problema finora» / «problemi finora» |
  | `copia` | «Copia in corso…» oppure «Copio i file che mancavano…» | «X di Y file, A di B» | «file copiati» (X / Y), «su <totale>», «velocità», «tempo rimasto», «trascorso», problemi |
  | `chiusura` | «Controllo finale…» | «Faccio scrivere tutto sul dispositivo e controllo che ogni file copiato ci sia davvero.» | «file copiati», «dati copiati», «trascorso», problemi |
  | `verifica` (e ogni altra fase) | «Verifica: rileggo i file dalla destinazione…» | «X di Y file riletti e confrontati con l'originale» | «file verificati», «su <totale>», «velocità di rilettura», «tempo rimasto», «trascorso», problemi |

  Il riquadro dei problemi diventa rosso (classe `bad`) se ce n'è almeno uno. Velocità, tempo rimasto e
  tempo trascorso arrivano già scritti dal programma (`speed`, `eta`, `elapsed`); se mancano compare
  «—». I riquadri senza valore per quella fase sono nascosti (sei posti in tutto, `setStats`,
  `app.js:618-627`).
- **Grafico** «andamento della velocità» (`index.html:131-134`): compare dopo 4 misure. La pagina misura
  la velocità da sola: una misura ogni 0,25 s al massimo, media mobile con pesi 0,55 e 0,45, al massimo
  130 punti (`sampleSpeed`, `app.js:629-645`).
- **«In lavorazione»:** i file in copia con la loro barra (`current`: `path`, `size`, `done`). Se non ce
  ne sono, compare un suggerimento: in analisi «La copia parte appena finito il conto.», altrimenti «…».
- **«Ultimi problemi»:** le ultime righe di `recent`, la più nuova in alto, con titolo e percorso.
  Quelle con gravità diversa da `errore` sono in stile nota. Accanto al titolo: «(N in tutto: la copia
  va avanti)». Se non ce ne sono: «Nessun problema finora.»
- **In fondo:** «Destinazione: <cartella della copia>» e il pulsante rosso «Interrompi».

### 6.6 «Interrompere la copia?»

- Finestra (`askStop`, `app.js:793-797`). Titolo «Interrompere la copia?», testo «Quello che è già
  stato copiato resta sulla destinazione e viene elencato nel rapporto. Potrai completarla dopo con
  «Riprova i file non copiati».»
- Pulsanti «Continua a copiare» (chiude) e «Interrompi» (rosso). Non c'è un pulsante principale, quindi
  il fuoco va su «Continua a copiare».
- «Interrompi» manda `POST /api/cancel` con `{}`. La copia finisce con esito `interrotta` e compare il
  rapporto, con il pulsante «Riprendi la copia».

### 6.7 Il rapporto a fine copia (`#vEnd`, `renderEnd`, `app.js:801-880`)

- **Intestazione** (`#endBanner`, classe dell'esito). Un sigillo esagonale con il segno dell'esito:
  spunta per `ok` e `note`, punto esclamativo per `errori`, croce per `interrotta` (`SEAL`,
  `app.js:800`). Poi il titolo e il sottotitolo mandati dal programma (`summary.title`, `summary.sub`;
  per esempio «Copia completata», «Copia interrotta», «Verifica interrotta»; elenco nell'appendice D).
  Se il rapporto non si è potuto scrivere, compare in giallo `reportError`.
- **Azioni**, nell'ordine:

  | Pulsante | Quando | Che cosa fa |
  |---|---|---|
  | «Riprendi la copia» (esito `interrotta`) oppure «Riprova i file non copiati» | `canRetry` o esito `interrotta` | `POST /api/retry` `{}`. Se fallisce, finestra «Non posso riprovare adesso» con il messaggio. |
  | «Apri la cartella della copia» | se il rapporto è stato scritto | `/api/open` `{what: "cartella"}` |
  | «Apri il rapporto» | come sopra | `{what: "rapporto"}` |
  | «Elenco completo (Excel)» | come sopra, e solo con file non copiati o avvisi | `{what: "problemi"}`: apre `Elenco_problemi.csv` |
  | «Carica su MEGA» (title «Manda questa copia su un account MEGA») | rapporto scritto ed esito diverso da `interrotta` | rilegge `/api/info`, cerca questa copia e va alla scheda MEGA con la copia già scelta |
  | «Nuova copia» | sempre | `POST /api/reset` `{}`, svuota i conti e torna alla scelta con le spunte suggerite dal programma |

- **«Controllo dei conti»** (`index.html:167`: «Quello che è stato visto sul PC e che fine ha fatto.»).
  I numeri salgono da zero in 520 ms. Le righe sono:
  - «File trovati nelle cartelle scelte»
  - «Esclusi di proposito (file di sistema)»
  - «Solo online su OneDrive, non copiati»
  - «Da copiare»
  - «copiati adesso»
  - «già presenti nella copia»
  - «non copiati» (rossa se più di zero)
  - solo con la verifica completa: «Riletti e identici all'originale» (verde se sono tanti quanti i
    copiati)
  - «Cartelle ricreate»
  - se ce ne sono: «Cartelle non lette», con «contenuto non visto»

  Sotto le righe: «✔ I conti tornano: <conto>.» oppure «I conti non tornano: <conto>.». Il conto è
  scritto dal programma (`summary.go:193`: «%s da copiare = %s copiati + %s già presenti + %s non
  copiati»).
- **Dati della copia** (`#endInfo`):
  - «Destinazione: **…**»;
  - «Unità: **<etichetta>, <file system>**»;
  - «Durata: **…**», con «, velocità media **…**» se c'è;
  - «Verifica: **completa (impronta SHA-256)**» oppure «**rapida (presenza e dimensione)**»;
  - dal secondo giro: «Tentativi: **N**»;
  - il promemoria «Prima di staccare l'unità: chiudi Vega e usa «Rimozione sicura dell'hardware» di
    Windows.»
- **Problemi** (`#groups`). Senza problemi compare «Nessun problema» con «Tutti i file da copiare sono
  arrivati sulla destinazione.». Altrimenti c'è un riquadro apribile per gruppo (`groupCard`,
  `app.js:889-915`):
  - aperto se è il primo o se i gruppi sono al massimo 3;
  - titolo; conteggio («N file», «N cartelle» o «N file e M cartelle») con la dimensione;
  - il motivo (`why`);
  - «Cosa fare» con i passi;
  - «Che cosa è rimasto fuori», oppure «File interessati» per la gravità `avviso`;
  - gli esempi, una riga per elemento: «(cartella) » se è una cartella, il percorso, e
    «  [codice N: messaggio]».
  - Se gli elementi sono più degli esempi, c'è il pulsante «Mostra tutti (N)». Chiede
    `GET /api/problems?cat=<chiave>&offset=<n>&limit=200` e poi diventa «Altri (N)».
- **Note e esclusi** (`#notes`): le note del programma (titolo, testo, passi, elenco). Poi, se ci sono
  file esclusi di proposito, un riquadro apribile «**N file esclusi di proposito**: non sono dati
  dell'utente» con l'elenco delle regole («<regola>: <numero>» ed esempi).
- Alla prima comparsa di ogni rapporto le parti entrano a scaglioni (classe `arrive`).

**Le 19 categorie di problemi.** I titoli e la gravità vengono dalla tabella in `.data` di `cats.go`
(off 0x83be10-0x83c1a0, 19 voci da 48 byte; decodificata con `script/categorie.py`). I motivi e i
consigli di ogni categoria sono nell'appendice E.

| Voce a | Chiave | Titolo | Titolo a | Gravità |
|---|---|---|---|---|
| 0x83be10 | `in-uso` | File aperti da un programma | 0x47b7ed | errore |
| 0x83be40 | `accesso` | Accesso negato | 0x4712f0 | errore |
| 0x83be70 | `efs` | File cifrati con EFS di Windows | 0x47e7ba | errore |
| 0x83bea0 | `sparito` | File non più presenti al momento della copia | 0x487449 | errore |
| 0x83bed0 | `percorso` | Percorso troppo lungo o non raggiungibile | 0x48519d | errore |
| 0x83bf00 | `nome` | Nome non accettato dalla destinazione | 0x482a7f | errore |
| 0x83bf30 | `fat32` | File più grandi di 4 GB su una destinazione FAT32 | 0x48986f | errore |
| 0x83bf60 | `spazio` | Spazio esaurito sulla destinazione | 0x480bb7 | errore |
| 0x83bf90 | `lettura` | Errori di lettura dal disco del PC | 0x480bd9 | errore |
| 0x83bfc0 | `scrittura` | Errori di scrittura sulla destinazione | 0x483532 | errore |
| 0x83bff0 | `dispositivo` | Destinazione scollegata durante la copia | 0x484659 | errore |
| 0x83c020 | `protetta` | Destinazione protetta da scrittura | 0x480bfb | errore |
| 0x83c050 | `cloud` | File di OneDrive che non si sono scaricati | 0x485a1d | errore |
| 0x83c080 | `virus` | File bloccati dall'antivirus | 0x47c2af | errore |
| 0x83c0b0 | `modificato` | File modificati mentre venivano copiati | 0x483e90 | avviso |
| 0x83c0e0 | `verifica` | Copia non identica all'originale | 0x47f1e9 | errore |
| 0x83c110 | `speciale` | File speciali di sistema (non sono dati) | 0x484681 | nota |
| 0x83c140 | `non-tentato` | File non ancora copiati (copia interrotta) | 0x485a47 | errore |
| 0x83c170 | `altro` | Altri errori | 0x46fbd4 | errore |

### 6.8 La scheda «Programmi» (`#vApps`, `app.js:936-1188`)

La scheda elenca i programmi portatili consigliati e quelli trovati sulla penna, nella cartella
PortableApps. L'elenco e i suoi testi (nomi, descrizioni, categorie) vengono dal catalogo nel
programma, che è l'area catalogo. Qui descrivo come la pagina li mostra.

- **Aggiornamento.** All'apertura della scheda: `GET /api/apps?fresh=1`. Poi ogni 4 s, finché la
  scheda resta aperta: `GET /api/apps` (`loadApps`, `app.js:936-968`). La pagina ridisegna solo se la
  risposta è cambiata. Quando compare un programma nuovo, mostra l'avviso «Ora sulla penna: <nomi>»
  (al massimo 4 nomi, poi « e altri N») e la sua riga si illumina una volta. Sulla linguetta, il
  numero `#tabAppsN` conta i programmi presenti, quelli dell'elenco più gli altri; è nascosto se
  sono zero (`app.js:957-959`).
- **Errore di lettura:** «Non riesco a leggere la penna» con il messaggio, solo se non c'è ancora un
  elenco da mostrare (`app.js:962`).
- **Intestazione** (`appsHead`, `app.js:1035-1080`), in tre casi:
  1. **Problema con la penna** (`problem`): «Collega la penna dei programmi», il testo del programma
     (per esempio «Vega è stato aperto dal disco del PC e non vedo una penna collegata. …»,
     `apps.go:415`) e «Qui sotto trovi comunque l'elenco consigliato, con la spiegazione di ogni
     programma.»
  2. **Manca la Piattaforma PortableApps:**
     - titolo «Per scaricare i programmi serve la Piattaforma PortableApps»;
     - il testo «È il programma ufficiale e gratuito che scarica i programmi portatili sulla penna e li
       tiene aggiornati. Vega non li scarica da solo, perché PortableApps non lo consente ai programmi
       di altri: ti porta nel posto giusto e poi riconosce quello che hai installato.»;
     - tre passi: «Scarica la Piattaforma» («Dal sito ufficiale, pochi megabyte.», pulsante «Apri la
       pagina di download»), «Installala sulla penna» («Avvia il file scaricato e, quando chiede dove,
       scegli l'installazione portatile e la penna **<unità>**.»), «Scegli i programmi» («Torna qui:
       Vega si accorge da solo della Piattaforma e ti mostra come aprirla. L'elenco qui sotto dice quali
       prendere e a che cosa servono.»);
     - la nota sui programmi «dal sito di…», con il pulsante «Apri la cartella PortableApps» oppure
       «Crea e apri la cartella PortableApps»;
     - se ci sono già programmi: «Intanto i programmi già presenti in <cartella> si possono avviare da
       qui.»
  3. **Piattaforma presente:**
     - titolo «Programmi sulla penna <unità>»;
     - il riassunto: «Dei N programmi dell'elenco non ce n'è ancora nessuno: apri PortableApps e
       scaricali.» oppure «X dei N dell'elenco sono pronti, Y dei Z essenziali.», più eventualmente
       « In più ce n'è un altro, fuori elenco.» o « In più ce ne sono altri N, fuori elenco.»;
     - i pulsanti «Apri PortableApps» (principale), «Che cosa manca» e «Apri la cartella»;
     - le istruzioni «Scaricare», «Aggiornare» e «Dal sito del produttore», con i nomi dei menu di
       PortableApps in italiano. Il title riporta i nomi inglesi, per esempio «Con Windows in inglese:
       Apps, Get More Apps, By Title»;
     - la nota «Piattaforma PortableApps <versione>. I nomi delle voci sono quelli della versione 30 in
       italiano.»
  - In più, se Vega è amministratore: «Vega è aperto come amministratore: anche i programmi avviati
    da qui partono come amministratore. Va bene per gli strumenti di diagnosi; i browser e la posta è
    meglio aprirli da PortableApps.»
- **Indice a sinistra** (`renderApps`, `app.js:1127-1149`):
  - la ricerca, con segnaposto «Cerca un programma…» e `aria-label` «Cerca un programma». Cerca in
    nome, nome nello store, produttore, descrizione e uso;
  - le voci «Tutto l'elenco», «Essenziali», una per categoria, «Store PortableApps», «Sito del
    produttore» e, se ce ne sono, «Altri sulla penna». Ognuna ha il conto «X di N»;
  - il gruppo di pulsanti «Tutti», «Mancano», «Ci sono» (`role="group"`, `aria-label` «Mostra»,
    `aria-pressed`).
- **Elenco** (`renderAppsList`, `app.js:1164-1187`). Un gruppo per categoria, con titolo, sottotitolo
  e una fila di puntini (title «X di N sulla penna»). Poi «Altri programmi sulla penna» («Non sono
  nell'elenco consigliato, ma stanno nella cartella PortableApps e si avviano da qui come gli altri.»).
  Se non resta nulla: «Nessun programma corrisponde a «<ricerca>».» oppure «Nessun programma in questa
  vista.». In fondo: «Elenco preparato a <data>. Per lo store fanno fede i nomi e la disponibilità
  decisi da PortableApps, per gli altri la pagina del produttore. «Gratuito» non vuol dire sempre
  libero per l'uso in azienda: la licenza è sulla pagina ufficiale di ogni programma.» e il pulsante
  «Vedi lo store di PortableApps sul sito» (`POST /api/apps/web {what: "elenco"}`).
- **Una riga per programma** (`appRow`, `app.js:1082-1125`):
  - l'icona, letta da `GET /api/apps/icon?key=…&v=<versione>` solo per i programmi presenti che ne
    hanno una (`icon`). Se manca o non si legge, compaiono i primi due caratteri del nome, tolti
    quelli che non sono lettere o cifre;
  - il nome, la versione se c'è, la descrizione, quando serve (`when`) e la posizione
    «PortableApps\<cartella>»;
  - le etichette «essenziale», «open source» o «gratuito», «dal sito di <produttore>», «come
    amministratore», «oltre 100 MB», «centinaia di MB», «N copie: apro la più recente» e «licenza: non
    per uso in azienda», ciascuna con il suo title;
  - le azioni:

    | Stato | Azioni |
    |---|---|
    | presente e avviabile | «Apri» (`POST /api/apps/run {key}`); se è dal sito, anche «Sito ufficiale» |
    | cartella presente ma programma mancante | la scritta «Da reinstallare»; se è dal sito, «Sito ufficiale» |
    | assente | la scritta «Da scaricare» e «Sito ufficiale» (dal sito) o «Pagina ufficiale» (store), con `POST /api/apps/web {what: "programma", id}` |

  - Avvisi di «Apri»: «Avvio <nome>…». Se servono i permessi e Vega non li ha, prima «Windows chiede
    conferma per aprire <nome> come amministratore» e poi «<nome> è partito».
- **«Che cosa manca»** (`showMissing`, `app.js:1003-1033`):
  - se non manca niente: «Non manca niente», «Tutti i programmi dell'elenco sono già sulla penna.»;
  - altrimenti «Che cosa manca sulla penna», con due parti. «Dallo store di PortableApps»: in ordine
    alfabetico secondo il nome nello store («In ordine alfabetico, come li trovi nella Piattaforma
    scegliendo «Per Titolo». Quelli segnati sono gli essenziali.»). «Dal sito del produttore»: con il
    pulsante «Mostrali nell'elenco»;
  - la seconda parte dice: «PortableApps questi non li ha: si scaricano dalla loro pagina ufficiale e
    si mettono nella cartella PortableApps.»;
  - i pulsanti «Chiudi», «Copia solo gli essenziali (N)» (solo se gli essenziali mancanti sono meno
    di tutti i mancanti dello store), «Copia l'elenco dello store (N)» e «Apri PortableApps» (solo se
    la Piattaforma c'è). «Copia» mette negli appunti i nomi dello store, uno per riga (fine riga
    CRLF), e conferma con «Elenco copiato negli appunti» o «Elenco degli essenziali copiato negli
    appunti». Se non riesce, nemmeno col vecchio `execCommand('copy')`: «Non sono riuscito a copiare:
    selezionalo a mano» (`copyText`, `app.js:986-1000`).
- **Chiamate** (`appsCall`, `app.js:970-986`): il pulsante premuto mostra una rotellina e torna attivo
  dopo 900 ms. Gli errori diventano avvisi rossi, che durano 5,2 s.
- **«Apri la cartella»** chiama `POST /api/apps/folder {}`. Gli avvisi sono «Ho creato la cartella
  PortableApps sulla penna» (se l'ha creata) oppure «Apro la cartella…».

### 6.9 La scheda «MEGA» (`#vMega`, `app.js:1190-1650`)

La scheda ha quattro viste. La pagina sceglie quale mostrare da `/api/mega/state` (`megaPaint`,
`app.js:1232-1246`):

- `login`, se non si è collegati (anche durante l'accesso, stato `accesso`);
- `dentro`, se si è collegati e non c'è un lavoro;
- `lavoro`, durante un caricamento;
- `esito`, a caricamento finito (fase `finito`).

Se il programma parla con un server finto, in cima c'è la fascia «Modalità di prova: Vega sta parlando
con un server MEGA simulato su questo PC, non con MEGA.» (`simulato`, `app.js:1255`).

**Stato MEGA di una copia** (`MEGA_ST`, `app.js:1197`), usato qui e nell'elenco delle copie:

| Valore | Testo | Stile |
|---|---|---|
| `ok` | «su MEGA» | ok |
| `note` | «su MEGA, con note» | info |
| `errori` | «su MEGA in parte» | avviso |
| `interrotta` | «caricamento interrotto» | critico |
| `bloccato` | «caricamento non avviato» | critico |
| `sconosciuto` o altro | «caricamento: esito non noto» | neutro |

#### Accesso (`megaBuildLogin`, `app.js:1258-1299`)

- Scheda «1» «Accedi a MEGA», sotto: «L'account su cui mandare una copia già fatta sulla penna.»
- Campi:
  - «Email dell'account»: `type="email"`, segnaposto un indirizzo di esempio (`nome@` più un dominio
    di esempio), senza completamento automatico né correttore;
  - «Password»: `type="password"`, con il pulsante «Mostra» / «Nascondi» (`aria-pressed`);
  - «Codice a 6 cifre dell'app di autenticazione»: nascosto finché il programma non lo chiede
    (`codice` vero). È numerico (`inputmode="numeric"`), lungo al massimo 7 caratteri, con segnaposto
    «000000». Il programma toglie gli spazi, quindi «123 456» va bene (`megaserver.go:153`).
- Invio in un campo vale come «Accedi». Il fuoco va sull'email; quando compare il campo del codice,
  va lì. Durante l'accesso i tre campi sono disabilitati (`megaUpLogin`, `app.js:1299-1315`).
- Errori in un riquadro `role="alert"`. Lo stile è informativo, non di errore, quando `codErr` vale
  `codice`.
- Pulsanti «Accedi» e, durante l'accesso, «Annulla». Durante l'accesso «Accedi» mostra la rotellina e
  «Accesso in corso…». Se il programma impone un'attesa (`attesa`), il pulsante diventa «Riprova tra
  N s» ed è disabilitato. Sotto compare il messaggio del programma (`messaggio`); subito dopo l'invio la
  pagina scrive da sola «Mi collego a MEGA…».
- Se si è arrivati qui con una copia già scelta: «Dopo l'accesso ti chiedo conferma e carico la copia
  <cartella>.»
- Nota sotto: «La password serve solo a entrare: Vega non la scrive né sulla penna né sul PC, e quando
  lo chiudi esce da MEGA.»
- A destra, «Prima di accedere», quattro punti:
  1. «I file partono dal PC **già cifrati** con la chiave dell'account, come quelli caricati dai
     programmi di MEGA.»
  2. «Finiscono in **Cloud Drive › STARNET Vega › nome della copia**. Il resto dell'account non viene
     toccato e Vega su MEGA non cancella nulla.»
  3. «Conviene un **account MEGA dedicato alle copie**, con la verifica in due passaggi: la password
     viene scritta su PC che non sono tuoi.»
  4. «Copie con dati di pazienti o di altre persone vanno solo su un account che l'organizzazione è
     autorizzata a usare per quei dati.»

  Più il pulsante «Come funziona il caricamento».
- `megaLogin` (`app.js:1316-1330`) parte solo se lo stato è `fuori`, senza attesa. Manda
  `POST /api/mega/login {email, password, codice}`. Il codice è vuoto se il campo è nascosto. I
  controlli del programma e i loro messaggi sono in §7.4.

#### Collegato: «Scegli la copia da caricare» (`megaBuildIn` e `megaUpIn`, `app.js:1337-1382`)

- In alto: «Collegato a MEGA come» e l'email; «**<libero>** liberi su <totale>» con una barra (title
  «In azzurro lo spazio già occupato sull'account»); il pulsante «Esci da MEGA». Se l'uscita non
  riesce: finestra «Non posso uscire adesso».
- Scheda «2» «Scegli la copia da caricare», sotto: «Le copie presenti sulle unità collegate. Su MEGA
  ognuna va in una cartella sua, dentro STARNET Vega.» A destra «Come funziona».
- Senza copie: «Sulle unità collegate non ci sono copie. Fanne una dalla scheda «Copia dati», poi
  torna qui.»
- Durante una copia: «C'è una copia in corso: potrai caricare su MEGA quando sarà finita.» I pulsanti
  sono disabilitati.
- Per ogni copia: PC, cartella, data, stato della copia, totale, stato MEGA con «il <quando>, su
  <account>» oppure «Non ancora caricata». Poi «Rapporto» (se già caricata, `what: "mega-rapporto"`) e
  un pulsante: «Carica su MEGA» (mai caricata, principale), «Aggiorna su MEGA» (stato `ok` o `note`)
  oppure «Riprendi» (altri stati, principale).

#### «Caricare questa copia su MEGA?» (`megaConfirm`, `app.js:1383-1400`)

- In grassetto il PC, poi «, copia del <data>» e « (<totale>)».
- L'elenco:
  - «Account: **<email>** (<libero> liberi)»;
  - «Su MEGA va in **Cloud Drive › STARNET Vega › <cartella>**.». Se la stessa copia era già andata,
    con lo stesso account, nella vecchia cartella `SalvaDati`: «Su MEGA l'ultima volta è andata in
    **Cloud Drive › SalvaDati › <cartella>**: se quella cartella c'è ancora, continuo lì.»
    (`megaWhere`, `app.js:1249-1254`);
  - «Prima di caricare controllo lo spazio e faccio una prova di andata e ritorno con un file piccolo.
    I file già presenti su MEGA non vengono rispediti.»;
  - «Tieni la penna collegata e il PC acceso: i file piccoli sono lenti da caricare, perché MEGA li
    conferma uno per uno.»
- Se la copia è `incompleta`, `interrotta` o `avvisi`, un riquadro «Questa copia non è completa»: «Il
  suo rapporto dice «<stato>»: su MEGA arriverà quello che c'è sulla penna, non di più.»
- Pulsanti «Annulla» e «Carica su MEGA» (principale). Il secondo manda
  `POST /api/mega/start {root, folder}`. Se fallisce: finestra «Il caricamento non parte» con il
  messaggio.

#### Caricamento in corso (`megaBuildRun` e `megaUpRun`, `app.js:1412-1551`)

- Passi «Analisi», «Prova», «Caricamento», «Controllo». La fase `cartelle` conta come «Caricamento».
- Rotta: «Copia di <PC>» (o il nome della cartella) con sotto «copia sulla penna»; l'email (o «MEGA»)
  con sotto «account MEGA».
- Testi per fase:

  | Fase | Titolo | Sotto il titolo | Riquadri |
  |---|---|---|---|
  | `analisi` | «Analisi: confronto la copia con quello che c'è su MEGA…» oppure, dal secondo giro, «Riprendo: guardo che cosa manca su MEGA…» | «In questa fase non viene modificato nulla.» | numero grande: «file nella copia»; poi «nella copia», «trascorso», problemi |
  | `prova` | «Prova di andata e ritorno…» | «Mando su MEGA un file piccolo, lo riprendo e lo confronto. Se non torna identico non carico nulla.» | «file da caricare», «da caricare», «già su MEGA», «trascorso», problemi |
  | `cartelle` | «Creo le cartelle su MEGA…» | «X di Y cartelle» | «cartelle create», «file da caricare», «da caricare», «trascorso», problemi |
  | `caricamento` | «Caricamento in corso…» oppure «Carico quello che mancava…» | «X di Y file, A di B» | «file caricati», «su …», «velocità», «tempo rimasto», «trascorso», problemi |
  | `controllo` (e ogni altra fase) | «Controllo finale…» | «Verifico che ogni file risulti su MEGA con la sua dimensione, poi ne riscarico alcuni e li confronto con l'originale.» | «file caricati», «caricati», «già su MEGA», «trascorso», problemi |

  Il riquadro dei problemi dice «N problema finora» o «N problemi finora» e diventa rosso sopra zero.
  I riquadri senza valore restano nascosti (sei posti, `app.js:1512-1519`). I suggerimenti
  nell'elenco vuoto sono «Il caricamento parte dopo l'analisi e la prova.», «Il caricamento parte se
  la prova riesce.», «I file partono appena pronte le cartelle.» e «Ancora un momento.».
- Una nota del programma (`nota`) compare in un riquadro `role="status"` e ferma l'animazione. Le
  note trovate nell'exe sono «MEGA è occupato: aspetto e riprovo.» (megacarica.go:302, off 0x482015)
  e «La rete non risponde: aspetto e riprovo. » (megacarica.go:309, off 0x4851ef), che il programma
  completa con altro testo.
- «In caricamento» mostra i file in corso, ognuno con la sua barra. «Ultimi problemi» mostra motivo
  e percorso; se è vuoto, «Nessun problema finora.». Accanto al titolo: «(1 file non caricato: li
  riprovo alla fine)» o «(N file non caricati: li riprovo alla fine)».
- In fondo: «Su MEGA: Cloud Drive › …» e «Interrompi». La finestra «Interrompere il caricamento?»
  dice «Quello che è già arrivato resta su MEGA. Potrai riprendere dopo: Vega caricherà solo quello che
  manca.», con «Continua a caricare» e «Interrompi» (rosso, manda `POST /api/mega/cancel {}`).

#### Esito del caricamento (`megaBuildEnd`, `app.js:1559-1621`)

- Intestazione con sigillo, `titolo` e `sotto` del programma, ed eventuale `erroreRapporto`. Lo
  stile segue l'esito; `bloccato` usa lo stile di `errori`.
- Azioni:
  - se `puoRiprovare`: «Accedi di nuovo e riprendi» (se non si è più collegati: azzera con
    `/api/mega/reset`, ricorda la copia e torna all'accesso), «Riprendi il caricamento» (esito
    `interrotta`) oppure «Riprova»;
  - «Apri il rapporto del caricamento» (se c'è il rapporto: `Caricamento_MEGA.txt`);
  - «Apri la cartella della copia»;
  - «Torna alle copie» (`POST /api/mega/reset {}`).
- A sinistra:
  - «Che cosa è rimasto fuori», oppure «Problemi incontrati prima dell'interruzione», con «1 voce» o
    «N voci», la frase ««Riprova» ritenta solo questi file: quelli già arrivati non vengono
    rispediti.», l'elenco con percorso e motivo e «Gli altri N sono nel rapporto del caricamento.»;
  - oppure, se è andata bene, «Nessun problema» con «Tutti i file della copia risultano su MEGA.»;
  - le note del programma;
  - il riquadro «Da sapere» con tre punti: «Su MEGA i file portano la data del caricamento: la data
    originale resta nella copia sulla penna.», «Nel conto ci sono anche i file che Vega tiene nella
    copia: il rapporto, l'elenco dei problemi e, se c'è, il file delle impronte SHA-256, che serve a
    controllare i file dopo averli riscaricati.» e «Per riavere i file basta entrare su mega.nz, o
    usare un programma di MEGA, con lo stesso account.».
- A destra:
  - «I conti del caricamento»: «File nella copia», «caricati adesso», «già presenti su MEGA», «non
    caricati», «Cartelle create su MEGA» e, se ci sono, «Versioni precedenti rinominate»;
  - «Controlli fatti»: «Prova di andata e ritorno», «Controllo finale», «Verifica a campione», con il
    testo del programma oppure «non fatto». È rosso se il testo comincia con «NON», «non riuscita» o
    «non completata»;
  - «Account:», «Su MEGA: Cloud Drive › …», «Copia:», «Durata:» (con velocità media) e «Spazio su
    MEGA: **<occupato> occupati su <totale>**».

#### «Come funziona il caricamento su MEGA» (`megaGuide`, `app.js:1623-1643`)

Cinque passi: «**Accedi.**», «**Scegli una copia.**», «**Analisi e prova.**», «**Caricamento.**» (con
«Tre file alla volta.») e «**Controllo.**». Poi «Che cosa succede su MEGA» (tre punti) e «Sicurezza»
(quattro punti, tra cui «Vega parla con MEGA attraverso go-mega, una libreria libera (la stessa di
rclone), non con un programma ufficiale di MEGA…»). Pulsante «Ho capito». Il testo intero è in
`app.js:1625-1642`.

### 6.10 «Come funziona Vega» (`showGuide`, `app.js:492-508`)

- Quattro passi: «**Cosa copiare.**», «**Dove.**», «**Avvia la copia.**», «**Rapporto.**». Il secondo
  dice: «La penna o il disco esterno. Vega crea una cartella SalvaDati_nomePC_data e dentro ricrea la
  stessa struttura del PC: C\Users\nome\Desktop e così via.»
- Poi: «Il disco del PC viene solo letto: Vega non modifica e non cancella nulla sul computer.»
- Poi: «Nella cartella della copia restano Rapporto_SalvaDati.html (da aprire o stampare),
  Rapporto_SalvaDati.txt e, con la verifica completa, Verifica_SalvaDati.sha256 con le impronte dei
  file.»
- I paragrafi «**Programmi.**» e «**MEGA.**», quest'ultimo con il pulsante «Come funziona il
  caricamento».
- Il promemoria «Prima di staccare la penna chiudi Vega e usa «Rimozione sicura dell'hardware».», la
  riga «<app> per Windows <versione>» e il pulsante «Ho capito».

### 6.11 Le finestre di errore e di conferma

Tutte usano `#modal` (`modal`, `app.js:477-490`; `modal` 478-484, `closeModal` 485-489). All'apertura la funzione ricorda l'elemento che aveva
il fuoco e mette il fuoco sul pulsante principale, o sul primo pulsante. Alla chiusura il fuoco torna
all'elemento di prima. Esc e il clic sullo sfondo chiudono, tranne durante la conferma (§6.4).

| Titolo | Quando | Pulsanti |
|---|---|---|
| «Non riesco ad aprirlo» | `/api/open` fallisce | «Chiudi» |
| «Prima di copiare, una cosa da sapere» | fase `conferma` | «Annulla la copia», «Continua comunque» |
| «Interrompere la copia?» | «Interrompi» | «Continua a copiare», «Interrompi» |
| «Non posso riprovare adesso» | `/api/retry` fallisce | «Chiudi» |
| «Non manca niente» / «Che cosa manca sulla penna» | «Che cosa manca» | §6.8 |
| «Non posso uscire adesso» | `/api/mega/logout` fallisce | «Chiudi» |
| «Caricare questa copia su MEGA?» | scelta di una copia | «Annulla», «Carica su MEGA» |
| «Il caricamento non parte» | `/api/mega/start` fallisce | «Chiudi» |
| «Interrompere il caricamento?» | «Interrompi» su MEGA | «Continua a caricare», «Interrompi» |
| «Riapro Vega come amministratore…» | `/api/elevate` riuscito | nessuno |
| «Non è stato possibile» | `/api/elevate` fallisce | «Chiudi» |
| «Come funziona Vega» | «Guida» | «Ho capito» |
| «Come funziona il caricamento su MEGA» | dalla guida o dalla scheda MEGA | «Ho capito» |

Il testo delle finestre di errore è il messaggio del programma (`error` nella risposta JSON), elencato
in §7.4.

### 6.12 Gli avvisi brevi (toast)

`toast` (`app.js:84-89`) aggiunge un riquadro in `#toasts`, che ha `aria-live="polite"`. Un avviso
normale dura 2,6 s e sparisce in 0,4 s; un avviso di errore (classe `err`) dura 5,2 s. Li usa solo la
scheda Programmi:

- «Ora sulla penna: …»;
- «Avvio <nome>…», «<nome> è partito», «Windows chiede conferma per aprire <nome> come
  amministratore»;
- «Apro la pagina nel browser…», «Apro PortableApps…», «Apro la cartella…», «Ho creato la cartella
  PortableApps sulla penna»;
- «Elenco copiato negli appunti», «Elenco degli essenziali copiato negli appunti», «Non sono riuscito
  a copiare: selezionalo a mano»;
- i messaggi di errore del programma (§7.4, endpoint `apps/*`).

### 6.13 «Riavvia come amministratore»

1. Il pulsante in alto compare solo se il programma dice `canElevate: true`.
2. Un clic manda `POST /api/elevate {}` (`elevate`, `app.js:1704-1711`).
3. Il programma (`hElevate`, `server.go:471-497`):
   - rifiuta con 409 «Aspetta la fine della copia.» se c'è una copia (`server.go:473`);
   - rifiuta con 409 «Aspetta la fine del caricamento su MEGA.» se c'è un caricamento
     (`server.go:477`);
   - rilegge le informazioni (`buildInfo`, `server.go:480`) e prepara gli argomenti per la nuova
     istanza: `--takeover`; poi `--profilo=<percorso>` per la radice segnata come utente attuale
     (`current`); poi `--extra=<etichetta>|<percorso>` per ogni radice di tipo `reindirizzata`
     (un solo giro sulle radici, elementi di 0x48 byte, cod. 0x7368d0-0x736b94: `current` letto a cod. 0x736934, confronto di `kind` con «reindirizzata» a cod. 0x736a2d-0x736a67). Così la nuova istanza,
     che può girare con un altro account, ritrova il profilo e le cartelle spostate dell'utente di
     partenza *(scopo dedotto)*;
   - avvia Vega con la richiesta di permessi di Windows (`relaunchElevated`, `plat_windows.go:552`).
     Se l'utente risponde no: 409 «Windows non ha concesso i permessi di amministratore (richiesta
     annullata).» (`server.go:491`);
   - se va bene risponde `{"ok":true}` e dopo 0,4 s spegne il proprio server (`server.go:495-497`,
     costante 0x17d78400 ns).
4. La pagina mostra «Riapro Vega come amministratore…» e «Questa finestra si chiude da sola: ne sta
   arrivando una nuova.». In caso di errore mostra «Non è stato possibile» con il messaggio.
5. La nuova istanza parte con `--takeover`, quindi non cerca l'istanza vecchia (§4.2, punto 4), e apre
   la sua finestra.

### 6.14 «Riduci le animazioni»

- La casella sta in «Opzioni avanzate» (`index.html:88`). Il valore iniziale viene da
  `settings.motion` di `/api/info` (`ridotte` o `normali`, `app.js:1688`).
- Cambiandola, `setCalm(on, true)` (`app.js:470-474`, collegata a `app.js:1720`) mette o toglie la classe `calm` su `<html>` e
  manda subito `POST /api/settings` con tutte e quattro le impostazioni: `verify`, `cloud` (`scarica`
  o `salta`), `threads`, `motion` (`ridotte` o `normali`). Il programma le salva in `Vega.ini`
  (`hSettings`).
- **Effetto.** Nel CSS, `html.calm` ha la stessa regola di `prefers-reduced-motion: reduce`
  (animazioni e transizioni a 0,01 ms, ritardi a 0, un solo giro: `style.css:614-617`), più una
  regola sua per il sigillo finale: `html.calm .seal .s-hex, html.calm .seal .s-mark {
  stroke-dashoffset: 0; }` (`style.css:618`), che lo mostra già disegnato invece di farlo tracciare
  (`style.css:355-357`). Il commento sopra le regole dice: «Chi chiede meno movimento (a Windows o
  dalle opzioni) lo ottiene.» (`style.css:613`). Nel codice, `still()` è vera con l'una o con l'altra (`app.js:60-62`), e
  allora:
  - i numeri saltano al valore nuovo invece di scorrere (`tween`);
  - le schermate compaiono senza dissolvenza;
  - le strisce della rotta e l'animazione del caricamento MEGA restano ferme.

### 6.15 I percorsi, passo per passo

Ogni passo dice che cosa fa l'utente, che cosa chiede la pagina e che cosa compare. Le chiamate sono
descritte in §7.4.

**A. Una copia nuova, dall'apertura al rapporto**

1. Doppio clic su `Vega.exe`. Il programma apre la finestra sull'indirizzo
   `http://127.0.0.1:<porta>/?k=<gettone>` (`runUI`, `server.go:77`, off 0x479f6f). Il server mette il
   cookie `vega<porta>` e rimanda a `/` (302, §7.1).
2. Compare «Avvio» (§6.2). La pagina chiede, in quest'ordine: `GET /api/info`, `GET /api/state`,
   `GET /api/apps` e `GET /api/mega/state` (`app.js:1733-1739`).
3. Lo stato è `pronto`: compare la scelta (§6.3). L'albero parte dalle radici (`roots`). Le spunte
   iniziali vengono da `include` ed `exclude`, le cartelle aperte da `expand`. Per ogni cartella aperta
   la pagina chiede `GET /api/dir`, per ogni riga `GET /api/size`, due alla volta.
4. L'utente sistema le spunte. Poi sceglie l'unità, «Nuova copia» o «Aggiorna la copia esistente», la
   verifica, OneDrive e le copie in parallelo.
5. «Avvia la copia» manda `POST /api/start`. Se il programma rifiuta, il messaggio compare sotto il
   pulsante e si resta sulla scelta.
6. Il programma risponde `{ok, destDir}` e parte. La pagina chiede `GET /api/state` subito e poi ogni
   450 ms. La schermata del lavoro (§6.5) segue le fasi `analisi` → `copia` → `chiusura` → `verifica`
   → `finito`.
7. Se dopo l'analisi manca spazio o l'unità è FAT32, la fase diventa `conferma` e compare la finestra
   di §6.4. «Continua comunque» manda `POST /api/confirm {"go":true}` e si torna al punto 6. «Annulla la
   copia» manda `{"go":false}`: il programma toglie la cartella vuota e si torna alla scelta.
8. «Interrompi» apre «Interrompere la copia?». Confermando parte `POST /api/cancel`, e la copia finisce
   con esito `interrotta`.
9. Fase `finito` con `summary`: compare il rapporto (§6.7). Da qui:
   - «Apri il rapporto», «Apri la cartella della copia» ed «Elenco completo (Excel)» mandano
     `POST /api/open`;
   - «Mostra tutti (N)» manda `GET /api/problems`;
   - «Riprova i file non copiati» o «Riprendi la copia» manda `POST /api/retry`. La copia riparte dal
     punto 6, con il giro successivo;
   - «Carica su MEGA» porta alla scheda MEGA con la copia scelta (percorso C);
   - «Nuova copia» manda `POST /api/reset`, rilegge `/api/info` e torna al punto 3.

**B. Aggiornare una copia già fatta da questo PC**

1. Al punto 4 di A, sull'unità scelta ci sono copie di questo PC (`samePC`). L'utente sceglie
   «Aggiorna la copia esistente» (§6.3).
2. «Avvia la copia» manda `mode: "aggiorna"` e `folder: <nome della copia>`. Il programma controlla
   che il nome cominci con `SalvaDati_` (maiuscole e minuscole indifferenti), che non contenga `\`, `/`
   o `:` e che la cartella esista (`job.go:364-369`; dettagli e prove in §9.1, punto 4).
3. Il resto è come in A. Il programma copia solo i file nuovi, cambiati o mancanti.

**C. Mandare una copia su MEGA**

1. Si arriva dalla scheda «MEGA», oppure dal pulsante «MEGA» di una copia o da «Carica su MEGA» nel
   rapporto. Negli ultimi due casi la copia è già scelta (`megaGo`, `app.js:1645-1650`).
2. Se non si è collegati, compare l'accesso (§6.9). «Accedi» manda `POST /api/mega/login`. La pagina
   chiede `GET /api/mega/state` ogni 450 ms finché l'accesso è in corso. Se MEGA vuole il codice a 6
   cifre, compare il campo (`codice`) e si preme di nuovo «Accedi».
3. Collegati: se c'era una copia scelta, compare subito «Caricare questa copia su MEGA?»; altrimenti
   l'elenco delle copie, da cui si sceglie.
4. «Carica su MEGA» manda `POST /api/mega/start {root, folder}`. Il caricamento passa per `analisi`,
   `prova`, `cartelle`, `caricamento` e `controllo`.
5. «Interrompi» apre «Interrompere il caricamento?». Confermando parte `POST /api/mega/cancel`.
6. Fase `finito`: compare l'esito. «Riprova», «Riprendi il caricamento» o «Accedi di nuovo e
   riprendi» rimandano `POST /api/mega/start`, quest'ultimo dopo un nuovo accesso. «Torna alle copie»
   manda `POST /api/mega/reset`. «Esci da MEGA» manda `POST /api/mega/logout`.

**D. Prendere i programmi portatili**

1. Scheda «Programmi»: `GET /api/apps?fresh=1`, poi `GET /api/apps` ogni 4 s.
2. Senza Piattaforma, «Apri la pagina di download» manda `POST /api/apps/web {what: "piattaforma"}`.
   Il programma apre nel browser `https://portableapps.com/download` (`apps.go:720`, off 0x47feef).
3. Con la Piattaforma, «Apri PortableApps» manda `POST /api/apps/platform`. Quando un programma nuovo
   compare sulla penna, la pagina lo annuncia con «Ora sulla penna: …».
4. «Apri» su una riga manda `POST /api/apps/run {key}`.

**E. Diventare amministratore**

1. «Riavvia come amministratore» manda `POST /api/elevate` (§6.13).
2. Windows chiede il permesso. Se l'utente accetta, si apre una finestra nuova e la vecchia si chiude
   da sola dopo 0,4 s. Se rifiuta, compare «Non è stato possibile».

**F. Chiudere**

1. Chiudendo la finestra durante una copia o un caricamento, il programma chiede conferma con una
   finestra di Windows (§4.4).
2. Chiudendo la pagina, la pagina manda `POST /api/bye` con `keepalive` (`app.js:1729-1731`). Se la
   pagina non può più parlare col programma, dopo 5 richieste fallite di fila compare «Vega è stato
   chiuso» (§4.6).

---

## 7. Passo 3: le API tra pagina e programma

### 7.1 Trasporto e sicurezza

- **Server.** `net/http` in ascolto su `127.0.0.1`, porta scelta dal sistema se non c'è `--port`
  (`newServer`, da `server.go:58`). La pagina è servita da `fs.Sub(…, "ui")` (`serve`, `server.go:87`,
  off 0x4697a5). I 28 percorsi `/api/...` sono registrati in `server.go:108-135`. Ognuno passa per lo
  stesso controllo (`api`, `server.go:147-177`), ripetuto nelle 28 funzioni `api.func2`…`api.func29`.
- **La pagina** (`serve.func1`, `server.go:89-106`):
  1. l'host deve essere `127.0.0.1:<porta>` o `localhost:<porta>` (`hostOK`, `server.go:142`, off
     0x46e71c e 0x46e726). Altrimenti risponde 403 con il testo semplice «host non consentito»
     (`server.go:91`, cod. 0x73329a);
  2. se l'indirizzo ha un `k` non vuoto, lo confronta col gettone a tempo costante (cod.
     0x7333dd-0x7333fb). Se coincide, mette il cookie `vega<porta>` = gettone, con `Path=/`,
     `HttpOnly` e `SameSite=Strict` (cod. 0x733357-0x7333a0: HttpOnly a +0x79, SameSite 3). In tutti
     e due i casi rimanda a `/` con 302 (cod. 0x7333c9), così il gettone sparisce dall'indirizzo;
  3. senza `k`, serve il file con tre intestazioni: `Cache-Control: no-store`,
     `X-Content-Type-Options: nosniff` e `Content-Security-Policy: default-src 'self'; img-src 'self'
     data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'` (off 0x493dc1).
- **Ogni chiamata `/api`** (`server.go:147-177`, controlli in quest'ordine):

  | Riga | Controllo | Se non va | Prova |
  |---|---|---|---|
  | 148 | mette `Cache-Control: no-store` | — | cod. 0x72bbca |
  | 149-150 | host come sopra | 403 «host non consentito» | off 0x475355 |
  | 153-154 | se c'è `Origin`, dev'essere `http://` + host | 403 «origine non consentita» | off 0x4779c3 |
  | 157-158 | `Sec-Fetch-Site` non può essere `cross-site` né `same-site` | 403 «origine non consentita» | cod. 0x72bcad-0x72bcfb |
  | 161-166 | gettone dall'intestazione `X-Vega-Token` o, se manca, dal cookie `vega<porta>`; confronto con `crypto/subtle.ConstantTimeCompare` | 401 «Apri Vega con un doppio clic su Vega.exe.» | off 0x485241, cod. 0x72bdc0 |
  | 170-171 | `GET` passa; `POST` passa solo con `X-Vega: 1`; ogni altro metodo no | 403 «richiesta non consentita» | off 0x47960c, cod. 0x72bde0-0x72be45 |
  | 176-177 | segna l'ora dell'ultima richiesta e che la pagina si è vista | — | cod. 0x72be76-0x72beac |

- **La pagina** manda `GET` senza intestazioni. Manda `POST` con `Content-Type: application/json`,
  `X-Vega: 1` e il corpo JSON (`api`, `app.js:102-122`). Il cookie lo manda il browser da solo. La
  pagina non conosce il gettone.
- **Il gettone in intestazione** serve all'istanza nuova che cerca quella già aperta: legge porta e
  gettone dal file di blocco e chiama `GET /api/hello` con `X-Vega-Token` (`existingInstance`,
  `main.go:56-75`, off 0x47ced7 e 0x46fc7c).

### 7.2 Formato delle risposte e degli errori

- Le risposte sono JSON (`jsonOut`, `server.go`). Fa eccezione `/api/apps/icon`, che manda un PNG.
- Gli errori sono `{"error": "<messaggio>"}` con il codice HTTP (`jsonErr`). Ho trovato 190 chiamate
  a `jsonErr`, tutte con un codice: 140 sono i controlli comuni ripetuti nelle 28 funzioni, le altre
  50 sono nei singoli endpoint (`strumenti/errori_api.tsv`, prodotto da `script/errori_api.py`).
  Fanno eccezione la pagina con l'host sbagliato e l'icona che non c'è, che usano `net/http.Error`
  con testo semplice.
- **La pagina** (`app.js:113-121`): se la risposta non è 2xx, legge `error` e lo mostra così com'è
  (finestra, riquadro o avviso). Se manca, scrive «Errore <codice>». Se `fetch` fallisce, conta il
  fallimento; dopo 5 fallimenti di fila mostra `#gone`. La prima risposta buona azzera il conto e
  nasconde `#gone`.
- Un 401 su `/api/info` scrive il messaggio nella schermata di avvio (`#bootMsg`, `app.js:1675-1677`).

### 7.3 Ordine delle chiamate e intervalli

| Quando | Chiamate | Intervallo | Prova |
|---|---|---|---|
| Apertura | `info` → `state` → `apps` → `mega/state`, in quest'ordine | una volta | `app.js:1733-1739` |
| Stato della copia | `GET /api/state` | 450 ms se c'è un lavoro (fase diversa da `pronto` e `finito`), altrimenti 1500 ms. Senza fine | `poll`, `app.js:1654-1669` |
| Informazioni | `GET /api/info` | con lo stato `pronto`, se sono passati più di 5 s dall'ultima volta; aprendo la scheda MEGA, se sono passati più di 2,5 s; dopo «Nuova copia»; premendo «Carica su MEGA» nel rapporto; a fine caricamento MEGA | `app.js:1662`, `576`, `925`, `823`, `1210` |
| Cartelle | `GET /api/dir?path=` | quando si apre una cartella dell'albero, una volta | `app.js:334` |
| Dimensioni | `GET /api/size?path=[&own=1]` | in coda, al massimo 2 insieme. Una risposta con `partial: true` non resta in memoria e verrà richiesta | `wantSize`/`pump`, `app.js:193-221` |
| Programmi | `GET /api/apps` | aprendo la scheda con `?fresh=1`, poi ogni 4 s finché la scheda resta aperta; una volta all'avvio | `loadApps`, `app.js:936-968`, `setTab` `app.js:568-570` |
| Stato MEGA | `GET /api/mega/state` | 450 ms durante accesso o caricamento, 1500 ms con la scheda MEGA aperta, 5000 ms altrimenti. Senza fine | `megaPoll`, `app.js:1199-1214` |
| Chiusura della pagina | `POST /api/bye` con `keepalive` | all'evento `pagehide` | `app.js:1729-1731` |

Le richieste di stato non si sovrappongono: ogni giro parte dopo la risposta del precedente
(`clearTimeout` e poi `setTimeout`). Il programma vede la pagina viva dall'ora dell'ultima richiesta
(`server.go:176`).

### 7.4 Gli endpoint, uno per uno

In ogni tabella «Errori» elenca solo quelli dell'endpoint. Gli errori comuni di §7.1 valgono per
tutti. Un corpo che non si legge come JSON dà 400 «richiesta non valida» (off 0x47613c) dove
indicato. I nomi dei campi JSON vengono dalle etichette dei tipi (`strumenti/tipi_struct.txt`, §7.5).

#### `GET /api/hello` (`server.go:108`, `hHello` 238-239)

| | |
|---|---|
| Richiesta | nessun parametro |
| Risposta | `{"app": <nome>, "version": <versione>, "running": <bool>}`. `running` viene da `occupato()`: vero se c'è una copia o un caricamento |
| Errori | nessuno |
| Chi la usa | solo l'istanza nuova di Vega (`existingInstance`, `main.go:64`). La pagina no |

#### `GET /api/info` (`server.go:109`, `hInfo` 242-243)

| | |
|---|---|
| Richiesta | nessun parametro |
| Risposta | `Info`: `app`, `version`, `windows`, `pc`, `user`, `admin`, `canElevate`, `roots[]`, `include[]`, `exclude[]`, `expand[]`, `drives[]`, `dest`, `copies[]`, `settings`, `folder`, `sep` (§7.5) |
| Errori | nessuno |
| Chi la usa | `loadInfo`, `app.js:1671-1702` (§7.3). Il campo `folder` non lo legge nessuno (§9.1) |

#### `GET /api/dir?path=<percorso>` (`server.go:110`, `hDir` 246-252)

| | |
|---|---|
| Richiesta | `path`: la cartella da elencare. Il programma lo pulisce con `cleanPath` |
| Risposta | `DirListing`: `path`, `dirs[]` (`TreeEntry`: `name`, `path`, `label`, `kind`, `hidden`, `target`, `why`), `files`, `bytes`, `error`, `cat` |
| Errori | 400 «percorso mancante» (`server.go:249`, off 0x473a02) |
| Chi la usa | apertura di una cartella dell'albero, `app.js:334`. Se fallisce: «Non riesco a leggerla: <messaggio>» |

#### `GET /api/size?path=<percorso>[&own=1]` (`server.go:111`, `hSize` 255-275)

| | |
|---|---|
| Richiesta | `path`; `own=1` per contare solo i file sciolti della cartella, senza sottocartelle |
| Risposta | `SizeInfo`: `files`, `bytes`, `cloudFiles`, `cloudBytes`, `denied`, `partial`. Durante una copia risponde subito con tutti zeri e `partial: true`, senza contare (`server.go:261-262`, cod. 0x7343ac → 0x7346b3-0x734704) |
| Errori | 400 «percorso mancante» (`server.go:258`) |
| Chi la usa | coda delle dimensioni, `app.js:207` |

#### `POST /api/start` (`server.go:112`, `hStart` 278-307)

| | |
|---|---|
| Richiesta | `JobRequest`: `include[]` e `exclude[]` (`SelItem`: `path`, `files` vero per i soli file sciolti), `dest` (radice dell'unità), `mode` (`nuova` o `aggiorna`), `folder` (solo per `aggiorna`), `verify` (`completa` o `rapida`), `cloud` (`scarica` o `salta`), `threads` (0 = automatico) |
| Risposta | `{"ok": true, "destDir": <cartella della copia>}` (`server.go:307`) |
| Errori | 400 «richiesta non valida» (281); 409 «C'è già una copia in corso.» (287, off 0x47cf2e); 409 «C'è un caricamento su MEGA in corso: aspetta che finisca, poi avvia la copia.» (292, off 0x490e0d); 400 con il messaggio di `(*Job).prepare` (298), cioè uno di questi: «Non hai scelto nessuna cartella da copiare.» (`job.go:351`), «Scegli dove copiare: collega una penna o un disco esterno.» (355), «La destinazione %s non è raggiungibile: controlla che l'unità sia collegata.» (359), «La copia da aggiornare non è valida.» (365), «La copia %s non c'è più su %s.» (369), «Non riesco a scegliere un nome per la cartella della copia.» (382), «La destinazione è dentro una delle cartelle da copiare (%s): scegli un'altra unità.» (393), e i messaggi della destinazione di `destError` (`job.go:438-446`; appendice B) |
| Effetti | salva verifica, OneDrive e copie in parallelo in `Vega.ini` (303-305) e avvia il lavoro (`go job.run`, 306) |
| Chi la usa | «Avvia la copia», `app.js:510-526`. L'errore compare in `#startErr` |

#### `GET /api/state` (`server.go:113`, `hState` 570-585)

| | |
|---|---|
| Richiesta | nessun parametro |
| Risposta | `StateView`: `phase`, `round`, `destDir`, `verify`, `threads`, `scanDirs`, `scanFiles`, `scanBytes`, `scanCur`, `totalFiles`, `totalBytes`, `doneFiles`, `doneBytes`, `skipBytes`, `failed`, `verTotalFiles`, `verTotalBytes`, `verDoneFiles`, `verDoneBytes`, `percent`, `speed`, `eta`, `elapsed`, `current[]` (`path`, `size`, `done`), `problems`, `recent[]` (`path`, `title`, `sev`, `msg`), `warnings[]` (`key`, `block`, `title`, `text`, `steps`), `summary` (§7.5). Senza lavoro, o se il lavoro è `annullata` (che viene dimenticato), solo `phase: "pronto"` (582) |
| Fasi | `pronto`, `analisi`, `conferma`, `copia`, `chiusura`, `verifica`, `finito`, `annullata` |
| Errori | nessuno |
| Chi la usa | `poll`, `app.js:1657` |

#### `POST /api/confirm` (`server.go:114`, `hConfirm` 310-324)

| | |
|---|---|
| Richiesta | `{"go": <bool>}` |
| Risposta | `{"ok": true}` (324) |
| Errori | 409 «Non c'è nulla da confermare.» (317, off 0x47cf4b) se non c'è un lavoro in fase `conferma`. Il risultato di `readJSON` non viene controllato (cod. 0x734e06-0x734e10): un corpo illeggibile vale come `go: false` |
| Effetti | passa la risposta al lavoro con un invio che non blocca, sullo stesso canale che usa `/api/cancel` (321, cod. 0x734e72) |
| Chi la usa | la finestra di §6.4, `app.js:786`. Gli errori si ignorano |

#### `POST /api/cancel` (`server.go:115`, `hCancel` 327-339)

| | |
|---|---|
| Richiesta | `{}` (il corpo non viene letto) |
| Risposta | sempre `{"ok": true}` (330 o 339) |
| Effetti | se c'è un lavoro non finito: alza il segnale di stop (cod. 0x735039), annulla il contesto e manda «no» alla conferma, se era in attesa (`selectnbsend`, cod. 0x735066). Se non c'è un lavoro o è già `finito`, non fa nulla |
| Chi la usa | «Interrompi» nella finestra di §6.6, `app.js:796` |

#### `POST /api/retry` (`server.go:116`, `hRetry` 342-364)

| | |
|---|---|
| Richiesta | `{}` |
| Risposta | `{"ok": true}` (364) e un nuovo giro in sottofondo (`gowrap1`, 363) |
| Errori | 409 «Non c'è una copia terminata da riprendere.» (345, off 0x486424); 409 «C'è un caricamento su MEGA in corso: aspetta che finisca.» (349, off 0x48c252); 409 «Non ci sono file da riprovare.» (360, off 0x47dd49) |
| Chi la usa | «Riprova i file non copiati» / «Riprendi la copia», `app.js:918`. Se fallisce: finestra «Non posso riprovare adesso» |

#### `POST /api/reset` (`server.go:117`, `hReset` 367-376)

| | |
|---|---|
| Richiesta | `{}` |
| Risposta | `{"ok": true}` (376) |
| Errori | 409 «La copia è ancora in corso.» (371, off 0x47c303) |
| Effetti | dimentica il lavoro finito e svuota la memoria delle dimensioni (`(*sizer).reset`, 375) |
| Chi la usa | «Nuova copia», `app.js:922`. Gli errori si ignorano |

#### `GET /api/problems?cat=<chiave>&offset=<n>&limit=<n>` (`server.go:118`, `hProblems` 379-412)

| | |
|---|---|
| Richiesta | `cat`: la chiave della categoria (§6.7); `offset` e `limit`, numeri interi |
| Risposta | `{"items": [ProblemView…], "total": <n>, "offset": <n>}` (412). `ProblemView`: `path`, `size`, `msg`, `code`, `dir`, `when` |
| Errori | 409 «Elenco non disponibile adesso.» (382 e 386, off 0x47dd67) |
| Chi la usa | «Mostra tutti (N)» e «Altri (N)», `app.js:898`, con `limit=200` |

#### `POST /api/open` (`server.go:119`, `hOpen` 415-468)

| | |
|---|---|
| Richiesta | `{"what": …, "root": …, "folder": …}` |
| Valori di `what` | Con la copia del lavoro corrente: `cartella`, `problemi` (`Elenco_problemi.csv`, off 0x4752e3), `rapporto` (`Rapporto_SalvaDati.html`, off 0x478674, o `.txt`, off 0x47793f), `rapporto-txt`. Con `root` e `folder` di una copia: `copia`, `copia-rapporto`, `mega-rapporto` (`Caricamento_MEGA.txt`, off 0x476164). `rapporto-txt` non lo usa nessuno nella pagina |
| Risposta | `{"ok": true, "target": <percorso aperto>}` (468) |
| Errori | 409 «Non c'è una copia aperta.» (427, off 0x47ac8c); 400 «copia non valida» (442, off 0x472c15); 400 «richiesta non valida» per un `what` sconosciuto (457); 404 «Non lo trovo più: <percorso>» (461, off 0x475368); 500 «Windows non è riuscito ad aprirlo: <motivo>» (465, off 0x482081) |
| Effetti | apre con il programma predefinito di Windows (`openExternal`, 464) |
| Chi la usa | `openThing`, `app.js:458`. Se fallisce: finestra «Non riesco ad aprirlo» |

#### `POST /api/elevate` (`server.go:120`, `hElevate` 471-497)

| | |
|---|---|
| Richiesta | `{}` |
| Risposta | `{"ok": true}` (494); dopo 0,4 s il server si spegne (495-497) |
| Errori | 409 «Aspetta la fine della copia.» (473, off 0x47c31f); 409 «Aspetta la fine del caricamento su MEGA.» (477, off 0x484771); 409 «Windows non ha concesso i permessi di amministratore (richiesta annullata).» (491, off 0x490471) |
| Effetti | §6.13: rilancia Vega con `--takeover`, `--profilo=` e `--extra=` (off 0x46e730, 0x46e73a, 0x46cfd5) |
| Chi la usa | `elevate`, `app.js:1704-1711` |

#### `POST /api/settings` (`server.go:121`, `hSettings` 501-508)

| | |
|---|---|
| Richiesta | `Settings`: `verify`, `cloud`, `threads`, `motion` (`ridotte` o `normali`) |
| Risposta | le impostazioni salvate, come `Settings` (508) |
| Errori | nessuno. Se il corpo non si legge, non salva e risponde con quelle che ci sono (cod. 0x736d92) |
| Effetti | salva in `Vega.ini` (`saveSettings`, `tree.go:584`; nome del file off 0x46cffd, con ripiego in lettura su `SalvaDati.ini`, off 0x470967) |
| Chi la usa | solo «Riduci le animazioni», `app.js:473` (§6.14) |

#### `GET /api/apps[?fresh=1]` (`server.go:122`, `hApps` 668-669)

| | |
|---|---|
| Richiesta | `fresh`: se c'è, il programma rilegge la penna invece di usare quello che sa già *(inferenza dal nome e dall'uso)* |
| Risposta | `AppsView`: `base`, `dir`, `dirExists`, `unit`, `problem`, `admin`, `platform` (`installed`, `version`), `cats[]` (`key`, `title`, `sub`), `apps[]` e `others[]` (`AppView`), `installed`, `top`, `topHave`, `checked` |
| Errori | nessuno |
| Chi la usa | `loadApps`, `app.js:941` |

#### `POST /api/apps/run` (`server.go:123`, `hAppsRun` 672-694)

| | |
|---|---|
| Richiesta | `{"key": <chiave del programma>}` |
| Risposta | `{"ok": true, "name": <nome>, "admin": <bool>}` (694) |
| Errori | 404 «Non lo trovo più sulla penna.» (679, off 0x47dc59); 409 «Nella cartella <cartella> manca il programma da avviare: reinstallalo da PortableApps.» (683, off 0x471f15 e 0x48ce98); 409 «Avvio annullato: alla richiesta di Windows è stato risposto di no.» (688, off 0x48ea72); 500 «Windows non è riuscito ad avviarlo: <motivo>» (691, off 0x482ac9) |
| Chi la usa | «Apri», `app.js:1113` |

#### `POST /api/apps/platform` (`server.go:124`, `hAppsPlatform` 697-707)

| | |
|---|---|
| Richiesta | `{}` |
| Risposta | `{"ok": true}` (707) |
| Errori | 409 «Sulla penna non c'è ancora la Piattaforma PortableApps.» (700, off 0x48b860); 500 «Windows non è riuscito ad aprirla: <motivo>» (704, off 0x481ff1) |
| Chi la usa | «Apri PortableApps», `app.js:1019` e `1068` |

#### `POST /api/apps/web` (`server.go:125`, `hAppsWeb` 712-739)

| | |
|---|---|
| Richiesta | `{"what": …, "id": …}`. `what`: `piattaforma` (apre `https://portableapps.com/download`, `apps.go:720`), `elenco` (apre `https://portableapps.com/apps`, `apps.go:722`, off 0x47ceba) o `programma` con l'`id` del catalogo (la pagina del programma; base `https://portableapps.com`, `catalog.go:324`, off 0x47951c) |
| Risposta | `{"ok": true, "url": <indirizzo aperto>}` (739) |
| Errori | 400 «richiesta non valida» (732); 500 «Non riesco ad aprire il browser: <motivo>. L'indirizzo è <url>» (736, off 0x47ff10 e 0x473936) |
| Chi la usa | `app.js:1051`, `1108`, `1185` |

#### `POST /api/apps/folder` (`server.go:126`, `hAppsFolder` 744-763)

| | |
|---|---|
| Richiesta | `{}` |
| Risposta | `{"ok": true, "target": <cartella>, "made": <bool>}` (763). `made` è vero se l'ha appena creata |
| Errori | 404 «Non trovo la penna.» (747, off 0x475238); 500 «Non riesco a creare la cartella <cartella>: <motivo>» (753, off 0x47f249); 500 «Windows non è riuscito ad aprirla: <motivo>» (760) |
| Chi la usa | «Apri la cartella» (`app.js:1070`) e «Apri la cartella PortableApps» o «Crea e apri la cartella PortableApps» (`app.js:1055`), tutti con `openFolder`, `app.js:1001` |

#### `GET /api/apps/icon?key=<chiave>&v=<versione>` (`server.go:127`, `hAppsIcon` 766-786)

| | |
|---|---|
| Richiesta | `key`. `v` lo legge solo il browser, per non usare un'icona vecchia dopo un aggiornamento *(inferenza)* |
| Risposta | l'icona dell'exe del programma in PNG (`exeIcon`, 786), con `Content-Type: image/png`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, max-age=600` (off 0x476150) |
| Errori | 404 con il testo semplice «404 page not found», in quattro punti (programma sconosciuto o icona illeggibile) |
| Chi la usa | `<img>` nella riga del programma, `app.js:1088` |

#### `GET /api/mega/state` (`megaserver.go:102-139`)

| | |
|---|---|
| Richiesta | nessun parametro |
| Risposta | `MegaView`: `stato` (`fuori`, `accesso`, `dentro`), `simulato`, `email`, `nome`, `spazioTot`, `spazioUsato`, `messaggio`, `errore`, `codErr`, `codice`, `attesa`, `copia`, `lavoro` (`MegaJobView`, con `esito` = `MegaEsito` alla fine; §7.5) |
| Messaggi durante l'accesso | «Mi collego a MEGA…» (120, off 0x4761a0); «MEGA chiede al PC una prova di calcolo prima di far entrare: di solito bastano pochi secondi, sui PC lenti anche un minuto.» (123, off 0x49504c); «Leggo l'elenco dei file dell'account: con tanti file ci vuole un po'.» (125, off 0x48f0d0) |
| Effetti | se la sessione con MEGA è finita, scrive in `errore` il motivo con «…: accedi di nuovo.» (108, off 0x474516) e chiude la sessione (110). `copia` è vero se c'è una copia in corso (138) |
| Chi la usa | `megaPoll`, `app.js:1202` |

#### `POST /api/mega/login` (`megaserver.go:142-237`)

| | |
|---|---|
| Richiesta | `{"email": …, "password": …, "codice": …}`. Il programma toglie gli spazi intorno all'email e tutti gli spazi dal codice |
| Risposta | `{"ok": true}` (237); l'accesso continua in sottofondo (`func1`, 188) e si segue con `/api/mega/state` |
| Errori | 400 «richiesta non valida» (149); 400 «Scrivi l'indirizzo email dell'account MEGA.» (155, off 0x4863a3), se manca la `@`; 400 «Scrivi la password dell'account MEGA.» (159, off 0x482b38); 400 «Il codice della verifica in due passaggi è di 6 cifre.» (163, off 0x48b3a5); 409 «Sei già collegato a MEGA.» (171, off 0x47ac24); 409 «L'accesso è già in corso.» (175, off 0x47b88f); 429 «Aspetta ancora qualche secondo prima di riprovare: troppi tentativi ravvicinati fanno bloccare l'account.» (179, off 0x494675) |
| Chi la usa | «Accedi», `app.js:1320` |

#### `POST /api/mega/logout` (`megaserver.go:244-265`)

| | |
|---|---|
| Richiesta | `{}` |
| Risposta | `{"ok": true}` (265) |
| Errori | 400 «richiesta non valida» (246); 409 «Prima ferma il caricamento in corso.» (253, off 0x482039) |
| Effetti | chiude la sessione con MEGA (`congeda`, 263). Interrompe anche un accesso in corso *(inferenza: la pagina la usa per «Annulla» durante l'accesso)* |
| Chi la usa | «Esci da MEGA» e «Annulla», `app.js:1332` |

#### `POST /api/mega/start` (`megaserver.go:280-329`)

| | |
|---|---|
| Richiesta | `{"root": <radice dell'unità>, "folder": <cartella della copia>}` |
| Risposta | `{"ok": true}` (329); il caricamento continua in sottofondo (`func1`, 321) |
| Errori | 400 «richiesta non valida» (286); 400 «copia non valida» (290); 404 «Non trovo più la copia: <percorso>» (295, off 0x47a037); 409 «C'è una copia in corso: aspetta che finisca, poi carica.» (299, off 0x48be83); 409 «Prima accedi a MEGA.» (307, off 0x4761b4); 409 «C'è già un caricamento in corso.» (311, off 0x480c83) |
| Chi la usa | `megaStart`, `app.js:1403`. Se fallisce: finestra «Il caricamento non parte» |

#### `POST /api/mega/cancel` (`megaserver.go:332-343`)

| | |
|---|---|
| Richiesta | `{}` |
| Risposta | `{"ok": true}` (343) |
| Errori | 400 «richiesta non valida» (334) |
| Effetti | ferma il caricamento con il motivo `utente` (341) |
| Chi la usa | «Interrompi» di §6.9, `app.js:1555` |

#### `POST /api/mega/reset` (`megaserver.go:347-360`)

| | |
|---|---|
| Richiesta | `{}` |
| Risposta | `{"ok": true}` (360) |
| Errori | 400 «richiesta non valida» (349); 409 «Il caricamento è ancora in corso.» (356, off 0x480ca5) |
| Effetti | dimentica l'esito, così la scheda torna all'elenco delle copie o all'accesso |
| Chi la usa | «Torna alle copie» e «Accedi di nuovo e riprendi», `app.js:1564` e `1571` |

#### `POST /api/quit` (`server.go:134`, `hQuit` 518-522)

| | |
|---|---|
| Richiesta | `{}` |
| Risposta | `{"ok": true}` (519), poi dopo 0,15 s il server si spegne (520-522) |
| Chi la usa | nessuno nella pagina, e nessun chiamante trovato nell'exe |

#### `POST /api/bye` (`server.go:135`, `hBye` 513-515)

| | |
|---|---|
| Richiesta | `{}` |
| Risposta | `{"ok": true}` (515) |
| Effetti | segna l'ora del saluto (514). In modalità browser il programma la usa per chiudersi da solo quando la pagina se n'è andata (§4.5) |
| Chi la usa | `pagehide`, `app.js:1730` |

### 7.5 I tipi JSON

Tutti i campi e le etichette sono letti dai descrittori di tipo nell'exe. L'elenco completo, con il tipo
Go di ogni campo, è in `strumenti/strutture_api.txt` (estratto da `strumenti/tipi_struct.txt`). Qui i
campi con il loro significato, dove l'uso nella pagina lo chiarisce.

| Tipo (descrittore) | Campi JSON |
|---|---|
| `Info` (0x856fc0) | `app`, `version`, `windows`, `pc`, `user`, `admin`, `canElevate`, `roots` [RootNode], `include` [SelItem], `exclude` [SelItem], `expand` [string], `drives` [DriveView], `dest`, `copies` [CopyView], `settings` [Settings], `folder`, `sep` |
| `RootNode` (0x840ce0) | `path`, `label`, `sub`, `kind` (per esempio `profilo`, `pubblico`, `reindirizzata`, `altra`, `disco`), `current`, `denied` |
| `SelItem` (0x8184c0) | `path`, `files` (vero: solo i file sciolti della cartella) |
| `DriveView` (0x850600) | `root`, `name`, `label`, `fs`, `kind` (`rimovibile`, `rete`, …), `total`, `free`, `system`, `exe`, `destOK`, `why`, `cluster` |
| `CopyView` (0x8534c0) | `root`, `folder`, `pc`, `date`, `state`, `esito`, `totale`, `report`, `html`, `samePC`, `mega`, `megaQuando`, `megaAccount`, `megaDove` |
| `Settings` (0x831740) | `verify`, `cloud`, `threads`, `motion` |
| `JobRequest` (0x8490e0) | `include`, `exclude`, `dest`, `mode`, `folder`, `verify`, `cloud`, `threads` |
| `DirListing` (0x840ae0) | `path`, `dirs` [TreeEntry], `files`, `bytes`, `error`, `cat` |
| `TreeEntry` (0x8451e0) | `name`, `path`, `label`, `kind`, `hidden`, `target`, `why` |
| `SizeInfo` (0x840de0) | `files`, `bytes`, `cloudFiles`, `cloudBytes`, `denied`, `partial` |
| `StateView` (0x85f720) | vedi `/api/state` |
| `CurView` (0x825680) | `path`, `size`, `done` |
| `RecentProblem` (0x831800) | `path`, `title`, `sev`, `msg` |
| `Warning` (0x839e20) | `key`, `block`, `title`, `text`, `steps` |
| `Summary` (0x866e60) | `version`, `outcome`, `esito`, `title`, `sub`, `pc`, `user`, `admin`, `started`, `finished`, `duration`, `seconds`, `round`, `destRoot`, `destDir`, `destName`, `destFS`, `destLabel`, `destKind`, `mode`, `verify`, `verifyDirect`, `cloud`, `threads`, `srcHDD`, `found`, `foundBytes`, `excluded`, `excludedBytes`, `cloudOnly`, `cloudBytes`, `todo`, `todoBytes`, `copied`, `copiedBytes`, `present`, `presentBytes`, `failed`, `failedBytes`, `warned`, `verified`, `verifiedBytes`, `dirs`, `dirsUnread`, `dirsNotMade`, `timeNotKept`, `avgSpeed`, `balanceOK`, `balance`, `groups` [Group], `notes` [Note], `exclRules` [ExclView], `fatal`, `canRetry`, `reportError`, `selected`, `totale` |
| `Group` (0x84ab40) | `key`, `title`, `sev`, `count`, `bytes`, `dirs`, `why`, `steps`, `examples` [ProblemView] |
| `ProblemView` (0x840be0) | `path`, `size`, `msg`, `code`, `dir`, `when` |
| `Note` (0x839d40) | `key`, `title`, `text`, `steps`, `items` |
| `ExclView` (0x831680) | `rule`, `count`, `bytes`, `examples` |
| `AppsView` (0x853300) | `base`, `dir`, `dirExists`, `unit`, `problem`, `admin`, `platform` [PlatformView: `installed`, `version`], `cats` [`key`, `title`, `sub`], `apps` e `others` [AppView], `installed`, `top`, `topHave`, `checked` |
| `AppView` (0x8595c0) | `id`, `name`, `store`, `cat`, `desc`, `when`, `open`, `size` (`medio`, `grande`), `top`, `src` (`sito` quando si scarica dal sito del produttore: l'etichetta è «dal sito di <produttore>», `app.js:1096`), `maker`, `admin`, `installed`, `key`, `version`, `icon`, `noBiz`, `broken`, `where`, `copies` |
| `MegaView` (0x851a40) | `stato`, `simulato`, `email`, `nome`, `spazioTot`, `spazioUsato`, `messaggio`, `errore`, `codErr`, `codice`, `attesa`, `copia`, `lavoro` |
| `MegaJobView` (0x85eb20) | `fase`, `giro`, `root`, `cartella`, `remoto`, `nota`, `analFile`, `analByte`, `fileTot`, `byteTot`, `fileFatti`, `byteFatti`, `filePresenti`, `bytePresenti`, `fileErrori`, `cartelleTot`, `cartelleFatte`, `controllati`, `controllatiTot`, `percent`, `speed`, `eta`, `elapsed`, `correnti` [CurView], `problemi`, `recenti` [`rel`, `motivo`], `esito` |
| `MegaEsito` (0x8606a0) | `esito`, `titolo`, `sotto`, `finito`, `durata`, `velocita`, `account`, `remoto`, `cartella`, `totale`, `byteTotale`, `caricati`, `byteCaricati`, `presenti`, `bytePresenti`, `nonCaricati`, `byteNonCaricati`, `cartelle`, `rinominati`, `prova`, `controllo`, `campione`, `note`, `problemi` [`rel`, `motivo`], `problemiTot`, `puoRiprovare`, `rapporto`, `erroreRapporto`, `spazioTot`, `spazioUsato` |

Le richieste senza un tipo con nome usano struct anonime, anche queste nei descrittori:
`{go}` (0x7fc440), `{key}` (0x7fc4c0), `{root, folder}` (0x80a080), `{what, id}` (0x80a100),
`{email, password, codice}` (0x822ec0), `{what, root, folder}` (0x822f60).

Campi che la pagina riceve ma non usa (lettura di `app.js`): `Info.folder`, `Warning.block`,
`StateView.skipBytes`, `MegaView.nome`, `MegaJobView.controllati` e `controllatiTot`. Per gli altri
campi di `Summary` non ho controllato uno per uno se la pagina li legge.

---

## 8. Passo 4: tema, movimento, tastiera e contrasto

Tutto quello che segue viene dalla lettura di `style.css`, `index.html` e `app.js` e da calcoli. La
pagina non è mai stata aperta: niente di questo è stato visto su uno schermo, provato con la tastiera o
con un lettore di schermo.

### 8.1 Il tema

- **Uno solo, scuro.** `:root` dichiara `color-scheme: dark` (`style.css:56`). Non ci sono regole
  `prefers-color-scheme`, `forced-colors` o `prefers-contrast`, né un selettore di tema: queste parole
  non compaiono in `style.css`, `app.js` e `index.html`. L'unico `matchMedia` di `app.js` è quello del
  movimento ridotto (`app.js:60`).
- **L'intenzione è scritta in testa al foglio** (`style.css:1-5`): «STARNET Vega. Stesso sistema visivo
  di STARNET Polaris: blu profondo #022D62 e ciano #00B9FE del marchio, superfici blu notte, geometria
  esagonale come la cornice del logo. I numeri sono composti in Saira stretta, come su uno strumento; il
  movimento c'è solo dove risponde a un gesto o mostra un lavoro che sta davvero avvenendo.»
- **Fondo** (`style.css:65-88`): `body` ha fondo `--bg`, testo `--text`, carattere di 14,5 px con
  interlinea 1,5. Sopra, fermi, un alone ciano in alto a destra e uno blu in basso a sinistra
  (`body::before`) e il reticolo esagonale del logo, visibile solo intorno all'alone (`body::after`: un
  SVG in `data:` con una maschera radiale). Il commento dice: «È fermo: non costa nulla.»
  (`style.css:73`).
- **Barra in alto:** fondo pieno `#030b1a`, con il commento «piena: sotto ci scorrono gli elenchi»
  (`style.css:108`); resta in cima allo scorrimento (`position: sticky`).
- **Caratteri** (`style.css:6-20` e `53-55`): «Inter Variable» per il testo (pesi 100-900) e «Saira
  Variable» per titoli e numeri (pesi 100-900, larghezza 50-125%), tutti e due da `/fonts/…woff2` con
  `font-display: swap`. Riserve: `system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`; per
  il codice `ui-monospace, "Cascadia Mono", Consolas, monospace`. I titoli `h1`-`h3` usano Saira con
  larghezza 110% (`style.css:89`).

**I colori** (`style.css:22-56`). La colonna di destra dice dove si usano, cercando `var(--nome)` nel
foglio.

| Token | Valore | Dove si usa (righe di `style.css`) |
|---|---|---|
| `--bg` | `#020a18` | fondo della pagina (67) e ombra del pulsante «Avvia la copia» (599) |
| `--bg-2` | `#04122a` | definito, mai usato |
| `--surface` | `#071a36` | schede `.card` (183), finestre `.modal-box` (537) e altri riquadri |
| `--surface-2` | `#0b2345` | solo i pulsanti `ghost` sotto il puntatore (151) |
| `--surface-3` | `#102c55` | pulsanti normali (143) e altri elementi |
| `--line`, `--line-strong` | `rgba(120, 190, 255, 0.12)`, `rgba(120, 190, 255, 0.24)` | bordi; il secondo per pulsanti, distintivi e finestre |
| `--edge` | `rgba(255, 255, 255, 0.06)` | filo chiaro interno delle schede (183) |
| `--text`, `--text-2`, `--text-3` | `#eaf3ff`, `#adc2dd`, `#8aa3c4` | testo; testo secondario; testo attenuato (`.muted`, 93; schede non attive, 119) |
| `--accent`, `--accent-2` | `#00b9fe`, `#0a8bdb` | ciano del marchio (anello di fuoco 101, lineetta della scheda 127, segnali 128); fondo dei pulsanti principali, sfumato da `#19c2ff` a `--accent-2` (153) |
| `--accent-ink` | `#021a3d` | testo e segni sopra il ciano (128, 153, 187, 203, 293, 424) |
| `--accent-text` | `#4fd0ff` | testo e icone in ciano |
| `--ok`, `--ok-bg`, `--ok-line` | `#3dd68c`, `rgba(61, 214, 140, 0.12)`, `rgba(61, 214, 140, 0.35)` | esito buono |
| `--warn`, `--warn-bg`, `--warn-line` | `#ffca16`, `rgba(255, 202, 22, 0.1)`, `rgba(255, 202, 22, 0.34)` | avviso |
| `--crit`, `--crit-bg`, `--crit-line` | `#ff9592`, `rgba(255, 99, 105, 0.12)`, `rgba(255, 120, 120, 0.38)` | critico |
| `--info`, `--info-bg`, `--info-line` | `#9eb1ff`, `rgba(110, 140, 255, 0.12)`, `rgba(130, 155, 255, 0.34)` | nota |
| `--hex-clip` | `polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)` | ritaglio esagonale |
| `--radius`, `--radius-s` | `14px`, `9px` | angoli |
| `--ease` | `cubic-bezier(0.3, 0.7, 0.2, 1)` | curva delle animazioni |
| `--font`, `--display`, `--mono` | vedi il punto sui caratteri, sopra | |

Il rapporto `Rapporto_SalvaDati.html` ha invece un suo foglio chiaro (fondo `#f3f7fc`), con una regola
per la stampa (§3.4).

### 8.2 Movimento ridotto

- **Due interruttori, con lo stesso effetto** (§6.14):
  - la preferenza di Windows, letta come `prefers-reduced-motion: reduce` dal CSS (`style.css:614-616`)
    e da `app.js` (`matchMedia`, `app.js:60`);
  - l'opzione «Riduci le animazioni» (`index.html:88`), che mette la classe `calm` su `<html>`
    (`setCalm`, `app.js:470-474`) ed è salvata in `Vega.ini` come `motion` (`ridotte` o `normali`).
- **Nel CSS** tutte le animazioni e le transizioni durano 0,01 ms, senza ritardo e con un solo giro
  (`style.css:615` e `617`); con `calm` il sigillo dell'esito compare già disegnato (`style.css:618`).
  Le animazioni del foglio sono 13:

  | `@keyframes` | Dove (riga della regola) |
  |---|---|
  | `sheen` | riflesso sul pulsante grande sotto il puntatore (169) |
  | `turn` | rotella nei pulsanti (171) |
  | `around` | esagono della schermata di avvio (179) |
  | `reveal` | sottocartelle che si aprono (228, 274) |
  | `sweep` | tappa della rotta in lavoro (310) |
  | `rowin` | righe nuove dei file in corso e dei problemi recenti (338, 342) |
  | `draw` | sigillo dell'esito che si disegna (355-356) |
  | `arrive` | pulsanti e colonne del rapporto finale (404) |
  | `lit` | riga di un programma messa in evidenza (475) |
  | `fade`, `pop` | fondo e riquadro delle finestre (536, 537) |
  | `toast` | avvisi brevi (552) |
  | `viewin` | ingresso di una schermata (563) |

- **Nel codice** `still()` (`app.js:62`) è vera con l'una o con l'altra preferenza. Allora i numeri
  saltano al valore nuovo (`app.js:69`), le schermate entrano senza dissolvenza (`app.js:541`), le
  strisce della rotta (`app.js:661`) e l'animazione del caricamento MEGA (`app.js:1505`) restano ferme.
- *(inferenza, dalla regola CSS)* Con il movimento ridotto anche le animazioni infinite, come la rotella
  (`turn 0.7s linear infinite`, `style.css:171`), fanno un solo giro di 0,01 ms e quindi restano ferme.

### 8.3 Tastiera e fuoco

- **Anello di fuoco:** `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px;
  border-radius: 6px; }` (`style.css:101`). Con `:focus-visible` il browser lo mostra quando si usa la
  tastiera. Contrasto dell'anello: 7,74:1 su `--surface`, 8,85:1 su `--bg`.
- **Solo controlli nativi:** `<button>`, `<input>`, `<select>`, `<label>` e `<details>`, raggiungibili
  con Tab nell'ordine della pagina. Non c'è nessun `tabindex` positivo. L'unico `tabindex` è `-1`, sul
  finto pulsante della riga «File sciolti in questa cartella» (`app.js:356`).
- **Schede** (`index.html:20-22`): sono pulsanti. Quella attiva ha `aria-current="page"`
  (`app.js:563`). Non hanno `role="tab"` e non rispondono alle frecce.
- **Albero** (`index.html:53`, `app.js:295-356`):
  - ogni riga ha due pulsanti: apri o chiudi, e la casella;
  - le sottocartelle chiuse sono `inert` (`app.js:313` e `328`), quindi Tab le salta;
  - le righe fisse (`link`, `sys`) hanno la casella disabilitata e il pulsante apri o chiudi nascosto
    con `visibility: hidden` (`app.js:295-299`, `style.css:200`), quindi non ricevono il fuoco;
  - il doppio clic sul nome apre la cartella (`app.js:301`); con la tastiera serve il pulsante;
  - non ci sono frecce, Home, Fine o ricerca per lettera.
- **Finestre** (`modal` e `closeModal`, `app.js:477-489`):
  - all'apertura la pagina ricorda l'elemento che aveva il fuoco e dà il fuoco al pulsante principale
    della finestra, o al primo pulsante;
  - alla chiusura restituisce il fuoco a quell'elemento, se è ancora nella pagina;
  - Esc chiude la finestra (`app.js:1723`), e così il clic sullo sfondo (`app.js:1722`), tranne la
    conferma «Prima di copiare, una cosa da sapere» (`confirmOpen`, §6.4);
  - il fuoco non resta chiuso nella finestra: con Tab si esce e si arriva alla pagina dietro, che non
    diventa `inert`.
- **MEGA:** Invio nei campi e-mail, password e codice avvia l'accesso (`app.js:1259-1261`, `1268`). Il
  fuoco va al campo e-mail quando compare la schermata di accesso (`app.js:1297`) e al campo del codice
  quando MEGA chiede il codice di verifica (`app.js:1302`).
- **Programmi:** l'elenco si ridisegna mentre si scrive nella ricerca. Se la ricerca aveva il fuoco, lo
  riprende con il cursore in fondo (`app.js:1145-1147`).

### 8.4 ARIA e lettori di schermo

**Quello che c'è:**

| Dove | Che cosa | Prova |
|---|---|---|
| Documento | `lang="it"`, titolo «STARNET Vega» | `index.html:2`, `6` |
| Marchio | `alt=""`: il nome è scritto accanto | `index.html:13` |
| Zone | `<header>`, `<nav aria-label="Sezioni">`, `<main>`, `<section>` per schermata | `index.html:11`, `19`, `31`, `41-186` |
| Schede | `aria-current="page"` sulla scheda attiva | `index.html:20`, `app.js:563` |
| Albero | `role="tree"`; righe `role="treeitem"`; sottocartelle `role="group"` | `index.html:53`, `app.js:297`, `312` |
| Albero | pulsante con `aria-label` «Apri o chiudi la cartella» e `aria-expanded` | `app.js:298`, `326` |
| Albero | casella `role="checkbox"` con `aria-checked` `true`, `false` o `mixed` e `aria-label` «Includi nella copia» o «Includi i file sciolti» | `app.js:189`, `299`, `355` |
| Scelte | `aria-pressed` su «Verifica completa» e «Verifica rapida», sui filtri «Tutti», «Mancano», «Ci sono» (gruppo con `aria-label` «Mostra») e sul pulsante «Mostra»/«Nascondi» della password di MEGA | `app.js:462`, `1135`, `1144`, `1262-1266` |
| Ricerca | `aria-label` «Cerca un programma» | `app.js:1133` |
| MEGA | errore con `role="alert"`; nota del caricamento con `role="status"` | `app.js:1270`, `1423` |
| Avvisi brevi | contenitore con `aria-live="polite"` | `index.html:190` |
| Finestre | `role="dialog"` e `aria-modal="true"` | `index.html:189` |
| Grafica | SVG decorativi con `aria-hidden="true"`; anche le due lettere che sostituiscono l'icona mancante di un programma sono nascoste ai lettori di schermo | `index.html:33`, `132`; `app.js:45`, `811`, `1085`, `1606` |

**Quello che manca** (dalla lettura del codice; nessuna prova con un lettore di schermo):

- nessun `<h1>`: i titoli partono da `<h2>` (`index.html` non ne ha; `app.js` crea solo `h2` e `h3`);
- la finestra non ha un nome: nessun `aria-labelledby` o `aria-label` (`index.html:189`), anche se
  dentro c'è sempre un `<h2>`;
- il fuoco non resta nella finestra e la pagina dietro non diventa `inert` (§8.3);
- `#startErr`, dove compare l'errore di «Avvia la copia», non ha `role="alert"` né `aria-live`
  (`index.html:92`): l'errore compare senza essere annunciato;
- `#gone`, la pagina «Vega è stato chiuso», non ha un ruolo (`index.html:191`);
- l'avanzamento della copia (percentuale `#pct`, titolo `#runTitle`, contatori `#tiles`,
  `index.html:126-136`) e i segnali sulle schede («ti aspetta», percentuale, «finita», «da vedere»,
  `app.js:586-591` e `1221-1227`) non sono in una zona `aria-live`;
- alcune informazioni stanno solo nel `title`, che con la tastiera e sugli schermi a sfioramento non si
  vede:
  - il motivo per cui un'unità non si può usare (`d.why`, `app.js:407`); la riga dice solo «Non
    utilizzabile come destinazione»;
  - i segni ☁ e ⚠ accanto alle dimensioni nell'albero (`app.js:225-229`); il ⚠ da solo dice «Alcune
    cartelle non si possono leggere: il conto è parziale» solo nel `title`;
  - il significato dei colori della barra dello spazio (`app.js:413`);
- l'albero non dice livello, posizione e numero di fratelli (`aria-level`, `aria-setsize`,
  `aria-posinset`) e non usa `aria-selected`.

### 8.5 Contrasto

**Metodo.** Rapporti di contrasto WCAG 2.1 calcolati dai colori del foglio con `script/contrasto.py`.
Gli sfondi semitrasparenti sono fusi sopra `--surface`. Non sono misurati sullo schermo: gli aloni del
fondo (`body::before`) e le sfumature non sono contati. Soglie AA: 4,5:1 per il testo normale; 3:1 per
il testo grande, i bordi dei controlli e la grafica.

| Colore del testo | su `--bg` | su `--surface` | su `--surface-2` | su `--surface-3` |
|---|---|---|---|---|
| `--text` | 17,71 | 15,51 | 14,00 | 12,40 |
| `--text-2` | 10,89 | 9,53 | 8,61 | 7,62 |
| `--text-3` | 7,66 | 6,71 | 6,05 | 5,36 |
| `--accent` | 8,85 | 7,74 | 6,99 | 6,19 |
| `--accent-text` | 11,14 | 9,75 | 8,80 | 7,80 |
| `--ok` | 10,57 | 9,25 | 8,35 | 7,40 |
| `--warn` | 12,95 | 11,33 | 10,23 | 9,06 |
| `--crit` | 9,41 | 8,24 | 7,43 | 6,58 |
| `--info` | 9,62 | 8,42 | 7,60 | 6,73 |

| Coppia | Rapporto |
|---|---|
| Distintivi: `--ok` su `--ok-bg`, `--warn` su `--warn-bg`, `--crit` su `--crit-bg`, `--info` su `--info-bg` | 7,32; 9,33; 7,20; 7,07 |
| `--text` su `--info-bg` | 13,02 |
| `--accent-ink` sul pulsante principale: in alto (`#19c2ff`) e in basso (`#0a8bdb`) | 8,38 e **4,70** |
| `--accent-ink` sulla casella spuntata e sul segnale ciano delle schede (`--accent`) | 7,70 |
| `--accent-ink` sui segnali delle schede gialli (`--warn`) e verdi (`--ok`) | 11,26 e 9,19 |
| Barra in alto `#030b1a`: `--text`, `--text-2`, `--text-3` (schede non attive), `--accent` | 17,59; 10,82; 7,61; 8,79 |
| Pulsante normale: `--text` su `--surface-3` e, sotto il puntatore, su `#17386a` | 12,40 e 10,36 |
| Pulsante «Interrompi» (`.btn.danger`): `--crit` su `--crit-bg` | 7,20 |
| Riga attenuata dell'albero (`.tn.dim`, opacità 0,55): testo e icona su `--surface` | 5,43 e 3,84 |
| Anello di fuoco `--accent` su `--surface` e su `--bg` | 7,74 e 8,85 |

- **Tutti i testi superano 4,5:1.** Il caso peggiore è il testo in fondo al gradiente dei pulsanti
  principali, 4,70:1. Sotto 7:1 (il livello AAA) ci sono solo `--text-3` su tutte le superfici tranne
  `--bg`, `--accent` su `--surface-2` e `--surface-3`, `--crit` e `--info` su `--surface-3`, il testo
  attenuato dell'albero e il testo dei pulsanti principali nella parte bassa del gradiente.
- L'icona attenuata dell'albero, 3,84:1, è grafica e supera la soglia di 3:1.
- I pulsanti disabilitati hanno opacità 0,45 (`style.css:156`); WCAG non chiede contrasto ai controlli
  inattivi.
- **La gravità non è affidata al solo colore.** Ogni distintivo ha una parola (`STATES`, `app.js:441`;
  `MEGA_ST`, `app.js:1197`); i segnali delle schede hanno una parola o una percentuale; i problemi
  recenti hanno un titolo (`app.js:696`); l'esito finale ha un titolo e un segno diverso nel sigillo:
  spunta per `ok` e `note`, punto esclamativo per `errori`, croce per `interrotta` (`SEAL`,
  `app.js:800`).
- **Un'eccezione:** nella barra dello spazio delle unità l'azzurro (già occupato) e il giallo (servirà
  alla copia) si distinguono solo per il colore; la spiegazione è nel `title` (`app.js:413`). Lo spazio
  libero è comunque scritto nella riga sopra.

### 8.6 Schermi stretti e bassi

- La finestra si apre a 1280×860 per dpi/96, al massimo il 94% dell'area di lavoro (§4.3). In
  modalità browser la pagina ha `<meta name="viewport" content="width=device-width, initial-scale=1">`
  (`index.html:5`).
- **Fino a 1060 px di larghezza** (`style.css:566-585`): una colonna sola per scelta, lavoro e
  rapporto; spariscono il grafico «andamento della velocità» (`.spark`) e il nome del PC nella barra
  (`.pc`, `#pcInfo`); nella scheda Programmi l'indice diventa una riga sopra l'elenco.
- **Fino a 720 px** (`style.css:586-596`): sparisce la scritta «STARNET» del marchio (`.wm`), le schede
  si stringono, i pulsanti di ogni programma passano sotto il nome, l'elenco di «Che cosa manca sulla
  penna» va su una colonna.
- **Pulsante «Avvia la copia» sempre visibile:** `position: sticky; bottom: 14px` (`style.css:599`),
  con il commento «Il pulsante di avvio resta sempre a portata di mano, anche su schermi bassi.»
  (`style.css:598`).
- **Fino a 760 px di altezza** (`style.css:600-611`): margini più piccoli e l'albero alto
  `calc(100vh - 240px)`, almeno 250 px.

---

## 9. Passo 5: che cosa manca alla pagina

Qui ci sono solo fatti sul Vega di oggi: che cosa fanno la pagina e il programma, e che cosa non c'è.
Nessuna proposta.

### 9.1 (a) Un nome di cartella scelto dal tecnico

**1. Nella pagina non c'è un posto dove scriverlo.** I soli controlli dove si sceglie o si scrive
qualcosa sono:

- in «Come»: «Verifica completa» e «Verifica rapida» (`app.js:462-465`), la casella «Scarica e copia
  anche i file «solo online» di OneDrive» (`#optCloud`, `index.html:77`), il menu «Copie in parallelo
  dei file piccoli» (`#optThreads`, `index.html:81`) e «Riduci le animazioni» (`#optCalm`,
  `index.html:88`);
- in «Dove copiare»: l'unità (`name="dest"`, `app.js:408`) e, se ci sono copie di questo PC, «Nuova
  copia» o «Aggiorna la copia esistente» (`name="mode"`, `app.js:422` e `425`);
- la ricerca dei programmi (`app.js:1133`) e i campi di MEGA: e-mail, password e codice
  (`app.js:1260-1261`, `1268`).

Non c'è un campo di testo per il nome della cartella, e in `app.js` non ci sono `prompt()` o
`contenteditable`.

**2. Il nome lo decide il programma, all'avvio.** Per una copia nuova `(*Job).prepare` chiama
`backupFolderName` (`job.go:375`, cod. 0x6f1bd5), che unisce quattro pezzi (`model.go:243-244`,
`concatstring4` a cod. 0x712cd0):

1. `SalvaDati_` (off 0x46e604);
2. il nome del PC (un campo del lavoro, letto a cod. 0x6f1bbe) pulito da `safePCName`
   (`model.go:221-235`, cod. 0x712ac0-0x712c40):
   - tiene a-z, A-Z, 0-9, `-` e `.`; lo spazio e `_` diventano `_`; ogni altro carattere sparisce,
     anche le lettere accentate (cod. 0x712b27-0x712b98);
   - toglie `_` e `.` in testa e in coda (`model.go:231`, la stringa `_.` a off 0x469793);
   - se non resta niente, usa `PC` (`model.go:235`, off 0x469795);
   - taglia a 40 byte (cod. 0x712be0-0x712be6);
3. `_`;
4. l'ora di inizio del lavoro, presa sul PC, nel formato Go `2006-01-02_1504` (off 0x471f6f), cioè
   `AAAA-MM-GG_HHMM`.

**3. Se la cartella c'è già**, il programma riprova con l'ora spostata avanti di un minuto, fino a 600
volte (`job.go:375-382`): `os.Lstat` a cod. 0x6f1c3a, `time.Time.Add` di 60 s (0xdf8475800 ns) a cod.
0x6f1b39-0x6f1b43, limite 0x258 a cod. 0x6f1b84. Se non trova un nome libero, risponde «Non riesco a
scegliere un nome per la cartella della copia.» (off 0x48c5f9).

**4. Il campo `folder` della richiesta serve solo per aggiornare.** `JobRequest` ha `folder` (§7.4,
`/api/start`), ma `(*Job).prepare` lo legge in un solo punto (cod. 0x6f1796-0x6f17a2), nel ramo in cui
`mode` vale `aggiorna` (confronto con gli 8 byte di `aggiorna` a cod. 0x6f1774-0x6f1790). In quel ramo il
nome:

- deve cominciare con `SalvaDati_`, senza badare a maiuscole e minuscole (`strings.ToLower` su tutti e
  due, cod. 0x6f17ae-0x6f1802);
- non deve contenere `\`, `/` o `:` (stringa di 3 byte a off 0x46989d, `strings.IndexAny` a cod.
  0x6f1818-0x6f182c);
- deve esistere (`os.Stat`, `job.go:368`).

Altrimenti l'errore è «La copia da aggiornare non è valida.» (`job.go:365`, off 0x482aee) oppure «La
copia %s non c'è più su %s.» (`job.go:369`, off 0x47f269). La pagina manda `folder` vuoto per una copia
nuova (`app.js:408` e `422`) e il nome di una copia esistente per un aggiornamento (`app.js:425`).

**5. La pagina mostra solo un'anteprima**, calcolata da lei (`folderExample`, `app.js:436-440`), nella
frase «La copia va in una nuova cartella … con dentro le cartelle del PC così come sono.»
(`app.js:433`). Differenze dal nome vero:

- usa l'orologio del browser, non l'ora di inizio del lavoro;
- pulisce il nome del PC con `/[^A-Za-z0-9.\-_ ]/g` e cambia gli spazi in `_`, ma non toglie `_` e `.`
  in testa e in coda e non taglia a 40 caratteri;
- non sa se la cartella esiste già, quindi non prevede il minuto in più.

Il nome vero si vede solo dopo l'avvio: `/api/start` risponde con `destDir` (`server.go:307`), che la
pagina non legge (`app.js:519`); `/api/state` lo riporta e la pagina lo scrive come «Destinazione:
<percorso>» durante il lavoro (`app.js:769`) e nel rapporto finale (`app.js:854`). `Info.folder` arriva
con `/api/info`, ma la pagina non lo usa e non ho ricavato che cosa contenga (§7.5, §10).

**6. Il prefisso `SalvaDati_` e la forma del nome sono letti in sette punti.** Oggi una cartella con un
altro nome non sarebbe riconosciuta come copia. Tutti i controlli che seguono confrontano il nome in
minuscolo con `salvadati_`:

| Dove | Che cosa fa con il nome | Prova |
|---|---|---|
| «Copie già presenti sulle unità collegate» | elenca solo le cartelle che rispettano l'espressione `(?i)^SalvaDati_(.+)_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})$`; dal nome prende il PC e la data | `listCopies`, `tree.go:299` (off 0x48c5be), `309`, `313-315` |
| «Aggiorna la copia esistente» | la offre solo se il PC preso dal nome coincide con questo PC, così com'è o pulito da `safePCName`, senza badare a maiuscole e minuscole | `tree.go:355`, `strings.EqualFold` a cod. 0x7400b4 e 0x740131; `app.js:418` |
| Avvio di un aggiornamento | prefisso, caratteri vietati, esistenza (punto 4) | `job.go:364-369` |
| Caricamento su MEGA | accetta solo una copia su un'unità elencata, con nome che comincia con `SalvaDati_` e senza `\`, `/`, `:` | `copiaValida`, `megaserver.go:270-277`, cod. 0x70f9ea-0x70fa52 |
| Albero «Cosa copiare» | mostra la cartella come fissa (`sys`, non si spunta) con il motivo «è una copia dei dati già fatta» | `listDir`, `tree.go:417-418`, off 0x47f369 |
| Analisi prima della copia | esclude la cartella della copia in corso e le cartelle `SalvaDati_…`, con il motivo «Copie già presenti sull'unità (cartelle SalvaDati_…)» | `scanDir`, `scan.go:181-182`, off 0x48b908; cod. 0x728a57-0x728b1a |
| Conto delle dimensioni nell'albero | salta le cartelle `SalvaDati_…` | `(*sizer).walk`, `tree.go:539`, cod. 0x7422d4-0x742322 |

Nell'albero, nell'analisi e nel conto delle dimensioni il prefisso si controlla solo quando una
condizione è vera: un indicatore che non ho ricostruito (cod. 0x740e65, 0x728aa8, 0x7422cc). Nella
riga prima (`tree.go:416`) l'albero segna le cartelle di sistema («cartella di sistema: non contiene dati
dell'utente»), e lo stesso codice confronta i nomi con `recycler` (cod. 0x740eb7): *(inferenza)* il
controllo del prefisso vale solo nella radice di un'unità.

Il LEGGIMI dice che la stessa forma la leggono anche il launcher STARNET e `SalvaDati.iso`: «Le cartelle
continuano a chiamarsi SalvaDati_<nome PC>_<data>_<ora> e i file dentro Rapporto_SalvaDati e
Verifica_SalvaDati: è il formato che leggono anche il launcher STARNET e la versione avviabile
(SalvaDati.iso), che non hanno cambiato nome.» (`LEGGIMI.txt:298-301`).

### 9.2 (b) Rimettere i file sul PC nuovo

**1. Oggi non esiste.** Nessuna schermata, nessun pulsante, nessun endpoint e nessun testo della pagina
porta i file da una copia a un PC:

- in `app.js` e `index.html` non compaiono `ripristin`, `restore`, `rimett`, `riport`, `nuovo PC` o
  `PC nuovo`;
- nessuno dei 28 endpoint (§7.4) copia file da una copia verso il PC. Leggono il PC, scrivono la copia
  sull'unità esterna, salvano `Vega.ini`, aprono cartelle, file e pagine, avviano i programmi della
  penna, creano la cartella dei programmi (`/api/apps/folder`) o caricano su MEGA;
- fra le 514 funzioni del pacchetto `main` (`strumenti/funzioni.tsv`) non ce n'è una per il ripristino.
  Nei testi del programma «ripristino» compare solo in «Cartelle di sistema (Cestino, punti di
  ripristino)» (`scan.go:178`, off 0x489937), che è una regola di esclusione, e nella descrizione di un
  programma del catalogo.

**2. Che cosa offre oggi, sul PC nuovo, per una copia già fatta.** Se l'unità con la copia è collegata,
la copia compare in «Copie già presenti sulle unità collegate» anche se è di un altro PC: l'elenco non
filtra per `samePC` (`renderCopies`, `app.js:444-456`). I pulsanti sono solo «Apri la cartella» (la apre
in Esplora file, `what: "copia"`), «Rapporto» e «MEGA» (§6.3). «Aggiorna la copia esistente» compare
solo per le copie di questo PC (`app.js:418`, `tree.go:355`).

**3. MEGA va in una sola direzione.** La scheda carica e basta. Per riprendere i file, l'esito del
caricamento rimanda a MEGA: «Per riavere i file basta entrare su mega.nz, o usare un programma di MEGA,
con lo stesso account.» (`app.js:1601`; nel LEGGIMI, righe 137-138).

**4. L'unico testo che parla del PC nuovo** è un consiglio per i file di OneDrive non scaricati: «In
alternativa lasciali nel cloud: si ritrovano accedendo a OneDrive con lo stesso account dal nuovo PC.»
(`advice.go:152`, off 0x49453d).

**5. I testi di oggi dicono che il PC si legge soltanto:** «Il disco del PC viene solo letto: Vega non
modifica e non cancella nulla sul computer.» (guida, `app.js:500`) e «Il disco del PC viene soltanto
letto: Vega non modifica e non cancella nulla sul computer.» (`LEGGIMI.txt:45-46`).

**6. Com'è fatta la copia** (serve a chi dovrà rimetterla a posto):

- dentro la cartella `SalvaDati_…` i file stanno sotto il percorso che avevano sul vecchio PC, e la
  lettera dell'unità diventa una cartella: `C\Users\<profilo>\Desktop\…`, `D\Dati\…` (guida,
  `app.js:497`; `LEGGIMI.txt:32-43`);
- dalle stringhe di `destRelFor` (`model.go:193-216`) risultano anche `Rete\` per i percorsi di rete
  (cod. 0x712a12) e `radice` (cod. 0x712a65). Il caso esatto in cui si usa `radice` non l'ho
  ricostruito; il dettaglio spetta all'area motore;
- il nome del profilo è quello del vecchio PC. Nella pagina non c'è niente che lo colleghi a un profilo
  del PC nuovo;
- le date di modifica e gli attributi si conservano: «Si conservano le date di modifica e gli attributi
  (sola lettura, nascosto).» (`LEGGIMI.txt:46-47`).

**7. La scheda «Programmi»** riguarda i programmi portatili della penna (§6.8), non i programmi
installati sul vecchio PC.

---

## 10. Quello che non sono riuscito a ricavare

1. **Versione e licenza dei font.** I due `.woff2` sono compressi con Brotli, che le librerie standard
   di Python e di Go non decomprimono. Senza la tabella `name` non so quale versione di Inter e di
   Saira sia incorporata, né il testo della loro licenza. I nomi vengono solo da `style.css:6-20` e dai
   nomi dei file.
2. **Che cosa contiene `Info.folder`.** La pagina non lo usa e non ho trovato dove il programma lo
   riempie.
3. **Che cosa fa l'istanza riavviata come amministratore** con `--profilo` ed `--extra` (§4.1, §6.13).
   Lo deduco dai nomi e dal flusso *(inferenza)*.
4. **`simulato` e `megaapi`** (§6.9). *(inferenza)* Un server MEGA finto per le prove.
5. **`fresh`** (`/api/apps`) **e `v`** (`/api/apps/icon`): significato dedotto dal nome e dall'uso
   *(inferenza)*.
6. **Se `/api/mega/logout` interrompe davvero un accesso in corso.** La pagina lo usa per «Annulla»
   durante l'accesso (`app.js:1273`); nel programma non l'ho seguito fino in fondo *(inferenza, §7.4)*.
7. **Il rapporto HTML:** quale colore usa ogni esito nei rami di `report.go` e in che ordine escono note
   e gruppi. Non l'ho ricostruito fino in fondo (§3.4).
8. **Che cosa è spuntato e aperto all'avvio** (`Info.include`, `Info.expand`): lo calcola il programma;
   spetta alle aree catalogo e motore.
9. **Il difetto di `confirmOpen`** dopo «Annulla la copia» (§6.4): visto nel codice, non provato.
10. **La condizione con cui albero, analisi e conto delle dimensioni saltano le cartelle `SalvaDati_…`**
    (§9.1, punto 6). *(inferenza)* Solo nella radice di un'unità.
11. **Il caso `radice` di `destRelFor`** (§9.2, punto 6).
12. **I campi di `Summary`:** non ho controllato uno per uno quali legge la pagina (§7.5).
13. **Perché ci sono due SVG che nessuno usa** (`img/logo-bianco.svg`, `img/simbolo-colore.svg`,
    §3.6).
14. **Nessuna prova dal vivo.** Vega.exe non è mai stato eseguito, per regola. Tutto il comportamento
    viene dalla lettura del codice: non ho visto la pagina su uno schermo e non l'ho provata con la
    tastiera, con un lettore di schermo, in WebView2 o in un browser. I contrasti sono calcolati, non
    misurati.

---

## 11. Artefatti

Tutti in `/tmp/claude-0/s/562569850086/scratchpad/vega/recupero/interfaccia`.

| Percorso | Che cosa è |
|---|---|
| `RAPPORTO.md` | questo rapporto |
| `ui/index.html`, `ui/style.css`, `ui/app.js` | la pagina, estratta dall'`embed.FS` (§3.1) |
| `ui/favicon.ico`, `ui/fonts/inter.woff2`, `ui/fonts/saira.woff2`, `ui/img/*.svg` | icona, font e marchio, estratti dall'`embed.FS` |
| `ui/rapporto_frammenti.tsv` | i 123 frammenti HTML del rapporto di fine copia, in ordine (§3.4) |
| `strumenti/goinfo/` | programma Go (solo libreria standard, con il suo `go.mod`) per funzioni, righe e tipi |
| `strumenti/funzioni.tsv` | 7993 funzioni: inizio, fine, nome, file e riga |
| `strumenti/tipi_struct.txt` | 1433 struct con i loro campi e le etichette JSON |
| `strumenti/strutture_api.txt` | le struct delle API (§7.5) |
| `strumenti/testo.asm` | il disassemblato di `.text` |
| `strumenti/main_annotato.txt` | il codice del pacchetto `main` con testi, chiamate e tipi risolti (`main_annotato_v1.txt` è la versione precedente) |
| `strumenti/testi_main.tsv` | 2292 testi usati dal codice, con funzione, riga, VA e offset |
| `strumenti/testi_per_funzione.txt` | gli stessi testi raggruppati per funzione |
| `strumenti/stringhe_statiche.tsv` | le stringhe dei dati statici |
| `strumenti/app_stringhe.tsv` | i letterali di `app.js`, con la riga |
| `strumenti/errori_api.tsv` | le 190 risposte di errore delle API, con codice HTTP e riga |
| `strumenti/appendici_testi.md` | le appendici A-H, riportate qui sotto |
| `strumenti/serve.txt`, `strumenti/gui_asm.txt` | estratti del codice di server e finestra |
| `script/*.py` | i programmi Python usati (sempre `python3 -I`, percorsi come argomenti); `contrasto.py` rifà le tabelle del §8.5, `errori_api.py` la tabella degli errori, `verifica_citazioni.py` controlla che i testi citati tra virgolette basse esistano nelle fonti |

---

## Appendici

Le appendici A-H riportano, lettera per lettera, i testi del programma che compaiono nell'interfaccia o
la riguardano, con la riga del sorgente e l'offset in Vega.exe. Le ha prodotte `script/genera_appendici.py`
da `strumenti/testi_main.tsv`; sono anche in `strumenti/appendici_testi.md`.


### Appendice A. Avvio, finestra e istanza unica

21 testi. Colonne: riga del sorgente (dalla pclntab), offset del testo in Vega.exe, testo esatto (↵ = a capo).

| riga | offset | testo |
|---|---|---|
| gui_windows.go:24 | 0x46fc4c | LOCALAPPDATA |
| gui_windows.go:28 | 0x46cee5 | WebView2 |
| gui_windows.go:28 | 0x46fc58 | STARNET Vega |
| gui_windows.go:32 | 0x47524b | VEGA_SENZA_FINESTRA |
| gui_windows.go:43 | 0x46fc58 | STARNET Vega |
| gui_windows.go:79 | 0x46fc58 | STARNET Vega |
| gui_windows.go:79 | 0x49789a | La copia è ancora in corso e sta continuando anche a finestra chiusa.↵↵Sì: riapro l'interfaccia nel browser, per seguirla fino alla fine.↵No: interrompo la copia ed esco. Quello che è già stato copiato resta e la copia si può riprendere. |
| gui_windows.go:79 | 0x497d86 | Il caricamento su MEGA è ancora in corso e sta continuando anche a finestra chiusa.↵↵Sì: riapro l'interfaccia nel browser, per seguirlo fino alla fine.↵No: interrompo il caricamento ed esco. Quello che è già su MEGA resta e il caricamento si può riprendere. |
| gui_windows.go:122 | 0x46bda7 | webview |
| main.go:51 | 0x473947 | starnet-vega.json |
| main.go:64 | 0x47ced7 | http://127.0.0.1:%d/api/hello |
| main.go:75 | 0x479f6f | http://127.0.0.1:%d/?k=%s |
| main.go:101 | 0x46fc58 | STARNET Vega |
| main.go:109 | 0x46fc58 | STARNET Vega |
| main.go:109 | 0x47cef4 | Vega non riesce ad avviarsi:  |
| main.go:121 | 0x470849 | avviato su %s |
| main.go:167 | 0x46fc58 | STARNET Vega |
| main.go:167 | 0x485a9b | ↵↵Vega resta in attesa per qualche minuto. |
| main.go:167 | 0x4945a5 | Non sono riuscito ad aprire il browser.↵↵Apri tu un browser (Edge o Chrome) e scrivi questo indirizzo:↵↵ |
| server.go:77 | 0x479f6f | http://127.0.0.1:%d/?k=%s |
| server.go:78 | 0x47525e | http://127.0.0.1:%d |

### Appendice B. Server HTTP: percorsi, controlli e risposte delle API della copia

76 testi. Colonne: riga del sorgente (dalla pclntab), offset del testo in Vega.exe, testo esatto (↵ = a capo).

| riga | offset | testo |
|---|---|---|
| server.go:80 | 0x469c11 | vega |
| server.go:91 | 0x475355 | host non consentito |
| server.go:108 | 0x46e6ea | /api/hello |
| server.go:109 | 0x46dbee | /api/info |
| server.go:110 | 0x46cfbd | /api/dir |
| server.go:111 | 0x46dbf7 | /api/size |
| server.go:112 | 0x46e6f4 | /api/start |
| server.go:113 | 0x46e6fe | /api/state |
| server.go:114 | 0x46fd24 | /api/confirm |
| server.go:115 | 0x46f2bf | /api/cancel |
| server.go:116 | 0x46e708 | /api/retry |
| server.go:117 | 0x46e712 | /api/reset |
| server.go:118 | 0x470919 | /api/problems |
| server.go:119 | 0x46dc00 | /api/open |
| server.go:120 | 0x46fd30 | /api/elevate |
| server.go:121 | 0x470926 | /api/settings |
| server.go:122 | 0x46dc09 | /api/apps |
| server.go:123 | 0x470933 | /api/apps/run |
| server.go:124 | 0x474582 | /api/apps/platform |
| server.go:125 | 0x470940 | /api/apps/web |
| server.go:126 | 0x472c25 | /api/apps/folder |
| server.go:127 | 0x4713ec | /api/apps/icon |
| server.go:128 | 0x471fe7 | /api/mega/state |
| server.go:129 | 0x471ff6 | /api/mega/login |
| server.go:130 | 0x472c35 | /api/mega/logout |
| server.go:131 | 0x472005 | /api/mega/start |
| server.go:132 | 0x472c45 | /api/mega/cancel |
| server.go:133 | 0x472014 | /api/mega/reset |
| server.go:134 | 0x46dc12 | /api/quit |
| server.go:135 | 0x46cfc5 | /api/bye |
| server.go:142 | 0x46e726 | localhost: |
| server.go:148 | 0x46cfcd | no-store |
| server.go:148 | 0x47082f | Cache-Control |
| server.go:150 | 0x475355 | host non consentito |
| server.go:153 | 0x46ae88 | Origin |
| server.go:153 | 0x46bde6 | http:// |
| server.go:154 | 0x4779c3 | origine non consentita |
| server.go:157 | 0x4713fa | Sec-Fetch-Site |
| server.go:158 | 0x4779c3 | origine non consentita |
| server.go:161 | 0x46fc7c | X-Vega-Token |
| server.go:166 | 0x485241 | Apri Vega con un doppio clic su Vega.exe. |
| server.go:170 | 0x46ae8e | X-Vega |
| server.go:171 | 0x47960c | richiesta non consentita |
| server.go:239 | 0x4698d0 | app |
| server.go:239 | 0x46bd8b | version |
| server.go:239 | 0x46be3a | running |
| server.go:249 | 0x473a02 | percorso mancante |
| server.go:258 | 0x473a02 | percorso mancante |
| server.go:281 | 0x47613c | richiesta non valida |
| server.go:287 | 0x47cf2e | C'è già una copia in corso. |
| server.go:292 | 0x490e0d | C'è un caricamento su MEGA in corso: aspetta che finisca, poi avvia la copia. |
| server.go:307 | 0x46be41 | destDir |
| server.go:317 | 0x47cf4b | Non c'è nulla da confermare. |
| server.go:345 | 0x486424 | Non c'è una copia terminata da riprendere. |
| server.go:349 | 0x48c252 | C'è un caricamento su MEGA in corso: aspetta che finisca. |
| server.go:355 | 0x46bdae | analisi |
| server.go:360 | 0x47dd49 | Non ci sono file da riprovare. |
| server.go:371 | 0x47c303 | La copia è ancora in corso. |
| server.go:382 | 0x47dd67 | Elenco non disponibile adesso. |
| server.go:386 | 0x47dd67 | Elenco non disponibile adesso. |
| server.go:412 | 0x46a315 | items |
| server.go:412 | 0x46a31a | total |
| server.go:412 | 0x46ae94 | offset |
| server.go:427 | 0x47ac8c | Non c'è una copia aperta. |
| server.go:442 | 0x472c15 | copia non valida |
| server.go:457 | 0x47613c | richiesta non valida |
| server.go:461 | 0x475368 | Non lo trovo più:  |
| server.go:465 | 0x482081 | Windows non è riuscito ad aprirlo:  |
| server.go:468 | 0x46ae16 | target |
| server.go:473 | 0x47c31f | Aspetta la fine della copia. |
| server.go:477 | 0x484771 | Aspetta la fine del caricamento su MEGA. |
| server.go:481 | 0x46e730 | --takeover |
| server.go:484 | 0x46e73a | --profilo= |
| server.go:487 | 0x46cfd5 | --extra= |
| server.go:491 | 0x490471 | Windows non ha concesso i permessi di amministratore (richiesta annullata). |
| server.go:582 | 0x46ae9a | pronto |

### Appendice C. Preparazione della copia, avvisi prima di copiare, errori della destinazione

70 testi. Colonne: riga del sorgente (dalla pclntab), offset del testo in Vega.exe, testo esatto (↵ = a capo).

| riga | offset | testo |
|---|---|---|
| copy.go:69 | 0x472b35 | La destinazione  |
| copy.go:69 | 0x486c35 |  si è scollegata mentre creavo le cartelle. |
| copy.go:173 | 0x479f56 | panic in una copia: %v↵%s |
| copy.go:174 | 0x49285b | Errore interno di Vega: %v. Quello che era già stato copiato resta sulla destinazione. |
| copy.go:193 | 0x48a445 | la cartella non è stata creata sulla destinazione:  |
| copy.go:280 | 0x472b35 | La destinazione  |
| copy.go:280 | 0x4815f4 |  si è scollegata durante la copia. |
| copy.go:289 | 0x472b35 | La destinazione  |
| copy.go:289 | 0x488313 |  non accetta più scritture: 40 errori di fila. |
| copy.go:303 | 0x488af9 | File speciali di sistema (non sono file normali) |
| job.go:242 | 0x46bdae | analisi |
| job.go:248 | 0x46cef5 | completa |
| job.go:251 | 0x46a29d | salta |
| job.go:254 | 0x46a2a2 | nuova |
| job.go:291 | 0x47abf0 | fase %s (a %s dall'inizio) |
| job.go:359 | 0x490d23 | La destinazione %s non è raggiungibile: controlla che l'unità sia collegata. |
| job.go:364 | 0x46e604 | SalvaDati_ |
| job.go:369 | 0x47f269 | La copia %s non c'è più su %s. |
| job.go:393 | 0x4921ff | La destinazione è dentro una delle cartelle da copiare (%s): scegli un'altra unità. |
| job.go:398 | 0x47dc77 | creare la cartella della copia |
| job.go:404 | 0x47b83e | scrivere sulla destinazione |
| job.go:414 | 0x47b83e | scrivere sulla destinazione |
| job.go:418 | 0x486378 | leggere lo spazio libero della destinazione |
| job.go:438 | 0x494c85 | La destinazione %s è protetta da scrittura: non posso %s. Se la penna ha un selettore di blocco, spostalo e riprova. |
| job.go:440 | 0x494fd1 | Windows nega l'accesso alla destinazione %s: non posso %s. Scegli un'altra unità, oppure riavvia Vega come amministratore. |
| job.go:442 | 0x485a71 | La destinazione %s è piena: non posso %s. |
| job.go:444 | 0x4910cd | La destinazione %s non risponde: non posso %s. Controlla che sia ben collegata. |
| job.go:446 | 0x479534 | Non riesco a %s (%s): %s |
| job.go:460 | 0x46bdae | analisi |
| job.go:497 | 0x46db4c | annullata |
| job.go:502 | 0x46a2a7 | copia |
| job.go:508 | 0x46cefd | chiusura |
| job.go:512 | 0x46ce55 | verifica |
| job.go:529 | 0x46fc64 | panic: %v↵%s |
| job.go:530 | 0x49285b | Errore interno di Vega: %v. Quello che era già stato copiato resta sulla destinazione. |
| job.go:535 | 0x46e5c8 | interrotta |
| job.go:535 | 0x472b45 | Copia interrotta |
| job.go:536 | 0x46fc70 | INTERROTTA:  |
| job.go:537 | 0x47ff31 | Il rapporto non è stato scritto. |
| job.go:538 | 0x46ae1c | finito |
| job.go:604 | 0x491d1f | Le cartelle scelte occupano circa %s, su %s ce ne sono %s liberi: mancano circa %s. |
| job.go:607 | 0x491d72 | Annulla e libera spazio sull'unità, oppure togli qualche cartella dalla selezione. |
| job.go:608 | 0x4963b9 | Oppure continua: Vega copia quello che entra e segna nel rapporto i file rimasti fuori. Dopo aver liberato spazio basta premere «Riprova i file non copiati». |
| job.go:611 | 0x4976c1 | Nota: questa unità usa blocchi da %s, quindi ogni file, anche minuscolo, occupa almeno %s. I dati sono %s ma sull'unità ne occuperebbero %s. Formattata NTFS (o exFAT con unità di allocazione più piccola) ne servirebbe molto meno. |
| job.go:618 | 0x4898d3 | %s oltre i 4 GB non possono stare su questa unità |
| job.go:619 | 0x492c83 | %s è formattata %s, che non accetta file più grandi di 4 GB. Resterebbero fuori %s (%s). |
| job.go:635 | 0x46cf05 | conferma |
| job.go:652 | 0x496acb | Per tenere quello che c'è già sull'unità: apri il Prompt dei comandi come amministratore e scrivi  convert %s /FS:NTFS  (trasforma FAT32 in NTFS senza cancellare nulla). |
| job.go:653 | 0x495f81 | Oppure salva altrove il contenuto dell'unità e formattala: Esplora file → tasto destro sull'unità → Formatta → File system «exFAT» (o NTFS). |
| job.go:656 | 0x492a12 | Se continui adesso, quei file restano fuori dalla copia e vengono elencati nel rapporto. |
| job.go:658 | 0x4851c6 | Poi premi «Riprova i file non copiati». |
| job.go:678 | 0x46bdae | analisi |
| job.go:689 | 0x490d71 | La destinazione %s non è collegata: ricollegala e premi di nuovo «Riprova». |
| job.go:763 | 0x47dc95 | fine lavoro (a %s dall'inizio) |
| job.go:767 | 0x48ced5 | Non sono riuscito a scrivere il rapporto sulla destinazione:  |
| job.go:770 | 0x490dbf | Il rapporto non è stato scritto perché la destinazione non è raggiungibile. |
| job.go:774 | 0x46ae1c | finito |
| summary.go:118 | 0x46bdae | analisi |
| summary.go:120 | 0x471408 | lettura dal PC |
| summary.go:122 | 0x47c33b | scrittura sulla destinazione |
| summary.go:124 | 0x47b8c5 | verifica sulla destinazione |
| verify.go:28 | 0x472b35 | La destinazione  |
| verify.go:28 | 0x487b2a |  si è scollegata durante il controllo finale. |
| verify.go:35 | 0x4835f0 | il file non risulta sulla destinazione |
| verify.go:39 | 0x4847c1 | sulla destinazione è di %s invece di %s |
| verify.go:145 | 0x48f758 | alla verifica la copia non coincideva e il nuovo tentativo è fallito:  |
| verify.go:157 | 0x48e799 | riletto dalla destinazione, il contenuto è diverso dall'originale |
| verify.go:159 | 0x487b58 | la destinazione non lascia rileggere il file:  |
| verify.go:167 | 0x472b35 | La destinazione  |
| verify.go:167 | 0x483616 |  si è scollegata durante la verifica. |

### Appendice D. Esito della copia: titoli, sottotitoli, conti e note

63 testi. Colonne: riga del sorgente (dalla pclntab), offset del testo in Vega.exe, testo esatto (↵ = a capo).

| riga | offset | testo |
|---|---|---|
| model.go:313 | 0x46cfdd | file era |
| model.go:313 | 0x472c55 | file non copiato |
| model.go:313 | 0x474594 | cartella non letta |
| model.go:313 | 0x47538e | data non conservata |
| model.go:313 | 0x479624 | collegamento non seguito |
| model.go:313 | 0x47c373 | file solo online non copiato |
| model.go:313 | 0x47f309 | file modificato durante la copia |
| model.go:315 | 0x46e744 | file erano |
| model.go:315 | 0x472c65 | file non copiati |
| model.go:315 | 0x4745a6 | cartelle non lette |
| model.go:315 | 0x4753a1 | date non conservate |
| model.go:315 | 0x47963c | collegamenti non seguiti |
| model.go:315 | 0x47c38f | file solo online non copiati |
| model.go:315 | 0x47f329 | file modificati durante la copia |
| summary.go:157 | 0x4786fe |   (solo i file sciolti) |
| summary.go:193 | 0x48d2e6 | %s da copiare = %s copiati + %s già presenti + %s non copiati |
| summary.go:274 | 0x46a252 | cloud |
| summary.go:275 | 0x48644f | %s solo online su OneDrive non copiati (%s) |
| summary.go:276 | 0x495d3d | Questi file non occupano spazio sul PC: stanno nel cloud e sul PC c'è solo il segnaposto. Non sono nella copia, ma sono al sicuro su OneDrive. |
| summary.go:278 | 0x49711d | Per averli nella copia: in Esplora file, tasto destro sulla cartella di OneDrive → «Mantieni sempre su questo dispositivo»; a download finito rifai la copia con «Aggiorna la copia esistente». |
| summary.go:279 | 0x496b77 | Oppure nelle opzioni scegli «Scarica e copia anche i file solo online»: Vega li fa scaricare a Windows man mano (servono Internet, OneDrive acceso e spazio libero sul PC). |
| summary.go:283 | 0x469c19 | link |
| summary.go:284 | 0x471416 | %s non seguiti |
| summary.go:285 | 0x4977aa | Sono collegamenti (giunzioni o link simbolici) che puntano a un'altra posizione: Vega non li segue, per non copiare due volte gli stessi dati e non girare in tondo. Se ti servono i dati a cui puntano, seleziona direttamente quella cartella. |
| summary.go:288 | 0x471424 | … e altri %s |
| summary.go:300 | 0x46cfe5 | presenti |
| summary.go:301 | 0x47c357 | %s già presenti nella copia |
| summary.go:302 | 0x496d81 | Avevano la stessa dimensione e la stessa data di modifica dell'originale, quindi non sono stati ricopiati. La verifica con impronta riguarda i file copiati in questa esecuzione. |
| summary.go:305 | 0x469c1d | date |
| summary.go:306 | 0x48526a | %s con la data di modifica non conservata |
| summary.go:307 | 0x496977 | Il contenuto è stato copiato, ma la destinazione non ha accettato la data di modifica originale (capita con date fuori dall'intervallo 1980–2107 su penne FAT/exFAT). |
| summary.go:331 | 0x47094d |  e verificati |
| summary.go:336 | 0x46e5c8 | interrotta |
| summary.go:337 | 0x46fc70 | INTERROTTA:  |
| summary.go:338 | 0x472b45 | Copia interrotta |
| summary.go:342 | 0x46e5c8 | interrotta |
| summary.go:343 | 0x4913e8 | INTERROTTA dall'utente durante la verifica: %s copiati, %s riletti e confrontati |
| summary.go:344 | 0x47537b | Verifica interrotta |
| summary.go:345 | 0x4958dd | I %s file sono tutti nella copia, ma solo %s sono stati riletti e confrontati con l'originale. «Riprendi la copia» completa la verifica. |
| summary.go:347 | 0x46e5c8 | interrotta |
| summary.go:348 | 0x48b940 | INTERROTTA dall'utente: %s copiati, %s ancora da copiare |
| summary.go:349 | 0x472b45 | Copia interrotta |
| summary.go:350 | 0x48a8be | L'hai fermata tu: %s sono nella copia, ne mancano %s. |
| summary.go:352 | 0x46adf8 | errori |
| summary.go:360 | 0x478715 | COMPLETATA CON ERRORI:  |
| summary.go:361 | 0x4698ca |  e  |
| summary.go:361 | 0x476d8d | Copia completata, ma  |
| summary.go:362 | 0x492103 | %s sono nella copia%s. Qui sotto trovi che cosa è rimasto fuori e come recuperarlo. |
| summary.go:364 | 0x469bad | note |
| summary.go:378 | 0x4779d9 | COMPLETATA (con note:  |
| summary.go:379 | 0x472c75 | Copia completata |
| summary.go:380 | 0x48b3dc | %s copiati%s. Ci sono alcune note da leggere qui sotto. |
| summary.go:385 | 0x48d043 | COMPLETATA: nelle cartelle scelte non c'erano file da copiare |
| summary.go:386 | 0x489969 | Nelle cartelle scelte non c'erano file da copiare. |
| summary.go:388 | 0x484799 | COMPLETATA: la copia era già aggiornata |
| summary.go:389 | 0x48921c | Tutti i %s file erano già nella copia, identici. |
| summary.go:391 | 0x482bcc | COMPLETATA: tutti i %s file copiati%s |
| summary.go:392 | 0x48172f | Tutti i %s file sono nella copia%s. |
| summary.go:394 | 0x472c75 | Copia completata |
| summary.go:405 | 0x4753b4 | copiati %s file, %s |
| summary.go:412 | 0x4820a5 |  (presenza e dimensione controllate) |
| summary.go:415 | 0x48a8f3 | , riletti dalla destinazione e identici all'originale |
| summary.go:418 | 0x4835ca |  (%s riletti e identici all'originale) |

### Appendice E. Consigli per ogni categoria di problema

97 testi. Colonne: riga del sorgente (dalla pclntab), offset del testo in Vega.exe, testo esatto (↵ = a capo).

| riga | offset | testo |
|---|---|---|
| advice.go:38 | 0x471ee8 | Chiudi sul PC:  |
| advice.go:38 | 0x495967 | . Controlla anche le icone vicino all'orologio e, in Gestione attività (Ctrl+Maiusc+Esc), che il programma non sia rimasto tra i processi. |
| advice.go:40 | 0x4952ba | Chiudi i programmi aperti sul PC, soprattutto quelli che lavorano su questi file. Controlla anche le icone vicino all'orologio. |
| advice.go:42 | 0x48fe13 | Premi «Riprova i file non copiati»: Vega copia solo quelli che mancano. |
| advice.go:43 | 0x4975df | Se non sai quale programma li blocca: Start → scrivi «resmon» → Monitoraggio risorse → scheda CPU → «Handle associati» → scrivi il nome del file nella casella di ricerca. Compare il programma che lo tiene aperto. |
| advice.go:45 | 0x49663d | Tra questi ci sono file di database: non vanno copiati «a caldo». Fai il backup dal programma che li usa oppure ferma il suo servizio (services.msc), poi riprova. |
| advice.go:47 | 0x493521 | Windows non lascia leggere questi file perché un programma li tiene aperti in modo esclusivo. |
| advice.go:47 | 0x493937 | Se restano bloccati a programmi chiusi, riavvia il PC e apri Vega prima di ogni altro programma. |
| advice.go:52 | 0x495538 | Controlla che l'unità non sia protetta da scrittura e che la cartella della copia non sia aperta o bloccata da un altro programma. |
| advice.go:53 | 0x492ded | Se la destinazione è un disco NTFS usato su un altro PC, riavvia Vega come amministratore. |
| advice.go:54 | 0x4851c6 | Poi premi «Riprova i file non copiati». |
| advice.go:56 | 0x48ce5b | Windows nega la scrittura in questi punti della destinazione. |
| advice.go:59 | 0x4937b8 | Windows nega la lettura: sono cartelle di un altro utente del PC o file con permessi ristretti. |
| advice.go:60 | 0x4937b8 | Windows nega la lettura: sono cartelle di un altro utente del PC o file con permessi ristretti. |
| advice.go:60 | 0x4947b2 |  Delle cartelle non lette Vega non ha potuto vedere il contenuto: quello che c'è dentro non è nella copia. |
| advice.go:64 | 0x496458 | Premi «Riavvia come amministratore» nella barra in alto e ripeti la copia: da amministratore Vega legge anche le cartelle degli altri utenti e i file protetti. |
| advice.go:65 | 0x4916b8 | Se Windows chiede una password, serve quella di un account amministratore del PC. |
| advice.go:74 | 0x493e85 | Vega è già amministratore: questi elementi hanno permessi che escludono anche gli amministratori. |
| advice.go:75 | 0x47abd6 | C:\\percorso\\della\\cartella |
| advice.go:75 | 0x494338 | Apri il Prompt dei comandi come amministratore e prendi possesso della cartella:  takeown /F "%s" /R /A |
| advice.go:76 | 0x491993 | Poi concedi la lettura agli amministratori:  icacls "%s" /grant *S-1-5-32-544:F /T |
| advice.go:77 | 0x482aa4 | Premi «Riprova i file non copiati». |
| advice.go:78 | 0x494edb | Attenzione: questi due comandi cambiano i permessi sul PC di origine. Usali solo se il PC è tuo o sei autorizzato a farlo. |
| advice.go:83 | 0x4957cd | Accedi a Windows con l'utente proprietario dei file e apri Vega da lì: per lui si leggono normalmente e nella copia arrivano in chiaro. |
| advice.go:84 | 0x4972a8 | Se quell'utente non può più accedere, serve il suo certificato EFS con la chiave privata (un file .pfx salvato in passato con «cipher /x» o esportato da certmgr.msc → Personale → Certificati). |
| advice.go:85 | 0x493ee8 | Senza quell'utente e senza quel certificato i file non sono recuperabili: non è un limite di Vega. |
| advice.go:85 | 0x496017 | Questi file sono cifrati con EFS, la cifratura di Windows legata all'utente che li ha creati: un altro utente, anche amministratore, non può leggerli. |
| advice.go:90 | 0x493f4b | Di solito non c'è nulla da fare: guarda l'elenco e controlla che non ci sia qualcosa che ti serve. |
| advice.go:91 | 0x490390 | Se un file ti serve ed esiste ancora, premi «Riprova i file non copiati». |
| advice.go:91 | 0x496146 | Tra l'analisi e la copia questi file sono stati cancellati, spostati o rinominati. Succede con i file temporanei e quando sul PC ci sono programmi aperti. |
| advice.go:96 | 0x48d689 | Guarda nell'elenco il messaggio di Windows accanto a ogni file. |
| advice.go:97 | 0x494f56 | La destinazione non accetta questi percorsi: sono troppo lunghi oppure la cartella che li contiene non si è potuta creare. |
| advice.go:97 | 0x4959f2 | Se il percorso è lunghissimo, accorcia sul PC il nome delle cartelle più esterne (bastano quelle) e premi «Riprova i file non copiati». |
| advice.go:102 | 0x4944d5 | Rinomina il file sul PC: togli i caratteri  \\ / : * ? " < > \|  e gli spazi o i punti alla fine del nome. |
| advice.go:103 | 0x4968cf | Se due file della stessa cartella hanno lo stesso nome e cambiano solo le maiuscole, rinominane uno: sulle penne e sui dischi esterni quei due nomi sono lo stesso file. |
| advice.go:104 | 0x4851c6 | Poi premi «Riprova i file non copiati». |
| advice.go:104 | 0x489f7b | La destinazione non accetta il nome di questi file. |
| advice.go:107 | 0x491709 | La destinazione %s è formattata FAT32, che non accetta file più grandi di 4 GB. |
| advice.go:110 | 0x48f452 | Sulla destinazione %s è finito lo spazio: sono rimasti fuori %s (%s). |
| advice.go:112 | 0x48c1a4 | Libera spazio sull'unità (o collegane una più capiente). |
| advice.go:113 | 0x4946de | Premi «Riprova i file non copiati»: riparte da dove si è fermato, senza ricopiare quello che c'è già. |
| advice.go:116 | 0x496e32 | Questa unità usa blocchi da %s: ogni file, anche minuscolo, occupa almeno %s. Con tanti file piccoli conviene formattarla NTFS, oppure exFAT con unità di allocazione più piccola. |
| advice.go:121 | 0x4971e2 | Controlla subito la salute del disco con STARNET Polaris o con CrystalDiskInfo: se lo stato è «Attenzione» o «A rischio» il disco va sostituito. Tutto quello che si leggeva è già nella copia. |
| advice.go:122 | 0x49357f | Premi «Riprova i file non copiati»: a volte al secondo tentativo il disco riesce a leggerli. |
| advice.go:123 | 0x496785 | Non lanciare «chkdsk /r» adesso: su un disco che sta cedendo può peggiorare le cose. A dati salvati, «chkdsk C: /scan» controlla il file system senza riavviare. |
| advice.go:124 | 0x49659a | Windows non è riuscito a leggere questi file dal disco del PC (errore di lettura o file system danneggiato). Spesso è il primo segno di un disco che sta cedendo. |
| advice.go:124 | 0x497438 | Per i file che restano illeggibili serve un recupero a basso livello: avvia il PC dalla penna con SalvaDati.iso, la versione avviabile, oppure clona il disco con ddrescue, che salta i settori rovinati. |
| advice.go:129 | 0x494ab6 | Collega l'unità a una porta USB sul retro del PC, senza hub né prolunghe, e premi «Riprova i file non copiati». |
| advice.go:130 | 0x49413d | Controlla il file system della destinazione: Prompt dei comandi come amministratore →  chkdsk %s /f |
| advice.go:131 | 0x495b08 | La destinazione ha dato errori mentre scrivevo o rileggevo questi file. Di solito è la porta o il cavo USB, oppure l'unità che sta cedendo. |
| advice.go:131 | 0x4960ae | Se gli errori tornano su file diversi, l'unità è difettosa o ha una capacità falsa: provala con H2testw e sostituiscila. Non fidarti di quella copia. |
| advice.go:136 | 0x4964f9 | Ricollegala a una porta USB del PC, meglio sul retro e senza hub. Un disco esterno senza alimentatore ha bisogno di una porta USB 3 (blu) o di un hub alimentato. |
| advice.go:137 | 0x495855 | Premi «Riprova i file non copiati». Se hai chiuso Vega, riaprilo e scegli «Aggiorna la copia esistente»: riprende dai file mancanti. |
| advice.go:138 | 0x4919e5 | L'unità di destinazione è sparita a metà lavoro: si è staccata o si è spenta. |
| advice.go:138 | 0x49798c | Se si scollega da sola: Pannello di controllo → Opzioni risparmio energia → Modifica impostazioni combinazione → Cambia impostazioni avanzate risparmio energia → Impostazioni USB → Impostazione di sospensione selettiva USB → Disabilitata. |
| advice.go:143 | 0x48f498 | Se la penna o la scheda SD ha un selettore di blocco (lock), spostalo. |
| advice.go:144 | 0x496a1f | Prompt dei comandi come amministratore:  diskpart  →  list disk  →  select disk N (il numero della penna: controlla la dimensione!)  →  attributes disk clear readonly |
| advice.go:145 | 0x48e200 | La destinazione è in sola lettura: Windows non lascia scriverci. |
| advice.go:145 | 0x492e48 | Se la penna è diventata di sola lettura da sola, la memoria è a fine vita: va sostituita. |
| advice.go:150 | 0x49426c | Apri OneDrive (l'icona della nuvola vicino all'orologio) e controlla che sia connesso e sincronizzato. |
| advice.go:151 | 0x49631a | In Esplora file: tasto destro sulla cartella di OneDrive → «Mantieni sempre su questo dispositivo». A download finito premi «Riprova i file non copiati». |
| advice.go:152 | 0x49453d | In alternativa lasciali nel cloud: si ritrovano accedendo a OneDrive con lo stesso account dal nuovo PC. |
| advice.go:152 | 0x4966e1 | Questi file stanno su OneDrive e non sul PC: per copiarli Windows doveva scaricarli, e il download non è riuscito (OneDrive chiuso, non connesso o senza Internet). |
| advice.go:157 | 0x49488a | Guarda che cosa ha trovato: Sicurezza di Windows → Protezione da virus e minacce → Cronologia protezione. |
| advice.go:158 | 0x492ea3 | L'antivirus ha impedito di leggere questi file perché li considera infetti o indesiderati. |
| advice.go:158 | 0x495caf | Non forzare la copia. Solo se sei certo che sia un falso allarme, consenti il file da quella schermata e premi «Riprova i file non copiati». |
| advice.go:163 | 0x47f229 | Chiudi i programmi che li usano. |
| advice.go:164 | 0x48f08b | Premi «Riprova i file non copiati»: vengono ricopiati anche questi. |
| advice.go:167 | 0x471ee8 | Chiudi sul PC:  |
| advice.go:172 | 0x492c29 | Cambia porta USB (direttamente sul PC, niente hub) e premi «Riprova i file non copiati». |
| advice.go:172 | 0x497501 | Dopo la copia Vega ha riletto questi file dalla destinazione e non coincidevano con l'originale, anche dopo averli ricopiati una seconda volta. Le copie difettose sono state eliminate, per non confonderle con quelle buone. |
| advice.go:173 | 0x495e5b | Se succede ancora, la destinazione è difettosa o ha una capacità falsa: controllala con H2testw oppure con  chkdsk %s /f  e usa un'altra unità. |
| advice.go:178 | 0x4949d3 | Premi «Riprova i file non copiati» per completarla: quello che è già stato copiato resta e non viene rifatto. |
| advice.go:179 | 0x48b337 | La copia si è fermata prima di arrivare a questi file. |
| advice.go:179 | 0x4929ba | Se hai chiuso Vega: riaprilo, scegli la stessa unità e «Aggiorna la copia esistente». |
| advice.go:184 | 0x482aa4 | Premi «Riprova i file non copiati». |
| advice.go:185 | 0x495142 | Windows ha rifiutato questi file con un errore che non rientra nei casi comuni: codice e messaggio sono accanto a ogni file. |
| advice.go:185 | 0x495339 | Se l'errore resta, prova a copiare a mano uno di questi file con Esplora file: il messaggio che compare indica la causa esatta. |
| advice.go:188 | 0x496c24 | Questi file sono nella copia, ma cambiavano mentre venivano letti (programma aperto, posta in arrivo, registri): la copia potrebbe essere stata presa a metà di una modifica. |
| advice.go:197 | 0x46bd6f | Outlook |
| advice.go:199 | 0x46ae0a | Access |
| advice.go:201 | 0x46e5f0 | SQL Server |
| advice.go:203 | 0x46cead | Firebird |
| advice.go:205 | 0x4707fb | MySQL/MariaDB |
| advice.go:207 | 0x47b823 | la macchina virtuale accesa |
| advice.go:211 | 0x46f0c5 | Thunderbird |
| advice.go:213 | 0x46bd06 | Firefox |
| advice.go:215 | 0x46ae10 | Chrome |
| advice.go:217 | 0x469bb1 | Edge |
| advice.go:219 | 0x46a275 | Teams |
| advice.go:221 | 0x46ceb5 | OneDrive |
| advice.go:223 | 0x46bd6f | Outlook |
| advice.go:225 | 0x46cebd | WhatsApp |
| advice.go:227 | 0x46cec5 | Telegram |
| advice.go:231 | 0x46a27a | Excel |
| advice.go:233 | 0x469bb5 | Word |
| advice.go:235 | 0x46e5fa | PowerPoint |

### Appendice F. Albero delle cartelle, unità, copie già fatte e impostazioni

144 testi. Colonne: riga del sorgente (dalla pclntab), offset del testo in Vega.exe, testo esatto (↵ = a capo).

| riga | offset | testo |
|---|---|---|
| megaesito.go:286 | 0x469bad | note |
| megaesito.go:286 | 0x46adf8 | errori |
| megaesito.go:286 | 0x46e5be | COMPLETATO |
| megaesito.go:286 | 0x476cbb | COMPLETATO (con note) |
| megaesito.go:286 | 0x476cd0 | COMPLETATO CON ERRORI |
| megaesito.go:287 | 0x46ce6d | bloccato |
| megaesito.go:287 | 0x46e5c8 | interrotta |
| megaesito.go:287 | 0x46e5d2 | INTERROTTO |
| megaesito.go:287 | 0x46f18b | NON AVVIATO |
| megarete.go:41 | 0x46dad7 | /\\d+-\\d+$ |
| megasess.go:68 | 0x46fc04 | sid=[^&"\\s]+ |
| scan.go:24 | 0x4739f1 | dumpstack.log.tmp |
| scan.go:25 | 0x48eaf8 | File di sistema di Windows (registro dell'utente, memoria virtuale) |
| scan.go:29 | 0x48eaf8 | File di sistema di Windows (registro dell'utente, memoria virtuale) |
| scan.go:32 | 0x48eaf8 | File di sistema di Windows (registro dell'utente, memoria virtuale) |
| scan.go:35 | 0x4863f9 | File di blocco temporanei di Office (~$...) |
| scan.go:43 | 0x47a09b | system volume information |
| tree.go:111 | 0x46bd53 | desktop |
| tree.go:111 | 0x46bd5a | Desktop |
| tree.go:111 | 0x46ce75 | Download |
| tree.go:111 | 0x46ce7d | pictures |
| tree.go:111 | 0x46ce85 | Immagini |
| tree.go:111 | 0x46dae0 | documents |
| tree.go:111 | 0x46dae9 | Documenti |
| tree.go:111 | 0x46daf2 | downloads |
| tree.go:112 | 0x46a266 | music |
| tree.go:112 | 0x46a26b | Video |
| tree.go:112 | 0x46adfe | Musica |
| tree.go:112 | 0x46ae04 | videos |
| tree.go:112 | 0x46ce8d | contacts |
| tree.go:112 | 0x46ce95 | Contatti |
| tree.go:112 | 0x46dafb | favorites |
| tree.go:112 | 0x46db04 | Preferiti |
| tree.go:113 | 0x46a270 | links |
| tree.go:113 | 0x46ce9d | searches |
| tree.go:113 | 0x46cea5 | Ricerche |
| tree.go:113 | 0x46f196 | saved games |
| tree.go:113 | 0x46fc10 | Collegamenti |
| tree.go:113 | 0x4712fe | Giochi salvati |
| tree.go:114 | 0x46bd61 | appdata |
| tree.go:114 | 0x46e5dc | 3d objects |
| tree.go:114 | 0x46e5e6 | Oggetti 3D |
| tree.go:114 | 0x47c2cb | AppData (dati dei programmi) |
| tree.go:118 | 0x46bd68 | default |
| tree.go:118 | 0x46db0d | all users |
| tree.go:118 | 0x46fc1c | default user |
| tree.go:118 | 0x46fc28 | defaultuser0 |
| tree.go:119 | 0x47130c | defaultapppool |
| tree.go:119 | 0x4738f2 | defaultuser100000 |
| tree.go:119 | 0x474498 | wdagutilityaccount |
| tree.go:144 | 0x46aea0 | Public |
| tree.go:200 | 0x46cfed | pubblico |
| tree.go:200 | 0x46cff5 | Pubblica |
| tree.go:200 | 0x483f05 | cartelle condivise tra tutti gli utenti |
| tree.go:202 | 0x46cfed | pubblico |
| tree.go:202 | 0x46cff5 | Pubblica |
| tree.go:202 | 0x47cf68 | l'utente che sta usando il PC |
| tree.go:202 | 0x483f05 | cartelle condivise tra tutti gli utenti |
| tree.go:204 | 0x46cfed | pubblico |
| tree.go:204 | 0x46cff5 | Pubblica |
| tree.go:204 | 0x481752 | serve riavviare come amministratore |
| tree.go:204 | 0x483f05 | cartelle condivise tra tutti gli utenti |
| tree.go:206 | 0x46a31f | altra |
| tree.go:206 | 0x46cfed | pubblico |
| tree.go:206 | 0x46cff5 | Pubblica |
| tree.go:206 | 0x47f349 | cartella senza un profilo utente |
| tree.go:206 | 0x483f05 | cartelle condivise tra tutti gli utenti |
| tree.go:208 | 0x46cfed | pubbl |
| tree.go:208 | 0x46cff5 | Pubblica |
| tree.go:208 | 0x47a0b4 | altro utente di questo PC |
| tree.go:208 | 0x483f05 | cartelle condivise tra tutti gli utenti |
| tree.go:210 | 0x46cfed | pubblico |
| tree.go:210 | 0x46cff5 | Pubblica |
| tree.go:210 | 0x483f05 | cartelle condivise tra tutti gli utenti |
| tree.go:215 | 0x46cfed | pubblico |
| tree.go:215 | 0x46cff5 | Pubblica |
| tree.go:215 | 0x483f05 | cartelle condivise tra tutti gli utenti |
| tree.go:230 | 0x47095a | reindirizzata |
| tree.go:230 | 0x4753c7 | fuori dal profilo:  |
| tree.go:235 | 0x46cfed | pubblico |
| tree.go:235 | 0x46cff5 | Pubblica |
| tree.go:235 | 0x483f05 | cartelle condivise tra tutti gli utenti |
| tree.go:238 | 0x46cfed | pubblico |
| tree.go:238 | 0x46cff5 | Pubblica |
| tree.go:238 | 0x483f05 | cartelle condivise tra tutti gli utenti |
| tree.go:240 | 0x46cfed | pubblico |
| tree.go:240 | 0x46cff5 | Pubblica |
| tree.go:240 | 0x483f05 | cartelle condivise tra tutti gli utenti |
| tree.go:255 | 0x48d324 | è il disco di Windows: la copia va fatta su un'unità esterna |
| tree.go:257 | 0x48d324 | è il disco di Windows: la copia va fatta su un'unità esterna |
| tree.go:263 | 0x4745b8 | Disco di Windows ( |
| tree.go:265 | 0x46a324 | disco |
| tree.go:275 | 0x469b95 | rete |
| tree.go:275 | 0x46a2e3 | fisso |
| tree.go:275 | 0x46e64a | rimovibile |
| tree.go:292 | 0x4698c1 | ram |
| tree.go:292 | 0x469b95 | rete |
| tree.go:292 | 0x46a2e3 | fisso |
| tree.go:292 | 0x46a324 | disco |
| tree.go:292 | 0x46dc1b | disco RAM |
| tree.go:292 | 0x46e64a | rimovibile |
| tree.go:292 | 0x471440 | unità di rete |
| tree.go:292 | 0x473a13 | unità rimovibile |
| tree.go:296 | 0x46aea6 | unità |
| tree.go:296 | 0x46e74e |  usati su  |
| tree.go:299 | 0x48c5be | (?i)^SalvaDati_(.+)_(\\d{4})-(\\d{2})-(\\d{2})_(\\d{2})(\\d{2})$ |
| tree.go:309 | 0x46e604 | SalvaDati_ |
| tree.go:312 | 0x46f20f | sconosciuto |
| tree.go:344 | 0x46aeac | avvisi |
| tree.go:346 | 0x469bad | note |
| tree.go:346 | 0x46aeac | avvisi |
| tree.go:348 | 0x46aeac | avvisi |
| tree.go:350 | 0x46aeac | avvisi |
| tree.go:350 | 0x46e76c | incompleta |
| tree.go:352 | 0x46aeac | avvisi |
| tree.go:352 | 0x46e5c8 | interrotta |
| tree.go:375 | 0x4698dc | sys |
| tree.go:375 | 0x48999b | cartella di sistema: non contiene dati dell'utente |
| tree.go:378 | 0x46e6e0 | NTUSER.DAT |
| tree.go:403 | 0x4698d9 | dir |
| tree.go:409 | 0x469c19 | link |
| tree.go:414 | 0x47e855 | collegamento: non viene seguito |
| tree.go:416 | 0x4698dc | sys |
| tree.go:416 | 0x48999b | cartella di sistema: non contiene dati dell'utente |
| tree.go:417 | 0x46e604 | SalvaDati_ |
| tree.go:418 | 0x4698dc | sys |
| tree.go:418 | 0x47f369 | è una copia dei dati già fatta |
| tree.go:418 | 0x48999b | cartella di sistema: non contiene dati dell'utente |
| tree.go:421 | 0x4698dc | sys |
| tree.go:421 | 0x48999b | cartella di sistema: non contiene dati dell'utente |
| tree.go:425 | 0x47872c |  (cartella di OneDrive) |
| tree.go:520 | 0x46e6e0 | NTUSER.DAT |
| tree.go:539 | 0x46e604 | SalvaDati_ |
| tree.go:591 | 0x46a29d | salta |
| tree.go:591 | 0x46be64 | normali |
| tree.go:591 | 0x46cef5 | completa |
| tree.go:625 | 0x4745ca | copie_in_parallelo |
| tree.go:651 | 0x46cef5 | completa |
| tree.go:654 | 0x46a29d | salta |
| tree.go:660 | 0x46be64 | normali |
| tree.go:662 | 0x490a1c | ; Impostazioni di STARNET Vega (si possono cambiare dal programma)
↵verifica= |
| tree.go:664 | 0x46dc24 | onedrive= |
| tree.go:665 | 0x4753da | copie_in_parallelo= |
| tree.go:666 | 0x46f2ca | animazioni= |

### Appendice G. MEGA: accesso, rete, caricamento ed esito mostrati nella pagina

268 testi. Colonne: riga del sorgente (dalla pclntab), offset del testo in Vega.exe, testo esatto (↵ = a capo).

| riga | offset | testo |
|---|---|---|
| megacarica.go:212 | 0x470863 | mega: fase %s |
| megacarica.go:237 | 0x476cfa | mega: problema %s: %s |
| megacarica.go:293 | 0x46cf0d | sessione |
| megacarica.go:296 | 0x46adec | spazio |
| megacarica.go:296 | 0x47b859 | lo spazio su MEGA è finito |
| megacarica.go:299 | 0x46ce6d | bloccato |
| megacarica.go:299 | 0x47ac0a | MEGA ha bloccato l'account |
| megacarica.go:302 | 0x482015 | MEGA è occupato: aspetto e riprovo. |
| megacarica.go:306 | 0x469b95 | rete |
| megacarica.go:306 | 0x481617 | la rete è mancata troppo a lungo ( |
| megacarica.go:309 | 0x4851ef | La rete non risponde: aspetto e riprovo.  |
| megacarica.go:504 | 0x4846d1 | Non trovo più la cartella della copia:  |
| megacarica.go:511 | 0x48cf12 | La cartella della copia è vuota: non c'è nulla da caricare. |
| megacarica.go:525 | 0x4846f9 | non serviva: non c'era nulla da caricare |
| megacarica.go:534 | 0x488b59 | Non riesco a sapere quanto spazio c'è su MEGA:  |
| megacarica.go:542 | 0x4941a2 | Su MEGA non c'è abbastanza spazio: servono %s e ce ne sono %s liberi (su %s). Non ho caricato nulla. |
| megacarica.go:547 | 0x46a2ac | prova |
| megacarica.go:550 | 0x46fc58 | STARNET Vega |
| megacarica.go:554 | 0x48ad84 | Non riesco a creare la cartella STARNET Vega su MEGA:  |
| megacarica.go:561 | 0x4874a3 | mega: prova di andata e ritorno da rifare: %v |
| megacarica.go:568 | 0x46fc88 | non riuscita |
| megacarica.go:569 | 0x479fa1 | ). Non ho caricato nulla. |
| megacarica.go:569 | 0x48b36e | La prova di andata e ritorno con MEGA non è riuscita ( |
| megacarica.go:571 | 0x4930c8 | riuscita: un file di prova è andato su MEGA, è tornato indietro identico ed è stato tolto |
| megacarica.go:573 | 0x4948f7 | riuscita: un file di prova è andato su MEGA ed è tornato indietro identico (ma non si è lasciato togliere) |
| megacarica.go:577 | 0x46cf15 | cartelle |
| megacarica.go:586 | 0x46f1d8 | caricamento |
| megacarica.go:603 | 0x46f1e3 | è arrivato |
| megacarica.go:603 | 0x470870 | sono arrivati |
| megacarica.go:603 | 0x4778d1 | Riprovo %s che non %s. |
| megacarica.go:634 | 0x487a72 | non riesco a leggere la cartella sulla penna:  |
| megacarica.go:635 | 0x46db55 | non letta |
| megacarica.go:641 | 0x476164 | Caricamento_MEGA.txt |
| megacarica.go:641 | 0x4778bb | Caricamento_MEGA.stato |
| megacarica.go:654 | 0x485ac5 | non riesco a leggere il file sulla penna:  |
| megacarica.go:673 | 0x46fc58 | STARNET Vega |
| megacarica.go:674 | 0x46db5e | SalvaDati |
| megacarica.go:875 | 0x47ff52 | manca la cartella che la contiene |
| megacarica.go:885 | 0x488b89 | non sono riuscito a creare la cartella su MEGA:  |
| megacarica.go:911 | 0x469bcd | .tmp |
| megacarica.go:911 | 0x46f1ee | Vega_prova_ |
| megacarica.go:914 | 0x483558 | MEGA non ha accettato il caricamento:  |
| megacarica.go:922 | 0x47ff73 | il file di prova non è partito:  |
| megacarica.go:934 | 0x485218 | MEGA non ha confermato il file di prova:  |
| megacarica.go:943 | 0x476d0f | : si può cancellare. |
| megacarica.go:943 | 0x47954c | Su MEGA, nella cartella  |
| megacarica.go:943 | 0x47dcb3 | , è rimasto il file di prova  |
| megacarica.go:950 | 0x485aef | il file di prova non è tornato indietro:  |
| megacarica.go:1045 | 0x48163a | non riesco a leggerlo dalla penna:  |
| megacarica.go:1048 | 0x46a2b1 | penna |
| megacarica.go:1048 | 0x488342 | l'unità con la copia non è più raggiungibile |
| megacarica.go:1064 | 0x479fba | mega: %s non caricato: %v |
| megacarica.go:1230 | 0x476178 | %s (precedente %s)%s |
| megacarica.go:1232 | 0x479564 | %s (precedente %s, %d)%s |
| megacarica.go:1243 | 0x46db67 | controllo |
| megacarica.go:1270 | 0x48cf4f | al controllo finale non risulta su MEGA con la sua dimensione |
| megacarica.go:1290 | 0x47957c | %s non risulta%s su MEGA |
| megacarica.go:1292 | 0x47957c | %s non risulta%s su MEGA |
| megacarica.go:1294 | 0x486c61 | %s presenti su MEGA con la dimensione giusta |
| megacarica.go:1297 | 0x495a7d | Su MEGA %s con lo stesso nome nella stessa cartella: succede quando una conferma si perde. Dal sito di MEGA si può cancellare il doppione. |
| megacarica.go:1298 | 0x46cf25 | ci sono  |
| megacarica.go:1298 | 0x46f1f9 |  file doppi |
| megacarica.go:1298 | 0x475271 | c'è un file doppio |
| megacarica.go:1321 | 0x491a37 | non fatta: tra i file caricati non ce n'erano di abbastanza piccoli da riscaricare |
| megacarica.go:1323 | 0x48cf8c | non serviva: in questo giro non è stato caricato nessun file |
| megacarica.go:1344 | 0x48e241 | non completata: un file appena caricato non si trova più su MEGA |
| megacarica.go:1349 | 0x46e5c8 | interrotta |
| megacarica.go:1353 | 0x472ba5 | non completata:  |
| megacarica.go:1354 | 0x488bb9 | La verifica a campione non è stata completata ( |
| megacarica.go:1354 | 0x490552 | ): i file sono su MEGA, ma non ho potuto rileggerne alcuni per confrontarli. |
| megacarica.go:1358 | 0x471360 | NON riuscita:  |
| megacarica.go:1358 | 0x485b19 |  riletto da MEGA è diverso dall'originale |
| megacarica.go:1362 | 0x487ace | riletto da MEGA risulta diverso dall'originale |
| megacarica.go:1369 | 0x487afc | riuscita: %s da MEGA e identic%s all'originale |
| megaesito.go:175 | 0x48d707 | ): la prossima volta Vega li riconoscerà da nome e dimensione. |
| megaesito.go:175 | 0x490982 | Non sono riuscito ad aggiornare sulla penna l'elenco dei file già caricati ( |
| megaesito.go:179 | 0x497e8c | %s sulla penna non corrispond%s più alle impronte registrate dalla verifica della copia: vuol dire che si %s dopo la copia (o che %s a mano). «Riprova» non basta. Per rimediare: cancella %s dalla cartella della copia, rifai la copia con «Aggiorna la copia esistente» e poi carica di nuovo. |
| megaesito.go:180 | 0x4698a6 | ono |
| megaesito.go:180 | 0x46f204 | è rovinato |
| megaesito.go:180 | 0x47087d | sono rovinati |
| megaesito.go:181 | 0x46db70 | quel file |
| megaesito.go:181 | 0x46db79 | quei file |
| megaesito.go:181 | 0x475284 | è stato modificato |
| megaesito.go:181 | 0x476d24 | sono stati modificati |
| megaesito.go:184 | 0x494b29 | %s su MEGA c'%s già con un contenuto diverso: la versione di prima è rimasta, rinominata con «(precedente …)». |
| megaesito.go:185 | 0x4698a9 | era |
| megaesito.go:185 | 0x46a2b6 | erano |
| megaesito.go:223 | 0x471f33 | nella cartella  |
| megaesito.go:226 | 0x46ce6d | bloccato |
| megaesito.go:226 | 0x4785ea | Caricamento non avviato |
| megaesito.go:229 | 0x46e5c8 | interrotta |
| megaesito.go:229 | 0x4778e7 | Caricamento interrotto |
| megaesito.go:231 | 0x46ae22 | utente |
| megaesito.go:231 | 0x473958 | L'hai fermato tu. |
| megaesito.go:232 | 0x469b95 | rete |
| megaesito.go:232 | 0x480c1d | La rete è mancata troppo a lungo. |
| megaesito.go:233 | 0x46cf0d | sessione |
| megaesito.go:233 | 0x48d2a8 | La sessione con MEGA si è chiusa: accedi di nuovo e riprendi. |
| megaesito.go:234 | 0x46adec | spazio |
| megaesito.go:234 | 0x492a6a | Lo spazio su MEGA è finito: libera spazio o passa a un piano più grande, poi riprendi. |
| megaesito.go:235 | 0x46ce6d | bloccato |
| megaesito.go:235 | 0x49175a | MEGA ha bloccato l'account: entra da mega.nz con un browser per vedere il motivo. |
| megaesito.go:236 | 0x46a2b1 | penna |
| megaesito.go:236 | 0x48fb86 | L'unità con la copia non è più raggiungibile: ricollegala e riprendi. |
| megaesito.go:241 | 0x46a2c0 |  file |
| megaesito.go:241 | 0x46cf2d | restano  |
| megaesito.go:241 | 0x46db82 |  Su MEGA  |
| megaesito.go:241 | 0x46fca0 | resta 1 file |
| megaesito.go:242 | 0x469bd1 |  di  |
| megaesito.go:242 | 0x486c8d | . «Riprendi» carica solo quello che manca. |
| megaesito.go:245 | 0x46adf8 | errori |
| megaesito.go:248 | 0x486cb9 | Caricamento finito, ma la verifi |
| megaesito.go:249 | 0x495747 | Un file riletto da MEGA è risultato diverso dall'originale: non fidarti di questo caricamento finché «Riprova» non va a buon fine. |
| megaesito.go:251 | 0x46cf35 |  su MEGA |
| megaesito.go:251 | 0x47088a | 1 file non è |
| megaesito.go:251 | 0x47136e |  file non sono |
| megaesito.go:251 | 0x478601 | Caricamento finito, ma  |
| megaesito.go:252 | 0x46ae28 |  sono  |
| megaesito.go:252 | 0x46db8b |  file su  |
| megaesito.go:252 | 0x48e282 | . Qui sotto c'è l'elenco di quelli rimasti fuori, con il motivo. |
| megaesito.go:254 | 0x47f289 | Caricamento finito, con problemi |
| megaesito.go:255 | 0x46fcac | I file sono  |
| megaesito.go:255 | 0x48d746 | , ma qualcosa non è andato come doveva: l'elenco è qui sotto. |
| megaesito.go:259 | 0x4778fd | Caricamento completato |
| megaesito.go:261 | 0x469bad | note |
| megaesito.go:263 | 0x46ae2e | ) sono |
| megaesito.go:263 | 0x46cf3d | Tutti i  |
| megaesito.go:263 | 0x475297 |  file della copia ( |
| megaesito.go:263 | 0x47b874 | L'unico file della copia è |
| megaesito.go:264 | 0x46e60e |  su MEGA,  |
| megaesito.go:266 | 0x47137c |  c'erano già. |
| megaesito.go:266 | 0x474504 |  caricati adesso,  |
| megaesito.go:268 | 0x489905 |  C'erano già tutti: non ho dovuto caricare nulla. |
| megaesito.go:273 | 0x48f4de | Non sono riuscito a scrivere il rapporto del caricamento sulla penna:  |
| megaesito.go:279 | 0x46ae1c | finito |
| megaesito.go:282 | 0x48e757 | mega: finito, esito %s (%d caricati, %d presenti, %d non caricati) |
| megaesito.go:381 | 0x46f20f | sconosciuto |
| megarete.go:66 | 0x47a005 | la rete non risponde più |
| megarete.go:67 | 0x47a005 | la rete non risponde più |
| megarete.go:68 | 0x47dd0d | la sessione con MEGA è chiusa |
| megarete.go:69 | 0x47dd0d | la sessione con MEGA è chiusa |
| megarete.go:70 | 0x47618c | operazione annullata |
| megarete.go:71 | 0x47618c | operazione annullata |
| megarete.go:99 | 0x48e2c3 | non trovo l'indirizzo di MEGA: questo PC è collegato a Internet? |
| megarete.go:100 | 0x469be1 | x509 |
| megarete.go:100 | 0x46f21a | certificate |
| megarete.go:101 | 0x496ee7 | il collegamento sicuro con MEGA non è valido (certificato non riconosciuto): di solito è un filtro o un antivirus che intercetta la connessione, oppure la data del PC è sbagliata |
| megarete.go:102 | 0x46a2cf | proxy |
| megarete.go:102 | 0x46fcc4 | proxyconnect |
| megarete.go:103 | 0x48eab5 | il proxy di questa rete non lascia passare il collegamento con MEGA |
| megarete.go:104 | 0x46bdbc | refused |
| megarete.go:105 | 0x48ec8c | il collegamento con MEGA è stato rifiutato (un firewall lo blocca?) |
| megarete.go:106 | 0x46cf55 | no route |
| megarete.go:106 | 0x46f225 | unreachable |
| megarete.go:106 | 0x471f42 | network is down |
| megarete.go:107 | 0x482b13 | questo PC non è collegato a Internet |
| megarete.go:108 | 0x46bdc3 | timeout |
| megarete.go:108 | 0x46cf5d | deadline |
| megarete.go:108 | 0x46dbc1 | timed out |
| megarete.go:108 | 0x479594 | did not properly respond |
| megarete.go:109 | 0x489fae | MEGA non risponde: la rete è assente o molto lenta |
| megarete.go:110 | 0x4698b2 | eof |
| megarete.go:110 | 0x46a2d4 | reset |
| megarete.go:110 | 0x46bdca | aborted |
| megarete.go:110 | 0x46bdd1 | wsasend |
| megarete.go:110 | 0x46bdd8 | wsarecv |
| megarete.go:110 | 0x46f230 | broken pipe |
| megarete.go:110 | 0x4708a4 | server closed |
| megarete.go:110 | 0x471f51 | forcibly closed |
| megarete.go:110 | 0x47397a | connection closed |
| megarete.go:110 | 0x47a01e | closed network connection |
| megarete.go:111 | 0x480c61 | il collegamento con MEGA è caduto |
| megarete.go:113 | 0x483ede | il collegamento con MEGA non funziona ( |
| megarete.go:290 | 0x46ae4c | finita |
| megarete.go:293 | 0x46bddf | fermata |
| megarete.go:306 | 0x46bddf | fermata |
| megarete.go:369 | 0x47a005 | la rete non risponde più |
| megarete.go:370 | 0x46ae46 | stallo |
| megarete.go:372 | 0x46bddf | fermata |
| megarete.go:374 | 0x469b95 | rete |
| megarete.go:394 | 0x47e7d9 | la sessione con MEGA è scaduta |
| megarete.go:396 | 0x47ac0a | MEGA ha bloccato l'account |
| megaserver.go:87 | 0x46ae22 | utente |
| megaserver.go:108 | 0x46cf0d | sessione |
| megaserver.go:108 | 0x474516 | : accedi di nuovo. |
| megaserver.go:119 | 0x46bd3e | accesso |
| megaserver.go:120 | 0x4761a0 | Mi collego a MEGA… |
| megaserver.go:123 | 0x49504c | MEGA chiede al PC una prova di calcolo prima di far entrare: di solito bastano pochi secondi, sui PC lenti anche un minuto. |
| megaserver.go:125 | 0x48f0d0 | Leggo l'elenco dei file dell'account: con tanti file ci vuole un po'. |
| megaserver.go:128 | 0x46ae52 | dentro |
| megaserver.go:149 | 0x47613c | richiesta non valida |
| megaserver.go:155 | 0x4863a3 | Scrivi l'indirizzo email dell'account MEGA. |
| megaserver.go:159 | 0x482b38 | Scrivi la password dell'account MEGA. |
| megaserver.go:163 | 0x48b3a5 | Il codice della verifica in due passaggi è di 6 cifre. |
| megaserver.go:171 | 0x47ac24 | Sei già collegato a MEGA. |
| megaserver.go:175 | 0x47b88f | L'accesso è già in corso. |
| megaserver.go:179 | 0x494675 | Aspetta ancora qualche secondo prima di riprovare: troppi tentativi ravvicinati fanno bloccare l'account. |
| megaserver.go:228 | 0x48165d | mega: accesso non riuscito (%s): %v |
| megaserver.go:235 | 0x477929 | mega: accesso riuscito |
| megaserver.go:246 | 0x47613c | richiesta non valida |
| megaserver.go:253 | 0x482039 | Prima ferma il caricamento in corso. |
| megaserver.go:277 | 0x46e604 | SalvaDati_ |
| megaserver.go:286 | 0x47613c | richiesta non valida |
| megaserver.go:290 | 0x472c15 | copia non valida |
| megaserver.go:295 | 0x47a037 | Non trovo più la copia:  |
| megaserver.go:299 | 0x48be83 | C'è una copia in corso: aspetta che finisca, poi carica. |
| megaserver.go:307 | 0x4761b4 | Prima accedi a MEGA. |
| megaserver.go:311 | 0x480c83 | C'è già un caricamento in corso. |
| megaserver.go:334 | 0x47613c | richiesta non valida |
| megaserver.go:341 | 0x46ae22 | utente |
| megaserver.go:349 | 0x47613c | richiesta non valida |
| megaserver.go:356 | 0x480ca5 | Il caricamento è ancora in corso. |
| megasess.go:45 | 0x46e640 |  (go-mega) |
| megasess.go:45 | 0x4708b1 | STARNET-Vega/ |
| megasess.go:84 | 0x46aeb2 | mega:  |
| megasess.go:84 | 0x46be6b | sid=… |
| megasess.go:96 | 0x47398b | accesso annullato |
| megasess.go:129 | 0x471f60 | sessione chiusa |
| megasess.go:183 | 0x46cf0d | sessione |
| megasess.go:185 | 0x46bddf | fermata |
| megasess.go:187 | 0x469b95 | rete |
| megasess.go:191 | 0x46cf0d | sessione |
| megasess.go:193 | 0x46ce6d | bloccato |
| megasess.go:195 | 0x46adec | spazio |
| megasess.go:198 | 0x46cf6d | occupato |
| megasess.go:200 | 0x46bddf | fermata |
| megasess.go:203 | 0x46cf0d | sessione |
| megasess.go:212 | 0x469b95 | rete |
| megasess.go:214 | 0x46cf6d | occupato |
| megasess.go:216 | 0x46a25c | altro |
| megasess.go:226 | 0x48be4a | MEGA ha rifiutato un pezzo del file: va rispedito da capo |
| megasess.go:230 | 0x47618c | operazione annullata |
| megasess.go:239 | 0x482b5d | il collegamento con MEGA non funziona |
| megasess.go:241 | 0x47e7f8 | MEGA è occupato o non risponde |
| megasess.go:246 | 0x48cfc9 | la sessione con MEGA non vale più: bisogna accedere di nuovo |
| megasess.go:248 | 0x47b859 | lo spazio su MEGA è finito |
| megasess.go:250 | 0x47ac0a | MEGA ha bloccato l'account |
| megasess.go:254 | 0x484721 | MEGA non trova più l'elemento richiesto |
| megasess.go:256 | 0x482b82 | l'indirizzo di caricamento è scaduto |
| megasess.go:258 | 0x489fe1 | MEGA chiede di ricominciare il caricamento del file |
| megasess.go:260 | 0x482ba7 | MEGA nega l'accesso a questo elemento |
| megasess.go:262 | 0x481680 | MEGA non accetta la chiave del file |
| megasess.go:264 | 0x48d006 | il file riletto da MEGA non supera il controllo di integrità |
| megasess.go:266 | 0x486ce5 | MEGA ha dato una risposta che non si capisce |
| megasess.go:268 | 0x474528 | MEGA ha risposto:  |
| megasess.go:276 | 0x46ae58 | codice |
| megasess.go:276 | 0x494207 | Questo account ha la verifica in due passaggi: scrivi il codice a 6 cifre dell'app di autenticazione. |
| megasess.go:278 | 0x4708be | codice-errato |
| megasess.go:278 | 0x48f711 | Il codice non è giusto o è scaduto: aspetta il prossimo e riscrivilo. |
| megasess.go:280 | 0x46f23b | credenziali |
| megasess.go:280 | 0x47dd2b | Email o password non corrette. |
| megasess.go:282 | 0x46a25c | altro |
| megasess.go:282 | 0x49111c | L'account non è ancora confermato: apri il link che MEGA ha mandato per email. |
| megasess.go:284 | 0x46a25c | altro |
| megasess.go:284 | 0x4925ab | MEGA ha bloccato questo account. Entra da mega.nz con un browser per vedere il motivo. |
| megasess.go:286 | 0x46ae5e | attesa |
| megasess.go:286 | 0x48ffcb | Troppi tentativi di accesso: MEGA chiede di aspettare. Riprova tra un'ora. |
| megasess.go:290 | 0x46dbca | annullato |
| megasess.go:290 | 0x47453a | Accesso annullato. |
| megasess.go:292 | 0x47f2a9 | Non riesco a collegarmi a MEGA:  |
| megasess.go:294 | 0x49439f |  Questo PC usa una configurazione automatica del proxy che Vega non sa leggere: prova da un'altra rete. |
| megasess.go:296 | 0x469b95 | rete |
| megasess.go:298 | 0x469b95 | rete |
| megasess.go:298 | 0x48db79 | MEGA non risponde in questo momento. Riprova tra qualche minuto. |
| megasess.go:300 | 0x46a25c | altro |
| megasess.go:300 | 0x47b8aa | L'accesso non è riuscito:  |
| model.go:313 | 0x472bb5 | file riscaricato |
| model.go:315 | 0x472bc5 | file riscaricati |

### Appendice H. Programmi portatili (scheda Programmi)

48 testi. Colonne: riga del sorgente (dalla pclntab), offset del testo in Vega.exe, testo esatto (↵ = a capo).

| riga | offset | testo |
|---|---|---|
| apps.go:285 | 0x46bd84 | details |
| apps.go:286 | 0x46a284 | appid |
| apps.go:287 | 0x469bc1 | name |
| apps.go:290 | 0x46f1ac | description |
| apps.go:291 | 0x46bd8b | version |
| apps.go:292 | 0x47131a | displayversion |
| apps.go:294 | 0x471328 | packageversion |
| apps.go:296 | 0x46a289 | false |
| apps.go:296 | 0x46bd92 | license |
| apps.go:296 | 0x470815 | commercialuse |
| apps.go:299 | 0x46a28e | start |
| apps.go:299 | 0x46bd99 | control |
| apps.go:307 | 0x471336 | appicon_75.png |
| apps.go:307 | 0x471344 | appicon_32.png |
| apps.go:307 | 0x471352 | appicon_16.png |
| apps.go:307 | 0x471f06 | appicon_128.png |
| apps.go:334 | 0x46cedd | portable |
| apps.go:334 | 0x473925 |  portable edition |
| apps.go:334 | 0x4744bc | , portable edition |
| apps.go:415 | 0x49682a | Vega è stato aperto dal disco del PC e non vedo una penna collegata. I programmi portatili stanno sulla penna: collegala, oppure copia lì Vega.exe e aprilo da lì. |
| apps.go:430 | 0x472b25 | PortableApps.com |
| apps.go:434 | 0x46bd8b | version |
| apps.go:434 | 0x47131a | displayversion |
| apps.go:443 | 0x46f1c2 | CommonFiles |
| apps.go:623 | 0x493d5f | Installatore in formato PortableApps: aprilo per installare o aggiornare il programma sulla penna. |
| apps.go:679 | 0x47dc59 | Non lo trovo più sulla penna. |
| apps.go:683 | 0x471f15 | Nella cartella  |
| apps.go:683 | 0x48ce98 |  manca il programma da avviare: reinstallalo da PortableApps. |
| apps.go:688 | 0x48ea72 | Avvio annullato: alla richiesta di Windows è stato risposto di no. |
| apps.go:691 | 0x482ac9 | Windows non è riuscito ad avviarlo:  |
| apps.go:694 | 0x469bc1 | name |
| apps.go:694 | 0x46a298 | admin |
| apps.go:700 | 0x48b860 | Sulla penna non c'è ancora la Piattaforma PortableApps. |
| apps.go:704 | 0x481ff1 | Windows non è riuscito ad aprirla:  |
| apps.go:720 | 0x47feef | https://portableapps.com/download |
| apps.go:722 | 0x47ceba | https://portableapps.com/apps |
| apps.go:732 | 0x47613c | richiesta non valida |
| apps.go:736 | 0x473936 | . L'indirizzo è  |
| apps.go:736 | 0x47ff10 | Non riesco ad aprire il browser:  |
| apps.go:739 | 0x469897 | url |
| apps.go:747 | 0x475238 | Non trovo la penna. |
| apps.go:753 | 0x47f249 | Non riesco a creare la cartella  |
| apps.go:760 | 0x481ff1 | Windows non è riuscito ad aprirla:  |
| apps.go:763 | 0x469bc9 | made |
| apps.go:763 | 0x46ae16 | target |
| apps.go:782 | 0x46db43 | image/png |
| catalog.go:313 | 0x46db3a |  Portable |
| catalog.go:324 | 0x47951c | https://portableapps.com |

_Totale testi nelle appendici A-H: 787._

### Appendice I. Gli altri elenchi completi

| File | Contenuto |
|---|---|
| `strumenti/app_stringhe.tsv` | tutti i letterali di `app.js`, con la riga |
| `ui/rapporto_frammenti.tsv` | i 123 frammenti HTML del rapporto `Rapporto_SalvaDati.html`, in ordine, con riga e offset |
| `strumenti/strutture_api.txt` | le struct delle API con tipi Go ed etichette JSON |
| `strumenti/errori_api.tsv` | le 190 risposte di errore delle API, con codice HTTP, funzione e riga |
| `strumenti/testi_main.tsv` | i 2292 testi usati dal codice del pacchetto `main` |
