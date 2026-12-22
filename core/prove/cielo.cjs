// Prove della pagina vera in Chromium, con un agente finto. Prima `npm run build`, poi:
//   NODE_PATH=$(npm root -g) node prove/cielo.cjs <misure [LxA]|gesti>
//   NODE_PATH=$(npm root -g) node prove/cielo.cjs foto <L> <A> <cartella> pagina[:stella][+opzione]…   opzioni: demo, clinica, chiaro, cliente, fogli, buio, vuoto, attesa, errore, inventario
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm');
const CORE = path.join(__dirname, '..'), PAGINE = ['overview', 'pc', 'wifi', 'lan', 'internet', 'router', 'infra', 'plan', 'monitor', 'guide', 'inventario', 'trasferimento'];
const TIPI = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.ogg': 'audio/ogg', '.json': 'application/json' };
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));

/** Le due scansioni dimostrative, prese dai sorgenti. */
const demo = (() => {
  const r = require('esbuild').buildSync({ stdin: { contents: "export { demoScan as casa } from './src/demo/sample'; export { clinicScan as clinica } from './src/demo/clinic';", resolveDir: CORE, loader: 'ts' }, bundle: true, format: 'cjs', write: false });
  const m = { exports: {} };
  vm.runInNewContext(r.outputFiles[0].text, { module: m, exports: m.exports, console, Date, Math, Intl });
  return JSON.parse(JSON.stringify({ casa: m.exports.casa, clinica: m.exports.clinica }));
})();
const PASSI = [['base', 'Schede di rete e connessione'], ['pc', 'Computer: sistema, dischi ed eventi'], ['load', 'Computer: carico e processi'], ['wifi', 'Reti Wi-Fi e segnale'], ['internet', 'Internet, percorso e DNS'], ['router', 'Router e servizi']];
const STRUTTURA = { id: 's1', nome: 'Studio di prova', cartella: 'C:\\Inventario\\Studio di prova', pc: 2, aggiornato: '2026-12-20T10:00:00Z', salvato: '2026-12-20T10:00:00Z', errore: '' };

/** L'agente finto: `stato` si cambia dalla prova. Senza scansione risponde come un agente appena aperto. */
function agente(stato) {
  const srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), p = u.pathname.slice(1), json = (o, c = 200) => (r.writeHead(c, { 'content-type': 'application/json' }), r.end(JSON.stringify(o)));
    if (p.startsWith('api/')) {
      stato.chiamate?.push(`${q.method} ${p}${u.search}`);
      if (!stato.agente) return json({ error: 'nessun agente' }, 404);
      if (p === 'api/info') return json({ name: 'STARNET Polaris', version: '0.0.0-prova', platform: 'windows/amd64', host: 'PC-PROVA' });
      if (p === 'api/scan' && q.method === 'POST') return (stato.passo = 0), json({ started: true });
      if (p === 'api/scan') return stato.scan ? json(stato.scan) : (r.writeHead(204), r.end());
      if (p === 'api/progress') {
        if (stato.errore) return json({ running: false, steps: [], error: stato.errore });
        const n = stato.fermo ?? Math.min(PASSI.length, stato.passo++);
        if (n >= PASSI.length) stato.scan = { ...(stato.dopo ?? demo.casa), agent: { ...(stato.dopo ?? demo.casa).agent, startedAt: new Date().toISOString() } };
        return json({ running: n < PASSI.length, steps: PASSI.map(([id, label], i) => ({ id, label, state: i < n ? 'done' : i === n ? 'running' : 'pending' })) });
      }
      if (p === 'api/ping') return json({ ms: u.searchParams.get('target') === 'gateway' ? 2 + Math.random() : 18 + 6 * Math.random() });
      if (p === 'api/inventario') return json({ radice: 'C:\\Inventario', esiste: !!stato.inventario, daScegliere: false, strutture: stato.inventario ? [STRUTTURA] : [], scelta: stato.inventario ? STRUTTURA : null, pc: [], errore: '', corrente: { analisi: '', lettura: 'pronta', errore: '', nonLetti: [], id: '', nome: '', salvato: '' }, excel: { stato: 'nessuno', file: '', quando: '', errore: '' }, rete: { scansioni: 0, ultima: null, firma: '', firmaScansioni: '' } });
      return json({ error: 'non previsto nella prova' }, 404);
    }
    const f = path.join(CORE, 'dist', p || 'index.html');
    if (!f.startsWith(path.join(CORE, 'dist')) || !fs.existsSync(f)) return r.writeHead(404), r.end();
    r.writeHead(200, { 'content-type': TIPI[path.extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600' });
    fs.createReadStream(f).pipe(r);
  });
  return new Promise((f) => srv.listen(0, '127.0.0.1', () => f(srv)));
}

