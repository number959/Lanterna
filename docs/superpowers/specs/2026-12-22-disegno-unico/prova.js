const { chromium } = require('playwright');
// CARTELLA=<dove ha scritto monta.mjs> node prova.js <misure|tasti|tocchi|film|comandi|piano|idee|ridotto|costo|senza>
(async () => {
  const parte = process.argv[2], ID = ['panoramica', 'computer', 'wifi', 'rete', 'internet', 'router', 'infra', 'piano', 'monitor', 'guida', 'inventario', 'trasferimento'];
  const b = await chromium.launch({ args: parte === 'senza' ? ['--disable-gpu', '--disable-3d-apis'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const apri = async (w, h, { film, ...o } = {}) => { const p = await (await b.newContext({ viewport: { width: w, height: h }, ...o })).newPage(); p.on('pageerror', (e) => console.log('ERRORE', String(e.stack || e).slice(0, 300))); p.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text())); await p.goto('file://' + process.env.CARTELLA + '/anteprima.html'); await p.waitForTimeout(500); if (!film) await p.evaluate(() => polaris.salta()); await p.waitForTimeout(500); return p; };
  let guai = 0;
  const vero = (cosa, si, extra = '') => { if (!si) { guai++; console.log('NO ', cosa, extra); } };
  if (parte === 'misure') for (const [w, h] of process.argv[3] ? [process.argv[3].split('x').map(Number)] : [[360, 640], [390, 844], [768, 1024], [1000, 640], [1240, 720], [1320, 880], [1920, 1000]]) {
    const p = await apri(w, h, { reducedMotion: 'reduce' });
    for (const id of ID) {
      const r = await p.evaluate(async (id) => {
        polaris.vai(id);
        await new Promise((f) => setTimeout(f, 30));
        const R = (e) => e.getBoundingClientRect(), righe = [...document.querySelectorAll('.riga')], grande = innerWidth >= 1000, out = [];
        const testo = (dove) => {
          if (document.documentElement.scrollWidth > innerWidth) out.push('sborda ' + dove);
          // I nomi sulla scena: dentro la tela, mai uno sull'altro, mai sul testo, mai sulla propria stella.
          const F = polaris.F, C = polaris.cielo, n = C.nomiQui.filter(Boolean), P = C.punti.map((q) => F.dove(...q));
          n.forEach((a, i) => {
            if (a.x < (grande ? C.testo + 8 : 4) || a.x1 > F.w + 2 || a.y < 12 || a.y + a.alto - 16 > F.h) out.push(`${dove}: nome ${i + 1} fuori (${[a.x, a.x1, a.y].map(Math.round)})`);
            n.forEach((b, j) => { if (j > i && a.x < b.x1 - 8 && a.x1 - 8 > b.x && a.y - 12 < b.y + b.alto - 16 && a.y + a.alto - 16 > b.y - 12) out.push(`${dove}: nomi ${i + 1} e ${j + 1} sovrapposti`); });
            P.forEach((p, j) => { if (j !== C.aperta && p[0] > a.x + 1 && p[0] < a.x1 - 7 && p[1] > a.y - 13 && p[1] < a.y + a.alto - 16) out.push(`${dove}: nome ${i + 1} sulla stella ${j + 1}`); });
          });
          if (!grande) return;
          const c = R(document.querySelector('.comandi')), b = document.querySelector('.righe'), u = R(b);
          if (u.bottom > c.top + 1) out.push(`${dove}: righe sui comandi di ${Math.round(u.bottom - c.top)}`);
          if (c.bottom > innerHeight) out.push(`${dove}: comandi fuori`);
          const t = R(document.querySelector('.tempo'));
          for (const b of document.querySelectorAll('.comandi button, .comandi .esito')) { const q = R(b); if (t.width && q.width && q.right > t.left && q.left < t.right && q.bottom > t.top && q.top < t.bottom) out.push(`${dove}: «${b.textContent}» sul tempo di ${Math.round(q.right - t.left)}`); }
          if (dove === 'chiusa' && b.scrollHeight > b.clientHeight + 1) out.push(`${dove}: righe da scorrere di ${b.scrollHeight - b.clientHeight}`);
          if (dove !== 'chiusa' && b.clientHeight < 200) out.push(`${dove}: solo ${b.clientHeight} px di testo`);
        };
        testo('chiusa');
        if (id !== 'panoramica') for (let i = 0; i < 4; i++) {
          polaris.apri(i);
          if (righe[i].querySelector('.dentro').hidden) out.push(`stella ${i} non si apre`);
          testo('stella ' + i);
          polaris.apri(i);
        }
        return out;
      }, id);
      vero(`${w}x${h} ${id}`, !r.length, r.join('; '));
    }
    if (w < 1000) { const q = await p.evaluate(() => [...document.querySelectorAll('.app button, .idee button, .tempo canvas')].filter((e) => e.offsetParent && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.solo-wifi, .solo-monitor') && (e.offsetHeight < 44 || e.offsetWidth < 44)).map((e) => `${(e.textContent || e.className).slice(0, 18)} ${e.offsetWidth}x${e.offsetHeight}`)); vero(`${w}x${h} bersagli`, !q.length, q.slice(0, 6).join(', ')); }
    await p.close();
  }
  if (parte === 'tasti') {
    const p = await apri(1320, 880), stato = () => p.evaluate(() => ({ ...polaris.stato(), frase: document.querySelector('.frase').textContent, quando: document.querySelector('.quando b').textContent, fuoco: document.activeElement.getAttribute('aria-label') || document.activeElement.textContent.slice(0, 40) }));
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
    console.log('fuoco', (await stato()).fuoco); await p.keyboard.press('Enter'); await p.waitForTimeout(1300);
    let s = await stato(); vero('invio sul menu apre Computer', s.pag === 'computer', JSON.stringify(s));
    await p.focus('.riga[data-i="2"] .capo'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    vero('invio apre la stella', (await stato()).aperta === 2);
    await p.keyboard.press('Escape'); await p.waitForTimeout(100); s = await stato(); vero('Esc chiude la stella', s.aperta === -1 && /Disco/.test(s.fuoco), JSON.stringify(s));
    await p.focus('.tempo canvas'); await p.keyboard.press('Home'); s = await stato(); vero('Inizio torna a 30 giorni fa', s.momento === 0 && s.quando === '30 giorni fa' && s.frase === 'Il PC sta bene.', JSON.stringify(s));
    await p.keyboard.press('End'); s = await stato(); vero('Fine torna ad adesso', s.momento === 60, JSON.stringify(s));
    await p.keyboard.press('Escape'); await p.waitForTimeout(700); vero('Esc torna alla Panoramica', (await stato()).pag === 'panoramica');
    const giro = [];
    await p.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); });
    for (let i = 0; i < 26; i++) { await p.keyboard.press('Tab'); giro.push(await p.evaluate(() => (document.activeElement.getAttribute('aria-label') || document.activeElement.textContent).slice(0, 16))); }
    console.log('Tab:', giro.join(' > '));
  }
  if (parte === 'tocchi') for (const [w, h] of [[390, 760], [1320, 880]]) {
    const p = await apri(w, h), stato = () => p.evaluate(() => polaris.stato()), dove = (che) => p.evaluate((che) => { const C = polaris.cielo, r = document.querySelector('.scena').getBoundingClientRect(), n = che[0] === 'n' && C.nomiQui[+che[1]], q = n ? [(n.x + n.x1) / 2, n.y - 3] : polaris.F.dove(...(che === 'polo' ? C.polo : C.punti[+che[1]])); return [r.left + q[0], r.top + q[1]]; }, che);
    const tocca = async (che) => { await p.mouse.click(...await dove(che)); await p.waitForTimeout(1900); return stato(); };
    let s = await tocca('s3'); vero(`${w} punta sinistra apre Computer`, s.pag === 'computer', JSON.stringify(s));
    for (const i of [0, 1, 2, 3]) { s = await tocca('s' + i); vero(`${w} stella ${i} si apre`, s.aperta === i, JSON.stringify(s)); const j = (i + 1) % 4; s = await tocca('s' + j); vero(`${w} dalla ${i} si passa alla ${j}`, s.aperta === j, JSON.stringify(s)); await p.mouse.click(...(await dove('s' + ((i + 2) % 4))).map((v, k) => v + (k ? 0 : 0))); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(1500); }
    s = await tocca('n2'); vero(`${w} il nome apre la stella`, s.aperta === 2, JSON.stringify(s));
    const r = await p.evaluate(() => { const b = document.querySelector('.scena').getBoundingClientRect(), t = innerWidth >= 1000 ? polaris.cielo.testo + 60 : 20; return [b.left + t, b.top + b.height * 0.62]; });
    await p.mouse.click(...r); await p.waitForTimeout(1500); s = await stato(); vero(`${w} fuori si chiude`, s.aperta === -1, JSON.stringify(s));
    s = await tocca('polo'); vero(`${w} la stella polare riporta a casa`, s.pag === 'panoramica', JSON.stringify(s));
    await p.close();
  }
  if (parte === 'film') for (const [w, h] of [[390, 760], [1320, 880]]) {
    const p = await apri(w, h, { film: true }), q = () => p.evaluate(() => ({ ...polaris.apre.stato(), nascosta: document.querySelector('.apertura').hidden, inerte: document.querySelector('.app').inert, velo: polaris.cielo.velo }));
    vero(`${w} all'inizio aspetta`, !(await q()).va && (await q()).inerte);
    await p.click('.via');
    await p.waitForTimeout(700);
    vero(`${w} un tocco e parte`, (await q()).t > 0);
    // Il film va avanti a colpi, senza aspettare la scheda grafica.
    await p.evaluate(() => { while (polaris.apre.stato().va) polaris.apre.passo(0.1); });
    await p.waitForFunction(() => document.querySelector('.apertura').hidden, null, { timeout: 60000, polling: 100 }).catch(() => {});
    let s = await q();
    vero(`${w} arriva in fondo`, s.nascosta && !s.inerte && s.scesa, JSON.stringify(s));
    if (w < 1000) await p.click('.barra');
    await p.click('.rivedi');
    await p.waitForTimeout(700);
    s = await q();
    vero(`${w} si rivede`, !s.nascosta && s.inerte && s.t > 0, JSON.stringify(s));
    await p.click('.fuori');
    await p.waitForTimeout(500);
    s = await q();
    vero(`${w} si salta`, s.nascosta && !s.inerte && !s.va, JSON.stringify(s));
    if (w < 1000) await p.click('.barra');
    await p.click('.suoni');
    vero(`${w} i suoni si spengono`, (await p.getAttribute('.suoni', 'aria-checked')) === 'false');
    await p.close();
  }
  if (parte === 'comandi') {
    const p = await apri(390, 760), dice = () => p.evaluate(() => [document.querySelector('.esito').textContent, getComputedStyle(document.querySelector('.lista')).opacity]);
    await p.evaluate(() => document.querySelectorAll('.lista button')[1].click()); await p.waitForTimeout(400);
    let d = await dice(); vero('Salva il rapporto risponde', /non salva/.test(d[0]) && d[1] === '0', d.join());
    await p.waitForTimeout(2700); d = await dice(); vero('poi tornano i comandi', !d[0] && d[1] === '1', d.join());
    await p.evaluate(() => polaris.vai('trasferimento')); await p.waitForTimeout(1500);
    vero('Avvia il ritorno aspetta il controllo', await p.evaluate(() => document.querySelector('.lista button').disabled));
    await p.evaluate(() => polaris.apri(2)); await p.waitForTimeout(500); await p.evaluate(() => document.querySelector('.riga[data-i="2"] .fatto2').click()); await p.waitForTimeout(400);
    vero('ricopiato il file, il ritorno si può avviare', await p.evaluate(() => !document.querySelector('.lista button').disabled));
    await p.evaluate(() => polaris.vai('computer')); await p.waitForTimeout(1500); await p.evaluate(() => polaris.sposta(10)); await p.evaluate(() => document.querySelector('.lista button').click()); await p.waitForTimeout(1500);
    vero('Rifai l’analisi torna ad adesso', (await p.evaluate(() => polaris.stato().momento)) === 60);
    await p.evaluate(() => document.querySelector('.chi button').click()); await p.waitForTimeout(300);
    vero('Cliente toglie le righe tecniche', !(await p.evaluate(() => document.querySelector('.misura').textContent)));
  }
  if (parte === 'piano') {
    const p = await apri(390, 760);
    await p.evaluate(() => polaris.vai('piano')); await p.waitForTimeout(1500);
    for (let k = 0; k < 9; k++) {
      const c = await p.evaluate(() => { const q = [...document.querySelectorAll('.riga .fatto')].find((e) => !e.hidden); if (q) q.click(); return [!!q, document.querySelector('.frase').textContent, [...document.querySelectorAll('.riga b')].map((e) => e.textContent).join(' / ')]; });
      console.log(k, c.join(' | ')); await p.waitForTimeout(c[0] ? 3400 : 200); if (!c[0]) break;
    }
    await p.screenshot({ path: process.env.CARTELLA + '/foto/p-1.png' });
    await p.evaluate(() => polaris.vai('panoramica')); await p.waitForTimeout(1700); console.log('Panoramica:', await p.evaluate(() => document.querySelector('.frase').textContent + ' ' + document.querySelector('.perche').textContent));
    await p.screenshot({ path: process.env.CARTELLA + '/foto/p-2.png' });
    await p.evaluate(() => polaris.vai('trasferimento')); await p.waitForTimeout(1500);
    await p.evaluate(() => polaris.apri(2)); await p.waitForTimeout(900);
    await p.click('.riga[data-i="2"] .fatto2'); await p.waitForTimeout(1500); console.log('Trasferimento:', await p.evaluate(() => document.querySelector('.frase').textContent + ' ' + [...document.querySelectorAll('.riga b')].map((e) => e.textContent).join(' / ')));
    await p.evaluate(() => polaris.apri(-1)); await p.waitForTimeout(1500); await p.screenshot({ path: process.env.CARTELLA + '/foto/p-3.png' });
  }
  if (parte === 'idee') {
    const p = await apri(1320, 880);
    for (let i = 0; i < 32; i++) {
      await p.evaluate((i) => document.querySelectorAll('.idee li button')[i].click(), i); await p.waitForTimeout(1500);
      const s = await p.evaluate(() => ({ ...polaris.stato(), y: scrollY })); console.log(i + 1, await p.evaluate((i) => document.querySelectorAll('.idee li b')[i].textContent, i), '->', s.pag, s.aperta, s.y);
    }
  }
  if (parte === 'ridotto') { const p = await apri(390, 760, { reducedMotion: 'reduce' }); await p.waitForTimeout(500); await p.screenshot({ path: process.env.CARTELLA + '/foto/x-1.png' }); await p.evaluate(() => { polaris.vai('rete'); polaris.apri(1); }); await p.waitForTimeout(600); await p.screenshot({ path: process.env.CARTELLA + '/foto/x-2.png' }); }
  if (parte === 'costo') {
    const p = await apri(1320, 880);
    for (const [id, i] of [['panoramica'], ['computer'], ['computer', 2], ['wifi', 0], ['wifi', 1], ['rete', 3], ['inventario', 2], ['trasferimento', 1]]) console.log(id, i ?? '', await p.evaluate(async ([id, i]) => {
      const F = polaris.F;
      F.muto = true;
      polaris.vai(id);
      let gira = 0;
      for (let k = 0; k < 40; k++) { const t = performance.now(); polaris.passo(0.0166); gira = Math.max(gira, performance.now() - t); }
      if (i !== undefined) polaris.apri(i);
      for (let k = 0; k < 90; k++) polaris.passo(0.0166);
      const t = performance.now();
      for (let k = 0; k < 120; k++) polaris.passo(0.0166);
      const ms = (performance.now() - t) / 120;
      F.muto = false;
      return `${ms.toFixed(2)} ms a fotogramma, ${F.n.n} puntini mossi, il più lento cambiando pagina ${gira.toFixed(1)} ms`;
    }, [id, i]));
  }
  if (parte === 'senza') { for (const [i, w, h] of [[3, 390, 760], [4, 1320, 880]]) { const p = await apri(w, h); await p.evaluate(() => polaris.vai('computer')); await p.waitForTimeout(300); await p.evaluate(() => document.querySelectorAll('.capo')[2].click()); await p.waitForTimeout(500); await p.screenshot({ path: `${process.env.CARTELLA}/foto/x-${i}.png` }); console.log(await p.evaluate(() => ({ luce: !document.documentElement.classList.contains('senza-luce'), frase: document.querySelector('.frase').textContent, righe: [...document.querySelectorAll('.riga b')].map((e) => e.textContent).join(' / ') }))); } }
  console.log(parte, guai ? guai + ' da sistemare' : 'a posto');
  await b.close();
})();
