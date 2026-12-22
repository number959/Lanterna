import { AppWindow, BookOpenText, ExternalLink, FileSpreadsheet, ListChecks, Pause, Play, RotateCcw, TriangleAlert, Wifi } from 'lucide-react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { apCount, ownRadios, phyLabel, primaryAdapter, secFamily, stepOpens, windowsMajor } from '../engine';
import type { Analysis, AnswerValue, Band, Bss, CertData, CpuBench, DiskBench, InfraData, RamTest, PcData, Scan, Severity, SpaceReport, SpeedTest, SurveySample, WifiSurvey } from '../engine';
import { download, openTool } from './api';
import { ACTION_TOOLS, LOCATION_MARK } from '../tools';
import { ChannelLoad, HBars, LatencyChart, LiveChart, SpectrumChart } from './charts';
import { guidesForAction } from '../guides';
import { AnimatedNumber, FindingList, Segmented, SevBadge, SevIcon, Stat, TableWrap, fmtNum, useOpenGuide, useToast } from './components';
import { NetMap } from './netmap';
import { TrafficExplorer } from './traffic';
import { useLocalState } from './hooks';
import { monitorCsv, summarize } from './monitor';
import type { MonitorEvent, MonitorSession } from './monitor';
import type { SpaceTarget } from './space';
import type { CertTargetRef } from './certs';
import type { CrashTargetRef } from './crashes';
import type { CrashData, ProcessesData, Win11CPUCheck } from '../engine';
import type { Win11TargetRef } from './win11';
import type { SurveyTargetRef } from './wifimap';
import type { SpeedTargetRef } from './speedtest';
import { cascade, ease, rise, spring, stagger } from './motion';
import { PlanApps, PlanSteps, planWinNote, toolFor } from './plansteps';

export type View = 'overview' | 'pc' | 'wifi' | 'lan' | 'internet' | 'router' | 'infra' | 'plan' | 'monitor' | 'guide' | 'inventario' | 'trasferimento';

/** Risposte dell'autovalutazione: restano sul PC, l'App le unisce al rapporto. */
export interface AssessmentState {
  answers: Record<string, AnswerValue>;
  /** Rapporto importato: le risposte si consultano ma non si modificano. */
  readOnly: boolean;
  set: (id: string, v?: AnswerValue) => void;
  reset: () => void;
}

/** Il MAC del router è cambiato rispetto all'analisi precedente su questo PC. */
export interface GatewayMacChange {
  prev: string;
  prevAt: string;
  now: string;
}

export interface ViewProps {
  scan: Scan;
  analysis: Analysis;
  go: (v: View, focus?: string) => void;
  focus?: string;
  live: boolean;
  /** Da dove vengono i dati mostrati: agente, demo o rapporto importato. */
  source: 'agent' | 'demo' | 'file';
  /**
   * Unisce al rapporto i risultati di inventario, verifiche e scoperta delle
   * reti; con una funzione si parte dai dati più recenti (utile per i
   * risultati che arrivano dopo un minuto).
   */
  setInfra: (patch: Partial<InfraData> | ((infra: InfraData) => Partial<InfraData>)) => void;
  /**
   * Unisce alla parte Infrastruttura un risultato arrivato dopo un po'
   * (ascolto dello switch, letture, inventari), solo se il rapporto mostrato
   * è ancora quello della rete su cui è partito; altrimenti lo dice e
   * restituisce false.
   */
  mergeInfra: (patch: (infra: InfraData) => Partial<InfraData>, target: CertTargetRef, what: string) => boolean;
  /** Unisce al rapporto il risultato di un test di velocità. */
  /** Aggiunge un test al rapporto mostrato, se è ancora quello del PC su cui è partito (false altrimenti). */
  addBench: (r: { cpu?: CpuBench; disk?: DiskBench; ram?: RamTest }, target: SpaceTarget) => boolean;
  /**
   * Unisce al rapporto un'analisi dello spazio (una per unità, la più recente),
   * solo se il rapporto mostrato è ancora del PC su cui è partita; restituisce
   * false (e lo dice all'utente) se nel frattempo se ne guarda un altro.
   */
  addSpace: (r: SpaceReport, target: SpaceTarget) => boolean;
  /**
   * Unisce al rapporto un controllo dei certificati, solo se il rapporto
   * mostrato è ancora della rete su cui è partito; altrimenti restituisce false
   * e, se non è richiesto il silenzio, lo dice all'utente.
   */
  addCerts: (r: CertData, target: CertTargetRef, quiet?: boolean) => boolean;
  /**
   * Sostituisce le schermate blu del rapporto con una nuova lettura, solo se
   * il rapporto mostrato è ancora quello dell'agente su cui è partita;
   * altrimenti lo dice all'utente e restituisce false.
   */
  addCrashes: (r: CrashData, target: CrashTargetRef) => boolean;
  /**
   * Sostituisce i processi del rapporto con una nuova lettura, solo se il
   * rapporto mostrato è ancora quello dell'agente e dell'analisi su cui è
   * partita; altrimenti lo dice all'utente e restituisce false.
   */
  addProcs: (r: ProcessesData, target: CrashTargetRef) => boolean;
  /**
   * Unisce al rapporto il confronto del processore con l'elenco ufficiale dei
   * processori di Windows 11, solo se il rapporto mostrato è ancora quello
   * del PC e dell'analisi su cui è partito (nella demo, l'esito simulato);
   * altrimenti lo dice all'utente e restituisce false.
   */
  addWin11List: (r: Win11CPUCheck, target: Win11TargetRef) => boolean;
  /**
   * Unisce al rapporto una misura della mappa del Wi-Fi (nella sua stanza),
   * solo se il rapporto mostrato è ancora della rete su cui è partita;
   * altrimenti restituisce false e, se non è richiesto il silenzio, lo dice.
   */
  addSurvey: (r: SurveySample, target: SurveyTargetRef, quiet?: boolean) => boolean;
  /** Sostituisce la mappa del Wi-Fi del rapporto mostrato (stanze tolte, mappa ripresa dal PC). */
  setSurvey: (survey?: WifiSurvey) => void;
  /**
   * Unisce al rapporto un test di velocità di Internet, solo se il rapporto
   * mostrato è ancora del PC e della rete su cui è partito; altrimenti
   * restituisce false e, se non è richiesto il silenzio, lo dice all'utente.
   */
  addSpeed: (r: SpeedTest, target: SpeedTargetRef, quiet?: boolean) => boolean;
  /** Aggiorna parti dei dati del computer (per esempio lo stato di Defender dopo una scansione). */
  patchPc: (p: Partial<PcData>) => void;
  assessment: AssessmentState;
  monitor: MonitorSession;
  gwMacChange?: GatewayMacChange;
  /** Avvia una nuova analisi con l'agente (dal piano, dopo le modifiche). */
  rescan?: () => void;
}

