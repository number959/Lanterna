// Contratto dati di STARNET Polaris.
// Ogni sonda (Windows oggi, Android ed ESP32 in futuro) produce uno `Scan`
// con soli dati grezzi; l'interpretazione la fa sempre e solo il motore
// (`analyze`), così le spiegazioni restano identiche su ogni piattaforma.
// Tutti i campi opzionali possono mancare: una sonda che non sa misurare
// qualcosa lo omette, e il motore lo segnala come "non misurato".

export const SCHEMA_VERSION = 1;

export type Platform = 'windows' | 'android' | 'esp32' | 'linux' | 'demo';

export interface Scan {
  schema: number;
  agent: AgentInfo;
  adapters: Adapter[];
  wifi?: WifiData;
  gateway?: GatewayData;
  internet?: InternetData;
  dns?: DnsData;
  lan?: LanData;
  firewall?: FirewallData;
  /**
   * Inventario, verifiche di raggiungibilità e certificati dei servizi: non
   * li produce l'analisi automatica ma l'utente, su richiesta esplicita, dalla
   * sezione Infrastruttura; l'interfaccia li unisce al rapporto.
   */
  infra?: InfraData;
  /**
   * Il computer da cui parte l'analisi: sistema, memoria, dischi, avvio,
   * eventi, sicurezza. I test di velocità (bench) si eseguono su richiesta e
   * li unisce l'interfaccia.
   */
  pc?: PcData;
  /** Il telefono da cui parte l'analisi; sul PC non c'è. */
  phone?: PhoneData;
  /** Sonde fallite: non bloccano l'analisi, vengono mostrate all'utente. */
  errors: ProbeError[];
}

export interface AgentInfo {
  name: string;
  version: string;
  platform: Platform;
  host?: string;
  os?: string;
  startedAt: string; // ISO 8601
  durationMs: number;
  elevated?: boolean;
  /** Dominio DNS del PC (Active Directory); assente nei gruppi di lavoro. */
  domain?: string;
}

export interface ProbeError {
  probe: string;
  message: string;
}

/** «mobile»: la rete dell'operatore, solo sul telefono. */
export type AdapterKind = 'wifi' | 'ethernet' | 'mobile' | 'loopback' | 'virtual' | 'other';

export interface Adapter {
  name: string;
  description?: string;
  kind: AdapterKind;
  mac?: string;
  up: boolean;
  ipv4: string[]; // in notazione CIDR, es. "192.168.1.20/24"
  ipv6: string[];
  gateways: string[];
  dns: string[];
  dhcp?: boolean;
  mtu?: number;
  /** Velocità di collegamento negoziata in Mbit/s (trasmissione). */
  linkMbps?: number;
  /** Suffisso DNS della connessione, es. "clinica.local". */
  dnsSuffix?: string;
  /** Server DHCP che ha assegnato l'indirizzo IPv4. */
  dhcpServer?: string;
}

// ---------- Wi-Fi ----------

export type Band = '2.4' | '5' | '6';
export type SecurityProtocol = 'open' | 'owe' | 'wep' | 'wpa' | 'wpa2' | 'wpa2/wpa3' | 'wpa3' | 'unknown';
export type Pmf = 'disabled' | 'capable' | 'required';

export interface WifiSecurity {
  protocol: SecurityProtocol;
  /** Es. "PSK", "SAE", "802.1X", "OWE". */
  akm: string[];
  /** Es. "CCMP", "TKIP", "GCMP-256". */
  pairwise: string[];
  group?: string;
  pmf?: Pmf;
  wps?: boolean;
}

/** Funzioni di roaming assistito annunciate nel beacon. */
export interface Roaming {
  /** 802.11k: l'AP fornisce l'elenco dei vicini (Neighbor Report). */
  k: boolean;
  /** 802.11v: gestione della transizione (BSS Transition Management). */
  v: boolean;
  /** 802.11r: transizione veloce (Fast BSS Transition). */
  r: boolean;
  /** Identificativo del Mobility Domain: gli AP con lo stesso valore condividono le chiavi FT. */
  mdid?: string;
  ftOverDs?: boolean;
}

export interface BssLoad {
  stations: number;
  /** Occupazione del canale 0-100 % (il frame la riporta in 0-255). */
  utilizationPct: number;
}

export interface Bss {
  ssid: string; // "" se la rete è nascosta
  bssid: string;
  rssiDbm: number;
  freqMhz: number;
  channel: number;
  band: Band;
  /** Larghezza di canale effettiva in MHz (20/40/80/160/320). */
  widthMhz: number;
  /** Canale centrale del blocco largo (es. 42 per 36-48 a 80 MHz). */
  centerChannel?: number;
  /** Standard più recente annunciato: "802.11n", "802.11ac", "802.11ax", "802.11be"... */
  phy?: string;
  bssLoad?: BssLoad;
  security?: WifiSecurity;
  country?: string;
  /** Assente quando la sonda non ha potuto leggere gli elementi del beacon. */
  roaming?: Roaming;
  connected?: boolean;
}

export interface WifiConnection {
  interface?: string;
  ssid: string;
  bssid?: string;
  /** Qualità 0-100 riportata da Windows (scala lineare -100..-50 dBm). */
  signalQuality?: number;
  rssiDbm?: number;
  rxMbps?: number;
  txMbps?: number;
  phy?: string;
  band?: Band;
  channel?: number;
  widthMhz?: number;
  auth?: string;
  cipher?: string;
}

export interface WifiData {
  source: 'wlanapi' | 'netsh' | 'android' | 'esp32' | 'demo' | 'none';
  connected?: WifiConnection;
  networks: Bss[];
  error?: string;
  /**
   * Mappa del Wi-Fi per stanza: non la produce l'analisi automatica ma
   * l'utente, una misura alla volta, dalla sezione Wi-Fi; l'interfaccia la
   * unisce al rapporto.
   */
  survey?: WifiSurvey;
}

// ---------- Mappa del Wi-Fi per stanza ----------

/** Le misure fatte stanza per stanza con questo PC. */
export interface WifiSurvey {
  rooms: SurveyRoom[];
}

/** Una stanza (nome di luogo scelto dall'utente) con uno o più punti misurati. */
export interface SurveyRoom {
  name: string;
  samples: SurveySample[];
}

/** Un cambio di access point durante la misura. */
export interface SurveyRoam {
  atMs: number;
  from: string;
  to: string;
  fromDbm?: number;
  toDbm?: number;
}

/** Ping al router durante la misura, ogni 200 ms, solo verso indirizzi privati o link-local. */
export interface SurveyPing {
  target?: string;
  sent: number;
  received: number;
  lossPct: number;
  medianMs?: number;
  p95Ms?: number;
  /** Media delle differenze assolute tra tempi consecutivi (IPDV, RFC 5481). */
  jitterMs?: number;
  /** Perché il router non è stato misurato. */
  skipped?: string;
  error?: string;
  /**
   * I ping sono partiti ma il router non ha risposto a nessuno: molti router
   * e firewall li ignorano, quindi da solo non è una perdita.
   */
  noReply?: boolean;
}

/** Un altro access point della propria rete (stesso SSID), il migliore della sua banda. */
export interface SurveyAlt {
  bssid: string;
  band: Band;
  channel: number;
  rssiDbm: number;
}

/** Le reti dei vicini, solo come numeri: mai nomi o BSSID. */
export interface SurveyNeighbors {
  /** Altre reti sentite, su tutte le bande. */
  visible: number;
  /** Reti sullo stesso spettro della rete collegata, quelle sopra -75 dBm e i loro canali. */
  cochannel: number;
  strong: number;
  strongestDbm?: number;
  channels?: number[];
}

/** La scansione fatta dopo la misura; le voci sentite più di 10 secondi prima sono scartate (stale). */
export interface SurveyScan {
  fresh: number;
  stale: number;
  connectedDbm?: number;
  /** Occupazione del canale dichiarata dall'access point collegato (BSS Load). */
  utilizationPct?: number;
  stations?: number;
  alternatives?: SurveyAlt[];
  neighbors: SurveyNeighbors;
  error?: string;
}

/**
 * Una misura di 10-20 secondi fatta restando fermi in un punto. I BSSID sono
 * solo quelli della propria rete e servono alla vista locale: documento ed
 * esportazioni li sostituiscono con "AP A", "AP B"...
 */
export interface SurveySample {
  room: string;
  startedAt: string;
  durationMs: number;
  seconds: number;
  ssid: string;
  band?: Band;
  channel?: number;
  widthMhz?: number;
  phy?: string;
  /** Segnale ricevuto dal PC, una lettura al secondo (dBm). */
  rssi: number[];
  medianDbm: number;
  minDbm: number;
  maxDbm: number;
  p10Dbm: number;
  spreadDb: number;
  /** Letture tutte identiche: la scheda forse non aggiorna il valore ogni secondo. */
  stuck?: boolean;
  /** La scheda non fornisce i dBm: valori stimati dalla qualità del segnale di Windows (0-100 = da -100 a -50 dBm). */
  estimated?: boolean;
  rxMbps?: number;
  txMbps?: number;
  bssids: string[];
  roams: SurveyRoam[];
  gateway?: SurveyPing;
  scan?: SurveyScan;
  notes?: string[];
}

// ---------- Rete ----------

export interface PingStats {
  target: string;
  label?: string;
  sent: number;
  received: number;
  minMs?: number;
  avgMs?: number;
  maxMs?: number;
  /** Variazione media tra campioni consecutivi (RFC 3550 semplificato). */
  jitterMs?: number;
  samples?: (number | null)[];
  method?: 'icmp' | 'tcp';
  error?: string;
}

