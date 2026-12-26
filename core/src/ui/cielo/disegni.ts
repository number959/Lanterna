import type { Band } from '../../engine';
import { rssiSeverity } from '../../engine/survey';
import { QUI } from '../telefono';
import { antenna } from './antenna';
import { cl, dadi, giro, hash, mix, mix3, onda, TAU, type P3 } from './lib';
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

/** `chi` ha misurato, se non è il dispositivo su cui si guarda il disegno: un rapporto del PC aperto sul telefono, o il contrario. */
export type Disegno = { chi?: 'PC' | 'telefono' } & (
  | { tipo: 'scie'; programmi: number; lente: number; secondi?: number }
  | { tipo: 'cristallo'; usata: number }
  | { tipo: 'disco'; libero: number }
  /** x = giorni dall'inizio della spirale, con l'ora nella parte decimale. */
  | { tipo: 'giorni'; giorni: number; adesso: number; fatti: { x: number; nome?: string }[] }
  /** In diretta anche: l'ora della lettura, i dBm dei secondi prima (dal più vicino), un access point della stessa rete che arriva più forte. */
  | { tipo: 'segnale'; dbm?: number; stanze: { nome: string; dbm: number }[]; quando?: number; scia?: (number | undefined)[]; altro?: number }
  | { tipo: 'canale'; banda: Band; mia?: Rete; altre: Rete[]; occupato?: number }
  /** Megabit al secondo nei due versi; quante risposte del router su cento si perdono. */
  | { tipo: 'corsie'; giu: number; su: number; persi?: number }
  | { tipo: 'scudo'; buchi: number }
  | { tipo: 'corde'; corde: { nome: string; ms: number | null }[] }
  | { tipo: 'coppie'; piene: number }
  | { tipo: 'interruttore'; nome?: string; porta?: string; vlan?: number }
  | { tipo: 'orbite'; centro: string; altri: { nome?: string; spento: boolean }[] }
  | { tipo: 'sito'; ms: number; persi: number }
  | { tipo: 'salti'; ms: (number | null)[] }
  | { tipo: 'domande'; server: { nome: string; ms: number; usato?: boolean }[] }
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
  /** scorre: quanta strada ha già fatto la linea verso il prossimo valore, da 0 a 1. */
  | { tipo: 'andamento'; valori: (number | null)[]; base?: number; vario?: number; scorre?: number }
  | { tipo: 'strada'; /** Un articolo per volta: vero se è già letto. */ passi: boolean[]; /** Il titolo del prossimo. */ prossimo?: string }
  | { tipo: 'righe' }
  | { tipo: 'piano'; stanze: { nome: string; pc: number }[]; qui?: number }
  | { tipo: 'convoglio'; fase: 0 | 1 | 2 | 3; parte: number; corre: boolean; male?: number }
);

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
  mem: { corse?: Corsa[]; nasce?: number; quando?: number; scorre?: number; dbm?: number };
  scrivi: (p: P3, testo: string | string[], t: number, a: number, al?: Verso) => void;
}
interface Corsa {
  j: number;
  k: number;
  persa?: boolean;
}

const CALDO = { ok: -0.45, info: 0.3, warn: 0.68, crit: 1, unknown: 0.2 };
const caldo = (dbm: number) => CALDO[rssiSeverity(dbm)];
/** Il collegamento del PC ha le soglie di `wifi.rssi`, più strette di quelle delle stanze. */
const caldoPc = (dbm: number) => (dbm >= -67 ? -0.45 : dbm >= -75 ? 0.68 : 1);
export const forza = (dbm: number) => cl((dbm + 92) / 42);
/** Quante corsie, o quante perle, per questi Mbit/s. */
export const quante = (v: number) => (v > 0 ? Math.round(cl(1.6 * Math.log2(1 + v / 5), 1, 9)) : 0);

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

/** Quanti secondi di prima si vedono in diretta. */
export const SCIA = 40;

// ---- Di che cosa sono fatti: polvere, stelle piccole, aurore. Niente spigoli e niente griglie. ----

const CASI = Float32Array.from({ length: 8192 }, dadi(77));
/** Il caso numero i, sempre lo stesso: così la polvere resta al suo posto da un fotogramma all'altro. */
export const caso = (i: number) => CASI[i & 8191];

/** Un granello: tanti deboli e pochi forti, come le stelle vere. r è il suo caso, da 0 a 1. */
export const grano = (q: Nuvola, x: number, y: number, z: number, l: number, t: number, r: number) => {
  const k = r * r * r * r;
  q.p(x, y, z, l * (0.2 + 1.5 * k * r), t, 0.95 + 0.75 * k);
};
/** Una stella piccola, con le quattro punte del marchio. */
export const lume = (q: Nuvola, [x, y, z]: readonly number[], l: number, t: number, g = 0.07) => {
  q.p(x, y, z, 2.2 * l, t, 3.4);
  for (let i = 1; i < 6; i++) {
    const r = (g * i) / 6, w = 1.5 * l * (1 - i / 6) ** 2;
    for (const e of [-r, r]) {
      q.p(x + e, y, z, w, t, 1.3);
      q.p(x, y + 1.25 * e, z, w, t, 1.3);
    }
  }
};
/** La luce attorno a una stella: più fitta vicino al centro. */
export const corona = (q: Nuvola, [x, y, z]: readonly number[], r: number, n: number, l: number, t: number, seme = 1, alto = 0.5) => {
  const d = dadi(seme);
  for (let i = 0; i < n; i++) {
    const g = d() * TAU, k = d() ** 1.4, a = 1 - k;
    grano(q, x + r * k * Math.cos(g), y + r * alto * a * (d() - 0.5), z + r * k * Math.sin(g), 1.8 * l * a, t, d());
  }
};
/** Un corpo di polvere, appoggiato in (x, y, z) e grande (a, h, b): più fitto e più acceso in cima. */
export const massa = (q: Nuvola, [x, y, z]: readonly number[], [a, h, b]: readonly number[], n: number, l: number, t: number, seme = 1) => {
  const d = dadi(seme);
  for (let i = 0; i < n; i++) {
    const k = 1 - d() ** 2;
    grano(q, x + a * (d() - 0.5), y + h * k, z + b * (d() - 0.5), l * (0.3 + k), t, d());
  }
};
/** Aurora: da un filo di luce tra a e b salgono (scendono, con h negativo) raggi di polvere che si muovono piano. */
export const aurora = (q: Nuvola, a: readonly number[], b: readonly number[], h: number, n: number, l: number, t: number, T: number, seme = 1, largo = 0.02) => {
  const d = dadi(seme), L = Math.hypot(a[0] - b[0], a[2] - b[2]) || 1, nx = (largo * (b[2] - a[2])) / L, nz = (largo * (a[0] - b[0])) / L;
  for (let i = 0; i < n; i++) {
    const u = d(), v = d() ** 1.7, e = d() + d() - 1;
    grano(q, mix(a[0], b[0], u) + nx * e, mix(a[1], b[1], u) + h * v, mix(a[2], b[2], u) + nz * e, 1.9 * l * (1 - v) * (0.2 + 1.4 * onda(u * 24 + T * 0.6 + seme * 9) ** 2), t, d());
  }
  q.seg(a, b, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 0.04), 0.7 * l, t, 1.1);
};
/** Un filo di polvere lungo una strada. */
export const filo = (q: Nuvola, via: (k: number) => readonly number[], n: number, l: number, t: number, seme = 1, largo = 0.02) => {
  for (let i = 0; i < n; i++) {
    const s = seme * 613 + i * 3, c = via((i + caso(s)) / n);
    grano(q, c[0] + largo * (caso(s + 1) - 0.5), c[1] + largo * (caso(s + 2) - 0.5), c[2] + largo * (caso(s + 40) - 0.5), l, t, caso(s + 71));
  }
};
/** L'ansa del fiume di stelle: di quanto si sposta a x. */
export const ansa = (x: number) => 0.09 * Math.sin(2.4 * x + 0.5);
/** Un fiume di stelle: una corsia per ogni z, azzurra se arriva e bianca se parte. */
export const fiume = (q: Nuvola, corsie: readonly { z: number; arriva: boolean }[], T: number, largo: number) => {
  const n = Math.min(560, 2900 / corsie.length);
  corsie.forEach(({ z, arriva }, j) => {
    for (let i = 0; i < n; i++) {
      const s = j * 509 + i * 3, k = giro(caso(s) + T * (0.05 + 0.09 * caso(s + 1))), x = mix(-1, 1, arriva ? k : 1 - k);
      grano(q, x, 0.03 + 0.05 * caso(s + 2), z + ansa(x) + largo * (caso(s + 7) + caso(s + 11) - 1), 1.1 * Math.min(1, 5 * k, 5 - 5 * k), arriva ? -0.65 : 0.35, caso(s + 5));
    }
  });
};
export const tra = (a: readonly number[], b: readonly number[]) => (k: number): P3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