(async () => {
  const [parte, ...resto] = process.argv.slice(2), stato = { agente: true, scan: demo.casa, chiamate: [] }, srv = await agente(stato), URLO = `http://127.0.0.1:${srv.address().port}/`;
  const LUCE = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], SENZA = ['--disable-gpu', '--disable-3d-apis'], browser = {};
  let guai = 0, prove = 0;
  const vero = (cosa, si, extra = '') => { prove++; if (!si) { guai++; console.log('NO ', cosa, extra); } };
  /** Apre l'interfaccia. mosso: il cielo si muove come con una scheda grafica vera; altrimenti è fermo, come con il movimento ridotto. */
  const apri = async (w, h, { mosso, film, senza, chiaro, preferenze = {}, ...o } = {}) => {
    const b = (browser[senza ? 's' : 'l'] ??= await chromium.launch({ args: senza ? SENZA : LUCE }));
    const p = await (await b.newContext({ viewport: { width: w, height: h }, colorScheme: chiaro ? 'light' : 'dark', reducedMotion: mosso || film ? 'no-preference' : 'reduce', ...o })).newPage();
    p.on('pageerror', (e) => { guai++; console.log('ERRORE', String(e.stack || e).slice(0, 600)); });
    p.on('console', (m) => m.type() === 'error' && !/404 \(Not Found\)/.test(m.text()) && (guai++, console.log('CONSOLE', m.text().slice(0, 400))));
    await p.addInitScript(({ film, preferenze }) => {
      if (!film) sessionStorage.setItem('polaris.apertura', '1');
      // Senza questo la misura dei fotogrammi, qui lenti, passerebbe da sola alla grafica leggera.
      localStorage.setItem('polaris.fx', 'full');
      for (const [k, v] of Object.entries(preferenze)) localStorage.setItem(k, JSON.stringify(v));
    }, { film, preferenze });
    await p.goto(URLO);
    if (!film) await p.waitForSelector('.app:not([inert]) .riga');
    await p.evaluate(() => document.fonts.ready);
    return p;
  };
  const vai = async (p, id) => {
    await p.evaluate((id) => document.querySelector(`.voci [data-pag="${id}"]`).click(), id);
    await p.waitForSelector(`.prima[data-pag="${id}"]`);
  };
  const quieto = (p) => p.waitForFunction(() => !document.querySelector('.scena')?.cielo?.inViaggio, null, { timeout: 60000, polling: 60 });

  if (parte === 'foto') {
    const [w, h, dove, ...quali] = resto;
    fs.mkdirSync(dove, { recursive: true });
    for (const q of quali) {
      const [chi, ...op] = q.split('+'), [id, stella] = chi.split(':'), con = (x) => op.includes(x);
      Object.assign(stato, { agente: !(con('demo') || con('clinica')), scan: con('vuoto') || con('attesa') || con('errore') ? null : demo.casa, fermo: con('attesa') ? 3 : undefined, errore: con('errore') ? 'PowerShell non risponde.' : undefined, inventario: con('inventario') });
      const p = await apri(+w, +h, { mosso: con('mosso'), senza: con('buio'), chiaro: con('chiaro'), preferenze: { ...(con('clinica') && { 'polaris.demo': 'clinic' }), ...(con('cliente') && { 'polaris.tecnico': false }) } });
      await vai(p, id);
      if (stella !== undefined) await p.evaluate((i) => document.querySelectorAll('.capo')[i].click(), +stella);
      await sleep(con('mosso') ? 6000 : 700);
      if (con('fogli')) await p.evaluate(() => document.querySelector('#fogli').scrollIntoView()), await sleep(500);
      if (con('menu')) await p.click('.barra'), await sleep(500);
      if (con('altro')) await p.click('.leve summary'), await sleep(300);
      const f = path.join(dove, `${w}-${q.replace(/[:+]/g, '-')}.png`);
      await p.screenshot({ path: f, fullPage: con('intera') });
      console.log(f);
      await p.context().close();
    }
  }
  if (parte === 'misure') {
    const quali = resto[0] ? [resto[0].split('x').map(Number)] : [[360, 640], [390, 844], [768, 1024], [1000, 640], [1240, 720], [1284, 690], [1320, 880], [1920, 1000]];
    // La clinica ha anche la barra dell'inventario in fondo, che toglie altezza alla pagina.
    for (const [w, h] of quali) for (const [quale, scan] of Object.entries(demo)) {
      Object.assign(stato, { scan, inventario: quale === 'clinica' });
      const p = await apri(w, h);
      for (const id of PAGINE) {
        await vai(p, id);
        const r = await p.evaluate(async (id) => {
          const R = (e) => e.getBoundingClientRect(), attimo = () => new Promise((f) => setTimeout(f, 60)), grande = innerWidth >= 1000, out = [], $ = (q) => [...document.querySelectorAll(q)];
          const guarda = (dove) => {
            if (document.documentElement.scrollWidth > innerWidth) out.push(`${dove}: sborda di ${document.documentElement.scrollWidth - innerWidth}`);
            // Le parole: nessuna tagliata a destra.
            for (const e of $('.parole b, .parole small, .parole p, .parole h1, .parole .nome, .parole button, .parola, .limite, .voci span')) { if (e.closest('.sr-only')) continue; const q = R(e), col = R(document.querySelector('.parole')); if (q.width && !e.closest('.voci, .tendina > div') && (q.right > col.right + (e.closest('.chi') ? 9 : 3) || q.left < col.left - 9)) out.push(`${dove}: «${e.textContent.slice(0, 40)}» esce di ${Math.round(Math.max(q.right - col.right, col.left - q.left))}`); if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') out.push(`${dove}: «${e.textContent.slice(0, 40)}» tagliata`); }
            // I nomi sulla scena: dentro la tela, mai uno sull'altro, mai sul testo, mai sulla propria stella.
            const C = document.querySelector('.scena').cielo, F = C.F, n = C.nomiQui.filter(Boolean), P = C.punti.map((q) => F.dove(...q));
            n.forEach((a, i) => {
              if (a.x < (grande ? C.testo + 8 : 4) || a.x1 > F.w + 2 || a.y < 12 || a.y + a.alto - 16 > F.h) out.push(`${dove}: nome ${i + 1} fuori (${[a.x, a.x1, a.y].map(Math.round)})`);
              n.forEach((b, j) => j > i && a.x < b.x1 - 8 && a.x1 - 8 > b.x && a.y - 12 < b.y + b.alto - 16 && a.y + a.alto - 16 > b.y - 12 && out.push(`${dove}: nomi ${i + 1} e ${j + 1} sovrapposti`));
              P.forEach((q, j) => j !== C.aperta && q[0] > a.x + 1 && q[0] < a.x1 - 7 && q[1] > a.y - 13 && q[1] < a.y + a.alto - 16 && out.push(`${dove}: nome ${i + 1} sulla stella ${j + 1}`));
            });
            if (!grande) return;
            const c = R(document.querySelector('.comandi')), b = document.querySelector('.righe'), u = R(b), fine = R(document.querySelector('.prima')).bottom;
            if (u.bottom > c.top + 1) out.push(`${dove}: righe sui comandi di ${Math.round(u.bottom - c.top)}`);
            if (c.bottom > fine) out.push(`${dove}: comandi fuori di ${Math.round(c.bottom - fine)}`);
            if (dove === 'chiusa' && b.scrollHeight > b.clientHeight + 1) out.push(`${dove}: righe da scorrere di ${b.scrollHeight - b.clientHeight}`);
            if (dove !== 'chiusa' && b.clientHeight < 200) out.push(`${dove}: solo ${b.clientHeight} px di testo`);
            const v = document.querySelector('.voci');
            if (v.scrollHeight > v.clientHeight + 1) out.push(`menu da scorrere di ${v.scrollHeight - v.clientHeight}`);
          };
          await attimo();
          guarda('chiusa');
          const capi = $('.capo');
          if (id !== 'overview') for (let i = 0; i < 4; i++) {
            if (capi[i].disabled) continue;
            capi[i].click();
            await attimo();
            if (!capi[i].parentElement.querySelector('.dentro')) out.push(`stella ${i} non si apre`);
            guarda(`stella ${i}`);
            capi[i].click();
            await attimo();
          }
          return out;
        }, id);
        vero(`${w}x${h} ${quale} ${id}`, !r.length, r.slice(0, 6).join('; '));
      }
      if (w < 1000) {
        await p.click('.barra');
        const q = await p.evaluate(() => [...document.querySelectorAll('.app .prima button, .menu button, .menu summary, .barra')].filter((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden' && (e.offsetHeight < 44 || e.offsetWidth < 44)).map((e) => `${(e.textContent || e.className).slice(0, 18)} ${e.offsetWidth}x${e.offsetHeight}`));
        vero(`${w}x${h} bersagli per il dito`, !q.length, q.slice(0, 6).join(', '));
      }
      await p.context().close();
    }
  }
  if (parte === 'gesti') {
    const riga = '.riga:nth-child(', ora = (p) => p.evaluate(() => ({ pag: document.querySelector('.prima').dataset.pag, aperta: [...document.querySelectorAll('.riga')].findIndex((e) => e.classList.contains('su')), y: Math.round(scrollY), fuoco: (document.activeElement?.textContent ?? '').slice(0, 40), frase: document.querySelector('.frase').textContent }));
    const quando = async (p, cosa, f, arg) => vero(cosa, await p.waitForFunction(f, arg, { timeout: 45000, polling: 80 }).then(() => true, () => false), JSON.stringify(await ora(p)));
    const premi = (p, testo, dove = '.prima') => p.locator(`${dove} :is(button, summary)`, { hasText: testo }).first().click();
    const inVista = (q) => { const e = document.querySelector(q), r = e?.getBoundingClientRect(); return !!r && r.top < innerHeight && r.bottom > 0; };
    for (const [w, h] of [[390, 760], [1320, 880]]) {
      Object.assign(stato, { agente: true, scan: demo.casa, inventario: false, fermo: undefined, errore: undefined, dopo: demo.casa });
      const p = await apri(w, h, { mosso: true, acceptDownloads: true }), menu = async (id) => { if (w < 1000) await p.click('.barra'); await p.click(`.voci [data-pag="${id}"]`); };
      const dove = (che) => p.evaluate((che) => { const C = document.querySelector('.scena').cielo, r = document.querySelector('.scena').getBoundingClientRect(), n = che[0] === 'n' && C.nomiQui[+che[1]], q = che === 'fuori' ? [innerWidth >= 1000 ? C.testo + 60 : 20, r.height * 0.62] : n ? [(n.x + n.x1) / 2, n.y - 3] : C.F.dove(...(che === 'polo' ? C.polo : C.punti[+che[1]])); return [r.left + q[0], r.top + q[1]]; }, che);
      const tocca = async (che) => { await quieto(p); await sleep(400); await p.mouse.click(...(await dove(che))); await sleep(200); await quieto(p); await sleep(600); return ora(p); };
      // La scena.
      let s = await tocca('s3');
      vero(`${w} la punta sinistra porta a Computer`, s.pag === 'pc', JSON.stringify(s));
      for (const i of [0, 1, 2, 3]) {
        s = await tocca(`s${i}`);
        vero(`${w} la stella ${i} si apre`, s.aperta === i, JSON.stringify(s));
        s = await tocca(`s${(i + 1) % 4}`);
        vero(`${w} dalla ${i} si passa alla vicina`, s.aperta === (i + 1) % 4, JSON.stringify(s));
        await p.keyboard.press('Escape');
        await sleep(900);
        s = await ora(p);
        vero(`${w} Esc la chiude`, s.aperta === -1 && s.pag === 'pc', JSON.stringify(s));
      }
      s = await tocca('n2');
      vero(`${w} anche il nome la apre`, s.aperta === 2, JSON.stringify(s));
      s = await tocca('fuori');
      vero(`${w} un tocco fuori la chiude`, s.aperta === -1, JSON.stringify(s));
      s = await tocca('polo');
      vero(`${w} la stella polare riporta a casa`, s.pag === 'overview', JSON.stringify(s));
      // Il menu e i tasti.
      await menu('internet');
      s = await ora(p);
      vero(`${w} dal menu`, s.pag === 'internet' && !(await p.evaluate(() => document.querySelector('.app').classList.contains('col-menu'))), JSON.stringify(s));
      for (const [tasto, id] of [['2', 'pc'], ['9', 'monitor'], ['0', 'guide'], ['1', 'overview'], ['6', 'router']]) { await p.keyboard.press(tasto); await sleep(120); s = await ora(p); vero(`${w} tasto ${tasto}`, s.pag === id, JSON.stringify(s)); }
      await p.keyboard.press('/');
      await quando(p, `${w} / porta alla ricerca della guida`, () => document.activeElement?.matches('[data-search]') && document.querySelector('.prima').dataset.pag === 'guide');
      await p.keyboard.type('mtu');
      await quando(p, `${w} e si può scrivere`, () => /mtu/i.test(document.querySelector('#fogli').innerText) && document.querySelector('[data-search]').value === 'mtu');
      await p.evaluate(() => document.activeElement.blur());
      // Dalle parole al piano, alle schede e agli altri giudizi.
      await p.keyboard.press('2');
      await premi(p, 'Apri il piano d’azione');
      await quando(p, `${w} il piano si apre sull'azione`, () => document.querySelector('.prima').dataset.pag === 'plan' && /plan-item/.test(document.activeElement?.className) && scrollY > 100);
      await p.keyboard.press('2');
      await p.click(`${riga}3) .capo`);
      await quando(p, `${w} la riga apre la stella`, () => document.querySelector('.riga:nth-child(3)').classList.contains('su'));
      await p.locator('.altri button').first().click();
      await quando(p, `${w} un altro giudizio si apre fra le schede`, () => [...document.querySelectorAll('.finding button[aria-expanded="true"]')].some((b) => b === document.activeElement && b.getBoundingClientRect().top < innerHeight));
      await p.keyboard.press('Escape');
      await p.keyboard.press('2');
      await premi(p, 'Tabelle');
      await quando(p, `${w} «Tabelle» scende alle schede`, () => scrollY > 200 && document.activeElement?.id === 'fogli');
      await p.locator('.indice button', { hasText: /^Processi$/ }).click();
      await quando(p, `${w} l'indice apre la stella e arriva alla scheda`, () => document.activeElement?.id === 'foglio-processi' && document.querySelector('.riga:nth-child(2)').classList.contains('su') && document.activeElement.getBoundingClientRect().top < innerHeight / 2);
      await p.keyboard.press('2');
      await premi(p, 'Prova la velocità');
      await quando(p, `${w} «Prova la velocità» arriva al test del disco`, () => document.activeElement?.id === 'foglio-velocita-disco');
      // Salvare, stampare, riaprire.
      await p.keyboard.press('1');
      const scarica = async (nome) => { await premi(p, 'Salva il rapporto'); const [d] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), premi(p, nome)]); return d; };
      const testo = await scarica('Rapporto di testo'), dati = await scarica('Dati, da riaprire');
      vero(`${w} rapporto di testo`, /^polaris-.*\.txt$/.test(testo.suggestedFilename()) && fs.readFileSync(await testo.path(), 'utf8').length > 2000);
      const file = await dati.path();
      vero(`${w} dati JSON`, JSON.parse(fs.readFileSync(file, 'utf8')).agent.host === demo.casa.agent.host);
      await premi(p, 'Salva il rapporto');
      await premi(p, 'Documento da stampare');
      await quando(p, `${w} il documento si apre`, () => !!document.querySelector('.pdoc-modal'));
      await p.keyboard.press('Escape');
      await quando(p, `${w} e si chiude`, () => !document.querySelector('.pdoc-modal'));
      await p.setInputFiles('input[type=file]', { name: 'x.json', mimeType: 'application/json', buffer: fs.readFileSync(file) });
      await quando(p, `${w} un rapporto aperto da file lo dice`, () => /Rapporto aperto da file: PORTATILE-DEMO/.test(document.querySelector('.dati').textContent));
      // Una nuova analisi, dalla pagina in cui si è.
      await p.keyboard.press('3');
      stato.fermo = 3;
      await premi(p, 'Rifai l’analisi');
      await quando(p, `${w} durante l'analisi le stelle aspettano`, () => document.querySelectorAll('.riga[data-tono="attesa"]').length === 4 && /3 misure su 6/.test(document.querySelector('.adesso .perche').textContent) && !document.querySelector('.fogli section'));
      await p.keyboard.press('2');
      await quando(p, `${w} chi ha finito si accende`, () => [...document.querySelectorAll('.detto b')].some((e) => e.textContent === 'Misurato'));
      stato.fermo = undefined;
      stato.passo = 3;
      await quando(p, `${w} alla fine ogni stella dice come sta`, () => document.querySelectorAll('.riga[data-tono="attesa"]').length === 0 && document.querySelector('.riga:nth-child(3) .detto b').textContent === 'È quasi pieno' && document.querySelector('.prima').dataset.pag === 'pc');
      vero(`${w} e i dati sono di oggi`, new RegExp(`${new Date().getDate()} `).test(await p.textContent('.dati')), await p.textContent('.dati'));
      stato.errore = 'PowerShell non risponde.';
      await quieto(p);
      await premi(p, 'Rifai l’analisi');
      await quando(p, `${w} se non riesce lo dice e restano i dati di prima`, () => /PowerShell non risponde/.test(document.querySelector('.prima [role=alert]')?.textContent) && document.querySelector('.riga:nth-child(3) .detto b').textContent === 'È quasi pieno');
      stato.errore = undefined;
      // «Altro».
      const altro = async () => { if (w < 1000) await p.click('.barra'); await p.click('.leve summary'); };
      await altro();
      await premi(p, 'Chiaro', '.leve');
      await quando(p, `${w} tema chiaro`, () => document.documentElement.classList.contains('light') && getComputedStyle(document.body).backgroundColor === 'rgb(243, 247, 252)');
      const rossa = p.locator('.leve > .leva', { hasText: 'Luce rossa' });
      await rossa.click();
      await quando(p, `${w} la luce rossa è al buio anche col tema chiaro`, () => document.documentElement.className.match(/di-notte|dark/g)?.length === 2);
      await rossa.click();
      await quando(p, `${w} spenta, torna il tema chiaro`, () => document.documentElement.classList.contains('light') && !document.documentElement.classList.contains('di-notte'));
      await p.context().close();
    }
    // Senza agente: rete dimostrativa, dichiarata, con le sue due versioni.
    stato.agente = false;
    let p = await apri(1320, 880);
    await quando(p, 'la dimostrazione si dichiara', () => /Rete dimostrativa/.test(document.querySelector('.dati').textContent) && /rete dimostrativa/.test(document.querySelector('.nota').textContent) && !/Rifai/.test(document.querySelector('.comandi').textContent));
    const casa = (await ora(p)).frase;
    await premi(p, 'Clinica');
    await quando(p, 'e si cambia rete', (casa) => document.querySelector('.frase').textContent !== casa, casa);
    // Senza WebGL: parole e righe, niente cielo.
    Object.assign(stato, { agente: true, scan: demo.casa });
    p = await apri(1320, 880, { senza: true });
    await vai(p, 'pc');
    await p.click(`${riga}3) .capo`);
    await quando(p, 'senza WebGL la pagina funziona', () => document.querySelector('.prima').classList.contains('buio') && !document.querySelector('.scena') && document.querySelector('.riga:nth-child(3) .dentro') && document.querySelector('.frase').offsetHeight > 0);
    // Prima analisi in assoluto non riuscita.
    Object.assign(stato, { scan: null, errore: 'PowerShell non risponde.' });
    p = await apri(1320, 880);
    await quando(p, 'senza nessun rapporto lo dice', () => /L’analisi non è riuscita/.test(document.querySelector('.frase').textContent) && document.querySelectorAll('.riga').length === 4 && /Rifai/.test(document.querySelector('.comandi').textContent));
  }
  for (const b of Object.values(browser)) await b.close();
  srv.close();
  if (parte !== 'foto') console.log(guai ? `${guai} guai` : `${parte}: ${prove} prove a posto`);
  process.exitCode = guai ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
