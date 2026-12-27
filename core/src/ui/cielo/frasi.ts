import type { Finding } from '../../engine';
import { num } from '../../engine/fmt';
import { SUL_TELEFONO } from '../../engine/kb/telefono';
import type { View } from '../views';

// Ogni giudizio del motore ha una stella e una risposta in poche parole. La gravità la decide il motore: qui si sceglie solo come
// dirla. Il perché, la misura e che cosa fare restano i suoi. Una prova legge i sorgenti del motore e fallisce se ne manca uno.

export type PaginaAnalisi = Extract<View, 'pc' | 'telefono' | 'wifi' | 'lan' | 'internet' | 'router' | 'infra'>;

/** Le quattro stelle di ogni pagina. `chi` è il soggetto delle risposte che cominciano con la minuscola: «Il disco» + «è quasi pieno». */
export const STELLE = {
  pc: [
    { id: 'avvio', nome: 'Avvio', chi: 'Il PC' },
    { id: 'memoria', nome: 'Memoria', chi: 'La memoria' },
    { id: 'disco', nome: 'Disco', chi: 'Il disco' },
    { id: 'stabilita', nome: 'Stabilità', chi: 'Windows' },
  ],
  telefono: [
    { id: 'spazio', nome: 'Spazio', chi: 'Il telefono' },
    { id: 'batteria', nome: 'Batteria', chi: 'La batteria' },
    { id: 'prestazioni', nome: 'Prestazioni', chi: 'Il telefono' },
    { id: 'sistema', nome: 'Sistema', chi: 'Android' },
  ],
  wifi: [
    { id: 'segnale', nome: 'Segnale', chi: 'Il Wi-Fi' },
    { id: 'canale', nome: 'Canale', chi: 'Il canale del Wi-Fi' },
    { id: 'velocita', nome: 'Velocità', chi: 'Il Wi-Fi' },
    { id: 'protezione', nome: 'Protezione', chi: 'La protezione del Wi-Fi' },
  ],
  lan: [
    { id: 'risposta', nome: 'Risposta', chi: 'Il router' },
    { id: 'cavi', nome: 'Cavi', chi: 'Un cavo' },
    { id: 'switch', nome: 'Porte', chi: 'La porta dello switch' },
    { id: 'apparecchi', nome: 'Apparecchi', chi: 'Il PC' },
  ],
  internet: [
    { id: 'sito', nome: 'Sito', chi: 'Internet' },
    { id: 'percorso', nome: 'Percorso', chi: 'Il percorso' },
    { id: 'nomi', nome: 'Nomi (DNS)', chi: 'I nomi dei siti' },
    { id: 'linea', nome: 'Linea', chi: 'La linea' },
  ],
  router: [
    { id: 'porte', nome: 'Porte', chi: 'Il router' },
    { id: 'upnp', nome: 'UPnP', chi: 'Il router' },
    { id: 'difese', nome: 'Difese', chi: 'Windows' },
    { id: 'accessi', nome: 'Dati e accessi', chi: 'Windows' },
  ],
  infra: [
    { id: 'apparati', nome: 'Apparati', chi: 'Un apparato' },
    { id: 'separazione', nome: 'Separazione', chi: 'La separazione delle reti' },
    { id: 'servizi', nome: 'Servizi', chi: 'Un servizio' },
    { id: 'autovalutazione', nome: 'Autovalutazione', chi: 'La struttura' },
  ],
} as const satisfies Record<PaginaAnalisi, readonly { id: string; nome: string; chi: string }[]>;
export type StellaId = (typeof STELLE)[PaginaAnalisi][number]['id'];

/** Stella, risposta per l'avviso, risposta per il problema. Senza risposta: il motore ne fa solo un'informazione. */
export type Frase = [stella: StellaId, warn?: string, crit?: string];

