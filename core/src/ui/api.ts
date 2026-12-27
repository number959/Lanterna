import type { Bss, CertData, CertTarget, CpuBench, DefenderInfo, DiskBench, Inventory, RamTest, ReachData, ReachTarget, Scan, SpaceReport, SpeedServer, SpeedTest, SurveySample, Threat } from '../engine';
import type { ADSubnets, CrashData, L2Discovery, OpzioniMappa, ProcessesData, SnmpResult, Win11CPUCheck } from '../engine';
import type { LetturaWifi } from '../engine/diretta';
import type { Anteprima, VistoInRete } from '../engine/inventario';
import type { Tono } from './cielo/figure';
import { aSchermoAcceso, salvaSulTelefono, TELEFONO } from './telefono';
import type { AccessoMega, Albero, Conteggio, Elenco, Impostazioni, InfoMega, InfoRitorno, InfoTrasferimento, LetturaCopia, PianoRitorno, RichiestaCopia, RichiestaRitorno, RispostaMega, UnitaECopie } from './trasferimento/tipi';

// Comunicazione con l'agente locale (Polaris.exe serve / finestra).
// L'interfaccia è servita dallo stesso agente, quindi i percorsi sono relativi.

/** Sul telefono l'errore di rete del browser si legge, in inglese, in ogni pagina: si traduce qui una volta sola. Android può fermare l'agente, e il guscio lo riaccende. */
const fetch: typeof globalThis.fetch = (...a) =>
  globalThis.fetch(...a).catch((e) => {
    throw TELEFONO && e instanceof TypeError ? new Error('Polaris non risponde: aspetta qualche secondo e riprova') : e;
  });

export interface AgentInfo {
  name: string;
  version: string;
  platform: string;
  host?: string;
}

export interface ProgressStep {
  id: string;
  label: string;
  state: 'pending' | 'running' | 'done' | 'error';
}

export interface Progress {
  running: boolean;
  steps: ProgressStep[];
  error?: string;
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', ...init });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return (await r.json()) as T;
}

