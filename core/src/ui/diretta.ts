import { useCallback, useEffect, useMemo, useState } from 'react';
import { direttaDemo } from '../demo/diretta';
import type { Bss, Scan } from '../engine';
import { QUI, TELEFONO } from './telefono';
import { momento, SEGUITO_MS, type LetturaWifi, type MomentoVivo } from '../engine/diretta';
import { avviaDiretta, cercaReti, fermaDiretta, statoDiretta, type StatoDiretta } from './api';
import type { Tono } from './cielo/figure';
import { TONO } from './cielo/stelle-vive';
import { readError } from './errors';
import { tieniAcceso } from './telefono';

// Il Wi-Fi in diretta visto dalla pagina: finché è aperta chiede le letture all'agente, una volta al secondo, e le dà al motore.
// Stanno solo nella memoria della pagina: mai nell'analisi, nei rapporti, nello storico o in localStorage.

/** Chi legge la scheda: Polaris.exe, o la rete dimostrativa. */
export interface Agente {
  avvia: () => Promise<unknown>;
  stato: (dopo: number) => Promise<StatoDiretta>;
  cerca: () => Promise<unknown>;
  ferma: () => Promise<unknown>;
}
const POLARIS: Agente = { avvia: avviaDiretta, stato: statoDiretta, cerca: cercaReti, ferma: fermaDiretta };

/** Cinque minuti, come l'agente. */
const QUANTE = 300;
/** Senza una lettura nuova da tanto così, Windows non risponde. */
const FERMO_MS = 10_000;

export interface Sessione {
  letture: LetturaWifi[];
  momenti: MomentoVivo[];
  reti: Bss[];
  cercato?: number;
  /** Quale lavoro dell'agente le ha lette, l'ultima sua lettura vista, e quando è arrivata. */
  inizio?: number;
  vista: number;
  arrivata: number;
  /** Le stelle seguono le letture. Se no restano quelle dell'analisi, e `perche` dice il motivo. */
  viva: boolean;
  perche: string;
}
export const SPENTA: Sessione = { letture: [], momenti: [], reti: [], vista: 0, arrivata: 0, viva: false, perche: '' };

/**
 * Quello che manda l'agente entra nella sessione; una stringa è il motivo per cui non risponde. `cercaNo`: perché l'ultima ricerca
 * delle reti non è riuscita. Sul telefono capita di continuo, perché Android ne concede quattro ogni due minuti, e si dice.
 */
export function accogli(s: Sessione, x: (StatoDiretta & { cercaNo?: string }) | string, ora = Date.now()): Sessione {
  if (typeof x === 'string') return { ...s, viva: false, perche: x };
  // Riaccesa, l'agente conta di nuovo da uno, e finché non ha cercato le reti vale l'elenco di prima.
  const nuova = x.inizio !== s.inizio, cercato = x.cercato ?? s.cercato, reti = x.cercato !== cercato || JSON.stringify(x.reti) === JSON.stringify(s.reti) ? s.reti : x.reti;
  let { letture, momenti } = s, vista = nuova ? 0 : s.vista;
  for (const l of x.letture) {
    if (l.n <= vista) continue; // l'agente l'ha rimandata
    vista = l.n;
    const u = letture[letture.length - 1], indietro = u ? u.quando - l.quando : -1;
    // L'orologio del PC è tornato indietro: di poco si va avanti lo stesso, di tanto si ricomincia.
    if (indietro > SEGUITO_MS) letture = momenti = [];
    // Qui i numeri e le ore salgono sempre.
    letture = [...letture, { ...l, n: (u?.n ?? 0) + 1, quando: indietro < 0 || indietro > SEGUITO_MS ? l.quando : u!.quando + 1 }].slice(-QUANTE);
    const prima = momenti[momenti.length - 1], m = momento(letture, reti, cercato, prima, QUI);
    if (m && m !== prima) momenti = [...momenti, TELEFONO && x.cercaNo ? { ...m, cercaNo: x.cercaNo } : m].slice(-QUANTE);
  }
  const arrivata = nuova || letture !== s.letture ? ora : s.arrivata, muta = x.attiva && ora - arrivata > FERMO_MS, viva = x.attiva && !muta && (s.viva || momenti !== s.momenti);
  const perche = viva ? '' : muta ? `${TELEFONO ? 'Android' : 'Windows'} non risponde. Se ha chiesto il permesso per la posizione, rispondi` : (x.letture.length && letture[letture.length - 1].errore) || x.motivo || s.perche;
  return { letture, momenti, reti, cercato, inizio: x.inizio, vista, arrivata, viva, perche };
}

