import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clinicScan } from '../src/demo/clinic';
import { demoScan } from '../src/demo/sample';
import { analyze } from '../src/engine';
import { FOGLI, fogliDi, titoloDi, via } from '../src/ui/cielo/fogli';
import type { ViewProps } from '../src/ui/views';
import { scanTelefono } from './telefonofinto';

// Le schede e le prove dell'interfaccia sul telefono: titoli e collegamenti, conferma in più del test di velocità, monitor nascosto.

const STATO = { modello: 'Prova P1', android: '16', api: 36, versione: '0.15.0', posizione: 'precisa', chiedibile: true, posizioneAccesa: true, rete: 'wifi', predefinita: 'wifi', misurata: false };
const finto = (stato: object | string = STATO) => ({ stato: () => (typeof stato === 'string' ? stato : JSON.stringify({ ...STATO, ...stato })), schermoAcceso: vi.fn() });
let ponte: ReturnType<typeof finto> | undefined;
const entra = (p: typeof ponte) => {
  ponte = p;
  vi.resetModules();
  vi.stubGlobal('window', Object.assign(new EventTarget(), { PolarisTelefono: p, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false, visibilityState: 'visible', activeElement: null, body: {}, documentElement: { classList: { toggle() {}, add() {}, remove() {}, contains: () => false } } }));
};
beforeEach(() => entra(finto()));
afterEach(() => vi.unstubAllGlobals());

describe('schede e collegamenti', () => {
  it('nessun titolo parla del PC, e i collegamenti valgono con tutt’e due i nomi', async () => {
    const { pagineDi } = await import('../src/ui/telefono');
    for (const s of [demoScan, clinicScan]) {
      const scan = scanTelefono(s), p = { scan, analysis: analyze(scan), live: true } as unknown as ViewProps;
      for (const pagina of pagineDi(scan).filter((x): x is keyof typeof FOGLI => x in FOGLI)) for (const f of fogliDi(p, pagina)) expect(titoloDi(f, p), pagina).not.toMatch(/\bPC\b|Windows/);
    }
    expect(via('Rete locale > Risposta > Tratto telefono → router: 3 ms')).toEqual(via('Rete locale > Risposta > Tratto PC → router: 3 ms'));
    expect(via('Rete locale > Risposta > Tratto telefono → router')).toBeDefined();
  });
});

describe('test di velocità su una rete a consumo', () => {
  it('si dice il perché, e nel dubbio si chiede', async () => {
    const { consumo, leggiStato } = await import('../src/ui/telefono');
    expect(consumo(undefined)).toBeUndefined(); // sul PC non cambia niente
    expect(consumo(leggiStato())).toBeUndefined();
    entra(finto({ misurata: true }));
    const uno = await import('../src/ui/telefono');
    expect(uno.consumo(uno.leggiStato())).toContain('a consumo');
    entra(finto({ predefinita: 'mobile' }));
    const due = await import('../src/ui/telefono');
    expect(due.consumo(due.leggiStato())).toContain('dati mobili');
    entra(finto('rotto'));
    const tre = await import('../src/ui/telefono');
    expect(tre.consumo(tre.leggiStato())).toContain('non sa');
  });
  it('i MB della conferma sono la somma di quelli del consenso', async () => {
    vi.doMock('../src/ui/modale', () => ({ Modale: ({ children }: { children: unknown }) => createElement('div', null, children as never) }));
    entra(finto({ misurata: true }));
    const { CONSENT_TEXT, ConsentDialog } = await import('../src/ui/speedtest');
    const html = renderToStaticMarkup(createElement(ConsentDialog, { onCancel() {}, onAccept() {} }));
    const [, giu, su] = CONSENT_TEXT.join(' ').match(/(\d+) MB in download e (\d+) MB in upload/)!;
    expect(html).toContain(`fino a circa ${+giu + +su} MB`);
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    entra(undefined);
    const pc = await import('../src/ui/speedtest');
    expect(renderToStaticMarkup(createElement(pc.ConsentDialog, { onCancel() {}, onAccept() {} })).match(/type="checkbox"/g)).toHaveLength(1);
    vi.doUnmock('../src/ui/modale');
  });
});

describe('il Monitor quando le misure uscirebbero dai dati mobili', () => {
  it('riceve la frase dell’agente, da mostrare nella pagina', async () => {
    const { ping } = await import('../src/ui/api');
    const di = (status: number, corpo: object) => vi.stubGlobal('fetch', async () => new Response(JSON.stringify(corpo), { status }));
    di(422, { error: 'Il telefono sta usando i dati mobili' });
    await expect(ping('gateway')).rejects.toThrow('Il telefono sta usando i dati mobili');
    di(404, {});
    expect(await ping('gateway')).toBeUndefined();
    di(200, { ms: null });
    expect(await ping('gateway')).toBeNull();
  });
});
