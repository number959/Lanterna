// Mette insieme la pagina: `node monta.mjs [file]` (serve `npm ci` in core/, per esbuild).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const qui = new URL('.', import.meta.url).pathname;
const js = execFileSync(qui + '../../../../core/node_modules/.bin/esbuild', [qui + 'pagina.js', '--bundle', '--minify', '--format=iife', '--target=es2020', '--charset=utf8'], { maxBuffer: 1e8 }).toString();
const html = `<title>Wi-Fi in diretta</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="claude:search" content="Anteprima della pagina Wi-Fi in diretta di STARNET Polaris, con dati finti. Una scena di puntini di luce mostra il collegamento tra access point e PC e una frase spiega che cosa sta succedendo adesso, perché e che cosa fare. Si provano sei situazioni, si collega un sensore finto, si apre ogni valore per leggerne la scala e si torna indietro di due minuti.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&family=Saira:wght@250..600&display=swap">
<style>
${readFileSync(qui + 'stile.css', 'utf8')}</style>
<div class="palco">
<canvas class="scena" role="img" aria-label="Il collegamento tra l’access point e questo PC, disegnato con i valori di adesso"></canvas>
<div class="viste" role="group" aria-label="Che cosa guardare"><button type="button" value="collegamento" aria-pressed="true">Collegamento</button><button type="button" value="canali" aria-pressed="false">Canali</button></div>
<div class="tempo"><p aria-hidden="true"><span>ultimi 2 minuti, trascina</span><span>adesso</span></p><button type="button" class="quando" hidden><span></span><b>torna in diretta</b></button><canvas class="scia" role="slider" tabindex="0" aria-label="Il segnale negli ultimi due minuti: trascina per tornare indietro" aria-valuemin="0" aria-valuemax="1" aria-valuenow="1"></canvas></div>
</div>
<main>
<section class="adesso">
<h1>Wi-Fi in diretta</h1>
<p class="frase"></p>
<p class="perche"></p>
<p class="fare"></p>
<p class="annuncia" role="status"></p>
</section>
<section class="voci" aria-label="I valori"></section>
${readFileSync(qui + 'note.html', 'utf8')}</main>
<section class="prova" aria-label="Telecomando dell’anteprima">
<p>Anteprima con dati finti: scegli che cosa succede</p>
<div><button type="button" class="sensore" role="switch" aria-checked="false"><i aria-hidden="true"></i>Sensore</button>
<div class="situazioni" role="group" aria-label="Situazioni"></div></div>
</section>
<script>
${js.replace(/<\/script/g, '<\\/script')}</script>
`;
const fuori = process.argv[2] ?? qui + 'wifi-in-diretta.html';
writeFileSync(fuori, html);
console.log(fuori, Math.round(html.length / 1024) + ' KB');
