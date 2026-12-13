import { CircleCheck, ClipboardList, FileSpreadsheet, FolderPlus, Info, OctagonX, Save } from 'lucide-react';
import { m } from 'motion/react';
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FormEvent, ReactNode, Ref } from 'react';
import { HexLoader } from './anim';
import { creaExcel, creaInventario, impostaNomi, inventarioStato, salvaPC } from './api';
import type { PcInventario, StatoInventario } from './api';
import { TableWrap, useToast } from './components';
import { readError } from './errors';
import { rise } from './motion';
import { Section } from './views';

// Inventario tecnico: la pagina che crea l'inventario ed elenca i PC salvati,
// e la barra in fondo con i nomi di questo PC. I file stanno nella cartella
// Inventario accanto a Polaris.exe e li scrive solo l'agente: qui niente
// localStorage, i nomi scritti restano in memoria finché l'agente non li ha.

export type Campo = 'nome' | 'stanza' | 'utente' | 'note';
type Nomi = Pick<PcInventario, Campo>;

/** Lunghezze massime, come le controlla l'agente. */
export const LIMITI: Record<Campo, number> = { nome: 40, stanza: 40, utente: 64, note: 500 };
/** Pausa nella scrittura dopo cui i nomi si salvano da soli (ms). */
export const PAUSA = 800;
const OGNI = 2000;
const DOPO_ANALISI = 30000;

export interface Istantanea {
  stato: StatoInventario | null;
  /** Lettura dello stato non riuscita. */
  errore: string;
  /** Nomi scritti che l'agente non ha ancora confermato, per PC. */
  bozze: Record<string, Nomi>;
  /** Salvataggio dei nomi non riuscito, per PC, con il campo a cui si riferisce. */
  errori: Record<string, { campo: Campo; testo: string }>;
  /** Ci sono nomi scritti non ancora salvati (in pausa, in coda o in viaggio): non si chiude Polaris. */
  inSospeso: boolean;
}

function senza<T>(r: Record<string, T>, id: string): Record<string, T> {
  const c = { ...r };
  delete c[id];
  return c;
}

export type Inventario = ReturnType<typeof inventario>;

