import { certWhere, primaryAdapter, scoreAssessment, spectrum, switchPort, type Analysis, type Bss, type Finding, type Scan } from '../../engine';
import { cochannel } from '../../engine/wifi';
import { FUORI, fuoriRete, qui } from '../../engine/dispositivo';
import { LOCATION_MARK, NO_WIFI } from '../../tools';
import { TELEFONO } from '../telefono';
import type { Aria } from './corpi';
import type { Disegno, Rete } from './disegni';
import type { ProgressStep } from '../api';
import type { PaginaId, Tono } from './figure';
import { frase, fraseIntera, risposta, STELLE, valoreBreve, type PaginaAnalisi, type StellaId } from './frasi';

// Dal rapporto alle quattro stelle di una pagina. Solo conti: chi giudica è il motore, qui si sceglie quale giudizio parla, si
// prende il suo valore e si preparano i dati del disegno. Quello che non è stato misurato resta spento e dice perché.

/** Dove sta un valore tra i gradini del motore. Con `su` più alto è meglio. */
export interface Scala {
  da: number;
  a: number;
  su?: boolean;
  unita: string;
  /** Dal migliore al peggiore: fin dove vale, come si chiama, che giudizio è. */
  g: [limite: number, parola: string, tono: Tono][];
}

export interface Stella {
  id: string;
  nome: string;
  tono: Tono;
  /** Il tono qui è solo un colore, non un giudizio: a voce non si dice «bene». */
  muta?: boolean;
  /** La risposta in poche parole, e sotto il valore da cui viene. */
  titolo: string;
  sotto: string;
  /** Il valore che si scrive con la luce della stella; vuoto se non c'è o non ci sta. */
  breve: string;
  perche: string;
  misura: string;
  /** Che cosa si vede nel disegno. */
  che: string;
  azione?: { id: string; titolo: string };
  v?: number;
  scala?: Scala;
  disegno: Disegno | null;
  /** I giudizi del motore che appartengono alla stella, il più grave per primo. */
  giudizi: Finding[];
  /** Un posto senza stella: nel piano, quando le cose da fare sono meno di quattro. */
  vuota?: boolean;
  /** Misurata ma non ancora giudicata: succede durante l'analisi. */
  accesa?: boolean;
  /** Toccandola si va a questa pagina invece di entrarci. */
  va?: PaginaId;
}

export interface Quadro {
  stelle: Stella[];
  /** La stella che sta peggio, raccontata: la frase in alto, il perché, la misura per il tecnico, che cosa fare. */
  frase: string;
  perche: string;
  misura: string;
  fare: string;
  /** Il passo del piano da cui cominciare. */
  azione?: string;
  /** Che cosa sente chi ascolta, se la frase cambia a ogni secondo. */
  detta?: string;
  /** Il Wi-Fi in diretta, per la costellazione. */
  aria?: Aria;
}

export const DI_TONO: Partial<Record<Finding['severity'], Tono>> = { crit: 'problema', warn: 'attenzione' };
export const male = (t: Tono | undefined) => t === 'problema' || t === 'attenzione';
const grande = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
export const elenco = (v: string[]) => (v.length > 1 ? `${v.slice(0, -1).join(', ')} e ${v[v.length - 1]}` : v[0] ?? '');
export const conta = (n: number, uno: string, tanti: string) => `${n} ${n === 1 ? uno : tanti}`;
const cl = (v: number) => Math.min(1, Math.max(0, v));
/** Le parole del motore come le scrive la pagina: apostrofo tipografico e segno meno vero. */
export const bello = (t: string) => t.replace(/ · /g, ', ').replace(/(\S)'/g, '$1’').replace(/(^|[ «(])-(?=\d)/g, '$1−');
/** Il titolo di un giudizio in mezzo ad altri: «Stanza · Bagno» è «Stanza Bagno», e la sigla tra parentesi va via. */
export const corto = (t: string) => bello(t.replace(/ · /g, ' ').replace(/ \([^)]*\)$/, ''));
export const punto = (t: string) => t + (/[.!?]$/.test(t) ? '' : '.');
export const frasetta = (t: string) => punto(bello(grande(t)));
/** Un motivo in poche parole: quelli che dicono anche che cosa fare sono lunghi, e la pagina li scrive per intero una volta sola. */
export const inBreve = (t: string) => (t.indexOf(LOCATION_MARK) >= 0 ? 'manca il permesso di posizione' : bello(t.replace(/^(Windows non ha risposto[^:]*):.*$/, '$1')));
/** Dove il motore comincia da quello che va bene, il perché di un avviso è la prima frase fatta così. */
const PERCHE: [id: string, frase: RegExp][] = [
  ['pc.disk.', /^(?!Windows considera|Windows non riporta)/],
  ['pc.cpubench', /^(Dopo i primi secondi|Con \d+ thread va solo)/],
  ['pc.encryption', /^(?!Il disco di sistema è cifrato e protetto)/],
  ['pc.autologon', /^La password è scritta/],
  ['lan.snmp.', /^(?!Letto in sola lettura)/],
  ['lan.switchport', /^(Half duplex|10 Mb\/s è)/],
  ['wifi.room.', /^(?!Segnale buono)/],
  ['net.bufferbloat', /^(?!Simulazione\.)/],
];
/** Il perché di un giudizio in una frase, e tutto il resto. */
export function perche(f: Finding): [string, string] {
  const frasi = f.verdict.match(/\S.*?[.!?](?= [A-ZÈÀ«\d]|$)|\S.*$/g) ?? [''], q = DI_TONO[f.severity] && PERCHE.find(([id]) => f.id.indexOf(id) === 0)?.[1];
  const i = q ? Math.max(0, frasi.findIndex((t) => q.test(t))) : 0;
  return [frasetta(frasi[i]), bello(frasi.filter((_, j) => j !== i).join(' '))];
}
const di = (k: string, f: Finding) => (k.endsWith('*') ? f.id.indexOf(k.slice(0, -1)) === 0 : f.id === k);
const voce = <T>(t: Record<string, T>, id: string): T | undefined => t[id] ?? t[Object.keys(t).find((k) => k.endsWith('*') && id.indexOf(k.slice(0, -1)) === 0) ?? ''];

// ---- I gradini -------------------------------------------------------------------------------------------------------------------
const giu = (a: number, unita: string, ok: [number, string], warn: [number, string], crit?: string): Scala => ({ da: 0, a, unita, g: [[...ok, 'ok'], [...warn, 'attenzione'], ...(crit ? [[Infinity, crit, 'problema'] as [number, string, Tono]] : [])] });
const su = (da: number, a: number, unita: string, ok: [number, string], warn: [number, string], crit?: string): Scala => ({ da, a, su: true, unita, g: [[...ok, 'ok'], [...warn, 'attenzione'], ...(crit ? [[-Infinity, crit, 'problema'] as [number, string, Tono]] : [])] });
const PERSI = giu(10, '%', [0, 'nessuna'], [2, 'qualcuna'], 'troppe');
const SCATTI = giu(50, 'ms', [9.99, 'regolare'], [30, 'a scatti'], 'molto a scatti');

