import { m } from 'motion/react';
import type { ReactNode } from 'react';
import { ownRadios, win11Requirements, type PcData } from '../../engine';
import { qui } from '../../engine/dispositivo';
import { NO_WIFI } from '../../tools';
import { ElencoReti } from '../apparecchi';
import { AutorunsCard } from '../autoruns';
import { CertsCard } from '../certs';
import { FindingList } from '../components';
import { CrashesCard } from '../crashes';
import { DevicesCard } from '../devices';
import { DisegnoAggiornamenti, DisegnoAntivirus, DisegnoFirewall, DisegnoProtezione, DisegnoRouter, DisegnoServizi, DisegnoUpnp, DisegnoVirus, DisegnoWindows11 } from '../disegni/router';
import { DiscoveryCard } from '../discovery';
import { GuideView } from '../guides';
import { AssessmentCard, InventoryCard, ReachCard, RegoleReti } from '../infra';
import { AggiornamentiCard, FileSystemCard, MemDiagCard } from '../maint';
import { BenchCard, DefenderCard, DisksGrid, EventsCard, HardwareCard, NotePc, PcIntro, ProcessesCard, StartupCard, SystemDetails } from '../pc';
import { ProcsCard } from '../procs';
import { PrintersCard, ProtectionCard } from '../protect';
import { RamTestCard } from '../ramtest';
import { schedaTelefono } from '../salute';
import { SensorsCard } from '../sensors';
import { SpaceCard } from '../space';
import { SpeedCard } from '../speedtest';
import { AffidabilitaCard, AvvioCard } from '../stability';
import { TELEFONO } from '../telefono';
import { Toolbox, ToolShortcut } from '../toolbox';
import { UsbCard } from '../usb';
import { VirusCard } from '../virus';
import {
  AccessPoint, Collegamento, DispositiviUpnp, FirewallPc, IlRouter, Latenza, Mappa, MisureNonRiuscite, MonitorView, Percorso, PlanView, RetiVisibili, RouterCambiato, SchedaInUso, SchedeDiRete, Section, ServiziRouter, Spettro, TempiDns, Traffico, TrattoRouter, TuttiIGiudizi, Vicini,
  WifiFermo, type View, type ViewProps,
} from '../views';
import { WifiMapCard } from '../wifimap';
import { Win11Card } from '../win11';
import { NOMI } from './figure';
import { frase, STELLE, type PaginaAnalisi, type StellaId } from './frasi';

// I fogli: le schede e le tabelle che stanno sotto la scena. Ognuno sta nella stella a cui risponde; quelli senza stella sono
// della pagina intera. Entri in «Disco», scorri, e trovi dischi, spazio e test.

export type PaginaFogli = Exclude<View, 'inventario' | 'trasferimento'>;
export interface Foglio {
  id: string;
  titolo: string | ((p: ViewProps) => string);
  stelle?: StellaId[];
  /** Quando c'è; senza, sempre. */
  se?: (p: ViewProps) => unknown;
  /** Il disegno in cima, sopra la scheda: quello che dice, la scheda lo ripete a parole. */
  D?: (p: ViewProps) => ReactNode;
  C: (p: ViewProps) => ReactNode;
  /** Il programma della cassetta che va più a fondo: sigla e che cosa aggiunge. */
  strumenti?: [id: string, testo: string][];
}

const pc = (f: (d: PcData, p: ViewProps) => unknown) => (p: ViewProps) => !!p.scan.pc && f(p.scan.pc, p);
const ora = ({ scan }: ViewProps) => Date.parse(scan.agent.startedAt) || Date.now();
const VLAN: Foglio = { id: 'vlan', titolo: 'Reti e VLAN', C: DiscoveryCard };
const CAMBIATO: Foglio = { id: 'router-cambiato', titolo: 'Il router è lo stesso di prima?', se: (p) => p.gwMacChange, C: RouterCambiato };

