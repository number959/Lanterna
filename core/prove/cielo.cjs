// Prove della pagina vera in Chromium, con un agente finto. Prima `npm run build`, poi:
//   NODE_PATH=$(npm root -g) node prove/cielo.cjs <misure [LxA]|fogli [LxA]|gesti|guida|casi|virus [cartella delle foto]|diretta|film [cartella delle foto]>
//   NODE_PATH=$(npm root -g) node prove/cielo.cjs telefono [LxA]   la pagina dentro l'app Android: guscio finto, analisi senza MAC, dita. Nelle foto: +telefono, +permesso, +studio
//   NODE_PATH=$(npm root -g) node prove/cielo.cjs foto <L> <A> <cartella> pagina[:stella][+opzione]…   opzioni: demo, clinica, chiaro, cliente, fogli, buio, vuoto, attesa, errore, inventario, giro (PC salvati oggi e un nome doppio), dialogo, lavoro, esito, clic=<testo>, foglio=<scheda da portare in cima>, secondi=<N> (il tempo passa in fretta: per il monitor), buco, lento, muto
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm');
const CORE = path.join(__dirname, '..'), PAGINE = ['overview', 'pc', 'wifi', 'lan', 'internet', 'router', 'infra', 'plan', 'monitor', 'guide', 'inventario', 'trasferimento'];
const TIPI = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.ogg': 'audio/ogg', '.json': 'application/json' };
/** Quello che dice l'agente quando Windows nega la posizione. */
const POSIZIONE = /const LocationHint = "(.*)"\n/.exec(fs.readFileSync(path.join(CORE, '../windows/internal/winapi/hints.go'), 'utf8'))[1].replace(/\\"/g, '"');
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));

/** Le due scansioni dimostrative e l'agente finto del trasferimento, presi dai sorgenti. */
const [demo, TRASF] = (() => {
  const r = require('esbuild').buildSync({ stdin: { contents: "export { demoScan as casa } from './src/demo/sample'; export { clinicScan as clinica } from './src/demo/clinic'; export { agenteDemo, infoDemo } from './src/demo/trasferimento'; export { simulatedInventory } from './src/demo/simulate'; export { scanTelefono } from './test/telefonofinto'; export { direttaDemo } from './src/demo/diretta';", resolveDir: CORE, loader: 'ts' }, bundle: true, format: 'cjs', write: false });
  const m = { exports: {} };
  vm.runInNewContext(r.outputFiles[0].text, { module: m, exports: m.exports, console, Date, Math, Intl });
  return [JSON.parse(JSON.stringify({ casa: m.exports.casa, clinica: m.exports.clinica })), m.exports];
})();
/** Il telefono delle prove: quello che dice il guscio, gli schermi con la loro fittezza, le stesse due reti viste da lui. */
const STATO = { modello: 'Prova P1', android: '16', api: 36, versione: '0.0.0-prova', posizione: 'precisa', chiedibile: true, posizioneAccesa: true, rete: 'wifi', predefinita: 'wifi', misurata: false };
const SCHERMI = [[360, 740, 3], [390, 844, 3], [412, 915, 2.625], [740, 360, 3]], vedeTelefono = (s) => JSON.parse(JSON.stringify(TRASF.scanTelefono(s)));
const telefoni = { casa: vedeTelefono(demo.casa), clinica: vedeTelefono({ ...demo.clinica, infra: { inventory: TRASF.simulatedInventory(demo.clinica) } }) };
const PASSI = [['base', 'Schede di rete e connessione'], ['pc', 'Computer: sistema, dischi ed eventi'], ['load', 'Computer: carico e processi'], ['wifi', 'Reti Wi-Fi e segnale'], ['internet', 'Internet, percorso e DNS'], ['router', 'Router e servizi']];
const STRUTTURA = { id: 's1', nome: 'Studio di prova', cartella: 'C:\\Inventario\\Studio di prova', pc: 3, aggiornato: '2026-12-20T10:00:00Z', salvato: '2026-12-20T10:00:00Z', errore: '' };
const riga = (id, nome, stanza, utente, utenteRilevato, modello, seriale, salvato, corrente = false) => ({ id, nome, stanza, utente, utenteRilevato, note: '', nomeComputer: id.toUpperCase(), produttore: modello.split(' ')[0], modello: modello.split(' ').slice(1).join(' '), seriale, salvato, corrente });
const PC = [riga('reception-01', 'Reception 1', 'Ingresso', '', 'segreteria', 'HP EliteDesk 800 G6', 'PROVA0001', '2026-12-20T09:12:00Z'), riga('amb-02', 'Ambulatorio 2', 'Ambulatorio 2', 'Dott.ssa Prova', 'medico2', 'LENOVO ThinkCentre M70q', 'PROVA0002', '2026-12-20T10:00:00Z'), riga('pc-prova', 'Ufficio', 'Primo piano', '', 'mario', 'LENOVO ThinkPad T14 Gen 3', 'PROVA0003', '2026-12-22T08:40:00Z', true)];
/** Il giro di oggi dal cliente: tre PC, e due postazioni che si chiamano allo stesso modo. */
const oggi = (h, m) => new Date(new Date().setHours(h, m, 0, 0)).toISOString();
const GIRO = [PC[0], PC[1], riga('pc-03', 'Reception', 'Ingresso', '', 'accoglienza', 'HP EliteDesk 800 G6', 'PROVA0004', oggi(8, 12)), riga('pc-07', 'reception', 'Primo piano', '', 'segreteria2', 'LENOVO ThinkCentre M70q', 'PROVA0005', oggi(8, 40)), { ...PC[2], salvato: oggi(9, 5) }];
const inventario = ({ inventario: si, dialogo, giro, excel }) => ({ radice: 'C:\\Inventario', esiste: si, daScegliere: false, strutture: si ? [STRUTTURA, { ...STRUTTURA, id: 's2', nome: 'Casa di riposo di prova', pc: 14 }] : [], scelta: si ? STRUTTURA : null, pc: si ? (giro ? GIRO : PC) : [], errore: '', corrente: { analisi: dialogo || giro ? '2026-12-22T08:30:00Z' : '', lettura: 'pronta', errore: '', nonLetti: [], ...(giro && !dialogo ? { id: 'pc-prova', nome: 'Ufficio', salvato: oggi(9, 5) } : { id: '', nome: '', salvato: '' }) }, excel: { stato: excel ?? (si ? 'aperto' : 'nessuno'), file: 'Inventario.xlsx', quando: excel ? oggi(9, 6) : '2026-12-20T10:00:00Z', errore: '' }, rete: { scansioni: si ? 2 : 0, ultima: si ? { salvato: '2026-12-20T10:15:00Z', nomeComputer: 'AMB-02' } : null, firma: 'f', firmaScansioni: 'f' } });
const RETE = { scan: demo.clinica, opzioni: {}, postazioni: { 'reception-01': { stato: 'visto', ip: '192.168.10.21', come: 'MAC' }, 'amb-02': { stato: 'non visto', ip: '', come: '' } }, dispositivi: 41, reti: ['192.168.10.0/24'], firma: 'f', firmaScansioni: 'f' };
const CONTROLLO = { analisi: '2026-12-22T08:30:00Z', lettura: 'pronta', errore: '', nonLetti: [], esito: 'stesso-nome', altro: PC[0], nomi: { nome: 'Reception 1', stanza: 'Ingresso', utente: '', note: '' }, utenteRilevato: 'segreteria', nomeComputer: 'RECEPTION-01' };
/** Un PC nuovo, che la sua descrizione di Windows chiama come altri due. */
const CONTROLLO_GIRO = { ...CONTROLLO, esito: 'nuovo', altro: null, nomi: { nome: 'Reception', stanza: '', utente: '', note: '' }, nomeComputer: 'PC-11' };
const COPIA = { cartella: 'E:\\SalvaDati_RECEPTION_2026-12-22_1030', trovati: 13234, corrente: 'C:\\Users\\mario\\Pictures\\2024\\Vacanze al mare con tutta la famiglia\\IMG_20240815_183211.jpg' };
const LAVORI = {
  lavoro: { tipo: 'copia', inCorso: true, stato: { ...COPIA, verifica: 'completa', fase: 'copia', avanzamento: { fase: 'copia', file: 3308, fileTotali: 13234, byte: 7.6e9, byteTotali: 30e9, corrente: COPIA.corrente, velocita: 41e6, restano: 540, errori: 2 } } },
  esito: { tipo: 'copia', inCorso: false, stato: { ...COPIA, verifica: 'completa', fase: 'finita', corrente: '', esito: { testo: 'COMPLETATA CON ERRORI', titolo: 'Copia completata, ma 25 file non copiati', sotto: '', stato: 'avvisi', copiati: 13209, giaPresenti: 0, nonCopiati: 25, esclusi: 0, soloOnline: 346, byte: 28.8e9, rapporto: 'E:\\r.html', gruppi: [{ causa: { id: 'in-uso', numero: 1, titolo: 'File aperti da un programma', gravita: 'errore', perche: 'Un programma acceso sul PC li tiene aperti e non li lascia leggere a nessuno.', passi: ['Chiudi il programma che li usa: Outlook per la posta, il gestionale per gli archivi.', 'Premi «Riprova i file non copiati».'] }, file: 25, cartelle: 0, byte: 1.2e9, esempi: ['C:\\Users\\mario\\Documents\\File di Outlook\\archivio.pst'] }], note: [{ titolo: '346 file solo online su OneDrive non copiati', testo: 'Sul PC non occupano spazio: stanno nel cloud dell\'account di OneDrive.', voci: ['Accedi a OneDrive sul PC nuovo: ricompaiono da soli.'] }] } } },
  legge: { tipo: 'copia', inCorso: true, stato: { ...COPIA, trovati: 8120, verifica: 'completa', fase: 'analisi' } },
  rilegge: { tipo: 'copia', inCorso: true, stato: { ...COPIA, verifica: 'completa', fase: 'verifica', avanzamento: { fase: 'verifica', file: 9100, fileTotali: 13234, byte: 21e9, byteTotali: 30e9, corrente: COPIA.corrente, velocita: 88e6 } } },
  buona: { tipo: 'copia', inCorso: false, stato: { ...COPIA, verifica: 'completa', fase: 'finita', corrente: '', esito: { testo: 'COMPLETATA', titolo: 'Copia completata', sotto: 'Tutti i 13.234 file sono nella copia, riletti dalla destinazione e identici all\'originale.', stato: 'ok', copiati: 13234, giaPresenti: 0, nonCopiati: 0, esclusi: 0, soloOnline: 0, byte: 30e9, rapporto: 'E:\\r.html', gruppi: [], note: [] } } },
  rovinato: { tipo: 'copia', inCorso: false, stato: { ...COPIA, verifica: 'completa', fase: 'finita', corrente: '', esito: { testo: 'COMPLETATA CON ERRORI', titolo: 'Copia completata, ma 1 file non è uguale all\'originale', sotto: '13.233 file sono nella copia. Qui sotto trovi che cosa è rimasto fuori e come recuperarlo.', stato: 'avvisi', copiati: 13233, giaPresenti: 0, nonCopiati: 1, esclusi: 0, soloOnline: 0, byte: 30e9, rapporto: 'E:\\r.html', gruppi: [{ causa: { id: 'verifica', numero: 16, titolo: 'Copia non identica all\'originale', gravita: 'errore', perche: 'Il file riletto dalla destinazione è diverso.', passi: ['Premi «Riprova i file non copiati».'] }, file: 1, cartelle: 0, byte: 4e6, esempi: ['C:\\Users\\mario\\Documents\\Bilancio 2025.xlsx'] }], note: [] } } },
  torna: { tipo: 'ritorno', inCorso: true, stato: { fase: 'scrittura', avanzamento: { fase: 'scrittura', file: 6200, fileTotali: 13234, byte: 14e9, byteTotali: 30e9, corrente: COPIA.corrente, velocita: 120e6 } } },
  carica: { tipo: 'mega', inCorso: true, stato: { fase: 'caricamento', cartella: COPIA.cartella, dove: 'STARNET Vega/SalvaDati_RECEPTION_2026-12-22_1030', account: 'copie@esempio.it', avanzamento: { fase: 'caricamento', file: 3000, fileTotali: 13234, byte: 6e9, byteTotali: 30e9, corrente: COPIA.corrente, velocita: 6e6 } } },
};

/** Quanto ci mette ogni linea del monitor, in millisecondi. Poi i guai che si possono fotografare: dal sessantesimo secondo. */
const PING = { gateway: 3, operatore: 14, nomi: 22, internet: 30 }, vicino = (chi, n) => PING[chi] * (0.94 + 0.12 * Math.abs(Math.sin(n * 7.3 + PING[chi])));
const GUAI = {
  buco: (chi, n) => (n >= 60 && n < 66 && chi !== 'gateway' ? null : vicino(chi, n)),
  lento: (chi, n) => vicino(chi, n) + (n >= 60 && chi !== 'gateway' ? 190 : 0),
  giu: (chi, n) => (n >= 60 && chi !== 'gateway' ? null : vicino(chi, n)),
  muto: (chi, n) => (chi === 'operatore' || chi === 'nomi' ? undefined : vicino(chi, n)),
};

/** Le analisi già fatte sul PC di prova: quanti giorni fa, e le stelle che non stavano bene. */
const STORIA = [
  [47, { pc: [['ok', '31 s'], ['ok', '52 %'], ['ok', '22 %'], ['ok', '']] }],
  [33, { pc: [['ok', '36 s'], ['ok', '61 %'], ['attenzione', '13 %'], ['ok', '']], overview: [['ok', ''], ['ok', ''], ['ok', ''], ['attenzione', '1 avviso']] }],
  [21, { pc: [['attenzione', '1 min 12 s'], ['ok', '66 %'], ['attenzione', '11 %'], ['niente', '']], overview: [['ok', ''], ['ok', ''], ['problema', '1 problema'], ['attenzione', '2 avvisi']], wifi: [['problema', '−84 dBm'], ['attenzione', '4 reti'], ['ok', ''], ['ok', '']] }],
  [12, { pc: [['attenzione', '1 min 24 s'], ['attenzione', '83 %'], ['attenzione', '9 %'], ['problema', '6 volte']], overview: [['attenzione', '1 avviso'], ['ok', ''], ['ok', ''], ['problema', '1 problema']] }],
  [5, { pc: [['attenzione', '1 min 30 s'], ['attenzione', '84 %'], ['problema', '6 %'], ['problema', '9 volte']], overview: [['ok', ''], ['problema', '1 problema'], ['ok', ''], ['problema', '2 problemi']] }],
  [1, { pc: [['attenzione', '1 min 38 s'], ['attenzione', '86 %'], ['problema', '5 %'], ['problema', '11 volte']], overview: [['ok', ''], ['problema', '1 problema'], ['problema', '1 problema'], ['problema', '2 problemi']] }],
].map(([giorni, male]) => [giorni, { ...Object.fromEntries(['telefono', ...PAGINE.slice(0, 7)].map((p) => [p, [0, 1, 2, 3].map(() => ['ok', ''])])), ...male }]);

/** La stessa scansione, fatta adesso. */
const fresca = (s) => ({ ...s, agent: { ...s.agent, startedAt: new Date().toISOString() } });
const corpo = async (q) => {
  let s = '';
  for await (const d of q) s += d;
  return s ? JSON.parse(s) : {};
};
/** Le risposte di /api/trasferimento, coi dati dimostrativi: non legge e non scrive niente. */
async function trasferimento(q, u, stato) {
  const c = await corpo(q), a = TRASF.agenteDemo, percorso = u.searchParams.get('percorso');
  switch (`${q.method} ${u.pathname.slice('/api/trasferimento'.length)}`) {
    case 'GET ': return { ...TRASF.infoDemo, lavoro: stato.lavoro ?? null };
    case 'GET /unita': return a.unita();
    case 'GET /copia/albero': return percorso ? a.figli(percorso) : a.albero();
    case 'POST /copia/misure': return a.misure(c.percorsi);
    case 'POST /copia/nome': return a.nome(c.unita, c.nome);
    case 'GET /impostazioni': return a.impostazioni();
    case 'GET /ritorno': return a.ritorno();
    case 'POST /ritorno/leggi': return a.leggiCopia(c.copia);
    case 'POST /ritorno/anteprima': return a.anteprima(c);
    case 'GET /mega': return a.mega();
  }
  throw new Error('non previsto nella prova');
}

/** Il Wi-Fi in diretta: la rete dimostrativa, già in lettura da `da` secondi. Una lettura al secondo, che qualcuno la chieda o no. */
function direttaFinta(scan, da) {
  let ora = Date.now() - 1000 * da, ultimo;
  const a = TRASF.direttaDemo(scan, () => ora), letture = [];
  return {
    ...a,
    stato: async (dopo) => {
      for (; ora <= Date.now(); ora += 1000) letture.push(...(ultimo = await a.stato()).letture);
      return { ...ultimo, letture: letture.filter((l) => l.n > dopo) };
    },
  };
}
/** Le risposte di /api/wifi/diretta: `stato.diretta` sono i secondi già letti, `stato.no` il motivo per cui è ferma. */
async function wifi(q, u, stato) {
  const cosa = `${q.method} ${u.pathname.slice('/api/wifi/diretta'.length)}`;
  if (cosa === 'GET ') return stato.lettura && !stato.no ? stato.lettura.stato(Number(u.searchParams.get('dopo'))) : { attiva: false, inizio: 0, motivo: stato.no, letture: [], reti: [] };
  if (cosa === 'DELETE ') return (stato.lettura = null), {};
  if (stato.diretta === undefined || stato.no) throw new Error(stato.no ?? 'non previsto nella prova');
  if (cosa === 'POST /cerca') return stato.lettura.cerca().then(() => ({}));
  stato.lettura ??= direttaFinta(stato.scan, stato.diretta);
  return stato.lettura.avvia().then(() => ({}));
}

/** Il controllo virus finto: `stato.controllo` è quello in corso o finito. Prima si prepara, poi dura `stato.dura` millisecondi e guarda con `stato.prep`. */
async function virus(q, u, stato) {
  if (u.pathname.endsWith('/cartella')) return { path: stato.scelta ?? 'C:\\Users\\mario\\Downloads' };
  const c = stato.controllo;
  if (q.method === 'DELETE') return (c.ferma = true), {};
  if (q.method === 'POST') return (stato.controllo = { ...(await corpo(q)), da: Date.now() }), { started: true };
  if (!c) return { running: false };
  const guarda = c.da + 1200, pronto = Date.now() >= guarda, prep = stato.prep ?? { updated: true, signatureAgeDays: 0, cloud: true, network: 'ok' };
  const inCorso = !c.ferma && Date.now() < guarda + (stato.dura ?? 1500), base = { running: inCorso, action: c.action, path: c.path, startedAt: new Date(pronto ? guarda : c.da).toISOString(), ...(pronto && { prep }) };
  if (inCorso || c.ferma) return { ...base, error: c.ferma ? 'operazione interrotta' : undefined };
  const found = TRASF.agenteDemo.controlla(c.path);
  const defender = { ...stato.scan.pc.defender, signatureVersion: '1.500.1.0', signatureAgeDays: prep.signatureAgeDays, signatureUpdated: new Date().toISOString() };
  return { ...base, result: { action: c.action, path: c.path, startedAt: base.startedAt, durationMs: 194000, newThreats: found.length, defender, threats: null, found, prep, message: '' } };
}

