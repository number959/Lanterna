// Viaggio tra le stelle: si vola nella polvere e nelle nebulose, i pezzi della rete si incontrano per strada, e si arriva alla stella STARNET.
import { cl, colpo, dadi, G, gs, hash, mix, mix3, morbido, NT, PEZZI, r, sm, stella, TAU, tra, U, V, type Film, type P3 } from './motore';
import { abs, atan2, cos, exp, floor, fumo, gas, hypot, K, log, max, min, nebbia, PI, piedi, quando, semi, sign, sin, sparso, spento, sqrt, su, tavola } from './nascita';

// 11
const L11 = 30;
const S11 = semi(11, (d) => { const x = d() * 2 - 1, y = d() * 2 - 1, z = d(), q = hypot(x, y), a = TAU * z, n = nebbia(x * 1.7 + 1.9 * cos(a), y * 1.7 + 1.9 * sin(a), 3); return q < 1 && d() < tra(n, 0.45, 0.62) * tra(q, 0.02, 0.4) ? [x, y, z, n, nebbia(x * 1.4 + cos(a) + 20, y * 1.4 + sin(a), 6, 2)] : null; });
const volo: Film = {
  nome: 'Volo nella nebulosa', dice: 'Si vola in mezzo alle nubi. Ogni pezzo trovato si unisce al viaggio.', posa: 7.2,
  g(i, t) {
    const S = S11(), j = i * 5, f = (S[j + 2] + (2.3 * t - 0.35 * max(0, t - 11) ** 1.5) / L11) % 1, z = V.d - L11 + f * L11, vicino = V.d - z, l = tra(f, 0, 0.35) * tra(vicino, 2.4, 6), tt = mix(-0.2, 0.66, tra(S[j + 4], 0.43, 0.6)), x = S[j] * 3.3 * max(1, (1.15 * V.w) / V.h), y = S[j + 1] * 3.6;
    if (i % 5 < 2) return su(x, y, z, 0.034 * l * tra(S[j + 3], 0.44, 0.62), tt, -(24 + 22 * r(i, 7)));
    su(x, y, z, l * (0.6 + 1.3 * tra(S[j + 3], 0.45, 0.66)), tt + 0.08 * r(i, 1), 1.1 + 2 * r(i, 3) ** 6);
  },
  cam: (t) => ({ giro: 7 * sin(t * 0.23), alza: 4 * sin(t * 0.31) }), cuore: (t) => 0.15 + 0.5 * tra(t, 6, U),
  pezzo: (i, t) => { const k = morbido((t - quando(i) + 0.3) / 3.4), p = sparso(i, t, 0.95); return [p[0] * mix(0.7, 1, k), p[1] * mix(0.7, 1, k), mix(-13, p[2], k)]; },
};