export const FOGLI: Record<PaginaFogli, Foglio[]> = {
  overview: [
    { id: 'giudizi', titolo: 'Che cosa ha trovato Polaris', C: TuttiIGiudizi },
    { id: 'errori', titolo: 'Misure non riuscite', se: ({ scan }) => scan.errors.length, C: MisureNonRiuscite },
  ],
  pc: [
    { id: 'chi', titolo: 'Questo PC', C: ({ scan }) => <PcIntro scan={scan} /> },
    { id: 'note', titolo: 'Che cosa manca', se: ({ scan }) => !scan.pc || scan.pc.notes?.length, C: NotePc },
    { id: 'avvio', stelle: ['avvio'], titolo: "Durata dell'avvio", se: pc((d) => d.boot), C: ({ scan }) => <AvvioCard pc={scan.pc!} /> },
    { id: 'programmi', stelle: ['avvio'], titolo: "Programmi all'avvio", se: pc((d) => d.startup), C: ({ scan }) => <StartupCard items={scan.pc!.startup!} /> },
    { id: 'autoruns', stelle: ['avvio'], titolo: 'Avvio automatico', se: pc((d) => d.autoruns), C: AutorunsCard, strumenti: [['autoruns', 'per vedere anche le voci di Windows e disattivare una voce senza cancellarla']] },
    { id: 'pesanti', stelle: ['memoria'], titolo: 'Processi più pesanti', se: pc((d) => d.processes), C: ({ scan }) => <ProcessesCard pc={scan.pc!} /> },
    {
      id: 'processi', stelle: ['memoria'], titolo: 'Processi', se: pc((d, p) => d.procs || p.live), C: ProcsCard,
      strumenti: [['process-explorer', "per l'albero completo dei processi, i file e le DLL aperte e la verifica dei file su VirusTotal"], ['tcpview', 'per ogni connessione in tempo reale, con gli indirizzi remoti: attenzione alle schermate che condividi']],
    },
    { id: 'ram', stelle: ['memoria'], titolo: 'Test della RAM', C: RamTestCard, strumenti: [['memtest86plus', 'per provare tutta la RAM da chiavetta, prima di Windows']] },
    { id: 'memdiag', stelle: ['memoria'], titolo: 'Diagnostica memoria Windows', se: pc((d) => d.memDiag), C: (p) => <MemDiagCard pc={p.scan.pc!} live={p.live} now={ora(p)} /> },
    { id: 'cpu', stelle: ['memoria'], titolo: 'Test del processore', C: (p) => <BenchCard {...p} parte="cpu" /> },
    {
      id: 'dischi', stelle: ['disco'], titolo: 'Dischi e spazio', se: pc((d) => d.disks?.length || d.volumes?.length), C: ({ scan, analysis }) => <DisksGrid pc={scan.pc!} findings={analysis.findings} elevated={scan.agent.elevated} />,
      strumenti: [['crystaldiskinfo', 'per una seconda opinione: cronologia dei valori SMART e avviso continuo dalla barra delle applicazioni']],
    },
    { id: 'spazio', stelle: ['disco'], titolo: 'Cosa occupa spazio', C: SpaceCard, strumenti: [['wiztree', "per l'elenco di ogni singolo file e, da amministratore, la lettura diretta della tabella dei file di NTFS"]] },
    { id: 'velocita-disco', stelle: ['disco'], titolo: 'Test del disco', C: (p) => <BenchCard {...p} parte="disk" />, strumenti: [['crystaldiskmark', 'per il test completo, con passate, dimensione del file e unità a scelta']] },
    { id: 'file-system', stelle: ['disco'], titolo: 'File system', se: pc((d) => d.volumes?.length), C: ({ scan }) => <FileSystemCard pc={scan.pc!} /> },
    { id: 'affidabilita', stelle: ['stabilita'], titolo: 'Affidabilità', se: pc((d) => d.apps || d.reliability), C: ({ scan, live }) => <AffidabilitaCard pc={scan.pc!} live={live} /> },
    { id: 'schermate-blu', stelle: ['stabilita'], titolo: 'Schermate blu', se: pc(() => true), C: CrashesCard, strumenti: [['bluescreenview', "per un secondo parere e l'elenco completo dei driver di ogni file"]] },
    { id: 'eventi', stelle: ['stabilita'], titolo: ({ scan }) => `Eventi degli ultimi ${scan.pc!.eventsDays} giorni`, se: pc((d) => d.eventsDays), C: ({ scan }) => <EventsCard pc={scan.pc!} /> },
    { id: 'sensori', stelle: ['stabilita', 'memoria'], titolo: 'Sensori', se: pc(() => true), C: SensorsCard, strumenti: [['hwinfo', 'per temperature, tensioni e ventole di processore e scheda madre, che richiedono un driver']] },
    { id: 'dispositivi', stelle: ['stabilita'], titolo: 'Dispositivi e driver', se: pc((d) => d.devices), C: (p) => <DevicesCard pc={p.scan.pc!} live={p.live} now={ora(p)} /> },
    { id: 'usb', stelle: ['stabilita'], titolo: 'Dispositivi USB', se: pc((d) => d.usb), C: ({ scan, live }) => <UsbCard pc={scan.pc!} live={live} />, strumenti: [['usbtreeview', 'per vedere anche le porte vuote, i descrittori completi e la corrente dichiarata']] },
    { id: 'stampanti', stelle: ['stabilita'], titolo: 'Stampanti', se: pc((d) => d.printing), C: ({ scan, live }) => <PrintersCard pc={scan.pc!} live={live} /> },
    { id: 'scheda', titolo: 'Scheda tecnica', se: pc((d) => d.hardware), C: ({ scan, live, source }) => <HardwareCard pc={scan.pc!} live={live} source={source} /> },
    { id: 'dettagli', titolo: 'Dettagli del sistema', se: pc(() => true), C: ({ scan }) => <SystemDetails pc={scan.pc!} /> },
    { id: 'attrezzi', titolo: 'Cassetta degli attrezzi', C: Toolbox },
  ],
  telefono: [
    { id: 'spazio', stelle: ['spazio'], titolo: 'La memoria interna', se: ({ scan }) => scan.phone?.storage, C: schedaTelefono('spazio') },
    { id: 'batteria', stelle: ['batteria'], titolo: 'La batteria', se: ({ scan }) => scan.phone?.battery, C: schedaTelefono('batteria') },
    { id: 'prestazioni', stelle: ['prestazioni'], titolo: 'Memoria, calore e processore', se: ({ scan }) => scan.phone?.memory || scan.phone?.system, C: schedaTelefono('prestazioni') },
    { id: 'sistema', stelle: ['sistema'], titolo: 'Modello e versione di Android', se: ({ scan }) => scan.phone, C: schedaTelefono('sistema') },
  ],
  wifi: [
    { id: 'fermo', titolo: 'Perché non ci sono misure', se: ({ scan }) => !scan.wifi?.connected, C: WifiFermo },
    { id: 'stanze', stelle: ['segnale'], titolo: 'Il segnale stanza per stanza', se: ({ scan: { wifi } }) => wifi && (wifi.error !== NO_WIFI || wifi.survey), C: WifiMapCard },
    { id: 'access-point', stelle: ['segnale'], titolo: 'Access point della rete', se: ({ scan }) => scan.wifi?.connected && ownRadios(scan.wifi.networks, scan.wifi.connected.ssid).length > 1, C: AccessPoint },
    { id: 'spettro', stelle: ['canale'], titolo: 'Spettro radio', se: ({ scan }) => scan.wifi?.networks.length, C: Spettro },
    { id: 'reti', stelle: ['canale'], titolo: ({ scan }) => `Reti visibili (${scan.wifi!.networks.length})`, se: ({ scan }) => scan.wifi?.networks.length, C: TELEFONO ? ElencoReti : RetiVisibili },
    { id: 'collegamento', stelle: ['velocita'], titolo: 'Connessione attuale', se: ({ scan }) => scan.wifi?.connected, C: Collegamento },
  ],
  lan: [
    CAMBIATO,
    { id: 'mappa', titolo: 'Mappa della rete', C: Mappa },
    { id: 'traffico', titolo: 'Il traffico passo passo', C: Traffico },
    { id: 'tratto', stelle: ['risposta'], titolo: 'Tratto PC → router', C: TrattoRouter },
    { id: 'in-uso', stelle: ['cavi'], titolo: 'Scheda in uso', C: SchedaInUso },
    { id: 'schede', stelle: ['cavi'], titolo: 'Tutte le schede di rete', C: SchedeDiRete },
    { ...VLAN, stelle: ['switch'] },
    { id: 'inventario', stelle: ['apparecchi'], titolo: 'Inventario della sottorete', C: InventoryCard },
    { id: 'vicini', stelle: ['apparecchi'], titolo: ({ scan }) => `Dispositivi visti di recente (${scan.lan!.neighbors.length})`, se: ({ scan }) => scan.lan?.neighbors.length, C: Vicini },
  ],
  internet: [
    { id: 'latenza', stelle: ['sito'], titolo: 'Latenza verso Internet', se: ({ scan }) => scan.internet?.targets.length, C: Latenza },
    { id: 'percorso', stelle: ['percorso'], titolo: ({ scan }) => `Percorso verso ${scan.internet!.traceTarget ?? 'Internet'}`, se: ({ scan }) => scan.internet?.traceroute, C: Percorso },
    { id: 'dns', stelle: ['nomi'], titolo: 'Tempi del DNS', se: ({ scan }) => scan.dns, C: TempiDns },
    { id: 'velocita', stelle: ['linea'], titolo: 'Test di velocità', C: SpeedCard },
  ],
  router: [
    CAMBIATO,
    { id: 'router', stelle: ['porte'], titolo: 'Il tuo router', D: DisegnoRouter, C: IlRouter },
    { id: 'servizi', stelle: ['porte'], titolo: 'Servizi del router', D: DisegnoServizi, C: ServiziRouter },
    { id: 'upnp', stelle: ['upnp'], titolo: 'Dispositivi UPnP in rete', se: ({ scan }) => scan.gateway?.upnp?.devices.length, D: DisegnoUpnp, C: DispositiviUpnp },
    { id: 'firewall', stelle: ['difese'], titolo: 'Firewall di questo PC', se: ({ scan }) => scan.firewall, D: DisegnoFirewall, C: FirewallPc },
    { id: 'antivirus', stelle: ['difese'], titolo: 'Antivirus', se: pc((d) => d.defender || d.threats || d.antivirus), D: DisegnoAntivirus, C: DefenderCard },
    { id: 'controllo-virus', stelle: ['difese'], titolo: 'Controllo virus', se: pc((d, p) => d.defender && p.source !== 'file'), D: DisegnoVirus, C: VirusCard },
    { id: 'aggiornamenti', stelle: ['difese'], titolo: 'Windows Update', se: pc((d) => d.updates), D: DisegnoAggiornamenti, C: (p) => <AggiornamentiCard pc={p.scan.pc!} live={p.live} now={ora(p)} /> },
    { id: 'windows-11', stelle: ['difese'], titolo: 'Requisiti di Windows 11', se: pc((_, p) => win11Requirements(p.scan).length), D: DisegnoWindows11, C: Win11Card, strumenti: [['pc-health-check', 'per la verifica ufficiale di Microsoft, compreso il modello del processore']] },
    { id: 'protezione', stelle: ['accessi'], titolo: 'Protezione dei dati e degli accessi', se: pc((d) => d.encryption || d.backup || d.accounts || d.access), D: DisegnoProtezione, C: ({ scan, analysis, live }) => <ProtectionCard pc={scan.pc!} findings={analysis.findings} live={live} /> },
  ],
  infra: [
    { id: 'regole', titolo: 'Strumenti per reti complesse', C: RegoleReti },
    { ...VLAN, stelle: ['apparati'] },
    { id: 'segmentazione', stelle: ['separazione', 'servizi'], titolo: 'Segmentazione e servizi critici', C: ReachCard },
    { id: 'certificati', stelle: ['servizi'], titolo: 'Certificati dei servizi', C: CertsCard },
    { id: 'autovalutazione', stelle: ['autovalutazione'], titolo: 'Autovalutazione', C: AssessmentCard },
  ],
  plan: [{ id: 'piano', titolo: 'Tutto il piano', C: PlanView }],
  monitor: [{ id: 'monitor', titolo: 'La sessione', C: MonitorView }],
  guide: [{ id: 'guida', titolo: 'Tutte le guide', C: GuideView }],
};

