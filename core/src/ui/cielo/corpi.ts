import { STAR_LEFT, STAR_RIGHT } from '../brand-paths';
import { FIGURE, type PaginaId } from './figure';
import { cl, dadi, giro, hash, mix, mix3, onda, sm, TAU, type P3 } from './lib';
import type { Nuvola } from './luce';

// Il corpo di luce delle dodici costellazioni: la stessa polvere della stella STARNET. La accendono le quattro stelle della pagina, quindi
// attorno a una stella malata la nebulosa prende il suo colore. Le misure sono quelle di figure.ts.

/** Un granello: posto, caso, grandezza, luce sua, e quanta ne prende da ognuna delle quattro stelle. */
export interface Grano { x: number; y: number; z: number; r: number; s: number; l: number; w: number[] }
interface Parte {
  g: Grano[];
  /** Quanto è acceso in questo momento. Senza, tremola come la polvere della stella. */
  vita?: (g: Grano, t: number) => number;
  /** Dove si trova in questo momento, se si muove. */
  posto?: (g: Grano, t: number) => P3;
}
type Luce = (x: number, y: number, r: number) => number;
/** Quello che serve di una costellazione viva: quanto è malata ogni stella, il suo colore, quanto è accesa. */
export interface Salute { m: number[]; t: number[]; l: number[] }
/** Il Wi-Fi in diretta, come lo mostra la costellazione dell'antenna. */
export interface Aria {
  /** Quanto arriva forte il segnale, da 0 a 1: la luce delle tre bande. 0 = scollegato. */
  forza: number;
  /** Quante perle salgono insieme: la velocità del collegamento. */
  perle: number;
  /** Quante traversate fanno in un secondo: la risposta del router. */
  passo: number;
  /** Quanti invii su cento si rispediscono, e per quanto tempo su cento parla qualcun altro. */
  ripetuti: number;
  occupato: number;
}
/** Le tre bande in questo momento: quanto è accesa ognuna, e quanto sta parlando qualcun altro. */
export interface Onde { luce: number[]; ambra: number }

const gauss = (x: number, s: number) => Math.exp(-((x / s) ** 2));
const dentro = (v: P3[], x: number, y: number) => {
  let si = false;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) if (v[i][1] > y !== v[j][1] > y && x < ((v[j][0] - v[i][0]) * (y - v[i][1])) / (v[j][1] - v[i][1]) + v[i][0]) si = !si;
  return si;
};

