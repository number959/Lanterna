# Un solo disegno per Polaris: anteprima e sorgenti

Stato: **da approvare**. Non è codice di Polaris: sono disegni che si toccano, con dati finti. La pagina pronta è
https://claude.ai/artifact/GFh1VWGUF8XkdTGRZr3Hof.

Il 22/12/2026 Giovanni ha scritto delle 32 idee e delle scene del Wi-Fi: «vanno bene, ma sono tutte un po' dispersive,
dovrebbero seguire un design stile layout unico, quindi Ok le proposte ma cerca di renderle sensate». Prima aveva scartato
la scena a cono («Non mi piace questa scena a cono»), che resta nel commit eb76868.

## La regola

Ogni pagina è la stessa pila di **quattro lastre di luce**. In cima c'è da dove si parte (Internet, il router, il PC
vecchio), in fondo dove si deve arrivare. **La luce scende e si ferma dove c'è il guasto.**

- Una lastra è una domanda, con una riga di testo accanto.
- Il giudizio si legge dalla forma, non solo dal colore: lastra dritta bene, piegata sotto un peso no. Più il peso è grande,
  più è grave. Lo stesso segno, visto di taglio, sta nel menu, nelle righe e nella striscia del tempo.
- Un gesto solo: si tocca una lastra e quella gira verso di te, con il suo numero scritto in luce; le altre tre aspettano
  sotto, nel loro ordine. Dalla Panoramica il tocco porta dentro la pagina.
- Un passaggio solo: una lama di luce scende e riscrive lastre e parole. È anche quello che si vede quando si rimisura.
- Sempre nello stesso posto: menu, frase, quattro righe, comandi della pagina, tempo.
- Le 32 idee sono diventate quello che sta disegnato sulle lastre: la tabella `IDEE` in `testi.mjs` dice dove è finita
  ognuna. Delle sette scene del Wi-Fi ne restano quattro: strati (è la pila), città, autostrada e numero. Fuori elica,
  occhio e portale: erano mondi a sé.

## File

| File | Contenuto |
|---|---|
| `testi.mjs` | Le dodici pagine: lastre, testi, comandi, guasti nel tempo. E dove sono finite le 32 idee |
| `pagina.js`, `stile.css` | Stato, parole, righe, tempo, menu, tastiera |
| `pila.js` | La pila: camera, piega, peso, luce che scende, lama, apertura di una lastra |
| `disegni.js` | Quello che sta disegnato su ogni lastra |
| `luce.js`, `lib.js` | Il motore dei puntini di luce (WebGL 2) e gli attrezzi |
| `vivo.js`, `simula.mjs`, `valori.mjs` | Il Wi-Fi in diretta: sei situazioni finte, giudizi, frase |
| `monta.mjs` | `node monta.mjs <cartella>`: scrive la pagina e la copia per le prove |
| `prova.js`, `foto.js` | Collaudo e fotografie in Chromium (Playwright) |
| `prova-frase.mjs` | `node prova-frase.mjs`: le regole della frase del Wi-Fi, su casi scelti e 40.000 a caso |

## Provato e no

In Chromium, da 360×640 a 1920×1000: testi mai uno sull'altro, tutte le lastre che si aprono, tastiera, movimento ridotto,
pagina senza WebGL, piano d'azione fino in fondo. Non provato: telefono vero, WebView2, suono. Non disegnato: tema chiaro.
