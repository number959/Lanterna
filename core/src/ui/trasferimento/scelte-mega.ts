import { agenteDemo } from '../../demo/trasferimento';
import { accediMega, caricaMega, esciMega, megaInfo } from '../api';
import { readError } from '../errors';
import type { Trasferimento } from './stato';
import type { AccessoMega, InfoMega, RispostaMega } from './tipi';

// Stato della scheda «MEGA»: account, copia da caricare e attese. Vive fuori dalla pagina, come le scelte delle altre
// schede. La password non ci passa: resta nel modulo dell'accesso.

/** Durante un accesso si rilegge a ogni giro, per dire a che punto è… */
const OGNI = 1000;
/** …altrimenti dopo questo tempo. */
const FERMO = 3000;

export interface IstantaneaMega {
  /** Account e copie trovate; null finché non si legge. */
  info: InfoMega | null;
  /** Ultima lettura non riuscita. */
  errore: string;
  /** Percorso della copia di cui chiedere conferma, o "". */
  copia: string;
  /** Email dell'ultimo accesso chiesto. */
  email: string;
  /** Accesso chiesto, senza ancora la risposta. */
  entra: boolean;
  /** Perché l'ultimo accesso non è riuscito, o "". */
  rifiuto: string;
  /** MEGA vuole il codice della verifica in due passaggi, o quello mandato non va bene. */
  codice: '' | 'chiesto' | 'sbagliato';
  /** Secondi prima di poter riprovare ad accedere. */
  attesa: number;
  /** Uscita o caricamento chiesti, senza ancora la risposta. */
  occupato: boolean;
  /** Uscita o caricamento rifiutati. */
  problema: { titolo: string; testo: string } | null;
  /** L'ultimo caricamento finito non si mostra più. */
  nascosto: boolean;
}

export type SceltaMega = ReturnType<typeof mega>;

function mega(t: Trasferimento, agente: boolean) {
  const leggi = agente ? megaInfo : agenteDemo.mega;
  let snap: IstantaneaMega = { info: null, errore: '', copia: '', email: '', entra: false, rifiuto: '', codice: '', attesa: 0, occupato: false, problema: null, nascosto: false };
  const ascolti = new Set<() => void>();
  const metti = (p: Partial<IstantaneaMega>) => {
    snap = { ...snap, ...p };
    ascolti.forEach((f) => f());
  };

  let orologio: ReturnType<typeof setInterval> | undefined;
  /** Conta i secondi che mancano al prossimo accesso. */
  function aspetta(secondi: number) {
    const fino = Date.now() + secondi * 1000;
    const conta = () => {
      const attesa = Math.max(0, Math.ceil((fino - Date.now()) / 1000));
      if (!attesa) clearInterval(orologio);
      if (attesa !== snap.attesa) metti({ attesa });
    };
    clearInterval(orologio);
    orologio = setInterval(conta, 250);
    conta();
  }

  // Vale solo la risposta all'ultima richiesta: una lettura partita prima di un'azione non ne nasconde il risultato.
  let ultima = 0;
  let inViaggio = 0;
  let letto = 0;
  async function rileggi() {
    const n = ++ultima;
    letto = Date.now();
    inViaggio++;
    try {
      const info = await leggi();
      if (n !== ultima) return;
      metti({ info, errore: '', ...(!info.copie.some((c) => c.percorso === snap.copia) && { copia: '' }) });
      if (info.attesa > 0) aspetta(info.attesa);
    } catch (e) {
      if (n === ultima) metti({ errore: readError(e) });
    } finally {
      inViaggio--;
    }
  }

  async function avvia(copia: string) {
    if (snap.occupato) return;
    metti({ occupato: true });
    try {
      await caricaMega(copia);
      await t.dopoAzione();
      metti({ occupato: false, copia: '', nascosto: false });
    } catch (e) {
      await rileggi(); // se MEGA ha chiuso la sessione la copia resta scelta, per dopo l'accesso
      metti({ occupato: false, problema: { titolo: 'Il caricamento non parte', testo: readError(e) }, ...(snap.info?.accesso && { copia: '' }) });
    }
  }

  let ferma = new AbortController();

  return {
    ascolta: (f: () => void) => {
      ascolti.add(f);
      return () => {
        ascolti.delete(f);
      };
    },
    leggi: () => snap,
    /** La scheda è aperta e non si carica: tiene aggiornati account e copie. Restituisce come smettere. */
    segui: () => {
      void rileggi();
      const id = setInterval(() => {
        if (!inViaggio && (snap.entra || Date.now() - letto >= FERMO)) void rileggi();
      }, OGNI);
      return () => clearInterval(id);
    },
    /** Dà vero se MEGA vuole il codice: il modulo tiene la password per il tentativo dopo. */
    accedi: async (a: AccessoMega): Promise<boolean> => {
      if (snap.entra || snap.attesa) return false;
      const { signal } = (ferma = new AbortController());
      metti({ entra: true, rifiuto: '', email: a.email });
      let r: RispostaMega;
      try {
        r = await accediMega(a, signal);
      } catch (e) {
        r = { error: signal.aborted ? '' : readError(e) };
      }
      const entrato = !r.error && !signal.aborted;
      if (entrato) await rileggi(); // prima di togliere «Accesso in corso…», così il modulo non ricompare un attimo
      metti({ entra: false, rifiuto: r.error ?? '', codice: !r.codice ? '' : a.codice ? 'sbagliato' : 'chiesto' });
      if (r.attesa) aspetta(r.attesa);
      if (!entrato) await rileggi();
      return !!r.codice;
    },
    annulla: () => ferma.abort(),
    esci: async () => {
      if (snap.occupato) return;
      metti({ occupato: true });
      const problema = await esciMega().then(
        () => null,
        (e) => ({ titolo: 'Non posso uscire adesso', testo: readError(e) }),
      );
      await rileggi();
      metti({ occupato: false, problema });
    },
    /** Sceglie la copia di cui chiedere conferma; con "" si torna alle copie. */
    scegli: (copia: string) => metti({ copia, nascosto: true }),
    carica: () => avvia(snap.copia),
    /** Dopo un caricamento interrotto o con errori: la stessa copia, senza rifare la domanda se si è ancora collegati. */
    riprova: async (copia: string) => {
      if (snap.info?.accesso) await avvia(copia);
      else metti({ copia, nascosto: true });
    },
    chiudiProblema: () => metti({ problema: null }),
  };
}

const perStato = new WeakMap<Trasferimento, SceltaMega>();

/** Lo stato di MEGA che va con lo stato t: lo stesso a ogni apertura della pagina. */
export function megaDi(t: Trasferimento, agente: boolean): SceltaMega {
  let s = perStato.get(t);
  if (!s) perStato.set(t, (s = mega(t, agente)));
  return s;
}

/** Dalle altre schede: apre «MEGA» con quella copia già scelta. */
export function mandaSuMega(t: Trasferimento, agente: boolean, copia: string) {
  megaDi(t, agente).scegli(copia);
  t.mostra('mega');
}