// 12: le nove costellazioni della rete, a punti e fili come negli atlanti
type Disegno = { n: [number, number][]; f: [number, number][] };
const catena = (n: [number, number][], chiusa = false): Disegno => ({ n, f: n.slice(chiusa ? 0 : 1).map((_, i): [number, number] => (chiusa ? [i, (i + 1) % n.length] : [i, i + 1])) });
const arco = (R: number, m: number): [number, number][] => Array.from({ length: m }, (_, i) => { const a = PI * (0.25 + (0.5 * i) / (m - 1)); return [R * cos(a), -0.55 + R * sin(a)]; });
const unite = (...v: Disegno[]): Disegno => v.reduce((a, b) => ({ n: [...a.n, ...b.n], f: [...a.f, ...b.f.map(([i, j]): [number, number] => [i + a.n.length, j + a.n.length])] }), { n: [], f: [] } as Disegno);
const giro8 = Array.from({ length: 10 }, (_, i): [number, number] => [0.62 * cos((TAU * i) / 10), 0.62 * sin((TAU * i) / 10)]);
const FIG: Disegno[] = [
  { n: [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.12], [-0.5, -0.12], [-0.78, -0.48], [0.78, -0.48]], f: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 2]] },
  { n: [[-0.68, 0.1], [0, 0.1], [0.68, 0.1], [-0.68, -0.5], [0, -0.5], [0.68, -0.5], [0, 0.6]], f: [[6, 1], [1, 0], [1, 2], [0, 3], [1, 4], [2, 5]] },
  { n: [[-0.68, -0.45], [0.68, -0.45], [0.68, -0.08], [-0.68, -0.08], [-0.42, 0.62], [0.42, 0.62]], f: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [2, 5]] },
  unite({ n: [[0, -0.55]], f: [] }, catena(arco(0.42, 3)), catena(arco(0.8, 4)), catena(arco(1.18, 5))),
  catena([[0, 0.66], [0.52, 0.44], [0.48, -0.12], [0, -0.64], [-0.48, -0.12], [-0.52, 0.44]], true),
  { n: [[0, 0], [0, 0.62], [0.6, 0.2], [0.38, -0.52], [-0.38, -0.52], [-0.6, 0.2]], f: [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5]] },
  { n: [[0, 0.68], [-0.16, 0.12], [0.16, 0.12], [-0.27, -0.26], [0.27, -0.26], [-0.4, -0.66], [0.4, -0.66]], f: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 4], [3, 4], [3, 5], [4, 6]] },
  { n: [[-0.4, 0.62], [0.4, 0.62], [0.4, 0.2], [-0.4, 0.2], [0.4, -0.22], [-0.4, -0.22], [0.4, -0.64], [-0.4, -0.64]], f: [[0, 1], [1, 2], [2, 3], [3, 0], [2, 4], [4, 5], [5, 3], [4, 6], [6, 7], [7, 5]] },
  unite(catena(giro8, true), { n: [[0, 0.62], [0.24, 0], [0, -0.62], [-0.24, 0]], f: [[0, 1], [1, 2], [2, 3], [3, 0]] }, { n: [[-0.62, 0], [0.62, 0]], f: [[0, 1]] }),
];
/** Dove sta ogni costellazione: un giro attorno al centro, come uno zodiaco. */
const zodiaco = (i: number): P3 => { const a = PI * 0.78 - (TAU * i) / 9; return [V.w * 0.67 * cos(a), V.h * 0.7 * sin(a), -0.5 * sin(i * 2.1)]; };
const largo12 = () => min(0.36, V.w * 0.25);
const verso12 = (t: number): P3 => { let p = zodiaco(0); for (let i = 1; i < 9; i++) p = mix3(p, zodiaco(i), morbido((t - quando(i) + 1.05) / 1.05)); return mix3(p, [0, 0, 0], tra(t, 12.4, 14.7)); };
const PESI = (() => { const v: [number, number, number][] = []; FIG.forEach((c, i) => { const lung = c.f.map(([a, b]) => hypot(c.n[a][0] - c.n[b][0], c.n[a][1] - c.n[b][1])), tot = lung.reduce((a, b) => a + b, 0); let da = 0; const m = 420; lung.forEach((l, e) => { const q = Math.round((m * l) / tot); for (let j = 0; j < q; j++) v.push([i, e, (j + 0.5) / q]); da += l; }); }); return v; })();
const nove: Film = {
  nome: 'Nove costellazioni', dice: 'Ogni pezzo della rete è una costellazione che si incontra lungo il viaggio.', posa: 15, suoi: true,
  g(i, t) {
    if (i < PESI.length) {
      const [c, e, k] = PESI[i], pr = (t - quando(c) + 0.15) * 1.1 * FIG[c].f.length - e;
      if (pr < k) return spento();
      const [a, b] = FIG[c].f[e], A = FIG[c].n[a], B = FIG[c].n[b], o = zodiaco(c), s = largo12(), l = hypot(A[0] - B[0], A[1] - B[1]);
      if (k * l < 0.09 || (1 - k) * l < 0.09) return spento();
      return su(o[0] + mix(A[0], B[0], k) * s, o[1] + mix(A[1], B[1], k) * s, o[2], 0.75 + 2.4 * exp(-(((pr - k) / 0.12) ** 2)) + 0.9 * exp(-((((t * 0.35 + e * 0.37) % 1.3) - k) ** 2) * 300), 0.08, 1);
    }
    // La Via Lattea dietro.
    const u = (r(i, 0) * 2 - 1) * 4, n = nebbia(u * 1.1, 4, 0, 3), v = gs(i, 1) * (0.3 + 0.5 * n) + 0.5 * (n - 0.5), x = u * 0.55 - v * 0.8, y = u * 0.8 + v * 0.55, buio = 1 - 0.75 * exp(-(((v - 0.12 * sin(u * 2.4)) / 0.09) ** 2));
    if (i % 2) return su(x, y, -3, 0.028 * buio, 0.02 + 0.4 * r(i, 3), -(18 + 16 * r(i, 7)));
    su(x, y, -2.4 - 1.5 * r(i, 2), 0.6 * buio * (0.6 + 0.4 * sin(t * (0.5 + r(i, 3)) + 40 * r(i, 4))), 0.05 + 0.45 * r(i, 5), 1 + 1.4 * r(i, 6) ** 6);
  },
  cam: (t) => ({ guarda: verso12(t), alto: mix(mix(0.62, 0.36, tra(t, 1, 3)), 1.04, tra(t, 12.5, 14.7)), giro: 7 * sin(t * 0.3) }),
  extra(q, t, via) { FIG.forEach((c, i) => { const e = t - quando(i) + 0.15; if (e < 0) return; const o = zodiaco(i), s = largo12(); c.n.forEach(([x, y], j) => { const f = c.f.findIndex((q) => q.includes(j)), a = tra(e * 1.1 * c.f.length, f, f + 0.6); stella(q, [o[0] + x * s, o[1] + y * s, o[2]], 0.11, via * a * (0.9 + 1.2 * colpo(e * 1.1 * c.f.length, f + 0.6, 1)), 0.1, t, i * 9 + j); }); }); },
  pezzo: (i) => { const o = zodiaco(i); return [o[0], o[1] - largo12() * 0.66, o[2]]; },
};

