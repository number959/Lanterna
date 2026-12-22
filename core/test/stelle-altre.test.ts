import { describe, expect, it } from 'vitest';
import { analyze, type Analysis, type Scan } from '../src/engine';
import { clinicScan } from '../src/demo/clinic';
import { demoScan } from '../src/demo/sample';
import { bello, corto, gradino } from '../src/ui/cielo/stelle';
import type { ReteInventario, RigaInv, StatoInventario } from '../src/ui/api';
import { gruppoDelPiano, quadroGuida, quadroInventario, quadroMonitor, quadroPiano } from '../src/ui/cielo/stelle-altre';
import { monitorCsv, SERIE, summarize, type MonitorSample, type Riepilogo } from '../src/ui/monitor';

const CASI: [string, Scan, Analysis][] = [['Casa', demoScan, analyze(demoScan)], ['Clinica', clinicScan, analyze(clinicScan)]];
const TONI = { crit: 'problema', warn: 'attenzione', info: 'ok' } as Record<string, string>;

describe('Piano d’azione', () => {
  it.each(CASI)('%s: le quattro stelle sono le prime quattro azioni, nell’ordine del motore, con quello che sistemano', (_n, _s, a) => {
    const q = quadroPiano(a, [], 0);
    expect(q.stelle).toHaveLength(4);
    q.stelle.forEach((x, i) => {
      const p = a.plan[i];
      expect(x.id).toBe(p.action.id);
      expect(x.nome).toMatch(new RegExp(`^${i + 1}\\. \\S`));
      expect(x.titolo).toBe(bello(p.action.title));
      expect(x.tono).toBe(TONI[p.severity]);
      expect(x.giudizi.map((f) => f.id).sort()).toEqual([...p.findings].sort());
      expect(x.disegno).toEqual({ tipo: 'catena', seguito: x.giudizi.slice(1).map((f) => corto(f.title)) });
      expect(x.sotto).not.toBe('');
      expect(x.perche).toContain(bello(p.action.why).slice(0, 40));
      expect(x.breve).toBe('');
    });
    expect(q.frase).toBe(`${a.plan.length} cose da sistemare.`);
    expect(JSON.stringify(q)).not.toMatch(/undefined|NaN/);
  });

  it('i nomi attorno al guasto si leggono anche in fila', () => {
    expect(['Stanza · Bagno', 'Stabilità verso Internet (jitter)', 'Spazio libero (C:, Windows)', 'Firma dei programmi'].map(corto)).toEqual(['Stanza Bagno', 'Stabilità verso Internet', 'Spazio libero', 'Firma dei programmi']);
  });

  it('segnata come fatta la stella guarisce, e resta scritto che lo ha detto il tecnico', () => {
    const [, , a] = CASI[0], ids = a.plan.map((p) => p.action.id), q = quadroPiano(a, [ids[1]], 0);
    expect(q.stelle.map((x) => x.id)).toEqual(ids.slice(0, 4));
    expect(q.stelle[1]).toMatchObject({ tono: 'ok', breve: 'fatto', sotto: 'Segnato da te: rifai l’analisi per la conferma.' });
    expect(q.stelle[0].tono).toBe('problema');
    expect(q.frase).toBe(`${a.plan.length - 1} cose da sistemare.`);
    expect(q.misura).toContain('Segnate come fatte: 1');
  });

  it('finite le quattro arrivano le altre, con il loro numero; tolta una spunta si torna indietro', () => {
    const [, , a] = CASI[0], ids = a.plan.map((p) => p.action.id);
    expect(gruppoDelPiano(a.plan, [])).toBe(0);
    expect(gruppoDelPiano(a.plan, ids.slice(0, 3))).toBe(0);
    expect(gruppoDelPiano(a.plan, ids.slice(0, 4))).toBe(1);
    expect(gruppoDelPiano(a.plan, ids.slice(0, 9))).toBe(2);
    expect(gruppoDelPiano(a.plan, ids.slice(1, 9))).toBe(0);
    expect(gruppoDelPiano(a.plan, ids)).toBe(Math.floor((ids.length - 1) / 4));
    expect(gruppoDelPiano([], [])).toBe(0);
    const q = quadroPiano(a, ids.slice(0, 4), 1);
    expect(q.stelle.map((x) => x.id)).toEqual(ids.slice(4, 8));
    expect(q.stelle[0].nome).toMatch(/^5\. /);
  });

  it('meno di quattro azioni lasciano posti vuoti; finite tutte, o senza niente da fare, lo dice', () => {
    const [, , a] = CASI[1], due = { ...a, plan: a.plan.slice(0, 2) }, ids = due.plan.map((p) => p.action.id);
    const q = quadroPiano(due, [], 0);
    expect(q.stelle.map((x) => !!x.vuota)).toEqual([false, false, true, true]);
    expect(q.frase).toBe('Due cose da sistemare.');
    expect(quadroPiano({ ...a, plan: a.plan.slice(0, 1) }, [], 0).frase).toBe('Una cosa da sistemare.');
    expect(quadroPiano(due, ids, 0)).toMatchObject({ frase: 'Non c’è più niente da fare.', perche: 'Rifai l’analisi per esserne sicuro.' });
    expect(quadroPiano({ ...a, plan: [] }, [], 0)).toMatchObject({ frase: 'Non c’è niente da sistemare.', perche: 'L’analisi non ha trovato niente da correggere.' });
    expect(quadroPiano({ ...a, plan: [] }, [], 0).stelle.every((x) => x.vuota)).toBe(true);
  });

  it('prima dell’analisi e mentre misura il piano non c’è, e dice perché', () => {
    expect(quadroPiano(null, [], 0)).toMatchObject({ frase: 'Non c’è ancora un piano.' });
    expect(quadroPiano(null, [], 0, true)).toMatchObject({ frase: 'Il piano arriva con l’analisi.' });
    expect(quadroPiano(null, [], 0, true).stelle.every((x) => x.vuota)).toBe(true);
  });
});

