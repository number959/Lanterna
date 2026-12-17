import { describe, expect, it } from 'vitest';
import type { InventoryHost } from '../src/engine';
import { inventarioRete } from '../src/engine/inventario';
import type { PcRete, ScansioneRete } from '../src/engine/inventario';

// Rete dell'inventario tecnico (spec 6.7-6.9, 6.11, 6.12): somma delle
// scansioni salvate, abbinamento dei dispositivi ai PC salvati, stato dei PC,
// Scan finta per la mappa, mappa e collegamenti per l'Excel, riepilogo di una
// scansione nuova prima dell'OK.

const RETE = '192.168.1.0/24';
const T1 = '2026-12-10T09:00:00+01:00';
const T2 = '2026-12-17T10:15:00+01:00';

const host = (ip: string, p: Partial<InventoryHost> = {}): InventoryHost => ({ ip, ...p });
const scansione = (salvato: string, nomeComputer: string, subnet: string, hosts: InventoryHost[]): ScansioneRete => ({
  salvato,
  nomeComputer,
  inventory: { subnet, scanned: hosts.length, startedAt: salvato, durationMs: 1000, hosts },
});
const pc = (id: string, p: Partial<PcRete> = {}): PcRete => ({ id, nome: '', stanza: '', nomeComputer: id, mac: [], ipv4: [], ...p });
const nessuno = { stato: 'non controllato', ip: '', mac: '', come: '' };
const hex = (n: number) => (n < 16 ? '0' : '') + n.toString(16);

