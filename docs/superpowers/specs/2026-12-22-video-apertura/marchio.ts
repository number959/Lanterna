// Il marchio si apre: il film comincia dalla stella STARNET, che si scioglie in polvere, cerca i pezzi della rete e poi si ricompone.
import { cl, colpo, dadi, G, hash, meta, mix, morbido, N, NT, Nuvola, PEZZI, r, gs, sinistra, sm, stella, TAU, tra, U, V, type Film, type P3 } from './motore';
import { abs, atan2, cos, exp, floor, fumo, gas, hypot, K, log, max, min, nebbia, PI, piedi, quando, semi, sin, sparso, spento, sqrt, su, tavola } from './nascita';
import onda from './onda.json';

/** Quanto è forte Artemis al secondo t: un numero ogni decimo di secondo. */
export const forza = (t: number) => { const p = cl(t * 10, 0, onda.length - 1.001), i = floor(p), v = (k: number) => parseInt(onda[k], 36) / 35; return mix(v(i), v(i + 1), p - i); };
/** La stessa nuvola ferma girata attorno al centro dello schermo: la disegna la scheda grafica, una volta per posa. */
const girata = (g: number, x0 = 0, y0 = 0) => {
  const m = V.vp, c = cos(g), s = sin(g), q = new Float32Array(16);
  for (let j = 0; j < 4; j++) { q[j] = c * m[j] + s * m[4 + j]; q[4 + j] = -s * m[j] + c * m[4 + j]; q[8 + j] = m[8 + j]; q[12 + j] = m[12 + j] + x0 * m[j] + y0 * m[4 + j]; }
  return q;
};

// 21
const SCIE = new Nuvola();
{ const d = dadi(21); for (let i = 0; i < 430; i++) { const R = 0.16 + 3.4 * sqrt(d()), a = TAU * d(), k = d(); SCIE.p(R * cos(a), R * sin(a), -0.2, 0.3 + 0.5 * k + 1.6 * k ** 9, d() < 0.16 ? 0.5 + 0.16 * d() : 0.4 * d(), 1 + 0.7 * k ** 6); } }
const scie: Film = {
  nome: 'Scie di stelle', dice: 'Il marchio si apre e il cielo gli gira attorno: ogni stella lascia la sua scia, come in una foto di notte.', posa: 11.4, logo: true,
  g(i, t) { const R = 0.12 + 3 * sqrt(r(i, 0)), a = TAU * r(i, 1) - 0.085 * t; if (gas(i)) return su(R * cos(a), R * sin(a), -0.4, 0.013, 0, fumo(i, 1.8)); su(R * cos(a), R * sin(a), -0.6 * r(i, 3), 0.2 + 0.25 * r(i, 4), 0.3 * r(i, 5), 1); },
  pose(t, via) { const L = (0.02 + 0.92 * tra(t, 1.8, 10.5)) * (1 - 0.94 * tra(t, 13, U + 1)), g = -0.085 * t - 1.6 * morbido((t - 13.4) / 4), n = Math.round(mix(24, 120, cl(L / 0.9))); SCIE.pose = Array.from({ length: n }, (_, j): [Float32Array, number] => [girata(g + (L * j) / n), via * tra(t, 1.2, 3) * (54 / n) ** 0.6 * (1 - j / n) ** 0.7]); return [SCIE]; },
  cuore: () => 0.55, vortice: -2.4,
  pezzo: (i, t) => { const p = sparso(i, 2.4, 1), a = -0.05 * (t - quando(i)), c = cos(a), s = sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, 0]; },
};

