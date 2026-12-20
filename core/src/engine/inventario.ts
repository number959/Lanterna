import { analyze, CATEGORY_LABELS } from './analyze';
import { inCidr, ipNum, parseCidr } from './cidr';
import { classifyHost, KIND_LABEL } from './devicetype';
import { maschera, renderDocument, testoGpu } from './document';
import { ACTIONS } from './kb/actions';
import { buildNetworkMap } from './topology';
import type { LinkKind, MapNode, MapSegment, OpzioniMappa } from './topology';
import type { Inventory, InventoryHost, Scan } from './types';

// Inventario tecnico (spec 6.10): il riassunto di un PC per il file del PC e
// per l'Excel della struttura, con il documento stampabile. Lo esegue anche
// goja all'OK del salvataggio: solo ES2015, niente Intl.

export interface ProblemaPC {
  gravita: 'Critico' | 'Attenzione';
  area: string;
  problema: string;
  cosaFare: string;
}

export interface RiassuntoPC {
  /** "72 su 100, discreta" */
  voto: string;
  /** La frase di sintesi dell'analisi (headline). */
  frase: string;
  problemi: ProblemaPC[];
  schedaVideo: string;
  saluteDischi: string;
  spazio: string;
  bitlocker: string;
  tpm: string;
  secureBoot: string;
  /** "—" dove manca, per esempio su Windows Server. */
  windows11: string;
}

/**
 * Riassunto del PC da un'analisi sola, con il documento stampabile di
 * polaris-cli report --html. Ogni testo è mascherato come nel documento (MAC
 * e IP pubblici); un campo senza dati vale "—". Voto e problemi sono quelli
 * dell'analisi automatica.
 */
export function riassuntoPC(scan: Scan, versione: string, generato: string): { riassunto: RiassuntoPC; html: string } {
  const a = analyze(scan);
  const testo = (s: string) => maschera(s) || '—';
  const valore = (id: string) => {
    const f = a.findings.find((x) => x.id === id);
    return testo(f ? f.value : '');
  };
  const dischi: string[] = [];
  const spazio: string[] = [];
  for (const f of a.findings) {
    if (f.id.indexOf('pc.disk.') === 0) dischi.push(`${f.title}: ${f.value}`);
    if (f.id.indexOf('pc.space.') === 0) spazio.push(`${f.id.slice('pc.space.'.length)}: ${f.value}`);
  }
  const problemi: ProblemaPC[] = a.findings
    .filter((f) => f.severity === 'crit' || f.severity === 'warn')
    .map((f) => ({
      gravita: f.severity === 'crit' ? 'Critico' : 'Attenzione',
      area: testo(CATEGORY_LABELS[f.category]),
      problema: testo(`${f.title}: ${f.value}`),
      cosaFare: testo(f.actions.length ? f.actions.map((id) => ACTIONS[id].title).join('; ') : f.verdict),
    }));
  return {
    riassunto: {
      voto: `${a.score} su 100, ${a.grade}`,
      frase: testo(a.headline),
      problemi,
      schedaVideo: testo(((scan.pc && scan.pc.gpus) || []).map(testoGpu).join('; ')),
      saluteDischi: testo(dischi.join('; ')),
      spazio: testo(spazio.join('; ')),
      bitlocker: valore('pc.encryption'),
      tpm: valore('pc.tpm'),
      secureBoot: valore('pc.secureboot'),
      windows11: valore('pc.win11'),
    },
    html: renderDocument(scan, a, { version: versione, generated: generato }),
  };
}

// ---------------------------------------------------------------- rete

// Rete dell'inventario (spec 6.7-6.9, 6.11, 6.12): le scansioni salvate si
// sommano, i dispositivi si abbinano ai PC salvati e ne nasce una Scan finta
// per la mappa, senza «questo PC». I nomi JSON sono quelli dei tipi Go.

