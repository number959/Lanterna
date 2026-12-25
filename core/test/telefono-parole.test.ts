import { describe, expect, it } from 'vitest';
import { clinicScan } from '../src/demo/clinic';
import { demoScan } from '../src/demo/sample';
import { analyze, buildNetworkMap, METRICS, renderDocument, renderText, sampleIssues, stepLine, trafficScenarios } from '../src/engine';
import type { Adapter, Analysis, Scan, SurveySample } from '../src/engine';
import { momento, type LetturaWifi, type MomentoVivo } from '../src/engine/diretta';
import { misuraBase, soloPC } from '../src/engine/kb/telefono';
import { fraseIntera } from '../src/ui/cielo/frasi';
import { film, MIA, rete, sicura, T0, volte } from './wififinto';

// Chi misura è un telefono Android: nessun testo deve chiamarlo PC, né chiedere cose che su un telefono non si possono fare.

const clona = structuredClone;
const cambia = (s: Scan, f: (s: Scan) => void): Scan => { const c = clona(s); f(c); return c; };

const wlan = (altro: Partial<Adapter> = {}): Adapter => ({ name: 'wlan0', kind: 'wifi', up: true, ipv4: ['192.168.1.57/24'], ipv6: [], gateways: ['192.168.1.1'], dns: ['192.168.1.1'], ...altro });
const mobile: Adapter = { name: 'rmnet_data0', kind: 'mobile', up: true, ipv4: ['10.112.4.9/30'], ipv6: [], gateways: ['10.112.4.10'], dns: ['10.0.0.53'] };
const stanza = (room: string, altro: Partial<SurveySample> = {}): SurveySample => ({
  room, startedAt: '2026-12-25T15:00:00+01:00', durationMs: 30000, seconds: 30, ssid: 'Studio', band: '5', channel: 36, widthMhz: 80, phy: '802.11ac', rssi: volte(10, -58), medianDbm: -58, minDbm: -60, maxDbm: -56, p10Dbm: -60, spreadDb: 4,
  rxMbps: 520, txMbps: 390, bssids: ['aa:bb:cc:00:00:10'], roams: [], gateway: { target: '192.168.1.1', sent: 150, received: 150, lossPct: 0, medianMs: 4, p95Ms: 9, jitterMs: 2 }, ...altro,
});