/** Raccoglie i granelli di una figura e pesa la luce che ricevono dalle sue stelle. */
class Bozza {
  readonly d;
  readonly n: P3[];
  readonly parti: Parte[] = [];
  constructor(id: PaginaId) {
    this.d = dadi(id.length * 31 + id.charCodeAt(0));
    this.n = FIGURE[id].n;
  }
  parte(vita?: Parte['vita'], posto?: Parte['posto']) {
    this.parti.push({ g: [], vita, posto });
  }
  g(x: number, y: number, z: number, l: number, s = 1) {
    const w = this.n.slice(0, 4).map(([a, b]) => {
      const q = Math.hypot(x - a, y - b);
      return 0.8 * gauss(q, 0.3) + 0.3 * gauss(q, 0.75);
    });
    const r = this.d();
    this.parti[this.parti.length - 1].g.push({ x, y, z, r, s: s + 0.5 * r, l, w });
  }
  /** Polvere su un telo teso tra quattro angoli: a-b in alto, d-c in basso. */
  telo(a: P3, b: P3, c: P3, e: P3, n: number, l: Luce, s = 1) {
    for (let i = 0; i < n; i++) {
      const u = this.d(), v = this.d(), p = mix3(mix3(a, b, u), mix3(e, c, u), v);
      this.g(p[0], p[1], p[2] + 0.06 * (this.d() - 0.5), l(p[0], p[1], this.d()), s);
    }
  }
  /** Polvere dentro un contorno. */
  sagoma(v: P3[], n: number, l: Luce, z: (x: number, y: number) => number = () => 0, s = 1) {
    const X = v.map((q) => q[0]), Y = v.map((q) => q[1]), x0 = Math.min(...X), y0 = Math.min(...Y), dx = Math.max(...X) - x0, dy = Math.max(...Y) - y0;
    for (let i = 0, k = 0; k < n && i < n * 20; i++) {
      const x = x0 + dx * this.d(), y = y0 + dy * this.d();
      if (!dentro(v, x, y)) continue;
      const q = l(x, y, this.d());
      if (q > 0) this.g(x, y, z(x, y) + 0.12 * (this.d() - 0.5), q, s);
      k++;
    }
  }
  /** Quattro raggi dal cuore, come quelli della stella di casa. */
  raggi(c: P3, v: P3[], l: number, n = 90) {
    for (const p of v) for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, q = mix3(c, p, k); this.g(q[0], q[1], q[2], l * ((1 - k) ** 1.7 + 0.08), 1.1); }
  }
  /** La stella STARNET in piccolo, con i suoi quattro raggi: grande r attorno a c. */
  marchio(c: P3, r: number, l: number) {
    for (const [x, y, z, q] of polvere()) if (q < 0.5) this.g(c[0] + x * r, c[1] + y * r, c[2] + z * r, l * (0.55 + 1.1 * gauss(Math.hypot(x, y), 0.4)), 0.95);
    const punte = FIGURE.overview.n.map(([x, y]): P3 => [c[0] + x * r, c[1] + y * r, c[2]]);
    this.raggi(c, punte.slice(0, 4), 1.5 * l, 60);
    for (const [i, j] of FIGURE.overview.f.slice(0, 8)) for (let k = 0.02; k < 1; k += 0.045) { const p = mix3(punte[i], punte[j], k); this.g(p[0], p[1], p[2], 0.8 * l, 0.8); }
  }
  /** Una nuvola tonda, più fitta in mezzo. */
  nube(c: P3, r: number, n: number, l: number, alto = 1) {
    for (let i = 0; i < n; i++) { const g = this.d() * TAU, q = this.d() ** 1.3; this.g(c[0] + r * q * Math.cos(g), c[1] + r * alto * q * Math.sin(g), c[2] + 0.06 * (this.d() - 0.5), l * (1 - q) ** 1.2); }
  }
  /** Un nastro di polvere lungo una curva: più fitto in mezzo, sfumato ai bordi. */
  nastro(f: (k: number) => P3, n: number, largo: (k: number) => number, l: (k: number) => number, s = 1) {
    for (let i = 0; i < n; i++) {
      const k = this.d(), a = f(k), b = f(Math.min(1, k + 0.004)), c = f(Math.max(0, k - 0.004)), m = Math.hypot(b[0] - c[0], b[1] - c[1]) || 1, q = (this.d() + this.d() + this.d() - 1.5) * 1.15;
      this.g(a[0] - ((b[1] - c[1]) / m) * q * largo(k), a[1] + ((b[0] - c[0]) / m) * q * largo(k), a[2] + 0.05 * (this.d() - 0.5), l(k) * (1 - 0.6 * Math.abs(q)), s);
    }
  }
}
/** Punti a caso dentro una sagoma, sempre gli stessi: x, y, profondità, caso. */
export type Seme = [number, number, number, number];
export const semina = (n: number, seme: number, si: (x: number, y: number) => boolean): Seme[] => {
  const g = dadi(seme), q: Seme[] = [];
  for (let i = 0; q.length < n && i < n * 60; i++) {
    const x = (g() * 2 - 1) * 1.3, y = g() * 2 - 1;
    if (si(x, y)) q.push([x, y, (g() - 0.5) * 0.2, g()]);
  }
  return q;
};
let casa: Seme[] | undefined;
/** La polvere della stella STARNET: riempie la stella del marchio, con il suo taglio a S. */
export const polvere = (): Seme[] => {
  if (!casa) {
    const c = document.createElement('canvas').getContext('2d')!, due = [new Path2D(STAR_LEFT), new Path2D(STAR_RIGHT)];
    casa = semina(2600, 5, (x, y) => due.some((p) => c.isPointInPath(p, 627.2 + x * 215, 513.5 - y * 215)));
  }
  return casa;
};
/** Una linea spezzata come curva da 0 a 1. */
const lungo = (v: P3[]) => {
  const t = [0];
  for (let i = 1; i < v.length; i++) t.push(t[i - 1] + Math.hypot(v[i][0] - v[i - 1][0], v[i][1] - v[i - 1][1]));
  const tot = t[t.length - 1];
  return (k: number): P3 => {
    const q = k * tot;
    let i = 1;
    while (i < v.length - 1 && q > t[i]) i++;
    return mix3(v[i - 1], v[i], (q - t[i - 1]) / (t[i] - t[i - 1]));
  };
};

