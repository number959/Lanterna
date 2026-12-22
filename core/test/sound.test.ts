import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sala } from '../src/ui/strumenti';
import { notaRisposta, SEGNO, SUONI, type Come, type Cue } from '../src/ui/suoni';
import { finto } from './audiofinto';

const TUTTI = Object.keys(SUONI) as Cue[];
/** Suona un segnale e dice che sorgenti ha acceso, con i tempi contati da adesso. */
function prova(cue: Cue, o: Come = {}) {
  const { ctx, sorgenti } = finto();
  SUONI[cue](sala(ctx, ctx.destination), o);
  return sorgenti.map((s) => ({ da: s.da! - ctx.currentTime, a: s.a! - ctx.currentTime }));
}

describe('suoni dell’interfaccia', () => {
  it('ogni suono parte subito, mai nel passato, e si spegne da solo', () => {
    for (const cue of TUTTI) for (const o of [{}, { i: 3, male: 1, verso: -1, ms: 24 }]) {
      const v = prova(cue, o);
      expect(v.length, cue).toBeGreaterThan(0);
      expect(Math.min(...v.map((s) => s.da)), cue).toBeLessThan(0.06);
      for (const s of v) {
        expect(s.da, cue).toBeGreaterThanOrEqual(0);
        expect(s.a, cue).toBeGreaterThan(s.da);
        expect(s.a, `${cue} dura troppo`).toBeLessThan(4.5);
      }
    }
  });

  it('un tocco, una tacca e un interruttore sono brevi: si ripetono spesso', () => {
    for (const cue of ['tap', 'tacca', 'scatto'] as Cue[]) expect(Math.max(...prova(cue).map((s) => s.a)), cue).toBeLessThan(0.25);
  });

  it('una stella malata non suona come una sana', () => {
    for (const cue of ['stella', 'tocco'] as Cue[]) for (let i = 0; i < 4; i++) expect(prova(cue, { i, male: 1 }).length).not.toBe(prova(cue, { i, male: 0 }).length);
    expect(SEGNO).toHaveLength(4);
  });

  it('più pronta la risposta, più acuta la nota', () => {
    const v = [1, 5, 12, 24, 44, 90, 200].map(notaRisposta);
    expect(v).toEqual([...v].sort((a, b) => b - a));
    expect(new Set(v).size).toBeGreaterThan(5);
  });
});

describe('interruttore e riproduzione', () => {
  let store: Record<string, string>;
  let created: ReturnType<typeof finto>[];

  beforeEach(() => {
    vi.resetModules();
    store = {};
    created = [];
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
    });
    vi.stubGlobal('AudioContext', function () {
      const f = finto();
      f.ctx.state = 'suspended';
      f.ctx.resume = () => ((f.ctx.state = 'running'), Promise.resolve());
      created.push(f);
      return f.ctx;
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('accesi in partenza; la scelta resta salvata', async () => {
    const s = await import('../src/ui/sound');
    expect(s.soundOn()).toBe(true);
    s.setSound(false);
    expect(store['polaris.sound']).toBe('off');
    s.play('success');
    expect(created).toHaveLength(0); // spenti: nessun contesto audio creato

    vi.resetModules();
    const again = await import('../src/ui/sound');
    expect(again.soundOn()).toBe(false);
  });

  // Nella finestra di Polaris la porta è diversa a ogni avvio, e localStorage è diviso per porta.
  it('la scelta vale anche al prossimo avvio, su un’altra porta', async () => {
    let biscotti = '';
    vi.stubGlobal('document', {
      get cookie() {
        return biscotti;
      },
      set cookie(v: string) {
        expect(v).toMatch(/max-age=\d{7,}/); // senza scadenza sparirebbe alla chiusura
        biscotti = `altro=1; ${v.split(';')[0]}`;
      },
    });
    const s = await import('../src/ui/sound');
    s.setSound(false);
    store = {};
    vi.resetModules();
    const dopo = await import('../src/ui/sound');
    expect(dopo.soundOn()).toBe(false);
    dopo.setSound(true);
    store = {};
    vi.resetModules();
    expect((await import('../src/ui/sound')).soundOn()).toBe(true);
  });

  it('muti fino al primo gesto, poi suonano; lo stesso segnale non si accavalla', async () => {
    const s = await import('../src/ui/sound'), accesi = () => created[0].sorgenti.length, quanti = prova('success').length;
    s.play('success');
    expect(created).toHaveLength(1);
    expect(accesi()).toBe(0); // contesto ancora sospeso: nessun recupero più tardi

    await s.unlockAudio();
    expect(created[0].ctx.state).toBe('running');
    s.play('success');
    expect(accesi()).toBe(quanti);
    s.play('success'); // stesso istante: ignorato
    expect(accesi()).toBe(quanti);
    s.play('error'); // un altro segnale suona
    expect(accesi()).toBe(quanti + prova('error').length);
    created[0].ctx.currentTime += 0.5;
    s.play('success');
    expect(accesi()).toBe(2 * quanti + prova('error').length);
  });

  it('le quattro stelle toccate dal raggio suonano tutte, anche se quasi insieme', async () => {
    const s = await import('../src/ui/sound');
    s.play('tap');
    await s.unlockAudio();
    for (let i = 0; i < 4; i++) s.play('tocco', { i });
    expect(created[0].sorgenti).toHaveLength(4 * prova('tocco', { i: 0 }).length);
  });

  it('riacceso, conferma con un tocco', async () => {
    store['polaris.sound'] = 'off';
    const s = await import('../src/ui/sound');
    s.setSound(true);
    expect(store['polaris.sound']).toBe('on');
    await Promise.resolve();
    await Promise.resolve();
    expect(created[0].sorgenti).toHaveLength(prova('tap').length);
  });

  it('se l’audio si rompe, l’app va avanti muta', async () => {
    const s = await import('../src/ui/sound'), errore = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    s.play('tap');
    await s.unlockAudio();
    created[0].ctx.createConvolver = () => {
      throw new Error('rotto');
    };
    expect(() => s.play('tap')).not.toThrow();
    expect(() => s.play('success')).not.toThrow();
    expect(errore).toHaveBeenCalledTimes(1);
    errore.mockRestore();
  });

  it('senza Web Audio non succede nulla', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const s = await import('../src/ui/sound');
    expect(() => s.play('alert')).not.toThrow();
    await expect(s.unlockAudio()).resolves.toBeUndefined();
  });
});