const INIZIO = new Date(2026, 11, 22, 14, 0, 0).getTime();
/** Una sessione di n misure, una al secondo; `f` cambia quello che serve. */
const sessione = (n: number, f: (i: number) => Partial<MonitorSample> = () => ({})): MonitorSample[] => Array.from({ length: n }, (_, i) => ({ t: INIZIO + i * 1000, gw: 3, op: 14, dns: 22, inet: 30, ...f(i) }));
const guarda = (samples: MonitorSample[], o: { live?: boolean; running?: boolean } = {}) => {
  const q = quadroMonitor({ live: true, running: true, samples, riepilogo: Object.fromEntries(SERIE.map((k) => [k, summarize(samples, k)])) as Riepilogo, ...o });
  expect(JSON.stringify(q)).not.toMatch(/undefined|NaN|Infinity/);
  expect(q.stelle.map((x) => x.nome)).toEqual(['Sito', 'Nomi (DNS)', 'Operatore', 'Router']);
  // La scala dice la stessa cosa della stella.
  for (const x of q.stelle) if (x.scala) expect(gradino(x.scala, x.v!)[2], x.nome).toBe(x.tono);
  return q;
};
const NIENTE = { gw: null, op: null, dns: null, inet: null };

describe('Monitor', () => {
  it('fermo o appena partito non inventa niente', () => {
    const q = guarda([], { running: false });
    expect(q.frase).toBe('Il monitor è fermo.');
    expect(q.stelle.every((x) => x.tono === 'niente' && x.titolo === 'Fermo' && !x.disegno && !x.breve)).toBe(true);
    expect(guarda([]).stelle.every((x) => x.tono === 'attesa')).toBe(true);
    const primi = guarda(sessione(4));
    expect(primi.stelle[0]).toMatchObject({ tono: 'ok', titolo: 'Risponde', sotto: '30 millesimi', breve: '30 ms' });
    expect(primi.stelle[0].disegno).toMatchObject({ tipo: 'andamento', valori: [30, 30, 30, 30], base: undefined });
  });

  it('quando va tutto come al solito lo dice, con i numeri per il tecnico', () => {
    const q = guarda(sessione(120, (i) => ({ inet: 30 + (i % 3) })));
    expect(q).toMatchObject({ frase: 'Tutto risponde come al solito.', perche: 'In 2 minuti nessun buco.', misura: 'Router 3 ms, operatore 14, DNS 22, sito 31. Verso il sito persi 0 %.' });
    expect(q.stelle.every((x) => x.tono === 'ok' && x.titolo === 'Come al solito')).toBe(true);
    expect(q.stelle[0].sotto).toBe('31 millesimi, dentro la sua nuvola');
    const d = q.stelle[0].disegno as { valori: number[]; base: number; vario: number; scorre: number };
    expect(d.valori).toHaveLength(120);
    expect(d.base).toBe(31);
    // Windows misura a millesimi interi: sotto il millesimo non è una differenza.
    expect(d.vario).toBeGreaterThanOrEqual(1);
    expect(d.scorre).toBeGreaterThanOrEqual(0);
    expect(d.scorre).toBeLessThanOrEqual(1);
  });

  it('sparito il router spariscono tutti: si comincia da lui', () => {
    const q = guarda(sessione(120, (i) => (i >= 80 ? NIENTE : {})));
    expect(q.stelle.map((x) => x.tono)).toEqual(['problema', 'problema', 'problema', 'problema']);
    expect(q.stelle[3]).toMatchObject({ titolo: 'Non risponde', sotto: 'da 40 secondi', breve: '—' });
    expect(q.frase).toBe('Il router non risponde.');
    expect(q.perche).toContain('nella tua rete');
    // Risponde il router ma non il resto: è fuori.
    const fuori = guarda(sessione(120, (i) => (i >= 80 ? { op: null, dns: null, inet: null } : {})));
    expect(fuori.frase).toBe('L’operatore non risponde.');
    expect(fuori.perche).toContain('è fuori');
    expect(guarda(sessione(60, (i) => (i >= 50 ? { dns: null } : {}))).frase).toBe('I nomi non rispondono.');
  });

  it('un nodo che ignora le prove non è un guasto, se il sito risponde passando da lì', () => {
    for (const k of ['gw', 'op'] as const) {
      const q = guarda(sessione(90, () => ({ [k]: null }))), x = q.stelle.find((s) => s.id === k)!;
      expect(x, k).toMatchObject({ tono: 'niente', titolo: 'Non risponde alle prove', sotto: 'ma lascia passare tutto', breve: '' });
      expect(q.frase).toBe('Tutto risponde come al solito.');
      // Lo stesso per quelle che perde ogni tanto, o a cui risponde con calma.
      expect(guarda(sessione(90, (i) => ({ [k]: i % 5 ? 3 : null }))).stelle.find((s) => s.id === k)!.tono, k).toBe('ok');
      const calmo = guarda(sessione(90, () => ({ [k]: 200 }))).stelle.find((s) => s.id === k)!;
      expect(calmo).toMatchObject({ tono: 'ok', titolo: 'Risponde con calma', sotto: '200 millesimi, ma lascia passare tutto' });
      expect(calmo.scala).toBeUndefined();
    }
    // Il DNS invece non sta sulla strada del sito: se tace è un guasto.
    expect(guarda(sessione(90, () => ({ dns: null }))).stelle[1].tono).toBe('problema');
  });

  it('quello che l’analisi non conosce resta spento e dice perché', () => {
    const q = guarda(sessione(90, () => ({ op: undefined, gw: undefined })));
    expect(q.stelle[2]).toMatchObject({ tono: 'niente', titolo: 'Non so qual è', disegno: null });
    expect(q.stelle[3]).toMatchObject({ tono: 'niente', titolo: 'Non so qual è', disegno: null });
    expect(q.stelle[2].perche).not.toBe('');
    expect(q.frase).toBe('Tutto risponde come al solito.');
    expect(q.misura).toBe('DNS 22 ms, sito 30. Verso il sito persi 0 %.');
  });

  it('lento e perso si giudicano con le soglie del motore', () => {
    const lento = guarda(sessione(120, (i) => ({ inet: i >= 105 ? 120 : 30 })));
    expect(lento.stelle[0]).toMatchObject({ tono: 'problema', titolo: 'Risponde piano', breve: '120 ms', v: 120 });
    expect(lento).toMatchObject({ frase: 'Il sito risponde piano.', perche: 'Fin qui risponde tutto: il problema è più lontano.' });
    expect(guarda(sessione(120, () => ({ gw: 30, inet: 60 }))).frase).toBe('Il router risponde piano.');
    const perde = guarda(sessione(120, (i) => (i === 100 ? { inet: null } : {})));
    expect(perde.stelle[0]).toMatchObject({ tono: 'attenzione', titolo: 'Ogni tanto sparisce', sotto: '30 millesimi, persa 1 risposta nell’ultimo minuto' });
    expect(perde.frase).toBe('Il sito ogni tanto non risponde.');
    expect(guarda(sessione(120, (i) => (i > 80 && i % 10 === 0 ? { inet: null, gw: null } : {}))).stelle.map((x) => x.tono)).toEqual(['problema', 'ok', 'ok', 'problema']);
  });

  it('fuori dalla sua nuvola si vede, ma non è un guasto', () => {
    const q = guarda(sessione(120, (i) => ({ op: i >= 105 ? 28 : 8 })));
    expect(q.stelle[2]).toMatchObject({ tono: 'ok', titolo: 'Più lento del solito', sotto: '28 millesimi, di solito 8' });
  });

  it('un buco finito resta scritto: quando, quanto, verso chi; se ha preso tutti è uno solo', () => {
    const q = guarda(sessione(300, (i) => (i >= 60 && i < 100 ? NIENTE : {})));
    expect(q.stelle[3]).toMatchObject({ tono: 'ok', titolo: 'Ogni tanto sparisce', sotto: '3 millesimi, un buco alle 14:01' });
    expect(q.perche).toBe('C’è stato solo un buco alle 14:01, di 40 secondi, verso il router.');
    const due = guarda(sessione(400, (i) => (i >= 60 && i < 100 ? NIENTE : i >= 200 && i < 205 ? { dns: null } : {})));
    expect(due.perche).toBe('Ci sono stati 2 buchi: l’ultimo alle 14:03, di 5 secondi, verso i nomi.');
  });

  it('in pausa resta l’ultima misura, e senza l’agente si dice che è una simulazione', () => {
    expect(guarda(sessione(60), { running: false })).toMatchObject({ frase: 'Il monitor è in pausa.', perche: 'L’ultima misura è delle 14:00:59.' });
    expect(guarda(sessione(60), { live: false }).perche).toMatch(/^Sono valori simulati/);
  });

  it('nel CSV ogni misura ha la sua colonna; «perso» è scritto, quello che non si misura resta vuoto', () => {
    const [testa, prima] = monitorCsv(sessione(1, () => ({ gw: null, op: undefined, inet: 30.5 }))).slice(1).split('\r\n');
    expect(testa).toBe('ora;router_ms;operatore_ms;dns_ms;sito_ms');
    expect(prima).toBe('2026-12-22 14:00:00;perso;;22;30,5');
  });
});

