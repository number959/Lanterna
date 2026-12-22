// Dai numeri alle parole. Funzioni pure: una lettura al secondo entra, escono valori con giudizio, quattro risposte e una frase.
// Soglie: quelle che Polaris usa già (survey.ts e analyze.ts); rumore, margine e ripetizioni dalla ricerca, §4.
// Le regole della frase sono nel progetto, §6.3: prima i fatti, poi la causa più grave, poi il sintomo più grave.
const n1 = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
const meno = (v) => String(Math.round(v)).replace('-', '−');
const al = (v) => `${/^(8|11|8\d)$/.test(String(Math.round(v))) ? 'all’' : 'al '}${Math.round(v)} %`;
const mediana = (v) => (v.length ? [...v].sort((a, b) => a - b)[v.length >> 1] : undefined);
const PESO = { niente: 0, ok: 1, info: 2, attenzione: 3, problema: 4 };
export const peggiore = (g) => g.reduce((a, b) => (PESO[b] > PESO[a] ? b : a), 'niente');
/** Temperatura di colore di un giudizio: azzurro bene, ambra così così, rosso male. */
export const CALDO = { niente: 0.2, ok: -0.45, info: 0.3, attenzione: 0.68, problema: 1 };

// Una scala: da dove a dove, e i gradini dal migliore al peggiore. `su`: più alto è meglio.
const SCALE = {
  segnale: { da: -90, a: -40, su: true, g: [[-60, 'ottimo', 'ok'], [-67, 'buono', 'ok'], [-72, 'sufficiente', 'info'], [-80, 'debole', 'attenzione'], [-999, 'molto debole', 'problema']] },
  rumore: { da: -100, a: -70, g: [[-92, 'basso', 'ok'], [-85, 'un po’ alto', 'attenzione'], [999, 'alto', 'problema']] },
  margine: { da: 0, a: 50, su: true, g: [[25, 'largo', 'ok'], [20, 'al limite', 'info'], [10, 'stretto', 'attenzione'], [-999, 'quasi nullo', 'problema']] },
  risposta: { da: 0, a: 80, g: [[20, 'pronta', 'ok'], [50, 'lenta', 'attenzione'], [999, 'molto lenta', 'problema']] },
  varia: { da: 0, a: 50, g: [[9.99, 'regolari', 'ok'], [29.99, 'irregolari', 'attenzione'], [999, 'molto irregolari', 'problema']] },
  persi: { da: 0, a: 10, g: [[1, 'nessuna o quasi', 'ok'], [4.99, 'qualcuna', 'attenzione'], [999, 'troppe', 'problema']] },
  ripetuti: { da: 0, a: 40, g: [[10, 'normali', 'ok'], [20, 'tanti', 'attenzione'], [999, 'troppi', 'problema']] },
  occupato: { da: 0, a: 100, g: [[40, 'scorrevole', 'ok'], [70, 'trafficato', 'attenzione'], [999, 'intasato', 'problema']] },
  velocita: { da: 0, a: 900, su: true, g: [[400, 'alta', 'ok'], [144, 'adeguata', 'ok'], [54, 'limitata', 'attenzione'], [-999, 'molto bassa', 'problema']] },
};
const giudica = (id, v) => {
  const s = SCALE[id], [, parola, tono] = s.g.find(([x]) => (s.su ? v >= x : v <= x));
  return { parola, tono };
};
export const scala = (id) => SCALE[id];

const male = (t) => t === 'attenzione' || t === 'problema';
const FORTE = -75; // un vicino conta se arriva oltre -75 dBm
/** I vicini che dividono il canale: la parte di banda in comune. */
export const sopra = (c) => c.vicini.filter((v) => (c.banda === '2,4' ? Math.abs(v.canale - c.canale) < 4 : Math.floor(v.canale / 16) === Math.floor(c.canale / 16) && Math.abs(v.canale - c.canale) < 16) && v.dbm > FORTE);
/** Le protezioni e il loro giudizio: gli stessi dell'analisi. */
const PROTEZIONE = {
  WPA3: { parola: 'attuale', tono: 'ok' }, WPA2: { parola: 'va ancora bene', tono: 'ok' }, 'WPA2 con TKIP': { parola: 'superata', tono: 'attenzione' },
  WPA: { parola: 'si viola', tono: 'problema' }, WEP: { parola: 'si viola', tono: 'problema' }, aperta: { parola: 'nessuna', tono: 'problema' }, 'aperta, cifrata': { parola: 'per gli ospiti', tono: 'info' },
};
const vero = (r) => [r * 0.5, r * 0.67].map((x) => Math.round(x / 10) * 10);

