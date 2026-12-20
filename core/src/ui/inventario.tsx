import { ClipboardList } from 'lucide-react';
import { m } from 'motion/react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { aggiornaExcel, inventarioStato, reteInventario, salvaNomi, salvaPC, scegliStruttura } from './api';
import type { EsitoSalva, NomiInv, ReteInventario, RichiestaSalva, RigaInv, StatoInventario } from './api';
import { readError } from './errors';
import { rise } from './motion';

// Inventario tecnico: lo stato che condividono dialoghi, barra e pagina. I
// file stanno nella cartella Inventario accanto a Polaris.exe e li scrive solo
// l'agente, e solo con un OK del tecnico: qui niente localStorage, le
// modifiche della tabella restano in memoria finché non si salvano.

/** Nomi che si cambiano dalla tabella (le note solo dal dialogo). */
export type CampoTabella = 'nome' | 'stanza' | 'utente';
/** Lunghezze massime, come le controlla l'agente. */
export const LIMITI: Record<keyof NomiInv, number> = { nome: 40, stanza: 40, utente: 64, note: 500 };
const OGNI = 2000;
/** Dopo un'azione lo stato si rilegge per questo tempo (ms). */
const DOPO_AZIONE = 30000;

export interface Istantanea {
  stato: StatoInventario | null;
  /** Lettura dello stato non riuscita. */
  errore: string;
  /** Modifiche della tabella non ancora salvate, per PC. */
  modifiche: Record<string, Partial<Pick<NomiInv, CampoTabella>>>;
  /** Scansioni salvate: si rilegge quando cambia stato.rete.firma. */
  rete: ReteInventario | null;
  erroreRete: string;
}

/** Le righe con modifiche diverse dai nomi salvati, ognuna con tutti e quattro i nomi. */
export function righeCambiate(pc: RigaInv[], modifiche: Istantanea['modifiche']): (NomiInv & { id: string })[] {
  const out: (NomiInv & { id: string })[] = [];
  for (const r of pc) {
    const md = modifiche[r.id];
    if (!md) continue;
    const nomi = { nome: md.nome ?? r.nome, stanza: md.stanza ?? r.stanza, utente: md.utente ?? r.utente, note: r.note };
    if (nomi.nome !== r.nome || nomi.stanza !== r.stanza || nomi.utente !== r.utente) out.push({ id: r.id, ...nomi });
  }
  return out;
}

export type Inventario = ReturnType<typeof inventario>;

