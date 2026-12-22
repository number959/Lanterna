// Il cielo: la stella STARNET resta ferma, come la Polare, e ogni pagina è una costellazione che le gira attorno.
// Le quattro stelle grandi di ogni costellazione sono le quattro risposte della pagina. Se ne tocchi una, ci voli dentro.
import { BATTITO } from '../../../../core/src/ui/apertura/regia';
import { STAR_LEFT, STAR_RIGHT } from '../../../../core/src/ui/brand-paths';
import { dadi, hash, onda, sm } from './lib.js';
import { cl, mix, Nuvola, scritta, TAU, tinta } from './luce.js';
import { CALDO } from './valori.mjs';
import { nomi } from './vivo.js';
import { DISEGNI } from './disegni.js';
import { FIGURE } from './figure.mjs';

// Un giudizio si vede da tre cose, non solo dal colore: quanto è gonfia la stella, se ha le punte, se i fili arrivano.
const MALE = { attenzione: 0.6, problema: 1 }, NERO = { ok: 300, info: 400, niente: 300, attesa: 300, attenzione: 600, problema: 800 };
const RAD = Math.PI / 180, tono = (t) => CALDO[t] ?? 0.2, d = dadi(33);
export const CASA = 9;
/** La prima punta si svela con la prima nota del finale, le altre seguono: una a battito. */
const SVELA = 0.04;

/** Punti a caso dentro una sagoma, sempre gli stessi. `dentro(x, y)` dice se il punto va bene. */
const semina = (n, seme, dentro) => {
  const g = dadi(seme), q = [];
  for (let i = 0; q.length < n && i < n * 60; i++) {
    const x = (g() * 2 - 1) * 1.3, y = g() * 2 - 1;
    if (dentro(x, y)) q.push([x, y, (g() - 0.5) * 0.2, g()]);
  }
  return q;
};
const nelPoligono = (v, x, y) => {
  let si = false;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) if (v[i][1] > y !== v[j][1] > y && x < ((v[j][0] - v[i][0]) * (y - v[i][1])) / (v[j][1] - v[i][1]) + v[i][0]) si = !si;
  return si;
};
const polveri = new Map();
/** Il pulviscolo dentro la figura. Quello di casa riempie la stella del marchio, con il suo taglio a S. */
const polvere = (id) => {
  if (!polveri.has(id)) {
    const { n, v } = FIGURE[id];
    if (id === 'panoramica') {
      const c = document.createElement('canvas').getContext('2d'), due = [new Path2D(STAR_LEFT), new Path2D(STAR_RIGHT)];
      polveri.set(id, semina(2600, 5, (x, y) => due.some((p) => c.isPointInPath(p, 627.2 + x * 215, 513.5 - y * 215))));
    } else {
      const facce = v.map((q) => q.map((i) => n[i]));
      polveri.set(id, facce.length ? semina(760, 5, (x, y) => facce.some((q) => nelPoligono(q, x, y))) : []);
    }
  }
  return polveri.get(id);
};

/** Una costellazione con la salute delle sue quattro stelle, che cambia piano. */
class Figura {
  constructor(id) {
    Object.assign(this, { id, ...FIGURE[id], m: null, t: null, l: [1, 1, 1, 1], prima: [], lampo: [1, 1, 1, 1] });
  }
  cura(info, dt, guarita) {
    const va = Math.min(1, dt * 2.8), male = info.map((c) => MALE[c.tono] ?? 0), t = info.map((c) => tono(c.tono));
    if (!this.m) (this.m = [...male]), (this.t = [...t]);
    for (let i = 0; i < 4; i++) {
      if (MALE[this.prima[i]] && !male[i]) guarita?.(i);
      this.prima[i] = info[i].tono;
      this.m[i] += (male[i] - this.m[i]) * va;
      this.t[i] += (t[i] - this.t[i]) * va;
      this.l[i] += ((info[i].tono === 'attesa' || info[i].vuota ? 0.3 : 1) - this.l[i]) * va;
      this.lampo[i] = Math.max(0, this.lampo[i] - dt * 2);
    }
  }
}

