// node foto.cjs <uscita.png> <film: 1,2,3 o 1-10> <secondi: 1,3,6…> [WxH] [colonne]
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs');
const [, , esce, quali, quando, misura = '390x844', dpr = '1'] = process.argv, [w, h] = misura.split('x').map(Number);
const nn = quali.split(',').flatMap((q) => { const [a, b] = q.split('-').map(Number); return Array.from({ length: (b || a) - a + 1 }, (_, i) => a + i); });
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +dpr })).newPage();
  p.on('pageerror', (e) => console.log('ERRORE', String(e.stack || e).slice(0, 400))); p.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text().slice(0, 300)));
  const { build } = require(__dirname + '/../../../../core/node_modules/esbuild'), { conGas } = await import(__dirname + '/luce-gas.mjs');
  const js = (await build({ entryPoints: [__dirname + '/banco.ts'], bundle: true, format: 'iife', target: 'es2020', write: false, charset: 'utf8', plugins: [conGas] })).outputFiles[0].text;
  await p.setContent(`<!doctype html><meta charset=utf8><style>body{margin:0;background:#020a18}canvas{position:fixed;inset:0;width:100%;height:100%}</style><canvas></canvas>`);
  await p.addScriptTag({ content: js });
  const dir = fs.mkdtempSync(__dirname + '/f-'), v = [];
  for (const n of nn) for (const t of quando.split(',')) { const T = t === 'posa' ? await p.evaluate((i) => FILM[i][1], n - 1) : +t, f = `${dir}/${n}-${t}.png`, d = await p.evaluate(([i, t]) => { const m = foto(i, t); return [m, document.querySelector('canvas').toDataURL('image/png')]; }, [n - 1, T]); fs.writeFileSync(f, Buffer.from(d[1].split(',')[1], 'base64')); v.push(f); }
  await b.close();
  execFileSync('python3', ['-c', `
import sys
from PIL import Image, ImageDraw
v=sys.argv[4:]; col=int(sys.argv[2]); W=int(sys.argv[3]); im=[Image.open(f).convert('RGB') for f in v]; H=round(W*im[0].height/im[0].width); r=-(-len(v)//col)
o=Image.new('RGB',(col*(W+4),r*(H+4)),(40,40,40))
for i,m in enumerate(im):
    m=m.resize((W,H),Image.LANCZOS); d=ImageDraw.Draw(m); d.text((5,3),v[i].split('/')[-1][:-4],fill=(255,220,120)); o.paste(m,((i%col)*(W+4),(i//col)*(H+4)))
o.save(sys.argv[1])`, esce, String(quando.split(',').length), String(w > h ? 330 : 190), ...v]);
  fs.rmSync(dir, { recursive: true });
})();