describe('Guida', () => {
  it.each(CASI)('%s: la misura che sta peggio, detta in quattro modi diversi', (_n, s, a) => {
    const q = quadroGuida(s, a), [lab, tecnico, ufficio, cliente] = q.stelle, f = lab.giudizi[0];
    expect(q.stelle.map((x) => x.nome)).toEqual(['Laboratorio', 'Tecnico', 'Ufficio', 'Cliente']);
    expect(q.stelle.map((x) => x.disegno)).toEqual([0, 1, 2, 3].map((livello) => ({ tipo: 'righe', livello })));
    // La guida spiega, non giudica: le sue stelle sono sane.
    expect(q.stelle.map((x) => x.tono)).toEqual(['ok', 'ok', 'ok', 'ok']);
    // Tutti e quattro parlano dello stesso giudizio, il più grave tra quelli che hanno una scala.
    expect(new Set(q.stelle.map((x) => x.giudizi[0]))).toEqual(new Set([f]));
    expect(f.severity).toBe('crit');
    expect(new Set(q.stelle.map((x) => x.titolo)).size).toBe(4);
    expect(lab.titolo).toContain(bello(f.value));
    expect(tecnico.scala).toBeDefined();
    expect(tecnico.titolo).toContain(gradino(tecnico.scala!, tecnico.v!)[1]);
    // Il verdetto del motore, tutto: l'inizio fa da titolo e il resto sta dentro, senza ripeterlo.
    expect(`${ufficio.titolo}: ${ufficio.perche}`.toLowerCase()).toBe(bello(f.verdict).toLowerCase());
    expect(ufficio.azione?.titolo).toBe(bello(a.plan.find((p) => f.actions.includes(p.action.id))!.action.title));
    expect(cliente.perche + cliente.misura).toBe('');
    q.stelle.forEach((x) => expect(x.titolo.length).toBeLessThan(75));
    expect(q.frase).toBe('La stessa cosa, detta in quattro modi.');
    expect(JSON.stringify(q)).not.toMatch(/undefined|NaN/);
  });

  it('le parole di una misura vera', () => {
    expect(quadroGuida(CASI[0][1], CASI[0][2]).stelle.map((x) => x.titolo)).toEqual(['Pacchetti persi verso il router: 5,0 % (1/20)', '5,0 %, troppe', 'Nel tratto locale si è perso 1 pacchetto su 20', 'Si perdono molte risposte']);
  });

  it('se va tutto bene spiega una misura sana, senza parlare di guasti', () => {
    const [, s, a] = CASI[0], sani = a.findings.filter((f) => f.severity === 'ok'), q = quadroGuida(s, { ...a, findings: sani, plan: [] });
    expect(q.stelle[0].giudizi[0].severity).toBe('ok');
    expect(new Set(q.stelle.map((x) => x.titolo)).size).toBe(4);
    expect(q.stelle[2].azione).toBeUndefined();
    expect(q.stelle[3].titolo).toMatch(/ (va|sta) bene$/);
  });

  it('senza un’analisi non inventa un esempio, e la guida c’è lo stesso', () => {
    for (const q of [quadroGuida(null, null), quadroGuida(CASI[0][1], { ...CASI[0][2], findings: [] })]) {
      expect(q.stelle.every((x) => x.vuota)).toBe(true);
      expect(q.frase).toBe('Ogni valore ha la sua spiegazione.');
      expect(q.perche).not.toBe('');
    }
  });
});