/** L'agente finto: `stato` si cambia dalla prova. Senza scansione risponde come un agente appena aperto. */
function agente(stato) {
  const srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), p = u.pathname.slice(1), json = (o, c = 200) => (r.writeHead(c, { 'content-type': 'application/json' }), r.end(JSON.stringify(o)));
    if (p === 'licenze.txt' && stato.licenze) return r.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }), r.end(stato.licenze);
    if (p.startsWith('api/')) {
      stato.chiamate?.push(`${q.method} ${p}${u.search}`);
      if (!stato.agente) return json({ error: 'nessun agente' }, 404);
      if (p === 'api/info') return json({ name: 'STARNET Polaris', version: '0.0.0-prova', ...(stato.telefono ? { platform: 'android', host: 'Prova P1' } : { platform: 'windows/amd64', host: 'PC-PROVA' }) });
      if (p === 'api/scan' && q.method === 'POST') return (stato.passo = 0), json({ started: true });
      if (p === 'api/scan') return stato.scan ? json(stato.scan) : (r.writeHead(204), r.end());
      if (p === 'api/progress') {
        if (stato.errore) return json({ running: false, steps: [], error: stato.errore });
        const passi = stato.telefono ? [...PASSI.filter(([id]) => id !== 'pc' && id !== 'load'), ['telefono', 'Telefono: spazio, batteria e sistema']] : PASSI, n = stato.fermo ?? Math.min(passi.length, stato.passo++);
        if (n >= passi.length) stato.scan = fresca(stato.dopo ?? demo.casa);
        return json({ running: n < passi.length, steps: passi.map(([id, label], i) => ({ id, label, state: i < n ? 'done' : i === n ? 'running' : 'pending' })) });
      }
      if (p === 'api/inventory') {
        if (q.method === 'POST') return (stato.cerca = 0), json({ started: true });
        const n = stato.cerca === undefined ? 9 : stato.cerca++;
        return json({ running: n < 4, phase: n < 3 ? 'ping' : 'nomi', done: Math.min(254, n * 85), total: 254, ...(stato.cerca !== undefined && n >= 4 && { result: telefoni.casa.infra.inventory }) });
      }
      if (p === 'api/ping') {
        const chi = u.searchParams.get('target'), ms = stato.ping ? stato.ping(chi, chi === 'gateway' ? (stato.giri = (stato.giri ?? 0) + 1) : stato.giri) : PING[chi] + 2 * Math.random();
        return ms === undefined ? json({ error: 'non si conosce' }, 404) : json({ ms });
      }
      if (p === 'api/storico') return corpo(q).then(async (o) => (await sleep(300), json([...STORIA.map(([g, stelle]) => ({ quando: new Date(Date.parse(o.analisi) - g * 864e5).toISOString(), stelle })).slice(0, stato.storia ?? 0), { quando: o.analisi, stelle: o.stelle }])));
      if (p === 'api/inventario') return json(inventario(stato));
      if (p === 'api/inventario/sospesi') return corpo(q).then((c) => (stato.sospesi?.at(-1) !== c.sospesi && stato.sospesi?.push(c.sospesi), r.writeHead(204), r.end())); // finché ce ne sono il «sì» si ripete
      if (p === 'api/inventario/nomi') return corpo(q).then((c) => ((stato.salvati = c.modifiche), json(inventario(stato))));
      if (p === 'api/inventario/rete') return json(RETE);
      if (p === 'api/inventario/controllo') return json(stato.giro && !stato.doppione ? CONTROLLO_GIRO : CONTROLLO);
      if (p.startsWith('api/wifi/diretta')) return wifi(q, u, stato).then(json, (e) => json({ error: e.message }, 404));
      if (p.startsWith('api/defender')) return virus(q, u, stato).then(json);
      if (p.startsWith('api/trasferimento')) return trasferimento(q, u, stato).then(json, (e) => json({ error: e.message }, 422));
      return json({ error: 'non previsto nella prova' }, 404);
    }
    const f = path.join(CORE, 'dist', p || 'index.html');
    if (!f.startsWith(path.join(CORE, 'dist')) || !fs.existsSync(f)) return r.writeHead(404), r.end();
    r.writeHead(200, { 'content-type': TIPI[path.extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600' });
    fs.createReadStream(f).pipe(r);
  });
  return new Promise((f) => srv.listen(0, '127.0.0.1', () => f(srv)));
}

