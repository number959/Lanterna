import { METRICS, type Analysis, type Finding, type PlanItem, type Scan } from '../../engine';
import { PER_STRADA, percentile, SERIE, type MonitorEvent, type MonitorSession, type Serie } from '../monitor';
import { cl } from './lib';
import { fraseIntera, valoreBreve } from './frasi';
import { bello, conta, corto, DI_TONO, gradino, misura, paginaDi, passo, primo, quadro, quadroVuoto, scala, scalaDi, stellaDi, type Quadro, type Stella } from './stelle';

// Le quattro stelle delle pagine che non vengono dai giudizi: il piano, il monitor, la guida, l'inventario, il trasferimento.
// Anche qui solo conti: niente che Polaris non sappia già.

/** Quattro posti senza stella, e perché. */
const vuoto = (frase: string, perche: string): Quadro => ({ ...quadroVuoto(), frase, perche });
const PAROLE = ['', 'Una', 'Due', 'Tre', 'Quattro', 'Cinque', 'Sei', 'Sette', 'Otto', 'Nove'];

// ---- Piano d'azione --------------------------------------------------------------------------------------------------------------
/** Il piano si fa a quattro azioni per volta: qual è il gruppo da fare. Quando le quattro sono fatte arrivano le altre. */
export function gruppoDelPiano(plan: readonly PlanItem[], fatti: readonly string[]): number {
  const i = plan.findIndex((p) => fatti.indexOf(p.action.id) < 0);
  return Math.floor((i < 0 ? Math.max(0, plan.length - 1) : i) / 4);
}

/** Le quattro azioni di un gruppo. `fatti`: quelle che il tecnico ha segnato come fatte; che lo siano davvero lo dice la prossima analisi. */
export function quadroPiano(a: Analysis | null, fatti: readonly string[], gruppo: number, attesa = false): Quadro {
  if (!a) return attesa ? vuoto('Il piano arriva con l’analisi.', 'Prima finisco di misurare, poi ti dico da dove cominciare.') : vuoto('Non c’è ancora un piano.', 'Nasce dall’analisi: falla partire da qui sotto.');
  const stelle = quadroVuoto().stelle.map((posto, i): Stella => {
    const n = gruppo * 4 + i, p = a.plan[n];
    if (!p) return posto;
    const suoi = a.findings.filter((f) => p.findings.indexOf(f.id) >= 0), q = primo(suoi) ?? suoi[0], altri = suoi.filter((f) => f !== q), fatto = fatti.indexOf(p.action.id) >= 0;
    return {
      id: p.action.id, nome: `${n + 1}. ${stellaDi(q)[2]}`, titolo: bello(p.action.title), perche: bello(p.action.why), giudizi: [q, ...altri],
      tono: fatto ? 'ok' : DI_TONO[p.severity] ?? 'ok', breve: fatto ? 'fatto' : '', sotto: fatto ? 'Segnato da te: rifai l’analisi per la conferma.' : `${fraseIntera(q)}.`,
      misura: `${misura(q)} Impatto ${p.action.impact}, difficoltà ${p.action.effort}.`,
      che: altri.length ? 'Attorno al guasto ci sono le altre cose che si sistemano con la stessa azione.' : 'Al centro c’è il guasto: quando lo segni come fatto, la stella guarisce.',
      disegno: { tipo: 'catena', seguito: altri.map((f) => corto(f.title)) },
    };
  });
  const da = a.plan.filter((p) => fatti.indexOf(p.action.id) < 0), gia = a.plan.length - da.length, di = (s: string) => da.filter((p) => p.severity === s).length;
  if (!da.length) return { stelle, misura: '', fare: '', ...(gia ? { frase: 'Non c’è più niente da fare.', perche: 'Rifai l’analisi per esserne sicuro.' } : { frase: 'Non c’è niente da sistemare.', perche: 'L’analisi non ha trovato niente da correggere.' }) };
  const pesi = [conta(di('crit'), 'grave', 'gravi'), conta(di('warn'), 'da migliorare', 'da migliorare'), conta(di('info'), 'consiglio', 'consigli')].filter((x) => x.charAt(0) !== '0');
  return {
    stelle, fare: '', frase: `${PAROLE[da.length] ?? da.length} ${da.length === 1 ? 'cosa' : 'cose'} da sistemare.`,
    perche: `${da.length > 4 ? 'Queste sono le prime, in ordine' : da.length > 1 ? 'In quest’ordine' : 'È qui sotto'}: quando ne finisci una, la sua stella guarisce.`,
    misura: `${pesi.join(', ')}.${gia ? ` Segnate come fatte: ${gia}.` : ''}`,
  };
}

