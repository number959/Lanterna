import { ELEMENTI } from './modelli';
import { APRE, CHIUSO, INIZI, LARGO, MONTAGGIO, type Copione } from './regia';

// La colonna sonora dell'apertura, sintetizzata al momento con Web Audio come gli altri suoni (sound.ts): nessun file da
// scaricare o da licenziare. Non è un brano che parte e va: ogni suono nasce da quello che si vede in quel momento, così
// resta a tempo anche quando il film rallenta, si ferma o aspetta l'analisi.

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

/** Dove suona: il canale asciutto, quello che va nel riverbero, e un rumore già pronto. */
export interface Sala {
  ctx: BaseAudioContext;
  secco: AudioNode;
  eco: AudioNode;
  rumore: AudioBuffer;
}

/** Una stanza grande e buia: rumore che si spegne, sempre più cupo. */
function coda(ctx: BaseAudioContext, sec: number): AudioBuffer {
  const n = Math.floor(sec * ctx.sampleRate), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let k = 0; k < 2; k++) {
    const d = b.getChannelData(k);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const q = i / n;
      y += (Math.random() * 2 - 1 - y) * (0.72 - 0.64 * Math.sqrt(q));
      d[i] = y * (1 - q) ** 2.4 * Math.min(1, i / 240);
    }
  }
  return b;
}

export function sala(ctx: BaseAudioContext, uscita: AudioNode): Sala {
  const lim = ctx.createDynamicsCompressor(), secco = ctx.createGain(), eco = ctx.createGain(), riverbero = ctx.createConvolver();
  lim.threshold.value = -12;
  lim.knee.value = 8;
  lim.ratio.value = 12;
  lim.attack.value = 0.003;
  lim.release.value = 0.2;
  riverbero.buffer = coda(ctx, 3.6);
  secco.connect(lim);
  eco.connect(riverbero).connect(lim);
  lim.connect(uscita);
  const rumore = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate), d = rumore.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return { ctx, secco, eco, rumore };
}

const adesso = (s: Sala) => s.ctx.currentTime + 0.01;

function manda(s: Sala, da: AudioNode, lato: [number, number], eco: number, t: number, fine: number) {
  const p = s.ctx.createStereoPanner(), g = s.ctx.createGain();
  p.pan.setValueAtTime(lato[0], t);
  p.pan.linearRampToValueAtTime(lato[1], fine);
  g.gain.value = eco;
  da.connect(p);
  p.connect(s.secco);
  p.connect(g).connect(s.eco);
}

/** Nota: frequenza (o da… a…), attacco, tenuta, coda in secondi, volume, lato da -1 a 1, quanta stanza. */
export function nota(s: Sala, o: { f: number | [number, number]; t: number; su?: number; tieni?: number; giu: number; v: number; tipo?: OscillatorType; lato?: number; eco?: number; taglio?: number }) {
  const { ctx } = s, su = o.su ?? 0.006, cala = o.t + su + (o.tieni ?? 0), fine = cala + o.giu;
  const osc = ctx.createOscillator(), g = ctx.createGain(), [f0, f1] = typeof o.f === 'number' ? [o.f, o.f] : o.f;
  osc.type = o.tipo ?? 'sine';
  osc.frequency.setValueAtTime(f0, o.t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, o.tieni ? cala : fine);
  g.gain.setValueAtTime(0, o.t);
  g.gain.linearRampToValueAtTime(o.v, o.t + su);
  g.gain.setTargetAtTime(0, cala, o.giu / 7);
  let u: AudioNode = osc;
  if (o.taglio) {
    const q = ctx.createBiquadFilter();
    q.type = 'lowpass';
    q.frequency.value = o.taglio;
    u = osc.connect(q);
  }
  u.connect(g);
  manda(s, g, [o.lato ?? 0, o.lato ?? 0], o.eco ?? 0.3, o.t, fine);
  osc.start(o.t);
  osc.stop(fine);
}

/** Campana di vetro: le parziali alte si spengono prima. */
export function campana(s: Sala, f: number, t: number, v: number, giu: number, lato = 0, eco = 0.5) {
  for (const [r, a, d] of [[1, 1, 1], [2, 0.42, 0.62], [3.003, 0.2, 0.42], [4.21, 0.11, 0.26], [6.8, 0.045, 0.14]]) nota(s, { f: f * r, t, giu: giu * d, v: v * a, lato, eco });
}

