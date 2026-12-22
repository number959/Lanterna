import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { battute, NOTE, stellaPolare, type Battuta } from '../src/ui/apertura/colonna';
import { ELEMENTI } from '../src/ui/apertura/modelli';
import { APRE, BATTITO, CHIUSO, copioneFisso, copioneVero, GIRO, INIZI, LARGO, passi, PASSO, prosegui, quandoPasso, type Copione } from '../src/ui/apertura/regia';
import { sala } from '../src/ui/strumenti';
import { finto } from './audiofinto';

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

describe('a tempo di musica', () => {
  it('gli stacchi cadono sui battiti', () => {
    for (const t of [...INIZI, LARGO, copioneFisso().unione]) expect((t - INIZI[0]) / BATTITO).toBeCloseTo(Math.round((t - INIZI[0]) / BATTITO), 6);
  });

  it('finita l’analisi, l’unione aspetta il battito dopo', () => {
    for (let t = LARGO; t < LARGO + 9; t += 0.137) {
      const { unione } = prosegui(copioneVero(), t, [], true);
      expect((unione - INIZI[0]) / BATTITO).toBeCloseTo(Math.round((unione - INIZI[0]) / BATTITO), 6);
      expect(unione - t).toBeGreaterThanOrEqual(0.349);
      expect(unione - t).toBeLessThan(0.35 + BATTITO + 0.001 + Math.max(0, LARGO + BATTITO - t));
    }
  });

  it('un passo per elemento, nove in tre battiti, anche se il PC va a scatti; dall’unione in poi nessuno', () => {
    const c = prosegui(copioneVero(), LARGO + 5, [], true), tutti = passi(c, 0, 99);
    expect(tutti).toEqual(tutti.map((_, i) => i));
    expect(quandoPasso(tutti[tutti.length - 1])).toBeCloseTo(c.unione - PASSO, 6);
    for (const scatto of [1 / 144, 1 / 60, 0.1]) {
      const v: number[] = [];
      for (let t = 0; t < 20; t += scatto) v.push(...passi(c, t, t + scatto));
      expect(v).toEqual(tutti);
    }
    expect([...GIRO].sort((a, b) => a - b)).toEqual(ELEMENTI.map((_, i) => i));
    expect(PASSO * GIRO.length).toBeCloseTo(3 * BATTITO, 9);
  });
});

describe('stella polare', () => {
  it('ogni battuta e ogni passo fanno partire qualcosa, mai nel passato, e a film finito non resta acceso niente', () => {
    const { ctx, sorgenti } = finto(), suona = stellaPolare(sala(ctx, ctx.destination)), c = copioneVero();
    const orologio = ctx as { currentTime: number };
    const prova = (nome: string, f: () => void) => {
      orologio.currentTime += 0.5;
      const prima = sorgenti.length;
      f();
      expect(sorgenti.length, nome).toBeGreaterThan(prima);
      for (const s of sorgenti.slice(prima)) expect(s.da, nome).toBeGreaterThanOrEqual(orologio.currentTime);
    };
    for (const b of [...film(copioneFisso(), 1 / 60, LARGO + 0.1), { che: 'misurato', n: 3 }] as Battuta[]) prova(breve(b), () => suona.batti(b));
    for (const k of passi(c, 0, LARGO + 16 * BATTITO)) prova(`passo ${k}`, () => suona.passo(k, c, ctx.currentTime + 0.1));
    for (const b of [{ che: 'unione' }, { che: 'chiusa' }] as Battuta[]) prova(breve(b), () => suona.batti(b));
    for (const s of sorgenti) expect(s.a).toBeGreaterThan(s.da!);
  });

  it('se l’audio si sblocca a metà film, il vento parte lo stesso', () => {
    const { ctx, sorgenti } = finto(), suona = stellaPolare(sala(ctx, ctx.destination));
    suona.batti({ che: 'largo' });
    expect(sorgenti.some((s) => s.da !== undefined && s.a === undefined)).toBe(true); // il vento, che dura finché dura l'analisi
    suona.batti({ che: 'chiusa' });
    for (const s of sorgenti) expect(s.a).toBeDefined();
  });

  it('gli elementi hanno note diverse, e le quattro punte fanno il segno di STARNET', () => {
    expect(new Set(NOTE).size).toBe(ELEMENTI.length);
    expect(GIRO.filter((_, i) => i > 0 && i % 2 === 0).map((n) => NOTE[n])).toEqual([440, 587.33, 659.26, 880]);
  });
});

