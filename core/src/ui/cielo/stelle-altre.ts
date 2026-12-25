import { thousands } from '../../engine/fmt';
import { sizeText } from '../../engine/space';
import { METRICS, type Analysis, type Finding, type PlanItem, type Scan } from '../../engine';
import type { ReteInventario, RigaInv, StatoInventario } from '../api';
import type { Scansione } from '../inventario';
import { giornoOra, nomiDoppi, ora as alle, salvatiOggi } from '../inventario-dialoghi';
import { PER_STRADA, percentile, SERIE, type MonitorEvent, type MonitorSession, type Serie } from '../monitor';
import { TELEFONO } from '../telefono';
import { quantita } from '../trasferimento/comuni';
import type { Avanzamento, InfoTrasferimento, StatoCopia, StatoMega, StatoRitorno } from '../trasferimento/tipi';
import { cl } from './lib';
import { fraseIntera, valoreBreve } from './frasi';
import { bello, conta, corto, DI_TONO, elenco, gradino, misura, paginaDi, passo, primo, quadro, quadroVuoto, scala, scalaDi, stellaDi, type Quadro, type Stella } from './stelle';

// Le quattro stelle delle pagine che non vengono dai giudizi: il piano, il monitor, la guida, l'inventario, il trasferimento.
// Anche qui solo conti: niente che Polaris non sappia già.

/** Quattro posti senza stella, e perché. */
const vuoto = (frase: string, perche: string): Quadro => ({ ...quadroVuoto(), frase, perche });
/** Una stella ancora da riempire. */
const SPENTA: Omit<Stella, 'id' | 'nome'> = { tono: 'niente', titolo: '', sotto: '', breve: '', perche: '', misura: '', che: '', disegno: null, giudizi: [] };
const PAROLE = ['', 'Una', 'Due', 'Tre', 'Quattro', 'Cinque', 'Sei', 'Sette', 'Otto', 'Nove'];

// ---- Piano d'azione --------------------------------------------------------------------------------------------------------------
/** Il piano si fa a quattro azioni per volta: qual è il gruppo da fare. Quando le quattro sono fatte arrivano le altre. */
export function gruppoDelPiano(plan: readonly PlanItem[], fatti: readonly string[]): number {
  const i = plan.findIndex((p) => fatti.indexOf(p.action.id) < 0);
  return Math.floor((i < 0 ? Math.max(0, plan.length - 1) : i) / 4);
}

/** Le spunte «Fatto», con l'analisi in cui sono state messe. In quella dopo non valgono più: se la cosa c'è ancora, non era fatta. */
export interface Spunte {
  analisi: string;
  fatti: string[];
}
const NESSUNA: string[] = [];
export const fattiDi = (s: Spunte | null, analisi: string): string[] => (s?.analisi === analisi ? s.fatti : NESSUNA);

/** Le quattro azioni di un gruppo. `fatti`: quelle che il tecnico ha segnato come fatte; che lo siano davvero lo dice la prossima analisi. */
export function quadroPiano(a: Analysis | null, fatti: readonly string[], gruppo: number, attesa = false): Quadro {
  if (!a) return attesa ? vuoto('Il piano arriva con l’analisi.', 'Prima finisco di misurare, poi ti dico da dove cominciare.') : vuoto('Non c’è ancora un piano.', 'Nasce dall’analisi: falla partire da qui sotto.');
  const stelle = quadroVuoto().stelle.map((posto, i): Stella => {
    const n = gruppo * 4 + i, p = a.plan[n];
    if (!p) return posto;
    const suoi = a.findings.filter((f) => p.findings.indexOf(f.id) >= 0), q = primo(suoi) ?? suoi[0], altri = suoi.filter((f) => f !== q), fatto = fatti.indexOf(p.action.id) >= 0, guasto = !!DI_TONO[p.severity];
    return {
      id: p.action.id, nome: `${n + 1}. ${stellaDi(q)[2]}`, titolo: bello(p.action.title), perche: bello(p.action.why), giudizi: [q, ...altri],
      tono: fatto ? 'ok' : DI_TONO[p.severity] ?? 'ok', breve: fatto ? 'fatto' : '', sotto: fatto ? 'Segnato da te: rifai l’analisi per la conferma.' : guasto ? `${fraseIntera(q)}.` : misura(q),
      misura: `${guasto ? `${misura(q)} ` : ''}Impatto ${p.action.impact}, difficoltà ${p.action.effort}.`,
      che: altri.length ? `Attorno al${guasto ? ' guasto' : ' consiglio'} ci sono le altre cose che si sistemano con la stessa azione.` : guasto ? 'Al centro c’è il guasto: quando lo segni come fatto, la stella guarisce.' : 'È un consiglio: la stella è già sana.',
      disegno: { tipo: 'catena', seguito: altri.map((f) => corto(f.title)) },
    };
  });
  const da = a.plan.filter((p) => fatti.indexOf(p.action.id) < 0), gia = a.plan.length - da.length, di = (s: string) => da.filter((p) => p.severity === s).length;
  if (!da.length) return { stelle, misura: '', fare: '', ...(gia ? { frase: 'Non c’è più niente da fare.', perche: 'Rifai l’analisi per esserne sicuro.' } : a.senzaVoto ? { frase: 'Non c’è ancora un piano.', perche: bello(a.headline) } : { frase: 'Non c’è niente da sistemare.', perche: 'L’analisi non ha trovato niente da correggere.' }) };
  const consigli = di('info'), male = da.length - consigli, segnate = gia ? `Segnate come fatte: ${gia}.` : '';
  if (!male) {
    const uno = consigli === 1;
    return { stelle, fare: '', misura: segnate, frase: uno ? 'Resta un consiglio.' : `Restano ${consigli} consigli.`, perche: a.senzaVoto ? bello(a.headline) : `Di guasto non c’è${gia ? ' più' : ''} niente: ${uno ? 'è una cosa' : 'sono cose'} che si ${uno ? 'può' : 'possono'} fare meglio, con calma.` };
  }
  const pesi = [conta(di('crit'), 'grave', 'gravi'), conta(di('warn'), 'da migliorare', 'da migliorare'), conta(consigli, 'consiglio', 'consigli')].filter((x) => x.charAt(0) !== '0');
  return {
    stelle, fare: '', frase: `${PAROLE[male] ?? male} ${male === 1 ? 'cosa' : 'cose'} da sistemare.`,
    perche: `${da.length > 4 ? 'Queste sono le prime, in ordine' : da.length > 1 ? 'In quest’ordine' : 'È qui sotto'}: quando ne finisci una, la sua stella guarisce.`,
    misura: `${pesi.join(', ')}.${segnate && ` ${segnate}`}`,
  };
}

