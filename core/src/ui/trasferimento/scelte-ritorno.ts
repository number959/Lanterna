import { agenteDemo } from '../../demo/trasferimento';
import { anteprimaRitorno, avviaRitorno, leggiCopia, ritornoInfo } from '../api';
import { ascoltaDefender, defender, staIn } from '../defender';
import { readError } from '../errors';
import { chiave, senza } from './selezione';
import type { Trasferimento } from './stato';
import type { CartellaNota, InfoRitorno, LetturaCopia, PianoRitorno, ScelteRitorno } from './tipi';

// Scelte della scheda «Ritorno sul PC nuovo», passo per passo. Vivono fuori dalla pagina, come quelle della copia.

/** Le copie si rileggono finché se ne sceglie una. */
const OGNI = 3000;
/** Le scelte che spostano dei file: con una nuova l'anteprima non vale più. */
const SPOSTANO: (keyof ScelteRitorno)[] = ['oneDrive', 'server', 'vecchiaOneDrive', 'appData', 'nascostiSistema'];

export interface IstantaneaRitorno {
  /** Copie trovate e utente che riceve i file; null finché non si legge. */
  info: InfoRitorno | null;
  /** 1 scegli la copia, 2 abbina, 3 controlla: gli altri due passi li fa il lavoro. */
  passo: 1 | 2 | 3;
  /** Percorso della copia scelta, o "". */
  copia: string;
  lettura: LetturaCopia | null;
  scelte: ScelteRitorno;
  /** L'ultima anteprima: con attesa «anteprima» ne sta arrivando un'altra. */
  piano: PianoRitorno | null;
  attesa: '' | 'lettura' | 'anteprima' | 'avvio';
  errore: string;
  /** L'elenco delle copie non si legge. */
  erroreCopie: string;
  /** Lo spazio non basta: si aspetta il sì del tecnico. */
  chiede: boolean;
  /** L'ultimo ritorno finito non si mostra più: se ne prepara un altro. */
  nascosto: boolean;
}

const vuoto = { passo: 1 as const, copia: '', lettura: null, piano: null, attesa: '' as const, errore: '', chiede: false };
const nessuna: ScelteRitorno = {
  profilo: '', assegnate: {}, inOriginale: [], oneDrive: '', server: '', vecchiaOneDrive: false, appData: false, nascostiSistema: false, rileggi: false, zona: true, parallelo: 0,
};

export type SceltaRitorno = ReturnType<typeof ritorno>;

