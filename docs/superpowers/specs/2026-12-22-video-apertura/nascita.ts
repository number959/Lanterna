// Nascita della stella: dal buio la polvere si raccoglie, si accende e diventa la stella STARNET.
import { cl, colpo, dadi, G, gs, hash, mix, morbido, NT, PEZZI, r, sm, stella, TAU, tra, U, V, type Film, type P3 } from './motore';
export const { sin, cos, exp, sqrt, abs, floor, PI, max, min, hypot, atan2, log, sign } = Math;
export const su = (x: number, y: number, z: number, l: number, t: number, s = 1) => { G.x = x; G.y = y; G.z = z; G.l = l; G.t = t; G.s = s; };
export const spento = () => { G.l = 0; };
/** Un granello su quattro è gas: una macchia morbida. Tante e piccole, perché la nube sia liscia. */
export const gas = (i: number) => i % 4 === 0;
export const fumo = (i: number, k = 1) => -(9 + 13 * r(i, 7)) * k;
/** Sul telefono in piedi le scene larghe si stringono. */
export const K = () => cl(V.w / 2.1, 0.64, 1);
export const piedi = () => cl((1 - K()) / 0.36);

// ---- Rumore morbido nello spazio: dà alle nubi vuoti e filamenti
const cas3 = (x: number, y: number, z: number) => { const n = sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - floor(n); };
const rum = (x: number, y: number, z: number) => {
  const X = floor(x), Y = floor(y), Z = floor(z), a = sm(x - X), b = sm(y - Y), c = sm(z - Z), v = (k: number) => mix(mix(cas3(X, Y, Z + k), cas3(X + 1, Y, Z + k), a), mix(cas3(X, Y + 1, Z + k), cas3(X + 1, Y + 1, Z + k), a), b);
  return mix(v(0), v(1), c);
};
export const nebbia = (x: number, y: number, z: number, o = 4) => { let v = 0, a = 0.5, s = 0; for (let i = 0; i < o; i++) { v += a * rum(x, y, z); s += a; a *= 0.5; x = x * 2.03 + 5.1; y = y * 2.03 + 1.7; z = z * 2.03 + 9.2; } return v / s; };
const pigro = <T,>(f: () => T) => { let v: T | undefined; return () => (v ??= f()); };
/** Una funzione lenta calcolata una volta sola: n valori da 0 a 1, e in mezzo si va in linea retta. */
export const tavola = (n: number, f: (x: number) => number) => { const v = pigro(() => Float32Array.from({ length: n + 2 }, (_, i) => f(i / n))); return (x: number) => { const a = v(), p = cl(x) * n, i = floor(p); return a[i] + (a[i + 1] - a[i]) * (p - i); }; };
/** I granelli seminati dove la prova dice di sì: cinque numeri l'uno, calcolati la prima volta che si guarda il film. */
export const semi = (seme: number, prova: (d: () => number) => number[] | null) => pigro(() => {
  const d = dadi(seme), a = new Float32Array(NT * 5);
  for (let i = 0; i < NT; i++) { let q: number[] | null = null; for (let j = 0; j < 600 && !q; j++) q = prova(d); if (q) a.set(q, i * 5); }
  return a;
});
/** Nove posti sparsi, lontani tra loro perché i nomi si leggano. */
const POSTI: P3[] = [[-0.5, 0.42, 0.3], [0.52, 0.6, -0.2], [0.7, 0.02, 0.4], [-0.74, -0.06, -0.3], [0.34, -0.5, 0.3], [-0.42, -0.6, -0.2], [0.02, 0.86, 0.2], [0.76, -0.8, -0.3], [-0.72, 0.82, 0.1]];
export const sparso = (i: number, t: number, s = 1): P3 => { const [x, y, z] = POSTI[i], a = 0.16 * sin(t * 0.16 + 0.4), X = x * cos(a) - z * sin(a); return [X * V.w * 0.86 * s, y * V.h * 0.74 * s, (x * sin(a) + z * cos(a)) * s]; };
export const quando = (i: number) => PEZZI[i][2];

