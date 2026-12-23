import type { Campione, GiudizioVivo, MomentoVivo, RispostaViva } from '../../engine/diretta';
import type { Disegno } from './disegni';
import type { Tono } from './figure';
import { STELLE, type StellaId } from './frasi';
import { bande, CHE, cupola, male, type Quadro, type Stella } from './stelle';

// Le quattro stelle del Wi-Fi in diretta, un secondo alla volta. Giudizi e parole vengono dal motore (`engine/diretta.ts`).

/** Una nota non è un avviso: la stella resta a posto. */
export const TONO: Record<GiudizioVivo, Tono> = { niente: 'niente', ok: 'ok', info: 'ok', attenzione: 'attenzione', problema: 'problema' };
const grande = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

type Viva = (typeof STELLE)['wifi'][number]['id'] & StellaId;
const DISEGNI: Record<Viva, (c: Campione, r: RispostaViva) => Disegno | null> = {
  segnale: (c) => ({ tipo: 'segnale', dbm: c.collegato ? c.rssi : undefined, stanze: [] }),
  canale: (c) => (c.mia && c.vicini ? bande(c.mia, c.reti ?? []) : null),
  velocita: (c) => (c.rx || c.tx ? { tipo: 'corsie', giu: c.rx ?? 0, su: c.tx ?? 0 } : null),
  protezione: (c, r) => (c.sicurezza ? { tipo: 'scudo', buchi: cupola(r.valori.map((v) => TONO[v.tono])) } : null),
};
const VISTO: Partial<Record<Viva, string>> = { segnale: 'L’antenna è al centro, e il PC è una stella: più il segnale è debole, più è lontana. Camminando si sposta.' };

/** `analisi`: le stelle dell'ultima analisi, da cui viene il passo del piano. `simulata`: è la rete dimostrativa. */
export function quadroVivo({ c, risposte, frase }: MomentoVivo, analisi?: Quadro, simulata = false): Quadro {
  const stelle = STELLE.wifi.map(({ id, nome }, i): Stella => {
    const r = risposte[i], tono = TONO[r.tono], disegno = DISEGNI[id](c, r);
    return {
      id, nome, tono, titolo: r.titolo, sotto: grande(r.sotto), breve: r.breve, perche: '', misura: '', che: disegno && c.collegato ? VISTO[id] ?? CHE[id] : '', disegno, giudizi: [],
      azione: male(tono) ? analisi?.stelle[i].azione : undefined,
    };
  });
  const passo = stelle.find((s) => s.tono === 'problema' && s.azione) ?? stelle.find((s) => s.azione);
  return {
    stelle, frase: frase.frase, detta: frase.detta, perche: (simulata ? 'Sono letture simulate: senza l’agente non si misura niente. ' : '') + frase.perche, misura: '', fare: frase.fare,
    azione: passo?.azione!.id,
  };
}
