import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoScan } from '../src/demo/sample';
import { simulatedInventory } from '../src/demo/simulate';
import { analyze } from '../src/engine';
import { puntaDi, quadro, type Quadro } from '../src/ui/cielo/stelle';
import { scanTelefono } from './telefonofinto';

// Una scansione fatta dal telefono, vista qui o sul PC: le quattro stelle parlano del telefono e di quello che sa misurare.

const casa = scanTelefono({ ...demoScan, infra: { inventory: simulatedInventory(demoScan) } });
const PAGINE = ['overview', 'wifi', 'lan', 'internet', 'router', 'infra'] as const;
const parole = (q: Quadro) => [q.frase, q.perche, ...q.stelle.flatMap((s) => [s.nome, s.titolo, s.che, ...(s.disegno?.tipo === 'orbite' ? s.disegno.altri.map((x) => x.nome) : [])])].join('\n');

describe('una scansione del telefono', () => {
  const a = analyze(casa), q = Object.fromEntries(PAGINE.map((p) => [p, quadro(p, casa, a)])) as Record<(typeof PAGINE)[number], Quadro>;

  it('nella Panoramica la quarta stella è il Wi-Fi, e porta alla sua pagina', () => {
    expect(q.overview.stelle.map((s) => s.nome)).toEqual(['Internet', 'Sicurezza', 'Rete', 'Wi-Fi']);
    expect(q.overview.stelle[3].va).toBe('wifi');
    expect(['internet', 'router', 'lan', 'infra', 'wifi', 'pc'].map((p) => puntaDi(p as 'pc', casa))).toEqual([0, 1, 2, 2, 3, -1]);
    // Sul PC restano le sue.
    expect(quadro('overview', demoScan, analyze(demoScan)).stelle.map((s) => s.nome)).toEqual(['Internet', 'Sicurezza', 'Rete', 'Computer']);
    expect(puntaDi('pc', demoScan)).toBe(3);
  });

  it('quello che un telefono non può misurare dice dove si misura, e non manca all’appello', () => {
    const [, , difese, accessi] = q.router.stelle;
    expect([difese.titolo, accessi.titolo, q.lan.stelle[2].titolo]).toEqual(['Solo sul PC', 'Solo sul PC', 'Solo sul PC']);
    // Qui «PC» è proprio il computer: non diventa «telefono» come nelle altre frasi.
    for (const s of [difese, accessi, q.lan.stelle[2]]) expect(s.perche).toMatch(/\bPC\b/);
    for (const p of PAGINE) expect(q[p].perche).not.toMatch(/Da misurare:.*(Difese|Accessi|Switch)/i);
  });

  it('i disegni dicono chi ha misurato, se non è il dispositivo su cui si guardano', () => {
    expect(q.wifi.stelle[0].disegno).toMatchObject({ tipo: 'segnale', chi: 'telefono' });
    expect(quadro('wifi', demoScan, analyze(demoScan)).stelle[0].disegno).not.toHaveProperty('chi');
  });

  it('nessuna frase di queste pagine chiama computer il telefono', () => {
    for (const p of PAGINE) {
      const t = parole(q[p]).replace(/Solo sul PC|Polaris sul PC da proteggere|a un PC attaccato con il cavo: qui serve Polaris per Windows/g, '');
      expect(t.match(/.*(questo PC|il PC|\bcomputer\b|Windows).*/i)?.[0], p).toBeUndefined();
    }
    expect(parole(q.lan)).toContain('questo telefono');
  });
});

describe('durante l’analisi, nell’app', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('le stelle solo del PC non restano ad aspettare', async () => {
    vi.resetModules();
    vi.stubGlobal('window', Object.assign(new EventTarget(), { PolarisTelefono: {} }));
    const { quadroAttesa, quadroVuoto } = await import('../src/ui/cielo/stelle');
    const q = quadroAttesa('router', [{ id: 'router', label: 'Router', state: 'running' }]);
    expect(q.stelle.map((s) => s.titolo)).toEqual(['Sto misurando', 'Sto misurando', 'Solo sul PC', 'Solo sul PC']);
    expect(q.frase).toBe('Sto analizzando la rete.');
    expect(quadroVuoto('overview').stelle.map((s) => s.nome)[3]).toBe('Wi-Fi');
  });
});