/** Le soglie sono quelle di `engine/`: la prova fa passare ogni misura per tutti i valori e controlla che coincidano. */
const SCALE: Record<string, Scala | ((f: Finding, s: Scan) => Scala)> = {
  'pc.boot': giu(240, 's', [59.9, 'veloce'], [180, 'lento'], 'molto lento'),
  'pc.boot.firmware': giu(90, 's', [45, 'normale'], [Infinity, 'lento']),
  'pc.boot.shutdown': giu(300, 's', [180, 'normale'], [Infinity, 'lento']),
  'pc.startup': giu(30, 'programmi', [15, 'normale'], [Infinity, 'troppi']),
  'pc.uptime': giu(60, 'giorni', [30, 'normale'], [Infinity, 'da riavviare']),
  'pc.ramuse': giu(100, '%', [90, 'c’è posto'], [Infinity, 'quasi piena']),
  'pc.ram': su(0, 32, 'GB', [7, 'basta'], [3, 'poca'], 'troppo poca'),
  'pc.cpuload': giu(100, '%', [79.99, 'tranquillo'], [Infinity, 'al limite']),
  // Il disco di Windows vuole anche un minimo di spazio in GB: su un disco piccolo le percentuali si spostano.
  'pc.space.*': (f, s) => {
    const v = s.pc?.volumes?.find((x) => x.letter === `${f.id.slice(9)}:`);
    if (!v?.system) return su(0, 100, '% libero', [5, 'largo'], [-Infinity, 'quasi pieno']);
    const pct = (gb: number, min: number) => Math.max(min, (100 * gb) / v.sizeGB), largo = pct(15, 10);
    return su(0, Math.max(60, Math.min(100, largo * 2)), '% libero', [largo, 'largo'], [pct(5, 5), 'poco'], 'quasi pieno');
  },
  'pc.reliability': su(0, 10, 'su 10', [5, 'stabile'], [3, 'instabile'], 'molto instabile'),
  'pc.battery': su(0, 100, '%', [50, 'tiene'], [-Infinity, 'consumata']),
  'pc.updates': giu(120, 'giorni', [60, 'recente'], [Infinity, 'vecchio']),
  // Servono insieme la percentuale e i GB: su un telefono grande le percentuali si spostano.
  'phone.space': (_, s) => {
    const pct = (gb: number, max: number) => Math.min(max, (100 * gb) / (s.phone?.storage?.totalGB ?? 100));
    return su(0, 100, '% libero', [pct(10, 10), 'largo'], [pct(2, 5), 'poco'], 'quasi pieno');
  },
  'phone.batterytemp': giu(70, '°C', [45, 'normale'], [59.99, 'scotta'], 'troppo calda'),
  'phone.patch': giu(365, 'giorni', [183, 'recenti'], [Infinity, 'vecchie']),
  'wifi.rssi': su(-95, -35, 'dBm', [-67, 'buono'], [-75, 'debole'], 'molto debole'),
  'wifi.room.*': su(-95, -35, 'dBm', [-72, 'buono'], [-80, 'debole'], 'molto debole'),
  'wifi.linkrate': su(0, 600, 'Mbit/s', [144, 'alta'], [54, 'bassa'], 'minima'),
  'wifi.bssload': giu(100, '%', [40, 'libero'], [70, 'occupato'], 'saturo'),
  'wifi.cochannel': giu(10, 'reti', [0, 'libero'], [3, 'condiviso'], 'intasato'),
  'lan.gwlatency': giu(80, 'ms', [20, 'pronto'], [50, 'lento'], 'molto lento'),
  'lan.gwloss': PERSI,
  'lan.jitter': SCATTI,
  'lan.linkspeed.*': su(0, 1000, 'Mbit/s', [1000, 'piena'], [100, 'un decimo'], 'quasi ferma'),
  'net.latency': giu(150, 'ms', [40, 'pronto'], [80, 'si sente'], 'lento'),
  'net.loss': PERSI,
  'net.jitter': SCATTI,
  'net.http': giu(2000, 'ms', [800, 'pronte'], [Infinity, 'lente']),
  'net.mtu': su(1300, 1500, 'byte', [1400, 'normali'], [-Infinity, 'piccoli']),
  'net.bufferbloat': giu(200, 'ms', [29.99, 'regge'], [100, 'si ingolfa'], 'si blocca'),
  'dns.time': giu(400, 'ms', [100, 'pronti'], [250, 'lenti'], 'molto lenti'),
  'assess.*': su(0, 100, 'su 100', [80, 'a posto'], [50, 'da completare'], 'mancano cose'),
};
/** I gradini di una misura che non passa dal motore: il monitor usa le stesse soglie dell'analisi. */
export const scalaDi = (id: string) => SCALE[id] as Scala;
export const gradino = (s: Scala, v: number) => s.g.find(([q]) => (s.su ? v >= q : v <= q)) ?? s.g[s.g.length - 1];
export function scala(f: Finding, s: Scan): Scala | undefined {
  const q = voce(SCALE, f.id);
  return f.numeric === undefined ? undefined : typeof q === 'function' ? q(f, s) : q;
}

// ---- Quando va tutto bene, e quando non si sa ------------------------------------------------------------------------------------
type Detto = string | ((f: Finding, g: Finding[]) => string);
/** «C: non cifrato», ma anche «C: cifratura in corso, 40%» o uno stato che Windows non dice. */
const cifratura = ({ value: v }: Finding) => (/ non cifrato/.test(v) ? 'Il disco non è chiuso a chiave' : /sconosciuto/.test(v) ? 'Non si sa se il disco è chiuso a chiave' : v.slice(3).charAt(0).toUpperCase() + v.slice(4));
/** «3/5 raggiungibili»: qualcuna non si è potuta provare. */
const aMeta = (f: Finding) => ((m) => !!m && m[1] !== m[2])(/^(\d+)\/(\d+) /.exec(f.value));
const certificati = (_: Finding, g: Finding[]) => {
  const v = g.filter((f) => f.id.indexOf('infra.cert.') === 0), no = v.filter((f) => f.severity === 'unknown').length, si = v.length - no;
  return no ? `${conta(si, 'certificato valido', 'certificati validi')}, ${conta(no, 'non controllato', 'non controllati')}` : si === 1 ? 'Il certificato è valido' : 'I certificati sono validi';
};
/** Chi parla quando non c'è niente che non va: il primo giudizio che c'è. Il terzo testo vale se il motore lo segnala come informazione. */
const BENE: Record<StellaId, [id: string, ok: Detto, info?: Detto][]> = {
  avvio: [['pc.boot', 'Parte in fretta'], ['pc.startup', 'Pochi programmi partono da soli', 'Diversi programmi partono da soli'], ['pc.uptime', 'È stato riavviato da poco', 'È acceso da qualche giorno']],
  memoria: [['pc.ramuse', 'Ce n’è abbastanza', 'Ne resta poca, ma basta'], ['pc.ram', 'Ce n’è abbastanza'], ['pc.cpuload', 'Il processore è tranquillo', 'Il processore sta lavorando']],
  disco: [['pc.space.*', 'Ha spazio', 'Ha ancora un po’ di spazio'], ['pc.disk.*', 'Sta bene'], ['pc.systemdisk', 'Windows sta su un disco veloce']],
  stabilita: [['pc.reliability', 'Regge bene', 'Qualche errore, niente di serio'], ['pc.events.bsod', 'Nessuna schermata blu'], ['pc.events.shutdown', 'Nessuno spegnimento improvviso', 'Qualche spegnimento improvviso'], ['pc.apps', 'I programmi non si bloccano', 'Qualche programma si è chiuso da solo'], ['pc.devices', 'I dispositivi funzionano', 'I dispositivi funzionano']],
  spazio: [['phone.space', 'Ha spazio']],
  batteria: [['phone.battery', 'Sta bene', 'È troppo fredda'], ['phone.batterytemp', 'Non è calda', 'È troppo fredda']],
  prestazioni: [['phone.memory', 'Ha memoria disponibile'], ['phone.thermal', 'Non è rallentato', 'È caldo, ma va bene']],
  sistema: [['phone.patch', 'Le correzioni sono recenti', 'Le correzioni hanno qualche mese'], ['phone.lock', 'Si apre solo col PIN']],
  segnale: [['wifi.rssi', 'Arriva bene'], ['wifi.room.*', 'Arriva bene nelle stanze', 'Nelle stanze arriva abbastanza bene']],
  canale: [['wifi.cochannel', 'È libero'], ['wifi.bssload', 'È poco occupato'], ['wifi.width', 'È della larghezza giusta', 'Va bene così']],
  velocita: [['wifi.linkrate', 'Corre'], ['wifi.phy', 'Usa uno standard recente']],
  protezione: [['wifi.security', 'È protetto', 'È cifrato, ma aperto a tutti']],
  risposta: [['lan.gwlatency', 'Risponde subito'], ['lan.gwloss', 'Non si perde niente', 'Non risponde alle prove, ma funziona'], ['lan.gateway', 'Il router c’è', 'I router sono più di uno']],
  cavi: [['lan.linkspeed.*', 'Il cavo corre']],
  switch: [['lan.switchport', 'La porta è a posto', 'La porta è a posto'], ['lan.vlan1', 'La porta è a posto', 'La porta è a posto'], ['lan.stp', 'La porta è a posto', 'La porta è a posto']],
  apparecchi: [['infra.inventory', (f) => `Ce ne sono ${f.numeric}`, (f) => (f.numeric === 1 ? 'Ce n’è uno' : `Ce ne sono ${f.numeric}`)], ['lan.neighbors', (f) => `Visti da poco: ${f.numeric}`, (f) => `Visti da poco: ${f.numeric}`], ['lan.address', 'Il PC ha il suo indirizzo', 'Il PC ha il suo indirizzo']],
  sito: [['net.latency', 'Risponde bene', 'Non risponde alle prove, ma funziona'], ['net.http', 'Le pagine si aprono', 'Le pagine si aprono']],
  percorso: [['net.trace', 'La strada è pulita', 'La strada è pulita'], ['net.mtu', 'I pacchetti passano interi', 'I pacchetti passano, un po’ più piccoli']],
  nomi: [['dns.time', 'Arrivano subito']],
  linea: [['net.speed', 'La linea è misurata', (f) => `Arrivano ${numero(f.numeric ?? 0)} Mbit/s`]],
  porte: [['router.port*', 'Nessuna di troppo', 'Nessuna di troppo']],
  upnp: [['router.upnp', 'Non apre niente da solo', 'Non apre niente da solo']],
  difese: [['sec.firewall', 'Il firewall è acceso'], ['pc.av', 'L’antivirus è acceso'], ['pc.updates', 'Windows è aggiornato', 'Windows è quasi aggiornato'], ['pc.os', 'Windows riceve le correzioni', 'Windows riceve le correzioni']],
  accessi: [['pc.encryption', 'Il disco è chiuso a chiave', cifratura], ['pc.uac', 'Windows chiede conferma', 'Windows chiede conferma'], ['pc.secureboot', 'L’accensione è protetta', 'L’accensione è di tipo vecchio']],
  apparati: [['lan.snmp.*', 'Si leggono in modo sicuro', 'Si leggono in modo sicuro']],
  separazione: [['infra.seg', (f) => (aMeta(f) ? 'Quelle provate sono separate' : 'Le reti sono separate')]],
  servizi: [['infra.services', (f) => (aMeta(f) ? 'Rispondono quelli provati' : 'Rispondono tutti')], ['infra.cert.*', certificati, (f, g) => (/autofirmato/.test(f.value) ? 'Un certificato è autofirmato' : certificati(f, g))]],
  autovalutazione: [['assess.*', 'Le misure ci sono']],
};
const numero = (v: number) => (v < 10 ? String(Math.round(v * 10) / 10).replace('.', ',') : String(Math.round(v)));