// ---- Monitor ---------------------------------------------------------------------------------------------------------------------
type Guaio = 'giu' | 'perde' | 'piano';
/** Le quattro linee: che cosa sono, con che soglie si giudicano, che cosa si dice quando non vanno. */
const LINEE: Record<Serie, { nome: string; soglie: string; e: string; verso: string; ignoto?: string } & Record<Guaio, string>> = {
  inet: { nome: 'Sito', soglie: 'net.latency', e: 'Un sito fuori dalla tua rete, 1.1.1.1. La sua risposta passa da tutto il resto: qui si sente ogni guasto.', verso: 'il sito', giu: 'Il sito non risponde.', perde: 'Il sito ogni tanto non risponde.', piano: 'Il sito risponde piano.' },
  dns: { nome: 'Nomi (DNS)', soglie: 'dns.time', e: 'Chi traduce i nomi dei siti in indirizzi. Se è lento, ogni pagina parte in ritardo.', verso: 'i nomi', giu: 'I nomi non rispondono.', perde: 'I nomi ogni tanto non rispondono.', piano: 'I nomi rispondono piano.', ignoto: TELEFONO ? 'L’analisi non ha ancora trovato un DNS che risponde: collega il telefono al Wi-Fi e rifalla.' : 'Nell’ultima analisi nessun DNS di questo PC ha risposto.' },
  op: { nome: 'Operatore', soglie: 'net.latency', e: 'Il primo nodo fuori dalla tua rete. Se è lento lui, il problema è sulla linea.', verso: 'l’operatore', giu: 'L’operatore non risponde.', perde: 'L’operatore ogni tanto sparisce.', piano: 'L’operatore risponde piano.', ignoto: 'Il percorso dell’ultima analisi non mostra il suo primo nodo: molti operatori lo tengono nascosto.' },
  gw: { nome: 'Router', soglie: 'lan.gwlatency', e: 'Il primo passo di ogni risposta. Se è lento lui, il problema è nella tua rete: Wi-Fi, cavo o il router stesso.', verso: 'il router', giu: 'Il router non risponde.', perde: 'Il router ogni tanto sparisce.', piano: 'Il router risponde piano.', ignoto: 'Lo trova l’analisi: falla partire e il monitor lo segue.' },
};
const NEL_CIELO: readonly Serie[] = ['inet', 'dns', 'op', 'gw'];
const quanti = (v: number) => (v < 1 ? 'meno di un millesimo' : v < 1.5 ? 'un millesimo' : `${Math.round(v)} millesimi`);
const cifra = (v: number) => (v < 1 ? '<1' : `${Math.round(v)}`);
const tempo = (s: number) => (s < 60 ? conta(Math.round(s), 'secondo', 'secondi') : s < 3600 ? conta(Math.round(s / 60), 'minuto', 'minuti') : `${conta(Math.floor(s / 3600), 'ora', 'ore')} e ${conta(Math.floor((s % 3600) / 60), 'minuto', 'minuti')}`);
const ora = (t: number, secondi = false) => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', ...(secondi && { second: '2-digit' }) });
const dura = (e: MonitorEvent) => Math.round((e.end - e.start) / 1000) + 1;
const insieme = (a: MonitorEvent, b: MonitorEvent) => a.start <= b.end && b.start <= a.end;
/** Il valore di adesso: la mediana delle ultime dieci risposte, così una sola risposta strana non conta. */
function recente(v: readonly (number | null)[]): number | undefined {
  const u: number[] = [];
  for (let i = v.length - 1; i >= 0 && u.length < 10; i--) if (v[i] !== null) u.push(v[i]!);
  return u.length ? percentile(u.sort((a, b) => a - b), 50) : undefined;
}