/** Con l'asterisco: tutti gli identificativi che cominciano così. */
export const FRASI: Record<string, Frase> = {
  // Computer
  'pc.boot': ['avvio', 'parte piano', 'parte molto piano'],
  'pc.boot.slow': ['avvio', 'Qualcosa rallenta ogni avvio'],
  'pc.boot.firmware': ['avvio', 'è lento già prima di Windows'],
  'pc.boot.shutdown': ['avvio', 'ci mette tanto a spegnersi'],
  'pc.startup': ['avvio', 'Troppi programmi partono da soli'],
  'pc.reboot': ['avvio', 'aspetta un riavvio'],
  'pc.uptime': ['avvio', 'non si riavvia da più di un mese'],
  'pc.power': ['avvio', 'Il risparmio energia frena il PC'],
  'pc.autoruns.missing': ['avvio', 'cerca di avviare un file che non c’è più'],
  'pc.autoruns.unsigned': ['avvio', 'Un avvio automatico va riconosciuto', 'Un avvio automatico va controllato subito'],
  'pc.autoruns.hijack': ['avvio', 'Un punto delicato dell’avvio va controllato', 'Un avvio di Windows è stato cambiato'],
  'pc.autoruns.wmi': ['avvio', 'Un comando automatico va riconosciuto', 'Un comando nascosto parte da solo'],
  'pc.autoruns.extensions': ['avvio', 'Un’estensione del browser va controllata'],
  'pc.autoruns.unquoted': ['avvio', 'Un servizio può avviare il file sbagliato'],
  'pc.autoruns.tasks': ['avvio', 'Un’attività pianificata va controllata', 'Un’attività pianificata va vista subito'],
  'pc.ram': ['memoria', 'Il PC ha poca memoria', 'Il PC ha troppo poca memoria'],
  'pc.ramuse': ['memoria', 'è quasi piena'],
  'pc.ram.channel': ['memoria', 'I moduli sono negli slot sbagliati'],
  'pc.ram.speed': ['memoria'],
  'pc.ramtest': ['memoria', undefined, 'Il test ha trovato errori'],
  'pc.memdiag': ['memoria', undefined, 'Windows ha trovato errori nella memoria'],
  'pc.cpuload': ['memoria', 'Il processore era quasi al limite'],
  'pc.cpubench': ['memoria', 'Il processore rallenta sotto sforzo'],
  'pc.procs.unreadable': ['memoria'],
  'pc.space.*': ['disco', 'si sta riempiendo', 'è quasi pieno'],
  'pc.spacereclaim.*': ['disco'],
  'pc.disk.*': ['disco', 'va tenuto d’occhio', 'sta cedendo'],
  'pc.diskbench.*': ['disco', 'va più piano del normale'],
  'pc.systemdisk': ['disco', 'Windows sta su un disco lento'],
  'pc.fs': ['disco', 'va controllato', 'di Windows va riparato'],
  'pc.events.disk': ['disco', 'ha dato errori', 'dà molti errori'],
  'pc.events.shutdown': ['stabilita', 'si è spento male più volte'],
  'pc.events.bsod': ['stabilita', 'C’è stata una schermata blu', 'Ci sono state più schermate blu'],
  'pc.events.whea': ['stabilita', 'L’hardware corregge troppi errori', 'L’hardware segnala errori gravi'],
  'pc.crash.driver': ['stabilita', 'Un driver torna nelle schermate blu'],
  'pc.crash.code': ['stabilita', 'La stessa schermata blu si ripete'],
  'pc.crash.settings': ['stabilita', 'Le schermate blu non si salvano'],
  'pc.crash.access': ['stabilita'],
  'pc.apps': ['stabilita', 'Qualche programma si chiude da solo', 'Un programma continua a chiudersi'],
  'pc.reliability': ['stabilita', 'Windows ha avuto molti errori', 'Windows è molto instabile'],
  'pc.devices': ['stabilita', 'Un dispositivo ha un problema', 'Un dispositivo importante non funziona'],
  'pc.drivers.signing': ['stabilita', 'accetta driver non verificati', 'accetta driver non verificati'],
  'pc.drivers.old': ['stabilita', 'Un driver importante è vecchio'],
  'pc.gpu': ['stabilita', 'Manca il driver della scheda video'],
  'pc.battery': ['stabilita', 'La batteria tiene meno della metà'],
  'pc.printers': ['stabilita', 'La stampa ha un problema'],
  'pc.usb.ports': ['stabilita', 'Una porta USB dà errore', 'Una porta USB dà errore'],
  'pc.usb.speed': ['stabilita', 'Un disco USB va più piano del possibile'],

  // Telefono
  'phone.space': ['spazio', 'si sta riempiendo', 'è quasi pieno'],
  'phone.battery': ['batteria', 'ha un problema', 'non tiene più la carica'],
  'phone.batterytemp': ['batteria', 'scotta', 'è troppo calda'],
  'phone.memory': ['prestazioni', 'La memoria sta finendo'],
  'phone.thermal': ['prestazioni', 'rallenta perché scotta', 'è troppo caldo'],
  'phone.saver': ['prestazioni'],
  'phone.patch': ['sistema', 'non riceve correzioni da mesi'],
  'phone.lock': ['sistema', 'Il telefono si apre senza PIN'],
  'phone.uptime': ['sistema'],

  // Wi-Fi
  'wifi.rssi': ['segnale', 'arriva debole', 'arriva molto debole'],
  'wifi.band': ['segnale', 'usa la banda lenta'],
  'wifi.sticky': ['segnale', 'Il PC è agganciato a un access point lontano'],
  'wifi.roaming': ['segnale'],
  'wifi.aps': ['segnale'],
  'wifi.unavailable': ['segnale'],
  'wifi.room.*': ['segnale', 'va male in una stanza', 'va molto male in una stanza'],
  'wifi.cochannel': ['canale', 'è diviso con altre reti', 'è intasato'],
  'wifi.overlap24': ['canale', 'sta a cavallo di altri canali'],
  'wifi.owncochannel': ['canale', 'I tuoi access point si danno fastidio'],
  'wifi.bssload': ['canale', 'è occupato', 'è saturo'],
  'wifi.width': ['canale', 'è troppo largo'],
  'wifi.networks': ['canale'],
  'wifi.linkrate': ['velocita', 'va piano', 'va al minimo'],
  'wifi.phy': ['velocita', 'usa uno standard vecchio', 'usa uno standard molto vecchio'],
  'wifi.security': ['protezione', 'è superata', 'Chiunque può entrare nel Wi-Fi'],
  'wifi.pmf': ['protezione', 'Chiunque può scollegare i dispositivi'],
  'wifi.wps': ['protezione', 'Il WPS è acceso'],
  'wifi.mixedsec': ['protezione', 'Un access point usa un’altra protezione', 'Un access point è protetto male'],

  // Rete locale
  'lan.gwlatency': ['risposta', 'risponde piano', 'risponde molto piano'],
  'lan.gwloss': ['risposta', 'Qualche risposta si perde', 'Si perdono molte risposte'],
  'lan.jitter': ['risposta', 'risponde a scatti', 'risponde molto a scatti'],
  'lan.gateway': ['risposta', undefined, 'Manca il router'],
  'lan.linkspeed.*': ['cavi', 'lavora a un decimo', 'lavora al minimo'],
  'lan.switchport': ['switch', 'Il collegamento allo switch va male'],
  'lan.vlan1': ['switch', 'Il PC è nella VLAN di fabbrica'],
  'lan.dtp': ['switch', 'Da qui si può passare ad altre VLAN', 'Da qui si vedono più VLAN'],
  'lan.stp': ['switch'],
  'lan.address': ['apparecchi', undefined, 'è senza indirizzo'],
  'lan.dupmac': ['apparecchi', 'Il router ha un doppione da verificare'],
  'lan.neighbors': ['apparecchi'],
  'lan.subnet': ['apparecchi'],
  'lan.ipv6': ['apparecchi'],
  'lan.domain': ['apparecchi'],
  'infra.inventory*': ['apparecchi', 'Gli indirizzi stanno finendo'],

  // Internet e DNS
  'net.latency': ['sito', 'risponde piano', 'risponde molto piano'],
  'net.loss': ['sito', 'Qualche risposta si perde', 'Si perdono molte risposte'],
  'net.jitter': ['sito', 'risponde a scatti', 'risponde molto a scatti'],
  'net.http': ['sito', 'Le pagine si aprono piano', 'Le pagine non si aprono'],
  'net.trace': ['percorso', 'Un passaggio è lento'],
  'net.mtu': ['percorso', 'I pacchetti sono più piccoli del normale'],
  'dns.time': ['nomi', 'arrivano tardi', 'arrivano molto tardi'],
  'dns.compare': ['nomi'],
  'net.speed': ['linea'],
  'net.speed.retrans': ['linea'],
  'net.bufferbloat': ['linea', 'si ingolfa quando è piena', 'si blocca quando è piena'],

  // Router e sicurezza
  'router.ports': ['porte'],
  'router.port.*': ['porte', 'ha una porta di troppo', 'ha una porta pericolosa'],
  'router.web': ['porte'],
  'router.upnp': ['upnp', 'apre porte da solo'],
  'sec.firewall': ['difese', 'Su altre reti il firewall è spento', 'Il firewall è spento'],
  'pc.av': ['difese', 'L’antivirus non è aggiornato', 'Non c’è un antivirus acceso'],
  'pc.defender': ['difese', 'Defender non controlla i file'],
  'pc.threats': ['difese', 'Una minaccia è stata lasciata passare', 'C’è una minaccia da risolvere'],
  'pc.updates': ['difese', 'non si aggiorna da più di due mesi'],
  'pc.updates.failed': ['difese', 'Qualche aggiornamento non è riuscito'],
  'pc.updates.service': ['difese', 'non si aggiorna più da solo', 'non può aggiornarsi'],
  'pc.os': ['difese', 'è a fine supporto', 'non riceve più correzioni'],
  'pc.win11': ['difese', 'Il PC non ha i requisiti di Windows 11'],
  'pc.procs.signature': ['difese', 'Un programma va riconosciuto', 'Un programma è stato alterato'],
  'pc.procs.listen': ['difese', 'Un programma va controllato: ascolta la rete', 'Un programma ascolta la rete senza firewall'],
  'pc.procs.lookalike': ['difese', 'Un programma imita un file di Windows'],
  'pc.encryption': ['accessi', 'Il disco si può leggere'],
  'pc.secureboot': ['accessi', 'L’accensione non è protetta'],
  'pc.tpm': ['accessi'],
  'pc.uac': ['accessi', 'non chiede più conferma', 'Il controllo degli account è spento'],
  'pc.autologon': ['accessi', 'Si entra senza password', 'La password è scritta in chiaro'],
  'pc.lock': ['accessi'],
  'pc.accounts': ['accessi', 'Gli account sono troppo aperti'],
  'pc.rdp': ['accessi', undefined, 'Il desktop remoto è poco protetto'],
  'pc.backup': ['accessi', 'L’ultimo backup non è riuscito'],
  'pc.restore': ['accessi', 'Non c’è un punto a cui tornare'],

  // Infrastruttura
  'lan.snmp.*': ['apparati', 'si lascia leggere in chiaro', 'usa la parola d’ordine di fabbrica'],
  'infra.seg': ['separazione', 'non è completa', 'Da qui si arriva dove non si dovrebbe'],
  'lan.vlans': ['separazione'],
  'infra.services': ['servizi', 'risponde piano', 'non risponde'],
  'infra.cert.*': ['servizi', 'Un certificato va sistemato', 'Un certificato va sistemato subito'],
  'assess.*': ['autovalutazione', 'Restano cose da completare', 'Mancano cose essenziali'],
};