// 1
const S1 = semi(1, (d) => { const x = d() * 2 - 1, y = d() * 2 - 1, z = d() * 2 - 1, q = x * x + y * y + z * z; if (q > 1) return null; const n = nebbia(x * 2.1 + 3, y * 2.1, z * 2.1), w = tra(n, 0.44, 0.7); return d() < w * exp(-q * 1.2) ? [x, y, z, w] : null; });
const nube: Film = {
  nome: 'La nube', dice: 'Dal buio la polvere si raccoglie, gira piano e si scalda.', posa: 11.6,
  g(i, t) {
    const S = S1(), j = i * 5, x = S[j], y = S[j + 1], z = S[j + 2], w = S[j + 3], q = hypot(x, y, z), c = mix(1, 0.42, cl(t / U) ** 1.7), a = 0.08 * t + (1 - c) * 2.4 * exp(-q * 1.3), X = x * cos(a) - z * sin(a), Z = x * sin(a) + z * cos(a), caldo = exp(-q * q * 5) * tra(t, 3, 13), b = 0.03 * sin(t * 0.5 + r(i, 1) * 6.3), fitto = c ** 1.5;
    if (gas(i)) return su(X * V.w * 1.5 * c, y * V.h * 1.1 * c, Z * 1.6 * c, (0.045 + 0.05 * caldo) * mix(0.5, 1.15, tra(t, 0, 7)) * fitto * (0.4 + w), mix(-0.05, 0.6, caldo), fumo(i, 1.35));
    su((X + b) * V.w * 1.5 * c, (y + b) * V.h * 1.1 * c, Z * 1.8 * c, (0.3 + 1.1 * w) * mix(0.55, 1.5, tra(t, 0, 9)) * fitto, mix(0.02 + 0.2 * r(i, 3), 0.62, caldo), 1 + 1.6 * r(i, 4) ** 5);
  },
  cam: (t) => ({ alto: mix(1.12, 0.94, tra(t, 0, 14)) }),
  cuore: (t) => 0.55 * tra(t, 8, U), vortice: 1.6,
  pezzo: (i, t) => sparso(i, t, mix(1, 0.8, cl(t / U) ** 2)),
};

// 2
const R2 = PEZZI.map((_, j) => 0.6 + 0.2 * j), aperto: number[] = [];
const disco: Film = {
  nome: 'Il disco', dice: 'Un disco di polvere gira attorno al centro. Ogni pezzo trovato si apre la sua orbita.', posa: 11.4,
  prima(t) { for (let j = 0; j < 9; j++) aperto[j] = tra(t, quando(j) - 0.2, quando(j) + 1.6); },
  g(i, t) {
    const k = K() * 1.08;
    if (i % 9 === 1) return su(gs(i, 2) * 0.13 * k, gs(i, 3) * 0.075 * k, gs(i, 4) * 0.13 * k, 0.45, 0.52, 1.2);
    const R = 0.26 + 2.2 * r(i, 0) ** 0.85, th = TAU * r(i, 1) + 0.5 * R ** -1.5 * t, onde = 0.5 + 0.5 * sin(2 * th + 7 * log(R) - 0.5 * t), y = gs(i, 2) * 0.022 * (0.5 + R) * k;
    let q = R;
    for (let j = 0; j < 9; j++) { const e = R - R2[j]; if (abs(e) < 0.085) q += (e < 0 ? -1 : 1) * (0.085 - abs(e)) * aperto[j]; }
    if (gas(i)) return su(q * cos(th) * k, y, q * sin(th) * k, 0.05 * (0.3 + onde) * exp(-R * 0.45), mix(0.56, -0.05, tra(R, 0.2, 1.3)), fumo(i, 1.1));
    su(q * cos(th) * k, y, q * sin(th) * k, (0.2 + onde) * (0.5 + 0.8 * exp(-R * 0.7)), mix(0.6, 0.04 + 0.12 * r(i, 3), tra(R, 0.25, 1.3)), 1 + 1.4 * r(i, 4) ** 4);
  },
  cam: (t) => ({ alza: mix(9, 34 + 14 * piedi(), tra(t, 0, 13)), giro: 20 - 1.8 * t, alto: mix(0.8, 1, tra(t, 0, 12)) }),
  cuore: (t) => 0.55 * tra(t, 1, 9), vortice: 3,
  pezzo: (i, t) => { const k = K() * 1.08, th = 2.15 * i + 1 + 0.5 * R2[i] ** -1.5 * t; return [R2[i] * k * cos(th), 0, R2[i] * k * sin(th)]; },
};

