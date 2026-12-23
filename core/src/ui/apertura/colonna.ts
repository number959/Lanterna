import { LARGO, RINCORSA, type Copione } from './regia';

// La colonna sonora dell'apertura: «Artemis» di Scott Buckley (CC BY 4.0), tagliata da scripts/musica/genera.py. L'inizio
// accompagna l'arrivo dei componenti; l'attesa è un'onda che gira su sé stessa finché dura l'analisi e si apre a ogni componente
// misurato; il finale parte poco prima che si uniscano, e fiorisce lì. Così la musica resta a tempo anche se l'analisi dura di più.

export type Brano = 'inizio' | 'attesa' | 'finale';

/** Il brano che suona al secondo `t` del film, e da quale secondo del film. */
export const branoA = (c: Copione, t: number): [Brano, number] => (t >= c.unione - RINCORSA ? ['finale', c.unione - RINCORSA] : t >= LARGO ? ['attesa', LARGO] : ['inizio', 0]);

/** I componenti di cui finiscono le misure tra `da` e `a`. Quelli misurati mentre ancora arrivavano sono già accesi: non suonano. */
export const misuratiTra = (c: Copione, da: number, a: number) => (c.misurati ?? []).flatMap((t, n) => (t > Math.max(da, LARGO) && t <= a ? [n] : []));

/** Quanto è piena l'attesa: 0 = nessun componente misurato, 1 = tutti. */
export const pienezza = (c: Copione, t: number) => (c.misurati ? c.misurati.filter((x) => x <= t).length / c.misurati.length : 1);
