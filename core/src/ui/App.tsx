import { AnimatePresence, LazyMotion, MotionConfig, domMax, useReducedMotion } from 'motion/react';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { analyze, ENGINE_VERSION, primaryAdapter, renderText, surveyForExport } from '../engine';
import { qui as chiMisura } from '../engine/dispositivo';
import type { MomentoVivo } from '../engine/diretta';
import type { AnswerValue, CertData, CpuBench, DiskBench, RamTest, InfraData, PcData, Scan, SpaceReport, SpeedTest, SurveySample, WifiSurvey } from '../engine';
import { guideById, GUIDES, PERCORSI } from '../guides';
import { clinicScan } from '../demo/clinic';
import { demoScan } from '../demo/sample';
import { agentInfo, download, isScan, lastScan, licenze, openTool, runScan } from './api';
import type { AgentInfo, Progress } from './api';
import { Apertura, faseIniziale, statoApertura } from './apertura/apertura';
import type { FaseApertura } from './apertura/apertura';
import { BrandLogo } from './brand';
import type { Cielo } from './cielo/cielo';
import { AvvisiTelefono, Licenze, RifaiSenzaNome } from './avvisi';
import { NOMI, type PaginaId } from './cielo/figure';
import { Fogli, fogliDi, Indice, via, type PaginaFogli } from './cielo/fogli';
import { STELLE, type PaginaAnalisi } from './cielo/frasi';
import { haLuce, luceLenta } from './cielo/luce';
import { Leva, Menu, Tendina } from './cielo/menu';
import { Prima, stonata, type Comando } from './cielo/pagina';
import { bello, conta, frasetta, inBreve, punto, puntaDi, quadro, quadroAttesa, quadroVuoto, senzaScheda, stellaDi, type Quadro } from './cielo/stelle';
import { quadroVivo, TONO } from './cielo/stelle-vive';
import { Tempo } from './cielo/tempo';
import { gruppoDelPiano, quadroGuida, quadroInventario, quadroMonitor, quadroPiano, quadroTrasferimento } from './cielo/stelle-altre';
import { ValoriVivi } from './cielo/valori-vivi';
import { cambiata, useDiretta } from './diretta';
import { DocumentPreview } from './document';
import { GuideLinkContext, ToastProvider, useToast } from './components';
import { readError } from './errors';
import { setFxPref, useFx } from './fx';
import { Domande, Tappe } from './guides';
import { reteDi, useLocalState } from './hooks';
import { InventarioBarra, InventarioView, nonSalvati, righeCambiate, useExcel, useInventario, useIstantanea, useScansione } from './inventario';
import { DialogoSalva, DialogoScelta } from './inventario-dialoghi';
import { dataOra, monitorCsv, riepiloga, SERIE, useMonitor } from './monitor';
import { installAudioUnlock, play, useSound } from './sound';
import { sameSpaceTarget } from './space';
import { sameCertTarget } from './certs';
import type { CertTargetRef } from './certs';
import { sameCrashTarget } from './crashes';
import type { CrashTargetRef } from './crashes';
import type { CrashData, ProcessesData, Win11CPUCheck } from '../engine';
import { sameWin11Target } from './win11';
import type { Win11TargetRef } from './win11';
import { mergeSample, surveyRefusal } from './wifimap';
import type { SurveyTargetRef } from './wifimap';
import { sameSpeedTarget } from './speedtest';
import type { SpeedTargetRef } from './speedtest';
import type { SpaceTarget } from './space';
import { allora, momentiDi, useMisure, useStorico } from './storico';
import { avvisi, chiudiSopra, guasto, pagineDi, seguiSalvataggi, TELEFONO, useIndietro, useTelefono } from './telefono';
import { apply, effective as temaVero, useTheme } from './theme';
import type { ThemePref } from './theme';
import { LOCATION_MARK } from '../tools';
import { NomiNonSalvati } from './trasferimento/comuni';
import { PaginaTrasferimento, SCHEDE } from './trasferimento/pagina';
import { useIstantaneaTrasferimento, useTrasferimento, type Scheda } from './trasferimento/stato';
import { Fatto, PassiAzione, useFatti } from './views';
import type { AssessmentState, GatewayMacChange, View, ViewProps } from './views';

type Source = 'agent' | 'demo' | 'file';
type DemoKind = 'home' | 'clinic';
const DEMOS: Record<DemoKind, Scan> = { home: demoScan, clinic: clinicScan };

const ANALISI: (PaginaAnalisi | 'overview')[] = ['overview', ...(Object.keys(STELLE) as PaginaAnalisi[])];
const TEMI: [ThemePref, string][] = [['auto', 'Automatico'], ['dark', 'Scuro'], ['light', 'Chiaro']];
/** «12 ottobre, 14:20»; l'anno solo se non è questo. */
const quando = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })}, ${d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
};

/** Le scorciatoie da tastiera non devono scattare mentre si scrive. */
const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || (t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'checkbox') || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');

/** Mette il cursore nella ricerca della guida appena la pagina è montata. */
function focusSearch() {
  const t0 = performance.now();
  const attempt = () => {
    const el = document.querySelector<HTMLInputElement>('[data-search]');
    if (el) el.focus();
    else if (performance.now() - t0 < 1500) requestAnimationFrame(attempt);
  };
  requestAnimationFrame(attempt);
}

/**
 * Confronta il MAC del router con quello dell'ultima analisi reale fatta su
 * questo PC per la stessa rete. Il ricordo si aggiorna solo con un'analisi più
 * recente, così riaprire la stessa analisi mostra di nuovo l'eventuale cambio.
 */
function gatewayMacMemory(scan: Scan): GatewayMacChange | undefined {
  const gw = scan.gateway;
  if (!gw?.mac) return undefined;
  const net = scan.wifi?.connected?.ssid ?? primaryAdapter(scan)?.name ?? '';
  const key = `polaris.gwmac.${gw.ip}.${net}`;
  const at = scan.agent.startedAt;
  try {
    const rec = JSON.parse(localStorage.getItem(key) ?? 'null') as { mac: string; at: string; prevMac?: string; prevAt?: string } | null;
    const changed = (r: typeof rec) => (r?.prevMac && r.prevAt && r.prevMac !== r.mac ? { prev: r.prevMac, prevAt: r.prevAt, now: r.mac } : undefined);
    if (rec && rec.at === at) return changed(rec);
    if (rec && rec.at > at) return undefined; // analisi più vecchia riaperta: niente confronto
    const next = { mac: gw.mac, at, ...(rec ? { prevMac: rec.mac, prevAt: rec.at } : {}) };
    localStorage.setItem(key, JSON.stringify(next));
    return changed(next);
  } catch {
    return undefined;
  }
}

const macKey = (s: Scan) => s.gateway?.mac?.toLowerCase().replace(/[^0-9a-f]/g, '') || undefined;

/**
 * Stessa rete: stesso PC, stesso gateway, stessa rete Wi-Fi e, se entrambi i
 * rapporti lo conoscono, stesso MAC del gateway. Il solo indirizzo non basta:
 * 192.168.1.1 è il gateway di moltissime reti diverse.
 */
function sameNetwork(a: Scan, b: Scan): boolean {
  const ma = macKey(a);
  const mb = macKey(b);
  // Il telefono non può leggere il MAC: senza il nome della rete non si sa se è la stessa, e gli apparecchi di un cliente finirebbero in un altro.
  if (chiMisura(b) === 'telefono' && !b.wifi?.connected?.ssid) return false;
  return a.agent.host === b.agent.host && a.gateway?.ip === b.gateway?.ip && a.wifi?.connected?.ssid === b.wifi?.connected?.ssid && (!ma || !mb || ma === mb);
}

/**
 * Che cosa del rapporto mostrato (`prev`, arrivato da `from`) passa alla
 * nuova analisi `s`. I dati della rete (inventario, certificati, mappa del
 * Wi-Fi, test di Internet) passano solo da un rapporto dell'agente: mai da
 * un rapporto importato, che è di un altro momento e spesso di un altro PC.
 */