// 3
const nastro3 = (u: number, v: number, n: number, t: number): P3 => {
  const k = n ? 1 : -1, x = (u - 0.5) * 2.5 * V.w * k + 0.22 * sin(u * 9 + t * 0.35 + n * 2), y = (u - 0.5) * 1.75 * V.h + 0.3 * V.h * sin(u * 5.2 + t * 0.28 + n * 2.6), z = 0.8 * sin(u * 4.4 - t * 0.24 + n * 3), g = u * 6.6 + t * 0.34 + 1.2 * sin(u * 5 + t * 0.2 + n) + n * 1.4, W = (0.26 + 0.42 * sin(PI * u) ** 0.6) * cl(V.w / 1.5, 0.95, 1.2) * v, m = 0.8 * k;
  return [x - W * cos(g) * m, y + W * cos(g) * 0.62, z + W * sin(g) + 0.05 * sin(v * 5 + u * 26 - t * 0.7)];
};
const seta: Film = {
  nome: 'La seta', dice: 'Due veli di luce si piegano nel buio come seta. Poi si avvolgono e diventano la stella.', posa: 9.4,
  g(i, t) {
    const n = (i >> 2) & 1, u = r(i, 0), e = r(i, 1) * 2 - 1, v = sign(e) * abs(e) ** 0.7, p = nastro3(u, v, n, t), nato = tra(t, 0.2 + 5.5 * u, 2 + 5.5 * u), filo = 0.5 + 0.5 * cos(v * 26 + 3 * sin(u * 8 + t * 0.3)), l = nato * sin(PI * cl(u * 0.96 + 0.02)) ** 0.5;
    if (gas(i)) return su(...p, 0.026 * l, n ? -0.35 : 0.1, fumo(i, 1.5));
    su(...p, l * (0.4 + 0.75 * filo + 1.1 * abs(v) ** 14 + 0.9 * exp(-((((u * 1.6 - t * 0.16) % 1 + 1) % 1 - 0.5) ** 2) * 60)), mix(n ? -0.3 : 0.05, 0.42, 0.35 * filo + 0.5 * abs(v) ** 14), 1.02);
  },
  cam: (t) => ({ giro: 12 * sin(t * 0.17 - 0.8), alto: mix(0.86, 1, tra(t, 0, 11)) }), vortice: 2.2,
  pezzo: (i, t) => sparso(i, t, 0.95),
};

