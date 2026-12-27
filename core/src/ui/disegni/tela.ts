import type { Severity } from '../../engine';
import { cl, giro, hash, mix, sm, TAU } from '../cielo/lib';

// Gli attrezzi dei disegni delle sezioni: polvere, stelle, fili e parole su una tela larga sempre 360 punti, che poi si allarga
// con la pagina. I colori sono quelli del tema; i segni dei giudizi sono le stelle di Polaris (cielo/segno.tsx).

export const LARGA = 360;
/** Il giudizio di una stella: quelli del motore, più «no» per quello che non si sa. */
export type Segno = 'ok' | 'info' | 'warn' | 'crit' | 'no';
/** I colori del tema: le parole (t1, t2, t3), l'accento, i giudizi e il fondo. */
export type Tinta = Segno | 't1' | 't2' | 't3' | 'acc' | 'fondo';
export type Colori = Record<Tinta, string>;
const VARIABILI: Colori = { t1: '--text', t2: '--text-2', t3: '--text-3', acc: '--accent', ok: '--ok', info: '--info', warn: '--warn', crit: '--crit', no: '--unknown', fondo: '--bg' };

export const segnoDi = (s?: Severity): Segno => (!s || s === 'unknown' ? 'no' : s);
const PESO: Record<Segno, number> = { ok: 0, no: 1, info: 2, warn: 3, crit: 4 };
export const peggiore = (v: readonly Segno[]) => v.reduce<Segno>((a, b) => (PESO[b] > PESO[a] ? b : a), 'ok');

export function coloriDelTema(): Colori {
  const s = getComputedStyle(document.documentElement);
  return Object.fromEntries(Object.entries(VARIABILI).map(([k, v]) => [k, s.getPropertyValue(v).trim()])) as Colori;
}

/** Il bagliore di un colore, dipinto una volta sola. */
const bagliori: Record<string, HTMLCanvasElement> = {};
function bagliore(col: string): HTMLCanvasElement {
  if (bagliori[col]) return bagliori[col];
  const s = document.createElement('canvas');
  s.width = s.height = 64;
  const c = s.getContext('2d')!, g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [k, a] of [[0, 'ff'], [0.25, '88'], [0.6, '22'], [1, '00']] as const) g.addColorStop(k, col + a);
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return (bagliori[col] = s);
}
/** La stella a quattro punte, col centro nell'origine e larga 24. */
let quattro: Path2D | undefined;
const QUATTRO = () => (quattro ??= new Path2D('M0-12C.6-4 4-.6 12 0 4 .6.6 4 0 12-.6 4-4 .6-12 0-4-.6-.6-4 0-12Z'));

// ---------------------------------------------------------------- Le strade su cui corre la polvere: da 0 a 1

export type P = readonly [x: number, y: number];
export type Strada = (k: number) => P;
export const retta = (a: P, b: P): Strada => (k) => [mix(a[0], b[0], k), mix(a[1], b[1], k)];
export const curva = (a: P, m: P, b: P): Strada => (k) => [mix(mix(a[0], m[0], k), mix(m[0], b[0], k), k), mix(mix(a[1], m[1], k), mix(m[1], b[1], k), k)];
export const arco = (x: number, y: number, r: number, da = 0, a = 360, ry = r): Strada => (k) => {
  const g = (mix(da, a, k) * Math.PI) / 180;
  return [x + r * Math.cos(g), y + ry * Math.sin(g)];
};
export const spezzata = (...p: P[]): Strada => (k) => {
  const v = k * (p.length - 1), j = Math.min(p.length - 2, Math.floor(v));
  return [mix(p[j][0], p[j + 1][0], v - j), mix(p[j][1], p[j + 1][1], v - j)];
};

interface Filo {
  col?: Tinta;
  a?: number;
  r?: number;
  /** Quante volte al secondo la polvere fa tutta la strada. */
  corre?: number;
  trema?: number;
  seme?: number;
}
interface Testo {
  /** Corpo e peso. */
  d?: number;
  p?: number;
  col?: Tinta;
  al?: CanvasTextAlign;
  /** Il carattere dei numeri grandi. */
  grande?: boolean;
  /** Quanto può essere largo: quello che non ci sta si accorcia con «…». */
  max?: number;
}

