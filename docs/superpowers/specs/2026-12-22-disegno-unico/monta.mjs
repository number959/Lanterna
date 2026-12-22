// Mette insieme la pagina: `node monta.mjs <cartella> [brano]` ci scrive polaris-unico.html e anteprima.html, la copia per le prove.
// Con un brano (un file audio di 34,5 secondi con la stella a 15,41) il film suona quello, senza la colonna sonora di Polaris.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const qui = new URL('.', import.meta.url).pathname, dove = `${process.argv[2]}/`, core = new URL('../../../../core/', import.meta.url).pathname;
// La colonna sonora sta dentro la pagina, in MP3: i telefoni più vecchi non aprono gli Ogg di Polaris.
const brano = process.argv[3];
const mp3 = (n) => execFileSync('ffmpeg', ['-v', 'error', '-i', n === 'brano' ? brano : `${core}src/ui/audio/${n}.ogg`, '-c:a', 'libmp3lame', '-b:a', '160k', '-f', 'mp3', '-'], { maxBuffer: 1e8 }).toString('base64');
const nastri = {
  name: 'nastri',
  setup(b) {
    b.onResolve({ filter: /audio\/file$/ }, () => ({ path: 'nastri', namespace: 'pagina' }));
    if (brano) b.onResolve({ filter: /apertura\/musica$/ }, () => ({ path: qui + 'brano.js' }));
    b.onLoad({ filter: /./, namespace: 'pagina' }, () => ({
      contents: `const FILE = ${JSON.stringify(Object.fromEntries((brano ? ['brano', 'suoni'] : ['inizio', 'attesa', 'piena', 'finale', 'suoni']).map((n) => [n, mp3(n)])))}, pronti = {};
export const carica = async (ctx, n) => FILE[n] && (pronti[n] ??= ctx.decodeAudioData(Uint8Array.from(atob(FILE[n]), (c) => c.charCodeAt(0)).buffer));`,
    }));
  },
};
const { build } = createRequire(core)('esbuild');
const js = (await build({ entryPoints: [qui + 'pagina.js'], bundle: true, minify: true, alias: { react: qui + 'senza-react.js' }, format: 'iife', target: 'es2020', charset: 'utf8', write: false, plugins: [nastri] })).outputFiles[0].text;
const riga = (i) => `<section class="riga" data-i="${i}">
<button type="button" class="capo" aria-expanded="false"><i class="segno"></i><span class="nome"></span><span class="detto"><b></b><small></small></span></button>
<button type="button" class="tasto fatto" hidden>Fatto</button>
<div class="dentro" hidden></div>
</section>`;
const html = `<title>Polaris, un solo disegno</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="claude:search" content="Anteprima dell’interfaccia di STARNET Polaris con un disegno unico: la stella STARNET resta ferma come la stella polare e ogni pagina è una costellazione di quattro stelle che le gira attorno. Dove c’è un guasto la stella si gonfia e i fili si strappano. Si tocca una stella per volarci dentro e vedere i valori in diretta, con dati finti. Dentro ci sono le 32 idee e il Wi-Fi in diretta. Si apre con un film dal logo alla stella, con la sua musica, e ogni gesto ha il suo suono.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&family=Saira:wght@250..800&display=swap">
<style>
${readFileSync(qui + 'stile.css', 'utf8')}</style>
<svg width="0" height="0" aria-hidden="true" style="position:absolute"><filter id="rossa" color-interpolation-filters="sRGB"><feColorMatrix values=".53 .53 .28 0 0  .05 .05 .02 0 0  .01 .02 .01 0 0  0 0 0 1 0"/></filter></svg>
<div class="app" data-inizio="panoramica">
<nav class="menu" id="menu" aria-label="Pagine di Polaris">
<div class="voci"></div>
<div class="leve">
<button type="button" class="leva suoni" role="switch" aria-checked="true"><i aria-hidden="true"></i>Suoni</button>
<button type="button" class="leva rossa" role="switch" aria-checked="false"><i aria-hidden="true"></i>Luce rossa</button>
<button type="button" class="tasto rivedi" hidden>Rivedi l’apertura</button>
</div>
</nav>
<div class="palco">
<canvas class="scena" role="img" aria-label="Una costellazione con quattro stelle, una per risposta. Le stesse cose sono scritte accanto."></canvas>
<p class="aiuto">Tocca una stella</p>
<button type="button" class="indietro"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M11 4 6 9l5 5"/></svg><span></span></button>
<div class="tempo">
<button type="button" class="quando" aria-label="Torna ad adesso" disabled><b>adesso</b></button>
<canvas role="slider" tabindex="0" aria-label="Il tempo: trascina per tornare indietro" aria-valuemin="0" aria-valuemax="60" aria-valuenow="60"></canvas>
</div>
</div>
<main>
<header class="testa">
<h1></h1>
<div class="chi" role="group" aria-label="Per chi è scritto"><button type="button" value="cliente" aria-pressed="false">Cliente</button><button type="button" value="tecnico" aria-pressed="true">Tecnico</button></div>
</header>
<section class="adesso">
<p class="frase"></p>
<p class="perche"></p>
<p class="misura"></p>
<p class="fare"></p>
<button type="button" class="tasto al-piano" hidden>Apri il piano d’azione</button>
<p class="annuncia" role="status"></p>
</section>
<section class="righe" aria-label="Le quattro stelle">
${[0, 1, 2, 3].map(riga).join('\n')}
</section>
<div class="comandi"><div class="lista"></div><button type="button" class="leva ascolta" role="switch" aria-checked="false"><i aria-hidden="true"></i>Ascolta le risposte</button><p class="esito" role="status"></p></div>
<section class="prova">
<div class="solo-wifi">
<button type="button" class="leva sensore" role="switch" aria-checked="false"><i aria-hidden="true"></i>Sensore collegato</button>
<p>Anteprima: scegli che cosa succede</p>
<div class="situazioni" role="group" aria-label="Situazioni"></div>
</div>
</section>
</main>
<button type="button" class="barra" aria-expanded="false" aria-controls="menu"><span class="linee" aria-hidden="true"></span><span class="dove"><span class="voce">Apri il menu. Pagina: </span><b></b><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 11.5 9 6.5l5 5"/></svg></span></button>
</div>
<div class="apertura" hidden>
<canvas aria-hidden="true"></canvas><canvas aria-hidden="true"></canvas>
<p class="detto" role="status"></p>
<button type="button" class="via">Apri</button>
<button type="button" class="fuori">Salta</button>
</div>
<section class="idee">
<h2>Dove sono finite le 32 idee</h2>
<p>Tocca un’idea: ti porta nel punto della pagina dove si trova adesso.</p>
<ol></ol>
<p>Musica e suoni sono scritti per Polaris. Le voci del coro vengono da <a href="https://zenodo.org/records/1193957">VocalSet</a> di Wilkins, Seetharaman, Wahl e Pardo (<a href="https://creativecommons.org/licenses/by/4.0/deed.it">CC BY 4.0</a>), tagliate, accordate e mescolate; archi, ottoni e metalli dalle <a href="https://theremin.music.uiowa.edu/MIS.html">registrazioni dell’Università dell’Iowa</a>.</p>
</section>
<script>
${js.replace(/<\/script/g, '<\\/script')}</script>
`;
writeFileSync(dove + 'polaris-unico.html', html);
const carattere = (nome, file) => `@font-face{font-family:${nome};font-weight:100 900;src:url(${core}node_modules/@fontsource-variable/${file})}`;
writeFileSync(dove + 'anteprima.html', `<!doctype html><html lang="it"><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>${carattere('Inter', 'inter/files/inter-latin-wght-normal.woff2')}${carattere('Saira', 'saira/files/saira-latin-standard-normal.woff2')}[hidden]{display:none!important}</style></head><body>${html.replace(/<link[^>]*>\n/g, '')}</body></html>`);
console.log(Math.round(html.length / 1024) + ' KB');