// 4
/** I cerchi vivi: quattro posti a turno, una goccia per posto. */
const onde4: number[][] = [[], [], [], []];
const P4: [number, number][] = [[-0.5, 0.6], [0.55, 0.1], [0.1, 1.3], [-0.75, -0.7], [0.8, -1], [-0.3, -1.7], [0.3, 0.5], [-0.8, 0.9], [0.75, 1.2]];
const goccia: Film = {
  nome: 'La goccia', dice: 'Una goccia di luce cade su un mare calmo di stelle. I cerchi si allargano e trovano i pezzi.', posa: 6.6,
  prima(t) { for (const q of onde4) q.length = 0; [[0, 0.2, t - 0.8], ...P4.map(([x, z], j) => [x * V.w, z, t - quando(j)])].forEach(([x, z, e], n) => { if (e > 0) onde4[n % 4] = [x, z, e, tra(e, 0, 0.2) * exp(-e * 0.3) * (1 - tra(e, 4, 5.6))]; }); },
  g(i, t) {
    const Y = -0.4 * V.h;
    if (i % 16 > 5) {
      const q = onde4[floor(r(i, 6) * 4)]; if (!q.length || q[3] <= 0.004) return spento();
      const [gx, gz, e] = q, l = q[3] * min(1, 0.2 + e * 1.1), due = r(i, 5) < 0.3 ? 0.36 : 0, dentro = abs(gs(i, 1)), R = 0.8 * e - due - dentro * (0.05 + 0.07 * e); if (R < 0.01) return spento();
      const a = TAU * r(i, 0), x = gx + R * cos(a), z = gz + R * sin(a), f = exp(-dentro * 1.5) * (due ? 0.5 : 1);
      return gas(i) ? su(x, Y + 0.02, z, 0.13 * l * f, -0.05, fumo(i, 1.1)) : su(x, Y + 0.06 * f, z, 2.6 * l * f, mix(-0.05, 0.42, f * l * 1.3), 1.15 + 0.7 * f);
    }
    const q = 4.4 * sqrt(r(i, 2)), a = TAU * r(i, 1), x = q * cos(a), z = q * sin(a) - 0.6, on = sin(x * 1.7 + t * 0.6) * sin(z * 1.4 - t * 0.45);
    if (gas(i)) return su(x, Y, z, 0.03, -0.1, fumo(i, 1.9));
    su(x, Y + 0.03 * on, z, 0.42 + 0.25 * on + 0.5 * sin(t * 1.4 + 50 * r(i, 3)) ** 8, 0.03 + 0.2 * r(i, 3), 1 + 1.4 * r(i, 4) ** 6);
  },
  cam: (t) => ({ alza: mix(32, 20, tra(t, 0, 12)), giro: 6 * sin(t * 0.13), alto: mix(0.84, 1, tra(t, 0, 10)) }),
  extra(q, t) { [[0, 0.2, 0.8], ...P4.map(([x, z], j) => [x * V.w, z, quando(j)])].forEach(([x, z, t0]) => { const e = t0 - t; if (e > 0 && e < 0.55) for (let j = 0; j < 26; j++) q.p(x, -0.4 * V.h + (e / 0.55) * V.h * 1.3 + j * 0.022, z, 1.6 * (1 - j / 26) ** 2, 0.2, 2.4 * (1 - j / 26) + 0.8); }); },
  pezzo: (i, t) => [P4[i][0] * V.w, -0.4 * V.h + 0.12 + 0.03 * sin(t * 1.3 + i), P4[i][1]],
};

