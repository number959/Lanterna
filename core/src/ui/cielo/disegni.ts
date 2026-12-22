import type { Band } from '../../engine';
import { rssiSeverity } from '../../engine/survey';
import { ELEMENTI, solido, type IdElemento } from '../apertura/modelli';
import { cl, dadi, giro, hash, mix, onda, TAU, type P3 } from './lib';
import type { Nuvola, Verso } from './luce';

// Che cosa si vede dentro una stella (i colori cambiano alle soglie di engine/): un disegno per tipo di misura, mosso dai valori veri. Misure: x e z da -1 a 1, y è
// l'altezza. I dati li prepara stelle.ts; quelli che mancano si vedono (fili spenti, corde rotte), non si inventano.

export interface Rete {
  nome: string;
  /** Spettro occupato, in MHz. */
  da: number;
  a: number;
  dbm: number;
  /** Occupa la stessa parte di banda della rete del PC. */
  sopra?: boolean;
}

export type Disegno =
  | { tipo: 'scie'; programmi: number; lente: number; secondi?: number }
  | { tipo: 'cristallo'; usata: number }
  | { tipo: 'disco'; libero: number }
  /** x = giorni dall'inizio della spirale, con l'ora nella parte decimale. */
  | { tipo: 'giorni'; giorni: number; adesso: number; fatti: { x: number; nome?: string }[] }
  | { tipo: 'segnale'; dbm?: number; stanze: { nome: string; dbm: number }[] }
  | { tipo: 'canale'; banda: Band; mia?: Rete; altre: Rete[]; occupato?: number }
  /** Megabit al secondo nei due versi. */
  | { tipo: 'corsie'; giu: number; su: number }
  | { tipo: 'scudo'; buchi: number }
  | { tipo: 'corde'; corde: { nome: string; ms: number | null }[] }
  | { tipo: 'coppie'; piene: number }
  | { tipo: 'interruttore'; nome?: string; porta?: string; vlan?: number }
  | { tipo: 'orbite'; centro: string; altri: { nome?: string; spento: boolean }[] }
  | { tipo: 'sito'; ms: number; persi: number }
  | { tipo: 'salti'; ms: (number | null)[] }
  | { tipo: 'domande'; server: { nome: string; ms: number }[] }
  | { tipo: 'porte'; porte: { n: number; aperta: boolean; male: boolean }[] }
  /** su: null = non si sa. */
  | { tipo: 'muro'; barriere: { nome: string; su: boolean | null }[] }
  | { tipo: 'combinazione'; anelli: { nome: string; ok: boolean | null }[] }
  | { tipo: 'unita'; apparati: { nome: string; porte: number; vlan: number }[] }
  | { tipo: 'recinti'; reti: { nome: string; aperta: boolean | null }[] }
  /** alta: da 0 a 1; male: da 0 a 1. */
  | { tipo: 'candele'; voci: { nome: string; testo: string; alta: number; male: number }[] }
  | { tipo: 'gradini'; aree: { nome: string; parte: number | null }[] }
  | { tipo: 'catena'; seguito: string[] }
  | { tipo: 'andamento'; valori: (number | null)[]; base?: number; vario?: number }
  | { tipo: 'righe'; livello: 0 | 1 | 2 | 3 }
  | { tipo: 'piano'; stanze: { nome: string; pc: number }[]; qui?: number }
  | { tipo: 'convoglio'; fase: 0 | 1 | 2 | 3; parte: number; corre: boolean; male?: number };

/** Quello che un disegno sa della sua stella. */
export interface Stato {
  t: number;
  dt: number;
  /** Quanto è aperta, da 0 a 1. */
  k: number;
  /** Quanto sta male, da 0 a 1: cambia piano, così la guarigione si vede. */
  m: number;
  d: () => number;
  /** Quello che il disegno si ricorda tra un fotogramma e l'altro. */
  mem: { corse?: Corsa[]; nasce?: number };
  scrivi: (p: P3, testo: string | string[], t: number, a: number, al?: Verso) => void;
}
interface Corsa {
  j: number;
  k: number;
}

const CALDO = { ok: -0.45, info: 0.3, warn: 0.68, crit: 1, unknown: 0.2 };
const caldo = (dbm: number) => CALDO[rssiSeverity(dbm)];
/** Il collegamento del PC ha le soglie di `wifi.rssi`, più strette di quelle delle stanze. */
const caldoPc = (dbm: number) => (dbm >= -67 ? -0.45 : dbm >= -75 ? 0.68 : 1);
const forza = (dbm: number) => cl((dbm + 92) / 42);

type Cosa = { p: [number, number, number, number][]; alto: number };
const cose = new Map<string, Cosa>();
/** Un oggetto dell'apertura ridotto a n puntini, centrato e grande 1. */
function cosa(id: IdElemento, n: number): Cosa {
  let c = cose.get(id + n);
  if (c) return c;
  const v = solido(ELEMENTI.find((e) => e.id === id)!).punti, tot = v.length / 4, passo = Math.max(1, tot / n), a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9];
  for (let i = 0; i < tot; i++)
    for (let j = 0; j < 3; j++) {
      a[j] = Math.min(a[j], v[i * 4 + j]);
      b[j] = Math.max(b[j], v[i * 4 + j]);
    }
  const s = 2 / Math.max(b[0] - a[0], b[1] - a[1], b[2] - a[2]), p: Cosa['p'] = [];
  for (let i = 0; i < tot; i += passo) {
    const k = Math.floor(i) * 4;
    p.push([(v[k] - (a[0] + b[0]) / 2) * s, (v[k + 1] - (a[1] + b[1]) / 2) * s, (v[k + 2] - (a[2] + b[2]) / 2) * s, v[k + 3]]);
  }
  c = { p, alto: -Math.min(...p.map((q) => q[1])) };
  cose.set(id + n, c);
  return c;
}
/** Un oggetto dell'apertura, in piedi. */
const metti = (q: Nuvola, id: IdElemento, n: number, x: number, z: number, s: number, l = 1, t = 0.2) => {
  const o = cosa(id, n);
  for (const [a, b, c, w] of o.p) q.p(x + a * s, (b + o.alto) * s, z + c * s, l * (0.35 + 0.65 * w), t, 1);
};
/** Posto della voce i di n, distribuite tra -a e a. */
const lungo = (i: number, n: number, a = 0.88) => mix(-a, a, (i + 0.5) / n);

