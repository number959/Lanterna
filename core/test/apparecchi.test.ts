import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoScan } from '../src/demo/sample';
import { simulatedInventory } from '../src/demo/simulate';
import type { InventoryHost, Scan } from '../src/engine';
import { cerca, ElencoReti, ordina, paginaWeb, servizi } from '../src/ui/apparecchi';
import { senzaAccavallare } from '../src/ui/charts';
import { scanTelefono } from './telefonofinto';

// L'elenco degli apparecchi trovati dal telefono: righe da leggere in 360 pixel, al posto della tabella con i MAC.

const tipi: Record<string, string> = { '192.168.1.1': 'Router', '192.168.1.20': 'Stampante', '192.168.1.100': 'NAS (archivio di rete)' };
const tipo = (h: InventoryHost) => tipi[h.ip];
const H: InventoryHost[] = [
  { ip: '192.168.1.100', name: 'archivio.home', rttMs: 2.4, services: ['_smb._tcp', '_http._tcp'] },
  { ip: '192.168.1.20', netbios: 'BROTHER', services: ['_ipp._tcp', '_pdl-datastream._tcp', '_uscan._tcp'] },
  { ip: '192.168.1.1', name: 'router.home', rttMs: 1.2, gateway: true },
  { ip: '192.168.1.9', rttMs: 40 },
];
const ip = (v: InventoryHost[]) => v.map((h) => h.ip.split('.')[3]);

describe('ordine e ricerca', () => {
  it('per indirizzo conta il numero, non le lettere', () => expect(ip(ordina(H, 'indirizzo', tipo))).toEqual(['1', '9', '20', '100']));
  it('per nome, tipo e tempo chi non ce l’ha va in fondo', () => {
    expect(ip(ordina(H, 'nome', tipo))).toEqual(['100', '20', '1', '9']);
    expect(ip(ordina(H, 'tipo', tipo))).toEqual(['100', '1', '20', '9']);
    expect(ip(ordina(H, 'tempo', tipo))).toEqual(['1', '100', '9', '20']);
  });
  it('si cerca per indirizzo, nome, tipo e servizio, come si legge sulla riga', () => {
    const trova = (q: string) => ip(H.filter((h) => cerca(h, tipo(h), q)));
    expect(trova('.20')).toEqual(['20']);
    expect(trova('brother')).toEqual(['20']);
    expect(trova('NAS')).toEqual(['100']);
    expect(trova('stampa')).toEqual(['20']);
    expect(trova('')).toHaveLength(4);
  });
});

describe('servizi e pagina web', () => {
  it('i servizi si dicono con parole, una volta sola; quelli che non si conoscono restano com’erano', () => {
    expect(servizi(H[1])).toEqual(['stampa', 'scansione']);
    expect(servizi({ ip: '', services: ['_strano._udp', '_airplay._tcp', '_raop._tcp'] })).toEqual(['strano', 'AirPlay']);
    expect(servizi(H[3])).toEqual([]);
  });
  it('si apre il router, e chi annuncia una pagina', () => {
    expect(paginaWeb(H[0])).toBe('http://192.168.1.100/');
    expect(paginaWeb(H[2])).toBe('http://192.168.1.1/');
    expect(paginaWeb(H[2], [{ port: 80, open: false }, { port: 443, open: true }])).toBe('https://192.168.1.1/');
    expect(paginaWeb({ ip: '192.168.1.5', services: ['_https._tcp'] })).toBe('https://192.168.1.5/');
    expect(paginaWeb(H[1])).toBeUndefined();
    // Un indirizzo che non è un indirizzo non diventa un collegamento.
    expect(paginaWeb({ ip: 'javascript:alert(1)', gateway: true })).toBeUndefined();
  });
});

describe('la scheda sul telefono', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('window', Object.assign(new EventTarget(), { PolarisTelefono: {}, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) }));
  });
  afterEach(() => vi.unstubAllGlobals());
  const disegna = async (scan: Scan) => {
    const { InventoryCard } = await import('../src/ui/infra');
    return renderToStaticMarkup(createElement(InventoryCard, { scan, live: true, source: 'agent', setInfra: () => {}, go: () => {} } as never));
  };

  it('righe al posto della tabella: niente MAC, e chi tace lo dice', async () => {
    const inv = simulatedInventory(demoScan), zitto = inv.hosts.find((h) => !h.self && !h.gateway)!.ip;
    inv.hosts = inv.hosts.map((h) => (h.ip === zitto ? { ...h, rttMs: undefined } : h));
    const html = await disegna(scanTelefono({ ...demoScan, infra: { inventory: inv } }));
    expect(html).not.toContain('<table');
    expect(html).not.toMatch(/MAC casual|Solo ARP|Produttore|questo PC|del PC/);
    expect(html.match(/class="appa"/g)).toHaveLength(inv.hosts.length);
    expect(html.match(/non risponde al ping/g)).toHaveLength(1);
    expect(html).toContain('questo telefono');
  });
});

describe('le reti attorno', () => {
  it('ogni riga dice segnale, canale e protezione, dalla rete più forte', () => {
    const html = renderToStaticMarkup(createElement(ElencoReti, { scan: scanTelefono(demoScan) })), righe = html.split('<li').slice(1);
    const dbm = righe.map((r) => Number(/(-\d+) dBm/.exec(r)![1]));
    expect(dbm).toEqual([...dbm].sort((a, b) => b - a));
    expect(righe.length).toBe(demoScan.wifi!.networks.length);
    for (const r of righe) expect(r).toMatch(/canale \d+, (2,4|5|6) GHz.*(WPA|WEP|senza password)/);
    expect(html).toContain('il telefono è collegato qui');
  });
  it('nello spettro si saltano solo i numeri che si accavallerebbero', () => {
    const canali = [36, 44, 52, 60, 100, 108, 116, 124, 132, 140, 149, 157, 165], x = (largo: number) => (ch: number) => ((ch - 36) * 5 * (largo - 58)) / 680;
    expect(senzaAccavallare(canali, x(354))).toEqual([36, 52, 100, 116, 132, 149, 165]);
    expect(senzaAccavallare(canali, x(900))).toEqual(canali);
    // A 2,4 GHz i tre canali che contano restano sempre.
    expect(senzaAccavallare([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], (ch) => ch * 17.9)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 13]);
  });
});
