// Quello che sta sopra le lastre. Ogni disegno vive nelle misure della sua lastra: x e z da -1 a 1, y è l'altezza.
// S.m = quanto è guasta (0 bene, 1 male), S.k = quanto è aperta, S.t = il tempo, S.scrivi(punto, testo, tono, luce).
import { hash, onda, sm } from './lib.js';
import { cl, dadi, mix, TAU } from './luce.js';
import { sopra } from './valori.mjs';
import { dBm, forza, oggetto, posto, tonoDi } from './vivo.js';

const cose = new Map();
const cosa = (id, n) => {
  const k = id + n;
  if (!cose.has(k)) {
    const q = oggetto(id, n);
    q.alto = -Math.min(...q.map((p) => p[1]));
    cose.set(k, q);
  }
  return cose.get(k);
};
/** Un oggetto dell'apertura, in piedi sulla lastra. */
export const metti = (q, id, n, x, z, s, l = 1, t = 0.2, su = 0) => {
  const o = cosa(id, n);
  for (const [a, b, c, w] of o) q.p(x + a * s, su + (b + o.alto) * s, z + c * s, l * (0.35 + 0.65 * w), t, 1);
};
const cometa = (q, via, k, coda, passo, l, t, s = 1) => {
  for (let j = 0; j < coda; j++) {
    const u = k - j * passo;
    if (u < 0 || u > 1) continue;
    const c = via(u), w = 1 - j / coda;
    q.p(c[0], c[1], c[2], l * w * w, t, s + 1.5 * w);
  }
};
const giro = (v) => v - Math.floor(v);

