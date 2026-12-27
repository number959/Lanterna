import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoScan } from '../src/demo/sample';
import { simulatedInventory } from '../src/demo/simulate';
import { analyze, renderDocument, type Scan } from '../src/engine';
import { bello, puntaDi, quadro, type Quadro } from '../src/ui/cielo/stelle';
import { quadroPiano } from '../src/ui/cielo/stelle-altre';
import { cambia, CASI, SANO } from './telefonocasi';
import { scanTelefono } from './telefonofinto';
import { rete, sicura } from './wififinto';

// Una scansione fatta dal telefono, vista qui o sul PC: le quattro stelle parlano del telefono e di quello che sa misurare.

const casa = scanTelefono({ ...demoScan, infra: { inventory: simulatedInventory(demoScan) } });
const PAGINE = ['overview', 'telefono', 'wifi', 'lan', 'internet', 'router', 'infra'] as const;
const parole = (q: Quadro) => [q.frase, q.perche, ...q.stelle.flatMap((s) => [s.nome, s.titolo, s.che, ...(s.disegno?.tipo === 'orbite' ? s.disegno.altri.map((x) => x.nome) : [])])].join('\n');

describe('una scansione del telefono', () => {
  const a = analyze(casa), q = Object.fromEntries(PAGINE.map((p) => [p, quadro(p, casa, a)])) as Record<(typeof PAGINE)[number], Quadro>;

  it('nella Panoramica il Wi-Fi ha la sua stella e la quarta è il telefono: portano alle loro pagine', () => {
    expect(q.overview.stelle.map((s) => [s.nome, s.va])).toEqual([['Internet', 'internet'], ['Wi-Fi', 'wifi'], ['Rete', 'lan'], ['Telefono', 'telefono']]);
    expect(['internet', 'wifi', 'lan', 'router', 'infra', 'telefono', 'pc'].map((p) => puntaDi(p as 'pc', casa))).toEqual([0, 1, 2, 2, 2, 3, -1]);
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

describe('la Panoramica del telefono non dice di più di quello che ha misurato', () => {
  const vista = (s: Scan, p: (typeof PAGINE)[number] = 'overview') => quadro(p, s, analyze(s));

  it('su una rete aperta, senza il permesso, il problema è la protezione', () => {
    const q = vista(CASI['rete aperta senza permesso']);
    expect(q.frase).toBe('Il Wi-Fi non ha protezione.');
    expect([q.stelle[1].tono, q.stelle[1].sotto]).toEqual(['problema', '1 problema']);
  });

  it('senza il permesso il resto va bene, e dice che cosa manca', () => {
    const q = vista(SANO), wifi = q.stelle[1];
    expect([q.frase, q.perche]).toEqual(['Quello che ho misurato va bene.', 'Da misurare: Canale.']);
    expect([wifi.tono, wifi.titolo, wifi.sotto]).toEqual(['ok', 'Quello che ho misurato va bene', 'Da misurare: Canale.']);
    const senza = vista(cambia(SANO, (s) => { delete s.wifi!.connected!.auth; }));
    expect(senza.perche).toBe('Da misurare: Canale, Protezione.');
    // Con tutto misurato resta quello di sempre.
    const bene = vista(cambia(SANO, (s) => { delete s.wifi!.error; s.wifi!.connected!.ssid = 'Casa'; s.wifi!.connected!.bssid = 'aa:bb:cc:00:00:01'; s.wifi!.networks = [rete('Casa', 36, -54, { bssid: 'aa:bb:cc:00:00:01', connected: true, widthMhz: 80, centerChannel: 42, phy: '802.11ax', security: { ...sicura('wpa3'), pmf: 'required' } })]; }));
    expect([bene.frase, bene.perche, bene.stelle[1].titolo]).toEqual(['Va tutto bene.', 'Internet, Wi-Fi, rete e telefono sono a posto.', 'Tutto bene']);
  });

  it('il motivo della protezione che manca è il permesso, non la scheda', () => {
    const p = vista(cambia(SANO, (s) => { delete s.wifi!.connected!.auth; }), 'wifi').stelle[3];
    expect([p.titolo, p.perche]).toEqual(['Non misurato', 'Manca il permesso di posizione: senza, Android nasconde il nome della rete, gli access point e le reti vicine.']);
  });

  it('se il telefono non è sul Wi-Fi la sua stella è spenta, e non c’è nessun voto', () => {
    for (const caso of ['solo dati mobili', 'niente rete', 'Wi-Fi spento', 'VPN accesa', 'misura uscita dai dati mobili']) {
      const q = vista(CASI[caso]);
      expect(q.misura, caso).not.toMatch(/Punteggio|su 100/);
      expect(q.frase, caso).not.toMatch(/tutto bene/i);
    }
    for (const caso of ['solo dati mobili', 'niente rete', 'Wi-Fi spento']) {
      const q = vista(CASI[caso]);
      expect([q.stelle[1].tono, q.stelle[1].titolo], caso).toEqual(['niente', 'Non in uso']);
      expect(q.frase, caso).toBe('Rete non misurata.');
      expect(q.perche.length, caso).toBeGreaterThan(30);
    }
    expect(vista(CASI['VPN accesa']).perche).toContain('Spegni la VPN');
  });

  it('un piano vuoto non vuol dire che la rete è in ordine, se non si è misurata', () => {
    for (const caso of ['niente rete', 'solo dati mobili', 'Wi-Fi spento', 'VPN accesa']) {
      const a = analyze(CASI[caso]), piano = quadroPiano({ ...a, plan: a.plan.filter((p) => p.severity === 'info') }, [], 0), vuoto = { ...a, plan: [] };
      expect(`${piano.frase} ${piano.perche}`, caso).not.toMatch(/niente da|Di guasto non c’è/);
      expect(quadroPiano(vuoto, [], 0), caso).toMatchObject({ frase: 'Non c’è ancora un piano.', perche: bello(a.headline) });
      expect(renderDocument(CASI[caso], vuoto), caso).not.toContain('Nessuna azione necessaria');
    }
    const a = analyze(SANO);
    expect(quadroPiano({ ...a, plan: [] }, [], 0).frase).toBe('Non c’è niente da sistemare.');
    expect(renderDocument(SANO, { ...a, plan: [] })).toContain('Nessuna azione necessaria');
  });

  it('nella Rete locale parla solo di quello che ha provato', () => {
    const q = vista(SANO, 'lan');
    expect([q.frase, q.perche]).toEqual(['La rete locale va bene.', 'Il router risponde subito. Per gli apparecchi tocca «Cerca gli apparecchi».']);
    expect(vista(cambia(SANO, (s) => { s.infra = { inventory: { subnet: '192.168.1.0/24', scanned: 253, durationMs: 9000, startedAt: s.agent.startedAt, hosts: [{ ip: '192.168.1.57', self: true }, { ip: '192.168.1.1', gateway: true, name: 'router.lan', rttMs: 4 }, { ip: '192.168.1.9', name: 'nas.lan', rttMs: 4 }, { ip: '192.168.1.8', name: 'tv.lan', rttMs: 4 }] } }; }), 'lan').perche).toBe('Il router risponde subito.');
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
    expect(q.frase).toBe('Sto analizzando telefono e rete.');
    expect(quadroVuoto('overview').stelle.map((s) => s.nome)[3]).toBe('Telefono');
  });
});