// Lo scudo: diciannove stelle su una cupola, unite alle vicine, e la polvere che tengono insieme.
const alto = (x: number, z: number) => Math.sqrt(1.1 - x * x - z * z) - 0.52;
const NODI: P3[] = [];
for (let a = -2; a < 3; a++) for (let b = -2; b < 3; b++) if (Math.abs(a + b) < 3) NODI.push([0.4 * (a + b / 2), alto(0.4 * (a + b / 2), 0.346 * b), 0.346 * b]);
const FILI = NODI.flatMap((a, i) => NODI.flatMap((b, j) => (j > i && Math.hypot(a[0] - b[0], a[2] - b[2]) < 0.45 ? [[i, j]] : [])));
const CUPOLA = Array.from({ length: 1700 }, (_, i): [number, number, number, number] => {
  const r = 0.93 * Math.sqrt(caso(i)), g = TAU * caso(i + 3000), x = r * Math.cos(g), z = r * Math.sin(g), lontano = NODI.map((n) => Math.hypot(n[0] - x, n[2] - z));
  return [x, alto(x, z), z, lontano.indexOf(Math.min(...lontano))];
});

/** Un titolo lungo va a capo, in n righe lunghe più o meno uguali. */
const aCapo = (t: string, n: number): string[] => {
  const a = n > 1 ? t.indexOf(' ', t.length / n - 4) : -1;
  return a < 0 ? [t] : [t.slice(0, a), ...aCapo(t.slice(a + 1), n - 1)];
};

