import { secLabel } from './analyze';
import {
  SURVEY_CRIT_DBM, SURVEY_GREAT_DBM, SURVEY_INFO_DBM, SURVEY_JITTER_CRIT, SURVEY_JITTER_WARN, SURVEY_LOSS_CRIT, SURVEY_LOSS_WARN, SURVEY_OK_DBM, SURVEY_RTT_CRIT, SURVEY_RTT_WARN,
  SURVEY_STICKY_DB,
} from './survey';
import type { Band, Bss, WifiSecurity } from './types';
import { adviseChannels, cochannel, qualityToDbm, siblingOf } from './wifi';

// Il Wi-Fi in diretta: entra una lettura al secondo, escono le quattro risposte coi loro valori e una frase. Funzioni pure.
// Soglie e regole: docs/superpowers/specs/2026-12-22-wifi-in-diretta-design.md, §6.3 e §6.4.
// Non passa da index.ts né da global.ts: la diretta la vede solo la pagina, engine.js non la contiene.

/** Un secondo di Wi-Fi, come lo manda l'agente. Il tipo gemello è Lettura in windows/internal/diretta/diretta.go: si cambiano insieme. */
export interface LetturaWifi {
  /** Da 1, sempre in salita. */
  n: number;
  /** Millisecondi dal 1970. */
  quando: number;
  collegato: boolean;
  ssid?: string;
  bssid?: string;
  phy?: string;
  banda?: Band;
  canale?: number;
  rssiDbm?: number;
  /** 0-100: serve se la scheda non dà i dBm. */
  qualita?: number;
  rxMbps?: number;
  txMbps?: number;
  /** Le prove verso il router arrivate in questo secondo, in millisecondi; null = senza risposta. */
  ping: (number | null)[];
  /** Perché il router non si misura. */
  pingNo?: string;
  /** Contatori della scheda: valgono le differenze. */
  trasmessi?: number;
  ripetuti?: number;
  /** Disconnessioni segnalate da Windows dopo la lettura di prima. */
  cadute?: number;
  /** Windows cercava le reti: i tempi si allungano. */
  cerca?: boolean;
  errore?: string;
}

/** `info` è una nota, non un avviso: la stella resta a posto. */
export type GiudizioVivo = 'niente' | 'ok' | 'info' | 'attenzione' | 'problema';
type Gradino = [parola: string, tono: GiudizioVivo];

/** I gradini vanno dal migliore al peggiore. `su`: più alto è meglio. */
export interface ScalaViva {
  da: number;
  a: number;
  su?: boolean;
  unita: string;
  g: [limite: number, parola: string, tono: GiudizioVivo][];
}

export interface ValoreVivo {
  id: string;
  nome: string;
  /** Come si scrive; vuoto se manca, e allora `perche` dice il motivo. */
  numero: string;
  unita: string;
  tono: GiudizioVivo;
  parola: string;
  /** Che cos'è, con le parole di tutti. */
  che: string;
  /** Che cosa fare: solo se non va. */
  fare: string;
  /** Da dove viene. */
  da: string;
  v?: number;
  perche?: string;
}

export interface RispostaViva {
  tono: GiudizioVivo;
  titolo: string;
  sotto: string;
  breve: string;
  valori: ValoreVivo[];
}

/** Che cosa succede, perché, che cosa fare. */
export interface FraseViva {
  id: string;
  tono: GiudizioVivo;
  frase: string;
  perche: string;
  fare: string;
  /** Un fatto si dice subito; una causa deve reggere due letture. */
  fatto?: boolean;
  /** La frase com'era quando è cambiato l'argomento o la gravità: chi la ascolta non la risente a ogni numero. */
  detta?: string;
}

/** Quello che si sa adesso: il secondo di adesso, gli ultimi 15 per il router, l'ultimo elenco delle reti. */
export interface Campione {
  collegato: boolean;
  /** dBm; a PC scollegato, gli ultimi letti. */
  rssi: number;
  /** I dBm vengono dalla qualità detta da Windows. */
  stimato?: boolean;
  rx?: number;
  tx?: number;
  risposta?: number;
  varia?: number;
  persi?: number;
  /** Se ne è persa una sola: può capitare. */
  unaSola?: boolean;
  ripetuti?: number;
  banda?: Band;
  canale?: number;
  largo?: number;
  ap: string;
  /** dBm del più forte tra gli altri access point della stessa rete e banda. */
  migliore?: number;
  mia?: Bss;
  reti?: readonly Bss[];
  /** Le reti forti che si sovrappongono alla propria, dalla più forte. */
  vicini?: Bss[];
  occupato?: number;
  dispositivi?: number;
  /** Dove spostare l'access point, se è affollato. */
  consiglio?: string;
  sicurezza?: WifiSecurity;
  /** Perché un valore manca. */
  no: { persi?: string; ripetuti?: string; reti?: string; mia?: string };
  // Li misura solo il sensore.
  rumore?: number;
  annunci?: number;
  ordini?: number;
}

/** Un secondo, per le frasi che guardano indietro. */
export interface Passo {
  collegato: boolean;
  rssi: number;
  rumore?: number;
  /** Caduto e tornato in meno di tre letture: lo sa solo Windows. */
  attimo?: boolean;
  passaggio?: { banda?: [Band, Band]; da?: string; a?: string; db?: number; ritardo?: 'persa' | 'tardi' };
}

interface AccessPoint {
  bssid?: string;
  banda?: Band;
  nome: string;
}
/** `volte`: da quante letture di fila è diverso da quello che si dice; `da`: da quando lo si dice. */
interface Tenuta {
  volte: number;
  da: number;
}
interface Memoria {
  ssid?: string;
  /** La prima lettura di questa rete, e la prima in cui il suo router ha risposto. */
  da: number;
  rispose?: number;
  /** Gli access point nell'ordine in cui si sono incontrati, e quello in uso. */
  ap: AccessPoint[];
  ora?: AccessPoint & { rssi: number };
  /** Windows ha segnalato una disconnessione dopo l'ultima lettura collegata. */
  avviso?: boolean;
  passi: Passo[];
  tenute: Tenuta[];
}
export interface MomentoVivo {
  /** L'ora della lettura, in millisecondi dal 1970. */
  quando: number;
  c: Campione;
  /** Nell'ordine delle stelle: Segnale, Canale, Velocità, Protezione. */
  risposte: RispostaViva[];
  frase: FraseViva;
  memoria: Memoria;
}

/** Oltre, l'elenco delle reti è vecchio e non si giudica più. */
const VECCHIO_MS = 90_000;
/** Due letture più lontane di così non sono di seguito: che cosa è successo in mezzo non si sa. */
export const SEGUITO_MS = 5000;
/** Sotto, una caduta può essere la distanza. */
const LIMITE = SURVEY_INFO_DBM;
const APPENA = 'la misura è appena partita', CERCO = 'sto cercando le reti', ZITTO = 'il router non risponde ai ping';
const PROVE = 'cinque prove al secondo verso il router';