export interface PortCheck {
  port: number;
  service: string;
  open: boolean;
}

export interface UpnpDevice {
  friendlyName?: string;
  manufacturer?: string;
  modelName?: string;
  modelNumber?: string;
  server?: string;
  location?: string;
  deviceType?: string;
}

export interface UpnpData {
  /** true = almeno un dispositivo ha risposto all'M-SEARCH. */
  found: boolean;
  /** true = il router espone il servizio IGD (port forwarding automatico). */
  igd: boolean;
  devices: UpnpDevice[];
  externalIp?: string;
}

export interface GatewayData {
  ip: string;
  mac?: string;
  ping?: PingStats;
  ports?: PortCheck[];
  upnp?: UpnpData;
  /** Intestazione "Server" e titolo della pagina web del router. */
  web?: { server?: string; title?: string; https?: boolean };
}

export interface Hop {
  ttl: number;
  ip?: string;
  rttMs?: number;
}

export interface MtuResult {
  /** MTU di percorso stimata (payload massimo + 28 byte di intestazioni). */
  mtu: number;
  method: string;
}

export interface HttpCheck {
  url: string;
  ok: boolean;
  status?: number;
  timeMs?: number;
  error?: string;
}

export interface InternetData {
  targets: PingStats[];
  traceroute?: Hop[];
  traceTarget?: string;
  mtu?: MtuResult;
  http?: HttpCheck[];
  /**
   * Test di velocità con M-Lab: non lo esegue l'analisi automatica ma
   * l'utente, su richiesta e dopo il consenso; lo unisce l'interfaccia.
   */
  speed?: SpeedTest;
}

/** Server di M-Lab usato dal test, come lo indica il servizio Locate. */
export interface SpeedServer {
  /** In inglese, come la dà M-Lab ("Milan"). */
  city?: string;
  /** Codice ISO del paese ("IT"). */
  country?: string;
  /** Sito di M-Lab ("mil05"). */
  site?: string;
  /** Nome pubblico del server. */
  machine?: string;
}

/**
 * Latenza di una fase del test: i campioni senza risposta contano in sent ma
 * non in received. Durante i trasferimenti (se a riposo le sonde
 * rispondevano) una sonda senza risposta conta come latenza pari all'attesa
 * della sonda (SpeedTest.probeTimeoutMs), tolta la quota persa anche a
 * riposo: medianAtLeast e p95AtLeast dicono che il valore è un minimo.
 */
export interface SpeedLatency {
  sent: number;
  received: number;
  minMs?: number;
  medianMs?: number;
  p95Ms?: number;
  medianAtLeast?: boolean;
  p95AtLeast?: boolean;
}

/** Un verso del test: mbps è il goodput (dati utili al secondo); bytes e ms sono i valori da cui si calcola. */
export interface SpeedDir {
  mbps: number;
  bytes: number;
  ms: number;
  /**
   * "client": byte contati dal PC; "server" (upload): byte ricevuti dal
   * server nel suo tempo, dal suo TCP_INFO (comprendono le intestazioni di
   * TLS e WebSocket, di solito meno dell'1 %).
   */
  source?: 'client' | 'server';
  /** Server di questo verso, solo se diverso da SpeedTest.server (l'upload passato a un altro server). */
  server?: SpeedServer;
  /** Fermato al limite di dati (250 MB). */
  capped?: boolean;
  /** Dal TCP_INFO del server: RTT minimo e medio, ritrasmissioni (solo download). */
  minRttMs?: number;
  rttMs?: number;
  retransPct?: number;
  /** Latenza durante il trasferimento e latenza aggiunta rispetto al riposo (mediana e 95° percentile; minimi quando lo sono quelli di latency). */
  latency?: SpeedLatency;
  bloatMs?: number;
  bloatP95Ms?: number;
  error?: string;
}

/**
 * Test di velocità di Internet con Measurement Lab (M-Lab, ndt7): una
 * connessione per verso, latenza a riposo e sotto carico. Non contiene mai
 * l'indirizzo IP del PC né l'identificativo del test.
 */
export interface SpeedTest {
  startedAt: string;
  durationMs: number;
  /** "mlab-ndt7". */
  provider: string;
  server?: SpeedServer;
  /** Server pubblico delle sonde di latenza ("1.1.1.1") e metodo. */
  probe?: string;
  probeMethod?: 'icmp' | 'tcp' | '';
  /** Quanto una sonda aspetta la risposta (1000 ms). */
  probeTimeoutMs?: number;
  idle?: SpeedLatency;
  download?: SpeedDir;
  upload?: SpeedDir;
  /** Il test è passato da un proxy: misura il percorso attraverso il proxy. */
  viaProxy?: boolean;
  /** Risultato simulato dall'interfaccia nelle demo, mai dall'agente. */
  simulated?: boolean;
}

export interface DnsServerResult {
  server: string;
  label?: string;
  ok: boolean;
  /** Tempo mediano di risposta, ms. */
  timeMs?: number;
  error?: string;
}

export interface DnsData {
  system: DnsServerResult[];
  public: DnsServerResult[];
}

export interface Neighbor {
  ip: string;
  mac?: string;
}

/** Rotta IPv4 verso un'altra rete privata, dalla tabella di instradamento del PC. */
export interface RouteEntry {
  prefix: string;
  nextHop?: string;
  metric?: number;
  /** manuale | dhcp | rete collegata | altro */
  origin?: string;
}

export interface LanData {
  neighbors: Neighbor[];
  /** Rotte verso le reti private (tabella di instradamento); assenti se non lette (fino alla 0.12.0 non c'erano). */
  routes?: RouteEntry[];
}

export interface FirewallProfile {
  name: 'domain' | 'private' | 'public';
  enabled: boolean | null;
  active?: boolean;
}

export interface FirewallData {
  source: string;
  profiles: FirewallProfile[];
}

// ---------- Infrastruttura (su richiesta) ----------

export interface InventoryHost {
  ip: string;
  mac?: string;
  /** MAC amministrato localmente: casuale (telefoni, PC moderni) o virtuale. */
  randomMac?: boolean;
  /** Nome dal DNS inverso. */
  name?: string;
  netbios?: string;
  /** Tempo di risposta al ping; assente = visto solo tramite ARP. */
  rttMs?: number;
  self?: boolean;
  gateway?: boolean;
  /** Produttore dal prefisso del MAC (elenco pubblico IEEE); assente per i MAC casuali. */
  vendor?: string;
  /** TTL della risposta al ping: 64 Linux e dispositivi, 128 Windows, 255 apparati di rete. */
  ttl?: number;
  /** Tipi di servizio annunciati via mDNS (per esempio "_ipp._tcp"), mai i nomi. */
  services?: string[];
  /** Tipi annunciati via SSDP/UPnP (URN). */
  upnp?: string[];
  /** Intestazione SERVER delle risposte SSDP. */
  server?: string;
  /** Ruoli dalla risposta NetBIOS: workstation, file-server, domain-controller, master-browser. */
  roles?: string[];
}

export interface Inventory {
  subnet: string;
  adapter?: string;
  scanned: number;
  note?: string;
  startedAt: string;
  durationMs: number;
  hosts: InventoryHost[];
}

export type ReachExpect = 'reachable' | 'isolated';
export type ReachStatus = 'open' | 'closed' | 'filtered' | 'reply' | 'noreply' | 'unresolved' | 'refused' | 'error';

export interface ReachTarget {
  label?: string;
  host: string;
  /** 0 o assente = solo ping. */
  port?: number;
  expect: ReachExpect;
}

export interface ReachResult extends ReachTarget {
  ip?: string;
  status: ReachStatus;
  rttMs?: number;
  /** true = l'esito corrisponde all'attesa. */
  ok: boolean;
  error?: string;
}

export interface ReachData {
  startedAt: string;
  /** Indirizzo del PC da cui sono partite le verifiche. */
  from?: string;
  results: ReachResult[];
}

/** Risposta a una domanda dell'autovalutazione; "na" = non applicabile. */
export type AnswerValue = 'yes' | 'partial' | 'no' | 'na';

export interface AssessmentData {
  /** Risposte per identificativo di domanda (catalogo in kb/assessment). */
  answers: Record<string, AnswerValue>;
  updatedAt?: string;
}

/**
 * Servizio di cui controllare il certificato TLS: un nome o un indirizzo
 * della rete locale (anche "host:porta" o un indirizzo https://...), con la
 * porta (443 se manca).
 */
export interface CertTarget {
  label?: string;
  host: string;
  port?: number;
}

/** Come Windows valuta la catena su questo PC, senza scaricare nulla; vuoto = non verificata. */
export type CertTrust = 'trusted' | 'untrusted-root' | 'partial-chain' | 'invalid-signature' | 'wrong-usage' | 'distrusted' | 'revoked' | '';

/**
 * Il certificato presentato da un servizio e come lo vede questo PC. Le date
 * sono RFC 3339; daysLeft è negativo se è scaduto.
 */