function ritorno(t: Trasferimento, agente: boolean) {
  const a = agente ? { ritorno: ritornoInfo, leggiCopia, anteprima: anteprimaRitorno } : agenteDemo;
  let snap: IstantaneaRitorno = { ...vuoto, info: null, erroreCopie: '', scelte: nessuna, nascosto: false };
  const ascolti = new Set<() => void>();
  const metti = (p: Partial<IstantaneaRitorno>) => {
    snap = { ...snap, ...p };
    ascolti.forEach((f) => f());
  };

  let legge = false;
  async function leggiCopie() {
    if (legge) return;
    legge = true;
    try {
      const info = await a.ritorno();
      const ce = info.copie.some((c) => c.percorso === snap.copia);
      metti({ info, erroreCopie: '', ...(snap.passo === 1 && !snap.attesa && !ce && { copia: '', lettura: null }) });
    } catch (e) {
      metti({ erroreCopie: readError(e) });
    } finally {
      legge = false;
    }
  }

  let ferma = new AbortController();
  /** Chiede dove andrebbe ogni file: vale solo l'ultima risposta. */
  async function anteprima() {
    ferma.abort();
    const { signal } = (ferma = new AbortController());
    metti({ passo: 3, attesa: 'anteprima', errore: '' });
    try {
      const piano = await a.anteprima({ copia: snap.copia, scelte: snap.scelte }, signal);
      if (!signal.aborted) metti({ piano, attesa: '' });
    } catch (e) {
      if (!signal.aborted) metti({ piano: null, attesa: '', errore: readError(e) });
    }
  }

  async function avanti() {
    if (snap.attesa) return;
    if (snap.passo > 1) return anteprima();
    if (snap.lettura) return metti({ passo: 2 }); // tornando indietro le scelte restano
    metti({ attesa: 'lettura', errore: '' });
    try {
      const lettura = await a.leggiCopia(snap.copia);
      // Una cartella con un nome che somiglia si suggerisce: abbinarla da soli mescolerebbe i file.
      metti({ lettura, scelte: { ...lettura.suggerite, assegnate: {} }, passo: 2, attesa: '' });
    } catch (e) {
      metti({ attesa: '', errore: readError(e) });
    }
  }

  const nuovo = () => metti({ ...vuoto, nascosto: true });

  /** Un ritorno avviato da qui, finché non finisce. */
  let avviato = false;
  /** Un ritorno finito senza esito non è partito: se dopo l'anteprima è comparsa una domanda, un'altra anteprima la mostra. */
  function seNonParte() {
    const l = t.leggi().info?.lavoro;
    if (!avviato || snap.attesa === 'avvio' || !l || l.inCorso) return;
    avviato = false;
    if (!l.stato.esito) void anteprima();
  }
  t.ascolta(seNonParte);

  /** Un controllo virus finito cambia che cosa resta nella copia: l'anteprima si rifà. */
  let visto = defender().controllo;
  ascoltaDefender(() => {
    const { controllo } = defender();
    if (controllo === visto) return;
    visto = controllo;
    if (controllo?.result && snap.passo === 3 && staIn(controllo.path, snap.copia)) void anteprima();
  });

  return {
    ascolta: (f: () => void) => {
      ascolti.add(f);
      return () => {
        ascolti.delete(f);
      };
    },
    leggi: () => snap,
    /** La scheda mostra i primi passi: tiene aggiornate le copie. Restituisce come smettere. */
    segui: () => {
      void leggiCopie();
      const id = setInterval(leggiCopie, OGNI);
      return () => clearInterval(id);
    },
    scegliCopia: (copia: string) => metti({ copia, lettura: null, errore: '', nascosto: true }),
    /** Legge la copia, o mostra che cosa farebbe il ritorno. */
    avanti,
    indietro: () => {
      ferma.abort();
      metti({ passo: snap.passo === 3 ? 2 : 1, piano: null, attesa: '', errore: '', nascosto: true });
    },
    imposta: (p: Partial<ScelteRitorno>) => {
      metti({ scelte: { ...snap.scelte, ...p }, nascosto: true });
      if (SPOSTANO.some((k) => k in p)) void anteprima();
    },
    /** Dove va una cartella che stava fuori dai profili: "" per «Dati dal PC vecchio». */
    assegna: (radice: string, dove: '' | 'originale' | CartellaNota) => {
      const assegnate = senza(snap.scelte.assegnate, (k) => k === chiave(radice));
      const inOriginale = snap.scelte.inOriginale.filter((r) => r !== radice);
      if (dove === 'originale') inOriginale.push(radice);
      else if (dove) assegnate[radice] = dove;
      metti({ scelte: { ...snap.scelte, assegnate, inOriginale }, nascosto: true });
    },
    /** La prima volta, se lo spazio non basta, chiede soltanto. */
    avvia: async () => {
      if (snap.attesa || !snap.piano) return;
      if (!snap.chiede && snap.piano.riepiloghi.some((r) => !r.basta)) return metti({ chiede: true });
      metti({ attesa: 'avvio', errore: '', chiede: false });
      try {
        await avviaRitorno({ copia: snap.copia, scelte: snap.scelte });
        avviato = true;
        await t.dopoAzione();
        metti({ attesa: '', nascosto: false });
        seNonParte();
      } catch (e) {
        metti({ attesa: '', errore: readError(e) });
      }
    },
    annullaAvvio: () => metti({ chiede: false }),
    /** Dopo un ritorno interrotto o con errori: la stessa copia con le stesse scelte, se la pagina le ha ancora. */
    rifai: async () => {
      if (!snap.lettura) return nuovo();
      metti({ nascosto: true });
      await anteprima();
    },
    nuovo,
  };
}

const perStato = new WeakMap<Trasferimento, SceltaRitorno>();

/** Le scelte che vanno con lo stato t: le stesse a ogni apertura della pagina. */
export function ritornoDi(t: Trasferimento, agente: boolean): SceltaRitorno {
  let s = perStato.get(t);
  if (!s) perStato.set(t, (s = ritorno(t, agente)));
  return s;
}
