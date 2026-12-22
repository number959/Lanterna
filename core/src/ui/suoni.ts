import { adesso, archi, campana, centesimi, feltro, nota, organo, orologio, soffio, type Sala } from './strumenti';

// I suoni dell'interfaccia, con gli stessi strumenti e nella stessa tonalità della musica dell'apertura. Le quattro stelle di
// ogni pagina sono le quattro note di STARNET (La, Re, Mi, La): quella che sta male è stonata, così il guasto si sente.

export type Cue = 'tap' | 'open' | 'success' | 'complete' | 'warn' | 'error' | 'alert' | 'stella' | 'chiudi' | 'gira' | 'casa' | 'raggio' | 'tocco' | 'guarita' | 'tacca' | 'scatto' | 'risposta';

export interface Come {
  /** Quale stella, da 0 a 3. */
  i?: number;
  /** Quanto sta male: 0 = bene, 1 = problema. */
  male?: number;
  /** Da che parte gira il cielo, o se un interruttore si accende (1) o si spegne (-1). */
  verso?: number;
  /** Il tempo di una risposta in millisecondi; senza, la risposta non è arrivata. */
  ms?: number;
}

export const SEGNO = [440, 587.33, 659.26, 880];
const LATO = [0, 0.4, 0, -0.4];
/** Le note su cui cadono le risposte del Monitor: più pronta la risposta, più acuta la nota. */
const SCALA = [220, 246.94, 293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.26, 739.99, 880, 987.77, 1174.66];
export const notaRisposta = (ms: number) => {
  const f = 1240 / (1 + ms / 22);
  return SCALA.reduce((a, b) => (Math.abs(Math.log(b / f)) < Math.abs(Math.log(a / f)) ? b : a));
};

/** Una stella: la sua nota al pianoforte. Se sta male c'è una seconda corda che non va d'accordo, e sotto qualcosa ribolle. */
function voce(s: Sala, t: number, i: number, male: number, v: number) {
  const f = SEGNO[i], l = LATO[i];
  feltro(s, f, t, v, l, 0.7);
  if (!male) return campana(s, f * 2, t, v * 0.1, 1.8, l, 0.9);
  feltro(s, f * centesimi(-30 - 25 * male), t + 0.01, v * 0.85, l, 0.7);
  [73.42, 77.78].forEach((q) => nota(s, { f: q * 2, t, su: 0.12, tieni: 0.12, giu: 0.7, v: v * 0.2 * male, tipo: 'ancia', taglio: 640, lato: l, eco: 0.5 }));
}

let toc = false;