// 22
const COPPIE: [number, number][] = []; for (let i = 1; i < 9; i++) for (let j = i - 1; j >= 0; j--) COPPIE.push([i, j]);
const fili: Film = {
  nome: 'Fili di luce', dice: 'Il marchio si apre. Ogni pezzo trovato manda un filo di luce a tutti gli altri, finché la rete si stringe nella stella.', posa: 15, logo: true,
  g(i, t) {
    if (i % 9 === 4) { const j = (i / 9 | 0) % 9, p = sparso(j, t, 0.95), l = tra(t, quando(j), quando(j) + 1.5); return gas(i) ? su(p[0] + 0.1 * gs(i, 1), p[1] + 0.1 * gs(i, 2), p[2], 0.05 * l, -0.2, fumo(i, 1.3)) : su(p[0] + 0.12 * gs(i, 1), p[1] + 0.12 * gs(i, 2), p[2] + 0.12 * gs(i, 3), 0.7 * l, 0, 1); }
    if (i % 9 === 7) return gas(i) ? su((r(i, 0) * 2 - 1) * V.w * 1.5, (r(i, 1) * 2 - 1) * V.h * 1.2, -2.5, 0.02, -0.1, fumo(i, 3)) : su((r(i, 0) * 2 - 1) * V.w * 1.5, (r(i, 1) * 2 - 1) * V.h * 1.2, -2.5 * r(i, 2), 0.4, 0.3 * r(i, 3), 1 + r(i, 4) ** 5);
    const n = floor(r(i, 7) * 36), [a, b] = COPPIE[n], k = r(i, 0), e = (t - quando(a)) * 0.85 - 0.06 * (a - b); if (k > e) return spento();
    const A = sparso(a, t, 0.95), B = sparso(b, t, 0.95), c = 1 + 0.12 * sin(PI * k), corre = ((t * 0.32 + hash(n) * 3) % 1.5) - 0.2, x = mix(A[0], B[0], k) * c, y = mix(A[1], B[1], k) * c, z = mix(A[2], B[2], k), luce = exp(-(((k - corre) / 0.035) ** 2)) + (e < 1.1 ? exp(-(((k - e) / 0.03) ** 2)) : 0), giu = 1 - 0.45 * tra(t, 9, 14);
    if (gas(i)) return su(x, y, z, (0.02 + 0.09 * luce) * giu, -0.25, fumo(i, 0.7));
    su(x + 0.005 * gs(i, 1), y + 0.005 * gs(i, 2), z, (0.75 + 0.35 * sin(t + n)) * giu + 2.6 * luce, 0.03 + 0.38 * cl(luce), 1.02);
  },
  cam: (t) => ({ giro: 14 * sin(t * 0.17 - 0.6), alto: mix(0.92, 1, tra(t, 3, 12)) }), pezzo: (i, t) => sparso(i, t, 0.95),
};

