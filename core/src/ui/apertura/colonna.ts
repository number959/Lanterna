import { adesso, archi, campana, feltro, nota, organo, orologio, soffio, type Sala } from '../strumenti';
import { ELEMENTI } from './modelli';
import { APRE, BATTITO, CHIUSO, GIRO, INIZI, LARGO, PASSO, quandoPasso, type Copione } from './regia';

// La colonna sonora dell'apertura: «Stella polare». Un organo in una cattedrale vuota, un orologio, gli archi in fondo: lo
// stile è quello di Interstellar e Starfield, la musica è scritta da capo per questo film e non riprende nessun loro tema.
// Non è un brano che parte e va: ogni suono nasce da quello che si vede in quel momento, così resta a tempo anche quando il
// film rallenta, si ferma o aspetta l'analisi.

/** tace = il film si interrompe: non resta niente di acceso. */
export type Battuta = { che: 'apre' | 'largo' | 'unione' | 'chiusa' | 'tace' } | { che: 'ripresa' | 'misurato'; n: number };

/** Che cosa succede nel film dopo `da` e fino ad `a` compreso. */
export function battute(c: Copione, da: number, a: number): Battuta[] {
  const v: [number, Battuta][] = [
    [APRE, { che: 'apre' }],
    ...INIZI.map((t, n): [number, Battuta] => [t, { che: 'ripresa', n }]),
    [LARGO, { che: 'largo' }],
    // Le misure finite durante il montaggio si vedono già accese quando il campo si allarga: non suonano.
    ...(c.misurati ?? []).map((t, n): [number, Battuta] => [t, { che: 'misurato', n }]).filter(([t]) => t > LARGO),
    [c.unione, { che: 'unione' }],
    [c.unione + CHIUSO, { che: 'chiusa' }],
  ];
  return v.filter(([t]) => t > da && t <= a).sort((x, y) => x[0] - y[0]).map(([, b]) => b);
}

/** Una nota per elemento, nell'ordine di ELEMENTI. Le quattro punte della stella sono il segno di STARNET: La, Re, Mi, La. */
export const NOTE = [293.66, 493.88, 739.99, 369.99, 554.37, 587.33, 440, 659.26, 880];

const RE = 73.42, SOL = 49, FA = 46.25, SI = 61.74, LA = 55, MI = 41.2;
/** Il montaggio, un battito per riga: basso, accordo e le tre note del battito, solo tra quelle già accese. */
const MONTAGGIO: [number, number[], number[]][] = [
  [RE, [146.83, 220], [0, 0, 0]],
  [RE, [146.83, 220], [0, 0, 0]],
  [SOL, [196, 246.94, 293.66], [1, 0, 1]],
  [FA, [220, 293.66], [2, 0, 1]],
  [SI, [185, 246.94, 293.66], [3, 1, 0]],
  [LA, [220, 277.18, 329.63], [4, 3, 1]],
  [SOL, [196, 246.94, 293.66], [5, 1, 3]],
  [FA, [220, 293.66, 369.99], [6, 5, 2]],
  [MI, [196, 246.94, 329.63], [7, 1, 5]],
  [LA, [220, 293.66, 329.63], [8, 7, 4]],
  [LA, [220, 277.18, 329.63], [8, 7, 6]],
];
/** L'attesa: il giro della stella è sempre lo stesso, sotto cambia solo il basso. Un basso per giro, da capo ogni otto. */
const ATTESA = [RE, RE, SOL, SOL, MI, MI, SI, LA];