export const SCALE: Record<string, ScalaViva> = {
  segnale: { da: -90, a: -40, su: true, unita: 'dBm', g: [[SURVEY_GREAT_DBM, 'ottimo', 'ok'], [SURVEY_OK_DBM, 'buono', 'ok'], [SURVEY_INFO_DBM, 'sufficiente', 'info'], [SURVEY_CRIT_DBM, 'debole', 'attenzione'], [-Infinity, 'molto debole', 'problema']] },
  rumore: { da: -100, a: -70, unita: 'dBm', g: [[-92, 'basso', 'ok'], [-85, 'un po’ alto', 'attenzione'], [Infinity, 'alto', 'problema']] },
  margine: { da: 0, a: 50, su: true, unita: 'dB', g: [[25, 'largo', 'ok'], [20, 'al limite', 'info'], [10, 'stretto', 'attenzione'], [-Infinity, 'quasi nullo', 'problema']] },
  occupato: { da: 0, a: 100, unita: '%', g: [[40, 'scorrevole', 'ok'], [70, 'trafficato', 'attenzione'], [Infinity, 'intasato', 'problema']] },
  velocita: { da: 0, a: 900, su: true, unita: 'Mbit/s', g: [[400, 'alta', 'ok'], [144, 'adeguata', 'ok'], [54, 'limitata', 'attenzione'], [-Infinity, 'molto bassa', 'problema']] },
  risposta: { da: 0, a: 80, unita: 'ms', g: [[SURVEY_RTT_WARN, 'pronta', 'ok'], [SURVEY_RTT_CRIT, 'lenta', 'attenzione'], [Infinity, 'molto lenta', 'problema']] },
  varia: { da: 0, a: 50, unita: 'ms', g: [[SURVEY_JITTER_WARN - 0.01, 'regolari', 'ok'], [SURVEY_JITTER_CRIT - 0.01, 'irregolari', 'attenzione'], [Infinity, 'molto irregolari', 'problema']] },
  persi: { da: 0, a: 10, unita: '%', g: [[SURVEY_LOSS_WARN, 'nessuna o quasi', 'ok'], [SURVEY_LOSS_CRIT - 0.01, 'qualcuna', 'attenzione'], [Infinity, 'troppe', 'problema']] },
  ripetuti: { da: 0, a: 40, unita: '%', g: [[10, 'normali', 'ok'], [20, 'tanti', 'attenzione'], [Infinity, 'troppi', 'problema']] },
};
const gradino = (id: string, v: number): Gradino => {
  const s = SCALE[id], g = s.g.find(([q]) => (s.su ? v >= q : v <= q)) ?? s.g[s.g.length - 1];
  return [g[1], g[2]];
};

const PESO: Record<GiudizioVivo, number> = { niente: 0, ok: 1, info: 2, attenzione: 3, problema: 4 };
const peggiore = (t: GiudizioVivo[]) => t.reduce((a, b) => (PESO[b] > PESO[a] ? b : a), 'niente');
const male = (t: GiudizioVivo) => PESO[t] > 2;
/** Il più grave; a parità, il primo. */
const grave = <T extends { tono: GiudizioVivo }>(v: T[]) => v.reduce<T | undefined>((a, b) => (a && PESO[a.tono] >= PESO[b.tono] ? a : b), undefined);

const meno = (v: number) => String(Math.round(v)).replace('-', '−');
const uno = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
const ghz = (b?: Band) => (b ?? '').replace('.', ',');
const al = (v: number) => `${/^(8|11|8\d)$/.test(String(Math.round(v))) ? 'all’' : 'al '}${Math.round(v)} %`;
const NUMERI = ['', 'una rete', 'due reti', 'tre reti', 'quattro reti', 'cinque reti', 'sei reti'];
const quanteReti = (n: number) => NUMERI[n] ?? `${n} reti`;
const mediana = (v: number[]): number | undefined => [...v].sort((a, b) => a - b)[v.length >> 1];

// ---- I valori --------------------------------------------------------------------------------------------------------------------
/** Gli stessi giudizi dell'analisi. */
function protezione(s: WifiSecurity): Gradino {
  const p = s.protocol;
  if (p === 'open') return ['nessuna', 'problema'];
  if (p === 'wep' || p === 'wpa') return ['si viola', 'problema'];
  if (p === 'owe') return ['per gli ospiti', 'info'];
  if (s.pairwise.indexOf('TKIP') >= 0) return ['superata', 'attenzione'];
  return p === 'unknown' ? ['', 'niente'] : p === 'wpa2' ? ['va ancora bene', 'ok'] : ['attuale', 'ok'];
}
const nomeProtezione = (s: WifiSecurity) => secLabel(s) + (protezione(s)[0] === 'superata' ? ' con TKIP' : '');
const PMF = { disabled: 'assente', capable: 'supportata', required: 'obbligatoria' };

interface Voce {
  id: string;
  nome: string;
  v?: number;
  /** Se non basta arrotondare `v`. */
  numero?: string;
  unita?: string;
  che: string;
  da: string;
  fare?: string;
  g?: Gradino;
  /** Perché manca. */
  no?: string;
}
function voce({ id, nome, v, numero = v === undefined ? undefined : String(Math.round(v)), unita = '', che, da, fare = '', g, no }: Voce): ValoreVivo {
  if (numero === undefined) return { id, nome, numero: '', unita: '', tono: 'niente', parola: 'non misurato', che, fare: '', da, perche: no };
  const [parola, tono] = g ?? (v !== undefined && SCALE[id] ? gradino(id, v) : ['', 'niente']);
  return { id, nome, numero, unita, tono, parola, che, fare: male(tono) ? fare : '', da, v };
}

/** Il giudizio di una stella è il peggiore dei suoi valori. */
const risposta = (titolo: string, sotto: string, breve: string, valori: ValoreVivo[], tono = peggiore(valori.map((x) => x.tono))): RispostaViva => ({ tono: tono === 'info' ? 'ok' : tono, titolo, sotto, breve, valori });