// 5
const S5 = semi(5, (d) => { const y = 1 - 2 * d(), a = TAU * d(), q = sqrt(1 - y * y), x = q * cos(a), z = q * sin(a), n = nebbia(x * 1.9 + 4, y * 1.9, z * 1.9); return d() < 0.12 + tra(n, 0.4, 0.66) ? [x, y, z, n] : null; });
const raggio5 = (t: number) => mix(1.5, 0.66, tra(t, 3, U)) + 0.17 * (1 - 0.4 * tra(t, 8, U)) * sin((TAU * (t - 1)) / 4);
const respiro: Film = {
  nome: 'Il respiro', dice: 'Una sfera di polvere respira con la musica. A ogni respiro è più piccola e più luminosa.', posa: 7.9,
  g(i, t) {
    const S = S5(), j = i * 5, n = S[j + 3], f = i % 10 < 7 ? 1 : i % 10 < 9 ? 0.6 : 0.28, R0 = raggio5(t), R = R0 * f * (1 + 0.9 * (n - 0.5)) * cl(V.w / 1.55, 0.8, 1), a = 0.13 * t * (f < 1 ? -1.4 : 1), x = S[j] * cos(a) - S[j + 2] * sin(a), z = S[j] * sin(a) + S[j + 2] * cos(a), b = cl(1 - (R0 - 0.5) / 1.2), fitto = 0.25 + 0.45 * R0;
    if (gas(i)) return su(x * R, S[j + 1] * R, z * R, 0.05 * fitto * tra(n, 0.4, 0.62), mix(-0.1, 0.3, b), fumo(i, 1.1));
    su(x * R, S[j + 1] * R, z * R, (0.35 + 0.95 * tra(n, 0.45, 0.7)) * fitto, mix(0.02 + 0.12 * r(i, 1), 0.42, b * (f < 1 ? 1 : 0.4)), 1 + 1.4 * r(i, 3) ** 5);
  },
  cam: () => ({ alza: 14 }), cuore: (t) => 0.2 + 0.55 * tra(t, 4, U) * (0.7 + 0.3 * sin((TAU * (t + 1)) / 4)),
  pezzo: (i, t) => { const y = 0.78 - 0.195 * i, q = sqrt(1 - y * y), a = i * 2.4 + 0.13 * t, R = (raggio5(t) + 0.12) * cl(V.w / 1.55, 0.8, 1); return [q * cos(a) * R, y * R, q * sin(a) * R]; },
};

// 6
const D6 = (t: number) => 1.25 * (1 - cl(t / (U + 1.3)) ** 2.4) ** 0.7 + 0.03, A6 = (t: number) => 0.3 * t + 6.5 / (U + 2.3 - min(t, U + 1.4));
const due: Film = {
  nome: 'Due stelle', dice: 'Una azzurra e una d’ambra si cercano, si girano attorno e diventano una sola.', posa: 11.2,
  g(i, t) {
    const v = i & 1 ? 1 : -1, tipo = r(i, 0), k = K() * 1.15, tt = v > 0 ? 0.02 : 0.6;
    const posto = (t: number, s = 1): [number, number] => { const a = A6(t), q = D6(t) * 0.62 * v * s; return [q * cos(a), q * sin(a)]; };
    if (tipo < 0.3) { const [x, z] = posto(t); return su((x + gs(i, 1) * 0.085) * k, gs(i, 2) * 0.085 * k, (z + gs(i, 3) * 0.085) * k, 0.4, mix(tt, 0.4, 0.4), 1.2); }
    if (tipo < 0.58) { const [x, z] = posto(t), q = 0.13 + 0.36 * r(i, 1), a = TAU * r(i, 2) + 0.35 * q ** -1.5 * t * 0.6; return su((x + q * cos(a)) * k, gs(i, 3) * 0.012 * k, (z + q * sin(a)) * k, 0.75 * exp(-q * 2), tt, 1); }
    const s = r(i, 1) ** 0.8, [x, z] = posto(t - s * 4.6, 1 + 1.5 * s), g = 0.02 + 0.13 * s;
    if (gas(i)) return su((x + gs(i, 2) * g) * k, gs(i, 3) * g * 0.5 * k, (z + gs(i, 4) * g) * k, 0.045 * (1 - s), tt, fumo(i, 0.8 + s));
    su((x + gs(i, 2) * g) * k, gs(i, 3) * g * 0.45 * k, (z + gs(i, 4) * g) * k, 0.95 * (1 - s) ** 0.8 + 0.1, mix(tt, 0.15, s * 0.5), 1 + 0.8 * r(i, 5) ** 4);
  },
  cam: (t) => ({ alza: mix(20, 44 + 14 * piedi(), tra(t, 0, 13)), alto: mix(0.72, 0.95, tra(t, 2, 12)) }),
  extra(q, t, via) { for (const v of [1, -1]) { const a = A6(t), e = D6(t) * 0.62 * v * K() * 1.15; stella(q, [e * cos(a), 0, e * sin(a)], 0.62, via * 0.9 * tra(t, 0.2, 2), v > 0 ? 0 : 0.58, t, v); } },
  vortice: 2.4, pezzo: (i, t) => { const q = (1.3 + 0.1 * i) * K(), a = i * 2.4 + 0.12 * t; return [q * cos(a), 0.12 * sin(i * 4), q * sin(a)]; },
};