// 23
const pioggia: Film = {
  nome: 'Pioggia di stelle', dice: 'Il marchio si apre in una notte di San Lorenzo. Le stelle cadenti si posano, poi risalgono tutte insieme.', posa: 8.8, logo: true,
  g(i, t) {
    if (i % 4 === 0) { // un orizzonte di colline, che si accende con quello che cade
      const c = floor(r(i, 0) * 3), x = (r(i, 1) * 2 - 1) * V.w * (1.2 + 0.2 * c), z = 0.6 - 1.4 * c, cresta = (-0.86 + 0.1 * c) * V.h + 0.2 * sin(x * (1.5 - 0.2 * c) + c * 2.3) + 0.08 * sin(x * 3.7 + c * 5), giu = r(i, 2) ** 2.2 * 0.5, vita = 0.25 + 0.95 * tra(t, 3, 13);
      return i % 12 === 0 ? su(x, cresta - giu, z, 0.03 * vita * exp(-giu * 4), 0, fumo(i, 1.3)) : su(x, cresta - giu, z, vita * (0.95 * exp(-giu * 9) + 0.12) * (0.65 + 0.4 * sin(t * (1 + r(i, 3)) + 40 * r(i, 4))), 0.04 + 0.3 * r(i, 5), 1.05);
    }
    if (i % 4 === 1 && i % 8 < 5) return su((r(i, 0) * 2 - 1) * V.w * 1.5, (r(i, 1) * 1.7 - 0.6) * V.h, -3 * r(i, 2), 0.36 * (0.6 + 0.4 * sin(t * 2 * r(i, 3) + 40 * r(i, 4))), 0.35 * r(i, 5), 1);
    const m = floor(r(i, 7) * 70), T = 1.7 + 1.9 * hash(m + 3), c = t / T + hash(m) * 9, n = floor(c), f = c - n, x0 = (hash(m * 7.3 + n * 3.1) * 2.7 - 0.95) * V.w, y0 = (0.3 + 1 * hash(m * 3.7 + n * 5.3)) * V.h, z0 = -2.4 + 3.4 * hash(m * 1.9 + n), lung = (0.7 + 1.1 * hash(m + n)) * V.h * 0.8, piega = 0.42 + 0.26 * hash(m * 9.1 + n), e = r(i, 0) ** 1.8 * 0.42 * min(1, f * 4), k = f - e * (0.4 + f), acceso = hash(m * 5.1 + n * 7.7) < mix(0.35, 0.9, tra(t, 2, 12));
    if (!acceso || k < 0) return spento();
    su(x0 - piega * lung * k, y0 - 0.86 * lung * k, z0, 1.7 * (1 - e / 0.42) ** 2 * sin(PI * f) ** 0.6, mix(0.42, -0.2, cl(e * 5)), 1.05 + 1.1 * exp(-e * 40));
  },
  cam: (t) => ({ alto: mix(0.92, 1, tra(t, 3, 11)), giro: 4 * sin(t * 0.2) }),
  extra(q, t, via) { PEZZI.forEach((_, i) => { const e = quando(i) - t; if (e < 0.7 && e > -0.5) { const p = sparso(i, t); q.cometa((k) => [p[0] + 1.3 * (1 - k), p[1] + 2 * (1 - k), p[2]], 1 - max(0, e) / 0.7, 60, 0.009, 2.6 * via * (e > 0 ? 1 : 1 + e * 2), 0.2, 1.4); } }); },
  parte: (i) => 0.2 + 0.9 * r(i, 6), pezzo: (i, t) => { const p = sparso(i, t); return [p[0], p[1] + 0.1 * V.h, p[2]]; },
};

// 24
const lucciole: Film = {
  nome: 'Come lucciole', dice: 'Il marchio si apre in stelle che vagano come lucciole. A poco a poco si accendono tutte allo stesso ritmo.', posa: 12.05, logo: true,
  g(i, t) {
    const m = i % 330, n = floor(i / 330), j = n / (NT / 330), T = t - j * 0.8, a = hash(m), b = hash(m + 400), c = hash(m + 800), w = 0.7, x = (0.62 * sin(T * (0.13 + 0.12 * a) * w + 40 * b) + 0.5 * sin(T * (0.31 + 0.2 * c) * w + 40 * a)) * V.w * 1.12, y = (0.62 * sin(T * (0.15 + 0.12 * b) * w + 40 * c) + 0.48 * sin(T * (0.27 + 0.22 * a) * w + 70 * b)) * V.h * 1.05, z = 2 * sin(T * 0.11 + 40 * a) - 0.8;
    const insieme = tra(t, 4, 13.2), fase = mix(TAU * a * 3, 0, insieme), lampo = max(0, cos(PI * t * mix(0.6 + 0.5 * b, 1, insieme) + fase)) ** 3, g = 0.004 + 0.018 * j, tt = mix(mix(0.6, 0.06, insieme), 0.42, lampo * 0.6);
    if (n < 2) return su(x, y, z, n ? 0.006 + 0.03 * lampo : 0.02 + 0.13 * lampo, tt - 0.06, n ? -(16 + 14 * c) : -(6 + 6 * c));
    su(x + gs(i, 1) * g, y + gs(i, 2) * g, z, (0.14 + 1.1 * lampo) * (1 - j) ** 1.5, tt, 1 + 2.2 * exp(-(j - 0.08) * 18) * (0.5 + c));
  },
  cam: (t) => ({ giro: 6 * sin(t * 0.2) }), pezzo: (i, t) => { const p = sparso(i, t); return [p[0] + 0.05 * sin(t * 0.7 + i), p[1] + 0.05 * cos(t * 0.6 + i * 2), p[2]]; },
};