/** Un'analisi intera fatta dal telefono, inventata: niente MAC, niente rumore, niente ripetizioni. */
const TELEFONO: Scan = {
  schema: 1,
  agent: { name: 'STARNET Polaris', version: '0.15.0', platform: 'android', host: 'Pixel 9', os: 'Android 16 (API 36)', startedAt: '2026-12-25T15:00:00+01:00', durationMs: 14000 },
  adapters: [mobile, wlan({ dhcpServer: '192.168.1.1' })],
  wifi: {
    source: 'android',
    connected: { interface: 'wlan0', ssid: 'Studio', bssid: 'aa:bb:cc:00:00:10', rssiDbm: -58, rxMbps: 520, txMbps: 390, phy: '802.11ac', band: '5', channel: 36, widthMhz: 80 },
    networks: [
      rete('Studio', 36, -58, { bssid: 'aa:bb:cc:00:00:10', connected: true, widthMhz: 80, centerChannel: 42, phy: '802.11ax', security: { ...sicura('wpa2', 'disabled'), wps: true }, bssLoad: { stations: 12, utilizationPct: 75 }, roaming: { k: false, v: true, r: false } }),
      rete('Studio', 6, -44, { bssid: 'aa:bb:cc:00:00:20', phy: '802.11n', security: sicura('wpa2') }),
      rete('Studio', 44, -49, { bssid: 'aa:bb:cc:00:00:30', widthMhz: 80, centerChannel: 42, phy: '802.11ax', security: sicura('open') }),
      rete('Studio', 36, -71, { bssid: 'aa:bb:cc:00:00:40', widthMhz: 80, centerChannel: 42, phy: '802.11ax', security: sicura('wpa2'), roaming: { k: true, v: true, r: true } }),
      rete('Studio Ospiti', 36, -59, { bssid: 'aa:bb:cc:00:00:11', security: sicura('open') }),
      rete('', 40, -66, { bssid: 'dd:ee:ff:00:00:01', widthMhz: 80, centerChannel: 42, security: sicura('wpa3') }),
      rete('Bar', 1, -70, { bssid: 'dd:ee:ff:00:00:02', security: sicura('wpa') }),
    ],
    survey: { rooms: [
      { name: 'Sala d’attesa', samples: [stanza('Sala d’attesa')] },
      { name: 'Ambulatorio', samples: [stanza('Ambulatorio', { rssi: volte(10, -83), medianDbm: -83, minDbm: -83, maxDbm: -83, p10Dbm: -83, spreadDb: 0, stuck: true, gateway: { target: '192.168.1.1', sent: 150, received: 120, lossPct: 20, medianMs: 60, p95Ms: 200, jitterMs: 45 } })] },
      { name: 'Corridoio', samples: [stanza('Corridoio', { band: '2.4', channel: 6, medianDbm: -74, p10Dbm: -82, spreadDb: 16, bssids: ['aa:bb:cc:00:00:20', 'aa:bb:cc:00:00:10'], roams: [{ atMs: 9000, from: 'aa:bb:cc:00:00:20', to: 'aa:bb:cc:00:00:10', fromDbm: -80, toDbm: -62 }], gateway: { target: '192.168.1.1', sent: 150, received: 0, lossPct: 100 }, scan: { fresh: 9, stale: 0, connectedDbm: -74, utilizationPct: 80, stations: 20, alternatives: [{ bssid: 'aa:bb:cc:00:00:10', band: '5', channel: 36, rssiDbm: -60 }, { bssid: 'aa:bb:cc:00:00:30', band: '2.4', channel: 6, rssiDbm: -55 }], neighbors: { visible: 14, cochannel: 5, strong: 4, strongestDbm: -60 } } })] },
    ] },
  },
  gateway: {
    ip: '192.168.1.1',
    ping: { target: '192.168.1.1', sent: 20, received: 17, minMs: 3, avgMs: 62, maxMs: 200, jitterMs: 41, samples: [4, null, 90], method: 'icmp' },
    ports: [{ port: 23, service: 'telnet', open: true }, { port: 139, service: 'netbios', open: true }, { port: 80, service: 'http', open: true }, { port: 443, service: 'https', open: false }, { port: 445, service: 'smb', open: true }],
    upnp: { found: true, igd: true, devices: [{ friendlyName: 'Router di prova', manufacturer: 'Prova', modelName: 'R1' }], externalIp: '100.70.1.2' },
    web: { title: 'Router', https: false },
  },
  internet: {
    targets: [{ target: '1.1.1.1', label: 'Cloudflare', sent: 20, received: 18, minMs: 60, avgMs: 95, maxMs: 200, jitterMs: 38, method: 'icmp' }],
    traceroute: [{ ttl: 1, ip: '192.168.1.1', rttMs: 60 }, { ttl: 2, ip: '192.168.0.1', rttMs: 61 }, { ttl: 3 }, { ttl: 4, ip: '1.1.1.1', rttMs: 95 }],
    traceTarget: '1.1.1.1',
    mtu: { mtu: 1392, method: 'icmp' },
    http: [{ url: 'https://www.google.com/generate_204', ok: true, status: 204, timeMs: 1200 }],
    speed: { startedAt: '2026-12-25T15:02:00+01:00', durationMs: 22000, provider: 'M-Lab', server: { city: 'Milan', country: 'IT' }, download: { mbps: 62, bytes: 77_000_000, ms: 10000, minRttMs: 20, rttMs: 180, retransPct: 7, bloatMs: 160 }, upload: { mbps: 18, bytes: 22_000_000, ms: 10000, bloatMs: 45 } },
  },
  dns: clona(demoScan.dns),
  infra: {
    inventory: {
      subnet: '192.168.1.0/24', startedAt: '2026-12-25T15:03:00+01:00', durationMs: 9000, scanned: 254,
      hosts: [
        { ip: '192.168.1.57', self: true, name: 'Pixel 9' }, { ip: '192.168.1.1', gateway: true, name: 'router.lan', rttMs: 4 }, { ip: '192.168.1.20', name: 'accettazione', netbios: 'ACCETTAZIONE', roles: ['workstation'], ttl: 128, rttMs: 6 },
        { ip: '192.168.1.30', name: 'stampante', services: ['_ipp._tcp'], rttMs: 12 }, { ip: '192.168.1.40' }, { ip: '192.168.1.41', rttMs: 90 },
      ],
    },
    reach: clona(clinicScan.infra!.reach!),
    assessment: clona(clinicScan.infra!.assessment),
    certs: clona(clinicScan.infra!.certs),
  },
  errors: [],
} as Scan;

