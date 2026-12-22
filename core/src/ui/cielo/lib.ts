// Conti comuni della scena.
export { dadi } from '../apertura/modelli';

export type P3 = [x: number, y: number, z: number];

export const TAU = Math.PI * 2;
export const cl = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const mix3 = (a: readonly number[], b: readonly number[], k: number): P3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2] ?? 0, b[2] ?? 0, k)];
/** La parte dopo la virgola: un tempo che gira da 0 a 1. */
export const giro = (v: number) => v - Math.floor(v);
export const sm = (x: number) => {
  const k = cl(x);
  return k * k * (3 - 2 * k);
};
/** Numero a caso tra 0 e 1, sempre lo stesso per lo stesso indice. */
export const hash = (i: number) => giro(Math.sin(i * 127.1 + 311.7) * 43758.5453);
/** Rumore morbido, da 0 a 1. */
export const onda = (x: number) => mix(hash(Math.floor(x)), hash(Math.floor(x) + 1), sm(giro(x)));