/** Nei titoli «PC» diventa «telefono» se ha misurato lui (senza un'analisi non ha misurato nessuno). */
const conChi = (titolo: string, telefono: boolean) => (telefono ? titolo.replace(/\bPC\b/g, 'telefono') : titolo);
export const titoloDi = (f: Foglio, p: ViewProps) => conChi(typeof f.titolo === 'string' ? f.titolo : f.titolo(p), !!p.scan.agent && qui(p.scan) === 'telefono');
/** I fogli da mostrare: quelli di una stella, quelli di nessuna (`null`) o tutti. */
export const fogliDi = (p: ViewProps, pagina: PaginaFogli, stella?: StellaId | null): Foglio[] =>
  FOGLI[pagina].filter((f) => (stella === undefined || (stella === null ? !f.stelle : f.stelle?.includes(stella))) && (!f.se || !!f.se(p)));

/** «Computer > Disco > Cosa occupa spazio: …» → la pagina e il salto fino alla scheda. */
export function via(testo: string): [PaginaFogli, string] | undefined {
  for (const pagina of Object.keys(STELLE) as PaginaAnalisi[])
    for (const f of FOGLI[pagina]) {
      const stella = STELLE[pagina].find((s) => s.id === f.stelle?.[0]), pc = [NOMI[pagina], stella?.nome, f.titolo].filter(Boolean).join(' > ');
      if ([pc, conChi(pc, true)].some((v) => testo.indexOf(v) === 0 && !/[\wà-ù]/.test(testo.charAt(v.length)))) return [pagina, `s:${stella?.id ?? ''}/${f.id}`];
    }
}

