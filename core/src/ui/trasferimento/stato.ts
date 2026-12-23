import { useEffect, useSyncExternalStore } from 'react';
import { infoDemo } from '../../demo/trasferimento';
import { fermaLavoro, trasferimentoInfo } from '../api';
import { readError } from '../errors';
import type { InfoTrasferimento } from './tipi';

// Stato del trasferimento dati. Si legge all'avvio e, finché c'è un lavoro in corso, a intervalli: anche dalle altre pagine,
// perché la costellazione nel menu dica a che punto è.

/** Con un lavoro in corso si rilegge a ogni giro. */
const OGNI = 1000;
/** Altrimenti un giro sì e uno no… */
const FERMO = 1500;
/** …e solo per questo tempo (ms) dopo un'azione. */
const DOPO_AZIONE = 30000;

export type Scheda = 'copia' | 'ritorno' | 'mega';

export interface IstantaneaTrasferimento {
  info: InfoTrasferimento | null;
  /** Ultima lettura non riuscita. */
  errore: string;
  /** Scheda scelta; senza, si apre quella dell'ultimo lavoro. */
  scheda?: Scheda;
  /** «Interrompi» confermato: si aspetta che il lavoro si fermi. */
  interrompe: boolean;
}

export type Trasferimento = ReturnType<typeof trasferimento>;

/** Senza agente restano i dati dimostrativi e non si chiede niente. */
export function trasferimento(agente: boolean) {
  let snap: IstantaneaTrasferimento = { info: agente ? null : infoDemo, errore: '', interrompe: false };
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
      if (n === ultima) metti({ info, errore: '', interrompe: snap.interrompe && !!info.lavoro?.inCorso });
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

  /** Da chiamare dopo ogni azione: lo stato si rilegge subito e per un po'. */
  const dopoAzione = () => {
    fino = Date.now() + DOPO_AZIONE;
    return ricarica();
  };

  return {
    ascolta: (f: () => void) => {
      ascolti.add(f);
      return () => {
        ascolti.delete(f);
      };
    },
    leggi: () => snap,
    /** Legge subito e poi a intervalli. Restituisce come smettere. */
    segui: () => {
      if (!agente) return () => {};
      void ricarica();
      const id = setInterval(tick, OGNI);
      return () => clearInterval(id);
    },
    dopoAzione,
    mostra: (scheda: Scheda) => metti({ scheda }),
    /** Ferma il lavoro in corso. */
    interrompi: async () => {
      if (snap.interrompe) return;
      metti({ interrompe: true });
      await fermaLavoro().catch(() => metti({ interrompe: false })); // come sta il lavoro lo dice lo stato
      await dopoAzione();
    },
  };
}

let corrente: Trasferimento | undefined;

/** Lo stato del trasferimento; niente finché non si sa se c'è l'agente. */
export function useTrasferimento(agente?: boolean): Trasferimento | undefined {
  const t = agente === undefined ? undefined : (corrente ??= trasferimento(agente));
  useEffect(() => t?.segui(), [t]);
  return t;
}

const NIENTE: IstantaneaTrasferimento = { info: null, errore: '', interrompe: false }, muto = { ascolta: () => () => {}, leggi: () => NIENTE };
export const useIstantaneaTrasferimento = (t: Pick<Trasferimento, 'ascolta' | 'leggi'> = muto) => useSyncExternalStore(t.ascolta, t.leggi, t.leggi);