export function inventario() {
  let snap: Istantanea = { stato: null, errore: '', modifiche: {}, rete: null, erroreRete: '' };
  const ascolti = new Set<() => void>();
  // Vale solo la risposta all'ultima richiesta dello stato: una lettura
  // partita prima di un'azione non riporta indietro il suo risultato.
  let ultima = 0;
  let letture = 0; // letture dello stato in viaggio
  let fino = 0;
  let mostrata = ''; // analisi per cui il dialogo di salvataggio è già comparso
  let chiaveRete = ''; // struttura e firma della rete letta (o in lettura)
  let ultimaRete = 0;

  const metti = (p: Partial<Istantanea>) => {
    snap = { ...snap, ...p };
    ascolti.forEach((f) => f());
  };
  const agisci = () => {
    fino = Date.now() + DOPO_AZIONE;
  };

  async function leggiRete(chiave: string) {
    chiaveRete = chiave;
    const n = ++ultimaRete;
    try {
      const rete = await reteInventario();
      if (n === ultimaRete) metti({ rete, erroreRete: '' });
    } catch (e) {
      if (n !== ultimaRete) return;
      chiaveRete = ''; // la prossima lettura dello stato riprova
      metti({ erroreRete: readError(e) });
    }
  }

  function nuovo(n: number, stato: StatoInventario) {
    if (n !== ultima) return;
    const prima = snap.stato?.scelta?.id;
    const id = stato.scelta?.id;
    // La rete di un'altra struttura non si mostra neanche per un momento.
    metti(id === prima ? { stato, errore: '' } : { stato, errore: '', rete: null, erroreRete: '' });
    if (!id) {
      chiaveRete = '';
      ultimaRete++;
      return;
    }
    const chiave = `${id}\n${stato.rete.firma}`;
    if (chiave !== chiaveRete) void leggiRete(chiave);
  }

  async function ricarica() {
    const n = ++ultima;
    letture++;
    try {
      nuovo(n, await inventarioStato());
    } catch (e) {
      if (n === ultima) metti({ errore: readError(e) });
    } finally {
      letture--;
    }
  }

  function tick() {
    const s = snap.stato;
    if (letture) return; // l'ultima non ha ancora risposto
    if (!s || s.corrente.lettura === 'in corso' || s.excel.stato === 'in corso' || Date.now() < fino) void ricarica();
  }

  async function scegli(s: { id: string } | { nuova: string } | { nessuna: true }) {
    agisci();
    const n = ++ultima;
    try {
      nuovo(n, await scegliStruttura(s));
    } catch (e) {
      void ricarica(); // per esempio una struttura sparita: l'elenco si aggiorna
      throw e;
    }
  }

  async function salva(r: RichiestaSalva): Promise<EsitoSalva> {
    agisci();
    const es = await salvaPC(r);
    void ricarica();
    return es;
  }

  function modifica(id: string, campo: CampoTabella, valore: string) {
    metti({ modifiche: { ...snap.modifiche, [id]: { ...snap.modifiche[id], [campo]: valore } } });
  }

  async function salvaModifiche() {
    const inviate = snap.modifiche;
    const righe = righeCambiate(snap.stato?.pc ?? [], inviate);
    if (righe.length) {
      agisci();
      const n = ++ultima;
      const stato = await salvaNomi(righe);
      nuovo(n, stato);
    }
    // Le modifiche fatte mentre si salvava restano.
    const resto = { ...snap.modifiche };
    for (const id of Object.keys(inviate)) if (resto[id] === inviate[id]) delete resto[id];
    metti({ modifiche: resto });
  }

  async function excel() {
    agisci();
    await aggiornaExcel();
    await ricarica();
  }

  return {
    ascolta: (f: () => void) => {
      ascolti.add(f);
      return () => {
        ascolti.delete(f);
      };
    },
    leggi: () => snap,
    ricarica,
    tick,
    scegli,
    salva,
    modifica,
    annullaModifiche: () => metti({ modifiche: {} }),
    salvaModifiche,
    excel,
    /** Analisi per cui aprire il dialogo di salvataggio, o "". */
    daMostrare: () => {
      const s = snap.stato;
      return s?.scelta && s.corrente.analisi && s.corrente.analisi !== mostrata && !s.corrente.id ? s.corrente.analisi : '';
    },
    segnaMostrato: (analisi: string) => {
      mostrata = analisi;
      metti({});
    },
  };
}

/** L'inventario dell'agente: si legge all'avvio e si aggiorna mentre qualcosa è in corso. */
export function useInventario(agente: boolean): Inventario {
  const [inv] = useState(inventario);
  useEffect(() => {
    if (!agente) return;
    void inv.ricarica();
    const t = setInterval(inv.tick, OGNI);
    return () => clearInterval(t);
  }, [agente, inv]);
  return inv;
}

export const useIstantanea = (inv: Inventario) => useSyncExternalStore(inv.ascolta, inv.leggi, inv.leggi);

function Intro({ titolo, children }: { titolo: ReactNode; children: ReactNode }) {
  return (
    <m.section variants={rise} className="card infra-intro">
      <span className="infra-mark" aria-hidden>
        <ClipboardList size={26} />
      </span>
      <div style={{ minWidth: 0 }}>
        <h2>{titolo}</h2>
        {children}
      </div>
    </m.section>
  );
}

/** Barra in fondo: la rifà il compito 14. */
export function InventarioBarra(_p: { inv: Inventario }) {
  return null;
}

/** Pagina «Inventario tecnico»: la rifà il compito 15. */
export function InventarioView({ inv, agente }: { inv: Inventario; agente: boolean }) {
  const { stato } = useIstantanea(inv);
  return (
    <Intro titolo={stato?.scelta ? `Inventario «${stato.scelta.nome}»` : 'Inventario tecnico'}>
      <p className="muted">{agente ? 'Pagina in costruzione.' : "L'inventario funziona solo con Polaris avviato su un PC."}</p>
    </Intro>
  );
}