export interface CertResult extends CertTarget {
  ip?: string;
  ok: boolean;
  error?: string;
  /** Protocollo usato prima della cifratura ("smtp"). */
  starttls?: string;
  /** "TLS 1.3", "TLS 1.2"... */
  tlsVersion?: string;
  cipher?: string;
  /** Il servizio offre solo TLS 1.0 o 1.1. */
  legacyOnly?: boolean;
  /** Il servizio accetta TLS 1.0 o 1.1 oltre a TLS 1.2 o 1.3. */
  legacyToo?: boolean;
  /** Il servizio chiede anche un certificato al client (TLS reciproco, per esempio un PACS DICOM). */
  clientCert?: boolean;
  subject?: string;
  org?: string;
  issuer?: string;
  issuerOrg?: string;
  dnsNames?: string[];
  ips?: string[];
  notBefore?: string;
  notAfter?: string;
  daysLeft: number;
  lifetimeDays?: number;
  /** "RSA", "ECDSA P-256", "Ed25519". */
  keyType?: string;
  keyBits?: number;
  sigAlg?: string;
  /** Firma con SHA-1 o MD5. */
  weakSig?: boolean;
  selfSigned?: boolean;
  /** Il nome o l'indirizzo usato è tra quelli del certificato. */
  nameMatch: boolean;
  /** Il certificato ha solo il Common Name, senza nomi alternativi (SAN). */
  cnOnly?: boolean;
  chainLen?: number;
  trust?: CertTrust;
  /** SHA-256 del certificato, in esadecimale. */
  fingerprint?: string;
}

export interface CertData {
  checkedAt: string;
  results: CertResult[];
}

export interface InfraData {
  inventory?: Inventory;
  /**
   * Inventari di altre sottoreti private (per esempio VLAN scoperte),
   * esaminate attraverso il router su richiesta: solo ping, DNS inverso e
   * NetBIOS, senza MAC (la tabella ARP non arriva oltre il router).
   */
  remote?: Inventory[];
  reach?: ReachData;
  /** Certificati TLS dei servizi indicati dall'utente (su richiesta). */
  certs?: CertData;
  /** Autovalutazione delle misure organizzative: dichiarata dall'utente, non misurata. */
  assessment?: AssessmentData;
  /** Scoperta delle altre reti e delle VLAN (su richiesta). */
  discovery?: DiscoveryData;
}

// ---------- Scoperta delle reti e delle VLAN (su richiesta) ----------

export interface DiscoveryData {
  /** Annunci che lo switch manda alla porta del PC (ascolto passivo). */
  l2?: L2Discovery;
  /** Sottoreti definite in Active Directory (Siti e servizi). */
  ad?: ADSubnets;
  /** Letture SNMP in sola lettura, una per dispositivo, la più recente prima. */
  snmp?: SnmpResult[];
}

/**
 * Esito dell'ascolto: ok (almeno un annuncio), none (nessun annuncio),
 * nowired (nessuna scheda cablata collegata), admin (serve l'avvio come
 * amministratore), unsupported (cattura non disponibile), error.
 */
export type L2Read = 'ok' | 'none' | 'nowired' | 'admin' | 'unsupported' | 'error';

export interface L2Discovery {
  read: L2Read;
  seconds: number;
  frames: number;
  counts: { lldp: number; cdp: number; dtp: number; stp: number; vtp: number; eapol: number; other: number };
  /** Schede cablate in ascolto. */
  adapters?: string[];
  lldp?: LldpNeighbor[];
  cdp?: CdpNeighbor[];
  dtp?: DtpInfo[];
  stp?: StpInfo[];
  error?: string;
}

export interface VlanName {
  id: number;
  name?: string;
}

/** Politica di rete LLDP-MED (ANSI/TIA-1057). */
export interface MedPolicy {
  /** voice | voice-signaling | guest-voice | softphone-voice | video-conferencing | streaming-video | video-signaling... */
  app: string;
  unknown?: boolean;
  tagged: boolean;
  vlan?: number;
  priority: number;
  dscp: number;
}

/**
 * Switch annunciato con LLDP. Descrizioni delle porte e alias scritti dagli
 * amministratori non si leggono (possono contenere nomi di persone): un
 * portId di tipo interface-alias arriva vuoto.
 */
export interface LldpNeighbor {
  adapter?: string;
  chassisId: string;
  chassisIdType: string;
  portId: string;
  portIdType: string;
  ttl: number;
  systemName?: string;
  /** Prima riga della descrizione di sistema (modello e software). */
  systemDescription?: string;
  /** Funzioni attive: bridge, router, wlan-ap, telephone, station... */
  capabilities?: string[];
  capabilitiesSupported?: string[];
  managementAddresses?: string[];
  /** VLAN non etichettata della porta (PVID). */
  portVlanId?: number;
  protocolVlans?: { id: number; supported: boolean; enabled: boolean }[];
  /** VLAN con nome annunciate sulla porta. */
  vlans?: VlanName[];
  voiceVlan?: number;
  policies?: MedPolicy[];
  medClass?: string;
  medCapabilities?: string[];
  manufacturer?: string;
  model?: string;
  autoneg?: string;
  mauType?: number;
  mau?: string;
  speedMbps?: number;
  duplex?: string;
  frames: number;
}

export interface CdpNeighbor {
  adapter?: string;
  version: number;
  ttl: number;
  deviceId: string;
  portId?: string;
  platform?: string;
  software?: string;
  /** router, bridge, switch, host, igmp, repeater, phone, remote-managed... */
  capabilities?: string[];
  addresses?: string[];
  managementAddresses?: string[];
  nativeVlan?: number;
  voiceVlan?: number;
  vtpDomain?: string;
  duplex?: string;
  systemName?: string;
  frames: number;
}

/** Negoziazione del trunk (DTP, Cisco) annunciata dalla porta del PC. */
export interface DtpInfo {
  adapter?: string;
  version: number;
  domain?: string;
  /** access | trunk */
  operStatus?: string;
  /** on | off | desirable | auto | unknown */
  adminStatus?: string;
  operType?: string;
  adminType?: string;
  rawStatus?: string;
  rawType?: string;
  neighbor?: string;
  frames: number;
}

/** BPDU dello Spanning Tree: una voce per bridge, porta e VLAN (PVST+). */
export interface StpInfo {
  adapter?: string;
  format: 'ieee' | 'pvst';
  protocol: string;
  vlan?: number;
  rootPriority: number;
  rootSysIdExt: number;
  rootMac: string;
  rootPathCost: number;
  bridgePriority: number;
  bridgeSysIdExt: number;
  bridgeMac: string;
  portPriority: number;
  portNumber: number;
  portRole?: string;
  topologyChange?: boolean;
  messageAge: number;
  maxAge: number;
  helloTime: number;
  forwardDelay: number;
  frames: number;
}

/** Sottoreti di Active Directory: ok | nodomain | unreachable | denied | error. */
export interface ADSubnets {
  read: 'ok' | 'nodomain' | 'unreachable' | 'denied' | 'error';
  subnets?: { prefix: string; site?: string }[];
  error?: string;
}

/** Stato di una sezione della lettura SNMP. */
export interface SnmpStatus {
  state: 'ok' | 'partial' | 'absent' | 'error' | 'skipped' | '';
  rows: number;
  source?: string;
  note?: string;
}

/**
 * Lettura SNMP in sola lettura di uno switch o di un router. Le credenziali
 * non fanno mai parte del risultato; sysContact e sysLocation non si leggono.
 */
export interface SnmpResult {
  target: string;
  version: '2c' | '3';
  startedAt: string;
  durationMs: number;
  requests: number;
  stopped?: string;
  warnings?: string[];
  /** Il tecnico ha usato una community predefinita ("public" o "private"). */
  defaultCommunity?: boolean;
  system?: { descr?: string; objectId?: string; name?: string; uptimeSec?: number; chassisId?: string };
  interfaces: {
    index: number;
    name?: string;
    descr?: string;
    type?: number;
    vlanId?: number;
    ips: { ip: string; mask?: string; prefix: number; subnet?: string }[];
  }[];
  vlans: { id: number; name?: string; state?: string }[];
  lldpNeighbors: {
    localPortNum: number;
    localPort?: string;
    chassisId?: string;
    chassisIdType?: string;
    portId?: string;
    portIdType?: string;
    sysName?: string;
    capsEnabled?: string[];
    mgmtIp?: string;
  }[];
  /** Righe della tabella ARP; vendor è il produttore dal prefisso del MAC. */
  arp: { ifIndex: number; ip: string; mac: string; vendor?: string }[];
  fdb: { mac: string; port?: string; bridgePort: number; ifIndex?: number; fdbId?: number }[];
  sections: {
    system: SnmpStatus;
    interfaces: SnmpStatus;
    vlans: SnmpStatus;
    lldp: SnmpStatus;
    arp: SnmpStatus;
    fdb: SnmpStatus;
  };
}

// ---------- Computer ----------

