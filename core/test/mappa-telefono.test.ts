import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clinicScan } from '../src/demo/clinic';
import { demoScan } from '../src/demo/sample';
import { simulatedInventory } from '../src/demo/simulate';
import { analyze, buildNetworkMap } from '../src/engine';
import type { Scan } from '../src/engine';
import { isoTop } from '../src/ui/isoart';
import { buildScene, frameView, fuoriVista, primaVista, spaceMap, toScreen, union } from '../src/ui/netmap-iso';
import { TELEFONO } from './telefonocasi';
import { scanTelefono } from './telefonofinto';

// La mappa a tutto schermo sul telefono: si apre dove si legge, e dice quanti apparecchi restano fuori.

const telefono = (s: Scan) => scanTelefono({ ...s, infra: { inventory: simulatedInventory(s) } });
const scena = (s: Scan) => {
  const map = spaceMap(buildNetworkMap(s, analyze(s)));
  return { map, scene: buildScene(map, isoTop) };
};

describe('la prima vista a tutto schermo', () => {
  for (const [nome, s] of [['casa', demoScan], ['clinica', clinicScan]] as const)
    for (const [w, h] of [[332, 440], [360, 560], [390, 660], [412, 730], [844, 260]])
      it(`${nome}, ${w}×${h}: i nomi sono di almeno 11 pixel, e si vede il router o chi misura`, () => {
        const { map, scene } = scena(telefono(s)), v = primaVista(map, scene, frameView(scene.bounds, { x0: 14, y0: 14, x1: w - 14, y1: h - 30 }, 0.08, 1.3), w, h);
        // Il carattere più piccolo della mappa è quello degli indirizzi: 11 pixel a grandezza 1.
        expect(v.k * 11).toBeGreaterThanOrEqual(11);
        expect(fuoriVista(scene.nodes.filter((n) => n.n.gateway || n.n.self), v, w, h)).toBeLessThan(2);
        // Con la clinica, 28 apparecchi, il router da solo ne mostrerebbe 4.
        expect(scene.nodes.length - fuoriVista(scene.nodes, v, w, h)).toBeGreaterThanOrEqual(7);
        // Quelli che si vedono interi stanno al centro, non tutti in fondo sotto mezzo schermo vuoto.
        const { x0, y0, x1, y1 } = union(scene.nodes.map((s) => s.box).filter((b) => v.x + b.x0 * v.k >= 0 && v.x + b.x1 * v.k <= w && v.y + b.y0 * v.k >= 0 && v.y + b.y1 * v.k <= h));
        const [sx, su] = toScreen(v, [x0, y0]), [dx, giu] = toScreen(v, [x1, y1]);
        expect(Math.abs(su - (h - giu))).toBeLessThan(60); // la linea verso il router può sporgere sotto di loro
        expect(Math.abs(sx - (w - dx))).toBeLessThan(30);
      });
  it('chi misura, il suo access point e il router si vedono insieme', () => {
    const { map, scene } = scena(telefono(demoScan)), v = primaVista(map, scene, frameView(scene.bounds, { x0: 14, y0: 14, x1: 376, y1: 630 }, 0.08, 1.3), 390, 660);
    for (const s of scene.nodes.filter((s) => s.n.self || s.n.gateway || s.n.kind === 'ap')) {
      const [x, y] = toScreen(v, s.p);
      expect(x > 0 && x < 390 && y > 0 && y < 660, s.n.id).toBe(true);
    }
  });
  it('se tutto entra a grandezza naturale, si vede tutto', () => {
    const { map, scene } = scena(telefono(demoScan)), fit = frameView(scene.bounds, { x0: 0, y0: 0, x1: 4000, y1: 4000 }, 0.08, 1.3);
    expect(primaVista(map, scene, fit, 4000, 4000)).toBe(fit);
    expect(fuoriVista(scene.nodes, fit, 4000, 4000)).toBe(0);
  });
  it('fuori è chi non si vede: spostata la mappa, sono tutti', () => {
    const { scene } = scena(telefono(demoScan));
    expect(fuoriVista(scene.nodes, { k: 1, x: 9000, y: 0 }, 390, 600)).toBe(scene.nodes.length);
  });
});

