import { describe, expect, it } from 'vitest';
import { fermateTab, posizioneFuoco, prossimoFuoco } from '../src/ui/modale';

describe('prossimoFuoco', () => {
  it('fa girare Tab dentro il dialogo', () => {
    expect(prossimoFuoco(3, 2, false)).toBe(0); // dall'ultimo al primo
    expect(prossimoFuoco(3, 0, true)).toBe(2); // dal primo all'ultimo, all'indietro
    expect(prossimoFuoco(3, 1, false)).toBe(-1); // Tab normale
    expect(prossimoFuoco(3, -1, false)).toBe(0); // fuoco fuori dal dialogo o sul titolo
    expect(prossimoFuoco(3, -1, true)).toBe(2);
    expect(prossimoFuoco(0, -1, false)).toBe(-1); // niente da mettere a fuoco
  });
});

describe('fermateTab', () => {
  it('di un gruppo di radio con una voce scelta resta solo quella', () => {
    const el = (type: string, name = '', checked = false) => ({ type, name, checked }) as unknown as HTMLElement;
    const [a, b, c, d, e, f] = [el('radio', 'g'), el('radio', 'g', true), el('text'), el('radio', 'h'), el('radio', 'h'), el('submit')];
    // Nel gruppo h nessuna voce è scelta: restano tutte e due.
    expect(fermateTab([a, b, c, d, e, f])).toEqual([b, c, d, e, f]);
  });
});

describe('posizioneFuoco', () => {
  const elFuoco = (type: string, name = '', checked = false) => ({ type, name, checked }) as unknown as HTMLElement;
  /** Indice da mettere a fuoco con Tab dall'elemento attivo, o -1 (fa il browser). */
  const tabDa = (items: HTMLElement[], attivo: HTMLElement, indietro: boolean) => prossimoFuoco(items.length, posizioneFuoco(items, attivo, indietro), indietro);

  it('un gruppo di radio senza scelta è una fermata sola, come per il browser', () => {
    const [si, no, nome, annulla] = [elFuoco('radio', 'g'), elFuoco('radio', 'g'), elFuoco('text'), elFuoco('button')];
    const items = fermateTab([si, no, nome, annulla]);
    // Il gruppo è la prima fermata: Maiusc+Tab dal «No» gira all'ultima, non esce dal dialogo.
    expect(tabDa(items, no, true)).toBe(3);
    expect(tabDa(items, si, true)).toBe(3);
    // In avanti il browser salta l'altro radio del gruppo e va a Nome.
    expect(tabDa(items, si, false)).toBe(-1);
    expect(tabDa(items, nome, true)).toBe(-1);
    // Con «Riprova» prima del gruppo, all'indietro ci va il browser.
    const riprova = elFuoco('button');
    expect(tabDa(fermateTab([riprova, si, no, nome, annulla]), no, true)).toBe(-1);
    // Gruppo come ultima fermata: Tab dal «Sì» gira alla prima.
    expect(tabDa(fermateTab([nome, si, no]), si, false)).toBe(0);
  });

  it('un gruppo diviso in due (il campo del nome in mezzo) conta solo i radio vicini, come per il browser', () => {
    // La scelta della struttura senza voce scelta: «Nessuno» è dopo il campo del nome.
    const [rossi, nuova, nome, nessuno, continua] = [elFuoco('radio', 'g'), elFuoco('radio', 'g'), elFuoco('text'), elFuoco('radio', 'g'), elFuoco('submit')];
    const items = fermateTab([rossi, nuova, nome, nessuno, continua]);
    expect(tabDa(items, nessuno, true)).toBe(-1); // il browser va al campo del nome
    expect(tabDa(items, nuova, true)).toBe(4); // prima del gruppo non c'è niente: gira a Continua
    expect(tabDa(items, nuova, false)).toBe(-1); // al campo del nome
    expect(tabDa(items, nessuno, false)).toBe(-1); // a Continua
    expect(tabDa(fermateTab([rossi, nuova, nome, nessuno]), nessuno, false)).toBe(0); // Continua disattivato: gira alla prima
  });

  it('con una voce scelta il gruppo è quella voce', () => {
    const [si, no, nome] = [elFuoco('radio', 'g', true), elFuoco('radio', 'g'), elFuoco('text')];
    const items = fermateTab([si, no, nome]);
    expect(posizioneFuoco(items, si, true)).toBe(0);
    expect(posizioneFuoco(items, nome, false)).toBe(1);
    expect(posizioneFuoco(items, elFuoco('text'), false)).toBe(-1); // fuori dall'elenco
  });

  it('tutto disattivato (l\'invio in corso): Tab e Maiusc+Tab restano sul titolo, non escono dal dialogo (F4)', () => {
    // Senza fermate il browser porterebbe il fuoco fuori, per esempio nel documento stampabile aperto sotto.
    const [titolo, riquadro] = [elFuoco('h2'), elFuoco('div')];
    const items = fermateTab([], titolo);
    expect(items).toEqual([titolo]);
    for (const indietro of [false, true]) {
      expect(tabDa(items, titolo, indietro)).toBe(0);
      expect(tabDa(items, riquadro, indietro)).toBe(0); // dopo un clic sul testo il fuoco è sul riquadro
    }
    const ok = elFuoco('submit');
    expect(fermateTab([ok], titolo)).toEqual([ok]); // con una fermata il titolo non conta
  });
});