const senzaPosizione = (perche: string) => cambia(TELEFONO, (s) => { Object.assign(s.wifi!, { networks: [], error: perche }); Object.assign(s.wifi!.connected!, { ssid: '', bssid: '' }); });
const CASI: Record<string, Scan> = {
  completo: TELEFONO,
  'permesso negato': senzaPosizione('manca il permesso di posizione precisa'),
  'posizione spenta': senzaPosizione('la posizione del telefono è spenta'),
  'solo dati mobili': cambia(TELEFONO, (s) => { s.adapters = [mobile]; delete s.wifi!.connected; s.wifi!.networks = []; delete s.wifi!.survey; delete s.infra; s.gateway = { ip: '10.112.4.10', ping: { target: '10.112.4.10', sent: 20, received: 0 } }; }),
  'misura uscita dai dati mobili': cambia(TELEFONO, (s) => { s.gateway!.ping!.received = 0; s.gateway!.ports = []; delete s.gateway!.upnp; delete s.gateway!.web; delete s.infra; s.errors = [{ probe: 'rete', message: 'Il telefono sta usando i dati mobili: spegnili e ripeti l\'analisi' }]; }),
  'niente rete': cambia(TELEFONO, (s) => { s.adapters = [wlan({ up: false, ipv4: [], gateways: [], dns: [] })]; delete s.wifi!.connected; s.wifi!.networks = []; delete s.gateway; delete s.internet; delete s.dns; delete s.infra; }),
  'Wi-Fi senza Internet': cambia(TELEFONO, (s) => { s.internet!.targets[0].received = 0; delete s.internet!.traceroute; delete s.internet!.speed; s.internet!.http = [{ url: 'https://www.google.com/generate_204', ok: false, error: 'timeout' }]; }),
  'portale di accesso': cambia(TELEFONO, (s) => { s.internet!.targets[0].received = 0; s.internet!.http = [{ url: 'http://connectivitycheck.gstatic.com/generate_204', ok: false, status: 302 }]; }),
  'senza DHCP': cambia(TELEFONO, (s) => { s.adapters = [wlan()]; }),
  'indirizzo automatico': cambia(TELEFONO, (s) => { s.adapters = [wlan({ ipv4: ['169.254.8.8/16'], gateways: [], dns: [] })]; delete s.gateway; }),
  'cavo': cambia(TELEFONO, (s) => { s.adapters = [{ ...wlan(), name: 'eth0', kind: 'ethernet', linkMbps: 100 }]; delete s.wifi!.connected; }),
};
// Le due dimostrazioni come se le avesse misurate un telefono: portano dentro tutti gli altri giudizi della rete.
for (const [nome, base] of [['Casa', demoScan], ['Clinica', clinicScan]] as const) {
  const s = cambia(base, (x) => {
    Object.assign(x.agent, { platform: 'android', host: 'Pixel 9', os: 'Android 16 (API 36)' });
    delete x.pc; delete x.firewall; delete x.agent.domain; delete x.agent.elevated;
    x.lan = undefined;
    x.wifi!.source = 'android';
    x.adapters = x.adapters.filter((a) => a.kind === 'wifi').map((a) => ({ ...a, name: 'wlan0', description: undefined, mac: undefined, up: true }));
    if (!x.adapters.length) x.adapters = [wlan()];
    if (x.gateway) delete x.gateway.mac;
    for (const i of [x.infra?.inventory, ...(x.infra?.remote ?? [])]) for (const h of i?.hosts ?? []) { delete h.mac; delete h.vendor; delete h.randomMac; }
    if (x.infra?.discovery) { delete x.infra.discovery.l2; delete x.infra.discovery.ad; }
  });
  CASI[nome] = s;
  for (const dbm of [-50, -70, -88]) for (const band of ['2.4', '5'] as const) for (const phy of ['802.11g', '802.11n', '802.11ax']) for (const mbps of [20, 100, 400])
    CASI[`${nome} ${dbm} ${band} ${phy} ${mbps}`] = cambia(s, (x) => { Object.assign(x.wifi!.connected ?? {}, { rssiDbm: dbm, band, phy, rxMbps: mbps, txMbps: mbps }); for (const b of x.wifi!.networks) if (b.connected) b.rssiDbm = dbm; });
}

