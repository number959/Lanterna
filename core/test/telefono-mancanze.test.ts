import { describe, expect, it } from 'vitest';
import { analyze, type Inventory, type Scan } from '../src/engine';
import { quadro } from '../src/ui/cielo/stelle';
import { cambia, CASI, STA_BENE, TELEFONO } from './telefonocasi';

// Quello che il telefono non ha potuto leggere non è «a posto»: lo devono dire la Panoramica, le sue stelle e la Rete locale.

/** Una rete e un telefono dove tutto quello che si misura va bene. */
const sana = (s: Scan) => {
  s.gateway = { ip: '192.168.1.1', ping: { target: '192.168.1.1', sent: 20, received: 20, avgMs: 4, maxMs: 9, jitterMs: 1, method: 'icmp' }, ports: [{ port: 23, service: 'telnet', open: false }], upnp: { found: false, igd: false, devices: [] } };
  s.internet = { targets: [{ target: '1.1.1.1', label: 'Cloudflare', sent: 20, received: 20, avgMs: 12, maxMs: 20, jitterMs: 1, method: 'icmp' }], traceroute: [{ ttl: 1, ip: '192.168.1.1', rttMs: 4 }], traceTarget: '1.1.1.1', mtu: { mtu: 1500, method: 'icmp' }, http: [{ url: 'https://www.google.com/generate_204', ok: true, status: 204, timeMs: 90 }] };
  s.dns = { system: [{ server: '192.168.1.1', ok: true, timeMs: 9 }], public: [{ server: '1.1.1.1', ok: true, timeMs: 12 }] };
  delete s.infra;
  s.phone = STA_BENE;
  if (s.wifi) delete s.wifi.survey;
};
const cerca = (...hosts: Inventory['hosts']) => (s: Scan) => { sana(s); s.infra = { inventory: { subnet: '192.168.1.0/24', startedAt: '2026-12-25T15:03:00+01:00', durationMs: 9000, scanned: 254, hosts: [{ ip: '192.168.1.57', self: true }, ...hosts] } }; };
const di = (p: 'overview' | 'internet' | 'wifi' | 'lan' | 'router', s: Scan) => quadro(p, s, analyze(s));

describe('quello che il telefono non ha misurato', () => {
  it('senza il permesso di posizione la Panoramica e la stella del Wi-Fi non dicono che va tutto bene', () => {
    const s = cambia(CASI['permesso negato'], sana), q = di('overview', s), wifi = q.stelle[1];
    expect(di('wifi', s).stelle.filter((x) => x.titolo === 'Non misurato').map((x) => x.nome)).toContain('Protezione');
    expect(q.frase).toBe('Quello che ho misurato va bene.');
    expect(q.perche).toContain('Protezione');
    expect([wifi.titolo, wifi.sotto]).toEqual(['Quello che ho misurato va bene', expect.stringContaining('Protezione')]);
  });

  it('con i soli dati mobili non c’è un voto, e ogni stella dice che il telefono non è collegato al Wi-Fi', () => {
    const s = CASI['solo dati mobili'], q = di('overview', s);
    expect(q.frase).toBe('Rete non misurata.');
    expect(q.perche).toContain('Collegalo al Wi-Fi da controllare');
    expect(q.misura).not.toMatch(/Punteggio/);
    for (const x of [...q.stelle.slice(1), ...di('lan', s).stelle, ...di('router', s).stelle]) expect(x.sotto, x.nome).not.toMatch(/Il router non/);
    expect(di('lan', s).stelle[0].sotto).toMatch(/^Il telefono non è collegato al Wi-Fi/);
    // Collegato al Wi-Fi ma con le misure uscite dai dati mobili: il router non c'entra.
    expect(di('router', CASI['misura uscita dai dati mobili']).perche).toMatch(/^Il telefono sta usando i dati mobili/);
  });

  it('quando le misure non partono anche Internet dice perché, e il cavo che non c’è non è «da misurare»', () => {
    for (const [caso, perche] of [['VPN accesa', /VPN/], ['misura uscita dai dati mobili', /dati mobili/], ['Android non dice da dove esce', /Android non dice/], ['rete cambiata a metà', /la rete è cambiata/], ['niente rete', /non è collegato/]] as const) {
      for (const x of di('internet', CASI[caso]).stelle.slice(0, 3)) expect(x.sotto, `${caso}: ${x.nome}`).toMatch(perche);
      expect(di('lan', CASI[caso]).stelle[1].titolo, caso).toBe('Nessun cavo in uso');
    }
  });

  it('con un adattatore di rete via cavo non parla di Windows', () => {
    const cavi = di('lan', cambia(CASI.cavo, (s) => { sana(s); delete s.adapters[0].linkMbps; })).stelle[1];
    expect([cavi.titolo, cavi.sotto]).toEqual(['Non misurato', 'Il cavo è in uso, ma Android non dice a che velocità va.']);
  });

  it('con un cavo la stella del Wi-Fi resta spenta, anche se qui attorno ci sono reti', () => {
    const q = di('overview', cambia(CASI.cavo, (s) => { sana(s); s.adapters[0].linkMbps = 1000; }));
    expect(q.stelle[1]).toMatchObject({ tono: 'niente', titolo: 'Non in uso' });
    expect(q.perche).toBe('Internet, rete e telefono sono a posto.');
  });

  it('se Android non ha detto come sta il telefono, la sua stella è spenta e la Panoramica lo dice', () => {
    const s = cambia(CASI['permesso negato'], (x) => { sana(x); delete x.phone; x.errors = CASI['telefono non letto'].errors; }), q = di('overview', s);
    expect(q.stelle[3]).toMatchObject({ tono: 'niente', titolo: 'Non misurato', sotto: 'Android non ha detto come sta il telefono: ripeti l’analisi.' });
    expect(q.frase).toBe('Quello che ho misurato va bene.');
    expect(q.perche).toMatch(/^Da misurare: Telefono/);

  });

  it('la Rete locale parla degli apparecchi solo dopo averli cercati, e mai dei cavi', () => {
    const prima = di('lan', cambia(TELEFONO, sana));
    expect(prima.frase).toBe('La rete locale va bene.');
    expect(prima.perche).toMatch(/^Il router risponde subito\. .*«Cerca gli apparecchi»/);
    const dopo = di('lan', cambia(TELEFONO, cerca({ ip: '192.168.1.1', gateway: true, rttMs: 3 }, { ip: '192.168.1.9', rttMs: 3 })));
    expect(dopo.perche).toBe('Il router risponde subito.');
    expect(dopo.stelle[3]).toMatchObject({ tono: 'ok', titolo: 'Ce ne sono 2' });
  });

  it('se non si è fatto trovare nessuno non è un successo: la rete può tenere gli apparecchi separati', () => {
    for (const [hosts, titolo] of [[[], 'Nessuno trovato'], [[{ ip: '192.168.1.1', gateway: true, rttMs: 3 }], 'C’è solo il router']] as const) {
      const q = di('lan', cambia(TELEFONO, cerca(...hosts))), x = q.stelle[3];
      expect([x.titolo, x.tono]).toEqual([titolo, 'niente']);
      expect(x.perche).toContain('separati');
      expect(q.perche).not.toMatch(/Da misurare/);
      expect(q.stelle.map((y) => y.sotto).join()).not.toMatch(/Rispondono tutti/);
    }
  });
});
