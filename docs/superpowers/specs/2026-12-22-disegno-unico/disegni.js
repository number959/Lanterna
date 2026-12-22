// L'interno delle stelle. I disegni sono quelli di Polaris (core/src/ui/cielo/disegni.ts): qui ci sono solo i dati finti che li muovono, e i
// disegni che nella pagina hanno qualcosa in più, come il Wi-Fi in diretta. Misure: x e z da -1 a 1, y è l'altezza.
// S.m = quanto è guasta (0 bene, 1 male), S.k = quanto è aperta, S.t = il tempo, S.scrivi(punto, testo, tono, luce).
import { ansa, caso, corona, disegna, filo, fiume, grano, lume, massa, tra } from '../../../../core/src/ui/cielo/disegni';
import { giro } from '../../../../core/src/ui/cielo/lib';
import { hash, onda } from './lib.js';
import { cl, mix, TAU } from './luce.js';
import { sopra } from './valori.mjs';
import { dBm, forza, posto, tonoDi } from './vivo.js';

/** Il disegno di Polaris, con i dati di adesso. */
const polaris = (dati) => (q, S, ...a) => disegna(q, S, dati(S, ...a));
const male = (S) => S.m > 0.5;

export const DISEGNI = {
  // ---- Computer ----
  scie: polaris((S) => ({ tipo: 'scie', programmi: male(S) ? 14 : 5, lente: male(S) ? 2 : 0, secondi: mix(48, 118, S.m) })),
  cristallo: polaris((S) => ({ tipo: 'cristallo', usata: mix(0.62, 0.93, S.m) })),
  disco(q, S) {
    disegna(q, S, { tipo: 'disco', libero: mix(0.39, 0.045, S.m) });
    if (S.k > 0.3) for (const [k, che] of [[0.3, 'oggi'], [0.92, '5 anni fa']]) S.scrivi([k * Math.cos(2.5), 0.22, k * Math.sin(2.5)], che, 0.3, S.k);
  },
  giorni: polaris((S) => ({ tipo: 'giorni', giorni: 9, adesso: 9, fatti: (male(S) ? [2, 3, 5, 6, 8] : [6]).map((n) => ({ x: n + 0.71 })) })),

  // ---- Wi-Fi, in diretta ----
  segnale(q, S) {
    const alto = (d) => 0.5 * cl((d + 98) / 56), ult = S.storia.slice(-44), z = mix(0.46, 0.72, S.k);
    ult.forEach((r, i) => {
      const x = mix(0.92, -0.92, (ult.length - 1 - i) / 43), w = i === ult.length - 1 ? 2.2 : 1, n = S.storia.length - ult.length + i;
      if (r.collegato) {
        const h = alto(r.rssi), t = tonoDi(r.rssi);
        for (let j = 0; j < 14; j++) { const k = caso(n * 31 + j) ** 0.7; grano(q, x + 0.03 * (caso(n * 17 + j) - 0.5), h * k, z + 0.03 * (caso(n * 13 + j) - 0.5), 1.1 * w * (0.2 + k), t, caso(n * 7 + j)); }
        if (w > 1) lume(q, [x, h, z], 1.1, t, 0.09); else q.p(x, h, z, 1.5, t, 1.9);
      } else q.seg([x, 0, z], [x, 0.36, z], 10, 0.7, 1, 1.1);
      if (r.rumore !== undefined) q.p(x, alto(r.rumore), z, 0.9, r.rumore > -85 ? 0.95 : 0.35, 1.5);
    });
    // Aperta, si vede il campo stanza per stanza: è il giro fatto dal tecnico.
    if (S.k < 0.04) return;
    const campo = (x, y) => -45 - 12 * Math.hypot(x + 0.55, y + 0.62) - (x > 0.36 ? 1 : 0) - (x > -0.2 ? 15 : 0) - (y > -0.28 ? 4 : 0);
    for (let i = 0; i < 2200; i++) {
      const x = -0.95 + 1.9 * caso(i), y = -0.95 + 1.4 * caso(i + 2500), d = campo(x, y);
      grano(q, x, 0.34 * forza(d) + 0.012 * Math.sin(S.t * 2 - 9 * Math.hypot(x + 0.55, y + 0.62)), y, S.k * (0.35 + 1.5 * forza(d) ** 2), tonoDi(d), caso(i + 5000));
    }
    for (const [x, y, n] of [[-0.58, -0.4, 'Soggiorno'], [0.08, -0.4, 'Studio'], [0.68, -0.5, 'Camera'], [0.68, 0.16, 'Bagno']]) S.scrivi([x, 0.1, y], [n, dBm(campo(x, y))], tonoDi(campo(x, y)), S.k);
    for (const [a, b] of [[[-0.2, 0.02, -0.95], [-0.2, 0.02, 0.45]], [[-0.95, 0.02, 0.45], [0.36, 0.02, 0.45]], [[0.36, 0.02, -0.95], [0.36, 0.02, 0.45]]]) filo(q, tra(a, b), 90, 1.1 * S.k, 0.3, 3, 0.012);
  },
  canale(q, S) {
    const { v, V, k } = S, miei = sopra(v), X = (u) => mix(-0.93, 0.93, u);
    // Ogni rete è una nebulosa sulla sua parte di banda: alta quanto è forte. Aperta la stella, una per fila e il suo nome accanto.
    const blocco = (canale, largo, dbm, z, t, l, nome) => {
      const [c, w] = posto(v.banda, canale, largo), h = 0.08 + 0.42 * forza(dbm), a = Math.max(0.035, X(c + w) - X(c)) * 0.92;
      massa(q, [X(c), 0, z], [a * 2, h, 0.2], Math.round(90 + 340 * a), 1.25 * l, t, canale);
      filo(q, tra([X(c) - a, h, z], [X(c) + a, h, z]), Math.round(18 + 80 * a), 2.4 * l, t, canale, 0.012);
      if (nome) S.scrivi(X(c) + a > 0.35 ? [X(c) - a - 0.05, 0.05, z] : [X(c) + a + 0.05, 0.05, z], nome, t > 0 ? 0.62 : -0.5, k, X(c) + a > 0.35 ? 'right' : 'left');
    };
    if (V.su > 0.1) blocco(v.canale, v.largo, V.rssi, mix(0, -0.02, k), -0.6, V.su * (V.mio ? 1.5 : 0.7), 'la tua rete');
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
      const z = 0.14 + ((j + giro(S.t * 7)) * 0.82) / 34, quando = Math.floor(S.t * 7) - j, parla = tutti.filter((w) => hash(quando * 3.1 + w[3] * 17) < 0.25 + 0.6 * V.occ);
      for (let i = 0; i < 56; i++) {
        const x = (i + caso(quando * 57 + i)) / 56, f = parla.reduce((m, w) => m + (Math.abs(x - w[0]) < w[1] ? w[2] : 0), 0);
        if (f > 0.05) grano(q, X(x), 0.012, z, 1.6 * k * Math.min(1.3, 0.3 + 0.6 * f) * (1 - (0.75 * j) / 34), f > 0.9 ? 0.72 : 0.15, caso(quando * 31 + i));
      }
    }
  },
  /** Con `quante` è la linea di casa, se no il collegamento Wi-Fi di adesso: quello che va rispedito scoppia. */
  corsie(q, S, quante) {
    if (quante) return disegna(q, S, { tipo: 'corsie', giu: 94, su: 28 });
    const { V } = S, C = (S.corse ??= []), m = Math.max(1, Math.round(V.corsie)) * 2, z = (j) => mix(-0.78, 0.78, (j + 0.5) / m);
    fiume(q, Array.from({ length: m }, (_, j) => ({ z: z(j), arriva: j < m / 2 })), S.t * (0.4 + V.vel), Math.min(0.3, 0.9 / m));
    if (V.su > 0.5 && (S.nasce = (S.nasce ?? 0) - S.dt * (V.mio ? 1 : 0.15)) < 0) {
      S.nasce = mix(0.4, 0.05, V.vel) * (0.6 + 0.8 * S.d());
      C.push({ j: Math.floor(S.d() * m), k: 0, rotto: S.d() * 100 < V.rip ? 0.3 + 0.4 * S.d() : 9 });
    }
    for (let i = C.length - 1; i >= 0; i--) {
      const c = C[i], arriva = c.j < m / 2;
      c.k += S.dt * mix(1.3, 0.35, cl(V.ms / 60)) * (V.mio ? 1 : 0.12);
      if (c.k > 1.1 || c.j >= m) { C.splice(i, 1); continue; }
      const ko = c.k > c.rotto;
      for (let r = 0; r < 20; r++) {
        const k = c.k - r * 0.013, w = 1 - r / 20, x = mix(-1, 1, arriva ? k : 1 - k);
        if (k > 0 && k < 1) q.p(x, 0.05 + (ko ? 0.3 * hash(r + i) * (c.k - c.rotto) * 3 : 0), z(c.j) + ansa(x) + (ko ? (hash(r) - 0.5) * (c.k - c.rotto) : 0), 2.7 * w * w, ko ? 1 : arriva ? -0.8 : 0.4, 1 + 1.4 * w);
      }
    }
  },
  scudo: polaris((S) => ({ tipo: 'scudo', buchi: S.m * 0.4 })),

  // ---- Rete locale ----
  corde: polaris(() => ({ tipo: 'corde', corde: [['router', 3], ['NAS', 4], ['stampante', 7], ['TV', 9], ['telefono', 18]].map(([nome, ms]) => ({ nome, ms })) })),
  /** Dove il filo è rotto l'impulso sbatte e torna indietro. */
  coppie(q, S) {
    for (let c = 0; c < 4; c++) {
      const rotta = c > 1 && male(S), z = -0.66 + c * 0.44, fine = rotta ? 0.28 + 0.12 * (c - 2) : 0.96, treccia = (f) => (k) => { const x = mix(-0.96, fine, k); return [x, 0.13 + 0.07 * Math.sin(x * 13 + f), z + 0.07 * Math.cos(x * 13 + f)]; };
      filo(q, tra([-0.96, 0.13, z], [fine, 0.13, z]), Math.round(90 * (fine + 0.96)), rotta ? 0.35 : 0.6, rotta ? 0.6 : -0.3, c + 1, 0.24);
      const k = giro(S.t * 0.55 + c * 0.13), torna = rotta && k > 0.5;
      for (const f of [0, Math.PI]) {
        filo(q, treccia(f), Math.round(135 * (fine + 0.96)), rotta ? 0.8 : 1.15, rotta ? 0.55 : -0.3, c * 2 + f, 0.008);
        q.cometa(torna ? (u) => treccia(f)(1 - u) : treccia(f), rotta ? giro(k * 2) * 1.1 : k * 1.12, 22, 0.007, 2.4, torna ? 1 : rotta ? 0.7 : -0.7);
      }
      if (rotta) {
        filo(q, tra([fine + 0.08, 0.13, z], [0.96, 0.13, z]), 50, 0.25, 0.6, c + 5, 0.16);
        lume(q, [fine, 0.13, z], 0.35 + 1.5 * Math.exp(-(((k - 0.5) / 0.05) ** 2)), 1, 0.11);
      }
      S.scrivi([-0.96, 0.27, z], ['1-2', '3-6', '4-5', '7-8'][c], rotta ? 0.9 : -0.4, S.k);
    }
  },
  interruttore(q, S) {
    massa(q, [0, 0.02, -0.34], [1.5, 0.24, 0.42], 1200, 1.1, 0.12, 4);
    filo(q, tra([-0.75, 0.27, -0.13], [0.75, 0.27, -0.13]), 130, 1.2, 0.2, 2, 0.012);
    for (let i = 0; i < 8; i++) {
      const x = -0.6 + i * 0.1714, usata = i % 3 !== 2;
      lume(q, [x, 0.14, -0.1], usata ? 0.6 + 0.7 * (onda(S.t * 6 + i * 13) > 0.5) : 0.28, usata ? -0.6 : 0.2, 0.06);
      if (!usata) continue;
      const via = (u) => [mix(x, x * 1.5, u), 0.14 * (1 - u) ** 2 + 0.03, mix(-0.08, 0.9, u)];
      filo(q, via, 110, 0.7, 0, i + 1, 0.014);
      q.cometa(via, giro(S.t * 0.6 + hash(i)) * 1.2, 14, 0.028, 2.2, -0.6);
      lume(q, via(1), 0.7, 0.25, 0.07);
    }
  },
  /** La casa di notte: ogni apparecchio lascia una scia lunga quanto è rimasto acceso. */
  stelle(q, S) {
    const g = S.t * 0.06, ORE = [24, 24, 22, 19, 24, 12, 9, 24, 15, 24, 6, 8];
    corona(q, [0, 0.02, 0], 0.34, 460, 1.1, 0.15);
    q.astro(0, 0.03, 0, 1.4, 0.3, 0.19);
    ORE.forEach((ore, i) => {
      const r = 0.2 + i * 0.066, fine = i === 5 && male(S), a0 = hash(i * 3) * TAU + g, arco = (ore / 24) * TAU * 0.92, n = Math.round(arco * r * 74), c = [r * Math.cos(a0), 0.02, r * Math.sin(a0)];
      for (let j = 0; j < n; j++) {
        const s = i * 211 + j, u = (j + caso(s)) / n, a = a0 - u * arco, b = r + 0.02 * (caso(s + 900) - 0.5), buco = fine && u < 0.18;
        if (!buco || j % 6 < 2) grano(q, b * Math.cos(a), 0.02, b * Math.sin(a), buco ? 1 : 2.1 * (1 - u) ** 1.3 + 0.2, fine ? (buco ? 1 : 0.6) : mix(-0.4, 0.3, hash(i)), caso(s + 1700));
      }
      lume(q, c, fine ? 0.8 + 0.4 * Math.sin(S.t * 5) : 1, fine ? 1 : 0.25);
      if (fine) S.scrivi([c[0], 0.11, c[2]], 'telecamera, 17:30', 0.95, S.k);
    });
    if (!male(S)) S.scrivi([0, 0.27, 0], 'router', 0.3, S.k);
  },

  // ---- Internet ----
  sito: polaris((S) => ({ tipo: 'sito', ms: mix(33, 90, S.m), persi: 6 * S.m })),
  salti: polaris(() => ({ tipo: 'salti', ms: [3, 11, null, 17, 21, 23, 33] })),
  domande: polaris((S) => ({ tipo: 'domande', server: [{ nome: 'router', ms: mix(34, 118, S.m), usato: true }, { nome: 'Cloudflare', ms: 14 }, { nome: 'Google', ms: 21 }] })),

  // ---- Router e sicurezza ----
  porte: polaris((S) => ({ tipo: 'porte', porte: [21, 23, 53, 80, 443, 445].map((n) => ({ n, aperta: n === 53 || n === 80 || (n === 23 && male(S)), male: n === 23 && male(S) })) })),
  muro: polaris((S) => ({ tipo: 'muro', barriere: ['Rete aziendale', 'Rete privata', 'Rete pubblica'].map((nome) => ({ nome, su: !male(S) })) })),
  combinazione: polaris((S) => ({ tipo: 'combinazione', anelli: [{ nome: 'BitLocker', ok: !male(S) }, { nome: 'TPM', ok: true }, { nome: 'Chiave salvata', ok: !male(S) }] })),

  // ---- L'armadio: ogni stella è un'unità ----
  unita(q, S, tipo) {
    const Z = 0.62, l = (x, y, a, t, s = 2) => q.p(x, y, Z, a, t, s);
    massa(q, [0, 0.02, 0], [1.8, 0.3, 1.2], 1500, 0.7, 0.05, 2);
    for (const y of [0.02, 0.33]) filo(q, tra([-0.9, y, Z], [0.9, y, Z]), 170, 1.3, 0.2, 3, 0.012);
    if (tipo === 'switch') for (let i = 0; i < 24; i++) {
      const x = -0.78 + (i >> 1) * 0.142, y = i % 2 ? 0.1 : 0.24, piano = (i === 6 || i === 18) && male(S);
      lume(q, [x, y, Z], (piano ? 1.2 : 0.8) * (onda(S.t * (piano ? 2 : 7) + i * 9) > 0.42 ? 1 : 0.3), piano ? 0.75 : -0.6, piano ? 0.09 : 0.055);
      if (piano) S.scrivi([x, y + 0.14, Z], `porta ${i + 1}`, 0.72, S.k);
    }
    if (tipo === 'firewall') {
      for (let i = 0; i < 8; i++) lume(q, [-0.76 + i * 0.09, 0.17, Z], onda(S.t * 5 + i * 5) > 0.4 ? 0.9 : 0.25, -0.6, 0.05);
      for (let i = 0; i < 44; i++) { const h = 0.16 * (0.3 + onda(S.t * 2 + i * 0.55)); for (let j = 0; j < 9; j++) grano(q, 0.1 + i * 0.017, 0.07 + h * caso(i * 9 + j), Z, 1.6, -0.4, caso(i * 13 + j)); }
    }
    if (tipo === 'server') {
      for (let j = 0; j < 4; j++) { const x = -0.72 + j * 0.2; massa(q, [x, 0.07, Z], [0.16, 0.2, 0.02], 70, 1.3, 0.1, j + 3); lume(q, [x, 0.1, Z], onda(S.t * 6 + j * 21) > 0.5 ? 0.9 : 0.2, -0.6, 0.05); }
      for (let i = 0; i < 3; i++) {
        const c = 0.26 + i * 0.25;
        filo(q, (u) => [c + 0.1 * Math.cos(u * TAU), 0.18 + 0.1 * Math.sin(u * TAU), Z], 90, 1.4, 0.1, i + 2, 0.012);
        for (let j = 0; j < 45; j++) { const g = S.t * 9 + i + ((j % 3) * TAU) / 3 - 0.006 * j, r = 0.0062 * (j / 3); l(c + r * Math.cos(g), 0.18 + r * Math.sin(g), 0.7, 0.2, 1.1); }
      }
    }
    if (tipo === 'nas') for (let j = 0; j < 4; j++) {
      const x = -0.62 + j * 0.41, rotto = j === 2 && male(S), t = rotto ? 1 : -0.3, z = Z - 0.3;
      for (let i = 0; i < 260; i++) { const r = 0.16 * Math.sqrt(caso(i + j * 300)), a = TAU * caso(i * 3 + j) + S.t * (rotto ? 1.4 + onda(S.t * 9) : 3) * (1.3 - 3 * r); grano(q, x + r * Math.cos(a), 0.34, z + 1.5 * r * Math.sin(a), rotto ? 1.7 : 1.1, t, caso(i * 7 + j)); }
      lume(q, [x, 0.35, z], rotto ? 1.3 * (Math.sin(S.t * 8) > 0) : 0.7, t, 0.1);
      S.scrivi([x, rotto ? 0.6 : 0.44, z], `disco ${j + 1}`, t, S.k);
    }
  },

  catena: polaris((_S, seguito = []) => ({ tipo: 'catena', seguito })),

  // ---- Monitor: la misura di adesso dentro la nuvola di come va di solito ----
  andamento: polaris((S, [base, vario, buco]) => {
    const s = Math.floor(S.t * 5), val = (n) => (buco && n % 260 > 236 && n % 260 < 244 ? null : base + vario * (2.6 * (hash(n * 1.7 + base) - 0.5) + 1.2 * Math.sin(n * 0.17)) + (hash(n * 3.1 + base) > 0.965 ? base * 0.8 : 0));
    return { tipo: 'andamento', valori: Array.from({ length: 96 }, (_, i) => val(s - 95 + i)), base, vario, scorre: giro(S.t * 5) };
  }),
  righe: polaris((_S, livello) => ({ tipo: 'righe', livello })),

  // ---- Inventario: un piano dell'edificio, di notte ----
  piano(q, S, { stanze, pc, vuote = [], nuovo }) {
    for (const z of [0.12, -0.12]) filo(q, tra([-0.93, 0.01, z], [0.93, 0.01, z]), 110, 0.7, 0.2, 3, 0.02);
    let k = 0;
    for (const e of [-1, 1]) for (let i = 0; i < stanze; i++, k++) {
      const a = 1.86 / stanze, x = -0.93 + (i + 0.5) * a, z = e * 0.525, w = a / 2 - 0.02, b = 0.38, manca = vuote.find((v) => v[0] === k), buia = manca && male(S), c = nuovo === k, spento = nuovo !== undefined && !c ? 0.4 : 1, t = buia ? 0.66 : c ? 0.35 : -0.3, l = buia ? 0.3 : (k < pc ? 1 : 0.4) * spento * (c ? 1.6 : 1);
      const giri = (u) => { const v = u * 4, f = giro(v), A = [[-w, -b], [w, -b], [w, b], [-w, b]], [x0, z0] = A[Math.floor(v) % 4], [x1, z1] = A[(Math.floor(v) + 1) % 4]; return [x + mix(x0, x1, f), z + mix(z0, z1, f)]; };
      for (let j = 0; j < 130; j++) {
        const s = k * 457 + j * 3, [px, pz] = giri((j + caso(s)) / 130), h = caso(s + 1) ** 1.8;
        grano(q, px, 0.15 * h, pz, 1.5 * l * (1 - h) + 0.1, t, caso(s + 2));
        if (j < 80) grano(q, x + 1.9 * w * (caso(s + 11) - 0.5), 0.01, z + 1.9 * b * (caso(s + 12) - 0.5), 0.75 * l, t, caso(s + 13));
      }
      if (buia) { if (Math.sin(S.t * 3) > -0.4) q.cerchio([x, 0.02, z], 0.07 + 0.03 * Math.sin(S.t * 3), 30, 0.9, 0.7, 1.2); S.scrivi([x, 0.2, z], manca[1], 0.68, S.k); continue; }
      if (k >= pc) continue;
      const vivo = (c ? 1.3 + 0.6 * Math.sin(S.t * 5) : 1) * spento, px = x + (hash(k + pc) - 0.5) * w, pz = z + (hash(k * 3 + pc) - 0.5) * b, g = giro(S.t * 0.8);
      q.seg([px, 0.04, pz], [px, 0.4, pz], 20, 1.3 * vivo, t, 1.3, (u) => (1 - u) ** 1.4);
      lume(q, [px, 0.04, pz], vivo, t, c ? 0.12 : 0.08);
      if (c) { q.cerchio([px, 0.01, pz], 0.05 + 0.2 * g, 40, 1.4 * (1 - g), 0.35, 1.2); S.scrivi([px, 0.46, pz], 'PC nuovo', 0.4, S.k); }
    }
  },

  // ---- Trasferimento ----
  convoglio: polaris((S, fase) => ({ tipo: 'convoglio', fase, corre: true, male: male(S) ? 1 : 0, parte: fase === 3 ? (1 - S.m) * cl((giro(S.t * 0.16) * 34) / 28) : 1 })),
};
