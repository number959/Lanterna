# Anteprima di «Wi-Fi in diretta»: sorgenti

È il disegno del progetto `../2026-12-22-wifi-in-diretta-design.md`, con dati finti. Non è codice di Polaris: serve a chi
costruisce per ritrovare aspetto, movimenti e testi. La pagina pronta è https://claude.ai/artifact/GFh1VWGUF8XkdTGRZr3Hof.

| File | Contenuto |
|---|---|
| `valori.mjs` | Dai numeri ai giudizi, alle quattro risposte e alla frase. Funzioni pure |
| `simula.mjs` | Sei situazioni finte, una lettura al secondo |
| `prova.mjs` | `node prova.mjs`: controlla le regole della frase (progetto, §6.3) su casi scelti e 40.000 a caso, e stampa ogni frase. Con `tutto` anche le sei situazioni |
| `scena.js` | Le due viste fatte di puntini di luce |
| `luce.js`, `lib.js` | Il motore grafico (WebGL 2) e gli attrezzi comuni, gli stessi delle 32 idee per l'interfaccia |
| `pagina.js`, `stile.css`, `note.html` | Pagina, scale, scia, telecomando della prova |
| `monta.mjs` | `node monta.mjs pagina.html`: mette tutto in un file solo |
