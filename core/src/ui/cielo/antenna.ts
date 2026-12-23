import { dadi, TAU, type P3 } from './lib';

// L'antenna del Wi-Fi dentro la stella Segnale, fatta di puntini di luce: più fitti dove è più chiara. Un disco visto da sotto, col suo
// orlo, e tre onde che scendono.

/** Una superficie: il punto (a, b) del quadrato da 0 a 1 nello spazio, in quante celle va divisa, quanto è chiara lì. */
interface Superficie {
  f: (a: number, b: number) => P3;
  na: number;
  nb: number;
  trama: (a: number, b: number) => number;
  /** Fa luce da sé: non dipende dall'illuminazione. */
  accesa?: boolean;
}
/** Altezza e raggio, puntini per metro quadrato, e quanti ne restano. */
const ALTA = 2.5, LARGA = 1.05, FITTO = 2600, PUNTI = 700;
/** Da dove viene la luce: da sinistra, in alto, un po' verso chi guarda. */
const LUCE: P3 = [-0.52, 0.66, 0.54];

const disco = (y: number, verso: 1 | -1, trama: Superficie['trama'], accesa?: boolean): Superficie => ({ f: (a, b) => [LARGA * b * Math.cos(a * TAU) * verso, y, -LARGA * b * Math.sin(a * TAU)], na: 40, nb: 5, trama, accesa });
const PARTI: Superficie[] = [
  disco(ALTA, -1, (_, b) => (b > 0.94 ? 1 : b > 0.6 && b < 0.68 ? 1.8 : 0.55 - 0.2 * b), true),
  disco(ALTA + 0.24, 1, () => 0.7),
  { f: (a, b) => [LARGA * Math.cos(a * TAU), ALTA + b * 0.24, LARGA * Math.sin(a * TAU)], na: 40, nb: 1, trama: () => 0.8 },
  ...[1, 1.55, 2.1].map((r): Superficie => ({
    f: (a, b) => {
      const g = 0.35 + b * 0.62, w = a * TAU;
      return [r * Math.sin(g) * Math.cos(w), ALTA - r * Math.cos(g), r * Math.sin(g) * Math.sin(w)];
    },
    na: 28,
    nb: 3,
    trama: (_, b) => (b * 5 - Math.floor(b * 5) < 0.16 ? 0.9 : 0),
    accesa: true,
  })),
];

let fatta: number[][] | undefined;
/** I puntini, appoggiati a terra e centrati, in un cubo di lato 2: x, y, z, luce. */
export function antenna(): number[][] {
  if (fatta) return fatta;
  const punti: number[][] = [], dado = dadi(2750);
  for (const s of PARTI)
    for (let i = 0; i < s.na; i++)
      for (let j = 0; j < s.nb; j++) {
        const A = s.f(i / s.na, j / s.nb), B = s.f((i + 1) / s.na, j / s.nb), C = s.f((i + 1) / s.na, (j + 1) / s.nb), D = s.f(i / s.na, (j + 1) / s.nb);
        const u = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], v = [D[0] - B[0], D[1] - B[1], D[2] - B[2]];
        const N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...N) || 1e-9;
        const giorno = s.accesa ? 1 : 0.13 + 0.95 * Math.max(0, (N[0] * LUCE[0] + N[1] * LUCE[1] + N[2] * LUCE[2]) / l), quanti = (l / 2) * FITTO + dado();
        for (let k = 1; k <= quanti; k++) {
          const a = (i + dado()) / s.na, b = (j + dado()) / s.nb, luce = giorno * s.trama(a, b);
          if (dado() <= luce ** 0.8 * 1.05) punti.push([...s.f(a, b), Math.min(1.6, 0.45 + 0.6 * luce)]);
        }
      }
  const lati = [0, 1, 2].map((j) => punti.reduce(([a, b], p) => [Math.min(a, p[j]), Math.max(b, p[j])], [1e9, -1e9])), s = 2 / Math.max(...lati.map(([a, b]) => b - a)), passo = punti.length / PUNTI;
  fatta = [];
  for (let i = 0; i < punti.length; i += passo) {
    const p = punti[Math.floor(i)];
    fatta.push([...[0, 1, 2].map((j) => (p[j] - (lati[j][0] + lati[j][1]) / 2) * s), p[3]]);
  }
  const terra = Math.min(...fatta.map((p) => p[1]));
  for (const p of fatta) p[1] -= terra;
  return fatta;
}