/** Un PC salvato con l'identità di rete della sua analisi: MAC e IPv4 (in CIDR) di tutte le schede. */
export interface PcRete {
  id: string;
  nome: string;
  stanza: string;
  nomeComputer: string;
  mac: string[];
  ipv4: string[];
}

export interface ScansioneRete {
  file?: string;
  salvato: string;
  nomeComputer: string;
  inventory: Inventory;
}

/** PC salvati, scansioni salvate e, prima dell'OK, la scansione nuova. */
export interface IngressoRete {
  pc: PcRete[];
  scansioni: ScansioneRete[];
  nuova?: ScansioneRete;
}

type Come = '' | 'MAC' | 'IP' | 'nome';

export interface DispositivoRete {
  nome: string;
  tipo: string;
  ip: string;
  mac: string;
  macCasuale: boolean;
  produttore: string;
  dns: string;
  netbios: string;
  servizi: string;
  postazione: string;
  stanza: string;
  riconosciutoDa: Come;
  rete: string;
  vistoDa: string;
  ultimaVolta: string;
}

export interface VistoInRete {
  stato: 'visto' | 'non visto' | 'non controllato';
  ip: string;
  mac: string;
  come: Come;
}

export interface Collegamento {
  da: string;
  a: string;
  tipo: string;
  zona: string;
  ip: string;
}

export interface MappaExcel {
  larghezza: number;
  altezza: number;
  /** Angolo in alto a sinistra. */
  zone: { id: string; nome: string; x: number; y: number; w: number; h: number }[];
  /** Centro, come MapNode. */
  nodi: { id: string; nome: string; ip: string; tipo: string; x: number; y: number }[];
  linee: { da: string; a: string }[];
}

export interface Anteprima {
  dispositivi: number;
  gia: number;
  nuovi: number;
  abbinati: number;
  pcNonSalvati: { nome: string; ip: string }[];
  pcNonVisti: string[];
}

export interface EsitoRete {
  dispositivi: DispositivoRete[];
  postazioni: Record<string, VistoInRete>;
  collegamenti: Collegamento[];
  mappa: MappaExcel;
  scan: Scan | null;
  opzioni: OpzioniMappa;
  reti: string[];
  anteprima?: Anteprima;
}

const TIPO_COLLEGAMENTO: Record<LinkKind, string> = { cable: 'cavo', wifi: 'Wi-Fi', routed: 'attraverso il router', internet: 'Internet', lan: 'nella rete' };

/** MAC come nelle schede dei PC: minuscole con «:». */
const normaMac = (m?: string) => (m || '').trim().toLowerCase().replace(/-/g, ':');
const conMac = (h: InventoryHost): InventoryHost => (h.mac ? { ...h, mac: normaMac(h.mac) } : h);
/** MAC casuale: segnato dalla scansione, o con il secondo carattere 2, 6, a, e (come nella mappa). */
const macCasuale = (h: InventoryHost) => !!h.randomMac || /^.[26ae]/.test(h.mac || '');
/** Chiave della somma in una sottorete: il MAC, se c'è e non è casuale; altrimenti l'IP. */
const chiave = (subnet: string, h: InventoryHost) => (h.mac && !macCasuale(h) ? `${subnet}|mac:${h.mac}` : `${subnet}|ip:${h.ip}`);
/** Sottoreti in ordine di indirizzo. */
const perRete = (a: string, b: string) => (parseCidr(a)?.net ?? 0) - (parseCidr(b)?.net ?? 0) || (parseCidr(a)?.prefix ?? 0) - (parseCidr(b)?.prefix ?? 0);

function unione(a: string[] = [], b: string[] = []): string[] | undefined {
  const out = a.slice();
  for (const x of b) if (out.indexOf(x) < 0) out.push(x);
  return out.length ? out : undefined;
}

/**
 * Somma delle scansioni salvate (la nuova esclusa), abbinamento dei
 * dispositivi ai PC salvati, stato di ogni PC, Scan finta con la mappa e i
 * collegamenti per l'Excel; con la scansione nuova, il riepilogo da mostrare
 * prima dell'OK.
 */
