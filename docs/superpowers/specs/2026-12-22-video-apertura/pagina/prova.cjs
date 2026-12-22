// node prova.cjs <foto | tutto>: la pagina provata al telefono, a metà schermo e sul PC
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const tipi = { '.html': 'text/html; charset=utf-8', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]), f = u === '/' ? __dirname + '/prova.html' : u.startsWith('/caratteri/') ? __dirname + '/../../../../../core/node_modules/@fontsource-variable/' + u.slice(11) : __dirname + '/uscita' + u; if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } const b = fs.readFileSync(f); r.writeHead(200, { 'content-type': tipi[path.extname(f)], 'content-length': b.length }); r.end(b); });
const bene = (nome, ok, extra = '') => { console.log(ok ? 'ok   ' : 'MALE ', nome, extra); if (!ok) process.exitCode = 1; };
(async () => {
  await new Promise((f) => srv.listen(0, f)); const base = `http://127.0.0.1:${srv.address().port}/`;
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const apri = async (w, h, o = {}) => { const p = await (await b.newContext({ viewport: { width: w, height: h }, ...o })).newPage(); p.err = []; p.on('pageerror', (e) => p.err.push(String(e.stack || e).slice(0, 300))); p.on('console', (m) => m.type() === 'error' && p.err.push(m.text())); p.on('response', (r) => r.status() >= 400 && !r.url().includes('favicon') && p.err.push(r.status() + ' ' + r.url())); await p.goto(base); await p.waitForTimeout(900); return p; };
  for (const [w, h] of [[390, 844], [720, 900], [1320, 880]]) {
    const p = await apri(w, h);
    await p.screenshot({ path: `foto-${w}-1.png` });
    await p.click('.video[data-n="3"] .segna'); await p.click('.video[data-n="2"] .segna');
    await p.evaluate(() => scrollTo(0, 1500)); await p.waitForTimeout(500); await p.screenshot({ path: `foto-${w}-2.png` });
    bene(`${w} niente scorrimento di lato`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    bene(`${w} bersagli di almeno 44 px`, await p.evaluate(() => [...document.querySelectorAll('button')].filter((x) => x.offsetParent).every((x) => { const r = x.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; })));
    await p.click('.video[data-n="13"] .guarda'); await p.waitForTimeout(9000); await p.screenshot({ path: `foto-${w}-3.png` });
    console.log('     ', JSON.stringify(await p.evaluate(() => prova.stato())));
    await p.waitForFunction(() => prova.stato().t > 23.5, null, { timeout: 40000, polling: 200 }); await p.screenshot({ path: `foto-${w}-4.png` });
    bene(`${w} alla fine i comandi si accendono`, await p.evaluate(() => document.querySelector('.sala').classList.contains('finito')));
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    bene(`${w} Esc chiude e torna alla fotografia`, await p.evaluate(() => document.querySelector('.sala').hidden && document.activeElement.closest('.video')?.dataset.n === '13'));
    bene(`${w} nessun errore`, !p.err.length, p.err.join(' | ')); await p.close();
  }
  if (process.argv[2] === 'tutto') {
    const p = await apri(390, 844, { deviceScaleFactor: 1 }), dB = () => p.evaluate(async () => { const c = prova.ctx(), v = prova.voce(); if (!v) return -99; const a = c.createAnalyser(); a.fftSize = 32768; v.g.connect(a); await new Promise((f) => setTimeout(f, 900)); const x = new Float32Array(a.fftSize); a.getFloatTimeDomainData(x); return Math.round(20 * Math.log10(Math.sqrt(x.reduce((s, y) => s + y * y, 0) / x.length) + 1e-9)); });
    await p.click('.video[data-n="1"] .guarda'); await p.waitForFunction(() => prova.stato().t > 5); const a = await dB(); await p.waitForFunction(() => prova.stato().t > 16); const c = await dB(); await p.waitForFunction(() => prova.stato().t > 26, null, { timeout: 60000 }); const d = await dB();
    bene('Artemis si sente, cresce e alla fine tace', a > -45 && c > -35 && d < -60, `${a} ${c} ${d} dB`);
    const visti = [];
    for (let n = 1; n <= 30; n++) { visti.push(await p.evaluate(() => prova.stato().quale)); await p.waitForTimeout(700); await p.click('.dopo'); }
    bene('«Prossimo» li passa tutti e torna al primo', visti.join() === Array.from({ length: 30 }, (_, i) => i + 1).join() && await p.evaluate(() => prova.stato().quale) === 1, visti.join(' '));
    await p.click('.voto'); await p.click('.fuori'); bene('«Mi piace» dal video segna nell’elenco', await p.evaluate(() => document.querySelector('.video[data-n="1"] .segna').getAttribute('aria-pressed') === 'true' && document.querySelector('.segnati').textContent.includes('1')));
    for (const n of [5, 9, 2]) { await p.click(`.video[data-n="${n}"] .guarda`); await p.click('.fuori'); } await p.click('.video[data-n="7"] .guarda'); await p.waitForTimeout(1500); const s = await p.evaluate(() => prova.stato()); bene('tocchi veloci: resta l’ultimo', s.quale === 7 && s.suona, JSON.stringify(s));
    await p.reload(); await p.waitForTimeout(600); bene('i segnati restano', await p.evaluate(() => document.querySelector('.segnati').textContent) === 'I tuoi:1', await p.evaluate(() => document.querySelector('.segnati').textContent)); await p.click('.segnati button'); await p.waitForTimeout(500); bene('dal numero segnato parte il video', await p.evaluate(() => prova.stato().quale) === 1);
    bene('nessun errore in tutto il giro', !p.err.length, p.err.join(' | ')); await p.close();
    // Senza WebGL e senza musica la pagina resta in piedi.
    const q = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), er = []; q.on('pageerror', (e) => er.push(String(e))); await q.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === 'webgl2' ? null : g.call(this, t, ...a); }; }); await q.goto(base); await q.waitForTimeout(500); await q.click('.video[data-n="1"] .guarda'); bene('senza WebGL lo dice e non si apre niente', await q.evaluate(() => !document.querySelector('.senza').hidden && document.querySelector('.sala').hidden) && !er.length, er.join());
    const m = await apri(390, 844); await m.close(); const z = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); await z.route('**/artemis.mp3', (r) => r.abort()); await z.goto(base); await z.click('.video[data-n="1"] .guarda'); await z.waitForTimeout(2500); bene('senza musica il video parte muto e lo dice', await z.evaluate(() => prova.stato().t > 0.5 && document.querySelector('.titolo span').textContent.includes('muto')));
  }
  await b.close(); srv.close();
})();