/** Parole che su un telefono sono sbagliate o impossibili. */
const VIETATE = /\bPC\b|computer|Windows|PowerShell|Gestione dispositivi|Pannello di controllo|[Pp]rompt|ipconfig|\bdriver\b|[Pp]ortatile|Polaris\.exe|polaris-cli|come amministratore|serve l'amministratore|scheda Wi-Fi|sched[ae] di rete|\bARP\b|\bMAC\b|[Oo]gni secondo|nessuna rete vicina/g;
/** Dove la parola è giusta: parla di altri apparecchi della rete, o di chi non è il telefono. */
const ECCEZIONI: [RegExp, string][] = [
  [/\b(?:i|ai|dei|sui|un) PC\b/gi, 'gli altri PC della rete, o un PC da prendere apposta: mai chi misura'],
  [/PC collegato al modem con il cavo/g, 'la misura certificata AGCOM (Ne.Me.Sys.) si fa solo da un PC'],
  [/Condivisione file Windows legacy/g, 'il servizio che il router espone si chiama così'],
  [/postazione Windows \(NetBIOS\)|tipico di Windows|produttore di PC o di schede di rete per PC|scheda di rete virtuale|telefono o un portatile/g, 'perché un altro apparecchio è riconosciuto come computer'],
  [/(?:righe|tabella) ARP|MAC per porta|Produttore \(dal MAC\)|MAC casuale(?: \(privacy\))?/g, 'li danno router e switch con la lettura SNMP del tecnico, non il telefono'],
  [/\[MAC\]|Non contiene numeri di serie, indirizzi MAC/g, 'il documento copre gli indirizzi degli access point, e lo dice'],
  [/Android non dà alle app gli indirizzi MAC/g, 'spiega perché mancano'],
  [/sensore, ogni secondo/g, 'il sensore legge davvero ogni secondo'],
];
const pulisci = (t: string) => ECCEZIONI.reduce((x, [re]) => x.replace(re, ''), t);
/** Tutto quello che si è controllato: alla fine si vede se un'eccezione non serve più. */
const letti: string[] = [];
const sbagliate = (testi: string[]) => {
  letti.push(...new Set(testi));
  return [...new Set(testi.flatMap((t) => { const p = pulisci(t).match(VIETATE); return p ? [`${[...new Set(p)].join(', ')} → ${t.replace(/\s+/g, ' ').slice(0, 260)}`] : []; }))];
};
const dentro = (x: unknown, out: string[] = []): string[] => {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) for (const y of x) dentro(y, out);
  else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) if (['id', 'actions', 'category', 'metric', 'open', 'findings', 'kind', 'severity', 'sev'].indexOf(k) < 0) dentro(y, out);
  return out;
};
const senzaHtml = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, '').split(/<[^>]+>/).filter(Boolean);
const trova = (a: Analysis, id: string) => a.findings.find((f) => f.id === id)!;