/** I valori di una lettura, divisi nelle quattro domande. */
export function leggi(c, sensore) {
  const val = (id, nome, numero, unita, che, fare, da, extra = {}) => {
    const v = c[id] ?? extra.v, g = v === undefined ? { parola: 'non misurato', tono: 'niente' } : extra.giudizio ?? (SCALE[id] ? giudica(id, v) : { parola: '', tono: 'niente' });
    return { id, nome, numero, unita, che, da, v, scala: SCALE[id] && v !== undefined ? id : null, ...g, fare: male(g.tono) ? fare : '', perche: extra.perche, detto: extra.detto };
  };
  const manca = 'Windows non lo dice. Lo misura il sensore.', vic = sopra(c), [a, b] = vero(c.rx ?? 0), caduta = !c.collegato;
  const forte = vic.reduce((m, v) => Math.max(m, v.dbm), -999);
  const margine = c.rumore === undefined || caduta ? undefined : c.rssi - c.rumore, lenta = giudica('risposta', c.risposta), muto = c.persi >= 100;
  const arriva = [
    val('segnale', 'Segnale', caduta ? '—' : meno(c.rssi), 'dBm', 'Quanto forte arriva l’access point. Più è vicino a zero, meglio è. Tre dB in meno sono metà della potenza.', 'Avvicinati, togli ostacoli o sposta l’access point. Se il posto è questo, qui ne serve un altro.', 'scheda del PC, ogni secondo', { v: caduta ? undefined : c.rssi, perche: 'il PC non è collegato' }),
    val('rumore', 'Rumore', c.rumore === undefined ? '—' : meno(c.rumore), 'dBm', 'Il fruscio di fondo sul canale: microonde, telecamere senza fili, motori. Più è basso, meglio è.', 'Spegni un apparecchio alla volta finché scende, oppure cambia canale o banda.', 'sensore, ogni secondo', { perche: manca, detto: `Il rumore è un po’ alto: ${meno(c.rumore)} dBm.` }),
    val('margine', 'Margine sul rumore', margine === undefined ? '—' : Math.round(margine), 'dB', 'Di quanto il segnale esce dal fruscio. È questo che decide la velocità, non il segnale da solo.', 'O alzi il segnale, avvicinandoti, o abbassi il rumore, togliendo il disturbo.', 'segnale meno rumore', { v: margine, perche: caduta ? 'il PC non è collegato' : manca, detto: `Il segnale esce dal rumore solo di ${Math.round(margine)} dB.` }),
    val('ap', 'Access point', caduta ? '—' : c.ap, '', c.migliore - c.rssi >= 8 ? `Quello a cui il PC è collegato. Un altro della stessa rete arriva più forte di ${Math.round(c.migliore - c.rssi)} dB${c.rssi < -67 ? '.' : ', ma il segnale di adesso basta.'}` : 'Quello a cui il PC è collegato. È il più forte della sua rete, in questo punto.', '', 'scheda del PC ed elenco delle reti', { v: caduta ? undefined : 1, giudizio: { parola: '', tono: 'niente' }, perche: 'il PC non è collegato' }),
  ];
  const corre = [
    val('velocita', 'Velocità del collegamento', caduta ? '—' : `${c.rx} / ${c.tx}`, 'Mbit/s', caduta ? '' : `La velocità a cui il PC e l’access point si parlano adesso, in ricezione e in invio. Quella vera di un file sta tra la metà e due terzi: qui da ${a} a ${b} Mbit/s.`, 'Guarda prima il segnale, poi chi altro parla sul canale.', 'scheda del PC, ogni secondo', { v: caduta ? undefined : c.rx, perche: 'il PC non è collegato', detto: `Il collegamento va piano: ${c.rx} Mbit/s.` }),
    val('risposta', 'Risposta del router', caduta || muto ? '—' : Math.round(c.risposta), 'ms', 'Quanto ci mette il router a rispondere. In Wi-Fi bastano pochi millesimi. Da solo un tempo alto non è un guasto: il router risponde quando ha tempo. Conta se intanto si perde qualcosa.', 'Guarda chi altro parla sul canale e quanti invii si ripetono.', 'cinque prove al secondo verso il router', { v: caduta || muto ? undefined : c.risposta, giudizio: lenta.tono === 'ok' || c.persi > 0 ? lenta : { ...lenta, tono: 'info' }, perche: caduta ? 'il PC non è collegato' : 'il router non risponde più', detto: `Il router ci mette ${Math.round(c.risposta)} millesimi a rispondere, e qualcosa si perde.` }),
    val('varia', 'Regolarità delle risposte', caduta || muto ? '—' : n1(c.varia), 'ms', 'Di quanto cambia il tempo da una risposta all’altra (jitter). È quello che fa scattare una chiamata: sotto i 10 ms non si sente.', 'Guarda il canale: di solito è affollato, o il segnale è debole.', 'cinque prove al secondo verso il router', { v: caduta || muto ? undefined : c.varia, perche: caduta ? 'il PC non è collegato' : 'il router non risponde più', detto: `Il router risponde a singhiozzo: da una prova all’altra cambia di ${Math.round(c.varia)} millesimi.` }),
    val('persi', 'Risposte perse', caduta ? '—' : n1(c.persi), '%', 'Le prove rimaste senza risposta negli ultimi 15 secondi. Oltre l’1 % le chiamate cominciano a scattare.', 'Cerca la causa nel segnale, nel rumore e nel canale, in quest’ordine.', 'prove verso il router', { v: caduta ? undefined : c.persi, perche: 'il PC non è collegato', detto: muto ? 'Il router ha smesso di rispondere.' : `Il router non risponde a ${Math.max(2, Math.round(c.persi))} prove su 100.` }),
    val('ripetuti', 'Invii ripetuti', caduta ? '—' : Math.round(c.ripetuti), '%', 'Quante volte il PC ha dovuto rispedire la stessa cosa. Qualcuna è normale; tante vogliono dire disturbi o segnale debole.', 'Se il segnale è buono, il problema è nell’aria: rumore o canale affollato.', 'contatori della scheda, se il driver li tiene', { v: caduta ? undefined : c.ripetuti, perche: 'il PC non è collegato', detto: `Il PC deve rispedire ${Math.round(c.ripetuti)} invii su 100.` }),
    val('annunci', 'Annunci arrivati', c.annunci === undefined ? '—' : c.annunci, 'su 10', 'L’access point si annuncia dieci volte al secondo. Se ne mancano, qualcosa li copre.', '', 'sensore', { giudizio: c.annunci === undefined ? undefined : { parola: c.annunci < 8 ? 'ne mancano' : 'tutti o quasi', tono: 'niente' }, perche: 'servono tutti gli annunci, e Windows ne mostra solo l’ultimo. Li conta il sensore.' }),
  ];
  const altri = [
    val('reti', 'Reti sul tuo canale', vic.length, vic.length === 1 ? 'altra rete' : 'altre reti', vic.length ? `Sul canale si parla uno alla volta: più reti, più attesa. La più forte è ${vic.find((v) => v.dbm === forte).nome}, ${meno(forte)} dBm.` : 'Sul canale si parla uno alla volta. Qui non c’è nessun altro che arrivi forte.', 'Porta l’access point su un canale più libero.', 'elenco delle reti di Windows, riletto ogni minuto', { v: vic.length, giudizio: vic.length > 3 ? { parola: 'affollato', tono: c.occupato <= 40 ? 'info' : 'attenzione' } : vic.length ? { parola: 'condiviso', tono: 'info' } : { parola: 'libero', tono: 'ok' } }),
    val('occupato', 'Canale occupato', c.occupato === undefined ? '—' : Math.round(c.occupato), '%', 'Per quanto tempo l’access point sente parlare qualcuno. Sopra il 40 % si comincia ad aspettare il proprio turno.', 'Cambia canale, o passa a 5 GHz dove c’è più posto.', 'dichiarato dall’access point', { perche: 'questo access point non lo dichiara' }),
    val('dispositivi', 'Dispositivi collegati', c.dispositivi ?? '—', 'sull’access point', 'Quanti si dividono lo stesso access point. Nessuna soglia: conta quanto trasmettono, non quanti sono.', '', 'dichiarato dall’access point', { giudizio: { parola: '', tono: 'niente' }, perche: 'questo access point non lo dichiara' }),
  ];
  const prot = PROTEZIONE[c.sicurezza] ?? { parola: 'non riconosciuta', tono: 'niente' }, pmf = c.pmf !== 'assente';
  const protetta = [
    val('sicurezza', 'Protezione', c.sicurezza, '', 'WPA3 è la protezione attuale. WPA2 con AES va ancora bene. Rete aperta, WEP e TKIP no.', 'Sull’access point scegli WPA2 con AES o WPA3.', 'annunci dell’access point', { v: 1, giudizio: prot }),
    val('pmf', 'Protezione degli ordini (PMF)', c.pmf, '', 'Firma gli ordini di disconnessione, così nessuno può mandarne di falsi. WPA3 la pretende.', 'Attivala sull’access point: di solito la voce è «PMF» o «802.11w».', 'annunci dell’access point', { v: 1, giudizio: pmf ? { parola: 'bene', tono: 'ok' } : { parola: 'scoperta', tono: 'attenzione' } }),
    val('ordini', 'Ordini di disconnessione (deauth)', c.ordini === undefined ? '—' : c.ordini, 'in 10 secondi', 'I messaggi che dicono ai dispositivi «scollegati». Uno ogni tanto è normale, a raffica no.', 'Attiva la PMF o passa a WPA3: gli ordini falsi smettono di valere.', 'sensore', { giudizio: c.ordini === undefined ? undefined : c.ordini > 20 ? { parola: 'a raffica', tono: 'problema' } : { parola: 'normali', tono: 'ok' }, perche: 'Windows vede solo le proprie disconnessioni. Il sensore li sente tutti.' }),
  ];
  const T = (v) => peggiore(v.map((x) => x.tono)), s = arriva[0], [p, risp, var_, pers, r] = corre;
  const domande = [
    { id: 'arriva', valori: arriva, tono: caduta ? 'problema' : T(arriva), titolo: caduta ? 'Non arriva' : ['attenzione', 'problema'].includes(arriva[1].tono) && s.tono === 'ok' ? 'Arriva, ma c’è rumore' : c.rssi >= -60 ? 'Arriva forte' : c.rssi >= -67 ? 'Arriva bene' : c.rssi >= -72 ? 'Arriva appena' : c.rssi >= -80 ? 'Arriva debole' : 'Quasi non arriva', sotto: caduta ? 'nessun collegamento' : `${meno(c.rssi)} dBm, segnale ${s.parola}` },
    { id: 'corre', valori: corre, tono: caduta ? 'problema' : T(corre), titolo: caduta ? 'Ferma' : muto ? 'Non passa niente' : pers.tono === 'problema' ? 'Perde pezzi' : [risp, var_, pers].some((x) => male(x.tono)) ? 'Va a scatti' : male(p.tono) ? 'Va piano' : male(r.tono) ? 'Corre, ma ripete spesso' : 'Corre', sotto: caduta ? 'in attesa di ricollegarsi' : muto ? 'il router non risponde più' : `${c.rx} Mbit/s, il router risponde in ${Math.round(c.risposta)} ms` },
    { id: 'altri', valori: altri, tono: T(altri), titolo: altri[1].tono === 'problema' ? 'Si aspetta il turno' : vic.length ? `Siete in ${vic.length + 1} sul canale` : altri[1].tono === 'attenzione' ? 'Canale trafficato' : 'Canale libero', sotto: `canale ${c.canale} a ${c.banda} GHz${c.occupato === undefined ? '' : `, occupato ${al(c.occupato)}`}` },
    { id: 'protetta', valori: protetta, tono: T(protetta), titolo: protetta[2].tono === 'problema' ? 'Sotto attacco' : prot.tono === 'problema' ? 'Non è protetta' : pmf && !male(prot.tono) ? 'È protetta' : 'Protetta a metà', sotto: `${c.sicurezza}, PMF ${c.pmf}` },
  ];
  return { domande, vicini: vic };
}