// 13
const galassia: Film = {
  nome: 'La galassia', dice: 'Si parte da dentro un braccio della galassia e si sale, finché si vede tutta.', posa: 12.6,
  g(i, t) {
    const k = K() * 1.12, tipo = r(i, 0);
    if (tipo < 0.12) return su(gs(i, 1) * 0.17 * k, gs(i, 2) * 0.1 * k, gs(i, 3) * 0.17 * k, 0.26, 0.6, 1.2);
    const R = min(2.2, -log(1 - 0.97 * r(i, 1)) * 0.72 + 0.12), sparsa = tipo > 0.72, sp = gs(i, 3) * (sparsa ? 1.1 : 0.27 + 0.1 / (R + 0.3)), a = floor(r(i, 2) * 2) * PI + 2.03 * log(R / 0.1) + sp - 0.1 * t - (0.12 * t) / (R + 0.8), alone = tipo > 0.96, y = gs(i, 4) * (alone ? 0.5 : 0.03), q = R * k, centro = tra(R, 0.1, 0.55), scura = 1 - 0.7 * exp(-(((sp - 0.2) / 0.07) ** 2));
    if (gas(i)) return su(q * cos(a), y * k, q * sin(a), 0.045 * exp(-R * 0.5) * (sparsa ? 0.6 : 1) * (0.35 + 0.65 * centro), mix(0.58, -0.05, tra(R, 0.1, 0.9)), fumo(i, 1.2));
    su(q * cos(a), y * k, q * sin(a), (0.3 + 0.8 * exp(-(sp * sp) * 16)) * scura * (alone ? 0.4 : 1) * (0.3 + 0.7 * centro), abs(sp) < 0.07 && r(i, 5) > 0.84 ? 0.7 : mix(0.56, 0.02 + 0.15 * r(i, 6), tra(R, 0.1, 1)), 1 + 1.8 * r(i, 5) ** 6);
  },
  cam: (t) => { const e = morbido((t - 0.6) / 10.5), k = K() * 1.12; return { alza: mix(3, 50 + 14 * piedi(), e), giro: mix(-52, 6, e), alto: mix(0.26, 0.98, e), guarda: mix3([0.62 * k, 0.02, 0.85 * k], [0, 0, 0], e) }; },
  cuore: (t) => 0.5 * tra(t, 6, 12), vortice: 4.5,
  pezzo: (i, t) => { const R = 0.42 + 0.17 * i, k = K() * 1.12, a = (i % 2) * PI + 2.03 * log(R / 0.1) - 0.1 * t - (0.12 * t) / (R + 0.8); return [R * k * cos(a), 0.03, R * k * sin(a)]; },
};