describe('Inventario tecnico', () => {
  const pc = (id: string, stanza: string, p: Partial<RigaInv> = {}): RigaInv => ({ id, nome: id, stanza, utente: '', utenteRilevato: '', note: '', nomeComputer: id, produttore: '', modello: '', seriale: '', salvato: '2026-12-20T09:12:00', corrente: false, ...p });
  const PC = [pc('Reception', 'Ingresso'), pc('Cassa', 'Ingresso'), pc('Medico', 'Ambulatorio 2'), pc('Magazzino', '')];
  const nostro = [...PC.slice(0, 3), pc('Medico 2', 'Ambulatorio 2', { corrente: true })];
  const stato = (p: Partial<StatoInventario> = {}): StatoInventario => ({
    radice: 'E:\\Inventario', esiste: true, daScegliere: false, strutture: [], errore: '', pc: PC,
    scelta: { id: 's1', nome: 'Clinica Rossi', cartella: 'E:\\Inventario\\Clinica Rossi', pc: 4, aggiornato: '', salvato: '', errore: '' } as StatoInventario['scelta'],
    corrente: { analisi: '2026-12-22T08:30:00', lettura: 'pronta', errore: '', nonLetti: [], id: '', nome: '', salvato: '' },
    excel: { stato: 'aggiornato', file: 'E:\\Inventario\\Clinica Rossi\\Inventario.xlsx', quando: '2026-12-22T09:12:00', errore: '' },
    rete: { scansioni: 2, ultima: { salvato: '2026-12-20T10:15:00', nomeComputer: 'Medico' }, firma: 'f', firmaScansioni: 'f' }, ...p,
  });
  const rete = { scan: null, opzioni: {}, dispositivi: 41, reti: [], firma: 'f', firmaScansioni: 'f', postazioni: { Reception: { stato: 'visto', ip: '', come: '' }, Cassa: { stato: 'visto', ip: '', come: '' }, Medico: { stato: 'non visto', ip: '', come: '' } } } as unknown as ReteInventario;
  const SALVATO = { analisi: 'a', lettura: 'pronta' as const, errore: '', nonLetti: [], id: 'Medico 2', nome: 'Medico 2', salvato: '2026-12-22T09:12:00' };
  const quadro = (p: Partial<StatoInventario> = {}, o: Partial<Parameters<typeof quadroInventario>[0]> = {}) => quadroInventario({ agente: true, stato: stato(p), errore: '', rete, cambiate: 0, scansione: { fase: null, attesa: null }, ...o });

  it('questo PC, i PC salvati, la rete, il foglio: una stanza per ogni «Stanza» del foglio', () => {
    const q = quadro({ pc: nostro, corrente: SALVATO });
    expect(q.stelle.map((x) => x.nome)).toEqual(['Questo PC', 'PC salvati', 'In rete', 'Foglio Excel']);
    expect(q.stelle.map((x) => x.tono)).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(q.stelle[0]).toMatchObject({ titolo: 'Salvato', sotto: 'come «Medico 2», alle 09:12', disegno: { tipo: 'piano', stanze: [{ nome: 'Ingresso', pc: 2 }, { nome: 'Ambulatorio 2', pc: 2 }], qui: 1 } });
    expect(q.stelle[1]).toMatchObject({ titolo: 'Ce ne sono 4', sotto: 'in 2 stanze', breve: '4 PC' });
    expect((q.stelle[1].disegno as { qui?: number }).qui).toBeUndefined();
    expect(q.stelle[2]).toMatchObject({ titolo: 'Trovati 41 dispositivi', sotto: '2 scansioni, l’ultima il 20/12 alle 10:15', disegno: { tipo: 'orbite', centro: 'router', altri: [{ nome: 'Reception', spento: false }, { nome: 'Cassa', spento: false }, { nome: 'Medico', spento: true }, { nome: 'Medico 2', spento: true }] } });
    expect(q.stelle[3]).toMatchObject({ titolo: 'È aggiornato', sotto: 'alle 09:12', disegno: { tipo: 'righe', livello: 0 } });
    expect(q.frase).toBe('L’inventario è in ordine.');
    expect(q.perche).toBe('4 PC salvati in 2 stanze, e il foglio Excel è aggiornato.');
    expect(q.misura).toContain('Clinica Rossi');
  });

  it('chi non ha una stanza si conta, e non diventa una stanza', () => {
    expect(quadro().stelle[1]).toMatchObject({ sotto: 'in 2 stanze, 1 senza stanza', disegno: { stanze: [{ nome: 'Ingresso', pc: 2 }, { nome: 'Ambulatorio 2', pc: 1 }, { nome: '', pc: 1 }] } });
    expect(quadro({ pc: [pc('Solo', '')] }).stelle[1]).toMatchObject({ titolo: 'Ce n’è uno', sotto: 'senza stanza' });
  });

  it('si racconta quello che resta da fare: prima gli errori, poi le modifiche, poi il foglio, poi questo PC', () => {
    const errore = { ...stato().excel, stato: 'errore' as const, errore: 'disco pieno' }, aperto = { ...errore, stato: 'aperto' as const, errore: '' };
    expect(quadro().frase).toBe('Questo PC non è ancora salvato.');
    expect(quadro().stelle[0]).toMatchObject({ tono: 'attenzione', titolo: 'Da salvare' });
    expect(quadro({ excel: aperto }).frase).toBe('Il foglio Excel è aperto.');
    expect(quadro({ excel: aperto }).stelle[3].tono).toBe('attenzione');
    expect(quadro({ excel: aperto }, { cambiate: 2 }).frase).toBe('Ci sono nomi da salvare.');
    expect(quadro({}, { cambiate: 2 }).stelle[1]).toMatchObject({ tono: 'attenzione', titolo: 'Hai cambiato 2 righe' });
    const q = quadro({ excel: errore }, { cambiate: 2 });
    expect(q.frase).toBe('Il foglio Excel non è aggiornato.');
    expect(q.stelle[3]).toMatchObject({ tono: 'problema', sotto: 'disco pieno' });
    expect(quadro({ corrente: { ...stato().corrente, lettura: 'errore', errore: 'WMI non risponde' }, excel: errore }).frase).toBe('I dati di questo PC non si leggono.');
  });

  it('mentre lavora la stella aspetta, e la scansione finita aspetta un OK', () => {
    expect(quadro({ corrente: { ...stato().corrente, lettura: 'in corso' } }).stelle[0]).toMatchObject({ tono: 'attesa', titolo: 'Leggo i suoi dati' });
    expect(quadro({ excel: { ...stato().excel, stato: 'in corso' } }).stelle[3].tono).toBe('attesa');
    expect(quadro({}, { scansione: { fase: { phase: 'ping', done: 34, total: 254 }, attesa: null } }).stelle[2]).toMatchObject({ tono: 'attesa', titolo: 'Sto cercando', sotto: '34 indirizzi su 254' });
    const attesa = { anteprima: { dispositivi: 41 }, struttura: 's1' } as never;
    expect(quadro({}, { scansione: { fase: null, attesa } }).stelle[2]).toMatchObject({ tono: 'attenzione', titolo: 'Aspetta il tuo OK' });
    // Quella di un'altra struttura qui non vale.
    expect(quadro({}, { scansione: { fase: null, attesa: { ...(attesa as object), struttura: 's2' } as never } }).stelle[2].tono).toBe('ok');
  });

  it('niente ancora: stelle spente col motivo, mai un guasto', () => {
    const q = quadro({ pc: [], corrente: { ...stato().corrente, analisi: '' }, excel: { stato: 'nessuno', file: '', quando: '', errore: '' }, rete: { scansioni: 0, ultima: null, firma: '', firmaScansioni: '' } }, { rete: null });
    expect(q.stelle.map((x) => x.tono)).toEqual(['niente', 'niente', 'niente', 'niente']);
    expect(q.stelle.map((x) => x.titolo)).toEqual(['Da analizzare', 'Nessuno ancora', 'Da cercare', 'Non c’è ancora']);
    expect(q.frase).toBe('L’inventario è ancora vuoto.');
    q.stelle.forEach((x) => expect(x.sotto).not.toBe(''));
  });

  it('senza agente, senza stato, senza struttura: dice che cosa serve', () => {
    const tutti = [quadroInventario({ agente: false, stato: null, errore: '', rete: null, cambiate: 0, scansione: { fase: null, attesa: null } }), quadro({}, { stato: null }), quadro({}, { stato: null, errore: 'Polaris non risponde' }), quadro({ scelta: null }), quadro({ scelta: null, strutture: [stato().scelta!] })];
    expect(tutti.map((q) => q.frase)).toEqual(['L’inventario si fa dal PC.', 'Leggo l’inventario.', 'L’inventario non si legge.', 'Come si chiama la struttura?', 'Su quale struttura lavori?']);
    expect(tutti.map((q) => q.stelle[0].tono)).toEqual(['niente', 'attesa', 'niente', 'niente', 'niente']);
    expect(tutti[2].perche).toBe('Polaris non risponde');
    tutti.forEach((q) => expect(q.stelle.map((x) => x.nome)).toEqual(['Questo PC', 'PC salvati', 'In rete', 'Foglio Excel']));
  });

  it('mentre si rilegge la rete non dà il numero di prima', () => {
    const q = quadro({ rete: { ...stato().rete, scansioni: 3, firmaScansioni: 'nuova' } });
    expect(q.stelle[2]).toMatchObject({ titolo: 'La rete è salvata', sotto: '3 scansioni, l’ultima il 20/12 alle 10:15', disegno: null });
  });
});