const fmtMs = (v?: number) => (v === undefined ? '—' : v < 1 ? '<1 ms' : `${fmtNum(v, v < 10 ? 1 : 0)} ms`);
export function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <m.section variants={rise} id={id} tabIndex={id ? -1 : undefined}>
      <h2 className="section-title">{title}</h2>
      {children}
    </m.section>
  );
}

// ---------------------------------------------------------------- Panoramica

/** Tutto quello che l'analisi ha giudicato: prima quello da sistemare, il resto si apre. */
export function TuttiIGiudizi({ analysis: a, go }: ViewProps) {
  const male = a.findings.filter((f) => f.severity === 'crit' || f.severity === 'warn');
  const resto = a.findings.filter((f) => male.indexOf(f) < 0);
  return (
    <>
      <FindingList findings={male} onAction={(id) => go('plan', id)} empty="Niente da sistemare." />
      {resto.length > 0 && (
        <details className="resto">
          <summary>{resto.length === 1 ? 'Un altro giudizio' : `Gli altri ${resto.length} giudizi`}</summary>
          <FindingList findings={resto} onAction={(id) => go('plan', id)} />
        </details>
      )}
    </>
  );
}

export function MisureNonRiuscite({ scan }: ViewProps) {
  return (
    <div className="notice">
      <TriangleAlert size={18} aria-hidden />
      <ul style={{ margin: 0, paddingLeft: 18 }}>
        {scan.errors.map((e, i) => (
          <li key={i}><b>{e.probe}</b>: {e.message}</li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- Wi-Fi

type SortKey = 'ssid' | 'rssiDbm' | 'channel' | 'band' | 'widthMhz';

function NetworksTable({ nets, mySsid }: { nets: Bss[]; mySsid?: string }) {
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: 'rssiDbm', dir: -1 });
  const rows = [...nets].sort((a, b) => {
    const va = a[sort.k] as string | number;
    const vb = b[sort.k] as string | number;
    return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
  });
  const th = (k: SortKey, label: string) => (
    <th aria-sort={sort.k === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => setSort({ k, dir: sort.k === k ? ((-sort.dir) as 1 | -1) : k === 'ssid' ? 1 : -1 })}>
        {label}
        <m.span animate={{ opacity: sort.k === k ? 1 : 0, rotate: sort.dir === 1 ? 180 : 0 }} transition={spring.snappy} style={{ display: 'inline-block' }} aria-hidden>
          ▼
        </m.span>
      </button>
    </th>
  );
  const secSev = (b: Bss): Severity => {
    const p = b.security?.protocol;
    if (!p || p === 'unknown') return 'unknown';
    if (p === 'open' || p === 'wep' || p === 'wpa') return 'crit';
    if (b.security?.pairwise.includes('TKIP')) return 'warn';
    return 'ok';
  };
  const sigSev = (r: number): Severity => (r >= -67 ? 'ok' : r >= -75 ? 'warn' : 'crit');
  return (
    <TableWrap label="Reti Wi-Fi visibili">
      <table>
        <thead>
          <tr>
            {th('ssid', 'Rete')}
            {th('rssiDbm', 'Segnale')}
            {th('band', 'Banda')}
            {th('channel', 'Canale')}
            {th('widthMhz', 'Larghezza')}
            <th>Standard</th>
            <th>Sicurezza</th>
            <th>Carico</th>
            <th>BSSID</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.bssid} className={b.ssid === mySsid ? 'mine' : ''}>
              <td style={{ fontWeight: b.ssid === mySsid ? 650 : 400 }}>
                {b.ssid || <span className="faint">(nascosta)</span>} {b.connected && <span className="tag accent">collegato</span>}
              </td>
              <td className={`mono c-${sigSev(b.rssiDbm)}`}>{b.rssiDbm} dBm</td>
              <td>{b.band.replace('.', ',')} GHz</td>
              <td className="mono">{b.channel}</td>
              <td className="mono">{b.widthMhz ? `${b.widthMhz} MHz` : '—'}</td>
              <td>{phyLabel(b.phy, b.band)}</td>
              <td className={`c-${secSev(b)}`}>
                {b.security ? `${b.security.protocol.toUpperCase()}${b.security.pairwise.includes('TKIP') ? ' (TKIP)' : ''}${b.security.wps ? ' · WPS' : ''}` : '—'}
              </td>
              <td className="mono">{b.bssLoad ? `${b.bssLoad.utilizationPct} % · ${b.bssLoad.stations} disp.` : '—'}</td>
              <td className="mono faint">{b.bssid}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}

const ROAM_TIPS = {
  k: '802.11k: l\'AP fornisce l\'elenco degli AP vicini',
  v: '802.11v: la rete può suggerire l\'AP migliore',
  r: '802.11r: passaggio rapido tra AP (Fast Transition)',
} as const;

function secShort(b: Bss): string {
  const s = b.security;
  if (!s) return '—';
  const p = s.protocol === 'open' ? 'aperta' : s.protocol === 'owe' ? 'OWE' : s.protocol.toUpperCase();
  return secFamily(s) === 'enterprise' ? `${p} Enterprise` : p;
}

/** Le radio che annunciano la rete collegata: canali, segnale, roaming e protezione a confronto. */
function OwnApsCard({ nets, me, ssid }: { nets: Bss[]; me?: Bss; ssid: string }) {
  const radios = ownRadios(nets, ssid).sort((a, b) => b.rssiDbm - a.rssiDbm);
  const fam = secFamily(me?.security);
  const odd = (b: Bss) => {
    const f = secFamily(b.security);
    return f !== 'unknown' && fam !== 'unknown' && f !== fam;
  };
  const aps = apCount(radios.filter((b) => !odd(b)));
  const better = me && me.rssiDbm < -67 ? radios.find((b) => b !== me && !odd(b) && b.band === me.band && b.rssiDbm - me.rssiDbm >= 10) : undefined;
  const note = (b: Bss) =>
    [
      b === me && 'collegato',
      odd(b) && 'protezione diversa: AP estraneo o configurato male?',
      me && b !== me && !odd(b) && b.band === me.band && b.channel === me.channel && b.rssiDbm >= -80 && 'stesso canale del tuo AP',
      b === better && 'si riceve molto meglio',
    ]
      .filter(Boolean)
      .join(' · ');
  return (
    <m.section variants={rise} className="card" style={{ marginTop: 16 }}>
      <div className="card-head">
        <h2>Access point della rete "{ssid}"</h2>
        <span className="sub">
          almeno {aps} AP · {radios.filter((b) => !odd(b)).length} radio ricevute da qui
          {radios.some(odd) ? ` · ${radios.filter(odd).length} con protezione diversa` : ''}
        </span>
      </div>
      <TableWrap label="Access point della tua rete">
        <table>
          <thead>
            <tr><th>BSSID</th><th>Banda</th><th>Canale</th><th>Segnale</th><th>Carico</th><th>Roaming</th><th>Protezione</th><th>Note</th></tr>
          </thead>
          <tbody>
            {radios.map((b) => {
              const r = b.roaming;
              return (
                <tr key={b.bssid} className={b === me ? 'mine' : ''}>
                  <td className="mono">{b.bssid}</td>
                  <td>{b.band.replace('.', ',')} GHz</td>
                  <td className="mono">{b.channel}{b.widthMhz ? ` · ${b.widthMhz} MHz` : ''}</td>
                  <td className={`mono c-${b.rssiDbm >= -67 ? 'ok' : b.rssiDbm >= -75 ? 'warn' : 'crit'}`}>{b.rssiDbm} dBm</td>
                  <td className="mono">{b.bssLoad ? `${b.bssLoad.utilizationPct} % · ${b.bssLoad.stations} disp.` : '—'}</td>
                  <td>
                    {r ? (
                      <span className="roam" role="img" aria-label={`802.11k ${r.k ? 'sì' : 'no'}, 802.11v ${r.v ? 'sì' : 'no'}, 802.11r ${r.r ? 'sì' : 'no'}`}>
                        {(['k', 'v', 'r'] as const).map((k) => (
                          <span key={k} className={`rb ${r[k] ? 'on' : ''}`} title={`${ROAM_TIPS[k]}${r[k] ? '' : ': non annunciato'}`}>{k}</span>
                        ))}
                      </span>
                    ) : (
                      <span className="faint">—</span>
                    )}
                  </td>
                  <td className={odd(b) ? 'c-crit' : undefined}>{secShort(b)}</td>
                  <td className="faint wrap">{note(b)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableWrap>
      <p className="faint" style={{ fontSize: 13, marginBottom: 0 }}>
        Roaming: k = elenco degli AP vicini, v = suggerimento dell'AP migliore, r = passaggio rapido. Il numero di AP è una stima: ogni AP ha di solito una radio per
        banda, e reti diverse con lo stesso nome vengono raggruppate insieme.
      </p>
    </m.section>
  );
}

/** Dove cade il segnale tra -95 e -30 dBm, con le fasce critica/debole/buona. */
function SignalMeter({ rssi }: { rssi: number }) {
  const pct = Math.max(0, Math.min(100, ((rssi + 95) / 65) * 100));
  return (
    <div className="signal-meter" aria-hidden="true">
      <div className="signal-track">
        <m.div className="signal-marker" initial={{ left: '0%' }} animate={{ left: `${pct}%` }} transition={{ ...spring.gentle, delay: 0.3 }} />
      </div>
      <div className="signal-scale">
        {[-95, -75, -67, -50, -30].map((d) => (
          <span key={d} style={{ left: `${((d + 95) / 65) * 100}%` }}>{d === -30 ? '-30 dBm' : d}</span>
        ))}
      </div>
    </div>
  );
}

/** Apre le impostazioni della posizione, quando Windows 11 24H2 blocca la lettura del Wi-Fi. */
function OpenLocation() {
  const toast = useToast();
  const open = () =>
    openTool('location-privacy', 'app')
      .then(() => toast('Impostazioni della posizione aperte', 'ok', 'open'))
      .catch((e) => toast(e instanceof Error ? e.message : String(e), 'error'));
  return (
    <button className="btn small primary-soft" onClick={open}>
      <AppWindow size={14} aria-hidden /> Apri le impostazioni della posizione
    </button>
  );
}

/** La radio a cui è collegato il PC. */
export const miaRadio = ({ wifi }: Scan) => wifi?.networks.find((b) => b.connected) ?? wifi?.networks.find((b) => b.bssid === wifi.connected?.bssid);

/** Il Wi-Fi non si legge o non è in uso: perché, e che cosa premere se è Windows a nasconderlo. */
export function WifiFermo({ scan: { wifi }, live }: ViewProps) {
  return (
    <div className="notice">
      <Wifi size={18} aria-hidden />
      <span>{!wifi ? 'Questa sonda non ha raccolto dati Wi-Fi.' : wifi.error ? `Wi-Fi non disponibile: ${wifi.error}` : 'Il dispositivo non è collegato a una rete Wi-Fi.'}</span>
      {live && wifi?.error?.includes(LOCATION_MARK) && <OpenLocation />}
    </div>
  );
}

export function Collegamento({ scan, analysis: a }: ViewProps) {
  const conn = scan.wifi!.connected!;
  const f = (id: string) => a.findings.find((x) => x.id === id);
  const rssi = f('wifi.rssi')?.numeric;
  return (
    <section className="card">
      <div className="card-head">
        <h2>{conn.ssid}</h2>
        <span className="sub mono">{conn.bssid}</span>
      </div>
      <div className="stats">
        <Stat k="Segnale" v={f('wifi.rssi')?.value ?? '—'} sev={f('wifi.rssi')?.severity} />
        <Stat k="Qualità (Windows)" v={conn.signalQuality !== undefined ? `${conn.signalQuality} %` : '—'} />
        <Stat k="Velocità radio" v={f('wifi.linkrate')?.value ?? '—'} sev={f('wifi.linkrate')?.severity} />
        <Stat k="Banda / canale" v={f('wifi.band')?.value ?? '—'} sev={f('wifi.band')?.severity} />
        <Stat k="Larghezza" v={f('wifi.width')?.value ?? '—'} sev={f('wifi.width')?.severity} />
        <Stat k="Standard" v={phyLabel(conn.phy, miaRadio(scan)?.band ?? conn.band)} sev={f('wifi.phy')?.severity} />
      </div>
      {rssi !== undefined && <SignalMeter rssi={rssi} />}
    </section>
  );
}

export function Spettro({ scan, analysis: a }: ViewProps) {
  const wifi = scan.wifi!;
  const bands = (['2.4', '5', '6'] as Band[]).filter((b) => wifi.networks.some((n) => n.band === b));
  const [band, setBand] = useState<Band>(miaRadio(scan)?.band ?? bands[0]);
  const advice = a.channels.find((c) => c.band === band);
  return (
    <section className="card">
      <div className="card-head">
        <span className="sub">ogni curva è una rete: larga quanto il suo canale, alta quanto il suo segnale</span>
        <span className="spacer" />
        <Segmented label="Banda" value={band} onChange={setBand} options={bands.map((b) => ({ id: b, label: `${b.replace('.', ',')} GHz` }))} />
      </div>
      <SpectrumChart key={band} networks={wifi.networks} band={band} mySsid={wifi.connected?.ssid} />
      {advice && (
        <div style={{ marginTop: 18 }}>
          <h3>Interferenza stimata per {band === '5' ? 'blocco da 80 MHz' : 'canale'}</h3>
          {advice.scores.length > 0 && <ChannelLoad advice={advice} />}
          <p className="notice" style={{ marginTop: 10, marginBottom: 0 }}>
            <span>
              {advice.recommended !== undefined && advice.recommended !== advice.current ? <b>Canale consigliato: {advice.recommended}. </b> : null}
              {advice.note}
            </span>
          </p>
        </div>
      )}
    </section>
  );
}

export const AccessPoint = ({ scan }: ViewProps) => <OwnApsCard nets={scan.wifi!.networks} me={miaRadio(scan)} ssid={scan.wifi!.connected!.ssid} />;
export const RetiVisibili = ({ scan }: ViewProps) => <NetworksTable nets={scan.wifi!.networks} mySsid={scan.wifi!.connected?.ssid} />;

// ---------------------------------------------------------------- LAN

/** Avviso: il MAC del router non è quello dell'analisi precedente su questo PC. */
export function RouterCambiato({ gwMacChange }: ViewProps) {
  const change = gwMacChange!;
  const when = new Date(change.prevAt).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
  return (
    <div className="notice warn">
      <TriangleAlert size={18} aria-hidden />
      <span>
        <b>Il MAC del router è cambiato</b> rispetto all'analisi del {when}: prima <span className="mono">{change.prev}</span>, ora{' '}
        <span className="mono">{change.now}</span>. Se il router non è stato sostituito o riconfigurato, verifica: un dispositivo che si spaccia per il router (ARP
        spoofing) produce proprio questo effetto.
      </span>
    </div>
  );
}

export const Mappa = ({ scan, analysis }: ViewProps) => (
  <section className="card netmap-card">
    <div className="card-head">
      <span className="sub">
        {scan.infra?.inventory ? "dall'inventario della sottorete" : "dai dispositivi visti dal PC: l'inventario (Rete locale, Apparecchi) li trova tutti"}
      </span>
    </div>
    <NetMap scan={scan} analysis={analysis} />
  </section>
);
export const Traffico = ({ scan, analysis }: ViewProps) => (
  <section className="card tx-card">
    <div className="card-head">
      <span className="sub">che cosa passa in rete quando il PC apre un sito, riceve l'indirizzo, fa un ping o stampa</span>
    </div>
    <TrafficExplorer scan={scan} analysis={analysis} />
  </section>
);

export function SchedaInUso({ scan }: ViewProps) {
  const primary = primaryAdapter(scan);
  return (
    <section className="card">
      {primary ? (
        <dl className="kv">
          <dt>Nome</dt><dd>{primary.name}</dd>
          {primary.description && primary.description !== primary.name && (<><dt>Hardware</dt><dd>{primary.description}</dd></>)}
          <dt>Tipo</dt><dd>{{ wifi: 'Wi-Fi', ethernet: 'Ethernet (cavo)', other: 'altro', virtual: 'virtuale', loopback: 'loopback' }[primary.kind]}</dd>
          <dt>IPv4</dt><dd>{primary.ipv4.join(', ') || '—'}</dd>
          <dt>IPv6</dt><dd>{primary.ipv6.join(', ') || '—'}</dd>
          <dt>Gateway</dt><dd>{primary.gateways.join(', ') || '—'}</dd>
          <dt>DNS</dt><dd>{primary.dns.join(', ') || '—'}</dd>
          {primary.dnsSuffix && (<><dt>Suffisso DNS</dt><dd>{primary.dnsSuffix}</dd></>)}
          {scan.agent.domain && (<><dt>Dominio</dt><dd>{scan.agent.domain}</dd></>)}
          <dt>DHCP</dt><dd>{primary.dhcp === undefined ? '—' : primary.dhcp ? 'sì' : 'no (statico)'}</dd>
          {primary.dhcpServer && (<><dt>Server DHCP</dt><dd>{primary.dhcpServer}</dd></>)}
          <dt>MAC</dt><dd>{primary.mac ?? '—'}</dd>
          {primary.mtu ? (<><dt>MTU</dt><dd>{primary.mtu}</dd></>) : null}
          {primary.linkMbps ? (<><dt>Velocità link</dt><dd>{primary.linkMbps} Mbit/s</dd></>) : null}
        </dl>
      ) : (
        <p className="muted">Nessuna scheda attiva.</p>
      )}
    </section>
  );
}

export function TrattoRouter({ scan, analysis: a }: ViewProps) {
  const g = scan.gateway;
  return (
    <section className="card">
      {g?.ping && g.ping.received > 0 ? (
        <>
          <div className="stats" style={{ marginBottom: 12 }}>
            <Stat k="Media" v={fmtMs(g.ping.avgMs)} sev={a.findings.find((f) => f.id === 'lan.gwlatency')?.severity} />
            <Stat k="Min / max" v={`${fmtMs(g.ping.minMs)} / ${fmtMs(g.ping.maxMs)}`} />
            <Stat k="Jitter" v={fmtMs(g.ping.jitterMs)} sev={a.findings.find((f) => f.id === 'lan.jitter')?.severity} />
            <Stat k="Persi" v={`${g.ping.sent - g.ping.received}/${g.ping.sent}`} sev={a.findings.find((f) => f.id === 'lan.gwloss')?.severity} />
          </div>
          {g.ping.samples && <LatencyChart series={[{ label: 'Router', color: 'var(--accent)', samples: g.ping.samples }]} />}
        </>
      ) : (
        <p className="muted">{g ? 'Il router non ha risposto alle misure dirette.' : 'Nessun gateway misurato.'}</p>
      )}
    </section>
  );
}

export function SchedeDiRete({ scan }: ViewProps) {
  const primary = primaryAdapter(scan);
  return (
    <TableWrap label="Schede di rete">
      <table>
        <thead><tr><th>Nome</th><th>Tipo</th><th>Stato</th><th>IPv4</th><th>Gateway</th><th>Velocità</th><th>MAC</th></tr></thead>
        <tbody>
          {scan.adapters.map((ad) => (
            <tr key={ad.name} className={ad === primary ? 'mine' : ''}>
              <td title={ad.description}>{ad.name}</td>
              <td>{ad.kind}</td>
              <td className={ad.up ? 'c-ok' : 'faint'}>{ad.up ? 'attiva' : 'scollegata'}</td>
              <td className="mono">{ad.ipv4.join(', ') || '—'}</td>
              <td className="mono">{ad.gateways.join(', ') || '—'}</td>
              <td className="mono">{ad.linkMbps ? `${ad.linkMbps} Mbit/s` : '—'}</td>
              <td className="mono faint">{ad.mac ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}

export function Vicini({ scan }: ViewProps) {
  const g = scan.gateway;
  return (
    <TableWrap label="Dispositivi visti di recente">
      <table>
        <thead><tr><th>Indirizzo IP</th><th>MAC</th><th>Note</th></tr></thead>
        <tbody>
          {scan.lan!.neighbors.map((n) => (
            <tr key={n.ip}>
              <td className="mono">{n.ip}</td>
              <td className="mono">{n.mac ?? '—'}</td>
              <td className="faint">
                {n.ip === g?.ip ? 'router' : n.mac && /^.[26ae]/i.test(n.mac) ? 'MAC casuale (privacy): telefono o PC moderno' : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}

// ---------------------------------------------------------------- Internet

// Serie dei grafici: il ciano del marchio per la prima, poi tinte ben distinte e adatte a entrambi i temi.
const SERIES_COLORS = ['var(--accent)', 'var(--signal)', 'var(--p1)', 'var(--p4)'];

export function Latenza({ scan }: ViewProps) {
  const net = scan.internet!;
  return (
    <section className="card">
      <div className="stats" style={{ marginBottom: 14 }}>
        {net.targets.map((t) => (
          <Stat key={t.target} k={`${t.label ?? t.target} (${t.target})${t.method === 'tcp' ? ' · TCP' : ''}`}>
            {t.received ? (
              <>
                {t.avgMs !== undefined && t.avgMs >= 1 ? <AnimatedNumber value={t.avgMs} decimals={t.avgMs < 10 ? 1 : 0} suffix=" ms" /> : fmtMs(t.avgMs)}
                <span className="sub">
                  {t.sent - t.received} {t.sent - t.received === 1 ? 'perso' : 'persi'} su {t.sent}
                </span>
              </>
            ) : (
              'nessuna risposta'
            )}
          </Stat>
        ))}
      </div>
      <LatencyChart series={net.targets.filter((t) => t.samples).map((t, i) => ({ label: t.label ?? t.target, color: SERIES_COLORS[i % 4], samples: t.samples! }))} />
      <div className="legend">
        {net.targets.map((t, i) => (<span key={t.target}><i style={{ background: SERIES_COLORS[i % 4] }} />{t.label ?? t.target}</span>))}
        <span><i style={{ background: 'var(--crit)', borderRadius: '50%' }} />pacchetto perso</span>
      </div>
    </section>
  );
}

export function Percorso({ scan }: ViewProps) {
  const reduce = useReducedMotion();
  const net = scan.internet!;
  const maxRtt = Math.max(1, ...net.traceroute!.map((h) => h.rttMs ?? 0));
  return (
    <section className="card">
      <div className="card-head">
        <h2>Percorso verso {net.traceTarget ?? 'Internet'}</h2>
        <span className="sub">ogni riga è un router attraversato; il primo è il tuo</span>
      </div>
      <div className="hops">
        {net.traceroute!.map((h, i) => (
          <div className="hop" key={h.ttl}>
            <span className="n">{h.ttl}</span>
            <span className="mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{h.ip ?? <span className="faint">* nessuna risposta</span>}</span>
            <span className="bar">
              {h.rttMs !== undefined && (
                <m.i
                  initial={{ scaleX: reduce ? h.rttMs / maxRtt : 0 }}
                  animate={{ scaleX: h.rttMs / maxRtt }}
                  transition={{ ...spring.gentle, delay: reduce ? 0 : 0.2 + i * 0.08 }}
                />
              )}
            </span>
            <span className="mono" style={{ textAlign: 'right' }}>{h.rttMs !== undefined ? fmtMs(h.rttMs) : '—'}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function TempiDns({ scan }: ViewProps) {
  const dns = scan.dns!;
  return (
    <section className="card">
      <div className="card-head">
        <h2>DNS: tempo per tradurre un nome</h2>
        <span className="sub">in evidenza il DNS in uso; più corto è meglio</span>
      </div>
      <HBars
        items={[
          ...dns.system.map((s) => ({ label: `${s.label ?? s.server} (in uso)`, value: s.ok ? s.timeMs ?? null : null, highlight: true, note: s.error })),
          ...dns.public.map((s) => ({ label: `${s.label ?? s.server} ${s.server}`, value: s.ok ? s.timeMs ?? null : null, note: s.error })),
        ]}
      />
    </section>
  );
}

// ---------------------------------------------------------------- Router e sicurezza

const FW_NOMI = { domain: 'Dominio', private: 'Privata', public: 'Pubblica' };

export function IlRouter({ scan }: ViewProps) {
  const g = scan.gateway;
  const igd = g?.upnp?.devices.find((d) => /InternetGatewayDevice/i.test(d.deviceType ?? '')) ?? g?.upnp?.devices[0];
  return (
    <section className="card">
      {g ? (
        <dl className="kv">
          <dt>Indirizzo</dt>
          <dd>
            <a href={`http://${g.ip}`} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {g.ip} <ExternalLink size={13} aria-hidden />
            </a>
          </dd>
          {g.mac && (<><dt>MAC</dt><dd>{g.mac}</dd></>)}
          {igd?.manufacturer && (<><dt>Produttore</dt><dd>{igd.manufacturer}</dd></>)}
          {igd?.modelName && (<><dt>Modello</dt><dd>{igd.modelName} {igd.modelNumber ?? ''}</dd></>)}
          {g.web?.title && (<><dt>Pannello</dt><dd>{g.web.title}</dd></>)}
          {g.web?.server && (<><dt>Server web</dt><dd>{g.web.server}</dd></>)}
          {g.upnp?.externalIp && (<><dt>IP pubblico</dt><dd>{g.upnp.externalIp}</dd></>)}
        </dl>
      ) : (
        <p className="muted">Nessun gateway rilevato.</p>
      )}
      <p className="faint" style={{ fontSize: 13, marginBottom: 0 }}>STARNET Polaris interroga solo il gateway della rete a cui sei collegato, senza autenticarsi.</p>
    </section>
  );
}

export function ServiziRouter({ scan, analysis: a }: ViewProps) {
  const g = scan.gateway;
  return (
    <section className="card">
      {g?.ports ? (
        <m.div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }} initial="hidden" animate="show" variants={cascade(0.03, 0.2)}>
          {g.ports.map((p) => {
            const f = a.findings.find((x) => x.id === `router.port.${p.port}`);
            const sev: Severity = p.open ? f?.severity ?? 'info' : 'unknown';
            return (
              <m.span
                key={p.port}
                className={`sev ${sev}`}
                title={f?.verdict ?? 'chiusa'}
                variants={{ hidden: { opacity: 0, scale: 0.85 }, show: { opacity: 1, scale: 1, transition: spring.snappy } }}
              >
                {p.open ? <SevIcon sev={sev} size={14} /> : null}
                {p.port} {p.service} {p.open ? 'aperta' : 'chiusa'}
              </m.span>
            );
          })}
        </m.div>
      ) : (
        <p className="muted">Controllo porte non eseguito.</p>
      )}
    </section>
  );
}

export const FirewallPc = ({ scan }: ViewProps) => (
  <section className="card">
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {scan.firewall!.profiles.map((p) => (
        <span key={p.name} className={`sev ${p.enabled === null ? 'unknown' : p.enabled ? 'ok' : p.active ? 'crit' : 'warn'}`}>
          <SevIcon sev={p.enabled === null ? 'unknown' : p.enabled ? 'ok' : p.active ? 'crit' : 'warn'} size={14} />
          {FW_NOMI[p.name]}{p.active ? ' (in uso)' : ''}: {p.enabled === null ? '?' : p.enabled ? 'attivo' : 'disattivato'}
        </span>
      ))}
    </div>
  </section>
);

export function DispositiviUpnp({ scan }: ViewProps) {
  const g = scan.gateway!;
  return (
    <TableWrap label="Dispositivi UPnP">
      <table>
        <thead><tr><th>Nome</th><th>Produttore</th><th>Modello</th><th>Tipo</th></tr></thead>
        <tbody>
          {g.upnp!.devices.map((d, i) => (
            <tr key={i}>
              <td>{d.friendlyName ?? '—'}</td>
              <td>{d.manufacturer ?? '—'}</td>
              <td>{[d.modelName, d.modelNumber].filter(Boolean).join(' ') || '—'}</td>
              <td className="faint">{(d.deviceType ?? '').replace('urn:schemas-upnp-org:device:', '')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}

// ---------------------------------------------------------------- Piano

/** Casella di spunta disegnata: il segno si traccia con una molla. */
function Check({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button className="check" role="checkbox" aria-checked={checked} onClick={onChange}>
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
        <rect className="box" x="1.5" y="1.5" width="21" height="21" rx="7" />
        <m.path className="tick" d="M7 12.5l3.4 3.4L17.5 8.6" initial={false} animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }} transition={spring.snappy} />
        <AnimatePresence>
          {checked && (
            <m.circle
              key="burst"
              cx="12"
              cy="12"
              r="11"
              fill="none"
              stroke="var(--ok)"
              strokeWidth="2"
              initial={{ scale: 0.8, opacity: 0.7 }}
              animate={{ scale: 1.7, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.6, ease: ease.out }}
              style={{ originX: '50%', originY: '50%', transformBox: 'fill-box' }}
            />
          )}
        </AnimatePresence>
      </svg>
      {label}
    </button>
  );
}

export function PlanView({ analysis: a, focus, scan, live, go, rescan }: ViewProps) {
  const openGuide = useOpenGuide();
  const toast = useToast();
  const launch = (id: string, name: string) =>
    openTool(id, 'app')
      .then(() => toast(`${name} aperto`, 'ok', 'open'))
      .catch((e) => toast(e instanceof Error ? e.message : String(e), 'error'));
  const key = `polaris.done.${scan.agent.host ?? 'demo'}`;
  const [done, setDone] = useLocalState<string[]>(key, []);
  const titles = useMemo(() => new Map(a.findings.map((f) => [f.id, f])), [a]);
  const refs = useRef(new Map<string, HTMLElement>());
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!focus) return;
    const t = setTimeout(() => {
      const el = refs.current.get(focus);
      el?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      el?.focus({ preventScroll: true });
    }, 450); // dopo l'entrata della pagina
    return () => clearTimeout(t);
  }, [focus, reduce]);
  if (!a.plan.length) return <m.div variants={rise} className="empty">Nessuna azione necessaria: la rete è in ordine.</m.div>;
  const completed = a.plan.filter((p) => done.includes(p.action.id)).length;
  return (
    <>
      <m.section variants={rise} className="card plan-progress">
        <ListChecks size={22} className="c-ok" aria-hidden />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 650 }}>
            <AnimatedNumber value={completed} /> di {a.plan.length} azioni completate
          </div>
          <div className="faint" style={{ fontSize: 13 }}>
            Ordinate per gravità, impatto e facilità. {planWinNote(windowsMajor(scan), live)} Dopo le modifiche esegui una nuova analisi.
          </div>
        </div>
        {live && rescan && (
          <button className="btn small" onClick={rescan}>
            <RotateCcw size={14} aria-hidden /> Nuova analisi
          </button>
        )}
        <span className="meter" aria-hidden>
          <m.i initial={false} animate={{ scaleX: completed / a.plan.length }} transition={spring.gentle} />
        </span>
      </m.section>
      <m.div className="stack" style={{ marginTop: 16 }} variants={cascade(stagger(a.plan.length, 0.05))}>
        {a.plan.map((p, i) => {
          const isDone = done.includes(p.action.id);
          const focused = focus === p.action.id;
          return (
            <m.section
              key={p.action.id}
              ref={(el: HTMLElement | null) => {
                if (el) refs.current.set(p.action.id, el);
              }}
              tabIndex={-1}
              className={`card plan-item ${isDone ? 'done' : ''} ${focused ? 'focused' : ''}`}
              data-sev={p.severity}
              variants={rise}
              layout="position"
              transition={spring.smooth}
            >
              <div className="plan-num">{i + 1}</div>
              <div style={{ minWidth: 0 }}>
                <div className="card-head" style={{ marginBottom: 8 }}>
                  <h2>{p.action.title}</h2>
                  <span className="spacer" />
                  <SevBadge sev={p.severity} />
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span className="tag">impatto {p.action.impact}</span>
                  <span className="tag">difficoltà {p.action.effort}</span>
                </div>
                <AnimatePresence initial={false}>
                  {!isDone && (
                    <m.div
                      key="steps"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1, transition: { height: spring.smooth, opacity: { duration: 0.25 } } }}
                      exit={{ height: 0, opacity: 0, transition: { height: { duration: 0.3, ease: ease.inOut }, opacity: { duration: 0.15 } } }}
                      style={{ overflow: 'hidden' }}
                    >
                      <p className="muted" style={{ margin: '12px 0 0' }}>{p.action.why}</p>
                      <PlanSteps action={p.action} scan={scan} live={live} />
                      {p.action.check && (
                        <p className="plan-check">
                          <ListChecks size={14} aria-hidden />
                          <span>
                            <b>Come verificare.</b> {p.action.check}
                          </span>
                        </p>
                      )}
                      {(() => {
                        // Strumenti dell'azione non già aperti da un passo.
                        const inSteps = stepOpens(p.action);
                        const extra = (ACTION_TOOLS[p.action.id] ?? []).filter((id) => !inSteps.includes(id)).map((id) => toolFor(id, windowsMajor(scan))).filter((w) => !!w);
                        return live && extra.length > 0 ? (
                          <p className="plan-tools">
                            <AppWindow size={14} aria-hidden />
                            <span>{inSteps.length ? 'Apri anche:' : 'Apri:'}</span>
                            {extra.map((w) => (
                              <button key={w!.id} className="btn small" onClick={() => launch(w!.id, w!.name)}>
                                {w!.name}
                              </button>
                            ))}
                          </p>
                        ) : null;
                      })()}
                      <PlanApps action={p.action} live={live} go={go} />
                      {openGuide && guidesForAction(p.action.id).length > 0 && (
                        <p className="plan-guides">
                          <BookOpenText size={14} aria-hidden />
                          <span>Approfondisci:</span>
                          {guidesForAction(p.action.id).slice(0, 3).map((g) => (
                            <button key={g.id} className="link-btn" onClick={() => openGuide(g.id)}>{g.title}</button>
                          ))}
                        </p>
                      )}
                    </m.div>
                  )}
                </AnimatePresence>
                <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', marginTop: 12 }}>
                  <Check checked={isDone} label={isDone ? 'Fatto' : 'Segna come fatto'} onChange={() => setDone(isDone ? done.filter((d) => d !== p.action.id) : [...done, p.action.id])} />
                  <span className="faint" style={{ fontSize: 13 }}>Risolve: {p.findings.map((id) => titles.get(id)?.title ?? id).join(' · ')}</span>
                </div>
              </div>
            </m.section>
          );
        })}
      </m.div>
    </>
  );
}

// ---------------------------------------------------------------- Monitor

const WINDOW = 60;

function summary(xs: (number | null)[]) {
  const ok = xs.filter((v): v is number => v !== null);
  let j = 0;
  for (let i = 1; i < ok.length; i++) j += Math.abs(ok[i] - ok[i - 1]);
  return {
    last: xs.length ? xs[xs.length - 1] : undefined,
    avg: ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : undefined,
    loss: xs.length ? (100 * (xs.length - ok.length)) / xs.length : 0,
    jitter: ok.length > 1 ? j / (ok.length - 1) : undefined,
  };
}

function MsValue({ v }: { v?: number | null }) {
  if (v === undefined) return <>—</>;
  if (v === null) return <span className="c-crit">perso</span>;
  if (v < 1) return <>&lt;1 ms</>;
  return <AnimatedNumber value={v} decimals={v < 10 ? 1 : 0} suffix=" ms" />;
}

const clock = (t: number) => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
export function duration(sec: number) {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
  return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
}
const SERIES_NAME = { gw: 'Router', inet: 'Internet' } as const;

function eventText(e: MonitorEvent) {
  const len = Math.round((e.end - e.start) / 1000) + 1;
  return e.kind === 'outage' ? `interruzione di ${duration(len)}` : `picco di ${fmtMs(e.max)}${len > 1 ? ` per ${duration(len)}` : ''}`;
}

export function MonitorView({ scan, monitor }: ViewProps) {
  const { live, running, samples, tick, start, pause, reset, startedAt } = monitor;
  const toast = useToast();
  // Alla prima apertura la sessione parte da sola; poi prosegue anche nelle altre sezioni.
  useEffect(() => {
    if (startedAt === undefined) start();
  }, [startedAt, start]);
  const recent = samples.slice(-WINDOW);
  const gw = recent.map((x) => x.gw);
  const inet = recent.map((x) => x.inet);
  const sg = summary(gw);
  const si = summary(inet);
  const session = useMemo(() => ({ gw: summarize(samples, 'gw'), inet: summarize(samples, 'inet') }), [samples]);
  const events = [...session.gw.events, ...session.inet.events].sort((a, b) => b.start - a.start);
  const first = samples[0]?.t;
  const last = samples[samples.length - 1]?.t;
  const box = (label: string, s: ReturnType<typeof summary>, color: string) => (
    <m.section variants={rise} className="card" style={{ boxShadow: 'none' }}>
      <h3 style={{ color }}>{label}</h3>
      <div className="stats">
        <Stat k="Ultimo"><MsValue v={s.last} /></Stat>
        <Stat k="Media"><MsValue v={s.avg} /></Stat>
        <Stat k="Jitter"><MsValue v={s.jitter} /></Stat>
        <Stat k="Persi" sev={s.loss > 2 ? 'crit' : s.loss > 0 ? 'warn' : 'ok'}>
          <AnimatedNumber value={s.loss} suffix=" %" />
        </Stat>
      </div>
    </m.section>
  );
  const sessionCol = (key: 'gw' | 'inet', color: string) => {
    const st = session[key].stats;
    return (
      <div>
        <h3 style={{ color }}>{SERIES_NAME[key]}</h3>
        <dl className="kv">
          <dt>Media</dt><dd>{fmtMs(st.avg)}</dd>
          <dt>95° percentile</dt><dd>{fmtMs(st.p95)}</dd>
          <dt>Massimo</dt><dd>{st.max === undefined ? '—' : `${fmtMs(st.max)} alle ${clock(st.maxAt as number)}`}</dd>
          <dt>Persi</dt><dd className={st.lostPct > 2 ? 'c-crit' : st.lostPct > 0 ? 'c-warn' : undefined}>{`${fmtNum(st.lostPct, st.lostPct > 0 && st.lostPct < 10 ? 1 : 0)} %`}</dd>
          <dt>Interruzioni</dt><dd>{st.outages ? `${st.outages} · ${duration(st.outageSec)} in totale` : 'nessuna'}</dd>
        </dl>
      </div>
    );
  };
  return (
    <>
      <m.section variants={rise} className="card">
        <div className="card-head">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AnimatePresence initial={false}>
              {running && <m.span key="dot" className="live-dot" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring.snappy} />}
            </AnimatePresence>
            Monitor in tempo reale
          </h2>
          <span className="sub">
            un ping al secondo verso il router{scan.gateway ? ` (${scan.gateway.ip})` : ''} e verso Internet; il grafico mostra gli ultimi {WINDOW} secondi
          </span>
          <span className="spacer" />
          <button className="btn small" onClick={running ? pause : start} aria-pressed={!running}>
            <AnimatePresence mode="popLayout" initial={false}>
              <m.span key={running ? 'p' : 'r'} style={{ display: 'flex' }} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} transition={spring.snappy}>
                {running ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />}
              </m.span>
            </AnimatePresence>
            {running ? 'Pausa' : 'Riprendi'}
          </button>
          <button className="btn small" onClick={reset}>
            <RotateCcw size={15} aria-hidden /> Azzera
          </button>
        </div>
        {!live && (
          <div className="notice" style={{ marginBottom: 12 }}>
            <TriangleAlert size={18} aria-hidden />
            Modalità demo: i valori sono simulati. Avvia Polaris.exe per misurare la tua rete.
          </div>
        )}
        <LiveChart
          tick={running ? tick : 0}
          maxPoints={WINDOW}
          series={[
            { label: 'Router', color: 'var(--accent)', samples: gw },
            { label: 'Internet', color: 'var(--signal)', samples: inet },
          ]}
        />
        <div className="legend">
          <span><i style={{ background: 'var(--accent)' }} />Router</span>
          <span><i style={{ background: 'var(--signal)' }} />Internet</span>
          <span><i style={{ background: 'var(--crit)' }} />pacchetto perso</span>
        </div>
      </m.section>
      <m.div className="grid cols-2" style={{ marginTop: 16 }} variants={cascade(0.06)}>
        {box('Router', sg, 'var(--accent-text)')}
        {box('Internet', si, 'var(--signal)')}
      </m.div>

      <Section title="Riepilogo della sessione">
        <m.section variants={rise} className="card">
          <div className="card-head">
            <h2>{first ? `Dalle ${clock(first)} · ${duration(((last as number) - first) / 1000 + 1)} · ${samples.length} misure` : 'In attesa delle prime misure'}</h2>
            <span className="spacer" />
            <button
              className="btn small"
              disabled={!samples.length}
              onClick={() => {
                const name = `polaris-monitor-${new Date(first ?? Date.now()).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.csv`;
                download(name, monitorCsv(samples), 'text/csv;charset=utf-8');
                toast(`Download avviato · ${name}`);
              }}
            >
              <FileSpreadsheet size={15} aria-hidden /> Esporta CSV
            </button>
          </div>
          <div className="grid cols-2">
            {sessionCol('gw', 'var(--accent-text)')}
            {sessionCol('inet', 'var(--signal)')}
          </div>
          <h3 style={{ marginTop: 20 }}>Eventi {events.length > 0 && `(${events.length})`}</h3>
          {events.length ? (
            <ul className="events">
              {events.slice(0, 40).map((e) => (
                <li key={`${e.series}-${e.kind}-${e.start}`} data-kind={e.kind}>
                  <span className="mono">{clock(e.start)}</span>
                  <span style={{ color: e.series === 'gw' ? 'var(--accent-text)' : 'var(--signal)' }}>{SERIES_NAME[e.series]}</span>
                  <span>{eventText(e)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="faint" style={{ margin: 0 }}>Nessun picco né interruzione finora. Picco: valore oltre 2,5 volte il tipico della sessione; interruzione: almeno tre ping persi di fila.</p>
          )}
          <p className="faint" style={{ fontSize: 13, marginBottom: 0 }}>
            La sessione continua anche mentre consulti le altre sezioni (fino a 12 ore). Per seguire un problema intermittente lascia il monitor attivo durante
            l'orario critico ed esporta il CSV: ogni riga ha l'ora e i due tempi di risposta.
          </p>
        </m.section>
      </Section>

      <m.p variants={rise} className="muted" style={{ fontSize: 14 }}>
        Usalo mentre riproduci il problema (una videochiamata che scatta, un gioco a scatti): se i picchi compaiono anche sulla linea del router il
        problema è in casa (Wi-Fi o rete locale); se compaiono solo su quella di Internet è sulla linea o dall'operatore.
      </m.p>
    </>
  );
}