// 14
const profilo = (q: number) => { const n = nebbia(q * 9, 1.5, 0, 3); return q > 0.62 && q < 0.7 ? 0.04 : 0.25 + 1.1 * tra(n, 0.35, 0.65); };
const S14 = semi(14, (d) => { const q = d(); return d() < profilo(q) * (0.5 + 0.5 * q) ? [q, profilo(q)] : null; });
const SOLE: P3 = [-0.72, 0.36, 0.59];
const anelli: Film = {
  nome: 'Gli anelli', dice: 'Si sfiorano gli anelli di un pianeta fatti di stelle, poi ci si alza e si vedono interi.', posa: 11.2,
  g(i, t) {
    const S = S14(), k = K() * 1.06, R0 = 0.62 * k, ci = cos(0.36), si = sin(0.36);
    if (i % 5 < 2) {
      const y = 1 - 2 * r(i, 0), q = sqrt(1 - y * y), a = TAU * r(i, 1) + 0.1 * t, x = q * cos(a), z = q * sin(a), X = x * ci - y * si, Y = x * si + y * ci;
      if (X * V.e[0] + Y * V.e[1] + z * V.e[2] < 0.02) return spento();
      const luce = max(0, X * SOLE[0] + Y * SOLE[1] + z * SOLE[2]), fasce = 0.35 + 1.1 * tra(nebbia(y * 6, 3, 0.03 * a, 2), 0.3, 0.7);
      return gas(i) ? su(X * R0 * 0.96, Y * R0 * 0.96, z * R0 * 0.96, 0.012 + 0.11 * luce * fasce, mix(-0.1, 0.34, cl(luce * fasce * 0.7)), fumo(i, 1)) : su(X * R0, Y * R0, z * R0, 0.1 + 1.9 * luce ** 0.8 * fasce, mix(0.02, 0.4, cl(luce * fasce * 0.7)), 1.2);
    }
    const q = S[i * 5], R = (0.92 + 1.12 * q) * k, a = TAU * r(i, 1) + 0.34 * (0.9 + q) ** -1.5 * t, x = R * cos(a), z = R * sin(a), y = 0.004 * gs(i, 2), X = x * ci - y * si, Y = x * si + y * ci, da = X * V.e[0] + Y * V.e[1] + z * V.e[2];
    if (da < 0 && hypot(X - da * V.e[0], Y - da * V.e[1], z - da * V.e[2]) < R0) return spento();
    const ds = X * SOLE[0] + Y * SOLE[1] + z * SOLE[2], ombra = ds < 0 && hypot(X - ds * SOLE[0], Y - ds * SOLE[1], z - ds * SOLE[2]) < R0 ? 0.08 : 1, l = ombra * (0.12 + S[i * 5 + 1] ** 2);
    if (gas(i)) return su(X, Y, z, 0.05 * l, mix(0, 0.56, q), fumo(i, 0.8));
    su(X, Y, z, l * (0.8 + 0.35 * sin(t * 2 * r(i, 3) + 40 * r(i, 4))), mix(0.06, 0.54, q) + 0.1 * r(i, 5), 1 + 1.4 * r(i, 6) ** 6);
  },
  cam: (t) => { const e = morbido((t - 0.5) / 11), k = K() * 1.06; return { alza: mix(-13, 24 + 8 * piedi(), e), giro: mix(-58, 14, e), alto: mix(0.3, 1, e), guarda: mix3([1.1 * k, 0.42 * k, 0.6 * k], [0, 0, 0], e) }; },
  vortice: 2.2, pezzo: (i, t) => { const R = (0.98 + 0.125 * i) * K() * 1.06, a = i * 2.4 + 0.12 * t, ci = cos(0.36), si = sin(0.36); return [R * cos(a) * ci, R * cos(a) * si + 0.07, R * sin(a)]; },
};

// 15
const testa15 = (t: number): P3 => { const k = cl(t / (U + 0.6), -0.4, 1), v = max(0, k), R = 1.24 * (1 - v ** 1.6), a = 1.05 + 5.9 * (k < 0 ? k : k ** 1.08); return [R * cos(a) * V.w * 0.9, R * sin(a) * V.h * 0.7, -6 * (1 - v) ** 2.4 + 0.9 * sin(a) * (1 - v)]; };
const cometa: Film = {
  nome: 'La cometa', dice: 'Si segue una cometa. Dove passa si accende un pezzo della rete, e alla fine si ferma al centro.', posa: 4.7,
  g(i, t) {
    if (i % 6 === 1) { const f = (r(i, 0) + t * 0.022) % 1; return su((r(i, 1) * 2 - 1) * 5, (r(i, 2) * 2 - 1) * 5, V.d - 26 + f * 25, 0.6 * tra(f, 0, 0.2) * (1 - tra(f, 0.84, 0.96)), 0.05 + 0.4 * r(i, 3), 1 + 1.4 * r(i, 4) ** 5); }
    // La coda resta lungo la strada: azzurra e sottile dentro, d'ambra e più larga fuori.
    const polv = r(i, 0) < 0.42, e = r(i, 1) ** 1.8 * 5.6, h = testa15(t), p = testa15(t - e * (polv ? 0.98 : 0.8)), q = hypot(h[0], h[1]) + 0.05, via = (polv ? 0.05 : 0.17) * e * cl(q * 1.6, 0.2, 1), g = 0.004 + (polv ? 0.042 : 0.015) * e ** 0.85;
    const x = p[0] + (h[0] / q) * via + gs(i, 2) * g, y = p[1] + (h[1] / q) * via + gs(i, 3) * g, z = p[2] + gs(i, 4) * g, l = (0.8 * exp(-e * 3) + 0.42 * exp(-e * 0.55)) * min(1, t * 0.7);
    if (gas(i)) return su(x, y, z, 0.045 * l, polv ? 0.56 : -0.3, fumo(i, 0.7 + 0.45 * e));
    su(x, y, z, 1.35 * l * (0.7 + 0.5 * sin(t * 3 * r(i, 6) + 40 * r(i, 7))), polv ? mix(0.42, 0.68, cl(e / 1.5)) : mix(0.35, -0.45, cl(e * 1.2)), 1 + 0.6 * exp(-e * 4) + 1.1 * r(i, 5) ** 6);
  },
  extra(q, t, via) { const p = testa15(t); stella(q, p, 0.72, 1.3 * via * tra(t, 0.1, 1.2), 0.15, t, 2); },
  cam: (t) => ({ giro: 10 * sin(t * 0.2), alto: mix(0.92, 1, tra(t, 6, U)) }),
  pezzo: (i) => testa15(quando(i)),
};