describe('musica dentro l’app', () => {
  let f: ReturnType<typeof finto>, creati: number;
  /** Il volume generale della musica: il primo nodo che crea. */
  const uscita = () => f.guadagni.find((g) => g.gain.value > 0.3 && g.gain.value < 0.6)!;
  const accese = () => f.sorgenti.filter((s) => s.da !== undefined && s.a === undefined);
  const film0 = copioneFisso();
  /** Il film che passa per l'istante `t`. */
  const avanza = (m: { avanza(c: Copione, da: number, a: number): void }, t: number) => m.avanza(film0, t - 0.01, t + 0.01);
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
    avanza(m, APRE);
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
    avanza(m, APRE);
    m.livello(0);
    m.fine();
    expect(accese()).toHaveLength(0);
  });

  it('finché il browser aspetta un clic salta le battute, poi riprende da quella dopo', async () => {
    const { musica } = await carica(), m = musica();
    f.ctx.state = 'suspended';
    avanza(m, APRE);
    expect(f.sorgenti).toHaveLength(0);
    f.ctx.state = 'running';
    avanza(m, INIZI[0]);
    expect(f.sorgenti.length).toBeGreaterThan(0);
  });

  it('spenti a metà film tace e non lascia niente acceso; riaccesi riprende', async () => {
    const { suoni, musica } = await carica(), m = musica(), prima = uscita();
    avanza(m, APRE);
    expect(accese().length).toBeGreaterThan(0);
    suoni.setSound(false);
    expect(prima.gain.verso).toBe(0);
    expect(accese()).toHaveLength(0);
    vi.runAllTimers();
    expect(prima.staccato).toBe(true);
    const n = f.sorgenti.length;
    avanza(m, LARGO);
    expect(f.sorgenti).toHaveLength(n);
    suoni.setSound(true);
    avanza(m, film0.unione);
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
    avanza(salta, APRE);
    salta.fine();
    expect(g.gain.verso).toBe(0);
    expect(accese()).toHaveLength(0);

    f = finto();
    vi.resetModules();
    const dopo = await carica(), m = dopo.musica(), h = uscita();
    avanza(m, APRE);
    avanza(m, film0.unione + CHIUSO);
    m.fine();
    vi.advanceTimersByTime(3000);
    expect(h.gain.verso).toBeUndefined(); // la coda suona ancora
    dopo.suoni.setSound(false);
    expect(h.gain.verso).toBe(0);
  });

  it('i suoni riaccesi a film finito o saltato non fanno ripartire la musica', async () => {
    for (const v of [[APRE, film0.unione + CHIUSO], [APRE]]) {
      vi.resetModules();
      f = finto();
      const { suoni, musica } = await carica(), m = musica();
      v.forEach((t) => avanza(m, t));
      m.fine();
      const n = f.guadagni.length;
      suoni.setSound(false);
      suoni.setSound(true);
      expect(f.guadagni).toHaveLength(n); // anche mentre suona la coda
    }
  });

  it('nell’attesa il ritmo è scritto in anticipo, una volta sola e a distanze uguali, anche con i fotogrammi che ballano', async () => {
    const { musica } = await carica(), m = musica(), c = copioneVero(), orologio = f.ctx as { currentTime: number };
    let t = LARGO + 0.05;
    m.avanza(c, t - 0.01, t);
    const n = f.sorgenti.length;
    for (let i = 0; i < 260; i++) {
      const dt = i % 7 ? 0.0167 : 0.031;
      // L'orologio dell'audio avanza a scatti di dieci millesimi.
      orologio.currentTime = 100 + Math.floor((t - LARGO) * 100) / 100;
      m.avanza(c, t, (t += dt));
    }
    const inizi = [...new Set(f.sorgenti.slice(n).map((s) => +s.da!.toFixed(4)))].sort((a, b) => a - b).filter((x, i, v) => !i || x - v[i - 1] > 0.05);
    expect(inizi.length).toBeGreaterThan(18);
    for (let i = 1; i < inizi.length; i++) expect(Math.abs(inizi[i] - inizi[i - 1] - PASSO)).toBeLessThan(0.006);
  });

  it('dopo una pausa del film il ritmo riparte da dov’era, mai nel passato', async () => {
    const { musica } = await carica(), m = musica(), c = copioneVero(), orologio = f.ctx as { currentTime: number };
    m.avanza(c, LARGO, LARGO + 0.02);
    orologio.currentTime += 30; // la scelta della struttura è rimasta aperta mezzo minuto
    const n = f.sorgenti.length;
    for (let i = 1; i < 40; i++) {
      orologio.currentTime += 0.02;
      m.avanza(c, LARGO + i * 0.02, LARGO + (i + 1) * 0.02);
    }
    const dopo = f.sorgenti.slice(n);
    expect(dopo.length).toBeGreaterThan(0);
    for (const s of dopo) expect(s.da).toBeGreaterThan(130);
  });
});
