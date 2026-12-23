import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MomentoVivo } from '../src/engine/diretta';
import { STELLE } from '../src/ui/cielo/frasi';
import { quadroVuoto } from '../src/ui/cielo/stelle';
import { quadroVivo } from '../src/ui/cielo/stelle-vive';
import { ValoriVivi } from '../src/ui/cielo/valori-vivi';
import { film, fine, MIA, rete, scorri, sicura, T0, volte } from './wififinto';

const vede = (i: number, momenti: MomentoVivo[], tecnico = false) => renderToStaticMarkup(createElement(ValoriVivi, { i, momenti, tecnico }));
const pezzo = (html: string, nome: string) => html.split('class="valore"').find((x) => x.includes(`<h3>${nome}</h3>`))!;

describe('le quattro stelle vive', () => {
  it('sono quelle di sempre, col giudizio peggiore dei loro valori', () => {
    const q = quadroVivo(fine(film(volte(20, {}))));
    expect(q.stelle.map((s) => [s.id, s.nome])).toEqual(STELLE.wifi.map((s) => [s.id, s.nome]));
    expect(q.stelle.map((s) => s.tono)).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(q).toMatchObject({ frase: 'Va tutto bene.', fare: 'Niente da fare.' });
    expect(q.stelle[0]).toMatchObject({ titolo: 'Arriva forte', sotto: '−53 dBm, segnale ottimo', breve: '−53 dBm' });
    expect(quadroVivo(fine(film(volte(20, { rssiDbm: -84 })))).stelle.map((s) => s.tono)).toEqual(['problema', 'ok', 'ok', 'ok']);
  });

  it('una nota non cambia la stella', () => {
    const m = fine(film(volte(20, {})), [MIA, rete('Bar', 40, -60)]);
    expect(m.risposte[1].valori.find((v) => v.id === 'reti')!.tono).toBe('info');
    expect(quadroVivo(m).stelle[1].tono).toBe('ok');
  });

  it('PC scollegato: Segnale e Velocità in problema, le altre aspettano', () => {
    const q = quadroVivo(fine(film([...volte(20, {}), null, null, null])));
    expect(q.stelle.map((s) => s.tono)).toEqual(['problema', 'niente', 'problema', 'niente']);
    expect(q.stelle[1].sotto).toBe('Il PC non è collegato al Wi-Fi');
    expect(q.stelle.map((s) => s.disegno?.tipo)).toEqual(['segnale', undefined, undefined, undefined]);
    expect(q.stelle[0].disegno).toMatchObject({ dbm: undefined });
  });

  it('un elenco di reti vecchio non si disegna: la stella è spenta e dice perché', () => {
    const s = quadroVivo(fine(film(volte(20, {})), [MIA], T0 - 150_000)).stelle[1];
    expect(s).toMatchObject({ tono: 'niente', titolo: 'Da rileggere', sotto: 'L’ultima ricerca delle reti è di 3 minuti fa', disegno: null, che: '' });
  });

  it('i disegni sono quelli di oggi, coi numeri del secondo', () => {
    const d = quadroVivo(fine(film(volte(20, {})), [MIA, rete('Bar', 40, -60), rete('Lontana', 100, -80)])).stelle.map((s) => s.disegno);
    expect(d[0]).toMatchObject({ tipo: 'segnale', dbm: -53, stanze: [] });
    expect(d[1]).toMatchObject({ tipo: 'canale', banda: '5', mia: { nome: 'Casa', da: 5170, a: 5250 }, altre: [{ nome: 'Bar', sopra: true }, { nome: 'Lontana', sopra: false }], occupato: 14 });
    expect(d[2]).toEqual({ tipo: 'corsie', giu: 650, su: 585 });
    const buchi = (security: typeof MIA.security) => quadroVivo(fine(film(volte(20, {})), [{ ...MIA, security }])).stelle[3].disegno;
    expect(d[3]).toEqual({ tipo: 'scudo', buchi: 0 });
    expect(buchi(sicura('wpa2', 'disabled'))).toEqual({ tipo: 'scudo', buchi: 0.6 });
    expect(buchi(sicura('open'))).toEqual({ tipo: 'scudo', buchi: 1 });
  });
});

