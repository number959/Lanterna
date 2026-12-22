import { agenteDemo } from '../../demo/trasferimento';
import { alberoCopia, avviaCopia, fermaLavoro, figliCopia, leggiImpostazioni, misureCopia, nomeCopia, riprovaCopia, salvaImpostazioni, trasferimentoUnita } from '../api';
import { readError } from '../errors';
import { cartellaInclusa, chiave, daContare, segna, segnaSciolti, senza, vuota } from './selezione';
import type { Trasferimento } from './stato';
import type { Albero, Conteggio, Copia, Elenco, Impostazioni, Selezione, Unita } from './tipi';

// Scelte della scheda «Copia dal PC vecchio». Vivono fuori dalla pagina, che si rimonta a ogni cambio di sezione.

/** Le unità si rileggono finché la scheda è aperta. */
const OGNI = 3000;
/** Attesa (ms) dopo l'ultima battuta nel nome, prima di chiedere il percorso. */
const DOPO_BATTUTA = 300;
/** Conti insieme, come nell'agente. */
const CONTI = 2;

export interface IstantaneaScelte {
  albero: Albero | null;
  /** Cartelle aperte, per chiave. */
  aperte: string[];
  /** Contenuto delle cartelle, per chiave: manca finché si legge. */
  figli: Record<string, Elenco | { errore: string }>;
  selezione: Selezione;
  /** File e spazio delle cartelle, per chiave. */
  misure: Record<string, Conteggio>;
  unita: Unita[];
  copie: Copia[];
  /** Radice dell'unità scelta, o "". */
  unitaScelta: string;
  nome: string;
  /** Copia da aggiornare, "" per una nuova. */
  aggiorna: string;
  /** Dischi staccati che avevano delle spunte: tornano con loro. */
  staccate: { unita: Unita; selezione: Selezione }[];
  /** Percorso completo che avrà la copia nuova. */
  destinazione: string;
  impostazioni: Impostazioni;
  errori: Partial<Record<'cartelle' | 'unita' | 'nome' | 'avvio', string>>;
  /** Avvio chiesto, senza ancora la risposta. */
  avvio: boolean;
  /** «Interrompi» confermato: si aspetta che la copia si fermi. */
  interrompe: boolean;
  /** L'ultimo lavoro finito non si mostra più: si sceglie una copia nuova. */
  nascosto: boolean;
}

export const usabile = (u: Unita) => !u.sistema && !u.errore;
const minuto = () => Math.floor(Date.now() / 60_000);
const vuote = (nome: string) => ({ albero: null, aperte: [], figli: {}, selezione: { segni: {}, sciolti: {} }, misure: {}, nome, aggiorna: '', staccate: [] });
/** Un'altra penna sulla stessa lettera è un'altra unità; di una che non risponde non si può dire. */
const stessa = (a: Unita, b: Unita) =>
  a.radice === b.radice && (!!a.errore || !!b.errore || (a.etichetta === b.etichetta && a.totale === b.totale));

/** Le cartelle scelte che si vedono nell'albero. */
function visibili({ albero, aperte, figli, selezione }: IstantaneaScelte): string[] {
  const elenco: string[] = [];
  const scendi = (p: string) => {
    if (cartellaInclusa(selezione, p)) elenco.push(p);
    const f = figli[chiave(p)];
    if (f && 'nodi' in f && aperte.includes(chiave(p))) for (const n of f.nodi) if (n.tipo === 'cartella') scendi(n.percorso);
  };
  for (const x of [...(albero?.utenti ?? []), ...(albero?.dischi ?? [])]) scendi(x.percorso);
  return elenco;
}

export type Scelte = ReturnType<typeof scelte>;

