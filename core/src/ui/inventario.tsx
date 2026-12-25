import { AnimatePresence, m } from 'motion/react';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { VistoInRete } from '../engine/inventario';
import { Caricamento } from './anim';
import { aggiornaExcel, anteprimaRete, diciSospesi, inventarioStato, reteInventario, runInventory, salvaNomi, salvaPC, salvaRete, scegliStruttura } from './api';
import type { AnteprimaRete, EsitoSalva, NomiInv, ReteInventario, RichiestaSalva, RigaInv, StatoInventario } from './api';
import { fraseDoppi, pochi } from './cielo/stelle-altre';
import { SevIcon, TableWrap, useToast } from './components';
import { readError } from './errors';
import { TESTO_AUTORIZZAZIONE } from './infra';
import { ContenutoScelta, DialogoScelta, esitoScrittura, giornoOra, LIMITI, nomiDoppi, ora, salvatiOggi, traParentesi } from './inventario-dialoghi';
import type { SceltaStruttura } from './inventario-dialoghi';
import { ease, rise, spring } from './motion';
import { NetMap } from './netmap';
import { Section } from './views';

// Inventario tecnico: lo stato che condividono dialoghi, barra e pagina. I
// file stanno nella cartella Inventario accanto a Polaris.exe e li scrive solo
// l'agente, e solo con un OK del tecnico: qui niente localStorage, le
// modifiche della tabella restano in memoria finché non si salvano.

/** Nomi che si cambiano dalla tabella (le note solo dal dialogo). */
export type CampoTabella = 'nome' | 'stanza' | 'utente';
const OGNI = 2000;
/** Dopo un'azione lo stato si rilegge per questo tempo (ms). */
const DOPO_AZIONE = 30000;

export interface Istantanea {
  stato: StatoInventario | null;
  /** Lettura dello stato non riuscita. */
  errore: string;
  /** Modifiche della tabella non ancora salvate, per PC. Le note ci sono solo se l'OK del dialogo non è riuscito a scrivere i nomi. */
  modifiche: Record<string, Partial<NomiInv>>;
  /**
   * Perché l'ultimo «Salva le modifiche» non è riuscito: se ne va alla prima modifica, con «Annulla», un nuovo
   * salvataggio o un'altra struttura. La pagina lo mostra solo con modifiche in sospeso, così sparisce se la rilettura
   * trova i nomi già scritti (errore arrivato dopo la scrittura).
   */
  erroreNomi: string;
  /** Nel dialogo «Salvo questo PC…» il tecnico ha scritto qualcosa, e non l'ha ancora salvato. */
  dialogo: boolean;
  /** La tabella mostra solo i PC salvati oggi. */
  soloOggi: boolean;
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
    const nomi = { nome: md.nome ?? r.nome, stanza: md.stanza ?? r.stanza, utente: md.utente ?? r.utente, note: md.note ?? r.note };
    if (nomi.nome !== r.nome || nomi.stanza !== r.stanza || nomi.utente !== r.utente || nomi.note !== r.note) out.push({ id: r.id, ...nomi });
  }
  return out;
}

/** Ci sono nomi che si perdono se Polaris si chiude adesso. */
export const nonSalvati = (s: Istantanea) => s.dialogo || righeCambiate(s.stato?.pc ?? [], s.modifiche).length > 0;

export type Inventario = ReturnType<typeof inventario>;