/** `perche`: il motivo, quando l'agente non c'è. Sul telefono c'è sempre, ma appena aperta l'app può tardare. */
export async function agentInfo(perche?: (motivo: string) => void): Promise<AgentInfo | null> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TELEFONO ? 8000 : 1500);
    const info = await getJson<AgentInfo>('api/info', { signal: ctl.signal });
    clearTimeout(t);
    return info?.name ? info : null;
  } catch (e) {
    perche?.(e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** Le licenze dei componenti dell'app. Dove il file non c'è l'agente risponde con la pagina. */
export async function licenze(): Promise<string> {
  const r = await fetch('licenze.txt');
  if (!r.ok || !/^text\/plain\b/.test(r.headers.get('Content-Type') ?? '')) throw new Error('In questa copia dell’app le licenze non ci sono');
  return r.text();
}

export async function lastScan(): Promise<Scan | null> {
  const r = await fetch('api/scan', { cache: 'no-store' });
  if (r.status === 204 || r.status === 404) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as Scan;
}

/**
 * Avvia una nuova analisi e attende la fine, notificando l'avanzamento reale.
 * Un 409 perché un'analisi è già in corso (busy "scan"; un agente precedente,
 * senza busy, lo dice con il solo messaggio) se ne segue l'avanzamento; ogni
 * altro 409 (test della CPU o del disco, misura del Wi-Fi, test di Internet)
 * è un rifiuto, con il messaggio dell'agente.
 */
export const runScan = (onProgress: (p: Progress) => void) => aSchermoAcceso(() => analisi(onProgress));
async function analisi(onProgress: (p: Progress) => void): Promise<Scan> {
  const start = await fetch('api/scan', { method: 'POST' });
  if (start.status === 409) {
    let body: { error?: string; busy?: string } = {};
    try {
      body = (await start.json()) ?? {};
    } catch {
      // corpo non JSON
    }
    const running = body.busy === 'scan' || (body.busy === undefined && body.error === 'analisi già in corso');
    if (!running) throw new Error(body.error || 'Avvio analisi: HTTP 409');
  } else if (!start.ok) throw new Error(`Avvio analisi: HTTP ${start.status}`);
  for (;;) {
    await new Promise((r) => setTimeout(r, 400));
    const p = await getJson<Progress>('api/progress');
    onProgress(p);
    if (!p.running) {
      if (p.error) throw new Error(p.error);
      const s = await lastScan();
      if (!s) throw new Error('Analisi terminata senza risultato');
      return s;
    }
  }
}

/** Una misura per il monitor: millisecondi, null se la risposta si è persa, undefined se l'agente non sa chi misurare. */
export async function ping(target: 'gateway' | 'internet' | 'operatore' | 'nomi'): Promise<number | null | undefined> {
  const r = await fetch(`api/ping?target=${target}`, { cache: 'no-store' });
  if (r.status === 404) return undefined;
  if (!r.ok) throw await errorOf(r);
  return ((await r.json()) as { ms: number | null }).ms;
}

// ---- Infrastruttura: partono solo su richiesta esplicita dell'utente.

/** Errore restituito dall'agente, con il messaggio in italiano già pronto da mostrare. */
async function errorOf(r: Response): Promise<Error> {
  try {
    const body = (await r.json()) as { error?: string };
    if (body.error) return new Error(body.error);
  } catch {
    // corpo non JSON
  }
  return new Error(`HTTP ${r.status}`);
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw await errorOf(r);
  return (await r.json()) as T;
}

export interface InventoryProgress {
  running: boolean;
  phase?: 'ping' | 'nomi' | string;
  done: number;
  total: number;
  error?: string;
  result?: Inventory;
}

export const inventoryStatus = () => getJson<InventoryProgress>('api/inventory');

/**
 * Avvia l'inventario (serve la conferma di autorizzazione) e ne attende la
 * fine riportando l'avanzamento reale. `resume` riprende un inventario già
 * in corso senza avviarne un altro.
 */
export const runInventory: typeof inventario = (...a) => aSchermoAcceso(() => inventario(...a));
async function inventario(
  onProgress: (p: InventoryProgress) => void,
  opts: { resume?: boolean; signal?: AbortSignal; subnet?: string } = {},
): Promise<Inventory> {
  if (!opts.resume) await postJson<{ started: boolean }>('api/inventory', { authorized: true, ...(opts.subnet ? { subnet: opts.subnet } : {}) });
  for (;;) {
    await new Promise((r) => setTimeout(r, 500));
    if (opts.signal?.aborted) throw new DOMException('interrotto', 'AbortError');
    const p = await inventoryStatus();
    onProgress(p);
    if (!p.running) {
      if (p.error) throw new Error(p.error);
      if (!p.result) throw new Error('Inventario terminato senza risultato');
      return p.result;
    }
  }
}

export const runReach = (targets: ReachTarget[]) => postJson<ReachData>('api/reach', { targets });

// ---- Scoperta delle reti e delle VLAN: su richiesta esplicita dell'utente.

export type DiscoverKind = 'l2' | 'ad' | 'snmp';

export interface DiscoverState<T> {
  running: boolean;
  startedAt?: string;
  /** Durata prevista dell'ascolto, in secondi. */
  seconds?: number;
  /** Secondi trascorsi dall'avvio. */
  elapsed?: number;
  target?: string;
  /** Passo in corso della lettura SNMP. */
  step?: string;
  error?: string;
  /** Tipo di errore SNMP: invalid, notPrivate, timeout, auth, refused, unreachable, deadline, canceled, protocol. */
  errorKind?: string;
  result?: T;
  results?: T[];
}

export const discoverStatus = <T>(kind: DiscoverKind) => getJson<DiscoverState<T>>(`api/discover/${kind}`);

async function runDiscover<T>(kind: DiscoverKind, body: unknown, onProgress: (st: DiscoverState<T>) => void, resume?: boolean): Promise<DiscoverState<T>> {
  if (!resume) await postJson<{ started: boolean }>(`api/discover/${kind}`, body);
  for (;;) {
    await new Promise((r) => setTimeout(r, 500));
    const st = await discoverStatus<T>(kind);
    onProgress(st);
    if (!st.running) return st;
  }
}

/**
 * Ascolta per circa un minuto gli annunci che lo switch manda alla porta del
 * PC (LLDP, CDP, DTP, Spanning Tree). Polaris non trasmette nulla; serve
 * l'avvio come amministratore e una scheda cablata collegata.
 */
export async function listenSwitch(seconds: number, onProgress: (st: DiscoverState<L2Discovery>) => void, opts: { resume?: boolean } = {}): Promise<L2Discovery> {
  const st = await runDiscover<L2Discovery>('l2', { seconds }, onProgress, opts.resume);
  if (st.error) throw new Error(st.error);
  if (!st.result) throw new Error('Ascolto terminato senza risultato');
  return st.result;
}

/** Interrompe l'ascolto in corso. */
export async function stopListen(): Promise<void> {
  const r = await fetch('api/discover/l2', { method: 'DELETE', cache: 'no-store' });
  if (!r.ok) throw await errorOf(r);
}

/** Legge le sottoreti definite in Active Directory (solo PC in un dominio). */
export async function readADSubnets(onProgress: (st: DiscoverState<ADSubnets>) => void = () => undefined): Promise<ADSubnets> {
  const st = await runDiscover<ADSubnets>('ad', {}, onProgress);
  if (st.error) throw new Error(st.error);
  if (!st.result) throw new Error('Lettura terminata senza risultato');
  return st.result;
}

/** Credenziali SNMP: restano solo in memoria per la durata della richiesta. */
export interface SnmpCreds {
  version: '2c' | '3';
  community?: string;
  user?: string;
  auth?: string;
  authPass?: string;
  priv?: string;
  privPass?: string;
}

/**
 * Legge in sola lettura un router o uno switch della rete interna con le
 * credenziali del tecnico. Le credenziali viaggiano solo verso l'agente
 * locale e non vengono salvate; l'esito non le contiene.
 */
export async function readSnmp(target: string, creds: SnmpCreds, onProgress: (st: DiscoverState<SnmpResult>) => void = () => undefined): Promise<SnmpResult> {
  const st = await runDiscover<SnmpResult>('snmp', { target, authorized: true, creds }, onProgress);
  if (st.error) throw new Error(st.error);
  const r = (st.results ?? []).find((x) => x.target === target.trim());
  if (!r) throw new Error('Lettura terminata senza risultato');
  return r;
}

/** Interrompe la lettura SNMP in corso. */
export async function stopSnmp(): Promise<void> {
  const r = await fetch('api/discover/snmp', { method: 'DELETE', cache: 'no-store' });
  if (!r.ok) throw await errorOf(r);
}

/**
 * Legge i certificati TLS dei servizi indicati (al massimo 20, solo indirizzi
 * privati). La risposta arriva alla fine del controllo, fino a circa due
 * minuti; 409 se un controllo è già in corso, 501 se l'agente non lo offre.
 */
export const runCerts = (targets: CertTarget[]) => postJson<CertData>('api/certs', { targets });

/** L'ultimo controllo dei certificati fatto dall'agente, o null se non ce n'è. */
export async function lastCerts(): Promise<CertData | null> {
  const r = await fetch('api/certs', { cache: 'no-store' });
  if (r.status === 204 || r.status === 404) return null;
  if (!r.ok) throw await errorOf(r);
  return (await r.json()) as CertData;
}

/** Rilegge subito impostazioni e file delle schermate blu (solo letture); 501 se l'agente non lo offre. */
export async function readCrashes(): Promise<CrashData> {
  const r = await fetch('api/crashes', { cache: 'no-store' });
  if (!r.ok) throw await errorOf(r);
  return (await r.json()) as CrashData;
}

/**
 * Rilegge subito i processi con file, firma e connessioni riassunte (solo
 * letture, mai indirizzi remoti); 501 se l'agente non lo offre. Il carico del
 * processore si misura solo durante l'analisi: qui non c'è.
 */
export async function readProcesses(): Promise<ProcessesData> {
  const r = await fetch('api/processes', { cache: 'no-store' });
  if (!r.ok) throw await errorOf(r);
  return (await r.json()) as ProcessesData;
}

/**
 * Confronta il processore con l'elenco ufficiale dei processori supportati da
 * Windows 11: il PC scarica la pagina da learn.microsoft.com solo ora, la
 * legge e la scarta (409 se un confronto è già in corso, 501 se l'agente non
 * lo offre). L'esito può essere "unknown" con il motivo in `error`.
 */
export const checkWin11Cpus = () => postJson<Win11CPUCheck>('api/win11/cpus', {});

// ---- Mappa del Wi-Fi per stanza: una misura alla volta, su richiesta.

export interface SurveyProgress {
  /** "misura" (segnale e ping) o "scansione" (alla fine). */
  phase: 'misura' | 'scansione';
  elapsedMs: number;
  seconds: number;
  /** Ultima lettura del segnale; rssi: tutte quelle fatte finora. */
  dbm?: number;
  rssi: number[];
  roams: number;
  pings: number;
  replies: number;
}

export interface SurveyState {
  running: boolean;
  room?: string;
  progress?: SurveyProgress;
  error?: string;
  /** Esito dell'ultima misura (l'agente lo toglie all'avvio della successiva). */
  result?: SurveySample;
}

export interface SurveyRequest {
  room: string;
  /** Da 10 a 20 secondi (predefiniti 15). */
  seconds?: number;
  /** Una scansione delle reti alla fine (predefinita sì). */
  scan?: boolean;
}

export const surveyStatus = () => getJson<SurveyState>('api/wifi/survey');

/** Interrompe la misura in corso. */
export async function stopSurvey(): Promise<void> {
  const r = await fetch('api/wifi/survey', { method: 'DELETE', cache: 'no-store' });
  if (!r.ok) throw await errorOf(r);
}

/**
 * Avvia la misura di un punto e ne attende la fine (circa 15 secondi, più
 * la scansione); `resume` segue una misura già avviata. 409 se è in corso
 * un'altra misura, un'analisi o un inventario.
 */
export const runSurvey: typeof misuraStanza = (...a) => aSchermoAcceso(() => misuraStanza(...a));
async function misuraStanza(req: SurveyRequest, onProgress: (st: SurveyState) => void, opts: { resume?: boolean } = {}): Promise<SurveySample> {
  if (!opts.resume) await postJson<{ started: boolean }>('api/wifi/survey', req);
  for (;;) {
    await new Promise((r) => setTimeout(r, 400));
    const st = await surveyStatus();
    onProgress(st);
    if (!st.running) {
      if (st.error) throw new Error(st.error);
      if (!st.result) throw new Error('Misura terminata senza risultato');
      return st.result;
    }
  }
}

// ---- Test di velocità: partono solo su richiesta esplicita dell'utente.

export interface BenchProgress {
  phase: string;
  done: number;
  /** Velocità misurata finora nella fase in corso (MB/s). */
  value?: number;
  /** MB/s secondo per secondo della fase multi-thread del processore. */
  samples?: number[];
  /** Test della RAM: errori trovati finora e passaggio in corso. */
  errors?: number;
  pass?: number;
}

export interface BenchState {
  running: boolean;
  kind?: 'cpu' | 'disk' | 'ram';
  drive?: string;
  progress?: BenchProgress;
  error?: string;
  cpu?: CpuBench;
  disk?: DiskBench;
  ram?: RamTest;
}

export type BenchRequest = { kind: 'cpu' } | { kind: 'disk'; drive: string; confirm: true };
export type RamRequest = { kind: 'ram'; preset: 'quick' | 'standard' | 'long'; confirm: true };

/**
 * Avvia il test della RAM e ne attende la fine; un test interrotto
 * restituisce comunque l'esito della parte provata.
 */
export async function runRamTest(req: RamRequest, onProgress: (st: BenchState) => void, opts: { resume?: boolean } = {}): Promise<RamTest> {
  if (!opts.resume) await postJson<{ started: boolean }>('api/bench', req);
  const startedAt = Date.now();
  for (;;) {
    await new Promise((r) => setTimeout(r, 400));
    const st = await benchStatus();
    onProgress(st);
    if (!st.running) {
      // Ripreso un test già in corso, il risultato è il suo anche se è partito prima.
      if (st.ram && (opts.resume || Date.parse(st.ram.startedAt) >= startedAt - 60000)) return st.ram;
      throw new Error(st.error || 'Test terminato senza risultato');
    }
  }
}

export const benchStatus = () => getJson<BenchState>('api/bench');

/** Interrompe il test in corso (il file temporaneo del test dei dischi viene cancellato). */
export async function stopBench(): Promise<void> {
  const r = await fetch('api/bench', { method: 'DELETE', cache: 'no-store' });
  if (!r.ok) throw await errorOf(r);
}

/**
 * Avvia un test di velocità e ne attende la fine riportando l'avanzamento
 * reale; `resume` segue un test già avviato (per esempio da un'altra finestra).
 */
export async function runBench(req: BenchRequest, onProgress: (st: BenchState) => void, opts: { resume?: boolean } = {}): Promise<CpuBench | DiskBench> {
  if (!opts.resume) await postJson<{ started: boolean }>('api/bench', req);
  for (;;) {
    await new Promise((r) => setTimeout(r, 300));
    const st = await benchStatus();
    onProgress(st);
    if (!st.running) {
      if (st.error) throw new Error(st.error);
      const res = req.kind === 'cpu' ? st.cpu : st.disk;
      if (!res) throw new Error('Test terminato senza risultato');
      return res;
    }
  }
}

// ---- Cosa occupa spazio: legge l'elenco dei file di un'unità, su richiesta.

export interface SpaceProgress {
  dirs: number;
  files: number;
  alloc: number;
  elapsedMs: number;
}

export interface SpaceState {
  running: boolean;
  drive?: string;
  progress?: SpaceProgress;
  error?: string;
  /** Ultima analisi (anche interrotta: partial). */
  result?: SpaceReport;
}

export const spaceStatus = () => getJson<SpaceState>('api/space');

/** Interrompe l'analisi in corso: resta il risultato parziale. */
export async function stopSpace(): Promise<void> {
  const r = await fetch('api/space', { method: 'DELETE', cache: 'no-store' });
  if (!r.ok) throw await errorOf(r);
}

/**
 * Avvia l'analisi dello spazio di un'unità e ne attende la fine; un'analisi
 * interrotta restituisce comunque i valori letti fino a quel momento.
 */
export async function runSpace(drive: string, onProgress: (st: SpaceState) => void, opts: { resume?: boolean } = {}): Promise<{ report: SpaceReport; error?: string }> {
  if (!opts.resume) await postJson<{ started: boolean }>('api/space', { drive });
  for (;;) {
    await new Promise((r) => setTimeout(r, 400));
    const st = await spaceStatus();
    onProgress(st);
    if (!st.running) {
      // L'agente toglie il risultato precedente all'avvio: questo è il nuovo.
      if (!st.result) throw new Error(st.error || 'Analisi terminata senza risultato');
      return { report: st.result, error: st.error };
    }
  }
}

/**
 * Apre in Esplora file una cartella (o la cartella di un file, selezionandolo)
 * dell'ultima analisi. `startedAt` è quello del rapporto mostrato: se nel
 * frattempo l'unità è stata analizzata di nuovo (anche da un'altra finestra)
 * gli identificativi sono cambiati e l'agente risponde "elemento non trovato".
 */
export const openSpaceItem = (drive: string, id: number, file: boolean, startedAt: string) =>
  postJson<{ opened: boolean }>('api/space/open', { drive, id, file, startedAt });

// ---- Test di velocità di Internet con M-Lab: solo su richiesta, con il consenso.

export interface SpeedProgress {
  phase: 'locate' | 'idle' | 'download' | 'upload';
  mbps?: number;
  latencyMs?: number;
  elapsedMs: number;
  phaseMs?: number;
  server?: SpeedServer;
}

export interface SpeedState {
  running: boolean;
  progress?: SpeedProgress;
  error?: string;
  result?: SpeedTest;
  /** Secondi prima che l'agente accetti un altro test; test ancora possibili oggi. */
  waitSec?: number;
  left: number;
}

export const speedStatus = () => getJson<SpeedState>('api/speedtest');

/** Interrompe il test in corso. */
export async function stopSpeed(): Promise<void> {
  const r = await fetch('api/speedtest', { method: 'DELETE', cache: 'no-store' });
  if (!r.ok) throw await errorOf(r);
}

/**
 * Avvia il test (l'utente ha appena dato il consenso) e ne attende la fine,
 * riportando l'avanzamento. 409 se c'è già un test o un'analisi, 429 se è
 * troppo presto: il messaggio dell'agente dice quanto aspettare.
 */
export const runSpeed: typeof misuraVelocita = (...a) => aSchermoAcceso(() => misuraVelocita(...a));
async function misuraVelocita(onProgress: (st: SpeedState) => void, opts: { resume?: boolean } = {}): Promise<SpeedTest> {
  if (!opts.resume) await postJson<{ started: boolean }>('api/speedtest', { consent: true });
  for (;;) {
    await new Promise((r) => setTimeout(r, 400));
    const st = await speedStatus();
    onProgress(st);
    if (!st.running) {
      if (!st.result) throw new Error(st.error || 'Test terminato senza risultato');
      return st.result;
    }
  }
}

// ---- Microsoft Defender: scansioni e aggiornamento delle firme su richiesta.

export type DefenderAction = 'quick' | 'full' | 'update' | 'custom';

/** Una minaccia trovata dal controllo virus, con i file che la contengono. */
export interface Minaccia {
  name: string;
  files: string[];
}

/** Con che cosa ha guardato un controllo virus. Quello che non si è potuto leggere manca. */
export interface Preparazione {
  /** Le firme si sono aggiornate adesso, o erano già le ultime. */
  updated: boolean;
  updateError?: string;
  /** Dopo l'aggiornamento. */
  signatureAgeDays?: number;
  /** La protezione cloud è accesa. */
  cloud?: boolean;
  /** C'è un altro antivirus: Defender non usa il cloud. */
  passive?: boolean;
  /** Se da qui il servizio cloud risponde: «blocked» se Internet c'è e lui no. Manca se non si capisce. */
  network?: 'ok' | 'blocked' | 'offline';
}

export interface DefenderResult {
  action: DefenderAction;
  startedAt: string;
  durationMs: number;
  message: string;
  newThreats: number;
  defender?: DefenderInfo;
  threats: Threat[] | null;
  /** Solo del controllo virus ("custom"): che cosa ha guardato e che cosa ha trovato. */
  path?: string;
  found?: Minaccia[];
  prep?: Preparazione;
}

export interface DefenderState {
  running: boolean;
  action?: DefenderAction;
  /** Che cosa guarda il controllo virus. */
  path?: string;
  startedAt?: string;
  /** Con che cosa guarda: manca finché si prepara. */
  prep?: Preparazione;
  error?: string;
  result?: DefenderResult;
}

export const defenderStatus = () => getJson<DefenderState>('api/defender');

/** Interrompe la scansione in corso. */
export async function stopDefender(): Promise<void> {
  const r = await fetch('api/defender', { method: 'DELETE', cache: 'no-store' });
  if (!r.ok) throw await errorOf(r);
}

/**
 * Avvia un'operazione di Defender e ne attende la fine (una scansione
 * completa può durare ore: lo stato si controlla ogni secondo); `resume`
 * segue un'operazione già avviata. `path` e `pronto` servono solo a "custom":
 * `pronto` riceve lo stato quando la preparazione è finita.
 */
export async function runDefender(action: DefenderAction, opts: { resume?: boolean; path?: string; pronto?: (prep: Preparazione, startedAt?: string) => void } = {}): Promise<DefenderResult> {
  if (!opts.resume) await postJson<{ started: boolean }>('api/defender', { action, path: opts.path || undefined });
  for (;;) {
    await new Promise((r) => setTimeout(r, 1000));
    const st = await defenderStatus();
    if (!st.running) {
      if (st.error) throw new Error(st.error);
      if (!st.result) throw new Error('Operazione terminata senza esito');
      return st.result;
    }
    if (st.prep) opts.pronto?.(st.prep, st.startedAt);
  }
}

/** Apre la finestra di Windows per scegliere una cartella: risponde quando si chiude, "" se si annulla. */
export const scegliCartella = async () => (await postJson<{ path: string }>('api/defender/cartella', {})).path;

// ---- Cassetta degli attrezzi: l'agente apre solo voci della sua lista bianca.

/** Versione portable già scaricata dal sito ufficiale. */
export interface PortableState {
  version?: string;
  signer?: string;
  /** Giorno del download (AAAA-MM-GG). */
  date?: string;
  /** Scaduta (Microsoft Safety Scanner smette di funzionare dopo 10 giorni). */
  expired?: boolean;
  /** Presente se il file non è quello verificato: allora non si avvia. */
  problem?: string;
  /** Copia nel kit per l'uso senza Internet, accanto a Polaris. */
  kit?: boolean;
}

/**
 * Download in corso o appena concluso (total -1 se il sito non dichiara la
 * dimensione). Per il kit (kit true) i programmi si scaricano uno dopo
 * l'altro: queue quelli che mancano, ready quelli pronti, failed quelli non
 * riusciti con il motivo.
 */
export interface FetchState {
  running: boolean;
  tool?: string;
  done: number;
  total: number;
  error?: string;
  kit?: boolean;
  queue?: string[];
  ready?: string[];
  failed?: Record<string, string>;
}

export interface ToolsState {
  installed: Record<string, { version?: string }>;
  /** Programmi inclusi nel pacchetto: problem se il file non è l'originale (e allora non si avvia). */
  bundled?: Record<string, { version: string; problem?: string }>;
  portable?: Record<string, PortableState>;
  /** Programmi che su questo PC si possono scaricare. */
  fetchable?: string[];
  /** L'agente sa preparare il kit per l'uso senza Internet. */
  kit?: boolean;
  fetch?: FetchState;
}

export const toolsStatus = () => getJson<ToolsState>('api/tools');

/** Frequenza effettiva dei core in un istante, dai contatori delle prestazioni di Windows. */
export interface CpuClockSample {
  /** Media dei core, come la mostra Gestione attività (MHz). */
  mhz: number;
  /** Il core più veloce in questo istante (MHz). */
  maxMhz: number;
  /** Frequenza nominale (MHz). */
  baseMhz: number;
  /** Frequenza effettiva in percentuale della nominale: oltre 100 = turbo. */
  perfPct: number;
  loadPct: number;
  cores: { id: string; mhz: number; loadPct: number }[];
  at: string;
}

export async function cpuClock(signal?: AbortSignal): Promise<CpuClockSample> {
  const r = await fetch('api/cpu/clock', { cache: 'no-store', signal });
  if (!r.ok) throw await errorOf(r);
  return (await r.json()) as CpuClockSample;
}

/** Un sensore del monitor (come una riga di HWiNFO). */
export interface SensorReading {
  /** Stabile da una lettura all'altra. */
  id: string;
  label: string;
  value: number;
  /** "%", "MHz", "°C", "W", "V", "MB/s", "Mbit/s", "ms", "GB", "MB", "Wh", "giri/min", "/s", "ore" o vuota. */
  unit: string;
  /** Soglie di attenzione e di allarme; con below valgono verso il basso. */
  warn?: number;
  crit?: number;
  below?: boolean;
  /** Riga di dettaglio, nascosta finché non si chiede di vederla. */
  detail?: boolean;
}

export type SensorKind = 'cpu' | 'thermal' | 'gpu' | 'memory' | 'disk' | 'network' | 'battery' | 'system';

export interface SensorGroup {
  id: string;
  kind: SensorKind;
  name: string;
  sub?: string;
  sensors: SensorReading[];
}

export interface SensorSnapshot {
  at: string;
  groups: SensorGroup[];
  /** Ciò che su questo PC non si legge, in parole semplici. */
  missing?: string[];
}

/** Legge i sensori dall'agente (contatori di Windows, driver video, batteria, SMART). */
export async function readSensors(signal?: AbortSignal): Promise<SensorSnapshot> {
  const r = await fetch('api/sensors', { cache: 'no-store', signal });
  if (!r.ok) throw await errorOf(r);
  return (await r.json()) as SensorSnapshot;
}

/** Scarica dal sito ufficiale la versione portable e ne verifica la firma (in background). */
export const fetchTool = (tool: string) => postJson<{ started: boolean }>('api/tools/fetch', { tool });

export async function cancelFetch(): Promise<void> {
  const r = await fetch('api/tools/fetch', { method: 'DELETE', cache: 'no-store' });
  if (!r.ok) throw await errorOf(r);
}

/** Prepara il kit per l'uso senza Internet accanto a Polaris (in background). */
export const prepareKit = (tools: string[]) => postJson<{ started: boolean; tools: string[] }>('api/tools/kit', { tools });

/** Elimina la copia scaricata. */
export const removeTool = (tool: string) => postJson<{ removed: boolean }>('api/tools/remove', { tool });

/** Apre uno strumento di Windows, un programma (la copia inclusa in Polaris o quella installata: app) o il suo sito ufficiale (site). */
export const openTool = (tool: string, target: 'app' | 'site') => postJson<{ opened: boolean }>('api/open', { tool, target });

// ---- Inventario tecnico: una cartella per struttura dentro Inventario, accanto a Polaris.exe.

/** Una struttura della cartella Inventario. */
export interface StrutturaInv {
  /** Nome della cartella. */
  id: string;
  nome: string;
  cartella: string;
  /** PC salvati. */
  pc: number;
  /** Per l'ordine e la scelta già fatta: senza salvataggi vale la data di creazione. */
  aggiornato: string;
  /** Ultimo salvataggio vero (PC, nomi o scansione della rete); vuoto se non ce n'è. */
  salvato: string;
  /** inventario.json illeggibile: non si può scegliere. */
  errore: string;
}

/** Un PC salvato nella struttura, con i nomi dati dal tecnico. */
export interface RigaInv {
  id: string;
  nome: string;
  stanza: string;
  /** Vuoto: vale l'utente rilevato. */
  utente: string;
  utenteRilevato: string;
  note: string;
  nomeComputer: string;
  produttore: string;
  modello: string;
  seriale: string;
  salvato: string;
  /** Salvato con l'OK dell'analisi di adesso. */
  corrente: boolean;
}

export type NomiInv = Pick<RigaInv, 'nome' | 'stanza' | 'utente' | 'note'>;

/** Lettura dei dati di questo PC (numeri di serie, programmi, stampanti), fatta dopo ogni analisi. */
export type LetturaInv = 'ferma' | 'in corso' | 'pronta' | 'errore';

export interface StatoInventario {
  radice: string;
  /** Esiste la cartella Inventario. */
  esiste: boolean;
  /** Al primo avvio con la cartella: chiedere su quale struttura si lavora. */
  daScegliere: boolean;
  strutture: StrutturaInv[];
  scelta: StrutturaInv | null;
  pc: RigaInv[];
  errore: string;
  /** Questo PC: analisi di adesso, lettura e, dopo l'OK, il PC salvato. */
  corrente: { analisi: string; lettura: LetturaInv; errore: string; nonLetti: string[]; id: string; nome: string; salvato: string };
  excel: { stato: 'nessuno' | 'presente' | 'in corso' | 'aggiornato' | 'aperto' | 'errore'; file: string; quando: string; errore: string };
  /** firma cambia a ogni scrittura nella struttura; firmaScansioni solo con i file delle scansioni. */
  rete: { scansioni: number; ultima: { salvato: string; nomeComputer: string } | null; firma: string; firmaScansioni: string };
  /** Solo nella risposta di «Salva le modifiche» e dell'OK della scansione: dati scritti, inventario.json no. */
  avviso?: string;
}

/** Controllo di questo PC nella struttura, prima dell'OK. */
export interface ControlloInv {
  analisi: string;
  lettura: LetturaInv;
  errore: string;
  nonLetti: string[];
  /** Vuoto finché la lettura non è pronta. */
  esito: '' | 'nuovo' | 'salvato' | 'stesso-seriale' | 'stesso-nome' | 'altro-seriale';
  /** Il PC già salvato a cui somiglia. */
  altro: RigaInv | null;
  /** Valori iniziali dei campi. */
  nomi: NomiInv;
  utenteRilevato: string;
  nomeComputer: string;
}

export interface RichiestaSalva {
  /** L'analisi controllata: se nel frattempo ne è finita un'altra, l'agente rifiuta (409). */
  analisi: string;
  esito: ControlloInv['esito'];
  altro: string;
  sostituisci: boolean;
  nomi: NomiInv;
}

export interface EsitoSalva {
  id: string;
  nome: string;
  salvato: string;
  /** Per esempio l'Excel aperto. */
  avviso: string;
  /** Il PC è scritto, i nomi no: sono ancora da salvare. */
  senzaNomi?: boolean;
}

export type AnteprimaRete = Anteprima;

export interface ReteInventario {
  scan: Scan | null;
  opzioni: OpzioniMappa;
  postazioni: Record<string, VistoInRete>;
  dispositivi: number;
  reti: string[];
  firma: string;
  /** Delle scansioni da cui viene dispositivi. */
  firmaScansioni: string;
}

async function chiedi<T>(url: string, method = 'GET', body?: unknown, signal?: AbortSignal, keepalive?: boolean): Promise<T> {
  const r = await fetch(url, {
    method,
    cache: 'no-store',
    signal,
    keepalive,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!r.ok) throw await errorOf(r);
  return (r.status === 204 ? undefined : await r.json()) as T;
}

/** Un'analisi già fatta su questo PC e su questa rete: di ogni pagina, giudizio e valore breve delle quattro stelle. */
export interface VoceStorico {
  quando: string;
  stelle: Record<string, [tono: Tono, breve: string][]>;
}
/** Ricorda le stelle dell'ultima analisi. Dà tutte quelle della stessa rete, dalla più vecchia. */
export const ricordaAnalisi = (analisi: string, stelle: VoceStorico['stelle']) => chiedi<VoceStorico[]>('api/storico', 'POST', { analisi, stelle });

/** Il Wi-Fi in diretta. Il tipo gemello è Stato in windows/internal/diretta/diretta.go. */
export interface StatoDiretta {
  attiva: boolean;
  /** Quando è partita, millisecondi dal 1970: ogni volta che si riaccende conta le letture di nuovo da uno. */
  inizio: number;
  /** Perché si è fermata. */
  motivo?: string;
  /** Si è fermata perché è passata un'ora: non riparte da sola. */
  scaduta?: boolean;
  /** Quelle con un numero più alto di quello chiesto. */
  letture: LetturaWifi[];
  reti: Bss[];
  /** Fine dell'ultima ricerca delle reti riuscita, millisecondi dal 1970. */
  cercato?: number;
  /** Perché l'ultima ricerca non è riuscita. */
  cercaNo?: string;
}
export const avviaDiretta = () => chiedi<unknown>('api/wifi/diretta', 'POST', {});
export const statoDiretta = (dopo: number) => chiedi<StatoDiretta>(`api/wifi/diretta?dopo=${dopo}`);
export const cercaReti = () => chiedi<unknown>('api/wifi/diretta/cerca', 'POST', {});
export const fermaDiretta = () => chiedi<unknown>('api/wifi/diretta', 'DELETE');

export const inventarioStato = () => chiedi<StatoInventario>('api/inventario');
/** Sceglie la struttura su cui lavorare (o nessuna) fino alla chiusura di Polaris; nuova la crea. */
export const scegliStruttura = (s: { id: string } | { nuova: string } | { nessuna: true }) => chiedi<StatoInventario>('api/inventario/struttura', 'POST', s);
export const controlloInventario = () => chiedi<ControlloInv>('api/inventario/controllo');
/** Rilegge i dati di questo PC (dopo un errore o con parti non lette). */
export const rileggiPC = () => chiedi<{ started: boolean }>('api/inventario/lettura', 'POST', {});
/**
 * L'OK: salva questo PC nella struttura scelta. Senza risposta entro un minuto la richiesta si
 * interrompe, così il dialogo si sblocca; il server può aver scritto lo stesso, e il suo controllo
 * dei doppioni respinge lo stesso OK ripetuto.
 */
export async function salvaPC(r: RichiestaSalva): Promise<EsitoSalva> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 60_000);
  try {
    return await chiedi<EsitoSalva>('api/inventario/salva', 'POST', r, ctl.signal);
  } catch (e) {
    if (!ctl.signal.aborted) throw e;
    throw new Error('Polaris non ha risposto entro un minuto: il PC potrebbe essere salvato lo stesso. Il controllo si rilegge: se dice «Già salvato», il PC è nell\'inventario e «OK, salva» aggiorna solo i suoi dati.');
  } finally {
    clearTimeout(t);
  }
}
/** Nomi cambiati nella tabella, con tutti e quattro i nomi di ogni riga. */
export const salvaNomi = (modifiche: (NomiInv & { id: string })[]) => chiedi<StatoInventario>('api/inventario/nomi', 'PUT', { modifiche });
/** Nella pagina ci sono nomi non salvati: solo sì o no, mai quali. Prima di chiudersi Polaris lo chiede. Arriva anche se la pagina intanto si chiude. */
export const diciSospesi = (sospesi: boolean) => chiedi<void>('api/inventario/sospesi', 'PUT', { sospesi }, undefined, true);
/** Ricostruisce l'Excel in sottofondo. */
export const aggiornaExcel = () => chiedi<{ started: boolean }>('api/inventario/excel', 'POST', {});
/** Riepilogo della scansione appena finita, prima dell'OK. */
export const anteprimaRete = (sottorete: string, inizio: string) => chiedi<AnteprimaRete>('api/inventario/rete/anteprima', 'POST', { sottorete, inizio });
/** L'OK: salva la scansione nella struttura. */
export const salvaRete = (sottorete: string, inizio: string) => chiedi<StatoInventario>('api/inventario/rete/salva', 'POST', { sottorete, inizio });
/** Dispositivi, mappa e postazioni viste dalle scansioni salvate. */
export const reteInventario = () => chiedi<ReteInventario>('api/inventario/rete');

export function download(name: string, content: string, type: string) {
  if (TELEFONO) return salvaSulTelefono(name, type, content);
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 0);
}

