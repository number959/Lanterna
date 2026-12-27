import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { analyze } from '../src/engine';
import { demoScan } from '../src/demo/sample';
import { STELLE } from '../src/ui/cielo/frasi';
import { quadro, type Quadro } from '../src/ui/cielo/stelle';
import { fa, posti, puntini, Tempo, vicino, type Momento } from '../src/ui/cielo/tempo';
import { allora, finoA, momentiDi, stelleDa } from '../src/ui/storico';
import { TELEFONO } from './telefonocasi';

const errore = console.error;
beforeAll(() => void vi.spyOn(console, 'error').mockImplementation((...a) => void (/useLayoutEffect/.test(String(a[0])) || errore(...a))));
afterAll(() => void vi.restoreAllMocks());

const ORA = new Date(2026, 11, 23, 14, 30).getTime(), MIN = 60e3, H = 3600e3, G = 864e5;
beforeAll(() => void vi.useFakeTimers({ now: ORA, toFake: ['Date'] }));
afterAll(() => void vi.useRealTimers());
const m = (quando: number, ...toni: Momento['toni']): Momento => ({ quando, toni: toni.length ? toni : ['ok', 'ok', 'ok', 'ok'] });

describe('la striscia del tempo', () => {
  it('mette le analisi in proporzione al tempo, dalla prima ad adesso', () => {
    expect(posti([m(ORA - 10 * G), m(ORA - 5 * G), m(ORA)], 400)).toEqual([0, 200, 400]);
  });
  it('due analisi vicine non finiscono una sopra l’altra, e nessuna esce', () => {
    const x = posti([m(ORA - 30 * G), m(ORA - 3 * MIN), m(ORA - 2 * MIN), m(ORA - MIN), m(ORA)], 400);
    expect(x[0]).toBe(0);
    expect(x[4]).toBe(400);
    for (let i = 1; i < 5; i++) expect(x[i] - x[i - 1]).toBeGreaterThanOrEqual(10);
    const tutte = posti(Array.from({ length: 5 }, (_, i) => m(ORA - (4 - i) * 1000)), 20);
    expect(tutte).toEqual([0, 5, 10, 15, 20]);
  });
  it('salta all’analisi più vicina al dito', () => {
    expect([-20, 60, 120, 290, 999].map((x) => vicino([0, 200, 400], x))).toEqual([0, 0, 1, 1, 2]);
  });
  it('dice quanto tempo fa con le parole di tutti i giorni', () => {
    const casi: [number, string][] = [
      [0, 'adesso'], [1000, '1 secondo fa'], [59e3, '59 secondi fa'], [MIN, '1 minuto fa'], [59 * MIN + 59e3, '59 minuti fa'], [H, '1 ora fa'], [14 * H, '14 ore fa'],
      [15 * H, 'ieri'], [G, 'ieri'], [2 * G, '2 giorni fa'], [59 * G, '59 giorni fa'],
    ];
    for (const [prima, detto] of casi) expect(fa(ORA - prima, ORA), detto).toBe(detto);
  });
  it('un guasto di pochi secondi si vede anche in una sessione di dodici ore', () => {
    const n = 12 * 3600, momenti = Array.from({ length: n }, (_, i) => (i >= 20000 && i < 20003 ? m(ORA + i * 1000, 'problema', 'ok', 'ok', 'attenzione') : m(ORA + i * 1000)));
    const file = puntini(momenti, posti(momenti, 400), 400);
    expect(file).toHaveLength(4);
    expect(file[0]).toHaveLength(101);
    expect(file[0].filter((t) => t === 'problema')).toHaveLength(1);
    expect(file[3].filter((t) => t === 'attenzione')).toHaveLength(1);
    expect(file[1].every((t) => t === 'ok')).toBe(true);
  });
  const striscia = (momenti: Momento[], scelto: number) => renderToStaticMarkup(createElement(Tempo, { momenti, scelto, onScelto: () => {}, aperta: -1 }));
  it('con una sola analisi non c’è', () => {
    expect(striscia([], 0)).toBe('');
    expect(striscia([m(ORA)], 0)).toBe('');
  });
  it('è un cursore vero, e dal passato si torna ad adesso con un pulsante', () => {
    const adesso = striscia([m(ORA - 3 * G), m(ORA)], 1), prima = striscia([m(ORA - 3 * G), m(ORA)], 0);
    expect(adesso).toMatch(/role="slider"[^>]*aria-valuemin="0"[^>]*aria-valuemax="1"[^>]*aria-valuenow="1"[^>]*aria-valuetext="adesso"/);
    expect(adesso).toMatch(/<button[^>]*disabled=""[^>]*>adesso</);
    expect(prima).toMatch(/aria-valuenow="0"[^>]*aria-valuetext="3 giorni fa"/);
    expect(prima).toMatch(/<button[^>]*aria-label="3 giorni fa, torna ad adesso"[^>]*>3 giorni fa</);
    expect(prima).not.toMatch(/disabled/);
  });
  it('a chi ascolta dice l’ora di un secondo passato: «12 secondi fa» cambierebbe a ogni secondo', () => {
    const prima = striscia([m(ORA - 12e3), m(ORA)], 0);
    expect(prima).toMatch(/aria-valuetext="alle 14:29:48"/);
    expect(prima).toMatch(/>12 secondi fa</);
  });
});

