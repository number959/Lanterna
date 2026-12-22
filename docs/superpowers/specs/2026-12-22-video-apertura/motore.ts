// Il motore dei trenta video: gli stessi granelli di luce fanno la scena del film e poi diventano la stella STARNET.
import { STAR_LEFT } from '../../../../core/src/ui/brand-paths';
import { polvere, semina } from '../../../../core/src/ui/cielo/corpi';
import { FIGURE } from '../../../../core/src/ui/cielo/figure';
import { cl, dadi, hash, mix, sm, TAU, type P3 } from '../../../../core/src/ui/cielo/lib';
import { nomi, Nuvola, type Scena } from '../../../../core/src/ui/cielo/luce';
export { cl, dadi, hash, mix, sm, TAU, type P3, Nuvola };

/** Quando i pezzi si uniscono (la seconda onda di Artemis comincia a salire) e quando il film è finito. */
export const U = 15.4, FINE = 23;
export const morbido = (x: number) => { x = cl(x); return x * x * x * (x * (x * 6 - 15) + 10); };
/** Va da 0 a 1 tra a e b. */
export const tra = (t: number, a: number, b: number) => sm((t - a) / (b - a));
/** Un colpo di luce che arriva a t0 e si spegne in s secondi. */
export const colpo = (t: number, t0: number, s: number, sale = 0.12) => (t < t0 - sale ? 0 : t < t0 ? (t - t0 + sale) / sale : Math.exp(-(t - t0) / s));
export const mix3 = (a: readonly number[], b: readonly number[], k: number): P3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

// ---- La stella d'arrivo: punto per punto quella della Panoramica
const GR = 0.96, fig = FIGURE.overview, P = fig.n.map((q): P3 => [q[0] * GR, q[1] * GR, q[2] * GR]);
const T: number[][] = [];
for (const [x, y, z, r] of polvere()) T.push([x * GR, y * GR, z * GR, 0.5 + 1.1 * Math.exp(-(x * x + y * y) * 7), 0.06 + 0.2 * r, 1 + 0.5 * r, r]);
fig.f.forEach(([i, j]) => {
  const A = P[i], B = P[j], lungo = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]), m = Math.round(lungo / 0.017), va = ((i < 4 ? 0.075 : 0.03) * GR) / lungo, vb = ((j < 4 ? 0.075 : 0.03) * GR) / lungo;
  for (let q = 0; q < m; q++) { const k = (q + 0.5) / m; if (k > va && k < 1 - vb) T.push([mix(A[0], B[0], k), mix(A[1], B[1], k), mix(A[2], B[2], k), 0.95, 0.1, 1.05, -1]); }
});
for (let i = 0; i < 4; i++) for (let j = 0; j < 125; j++) { const k = (j + 0.5) / 125; T.push([mix(P[8][0], P[i][0], k), mix(P[8][1], P[i][1], k), mix(P[8][2], P[i][2], k), 1.9 * ((1 - k) ** 1.7 + 0.12), 0.08, 1.3, -1]); }
// Mescolati, così ogni gruppo di indici è sparso su tutta la stella.
{ const d = dadi(5); for (let i = T.length - 1; i > 0; i--) { const j = Math.floor(d() * (i + 1)); [T[i], T[j]] = [T[j], T[i]]; } }
/** I granelli della stella, e quelli in tutto: gli altri fanno solo la scena e nell'unione si spengono. */
export const N = T.length, NT = 8200;
/** Dove finisce il granello i. */
export const meta = (i: number) => T[i % N];
/** Il granello sta nella metà sinistra del marchio? */
export const sinistra: boolean[] = [];
{ const c = document.createElement('canvas').getContext('2d')!, m = new Path2D(STAR_LEFT); for (const q of T) sinistra.push(c.isPointInPath(m, 627.2 + (q[0] / GR) * 215, 513.5 - (q[1] / GR) * 215)); }
/** Numeri a caso del granello i, sempre gli stessi: r(i, 0…7); gs(i, k) = campana. */
const CASO = new Float32Array(NT * 8);
{ const d = dadi(77); for (let i = 0; i < CASO.length; i++) CASO[i] = d(); }
export const r = (i: number, k: number) => CASO[i * 8 + k];
export const gs = (i: number, k: number) => (r(i, k) + r(i, (k + 3) & 7) + r((i * 7 + 3) % NT, k) - 1.5) / 0.75;

