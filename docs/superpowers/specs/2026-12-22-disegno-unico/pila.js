// La pila: quattro lastre, la luce che le attraversa, i pesi che la fermano. È la stessa in ogni pagina.
import { dadi, hash, sm } from './lib.js';
import { cl, mix, Nuvola, scritta, TAU, tinta } from './luce.js';
import { CALDO } from './valori.mjs';
import { nomi } from './vivo.js';
import { DISEGNI, metti } from './disegni.js';

const L = 0.86, Y = [0.93, 0.31, -0.31, -0.93], GIRO = 38, ALZA = 23, RAD = Math.PI / 180;
// Un giudizio si vede da tre cose, non solo dal colore: quanto si piega la lastra, quanto è grosso il peso, quanta luce passa.
const PIEGA = { attenzione: 0.17, problema: 0.32 }, MASSA = { attenzione: 0.1, problema: 0.17 }, RESTA = { ok: 0.985, info: 0.97, niente: 0.97, attenzione: 0.5, problema: 0.05, attesa: 0.05 };
const NERO = { ok: 300, info: 400, niente: 300, attesa: 300, attenzione: 600, problema: 800 };
// Aperta una lastra, sta sempre in mezzo; le altre tre aspettano sotto, strette, nel loro ordine.
const STRETTA = 0.4, META = (i, o) => (o < 0 ? Y[i] : i === o ? 0.06 : -1.34 - (i < o ? i : i - 1) * 0.2);
const tono = (t) => CALDO[t] ?? 0.2;
const d = dadi(33);

/** Tutto quello che si disegna su una lastra passa di qui: dove sta, quanto è inclinata, il peso che la piega. */
class Lastra extends Nuvola {
  constructor(vera, i) {
    super(true);
    Object.assign(this, { vera, i, c: [0, Y[i], 0], y: Y[i], k: 0, s: 1, vista: 1, luce: 1, grosso: 1, piega: 0, spinta: 0, massa: 0, t: -0.45, scossa: 0, lampo: 0, arriva: 1, m: [1, 0, 0, 0, 1, 0, 0, 0, 1], pag: null, S: null, prima: null });
  }
  inclina(g) {
    const a = this.k * (g - 0.16), b = this.k * 27 * RAD, s = L * this.s, sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
    this.m = [ca * s, sb * sa * s, cb * sa * s, 0, cb * s, -sb * s, -sa * s, sb * ca * s, cb * ca * s];
  }
  mondo(x, y, z) {
    const { m, c } = this;
    if (this.piega) y -= this.piega * Math.exp(-(x * x + z * z) * 4.6);
    return [c[0] + m[0] * x + m[1] * y + m[2] * z, c[1] + m[3] * x + m[4] * y + m[5] * z, c[2] + m[6] * x + m[7] * y + m[8] * z];
  }
  p(x, y, z, l = 1, t = 0.3, s = 1) {
    const { m, c, scossa: q } = this;
    if (this.piega) y -= this.piega * Math.exp(-(x * x + z * z) * 4.6);
    if (q > 0.01) { x += (d() - 0.5) * q * 0.5; y += (d() - 0.35) * q * 0.9; z += (d() - 0.5) * q * 0.5; }
    this.vera.p(c[0] + m[0] * x + m[1] * y + m[2] * z, c[1] + m[3] * x + m[4] * y + m[5] * z, c[2] + m[6] * x + m[7] * y + m[8] * z, l * this.luce, t, s * this.grosso);
  }
}

const cifre = new Map();
/** Il numero scritto con la luce: più è grave, più è pesante. */
const numero = (q, testo, peso, l, t) => {
  const pronto = document.fonts?.check?.('600 40px Saira') ?? true, chiave = testo + peso + pronto;
  if (!cifre.has(chiave)) cifre.set(chiave, scritta(testo, 90, peso, 100, 2.1, 'Saira'));
  const f = cifre.get(chiave), a = Math.min(1.7 / f.w, 0.0062);
  for (const [x, y, w] of f) q.p((x - f.w / 2) * a, 0.24 + (f.h * 0.5 - y) * a * 1.35 + f.h * a * 0.42, -1.08, l * (0.5 + 0.5 * w), t, 1.15);
};