// 25
const onda25 = new Float32Array(NT).fill(-1), monte25 = new Float32Array(NT);
const pulsar: Film = {
  nome: 'Il canto della pulsar', dice: 'Il marchio si apre e la musica diventa un paesaggio: ogni onda che vedi è un istante di Artemis.', posa: 7.4, logo: true,
  g(i, t) {
    // Ventisei onde in fila: quella davanti è adesso, quelle dietro sono i secondi passati.
    const m = 26, j = i % m, giro = j / m - t * 0.05, f = giro - floor(giro), nata = t - f / 0.05 * 0.55, e = forza(max(0, nata)) ** 1.3 * tra(nata, 0, 1.5), x = r(i, 0) * 2 - 1, w = (floor(giro) + 90) * m + j, z = V.d * 0.3 - f * 7, X = x * (V.w * 1.3 + f * 1.9);
    if (onda25[i] !== w) { onda25[i] = w; monte25[i] = nebbia(x * 3.6 + w * 7.31, w * 3.17, 0, 3); }
    const larga = exp(-((x / 0.62) ** 2) * 1.2), monte = monte25[i], h = larga * e * (0.08 + 2.3 * max(0, monte - 0.3) ** 1.2) * 0.85 * min(1.6, V.h / 1.5), l = tra(f, 0, 0.05) * (1 - tra(f, 0.7, 1)) * (0.4 + 0.6 * tra(abs(x), 1, 0.75));
    if (i % 7 === 3) return su(X, -0.46 * V.h + h * r(i, 1) ** 0.5, z, 0.024 * l * cl(h * 2), -0.2, fumo(i, 0.8));
    su(X, -0.46 * V.h + h, z, l * (0.8 + 1.7 * h), mix(-0.05, 0.46, cl(h * 1.5)), 1.02);
  },
  cam: (t) => ({ alza: 17, giro: 9 * sin(t * 0.17), alto: 0.96 }), pezzo: (i, t) => { const p = sparso(i, t, 0.95); return [p[0], mix(-0.3 * V.h, 0.18 * V.h + 0.42 * (p[1] + 0.74 * V.h) * 0.62, tra(t, quando(i) - 0.1, quando(i) + 1.4)), p[2] - 0.4]; },
};

// 26
const corona26 = tavola(400, (g) => { const a = TAU * g; return 0.3 + 1.5 * nebbia(cos(a) * 2.1 + 3, sin(a) * 2.1, 1, 3) ** 2 * 1.7 + 0.35 * cos(a) ** 4; });
const rami26 = Array.from({ length: 14 }, (_, j) => tavola(700, (g) => tra(nebbia(cos(TAU * g) * 7 + 9, sin(TAU * g) * 7, j * 0.21, 2), 0.36, 0.66)));
const R26 = () => 0.72 * cl(V.w / 1.5, 0.86, 1.05);
const eclissi: Film = {
  nome: 'L’eclissi', dice: 'Un disco scuro copre la stella e resta la corona. Sul bordo si accendono nove perle, poi la luce esce.', posa: 9.3, logo: true,
  g(i, t) {
    const R = R26(), g = (r(i, 0) + (0.012 * t) / TAU) % 1, a = TAU * g;
    if (i % 12 === 5) { const m = floor(r(i, 2) * 5), k = r(i, 1), f = (m / 5) * TAU + 0.7 + hash(m), h = 0.05 + 0.09 * hash(m + 3), b = PI * k; return su((R + h * sin(b)) * cos(f + 0.1 * cos(b)), (R + h * sin(b)) * sin(f + 0.1 * cos(b)), 0, 0.6, 0.82, 1); }
    if (i % 12 === 9) { const q = R + abs(gs(i, 1)) * 0.012; return su(q * cos(a), q * sin(a), 0, 1, 0.38, 1); }
    // I pennacchi: più lunghi ai lati, sottili come capelli.
    const L = corona26(g), s = -log(1 - 0.985 * ((r(i, 1) + 0.01 * t) % 1)) * 0.36 * L, j = min(12.999, s / 0.3), j0 = floor(j), fine = 0.2 + 1.3 * mix(rami26[j0](g), rami26[j0 + 1](g), j - j0), b = a + 0.1 * s * sin(a * 3), q = R + s, l = exp(-s * 1.15) * fine;
    if (gas(i)) return su(q * cos(b), q * sin(b), -0.1, 0.036 * l, 0, fumo(i, 1.1));
    su(q * cos(b), q * sin(b), 0, 1.25 * l, mix(0.36, 0.02, cl(s * 1.4)), 1.02);
  },
  cam: (t) => ({ alto: mix(0.82, 1, tra(t, 2, 13)) }), luce: (t) => 0.75 + 0.35 * tra(t, 3, 8),
  extra(q, t, via) { const l = tra(t, U - 1.6, U + 0.2) * via, R = R26(); if (l > 0) stella(q, [R * 0.72, R * 0.7, 0.1], 1.3 * l, 1.7 * l, 0.25, t, 5); },
  pezzo: (i, t) => { const R = R26() * 1.02, a = PI * 0.72 - (i * TAU) / 9 + 0.012 * t; return [R * cos(a), R * sin(a), 0.05]; },
};