export function inventario() {
  let snap: Istantanea = { stato: null, errore: '', modifiche: {}, erroreNomi: '', dialogo: false, soloOggi: false, rete: null, erroreRete: '' };
  const ascolti = new Set<() => void>();
  // Vale solo la risposta all'ultima richiesta dello stato: una lettura
  // partita prima di un'azione non riporta indietro il suo risultato.
  let ultima = 0;
  let letture = 0; // letture dello stato in viaggio
  let fino = 0;
  let mostrata = ''; // analisi per cui il dialogo di salvataggio è già comparso
  let chiaveRete = ''; // struttura e firma della rete letta (o in lettura)
  let ultimaRete = 0;
  let detto: boolean | null = null; // che cosa sa l'agente dei nomi non salvati; null: non lo sappiamo (pagina ricaricata, risposta persa)
  let dico = false;

  const metti = (p: Partial<Istantanea>) => {
    snap = { ...snap, ...p };
    ascolti.forEach((f) => f());
  };
  const agisci = () => {
    fino = Date.now() + DOPO_AZIONE;
  };
  const ascolta = (f: () => void) => {
    ascolti.add(f);
    return () => {
      ascolti.delete(f);
    };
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
    // La rete e le modifiche della tabella di un'altra struttura non si mostrano neanche per un momento.
    metti(id === prima ? { stato, errore: '' } : { stato, errore: '', rete: null, erroreRete: '', modifiche: {}, erroreNomi: '', soloOggi: false });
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

  /** Dice all'agente se ci sono nomi non salvati, quando cambia: Polaris lo chiede prima di chiudersi. */
  async function avvisa() {
    const si = nonSalvati(snap);
    if (dico || si === detto) return;
    dico = true;
    try {
      await diciSospesi(si);
      detto = si;
    } catch {
      detto = null; // può essersi persa solo la risposta: al tecnico non serve saperlo, ci riprova il prossimo giro di segui
      return;
    } finally {
      dico = false;
    }
    void avvisa(); // intanto può essere cambiato
  }

  /** La scheda del browser si chiude: quei nomi non ci sono più, e Polaris non li deve chiedere a vuoto. */
  function lascia() {
    if (detto === false && !dico) return;
    detto = null; // se ci si torna con la cronologia la pagina riparte da dov'era, e lo ridice
    diciSospesi(false).catch(() => undefined);
  }

  async function scegli(s: SceltaStruttura) {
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
    try {
      const es = await salvaPC(r);
      // Il dialogo partiva da quei nomi (nomiProposti): dopo l'OK, quelli di prima non tornano come modifiche.
      const modifiche = { ...snap.modifiche };
      if (r.sostituisci || r.esito === 'salvato') delete modifiche[r.altro];
      if (es.senzaNomi) modifiche[es.id] = r.nomi; // quelli dell'OK restano da salvare
      metti({ modifiche });
      return es;
    } finally {
      // Anche dopo un minuto senza risposta: il server può aver scritto lo stesso, la barra lo deve vedere.
      agisci();
      void ricarica();
    }
  }

  function modifica(id: string, campo: CampoTabella, valore: string) {
    metti({ modifiche: { ...snap.modifiche, [id]: { ...snap.modifiche[id], [campo]: valore } }, erroreNomi: '' });
  }

  /** Restituisce l'avviso del server, o "". */
  async function salvaModifiche(): Promise<string> {
    const inviate = snap.modifiche;
    const righe = righeCambiate(snap.stato?.pc ?? [], inviate);
    let avviso = '';
    if (righe.length) {
      agisci();
      const n = ++ultima;
      metti({ erroreNomi: '' });
      try {
        const st = await salvaNomi(righe);
        avviso = st.avviso ?? '';
        nuovo(n, st);
      } catch (e) {
        // Con un'altra struttura scelta intanto, le modifiche inviate non ci sono più e l'errore non vale.
        if (snap.modifiche === inviate) metti({ erroreNomi: readError(e) });
        throw e;
      }
    }
    // Le modifiche fatte mentre si salvava restano.
    const resto = { ...snap.modifiche };
    for (const id of Object.keys(inviate)) if (resto[id] === inviate[id]) delete resto[id];
    metti({ modifiche: resto });
    return avviso;
  }

  async function excel() {
    agisci();
    await aggiornaExcel();
    await ricarica();
  }

  /** L'OK sul riepilogo della scansione: il server salva la sua copia e risponde con lo stato. Restituisce l'avviso, o "". */
  async function salvaScansione(sottorete: string, inizio: string): Promise<string> {
    agisci();
    const n = ++ultima;
    const st = await salvaRete(sottorete, inizio);
    nuovo(n, st);
    return st.avviso ?? '';
  }

  return {
    ascolta,
    leggi: () => snap,
    ricarica,
    tick,
    /** Legge lo stato e lo tiene aggiornato; intanto dice all'agente se ci sono nomi non salvati. Restituisce come smettere. */
    segui: () => {
      void ricarica();
      void avvisa();
      const smetti = ascolta(avvisa);
      const t = setInterval(() => {
        tick();
        if (detto) detto = null; // il «sì» si ripete: un'altra scheda, appena aperta, può aver detto di no
        void avvisa();
      }, OGNI);
      addEventListener('pagehide', lascia);
      return () => {
        clearInterval(t);
        smetti();
        removeEventListener('pagehide', lascia);
      };
    },
    scegli,
    salva,
    modifica,
    annullaModifiche: () => metti({ modifiche: {}, erroreNomi: '' }),
    salvaModifiche,
    mostra: (soloOggi: boolean) => metti({ soloOggi }),
    /** Il dialogo «Salvo questo PC…»: il tecnico ha scritto in un campo (true), o il dialogo si è chiuso (false). */
    tocca: (dialogo: boolean) => {
      if (dialogo !== snap.dialogo) metti({ dialogo });
    },
    excel,
    salvaScansione,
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
  useEffect(() => (agente ? inv.segui() : undefined), [agente, inv]);
  return inv;
}

export const useIstantanea = (inv: Inventario) => useSyncExternalStore(inv.ascolta, inv.leggi, inv.leggi);

interface RigaStato {
  cls: '' | ' ok' | ' warn' | ' crit';
  icona: ReactNode;
  testo: string;
}

function statoPC(c: StatoInventario['corrente']): RigaStato {
  if (c.lettura === 'in corso') return { cls: '', icona: <Caricamento size={16} />, testo: 'Lettura dei dati del PC in corso' };
  if (c.id) return { cls: ' ok', icona: <SevIcon sev="ok" />, testo: `Salvato come «${c.nome}» alle ${ora(c.salvato)}` };
  if (c.lettura === 'errore') return { cls: ' crit', icona: <SevIcon sev="crit" />, testo: `Errore: ${c.errore}` };
  return { cls: '', icona: <SevIcon sev="info" />, testo: 'Non ancora salvato' };
}

/** Stato dell'Excel e se serve «Aggiorna Excel». */
function statoExcel(e: StatoInventario['excel']): RigaStato & { aggiorna: boolean } {
  switch (e.stato) {
    case 'aggiornato':
      return { cls: ' ok', icona: <SevIcon sev="ok" />, testo: `Excel aggiornato alle ${ora(e.quando)}`, aggiorna: false };
    case 'in corso':
      return { cls: '', icona: <Caricamento size={16} />, testo: "Aggiornamento dell'Excel in corso", aggiorna: false };
    case 'aperto':
      return { cls: ' warn', icona: <SevIcon sev="warn" />, testo: "L'Excel è aperto: chiudilo e premi Aggiorna Excel", aggiorna: true };
    case 'errore':
      return { cls: ' crit', icona: <SevIcon sev="crit" />, testo: `Excel non aggiornato: ${e.errore}`, aggiorna: true };
    case 'nessuno':
      return { cls: '', icona: <SevIcon sev="info" />, testo: 'Excel non ancora creato', aggiorna: false };
    default:
      return { cls: '', icona: <SevIcon sev="info" />, testo: `Excel: ${e.file.split(/[\\/]/).pop()}`, aggiorna: true };
  }
}

const Stato = ({ r }: { r: RigaStato }) => (
  <p className={`invt-stato${r.cls}`} role="status">
    {r.icona}
    <span>{r.testo}</span>
  </p>
);

/** «Aggiorna Excel», dalla barra e dalla pagina: un errore si dice subito, il resto lo racconta lo stato. */
export function useExcel(inv: Inventario): [aggiorno: boolean, aggiorna: () => Promise<void>] {
  const toast = useToast(), [aggiorno, setAggiorno] = useState(false);
  const aggiorna = async () => {
    setAggiorno(true);
    try {
      await inv.excel();
    } catch (e) {
      toast(`Excel non aggiornato: ${readError(e)}`, 'error');
    } finally {
      setAggiorno(false);
    }
  };
  return [aggiorno, aggiorna];
}

/** Barra in fondo alle altre pagine, con una struttura scelta: stato di questo PC e dell'Excel, «Salva questo PC…». */
export function InventarioBarra({ inv, inCorso, onSalva }: { inv: Inventario; inCorso: boolean; onSalva: () => void }) {
  const { stato } = useIstantanea(inv);
  const ref = useRef<HTMLElement>(null);
  const [aggiorno, aggiorna] = useExcel(inv);
  const scelta = stato?.scelta;
  const visibile = !!scelta;
  // La pagina lascia in fondo lo spazio della barra (--invt-bar-h in styles.css).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty('--invt-bar-h', `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--invt-bar-h');
    };
  }, [visibile]);
  if (!stato || !scelta) return null;
  const excel = statoExcel(stato.excel);
  const oggi = salvatiOggi(stato.pc).length;
  return (
    <section ref={ref} className="invt-bar" aria-label={`Inventario ${scelta.nome}`}>
      <p className="invt-frase">
        <b>{`Inventario «${scelta.nome}»`}</b>
        {oggi > 0 && <span>{conta(oggi, 'PC salvato oggi', 'PC salvati oggi')}</span>}
      </p>
      <Stato r={statoPC(stato.corrente)} />
      <Stato r={excel} />
      {excel.aggiorna && (
        <button className="btn small" onClick={aggiorna} disabled={aggiorno}>
          Aggiorna Excel
        </button>
      )}
      <button className="btn small primary" onClick={onSalva} disabled={!stato.corrente.analisi || inCorso}>
        Salva questo PC…
      </button>
    </section>
  );
}