describe('le parole di un telefono', () => {
  it('giudizi, misure spiegate e titolo', () => {
    const testi: string[] = [];
    for (const s of Object.values(CASI)) {
      const a = analyze(s);
      testi.push(a.headline, ...dentro(a.findings), ...dentro(a.findings.map((f) => METRICS[f.metric])), ...a.findings.map(fraseIntera));
    }
    expect(testi.length).toBeGreaterThan(5000);
    expect(sbagliate(testi)).toEqual([]);
  });

  it('piano e passi', () => {
    const passi: string[] = [];
    for (const s of Object.values(CASI)) for (const p of analyze(s).plan) passi.push(p.action.title, p.action.why, p.action.check ?? '', ...p.action.steps.map((x) => stepLine(x)));
    expect(sbagliate(passi)).toEqual([]);
  });

  it('rapporto di testo e documento stampabile', () => {
    const testi: string[] = [];
    for (const s of Object.values(CASI)) {
      const a = analyze(s);
      for (const verbose of [false, true]) {
        const t = renderText(s, a, { verbose });
        testi.push(...t.replace(/\s+/g, ' ').split(/(?<=[.;:]) /));
        expect(t.split('\n').filter((r) => r.length > 90)).toEqual([]);
      }
      testi.push(...senzaHtml(renderDocument(s, a)));
    }
    expect(sbagliate(testi)).toEqual([]);
  });

  it('mappa della rete e traffico spiegato', () => {
    const testi: string[] = [];
    for (const s of Object.values(CASI)) {
      const m = buildNetworkMap(s, analyze(s));
      testi.push(...dentro([m.nodes, m.segments, m.links, m.flows, m.notes]), ...dentro(trafficScenarios(m, s)));
    }
    expect(sbagliate(testi)).toEqual([]);
    const io = buildNetworkMap(TELEFONO, analyze(TELEFONO)).nodes.find((n) => n.self)!;
    expect([io.kind, io.label, io.reasons[0]]).toEqual(['phone', 'Pixel 9', 'è il telefono su cui gira Polaris']);
  });

  it('misura di una stanza', () => {
    const testi: string[] = [];
    for (const medianDbm of [-50, -65, -70, -76, -90]) for (const altro of TELEFONO.wifi!.survey!.rooms) for (const lossPct of [0, 2, 20, 100])
      testi.push(...dentro(sampleIssues({ ...altro.samples[0], medianDbm, gateway: { target: '192.168.1.1', sent: 150, received: 150 - 1.5 * lossPct, lossPct, medianMs: 60, p95Ms: 90, jitterMs: 40 } }, () => 'AP A', ['192.168.1.1'], 'telefono')));
    expect(testi.length).toBeGreaterThan(200);
    expect(sbagliate(testi)).toEqual([]);
  });

  it('Wi-Fi in diretta', () => {
    const righe: (Partial<LetturaWifi> | null)[] = [null, {}, { rssiDbm: -85 }, { rssiDbm: -70, ping: [900, null, null] }, { rxMbps: 6, txMbps: 6 }, { trasmessi: undefined, ripetuti: undefined }, { ssid: '', bssid: '' }, { bssid: 'aa:bb:cc:00:00:99' }, { banda: '2.4', canale: 6 }, { canale: undefined }, { ping: [], senzaPing: 'la scheda Wi-Fi non ha un gateway IPv4' } as Partial<LetturaWifi>];
    const testi: string[] = [];
    for (const a of righe) for (const b of righe) for (const reti of [[MIA], [MIA, rete('Casa', 40, -40, { widthMhz: 80, centerChannel: 42 }), rete('Altra', 36, -45, { widthMhz: 80, centerChannel: 42 })], []]) for (const cercato of [T0, undefined]) {
      const l = film([...volte(20, a), ...volte(12, b)]);
      let v: MomentoVivo | undefined;
      for (let i = 1; i <= l.length; i++) { v = momento(l.slice(0, i), reti, cercato, v, 'telefono'); if (v) testi.push(...dentro([v.risposte, v.frase])); }
    }
    expect(testi.length).toBeGreaterThan(5000);
    expect(sbagliate(testi)).toEqual([]);
  });

  it('ogni eccezione serve davvero', () => {
    const tutto = letti.join('\n');
    for (const [re, perche] of ECCEZIONI) expect(tutto.search(re), perche).toBeGreaterThan(-1);
  });
});

