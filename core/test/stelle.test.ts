import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyze, type Finding, type Scan } from '../src/engine';
import { clinicScan } from '../src/demo/clinic';
import { demoScan } from '../src/demo/sample';
import { frase, STELLE, type PaginaAnalisi } from '../src/ui/cielo/frasi';
import { gradino, PASSI, quadro, scala, SONDE, type Stella } from '../src/ui/cielo/stelle';

const PAGINE = Object.keys(STELLE) as PaginaAnalisi[];
const agent = { name: 'STARNET Polaris', version: 'x', platform: 'windows' as const, startedAt: '2026-12-22T10:00:00Z', durationMs: 1 };
const VUOTO: Scan = { schema: 1, agent, adapters: [], errors: [] };
const copia = (s: Scan): Scan => JSON.parse(JSON.stringify(s));
const cambia = (s: Scan, f: (s: Scan) => void) => {
  const c = copia(s);
  f(c);
  return c;
};
const di = (s: Scan, p: PaginaAnalisi | 'overview') => quadro(p, s, analyze(s));
const stella = (s: Scan, p: PaginaAnalisi, id: string) => di(s, p).stelle.find((x) => x.id === id)!;
const SENZA_WIFI = cambia(demoScan, (s) => {
  s.wifi = { source: 'wlanapi', networks: [], error: 'nessuna scheda Wi-Fi presente' };
  s.adapters = [{ name: 'Ethernet', kind: 'ethernet', up: true, ipv4: ['192.168.1.34/24'], ipv6: [], gateways: ['192.168.1.1'], dns: ['192.168.1.1'], linkMbps: 100 }];
});
const CASI: [string, Scan][] = [['Casa', demoScan], ['Clinica', clinicScan], ['vuoto', VUOTO], ['senza Wi-Fi', SENZA_WIFI]];