// ---- Monitor ---------------------------------------------------------------------------------------------------------------------
type Guaio = 'giu' | 'perde' | 'piano';
/** Le quattro linee: che cosa sono, con che soglie si giudicano, che cosa si dice quando non vanno. */
const LINEE: Record<Serie, { nome: string; soglie: string; e: string; verso: string; ignoto?: string } & Record<Guaio, string>> = {
  inet: { nome: 'Sito', soglie: 'net.latency', e: 'Un sito fuori dalla tua rete, 1.1.1.1. La sua risposta passa da tutto il resto: qui si sente ogni guasto.', verso: 'il sito', giu: 'Il sito non risponde.', perde: 'Il sito ogni tanto non risponde.', piano: 'Il sito risponde piano.' },
  dns: { nome: 'Nomi (DNS)', soglie: 'dns.time', e: 'Chi traduce i nomi dei siti in indirizzi. Se è lento, ogni pagina parte in ritardo.', verso: 'i nomi', giu: 'I nomi non rispondono.', perde: 'I nomi ogni tanto non rispondono.', piano: 'I nomi rispondono piano.', ignoto: 'Nell’ultima analisi nessun DNS di questo PC ha risposto.' },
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
  const adesso = Object.fromEntries(SERIE.map((k) => [k, recente(valori[k])])) as Record<Serie, number | undefined>;
  const passa = valori.inet.slice(-3).some((v) => v !== null), nelMinuto = (k: Serie) => valori[k].slice(-60).filter((v) => v === null).length;
  const buchi = (k: Serie) => riepilogo[k].events.filter((e) => e.kind === 'outage' && (PER_STRADA.indexOf(k) < 0 || riepilogo.inet.events.some((s) => s.kind === 'outage' && insieme(s, e))));
  const guai: Partial<Record<Serie, Guaio>> = {};

  const linea = (k: Serie): Stella => {
    const L = LINEE[k], v = valori[k], q = riepilogo[k].stats, n = v.length - q.lost, ms = adesso[k], strada = PER_STRADA.indexOf(k) >= 0;
    const s: Stella = { id: k, nome: L.nome, tono: 'niente', titolo: 'Fermo', sotto: '', breve: '', perche: L.e, misura: '', che: '', disegno: null, giudizi: [] };
    if (!v.length) return samples.length && L.ignoto ? { ...s, titolo: 'Non so qual è', perche: L.ignoto } : running ? { ...s, tono: 'attesa', titolo: 'In ascolto' } : s;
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
  const letti = SERIE.filter((k) => adesso[k] !== undefined).map((k, i) => `${{ gw: 'router', op: 'operatore', dns: 'DNS', inet: 'sito' }[k]} ${cifra(adesso[k]!)}${i ? '' : ' ms'}`).join(', '), persi = riepilogo.inet.stats.lostPct;
  const conti = `${letti && `${letti.charAt(0).toUpperCase()}${letti.slice(1)}. `}Verso il sito persi ${(persi > 0 && persi < 10 ? persi.toFixed(1) : `${Math.round(persi)}`).replace('.', ',')} %.`;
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
  return di('Tutto risponde come al solito.', !ultimo ? (da < 10 ? 'Sto imparando come va di solito.' : `In ${tempo(da)} nessun buco.`) : tutti.length > 1 ? `Ci sono stati ${tutti.length} buchi: l’ultimo ${buco}.` : `C’è stato solo un buco ${buco}.`, conti);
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
    stelle: modi.map((x, i) => ({ id: MODI[i][0], nome: MODI[i][0], tono: 'ok', titolo: '', sotto: MODI[i][1], breve: '', perche: '', misura: '', che: MODI[i][2], giudizi: [q], disegno: { tipo: 'righe', livello: i as 0 | 1 | 2 | 3 }, ...x })),
    frase: 'La stessa cosa, detta in quattro modi.', perche: 'Dalla misura alle parole semplici. Apri la stella giusta per chi hai davanti.', misura: 'Ogni valore di Polaris ha la sua spiegazione qui.', fare: '',
  };
}
