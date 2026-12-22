import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { battute, costellazione, NOTE, sala, type Battuta } from '../src/ui/apertura/colonna';
import { ELEMENTI } from '../src/ui/apertura/modelli';
import { CHIUSO, copioneFisso, copioneVero, LARGO, prosegui, type Copione } from '../src/ui/apertura/regia';

// La colonna sonora dell'apertura: qui si prova che segua il film e che non lasci suoni accesi. Come suona si misura nel
// browser (docs/VERIFICHE.md §20).

/** Un film visto a scatti di `passo` secondi. */
function film(c: Copione, passo: number, fine: number): Battuta[] {
  const v: Battuta[] = [];
  for (let t = 0; t < fine; t += passo) v.push(...battute(c, t, t + passo));
  return v;
}
const breve = (b: Battuta) => ('n' in b ? `${b.che} ${b.n}` : b.che);

describe('battute del film', () => {
  const c = copioneFisso(), fine = c.unione + CHIUSO + 1;

  it('ogni stacco suona una volta, nell’ordine in cui si vede', () => {
    expect(film(c, 1 / 60, fine).map(breve)).toEqual(['apre', ...ELEMENTI.map((_, n) => `ripresa ${n}`), 'largo', 'unione', 'chiusa']);
  });

  it('un PC che va a scatti non perde e non ripete niente', () => {
    expect(film(c, 0.1, fine).map(breve)).toEqual(film(c, 1 / 144, fine).map(breve));
  });

  it('finché l’analisi è in corso l’unione non suona', () => {
    expect(film(copioneVero(), 0.05, 40).map(breve)).not.toContain('unione');
  });

  it('nel campo largo un elemento suona quando finiscono le sue misure; quelli già misurati no', () => {
    const dns = ELEMENTI.findIndex((e) => e.id === 'dns'), tutte = ELEMENTI.flatMap((e) => e.sonde);
    let v = prosegui(copioneVero(), 4, tutte.filter((s) => s !== 'dns'), false);
    v = prosegui(v, LARGO + 3, tutte, false);
    expect(battute(v, 0, LARGO + 2.9).map(breve).filter((b) => b.startsWith('misurato'))).toEqual([]);
    expect(battute(v, LARGO + 2.9, LARGO + 3.1).map(breve)).toEqual([`misurato ${dns}`]);
  });

  it('elementi misurati nello stesso istante suonano ognuno la sua nota', () => {
    const v = prosegui(copioneVero(), LARGO + 3, ELEMENTI.flatMap((e) => e.sonde), false);
    expect(battute(v, LARGO, LARGO + 4).map(breve)).toEqual(ELEMENTI.map((_, n) => `misurato ${n}`));
  });
});

