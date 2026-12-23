import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { branoA, misuratiTra, pienezza } from '../src/ui/apertura/colonna';
import { ELEMENTI } from '../src/ui/apertura/modelli';
import { APRE, BATTITO, CHIUSO, copioneFisso, copioneVero, FIGURA, INIZI, LARGO, PRIMA_UNIONE, prosegui, RINCORSA, type Copione } from '../src/ui/apertura/regia';
import { GIRO_ATTESA, INDICE } from '../src/ui/audio/indice';
import { arrivano, DURATE, finto, scaricaFinta, type Sorgente } from './audiofinto';

// La colonna sonora dell'apertura: qui si prova che segua il film e che non lasci suoni accesi. Come suona si misura sui file
// (docs/VERIFICHE.md §20).

const TUTTE = ELEMENTI.flatMap((e) => e.sonde);
const py = readFileSync(new URL('../../scripts/musica/genera.py', import.meta.url), 'utf8');
/** Un secondo di «Artemis» scritto nel programma che la taglia. */
const secondo = (nome: string) => +new RegExp(`^${nome}\\b.*?= ([\\d.]+)`, 'm').exec(py)![1];
const intero = (x: number) => expect(x).toBeCloseTo(Math.round(x), 6);

/** La durata di un file Ogg Opus: la posizione scritta nell'ultima pagina, a 48.000 campioni al secondo. */
function durata(nome: string) {
  const b = readFileSync(new URL(`../src/ui/audio/${nome}.ogg`, import.meta.url)), ultima = b.lastIndexOf('OggS');
  return (Number(b.readBigUInt64LE(ultima + 6)) - b.readUInt16LE(b.indexOf('OpusHead') + 10)) / 48000;
}

describe('i file', () => {
  it('la musica è scritta sui tempi del film', () => {
    expect(py).toContain(`BATTITO, APRE, FIGURA, RINCORSA = ${BATTITO}, ${APRE}, ${FIGURA}, ${RINCORSA}\n`);
    expect(py).toContain('LARGO = APRE + 0.25 + 11 * BATTITO\n');
    expect(LARGO).toBeCloseTo(INIZI[0] + 11 * BATTITO, 9);
    expect(INIZI[0]).toBeCloseTo(APRE + 0.25, 9);
  });

  it('l’inizio copre il montaggio, il finale la rincorsa, la chiusura e la coda', () => {
    expect(durata('inizio')).toBeGreaterThan(LARGO + 0.3);
    expect(durata('finale')).toBeGreaterThan(RINCORSA + CHIUSO + 5);
  });

  it('le sei note non inciampano mai: l’attesa è fatta di figure intere e il finale riprende la figura dov’era', () => {
    intero(GIRO_ATTESA.dura / FIGURA);
    expect(durata('attesa')).toBeCloseTo(GIRO_ATTESA.dura + 2 * GIRO_ATTESA.margine, 1);
    intero((secondo('UNIONE') - secondo('ZERO') - PRIMA_UNIONE) / FIGURA);
  });

  it('ogni suono sta dentro suoni.ogg e nessuno copre un altro', () => {
    let prima = 0;
    for (const [da, dura] of Object.values(INDICE)) {
      expect(da).toBeGreaterThanOrEqual(prima);
      prima = da + dura;
    }
    expect(prima).toBeLessThanOrEqual(durata('suoni') + 0.01);
  });
});

