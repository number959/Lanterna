import { clinicScan } from '../src/demo/clinic';
import { demoScan } from '../src/demo/sample';
import { ASSESS_QUESTIONS } from '../src/engine';
import type { Adapter, CertResult, PhoneData, Scan, SurveySample } from '../src/engine';
import { rete, sicura, volte } from './wififinto';

// Analisi fatte da un telefono Android, inventate, e le parole che su un telefono non devono comparire.

const clona = structuredClone;
export const cambia = (s: Scan, f: (s: Scan) => void): Scan => { const c = clona(s); f(c); return c; };

const wlan = (altro: Partial<Adapter> = {}): Adapter => ({ name: 'wlan0', kind: 'wifi', up: true, ipv4: ['192.168.1.57/24'], ipv6: [], gateways: ['192.168.1.1'], dns: ['192.168.1.1'], ...altro });
const mobile: Adapter = { name: 'rmnet_data0', kind: 'mobile', up: true, ipv4: ['10.112.4.9/30'], ipv6: [], gateways: ['10.112.4.10'], dns: ['10.0.0.53'] };
const stanza = (room: string, altro: Partial<SurveySample> = {}): SurveySample => ({
  room, startedAt: '2026-12-25T15:00:00+01:00', durationMs: 30000, seconds: 30, ssid: 'Studio', band: '5', channel: 36, widthMhz: 80, phy: '802.11ac', rssi: volte(10, -58), medianDbm: -58, minDbm: -60, maxDbm: -56, p10Dbm: -60, spreadDb: 4,
  rxMbps: 520, txMbps: 390, bssids: ['aa:bb:cc:00:00:10'], roams: [], gateway: { target: '192.168.1.1', sent: 150, received: 150, lossPct: 0, medianMs: 4, p95Ms: 9, jitterMs: 2 }, ...altro,
});

/** Le parole esatte dell'agente (guscio.go e wifi.go in windows/telefono, internal/collect/collect.go): da lì il motore riconosce i dati mobili, la VPN e la rete che non c'è o che cambia. */
export const DICE = {
  muto: 'Android non ha ancora detto come è collegato il telefono: riprova tra qualche secondo',
  senza: 'il telefono non è collegato a una rete locale: collega il telefono al Wi-Fi e ripeti l\'analisi',
  mobili: 'Il telefono sta usando i dati mobili: spegnili e ripeti l\'analisi',
  vpn: 'Il telefono sta usando una VPN: spegnila e ripeti l\'analisi',
  ignota: 'Android non dice da quale rete esce il telefono: aspetta qualche secondo e ripeti l\'analisi',
  cambiata: 'durante l\'analisi la rete è cambiata: resta collegato alla stessa e ripeti l\'analisi',
  permesso: 'manca il permesso di posizione: senza, Android nasconde il nome della rete, gli access point e le reti vicine',
  approssimativa: 'il permesso di posizione è solo approssimativo: serve quello della posizione precisa, se no Android nasconde il nome della rete e le reti vicine',
  posizione: 'la posizione del telefono è spenta: oltre al permesso di posizione va accesa, se no Android nasconde il nome della rete e le reti vicine',
  spento: 'il Wi-Fi del telefono è spento: accendilo e ripeti',
  limite: 'Android fa al massimo 4 ricerche delle reti ogni 2 minuti: riprova tra poco',
  salute: 'Android non ha detto come sta il telefono: ripeti l\'analisi',
};
const errore = (message: string) => [{ probe: 'Schede di rete e indirizzi', message }];

/** Fuori da Windows l'agente non verifica se un certificato è attendibile: il campo manca. */
const senzaFiducia = ({ trust: _t, ...r }: CertResult): CertResult => r;

/** Un telefono che sta bene. */
export const STA_BENE: PhoneData = {
  storage: { totalGB: 128, freeGB: 41.2 },
  battery: { levelPct: 87, status: 'charging', plugged: 'usb', health: 'good', tempC: 31.4, voltageV: 4.12, cycles: 212, chargeMAh: 3900, fullInMin: 30 },
  memory: { totalMB: 7600, availableMB: 3072 },
  system: { thermal: 0, powerSave: false, patch: '2026-11-05', uptimeSec: 93600, screenLock: true, cores: 8, chip: 'Google Tensor G4' },
};
/** E uno a cui va male tutto. */
const STA_MALE: PhoneData = {
  storage: { totalGB: 64, freeGB: 1.1 },
  battery: { levelPct: 9, status: 'discharging', health: 'dead', tempC: 61 },
  memory: { totalMB: 2800, availableMB: 210, low: true },
  system: { thermal: 4, powerSave: true, patch: '2023-04-05', uptimeSec: 41 * 86400, screenLock: false, cores: 8 },
};