/** Quale parte della figura occupa una frequenza, da 0 a 1; tra i blocchi della banda c'è un vuoto. */
const BANDE: Record<Band, [number, number][]> = { '2.4': [[2400, 2484]], '5': [[5170, 5330], [5490, 5895]], '6': [[5945, 7125]] };
function dove(banda: Band, mhz: number): number {
  const s = BANDE[banda], vuoto = 0.05, tot = s.reduce((t, [a, b]) => t + b - a, 0);
  let x = 0;
  for (const [a, b] of s) {
    const w = ((b - a) / tot) * (1 - vuoto * (s.length - 1));
    if (mhz <= b) return cl(x + (cl((mhz - a) / (b - a)) * w));
    x += w + vuoto;
  }
  return 1;
}

type Fa<K extends Disegno['tipo']> = (q: Nuvola, S: Stato, d: Extract<Disegno, { tipo: K }>) => void;
const FA: { [K in Disegno['tipo']]: Fa<K> } = {
  // ---- Computer ----
  /** Ogni scia è un programma che parte da solo; il muro è il momento in cui il PC è pronto. */
  scie(q, S, { programmi, lente, secondi }) {
    const n = Math.min(programmi, 18), muro = secondi === undefined ? 0.35 : mix(-0.2, 0.78, cl((secondi - 20) / 110)), ogni = n / Math.max(1, Math.min(lente, n));
    for (let i = 0; i < n; i++) {
      const z = lungo(i, n), y = 0.05 + 0.2 * hash(i + 2), lenta = lente > 0 && Math.floor(i / ogni) !== Math.floor((i - 1) / ogni), fine = lenta ? muro : mix(-0.5, muro, 0.25 + 0.7 * hash(i)), t = lenta ? 0.7 : 0.15;
      q.seg([-0.95, y, z], [fine, y, z], Math.round(46 * (fine + 0.95)), 0.24, t, 1);
      q.cometa((u) => [mix(-0.95, fine, u), y, z], giro(S.t * (lenta ? 0.24 : 0.42 + 0.3 * hash(i)) + hash(i + 7)) * 1.15, 26, 0.016, 2.6, t);
    }
    for (let i = 0; i < 34; i++) for (let j = 0; j < 9; j++) q.p(muro, 0.02 + j * 0.055, -0.93 + (i * 1.86) / 33, j === 8 ? 1.5 : 0.4 + 0.25 * Math.sin(S.t * 2.4 + i * 0.5 + j), -0.7, 1.15);
    S.scrivi([muro, 0.6, -0.93], 'PC pronto', -0.5, S.k);
  },
  /** Ogni cella è un pezzo di memoria, accesa se è occupata. */
  cristallo(q, S, { usata }) {
    const lama = Math.sin(S.t * 0.8);
    for (let a = 0; a < 11; a++) for (let b = 0; b < 11; b++) for (let c = 0; c < 4; c++) {
      const h = hash(a * 131 + b * 17 + c * 7 + 1), su = h < usata, x = -0.8 + a * 0.16, z = -0.8 + b * 0.16, y = 0.06 + c * 0.12, f = Math.exp(-(((x - lama) / 0.07) ** 2));
      q.p(x, y, z, (su ? 0.95 : 0.16) + 2 * f * (su ? 1 : 0.35), su ? (S.m > 0.5 ? 0.6 : 0.2) : -0.9, su ? 1.6 : 1.1);
      if (su && a < 10 && hash(h * 99) > 0.55) q.seg([x, y, z], [x + 0.16, y, z], 4, 0.16, 0.1, 0.9);
    }
    for (let i = 0; i < 40; i++) q.p(lama, 0.47, -0.84 + i * 0.043, 0.8, -0.5, 1);
  },
  /** I file girano sul disco e si spengono sullo spicchio vuoto: è lo spazio libero. */
  disco(q, S, { libero }) {
    const vuoto = cl(libero) * TAU, da = 0.9 - vuoto / 2, g = S.t * 0.42;
    for (let j = 0; j < 15; j++) {
      const r = 0.2 + j * 0.05, n = Math.round(30 + 150 * r), y = 0.025 + 0.012 * j;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + g, buio = giro((a - da) / TAU) * TAU < vuoto, l = buio ? 0.06 : 0.36 + 0.5 * hash(j * 57 + i) ** 3;
        q.p(r * Math.cos(a), y, r * Math.sin(a), l * (j % 5 === 4 ? 1.7 : 1), buio ? -0.8 : mix(-0.6, mix(0.3, 0.72, S.m), j / 14), 1.15);
      }
    }
    if (libero > 0 && libero < 1) for (const a of [da, da + vuoto]) q.seg([0.18 * Math.cos(a), 0.05, 0.18 * Math.sin(a)], [0.92 * Math.cos(a), 0.19, 0.92 * Math.sin(a)], 40, 0.9, S.m > 0.5 ? 0.95 : -0.5, 1.2);
    const r = 0.56 + 0.34 * Math.sin(S.t * 0.9), p = [r * Math.cos(-0.75), 0.2, r * Math.sin(-0.75)];
    q.seg([0.95, 0.28, -0.95], p, 44, 0.8, 0.3, 1.1);
    q.astro(p[0], p[1], p[2], 0.7, 0.3, 0.09);
    S.scrivi([1.02 * Math.cos(0.9), 0.22, 1.02 * Math.sin(0.9)], 'libero', S.m > 0.5 ? 0.95 : -0.4, S.k);
  },
  /** Un giro è un giorno: quello che succede sempre alla stessa ora si mette in fila da solo. */
  giorni(q, S, { giorni: G, adesso, fatti }) {
    const g = S.t * 0.12, n = G > 12 ? 2600 : 1500, su = (x: number) => [0.2 + (0.7 * x) / G, 0.04 + (0.3 * x) / G] as const;
    for (let i = 0; i < n; i++) {
      const x = (i / n) * G, ora = giro(x), giorno = ora > 0.29 && ora < 0.83, [r, y] = su(x), a = x * TAU + g;
      if (x <= adesso) q.p(r * Math.cos(a), y, r * Math.sin(a), giorno ? 0.5 + 0.5 * hash(i) : 0.09, giorno ? 0.15 : -0.2, 1.15);
    }
    fatti.slice(0, 40).forEach(({ x, nome }, i) => {
      const [r, y] = su(cl(x, 0, G)), a = x * TAU + g, c: P3 = [r * Math.cos(a), y, r * Math.sin(a)];
      q.seg(c, [c[0], y + 0.34, c[2]], 30, 2, -0.9, 1.5, (k) => (1 - k) ** 1.4);
      q.palla(c, 0.03, 24, 1.6, 0.95, 1.4);
      if (nome && i < 4) S.scrivi([c[0], y + 0.4, c[2]], nome, 0.7, S.k);
    });
  },

  // ---- Wi-Fi ----
  /** L'antenna al centro; il PC e le stanze lontani quanto è debole il segnale. */
  segnale(q, S, { dbm, stanze }) {
    metti(q, 'wifi', 900, 0, 0, 0.24, 1, 0.1);
    const raggio = (v: number) => mix(0.24, 0.94, cl((-32 - v) / 58));
    for (let v = -40; v >= -90; v -= 6) q.cerchio([0, 0.01, 0], raggio(v), Math.round(170 * raggio(v)), 0.2 + 0.35 * forza(v), caldo(v), 1.05);
    for (let i = 0; i < 3; i++) {
      const k = giro(S.t * 0.3 + i / 3), r = mix(0.2, 0.96, k);
      q.cerchio([0, 0.02, 0], r, Math.round(60 + 170 * k), 1.5 * (1 - k) ** 1.4, -0.5, 1.3);
    }
    const chi = [...(dbm === undefined ? [] : [{ nome: 'questo PC', dbm }]), ...stanze.slice(0, 12)];
    chi.forEach(({ nome, dbm: v }, i) => {
      const a = 1.1 + (i * TAU) / Math.max(3, chi.length), r = raggio(v), c: P3 = [r * Math.cos(a), 0, r * Math.sin(a)], h = 0.1 + 0.36 * forza(v), t = !i && dbm !== undefined ? caldoPc(v) : caldo(v);
      q.seg(c, [c[0], h, c[2]], 26, 1.8, t, 1.5, (u) => 0.4 + 0.6 * u);
      q.p(c[0], h, c[2], 3, t, 4);
      S.scrivi([c[0], h + 0.08, c[2]], [nome, `${v} dBm`.replace('-', '−')], t, S.k);
    });
  },
  /** Ogni rete è un palazzo sulla sua parte di banda, alto quanto è forte: davanti quelle che si pestano i piedi con la tua. */
  canale(q, S, { banda, mia, altre, occupato }) {
    const X = (mhz: number) => mix(-0.93, 0.93, dove(banda, mhz));
    const blocco = (r: Rete, z: number, t: number, l: number, nome?: string) => {
      const a = X(r.da), b = Math.max(a + 0.05, X(r.a)), h = 0.08 + 0.42 * forza(r.dbm), dx = b > 0.35;
      q.scatola([(a + b) / 2, h / 2, z], [b - a, h, 0.15], 0.03, 0.62 * l, t, 1);
      q.velo([a, h, z - 0.075], [b - a, 0, 0], [0, 0, 0.15], 50, 0.75 * l, t, 1.1, Math.round(r.da));
      if (nome) S.scrivi([dx ? a - 0.05 : b + 0.05, 0.05, z], nome, t > 0 ? 0.62 : -0.5, S.k, dx ? 'right' : 'left');
    };
    q.seg([-0.95, 0, -0.95], [0.95, 0, -0.95], 90, 0.3, 0.2);
    altre.filter((r) => !r.sopra).slice(0, 10).forEach((r) => blocco(r, -0.92, 0.12, 0.35));
    const sopra = altre.filter((r) => r.sopra).sort((a, b) => b.dbm - a.dbm).slice(0, 5), turno = Math.floor(S.t * 1.6) % 7;
    sopra.forEach((r, i) => blocco(r, -0.68 + 0.165 * i, 0.68, turno === i ? 2 : 1, `${r.nome || 'nascosta'} ${r.dbm}`.replace(' -', ' −')));
    if (mia) blocco(mia, 0.14, -0.6, turno >= sopra.length ? 1.6 : 0.9, 'la tua rete');
    // La cascata scorre verso chi guarda: è accesa per la parte di tempo in cui il canale è occupato, se l'access point la dice.
    if (occupato === undefined || !mia) return;
    const a = X(mia.da), b = Math.max(a + 0.05, X(mia.a)), n = Math.max(6, Math.round((b - a) / 0.034)), v = S.t * 7;
    for (let j = 0; j < 34; j++) {
      if (hash(Math.floor(v) - j) * 100 > occupato) continue;
      for (let i = 0; i < n; i++) q.p(mix(a, b, (i + 0.5) / n), 0.012, 0.27 + ((j + giro(v)) * 0.7) / 34, 0.9 * (1 - (0.75 * j) / 34), occupato > 40 ? 0.72 : 0.15, 1.15);
    }
  },
  /** Più Mbit/s, più corsie: azzurre quelle che arrivano, bianche quelle che partono. */
  corsie(q, S, { giu, su }) {
    const quante = (v: number) => (v > 0 ? Math.round(cl(1.6 * Math.log2(1 + v / 5), 1, 9)) : 0), a = quante(giu), m = a + quante(su), C = (S.mem.corse ??= []);
    const z = (j: number) => lungo(j, Math.max(1, m), 0.82) + (j < a ? -0.05 : 0.05);
    for (let j = 0; j < m; j++) q.seg([-1, 0, z(j)], [1, 0, z(j)], 70, 0.15, 0.2, 0.9);
    if (m && (S.mem.nasce = (S.mem.nasce ?? 0) - S.dt) < 0) {
      S.mem.nasce = (0.9 / m) * (0.6 + 0.8 * S.d());
      C.push({ j: Math.floor(S.d() * m), k: 0 });
    }
    for (let i = C.length - 1; i >= 0; i--) {
      const c = C[i], arriva = c.j < a;
      c.k += S.dt * 0.95;
      if (c.k > 1.25 || c.j >= m) C.splice(i, 1);
      else q.cometa((k) => [arriva ? mix(-1, 1, k) : mix(1, -1, k), 0.03, z(c.j)], c.k, 18, 0.013, 2.5, arriva ? -0.8 : 0.4);
    }
    const n = (v: number) => (v < 10 ? String(Math.round(v * 10) / 10).replace('.', ',') : Math.round(v));
    if (a) S.scrivi([1, 0.12, z((a - 1) / 2)], `arriva ${n(giu)}`, -0.6, S.k, 'right');
    if (m > a) S.scrivi([1, 0.12, z(a + (m - a - 1) / 2)], `parte ${n(su)}`, 0.4, S.k, 'right');
  },
  /** Lo scudo: dove mancano le celle, quello che arriva da fuori passa. */
  scudo(q, S, { buchi }) {
    const R = 0.18, celle: [number, number, boolean][] = [];
    for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) {
      const x = R * 1.75 * (a + b / 2), z = R * 1.52 * b;
      if (Math.abs(x) < 0.87 && Math.abs(z) < 0.87) celle.push([x, z, hash(celle.length * 3.7 + 1) < buchi]);
    }
    const n = Math.floor(S.t * 1.7), e = giro(S.t * 1.7), bersaglio = Math.floor(hash(n) * celle.length);
    celle.forEach(([x, z, manca], i) => {
      const colpo = i === bersaglio && !manca && e > 0.5 ? 1 - (e - 0.5) * 2 : 0;
      q.via(Array.from({ length: 6 }, (_, j) => [x + R * 0.9 * Math.cos((j * TAU) / 6 + TAU / 12), 0.01 + 0.1 * colpo, z + R * 0.9 * Math.sin((j * TAU) / 6 + TAU / 12)]), 0.024, manca ? 0.07 : 0.46 + 0.26 * Math.sin(S.t * 1.2 + i) + 1.6 * colpo, manca ? 0.7 : -0.45, 1, true);
    });
    const [x, z, passa] = celle[bersaglio], y = passa ? mix(0.75, -0.35, e) : e < 0.5 ? mix(0.75, 0.02, e * 2) : mix(0.02, 0.35, e * 2 - 1);
    for (let j = 0; j < 14; j++) q.p(x, y + (passa || e < 0.5 ? 1 : -1) * j * 0.02, z, 2 * (1 - j / 14) ** 2 * (passa || e < 0.5 ? 1 : 2 - 2 * e), passa ? 1 : 0.3, 1.6);
  },

  // ---- Rete locale ----
  /** Ogni risposta è una corda: pronta vibra stretta e veloce, lenta è larga; se non è arrivata è rotta. */
  corde(q, S, { corde }) {
    const v = corde.slice(0, 12), n = Math.max(4, v.length);
    v.forEach(({ nome, ms }, i) => {
      const z = lungo(i, n, 0.86) + (n - v.length) / n * 0.86;
      for (const x of [-0.93, 0.93]) q.seg([x, 0, z], [x, 0.2, z], 10, 0.7, 0.2, 1.2);
      if (ms === null) {
        for (const e of [-1, 1]) q.curva((k) => [e * mix(0.93, 0.3, k), 0.2 - 0.2 * k * k, z], 34, 0.5, 1, 1.1);
        if (nome) S.scrivi([0.93, 0.26, z], `${nome}, nessuna risposta`, 0.95, S.k, 'right');
        return;
      }
      const e = giro(S.t * 0.32 + i * 0.21), a = (0.035 + 0.15 * cl(ms / 45)) * Math.exp(-3.2 * e), w = 62 / (1 + ms * 0.16), t = ms > 50 ? 1 : ms > 20 ? 0.68 : -0.5;
      for (let j = 0; j < 130; j++) {
        const u = j / 129;
        q.p(mix(-0.93, 0.93, u), 0.2 + a * Math.sin(Math.PI * u) * Math.sin(w * S.t), z, 0.55 + 1.3 * Math.exp(-3 * e) * Math.sin(Math.PI * u), t, 1.2);
      }
      if (nome) S.scrivi([0.93, 0.26, z], `${nome} ${ms < 1 ? 'meno di 1' : Math.round(ms)} ms`, t, S.k, 'right');
    });
  },
  /** Le quattro coppie del cavo: a 100 Mbit/s ne lavorano due, a 1000 tutte. */
  coppie(q, S, { piene }) {
    for (let c = 0; c < 4; c++) {
      const viva = c < piene, z = -0.66 + c * 0.44, filo = (f: number) => (k: number) => [mix(-0.96, 0.96, k), 0.13 + 0.07 * Math.sin(mix(-0.96, 0.96, k) * 13 + f), z + 0.07 * Math.cos(mix(-0.96, 0.96, k) * 13 + f)];
      for (const f of [0, Math.PI]) {
        q.curva(filo(f), 230, viva ? 0.45 : 0.12, viva ? -0.3 : 0.6, 1.15);
        if (viva) q.cometa(filo(f), giro(S.t * 0.55 + c * 0.13) * 1.12, 22, 0.007, 2.4, -0.7);
      }
      S.scrivi([-0.96, 0.27, z], viva ? 'lavora' : 'ferma', viva ? -0.4 : 0.7, S.k);
    }
  },
  /** Lo switch a cui è attaccato il PC, con la porta accesa. */
  interruttore(q, S, { nome, porta, vlan }) {
    metti(q, 'switch', 1500, 0, -0.1, 0.62, 0.85, 0.2);
    for (let i = 0; i < 8; i++) {
      const x = -0.44 + i * 0.125, mia = i === 3;
      q.p(x, 0.17, 0.2, mia ? 1.2 + onda(S.t * 6) : 0.25, mia ? -0.6 : 0.2, 3);
      if (!mia) continue;
      const via = (u: number) => [mix(x, x * 2.1, u), 0.12 * (1 - u) ** 2 + 0.01, mix(0.24, 0.98, u)];
      q.curva(via, 60, 0.4, 0.1);
      q.cometa(via, giro(S.t * 0.6) * 1.3, 12, 0.03, 2, -0.6);
      q.cometa((u) => via(1 - u), giro(S.t * 0.43 + 0.5) * 1.3, 12, 0.03, 2, 0.4);
    }
    if (nome) S.scrivi([0, 0.5, -0.1], nome, 0.2, S.k);
    if (porta || vlan) S.scrivi([-0.14, 0.1, 0.98], [porta ? `porta ${porta}` : 'questa porta', ...(vlan ? [`VLAN ${vlan}`] : [])], -0.5, S.k);
  },
  /** La casa di notte: il router al centro, un'orbita per apparecchio. Tratteggiata se l'apparecchio non risponde. */
  orbite(q, S, { centro, altri }) {
    const v = altri.slice(0, 26), g = S.t * 0.06;
    q.astro(0, 0.03, 0, 1.3, 0.3, 0.16);
    let nomi = 0;
    v.forEach(({ nome, spento }, i) => {
      const r = mix(0.2, 0.94, (i + 0.5) / v.length), a0 = hash(i * 3) * TAU + g * (1.4 - r), n = Math.round(r * TAU * 26), x = r * Math.cos(a0), z = r * Math.sin(a0);
      for (let j = 0; j < n; j++) {
        const a = a0 - (j / n) * TAU;
        if (!spento || j % 4 < 2) q.p(r * Math.cos(a), 0.02, r * Math.sin(a), spento ? 0.25 : 0.75 * (1 - j / n) ** 1.3 + 0.1, spento ? 0.5 : mix(-0.4, 0.3, hash(i)), 1.2);
      }
      q.p(x, 0.02, z, spento ? 0.8 : 2.2, spento ? 0.6 : 0.3, 3);
      if (nome && nomi < 7) {
        nomi++;
        S.scrivi([x, 0.09, z], nome, spento ? 0.6 : -0.2, S.k);
      }
    });
    S.scrivi([0, 0.14, 0], centro, 0.3, S.k);
  },

  // ---- Internet ----
  /** Le richieste vanno e tornano: più veloci se il sito è vicino. Quelle perse si fermano a metà. */
  sito(q, S, { ms, persi }) {
    const v = cl(26 / (20 + ms), 0.12, 0.9);
    for (let i = 0; i < 4; i++) {
      const k = giro(S.t * v * 0.7 + i / 4);
      q.cerchio([0, 0.01, 0], 0.12 + 0.84 * k, Math.round(60 + 170 * k), 1.5 * (1 - k) ** 1.3, -0.5, 1.2);
    }
    for (let i = 0; i < 9; i++) {
      const g = (i / 9) * TAU + 0.3, x = S.t * v + hash(i), k = giro(x), persa = hash(Math.floor(x) * 9 + i + 40) * 100 < persi, torna = k > 0.5;
      const via = (w: number) => [0.92 * w * Math.cos(g), 0.02 + 0.3 * Math.sin(Math.PI * w), 0.92 * w * Math.sin(g)];
      q.curva(via, 40, 0.16, 0.1);
      if (persa) q.palla(via(cl(2 * k, 0, 0.6)), 0.02 + 0.06 * cl(k * 4 - 1.2), 26, 1.6 * cl(2 - 2.6 * k), 1, 1.3);
      else if (torna) q.cometa((w) => via(1 - w), 2 * k - 1, 16, 0.018, 2.4, 0.35);
      else q.cometa(via, 2 * k, 16, 0.018, 2.4, -0.7);
      q.p(0.92 * Math.cos(g), 0.02, 0.92 * Math.sin(g), 1.2, 0.2, 2.6);
    }
  },
  /** Una colonna per passaggio, alta quanto il suo tempo; chi non risponde è una nuvoletta. */
  salti(q, S, { ms }) {
    const M = ms.slice(0, 24), n = M.length, alto = Math.max(20, ...M.map((v) => v ?? 0)), w = Math.min(0.13, 1.4 / Math.max(1, n) / 1.4);
    const P = M.map((v, i): P3 => [lungo(i, n, 0.92), v === null ? 0.2 : 0.05 + (0.42 * v) / alto, mix(0.55, -0.55, n > 1 ? i / (n - 1) : 0.5)]);
    P.forEach(([x, h, z], i) => {
      const v = M[i];
      if (v === null) {
        for (let j = 0; j < 24; j++) q.p(x + w * 0.5 * (hash(j) - 0.5), 0.25 * hash(j + 3), z + w * 0.5 * (hash(j + 9) - 0.5), 0.3, 0.2, 1);
        return;
      }
      q.scatola([x, h / 2, z], [w, h, w], 0.028, 0.7, -0.35);
      q.velo([x - w / 2, h, z - w / 2], [w, 0, 0], [0, 0, w], 22, 1.2, -0.5, 1.2, i + 2);
      if (n < 10 || i === n - 1 || i === 0) S.scrivi([x, h + 0.06, z], `${v < 1 ? '1' : Math.round(v)} ms`, -0.4, S.k);
    });
    if (n < 2) return;
    const via = (u: number) => {
      const j = Math.min(n - 2, Math.floor(u * (n - 1))), f = u * (n - 1) - j, a = P[j], b = P[j + 1];
      return [mix(a[0], b[0], f), mix(a[1], b[1], f) + 0.03 + 0.12 * Math.sin(Math.PI * f), mix(a[2], b[2], f)];
    };
    q.curva(via, 190, 0.22, 0.2);
    q.cometa(via, giro(S.t * 0.28) * 1.15, 26, 0.008, 3, 0.35);
  },
  /** Le domande «dov'è questo sito?» partono dal PC: tornano presto dai server pronti, tardi dagli altri. Il primo è quello in uso. */
  domande(q, S, { server }) {
    const v = server.slice(0, 5), A: P3 = [0.86, 0.06, 0.3];
    v.forEach(({ nome, ms }, i) => {
      const B: P3 = [-0.55 - 0.12 * (i % 2), 0.24, lungo(i, Math.max(2, v.length), 0.85) - 0.1], vel = cl(9 / (8 + ms), 0.03, 0.55), t = ms > 250 ? 1 : ms > 100 ? 0.68 : -0.6, usato = i === 0;
      const via = (w: number) => [mix(A[0], B[0], w), mix(A[1], B[1], w) + 0.2 * Math.sin(Math.PI * w), mix(A[2], B[2], w)];
      metti(q, 'dns', 420, B[0] - 0.1, B[2], 0.17, usato ? 1 : 0.5, 0.15);
      q.curva(via, 70, usato ? 0.4 : 0.14, 0.2);
      for (let j = 0; j < 3; j++) {
        const k = giro(S.t * vel + j / 3);
        if (k < 0.5) q.cometa(via, 2 * k, 14, 0.015, usato ? 2.6 : 1.4, t);
        else q.cometa((w) => via(1 - w), 2 * k - 1, 14, 0.015, usato ? 2.6 : 1.4, t);
      }
      S.scrivi([B[0] - 0.1, 0.5, B[2]], [nome, `${Math.round(ms)} ms`], t, S.k);
    });
    if (v.length) S.scrivi([A[0], 0.16, A[2]], 'questo PC', 0.3, S.k, 'right');
  },

  // ---- Router e sicurezza ----
  /** Un arco per porta: quelle chiuse fermano chi prova a entrare. */
  porte(q, S, { porte }) {
    const v = porte.slice(0, 10), a = Math.min(0.1, 0.62 / Math.max(1, v.length));
    v.forEach(({ n, aperta, male }, i) => {
      const x = lungo(i, v.length, 0.92), t = male ? 1 : aperta ? 0.35 : -0.5, h = 0.4, k = giro(S.t * 0.5 + hash(i));
      q.via([[x - a, 0, 0], [x - a, h, 0], [x + a, h, 0], [x + a, 0, 0]], 0.02, male ? 1.6 : 0.8, t, 1.2);
      if (!aperta) for (let b = 0; b < 5; b++) for (let c = 0; c < 12; c++) q.p(x + a * (b / 2.5 - 0.8), 0.02 + c * 0.032, 0, 0.42, -0.5, 1.15);
      if (aperta) q.cometa((u) => [x, 0.14, mix(male ? -0.95 : 0.95, male ? 0.95 : -0.95, u)], k * 1.1, 12, 0.01, 1.8, t);
      else if (k < 0.6) q.cometa((u) => [x, 0.14, mix(-0.95, -0.04, u)], k / 0.6, 12, 0.02, 1.8, 0.2);
      else q.cometa((u) => [x, 0.14 + 0.08 * u, mix(-0.04, -0.5, u)], (k - 0.6) / 0.4, 12, 0.04, 1.8 * (1 - (k - 0.6) / 0.4), 0.2);
      S.scrivi([x, h + 0.06, 0], String(n), t, S.k, 'center');
    });
  },
  /** Le difese una dietro l'altra: quello che arriva si ferma alla prima che sta in piedi. */
  muro(q, S, { barriere }) {
    const v = barriere.slice(0, 5), X = v.map((_, i) => (v.length > 1 ? mix(-0.45, 0.5, i / (v.length - 1)) : 0)), prima = v.findIndex((b) => b.su), fine = prima < 0 ? 0.92 : X[prima] - 0.03;
    v.forEach(({ nome, su }, i) => {
      const t = su ? -0.4 : su === null ? 0.2 : 0.95;
      for (let r = 0; r < 8; r++) for (let j = 0; j < 36; j++) {
        const fuga = (j + (r % 2 ? 0 : 3)) % 6 === 0;
        if (su === null && j % 3) continue;
        q.p(X[i], 0.03 + r * 0.058, -0.72 + j * 0.0411, su ? (fuga ? 0.15 : 0.75) : r < 2 ? 0.6 : 0.12, t, 1.15);
      }
      S.scrivi([X[i], 0.56, -0.72], [nome, su ? 'su' : su === null ? 'non si sa' : 'giù'], t, S.k, 'center');
    });
    for (let i = 0; i < 9; i++) {
      const k = giro(S.t * 0.4 + hash(i)), y = 0.1 + 0.3 * hash(i + 6), z = (hash(i + 4) - 0.5) * 1.2, passa = prima < 0;
      if (passa || k < 0.6) q.cometa((u) => [mix(-0.95, fine, u), y, z], passa ? k * 1.1 : k / 0.6, 14, 0.017, 1.8, passa ? 1 : 0.3);
      else q.cometa((u) => [mix(fine, fine - 0.4, u), y - 0.05 * u, z], (k - 0.6) / 0.4, 14, 0.04, 1.8 * (1 - (k - 0.6) / 0.4), 0.3);
    }
  },
  /** Gli anelli della combinazione: allineati quelli a posto, gli altri girano a vuoto. */
  combinazione(q, S, { anelli }) {
    const v = anelli.slice(0, 7);
    v.forEach(({ nome, ok }, j) => {
      const r = mix(0.28, 0.9, v.length > 1 ? j / (v.length - 1) : 0.5), y = 0.03 + j * 0.02, n = 14 + j * 6, a = ok ? 0 : (j % 2 ? 0.7 : -0.5) * S.t + j, t = ok ? -0.5 : ok === null ? 0.3 : 0.75;
      q.cerchio([0, y, 0], r, Math.round(r * 230), ok === null ? 0.2 : 0.5, t, 1.1);
      for (let i = 0; i < n; i++) {
        const g = 1.2 + (i / n) * TAU + a, da = r - 0.045, fino = i ? r : r + 0.05;
        q.seg([da * Math.cos(g), y, da * Math.sin(g)], [fino * Math.cos(g), y, fino * Math.sin(g)], i ? 3 : 12, i ? 0.35 : 2, i ? 0.1 : t, i ? 1 : 1.7);
      }
      S.scrivi([r * Math.cos(1.2 + a), y + 0.07, r * Math.sin(1.2 + a)], nome, t, S.k);
    });
  },

  // ---- Infrastruttura ----
  /** L'armadio: un'unità per apparato letto, con una luce per porta. */
  unita(q, S, { apparati }) {
    const v = apparati.slice(0, 4), h = Math.min(0.3, 0.8 / Math.max(1, v.length));
    v.forEach(({ nome, porte, vlan }, r) => {
      const y = 0.03 + (v.length - r - 0.5) * h, n = Math.min(porte, 48), Z = 0.4, X = (i: number) => -0.8 + (1.6 * ((i >> 1) + 0.5)) / Math.max(1, Math.ceil(n / 2));
      q.scatola([0, y, 0], [1.8, h * 0.86, 0.8], 0.036, 0.6, 0.2);
      for (let i = 0; i < n; i++) q.p(X(i), y + (i % 2 ? -0.18 : 0.18) * h, Z, 1.2 * (onda(S.t * 5 + i * 9 + r * 31) > 0.42 ? 1 : 0.25), -0.6, 2.4);
      S.scrivi([-0.9, y + h * 0.3, Z], [nome, vlan ? `${vlan} VLAN` : ''].filter(Boolean), 0.2, S.k);
    });
  },
  /** Le reti da tenere separate: un recinto per ognuna. Se è aperto, dal PC ci si arriva. */
  recinti(q, S, { reti }) {
    const v = reti.slice(0, 8);
    q.astro(0, 0.05, 0, 1, 0.3, 0.12);
    if (v.length) S.scrivi([0, 0.16, 0], 'questo PC', 0.3, S.k, 'center');
    v.forEach(({ nome, aperta }, i) => {
      const g = 0.5 + (i * TAU) / Math.max(3, v.length), c = [0.7 * Math.cos(g), 0, 0.7 * Math.sin(g)], t = aperta ? 1 : aperta === null ? 0.3 : -0.5, R = 0.22;
      for (let j = 0; j < 40; j++) {
        const a = g + Math.PI + (j / 40) * TAU, varco = aperta !== false && (j < 4 || j > 36);
        if (!varco) q.seg([c[0] + R * Math.cos(a), 0, c[2] + R * Math.sin(a)], [c[0] + R * Math.cos(a), 0.16, c[2] + R * Math.sin(a)], 6, 0.75, t, 1.1);
      }
      const k = giro(S.t * 0.4 + hash(i)), via = (u: number) => [u * c[0], 0.05, u * c[2]], muro = 1 - R / 0.7;
      if (aperta) q.cometa(via, k * 1.15, 14, 0.02, 2, 1);
      else if (k < 0.6) q.cometa((u) => via(u * muro), k / 0.6, 14, 0.025, 1.6, 0.2);
      else q.cometa((u) => via(muro * (1 - 0.5 * u)), (k - 0.6) / 0.4, 14, 0.04, 1.6 * (1 - (k - 0.6) / 0.4), 0.2);
      S.scrivi([c[0], 0.26, c[2]], [nome, aperta ? 'ci si arriva' : aperta === null ? 'non verificata' : 'chiusa'], t, S.k, 'center');
    });
  },
  /** Una candela per servizio: più è corta, meno tempo resta. */
  candele(q, S, { voci }) {
    const v = voci.slice(0, 9);
    v.forEach(({ nome, testo, alta, male }, i) => {
      const x = lungo(i, v.length, 0.86), z = i % 2 ? 0.25 : -0.2, h = 0.05 + 0.45 * cl(alta), t = male > 0.8 ? 1 : male > 0.3 ? 0.68 : -0.4, f = 1 + 0.3 * Math.sin(S.t * 7 + i * 5);
      for (let j = 0; j < 10; j++) q.seg([x + 0.05 * Math.cos((j / 10) * TAU), 0, z + 0.05 * Math.sin((j / 10) * TAU)], [x + 0.05 * Math.cos((j / 10) * TAU), h, z + 0.05 * Math.sin((j / 10) * TAU)], Math.ceil(h * 40), 0.55, t, 1.05);
      if (alta > 0) q.seg([x, h, z], [x + 0.01 * Math.sin(S.t * 5 + i), h + 0.09 * f, z], 14, 2.2, 0.62, 2.4, (k) => 1 - k);
      S.scrivi([x, h + 0.17, z], [nome, testo], t, S.k, 'center');
    });
  },
  /** Un gradino per area, pieno fin dove ci si è arrivati. */
  gradini(q, S, { aree }) {
    const n = Math.max(1, Math.min(9, aree.length)), w = 1.7 / n;
    aree.slice(0, 9).forEach(({ nome, parte }, i) => {
      const x = lungo(i, n, 0.85), h = 0.12 + (0.42 * (i + 1)) / n, t = parte === null ? 0.2 : parte < 0.5 ? 0.95 : parte < 0.8 ? 0.68 : -0.4;
      q.scatola([x, h / 2, 0], [w * 0.92, h, 0.9], 0.04, 0.45, t);
      q.velo([x - w * 0.46, h, -0.45], [w * 0.92, 0, 0], [0, 0, 0.9 * (parte ?? 0)], Math.round(170 * (parte ?? 0)), 1.1, t, 1.2, i + 3);
      S.scrivi([x, h + 0.08 + (i % 2 ? 0.09 : 0), -0.45], nome, t, S.k, 'center');
    });
  },

  // ---- Piano d'azione ----
  /** Attorno al guasto quello che si tira dietro: sistemato lui, si sistemano gli altri. */
  catena(q, S, { seguito }) {
    const v = seguito.slice(0, 7);
    v.forEach((nome, i) => {
      const a = -0.6 + (i * TAU) / Math.max(3, v.length) + 0.12 * Math.sin(S.t * 0.4 + i), r = 0.66 + 0.25 * (1 - S.m), c: P3 = [r * Math.cos(a), 0.08 + 0.55 * (1 - S.m) + 0.02 * Math.sin(S.t * 1.4 + i), r * Math.sin(a)];
      q.palla(c, 0.075, 90, 1.1 * S.m + 0.1, S.m > 0.5 ? 0.72 : -0.5, 1.15, S.t);
      if (S.m > 0.05) q.seg([0.12 * Math.cos(a), 0.1, 0.12 * Math.sin(a)], c, 40, 0.7 * S.m, 0.85, 1.05, (k) => 0.35 + 0.65 * Math.max(0, Math.sin(k * 14 - S.t * 6)));
      S.scrivi([c[0], c[1] + 0.12, c[2]], nome, S.m > 0.5 ? 0.7 : -0.4, S.k, 'center');
    });
  },

  // ---- Monitor ----
  /** La misura di adesso dentro la nebbia di come va di solito; una colonna rossa dove non è arrivata risposta. */
  andamento(q, _S, { valori, base, vario }) {
    const N = 96, v = valori.slice(-N), tetto = Math.max(20, ...v.map((x) => x ?? 0), (base ?? 0) * 2.1), H = (x: number) => 0.04 + 0.46 * cl(x / tetto);
    if (base !== undefined) {
      const d = dadi(5), largo = Math.max(vario ?? 0, base * 0.04) * 3;
      for (let i = 0; i < 620; i++) {
        const g = (d() + d() + d() - 1.5) / 1.5;
        q.p(d() * 2 - 1, H(Math.max(0, base + g * largo)), 0.1 + 0.45 * (d() - 0.5), 0.22 * (1 - Math.abs(g)), -0.35, 1.3);
      }
    }
    let p: P3 | null = null;
    v.forEach((x, i) => {
      const qx = mix(-0.96, 0.96, (N - v.length + i) / (N - 1));
      if (x === null) {
        q.seg([qx, 0, 0.1], [qx, 0.42, 0.1], 12, 0.5, 1, 1.1);
        p = null;
        return;
      }
      const c: P3 = [qx, H(x), 0.1], fuori = base !== undefined && Math.abs(x - base) > Math.max(vario ?? 0, base * 0.04) * 4;
      if (p) q.seg(p, c, 3, 1.1, fuori ? 0.68 : 0.1, 1.2);
      else q.p(...c, 1.1, 0.1, 1.2);
      if (fuori) q.seg([qx, 0, 0.1], c, 8, 0.4, 0.68, 1);
      p = c;
    });
    if (p) q.astro(...(p as P3), 0.8, 0.3, 0.08);
  },

  // ---- Guida ----
  /** La stessa cosa detta in righe sempre più grandi e più poche. */
  righe(q, S, { livello }) {
    const d = dadi(livello + 3), righe = [7, 5, 4, 2][livello], alto = [0.05, 0.07, 0.09, 0.14][livello];
    for (let r = 0; r < righe; r++) {
      const z = lungo(r, righe, 0.72), adesso = Math.floor(S.t * 1.1 + livello) % righe === r;
      for (let x = -0.86; x < 0.7; ) {
        const l = Math.min(0.86 - x, 0.09 + d() * [0.16, 0.22, 0.28, 0.42][livello]), n = Math.max(3, Math.round(l / 0.024)), strati = 2 + Math.max(0, livello - 1);
        for (let i = 0; i < n; i++) for (let j = 0; j < strati; j++) q.p(x + (i * l) / n, 0.02 + (j * alto) / 3, z, (adesso ? 1.5 : 0.6) * (0.6 + 0.4 * hash(i * 7 + j + r)), livello < 2 ? -0.4 : 0.3, 1.15);
        x += l + 0.06;
      }
    }
  },

  // ---- Inventario ----
  /** Le stanze del foglio, con una colonna di luce per PC. */
  piano(q, S, { stanze, qui }) {
    const v = stanze.slice(0, 16), perLato = Math.max(1, Math.ceil(v.length / 2)), a = 1.86 / perLato;
    for (const z of [0.12, -0.12]) q.via([[-0.93, 0.01, z], [0.93, 0.01, z]], 0.028, 0.35, 0.2);
    v.forEach(({ nome, pc }, k) => {
      const x = -0.93 + ((k % perLato) + 0.5) * a, z = k < perLato ? -0.525 : 0.525, w = a / 2 - 0.02, b = 0.38, mia = k === qui;
      for (const h of [0, 0.07, 0.14]) q.via([[x - w, h, z - b], [x + w, h, z - b], [x + w, h, z + b], [x - w, h, z + b]], 0.05, (mia ? 0.9 : 0.42) * (h === 0.14 ? 1.5 : 0.7), -0.25, 1, true);
      for (let i = 0; i < Math.min(pc, 8); i++) {
        const px = x + (hash(k * 31 + i) - 0.5) * w * 1.5, pz = z + (hash(k * 17 + i * 5 + 3) - 0.5) * b * 1.5;
        q.seg([px, 0, pz], [px, 0.34, pz], 16, 1.7, mia ? 0.35 : -0.5, 1.4, (u) => (1 - u) ** 1.2);
        q.p(px, 0.02, pz, 2.2, mia ? 0.4 : -0.3, 3.6);
      }
      if (mia) q.cerchio([x, 0.01, z], 0.05 + 0.25 * giro(S.t * 0.7), 40, 1.4 * (1 - giro(S.t * 0.7)), 0.35, 1.2);
      if (v.length < 11 || mia) S.scrivi([x, 0.42, z], [nome || 'senza stanza', `${pc} PC`], mia ? 0.4 : -0.2, S.k, 'center');
    });
  },

  // ---- Trasferimento ----
  /** Lettura, copia, controllo, ritorno: i cubi sono i file, e quelli accesi sono la parte già fatta. */
  convoglio(q, S, { fase, parte, corre, male = 0 }) {
    const t = corre ? S.t : 0, cubo = (x: number, y: number, z: number, a: number, l: number, c: number) => q.scatola([x, y, z], [a, a, a], a / 5, l, c, 1);
    if (fase === 0 || fase === 3)
      for (let i = 0; i < 28; i++) {
        const x = -0.8 + (i % 7) * 0.265, z = -0.72 + Math.floor(i / 7) * 0.48, fatto = i < parte * 28, sale = fase === 3 && !fatto ? 0.3 : 0;
        cubo(x, 0.09 + sale, z, 0.15, fatto ? 0.95 : 0.22 + (corre && Math.floor(parte * 28) === i ? 1 : 0), fatto ? -0.6 : 0.2);
      }
    if (fase === 0 && corre) for (let j = 0; j < 36; j++) for (let h = 0; h < 5; h++) q.p(Math.sin(t * 0.9), 0.03 + h * 0.07, -0.92 + j * 0.052, 0.5, -0.6, 1.1);
    if (fase === 1) {
      q.scatola([0, 0.2, 0], [1.5, 0.38, 0.72], 0.032, 0.8, 0.2);
      q.scatola([0.86, 0.2, 0], [0.2, 0.22, 0.4], 0.032, 0.8, 0.2);
      for (let i = 0; i < 40; i++) cubo(-0.63 + (i % 10) * 0.14, i < 20 ? 0.1 : 0.27, i % 20 < 10 ? -0.16 : 0.16, 0.11, i < parte * 40 ? 0.85 : 0.1, -0.45);
    }
    if (fase === 2) {
      q.via([[0.02, 0, -0.42], [0.02, 0.44, -0.42], [0.02, 0.44, 0.42], [0.02, 0, 0.42]], 0.02, 1.4, -0.6, 1.4);
      for (let i = 0; i < 30; i++) for (let j = 0; j < 14; j++) q.p(0.02, 0.03 + j * 0.029, -0.4 + i * 0.0275, 0.14 + 0.2 * onda(t * 5 + i * 3 + j * 7), -0.6, 1);
      for (let i = 0; i < 9; i++) {
        const k = giro(t * 0.14 + i / 9), rotto = i < Math.min(3, male) && k > 0.52, x = mix(-1, 1, k), via = rotto ? (k - 0.52) / 0.48 : 0;
        cubo(x - via * 0.3 * k, 0.12, via * 0.85, 0.15, (rotto ? 1.5 : 0.75) * Math.min(1, k * 9, (1 - k) * 9), rotto ? 0.95 : k > 0.5 ? -0.6 : 0.2);
      }
    }
  },
};

export function disegna(q: Nuvola, S: Stato, d: Disegno): void {
  (FA[d.tipo] as (q: Nuvola, S: Stato, d: Disegno) => void)(q, S, d);
}
