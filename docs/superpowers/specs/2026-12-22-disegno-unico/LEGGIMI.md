# Un solo disegno per Polaris: anteprima e sorgenti

Stato: disegno **approvato** da Giovanni il 22/12/2026 («Ok, per i suoni ispirati a Interstellar/ starfield»); i suoni sono da
ascoltare. Non è codice di Polaris: sono disegni che si toccano, con dati finti. La pagina pronta è
https://claude.ai/artifact/GFh1VWGUF8XkdTGRZr3Hof.

Come ci si è arrivati, il 22/12/2026, con le parole di Giovanni:

- La scena a cono del Wi-Fi: «Non mi piace questa scena a cono». Resta nel commit eb76868.
- Le 32 idee: «vanno bene, ma sono tutte un po' dispersive, dovrebbero seguire un design stile layout unico».
- Il primo disegno unico, una pila di quattro lastre di luce: «Un altro design che ricorda una stella? O una costellazione».
  Le lastre restano nel commit 24caa56.

## La regola

**La stella STARNET resta ferma, come la Polare, e ogni pagina è una costellazione che le gira attorno.**

- La Panoramica è la stella del marchio: quattro punte, quattro risposte (Internet, router, rete di casa, computer). È anche
  l'ultima immagine dell'apertura, che quindi non finisce: diventa l'interfaccia.
- Le altre undici pagine hanno ognuna la sua figura: portatile, antenna, casa, globo, scudo, armadio, spunta, battito, libro,
  palazzo, ponte. Le stesse figure sono i segni del menu. In ogni figura ci sono quattro stelle grandi: le quattro righe
  della pagina.
- Il giudizio si legge dalla forma, non solo dal colore: una stella sana ha quattro punte sottili; una malata si gonfia,
  ribolle, perde le punte e strappa i suoi fili. Più è grave, più è grossa. Lo stesso segno sta nelle righe, nel menu e nella
  striscia del tempo.
- Un gesto solo: si tocca una stella e ci si vola dentro. La sua luce diventa il numero, sotto c'è il disegno vivo di quello
  che misura, e le altre tre si mettono in fila in basso. Dalla Panoramica il tocco su una punta la apre nella sua
  costellazione.
- La stella polare è in ogni pagina, sempre nello stesso posto: toccarla riporta alla Panoramica.
- Un passaggio solo: il cielo gira attorno alla polare e le stelle lasciano la scia. Quando si rimisura, un raggio della polare
  fa il giro e riscrive la pagina.
- Sempre nello stesso posto: menu, frase, quattro righe, comandi della pagina, tempo.
- Le 32 idee sono dentro le stelle: la tabella `IDEE` in `testi.mjs` dice dove è finita ognuna.

## I suoni

Vengono da «Artemis» di Scott Buckley (CC BY 4.0), scelta da Giovanni tra trenta musiche: le sei note che ripete per tutto il brano, la sua eco, i
suoi accordi. Sono i file veri di Polaris (`core/src/ui/audio/`, scritti da `scripts/musica/genera.py`) e il codice vero che li suona (`suoni.ts`,
`apertura/colonna.ts`, `apertura/musica.ts`).

- L'apertura è il film di Polaris, a tempo di musica. Qui non finisce con il marchio che va in un angolo: la rete diventa la stella
  STARNET, la stella scende al suo posto nella Panoramica e da lì in poi è l'interfaccia. L'analisi finta dura quattro giri della stella.
- Le quattro stelle di ogni pagina sono La, Re, Fa diesis e La, l'accordo di «Artemis». Quella che sta male è stonata: il guasto si sente.
- Volare in una stella, tornare indietro, girare pagina, rifare l'analisi, riparare, trascinare il tempo: ogni gesto ha il suo suono.
- «Suoni» nel menu li spegne tutti; «Rivedi l'apertura» fa ripartire il film.

## File

| File | Contenuto |
|---|---|
| `testi.mjs` | Le dodici pagine: stelle, testi, comandi, guasti nel tempo. E dove sono finite le 32 idee |
| `figure.mjs` | Le dodici costellazioni e la loro versione piccola per il menu |
| `pagina.js`, `stile.css` | Stato, parole, righe, tempo, menu, tastiera |
| `cielo.js` | La scena: stella polare, costellazioni, salute delle stelle, volo dentro una stella, cielo che gira, raggio |
| `disegni.js` | Quello che c'è dentro ogni stella |
| `apertura.js` | Il film di Polaris che finisce nella stella della pagina |
| `senza-react.js` | Toglie React dai suoni di Polaris, che la pagina non usa |
| `luce.js`, `lib.js` | Il motore dei puntini di luce (WebGL 2) e gli attrezzi |
| `vivo.js`, `simula.mjs`, `valori.mjs` | Il Wi-Fi in diretta: sei situazioni finte, giudizi, frase |
| `monta.mjs` | `node monta.mjs <cartella>`: scrive la pagina e la copia per le prove |
| `prova.js`, `foto.js` | Collaudo e fotografie in Chromium (Playwright) |
| `prova-frase.mjs` | `node prova-frase.mjs`: le regole della frase del Wi-Fi, su casi scelti e 40.000 a caso |

## Provato e no

In Chromium, da 360×640 a 1920×1000, tutte le pagine e tutte le stelle: nomi mai uno sull'altro né sul testo, righe mai sui
comandi, tocchi sulle stelle e sui nomi, stella polare, tastiera, movimento ridotto, pagina senza WebGL, piano d'azione fino in
fondo, apertura vista fino in fondo, saltata e rivista. I suoni sono misurati, non ascoltati. Un millisecondo di conti a fotogramma, circa 5.000 puntini in movimento. Non provato: telefono vero, WebView2, fluidità
su una scheda grafica vera. Non disegnato: tema chiaro, e le tabelle e gli elenchi che le pagine hanno oggi (l'idea: stanno
nelle parole della stella a cui appartengono).
