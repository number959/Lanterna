import { LARGO, type Copione } from './regia';

// La colonna sonora dell'apertura, «Stella polare»: che cosa suona in ogni momento del film. L'inizio è scritto sugli stacchi del
// montaggio; l'attesa gira su sé stessa finché dura l'analisi e si riempie a ogni elemento misurato; il finale parte quando gli
// elementi si uniscono. Così la musica resta a tempo anche se il film si ferma o l'analisi dura di più.

export type Brano = 'inizio' | 'attesa' | 'finale';

/** Il brano che suona al secondo `t` del film, e da quale secondo del film. */
export const branoA = (c: Copione, t: number): [Brano, number] => (t >= c.unione ? ['finale', c.unione] : t >= LARGO ? ['attesa', LARGO] : ['inizio', 0]);

/** Gli elementi di cui finiscono le misure tra `da` e `a`. Quelli finiti durante il montaggio si vedono già accesi: non suonano. */
export const misuratiTra = (c: Copione, da: number, a: number) => (c.misurati ?? []).flatMap((t, n) => (t > Math.max(da, LARGO) && t <= a ? [n] : []));

/** Quanto è piena l'attesa: 0 = nessun elemento misurato, 1 = tutti. */
export const pienezza = (c: Copione, t: number) => (c.misurati ? c.misurati.filter((x) => x <= t).length / c.misurati.length : 1);
