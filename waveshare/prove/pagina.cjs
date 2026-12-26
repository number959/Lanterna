// Prova la pagina di prova in Chromium: telefono (dentro una cornice chiusa, come dove verrà mostrata), 400, 700 e 1920 punti, PC, dito, mouse,
// tastiera, suono, meno movimento, prestazioni.
// Uso: waveshare/pagina/monta.sh && NODE_PATH=$(npm root -g) node waveshare/prove/pagina.cjs [cartella delle foto]
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const MONTATA = path.join(__dirname, '../../build/waveshare-pagina'), FOTO = process.argv[2] || path.join(MONTATA, 'foto');
const PAGINA = fs.readFileSync(path.join(MONTATA, 'prova-waveshare.html'), 'utf8');
const CORNICE = '<!DOCTYPE html><meta name="viewport" content="width=device-width"><style>body{margin:0}iframe{display:block;width:100vw;height:100vh;border:0}</style><iframe sandbox="allow-scripts" src="/pagina"></iframe>';
const CHIUSA = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'";
const TELEFONO = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, PC = { viewport: { width: 1280, height: 900 } };
const attendi = (ms) => new Promise((f) => setTimeout(f, ms));

let fatte = 0, male = 0;
const vero = (cosa, si, visto = '') => { fatte++; if (!si) male++; console.log(`${si ? 'ok' : 'NO'}  ${cosa}${visto === '' ? '' : `  [${visto}]`}`); };

/** Dentro la pagina: conta le immagini, segna i movimenti del dito, ascolta i campioni. */
const SPIA = () => {
  const spia = (window.spia = { immagini: 0, dita: [], audio: [], forte: 0 });
  const metti = CanvasRenderingContext2D.prototype.putImageData, monta = WebAssembly.instantiate, Audio = window.AudioContext;
  CanvasRenderingContext2D.prototype.putImageData = function (...a) { spia.immagini++; return metti.apply(this, a); };
  WebAssembly.instantiate = async (...a) => {
    const veri = (await monta(...a)).instance.exports, c = { ...veri };
    c.dito = (...v) => { spia.dita.push(v); veri.dito(...v); };
    c.suono = () => { const p = veri.suono(); for (const v of new Int16Array(veri.memory.buffer, p, 1024)) spia.forte = Math.max(spia.forte, Math.abs(v)); return p; };
    spia.c = c;
    return { instance: { exports: c } };
  };
  window.AudioContext = class extends Audio { constructor(o) { super(o); spia.audio.push(this); } };
};