/** Lo stato dell'inventario e i nomi scritti dal tecnico, condivisi da barra e pagina. */
export function inventario() {
  let snap: Istantanea = { stato: null, errore: '', bozze: {}, errori: {}, inSospeso: false };
  const ascolti = new Set<() => void>();

  // Vale solo la risposta all'ultima richiesta partita: una lettura partita
  // prima di un salvataggio dei nomi non li riporta indietro.
  let ultima = 0;
  let lettura = false;
  let inVolo = ''; // PC di cui si stanno salvando i nomi
  let fino = 0; // si aggiorna fino a quest'ora (dopo un'analisi)
  let fuoco = ''; // PC con un campo che ha il fuoco
  const daInviare = new Set<string>();
  const coda: string[] = [];
  const timer = new Map<string, ReturnType<typeof setTimeout>>();
  const ultimoCampo = new Map<string, Campo>();
  const attese: (() => void)[] = [];

  const metti = (p: Partial<Istantanea>) => {
    snap = { ...snap, ...p, inSospeso: daInviare.size > 0 || coda.length > 0 || inVolo !== '' };
    ascolti.forEach((f) => f());
  };

  async function ricarica() {
    // Una lettura durante il salvataggio dei nomi può arrivare all'agente
    // prima di quello: si aspetta il giro dopo.
    if (lettura || inVolo) return;
    lettura = true;
    const n = ++ultima;
    try {
      const stato = await inventarioStato();
      if (n === ultima) metti({ stato, errore: '' });
    } catch (e) {
      if (n === ultima) metti({ errore: readError(e) });
    } finally {
      lettura = false;
    }
  }

  function segui() {
    fino = Date.now() + DOPO_ANALISI;
    void ricarica();
  }

  function tick() {
    if (!snap.stato || snap.stato.corrente?.stato === 'in corso' || Date.now() < fino) void ricarica();
  }

  async function crea(struttura: string) {
    const n = ++ultima;
    try {
      const stato = await creaInventario(struttura);
      if (n === ultima) metti({ stato, errore: '' });
    } catch (e) {
      await ricarica(); // per esempio già creato da un'altra finestra
      throw e;
    }
  }

  async function salva() {
    await salvaPC();
    segui();
  }

  function scrivi(id: string, campo: Campo, valore: string) {
    const pc = snap.stato?.pc.find((p) => p.id === id);
    const base = snap.bozze[id] ?? (pc && { nome: pc.nome, stanza: pc.stanza, utente: pc.utente, note: pc.note });
    if (!base) return;
    daInviare.add(id);
    metti({ bozze: { ...snap.bozze, [id]: { ...base, [campo]: valore } }, errori: senza(snap.errori, id) });
    ultimoCampo.set(id, campo);
    clearTimeout(timer.get(id));
    timer.set(id, setTimeout(() => invia(id), PAUSA));
  }

  function entra(id: string) {
    fuoco = id;
  }

  function esci(id: string) {
    if (fuoco === id) fuoco = '';
    // Anche un salvataggio non riuscito si riprova, all'uscita dal campo.
    if (daInviare.has(id) || snap.errori[id]) invia(id);
    else lascia(id);
  }

  // La bozza lascia il posto ai valori dell'agente (già ripuliti) solo a campo
  // lasciato e senza niente da salvare o da correggere: mai sotto le dita.
  function lascia(id: string) {
    if (!snap.bozze[id] || fuoco === id || daInviare.has(id) || inVolo === id || coda.includes(id) || snap.errori[id]) return;
    metti({ bozze: senza(snap.bozze, id) });
  }

  function invia(id: string) {
    clearTimeout(timer.get(id));
    timer.delete(id);
    if (!coda.includes(id)) coda.push(id);
    void pompa();
  }

  // Un salvataggio alla volta, ognuno con tutti e quattro i nomi del PC:
  // l'ultimo che arriva all'agente ha sempre i valori più recenti.
  async function pompa(): Promise<void> {
    if (inVolo) return;
    const id = coda.shift();
    if (id === undefined) {
      metti({}); // coda vuota: inSospeso si aggiorna
      attese.splice(0).forEach((r) => r());
      return;
    }
    const nomi = snap.bozze[id];
    daInviare.delete(id);
    if (!nomi) return pompa();
    if (!nomi.nome.trim()) {
      metti({ errori: { ...snap.errori, [id]: { campo: 'nome', testo: 'Scrivi il nome della postazione' } } });
      return pompa();
    }
    inVolo = id;
    metti({});
    const n = ++ultima;
    let ok = false;
    try {
      const stato = await impostaNomi({ id, ...nomi });
      ok = n === ultima;
      // Salvati: l'errore di un tentativo di prima non vale più.
      const errori = senza(snap.errori, id);
      metti(ok ? { stato, errore: '', errori } : { errori });
    } catch (e) {
      metti({ errori: { ...snap.errori, [id]: { campo: ultimoCampo.get(id) ?? 'nome', testo: readError(e) } } });
    } finally {
      inVolo = '';
    }
    if (ok) lascia(id);
    return pompa();
  }

  /** Crea l'Excel dopo aver salvato i nomi appena scritti; se un nome non si salva, l'Excel non si crea. */
  async function excel() {
    // Si riprovano anche i nomi rimasti con un errore.
    for (const id of new Set([...timer.keys(), ...Object.keys(snap.errori)])) invia(id);
    if (inVolo || coda.length) await new Promise<void>((r) => attese.push(r));
    const errore = Object.values(snap.errori)[0];
    if (errore) throw new Error(`Alcuni nomi non sono salvati: ${errore.testo}`);
    return (await creaExcel()).file;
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
    segui,
    tick,
    crea,
    salva,
    excel,
    scrivi,
    entra,
    esci,
  };
}

/** L'inventario dell'agente: si legge all'avvio e si aggiorna mentre questo PC si salva e dopo ogni analisi. */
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

const useIstantanea = (inv: Inventario) => useSyncExternalStore(inv.ascolta, inv.leggi, inv.leggi);

const quando = (iso: string) => {
  const d = new Date(iso);
  return iso && !isNaN(d.getTime()) ? d.toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }) : iso;
};