/** Dove si disegna quello che sta dentro una stella: gira le misure del disegno verso chi guarda. */
class Mondo extends Nuvola {
  constructor(vera, i) {
    super(true);
    Object.assign(this, { vera, i, c: [0, 0, 0], k: 0, fila: 0, j: 0, s: 0, luce: 1, grosso: 1, scossa: 0, m: null, pag: null, S: null });
  }
  inclina(a, b) {
    const s = this.s, sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
    this.m = [ca * s, sb * sa * s, cb * sa * s, 0, cb * s, -sb * s, -sa * s, sb * ca * s, cb * ca * s];
  }
  mondo(x, y, z) {
    const { m, c } = this;
    return [c[0] + m[0] * x + m[1] * y + m[2] * z, c[1] + m[3] * x + m[4] * y + m[5] * z, c[2] + m[6] * x + m[7] * y + m[8] * z];
  }
  p(x, y, z, l = 1, t = 0.3, s = 1) {
    const { m, c, scossa: q } = this;
    if (q > 0.01) { x += (d() - 0.5) * q * 1.6; y += (d() - 0.3) * q * 1.6; z += (d() - 0.5) * q * 1.6; }
    this.vera.p(c[0] + m[0] * x + m[1] * y + m[2] * z, c[1] + m[3] * x + m[4] * y + m[5] * z, c[2] + m[6] * x + m[7] * y + m[8] * z, l * this.luce, t, s * this.grosso);
  }
}

// Le quattro punte di una stella sana, come nel marchio, e la palla di una stella malata.
const PUNTE = [];
for (const [x, y] of [[0, 1], [0.86, 0], [0, -1], [-0.86, 0]]) for (let i = 1; i < 30; i++) { const k = i / 30; PUNTE.push([x * k, y * k, 1.5 * (1 - k) ** 1.8, 1 + 1.7 * (1 - k) ** 2]); }
for (const [x, y, , q] of semina(120, 8, (x, y) => (Math.sqrt(Math.abs(x)) + Math.sqrt(Math.abs(y))) ** 2 < 0.62)) PUNTE.push([x, y, 0.75 * (1 - Math.hypot(x, y)) ** 2 * (0.4 + 0.6 * q), 1.2]);
const VELO = semina(900, 12, (x, y) => (Math.sqrt(Math.abs(x)) + Math.sqrt(Math.abs(y))) ** 2 < 1);
const PALLA = Array.from({ length: 300 }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / 300, q = Math.sqrt(1 - y * y), g = i * 2.39996; return [q * Math.cos(g), y, q * Math.sin(g)]; });

const cifre = new Map();
/** Il numero scritto con la luce della sua stella: più è grave, più è pesante. */
const numero = (n, c, testo, peso, l, t, largo) => {
  const pronto = document.fonts?.check?.('600 40px Saira') ?? true, chiave = testo + peso + pronto;
  if (!cifre.has(chiave)) cifre.set(chiave, scritta(testo, 90, peso, 100, 2.1, 'Saira'));
  const f = cifre.get(chiave), a = Math.min(largo / f.w, 0.0052);
  for (const [x, y, w] of f) n.p(c[0] + (x - f.w / 2) * a, c[1] + (f.h / 2 - y) * a, c[2], l * (0.5 + 0.5 * w), t, 1.15);
};

// Il cielo dietro: in altezze di schermo, attorno alla stella polare.
const STELLE = new Nuvola(), VIA = new Nuvola();
{
  const g = dadi(7), R = 1.9, normale = () => g() + g() + g() - 1.5;
  for (let i = 0; i < 3000; i++) {
    const r = R * Math.sqrt(g()), a = TAU * g(), k = g();
    STELLE.p(r * Math.cos(a), r * Math.sin(a), 0, 0.12 + 0.3 * k * k + 2.2 * k ** 22, 0.5 * g() ** 1.4, 0.85 + 2.1 * k ** 16);
  }
  for (let i = 0; i < 5200; i++) {
    const u = (g() * 2 - 1) * R, v = 0.52 + 0.16 * normale() + 0.07 * Math.sin(u * 3.1), buco = Math.exp(-(((v - 0.53 - 0.05 * Math.sin(u * 5)) / 0.035) ** 2));
    if (g() > buco * 0.85) VIA.p(u, v, 0, 0.09 + 0.1 * g(), 0.1 + 0.35 * g(), 1 + g());
  }
}