describe('quello che la diretta prende dall’analisi', () => {
  const passo = (id: string) => ({ id, titolo: `Passo ${id}` }), oggi = quadroVuoto('wifi');
  const analisi = { ...oggi, azione: 'canale', stelle: oggi.stelle.map((s, i) => ({ ...s, azione: passo(['segnale', 'canale', 'velocita', 'protezione'][i]) })) };

  it('una stella che va male anche adesso tiene il suo passo del piano; una che sta bene no', () => {
    const bene = quadroVivo(fine(film(volte(20, {}))), analisi);
    expect([bene.azione, ...bene.stelle.map((s) => s.azione)]).toEqual(volte(5, undefined));
    const lontano = quadroVivo(fine(film(volte(20, { rssiDbm: -84 }))), analisi);
    expect(lontano.stelle.map((s) => s.azione?.id)).toEqual(['segnale', undefined, undefined, undefined]);
    expect(lontano.azione).toBe('segnale');
    // In alto il passo della stella più grave.
    const tutto = quadroVivo(fine(film(volte(20, { rssiDbm: -76, ping: [null, 3, null, 3, 3] }))), analisi);
    expect(tutto.stelle.map((s) => s.tono)).toEqual(['attenzione', 'ok', 'problema', 'ok']);
    expect(tutto.azione).toBe('velocita');
    expect(quadroVivo(fine(film(volte(20, { rssiDbm: -84 })))).azione).toBeUndefined();
  });

  it('nella rete dimostrativa dice che le letture sono simulate, senza cambiare la frase', () => {
    const m = fine(film(volte(20, {}))), q = quadroVivo(m, analisi, true);
    expect(q.perche).toBe(`Sono letture simulate: senza l’agente non si misura niente. ${m.frase.perche}`);
    expect(q.frase).toBe(m.frase.frase);
  });

  it('chi ascolta sente la frase com’era quando è cambiata', () => {
    const v = scorri(film([...volte(20, {}), ...[-76, -76, -76, -78].map((rssiDbm) => ({ rssiDbm }))]));
    const q = quadroVivo(v[v.length - 1]);
    expect(q.frase).toContain('−78');
    expect(q.detta).toContain('−76');
  });
});

describe('i valori dentro la stella', () => {
  it('numero, parola, scala, che cos’è; che cosa fare solo se non va', () => {
    const bene = pezzo(vede(0, scorri(film(volte(20, {})))), 'Segnale'), male = pezzo(vede(0, scorri(film(volte(20, { rssiDbm: -84 })))), 'Segnale');
    expect(bene).toMatch(/<b>−53<\/b> <span>dBm<\/span>/);
    expect(bene).toContain('ottimo');
    expect(bene).toContain('class="scala');
    expect(bene).not.toContain('class="fare"');
    expect(male).toContain('data-tono="problema"');
    expect(male).toContain('Se il posto è questo, qui ne serve un altro.');
  });

  it('la scia sono i 40 secondi prima, il più vecchio in alto', () => {
    const m = scorri(film(Array.from({ length: 60 }, (_, i) => ({ rssiDbm: -80 + Math.floor(i / 2) }))));
    const punti = (n: number) => [...pezzo(vede(0, m.slice(0, n)), 'Segnale').matchAll(/<circle [^>]*cy="(\d+)" r="1.4"/g)].map((x) => Number(x[1]));
    expect(punti(1)).toHaveLength(0);
    expect(punti(5)).toHaveLength(4);
    expect(punti(60)).toHaveLength(40);
    expect(punti(60)[0]).toBeGreaterThan(punti(60)[39]);
    expect(pezzo(vede(0, m), 'Segnale')).toContain('Negli ultimi 40 secondi da −71 a −51');
    // Ogni riga è un secondo: dove le letture mancano resta vuota.
    const buco = scorri(film(volte(20, {})).map((l, j) => (j < 15 ? l : { ...l, quando: l.quando + 3000 })));
    const righe = [...pezzo(vede(0, buco), 'Segnale').matchAll(/<circle [^>]*cy="(\d+)" r="1.4"/g)].map((x) => Number(x[1]));
    expect(righe.slice(0, 6)).toEqual([40, 39, 38, 37, 33, 32]);
    expect(righe).toHaveLength(19);
  });

  it('quello che misura solo il sensore dice perché manca, e non è mai un guasto', () => {
    const m = scorri(film(volte(20, {})));
    for (const [i, nome] of [[0, 'Rumore'], [0, 'Margine sul rumore'], [2, 'Annunci arrivati'], [3, 'Ordini di disconnessione (deauth)']] as const) {
      const p = pezzo(vede(i, m), nome);
      expect(p, nome).toMatch(/Non misurato: [^<]*serve il sensore\./);
      expect(p).not.toMatch(/data-tono="(attenzione|problema)"|class="fare"/);
    }
  });

  it('niente trattini, «undefined» o cifre inventate; la fonte la legge il tecnico', () => {
    const casi = [film([{}]), film(volte(20, {})), film([...volte(20, {}), null, null, null]), film([null]), film(volte(20, { rssiDbm: undefined, qualita: 71, ping: [3.14159, 4.2, null, 7, 9], trasmessi: undefined, rxMbps: undefined }))];
    for (const f of casi)
      for (let i = 0; i < 4; i++) {
        const html = vede(i, scorri(f), true);
        expect(html).not.toMatch(/undefined|NaN|\[object|—|\d,\d\d/);
      }
    expect(vede(0, scorri(casi[1]), true)).toContain('Da dove viene: scheda del PC, ogni secondo.');
    expect(vede(0, scorri(casi[1]))).not.toContain('Da dove viene');
  });

  it('un router lento che non perde niente resta azzurro, anche sulla scala', () => {
    const p = pezzo(vede(2, scorri(film(volte(20, { ping: volte(5, 35) })))), 'Risposta del router');
    expect(p).toContain('lenta');
    expect(p).toMatch(/<svg data-tono="ok"/);
  });
});