export function quadroMonitor({ live, running, samples, riepilogo }: Pick<MonitorSession, 'live' | 'running' | 'samples' | 'riepilogo'>): Quadro {
  const valori = Object.fromEntries(SERIE.map((k) => [k, samples.map((s) => s[k]).filter((v) => v !== undefined)])) as Record<Serie, (number | null)[]>;
  // Da tre misure non c'è nemmeno una risposta persa: quella linea non si sta più misurando, e l'ultimo valore buono non vale.
  const cieca = (k: Serie) => samples.length > 2 && samples.slice(-3).every((s) => s[k] === undefined), muto = SERIE.every(cieca);
  const adesso = Object.fromEntries(SERIE.map((k) => [k, cieca(k) ? undefined : recente(valori[k])])) as Record<Serie, number | undefined>;
  const passa = valori.inet.slice(-3).some((v) => v !== null), nelMinuto = (k: Serie) => valori[k].slice(-60).filter((v) => v === null).length;
  const buchi = (k: Serie) => riepilogo[k].events.filter((e) => e.kind === 'outage' && (PER_STRADA.indexOf(k) < 0 || riepilogo.inet.events.some((s) => s.kind === 'outage' && insieme(s, e))));
  const guai: Partial<Record<Serie, Guaio>> = {};

  const linea = (k: Serie): Stella => {
    const L = LINEE[k], v = valori[k], q = riepilogo[k].stats, n = v.length - q.lost, ms = adesso[k], strada = PER_STRADA.indexOf(k) >= 0;
    const s: Stella = { ...SPENTA, id: k, nome: L.nome, titolo: 'Fermo', perche: L.e };
    if (!v.length || cieca(k)) return muto ? { ...s, titolo: 'Non si misura' } : samples.length && L.ignoto ? { ...s, titolo: 'Non so qual è', perche: L.ignoto } : running ? { ...s, tono: 'attesa', titolo: 'In ascolto' } : s;
    // Prima di dieci risposte non si sa ancora come va di solito.
    const base = n >= 10 ? q.median : undefined, vario = Math.max(1, q.vario ?? 0), t = samples[samples.length - 1].t;
    s.disegno = { tipo: 'andamento', valori: v, base, vario, get scorre() { return running ? cl((Date.now() - t) / 1000) : 0; } };
    s.che = 'La nebbia è come va di solito questa linea. La misura di adesso ci corre dentro: quando ne esce, la vedi subito.';
    const ultimo = v[v.length - 1];
    s.misura = `${ultimo === null ? 'L’ultima risposta si è persa' : `Adesso ${cifra(ultimo)} ms`}.${base === undefined ? '' : ` Di solito ${cifra(base)} ms, più o meno ${Math.round(vario)}.`} Perse ${q.lost} risposte su ${q.count}.${q.max === undefined ? '' : ` La più lenta ${cifra(q.max)} ms, alle ${ora(q.maxAt!, true)}.`}`;
    const muta = v.slice(-3).every((x) => x === null);
    if (muta && v.length < 3) return { ...s, tono: 'attesa', titolo: 'In ascolto' };
    if (muta && strada && (passa || (k === 'op' && !n))) return { ...s, titolo: 'Non risponde alle prove', sotto: passa ? 'ma lascia passare tutto' : 'non dice dov’è il guasto' };
    if (muta) {
      guai[k] = 'giu';
      return { ...s, tono: 'problema', titolo: 'Non risponde', sotto: `da ${tempo(dura(riepilogo[k].events.filter((e) => e.kind === 'outage').pop()!))}`, breve: '—' };
    }
    s.sotto = quanti(ms!);
    s.breve = `${cifra(ms!)} ms`;
    const persi = nelMinuto(k), salta = persi > 0 && strada && !nelMinuto('inet');
    if (persi && !salta) {
      const pct = (100 * persi) / Math.min(60, v.length), scala = scalaDi('net.loss');
      guai[k] = 'perde';
      return { ...s, tono: gradino(scala, pct)[2], titolo: 'Ogni tanto sparisce', sotto: `${s.sotto}, ${persi === 1 ? 'persa 1 risposta' : `perse ${persi} risposte`} nell’ultimo minuto`, v: pct, scala };
    }
    const scala = scalaDi(L.soglie), tono = gradino(scala, ms!)[2];
    // Più lento del sito che si raggiunge passando da lui: risponde con calma alle prove, il traffico va.
    if (tono !== 'ok' && strada && adesso.inet !== undefined && ms! > adesso.inet) return { ...s, tono: 'ok', titolo: 'Risponde con calma', sotto: `${s.sotto}, ma lascia passare tutto` };
    Object.assign(s, { tono, v: ms, scala });
    if (tono !== 'ok') {
      guai[k] = 'piano';
      return { ...s, titolo: 'Risponde piano' };
    }
    if (salta) return { ...s, titolo: 'Come al solito', sotto: `${s.sotto}, salta qualche prova ma lascia passare tutto` };
    if (base === undefined) return { ...s, titolo: 'Risponde' };
    if (ms! > base + 4 * Math.max(vario, 0.04 * base)) return { ...s, titolo: 'Più lento del solito', sotto: `${s.sotto}, di solito ${cifra(base)}` };
    const b = buchi(k), ultimoBuco = b[b.length - 1];
    if (ultimoBuco) return { ...s, titolo: 'Ogni tanto sparisce', sotto: `${s.sotto}, ${b.length > 1 ? `${b.length} buchi, l’ultimo` : 'un buco'} alle ${ora(ultimoBuco.start)}` };
    return { ...s, titolo: 'Come al solito', sotto: `${s.sotto}, dentro la sua nuvola` };
  };

  const stelle = NEL_CIELO.map(linea), tono = (k: Serie) => stelle[NEL_CIELO.indexOf(k)].tono;
  const finta = live ? '' : 'Sono valori simulati: senza l’agente non si misura niente. ', di = (frase: string, perche: string, conti = ''): Quadro => ({ stelle, frase, perche: finta + perche, misura: conti, fare: '' });
  if (!samples.length) return running ? di('Ascolto la rete.', 'Una misura al secondo verso il router, l’operatore, i nomi e un sito.') : di('Il monitor è fermo.', 'Avvialo: una misura al secondo verso il router, l’operatore, i nomi e un sito, e vedi subito chi rallenta.');
  const letti = SERIE.filter((k) => adesso[k] !== undefined && valori[k].slice(-3).some((v) => v !== null)).map((k, i) => `${{ gw: 'router', op: 'operatore', dns: 'DNS', inet: 'sito' }[k]} ${cifra(adesso[k]!)}${i ? '' : ' ms'}`).join(', '), persi = riepilogo.inet.stats.lostPct;
  const conti = `${letti && `${letti.charAt(0).toUpperCase()}${letti.slice(1)}. `}Verso il sito persi ${(persi > 0 && persi < 10 ? persi.toFixed(1) : `${Math.round(persi)}`).replace('.', ',')} %.`;
  if (muto && running) return di('Polaris non risponde.', 'Da qui non arrivano più misure: controlla che il programma sia ancora aperto.', conti);
  if (!running) return di('Il monitor è in pausa.', `L’ultima misura è delle ${ora(samples[samples.length - 1].t, true)}.`, conti);

  // Si racconta quello che sta peggio; a pari merito il più vicino, perché tutto il resto passa da lui.
  const peggio = SERIE.find((k) => tono(k) === 'problema') ?? SERIE.find((k) => tono(k) === 'attenzione');
  if (peggio) {
    const fuori = 'Il router risponde bene: il problema è fuori, sulla linea o dall’operatore.';
    const dove =
      peggio === 'gw' ? 'È il primo passo: il problema è nella tua rete, Wi-Fi o cavo, o nel router.'
      : tono('gw') === 'niente' ? 'Il router non si fa misurare: da qui non si capisce se il problema è nella tua rete o fuori.'
      : tono('gw') !== 'ok' ? 'Anche il router va a fatica: comincia da lui.'
      : peggio === 'dns' && tono('inet') === 'ok' ? 'La linea c’è: è chi traduce i nomi dei siti che non sta dietro.'
      : peggio === 'inet' && tono('op') === 'ok' ? 'Fin qui risponde tutto: il problema è più lontano.'
      : fuori;
    return di(LINEE[peggio][guai[peggio]!], dove, conti);
  }
  // I buchi di tutta la sessione: quello che ha preso più linee insieme è uno solo, e si conta sulla più vicina.
  const tutti: (MonitorEvent & { verso: string })[] = [];
  for (const k of SERIE) for (const e of buchi(k)) if (!tutti.some((x) => insieme(x, e))) tutti.push({ ...e, verso: LINEE[k].verso });
  const ultimo = tutti.sort((a, b) => a.start - b.start)[tutti.length - 1], buco = ultimo && `alle ${ora(ultimo.start)}, di ${tempo(dura(ultimo))}, verso ${ultimo.verso}`;
  const da = (samples[samples.length - 1].t - samples[0].t) / 1000 + 1;
  return di(da < 10 ? 'Tutto risponde.' : 'Tutto risponde come al solito.', !ultimo ? (da < 10 ? 'Sto imparando come va di solito.' : `In ${tempo(da)} nessun buco.`) : tutti.length > 1 ? `Ci sono stati ${tutti.length} buchi: l’ultimo ${buco}.` : `C’è stato solo un buco ${buco}.`, conti);
}

