import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INDICE } from '../src/ui/audio/indice';
import { CUE, note, NOTE, notaRisposta, SEGNO, type Cue } from '../src/ui/suoni';
import { COMPONENTI } from '../src/ui/apertura/regia';
import { arrivano, finto, scaricaFinta } from './audiofinto';

describe('suoni dell’interfaccia', () => {
  it('ogni segnale suona pezzi che esistono, a un volume e a una velocità sensati', () => {
    for (const cue of CUE) for (const o of [{}, { i: 3, male: 1, verso: -1, ms: 24 }]) {
      const v = note(cue, o);
      expect(v.length, cue).toBeGreaterThan(0);
      for (const { pezzo, v: volume = 1, passo = 1 } of v) {
        expect(INDICE[pezzo], `${cue}: ${pezzo}`).toBeDefined();
        expect(volume).toBeGreaterThan(0);
        expect(volume).toBeLessThanOrEqual(1);
        expect(passo).toBeGreaterThan(0.3);
        expect(passo).toBeLessThan(2.1);
      }
    }
  });

  it('nessun pezzo registrato resta inutilizzato', () => {
    const usati = new Set(CUE.flatMap((c) => [0, 1, 2, 3].flatMap((i) => [{ i }, { i, male: 1, verso: -1, ms: 20 }]).flatMap((o) => note(c, o).map((n) => n.pezzo))));
    expect(Object.keys(INDICE).filter((k) => !usati.has(k as keyof typeof INDICE))).toEqual([]);
  });

  it('un tocco, una tacca e un interruttore sono brevi: si ripetono spesso', () => {
    for (const cue of ['tap', 'tacca', 'scatto'] as Cue[]) for (const { pezzo } of note(cue)) expect(INDICE[pezzo][1], cue).toBeLessThan(0.25);
  });

  it('una stella malata è stonata, e di più se sta peggio', () => {
    for (const cue of ['stella', 'tocco'] as Cue[]) for (let i = 0; i < 4; i++) {
      const stona = (male: number) => {
        const v = note(cue, { i, male }).filter((n) => n.pezzo.startsWith(cue)).map((n) => n.passo ?? 1);
        return Math.max(...v) / Math.min(...v);
      };
      expect(stona(0)).toBe(1);
      expect(stona(0.5)).toBeGreaterThan(1.005);
      expect(stona(1)).toBeGreaterThan(stona(0.5));
      expect(note(cue, { i }).map((n) => n.pezzo)).toEqual([`${cue}${i}`]);
    }
  });

  it('il cielo gira da una parte o dall’altra', () => {
    expect(note('gira', { verso: 1 })).not.toEqual(note('gira', { verso: -1 }));
  });

  it('più pronta la risposta, più acuta la nota; quella che manca non è una nota', () => {
    const v = [1, 5, 12, 24, 44, 90, 200].map(notaRisposta);
    expect(v).toEqual([...v].sort((a, b) => b - a));
    expect(new Set(v).size).toBeGreaterThan(5);
    expect(note('risposta').map((n) => n.pezzo)).toEqual(['manca']);
  });

  it('tutte le note sono di «Artemis»: Re lidio', () => {
    const lidio = 'Re Mi Fa# Sol# La Si Do#'.split(' '), nomi = 'La La# Si Do Do# Re Re# Mi Fa Fa# Sol Sol#'.split(' ');
    const risposte = Array.from({ length: 400 }, (_, i) => notaRisposta(i));
    for (const f of [...SEGNO, ...NOTE, ...new Set(risposte)]) {
      const mezziToni = 12 * Math.log2(f / 440);
      expect(Math.abs(mezziToni - Math.round(mezziToni)), `${f}`).toBeLessThan(0.01);
      expect(lidio, `${f}`).toContain(nomi[((Math.round(mezziToni) % 12) + 12) % 12]);
    }
  });

  it('i componenti del PC hanno note diverse, e quelli che vanno alle quattro punte fanno il segno di STARNET', () => {
    expect(new Set(NOTE).size).toBe(COMPONENTI.length);
    expect([1, 2, 3, 4].map((n) => NOTE[n])).toEqual(SEGNO);
  });
});

describe('interruttore e riproduzione', () => {
  let store: Record<string, string>;
  let created: ReturnType<typeof finto>[];

  beforeEach(() => {
    vi.resetModules();
    store = {};
    created = [];
    scaricaFinta();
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

  // Se la porta della finestra è occupata Polaris ne prende un'altra, e localStorage è diviso per porta.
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

  /** Quello che fa la pagina appena si apre, più il primo gesto. */
  async function pronti() {
    const s = await import('../src/ui/sound');
    s.audio();
    await arrivano();
    await s.unlockAudio();
    return s;
  }

  it('muti fino al primo gesto, poi suonano; lo stesso segnale non si accavalla', async () => {
    const s = await import('../src/ui/sound'), accesi = () => created[0].sorgenti.length;
    s.play('success');
    await arrivano();
    s.play('success');
    expect(created).toHaveLength(1);
    expect(accesi()).toBe(0); // contesto ancora sospeso: nessun recupero più tardi

    await s.unlockAudio();
    expect(created[0].ctx.state).toBe('running');
    s.play('success');
    expect(accesi()).toBe(1);
    s.play('success'); // stesso istante: ignorato
    expect(accesi()).toBe(1);
    s.play('error'); // un altro segnale suona
    expect(accesi()).toBe(2);
    created[0].ctx.currentTime += 0.5;
    s.play('success');
    expect(accesi()).toBe(3);
  });

  it('suona il pezzo giusto di suoni.ogg', async () => {
    const s = await pronti();
    s.play('complete');
    const { nome, dentro, dura } = created[0].sorgenti[0];
    expect([nome, dentro, dura]).toEqual(['suoni', ...INDICE.complete]);
  });

  it('le quattro stelle toccate dal raggio suonano tutte, anche se quasi insieme', async () => {
    const s = await pronti();
    for (let i = 0; i < 4; i++) s.play('tocco', { i });
    expect(created[0].sorgenti.map((x) => x.dentro)).toEqual([INDICE.tocco0[0], INDICE.tocco1[0], INDICE.tocco2[0], INDICE.tocco3[0]]);
  });

  it('riacceso, conferma con un tocco', async () => {
    store['polaris.sound'] = 'off';
    const s = await import('../src/ui/sound');
    s.setSound(true);
    expect(store['polaris.sound']).toBe('on');
    await arrivano();
    expect(created[0].sorgenti.map((x) => x.dentro)).toEqual([INDICE.tap[0]]);
  });

  it('se i suoni non arrivano o l’audio si rompe, l’app va avanti muta', async () => {
    const errore = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const s = await pronti();
    created[0].ctx.createBufferSource = () => {
      throw new Error('rotto');
    };
    expect(() => s.play('tap')).not.toThrow();
    expect(() => s.play('success')).not.toThrow();
    expect(errore).toHaveBeenCalledTimes(1);

    vi.resetModules();
    scaricaFinta(true);
    const t = await pronti();
    expect(() => t.play('tap')).not.toThrow();
    expect(errore).toHaveBeenCalledTimes(2);
    errore.mockRestore();
  });

  it('senza Web Audio non succede nulla', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const s = await import('../src/ui/sound');
    expect(() => s.play('alert')).not.toThrow();
    await expect(s.unlockAudio()).resolves.toBeUndefined();
  });
});