// 16
const R16 = PEZZI.map((_, j) => 0.36 + 0.225 * j), W16 = R16.map((q) => 0.42 * q ** -1.2);
const angolo16 = (j: number, t: number) => PI * 0.5 + W16[j] * (U - 0.2 - t) * (t > U ? 0.3 : 1);
const allinea: Film = {
  nome: 'L’allineamento', dice: 'Nove pianeti su nove orbite. Quando sono tutti in fila, si accende la stella.', posa: 13.4,
  g(i, t) {
    const k = K() * 1.02;
    if (i % 13 === 5) return su(gs(i, 1) * 0.08 * k, gs(i, 2) * 0.08 * k, gs(i, 3) * 0.08 * k, 0.7, 0.5, 1.2);
    if (i % 13 === 7) { const R = 2.4 * r(i, 0) ** 0.7, a = TAU * r(i, 1) + 0.1 * t; return su(R * cos(a) * k, 0.05 * gs(i, 2), R * sin(a) * k, 0.28, 0.1 + 0.3 * r(i, 3), 1); }
    // Le orbite grandi hanno più granelli: la luce è uguale su tutte.
    let j = 0, m = r(i, 0) * 11.34; while (j < 8 && m > R16[j]) m -= R16[j++];
    const nato = t - quando(j) + 0.1, dietro = r(i, 1), pr = 1 - exp(-max(0, nato) * 1.1);
    if (nato < 0 || dietro > pr * 1.02) return spento();
    const a = angolo16(j, t) + dietro * TAU, R = R16[j] * k;
    if (gas(i)) return su(R * cos(a), 0, R * sin(a), 0.03 + 0.12 * exp(-dietro * 6), -0.1, fumo(i, 0.7));
    su(R * cos(a), 0.004 * gs(i, 2), R * sin(a), 0.42 + 1.9 * exp(-dietro * 5) + 1.2 * exp(-(((dietro - pr) / 0.03) ** 2)) * (1 - pr), mix(0.03, 0.4, exp(-dietro * 8)), 1.05 + 0.6 * exp(-dietro * 12));
  },
  cam: (t) => ({ alza: mix(14, 34 + 22 * piedi(), tra(t, 0, 12)), giro: mix(-16, 0, tra(t, 0, U)), alto: mix(0.6, 1, tra(t, 1, 12)) }),
  extra(q, t, via) { const f = tra(t, U - 1.1, U) * via; if (f > 0) q.seg([0, 0, 0], [0, 0, R16[8] * K() * 1.05], 420, 1.6 * f, 0.1, 1.5, (u) => 0.5 + 0.5 * sin(u * 30 - t * 12)); },
  cuore: (t) => 0.4 + 0.3 * tra(t, 10, U), vortice: 1.4,
  pezzo: (i, t) => { const a = angolo16(i, t), R = R16[i] * K() * 1.02; return [R * cos(a), 0, R * sin(a)]; },
};

