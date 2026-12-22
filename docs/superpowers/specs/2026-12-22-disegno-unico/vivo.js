// Quello che le scene hanno in comune: i valori ammorbiditi, gli oggetti, i nomi, le comete.
import { ELEMENTI, solido } from '../../../../core/src/ui/apertura/modelli';
import { cl, dadi, mix, TAU, tinta } from './luce.js';
import { CALDO, meno, sopra } from './valori.mjs';

export const SCRITTE = 'Inter, "Segoe UI", sans-serif';
/** Un oggetto dell'apertura ridotto a n puntini, centrato e grande 1. */
export const oggetto = (id, n) => {
  const p = solido(ELEMENTI.find((e) => e.id === id)).punti, q = [], tot = p.length / 4, passo = Math.max(1, tot / n), a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9];
  for (let i = 0; i < tot; i++) for (let j = 0; j < 3; j++) (a[j] = Math.min(a[j], p[i * 4 + j])), (b[j] = Math.max(b[j], p[i * 4 + j]));
  const s = 2 / Math.max(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  for (let i = 0; i < tot; i += passo) {
    const k = Math.floor(i) * 4;
    q.push([(p[k] - (a[0] + b[0]) / 2) * s, (p[k + 1] - (a[1] + b[1]) / 2) * s, (p[k + 2] - (a[2] + b[2]) / 2) * s, p[k + 3]]);
  }
  return q;
};
export const posa = (n, q, c, s, l, t, g = 1) => q.forEach(([x, y, z, w]) => n.p(x * s + c[0], y * s + c[1], z * s + c[2], l * (0.35 + 0.65 * w), t, g));
export const lerp = (a, b, k) => a.map((v, i) => mix(v, b[i], k)), via = (a, b) => b.map((v, i) => v - a[i]), croce = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const uno = (v) => ((l) => v.map((x) => x / l))(Math.hypot(...v) || 1);
export const tonoDi = (dbm) => CALDO[dbm >= -67 ? 'ok' : dbm >= -72 ? 'info' : dbm >= -80 ? 'attenzione' : 'problema'];
export const forza = (dbm) => cl((dbm + 92) / 42);

/** I valori della lettura che scorrono: la scena si muove, non salta. */
export class Vivo {
  constructor() {
    Object.assign(this, { rssi: -53, rum: 0, mis: 0, su: 1, occ: 0.1, vel: 1, rip: 0, persi: 0, ms: 4, due: 0, t: -0.45, corsie: 4, turno: -1, resta: 1, rosso: 0, ap: null, giri: 0, vicini: [] });
    this.d = dadi(21);
  }
  passo(v, sensore, dt) {
    const va = (k, b, s = 2) => (this[k] += (b - this[k]) * Math.min(1, dt * s)), su = v.collegato ? 1 : 0;
    va('su', su, su ? 2.4 : 6);
    if (su) va('rssi', v.rssi, 1.6);
    va('rum', sensore ? cl((v.rumore + 98) / 24) : 0, 2.4);
    va('mis', sensore ? 1 : 0, 3);
    va('occ', cl((v.occupato ?? 0) / 100));
    va('vel', cl(Math.log2(Math.max(8, v.rx) / 8) / 7, 0.1, 1));
    va('rip', v.ripetuti ?? 0);
    va('persi', v.persi ?? 0);
    va('ms', v.risposta ?? 0);
    va('due', v.ap === 'AP B' ? 1 : 0, 3);
    va('t', tonoDi(v.rssi), 2.4);
    va('corsie', v.largo / 20, 3);
    va('rosso', (v.ordini ?? 0) > 20 ? 1 : 0, 3);
    this.cambio = this.ap !== null && this.ap !== v.ap;
    this.ap = v.ap;
    this.q = forza(this.rssi);
    this.vicini = sopra(v).slice(0, 5);
    // Sul canale si parla uno alla volta: il turno passa in proporzione a quanto è occupato.
    if ((this.resta -= dt) < 0) {
      this.turno = this.vicini.length && this.d() < this.occ ? Math.floor(this.d() * this.vicini.length) : -1;
      this.resta = this.turno < 0 ? 0.5 + 1.1 * (1 - this.occ) * this.d() : 0.35 + 0.8 * this.occ * this.d();
    }
    this.mio = this.turno < 0;
    return this;
  }
}