// ---- Guida -----------------------------------------------------------------------------------------------------------------------
/** I quattro modi, dai numeri alle parole: per chi sono, e che cosa si vede nel disegno. */
const MODI: [nome: string, per: string, che: string][] = [
  ['Laboratorio', 'per il laboratorio', 'Sette righe fitte: tutti i numeri, per chi li sa leggere.'],
  ['Tecnico', 'per il tecnico', 'Meno righe: il numero, e dove sta tra buono e cattivo.'],
  ['Ufficio', 'per l’ufficio', 'Ancora meno: che cosa vuol dire, e che cosa serve per sistemarlo.'],
  ['Cliente', 'per il cliente', 'Due righe sole: quello che basta sapere.'],
];
/** Una misura sola detta in quattro modi: quella che sta peggio tra quelle con una scala. Le parole sono quelle del motore e delle altre pagine. */
export function quadroGuida(s: Scan | null, a: Analysis | null): Quadro {
  const conScala = s && a ? a.findings.filter((f) => ((g) => !!g && gradino(g, f.numeric!)[2] === (DI_TONO[f.severity] ?? 'ok'))(scala(f, s))) : [];
  const sana = (f: Finding) => f.severity === 'ok' && !a!.findings.some((x) => DI_TONO[x.severity] && paginaDi(x) === paginaDi(f)), q = primo(conScala) ?? conScala.find(sana);
  if (!s || !a || !q) return vuoto('Ogni valore ha la sua spiegazione.', 'Le guide sono qui sotto. Dopo un’analisi le quattro stelle prendono una misura e la dicono in quattro modi, dai numeri alle parole semplici.');
  const g = scala(q, s)!, grado = gradino(g, q.numeric!)[1], M = METRICS[q.metric], suoi = M?.scale?.filter((x) => x.severity === q.severity) ?? [], piano = DI_TONO[q.severity] && passo(q, a), breve = bello(valoreBreve(q));
  const verdetto = bello(q.verdict), detto = verdetto.split(/: |[.!?](?: |$)/)[0], resto = verdetto.slice(detto.length).replace(/^[:.!?]\s*/, '');
  const modi: Partial<Stella>[] = [
    { titolo: bello(`${q.title}: ${q.value}`), breve, perche: bello(M?.what ?? ''), misura: bello(M?.limits ?? '') },
    { titolo: `${breve || bello(q.value)}, ${grado}`, breve: grado, perche: suoi.length === 1 ? bello(suoi[0].meaning) : '', scala: g, v: q.numeric },
    { titolo: detto, perche: resto.charAt(0).toUpperCase() + resto.slice(1), ...(piano && { breve: `impatto ${piano.action.impact}`, azione: { id: piano.action.id, titolo: bello(piano.action.title) } }) },
    { titolo: DI_TONO[q.severity] ? fraseIntera(q) : quadro(paginaDi(q), s, a).frase.replace(/\.$/, '') },
  ];
  return {
    stelle: modi.map((x, i) => ({ ...SPENTA, id: MODI[i][0], nome: MODI[i][0], tono: 'ok', sotto: MODI[i][1], che: MODI[i][2], giudizi: [q], disegno: { tipo: 'righe', livello: i as 0 | 1 | 2 | 3 }, ...x })),
    frase: 'La stessa cosa, detta in quattro modi.', perche: 'Dalla misura alle parole semplici. Apri la stella giusta per chi hai davanti.', misura: 'Ogni valore di Polaris ha la sua spiegazione qui.', fare: '',
  };
}

