import type { INDICE } from './audio/indice';

// I suoni dell'interfaccia: quali pezzi suona ogni segnale. Vengono da «Artemis», la musica dell'apertura: le sue sei note, la sua
// eco, i suoi accordi (scripts/musica/genera.py). Le quattro stelle di ogni pagina sono La, Re, Fa diesis e La, il suo accordo:
// quella che sta male è stonata, così il guasto si sente.

export const CUE = ['tap', 'open', 'success', 'complete', 'warn', 'error', 'alert', 'stella', 'chiudi', 'gira', 'casa', 'raggio', 'tocco', 'guarita', 'tacca', 'scatto', 'risposta', 'misura'] as const;
export type Cue = (typeof CUE)[number];

export interface Come {
  /** Quale stella, da 0 a 3; per «misura», quale elemento della rete. */
  i?: number;
  /** Quanto sta male: 0 = bene, 1 = problema. */
  male?: number;
  /** Da che parte gira il cielo, o se un interruttore si accende (1) o si spegne (-1). */
  verso?: number;
  /** Il tempo di una risposta in millisecondi; senza, la risposta non è arrivata. */
  ms?: number;
}

/** Un pezzo di suoni.ogg: quanto forte e a che velocità (2 = un'ottava sopra). */
export interface Nota {
  pezzo: keyof typeof INDICE;
  v?: number;
  passo?: number;
}

export const SEGNO = [440, 587.33, 739.99, 880];
/** Una nota per elemento della rete (apertura/modelli.ts): le quattro punte della stella sono il segno di STARNET. */
export const NOTE = [293.66, 369.99, 1108.73, 554.37, 830.61, 587.33, 440, 739.99, 880];
/** «risposta» e «misura» sono registrate in Re: le altre note si fanno cambiando velocità. */
const RE = 587.33;
/** Le note su cui cadono le risposte del Monitor: più pronta la risposta, più acuta la nota. */
const SCALA = [220, 293.66, 369.99, 440, 554.37, 587.33, 739.99, 830.61, 880, 1174.66];
export const notaRisposta = (ms: number) => {
  const f = 1240 / (1 + ms / 22);
  return SCALA.reduce((a, b) => (Math.abs(Math.log(b / f)) < Math.abs(Math.log(a / f)) ? b : a));
};
const centesimi = (n: number) => 2 ** (n / 1200);

export function note(cue: Cue, { i = 0, male = 0, verso = 1, ms }: Come = {}): Nota[] {
  const k = (i % 4) as 0 | 1 | 2 | 3;
  switch (cue) {
    case 'stella':
    case 'tocco': {
      const pezzo = `${cue}${k}` as const;
      if (!male) return [{ pezzo }];
      // La stessa nota due volte, che non vanno d'accordo, e sotto qualcosa che non gira.
      return [{ pezzo, v: 0.8, passo: centesimi(-34 * male) }, { pezzo, v: 0.6, passo: centesimi(24 * male) }, { pezzo: 'guasto', v: 0.4 + 0.6 * male }];
    }
    case 'guarita':
      return [{ pezzo: `guarita${k}` }];
    case 'gira':
      return [{ pezzo: verso > 0 ? 'gira' : 'rigira' }];
    case 'scatto':
      return [{ pezzo: 'scatto', passo: verso > 0 ? 1 : 0.84 }];
    case 'misura':
      return [{ pezzo: 'misura', passo: NOTE[i] / RE }];
    case 'risposta':
      return [ms === undefined ? { pezzo: 'manca' } : { pezzo: 'risposta', passo: notaRisposta(ms) / RE }];
    default:
      return [{ pezzo: cue }];
  }
}
