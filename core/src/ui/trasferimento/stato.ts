import { useEffect, useSyncExternalStore } from 'react';
import { infoDemo } from '../../demo/trasferimento';
import { trasferimentoInfo } from '../api';
import { readError } from '../errors';
import type { InfoTrasferimento } from './tipi';

// Stato del trasferimento dati, letto dall'agente a intervalli finché la pagina è aperta. Vive fuori dalla pagina, che si
// rimonta a ogni cambio di sezione: la copia intanto va avanti nell'agente.

/** Con un lavoro in corso si rilegge a ogni giro. */
const OGNI = 1000;
/** Altrimenti un giro sì e uno no… */
const FERMO = 1500;
/** …e solo per questo tempo (ms) dopo un'azione. */
const DOPO_AZIONE = 30000;

export interface IstantaneaTrasferimento {
  info: InfoTrasferimento | null;
  /** Ultima lettura non riuscita. */
  errore: string;
}

export type Trasferimento = ReturnType<typeof trasferimento>;

/** Senza agente restano i dati dimostrativi e non si chiede niente. */
export function trasferimento(agente: boolean) {
  let snap: IstantaneaTrasferimento = { info: agente ? null : infoDemo, errore: '' };
  const ascolti = new Set<() => void>();
  // Vale solo la risposta all'ultima richiesta: una lettura partita prima di un'azione non ne nasconde il risultato.
  let ultima = 0;
  let inViaggio = 0;
  let letto = 0;
  let fino = 0;

  const metti = (p: Partial<IstantaneaTrasferimento>) => {
    snap = { ...snap, ...p };
    ascolti.forEach((f) => f());
  };

  async function ricarica() {
    if (!agente) return;
    const n = ++ultima;
    letto = Date.now();
    inViaggio++;
    try {
      const info = await trasferimentoInfo();
      if (n === ultima) metti({ info, errore: '' });
    } catch (e) {
      if (n === ultima) metti({ errore: readError(e) });
    } finally {
      inViaggio--;
    }
  }

  function tick() {
    if (inViaggio) return; // l'ultima non ha ancora risposto
    const ora = Date.now();
    if (snap.info?.lavoro?.inCorso || ((!snap.info || ora < fino) && ora - letto >= FERMO)) void ricarica();
  }

  return {
    ascolta: (f: () => void) => {
      ascolti.add(f);
      return () => {
        ascolti.delete(f);
      };
    },
    leggi: () => snap,
    /** La pagina è aperta: legge subito e poi a intervalli. Restituisce come smettere. */
    segui: () => {
      if (!agente) return () => {};
      void ricarica();
      const id = setInterval(tick, OGNI);
      return () => clearInterval(id);
    },
    /** Da chiamare dopo ogni azione: lo stato si rilegge subito e per un po'. */
    dopoAzione: () => {
      fino = Date.now() + DOPO_AZIONE;
      return ricarica();
    },
  };
}

let corrente: Trasferimento | undefined;

export function useTrasferimento(agente: boolean): Trasferimento {
  const t = (corrente ??= trasferimento(agente));
  useEffect(() => t.segui(), [t]);
  return t;
}

export const useIstantaneaTrasferimento = (t: Trasferimento) => useSyncExternalStore(t.ascolta, t.leggi, t.leggi);
