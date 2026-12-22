// Attrezzi comuni dei disegni.
export const TAU = Math.PI * 2;
export const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, k) => a + (b - a) * k;
export const sm = (x) => ((x = cl(x)), x * x * (3 - 2 * x));
export const out = (x) => 1 - (1 - cl(x)) ** 3;
export const hash = (i) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
export const dadi = (seme) => {
  let a = seme | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
/** Rumore morbido, da 0 a 1. */
export const onda = (x) => {
  const i = Math.floor(x);
  return mix(hash(i), hash(i + 1), sm(x - i));
};
export const onda2 = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), a = sm(x - i), b = sm(y - j);
  const h = (p, q) => hash(p * 57 + q * 113.3);
  return mix(mix(h(i, j), h(i + 1, j), a), mix(h(i, j + 1), h(i + 1, j + 1), a), b);
};
export const TIT = 'Anybody, "Arial Narrow", sans-serif';
export const TES = 'B612, Verdana, sans-serif';
export const MONO = '"B612 Mono", Consolas, monospace';

/** Il piano di disegno di un'idea: tela, misure, puntatore, tempo. */
export class Foglio {
  constructor(cv) {
    this.cv = cv;
    this.c = cv.getContext('2d');
    this.w = this.h = 1;
    // Puntatore: posizione, se è premuto, se è sopra; `fa` = secondi dall'ultimo gesto (tanti = nessuno).
    this.p = { x: 0, y: 0, giu: false, sopra: false, fa: 99 };
    this.t = 0;
  }
  misura() {
    const r = this.cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (this.cv.width !== Math.round(w * d) || this.cv.height !== Math.round(h * d)) {
      this.cv.width = Math.round(w * d);
      this.cv.height = Math.round(h * d);
    }
    const nuova = w !== this.w || h !== this.h;
    this.w = w;
    this.h = h;
    this.d = d;
    return nuova;
  }
  pulisci(colore) {
    const { c, w, h, d } = this;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.setLineDash([]);
    c.lineCap = 'butt';
    c.lineJoin = 'miter';
    if (colore) {
      c.fillStyle = colore;
      c.fillRect(0, 0, w, h);
    } else c.clearRect(0, 0, w, h);
  }
  font(s, o = {}) {
    this.c.font = `${o.i ? 'italic ' : ''}${o.w ?? 400} ${s}px ${o.f ?? TES}`;
  }
  /** Scrive: s misura, w peso, f carattere, a allineamento, b linea di base, c colore, g gira. */
  t_(testo, x, y, s = 13, o = {}) {
    const c = this.c;
    this.font(s, o);
    c.textAlign = o.a ?? 'left';
    c.textBaseline = o.b ?? 'alphabetic';
    if (o.c) c.fillStyle = o.c;
    if (o.g) {
      c.save();
      c.translate(x, y);
      c.rotate(o.g);
      c.fillText(testo, 0, 0);
      c.restore();
    } else c.fillText(testo, x, y);
  }
  largo(testo, s, o = {}) {
    this.font(s, o);
    return this.c.measureText(testo).width;
  }
  /** Va a capo entro `max` e restituisce le righe. */
  righe(testo, max, s, o = {}) {
    this.font(s, o);
    const r = [];
    let q = '';
    for (const p of testo.split(' ')) {
      const n = q ? `${q} ${p}` : p;
      if (q && this.c.measureText(n).width > max) {
        r.push(q);
        q = p;
      } else q = n;
    }
    if (q) r.push(q);
    return r;
  }
  linea(pt, colore, l = 1, chiusa) {
    const c = this.c;
    c.beginPath();
    pt.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    if (chiusa) c.closePath();
    c.strokeStyle = colore;
    c.lineWidth = l;
    c.stroke();
  }
  forma(pt, colore) {
    const c = this.c;
    c.beginPath();
    pt.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fillStyle = colore;
    c.fill();
  }
  tondo(x, y, r, colore, bordo, l = 1) {
    const c = this.c;
    c.beginPath();
    c.arc(x, y, Math.max(0, r), 0, TAU);
    if (colore) {
      c.fillStyle = colore;
      c.fill();
    }
    if (bordo) {
      c.strokeStyle = bordo;
      c.lineWidth = l;
      c.stroke();
    }
  }
  rett(x, y, w, h, colore) {
    this.c.fillStyle = colore;
    this.c.fillRect(x, y, w, h);
  }
}
/** Curva morbida per i punti dati (Catmull-Rom). */
export function curva(c, p) {
  c.moveTo(p[0][0], p[0][1]);
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], d = p[i + 1], e = p[Math.min(p.length - 1, i + 2)];
    c.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]);
  }
}
/** I fili di un cavo di rete, T568B: colore e, se è rigato, bianco sotto. */
export const FILI = [
  ['#e8730c', 1], ['#e8730c', 0], ['#12924a', 1], ['#1467b8', 0], ['#1467b8', 1], ['#12924a', 0], ['#7b4b27', 1], ['#7b4b27', 0],
];

// Suoni: un solo contesto, acceso dal primo tocco.
let audio;
export function suono() {
  if (!audio) {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return null;
    audio = new A();
  }
  if (audio.state === 'suspended') audio.resume().catch(() => {});
  return audio;
}
export function nota(f, d = 0.5, v = 0.12, tipo = 'triangle') {
  const a = suono();
  if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
  o.type = tipo;
  o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + d + 0.05);
}