export const SUONI: Record<Cue, (s: Sala, o: Come) => void> = {
  // Un tocco qualsiasi: il tic dell'orologio.
  tap: (s) => orologio(s, adesso(s), 0.9),
  tacca: (s, { i = 0 }) => orologio(s, adesso(s), 0.55, (toc = !toc), i / 2),
  // Un interruttore: scatta un relè, come nelle cabine vere.
  scatto(s, { verso = 1 }) {
    const t = adesso(s);
    [0, 0.016].forEach((q, k) => soffio(s, { t: t + q, dura: 0.012, da: 2600, a: 1700, v: 0.5 - 0.2 * k, picco: 0.1, q: 1.4, eco: 0.12 }));
    nota(s, { f: verso > 0 ? 1174.66 : 880, t: t + 0.03, su: 0.004, tieni: 0.03, giu: 0.05, v: 0.05, eco: 0.4 });
  },
  open(s) {
    const t = adesso(s);
    [587.33, 880].forEach((f, k) => feltro(s, f, t + k * 0.09, 0.08, k * 0.3));
  },
  success(s) {
    const t = adesso(s);
    [587.33, 880].forEach((f, k) => (feltro(s, f, t + k * 0.1, 0.1, k * 0.3), campana(s, f * 2, t + k * 0.1, 0.014, 1.4, k * 0.3, 0.8)));
  },
  // Il segno di STARNET: l'analisi è finita.
  complete(s) {
    const t = adesso(s);
    SEGNO.forEach((f, k) => (feltro(s, f, t + k * 0.155, 0.12, LATO[k]), campana(s, f * 2, t + k * 0.155, 0.014, 1.8, LATO[k], 0.9)));
    [146.83, 220, 293.66].forEach((f, k) => organo(s, { f, t: t + 0.1, su: 0.3, tieni: 0.7, giu: 1.2, v: 0.03, forza: 0.2, lato: (k - 1) * 0.5 }));
  },
  warn(s) {
    const t = adesso(s);
    [587.33, 554.37].forEach((f, k) => feltro(s, f, t + k * 0.17, 0.13, 0));
    nota(s, { f: 146.83, t: t + 0.17, su: 0.03, tieni: 0.1, giu: 0.5, v: 0.04, tipo: 'ancia', taglio: 700, eco: 0.5 });
  },
  error(s) {
    const t = adesso(s);
    [440, 277.18].forEach((f, k) => feltro(s, f, t + k * 0.15, 0.13, 0));
    [138.59, 146.83].forEach((f) => nota(s, { f, t: t + 0.15, su: 0.03, tieni: 0.2, giu: 0.6, v: 0.045, tipo: 'ancia', taglio: 800, eco: 0.5 }));
  },
  // La connessione è caduta: si deve sentire dall'altra stanza.
  alert(s) {
    const t = adesso(s);
    [0, 1, 2, 3].forEach((k) => nota(s, { f: k % 2 ? 659.26 : 880, t: t + k * 0.18, su: 0.008, tieni: 0.09, giu: 0.09, v: 0.24, tipo: 'ancia', taglio: 3400, eco: 0.25 }));
  },
  // Si vola dentro una stella: l'aria che sale, la spinta, e la sua nota.
  stella(s, { i = 0, male = 0 }) {
    const t = adesso(s);
    voce(s, t, i, male, 0.13);
    soffio(s, { t, dura: 0.75, da: 220, a: 2100, v: 0.09, q: 0.8, picco: 0.6, lato: [LATO[i], 0], eco: 0.6 });
    nota(s, { f: [49, 73.42], t, su: 0.3, tieni: 0.1, giu: 0.6, v: 0.07, eco: 0.2 });
    organo(s, { f: SEGNO[i] / 2, t: t + 0.1, su: 0.25, tieni: 0.3, giu: 1, v: 0.028, lato: 0 });
  },
  chiudi(s) {
    const t = adesso(s);
    soffio(s, { t, dura: 0.5, da: 1500, a: 200, v: 0.08, q: 0.8, picco: 0.3, eco: 0.6 });
    feltro(s, 293.66, t, 0.11, 0);
  },
  // Il cielo gira attorno alla Polare: il vento passa da una parte all'altra e una quinta aperta si gonfia e se ne va.
  gira(s, { verso = 1 }) {
    const t = adesso(s);
    soffio(s, { t, dura: 0.62, da: 240, a: 1300, v: 0.11, q: 0.7, picco: 0.95, lato: [-0.8 * verso, 0], eco: 0.6 });
    soffio(s, { t: t + 0.58, dura: 0.6, da: 1300, a: 260, v: 0.11, q: 0.7, picco: 0.05, lato: [0, 0.8 * verso], eco: 0.6 });
    archi(s, { f: [146.83, 220, 329.63], t, su: 0.55, tieni: 0.05, giu: 1, v: 0.055, taglio: 900 });
    organo(s, { f: verso > 0 ? 440 : 329.63, t: t + 0.2, su: 0.3, tieni: 0.2, giu: 0.9, v: 0.05 });
    orologio(s, t + 1.06, 0.6, verso < 0);
  },
  casa(s) {
    const t = adesso(s);
    soffio(s, { t, dura: 0.9, da: 1100, a: 220, v: 0.08, q: 0.7, picco: 0.35, eco: 0.7 });
    archi(s, { f: [146.83, 220, 293.66], t, su: 0.4, tieni: 0.1, giu: 1.2, v: 0.055, taglio: 900 });
    [293.66, 440].forEach((f, k) => feltro(s, f, t + 0.02 + k * 0.17, 0.09, 0));
  },
  // Il raggio della Polare che riscrive la pagina: ogni stella suona quando la tocca (vedi `tocco`).
  raggio(s) {
    const t = adesso(s);
    soffio(s, { t, dura: 1.25, da: 500, a: 3200, v: 0.13, q: 1.2, picco: 0.5, lato: [-0.9, 0.9], eco: 0.6 });
    nota(s, { f: [36.71, 73.42], t, su: 0.7, tieni: 0.3, giu: 0.7, v: 0.09, eco: 0.2 });
    [0, 0.31, 0.62, 0.93].forEach((q, k) => orologio(s, t + q, 0.6, k % 2 === 1));
  },
  tocco: (s, { i = 0, male = 0 }) => voce(s, adesso(s), i, male, 0.1),
  // Una stella guarisce: la corda torna intonata, e sopra si accendono le scintille.
  guarita(s, { i = 0 }) {
    const t = adesso(s), f = SEGNO[i], l = LATO[i];
    nota(s, { f: [f * centesimi(-55), f], t, su: 0.05, tieni: 0.32, giu: 1.4, v: 0.05, tipo: 'flauto', lato: l, eco: 0.8 });
    feltro(s, f, t + 0.3, 0.12, l);
    [1.5, 2, 3, 4].forEach((n, k) => campana(s, f * n, t + 0.34 + k * 0.075, 0.03 / (1 + k * 0.4), 1.6, l + (k % 2 ? 0.4 : -0.4), 0.9));
    organo(s, { f: 146.83, t: t + 0.3, su: 0.15, tieni: 0.4, giu: 1, v: 0.035, forza: 0.2 });
  },
  // Il filo che canta: ogni risposta è una canna, quella che manca è un buco nel suono.
  risposta(s, { ms }) {
    const t = adesso(s);
    if (ms === undefined) {
      [69.3, 73.42].forEach((f) => nota(s, { f: f * 2, t, su: 0.05, tieni: 0.3, giu: 0.6, v: 0.06, tipo: 'ancia', taglio: 700, eco: 0.5 }));
      return soffio(s, { t, dura: 0.7, da: 700, a: 160, v: 0.05, q: 0.8, picco: 0.1, eco: 0.5 });
    }
    organo(s, { f: notaRisposta(ms), t, tieni: 0.12, giu: 0.4, v: 0.075, eco: 0.5 });
  },
};