/** La stella che all'ultima lettura ha cambiato giudizio. */
export function cambiata(momenti: readonly MomentoVivo[]): { i: number; tono: Tono } | undefined {
  const [p, m] = momenti.slice(-2);
  if (!m || m.quando - p.quando > SEGUITO_MS) return undefined;
  const i = m.risposte.findIndex((r, j) => TONO[r.tono] !== TONO[p.risposte[j].tono]);
  return i < 0 ? undefined : { i, tono: TONO[m.risposte[i].tono] };
}

/** Chi rientra subito nella pagina aspetta che la lettura di prima sia ferma. */
let uscita: Promise<unknown> = Promise.resolve();

/** Tiene accesa la lettura e porta quello che arriva, finché non si chiama la funzione che torna. */
export function segui(a: Agente, arriva: (x: StatoDiretta | string) => void): () => void {
  let via = false, accesa = false, dopo = 0, inizio: number | undefined, timer: ReturnType<typeof setTimeout>;
  const giro = async () => {
    let fra = 1000;
    if (document.hidden) accesa = false; // l'agente si ferma da solo: al ritorno si riaccende
    else
      try {
        if (!accesa) await a.avvia();
        let x = await a.stato(dopo);
        // Riaccesa, da qui o da un'altra pagina: conta di nuovo da uno.
        if (x.inizio !== inizio) {
          if (dopo) x = await a.stato(0);
          [inizio, dopo] = [x.inizio, 0];
        }
        if (via) return;
        dopo = x.letture[x.letture.length - 1]?.n ?? dopo;
        accesa = x.attiva;
        arriva(x);
        if (x.scaduta) return;
        if (!accesa) fra = 3000;
      } catch (e) {
        if (via) return;
        accesa = false;
        fra = 3000;
        arriva(readError(e));
      }
    if (!via) timer = setTimeout(() => (corso = giro()), fra);
  };
  let corso = uscita.then(giro);
  return () => {
    via = true;
    clearTimeout(timer);
    // Un avvio ancora in viaggio la riaccenderebbe dopo.
    uscita = corso.then(a.ferma).catch(() => undefined);
  };
}

/** `fonte`: chi legge. `qui`: la pagina del Wi-Fi è aperta e niente la copre. */
export function useDiretta(fonte: 'agente' | 'demo' | null, qui: boolean, scan: Scan | null) {
  const [su, setSu] = useState(true), [s, setS] = useState(SPENTA), [chiesta, setChiesta] = useState(0);
  // Una stanza misurata cambia la scansione dimostrativa, ma la rete è la stessa.
  const quale = fonte === 'demo' ? scan?.agent : undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const agente = useMemo(() => (fonte === 'agente' ? POLARIS : fonte && scan ? direttaDemo(scan) : null), [fonte, quale]);
  useEffect(() => setS(SPENTA), [agente]);
  useEffect(() => {
    if (!agente || !su || !qui) return;
    setS((v) => ({ ...v, perche: '' }));
    const smetti = segui(agente, (x) => {
      setS((v) => accogli(v, x));
      if (typeof x !== 'string' && x.scaduta) setSu(false);
    });
    const lascia = tieniAcceso();
    return () => {
      lascia();
      smetti();
      setS((v) => ({ ...v, viva: false }));
    };
  }, [agente, su, qui]);
  const accendi = useCallback((si: boolean) => (setSu(si), setS((v) => ({ ...v, perche: '' }))), []);
  const cerca = useCallback(async () => {
    setChiesta(Date.now());
    await agente?.cerca();
  }, [agente]);
  // La lettura che dice «sto cercando» arriva uno o due secondi dopo la richiesta.
  const cercando = !!s.letture[s.letture.length - 1]?.cerca || Date.now() - chiesta < 3000;
  return { su, accendi, momenti: s.momenti, viva: s.viva, perche: s.perche, cerca, cercando };
}
