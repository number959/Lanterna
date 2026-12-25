import { piuForte, type Campione, type GiudizioVivo, type MomentoVivo, type RispostaViva } from '../../engine/diretta';
import type { Aria } from './corpi';
import { forza, quante, SCIA, type Disegno } from './disegni';
import type { Tono } from './figure';
import { STELLE, type StellaId } from './frasi';
import { TELEFONO } from '../telefono';
import { bande, CHE, cupola, dettoDa, type Quadro, type Stella } from './stelle';

// Le quattro stelle del Wi-Fi in diretta, un secondo alla volta. Giudizi e parole vengono dal motore (`engine/diretta.ts`).

/** Una nota non è un avviso: la stella resta a posto. */
export const TONO: Record<GiudizioVivo, Tono> = { niente: 'niente', ok: 'ok', info: 'ok', attenzione: 'attenzione', problema: 'problema' };
const grande = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** I momenti prima dell'ultimo, ognuno al posto dei secondi che ha: dove le letture mancano c'è un buco. */
export function scia(momenti: readonly MomentoVivo[]): MomentoVivo[] {
  const { quando } = momenti[momenti.length - 1], v: MomentoVivo[] = [];
  for (const m of momenti.slice(-SCIA - 1, -1)) {
    const fa = Math.round((quando - m.quando) / 1000);
    if (fa > 0 && fa <= SCIA) v[fa - 1] = m;
  }
  return v;
}

type Viva = (typeof STELLE)['wifi'][number]['id'] & StellaId;
const DISEGNI: Record<Viva, (c: Campione, r: RispostaViva, momenti: readonly MomentoVivo[]) => Disegno | null> = {
  segnale(c, _, momenti) {
    const prima = scia(momenti);
    return {
      tipo: 'segnale', dbm: c.collegato ? c.rssi : undefined, stanze: [], quando: momenti[momenti.length - 1].quando,
      scia: Array.from({ length: SCIA }, (_, j) => {
        const p = prima[j]?.memoria.passi.slice(-1)[0];
        return p?.collegato ? p.rssi : undefined;
      }),
      altro: piuForte(c),
    };
  },
  canale: (c) => (c.mia && c.vicini ? bande(c.mia, c.reti ?? []) : null),
  velocita: (c) => (c.rx || c.tx ? { tipo: 'corsie', giu: c.rx ?? 0, su: c.tx ?? 0, persi: c.persi } : null),
  protezione: (c, r) => (c.sicurezza ? { tipo: 'scudo', buchi: cupola(r.valori.map((v) => TONO[v.tono])) } : null),
};
const VISTO: Partial<Record<Viva, string>> = {
  segnale: 'L’antenna è al centro, e il PC è una stella: più il segnale è debole, più è lontana. Camminando si sposta, e dietro lascia la scia degli ultimi 40 secondi.',
  velocita: `${CHE.velocita} Una cometa che si spegne in viaggio è una risposta persa.`,
};
/** Che cosa si vede nel disegno. */
const visto = (id: Viva, d: Disegno) => dettoDa(VISTO[id] ?? CHE[id]!, TELEFONO) + (d.tipo === 'segnale' && d.altro !== undefined ? ' L’altra antenna è un access point della stessa rete, che all’ultima ricerca arrivava più forte.' : '');

/** Che cosa ne mostra la costellazione. Quello che non si misura non si vede: niente perle senza velocità, niente ambra senza occupazione. */
const aria = (c: Campione): Aria => ({
  forza: c.collegato ? Math.max(0.04, forza(c.rssi)) : 0, perle: quante(c.rx ?? c.tx ?? 0),
  passo: !c.collegato || c.senza || c.persi === 100 ? 0 : 1 / (1.6 + Math.min(100, c.risposta ?? 5) / 12),
  ripetuti: c.ripetuti ?? 0, occupato: c.occupato ?? 0,
});

/** L'ultimo momento è quello che si guarda. `simulata`: è la rete dimostrativa. Il piano d'azione è dell'analisi e qui non entra: può parlare di un'altra misura, o di un'altra rete. */
export function quadroVivo(momenti: readonly MomentoVivo[], simulata = false): Quadro {
  const { c, risposte, frase } = momenti[momenti.length - 1];
  const stelle = STELLE.wifi.map(({ id, nome }, i): Stella => {
    const r = risposte[i], disegno = DISEGNI[id](c, r, momenti);
    return { id, nome, tono: TONO[r.tono], titolo: r.titolo, sotto: grande(r.sotto), breve: r.breve, perche: '', misura: '', che: disegno && c.collegato ? visto(id, disegno) : '', disegno, giudizi: [] };
  });
  return { stelle, aria: aria(c), frase: frase.frase, detta: frase.detta, perche: (simulata ? 'Sono letture simulate: senza l’agente non si misura niente. ' : '') + frase.perche, misura: '', fare: frase.fare };
}