// ---- Inventario tecnico ------------------------------------------------------------------------------------------------------------
const POSTI_INVENTARIO = [['questo', 'Questo PC'], ['salvati', 'PC salvati'], ['rete', 'In rete'], ['excel', 'Foglio Excel']] as const;
export interface DatiInventario {
  agente: boolean;
  stato: StatoInventario | null;
  /** Perché lo stato non si legge. */
  errore: string;
  rete: ReteInventario | null;
  /** Righe della tabella cambiate e non ancora salvate. */
  cambiate: number;
  scansione: Pick<Scansione, 'fase' | 'attesa'>;
}
/** Pochi nomi, poi quanti altri sono. */
export const pochi = (v: string[]) => elenco(v.length > 3 ? [...v.slice(0, 2), `altri ${v.length - 2}`] : v);
/** Le postazioni con lo stesso nome, come le raggruppa nomiDoppi. */
export function fraseDoppi(doppi: RigaInv[][]): string {
  const parola = (n: number) => PAROLE[n] ?? String(n), nomi = doppi.map((g) => `«${g[0].nome}»`), n = doppi[0].length;
  return doppi.length > 1 ? `${parola(doppi.length)} nomi sono usati da più postazioni: ${pochi(nomi)}.` : `${parola(n)} postazioni si chiamano ${nomi[0]}: cambiane ${parola(n - 1).toLowerCase()}.`;
}
/** A che punto è l'inventario della struttura scelta. I dati dei PC restano qui: nessun rapporto e nessun altro file li prende. */
export function quadroInventario({ agente, stato, errore, rete, cambiate, scansione }: DatiInventario, adesso?: Date): Quadro {
  const tutte = (frase: string, perche: string, p: Partial<Stella>): Quadro => ({ stelle: POSTI_INVENTARIO.map(([id, nome]) => ({ ...SPENTA, id, nome, ...p })), frase, perche, misura: '', fare: '' });
  if (!agente) return tutte('L’inventario si fa dal PC.', 'Apri Polaris.exe dalla penna e scegli la struttura: ogni PC si salva solo quando lo confermi tu.', { titolo: 'Da qui non si vede', sotto: 'serve Polaris avviato su un PC' });
  if (!stato) return errore ? tutte('L’inventario non si legge.', errore, { titolo: 'Non si legge', sotto: 'leggi il motivo', perche: errore }) : tutte('Leggo l’inventario.', 'Un momento.', { tono: 'attesa', titolo: 'Leggo' });
  if (!stato.scelta) return tutte(stato.strutture.length ? 'Su quale struttura lavori?' : 'Come si chiama la struttura?', 'Dillo qui sotto. Poi su ogni PC, a fine analisi, Polaris chiede se salvarlo.', { titolo: 'In attesa', sotto: 'prima serve la struttura' });

  const { corrente: c, excel: e, pc } = stato, conto = new Map<string, number>(), stella = (i: number, p: Partial<Stella>): Stella => ({ ...SPENTA, id: POSTI_INVENTARIO[i][0], nome: POSTI_INVENTARIO[i][1], ...p });
  for (const r of pc) conto.set(r.stanza.trim(), (conto.get(r.stanza.trim()) ?? 0) + 1);
  // Chi non ha una stanza sta in fondo, tutto insieme.
  const senza = conto.get('') ?? 0, vere = conto.size - (senza ? 1 : 0), stanze = [...conto].sort((a, b) => Number(!a[0]) - Number(!b[0])).map(([nome, n]) => ({ nome, pc: n }));
  const dove = [vere && `in ${conta(vere, 'stanza', 'stanze')}`, senza && (vere || pc.length > 1 ? `${senza} senza stanza` : 'senza stanza')].filter((x) => !!x).join(', ');
  const mia = pc.find((r) => r.id === c.id)?.stanza.trim(), qui = stanze.findIndex((x) => x.nome === mia);

  const questo: Partial<Stella> =
    c.lettura === 'in corso' ? { tono: 'attesa', titolo: 'Leggo i suoi dati', sotto: 'numeri di serie, programmi, stampanti' }
    : c.id ? { tono: 'ok', titolo: 'Salvato', sotto: `come «${c.nome}», alle ${alle(c.salvato)}`, breve: 'salvato', perche: 'I suoi dati sono nella cartella della struttura, e nel foglio.' }
    : c.lettura === 'errore' ? { tono: 'problema', titolo: 'Non si legge', sotto: bello(c.errore), breve: 'non si legge' }
    : !c.analisi ? { titolo: 'Da analizzare', sotto: 'prima di salvarlo serve l’analisi' }
    : { tono: 'attenzione', titolo: 'Da salvare', sotto: 'questa analisi non è ancora nell’inventario', breve: 'da salvare', perche: 'Con «Salva questo PC…» scrivi nome e stanza: Polaris scrive solo dopo il tuo OK.' };
  const palazzo = stanze.length ? { tipo: 'piano' as const, stanze } : null;
  const doppi = nomiDoppi(pc), oggi = salvatiOggi(pc, adesso).length, comeSi = 'Nome, stanza e utente si cambiano dalla tabella qui sotto.';
  const salvati: Partial<Stella> =
    !pc.length ? { titolo: 'Nessuno ancora', sotto: 'il primo si salva a fine analisi' }
    : cambiate ? { tono: 'attenzione', titolo: `Hai cambiato ${conta(cambiate, 'riga', 'righe')}`, sotto: 'salva le modifiche nella tabella' }
    : doppi.length ? { tono: 'attenzione', titolo: doppi.length > 1 ? `Ci sono ${doppi.length} nomi doppi` : 'C’è un nome doppio', sotto: pochi(doppi.map((g) => `«${g[0].nome}»`)), perche: `${fraseDoppi(doppi)} ${comeSi}` }
    : { tono: 'ok', titolo: pc.length === 1 ? 'Ce n’è uno' : `Ce ne sono ${pc.length}`, sotto: dove + (oggi ? `, ${conta(oggi, 'salvato oggi', 'salvati oggi')}` : '') };
  const n = stato.rete.scansioni, u = stato.rete.ultima, noto = !!rete && rete.firmaScansioni === stato.rete.firmaScansioni, attesa = scansione.attesa?.struttura === stato.scelta.id ? scansione.attesa : null;
  const inRete: Partial<Stella> =
    scansione.fase ? { tono: 'attesa', titolo: 'Sto cercando', sotto: scansione.fase.phase === 'nomi' ? 'chiedo i nomi agli apparecchi' : `${scansione.fase.done} indirizzi su ${scansione.fase.total || '…'}` }
    : attesa ? { tono: 'attenzione', titolo: 'Aspetta il tuo OK', sotto: `${conta(attesa.anteprima.dispositivi, 'dispositivo trovato', 'dispositivi trovati')}, non ancora ${attesa.anteprima.dispositivi === 1 ? 'salvato' : 'salvati'}`, breve: 'da salvare' }
    : !n ? { titolo: 'Da cercare', sotto: 'la rete della struttura non è ancora salvata' }
    : { tono: 'ok', titolo: noto ? `Trovat${rete!.dispositivi === 1 ? 'o' : 'i'} ${conta(rete!.dispositivi, 'dispositivo', 'dispositivi')}` : 'La rete è salvata', breve: noto ? String(rete!.dispositivi) : '', sotto: `${conta(n, 'scansione', 'scansioni')}${u ? `, ${n > 1 ? 'l’ultima ' : ''}il ${giornoOra(u.salvato)}` : ''}`, misura: noto && rete!.reti.length ? `Reti: ${rete!.reti.join(', ')}.` : '' };
  const visti = noto && pc.length ? { tipo: 'orbite' as const, centro: 'router', altri: pc.map((r) => ({ nome: r.nome, spento: rete!.postazioni[r.id]?.stato !== 'visto' })) } : null;
  const FOGLIO: Record<StatoInventario['excel']['stato'], Partial<Stella>> = {
    nessuno: { titolo: 'Non c’è ancora', sotto: 'nasce col primo PC salvato' },
    presente: { tono: 'ok', titolo: 'C’è', sotto: e.quando ? `del ${giornoOra(e.quando)}` : 'nella cartella della struttura' },
    'in corso': { tono: 'attesa', titolo: 'Lo sto scrivendo' },
    aggiornato: { tono: 'ok', titolo: 'È aggiornato', sotto: `alle ${alle(e.quando)}`, breve: 'aggiornato' },
    aperto: { tono: 'attenzione', titolo: 'È aperto', sotto: 'chiudilo, poi «Aggiorna Excel»', breve: 'aperto' },
    errore: { tono: 'problema', titolo: 'Non è aggiornato', sotto: bello(e.errore), breve: 'da rifare' },
  };
  const stelle = [
    stella(0, { disegno: palazzo && (qui < 0 ? palazzo : { ...palazzo, qui }), che: qui < 0 ? 'Il palazzo della struttura con i PC già salvati: questo non c’è ancora.' : 'Il palazzo della struttura: la stanza accesa è quella di questo PC.', misura: c.nonLetti.length ? `Non letti: ${c.nonLetti.join(', ')}.` : '', ...questo }),
    stella(1, { ...(pc.length ? { breve: `${pc.length} PC`, disegno: palazzo, che: 'Ogni stella è un PC salvato, nella sua stanza.', perche: comeSi } : {}), ...salvati }),
    stella(2, { disegno: visti, che: visti ? 'Attorno al router girano i PC salvati. L’orbita a tratti è di chi, nelle scansioni, non si è visto.' : '', perche: 'La rete si cerca solo quando lo chiedi tu, e solo dove sei autorizzato.', ...inRete }),
    stella(3, { perche: 'Polaris lo riscrive a ogni OK. Se l’hai cambiato a mano, prima ne tiene una copia.', misura: e.file ? `${e.file}.` : '', ...FOGLIO[e.stato], ...(e.stato === 'nessuno' ? {} : { disegno: { tipo: 'righe', livello: 0 }, che: 'Il foglio, riga per riga.' }) }),
  ];

  const di = (frase: string, perche: string): Quadro => ({ stelle, frase, perche, misura: `«${stato.scelta!.nome}», ${stato.scelta!.cartella}.`, fare: '' });
  if (stelle[0].tono === 'problema') return di('I dati di questo PC non si leggono.', bello(c.errore));
  if (e.stato === 'errore') return di('Il foglio Excel non è aggiornato.', 'I PC sono salvati lo stesso: manca solo il foglio.');
  if (cambiate) return di('Ci sono nomi da salvare.', 'Li hai cambiati nella tabella: finché non premi «Salva le modifiche» restano solo qui.');
  if (e.stato === 'aperto') return di('Il foglio Excel è aperto.', 'I PC sono salvati lo stesso. Chiudilo, poi premi «Aggiorna Excel».');
  if (stelle[0].tono === 'attenzione') return di('Questo PC non è ancora salvato.', 'Premi «Salva questo PC…»: scrivi nome e stanza, e finisce anche nel foglio.');
  if (stelle[2].tono === 'attenzione') return di('La scansione della rete aspetta un OK.', 'Il riepilogo è qui sotto, alla voce «Rete».');
  if (!pc.length) return di('L’inventario è ancora vuoto.', 'Il primo PC si salva a fine analisi, quando lo confermi.');
  if (doppi.length) return di(doppi.length > 1 ? 'Ci sono nomi doppi.' : 'C’è un nome doppio.', fraseDoppi(doppi));
  return di('L’inventario è in ordine.', `${pc.length} PC ${pc.length === 1 ? 'salvato' : 'salvati'}${dove && ` ${dove}`}${e.stato === 'aggiornato' ? ', e il foglio Excel è aggiornato' : ''}.`);
}