/** Soffio di rumore che scorre da una frequenza all'altra; `picco` = a che punto è più forte. */
export function soffio(s: Sala, o: { t: number; dura: number; da: number; a: number; v: number; q?: number; picco?: number; tipo?: BiquadFilterType; lato?: [number, number]; eco?: number }) {
  const { ctx } = s, src = ctx.createBufferSource(), q = ctx.createBiquadFilter(), g = ctx.createGain(), fine = o.t + o.dura, cima = o.t + o.dura * (o.picco ?? 0.5);
  src.buffer = s.rumore;
  src.loop = true;
  q.type = o.tipo ?? 'bandpass';
  q.Q.value = o.q ?? 1;
  q.frequency.setValueAtTime(o.da, o.t);
  q.frequency.exponentialRampToValueAtTime(o.a, fine);
  g.gain.setValueAtTime(0, o.t);
  g.gain.linearRampToValueAtTime(o.v, cima);
  g.gain.linearRampToValueAtTime(0, fine);
  src.connect(q).connect(g);
  manda(s, g, o.lato ?? [0, 0], o.eco ?? 0.3, o.t, fine);
  src.start(o.t);
  src.stop(fine + 0.02);
}

/** Una nota per elemento, nell'ordine di ELEMENTI: una pila di quinte su Re. Insieme fanno l'accordo finale. */
export const NOTE = [146.83, 220, 164.81, 246.94, 369.99, 293.66, 440, 554.37, 659.26];