/** Apre la pagina con la rete chiusa. Restituisce la pagina, il suo documento e i guai raccolti. */
async function apri(b, opzioni, cornice = false) {
  const cx = await b.newContext(opzioni), p = await cx.newPage(), guai = [];
  p.on('console', (m) => { if (!m.text().startsWith('The ScriptProcessorNode is deprecated')) guai.push(`console: ${m.text()}`); });
  p.on('pageerror', (e) => guai.push(`errore: ${e.message}`));
  p.on('request', (r) => { if (!r.isNavigationRequest()) guai.push(`richiesta: ${r.url()}`); });
  await p.addInitScript(SPIA);
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', ...(r.request().url().endsWith('/pagina') ? { body: PAGINA, headers: { 'content-security-policy': CHIUSA } } : { body: CORNICE }) }));
  await p.goto(`https://prova.test/${cornice ? '' : 'pagina'}`);
  const d = cornice ? p.frames()[1] : p.mainFrame();
  // Spenta: lo schermo è nero, non si disegna e non si sente niente. Si accende con un tocco vero, dovunque sullo schermo.
  await d.locator('#accendi').waitFor();
  const spenta = await d.evaluate(() => ({ immagini: spia.immagini, audio: spia.audio.length }));
  if (!spenta.immagini && !spenta.audio) await d.locator('#accendi')[opzioni.hasTouch ? 'tap' : 'click']({ position: { x: 40, y: 60 } });
  else guai.push(`da spenta: ${JSON.stringify(spenta)}`);
  await d.waitForFunction(() => window.spia?.immagini > 2);
  await attendi(400); // appena accesa non sente il dito per tre decimi di secondo
  return { p, d, guai, chiudi: async (nome) => { vero(`${nome}: niente in console, nessuna richiesta di rete`, !guai.length, guai.join(' | ')); await cx.close(); } };
}
const alSecondo = (d, ms = 3000) => d.evaluate(async (ms) => { const n = spia.immagini, t = performance.now(); await new Promise((f) => setTimeout(f, ms)); return (spia.immagini - n) * 1000 / (performance.now() - t); }, ms);
const dita = (d) => d.evaluate(() => spia.dita.splice(0));
/** Quello che farebbe una persona: salta l'apertura, dà il permesso, sceglie la prima rete, apre la stella Segnale. Ogni volta x, y e quanto si aspetta. */
const STRADA = [[160, 300, 800], [160, 440, 6000], [160, 140, 1500], [160, 78, 1000]], ASCOLTA = [278, 460];
const stato = (d) => d.evaluate(() => { const forte = spia.forte; spia.forte = 0; return { suona: !!spia.c.suona(), audio: spia.audio.map((a) => `${a.state} ${a.sampleRate}`).join(), forte }; });
/** Tocca un punto dello schermo della scheda, col dito o con il mouse. */
async function tocca(p, d, dito, x, y, poi) {
  const v = await d.locator('#schermo').boundingBox();
  await p[dito ? 'touchscreen' : 'mouse'][dito ? 'tap' : 'click'](v.x + (x * v.width) / 320, v.y + (y * v.height) / 480);
  await attendi(poi);
}