/** I passi dell'analisi, come li chiama l'agente (`collect.go`): gli errori portano il nome, l'avanzamento anche la sigla. */
export const PASSI: Record<string, string> = {
  adapters: 'Schede di rete e indirizzi', wifi: 'Reti Wi-Fi e segnale', gateway: 'Router: risposta e stabilità', router: 'Router: servizi e pannello', internet: 'Latenza verso Internet', trace: 'Percorso e MTU', dns: 'Server DNS', web: 'Navigazione web (HTTPS)', upnp: 'UPnP', firewall: 'Firewall di Windows', lan: 'Dispositivi in rete',
  pc: 'Computer: sistema, dischi ed eventi', autoruns: 'Computer: avvio automatico', load: 'Computer: carico e processi', procs: 'Computer: processi, firme e connessioni', telefono: 'Telefono: spazio, batteria e sistema',
};
/** Quali passi riempiono una stella; nessuno se si misura solo su richiesta. */
export const SONDE: Record<StellaId, string[]> = {
  avvio: ['pc', 'autoruns'], memoria: ['load', 'pc', 'procs'], disco: ['pc'], stabilita: ['pc'],
  spazio: ['telefono'], batteria: ['telefono'], prestazioni: ['telefono'], sistema: ['telefono'],
  segnale: ['wifi'], canale: ['wifi'], velocita: ['wifi'], protezione: ['wifi'],
  risposta: ['gateway', 'adapters'], cavi: ['adapters'], switch: [], apparecchi: ['lan', 'adapters'],
  sito: ['internet', 'web'], percorso: ['trace'], nomi: ['dns'], linea: [],
  porte: ['router', 'adapters'], upnp: ['upnp', 'adapters'], difese: ['firewall', 'pc', 'procs'], accessi: ['pc'],
  apparati: [], separazione: [], servizi: [], autovalutazione: [],
};
/** Le frasi scritte qui valgono per il PC e per il telefono: «PC» e «telefono» vogliono gli stessi articoli. */
export const dettoDa = (t: string, telefono: boolean) => (telefono ? t.replace(/\bPC\b/g, 'telefono') : t);
const daTelefono = (s: Pick<Scan, 'agent'>) => qui(s) === 'telefono';
/** Quello che un telefono non può misurare. */
export const SOLO_PC = 'Solo sul PC';
const SUL_PC: Partial<Record<StellaId, string>> = {
  switch: 'Lo switch si presenta solo a un PC attaccato con il cavo: qui serve Polaris per Windows.',
  difese: 'Firewall, antivirus e aggiornamenti si controllano da Polaris sul PC da proteggere.',
  accessi: 'Disco cifrato e password si controllano da Polaris sul PC da proteggere.',
};
const NM = 'Non misurato', WIFI = { segnale: 1, canale: 1, velocita: 1, protezione: 1 };
/** Il PC sta usando il Wi-Fi: lo dice la scheda di rete, anche quando le misure del Wi-Fi non ci sono. */
const inWifi = (s: Scan) => s.adapters.some((a) => a.kind === 'wifi' && a.up);
const SENZA_SCHEDA = 'Questo PC non ha una scheda Wi-Fi.';
export const senzaScheda = (s: Scan | null) => s?.wifi?.error === NO_WIFI;
function manca(id: StellaId, s: Scan): [titolo: string, perche: string] {
  if (id in WIFI) return s.wifi?.connected ? [NM, !daTelefono(s) ? 'La scheda Wi-Fi non dà questo valore.' : s.wifi.error ? frasetta(s.wifi.error) : 'Android non dà questo valore.'] : inWifi(s) ? [NM, s.wifi?.error ? frasetta(s.wifi.error) : 'Il Wi-Fi è collegato, ma la sua scheda non ha detto niente.'] : ['Non in uso', senzaScheda(s) ? SENZA_SCHEDA : 'Questo PC non è collegato al Wi-Fi.'];
  if (id === 'cavi') {
    const k = primaryAdapter(s)?.kind;
    return k === 'ethernet' ? [NM, `Il cavo è in uso, ma ${daTelefono(s) ? 'Android' : 'Windows'} non dice a che velocità va.`] : ['Nessun cavo in uso', k === 'wifi' ? 'Questo PC è in rete con il Wi-Fi.' : 'Non c’è una scheda cablata collegata.'];
  }
  if (id === 'switch') return s.infra?.discovery?.l2?.read === 'none' ? ['Lo switch non si presenta', 'Lo switch non dice a quale porta arriva il PC: succede con quelli non gestiti.'] : ['Da cercare', 'Per sapere a quale porta arriva il PC serve la ricerca delle reti.'];
  if (id === 'linea') return ['Da provare', 'Il test di velocità parte solo quando lo chiedi tu.'];
  if (id === 'apparati') return ['Da leggere', 'Switch, router e firewall si leggono con SNMP, quando lo chiedi tu.'];
  if (id === 'separazione') return ['Da provare', 'Scrivi quali reti devono restare separate: Polaris prova ad arrivarci.'];
  if (id === 'servizi') return ['Da provare', 'Scrivi quali servizi devono rispondere: Polaris li prova uno per uno.'];
  if (id === 'autovalutazione') return ['Da compilare', 'Sono domande sull’organizzazione: le risposte le dai tu.'];
  const fuori = fuoriRete(s);
  if (fuori && (id === 'porte' || id === 'upnp' || id === 'risposta')) return [NM, FUORI[fuori].perche];
  if (id === 'porte' || id === 'upnp' || id === 'risposta') return [NM, s.gateway ? 'Il router non ha dato questo dato.' : 'Il router non è stato trovato.'];
  if (id === 'sito' || id === 'percorso' || id === 'nomi') return [NM, 'In questo rapporto la misura verso Internet non c’è.'];
  if (id === 'apparecchi') return [NM, 'In questo rapporto non ci sono i dispositivi della rete.'];
  if (SONDE[id][0] === 'telefono') return [NM, s.phone ? 'Android non ha dato questo dato.' : 'In questo rapporto non ci sono i dati del telefono.'];
  return [NM, s.pc ? 'Windows non ha dato questo dato.' : 'In questo rapporto non ci sono i dati del computer.'];
}

