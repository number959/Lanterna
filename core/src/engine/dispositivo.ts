import type { Scan } from './types';

/** Chi ha misurato, nelle frasi: «PC» e «telefono» vogliono gli stessi articoli. */
export const qui = (scan: Pick<Scan, 'agent'>): 'telefono' | 'PC' => (scan.agent.platform === 'android' ? 'telefono' : 'PC');

/**
 * Un telefono può misurare senza essere sulla rete da controllare: «solo» quando c'è la sola linea mobile, «misure» quando il
 * Wi-Fi è collegato ma le misure sono uscite dai dati mobili (lo dice l'agente, con un errore).
 */
export function datiMobili(scan: Pick<Scan, 'agent' | 'adapters' | 'errors'>): 'solo' | 'misure' | undefined {
  if (qui(scan) === 'PC') return undefined;
  const c = (kind: string) => scan.adapters.some((a) => a.up && a.kind === kind);
  if (!c('wifi') && !c('ethernet')) return c('mobile') ? 'solo' : undefined;
  return scan.errors.some((e) => e.message.indexOf('dati mobili') >= 0) ? 'misure' : undefined;
}
