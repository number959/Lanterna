import { FINE, fotogramma, U, V } from './motore';
import { NASCITA } from './nascita';
import { VIAGGIO } from './viaggio';
import { forza, MARCHIO } from './marchio';
export const GRUPPI = [
  { nome: 'Nascita della stella', dice: 'Dal buio la polvere si raccoglie e si accende.', film: NASCITA },
  { nome: 'Viaggio tra le stelle', dice: 'Si vola, si incontrano i pezzi della rete e si arriva alla stella.', film: VIAGGIO },
  { nome: 'Il marchio si apre', dice: 'Si comincia dalla stella STARNET, che si apre e poi si ricompone.', film: MARCHIO },
];
export const FILM = GRUPPI.flatMap((g) => g.film);
export { FINE, forza, fotogramma, U, V };