describe('le quattro stelle di ogni pagina', () => {
  it('ci sono sempre, con testi veri', () => {
    for (const [nome, s] of CASI)
      for (const p of ['overview', ...PAGINE] as const) {
        const q = di(s, p), dove = `${nome}, ${p}`;
        expect(q.stelle.length, dove).toBe(4);
        for (const t of [q.frase, q.perche, ...q.stelle.flatMap((x) => [x.id, x.nome, x.titolo, x.sotto, x.perche])]) expect(t, dove).toMatch(/\S/);
        // Che cosa si vede dentro si dice solo se dentro c'è un disegno. Le punte della Panoramica non si aprono.
        if (p !== 'overview') for (const x of q.stelle) expect(!!x.che, `${dove}, ${x.nome}`).toBe(!!x.disegno);
        expect(q.frase, dove).toMatch(/^[A-ZÈ].*\.$/);
        expect(JSON.stringify([q, q.stelle.map((x) => x.disegno)]), dove).not.toMatch(/undefined|NaN|\[object/);
        // Le parole hanno l'apostrofo tipografico e il segno meno vero; i nomi nei disegni restano come li ha scritti chi li ha dati.
        const parole = JSON.stringify([q.frase, q.perche, q.misura, q.fare, q.stelle.map(({ giudizi: _, disegno: _d, ...x }) => x)]);
        expect(parole.match(/[A-Za-zàèéìòù]'|[ "]-\d/g), dove).toBeNull();
        q.stelle.forEach((x) => expect(x.titolo.length, `${dove}: ${x.titolo}`).toBeLessThanOrEqual(64));
      }
  });

  it('hanno lo stato peggiore dei loro giudizi, e solo dei loro', () => {
    for (const [nome, s] of CASI) {
      const a = analyze(s);
      const visti: Finding[] = [];
      for (const p of PAGINE)
        for (const x of quadro(p, s, a).stelle) {
          const c = (g: string) => x.giudizi.some((f) => f.severity === g);
          expect(x.giudizi.every((f) => frase(f.id)![0] === x.id)).toBe(true);
          if (c('crit') || c('warn')) expect(x.tono, `${nome} ${x.id}`).toBe(c('crit') ? 'problema' : 'attenzione');
          else expect(['ok', 'niente'], `${nome} ${x.id}`).toContain(x.tono);
          if (x.tono === 'ok') expect(c('ok') || c('info')).toBe(true);
          visti.push(...x.giudizi);
        }
      expect(visti.length, nome).toBe(a.findings.length);
    }
  });

  it('la Panoramica conta i problemi come il rapporto, e porta alla pagina giusta', () => {
    for (const [nome, s] of CASI) {
      const a = analyze(s), q = quadro('overview', s, a), n = (g: string) => a.findings.filter((f) => f.severity === g).length;
      const conta = (parola: RegExp) => q.stelle.reduce((t, x) => t + Number(parola.exec(x.sotto)?.[1] ?? 0), 0);
      expect([conta(/(\d+) problem/), conta(/(\d+) avvis/)], nome).toEqual([n('crit'), n('warn')]);
      q.stelle.forEach((x) => expect(PAGINE).toContain(x.va));
    }
    expect(di(demoScan, 'overview').stelle.map((x) => x.nome)).toEqual(['Internet', 'Sicurezza', 'Rete', 'Computer']);
    // La frase è quella del giudizio più urgente del rapporto: in clinica il disco che cede viene prima del Wi-Fi.
    expect(di(clinicScan, 'overview').frase).toBe('Il disco sta cedendo.');
    expect(di(clinicScan, 'overview').stelle[3]).toMatchObject({ tono: 'problema', va: 'pc' });
  });

  it('senza Wi-Fi le stelle del Wi-Fi sono spente e lo dicono', () => {
    const q = di(SENZA_WIFI, 'wifi');
    expect(q.stelle.map((x) => x.tono)).toEqual(Array(4).fill('niente'));
    expect(q.stelle.every((x) => x.disegno === null && x.v === undefined)).toBe(true);
    expect(q.frase).toBe('Questo PC non è collegato al Wi-Fi.');
    // Reti visibili ma nessun collegamento: non c'è niente da giudicare.
    const vede = cambia(demoScan, (s) => { delete s.wifi!.connected; delete s.wifi!.survey; });
    expect(di(vede, 'wifi').stelle.map((x) => x.tono)).toEqual(Array(4).fill('niente'));
  });

  it('una misura che non è riuscita dice il motivo che ha dato la sonda', () => {
    const s = cambia(demoScan, (x) => { delete x.dns; x.errors = [{ probe: 'Server DNS', message: 'nessuna risposta entro 3 secondi' }]; });
    expect(stella(s, 'internet', 'nomi')).toMatchObject({ tono: 'niente', titolo: 'Non misurato', perche: 'Nessuna risposta entro 3 secondi.' });
    expect(stella(VUOTO, 'internet', 'linea')).toMatchObject({ tono: 'niente', titolo: 'Da provare' });
  });

  it('i nomi dei passi sono quelli dell’agente', () => {
    const go = readFileSync(new URL('../../windows/internal/collect/collect.go', import.meta.url), 'utf8');
    const passi = Object.fromEntries([...go.slice(go.indexOf('var stepDefs')).matchAll(/\{ID: "([a-z]+)", Label: "([^"]+)"\}/g)].map((m) => [m[1], m[2]]));
    expect(PASSI).toEqual(passi);
    expect([...new Set(Object.values(SONDE).flat())].filter((x) => !(x in PASSI))).toEqual([]);
  });

  it('con un disco che cede e lo spazio a posto la stella «Disco» parla del disco', () => {
    const x = stella(clinicScan, 'pc', 'disco');
    expect(x).toMatchObject({ tono: 'problema', titolo: 'Sta cedendo', azione: { id: 'backup-replace-disk' } });
    expect(x.giudizi[0].id).toBe('pc.disk.1');
    // La scala dello spazio direbbe «va bene» accanto a un problema: non c'è.
    expect(x.scala).toBeUndefined();
  });

  it('dicono la misura che conta, anche quando va tutto bene', () => {
    expect(stella(demoScan, 'pc', 'disco')).toMatchObject({ titolo: 'È quasi pieno', sotto: '9,8 GB liberi su 237 GB (4 %)', breve: '4 %', azione: { id: 'free-disk-space' } });
    expect(stella(clinicScan, 'pc', 'avvio')).toMatchObject({ tono: 'ok', titolo: 'Parte in fretta', sotto: '38 s', breve: '38 s', v: 38 });
    // A pari gravità parla la misura principale: la durata dell'avvio, non il riavvio in sospeso; le reti vicine, non la larghezza.
    expect(stella(demoScan, 'pc', 'avvio')).toMatchObject({ titolo: 'Parte piano', sotto: '1 min 42 s', v: 102 });
    expect(stella(demoScan, 'wifi', 'canale')).toMatchObject({ titolo: 'È diviso con altre reti', breve: '3 reti' });
    expect(stella(demoScan, 'router', 'difese').sotto).toBe('Acceso per dominio e reti pubbliche, spento per reti private');
    expect(stella(demoScan, 'wifi', 'segnale').sotto).toBe('Bagno: −79 dBm, debole');
    expect(stella(demoScan, 'wifi', 'protezione').sotto).toBe('Protezione frame di gestione: assente');
    expect(stella(demoScan, 'lan', 'apparecchi')).toMatchObject({ tono: 'ok', titolo: 'Ce ne sono 12', sotto: 'Rispondono tutti' });
    expect(stella(clinicScan, 'router', 'porte')).toMatchObject({ tono: 'ok', titolo: 'Nessuna di troppo', sotto: 'Aperta la 443' });
    expect(di(demoScan, 'pc')).toMatchObject({ frase: 'Il disco è quasi pieno.', azione: 'free-disk-space' });
    // L'indice di stabilità spento da Windows non è un «qualche errore».
    const s = cambia(clinicScan, (x) => { x.pc!.reliability = { available: false, reason: 'disabled' }; });
    s.pc!.devices = undefined; s.pc!.printing = undefined; s.pc!.usb = undefined;
    expect(stella(s, 'pc', 'stabilita')).toMatchObject({ tono: 'ok', titolo: 'Nessuna schermata blu' });
  });
});

describe('le scale', () => {
  const TONO = { ok: 'ok', info: 'ok', warn: 'attenzione', crit: 'problema' } as Record<string, string>;
  /** Fa passare la misura per tutti i valori e controlla che gradino e giudizio del motore siano sempre lo stesso. */
  const prova = (id: string, valori: number[], metti: (s: Scan, v: number) => void, base = clinicScan) => {
    const visti = new Set<string>();
    for (const v of valori) {
      const s = cambia(base, (x) => metti(x, v)), f = analyze(s).findings.find((x) => x.id === id)!, q = scala(f, s)!;
      expect(q, id).toBeDefined();
      expect(gradino(q, f.numeric!)[2], `${id} a ${v}`).toBe(TONO[f.severity]);
      expect(q.da).toBeLessThan(q.a);
      visti.add(TONO[f.severity]);
    }
    return visti.size;
  };
  const ping = (x: { avgMs?: number; jitterMs?: number; sent: number; received: number }, k: 'avgMs' | 'jitterMs' | 'persi', v: number) =>
    k === 'persi' ? Object.assign(x, { sent: 1000, received: 1000 - v }) : Object.assign(x, { [k]: v });

  it('hanno i gradini del motore', () => {
    const rete = (k: 'avgMs' | 'jitterMs' | 'persi') => (s: Scan, v: number) => ping(s.gateway!.ping!, k, v);
    const fuori = (k: 'avgMs' | 'jitterMs' | 'persi') => (s: Scan, v: number) => s.internet!.targets.forEach((t) => ping(Object.assign(t, { method: 'icmp' }), k, v));
    expect(prova('lan.gwlatency', [1, 20, 20.1, 50, 50.1, 90], rete('avgMs'))).toBe(3);
    expect(prova('lan.gwloss', [0, 1, 20, 21, 90], rete('persi'))).toBe(3);
    expect(prova('lan.jitter', [1, 9.9, 10, 30, 30.1, 80], rete('jitterMs'))).toBe(3);
    expect(prova('net.latency', [5, 40, 40.1, 80, 80.1, 200], fuori('avgMs'))).toBe(3);
    expect(prova('net.loss', [0, 1, 20, 21, 90], fuori('persi'))).toBe(3);
    expect(prova('net.jitter', [1, 9.9, 10, 30, 30.1], fuori('jitterMs'))).toBe(3);
    expect(prova('net.http', [100, 800, 801, 3000], (s, v) => s.internet!.http!.forEach((h) => { h.ok = true; h.timeMs = v; }))).toBe(2);
    expect(prova('net.mtu', [1500, 1499, 1400, 1399, 1300], (s, v) => { s.internet!.mtu!.mtu = v; })).toBe(2);
    expect(prova('dns.time', [5, 100, 101, 250, 251, 900], (s, v) => s.dns!.system.forEach((x) => { x.ok = true; x.timeMs = v; }))).toBe(3);
    expect(prova('wifi.rssi', [-40, -67, -68, -75, -76, -90], (s, v) => { s.wifi!.connected!.rssiDbm = v; s.wifi!.networks.forEach((b) => { if (b.connected) b.rssiDbm = v; }); })).toBe(3);
    expect(prova('wifi.linkrate', [866, 144, 143, 54, 53, 6], (s, v) => { s.wifi!.connected!.rxMbps = s.wifi!.connected!.txMbps = v; })).toBe(3);
    expect(prova('wifi.bssload', [0, 40, 41, 70, 71, 100], (s, v) => s.wifi!.networks.forEach((b) => { if (b.connected) b.bssLoad = { utilizationPct: v, stations: 3 }; }))).toBe(3);
    expect(prova('lan.linkspeed.Ethernet', [10, 99, 100, 999, 1000, 2500], (s, v) => { s.adapters = [{ ...SENZA_WIFI.adapters[0], linkMbps: v }]; })).toBe(3);
  });

  it('anche quelle del computer e dei servizi', () => {
    const G = 1024;
    expect(prova('pc.boot', [10, 59, 60, 180, 181, 400], (s, v) => { s.pc!.boot!.boots = [{ time: s.agent.startedAt, totalMs: v * 1000 }]; })).toBe(3);
    expect(prova('pc.startup', [1, 8, 9, 15, 16, 40], (s, v) => { s.pc!.startup = Array.from({ length: v }, (_, i) => ({ ...s.pc!.startup![0], name: `p${i}`, enabled: true })); })).toBe(2);
    expect(prova('pc.uptime', [1, 7.5, 30, 30.1, 90], (s, v) => { s.pc!.os!.uptimeSec = v * 86400; })).toBe(2);
    expect(prova('pc.ramuse', [10, 80, 90, 90.1, 99], (s, v) => { s.pc!.memory = { totalMB: 10000, availableMB: 10000 - v * 100 }; })).toBe(2);
    expect(prova('pc.ram', [2, 2.9, 3, 6.9, 7, 16, 64], (s, v) => { s.pc!.memory = { totalMB: v * G, availableMB: v * G * 0.5 }; })).toBe(3);
    expect(prova('pc.cpuload', [1, 50, 79, 80, 100], (s, v) => { s.pc!.cpu!.loadPct = v; })).toBe(2);
    for (const grande of [64, 237, 1000, 4000])
      expect(prova('pc.space.C', [0.5, 4.9, 5, 9.9, 10, 14.9, 15, 24, 30, 60], (s, v) => { s.pc!.volumes = [{ letter: 'C:', kind: 'fixed', sizeGB: grande, freeGB: (grande * v) / 100, system: true }]; }), `${grande} GB`).toBe(3);
    expect(prova('pc.space.D', [1, 4.9, 5, 9.9, 10, 50], (s, v) => { s.pc!.volumes = [{ letter: 'D:', kind: 'fixed', sizeGB: 1000, freeGB: v * 10 }]; })).toBe(2);
    expect(prova('pc.reliability', [10, 8, 7.9, 5, 4.9, 3, 2.9, 1], (s, v) => { s.pc!.reliability = { available: true, index: v }; })).toBe(3);
    expect(prova('pc.battery', [100, 80, 79, 50, 49, 10], (s, v) => { s.pc!.battery = { designMWh: 1000, fullMWh: v * 10 }; })).toBe(2);
    expect(prova('assess.backup', [0, 1, 2, 3, 4], (s, v) => {
      s.infra!.assessment = { answers: Object.fromEntries(['bak-offline', 'bak-prova', 'bak-quotidiano', 'bak-config'].map((k, i) => [k, i < v ? 'yes' : 'no'])) };
    })).toBe(3);
  });

  it('una scala non contraddice mai la stella', () => {
    for (const [, s] of CASI)
      for (const p of PAGINE)
        for (const x of di(s, p).stelle.filter((q): q is Stella & { v: number } => !!q.scala)) {
          expect(gradino(x.scala!, x.v)[2]).toBe(x.tono);
          expect(x.scala!.g.length).toBeGreaterThan(1);
        }
    // Memoria di Casa: l'86 % da solo andrebbe bene, è la memoria impegnata a non bastare.
    expect(stella(demoScan, 'pc', 'memoria').scala).toBeUndefined();
  });
});

describe('i disegni', () => {
  const dis = (s: Scan, p: PaginaAnalisi, id: string) => stella(s, p, id).disegno;
  it('si muovono con i dati del rapporto', () => {
    expect(dis(demoScan, 'pc', 'avvio')).toEqual({ tipo: 'scie', programmi: 9, lente: 2, secondi: 102 });
    expect(dis(demoScan, 'pc', 'disco')).toEqual({ tipo: 'disco', libero: expect.closeTo(0.0413, 3) });
    expect(dis(demoScan, 'wifi', 'velocita')).toEqual({ tipo: 'corsie', giu: 144, su: 117 });
    expect(dis(demoScan, 'router', 'porte')).toEqual({ tipo: 'porte', porte: expect.arrayContaining([{ n: 23, aperta: true, male: true }, { n: 53, aperta: true, male: false }]) });
    expect(dis(demoScan, 'router', 'upnp')).toEqual({ tipo: 'scudo', buchi: 0.6 });
    expect(dis(demoScan, 'internet', 'nomi')).toEqual({ tipo: 'domande', server: expect.arrayContaining([expect.objectContaining({ ms: 118, usato: true })]) });
    expect(dis(SENZA_WIFI, 'lan', 'cavi')).toEqual({ tipo: 'coppie', piene: 2 });
    const g = dis(demoScan, 'pc', 'stabilita') as { giorni: number; adesso: number; fatti: { x: number }[] };
    expect(g.giorni).toBe(30);
    expect(g.adesso).toBeGreaterThan(29);
    expect(g.adesso).toBeLessThanOrEqual(30);
    expect(g.fatti.length).toBeGreaterThan(0);
    expect(g.fatti.every((f) => f.x >= 0 && f.x <= g.adesso)).toBe(true);
    const c = dis(demoScan, 'wifi', 'canale') as { mia: { da: number; a: number }; altre: { sopra?: boolean; dbm: number }[] };
    expect(c.mia.a - c.mia.da).toBe(40);
    expect(c.altre.filter((r) => r.sopra).length).toBe(7);
    expect(dis(clinicScan, 'infra', 'separazione')).toMatchObject({ tipo: 'recinti', reti: expect.arrayContaining([expect.objectContaining({ aperta: true }), expect.objectContaining({ aperta: false })]) });
    expect(dis(clinicScan, 'infra', 'apparati')).toMatchObject({ tipo: 'unita' });
  });

  it('tra gli apparecchi trovati questo PC è il primo: ha sempre il suo nome', () => {
    const q = di(demoScan, 'lan').stelle.find((x) => x.id === 'apparecchi')!.disegno;
    expect(q).toMatchObject({ tipo: 'orbite' });
    expect((q as Extract<typeof q, { tipo: 'orbite' }>).altri[0].nome).toBe('questo PC');
  });

  it('una stella spenta non ha disegno', () => {
    for (const [, s] of CASI) for (const p of PAGINE) for (const x of di(s, p).stelle) if (x.tono === 'niente') expect(x.disegno, x.id).toBeNull();
  });
});