/** Le schede della pagina, stella per stella: un tocco apre la stella e arriva alla scheda. */
export function Indice({ p, pagina }: { p: ViewProps; pagina: PaginaFogli }) {
  if (!(pagina in STELLE)) return null;
  return (
    <nav className="indice" aria-label="Tabelle e strumenti di questa pagina">
      {STELLE[pagina as PaginaAnalisi].filter((s) => fogliDi(p, pagina, s.id).length).map((s) => (
        <div key={s.id}>
          <h2>{s.nome}</h2>
          <ul>
            {fogliDi(p, pagina, s.id).map((f) => (
              <li key={f.id}>
                <button type="button" className="tasto" onClick={() => p.go(pagina, `s:${s.id}/${f.id}`)}>
                  {titoloDi(f, p)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Fogli({ p, pagina, stella }: { p: ViewProps; pagina: PaginaFogli; stella?: StellaId | null }) {
  const stelle: StellaId[] = stella ? [stella] : stella === undefined && pagina in STELLE ? STELLE[pagina as PaginaAnalisi].map((x) => x.id) : [];
  const giudizi = p.analysis.findings.filter((f) => stelle.some((s) => s === frase(f.id)?.[0]));
  return (
    <m.div initial={false} animate="show">
      {giudizi.length > 0 && (
        <Section title="Tutti i giudizi">
          <FindingList findings={giudizi} onAction={(id) => p.go('plan', id)} />
        </Section>
      )}
      {fogliDi(p, pagina, stella).map((f) => (
        <Section key={f.id} id={`foglio-${f.id}`} title={titoloDi(f, p)}>
          {f.D && <f.D {...p} />}
          <f.C {...p} />
          {f.strumenti?.map(([id, testo]) => <ToolShortcut key={id} id={id} live={p.live} text={testo} />)}
        </Section>
      ))}
    </m.div>
  );
}