// ---- I nove pezzi della rete, e la punta della stella a cui appartengono
export const PEZZI: [nome: string, punta: number, quando: number][] = [['Questo PC', 3, 2.9], ['Rete', 3, 4.4], ['Router', 2, 5.9], ['Wi-Fi', 2, 7.4], ['Firewall', 1, 8.9], ['Dispositivi', 2, 10.4], ['Operatore', 0, 11.9], ['DNS', 0, 12.9], ['Internet', 0, 13.9]];

/** Quello che scrive un film per ogni granello: posto, luce, temperatura, grandezza. Grandezza negativa: gas, una macchia morbida. */
export const G = { x: 0, y: 0, z: 0, l: 1, t: 0.2, s: 1 };
/** Mezza larghezza e mezza altezza di quello che si vede all'altezza della stella, distanza e direzione di chi guarda. */
export const V = { w: 2, h: 1.5, d: 5.4, e: [0, 0, 1] as P3, alza: 0, giro: 0, vp: new Float32Array(16) };
export interface Ripresa { giro?: number; alza?: number; alto?: number; fuoco?: number; apertura?: number; guarda?: P3 }
export interface Film {
  nome: string;
  dice: string;
  /** Il secondo della fotografia nell'elenco. */
  posa: number;
  /** Comincia dal marchio STARNET, che si apre. */
  logo?: boolean;
  /** Prepara i conti del fotogramma. */
  prima?: (t: number) => void;
  /** Dove sta il granello i al tempo t, finché non diventa stella: scrive in G. */
  g: (i: number, t: number) => void;
  cam?: (t: number) => Ripresa;
  /** Altra luce. `via`: quanto resta della scena, da 1 a 0 dopo l'unione. */
  extra?: (q: Nuvola, t: number, via: number) => void;
  pezzo: (i: number, t: number) => P3;
  /** Quando parte il granello verso la stella, in secondi dopo l'unione, e quanto ci mette. */
  parte?: (i: number) => number;
  dura?: number;
  /** Di quanto gira attorno al centro mentre arriva. */
  vortice?: number;
  /** Quanto si vedono le stelle lontane. */
  cielo?: (t: number) => number;
  /** Quanto è forte la scena. */
  luce?: (t: number) => number;
  /** I pezzi non sono stelline: li disegna il film. */
  suoi?: boolean;
  /** Quanto è già accesa la stella al centro prima dell'unione. */
  cuore?: (t: number) => number;
  /** Nuvole ferme in più, disegnate dalla scheda grafica in tante pose. */
  pose?: (t: number, via: number) => Nuvola[];
}

// ---- Il cielo dietro: stelle lontane, davanti a chi guarda e un po' ai lati, perché quando ci si gira ce ne siano ancora
export const LONTANE = new Nuvola();
{ const d = dadi(7), g = Math.PI / 180; for (let i = 0; i < 5200; i++) { const a = (d() * 2 - 1) * 95 * g, b = Math.asin((d() * 2 - 1) * 0.92), R = 48 + 25 * d(), k = d(); LONTANE.p(R * Math.cos(b) * Math.sin(a), R * Math.sin(b), -R * Math.cos(b) * Math.cos(a), 0.3 + 0.7 * k * k + 4.5 * k ** 18, 0.5 * d() ** 1.4, 1.8 + 3.4 * k ** 14); } }