async function aspetto(d, nome, comandiInVista) {
  const m = await d.evaluate(() => {
    const luce = (c) => { const [r, g, b] = c.match(/\d+/g).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const cielo = luce(getComputedStyle(document.body).backgroundColor), r = document.getElementById('schermo').getBoundingClientRect(), scritte = [...document.querySelectorAll('button:not([hidden]), p')];
    return {
      schermo: [r.left, r.top, r.right, r.bottom, r.width / r.height], finestra: [innerWidth, innerHeight], largo: document.documentElement.scrollWidth,
      bersagli: [...document.querySelectorAll('button:not([hidden])')].map((b) => b.getBoundingClientRect()).map((q) => [Math.min(q.width, q.height), q.bottom]),
      caratteri: scritte.map((e) => parseFloat(getComputedStyle(e).fontSize)), contrasti: scritte.map((e) => (luce(getComputedStyle(e).color) + 0.05) / (cielo + 0.05)),
    };
  });
  const [x0, y0, x1, y1, forma] = m.schermo, [l, a] = m.finestra;
  vero(`${nome}: lo schermo è intero e in proporzione`, x0 >= 0 && y0 >= 0 && x1 <= l && y1 <= a && Math.abs(forma - 2 / 3) < 0.002, `${Math.round(x1 - x0)}x${Math.round(y1 - y0)} in ${l}x${a}`);
  vero(`${nome}: la pagina non esce di lato`, m.largo <= l, m.largo);
  vero(`${nome}: bersagli di 44 punti`, m.bersagli.every(([q]) => q >= 44));
  if (comandiInVista) vero(`${nome}: tutti i comandi si vedono insieme allo schermo`, m.bersagli.every(([, giu]) => giu <= a), Math.max(...m.bersagli.map(([, giu]) => Math.round(giu))));
  vero(`${nome}: comandi da 16, nota da 14, contrasto almeno 4,5`, m.caratteri.every((c, i) => c >= (i < m.bersagli.length ? 16 : 14)) && m.contrasti.every((c) => c >= 4.5), Math.min(...m.contrasti).toFixed(1));
}

async function telefono(b) {
  const { p, d, chiudi } = await apri(b, TELEFONO, true), vetro = await d.locator('#schermo').boundingBox(), cdp = await p.context().newCDPSession(p);
  const sul = (x, y) => ({ x: vetro.x + (x * vetro.width) / 320, y: vetro.y + (y * vetro.height) / 480 }), tocco = (type, ...q) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: q });
  await aspetto(d, 'telefono', true);
  await p.screenshot({ path: `${FOTO}/telefono-1-aperta.png` });
  const n = await alSecondo(d);
  vero('telefono: 20 immagini al secondo', Math.abs(n - 20) < 1.5, n.toFixed(1));

  await tocca(p, d, true, 160, 430, 120);
  const t = await dita(d);
  vero('tocco: giù e su, nel punto giusto', t.length === 2 && t[0][0] === true && t[1][0] === false && Math.abs(t[0][1] - 160) <= 1 && Math.abs(t[0][2] - 430) <= 1, JSON.stringify(t));

  await tocco('touchStart', sul(160, 300));
  for (let i = 1; i <= 20; i++) { await tocco('touchMove', sul(160 + i * 3, 300 - i * 10)); await attendi(16); }
  await tocco('touchEnd');
  const s = await dita(d), fine = s[s.length - 1];
  vero('trascinare: il dito arriva dove deve', s.length > 8 && s[0][0] && !fine[0] && Math.abs(fine[1] - 220) <= 2 && Math.abs(fine[2] - 100) <= 2, `${s.length} letture, fine ${JSON.stringify(fine)}`);
  await tocco('touchStart', sul(300, 240));
  for (let i = 1; i <= 10; i++) { await tocco('touchMove', { x: sul(300, 0).x + i * 20, y: sul(0, 240).y }); await attendi(16); }
  await tocco('touchEnd');
  const o = await dita(d);
  vero('trascinare oltre il bordo: resta a 319 e si chiude', o.every((q) => q[1] <= 319) && !o[o.length - 1][0], JSON.stringify(o[o.length - 1]));

  await tocco('touchStart', sul(160, 240));
  await attendi(900);
  await p.screenshot({ path: `${FOTO}/telefono-2-tenuto.png` });
  await tocco('touchEnd');
  const h = await dita(d);
  vero('tenere premuto: un solo giù e un solo su', h.length === 2 && h[0][0] && !h[1][0], JSON.stringify(h));

  await p.setViewportSize({ width: 390, height: 560 });
  await attendi(300);
  const su = async (x, y) => { await tocco('touchStart', { x, y }); for (let i = 1; i <= 10; i++) { await tocco('touchMove', { x, y: y - i * 15 }); await attendi(16); } await tocco('touchEnd'); await attendi(400); const r = await d.evaluate(() => Math.round(scrollY)); return r; };
  vero('la pagina non scorre mentre si tocca lo schermo', (await su(195, 400)) === 0);
  await d.evaluate(() => scrollTo(0, 60));
  vero('la pagina scorre se si tocca fuori', (await su(195, 540)) > 60);
  await chiudi('telefono');
}

