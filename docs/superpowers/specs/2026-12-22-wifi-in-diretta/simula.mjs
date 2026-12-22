// Letture finte, una al secondo: sei situazioni che capitano davvero. Nella pagina vera arrivano da Windows e dal sensore.
import { dadi } from './lib.js';
const cl = (x, a, b) => Math.min(b, Math.max(a, x)), sm = (x) => ((x = cl(x, 0, 1)), x * x * (3 - 2 * x));
const VEL = { 80: [65, 130, 195, 260, 390, 520, 585, 650, 780, 866], 20: [14, 28, 43, 57, 86, 115, 129, 144, 172, 172] }, SNR = [5, 8, 11, 14, 18, 22, 26, 28, 31, 34];
const veloce = (l, snr) => VEL[l][Math.max(0, SNR.filter((x) => snr >= x).length - 1)];
const V5 = [{ nome: 'Casa-Bianchi', canale: 100, largo: 80, dbm: -71 }, { nome: 'bar-ospiti', canale: 116, largo: 40, dbm: -78 }, { nome: 'Rete-4471', canale: 52, largo: 80, dbm: -82 }];
const V2 = [{ nome: 'Casa-Bianchi', canale: 6, largo: 20, dbm: -58 }, { nome: 'bar-ospiti', canale: 6, largo: 20, dbm: -63 }, { nome: 'Rete-4471', canale: 7, largo: 20, dbm: -69 }, { nome: 'Studio-B', canale: 4, largo: 20, dbm: -72 }, { nome: 'magazzino', canale: 1, largo: 20, dbm: -84 }, { nome: 'Officina', canale: 11, largo: 20, dbm: -70 }, { nome: 'cassa', canale: 11, largo: 20, dbm: -74 }];
const c5 = { banda: '5', canale: 36, largo: 80, vicini: V5, ap: 'AP A', dispositivi: 9, sicurezza: 'WPA2', pmf: 'supportata', rumore: -95, ordini: 0 };
/** [nome, stato al secondo s]. Quello che manca lo mette `campione`. */
export const SITUAZIONI = [
  ['Tutto bene', () => ({ ...c5, rssi: -53, occupato: 14, ripetuti: 4, risposta: 3, varia: 1 })],
  ['Ti allontani', (s) => {
    const k = sm((s - 4) / 26), rssi = -53 - 30 * k;
    return { ...c5, dispositivi: undefined, rssi, ripetuti: 4 + 24 * k ** 3, risposta: 3 + 40 * k ** 4, varia: 1 + 24 * k ** 4, persi: 8 * k ** 6 };
  }],
  ['Canale affollato', (s) => {
    const k = sm((s - 2) / 5);
    return { ...c5, banda: '2,4', canale: 6, largo: 20, vicini: V2, rssi: -57, dispositivi: 21, occupato: 44 + 37 * k, ripetuti: 7 + 6 * k, risposta: 6 + 31 * k, varia: 2 + 17 * k, persi: 1.4 * k, consiglio: 'Sposta l’access point sul canale 1: lì c’è una rete sola e debole. Meglio ancora i 5 GHz.' };
  }],
  ['Cambio di access point', (s) => {
    const k = s < 18 ? sm(s / 8) : 0, due = s >= 18;
    return { ...c5, ap: due ? 'AP B' : 'AP A', rssi: due ? -56 : -57 - 17 * k, migliore: due ? undefined : -56, occupato: 19, ripetuti: 5 + 4 * k, risposta: s === 18 ? 27 : 4, varia: s === 18 ? 8 : 1, persi: s >= 18 && s < 33 ? 0.9 : 0, passaggio: s === 18 ? { da: 'AP A', a: 'AP B', db: 18 } : null };
  }],
  ['Un disturbo', (s) => {
    const k = s % 40 < 30 ? sm((s % 40 - 3) / 2) : 1 - sm((s % 40 - 30) / 2);
    return { ...c5, banda: '2,4', canale: 1, largo: 20, vicini: [{ nome: 'magazzino', canale: 1, largo: 20, dbm: -79 }, ...V2.slice(0, 3)].map((v) => ({ ...v, canale: v.canale === 1 ? 1 : 11 })), rssi: -62, dispositivi: 6, occupato: 21 + 14 * k, ripetuti: 5 + 27 * k, risposta: 4 + 21 * k, varia: 1 + 14 * k, persi: 2.4 * k, rumore: -95 + 18 * k };
  }],
  ['Vi buttano fuori', (s) => ({ ...c5, pmf: 'assente', rssi: -52, occupato: 18, ripetuti: 5, risposta: 4, varia: 1, collegato: s < 5 || s % 12 > 2, ordini: s < 4 ? 0 : Math.round(212 * sm((s - 3) / 5)) })],
];
const d = dadi(5);
export function campione(i, s, sensore) {
  const q = { collegato: true, persi: 0, passaggio: null, ...SITUAZIONI[i][1](s) }, tremo = (k) => (d() + d() - 1) * k;
  q.rssi = Math.round(q.rssi + tremo(1.6));
  q.rumore = Math.round(q.rumore + tremo(1));
  const snr = q.rssi - q.rumore;
  q.rx = veloce(q.largo, snr + tremo(1));
  q.tx = veloce(q.largo, snr - 2 + tremo(1.5));
  for (const k of ['ripetuti', 'occupato']) if (q[k] !== undefined) q[k] = cl(q[k] + tremo(q[k] * 0.12), 0, 99);
  q.risposta = Math.max(1, q.risposta + tremo(q.risposta * 0.35));
  q.varia = Math.max(0.3, q.varia + tremo(q.varia * 0.2));
  q.annunci = q.collegato || q.ordini ? cl(Math.round(10 - Math.max(0, 24 - snr) * 0.35 - (q.occupato > 60 ? 1 : 0) + tremo(0.4)), 0, 10) : 10;
  q.vicini = q.vicini.map((v) => ({ ...v, dbm: Math.round(v.dbm + tremo(1.2)) }));
  if (!sensore) q.rumore = q.annunci = q.ordini = undefined;
  if (q.ordini) q.ordini = Math.round(q.ordini + tremo(12));
  return q;
}
