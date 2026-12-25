import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { analyze, type Scan } from '../src/engine';
import { momento, type MomentoVivo } from '../src/engine/diretta';
import type { ViewProps } from '../src/ui/views';
import { cambia, CASI, sbagliate, senzaHtml, TELEFONO } from './telefonocasi';
import { film, MIA, T0, volte } from './wififinto';

// La stessa pagina dentro l'app Android: con il ponte del telefono al suo posto le schede dicono «telefono», e non chiedono cose che là non si possono fare.

const errore = console.error;
let riepilogo: ViewProps['monitor']['riepilogo'];
beforeAll(async () => {
  vi.stubGlobal('window', { PolarisTelefono: {}, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, setTimeout, clearTimeout });
  vi.spyOn(console, 'error').mockImplementation((...a) => void (/useLayoutEffect/.test(String(a[0])) || errore(...a)));
  riepilogo = (await import('../src/ui/monitor')).riepiloga([]);
});
afterAll(() => (vi.unstubAllGlobals(), void vi.restoreAllMocks()));

const niente = () => {}, si = () => true;
const props = (scan: Scan, altro: Partial<ViewProps> = {}): ViewProps => ({
  scan, analysis: analyze(scan), go: niente, live: true, source: 'agent', setInfra: niente, mergeInfra: si, addBench: si, addSpace: si, addCerts: si, addCrashes: si, addProcs: si, addThreats: si, addWin11: si, addSurvey: si, setSurvey: niente, addSpeed: si, patchPc: niente,
  assessment: { answers: {}, readOnly: false, set: niente, reset: niente }, monitor: { live: true, running: false, samples: [], riepilogo, tick: 0, start: niente, pause: niente, reset: niente }, ...altro,
} as ViewProps);
/** Tutte le schede che il telefono apre, tranne la Guida, che parla anche dei PC. */
const SCHEDE = {
  overview: ['giudizi', 'errori'], wifi: ['fermo', 'stanze', 'access-point', 'spettro', 'reti', 'collegamento'], lan: ['mappa', 'traffico', 'tratto', 'in-uso', 'schede', 'vlan', 'inventario', 'vicini'], internet: ['latenza', 'percorso', 'dns', 'velocita'],
  router: ['router', 'servizi', 'upnp'], infra: ['regole', 'vlan', 'segmentazione', 'certificati', 'autovalutazione'], plan: ['piano'], monitor: ['monitor'],
} as const;
/** Qui le parole sono giuste: il tipo di un apparecchio nella legenda della mappa, i PC della domanda sulla rete ospiti, e perché i MAC mancano. */
const GIUSTE = /^\s*PC\s*$|non raggiunge PC, server|Il MAC e il produttore non ci sono/;

describe('le pagine dentro l’app del telefono', () => {
  it('nessuna scheda chiama PC il telefono o chiede cose impossibili', async () => {
    const { FOGLI } = await import('../src/ui/cielo/fogli'), testi: string[] = [];
    const viste = [...Object.entries(CASI).slice(0, 14).map(([nome, s]) => [nome, props(s)] as const), ['da un file', props(TELEFONO, { live: false, source: 'file' })] as const];
    for (const [nome, p] of viste)
      for (const [pagina, schede] of Object.entries(SCHEDE)) for (const id of schede as readonly string[]) {
        const f = FOGLI[pagina as keyof typeof SCHEDE].find((x) => x.id === id);
        expect(f, `${nome}: ${pagina} ${id}`).toBeDefined();
        if (!f!.se || f!.se(p)) testi.push(...senzaHtml(renderToStaticMarkup(createElement(f!.C, p))));
      }
    expect(testi.length).toBeGreaterThan(5000);
    expect(sbagliate(testi.filter((t) => !GIUSTE.test(t)))).toEqual([]);
  }, 60_000);

  it('ogni azione del piano si apre su passi che un telefono può fare', async () => {
    const { PassiAzione } = await import('../src/ui/views'), testi: string[] = [];
    for (const scan of [CASI.Casa, CASI.Clinica, TELEFONO]) for (const p of analyze(scan).plan) testi.push(...senzaHtml(renderToStaticMarkup(createElement(PassiAzione, { azione: p.action, scan, live: true, go: niente }))));
    expect(testi.length).toBeGreaterThan(200);
    expect(sbagliate(testi)).toEqual([]);
  });

  it('la misura di una stanza dura 30 secondi e dice come tenere il telefono', async () => {
    const { WifiMapCard } = await import('../src/ui/wifimap');
    const t = renderToStaticMarkup(createElement(WifiMapCard, props(TELEFONO)));
    expect(t).toContain('per circa 30 secondi Polaris legge il segnale che il telefono riceve');
    expect(t).toContain('Tieni il telefono sempre allo stesso modo');
    expect(t).toContain('si confrontano solo misure fatte con lui');
    expect(t).not.toMatch(/15 secondi|>10 s</);
  });

  it('il Wi-Fi in diretta spiega i gradini e una ricerca negata da Android', async () => {
    const { ValoriVivi } = await import('../src/ui/cielo/valori-vivi');
    const l = film(volte(8, {})), m = momento(l, [MIA], T0, undefined, 'telefono') as MomentoVivo;
    const vede = (i: number, x: MomentoVivo) => renderToStaticMarkup(createElement(ValoriVivi, { i, momenti: [x], tecnico: true, agente: true }));
    expect(vede(0, m)).toContain('circa ogni 3 secondi');
    expect(vede(1, { ...m, cercaNo: 'Android ne concede quattro ogni due minuti' })).toContain('L’elenco delle reti è quello di prima: Android ne concede quattro ogni due minuti.');
    expect(sbagliate([0, 1, 2, 3].flatMap((i) => senzaHtml(vede(i, m))))).toEqual([]);
  });

  it('nella Guida le misure e le azioni della rete hanno le parole del telefono; quelle di un PC restano da consultare', async () => {
    const { GuideView } = await import('../src/ui/guides');
    const t = renderToStaticMarkup(createElement(GuideView, props(TELEFONO, { focus: 'tab:misure' }))).replace(/&#x27;/g, "'");
    expect(t).toContain('Android dà l\'elenco solo con il permesso di posizione precisa');
    expect(t).toContain('Ripeti il test di velocità vicino al router');
    expect(t).not.toContain('Ripeti il test di velocità con il cavo');
    expect(t).toContain('Libera spazio sul disco');
  });

  it('senza il nome della rete la mappa delle stanze non si mescola con quella di un altro cliente', async () => {
    const { WifiMapCard } = await import('../src/ui/wifimap');
    expect(renderToStaticMarkup(createElement(WifiMapCard, props(cambia(CASI['permesso negato'], (s) => { delete s.wifi!.survey; }))))).toContain('le stanze restano solo nel rapporto');
  });
});