async function pc(b) {
  const { p, d, chiudi } = await apri(b, PC), vetro = await d.locator('#schermo').boundingBox();
  await aspetto(d, 'PC', true);
  await p.screenshot({ path: `${FOTO}/pc-1-aperta.png` });
  vero('mouse: acceso lo schermo, il segno della tastiera non si vede', await d.evaluate(() => document.activeElement.id === 'schermo' && document.getElementById('dito').hidden));
  await p.keyboard.press('Shift+Tab'); // prima dello schermo non c'è niente: si esce, e si rientra da tastiera
  await p.keyboard.press('Tab');
  vero('tastiera: Tab porta allo schermo', await d.evaluate(() => document.activeElement.id === 'schermo' && !document.getElementById('dito').hidden));
  for (let i = 0; i < 5; i++) await p.keyboard.press('ArrowDown');
  for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowLeft');
  await p.keyboard.down('Enter');
  await attendi(150);
  await p.screenshot({ path: `${FOTO}/pc-2-tastiera.png` });
  await p.keyboard.press('ArrowRight');
  await p.keyboard.up('Enter');
  const t = await dita(d);
  vero('tastiera: frecce e Invio muovono il dito', JSON.stringify(t) === '[[true,136,280],[true,144,280],[false,144,280]]', JSON.stringify(t));
  const segno = await d.locator('#dito').boundingBox();
  vero('tastiera: il dito si vede dov\'è', Math.abs(segno.x + segno.width / 2 - vetro.x - (144 * vetro.width) / 320) < 1.5 && Math.abs(segno.y + segno.height / 2 - vetro.y - (280 * vetro.height) / 480) < 1.5);
  await p.keyboard.press('Tab');
  vero('tastiera: Tab esce dallo schermo', await d.evaluate(() => document.activeElement.tagName === 'BUTTON' && document.getElementById('dito').hidden));

  for (const [nome, caso] of [['Un disturbo', 'disturbo'], ['Ordini a raffica', 'raffica'], ['La rete sparisce', 'sparita']]) {
    await d.evaluate((caso) => { const f = spia.c[caso]; spia.detto = []; spia.c[caso] = (v) => { spia.detto.push(v); f(v); }; }, caso);
    const c = d.getByRole('button', { name: nome });
    await c.click();
    const acceso = await c.getAttribute('aria-pressed');
    await c.click();
    vero(`comando «${nome}»`, acceso === 'true' && (await c.getAttribute('aria-pressed')) === 'false' && (await d.evaluate(() => JSON.stringify(spia.detto))) === '[true,false]');
  }
  const premuti = () => d.evaluate(() => [...document.querySelectorAll('[data-stanza][aria-pressed=true]')].map((q) => q.dataset.stanza).join());
  await d.locator('[data-stanza="1"]').click();
  const una = await premuti();
  await d.getByRole('button', { name: 'Cammina' }).click();
  vero('stanze: una alla volta, poi si torna a camminare', una === '1' && (await premuti()) === '-1');
  await d.getByRole('button', { name: 'Punti veri' }).click();
  vero('punti veri', (await d.evaluate(() => getComputedStyle(document.getElementById('schermo')).imageRendering)) === 'pixelated');
  await p.screenshot({ path: `${FOTO}/pc-3-punti-veri.png` });
  // I link del credito si aprono in una scheda a parte (qui senza uscire in rete): lo schermo resta dov'era.
  await p.context().route('**/*', (r) => r.abort());
  const aperte = [];
  for (const l of await d.locator('p a').all()) { const nuova = p.waitForEvent('popup', { timeout: 3000 }).catch(() => null); await l.click({ timeout: 3000 }).catch(() => {}); const n = await nuova; aperte.push(!!n); await n?.close(); }
  vero('i link del credito si aprono a parte, lo schermo resta', aperte.join() === 'true,true' && (await d.locator('#schermo').isVisible()), aperte.join());
  await chiudi('PC');
}

/** Da tastiera, dall'inizio: Tab trova «Accendi», Invio accende, e il segno del dito compare sullo schermo. */
async function tastiera(b) {
  const cx = await b.newContext(PC), p = await cx.newPage();
  await p.addInitScript(SPIA);
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGINA, headers: { 'content-security-policy': CHIUSA } }));
  await p.goto('https://prova.test/pagina');
  await p.locator('#accendi').waitFor();
  await p.keyboard.press('Tab');
  const primo = await p.evaluate(() => document.activeElement.id);
  await p.screenshot({ path: `${FOTO}/pc-0-spenta.png` });
  for (let i = 0; i < 6; i++) { await p.keyboard.down('Enter'); await attendi(i ? 40 : 500); } // Invio tenuto si ripete: non deve valere come un dito
  await p.keyboard.up('Enter');
  await attendi(800);
  const s = await stato(p.mainFrame());
  vero('tastiera: Tab e Invio accendono, con la musica', primo === 'accendi' && s.suona && s.audio === 'running 16000' && s.forte > 1000 && (await p.evaluate(() => document.activeElement.id === 'schermo' && !document.getElementById('dito').hidden)), `${primo} ${JSON.stringify(s)}`);
  await cx.close();
}