// ---- Trasferimento dati ----------------------------------------------------------------------------------------------------------
const POSTI_TRASFERIMENTO = [
  ['lettura', 'Lettura', 'Le cartelle del PC vecchio, aperte solo in lettura: lì non si scrive niente.'],
  ['copia', 'Copia', 'L’unità che si riempie. Se la stacchi, la copia riprende da dove era.'],
  ['controllo', 'Controllo', 'Ogni file attraversa un varco che lo rilegge. Quello rovinato esce di lato, e gli altri non si fermano.'],
  ['ritorno', 'Ritorno', 'Sul PC nuovo i file tornano nelle loro cartelle. Quelli che ci sono già non si toccano.'],
] as const;
/** Una stella del trasferimento e il suo convoglio: a che punto è, se corre, quanti file escono rovinati. */
type Tappa = Partial<Stella> & { parte?: number; corre?: boolean; rovinati?: number };

const nFile = (n: number) => `${thousands(n)} file`;
const percento = (a?: Avanzamento) => (a ? Math.floor(cl(a.byteTotali ? a.byte / a.byteTotali : a.file / (a.fileTotali || 1)) * 100) : 0);
/** Un lavoro che va: quanto è fatto, a che velocità, quanto manca. */
const va = (titolo: string, a: Avanzamento | undefined, sotto: string): Tappa => ({
  tono: 'attesa', titolo, corre: true, parte: percento(a) / 100, breve: a ? `${percento(a)} %` : '',
  sotto: a ? `${sizeText(a.byte)} di ${sizeText(a.byteTotali)}${a.velocita > 0 ? `, ${sizeText(a.velocita)} al secondo` : ''}` : sotto,
});
const manca = (a?: Avanzamento) => (a && a.velocita > 0 ? `Tempo rimasto: circa ${tempo((a.byteTotali - a.byte) / a.velocita)}. ` : '');
const rovinati = (n: number): Tappa => ({ tono: 'attenzione', titolo: n === 1 ? 'Uno è rovinato' : `${thousands(n)} sono rovinati`, sotto: 'gli altri sono a posto', breve: `${thousands(n)} rovinat${n === 1 ? 'o' : 'i'}`, rovinati: n, corre: true });
const DOPO: Tappa = { titolo: 'Da fare', sotto: 'sul PC nuovo' }, FERMO: Tappa = { titolo: 'Aspetta il controllo', sotto: 'parte quando i file sono tutti uguali', breve: 'fermo' }, FATTA: Tappa = { tono: 'ok', titolo: 'Già fatta', parte: 1 };

type Racconto = [frase: string, perche: string, misura: string, ...tappe: Tappa[]];