export function carryOver(prev: Scan | null, from: Source, s: Scan): Scan {
  if (!prev) return s;
  let next = s;
  const agent = from === 'agent';
  const net = agent && sameNetwork(prev, s);
  // Inventario e verifiche della stessa rete restano validi: si conservano (con la loro data).
  if (net && !s.infra && prev.infra && prev.agent.platform === s.agent.platform) next = { ...next, infra: { ...prev.infra, assessment: undefined } };
  // Anche i test del processore e del disco dello stesso PC, finché non se ne
  // esegue uno nuovo (solo dall'agente: un rapporto importato è di allora).
  if (agent && prev.pc?.bench && s.pc && !s.pc.bench && prev.agent.host === s.agent.host) next = { ...next, pc: { ...next.pc, bench: prev.pc.bench } };
  // E le analisi dello spazio, che possono durare minuti.
  if (agent && prev.pc?.space?.length && next.pc && !next.pc.space && prev.agent.host === next.agent.host) next = { ...next, pc: { ...next.pc, space: prev.pc.space } };
  // E la mappa del Wi-Fi per stanza, dello stesso PC e della stessa rete (come la mappa salvata sul PC).
  if (agent && (net || chiMisura(s) === 'PC') && prev.wifi?.survey && next.wifi && !next.wifi.survey && prev.agent.host === next.agent.host && prev.gateway?.ip === next.gateway?.ip && prev.wifi.connected?.ssid === next.wifi.connected?.ssid)
    next = { ...next, wifi: { ...next.wifi, survey: prev.wifi.survey } };
  // E il test di velocità di Internet, se PC e rete sono gli stessi.
  if (net && prev.internet?.speed && next.internet && !next.internet.speed) next = { ...next, internet: { ...next.internet, speed: prev.internet.speed } };
  // E il confronto del processore con l'elenco ufficiale di Windows 11, letto
  // su richiesta: vale finché PC e processore sono gli stessi. I processi no:
  // la nuova analisi ha i suoi, e una lettura dal vivo vale solo per la sua.
  const list = prev.pc?.win11List;
  if (agent && list && next.pc && !next.pc.win11List && prev.agent.host === next.agent.host && (!list.cpu || !next.pc.cpu?.name || list.cpu === next.pc.cpu.name))
    next = { ...next, pc: { ...next.pc, win11List: list } };
  return next;
}

export default function App() {
  // LazyMotion "strict" impedisce di usare per sbaglio i componenti motion.*
  // completi; MotionConfig applica "riduci movimento" del sistema a tutte le
  // animazioni di trasformazione e layout.
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <ToastProvider>
          <Shell />
        </ToastProvider>
      </MotionConfig>
    </LazyMotion>
  );
}