async function calma(b) {
  const { p, d, chiudi } = await apri(b, { ...PC, reducedMotion: 'reduce' }), vetro = await d.locator('#schermo').boundingBox(), n = await alSecondo(d);
  vero('meno movimento: 4 immagini al secondo', Math.abs(n - 4) < 0.6, n.toFixed(1));
  await p.mouse.move(vetro.x + 50, vetro.y + 50);
  await p.mouse.down();
  const g = await alSecondo(d, 1500);
  await p.mouse.up();
  vero('meno movimento: col dito giù l\'immagine lo segue', g > 15, g.toFixed(1));
  await chiudi('meno movimento');
}

async function suono(b) {
  const { p, d, chiudi } = await apri(b, TELEFONO, true);
  await attendi(3500);
  const musica = await stato(d);
  vero('musica: suona appena si accende, a 16 kHz', musica.suona && musica.audio === 'running 16000' && musica.forte > 9000, JSON.stringify(musica));
  await p.screenshot({ path: `${FOTO}/telefono-0-accesa.png` });
  await attendi(11000); // undici secondi di musica, e due di attesa
  const finita = await stato(d);
  vero('musica: finisce da sola, e l\'altoparlante si spegne', !finita.suona && finita.audio === 'suspended 16000', JSON.stringify(finita));
  // Si riaccende: da capo, con la musica, e i comandi già premuti valgono ancora. Il primo tocco sullo schermo la manda via.
  await d.locator('[data-stanza="1"]').tap();
  await d.getByRole('button', { name: 'Ordini a raffica' }).tap();
  await d.evaluate(() => { spia.detto = []; for (const q of ['stanza', 'raffica']) { const f = spia.c[q]; spia.c[q] = (v) => { spia.detto.push(`${q} ${v}`); f(v); }; } });
  await d.locator('#riaccendi').tap();
  await attendi(2500);
  const ancora = await stato(d);
  const detto = await d.evaluate(() => spia.detto.join());
  vero('riaccendi: la musica riparte, la stanza e il caso scelti restano', ancora.suona && ancora.audio === 'running 16000' && ancora.forte > 5000 && detto === 'stanza 1,raffica true', `${detto} ${JSON.stringify(ancora)}`);
  await tocca(p, d, true, ...STRADA[0]);
  await attendi(400);
  await stato(d);
  await attendi(500);
  const via = await stato(d);
  vero('musica: un tocco sullo schermo la manda via in un secondo', !via.suona && via.forte === 0, JSON.stringify(via));
  await d.getByRole('button', { name: 'Cammina' }).tap();
  await d.getByRole('button', { name: 'Ordini a raffica' }).tap();
  for (const passo of STRADA.slice(1)) await tocca(p, d, true, ...passo);
  const prima = await stato(d);
  vero('suono: finché l\'app non lo chiede l\'altoparlante resta spento', !prima.suona && prima.audio === 'suspended 16000', JSON.stringify(prima));
  await tocca(p, d, true, ...ASCOLTA, 2000);
  const si = await stato(d);
  vero('suono: l\'app lo chiede e si sente, a 16 kHz', si.suona && si.audio === 'running 16000' && si.forte > 1000, JSON.stringify(si));
  await p.screenshot({ path: `${FOTO}/telefono-3-suono.png` });

  // Playwright tiene le pagine sempre «visibili»: si nasconde la cornice, che ferma le immagini, e l'avviso lo si manda a mano.
  const cornice = (come) => p.evaluate((come) => { document.querySelector('iframe').style.display = come; }, come);
  await cornice('none');
  await d.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await attendi(300);
  const ferme = await alSecondo(d, 1000), zitta = await stato(d);
  await d.evaluate(() => { delete document.hidden; });
  await cornice('');
  await attendi(500);
  const ripartite = await alSecondo(d, 1000), risuona = await stato(d);
  vero('pagina nascosta: immagini e suono si fermano, poi ripartono', ferme === 0 && zitta.audio === 'suspended 16000' && ripartite > 17 && risuona.audio === 'running 16000', `${ferme} e ${zitta.audio}, poi ${ripartite.toFixed(1)} e ${risuona.audio}`);

  await tocca(p, d, true, ...ASCOLTA, 2600);
  const no = await stato(d);
  vero('suono: poi si spegne da solo', !no.suona && no.audio === 'suspended 16000', JSON.stringify(no));
  await chiudi('suono');
}