const NUMERI = ['', 'una rete', 'due reti', 'tre reti', 'quattro reti', 'cinque reti', 'sei reti'];
const PIU = (a, b) => peggiore([a, b]);
const LIMITE = -72; // sotto, il segnale è già «debole»: una caduta può essere la distanza
/** Quante volte il PC è rimasto scollegato almeno tre letture di fila: meno di tre può essere un cambio di access point. */
const cadute = (storia) => storia.filter((x, i) => i > 1 && [0, 1, 2].every((k) => !storia[i - k].collegato) && storia[i - 3]?.collegato !== false).length;

/** I fatti: vincono sempre, nell'ordine, e si dicono subito. */
function fatto(c, storia, sensore) {
  const dico = (id, tono, frase, perche, fare, parte) => ({ id, tono, frase, perche, fare, parte, fatto: true });
  const collegate = storia.filter((x) => x.collegato), ultimo = collegate[collegate.length - 1]?.rssi ?? c.rssi, parola = giudica('segnale', ultimo).parola;
  const volte = cadute(storia.slice(-60)), giu = storia.slice(-3).every((x) => !x.collegato), via = storia.slice(-12).map((x) => x.passaggio).filter(Boolean).pop();
  if ((c.ordini ?? 0) > 20) return dico('attacco', 'problema', 'Qualcuno sta buttando fuori i dispositivi.', `${c.ordini} ordini di disconnessione in 10 secondi${ultimo < LIMITE ? '.' : `, e il segnale è ${parola}: non è la distanza.`}`, 'Attiva la protezione degli ordini (PMF) sull’access point, o passa a WPA3: gli ordini falsi non valgono più.', 'protetta');
  if (volte > 1) {
    if (ultimo < LIMITE) return dico('cade', 'problema', `La rete è caduta ${volte} volte in un minuto.`, `Prima di cadere il segnale era sceso a ${meno(ultimo)} dBm: qui il Wi-Fi arriva troppo debole.`, 'Avvicina l’access point, o aggiungine uno.', 'arriva');
    return dico('cade', 'problema', `La rete è caduta ${volte} volte in un minuto.`, `Il segnale era ${parola}: non è la distanza. ${sensore ? 'Ordini di disconnessione non ne arrivano: non sembra un attacco.' : 'Chi ha chiuso, da qui non si vede.'}`, sensore ? 'Guarda l’access point: riavvii, alimentazione, cavo.' : 'Per sapere se è un attacco serve il sensore. Senza, guarda i registri dell’access point.', 'protetta');
  }
  if (!collegate.length) return dico('spento', 'info', 'Il PC non è collegato al Wi-Fi.', 'La lettura va avanti: appena si collega, la pagina si accende da sola.', 'Scegli una rete dall’icona del Wi-Fi, vicino all’orologio.', null);
  if (giu) return dico('giu', 'problema', 'Il PC si è appena scollegato.', ultimo < LIMITE ? `Il segnale era sceso a ${meno(ultimo)} dBm: qui il Wi-Fi non arriva più.` : `Un attimo fa il segnale era ${parola}: non è la distanza.`, ultimo < LIMITE ? 'Torna indietro di qualche passo: di solito si ricollega da solo.' : 'Aspetta qualche secondo: di solito si ricollega da solo.', 'arriva');
  // Una caduta finita da poco resta scritta: chi guardava altrove deve poterla leggere.
  const fine = storia.length - 1 - storia.map((x) => !x.collegato).lastIndexOf(true), avanti = storia.slice(0, storia.length - fine).reverse(), lunga = avanti.findIndex((x) => x.collegato), prima = avanti[lunga]?.rssi;
  if (fine < 12 && fine < storia.length && lunga > 2) return dico('tornato', 'attenzione', `Il PC si è scollegato per ${lunga} secondi, poi è tornato.`, prima < LIMITE ? `Il segnale era sceso a ${meno(prima)} dBm.` : `Il segnale era ${giudica('segnale', prima).parola}: non è la distanza. Chi ha chiuso, da qui non si vede.`, 'Se ricapita, guarda l’access point: riavvii, alimentazione, cavo.', 'arriva');
  if (via?.banda) {
    const [da, a] = via.banda;
    return dico('passaggio', 'info', `Il PC è passato dai ${da} ai ${a} GHz.`, a === '2,4' ? 'I 2,4 GHz arrivano più lontano, ma corrono meno.' : `I ${a} GHz corrono di più, ma arrivano meno lontano.`, a === '2,4' ? 'Se succede da fermo, qui il segnale a 5 GHz è al limite: avvicina l’access point.' : 'Niente da fare.', 'arriva');
  }
  if (via) return dico('passaggio', 'info', `Il PC è passato da ${via.da} ad ${via.a}.`, `Qui arriva più forte di ${via.db} dB. Nel cambio il router ha risposto in ritardo per un attimo.`, 'Se succede camminando è giusto così. Se succede da fermo, i due access point si coprono troppo: abbassa la potenza di uno.', 'arriva');
}