function Avviso({ testo }: { testo: string }) {
  return (
    <p className="notice alert invt-avviso" role="alert">
      <OctagonX size={18} aria-hidden />
      <span>{testo}</span>
    </p>
  );
}

/**
 * Un nome modificabile: si salva da solo dopo una pausa o all'uscita dal campo; l'errore dell'agente gli sta accanto.
 * `muto`: lo stesso campo è anche nella barra, che annuncia già l'errore.
 */
function CampoNome({
  inv,
  snap,
  pc,
  campo,
  id,
  etichetta,
  muto,
}: {
  inv: Inventario;
  snap: Istantanea;
  pc: PcInventario;
  campo: Campo;
  id?: string;
  etichetta?: string;
  muto?: boolean;
}) {
  const errId = useId();
  const err = snap.errori[pc.id]?.campo === campo ? snap.errori[pc.id].testo : '';
  return (
    <>
      <input
        id={id}
        className="field"
        value={(snap.bozze[pc.id] ?? pc)[campo] ?? ''}
        maxLength={LIMITI[campo]}
        required={campo === 'nome'}
        placeholder={campo === 'utente' ? pc.utenteRilevato || undefined : undefined}
        aria-label={etichetta}
        aria-invalid={err ? true : undefined}
        aria-describedby={err ? errId : undefined}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => inv.scrivi(pc.id, campo, e.target.value)}
        onFocus={() => inv.entra(pc.id)}
        onBlur={() => inv.esci(pc.id)}
      />
      {err && (
        <span id={errId} className="invt-err" role={muto ? undefined : 'alert'}>
          {err}
        </span>
      )}
    </>
  );
}

const CORRENTE: Record<StatoInventario['corrente']['stato'], { cls: string; icona: ReactNode; testo: string }> = {
  'in corso': { cls: '', icona: <HexLoader size={16} />, testo: 'Salvataggio in corso: non chiudere Polaris' },
  salvato: { cls: ' ok', icona: <CircleCheck size={16} aria-hidden />, testo: 'Salvato: puoi chiudere Polaris' },
  errore: { cls: ' crit', icona: <OctagonX size={16} aria-hidden />, testo: 'Salvataggio non riuscito' },
  assente: { cls: '', icona: <Info size={16} aria-hidden />, testo: 'Non ancora salvato: si salva a fine analisi' },
};