/** Le altre misure: chi arriva fino ad «Ascolta» ha toccato ogni volta nel punto giusto. */
async function misure(b) {
  for (const [largo, alto, dito] of [[400, 800, true], [700, 900, false], [1920, 1080, false]]) {
    const nome = `${largo} punti, ${dito ? 'dito' : 'mouse'}`, { p, d, chiudi } = await apri(b, { viewport: { width: largo, height: alto }, isMobile: dito, hasTouch: dito }, true);
    await aspetto(d, nome, true);
    for (const passo of STRADA.slice(0, 3)) await tocca(p, d, dito, ...passo);
    await p.screenshot({ path: `${FOTO}/misura-${largo}.png` });
    await tocca(p, d, dito, ...STRADA[3]);
    await tocca(p, d, dito, ...ASCOLTA, 600);
    vero(`${nome}: dal permesso ad «Ascolta»`, await d.evaluate(() => !!spia.c.suona() && spia.audio[0].state === 'running'));
    await chiudi(nome);
  }
}

/** Una finestra bassa: «Riaccendi» sta sotto lo schermo, e premendolo l'apertura si deve vedere tutta. */
async function basso(b) {
  const { d, chiudi } = await apri(b, { ...TELEFONO, viewport: { width: 375, height: 553 } });
  await d.locator('#riaccendi').tap();
  await attendi(500);
  const v = await d.evaluate(() => { const r = document.getElementById('schermo').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), innerHeight]; });
  vero('finestra bassa: riaccesa, si vede tutto lo schermo', v[0] >= 0 && v[1] <= v[2], v.join());
  await chiudi('finestra bassa');
}

/** Un telefono lento: il processore sei volte più piano, con la musica accesa. Senza cornice, perché il rallentamento non ci entra. */
async function lento(b) {
  const { p, d, chiudi } = await apri(b, TELEFONO), cdp = await p.context().newCDPSession(p);
  for (const passo of STRADA.slice(0, 3)) await tocca(p, d, true, ...passo);
  const quanto = () => d.evaluate(() => { const t = performance.now(); for (let i = 0; i < 20; i++) spia.c.passo(1); return (performance.now() - t) / 20; });
  const svelto = await quanto();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const piano = await quanto(), n = await alSecondo(d);
  vero('prestazioni: 20 immagini al secondo anche sei volte più piano', n > 18 && piano < 40, `${n.toFixed(1)}; un'immagine costa ${svelto.toFixed(1)} ms, ${piano.toFixed(1)} rallentata`);
  await chiudi('prestazioni');
}

(async () => {
  fs.mkdirSync(FOTO, { recursive: true });
  const b = await chromium.launch();
  for (const prova of [telefono, suono, misure, basso, pc, tastiera, calma, lento]) await prova(b);
  await b.close();
  console.log(`${fatte} controlli, ${male} non tornano`);
  process.exit(male ? 1 : 0);
})();