export const CHE: Record<StellaId, string> = {
  avvio: 'Ogni cometa è un programma che parte da solo. L’aurora è il momento in cui il PC è pronto: meno comete ci sono, prima arriva.',
  memoria: 'Ogni stella è un pezzo di memoria, accesa se è occupata. Quando la memoria finisce, Windows si appoggia al disco e tutto rallenta.',
  disco: 'La galassia che gira sono i tuoi file. Lo spicchio buio è lo spazio libero.',
  stabilita: 'Un giro della spirale è un giorno. I getti di luce sono le volte in cui Windows si è fermato: se succede sempre alla stessa ora si mettono in fila da soli.',
  spazio: 'La galassia che gira è quello che c’è sul telefono. Lo spicchio buio è lo spazio libero.',
  batteria: 'La prima candela è alta quanto la carica che resta. L’altra è il calore: più è alta, più la batteria scotta.',
  prestazioni: 'Ogni stella è un pezzo di memoria, accesa se è occupata.',
  sistema: 'Ogni anello è una serratura del telefono: se è chiusa la sua stella sta in fila con le altre, se no gira a vuoto.',
  segnale: 'L’antenna è al centro. Il PC e le stanze misurate sono stelle, lontane quanto è debole il segnale che ci arriva.',
  canale: 'Ogni nebulosa è una rete, alta quanto arriva forte. Quelle davanti occupano la stessa aria della tua, e si parla uno alla volta.',
  velocita: 'Un fiume di stelle: più corsie ha, più roba passa insieme tra il PC e l’access point. Azzurra quella che arriva, bianca quella che parte. Un file vero va circa alla metà.',
  protezione: 'La cupola di stelle ferma chi sta fuori dalla rete. Dove manca una stella, si passa.',
  risposta: 'Ogni apparecchio è una corda tesa tra due stelle. Se risponde subito vibra veloce, se ci mette tanto è larga e lenta.',
  cavi: 'Dentro il cavo ci sono quattro coppie di fili: a 1000 Mbit/s lavorano tutte, a 100 solo due.',
  switch: 'È lo switch a cui è attaccato questo PC: la stella accesa è la sua porta.',
  apparecchi: 'Il router è la stella al centro, e ogni apparecchio ha la sua orbita. È tratteggiata se si è fatto vedere ma non risponde alla prova.',
  sito: 'Quanto ci mette un sito vicino a rispondere, andata e ritorno. Le comete che si fermano a metà strada sono le prove perse.',
  percorso: 'Ogni stella è un passaggio verso Internet: più è alta, più tempo ci vuole. Una nuvoletta è un passaggio che non risponde, ed è normale.',
  nomi: 'Prima di aprire un sito il PC ne chiede l’indirizzo alla stella più grande: le altre sono lì per confronto. Se la risposta è lenta, ogni pagina nuova parte in ritardo.',
  linea: 'Un fiume di stelle: più corsie ha, più cose passano alla volta. Azzurre quelle che arrivano, bianche quelle che partono.',
  porte: 'Ogni arco di luce è una porta del router, provata da questo PC. Quelle chiuse fermano chi bussa.',
  upnp: 'Con UPnP acceso qualunque apparecchio può far aprire una porta al router, senza chiedere niente a nessuno. Sono le stelle che mancano alla cupola.',
  difese: 'Ogni aurora è una difesa, una dietro l’altra: quello che arriva senza essere stato chiesto si spegne alla prima che sta in piedi.',
  accessi: 'Ogni anello è una serratura: se è chiusa la sua stella sta in fila con le altre, se no gira a vuoto.',
  apparati: 'Gli apparati letti, uno per ripiano, con una stella per ogni porta.',
  separazione: 'Ogni stella nel suo anello è una rete che deve restare separata. Se l’anello è aperto, da questo PC ci si arriva.',
  servizi: 'Una candela per servizio, con la sua stella in cima. Per i certificati l’altezza è il tempo che resta prima della scadenza.',
  autovalutazione: 'Un gradino per area, acceso fin dove ci si è arrivati. Sono risposte vostre, non misure di Polaris.',
};

