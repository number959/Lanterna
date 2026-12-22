import { expect } from 'vitest';

// Contesto audio finto: tiene il conto delle sorgenti accese e spente.
export class Parametro {
  value = 0;
  tempi: number[] = [];
  private segna(v: number, t: number) {
    expect(Number.isFinite(v) && Number.isFinite(t)).toBe(true);
    this.tempi.push(t);
    return this;
  }
  setValueAtTime = (v: number, t: number) => this.segna(v, t);
  linearRampToValueAtTime = (v: number, t: number) => this.segna(v, t);
  exponentialRampToValueAtTime = (v: number, t: number) => {
    expect(v).toBeGreaterThan(0); // a zero la rampa esponenziale è un errore
    return this.segna(v, t);
  };
  verso?: number;
  setTargetAtTime = (v: number, t: number, k: number) => {
    expect(k).toBeGreaterThan(0);
    this.verso = v;
    return this.segna(v, t);
  };
  cancelScheduledValues = () => this;
  cancelAndHoldAtTime = () => this;
}
export function finto() {
  const sorgenti: { da?: number; a?: number }[] = [], guadagni: { gain: Parametro; staccato?: boolean }[] = [];
  const nodo = (o: object = {}) => ({
    gain: new Parametro(), frequency: new Parametro(), detune: new Parametro(), Q: new Parametro(), pan: new Parametro(), threshold: new Parametro(), ratio: new Parametro(),
    knee: new Parametro(), attack: new Parametro(), release: new Parametro(), delayTime: new Parametro(), type: '', buffer: null, loop: false, connect: (n: unknown) => n, disconnect: () => undefined, ...o,
  });
  const sorgente = () => {
    const s: { da?: number; a?: number } = {};
    sorgenti.push(s);
    return nodo({ start: (t: number) => (s.da = t), stop: (t: number) => (s.a = t), setPeriodicWave: () => undefined });
  };
  const ctx = {
    state: 'running', currentTime: 100, sampleRate: 8000, destination: nodo(), resume: () => Promise.resolve(),
    createGain: () => {
      const g = nodo() as ReturnType<typeof nodo> & { staccato?: boolean };
      g.disconnect = () => void (g.staccato = true);
      guadagni.push(g);
      return g;
    }, createBiquadFilter: nodo, createStereoPanner: nodo, createDynamicsCompressor: nodo, createConvolver: nodo, createDelay: nodo,
    createOscillator: sorgente, createBufferSource: sorgente, createPeriodicWave: () => ({}),
    createBuffer: (_: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
  };
  return { ctx: ctx as unknown as BaseAudioContext & { currentTime: number; state: string; resume: () => Promise<void> }, sorgenti, guadagni };
}