const CORPI: Partial<Record<PaginaId, (b: Bozza) => void>> = {
  // Sullo schermo c'è la stella STARNET, i tasti sono file di stelline.
  pc(b) {
    const q = b.n;
    b.parte();
    b.telo(q[0], q[1], q[4], q[5], 2000, () => 0.13);
    b.marchio([0, 0.33, -0.03], 0.42, 1);
    b.telo(q[5], q[4], q[2], q[3], 900, (_, y) => 0.1 + 0.16 * cl((y + 0.62) / 0.48));
    b.telo([-0.2, -0.47, 0.2], [0.2, -0.47, 0.2], [0.23, -0.59, 0.28], [-0.23, -0.59, 0.28], 130, () => 0.5);
    b.parte((g, t) => 0.55 + 0.45 * Math.sin(t * (0.5 + g.r) + g.r * 50));
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 15; j++) {
        const v = 0.1 + i * 0.145, u = (j + 0.5 + (i % 2) * 0.25) / 15.4, p = mix3(mix3(q[5], q[4], u), mix3(q[3], q[2], u), v);
        b.g(p[0] * 0.93, p[1], p[2], 0.8, 1.9);
      }
  },
  // Lo schermo del telefono è acceso: in mezzo la stella STARNET, sotto le file delle app.
  telefono(b) {
    b.parte();
    b.telo([-0.5, 0.8, 0], [0.5, 0.8, 0], [0.5, -0.8, 0], [-0.5, -0.8, 0], 2600, (_, y) => 0.12 + 0.12 * gauss(y - 0.22, 0.5));
    b.marchio([0, 0.24, 0.04], 0.4, 1);
    b.nube([0, 0.78, 0.1], 0.05, 60, 1.6);
    b.parte((g, t) => 0.6 + 0.4 * Math.sin(t * (0.5 + g.r) + g.r * 50));
    for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) b.nube([-0.3 + j * 0.2, -0.34 - i * 0.22, 0.06], 0.075, 80, 1.1);
  },
  // Le onde partono dalla stella in basso e si allargano.
  wifi(b) {
    b.parte((g, t) => 0.34 + 1.1 * gauss(giro(Math.hypot(g.x, g.y + 0.72) / 1.5 - t * 0.16 + 0.5) - 0.5, 0.13));
    for (const [r, n] of [[0.5, 620], [0.92, 1150], [1.35, 1700]]) {
      const da = (140 * Math.PI) / 180, a = (40 * Math.PI) / 180;
      b.nastro((k) => [r * Math.cos(mix(da, a, k)), -0.72 + r * Math.sin(mix(da, a, k)), 0.1 - 0.1 * r], n, () => 0.06 + 0.03 * r, (k) => 0.95 * sm(k * 7) * sm((1 - k) * 7));
    }
    b.parte();
    for (let i = 0; i < 260; i++) {
      const g = b.d() * TAU, r = 0.2 * b.d() ** 1.4;
      b.g(r * Math.cos(g), -0.72 + r * Math.sin(g), 0.2, 0.7 * (1 - r / 0.2));
    }
  },
  // La casa è accesa da dentro: porta e finestre.
  lan(b) {
    const q = b.n;
    b.parte();
    b.sagoma([q[4], q[0], q[1]], 1300, (x, y) => 0.16 + 0.7 * gauss(Math.hypot(x, y - 0.42), 0.26));
    b.sagoma([q[6], q[5], q[2], q[3]], 1900, (x, y) => (Math.abs(x) < 0.2 && y < -0.18 ? 0 : 0.12 + 0.34 * gauss(Math.hypot(x, y + 0.45), 0.42)));
    b.parte((g, t) => 0.8 + 0.2 * Math.sin(t * 0.9 + g.r * 20));
    b.telo([-0.165, -0.22, 0.05], [0.165, -0.22, 0.05], [0.165, -0.71, 0.1], [-0.165, -0.71, 0.1], 520, (x, y) => 0.4 + 1.1 * gauss(Math.hypot(x, y + 0.5), 0.2));
    b.nube([0, -0.79, 0.25], 0.42, 260, 0.6, 0.16);
    for (const x of [-0.44, 0.44]) for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.nube([x + i * 0.062, -0.2 + j * 0.062, 0.05], 0.062, 60, 1.5);
  },
  // Il mondo gira piano attorno al suo cuore; i raggi arrivano alle quattro stelle.
  internet(b) {
    b.parte((g, t) => { const z = Math.sqrt(1 - g.y * g.y) * Math.sin(Math.atan2(g.z, g.x) + t * 0.12); return (z > 0 ? 1 : 0.35) * (0.75 + 0.25 * Math.sin(t * (0.6 + g.r) + g.r * 40)); }, (g, t) => { const a = Math.atan2(g.z, g.x) + t * 0.12, q = Math.hypot(g.x, g.z); return [q * Math.cos(a), g.y, q * Math.sin(a)]; });
    for (let i = 0; i < 2900; i++) { const y = 2 * b.d() - 1, q = Math.sqrt(1 - y * y), g = b.d() * TAU, X = q * Math.cos(g), Z = q * Math.sin(g); b.g(0.83 * X, 0.83 * y, 0.83 * Z, 0.2 + 1.1 * sm((onda(X * 1.7 + 9) + onda(y * 2.3 + Z * 1.6 + 40)) * 1.6 - 1.2)); }
    b.parte();
    b.nube([0, 0, 0], 0.55, 620, 1.1);
    b.raggi([0, 0, 0], b.n.slice(0, 4), 1.2);
  },
  // Lo scudo è bombato e porta la stella STARNET; il suo cuore è la stella della cifratura.
  router(b) {
    const q = b.n, v = [0, 4, 1, 5, 6, 2, 7, 8].map((i) => q[i]);
    b.parte();
    b.sagoma(v, 2600, (x) => (x > 0 ? 0.24 : 0.13), (x, y) => 0.26 * (1 - x * x - y * y));
    b.marchio([0, 0.14, 0.24], 0.54, 0.95);
  },
  // L'armadio: ripiani di macchine, con le spie che lampeggiano.
  infra(b) {
    const q = b.n, W = 0.52;
    b.parte();
    for (let i = 0; i < 12; i++) { const y = 0.7 - i * 0.1185; b.telo([-W + 0.03, y, 0.1], [W - 0.03, y, 0.1], [W - 0.03, y - 0.082, 0.1], [-W + 0.03, y - 0.082, 0.1], 190, (x) => 0.16 + 0.75 * gauss(x + 0.12, 0.3), 0.95); }
    b.telo(q[4], q[9], q[10], q[3], 520, () => 0.16);
    b.telo(q[8], q[9], q[4], q[0], 260, () => 0.3);
    b.parte((g, t) => (hash(Math.floor(t * (1.5 + 3 * g.r) + g.r * 90)) > 0.35 ? 1 : 0.25));
    for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) b.g(0.22 + j * 0.055, 0.7 - i * 0.1185 - 0.041, 0.12, 1.5, 2.4);
  },
  // La spunta è la scia di una stella cadente.
  plan(b) {
    const f = lungo([0, 4, 1, 5, 2, 6, 3].map((i) => b.n[i]));
    b.parte((g, t) => 0.55 + 1.1 * gauss(giro((g.x + g.y * 0.35 + 1.1) / 2.6 - t * 0.14 + 0.5) - 0.5, 0.12));
    b.nastro(f, 3000, (k) => 0.03 + 0.11 * Math.sin(Math.PI * k) ** 0.8, (k) => 0.35 + 0.65 * k);
  },
  // Sotto il battito scende un'aurora.
  monitor(b) {
    const v = [4, 5, 0, 6, 1, 7, 2, 8, 3, 9, 10].map((i) => b.n[i]), f = lungo(v);
    b.parte((g, t) => 0.6 + 0.4 * Math.sin(g.x * 9 + t * 0.7 + 2 * Math.sin(g.x * 3 - t * 0.3)));
    for (let i = 0; i < 3300; i++) { const p = f(b.d()), k = b.d() ** 1.7; b.g(p[0], p[1] - k * (0.2 + 0.75 * cl((p[1] + 0.8) / 1.5)), 0.05 * (b.d() - 0.5), 0.85 * (1 - k) ** 1.6); }
    b.parte();
    b.nastro(f, 700, () => 0.022, () => 0.9);
  },
  // Le pagine sono righe di stelline, accese dalla piega.
  guide(b) {
    const q = b.n, curva = (a: P3, m: P3, c: P3, u: number): P3 => mix3(mix3(a, [2 * m[0] - (a[0] + c[0]) / 2, 2 * m[1] - (a[1] + c[1]) / 2, 2 * m[2] - (a[2] + c[2]) / 2], u), mix3([2 * m[0] - (a[0] + c[0]) / 2, 2 * m[1] - (a[1] + c[1]) / 2, 2 * m[2] - (a[2] + c[2]) / 2], c, u), u);
    const pagina = (s: number, u: number, v: number) => (s < 0 ? mix3(curva(q[4], q[6], q[0], u), curva(q[5], q[8], q[3], u), v) : mix3(curva(q[4], q[7], q[1], u), curva(q[5], q[9], q[2], u), v));
    b.parte();
    for (const s of [-1, 1]) for (let i = 0; i < 1250; i++) { const u = b.d(), p = pagina(s, u, b.d()); b.g(p[0], p[1], p[2], 0.12 + 0.95 * (1 - u) ** 2.6); }
    b.parte((g, t) => { const k = giro(g.r * 7 + t * 0.05); return sm(k * 5) * (1 - k); }, (g, t) => { const k = giro(g.r * 7 + t * 0.05); return [g.x * (0.3 + 1.2 * k) + 0.03 * Math.sin(k * 9 + g.r * 30), 0.3 + 0.75 * k + g.y, g.z]; });
    for (let i = 0; i < 240; i++) b.g(0.34 * (b.d() - 0.5), -0.3 * b.d(), 0.12, 1.3, 1.2);
    b.parte((g, t) => 0.7 + 0.3 * Math.sin(t * (0.5 + g.r) + g.r * 50));
    for (const s of [-1, 1]) for (let i = 0; i < 7; i++) { const fine = i === 6 ? 0.55 : 0.88; for (let u = 0.13; u < fine; u += 0.021) if (hash(i * 7.7 + Math.floor(u * 9 + s) * 3.1) > 0.12 && hash(i * 31 + Math.round(u * 48) * s) > 0.16) { const p = pagina(s, u, 0.14 + i * 0.12); b.g(p[0], p[1], p[2] + 0.01, 0.55, 1.35); } }
  },
  // Le finestre del palazzo sono accese, piano per piano.
  inventario(b) {
    const q = b.n, piani: [number, number, number][] = [[0, 4, 5], [7, 6, 1], [2, 8, 9], [11, 10, 12], [13, 14, 3]];
    b.parte();
    b.telo(q[0], q[4], q[14], q[13], 700, () => 0.08);
    b.telo(q[4], q[5], q[3], q[14], 700, () => 0.15);
    b.parte((g, t) => 0.75 + 0.25 * Math.sin(t * (0.3 + g.r * 0.5) + g.r * 40));
    for (let i = 0; i < 4; i++)
      for (const [a, c] of [[0, 1], [1, 2]] as const)
        for (let j = 0; j < 4; j++) {
          const su = [q[piani[i][a]], q[piani[i][c]]], giu = [q[piani[i + 1][a]], q[piani[i + 1][c]]], u = 0.09 + j * 0.225, P = (x: number, y: number) => mix3(mix3(su[0], su[1], x), mix3(giu[0], giu[1], x), y), l = hash(i * 9 + a * 4 + j * 1.7) > 0.22 ? 1.15 : 0.16;
          b.telo(P(u, 0.26), P(u + 0.145, 0.26), P(u + 0.145, 0.76), P(u, 0.76), 42, () => l);
        }
  },
  // Il ponte di notte: i dati passano da sinistra a destra, le stelle si specchiano nell'acqua.
  trasferimento(b) {
    const q = b.n, cavo = lungo([0, 4, 1, 5, 6, 7, 2, 8, 3].map((i) => q[i]));
    b.parte();
    for (const x of [-0.56, 0.56]) { b.telo([x - 0.045, 0.7, 0], [x + 0.045, 0.7, 0], [x + 0.06, -0.7, 0], [x - 0.06, -0.7, 0], 420, (_, y) => 0.3 + 0.5 * cl((y + 0.7) / 1.4)); }
    b.nastro(cavo, 900, () => 0.018, () => 0.7);
    for (let x = -1.12; x < 1.13; x += 0.07) { let k = 0; for (let i = 0; i <= 200; i++) if (Math.abs(cavo(i / 200)[0] - x) < Math.abs(cavo(k)[0] - x)) k = i / 200; const y = cavo(k)[1]; for (let v = y; v > -0.33; v -= 0.022) b.g(x, v, 0, 0.2, 0.9); }
    b.parte((g, t) => 0.35 + 0.9 * gauss(giro(g.r * 5 - t * 0.2) - 0.5, 0.2), (g, t) => [-1.2 + 2.4 * giro((g.x + 1.2) / 2.4 + t * 0.035 * (0.7 + 0.6 * g.r)), g.y, g.z]);
    for (let i = 0; i < 900; i++) b.g(-1.2 + 2.4 * b.d(), -0.34 + 0.045 * (b.d() + b.d() - 1), 0.08, 0.85);
    b.parte((g, t) => 0.4 + 0.6 * Math.sin(g.y * 60 + t * 0.9 + 3 * Math.sin(g.x * 4 + t * 0.4)));
    for (let i = 0; i < 1300; i++) { const y = -0.56 - 0.42 * b.d() ** 1.4, x = (b.d() * 2 - 1) * 1.2; b.g(x, y, 0.1, (0.1 + 1.3 * (gauss(Math.abs(x) - 0.56, 0.06) + 0.45 * gauss(Math.abs(x) - 1.12, 0.07))) * (1 - cl((-0.56 - y) / 0.44)), 1.1); }
  },
};
const pronti = new Map<PaginaId, Parte[]>();
export const corpo = (id: PaginaId): Parte[] => {
  let q = pronti.get(id);
  if (!q) {
    const b = new Bozza(id);
    CORPI[id]?.(b);
    pronti.set(id, (q = b.parti));
  }
  return q;
};