function scelte(t: Trasferimento, agente: boolean) {
  const a = agente
    ? { albero: alberoCopia, figli: figliCopia, misure: misureCopia, unita: trasferimentoUnita, nome: nomeCopia, impostazioni: leggiImpostazioni, salva: salvaImpostazioni }
    : agenteDemo;
  const pc = () => t.leggi().info?.pc ?? '';
  let snap: IstantaneaScelte = {
    ...vuote(pc()),
    unita: [],
    copie: [],
    unitaScelta: '',
    destinazione: '',
    impostazioni: { verifica: 'completa', oneDrive: false, parallelo: 0 },
    errori: {},
    avvio: false,
    interrompe: false,
    nascosto: false,
  };
  const ascolti = new Set<() => void>();
  const metti = (p: Partial<IstantaneaScelte>) => {
    snap = { ...snap, ...p };
    ascolti.forEach((f) => f());
  };
  const bene = (dove: keyof IstantaneaScelte['errori']) => ({ errori: senza(snap.errori, (k) => k === dove) });
  const male = (dove: keyof IstantaneaScelte['errori'], e: unknown) => ({ errori: { ...snap.errori, [dove]: readError(e) } });
  /** Una scelta nuova: l'errore dell'avvio e l'ultimo lavoro finito non valgono più. */
  const scegli = (p: Partial<IstantaneaScelte>) => metti({ ...p, ...bene('avvio'), nascosto: true });

  const inCorso = () => !!t.leggi().info?.lavoro?.inCorso;
  const occupato = () => snap.avvio || inCorso();
  t.ascolta(() => {
    if (snap.interrompe && !inCorso()) metti({ interrompe: false });
  });

  // ---- Albero

  let carica = false;
  /** Impostazioni cambiate qui: valgono più di quelle salvate, che possono arrivare dopo. */
  let cambiate: Partial<Impostazioni> = {};

  async function leggiAlbero() {
    if (carica) return;
    carica = true;
    try {
      const [albero, impostazioni] = await Promise.all([a.albero(), a.impostazioni()]);
      metti({ albero, impostazioni: { ...impostazioni, ...cambiate }, selezione: albero.selezione, ...bene('cartelle') });
      const io = albero.utenti.find((u) => u.attuale);
      if (io) apri(io.percorso);
      conta();
    } catch (e) {
      metti(male('cartelle', e));
    } finally {
      carica = false;
    }
  }

  function apri(percorso: string) {
    const k = chiave(percorso);
    if (snap.aperte.includes(k)) return metti({ aperte: snap.aperte.filter((x) => x !== k) });
    metti({ aperte: [...snap.aperte, k] });
    a.figli(percorso)
      .catch((e) => ({ errore: readError(e) }))
      .then((f) => {
        metti({ figli: { ...snap.figli, [k]: f } });
        conta();
      });
  }

  /** Le unità non sono più quelle di prima: i dischi nuovi entrano nell'albero, quelli staccati si portano via spunte e conti. */
  async function aggiornaDischi(prima: Unita[]) {
    const albero = await a.albero();
    const ce = (u: Unita) => snap.unita.some((x) => stessa(x, u));
    const andati = prima.filter((u) => !ce(u));
    const di = (u: Unita, k: string) => k.startsWith(chiave(u.radice));
    const via = (k: string) => andati.some((u) => di(u, k));
    const spunte = (togli: (k: string) => boolean): Selezione => ({ segni: senza(snap.selezione.segni, togli), sciolti: senza(snap.selezione.sciolti, togli) });
    const staccate = [...snap.staccate, ...andati.map((unita) => ({ unita, selezione: spunte((k) => !di(unita, k)) }))].filter((x) => !vuota(x.selezione));
    const selezione = spunte(via);
    for (const { selezione: s } of staccate.filter((x) => ce(x.unita))) {
      Object.assign(selezione.segni, s.segni);
      Object.assign(selezione.sciolti, s.sciolti);
    }
    metti({
      albero,
      aperte: snap.aperte.filter((k) => !via(k)),
      figli: senza(snap.figli, via),
      misure: senza(snap.misure, via),
      selezione,
      staccate: staccate.filter((x) => !ce(x.unita)),
    });
    conta();
  }

  // ---- Conti: prima quelli che servono al totale, poi le altre cartelle scelte che si vedono

  const inConto = new Set<string>();
  let ferma = new AbortController();

  function conta() {
    if (occupato()) return;
    const { signal } = ferma;
    for (const p of [...daContare(snap.selezione), ...visibili(snap)]) {
      const k = chiave(p);
      if (inConto.size >= CONTI) return;
      if (snap.misure[k] || inConto.has(k)) continue;
      inConto.add(k);
      a.misure([p], signal)
        .then((r) => r.misure[0])
        .catch((e): Conteggio => ({ percorso: p, file: 0, byte: 0, soloOnline: 0, byteSoloOnline: 0, nonLette: 0, errore: readError(e) }))
        .then((c) => {
          inConto.delete(k);
          if (signal.aborted) return;
          metti({ misure: { ...snap.misure, [k]: c } });
          conta();
        });
    }
  }

  // ---- Destinazione

  /** L'unità scelta dall'utente: staccata, non se ne prende un'altra e si aspetta che torni. */
  let aMano: Unita | undefined;
  let legge = false;
  /** Le unità di quando si è letto l'albero. */
  let note: Unita[] | undefined;
  const firma = (unita: Unita[]) => JSON.stringify(unita.map((u) => [u.radice, u.etichetta, u.totale]));

  const aggiornabili = (copie = snap.copie, unita = snap.unitaScelta) =>
    copie
      .filter((c) => unita && c.percorso.toLowerCase().startsWith(unita.toLowerCase()) && c.chiave.pc.toLowerCase() === pc().toLowerCase() && c.origine !== 'iso')
      .slice(0, 3);

  async function leggiUnita() {
    if (legge) return;
    legge = true;
    try {
      const { unita, copie, proposta } = await a.unita();
      const prima = snap.unitaScelta;
      const ce = unita.some((u) => usabile(u) && (aMano ? stessa(u, aMano) : u.radice === prima));
      const scelta = aMano ? (ce ? aMano.radice : '') : ce ? prima : proposta;
      const aggiorna = !scelta || aggiornabili(copie, scelta).some((c) => c.percorso === snap.aggiorna) ? snap.aggiorna : '';
      metti({ unita, copie, unitaScelta: scelta, aggiorna, ...bene('unita') });
      if (scelta !== prima || minuto() !== ultimoMinuto) void anteprima();
      note ??= unita;
      if (snap.albero && firma(unita) !== firma(note)) {
        await aggiornaDischi(note);
        note = unita;
      }
    } catch (e) {
      metti(male('unita', e));
    } finally {
      legge = false;
    }
  }

  let richiesta = 0;
  let ultimoMinuto = 0;
  let battuta: ReturnType<typeof setTimeout>;

  /** Chiede il percorso che avrà la copia: vale solo l'ultima risposta. */
  async function anteprima() {
    const n = ++richiesta;
    ultimoMinuto = minuto();
    if (!snap.unitaScelta) return metti({ destinazione: '' });
    try {
      const { percorso } = await a.nome(snap.unitaScelta, snap.nome);
      if (n === richiesta) metti({ destinazione: percorso, ...bene('nome') });
    } catch (e) {
      if (n === richiesta) metti({ destinazione: '', ...male('nome', e) });
    }
  }

  // ---- Avvio

  async function parti(chiedi: () => Promise<unknown>) {
    if (!agente || snap.avvio) return;
    metti({ avvio: true, ...bene('avvio') });
    ferma.abort(); // i conti non rubano il disco alla copia
    ferma = new AbortController();
    try {
      await chiedi();
      await t.dopoAzione();
      metti({ avvio: false, nascosto: false });
    } catch (e) {
      metti({ avvio: false, ...male('avvio', e) });
    }
    conta();
  }

  return {
    ascolta: (f: () => void) => {
      ascolti.add(f);
      return () => {
        ascolti.delete(f);
      };
    },
    leggi: () => snap,
    /** La scheda mostra le scelte: legge quello che manca e tiene aggiornate le unità. Restituisce come smettere. */
    segui: () => {
      const giro = () => {
        if (occupato()) return;
        if (!snap.albero) void leggiAlbero();
        void leggiUnita();
      };
      giro();
      conta(); // quelli fermati da una copia poi annullata
      const id = setInterval(giro, OGNI);
      return () => clearInterval(id);
    },
    /** Apre o chiude una cartella: ogni apertura la rilegge. */
    apri,
    spunta: (percorso: string, incluso: boolean) => {
      scegli({ selezione: segna(snap.selezione, percorso, incluso) });
      conta();
    },
    spuntaSciolti: (percorso: string, incluso: boolean) => scegli({ selezione: segnaSciolti(snap.selezione, percorso, incluso) }),
    togliTutto: () => scegli({ selezione: { segni: {}, sciolti: {} }, staccate: [] }),
    scegliUnita: (radice: string) => {
      const gia = radice === snap.unitaScelta;
      aMano = snap.unita.find((u) => u.radice === radice);
      scegli(gia ? {} : { unitaScelta: radice, aggiorna: '' });
      if (!gia) void anteprima();
    },
    /** Le copie di questo PC sull'unità scelta, al massimo tre; quelle di SalvaDati.iso non si aggiornano. */
    aggiornabili: () => aggiornabili(),
    scegliAggiorna: (percorso: string) => {
      aMano = snap.unita.find((u) => u.radice === snap.unitaScelta);
      scegli({ aggiorna: percorso });
    },
    scriviNome: (nome: string) => {
      scegli({ nome });
      clearTimeout(battuta);
      battuta = setTimeout(anteprima, DOPO_BATTUTA);
    },
    imposta: (p: Partial<Impostazioni>) => {
      cambiate = { ...cambiate, ...p };
      scegli({ impostazioni: { ...snap.impostazioni, ...p } });
      a.salva(p).catch((e) => metti(male('avvio', e)));
    },
    avvia: () =>
      parti(() => avviaCopia({ ...snap.selezione, ...snap.impostazioni, unita: snap.unitaScelta, nome: snap.nome, aggiorna: snap.aggiorna })),
    riprova: () => parti(riprovaCopia),
    interrompi: async () => {
      if (snap.interrompe) return;
      metti({ interrompe: true });
      await fermaLavoro().catch(() => metti({ interrompe: false })); // come sta il lavoro lo dice lo stato
      await t.dopoAzione();
    },
    /** Dopo una copia finita si torna alle scelte proposte, con le cartelle rilette. */
    nuova: () => {
      scegli(vuote(pc()));
      void leggiAlbero();
      void anteprima();
    },
  };
}

const perStato = new WeakMap<Trasferimento, Scelte>();

/** Le scelte che vanno con lo stato t: le stesse a ogni apertura della pagina. */
export function scelteDi(t: Trasferimento, agente: boolean): Scelte {
  let s = perStato.get(t);
  if (!s) perStato.set(t, (s = scelte(t, agente)));
  return s;
}
