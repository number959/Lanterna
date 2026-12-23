import { vi } from 'vitest';

/** Una manopola: ricorda dove sta andando. */
export class Parametro {
  value = 1;
  verso?: number;
  tempi: number[] = [];
  private segna(v: number, t: number) {
    if (!Number.isFinite(v) || !Number.isFinite(t)) throw new Error(`valore non valido: ${v} a ${t}`);
    this.verso = v;
    this.tempi.push(t);
    return this;
  }
  setValueAtTime = (v: number, t: number) => this.segna(v, t);
  linearRampToValueAtTime = (v: number, t: number) => this.segna(v, t);
  setTargetAtTime = (v: number, t: number, _k: number) => this.segna(v, t);
}

export interface Sorgente {
  /** Il nome del file che suona. */
  nome: string;
  /** Quando parte e quando si ferma, sull'orologio dell'audio; da che secondo del file e per quanto. */
  da?: number;
  a?: number;
  dentro: number;
  dura?: number;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  playbackRate: Parametro;
  buffer: { nome: string; duration: number } | null;
}

/** Quanto durano i file veri, a spanne: qui conta solo che l'inizio abbia una coda oltre il campo largo. */
export const DURATE: Record<string, number> = { inizio: 8.4, attesa: 12.5, finale: 10.9, suoni: 67 };

/** Contesto audio finto: tiene il conto di che cosa suona, da quando e fino a quando. */
export function finto() {
  const sorgenti: Sorgente[] = [], guadagni: { gain: Parametro; staccato?: boolean }[] = [], filtri: { frequency: Parametro }[] = [];
  const nodo = () => ({ gain: new Parametro(), staccato: false, connect: (n: unknown) => n, disconnect() { this.staccato = true; } });
  const ctx = {
    state: 'running', currentTime: 100, sampleRate: 48000, destination: nodo(), resume: () => Promise.resolve(),
    createGain: () => {
      const g = nodo();
      guadagni.push(g);
      return g;
    },
    createBiquadFilter: () => {
      const g = { frequency: new Parametro(), connect: (n: unknown) => n };
      filtri.push(g);
      return g;
    },
    createBufferSource: () => {
      const s = {
        nome: '', dentro: 0, loop: false, loopStart: 0, loopEnd: 0, playbackRate: new Parametro(), buffer: null, connect: (n: unknown) => n,
        start(t: number, dentro = 0, dura?: number) {
          if (t < 0 || dentro < 0) throw new Error('tempo negativo');
          Object.assign(this, { nome: (this.buffer as Sorgente['buffer'])!.nome, da: Math.max(t, ctx.currentTime), dentro, dura });
          sorgenti.push(this as unknown as Sorgente);
        },
        stop(t: number) {
          if ((this as { da?: number }).da === undefined) throw new Error('mai partita');
          Object.assign(this, { a: t });
        },
      };
      return s;
    },
    decodeAudioData: (url: unknown) => {
      const nome = /(\w+)\.ogg/.exec(String(url))![1];
      return Promise.resolve({ nome, duration: DURATE[nome] });
    },
  };
  return { ctx: ctx as unknown as BaseAudioContext & { currentTime: number; state: string; resume: () => Promise<void> }, sorgenti, guadagni, filtri };
}

/** I file arrivano subito; con `rotto` il programma non li trova. */
export const scaricaFinta = (rotto = false) =>
  vi.stubGlobal('fetch', vi.fn((url: string) => (rotto ? Promise.reject(new Error('non trovato')) : Promise.resolve({ arrayBuffer: () => Promise.resolve(url) }))));
/** Lascia finire scaricamento e decodifica. */
export const arrivano = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