/** Disegna il corpo di una costellazione. Vicino a una stella malata si sgretola e cade, come quello della stella di casa. */
export function accendi(n: Nuvola, id: PaginaId, f: Salute, t: number, luce: number, s: number, gr: number, gira: (x: number, y: number, z: number) => P3, onde?: Onde) {
  const st = FIGURE[id].n, parti = corpo(id);
  for (const { g: grani, vita, posto } of parti) {
    const o = grani === parti[0].g ? onde : undefined; // dell'antenna la prima parte sono le bande
    for (const g of grani) {
      if (s < 0.3 && g.r > 0.22) continue;
      let [x, y, z] = posto ? posto(g, t) : [g.x, g.y, g.z], a = g.l, b = a * (0.06 + 0.2 * g.r), ma = 0, tm = 0;
      for (let i = 0; i < 4; i++) {
        const k = g.w[i] * f.l[i];
        a += k;
        b += k * mix(0.12, f.t[i], 0.24 + 0.76 * f.m[i]);
        if (f.m[i] > 0.02) {
          const q = f.m[i] * cl(1.25 - Math.hypot(x - st[i][0], y - st[i][1]) / 0.62);
          if (q > ma) [ma, tm] = [q, f.t[i]];
        }
      }
      if (ma > 0.05) {
        x += ma * 0.1 * (hash(g.r * 91) - 0.5);
        y -= ma * 0.2 * ((t * 0.12 + g.r * 7) % 1) * g.r;
      }
      const q = gira(x, y, z), r = o ? Math.hypot(g.x, g.y + 0.72) : 0;
      n.p(
        q[0], q[1], q[2], luce * a * (vita ? vita(g, t) : 0.6 + 0.4 * Math.sin(t * (0.6 + g.r) + g.r * 40)) * (1 - 0.35 * ma) * (o ? o.luce[r < 0.71 ? 0 : r < 1.13 ? 1 : 2] : 1),
        mix(o ? mix(b / a, 0.68, 0.85 * o.ambra) : b / a, tm, cl(ma * 1.6)), g.s * gr,
      );
    }
  }
  // Ogni tanto un granello brilla con le quattro punte del marchio.
  if (s < 0.3) return;
  for (let i = 0; i < 16; i++) {
    const giri = t * (0.05 + 0.05 * hash(i * 5.1)) + hash(i * 9.7), e = Math.max(0, Math.sin(Math.PI * giro(giri))) ** 10, { g: grani } = parti[0], g = grani[Math.floor(hash(i * 3.3 + Math.floor(giri) * 7.1) * grani.length)];
    if (e < 0.03) continue;
    const q = gira(g.x, g.y, g.z);
    n.astro(q[0], q[1], q[2], luce * 0.55 * e, 0.16, 0.055 * s);
  }
}