export interface PcData {
  os?: PcOs;
  cpu?: PcCpu;
  memory?: PcMemory;
  gpus?: PcGpu[];
  disks?: PhysicalDisk[];
  volumes?: Volume[];
  battery?: Battery;
  power?: PowerInfo;
  startup?: StartupItem[];
  processes?: ProcessInfo[];
  /**
   * Eventi rilevanti del registro di sistema degli ultimi `eventsDays` giorni.
   * `eventsDays` assente = registro non letto; presente senza eventi = nessun
   * evento nel periodo.
   */
  events?: EventGroup[];
  eventsDays?: number;
  /** null = Centro sicurezza non leggibile; [] = nessun prodotto registrato. */
  antivirus?: AvProduct[] | null;
  /** Stato di Microsoft Defender (assente se non leggibile). */
  defender?: DefenderInfo;
  /** Cronologia delle minacce di Defender: null = non letta, [] = nessuna. */
  threats?: Threat[] | null;
  updates?: UpdateInfo;
  /** Scheda tecnica (processore, scheda madre, memoria, firmware), come in CPU-Z. */
  hardware?: Hardware;
  bench?: BenchData;
  /** Che cosa occupa spazio, un rapporto per unità: su richiesta, unito dall'interfaccia come i test di velocità. */
  space?: SpaceReport[];
  /** Schermate blu lette dai file di Windows (minidump) e impostazioni dei dump; assente se non lette. */
  crashes?: CrashData;
  /** Dispositivi e driver, come Gestione dispositivi; assente se non letti. */
  devices?: DevicesData;
  /** Durata di avvio e spegnimento misurata da Windows; assente se non letta. */
  boot?: BootPerf;
  /** Programmi che si sono chiusi da soli o bloccati; assente se non letti. */
  apps?: AppFailures;
  /** Indice di stabilità di Monitoraggio affidabilità; assente se non letto. */
  reliability?: Reliability;
  /** Esito di Diagnostica memoria Windows; assente se il registro non è stato letto. */
  memDiag?: MemDiagInfo;
  /** Controlli del file system degli ultimi 30 giorni: null o assente = non letti. */
  fsChecks?: FsCheck[] | null;
  /** BitLocker e crittografia del dispositivo (solo da amministratore). */
  encryption?: EncryptionInfo;
  /** Punti di ripristino, Backup e ripristino di Windows, cartelle in OneDrive. */
  backup?: BackupInfo;
  /** Account locali, senza nomi. */
  accounts?: AccountsInfo;
  /** Accesso automatico, Desktop remoto, Controllo dell'account utente, blocco dello schermo. */
  access?: AccessInfo;
  /** Stampanti e servizio di stampa. */
  printing?: PrintingInfo;
  /** Albero dei dispositivi USB (controller, hub, porte); assente se non letto. */
  usb?: UsbInfo;
  /** Processi a fine analisi, come in Process Explorer: file, firma, utente (solo la categoria), connessioni riassunte. */
  procs?: ProcessesData;
  /** Tutto ciò che si avvia da solo, come in Autoruns. */
  autoruns?: AutorunsData;
  /** Dati per i requisiti di Windows 11 che non stanno nella scheda tecnica. */
  win11?: Win11Data;
  /** Confronto del processore con l'elenco ufficiale Microsoft, letto su richiesta dal PC dell'utente. */
  win11List?: Win11CPUCheck;
  /** Limiti della raccolta (dati SMART solo da amministratore, PowerShell assente...). */
  notes?: string[];
}

/**
 * Dispositivi presenti, come Gestione dispositivi. Nessun identificativo
 * d'istanza e nessun nome scelto dall'utente: l'agente li toglie prima.
 */
export interface DevicesData {
  /** Dispositivi presenti. */
  total: number;
  /** Dispositivi con un codice di problema, compresi i disattivati (codice 22). */
  problems: number;
  /** Dispositivi presenti per classe di installazione (Net, Display...). */
  classes?: DeviceClassCount[];
  /** I dispositivi con un problema, quelli con un driver di terze parti e quelli il cui driver compare nelle schermate blu. */
  items: DeviceInfo[];
  /** Verifica delle firme del codice nel kernel; assente se Windows non la comunica. */
  codeIntegrity?: CodeIntegrity;
  /** Lettura interrotta prima della fine. */
  partial?: boolean;
}

export interface DeviceClassCount {
  class: string;
  count: number;
  problems?: number;
}

export interface DeviceInfo {
  name: string;
  class?: string;
  /** Bus che ha trovato il dispositivo: PCI, USB, ACPI, HDAUDIO, BTHENUM, SWD... */
  enumerator?: string;
  /** Solo produttore, modello e revisione: PCI\VEN_10DE&DEV_2206&SUBSYS_...&REV_A1. */
  hardwareId?: string;
  /** Codice di Gestione dispositivi (10, 28, 43...); assente se nessun problema. */
  problem?: number;
  /** NTSTATUS che accompagna il problema, come "0xC0000034". */
  problemStatus?: string;
  /** Servizio (driver) del dispositivo. */
  service?: string;
  driver?: DriverInfo;
}

export interface DriverInfo {
  provider?: string;
  version?: string;
  /** Data dichiarata dal produttore nel file INF (AAAA-MM-GG). */
  date?: string;
  /** oem42.inf per i driver di terze parti, il nome originale per quelli di Windows. */
  inf?: string;
  /** Driver incluso in Windows: la sua data (21/06/2006) non dice l'età. */
  inbox?: boolean;
  /** File del driver, solo il nome: nvlddmkm.sys. */
  file?: string;
}

/** Stato della verifica delle firme nel kernel (NtQuerySystemInformation). */
export interface CodeIntegrity {
  options: number;
  /** Windows carica in kernel solo codice firmato. */
  enabled: boolean;
  /** Modalità test: accetta driver firmati con qualunque certificato. */
  testSigning?: boolean;
  /** Debug del kernel attivo: consente codice non firmato. */
  debugMode?: boolean;
  /** Integrità della memoria (Isolamento core) attiva. */
  hvci?: boolean;
}

export interface PcOs {
  name: string;
  /** Versione commerciale, es. "24H2". */
  version?: string;
  build?: number;
  /** Revisione della build (Update Build Revision): cresce con gli aggiornamenti mensili. */
  ubr?: number;
  /** EditionID del registro, es. "Professional", "Core" (Home), "EnterpriseS" (LTSC). */
  edition?: string;
  arch?: string;
  installDate?: string;
  bootTime?: string;
  uptimeSec?: number;
  server?: boolean;
  /** Avvio rapido attivo: "Arresta il sistema" non azzera il tempo di accensione. */
  fastStartup?: boolean;
}

export interface PcCpu {
  name: string;
  cores?: number;
  threads?: number;
  maxMhz?: number;
  /** Carico medio misurato per circa un secondo e mezzo a fine analisi. */
  loadPct?: number;
}

export interface PcMemory {
  totalMB: number;
  availableMB: number;
  /** Memoria impegnata (RAM + file di paging) e suo limite. */
  commitMB?: number;
  commitLimitMB?: number;
  /** RAM installata secondo il firmware (SMBIOS): può superare totalMB, che esclude la memoria riservata. */
  installedMB?: number;
}

export interface PcGpu {
  name: string;
  driverVersion?: string;
  driverDate?: string; // AAAA-MM-GG
  vramMB?: number;
  /** Risoluzione e frequenza dello schermo collegato durante l'analisi. */
  width?: number;
  height?: number;
  refreshHz?: number;
  /** Modello del driver (D3DKMT): 2000 = WDDM 2.0, 3100 = WDDM 3.1. */
  wddm?: number;
}

/** Scheda tecnica del computer, come in CPU-Z. Nessun numero di serie. */
export interface Hardware {
  vendor?: string;
  model?: string;
  chassis?: 'desktop' | 'laptop' | 'workstation' | 'server' | 'tablet' | 'other';
  board?: HwBoard;
  cpu?: HwCpu;
  memory?: HwMemory;
  /** uefi oppure bios (avvio legacy). */
  firmware?: 'uefi' | 'bios';
  secureBoot?: boolean;
  /** Versione del TPM ("2.0", "1.2"); "" = nessun TPM; assente = non verificato. */
  tpm?: string;
  hypervisor?: boolean;
  /** Funzioni PCI che identificano il chipset (solo ID, mai ID d'istanza): il nome lo ricava il motore. */
  chipset?: PciFunc[];
  /** Schermi collegati, con la diagonale dichiarata. */
  displays?: Display[];
}

export interface PciFunc {
  vendor: string; // "8086"
  device: string; // "7A06"
  rev?: string;
  /** Classe e sottoclasse: "0601" bridge LPC/ISA, "0600" host, "0C05" SMBus. */
  class?: string;
}

export interface Display {
  /** Risoluzione in uso (desktop) in pixel. */
  width?: number;
  height?: number;
  /** Risoluzione nativa: la modalità preferita che lo schermo dichiara a Windows; assente se non letta. */
  nativeWidth?: number;
  nativeHeight?: number;
  /** Diagonale in pollici dalle dimensioni dichiarate dallo schermo; assente se non le dichiara. */
  diagonalIn?: number;
  bitsPerColor?: number;
  /** Schermo integrato (portatile, tablet, tutto in uno). */
  internal?: boolean;
}

// ---------- File, firme, processi e avvio automatico (0.14.0) ----------

/** Esito della verifica della firma Authenticode (WinVerifyTrust, senza rete). */
export type SignatureStatus =
  | 'valid'
  | 'unsigned'
  | 'tampered'
  | 'revoked'
  | 'distrusted'
  | 'expired'
  | 'untrustedRoot'
  | 'wrongUsage'
  | 'policy'
  | 'invalid'
  | 'unreadable'
  | 'unknown';

export interface FileSignature {
  status: SignatureStatus;
  /** Nome semplice del certificato del firmatario ("Microsoft Windows"). */
  signer?: string;
  /** La firma sta in un catalogo di Windows, non nel file. */
  catalog?: boolean;
  /** Firma di Microsoft per un componente suo; falso per i driver di altri produttori rifirmati da Microsoft (WHQL, attestazione). */
  microsoft?: boolean;
  /** Codice esadecimale di WinVerifyTrust quando non è 0. */
  code?: string;
}

export type FolderKind =
  | 'windows'
  | 'programFiles'
  | 'programData'
  | 'appData'
  | 'temp'
  | 'downloads'
  | 'profile'
  | 'removable'
  | 'network'
  | 'other';

export interface FileFacts {
  /** Percorso con il profilo sostituito da %USERPROFILE%. */
  path?: string;
  missing?: boolean;
  signature?: FileSignature;
  /** Dalle informazioni di versione del file: le scrive chi l'ha prodotto, non sono una prova. */
  company?: string;
  description?: string;
  version?: string;
  folder?: FolderKind;
}