export const DISEGNI = {
  // ---- Panoramica: gli stessi nove elementi dell'apertura, ognuno sulla sua lastra ----
  oggetti(q, S, lista) {
    for (const [id, n, x, z, s] of lista) metti(q, id, n, x, z, s, 0.8, 0.15);
  },
  scheda(q, S) {
    q.scatola([-0.46, 0.05, -0.3], [0.5, 0.06, 0.5], 0.03, 0.7, 0.2);
    for (let i = 0; i < 10; i++) for (const e of [-1, 1]) {
      const a = -0.68 + i * 0.049;
      q.seg([a, 0.03, -0.3 + e * 0.25], [a, 0.0, -0.3 + e * 0.36], 5, 0.5, 0.2);
      q.seg([-0.46 + e * 0.25, 0.03, a + 0.16], [-0.46 + e * 0.36, 0.0, a + 0.16], 5, 0.5, 0.2);
    }
    q.velo([-0.62, 0.09, -0.46], [0.32, 0, 0], [0, 0, 0.32], 150, 1.1 + 0.4 * Math.sin(S.t * 3), -0.5, 1.2, 3);
    for (const z of [0.42, 0.62]) {
      q.scatola([-0.42, 0.15, z], [0.9, 0.24, 0.03], 0.032, 0.6, 0.2);
      for (let i = 0; i < 6; i++) q.scatola([-0.76 + i * 0.137, 0.16, z + 0.02], [0.09, 0.13, 0.01], 0.035, 0.6, 0);
    }
    q.scatola([0.55, 0.07, 0.1], [0.52, 0.1, 0.9], 0.032, 0.75, S.m > 0.4 ? 0.9 : 0.1);
    q.velo([0.33, 0.13, -0.28], [0.44, 0, 0], [0, 0, 0.76 * mix(0.6, 0.97, S.m)], 260, 0.9, S.m > 0.4 ? 0.9 : -0.4, 1.1, 5);
  },

  // ---- Computer ----
  scie(q, S) {
    const muro = mix(-0.2, 0.74, S.m);
    for (let i = 0; i < 14; i++) {
      const l = i < 5 ? 1 : S.m;
      if (l < 0.03) continue;
      const z = -0.88 + (((i * 5) % 14) * 1.76) / 13, y = 0.05 + 0.2 * hash(i + 2), lenta = i === 6 || i === 11, fine = lenta ? muro : mix(-0.5, muro, 0.25 + 0.7 * hash(i)), t = lenta ? 0.7 : 0.15;
      q.seg([-0.95, y, z], [fine, y, z], Math.round(46 * (fine + 0.95)), 0.24 * l, t, 1);
      cometa(q, (u) => [mix(-0.95, fine, u), y, z], giro(S.t * (lenta ? 0.24 : 0.42 + 0.3 * hash(i)) + hash(i + 7)) * 1.15, 26, 0.016, 2.6 * l, t, 1);
    }
    for (let i = 0; i < 34; i++) for (let j = 0; j < 9; j++) q.p(muro, 0.02 + j * 0.055, -0.93 + (i * 1.86) / 33, j === 8 ? 1.5 : 0.4 + 0.25 * Math.sin(S.t * 2.4 + i * 0.5 + j), -0.7, 1.15);
  },
  cristallo(q, S) {
    const pieno = mix(0.62, 0.93, S.m), lama = Math.sin(S.t * 0.8);
    for (let a = 0; a < 11; a++) for (let b = 0; b < 11; b++) for (let c = 0; c < 4; c++) {
      const h = hash(a * 131 + b * 17 + c * 7 + 1), su = h < pieno, x = -0.8 + a * 0.16, z = -0.8 + b * 0.16, y = 0.06 + c * 0.12, f = Math.exp(-(((x - lama) / 0.07) ** 2));
      q.p(x, y, z, (su ? 0.95 : 0.16) + 2 * f * (su ? 1 : 0.35), su ? (S.m > 0.5 ? 0.6 : 0.2) : -0.9, su ? 1.6 : 1.1);
      if (su && a < 10 && hash(h * 99) > 0.55) q.seg([x, y, z], [x + 0.16, y, z], 4, 0.16, 0.1, 0.9);
    }
    for (let i = 0; i < 40; i++) q.p(lama, 0.47, -0.84 + i * 0.043, 0.8, -0.5, 1);
  },
  disco(q, S) {
    const libero = mix(0.39, 0.045, S.m) * TAU, g = S.t * 0.42;
    for (let j = 0; j < 15; j++) {
      const r = 0.2 + j * 0.05, n = Math.round(30 + 150 * r), y = 0.025 + 0.012 * j, vecchi = j / 14;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU, buio = a < libero, l = buio ? 0.06 : 0.36 + 0.5 * hash(j * 57 + i) ** 3;
        q.p(r * Math.cos(a + g), y, r * Math.sin(a + g), l * (j % 5 === 4 ? 1.7 : 1), buio ? -0.8 : mix(-0.6, mix(0.3, 0.72, S.m), vecchi), 1.15);
      }
    }
    for (const a of [0, libero]) q.seg([0.18 * Math.cos(a + g), 0.05, 0.18 * Math.sin(a + g)], [0.92 * Math.cos(a + g), 0.19, 0.92 * Math.sin(a + g)], 40, 0.9, S.m > 0.5 ? 0.95 : -0.5, 1.2);
    // La testina che legge, avanti e indietro tra i file di oggi e quelli di anni fa.
    const r = 0.56 + 0.34 * Math.sin(S.t * 0.9), a = -0.75, p = [r * Math.cos(a), 0.2, r * Math.sin(a)];
    q.seg([0.95, 0.28, -0.95], p, 44, 0.8, 0.3, 1.1);
    q.astro(p[0], p[1], p[2], 0.7, 0.3, 0.09);
    if (S.k > 0.3) for (const [k, che] of [[0.3, 'oggi'], [0.92, '5 anni fa']]) S.scrivi([k * Math.cos(2.5), 0.22, k * Math.sin(2.5)], che, 0.3, S.k);
  },
  giorni(q, S) {
    const G = 9, g = S.t * 0.12;
    for (let i = 0; i < 1500; i++) {
      const u = i / 1500, a = u * G * TAU, ora = giro(u * G), su = ora > 0.32 && ora < 0.84, r = 0.2 + 0.7 * u, y = 0.04 + 0.3 * u;
      q.p(r * Math.cos(a + g), y, r * Math.sin(a + g), su ? 0.5 + 0.5 * hash(i) : 0.09, su ? 0.15 : -0.2, 1.15);
    }
    for (const n of S.m > 0.5 ? [2, 3, 5, 6, 8] : [6]) {
      const u = (n + 0.71) / G, a = u * G * TAU + g, r = 0.2 + 0.7 * u, y = 0.04 + 0.3 * u;
      q.seg([r * Math.cos(a), y, r * Math.sin(a)], [r * Math.cos(a), y + 0.34, r * Math.sin(a)], 30, 2, -0.9, 1.5, (k) => (1 - k) ** 1.4);
      q.astro(r * Math.cos(a), y, r * Math.sin(a), 0.8, -0.7, 0.07);
    }
  },

  // ---- Wi-Fi, in diretta ----
  segnale(q, S) {
    const alto = (d) => 0.5 * cl((d + 98) / 56), ult = S.storia.slice(-44), z = mix(0.46, 0.72, S.k);
    ult.forEach((r, i) => {
      const x = mix(0.92, -0.92, (ult.length - 1 - i) / 43), w = i === ult.length - 1 ? 2.2 : 1;
      if (r.collegato) {
        const h = alto(r.rssi), t = tonoDi(r.rssi);
        q.seg([x, 0, z], [x, h, z], 9, 0.26 * w, t, 1, (k) => 0.2 + k * k);
        q.p(x, h, z, 1.5 * w, t, 1.9);
      } else q.seg([x, 0, z], [x, 0.36, z], 10, 0.7, 1, 1.1);
      if (r.rumore !== undefined) q.p(x, alto(r.rumore), z, 0.9, r.rumore > -85 ? 0.95 : 0.35, 1.5);
    });
    // Aperta, si vede il campo stanza per stanza: è il giro fatto dal tecnico.
    if (S.k < 0.04) return;
    const campo = (x, y) => -45 - 12 * Math.hypot(x + 0.55, y + 0.62) - (x > 0.36 ? 1 : 0) - (x > -0.2 ? 15 : 0) - (y > -0.28 ? 4 : 0);
    for (let i = 0; i < 46; i++) for (let j = 0; j < 30; j++) {
      const x = -0.95 + (i * 1.9) / 45, y = -0.95 + (j * 1.4) / 29, d = campo(x, y), h = 0.34 * forza(d);
      q.p(x, h + 0.012 * Math.sin(S.t * 2 - 9 * Math.hypot(x + 0.55, y + 0.62)), y, S.k * (0.2 + 0.9 * forza(d) ** 2), tonoDi(d), 1.15);
    }
    for (const [x, y, n] of [[-0.58, -0.4, 'Soggiorno'], [0.08, -0.4, 'Studio'], [0.68, -0.5, 'Camera'], [0.68, 0.16, 'Bagno']]) S.scrivi([x, 0.1, y], [n, dBm(campo(x, y))], tonoDi(campo(x, y)), S.k);
    q.via([[-0.2, 0.02, -0.95], [-0.2, 0.02, 0.45], [-0.95, 0.02, 0.45]], 0.03, 0.5 * S.k, 0.3);
    q.via([[0.36, 0.02, -0.95], [0.36, 0.02, 0.45], [-0.2, 0.02, 0.45]], 0.03, 0.5 * S.k, 0.3);
  },
  canale(q, S) {
    const { v, V, k } = S, miei = sopra(v), X = (u) => mix(-0.93, 0.93, u);
    // Ogni rete è un palazzo sulla sua parte di banda: alto quanto è forte. Aperta la lastra, uno per fila e il suo nome accanto.
    const blocco = (canale, largo, dbm, z, t, l, nome) => {
      const [c, w] = posto(v.banda, canale, largo), h = 0.08 + 0.42 * forza(dbm), a = Math.max(0.035, X(c + w) - X(c)) * 0.92;
      q.scatola([X(c), h / 2, z], [a * 2, h, 0.2], 0.026, 0.62 * l, t, 1);
      q.velo([X(c) - a, h, z - 0.1], [a * 2, 0, 0], [0, 0, 0.2], 60, 0.75 * l, t, 1.1, canale);
      if (nome) S.scrivi(X(c) + a > 0.35 ? [X(c) - a - 0.05, 0.05, z] : [X(c) + a + 0.05, 0.05, z], nome, t > 0 ? 0.62 : -0.5, k, X(c) + a > 0.35 ? 'right' : 'left');
    };
    if (V.su > 0.1) blocco(v.canale, v.largo, V.rssi, mix(0, -0.02, k), -0.6, V.su * (V.mio ? 1.3 : 0.6), 'la tua rete');
    let fila = 0;
    v.vicini.slice(0, 6).forEach((w, i) => {
      const io = miei.includes(w), z = mix(i % 2 ? 0.34 + 0.24 * (i >> 1) : -0.34 - 0.22 * (i >> 1), io ? -0.88 + 0.215 * fila : -0.02, k);
      if (io) fila++;
      if (!io && k > 0.5) return;
      blocco(w.canale, w.largo, w.dbm, z, io ? 0.68 : 0.12, miei.indexOf(w) === V.turno && V.turno >= 0 ? 2 : io ? 1 : 0.4, io && (S.cliente ? w.nome : `${w.nome} ${dBm(w.dbm)}`));
    });
    // Aperta: la cascata. Quello che si dicono scorre via verso chi guarda, più acceso dove parlano in tanti.
    if (k < 0.04) return;
    const mie = posto(v.banda, v.canale, v.largo), tutti = [[mie[0], mie[1], forza(V.rssi), 3], ...v.vicini.map((w) => [...posto(v.banda, w.canale, w.largo), forza(w.dbm), w.canale + w.nome.length])];
    for (let j = 0; j < 34; j++) {
      const z = 0.14 + ((j + (S.t * 7 - Math.floor(S.t * 7))) * 0.82) / 34;
      const quando = Math.floor(S.t * 7) - j, parla = tutti.filter((w) => hash(quando * 3.1 + w[3] * 17) < 0.25 + 0.6 * V.occ);
      for (let i = 0; i < 56; i++) {
        const x = i / 55, f = parla.reduce((m, w) => m + (Math.abs(x - w[0]) < w[1] ? w[2] : 0), 0);
        if (f > 0.05) q.p(X(x), 0.012, z, k * Math.min(1.3, 0.3 + 0.6 * f) * (1 - (0.75 * j) / 34), f > 0.9 ? 0.72 : 0.15, 1.15);
      }
    }
  },
  corsie(q, S, quante) {
    const { V } = S, C = (S.corse ??= []), m = quante ?? Math.max(1, Math.round(V.corsie)) * 2, z = (j) => mix(-0.78, 0.78, (j + 0.5) / m), vel = quante ? 0.8 : V.vel, mio = quante ? true : V.mio, ms = quante ? 14 : V.ms, rip = quante ? 0 : V.rip;
    for (let j = 0; j < m; j++) q.seg([-1, 0, z(j)], [1, 0, z(j)], 70, 0.15, 0.2, 0.9);
    if ((quante || V.su > 0.5) && (S.nasce = (S.nasce ?? 0) - S.dt * (mio ? 1 : 0.15)) < 0) {
      S.nasce = mix(0.4, 0.05, vel) * (0.6 + 0.8 * S.d());
      C.push({ j: Math.floor(S.d() * m), k: 0, rotto: S.d() * 100 < rip ? 0.3 + 0.4 * S.d() : 9, giu: S.d() > 0.35 });
    }
    for (let i = C.length - 1; i >= 0; i--) {
      const c = C[i];
      c.k += S.dt * mix(1.3, 0.35, cl(ms / 60)) * (mio ? 1 : 0.12);
      if (c.k > 1.1 || c.j >= m) { C.splice(i, 1); continue; }
      const ko = c.k > c.rotto;
      for (let r = 0; r < 18; r++) {
        const k = c.k - r * 0.013, w = 1 - r / 18;
        if (k > 0 && k < 1) q.p(mix(-1, 1, c.giu ? k : 1 - k), 0.03 + (ko ? 0.3 * hash(r + i) * (c.k - c.rotto) * 3 : 0), z(c.j) + (ko ? (hash(r) - 0.5) * (c.k - c.rotto) : 0), 2.5 * w * w, ko ? 1 : c.giu ? -0.8 : 0.4, 1 + 1.4 * w);
      }
    }
  },
  scudo(q, S) {
    const R = 0.18, B = (S.buchi ??= []);
    let id = 0;
    for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) {
      const x = R * 1.75 * (a + b / 2), z = R * 1.52 * b;
      if (Math.abs(x) > 0.87 || Math.abs(z) > 0.87) continue;
      id++;
      const manca = hash(id * 3.7) < S.m * 0.5, colpo = B.find((c) => c.id === id), l = manca ? 0.07 : 0.46 + 0.26 * Math.sin(S.t * 1.2 + id);
      q.via(Array.from({ length: 6 }, (_, i) => [x + R * 0.9 * Math.cos((i * TAU) / 6 + TAU / 12), colpo ? 0.12 * (1 - colpo.e / 0.5) : 0.01, z + R * 0.9 * Math.sin((i * TAU) / 6 + TAU / 12)]), 0.024, colpo ? 2 * (1 - colpo.e / 0.5) : l, colpo ? 1 : manca ? 0.7 : -0.45, 1, true);
    }
    if ((S.colpi ?? 0) > 0.4 && S.d() < S.dt * 14) B.push({ id: 1 + Math.floor(S.d() * id), e: 0, x: (S.d() - 0.5) * 1.5, z: (S.d() - 0.5) * 1.5 });
    for (let i = B.length - 1; i >= 0; i--) {
      const c = B[i];
      if ((c.e += S.dt) > 0.5) { B.splice(i, 1); continue; }
      q.seg([c.x + 0.5, 0.6, c.z], [c.x, 0, c.z], 30, 1.8 * (1 - c.e / 0.5), 1, 1.3, (k) => k * k);
    }
  },

  // ---- Rete locale ----
  corde(q, S) {
    [['router', 3], ['NAS', 4], ['stampante', 7], ['TV', 9], ['telefono', 41]].forEach(([nome, ms], i) => {
      const z = -0.76 + i * 0.38, e = giro(S.t * 0.32 + i * 0.21), a = (0.035 + 0.15 * cl(ms / 45)) * Math.exp(-3.2 * e), w = 62 / (1 + ms * 0.16), t = ms > 30 ? 0.35 : -0.5;
      for (const x of [-0.93, 0.93]) q.seg([x, 0, z], [x, 0.2, z], 10, 0.7, 0.2, 1.2);
      for (let j = 0; j < 130; j++) { const u = j / 129; q.p(mix(-0.93, 0.93, u), 0.2 + a * Math.sin(Math.PI * u) * Math.sin(w * S.t), z, 0.55 + 1.3 * Math.exp(-3 * e) * Math.sin(Math.PI * u), t, 1.2); }
      S.scrivi([0.93, 0.26, z], `${nome} ${ms} ms`, t, S.k);
    });
  },
  coppie(q, S) {
    for (let c = 0; c < 4; c++) {
      const rotta = c > 1 && S.m > 0.5, z0 = -0.66 + c * 0.44, fine = rotta ? 0.28 + 0.12 * (c - 2) : 0.96;
      for (const f of [0, Math.PI]) for (let i = 0; i < 230; i++) {
        const x = mix(-0.96, 0.96, i / 229), a = x * 13 + f;
        if (rotta && Math.abs(x - fine) < 0.05) continue;
        q.p(x, 0.13 + 0.07 * Math.sin(a), z0 + 0.07 * Math.cos(a), x > fine ? 0.1 : 0.45, rotta ? 0.55 : -0.3, 1.15);
      }
      const k = giro(S.t * 0.55 + c * 0.13), v = rotta ? (k < 0.5 ? k * 2 : 2 - k * 2) : k, giu = rotta && k > 0.5, x = mix(-0.96, fine - 0.05, v);
      for (let j = 0; j < 22; j++) { const u = x + (giu ? 1 : -1) * j * 0.014, w = 1 - j / 22; if (u > -0.97 && u < fine) for (const f of [0, Math.PI]) q.p(u, 0.13 + 0.07 * Math.sin(u * 13 + f), z0 + 0.07 * Math.cos(u * 13 + f), 2.4 * w * w, giu ? 1 : rotta ? 0.7 : -0.7, 1 + 1.5 * w); }
      if (rotta) { const b = Math.exp(-(((k - 0.5) / 0.04) ** 2)); q.astro(fine, 0.13, z0, 0.25 + 1.6 * b, 1, 0.1); }
      S.scrivi([-0.96, 0.27, z0], ['1-2', '3-6', '4-5', '7-8'][c], rotta ? 0.9 : -0.4, S.k);
    }
  },
  interruttore(q, S) {
    metti(q, 'switch', 1500, 0, -0.1, 0.62, 0.85, 0.2);
    for (let i = 0; i < 8; i++) {
      const x = -0.44 + i * 0.125, su = i % 3 !== 2, l = su ? 0.5 + 1.1 * (onda(S.t * 6 + i * 13) > 0.5) : 0.12;
      q.p(x, 0.17, 0.2, l * 1.6, su ? -0.6 : 0.2, 3);
      if (!su) continue;
      const via = (u) => [mix(x, x * 2.1, u), 0.12 * (1 - u) ** 2 + 0.01, mix(0.24, 0.98, u)];
      q.curva(via, 36, 0.34, 0.1);
      cometa(q, via, giro(S.t * 0.6 + hash(i)) * 1.2, 12, 0.03, 2, -0.6);
    }
  },
  stelle(q, S) {
    const g = S.t * 0.06, ORE = [24, 24, 22, 19, 24, 12, 9, 24, 15, 24, 6, 8];
    q.astro(0, 0.03, 0, 1.3, 0.3, 0.16);
    ORE.forEach((ore, i) => {
      const r = 0.2 + i * 0.066, spenta = i === 5, a0 = hash(i * 3) * TAU + g, arco = (ore / 24) * TAU * 0.92, n = Math.round(arco * r * 62), fine = spenta && S.m > 0.5;
      for (let j = 0; j < n; j++) { const u = j / n, a = a0 - u * arco, buco = fine && u < 0.18; q.p(r * Math.cos(a), 0.02, r * Math.sin(a), buco ? (j % 5 < 2 ? 0.5 : 0) : 0.85 * (1 - u) ** 1.3 + 0.08, fine ? (buco ? 1 : 0.6) : mix(-0.4, 0.3, hash(i)), 1.25); }
      if (fine) q.p(r * Math.cos(a0), 0.02, r * Math.sin(a0), 1.4 + Math.sin(S.t * 5), 1, 3.4);
      else q.p(r * Math.cos(a0), 0.02, r * Math.sin(a0), 2.2, 0.3, 3);
      if (fine) S.scrivi([r * Math.cos(a0), 0.08, r * Math.sin(a0)], 'telecamera, 17:30', 0.95, S.k);
    });
    if (S.m < 0.5) S.scrivi([0, 0.12, 0], 'router', 0.3, S.k);
  },

  // ---- Internet ----
  sito(q, S) {
    for (let i = 0; i < 4; i++) { const k = giro(S.t * 0.4 + i / 4); q.cerchio([0, 0.01, 0], 0.12 + 0.84 * k, Math.round(60 + 170 * k), 1.5 * (1 - k) ** 1.3, -0.5, 1.2); }
    for (let i = 0; i < 9; i++) {
      const g = (i / 9) * TAU + 0.3, k = giro(S.t * 0.62 + hash(i)), torna = k > 0.5, u = torna ? 2 - 2 * k : 2 * k;
      const via = (w) => [0.92 * w * Math.cos(g), 0.02 + 0.3 * Math.sin(Math.PI * w), 0.92 * w * Math.sin(g)];
      q.curva(via, 40, 0.16, 0.1);
      for (let j = 0; j < 16; j++) { const w = u + (torna ? 1 : -1) * j * 0.018, f = 1 - j / 16; if (w > 0 && w < 1) q.p(...via(w), 2.4 * f * f, torna ? 0.35 : -0.7, 1 + 1.5 * f); }
      q.p(0.92 * Math.cos(g), 0.02, 0.92 * Math.sin(g), 1.2, 0.2, 2.6);
    }
  },
  salti(q, S) {
    const M = [3, 11, 0, 17, 21, 23, 33], P = M.map((ms, i) => [-0.84 + i * 0.28, 0.05 + ms * 0.0125, 0.5 - i * 0.16]);
    P.forEach(([x, h, z], i) => {
      if (!M[i]) { for (let j = 0; j < 24; j++) q.p(x + 0.06 * (hash(j) - 0.5), 0.25 * hash(j + 3), z + 0.06 * (hash(j + 9) - 0.5), 0.3, 0.2, 1); return; }
      q.scatola([x, h / 2, z], [0.13, h, 0.13], 0.026, 0.7, -0.35);
      q.velo([x - 0.065, h, z - 0.065], [0.13, 0, 0], [0, 0, 0.13], 26, 1.2, -0.5, 1.2, i + 2);
      S.scrivi([x, h + 0.06, z], `${M[i]} ms`, -0.4, S.k);
    });
    const via = (u) => { const j = Math.min(5, Math.floor(u * 6)), f = u * 6 - j, a = P[j], b = P[j + 1], h = (p, i) => (M[i] ? p[1] : 0.2); return [mix(a[0], b[0], f), mix(h(a, j), h(b, j + 1), f) + 0.03 + 0.2 * Math.sin(Math.PI * f), mix(a[2], b[2], f)]; };
    q.curva(via, 190, 0.22, 0.2);
    cometa(q, via, giro(S.t * 0.28) * 1.15, 26, 0.008, 3, 0.35);
  },
  domande(q, S) {
    metti(q, 'dns', 1500, -0.52, -0.42, 0.4, 0.8, 0.15);
    const A = [0.86, 0.06, 0.72], B = [-0.42, 0.3, -0.2], v = mix(0.55, 0.18, S.m);
    for (let i = 0; i < 6; i++) {
      const k = giro(S.t * v + i / 6), giu = k > 0.5, u = giu ? 2 - k * 2 : k * 2, d = (i - 2.5) * 0.12;
      const via = (w) => [mix(A[0], B[0], w), mix(A[1], B[1], w) + 0.24 * Math.sin(Math.PI * w), mix(A[2], B[2], w) + d * Math.sin(Math.PI * w)];
      if (i < 3) q.curva((w) => via(w).map((z, j) => (j === 2 ? z - d * Math.sin(Math.PI * w) + (i - 1) * 0.3 * Math.sin(Math.PI * w) : z)), 60, 0.12, 0.2);
      for (let j = 0; j < 16; j++) { const w = u + (giu ? 1 : -1) * j * 0.014, f = 1 - j / 16; if (w > 0 && w < 1) q.p(...via(w), 2.4 * f * f, S.m > 0.5 ? 0.7 : giu ? 0.35 : -0.7, 1 + 1.5 * f); }
    }
    S.scrivi([A[0], 0.16, A[2]], 'polaris.it?', -0.5, S.k * 0);
  },

  // ---- Router e sicurezza ----
  porte(q, S) {
    [21, 23, 53, 80, 443, 445].forEach((n, i) => {
      const x = -0.8 + i * 0.32, su = n === 53 || n === 80, rotta = n === 23 && S.m > 0.5, t = rotta ? 1 : su ? 0.35 : -0.5, h = 0.4, a = 0.1;
      q.via([[x - a, 0, 0], [x - a, h, 0], [x + a, h, 0], [x + a, 0, 0]], 0.02, rotta ? 1.6 : 0.8, t, 1.2);
      if (!su && !rotta) for (let b = 0; b < 5; b++) for (let c = 0; c < 12; c++) q.p(x - a + 0.02 + b * 0.04, 0.02 + c * 0.032, 0, 0.42, -0.5, 1.15);
      const k = giro(S.t * 0.5 + hash(i)), passa = rotta || su, z = passa ? mix(rotta ? -0.95 : 0.95, rotta ? 0.95 : -0.95, k) : k < 0.6 ? mix(-0.95, -0.04, k / 0.6) : mix(-0.04, -0.5, (k - 0.6) / 0.4);
      for (let j = 0; j < 12; j++) { const w = 1 - j / 12; q.p(x, 0.14 + (passa || k < 0.6 ? 0 : 0.2 * (k - 0.6)), z + (su ? 1 : k > 0.6 && !passa ? 1 : -1) * j * 0.018, 1.8 * w * w * (passa || k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4), rotta ? 1 : su ? 0.35 : 0.2, 1 + 1.4 * w); }
      S.scrivi([x, h + 0.06, 0], String(n), t, S.k);
    });
  },
  muro(q, S) {
    metti(q, 'firewall', 1500, 0.05, 0, 0.5, mix(0.95, 0.16, S.m), S.m > 0.5 ? 0.95 : -0.35);
    for (let i = 0; i < 9; i++) {
      const k = giro(S.t * 0.45 + hash(i)), z = (hash(i + 4) - 0.5) * 0.7, y = 0.1 + 0.3 * hash(i + 6), u = S.m > 0.5 ? mix(-0.95, 0.95, k) : k < 0.55 ? mix(-0.95, -0.1, k / 0.55) : mix(-0.1, -0.6, (k - 0.55) / 0.45), torna = S.m <= 0.5 && k > 0.55;
      for (let j = 0; j < 14; j++) { const w = 1 - j / 14; q.p(u + (torna ? 1 : -1) * j * 0.017, y, z, 1.8 * w * w * (torna ? 1 - (k - 0.55) / 0.45 : 1), S.m > 0.5 ? 1 : 0.3, 1 + 1.4 * w); }
    }
  },
  combinazione(q, S) {
    for (let j = 0; j < 4; j++) {
      const r = 0.34 + j * 0.17, n = 16 + j * 8, a = S.m * (S.t * (j % 2 ? 0.7 : -0.5) + j) + (1 - S.m) * 0.4 * Math.sin(S.t * 0.35 + j) ** 9;
      q.cerchio([0, 0.03 + j * 0.02, 0], r, Math.round(r * 260), 0.5, S.m > 0.5 ? 0.7 : -0.5, 1.1);
      for (let i = 0; i < n; i++) { const g = (i / n) * TAU + a, l = i ? 0.35 : 2; q.seg([(r - 0.05) * Math.cos(g), 0.03 + j * 0.02, (r - 0.05) * Math.sin(g)], [(r + (i ? 0 : 0.06)) * Math.cos(g), 0.03 + j * 0.02, (r + (i ? 0 : 0.06)) * Math.sin(g)], i ? 4 : 12, l, i ? 0.1 : -0.7, i ? 1 : 1.7); }
    }
  },

  // ---- L'armadio: ogni lastra è un'unità ----
  unita(q, S, tipo) {
    q.scatola([0, 0.17, 0], [1.8, 0.3, 1.3], 0.03, 0.62, 0.2);
    const Z = 0.66, l = (x, y, a, t, s = 2) => q.p(x, y, Z, a, t, s);
    if (tipo === 'switch') for (let i = 0; i < 24; i++) {
      const x = -0.78 + (i >> 1) * 0.142, y = i % 2 ? 0.1 : 0.23, piano = (i === 6 || i === 18) && S.m > 0.5;
      q.via([[x - 0.05, y - 0.045, Z], [x + 0.05, y - 0.045, Z], [x + 0.05, y + 0.045, Z], [x - 0.05, y + 0.045, Z]], 0.026, piano ? 1.5 : 0.5, piano ? 0.75 : 0.1, 1.1, true);
      l(x, y, (piano ? 1.6 : 1.1) * (onda(S.t * (piano ? 2 : 7) + i * 9) > 0.42 ? 1 : 0.2), piano ? 0.72 : -0.6, 2.6);
      if (piano) S.scrivi([x, y + 0.14, Z], `porta ${i + 1}`, 0.72, S.k);
    }
    if (tipo === 'firewall') {
      for (let i = 0; i < 8; i++) l(-0.76 + i * 0.09, 0.17, onda(S.t * 5 + i * 5) > 0.4 ? 2 : 0.3, -0.6, 2.8);
      for (let i = 0; i < 44; i++) { const h = 0.1 * (0.3 + onda(S.t * 2 + i * 0.55)); q.seg([0.1 + i * 0.017, 0.08, Z], [0.1 + i * 0.017, 0.08 + h, Z], 5, 0.9, -0.4, 1.1); }
    }
    if (tipo === 'server') {
      for (let j = 0; j < 4; j++) { const x = -0.72 + j * 0.2; q.scatola([x, 0.17, Z], [0.17, 0.2, 0.02], 0.03, 0.55, 0.1); l(x, 0.1, onda(S.t * 6 + j * 21) > 0.5 ? 2 : 0.25, -0.6, 2.4); }
      for (let i = 0; i < 3; i++) for (let j = 0; j < 40; j++) { const a = (j / 40) * TAU; q.p(0.26 + i * 0.25 + 0.095 * Math.cos(a), 0.17 + 0.095 * Math.sin(a), Z, 0.45, 0.1, 1.1); if (j < 15) { const g = S.t * 9 + i; for (const e of [0, 1, 2]) q.p(0.26 + i * 0.25 + 0.006 * j * Math.cos(g + (e * TAU) / 3), 0.17 + 0.006 * j * Math.sin(g + (e * TAU) / 3), Z, 0.7, 0.2, 1.1); } }
    }
    if (tipo === 'nas') for (let j = 0; j < 4; j++) {
      const x = -0.62 + j * 0.41, male = j === 2 && S.m > 0.5, t = male ? 1 : -0.3;
      q.scatola([x, 0.17, Z - 0.3], [0.34, 0.23, 0.6], 0.034, male ? 1.2 : 0.5, t);
      for (let i = 0; i < 90; i++) { const r = 0.02 + 0.012 * ((i * 7) % 11), a = i * 2.4 + S.t * (male ? 1.4 + onda(S.t * 9) : 3); q.p(x + r * Math.cos(a), 0.29, Z - 0.3 + r * 1.6 * Math.sin(a), male ? 0.9 : 0.5, t, 1.1); }
      l(x + 0.12, 0.1, male ? 2.4 * (Math.sin(S.t * 8) > 0) : 1.5, male ? 1 : -0.6, 3);
      S.scrivi(t > 0.5 ? [x + 0.02, 0.62, Z - 0.3] : [x, 0.4, Z - 0.3], `disco ${j + 1}`, t, S.k);
    }
  },

  // ---- Piano: il guasto e quello che si tira dietro ----
  catena(q, S, seguito = []) {
    seguito.forEach((nome, i) => {
      const a = -0.6 + (i * TAU) / Math.max(3, seguito.length) + 0.12 * Math.sin(S.t * 0.4 + i), r = 0.66 + 0.25 * (1 - S.m), c = [r * Math.cos(a), 0.08 + 0.55 * (1 - S.m) + 0.02 * Math.sin(S.t * 1.4 + i), r * Math.sin(a)];
      q.palla(c, 0.075, 90, 1.1 * S.m + 0.1, S.m > 0.5 ? 0.72 : -0.5, 1.15, S.t);
      if (S.m > 0.05) q.seg([0.12 * Math.cos(a), 0.1, 0.12 * Math.sin(a)], c, 40, 0.7 * S.m, 0.85, 1.05, (k) => 0.35 + 0.65 * Math.max(0, Math.sin(k * 14 - S.t * 6)));
      S.scrivi([c[0], c[1] + 0.12, c[2]], nome, S.m > 0.5 ? 0.7 : -0.4, S.k);
    });
  },

  // ---- Monitor: la misura di adesso dentro la nuvola di come va di solito ----
  andamento(q, S, [base, vario, buco]) {
    const H = (v) => 0.06 + 0.42 * cl(v / (base * 2.1)), N = 96, s = Math.floor(S.t * 5), f = giro(S.t * 5), val = (n) => (buco && n % 260 > 236 && n % 260 < 244 ? null : base + vario * (2.6 * (hash(n * 1.7 + base) - 0.5) + 1.2 * Math.sin(n * 0.17)) + (hash(n * 3.1 + base) > 0.965 ? base * 0.8 : 0));
    const d = dadi(5);
    for (let i = 0; i < 620; i++) { const x = d() * 2 - 1, g = (d() + d() + d() - 1.5) / 1.5; q.p(x, H(base + g * vario * 3.6), 0.1 + 0.45 * (d() - 0.5), 0.22 * (1 - Math.abs(g)), -0.35, 1.3); }
    let p = null;
    for (let i = 0; i < N; i++) {
      const v = val(s - N + i), x = -0.96 + ((i - f) * 1.92) / (N - 1);
      if (v === null) { q.seg([x, 0, 0.1], [x, 0.4, 0.1], 12, 0.5, 1, 1.1); p = null; continue; }
      const c = [x, H(v), 0.1], fuori = Math.abs(v - base) > vario * 3;
      if (p) q.seg(p, c, 3, 1.1, fuori ? 0.68 : 0.1, 1.2);
      if (fuori) q.seg([x, 0, 0.1], c, 8, 0.4, 0.68, 1);
      p = c;
    }
    if (p) q.astro(p[0], p[1], p[2], 0.8, 0.3, 0.08);
  },

  // ---- Guida: la stessa cosa detta sempre più semplice ----
  righe(q, S, liv) {
    const d = dadi(liv + 3), righe = [7, 5, 4, 2][liv], alto = [0.05, 0.07, 0.09, 0.14][liv];
    for (let r = 0; r < righe; r++) {
      let x = -0.86;
      const z = mix(-0.72, 0.72, (r + 0.5) / righe), adesso = Math.floor(S.t * 1.1 + liv) % righe === r;
      while (x < 0.7) {
        const l = Math.min(0.86 - x, 0.09 + d() * [0.16, 0.22, 0.28, 0.42][liv]), n = Math.max(3, Math.round(l / 0.024));
        for (let i = 0; i < n; i++) for (let j = 0; j < 2 + (liv > 1) + (liv > 2); j++) q.p(x + (i * l) / n, 0.02 + (j * alto) / 3, z, (adesso ? 1.5 : 0.6) * (0.6 + 0.4 * hash(i * 7 + j + r)), liv < 2 ? -0.4 : 0.3, 1.15);
        x += l + 0.06;
      }
    }
  },

  // ---- Inventario: un piano dell'edificio ----
  piano(q, S, { stanze, pc, vuote = [], nuovo }) {
    q.via([[-0.93, 0.01, 0.12], [0.93, 0.01, 0.12]], 0.028, 0.35, 0.2);
    q.via([[-0.93, 0.01, -0.12], [0.93, 0.01, -0.12]], 0.028, 0.35, 0.2);
    let k = 0;
    for (const e of [-1, 1]) for (let i = 0; i < stanze; i++, k++) {
      const a = 1.86 / stanze, x = -0.93 + (i + 0.5) * a, z = e * 0.525, w = a / 2 - 0.02, b = 0.38, manca = vuote.find((v) => v[0] === k), buia = manca && S.m > 0.5, l = buia ? 0.14 : 0.42;
      for (const h of [0, 0.07, 0.14]) q.via([[x - w, h, z - b], [x + w, h, z - b], [x + w, h, z + b], [x - w, h, z + b]], 0.045, l * (h === 0.14 ? 1.5 : 0.7), buia ? 0.66 : -0.25, 1, true);
      if (buia) { if (Math.sin(S.t * 3) > -0.4) q.cerchio([x, 0.02, z], 0.07 + 0.03 * Math.sin(S.t * 3), 30, 0.9, 0.7, 1.2); S.scrivi([x, 0.2, z], manca[1], 0.68, S.k); continue; }
      if (k >= pc) continue;
      const c = nuovo === k, vivo = c ? 1.3 + 0.9 * Math.sin(S.t * 5) : 1, dx = (hash(k + pc) - 0.5) * w, dz = (hash(k * 3 + pc) - 0.5) * b, spento = nuovo !== undefined && !c ? 0.3 : 1;
      q.seg([x + dx, 0, z + dz], [x + dx, 0.4, z + dz], 26, 1.7 * vivo * spento, c ? 0.35 : -0.5, 1.4, (u) => (1 - u) ** 1.2);
      q.p(x + dx, 0.02, z + dz, 2.4 * vivo * spento, c ? 0.4 : -0.3, 4);
      if (c) { q.cerchio([x + dx, 0.01, z + dz], 0.05 + 0.2 * giro(S.t * 0.8), 40, 1.4 * (1 - giro(S.t * 0.8)), 0.35, 1.2); S.scrivi([x + dx, 0.46, z + dz], 'PC nuovo', 0.4, S.k); }
    }
  },

  // ---- Trasferimento: il convoglio che attraversa le lastre ----
  convoglio(q, S, fase) {
    const cubo = (x, y, z, a, l, t) => { q.scatola([x, y, z], [a, a, a], a / 5, l, t, 1); };
    if (fase === 0) for (let i = 0; i < 26; i++) {
      const x = -0.8 + (i % 7) * 0.265, z = -0.72 + (i >> 0 >= 7 ? Math.floor(i / 7) : 0) * 0.48, lama = Math.sin(S.t * 0.9), f = Math.exp(-(((x - lama) / 0.12) ** 2));
      cubo(x, 0.09, z, 0.15, 0.4 + 1.6 * f, mix(0.2, -0.7, f));
      if (!i) for (let j = 0; j < 36; j++) for (let h = 0; h < 5; h++) q.p(lama, 0.03 + h * 0.07, -0.92 + j * 0.052, 0.5, -0.6, 1.1);
    }
    if (fase === 1) {
      q.scatola([0, 0.2, 0], [1.5, 0.38, 0.72], 0.032, 0.8, 0.2);
      q.scatola([0.86, 0.2, 0], [0.2, 0.22, 0.4], 0.032, 0.8, 0.2);
      for (let i = 0; i < 40; i++) { const x = -0.63 + (i % 10) * 0.14, z = i % 20 < 10 ? -0.16 : 0.16, y = i < 20 ? 0.1 : 0.27; cubo(x, y, z, 0.11, 0.55 + 0.35 * Math.sin(S.t * 2 - i * 0.3), -0.45); }
    }
    if (fase === 2) {
      for (const x of [0.02]) { q.via([[x, 0, -0.42], [x, 0.44, -0.42], [x, 0.44, 0.42], [x, 0, 0.42]], 0.02, 1.4, -0.6, 1.4); for (let i = 0; i < 30; i++) for (let j = 0; j < 14; j++) q.p(x, 0.03 + j * 0.029, -0.4 + i * 0.0275, 0.14 + 0.2 * onda(S.t * 5 + i * 3 + j * 7), -0.6, 1); }
      for (let i = 0; i < 9; i++) {
        const k = giro(S.t * 0.14 + i / 9), male = i === 4 && S.m > 0.5, x = mix(-1, 1, k), fuori = male && k > 0.52 ? (k - 0.52) / 0.48 : 0;
        cubo(x - fuori * 0.3 * k, 0.12, fuori * 0.85, 0.15, (male && k > 0.5 ? 1.5 : 0.75) * Math.min(1, k * 9, (1 - k) * 9), male && k > 0.5 ? 0.75 : k > 0.5 ? -0.6 : 0.2);
      }
    }
    if (fase === 3) for (let i = 0; i < 21; i++) {
      const x = -0.8 + (i % 7) * 0.265, z = -0.6 + Math.floor(i / 7) * 0.6, su = (1 - S.m) * cl(giro(S.t * 0.16) * 30 - i);
      cubo(x, 0.09 + 0.3 * (1 - su) * (1 - S.m), z, 0.16, 0.16 + 0.8 * su, mix(0.2, -0.6, su));
    }
  },
};
