// Quello che le scene hanno in comune: i valori ammorbiditi e i nomi.
import { cl, dadi, tinta } from './luce.js';
import { CALDO, meno, sopra } from './valori.mjs';

export const SCRITTE = 'Inter, "Segoe UI", sans-serif';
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
    // Prima un alone del colore del cielo, perché le lettere si leggano anche sopra la polvere.
    c.lineJoin = 'round'; c.lineWidth = 7; c.strokeStyle = `rgba(2,10,24,${0.5 * a})`; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    righe.forEach((q, i) => { const X = x + (al === 'right' ? w - F.largo(q, corpo, { f: SCRITTE, w: peso(i) }) : 0); F.font(corpo, { f: SCRITTE, w: peso(i) }); c.strokeText(q, X, y + i * riga); });
    for (let v = 0; v < 2; v++) righe.forEach((q, i) => F.t_(q, x + (al === 'right' ? w - F.largo(q, corpo, { f: SCRITTE, w: peso(i) }) : 0), y + i * riga, corpo, { f: SCRITTE, w: peso(i), c: tinta(t, a * (i ? 0.85 : 1)) }));
    c.restore();
    return qui;
  };
  scrivi.larga = larga;
  scrivi.riga = riga;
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
