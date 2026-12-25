import { describe, expect, it } from 'vitest';
import { analyze, type Inventory, type Scan } from '../src/engine';
import { quadro } from '../src/ui/cielo/stelle';
import { cambia, CASI, TELEFONO } from './telefonocasi';

// Quello che il telefono non ha potuto leggere non è «a posto»: lo devono dire la Panoramica, le sue stelle e la Rete locale.

/** Una rete dove tutto quello che si misura va bene. */
const sana = (s: Scan) => {
  s.gateway = { ip: '192.168.1.1', ping: { target: '192.168.1.1', sent: 20, received: 20, avgMs: 4, maxMs: 9, jitterMs: 1, method: 'icmp' }, ports: [{ port: 23, service: 'telnet', open: false }], upnp: { found: false, igd: false, devices: [] } };
  s.internet = { targets: [{ target: '1.1.1.1', label: 'Cloudflare', sent: 20, received: 20, avgMs: 12, maxMs: 20, jitterMs: 1, method: 'icmp' }], traceroute: [{ ttl: 1, ip: '192.168.1.1', rttMs: 4 }], traceTarget: '1.1.1.1', mtu: { mtu: 1500, method: 'icmp' }, http: [{ url: 'https://www.google.com/generate_204', ok: true, status: 204, timeMs: 90 }] };
  s.dns = { system: [{ server: '192.168.1.1', ok: true, timeMs: 9 }], public: [{ server: '1.1.1.1', ok: true, timeMs: 12 }] };
  delete s.infra;
  if (s.wifi) delete s.wifi.survey;
};
const cerca = (...hosts: Inventory['hosts']) => (s: Scan) => { sana(s); s.infra = { inventory: { subnet: '192.168.1.0/24', startedAt: '2026-12-25T15:03:00+01:00', durationMs: 9000, scanned: 254, hosts: [{ ip: '192.168.1.57', self: true }, ...hosts] } }; };
const di = (p: 'overview' | 'wifi' | 'lan' | 'router', s: Scan) => quadro(p, s, analyze(s));

describe('quello che il telefono non ha misurato', () => {
  it('senza il permesso di posizione la Panoramica e la stella del Wi-Fi non dicono che va tutto bene', () => {
    const s = cambia(CASI['permesso negato'], sana), q = di('overview', s), wifi = q.stelle[3];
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
    expect(di('lan', s).stelle[0].sotto).toBe('Questo telefono non è collegato al Wi-Fi.');
    // Collegato al Wi-Fi ma con le misure uscite da un'altra strada: il router non c'entra.
    const fuori = CASI['misura uscita dai dati mobili'];
    expect(di('router', fuori).perche).toBe('Il telefono sta usando i dati mobili: spegnili e ripeti l’analisi.');
    expect(di('router', cambia(fuori, (x) => { x.errors[0].message = 'Il telefono sta usando una VPN: spegnila e ripeti l\'analisi'; })).stelle[1].sotto).toBe('Il telefono sta usando una VPN: spegnila e ripeti l’analisi.');
    const muto = cambia(s, (x) => { x.adapters = []; delete x.gateway; x.errors = [{ probe: 'rete', message: 'Android non ha ancora detto come è collegato il telefono: riprova tra qualche secondo' }]; });
    expect(di('lan', muto).stelle[0].sotto).toBe('Android non ha ancora detto come è collegato il telefono: riprova tra qualche secondo.');
  });

  it('con un cavo la stella del Wi-Fi resta spenta, anche se qui attorno ci sono reti', () => {
    expect(di('overview', cambia(CASI.cavo, sana)).stelle[3]).toMatchObject({ tono: 'niente', titolo: 'Non in uso' });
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
