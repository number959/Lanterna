// Gli strumenti di Polaris, sintetizzati al momento con Web Audio: nessun file da scaricare o da licenziare. Organo in una
// cattedrale, archi, pianoforte col feltro, orologio, vetro e vento: li usano la musica dell'apertura e i suoni dell'interfaccia.

/** Quante armoniche ha ogni voce: il flauto quasi nessuna, l'ancia tante. */
const TIMBRI = {
  flauto: [1, 0.09, 0.2, 0.03, 0.07, 0.01, 0.02],
  principale: [1, 0.62, 0.42, 0.26, 0.19, 0.12, 0.09, 0.06, 0.04, 0.03],
  ancia: [0.55, 0.72, 0.9, 0.78, 0.66, 0.54, 0.43, 0.34, 0.26, 0.2, 0.15, 0.11, 0.08, 0.06],
};
export type Timbro = keyof typeof TIMBRI;

/** Dove suona: il canale asciutto, quello che va nel riverbero, un rumore già pronto e le voci dell'organo. */
export interface Sala {
  ctx: BaseAudioContext;
  secco: AudioNode;
  eco: AudioNode;
  rumore: AudioBuffer;
  voci: Record<Timbro, PeriodicWave>;
  /** I posti già occupati nella stanza: le note che vengono dallo stesso punto passano dagli stessi nodi. */
  posti: Map<number, AudioNode>;
}

/** Una cattedrale vuota: qualche riflessione, poi una coda lunga che perde prima gli acuti. */
function coda(ctx: BaseAudioContext, sec: number): AudioBuffer {
  const sr = ctx.sampleRate, n = Math.floor(sec * sr), b = ctx.createBuffer(2, n, sr);
  for (let k = 0; k < 2; k++) {
    const d = b.getChannelData(k);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      y += (Math.random() * 2 - 1 - y) * (0.1 + 0.62 * Math.exp(-t * 1.5));
      d[i] = y * Math.exp(-t * 1.32) * Math.min(1, t / 0.03) * Math.min(1, (sec - t) / 0.4);
    }
    for (let j = 0; j < 9; j++) d[Math.floor((0.011 + 0.0093 * j * (1 + 0.21 * k)) * sr)] += 0.5 * 0.8 ** j * (j % 2 ? -1 : 1);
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
  riverbero.buffer = coda(ctx, 5.4);
  secco.connect(lim);
  eco.connect(riverbero).connect(lim);
  lim.connect(uscita);
  const rumore = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate), d = rumore.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const voce = (a: number[]) => ctx.createPeriodicWave(new Float32Array(a.length + 1), new Float32Array([0, ...a]));
  return { ctx, secco, eco, rumore, posti: new Map(), voci: { flauto: voce(TIMBRI.flauto), principale: voce(TIMBRI.principale), ancia: voce(TIMBRI.ancia) } };
}

/** Un attimo dopo adesso: niente parte nel passato. */
export const adesso = (s: Sala) => s.ctx.currentTime + 0.01;
export const centesimi = (n: number) => 2 ** (n / 1200);

/** Il punto della stanza da cui viene un suono: da che lato e quanto lontano. */
function posto(s: Sala, lato: number, eco: number): AudioNode {
  const chiave = Math.round(lato * 5) * 100 + Math.round(eco * 10);
  let p = s.posti.get(chiave);
  if (!p) s.posti.set(chiave, (p = nuovoPosto(s, Math.round(lato * 5) / 5, Math.round(eco * 10) / 10)));
  return p;
}
function nuovoPosto(s: Sala, lato: number, eco: number): StereoPannerNode {
  const p = s.ctx.createStereoPanner(), g = s.ctx.createGain();
  p.pan.value = lato;
  g.gain.value = eco;
  p.connect(s.secco);
  p.connect(g).connect(s.eco);
  return p;
}

/** Nota: frequenza (o da… a…), attacco, tenuta, coda in secondi, volume, lato da -1 a 1, quanta stanza. */
export function nota(s: Sala, o: { f: number | [number, number]; t: number; su?: number; tieni?: number; giu: number; v: number; tipo?: OscillatorType | Timbro; lato?: number; eco?: number; taglio?: number }) {
  const { ctx } = s, su = o.su ?? 0.006, cala = o.t + su + (o.tieni ?? 0), fine = cala + o.giu, tipo = o.tipo ?? 'sine';
  const osc = ctx.createOscillator(), g = ctx.createGain(), [f0, f1] = typeof o.f === 'number' ? [o.f, o.f] : o.f;
  if (tipo in s.voci) osc.setPeriodicWave(s.voci[tipo as Timbro]);
  else osc.type = tipo as OscillatorType;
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
  u.connect(g).connect(posto(s, o.lato ?? 0, o.eco ?? 0.3));
  osc.start(o.t);
  osc.stop(fine);
}