/** Lo stesso giudizio detto meglio, quando l'identificativo comincia così e il valore, o il verdetto, è questo. */
export const CASI: [id: string, quando: RegExp, risposta: string][] = [
  ['lan.gwloss', /^nessuna risposta$/, 'non risponde'],
  ['lan.address', /^nessuna$/, 'non è collegato a nessuna rete'],
  ['net.http', /^pagina di accesso$/, 'C’è una pagina di accesso da completare'],
  ['infra.inventory', /al posto degli altri/, 'Risponde quasi tutta la rete'],
  ['net.latency', /^nessuna risposta$/, 'non risponde'],
  ['dns.time', /^nessuna risposta$/, 'non arrivano'],
  ['wifi.security', /^Aperta/, 'Il Wi-Fi non ha protezione'],
  ['pc.encryption', /protezione attiva$/, 'Manca la chiave di ripristino'],
  ['pc.printers', /^servizio/, 'Il servizio di stampa è fermo'],
  ['infra.cert.', /^scaduto/, 'Un certificato è scaduto'],
  // I segnali del disco vengono dal più grave: se il primo è il calore o l'usura non è un guasto.
  ['pc.disk.', /^Windows (considera|non riporta)[^.]*\. (Temperatura alta|Avviso critico NVMe: la temperatura)/, 'è troppo caldo'],
  ['pc.disk.', /^Windows (considera|non riporta)[^.]*\. Ha consumato il/, 'è quasi consumato'],
  ['lan.snmp.', /^Letto in sola lettura con SNMPv3[^.]*\. (DES|MD5) è/, 'usa una protezione superata'],
];