/** Un'analisi intera fatta dal telefono, inventata: niente MAC, niente rumore, niente ripetizioni. */
export const TELEFONO: Scan = {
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
    certs: { ...clona(clinicScan.infra!.certs!), results: clinicScan.infra!.certs!.results!.map(senzaFiducia) },
  },
  phone: STA_MALE,
  errors: [],
} as Scan;

const prova = (target: string, avgMs: number) => ({ target, sent: 20, received: 20, minMs: avgMs, avgMs, maxMs: avgMs + 1, jitterMs: 1, method: 'icmp' as const });
/** Una casa sana vista senza il permesso di posizione, com'è arrivata dall'agente vero nella rete di prova: tutto a posto, reti vicine non lette. */
export const SANO: Scan = {
  schema: 1, agent: TELEFONO.agent, adapters: [wlan({ dhcpServer: '192.168.1.1', linkMbps: 866 }), mobile],
  wifi: { source: 'android', connected: { interface: 'Wi-Fi', ssid: '', rssiDbm: -54, rxMbps: 780, txMbps: 866, phy: '802.11ax', band: '5', channel: 36, auth: 'WPA2-Personal' }, networks: [], error: DICE.permesso },
  gateway: { ip: '192.168.1.1', ping: prova('192.168.1.1', 3), ports: [{ port: 23, service: 'telnet', open: false }, { port: 80, service: 'http', open: false }], upnp: { found: false, igd: false, devices: [] } },
  internet: { targets: [prova('1.1.1.1', 12)], traceroute: [{ ttl: 1, ip: '192.168.1.1', rttMs: 3 }, { ttl: 2, ip: '1.1.1.1', rttMs: 12 }], traceTarget: '1.1.1.1', http: [{ url: 'https://www.google.com/generate_204', ok: true, status: 204, timeMs: 60 }] },
  dns: { system: [{ server: '192.168.1.1', label: 'Router', ok: true, timeMs: 8 }], public: [{ server: '1.1.1.1', label: 'Cloudflare', ok: true, timeMs: 12 }] },
  phone: STA_BENE,
  errors: [],
} as Scan;
const inventario = (hosts: NonNullable<NonNullable<Scan['infra']>['inventory']>['hosts']) => cambia(SANO, (s) => { s.infra = { inventory: { subnet: '192.168.1.0/24', startedAt: '2026-12-25T15:03:00+01:00', durationMs: 9000, scanned: 253, hosts } }; });
const io = { ip: '192.168.1.57', self: true }, router = { ip: '192.168.1.1', gateway: true, name: 'router.lan', rttMs: 4 };