export class Cielo {
  constructor(F) {
    Object.assign(this, { F, mondi: [0, 1, 2, 3].map((i) => new Mondo(F.n, i)), aperta: -1, sopra: -1, pag: null, casa: new Figura('panoramica'), ora: null, via: null, passaggio: null, h: 1, gira: 0, corre: 0, scan: null, velo: null, scintille: [], scritte: [], nomiQui: [], onRiscritta: () => {} });
    F.fisse = [VIA, STELLE];
  }
  get figura() {
    return this.pag === 'panoramica' ? this.casa : this.ora;
  }
  /** Una pagina nuova. `punta` = la punta della stella da cui si entra o a cui si torna; se no gira il cielo. */
  vai(pag, punta) {
    if (pag === this.pag) return;
    const prima = this.pag, verso = Object.keys(FIGURE).indexOf(pag) > Object.keys(FIGURE).indexOf(prima) ? 1 : -1;
    this.via = this.ora;
    this.pag = pag;
    this.aperta = -1;
    this.ora = pag === 'panoramica' ? null : new Figura(pag);
    this.passaggio = prima ? { k: 0, punta, verso, da: this.h } : null;
    this.scan = null;
    if (!prima) this.h = pag === 'panoramica' ? 1 : 0;
    this.mondi.forEach((q) => this.riscrivi(q));
  }
  /** La stella appena arrivata dall'apertura è intera: le punte dicono come stanno una alla volta, sulle quattro note di STARNET. */
  svela() {
    this.velo = 0;
    this.casa.m = [0, 0, 0, 0];
    this.casa.t = [0.2, 0.2, 0.2, 0.2];
  }
  riscrivi(q) {
    q.pag = this.pag;
    q.scossa = 1;
    q.S = { d: dadi(q.i * 7 + 3), m: null };
    if (this.figura) this.figura.lampo[q.i] = 1;
    this.onRiscritta(q.i);
  }
  /** La stessa pagina, riscritta dal raggio della stella polare. */
  rifai() {
    this.mondi.forEach((q) => (q.pag = null));
    this.scan = 0;
  }
  inquadra(o) {
    const F = this.F, grande = F.lato, centro = grande ? Math.min(F.w - 0.4 * F.h, Math.max(0.7 * F.w, this.testo + 24 + 0.36 * F.h)) : F.w / 2;
    this.C = grande ? [0, 0.14, 0] : [0, 0.17, 0];
    this.centro = grande ? [0, 0, 0] : [0, -0.02, 0];
    this.polo = grande ? [0, -1.14, 0] : [0, -1.13, 0];
    // Aperta una stella: il numero in alto, il disegno in mezzo, le altre tre in fila sotto.
    this.alto = grande ? 1.08 : 0.9;
    this.basso = grande ? -1.02 : -1;
    F.cam({ guarda: [0, 0, 0], largo: 2.9, alto: grande ? 3.3 : 2.72, giro: o * 6 * Math.sin(F.t * 0.17), alza: o * 3 * Math.sin(F.t * 0.13), fuoco: 1.8, apertura: 2.4, dx: grande ? 2 * (centro / F.w - 0.68) : 0, dy: 0 });
  }
  /** Le stelle lontane: ferme, girano piano attorno alla polare; quando cambia pagina girano in fretta e lasciano la scia. */
  sfondo(dt) {
    const F = this.F, asp = F.w / F.h, w = F.distanza, p = F.dove(...mix3(this.polo, this.centro, this.h)), px = (p[0] / F.w) * 2 - 1, py = 1 - (p[1] / F.h) * 2;
    const posa = (a) => { const c = 2 * Math.cos(a) * w, s = 2 * Math.sin(a) * w; return new Float32Array([c / asp, s, 0, 0, -s / asp, c, 0, 0, 0, 0, 0, 0, px * w, py * w, 0, w]); };
    const arco = Math.min(0.5, Math.abs(this.corre) * 0.24), n = Math.min(64, Math.ceil(arco / 0.006)), verso = Math.sign(this.corre);
    STELLE.pose = [[posa(this.gira), 1]];
    for (let j = 1; j < n; j++) STELLE.pose.push([posa(this.gira - verso * j * 0.006), 0.5 * (1 - j / n) ** 1.4]);
    VIA.pose = [[posa(this.gira), 1 - 0.5 * cl(Math.abs(this.corre))]];
  }
  /** Un fotogramma. chiedi(pag) = le quattro risposte di quella pagina, con giudizio e disegno. */
  passo(dt, chiedi, vivo) {
    const { F, mondi } = this, { n } = F, o = this.aperta, va = (s) => Math.min(1, dt * s), P = this.passaggio;
    F.nuovo();
    this.scritte.length = 0;
    this.inquadra(vivo.fermo ? 0 : 1);
    // Il passaggio da una pagina all'altra.
    let e = 1;
    const eraGira = this.gira;
    if (P) {
      P.k = Math.min(1, P.k + dt / (P.punta === undefined ? 1.15 : 0.95));
      const prima = P.e ?? 0;
      e = P.e = morbido(P.k);
      this.h = mix(P.da, this.pag === 'panoramica' ? 1 : 0, e);
      this.gira -= P.verso * (e - prima) * (P.punta === undefined ? 1.25 : 0.2);
      if (P.k >= 1) this.passaggio = this.via = null;
    }
    if (!vivo.fermo) this.gira += dt * 0.006;
    this.corre = dt > 0 ? mix(this.corre, (this.gira - eraGira) / dt, 0.5) : 0;
    if (vivo.fermo) this.corre = 0;
    this.sfondo(dt);
    this.quieto = mix(1, 0.45, Math.max(...mondi.map((q) => q.k)));
    let info = chiedi('panoramica');
    if (this.velo !== null) {
      const prima = this.velo;
      this.velo += dt;
      info = info.map((q, i) => { const t = SVELA + BATTITO * i; if (prima < t && this.velo >= t) this.casa.lampo[i] = 1; return this.velo < t ? { ...q, tono: 'ok' } : q; });
      if (this.velo > 3) this.velo = null;
    }
    this.casa.cura(info, dt, (i) => this.pag === 'panoramica' && this.velo === null && this.scoppia(i));
    this.ora?.cura(chiedi(this.ora.id), dt, (i) => this.scoppia(i));
    // Il raggio che riscrive la pagina parte dalla stella polare e fa il giro.
    if (this.scan !== null) this.raggio(dt);
    mondi.forEach((q) => {
      q.k += ((q.i === o ? 1 : 0) - q.k) * va(5.5);
      q.fila += ((o >= 0 && q.i !== o ? 1 : 0) - q.fila) * va(5.5);
      const j = o < 0 ? q.i - 1.5 : (q.i < o ? q.i : q.i - 1) - 1;
      q.j += (j - q.j) * (q.fila < 0.03 ? 1 : va(8));
      q.scossa = Math.max(0, q.scossa - dt * 2.2);
    });
    this.disegna(this.casa, mix3(this.polo, this.centro, this.h), mix(0.15, 0.96, this.h), 0, 1 - (1 - this.h) * Math.max(...mondi.map((q) => q.k)), this.pag === 'panoramica' && !P);
    const punta = (i) => this.centro.map((v, j) => v + (FIGURE.panoramica.n[i][j] ?? 0) * 0.96);
    if (this.via) P?.punta !== undefined && this.pag === 'panoramica' ? this.disegna(this.via, mix3(this.C, punta(P.punta), e), mix(1, 0.05, e), 0, 1 - e) : this.disegna(this.via, this.C, 1, -(P?.verso ?? 1) * e * 1.3, (1 - e) ** 1.5);
    if (this.ora) P?.punta !== undefined ? this.disegna(this.ora, mix3(punta(P.punta), this.C, e), mix(0.05, 1, e), 0, e) : this.disegna(this.ora, this.C, 1, (P?.verso ?? 1) * (1 - e) * 1.3, e ** 1.5, !P);
    for (const q of mondi) if (q.k > 0.02 && q.pag) this.dentro(q, chiedi(q.pag)[q.i], dt, vivo);
    this.volano(Math.min(dt, 0.034));
    F.mostra({ alone: 0.55 });
    this.nomina(chiedi, vivo, P ? e : 1);
  }
  /** Dove sta una stella della figura: al suo posto, oppure aperta in alto, oppure in fila in basso con le altre. */
  posto(f, i, O, s, a) {
    const q = f.n[i], [px, py] = this.polo, ca = Math.cos(a), sa = Math.sin(a), x = O[0] + q[0] * s - px, y = O[1] + q[1] * s - py;
    return [px + ca * x + sa * y, py - sa * x + ca * y, O[2] + (q[2] ?? 0) * s];
  }
  disegna(f, O, s, a, l, viva) {
    if (l < 0.01 || !f.m) return;
    const { F: { n, t }, mondi } = this, K = viva ? Math.max(...mondi.map((q) => q.k)) : 0, u = Math.max(0, mondi.findIndex((q) => q.k === K)), resta = l * (1 - K) ** 1.6;
    const P = f.n.map((_, i) => this.posto(f, i, O, s, a));
    if (viva && K > 0.004) {
      const c = P[u].slice(), z = 1 + 1.5 * K;
      for (let i = 0; i < P.length; i++) P[i] = P[i].map((v, j) => mix(c[j], 0, K * 0.8 * (j < 2 ? 1 : 0)) + (v - c[j]) * z);
      mondi.forEach((q, i) => {
        const su = [0, this.alto, 0], giu = [q.j * 0.93, this.basso, 0], w = 1 - q.k - q.fila;
        P[i] = P[i].map((v, j) => v * w + su[j] * q.k + giu[j] * q.fila);
      });
      // In fila le stelle restano legate: è la stessa costellazione, distesa.
      const fila = mondi.filter((q) => q.fila > 0.4).sort((x, y) => x.j - y.j);
      for (let i = 1; i < fila.length; i++) n.seg(P[fila[i - 1].i], P[fila[i].i], 60, 0.4 * K * K, 0.1, 1, (k) => (k > 0.1 && k < 0.9 ? 1 : 0));
    }
    if (f === this.figura) this.punti = P.slice(0, 4);
    // Il pulviscolo della figura.
    const casa = f.id === 'panoramica', gr = Math.max(0.6, Math.sqrt(s));
    if (resta > 0.02) for (const [x, y, z, r] of polvere(f.id)) {
      if (s < 0.3 && r > 0.22) continue;
      const q = [x, y, z];
      let ma = 0, tt = casa ? 0.06 + 0.2 * r : 0.02;
      for (let i = 0; i < 4; i++) if (f.m[i] > 0.02) {
        const v = Math.hypot(x - f.n[i][0], y - f.n[i][1]), w = f.m[i] * cl(1.25 - v / 0.62);
        if (w > ma) { ma = w; tt = mix(tt, f.t[i], cl(w * 1.6)); }
      }
      // Vicino a una stella malata il pulviscolo si sgretola e cade.
      if (ma > 0.05) { q[0] += ma * 0.1 * (hash(r * 91) - 0.5); q[1] -= ma * 0.2 * ((t * 0.12 + r * 7) % 1) * r; }
      const X = O[0] + q[0] * s - this.polo[0], Y = O[1] + q[1] * s - this.polo[1], ca = Math.cos(a), sa = Math.sin(a), cuore = casa ? 0.5 + 1.1 * Math.exp(-(x * x + y * y) * 7) : 0.3;
      n.p(this.polo[0] + ca * X + sa * Y, this.polo[1] - sa * X + ca * Y, O[2] + z * s, resta * cuore * (0.45 + 0.55 * Math.sin(t * (0.6 + r) + r * 40)) * (1 - 0.35 * ma), tt, (1 + 0.5 * r) * gr);
    }
    // I fili: si fermano poco prima delle stelle, come negli atlanti. Verso una stella malata sono strappati.
    if (resta > 0.02) f.f.forEach(([i, j], e) => {
      const A = P[i], B = P[j], lungo = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]), m = Math.max(2, Math.round(lungo / (0.017 * gr))), mi = i < 4 ? f.m[i] : 0, mj = j < 4 ? f.m[j] : 0;
      const va = (i < 4 ? 0.075 : 0.03) * s / lungo, vb = (j < 4 ? 0.075 : 0.03) * s / lungo, ta = mi && (0.13 + 0.2 * mi) * s / lungo, tb = mj && (0.13 + 0.2 * mj) * s / lungo, corre = (t * 0.2 + hash(e * 3.3)) % 1.25;
      for (let q = 0; q < m; q++) {
        const k = (q + 0.5) / m;
        if (k < va || k > 1 - vb || (k < ta && hash(q + e * 17) > 0.1) || (k > 1 - tb && hash(q + e * 17) > 0.1)) continue;
        const vicino = Math.max(mi * cl(1 - (k - ta) / 0.4), mj * cl(1 - (1 - tb - k) / 0.4)), tn = vicino > 0.02 ? mix(0.1, mi > mj ? f.t[i] : f.t[j], cl(vicino)) : 0.1;
        n.p(mix(A[0], B[0], k), mix(A[1], B[1], k), mix(A[2], B[2], k), resta * (0.85 + 2.3 * Math.exp(-(((k - corre) / 0.045) ** 2))), tn, 1.05 * gr);
      }
    });
    // Al centro della stella di casa c'è la luce, e quattro raggi che arrivano alle punte sane.
    if (casa && resta > 0.02) {
      for (let i = 0; i < 4; i++) { const fin = 1 - 0.5 * f.m[i]; n.seg(P[8], mix3(P[8], P[i], fin), Math.round(130 * Math.max(0.3, s)), 1.9 * resta, mix(0.08, f.t[i], 0.5 * f.m[i]), 1.3 * gr, (k) => (1 - k) ** 1.7 + 0.12); }
      this.stella(P[8], s * mix(1.5, 1.05, this.h), 0, 0.12, resta * mix(0.7, 1.1, this.h), 3);
    }
    if (resta > 0.02 && s > 0.3) for (let i = 4; i < f.n.length - (casa ? 1 : 0); i++) n.astro(P[i][0], P[i][1], P[i][2], resta * 0.42 * (0.8 + 0.3 * Math.sin(t * 2 + i * 2.2)), 0.12, 0.05 * s);
    for (let i = 0; i < 4; i++) this.stella(P[i], s * (viva ? mix(1, 0.62, mondi[i].fila) : 1), f.m[i], f.t[i], l * f.l[i] * (viva ? (1 - mondi[i].k) ** 2 : 1) * (1 + 1.6 * f.lampo[i]) * (viva && this.sopra === i ? 1.7 : 1), i + f.id.length);
  }
  /** Una stella: sana ha quattro punte sottili, come nel marchio; malata si gonfia, ribolle e le perde. */
  stella([x, y, z], s, m, tt, l, seme) {
    if (l < 0.02) return;
    const { n, t } = this.F, v = 1 + 0.1 * Math.sin(t * 2.7 + seme * 9) + 0.06 * Math.sin(t * 7.1 + seme), sana = cl(1 - m * 1.4), gr = Math.max(0.55, Math.sqrt(s));
    n.p(x, y, z, 3.4 * l * v, tt, 7.5 * gr);
    if (sana > 0.02) { const r = 0.27 * s * (0.9 + 0.1 * v); for (const [a, b, c, g] of PUNTE) n.p(x + a * r, y + b * r, z, c * l * sana * v, tt, g * gr); }
    if (m > 0.02) {
      const R = 0.135 * s * m * (1 + 0.05 * Math.sin(t * 3.4 + seme));
      for (let i = 0; i < PALLA.length; i++) { const [a, b, c] = PALLA[i], r = R * (0.94 + 0.2 * onda(i * 0.37 + t * 1.7)); n.p(x + a * r, y + b * r, z + c * r, 0.95 * l * m, tt, 1.3 * gr); }
      n.p(x, y, z, 1.6 * l * m, tt, 14 * m * gr);
      for (let i = 0; i < 22; i++) { const k = (t * 0.22 + hash(i + seme)) % 1, g = hash(i * 3 + seme) * TAU + k * 0.8, r = R * (1 + 1.5 * k); n.p(x + r * Math.cos(g), y + r * Math.sin(g) - 0.12 * k * k * s, z, 1.1 * l * m * (1 - k), tt, 1.3 * gr); }
    }
  }
  /** Dentro una stella: il suo valore scritto con la sua luce, e il disegno vivo di quello che misura. */
  dentro(q, c, dt, vivo) {
    const { F } = this, { S } = q, male = MALE[c.tono] ? 1 : 0, t = this.figura.t?.[q.i] ?? tono(c.tono), k = sm(q.k);
    if (S.m === null) S.m = male;
    S.m += (male - S.m) * Math.min(1, dt * 2.6);
    q.s = (F.lato ? 0.92 : 0.8) * k;
    q.c = [0, F.lato ? 0 : -0.17, 0];
    q.inclina(-0.16 + (vivo.fermo ? 0 : 0.1 * Math.sin(F.t * 0.2)), 47 * RAD);
    q.luce = 1.55 * k ** 2;
    // Sotto il disegno c'è ancora lei, distesa: un velo di luce a quattro punte.
    for (const [a, b, , r] of VELO) { const v = Math.hypot(a, b); if (v > 0.42) q.p(a * 1.75, -0.02, b * 1.75, (0.25 + 0.3 * r) * cl((v - 0.42) * 4), mix(t, 0.1, 0.6), 1.25); }
    q.grosso = 1.25;
    Object.assign(S, { t: F.t, dt, k: q.k, cliente: vivo.cliente, v: vivo.v, V: vivo.V, storia: vivo.storia, colpi: vivo.V.rosso, scrivi: (p, testo, tt, a, al = 'center') => a > 0.05 && this.scritte.push([q.mondo(...p), [testo].flat(), tt, a, al]) });
    DISEGNI[c.disegno]?.(q, S, c.dati);
    q.grosso = 1;
    if (c.disegno === 'catena' && S.m > 0.02) this.stella(q.mondo(0, 0.16, 0), 0.9 * k, S.m * (MALE[c.tono] ?? 0.6), t, k, q.i);
    if (c.breve) numero(F.n, [0, this.alto, 0], c.breve, NERO[c.tono], q.k ** 3 * 0.95, t, F.lato ? 1.9 : 1.7);
  }
  raggio(dt) {
    const { F: { n }, mondi } = this, casa = this.pag === 'panoramica', c = casa ? this.C : this.polo;
    this.scan += dt / (casa ? 1.25 : 1);
    const g = casa ? 135 * RAD - this.scan * TAU : (190 - 200 * this.scan) * RAD, dopo = (q) => { const a = Math.atan2(q[1] - c[1], q[0] - c[0]); return casa ? ((135 * RAD - a + 2 * TAU) % TAU) / TAU : (190 * RAD - ((a + TAU + 1) % TAU) + 1) / (200 * RAD); };
    this.figura.n.slice(0, 4).forEach((_, i) => { const q = mondi[i]; if (q.pag !== this.pag && this.scan > dopo(this.posto(this.figura, i, this.C, 1, 0))) this.riscrivi(q); });
    for (let j = 0; j < 16; j++) { const a = g + (casa ? 1 : 1) * j * 0.035, l = 1.7 * (1 - j / 16) ** 2.2 * (j ? 0.35 : 1); n.seg(c, [c[0] + 2.6 * Math.cos(a), c[1] + 2.6 * Math.sin(a), 0], 170, l, -0.5, 1.3, (k) => (1 - k) ** 0.7); }
    if (this.scan >= 1) { this.scan = null; mondi.forEach((q) => q.pag !== this.pag && this.riscrivi(q)); }
  }
  scoppia(i) {
    const p = this.punti?.[i];
    if (!p) return;
    for (let j = 0; j < 190; j++) { const a = d() * TAU, v = 0.15 + 0.9 * d(); this.scintille.push({ p: [...p], v: [v * Math.cos(a), v * Math.sin(a), 0.4 * (d() - 0.5)], e: 0, t: 0.8 }); }
  }
  volano(dt) {
    const v = this.scintille;
    for (let i = v.length - 1; i >= 0; i--) {
      const q = v[i];
      if ((q.e += dt) > 1.2) { v.splice(i, 1); continue; }
      for (let j = 0; j < 3; j++) q.p[j] += q.v[j] * dt * (1 - 0.6 * q.e);
      this.F.n.p(q.p[0], q.p[1], q.p[2], 2 * (1 - q.e / 1.2) ** 1.5, mix(q.t, -0.3, cl(q.e * 1.6)), 1.6);
    }
  }
  /** I nomi delle stelle, attaccati alle stelle. */
  nomina(chiedi, vivo, e) {
    const { F, mondi } = this, M = nomi(F, F.lato ? this.testo + 22 : 12), f = this.figura, info = chiedi(this.pag), K = Math.max(...mondi.map((q) => q.k)), pronti = cl((e - 0.75) * 4), c = F.c;
    this.nomiQui = [];
    for (const [p, testo, t, a, al] of this.scritte) M(p, testo, t, a, 0, -4, al);
    if (!this.punti || !f?.t) return;
    const grande = F.lato || F.w > 640;
    mondi.forEach((q, i) => {
      const p = F.dove(...this.punti[i]), chiusa = (1 - Math.max(q.k, q.fila)) * (this.velo === null ? 1 : cl((this.velo - SVELA - 0.1 - BATTITO * i) * 2.5)), righe = vivo.cliente || !info[i].breve ? [info[i].nome] : [info[i].nome, info[i].breve];
      if (!p || !info[i].nome) return;
      const r = (grande ? 24 : 16) + (grande ? 22 : 9) * f.m[i] * (q.fila > 0.5 ? 0.5 : 1);
      // Se di fianco non ci sta, il nome va sopra o sotto.
      const largo = M.larga(righe) + r + 4, stretto = f.s[i] === 'l' ? p[0] - largo < (F.lato ? this.testo + 22 : 12) : f.s[i] === 'r' && p[0] + largo > F.w - 12, lato = stretto ? (f.n[i][1] > 0 ? 't' : 'b') : f.s[i];
      const [dx, dy, al] = { r: [r, righe.length > 1 ? -4 : 5, 'left'], l: [-r, righe.length > 1 ? -4 : 5, 'right'], b: [0, r + 13, 'center'], t: [0, -r - (righe.length > 1 ? 20 : 2), 'center'] }[lato];
      this.nomiQui[i] = q.fila > 0.5 ? M([p[0], p[1] + r + 9], [info[i].nome], f.t[i], q.fila * pronti, 0, 0, 'center') : M([p[0] + dx, p[1] + dy], righe, f.t[i], chiusa * pronti, 0, 0, al);
    });
    // La stella polare riporta sempre a casa.
    const h = (1 - this.h) * (1 - K), p = F.dove(...this.polo);
    this.nomiQui[CASA] = h > 0.5 && M([p[0] + (grande ? 46 : 32), p[1] + 5], ['Panoramica'], 0.3, h * 0.8);
  }
  /** Quale stella c'è sotto il dito: da 0 a 3, CASA per la stella polare, -1 se non ce n'è. */
  tocca(x, y) {
    const { F, punti, nomiQui } = this;
    if (!punti || this.passaggio) return -1;
    let chi = -1, meno = 46;
    const guarda = (i, p) => {
      const n = nomiQui[i], v = p && Math.hypot(x - p[0], y - p[1]), sulNome = n && x > n.x - 8 && x < n.x1 + 8 && y > n.y - 20 && y < n.y + n.alto - 4;
      if (sulNome && meno > 12) (chi = i), (meno = 12);
      if (v < meno) (chi = i), (meno = v);
    };
    punti.forEach((q, i) => i !== this.aperta && guarda(i, F.dove(...q)));
    if (this.pag !== 'panoramica' && this.aperta < 0) guarda(CASA, F.dove(...this.polo));
    return chi;
  }
}
const mix3 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2] ?? 0, b[2] ?? 0, k)];
const morbido = (x) => x * x * x * (x * (x * 6 - 15) + 10);