export class Tela {
  /** I secondi passati. */
  t = 0;
  /** I colori, e se il fondo è scuro. */
  K!: Colori;
  notte = true;
  constructor(readonly c: CanvasRenderingContext2D) {}

  grano(x: number, y: number, r: number, col: Tinta, a = 1) {
    const c = this.c;
    c.globalAlpha = cl(a);
    c.fillStyle = this.K[col];
    if (r < 0.7) return c.fillRect(x - r, y - r, 2 * r, 2 * r);
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
  }
  luce(x: number, y: number, r: number, col: Tinta, a = 1) {
    this.c.globalAlpha = cl(a * (this.notte ? 1 : 0.28));
    this.c.drawImage(bagliore(this.K[col]), x - r, y - r, 2 * r, 2 * r);
  }
  /** Grani lungo una strada. */
  filo(f: Strada, n: number, { col = 'ok', a = 0.7, r = 1, corre = 0, trema = 0, seme = 1 }: Filo = {}) {
    for (let i = 0; i < n; i++) {
      const k = giro((i + 0.5) / n + corre * this.t), [x, y] = f(k), s = 0.62 + 0.38 * Math.sin(this.t * 1.6 + hash(i + seme * 97) * TAU);
      this.grano(x + (hash(i * 3 + seme) - 0.5) * trema, y + (hash(i * 5 + seme * 7) - 0.5) * trema, r * (0.7 + 0.6 * hash(i + seme)), col, a * s * (corre ? sm(k * 9) * sm((1 - k) * 9) : 1));
    }
  }
  /** Una fila di punti ferma, come i fili delle costellazioni. */
  punti(f: Strada, n: number, col: Tinta = 'ok', a = 0.55, r = 0.9) {
    for (let i = 0; i < n; i++) this.grano(...f((i + 0.5) / n), r, col, a);
  }
  /** Una nuvola di polvere. */
  nube(x: number, y: number, rx: number, ry: number, n: number, col: Tinta = 'ok', a = 0.5, seme = 1) {
    for (let i = 0; i < n; i++) {
      const g = hash(i + seme * 13) * TAU + this.t * 0.03, d = hash(i * 7 + seme) ** 0.7, s = 0.55 + 0.45 * Math.sin(this.t * (0.7 + hash(i + 3)) + i);
      this.grano(x + rx * d * Math.cos(g), y + ry * d * Math.sin(g), 0.5 + 0.7 * hash(i * 11 + seme), col, a * s * (1 - 0.6 * d));
    }
  }
  /** Un disco di grani, come un girasole. */
  disco(x: number, y: number, r: number, n: number, col: Tinta = 'ok', a = 0.7, g = 0.9, gira = 0.02) {
    for (let i = 0; i < n; i++) {
      const d = r * Math.sqrt((i + 0.5) / n), v = i * 2.39996 + this.t * gira;
      this.grano(x + d * Math.cos(v), y + d * Math.sin(v), g, col, a * (0.7 + 0.3 * Math.sin(this.t * 1.3 + i * 1.7)));
    }
  }
  /** Onde che si allargano: qualcuno parla. */
  onde(x: number, y: number, r: number, col: Tinta = 'ok', a = 0.7) {
    for (let i = 0; i < 3; i++) {
      const k = giro(this.t * 0.22 + i / 3);
      this.punti(arco(x, y, 6 + (r - 6) * k), Math.round(18 + 34 * k), col, a * (1 - k) * sm(k * 6), 0.95);
    }
  }
  /** La stella di un giudizio: quattro punte se sta bene, tonda se vuole attenzione, piena se è un problema, anello se non si sa. */
  stella(x: number, y: number, r: number, s: Segno = 'ok') {
    const c = this.c, p = 0.92 + 0.08 * Math.sin(this.t * 2.1 + x + y);
    if (s === 'no') return this.punti(arco(x, y, r * 0.62, this.t * 6, 360 + this.t * 6), Math.max(8, Math.round(r * 1.05)), 'no', 0.95, 1);
    this.luce(x, y, r * (r < 11 ? 2.1 : 2.6) * p, s, 0.55);
    c.save();
    c.translate(x, y);
    c.globalAlpha = 1;
    c.fillStyle = c.strokeStyle = this.K[s];
    c.lineCap = 'round';
    const tondo = (q: number, qx = 0, qy = 0) => (c.beginPath(), c.arc(qx, qy, q, 0, TAU), c.fill());
    if (s === 'crit') tondo(r * 0.62 * p);
    else if (s === 'warn') {
      tondo(r * 0.44);
      c.lineWidth = Math.max(1.1, r * 0.13);
      c.beginPath();
      for (let g = 0; g < TAU - 0.1; g += TAU / 4) c.moveTo(r * 0.72 * Math.cos(g), r * 0.72 * Math.sin(g)), c.lineTo(r * 0.94 * p * Math.cos(g), r * 0.94 * p * Math.sin(g));
      c.stroke();
    } else {
      c.scale((r / 12) * p, (r / 12) * p);
      c.fill(QUATTRO());
      if (s === 'info') tondo(2, 7.5, -7.5);
    }
    c.restore();
  }
  /** Parole con un alone del colore del fondo, così la polvere non le copre. */
  testo(s: string, x: number, y: number, { d = 13, p = 500, col = 't1', al = 'center', grande, max }: Testo = {}) {
    const c = this.c;
    c.font = `${p} ${d}px ${grande ? "'Saira Variable', " : ''}'Inter Variable', system-ui, sans-serif`;
    c.textAlign = al;
    c.textBaseline = 'middle';
    c.globalAlpha = 1;
    if (max && c.measureText(s).width > max) {
      while (s.length > 1 && c.measureText(`${s}…`).width > max) s = s.slice(0, -1).trimEnd();
      s += '…';
    }
    c.lineJoin = 'round';
    c.lineWidth = 3.5;
    c.strokeStyle = this.K.fondo;
    c.strokeText(s, x, y);
    c.fillStyle = this.K[col];
    c.fillText(s, x, y);
  }
  /** Un nome e, sotto, che cosa se ne sa. */
  nome(a: string, b: string, x: number, y: number, { col = 't2', al, max }: Pick<Testo, 'col' | 'al' | 'max'> = {}) {
    this.testo(a, x, y, { p: 600, al, max });
    if (b) this.testo(b, x, y + 16, { d: 12.5, col, al, max });
  }
  /** Come `testo`, ma quello che non ci sta va a capo, una volta sola. */
  righe(s: string, x: number, y: number, o: Testo & { d: number; max: number }) {
    this.c.font = `${o.p ?? 500} ${o.d}px 'Inter Variable', system-ui, sans-serif`;
    const sta = (r: string) => this.c.measureText(r).width <= o.max, v = s.split(' ');
    let prima = v.shift()!;
    while (v.length && sta(`${prima} ${v[0]}`)) prima += ` ${v.shift()}`;
    this.testo(prima, x, y, o);
    if (v.length) this.testo(v.join(' '), x, y + o.d + 2.5, o);
  }
  numero(s: string, x: number, y: number, col: Tinta = 't1') {
    this.testo(s, x, y, { d: 30, p: 300, col, grande: true });
  }

