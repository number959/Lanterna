// node scatti.cjs: una fotografia 3:4 per film, al suo momento migliore, e l'elenco con nomi e frasi
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const su = path.dirname(__dirname);
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await (await b.newContext({ viewport: { width: 360, height: 480 }, deviceScaleFactor: 1.5 })).newPage();
  p.on('pageerror', (e) => console.log('ERRORE', String(e.stack || e).slice(0, 400)));
  const { build } = require(su + '/../../../../core/node_modules/esbuild'), { conGas } = await import(su + '/luce-gas.mjs');
  const js = (await build({ entryPoints: [su + '/banco.ts'], bundle: true, format: 'iife', target: 'es2020', write: false, charset: 'utf8', plugins: [conGas] })).outputFiles[0].text;
  await p.setContent('<!doctype html><meta charset=utf8><style>body{margin:0;background:#020a18}canvas{position:fixed;inset:0;width:100%;height:100%}</style><canvas></canvas>'); await p.addScriptTag({ content: js });
  const g = await p.evaluate(() => GRUPPI); fs.writeFileSync(__dirname + '/elenco.json', JSON.stringify(g, null, 1));
  const dir = fs.mkdtempSync(__dirname + '/s-'); let n = 0;
  for (const f of g.flatMap((x) => x.film)) { n++; const d = await p.evaluate(([i, t]) => { foto(i, t, false); return document.querySelector('canvas').toDataURL('image/png'); }, [n - 1, f.posa]); fs.writeFileSync(`${dir}/${String(n).padStart(2, '0')}.png`, Buffer.from(d.split(',')[1], 'base64')); }
  await b.close();
  execFileSync('python3', ['-c', `
import sys,glob,os
from PIL import Image
for f in sorted(glob.glob(sys.argv[1]+'/*.png')): Image.open(f).convert('RGB').save(os.path.join(sys.argv[2],os.path.basename(f)[:-3]+'webp'),quality=84,method=6)`, dir, __dirname + '/uscita/foto']);
  fs.rmSync(dir, { recursive: true });
})();