// 7
const FILI: [P3, P3][] = Array.from({ length: 74 }, (_, k) => { const y = 1 - (2 * (k + 0.5)) / 74, q = sqrt(1 - y * y), a = k * 2.39996, n: P3 = [q * cos(a), y, q * sin(a)], u: P3 = [-n[2], 0, n[0]], m = hypot(u[0], u[2]) || 1; u[0] /= m; u[2] /= m; return [u, [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]]; });
const bozzolo: Film = {
  nome: 'Il bozzolo', dice: 'Fili di luce si tessono attorno al vuoto. Poi il bozzolo si apre e dentro c’è la stella.', posa: 11.6,
  g(i, t) {
    const k = i % 74, f = r(i, 0), pr = (t - 0.3 - (10 * k) / 74) / 2.4;
    if (f > pr) return spento();
    const [u, v] = FILI[(k * 29) % 74], a = 2.1 * f + hash(k) * TAU + 0.05 * t * (k & 1 ? 1 : -1), R = (0.84 + 0.3 * hash(k + 9)) * (1 + 0.03 * sin(t * 0.8 + k)) * (1 + 0.7 * tra(t, U - 0.7, U + 0.9)) * cl(V.w / 1.5, 0.86, 1), b = 0.14 * t, x = (u[0] * cos(a) + v[0] * sin(a)) * R, y = (u[1] * cos(a) + v[1] * sin(a)) * R * 1.3, z = (u[2] * cos(a) + v[2] * sin(a)) * R, testa = pr < 1.15 ? exp(-(((pr - f) / 0.06) ** 2)) : 0, g = 0.005, X = x * cos(b) - z * sin(b), Z = x * sin(b) + z * cos(b), bordo = sm(sin(PI * min(f / min(pr, 1), 1)) * 2 + 0.15), l = (0.75 + 0.55 * (Z > 0 ? 1 : 0)) * bordo, corre = exp(-((((t * 0.3 + hash(k + 5) * 3) % 2.2) - f) ** 2) * 260), dentro = tra(t, 7, U);
    if (gas(i)) return su(X, y, Z, 0.045 * l + 0.12 * testa, mix(-0.15, 0.3, dentro), fumo(i, 0.85));
    su(X + gs(i, 1) * g, y + gs(i, 2) * g, Z, l + 2.4 * testa + 1.5 * corre, mix(0.03 + 0.14 * hash(k + 3), 0.45, cl(testa + 0.5 * dentro + corre)), 1.05 + 0.8 * testa);
  },
  cam: (t) => ({ alza: 10, giro: 8 * sin(t * 0.2), alto: mix(0.78, 1, tra(t, 0, 9)) }),
  cuore: (t) => 0.85 * tra(t, 5, U), parte: (i) => 0.5 + 0.7 * r(i, 6), dura: 1.7,
  pezzo: (i, t) => { const y = 0.95 - 0.235 * i, q = sqrt(max(0.05, 1 - (y / 1.3) ** 2)) * 1.1, a = i * 2.1 + 0.14 * t; return [q * cos(a) * cl(V.w / 1.5, 0.86, 1), y, q * sin(a)]; },
};