(async () => {
  const [parte, ...resto] = process.argv.slice(2), stato = { agente: true, scan: demo.casa, chiamate: [] }, TEL = parte === 'telefono', srv = await agente(stato), URLO = `http://127.0.0.1:${srv.address().port}/`;
  // Due schermi affiancati, il secondo fitto il doppio.
  const LUCE = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--screen-info={0,0 2560x1440}{2560,0 2560x1440 devicePixelRatio=2.0}'], SENZA = ['--disable-gpu', '--disable-3d-apis'], browser = {};
  let guai = 0, prove = 0;
  if (TEL) Object.assign(stato, { telefono: STATO, scan: Object.assign(demo, telefoni).casa });
  const vero = (cosa, si, extra = '') => { prove++; if (!si) { guai++; console.log('NO ', cosa, extra); } };
  /** Apre l'interfaccia. mosso: il cielo si muove come con una scheda grafica vera; altrimenti è fermo, come con il movimento ridotto. */
  const apri = async (w, h, { mosso, film, senza, chiaro, secondi, preferenze = {}, ...o } = {}) => {
    // Con la barra di scorrimento vera, come su Windows: Playwright di solito la nasconde.
    const b = (browser[senza ? 's' : 'l'] ??= await chromium.launch({ args: senza ? SENZA : LUCE, ignoreDefaultArgs: ['--hide-scrollbars'] }));
    const p = await (await b.newContext({ viewport: { width: w, height: h }, colorScheme: chiaro ? 'light' : 'dark', reducedMotion: mosso || film ? 'no-preference' : 'reduce', ...(stato.telefono && { isMobile: true, hasTouch: true, deviceScaleFactor: SCHERMI.find((x) => x[0] === w)?.[2] ?? 3 }), ...o })).newPage();
    p.on('pageerror', (e) => { guai++; console.log('ERRORE', String(e.stack || e).slice(0, 600)); });
    p.on('console', (m) => m.type() === 'error' && !/404 \(Not Found\)/.test(m.text()) && (guai++, console.log('CONSOLE', m.text().slice(0, 400))));
    if (stato.telefono) await p.addInitScript((s) => {
      // Il guscio finto: `detto` ricorda che cosa gli ha chiesto la pagina.
      window.detto = [];
      window.PolarisTelefono = { stato: () => JSON.stringify(s), ...Object.fromEntries(['chiediPosizione', 'impostazioni', 'schermoAcceso', 'tema', 'salva'].map((k) => [k, (...a) => (detto.push([k, ...a]), true)])) };
      window.cambia = (o) => (Object.assign(s, o), window.dispatchEvent(new Event('polaris-telefono')));
    }, stato.telefono);
    await p.addInitScript(({ film, secondi, preferenze }) => {
      // Chi guarda se il cielo si vede: la prova gli racconta due spostamenti insieme, come fa un PC lento.
      // La prova può far cadere la scheda grafica.
      const tela = HTMLCanvasElement.prototype, contesto = tela.getContext;
      tela.getContext = function (tipo, ...o) { const c = contesto.call(this, tipo, ...o); if (tipo === 'webgl2' && c) window.perdi = c.getExtension('WEBGL_lose_context'); return c; };
      window.IntersectionObserver = class extends IntersectionObserver { constructor(f, o) { super(f, o); window.occhio ??= f; } };
      if (!film) sessionStorage.setItem('polaris.apertura', '1');
      else {
        // Il film va a passi uguali, senza aspettare la scheda grafica: qui la fa il processore.
        const raf = requestAnimationFrame.bind(window), giro = () => ((ora += window.passo), raf(giro));
        let ora = 0;
        window.passo = 40;
        raf(giro);
        window.requestAnimationFrame = (f) => raf(() => f(ora));
        performance.now = () => ora;
      }
      if (secondi) delete window.Worker; // l'orologio finto non arriva fin lì: il monitor usa quello della pagina
      // Senza questo la misura dei fotogrammi, qui lenti, passerebbe da sola alla grafica leggera.
      localStorage.setItem('polaris.fx', 'full');
      for (const [k, v] of Object.entries(preferenze)) localStorage.setItem(k, JSON.stringify(v));
    }, { film, secondi, preferenze });
    if (secondi) await p.clock.install();
    await p.goto(URLO);
    if (secondi) await p.clock.runFor(2500);
    if (!film) await p.waitForSelector('.app:not([inert]) .riga');
    await p.evaluate(() => document.fonts.ready);
    return p;
  };
  const vai = async (p, id) => {
    await p.evaluate((id) => document.querySelector(`.voci [data-pag="${id}"]`).click(), id);
    await p.waitForSelector(`.prima[data-pag="${id}"]`);
  };
  /** Tutte le pagine, poi il Wi-Fi un'altra volta con la lettura in diretta già accesa da mezzo minuto. */
  const TUTTE = [...PAGINE.map((x) => (TEL && x === 'pc' ? 'telefono' : x)).filter((x) => !TEL || !['inventario', 'trasferimento'].includes(x)), 'wifi in diretta'], vaiO = async (p, che) => {
    const viva = che === 'wifi in diretta';
    Object.assign(stato, { diretta: viva ? 30 : undefined, lettura: null });
    await vai(p, viva ? 'wifi' : che);
    if (viva) await p.waitForFunction(() => /, in diretta$/.test(document.querySelector('.dati').textContent), null, { timeout: 60000, polling: 60 });
    return viva;
  };
  const quieto = (p) => p.waitForFunction(() => !document.querySelector('.scena')?.cielo?.inViaggio, null, { timeout: 60000, polling: 60 });
  const riga = '.riga:nth-child(', ora = (p) => p.evaluate(() => ({ pag: document.querySelector('.prima').dataset.pag, aperta: [...document.querySelectorAll('.riga')].findIndex((e) => e.classList.contains('su')), y: Math.round(scrollY), fuoco: (document.activeElement?.textContent ?? '').slice(0, 40), frase: document.querySelector('.frase').textContent }));
  const quando = async (p, cosa, f, arg) => vero(cosa, await p.waitForFunction(f, arg, { timeout: 45000, polling: 80 }).then(() => true, () => false), JSON.stringify(await ora(p)));
  const premi = (p, testo, dove = '.prima') => p.locator(`${dove} :is(button, summary)`, { hasText: testo }).first().click();
  const inVista = (q) => { const e = document.querySelector(q), r = e?.getBoundingClientRect(); return !!r && r.top < innerHeight && r.bottom > 0; };
  /** Il cielo si sta muovendo? */
  const passano = (p) => p.evaluate(async () => { const F = document.querySelector('.scena').cielo.F, t = F.t; await new Promise((f) => setTimeout(f, 600)); return F.t > t; });

  /** La Guida, con le dita e con i tasti: le strade, la lettura, i capitoli, la ricerca. */
  const laGuida = async (p, w, menu) => {
    // La Guida: si sceglie una strada, si legge fino in fondo, la prossima stella porta avanti.
    await menu('guide');
    const inCima = (titolo) => quando(p, `${w} si legge «${titolo}», dal titolo`, (titolo) => { const e = document.querySelector('#article-title'), y = e?.getBoundingClientRect().top; return e?.textContent === titolo && y > 0 && y < 160 && document.activeElement?.id === 'articolo'; }, titolo);
    const crumb = () => p.locator('.crumbs').innerText();
    await p.click(`${riga}2) .capo`);
    await quando(p, `${w} dentro la strada ci sono le sue tappe, la prima è la prossima`, () => document.querySelectorAll('.riga:nth-child(2) .tappe li').length === 9 && document.querySelector('.tappe li:first-child [aria-current="step"]') && document.querySelectorAll('.riga[data-tono="ok"]').length === 4);
    await p.locator('.riga.su .tasto', { hasText: /^Comincia$/ }).click();
    await inCima('Come funziona il Wi-Fi');
    vero(`${w} dice a che punto è della strada`, /La mia rete di casa, 1 di 9/.test(await crumb()), await crumb());
    vero(`${w} aprire un articolo non basta per averlo letto`, !(await p.evaluate(() => localStorage['polaris.guide.read'])));
    await p.evaluate(() => document.querySelector('.article-nav').scrollIntoView({ block: 'end' }));
    await quando(p, `${w} arrivati in fondo è letto`, () => JSON.parse(localStorage['polaris.guide.read'] ?? '[]').join() === 'wifi-come-funziona');
    await p.click('.an-btn.next');
    await quando(p, `${w} la prossima stella è la seconda tappa, dal titolo`, () => { const y = document.querySelector('#article-title')?.getBoundingClientRect().top; return /La mia rete di casa, 2 di 9/.test(document.querySelector('.crumbs').innerText) && y > 0 && y < 160; });
    await p.click('.crumbs button');
    await quando(p, `${w} indietro torna all'articolo di prima`, () => /1 di 9/.test(document.querySelector('.crumbs')?.innerText));
    await menu('guide');
    await quando(p, `${w} e la strada sa che un articolo è letto`, () => /1 letto su 9/.test(document.querySelector('.riga:nth-child(2) .capo').textContent) && /1 articolo letto su/.test(document.querySelector('.dati').innerText));
    // I capitoli: se ne apre uno alla volta; per il cliente ci sono solo gli articoli semplici.
    await premi(p, 'Tutte le guide');
    const capitoli = () => p.evaluate(() => ({ aperti: [...document.querySelectorAll('.capitolo[open] h3')].map((e) => e.textContent).join(), puntini: document.querySelectorAll('.puntini i').length }));
    await p.locator('.capitolo summary').nth(1).click();
    await p.locator('.capitolo summary').nth(2).click();
    await quando(p, `${w} si apre un capitolo alla volta, e resta in vista`, () => { const e = document.querySelectorAll('.capitolo[open]'), y = e[0]?.querySelector('summary').getBoundingClientRect(); return e.length === 1 && e[0].querySelector('h3').textContent === 'Il computer' && y.top >= 0 && y.bottom <= innerHeight; });
    const tutti = await capitoli();
    await p.evaluate(() => [...document.querySelectorAll('.chi button')].find((b) => b.textContent === 'Cliente').click());
    await quando(p, `${w} per il cliente gli articoli sono di meno`, (n) => document.querySelectorAll('.puntini i').length < n / 1.5 && /^Passa a Tecnico: \d+ altri articoli$/.test(document.querySelector('.capitolo[open] > .btn')?.textContent), tutti.puntini);
    await p.click('.capitolo[open] > .btn');
    await quando(p, `${w} e il tasto li fa tornare tutti, con il fuoco sul capitolo`, (n) => document.querySelectorAll('.puntini i').length === n && !document.querySelector('.capitolo > .btn') && document.activeElement?.matches('.capitolo[open] > summary'), tutti.puntini);
    await p.keyboard.press('/');
    await quando(p, `${w} «/» porta alla ricerca`, () => document.activeElement?.matches('[data-search]'));
    // Alla prima lettera non c'è ancora niente da trovare: lo dice solo a chi si ferma.
    await p.keyboard.type('zq');
    const niente = await p.locator('.trovati .results-count').innerText();
    vero(`${w} mentre si scrive non dice subito che non trova niente`, !/Non trovo/.test(niente), niente);
    await quando(p, `${w} se ci si ferma lo dice`, () => /^Non trovo niente per «zq»/.test(document.querySelector('.trovati .results-count')?.textContent));
    await p.keyboard.press('Backspace');
    await p.keyboard.press('Backspace');
    await p.keyboard.type('canale');
    await quando(p, `${w} e si cerca, al posto delle quattro strade`, () => document.querySelectorAll('#guide-results .result').length > 3 && !document.querySelector('.righe').offsetHeight);
    const primo = await p.locator('.r-title').first().innerText();
    await p.keyboard.press('Enter');
    await quando(p, `${w} Invio apre la prima risposta`, (t) => document.querySelector('#article-title')?.textContent.toLowerCase() === t.toLowerCase() || document.querySelector('#fogli').contains(document.activeElement), primo);
    await p.keyboard.press('/');
    await quando(p, `${w} e «/» torna alla ricerca, com'era`, () => document.activeElement?.matches('[data-search]') && document.activeElement.value === 'canale' && scrollY < 5);
    await p.keyboard.press('Escape');
    // Un'altra domanda riparte dalla prima risposta; Esc chiude la ricerca anche da una risposta.
    await p.fill('[data-search]', 'wifi');
    await p.evaluate(() => { const e = document.querySelector('.trovati'); e.scrollTo(0, 900); });
    await p.fill('[data-search]', 'stampante');
    await quando(p, `${w} un'altra domanda riparte dalla prima risposta`, () => document.querySelector('.trovati').scrollTop === 0 && /stampant/i.test(document.querySelector('.r-title').textContent));
    await p.locator('#guide-results .result').first().focus();
    await p.keyboard.press('Escape');
    await quando(p, `${w} Esc da una risposta chiude la ricerca e resta nella Guida`, () => document.querySelector('.prima').dataset.pag === 'guide' && !document.querySelector('#guide-results') && document.activeElement?.matches('[data-search]') && !document.activeElement.value);
    await p.fill('[data-search]', 'BGP');
    await quando(p, `${w} una risposta sola si conta al singolare`, () => document.querySelector('.results-count')?.textContent === '1 risposta.');
    await p.fill('[data-search]', 'password');
    await quando(p, `${w} e quando sono troppe dice che sono le più vicine`, () => document.querySelector('.results-count')?.textContent === 'Le 40 risposte più vicine.');
    await p.fill('[data-search]', 'stampamte');
    await quando(p, `${w} anche con un errore di battitura si vede perché una risposta c'entra`, () => /stampant/i.test(document.querySelector('#guide-results mark')?.textContent));
    await p.locator('[data-search]').focus();
    await p.keyboard.press('Escape');
    await quando(p, `${w} Esc la svuota e tornano le strade`, () => !document.querySelector('#guide-results') && document.querySelector('.righe').offsetHeight > 0 && document.querySelector('.prima').dataset.pag === 'guide');
    await p.locator('[data-search]').blur();
    // Andare e tornare: la strada resta aperta, il fuoco torna sulla tappa, e all'ultima tappa si va alla prima che manca.
    await p.click(`${riga}1) .capo`);
    await p.locator('.riga.su .tappe button').nth(7).click();
    await inCima('Parole che si confondono');
    await quando(p, `${w} all'ultima tappa propone la prima che manca`, () => /La prossima stella\s*Che cos.è un computer/.test(document.querySelector('.an-btn.next').innerText));
    await p.click('.crumbs button');
    await quando(p, `${w} indietro ritrova la strada aperta, con il fuoco sulla tappa`, () => !document.querySelector('#article-title') && document.querySelectorAll('.riga.su .tappe li').length === 8 && document.activeElement?.matches('.tappe li:last-child button'));
    await p.locator('.riga.su .tappe button').first().click();
    await inCima('Che cos\'è un computer');
    // «Tutte le guide» esce dall'articolo; e da un capitolo si torna al suo articolo.
    await premi(p, 'Tutte le guide');
    await quando(p, `${w} «Tutte le guide» porta ai capitoli anche da un articolo`, () => !document.querySelector('#article-title') && Math.abs(document.querySelector('#fogli').getBoundingClientRect().top) < 40);
    await p.locator('.capitolo summary', { hasText: 'Le basi dell' }).click();
    await p.locator('.capitolo[open] li button').nth(2).click();
    await quando(p, `${w} l'articolo aperto da un capitolo`, () => /Guida\s*\/\s*Le basi/.test(document.querySelector('.crumbs')?.innerText) || document.querySelector('#article-title'));
    vero(`${w} «Riprendi» ricorda l'articolo, senza la strada di prima`, !/@/.test(await p.evaluate(() => localStorage['polaris.guide.last'])));
    await p.click('.crumbs button');
    await quando(p, `${w} indietro torna al capitolo, con il fuoco sull'articolo`, () => document.activeElement?.matches('.capitolo[open] li:nth-child(3) button'));
    // Le schede con le frecce: il fuoco resta sulle schede.
    await p.locator('.capitoli').waitFor();
    await p.locator('#fogli [role=radio], #fogli [role=tab]').first().focus();
    await p.keyboard.press('ArrowRight');
    await sleep(500);
    await p.keyboard.press('ArrowRight');
    await quando(p, `${w} con le frecce si arriva a «Misure e azioni»`, () => /Misure e azioni/.test(document.activeElement?.textContent) && document.querySelector('#fogli .ref-card'));
    await menu('guide');
    // Una strada finita: si torna alle quattro, e la tastiera con loro.
    await p.evaluate(() => localStorage.setItem('polaris.guide.read', JSON.stringify(['che-cos-e-un-computer', 'muoversi-in-windows', 'file-cartelle-estensioni', 'cercare-e-ordinare', 'programmi-e-licenze', 'bit-byte-unita', 'immagini-audio-video', 'parole-che-confondono'])));
    await p.reload();
    await p.waitForSelector('.prima .capo');
    await menu('guide');
    await p.click(`${riga}1) .capo`);
    if (await p.isVisible('[data-search]')) {
      // Sul telefono si cerca anche con una strada aperta: niente sta sopra la domanda.
      await p.fill('[data-search]', 'come salvo le foto');
      await quando(p, `${w} cercando da una strada aperta niente copre la domanda`, () => { const r = document.querySelector('[data-search]').getBoundingClientRect(); return document.querySelector('#guide-results') && [8, 40, 90].every((x) => document.elementFromPoint(r.left + x, r.top + r.height / 2)?.matches('[data-search]')); });
      await p.locator('#guide-results .result').first().click();
      await quando(p, `${w} «Copia» non sta sopra le parole`, () => { const b = [...document.querySelectorAll('.code-block')]; return b.length && b.every((x) => { const c = x.querySelector('.copy').getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(x); return [...x.querySelectorAll('figcaption, code')].every((t) => (r.selectNodeContents(t), [...r.getClientRects()].every((q) => q.right <= c.left || q.bottom <= c.top || q.top >= c.bottom))); }); });
      await p.locator('.crumbs button').first().click();
      await p.waitForFunction(() => document.activeElement?.matches('.result')); // tornando, il segno va sulla risposta letta
      await p.fill('[data-search]', '');
      await p.waitForSelector('.riga.su');
    }
    await quando(p, `${w} la strada finita lo dice, e non promette una prossima stella`, () => { const t = document.querySelector('.riga.su')?.innerText ?? ''; return /Strada finita/.test(t) && !/prossim/i.test(t); });
    await p.locator('.riga.su .tappe button').last().click();
    await p.locator('.an-btn.next', { hasText: 'Strada finita' }).click();
    await quando(p, `${w} finita una strada si sceglie la prossima, dalla cima della pagina`, () => scrollY === 0 && !document.querySelector('.riga.su') && document.activeElement !== document.body);
  };
  if (parte === 'guida') {
    for (const [w, h] of [[390, 760], [1320, 880], [1280, 640]]) {
      const p = await apri(w, h);
      await laGuida(p, w, async (id) => { if (w < 1000) await p.click('.barra'); await p.click(`.voci [data-pag="${id}"]`); });
      await p.context().close();
    }
  }

  if (parte === 'film') {
    const cartella = resto[0], aspetta = (p, cosa, f, arg) => p.waitForFunction(f, arg, { timeout: 240000, polling: 30 }).then(() => vero(cosa, true), async () => vero(cosa, false, await p.evaluate(() => document.querySelector('.apertura')?.outerHTML.slice(0, 300) ?? 'niente film')));
    const foto = async (p, nome) => cartella && (await p.evaluate(() => (window.passo = 0)), await sleep(400), await p.screenshot({ path: path.join(cartella, `${nome}.png`) }), await p.evaluate(() => (window.passo = 40)));
    const via = () => !document.querySelector('.apertura') && !document.querySelector('.app').inert;
    if (cartella) fs.mkdirSync(cartella, { recursive: true });
    for (const [w, h, chiaro] of [[1320, 880], [390, 760], [1320, 880, true]]) {
      const qui = `${w}${chiaro ? ' chiaro' : ''}`;
      // Nella finestra stretta c'è anche la striscia del tempo: la stella arriva dove poi resta.
      Object.assign(stato, { agente: true, scan: null, dopo: demo.casa, errore: undefined, fermo: undefined, storia: w < 1000 ? STORIA.length : 0 });
      const p = await apri(w, h, { film: true, chiaro });
      await aspetta(p, `${qui} il film copre tutto`, () => document.querySelector('.apertura') && document.querySelector('.app').inert && !document.querySelector('#fogli'));
      await aspetta(p, `${qui} i componenti girano e dicono il loro nome`, () => document.querySelector('.apertura canvas')?.film?.nomiQui.filter(Boolean).length > 2);
      await foto(p, `${qui} gira`);
      await aspetta(p, `${qui} dopo l'unione la stella scende`, () => { const q = document.querySelector('.apertura canvas').film.F.dove(0, 0, 0); return Math.hypot(q[0] - innerWidth / 2, q[1] - innerHeight / 2) > 10; });
      await foto(p, `${qui} scende`);
      await aspetta(p, `${qui} arriva`, () => document.querySelector('.apertura.arrivata'));
      const q = await p.evaluate(() => { const { F } = document.querySelector('.apertura canvas').film, a = F.dove(0, 0, 0), b = F.dove(0, 0.96, 0), s = document.querySelector('.scena').cielo.posto(); return { ...s, dx: a[0] - s.x, dy: a[1] - s.y, dr: a[1] - b[1] - s.r }; });
      vero(`${qui} sta sulla stella della pagina`, Math.hypot(q.dx, q.dy, q.dr) < 0.6, JSON.stringify(q));
      await aspetta(p, `${qui} resta l'interfaccia`, via);
      await foto(p, `${qui} arrivata`);
      await aspetta(p, `${qui} le schede ci sono`, () => document.querySelector('#fogli section'));
      await aspetta(p, `${qui} le punte dicono come stanno`, () => document.querySelector('.scena').cielo.velo === null && document.querySelectorAll('.riga[data-tono="problema"]').length === 3);
      const dopo = await p.evaluate(() => { const e = document.documentElement; return { ...document.querySelector('.scena').cielo.posto(), barra: innerWidth - e.clientWidth, largo: e.scrollWidth - e.clientWidth }; });
      if (stato.storia) vero(`${qui} la striscia del tempo c'è già`, await p.evaluate(() => document.querySelector('.tempo canvas').getAttribute('aria-valuemax') === '6'));
      vero(`${qui} con la barra di scorrimento la stella non si sposta`, Math.hypot(dopo.x - q.x, dopo.y - q.y) < 0.6 && dopo.barra > 0 && dopo.largo <= 0, JSON.stringify([q, dopo]));
      await foto(p, `${qui} dopo`);
      if (w > 1000 && !chiaro) {
        await p.click('.leve summary');
        await p.click('text=Rivedi l’apertura');
        await aspetta(p, 'si rivede', () => document.querySelector('.apertura') && document.querySelector('.app').inert);
        await sleep(1500);
        await p.keyboard.press('Escape');
        await aspetta(p, 'Esc la salta', via);
        await aspetta(p, 'e le schede tornano', () => document.querySelector('#fogli section'));
        await p.keyboard.press('2');
        await aspetta(p, 'si va a Computer', () => document.querySelector('.prima').dataset.pag === 'pc');
        await p.click('.leve summary');
        await p.click('text=Rivedi l’apertura');
        await aspetta(p, 'rivista da un’altra pagina, arriva', () => document.querySelector('.apertura.arrivata'));
        const C = await p.evaluate(() => { const { inViaggio, h, pag } = document.querySelector('.scena').cielo; return { inViaggio, h, pag }; });
        vero('e la stella sotto è già al suo posto', !C.inViaggio && C.h === 1 && C.pag === 'overview', JSON.stringify(C));
        await aspetta(p, 'finita, il fuoco è sulla pagina', () => !document.querySelector('.apertura') && document.activeElement?.id === 'main');
      }
      await p.context().close();
    }
    Object.assign(stato, { scan: null, fermo: 2 });
    let p = await apri(1320, 880, { film: true });
    await sleep(1500);
    await p.click('text=Salta');
    await aspetta(p, 'Salta porta dritto alle stelle che aspettano', () => !document.querySelector('.apertura') && document.querySelectorAll('.riga[data-tono="attesa"]').length === 4);
    await p.context().close();
    Object.assign(stato, { scan: null, fermo: undefined, errore: 'PowerShell non risponde.' });
    p = await apri(1320, 880, { film: true });
    await aspetta(p, 'con un errore niente film', () => !document.querySelector('.apertura') && /L’analisi non è riuscita/.test(document.querySelector('.frase').textContent));
    await p.context().close();
  }
  if (parte === 'foto') {
    const [w, h, dove, ...quali] = resto;
    fs.mkdirSync(dove, { recursive: true });
    for (const q of quali) {
      const [chi, ...op] = q.split('+'), [id, stella] = chi.split(':'), con = (x) => op.includes(x);
      Object.assign(stato, { agente: !(con('demo') || con('clinica')), scan: con('vuoto') || con('attesa') || con('errore') ? null : con('storia') ? fresca(demo.casa) : demo.casa, fermo: con('attesa') ? 3 : undefined, errore: con('errore') ? 'PowerShell non risponde.' : undefined, inventario: con('inventario') || con('giro'), giro: con('giro'), excel: con('giro') ? 'aggiornato' : undefined, dialogo: con('dialogo'), lavoro: LAVORI[op.find((x) => LAVORI[x])], ping: GUAI[op.find((x) => GUAI[x])], giri: 0, storia: con('storia') ? STORIA.length : 0, diretta: con('diretta') ? 55 : undefined, lettura: null });
      if (con('telefono')) Object.assign(stato, { telefono: { ...STATO, ...(con('permesso') && { posizione: 'no' }) }, scan: con('studio') ? telefoni.clinica : telefoni.casa });
      const secondi = +(op.find((x) => x.startsWith('secondi='))?.slice(8) ?? 0), p = await apri(+w, +h, { secondi, mosso: con('mosso'), senza: con('buio'), chiaro: con('chiaro'), preferenze: { ...(con('clinica') && { 'polaris.demo': 'clinic' }), ...(con('cliente') && { 'polaris.tecnico': false }) } });
      await vai(p, id);
      if (stella !== undefined) await p.evaluate((i) => document.querySelectorAll('.capo')[i].click(), +stella);
      for (let i = 0; i < secondi; i++) await p.clock.runFor(1000), await sleep(12); // le risposte arrivano dalla rete vera
      if (con('diretta')) await p.waitForFunction(() => /in diretta/.test(document.querySelector('.dati').textContent)), await sleep(2500);
      const indietro = +(op.find((x) => x.startsWith('prima='))?.slice(6) ?? 0);
      if (indietro) await p.locator('.tempo canvas').focus();
      for (let i = 0; i < indietro; i++) await p.keyboard.press('ArrowLeft');
      await sleep(con('mosso') ? 6000 : 700);
      if (con('fogli')) await p.evaluate(() => document.querySelector('#fogli').scrollIntoView()), await sleep(500);
      for (const x of op.filter((x) => x.startsWith('clic='))) await p.getByText(x.slice(5), { exact: true }).last().click(), await sleep(900);
      for (const x of op.filter((x) => x.startsWith('foglio='))) await p.evaluate((q) => document.querySelector(q).scrollIntoView({ block: 'start' }), `#foglio-${x.slice(7)}`), await sleep(900);
      if (con('menu')) await p.click('.barra'), await sleep(500);
      if (con('altro')) await p.click('.leve summary'), await sleep(300);
      if (con('intera')) await sleep(1500);
      const f = path.join(dove, `${w}-${q.replace(/[^\w-]+/g, '-')}.png`);
      await p.screenshot({ path: f, fullPage: con('intera') });
      console.log(f);
      await p.context().close();
    }
  }
  if (parte === 'misure' || TEL) {
    const quali = resto[0] ? [resto[0].split('x').map(Number)] : TEL ? SCHERMI : [[360, 640], [390, 844], [768, 1024], [1000, 640], [1240, 720], [1284, 690], [1320, 880], [1920, 1000], [642, 345], [844, 390], [856, 460], [1027, 552], [1188, 593]];
    // Le ultime cinque sono finestre basse: è quello che resta con lo zoom al 125, 150 e 200 %, o su un portatile Full HD al 150 %. La clinica ha anche la barra dell'inventario in fondo, che toglie altezza alla pagina.
    for (const [w, h] of quali) for (const [quale, scan] of Object.entries(demo)) {
      // La casa ha già altre analisi: in fondo al cielo c'è la striscia del tempo.
      Object.assign(stato, { scan, inventario: quale === 'clinica', giro: true, storia: quale === 'casa' ? STORIA.length : 0 });
      const p = await apri(w, h);
      if (stato.storia) await p.waitForSelector('[role="slider"]');
      for (const id of TUTTE) {
        const viva = await vaiO(p, id);
        const r = await p.evaluate(async ([id, storia]) => {
          const R = (e) => e.getBoundingClientRect(), attimo = () => new Promise((f) => setTimeout(f, 60)), grande = innerWidth >= 1000, out = [], $ = (q) => [...document.querySelectorAll(q)], tutto = document.documentElement;
          const guarda = (dove) => {
            if (tutto.scrollWidth > tutto.clientWidth) out.push(`${dove}: sborda di ${tutto.scrollWidth - tutto.clientWidth}`);
            // Le parole: nessuna tagliata a destra.
            for (const e of $('.parole b, .parole small, .parole p, .parole h1, .parole .nome, .parole button, .parola, .limite, .voci span')) { if (e.closest('.sr-only')) continue; const q = R(e), col = R(document.querySelector('.parole')); if (q.width && !e.closest('.voci, .tendina > div') && (q.right > col.right + (e.closest('.chi') ? 9 : 3) || q.left < col.left - 9)) out.push(`${dove}: «${e.textContent.slice(0, 40)}» esce di ${Math.round(Math.max(q.right - col.right, col.left - q.left))}`); if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') out.push(`${dove}: «${e.textContent.slice(0, 40)}» tagliata`); }
            // I nomi sulla scena: dentro la tela, mai uno sull'altro, mai sul testo, mai sulla propria stella.
            const C = document.querySelector('.scena').cielo, F = C.F, n = C.nomiQui.filter(Boolean), P = C.punti.map((q) => F.dove(...q));
            P.forEach((q, i) => (q[0] < (grande ? C.testo + 8 : 6) || q[0] > tutto.clientWidth - 6) && i !== C.aperta && out.push(`${dove}: stella ${i + 1} fuori (${Math.round(q[0])})`));
            n.forEach((a, i) => {
              if (a.x < (grande ? C.testo + 8 : 4) || a.x1 > tutto.clientWidth + 2 || a.y < 12 || a.y + a.alto - 16 > F.h) out.push(`${dove}: nome ${i + 1} fuori (${[a.x, a.x1, a.y].map(Math.round)})`);
              n.forEach((b, j) => j > i && a.x < b.x1 - 8 && a.x1 - 8 > b.x && a.y - 12 < b.y + b.alto - 16 && a.y + a.alto - 16 > b.y - 12 && out.push(`${dove}: nomi ${i + 1} e ${j + 1} sovrapposti`));
              P.forEach((q, j) => j !== C.aperta && q[0] > a.x + 1 && q[0] < a.x1 - 7 && q[1] > a.y - 13 && q[1] < a.y + a.alto - 16 && out.push(`${dove}: nome ${i + 1} sulla stella ${j + 1}`));
            });
            C.detti.forEach((a, i) => (a.x < 4 || a.x1 > tutto.clientWidth + 2 || a.y < 12 || a.y + a.alto - 16 > F.h) && out.push(`${dove}: scritta ${i + 1} fuori (${[a.x, a.x1, a.y].map(Math.round)})`));
            // Dentro una stella: il numero grande resta scoperto, e nessuna scritta sta sull'altra.
            const cima = C.cifra && F.dove(-C.cifra[0], C.alto + C.cifra[1], 0), piede = C.cifra && F.dove(C.cifra[0], C.alto - C.cifra[1], 0);
            C.detti.forEach((a, i) => {
              if (cima && a.x < piede[0] && a.x1 - 6 > cima[0] && a.y - 11 < piede[1] && a.y + a.alto - 16 > cima[1]) out.push(`${dove}: scritta ${i + 1} sul numero (${[a.x, a.x1, a.y, ...cima, ...piede].map(Math.round)})`);
              C.detti.forEach((b, j) => j > i && a.x < b.x1 && a.x1 > b.x && a.y - 11 < b.y + b.alto - 16 && a.y + a.alto - 16 > b.y - 11 && out.push(`${dove}: scritte ${i + 1} e ${j + 1} attaccate`));
            });
            // La striscia del tempo: tutta nella finestra, e né stelle né nomi le stanno sopra.
            const striscia = document.querySelector('.tempo');
            if (!!striscia !== (storia && !['plan', 'guide', 'inventario', 'trasferimento', 'monitor'].includes(id)) && id !== 'monitor') out.push(`${dove}: la striscia ${striscia ? 'non ci va' : 'manca'}`);
            if (striscia) {
              const s = R(striscia), cima = s.top - R(document.querySelector('.scena')).top;
              if (s.right > tutto.clientWidth || s.left < (grande ? C.testo : 0) || R(striscia.querySelector('canvas')).width < 150) out.push(`${dove}: striscia fuori o stretta (${[s.left, s.right].map(Math.round)})`);
              n.forEach((a, i) => a.y + a.alto - 16 > cima && out.push(`${dove}: nome ${i + 1} sulla striscia`));
              P.forEach((q, i) => i !== C.aperta && q[1] > cima - 6 && out.push(`${dove}: stella ${i + 1} sulla striscia`));
            }
            if (!grande) {
              // Tra il cielo, se resta a vista, e la barra ci deve stare il testo; la riga aperta parte da lì, e «Chiudi» sta in cima al cielo.
              const palco = document.querySelector('.palco'), cima = getComputedStyle(palco).position === 'sticky' ? R(palco).bottom : 0, posto = R(document.querySelector('.barra')).top - cima;
              if (posto < 200) out.push(`${dove}: ${Math.round(posto)} px per leggere`);
              if (dove === 'chiusa') return;
              const su = R(document.querySelector('.riga.su')).top - cima, x = R(document.querySelector('.indietro')).top - R(palco).top;
              // Sotto le ultime stelle del telefono non c'è niente: lì la pagina finisce prima.
              const inFondo = window.PolarisTelefono && scrollY + innerHeight >= tutto.scrollHeight - 2;
              if (su < -2 || (su > 60 && !(inFondo && su < 120))) out.push(`${dove}: riga aperta a ${Math.round(su)} px`);
              if (x < 0 || x > 6) out.push(`${dove}: «Chiudi» a ${Math.round(x)} px dalla cima del cielo`);
              return;
            }
            const c = R(document.querySelector('.comandi')), b = document.querySelector('.righe'), u = R(b), fine = R(document.querySelector('.prima')).bottom;
            if (u.bottom > c.top + 1) out.push(`${dove}: righe sui comandi di ${Math.round(u.bottom - c.top)}`);
            if (c.bottom > fine) out.push(`${dove}: comandi fuori di ${Math.round(c.bottom - fine)}`);
            if (dove === 'chiusa' && b.scrollHeight > b.clientHeight + 1) out.push(`${dove}: righe da scorrere di ${b.scrollHeight - b.clientHeight}`);
            if (dove !== 'chiusa' && b.clientHeight < 200) out.push(`${dove}: solo ${b.clientHeight} px di testo`);
            const v = document.querySelector('.voci');
            if (v.scrollHeight > v.clientHeight + 1) out.push(`menu da scorrere di ${v.scrollHeight - v.clientHeight}`);
          };
          await attimo();
          guarda('chiusa');
          const capi = $('.capo');
          if (id !== 'overview') for (let i = 0; i < 4; i++) {
            if (capi[i].disabled) continue;
            capi[i].click();
            await attimo();
            if (!capi[i].parentElement.querySelector('.dentro')) out.push(`stella ${i} non si apre`);
            guarda(`stella ${i}`);
            capi[i].click();
            await attimo();
          }
          return out;
        }, [id, !!stato.storia || viva]);
        vero(`${w}x${h} ${quale} ${id}`, !r.length, r.slice(0, 6).join('; '));
      }
      if (w < 1000) {
        await p.click('.barra');
        const q = await p.evaluate(() => [...document.querySelectorAll('.app .prima button, .menu button, .menu summary, .barra')].filter((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden' && (e.offsetHeight < 44 || e.offsetWidth < 44)).map((e) => `${(e.textContent || e.className).slice(0, 18)} ${e.offsetWidth}x${e.offsetHeight}`));
        vero(`${w}x${h} bersagli per il dito`, !q.length, q.slice(0, 6).join(', '));
      }
      await p.context().close();
    }
  }
  // Le schede, tutte aperte: niente che esce di lato, testi leggibili (contrasto WCAG 2.1 AA e grandezza), bersagli per il dito.
  if (parte === 'fogli' || TEL) {
    const quali = resto[0] ? [resto[0].split('x').map(Number)] : TEL ? SCHERMI.slice(0, 3) : [[390, 844], [1000, 640], [1320, 880]];
    for (const [w, h] of quali) for (const [quale, scan] of Object.entries(demo)) for (const chiaro of [false, true]) {
      Object.assign(stato, { scan, inventario: true, giro: quale === 'clinica' });
      const p = await apri(w, h, { chiaro, hasTouch: w < 1000 });
      for (const id of TUTTE) {
        await vaiO(p, id);
        const r = await p.evaluate(async (dito) => {
          const attimo = () => new Promise((f) => setTimeout(f, 120)), cx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }), memo = {}, out = new Set();
          const rgba = (c) => (memo[c] ??= (() => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const [r, g, b, a] = cx.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; })());
          const sopra = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])), L = (c) => c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
          const fondo = (e) => { const pila = []; for (let x = e; x; x = x.parentElement) { const c = rgba(getComputedStyle(x).backgroundColor); if (c[3]) pila.push(c); if (c[3] === 1) break; } return pila.reduceRight((b, a) => sopra(a, b), [255, 255, 255]); };
          const gira = (c) => { const [r, g, b] = c.map((v) => 255 - v); return [[-0.574, 1.43, 0.144], [0.426, 0.43, 0.144], [0.426, 1.43, -0.856]].map((m) => Math.min(255, Math.max(0, m[0] * r + m[1] * g + m[2] * b))); }, chiaro = document.documentElement.classList.contains('light');
          const chi = (e) => `${e.tagName.toLowerCase()}.${String(e.className.baseVal ?? e.className).split(' ').slice(0, 2).join('.')} «${e.textContent.trim().slice(0, 28)}»`;
          const guarda = (dove) => {
            if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.add(`${dove}: la pagina sborda di ${document.documentElement.scrollWidth - document.documentElement.clientWidth}`);
            const zona = document.querySelector('#fogli'), largo = zona.getBoundingClientRect().right;
            const w = document.createTreeWalker(zona, NodeFilter.SHOW_TEXT), righe = [];
            for (let n = w.nextNode(); n; n = w.nextNode()) {
              const e = n.parentElement; if (!n.data.trim() || e.closest('.sr-only, script, style, option, [hidden], .pdoc-sheet')) continue;
              const g = document.createRange(); g.selectNodeContents(n); const q = g.getBoundingClientRect(); if (!q.width || !q.height) continue;
              const s = getComputedStyle(e), svg = e instanceof SVGElement; if (s.visibility === 'hidden') continue;
              let o = 1, sta = false;
              for (let x = e; x; x = x.parentElement) { const t = getComputedStyle(x); o *= x.style.opacity ? 1 : +t.opacity; sta ||= /sticky|fixed/.test(t.position); } // la dissolvenza d'ingresso non conta
              // Per le sovrapposizioni: quello che si vede davvero, senza ciò che resta apposta sopra la pagina mentre scorre.
              const box = s.overflow === 'visible' ? null : e.getBoundingClientRect();
              if (!svg && !sta && !e.closest('.nm-stage, .treemap, .table-wrap, .tx-canvas')) for (const x of g.getClientRects()) if (!box || x.top < box.bottom - 2) righe.push([box ? { top: x.top, bottom: x.bottom, left: Math.max(x.left, box.left), right: Math.min(x.right, box.right) } : x, e]);
              if (!svg && !e.closest('.table-wrap, .diagram-stage, .nm-stage, .tx, .treemap, .code-block, [data-scorre]') && q.right > largo + 1) out.add(`${dove}: esce di ${Math.round(q.right - largo)}: ${chi(e)}`);
              const px = parseFloat(s.fontSize); if (!svg && px < 13.4 && !e.closest('.nm-stage, .treemap')) out.add(`${dove}: ${px}px: ${chi(e)}`);
              const neg = e.closest('.negativo'), c = rgba(svg ? s.fill : s.color), f = neg ? [2, 10, 24] : fondo(svg ? e.ownerSVGElement.parentElement : e), v = sopra([...c.slice(0, 3), c[3] * o], f), esce = neg && chiaro ? gira : (x) => x, a = L(esce(v)), b = L(esce(f)), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
              const serve = px >= 24 || (px >= 18.6 && +s.fontWeight >= 700) ? 3 : 4.5;
              if (k < serve - 0.02 && !e.closest('button:disabled, [aria-disabled=true], .tm-tile, .iso, .tx-chip-t, .nm-pkt-t, .nm-node.dim')) out.add(`${dove}: contrasto ${k.toFixed(2)}: ${chi(e)}`);
            }
            // Nessun testo sopra un altro.
            righe.sort((a, b) => a[0].top - b[0].top);
            righe.forEach(([a, e], i) => { for (let j = i + 1; j < righe.length && righe[j][0].top < a.bottom - 6; j++) { const [b, f] = righe[j]; if (e !== f && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3) out.add(`${dove}: testi sovrapposti: ${chi(e)} e ${chi(f)}`); } });
            if (dito) for (const e of zona.querySelectorAll('button, summary, select, input:not([type=checkbox], [type=radio]), a.btn')) { const q = e.getBoundingClientRect(); if (q.width && q.height && getComputedStyle(e).display !== 'inline' && !e.closest('.nm-stage, .treemap, p, td, th, [hidden]') && (q.height < 43.5 || q.width < 24)) out.add(`${dove}: bersaglio ${Math.round(q.width)}x${Math.round(q.height)}: ${chi(e)}`); }
          };
          const apriTutto = async () => { for (const d of document.querySelectorAll('#fogli details')) d.open = true; for (const b of [...document.querySelectorAll('#fogli .finding-head')].slice(0, 2)) b.click(); await attimo(); };
          await attimo(); await apriTutto(); guarda('pagina');
          for (const t of [...document.querySelectorAll('.trasf-schede [role=tab]')].slice(1)) { t.click(); await attimo(); await attimo(); await apriTutto(); guarda(t.textContent); }
          const capi = document.querySelectorAll('.capo');
          for (let i = 0; i < capi.length; i++) {
            if (capi[i].disabled || document.querySelector('.prima').dataset.pag === 'overview') continue;
            document.querySelectorAll('.capo')[i].click(); await attimo(); await apriTutto(); guarda(`stella ${i}`);
            document.querySelectorAll('.capo')[i].click(); await attimo();
          }
          return [...out];
        }, w < 1000);
        vero(`${w}x${h} ${quale} ${chiaro ? 'chiaro' : 'scuro'} ${id}`, !r.length, `(${r.length})\n   ` + r.slice(0, 14).join('\n   '));
      }
      await p.context().close();
    }
  }
  // L'app Android, dopo le misure e le schede di qui sopra: la scansione dall'inizio alla fine, la mappa con le dita, gli avvisi, il tasto indietro.
  if (TEL) {
    for (const [w, h] of resto[0] ? [resto[0].split('x').map(Number)] : SCHERMI) {
      Object.assign(stato, { telefono: STATO, scan: { ...demo.casa, infra: undefined }, storia: 0, cerca: undefined, chiamate: [], diretta: undefined, lettura: null });
      const p = await apri(w, h), cdp = await p.context().newCDPSession(p), qui = `${w}x${h}`, indietro = () => p.evaluate(() => window.polarisIndietro());
      const dita = (type, ...v) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: v.map(([x, y], id) => ({ x, y, id })) });
      /** Da un punto all'altro, un dito o due insieme. */
      const muovi = async (da, a) => { await dita('touchStart', ...da); for (let i = 1; i <= 10; i++) { await dita('touchMove', ...da.map(([x, y], j) => [x + ((a[j][0] - x) * i) / 10, y + ((a[j][1] - y) * i) / 10])); await sleep(16); } await dita('touchEnd'); await sleep(350); };
      const tocca = async (x, y) => { await dita('touchStart', [x, y]); await dita('touchEnd'); };
      const mappa = (dove) => p.evaluate((dove) => { const e = document.querySelector(`${dove} .nm-stage`), r = e.getBoundingClientRect(), [x, y, k] = e.querySelector('.nm-canvas > g').getAttribute('transform').match(/-?[\d.]+/g).map(Number); return { x, y, k, cx: r.x + r.width / 2, cy: r.y + r.height / 2, h: r.height, scroll: Math.round(scrollY) }; }, dove);
      // La pagina Telefono: ogni stella apre la sua scheda, e il pulsante porta alla pagina giusta delle Impostazioni.
      await vai(p, 'telefono');
      for (const [i, quale] of ['spazio', 'batteria', 'batteria', 'sistema'].entries()) {
        await p.evaluate((i) => document.querySelectorAll('.capo')[i].click(), i);
        await p.locator('#fogli .kv + .muted + .chip-actions .btn').first().click();
        vero(`${qui} telefono, stella ${i}: il pulsante apre «${quale}»`, (await p.evaluate(() => detto.filter((x) => x[0] === 'impostazioni').pop()?.[1])) === quale, JSON.stringify(await p.evaluate(() => detto)));
        await p.evaluate((i) => document.querySelectorAll('.capo')[i].click(), i);
      }
      await vai(p, 'overview');
      // Dalla Panoramica un tocco porta alla scansione.
      await premi(p, 'Cerca gli apparecchi');
      await quando(p, `${qui} «Cerca gli apparecchi» porta alla scansione`, () => document.querySelector('.prima').dataset.pag === 'lan' && document.querySelector('#foglio-inventario'));
      const parti = p.locator('#foglio-inventario .btn.primary');
      vero(`${qui} senza autorizzazione la scansione non parte`, (await parti.isDisabled()) && !(await p.locator('.appa').count()));
      await p.locator('#foglio-inventario input[type=checkbox]').check();
      await parti.click();
      await quando(p, `${qui} la scansione dice a che punto è`, () => document.querySelector('#foglio-inventario [role=progressbar]'));
      await quando(p, `${qui} la scansione finisce e gli apparecchi si leggono`, () => document.querySelectorAll('#foglio-inventario .appa').length > 5);
      await quando(p, `${qui} a ricerca finita il primo apparecchio è sullo schermo`, () => { const r = document.querySelector('#foglio-inventario .appa-riga').getBoundingClientRect(); return r.top >= 0 && r.bottom < document.querySelector('.barra').getBoundingClientRect().top; });
      vero(`${qui} lo schermo resta acceso mentre cerca, poi si lascia`, (await p.evaluate(() => detto.filter((x) => x[0] === 'schermoAcceso').map((x) => x[1]).join())) === 'true,false', JSON.stringify(await p.evaluate(() => detto)));
      vero(`${qui} niente MAC e niente tabella`, await p.evaluate(() => !document.querySelector('#foglio-inventario table') && !/([0-9a-f]{2}[:-]){5}[0-9a-f]{2}/i.test(document.querySelector('#foglio-inventario').innerText)));
      await p.locator('#foglio-inventario select').selectOption('tempo');
      await p.locator('#foglio-inventario .appa-riga', { hasText: 'router' }).first().click();
      vero(`${qui} i dettagli stanno uno sotto l’altro, larghi quanto la riga`, await p.evaluate(() => { const d = document.querySelector('.appa-dentro').getBoundingClientRect().width; return [...document.querySelectorAll('.appa-dentro dd')].every((x) => x.getBoundingClientRect().width > d * 0.9); }));
      vero(`${qui} il router ha «Apri nel browser»`, /^https?:\/\/192\.168\.1\.1\/$/.test(await p.locator('#foglio-inventario a.btn').first().getAttribute('href')));
      // La mappa: nella pagina il dito fa scorrere la pagina, a tutto schermo muove la mappa.
      await vai(p, 'lan');
      await p.evaluate(() => { const c = document.querySelector('.capo[aria-expanded=true]'); if (c) c.click(); });
      await quando(p, `${qui} la mappa è nella pagina`, () => document.querySelector('#foglio-mappa .nm-stage'));
      await p.evaluate(() => document.querySelector('#foglio-mappa .nm-stage').scrollIntoView({ block: 'center' }));
      await sleep(400);
      let a = await mappa('#foglio-mappa'), b;
      vero(`${qui} anche nella pagina i nomi della mappa si leggono`, a.k * 11 >= 11, a.k);
      await muovi([[a.cx, a.cy + 60]], [[a.cx, a.cy - 60]]);
      b = await mappa('#foglio-mappa');
      vero(`${qui} il dito sulla mappa fa scorrere la pagina`, b.scroll > a.scroll + 40 && b.x === a.x && b.y === a.y, JSON.stringify([a, b]));
      await p.locator('#foglio-mappa button', { hasText: 'A tutto schermo' }).click();
      await quando(p, `${qui} la mappa si apre a tutto schermo`, () => document.querySelector('.nm-pieno .nm-node'));
      await sleep(500);
      a = await mappa('.nm-pieno');
      const pieno = await p.evaluate(() => { const d = document.querySelector('.nm-pieno'), r = d.getBoundingClientRect(); return { tutto: r.width === innerWidth && Math.abs(r.height - innerHeight) < 1, sborda: d.scrollWidth - d.clientWidth, piccoli: [...d.querySelectorAll('button, input')].filter((e) => { const q = e.getBoundingClientRect(); return q.height < 43.5 || q.width < 43.5; }).map((e) => e.textContent || e.ariaLabel), titolo: document.activeElement?.tagName, carattere: Math.min(...[...d.querySelectorAll('.nm-label, .nm-ip')].map((e) => parseFloat(getComputedStyle(e).fontSize))), dice: d.querySelector('.nm-fuori').textContent }; });
      vero(`${qui} tutto lo schermo, comandi da 44, fuoco dentro`, pieno.tutto && !pieno.sborda && !pieno.piccoli.length && pieno.titolo === 'H2', JSON.stringify(pieno));
      vero(`${qui} i nomi si leggono (${(a.k * pieno.carattere).toFixed(1)} px) e la mappa ha posto`, a.k * pieno.carattere >= 11 && a.h > h * (w > h ? 0.55 : 0.6), JSON.stringify([a, pieno]));
      vero(`${qui} dice quanti restano fuori`, /^\d+ su \d+ fuori vista|tutti in vista/.test(pieno.dice), pieno.dice);
      await muovi([[a.cx - 30, a.cy], [a.cx + 30, a.cy]], [[a.cx - 90, a.cy], [a.cx + 90, a.cy]]);
      b = await mappa('.nm-pieno');
      vero(`${qui} due dita ingrandiscono`, b.k > a.k * 1.8, JSON.stringify([a.k, b.k]));
      await muovi([[a.cx, a.cy]], [[a.cx + 50, a.cy + 40]]);
      a = await mappa('.nm-pieno');
      vero(`${qui} un dito sposta la mappa e non la pagina`, Math.abs(a.x - b.x - 50) < 3 && Math.abs(a.y - b.y - 40) < 3 && a.k === b.k && a.scroll === b.scroll, JSON.stringify([a, b]));
      await p.locator('.nm-pieno button', { hasText: 'Adatta' }).click();
      await sleep(900);
      vero(`${qui} «Adatta» mostra tutto`, /tutti in vista/.test(await p.locator('.nm-pieno .nm-fuori').textContent()));
      // I nomi o si leggono o non ci sono: le parole di 4 pixel non servono a nessuno.
      const lontano = await p.evaluate(() => ({ k: Number(document.querySelector('.nm-pieno .nm-canvas > g').getAttribute('transform').match(/scale\(([\d.]+)/)[1]), scritte: [...document.querySelectorAll('.nm-pieno .nm-canvas :is(text, .nm-pkt-box)')].filter((e) => e.getClientRects().length).length, dice: document.querySelector('.nm-pieno .nm-fuori').textContent }));
      vero(`${qui} da lontano restano i disegni, e dice come leggere i nomi`, lontano.k > 0.9 || (!lontano.scritte && /due dita/.test(lontano.dice)), JSON.stringify(lontano));
      // Un punto vuoto della mappa, per il doppio tocco.
      const vuoto = await p.evaluate(() => { const r = document.querySelector('.nm-pieno .nm-stage').getBoundingClientRect(); for (let y = r.top + 12; y < r.bottom; y += 12) for (let x = r.left + 12; x < r.right; x += 12) if (!document.elementFromPoint(x, y)?.closest('.nm-node')) return [x, y]; });
      b = await mappa('.nm-pieno');
      await tocca(...vuoto), await sleep(90), await tocca(...vuoto), await sleep(900);
      a = await mappa('.nm-pieno');
      vero(`${qui} il doppio tocco ingrandisce`, a.k > b.k * 1.6, JSON.stringify([b.k, a.k]));
      await p.locator('.nm-pieno button', { hasText: 'Adatta' }).click();
      await sleep(900);
      const nodo = await p.evaluate(() => { const r = [...document.querySelectorAll('.nm-pieno .nm-node')].find((e) => /Router/.test(e.ariaLabel ?? e.getAttribute('aria-label'))).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      await tocca(...nodo);
      await quando(p, `${qui} un tocco apre i dettagli dal basso, o di lato se è girato`, (basso) => { const e = document.querySelector('.nm-pieno .nm-panel')?.getBoundingClientRect(), s = document.querySelector('.nm-pieno .nm-stage').getBoundingClientRect(); return e && Math.abs(e.bottom - s.bottom) < 2 && (basso ? Math.abs(e.width - s.width) < 2 && e.height < s.height * 0.7 : e.right <= s.right + 1); }, w < 760 && w < h);
      // Il tasto indietro: dettagli, mappa, stella, Panoramica, fuori.
      const passi = [];
      passi.push(await indietro()); await quando(p, `${qui} indietro chiude i dettagli`, () => !document.querySelector('.nm-panel') && document.querySelector('.nm-pieno'));
      await p.locator('.nm-pieno button', { hasText: 'Elenco' }).click();
      vero(`${qui} l'elenco sta nello schermo`, await p.evaluate(() => { const e = document.querySelector('.nm-pieno .nm-list'); return e.scrollWidth <= e.clientWidth && !e.querySelector('table') && e.querySelectorAll('.appa').length > 4; }));
      passi.push(await indietro()); await quando(p, `${qui} poi la mappa, e il fuoco torna al pulsante`, () => !document.querySelector('.nm-pieno') && /A tutto schermo/.test(document.activeElement?.textContent));
      await p.evaluate(() => document.querySelectorAll('.capo')[0].click());
      await quando(p, `${qui} si apre una stella`, () => document.querySelector('.riga.su'));
      await p.click('.barra');
      passi.push(await indietro()); await quando(p, `${qui} poi il menu`, () => !document.querySelector('.app').classList.contains('col-menu') && document.querySelector('.riga.su'));
      passi.push(await indietro()); await quando(p, `${qui} poi la stella`, () => !document.querySelector('.riga.su') && document.querySelector('.prima').dataset.pag === 'lan');
      passi.push(await indietro()); await quando(p, `${qui} poi torna alla Panoramica`, () => document.querySelector('.prima').dataset.pag === 'overview');
      passi.push(await indietro());
      vero(`${qui} e solo allora lascia uscire`, passi.join() === 'true,true,true,true,true,false', passi.join());
      // Gli avvisi: una volta sola per pagina, con il pulsante giusto.
      const avviso = () => p.evaluate(() => [...document.querySelectorAll('.avviso')].map((e) => e.innerText.replace(/\s+/g, ' ')));
      vero(`${qui} se va tutto bene, nessun avviso`, !(await avviso()).length);
      for (const [cambia, parola, chiesto] of [[{ posizione: 'no' }, /posizione/, 'chiediPosizione'], [{ chiedibile: false }, /posizione/, 'impostazioni,app'], [{ posizione: 'precisa', posizioneAccesa: false }, /spenta/, 'impostazioni,posizione'], [{ posizioneAccesa: true, rete: 'mobile', predefinita: 'mobile' }, /Wi-Fi/, 'impostazioni,wifi']]) {
        await p.evaluate((o) => ((detto.length = 0), cambia(o)), cambia);
        await quando(p, `${qui} l'avviso ${JSON.stringify(cambia)} compare, uno solo`, (parola) => { const v = document.querySelectorAll('.avviso'); return v.length === 1 && RegExp(parola).test(v[0].innerText); }, parola.source);
        const [testo] = await avviso();
        await p.locator('.avviso button').first().click();
        vero(`${qui} e il suo pulsante chiede «${chiesto}»`, (await p.evaluate(() => detto.map((x) => x.join()).join(';'))) === chiesto, JSON.stringify([testo, await p.evaluate(() => detto)]));
      }
      // Con i soli dati mobili lo dice anche la pagina della rete.
      await vai(p, 'lan');
      await quando(p, `${qui} l'avviso dei dati mobili c'è anche nella Rete locale`, () => document.querySelectorAll('.avviso').length === 1);
      await p.evaluate(() => cambia({ rete: 'wifi', predefinita: 'wifi' }));
      // Un salvataggio non riuscito si legge anche con il documento aperto.
      await vai(p, 'overview');
      await p.evaluate(() => [...document.querySelectorAll('.prima button')].find((e) => e.textContent === 'Documento da salvare').click());
      await quando(p, `${qui} il documento si apre`, () => document.querySelector('.pdoc-modal'));
      // I messaggi lasciano passare il dito, e così elementFromPoint non li vede: qui si guarda solo chi sta sopra.
      await p.evaluate(() => (document.querySelector('.toasts').style.pointerEvents = 'auto'));
      await p.evaluate(() => dispatchEvent(new CustomEvent('polaris-salvato', { detail: { esito: 'errore', motivo: 'spazio esaurito' } })));
      await quando(p, `${qui} un salvataggio non riuscito si legge sopra il documento`, () => { const r = document.querySelector('.toast.error')?.getBoundingClientRect(); return r && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.toast'); });
      await indietro();
      // Le licenze: testo che si scorre, chiuso dal tasto indietro; senza il file lo dice.
      const licenze = async () => { await p.click('.barra'); if (!(await p.locator('.leve[open]').count())) await p.click('.leve summary'); await p.locator('.leve button', { hasText: 'Licenze' }).click(); };
      stato.licenze = 'Licenza <b>di prova</b>\n'.repeat(400);
      await licenze();
      await quando(p, `${qui} le licenze si leggono come testo, e si scorrono`, () => { const e = document.querySelector('.licenze pre'), r = document.querySelector('.licenze')?.getBoundingClientRect(); return e && !e.querySelector('b') && e.scrollHeight > e.clientHeight + 100 && r.top >= 0 && r.bottom <= innerHeight + 1; });
      await indietro();
      await quando(p, `${qui} indietro chiude le licenze`, () => !document.querySelector('.licenze'));
      while (await p.evaluate(() => document.querySelector('.app').classList.contains('col-menu'))) await indietro();
      // Nella Guida indietro torna ai risultati della ricerca, poi alla Guida, e solo dopo alla Panoramica.
      await vai(p, 'guide');
      await p.fill('[data-search]', 'canale');
      await quando(p, `${qui} i risultati prendono il posto del cielo e delle strade`, () => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return document.querySelector('#guide-results') && r('.palco').bottom <= 0 && r('.domande').top > -2 && r('.domande').top < 60 && !r('.righe').height && r('.result').bottom < innerHeight; });
      await p.fill('[data-search]', '');
      await quando(p, `${qui} cancellando la domanda il campo resta a vista`, () => { const r = document.querySelector('[data-search]').getBoundingClientRect(); return !document.querySelector('#guide-results') && r.top >= 0 && r.bottom < document.querySelector('.barra').getBoundingClientRect().top; });
      await p.fill('[data-search]', 'canale');
      await p.locator('#guide-results .result').first().click();
      await quando(p, `${qui} dalla ricerca si apre un risultato, dal titolo`, () => { const y = document.querySelector('#article-title')?.getBoundingClientRect().top; return y > 0 && y < 200; });
      // Dentro un articolo si cerca ancora e se ne apre un altro: indietro chiude l'articolo, non la ricerca che gli sta sotto.
      await p.fill('[data-search]', 'stampante');
      await p.locator('#guide-results .result').first().click();
      await quando(p, `${qui} da un articolo si passa a un altro con la ricerca`, () => /stampa/i.test(document.querySelector('#article-title')?.textContent));
      await indietro();
      await quando(p, `${qui} indietro torna all'articolo di prima, la ricerca non si tocca`, () => document.querySelector('#article-title') && !/stampa/i.test(document.querySelector('#article-title').textContent) && document.querySelector('[data-search]').value === 'stampante');
      await p.fill('[data-search]', 'canale');
      const guida = [];
      guida.push(await indietro()); await quando(p, `${qui} indietro torna ai risultati`, () => { const y = document.querySelector('.result')?.getBoundingClientRect().top; return !document.querySelector('#article-title') && y > 0 && y < innerHeight && document.querySelector('[data-search]').value === 'canale'; });
      guida.push(await indietro()); await quando(p, `${qui} poi la ricerca si svuota, e torna il cielo`, () => !document.querySelector('#guide-results') && document.querySelector('.prima').dataset.pag === 'guide' && scrollY === 0 && document.querySelector('.palco').getBoundingClientRect().top === 0 && (innerHeight < 640 || document.querySelector('.domande').getBoundingClientRect().bottom < innerHeight));
      guida.push(await indietro()); await quando(p, `${qui} e dalla Guida alla Panoramica`, () => document.querySelector('.prima').dataset.pag === 'overview');
      vero(`${qui} e solo allora lascia uscire dalla Guida`, guida.concat(await indietro()).join() === 'true,true,true,false', guida.join());
      vero(`${qui} il computer non si interroga mai`, !stato.chiamate.some((c) => /api\/(inventario|trasferimento)/.test(c)), stato.chiamate.join(' '));
      await p.context().close();
      // Senza il nome della rete la nuova analisi toglie quello che si è trovato: prima lo chiede.
      const casa = telefoni.casa;
      stato.scan = { ...casa, wifi: { ...casa.wifi, connected: { ...casa.wifi.connected, ssid: '', bssid: '' } } };
      stato.licenze = undefined;
      const s = await apri(w, h), parte = () => stato.chiamate.filter((c) => c === 'POST api/scan').length, prima = parte();
      await premi(s, 'Rifai l’analisi');
      await quando(s, `${qui} senza il nome della rete chiede prima di rifare l'analisi`, () => /si tolgono/.test(document.querySelector('.modal-dialog')?.innerText));
      await s.evaluate(() => window.polarisIndietro());
      await quando(s, `${qui} e chi torna indietro non perde niente`, () => !document.querySelector('.modal-dialog'));
      vero(`${qui} l'analisi non è partita`, parte() === prima);
      await premi(s, 'Rifai l’analisi');
      await s.locator('.modal-dialog .btn.primary').click();
      await sleep(600);
      vero(`${qui} con il sì parte`, parte() === prima + 1, stato.chiamate.join(' '));
      await s.context().close();
    }
  }
  // I casi difficili: niente scheda grafica, o che si perde; movimento ridotto; un test in corso; la stampa; chi usa la tastiera.
  if (parte === 'casi') {
    const stella = (p, n) => p.click(`${riga}${n}) .capo`), acceso = (p, q) => p.evaluate((q) => document.activeElement?.matches(q), q);
    Object.assign(stato, { agente: true, scan: demo.casa, storia: STORIA.length, inventario: true });
    // Senza WebGL le parole prendono tutto il posto: niente sopra le schede, e la spiegazione c'è.
    for (const [w, h] of [[390, 844], [1000, 640], [1284, 690]]) {
      const p = await apri(w, h, { senza: true });
      for (const id of PAGINE) {
        await vai(p, id);
        const r = await p.evaluate(async () => {
          const R = (q) => document.querySelector(q)?.getBoundingClientRect(), attimo = () => new Promise((f) => setTimeout(f, 80)), out = [];
          const guarda = (dove) => {
            const sopra = R('.parole').bottom - (R('.fogli')?.top ?? Infinity), p = document.querySelector('.adesso .perche');
            if (sopra > 1) out.push(`${dove}: parole sulle schede per ${Math.round(sopra)} px`);
            if (p && !p.offsetHeight) out.push(`${dove}: manca la spiegazione`);
          };
          await attimo();
          guarda('chiusa');
          const capi = document.querySelectorAll('.capo');
          if (document.querySelector('.prima').dataset.pag !== 'overview') for (let i = 0; i < 4; i++) if (!capi[i].disabled) { capi[i].click(); await attimo(); guarda(`stella ${i}`); capi[i].click(); await attimo(); }
          return out;
        });
        vero(`senza WebGL ${w}x${h} ${id}`, !r.length, r.slice(0, 5).join('; '));
      }
      await p.context().close();
    }
    // La scheda grafica si perde (driver che riparte, desktop remoto): niente strascico, al ritorno il cielo si ridisegna da sé, e se non torna restano le parole.
    const pieni = (p) => p.evaluate(() => { const c = document.querySelector('.scena'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 40) n += d[i] > 0; return n / (d.length / 40); });
    for (const mosso of [true, false]) {
      const come = mosso ? 'in movimento' : 'a cielo fermo', p = await apri(1284, 690, { mosso });
      await vai(p, 'pc');
      await quieto(p);
      vero(`${come} il cielo è disegnato`, (await pieni(p)) > 0.99);
      await p.evaluate(() => perdi.loseContext());
      await stella(p, 3);
      await sleep(1500);
      const persa = await pieni(p);
      vero(`${come} persa la luce restano solo i nomi`, persa < 0.1, persa);
      await p.evaluate(() => perdi.restoreContext());
      await sleep(1500);
      vero(`${come} quando torna il cielo si ridisegna`, (await pieni(p)) > 0.99, await pieni(p));
      await p.evaluate(() => perdi.loseContext());
      await quando(p, `${come} se non torna restano le parole`, () => document.querySelector('.prima').classList.contains('buio') && document.querySelector('.riga:nth-child(3) .dentro'));
      await p.context().close();
    }
    // Un test del processore, del disco o della memoria ha il PC tutto per sé: il cielo sta fermo, e poi riparte.
    Object.assign(stato, { agente: false });
    {
      const p = await apri(1284, 690, { mosso: true });
      await premi(p, 'Clinica'); // la Casa ha troppo poca memoria libera per il test della RAM
      await vai(p, 'pc');
      for (const [n, foglio, prima] of [[2, 'cpu'], [2, 'ram', '.consent'], [3, 'velocita-disco', '.consent']]) {
        await stella(p, n);
        const f = p.locator(`#foglio-${foglio}`);
        if (prima) await f.locator(prima).click();
        await f.locator('button', { hasText: /Simula il test|Ripeti il test|Avvia il test/ }).first().click();
        await p.evaluate(() => scrollTo(0, 0));
        await sleep(700);
        vero(`durante il test «${foglio}» il cielo sta fermo`, !(await passano(p)));
        await p.keyboard.press('Escape');
        await sleep(300);
        vero(`ma risponde («${foglio}»)`, await p.evaluate(() => document.querySelector('.scena').cielo.aperta === -1 && !document.querySelector('.riga.su')));
        await quando(p, `finito il test «${foglio}» riparte`, () => { const F = document.querySelector('.scena').cielo.F, t = window.eraT; window.eraT = F.t; return t !== undefined && F.t > t; });
      }
      await stella(p, 2);
      await p.locator('#foglio-ram .consent').click();
      await p.keyboard.press('Escape');
      await sleep(200);
      vero('dopo una spunta Esc chiude lo stesso la stella', !(await p.locator('.riga.su').count()));
      await p.context().close();
    }
    Object.assign(stato, { agente: true });
    // Una stella aperta con l'elenco già scorso parte dal titolo; il clic destro non apre niente; chi chiude resta dov'era.
    {
      const p = await apri(1284, 690);
      await vai(p, 'pc');
      await stella(p, 1);
      await p.evaluate(() => { const e = document.querySelector('.righe'); e.scrollTop = e.scrollHeight; });
      const sceso = await p.evaluate(() => document.querySelector('.righe').scrollTop);
      await stella(p, 4);
      await sleep(200);
      vero('la stella aperta parte dal titolo', sceso > 20 && (await p.evaluate(() => document.querySelector('.righe').scrollTop)) === 0, sceso);
      await p.click('.indietro');
      vero('«Chiudi» lascia il fuoco sulla riga', await acceso(p, '.riga:nth-child(4) .capo'));
      const [x, y] = await p.evaluate(() => { const C = document.querySelector('.scena').cielo; return C.F.dove(...C.punti[1]); });
      await p.mouse.click(x, y, { button: 'right' });
      await sleep(200);
      vero('il clic destro non apre', !(await p.locator('.riga.su').count()));
      // A cielo fermo la stella sotto il mouse si accende lo stesso.
      const luce = () => p.evaluate(([x, y]) => { const c = document.querySelector('.scena'), d = c.getContext('2d').getImageData(x - 40, y - 40, 80, 80).data; let n = 0; for (const v of d) n += v; return n; }, [Math.round(x), Math.round(y)]);
      await p.mouse.move(700, 660);
      await sleep(300);
      const spenta = await luce();
      await p.mouse.move(x, y, { steps: 3 });
      await sleep(300);
      vero('a cielo fermo la stella sotto il mouse si accende', (await luce()) > spenta * 1.02, `${spenta} ${await luce()}`);
      // La luce rossa è per gli occhi: la stampa esce coi suoi colori.
      await p.locator('.leva', { hasText: 'Luce rossa' }).click();
      const filtro = () => p.evaluate(() => getComputedStyle(document.documentElement).filter);
      vero('la luce rossa c’è', (await filtro()) !== 'none');
      await p.emulateMedia({ media: 'print' });
      vero('ma non sulla stampa', (await filtro()) === 'none', await filtro());
      await p.context().close();
    }
    // Spostata su uno schermo più fitto, la tela si infittisce anche a cielo fermo.
    {
      const p = await apri(1284, 690, { viewport: null }), s = await p.context().newCDPSession(p), { windowId } = await s.send('Browser.getWindowForTarget');
      await vai(p, 'pc');
      await s.send('Browser.setWindowBounds', { windowId, bounds: { left: 2600 } });
      await quando(p, 'su uno schermo più fitto la tela lo segue', () => { const c = document.querySelector('.scena'); return devicePixelRatio === 2 && c.width === 2 * c.clientWidth; });
      await p.context().close();
    }
    // Toccando un giudizio si arriva al suo titolo, anche se la scheda è più alta della finestra e il movimento è ridotto.
    for (const [w, h] of [[390, 844], [1284, 690]]) {
      const p = await apri(w, h);
      for (const [id, n] of [['pc', 3], ['pc', 4], ['router', 3]]) {
        await vai(p, id);
        await stella(p, n);
        const quanti = await p.locator('.altri button').count(), male = [];
        for (let i = 0; i < quanti; i++) {
          await p.evaluate((i) => document.querySelectorAll('.altri button')[i].click(), i);
          await sleep(150);
          const r = await p.evaluate(() => { const e = document.activeElement, q = e.getBoundingClientRect(); return e.matches('.finding-head') ? [Math.round(q.top), Math.round(q.bottom)] : [e.className]; });
          if (!(r[0] >= 0 && r[1] <= h - (w < 1000 ? 56 : 0))) male.push(`${i}: ${r}`);
        }
        vero(`${w} i ${quanti} giudizi di ${id} ${n} si vedono dal titolo`, quanti > 0 && !male.length, male.join('; '));
      }
      await p.context().close();
    }
    // Il telefono, o una finestra stretta: il menu, i suoi comandi, e dove resta chi usa la tastiera.
    {
      const p = await apri(390, 844);
      await p.click('.barra');
      await p.click('.leve summary');
      const fuori = await p.evaluate(() => [...document.querySelectorAll('.leve .tendina > div, .leve .tendina > div *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5).map((e) => `${e.className || e.tagName} ${Math.round(e.getBoundingClientRect().right)}`));
      vero('«Altro» sta nella finestra', !fuori.length, fuori.slice(0, 5).join(', '));
      await p.click('.voci [data-pag="lan"]');
      vero('scelta una pagina il fuoco è sulla pagina', await acceso(p, '#main'), await p.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));
      await p.focus('.barra');
      await p.keyboard.press('Enter');
      await sleep(400);
      await p.keyboard.press('Tab');
      vero('aperto il menu, Tab ci entra', await acceso(p, '.menu *'), await p.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));
      await p.keyboard.press('Escape');
      vero('Esc lo chiude e torna alla barra', (await acceso(p, '.barra')) && !(await p.locator('.col-menu').count()));
      await p.context().close();
    }
    // «Altro» si chiude anche uscendo con Tab.
    {
      const p = await apri(1284, 690);
      await p.focus('.leve summary');
      await p.keyboard.press('Enter');
      const aperto = () => p.evaluate(() => document.querySelector('.leve .tendina').open);
      vero('«Altro» si apre', await aperto());
      for (let i = 0; i < 12 && (await acceso(p, '.leve .tendina *')); i++) await p.keyboard.press('Tab');
      vero('e uscendo con Tab si chiude', !(await aperto()));
      await p.context().close();
    }
    // Un caricamento su MEGA che si è fermato: il motivo, anche lungo, si legge in alto; dove la finestra è troppo bassa, o con la stella aperta, lo porta la stella.
    const motivo = 'Lo spazio su MEGA è finito: libera spazio o passa a un piano più grande, poi riprendi. Su MEGA ci sono già 6.200 file su 13.234 (14,0 GB). Quando riprendi si caricano solo quelli che mancano, nella stessa cartella: SalvaDati_Studio_Rossi_segreteria_2026-12-23_1030.';
    stato.lavoro = { tipo: 'mega', inCorso: false, stato: { fase: 'finita', cartella: COPIA.cartella, dove: 'STARNET Vega', account: 'copie@esempio.it', esito: { testo: 'INTERROTTO', titolo: 'Caricamento interrotto', sotto: motivo, copia: { file: 13234, byte: 30e9 }, caricati: { file: 6200, byte: 14e9 }, giaPresenti: { file: 0, byte: 0 }, nonCaricati: { file: 7034, byte: 16e9 }, rinominati: 0, cartelle: 0, prova: 'riuscita', controllo: '', campione: '', problemi: [], altriProblemi: 0, note: [], secondi: 4000, velocita: 4e6, spazio: { usato: 20e9, totale: 20e9 }, rapporto: '' } } };
    for (const [w, h, barra] of [[1304, 841, true], [1304, 735, false], [1027, 552, true]]) {
      stato.inventario = barra;
      const p = await apri(w, h), dove = `caricamento fermo ${w}×${h}`;
      await vai(p, 'trasferimento');
      await quando(p, dove, () => document.querySelector('.frase').textContent === 'Caricamento interrotto.');
      const letto = (q) => p.evaluate(([q, t]) => { const e = document.querySelector(q); return !!e?.offsetHeight && e.innerText.includes(t); }, [q, motivo.slice(0, 60)]);
      if (h > 700) vero(`${dove}: il motivo si legge in alto`, await letto('.adesso .perche'));
      await stella(p, 2);
      await quando(p, `${dove}: la stella si apre`, () => document.querySelector('.riga.su .dentro'));
      vero(`${dove}: e il motivo è nella stella`, (await letto('.riga.su .dentro')) && !/in alto/.test(await p.locator('.riga.su').innerText()), await p.locator('.riga.su').innerText());
      await p.context().close();
    }
    Object.assign(stato, { lavoro: undefined, inventario: true });
    // «Avvia la copia» resta sopra la barra del menu e sopra quella dell'inventario.
    for (const [w, h] of [[880, 700], [1284, 690]]) {
      const p = await apri(w, h);
      await vai(p, 'trasferimento');
      await p.waitForSelector('.trasf-avvia .btn');
      const r = await p.evaluate(async () => {
        let viste = 0, coperte = 0;
        for (let y = 0; y < document.documentElement.scrollHeight - innerHeight; y += 60) {
          scrollTo(0, y);
          await new Promise((f) => requestAnimationFrame(f));
          const b = document.querySelector('.trasf-avvia .btn'), q = b.getBoundingClientRect(), s = document.querySelector('.trasf-scelta').getBoundingClientRect();
          if (s.top > innerHeight - 200 || s.bottom < 200 || q.top < 0) continue;
          viste++;
          const chi = document.elementFromPoint(q.x + q.width / 2, Math.min(q.bottom - 3, innerHeight - 1));
          coperte += !chi?.closest('.trasf-avvia');
        }
        return [viste, coperte];
      });
      vero(`${w} «Avvia la copia» non è mai coperto`, r[0] > 3 && !r[1], r.join(' '));
      await p.context().close();
    }
    // Il giro dal cliente: i PC di oggi, due postazioni con lo stesso nome, e i nomi non salvati che non si perdono per sbaglio.
    {
      Object.assign(stato, { giro: true, sospesi: [] });
      const p = await apri(1284, 690), FOGLIO = '#foglio-pc-salvati', foglio = () => p.locator(FOGLIO).innerText(), domande = [];
      const campo = (pc) => p.getByLabel(`Nome postazione di ${pc}`), nota = async (e) => p.evaluate((id) => document.getElementById(id)?.innerText ?? '', await e.getAttribute('aria-describedby'));
      const detto = async (cosa, attesi) => { for (let i = 0; i < 100 && stato.sospesi.join() !== attesi; i++) await sleep(50); vero(cosa, stato.sospesi.join() === attesi, stato.sospesi.join()); };
      p.on('dialog', (d) => (domande.push(d.type()), d.dismiss()));
      await detto('appena aperta la pagina dice che non ci sono nomi non salvati', 'false');
      await vai(p, 'inventario');
      await premi(p, 'Salvati oggi (3)', FOGLIO);
      const nomi = () => p.evaluate(() => [...document.querySelectorAll('.invt-tab td:first-child input')].map((e) => e.value).join(', '));
      vero('«Salvati oggi»: solo quelli, dal più recente', (await nomi()) === 'Ufficio, reception, Reception', await nomi());
      vero('un nome doppio dice di chi è', (await nota(campo('PC-07'))) === 'Stesso nome di PC-03', await nota(campo('PC-07')));
      await campo('PC-07').fill('Segreteria');
      vero('cambiato il nome, gli avvisi se ne vanno', !(await p.locator(`${FOGLIO} .warn`).count()), await foglio());
      await premi(p, 'Tutti (5)', FOGLIO);
      await campo('RECEPTION-01').fill('Ingresso');
      await premi(p, 'Salvati oggi (3)', FOGLIO);
      vero('una riga cambiata che non si vede: c’è scritto', /Compresa 1 riga che qui non si vede/.test(await foglio()), await foglio());
      await detto('dei nomi cambiati si dice che ci sono', 'false,true');
      await p.reload({ timeout: 3000 }).catch(() => {}); // fermata dalla domanda, la pagina non si ricarica
      vero('ricaricare chiede prima', domande.join() === 'beforeunload' && (await campo('PC-07').inputValue()) === 'Segreteria', domande.join());
      await vai(p, 'trasferimento');
      const riapri = p.getByRole('button', { name: 'Riavvia come amministratore' });
      await riapri.waitFor();
      vero('Polaris non si riapre da sé, e dice perché', (await riapri.isDisabled()) && /Prima salva o annulla i nomi cambiati nell'Inventario\./.test(await p.locator('.trasf-testa').innerText()));
      await vai(p, 'inventario');
      await premi(p, 'Salva le modifiche', FOGLIO);
      await detto('salvate, non ce ne sono più', 'false,true,false');
      vero('salvate tutte, anche quella che non si vede', stato.salvati.map((r) => r.nome).join() === 'Ingresso,Segreteria', JSON.stringify(stato.salvati));
      // Il dialogo: il nome è già di un'altra postazione, e quello che si scrive non si perde.
      await premi(p, 'Salva questo PC…');
      const nome = p.getByRole('dialog').getByLabel('Nome', { exact: true });
      await quando(p, 'il dialogo avvisa', () => /C'è già «Reception» \(stanza Ingresso, computer PC-03, e un altro PC\)/.test(document.querySelector('.invt-nomi .invt-stato')?.textContent));
      vero('l’avviso è del campo, e l’OK resta', /^C'è già/.test(await nota(nome)) && (await p.getByRole('button', { name: 'OK, salva' }).isEnabled()));
      await nome.fill('Reception 5');
      vero('cambiato il nome, l’avviso se ne va', !(await p.locator('.invt-nomi .invt-stato').count()));
      await detto('un campo scritto nel dialogo conta', 'false,true,false,true');
      await p.getByRole('dialog').getByRole('button', { name: 'Annulla' }).click();
      await detto('chiuso il dialogo non più', 'false,true,false,true,false');
      stato.doppione = true; // adesso il controllo dice che c'è già un PC con lo stesso nome
      await premi(p, 'Salva questo PC…');
      await quando(p, 'finché non si sa se è lo stesso, avvisa', () => /C'è già «Reception 1»/.test(document.querySelector('.invt-nomi .invt-stato')?.textContent));
      await p.getByLabel('Sì, sostituiscilo').check();
      vero('sostituito, non è un doppione di se stesso', !(await p.locator('.invt-nomi .invt-stato').count()));
      await p.reload();
      vero('senza nomi da perdere non chiede niente', domande.length === 1, domande.join());
      await p.context().close();
    }
    // Nel browser: un'altra scheda, appena aperta, dice di no ma i nomi sono ancora qui; chiusa questa non ci sono più.
    {
      Object.assign(stato, { doppione: false, sospesi: [] });
      const p = await apri(1284, 690), detto = async (cosa, attesi) => { for (let i = 0; i < 100 && stato.sospesi.join() !== attesi; i++) await sleep(50); vero(cosa, stato.sospesi.join() === attesi, stato.sospesi.join()); };
      await vai(p, 'inventario');
      await p.getByLabel('Nome postazione di PC-07').fill('Segreteria');
      await detto('un nome da salvare', 'false,true');
      const altra = await p.context().newPage();
      await altra.goto(URLO);
      await detto('un’altra scheda dice di no, e questa lo ridice', 'false,true,false,true');
      await altra.close();
      p.on('dialog', (d) => d.accept());
      await p.close({ runBeforeUnload: true });
      await detto('chiusa la scheda, non ce ne sono più', 'false,true,false,true,false');
    }
    // Scrivendo un nome gli avvisi sui doppi vanno e vengono: il campo resta dov'è, o il clic dopo finisce sul nome di un altro PC.
    for (const [w, h] of [[1280, 800], [1024, 700], [390, 844]]) {
      const p = await apri(w, h), fermo = async (dove, campo) => {
        await campo.click();
        await p.keyboard.press('End');
        const guarda = () => campo.evaluate((e) => [Math.round(e.getBoundingClientRect().top), document.getElementById(e.getAttribute('aria-describedby')) ? 'avviso' : 'libero']), prima = await guarda(), poi = [];
        for (const t of [' ', '2', 'Backspace', 'Backspace']) await p.keyboard.press(t), await sleep(150), poi.push(await guarda());
        vero(`${w}×${h} ${dove}: l'avviso va e viene, il campo resta dov'è`, prima[1] === 'avviso' && poi.map((x) => x[1]).join() === 'avviso,libero,avviso,avviso' && poi.every((x) => Math.abs(x[0] - prima[0]) < 2), `${prima} → ${poi.join(' ')}`);
      };
      await vai(p, 'inventario');
      await p.evaluate(() => document.getElementById('foglio-pc-salvati').scrollIntoView());
      await fermo('tabella', p.getByLabel('Nome postazione di PC-07'));
      await premi(p, 'Salva questo PC…');
      await quando(p, `${w}×${h} il dialogo avvisa`, () => document.querySelector('.invt-nomi .invt-stato'));
      await fermo('dialogo', p.getByRole('dialog').getByLabel('Nome', { exact: true }));
      await p.context().close();
    }
  }
  // Il Wi-Fi in diretta: le stelle seguono le letture, e la lettura c'è solo finché si guarda la pagina.
  if (parte === 'virus') {
    const cartella = resto[0], foto = async (p, nome) => cartella && (fs.mkdirSync(cartella, { recursive: true }), await sleep(700), await p.screenshot({ path: path.join(cartella, `${nome}.png`) }));
    const scheda = '#foglio-controllo-virus', testo = (p, q) => p.locator(q).innerText();
    for (const [w, h] of [[1280, 800], [390, 844]]) {
      Object.assign(stato, { agente: true, scan: demo.casa, controllo: null, dura: 2500, prep: undefined, chiamate: [] });
      const p = await apri(w, h, { deviceScaleFactor: 2 });
      await vai(p, 'router');
      await p.evaluate(() => document.querySelectorAll('.capo')[2].click());
      const inCima = () => p.evaluate((q) => document.querySelector(q).scrollIntoView({ block: 'start' }), scheda);
      await quando(p, `${w} le unità compaiono da sole, prima la penna`, (q) => [...document.querySelectorAll(`${q} .chip-actions button`)].map((b) => b.textContent.trim()).join('|') === 'KINGSTON (E:)|Disco esterno (F:)|Disco di Windows (C:)|Scegli una cartella…', scheda);
      vero(`${w} prima di partire dice che non tocca i file`, /non cancella e non sposta niente/.test(await testo(p, scheda)));
      await inCima();
      await foto(p, `${w}-scelta`);
      await premi(p, 'KINGSTON', scheda);
      await quando(p, `${w} prima si aggiorna Defender`, (q) => /Aggiorno Microsoft Defender da 0:0\d, poi controllo E:\\/.test(document.querySelector(q).innerText), scheda);
      await foto(p, `${w}-aggiorna`);
      await quando(p, `${w} parte, e intanto si può solo interrompere`, (q) => /Controllo E:\\ da 0:0\d/.test(document.querySelector(q).innerText) && [...document.querySelectorAll(`${q} .chip-actions button`)].every((b) => b.disabled), scheda);
      await foto(p, `${w}-in-corso`);
      await quando(p, `${w} dice che cosa ha trovato, che cosa vuol dire e dove`, (q) => /Trovata 1 minaccia in E:\\/.test(document.querySelector(q).innerText) && /HackTool:Win32\/AutoKMS[^]*aggirare una licenza[^]*attivatore\.zip/.test(document.querySelector(q).innerText), scheda);
      vero(`${w} lo chiede all'agente con il percorso`, stato.controllo.path === 'E:\\' && stato.controllo.action === 'custom');
      vero(`${w} non sborda`, await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
      await inCima();
      await foto(p, `${w}-trovata`);
      vero(`${w} niente percorsi in localStorage`, !/attivatore|SalvaDati/.test(await p.evaluate(() => JSON.stringify(localStorage))));
      // Ricaricata la pagina, l'esito si ritrova; cambiata pagina, il controllo continua e si ritrova.
      await p.reload();
      await p.waitForSelector('.app:not([inert]) .riga');
      await vai(p, 'router');
      await p.evaluate(() => document.querySelectorAll('.capo')[2].click());
      await quando(p, `${w} ricaricata la pagina, l'esito c'è ancora`, (q) => /Trovata 1 minaccia/.test(document.querySelector(q)?.innerText), scheda);
      stato.dura = 6000;
      await premi(p, 'Scegli una cartella', scheda);
      await quando(p, `${w} la cartella scelta si controlla`, (q) => /Controllo C:\\Users\\mario\\Downloads da/.test(document.querySelector(q).innerText), scheda);
      await vai(p, 'wifi');
      await vai(p, 'router');
      await p.evaluate(() => document.querySelectorAll('.capo')[2].click());
      await quando(p, `${w} cambiata pagina, continua, e i pulsanti ci sono ancora`, (q) => /Controllo C:\\Users/.test(document.querySelector(q)?.innerText) && document.querySelectorAll(`${q} .chip-actions button`).length === 4, scheda);
      await premi(p, 'Interrompi', scheda);
      await quando(p, `${w} si interrompe`, (q) => /Controllo di C:\\Users\\mario\\Downloads interrotto/.test(document.querySelector(q).innerText) && !document.querySelector(`${q} .chip-actions button`).disabled, scheda);
      // Con che cosa ha guardato: tutto a posto, oppure perché riconosce meno, già mentre guarda.
      stato.dura = 2500;
      const stella = () => p.evaluate((q) => document.querySelector(`${q} .hw-block h3 svg`).getAttribute('class'), scheda);
      await premi(p, 'Disco esterno', scheda);
      await quando(p, `${w} niente trovato, con tutto quello che Defender ha`, (q) => /Nessuna minaccia trovata in F:\\[^]*Firme aggiornate, protezione cloud accesa\./.test(document.querySelector(q).innerText), scheda);
      vero(`${w} con la stella buona`, /c-ok/.test(await stella()));
      vero(`${w} e la scheda Antivirus ha le firme nuove`, /1\.500\.1\.0[^]*oggi/.test(await testo(p, '#foglio-antivirus')));
      await inCima();
      await foto(p, `${w}-pulita`);
      Object.assign(stato, { dura: 4000, prep: { updated: false, updateError: "l'aggiornamento non è finito in tempo", signatureAgeDays: 12, cloud: false, network: 'offline' } });
      await premi(p, 'Disco esterno', scheda);
      const avvisi = /Manca Internet: [^]*sono di 12 giorni fa[^]*La protezione cloud di Defender è spenta[^]*Protezione fornita dal cloud\./.source;
      await quando(p, `${w} senza Internet e senza cloud lo dice mentre guarda`, ([q, a]) => new RegExp(a).test(document.querySelector(q).innerText) && [...document.querySelectorAll(`${q} button`)].some((b) => b.textContent === 'Interrompi'), [scheda, avvisi]);
      vero(`${w} gli avvisi non sbordano`, await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
      await foto(p, `${w}-avviso-mentre-guarda`);
      await quando(p, `${w} e lo ripete nell'esito`, ([q, a]) => /Nessuna minaccia trovata in F:\\/.test(document.querySelector(q).innerText) && new RegExp(a).test(document.querySelector(q).innerText), [scheda, avvisi]);
      vero(`${w} dove la stella non è quella buona`, /c-warn/.test(await stella()));
      vero(`${w} nemmeno nell'avviso in basso`, /ne riconosceva meno/.test(await testo(p, '.toast.warn')));
      await inCima();
      await foto(p, `${w}-avviso`);
      // La copia, prima del ritorno.
      Object.assign(stato, { dura: 2500, prep: undefined });
      await vai(p, 'trasferimento');
      await p.evaluate(() => [...document.querySelectorAll('.capo')].find((b) => /Ritorno/.test(b.textContent)).click());
      await p.locator('label', { hasText: 'PORTATILE-DEMO' }).click();
      for (let i = 0; i < 2; i++) await p.locator('.trasf-fondo button', { hasText: 'Avanti' }).click(), await sleep(300);
      await p.locator('label', { hasText: 'Rimetti in Dati dal PC vecchio' }).click();
      const avvia = () => p.locator('button', { hasText: 'Avvia il ritorno' }).isDisabled();
      await quando(p, `${w} il ritorno può partire`, () => ![...document.querySelectorAll('button')].find((b) => /Avvia il ritorno/.test(b.textContent))?.disabled);
      await p.locator('button', { hasText: 'Controlla la copia' }).click();
      await quando(p, `${w} la copia si controlla`, () => /Controllo la copia da/.test(document.querySelector('#fogli, main, body').innerText));
      vero(`${w} e intanto il ritorno aspetta`, await avvia());
      await quando(p, `${w} il file infetto resta nella copia`, () => /Trovata 1 minaccia nella copia/.test(document.body.innerText) && /minaccia trovata da Microsoft Defender: 1 file/.test(document.body.innerText));
      vero(`${w} finito il controllo il ritorno può partire`, !(await avvia()));
      await p.evaluate(() => [...document.querySelectorAll('h3')].find((e) => e.textContent === 'Controllo virus').scrollIntoView({ block: 'center' }));
      await foto(p, `${w}-copia`);
      vero(`${w} la copia non sborda`, await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
      // Nella dimostrazione Clinica c'è un altro antivirus.
      Object.assign(stato, { agente: false, controllo: null });
      const c = await apri(w, h, { deviceScaleFactor: 2, preferenze: { 'polaris.demo': 'clinic' } });
      await vai(c, 'router');
      await c.evaluate(() => document.querySelectorAll('.capo')[2].click());
      await premi(c, 'Disco esterno', scheda);
      await quando(c, `${w} nella Clinica avvisa che c'è un altro antivirus`, (q) => /Nessuna minaccia trovata in F:\\[^]*C'è un altro antivirus/.test(document.querySelector(q).innerText), scheda);
      await c.close();
      await p.context().close();
    }
  }
  if (parte === 'diretta') {
    const chieste = (che) => stato.chiamate.filter((x) => x.includes('api/wifi/diretta') && x.startsWith(che)).length, dati = (p) => p.locator('.dati').textContent(), detto = (p, i) => p.locator(`${riga}${i}) .detto`).textContent();
    for (const [w, h] of [[1320, 880], [390, 844]]) {
      Object.assign(stato, { agente: true, scan: demo.casa, storia: STORIA.length, diretta: undefined, lettura: null, no: undefined, chiamate: [] });
      const p = await apri(w, h, { mosso: true });
      vero(`${w} sulle altre pagine non si legge`, !chieste(''));
      await vai(p, 'wifi');
      // La mappa delle stanze il browser la ricorda da sempre: è un'altra cosa.
      const analisi = await detto(p, 1), memoria = () => p.evaluate(() => JSON.stringify([Object.entries(localStorage).filter(([k]) => !k.startsWith('polaris.wifimap')).sort(), { ...sessionStorage }, document.cookie])), scritto = await memoria();
      stato.diretta = 12;
      await quando(p, `${w} le stelle diventano vive`, () => /, in diretta$/.test(document.querySelector('.dati').textContent) && document.querySelector('.riga:nth-child(3)').dataset.tono === 'problema');
      vero(`${w} e dicono il secondo`, (await detto(p, 1)) !== analisi && /dBm/.test(await detto(p, 1)), await detto(p, 1));
      // La riga cambia sul posto, senza riscriversi a ogni secondo; chi ascolta non risente la frase.
      const r = await p.evaluate(async () => {
        const b = document.querySelector('.riga:nth-child(1) .detto'), s = document.querySelector('.prima [role="status"]'), detti = new Set(), numeri = new Set(), t0 = Date.now();
        while (Date.now() - t0 < 9000) numeri.add(document.querySelector('.riga:nth-child(1) .detto').textContent), detti.add(s.textContent), await new Promise((f) => setTimeout(f, 100));
        return [numeri.size, detti.size, b.isConnected];
      });
      vero(`${w} il numero si muove, la riga è la stessa, la frase non si ripete`, r[0] > 1 && r[1] === 1 && r[2], r.join(' '));
      // Dentro la stella: i valori, la scala con la scia.
      await p.click(`${riga}1) .capo`);
      await quando(p, `${w} dentro ci sono i valori con la scia`, () => document.querySelectorAll('.riga.su .valore').length > 2 && document.querySelectorAll('.riga.su .scia circle').length > 12);
      const scia = await p.locator('.riga.su .scia circle').count();
      await sleep(3000);
      vero(`${w} la scia si allunga`, (await p.locator('.riga.su .scia circle').count()) > scia);
      await p.keyboard.press('Escape');
      // La striscia: si torna a un secondo, che resta fermo mentre arrivano gli altri.
      await p.locator('.tempo canvas').focus();
      for (let i = 0; i < 10; i++) await p.keyboard.press('ArrowLeft');
      const allora = await dati(p), numero = await detto(p, 1);
      vero(`${w} si torna a un secondo`, /letture delle \d/.test(allora), allora);
      await sleep(3000);
      vero(`${w} che resta quello`, (await dati(p)) === allora && (await detto(p, 1)) === numero, await dati(p));
      await p.keyboard.press('End');
      await quando(p, `${w} e poi ad adesso`, () => /, in diretta$/.test(document.querySelector('.dati').textContent));
      // La ricerca delle reti.
      await p.getByRole('button', { name: 'Cerca le reti' }).focus();
      await p.keyboard.press('Enter');
      const sulComando = () => p.evaluate(() => [document.activeElement.textContent, document.activeElement.getAttribute('aria-disabled')].join(' '));
      await quando(p, `${w} mentre cerca il comando aspetta`, () => [...document.querySelectorAll('.comandi button')].some((b) => b.textContent === 'Cerco le reti…' && b.getAttribute('aria-disabled') === 'true'));
      vero(`${w} chi l'ha premuto dalla tastiera resta lì`, (await sulComando()) === 'Cerco le reti… true', await sulComando());
      await p.keyboard.press('Enter'); // e premerlo di nuovo non chiede un'altra ricerca
      await quando(p, `${w} e poi torna`, () => [...document.querySelectorAll('.comandi button')].some((b) => b.textContent === 'Cerca le reti' && !b.getAttribute('aria-disabled')));
      vero(`${w} sempre lì`, (await sulComando()) === 'Cerca le reti ', await sulComando());
      vero(`${w} una ricerca chiesta`, chieste('POST api/wifi/diretta/cerca') === 1);
      // Spenta: le stelle dell'analisi, e niente richieste.
      await premi(p, 'In diretta');
      await quando(p, `${w} spenta, tornano le stelle dell'analisi`, (t) => document.querySelector('.riga:nth-child(1) .detto').textContent === t && !/diretta/.test(document.querySelector('.dati').textContent), analisi);
      await sleep(1500);
      const ferme = chieste('');
      await sleep(2500);
      vero(`${w} e l'agente si ferma`, chieste('DELETE') === 1 && chieste('') === ferme, stato.chiamate.slice(-3).join(', '));
      await premi(p, 'In diretta');
      await quando(p, `${w} riaccesa`, () => /, in diretta$/.test(document.querySelector('.dati').textContent));
      // Fermata da un altro lavoro: lo dice, e riparte da sola.
      stato.no = 'è partito un test del PC';
      await quando(p, `${w} fermata, dice perché`, (t) => /Niente diretta: è partito un test del PC\.$/.test(document.querySelector('.dati').textContent) && document.querySelector('.riga:nth-child(1) .detto').textContent === t, analisi);
      // Con una stella aperta il motivo resta in vista, in alto.
      const inAlto = (che) => quando(p, `${w} in alto: ${che}`, (che) => document.querySelector('.dati').getClientRects().length > 0 && document.querySelector('.dati').textContent.endsWith(`Niente diretta: ${che}.`), che);
      await p.click(`${riga}1) .capo`);
      await inAlto('è partito un test del PC');
      // La posizione spenta dopo l'analisi: in alto poche parole, così le quattro risposte restano in vista. Come accenderla sta nella stella, e il comando c'è.
      stato.no = POSIZIONE;
      await inAlto('manca il permesso di posizione');
      const comandi = () => p.evaluate(() => [...document.querySelectorAll('.comandi button')].map((b) => b.textContent).join(' | '));
      vero(`${w} e offre il comando`, /Accendi la posizione…/.test(await comandi()) && !/Misura qui/.test(await comandi()), await comandi());
      await quando(p, `${w} come accenderla è nella stella`, () => /^Windows richiede il permesso di posizione .*[^.]\.$/m.test(document.querySelector('.riga.su .dentro')?.innerText));
      await p.keyboard.press('Escape');
      await inAlto('manca il permesso di posizione');
      stato.no = undefined;
      await quando(p, `${w} e riparte da sola`, () => /, in diretta$/.test(document.querySelector('.dati').textContent));
      vero(`${w} con i comandi di prima`, /Misura qui/.test(await comandi()) && !/posizione/.test(await comandi()), await comandi());
      // Cambiando pagina si ferma; niente resta scritto.
      await vai(p, 'pc');
      await sleep(1500);
      const uscita = chieste('');
      await sleep(2500);
      vero(`${w} fuori dalla pagina non si legge`, !stato.lettura && chieste('') === uscita);
      vero(`${w} nella memoria del browser non è rimasto niente`, (await memoria()) === scritto);
      // Un'analisi nuova la ferma, poi la pagina la riaccende.
      await vai(p, 'wifi');
      await quando(p, `${w} rientrando riparte`, () => /, in diretta$/.test(document.querySelector('.dati').textContent));
      stato.dopo = demo.casa;
      await premi(p, 'Rifai l’analisi');
      await quando(p, `${w} durante l'analisi niente diretta`, () => document.querySelectorAll('.riga[data-tono="attesa"]').length > 1 && !/diretta/.test(document.querySelector('.dati')?.textContent ?? ''));
      await quando(p, `${w} finita l'analisi riparte`, () => /, in diretta$/.test(document.querySelector('.dati').textContent));
      await p.context().close();
    }
    // Con la posizione spenta, dopo l'analisi o già allora, le quattro risposte si leggono ancora tutte senza scorrere.
    const negata = { ...demo.casa, wifi: { source: 'wlanapi', networks: [], error: POSIZIONE } };
    const muta = { ...demo.casa, wifi: undefined, errors: [{ probe: 'Reti Wi-Fi e segnale', message: "Windows non ha risposto entro 20 secondi: se è comparsa una richiesta di Windows sulla posizione, rispondi e ripeti l'analisi" }] };
    for (const [allora, scan] of [['dopo', demo.casa], ['già', negata], ['senza risposta', muta]]) for (const [l, a] of [[1320, 880], [1240, 720], [1284, 690], [1000, 640], [1188, 593], [1027, 552]]) {
      Object.assign(stato, { scan, no: POSIZIONE, chiamate: [], lettura: null });
      const p = await apri(l, a), w = `posizione spenta ${allora} ${l}×${a}`;
      await vai(p, 'wifi');
      await quando(p, w, () => /Niente diretta/.test(document.querySelector('.dati').textContent));
      const r = await p.evaluate(() => document.querySelector('.righe').scrollHeight - document.querySelector('.righe').clientHeight);
      vero(`${w}: le quattro risposte in vista`, r <= 1, `${r} px da scorrere`);
      await p.context().close();
    }
    // Le istruzioni si leggono una volta sola: sotto la frase, o dentro la stella dove la finestra è bassa e la frase non c'è.
    Object.assign(stato, { scan: negata, no: POSIZIONE, chiamate: [], lettura: null });
    for (const [l, a, senza] of [[1320, 880], [1190, 593], [1320, 880, true]]) {
      const p = await apri(l, a, { senza }), w = `posizione spenta ${l}×${a}${senza ? ' senza WebGL' : ''}`, volte = () => p.evaluate(() => document.querySelector('.prima').innerText.split('apri le impostazioni della posizione').length - 1);
      await vai(p, 'wifi');
      await quando(p, `${w}: in alto due parole`, () => /Niente diretta: manca il permesso di posizione\.$/.test(document.querySelector('.dati').textContent));
      vero(`${w}: istruzioni nella pagina`, (await volte()) === (a > 840 ? 1 : 0), String(await volte()));
      await p.click('.riga:nth-child(1) .capo');
      await quando(p, `${w}: con la stella aperta restano`, () => document.querySelector('.riga.su'));
      vero(`${w}: una volta sola`, (await volte()) === 1, String(await volte()));
      // Accesa, la diretta parte; ma a quest'analisi manca la rete, e una misura non saprebbe dove andare: lo si dice prima di farla.
      Object.assign(stato, { no: undefined, diretta: 12, lettura: direttaFinta(demo.casa, 12) });
      const misure = [];
      p.on('request', (q) => q.url().includes('/api/wifi/survey') && q.method() === 'POST' && misure.push(q.url()));
      await quando(p, `${w}: accesa, la diretta parte`, () => document.querySelector('.riga.su .valore'));
      vero(`${w}: «Misura qui» non c'è`, !(await p.locator('.comandi').getByRole('button', { name: 'Misura qui' }).count()));
      await p.fill('#foglio-stanze input.field', 'Soggiorno');
      await p.click('#foglio-stanze button[type=submit]');
      await quando(p, `${w}: la scheda dice che cosa serve`, () => /collega il PC al Wi-Fi, con la posizione accesa, rifai l’analisi/.test(document.querySelector('#foglio-stanze [role="alert"]')?.textContent));
      vero(`${w}: e non misura`, !misure.length);
      // Si ferma per un altro motivo: con la stella aperta si legge quello, e la posizione non si chiede più.
      stato.no = 'è partito un test del PC';
      await quando(p, `${w}: fermata da un test, lo dice in alto`, () => document.querySelector('.riga.su') && document.querySelector('.dati').offsetHeight && /Niente diretta: è partito un test del PC\.$/.test(document.querySelector('.dati').textContent));
      vero(`${w}: e non chiede la posizione`, !(await p.locator('.comandi').innerText()).includes('posizione'), await p.locator('.comandi').innerText());
      Object.assign(stato, { no: POSIZIONE, lettura: null });
      await p.context().close();
    }
    Object.assign(stato, { no: undefined, diretta: undefined });
    // Un PC senza scheda Wi-Fi non ha niente da leggere; un rapporto aperto da file nemmeno.
    Object.assign(stato, { scan: { ...demo.casa, adapters: demo.casa.adapters.filter((a) => a.kind !== 'wifi'), wifi: { source: 'wlanapi', networks: [], error: 'nessuna scheda Wi-Fi presente' } }, chiamate: [], lettura: null });
    let p = await apri(1320, 880);
    await vai(p, 'wifi');
    await sleep(2500);
    vero('senza scheda Wi-Fi non si legge', !chieste('') && !(await p.getByRole('button', { name: 'In diretta' }).count()));
    await p.context().close();
    // Le reti dimostrative, senza agente: letture simulate, e la pagina lo dice.
    Object.assign(stato, { agente: false, scan: null });
    p = await apri(1320, 880, { mosso: true });
    await vai(p, 'wifi');
    await quando(p, 'senza agente la dimostrazione si muove', () => /^Sono letture simulate/.test(document.querySelector('.adesso .perche')?.textContent) && document.querySelector('.tempo'));
    await premi(p, 'Clinica');
    await quando(p, 'cambiata rete si ricomincia', () => /attaccato all’access point lontano/.test(document.querySelector('.frase').textContent));
    await p.context().close();
  }
  if (parte === 'gesti') {
    for (const [w, h] of [[390, 760], [1320, 880]]) {
      Object.assign(stato, { agente: true, scan: demo.casa, inventario: false, fermo: undefined, errore: undefined, dopo: demo.casa });
      const p = await apri(w, h, { mosso: true, acceptDownloads: true }), menu = async (id) => { if (w < 1000) await p.click('.barra'); await p.click(`.voci [data-pag="${id}"]`); };
      const dove = (che) => p.evaluate((che) => { const C = document.querySelector('.scena').cielo, r = document.querySelector('.scena').getBoundingClientRect(), n = che[0] === 'n' && C.nomiQui[+che[1]], q = che === 'fuori' ? [innerWidth >= 1000 ? C.testo + 60 : 20, r.height * 0.62] : n ? [(n.x + n.x1) / 2, n.y - 3] : C.F.dove(...(che === 'polo' ? C.polo : C.punti[+che[1]])); return [r.left + q[0], r.top + q[1]]; }, che);
      const tocca = async (che) => { await quieto(p); await sleep(400); await p.mouse.click(...(await dove(che))); await sleep(200); await quieto(p); await sleep(600); return ora(p); };
      // La scena.
      let s = await tocca('s3');
      vero(`${w} la punta sinistra porta a Computer`, s.pag === 'pc', JSON.stringify(s));
      for (const i of [0, 1, 2, 3]) {
        s = await tocca(`s${i}`);
        vero(`${w} la stella ${i} si apre`, s.aperta === i, JSON.stringify(s));
        s = await tocca(`s${(i + 1) % 4}`);
        vero(`${w} dalla ${i} si passa alla vicina`, s.aperta === (i + 1) % 4, JSON.stringify(s));
        await p.keyboard.press('Escape');
        await sleep(900);
        s = await ora(p);
        vero(`${w} Esc la chiude`, s.aperta === -1 && s.pag === 'pc', JSON.stringify(s));
      }
      s = await tocca('n2');
      vero(`${w} anche il nome la apre`, s.aperta === 2, JSON.stringify(s));
      s = await tocca('fuori');
      vero(`${w} un tocco fuori la chiude`, s.aperta === -1, JSON.stringify(s));
      s = await tocca('polo');
      vero(`${w} la stella polare riporta a casa`, s.pag === 'overview', JSON.stringify(s));
      // Il menu e i tasti.
      await menu('internet');
      s = await ora(p);
      vero(`${w} dal menu`, s.pag === 'internet' && !(await p.evaluate(() => document.querySelector('.app').classList.contains('col-menu'))), JSON.stringify(s));
      for (const [tasto, id] of [['2', 'pc'], ['9', 'monitor'], ['0', 'guide'], ['1', 'overview'], ['6', 'router']]) { await p.keyboard.press(tasto); await sleep(120); s = await ora(p); vero(`${w} tasto ${tasto}`, s.pag === id, JSON.stringify(s)); }
      await p.keyboard.press('/');
      await quando(p, `${w} / porta alla ricerca della guida`, () => document.activeElement?.matches('[data-search]') && document.querySelector('.prima').dataset.pag === 'guide');
      await p.keyboard.type('mtu');
      await quando(p, `${w} e si può scrivere`, () => /mtu/i.test(document.querySelector('#guide-results')?.innerText) && document.querySelector('[data-search]').value === 'mtu');
      await p.evaluate(() => document.activeElement.blur());
      // Il monitor: parte da solo, si ascolta, si ferma, si salva, si azzera.
      await p.keyboard.press('9');
      await quando(p, `${w} il monitor parte da solo e le quattro linee rispondono`, () => document.querySelectorAll('.riga[data-tono="ok"]').length === 4);
      vero(`${w} il battito del monitor sta fuori dalla pagina, dove non rallenta`, p.workers().length === 1);
      const ascolta = () => p.evaluate(() => [...document.querySelectorAll('.comandi .tasto')].find((e) => e.textContent === 'Ascolta le risposte').getAttribute('aria-pressed'));
      await premi(p, 'Ascolta le risposte');
      vero(`${w} «Ascolta le risposte» si accende`, (await ascolta()) === 'true');
      await sleep(1500);
      await premi(p, 'Ascolta le risposte');
      vero(`${w} e si spegne`, (await ascolta()) === 'false');
      await premi(p, 'Pausa');
      await quando(p, `${w} in pausa lo dice`, () => document.querySelector('.frase').textContent === 'Il monitor è in pausa.');
      vero(`${w} e il battito si ferma`, p.workers().length === 0);
      const [csv] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), premi(p, 'Salva CSV')]), righeCsv = fs.readFileSync(await csv.path(), 'utf8').trim().split(/\r?\n/);
      await quando(p, `${w} l’avviso non si prende i clic dei comandi`, () => { const r = document.querySelector('.toast')?.getBoundingClientRect(); return r && !document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.toast'); });
      vero(`${w} il CSV ha l'ora e le quattro risposte`, /^\uFEFF?ora;router_ms;operatore_ms;dns_ms;sito_ms$/.test(righeCsv[0]) && /^[\d: -]+(;\d+(,\d+)?){4}$/.test(righeCsv[1]), righeCsv.slice(0, 2).join(' | '));
      await premi(p, 'Azzera');
      await quando(p, `${w} azzerato, le stelle si spengono`, () => document.querySelector('.frase').textContent === 'Il monitor è fermo.' && document.querySelectorAll('.riga[data-tono="niente"]').length === 4);
      await premi(p, 'Avvia');
      await quando(p, `${w} e riparte`, () => document.querySelectorAll('.riga[data-tono="ok"]').length === 4);
      vero(`${w} il cielo si muove`, await passano(p));
      await p.evaluate(() => window.occhio([{ isIntersecting: false }, { isIntersecting: true }]));
      vero(`${w} scesi e risaliti in fretta, il cielo si muove ancora`, await passano(p));
      await laGuida(p, w, menu);
      // Dalle parole al piano, alle schede e agli altri giudizi.
      await p.keyboard.press('2');
      await premi(p, 'Apri il piano d’azione');
      await quando(p, `${w} il piano si apre sull'azione`, () => document.querySelector('.prima').dataset.pag === 'plan' && /azione/.test(document.activeElement?.className) && document.activeElement.querySelector('[aria-expanded="true"]') && document.activeElement.querySelector('.passi') && scrollY > 100);
      // Il piano: le prime quattro azioni sono le quattro stelle.
      await p.keyboard.press('3');
      await premi(p, 'Apri il piano d’azione');
      await quando(p, `${w} un'azione delle prime quattro si apre nella sua stella`, () => document.querySelector('.prima').dataset.pag === 'plan' && document.querySelector('.riga:nth-child(1)').classList.contains('su') && document.querySelector('.riga:nth-child(1) .passi li'));
      await p.locator('.dentro .check').first().click();
      await p.locator('.azione .finding-head').first().click();
      await quando(p, `${w} la spunta di un passo è la stessa nella stella e nell'elenco`, () => [...document.querySelectorAll('.dentro .check, .azione .check')].filter((e) => e.getAttribute('aria-checked') === 'true').length === 2);
      await p.locator('.dentro .altri button').first().click();
      await quando(p, `${w} un giudizio del piano porta alla sua stella`, () => document.querySelector('.prima').dataset.pag !== 'plan' && document.querySelector('.riga.su'));
      await p.keyboard.press('8');
      const cose = () => p.evaluate(() => parseInt(document.querySelector('.frase').textContent)), tante = await cose();
      await p.locator('.riga > .fatto').first().click();
      await quando(p, `${w} segnata, la stella guarisce e lo dice`, () => document.querySelector('.riga:nth-child(1)').dataset.tono === 'ok' && /Segnato da te/.test(document.querySelector('.riga:nth-child(1)').textContent) && document.querySelector('.azione.done'));
      vero(`${w} e le cose da fare calano di una`, (await cose()) === tante - 1);
      for (const i of [2, 3, 4]) await p.click(`${riga}${i}) > .fatto`);
      await quando(p, `${w} finite le quattro arrivano le altre`, () => /^5\. /.test(document.querySelector('.riga:nth-child(1) .nome').textContent) && document.querySelector('.riga:nth-child(4) .nome').textContent.startsWith('8. '));
      await p.locator('.azione > .fatto').nth(1).click();
      await p.evaluate(() => scrollTo(0, 0)); // il raggio riscrive le stelle quando si vedono
      await quando(p, `${w} tolta una spunta si torna alle prime`, () => /^1\. /.test(document.querySelector('.riga:nth-child(1) .nome').textContent) && document.querySelector('.riga:nth-child(2)').dataset.tono === 'problema');
      await p.keyboard.press('2');
      await p.click(`${riga}3) .capo`);
      await quando(p, `${w} la riga apre la stella`, () => document.querySelector('.riga:nth-child(3)').classList.contains('su'));
      await p.locator('.altri button').first().click();
      await quando(p, `${w} un altro giudizio si apre fra le schede`, () => [...document.querySelectorAll('.finding button[aria-expanded="true"]')].some((b) => b === document.activeElement && b.getBoundingClientRect().top < innerHeight));
      await p.keyboard.press('Escape');
      await p.keyboard.press('2');
      await premi(p, 'Tabelle');
      await quando(p, `${w} «Tabelle» scende alle schede`, () => scrollY > 200 && document.activeElement?.id === 'fogli');
      await p.locator('.indice button', { hasText: /^Processi$/ }).click();
      await quando(p, `${w} l'indice apre la stella e arriva alla scheda`, () => document.activeElement?.id === 'foglio-processi' && document.querySelector('.riga:nth-child(2)').classList.contains('su') && document.activeElement.getBoundingClientRect().top < innerHeight / 2);
      await p.keyboard.press('2');
      await premi(p, 'Prova la velocità');
      await quando(p, `${w} «Prova la velocità» arriva al test del disco`, () => document.activeElement?.id === 'foglio-velocita-disco');
      // Salvare, stampare, riaprire.
      await p.keyboard.press('1');
      const scarica = async (nome) => { await premi(p, 'Salva il rapporto'); const [d] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), premi(p, nome)]); return d; };
      const testo = await scarica('Rapporto di testo'), dati = await scarica('Dati, da riaprire');
      vero(`${w} rapporto di testo`, /^polaris-.*\.txt$/.test(testo.suggestedFilename()) && fs.readFileSync(await testo.path(), 'utf8').length > 2000);
      const file = await dati.path();
      vero(`${w} dati JSON`, JSON.parse(fs.readFileSync(file, 'utf8')).agent.host === demo.casa.agent.host);
      await premi(p, 'Salva il rapporto');
      await premi(p, 'Documento da stampare');
      await quando(p, `${w} il documento si apre`, () => !!document.querySelector('.pdoc-modal'));
      await p.keyboard.press('Escape');
      await quando(p, `${w} e si chiude`, () => !document.querySelector('.pdoc-modal'));
      // Il rapporto di un telefono: al posto di «Computer» c'è «Telefono», anche se si era già lì.
      await p.keyboard.press('2');
      await p.setInputFiles('input[type=file]', { name: 't.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(telefoni.casa)) });
      await quando(p, `${w} il rapporto di un telefono ha la pagina Telefono`, () => document.querySelector('.voci [data-pag="telefono"]') && !document.querySelector('.voci [data-pag="pc"]') && /Rapporto aperto da file: Prova P1/.test(document.querySelector('.dati').textContent));
      await p.keyboard.press('2');
      await quando(p, `${w} la sua pagina si apre`, () => document.querySelector('.prima').dataset.pag === 'telefono' && !document.querySelector('.scena').cielo.inViaggio);
      await p.click(`${riga}2) .capo`);
      await quando(p, `${w} la batteria del telefono, senza i pulsanti di Android`, () => /mAh/.test(document.querySelector('#foglio-batteria .kv')?.textContent) && !document.querySelector('#foglio-batteria button'));
      await p.setInputFiles('input[type=file]', { name: 'x.json', mimeType: 'application/json', buffer: fs.readFileSync(file) });
      await quando(p, `${w} tornando al PC torna anche «Computer»`, () => document.querySelector('.voci [data-pag="pc"]') && !document.querySelector('.voci [data-pag="telefono"]') && document.querySelector('.prima').dataset.pag !== 'telefono');
      await quando(p, `${w} un rapporto aperto da file lo dice`, () => /Rapporto aperto da file: PORTATILE-DEMO/.test(document.querySelector('.dati').textContent));
      // Una nuova analisi, dalla pagina in cui si è.
      await p.keyboard.press('3');
      stato.fermo = 3;
      await premi(p, 'Rifai l’analisi');
      await quando(p, `${w} durante l'analisi le stelle aspettano`, () => document.querySelectorAll('.riga[data-tono="attesa"]').length === 4 && /3 misure su 6/.test(document.querySelector('.adesso .perche').textContent) && !document.querySelector('.fogli section'));
      await p.keyboard.press('2');
      await quando(p, `${w} chi ha finito si accende`, () => [...document.querySelectorAll('.detto b')].some((e) => e.textContent === 'Misurato'));
      stato.fermo = undefined;
      stato.passo = 3;
      await quando(p, `${w} alla fine ogni stella dice come sta`, () => document.querySelectorAll('.riga[data-tono="attesa"]').length === 0 && document.querySelector('.riga:nth-child(3) .detto b').textContent === 'È quasi pieno' && document.querySelector('.prima').dataset.pag === 'pc');
      vero(`${w} e i dati sono di oggi`, new RegExp(`${new Date().getDate()} `).test(await p.textContent('.dati')), await p.textContent('.dati'));
      await p.keyboard.press('8');
      await quando(p, `${w} nel piano quello che c'è ancora torna da fare: «Fatto» valeva per l'analisi di prima`, () => /cose da sistemare/.test(document.querySelector('.frase').textContent) && document.querySelector('.fatto') && !document.querySelector('.fatto[aria-pressed="true"]') && !/Segnate come fatte/.test(document.querySelector('.prima').textContent));
      await p.keyboard.press('2');
      stato.errore = 'PowerShell non risponde.';
      await quieto(p);
      await premi(p, 'Rifai l’analisi');
      await quando(p, `${w} se non riesce lo dice e restano i dati di prima`, () => /PowerShell non risponde/.test(document.querySelector('.prima [role=alert]')?.textContent) && document.querySelector('.riga:nth-child(3) .detto b').textContent === 'È quasi pieno');
      stato.errore = undefined;
      // «Altro».
      const altro = async () => { if (w < 1000) await p.click('.barra'); await p.click('.leve summary'); };
      await altro();
      await premi(p, 'Chiaro', '.leve');
      await quando(p, `${w} tema chiaro`, () => document.documentElement.classList.contains('light') && getComputedStyle(document.body).backgroundColor === 'rgb(243, 247, 252)');
      const rossa = p.locator('.leve > .leva', { hasText: 'Luce rossa' });
      await rossa.click();
      await quando(p, `${w} la luce rossa è al buio anche col tema chiaro`, () => document.documentElement.className.match(/di-notte|dark/g)?.length === 2);
      await rossa.click();
      await quando(p, `${w} spenta, torna il tema chiaro`, () => document.documentElement.classList.contains('light') && !document.documentElement.classList.contains('di-notte'));
      await p.context().close();
    }
    // Infrastruttura: quello che si scrive non si perde aprendo un'altra stella, e le reti trovate arrivano al test.
    for (const [w, h] of [[390, 760], [1320, 880]]) {
      Object.assign(stato, { agente: true, scan: demo.clinica, storia: 0, errore: undefined, fermo: undefined });
      const p = await apri(w, h, { mosso: true }), stella = (n) => p.click(`${riga}${n}) .capo`);
      await vai(p, 'infra');
      await stella(1);
      await p.fill('#snmp-form input[list]', '10.20.0.7');
      await p.locator('#snmp-form select').first().selectOption('2c');
      await p.fill('#snmp-form input[type=password]', 'prova');
      await stella(3);
      await quando(p, `${w} si passa ai servizi`, () => document.querySelector('.riga:nth-child(3)').classList.contains('su') && !document.querySelector('#snmp-form'));
      await stella(1);
      await quando(p, `${w} il modulo SNMP è come lo si era lasciato`, () => [...document.querySelectorAll('#snmp-form :is(input, select)')].map((e) => e.value).join() === '10.20.0.7,2c,prova');
      vero(`${w} ma la password non è scritta da nessuna parte`, !(await p.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).includes('prova'));
      for (const volta of [1, 2]) {
        await stella(1);
        if (!(await p.locator('#snmp-form').count())) await stella(1);
        await premi(p, 'Usa nel test di segmentazione', '#fogli');
        await quando(p, `${w} le reti trovate arrivano al test di segmentazione (${volta})`, () => document.querySelector('.riga:nth-child(2)').classList.contains('su') && /destinazion/.test(document.querySelector('.toast')?.textContent) && document.querySelector('#reach-card').getBoundingClientRect().top < innerHeight);
        const righe = await p.evaluate(() => [...document.querySelectorAll('#reach-card .reach-row')].map((e) => [...e.querySelectorAll('input')].slice(1, 3).map((x) => x.value).join(':')));
        vero(`${w} senza doppioni (${volta})`, righe.length > 3 && new Set(righe).size === righe.length, righe.join(' '));
      }
      await p.context().close();
    }
    // La striscia del tempo: si torna a un'analisi passata, si entra in una stella restando in quel giorno, e si torna ad adesso.
    for (const [w, h] of [[390, 760], [1320, 880]]) {
      Object.assign(stato, { agente: true, scan: fresca(demo.casa), storia: STORIA.length, dopo: demo.casa, errore: undefined, fermo: undefined });
      const p = await apri(w, h, { mosso: true }), detto = (q) => document.querySelector('.tempo canvas')?.getAttribute('aria-valuetext') === q[0] && (!q[1] || document.querySelector('.frase').textContent === q[1]);
      await quando(p, `${w} la striscia parte da adesso`, detto, ['adesso', 'Il Wi-Fi va molto male in una stanza.']);
      vero(`${w} l’agente ha ricordato quest’analisi`, stato.chiamate.includes('POST api/storico'));
      await p.locator('.tempo canvas').focus();
      await p.keyboard.press('ArrowLeft');
      await quando(p, `${w} una freccia e le stelle sono quelle di ieri`, detto, ['ieri', 'Ieri c’erano 3 cose da controllare: Sicurezza, Rete e Computer.']);
      vero(`${w} anche la data dei dati`, new RegExp(`, ${new Date(Date.now() - 864e5).getDate()} `).test(await p.textContent('.dati')), await p.textContent('.dati'));
      await p.click(`${riga}4) .capo`);
      await quando(p, `${w} entrando in una stella si resta in quel giorno`, detto, ['ieri', 'Ieri c’erano 4 cose da controllare: Disco, Stabilità, Avvio e Memoria.']);
      await p.click(`${riga}3) .capo`);
      await quando(p, `${w} dentro dice com’era e com’è`, () => /^Adesso: È quasi pieno, /.test(document.querySelector('.riga.su .perche').textContent) && document.querySelector('.riga.su .detto b').textContent === 'C’era un problema');
      if (w < 1000) {
        // Col dito sulla striscia le parole cambiano, ma la riga aperta resta subito sotto il cielo.
        const sotto = () => { const r = document.querySelector('.riga.su').getBoundingClientRect().top - document.querySelector('.palco').getBoundingClientRect().bottom; return r > -4 && r < 40; };
        await quando(p, `${w} la riga aperta sta sotto il cielo`, sotto);
        await sleep(700);
        const q = await p.locator('.tempo canvas').boundingBox();
        for (const x of [0.5, 0.02, 0.985]) {
          await p.mouse.click(q.x + q.width * x, q.y + 24);
          await sleep(500);
          vero(`${w} e ci resta anche spostando il tempo (${x})`, await p.evaluate(sotto), await p.evaluate(() => `${document.querySelector('.riga.su').getBoundingClientRect().top} ${document.querySelector('.palco').getBoundingClientRect().bottom} ${document.querySelector('.tempo canvas').getAttribute('aria-valuetext')}`));
        }
      }
      await p.keyboard.press('Escape');
      await sleep(900);
      const q = await p.locator('.tempo canvas').boundingBox();
      await p.mouse.move(q.x + q.width - 8, q.y + 24);
      await p.mouse.down();
      await p.mouse.move(q.x + q.width / 2, q.y + 24, { steps: 6 });
      await p.mouse.move(q.x + 4, q.y + 24, { steps: 6 });
      await p.mouse.up();
      await quando(p, `${w} trascinando si arriva alla prima analisi`, detto, ['47 giorni fa', '47 giorni fa andava tutto bene.']);
      await p.click('.tempo .tasto');
      await quando(p, `${w} e il pulsante riporta ad adesso`, detto, ['adesso', 'Il disco è quasi pieno.']);
      await p.locator('.tempo canvas').focus();
      await p.keyboard.press('Home');
      await p.keyboard.press('PageUp');
      await quando(p, `${w} i tasti saltano`, detto, ['33 giorni fa']);
      await vai(p, 'router');
      await quando(p, `${w} cambiando pagina dal menu si torna ad adesso`, detto, ['adesso']);
      await p.locator('.tempo canvas').focus();
      await p.keyboard.press('ArrowLeft');
      await quando(p, `${w} si torna indietro anche qui`, detto, ['ieri', 'Ieri andava tutto bene.']);
      stato.fermo = 3;
      await premi(p, 'Rifai l’analisi');
      await quando(p, `${w} una nuova analisi è adesso`, () => document.querySelector('.frase').textContent === 'Sto analizzando PC e rete.' && document.querySelector('.tempo canvas').getAttribute('aria-valuetext') === 'adesso');
      stato.fermo = undefined;
      stato.passo = 3;
      await quando(p, `${w} e quando finisce entra nella striscia`, () => /porta/.test(document.querySelector('.frase').textContent) && document.querySelector('.tempo canvas').getAttribute('aria-valuemax') === '6');
      await vai(p, 'plan');
      await quando(p, `${w} il piano non ha una storia`, () => !document.querySelector('.tempo'));
      await vai(p, 'monitor');
      await quando(p, `${w} il monitor ha i secondi della sessione`, () => +document.querySelector('.tempo canvas')?.getAttribute('aria-valuemax') >= 3);
      await p.locator('.tempo canvas').focus();
      await p.keyboard.press('ArrowLeft');
      const ascoltata = () => p.evaluate(() => document.querySelector('.tempo canvas').getAttribute('aria-valuetext')), prima = await ascoltata();
      await quando(p, `${w} una misura passata resta lì mentre il tempo va avanti`, () => /^[3-9] secondi fa$/.test(document.querySelector('.tempo button').textContent) && /misura delle/.test(document.querySelector('.dati').textContent));
      vero(`${w} e chi ascolta la sente una volta sola, con la sua ora`, /^alle \d+:\d\d:\d\d$/.test(prima) && (await ascoltata()) === prima, `${prima}, ${await ascoltata()}`);
      await p.context().close();
    }
    stato.storia = 0;
    // Senza agente: rete dimostrativa, dichiarata, con le sue due versioni.
    stato.agente = false;
    let p = await apri(1320, 880);
    await quando(p, 'la dimostrazione si dichiara', () => /Rete dimostrativa/.test(document.querySelector('.dati').textContent) && /rete dimostrativa/.test(document.querySelector('.nota').textContent) && !/Rifai/.test(document.querySelector('.comandi').textContent));
    const casa = (await ora(p)).frase;
    await premi(p, 'Clinica');
    await quando(p, 'e si cambia rete', (casa) => document.querySelector('.frase').textContent !== casa, casa);
    // Senza WebGL: parole e righe, niente cielo.
    Object.assign(stato, { agente: true, scan: demo.casa });
    p = await apri(1320, 880, { senza: true });
    await vai(p, 'pc');
    await p.click(`${riga}3) .capo`);
    await quando(p, 'senza WebGL la pagina funziona', () => document.querySelector('.prima').classList.contains('buio') && !document.querySelector('.scena') && document.querySelector('.riga:nth-child(3) .dentro') && document.querySelector('.frase').offsetHeight > 0);
    // Prima analisi in assoluto non riuscita.
    Object.assign(stato, { scan: null, errore: 'PowerShell non risponde.' });
    p = await apri(1320, 880);
    await quando(p, 'senza nessun rapporto lo dice', () => /L’analisi non è riuscita/.test(document.querySelector('.frase').textContent) && document.querySelectorAll('.riga').length === 4 && /Rifai/.test(document.querySelector('.comandi').textContent));
    await p.keyboard.press('/');
    await quando(p, 'la guida si legge anche senza un rapporto', () => document.activeElement?.matches('[data-search]') && document.querySelectorAll('#foglio-guida .capitolo').length > 10 && document.querySelector('.frase').textContent === 'Da dove parti?');
    await vai(p, 'monitor');
    await quando(p, 'e il monitor misura lo stesso', () => document.querySelectorAll('#foglio-monitor tbody tr').length === 4);
    // Inventario tecnico: i comandi sono nella pagina, quindi lì la barra in fondo non serve; dalle stelle si va alle tabelle.
    Object.assign(stato, { scan: demo.casa, errore: undefined, inventario: true, lavoro: LAVORI.lavoro, chiamate: [] });
    p = await apri(1320, 880);
    await quando(p, 'la barra dell’inventario sta sotto le altre pagine', () => document.querySelector('.invt-bar'));
    await vai(p, 'inventario');
    await quando(p, 'e non nella sua', () => !document.querySelector('.invt-bar') && /foglio Excel/.test(document.querySelector('.frase').textContent));
    await p.click(`${riga}2) .capo`);
    await premi(p, 'Vai alla tabella dei PC');
    await quando(p, 'dalla stella si va alla tabella dei PC', inVista, '#foglio-pc-salvati');
    await premi(p, 'Aggiorna Excel', '.comandi');
    await quando(p, 'un errore del foglio si dice', () => /Excel non aggiornato/.test(document.body.textContent));
    vero('e l’agente è stato chiamato', stato.chiamate.includes('POST api/inventario/excel'), stato.chiamate.slice(-3).join());
    // Trasferimento: una copia in corso si segue anche dalle altre pagine, e ogni stella apre la sua scheda.
    await quando(p, 'una copia in corso si vede dal menu', () => /in corso/.test(document.querySelector('[data-pag="trasferimento"][aria-label]')?.getAttribute('aria-label') ?? ''));
    stato.lavoro = LAVORI.buona;
    await quando(p, 'e quando finisce il menu lo sa', () => !document.querySelector('.voci [data-pag="trasferimento"]').hasAttribute('aria-label'));
    await vai(p, 'trasferimento');
    await quando(p, 'la copia finita è buona', () => document.querySelector('.frase').textContent === 'La copia è buona.' && [...document.querySelectorAll('.riga')].every((r) => r.dataset.tono === 'ok'));
    const accesa = (nome) => document.querySelector('.trasf-schede [aria-selected=true]').textContent === nome;
    await p.click(`${riga}4) .capo`);
    await quando(p, 'la quarta stella apre la scheda del ritorno', accesa, 'Ritorno sul PC nuovo');
    await p.click(`${riga}1) .capo`);
    await quando(p, 'la prima quella della copia', accesa, 'Copia dal PC vecchio');
    await premi(p, 'MEGA', '.comandi');
    await quando(p, 'e MEGA è un comando', accesa, 'MEGA');
    await quando(p, 'che porta alla scheda', inVista, '#foglio-scheda');
  }
  for (const b of Object.values(browser)) await b.close();
  srv.close();
  if (parte !== 'foto') console.log(guai ? `${guai} guai` : `${parte}: ${prove} prove a posto`);
  process.exitCode = guai ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
