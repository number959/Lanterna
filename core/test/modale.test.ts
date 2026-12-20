import { describe, expect, it } from 'vitest';
import { fermateTab, prossimoFuoco } from '../src/ui/modale';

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