describe('le analisi già fatte', () => {
  const a = analyze(demoScan), oggi = quadro('pc', demoScan, a), da = (v: [Momento['toni'][number], string][]) => allora(v, ORA - 3 * G, oggi, ORA);
  it('di ogni analisi si ricordano le quattro stelle di sette pagine: giudizio e valore breve', () => {
    const v = stelleDa(demoScan, a);
    const tutte = ['overview', ...Object.keys(STELLE)];
    expect(Object.keys(v)).toEqual(tutte.filter((p) => p !== 'telefono'));
    // Chi misura da un telefono ricorda il telefono, non un computer che non c'è.
    expect(Object.keys(stelleDa(TELEFONO, analyze(TELEFONO)))).toEqual(tutte.filter((p) => p !== 'pc'));
    for (const [p, q] of Object.entries(v)) {
      expect(q, p).toHaveLength(4);
      for (const [tono, breve] of q) expect(['ok', 'attenzione', 'problema', 'niente'].includes(tono) && breve.length <= 16, `${p}: ${tono} ${breve}`).toBe(true);
    }
    expect(v.pc).toEqual(oggi.stelle.map((s) => [s.tono, s.breve]));
    // L'agente rifiuta le pagine che non conosce: le sue sono queste.
    const go = readFileSync(fileURLToPath(new URL('../../windows/internal/storico/storico.go', import.meta.url)), 'utf8');
    expect(/pagine\s+= \[\]string\{(.*?)\}/.exec(go)![1].split(', ').map((p) => p.slice(1, -1))).toEqual(tutte);
  });
  it('la striscia finisce sempre con l’analisi che si sta guardando', () => {
    const v = (g: number) => ({ quando: new Date(ORA - g * G).toISOString(), stelle: {} }), questa = { ...v(0), stelle: { pc: [] } };
    expect(finoA([v(3), v(1), v(0)], questa)).toEqual([v(3), v(1), questa]);
    // Le date più avanti le ha scritte un orologio sbagliato: non sono «adesso».
    expect(finoA([v(3), v(0), v(-1), v(-300)], questa)).toEqual([v(3), questa]);
    // Finita un'analisi, l'agente non ha ancora risposto: c'è già, così la striscia non sparisce per un attimo e il cielo non si sposta.
    expect(finoA([v(3), v(1)], questa)).toEqual([v(3), v(1), questa]);
    expect(finoA([], questa)).toEqual([questa]);
    // La stessa ora scritta con un altro fuso è la stessa analisi.
    expect(finoA([{ quando: '2026-12-23T14:30:00.000+00:00', stelle: {} }], { quando: '2026-12-23T15:30:00.000+01:00', stelle: {} })).toHaveLength(1);
  });
  it('la striscia di una pagina ha le sue stelle; dove mancano, l’analisi si salta', () => {
    const voce = (g: number, stelle: object) => ({ quando: new Date(ORA - g * G).toISOString(), stelle }) as Parameters<typeof momentiDi>[0][number];
    const q = [['ok', ''], ['problema', '4 %'], ['ok', ''], ['niente', '']];
    expect(momentiDi([voce(3, { pc: q }), voce(2, { wifi: q }), voce(0, { pc: q, wifi: q })], 'pc')).toEqual([m(ORA - 3 * G, 'ok', 'problema', 'ok', 'niente'), m(ORA, 'ok', 'problema', 'ok', 'niente')]);
  });
  it('le stelle tornano com’erano, senza inventare quello che non si è ricordato', () => {
    const q = da([['ok', '38 s'], ['attenzione', '86 %'], ['problema', '4 %'], ['niente', '']]);
    expect(q.stelle.map((s) => [s.nome, s.tono, s.titolo, s.sotto])).toEqual([
      ['Avvio', 'ok', 'Andava bene', '38 s'], ['Memoria', 'attenzione', 'Era da controllare', '86 %'], ['Disco', 'problema', 'C’era un problema', '4 %'], ['Stabilità', 'niente', 'Non misurato', ''],
    ]);
    for (const [i, s] of q.stelle.entries()) {
      expect([s.disegno, s.azione, s.scala, s.v, s.misura, s.giudizi]).toEqual([null, undefined, undefined, undefined, '', []]);
      expect(s.che).toBe('Di allora restano solo il giudizio e il numero.');
      expect(s.perche).toBe(`Adesso: ${oggi.stelle[i].titolo}${oggi.stelle[i].breve ? `, ${oggi.stelle[i].breve}` : ''}.`);
    }
    expect(q.azione).toBeUndefined();
    expect(q.perche).toBe('Non misurato: Stabilità. Di allora restano giudizi e numeri; le tabelle qui sotto sono di adesso.');
  });
  it('la frase dice quando e che cosa, il più grave per primo', () => {
    const ok: ['ok', string] = ['ok', ''], casi: [Parameters<typeof da>[0], string][] = [
      [[ok, ok, ok, ok], '3 giorni fa andava tutto bene.'],
      [[ok, ok, ['problema', ''], ok], '3 giorni fa c’era un problema: Disco.'],
      [[['attenzione', ''], ok, ok, ok], '3 giorni fa c’era una cosa da controllare: Avvio.'],
      [[['attenzione', ''], ['attenzione', ''], ['problema', ''], ok], '3 giorni fa c’erano 3 cose da controllare: Disco, Avvio e Memoria.'],
      [[ok, ok, ['niente', ''], ok], '3 giorni fa quello che era stato misurato andava bene.'],
      [[['niente', ''], ['niente', ''], ['niente', ''], ['niente', '']], '3 giorni fa qui non era stato misurato niente.'],
    ];
    for (const [v, frase] of casi) expect(da(v).frase).toBe(frase);
    expect(allora([ok, ok, ok, ok], ORA - G, oggi, ORA).frase).toBe('Ieri andava tutto bene.');
  });
  it('nella Panoramica una stella porta sempre alla sua pagina', () => {
    const p: Quadro = quadro('overview', demoScan, a);
    expect(allora([['ok', 'bene'], ['ok', 'bene'], ['ok', 'bene'], ['ok', 'bene']], ORA - G, p, ORA).stelle.map((s) => s.va)).toEqual(p.stelle.map((s) => s.va));
  });
});
