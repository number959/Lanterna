import type { Action, ActionStep } from '../types';
import type { Metric } from './metrics';

// Le parole del telefono Android. Chi misura non è un PC Windows: qui stanno le spiegazioni e i passi che cambiano, e
// l'elenco di quello che su un telefono non esiste. Quello che non c'è qui vale così com'è anche per il telefono.

/** Il segno delle spiegazioni per il telefono: METRICS ha «wifi.rssi» e «wifi.rssi@telefono». */
export const SUL_TELEFONO = '@telefono';
export const misuraBase = (id: string) => id.replace(SUL_TELEFONO, '');

const PER_TELEFONO: Record<string, (m: Metric) => Partial<Metric>> = {
  'wifi.rssi': () => ({
    limits: 'Due telefoni nello stesso punto possono dare valori molto diversi, e conta anche come lo tieni in mano: si confrontano solo misure dello stesso telefono, tenuto allo stesso modo. Il valore varia di qualche dB anche da fermi. Android non dà il rumore di fondo, quindi il rapporto segnale/rumore (SNR) non è misurabile da qui.',
  }),
  'wifi.linkrate': () => ({
    what: 'La velocità con cui il telefono e il router si sono accordati a trasmettere in questo momento (PHY rate). Dipende da standard Wi-Fi, larghezza di canale, numero di antenne e qualità del segnale, e cambia continuamente.',
    limits: 'Il valore è istantaneo: a telefono fermo può scendere per risparmiare energia. Da Android 17 il sistema lo aggiorna solo quando cambia di almeno il 20 %.',
  }),
  'wifi.phy': () => ({
    why: 'La connessione usa lo standard più recente supportato da *entrambi*: un router Wi-Fi 6 con un telefono Wi-Fi 4 va alla velocità del Wi-Fi 4. Se il limite è il telefono, la rete non ha niente da sistemare.',
  }),
  'wifi.networks': () => ({
    limits: 'Android dà l\'elenco solo con il permesso di posizione precisa e la posizione accesa, e concede quattro ricerche ogni due minuti: un elenco vuoto non vuol dire che intorno non ci siano reti. Le reti a 6 GHz possono mancare.',
  }),
  'wifi.aps': (m) => scambia(m, 'limits'),
  'wifi.sticky': (m) => scambia(m, 'what'),
  'wifi.roaming': (m) => scambia(m, 'limits'),
  'wifi.survey': (m) => ({
    ...scambia(m, 'why', 'scale'),
    what: 'Una misura di 30 secondi fatta con questo telefono, fermo nel punto in cui si lavora: il segnale ricevuto, che Android rilegge circa ogni 3 secondi (mediana, minimo, 10° percentile per i cali, escursione tra massimo e minimo), l\'access point a cui il telefono è collegato e le velocità radio; in parallelo un ping al router ogni 200 ms, solo se il suo indirizzo è privato (perdite, tempo di risposta, jitter). Alla fine, se scelto, una sola ricerca: gli altri access point della stessa rete, le reti dei vicini sullo stesso canale (solo come numeri) e l\'occupazione del canale dichiarata dall\'access point. Con più punti nella stessa stanza conta il peggiore.',
    limits: 'Le soglie: -67 dBm (Cisco, voce su Wi-Fi), -72 dBm (Juniper Mist, copertura predefinita) e, per scelta di Polaris, -80 dBm per il problema. I valori valgono per questo telefono, tenuto sempre allo stesso modo: un PC o un altro telefono nello stesso punto riceve in modo diverso. In 30 secondi le letture vere del segnale sono una decina: i cali più brevi non si vedono, le perdite dei ping sì. Il segnale è quello che il telefono riceve dall\'access point: nell\'altra direzione può essere più debole. Il router risponde ai ping con il suo processore, quando ha tempo: per questo il tempo di risposta conta solo se ci sono anche perdite. Muovendoti il segnale cambia: la misura vale solo per il punto in cui la fai.',
  }),
  'lan.address': (m) => scambia(m, 'label', 'why', 'scale'),
  'lan.gateway': (m) => scambia(m, 'scale'),
  'lan.gwlatency': (m) => scambia(m, 'what'),
  'lan.linkspeed': () => ({ what: 'La velocità negoziata tra l\'adattatore di rete del telefono e il router o lo switch: tipicamente 100, 1000 (gigabit) o 2500 Mbit/s.' }),
  'lan.subnet': (m) => scambia(m, 'what'),
  'lan.domain': () => ({
    what: 'Se la connessione riceve un suffisso DNS aziendale con DNS interni. In questi casi nomi, accessi, cartelle condivise e criteri dipendono dai server della rete.',
    why: 'Il consiglio di passare a un DNS pubblico, utile in casa, in una rete con dominio fa danni: i DNS pubblici non conoscono i nomi interni, e server e controller di dominio non si trovano più.',
    scale: [{ range: 'dominio rilevato', severity: 'info', meaning: 'I DNS si gestiscono sui server: Polaris non suggerisce di cambiarli.' }],
  }),
  'net.speed': () => ({
    why: 'Dice quanta banda arriva davvero al telefono, in entrambi i versi: l\'upload conta per videochiamate, backup nel cloud e invio di immagini. Dal telefono si misura anche il Wi-Fi: un valore molto sotto il contratto va confermato vicino al router e poi con la misura certificata AGCOM.',
  }),
  // Qui i ping dell'analisi partono ogni 100 ms, quelli del test di velocità ogni 250 come sul PC.
  'net.bufferbloat': (m) => ({ what: m.what.replace('Le sonde sono le stesse dell\'analisi (ping verso 1.1.1.1 ogni 250 ms, oppure connessioni TCP ogni 500 ms se i ping sono bloccati) e viaggiano', 'Le sonde sono ping verso 1.1.1.1 ogni 250 ms, oppure connessioni TCP ogni 500 ms se i ping sono bloccati, e viaggiano') }),
  'infra.inventory': () => ({
    what: 'Il censimento dei dispositivi della rete a cui è collegato il telefono, eseguito solo su richiesta esplicita: un ping a ogni indirizzo con ritmo prudente, un secondo giro per chi dorme, i nomi dal DNS inverso, dagli annunci in rete e da NetBIOS. Nessuna scansione di porte.',
    limits: 'Restano invisibili i dispositivi spenti o in sospensione profonda e quelli di altre sottoreti. Se la rete isola i client, come fanno di solito le reti ospiti, si vede solo il router. Se un apparato risponde al posto degli altri, tutti gli indirizzi sembrano occupati. Android non dà alle app gli indirizzi MAC, quindi nemmeno il produttore: quelli stanno nel pannello del router. Delle sottoreti più ampie di /22 si esamina solo il blocco /24 del telefono.',
  }),
  'infra.seg': (m) => scambia(m, 'what'),
  'infra.cert': (m) => ({
    what: m.what.replace(', richiesta di un certificato client e come Windows lo valuta su questo PC', ' e richiesta di un certificato client'),
    scale: m.scale?.map((s) => ({ ...s, range: s.range.replace(/, attendibile su questo PC| non attendibile su questo PC|; catena incompleta.*|; firma non valida.*/, '') })),
    limits: m.limits?.replace(/L'attendibilità è quella[^.]*\./, 'Dal telefono non si verifica se il certificato è attendibile, né la firma e la catena: lo dice Polaris su un PC della struttura.'),
  }),
  'lan.vlans': () => ({
    what: 'Le altre reti e VLAN che Polaris conosce senza che tu le scriva: letture SNMP di router e switch fatte con le tue credenziali, inventari eseguiti attraverso il router, server DNS e DHCP in altre reti. Ogni rete riporta le fonti da cui risulta.',
    limits: 'Ogni fonte vede solo una parte: SNMP quelle del dispositivo letto. Gli annunci dello switch non arrivano in Wi-Fi. Una /24 ricavata dall\'indirizzo di un server è presunta. Le reti ospiti isolate da tutto non compaiono in nessuna fonte.',
  }),
};

/** Dove «PC» è solo chi misura basta scambiare la parola: vuole gli stessi articoli. */
const scambia = (m: Metric, ...campi: (keyof Metric)[]): Partial<Metric> =>
  JSON.parse(JSON.stringify(campi.reduce((o, k) => ({ ...o, [k]: m[k] }), {})).replace(/\bPC\b/g, 'telefono')) as Partial<Metric>;

/** Le spiegazioni che cambiano su un telefono. */
export const misureTelefono = (list: Metric[]): [string, Metric][] =>
  list.filter((m) => PER_TELEFONO[m.id]).map((m) => [m.id + SUL_TELEFONO, { ...m, ...PER_TELEFONO[m.id](m) }]);

/** Misure e azioni che su un telefono non esistono: Android non le dà, o parlano di Windows e del cavo del PC. */
const SOLO_PC = ['wifi.quality', 'wifi.retry', 'lan.neighbors', 'lan.dupmac', 'lan.switchport', 'lan.dtp', 'lan.vlan1', 'lan.stp', 'sec.firewall',
  'use-ethernet', 'update-wifi-driver', 'check-arp', 'check-duplex', 'enable-firewall'];
export const soloPC = (id: string) => id.indexOf('pc.') === 0 || SOLO_PC.indexOf(id) >= 0;

const nelRouter = (text: string, open?: string): ActionStep => ({ text, where: 'router', ...(open ? { open } : {}) });

// I nomi dei menu di Android cambiano con la marca: il primo è quello di Android, tra parentesi quello di Samsung.
const PASSI: Record<string, (a: Action) => Partial<Action>> = {
  'use-5ghz': (a) => ({ steps: [...senzaPC(a), 'Sul telefono la banda non si sceglie: apri Impostazioni > Rete e Internet > Internet (Samsung: Connessioni > Wi-Fi) e collegati alla rete con il nome dei 5 GHz.'] }),
  'restart-network': (a) => ({
    title: 'Riavvia il router e ricollega il telefono',
    steps: [...senzaPC(a).slice(0, 1), 'Spegni il Wi-Fi del telefono, aspetta dieci secondi e riaccendilo: chiede un indirizzo nuovo.', 'Se resta senza rete, elimina la rete Wi-Fi salvata sul telefono e ricollegati con la password.'],
    check: 'Ripeti l\'analisi: il telefono deve avere un indirizzo valido e raggiungere router e Internet senza perdite.',
  }),
  'check-dhcp': (a) => ({
    why: 'Senza un indirizzo del router il telefono non naviga: o il server DHCP è spento, o ha finito gli indirizzi.',
    steps: ['Riavvia il router e ricollega il telefono.', ...senzaPC(a).slice(1, 2), 'Sul telefono, nei dettagli della rete Wi-Fi, le impostazioni IP devono essere su DHCP e non su un indirizzo statico.'],
    check: 'Ripeti l\'analisi: il telefono deve avere un indirizzo della stessa rete del router.',
  }),
  'change-dns': (a) => ({
    steps: [...senzaPC(a).slice(0, 3), 'Solo per questo telefono: Impostazioni > Rete e Internet > DNS privato (Samsung: Connessioni > Altre impostazioni di rete > DNS privato; se non c\'è, cerca «DNS privato» nelle Impostazioni), e scrivi un nome come dns.quad9.net, one.one.one.one o dns.google. Le richieste viaggiano cifrate.'],
  }),
  'contact-isp': (a) => ({
    steps: ['Ripeti l\'analisi in orari diversi, a due o tre metri dal router, per escludere il Wi-Fi.', a.steps[1], 'Contatta l\'assistenza tecnica dell\'operatore indicando che il problema c\'è anche accanto al router e dopo il riavvio del modem.', a.steps[3]],
    check: 'Dopo l\'intervento dell\'operatore ripeti l\'analisi negli stessi orari e nello stesso punto, e confronta i rapporti.',
  }),
  'upgrade-router': (a) => ({
    title: 'Valuta un router o un access point più moderno',
    steps: ['Punta ad almeno Wi-Fi 6 (802.11ax).', a.steps[2]],
  }),
  'speed-compare-contract': (a) => ({
    steps: [a.steps[0], 'Ripeti il test di velocità a due o tre metri dal router, sui 5 GHz, con gli altri dispositivi fermi e nessun download, backup o aggiornamento in corso, in almeno tre orari diversi (mattina, sera, notte).', ...a.steps.slice(2)],
  }),
  'speed-test-cable': () => ({
    title: 'Ripeti il test di velocità vicino al router',
    why: 'In Wi-Fi il test misura anche il Wi-Fi: segnale, canale affollato e altri dispositivi in onda abbassano il risultato. Accanto al router, sui 5 o 6 GHz, il Wi-Fi pesa molto meno.',
    steps: ['Mettiti a due o tre metri dal router, senza muri in mezzo, e controlla nella pagina Wi-Fi di essere sui 5 o 6 GHz.', 'Ferma download, backup e aggiornamenti sugli altri dispositivi.', 'Ripeti il test di velocità dalla pagina Internet.'],
    check: 'Se lì il risultato è molto più alto, il limite era il Wi-Fi nel punto di prima. Se resta basso, la linea va misurata da un PC con il cavo.',
  }),
  'separate-iot': () => ({ check: 'Ripeti l\'inventario dei dispositivi con il telefono collegato alla rete principale: quelli spostati non devono più comparire.' }),
  'fix-roaming': (a) => ({
    steps: [...senzaPC(a), 'Sul telefono non c\'è niente da impostare: se resta agganciato all\'access point lontano, spegni e riaccendi il Wi-Fi.'],
    check: 'Ripeti la mappa del Wi-Fi: in ogni stanza il telefono deve risultare collegato all\'access point con il segnale migliore.',
  }),
  'survey-place-ap': () => ({ check: 'Ripeti la mappa con lo stesso telefono, tenuto allo stesso modo e negli stessi punti, e confronta le stanze prima e dopo.' }),
  'band-steering': (a) => ({ why: a.why.replace('il PC', 'il telefono'), steps: senzaPC(a), check: a.check?.replace('il PC', 'il telefono') }),
  'avoid-24-interference': (a) => ({ steps: a.steps.map((s) => (typeof s === 'string' ? s.replace('router, access point e PC', 'router e access point') : s)) }),
  'test-segmentation': (a) => ({ why: a.why.replace('del PC', 'del telefono') }),
  'identify-devices': (a) => ({
    steps: [nelRouter('Apri nel pannello del router l\'elenco dei dispositivi collegati: lì ci sono il nome e spesso il produttore, che Android non dà alle app.', 'router-panel'), ...a.steps.slice(1)],
  }),
  'trust-internal-ca': (a) => ({
    why: 'Sui dispositivi interni i certificati autofirmati o di una CA privata sono normali, ma se le postazioni non li riconoscono gli utenti vedono un avviso a ogni accesso e imparano ad accettarlo: così non si accorgerebbero di un servizio contraffatto. La fiducia va decisa una volta, da chi gestisce la rete, non a ogni avviso.',
    steps: [a.steps[0], 'Distribuisci alle postazioni il certificato della CA interna, o quello autofirmato del dispositivo: con un dominio si fa con i Criteri di gruppo, senza dominio una postazione alla volta.', ...a.steps.slice(3)],
    check: 'Su una postazione il browser non deve più mostrare l\'avviso. Dal telefono l\'attendibilità non si verifica.',
  }),
  'check-cable': (a) => ({ steps: senzaPC(a) }),
};

/** Senza i passi che aprono un pannello di Windows o si fanno in un prompt. */
const senzaPC = (a: Action) => a.steps.filter((s) => typeof s === 'string' || (!s.cmd && (!s.open || s.where === 'router')));

/** L'azione come si fa da un telefono: stesso identificativo, passi possibili. */
export const azioneTelefono = (a: Action): Action => (PASSI[a.id] ? { ...a, ...PASSI[a.id](a) } : a);