export interface ProcessesData {
  at: string;
  items: ProcessDetail[];
  /** Processi che senza amministratore non si aprono nemmeno con i diritti minimi. */
  unreadable?: number;
  partial?: boolean;
  /** Le tabelle delle connessioni sono state lette. */
  connsRead?: boolean;
  elevated?: boolean;
}

export interface ProcessDetail {
  pid: number;
  parentPid?: number;
  name: string;
  /** STARNET Polaris stesso o una sua finestra WebView2: escluso dai giudizi. */
  polaris?: boolean;
  file?: FileFacts;
  owner?: 'self' | 'system' | 'other' | 'unknown';
  elevated?: boolean;
  arch?: 'x64' | 'x86' | 'arm64' | 'arm' | 'x64-on-arm64';
  started?: string;
  /** 'none': non apribile senza amministratore. */
  access?: 'none';
  services?: string[];
  memoryMB?: number;
  cpuPct?: number;
  listen?: ListenPort[];
  conns?: ConnSummary;
}

export interface ListenPort {
  proto: 'tcp' | 'udp';
  port: number;
  /** all = tutte le interfacce, local = solo questo PC, specific = un indirizzo della rete. */
  scope: 'all' | 'local' | 'specific';
  ipv6?: boolean;
}

/** Connessioni TCP per destinazione: nessun indirizzo remoto, per la privacy. */
export interface ConnSummary {
  local?: number;
  lan?: number;
  internet?: number;
  remotePorts?: { port: number; count: number }[];
}

export type AutorunCategory =
  | 'logon'
  | 'tasks'
  | 'services'
  | 'drivers'
  | 'wmi'
  | 'browser'
  | 'winlogon'
  | 'hijacks'
  | 'lsa'
  | 'print'
  | 'network';

export interface AutorunsData {
  entries: AutorunEntry[];
  /** Per categoria: totale e quante sono di Microsoft (non elencate). */
  counts?: Partial<Record<AutorunCategory, { total: number; microsoft?: number }>>;
  /** Categorie lette solo in parte o per niente per i permessi. */
  denied?: AutorunCategory[];
  partial?: boolean;
  elevated?: boolean;
}

export interface AutorunEntry {
  category: AutorunCategory;
  kind?: string;
  scope?: 'machine' | 'machine32' | 'user';
  name: string;
  location?: string;
  command?: string;
  file?: FileFacts;
  /** File eseguito da un programma di sistema per conto della voce (rundll32 x.dll, powershell -File x.ps1, wscript x.vbs). */
  target?: FileFacts;
  enabled: boolean;
  // attività pianificate
  triggers?: ('logon' | 'boot' | 'time' | 'daily' | 'weekly' | 'monthly' | 'idle' | 'event' | 'registration' | 'session' | 'other')[];
  runAs?: 'system' | 'service' | 'user' | 'group' | 'other';
  highest?: boolean;
  hidden?: boolean;
  authorMicrosoft?: boolean;
  lastRun?: string;
  lastResult?: string;
  nextRun?: string;
  // servizi e driver
  start?: 'boot' | 'system' | 'auto' | 'delayed' | 'manual' | 'disabled';
  running?: boolean;
  unquoted?: boolean;
  interceptors?: number;
  /** Account del servizio, solo la categoria; assente se non letto (mai presunto LocalSystem). */
  account?: 'system' | 'localservice' | 'networkservice' | 'user' | 'other';
  // estensioni
  browser?: 'chrome' | 'edge' | 'brave' | 'firefox';
  extId?: string;
  version?: string;
  source?: 'store' | 'policy' | 'external' | 'sideload' | 'unpacked' | 'component' | 'default' | 'other';
  profile?: number;
  allSites?: boolean;
  // WMI
  consumer?: 'commandline' | 'activescript' | 'eventlog' | 'logfile' | 'smtp' | 'other';
  bound?: boolean;
  namespace?: string;
}

export interface Win11Data {
  /** Secure Boot supportato anche se spento: si sa solo da amministratore. */
  secureBootCapable?: boolean;
  /** Versione del TPM da Tbsi_GetDeviceInfo: "2.0", "1.2", "" = nessuno. */
  tpmVersion?: string;
  /** Verdetto già calcolato da Windows Update (chiave non documentata: indizio). */
  appraiser?: { target?: string; verdict?: 'green' | 'yellow' | 'orange' | 'red' | ''; reasons?: string[]; at?: string };
}

export interface Win11CPUCheck {
  at: string;
  source: string;
  version: string;
  kind: 'model' | 'series';
  result: 'listed' | 'notListed' | 'unknown';
  match?: string;
  cpu?: string;
  rows?: number;
  error?: string;
}

export interface HwBoard {
  vendor?: string;
  product?: string;
  version?: string;
  biosVendor?: string;
  biosVersion?: string;
  biosDate?: string; // AAAA-MM-GG
}

export interface HwCpu {
  vendor?: string;
  family?: number;
  model?: number;
  stepping?: number;
  socket?: string;
  /** Frequenza esterna (BCLK) nominale dichiarata dal firmware (SMBIOS): non è misurata. */
  busMhz?: number;
  packages?: number;
  cores?: number;
  threads?: number;
  /** Core per classe di efficienza, dalla più potente: [8, 16] = 8 P e 16 E. */
  coreClasses?: number[];
  caches?: HwCache[];
  /** Estensioni del set di istruzioni ("SSE4.2", "AVX2"...). */
  features?: string[];
  /** Virtualizzazione attiva nel firmware; assente se Windows non la riporta (per esempio con Hyper-V attivo). */
  virtualization?: boolean;
}

export interface HwCache {
  level: number;
  kind: 'data' | 'instruction' | 'unified';
  sizeKB: number;
  count: number;
  ways?: number;
}

export interface HwMemory {
  slots?: number;
  maxGB?: number;
  modules?: HwModule[];
}

export interface HwModule {
  slot?: string;
  bank?: string;
  sizeGB: number;
  type?: string;
  form?: 'DIMM' | 'SODIMM';
  /** Velocità dichiarata dal modulo e velocità a cui lavora, in MT/s. */
  speedMTs?: number;
  configuredMTs?: number;
  vendor?: string;
  part?: string;
  voltageMV?: number;
}

export type DiskMedia = 'hdd' | 'ssd' | 'scm' | 'unknown';
export type DiskHealth = 'healthy' | 'warning' | 'unhealthy' | 'unknown';

export interface PhysicalDisk {
  /** Numero del disco per Windows ("0", "1"...). */
  id?: string;
  name: string;
  media: DiskMedia;
  /** Interfaccia: "NVMe", "SATA", "USB", "RAID"... */
  bus?: string;
  sizeGB: number;
  health?: DiskHealth;
  operational?: string[];
  firmware?: string;
  spindleRpm?: number;
  /** Contiene la partizione di Windows. */
  system?: boolean;
  reliability?: DiskReliability;
  /** Attributi SMART dei dischi ATA (SATA), letti dal disco come amministratore. */
  smart?: SmartAttr[];
  /** Registro di salute dei dischi NVMe (pagina 02h della specifica). */
  nvme?: NVMeHealth;
}

/**
 * Attributo SMART ATA: valore normalizzato attuale e peggiore (di solito da
 * 100 o 200 a scendere), soglia del produttore e dato grezzo a 48 bit.
 */
export interface SmartAttr {
  id: number;
  /** Bit 0: attributo di pre-guasto (il suo superamento della soglia indica un guasto imminente). */
  flags: number;
  current: number;
  worst: number;
  /** Assente se il disco non ha restituito le soglie. */
  threshold?: number;
  raw: number;
}

/** Pagina di registro "SMART / Health Information" della specifica NVMe. */
export interface NVMeHealth {
  /** Bit 0 riserva sotto soglia, 1 temperatura, 2 affidabilità degradata, 3 sola lettura, 4 backup della memoria volatile guasto, 5 memoria persistente in sola lettura. */
  criticalWarning: number;
  temperatureC?: number;
  availableSparePct: number;
  spareThresholdPct: number;
  /** Stima del produttore della durata consumata; può superare 100. */
  percentageUsed: number;
  /** Miliardi di byte. */
  dataReadGB: number;
  dataWrittenGB: number;
  powerCycles: number;
  powerOnHours: number;
  unsafeShutdowns: number;
  mediaErrors: number;
  errorLogEntries: number;
  warningTempMinutes: number;
  criticalTempMinutes: number;
}

/** Contatori di affidabilità (derivati da SMART), leggibili solo come amministratore. */
export interface DiskReliability {
  temperatureC?: number;
  temperatureMaxC?: number;
  /** Percentuale della durata nominale consumata (SSD): 0 = nuovo, 100 = durata dichiarata raggiunta. */
  wearPct?: number;
  powerOnHours?: number;
  readErrors?: number;
  readUncorrected?: number;
  writeErrors?: number;
  writeUncorrected?: number;
  startStopCycles?: number;
  loadUnloadCycles?: number;
}

export interface Volume {
  letter: string; // "C:"
  label?: string;
  fs?: string;
  kind: 'fixed' | 'removable';
  sizeGB: number;
  freeGB: number;
  system?: boolean;
  /** Disco fisico che contiene il volume (id di PhysicalDisk). */
  disk?: string;
  /** Windows controllerà il volume al prossimo avvio; assente se non verificabile. */
  dirty?: boolean;
  /** Stato del file system secondo Windows (MSFT_Volume.HealthStatus). */
  health?: 'healthy' | 'scan' | 'spotfix' | 'repair';
}