/** Barra in fondo a ogni pagina, quando l'inventario è attivo: stato del salvataggio e nomi di questo PC. */
export function InventarioBarra({ inv }: { inv: Inventario }) {
  const snap = useIstantanea(inv);
  const toast = useToast();
  const ref = useRef<HTMLElement>(null);
  const id = useId();
  const [avvio, setAvvio] = useState(false);
  const stato = snap.stato;
  const attivo = !!stato?.attivo;
  // La pagina lascia in fondo lo spazio della barra (--invt-bar-h in styles.css).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty('--invt-bar-h', `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--invt-bar-h');
    };
  }, [attivo]);
  if (!stato || !attivo) return null;
  const c = stato.corrente;
  // Finché i nomi appena scritti non sono salvati, non si dice «puoi chiudere».
  const s = CORRENTE[c?.stato === 'salvato' && snap.inSospeso ? 'in corso' : c?.stato] ?? CORRENTE.assente;
  const pc = stato.pc.find((p) => p.corrente);
  const salva = async () => {
    setAvvio(true);
    try {
      await inv.salva();
    } catch (e) {
      toast(`Salvataggio non avviato: ${readError(e)}`, 'error');
    } finally {
      setAvvio(false);
    }
  };
  return (
    <section ref={ref} className="invt-bar" aria-label={`Inventario ${stato.struttura}`}>
      <p className="invt-frase">
        {pc ? (
          <>
            <span>
              Salvato nell'inventario <b>«{stato.struttura}»</b> come
            </span>
            <CampoNome inv={inv} snap={snap} pc={pc} campo="nome" etichetta="Nome postazione" />
          </>
        ) : (
          <span>
            Inventario <b>«{stato.struttura}»</b>
          </span>
        )}
      </p>
      <p className={`invt-stato${s.cls}`} role="status">
        {s.icona}
        <span>
          {s.testo}
          {c?.stato === 'errore' && c.errore ? `: ${c.errore}` : ''}
        </span>
      </p>
      <button className="btn small" onClick={salva} disabled={avvio || c?.stato === 'in corso'}>
        <Save size={15} aria-hidden /> Salva di nuovo
      </button>
      {pc && (
        <div className="invt-campi">
          {(
            [
              ['stanza', 'Stanza'],
              ['utente', 'Utente'],
              ['note', 'Note'],
            ] as [Campo, string][]
          ).map(([campo, label]) => (
            <div key={campo} className="invt-campo">
              <label htmlFor={`${id}${campo}`}>{label}</label>
              <CampoNome inv={inv} snap={snap} pc={pc} campo={campo} id={`${id}${campo}`} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Intro({ titolo, titoloRef, children }: { titolo: ReactNode; titoloRef?: Ref<HTMLHeadingElement>; children: ReactNode }) {
  return (
    <m.section variants={rise} className="card infra-intro">
      <span className="infra-mark" aria-hidden>
        <ClipboardList size={26} />
      </span>
      <div style={{ minWidth: 0 }}>
        <h2 ref={titoloRef} tabIndex={titoloRef ? -1 : undefined}>
          {titolo}
        </h2>
        {children}
      </div>
    </m.section>
  );
}

/** Pagina «Inventario tecnico». Senza agente (demo) spiega soltanto. */
export function InventarioView({ inv, agente }: { inv: Inventario; agente: boolean }) {
  const snap = useIstantanea(inv);
  useEffect(() => {
    if (agente) void inv.ricarica();
  }, [agente, inv]);
  const { stato, errore } = snap;
  if (!agente)
    return (
      <Intro titolo="Inventario tecnico">
        <p className="muted">
          L'inventario funziona solo con Polaris avviato su un PC: apri <span className="mono">Polaris.exe</span> dalla penna e crea l'inventario da questa
          pagina. A fine analisi Polaris salva sulla penna i dati di ogni PC, con il nome utente e i numeri di serie.
        </p>
      </Intro>
    );
  if (!stato)
    return (
      <Intro titolo="Inventario tecnico">
        {errore ? (
          <Avviso testo={errore} />
        ) : (
          <p className="muted invt-attesa">
            <HexLoader size={18} /> Lettura dell'inventario…
          </p>
        )}
      </Intro>
    );
  return stato.attivo ? <Elenco inv={inv} snap={snap} stato={stato} /> : <Crea inv={inv} stato={stato} errore={errore} />;
}

function Crea({ inv, stato, errore }: { inv: Inventario; stato: StatoInventario; errore: string }) {
  const id = useId();
  const toast = useToast();
  const [nome, setNome] = useState('');
  const [corso, setCorso] = useState(false);
  const [err, setErr] = useState('');
  const invia = async (e: FormEvent) => {
    e.preventDefault();
    if (!nome.trim() || corso) return;
    setCorso(true);
    setErr('');
    try {
      await inv.crea(nome.trim());
    } catch (x) {
      // Se un inventario era già aperto la pagina passa a quello: il motivo resta in un avviso.
      if (inv.leggi().stato?.attivo) toast(`Inventario non creato: ${readError(x)}`, 'error');
      else setErr(readError(x));
    } finally {
      setCorso(false);
    }
  };
  return (
    <Intro titolo="Crea l'inventario di una struttura">
      <p className="muted">
        Su ogni PC apri Polaris dalla penna: a fine analisi Polaris salva da solo nell'inventario i dati del PC, con il nome utente e i numeri di serie. Da
        questa pagina dai i nomi alle postazioni e crei l'Excel.
      </p>
      {(stato.errore || errore) && <Avviso testo={stato.errore || errore} />}
      <form className="invt-crea" onSubmit={invia}>
        <label htmlFor={id}>Nome della struttura</label>
        <div className="invt-crea-riga">
          <input
            id={id}
            className="field"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Per esempio Clinica Rossi"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={err ? true : undefined}
            aria-describedby={err ? `${id}nota ${id}err` : `${id}nota`}
          />
          <button type="submit" className="btn primary" disabled={!nome.trim() || corso}>
            {corso ? <HexLoader size={16} /> : <FolderPlus size={16} aria-hidden />} Crea inventario
          </button>
        </div>
        <p id={`${id}nota`} className="faint">
          La cartella <span className="mono invt-percorso">{stato.cartella || 'Inventario'}</span> nasce accanto a Polaris: sulla penna, se avvii Polaris da lì.
        </p>
        {err && (
          <p id={`${id}err`} className="invt-err" role="alert">
            {err}
          </p>
        )}
      </form>
    </Intro>
  );
}

function Elenco({ inv, snap, stato }: { inv: Inventario; snap: Istantanea; stato: StatoInventario }) {
  const [excel, setExcel] = useState<{ corso?: boolean; file?: string; errore?: string }>({});
  const titolo = useRef<HTMLHeadingElement>(null);
  // Dopo «Crea inventario» il modulo sparisce e il fuoco finirebbe sulla
  // pagina: passa al titolo, che il lettore di schermo legge.
  useEffect(() => {
    if (!document.activeElement || document.activeElement === document.body) titolo.current?.focus();
  }, []);
  const creaFile = async () => {
    setExcel({ corso: true });
    try {
      setExcel({ file: await inv.excel() });
    } catch (e) {
      setExcel({ errore: readError(e) });
    }
  };
  return (
    <>
      <Intro titolo={stato.struttura} titoloRef={titolo}>
        <p className="muted">
          Inventario{stato.creato ? ` creato il ${quando(stato.creato)}` : ''} nella cartella <span className="mono invt-percorso">{stato.cartella}</span>
        </p>
        {(stato.errore || snap.errore) && <Avviso testo={stato.errore || snap.errore} />}
        <div className="invt-azioni">
          <button className="btn primary" onClick={creaFile} disabled={excel.corso}>
            {excel.corso ? <HexLoader size={16} /> : <FileSpreadsheet size={16} aria-hidden />} Crea Excel
          </button>
        </div>
        <div role="status">
          {excel.file && (
            <p className="notice invt-esito">
              <CircleCheck size={18} aria-hidden />
              <span>
                Excel creato: <span className="mono invt-percorso">{excel.file}</span>
              </span>
            </p>
          )}
        </div>
        {excel.errore && <Avviso testo={excel.errore} />}
      </Intro>
      <Section title={`PC salvati (${stato.pc.length})`}>
        {stato.pc.length ? (
          <TableWrap label="PC salvati nell'inventario">
            <table className="invt-tab">
              <thead>
                <tr>
                  <th>Nome postazione</th>
                  <th>Stanza</th>
                  <th>Utente</th>
                  <th>Nome computer</th>
                  <th>Modello</th>
                  <th>Numero di serie</th>
                  <th>Salvato il</th>
                </tr>
              </thead>
              <tbody>
                {stato.pc.map((p) => (
                  <tr key={p.id} className={p.corrente ? 'mine' : undefined}>
                    <td>
                      <CampoNome inv={inv} snap={snap} pc={p} campo="nome" etichetta={`Nome postazione di ${p.nomeComputer}`} muto={p.corrente} />
                    </td>
                    <td>
                      <CampoNome inv={inv} snap={snap} pc={p} campo="stanza" etichetta={`Stanza di ${p.nomeComputer}`} muto={p.corrente} />
                    </td>
                    <td>
                      <CampoNome inv={inv} snap={snap} pc={p} campo="utente" etichetta={`Utente di ${p.nomeComputer}`} muto={p.corrente} />
                    </td>
                    <td>
                      <span className="mono">{p.nomeComputer}</span>
                      {p.corrente && <> <span className="tag accent">questo PC</span></>}
                    </td>
                    <td>{p.modello || '—'}</td>
                    <td className="mono">{p.seriale || '—'}</td>
                    <td>{quando(p.salvato)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        ) : (
          <div className="card empty">Nessun PC salvato: a fine analisi Polaris salva da solo il PC su cui è avviato.</div>
        )}
      </Section>
    </>
  );
}