/** Copia negli appunti. In una WebView gli appunti nuovi possono essere vietati: allora si copia una casella selezionata, come si è sempre fatto. */
export async function copia(testo: string): Promise<void> {
  try {
    return await navigator.clipboard.writeText(testo);
  } catch (e) {
    const casella = document.createElement('textarea'), prima = document.activeElement as HTMLElement | null;
    casella.value = testo;
    casella.readOnly = true; // niente tastiera sullo schermo
    casella.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.appendChild(casella);
    casella.select();
    const riuscita = document.execCommand('copy');
    casella.remove();
    prima?.focus({ preventScroll: true });
    if (!riuscita) throw e;
  }
}

export function isScan(x: unknown): x is Scan {
  const s = x as Scan;
  return !!s && typeof s === 'object' && typeof s.schema === 'number' && !!s.agent && Array.isArray(s.adapters) && Array.isArray(s.errors);
}

// ---- Trasferimento dati: scrive solo quando parte un lavoro, la copia sull'unità scelta e il ritorno nelle cartelle dell'utente.

export const trasferimentoInfo = () => chiedi<InfoTrasferimento>('api/trasferimento');
export const trasferimentoUnita = () => chiedi<UnitaECopie>('api/trasferimento/unita');
export const alberoCopia = () => chiedi<Albero>('api/trasferimento/copia/albero');
export const figliCopia = (percorso: string) => chiedi<Elenco>(`api/trasferimento/copia/albero?percorso=${encodeURIComponent(percorso)}`);
/** Conta file e spazio di al massimo 50 cartelle; interrotta la richiesta, l'agente smette di contare. */
export const misureCopia = (percorsi: string[], signal?: AbortSignal) => chiedi<{ misure: Conteggio[] }>('api/trasferimento/copia/misure', 'POST', { percorsi }, signal);
/** Nome ripulito e percorso che avrebbe una copia nuova. */
export const nomeCopia = (unita: string, nome: string) => chiedi<{ nome: string; percorso: string }>('api/trasferimento/copia/nome', 'POST', { unita, nome });
export const leggiImpostazioni = () => chiedi<Impostazioni>('api/trasferimento/impostazioni');
/** Manda solo le voci cambiate: le altre restano quelle salvate. */
export const salvaImpostazioni = (i: Partial<Impostazioni>) => chiedi<Impostazioni>('api/trasferimento/impostazioni', 'PUT', i);
export const avviaCopia = (r: RichiestaCopia) => chiedi<{ started: boolean }>('api/trasferimento/copia', 'POST', r);
/** Copia solo i file rimasti fuori dall'ultima copia. */
export const riprovaCopia = () => chiedi<{ started: boolean }>('api/trasferimento/copia/riprova', 'POST', {});
/** Risponde agli avvisi che il lavoro ha mostrato prima di copiare. */
export const confermaLavoro = (continua: boolean) => chiedi<object>('api/trasferimento/lavoro/conferma', 'POST', { continua });
export const fermaLavoro = () => chiedi<{ stopping: boolean }>('api/trasferimento/lavoro', 'DELETE');
/** Apre in Windows la cartella o un rapporto di una copia, o quelli dell'ultimo ritorno, che non hanno bisogno del percorso. */
export const apriInWindows = (cosa: 'copia' | 'rapporto' | 'rapporto-mega' | 'dati' | 'rapporto-ritorno', percorso?: string) => chiedi<void>('api/trasferimento/apri', 'POST', { cosa, percorso });
/** Windows chiede il permesso: la risposta arriva dopo la scelta dell'utente, poi questa finestra si chiude. */
export async function riavviaAmministratore(): Promise<void> {
  const { riavvio } = await chiedi<{ riavvio: boolean }>('api/trasferimento/amministratore', 'POST', {});
  if (riavvio === false) throw new Error('Windows non ha concesso i permessi di amministratore (richiesta annullata).');
}
export const ritornoInfo = () => chiedi<InfoRitorno>('api/trasferimento/ritorno');
export const leggiCopia = (copia: string) => chiedi<LetturaCopia>('api/trasferimento/ritorno/leggi', 'POST', { copia });
/** Dove andrebbe ogni file: non scrive niente. */
export const anteprimaRitorno = (r: RichiestaRitorno, signal?: AbortSignal) => chiedi<PianoRitorno>('api/trasferimento/ritorno/anteprima', 'POST', r, signal);
export const avviaRitorno = (r: RichiestaRitorno) => chiedi<{ started: boolean }>('api/trasferimento/ritorno', 'POST', r);
/** Apre un altro Polaris con l'utente di Windows; poi questa finestra si chiude. */
export const riapriConUtente = () => chiedi<{ riapri: boolean }>('api/trasferimento/riapri', 'POST', {});
export const megaInfo = () => chiedi<InfoMega>('api/trasferimento/mega');
/** Entra in un account MEGA. Un rifiuto è una risposta, non un errore: dice anche se serve il codice e quanto aspettare. */
export async function accediMega(a: AccessoMega, signal: AbortSignal): Promise<RispostaMega> {
  const r = await fetch('api/trasferimento/mega/accesso', { method: 'POST', cache: 'no-store', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a) });
  const corpo = (await r.json().catch(() => ({}))) as RispostaMega;
  return r.ok || corpo.error ? corpo : { error: `HTTP ${r.status}` };
}
export const esciMega = () => chiedi<object>('api/trasferimento/mega/esci', 'POST', {});
/** Manda su MEGA una copia: quello che c'è già non parte. */
export const caricaMega = (copia: string) => chiedi<{ started: boolean }>('api/trasferimento/mega', 'POST', { copia });