// ---------------------------------------------------------------- Pagina

const conta = (k: number, uno: string, tanti: string) => `${k} ${k === 1 ? uno : tanti}`;

/** Riepilogo della scansione prima dell'OK; le frasi senza elementi si omettono. */
export function testoAnteprima(a: AnteprimaRete): string {
  const frasi = [`${conta(a.dispositivi, 'dispositivo', 'dispositivi')}: ${a.gia} già nell'inventario, ${conta(a.nuovi, 'nuovo', 'nuovi')}.`];
  if (a.abbinati) frasi.push(a.abbinati === 1 ? '1 è un PC già salvato.' : `${a.abbinati} sono PC già salvati.`);
  const pc = a.pcNonSalvati.map((p) => `${p.nome} (${p.ip})`).join(', ');
  if (a.pcNonSalvati.length) frasi.push(a.pcNonSalvati.length === 1 ? `1 sembra un PC non ancora salvato: ${pc}.` : `${a.pcNonSalvati.length} sembrano PC non ancora salvati: ${pc}.`);
  const nv = a.pcNonVisti.join(', ');
  if (a.pcNonVisti.length)
    frasi.push(a.pcNonVisti.length === 1 ? `1 PC salvato non si è visto, spento o in un'altra rete: ${nv}.` : `${a.pcNonVisti.length} PC salvati non si sono visti, spenti o in un'altra rete: ${nv}.`);
  return frasi.join(' ');
}