const PUNTE: number[][] = [];
for (const [x, y] of [[0, 1], [0.86, 0], [0, -1], [-0.86, 0]]) for (let i = 1; i < 30; i++) { const k = i / 30; PUNTE.push([x * k, y * k, 1.5 * (1 - k) ** 1.8, 1 + 1.7 * (1 - k) ** 2]); }
const astroide = (x: number, y: number) => (Math.sqrt(Math.abs(x)) + Math.sqrt(Math.abs(y))) ** 2;
for (const [x, y, , q] of semina(120, 8, (a, b) => astroide(a, b) < 0.62)) PUNTE.push([x, y, 0.75 * (1 - Math.hypot(x, y)) ** 2 * (0.4 + 0.6 * q), 1.2]);
/** Una stella sana del marchio: quattro punte sottili. Le punte restano dritte per chi guarda. */
export function stella(q: Nuvola, [x, y, z]: readonly number[], s: number, l: number, t: number, ora: number, seme = 0) {
  if (l < 0.01) return;
  const v = 1 + 0.1 * Math.sin(ora * 2.7 + seme * 9) + 0.06 * Math.sin(ora * 7.1 + seme), gr = Math.max(0.55, Math.sqrt(s)), R = 0.27 * s * (0.9 + 0.1 * v);
  const cg = Math.cos(V.giro), sg = Math.sin(V.giro), ca = Math.cos(V.alza), sa = Math.sin(V.alza);
  q.p(x, y, z, 3.4 * l * v, t, 7.5 * gr);
  for (const [a, b, c, g] of PUNTE) q.p(x + (a * cg - b * sa * sg) * R, y + b * ca * R, z - (a * sg + b * sa * cg) * R, c * l * v, t, g * gr);
}

