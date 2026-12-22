// node costo.cjs: millisecondi di calcolo per fotogramma, film per film, nei momenti più pieni
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 0.25 })).newPage();
  const { build } = require(__dirname + '/../../../../core/node_modules/esbuild'), { conGas } = await import(__dirname + '/luce-gas.mjs');
  const js = (await build({ entryPoints: [__dirname + '/banco.ts'], bundle: true, format: 'iife', target: 'es2020', write: false, charset: 'utf8', plugins: [conGas] })).outputFiles[0].text;
  await p.setContent('<!doctype html><meta charset=utf8><canvas style="position:fixed;inset:0;width:100%;height:100%"></canvas>'); await p.addScriptTag({ content: js });
  const v = await p.evaluate(() => FILM.map((f, i) => [f[0], ...[6, 10, 16.4].map((t) => { costo(i, t); return +costo(i, t).toFixed(1); })]));
  for (const x of v) console.log(x.slice(1).join('  ').padEnd(18), x[0]); await b.close();
})();