// ---- I disegni -------------------------------------------------------------------------------------------------------------------
const GIORNO = 86400000;
/** `q`: il giudizio che parla; `g`: tutti quelli della stella. */
const DISEGNI: Record<StellaId, (s: Scan, q: Finding, g: Finding[]) => Disegno | null> = {
  avvio: ({ pc }, _q, g) => ({ tipo: 'scie', programmi: pc?.startup?.filter((x) => x.enabled).length ?? 0, lente: pc?.boot?.slow?.filter((x) => x.phase === 'boot').length ?? 0, secondi: g.find((f) => f.id === 'pc.boot')?.numeric }),
  memoria: ({ pc }) => (pc?.memory ? { tipo: 'cristallo', usata: cl(1 - pc.memory.availableMB / pc.memory.totalMB) } : null),
  disco({ pc }, q) {
    const v = pc?.volumes?.filter((x) => x.kind === 'fixed' && x.sizeGB >= 1) ?? [], x = v.find((d) => q.id === `pc.space.${d.letter.replace(':', '')}` || (!!d.disk && q.id === `pc.disk.${d.disk}`)) ?? v.find((d) => d.system) ?? v[0];
    return x ? { tipo: 'disco', libero: cl(x.freeGB / x.sizeGB) } : null;
  },
  stabilita({ pc, agent }) {
    const G = 30, ora = Date.parse(agent.startedAt) || Date.now(), oggi = new Date(ora).setHours(0, 0, 0, 0), x = (t: string | undefined) => (t ? (Date.parse(t) - oggi) / GIORNO + G - 1 : NaN), adesso = x(new Date(ora).toISOString());
    const fatti = [
      ...(pc?.crashes?.dumps ?? []).map((d) => ({ x: x(d.time ?? d.modified), nome: 'schermata blu' })),
      ...(pc?.events ?? []).filter((e) => e.kind === 'unexpected-shutdown' || (e.kind === 'bugcheck' && !pc?.crashes?.dumps.length)).map((e) => ({ x: x(e.last), nome: e.kind === 'bugcheck' ? 'schermata blu' : 'spento male' })),
    ];
    return { tipo: 'giorni', giorni: G, adesso, fatti: fatti.filter((f) => f.x >= 0 && f.x <= adesso) };
  },
  spazio: ({ phone }) => (phone?.storage ? { tipo: 'disco', libero: cl(phone.storage.freeGB / phone.storage.totalGB) } : null),
  batteria({ phone }, _q, g) {
    const b = phone?.battery, peso = (id: string) => ({ crit: 1, warn: 0.6 })[g.find((f) => f.id === id)?.severity as string] ?? 0;
    return b ? { tipo: 'candele', voci: [{ nome: 'carica', testo: `${b.levelPct} %`, alta: cl(b.levelPct / 100), male: peso('phone.battery') }, ...(b.tempC === undefined ? [] : [{ nome: 'calore', testo: `${numero(b.tempC)} °C`, alta: cl(b.tempC / 60), male: peso('phone.batterytemp') }])] } : null;
  },
  prestazioni: ({ phone }) => (phone?.memory ? { tipo: 'cristallo', usata: cl(1 - phone.memory.availableMB / phone.memory.totalMB) } : null),
  sistema({ phone }, _q, g) {
    const y = phone?.system;
    return y ? { tipo: 'combinazione', anelli: [...(y.patch ? [{ nome: 'correzioni', ok: !g.some((f) => f.id === 'phone.patch' && f.severity === 'warn') }] : []), { nome: 'blocco dello schermo', ok: y.screenLock }] } : null;
  },
  segnale: ({ wifi }, q) => ({
    tipo: 'segnale',
    dbm: mia(wifi)?.rssiDbm ?? wifi?.connected?.rssiDbm ?? (q.id === 'wifi.rssi' ? q.numeric : undefined),
    stanze: (wifi?.survey?.rooms ?? []).filter((r) => r.samples.length).map((r) => ({ nome: r.name, dbm: Math.min(...r.samples.map((x) => x.medianDbm)) })),
  }),
  canale({ wifi }) {
    const m = mia(wifi);
    return wifi && m ? bande(m, wifi.networks) : null;
  },
  velocita: ({ wifi }) => (wifi?.connected?.rxMbps ?? wifi?.connected?.txMbps ? { tipo: 'corsie', giu: wifi?.connected?.rxMbps ?? 0, su: wifi?.connected?.txMbps ?? 0 } : null),
  protezione: (_s, _q, g) => ({ tipo: 'scudo', buchi: buchi(g) }),
  risposta: ({ gateway, infra }) => ({
    tipo: 'corde',
    corde: [
      ...(gateway?.ping ? [{ nome: 'router', ms: gateway.ping.received ? gateway.ping.avgMs ?? null : null }] : []),
      ...(infra?.inventory?.hosts ?? []).filter((h) => !h.self && !h.gateway && h.rttMs !== undefined).slice(0, 7).map((h) => ({ nome: chi(h), ms: h.rttMs! })),
    ],
  }),
  cavi: (_s, q) => ({ tipo: 'coppie', piene: (q.numeric ?? 0) >= 1000 ? 4 : 2 }),
  switch(s) {
    const p = switchPort(s);
    return p ? { tipo: 'interruttore', nome: p.name, porta: p.port, vlan: p.vlan } : null;
  },
  apparecchi(s) {
    const { infra, lan, gateway } = s, inv = infra?.inventory?.hosts, altri = inv ? inv.filter((h) => !h.gateway).sort((a, b) => +!!b.self - +!!a.self).map((h) => ({ nome: h.self ? dettoDa('questo PC', daTelefono(s)) : chi(h), spento: !h.self && h.rttMs === undefined })) : (lan?.neighbors ?? []).filter((n) => n.ip !== gateway?.ip).map((n) => ({ nome: n.ip, spento: false }));
    return altri.length ? { tipo: 'orbite', centro: 'router', altri } : null;
  },
  sito({ internet }) {
    const t = (internet?.targets ?? []).filter((x) => x.received > 0), sent = t.reduce((n, x) => n + x.sent, 0);
    return t.length ? { tipo: 'sito', ms: Math.min(...t.map((x) => x.avgMs ?? 1e9)), persi: (100 * (sent - t.reduce((n, x) => n + x.received, 0))) / Math.max(1, sent) } : null;
  },
  percorso: ({ internet }) => (internet?.traceroute?.length ? { tipo: 'salti', ms: internet.traceroute.map((h) => h.rttMs ?? null) } : null),
  nomi({ dns }) {
    const ok = (v: { server: string; label?: string; ok: boolean; timeMs?: number }[] = []) => v.filter((x) => x.ok && x.timeMs !== undefined).map((x) => ({ nome: x.label || x.server, ms: x.timeMs! })).sort((a, b) => a.ms - b.ms);
    const server = [...ok(dns?.system).slice(0, 1).map((x) => ({ ...x, usato: true })), ...ok(dns?.public).slice(0, 3)];
    return server.length ? { tipo: 'domande', server } : null;
  },
  linea: ({ internet }) => (internet?.speed?.download?.mbps ? { tipo: 'corsie', giu: internet.speed.download.mbps, su: internet.speed.upload?.mbps ?? 0 } : null),
  porte: ({ gateway }, _q, g) => (gateway?.ports ? { tipo: 'porte', porte: gateway.ports.map((p) => ({ n: p.port, aperta: p.open, male: g.some((f) => f.id === `router.port.${p.port}` && !!DI_TONO[f.severity]) })) } : null),
  upnp: (_s, _q, g) => ({ tipo: 'scudo', buchi: buchi(g) }),
  difese({ firewall, pc }) {
    const nomi = { domain: 'dominio', private: 'rete privata', public: 'rete pubblica' }, barriere: { nome: string; su: boolean | null }[] = (firewall?.profiles ?? []).map((p) => ({ nome: nomi[p.name], su: p.enabled }));
    if (pc?.antivirus) barriere.push({ nome: 'antivirus', su: pc.antivirus.some((a) => a.enabled) });
    return barriere.length ? { tipo: 'muro', barriere } : null;
  },
  accessi({ pc }) {
    const c = pc?.encryption?.volumes?.find((v) => v.kind === 'os'), a = pc?.access, h = pc?.hardware, anelli: { nome: string; ok: boolean | null }[] = [];
    if (c) anelli.push({ nome: 'disco', ok: c.conversion === 'encrypted' && c.protection === 'on' });
    if (h?.secureBoot !== undefined) anelli.push({ nome: 'accensione', ok: h.secureBoot });
    if (a?.autologon) anelli.push({ nome: 'password', ok: !a.autologon.enabled });
    if (a?.uac) anelli.push({ nome: 'conferme', ok: a.uac.enabled && a.uac.consentAdmin !== 0 });
    if (a?.rdp) anelli.push({ nome: 'desktop remoto', ok: !a.rdp.enabled || a.rdp.nla });
    return anelli.length ? { tipo: 'combinazione', anelli } : null;
  },
  apparati: ({ infra }) => (infra?.discovery?.snmp?.length ? { tipo: 'unita', apparati: infra.discovery.snmp.map((x) => ({ nome: x.system?.name || x.target, porte: x.interfaces.length, vlan: x.vlans.length })) } : null),
  separazione({ infra }) {
    const reti = (infra?.reach?.results ?? []).filter((r) => r.expect === 'isolated').map((r) => ({ nome: r.label || r.host, aperta: r.status === 'open' || r.status === 'reply' ? true : r.status === 'unresolved' || r.status === 'refused' || r.status === 'error' ? null : false }));
    return reti.length ? { tipo: 'recinti', reti } : null;
  },
  servizi({ infra }, _q, g) {
    const voci = [
      ...(infra?.reach?.results ?? []).filter((r) => r.expect === 'reachable').map((r) => ({ nome: r.label || r.host, testo: r.ok ? (r.rttMs === undefined ? 'risponde' : `${numero(r.rttMs)} ms`) : 'non risponde', alta: r.ok ? 1 : 0, male: r.ok ? 0 : 1 })),
      ...(infra?.certs?.results ?? []).filter((r) => r.ok).map((r) => {
        const f = g.find((x) => x.id.indexOf('infra.cert.') === 0 && x.id.slice(11) === certWhere(r).toLowerCase());
        return { nome: r.label || r.host, testo: r.daysLeft < 0 ? 'scaduto' : r.daysLeft > 730 ? `${Math.floor(r.daysLeft / 365)} anni` : conta(r.daysLeft, 'giorno', 'giorni'), alta: cl(r.daysLeft / 365), male: f?.severity === 'crit' ? 1 : f?.severity === 'warn' ? 0.6 : 0 };
      }),
    ];
    return voci.length ? { tipo: 'candele', voci: voci.sort((a, b) => b.male - a.male) } : null;
  },
  autovalutazione: ({ infra }) => (infra?.assessment ? { tipo: 'gradini', aree: scoreAssessment(infra.assessment.answers).map((a) => ({ nome: a.area.title, parte: a.score === null ? null : a.score / 100 })) } : null),
};
const mia = (w: Scan['wifi']): Bss | undefined => w?.networks.find((b) => b.connected) ?? w?.networks.find((b) => !!w.connected?.bssid && b.bssid.toLowerCase() === w.connected.bssid.toLowerCase());
const chi = (h: { ip: string; name?: string; netbios?: string }) => (h.name || h.netbios || h.ip).split('.local')[0];
const buchi = (g: Finding[]) => cupola(g.map((f) => DI_TONO[f.severity]));
/** Quante stelle mancano alla cupola: tutte con un problema, più della metà dal primo avviso. */
export function cupola(t: (Tono | undefined)[]): number {
  const n = t.filter((x) => x === 'attenzione').length;
  return t.indexOf('problema') >= 0 ? 1 : n ? Math.min(0.9, 0.45 + 0.15 * n) : 0;
}
/** Le reti della tua banda, ognuna sul suo pezzo d'aria. */
export function bande(m: Bss, reti: readonly Bss[]): Disegno {
  const blocco = (b: Bss): Rete => ({ nome: b.ssid, da: spectrum(b)[0], a: spectrum(b)[1], dbm: b.rssiDbm }), sopra = cochannel(m, [...reti]).all;
  return { tipo: 'canale', banda: m.band, mia: blocco(m), altre: reti.filter((b) => b !== m && b.band === m.band).map((b) => ({ ...blocco(b), sopra: sopra.indexOf(b) >= 0 })), occupato: m.bssLoad?.utilizationPct };
}