describe('che cosa suona', () => {
  it('l’inizio col montaggio, l’attesa nel campo largo, il finale con l’onda che porta all’unione', () => {
    const c = copioneFisso();
    expect([0, APRE, c.unione - RINCORSA - 0.01].map((t) => branoA(c, t))).toEqual([['inizio', 0], ['inizio', 0], ['inizio', 0]]);
    expect(branoA(c, c.unione + 3)).toEqual(['finale', c.unione - RINCORSA]);
    const lunga = { ...c, unione: LARGO + 20 };
    expect(branoA(lunga, LARGO)).toEqual(['attesa', LARGO]);
    expect(branoA(lunga, lunga.unione - RINCORSA - 0.01)).toEqual(['attesa', LARGO]);
    expect(branoA(lunga, lunga.unione - RINCORSA)).toEqual(['finale', lunga.unione - RINCORSA]);
    expect(branoA(copioneVero(), 500)).toEqual(['attesa', LARGO]); // l'analisi può durare quanto vuole
  });

  it('nel campo largo un elemento suona quando finiscono le sue misure; quelli già misurati no', () => {
    const dns = ELEMENTI.findIndex((e) => e.id === 'dns');
    let v = prosegui(copioneVero(), 4, TUTTE.filter((s) => s !== 'dns'), false);
    v = prosegui(v, LARGO + 3, TUTTE, false);
    expect(misuratiTra(v, 0, LARGO + 2.9)).toEqual([]);
    expect(misuratiTra(v, LARGO + 2.9, LARGO + 3)).toEqual([dns]);
    expect(misuratiTra(v, LARGO + 3, LARGO + 9)).toEqual([]);
    expect(misuratiTra(copioneFisso(), 0, 99)).toEqual([]);
  });

  it('l’attesa si riempie a ogni elemento misurato', () => {
    const v = prosegui(copioneVero(), LARGO + 1, ELEMENTI[0].sonde, false), uno = pienezza(v, LARGO + 1);
    expect(pienezza(v, LARGO + 0.9)).toBe(0);
    expect(uno).toBeGreaterThan(0);
    expect(uno).toBeLessThan(1);
    expect(pienezza(prosegui(v, LARGO + 2, TUTTE, false), LARGO + 2)).toBe(1);
    expect(pienezza(copioneFisso(), 0)).toBe(1);
  });
});

describe('a tempo di musica', () => {
  it('gli stacchi cadono sui sedicesimi di «Artemis»', () => {
    for (const t of [...INIZI, LARGO, PRIMA_UNIONE]) intero((t + secondo('ZERO')) / 0.125);
  });

  it('finita l’analisi, l’unione aspetta l’onda che cresce e cade dove comincia una figura', () => {
    for (let t = LARGO; t < LARGO + 9; t += 0.137) {
      const { unione } = prosegui(copioneVero(), t, [], true);
      intero((unione - PRIMA_UNIONE) / FIGURA);
      expect(unione - t).toBeGreaterThanOrEqual(RINCORSA - 1e-6);
      expect(unione - t).toBeLessThan(RINCORSA + FIGURA + 1e-6);
    }
    expect(prosegui(copioneVero(), 0, [], true).unione).toBe(PRIMA_UNIONE);
  });
});