/** «43 dispositivi da 2 scansioni; l'ultima il 17/12 alle 10:15 da PC-01»; senza il numero dei dispositivi (null), solo le scansioni. */
export function testoConteggi(dispositivi: number | null, scansioni: number, ultima: StatoInventario['rete']['ultima']): string {
  const sc = conta(scansioni, 'scansione', 'scansioni');
  const base = dispositivi === null ? sc : `${conta(dispositivi, 'dispositivo', 'dispositivi')} da ${sc}`;
  if (!ultima) return base;
  const quando = `il ${giornoOra(ultima.salvato)}${ultima.nomeComputer ? ` da ${ultima.nomeComputer}` : ''}`;
  return scansioni === 1 ? `${base}, ${quando}` : `${base}; l'ultima ${quando}`;
}

/** Colonna «Visto in rete», come nell'Excel: «sì, 192.168.1.23 (MAC)», «no» o «—». */
export function vistoInRete(v: VistoInRete | undefined): string {
  if (v?.stato === 'visto') return `${v.ip ? `sì, ${v.ip}` : 'sì'}${v.come ? ` (${v.come})` : ''}`;
  return v?.stato === 'non visto' ? 'no' : '—';
}

// La scansione della pagina continua anche se si cambia pagina: lo stato vive
// a livello di modulo e la pagina che si rimonta ne segue l'avanzamento. Vale
// solo la scansione partita da qui (quella di Infrastruttura non si salva).
export interface Scansione {
  fase: { phase: string; done: number; total: number } | null;
  errore: string;
  /** Riepilogo che aspetta l'OK, per la struttura in cui è stato chiesto. */
  attesa: { anteprima: AnteprimaRete; sottorete: string; inizio: string; struttura: string } | null;
  salvo: boolean;
}
/** L'avanzamento della scansione avviata da questa pagina, anche quando se ne guarda un'altra. */
export const useScansione = () => useSyncExternalStore(ascoltaScansione, leggiScansione, leggiScansione);
let scansione: Scansione = { fase: null, errore: '', attesa: null, salvo: false };
const ascoltiScansione = new Set<() => void>();
const pubblica = (p: Partial<Scansione>) => {
  scansione = { ...scansione, ...p };
  ascoltiScansione.forEach((f) => f());
};
const ascoltaScansione = (f: () => void) => {
  ascoltiScansione.add(f);
  return () => {
    ascoltiScansione.delete(f);
  };
};
const leggiScansione = () => scansione;