export function inventarioRete(i: IngressoRete): EsitoRete {
  // Go scrive null per le liste vuote; una scansione senza inventario (file rovinato) non conta.
  const quando = (s: ScansioneRete) => Date.parse(s.salvato) || 0;
  const scansioni = (i.scansioni || [])
    .filter((s) => !!(s && s.inventory && s.inventory.subnet))
    .map((s, k) => ({ s, k }))
    .sort((a, b) => quando(a.s) - quando(b.s) || a.k - b.k)
    .map((x) => x.s);
  const pcs = (i.pc || []).map((p) => ({
    id: p.id,
    postazione: p.nome || p.nomeComputer,
    stanza: p.stanza,
    nome: (p.nomeComputer || '').trim().toLowerCase(),
    mac: (p.mac || []).map((m) => normaMac(m)),
    ip: (p.ipv4 || []).map((x) => x.split('/')[0]),
  }));
  type Pc = (typeof pcs)[number];

  /** Primo passo che trova un PC solo: MAC, poi IP (senza MAC o con un MAC casuale), poi nome. */
  const abbina = (h: InventoryHost): { pc?: Pc; come: Come } => {
    const mac = h.mac || '';
    const nb = (h.netbios || '').trim().toLowerCase();
    const dns = (h.name || '').split('.')[0].toLowerCase();
    const passi: [Come, (p: Pc) => boolean][] = [
      ['MAC', (p) => !!mac && p.mac.indexOf(mac) >= 0],
      ['IP', (p) => (!mac || macCasuale(h)) && p.ip.indexOf(h.ip) >= 0],
      ['nome', (p) => !!p.nome && ((!!nb && nb === p.nome.slice(0, 15)) || (!!dns && dns === p.nome))],
    ];
    for (const [come, vale] of passi) {
      const trovati = pcs.filter(vale);
      if (trovati.length === 1) return { pc: trovati[0], come };
    }
    return { come: '' };
  };

  // Somma: vincono i campi presenti nella scansione più recente, servizi e ruoli si uniscono, «questo PC» non conta.
  interface Voce {
    rete: string;
    h: InventoryHost;
    vistoDa: string[];
    ultima: number;
    ultimaVolta: string;
  }
  const voci = new Map<string, Voce>();
  scansioni.forEach((s, k) => {
    for (const x of s.inventory.hosts || []) {
      const h = conMac(x);
      const c = chiave(s.inventory.subnet, h);
      const v: Voce = voci.get(c) || { rete: s.inventory.subnet, h, vistoDa: [], ultima: k, ultimaVolta: s.salvato };
      v.h = { ...v.h, ...h, self: undefined, services: unione(v.h.services, h.services), roles: unione(v.h.roles, h.roles) };
      v.ultima = k;
      v.ultimaVolta = s.salvato;
      if (s.nomeComputer && v.vistoDa.indexOf(s.nomeComputer) < 0) v.vistoDa.push(s.nomeComputer);
      voci.set(c, v);
    }
  });
  const elenco = [...voci.values()]
    .map((v, k) => ({ v, k }))
    .sort((a, b) => perRete(a.v.rete, b.v.rete) || (ipNum(a.v.h.ip) ?? 0) - (ipNum(b.v.h.ip) ?? 0) || a.k - b.k)
    .map((x) => x.v);
  const reti = scansioni.map((s) => s.inventory.subnet).filter((r, k, a) => a.indexOf(r) === k).sort(perRete);
  const ultima: ScansioneRete | undefined = scansioni[scansioni.length - 1];
  const gw = ultima && (ultima.inventory.hosts || []).find((h) => !!h.gateway);
  const gwIp = gw ? gw.ip : undefined;

  const dispositivi: DispositivoRete[] = [];
  const abbinati: { v: Voce; pc: Pc; come: Come }[] = [];
  const etichette: Record<string, string> = {};
  const pcMappa: string[] = [];
  for (const v of elenco) {
    const h = v.h;
    const a = abbina(h);
    let kind = classifyHost(h, { gatewayIp: gwIp }).kind;
    if (a.pc) {
      if (kind === 'unknown') kind = 'pc';
      abbinati.push({ v, pc: a.pc, come: a.come });
      // Come la cerca la mappa: per MAC, o per IP senza MAC o con un MAC casuale.
      const k = h.mac && !macCasuale(h) ? h.mac : h.ip;
      etichette[k] = a.pc.postazione;
      if (pcMappa.indexOf(k) < 0) pcMappa.push(k);
    }
    dispositivi.push({
      // Come l'etichetta della mappa: la postazione abbinata, poi nome DNS, NetBIOS, produttore, tipo.
      nome: a.pc ? a.pc.postazione : (h.name || '').split('.')[0] || h.netbios || h.vendor || KIND_LABEL[kind],
      tipo: KIND_LABEL[kind],
      ip: h.ip,
      mac: h.mac || '',
      macCasuale: macCasuale(h),
      produttore: h.vendor || '',
      dns: h.name || '',
      netbios: h.netbios || '',
      servizi: (h.services || []).join(', '),
      postazione: a.pc ? a.pc.postazione : '',
      stanza: a.pc ? a.pc.stanza : '',
      riconosciutoDa: a.come,
      rete: v.rete,
      vistoDa: v.vistoDa.join(', '),
      ultimaVolta: v.ultimaVolta,
    });
  }

  const postazioni: Record<string, VistoInRete> = {};
  for (const p of pcs) {
    // Il dispositivo abbinato visto più di recente; a parità, il primo del foglio.
    let u: (typeof abbinati)[number] | undefined;
    for (const x of abbinati) if (x.pc === p && (!u || x.v.ultima > u.v.ultima)) u = x;
    postazioni[p.id] = u
      ? { stato: 'visto', ip: u.v.h.ip, mac: u.v.h.mac || '', come: u.come }
      : { stato: p.ip.some((ip) => reti.some((r) => inCidr(ip, parseCidr(r)))) ? 'non visto' : 'non controllato', ip: '', mac: '', come: '' };
  }

  // Scan finta: la sottorete della scansione più recente fa da rete locale, le altre da reti remote.
  let scan: Scan | null = null;
  if (ultima) {
    const locale = ultima.inventory.subnet;
    const inventari: Record<string, Inventory> = {};
    for (const s of scansioni) inventari[s.inventory.subnet] = { subnet: s.inventory.subnet, scanned: 0, startedAt: s.inventory.startedAt, durationMs: 0, hosts: [] };
    // Un host per IP in ogni sottorete: il più recente (nel foglio restano tutti).
    const perIp: Record<string, Voce> = {};
    for (const v of elenco) {
      const k = `${v.rete}|${v.h.ip}`;
      if (!perIp[k] || v.ultima > perIp[k].ultima) perIp[k] = v;
    }
    for (const v of elenco) {
      if (perIp[`${v.rete}|${v.h.ip}`] !== v) continue;
      const inv = inventari[v.rete];
      inv.hosts.push(v.h);
      inv.scanned = inv.hosts.length;
    }
    scan = {
      schema: 1,
      agent: { name: 'STARNET Polaris', version: '', platform: 'windows', startedAt: ultima.salvato, durationMs: 0 },
      adapters: [],
      errors: [],
      gateway: gw ? { ip: gw.ip, mac: normaMac(gw.mac) || undefined } : undefined,
      infra: { inventory: inventari[locale], remote: reti.filter((r) => r !== locale).map((r) => inventari[r]) },
    };
  }

  const opzioni: OpzioniMappa = { inventario: true, etichette, pc: pcMappa };
  const mappa: MappaExcel = { larghezza: 0, altezza: 0, zone: [], nodi: [], linee: [] };
  const collegamenti: Collegamento[] = [];
  if (scan) {
    const m = buildNetworkMap(scan, undefined, opzioni);
    const nodi = new Map<string, MapNode>();
    for (const n of m.nodes) nodi.set(n.id, n);
    const zone = new Map<string, MapSegment>();
    for (const z of m.segments) zone.set(z.id, z);
    const gwNodo = m.nodes.find((n) => !!n.gateway && n.segment === 'core');
    mappa.larghezza = Math.round(m.width);
    mappa.altezza = Math.round(m.height);
    mappa.zone = m.segments.map((z) => ({ id: z.id, nome: z.label, x: Math.round(z.x), y: Math.round(z.y), w: Math.round(z.w), h: Math.round(z.h) }));
    mappa.nodi = m.nodes.map((n) => ({ id: n.id, nome: n.label, ip: n.ip || '', tipo: KIND_LABEL[n.kind], x: Math.round(n.x), y: Math.round(n.y) }));
    // Disegno: una linea da ogni zona al gateway, più i collegamenti tra due nodi; i dispositivi stanno nella loro zona.
    mappa.linee = [
      ...(gwNodo ? m.segments.map((z) => ({ da: z.id, a: gwNodo.id })) : []),
      ...m.links.filter((l) => nodi.has(l.from) && nodi.has(l.to)).map((l) => ({ da: l.from, a: l.to })),
    ];
    // Foglio Rete: ogni dispositivo nella sua zona, in tutte le zone (la mappa collega con «lan» solo quelli
    // della rete locale, che cambia con la scansione più recente), poi gli altri collegamenti della mappa e
    // le zone che la mappa unisce al gateway senza un collegamento (la rete locale).
    const righe = m.nodes.filter((n) => zone.has(n.segment)).map((n) => ({ da: n.id, a: n.segment, tipo: TIPO_COLLEGAMENTO.lan }));
    for (const l of m.links) if (l.kind !== 'lan') righe.push({ da: l.from, a: l.to, tipo: TIPO_COLLEGAMENTO[l.kind] });
    if (gwNodo) for (const z of m.segments) if (!m.links.some((l) => l.from === z.id && l.to === gwNodo.id)) righe.push({ da: z.id, a: gwNodo.id, tipo: 'nella rete' });
    const nome = (id: string) => (nodi.get(id) || zone.get(id) || { label: id }).label;
    for (const r of righe) {
      const n = nodi.get(r.da);
      const z = n ? zone.get(n.segment) : zone.get(r.da);
      collegamenti.push({ da: nome(r.da), a: nome(r.a), tipo: r.tipo, zona: z ? z.label : '', ip: (n && n.ip) || '' });
    }
  }

  let anteprima: Anteprima | undefined;
  if (i.nuova) {
    const subnet = i.nuova.inventory.subnet;
    const hosts = (i.nuova.inventory.hosts || []).map(conMac);
    const visti: Pc[] = [];
    const pcNonSalvati: { nome: string; ip: string }[] = [];
    let gia = 0;
    for (const h of hosts) {
      if (voci.has(chiave(subnet, h))) gia++;
      const a = abbina(h);
      if (a.pc) visti.push(a.pc);
      else if (h.netbios && ['pc', 'laptop', 'server'].indexOf(classifyHost(h).kind) >= 0) pcNonSalvati.push({ nome: h.netbios, ip: h.ip });
    }
    const rete = parseCidr(subnet);
    anteprima = {
      dispositivi: hosts.length,
      gia,
      nuovi: hosts.length - gia,
      abbinati: visti.length,
      pcNonSalvati,
      pcNonVisti: pcs.filter((p) => visti.indexOf(p) < 0 && p.ip.some((ip) => inCidr(ip, rete))).map((p) => p.postazione),
    };
  }

  return { dispositivi, postazioni, collegamenti, mappa, scan, opzioni, reti, anteprima };
}