describe('i casi che ha solo un telefono', () => {
  const di = (caso: string) => analyze(CASI[caso]);
  const casi = (caso: string, id: string) => { const f = trova(di(caso), id); return f && [f.severity, f.value]; };

  it('senza il permesso, o con la posizione spenta, non dice «nessuna rete»', () => {
    for (const caso of ['permesso negato', 'posizione spenta']) {
      const f = trova(di(caso), 'wifi.networks');
      expect([f.severity, f.value]).toEqual(['unknown', 'non lette']);
      expect(f.verdict).toContain(CASI[caso].wifi!.error);
      expect(f.verdict).toMatch(/permesso di posizione precisa.*posizione accesa/);
      expect(casi(caso, 'wifi.rssi')).toEqual(['ok', '-58 dBm (84%)'].map((x) => (x === 'ok' ? 'ok' : expect.stringContaining('-58'))));
    }
  });

  it('i soli dati mobili non sono un guasto della rete', () => {
    const a = di('solo dati mobili');
    expect(casi('solo dati mobili', 'lan.address')).toEqual(['unknown', 'dati mobili']);
    expect(a.headline).toMatch(/^Rete non misurata/);
    // Il router dell'operatore non risponde ai ping: non si giudica, e non finisce nel piano.
    expect(a.findings.filter((f) => /^(lan\.gw|net\.|dns\.|router\.|sec\.)/.test(f.id) && !f.id.startsWith('net.speed') && f.id !== 'net.bufferbloat').map((f) => f.id)).toEqual([]);
    expect(a.plan.map((p) => p.action.id).filter((x) => x !== 'speed-compare-contract' && x !== 'enable-sqm')).toEqual([]);
  });

  it('collegato al Wi-Fi ma misurato dai dati mobili: si spengono e si ripete', () => {
    const a = di('misura uscita dai dati mobili');
    expect(casi('misura uscita dai dati mobili', 'lan.gateway')).toEqual(['unknown', 'non misurato']);
    expect(a.headline).toContain('dati mobili');
    expect(a.findings.some((f) => f.id === 'net.latency' || f.id === 'dns.time')).toBe(false);
  });

  it('Wi-Fi senza Internet, e portale di accesso', () => {
    expect(casi('Wi-Fi senza Internet', 'net.latency')).toEqual(['crit', 'nessuna risposta']);
    expect(trova(di('Wi-Fi senza Internet'), 'net.latency').verdict).toContain('sta usando i dati mobili');
    const p = trova(di('portale di accesso'), 'net.http');
    expect(p.verdict).toMatch(/pagina di accesso.*completa l'accesso/);
    expect(p.actions).toEqual([]);
  });

  it('senza DHCP non inventa chi ha dato l’indirizzo', () => {
    expect(trova(di('senza DHCP'), 'lan.address').verdict).toContain('Android non dice quale server DHCP');
    expect(trova(di('completo'), 'lan.address').verdict).toContain('assegnato dal router');
  });

  it('un telefono vecchio non è un difetto della rete', () => {
    const f = trova(analyze(cambia(TELEFONO, (s) => { s.wifi!.connected!.phy = '802.11n'; })), 'wifi.phy');
    expect([f.severity, f.actions]).toEqual(['info', []]);
    expect(f.verdict).toContain('il limite è questo telefono, non la rete');
  });

  it('una CA interna, che il telefono non può conoscere, è un’informazione', () => {
    const s = cambia(TELEFONO, (x) => { x.infra!.certs!.results = [{ ...x.infra!.certs!.results![0], host: 'gestionale.lan', port: 443, ok: true, daysLeft: 300, lifetimeDays: 365, trust: 'untrusted-root', selfSigned: false, issuer: 'CA Studio', nameMatch: true, legacyOnly: false, legacyToo: false, weakSig: false, cnOnly: false, clientCert: false, keyType: 'EC', keyBits: 256 }]; });
    const cert = (x: Scan) => analyze(x).findings.find((f) => f.id.startsWith('infra.cert.'))!.severity;
    expect(cert(s)).toBe('info');
    expect(cert(cambia(s, (x) => { x.agent.platform = 'windows'; }))).toBe('warn');
  });

  it('niente di quello che su un telefono non esiste: né voto, né «non misurato», né passi', () => {
    for (const s of Object.values(CASI)) {
      const a = analyze(s);
      expect(a.categories.some((c) => c.category === 'pc')).toBe(false);
      expect(a.findings.filter((f) => soloPC(misuraBase(f.metric)) || f.id === 'sec.firewall').map((f) => f.id)).toEqual([]);
      expect(a.plan.filter((p) => soloPC(p.action.id)).map((p) => p.action.id)).toEqual([]);
    }
  });
});