export interface Battery {
  designMWh?: number;
  fullMWh?: number;
  cycles?: number;
  chargePct?: number;
}

export type PlanKind = 'balanced' | 'high' | 'saver' | 'ultimate' | 'custom';

export interface PowerInfo {
  plan?: string;
  planKind?: PlanKind;
  onAC?: boolean;
  hasBattery?: boolean;
  batterySaver?: boolean;
}

export type StartupLocation = 'user' | 'machine' | 'machine32' | 'user-folder' | 'common-folder';

export interface StartupItem {
  name: string;
  /** Comando, con la cartella dell'utente sostituita da %USERPROFILE%. */
  command?: string;
  location: StartupLocation;
  enabled: boolean;
}

export interface ProcessInfo {
  /** Nome dell'eseguibile; i processi con lo stesso nome sono sommati. */
  name: string;
  count: number;
  cpuPct?: number;
  memoryMB: number;
}

export type EventKind =
  | 'unexpected-shutdown'
  | 'bugcheck'
  | 'disk-error'
  | 'disk-retry'
  | 'filesystem'
  | 'fs-repaired'
  | 'fs-flush'
  | 'storage-reset'
  | 'whea-fatal'
  | 'whea-corrected';

export interface EventGroup {
  kind: EventKind;
  source: string;
  id: number;
  count: number;
  /** Ultima occorrenza, ISO 8601. */
  last: string;
  /** Primo parametro dell'evento: codice di arresto, disco coinvolto. */
  detail?: string;
}

export interface AvProduct {
  name: string;
  enabled: boolean;
  upToDate?: boolean;
  source?: 'securitycenter' | 'defender';
}

/** Stato di Microsoft Defender (Get-MpComputerStatus). */
export interface DefenderInfo {
  /** normal = antivirus principale; passive = un altro antivirus è il principale. */
  mode?: 'normal' | 'passive' | 'edr' | 'other';
  enabled: boolean;
  realTime: boolean;
  tamperProtected?: boolean;
  signatureVersion?: string;
  signatureAgeDays?: number;
  signatureUpdated?: string;
  /** Assenti se la scansione non è mai stata completata. */
  quickScanAgeDays?: number;
  fullScanAgeDays?: number;
  quickScanEnd?: string;
  fullScanEnd?: string;
  engineVersion?: string;
  productVersion?: string;
}

export type ThreatSeverity = 'low' | 'moderate' | 'high' | 'severe' | 'unknown';
export type ThreatStatus = 'detected' | 'cleaned' | 'quarantined' | 'removed' | 'allowed' | 'blocked' | 'failed' | 'unknown';

/** Minaccia della cronologia di Defender: nome e stato, senza percorsi né nomi utente. */
export interface Threat {
  name: string;
  severity: ThreatSeverity;
  status: ThreatStatus;
  active?: boolean;
  detected?: string;
  changed?: string;
}

export interface UpdateInfo {
  /** Data dell'ultimo aggiornamento installato (AAAA-MM-GG). */
  lastInstalled?: string;
  lastKB?: string;
  pendingReboot: boolean;
  rebootReasons?: string[];
  /** Cronologia di Windows Update, dalla più recente: null = non letta, [] = vuota. */
  history?: UpdateEntry[] | null;
  /** Codice dell'errore se la cronologia non è stata letta, come "0x80070422". */
  historyError?: string;
  /** Ultima installazione e ultima ricerca riuscite secondo Windows Update (comprese le firme di Defender). */
  lastSuccess?: string;
  lastSearch?: string;
  service?: UpdateService;
  policy?: UpdatePolicy;
}

export interface UpdateEntry {
  title: string;
  kb?: string;
  kind: 'quality' | 'feature' | 'driver' | 'definition' | 'other';
  operation: 'install' | 'uninstall' | 'other';
  result: 'succeeded' | 'succeededWithErrors' | 'failed' | 'aborted' | 'inProgress' | 'notStarted';
  /** Codice dell'errore, come "0x800F081F". */
  hresult?: string;
  date: string;
  updateId?: string;
}

export interface ServiceState {
  start: 'auto' | 'delayed' | 'manual' | 'disabled' | 'unknown';
  running?: boolean;
}

/** Servizi di Windows Update: wuauserv, Servizio orchestratore aggiornamenti, BITS. */
export interface UpdateService {
  wu?: ServiceState;
  uso?: ServiceState;
  bits?: ServiceState;
}

/** Criteri di gruppo di Windows Update (mai l'indirizzo del server dell'organizzazione). */
export interface UpdatePolicy {
  noAutoUpdate?: boolean;
  auOptions?: number;
  /** Aggiornamenti da un server dell'organizzazione (WSUS). */
  managed?: boolean;
}

/** Esito di Diagnostica memoria Windows nell'ultimo anno. */
export interface MemDiagInfo {
  days: number;
  /** Esiti, dal più recente. */
  results: { time: string; id: number; errors?: boolean }[];
  /** Ultima volta in cui un test è stato pianificato. */
  lastScheduled?: string;
}

/** Controllo del file system: all'avvio (Wininit) o lanciato a mano (Chkdsk). */
export interface FsCheck {
  time: string;
  source: 'wininit' | 'chkdsk';
  id: number;
  drive?: string;
}

export interface BenchData {
  cpu?: CpuBench;
  /** Ultimo test per ogni unità. */
  disk?: DiskBench[];
  /** Ultimo test della RAM con Windows acceso. */
  ram?: RamTest;
}

export interface CpuBench {
  startedAt: string;
  threads: number;
  /** MB/s compressi con un thread e con tutti (punta e media finale). */
  singleMBs: number;
  multiMBs: number;
  sustainedMBs: number;
  /** MB/s secondo per secondo della fase con tutti i thread. */
  samples?: number[];
  onAC?: boolean;
  loadBeforePct?: number;
  durationMs: number;
}

/**
 * Profilo stile CrystalDiskMark. I campi seq e rnd sono le misure con una
 * sola richiesta in coda (SEQ1M Q1T1, RND4K Q1T1); quelli Q8 e Q32 le misure
 * con 8 e 32 richieste (SEQ1M Q8T1, RND4K Q32T1), assenti nei risultati delle
 * versioni precedenti alla 0.6.
 */
export interface DiskBench {
  startedAt: string;
  drive: string;
  fileMB: number;
  seqReadMBs: number;
  seqWriteMBs: number;
  rndReadMBs: number;
  rndReadIops: number;
  rndWriteMBs: number;
  rndWriteIops: number;
  seqQ8ReadMBs?: number;
  seqQ8WriteMBs?: number;
  rndQ32ReadMBs?: number;
  rndQ32ReadIops?: number;
  rndQ32WriteMBs?: number;
  rndQ32WriteIops?: number;
  durationMs: number;
  note?: string;
}

// ---------- Il telefono ----------

/** Quello che Android concede a ogni app, senza permessi: niente numeri di serie, niente elenco delle app. Una parte non letta manca. */
export interface PhoneData {
  /** Memoria interna in GB da un miliardo di byte; il libero comprende la cache che Android può svuotare da solo. */
  storage?: { totalGB: number; freeGB: number };
  battery?: {
    levelPct: number;
    status?: 'charging' | 'discharging' | 'not-charging' | 'full';
    /** Assente = nessun caricatore. */
    plugged?: 'ac' | 'usb' | 'wireless' | 'dock';
    health?: 'good' | 'overheat' | 'dead' | 'overvoltage' | 'failure' | 'cold';
    tempC?: number;
    voltageV?: number;
    /** Ricariche complete, da Android 14. */
    cycles?: number;
    /** Quanta carica c'è adesso, secondo il telefono. */
    chargeMAh?: number;
    fullInMin?: number;
  };
  memory?: { totalMB: number; availableMB: number; /** Android sta già chiudendo le app. */ low?: boolean };
  system?: {
    /** Quanto Android sta frenando il telefono per il calore, da 0 (niente, o il telefono non lo dice) a 6 (si spegne). */
    thermal: number;
    powerSave: boolean;
    /** Data delle correzioni di sicurezza, AAAA-MM-GG. */
    patch?: string;
    uptimeSec?: number;
    /** PIN, segno o password. */
    screenLock: boolean;
    cores?: number;
    chip?: string;
  };
}

// ---------- Risultato dell'analisi ----------

export type Severity = 'ok' | 'info' | 'warn' | 'crit' | 'unknown';
export type Category = 'wifi' | 'lan' | 'internet' | 'dns' | 'router' | 'security' | 'infra' | 'pc' | 'phone';

export interface Finding {
  /** Identificativo stabile, es. "wifi.rssi" o "router.port.23". */
  id: string;
  /** Chiave della voce di knowledge base che spiega il valore. */
  metric: string;
  category: Category;
  title: string;
  /** Valore leggibile, es. "-67 dBm". */
  value: string;
  severity: Severity;
  /** Cosa significa *questo* valore, nel contesto della rete misurata. */
  verdict: string;
  /** Azioni correttive suggerite (chiavi del catalogo azioni). */
  actions: string[];
  /** Dati numerici utili ai grafici. */
  numeric?: number;
}

/**
 * Un passo di un'azione, con la guida per farlo davvero sul PC. Una stringa è
 * un passo semplice, uguale su ogni Windows e senza scorciatoie.
 */