// 27
const S27 = semi(27, (d) => { const u = d() * 2 - 1, v = d() + d() + d() - 1.5; const buco = exp(-(((v - 0.05 - 0.12 * sin(u * 5)) / 0.13) ** 2)) * 0.75, n = nebbia(u * 4, v * 3, 5, 3); return d() < (1 - buco) * tra(n, 0.24, 0.58) ? [u, v, n, d()] : null; });
const lago: Film = {
  nome: 'Il lago', dice: 'Il marchio si apre sopra un lago fermo: la Via Lattea in alto, la stessa Via Lattea nell’acqua.', posa: 9, logo: true,
  g(i, t) {
    const S = S27(), j = i * 5, Y = -0.2 * V.h, acqua = (i >> 2) & 1, sparse = i % 7 === 5, a = atan2(1.2 * V.h, 1.5 * V.w) + 0.06 - 0.01 * t, L = hypot(1.2 * V.h, 1.5 * V.w), u = (S[j] * 0.5 + 0.5) * 1.12, v = S[j + 1] * 0.26, nucleo = 0.35 + 1.3 * exp(-((v / 0.13) ** 2));
    if (i % 29 === 7) return su((r(i, 0) * 2 - 1) * V.w * 1.3, Y + 0.01 * gs(i, 1), 0, 0.5, 0.3, 1.1);
    let x = sparse ? (r(i, 0) * 2 - 1) * V.w * 1.4 : (u * cos(a) - v * sin(a)) * L - 0.72 * V.w, y = Y + (sparse ? 1.35 * V.h * r(i, 1) : (u * sin(a) + v * cos(a)) * L), l = (sparse ? 0.6 : nucleo) * (0.5 + 0.9 * S[j + 3] ** 3) * (0.75 + 0.3 * sin(t * 1.4 * r(i, 2) + 40 * r(i, 3))), z = -1;
    if (y < Y) y = 2 * Y - y;
    if (acqua) { const p = (y - Y) / V.h; y = 2 * Y - y + 0.016 * sin(p * 70 + t * 1.5); x += 0.04 * sin(p * 52 - t * 1.7 + x * 2) * (0.25 + p); l *= 0.62 * exp(-p * 0.35); z = 0; }
    if (gas(i)) return su(x, y, z, sparse ? 0.01 : 0.05 * l, mix(-0.05, 0.6, nucleo * 0.55 * (0.5 + r(i, 4))), fumo(i, acqua ? 1.3 : 1.45));
    su(x, y, z, l * 1.5, 0.03 + 0.5 * r(i, 4) ** 2, 1 + 1.4 * r(i, 5) ** 6);
  },
  cam: (t) => ({ alto: mix(0.9, 1, tra(t, 2, 12)) }),
  extra(q, t, via) { const Y = -0.2 * V.h; PEZZI.forEach((_, i) => { const p = lago.pezzo(i, t), l = tra(t, quando(i), quando(i) + 1) * via; if (l > 0) stella(q, [p[0] + 0.02 * sin(t * 2 + i), 2 * Y - p[1], 0], 0.26, 0.4 * l, 0, t, i); }); },
  pezzo: (i, t) => { const p = sparso(i, t), Y = -0.2 * V.h, h = Y + 0.2 + ((p[1] / V.h / 0.74 + 0.86) / 1.75) * V.h * 0.98; return [p[0], mix(Y, h, tra(t, quando(i) - 0.1, quando(i) + 1.6)), 0]; },
};