/** Le comete: quello che si dicono. `strada(k, c)` = dove passa a k; quelle da rifare scoppiano. */
export class Comete {
  constructor(n) {
    Object.assign(this, { n, lista: [], scoppi: [], nasce: 0 });
  }
  passo(S, dt, strada, o = {}) {
    const { n, lista, scoppi } = this, d = S.d, coda = o.coda ?? 15, passo = o.passo ?? 0.011;
    if (S.su > 0.6 && (this.nasce -= dt * (S.mio ? 1 : 0.12)) < 0) {
      this.nasce = mix(0.5, o.fitte ?? 0.075, S.vel) * (0.6 + 0.8 * d());
      lista.push({ giu: d() > 0.3, k: 0, a: d() * TAU, r: d(), rotto: d() * 100 < S.rip ? 0.35 + 0.4 * d() : 9, seme: d() });
    }
    const corsa = mix(o.lesta ?? 1.7, 0.45, cl(S.ms / 60)) * (S.mio ? 1 : 0.1);
    for (let i = lista.length - 1; i >= 0; i--) {
      const q = lista[i];
      q.k += dt * corsa;
      if (q.k > q.rotto) {
        const c = strada(q.giu ? q.k : 1 - q.k, q);
        for (let j = 0; j < 46; j++) scoppi.push({ c, v: [(d() - 0.5) * 1.1, (d() - 0.5) * 1.1, (d() - 0.5) * 1.1], e: 0 });
        q.k = 0;
        q.rotto = 9;
      }
      if (q.k > 1 + coda * passo || S.su < 0.3) {
        lista.splice(i, 1);
        continue;
      }
      for (let j = 0; j < coda; j++) {
        const k = q.k - j * passo;
        if (k < 0 || k > 1) continue;
        const c = strada(q.giu ? k : 1 - k, q), w = 1 - j / coda;
        n.p(c[0], c[1], c[2], (o.luce ?? 2.6) * w * w, q.giu ? -0.8 : 0.4, 1 + 1.6 * w);
      }
    }
    for (let i = scoppi.length - 1; i >= 0; i--) {
      const q = scoppi[i];
      if ((q.e += dt) > 0.7) scoppi.splice(i, 1);
      else n.p(q.c[0] + q.v[0] * q.e, q.c[1] + q.v[1] * q.e, q.c[2] + q.v[2] * q.e, 1.7 * (1 - q.e / 0.7) ** 2, 1, 1.2);
    }
  }
}

/** I nomi attaccati alle cose, senza che uno copra l'altro. Da rifare a ogni disegno. */
export function nomi(F, da) {
  const scritti = [], c = F.c, grande = F.w > 640, corpo = grande ? 15 : 13, riga = corpo * (F.lato ? 1.2 : 1) + 4, m = grande ? 1.35 : 1;
  const peso = (i) => (i ? 400 : 600), larga = (righe) => Math.max(...righe.map((q, i) => F.largo(q, corpo, { f: SCRITTE, w: peso(i) })));
  const scrivi = (p, righe, t, a = 1, dx = 0, dy = 0, al = 'left') => {
    const s = p.length === 2 ? p : F.dove(...p);
    if (!s || a < 0.05) return;
    const w = larga(righe), alto = righe.length * riga + 3;
    let x = s[0] + dx * m - (al === 'center' ? w / 2 : al === 'right' ? w : 0), y = s[1] + dy * m;
    x = Math.min(F.w - 12 - w, Math.max(da, x));
    y = Math.min(F.h - 8 - (righe.length - 1) * riga, Math.max(corpo + 6, y));
    for (const r of scritti) if (x < r.x1 && x + w > r.x && y < r.y + r.alto && y + alto > r.y) y = y < r.y ? r.y - alto : r.y + r.alto;
    const qui = { x, x1: x + w + 6, y, alto };
    scritti.push(qui);
    c.save();
    c.shadowColor = '#020a18';
    c.shadowBlur = 9;
    for (let v = 0; v < 2; v++) righe.forEach((q, i) => F.t_(q, x + (al === 'right' ? w - F.largo(q, corpo, { f: SCRITTE, w: peso(i) }) : 0), y + i * riga, corpo, { f: SCRITTE, w: peso(i), c: tinta(t, a * (i ? 0.85 : 1)) }));
    c.restore();
    return qui;
  };
  scrivi.larga = larga;
  return scrivi;
}
export const dBm = (v) => `${meno(Math.round(v))} dBm`;

const C5 = [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144, 149, 153, 157, 161, 165];
const buco = (i) => i + (i > 7 ? 1 : 0) + (i > 19 ? 1 : 0);
/** Dove sta un canale, da 0 a 1, e quanto è largo. */
export const posto = (banda, canale, largo) => {
  if (banda === '2,4') return [(canale + 1) / 16, 2.05 / 16];
  const i = C5.indexOf(canale), q = largo / 20, da = Math.floor(i / q) * q;
  return [(buco(da) + q / 2 + 0.5) / 28, (q / 2 - 0.12) / 28];
};