// ---- Dal giudizio alle parole ----------------------------------------------------------------------------------------------------
/** Il valore del giudizio, detto da solo: con il suo titolo quando da solo non dice niente. */
export function sotto(f: Finding, s?: Scan): string {
  if (f.id.indexOf('router.port') === 0 && !DI_TONO[f.severity] && s?.gateway?.ports) {
    const p = s.gateway.ports.filter((x) => x.open).map((x) => `la ${x.port}`);
    return !p.length ? 'Tutte chiuse' : `${p.length === 1 ? 'Aperta' : 'Aperte'} ${elenco(p)}`;
  }
  if (f.id.indexOf('pc.space.') === 0) return f.value.replace(' su ', ' liberi su ');
  if (f.id === 'sec.firewall' && s?.firewall) {
    const nomi = { domain: 'dominio', private: 'reti private', public: 'reti pubbliche' }, su = (v: boolean, t: string) => {
      const p = s.firewall!.profiles.filter((x) => x.enabled === v).map((x) => nomi[x.name]);
      return p.length ? `${t} per ${elenco(p)}` : '';
    };
    return grande([su(true, 'acceso'), su(false, 'spento')].filter((x) => !!x).join(', ') || 'non letto');
  }
  if (f.id === 'infra.inventory' && s?.infra?.inventory) {
    const altri = s.infra.inventory.hosts.filter((h) => !h.self), si = altri.filter((h) => h.rttMs !== undefined).length;
    return si === altri.length ? 'Rispondono tutti' : `${conta(si, 'risponde', 'rispondono')} alla prova, ${altri.length - si} no`;
  }
  if (f.id === 'lan.neighbors') return 'Con la ricerca si vedono anche gli altri'; // il numero è già nel titolo
  const dopo = f.title.split(' · ')[1], cifre = /\d/.test(f.value);
  const t = bello(f.id.indexOf('lan.snmp.') === 0 ? `${f.title.replace('SNMP di ', '')}: ${f.value}` : dopo && cifre ? `${dopo}: ${f.value}` : cifre || f.value.length > 24 ? f.value : `${f.title}: ${f.value}`);
  return /^[a-zàèéìòù]+ /.test(t) ? grande(t) : t;
}
export const misura = (f: Finding) => bello(`${f.title}: ${f.value}`) + '.';
/** Il giudizio più urgente, come nel rapporto: un disco che cede viene prima di tutto. */
export const primo = (g: Finding[]) => g.find((f) => f.severity === 'crit' && f.metric === 'pc.disk.health') ?? g.find((f) => f.severity === 'crit') ?? g.find((f) => f.severity === 'warn');

/** Il primo passo del piano che sistema quel giudizio. */
export const passo = (f: Finding, a: Analysis) => a.plan.find((p) => f.actions.indexOf(p.action.id) >= 0);

const TUTTE = Object.entries(STELLE).flatMap(([p, v]) => v.map((x) => [p as PaginaAnalisi, x.id, x.nome] as const));
/** La stella a cui appartiene un giudizio: la pagina, qual è e come si chiama. */
export const stellaDi = (f: Finding) => TUTTE.find(([, id]) => id === frase(f.id)?.[0]) ?? TUTTE[0];
const paginaDi = (f: Finding): PaginaAnalisi => stellaDi(f)[0];

function stella(id: StellaId, nome: string, s: Scan, a: Analysis): Stella {
  const suoi = a.findings.filter((f) => frase(f.id)?.[0] === id), grave = primo(suoi), telefono = daTelefono(s);
  // A pari gravità parla la misura principale della stella: per l'avvio la durata, non il riavvio in sospeso.
  const guasto = grave?.metric === 'pc.disk.health' ? grave : BENE[id].map(([k]) => suoi.find((f) => f.severity === grave?.severity && di(k, f))).find((f) => !!f) ?? grave;
  let titolo = guasto ? risposta(guasto) : '', q = guasto;
  if (!q)
    for (const [k, ok, info] of BENE[id]) {
      q = suoi.find((f) => (f.severity === 'ok' || (f.severity === 'info' && !!info)) && f.value !== 'non disponibile' && di(k, f));
      const detto = q?.severity === 'info' ? info! : ok;
      if (q) titolo = dettoDa(typeof detto === 'string' ? detto : detto(q, suoi), telefono);
      if (q) break;
    }
  if (!q) {
    // Il motivo, dal più preciso: quello della sonda, quello del giudizio che non si è potuto dare, quello che si sa da sé.
    // Sul telefono è il passo delle schede a dire perché router e Internet non si sono misurati. Un cavo che non c'è, invece, non aspetta nessuna misura.
    const passi = telefono && id === 'cavi' ? [] : telefono && (id === 'sito' || id === 'percorso' || id === 'nomi') ? SONDE[id].concat('adapters') : SONDE[id];
    const nomi = passi.map((x) => PASSI[x]), e = s.errors.find((x) => nomi.indexOf(x.probe) >= 0), ignoto = suoi.find((f) => f.severity === 'unknown' && f.id !== 'wifi.unavailable' && f.id !== 'lan.switchport');
    if (telefono && SUL_PC[id]) return { ...spenta(id, nome, SOLO_PC, SUL_PC[id]!), giudizi: suoi };
    const [t, grezzo] = e && !(id in WIFI && s.wifi?.source === 'none') ? [NM, frasetta(e.message)] : ignoto ? [SONDE[id].length ? NM : 'Prova non riuscita', perche(ignoto)[0]] : manca(id, s), motivo = dettoDa(grezzo, telefono);
    return { ...spenta(id, nome, t, motivo), sotto: frasetta(inBreve(motivo)), giudizi: suoi };
  }
  if (telefono && q.id === 'infra.inventory') {
    // Cercare e non trovare nessuno non è un successo: di solito è la rete che tiene separati gli apparecchi.
    const altri = s.infra!.inventory!.hosts.filter((h) => !h.self);
    if (altri.every((h) => h.gateway)) return { ...spenta(id, nome, altri.length ? 'C’è solo il router' : 'Nessuno trovato', 'La rete può tenere gli apparecchi separati tra loro, come fanno molte reti per gli ospiti.'), accesa: true, giudizi: suoi };
  }
  const [motivo, resto] = perche(q), tono = DI_TONO[q.severity] ?? 'ok', g = scala(q, s), piano = guasto && passo(guasto, a);
  // Un giudizio può pesare più cose insieme: se il gradino dicesse altro, la scala non si mostra.
  const mostra = g && gradino(g, q.numeric!)[2] === tono, nudo = DISEGNI[id](s, q, suoi), disegno = nudo && telefono !== TELEFONO ? { ...nudo, chi: qui(s) } : nudo;
  return {
    id, nome, che: disegno ? dettoDa(CHE[id], telefono) : '', tono, titolo, sotto: sotto(q, s), breve: bello(valoreBreve(q)), perche: motivo, misura: `${misura(q)}${resto ? ` ${resto}` : ''}`,
    ...(piano ? { azione: { id: piano.action.id, titolo: bello(piano.action.title) } } : {}),
    ...(mostra ? { scala: g, v: q.numeric } : {}),
    disegno, giudizi: q === suoi[0] ? suoi : [q, ...suoi.filter((f) => f !== q)],
  };
}