const senzaPosizione = (perche: string) => cambia(TELEFONO, (s) => { Object.assign(s.wifi!, { networks: [], error: perche }); Object.assign(s.wifi!.connected!, { ssid: '', bssid: '' }); });
/** La rete da controllare non c'è: l'agente non misura niente. */
const senzaRete = (adapters: Adapter[], message: string, wifi: Partial<NonNullable<Scan['wifi']>> = {}) => cambia(SANO, (s) => {
  s.adapters = adapters; s.errors = errore(message); s.wifi = { source: 'android', networks: [], ...wifi };
  delete s.gateway; delete s.internet; delete s.dns;
});
/** Collegato al Wi-Fi, ma le misure uscirebbero da un'altra parte: l'agente non ne fa. */
const fuori = (message: string) => cambia(SANO, (s) => { s.errors = errore(message); delete s.gateway; delete s.internet; delete s.dns; });
export const CASI: Record<string, Scan> = {
  completo: TELEFONO,
  'permesso negato': senzaPosizione(DICE.permesso),
  'posizione spenta': senzaPosizione(DICE.posizione),
  'solo dati mobili': cambia(TELEFONO, (s) => { s.adapters = [mobile]; delete s.wifi!.connected; s.wifi!.networks = []; delete s.wifi!.survey; delete s.infra; s.gateway = { ip: '10.112.4.10', ping: { target: '10.112.4.10', sent: 20, received: 0 } }; }),
  'misura uscita dai dati mobili': cambia(TELEFONO, (s) => { s.gateway!.ping!.received = 0; s.gateway!.ports = []; delete s.gateway!.upnp; delete s.gateway!.web; delete s.infra; s.errors = errore(DICE.mobili); }),
  'niente rete': senzaRete([], DICE.senza, { networks: TELEFONO.wifi!.networks.map((b) => ({ ...b, connected: false })) }),
  'Wi-Fi spento': senzaRete([], DICE.senza, { error: DICE.spento }),
  'Android non ha ancora detto': senzaRete([], DICE.muto),
  'VPN accesa': fuori(DICE.vpn),
  'Android non dice da dove esce': fuori(DICE.ignota),
  'rete cambiata a metà': fuori(DICE.cambiata),
  'rete aperta senza permesso': cambia(SANO, (s) => { s.wifi!.connected!.auth = 'Aperta'; }),
  'posizione approssimativa': cambia(SANO, (s) => { s.wifi!.error = DICE.approssimativa; }),
  'ricerca negata': cambia(TELEFONO, (s) => { s.wifi!.error = `${DICE.limite}. Le reti qui sotto sono dell'ultima ricerca riuscita.`; }),
  'uno risponde per tutti': inventario([io, router, ...volte(252, 0).map((_, i) => ({ ip: `192.168.1.${i + 2}`, rttMs: 9 })).filter((h) => h.ip !== io.ip)]),
  'nessun apparecchio': inventario([io]),
  'Wi-Fi senza Internet': cambia(TELEFONO, (s) => { s.internet!.targets[0].received = 0; delete s.internet!.traceroute; delete s.internet!.speed; s.internet!.http = [{ url: 'https://www.google.com/generate_204', ok: false, error: 'timeout' }]; }),
  'portale di accesso': cambia(TELEFONO, (s) => { s.internet!.targets[0].received = 0; s.internet!.http = [{ url: 'http://connectivitycheck.gstatic.com/generate_204', ok: false, status: 302 }]; }),
  'senza DHCP': cambia(TELEFONO, (s) => { s.adapters = [wlan()]; }),
  'indirizzo automatico': cambia(TELEFONO, (s) => { s.adapters = [wlan({ ipv4: ['169.254.8.8/16'], gateways: [], dns: [] })]; delete s.gateway; }),
  // Una rete grande e trascurata: porta dentro le azioni che le altre analisi non fanno comparire.
  'rete da rifare': cambia(TELEFONO, (s) => {
    s.adapters = [wlan({ ipv4: ['10.20.0.57/16'], gateways: ['10.20.0.1'] })];
    s.wifi!.networks[0].security = sicura('wep');
    s.internet!.speed!.download!.bloatMs = 600;
    s.infra!.inventory!.hosts.push(...volte(240, 0).map((_, i) => ({ ip: `192.168.1.${i + 2}`, rttMs: 9 })));
    s.infra!.assessment = { answers: Object.fromEntries(ASSESS_QUESTIONS.map((q, i) => [q.id, i % 4 ? 'no' : 'partial'])) };
    s.infra!.certs!.results = [{ ...s.infra!.certs!.results![0], ok: true, daysLeft: -5, nameMatch: false, tlsVersion: 'TLS 1.0' }];
  }),
  'telefono così così': cambia(SANO, (s) => { s.phone = { storage: { totalGB: 128, freeGB: 8.4 }, battery: { levelPct: 64, status: 'not-charging', plugged: 'wireless', health: 'overheat', tempC: 46.2 }, memory: { totalMB: 5600, availableMB: 1500 }, system: { thermal: 3, powerSave: false, patch: '2026-08-05', uptimeSec: 300, screenLock: true } }; }),
  'telefono al freddo': cambia(SANO, (s) => { s.phone = { battery: { levelPct: 100, status: 'full', plugged: 'ac', health: 'cold', tempC: -4 }, system: { thermal: 2, powerSave: false, screenLock: true } }; }),
  'telefono con il caricatore sbagliato': cambia(SANO, (s) => { s.phone = { battery: { levelPct: 40, health: 'overvoltage' } }; }),
  'telefono con la batteria guasta': cambia(SANO, (s) => { s.phone = { battery: { levelPct: 40, status: 'charging', plugged: 'dock', health: 'failure', tempC: 20 } }; }),
  'telefono che non dice niente': cambia(SANO, (s) => { s.phone = { battery: { levelPct: 40 } }; }),
  'telefono non letto': cambia(SANO, (s) => { delete s.phone; s.errors = [{ probe: 'Telefono: spazio, batteria e sistema', message: DICE.salute }]; }),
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
    if (x.infra?.certs?.results) x.infra.certs.results = x.infra.certs.results.map(senzaFiducia);
    if (x.infra?.discovery) { delete x.infra.discovery.l2; delete x.infra.discovery.ad; }
  });
  CASI[nome] = s;
  for (const dbm of [-50, -70, -88]) for (const band of ['2.4', '5'] as const) for (const phy of ['802.11g', '802.11n', '802.11ax']) for (const mbps of [20, 100, 400])
    CASI[`${nome} ${dbm} ${band} ${phy} ${mbps}`] = cambia(s, (x) => { Object.assign(x.wifi!.connected ?? {}, { rssiDbm: dbm, band, phy, rxMbps: mbps, txMbps: mbps }); for (const b of x.wifi!.networks) if (b.connected) b.rssiDbm = dbm; });
}