/** Campana di vetro: le parziali alte si spengono prima. */
export function campana(s: Sala, f: number, t: number, v: number, giu: number, lato = 0, eco = 0.5) {
  for (const [r, a, d] of [[1, 1, 1], [2, 0.42, 0.62], [3.003, 0.2, 0.42], [4.21, 0.11, 0.26], [6.8, 0.045, 0.14]]) nota(s, { f: f * r, t, giu: giu * d, v: v * a, lato, eco });
}

/** Pianoforte col feltro: il martello si sente appena, le corde un filo stonate tra loro. */
export function feltro(s: Sala, f: number, t: number, v: number, lato = 0, eco = 0.6) {
  const giu = 3.4 * (220 / f) ** 0.45;
  for (const [n, a] of [[1, 1], [2, 0.36], [3, 0.13], [4, 0.07], [5, 0.025]]) nota(s, { f: f * n * (1 + 0.0004 * n * n) * centesimi(n % 2 ? 2 : -2), t, su: 0.008, giu: giu / (1 + 0.55 * (n - 1)), v: v * a, lato, eco });
  soffio(s, { t, dura: 0.05, da: 420, a: 180, v: v * 0.5, picco: 0.1, q: 0.7, lato: [lato, lato], eco: 0.2 });
}

/**
 * Un tasto dell'organo. `forza` da 0 a 1 tira i registri: prima solo il flauto, poi il principale, l'ottava, le file acute e in
 * fondo l'ancia. Le canne non sono mai accordate perfettamente tra loro: è quello che fa sembrare grande lo strumento.
 */
export function organo(s: Sala, o: { f: number; t: number; tieni: number; v: number; forza?: number; lato?: number; eco?: number; su?: number; giu?: number }) {
  const { f, t, v, tieni } = o, forza = o.forza ?? 0, lato = o.lato ?? 0, eco = o.eco ?? 0.8, su = o.su ?? Math.min(0.07, 0.018 + 5 / f), giu = o.giu ?? 0.22;
  const FILE: [number, Timbro, number, number, number][] = [[1, 'flauto', 1, 0, 0], [1, 'principale', 0.55, 0.2, 3], [2, 'principale', 0.42, 0.4, -4], [3, 'flauto', 0.2, 0.6, 2], [4, 'principale', 0.24, 0.7, 5], [1, 'ancia', 0.34, 0.85, -2]];
  for (const [n, tipo, a, da, stona] of FILE) if (forza >= da && f * n < 6000) nota(s, { f: f * n * centesimi(stona), t, su: su / Math.sqrt(n), tieni, giu, v: v * a, tipo, lato: lato + (n > 1 ? 0.18 * (n % 2 ? 1 : -1) : 0), eco });
  // Il soffio dell'aria che entra nella canna.
  soffio(s, { t, dura: 0.07, da: f * 5, a: f * 3, v: v * 0.22, picco: 0.2, q: 1.6, lato: [lato, lato], eco: 0.4 });
}

/** Archi: tante corde quasi uguali, che crescono piano e aprono il suono. */
export function archi(s: Sala, o: { f: number[]; t: number; su: number; tieni: number; giu: number; v: number; taglio?: number; eco?: number }) {
  o.f.forEach((f, i) => [-6, 5].forEach((c, j) => nota(s, { f: f * centesimi(c + i), t: o.t, su: o.su, tieni: o.tieni, giu: o.giu, v: o.v / Math.sqrt(o.f.length * 2), tipo: 'sawtooth', taglio: o.taglio ?? 1100, lato: (j ? 0.55 : -0.55) * (0.4 + 0.6 * ((i + 1) / o.f.length)), eco: o.eco ?? 0.6 })));
}

/** L'orologio: un tic e un toc di metallo piccolo in una cassa di legno. */
export function orologio(s: Sala, t: number, v: number, toc = false, lato = 0) {
  const a = toc ? 0.74 : 1;
  soffio(s, { t, dura: 0.035, da: 3300 * a, a: 3000 * a, v, picco: 0.04, q: 11, lato: [lato, lato], eco: 0.22 });
  soffio(s, { t: t + 0.004, dura: 0.02, da: 6100 * a, a: 5600 * a, v: v * 0.5, picco: 0.05, q: 7, lato: [lato, lato], eco: 0.15 });
  nota(s, { f: 410 * a, t, su: 0.002, giu: 0.05, v: v * 0.1, lato, eco: 0.3 });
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
  const [l0, l1] = o.lato ?? [0, 0], eco = o.eco ?? 0.3, p = l0 === l1 ? posto(s, l0, eco) : nuovoPosto(s, l0, eco);
  if (l0 !== l1) {
    const { pan } = p as StereoPannerNode;
    pan.setValueAtTime(l0, o.t);
    pan.linearRampToValueAtTime(l1, fine);
  }
  src.connect(q).connect(g).connect(p);
  src.start(o.t);
  src.stop(fine + 0.02);
}
