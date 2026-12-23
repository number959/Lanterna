import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MomentoVivo } from '../src/engine/diretta';
import { STELLE } from '../src/ui/cielo/frasi';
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
