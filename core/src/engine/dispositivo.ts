import type { Scan } from './types';

/** Chi ha misurato, nelle frasi: «PC» e «telefono» vogliono gli stessi articoli. */
export const qui = (scan: Pick<Scan, 'agent'>): 'telefono' | 'PC' => (scan.agent.platform === 'android' ? 'telefono' : 'PC');

/**
 * Un telefono può non essere sulla rete da controllare: senza nessuna rete, prima che Android dica com'è collegato, con la sola
 * linea mobile. Oppure ci è, ma le misure uscirebbero dai dati mobili o da una VPN, non si sa da dove uscirebbero, o la rete è
 * cambiata mentre si misurava: lo dice l'agente, con un errore.
 */
export type Fuori = 'niente' | 'muto' | 'mobile' | 'misure' | 'vpn' | 'ignota' | 'cambiata';
export function fuoriRete(scan: Pick<Scan, 'agent' | 'adapters' | 'errors'>): Fuori | undefined {
  if (qui(scan) === 'PC') return undefined;
  const c = (kind: string) => scan.adapters.some((a) => a.up && a.kind === kind), dice = (t: string) => scan.errors.some((e) => e.message.indexOf(t) >= 0);
  if (!c('wifi') && !c('ethernet')) return c('mobile') ? 'mobile' : dice('non ha ancora detto') ? 'muto' : 'niente';
  if (dice('usando i dati mobili')) return 'misure';
  if (dice('usando una VPN')) return 'vpn';
  return dice('non dice da quale rete esce') ? 'ignota' : dice('la rete è cambiata') ? 'cambiata' : undefined;
}

/** Che cosa se ne dice, e che cosa fare: non è un guasto della rete, che non si è vista o si è vista solo in parte. */
export const FUORI: Record<Fuori, { titolo: string; valore: string; perche: string; sintesi: string }> = {
  niente: {
    titolo: 'Connessione di rete',
    valore: 'nessuna',
    perche: 'Il telefono non è collegato a nessuna rete: scegli il Wi-Fi da controllare e ripeti l\'analisi. Se non si collega, controlla la password.',
    sintesi: 'Rete non misurata: il telefono non è collegato a nessuna rete. Scegli il Wi-Fi da controllare e ripeti l\'analisi.',
  },
  muto: {
    titolo: 'Connessione di rete',
    valore: 'non letta',
    perche: 'Android non ha ancora detto come è collegato il telefono: ripeti l\'analisi tra qualche secondo.',
    sintesi: 'Rete non misurata: Android non ha ancora detto come è collegato il telefono. Ripeti l\'analisi tra qualche secondo.',
  },
  mobile: {
    titolo: 'Collegato solo ai dati mobili',
    valore: 'dati mobili',
    perche: 'Il telefono non è collegato al Wi-Fi: non è un guasto della rete, ma così non si può misurare. Collegalo al Wi-Fi da controllare e ripeti l\'analisi.',
    sintesi: 'Rete non misurata: il telefono è collegato solo ai dati mobili. Collegalo al Wi-Fi da controllare e ripeti l\'analisi.',
  },
  misure: {
    titolo: 'Misure uscite dai dati mobili',
    valore: 'non misurato',
    perche:
      'Il telefono è collegato al Wi-Fi ma sta usando i dati mobili, quindi router, Internet e DNS di questa rete non si possono giudicare. Spegni i dati mobili e ripeti l\'analisi. Android fa così quando il Wi-Fi non arriva a Internet: se succede ancora a dati mobili spenti, il guasto è lì.',
    sintesi: 'Rete misurata solo in parte: il telefono sta usando i dati mobili. Spegnili e ripeti l\'analisi.',
  },
  vpn: {
    titolo: 'Misure fermate dalla VPN',
    valore: 'non misurato',
    perche: 'Il telefono è collegato al Wi-Fi ma sta usando una VPN, quindi router, Internet e DNS di questa rete non si possono giudicare. Spegni la VPN e ripeti l\'analisi, poi riaccendila.',
    sintesi: 'Rete misurata solo in parte: il telefono sta usando una VPN. Spegni la VPN e ripeti l\'analisi.',
  },
  ignota: {
    titolo: 'Misure non partite',
    valore: 'non misurato',
    perche: 'Android non ha detto da quale rete esce il telefono, quindi router, Internet e DNS di questa rete non sono stati misurati. Aspetta qualche secondo e ripeti l\'analisi.',
    sintesi: 'Rete misurata solo in parte: Android non ha detto da quale rete esce il telefono. Ripeti l\'analisi tra qualche secondo.',
  },
  cambiata: {
    titolo: 'Rete cambiata durante l\'analisi',
    valore: 'non misurato',
    perche: 'Il telefono ha cambiato rete mentre misurava, quindi le misure di router, Internet e DNS sono state scartate. Resta collegato alla stessa rete e ripeti l\'analisi.',
    sintesi: 'Rete misurata solo in parte: durante l\'analisi il telefono ha cambiato rete. Resta collegato alla stessa e ripeti l\'analisi.',
  },
};

/** Chi risponde al posto dei siti di prova (un altro codice, un certificato non suo) è di solito una pagina di accesso da completare. */
export function dietroPortale(scan: Pick<Scan, 'agent' | 'internet'>): boolean {
  const http = scan.internet?.http ?? [];
  return qui(scan) !== 'PC' && !http.some((h) => h.ok) && http.some((h) => h.status || /x509|certificat/i.test(h.error ?? ''));
}