/** Le cause: vince la più grave; a parità, la prima. */
function cause(c, storia, vicini) {
  const out = [], dico = (id, tono, frase, perche, fare, parte) => out.push({ id, tono, frase, perche, fare, parte }), segnale = giudica('segnale', c.rssi);
  const prima = mediana(storia.slice(-26, -14).filter((x) => x.collegato).map((x) => x.rssi)), quieto = mediana(storia.slice(-40, -20).map((x) => x.rumore).filter((x) => x !== undefined));
  if (c.rumore > -85) dico('rumore', 'problema', 'C’è un disturbo che non sembra Wi-Fi.', `Il segnale è ${meno(c.rssi)} dBm, ma il rumore ${c.rumore - quieto > 5 ? `è salito da ${meno(quieto)}` : 'è'} a ${meno(c.rumore)}: il segnale ne esce solo di ${Math.round(c.rssi - c.rumore)} dB.`, c.banda === '2,4' ? 'Cerca un forno a microonde, una telecamera senza fili o un ripetitore video qui vicino. A 5 GHz di solito non si sentono.' : 'Cerca un ripetitore video o un ponte radio qui vicino, o cambia canale.', 'rumore');
  if (c.rssi < -67 && c.migliore - c.rssi >= 8) dico('lontano', PIU(segnale.tono, 'attenzione'), 'Il PC è rimasto attaccato all’access point lontano.', `Quello che usa arriva a ${meno(c.rssi)} dBm. Un altro della stessa rete, all’ultima ricerca, arrivava a ${meno(c.migliore)}.`, 'Spegni e riaccendi il Wi-Fi: si ricollega a quello vicino. Se ricapita, attiva 802.11k e 802.11v sugli access point.', 'arriva');
  if (c.rssi < -67) dico('debole', segnale.tono, prima - c.rssi > 6 ? `Il segnale sta calando: era ${meno(prima)}, adesso è ${meno(c.rssi)} dBm.` : `Il segnale è ${segnale.parola}: ${meno(c.rssi)} dBm.`, c.rssi >= -72 ? 'Posta e navigazione vanno, una videochiamata è al limite.' : c.rssi >= -80 ? 'A questo livello una videochiamata si interrompe.' : 'Qui il collegamento può cadere da un momento all’altro.', 'Avvicinati, o togli quello che c’è in mezzo. Se il posto di lavoro è questo, qui serve un altro access point.', 'arriva');
  const soli = vicini.length ? c.consiglio ?? 'Sposta l’access point su un canale più libero, o usa i 5 GHz.' : 'Guarda chi scarica o guarda video. Se succede sempre, serve un altro access point.';
  if (c.occupato > 40) dico('affollato', c.occupato > 70 ? 'problema' : 'attenzione', `Il canale ${c.canale} è occupato ${Math.round(c.occupato)} secondi su 100.`, vicini.length ? `Sul canale si parla uno alla volta, e qui siete ${NUMERI[Math.min(6, vicini.length + 1)]}: il PC aspetta il suo turno.${segnale.tono === 'ok' ? ` Il segnale invece è ${segnale.parola}.` : ''}` : `Da qui non si sentono altre reti forti. Di solito allora sono i dispositivi di questa rete${c.dispositivi ? `, che adesso ne ha ${c.dispositivi} collegati` : ''}.`, soli, 'altri');
  else if (c.occupato === undefined && vicini.length > 3) dico('affollato', 'attenzione', `Sul canale ${c.canale} ci sono ${NUMERI[Math.min(6, vicini.length + 1)]}, contando la tua.`, 'Si parla uno alla volta. Quanto parlano gli altri, da qui non si vede: questo access point non lo dichiara.', soli, 'altri');
  return out;
}