export interface ActionStep {
  /**
   * Che cosa fare, con i nomi di menu e pulsanti come li mostra Windows 11 in
   * italiano (tra virgolette), o il testo valido per entrambe le versioni.
   */
  text: string;
  /** Lo stesso passo su Windows 10, quando percorso o nomi sono diversi. */
  win10?: string;
  /**
   * Dove Polaris porta con un clic: l'identificativo di uno strumento o di una
   * pagina delle Impostazioni di Windows (lista bianca dell'agente, vedi
   * tools.ts) oppure "router-panel" per il pannello del router analizzato.
   */
  open?: string;
  /**
   * Comando da scrivere nel Terminale, che Polaris mostra con il pulsante per
   * copiarlo: non lo esegue mai da solo.
   */
  cmd?: string;
  /** Il passo chiede i permessi di amministratore. */
  admin?: boolean;
  /** Dove si fa il passo, se non su questo PC: sul router o su un altro dispositivo. */
  where?: 'router' | 'device';
  /** Il passo vale solo per una versione di Windows: sull'altra non si mostra. */
  only?: 10 | 11;
}

export type Step = string | ActionStep;

export interface Action {
  id: string;
  title: string;
  why: string;
  steps: Step[];
  /** Come capire, alla fine, che ha funzionato (di solito con una nuova analisi). */
  check?: string;
  effort: 'facile' | 'media' | 'avanzata';
  impact: 'alto' | 'medio' | 'basso';
}

export interface PlanItem {
  action: Action;
  /** Gravità più alta tra i problemi che l'azione risolve. */
  severity: Severity;
  findings: string[];
  priority: number;
}

export interface CategoryScore {
  category: Category;
  label: string;
  score: number | null; // null = niente da valutare
  worst: Severity;
  counts: Record<Severity, number>;
}

export interface ChannelScore {
  channel: number;
  /** Etichetta del blocco, es. "36-48" per i blocchi da 80 MHz a 5 GHz. */
  label: string;
  /** Interferenza stimata 0-100 (0 = canale libero). */
  load: number;
  networks: number;
  dfs?: boolean;
}

export interface ChannelAdvice {
  band: Band;
  current?: number;
  recommended?: number;
  scores: ChannelScore[];
  note: string;
}

export interface Analysis {
  engineVersion: string;
  score: number;
  grade: 'ottima' | 'buona' | 'discreta' | 'critica';
  /** La rete da controllare non si è vista, o solo in parte (telefono senza Wi-Fi, dati mobili, VPN, pagina di accesso): «score» e «grade» non si mostrano. */
  senzaVoto?: true;
  headline: string;
  categories: CategoryScore[];
  findings: Finding[];
  plan: PlanItem[];
  channels: ChannelAdvice[];
}

/**
 * Che cosa occupa spazio su un'unità, come WizTree. "alloc" è lo spazio
 * occupato sul disco (i file solo online valgono zero, i collegamenti fisici
 * si contano una volta), "size" la dimensione dei dati. Percorsi senza nomi
 * utente (%USERPROFILE%, ‹utente N›).
 */
export interface SpaceReport {
  root: string;
  drive: string;
  fs?: string;
  totalBytes: number;
  freeBytes: number;
  allocBytes: number;
  sizeBytes: number;
  files: number;
  dirs: number;
  /** Cartelle non leggibili con i permessi di chi usa Polaris. */
  denied?: number;
  deniedPaths?: string[];
  /** Cartelle non lette per errori del disco o del file system (non per i permessi). */
  errors?: number;
  /** File solo online (OneDrive e simili): non occupano spazio sul disco. */
  cloudFiles?: number;
  cloudBytes?: number;
  /** Spazio non contato due volte grazie ai collegamenti fisici. */
  linkedBytes?: number;
  tree?: SpaceNode;
  topFiles?: SpaceFile[];
  types?: SpaceType[];
  categories?: SpaceType[];
  hints?: SpaceHint[];
  startedAt: string;
  durationMs: number;
  /** Analisi interrotta prima della fine. */
  partial?: boolean;
}

export interface SpaceNode {
  id: number;
  name: string;
  path: string;
  alloc: number;
  size: number;
  files: number;
  dirs?: number;
  ownAlloc?: number;
  ownFiles?: number;
  denied?: boolean;
  children?: SpaceNode[];
  /** Sottocartelle non mostrate una per una. */
  more?: { dirs: number; alloc: number };
}

export interface SpaceFile {
  /** Serve ad aprirne la cartella con l'agente. */
  id: number;
  path: string;
  alloc: number;
  size: number;
  modified?: string;
  cloud?: boolean;
}

/** Per estensione (".mp4") o per categoria (video, image, audio, document, archive, program, virtualdisk, system, other). */
export interface SpaceType {
  id: string;
  alloc: number;
  files: number;
}

/** Cartella o file noto; significato e consigli sono nel catalogo SPACE_HINTS (engine/space.ts). */
export interface SpaceHint {
  id: string;
  path?: string;
  alloc: number;
  files?: number;
  nodeId?: number;
}

// ---------------------------------------------------------------- Schermate blu

/**
 * Schermate blu (arresti di sistema, "bug check") lette dai file che Windows
 * salva: minidump della cartella di CrashControl e intestazione di
 * MEMORY.DMP. Dei driver solo i nomi dei file; nessun percorso, nessun nome
 * di processo.
 */
export interface CrashData {
  readAt: string;
  settings?: CrashSettings;
  /** Cartella dei minidump: ok | missing (nessun arresto salvato) | denied (serve l'amministratore) | error. */
  folder?: 'ok' | 'missing' | 'denied' | 'error';
  /** Cartella o file non leggibili con i permessi di chi usa Polaris. */
  needsAdmin?: boolean;
  /** File .dmp nella cartella; `dumps` ne contiene al massimo 50, i più recenti prima. */
  total: number;
  dumps: CrashDump[];
  /** Intestazione di MEMORY.DMP, se il file esiste. */
  memoryDump?: CrashDump;
  /** Lettura interrotta prima della fine (tempo scaduto); senza `folder` non è arrivata alla cartella dei minidump. */
  partial?: boolean;
}

/** Valori di HKLM\SYSTEM\CurrentControlSet\Control\CrashControl, letti senza modificarli. */
export interface CrashSettings {
  /** CrashDumpEnabled: 0 nessun file, 1 completo (memoria attiva con filterPages), 2 kernel, 3 piccolo (minidump), 7 automatico. */
  dumpEnabled?: number;
  filterPages?: boolean;
  /** Come nel registro (%SystemRoot%\Minidump), con la cartella dell'utente sostituita da %USERPROFILE%. */
  minidumpDir?: string;
  dumpFile?: string;
  autoReboot?: boolean;
  overwrite?: boolean;
  logEvent?: boolean;
}

export type CrashDumpType = 'triage' | 'kernel' | 'full' | 'header' | 'bitmap-full' | 'bitmap-kernel' | 'automatic' | 'kernel-user' | 'unknown';

export interface CrashDump {
  /** Solo il nome del file. */
  file: string;
  size: number;
  /** Data del file, ISO 8601. */
  modified?: string;
  /** Ora dell'arresto scritta nel file (UTC); assente se non scritta. */
  time?: string;
  /** Esadecimale, "0x000000d1"; assente se non scritto nel file. */
  code?: string;
  /** P1..P4 in esadecimale ("" se non scritto): i valori a 64 bit superano gli interi esatti di JavaScript. */
  params?: string[];
  bits?: 32 | 64;
  machine?: string;
  /** Build di base di Windows (senza la revisione mensile). */
  build?: number;
  processors?: number;
  dumpType?: CrashDumpType;
  /** Driver caricati elencati nel minidump. */
  drivers?: number;
  /** Driver indicato come probabile causa: un indizio. */
  probable?: CrashCulprit;
  /** Moduli non del kernel trovati nello stack salvato, in ordine (al massimo 6). */
  stack?: string[];
  /** Perché ci sono solo i dati dell'intestazione: not-triage | 32bit | too-large | inconsistent. */
  limited?: 'not-triage' | '32bit' | 'too-large' | 'inconsistent';
  /** File non letto (per esempio senza amministratore). */
  error?: string;
}

/** Driver indicato: dall'indirizzo nel parametro documentato del codice (param) o dal primo modulo non del kernel nello stack salvato (stack). */
export interface CrashCulprit {
  driver: string;
  method: 'param' | 'stack';
  param?: number;
  offset?: string;
  /** Il driver era già stato scaricato al momento dell'arresto. */
  unloaded?: boolean;
}

/** Avvii e spegnimenti misurati da Windows (registro Diagnostics-Performance). */
export interface BootPerf {
  /** Giorni letti. */
  days: number;
  /** Stato del registro: ok | denied (serve l'amministratore) | missing (registro assente) | error. */
  channel: 'ok' | 'denied' | 'missing' | 'error';
  /** Ultimo tempo del firmware prima di Windows (FwPOSTTime, "Ultimo tempo BIOS" di Gestione attività), in ms. */
  firmwareMs?: number;
  /** Avvii misurati (evento 100), il più recente prima. */
  boots: BootRecord[];
  /** Componenti segnalati come lenti all'avvio (101-110) o allo spegnimento (201-203). */
  slow?: BootSlow[];
  /** Spegnimenti misurati (evento 200), il più recente prima. */
  shutdowns?: ShutdownRecord[];
}

export interface BootRecord {
  time: string;
  totalMs: number;
  /** Dall'avvio di Windows al desktop. */
  mainPathMs?: number;
  /** Dal desktop al sistema pronto: il tempo dei programmi all'avvio. */
  postBootMs?: number;
  startupApps?: number;
  degraded?: boolean;
  /** Riavvio dopo un aggiornamento: più lento del normale. */
  afterUpdate?: boolean;
}