/** Le quattro risposte. `vista`: il PC era collegato fino a poco fa, quindi stare senza rete è un guasto. */
export function leggi(c: Campione, vista: boolean): RispostaViva[] {
  const su = c.collegato, se = <T>(x: T) => (su ? x : undefined), no = (x: string | undefined) => (su ? x : 'il PC non è collegato');
  const vicini = c.vicini ?? [], altro = c.migliore === undefined ? undefined : c.migliore - c.rssi, muto = c.persi === 100, perde = !!c.persi && !c.unaSola;
  const vero = [0.5, 0.67].map((q) => (c.rx ?? 0) * q).map((x) => (x < 20 ? Math.round(x) : Math.round(x / 10) * 10));
  const lenta = c.risposta === undefined ? undefined : gradino('risposta', c.risposta);

  const segnale = voce({
    id: 'segnale', nome: 'Segnale', da: 'scheda del PC, ogni secondo', v: se(c.rssi), numero: se(meno(c.rssi)), unita: 'dBm', no: no(''),
    che: `Quanto forte arriva l’access point. Più è vicino a zero, meglio è: tre dB in meno sono metà della potenza.${c.stimato ? ' Questa scheda non dà i dBm: il numero è stimato dalla qualità che dice Windows.' : ''}`,
    fare: 'Avvicinati, togli ostacoli o sposta l’access point. Se il posto è questo, qui ne serve un altro.',
  });
  const rumore = voce({
    id: 'rumore', nome: 'Rumore', da: 'sensore, ogni secondo', v: c.rumore, numero: c.rumore === undefined ? undefined : meno(c.rumore), unita: 'dBm', no: 'Windows non lo dice, serve il sensore',
    che: 'Il fruscio di fondo sul canale: microonde, telecamere senza fili, motori. Più è basso, meglio è.',
    fare: 'Spegni un apparecchio alla volta finché scende, oppure cambia canale o banda.',
  });
  const arriva = [
    segnale,
    rumore,
    voce({
      id: 'margine', nome: 'Margine sul rumore', da: 'segnale meno rumore', v: c.rumore === undefined ? undefined : se(c.rssi - c.rumore), unita: 'dB', no: no('Windows non dice il rumore, serve il sensore'),
      che: 'Di quanto il segnale esce dal fruscio. È questo che decide la velocità, non il segnale da solo.',
      fare: 'O alzi il segnale, avvicinandoti, o abbassi il rumore, togliendo il disturbo.',
    }),
    voce({
      id: 'ap', nome: 'Access point', da: 'scheda del PC ed elenco delle reti', numero: se(c.ap), no: no(''),
      che: `Quello a cui il PC è collegato.${
        c.no.reti ? ''
        : altro === undefined ? ' Da qui non se ne sentono altri della stessa rete su questa banda.'
        : altro >= SURVEY_STICKY_DB ? ` Un altro della stessa rete arriva più forte di ${Math.round(altro)} dB${c.rssi < SURVEY_OK_DBM ? '.' : ', ma il segnale di adesso basta.'}`
        : altro > 0 ? ' Un altro della stessa rete arriva forte più o meno uguale.'
        : ' È il più forte della sua rete, in questo punto.'}`,
    }),
  ];

  const occupato = voce({
    id: 'occupato', nome: 'Canale occupato', da: 'dichiarato dall’access point', v: c.occupato, unita: '%', no: no(c.no.reti ?? (c.mia ? 'questo access point non lo dichiara' : c.no.mia)),
    che: 'Per quanto tempo l’access point sente parlare qualcuno. Sopra il 40 % si comincia ad aspettare il proprio turno.',
    fare: c.banda === '2.4' ? 'Cambia canale, o passa ai 5 GHz, dove c’è più posto.' : 'Cambia canale, o dividi i dispositivi su più access point.',
  });
  const radar = c.banda === '5' && c.canale !== undefined && c.canale >= 52 && c.canale <= 144;
  const altri = [
    voce({
      id: 'canale', nome: 'Il tuo canale', da: 'scheda del PC ed elenco delle reti', numero: se(c.canale)?.toString(), unita: `a ${ghz(c.banda)} GHz${c.largo ? `, largo ${c.largo} MHz` : ''}`, no: no('la scheda Wi-Fi non lo dice'),
      che: `Il posto nell’aria in cui parla l’access point. Più è largo, più si corre, ma più facilmente ci si sovrappone agli altri.${radar ? ' Questo è un canale radar: se l’access point sente un radar deve spostarsi, e la rete resta muta per un minuto o più.' : ''}`,
    }),
    voce({
      id: 'reti', nome: 'Reti sul tuo canale', da: 'elenco delle reti di Windows, con una ricerca al minuto', v: c.vicini?.length, unita: vicini.length === 1 ? 'altra rete' : 'altre reti', no: no(c.no.reti),
      che: `Sul canale si parla uno alla volta${vicini.length ? `: più reti, più attesa. La più forte è ${vicini[0].ssid || 'una rete nascosta'}, ${meno(vicini[0].rssiDbm)} dBm.` : '. Qui non c’è nessun altro che arrivi forte.'}`,
      fare: c.consiglio ?? 'Porta l’access point su un canale più libero.',
      g: vicini.length > 3 ? ['affollato', c.occupato !== undefined && c.occupato <= 40 ? 'info' : 'attenzione'] : vicini.length ? ['condiviso', 'info'] : ['libero', 'ok'],
    }),
    occupato,
    voce({ id: 'dispositivi', nome: 'Dispositivi collegati', da: 'dichiarato dall’access point', v: c.dispositivi, unita: 'sull’access point', no: occupato.perche, che: 'Quanti si dividono lo stesso access point. Conta quanto trasmettono, non quanti sono.' }),
  ];

  const router = no(c.no.persi ?? 'il router non risponde più');
  const velocita = voce({
    id: 'velocita', nome: 'Velocità del collegamento', da: 'scheda del PC, ogni secondo', v: c.rx, numero: c.rx === undefined ? undefined : `${Math.round(c.rx)}${c.tx ? ` / ${Math.round(c.tx)}` : ''}`, unita: 'Mbit/s', no: no('la scheda Wi-Fi non la dice'),
    che: `La velocità a cui il PC e l’access point si parlano, in ricezione e in invio: la più alta degli ultimi 15 secondi, perché a riposo la scheda la abbassa da sola. ${c.rx ? `Quella vera di un file sta tra la metà e due terzi: qui da ${vero[0]} a ${vero[1]} Mbit/s.` : 'Quella vera di un file sta tra la metà e due terzi.'}`,
    fare: 'Guarda prima il segnale, poi chi altro parla sul canale.',
  });
  const risponde = voce({
    id: 'risposta', nome: 'Risposta del router', da: PROVE, v: c.risposta, unita: 'ms', no: router,
    che: 'Quanto ci mette il router a rispondere: in Wi-Fi bastano pochi millesimi. Da solo un tempo alto non è un guasto, perché il router risponde quando ha tempo. Conta se intanto si perde qualcosa.',
    fare: 'Guarda chi altro parla sul canale e quanti invii si ripetono.',
    g: lenta && !perde && male(lenta[1]) ? [lenta[0], 'info'] : lenta,
  });
  const varia = voce({
    id: 'varia', nome: 'Regolarità delle risposte', da: PROVE, v: c.varia, numero: c.varia === undefined ? undefined : uno(c.varia), unita: 'ms', no: router,
    che: 'Di quanto cambia il tempo da una risposta all’altra (jitter). È quello che fa scattare una chiamata: sotto i 10 ms non si sente.',
    fare: 'Guarda il canale: di solito è affollato, o il segnale è debole.',
  });
  const persi = voce({
    id: 'persi', nome: 'Risposte perse', da: PROVE, v: c.persi, numero: c.persi === undefined ? undefined : uno(c.persi), unita: '%', no: router,
    che: `Le prove rimaste senza risposta negli ultimi 15 secondi. Oltre l’1 % le chiamate cominciano a scattare.${c.unaSola ? ' Qui se ne è persa una sola: può capitare.' : ''}`,
    fare: 'Cerca la causa nel segnale, nel rumore e nel canale, in quest’ordine.',
    g: c.unaSola ? ['una sola', 'info'] : undefined,
  });
  const ripetuti = voce({
    id: 'ripetuti', nome: 'Invii ripetuti', da: 'contatori della scheda, se il driver li tiene', v: c.ripetuti, unita: '%', no: no(c.no.ripetuti ?? 'il driver di questa scheda non li conta'),
    che: 'Quante volte il PC ha dovuto rispedire la stessa cosa. Qualcuna è normale; tante vogliono dire disturbi o segnale debole.',
    fare: 'Se il segnale è buono, il problema è nell’aria: rumore o canale affollato.',
  });
  const corre = [
    velocita, risponde, varia, persi, ripetuti,
    voce({ id: 'annunci', nome: 'Annunci arrivati', da: 'sensore', v: c.annunci, unita: 'su 10', no: 'Windows mostra solo l’ultimo, per contarli serve il sensore', che: 'L’access point si annuncia dieci volte al secondo. Se ne mancano, qualcosa li copre.', g: [(c.annunci ?? 10) < 8 ? 'ne mancano' : 'tutti o quasi', 'niente'] }),
  ];

  const s = c.sicurezza, conPmf = !!s && ['wpa2', 'wpa2/wpa3', 'wpa3'].indexOf(s.protocol) >= 0, firma = conPmf && s.pmf ? PMF[s.pmf] : undefined;
  const sicurezza = voce({
    id: 'sicurezza', nome: 'Protezione', da: 'annunci dell’access point', numero: s && nomeProtezione(s), g: s && protezione(s), no: no(c.no.mia ?? 'l’access point non la dice'),
    che: 'WPA3 è la protezione attuale. WPA2 con AES va ancora bene. Rete aperta, WEP e TKIP no.',
    fare: 'Sull’access point scegli WPA2 con AES o WPA3.',
  });
  const pmf = voce({
    id: 'pmf', nome: 'Protezione degli ordini (PMF)', da: 'annunci dell’access point', numero: firma, g: firma === PMF.disabled ? ['scoperta', 'attenzione'] : ['bene', 'ok'], no: s && !conPmf ? 'c’è solo con WPA2 e WPA3' : no(c.no.mia ?? 'l’access point non la dice'),
    che: 'Firma gli ordini di disconnessione, così nessuno può mandarne di falsi. WPA3 la pretende.',
    fare: 'Attivala sull’access point: di solito la voce è «PMF» o «802.11w».',
  });
  const ordini = voce({
    id: 'ordini', nome: 'Ordini di disconnessione (deauth)', da: 'sensore', v: c.ordini, unita: 'in 10 secondi', no: 'Windows vede solo le proprie disconnessioni, per sentirli tutti serve il sensore',
    che: 'I messaggi che dicono ai dispositivi «scollegati». Uno ogni tanto è normale, a raffica no.',
    fare: 'Attiva la PMF o passa a WPA3: gli ordini falsi smettono di valere.',
    g: (c.ordini ?? 0) > 20 ? ['a raffica', 'problema'] : ['normali', 'ok'],
  });
  const protetta = [sicurezza, pmf, ordini];

  if (!su) {
    const spenta = (v: ValoreVivo[]) => risposta(vista ? 'In attesa' : 'Non in uso', 'il PC non è collegato al Wi-Fi', vista ? 'in attesa' : 'non in uso', v, 'niente');
    return [
      vista ? risposta('Non arriva', 'nessun collegamento', 'scollegato', arriva, 'problema') : spenta(arriva),
      spenta(altri),
      vista ? risposta('Ferma', 'in attesa di ricollegarsi', 'ferma', corre, 'problema') : spenta(corre),
      spenta(protetta),
    ];
  }
  const passa = [c.rx === undefined ? '' : `${Math.round(c.rx)} Mbit/s`, muto ? 'il router non risponde più' : c.risposta === undefined ? '' : `il router risponde in ${Math.round(c.risposta)} ms`].filter((x) => !!x).join(', ');
  return [
    risposta(
      male(rumore.tono) && segnale.tono === 'ok' ? 'Arriva, ma c’è rumore' : c.rssi >= SURVEY_GREAT_DBM ? 'Arriva forte' : c.rssi >= SURVEY_OK_DBM ? 'Arriva bene' : c.rssi >= SURVEY_INFO_DBM ? 'Arriva appena' : c.rssi >= SURVEY_CRIT_DBM ? 'Arriva debole' : 'Quasi non arriva',
      `${meno(c.rssi)} dBm${c.stimato ? ' (stimato)' : ''}, segnale ${segnale.parola}`, `${meno(c.rssi)} dBm`, arriva,
    ),
    risposta(
      !c.vicini ? (c.no.reti === CERCO ? 'Cerco le reti' : 'Da rileggere') : occupato.tono === 'problema' ? 'Si aspetta il turno' : vicini.length ? `Siete in ${vicini.length + 1} sul canale` : occupato.tono === 'attenzione' ? 'Canale trafficato' : 'Canale libero',
      !c.vicini && c.no.reti !== CERCO ? c.no.reti ?? '' : `canale ${c.canale ?? 'non detto'}${c.banda ? ` a ${ghz(c.banda)} GHz` : ''}${c.occupato === undefined ? '' : `, occupato ${al(c.occupato)}`}`,
      c.occupato !== undefined ? `occupato ${Math.round(c.occupato)} %` : c.canale ? `canale ${c.canale}` : '', altri,
    ),
    risposta(
      !passa ? 'Non misurata' : muto ? 'Non passa niente' : persi.tono === 'problema' ? 'Perde pezzi' : [risponde, varia, persi].some((x) => male(x.tono)) ? 'Va a scatti' : male(velocita.tono) ? 'Va piano' : male(ripetuti.tono) ? 'Corre, ma ripete spesso' : 'Corre',
      passa || velocita.perche!, c.rx === undefined ? '' : `${Math.round(c.rx)} Mbit/s`, corre,
    ),
    risposta(
      ordini.tono === 'problema' ? 'Sotto attacco' : !s ? 'Non letta' : s.protocol === 'unknown' ? 'Non riconosciuta' : s.protocol === 'owe' ? 'È cifrata, ma aperta a tutti' : sicurezza.tono === 'problema' ? 'Non è protetta' : male(sicurezza.tono) || male(pmf.tono) ? 'Protetta a metà' : 'È protetta',
      s ? `${nomeProtezione(s)}${firma ? `, PMF ${firma}` : ''}` : sicurezza.perche!, s ? nomeProtezione(s).replace(/ \(.*/, '') : '', protetta,
    ),
  ];
}

// ---- La frase --------------------------------------------------------------------------------------------------------------------
const dico = (id: string, tono: GiudizioVivo, frase: string, perche: string, fare: string): FraseViva => ({ id, tono, frase, perche, fare });
const parolaDi = (rssi: number) => gradino('segnale', rssi)[0];

/** I fatti vincono sempre, in quest'ordine. */
function fatto(c: Campione, storia: readonly Passo[]): FraseViva | undefined {
  const passi = storia.slice(-60), collegati = passi.filter((x) => x.collegato), ultimo = collegati[collegati.length - 1]?.rssi ?? c.rssi;
  const via = passi.slice(-12).reduce<Passo['passaggio']>((a, x) => x.passaggio ?? a, undefined);
  // Una caduta sono tre letture di fila senza collegamento, o una più corta segnalata da Windows.
  const cadute = passi.filter((x, i) => x.attimo || (i > 1 && !x.collegato && !passi[i - 1].collegato && !passi[i - 2].collegato && passi[i - 3]?.collegato !== false)).length;
  const sceso = (rssi: number) => `Il segnale era sceso a ${meno(rssi)} dBm`, nonDistanza = (rssi: number) => `Il segnale era ${parolaDi(rssi)}: non è la distanza.`;

  if ((c.ordini ?? 0) > 20) return dico('attacco', 'problema', 'Qualcuno sta buttando fuori i dispositivi.', `${c.ordini} ordini di disconnessione in 10 secondi${ultimo < LIMITE ? '.' : `, e il segnale è ${parolaDi(ultimo)}: non è la distanza.`}`, 'Attiva la protezione degli ordini (PMF) sull’access point, o passa a WPA3: gli ordini falsi non valgono più.');
  if (cadute > 1) {
    const frase = `La rete è caduta ${cadute} volte in un minuto.`;
    if (ultimo < LIMITE) return dico('cade', 'problema', frase, `${sceso(ultimo)}: qui il Wi-Fi arriva troppo debole.`, 'Avvicina l’access point, o aggiungine uno.');
    return c.ordini === undefined
      ? dico('cade', 'problema', frase, `${nonDistanza(ultimo)} Chi ha chiuso, da qui non si vede.`, 'Per sapere se è un attacco serve il sensore. Senza, guarda i registri dell’access point.')
      : dico('cade', 'problema', frase, `${nonDistanza(ultimo)} Ordini di disconnessione non ne arrivano: non sembra un attacco.`, 'Guarda l’access point: riavvii, alimentazione, cavo.');
  }
  if (!collegati.length) return dico('spento', 'info', 'Il PC non è collegato al Wi-Fi.', 'La lettura va avanti: appena si collega, la pagina si accende da sola.', 'Scegli una rete dall’icona del Wi-Fi, vicino all’orologio.');
  if (!c.collegato) return dico('giu', 'problema', 'Il PC si è appena scollegato.', ultimo < LIMITE ? `${sceso(ultimo)}: qui il Wi-Fi non arriva più.` : nonDistanza(ultimo), `${ultimo < LIMITE ? 'Torna indietro di qualche passo' : 'Aspetta qualche secondo'}: di solito si ricollega da solo.`);

  // Una caduta finita da poco resta scritta: chi guardava altrove deve poterla leggere.
  const giu = passi.map((x) => x.collegato).lastIndexOf(false);
  let prima = giu;
  while (prima >= 0 && !passi[prima].collegato) prima--;
  const lunga = passi.length - 1 - giu < 12 && prima >= 0 && giu - prima > 2, attimo = passi.slice(-11).some((x) => x.attimo);
  if (lunga || attimo) {
    const era = lunga ? passi[prima].rssi : ultimo;
    return dico('tornato', 'attenzione', `Il PC si è scollegato per ${lunga ? `${giu - prima} secondi` : 'un attimo'}, poi è tornato.`, era < LIMITE ? `${sceso(era)}.` : `${nonDistanza(era)} Chi ha chiuso, da qui non si vede.`, 'Se ricapita, guarda l’access point: riavvii, alimentazione, cavo.');
  }
  if (via?.banda) {
    const [da, a] = via.banda, sale = Number(a) > Number(da);
    return dico('passaggio', 'info', `Il PC è passato dai ${ghz(da)} ai ${ghz(a)} GHz.`, `I ${ghz(a)} GHz ${sale ? 'corrono di più, ma arrivano meno lontano' : 'arrivano più lontano, ma corrono meno'}.`, sale ? 'Niente da fare.' : `Se succede da fermo, qui il segnale a ${ghz(da)} GHz è al limite: avvicina l’access point.`);
  }
  if (via) {
    const db = via.db ?? 0, quanto = db > 2 ? `Qui arriva più forte di ${db} dB.` : db < -2 ? `Qui arriva più debole di ${-db} dB: ha deciso il PC, o l’access point.` : 'Qui i due arrivano forte uguale.';
    const ritardo = via.ritardo === 'persa' ? ' Nel cambio si è persa qualche risposta del router.' : via.ritardo ? ' Nel cambio il router ha risposto in ritardo per un attimo.' : '';
    return dico('passaggio', 'info', `Il PC è passato da ${via.da} ad ${via.a}.`, quanto + ritardo, 'Se succede camminando è giusto così. Se succede da fermo, i due access point si coprono troppo: abbassa la potenza di uno.');
  }
  return undefined;
}

/** Le cause, in ordine: a parità di gravità vince la prima. */
function cause(c: Campione, storia: readonly Passo[]): FraseViva[] {
  const out: FraseViva[] = [], n = c.vicini?.length ?? 0, [parola, tono] = gradino('segnale', c.rssi);
  const prima = mediana(storia.slice(-26, -14).filter((x) => x.collegato).map((x) => x.rssi)) ?? c.rssi;
  if (c.rumore !== undefined && c.rumore > -85) {
    const quieto = mediana(storia.slice(-40, -20).map((x) => x.rumore).filter((x): x is number => x !== undefined)) ?? c.rumore;
    out.push(dico('rumore', 'problema', 'C’è un disturbo che non sembra Wi-Fi.', `Il segnale è ${meno(c.rssi)} dBm, ma il rumore ${c.rumore - quieto > 5 ? `è salito da ${meno(quieto)}` : 'è'} a ${meno(c.rumore)}: il segnale ne esce solo di ${Math.round(c.rssi - c.rumore)} dB.`, c.banda === '2.4' ? 'Cerca un forno a microonde, una telecamera senza fili o un ripetitore video qui vicino. A 5 GHz di solito non si sentono.' : 'Cerca un ripetitore video o un ponte radio qui vicino, o cambia canale.'));
  }
  if (c.rssi < SURVEY_OK_DBM) {
    if (c.migliore !== undefined && c.migliore - c.rssi >= SURVEY_STICKY_DB)
      out.push(dico('lontano', peggiore([tono, 'attenzione']), 'Il PC è rimasto attaccato all’access point lontano.', `Quello che usa arriva a ${meno(c.rssi)} dBm. Un altro della stessa rete, all’ultima ricerca, arrivava a ${meno(c.migliore)}.`, 'Spegni e riaccendi il Wi-Fi: si ricollega a quello vicino. Se ricapita, attiva 802.11k e 802.11v sugli access point.'));
    out.push(dico('debole', tono, prima - c.rssi > 6 ? `Il segnale sta calando: era ${meno(prima)}, adesso è ${meno(c.rssi)} dBm.` : `Il segnale è ${parola}: ${meno(c.rssi)} dBm.`, c.rssi >= SURVEY_INFO_DBM ? 'Posta e navigazione vanno, una videochiamata è al limite.' : c.rssi >= SURVEY_CRIT_DBM ? 'A questo livello una videochiamata si interrompe.' : 'Qui il collegamento può cadere da un momento all’altro.', 'Avvicinati, o togli quello che c’è in mezzo. Se il posto di lavoro è questo, qui serve un altro access point.'));
  }
  const sposta = n ? c.consiglio ?? 'Sposta l’access point su un canale più libero, o usa i 5 GHz.' : 'Guarda chi scarica o guarda video. Se succede sempre, serve un altro access point.';
  if (c.occupato !== undefined && c.occupato > 40)
    out.push(dico('affollato', gradino('occupato', c.occupato)[1], `Il canale ${c.canale} è occupato ${Math.round(c.occupato)} secondi su 100.`, n ? `Sul canale si parla uno alla volta, e qui siete ${quanteReti(n + 1)}: il PC aspetta il suo turno.${tono === 'ok' ? ` Il segnale invece è ${parola}.` : ''}` : `Da qui non si sentono altre reti forti. Di solito allora sono i dispositivi di questa rete${c.dispositivi ? `, che adesso ne ha ${c.dispositivi}` : ''}.`, sposta));
  else if (c.occupato === undefined && n > 3)
    out.push(dico('affollato', 'attenzione', `Sul canale ${c.canale} ci sono ${quanteReti(n + 1)}, contando la tua.`, 'Si parla uno alla volta. Quanto parlano gli altri, da qui non si vede: questo access point non lo dichiara.', sposta));
  return out;
}

/** I sintomi, dal più importante. Senza una causa in vista la frase è la loro; con una causa meno grave diventano il perché. */
const SINTOMI: Record<string, (c: Campione) => string> = {
  persi: (c) => (c.persi === 100 ? 'Il router ha smesso di rispondere.' : `Il router non risponde a ${Math.max(2, Math.round(c.persi!))} prove su 100.`),
  ripetuti: (c) => `Il PC deve rispedire ${Math.round(c.ripetuti!)} invii su 100.`,
  varia: (c) => `Il router risponde a singhiozzo: da una prova all’altra cambia di ${Math.round(c.varia!)} millesimi.`,
  risposta: (c) => `Il router ci mette ${Math.round(c.risposta!)} millesimi a rispondere, e qualcosa si perde.`,
  velocita: (c) => `Il collegamento va piano: ${Math.round(c.rx!)} Mbit/s.`,
  margine: (c) => `Il segnale esce dal rumore solo di ${Math.round(c.rssi - c.rumore!)} dB.`,
  rumore: (c) => `Il rumore è un po’ alto: ${meno(c.rumore!)} dBm.`,
};
/** Il perché di un sintomo senza causa: si dà la colpa solo a quello che si è misurato. */
function spiega(x: ValoreVivo, c: Campione, rumore: ValoreVivo): [perche: string, fare: string] {
  if (x.id !== 'rumore' && male(rumore.tono)) return [SINTOMI.rumore(c), rumore.fare];
  const canale = !c.vicini ? '' : c.occupato === undefined ? 'il canale non è affollato' : 'il canale scorre';
  const bene = ['Il segnale è buono', canale, c.rumore === undefined ? '' : 'il rumore è basso'].filter((t) => !!t), aposto = bene.length > 1 ? `${bene.slice(0, -1).join(', ')} e ${bene[bene.length - 1]}` : bene[0];
  const cieco = c.rumore === undefined ? ' Un disturbo nell’aria, da qui, non si vede.' : '';
  if (x.id === 'persi') return [`${aposto}: di solito è l’access point, o il cavo che lo collega.${cieco}`, 'Guarda l’access point: riavvii, alimentazione, cavo.'];
  if (x.id === 'ripetuti') return c.rumore === undefined ? [`${aposto}: qualcosa disturba. Che cosa, da qui non si vede: Windows non misura il rumore.`, 'Con il sensore si vede. Intanto prova i 5 GHz.'] : [`${aposto}.`, 'Prova i 5 GHz e aggiorna il driver della scheda Wi-Fi.'];
  if (x.id === 'varia' || x.id === 'risposta') return [`${aposto}: di solito è il router occupato, o qualcuno che scarica.${cieco}`, 'Metti in pausa download e backup e guarda se cambia.'];
  if (x.id === 'velocita') return c.banda === '2.4' ? ['Il segnale è buono, ma a 2,4 GHz i canali sono stretti: si corre poco anche da vicino.', 'Passa ai 5 GHz.'] : [`Il segnale è buono: di solito il limite è la scheda del PC, o come è impostato l’access point.${cieco}`, 'Guarda la larghezza del canale e aggiorna il driver della scheda Wi-Fi.'];
  return [x.che, x.fare];
}

/** Che cosa succede adesso. L'ultimo passo della storia è questo secondo. */
export function racconta(c: Campione, storia: readonly Passo[]): FraseViva {
  const f = fatto(c, storia);
  if (f) return { ...f, fatto: true };
  const valori: Record<string, ValoreVivo> = {};
  for (const r of leggi(c, true)) for (const x of r.valori) valori[x.id] = x;
  const causa = grave(cause(c, storia)), sintomo = grave(Object.keys(SINTOMI).map((id) => valori[id]).filter((x) => male(x.tono)));
  if (causa) return sintomo && PESO[sintomo.tono] > PESO[causa.tono] ? { ...causa, tono: sintomo.tono, perche: SINTOMI[sintomo.id](c) } : causa;
  if (sintomo) return dico(sintomo.id, sintomo.tono, SINTOMI[sintomo.id](c), ...spiega(sintomo, c, valori.rumore));

  const arriva = `Il segnale arriva ${c.rssi >= SURVEY_GREAT_DBM ? 'forte' : 'bene'}`, { sicurezza: p, pmf } = valori, s = c.sicurezza, n = c.vicini?.length ?? 0;
  if (c.no.persi === APPENA) return dico('ascolto', 'info', 'Sto ascoltando il Wi-Fi.', `${arriva}. Per dire il resto servono ancora pochi secondi.`, 'Aspetta un attimo.');
  if (s && male(p.tono))
    return s.protocol === 'open' ? dico('protezione', p.tono, 'La rete è aperta.', `${arriva}, ma chiunque qui vicino può leggere quello che non è cifrato.`, p.fare)
      : dico('protezione', p.tono, `La protezione è vecchia: ${p.numero}.`, `${arriva}, ma ${p.tono === 'problema' ? 'questa protezione si viola in pochi minuti' : 'TKIP è superato e tiene la rete a 54 Mbit/s'}.`, p.fare);
  if (male(pmf.tono)) return dico('protezione', pmf.tono, 'Il collegamento va bene, la protezione è a metà.', `${arriva}, ma chiunque qui vicino può mandare falsi ordini di disconnessione.`, 'Attiva la protezione degli ordini (PMF) sull’access point, o passa a WPA3.');
  const canale = !c.vicini ? '' : ` e il canale ${c.canale} è ${!n ? 'libero' : c.occupato !== undefined ? 'condiviso, ma scorre' : `condiviso con ${n === 1 ? 'un’altra rete' : `altre ${n} reti`}`}`;
  return dico('bene', 'ok', 'Va tutto bene.', `${arriva}${canale}.${c.no.persi ? ` Il router invece non si misura: ${c.no.persi.replace('il router ', '')}.` : ''}`, 'Niente da fare.');
}

// ---- Dalle letture al momento ----------------------------------------------------------------------------------------------------
/** Dove spostare un access point affollato: solo se c'è un posto migliore. */
function consiglia(io: Bss, altre: Bss[]): string | undefined {
  const r = adviseChannels([{ ...io, connected: true }, ...altre], io.ssid).find((a) => a.band === io.band)?.recommended, due4 = io.band === '2.4';
  if (r === undefined) return undefined;
  if (r !== io.channel) return `Sposta l’access point sul canale ${r}: lì gli altri si sentono meno.${due4 ? ' Meglio ancora i 5 GHz.' : ''}`;
  return `Un canale più libero qui non c’è: ${due4 ? 'usa i 5 GHz.' : 'prova a stringerlo a 40 o 20 MHz, così lo dividi con meno reti.'}`;
}

function campione(l: LetturaWifi, rssi: number, letture: readonly LetturaWifi[], reti: readonly Bss[], cercato: number | undefined, m: Memoria): Campione {
  const no: Campione['no'] = {};
  // Le ultime 15 letture di questa rete, senza quelle fatte mentre Windows cercava; indietro oltre 25 secondi non si va.
  const valide = letture.slice(-25).filter((x) => x.n >= m.da && x.collegato && !x.cerca && !x.errore).slice(-15);

  const prove = (da: number) => valide.reduce<(number | null)[]>((v, x) => (x.n < da ? v : v.concat(x.ping)), []);
  // Quello che si è perso prima della prima risposta non conta: la rete si stava ancora aprendo.
  const p = prove(m.rispose ?? Infinity), date = p.filter((x): x is number => x !== null), muto = p.length >= 15 && p.slice(-15).every((x) => x === null);
  if (l.pingNo) no.persi = l.pingNo;
  else if (m.rispose === undefined && prove(0).length >= 25) no.persi = ZITTO;
  else if (p.length < 25 && !muto) no.persi = APPENA;
  const router: Partial<Campione> = no.persi ? {} : muto ? { persi: 100 } : {
    persi: (100 * (p.length - date.length)) / p.length, unaSola: p.length - date.length === 1, risposta: mediana(date),
    varia: date.length > 1 ? date.reduce((s, x, i) => (i ? s + Math.abs(x - date[i - 1]) : 0), 0) / (date.length - 1) : undefined,
  };

  let coppie = 0, inviati = 0, ripetuti = 0;
  valide.forEach((x, i) => {
    const y = valide[i - 1], a = x.trasmessi! - y?.trasmessi!, b = x.ripetuti! - y?.ripetuti!;
    if (y?.n !== x.n - 1 || !(a >= 0 && b >= 0)) return; // manca una lettura, un contatore, o il driver è ripartito da zero
    coppie++;
    inviati += a;
    ripetuti += b;
  });
  if (l.trasmessi === undefined || l.ripetuti === undefined || (coppie >= 5 && !inviati && prove(0).length)) no.ripetuti = 'il driver di questa scheda non li conta';
  else if (inviati < 50) no.ripetuti = coppie < 5 ? APPENA : 'troppo poco traffico per dirlo';

  const veloci = [...valide.filter((x) => x.bssid === l.bssid), l], massima = (f: (x: LetturaWifi) => number | undefined) => Math.max(0, ...veloci.map((x) => f(x) ?? 0)) || undefined;

  const mia = reti.find((b) => b.bssid === l.bssid), banda = l.banda ?? mia?.band, canale = l.canale ?? mia?.channel, eta = cercato === undefined ? undefined : l.quando - cercato;
  if (eta === undefined) no.reti = CERCO;
  else if (eta > VECCHIO_MS) no.reti = `l’ultima ricerca delle reti è di ${Math.round(eta / 60_000)} minuti fa`;
  else if (!banda || !canale) no.reti = 'la scheda Wi-Fi non dice su che canale è';
  if (!mia) no.mia = eta === undefined ? CERCO : 'il tuo access point non è nell’elenco delle reti';
  let aria: Partial<Campione> = {};
  if (!no.reti) {
    const io: Bss = mia?.channel === canale ? mia! : { ssid: l.ssid ?? '', bssid: l.bssid ?? '', rssiDbm: rssi, freqMhz: 0, channel: canale!, band: banda!, widthMhz: 20 };
    const altre = reti.filter((b) => b.bssid !== l.bssid), nostra = siblingOf([io, ...altre], l.ssid);
    const forti = altre.filter((b) => !!l.ssid && b.ssid === l.ssid && b.band === banda).map((b) => b.rssiDbm);
    aria = {
      vicini: cochannel(io, altre).strong.filter((b) => !nostra(b)).sort((a, b) => b.rssiDbm - a.rssiDbm), consiglio: consiglia(io, altre),
      occupato: mia?.bssLoad?.utilizationPct, dispositivi: mia?.bssLoad?.stations, migliore: forti.length ? Math.max(...forti) : undefined,
    };
  }
  return {
    collegato: true, rssi, stimato: l.rssiDbm === undefined, rx: massima((x) => x.rxMbps), tx: massima((x) => x.txMbps), ...router, ripetuti: no.ripetuti ? undefined : Math.min(100, (100 * ripetuti) / inviati),
    banda, canale, largo: mia?.widthMhz, ap: m.ora!.nome, mia, reti, ...aria, sicurezza: mia?.security, no,
  };
}

/** Il PC è collegato: dà un nome all'access point e segna se è cambiato, o se si era staccato per un attimo. */
function incontra(l: LetturaWifi, rssi: number, m: Memoria): Memoria {
  const prima = m.ora, passi = m.passi.slice(-59);
  let ap = m.ap.find((a) => a.bssid === l.bssid);
  if (!ap) {
    // In un'altra banda può essere lo stesso apparecchio, e dai soli BSSID non si sa: tiene il nome, se lì non ne ha già uno.
    const stesso = prima && prima.banda !== l.banda && !m.ap.some((a) => a.nome === prima.nome && a.banda === l.banda), n = m.ap.filter((a, i) => m.ap.findIndex((b) => b.nome === a.nome) === i).length;
    ap = { bssid: l.bssid, banda: l.banda, nome: stesso ? prima.nome : `AP ${n < 26 ? String.fromCharCode(65 + n) : n + 1}` };
  }
  const p: Passo = { collegato: true, rssi };
  if (prima && prima.bssid !== l.bssid) p.passaggio = ap.nome !== prima.nome ? { da: prima.nome, a: ap.nome, db: Math.round(rssi - prima.rssi) } : { banda: [prima.banda!, l.banda!] };
  else if (prima && (m.avviso || l.cadute) && passi.slice(-3).some((x) => x.collegato)) p.attimo = true;
  passi.push(p);
  // Le prove partite durante il cambio arrivano uno o due secondi dopo.
  const ritardo = l.cerca ? undefined : l.ping.indexOf(null) >= 0 ? 'persa' : l.ping.some((x) => x! > SURVEY_RTT_CRIT) ? 'tardi' : undefined;
  if (ritardo) for (let i = Math.max(0, passi.length - 3); i < passi.length; i++) if (passi[i].passaggio && passi[i].passaggio!.ritardo !== 'persa') passi[i] = { ...passi[i], passaggio: { ...passi[i].passaggio, ritardo } };
  return { ...m, ap: m.ap.indexOf(ap) < 0 ? [...m.ap, ap] : m.ap, ora: { ...ap, banda: l.banda, rssi }, avviso: false, passi, rispose: m.rispose ?? (l.ping.some((x) => x !== null) ? l.n : undefined) };
}

/**
 * Il momento dell'ultima lettura. Si chiama una volta per lettura, in ordine, passando il momento di prima.
 * Vuoto finché Windows non ha dato una lettura buona.
 */
export function momento(letture: readonly LetturaWifi[], reti: readonly Bss[], cercato: number | undefined, prima?: MomentoVivo): MomentoVivo | undefined {
  const l = letture[letture.length - 1], dbm = l.rssiDbm ?? (l.qualita === undefined ? undefined : qualityToDbm(l.qualita));
  if (l.errore || (l.collegato && dbm === undefined)) return prima; // non dice niente: resta quello che c'era
  const sua = prima?.memoria, stessa = !!sua && (!l.collegato || l.ssid === sua.ssid), v = stessa && Math.abs(l.quando - prima!.quando) <= SEGUITO_MS ? prima : undefined;
  let m: Memoria = v?.memoria ?? { ssid: l.collegato ? l.ssid : sua?.ssid, da: l.n, ap: stessa ? sua!.ap : [], passi: [], tenute: [] };
  if (l.collegato) m = incontra(l, dbm!, m);
  else {
    m = { ...m, avviso: m.avviso || !!l.cadute, passi: [...m.passi.slice(-59), { collegato: false, rssi: m.ora?.rssi ?? -100 }] };
    // Una o due letture senza collegamento possono essere un cambio di access point: resta tutto com'era.
    if (v && m.passi.slice(-3).some((x) => x.collegato)) return { ...v, quando: l.quando, memoria: m };
  }
  const c: Campione = l.collegato ? campione(l, dbm!, letture, reti, cercato, m) : { collegato: false, rssi: m.ora?.rssi ?? -100, ap: '', no: {} };

  // Le parole non ballano: una novità deve reggere due letture, e quello che si diceva prima esserci da almeno tre secondi.
  // Da fermi il segnale va e viene di un paio di dB: appena sopra un gradino il giudizio migliora solo dopo dieci letture di fila.
  const subito = !v || v.c.collegato !== c.collegato, bordo = gradino('segnale', c.rssi - 2)[1] !== gradino('segnale', c.rssi)[1], tenute: Tenuta[] = [];
  const passa = (i: number, uguale: boolean, fermo: boolean, fatto = false) => {
    const t = m.tenute[i], si = uguale || subito || fatto || (t.volte > (fermo ? 8 : 0) && l.quando - t.da >= 3000);
    tenute[i] = si ? { volte: 0, da: uguale && t ? t.da : l.quando } : { volte: t.volte + 1, da: t.da };
    return si;
  };
  const risposte = leggi(c, m.passi.some((x) => x.collegato)).map((r, i) => {
    const p = v?.risposte[i];
    return passa(i, p?.tono === r.tono && p.titolo === r.titolo, !i && bordo && !!p && PESO[r.tono] < PESO[p.tono]) ? r : { ...p!, breve: r.breve, valori: r.valori };
  });
  const f = racconta(c, m.passi), era = v?.frase, lei = (x: FraseViva) => era?.id === x.id && era.tono === x.tono;
  const scelta = passa(4, lei(f), bordo && (era?.id === 'debole' || era?.id === 'lontano') && PESO[f.tono] <= PESO[era.tono], f.fatto) ? f : era!;
  const frase = { ...scelta, detta: lei(scelta) ? era!.detta : scelta.frase };
  return { quando: l.quando, c, risposte, frase, memoria: { ...m, tenute } };
}