export async function scansiona(struttura: string) {
  if (scansione.fase) return;
  pubblica({ fase: { phase: 'ping', done: 0, total: 0 }, errore: '', attesa: null });
  try {
    const r = await runInventory((p) => pubblica({ fase: { phase: p.phase ?? 'ping', done: p.done, total: p.total } }));
    const anteprima = await anteprimaRete(r.subnet, r.startedAt);
    pubblica({ fase: null, attesa: { anteprima, sottorete: r.subnet, inizio: r.startedAt, struttura } });
  } catch (e) {
    pubblica({ fase: null, errore: readError(e) });
  }
}

function Avviso({ testo }: { testo: string }) {
  return (
    <p className="notice alert invt-avviso" role="alert">
      <span>{testo}</span>
    </p>
  );
}

function Intro({ titolo, children }: { titolo: ReactNode; children: ReactNode }) {
  return (
    <m.section variants={rise} className="card infra-intro" id="foglio-struttura" tabIndex={-1}>
      <div style={{ minWidth: 0 }}>
        <h2>{titolo}</h2>
        {children}
      </div>
    </m.section>
  );
}

/** Pagina «Inventario tecnico»: struttura, PC salvati con i nomi modificabili, scansioni della rete e mappa. */
export function InventarioView({ inv, agente }: { inv: Inventario; agente: boolean }) {
  const snap = useIstantanea(inv);
  useEffect(() => {
    if (agente) void inv.ricarica();
  }, [agente, inv]);
  const { stato, errore } = snap;
  // Senza agente, o finché lo stato non si legge, parlano le stelle.
  if (!agente || !stato) return null;
  if (!stato.scelta)
    return (
      <Intro titolo="Inventario tecnico">
        <p className="muted">
          Scegli la struttura in cui lavori: su ogni PC, a fine analisi, Polaris chiede se salvarlo e lo salva solo quando confermi con «OK, salva».
        </p>
        {(stato.errore || errore) && <Avviso testo={stato.errore || errore} />}
        {stato.esiste ? (
          <div className="invt-crea">
            <ContenutoScelta stato={stato} conNessuno={false} onScelta={(s) => inv.scegli(s)} />
          </div>
        ) : (
          <Crea inv={inv} radice={stato.radice} />
        )}
      </Intro>
    );
  return <Struttura inv={inv} snap={snap} stato={stato} />;
}