// 17
const R17 = 5, Y17 = () => -0.34 * V.h;
const S17 = semi(17, (d) => {
  if (d() < 0.36) { const a = (d() * 2 - 1) * 0.72; return [0, a, -log(1 - 0.99 * d()) * 0.05]; }
  const a = (d() * 2 - 1) * 0.75, b = d() ** 1.2 * 0.62, n = nebbia(a * 11 + 5, b * 15, 4, 4); return d() < tra(n, 0.5, 0.7) + 0.02 ? [1, a, b, tra(n, 0.5, 0.75)] : null;
});
const terra = (a: number, b: number, h = 0): P3 => { const R = R17 + h; return [R * sin(a) * cos(b), Y17() - R17 + R * cos(a) * cos(b), R * sin(b) - 0.6]; };
const P17: [number, number][] = [[-0.1, 0.16], [0.16, 0.22], [0.02, 0.3], [-0.2, 0.3], [0.2, 0.36], [-0.06, 0.4], [0.1, 0.12], [-0.17, 0.2], [0.03, 0.2]];
const alba: Film = {
  nome: 'L’alba', dice: 'La Terra di notte vista da lontano: le luci sono la rete. Poi all’orizzonte sorge la stella.', posa: 14.6,
  g(i, t) {
    const S = S17(), j = i * 5, sorge = tra(t, 7, U);
    if (!S[j]) {
      const a = S[j + 1], h = S[j + 2], p = terra(a, 0, h * mix(1, 1.8, sorge * exp(-((a / 0.2) ** 2)))), l = exp(-h / 0.05) * (0.3 + 0.35 * exp(-((a / 0.5) ** 2)) + 2.6 * sorge * exp(-((a / 0.16) ** 2)));
      return gas(i) ? su(p[0], p[1], p[2], 0.055 * l, -0.45, fumo(i, 1.1)) : su(p[0], p[1], p[2], l * 1.25, mix(-0.75, 0.42, sorge * exp(-((a / 0.12) ** 2) - h * 12)), 1.1);
    }
    const a = ((S[j + 1] + 0.75 + 0.012 * t) % 1.5) - 0.75, p = terra(a, S[j + 2]), l = S[j + 3];
    if (gas(i)) return r(i, 1) < 0.5 ? su(p[0], p[1], p[2], 0.035 * l, 0.62, fumo(i, 0.9)) : su(...terra((r(i, 2) * 2 - 1) * 0.75, 0.62 * r(i, 3)), 0.02, -0.3, fumo(i, 1.8));
    su(p[0], p[1], p[2], (0.3 + 1.5 * l) * (0.75 + 0.3 * sin(t * 3 * r(i, 3) + 40 * r(i, 4))) * tra(t, 0.4 + 3 * r(i, 5), 1.6 + 3 * r(i, 5)), 0.52 + 0.12 * r(i, 2), 1 + 1.6 * r(i, 6) ** 5);
  },
  cam: (t) => ({ alto: mix(0.86, 1, tra(t, 0, 12)), giro: 4 * sin(t * 0.15), alza: 2 }),
  extra(q, t, via) {
    // Tra un pezzo e l'altro corre un arco di luce, come i collegamenti veri.
    for (let i = 1; i < 9; i++) { const e = t - quando(i) + 0.5; if (e < 0) continue; const [a0, b0] = P17[i - 1], [a1, b1] = P17[i]; q.curva((k) => terra(mix(a0, a1, k), mix(b0, b1, k), 0.16 * sin(PI * k)), 110, 0.5 * via * tra(e, 0, 0.5), 0.2, 1); q.cometa((k) => terra(mix(a0, a1, k), mix(b0, b1, k), 0.16 * sin(PI * k)), (e * 0.8) % 1.5, 22, 0.012, 2 * via, 0.35, 1.3); }
    const s = tra(t, 9, U + 1); if (s > 0) stella(q, [0, mix(Y17() - 0.12, 0, morbido((t - 11.5) / 5)), -0.7], 0.5 + 1.1 * s, 1.5 * s * via, 0.3, t, 1);
  },
  pezzo: (i) => terra(P17[i][0] * cl(V.w / 1.7, 0.72, 1.1), P17[i][1], 0.02),
};

// 18
const fiume3 = (u: number, t: number): P3 => { const z = -20 + 24 * u; return [((1.9 * (1.2 - u) + 0.35) * sin(u * 13 + 0.6)) * cl(V.w / 1.6, 0.72, 1.3), -0.62 * V.h + 0.03 * sin(u * 14 - t), z]; };
const corde18 = tavola(300, (u) => 5 * nebbia(u * 14, 2, 0, 2));
const fiume: Film = {
  nome: 'Il fiume di stelle', dice: 'Un fiume di stelle scorre verso di noi tra una curva e l’altra, e ci porta i pezzi.', posa: 9.4,
  g(i, t) {
    if (i % 9 === 2) { const z = -18 + 21 * r(i, 0); return su((r(i, 1) * 2 - 1) * (2.4 + (3 - z) * 0.35), -0.66 * V.h + 0.05 * gs(i, 2), z, 0.22 * (0.6 + 0.5 * sin(t * 1.3 * r(i, 3) + 40 * r(i, 4))), 0.35 * r(i, 5), 1 + r(i, 6) ** 5); }
    const u = (r(i, 0) + t * 0.03) % 1, p = fiume3(u, t), b = fiume3(u + 0.004, t), dx = b[0] - p[0], dz = b[2] - p[2], m = hypot(dx, dz), v = gs(i, 1) * 0.6, W = 0.24 + 0.4 * u, corda = 0.4 + 0.75 * sin(v * 9 + corde18(u)) ** 2, l = tra(u, 0.03, 0.4) * (1 - tra(u, 0.9, 1)) * exp(-v * v * 1.3) * corda;
    const X = p[0] - (dz / m) * v * W, Z = p[2] + (dx / m) * v * W, Y = p[1] + 0.03 * sin(u * 60 + v * 5 - t * 1.2) + 0.02 * gs(i, 2);
    if (gas(i)) return su(X, Y, Z, 0.036 * l, -0.1, fumo(i, 1.3));
    su(X, Y, Z, 1.7 * l * (0.7 + 0.4 * sin(u * 90 - t * 2.4 + v * 6)), mix(0.02, 0.45, exp(-v * v * 6) * r(i, 4)), 1.05 + 1.8 * r(i, 5) ** 6);
  },
  cam: (t) => ({ alza: mix(24, 15, tra(t, 0, 12)), giro: 6 * sin(t * 0.19), alto: mix(0.88, 1, tra(t, 0, 10)) }), vortice: 2,
  pezzo: (i, t) => { const u = min(0.84, 0.3 + 0.045 * i + (t - quando(i)) * 0.03), p = fiume3(u, t); return [p[0] + (i % 2 ? 0.3 : -0.3) * (0.5 + u), p[1] + 0.3 + 0.2 * (i % 3), p[2]]; },
};