export function stellaPolare(s: Sala) {
  const { ctx } = s, lato = (n: number) => ELEMENTI[n].posto[0] * 0.6;
  // Il vento nelle canne: si accende con il film e resta finché dura l'analisi.
  let vento: { g: GainNode; ferma: (t: number) => void } | null = null;
  const accendi = (t: number) => {
    if (vento) return vento;
    const g = ctx.createGain(), q = ctx.createBiquadFilter(), src = ctx.createBufferSource(), o = ctx.createOscillator(), a = ctx.createGain();
    src.buffer = s.rumore;
    src.loop = true;
    q.type = 'bandpass';
    q.frequency.value = 420;
    q.Q.value = 0.5;
    o.frequency.value = 0.11;
    a.gain.value = 160;
    o.connect(a).connect(q.frequency);
    src.connect(q).connect(g);
    g.connect(s.eco);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 1.5);
    src.start(t);
    o.start(t);
    return (vento = { g, ferma: (fine) => (src.stop(fine), o.stop(fine)) });
  };
  const spegni = (t: number, k: number, dopo: number) => {
    vento?.g.gain.setTargetAtTime(0, t, k);
    vento?.ferma(t + dopo);
    vento = null;
  };
  /** Il pedale: la canna da sedici piedi, più una voce che si sente anche dagli altoparlanti piccoli. */
  const pedale = (f: number, t: number, tieni: number, v: number, forza = 0.2) => {
    nota(s, { f, t, su: 0.12, tieni, giu: 0.5, v: v * 0.55, eco: 0.25 });
    organo(s, { f: f * 2, t, tieni, v: v * 0.4, forza, su: 0.09, giu: 0.4, eco: 0.6 });
  };

  return {
    /** Un passo del giro: una nota, e a ogni battito l'orologio. */
    passo(k: number, c: Copione, t: number) {
      const b = Math.floor(k / 3), riga = MONTAGGIO[b];
      if (k % 3 === 0) orologio(s, t, riga ? 0.12 + b * 0.012 : 0.26, b % 2 === 1, 0.2);
      if (riga) {
        const e = riga[2][k % 3], q = b / 10;
        organo(s, { f: NOTE[e], t, tieni: PASSO * 0.72, v: (k % 3 ? 0.044 : 0.07) * (1 + 0.7 * q), forza: 0.15 + 0.5 * q, lato: lato(e), eco: 0.5 });
        return;
      }
      const giro = k - MONTAGGIO.length * 3, e = GIRO[giro % 9], fatto = !c.misurati || c.misurati[e] <= quandoPasso(k), finiti = c.misurati ? c.misurati.filter((x) => x <= quandoPasso(k)).length / 9 : 1;
      // Finché un elemento non è misurato la sua canna suona col solo flauto; poi si aprono i registri.
      organo(s, { f: NOTE[e], t, tieni: PASSO * (fatto ? 0.8 : 0.6), v: (giro % 3 ? 0.05 : 0.068) * (fatto ? 1.1 : 0.7), forza: fatto ? 0.45 + 0.2 * finiti : 0, lato: lato(e) });
      if (giro % 9 === 0) {
        const f = ATTESA[(giro / 9) % 8], d = PASSO * 9;
        pedale(f, t, d * 0.94, 0.07 + 0.05 * finiti, 0.2 + 0.2 * finiti);
        archi(s, { f: [f * 4, f * 6, f * 9], t, su: d * 0.6, tieni: d * 0.35, giu: d * 0.8, v: 0.02 + 0.05 * finiti, taglio: 700 + 700 * finiti });
      }
    },
    batti(b: Battuta) {
      const t = adesso(s);
      if (b.che === 'tace') return spegni(t, 0.08, 0.6);
      if (b.che !== 'chiusa') accendi(t);
      if (b.che === 'apre') {
        // L'aria che entra nello strumento, un attimo prima della prima nota.
        soffio(s, { t, dura: 0.9, da: 240, a: 1500, v: 0.1, q: 0.8, picco: 0.3, lato: [-0.6, 0.6], eco: 0.8 });
        archi(s, { f: [73.42, 110, 146.83], t, su: 1.5, tieni: 1.2, giu: 2.4, v: 0.05, taglio: 600 });
      } else if (b.che === 'ripresa') {
        const primo = b.n ? b.n + 1 : 0, quanti = b.n && b.n < 8 ? 1 : 2, l = lato(b.n);
        for (let i = 0; i < quanti; i++) {
          const [f, accordo] = MONTAGGIO[primo + i], q = (primo + i) / 10, ti = t + i * BATTITO;
          pedale(f, ti, BATTITO * 0.9, 0.045 + 0.085 * q, 0.2 + 0.3 * q);
          accordo.forEach((x, j) => organo(s, { f: x, t: ti + j * 0.008, tieni: BATTITO * 0.86, v: 0.012 + 0.024 * q, forza: 0.1 + 0.45 * q, lato: (j - 1) * 0.4, eco: 0.45 }));
        }
        // Lo stacco: la meccanica del tasto e la lama di luce che passa.
        soffio(s, { t, dura: 0.05, da: 900, a: 500, v: 0.12, picco: 0.05, q: 1.2, lato: [l, l], eco: 0.5 });
        soffio(s, { t, dura: BATTITO * quanti * 0.85, da: 700, a: 5200, v: 0.022, q: 2.5, lato: [-0.5, 0.5], eco: 0.6 });
        if (b.n === 8) archi(s, { f: [110, 164.81, 220, 329.63], t, su: BATTITO * 2, tieni: 0, giu: 1.4, v: 0.1, taglio: 1700 });
      } else if (b.che === 'largo') {
        // Lo spazio: tutto si allontana e resta l'orologio.
        nota(s, { f: [73.42, 36.71], t, su: 0.02, giu: 3.2, v: 0.16, eco: 0.4 });
        soffio(s, { t, dura: 3.4, da: 900, a: 260, v: 0.05, q: 0.5, picco: 0.12, lato: [0.6, -0.6], eco: 0.9 });
      } else if (b.che === 'misurato') {
        // La telemetria: due segnali brevi, poi la canna di quell'elemento si apre.
        const l = lato(b.n), q = t + b.n * 0.04;
        [1760, 2349.3].forEach((f, i) => nota(s, { f, t: q + i * 0.075, su: 0.004, tieni: 0.035, giu: 0.03, v: 0.022, lato: l, eco: 0.35 }));
        campana(s, NOTE[b.n] * 2, q + 0.15, 0.045, 2.4, l, 0.9);
      } else if (b.che === 'unione') {
        const D = CHIUSO - 0.12;
        pedale(LA, t, D, 0.14, 0.55);
        archi(s, { f: [110, 164.81, 220, 293.66, 329.63], t, su: D * 0.92, tieni: 0, giu: 0.16, v: 0.24, taglio: 2600 });
        [220, 293.66, 329.63].forEach((f, i) => organo(s, { f, t, tieni: BATTITO * 3 - 0.05, v: 0.035, forza: 0.6, su: BATTITO * 2.4, lato: (i - 1) * 0.5 }));
        [220, 277.18, 329.63, 440].forEach((f, i) => organo(s, { f, t: t + BATTITO * 3, tieni: BATTITO - 0.14, v: 0.055, forza: 0.8, lato: (i - 1.5) * 0.4, giu: 0.1 }));
        soffio(s, { t, dura: D, da: 200, a: 5200, v: 0.13, q: 0.8, picco: 0.96, lato: [-0.4, 0.4], eco: 0.5 });
        // Il giro della stella tre volte, sempre più in fretta e più in alto: gli elementi che volano al loro posto.
        for (let i = 0; i < 27; i++) {
          const e = GIRO[i % 9], f = NOTE[e] * 2 ** Math.floor(i / 9 / 1.5), q = D * (1 - (1 - i / 27) ** 1.45), poi = D * (1 - (1 - (i + 1) / 27) ** 1.45);
          organo(s, { f, t: t + q, tieni: (poi - q) * 0.75, giu: 0.09, v: 0.035 + i * 0.0022, forza: 0.35 + i * 0.022, lato: lato(e) });
        }
      } else {
        // Tutto l'organo in Re, e la luce che resta.
        nota(s, { f: [80, 36.71], t, giu: 2.8, v: 0.3, eco: 0.2 });
        soffio(s, { t, dura: 0.5, da: 900, a: 80, v: 0.2, picco: 0.02, tipo: 'lowpass', eco: 0.5 });
        pedale(RE, t, 1.9, 0.16, 0.9);
        [146.83, 220, 293.66, 369.99, 440, 587.33].forEach((f, i) => organo(s, { f, t: t + i * 0.006, tieni: 1.75 - i * 0.05, v: 0.088 - i * 0.002, forza: 0.95, lato: (i % 2 ? 1 : -1) * 0.12 * i, giu: 0.5, eco: 0.95 }));
        archi(s, { f: [146.83, 220, 293.66, 440], t, su: 0.5, tieni: 1.4, giu: 3, v: 0.14, taglio: 1900 });
        // Il segno di STARNET: quattro note, le quattro punte della stella. L'ultima resta accesa, come la Polare.
        [440, 587.33, 659.26, 880].forEach((f, i) => {
          const q = t + BATTITO * (1 + i / 2);
          feltro(s, f, q, 0.2, [0, 0.4, 0, -0.4][i], 0.8);
          campana(s, f * 2, q, 0.035, 2.6, [0, 0.5, 0, -0.5][i], 0.9);
          organo(s, { f, t: q, tieni: i < 3 ? BATTITO * 0.45 : 2.2, v: 0.055, forza: 0.1, giu: i < 3 ? 0.3 : 2.2, su: 0.05, eco: 0.95 });
        });
        [6, 7, 8].forEach((i, j) => orologio(s, t + BATTITO * i, 0.05 / (1 + j), i % 2 === 1, 0.2));
        spegni(t, 0.6, 4);
      }
    },
  };
}