// 8
const K8 = () => cl(V.w / 1.75, 0.86, 1.12);
const fiore: Film = {
  nome: 'Il fiore', dice: 'Dodici petali di luce si aprono piano. Poi si richiudono in quattro punte.', posa: 12.2,
  g(i, t) {
    const k = K8(), o = tra(t, 0.4, 12.5) * (1 - 0.5 * tra(t, 14, U + 1)), p = (i >> 2) % 12, giro3 = floor(p / 4), L = [1.45, 1.2, 0.85][giro3] * k;
    if (i % 23 === 0) { const a = TAU * r(i, 1), q = 0.13 * r(i, 2) * k; return su(q * cos(a), (0.06 + 0.24 * r(i, 3)) * k, q * sin(a), 0.9, 0.62, 1.4); }
    const u = r(i, 0) ** 0.72, e = r(i, 1) * 2 - 1, v = sign(e) * abs(e) ** 0.55, a = mix(0.04, 0.72, o) - 0.12 * giro3, b = mix(0.12, 1.15, o) - 0.2 * giro3, w = 0.6 * L * u ** 0.72 * sqrt(1 - u ** 4) * mix(0.55, 1, o);
    const q = (L * (cos(a) - cos(a + b * u))) / b, y = (L * (sin(a + b * u) - sin(a))) / b, g = (p % 4) * (PI / 2) + giro3 * (PI / 6) + PI / 4 + 0.05 * t, h = y + 0.3 * v * v * w - 0.42 * L;
    const vena = 0.5 + 0.5 * cos(v * 16), l = 0.13 + 0.85 * abs(v) ** 7 + 0.3 * vena * u + 0.5 * u ** 5;
    // Chiuso è un bocciolo a uovo: i petali gli girano attorno. Aprendosi ognuno va per conto suo.
    const oo = tra(o, 0.02, 0.62), qc = 0.36 * L * sin(PI * 0.95 * u ** 0.6), gc = g + v * 0.95, x = mix(qc * cos(gc), q * cos(g) - v * w * sin(g), oo), z = mix(qc * sin(gc), q * sin(g) + v * w * cos(g), oo), Y = mix(0.86 * L * u - 0.42 * L, h, oo);
    if (gas(i)) return su(x, Y, z, 0.022, -0.1, fumo(i));
    su(x, Y, z, l, mix(0.46, 0.02, tra(u, 0.05, 0.6)) + 0.12 * abs(v) ** 6, 1.05);
  },
  cam: (t) => ({ alza: mix(12, 48, tra(t, 0, 12)), alto: mix(0.72, 0.94, tra(t, 0, 10)) }),
  cuore: (t) => 0.35 * tra(t, 5, 12), vortice: 1,
  pezzo: (i, t) => { const k = K8(), o = tra(t, 0.4, 12.5), a = i * ((TAU * 4) / 9) + 0.05 * t, q = mix(0.3, 1.25, o) * k * (i % 2 ? 1 : 0.72); return [q * cos(a), mix(0.8, 0.25, o) * k, q * sin(a)]; },
};