function laCopia({ fase, verifica, cartella, trovati, avanzamento: a, avvisi, esito: e, errore }: StatoCopia): Racconto {
  const letto: Tappa = { tono: 'ok', titolo: 'Letto tutto', sotto: `${nFile(trovati)} trovati`, breve: nFile(trovati), parte: 1 }, dove = cartella ? `Nella cartella ${cartella}.` : '';
  if (fase === 'analisi') return ['Leggo le cartelle scelte.', 'Il disco del PC si apre solo in lettura.', '', { tono: 'attesa', titolo: 'Conto i file', sotto: trovati ? `${thousands(trovati)} finora` : 'apro le cartelle scelte', corre: true }, {}, {}, FERMO];
  if (fase === 'conferma') return ['Prima di copiare c’è una domanda.', 'Rispondi qui sotto: finché non lo fai non copio niente.', dove, letto, { tono: 'attenzione', titolo: 'Aspetta una risposta', sotto: bello(avvisi?.[0]?.titolo ?? ''), breve: 'ferma' }, {}, FERMO];
  if (fase === 'copia') return ['Sto copiando i file.', `${manca(a)}Non staccare l’unità.`, dove, letto, va('Sto copiando', a, 'preparo le cartelle'), {}, FERMO];
  const unita: Tappa = { tono: 'ok', titolo: `È sull’unità ${cartella.slice(0, 2)}`, parte: 1 };
  if (fase === 'verifica') return ['Rileggo la copia.', `${manca(a)}${verifica === 'completa' ? 'Ogni file si rilegge dall’unità e si confronta con l’originale.' : 'Guardo che i file ci siano tutti, con la dimensione giusta.'}`, dove, letto, unita, va('Rileggo i file', a, 'comincio adesso'), FERMO];
  if (!e) return ['La copia non è partita.', bello(errore ?? ''), '', trovati ? letto : {}, { tono: 'attenzione', titolo: 'Non è partita', sotto: 'leggi il motivo', perche: bello(errore ?? ''), breve: 'ferma' }, {}, FERMO];

  const suoi = (id: string) => e.gruppi.filter((g) => g.causa.id === id).reduce((n, g) => n + g.file, 0), rotti = suoi('verifica'), fuori = e.nonCopiati - rotti, dentro = e.copiati + e.giaPresenti;
  const chiuse = e.gruppi.filter((g) => g.cartelle), n = chiuse.reduce((t, g) => t + (g.cartelle ?? 0), 0), persi = e.gruppi.find((g) => g.file && g.causa.id !== 'verifica' && g.causa.gravita === 'errore');
  const rotta = e.stato === 'interrotta' || e.stato === 'incompleta', aMeta = rotta && fuori > 0;
  const lettura = n ? { ...letto, tono: 'attenzione' as const, titolo: n === 1 ? 'Una cartella non si apre' : `${n} cartelle non si aprono`, sotto: bello(chiuse[0].causa.titolo) } : letto;
  const copia: Tappa =
    aMeta ? { tono: 'problema', titolo: 'Si è fermata', sotto: fuori === 1 ? 'manca 1 file' : `mancano ${nFile(fuori)}`, breve: 'interrotta', parte: dentro / (dentro + fuori) }
    : { ...unita, sotto: quantita({ file: dentro, byte: e.byte }), breve: sizeText(e.byte), ...(fuori > 0 && { tono: 'attenzione', titolo: fuori === 1 ? '1 file è rimasto fuori' : `${nFile(fuori)} sono rimasti fuori`, sotto: bello(persi?.causa.titolo ?? ''), breve: `${thousands(fuori)} fuori` }) };
  const controllo: Tappa =
    aMeta ? { titolo: 'Non fatto', sotto: 'la copia si è fermata prima' }
    : rotti ? rovinati(rotti)
    : rotta ? { tono: 'attenzione', titolo: 'Da finire', sotto: 'si è fermato prima della fine', breve: 'a metà' }
    : { tono: 'ok', corre: true, ...(verifica === 'completa' ? { titolo: 'Tutti uguali', sotto: `${nFile(dentro)} riletti e confrontati`, breve: 'tutti uguali' } : { titolo: 'Ci sono tutti', sotto: 'presenza e dimensione controllate', breve: 'ci sono' }) };
  // Quello che è rimasto fuori senza essere un errore, come lo scrive l'agente. Le cartelle stanno su un altro disco del PC: svuotandolo si perdono.
  const fuoriCopia = e.note.map((x) => bello(x.titolo)).filter((x) => / non copiat[aeio]/.test(x)).map((x) => x.replace(/ non copiat[aeio]/, '')), cartelle = fuoriCopia.some((x) => /cartell/.test(x)), fuoriDetto = fuoriCopia.length ? `Fuori dalla copia: ${elenco(fuoriCopia)}.` : '';
  if (cartelle && copia.tono === 'ok') Object.assign(copia, { tono: 'attenzione', titolo: 'Non c’è tutto', sotto: elenco(fuoriCopia) });
  copia.misura = `Copiati ${thousands(e.copiati)}, già presenti ${thousands(e.giaPresenti)}, esclusi ${thousands(e.esclusi)}, solo online ${thousands(e.soloOnline)}.`;
  const tappe = [lettura, copia, controllo, rotta ? { ...FERMO, titolo: 'Aspetta la copia', sotto: 'prima va finita' } : { tono: 'ok' as const, titolo: 'Pronto per il PC nuovo', sotto: 'niente viene sostituito', breve: 'pronto' }];
  if (e.stato !== 'ok' && e.stato !== 'note') return [`${bello(e.titolo)}.`, bello(e.sotto || e.testo.replace(/^[^:]*: /, '')), dove, ...tappe];
  if (dentro && cartelle) return ['La copia è buona, ma non c’è tutto.', `${fuoriDetto} Prima di svuotare il PC vecchio guarda qui sotto.`, dove, ...tappe];
  return dentro
    ? ['La copia è buona.', `${verifica === 'completa' ? `${nFile(dentro)} uguali agli originali.` : `${nFile(dentro)} copiati.`}${fuoriDetto && ` ${fuoriDetto}`} Puoi portarli sul PC nuovo.${e.stato === 'note' && !fuoriDetto ? ' Nel rapporto ci sono delle note.' : ''}`, dove, ...tappe]
    : ['Non c’era niente da copiare.', bello(e.sotto), dove, lettura, {}, {}, DOPO];
}

function ilRitorno({ fase, avanzamento: a, esito: e, errore }: StatoRitorno): Racconto {
  const prime: Tappa[] = [{ ...FATTA, sotto: 'sul PC vecchio' }, { ...FATTA, sotto: 'è quella che torna qui' }];
  if (fase === 'controllo') return ['Rileggo la copia.', 'Prima di scrivere guardo la copia e le cartelle di questo PC.', '', ...prime, { tono: 'attesa', titolo: 'Rileggo la copia', sotto: 'e le cartelle di questo PC', corre: true }, FERMO];
  const letta: Tappa = { tono: 'ok', titolo: 'La copia si legge', sotto: 'i file si possono rimettere', corre: true };
  if (fase === 'scrittura') return ['Rimetto i file al loro posto.', `${manca(a)}Non staccare l’unità con la copia.`, '', ...prime, letta, va('Stanno tornando', a, 'preparo le cartelle')];
  if (!e) return ['Il ritorno non è partito.', bello(errore ?? ''), '', ...prime, {}, { tono: 'attenzione', titolo: 'Non è partito', sotto: 'leggi il motivo', perche: bello(errore ?? ''), breve: 'fermo' }];
  const { creato = 0, rinominato = 0, presente = 0, rovinato = 0, errore: persi = 0, interrotto = 0 } = e.conteggi, messi = creato + rinominato, parte = e.daParte, tutti = parte > 0 && parte === messi + presente, causa = e.gruppi.find((g) => g.file && g.causa.gravita === 'errore');
  const quanti = `${nFile(messi)} rimess${messi === 1 ? 'o' : 'i'}${presente ? `, ${thousands(presente)} c’era${presente === 1 ? '' : 'no'} già` : ''}`;
  const ritorno: Tappa =
    e.testo === 'INTERROTTO' ? { tono: 'problema', titolo: 'Si è fermato', sotto: interrotto === 1 ? 'manca 1 file' : `mancano ${nFile(interrotto)}`, breve: 'interrotto', parte: messi / (messi + interrotto || 1) }
    : persi ? { tono: 'attenzione', titolo: persi === 1 ? '1 file non è tornato' : `${nFile(persi)} non sono tornati`, sotto: bello(causa?.causa.titolo ?? quanti), breve: `${thousands(persi)} fuori`, parte: 1 }
    : { tono: 'ok', titolo: tutti ? 'Sono da parte' : parte ? 'Sono tornati' : 'Sono al loro posto', sotto: tutti ? 'in «Dati dal PC vecchio»' : `${quanti}${parte ? `, ${thousands(parte)} da parte` : ''}`, breve: nFile(messi), parte: 1 };
  const tappe = [...prime, rovinato ? rovinati(rovinato) : letta, ritorno];
  if (e.testo === 'COMPLETATO' && tutti) return ['I file sono in «Dati dal PC vecchio».', 'Su questo PC non hanno un posto loro: li trovi tutti in quella cartella. I file del PC nuovo non sono stati toccati.', '', ...tappe];
  if (e.testo === 'COMPLETATO' && parte) return ['I file sono tornati, ma non tutti al loro posto.', `${quanti}. ${nFile(parte)} su questo PC non ${parte === 1 ? 'ha un posto suo: è' : 'hanno un posto loro: sono'} in «Dati dal PC vecchio».`, '', ...tappe];
  if (e.testo === 'COMPLETATO') return ['I file sono tornati al loro posto.', `${quanti.charAt(0).toUpperCase() + quanti.slice(1)}. Quelli del PC nuovo non sono stati toccati.`, '', ...tappe];
  return e.testo === 'INTERROTTO'
    ? ['Il ritorno si è fermato.', bello(errore ?? 'I file già rimessi restano dove sono: rifacendo il ritorno si saltano.'), '', ...tappe]
    : ['Qualche file non è tornato.', `${quanti}. L’elenco degli altri è qui sotto.`, '', ...tappe];
}