/** Costellazione: ogni elemento della rete accende la sua nota; all'unione tornano tutte insieme e la stella ha quattro punte. */
export function costellazione(s: Sala): (b: Battuta) => void {
  const { ctx } = s;
  let fondo: { filtro: BiquadFilterNode; g: GainNode; ferma: (t: number) => void } | null = null;
  // Il fondo dura finché dura l'analisi: non ha una fine scritta.
  const accendi = (t: number) => {
    if (fondo) return fondo;
    const g = ctx.createGain(), filtro = ctx.createBiquadFilter(), onda = ctx.createOscillator(), quanto = ctx.createGain(), accese = [onda];
    filtro.type = 'lowpass';
    filtro.Q.value = 1.2;
    filtro.frequency.setValueAtTime(90, t);
    filtro.frequency.linearRampToValueAtTime(300, t + 2.2);
    onda.frequency.value = 0.13;
    quanto.gain.value = 70;
    onda.connect(quanto).connect(filtro.frequency);
    for (const [f, v, tipo] of [[73.42, 0.3, 'sawtooth'], [73.71, 0.13, 'sawtooth'], [110.1, 0.2, 'sawtooth'], [146.6, 0.14, 'triangle']] as const) {
      const o = ctx.createOscillator(), a = ctx.createGain();
      o.type = tipo;
      o.frequency.value = f;
      a.gain.value = v;
      o.connect(a).connect(filtro);
      accese.push(o);
    }
    filtro.connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.2, t + 1.8);
    manda(s, g, [0, 0], 0.35, t, t + 1);
    accese.forEach((o) => o.start(t));
    return (fondo = { filtro, g, ferma: (fine) => accese.forEach((o) => o.stop(fine)) });
  };
  const spegni = (t: number, k: number, dopo: number) => {
    fondo?.g.gain.setTargetAtTime(0, t, k);
    fondo?.ferma(t + dopo);
    fondo = null;
  };
  const lato = (n: number) => ELEMENTI[n].posto[0] * 0.6;

  // Il gesto di ogni elemento, oltre alla sua nota.
  const gesti: ((t: number, d: number, l: number) => void)[] = [
    (t) => soffio(s, { t, dura: 1.1, da: 160, a: 420, v: 0.07, q: 0.7, tipo: 'lowpass', eco: 0.2 }), // la ventola che parte
    (t, d, l) => [0, 1, 2, 3, 5, 6, 7, 9].forEach((k, i) => nota(s, { f: [1760, 2637, 1975.5, 3520][i % 4], t: t + 0.05 + (k * d) / 11, giu: 0.07, v: 0.035, lato: l + (i % 2 ? 0.35 : -0.35), eco: 0.5 })), // i pacchetti
    (t, _, l) => nota(s, { f: [96, 52], t, giu: 0.5, v: 0.4, lato: l * 0.5, eco: 0.35 }), // il muro
    (t, _, l) => [1, 2, 3].forEach((k) => campana(s, 246.94 * 2, t + k * 0.14, 0.05 / k, 0.8, k % 2 ? -l : l, 0.7)), // rimbalza
    (t, _, l) => [0, 1, 2].forEach((k) => nota(s, { f: [370, 740], t: t + k * 0.17, su: 0.06, giu: 0.3, v: 0.05, lato: l, eco: 0.7 })), // le onde che escono
    (t) => [587.33, 739.99, 880].forEach((f, k) => campana(s, f, t + k * 0.15, 0.075, 0.9, (k - 1) * 0.6, 0.6)), // tre dispositivi rispondono
    (t, d, l) => nota(s, { f: 443.5, t, su: 0.05, tieni: d * 0.5, giu: 1.2, v: 0.07, tipo: 'triangle', lato: l, eco: 0.8 }), // il battimento del traliccio
    (t, _, l) => [1108.7, 1318.5, 1760, 2217.5].forEach((f, k) => campana(s, f, t + 0.06 + k * 0.055, 0.04, 0.5, l + k * 0.25, 0.6)), // il nome diventa numero
    (t) => [329.63, 493.88, 739.99, 987.77].forEach((f, k) => nota(s, { f, t: t + k * 0.05, su: 0.5, tieni: 0.3, giu: 1.8, v: 0.05, tipo: 'triangle', lato: k * 0.5 - 0.75, eco: 0.9 })), // il mondo fuori
  ];

  return (b) => {
    const t = adesso(s);
    if (b.che === 'tace') return spegni(t, 0.08, 0.6);
    const f = b.che === 'chiusa' ? fondo : accendi(t);
    if (b.che === 'apre') {
      soffio(s, { t, dura: 1.35, da: 170, a: 2600, v: 0.15, q: 0.8, picco: 0.7, lato: [-0.7, 0.7], eco: 0.5 });
      nota(s, { f: [55, 36.7], t, su: 0.9, giu: 1.4, v: 0.3, eco: 0.1 });
    } else if (b.che === 'ripresa') {
      const d = MONTAGGIO[b.n].dura, l = lato(b.n);
      soffio(s, { t, dura: d * 0.85, da: 700, a: 6800, v: 0.045, q: 3, lato: [-0.5, 0.5], eco: 0.4 }); // la lama
      campana(s, NOTE[b.n], t, 0.2, 2.6, l, 0.55);
      gesti[b.n](t, d, l);
    } else if (b.che === 'largo') {
      f!.filtro.frequency.setTargetAtTime(620, t, 0.9);
      soffio(s, { t, dura: 2.4, da: 500, a: 1800, v: 0.05, q: 0.6, picco: 0.4, lato: [0.5, -0.5], eco: 0.8 });
    } else if (b.che === 'misurato') {
      campana(s, NOTE[b.n] * 2, t + b.n * 0.03, 0.13, 2.2, lato(b.n), 0.8);
    } else if (b.che === 'unione') {
      f!.filtro.frequency.cancelScheduledValues(t);
      f!.filtro.frequency.setTargetAtTime(2100, t, 1.1);
      f!.g.gain.setTargetAtTime(0.3, t, 0.8);
      soffio(s, { t, dura: CHIUSO, da: 260, a: 8200, v: 0.15, q: 1.1, picco: 0.96, lato: [-0.3, 0.3], eco: 0.35 });
      nota(s, { f: [146.83, 293.66], t, su: CHIUSO * 0.9, tieni: CHIUSO * 0.08, giu: 0.12, v: 0.06, tipo: 'sawtooth', taglio: 1400, eco: 0.3 });
      // Le note partono rade e arrivano una sull'altra, come gli elementi che volano nella stella.
      const ordine = NOTE.map((q, n) => ({ q, n })).sort((x, y) => x.q - y.q);
      [...ordine, ...ordine].forEach(({ q, n }, i) => campana(s, i < 9 ? q : q * 2, t + (CHIUSO - 0.1) * (1 - (1 - i / 18) ** 1.7), 0.05 + i * 0.006, 0.9, lato(n), 0.5));
    } else {
      nota(s, { f: [82, 36.7], t, giu: 2.4, v: 0.62, eco: 0.12 });
      soffio(s, { t, dura: 0.45, da: 1500, a: 90, v: 0.3, picco: 0.02, tipo: 'lowpass', eco: 0.3 });
      NOTE.forEach((q, n) => campana(s, q, t + n * 0.012, 0.115, 4.4, lato(n), 0.75));
      // Il segno di STARNET: quattro note, le quattro punte della stella.
      [440, 587.33, 659.26, 880].forEach((q, i) => campana(s, q, t + 0.18 + i * 0.13, 0.17, 2.2, [0, 0.5, 0, -0.5][i], 0.6));
      spegni(t, 0.5, 4);
    }
  };
}
