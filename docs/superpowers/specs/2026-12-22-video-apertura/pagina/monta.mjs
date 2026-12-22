import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { conGas } from '../luce-gas.mjs';
const qui = new URL('.', import.meta.url).pathname, core = new URL('../../../../../core/', import.meta.url).pathname, dove = qui + 'uscita/';
const { build } = createRequire(core)('esbuild');
const js = (await build({ entryPoints: [qui + 'pagina.ts'], bundle: true, minify: true, format: 'iife', target: 'es2020', charset: 'utf8', write: false, plugins: [conGas] })).outputFiles[0].text;
const elenco = JSON.parse(readFileSync(qui + 'elenco.json', 'utf8')), STELLA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0C12.6 8 16 11.4 24 12 16 12.6 12.6 16 12 24 11.4 16 8 12.6 0 12 8 11.4 11.4 8 12 0Z"/></svg>';
let n = 0;
const gruppi = elenco.map((g) => `<h2>${g.nome}</h2>
<p>${g.dice}</p>
<ol start="${n + 1}">${g.film.map((f) => { n++; return `
<li class="video" data-n="${n}"><button type="button" class="guarda"><img src="foto/${String(n).padStart(2, '0')}.webp" width="540" height="720" alt=""${n > 4 ? ' loading="lazy"' : ''}><b><span class="num">${n}</span>${f.nome}</b><small>${f.dice}</small></button><button type="button" class="segna" aria-pressed="false" aria-label="Segna il ${n}, ${f.nome}">${STELLA}</button></li>`; }).join('')}
</ol>`).join('\n');
const html = `<title>Trenta video per Polaris</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="claude:search" content="Trenta video tra cui scegliere quello di apertura di STARNET Polaris. Un elenco di fotografie numerate in tre gruppi: nascita della stella, viaggio tra le stelle, il marchio si apre. Si tocca una fotografia e il video parte a tutto schermo con la musica; alla fine resta la stella. Si segnano i preferiti. Fondo blu notte, puntini di luce, nebulose, galassie, costellazioni.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&family=Saira:wght@250..800&display=swap">
<style>
${readFileSync(qui + 'stile.css', 'utf8')}</style>
<header>
<h1>Trenta video per Polaris</h1>
<p>Tocca un video: parte a tutto schermo con Artemis e finisce nella stella. Dura 23 secondi. La stellina segna quelli che ti piacciono. Poi scrivimi in chat il numero.</p>
<p class="senza" role="status" hidden>Su questo dispositivo i video non partono: qui vedi solo le fotografie.</p>
</header>
<div class="segnati" hidden></div>
<main>
${gruppi}
</main>
<footer>
<p>Musica: «Artemis» by <a href="https://www.scottbuckley.com.au">Scott Buckley</a>, released under <a href="https://creativecommons.org/licenses/by/4.0/deed.it">CC BY 4.0</a>, www.scottbuckley.com.au. Qui è tagliata sulla durata del video. Le scene sono disegnate in diretta, granello per granello: con gli stessi si compone la stella STARNET.</p>
</footer>
<div class="sala" role="dialog" aria-modal="true" aria-label="Video" hidden><canvas aria-hidden="true"></canvas>
<div class="titolo"><p><b></b><span role="status"></span></p><button type="button" class="tasto fuori">Chiudi</button></div>
<div class="tasti"><button type="button" class="tasto ancora">Rivedi</button><button type="button" class="tasto voto" aria-pressed="false">${STELLA}Mi piace</button><button type="button" class="tasto dopo">Prossimo</button></div>
</div>
<script>
${js.replace(/<\/script/g, '<\\/script')}</script>
`;
writeFileSync(dove + 'video.html', html);
const carattere = (nome, file) => `@font-face{font-family:${nome};font-weight:100 900;src:url(/caratteri/${file})}`;
writeFileSync(qui + 'prova.html', `<!doctype html><html lang="it"><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>${carattere('Inter', 'inter/files/inter-latin-wght-normal.woff2')}${carattere('Saira', 'saira/files/saira-latin-standard-normal.woff2')}[hidden]{display:none!important}img{max-width:100%}</style></head><body>${html.replace(/<link[^>]*>\n/g, '')}</body></html>`);
console.log(n + ' video, ' + Math.round(html.length / 1024) + ' KB');