// I sintomi, dal più importante. Senza una causa in vista, la frase è la loro; con una causa meno grave, diventano il perché.
const SINTOMI = ['persi', 'ripetuti', 'varia', 'risposta', 'velocita', 'margine', 'rumore'];
const grave = (lista) => lista.reduce((a, b) => (a && PESO[a.tono] >= PESO[b.tono] ? a : b), null);
function spiega(x, c, sensore, valori) {
  if (x.id !== 'rumore' && male(valori.rumore.tono)) return [valori.rumore.detto, valori.rumore.fare];
  const aposto = c.rumore === undefined ? 'Il segnale è buono e il canale scorre' : 'Il segnale è buono, il canale scorre e il rumore è basso', cieco = c.rumore === undefined ? ' Un disturbo nell’aria, da qui, non si vede.' : '';
  if (x.id === 'persi') return [`${aposto}: di solito è l’access point, o il cavo che lo collega.${cieco}`, 'Guarda l’access point: riavvii, alimentazione, cavo.'];
  if (x.id === 'ripetuti') return sensore ? [`${aposto}.`, 'Prova i 5 GHz e aggiorna il driver della scheda Wi-Fi.'] : ['Il segnale è buono e il canale scorre: qualcosa disturba. Che cosa, da qui non si vede: Windows non misura il rumore.', 'Con il sensore si vede. Intanto prova i 5 GHz.'];
  if (x.id === 'varia' || x.id === 'risposta') return [`${aposto}: di solito è il router occupato, o qualcuno che scarica.${cieco}`, 'Metti in pausa download e backup e guarda se cambia.'];
  if (x.id === 'velocita') return c.banda === '2,4' ? ['Il segnale è buono, ma a 2,4 GHz i canali sono stretti: si corre poco anche da vicino.', 'Passa ai 5 GHz.'] : [`Il segnale è buono: di solito il limite è la scheda del PC, o come è impostato l’access point.${cieco}`, 'Guarda la larghezza del canale e aggiorna il driver della scheda Wi-Fi.'];
  return [x.che, x.fare];
}