// ---- La pagina -------------------------------------------------------------------------------------------------------------------
const BENE_TUTTE: Record<PaginaAnalisi | 'overview', [frase: string, perche: string, vuoto: string]> = {
  overview: ['Va tutto bene.', 'Internet, router, rete e computer sono a posto.', 'Non c’è ancora nessuna misura.'],
  pc: ['Il PC sta bene.', 'Parte in fretta, ha memoria e spazio, non si blocca.', 'Il computer non è stato misurato.'],
  telefono: ['Il telefono sta bene.', 'Ha spazio e memoria, la batteria non dà avvisi ed è aggiornato.', 'Il telefono non è stato misurato.'],
  wifi: ['Il Wi-Fi va bene.', 'Arriva bene, corre, ed è protetto.', 'Questo PC non è collegato al Wi-Fi.'],
  lan: ['La rete locale va bene.', 'Router, cavi e apparecchi rispondono.', 'La rete locale non è stata misurata.'],
  internet: ['Internet va bene.', 'I siti rispondono subito, e i nomi arrivano in fretta.', 'Internet non è stata misurata.'],
  router: ['Il router è chiuso bene.', 'Nessuna porta di troppo, e il PC si difende da solo.', 'Il router non è stato misurato.'],
  infra: ['L’infrastruttura è a posto.', 'Apparati, reti separate e servizi rispondono come devono.', 'Qui si misura solo quando lo chiedi.'],
};
/** Le stesse frasi, dove sul telefono si misura altro. */
const BENE_TELEFONO: Partial<typeof BENE_TUTTE> = {
  overview: ['Va tutto bene.', 'Internet, Wi-Fi, rete e telefono sono a posto.', BENE_TUTTE.overview[2]],
  // Dal telefono si prova solo il router: i cavi e lo switch no, e gli apparecchi solo quando li si cerca.
  lan: ['La rete locale va bene.', 'Il router risponde subito.', BENE_TUTTE.lan[2]],
  router: ['Il router è chiuso bene.', 'Nessuna porta di troppo.', BENE_TUTTE.router[2]],
};
type Punta = [id: string, nome: string, pagine: PaginaAnalisi[], che: string];
/** Le quattro punte della Panoramica: quali pagine riassumono. */
const PUNTE: Punta[] = [
  ['internet', 'Internet', ['internet'], 'La linea, il percorso e i nomi dei siti.'],
  ['router', 'Sicurezza', ['router'], 'Router, firewall, antivirus e aggiornamenti.'],
  ['rete', 'Rete', ['wifi', 'lan', 'infra'], 'Wi-Fi, cavi, apparecchi e servizi.'],
  ['computer', 'Computer', ['pc'], 'Il PC su cui gira Polaris.'],
];
/** Da un telefono si misura soprattutto il Wi-Fi: ha la sua punta, il router sta con la rete, e al posto del computer c'è il telefono. */
const PUNTE_TELEFONO: Punta[] = [
  PUNTE[0],
  ['wifi', 'Wi-Fi', ['wifi'], 'Segnale, canale, velocità e protezione.'],
  ['rete', 'Rete', ['lan', 'router', 'infra'], 'Il router e le sue porte, e gli apparecchi quando li cerchi.'],
  ['telefono', 'Telefono', ['telefono'], 'Spazio, batteria, prestazioni e sistema.'],
];
const punteDi = (telefono: boolean) => (telefono ? PUNTE_TELEFONO : PUNTE);
const quanti = (g: Finding[]) => {
  const c = g.filter((f) => f.severity === 'crit').length, w = g.filter((f) => f.severity === 'warn').length;
  return [c && conta(c, 'problema', 'problemi'), w && conta(w, 'avviso', 'avvisi')].filter((x): x is string => !!x);
};
const stelleDi = (p: PaginaAnalisi, s: Scan, a: Analysis) => STELLE[p].map((x) => stella(x.id, x.nome, s, a));
/** Tra le stelle, il giudizio che parla per tutte: il più grave, nell'ordine del rapporto. */
const urgente = (v: Stella[], a: Analysis) => primo(v.map((x) => x.giudizi[0]).filter((f) => !!f).sort((x, y) => a.findings.indexOf(x) - a.findings.indexOf(y)));
const BENE_IN_PARTE = 'Quello che ho misurato va bene', daMisurare = (v: Stella[]) => `Da misurare: ${v.map((x) => x.nome).join(', ')}.`;
/** Il telefono può non aver letto qualcosa, per esempio senza il permesso di posizione: le stelle che mancano dentro le pagine di una punta. */
const mancanti = (pagine: PaginaAnalisi[], s: Scan, a: Analysis) => (daTelefono(s) ? pagine.flatMap((p) => stelleDi(p, s, a)).filter((x) => x.titolo === NM) : []);
function punte(s: Scan, a: Analysis): Stella[] {
  const telefono = daTelefono(s);
  return punteDi(telefono).map(([id, nome, pagine, che]) => {
    const suoi = a.findings.filter((f) => pagine.indexOf(paginaDi(f)) >= 0), dentro = pagine.flatMap((p) => stelleDi(p, s, a)), q = urgente(dentro, a), n = quanti(suoi);
    // Le reti intorno sono un'informazione anche per un telefono che non è collegato: da sole non accendono la stella.
    const ok = telefono ? dentro.some((x) => x.tono === 'ok') : suoi.some((f) => f.severity === 'ok' || f.severity === 'info'), manca = !q && ok ? mancanti(pagine, s, a) : [];
    const va = q ? paginaDi(q) : id === 'rete' && primaryAdapter(s)?.kind !== 'wifi' ? 'lan' : pagine[0]; // sul telefono è già la prima
    // Spenta, dice perché: è il motivo della prima stella della pagina a cui porta.
    const prima = stelleDi(va, s, a)[0], detto = manca.length ? daMisurare(manca) : q || ok ? che : prima.sotto;
    return {
      id, nome, che, va, disegno: null, giudizi: q ? [q, ...suoi.filter((f) => f !== q)] : suoi, tono: q ? DI_TONO[q.severity]! : ok ? 'ok' : 'niente',
      titolo: q ? fraseIntera(q) : manca.length ? BENE_IN_PARTE : ok ? 'Tutto bene' : telefono ? prima.titolo : NM, sotto: n.join(', ') || detto, breve: n[0] ?? (ok ? 'bene' : ''), perche: q ? perche(q)[0] : detto, misura: q ? misura(q) : '',
    };
  });
}