describe('la mappa nella pagina del telefono', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('window', Object.assign(new EventTarget(), { PolarisTelefono: {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) }));
  });
  afterEach(() => vi.unstubAllGlobals());
  const disegna = async (props: object) => {
    const { NetMap } = await import('../src/ui/netmap');
    return renderToStaticMarkup(createElement(NetMap, props as never));
  };

  it('il dito fa scorrere la pagina, e c’è il tutto schermo; le frasi dicono «questo telefono»', async () => {
    const s = telefono(demoScan), html = await disegna({ scan: s, analysis: analyze(s) });
    expect(html).toMatch(/class="netmap dito"/);
    expect(html).toContain('A tutto schermo');
    // Le altre frasi della mappa (il nome della rete, le note) sono del motore, e hanno le loro prove.
    expect(html).toContain('class="nm-you">questo telefono<');
    expect(html).not.toMatch(/nm-you">questo PC|\(questo PC\)|Ctrl|rotella/);
  });
  it('una mappa del PC aperta sul telefono resta quella del PC, e la videoguida non ha comandi', async () => {
    const html = await disegna({ scan: demoScan, analysis: analyze(demoScan), compact: true });
    expect(html).toMatch(/class="netmap compact dito"/);
    expect(html).toContain('questo PC');
    expect(html).not.toContain('A tutto schermo');
  });
  it('sul PC largo non cambia niente', async () => {
    vi.stubGlobal('window', Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) }));
    const html = await disegna({ scan: demoScan, analysis: analyze(demoScan) });
    expect(html).toMatch(/class="netmap"/);
    expect(html).not.toContain('A tutto schermo');
  });
});

describe('da chi arriva il Wi-Fi: dal telefono il MAC del router non si legge', () => {
  const con = (...nomi: string[]) => {
    const s: Scan = structuredClone(TELEFONO);
    s.infra = { inventory: { subnet: '192.168.1.0/24', startedAt: s.agent.startedAt, durationMs: 9000, scanned: 254, hosts: [
      { ip: '192.168.1.57', self: true, name: 'Pixel 9' }, { ip: '192.168.1.1', gateway: true, name: 'router.lan', rttMs: 4 }, ...nomi.map((name, i) => ({ ip: `192.168.1.${i + 60}`, name, rttMs: 5 })),
    ] } };
    const m = buildNetworkMap(s, analyze(s)), io = m.nodes.find((n) => n.self)!, wifi = m.links.find((l) => l.kind === 'wifi' && (l.from === io.id || l.to === io.id))!;
    return { ap: m.nodes.filter((n) => n.kind === 'ap').map((n) => n.label), da: m.nodes.find((n) => n.id === (wifi.from === io.id ? wifi.to : wifi.from))! };
  };

  it('in una casa con il solo router non compare un access point che non c’è', () => {
    const { ap, da } = con('stampante');
    expect(ap).toEqual([]);
    expect(da.gateway).toBe(true);
    expect(da.reasons.join(' ')).toMatch(/può essere un access point separato: dal telefono non si distingue/);
  });

  it('con un solo access point riconosciuto arriva da lui; con due è uno dei due, e si dice che non si sa quale', () => {
    const uno = con('ap-piano1');
    expect([uno.ap, uno.da.label]).toEqual([['ap-piano1'], 'ap-piano1']);
    expect(uno.da.reasons.join(' ')).toMatch(/può essere il router: dal telefono non si distingue/);
    const due = con('ap-piano1', 'ap-piano2');
    expect([due.da.inferred, due.da.reasons.join(' ')]).toEqual([true, expect.stringMatching(/è uno degli access point trovati, ma dal telefono non si distingue quale/)]);
  });
});
