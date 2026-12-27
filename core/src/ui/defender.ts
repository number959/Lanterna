import { useSyncExternalStore } from 'react';
import { agenteDemo } from '../demo/trasferimento';
import type { Scan } from '../engine';
import { runDefender, stopDefender } from './api';
import type { DefenderAction, DefenderResult, Preparazione } from './api';
import { readError } from './errors';

// Le operazioni di Microsoft Defender: una alla volta per tutte le schede. Come i test di velocità, continuano anche cambiando
// pagina. I percorsi del controllo virus stanno solo qui, in memoria: mai nel rapporto né in localStorage.

export interface DefenderRun {
  action: DefenderAction;
  startedAt: number;
  /** Che cosa guarda il controllo virus; "" per le altre operazioni. */
  path: string;
  /** Con che cosa guarda il controllo virus: manca finché si prepara. */
  prep?: Preparazione;
}

/** L'ultimo controllo virus finito: com'è andato, o perché non c'è un esito. */
export interface Controllo {
  path: string;
  result?: DefenderResult;
  errore?: string;
}

export const DEF_LABEL: Record<DefenderAction, string> = { quick: 'Scansione rapida', full: 'Scansione completa', update: 'Aggiornamento delle firme', custom: 'Controllo virus' };

let snap: { run: DefenderRun | null; controllo: Controllo | null } = { run: null, controllo: null };
/** Interrompe un'operazione simulata. */
let annulla: (() => void) | undefined;
const ascolti = new Set<() => void>();
const metti = (p: Partial<typeof snap>) => {
  snap = { ...snap, ...p };
  ascolti.forEach((f) => f());
};

export const defender = () => snap;
export const ascoltaDefender = (f: () => void) => {
  ascolti.add(f);
  return () => {
    ascolti.delete(f);
  };
};
export const useDefender = () => useSyncExternalStore(ascoltaDefender, defender, defender);

export const interrotta = (errore: string) => /interrott/i.test(errore);

/** Un percorso sta dentro un altro, o è lui: senza badare alle maiuscole, come Windows. */
export const staIn = (dir: string, path: string) => {
  const d = `${dir.replace(/\\+$/, '')}\\`.toLowerCase();
  return `${path.replace(/\\+$/, '')}\\`.toLowerCase().slice(0, d.length) === d;
};

/** Esito simulato per le demo: nessuna nuova minaccia, firme di una versione più avanti; un file infetto nella copia sulla penna. */
function simula(action: DefenderAction, path: string, pronto: (prep: Preparazione) => void, scan?: Scan): Promise<DefenderResult> {
  const d = scan?.pc?.defender, prep: Preparazione = { updated: true, signatureAgeDays: 0, cloud: true, network: 'ok', passive: d?.mode === 'passive' };
  const ms = { full: 9000, quick: 5000, update: 2500, custom: 4000 }[action];
  return new Promise((resolve, reject) => {
    const prima = action === 'custom' ? setTimeout(() => pronto(prep), 1500) : undefined;
    const timer = setTimeout(() => {
      const now = new Date().toISOString();
      const fatto = { action, startedAt: now, durationMs: ms, newThreats: 0 };
      if (action === 'custom') {
        const found = agenteDemo.controlla(path);
        return resolve({ ...fatto, newThreats: found.length, threats: null, path, found, prep, message: found.length ? 'Trovata 1 minaccia.' : 'Nessuna minaccia trovata.' });
      }
      const next = d?.signatureVersion?.replace(/\.(\d+)\.0$/, (_, n) => `.${Number(n) + 1}.0`);
      const defender = d
        ? action === 'update'
          ? { ...d, signatureVersion: next, signatureAgeDays: 0, signatureUpdated: now }
          : action === 'quick'
            ? { ...d, quickScanAgeDays: 0, quickScanEnd: now }
            : { ...d, fullScanAgeDays: 0, fullScanEnd: now }
        : undefined;
      resolve({
        ...fatto,
        defender,
        threats: scan?.pc?.threats ?? [],
        message: action === 'update' ? `Firme aggiornate: versione ${next ?? 'più recente'} (simulazione).` : `${DEF_LABEL[action]} completata: nessuna nuova minaccia rilevata (simulazione).`,
      });
    }, ms);
    annulla = () => {
      clearTimeout(prima);
      clearTimeout(timer);
      reject(new Error('operazione interrotta'));
    };
  });
}

interface Opzioni {
  /** Il rapporto mostrato, da cui partono gli esiti simulati. */
  scan?: Scan;
  /** Solo per il controllo virus. */
  path?: string;
  /** Segue un'operazione già partita, cominciata allora. */
  resume?: boolean;
  startedAt?: string;
  prep?: Preparazione;
  done?: (r: DefenderResult) => void;
  fail?: (e: Error) => void;
}

export function startDefender(live: boolean, action: DefenderAction, { scan, path = '', resume, startedAt, prep, done, fail }: Opzioni) {
  if (snap.run) return;
  const virus = action === 'custom';
  const run = (con?: Preparazione, da?: string): DefenderRun => ({ action, path, prep: con, startedAt: (da && Date.parse(da)) || Date.now() });
  metti({ run: run(prep, startedAt), ...(virus && { controllo: null }) });
  const pronto = (con: Preparazione, da?: string) => snap.run?.prep || metti({ run: run(con, da) });
  (live ? runDefender(action, { resume, path, pronto }) : simula(action, path, pronto, scan)).then(
    (result) => {
      metti({ run: null, ...(virus && { controllo: { path: result.path || path, result } }) }); // il percorso è quello guardato davvero
      done?.(result);
    },
    (e) => {
      metti({ run: null, ...(virus && { controllo: { path, errore: readError(e) } }) });
      fail?.(e instanceof Error ? e : new Error(String(e)));
    },
  );
}

/** Un controllo già finito che questa pagina non ha visto, perché è stata ricaricata. */
export const ritrova = (path: string, result: DefenderResult) => {
  if (!snap.run && !snap.controllo) metti({ controllo: { path, result } });
};

/** Interrompe l'operazione in corso; la promessa dice se l'agente l'ha accettato. */
export const fermaDefender = async (live: boolean) => (live ? stopDefender() : annulla?.());

export const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