function Crea({ inv, radice }: { inv: Inventario; radice: string }) {
  const id = useId();
  const [nome, setNome] = useState('');
  const [corso, setCorso] = useState(false);
  const [err, setErr] = useState('');
  const invia = async (e: FormEvent) => {
    e.preventDefault();
    if (!nome.trim() || corso) return;
    setCorso(true);
    setErr('');
    try {
      await inv.scegli({ nuova: nome.trim() });
    } catch (x) {
      setErr(readError(x));
      setCorso(false);
    }
  };
  return (
    <form className="invt-crea" onSubmit={invia}>
      <label htmlFor={id}>Nome della struttura</label>
      <div className="invt-crea-riga">
        <input
          id={id}
          className="field"
          value={nome}
          maxLength={80}
          onChange={(e) => setNome(e.target.value)}
          placeholder="per esempio Clinica Rossi"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={err ? true : undefined}
          aria-describedby={err ? `${id}nota ${id}err` : `${id}nota`}
        />
        <button type="submit" className="btn primary" disabled={!nome.trim() || corso}>
          {corso && <Caricamento size={16} />} Crea
        </button>
      </div>
      <p id={`${id}nota`} className="faint">
        La cartella <span className="mono invt-percorso">{radice || 'Inventario'}</span> nasce accanto a Polaris: sulla penna, se avvii Polaris da lì.
      </p>
      {err && (
        <p id={`${id}err`} className="invt-err" role="alert">
          {err}
        </p>
      )}
    </form>
  );
}

const COLONNE: [CampoTabella, string][] = [
  ['nome', 'Nome postazione'],
  ['stanza', 'Stanza'],
  ['utente', 'Utente'],
];

/** Gli avvisi sui nomi doppi vanno e vengono mentre si scrive: la pagina scorre con loro, o il clic dopo finirebbe sul nome di un altro PC. */
function senzaSpostare(campo: Element, scrivi: () => void) {
  const y = campo.getBoundingClientRect().top;
  flushSync(scrivi);
  scrollBy(0, campo.getBoundingClientRect().top - y);
}