const PREFISSI = Object.keys(FRASI)
  .filter((k) => k.endsWith('*'))
  .map((k) => k.slice(0, -1))
  .sort((a, b) => b.length - a.length);
export const frase = (id: string): Frase | undefined => FRASI[id] ?? FRASI[`${PREFISSI.find((p) => id.startsWith(p))}*`];

/** Le risposte sono per avvisi e problemi: di un consiglio direbbero una cosa falsa, e resta il titolo del motore. */
const parole = (f: Finding) => {
  if (f.severity !== 'warn' && f.severity !== 'crit') return f.title;
  const q = frase(f.id);
  return CASI.find(([id, v]) => f.id.indexOf(id) === 0 && (v.test(f.value) || v.test(f.verdict)))?.[2] ?? (f.severity === 'crit' ? q?.[2] ?? q?.[1] : q?.[1]) ?? f.title;
};
/** Se ha misurato un telefono si parla di lui: «PC» e «telefono» vogliono gli stessi articoli. */
const detta = (f: Finding, t: string) => (f.metric.endsWith(SUL_TELEFONO) ? t.replace(/\bPC\b/g, 'telefono') : t);
const grande = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** La risposta in poche parole di un avviso o di un problema: «È quasi pieno». */
export const risposta = (f: Finding): string => detta(f, grande(parole(f)));
/** La stessa risposta come frase intera: «Il disco è quasi pieno». */
export function fraseIntera(f: Finding): string {
  const t = parole(f), chi = Object.values(STELLE).flat().find((s) => s.id === frase(f.id)?.[0])?.chi;
  return detta(f, chi && t.charAt(0) !== t.charAt(0).toUpperCase() ? `${chi} ${t}` : t);
}