type Fa<K extends Disegno['tipo']> = (q: Nuvola, S: Stato, d: Extract<Disegno, { tipo: K }>) => void;
const FA: { [K in Disegno['tipo']]: Fa<K> } = {
  // ---- Computer ----
  /** Ogni scia è un programma che parte da solo; l'aurora è il momento in cui il PC è pronto. */
  scie(q, S, { programmi, lente, secondi }) {
    const n = Math.min(programmi, 18), muro = secondi === undefined ? 0.35 : mix(-0.2, 0.78, cl((secondi - 20) / 110)), ogni = n / Math.max(1, Math.min(lente, n));
    for (let i = 0; i < n; i++) {
      const z = lungo(i, n), y = 0.05 + 0.2 * hash(i + 2), lenta = lente > 0 && Math.floor(i / ogni) !== Math.floor((i - 1) / ogni), fine = lenta ? muro : mix(-0.5, muro, 0.25 + 0.7 * hash(i)), t = lenta ? 0.7 : 0.15, via = tra([-0.95, y, z], [fine, y, z]);
      filo(q, via, Math.round(60 * (fine + 0.95)), 0.6, t, i);
      q.cometa(via, giro(S.t * (lenta ? 0.24 : 0.42 + 0.3 * hash(i)) + hash(i + 7)) * 1.15, 26, 0.016, 2.6, t);
    }
    aurora(q, [muro, 0, -0.93], [muro, 0, 0.93], 0.6, 1300, 1.25, -0.6, S.t, 3, 0.16);
    S.scrivi([muro, 0.44, -0.93], 'PC pronto', -0.5, S.k);
  },
  /** Un ammasso di stelle: ognuna è un pezzo di memoria, accesa se è occupata. */
  cristallo(q, S, { usata }) {
    const lama = Math.sin(S.t * 0.8), t = S.m > 0.5 ? 0.6 : 0.2;
    const P = (a: number, b: number, c: number): P3 => {
      const i = a * 393 + b * 51 + c * 21;
      return [-0.8 + a * 0.16 + 0.12 * (caso(i) - 0.5), 0.06 + c * 0.13 + 0.1 * (caso(i + 1) - 0.5), -0.8 + b * 0.16 + 0.12 * (caso(i + 2) - 0.5)];
    };
    for (let a = 0; a < 11; a++) for (let b = 0; b < 11; b++) for (let c = 0; c < 4; c++) {
      const i = a * 131 + b * 17 + c * 7, h = hash(i + 1), su = h < usata, p = P(a, b, c), f = Math.exp(-(((p[0] - lama) / 0.07) ** 2)), r = caso(i * 3 + 9) ** 3, e = giro(S.t / 3 + caso(i + 60));
      q.p(...p, (su ? 0.45 + 1.3 * r : 0.1 + 0.1 * r) + 2 * f * (su ? 1 : 0.35), su ? t : -0.9, su ? 1.3 + 1.2 * r : 1.1);
      if (su && a < 10 && caso(i + 700) > 0.55) filo(q, tra(p, P(a + 1, b, c)), 5, 0.42, 0.1, i, 0.012);
      if (su && caso(i + 97 * Math.floor(S.t / 3 + caso(i + 60))) > 0.96) lume(q, p, 0.8 * Math.sin(Math.PI * e), t, 0.08);
    }
    aurora(q, [lama, 0.54, -0.84], [lama, 0.54, 0.84], -0.5, 200, 0.6, -0.5, S.t, 1, 0.08);
  },
  /** Una galassia di file: si spegne sullo spicchio vuoto, che è lo spazio libero. */
  disco(q, S, { libero }) {
    const vuoto = cl(libero) * TAU, da = 0.9 - vuoto / 2, g = S.t * 0.42;
    for (let j = 0; j < 15; j++) {
      const n = Math.round(30 + 150 * (0.2 + j * 0.05)), y = 0.025 + 0.012 * j;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + g, buio = giro((a - da) / TAU) * TAU < vuoto, c = caso(j * 257 + i), r = 0.2 + j * 0.05 + 0.024 * (caso(j * 91 + i * 3) - 0.5);
        q.p(r * Math.cos(a), y, r * Math.sin(a), (buio ? 0.03 + 0.05 * c : 0.32 + 1.1 * c ** 4) * (j % 5 === 4 ? 1.6 : 1), buio ? -0.8 : mix(-0.6, mix(0.3, 0.72, S.m), j / 14), 1.1 + 0.5 * c ** 4);
      }
    }
    if (libero > 0 && libero < 1) for (const a of [da, da + vuoto]) filo(q, tra([0.18 * Math.cos(a), 0.05, 0.18 * Math.sin(a)], [0.92 * Math.cos(a), 0.19, 0.92 * Math.sin(a)]), 90, 1.4, S.m > 0.5 ? 0.95 : -0.5, 4, 0.012);
    corona(q, [0, 0.04, 0], 0.22, 150, 0.9, 0.1);
    q.astro(0, 0.05, 0, 0.9, 0.3, 0.13);
    // La testina che legge, avanti e indietro tra i file di oggi e quelli di anni fa.
    const r = 0.56 + 0.34 * Math.sin(S.t * 0.9), p = [r * Math.cos(-0.75), 0.2, r * Math.sin(-0.75)];
    q.seg([0.95, 0.28, -0.95], p, 44, 0.8, 0.3, 1.1, (k) => 0.2 + 0.8 * k);
    q.astro(p[0], p[1], p[2], 0.7, 0.3, 0.09);
    S.scrivi([1.02 * Math.cos(0.9), 0.22, 1.02 * Math.sin(0.9)], 'libero', S.m > 0.5 ? 0.95 : -0.4, S.k);
  },
  /** Un giro è un giorno: quello che succede sempre alla stessa ora si mette in fila da solo. */
  giorni(q, S, { giorni: G, adesso, fatti }) {
    const g = S.t * 0.12, n = G > 12 ? 2600 : 1700, su = (x: number) => [0.2 + (0.7 * x) / G, 0.04 + (0.3 * x) / G] as const;
    for (let i = 0; i < n; i++) {
      const x = (i / n) * G, ora = giro(x), giorno = ora > 0.29 && ora < 0.83, [r, y] = su(x), a = x * TAU + g, c = caso(i);
      if (x <= adesso) q.p(r * Math.cos(a), y, r * Math.sin(a), giorno ? 0.35 + 1.1 * c ** 4 : 0.05 + 0.12 * c, giorno ? 0.15 : -0.2, 1.1 + 0.5 * c ** 4);
    }
    corona(q, [0, 0.04, 0], 0.2, 130, 0.8, 0.1);
    lume(q, [0, 0.05, 0], 0.8, 0.3, 0.1);
    fatti.slice(0, 40).forEach(({ x, nome }, i) => {
      const [r, y] = su(cl(x, 0, G)), a = x * TAU + g, c: P3 = [r * Math.cos(a), y, r * Math.sin(a)];
      q.seg(c, [c[0], y + 0.34, c[2]], 30, 2, -0.9, 1.5, (k) => (1 - k) ** 1.4);
      lume(q, c, 1.2, 0.95, 0.08);
      if (nome && i < 4) S.scrivi([c[0], y + 0.4, c[2]], nome, 0.7, S.k);
    });
  },

  // ---- Wi-Fi ----
  /** L'antenna al centro; il PC e le stanze sono stelle, lontane quanto è debole il segnale. */
  segnale(q, S, { dbm, stanze, quando, scia, altro, chi: di = QUI }) {
    for (const [x, y, z, l] of antenna()) q.p(0.24 * x, 0.24 * y, 0.24 * z, 0.35 + 0.65 * l, 0.1, 1);
    const raggio = (v: number) => mix(0.24, 0.94, cl((-32 - v) / 58));
    for (let i = 0; i < 1500; i++) {
      const v = -36 - 58 * caso(i), r = raggio(v), g = TAU * caso(i + 3000) + S.t * 0.05;
      grano(q, r * Math.cos(g), 0.01, r * Math.sin(g), 0.35 + 0.6 * forza(v), caldo(v), caso(i + 5000));
    }
    for (let v = -40; v >= -90; v -= 10) q.cerchio([0, 0.01, 0], raggio(v), Math.round(150 * raggio(v)), 0.16 + 0.3 * forza(v), caldo(v), 1.05);
    for (let i = 0; i < 3; i++) {
      const k = giro(S.t * 0.3 + i / 3), r = mix(0.2, 0.96, k);
      q.cerchio([0, 0.02, 0], r, Math.round(60 + 170 * k), 1.5 * (1 - k) ** 1.4, -0.5, 1.3);
    }
    const chi = [...(dbm === undefined ? [] : [{ nome: `questo ${di}`, dbm }]), ...stanze.slice(0, 12)], M = S.mem, posto = (a: number, v: number): P3 => [raggio(v) * Math.cos(a), 0.1 + 0.36 * forza(v), raggio(v) * Math.sin(a)];
    // In diretta il PC scivola verso la lettura nuova. A cielo fermo c'è già.
    M.dbm = scia && dbm !== undefined && M.dbm !== undefined && S.dt ? mix(M.dbm, dbm, Math.min(1, 4 * S.dt)) : dbm;
    chi.forEach(({ nome, dbm: v }, i) => {
      const pc = !i && dbm !== undefined, c = posto(1.1 + (i * TAU) / Math.max(3, chi.length), pc ? M.dbm! : v), t = pc && !scia ? caldoPc(v) : caldo(v);
      q.seg([c[0], 0, c[2]], c, 26, 1.5, t, 1.4, (u) => 0.15 + 0.85 * u);
      lume(q, c, 1.2, t, 0.09);
      S.scrivi([c[0], c[1] + 0.08, c[2]], [nome, `${v} dBm`.replace('-', '−')], t, S.k);
    });
    if (!scia || dbm === undefined) return;
    // L'altro access point sta lontano dal PC quanto è debole il suo, di segnale.
    if (altro !== undefined) {
      const [x, , z] = posto(1.1, M.dbm!), o: P3 = [x + raggio(altro) * Math.cos(3.3), 0, z + raggio(altro) * Math.sin(3.3)];
      for (const [i, [a, b, c, l]] of antenna().entries()) if (i % 2) q.p(o[0] + 0.15 * a, 0.15 * b, o[2] + 0.15 * c, 0.5 + 0.7 * l, caldo(altro), 1);
      S.scrivi([o[0], 0.3, o[2]], ['un altro access point', `${altro} dBm`.replace('-', '−')], caldo(altro), S.k);
    }
    // La scia gli gira dietro: un passo per secondo, e tra una lettura e l'altra scorre.
    if (M.quando !== quando) [M.scorre, M.quando] = [M.quando === undefined ? 0 : 1, quando];
    M.scorre = S.dt ? Math.max(0, M.scorre! - S.dt) : 0;
    let da: P3 | undefined = posto(1.1, M.dbm!);
    scia.forEach((v, j) => {
      const a = v === undefined ? undefined : posto(1.1 - 0.036 * (j + 1 - M.scorre!), v);
      if (a && da) for (let i = 0; i < 7; i++) { const k = (i + caso(j * 7 + i)) / 7, p = mix3(da, a, k), e = 0.03 * (caso(j * 7 + i + 900) - 0.5); grano(q, p[0] + e, p[1] + e, p[2], 1.7 * cl(1 - (j + k) / SCIA) ** 1.3, caldo(v!), 0.35 + 0.65 * caso(j * 7 + i + 400)); }
      da = a;
    });
  },
  /** Ogni rete è una nebulosa sulla sua parte di banda, alta quanto è forte: davanti quelle che si pestano i piedi con la tua. */
  canale(q, S, { banda, mia, altre, occupato }) {
    const X = (mhz: number) => mix(-0.93, 0.93, dove(banda, mhz));
    const blocco = (r: Rete, z: number, t: number, l: number, nome?: string) => {
      const a = X(r.da), b = Math.max(a + 0.05, X(r.a)), h = 0.08 + 0.42 * forza(r.dbm), dx = b > 0.35;
      massa(q, [(a + b) / 2, 0, z], [b - a, h, 0.15], Math.round(80 + 170 * (b - a)), 1.25 * l, t, Math.round(r.da - r.dbm));
      filo(q, tra([a, h, z], [b, h, z]), Math.round(18 + 40 * (b - a)), 2.4 * l, t, Math.round(r.da), 0.012);
      if (nome) S.scrivi([dx ? a - 0.05 : b + 0.05, 0.05, z], nome, t > 0 ? 0.62 : -0.5, S.k, dx ? 'right' : 'left');
    };
    filo(q, tra([-0.95, 0, -0.95], [0.95, 0, -0.95]), 160, 0.7, 0.2);
    altre.filter((r) => !r.sopra).slice(0, 10).forEach((r) => blocco(r, -0.92, 0.12, 0.4));
    const sopra = altre.filter((r) => r.sopra).sort((a, b) => b.dbm - a.dbm).slice(0, 5), turno = Math.floor(S.t * 1.6) % 7;
    sopra.forEach((r, i) => blocco(r, -0.68 + 0.165 * i, 0.68, turno === i ? 2 : 1, `${r.nome || 'nascosta'} ${r.dbm}`.replace(' -', ' −')));
    if (mia) blocco(mia, 0.14, -0.6, turno >= sopra.length ? 1.7 : 1, 'la tua rete');
    // La cascata scorre verso chi guarda: è accesa per la parte di tempo in cui il canale è occupato, se l'access point la dice.
    if (occupato === undefined || !mia) return;
    const a = X(mia.da), b = Math.max(a + 0.05, X(mia.a)), n = Math.max(6, Math.round((b - a) / 0.034)), v = S.t * 7;
    for (let j = 0; j < 34; j++) {
      const riga = Math.floor(v) - j;
      if (hash(riga) * 100 > occupato) continue;
      for (let i = 0; i < n; i++) grano(q, mix(a, b, (i + caso(riga * 7 + i)) / n), 0.012, 0.27 + ((j + giro(v)) * 0.7) / 34, 1.5 * (1 - (0.75 * j) / 34), occupato > 40 ? 0.72 : 0.15, caso(riga * 31 + i));
    }
  },
  /** Un fiume di stelle: più Mbit/s, più corsie. Azzurre quelle che arrivano, bianche quelle che partono. */
  corsie(q, S, { giu, su, persi = 0 }) {
    const a = quante(giu), m = a + quante(su), C = (S.mem.corse ??= []);
    const z = (j: number) => lungo(j, Math.max(1, m), 0.82) + (j < a ? -0.05 : 0.05);
    fiume(q, Array.from({ length: m }, (_, j) => ({ z: z(j), arriva: j < a })), S.t, Math.min(0.16, 1.5 / Math.max(1, m)));
    if (m && (S.mem.nasce = (S.mem.nasce ?? 0) - S.dt) < 0) {
      S.mem.nasce = (0.9 / m) * (0.6 + 0.8 * S.d());
      C.push({ j: Math.floor(S.d() * m), k: 0, persa: S.d() * 100 < persi });
    }
    for (let i = C.length - 1; i >= 0; i--) {
      const c = C[i], arriva = c.j < a;
      c.k += S.dt * 0.95;
      if (c.k > (c.persa ? 0.6 : 1.25) || c.j >= m) C.splice(i, 1);
      else q.cometa((k) => {
        const x = mix(-1, 1, arriva ? k : 1 - k);
        return [x, 0.05, z(c.j) + ansa(x)];
      }, c.k, 22, 0.013, c.persa ? 2.8 * (1 - c.k / 0.6) : 2.8, c.persa ? 0.95 : arriva ? -0.8 : 0.4);
    }
    const n = (v: number) => (v < 10 ? String(Math.round(v * 10) / 10).replace('.', ',') : Math.round(v));
    if (a) S.scrivi([1, 0.12, z((a - 1) / 2)], `arriva ${n(giu)}`, -0.6, S.k, 'right');
    if (m > a) S.scrivi([1, 0.12, z(a + (m - a - 1) / 2)], `parte ${n(su)}`, 0.4, S.k, 'right');
  },
  /** Una cupola di stelle attorno alla tua: quello che arriva da fuori si spegne lì, e dove manca una stella passa. */
  scudo(q, S, { buchi }) {
    const manca = (i: number) => hash(i * 3.7 + 1) < buchi, n = Math.floor(S.t * 0.8), e = giro(S.t * 0.8), b = Math.floor(hash(n) * NODI.length), [bx, by, bz] = NODI[b], passa = manca(b), onda = e > 0.45 && !passa ? (e - 0.45) / 0.55 : -1;
    corona(q, [0, 0.02, 0], 0.3, 260, 1, 0.1);
    q.astro(0, 0.04, 0, 1.2, 0.3, 0.17);
    CUPOLA.forEach(([x, y, z, chi], i) => {
      if (manca(chi)) return;
      const d = onda < 0 ? 9 : (Math.hypot(x - bx, y - by, z - bz) - 0.7 * onda) / 0.07;
      grano(q, x, y, z, 0.62 + 2.6 * (1 - onda) * Math.exp(-d * d), -0.45, caso(i * 5 + 11));
    });
    for (const [i, j] of FILI) if (!manca(i) && !manca(j)) q.seg(NODI[i], NODI[j], 11, 0.26, -0.3, 1);
    NODI.forEach((p, i) => (manca(i) ? q.p(...p, 0.7, 0.95, 1.8) : lume(q, p, 0.55 + (i === b && onda >= 0 ? 1.6 * (1 - onda) : 0), i === b && onda >= 0 ? 0.3 : -0.45, 0.07)));
    const fuori = [bx * 1.5 + 0.35, by + 0.6, bz * 1.5 - 0.2];
    if (passa) q.cometa((k) => (k < 0.5 ? tra(fuori, [bx, by, bz])(k * 2) : tra([bx, by, bz], [0, 0.04, 0])(k * 2 - 1)), e * 1.2, 22, 0.013, 2.8, 1);
    else if (e < 0.55) q.cometa(tra(fuori, [bx, by, bz]), e / 0.45, 20, 0.024, 2.8, 0.45);
  },

  // ---- Rete locale ----
  /** Ogni risposta è una corda tesa tra due stelle: pronta vibra stretta e veloce, lenta è larga; se non è arrivata è rotta. */
  corde(q, S, { corde }) {
    const v = corde.slice(0, 12), n = Math.max(4, v.length);
    v.forEach(({ nome, ms }, i) => {
      const z = lungo(i, n, 0.86) + (n - v.length) / n * 0.86, t = ms === null ? 1 : ms > 50 ? 1 : ms > 20 ? 0.68 : -0.5;
      for (const x of [-0.93, 0.93]) lume(q, [x, 0.2, z], ms === null ? 0.45 : 0.8, ms === null ? 1 : 0.2);
      if (ms === null) {
        for (const e of [-1, 1]) filo(q, (k) => [e * mix(0.93, 0.3, k), 0.2 - 0.2 * k * k, z], 90, 1.1, 1, i * 2 + e, 0.015);
        if (nome) S.scrivi([0.93, 0.29, z], `${nome}, nessuna risposta`, 0.95, S.k, 'right');
        return;
      }
      const e = giro(S.t * 0.32 + i * 0.21), larga = 0.035 + 0.15 * cl(ms / 45), a = larga * Math.exp(-3.2 * e), w = 62 / (1 + ms * 0.16);
      for (let j = 0; j < 130; j++) {
        const u = j / 129;
        q.p(mix(-0.93, 0.93, u), 0.2 + a * Math.sin(Math.PI * u) * Math.sin(w * S.t), z, (0.35 + 0.5 * caso(i * 131 + j)) * (1 + 2 * Math.exp(-3 * e) * Math.sin(Math.PI * u)), t, 1.2);
      }
      // L'aria che la corda muove: larga quanto la corda è lenta.
      for (let j = 0; j < 150; j++) {
        const s = i * 457 + j * 3, u = caso(s), f = Math.sin(Math.PI * u);
        grano(q, mix(-0.93, 0.93, u), 0.2 + larga * f * (caso(s + 1) + caso(s + 9) - 1), z + 0.07 * (caso(s + 2) - 0.5), (0.5 + 1.1 * Math.exp(-2 * e)) * f, t, caso(s + 5));
      }
      if (nome) S.scrivi([0.93, 0.29, z], `${nome} ${ms < 1 ? 'meno di 1' : Math.round(ms)} ms`, t, S.k, 'right');
    });
  },
  /** Le quattro coppie del cavo: a 100 Mbit/s ne lavorano due, a 1000 tutte. */
  coppie(q, S, { piene }) {
    for (let c = 0; c < 4; c++) {
      const viva = c < piene, z = -0.66 + c * 0.44, treccia = (f: number) => (k: number) => [mix(-0.96, 0.96, k), 0.13 + 0.07 * Math.sin(mix(-0.96, 0.96, k) * 13 + f), z + 0.07 * Math.cos(mix(-0.96, 0.96, k) * 13 + f)];
      filo(q, tra([-0.96, 0.13, z], [0.96, 0.13, z]), 170, viva ? 0.6 : 0.2, viva ? -0.3 : 0.6, c + 1, 0.24);
      for (const f of [0, Math.PI]) {
        filo(q, treccia(f), 260, viva ? 1.15 : 0.35, viva ? -0.3 : 0.6, c * 2 + f, 0.008);
        if (viva) q.cometa(treccia(f), giro(S.t * 0.55 + c * 0.13) * 1.12, 22, 0.007, 2.4, -0.7);
      }
      S.scrivi([-0.96, 0.27, z], viva ? 'lavora' : 'ferma', viva ? -0.4 : 0.7, S.k);
    }
  },
  /** Lo switch a cui è attaccato il PC: una fila di stelle, e quella accesa è la sua porta. */
  interruttore(q, S, { nome, porta, vlan }) {
    massa(q, [0, 0.02, -0.34], [1.5, 0.24, 0.42], 1200, 1.1, 0.12, 4);
    filo(q, tra([-0.75, 0.27, -0.13], [0.75, 0.27, -0.13]), 130, 1.2, 0.2, 2, 0.012);
    const x = 0, via = (u: number) => [mix(x, -0.3, u), 0.14 * (1 - u) ** 2 + 0.03, mix(-0.08, 0.86, u)];
    // Quante porte ha e quale è questa non si sa: la fila è polvere, senza una porta da contare. Si accende solo la sua, nel mezzo.
    for (const s of [-1, 1]) filo(q, tra([0.09 * s, 0.14, -0.1], [0.68 * s, 0.14, -0.1]), 150, 1, 0.2, 7 + s, 0.05);
    filo(q, via, 150, 0.9, 0);
    q.cometa(via, giro(S.t * 0.6) * 1.3, 16, 0.025, 2.4, -0.6);
    q.cometa((u) => via(1 - u), giro(S.t * 0.43 + 0.5) * 1.3, 16, 0.025, 2.4, 0.4);
    q.astro(x, 0.14, -0.08, 1 + 0.5 * onda(S.t * 6), -0.6, 0.14);
    corona(q, via(1), 0.16, 110, 1, -0.4);
    lume(q, via(1), 1, 0.3, 0.1);
    if (nome) S.scrivi([0, 0.46, -0.55], nome, 0.2, S.k);
    if (porta || vlan) S.scrivi([-0.18, 0, 0.92], [porta ? `porta ${porta}` : 'questa porta', ...(vlan ? [`VLAN ${vlan}`] : [])], -0.5, S.k, 'left');
  },
  /** La casa di notte: il router al centro, un'orbita per apparecchio. Spezzata se l'apparecchio non risponde. */
  orbite(q, S, { centro, altri }) {
    const v = altri.slice(0, 26), g = S.t * 0.06;
    corona(q, [0, 0.02, 0], 0.34, 460, 1.1, 0.15);
    q.astro(0, 0.03, 0, 1.4, 0.3, 0.19);
    // Al massimo sette nomi, su orbite lontane tra loro: tutti vicini al router starebbero uno sull'altro.
    const con = v.flatMap((x, i) => (x.nome ? [i] : [])), ogni = Math.max(1, con.length / 7);
    v.forEach(({ nome, spento }, i) => {
      const r = mix(0.2, 0.94, (i + 0.5) / v.length), a0 = hash(i * 3) * TAU + g * (1.4 - r), n = Math.round(r * TAU * (v.length < 12 ? 40 : 26)), c = [r * Math.cos(a0), 0.02, r * Math.sin(a0)];
      for (let j = 0; j < n; j++) {
        const s = i * 211 + j, a = a0 - ((j + caso(s)) / n) * TAU, u = r + 0.02 * (caso(s + 900) - 0.5);
        if (!spento || j % 8 < 4) grano(q, u * Math.cos(a), 0.02, u * Math.sin(a), spento ? 0.6 : 1.9 * (1 - j / n) ** 1.3 + 0.25, spento ? 0.6 : mix(-0.4, 0.3, hash(i)), caso(s + 1700));
      }
      lume(q, c, spento ? 0.45 : 1, spento ? 0.8 : 0.25);
      if (nome && con.indexOf(i) % ogni < 1) S.scrivi([c[0], 0.11, c[2]], nome, spento ? 0.6 : -0.2, S.k);
    });
    S.scrivi([0, 0.27, 0], centro, 0.3, S.k);
  },

  // ---- Internet ----
  /** Le richieste vanno e tornano: più veloci se il sito è vicino. Quelle perse si fermano a metà. */
  sito(q, S, { ms, persi }) {
    const v = cl(26 / (20 + ms), 0.12, 0.9);
    corona(q, [0, 0.02, 0], 0.42, 420, 1, -0.2);
    q.astro(0, 0.04, 0, 1.2, 0.3, 0.17);
    for (let i = 0; i < 4; i++) {
      const k = giro(S.t * v * 0.7 + i / 4), r = 0.12 + 0.84 * k;
      filo(q, (u) => [r * Math.cos(u * TAU), 0.01, r * Math.sin(u * TAU)], Math.round(70 + 200 * k), 2.6 * (1 - k) ** 1.3, -0.5, i + 1, 0.03);
    }
    for (let i = 0; i < 9; i++) {
      const g = (i / 9) * TAU + 0.3, x = S.t * v + hash(i), k = giro(x), persa = hash(Math.floor(x) * 9 + i + 40) * 100 < persi, torna = k > 0.5;
      const via = (w: number) => [0.92 * w * Math.cos(g), 0.02 + 0.3 * Math.sin(Math.PI * w), 0.92 * w * Math.sin(g)];
      filo(q, via, 60, 0.45, 0.1, i + 9, 0.012);
      if (persa) corona(q, via(cl(2 * k, 0, 0.6)), 0.03 + 0.12 * cl(k * 4 - 1.2), 40, 2.2 * cl(2 - 2.6 * k), 1, i + 1, 1.5);
      else if (torna) q.cometa((w) => via(1 - w), 2 * k - 1, 16, 0.018, 2.4, 0.35);
      else q.cometa(via, 2 * k, 16, 0.018, 2.4, -0.7);
      lume(q, via(1), 0.7, 0.2, 0.06);
    }
  },
  /** Una stella per passaggio, alta quanto il suo tempo sopra la sua colonna di luce; chi non risponde è una nuvoletta. */
  salti(q, S, { ms }) {
    const M = ms.slice(0, 24), n = M.length, tetto = Math.max(20, ...M.map((v) => v ?? 0)), w = Math.min(0.15, 1.1 / Math.max(1, n));
    const P = M.map((v, i): P3 => [lungo(i, n, 0.92), v === null ? 0.2 : 0.05 + (0.42 * v) / tetto, mix(0.55, -0.55, n > 1 ? i / (n - 1) : 0.5)]);
    P.forEach(([x, h, z], i) => {
      const v = M[i];
      if (v === null) return corona(q, [x, 0.14, z], 0.09, 50, 0.5, 0.2, i + 1, 2.4);
      massa(q, [x, 0, z], [w, h, w], Math.round(40 + 260 * h), 1, -0.4, i + 2);
      lume(q, [x, h + 0.02, z], 1, -0.2, 0.08);
      if (n < 10 || i === n - 1 || i === 0) S.scrivi([x, h + 0.09, z], `${v < 1 ? '1' : Math.round(v)} ms`, -0.4, S.k);
    });
    if (n < 2) return;
    const via = (u: number) => {
      const j = Math.min(n - 2, Math.floor(u * (n - 1))), f = u * (n - 1) - j, a = P[j], b = P[j + 1];
      return [mix(a[0], b[0], f), mix(a[1], b[1], f) + 0.03 + 0.12 * Math.sin(Math.PI * f), mix(a[2], b[2], f)];
    };
    filo(q, via, 260, 0.7, 0.2, 5, 0.01);
    q.cometa(via, giro(S.t * 0.28) * 1.15, 26, 0.008, 3, 0.35);
  },
  /** Le domande «dov'è questo sito?» partono dal PC: tornano presto dai server pronti, tardi dagli altri. Quello in uso è la stella più grande. */
  domande(q, S, { server, chi = QUI }) {
    const v = server.slice(0, 5), A: P3 = [0.86, 0.06, 0.3];
    v.forEach(({ nome, ms, usato }, i) => {
      const B: P3 = [-0.42 - 0.1 * (i % 2), 0.26, lungo(i, Math.max(2, v.length), 0.85) - 0.1], vel = cl(9 / (8 + ms), 0.03, 0.55), t = ms > 250 ? 1 : ms > 100 ? 0.68 : -0.6;
      const via = (w: number) => [mix(A[0], B[0], w), mix(A[1], B[1], w) + 0.2 * Math.sin(Math.PI * w), mix(A[2], B[2], w)];
      corona(q, B, usato ? 0.26 : 0.18, usato ? 260 : 130, usato ? 1.2 : 0.8, t, i + 3, 1.2);
      if (usato) q.astro(...B, 1.1, t, 0.14);
      else lume(q, B, 0.8, t, 0.08);
      filo(q, via, 130, usato ? 0.9 : 0.4, 0.2, i + 1, 0.012);
      for (let j = 0; j < 3; j++) {
        const k = giro(S.t * vel + j / 3);
        if (k < 0.5) q.cometa(via, 2 * k, 14, 0.015, usato ? 2.6 : 1.4, t);
        else q.cometa((w) => via(1 - w), 2 * k - 1, 14, 0.015, usato ? 2.6 : 1.4, t);
      }
      S.scrivi([B[0] - 0.12, 0.18, B[2]], [nome, `${Math.round(ms)} ms`], t, S.k, 'right');
    });
    if (!v.length) return;
    corona(q, A, 0.24, 200, 1, 0.1, 8, 0.8);
    q.astro(...A, 0.9, 0.3, 0.12);
    S.scrivi([A[0], 0.2, A[2]], `questo ${chi}`, 0.3, S.k, 'right');
  },

  // ---- Router e sicurezza ----
  /** Una porta di luce per ognuna: quelle chiuse hanno un velo che ferma chi prova a entrare. */
  porte(q, S, { porte }) {
    const v = porte.slice(0, 10), a = Math.min(0.13, 0.66 / Math.max(1, v.length)), h = 0.44;
    v.forEach(({ n, aperta, male }, i) => {
      const x = lungo(i, v.length, 0.92), t = male ? 1 : aperta ? 0.35 : -0.5, k = giro(S.t * 0.5 + hash(i)), l = male ? 1.7 : aperta ? 1 : 0.8;
      const arco = (u: number) => {
        const s = u * (2 * (h - a) + Math.PI * a), g = (s - (h - a)) / a;
        return s < h - a ? [x - a, s, 0] : g < Math.PI ? [x - a * Math.cos(g), h - a + a * Math.sin(g), 0] : [x + a, h - a - (g - Math.PI) * a, 0];
      };
      filo(q, arco, 190, 1.7 * l, t, i + 1, 0.022);
      lume(q, [x, h, 0], l, t);
      corona(q, [x, 0.005, 0], 0.16, 80, aperta ? 1 : 0.6, t, i + 5, 0);
      if (!aperta) aurora(q, [x - a * 0.85, h - a * 0.6, 0], [x + a * 0.85, h - a * 0.6, 0], a * 0.6 - h, 130, 0.9, -0.5, S.t, i + 1);
      if (aperta) q.cometa((u) => [x, 0.16, mix(male ? -0.95 : 0.95, male ? 0.95 : -0.95, u)], k * 1.1, 18, 0.012, 2.4, t);
      else if (k < 0.6) q.cometa((u) => [x, 0.16, mix(-0.95, -0.04, u)], k / 0.6, 14, 0.02, 2, 0.2);
      else q.cometa((u) => [x, 0.16 + 0.08 * u, mix(-0.04, -0.5, u)], (k - 0.6) / 0.4, 12, 0.04, 2 * (1 - (k - 0.6) / 0.4), 0.2);
      S.scrivi([x, h + 0.09, 0], String(n), t, S.k, 'center');
    });
  },
  /** Le difese sono aurore una davanti all'altra: quello che arriva da fuori scende dal fondo e si spegne alla prima che sta in piedi. */
  muro(q, S, { barriere }) {
    const v = barriere.slice(0, 5), Z = v.map((_, i) => (v.length > 1 ? mix(-0.62, 0.62, i / (v.length - 1)) : 0)), prima = v.findIndex((b) => b.su), passa = prima < 0, fine = passa ? 1.1 : Z[prima];
    v.forEach(({ nome, su }, i) => {
      const t = su ? -0.45 : su === null ? 0.2 : 0.95;
      aurora(q, [-0.92, 0, Z[i]], [0.92, 0, Z[i]], su ? 0.62 : su === null ? 0.24 : 0.07, su ? 820 : 200, su ? 1.25 : su === null ? 0.45 : 1.2, t, S.t, i + 2, 0.07);
      S.scrivi([-0.92, 0, Z[i] + 0.14], `${nome}, ${su ? 'su' : su === null ? 'non si sa' : 'giù'}`, t, S.k, 'left');
    });
    for (let i = 0; i < 9; i++) {
      const k = giro(S.t * 0.4 + hash(i)), y = 0.12 + 0.3 * hash(i + 6), x = 1.7 * (hash(i + 4) - 0.5), dopo = (k - 0.6) / 0.4, arriva = (u: number) => [x - 0.3 * (1 - u), y + 0.3 * (1 - u), mix(-1.1, fine, u)];
      if (passa || k < 0.6) q.cometa(arriva, passa ? k * 1.1 : k / 0.6, 18, 0.018, 2.4, passa ? 1 : 0.4);
      else {
        corona(q, [x, y, fine + 0.02], 0.05 + 0.16 * dopo, 36, 2.4 * (1 - dopo) ** 2, 0.1, i + 1, 1.6);
        lume(q, [x, y, fine + 0.02], 1.4 * (1 - dopo) ** 3, 0.1, 0.13);
      }
    }
  },
  /** Gli anelli della combinazione: le stelle di quelli a posto stanno in fila, gli altri girano a vuoto. */
  combinazione(q, S, { anelli }) {
    const v = anelli.slice(0, 7);
    corona(q, [0, 0.03, 0], 0.26, 260, 1, 0.1);
    q.astro(0, 0.04, 0, 1.1, 0.3, 0.14);
    v.forEach(({ nome, ok }, j) => {
      const r = mix(0.3, 0.9, v.length > 1 ? j / (v.length - 1) : 0.5), y = 0.03 + j * 0.02, n = 14 + j * 6, a = 1.2 + (ok ? 0 : (j % 2 ? 0.7 : -0.5) * S.t + j), t = ok ? -0.5 : ok === null ? 0.3 : 0.75;
      filo(q, (k) => [r * Math.cos(k * TAU + a), y, r * Math.sin(k * TAU + a)], Math.round(r * 520), ok === null ? 0.5 : 1.1, t, j + 1, 0.035);
      for (let i = 1; i < n; i++) {
        const g = a + (i / n) * TAU, da = r - 0.05;
        q.seg([da * Math.cos(g), y, da * Math.sin(g)], [r * Math.cos(g), y, r * Math.sin(g)], 3, 0.3, 0.1, 1);
      }
      lume(q, [r * Math.cos(a), y + 0.01, r * Math.sin(a)], ok === null ? 0.6 : 1.3, t, 0.11);
      S.scrivi([r * Math.cos(a), y + 0.1, r * Math.sin(a)], nome, t, S.k);
    });
  },

  // ---- Infrastruttura ----
  /** L'armadio di notte: un ripiano di polvere per apparato letto, con una stella per porta. */
  unita(q, S, { apparati }) {
    const v = apparati.slice(0, 4), h = Math.min(0.3, 0.8 / Math.max(1, v.length));
    v.forEach(({ nome, porte, vlan }, r) => {
      const y = 0.03 + (v.length - r - 1) * h, n = Math.min(porte, 48), Z = 0.4, X = (i: number) => -0.8 + (1.6 * ((i >> 1) + 0.5)) / Math.max(1, Math.ceil(n / 2));
      massa(q, [0, y, 0], [1.8, h * 0.82, 0.8], 900, 0.75, 0.05, r + 1);
      filo(q, tra([-0.9, y + h * 0.84, Z], [0.9, y + h * 0.84, Z]), 170, 1.3, 0.2, r + 1, 0.012);
      for (let i = 0; i < n; i++) {
        const su = onda(S.t * 5 + i * 9 + r * 31) > 0.42, p = [X(i), y + h * (i % 2 ? 0.22 : 0.58), Z + 0.02];
        if (su && n <= 28) lume(q, p, 0.55 + 0.3 * caso(i), -0.6, 0.05);
        else q.p(p[0], p[1], p[2], su ? 1.4 : 0.3, -0.6, 2.4);
      }
      S.scrivi([-0.9, y + h * 0.75, Z], [nome, vlan ? `${vlan} VLAN` : ''].filter(Boolean), 0.2, S.k);
    });
  },
  /** Le reti da tenere separate: una stella per ognuna, dentro il suo anello di luce. Se è aperto, dal PC ci si arriva. */
  recinti(q, S, { reti, chi = QUI }) {
    const v = reti.slice(0, 8);
    corona(q, [0, 0.03, 0], 0.26, 240, 1, 0.15);
    q.astro(0, 0.05, 0, 1.1, 0.3, 0.14);
    if (v.length) S.scrivi([0, 0.18, 0], `questo ${chi}`, 0.3, S.k, 'center');
    v.forEach(({ nome, aperta }, i) => {
      const g = 0.5 + (i * TAU) / Math.max(3, v.length), c = [0.7 * Math.cos(g), 0, 0.7 * Math.sin(g)], t = aperta ? 1 : aperta === null ? 0.3 : -0.5, R = 0.22;
      for (let j = 0; j < 340; j++) {
        const s = i * 733 + j * 2, a = (j + caso(s)) / 340, h = caso(s + 1) ** 1.8, r = R * (1 + 0.07 * (caso(s + 5) - 0.5));
        if (aperta !== false && Math.abs(a - 0.5) > 0.4) continue; // il varco guarda il PC
        grano(q, c[0] + r * Math.cos(g + Math.PI + a * TAU), 0.2 * h, c[2] + r * Math.sin(g + Math.PI + a * TAU), 1.9 * (1 - h) + 0.2, t, caso(s + 9));
      }
      corona(q, [c[0], 0.03, c[2]], 0.15, 70, 0.9, t, i + 4);
      lume(q, [c[0], 0.06, c[2]], aperta === null ? 0.45 : 0.9, t, 0.09);
      const k = giro(S.t * 0.4 + hash(i)), via = (u: number) => [u * c[0], 0.05, u * c[2]], muro = 1 - R / 0.7;
      if (aperta) q.cometa(via, k * 1.15, 16, 0.02, 2.4, 1);
      else if (k < 0.6) q.cometa((u) => via(u * muro), k / 0.6, 14, 0.025, 1.8, 0.2);
      else q.cometa((u) => via(muro * (1 - 0.5 * u)), (k - 0.6) / 0.4, 14, 0.04, 1.8 * (1 - (k - 0.6) / 0.4), 0.2);
      S.scrivi([c[0], 0.28, c[2]], [nome, aperta ? 'ci si arriva' : aperta === null ? 'non verificata' : 'chiusa'], t, S.k, 'center');
    });
  },
  /** Una candela per servizio, con la sua stella in cima: più è corta, meno tempo resta. */
  candele(q, S, { voci }) {
    const v = voci.slice(0, 9), r = Math.min(0.1, 0.5 / Math.max(1, v.length));
    v.forEach(({ nome, testo, alta, male }, i) => {
      const x = lungo(i, v.length, 0.86), z = i % 2 ? 0.3 : -0.15, h = 0.08 + 0.5 * cl(alta), t = male > 0.8 ? 1 : male > 0.3 ? 0.68 : -0.4, n = Math.round(110 + 330 * h);
      for (let j = 0; j < n; j++) {
        const s = i * 607 + j * 3, g = TAU * caso(s), k = caso(s + 1), u = r * Math.sqrt(caso(s + 5));
        grano(q, x + u * Math.cos(g), h * k, z + u * Math.sin(g), 0.6 + 1.1 * k, t, caso(s + 2));
      }
      corona(q, [x, 0.005, z], 0.3, 170, 0.8, t, i + 1, 0);
      if (alta > 0) q.astro(x + 0.01 * Math.sin(S.t * 5 + i), h + 0.08, z, 1 + 0.25 * Math.sin(S.t * 7 + i * 5), male > 0.3 ? t : 0.35, 0.13);
      S.scrivi([x, h + 0.22, z], [nome, testo], t, S.k, 'center');
    });
  },
  /** Un gradino per area, acceso fin dove ci si è arrivati. */
  gradini(q, S, { aree }) {
    const n = Math.max(1, Math.min(9, aree.length)), w = 1.7 / n;
    aree.slice(0, 9).forEach(({ nome, parte }, i) => {
      const x = lungo(i, n, 0.85), h = 0.12 + (0.42 * (i + 1)) / n, t = parte === null ? 0.2 : parte < 0.5 ? 0.95 : parte < 0.8 ? 0.68 : -0.4, fatto = 0.9 * (parte ?? 0), a = x - w * 0.45;
      massa(q, [x, 0, 0], [w * 0.9, h, 0.9], 280, parte === null ? 0.3 : 0.6, t, i + 3);
      for (let j = 0; j < 520 * fatto; j++) grano(q, a + w * 0.9 * caso(i * 811 + j * 2), h + 0.01, -0.45 + fatto * caso(i * 811 + j * 2 + 1), 2, t, caso(i * 17 + j * 3));
      if (fatto) filo(q, tra([a, h + 0.01, fatto - 0.45], [a + w * 0.9, h + 0.01, fatto - 0.45]), Math.round(30 + 90 * w), 3, t, i + 2, 0.012);
      S.scrivi([x, h + 0.08 + (i % 2 ? 0.09 : 0), -0.45], nome, t, S.k, 'center');
    });
  },

  // ---- Piano d'azione ----
  /** Attorno al guasto le stelle che si tira dietro: sistemato lui, si sistemano le altre. */
  catena(q, S, { seguito }) {
    const v = seguito.slice(0, 7), t = S.m > 0.5 ? 0.72 : -0.4;
    corona(q, [0, 0.03, 0], 0.62, 520, 0.7, mix(-0.3, 0.85, S.m), 3, 0.3);
    v.forEach((nome, i) => {
      const a = -0.6 + (i * TAU) / Math.max(3, v.length) + 0.12 * Math.sin(S.t * 0.4 + i), r = 0.66 + 0.25 * (1 - S.m), su = 0.02 * Math.sin(S.t * 1.4 + i);
      // In tanti, attorno al guasto i nomi si toccherebbero: si mettono su due colonne, uno più in basso dell'altro.
      const c: P3 = v.length > 4 ? [(i % 2 ? 0.7 : -0.7) + 0.03 * Math.sin(S.t * 0.4 + i), 0.86 - (1.1 * i) / (v.length - 1) + su, 0.1 * Math.cos(i)] : [r * Math.cos(a), 0.08 + 0.55 * (1 - S.m) + su, r * Math.sin(a)];
      // Finché sta male la sua polvere cade; guarito il guasto torna su e si raccoglie.
      for (let j = 0; j < 170; j++) {
        const s = i * 389 + j * 4, g = TAU * caso(s), k = caso(s + 1) ** 1.4, cade = S.m * giro(S.t * 0.25 + caso(s + 2));
        grano(q, c[0] + 0.19 * k * Math.cos(g), c[1] + 0.14 * (caso(s + 3) - 0.5) * (1 - k) - 0.1 * cade, c[2] + 0.19 * k * Math.sin(g), 1.7 * (1 - k) * (1 - 0.7 * cade), t, caso(s + 7));
      }
      q.astro(...c, 0.95, t, 0.12);
      if (S.m > 0.05) q.seg([0.12 * Math.cos(a), 0.1, 0.12 * Math.sin(a)], c, 40, 0.7 * S.m, 0.85, 1.05, (k) => 0.35 + 0.65 * Math.max(0, Math.sin(k * 14 - S.t * 6)));
      S.scrivi([c[0], c[1] + 0.15, c[2]], nome, S.m > 0.5 ? 0.7 : -0.4, S.k, 'center');
    });
  },

  // ---- Monitor ----
  /** La misura di adesso dentro la nebbia di come va di solito, con l'aurora che le cade sotto; una colonna rossa dove non è arrivata risposta. */
  andamento(q, S, { valori, base, vario, scorre = 0 }) {
    const N = 96, v = valori.slice(-N), tetto = Math.max(20, ...v.map((x) => x ?? 0), (base ?? 0) * 2.1), H = (x: number) => 0.04 + 0.8 * cl(x / tetto);
    if (base !== undefined) {
      const d = dadi(5), largo = Math.max(vario ?? 0, base * 0.04) * 3;
      for (let i = 0; i < 700; i++) {
        const g = (d() + d() + d() - 1.5) / 1.5;
        grano(q, d() * 2 - 1, H(Math.max(0, base + g * largo)), 0.1 + 0.45 * (d() - 0.5), 0.6 * (1 - Math.abs(g)), -0.35, d());
      }
    }
    let p: P3 | null = null;
    v.forEach((x, i) => {
      const qx = mix(-0.96, 0.96, (N - v.length + i - scorre) / (N - 1));
      if (x === null) {
        aurora(q, [qx, 0, 0.1], [qx, 0, 0.12], 0.44, 34, 1.6, 1, S.t, i);
        p = null;
        return;
      }
      const c: P3 = [qx, H(x), 0.1], fuori = base !== undefined && x - base > Math.max(vario ?? 0, base * 0.04) * 4;
      if (p) q.seg(p, c, 3, 1.1, fuori ? 0.68 : 0.1, 1.2);
      else q.p(...c, 1.1, 0.1, 1.2);
      for (let j = 0; j < 9; j++) {
        const s = (valori.length - v.length + i) * 41 + j * 3, k = caso(s) ** 1.6;
        grano(q, qx + 0.02 * (caso(s + 1) - 0.5), c[1] * (1 - k), 0.1 + 0.05 * (caso(s + 2) - 0.5), (fuori ? 1.8 : 0.9) * (1 - k), fuori ? 0.68 : -0.45, caso(s + 9));
      }
      p = c;
    });
    if (p) q.astro(...(p as P3), 0.8, 0.3, 0.08);
  },

  // ---- Guida ----
  /** Una strada che sale serpeggiando: una stella per articolo, e la polvere che va piano verso la prossima da leggere. */
  strada(q, S, { passi, prossimo }) {
    const n = passi.length, ora = passi.indexOf(false), qui = ora < 0 ? 1 : (ora + 0.5) / n;
    const via = (u: number): P3 => {
      const g = 7 * u + 0.9;
      return [mix(0.8, 0.5, u) * Math.sin(g), 0.02 + 0.32 * u, mix(0.96, -0.86, u) + 0.07 * Math.sin(2 * g)];
    };
    // Mentre la stella si apre la strada si disegna, da davanti fino in fondo: con la radice non corre tutta all’inizio.
    const nata = (u: number) => cl(9 * (1.12 - 1.5 * Math.sqrt(1 - S.k) - u));
    for (let i = 0; i < 2100; i++) {
      const u = giro(caso(i) + S.t * (0.01 + 0.012 * caso(i + 3000))), fatta = u < qui, l = nata(u) * Math.min(1, 14 * u, 25 - 25 * u);
      if (!l || (!fatta && caso(i + 5000) > 0.45)) continue;
      // Fitta in mezzo e sempre più rada ai lati: una strada senza bordi.
      const [x, y, z] = via(u), k = caso(i + 1000) ** 2.4, r = mix(0.24, 0.1, u) * k, g = TAU * caso(i + 2000);
      grano(q, x + r * Math.cos(g), y + 0.05 * k * caso(i + 2500), z + r * Math.sin(g), (fatta ? 1.25 : 0.42) * l * (1.2 - k), fatta ? -0.45 : 0.15, caso(i + 4000));
    }
    passi.forEach((letto, i) => {
      const u = (i + 0.5) / n, c = via(u), l = nata(u) * (1 + 0.15 * Math.sin(S.t * (1 + caso(i)) + 9 * caso(i + 40)));
      if (letto) {
        corona(q, c, Math.min(0.13, 2 / n), Math.min(50, 600 / n), l, -0.45, i + 1, 1);
        lume(q, c, 1.3 * l, -0.45, Math.min(0.15, 2 / n));
      } else if (i !== ora) q.p(...c, 0.95 * l, 0.2, 2.5 + 0.7 * caso(i + 80));
      else {
        corona(q, c, 0.26 + 0.04 * Math.sin(S.t * 1.6), 260, (1.2 + 0.4 * Math.sin(S.t * 1.6)) * nata(u), -0.3, 5, 0.8);
        q.astro(...c, 1.4 * l, 0.3, 0.2);
        if (!prossimo) return;
        // Il titolo sta dentro la curva più vicina (sono a 0,1, 0,55 e 1 della strada), lontano dalle stelle; solo con il cielo basso (telefono girato) tre righe coprono un pezzetto di strada.
        const v = c[0] > 0 ? -1 : 1, [, y, z] = via(u < 0.32 ? 0.1 : u < 0.77 ? 0.55 : 1);
        S.scrivi([c[0] + 0.35 * v, y - 0.3, z], aCapo(prossimo, prossimo.length > 57 ? 3 : prossimo.length > 24 ? 2 : 1), 0.3, nata(u), v > 0 ? 'left' : 'right');
      }
    });
  },

  // ---- Inventario ----
  /** Il foglio Excel, riga per riga. */
  righe(q, S) {
    const d = dadi(3);
    for (let r = 0; r < 7; r++) {
      const z = lungo(r, 7, 0.72), adesso = Math.floor(S.t * 1.1) % 7 === r;
      for (let x = -0.86; x < 0.7; ) {
        const l = Math.min(0.86 - x, 0.09 + d() * 0.16), n = Math.round(34 * (0.3 + 4 * l));
        for (let i = 0; i < n; i++) grano(q, x + l * d(), 0.02 + 0.05 * d(), z + 0.05 * (d() - 0.5), adesso ? 2.4 : 0.95, -0.4, d());
        x += l + 0.06;
      }
    }
  },
  /** Le stanze del foglio di notte: accese quelle con dei PC, e ogni PC è una stella. */
  piano(q, S, { stanze, qui }) {
    const v = stanze.slice(0, 16), perLato = Math.max(1, Math.ceil(v.length / 2)), a = 1.86 / perLato, fitto = Math.min(1, 8 / v.length);
    if (v.length) for (const z of [0.12, -0.12]) filo(q, tra([-0.93, 0.01, z], [0.93, 0.01, z]), 110, 0.7, 0.2, 3, 0.02);
    v.forEach(({ nome, pc }, k) => {
      const x = -0.93 + ((k % perLato) + 0.5) * a, z = k < perLato ? -0.525 : 0.525, w = a / 2 - 0.02, b = 0.38, mia = k === qui, t = mia ? 0.35 : -0.3, l = mia ? 1.5 : pc ? 1 : 0.35;
      const giri = (u: number) => {
        const s = u * 4, e = giro(s), c = [[-w, -b], [w, -b], [w, b], [-w, b]], i = Math.floor(s) % 4, [x0, z0] = c[i], [x1, z1] = c[(i + 1) % 4];
        return [x + mix(x0, x1, e), 0.01, z + mix(z0, z1, e)];
      };
      for (let j = 0, n = Math.round((110 + 130 * w) * fitto); j < n; j++) {
        const s = k * 457 + j * 3, c = giri((j + caso(s)) / n), h = caso(s + 1) ** 1.8;
        grano(q, c[0], 0.15 * h, c[2], 1.5 * l * (1 - h) + 0.1, t, caso(s + 2));
        if (j < 90 * fitto) grano(q, x + 1.9 * w * (caso(s + 11) - 0.5), 0.01, z + 1.9 * b * (caso(s + 12) - 0.5), 0.75 * l, t, caso(s + 13));
      }
      for (let i = 0; i < Math.min(pc, 8); i++) {
        const px = x + (hash(k * 31 + i) - 0.5) * w * 1.5, pz = z + (hash(k * 17 + i * 5 + 3) - 0.5) * b * 1.5;
        q.seg([px, 0.04, pz], [px, 0.34, pz], fitto < 1 ? 8 : 16, 1.3, t, 1.3, (u) => (1 - u) ** 1.4);
        lume(q, [px, 0.04, pz], 0.9, t, 0.07);
      }
      if (mia) q.cerchio([x, 0.01, z], 0.05 + 0.25 * giro(S.t * 0.7), 40, 1.4 * (1 - giro(S.t * 0.7)), 0.35, 1.2);
      if (v.length < 11 || mia) S.scrivi([x, 0, z + b - 0.05], [nome || 'senza stanza', `${pc} PC`], mia ? 0.4 : -0.2, S.k, 'center');
    });
  },

  // ---- Trasferimento ----
  /** Lettura, copia, controllo, ritorno: ogni file è una nuvoletta di polvere, e quando è fatto ci si accende dentro una stella. */
  convoglio(q, S, { fase, parte, corre, male = 0 }) {
    const T = corre ? S.t : 0;
    const file = (p: P3, a: number, l: number, t: number, fatto: boolean, i: number, n = 34) => {
      for (let j = 0; j < n; j++) {
        const s = i * 149 + j * 4;
        grano(q, p[0] + a * (caso(s) - 0.5), p[1] + a * (caso(s + 1) - 0.5), p[2] + a * (caso(s + 2) - 0.5), (fatto ? 1.3 : 0.55) * l, t, caso(s + 3));
      }
      if (fatto) lume(q, p, 0.75 * l, t, a * 0.55);
    };
    if (fase === 0 || fase === 3)
      for (let i = 0; i < 28; i++) {
        const fatto = i < parte * 28, adesso = corre && Math.floor(parte * 28) === i;
        file([-0.8 + (i % 7) * 0.265, 0.09 + (fase === 3 && !fatto ? 0.3 : 0), -0.72 + Math.floor(i / 7) * 0.48], 0.15, adesso ? 2.4 : 1, fatto ? -0.55 : 0.2, fatto, i);
      }
    if (fase === 0 && corre) aurora(q, [Math.sin(T * 0.9), 0, -0.92], [Math.sin(T * 0.9), 0, 0.92], 0.4, 330, 0.7, -0.6, T);
    if (fase === 1) {
      massa(q, [0, 0.01, 0], [1.5, 0.38, 0.72], 900, 0.55, 0.15, 2);
      massa(q, [0.86, 0.09, 0], [0.2, 0.22, 0.4], 200, 1, 0.3, 3);
      for (const z of [-0.36, 0.36]) filo(q, tra([-0.75, 0.39, z], [0.75, 0.39, z]), 130, 1.2, 0.2, z > 0 ? 1 : 2, 0.012);
      for (let i = 0; i < 40; i++) file([-0.63 + (i % 10) * 0.14, i < 20 ? 0.1 : 0.27, i % 20 < 10 ? -0.16 : 0.16], 0.11, i < parte * 40 ? 1 : 0.5, -0.45, i < parte * 40, i, 16);
    }
    if (fase === 2) {
      const arco = (u: number) => [0.02 + 0.2 * Math.cos(Math.PI * u), 0.56 * Math.sin(Math.PI * u) ** 0.6, -0.38 * Math.cos(Math.PI * u)];
      filo(q, arco, 260, 2, -0.6, 2, 0.02);
      lume(q, arco(0.5), 1.1, -0.4, 0.1);
      aurora(q, [0.2, 0, -0.34], [-0.16, 0, 0.34], 0.42, 520, 0.8, -0.6, T, 2);
      for (let i = 0; i < 9; i++) {
        const k = giro(T * 0.14 + i / 9), rotto = i < Math.min(3, male) && k > 0.52, x = mix(-1, 1, k), via = rotto ? (k - 0.52) / 0.48 : 0;
        file([x - via * 0.3 * k, 0.12, via * 0.85], 0.16, (rotto ? 1.5 : 1.1) * Math.min(1, k * 9, (1 - k) * 9), rotto ? 0.95 : k > 0.5 ? -0.6 : 0.2, k > 0.5, i, 60);
      }
    }
  },
};

export function disegna(q: Nuvola, S: Stato, d: Disegno): void {
  (FA[d.tipo] as (q: Nuvola, S: Stato, d: Disegno) => void)(q, S, d);
}
