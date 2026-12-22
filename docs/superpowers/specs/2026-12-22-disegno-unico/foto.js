const { chromium } = require('playwright');
// CARTELLA=<dove ha scritto monta.mjs> node foto.js <w> <h> <prefisso> <secondi> caso… ; caso = pagina[:stella][@momento][+situazione][!cliente][~scorri]
(async () => {
  const [w, h, nome, sec, ...casi] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(process.env.DPR || 1), reducedMotion: process.env.RIDOTTO ? 'reduce' : 'no-preference' })).newPage(), errori = [];
  p.on('pageerror', (e) => errori.push(String(e.stack || e).slice(0, 400)));
  p.on('console', (m) => m.type() === 'error' && errori.push(m.text()));
  await p.goto('file://' + process.env.CARTELLA + '/anteprima.html');
  await p.waitForTimeout(600);
  await p.evaluate(() => polaris.salta());
  await p.waitForTimeout(400);
  let n = 0;
  for (const c of casi) {
    const [, pag, stella, momento, sit, cliente, scorri] = c.match(/^([a-z]+)(?::(\d))?(?:@(\d+))?(?:\+(\d))?(!)?(?:~(\d+))?$/);
    await p.evaluate(([pag, sit, cliente]) => { polaris.vai(pag); if (sit) document.querySelectorAll('.situazioni button')[+sit].click(); if (cliente) document.querySelector('.chi button').click(); }, [pag, sit, cliente]);
    await p.waitForTimeout(1600);
    await p.evaluate(([stella, momento]) => { if (momento) polaris.sposta(+momento); if (stella) polaris.apri(+stella); }, [stella, momento]);
    await p.waitForTimeout(+sec * 1000);
    if (scorri) { await p.evaluate((y) => scrollTo(0, +y), scorri); await p.waitForTimeout(300); }
    await p.screenshot({ path: `${process.env.CARTELLA}/foto/${nome}-${++n}.png` });
    console.log(nome + '-' + n, c, JSON.stringify(await p.evaluate(() => ({ largo: document.documentElement.scrollWidth - innerWidth, frase: document.querySelector('.frase').textContent }))));
  }
  console.log('errori:', [...new Set(errori)].join(' | ') || 'nessuno');
  await b.close();
})();