function Shell() {
  const toast = useToast();
  const reduce = useReducedMotion();
  const [agent, setAgent] = useState<AgentInfo | null | undefined>(undefined);
  const [scan, setScan] = useState<Scan | null>(null);
  const [source, setSource] = useState<Source>('demo');
  // Riaperto come amministratore, Polaris va dritto al trasferimento e non analizza da solo (windows/cmd/lanterna, paginaIniziale).
  const [diretta] = useState(() => new URLSearchParams(location.search).get('pagina') === 'trasferimento');
  const daAnalizzare = useRef(diretta);
  // L'apertura copre l'app all'avvio, analisi compresa: il cielo si ferma e riparte quando la sua stella è arrivata.
  const [apertura, setApertura] = useState<FaseApertura>(() => faseIniziale(diretta));
  const coperta = apertura !== 'finita';
  const copertaRef = useRef(coperta);
  copertaRef.current = coperta;
  const sipario = apertura === 'film' || apertura === 'largo';
  // Le schede stanno sotto la prima schermata: si montano a film finito e a pezzetti, così la stella che arriva non si inceppa.
  const schede = !useDeferredValue(coperta);
  const [vista, setView] = useState<View>(diretta ? 'trasferimento' : 'overview');
  // Aperto il rapporto di un altro, la pagina di chi ha misurato cambia: «Computer» o «Telefono».
  const pagine = pagineDi(scan), view: View = pagine.indexOf(vista) >= 0 ? vista : vista === 'pc' ? 'telefono' : vista === 'telefono' ? 'pc' : 'overview';
  const [focus, setFocus] = useState<string | undefined>();
  // La stella aperta, la punta da cui si è entrati nella pagina, la scheda a cui saltare e il menu delle finestre strette.
  const [aperta, setAperta] = useState(-1);
  const [punta, setPunta] = useState<number | undefined>();
  const [salto, setSalto] = useState({ foglio: '', n: 0 });
  const [conMenu, setConMenu] = useState(false);
  const cielo = useRef<Cielo | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [docOpen, setDocOpen] = useState(false);
  const [chiede, setChiede] = useState(false), [testoLicenze, setTestoLicenze] = useState('');
  const [demoKind, setDemoKind] = useLocalState<DemoKind>('polaris.demo', 'home');
  const [theme, setTheme] = useTheme();
  const [soundOn, setSoundOn] = useSound();
  const [tecnico, setTecnico] = useLocalState('polaris.tecnico', true), [giaLetti] = useLocalState<string[]>('polaris.guide.read', []), [ultima] = useLocalState<string | undefined>('polaris.guide.last', undefined);
  const [rossa, setRossa] = useState(false);
  const fx = useFx();
  const fermo = !!reduce || fx.lite || luceLenta();
  const fileRef = useRef<HTMLInputElement>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const quadriRef = useRef({} as Record<PaginaId, Quadro>);
  // Inventario tecnico e trasferimento sul telefono non ci sono: non si interrogano nemmeno.
  const inv = useInventario(!!agent && !TELEFONO);
  const invSnap = useIstantanea(inv);
  const sospesi = nonSalvati(invSnap);
  const trasf = useTrasferimento(agent === undefined || TELEFONO ? undefined : !!agent);
  const { info: infoTrasf, errore: erroreTrasf } = useIstantaneaTrasferimento(trasf);
  const [salvaAperto, setSalvaAperto] = useState(false);
  const telefono = useTelefono();

  // La schermata "collegamento all'agente" compare solo se la risposta tarda:
  // senza agente (demo) l'interfaccia parte subito senza lampi.
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 350);
    return () => clearTimeout(t);
  }, []);
  // Chiudere o ricaricare la scheda del browser butta i nomi non salvati: lo chiede il browser. Per la finestra lo chiede Polaris.
  useEffect(() => {
    if (!sospesi) return;
    const chiedi = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true; // i browser più vecchi guardano solo questo
    };
    addEventListener('beforeunload', chiedi);
    return () => removeEventListener('beforeunload', chiedi);
  }, [sospesi]);
  // In un browser i suoni partono solo dopo il primo gesto nella pagina; nella finestra di Polaris da subito.
  useEffect(() => installAudioUnlock(), []);

  // Un rapporto nuovo (analisi, file importato, demo) prende il posto di quello
  // mostrato. L'origine si annota subito, non al rendering come `source`: la
  // nuova analisi sa così da dove viene il rapporto che sostituisce, anche se
  // è stato importato un istante prima e non è ancora sullo schermo.
  const originRef = useRef<Source>('demo');
  const show = useCallback((next: Scan | ((prev: Scan | null) => Scan), from: Source) => {
    originRef.current = from;
    setScan(next);
    setSource(from);
  }, []);

  const scanNow = useCallback(async () => {
    setBusy(true);
    setError(null);
    setProgress(null);
    try {
      const s = await runScan(setProgress);
      const from = originRef.current;
      show((prev) => carryOver(prev, from, s), 'agent');
      // Sotto l'apertura l'avviso non si vedrebbe e il suo segnale stonerebbe con la musica: la fine la dice il film.
      if (!copertaRef.current) toast('Analisi completata', 'ok', 'complete');
      // Con una struttura scelta a fine analisi l'agente legge i dati del PC: lo stato lo segue.
      if (!TELEFONO) void inv.ricarica();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast(`Analisi non riuscita: ${msg}`, 'error');
    } finally {
      setBusy(false);
    }
  }, [toast, show, inv]);

  useEffect(() => {
    (async () => {
      let motivo = '';
      const info = await agentInfo((m) => (motivo = m));
      setAgent(info);
      if (!info) {
        // Nell'app l'agente c'è sempre: se tace è un guasto, e una rete di prova sembrerebbe quella del cliente.
        if (TELEFONO) setError(`Non riesco a misurare (${motivo || 'risposta vuota'}). Se continua, chiudi e riapri l'app.`);
        else show(DEMOS[demoKind] ?? demoScan, 'demo');
        return;
      }
      try {
        const s = await lastScan();
        if (s) show(s, 'agent');
        else if (!diretta) await scanNow();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
    // Solo all'avvio: la scelta della demo si cambia poi con il selettore.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanNow]);

  useEffect(() => {
    if (diretta) history.replaceState(null, '', location.pathname);
  }, [diretta]);
  // Aperto sul trasferimento, Polaris fa l'analisi alla prima sezione che ne ha bisogno.
  useEffect(() => {
    if (!daAnalizzare.current || !agent || view === 'trasferimento' || view === 'inventario') return;
    daAnalizzare.current = false;
    if (!scan && !busy) void scanNow();
  }, [agent, view, scan, busy, scanNow]);

  // Autovalutazione: le risposte restano sul PC, separate per contesto (demo, dominio aziendale o rete).
  const assessKey = scan ? `polaris.assessment.${source === 'demo' ? `demo-${scan.agent.host ?? ''}` : scan.agent.domain || reteDi(scan)}` : 'polaris.assessment.none';
  const [answers, setAnswers] = useLocalState<Record<string, AnswerValue>>(assessKey, {});
  const fileAssessment = source === 'file' ? scan?.infra?.assessment : undefined;
  const assessment = useMemo<AssessmentState>(
    () => ({
      answers: fileAssessment?.answers ?? answers,
      readOnly: !!fileAssessment,
      set: (id, v) => {
        const next = { ...answers };
        if (v) next[id] = v;
        else delete next[id];
        setAnswers(next);
      },
      reset: () => setAnswers({}),
    }),
    [answers, setAnswers, fileAssessment],
  );
  // Il rapporto (analisi, JSON, testo) contiene anche l'autovalutazione, se compilata.
  const effective = useMemo<Scan | null>(() => {
    if (!scan || fileAssessment) return scan;
    const has = Object.keys(answers).length > 0;
    if (!has && !scan.infra?.assessment) return scan;
    const infra: InfraData = { ...scan.infra };
    if (has) infra.assessment = { answers, updatedAt: new Date().toISOString() };
    else delete infra.assessment;
    return { ...scan, infra };
  }, [scan, answers, fileAssessment]);
  const setInfra = useCallback(
    (patch: Partial<InfraData> | ((infra: InfraData) => Partial<InfraData>)) =>
      setScan((s) => (s ? { ...s, infra: { ...s.infra, ...(typeof patch === 'function' ? patch(s.infra ?? {}) : patch) } } : s)),
    [],
  );
  // Rapporto e origine mostrati, letti da riferimenti perché chi aggiunge un
  // risultato può essere rimasto da una scheda già smontata.
  const scanRef = useRef(scan);
  scanRef.current = scan;
  const sourceRef = useRef(source);
  sourceRef.current = source;

  // Il risultato più recente per il processore, per ogni unità e per la RAM.
  // Un test può durare minuti (la RAM fino a mezz'ora): se intanto si guarda
  // un altro rapporto (importato, altra demo) il risultato non vi si unisce.
  const addBench = useCallback(
    (r: { cpu?: CpuBench; disk?: DiskBench; ram?: RamTest }, target: SpaceTarget) => {
      if (!sameSpaceTarget(target, scanRef.current, sourceRef.current)) {
        toast('Test finito, ma il rapporto mostrato è un altro: il risultato non è stato aggiunto', 'warn');
        return false;
      }
      setScan((s) => {
        if (!s || s.agent.host !== target.host) return s;
        const b = s.pc?.bench ?? {};
        const disk = r.disk ? [r.disk, ...(b.disk ?? []).filter((x) => x.drive.toUpperCase() !== r.disk!.drive.toUpperCase())] : b.disk;
        return { ...s, pc: { ...s.pc, bench: { ...b, ...(r.cpu ? { cpu: r.cpu } : {}), ...(disk ? { disk } : {}), ...(r.ram ? { ram: r.ram } : {}) } } };
      });
      return true;
    },
    [toast],
  );

  // L'analisi dello spazio più recente per ogni unità, prima quella appena fatta.
  // Come per i test, si unisce solo al rapporto su cui è partita.
  const addSpace = useCallback(
    (r: SpaceReport, target: SpaceTarget) => {
      if (!sameSpaceTarget(target, scanRef.current, sourceRef.current)) {
        toast(`Analisi di ${r.drive} ${r.partial ? 'interrotta' : 'completata'}, ma il rapporto mostrato è un altro`, 'warn');
        return false;
      }
      setScan((s) =>
        s && s.agent.host === target.host ? { ...s, pc: { ...s.pc, space: [r, ...(s.pc?.space ?? []).filter((x) => x.drive.toUpperCase() !== r.drive.toUpperCase())] } } : s,
      );
      return true;
    },
    [toast],
  );

  // Il controllo dei certificati riguarda una rete: come per lo spazio, si
  // unisce solo se il rapporto mostrato è ancora quello della stessa rete.
  const addCerts = useCallback(
    (r: CertData, target: CertTargetRef, quiet = false) => {
      if (!sameCertTarget(target, scanRef.current, sourceRef.current)) {
        if (!quiet) toast('Controllo dei certificati finito, ma il rapporto mostrato è un altro: il risultato non è stato aggiunto', 'warn');
        return false;
      }
      setScan((s) => (s && s.agent.host === target.host && s.gateway?.ip === target.gateway ? { ...s, infra: { ...s.infra, certs: r } } : s));
      return true;
    },
    [toast],
  );

  // Scoperta delle reti e inventari di altre reti: il risultato può arrivare
  // dopo un minuto e si unisce solo al rapporto della rete su cui è partito.
  const mergeInfra = useCallback(
    (patch: (infra: InfraData) => Partial<InfraData>, target: CertTargetRef, what: string) => {
      if (!sameCertTarget(target, scanRef.current, sourceRef.current)) {
        toast(`${what} finito, ma il rapporto mostrato è un altro: il risultato non è stato aggiunto`, 'warn');
        return false;
      }
      setScan((s) => (s && s.agent.host === target.host && s.gateway?.ip === target.gateway ? { ...s, infra: { ...s.infra, ...patch(s.infra ?? {}) } } : s));
      return true;
    },
    [toast],
  );

  // Una nuova lettura delle schermate blu riguarda questo PC: si unisce solo
  // al rapporto dell'agente dello stesso PC e della stessa analisi.
  const addCrashes = useCallback(
    (r: CrashData, target: CrashTargetRef) => {
      if (!sameCrashTarget(target, scanRef.current, sourceRef.current)) {
        toast('Lettura delle schermate blu finita, ma il rapporto mostrato è un altro: il risultato non è stato aggiunto', 'warn');
        return false;
      }
      setScan((s) => (s && s.pc && s.agent.host === target.host && s.agent.startedAt === target.startedAt ? { ...s, pc: { ...s.pc, crashes: r } } : s));
      return true;
    },
    [toast],
  );

  // Una nuova lettura dei processi, come quella delle schermate blu, si unisce
  // solo al rapporto dell'agente dello stesso PC e della stessa analisi.
  const addProcs = useCallback(
    (r: ProcessesData, target: CrashTargetRef) => {
      if (!sameCrashTarget(target, scanRef.current, sourceRef.current)) {
        toast('Lettura dei processi finita, ma il rapporto mostrato è un altro: il risultato non è stato aggiunto', 'warn');
        return false;
      }
      setScan((s) => (s && s.pc && s.agent.host === target.host && s.agent.startedAt === target.startedAt ? { ...s, pc: { ...s.pc, procs: r } } : s));
      return true;
    },
    [toast],
  );

  // Il confronto con l'elenco dei processori di Windows 11 riguarda questo PC:
  // si unisce al rapporto dello stesso PC e della stessa analisi (simulato
  // nella demo), mai a un rapporto importato.
  const addWin11List = useCallback(
    (r: Win11CPUCheck, target: Win11TargetRef) => {
      if (!sameWin11Target(target, scanRef.current, sourceRef.current)) {
        toast('Confronto con l\'elenco dei processori finito, ma il rapporto mostrato è un altro: il risultato non è stato aggiunto', 'warn');
        return false;
      }
      setScan((s) => (s && s.pc && s.agent.host === target.host && s.agent.startedAt === target.startedAt ? { ...s, pc: { ...s.pc, win11List: r } } : s));
      return true;
    },
    [toast],
  );

  // La misura del Wi-Fi riguarda una rete: come per i certificati, si unisce
  // solo se il rapporto mostrato è ancora quello della stessa rete (PC,
  // gateway e nome della rete Wi-Fi) e se la misura è stata fatta su quella.
  const addSurvey = useCallback(
    (r: SurveySample, target: SurveyTargetRef, quiet = false) => {
      const why = surveyRefusal(target, scanRef.current, sourceRef.current, r);
      if (why) {
        if (!quiet) toast(why, 'warn');
        return false;
      }
      setScan((s) =>
        s?.wifi && s.agent.host === target.host && s.gateway?.ip === target.gateway && s.wifi.connected?.ssid === target.ssid
          ? { ...s, wifi: { ...s.wifi, survey: mergeSample(s.wifi.survey, r) } }
          : s,
      );
      return true;
    },
    [toast],
  );

  // Il test di velocità riguarda PC e rete: come i certificati, si unisce solo
  // se il rapporto mostrato è ancora quello su cui è partito.
  const addSpeed = useCallback(
    (r: SpeedTest, target: SpeedTargetRef, quiet = false) => {
      if (!sameSpeedTarget(target, scanRef.current, sourceRef.current)) {
        if (!quiet) toast('Test di velocità finito, ma il rapporto mostrato è un altro: il risultato non è stato aggiunto', 'warn');
        return false;
      }
      setScan((s) =>
        s && s.agent.host === target.host && s.gateway?.ip === target.gateway ? { ...s, internet: { ...(s.internet ?? { targets: [] }), speed: r } } : s,
      );
      return true;
    },
    [toast],
  );
  const setSurvey = useCallback((survey?: WifiSurvey) => setScan((s) => (s?.wifi ? { ...s, wifi: { ...s.wifi, survey } } : s)), []);

  const patchPc = useCallback((p: Partial<PcData>) => setScan((s) => (s ? { ...s, pc: { ...s.pc, ...p } } : s)), []);

  const analysis = useMemo(() => (effective ? analyze(effective) : null), [effective]);
  const live = source === 'agent' && !!agent;
  // Il piano si fa a quattro azioni per volta. Finite le quattro, si vede guarire l'ultima stella e poi arrivano le altre.
  const [fatti, segna] = useFatti(scan), daFare = analysis ? gruppoDelPiano(analysis.plan, fatti) : 0;
  const [gruppo, setGruppo] = useState(daFare);
  useEffect(() => {
    if (gruppo === daFare) return;
    const qui = view === 'plan';
    const t = setTimeout(() => {
      if (qui) setAperta(-1);
      setGruppo(daFare);
    }, qui && !fermo ? 1900 : 0);
    return () => clearTimeout(t);
  }, [gruppo, daFare, view, fermo]);
  // Il monitor misura la rete attuale: reale se l'agente è collegato, anche mentre si guarda un rapporto importato.
  const monitor = useMonitor(!!agent), { startedAt: monitorDa, start: avviaMonitor, samples: misure } = monitor;
  // Alla prima apertura della pagina parte da solo, poi prosegue anche nelle altre.
  useEffect(() => {
    if (view === 'monitor' && monitorDa === undefined) avviaMonitor();
  }, [view, monitorDa, avviaMonitor]);
  // «Ascolta le risposte»: a ogni giro quattro note, dal router al sito. Più pronta la risposta, più acuta la nota; se si perde, un tonfo.
  const [ascolta, setAscolta] = useState(false), [momento, setMomento] = useState<number | null>(null);
  useEffect(() => {
    const s = misure[misure.length - 1];
    if (!ascolta || !s) return;
    const note = SERIE.filter((k) => s[k] !== undefined).map((k, i) => setTimeout(() => play('risposta', { ms: s[k] ?? undefined }), i * 240));
    return () => note.forEach(clearTimeout);
  }, [ascolta, misure]);
  const gwMacChange = useMemo(() => (scan && source === 'agent' ? gatewayMacMemory(scan) : undefined), [scan, source]);

  /**
   * Va a una pagina. `f`: un'azione del piano, un punto della guida (g:, t:, m:, a:), una stella e una scheda (s:stella/scheda),
   * o la via scritta nei testi (v:Computer > Disco > …). `da`: la stella della Panoramica che si è toccata.
   */
  const go = useCallback((v: View, f?: string, da?: number) => {
    if (f?.startsWith('v:')) {
      const q = via(f.slice(2));
      if (!q) return;
      [v, f] = q;
    }
    const sue = pagineDi(scanRef.current);
    if (sue.indexOf(v) < 0) return toast(TELEFONO ? 'Questa parte c’è solo in Polaris per Windows' : v === 'pc' ? 'Questo rapporto viene da un telefono: la pagina Computer non c’è' : 'Questo rapporto viene da un PC: la pagina Telefono non c’è', 'warn');
    let i = -1, foglio = '';
    if (f?.startsWith('s:')) {
      const [s, g = ''] = f.slice(2).split('/');
      i = v in STELLE ? STELLE[v as PaginaAnalisi].findIndex((x) => x.id === s) : -1;
      foglio = g;
      f = undefined;
    } else if (v === 'plan' && f) {
      // Un'azione che è una delle quattro stelle si apre lì; le altre sono nell'elenco.
      i = quadriRef.current.plan.stelle.findIndex((x) => x.id === f);
      if (i >= 0) f = undefined;
    }
    const prima = viewRef.current, sotto = v === 'guide' && prima === v && f !== undefined;
    if (v !== prima) {
      const p = da ?? (v === 'overview' ? puntaDi(prima, scanRef.current) : -1);
      if (da !== undefined) play('stella', { i: da, male: stonata(quadriRef.current.overview.stelle[da]?.tono) });
      else if (v === 'overview') play('casa');
      else play('gira', { verso: sue.indexOf(v) > sue.indexOf(prima) ? 1 : -1 });
      setPunta(p < 0 ? undefined : p);
      // Entrando in una stella della Panoramica si resta nel giorno che si guarda; ogni altra strada porta ad adesso.
      if (da === undefined) setMomento(null);
    }
    viewRef.current = v;
    setConMenu(false);
    setView(v);
    setFocus(f || undefined);
    // Nella Guida gli articoli si aprono sotto il cielo: la strada aperta resta aperta, e tornando indietro la ritrovi.
    setAperta((a) => (sotto ? a : i));
    setSalto((s) => ({ foglio, n: s.n + 1 }));
  }, [toast]);
  // Dopo il cambio: alla scheda chiesta, al punto della guida, o in cima. Alle azioni ci porta il piano.
  useEffect(() => {
    if (!salto.n) return;
    const behavior = reduce ? 'auto' : 'smooth', scelto = view === 'guide' && focus ? document.querySelector('#articolo, #fogli .focused') ?? document.getElementById('fogli') : null, el = salto.foglio ? document.getElementById(`foglio-${salto.foglio}`) : (scelto as HTMLElement | null);
    if (el) {
      el.scrollIntoView({ behavior, block: 'start' });
      // Con le frecce sulle schede il fuoco resta sulla scheda.
      if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
    } else if (!focus) {
      window.scrollTo({ top: 0, behavior });
      if (document.activeElement === document.body) allaPagina();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salto]);

  const openGuide = useCallback((id: string) => go('guide', `g:${id}`), [go]);
  // Il fuoco non si perde quando sparisce il pulsante che si è premuto: né scegliendo dal menu a scomparsa, né finita l'apertura.
  const allaPagina = () => document.getElementById('main')?.focus({ preventScroll: true });
  const dalMenu = (p: View) => (go(p), conMenu && allaPagina());
  useEffect(() => {
    if (!coperta && document.activeElement === document.body) allaPagina();
  }, [coperta]);
  const cerca = () => (go('guide'), focusSearch());
  /** Tocca una stella: nella Panoramica porta alla sua pagina, altrove la apre o la chiude. */
  const apri = (i: number) => {
    const q = visti[view].stelle[i];
    if (view === 'overview') return void (q?.va && go(q.va, undefined, i));
    if (q?.vuota) return;
    if (i >= 0 && i !== aperta) play('stella', { i, male: stonata(q.tono) });
    else if (aperta >= 0) play('chiudi');
    if (view === 'trasferimento' && i >= 0) trasf?.mostra(schedaDi(i));
    setAperta(i === aperta ? -1 : i);
  };
  const apriGiudizio = (id: string) => {
    const el = document.getElementById(`giudizio-${id}`), b = el?.querySelector('button'), f = analysis?.findings.find((x) => x.id === id);
    if (!el && f) {
      const [pagina, stella] = stellaDi(f);
      return go(pagina, `s:${stella}`);
    }
    if (b?.getAttribute('aria-expanded') === 'false') b.click();
    b?.focus({ preventScroll: true });
    // Aprendosi, il giudizio rimette la pagina dov'era (motion misura l'altezza «auto»): si scorre un fotogramma dopo.
    requestAnimationFrame(() => requestAnimationFrame(() => el?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })));
  };

  const tasti = useRef((_: KeyboardEvent) => {});
  tasti.current = (e) => {
    // Un tasto già gestito (per esempio 0 per adattare la mappa) non cambia sezione.
    if (e.defaultPrevented) return;
    if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    // Con un dialogo o il documento stampabile aperto la sezione dietro non cambia; l'apertura ha i suoi tasti.
    if (copertaRef.current || document.documentElement.classList.contains('pdoc-open') || document.querySelector('.modal-portal')) return;
    if (e.key >= '0' && e.key <= '9') {
      e.preventDefault();
      const p = pagine[e.key === '0' ? 9 : Number(e.key) - 1];
      if (p) go(p);
    } else if (e.key === '/') {
      e.preventDefault();
      cerca();
    } else if (e.key === 'Escape') {
      unPassoIndietro.current();
    }
  };
  /** Il menu, la stella, la pagina: false se non c'è più niente da chiudere. */
  const unPassoIndietro = useRef((): boolean => false);
  unPassoIndietro.current = () => {
    if (conMenu) {
      setConMenu(false);
      document.querySelector<HTMLElement>('.barra')!.focus();
    } else if (aperta >= 0) {
      apri(-1);
      document.querySelectorAll<HTMLElement>('.capo')[aperta]?.focus({ preventScroll: true });
    } else if (viewRef.current !== 'overview') go('overview');
    else return false;
    return true;
  };
  // Un menu o una stella aperti dopo un articolo della Guida si chiudono prima di lui.
  useIndietro(() => unPassoIndietro.current(), conMenu || aperta >= 0);
  // Il tasto indietro del telefono: prima quello che sta sopra la pagina (mappa a tutto schermo, documento, dialoghi, apertura).
  useEffect(() => {
    if (!TELEFONO) return;
    window.polarisIndietro = () => chiudiSopra() || unPassoIndietro.current();
    return () => void delete window.polarisIndietro;
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => tasti.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    document.title = `${NOMI[view]} · STARNET Polaris`;
  }, [view]);

  const onImport = async (file: File) => {
    try {
      let data: unknown;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error('il file non contiene JSON valido');
      }
      if (!isScan(data)) throw new Error('il file non è un rapporto di STARNET Polaris');
      show(data, 'file');
      setError(null);
      go('overview');
      toast(`Rapporto importato${data.agent.host ? `: ${data.agent.host}` : ''}`);
    } catch (e) {
      toast(`Importazione non riuscita: ${e instanceof Error ? e.message : e}`, 'error');
    }
  };

  const stamp = scan ? scan.agent.startedAt.replace(/[:T]/g, '-').slice(0, 16) : '';
  const closeDoc = useCallback(() => setDocOpen(false), []);
  const save = (name: string, content: string, type: string) => {
    download(name, content, type);
    // Sul telefono si sceglie dove: com'è andata lo dice Android, sotto.
    if (!TELEFONO) toast(`Download avviato: ${name}`);
  };
  useEffect(
    () =>
      TELEFONO
        ? seguiSalvataggi((s) => {
            if (s.esito === 'salvato') toast('File salvato', 'ok', 'complete');
            else if (s.esito === 'annullato') toast('Salvataggio annullato: il file non è stato scritto', 'warn');
            else toast(`File non salvato: ${s.motivo}`, 'error');
          })
        : undefined,
    [toast],
  );
  const onTheme = (t: ThemePref) => (e: MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setTheme(t, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
  };
  const scanning = busy || (agent === undefined && slow);
  // Inventario tecnico: all'avvio si sceglie la struttura (l'analisi parte lo
  // stesso); a ogni analisi nuova il dialogo di salvataggio si apre una volta,
  // ma mai sopra l'analisi in corso.
  // Sul trasferimento i due dialoghi aspettano che si cambi sezione.
  const daScegliere = !!agent && view !== 'trasferimento' && !!invSnap.stato?.daScegliere;
  const daMostrare = agent ? inv.daMostrare() : '';
  useEffect(() => {
    if (!daMostrare || scanning || daScegliere || view === 'trasferimento') return;
    inv.segnaMostrato(daMostrare);
    setSalvaAperto(true);
  }, [daMostrare, scanning, daScegliere, view, inv]);
  const soloDiagnosi = (scelto: boolean) => {
    if (!scelto) inv.scegli({ nessuna: true }).catch((e) => toast(`Scelta non salvata: ${readError(e)}`, 'error'));
  };
  // Un permesso dato dopo l'analisi non cambia quello che l'analisi ha letto: si propone di rifarla.
  const mancava = useRef({ analisi: '', che: '' }), manca = avvisi(telefono).map((a) => a.id).join();
  if (scan && mancava.current.analisi !== scan.agent.startedAt) mancava.current = { analisi: scan.agent.startedAt, che: manca };
  const props: ViewProps | null =
    effective && analysis
      ? { scan: effective, analysis, go, focus, live, source, setInfra, mergeInfra, addBench, addSpace, addCerts, addCrashes, addProcs, addWin11List, addSurvey, setSurvey, addSpeed, patchPc, assessment, monitor, gwMacChange, rescan: busy ? undefined : scanNow }
      : null;
  // Guida e monitor non hanno bisogno di un'analisi: si aprono anche mentre gira la prima, o se non è riuscita.
  const senza = view === 'guide' || view === 'monitor' ? ({ scan: { errors: [] }, analysis: { findings: [], plan: [] }, go, focus, live, monitor } as unknown as ViewProps) : null;
  const pickDemo = (k: DemoKind) => {
    setDemoKind(k);
    show(DEMOS[k], 'demo');
    setError(null);
  };

  // Le quattro risposte di ogni pagina: durante l'analisi aspettano le loro sonde.
  const quadriAnalisi = useMemo(() => {
    const q = Object.fromEntries(pagineDi(scan).map((p) => [p, quadroVuoto()])) as Record<PaginaId, Quadro>;
    q.plan = quadroPiano(scanning ? null : analysis, fatti, gruppo, scanning);
    q.guide = quadroGuida(giaLetti);
    for (const p of ANALISI) q[p] = scanning ? quadroAttesa(p, busy ? progress?.steps ?? [] : null) : effective && analysis ? quadro(p, effective, analysis) : quadroVuoto(p, error);
    return q;
  }, [scan, scanning, busy, progress, effective, analysis, error, fatti, gruppo, giaLetti]);
  const stelleMonitor = useMemo(() => quadroMonitor({ live: monitor.live, running: monitor.running, samples: monitor.samples, riepilogo: monitor.riepilogo }), [monitor.live, monitor.running, monitor.samples, monitor.riepilogo]);
  const scansioneInv = useScansione(), [aggiorno, aggiornaFoglio] = useExcel(inv);
  const stelleInventario = useMemo(
    () => quadroInventario({ agente: agent !== null, stato: invSnap.stato, errore: invSnap.errore, rete: invSnap.rete, cambiate: righeCambiate(invSnap.stato?.pc ?? [], invSnap.modifiche).length, scansione: scansioneInv }),
    [agent, invSnap, scansioneInv],
  );
  const stelleTrasferimento = useMemo(() => quadroTrasferimento(infoTrasf, erroreTrasf), [infoTrasf, erroreTrasf]);
  // Con la sua pagina aperta il Wi-Fi si legge ogni secondo: finché la lettura è viva le quattro stelle seguono quella, se no restano quelle dell'analisi.
  const fonteWifi = senzaScheda(scan) ? null : live ? 'agente' : source === 'demo' && agent === null ? 'demo' : null;
  const wifi = useDiretta(fonteWifi, view === 'wifi' && !scanning && !coperta, scan), { momenti: vivi } = wifi, viva = wifi.viva && view === 'wifi';
  const vivo = useCallback((v: MomentoVivo[]) => quadroVivo(v, fonteWifi === 'demo'), [fonteWifi]);
  const quadri = useMemo(
    () => ({ ...quadriAnalisi, ...(viva && { wifi: vivo(vivi) }), monitor: stelleMonitor, inventario: stelleInventario, trasferimento: stelleTrasferimento }),
    [quadriAnalisi, viva, vivi, vivo, stelleMonitor, stelleInventario, stelleTrasferimento],
  );
  // La striscia del tempo: le analisi già fatte qui, le misure del monitor o le letture del Wi-Fi. Senza un momento scelto si guarda adesso.
  const storico = useStorico(source === 'agent' && agent ? effective : null, analysis), giaMisurate = useMisure(misure, stelleMonitor);
  const letti = useMemo(() => (viva ? vivi.map((m) => ({ quando: m.quando, toni: m.risposte.map((r) => TONO[r.tono]) })) : null), [viva, vivi]);
  const momenti = useMemo(() => (view === 'monitor' ? giaMisurate : letti ?? momentiDi(storico, view)), [view, giaMisurate, letti, storico]);
  const ultimo = momenti.length - 1, qui = momento === null ? -1 : momenti.findIndex((m) => m.quando === momento), scelto = qui < 0 ? ultimo : qui;
  useEffect(() => setMomento(null), [source, scan?.agent.startedAt, scanning]);
  const quadroDiAllora = useMemo(() => {
    if (momento === null || scelto === ultimo) return null;
    if (viva) return vivo(vivi.slice(0, scelto + 1));
    if (view !== 'monitor') return allora(storico.find((v) => Date.parse(v.quando) === momento)!.stelle[view], momento, quadri[view]);
    const v = misure.filter((s) => s.t <= momento);
    return quadroMonitor({ live: monitor.live, running: true, samples: v, riepilogo: riepiloga(v) });
    // Le misure passate non cambiano: non si rifà il conto a ogni secondo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [momento, scelto === ultimo, view, storico, view === 'monitor' ? null : quadri]);
  const visti = useMemo(() => (quadroDiAllora ? { ...quadri, [view]: quadroDiAllora } : quadri), [quadri, quadroDiAllora, view]);
  const sposta = (i: number) => {
    if (i === scelto) return;
    play('tacca');
    setMomento(i === ultimo ? null : momenti[i].quando);
  };
  quadriRef.current = visti;
  // La stella che cambia giudizio mentre si guarda adesso suona la sua nota, non più di una ogni tre secondi.
  const nota = useRef(0);
  useEffect(() => {
    const c = viva && scelto === ultimo && Date.now() - nota.current > 3000 && cambiata(vivi);
    if (!c) return;
    nota.current = Date.now();
    play('tocco', { i: c.i, male: stonata(c.tono) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vivi]);
  // La diretta ferma dice perché in alto, in poche parole: le quattro risposte devono restare in vista. Se non è la posizione che mancava già
  // all'analisi, resta scritto anche con una stella aperta; e se la posizione manca adesso, lì dentro c'è come accenderla.
  const ferma = view === 'wifi' && !viva ? wifi.perche : '', nuova = !!ferma && !(ferma.includes(LOCATION_MARK) && scan?.wifi?.error?.includes(LOCATION_MARK));
  // Dentro una stella viva ci sono i suoi valori, com'erano nel secondo che si guarda.
  const valori = viva
    ? { dentro: (i: number) => <ValoriVivi i={i} momenti={vivi.slice(0, scelto + 1)} tecnico={tecnico} agente={fonteWifi === 'agente'} /> }
    : nuova && ferma.includes(LOCATION_MARK) && { dentro: () => <p className="perche">{punto(bello(ferma))}</p> };

  // Nel piano ogni stella ha «Fatto» di fianco e i passi dentro.
  const azioneDi = (i: number) => analysis?.plan.find((p) => p.action.id === quadri.plan.stelle[i]?.id)?.action;
  const azioni = {
    lato: (i: number) => {
      const s = quadri.plan.stelle[i], su = fatti.includes(s.id);
      const fatto = () => {
        if (!su) play('guarita', { i });
        if (!su && analysis?.plan.every((p) => p.action.id === s.id || fatti.includes(p.action.id))) setTimeout(() => play('complete'), 1100);
        segna(s.id);
      };
      return <Fatto titolo={s.titolo} su={su} onSu={fatto} />;
    },
    dentro: (i: number) => {
      const azione = azioneDi(i);
      return azione && scan && <PassiAzione key={azione.id} azione={azione} scan={scan} live={live} go={go} />;
    },
  };

  // Nella Guida dentro ogni stella c'è la sua strada. Una stella che si apre svuota la ricerca, che sta al suo posto.
  const strade = { dentro: (i: number) => <Tappe strada={PERCORSI[i]} letti={giaLetti} apri={(id) => go('guide', `g:${id}@${PERCORSI[i].id}`)} />, sopra: <Domande key={String(aperta >= 0)} go={go} /> };

  // Nell'inventario le stelle portano alla loro parte della pagina.
  const scomparti = {
    dentro: (i: number) => {
      const [foglio, nome] = [[], ['pc-salvati', 'Vai alla tabella dei PC'], ['rete', 'Vai alla rete'], []][i];
      return foglio && invSnap.stato?.scelta && <button type="button" className="tasto" onClick={() => go('inventario', `s:/${foglio}`)}>{nome}</button>;
    },
  };

  // Nel trasferimento ogni stella apre la sua scheda.
  const apriScheda = (s: Scheda) => (trasf?.mostra(s), go('trasferimento', 's:/scheda'));
  const schedaDi = (i: number): Scheda => (i === 3 ? 'ritorno' : infoTrasf?.lavoro?.tipo ?? 'copia');
  const tappe = { dentro: (i: number) => infoTrasf && <button type="button" className="tasto" onClick={() => apriScheda(schedaDi(i))}>{SCHEDE[schedaDi(i)].nome}</button> };

  const documento: Comando = { id: 'documento', nome: TELEFONO ? 'Documento da salvare' : 'Documento da stampare', fai: () => (play('open'), setDocOpen(true)) };
  const rianalizza = () => (setChiede(false), play('raggio'), setAperta(-1), void scanNow());
  // Senza il nome della rete la nuova analisi non può tenere quello che si è cercato (carryOver): prima di toglierlo si chiede.
  const siPerde = TELEFONO && source === 'agent' && !!scan && (!scan.wifi?.connected?.ssid || !!manca) && !!(scan.infra || scan.wifi?.survey || scan.internet?.speed);
  const comandi = ((): Comando[] => {
    const rifai: Comando[] = agent ? [{ id: 'analisi', nome: busy ? 'Analisi in corso' : 'Rifai l’analisi', spento: busy, fai: () => (siPerde ? setChiede(true) : rianalizza()) }] : [];
    // Il monitor non ha bisogno di un'analisi.
    if (view === 'monitor') {
      const niente = !misure.length;
      return [
        monitor.running ? { id: 'pausa', nome: 'Pausa', fai: () => (play('tap'), monitor.pause()) } : { id: 'avvia', nome: 'Avvia', fai: () => (play('tap'), monitor.start()) },
        { id: 'azzera', nome: 'Azzera', spento: niente, fai: () => (play('tap'), monitor.reset()) },
        { id: 'csv', nome: 'Salva CSV', spento: niente, fai: () => save(`polaris-monitor-${dataOra(misure[0].t).slice(0, 16).replace(/[: ]/g, '-')}.csv`, monitorCsv(misure), 'text/csv;charset=utf-8') },
        // Chi vuole ascoltare vuole i suoni accesi.
        { id: 'ascolta', nome: 'Ascolta le risposte', su: ascolta, fai: () => (!ascolta && !soundOn && setSoundOn(true), play('scatto', { verso: ascolta ? -1 : 1 }), setAscolta(!ascolta)) },
      ];
    }
    if (view === 'trasferimento') return infoTrasf ? (Object.keys(SCHEDE) as Scheda[]).map((id) => ({ id, nome: SCHEDE[id].nome, fai: () => apriScheda(id) })) : [];
    if (view === 'inventario') {
      const s = invSnap.stato;
      if (!agent || !s) return [];
      if (!s.scelta) return [{ id: 'struttura', nome: s.strutture.length ? 'Scegli la struttura' : 'Crea la struttura', fai: () => go('inventario', 's:/struttura') }];
      return [
        { id: 'salva-pc', nome: 'Salva questo PC…', spento: !s.corrente.analisi || scanning, fai: () => (play('open'), setSalvaAperto(true)) },
        { id: 'excel', nome: 'Aggiorna Excel', spento: aggiorno || s.excel.stato === 'in corso', fai: () => (play('tap'), void aggiornaFoglio()) },
      ];
    }
    if (view === 'guide') {
      // L'ultima può essere scritta con la sua strada: «dns@casa».
      return ultima && guideById(ultima.split('@')[0]) ? [{ id: 'riprendi', nome: 'Riprendi l’ultimo articolo', fai: () => go('guide', `g:${ultima}`) }] : [];
    }
    if (scanning || !props || !analysis) return rifai;
    /** Un comando che porta alla scheda da cui si parte: lì ci sono le scelte e le conferme. */
    const scheda = (nome: string, stella: string, id: string): Comando[] => (fogliDi(props, view as PaginaFogli).some((f) => f.id === id) ? [{ id, nome, fai: () => go(view, `s:${stella}/${id}`) }] : []);
    const rapporto = effective ?? props.scan;
    const dalVivo: Comando[] = [
      { id: 'diretta', nome: 'In diretta', su: wifi.su, fai: () => (play('scatto', { verso: wifi.su ? -1 : 1 }), wifi.accendi(!wifi.su)) },
      ...(viva ? [{ id: 'reti', nome: wifi.cercando ? 'Cerco le reti…' : 'Cerca le reti', spento: wifi.cercando, fai: () => (play('tap'), void wifi.cerca().catch((e) => toast(readError(e), 'error'))) }] : []),
    ];
    // Sul telefono si apre l'app per questo: gli indirizzi, e la mappa.
    const cercare: Comando[] = [
      { id: 'cerca-ip', nome: 'Cerca gli apparecchi', subito: true, fai: () => go('lan', 's:apparecchi/inventario') },
      { id: 'mappa', nome: 'Diagramma di rete', subito: true, fai: () => go('lan', 's:/mappa') },
    ];
    switch (view) {
      case 'overview':
        return [...(TELEFONO ? cercare : []), ...rifai, {
          id: 'salva', nome: 'Salva il rapporto', scelte: [
            documento,
            { id: 'testo', nome: 'Rapporto di testo', fai: () => save(`polaris-${stamp}.txt`, renderText(rapporto, analysis, { verbose: true }), 'text/plain;charset=utf-8') },
            { id: 'json', nome: 'Dati, da riaprire qui (JSON)', fai: () => save(`polaris-${stamp}.json`, JSON.stringify(surveyForExport(rapporto), null, 2), 'application/json') },
          ],
        }];
      case 'pc':
        return [...rifai, ...scheda('Prova la velocità', 'disco', 'velocita-disco')];
      case 'wifi':
        return [...rifai, ...(fonteWifi ? dalVivo : []), ...(live && !viva && !TELEFONO && (wifi.perche || props.scan.wifi?.error)?.includes(LOCATION_MARK) ? [{ id: 'posizione', nome: 'Accendi la posizione…', fai: () => void openTool('location-privacy', 'app').catch((e) => toast(readError(e), 'error')) }] : props.scan.wifi?.connected ? scheda('Misura qui', 'segnale', 'stanze') : [])];
      case 'lan':
        return [...rifai, ...scheda('Cerca gli apparecchi', 'apparecchi', 'inventario')];
      case 'internet':
        return [...rifai, ...scheda('Test di velocità', 'linea', 'velocita')];
      case 'infra':
        return scheda('Interroga gli apparati', 'apparati', 'vlan');
      case 'plan':
        return [...rifai, TELEFONO ? documento : { ...documento, nome: 'Stampa il piano' }];
      default:
        return view === 'router' || view === 'telefono' ? rifai : [];
    }
  })();
  const dati =
    source === 'demo' && scan && agent === null ? (
      <div className="chi" role="group" aria-label="Rete dimostrativa">
        <span>Rete dimostrativa:</span>
        {(Object.keys(DEMOS) as DemoKind[]).map((k) => (
          <button key={k} type="button" aria-pressed={k === demoKind} onClick={() => pickDemo(k)}>
            {k === 'home' ? 'Casa' : 'Clinica'}
          </button>
        ))}
      </div>
    ) : agent && (view === 'monitor' || view === 'inventario' || view === 'trasferimento') ? (
      // Queste pagine raccontano il PC di adesso, non l'analisi.
      [infoTrasf?.pc, quadroDiAllora && `misura delle ${new Date(momento!).toLocaleTimeString('it-IT')}`].filter((x) => !!x).join(', ') || null
    ) : view === 'guide' ? (
      `${conta(GUIDES.filter((g) => giaLetti.includes(g.id)).length, 'articolo letto', 'articoli letti')} su ${GUIDES.length}`.replace(/^0 articoli letti su (\d+)/, '$1 articoli')
    ) : scan && !scanning ? (
      <>
        {`${source === 'file' ? 'Rapporto aperto da file: ' : ''}${scan.agent.host ?? `questo ${chiMisura(scan)}`}, ${
          !viva ? quando(quadroDiAllora ? new Date(momento!).toISOString() : scan.agent.startedAt) : quadroDiAllora ? `letture delle ${new Date(momento!).toLocaleTimeString('it-IT')}` : 'in diretta'
        }`}
        {ferma && <span className={nuova ? 'nuova' : undefined}>. Niente diretta: {punto(inBreve(ferma))}</span>}
        {viva && !manca && vivi[scelto]?.cercaNo && <span className="nuova">. Le reti attorno sono quelle di prima: {punto(vivi[scelto].cercaNo)}</span>}
      </>
    ) : null;

  return (
    <GuideLinkContext.Provider value={openGuide}>
      {!coperta && <a className="skip-link" href="#main">Vai al contenuto</a>}
      <svg className="sr-only" aria-hidden="true">
        <filter id="rossa" colorInterpolationFilters="sRGB">
          <feColorMatrix values=".58 .58 .31 0 0  .055 .055 .022 0 0  .011 .022 .011 0 0  0 0 0 1 0" />
        </filter>
      </svg>
      <div className={`app${conMenu ? ' col-menu' : ''}`} {...(coperta ? { inert: '' } : {})}>
        <Menu pagine={pagine} pagina={view} quadri={visti} vai={dalMenu} inCorso={[...(monitor.running ? ['monitor' as const] : []), ...(infoTrasf?.lavoro?.inCorso ? ['trasferimento' as const] : [])]} aperto={conMenu} onAperto={setConMenu}>
          <Leva su={soundOn} onSu={setSoundOn}>Suoni</Leva>
          <Leva
            su={rossa}
            title="Tutto in rosso: al buio gli occhi restano riposati"
            onSu={(si) => {
              play('scatto', { verso: si ? 1 : -1 });
              setRossa(si);
              document.documentElement.classList.toggle('di-notte', si);
              apply(temaVero(theme));
            }}
          >
            Luce rossa
          </Leva>
          <Tendina nome="Altro">
            <div className="chi" role="group" aria-label="Tema">
              <span>Tema:</span>
              {TEMI.map(([t, nome]) => (
                <button key={t} type="button" aria-pressed={t === theme} onClick={onTheme(t)}>
                  {nome}
                </button>
              ))}
            </div>
            <Leva su={fx.lite} onSu={(si) => setFxPref(si ? 'lite' : 'full')} title={TELEFONO ? 'Il cielo resta fermo: utile su un telefono lento, o per consumare meno batteria' : 'Il cielo resta fermo: utile su macchine virtuali, in desktop remoto o su PC senza accelerazione grafica'}>
              Grafica leggera{fx.auto ? ' (automatica)' : ''}
            </Leva>
            <button type="button" className="tasto" onClick={() => fileRef.current?.click()} title="Un rapporto JSON salvato da Polaris">Apri un rapporto</button>
            {!fermo && haLuce() && (
              <button type="button" className="tasto" onClick={() => (go('overview'), window.scrollTo({ top: 0 }), setApertura('film'))}>
                Rivedi l’apertura
              </button>
            )}
            <button type="button" className="tasto" onClick={() => openGuide(TELEFONO ? 'telefono-cosa-fa' : 'primi-passi')}>Come si usa</button>
            {TELEFONO && <button type="button" className="tasto" onClick={() => void licenze().then(setTestoLicenze, (e: Error) => toast(e.message, 'error'))}>Licenze</button>}
            <div className="versioni">
              <BrandLogo width={92} title="STARNET" />
              <p>{agent ? `Polaris ${agent.version}, agente ${agent.platform}` : 'Polaris, senza agente'}, motore {ENGINE_VERSION}</p>
              {TELEFONO ? (
                <p>
                  {telefono ? `App ${telefono.versione}, ${telefono.modello}, Android ${telefono.android} (API ${telefono.api})` : 'Stato del telefono non letto'}
                  {guasto() && `. Ultimo guasto: ${guasto()}`}
                </p>
              ) : (
                <p>
                  <kbd>1</kbd>–<kbd>0</kbd> pagine, <kbd>/</kbd> cerca, <kbd>Esc</kbd> indietro
                </p>
              )}
              <p>Musica e suoni da «Artemis» di Scott Buckley, CC BY 4.0, scottbuckley.com.au</p>
            </div>
          </Tendina>
        </Menu>
        <input
          ref={fileRef}
          type="file"
          accept={TELEFONO ? undefined : 'application/json,.json'} // Android spesso non riconosce i .json e li mostrerebbe spenti
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onImport(f);
            e.target.value = '';
          }}
        />

        <main id="main" className="main" tabIndex={-1}>
          <Prima
            pagina={view} punta={punta} quadri={visti} aperta={aperta} apri={apri} vai={go} comandi={comandi} dati={dati} errore={view === 'monitor' && monitor.perche ? frasetta(monitor.perche) : error} avviso={(view === 'overview' || view === 'wifi' || (TELEFONO && (view in STELLE || (view === 'monitor' && avvisi(telefono)[0]?.id === 'rete')))) && <AvvisiTelefono stato={telefono} rifai={!manca && mancava.current.che && live && !scanning ? () => (siPerde ? setChiede(true) : void scanNow()) : undefined} />} tecnico={tecnico} onTecnico={setTecnico}
            giro={scan ? `${source}${scan.agent.startedAt}${view === 'plan' ? gruppo : ''}` : ''} attesa={scanning} fermo={fermo || fx.prova} chiaro={temaVero(theme) === 'light'} spento={sipario} cielo={cielo} apriGiudizio={apriGiudizio}
            tempo={ultimo > 0 && <Tempo momenti={momenti} scelto={scelto} onScelto={sposta} aperta={aperta} />} {...(view === 'plan' ? azioni : view === 'guide' ? strade : view === 'inventario' ? scomparti : view === 'trasferimento' ? tappe : valori)}
          />
          {schede && (
            <div className="fogli" id="fogli" tabIndex={-1}>
              {source === 'demo' && scan && agent === null && view !== 'monitor' && view !== 'trasferimento' && (
                <p className="nota">
                  Stai guardando una <b>rete dimostrativa</b>. {TELEFONO ? (
                    'Per analizzare la tua chiudi e riapri l’app, oppure apri un rapporto da «Altro».'
                  ) : (
                    <>
                      Per analizzare la tua rete avvia <span className="mono">Polaris.exe</span> su Windows, oppure apri un rapporto da «Altro».
                    </>
                  )}
                </p>
              )}
              {view === 'trasferimento' ? (
                // Una copia si prepara e si segue anche mentre Polaris analizza.
                trasf && (
                  <NomiNonSalvati.Provider value={sospesi}>
                    <PaginaTrasferimento t={trasf} agente={!!agent} />
                  </NomiNonSalvati.Provider>
                )
              ) : scanning && view !== 'monitor' && view !== 'guide' ? null : view === 'inventario' ? (
                // L'inventario non usa l'analisi: si apre anche se non ce n'è una (per esempio non riuscita).
                <InventarioView inv={inv} agente={!!agent} />
              ) : (
                (props ?? senza) && (
                  <>
                    {props && aperta < 0 && <Indice p={props} pagina={view} />}
                    {/* Una nuova analisi rimonta le schede; nella guida e nel monitor farebbe solo perdere il segno. */}
                    <Fogli key={senza || !props ? view : `${view}|${view in STELLE ? aperta : ''}|${source}|${props.scan.agent.startedAt}`} p={(props ?? senza)!} pagina={view} stella={view in STELLE ? STELLE[view as PaginaAnalisi][aperta]?.id ?? null : undefined} />
                  </>
                )
              )}
            </div>
          )}
          {agent && !TELEFONO && view !== 'inventario' && <InventarioBarra inv={inv} inCorso={scanning} onSalva={() => setSalvaAperto(true)} />}
        </main>
      </div>
      {daScegliere && apertura !== 'film' && <DialogoScelta inv={inv} conNessuno onChiudi={soloDiagnosi} />}
      {chiede && <RifaiSenzaNome onSi={rianalizza} onNo={() => setChiede(false)} />}
      {testoLicenze && <Licenze testo={testoLicenze} onChiudi={() => setTestoLicenze('')} />}
      {salvaAperto && !coperta && !scanning && !daScegliere && <DialogoSalva inv={inv} onChiudi={() => setSalvaAperto(false)} />}
      <AnimatePresence>
        {docOpen && (effective ?? scan) && analysis && (
          <DocumentPreview key="doc" scan={effective ?? scan!} analysis={analysis} version={agent?.version} onClose={closeDoc} onSave={save} />
        )}
      </AnimatePresence>
      {coperta && <Apertura stato={statoApertura({ agente: agent === undefined ? undefined : !!agent, rapporto: !!scan, inCorso: busy, errore: !!error })} passi={progress?.steps ?? []} cielo={cielo} onFase={setApertura} />}
    </GuideLinkContext.Provider>
  );
}