describe('musica dentro l’app', () => {
  let f: ReturnType<typeof finto>, creati: number;
  const brani = () => f.sorgenti.filter((s) => s.nome !== 'suoni');
  /** Che cosa suona adesso: partito, non fermato e non ancora finito. */
  const accesi = () => brani().filter((s) => s.a === undefined && (s.loop || s.da! + DURATE[s.nome] - s.dentro > orologio().currentTime)).map((s) => s.nome);
  const dentro = (s: Sorgente, t: number) => t - s.da! + s.dentro;
  const orologio = () => f.ctx as { currentTime: number };
  const carica = async () => ({ suoni: await import('../src/ui/sound'), ...(await import('../src/ui/apertura/musica')) });
  /** Il film da `da` a `a`, a fotogrammi irregolari, con l'orologio dell'audio che avanza a scatti di dieci millesimi. */
  function film(m: { avanza(c: Copione, da: number, a: number): void }, c: Copione | ((t: number) => Copione), da: number, a: number) {
    const zero = orologio().currentTime - da;
    let t = da, i = 0;
    while (t < a) {
      const poi = Math.min(a, t + (i++ % 7 ? 0.0167 : 0.041));
      orologio().currentTime = zero + Math.floor(poi * 100) / 100;
      m.avanza(typeof c === 'function' ? c(poi) : c, t, poi);
      t = poi;
    }
  }

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    f = finto();
    creati = 0;
    scaricaFinta();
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
    await arrivano();
    film(m, copioneFisso(), 0, 1);
    m.fine();
    expect(creati).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('se i file non arrivano il film va avanti senza musica', async () => {
    scaricaFinta(true);
    const { musica } = await carica(), errore = vi.spyOn(console, 'error').mockImplementation(() => undefined), m = musica();
    await arrivano();
    film(m, copioneFisso(), 0, LARGO + 1);
    m.livello(0);
    m.fine();
    expect(f.sorgenti).toHaveLength(0);
    expect(errore).toHaveBeenCalled();
  });

  it('ogni brano parte una volta sola, al suo posto, anche con i fotogrammi che ballano', async () => {
    const { musica } = await carica(), m = musica(), c = prosegui(copioneVero(), LARGO + 5, TUTTE, true), zero = orologio().currentTime;
    await arrivano();
    film(m, c, 0, c.unione + CHIUSO);
    expect(brani().map((s) => s.nome)).toEqual(['inizio', 'attesa', 'finale']);
    const [inizio, attesa, finale] = brani(), via = inizio.da! - inizio.dentro;
    expect(Math.abs(via - zero)).toBeLessThan(0.03);
    // Lo stesso orologio per tutti e tre: anche col film che balla, tra un brano e l'altro non si perde un millesimo.
    expect(attesa.da! - (attesa.dentro - GIRO_ATTESA.margine) - via).toBeCloseTo(LARGO, 6);
    expect(finale.da! - finale.dentro - via).toBeCloseTo(c.unione - RINCORSA, 6);
    expect([attesa.loop, attesa.loopStart, attesa.loopEnd]).toEqual([true, GIRO_ATTESA.margine, GIRO_ATTESA.margine + GIRO_ATTESA.dura]);
    expect(attesa.a! - zero).toBeGreaterThan(c.unione - RINCORSA); // si spegne sotto il finale, non prima
    expect(attesa.a! - zero).toBeLessThan(c.unione);
    expect(inizio.a).toBeUndefined(); // la sua coda suona sopra l'attesa
  });

  it('se l’audio si sblocca a film cominciato, entra dal punto giusto', async () => {
    const { musica } = await carica(), m = musica();
    await arrivano();
    f.ctx.state = 'suspended';
    film(m, copioneFisso(), 0, 3);
    expect(f.sorgenti).toHaveLength(0);
    f.ctx.state = 'running';
    film(m, copioneFisso(), 3, 3.1);
    expect(brani()).toHaveLength(1);
    expect(dentro(brani()[0], orologio().currentTime)).toBeCloseTo(3.1, 1);
  });

  it('a ogni elemento misurato suona la sua nota e l’attesa si apre: più chiara e più forte', async () => {
    const { musica } = await carica(), m = musica();
    await arrivano();
    let c = copioneVero();
    film(m, c, LARGO, LARGO + 1);
    expect(f.filtri).toHaveLength(1);
    const chiara = () => f.filtri[0].frequency.verso!, forti = () => f.guadagni.map((g) => g.gain.verso ?? 1), prima = chiara(), piano = forti();
    expect(prima).toBeLessThan(1000);
    c = prosegui(c, LARGO + 1.01, ELEMENTI[0].sonde, false);
    film(m, c, LARGO + 1, LARGO + 1.2);
    expect(f.sorgenti.filter((s) => s.nome === 'suoni')).toHaveLength(1);
    expect(chiara()).toBeGreaterThan(prima);
    expect(forti().some((v, i) => v > (piano[i] ?? 1))).toBe(true);
    c = prosegui(c, LARGO + 1.21, TUTTE, false);
    film(m, c, LARGO + 1.2, LARGO + 1.4);
    expect(chiara()).toBeGreaterThan(15000);
  });

  it('le misure finite insieme suonano una dopo l’altra, un sedicesimo l’una', async () => {
    const { musica } = await carica(), m = musica();
    await arrivano();
    film(m, prosegui(copioneVero(), LARGO + 1, TUTTE, false), LARGO + 0.9, LARGO + 2.5);
    const note = f.sorgenti.filter((s) => s.nome === 'suoni');
    expect(new Set(note.map((s) => s.playbackRate.value)).size).toBe(ELEMENTI.length);
    note.slice(1).forEach((s, i) => expect(s.da! - note[i].da!).toBeGreaterThanOrEqual(FIGURA / 6 - 1e-6));
  });

  it('se il film si ferma resta l’attesa, piano; quando riparte la musica torna dov’era', async () => {
    const { musica } = await carica(), m = musica();
    await arrivano();
    const c = copioneFisso();
    film(m, c, 0, 3);
    m.livello(0.25);
    expect(accesi()).toEqual(['attesa']);
    const generale = f.guadagni.find((g) => g.gain.verso !== undefined && Math.abs(g.gain.verso - g.gain.value * 0.25) < 1e-9)!;
    expect(generale).toBeDefined();
    orologio().currentTime += 30; // la scelta della struttura è rimasta aperta mezzo minuto
    m.livello(1);
    expect(generale.gain.verso).toBeCloseTo(generale.gain.value);
    film(m, c, 3, 3.1);
    expect(accesi()).toEqual(['inizio']);
    expect(dentro(brani().at(-1)!, orologio().currentTime)).toBeCloseTo(3.1, 1);
    for (const s of brani()) expect(s.da).toBeGreaterThanOrEqual(100);
  });

  it('lo stesso volume chiesto a ogni fotogramma non fa niente', async () => {
    const { musica } = await carica(), m = musica();
    await arrivano();
    const quanti = () => f.guadagni.reduce((s, g) => s + g.gain.tempi.length, 0), n = quanti();
    m.livello(1);
    expect(quanti()).toBe(n);
  });

  it('saltato il film sfuma e si ferma', async () => {
    const { musica } = await carica(), m = musica();
    await arrivano();
    film(m, copioneFisso(), 0, 4);
    m.fine();
    expect(accesi()).toEqual([]);
    vi.runAllTimers();
    expect(f.guadagni.some((g) => g.staccato)).toBe(true);
  });

  it('finito il film resta la coda del finale, che si può ancora zittire', async () => {
    const { suoni, musica } = await carica(), m = musica(), c = copioneFisso();
    await arrivano();
    film(m, c, 0, c.unione + CHIUSO + 0.1);
    m.fine();
    vi.advanceTimersByTime(4000);
    expect(accesi()).toContain('finale');
    suoni.setSound(false);
    expect(accesi()).toEqual([]);
  });

  it('spenti a metà film tace; riaccesi riprende da dov’è il film', async () => {
    const { suoni, musica } = await carica(), m = musica(), c = copioneFisso();
    await arrivano();
    film(m, c, 0, 2);
    suoni.setSound(false);
    expect(accesi()).toEqual([]);
    film(m, c, 2, 4);
    expect(accesi()).toEqual([]);
    suoni.setSound(true);
    await arrivano();
    film(m, c, 4, 4.1);
    expect(accesi()).toEqual(['inizio']);
    expect(dentro(brani().at(-1)!, orologio().currentTime)).toBeCloseTo(4.1, 1);
  });

  it('i suoni riaccesi a film finito o saltato non fanno ripartire la musica', async () => {
    const c = copioneFisso();
    for (const fino of [c.unione + CHIUSO + 0.1, 2]) {
      vi.resetModules();
      f = finto();
      const { suoni, musica } = await carica(), m = musica();
      await arrivano();
      film(m, c, 0, fino);
      m.fine();
      const n = brani().length;
      suoni.setSound(false);
      suoni.setSound(true);
      await arrivano();
      expect(brani()).toHaveLength(n);
    }
  });
});

it('le durate finte somigliano a quelle vere', () => {
  for (const [nome, d] of Object.entries(DURATE)) expect(Math.abs(durata(nome) - d)).toBeLessThan(1);
});