// 19: il disco si vede anche sopra e sotto, perché la massa al centro piega la luce
const lente = (R: number, a: number, k: number, al: number, seconda: boolean): [number, number, number] => {
  const x = R * cos(a), zc = R * sin(a) * cos(al), y = -R * sin(a) * sin(al), dietro = max(0, -zc), s = hypot(x, y) + 1e-4, E = 1.0 * (dietro / (dietro + 0.55)), rad = sqrt(s * s + 4 * E * E);
  const s1 = seconda ? -(rad - s) / 2 : (s + rad) / 2, c = cos(0.2), q = sin(0.2), X = (x / s) * s1, Y = (y / s) * s1;
  return [(X * c - Y * q) * k, (X * q + Y * c) * k, dietro];
};
const righe19 = tavola(300, (x) => 0.35 + 0.9 * nebbia((0.98 + 1.6 * x) * 13, 2, 0, 2));
const orizzonte: Film = {
  nome: 'L’orizzonte', dice: 'Una massa scura piega la luce attorno a sé. Alla fine il buio al centro si accende.', posa: 9.6,
  g(i, t) {
    const k = K() * 0.98, al = (mix(4, 10, tra(t, 0, 12)) * PI) / 180;
    if (i % 11 === 1) { const a = TAU * r(i, 0) + 0.2 * t, q = (0.7 + 0.02 * abs(gs(i, 1))) * k; return su(q * cos(a), q * sin(a), 0, 0.55 + 0.35 * sin(a - 0.4), 0.48, 1); }
    const R = 0.98 + 1.6 * r(i, 0) ** 1.6, a = TAU * r(i, 1) + 1.05 * R ** -1.5 * t, seconda = i % 6 === 3, [x, y, dietro] = lente(R, a, k, al, seconda), righe = 0.35 + (righe19((R - 0.98) / 1.6) - 0.35) * (0.7 + 0.5 * sin(a * 3 + R * 9)), corre = 1 + 0.62 * cos(a + PI), q = hypot(x, y) / k;
    if (q < 0.6 && (seconda || dietro > 0)) return spento();
    // L'arco di luce sopra il buio è l'altra faccia del disco, piegata: la si vede bene.
    const arco = 1 + 1.5 * tra(dietro, 0.3, 0.9), l = righe * R ** -1.6 * corre * (seconda ? 0.6 : arco);
    if (gas(i)) return su(x, y, 0, 0.06 * l, 0.62, fumo(i, 0.8));
    su(x, y + 0.012 * gs(i, 2) * k, 0, 1.6 * l, mix(0.43, 0.68, tra(R, 0.95, 1.7)) - 0.14 * (corre - 1), 1.05 + 0.6 * r(i, 3) ** 4);
  },
  cam: (t) => ({ alto: mix(1.3, 0.96, tra(t, 0, 13)), giro: 5 * sin(t * 0.14) }), vortice: 3.4,
  pezzo: (i, t) => { const R = 1.7 + 0.1 * i, a = 1.1 + i * 2.35 + 0.42 * R ** -1.5 * t, [x, y] = lente(R, a, K() * 0.98, 0.42, false); return [x, y, 0.1]; },
};

