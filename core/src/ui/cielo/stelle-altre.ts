import type { Analysis, PlanItem } from '../../engine';
import { fraseIntera } from './frasi';
import { bello, conta, corto, DI_TONO, misura, primo, quadroVuoto, stellaDi, type Quadro, type Stella } from './stelle';

// Le quattro stelle delle pagine che non vengono dai giudizi: il piano, il monitor, la guida, l'inventario, il trasferimento.
// Anche qui solo conti: niente che Polaris non sappia già.

/** Quattro posti senza stella, e perché. */
const vuoto = (frase: string, perche: string): Quadro => ({ ...quadroVuoto(), frase, perche });
const PAROLE = ['', 'Una', 'Due', 'Tre', 'Quattro', 'Cinque', 'Sei', 'Sette', 'Otto', 'Nove'];

// ---- Piano d'azione --------------------------------------------------------------------------------------------------------------
/** Il piano si fa a quattro azioni per volta: qual è il gruppo da fare. Quando le quattro sono fatte arrivano le altre. */
export function gruppoDelPiano(plan: readonly PlanItem[], fatti: readonly string[]): number {
  const i = plan.findIndex((p) => fatti.indexOf(p.action.id) < 0);
  return Math.floor((i < 0 ? Math.max(0, plan.length - 1) : i) / 4);
}

/** Le quattro azioni di un gruppo. `fatti`: quelle che il tecnico ha segnato come fatte; che lo siano davvero lo dice la prossima analisi. */
export function quadroPiano(a: Analysis | null, fatti: readonly string[], gruppo: number, attesa = false): Quadro {
  if (!a) return attesa ? vuoto('Il piano arriva con l’analisi.', 'Prima finisco di misurare, poi ti dico da dove cominciare.') : vuoto('Non c’è ancora un piano.', 'Nasce dall’analisi: falla partire da qui sotto.');
  const stelle = quadroVuoto().stelle.map((posto, i): Stella => {
    const n = gruppo * 4 + i, p = a.plan[n];
    if (!p) return posto;
    const suoi = a.findings.filter((f) => p.findings.indexOf(f.id) >= 0), q = primo(suoi) ?? suoi[0], altri = suoi.filter((f) => f !== q), fatto = fatti.indexOf(p.action.id) >= 0;
    return {
      id: p.action.id, nome: `${n + 1}. ${stellaDi(q)[2]}`, titolo: bello(p.action.title), perche: bello(p.action.why), giudizi: [q, ...altri],
      tono: fatto ? 'ok' : DI_TONO[p.severity] ?? 'ok', breve: fatto ? 'fatto' : '', sotto: fatto ? 'Segnato da te: rifai l’analisi per la conferma.' : `${fraseIntera(q)}.`,
      misura: `${misura(q)} Impatto ${p.action.impact}, difficoltà ${p.action.effort}.`,
      che: altri.length ? 'Attorno al guasto ci sono le altre cose che si sistemano con la stessa azione.' : 'Al centro c’è il guasto: quando lo segni come fatto, la stella guarisce.',
      disegno: { tipo: 'catena', seguito: altri.map((f) => corto(f.title)) },
    };
  });
  const da = a.plan.filter((p) => fatti.indexOf(p.action.id) < 0), gia = a.plan.length - da.length, di = (s: string) => da.filter((p) => p.severity === s).length;
  if (!da.length) return { stelle, misura: '', fare: '', ...(gia ? { frase: 'Non c’è più niente da fare.', perche: 'Rifai l’analisi per esserne sicuro.' } : { frase: 'Non c’è niente da sistemare.', perche: 'L’analisi non ha trovato niente da correggere.' }) };
  const pesi = [conta(di('crit'), 'grave', 'gravi'), conta(di('warn'), 'da migliorare', 'da migliorare'), conta(di('info'), 'consiglio', 'consigli')].filter((x) => x.charAt(0) !== '0');
  return {
    stelle, fare: '', frase: `${PAROLE[da.length] ?? da.length} ${da.length === 1 ? 'cosa' : 'cose'} da sistemare.`,
    perche: `${da.length > 4 ? 'Queste sono le prime, in ordine' : da.length > 1 ? 'In quest’ordine' : 'È qui sotto'}: quando ne finisci una, la sua stella guarisce.`,
    misura: `${pesi.join(', ')}.${gia ? ` Segnate come fatte: ${gia}.` : ''}`,
  };
}