/** Disegna il film al tempo t. `forte`: quanto è forte la musica adesso, da 0 a 1. */
export function fotogramma(F: Scena, f: Film, t: number, forte: number, scritte = true) {
  F.lato = false;
  F.misura();
  const q = F.n, w = F.w / F.h, alto0 = Math.max(3, 2.75 / w), ko = morbido((t - U) / 2.6), via = 1 - tra(t, U, U + 2.2), S = F as Scena & { espo: number; alone: number; vp: Float32Array };
  V.h = alto0 / 2; V.w = V.h * w;
  const o = f.cam?.(t) ?? {}, giro = mix(o.giro ?? 0, 0, ko), alza = mix(o.alza ?? 0, 0, ko), alto = mix(alto0 * (o.alto ?? 1), alto0, ko), fuoco = mix(o.fuoco ?? 1.8, 1.8, ko);
  V.giro = (giro * Math.PI) / 180; V.alza = (alza * Math.PI) / 180; V.d = alto * fuoco;
  V.e = [Math.cos(V.alza) * Math.sin(V.giro), Math.sin(V.alza), Math.cos(V.alza) * Math.cos(V.giro)];
  q.n = 0;
  F.t = t;
  F.cam({ guarda: mix3(o.guarda ?? [0, 0, 0], [0, 0, 0], ko), alto, giro, alza, fuoco, apertura: mix(o.apertura ?? 2, 2.4, ko), dx: 0 });
  V.vp = S.vp;
  f.prima?.(t);
  const nasce = tra(t, 0, f.logo ? 0.9 : 1.6), luce = (f.luce?.(t) ?? 1) * nasce * (0.8 + 0.45 * forte), dura = f.dura ?? 1.8, gorgo = f.vortice ?? 0;
  for (let i = 0; i < NT; i++) {
    const suo = i < N, a = T[suo ? i : i % N];
    let k = morbido((t - U - (f.parte ? f.parte(i) : 1.1 * r(i, 6))) / dura);
    // La polvere della stella tremola come nella Panoramica.
    let tl = a[3] * (a[6] < 0 ? 1 : 0.55 + 0.45 * Math.sin(t * (0.6 + a[6]) + a[6] * 40)) * (0.92 + 0.3 * forte);
    if (!suo) tl *= k >= 1 ? 0 : 0.5;
    if (k >= 1) { if (tl > 0) q.p(a[0], a[1], a[2], tl, a[4], a[5]); continue; }
    if (f.logo && t < 4.6) { const k0 = 1 - morbido((t - 1.15 - 1.1 * r(i, 6)) / 2.2); if (k0 > 0) { k = k0; if (!suo) tl = 0; } }
    G.l = 1; G.t = 0.2; G.s = 1; G.z = 0;
    f.g(i, t);
    if (k <= 0) { if (G.l > 0.003) q.p(G.x, G.y, G.z, G.l * luce, G.t, G.s); continue; }
    let x = mix(G.x, a[0], k), y = mix(G.y, a[1], k);
    if (gorgo && t > U) { const g = gorgo * (1 - k) * k * 2, c = Math.cos(g), s = Math.sin(g); [x, y] = [c * x - s * y, s * x + c * y]; }
    // Il gas si stringe e sparisce: non deve diventare un granello enorme.
    if (G.s < 0) { q.p(x, y, mix(G.z, a[2], k), G.l * luce * (1 - k) ** 2, G.t, G.s * (1 - 0.5 * k)); if (suo) q.p(x, y, mix(G.z, a[2], k), tl * k * k, a[4], a[5]); }
    else q.p(x, y, mix(G.z, a[2], k), mix(G.l * luce, tl, k) + (suo ? 0.5 * k * (1 - k) : 0), mix(G.t, a[4], k), mix(G.s, a[5], k));
  }
  f.extra?.(q, t, via * nasce);
  // Il cuore: si accende con la seconda onda, scoppia di luce e poi respira. Nel marchio dell'inizio è già acceso.
  const marchio = f.logo ? nasce * (1 - tra(t, 1.3, 3)) : 0, lampo = colpo(t, U + 2.3, 0.9, 1.5), cuore = Math.max(f.cuore?.(t) ?? 0, tra(t, U + 0.5, U + 2.4), marchio * 0.8);
  if (cuore > 0) stella(q, P[8], GR * (1.05 + 1.5 * lampo), cuore * (1.1 + 1.6 * lampo), 0.12, t, 3);
  for (let i = 4; i < 8; i++) { const a = Math.max(tra(t, U + 2, U + 3.5), marchio); if (a > 0) q.astro(P[i][0], P[i][1], P[i][2], 0.42 * a * (0.8 + 0.3 * Math.sin(t * 2 + i * 2.2)), 0.12, 0.05); }
  // I pezzi trovati: una stellina per uno, col suo nome; poi volano alla loro punta.
  const M = scritte ? nomi(F, 12) : null, da: [P3, string, number][] = [];
  PEZZI.forEach(([nome, punta, quando], i) => {
    if (t < quando - 0.1) return;
    const k = morbido((t - U - 0.12 * i) / 1.9), c = mix3(f.pezzo(i, t), P[punta], k), su = tra(t, quando - 0.1, quando + 0.25) * (1 - tra(t, U + 2.1, U + 2.9)), b = colpo(t, quando, 0.7);
    if (!f.suoi || k > 0) stella(q, c, 0.34 + 0.42 * b, su * (0.62 + 1.1 * b), -0.2, t, i);
    da.push([c, nome, su * (1 - tra(t, quando + 2.6, quando + 3.6)) * (1 - k)]);
  });
  // Le quattro punte, una a battito.
  for (let i = 0; i < 4; i++) { const t0 = U + 2.6 + 0.5 * i, a = Math.max(tra(t, t0 - 0.3, t0 + 0.15) * (1 + 1.6 * colpo(t, t0, 0.6)), marchio * 0.9); if (a > 0) stella(q, P[i], GR, a, -0.45, t, i + 8); }
  LONTANE.pose = [[S.vp, mix(f.cielo?.(t) ?? 1, 1, ko) * tra(t, 0.2, 2.2)]];
  F.fisse = [LONTANE, ...(f.pose?.(t, via * nasce) ?? [])];
  S.espo = 1 + 0.5 * lampo + 0.12 * forte;
  S.alone = 0.55 + 0.5 * lampo + 0.25 * forte;
  F.mostra();
  if (M) for (const [c, nome, a] of da) if (a > 0.03) { const p = F.dove(...c); if (p && p[0] > 8 && p[0] < F.w - 8 && p[1] > 14 && p[1] < F.h - 34) M.scrivi([p[0], p[1] + 32], [nome], 0.3, a, 'center'); }
}