export class Pila {
  constructor(F) {
    Object.assign(this, { F, lastre: Y.map((_, i) => new Lastra(F.n, i)), aperta: -1, testo: 0, pag: null, su: null, giu: null, acceso: 0, scan: null, chiude: null, scintille: [], passa: [1, 1, 1, 1, 1], raggio: Array.from({ length: 460 }, (_, i) => [hash(i), hash(i + 0.3) * TAU, hash(i + 0.7)]), scritte: [], fermi: [], onRiscritta: () => {} });
  }
  /** Una pagina nuova. `lastra` = da quale lastra della Panoramica si entra; altrimenti la riscrive una lama di luce. */
  vai(pag, lastra) {
    if (pag === this.pag) return;
    const prima = this.pag;
    this.pag = pag;
    this.aperta = -1;
    if (!prima) {
      this.su = this.giu = pag;
      for (const q of this.lastre) { this.riscrivi(q); q.y = 0; }
    } else if (lastra !== undefined && pag !== 'panoramica') {
      this.su = this.giu = pag;
      this.acceso = 0;
      for (const q of this.lastre) { q.y = this.lastre[lastra].y + (1.5 - q.i) * 0.03; this.riscrivi(q); }
    } else if (lastra !== undefined) this.chiude = { y: Y[lastra], t: 0.32 };
    else this.scan = 0;
  }
  riscrivi(q) {
    q.pag = this.pag;
    q.scossa = 1;
    q.lampo = 1;
    q.S = { d: dadi(q.i * 7 + 3), m: null };
    q.prima = null;
    this.onRiscritta(q.i);
  }
  inquadra(o) {
    const F = this.F, g = GIRO + o * 6 * Math.sin(F.t * 0.14), grande = F.lato;
    const k = Math.max(...this.lastre.map((q) => q.k));
    // Su schermo largo il centro sta a destra del testo quanto basta per non toccarlo, ma dentro la finestra.
    const centro = Math.min(F.w - 0.31 * F.h, Math.max(0.67 * F.w, this.testo + 24 + mix(0.285, 0.35, k) * F.h));
    F.cam({ guarda: [0, grande ? -0.02 : 0.02, 0], largo: grande ? 0.1 : 3.62, alto: grande ? 4.55 : 4.36, giro: g, alza: ALZA + o * 2 * Math.sin(F.t * 0.11), fuoco: 1.7, apertura: 3, dx: grande ? 2 * (centro / F.w - 0.68) : mix(-0.17, 0, k), dy: grande ? -0.1 : 0 });
    return g * RAD;
  }
  /** Con la camera ferma: a che altezza sta l'angolo sinistro di ogni lastra, chiusa la pila o aperta la `o`. */
  misura() {
    this.inquadra(0);
    const riga = (o) => Y.map((_, i) => this.F.dove(...(o < 0 ? [-L, Y[i], L] : [-L * STRETTA, META(i, o), L * STRETTA]))[1]);
    this.quote = [-1, 0, 1, 2, 3].map(riga);
  }
  altezze(o) {
    return [...this.quote[o + 1]];
  }
  /** La stessa pagina, riscritta dalla lama. */
  rifai() {
    for (const q of this.lastre) q.pag = null;
    this.scan = 0;
  }
  /** Un fotogramma. chiedi(pag) = le quattro lastre di quella pagina, con giudizio e disegno. */
  passo(dt, chiedi, vivo) {
    const { F, lastre } = this, { n } = F, o = this.aperta, lento = Math.min(dt, 0.034), va = (s) => Math.min(1, dt * s);
    F.nuovo();
    this.scritte.length = 0;
    let lama = null;
    if (this.scan !== null) {
      this.scan += dt / 0.95;
      lama = mix(2, -2, sm(this.scan));
      if (this.scan > 0.06) this.su = this.pag;
      for (const q of lastre) if (q.pag !== this.pag && lama < q.y) this.riscrivi(q);
      if (this.scan >= 1) { this.scan = null; this.giu = this.pag; }
    }
    if (this.chiude && (this.chiude.t -= dt) < 0) {
      this.chiude = null;
      this.su = this.giu = this.pag;
      this.acceso = 0;
      for (const q of lastre) this.riscrivi(q);
    }
    this.acceso += (1 - this.acceso) * va(4);
    const g = this.inquadra(vivo.fermo ? 0 : 1);
    // Dove va ogni lastra, e quanta luce le arriva.
    let luce = 1;
    for (const q of lastre) {
      const c = (q.info = chiedi(q.pag ?? this.pag)[q.i]), via = o >= 0 && q.i !== o, a = this.chiude ? this.chiude.y : META(q.i, o);
      q.y += (a - q.y) * va(this.chiude ? 11 : 7);
      q.k += ((q.i === o ? 1 : 0) - q.k) * va(6);
      q.s += ((via ? STRETTA : q.i === o ? 1.5 : 1) - q.s) * va(7);
      q.vista += ((via ? 0 : 1) - q.vista) * va(8);
      q.c[1] = q.y;
      q.scossa = Math.max(0, q.scossa - dt * 2.6);
      q.lampo = Math.max(0, q.lampo - dt * 2.2);
      const male = MASSA[c.tono] ? 1 : 0;
      if (q.S.m === null) { q.S.m = male; q.t = tono(c.tono); }
      q.S.m += (male - q.S.m) * va(2.6);
      q.t += (tono(c.tono) - q.t) * va(3.4);
      if (q.prima && MASSA[q.prima] && !male) this.scoppia(q);
      q.prima = c.tono;
      q.spinta += (105 * ((PIEGA[c.tono] ?? 0) - q.piega) - 7 * q.spinta) * lento;
      q.piega += q.spinta * lento;
      q.massa += ((MASSA[c.tono] ?? 0) - q.massa) * va(male ? 5 : 14);
      q.arriva += (luce - q.arriva) * va(4);
      luce *= RESTA[c.tono] ?? 1;
      this.passa[q.i + 1] += (luce - this.passa[q.i + 1]) * va(4);
      q.inclina(g);
    }
    for (const q of lastre) this.lastra(q, dt, vivo);
    this.fascio(vivo);
    this.capi(chiedi, vivo);
    this.volano(lento);
    if (lama !== null) for (const [s, l] of [[1.14, 1.5], [1.1, 0.5]]) n.via([[-L * s, lama, -L * s], [L * s, lama, -L * s], [L * s, lama, L * s], [-L * s, lama, L * s]], 0.012, l, -0.6, 1.3, true);
    F.mostra({ alone: 0.5 });
    this.nomina(chiedi, lama, vivo);
  }
  lastra(q, dt, vivo) {
    const { info: c, t, S, F = this.F } = q, buio = mix(0.42, 1, Math.sqrt(cl(q.arriva))), forte = 1 + 1.6 * q.lampo;
    q.luce = forte * mix(0.7, 1, buio) * mix(0.55, 1, q.vista);
    // Il vetro: il bordo, gli angoli, la trama che si piega sotto il peso.
    q.via([[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1]], 0.019 / Math.max(1, q.s), 0.66, t, 1.05, true);
    if (q.vista > 0.5) q.via([[-0.96, 0, -0.96], [0.96, 0, -0.96], [0.96, 0, 0.96], [-0.96, 0, 0.96]], 0.036, 0.16, t, 0.9, true);
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) q.p(x, 0, z, 1.6, t, 2.6);
    q.luce = forte * mix(buio, 1.9, q.k) * q.vista ** 2;
    q.grosso = 1 + 0.3 * q.k;
    if (q.luce < 0.02) return;
    for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) q.p(i * 0.103, 0, j * 0.103, 0.15 + 0.9 * q.piega * Math.exp(-(i * i + j * j) / 22), t, 1);
    if (Math.abs(q.piega) > 0.01) for (const r of [0.13, 0.22, 0.32, 0.44, 0.58]) q.cerchio([0, 0, 0], r, Math.round(150 * r), 1.7 * Math.abs(q.piega) * (1 - r), t, 1.05);
    Object.assign(S, { t: F.t, dt, k: q.k, cliente: vivo.cliente, v: vivo.v, V: vivo.V, storia: vivo.storia, colpi: vivo.V.rosso, scrivi: (p, testo, tt, a, al = 'center') => a > 0.05 && this.scritte.push([q.mondo(...p), [testo].flat(), tt, a, al]) });
    DISEGNI[c.disegno]?.(q, S, c.dati);
    q.grosso = 1;
    if (q.k > 0.05 && c.breve) numero(q, c.breve, NERO[c.tono], q.k ** 2 * 0.62, t);
    // Il peso.
    if (q.massa > 0.012) {
      const r = q.massa * (1 - 0.3 * q.k), v = 1 + 0.12 * Math.sin(F.t * 5 + q.i);
      q.luce = Math.max(q.luce, 0.8);
      q.palla([0, r, 0], r, 300, 1.25 * v, t, 1.2, F.t * 0.5);
      q.p(0, r, 0, 2.6 * v, t, 9 * (r / 0.17));
      for (let i = 0; i < 16; i++) { const k = (F.t * 0.35 + hash(i)) % 1, a = hash(i + 3) * TAU + k; q.p(r * (0.9 - 0.3 * k) * Math.cos(a), r + 0.34 * k, r * (0.9 - 0.3 * k) * Math.sin(a), 1.1 * (1 - k), t, 1.2); }
    }
  }
  /** La luce: scende e si ferma dove trova un peso. */
  fascio(vivo) {
    const { F: { n, t }, lastre, passa } = this, piano = 1 - 0.8 * Math.max(...lastre.map((q) => q.k)), su = 1.52, giu = -1.52, tappe = lastre.map((q) => q.y + (q.massa > 0.02 ? (q.massa * 1.7 - q.piega) * L * q.s : 0)), quanta = (y) => tappe.filter((q) => y < q).length;
    for (const [a, g, b] of this.raggio) {
      const k = (a + t * (0.34 + 0.3 * b)) % 1, y = mix(su, giu, k), i = quanta(y), l = passa[i], r = 0.012 + 0.05 * b;
      if (l > 0.03) n.p(r * Math.cos(g + y * 3), y, r * Math.sin(g + y * 3), (0.25 + 2 * hash(a * 99)) * l * piano, l > 0.8 ? -0.5 : i ? lastre[i - 1].t : -0.5, 1.3);
    }
    n.seg([0, su, 0], [0, giu, 0], 270, 1.15 * piano, 0.05, 1.5, (k) => passa[quanta(mix(su, giu, k))]);
    for (const q of lastre) for (let j = 0; j < 2; j++) { const k = (t * 0.6 + j / 2) % 1; q.luce = 1; if (q.vista > 0.4) q.cerchio([0, 0.004, 0], 0.06 + 0.42 * k, 64, 0.95 * (1 - k) * passa[q.i] * q.vista, q.t, 1); }
  }
  /** I due capi: da dove parte la luce e dove deve arrivare. */
  capi(chiedi, vivo) {
    const { F: { n, t }, passa } = this, a = this.acceso * (1 - Math.max(...this.lastre.map((q) => q.k))), su = this.su && chiedi(this.su), giu = this.giu && chiedi(this.giu);
    if (su) {
      if (su.da[0] === 'stella') {
        n.astro(0, 1.66, 0, 2.6 * a, 0.3, 0.3);
        for (let i = 0; i < 90; i++) { const g = hash(i) * TAU, k = (hash(i + 5) + t * 0.2) % 1; n.p(0.34 * k * Math.cos(g), 1.66 + 0.34 * k * Math.sin(g) * 0.9, 0.34 * k * Math.sin(g * 3) * 0.6, 0.8 * (1 - k) * a, 0.1, 1.2); }
      } else metti(n, su.da[0], 1300, 0, 0, 0.27, 0.95 * a, 0.12, 1.5);
    }
    if (giu && giu.a[0]) metti(n, giu.a[0], 1700, 0, 0, 0.36, (0.12 + 1.05 * passa[4]) * a, passa[4] < 0.4 ? 0.3 : 0.15, -1.98);
  }
  scoppia(q) {
    for (let i = 0; i < 170; i++) { const a = d() * TAU, v = 0.5 + 1.6 * d(); this.scintille.push({ p: q.mondo(0, 0.14, 0), v: [v * Math.cos(a) * 0.7, 0.5 + 1.5 * d(), v * Math.sin(a) * 0.7], e: 0, t: q.t }); }
  }
  volano(dt) {
    const v = this.scintille;
    for (let i = v.length - 1; i >= 0; i--) {
      const q = v[i];
      if ((q.e += dt) > 1.1) { v.splice(i, 1); continue; }
      q.v[1] -= 3.4 * dt;
      for (let j = 0; j < 3; j++) q.p[j] += q.v[j] * dt;
      this.F.n.p(q.p[0], q.p[1], q.p[2], 2.2 * (1 - q.e / 1.1) ** 1.5, mix(q.t, -0.3, q.e / 1.1), 1.7);
    }
  }
  /** Le parole sulla scena, e il filo che lega ogni riga alla sua lastra. */
  nomina(chiedi, lama, vivo) {
    const { F, lastre } = this, { c } = F, M = nomi(F), aperto = Math.max(...lastre.map((q) => q.k));
    if (lama !== null) {
      const y = F.dove(0, lama, 0)[1], s = c.createLinearGradient(0, 0, F.w, 0);
      s.addColorStop(0, 'rgba(92,200,255,0)'); s.addColorStop(0.12, 'rgba(92,200,255,.9)'); s.addColorStop(0.7, 'rgba(92,200,255,.5)'); s.addColorStop(1, 'rgba(92,200,255,0)');
      c.fillStyle = s;
      c.fillRect(0, y - 0.75, F.w, 1.5);
    }
    if (F.lato && vivo.righe) lastre.forEach((q, i) => {
      const r = vivo.righe[i], p = F.dove(...q.mondo(-1, 0, 1));
      if (!r || !p || q.k > 0.98) return;
      c.globalAlpha = 1 - q.k;
      c.strokeStyle = c.fillStyle = tinta(q.t, 0.55);
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(r[0], r[1]);
      c.lineTo(mix(r[0], p[0], 0.45), r[1]);
      c.lineTo(p[0], p[1]);
      c.stroke();
      c.beginPath();
      c.arc(r[0], r[1], 2.2, 0, 7);
      c.fill();
      c.globalAlpha = 1;
    });
    for (const [p, testo, t, a, al] of this.scritte) M(p, testo, t, a, 0, -4, al);
    for (const q of lastre) {
      const a = F.lato ? cl(aperto * 1.4 - 0.4) * (1 - q.k) : 1 - q.k, p = F.dove(...q.mondo(1, 0, -1));
      if (p) M([p[0] + 10, p[1] - (aperto > 0.5 ? -4 : 2)], aperto > 0.5 || vivo.cliente || !q.info.breve ? [q.info.nome] : [q.info.nome, q.info.breve], q.t, a);
    }
    const su = this.su && chiedi(this.su), giu = this.giu && chiedi(this.giu), a = this.acceso * (1 - aperto);
    if (su?.da[1]) M([0, 1.7, 0], [su.da[1]], 0.3, a, F.lato ? 44 : 38, 4);
    if (giu?.a[1]) M([0, -1.74, 0], [giu.a[1]], 0.3, a * mix(0.6, 1, this.passa[4]), F.lato ? 52 : 44, 6);
  }
  /** Quale lastra c'è sotto il dito, o -1. */
  tocca(x, y) {
    const { F, aperta } = this;
    if (!F.vp) return -1;
    let chi = -1, meno = 1e9;
    for (const q of this.lastre) {
      if (aperta === q.i) continue;
      const p = F.dove(...q.mondo(0, 0, 0)), b = F.dove(...q.mondo(1, 0, -1));
      if (!p || !b || Math.abs(x - p[0]) > (b[0] - p[0]) * 1.25 + (F.lato ? 20 : 96)) continue;
      const v = Math.abs(y - p[1]);
      if (v < meno && v < (aperta < 0 ? F.h * 0.09 : 22)) { meno = v; chi = q.i; }
    }
    return chi;
  }
}