/** Che cosa succede adesso, perché, che cosa fare. */
export function racconta(c, storia, sensore) {
  // Una o due letture senza collegamento possono essere un cambio di access point: la frase resta quella di prima.
  const buona = storia.map((x) => x.collegato).lastIndexOf(true), manca = storia.length - 1 - buona;
  if (buona >= 0 && manca > 0 && manca < 3 && !(c.ordini > 20)) return racconta(storia[buona], storia.slice(0, buona + 1), sensore);
  const f = fatto(c, storia, sensore);
  if (f) return f;
  const { domande, vicini } = leggi(c, sensore), valori = Object.fromEntries(domande.flatMap((d) => d.valori.map((x) => [x.id, { ...x, parte: d.id }])));
  const causa = grave(cause(c, storia, vicini)), sintomo = grave(SINTOMI.map((id) => valori[id]).filter((x) => male(x.tono)));
  if (causa) return sintomo && PESO[sintomo.tono] > PESO[causa.tono] ? { ...causa, tono: sintomo.tono, perche: sintomo.detto } : causa;
  if (sintomo) {
    const [perche, fare] = spiega(sintomo, c, sensore, valori);
    return { id: sintomo.id, tono: sintomo.tono, frase: sintomo.detto, perche, fare, parte: sintomo.parte };
  }
  const p = valori.sicurezza, arriva = `Il segnale arriva ${c.rssi >= -60 ? 'forte' : 'bene'}`;
  if (male(p.tono)) return { id: 'protezione', tono: p.tono, frase: c.sicurezza === 'aperta' ? 'La rete è aperta.' : `La protezione è vecchia: ${c.sicurezza}.`, perche: c.sicurezza === 'aperta' ? `${arriva}, ma chiunque qui vicino può leggere quello che non è cifrato.` : p.tono === 'problema' ? `${arriva}, ma questa protezione si viola in pochi minuti.` : `${arriva}, ma TKIP è superato e tiene la rete a 54 Mbit/s.`, fare: p.fare, parte: 'protetta' };
  if (c.pmf === 'assente') return { id: 'protezione', tono: 'attenzione', frase: 'Il collegamento va bene, la protezione è a metà.', perche: `${arriva}, ma chiunque qui vicino può mandare falsi ordini di disconnessione.`, fare: 'Attiva la protezione degli ordini (PMF) sull’access point, o passa a WPA3.', parte: 'protetta' };
  return { id: 'bene', tono: 'ok', frase: 'Va tutto bene.', perche: `${arriva} e il canale ${c.canale} è ${vicini.length ? 'condiviso, ma scorre' : 'libero'}.`, fare: 'Niente da fare.', parte: null };
}
export { meno };