// Contesto audio finto: tiene il conto delle sorgenti accese e spente.
class Parametro {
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
function finto() {
  const sorgenti: { da?: number; a?: number }[] = [], guadagni: { gain: Parametro; staccato?: boolean }[] = [];
  const nodo = (o: object = {}) => ({
    gain: new Parametro(), frequency: new Parametro(), detune: new Parametro(), Q: new Parametro(), pan: new Parametro(), threshold: new Parametro(), ratio: new Parametro(),
    knee: new Parametro(), attack: new Parametro(), release: new Parametro(), delayTime: new Parametro(), type: '', buffer: null, loop: false, connect: (n: unknown) => n, disconnect: () => undefined, ...o,
  });
  const sorgente = () => {
    const s: { da?: number; a?: number } = {};
    sorgenti.push(s);
    return nodo({ start: (t: number) => (s.da = t), stop: (t: number) => (s.a = t) });
  };
  const ctx = {
    state: 'running', currentTime: 100, sampleRate: 8000, destination: nodo(), resume: () => Promise.resolve(),
    createGain: () => {
      const g = nodo() as ReturnType<typeof nodo> & { staccato?: boolean };
      g.disconnect = () => void (g.staccato = true);
      guadagni.push(g);
      return g;
    }, createBiquadFilter: nodo, createStereoPanner: nodo, createDynamicsCompressor: nodo, createConvolver: nodo, createDelay: nodo,
    createOscillator: sorgente, createBufferSource: sorgente,
    createBuffer: (_: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
  };
  return { ctx: ctx as unknown as BaseAudioContext & { currentTime: number; state: string }, sorgenti, guadagni };
}

describe('costellazione', () => {
  it('ogni battuta fa partire qualcosa, mai nel passato, e a film finito non resta acceso niente', () => {
    const { ctx, sorgenti } = finto(), suona = costellazione(sala(ctx, ctx.destination));
    const orologio = ctx as { currentTime: number };
    for (const b of [...film(copioneFisso(), 1 / 60, LARGO + 0.1), { che: 'misurato', n: 3 }, { che: 'unione' }, { che: 'chiusa' }] as Battuta[]) {
      orologio.currentTime += 0.5;
      const prima = sorgenti.length;
      suona(b);
      expect(sorgenti.length, breve(b)).toBeGreaterThan(prima);
      for (const s of sorgenti.slice(prima)) expect(s.da).toBeGreaterThanOrEqual(orologio.currentTime);
    }
    for (const s of sorgenti) expect(s.a).toBeGreaterThan(s.da!);
  });

  it('se l’audio si sblocca a metà film, il fondo parte lo stesso', () => {
    const { ctx, sorgenti } = finto(), suona = costellazione(sala(ctx, ctx.destination));
    suona({ che: 'largo' });
    expect(sorgenti.some((s) => s.da !== undefined && s.a === undefined)).toBe(true); // il fondo, che dura finché dura l'analisi
    suona({ che: 'chiusa' });
    for (const s of sorgenti) expect(s.a).toBeDefined();
  });

  it('gli elementi hanno note diverse, che insieme fanno l’accordo finale', () => {
    expect(NOTE).toHaveLength(ELEMENTI.length);
    expect(new Set(NOTE).size).toBe(ELEMENTI.length);
  });
});

describe('musica dentro l’app', () => {
  let f: ReturnType<typeof finto>, creati: number;
  /** Il volume generale della musica: il primo nodo che crea. */
  const uscita = () => f.guadagni.find((g) => g.gain.value > 0.3 && g.gain.value < 0.6)!;
  const accese = () => f.sorgenti.filter((s) => s.da !== undefined && s.a === undefined);
  const carica = async () => ({ suoni: await import('../src/ui/sound'), ...(await import('../src/ui/apertura/musica')) });

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    f = finto();
    creati = 0;
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
    vi.stubGlobal('AudioContext', function () {
      creati++;
      return f.ctx;
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('con i suoni spenti non apre nemmeno l’audio', async () => {
    const { suoni, musica } = await carica();
    suoni.setSound(false);
    const m = musica();
    m.batti([{ che: 'apre' }]);
    expect(creati).toBe(0);
    m.fine();
  });

  it('se l’audio non funziona il film va avanti senza musica', async () => {
    const { musica } = await carica();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    f.ctx.createConvolver = () => {
      throw new Error('rotto');
    };
    const m = musica();
    m.batti([{ che: 'apre' }]);
    m.livello(0);
    m.fine();
    expect(accese()).toHaveLength(0);
  });

  it('finché il browser aspetta un clic salta le battute, poi riprende da quella dopo', async () => {
    const { musica } = await carica(), m = musica();
    f.ctx.state = 'suspended';
    m.batti([{ che: 'apre' }]);
    expect(f.sorgenti).toHaveLength(0);
    f.ctx.state = 'running';
    m.batti([{ che: 'ripresa', n: 0 }]);
    expect(f.sorgenti.length).toBeGreaterThan(0);
  });

  it('spenti a metà film tace e non lascia niente acceso; riaccesi riprende', async () => {
    const { suoni, musica } = await carica(), m = musica(), prima = uscita();
    m.batti([{ che: 'apre' }]);
    expect(accese().length).toBeGreaterThan(0);
    suoni.setSound(false);
    expect(prima.gain.verso).toBe(0);
    expect(accese()).toHaveLength(0);
    vi.runAllTimers();
    expect(prima.staccato).toBe(true);
    const n = f.sorgenti.length;
    m.batti([{ che: 'largo' }]);
    expect(f.sorgenti).toHaveLength(n);
    suoni.setSound(true);
    m.batti([{ che: 'unione' }]);
    expect(f.sorgenti.length).toBeGreaterThan(n);
  });

  it('si abbassa quando il film si ferma e torna su', async () => {
    const { musica } = await carica(), m = musica(), g = uscita().gain;
    m.livello(1);
    expect(g.tempi).toHaveLength(0); // chiamata a ogni fotogramma: se non cambia niente non fa niente
    m.livello(0.25);
    expect(g.verso).toBeCloseTo(g.value * 0.25);
    m.livello(1);
    expect(g.verso).toBeCloseTo(g.value);
  });

  it('saltato il film sfuma; finito il film lascia la coda dell’ultimo accordo, che si può ancora zittire', async () => {
    const { musica } = await carica(), salta = musica(), g = uscita();
    salta.batti([{ che: 'apre' }]);
    salta.fine();
    expect(g.gain.verso).toBe(0);
    expect(accese()).toHaveLength(0);

    f = finto();
    vi.resetModules();
    const dopo = await carica(), m = dopo.musica(), h = uscita();
    m.batti([{ che: 'apre' }, { che: 'chiusa' }]);
    m.fine();
    vi.advanceTimersByTime(3000);
    expect(h.gain.verso).toBeUndefined(); // la coda suona ancora
    dopo.suoni.setSound(false);
    expect(h.gain.verso).toBe(0);
  });

  it('i suoni riaccesi a film finito o saltato non fanno ripartire la musica', async () => {
    for (const v of [[{ che: 'apre' }, { che: 'chiusa' }], [{ che: 'apre' }]] as Battuta[][]) {
      vi.resetModules();
      f = finto();
      const { suoni, musica } = await carica(), m = musica();
      m.batti(v);
      m.fine();
      const n = f.guadagni.length;
      suoni.setSound(false);
      suoni.setSound(true);
      expect(f.guadagni).toHaveLength(n); // anche mentre suona la coda
    }
  });
});
