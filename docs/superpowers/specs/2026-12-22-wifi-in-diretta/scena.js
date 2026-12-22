// «Wi-Fi in diretta» in puntini di luce: ogni cosa che si vede è un valore misurato.
import { ELEMENTI, solido } from '../../../../core/src/ui/apertura/modelli';
import { sm } from './lib.js';
import { cl, dadi, hash, mix, Scena, TAU, tinta } from './luce.js';
import { CALDO, meno, sopra } from './valori.mjs';

const SCRITTE = 'Inter, "Segoe UI", sans-serif';
/** Un oggetto dell'apertura ridotto a n puntini, centrato e grande 1. */
const oggetto = (id, n) => {
  const p = solido(ELEMENTI.find((e) => e.id === id)).punti, q = [], tot = p.length / 4, passo = Math.max(1, tot / n), a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9];
  for (let i = 0; i < tot; i++) for (let j = 0; j < 3; j++) (a[j] = Math.min(a[j], p[i * 4 + j])), (b[j] = Math.max(b[j], p[i * 4 + j]));
  const s = 2 / Math.max(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  for (let i = 0; i < tot; i += passo) {
    const k = Math.floor(i) * 4;
    q.push([(p[k] - (a[0] + b[0]) / 2) * s, (p[k + 1] - (a[1] + b[1]) / 2) * s, (p[k + 2] - (a[2] + b[2]) / 2) * s, p[k + 3]]);
  }
  return q;
};
const lerp = (a, b, k) => a.map((v, i) => mix(v, b[i], k)), via = (a, b) => b.map((v, i) => v - a[i]), lungo = (v) => Math.hypot(...v), croce = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const uno = (v) => v.map((x) => x / (lungo(v) || 1));

const PC = [-0.6, -0.56, 0.6], AP1 = [0.86, 0.66, -0.7], AP2 = [-1.02, 0.56, -0.75], SENS = [0.1, -0.84, 0.86];
// Dove stanno i vicini: attorno, mai davanti al fascio.
const POSTI = [[1.12, -0.42, 0.1], [-1.2, 0.5, -0.5], [0.72, -1.12, -0.6], [1.5, 0.06, -1.5], [0.05, 1.25, -2]];
// Che cosa si guarda quando si apre una spiegazione: dove punta la camera e che cosa resta acceso.
const SGUARDI = {
  tutto: { guarda: [0.05, 0, 0], largo: 3.05, giro: 0, alza: 8 },
  arriva: { guarda: [-0.5, -0.3, 0.4], largo: 2.05, giro: -14, alza: 10 },
  rumore: { guarda: [-0.42, -0.5, 0.6], largo: 1.8, giro: 12, alza: 12 },
  corre: { guarda: [0.05, 0.05, 0], largo: 2.35, giro: 26, alza: 16 },
  altri: { guarda: [0.1, -0.05, -0.3], largo: 3.9, giro: -8, alza: 24 },
  protetta: { guarda: [-0.62, -0.4, 0.5], largo: 1.75, giro: 20, alza: 6 },
};