// 20: cinque cieli uno dentro l'altro; quello di prima diventa un puntino in quello dopo
const web = (() => { const d = dadi(3), n: P3[] = [[0, 0, 0]]; while (n.length < 64) { const p: P3 = [d() * 2 - 1, d() * 2 - 1, d() * 2 - 1]; if (n.every((q) => hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 0.3)) n.push([p[0] * 1.25, p[1] * 1.6, p[2] * 1.2]); } const f: [P3, P3][] = []; n.forEach((a) => [...n].sort((x, y) => hypot(x[0] - a[0], x[1] - a[1], x[2] - a[2]) - hypot(y[0] - a[0], y[1] - a[1], y[2] - a[2])).slice(1, 3).forEach((b) => f.push([a, b]))); return f; })();
const S20 = semi(20, (d) => { const x = d() * 2 - 1, y = d() * 2 - 1, z = d() * 2 - 1, n = nebbia(x * 2 + 7, y * 2, z * 2); return x * x + y * y + z * z < 1 && d() < tra(n, 0.45, 0.68) ? [x, y, z, n] : null; });
const zoom20 = (t: number) => 4.25 * cl((t - 0.7) / (U - 1.4)) - 0.15;
const quanto20 = (c: number, t: number) => 1.15 * 6.5 ** (c - zoom20(t)) * cl(V.w / 1.7, 0.8, 1.15);
const lontano: Film = {
  nome: 'Sempre più lontano', dice: 'Dal tuo PC alla casa, alla città, alla galassia: ci si allontana finché tutto diventa una stella.', posa: 11.3,
  g(i, t) {
    const e = zoom20(t); let c = i & 1; while (c + 2 <= 4 && e > c + 1.05) c += 2;
    const s = quanto20(c, t), l = tra(e, c - 1.02, c - 0.4) * (c === 4 ? 1 : 1 - tra(e, c + 0.7, c + 1.05)), a = r(i, 1) * TAU, w = 0.12 * t;
    if (l < 0.01) return spento();
    let x = 0, y = 0, z = 0, L = 1, tt = 0.1;
    if (c === 0) { const q = r(i, 0) < 0.4 ? 0.3 : 1, Y = 1 - 2 * r(i, 2), m = sqrt(1 - Y * Y); x = q * m * cos(a + w * 2); y = q * Y; z = q * m * sin(a + w * 2); L = 0.55; tt = q < 1 ? 0.4 : 0.05; }
    else if (c === 1) { const j = floor(r(i, 0) * 6), q = 0.25 + 0.17 * j; x = q * cos(a + w * (3 - j * 0.4)); z = q * sin(a + w * (3 - j * 0.4)); y = 0.45 * z + 0.004 * gs(i, 3); z *= 0.9; L = 0.75 + 0.6 * sin(a - 3 + j) ** 8; tt = 0.06 + 0.05 * j; }
    else if (c === 2) { const S = S20(), j = i * 5; x = S[j] * 1.05; y = S[j + 1] * 1.05; z = S[j + 2]; L = 0.25 + 0.7 * tra(S[j + 3], 0.5, 0.7); tt = mix(-0.2, 0.55, exp(-(x * x + y * y) * 4)); }
    else if (c === 3) { const q = min(1.15, -log(1 - 0.96 * r(i, 0)) * 0.36 + 0.03), g = floor(r(i, 2) * 2) * PI + 2 * log(q / 0.05) + gs(i, 3) * 0.22 - w; x = q * cos(g); const zz = q * sin(g); y = zz * 0.62 + gs(i, 4) * 0.012; z = zz * 0.78; L = 0.6 + 0.5 * exp(-q * 5); tt = mix(0.56, 0.04, tra(q, 0.05, 0.4)); }
    else { const [A, B] = web[floor(r(i, 7) * web.length)], k = r(i, 0), g = 0.014 + 0.03 * sin(PI * k); x = mix(A[0], B[0], k) + gs(i, 2) * g; y = mix(A[1], B[1], k) + gs(i, 3) * g; z = mix(A[2], B[2], k) + gs(i, 4) * g; L = 0.45 + 1.1 * (1 - sin(PI * k)) ** 3; tt = mix(0.04, 0.4, (1 - sin(PI * k)) ** 3); }
    if (gas(i) && c > 1) return su(x * s, y * s, z * s, (c === 2 ? 0.02 : 0.03) * l * L, tt - 0.1, -(9 + 13 * r(i, 5)) * 1.1);
    su(x * s, y * s, z * s, L * l, tt, 1.05 + 1.2 * r(i, 6) ** 6);
  },
  cam: (t) => ({ giro: 6 * sin(t * 0.2) }), cuore: (t) => 0.3 + 0.12 * sin(TAU * zoom20(t)), vortice: 1,
  pezzo: (i, t) => { const p = sparso(i, t, 0.9), s = mix(1, 0.6, cl((t - quando(i)) / 9)); return [p[0] * s, p[1] * s, p[2] * s]; },
};
export const VIAGGIO = [volo, nove, galassia, anelli, cometa, allinea, alba, fiume, orizzonte, lontano];
void [abs, atan2, hash, NT, sign, sm, colpo, G];