function Struttura({ inv, snap, stato }: { inv: Inventario; snap: Istantanea; stato: StatoInventario }) {
  const toast = useToast();
  const scelta = stato.scelta!;
  const [cambia, setCambia] = useState(false);
  const [salvo, setSalvo] = useState(false);
  // Fino al riepilogo la struttura non si cambia: l'agente lo calcolerebbe su quella scelta in quel momento.
  const scansioneInCorso = !!useScansione().fase;
  const righe = righeCambiate(stato.pc, snap.modifiche), cambiate = righe.length;
  const oggi = salvatiOggi(stato.pc), viste = snap.soloOggi ? oggi : stato.pc;
  const nascoste = righe.filter((c) => !viste.some((r) => r.id === c.id)).length;
  const doppi = nomiDoppi(stato.pc, snap.modifiche), id = useId();
  const altrove = doppi.some((g) => !g.some((x) => viste.some((r) => r.id === x.id))); // un nome di cui qui non si vede nessun PC
  const salvaNomiTabella = async () => {
    setSalvo(true);
    try {
      toast(...esitoScrittura('Modifiche salvate', await inv.salvaModifiche()));
    } catch {
      // il motivo è in snap.erroreNomi, sotto la tabella
    } finally {
      setSalvo(false);
    }
  };
  return (
    <>
      <Intro titolo={`Inventario «${scelta.nome}»`}>
        <p className="muted">
          Cartella <span className="mono invt-percorso">{scelta.cartella}</span>
        </p>
        <p className="muted">Polaris salva un PC solo quando confermi con «OK, salva»: a fine analisi, o con «Salva questo PC…».</p>
        {(stato.errore || snap.errore) && <Avviso testo={stato.errore || snap.errore} />}
        <div className="invt-azioni">
          {/* I nomi non salvati sono di questa struttura: cambiandola si perderebbero. */}
          <button className="btn" onClick={() => setCambia(true)} disabled={scansioneInCorso || cambiate > 0}>
            Cambia struttura
          </button>
          {cambiate > 0 && <span className="muted">Prima salva o annulla i nomi che hai cambiato nella tabella.</span>}
        </div>
      </Intro>
      <Section id="foglio-pc-salvati" title={`PC salvati (${stato.pc.length})`}>
        {stato.pc.length > 0 && (
          <div className="chips-row" role="group" aria-label="Quali PC">
            <button className="chip" aria-pressed={!snap.soloOggi} onClick={() => inv.mostra(false)}>
              {`Tutti (${stato.pc.length})`}
            </button>
            <button className="chip" aria-pressed={snap.soloOggi} onClick={() => inv.mostra(true)}>
              {`Salvati oggi (${oggi.length})`}
            </button>
          </div>
        )}
        {doppi.length > 0 && <Stato r={{ cls: ' warn', icona: <SevIcon sev="warn" />, testo: fraseDoppi(doppi) + (altrove ? ' Le trovi in «Tutti».' : '') }} />}
        {viste.length ? (
          <TableWrap label="PC salvati nell'inventario">
            <table className="invt-tab">
              <thead>
                <tr>
                  <th>Nome postazione</th>
                  <th>Stanza</th>
                  <th>Utente</th>
                  <th>Nome computer</th>
                  <th>Modello</th>
                  <th>Visto in rete</th>
                  <th>Salvato il</th>
                </tr>
              </thead>
              <tbody>
                {viste.map((r, i) => {
                  const altri = doppi.find((g) => g.some((x) => x.id === r.id))?.filter((x) => x.id !== r.id);
                  // Due PC clonati hanno lo stesso nome anche come computer: l'altro si riconosce dalla stanza.
                  const chi = altri?.map((x) => (x.nomeComputer && x.nomeComputer !== r.nomeComputer ? x.nomeComputer : `un altro PC${traParentesi(x.stanza && `stanza ${x.stanza}`)}`));
                  return (
                    <tr key={r.id} className={r.corrente ? 'mine' : undefined}>
                      {COLONNE.map(([campo, label]) => (
                        <td key={campo}>
                          <input
                            className="field"
                            value={snap.modifiche[r.id]?.[campo] ?? r[campo]}
                            maxLength={LIMITI[campo]}
                            required={campo === 'nome'}
                            placeholder={campo === 'utente' ? r.utenteRilevato || undefined : undefined}
                            aria-label={`${label} di ${r.nomeComputer}`}
                            aria-describedby={campo === 'nome' && altri ? `${id}-${i}` : undefined}
                            autoComplete="off"
                            spellCheck={false}
                            disabled={salvo}
                            onChange={(e) => senzaSpostare(e.target, () => inv.modifica(r.id, campo, e.target.value))}
                          />
                          {campo === 'nome' && altri && (
                            <span id={`${id}-${i}`} className="sev warn">
                              <SevIcon sev="warn" size={14} />
                              {`Stesso nome di ${pochi([...new Set(chi)])}`}
                            </span>
                          )}
                        </td>
                      ))}
                      <td>
                        <span className="mono">{r.nomeComputer}</span>
                        {r.corrente && <> <span className="tag accent">questo PC</span></>}
                      </td>
                      <td>{r.modello || '—'}</td>
                      <td>{vistoInRete(snap.rete?.postazioni[r.id])}</td>
                      <td>{giornoOra(r.salvato) || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        ) : (
          <div className="card empty">{stato.pc.length ? 'Oggi non hai ancora salvato nessun PC.' : 'Nessun PC salvato: a fine analisi Polaris chiede se salvare il PC, e lo salva con «OK, salva».'}</div>
        )}
        {cambiate > 0 && (
          <div className="invt-azioni">
            <button className="btn primary" onClick={salvaNomiTabella} disabled={salvo}>
              {salvo && <Caricamento size={16} />} Salva le modifiche
            </button>
            <button className="btn" onClick={inv.annullaModifiche} disabled={salvo}>
              Annulla le modifiche
            </button>
            {nascoste > 0 && <span className="muted">{nascoste === 1 ? 'Compresa 1 riga che qui non si vede.' : `Comprese ${nascoste} righe che qui non si vedono.`}</span>}
          </div>
        )}
        {cambiate > 0 && snap.erroreNomi && <Avviso testo={snap.erroreNomi} />}
      </Section>
      <Rete inv={inv} snap={snap} stato={stato} />
      {cambia && <DialogoScelta inv={inv} conNessuno onChiudi={() => setCambia(false)} />}
    </>
  );
}

function Rete({ inv, snap, stato }: { inv: Inventario; snap: Istantanea; stato: StatoInventario }) {
  const toast = useToast();
  const sc = useScansione();
  const [autorizzato, setAutorizzato] = useState(false);
  const struttura = stato.scelta!.id;
  // Il riepilogo di un'altra struttura non vale qui: il server ne ha già tolto la copia.
  const attesa = sc.attesa?.struttura === struttura ? sc.attesa : null;
  const { scansioni, ultima } = stato.rete;
  // Il numero dei dispositivi vale solo per la mappa di queste scansioni: mentre si legge, o se non si legge, non si dà.
  // Conta la firma delle scansioni, non quella della struttura che cambia anche salvando nomi o PC.
  const dispositivi = snap.rete && snap.rete.firmaScansioni === stato.rete.firmaScansioni ? snap.rete.dispositivi : null;
  const fase = sc.fase;
  const pct = fase && fase.total ? Math.min(1, fase.done / fase.total) : 0;
  const ok = async () => {
    if (!attesa) return;
    pubblica({ salvo: true, errore: '' });
    try {
      const avviso = await inv.salvaScansione(attesa.sottorete, attesa.inizio);
      pubblica({ salvo: false, attesa: null });
      toast(...esitoScrittura("Scansione salvata nell'inventario", avviso));
    } catch (e) {
      pubblica({ salvo: false, errore: readError(e) });
    }
  };
  return (
    <Section id="foglio-rete" title="Rete">
      <m.section variants={rise} className="card">
        {scansioni > 0 && <p className="muted invt-conteggi">{testoConteggi(dispositivi, scansioni, ultima)}</p>}
        <div className="infra-start">
          <label className="consent">
            <input type="checkbox" checked={autorizzato} onChange={(e) => setAutorizzato(e.target.checked)} disabled={!!fase} />
            <span>{TESTO_AUTORIZZAZIONE}</span>
          </label>
          <button className="btn primary" onClick={() => void scansiona(struttura)} disabled={!autorizzato || !!fase || sc.salvo}>
            {fase ? 'Scansione in corso…' : 'Scansiona la rete'}
          </button>
          <span className="faint" style={{ fontSize: 14 }}>
            {autorizzato ? 'Una sottorete /24 richiede circa dieci secondi.' : "Conferma l'autorizzazione per avviare."}
          </span>
        </div>
        <AnimatePresence initial={false}>
          {fase && (
            <m.div
              key="progress"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1, transition: { height: spring.smooth, opacity: { duration: 0.25 } } }}
              exit={{ height: 0, opacity: 0, transition: { duration: 0.25, ease: ease.inOut } }}
              style={{ overflow: 'hidden' }}
            >
              <div className="infra-progress">
                <div className="progress live" role="progressbar" aria-label="Avanzamento della scansione" aria-valuemin={0} aria-valuemax={fase.total || 1} aria-valuenow={fase.done}>
                  <m.i initial={false} animate={{ scaleX: pct }} transition={spring.gentle} />
                </div>
                <span className="faint mono" aria-live="polite">
                  {fase.phase === 'nomi' ? 'Nomi dei dispositivi' : 'Ping degli indirizzi'}, {fase.done}/{fase.total || '…'}
                </span>
              </div>
            </m.div>
          )}
        </AnimatePresence>
        {sc.errore && <Avviso testo={sc.errore} />}
        {attesa && (
          <div className="invt-anteprima" role="status">
            <p>{testoAnteprima(attesa.anteprima)}</p>
            <div className="invt-azioni">
              <button className="btn primary" onClick={ok} disabled={sc.salvo}>
                {sc.salvo && <Caricamento size={16} />} OK, salva nell'inventario
              </button>
              <button className="btn" onClick={() => pubblica({ attesa: null })} disabled={sc.salvo}>
                Annulla
              </button>
            </div>
          </div>
        )}
      </m.section>
      {snap.erroreRete && <Avviso testo={`Mappa non letta: ${snap.erroreRete}`} />}
      {snap.rete?.scan ? (
        <NetMap scan={snap.rete.scan} opzioni={snap.rete.opzioni} />
      ) : scansioni === 0 ? (
        <div className="card empty">Nessuna scansione della rete salvata: premi «Scansiona la rete».</div>
      ) : (
        !snap.erroreRete && (
          <p className="muted invt-attesa">
            <Caricamento size={18} /> Lettura della mappa…
          </p>
        )
      )}
    </Section>
  );
}