  // Le figure che tornano in più disegni.
  portatile(x: number, y: number, s: number, col: Tinta, a = 0.85) {
    this.punti(spezzata([x - 20 * s, y + 9 * s], [x - 20 * s, y - 17 * s], [x + 20 * s, y - 17 * s], [x + 20 * s, y + 9 * s]), Math.round(34 * Math.sqrt(s) + 6), col, a);
    this.punti(retta([x - 28 * s, y + 13 * s], [x + 28 * s, y + 13 * s]), Math.round(20 * Math.sqrt(s) + 4), col, a);
  }
  lucchetto(x: number, y: number, r: number, chiuso: boolean, col: Tinta) {
    this.luce(x, y + r * 0.4, r * 2.2, col, 0.45);
    this.disco(x, y + r * 0.45, r * 0.95, 46, col, 0.95, 1.1, 0);
    this.punti(arco(x + (chiuso ? 0 : r * 0.7), y - r * (chiuso ? 0.42 : 0.62), r * 0.62, -180, 0, r * 0.8), 13, col, 0.95, 1.1);
  }
  casa(x: number, y: number, col: Tinta = 'ok') {
    this.punti(spezzata([x - 27, y + 22], [x - 27, y - 4], [x, y - 27], [x + 27, y - 4], [x + 27, y + 22], [x - 27, y + 22]), 50, col, 0.85);
  }
}