/** Parole che su un telefono sono sbagliate o impossibili. */
export const VIETATE = /\bPC\b|computer|Windows|PowerShell|Gestione dispositivi|Pannello di controllo|\bprompt\b|ipconfig|\bdriver\b|portatile|Polaris\.exe|polaris-cli|come amministratore|serve l'amministratore|scheda Wi-Fi|sched[ae] di rete|\bARP\b|\bMAC\b|ogni secondo|nessuna rete vicina|\bclic\b|\bCtrl\b|\bmouse\b|tasto destro|\bTerminale\b/gi;
/** Dove la parola è giusta: parla di altri apparecchi della rete, o di chi non è il telefono. */
export const ECCEZIONI: [RegExp, string][] = [
  [/\b(?:i|ai|dei|sui) PC\b|\bPC, ospiti|server, PC e\b/gi, 'gli altri PC della rete: mai chi misura'],
  [/PC collegato al modem con il cavo|misurata da un PC con il cavo|Polaris per Windows|Polaris su un PC della struttura/g, 'quello che si fa solo da un PC: la linea con il cavo, la misura certificata AGCOM (Ne.Me.Sys.) e l’attendibilità di un certificato'],
  [/un PC o un altro telefono nello stesso punto/g, 'spiega che le misure valgono per questo telefono'],
  [/PORTATILE-DEMO/g, 'il nome di un apparecchio della dimostrazione'],
  [/Schede di rete e indirizzi/g, 'il nome della misura che non è riuscita, uguale per tutti'],
  [/Condivisione file Windows legacy/g, 'il servizio che il router espone si chiama così'],
  [/postazione Windows \(NetBIOS\)|tipico di Windows|produttore di PC o di schede di rete per PC|scheda di rete virtuale|telefono o un portatile/g, 'perché un altro apparecchio è riconosciuto come computer'],
  [/(?:righe|tabella) ARP|MAC per porta|Produttore \(dal MAC\)|MAC casuale(?: \(privacy\))?/g, 'li danno router e switch con la lettura SNMP del tecnico, non il telefono'],
  [/\[MAC\]|Non contiene numeri di serie, indirizzi MAC/g, 'il documento copre gli indirizzi degli access point, e lo dice'],
  [/Android non dà alle app gli indirizzi MAC/g, 'spiega perché mancano'],
  [/sensore, ogni secondo/g, 'il sensore legge davvero ogni secondo'],
];
const pulisci = (t: string) => ECCEZIONI.reduce((x, [re]) => x.replace(re, ''), t);
/** Tutto quello che si è controllato: alla fine si vede se un'eccezione non serve più. */
export const letti: string[] = [];
export const sbagliate = (testi: string[]) => {
  letti.push(...new Set(testi));
  return [...new Set(testi.flatMap((t) => { const p = pulisci(t).match(VIETATE); return p ? [`${[...new Set(p)].join(', ')} → ${t.replace(/\s+/g, ' ').slice(0, 260)}`] : []; }))];
};
export const dentro = (x: unknown, out: string[] = []): string[] => {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) for (const y of x) dentro(y, out);
  else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) if (['id', 'actions', 'category', 'metric', 'open', 'findings', 'kind', 'severity', 'sev'].indexOf(k) < 0) dentro(y, out);
  return out;
};
export const senzaHtml = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, '').split(/<[^>]+>/).filter(Boolean);