export function creaCollegamento(cv) {
  const F = new Scena(cv), pc = oggetto('pc', 3400), ap = oggetto('wifi', 1500), d = dadi(11);
  const S = { ...SGUARDI.tutto }, L = { segnale: 1, pacchi: 1, vicini: 1, neve: 1, pc: 1 };
  const pacchi = [], scintille = [], frecce = [];
  let fase = 0, turno = -1, resta = 1, nasce = 0, k2 = 0, arrivo = 0.7, neve = 0, acceso = 1, sens = 0, colpo = 0, occ = 0;
  const onde = (n, da, a, quante, passo, apre, luce, t, falda) => {
    const u = uno(via(da, a)), e1 = uno(croce(u, [0, 1, 0])), e2 = croce(e1, u), D = lungo(via(da, a));
    for (let i = 0; i < quante; i++) {
      // Un fronte d'onda: una cupola fatta di anelli.
      const q = (i + passo) / quante, r = q * D * 1.1, l = luce * falda(q) * Math.min(1, q * 9) * cl((1.05 - q) * 6);
      if (l < 0.01) continue;
      for (let a = 0; a < 5; a++) {
        const th = (apre * (a + 0.4)) / 4.4, s = Math.sin(th), c = Math.cos(th), m = Math.max(5, Math.round((TAU * r * s) / 0.03));
        for (let j = 0; j < m; j++) {
          const fi = (j * TAU) / m + a + i, x = s * Math.cos(fi), y = s * Math.sin(fi);
          n.p(da[0] + r * (c * u[0] + x * e1[0] + y * e2[0]), da[1] + r * (c * u[1] + x * e1[1] + y * e2[1]), da[2] + r * (c * u[2] + x * e1[2] + y * e2[2]), l * (1 - 0.15 * a), t, 1.15);
        }
      }
    }
  };
  return {
    F,
    /** v = lettura di adesso, sensore = se c'è, parte = che cosa si sta leggendo. */
    disegna(v, sensore, parte, dt) {
      const { n } = F, verso = SGUARDI[parte] ?? SGUARDI.tutto, piano = (a, b, s) => a + (b - a) * Math.min(1, dt * s);
      // Aprendo una spiegazione la camera si avvicina; se l'access point è lontano si allarga quanto basta per tenerlo dentro.
      const via_ = parte && parte !== 'altri' && parte !== 'rumore' ? 1 - cl((v.rssi + 86) / 34) : 0, largo = Math.max(verso.largo, mix(verso.largo, 3.3, via_));
      S.largo = piano(S.largo, largo, 2.2);
      for (const k of ['giro', 'alza']) S[k] = piano(S[k], verso[k], 2.2);
      S.guarda = S.guarda.map((x, i) => piano(x, mix(verso.guarda[i], SGUARDI.tutto.guarda[i], via_), 2.2));
      const solo = (...q) => (!parte || q.includes(parte) ? 1 : 0.28);
      for (const [k, x] of Object.entries({ segnale: solo('arriva', 'corre'), pacchi: solo('corre', 'altri'), vicini: solo('altri'), neve: solo('rumore', 'arriva'), pc: 1 })) L[k] = piano(L[k], x, 3);
      const vic = sopra(v).slice(0, POSTI.length), su = v.collegato ? 1 : 0;
      arrivo = piano(arrivo, cl((v.rssi + 90) / 42) ** 1.35, 1.6);
      neve = piano(neve, sensore ? cl((v.rumore + 99) / 24) : 0, 2.4);
      sens = piano(sens, sensore ? 1 : 0, 3);
      acceso = piano(acceso, su, su ? 2.5 : 9);
      occ = piano(occ, cl((v.occupato ?? 0) / 100), 2);
      k2 = piano(k2, v.ap === 'AP B' ? 1 : 0, 3.2);
      colpo = Math.max(0, colpo - dt * 2.4);
      const lontano = 1 - cl((v.rssi + 86) / 34), A1 = [AP1[0] + 0.12 * lontano, AP1[1], AP1[2] - 1.5 * lontano], A = lerp(A1, AP2, sm(k2)), B = [PC[0] + 0.02, PC[1] + 0.16, PC[2]];
      const u = uno(via(A, B)), e1 = uno(croce(u, [0, 1, 0])), e2 = croce(e1, u), D = lungo(via(A, B));
      // Sul canale si parla uno alla volta: il turno passa in proporzione a quanto è occupato.
      if ((resta -= dt) < 0) {
        turno = vic.length && d() < occ ? Math.floor(d() * vic.length) : -1;
        resta = turno < 0 ? 0.5 + 1.1 * (1 - occ) * d() : 0.35 + 0.8 * occ * d();
      }
      const mio = turno < 0 ? 1 : 0.32;
      fase = (fase + dt * 0.62) % 1;
      F.nuovo();
      const [mx, my, mz] = S.guarda;
      const lato = F.lato ? 1.2 : 1; // sullo schermo grande sotto c'è la scia
      F.cam({ guarda: [mx, my, mz], largo: S.largo * lato, alto: S.largo * lato * 0.86, giro: S.giro + 7 * Math.sin(F.t * 0.17), alza: S.alza + 2.5 * Math.sin(F.t * 0.13), fuoco: 1.45, apertura: 4, dy: F.lato ? 0.16 : -0.02 });
      // Il PC e gli access point.
      const posa = (q, c, s, l, t, g = 1) => q.forEach(([x, y, z, w]) => n.p(x * s + c[0], y * s + c[1], z * s + c[2], l * (0.35 + 0.65 * w), t, g));
      posa(pc, PC, 0.36, (0.35 + 0.75 * arrivo * acceso) * L.pc, colpo > 0.05 ? 1 : mix(0.35, 0.1, arrivo));
      posa(ap, A1, 0.2, 0.75 * mix(1, 0.35, k2), 0.15);
      if (v.migliore || k2 > 0.02 || v.ap === 'AP B') posa(ap, AP2, 0.2, 0.3 + 0.55 * k2, 0.15);
      // Il segnale: onde dall'access point verso il PC. Quanta luce arriva in fondo è la misura in dBm.
      onde(n, A, B, 11, fase, 0.42, 0.95 * L.segnale * acceso * mix(0.55, 1, mio), CALDO[v.rssi >= -67 ? 'ok' : v.rssi >= -72 ? 'info' : v.rssi >= -80 ? 'attenzione' : 'problema'], (q) => mix(1.9, 0.05 + 1.1 * arrivo, Math.min(1, q) ** 0.5));
      // I vicini sullo stesso canale: ambra, forti quanto si sentono qui. Chi ha il turno parla.
      vic.forEach((w, i) => {
        const p = POSTI[i], f = cl((w.dbm + 92) / 40), parla = i === turno;
        n.astro(...p, (0.35 + 0.5 * f + (parla ? 0.9 : 0)) * L.vicini, 0.66, 0.07);
        if (parla) onde(n, p, B, 7, (fase * 1.6) % 1, 0.42, (0.45 + 0.7 * f) * L.vicini, 0.7, (q) => 1 - 0.45 * q);
      });
      // Quello che si dicono: comete azzurre verso il PC, bianche verso l'access point. Quelle da rifare scoppiano a metà.
      const svelto = cl(Math.log2(Math.max(8, v.rx) / 8) / 7, 0.12, 1);
      if (su && (nasce -= dt * (turno < 0 ? 1 : 0.12)) < 0) {
        nasce = mix(0.5, 0.075, svelto) * (0.6 + 0.8 * d());
        pacchi.push({ giu: d() > 0.3, k: 0, a: d() * TAU, r: 0.05 + 0.13 * d(), rotto: d() * 100 < v.ripetuti ? 0.35 + 0.4 * d() : 9 });
      }
      const corsa = mix(1.7, 0.55, cl(v.risposta / 60));
      for (let i = pacchi.length - 1; i >= 0; i--) {
        const q = pacchi[i];
        q.k += dt * corsa * (turno < 0 ? 1 : 0.1);
        if (q.k > q.rotto) {
          const c = lerp(q.giu ? A : B, q.giu ? B : A, q.k);
          for (let j = 0; j < 46; j++) scintille.push({ c, v: [(d() - 0.5) * 1.1, (d() - 0.5) * 1.1, (d() - 0.5) * 1.1], e: 0 });
          q.k = 0;
          q.rotto = 9;
        }
        if (q.k > 1 || !su) {
          pacchi.splice(i, 1);
          continue;
        }
        for (let j = 0; j < 15; j++) {
          const k = q.k - j * 0.011;
          if (k < 0) break;
          const g = q.r * Math.sin(Math.PI * k), c = lerp(q.giu ? A : B, q.giu ? B : A, k), w = 1 - j / 15;
          n.p(c[0] + g * (Math.cos(q.a) * e1[0] + Math.sin(q.a) * e2[0]), c[1] + g * (Math.cos(q.a) * e1[1] + Math.sin(q.a) * e2[1]), c[2] + g * (Math.cos(q.a) * e1[2] + Math.sin(q.a) * e2[2]), 2.6 * w * w * L.pacchi, q.giu ? -0.8 : 0.4, 1 + 1.6 * w);
        }
      }
      for (let i = scintille.length - 1; i >= 0; i--) {
        const q = scintille[i];
        if ((q.e += dt) > 0.7) scintille.splice(i, 1);
        else n.p(q.c[0] + q.v[0] * q.e, q.c[1] + q.v[1] * q.e, q.c[2] + q.v[2] * q.e, 1.7 * (1 - q.e / 0.7) ** 2 * Math.max(L.pacchi, 0.5), 1, 1.2);
      }
      // Il rumore: neve, come su un televisore senza antenna. Si vede solo se c'è chi lo misura.
      if (neve > 0.01) {
        const q = dadi(Math.floor(F.t * 24) + 1), m = Math.round(200 + 7600 * neve ** 1.6), t = mix(0.32, 0.95, cl((neve - 0.3) * 1.8));
        for (let i = 0; i < m; i++) n.p(mix(-2.3, 2.3, q()), mix(-1.7, 1.6, q()), mix(-1.6, 1.5, q()), (0.2 + 0.55 * neve) * L.neve * (0.3 + q()), t, 1);
      }
      // Il sensore, attaccato al PC.
      if (sens > 0.02) {
        n.scatola(SENS, [0.1, 0.02, 0.17], 0.008, 1.1 * sens, -0.6, 1);
        n.velo([SENS[0] - 0.05, SENS[1] + 0.01, SENS[2] - 0.085], [0.1, 0, 0], [0, 0, 0.17], 90, 0.8 * sens, -0.5, 1, 4);
        n.curva((k) => [mix(SENS[0] - 0.05, PC[0] + 0.3, k), SENS[1] - 0.09 * Math.sin(Math.PI * k) + 0.1 * k, mix(SENS[2], PC[2] + 0.06, k)], 90, 0.55 * sens, -0.3, 1);
        for (let q = 0; q < 3; q++) n.cerchio(SENS, ((F.t * 0.35 + q / 3) % 1) * 0.42, 90, 0.5 * sens * (1 - ((F.t * 0.35 + q / 3) % 1)), -0.6, 1);
      }
      // Gli ordini di disconnessione: dardi rossi che cercano il PC.
      if ((v.ordini ?? 0) > 20 && d() < dt * 16) frecce.push({ da: [mix(-2.4, 2.4, d()), 1.5, mix(-2, 0.4, d())], k: 0 });
      for (let i = frecce.length - 1; i >= 0; i--) {
        const q = frecce[i];
        if ((q.k += dt * 1.9) > 1) {
          colpo = 1;
          frecce.splice(i, 1);
          continue;
        }
        n.seg(lerp(q.da, B, Math.max(0, q.k - 0.2)), lerp(q.da, B, q.k), 40, 2, 1, 1.2, (k) => k * k);
      }
      F.mostra({ alone: 0.55 });
      // I nomi, attaccati alle cose.
      const scritti = [];
      const nome = (p, righe, t, a, dx, dy, forte = 1) => {
        const s = F.dove(...p);
        if (!s || a < 0.05) return;
        const c = F.c, corpo = F.w > 640 ? 15 : 13, larga = Math.max(...righe.map((q) => F.largo(q, corpo, { f: SCRITTE, w: 600 })));
        c.save();
        c.shadowColor = '#020a18';
        c.shadowBlur = 8;
        // Sul telefono in alto a sinistra ci sono le due viste: un nome che ci finisce sopra va sotto l'oggetto.
        let y = !F.lato && s[1] + dy < 58 && s[0] + dx < 205 ? s[1] + 66 : Math.min(s[1] + dy, F.h - 8 - (righe.length - 1) * (corpo + 4));
        // Due nomi non si coprono: chi arriva dopo si sposta sopra o sotto.
        const x0 = s[0] + dx + larga > F.w - 12 ? s[0] - Math.abs(dx) - larga : Math.max(12, s[0] + dx), alto = righe.length * (corpo + 4) + 3;
        for (const r of scritti) if (x0 < r.x1 && x0 + larga > r.x0 && y < r.y + r.alto && y + alto > r.y) y = y < r.y ? r.y - alto : r.y + r.alto;
        scritti.push({ x0, x1: x0 + larga, y, alto });
        righe.forEach((q, i) => {
          const w = F.largo(q, corpo, { f: SCRITTE, w: i ? 400 : 600 }), x = s[0] + dx + larga > F.w - 12 ? s[0] - Math.abs(dx) - w : Math.max(12, s[0] + dx);
          F.t_(q, x, y + i * (corpo + 4), corpo, { f: SCRITTE, w: i ? 400 : 600, c: tinta(t, a * (i ? 0.85 : 1) * forte) });
        });
        c.restore();
      };
      const m = F.w > 640 ? 1.35 : 1;
      nome([A[0], A[1] + 0.3, A[2]], [v.migliore || k2 > 0.5 ? v.ap : 'access point', `canale ${v.canale}`], 0.2, 1, -34 * m, -16 * m);
      if (v.migliore) nome([AP2[0], AP2[1] + 0.3, AP2[2]], [v.ap === 'AP A' ? 'AP B' : 'AP A', `${meno(v.migliore)} dBm`], -0.45, 1 - k2, -20 * m, -16 * m);
      nome([PC[0] - 0.27, PC[1] + 0.33, PC[2]], ['questo PC'], colpo > 0.1 ? 1 : 0.3, 1, 0, -7 * m);
      nome([SENS[0], SENS[1], SENS[2]], ['sensore', ...(sensore ? [`rumore ${meno(v.rumore)}`] : [])], -0.6, sens, 26 * m, 8 * m);
      vic.forEach((w, i) => nome(POSTI[i], [w.nome, `${meno(w.dbm)} dBm`], 0.62, (i === turno ? 1 : 0.6) * L.vicini, 14 * m, 4));
      return { PC: F.dove(...PC), AP: F.dove(...A), SENS: F.dove(...SENS) };
    },
  };
}