describe('rete dell\'inventario', () => {
  it('somma per MAC', () => {
    // Le scansioni arrivano in disordine: conta l'ora del salvataggio.
    const r = inventarioRete({
      pc: [],
      scansioni: [
        scansione(T2, 'PC-02', RETE, [host('192.168.1.21', { mac: '00:1b:21:0a:00:01', services: ['https'] })]),
        scansione(T1, 'PC-01', RETE, [host('192.168.1.20', { mac: '00-1B-21-0A-00-01', services: ['http'], netbios: 'NAS' })]),
      ],
    });
    expect(r.dispositivi).toEqual([
      {
        nome: 'NAS',
        tipo: 'NAS (archivio di rete)',
        ip: '192.168.1.21',
        mac: '00:1b:21:0a:00:01',
        macCasuale: false,
        produttore: '',
        dns: '',
        netbios: 'NAS',
        servizi: 'http, https',
        postazione: '',
        stanza: '',
        riconosciutoDa: '',
        rete: RETE,
        vistoDa: 'PC-01, PC-02',
        ultimaVolta: T2,
      },
    ]);
  });

  it('MAC casuale per IP', () => {
    const r = inventarioRete({
      pc: [],
      scansioni: [
        scansione(T1, 'PC-01', RETE, [host('192.168.1.40', { mac: '02:00:00:00:00:01', randomMac: true })]),
        scansione(T2, 'PC-01', RETE, [host('192.168.1.40', { mac: '06:00:00:00:00:02' }), host('192.168.1.41', { mac: '02:00:00:00:00:01', randomMac: true })]),
      ],
    });
    expect(r.dispositivi.map((d) => [d.ip, d.mac, d.macCasuale, d.vistoDa, d.ultimaVolta])).toEqual([
      ['192.168.1.40', '06:00:00:00:00:02', true, 'PC-01', T2],
      ['192.168.1.41', '02:00:00:00:00:01', true, 'PC-01', T2],
    ]);
  });

  it('self tolto', () => {
    const r = inventarioRete({
      pc: [],
      scansioni: [scansione(T1, 'PC-01', RETE, [host('192.168.1.1', { gateway: true }), host('192.168.1.10', { mac: '00:1b:21:00:00:10', self: true, name: 'pc-01.clinica.local' })])],
    });
    expect(r.dispositivi.map((d) => d.ip)).toEqual(['192.168.1.1', '192.168.1.10']);
    expect(r.scan!.infra!.inventory!.hosts.some((h) => h.self)).toBe(false);
    expect(r.mappa.nodi.some((n) => n.nome === 'Questo PC')).toBe(false);
    expect(r.mappa.nodi.find((n) => n.ip === '192.168.1.10')!.nome).toBe('pc-01');
  });

  it('abbinamento: MAC, IP con MAC casuale, nome NetBIOS e nome DNS', () => {
    const r = inventarioRete({
      pc: [
        pc('reception', { nome: 'Reception 1', stanza: 'Ingresso', nomeComputer: 'PC-RECEPTION', mac: ['00-1B-21-00-00-20'], ipv4: ['192.168.1.20/24'] }),
        pc('sala', { nome: 'Sala attesa', nomeComputer: 'PC-SALA', mac: ['00:1b:21:00:00:30'], ipv4: ['192.168.1.30/24'] }),
        pc('ammin', { nome: 'Amministrazione', nomeComputer: 'AMMINISTRAZIONE01' }),
        pc('pc01', { nomeComputer: 'PC-01' }),
        pc('lab', { nome: 'Laboratorio', nomeComputer: 'PC-LAB', mac: ['00:1b:21:00:00:50'], ipv4: ['192.168.1.50/24'] }),
      ],
      scansioni: [
        scansione(T1, 'PC-RECEPTION', RETE, [
          host('192.168.1.20', { mac: '00:1b:21:00:00:20' }),
          host('192.168.1.30', { mac: '0a:11:22:33:44:55', randomMac: true }),
          // Un MAC vero diverso da quello del PC, con l'IP del PC: è un altro dispositivo.
          host('192.168.1.50', { mac: '44:19:b6:00:00:50', vendor: 'Hikvision' }),
          host('192.168.1.60', { netbios: 'AMMINISTRAZIONE' }),
          host('192.168.1.70', { name: 'pc-01.clinica.local' }),
        ]),
      ],
    });
    const d = (ip: string) => r.dispositivi.find((x) => x.ip === ip)!;
    expect(d('192.168.1.20')).toMatchObject({ nome: 'Reception 1', postazione: 'Reception 1', stanza: 'Ingresso', riconosciutoDa: 'MAC' });
    expect(d('192.168.1.30')).toMatchObject({ postazione: 'Sala attesa', riconosciutoDa: 'IP' });
    expect(d('192.168.1.50')).toMatchObject({ nome: 'Hikvision', tipo: 'Telecamera', postazione: '', stanza: '', riconosciutoDa: '' });
    expect(d('192.168.1.60')).toMatchObject({ postazione: 'Amministrazione', riconosciutoDa: 'nome', tipo: 'PC' });
    expect(d('192.168.1.70')).toMatchObject({ postazione: 'PC-01', riconosciutoDa: 'nome' });
    expect(r.postazioni).toEqual({
      reception: { stato: 'visto', ip: '192.168.1.20', mac: '00:1b:21:00:00:20', come: 'MAC' },
      sala: { stato: 'visto', ip: '192.168.1.30', mac: '0a:11:22:33:44:55', come: 'IP' },
      ammin: { stato: 'visto', ip: '192.168.1.60', mac: '', come: 'nome' },
      pc01: { stato: 'visto', ip: '192.168.1.70', mac: '', come: 'nome' },
      lab: { stato: 'non visto', ip: '', mac: '', come: '' },
    });
    // Nella mappa i dispositivi abbinati hanno il nome della postazione e, se sconosciuti, diventano PC.
    expect(r.opzioni).toEqual({
      inventario: true,
      etichette: { '00:1b:21:00:00:20': 'Reception 1', '192.168.1.30': 'Sala attesa', '192.168.1.60': 'Amministrazione', '192.168.1.70': 'PC-01' },
      pc: ['00:1b:21:00:00:20', '192.168.1.30', '192.168.1.60', '192.168.1.70'],
    });
    const nodo = (ip: string) => r.mappa.nodi.find((n) => n.ip === ip)!;
    expect(nodo('192.168.1.20').nome).toBe('Reception 1');
    expect(nodo('192.168.1.60')).toMatchObject({ nome: 'Amministrazione', tipo: 'PC' });
  });

  it('ambiguo: due PC con lo stesso MAC della dock', () => {
    const DOCK = '00:e0:4c:68:00:01';
    const r = inventarioRete({
      pc: [pc('x', { nomeComputer: 'PC-X', mac: [DOCK], ipv4: ['10.0.0.5/24'] }), pc('y', { nomeComputer: 'PC-Y', mac: [DOCK, '00:1b:21:00:00:99'] })],
      scansioni: [
        scansione(T1, 'PC-X', RETE, [host('192.168.1.80', { mac: DOCK, netbios: 'PC-Y' })]),
        scansione(T2, 'PC-X', '10.0.0.0/24', [host('10.0.0.5', { mac: DOCK })]),
      ],
    });
    // Il MAC non decide: vale il nome; un MAC vero non passa per l'IP, quindi l'altro non si abbina.
    expect(r.dispositivi.map((d) => [d.ip, d.postazione, d.riconosciutoDa])).toEqual([
      ['10.0.0.5', '', ''],
      ['192.168.1.80', 'PC-Y', 'nome'],
    ]);
    expect(r.postazioni.x.stato).toBe('non visto');
    expect(r.postazioni.y).toEqual({ stato: 'visto', ip: '192.168.1.80', mac: DOCK, come: 'nome' });
  });

  it('un PC, più dispositivi (cavo e Wi-Fi)', () => {
    const r = inventarioRete({
      pc: [pc('amb1', { nome: 'Ambulatorio 1', nomeComputer: 'AMB-01', mac: ['00:1b:21:00:00:11', '00:21:6a:00:00:12'], ipv4: ['192.168.1.11/24', '192.168.1.12/24'] })],
      scansioni: [
        scansione(T1, 'AMB-01', RETE, [host('192.168.1.11', { mac: '00:1b:21:00:00:11' }), host('192.168.1.12', { mac: '00:21:6a:00:00:12' })]),
        scansione(T2, 'PC-02', RETE, [host('192.168.1.12', { mac: '00:21:6a:00:00:12' })]),
      ],
    });
    expect(r.dispositivi.map((d) => [d.ip, d.postazione, d.riconosciutoDa])).toEqual([
      ['192.168.1.11', 'Ambulatorio 1', 'MAC'],
      ['192.168.1.12', 'Ambulatorio 1', 'MAC'],
    ]);
    // Lo stato riporta il dispositivo visto più di recente.
    expect(r.postazioni.amb1).toEqual({ stato: 'visto', ip: '192.168.1.12', mac: '00:21:6a:00:00:12', come: 'MAC' });
  });

  it('stati: non visto e non controllato', () => {
    const r = inventarioRete({
      pc: [
        pc('a', { ipv4: ['192.168.1.80/24'] }),
        pc('b', { ipv4: ['10.9.9.9/24', '169.254.1.2/16'] }),
        pc('c'),
        // Go scrive null per le liste vuote.
        pc('d', { mac: null as unknown as string[], ipv4: null as unknown as string[] }),
      ],
      scansioni: [scansione(T1, 'PC-01', RETE, [host('192.168.1.1', { gateway: true })])],
    });
    expect(r.postazioni).toEqual({ a: { stato: 'non visto', ip: '', mac: '', come: '' }, b: nessuno, c: nessuno, d: nessuno });
  });

  it('anteprima di una scansione nuova', () => {
    const r = inventarioRete({
      pc: [
        pc('p1', { nome: 'Reception', nomeComputer: 'PC-01', mac: ['00:1b:21:00:00:10'], ipv4: ['192.168.1.10/24'] }),
        pc('p2', { nome: 'Sala', nomeComputer: 'PC-SALA', mac: ['00:1b:21:00:00:40'], ipv4: ['192.168.1.40/24'] }),
        pc('p3', { nome: 'Server', nomeComputer: 'SRV-01', ipv4: ['10.0.0.2/24'] }),
      ],
      scansioni: [
        scansione(T1, 'PC-01', RETE, [
          host('192.168.1.1', { mac: '00:0c:42:00:00:01', gateway: true }),
          host('192.168.1.10', { mac: '00:1b:21:00:00:10', self: true }),
          host('192.168.1.20', { mac: '00:1b:21:00:00:20' }),
        ]),
      ],
      nuova: scansione(T2, 'PC-01', RETE, [
        host('192.168.1.1', { mac: '00:0c:42:00:00:01', gateway: true }),
        host('192.168.1.10', { mac: '00:1b:21:00:00:10', self: true }),
        host('192.168.1.20', { mac: '00:1b:21:00:00:20' }),
        host('192.168.1.25', { mac: '00:1b:21:00:00:25', netbios: 'RECEPTION2', ttl: 128 }),
        host('192.168.1.26', { mac: '00:1b:21:00:00:26', netbios: 'STAMPANTE', services: ['_ipp._tcp'] }),
        host('192.168.1.27', { mac: '06:00:00:00:00:27', randomMac: true }),
        host('192.168.1.28', { mac: '00:1b:21:00:00:28', netbios: 'SRV-02' }),
      ]),
    });
    expect(r.anteprima).toEqual({
      dispositivi: 7,
      gia: 3,
      nuovi: 4,
      abbinati: 1,
      pcNonSalvati: [
        { nome: 'RECEPTION2', ip: '192.168.1.25' },
        { nome: 'SRV-02', ip: '192.168.1.28' },
      ],
      pcNonVisti: ['Sala'],
    });
    // La scansione nuova non entra nella somma finché non c'è l'OK.
    expect(r.dispositivi).toHaveLength(3);
    expect(r.reti).toEqual([RETE]);
  });

  it('rete grande: 300 dispositivi in una zona remota', () => {
    const remoti = Array.from({ length: 300 }, (_, k) => {
      const n = k + 1;
      return host(`10.0.${Math.floor(n / 256)}.${n % 256}`, { mac: `00:1b:21:01:${hex(Math.floor(n / 256))}:${hex(n % 256)}` });
    });
    const r = inventarioRete({
      pc: [],
      scansioni: [
        scansione(T1, 'PC-02', '10.0.0.0/22', remoti),
        scansione(T2, 'PC-01', RETE, [
          host('192.168.1.1', { mac: '00:0c:42:00:00:01', gateway: true }),
          host('192.168.1.10', { mac: '00:1b:21:00:00:10', self: true }),
          host('192.168.1.20', { mac: '00:1b:21:00:00:20' }),
        ]),
      ],
    });
    expect(r.dispositivi.filter((d) => d.rete === '10.0.0.0/22')).toHaveLength(300);
    const ipNodi = r.mappa.nodi.map((n) => n.ip);
    expect(r.mappa.nodi).toHaveLength(303);
    for (const d of r.dispositivi) expect(ipNodi.indexOf(d.ip) >= 0, d.ip).toBe(true);
    const ids = [...r.mappa.zone.map((z) => z.id), ...r.mappa.nodi.map((n) => n.id)];
    expect(new Set(ids).size).toBe(ids.length);
    expect(r.mappa.linee).toHaveLength(2);
    for (const l of r.mappa.linee) expect(ids.indexOf(l.da) >= 0 && ids.indexOf(l.a) >= 0, `${l.da} > ${l.a}`).toBe(true);
    expect(r.mappa.nodi.some((n) => n.nome === 'Questo PC')).toBe(false);
    // Coordinate intere: il Go le legge come int.
    const numeri = [r.mappa.larghezza, r.mappa.altezza, ...r.mappa.zone.map((z) => [z.x, z.y, z.w, z.h]).reduce((a, b) => a.concat(b), [] as number[]), ...r.mappa.nodi.map((n) => [n.x, n.y]).reduce((a, b) => a.concat(b), [] as number[])];
    expect(numeri.every((x) => Number.isInteger(x))).toBe(true);
  });

  it('stesso IP, MAC diversi: due dispositivi, un nodo', () => {
    const r = inventarioRete({
      pc: [],
      scansioni: [scansione(T1, 'PC-01', RETE, [host('192.168.1.50', { mac: '00:1b:21:00:00:51' })]), scansione(T2, 'PC-02', RETE, [host('192.168.1.50', { mac: '00:1b:21:00:00:52' })])],
    });
    expect(r.dispositivi.map((d) => [d.ip, d.mac, d.vistoDa])).toEqual([
      ['192.168.1.50', '00:1b:21:00:00:51', 'PC-01'],
      ['192.168.1.50', '00:1b:21:00:00:52', 'PC-02'],
    ]);
    expect(r.mappa.nodi.filter((n) => n.ip === '192.168.1.50')).toHaveLength(1);
    // Nella Scan finta resta il più recente.
    expect(r.scan!.infra!.inventory!.hosts).toEqual([host('192.168.1.50', { mac: '00:1b:21:00:00:52' })]);
  });

  it('Scan finta, mappa e collegamenti per l\'Excel', () => {
    const r = inventarioRete({
      pc: [pc('p1', { nome: 'Reception', nomeComputer: 'PC-01', mac: ['00:1b:21:00:00:10'] })],
      scansioni: [
        // Un vecchio router della stessa rete: resta un dispositivo e un nodo della mappa.
        scansione('2026-12-01T09:00:00+01:00', 'PC-03', RETE, [host('192.168.1.254', { mac: '00:0c:42:00:00:fe', gateway: true })]),
        scansione(T1, 'PC-02', '10.0.0.0/24', [host('10.0.0.1', { mac: '00:0c:42:00:01:01', gateway: true }), host('10.0.0.7', { mac: '00:1b:21:00:01:07' })]),
        scansione(T2, 'PC-01', RETE, [
          host('192.168.1.1', { mac: '00-0C-42-00-00-01', gateway: true, name: 'router.clinica.local' }),
          host('192.168.1.10', { mac: '00:1b:21:00:00:10', self: true }),
        ]),
      ],
    });
    expect(r.reti).toEqual(['10.0.0.0/24', RETE]);
    expect(r.scan).toMatchObject({
      schema: 1,
      agent: { name: 'STARNET Polaris', version: '', platform: 'windows', startedAt: T2, durationMs: 0 },
      adapters: [],
      errors: [],
      gateway: { ip: '192.168.1.1', mac: '00:0c:42:00:00:01' },
    });
    const infra = r.scan!.infra!;
    expect(infra.inventory).toMatchObject({ subnet: RETE, scanned: 3, startedAt: T2, durationMs: 0 });
    expect(infra.inventory!.hosts.map((h) => h.ip)).toEqual(['192.168.1.1', '192.168.1.10', '192.168.1.254']);
    expect(infra.remote!.map((x) => [x.subnet, x.scanned, x.startedAt, x.durationMs])).toEqual([['10.0.0.0/24', 2, T1, 0]]);
    expect(r.dispositivi.find((d) => d.ip === '192.168.1.254')!.tipo).toBe('Router');
    // Foglio e mappa danno a ogni dispositivo lo stesso tipo, anche al vecchio router della rete locale.
    for (const d of r.dispositivi) expect(r.mappa.nodi.find((n) => n.ip === d.ip)?.tipo, d.ip).toBe(d.tipo);
    // Mappa: una linea da ogni zona al gateway; i dispositivi nella loro zona non hanno linee.
    expect(r.mappa.zone.map((z) => z.nome)).toEqual(['Rete 192.168.1.0/24', 'Rete 10.0.0.0/24']);
    expect(r.mappa.linee).toEqual([
      { da: 'seg:local', a: 'ip:192.168.1.1' },
      { da: 'seg:10.0.0.0/24', a: 'ip:192.168.1.1' },
    ]);
    // Foglio Rete: ogni dispositivo nella sua zona, in tutte le zone e non solo nella rete scansionata
    // per ultima; poi le zone verso il gateway.
    expect(r.collegamenti).toEqual([
      { da: 'Reception', a: 'Rete 192.168.1.0/24', tipo: 'nella rete', zona: 'Rete 192.168.1.0/24', ip: '192.168.1.10' },
      { da: 'Router', a: 'Rete 192.168.1.0/24', tipo: 'nella rete', zona: 'Rete 192.168.1.0/24', ip: '192.168.1.254' },
      { da: 'Router', a: 'Rete 10.0.0.0/24', tipo: 'nella rete', zona: 'Rete 10.0.0.0/24', ip: '10.0.0.1' },
      { da: 'Dispositivo', a: 'Rete 10.0.0.0/24', tipo: 'nella rete', zona: 'Rete 10.0.0.0/24', ip: '10.0.0.7' },
      { da: 'Rete 10.0.0.0/24', a: 'router', tipo: 'attraverso il router', zona: 'Rete 10.0.0.0/24', ip: '' },
      { da: 'Rete 192.168.1.0/24', a: 'router', tipo: 'nella rete', zona: 'Rete 192.168.1.0/24', ip: '' },
    ]);
  });

  it('sottoreti annidate: ogni sottorete scansionata è una zona, ogni dispositivo un nodo', () => {
    // Nella stessa LAN un PC con /22 e uno con /24 scansionano due sottoreti annidate; poi si scansiona
    // un'altra rete, così le due annidate sono entrambe remote.
    const r = inventarioRete({
      pc: [],
      scansioni: [
        scansione('2026-12-01T09:00:00+01:00', 'PC-A', '192.168.0.0/22', [host('192.168.0.1', { gateway: true }), host('192.168.2.50'), host('192.168.1.60')]),
        scansione('2026-12-02T09:00:00+01:00', 'PC-B', RETE, [host('192.168.1.70')]),
        scansione('2026-12-03T09:00:00+01:00', 'PC-C', '10.10.0.0/24', [host('10.10.0.1', { gateway: true }), host('10.10.0.5')]),
      ],
    });
    expect(r.mappa.zone.map((z) => z.nome)).toEqual(['Rete 10.10.0.0/24', 'Rete 192.168.0.0/22', 'Rete 192.168.1.0/24']);
    expect(r.dispositivi).toHaveLength(6);
    for (const d of r.dispositivi) expect(r.mappa.nodi.some((n) => n.ip === d.ip), d.ip).toBe(true);
    const ids = [...r.mappa.zone.map((z) => z.id), ...r.mappa.nodi.map((n) => n.id)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of r.mappa.linee) expect(ids.indexOf(l.da) >= 0 && ids.indexOf(l.a) >= 0, `${l.da} > ${l.a}`).toBe(true);
  });

  it('senza scansioni', () => {
    const r = inventarioRete({ pc: [pc('a', { ipv4: ['192.168.1.5/24'] })], scansioni: [] });
    expect(r).toEqual({
      dispositivi: [],
      postazioni: { a: nessuno },
      collegamenti: [],
      mappa: { larghezza: 0, altezza: 0, zone: [], nodi: [], linee: [] },
      scan: null,
      opzioni: { inventario: true, etichette: {}, pc: [] },
      reti: [],
    });
  });
});