// 9
const acceso9 = [0, 1, 2].map(() => new Float32Array(162));
const aurora: Film = {
  nome: 'L’aurora', dice: 'Veli di luce attraversano il cielo. Si piegano, si stringono e si accendono al centro.', posa: 8.6,
  prima(t) { acceso9.forEach((v, j) => { const P = [0, 2.1, 4.4][j]; for (let k = 0; k < 162; k++) v[k] = nebbia((k / 160) * 7 + P * 9 - t * 0.12, t * 0.22 + P, j, 2); }); },
  g(i, t) {
    // Un sipario visto da sotto: dove si ripiega su se stesso la luce si somma.
    const j = i % 3, u = r(i, 0), v = -log(1 - 0.97 * r(i, 1)) / 3, P = [0, 2.1, 4.4][j], y0 = [0.2, -0.16, -0.55][j], a = u * 2 - 1;
    const fa = u * 12 + t * 0.4 + P + 1.3 * sin(u * 5 - t * 0.17), x = a * 1.35 + 0.17 * sin(fa) + 0.03 * sin(u * 37 - t * 0.7 + P), z = [-1.2, 0, 1.1][j] + 0.6 * cos(fa), piega = 0.14 * sin(u * 4.4 + P + t * 0.21) + 0.13 * cos(fa) + 0.02 * sin(u * 43 + t * 0.9), p9 = u * 160, k9 = floor(p9), acceso = mix(acceso9[j][k9], acceso9[j][k9 + 1], p9 - k9), raggi = 0.8 + 0.4 * sin(u * 260 + 4 * sin(u * 17 + t * 0.5)), alto = (0.55 + 0.75 * acceso) * [1, 0.85, 0.65][j];
    const l = (0.35 + 1.25 * tra(acceso, 0.3, 0.8)) * raggi * exp(-v * 2) * [0.75, 1, 0.85][j] * tra(t, 0.4 + j * 0.9, 3.4 + j * 0.9) * tra(abs(a), 1, 0.6), X = x * V.w, Y = (y0 + piega) * V.h * 0.8 + v * alto * V.h * 0.95;
    if (i % 8 < 5) return su(X, Y, z, 0.062 * l, mix(-0.95, 0, cl(v * 1.2)), -(9 + 8 * r(i, 7)) * (1 + 0.8 * v));
    su(X, Y, z, l * 2, mix(-0.85, 0.12, cl(v * 1.1)) + 0.6 * exp(-v * 40), 1.05);
  },
  cam: (t) => ({ giro: 5 * sin(t * 0.21), alto: mix(0.9, 1, tra(t, 0, 10)) }), vortice: 1.2,
  pezzo: (i, t) => sparso(i, t),
};

// 10
const S10 = semi(10, (d) => { const y = 1 - 2 * d(), a = TAU * d(), q = sqrt(1 - y * y), x = q * cos(a), z = q * sin(a), n = nebbia(x * 1.7, y * 1.7 + 8, z * 1.7), f = 1 - abs(2 * n - 1) * 5; return d() < 0.04 + max(0, f) ** 1.6 ? [x, y, z, n, 0.55 + 0.5 * nebbia(x * 3, y * 3, z * 3 + 5, 3) + 0.12 * (d() - 0.5)] : null; });
const resti = (t: number) => (t < 8.2 ? 1.75 * (1 - exp(-max(0, t - 0.5) / 1.5)) : mix(1.74, 0.62, morbido((t - 8.2) / (U - 7.4))));
const contrario: Film = {
  nome: 'Al contrario', dice: 'Una stella esplode. Poi il tempo torna indietro e ogni scheggia ritrova il suo posto.', posa: 7.2,
  g(i, t) {
    const S = S10(), j = i * 5, R0 = resti(t), R = R0 * S[j + 4] * cl(V.w / 1.6, 0.86, 1.05), a = 0.06 * t, x = S[j] * cos(a) - S[j + 2] * sin(a), z = S[j] * sin(a) + S[j + 2] * cos(a), f = tra(S[j + 4], 0.72, 0.94), fitto = 0.12 + 0.5 * cl(R0 / 1.7) ** 1.3;
    if (gas(i)) return su(x * R, S[j + 1] * R, z * R, 0.075 * fitto, mix(0.62, -0.1, f), fumo(i, 1.2));
    su(x * R, S[j + 1] * R, z * R, 1.35 * fitto, mix(0.64, -0.05, f) + 0.08 * r(i, 1), 1 + 1.4 * r(i, 3) ** 5);
  },
  cuore: (t) => 1.6 * colpo(t, 0.7, 0.6, 0.6) + 0.12 + 0.4 * tra(t, 10, U), luce: (t) => 1 + 2.2 * colpo(t, 0.8, 0.7), vortice: 0.8,
  pezzo: (i, t) => { const y = 0.8 - 0.2 * i, q = sqrt(1 - y * y), a = i * 2.4 + 0.06 * t, R = resti(t) * 0.9 * cl(V.w / 1.6, 0.86, 1.05); return [q * cos(a) * R, y * R, q * sin(a) * R]; },
};
export const NASCITA = [nube, disco, seta, goccia, respiro, due, bozzolo, fiore, aurora, contrario];