/** Su MEGA va una copia già fatta: la seconda stella è il viaggio, la terza la rilettura da lì. */
function versoMega({ fase, dove, avanzamento: a, esito: e }: StatoMega): Racconto {
  const letta: Tappa = { tono: 'ok', titolo: 'La copia si legge', sotto: e ? quantita(e.copia) : 'aperta solo in lettura', parte: 1 }, su: Tappa = { tono: 'ok', titolo: 'È su MEGA', sotto: e ? quantita(e.copia) : '', breve: 'su MEGA', parte: 1 }, qui = dove ? `Su MEGA, in ${dove}.` : '';
  if (!e) {
    const dico = 'I file partono cifrati, e quelli che ci sono già non si rispediscono.';
    if (fase === 'analisi' || fase === 'finita') return ['Mando la copia su MEGA.', dico, qui, { tono: 'attesa', titolo: 'Confronto i file', sotto: 'con quelli già su MEGA', corre: true }, {}, {}, DOPO];
    if (fase === 'controllo') return ['Mando la copia su MEGA.', 'Ogni file deve risultare su MEGA con la sua dimensione, poi ne riscarico alcuni e li confronto.', qui, letta, su, { tono: 'attesa', titolo: 'Rileggo da MEGA', sotto: 'e confronto con l’originale', corre: true }, DOPO];
    return ['Mando la copia su MEGA.', `${manca(a)}${dico}`, qui, letta, va('Va su MEGA', fase === 'caricamento' ? a : undefined, fase === 'prova' ? 'prima una prova di andata e ritorno' : 'creo le cartelle'), {}, DOPO];
  }
  const fuori = e.nonCaricati.file, fermo = e.testo === 'INTERROTTO' || e.testo === 'NON AVVIATO', male = e.testo === 'COMPLETATO CON ERRORI';
  const copia: Tappa =
    fermo ? { tono: e.testo === 'INTERROTTO' ? 'problema' : 'attenzione', titolo: e.testo === 'INTERROTTO' ? 'Si è fermata' : 'Non è partita', sotto: 'leggi il motivo', perche: bello(e.sotto), breve: 'ferma', parte: e.copia.byte ? (e.caricati.byte + e.giaPresenti.byte) / e.copia.byte : 0 }
    : fuori ? { ...su, tono: 'attenzione', titolo: fuori === 1 ? '1 file è rimasto fuori' : `${nFile(fuori)} sono rimasti fuori`, breve: `${thousands(fuori)} fuori` }
    : su;
  // I due controlli come li scrive l'agente; del file rovinato mette il nome, che qui non si dice.
  const no = /^NON riuscita: (?:([\d.]+ file riletti .*)$)?/.exec(e.campione), spariti = / non risulta(no)? /.test(e.controllo), riletti = /^riuscita: (.*)$/.exec(e.campione)?.[1];
  const controllo: Tappa =
    fermo ? {}
    : no || spariti ? { tono: 'attenzione', titolo: 'Non torna', sotto: bello(no ? no[1] ?? 'un file riletto da MEGA è diverso dall\'originale' : e.controllo), breve: 'da vedere', corre: true }
    : !e.controllo || (male && !fuori) ? { tono: 'attenzione', titolo: 'C’è qualcosa da vedere', sotto: 'i motivi sono qui sotto', breve: 'da vedere', corre: true }
    : { tono: 'ok', titolo: 'Torna tutto', sotto: bello(riletti ?? e.controllo), breve: 'torna', corre: true };
  return [`${bello(e.titolo)}.`, bello(e.sotto), qui, letta, copia, controllo, DOPO];
}

/** Lettura, copia, controllo, ritorno: a che punto è il lavoro in corso, o com'è finito l'ultimo. */
export function quadroTrasferimento(info: InfoTrasferimento | null, errore = ''): Quadro {
  const l = info?.lavoro;
  const [frase, perche, misura, ...tappe]: Racconto =
    l ? (l.tipo === 'copia' ? laCopia(l.stato) : l.tipo === 'ritorno' ? ilRitorno(l.stato) : versoMega(l.stato))
    : info ? ['Sei sul PC vecchio o su quello nuovo?', 'Sul vecchio si fa la copia, su una penna o un disco. Sul nuovo i file tornano nelle loro cartelle, senza toccare quelli che ci sono già.', `Questo PC è ${info.pc}${info.amministratore ? ', e Polaris è aperto come amministratore' : ''}.`, { titolo: 'Da fare', sotto: 'il disco si apre solo in lettura' }, { titolo: 'Da fare', sotto: 'su una penna o un disco' }, { titolo: 'Da fare', sotto: 'ogni file si rilegge' }, DOPO]
    : errore ? ['Il trasferimento non si apre.', bello(errore), '', ...POSTI_TRASFERIMENTO.map(() => ({ titolo: 'Non si legge', sotto: 'leggi il motivo', perche: bello(errore) }))]
    : ['Leggo le cartelle del PC.', 'Un momento.', '', ...POSTI_TRASFERIMENTO.map(() => ({ tono: 'attesa' as const, titolo: 'Un momento' }))];
  return {
    frase, perche, misura, fare: '',
    stelle: POSTI_TRASFERIMENTO.map(([id, nome, che], i) => {
      const { parte = 0, corre = false, rovinati: male, ...p } = tappe[i] ?? {};
      return { ...SPENTA, id, nome, che, titolo: 'Dopo', disegno: { tipo: 'convoglio', fase: i as 0 | 1 | 2 | 3, parte, corre, ...(male && { male }) }, ...p };
    }),
  };
}
