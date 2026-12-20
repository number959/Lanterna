import { describe, expect, it } from 'vitest';
import { prossimoFuoco } from '../src/ui/modale';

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