/** Le quattro stelle di una pagina dell'analisi, e la frase che la racconta. */
export function quadro(p: PaginaAnalisi | 'overview', s: Scan, a: Analysis): Quadro {
  const stelle = p === 'overview' ? punte(s, a) : stelleDi(p, s, a);
  const suoi = p === 'overview' ? a.findings : stelle.flatMap((x) => x.giudizi);
  const telefono = daTelefono(s), q = urgente(stelle, a), [frase, bene, vuoto] = ((telefono && BENE_TELEFONO[p]) || BENE_TUTTE[p]).map((t) => dettoDa(t, telefono)), spente = stelle.filter((x) => x.tono === 'niente' && !x.accesa), n = quanti(suoi);
  if (p === 'overview' && a.senzaVoto) {
    // La rete non si è vista, o solo in parte: prima di ogni giudizio viene che cosa fare per misurarla.
    const [detta, resto] = a.headline.split(/: (.*)/), entra = a.plan.find((x) => x.action.id === 'portal-login');
    return { stelle, frase: `${detta}.`, perche: frasetta(resto), misura: '', fare: entra ? `${bello(entra.action.title)}.` : '', azione: entra?.action.id };
  }
  const punteggio = p === 'overview' ? `Punteggio ${a.score} su 100: ${n.join(' e ') || 'nessun avviso'} su ${conta(suoi.length, 'controllo', 'controlli')}.` : '';
  if (q) {
    const piano = passo(q, a);
    return { stelle, frase: `${fraseIntera(q)}.`, perche: perche(q)[0], misura: `${misura(q)}${punteggio && ` ${punteggio}`}`, fare: piano ? `${bello(piano.action.title)}.` : '', azione: piano?.action.id };
  }
  if (spente.length === 4) {
    if (p === 'wifi' && inWifi(s)) return { stelle, frase: 'Il Wi-Fi non si è potuto leggere.', perche: spente[0].perche, misura: '', fare: '' };
    if (p === 'wifi' && senzaScheda(s)) return { stelle, frase: dettoDa(SENZA_SCHEDA, telefono), perche: 'Qui non c’è niente da misurare.', misura: '', fare: '' };
    const reti = s.wifi?.networks.length ?? 0;
    const poi = p === 'infra' ? 'Scegli che cosa controllare: apparati, reti separate, servizi, autovalutazione.' : p !== 'wifi' ? spente[0].perche : reti ? `Qui attorno ${reti === 1 ? 'c’è una rete' : `ci sono ${reti} reti`}: l’elenco è più sotto.` : s.wifi?.error ? frasetta(s.wifi.error) : 'Collegalo a una rete senza fili e rifai l’analisi.';
    return { stelle, frase: vuoto, perche: poi, misura: '', fare: '' };
  }
  const valori = stelle.filter((x) => x.breve && x.tono === 'ok').map((x) => `${x.nome}: ${x.breve}`).join(', ');
  // Manca una misura dell'analisi: non si può dire che va tutto bene. Quello che si prova solo su richiesta non conta, tranne nell'Infrastruttura, dove è tutto così.
  const nascoste = telefono && p === 'overview' ? PUNTE_TELEFONO.flatMap(([, , pagine], i) => (stelle[i].tono === 'ok' ? mancanti(pagine, s, a) : [])) : [];
  const parte = nascoste.length > 0 || spente.some((x) => p === 'infra' || x.titolo === NM), da = spente.filter((x) => x.titolo !== SOLO_PC && !/in uso$/.test(x.titolo)).concat(nascoste);
  // Con il telefono attaccato a un cavo il Wi-Fi non è in uso: non si può dire che è a posto.
  const tutto = telefono && p === 'overview' && spente.length ? bene.replace('Wi-Fi, ', '') : telefono && p === 'lan' && !s.infra?.inventory ? `${bene} Per gli apparecchi tocca «Cerca gli apparecchi».` : bene;
  return { stelle, frase: parte ? `${BENE_IN_PARTE}.` : frase, perche: da.length ? daMisurare(da) : tutto, misura: punteggio || (valori && `${valori}.`), fare: '' };
}

// ---- Prima che ci sia un rapporto ------------------------------------------------------------------------------------------------
/** Le stelle di una pagina con le sonde che le riempiono. */
const conSonde = (p: PaginaAnalisi | 'overview'): [id: string, nome: string, sonde: string[]][] =>
  p === 'overview' ? punteDi(TELEFONO).map(([id, nome, pagine]) => [id, nome, pagine.flatMap((q) => STELLE[q].flatMap((x) => SONDE[x.id]))]) : STELLE[p].map((x) => [x.id, x.nome, SONDE[x.id]]);
const spenta = (id: string, nome: string, titolo: string, perche: string): Stella => ({ id, nome, che: '', tono: 'niente', titolo, sotto: perche, breve: '', perche, misura: '', disegno: null, giudizi: [] });
const finito = (x: ProgressStep) => x.state === 'done' || x.state === 'error';

/** Durante l'analisi ogni stella aspetta le sue sonde; quando hanno finito si accende, e il giudizio arriva alla fine. null = Polaris non ha ancora risposto. */
export function quadroAttesa(p: PaginaAnalisi | 'overview', passi: ProgressStep[] | null): Quadro {
  const v = passi ?? [], ora = v.find((x) => x.state === 'running'), n = v.filter(finito).length;
  const stelle = conSonde(p).map(([id, nome, sonde]): Stella => {
    if (TELEFONO && id in SUL_PC) return spenta(id, nome, SOLO_PC, SUL_PC[id as StellaId]!);
    if (!sonde.length) return spenta(id, nome, 'Solo su richiesta', 'Non fa parte dell’analisi: parte quando lo chiedi tu.');
    const suoi = v.filter((x) => sonde.indexOf(x.id) >= 0);
    if (suoi.length && suoi.every(finito)) return { ...spenta(id, nome, 'Misurato', 'Il giudizio arriva alla fine.'), accesa: true };
    return { ...spenta(id, nome, 'Sto misurando', bello(suoi.find((x) => x.state === 'running')?.label ?? 'In attesa del suo turno')), tono: 'attesa' };
  });
  if (!passi) return { stelle, frase: 'Mi collego a Polaris.', perche: 'Un momento.', misura: '', fare: '' };
  return { stelle, frase: TELEFONO ? 'Sto analizzando telefono e rete.' : 'Sto analizzando PC e rete.', perche: v.length ? `${ora ? bello(ora.label) : 'Ultimi controlli'}. ${conta(n, 'misura', 'misure')} su ${v.length}.` : 'Preparo le misure.', misura: '', fare: '' };
}

/** Nessun rapporto: analisi non riuscita, o mai fatta. Senza pagina, quattro posti vuoti. */
export function quadroVuoto(p?: PaginaAnalisi | 'overview', errore?: string | null): Quadro {
  if (!p) return { stelle: [0, 1, 2, 3].map((i) => ({ ...spenta(`vuoto${i}`, '', '', ''), vuota: true })), frase: '', perche: '', misura: '', fare: '' };
  return { stelle: conSonde(p).map(([id, nome]) => spenta(id, nome, NM, 'Serve un’analisi.')), frase: errore ? 'L’analisi non è riuscita.' : 'Non c’è ancora nessuna analisi.', perche: errore ? '' : 'Falla partire da qui sotto, oppure apri un rapporto da «Altro».', misura: '', fare: '' };
}

/** Quale punta della Panoramica riassume una pagina, o -1. */
export const puntaDi = (p: PaginaId, s?: Scan | null) => punteDi(s ? daTelefono(s) : TELEFONO).findIndex(([, , pagine]) => pagine.some((x) => x === p));
