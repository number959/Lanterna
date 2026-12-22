import {
  Activity,
  ArrowLeftRight,
  BookOpen,
  Building2,
  ClipboardList,
  FileJson,
  FileText,
  Globe,
  Info,
  LayoutDashboard,
  ListChecks,
  Monitor,
  Moon,
  Network,
  OctagonX,
  Printer,
  RefreshCw,
  Router,
  Sun,
  SunMoon,
  Upload,
  Volume2,
  VolumeX,
  Wifi,
  type LucideIcon,
} from 'lucide-react';
import { AnimatePresence, LazyMotion, MotionConfig, domMax, m, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { analyze, ENGINE_VERSION, primaryAdapter, renderText, surveyForExport } from '../engine';
import type { AnswerValue, CertData, CpuBench, DiskBench, Finding, RamTest, InfraData, PcData, Scan, Severity, SpaceReport, SpeedTest, SurveySample, WifiSurvey } from '../engine';
import { clinicScan } from '../demo/clinic';
import { demoScan } from '../demo/sample';
import { agentInfo, download, isScan, lastScan, runScan } from './api';
import type { AgentInfo, Progress } from './api';
import { Apertura, faseIniziale, statoApertura } from './apertura/apertura';
import type { FaseApertura } from './apertura/apertura';
import { BrandLogo, BrandSymbol } from './brand';
import { DocumentPreview } from './document';
import { GuideLinkContext, Segmented, ToastProvider, useToast } from './components';
import { readError } from './errors';
import { setFxPref, useFx } from './fx';
import { useLocalState } from './hooks';
import { InfraView } from './infra';
import { InventarioBarra, InventarioView, useInventario, useIstantanea } from './inventario';
import { DialogoSalva, DialogoScelta } from './inventario-dialoghi';
import { PcView } from './pc';
import { useMonitor } from './monitor';
import { installAudioUnlock, play, useSound } from './sound';
import { ease, page, spring } from './motion';
import { ScanOrbit } from './scan';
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
import { useTheme } from './theme';
import type { ThemePref } from './theme';
import { TrasferimentoView } from './trasferimento/pagina';
import { GuideView } from './guides';
import { InternetView, LanView, MonitorView, Overview, PlanView, RouterView, WifiView } from './views';
import type { AssessmentState, GatewayMacChange, View, ViewProps } from './views';

type Source = 'agent' | 'demo' | 'file';
type DemoKind = 'home' | 'clinic';
const DEMOS: Record<DemoKind, Scan> = { home: demoScan, clinic: clinicScan };

// I giudizi del computer stanno nella sezione Computer anche quando sono di
// sicurezza (antivirus, aggiornamenti): il pallino segue la stessa regola.
const isPc = (f: Finding) => f.id.startsWith('pc.');
const NAV: { id: View; label: string; short: string; icon: LucideIcon; match?: (f: Finding) => boolean }[] = [
  { id: 'overview', label: 'Panoramica', short: 'Sintesi', icon: LayoutDashboard },
  { id: 'pc', label: 'Computer', short: 'PC', icon: Monitor, match: isPc },
  { id: 'wifi', label: 'Wi-Fi', short: 'Wi-Fi', icon: Wifi, match: (f) => f.category === 'wifi' },
  { id: 'lan', label: 'Rete locale', short: 'LAN', icon: Network, match: (f) => f.category === 'lan' },
  { id: 'internet', label: 'Internet e DNS', short: 'Internet', icon: Globe, match: (f) => f.category === 'internet' || f.category === 'dns' },
  { id: 'router', label: 'Router e sicurezza', short: 'Router', icon: Router, match: (f) => (f.category === 'router' || f.category === 'security') && !isPc(f) },
  { id: 'infra', label: 'Infrastruttura', short: 'Infra', icon: Building2, match: (f) => f.category === 'infra' },
  { id: 'plan', label: "Piano d'azione", short: 'Piano', icon: ListChecks },
  { id: 'monitor', label: 'Monitor', short: 'Monitor', icon: Activity },
  { id: 'guide', label: 'Guida', short: 'Guida', icon: BookOpen },
  { id: 'inventario', label: 'Inventario tecnico', short: 'Inventario', icon: ClipboardList },
  { id: 'trasferimento', label: 'Trasferimento dati', short: 'Trasferimento', icon: ArrowLeftRight },
];
/** Tasto della sezione: 1-9, poi 0 per la decima; dall'undicesima nessuno. */
const keyOf = (i: number) => (i < 9 ? String(i + 1) : i === 9 ? '0' : undefined);

const RANK: Record<Severity, number> = { unknown: 0, ok: 1, info: 2, warn: 3, crit: 4 };

const THEME_NEXT: Record<ThemePref, ThemePref> = { auto: 'dark', dark: 'light', light: 'auto' };
const THEME_LABEL: Record<ThemePref, string> = { auto: 'automatico', dark: 'scuro', light: 'chiaro' };
const THEME_ICON: Record<ThemePref, LucideIcon> = { auto: SunMoon, dark: Moon, light: Sun };

/** Le scorciatoie da tastiera non devono scattare mentre si scrive. */
const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');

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
  if (agent && prev.wifi?.survey && next.wifi && !next.wifi.survey && prev.agent.host === next.agent.host && prev.gateway?.ip === next.gateway?.ip && prev.wifi.connected?.ssid === next.wifi.connected?.ssid)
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

/** Avviso che si apre e si chiude in altezza invece di spostare il contenuto a scatti. */
function Collapse({ children }: { children: ReactNode }) {
  return (
    <m.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1, transition: { height: spring.smooth, opacity: { duration: 0.3, delay: 0.05 } } }}
      exit={{ height: 0, opacity: 0, transition: { height: { duration: 0.28, ease: ease.inOut }, opacity: { duration: 0.15 } } }}
      style={{ overflow: 'hidden' }}
    >
      <div style={{ paddingBottom: 16 }}>{children}</div>
    </m.div>
  );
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
  // L'apertura copre l'app all'avvio, analisi compresa: il contenuto si monta quando sta per lasciarle il posto.
  const [apertura, setApertura] = useState<FaseApertura>(() => faseIniziale(diretta));
  const [conApertura] = useState(apertura !== 'finita');
  const coperta = apertura !== 'finita';
  const copertaRef = useRef(coperta);
  copertaRef.current = coperta;
  const sipario = apertura === 'film' || apertura === 'largo';
  const [view, setView] = useState<View>(diretta ? 'trasferimento' : 'overview');
  const [focus, setFocus] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [docOpen, setDocOpen] = useState(false);
  const [demoKind, setDemoKind] = useLocalState<DemoKind>('polaris.demo', 'home');
  const [theme, setTheme] = useTheme();
  const [soundOn, setSoundOn] = useSound();
  const fx = useFx();
  const fileRef = useRef<HTMLInputElement>(null);
  const viewRef = useRef(view);
  const focusRef = useRef<string | undefined>(undefined);
  const { scrollY } = useScroll();
  const barOpacity = useTransform(scrollY, [0, 48], [0, 1]);
  const inv = useInventario(!!agent);
  const invSnap = useIstantanea(inv);
  const [salvaAperto, setSalvaAperto] = useState(false);

  // La schermata "collegamento all'agente" compare solo se la risposta tarda:
  // senza agente (demo) l'interfaccia parte subito senza lampi.
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 350);
    return () => clearTimeout(t);
  }, []);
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
      // Chi prepara o segue una copia resta dov'è.
      if (viewRef.current !== 'trasferimento') {
        viewRef.current = 'overview';
        focusRef.current = undefined;
        setView('overview');
        setFocus(undefined);
      }
      // Sotto l'apertura l'avviso non si vedrebbe e il suo segnale stonerebbe con la musica: la fine la dice il film.
      if (!copertaRef.current) toast('Analisi completata', 'ok', 'complete');
      // Con una struttura scelta a fine analisi l'agente legge i dati del PC: lo stato lo segue.
      void inv.ricarica();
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
      const info = await agentInfo();
      setAgent(info);
      if (!info) {
        show(DEMOS[demoKind] ?? demoScan, 'demo');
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

  // Autovalutazione: le risposte restano sul PC, separate per contesto (demo o rete aziendale).
  const assessKey = scan ? `polaris.assessment.${source === 'demo' ? `demo-${scan.agent.host ?? ''}` : scan.agent.domain || scan.agent.host || 'pc'}` : 'polaris.assessment.none';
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
  // Il monitor misura la rete attuale: reale se l'agente è collegato, anche mentre si guarda un rapporto importato.
  const monitor = useMonitor(!!agent);
  const gwMacChange = useMemo(() => (scan && source === 'agent' ? gatewayMacMemory(scan) : undefined), [scan, source]);

  const go = useCallback(
    (v: View, f?: string) => {
      // Stessa sezione: si torna solo in cima. Sezione diversa: lo scorrimento
      // avviene a pagina uscita (onExitComplete), così non si vede saltare.
      if (v === viewRef.current && !f) window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      else if (v !== viewRef.current) play('tap');
      viewRef.current = v;
      focusRef.current = f;
      setView(v);
      setFocus(f);
    },
    [reduce],
  );

  const openGuide = useCallback((id: string) => go('guide', `g:${id}`), [go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Un tasto già gestito (per esempio 0 per adattare la mappa) non cambia sezione.
      if (e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      // Con un dialogo o il documento stampabile aperto la sezione dietro non cambia.
      if (document.documentElement.classList.contains('pdoc-open')) return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        go(NAV[e.key === '0' ? 9 : Number(e.key) - 1].id);
      } else if (e.key === '/') {
        e.preventDefault();
        go('guide');
        focusSearch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  const current = NAV.find((n) => n.id === view)!;
  useEffect(() => {
    document.title = `${current.label} · STARNET Polaris`;
  }, [current]);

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
      toast(`Rapporto importato${data.agent.host ? ` · ${data.agent.host}` : ''}`);
    } catch (e) {
      toast(`Importazione non riuscita: ${e instanceof Error ? e.message : e}`, 'error');
    }
  };

  const stamp = scan ? scan.agent.startedAt.replace(/[:T]/g, '-').slice(0, 16) : '';
  const closeDoc = useCallback(() => setDocOpen(false), []);
  const save = (name: string, content: string, type: string) => {
    download(name, content, type);
    toast(`Download avviato · ${name}`);
  };
  const onTheme = (e: MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setTheme(THEME_NEXT[theme], { x: r.left + r.width / 2, y: r.top + r.height / 2 });
  };
  const navDot = (match?: (f: Finding) => boolean) => {
    if (!match || !analysis) return undefined;
    let worst: Severity = 'ok';
    for (const f of analysis.findings) if (match(f) && RANK[f.severity] > RANK[worst]) worst = f.severity;
    return worst === 'crit' || worst === 'warn' ? worst : undefined;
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
  const props: ViewProps | null =
    effective && analysis
      ? { scan: effective, analysis, go, focus, live, source, setInfra, mergeInfra, addBench, addSpace, addCerts, addCrashes, addProcs, addWin11List, addSurvey, setSurvey, addSpeed, patchPc, assessment, monitor, gwMacChange, rescan: busy ? undefined : scanNow }
      : null;
  const pickDemo = (k: DemoKind) => {
    setDemoKind(k);
    show(DEMOS[k], 'demo');
    setError(null);
  };
  const ThemeIcon = THEME_ICON[theme];

  return (
    <GuideLinkContext.Provider value={openGuide}>
      {!coperta && <a className="skip-link" href="#main">Vai al contenuto</a>}
      <div className="backdrop" aria-hidden="true">
        <div className="glow g1" />
        <div className="glow g2" />
        <div className="glow g3" />
        <div className="hexgrid" />
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <span key={i} className={`spark s${i}`} />
        ))}
      </div>

      <div className="app" {...(coperta ? { inert: '' } : {})}>
        <aside className="sidebar">
          {/* Logo completo nella versione del tema (bianco sui fondi scuri, a colori sui chiari) e nome del prodotto. */}
          <div className="brand">
            <BrandLogo key={coperta ? 'coperto' : 'visto'} width={112} intro={conApertura ? 'scritta' : true} title="STARNET" />
            <span className="brand-product">Polaris</span>
          </div>
          <nav className="nav" aria-label="Sezioni">
            {NAV.map((n, i) => {
              const dot = navDot(n.match);
              const on = view === n.id;
              const I = n.icon;
              return (
                <button
                  key={n.id}
                  className={`nav-item${n.id === 'guide' ? ' nav-guide' : ''}`}
                  aria-current={on ? 'page' : undefined}
                  onClick={() => go(n.id)}
                  title={keyOf(i) ? `${n.label} (tasto ${keyOf(i)})` : n.label}
                >
                  {on && <m.span layoutId="nav-pill" className="nav-pill" transition={spring.snappy} />}
                  {/* L'icona della sezione scelta si ridisegna (la chiave la rimonta). */}
                  <span key={on ? 'on' : 'off'} className={on ? 'ico ico-draw' : 'ico'} aria-hidden="true">
                    <I size={18} strokeWidth={on ? 2.2 : 1.9} />
                  </span>
                  <span className="nav-label">{n.label}</span>
                  <span className="nav-short" aria-hidden="true">{n.short}</span>
                  {dot && <span className={`dot ${dot}`} role="img" aria-label={dot === 'crit' ? 'problemi critici' : 'avvisi'} />}
                  {n.id === 'monitor' && monitor.running && !on && <span className="dot live" role="img" aria-label="monitor attivo" />}
                </button>
              );
            })}
          </nav>
          <div className="sidebar-foot">
            <span>{agent ? `Agente ${agent.platform} v${agent.version}` : 'Nessun agente collegato'}</span>
            <span>Motore v{ENGINE_VERSION}</span>
            <button className="link-btn how-to" onClick={() => openGuide('primi-passi')}>
              <BookOpen size={14} aria-hidden /> Come si usa
            </button>
            <span className="keys">
              <kbd>1</kbd>–<kbd>0</kbd> sezioni · <kbd>/</kbd> cerca
            </span>
            <button
              className="fx-toggle"
              role="switch"
              aria-checked={fx.lite}
              onClick={() => setFxPref(fx.lite ? 'full' : 'lite')}
              title="Toglie sfocature, trasparenze e bagliori animati: utile su macchine virtuali, in desktop remoto o su PC senza accelerazione grafica"
            >
              <span className="track" aria-hidden="true">
                <m.span className="thumb" layout transition={spring.snappy} />
              </span>
              Grafica leggera{fx.auto ? ' (automatica)' : ''}
            </button>
          </div>
        </aside>

        <main id="main" className="main" tabIndex={-1}>
          <header className="topbar">
            <m.div className="topbar-bg" style={{ opacity: barOpacity }} aria-hidden="true" />
            {/* Su mobile la barra laterale diventa la barra in basso: il simbolo resta qui. */}
            <span className="mobile-mark" aria-hidden="true">
              <BrandSymbol size={30} />
            </span>
            <AnimatePresence mode="wait" initial={false}>
              <m.h1
                key={view}
                className="page-title"
                initial={{ opacity: 0, y: 10, ...(fx.lite ? {} : { filter: 'blur(4px)' }) }}
                animate={{ opacity: 1, y: 0, ...(fx.lite ? {} : { filter: 'blur(0px)' }), transition: { duration: 0.32, ease: ease.out } }}
                exit={{ opacity: 0, y: -8, ...(fx.lite ? {} : { filter: 'blur(4px)' }), transition: { duration: 0.14, ease: ease.inOut } }}
              >
                {current.label}
              </m.h1>
            </AnimatePresence>
            {scan && (
              <span className={`source ${source}`}>
                {source === 'file' ? <FileJson size={13} aria-hidden /> : <span className="live" aria-hidden />}
                {source === 'demo' ? 'DEMO · dati dimostrativi' : source === 'file' ? `File importato · ${scan.agent.host ?? ''}` : `${scan.agent.host ?? 'questo PC'}`}
                {' · '}
                {new Date(scan.agent.startedAt).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}
              </span>
            )}
            <span className="spacer" />
            <div className="actions">
              {agent && (
                <button className="btn primary" onClick={scanNow} disabled={busy} aria-label={busy ? 'Analisi in corso' : 'Nuova analisi'}>
                  <RefreshCw size={16} className={busy ? 'spin' : undefined} aria-hidden />
                  <span className="btn-label">{busy ? 'Analisi…' : 'Nuova analisi'}</span>
                </button>
              )}
              {scan && analysis && (
                <>
                  <button
                    className="btn"
                    onClick={() => {
                      play('open');
                      setDocOpen(true);
                    }}
                    title="Documento sullo stato del PC da stampare, salvare in PDF o consegnare"
                    aria-label="Documento stampabile"
                    aria-haspopup="dialog"
                  >
                    <Printer size={16} aria-hidden /> <span className="btn-label">Documento</span>
                  </button>
                  <button
                    className="btn"
                    onClick={() => save(`polaris-${stamp}.json`, JSON.stringify(surveyForExport(effective ?? scan), null, 2), 'application/json')}
                    title="Salva i dati grezzi: potrai riaprirli o confrontarli"
                    aria-label="Esporta JSON"
                  >
                    <FileJson size={16} aria-hidden /> <span className="btn-label">JSON</span>
                  </button>
                  <button
                    className="btn"
                    onClick={() => save(`polaris-${stamp}.txt`, renderText(effective ?? scan, analysis, { verbose: true }), 'text/plain;charset=utf-8')}
                    title="Rapporto leggibile da allegare a una segnalazione"
                    aria-label="Esporta rapporto di testo"
                  >
                    <FileText size={16} aria-hidden /> <span className="btn-label">Rapporto</span>
                  </button>
                </>
              )}
              {/* Su mobile la Guida esce dalla barra in basso e diventa un'icona qui. */}
              <button className="btn icon mobile-only" onClick={() => go('guide')} aria-label="Guida" aria-current={view === 'guide' ? 'page' : undefined}>
                <BookOpen size={17} aria-hidden />
              </button>
              <button className="btn" onClick={() => fileRef.current?.click()} title="Apri un rapporto JSON salvato (anche da Android o ESP32)" aria-label="Importa rapporto JSON">
                <Upload size={16} aria-hidden /> <span className="btn-label">Importa</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onImport(f);
                  e.target.value = '';
                }}
              />
              <button
                className="btn icon"
                onClick={() => setSoundOn(!soundOn)}
                aria-pressed={soundOn}
                aria-label="Suoni"
                title={soundOn ? 'Suoni attivi: clic per spegnerli' : 'Suoni spenti: clic per accenderli'}
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  <m.span
                    key={soundOn ? 'on' : 'off'}
                    style={{ display: 'flex' }}
                    initial={{ scale: 0.4, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.4, opacity: 0 }}
                    transition={spring.snappy}
                  >
                    {soundOn ? <Volume2 size={17} aria-hidden /> : <VolumeX size={17} aria-hidden />}
                  </m.span>
                </AnimatePresence>
              </button>
              <button className="btn icon" onClick={onTheme} aria-label={`Tema ${THEME_LABEL[theme]}: passa a ${THEME_LABEL[THEME_NEXT[theme]]}`} title={`Tema: ${THEME_LABEL[theme]}`}>
                <AnimatePresence mode="popLayout" initial={false}>
                  <m.span
                    key={theme}
                    style={{ display: 'flex' }}
                    initial={{ rotate: -90, scale: 0.4, opacity: 0 }}
                    animate={{ rotate: 0, scale: 1, opacity: 1 }}
                    exit={{ rotate: 90, scale: 0.4, opacity: 0 }}
                    transition={spring.snappy}
                  >
                    <ThemeIcon size={17} aria-hidden />
                  </m.span>
                </AnimatePresence>
              </button>
            </div>
          </header>

          <AnimatePresence initial={false}>
            {error && (
              <Collapse key="error">
                <div className="notice alert" role="alert">
                  <OctagonX size={18} aria-hidden />
                  <span>{error}</span>
                </div>
              </Collapse>
            )}
            {source === 'demo' && agent === null && view !== 'monitor' && view !== 'trasferimento' && (
              <Collapse key="demo">
                <div className="notice">
                  <Info size={18} aria-hidden />
                  <span>
                    Stai guardando una <b>rete dimostrativa</b>. Per analizzare la tua rete avvia <span className="mono">Polaris.exe</span> su
                    Windows, oppure importa un rapporto JSON.
                  </span>
                  <span className="demo-pick">
                    <Segmented<DemoKind>
                      label="Rete dimostrativa"
                      value={demoKind}
                      onChange={pickDemo}
                      options={[
                        { id: 'home', label: 'Casa' },
                        { id: 'clinic', label: 'Clinica' },
                      ]}
                    />
                  </span>
                </div>
              </Collapse>
            )}
          </AnimatePresence>

          <AnimatePresence
            mode="wait"
            onExitComplete={() => {
              if (!focusRef.current) window.scrollTo({ top: 0 });
            }}
          >
            {sipario ? null : view === 'trasferimento' && agent !== undefined ? (
              // Prima dell'analisi in corso: una copia si prepara e si segue anche mentre Polaris analizza.
              <m.div key="trasferimento" variants={page} initial="hidden" animate="show" exit="exit">
                <TrasferimentoView agente={!!agent} />
              </m.div>
            ) : scanning ? (
              <m.div
                key="scan"
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1, transition: { duration: 0.5, ease: ease.out } }}
                exit={{ opacity: 0, scale: 1.03, transition: { duration: 0.25, ease: ease.inOut } }}
              >
                <ScanOrbit progress={busy ? progress : null} connecting={!busy} />
              </m.div>
            ) : view === 'inventario' ? (
              // L'inventario non usa l'analisi: si apre anche se non ce n'è una (per esempio non riuscita).
              <m.div key="inventario" variants={page} initial="hidden" animate="show" exit="exit">
                <InventarioView inv={inv} agente={!!agent} />
              </m.div>
            ) : props ? (
              <m.div key={`${view}|${source}|${props.scan.agent.startedAt}`} variants={page} initial="hidden" animate="show" exit="exit">
                {view === 'overview' && <Overview {...props} />}
                {view === 'pc' && <PcView {...props} />}
                {view === 'wifi' && <WifiView {...props} />}
                {view === 'lan' && <LanView {...props} />}
                {view === 'internet' && <InternetView {...props} />}
                {view === 'router' && <RouterView {...props} />}
                {view === 'infra' && <InfraView {...props} />}
                {view === 'plan' && <PlanView {...props} />}
                {view === 'monitor' && <MonitorView {...props} />}
                {view === 'guide' && <GuideView {...props} />}
              </m.div>
            ) : null}
          </AnimatePresence>
          {agent && <InventarioBarra inv={inv} inCorso={scanning} onSalva={() => setSalvaAperto(true)} />}
        </main>
      </div>
      {daScegliere && apertura !== 'film' && <DialogoScelta inv={inv} conNessuno onChiudi={soloDiagnosi} />}
      {salvaAperto && !coperta && !scanning && !daScegliere && <DialogoSalva inv={inv} onChiudi={() => setSalvaAperto(false)} />}
      <AnimatePresence>
        {docOpen && (effective ?? scan) && analysis && (
          <DocumentPreview key="doc" scan={effective ?? scan!} analysis={analysis} version={agent?.version} onClose={closeDoc} onSave={save} />
        )}
      </AnimatePresence>
      {coperta && <Apertura stato={statoApertura({ agente: agent === undefined ? undefined : !!agent, rapporto: !!scan, inCorso: busy, errore: !!error })} passi={progress?.steps ?? []} onFase={setApertura} />}
    </GuideLinkContext.Provider>
  );
}