const cento = (f: Finding) => (f.numeric === undefined ? '' : `${Math.round(f.numeric)} %`), su = (f: Finding) => f.value.split(' ')[0].replace('/', ' su ');
/** Dove il primo pezzo del valore non basta, o ingannerebbe. */
const BREVI: Record<string, (f: Finding) => string> = {
  'pc.space.*': cento,
  'pc.ramuse': cento,
  'pc.battery': cento,
  'phone.space': cento,
  'phone.memory': (f) => f.value.split(' disponibili')[0],
  // «Prestazioni: forte» direbbe il contrario.
  'phone.thermal': (f) => (f.severity === 'ok' ? '' : `freno ${f.value}`),
  'phone.patch': (f) => (f.numeric ? num(f.numeric, 'giorno fa', 'giorni fa') : 'oggi'),
  // «Attenzione 100 %» direbbe la vita che resta: di un disco troppo caldo si scrivono i gradi.
  'pc.disk.*'(f) {
    const [, stato, vita] = /: (\S+)(?: (\d+ %))?/.exec(f.value) ?? ['', ''], perche = parole(f);
    return perche === 'è troppo caldo' ? /\d+ °C/.exec(f.value)![0] : perche === 'è quasi consumato' ? `vita ${vita}` : f.severity === 'ok' && vita ? `${stato} ${vita}` : stato;
  },
  'pc.av': () => '',
  'pc.fs': (f) => (/^[A-Z]:/.exec(f.value) ?? [''])[0],
  'pc.reboot': (f) => (f.severity === 'ok' ? 'nessuno' : 'in sospeso'),
  'pc.apps': (f) => (f.numeric ? num(f.numeric, 'volta', 'volte') : f.value),
  'pc.events.disk': (f) => (f.numeric ? num(f.numeric, 'evento', 'eventi') : f.value),
  'pc.devices': (f) => (f.numeric ? `${f.numeric} con problemi` : 'nessuno'),
  'pc.os': (f) => /\d\dH\d/.exec(f.value)?.[0] ?? '',
  'pc.updates': (f) => (f.numeric ? num(f.numeric, 'giorno fa', 'giorni fa') : 'oggi'),
  'pc.encryption': (f) => (/non cifrato/.test(f.value) ? 'non cifrato' : /attiva$/.test(f.value) ? 'cifrato' : /cifrato/.test(f.value) ? 'non protetto' : ''),
  'sec.firewall': (f) => (f.severity === 'ok' ? 'acceso' : f.severity === 'crit' ? 'spento' : ''),
  'router.port.*': (f) => `porta ${f.numeric}`,
  'router.upnp': (f) => (f.value.indexOf('attivo') === 0 ? 'acceso' : 'non apre'),
  'wifi.linkrate': (f) => `${f.numeric} Mbit/s`,
  'wifi.cochannel': (f) => (f.numeric ? num(f.numeric, 'rete', 'reti') : 'libero'),
  'wifi.sticky': (f) => `${f.numeric} dB`,
  'dns.compare': (f) => f.value.split(': ').pop()!,
  'infra.seg': su,
  'infra.services': su,
  'infra.cert.*': (f) => (f.numeric === undefined ? '' : f.numeric < 0 ? 'scaduto' : num(f.numeric, 'giorno', 'giorni')),
};
/** Il valore in poche lettere, da scrivere sotto la stella e con la sua luce; vuoto se non ci sta. */
export function valoreBreve(f: Finding): string {
  // Un router che ignora i ping va bene: il «nessuna risposta» del motore sembrerebbe un guasto.
  if (f.severity === 'info' && f.value === 'nessuna risposta') return 'ignora i ping';
  const chiave = FRASI[f.id] ? f.id : `${PREFISSI.find((p) => f.id.startsWith(p))}*`, vedi = /^(\d+) .*da controllare/.exec(f.value);
  if (BREVI[chiave]) return stretto(BREVI[chiave](f));
  const v = vedi ? `${vedi[1]} da vedere` : f.value.split(/ · |, | \(| \/ |: /)[0];
  // Uno stato da solo sembrerebbe quello di tutta la stella: «Protezione: assente», quando manca solo un pezzo.
  return /^(attivo|disattivato|assente|nessun[oa]|fallita)$/.test(v) ? '' : stretto(v);
}
const stretto = (t: string) => ((v) => (v.length <= 16 ? v : ''))(t.trim().replace(/^-(?=\d)/, '−'));