// 28
/** Quando un fiocco arriva al suo posto: a caso, così la stella affiora tutta insieme. */
const arrivo28 = (i: number) => 4.4 + 11.6 * r(i, 6) ** 0.72;
const neve: Film = {
  nome: 'Neve di luce', dice: 'Il marchio si scioglie in neve di stelle. Fiocco dopo fiocco la neve cade e ridisegna la stella.', posa: 13, logo: true,
  parte: (i) => arrivo28(i) - U, dura: 2.4,
  g(i, t) {
    const a = meta(i), e = arrivo28(i) + 1.2 - t, dentro = i < N, giu = 0.3 + 0.22 * r(i, 1), k = cl(e / 7);
    if (gas(i) && !dentro) return su((r(i, 2) * 2 - 1) * V.w * 1.5, (1 - ((r(i, 5) + t * giu * 0.1) % 1) * 2) * V.h * 1.2, -2, 0.012, 0, fumo(i, 2.4));
    const x = dentro ? a[0] + (r(i, 2) * 2 - 1) * V.w * 0.9 * k ** 0.8 + 0.16 * sin(t * 0.8 + 6 * r(i, 3)) * min(1, abs(e) * 0.4) : (r(i, 2) * 2 - 1) * V.w * 1.4 + 0.15 * sin(t * 0.7 + 6 * r(i, 3)), z = dentro ? 0.8 * gs(i, 4) * min(1, abs(e) * 0.3) : -3 + 7 * r(i, 4);
    let y = dentro ? a[1] + e * giu : (1 - ((r(i, 5) + t * giu * 0.16) % 1) * 2) * V.h * 1.2;
    if (dentro) { const alt = V.h * 1.2; y = ((((y + alt) % (2 * alt)) + 2 * alt) % (2 * alt)) - alt; if (abs(e) < 2.5) y = a[1] + e * giu; }
    su(x, y, z, dentro ? 0.8 : 0.55, 0.05 + 0.3 * r(i, 7), 1.1 + 1.8 * r(i, 6) ** 5);
  },
  cuore: (t) => 0.12 + 0.4 * tra(t, 8, U), pezzo: (i, t) => { const p = sparso(i, t); return [p[0], p[1] + 1.2 * exp(-max(0, t - quando(i) + 0.3) * 1.3), p[2]]; },
};