export interface BootSlow {
  phase: 'boot' | 'shutdown';
  kind: 'app' | 'driver' | 'service' | 'core' | 'prefetch' | 'policy' | 'device' | 'session';
  /** Nome del file o del servizio, mai il percorso. */
  name: string;
  friendly?: string;
  version?: string;
  totalMs: number;
  degradationMs: number;
  count: number;
  last: string;
}

export interface ShutdownRecord {
  time: string;
  totalMs: number;
  degraded?: boolean;
}

/** Arresti (evento 1000) e blocchi (1002) dei programmi e rapporti di Segnalazione errori (1001). */
export interface AppFailures {
  days: number;
  channel: 'ok' | 'denied' | 'error';
  crashes: number;
  hangs: number;
  /** Raggruppati per programma, dal più frequente. */
  apps: AppFailure[];
  reports?: WerReport[];
  wer?: WerSettings;
}

export interface AppFailure {
  /** Nome del file eseguibile. */
  app: string;
  version?: string;
  crashes: number;
  hangs: number;
  last: string;
  /** Moduli in errore (nome del file) e codici di eccezione, i più frequenti. */
  modules?: NameCount[];
  exceptions?: NameCount[];
  /** App dello Store o pacchettizzata. */
  store?: boolean;
  /** Eseguibile nella cartella di un utente. */
  userFolder?: boolean;
  /** Eseguibile di Windows. */
  system?: boolean;
}

export interface NameCount {
  name: string;
  count: number;
}

export interface WerReport {
  /** APPCRASH, APPHANG, BlueScreen, LiveKernelEvent... */
  event: string;
  count: number;
  last: string;
}

/** Impostazioni di Segnalazione errori Windows, lette senza modificarle. */
export interface WerSettings {
  disabled?: boolean;
  dontShowUI?: boolean;
  loggingDisabled?: boolean;
  /** Almeno un valore viene dai criteri di gruppo. */
  policy?: boolean;
  /** Windows salva una copia della memoria dei programmi che si chiudono. */
  localDumps?: boolean;
  corporateServer?: boolean;
}

/** Indice di stabilità di Monitoraggio affidabilità e i suoi record raggruppati. */
export interface Reliability {
  available: boolean;
  /** Perché manca: no-data | disabled | error. */
  reason?: 'no-data' | 'disabled' | 'error';
  /** Ultimo valore, da 1 a 10. */
  index?: number;
  indexAt?: string;
  /** Un valore al giorno (l'ultimo), al massimo 30 giorni. */
  series?: { date: string; index: number }[];
  records?: ReliabilityGroup[];
  /** Valore WMIEnable del registro; assente se non c'è. */
  wmiEnabled?: boolean;
}

export interface ReliabilityGroup {
  /** Classificazione di Polaris. */
  category: 'app-crash' | 'app-hang' | 'windows-failure' | 'shutdown' | 'install-failed' | 'update-failed' | 'install' | 'update' | 'other';
  source: string;
  id: number;
  product?: string;
  count: number;
  last: string;
}

/** Cifratura dei volumi (Win32_EncryptableVolume). Mai la chiave di ripristino. */
export interface EncryptionInfo {
  /** ok | denied (serve l'amministratore) | absent (BitLocker non presente) | error. */
  read: 'ok' | 'denied' | 'absent' | 'error';
  /** La crittografia automatica del dispositivo è impedita (PreventDeviceEncryption). */
  preventAuto?: boolean;
  volumes?: EncVolume[];
}

export interface EncVolume {
  letter: string;
  kind: 'os' | 'fixed' | 'removable' | 'unknown';
  conversion: 'decrypted' | 'encrypted' | 'encrypting' | 'decrypting' | 'encrypt-paused' | 'decrypt-paused' | 'unknown';
  percent?: number;
  usedSpaceOnly?: boolean;
  protection: 'on' | 'off' | 'unknown';
  locked?: boolean;
  method?: string;
  /** Tipi di protezione della chiave; null = non letti, [] = nessuno (chiave in chiaro). */
  protectors: string[] | null;
  suspendCount?: number;
  /** Primi 8 caratteri dell'identificativo della chiave di ripristino. */
  recoveryKeyId?: string;
}

export interface BackupInfo {
  restorePoints?: RestorePoints;
  imageBackup?: ImageBackupInfo;
  /** Cartelle Desktop, Documenti e Immagini dentro la cartella di OneDrive. */
  oneDrive?: ('desktop' | 'documents' | 'pictures')[];
}

export interface RestorePoints {
  read: 'ok' | 'denied' | 'unsupported' | 'error';
  disabledByPolicy?: boolean;
  count: number;
  newest?: string;
  newestType?: 'app-install' | 'app-uninstall' | 'driver-install' | 'settings' | 'cancelled' | 'windows-update' | 'other';
  oldest?: string;
}

/** Backup e ripristino di Windows (Windows 7), dagli eventi degli ultimi `days` giorni. */
export interface ImageBackupInfo {
  read: 'ok' | 'denied' | 'error';
  days: number;
  lastSuccess?: string;
  lastFailure?: string;
  failureId?: number;
  failures?: number;
}

export interface AccountsInfo {
  /** null = non letti. */
  local: LocalAccount[] | null;
  admins?: { members: number; localEnabled: number; other?: number };
  currentIsAdmin?: boolean;
}

export interface LocalAccount {
  rid: number;
  kind: 'builtin-admin' | 'guest' | 'default' | 'wdag' | 'user';
  enabled: boolean;
  admin?: boolean;
  current?: boolean;
  /** Windows non richiede una password: non vuol dire che sia vuota. */
  passwordNotRequired?: boolean;
  passwordNeverExpires?: boolean;
  lockedOut?: boolean;
}

export interface AccessInfo {
  autologon?: { enabled: boolean; passwordInRegistry?: boolean };
  rdp?: { enabled: boolean; byPolicy?: boolean; nla: boolean; port?: number };
  uac?: { enabled: boolean; consentAdmin: number; secureDesktop: boolean };
  lock?: { inactivitySec?: number; saverActive?: boolean; saverSecure?: boolean; saverSec?: number };
}

export interface PrintingInfo {
  spooler?: ServiceState;
  /** null = non lette (servizio di stampa fermo). */
  printers: Printer[] | null;
  /** Stampanti condivise da altri computer. */
  connections?: number;
}

export interface Printer {
  name: string;
  kind: 'tcp' | 'wsd' | 'usb' | 'virtual' | 'other';
  default?: boolean;
  shared?: boolean;
  port?: string;
  driver?: string;
  status?: number;
  flags?: string[];
  workOffline?: boolean;
  jobs: number;
  stuck?: number;
  jobErrors?: number;
  oldestMin?: number;
}

/** Esito del test della RAM con Windows acceso: vale solo per la memoria libera provata. */
export interface RamTest {
  startedAt: string;
  durationMs: number;
  preset: 'quick' | 'standard' | 'long';
  plannedSec: number;
  stop: 'completed' | 'time' | 'cancelled' | 'low-memory';
  totalMB: number;
  availableMB: number;
  testedMB: number;
  /** Parte tenuta bloccata in RAM: il resto può essere finito su disco o compresso. */
  lockedMB: number;
  threads: number;
  /** Passaggi completi. */
  passes: number;
  /** Velocità media di scrittura e lettura, solo indicativa. */
  mbs?: number;
  tests: { name: string; runs: number; errors: number }[];
  errors: number;
  errorSamples?: { test: string; pass: number; offsetMB: number; expected: string; actual: string }[];
  badBits?: string;
  onAC?: boolean;
  note?: string;
}

/** Albero dei dispositivi USB, come UsbTreeView. Mai numeri di serie né identificativi di istanza. */
export interface UsbInfo {
  /** ok | none (nessun controller USB, per esempio in una macchina virtuale) | error */
  read: 'ok' | 'none' | 'error';
  controllers: UsbController[];
  partial?: boolean;
}

export interface UsbController {
  name: string;
  /** xhci (USB 3 e successivi) | ehci (USB 2) | ohci | uhci (USB 1) | other */
  kind: string;
  problem?: number;
  hub?: UsbHub;
}

/** Un hub: in ports solo le porte con un dispositivo o con un errore. */
export interface UsbHub {
  /** root | usb2 | usb3; assente se Windows non lo dice */
  kind?: string;
  portCount: number;
  busPowered?: boolean;
  ports: UsbPort[];
}

export type UsbPortStatus =
  | 'ok'
  | 'failed-enumeration'
  | 'general-failure'
  | 'overcurrent'
  | 'not-enough-power'
  | 'not-enough-bandwidth'
  | 'nested-too-deeply'
  | 'legacy-hub'
  | 'enumerating'
  | 'reset'
  | 'unknown';

export interface UsbPort {
  index: number;
  status: UsbPortStatus;
  /** la porta supporta USB 3; assente se non noto */
  usb3?: boolean;
  /** la porta è accessibile dall'esterno; assente se non noto */
  visible?: boolean;
  typeC?: boolean;
  /** condivide il connettore con una porta dell'altro protocollo (USB 2 e USB 3) */
  companion?: boolean;
  device?: UsbDevice;
}

export type UsbSpeed = 'low' | 'full' | 'high' | 'super' | 'super-plus' | '';

export interface UsbDevice {
  name: string;
  vid: string;
  pid: string;
  /** storage | phone | printer | network | camera | audio | bluetooth | smartcard | input | serial | hub | other */
  kind: string;
  /** versione dichiarata dal dispositivo (bcdUSB) */
  usb?: string;
  speed: UsbSpeed;
  canSuper?: boolean;
  canSuperPlus?: boolean;
  problem?: number;
  hub?: UsbHub;
}