// I canali --------------------------------------------------------------------------------------------------------------
const C5 = [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144, 149, 153, 157, 161, 165];
const buco = (i) => i + (i > 7 ? 1 : 0) + (i > 19 ? 1 : 0);
/** Dove sta un canale, da 0 a 1, e quanto è largo. */
export const posto = (banda, canale, largo) => {
  if (banda === '2,4') return [(canale + 1) / 16, 2.05 / 16];
  const i = C5.indexOf(canale), q = largo / 20, da = Math.floor(i / q) * q;
  return [(buco(da) + q / 2 + 0.5) / 28, (q / 2 - 0.12) / 28];
};
export function disegnaCanali(F, storia, v, passo) {
  const { n } = F, RIGHE = 46, N = 190, X = (k) => mix(-1.62, 1.62, k);
  F.nuovo();
  F.cam({ guarda: [0, 0.18, -0.35], largo: F.lato ? 4.2 : 4.35, alto: 3, giro: 4 * Math.sin(F.t * 0.2), alza: 31, fuoco: 1.25, nitido: 2.7, apertura: 3, dy: F.lato ? 0.2 : 0.1 });
  const righe = storia.slice(-RIGHE).reverse(), alto = (dbm) => cl((dbm + 96) / 56) ** 1.2;
  const riga = (r, j) => {
    const mia = new Float32Array(N), altre = new Float32Array(N);
    const metti = (dove, canale, largo, dbm, seme) => {
      const [c, w] = posto(r.banda, canale, largo), h = alto(dbm);
      for (let i = 0; i < N; i++) {
        const x = i / (N - 1);
        dove[i] = Math.max(dove[i], h / (1 + Math.exp((Math.abs(x - c) - w) * 230)) * (0.86 + 0.2 * hash(i * 1.3 + seme + r.n * 0.7)));
      }
    };
    r.vicini.forEach((q, i) => metti(altre, q.canale, q.largo, q.dbm, i * 31));
    if (r.collegato) metti(mia, r.canale, r.largo, r.rssi, 7);
    return [mia, altre];
  };
  righe.forEach((r, j) => {
    const [mia, altre] = (r.riga ??= riga(r, j)), z = 0.95 - (j + passo) * 0.066, via = (1 - j / RIGHE) ** 1.1;
    for (let i = 0; i < N; i++) {
      const a = altre[i], b = mia[i], y = Math.max(a, b) * 0.95, s = Math.min(a, b);
      n.p(X(i / (N - 1)), y, z, (0.1 + 1.25 * y + 0.9 * s) * via * (j ? 0.8 : 1.9), s > 0.28 ? 0.92 : b > a ? -0.6 : a > 0.05 ? 0.62 : 0.2, 1.15);
    }
    if (!j) for (let i = 0; i < N; i += 2) for (let q = 0; q < 10; q++) {
      const a = altre[i], b = mia[i], y = Math.max(a, b) * 0.95;
      if (y > 0.04) n.p(X(i / (N - 1)), y * ((q / 10 + hash(i) * 0.1 + F.t * 0.05) % 1), z, 0.34, Math.min(a, b) > 0.28 ? 0.92 : b > a ? -0.6 : 0.62, 1);
    }
  });
  F.mostra({ alone: 0.6 });
  const corpo = F.w > 640 ? 15 : 13, scritte = v.banda === '2,4' ? Array.from({ length: 13 }, (_, i) => i + 1) : F.w > 560 ? [36, 44, 52, 60, 100, 108, 116, 124, 132, 140, 149, 157, 165] : [36, 52, 100, 116, 132, 149, 165];
  for (const c of scritte) {
    const s = F.dove(X(posto(v.banda, c, 20)[0]), -0.05, 1.02), mio = c === v.canale;
    F.t_(String(c), s[0], s[1] + 14, mio ? corpo + 4 : corpo, { a: 'center', f: SCRITTE, c: tinta(mio ? -0.6 : 0.3, mio ? 1 : 0.7), w: mio ? 700 : 400 });
  }
  // I nomi in cima alle onde, dal più forte, senza accavallarsi.
  const presi = [];
  for (const q of [{ nome: 'la tua rete', canale: v.canale, largo: v.largo, dbm: v.rssi, mia: 1 }, ...[...v.vicini].sort((a, b) => b.dbm - a.dbm)]) {
    if (q.mia && !v.collegato) continue;
    const s = F.dove(X(posto(v.banda, q.canale, q.largo)[0]), alto(q.dbm) * 0.95 + 0.1, 0.95), w = F.largo(q.nome, corpo, { f: SCRITTE, w: 600 }), x = cl(s[0] - w / 2, 12, F.w - w - 12);
    let y = s[1];
    while (presi.some(([a, b, l]) => Math.abs(b - y) < corpo + 5 && x < a + l + 8 && a < x + w + 8)) y -= corpo + 6;
    if (y < 20) continue;
    presi.push([x, y, w]);
    F.c.save();
    F.c.shadowColor = '#020a18';
    F.c.shadowBlur = 7;
    F.t_(q.nome, x, y, corpo, { f: SCRITTE, w: 600, c: tinta(q.mia ? -0.6 : 0.62, q.mia ? 1 : 0.9) });
    F.c.restore();
  }
}