// 29
const volo29 = (s: number, f: number): P3 => [V.w * (0.62 * sin(0.62 * s + f * 2.1) + 0.22 * sin(1.5 * s + f)), V.h * (0.46 * sin(0.81 * s + 0.6 + f * 1.3) + 0.14 * cos(1.7 * s + f)), 1.1 * cos(0.55 * s + f * 2)];
const stormo: Film = {
  nome: 'Lo stormo', dice: 'Il marchio si apre e la polvere vola come uno stormo di storni: si piega, si divide e si ritrova.', posa: 8.2, logo: true,
  g(i, t) {
    const f = i % 3, e = r(i, 0) * (2.4 + 0.7 * sin(t * 0.4 + f)), s = t - e, p = volo29(s, f), q = volo29(s + 0.05, f), dx = q[0] - p[0], dy = q[1] - p[1], m = hypot(dx, dy) || 1, coda = sin(PI * cl(e / 3.1)) ** 0.5, larga = (0.26 + 0.24 * sin(s * 1.5 + f * 2) ** 2) * coda, A0 = (r(i, 1) * 2 - 1) * larga * 1.5, gira = 1.5 * s + 2 * f, A = A0 * cos(gira * 0.8), B = A0 * sin(gira * 0.8) + 0.05 * gs(i, 2);
    const x = p[0] - (dy / m) * A + 0.03 * gs(i, 3), y = p[1] + (dx / m) * A + B * 0.3 + 0.03 * gs(i, 4), z = p[2] + B, onda = 0.3 + 1.25 * (0.5 + 0.5 * sin(e * 6 - t * 2.4 + A0 * 9)) ** 2;
    if (gas(i)) return su(x, y, z, 0.022 * onda, -0.1, fumo(i));
    su(x, y, z, onda * (1 - 0.2 * e), mix(0.02 + 0.1 * f, 0.42, cl(onda - 0.6)), 1.03);
  },
  cam: (t) => ({ giro: 8 * sin(t * 0.23) }), vortice: 2, dura: 2.1, pezzo: (i, t) => { const p = sparso(i, t, 0.95), f = volo29(t + 0.1 * i, i % 3), k = 0.3 * exp(-max(0, t - quando(i)) * 0.8); return [mix(p[0], f[0], k), mix(p[1], f[1], k), p[2]]; },
};

// 30
const porte: Film = {
  nome: 'Le due metà', dice: 'Le due metà del marchio si aprono come due porte. Da dentro esce l’universo, e poi si richiudono.', posa: 6.4, logo: true,
  g(i, t) {
    const o = tra(t, 1.3, 5.2) * (1 - tra(t, 13.4, U + 1.6)), a = meta(i);
    if (i < N * 0.8) { const v = sinistra[i % N] ? -1 : 1, g = o * 0.95, q = o * (V.w < 1.7 ? 0.62 * V.w : 1.15); return su(v * q + a[0] * cos(g), a[1] + v * 0.16 * o, v * a[0] * sin(g) * -0.9, a[3] * (0.85 + 0.3 * sin(t * (0.6 + r(i, 1)) + 40 * r(i, 2))), a[4], a[5]); }
    // Quello che esce dalla fessura: una girandola di stelle che continua a nascere dal centro.
    const T = 9, c = (t - 1.6) / T - r(i, 0), n = floor(c); if (n < -1 || (n === -1 && c < 0 && t < 1.6 + T * r(i, 0))) return spento();
    const e = (c - n) * T, R = 0.05 + 0.3 * e * (0.6 + 0.6 * r(i, 1)), b = TAU * floor(r(i, 2) * 2) / 2 + 1.9 * log(R / 0.1) + gs(i, 3) * (0.35 + 0.12 / R) - 0.12 * t, l = tra(e, 0, 0.8) * (1 - tra(e, 6, T)), X = R * cos(b), Y = R * sin(b), sy = V.h > 2 ? 1.3 : 0.85;
    if (gas(i)) return su(X, Y * sy, 0.3 * gs(i, 4), 0.05 * l * exp(-R * 0.5), mix(0.6, -0.1, cl(R * 0.9)), fumo(i, 1.2));
    su(X, Y * sy, 0.4 * gs(i, 4), 0.95 * l * (0.5 + 0.5 * exp(-R)), mix(0.6, 0.04, cl(R * 0.8)), 1 + 1.5 * r(i, 5) ** 5);
  },
  cuore: (t) => 0.85 * (1 - 0.35 * tra(t, 4, 9)), parte: (i) => (i < N * 0.8 ? 0 : 0.9 * r(i, 6)), dura: 2.2, vortice: 0,
  pezzo: (i, t) => { const p = sparso(i, t, 1), k = 1 - exp(-max(0, t - quando(i) + 0.15) * 2.2); return [p[0] * k, p[1] * k, p[2] * k + 0.2]; },
};
export const MARCHIO = [scie, fili, pioggia, lucciole, pulsar, eclissi, lago, neve, stormo, porte];
void [colpo, G, K, sm, piedi];
