import type { Scan } from './types';

/** Chi ha misurato, nelle frasi: «PC» e «telefono» vogliono gli stessi articoli. */
export const qui = (scan: Pick<Scan, 'agent'>): 'telefono' | 'PC' => (scan.agent.platform === 'android' ? 'telefono' : 'PC');
