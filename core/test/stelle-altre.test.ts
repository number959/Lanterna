import { describe, expect, it } from 'vitest';
import { analyze, type Analysis, type Scan } from '../src/engine';
import { clinicScan } from '../src/demo/clinic';
import { demoScan } from '../src/demo/sample';
import { bello, corto, gradino } from '../src/ui/cielo/stelle';
import type { ReteInventario, RigaInv, StatoInventario } from '../src/ui/api';
import { fattiDi, fraseDoppi, gruppoDelPiano, quadroGuida, quadroInventario, quadroMonitor, quadroPiano, quadroTrasferimento } from '../src/ui/cielo/stelle-altre';
import type { Avanzamento, EsitoCopia, EsitoMega, EsitoRitorno, Gruppo, InfoTrasferimento, StatoCopia, StatoMega, StatoRitorno } from '../src/ui/trasferimento/tipi';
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
    // Si contano i guasti: i consigli sono a parte.
    expect(q.frase).toBe(`${a.plan.filter((p) => p.severity !== 'info').length} cose da sistemare.`);
    expect(JSON.stringify(q)).not.toMatch(/undefined|NaN/);
  });

  it.each(CASI)('%s: un consiglio dice il suo valore, mai la frase di un guasto', (_n, _s, a) => {
    const consigli = a.plan.map((p, i) => ({ p, x: quadroPiano(a, [], Math.floor(i / 4)).stelle[i % 4] })).filter(({ p }) => p.severity === 'info');
    expect(consigli.length).toBeGreaterThan(5);
    for (const { p, x } of consigli) {
      const f = x.giudizi[0];
      expect(x.sotto, p.action.id).toBe(`${bello(`${f.title}: ${f.value}`)}.`);
      expect(x.misura, p.action.id).toBe(`Impatto ${p.action.impact}, difficoltà ${p.action.effort}.`);
      expect(x.che, p.action.id).not.toContain('guasto');
    }
    const testo = JSON.stringify(consigli.map(({ x }) => x));
    for (const falso of ['non è riuscito', 'Manca il driver', 'stanno finendo', 'meno della metà', 'non ha i requisiti']) expect(testo).not.toContain(falso);
  });

  it('restati solo i consigli non conta più cose da sistemare, e nessuna stella deve guarire', () => {
    const [, , a] = CASI[0], guasti = a.plan.filter((p) => p.severity !== 'info').map((p) => p.action.id), n = a.plan.length - guasti.length;
    const q = quadroPiano(a, guasti, gruppoDelPiano(a.plan, guasti));
    expect(q).toMatchObject({ frase: `Restano ${n} consigli.`, perche: 'Di guasto non c’è più niente: sono cose che si possono fare meglio, con calma.', misura: `Segnate come fatte: ${guasti.length}.` });
    expect(quadroPiano({ ...a, plan: a.plan.filter((p) => p.severity === 'info').slice(0, 1) }, [], 0)).toMatchObject({ frase: 'Resta un consiglio.', perche: 'Di guasto non c’è niente: è una cosa che si può fare meglio, con calma.', misura: '' });
  });

  it('i nomi attorno al guasto si leggono anche in fila', () => {
    expect(['Stanza · Bagno', 'Stabilità verso Internet (jitter)', 'Spazio libero (C:, Windows)', 'Firma dei programmi'].map(corto)).toEqual(['Stanza Bagno', 'Stabilità verso Internet', 'Spazio libero', 'Firma dei programmi']);
  });

  it('«Fatto» vale per l’analisi in cui è stato segnato: se dopo la cosa c’è ancora, torna da fare', () => {
    const s = { analisi: '2026-12-22T10:00:00Z', fatti: ['a', 'b'] };
    expect(fattiDi(s, '2026-12-22T10:00:00Z')).toBe(s.fatti);
    expect(fattiDi(s, '2026-12-23T09:00:00Z')).toEqual([]);
    expect(fattiDi(null, '2026-12-23T09:00:00Z')).toEqual([]);
    // Le versioni di prima salvavano solo l'elenco, senza dire di quale analisi.
    expect(fattiDi(['a', 'b'] as never, '2026-12-23T09:00:00Z')).toEqual([]);
    // Sempre lo stesso elenco vuoto, o la pagina rifarebbe i conti a ogni disegno.
    expect(fattiDi(null, 'x')).toBe(fattiDi(s, 'x'));
  });

  it('segnata come fatta la stella guarisce, e resta scritto che lo ha detto il tecnico', () => {
    const [, , a] = CASI[0], ids = a.plan.map((p) => p.action.id), q = quadroPiano(a, [ids[1]], 0);
    expect(q.stelle.map((x) => x.id)).toEqual(ids.slice(0, 4));
    expect(q.stelle[1]).toMatchObject({ tono: 'ok', breve: 'fatto', sotto: 'Segnato da te: rifai l’analisi per la conferma.' });
    expect(q.stelle[0].tono).toBe('problema');
    expect(q.frase).toBe(`${a.plan.filter((p) => p.severity !== 'info').length - 1} cose da sistemare.`);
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
    // Com'è di solito non lo sa ancora: non può dire che risponde come al solito.
    expect(primi).toMatchObject({ frase: 'Tutto risponde.', perche: 'Sto imparando come va di solito.' });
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

  it('una linea che non si misura più si spegne, e non fa da testimone', () => {
    // Rete caduta e analisi rifatta: di router, operatore e nomi non si sa più chi misurare. Prima restava l'ultimo valore buono.
    const q = guarda(sessione(120, (i) => (i >= 60 ? { gw: undefined, op: undefined, dns: undefined, inet: null } : {})));
    expect(q.stelle.map((x) => x.tono)).toEqual(['problema', 'niente', 'niente', 'niente']);
    expect(q.stelle[3]).toMatchObject({ titolo: 'Non so qual è', perche: 'Lo trova l’analisi: falla partire e il monitor lo segue.', breve: '', disegno: null });
    expect(q.frase).toBe('Il sito non risponde.');
    expect(q.perche).not.toContain('risponde tutto');
    expect(q.misura).toBe('Verso il sito persi 50 %.');
    // Due misure saltate per caso non spengono niente.
    expect(guarda(sessione(60, (i) => (i >= 58 ? { gw: undefined } : {}))).stelle[3].tono).toBe('ok');
  });

  it('se è Polaris a non rispondere lo dice, e nessuna stella resta accesa', () => {
    const q = guarda(sessione(120, (i) => (i >= 100 ? { gw: undefined, op: undefined, dns: undefined, inet: undefined } : {})));
    expect(q.stelle.map((x) => x.tono)).toEqual(['niente', 'niente', 'niente', 'niente']);
    expect(q).toMatchObject({ frase: 'Polaris non risponde.', perche: 'Da qui non arrivano più misure: controlla che il programma sia ancora aperto.' });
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

  it('quanti PC sono di oggi, dopo le stanze', () => {
    const adesso = new Date(2026, 11, 20, 18), di = (pc: RigaInv[], quando = adesso) => quadroInventario({ agente: true, stato: stato({ pc, corrente: SALVATO }), errore: '', rete, cambiate: 0, scansione: { fase: null, attesa: null } }, quando).stelle[1];
    expect(di(nostro)).toMatchObject({ tono: 'ok', titolo: 'Ce ne sono 4', sotto: 'in 2 stanze, 4 salvati oggi' });
    expect(di([PC[0], pc('Medico', 'Ambulatorio 2', { salvato: '2026-12-19T23:59:59' })])).toMatchObject({ sotto: 'in 2 stanze, 1 salvato oggi' });
    expect(di(nostro, new Date(2026, 11, 21))).toMatchObject({ sotto: 'in 2 stanze' });
  });

  it('due postazioni con lo stesso nome: la stella lo segnala, dopo le modifiche da salvare e prima di «in ordine»', () => {
    const doppi = [pc('a', 'Ingresso', { nome: 'Reception' }), pc('b', 'Atrio', { nome: 'reception' }), pc('Medico 2', 'Ambulatorio 2')];
    const q = quadro({ pc: doppi, corrente: SALVATO });
    expect(q.stelle[1]).toMatchObject({ tono: 'attenzione', titolo: 'C’è un nome doppio', sotto: '«Reception»', breve: '3 PC' });
    expect(q.stelle[1].perche).toContain('Due postazioni si chiamano «Reception»: cambiane una.');
    expect([q.frase, q.perche]).toEqual(['C’è un nome doppio.', 'Due postazioni si chiamano «Reception»: cambiane una.']);
    const due = quadro({ pc: [...doppi, pc('c', '', { nome: 'Cassa' }), pc('d', '', { nome: 'Cassa' })], corrente: SALVATO });
    expect(due.stelle[1]).toMatchObject({ titolo: 'Ci sono 2 nomi doppi', sotto: '«Reception» e «Cassa»' });
    expect(due.frase).toBe('Ci sono nomi doppi.');
    // Prima viene quello che si può perdere, o che non è ancora salvato.
    expect(quadro({ pc: doppi, corrente: SALVATO }, { cambiate: 1 }).stelle[1]).toMatchObject({ titolo: 'Hai cambiato 1 riga', sotto: 'salva le modifiche nella tabella' });
    expect(quadro({ pc: doppi, corrente: SALVATO }, { cambiate: 1 }).frase).toBe('Ci sono nomi da salvare.');
    expect(quadro({ pc: doppi }).frase).toBe('Questo PC non è ancora salvato.');
  });

  it('la frase dei nomi doppi resta corta', () => {
    const gruppo = (nome: string, n: number) => Array.from({ length: n }, (_, i) => pc(nome + i, '', { nome }));
    expect(fraseDoppi([gruppo('Reception', 2)])).toBe('Due postazioni si chiamano «Reception»: cambiane una.');
    expect(fraseDoppi([gruppo('Ufficio', 3)])).toBe('Tre postazioni si chiamano «Ufficio»: cambiane due.');
    expect(fraseDoppi([gruppo('Ufficio', 12)])).toBe('12 postazioni si chiamano «Ufficio»: cambiane 11.');
    expect(fraseDoppi([gruppo('Reception', 2), gruppo('Cassa', 4)])).toBe('Due nomi sono usati da più postazioni: «Reception» e «Cassa».');
    expect(fraseDoppi(['A', 'B', 'C', 'D', 'E'].map((n) => gruppo(n, 2)))).toBe('Cinque nomi sono usati da più postazioni: «A», «B» e altri 3.');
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
    for (const s of tutti[2].stelle) expect(s.perche).toBe('Polaris non risponde');
    tutti.forEach((q) => expect(q.stelle.map((x) => x.nome)).toEqual(['Questo PC', 'PC salvati', 'In rete', 'Foglio Excel']));
  });

  it('mentre si rilegge la rete non dà il numero di prima', () => {
    const q = quadro({ rete: { ...stato().rete, scansioni: 3, firmaScansioni: 'nuova' } });
    expect(q.stelle[2]).toMatchObject({ titolo: 'La rete è salvata', sotto: '3 scansioni, l’ultima il 20/12 alle 10:15', disegno: null });
  });
});

describe('Trasferimento dati', () => {
  const quadro = (lavoro: InfoTrasferimento['lavoro']) => quadroTrasferimento({ amministratore: false, pc: 'PC-VECCHIO', riavvio: false, lavoro });
  const toni = (q: ReturnType<typeof quadro>) => q.stelle.map((x) => x.tono);
  const a = (fase: Avanzamento['fase'], byte: number): Avanzamento => ({ fase, file: 18_000, fileTotali: 48_210, byte, byteTotali: 112e9, corrente: 'C:\\Users\\mario\\Documenti\\tesi.docx', velocita: 94e6 });
  const gruppo = (id: string, titolo: string, p: Partial<Gruppo> = {}): Gruppo => ({ causa: { id, numero: 1, titolo, gravita: 'errore', perche: '', passi: [] }, file: 3, byte: 1, esempi: ['C:\\Users\\mario\\a.pst'], ...p });
  const COPIA: StatoCopia = { fase: 'finita', verifica: 'completa', cartella: 'E:\\SalvaDati_PC-VECCHIO_2026-12-22_1000', trovati: 48_210 };
  const copia = (p: Partial<StatoCopia>, inCorso = false) => quadro({ tipo: 'copia', inCorso, stato: { ...COPIA, ...p } });
  const esito = (p: Partial<EsitoCopia> = {}): EsitoCopia => ({ testo: 'COMPLETATA', titolo: 'Copia completata', sotto: '', stato: 'ok', copiati: 48_210, giaPresenti: 0, nonCopiati: 0, esclusi: 0, soloOnline: 0, byte: 112e9, gruppi: [], note: [], rapporto: '', ...p });

  it('senza un lavoro chiede da che parte sei, e le stelle sono da accendere', () => {
    const q = quadro(null);
    expect(q.stelle.map((x) => x.nome)).toEqual(['Lettura', 'Copia', 'Controllo', 'Ritorno']);
    expect(toni(q)).toEqual(['niente', 'niente', 'niente', 'niente']);
    expect(q.stelle.map((x) => x.disegno)).toEqual([0, 1, 2, 3].map((fase) => ({ tipo: 'convoglio', fase, parte: 0, corre: false })));
    expect(q.frase).toBe('Sei sul PC vecchio o su quello nuovo?');
    expect(q.misura).toContain('PC-VECCHIO');
  });

  it('la copia accende una stella alla volta, e il ritorno aspetta il controllo', () => {
    const legge = copia({ fase: 'analisi', trovati: 1200 }, true), scrive = copia({ fase: 'copia', avanzamento: a('copia', 42.56e9) }, true), rilegge = copia({ fase: 'verifica', avanzamento: a('verifica', 56e9) }, true);
    expect(toni(legge)).toEqual(['attesa', 'niente', 'niente', 'niente']);
    expect(legge.stelle[0]).toMatchObject({ titolo: 'Conto i file', sotto: '1.200 finora', disegno: { fase: 0, corre: true } });
    expect(toni(scrive)).toEqual(['ok', 'attesa', 'niente', 'niente']);
    expect(scrive.stelle[0]).toMatchObject({ titolo: 'Letto tutto', sotto: '48.210 file trovati' });
    expect(scrive.stelle[1]).toMatchObject({ titolo: 'Sto copiando', sotto: '42,6 GB di 112,0 GB, 94,0 MB al secondo', breve: '38 %', disegno: { fase: 1, parte: 0.38, corre: true } });
    expect(scrive.stelle[3]).toMatchObject({ titolo: 'Aspetta il controllo' });
    expect(scrive.perche).toContain('12 minuti');
    expect(toni(rilegge)).toEqual(['ok', 'ok', 'attesa', 'niente']);
    expect(rilegge.stelle[2]).toMatchObject({ breve: '50 %', disegno: { fase: 2, corre: true } });
    // La frase in alto si legge ad alta voce: non cambia a ogni secondo. E nessun file viene nominato.
    expect(copia({ fase: 'copia', avanzamento: a('copia', 43e9) }, true).frase).toBe(scrive.frase);
    expect(JSON.stringify([legge, scrive, rilegge])).not.toMatch(/tesi|undefined|NaN/);
  });

  it('finita bene: tutti uguali, e si può portare sul PC nuovo', () => {
    const q = copia({ esito: esito() });
    expect(toni(q)).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(q.stelle[1]).toMatchObject({ titolo: 'È sull’unità E:', sotto: '48.210 file, 112,0 GB', breve: '112,0 GB' });
    expect(q.stelle[2]).toMatchObject({ titolo: 'Tutti uguali', sotto: '48.210 file riletti e confrontati' });
    expect(q.stelle[3]).toMatchObject({ titolo: 'Pronto per il PC nuovo', sotto: 'niente viene sostituito', disegno: { fase: 3, parte: 0, corre: false } });
    expect(q.frase).toBe('La copia è buona.');
    // Il controllo rapido guarda solo che i file ci siano: «uguali» non lo dice.
    const rapida = copia({ verifica: 'rapida', esito: esito() });
    expect(rapida.stelle[2]).toMatchObject({ tono: 'ok', titolo: 'Ci sono tutti', sotto: 'presenza e dimensione controllate' });
    expect(JSON.stringify(rapida)).not.toMatch(/uguali/);
  });

  it('quello che è rimasto sul PC vecchio si dice subito, anche se la copia è buona', () => {
    // Le note come le scrive l'agente (copia/esito.go).
    const fuori = { titolo: '1 cartella dell\'utente non copiata', testo: '', voci: ['D:\\Documenti'] }, online = { titolo: '5.000 file solo online su OneDrive non copiati (12,3 GB)', testo: '' };
    const manca = copia({ esito: esito({ stato: 'note', titolo: 'Copia completata', soloOnline: 5000, note: [fuori, online] }) });
    expect(manca).toMatchObject({ frase: 'La copia è buona, ma non c’è tutto.', perche: 'Fuori dalla copia: 1 cartella dell’utente e 5.000 file solo online su OneDrive (12,3 GB). Prima di svuotare il PC vecchio guarda qui sotto.' });
    expect(toni(manca)).toEqual(['ok', 'attenzione', 'ok', 'ok']);
    expect(manca.stelle[1]).toMatchObject({ titolo: 'Non c’è tutto', sotto: '1 cartella dell’utente e 5.000 file solo online su OneDrive (12,3 GB)' });
    // I file che stanno solo su OneDrive non si perdono svuotando il PC: si dice, senza allarme.
    const nuvola = copia({ esito: esito({ stato: 'note', titolo: 'Copia completata', soloOnline: 5000, note: [online] }) });
    expect(nuvola).toMatchObject({ frase: 'La copia è buona.', perche: '48.210 file uguali agli originali. Fuori dalla copia: 5.000 file solo online su OneDrive (12,3 GB). Puoi portarli sul PC nuovo.' });
    expect(toni(nuvola)).toEqual(['ok', 'ok', 'ok', 'ok']);
    // Le altre note non tolgono niente dalla copia.
    const date = copia({ esito: esito({ stato: 'note', titolo: 'Copia completata', note: [{ titolo: '3 file con la data di modifica non conservata', testo: '' }] }) });
    expect(date).toMatchObject({ frase: 'La copia è buona.', perche: '48.210 file uguali agli originali. Puoi portarli sul PC nuovo. Nel rapporto ci sono delle note.' });
    expect(JSON.stringify([manca, nuvola, date])).not.toMatch(/Documenti|undefined/);
  });

  it('ogni guaio sta nella sua stella: cartelle chiuse, file rimasti fuori, file rovinati', () => {
    const q = copia({ esito: esito({ stato: 'avvisi', titolo: 'Copia completata, ma 4 file non copiati', sotto: '48.206 file sono nella copia.', copiati: 48_206, nonCopiati: 4, gruppi: [gruppo('accesso', 'Accesso negato', { file: 0, cartelle: 2 }), gruppo('in-uso', 'File aperti da un programma'), gruppo('verifica', 'Copia non identica all\'originale', { file: 1 })] }) });
    expect(toni(q)).toEqual(['attenzione', 'attenzione', 'attenzione', 'ok']);
    expect(q.stelle[0]).toMatchObject({ titolo: '2 cartelle non si aprono', sotto: 'Accesso negato' });
    expect(q.stelle[1]).toMatchObject({ titolo: '3 file sono rimasti fuori', sotto: 'File aperti da un programma', breve: '3 fuori' });
    expect(q.stelle[2]).toMatchObject({ titolo: 'Uno è rovinato', breve: '1 rovinato', disegno: { male: 1 } });
    expect(q.frase).toBe('Copia completata, ma 4 file non copiati.');
    const solo = copia({ esito: esito({ stato: 'avvisi', titolo: 'x', nonCopiati: 1, copiati: 48_209, gruppi: [gruppo('verifica', 'Copia non identica', { file: 1 })] }) });
    expect(toni(solo)).toEqual(['ok', 'ok', 'attenzione', 'ok']);
  });

  it('interrotta: a metà copia, durante il controllo, o perché l’unità è stata staccata', () => {
    const meta = copia({ esito: esito({ stato: 'interrotta', titolo: 'Copia interrotta', sotto: 'L\'hai fermata tu: 10.000 file sono nella copia, ne mancano 38.210.', copiati: 10_000, nonCopiati: 38_210, gruppi: [gruppo('non-tentato', 'File non ancora copiati', { file: 38_210 })] }) });
    expect(toni(meta)).toEqual(['ok', 'problema', 'niente', 'niente']);
    expect(meta.stelle[1]).toMatchObject({ titolo: 'Si è fermata', sotto: 'mancano 38.210 file' });
    expect(meta.perche).toContain('L’hai fermata tu');
    const dopo = copia({ esito: esito({ stato: 'interrotta', titolo: 'Verifica interrotta' }) });
    expect(toni(dopo)).toEqual(['ok', 'ok', 'attenzione', 'niente']);
    expect(copia({ esito: esito({ stato: 'interrotta', titolo: 'Copia interrotta', testo: 'INTERROTTA: La destinazione E: si è scollegata durante la copia.', nonCopiati: 5 }) }).perche).toBe('La destinazione E: si è scollegata durante la copia.');
  });

  it('una domanda prima di copiare, una copia che non parte', () => {
    const chiede = copia({ fase: 'conferma', avvisi: [{ id: 'spazio', titolo: 'Sulla destinazione non c\'è abbastanza spazio', testo: '', passi: [] }] }, true);
    expect(toni(chiede)).toEqual(['ok', 'attenzione', 'niente', 'niente']);
    expect(chiede.stelle[1]).toMatchObject({ titolo: 'Aspetta una risposta', sotto: 'Sulla destinazione non c’è abbastanza spazio' });
    const ferma = copia({ trovati: 0, errore: 'Sull\'unità scelta non si può scrivere.' });
    expect(toni(ferma)).toEqual(['niente', 'attenzione', 'niente', 'niente']);
    expect(ferma).toMatchObject({ frase: 'La copia non è partita.', perche: 'Sull’unità scelta non si può scrivere.' });
    // Con la finestra bassa, o la stella aperta, in alto il motivo non c'è: lo porta la stella.
    expect(ferma.stelle[1].perche).toBe(ferma.perche);
  });

  it('sul PC nuovo le prime due stelle sono già fatte: si rilegge la copia, poi i file tornano', () => {
    const ritorno = (stato: StatoRitorno, inCorso = false) => quadro({ tipo: 'ritorno', inCorso, stato });
    const fine = (testo: EsitoRitorno['testo'], conteggi: EsitoRitorno['conteggi'], gruppi: Gruppo[] = [], daParte = 0) => ritorno({ fase: 'finita', esito: { testo, conteggi, daParte, rapporto: '', dati: '', avvisi: [], gruppi } });
    expect(toni(ritorno({ fase: 'controllo' }, true))).toEqual(['ok', 'ok', 'attesa', 'niente']);
    const scrive = ritorno({ fase: 'scrittura', avanzamento: a('scrittura', 56e9) }, true);
    expect(toni(scrive)).toEqual(['ok', 'ok', 'ok', 'attesa']);
    expect(scrive.stelle[3]).toMatchObject({ breve: '50 %', disegno: { fase: 3, parte: 0.5, corre: true } });
    const bene = fine('COMPLETATO', { creato: 48_000, rinominato: 10, presente: 200 });
    expect(toni(bene)).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(bene.stelle[3]).toMatchObject({ titolo: 'Sono al loro posto', sotto: '48.010 file rimessi, 200 c’erano già', disegno: { parte: 1 } });
    expect(bene.frase).toBe('I file sono tornati al loro posto.');
    // Quelli senza un posto su questo PC sono da parte: non sono «al loro posto».
    const parte = fine('COMPLETATO', { creato: 48_000, presente: 200 }, [], 1200), tutti = fine('COMPLETATO', { creato: 40, presente: 2 }, [], 42);
    expect(parte).toMatchObject({ frase: 'I file sono tornati, ma non tutti al loro posto.', perche: '48.000 file rimessi, 200 c’erano già. 1.200 file su questo PC non hanno un posto loro: sono in «Dati dal PC vecchio».' });
    expect(parte.stelle[3]).toMatchObject({ tono: 'ok', titolo: 'Sono tornati', sotto: '48.000 file rimessi, 200 c’erano già, 1.200 da parte' });
    expect(tutti).toMatchObject({ frase: 'I file sono in «Dati dal PC vecchio».', perche: 'Su questo PC non hanno un posto loro: li trovi tutti in quella cartella. I file del PC nuovo non sono stati toccati.' });
    expect(tutti.stelle[3]).toMatchObject({ tono: 'ok', titolo: 'Sono da parte', sotto: 'in «Dati dal PC vecchio»' });
    const guai = fine('COMPLETATO CON ERRORI', { creato: 48_000, rovinato: 2, errore: 1 }, [gruppo('percorso', 'Percorso troppo lungo')]);
    expect(toni(guai)).toEqual(['ok', 'ok', 'attenzione', 'attenzione']);
    expect(guai.stelle[2]).toMatchObject({ titolo: '2 sono rovinati', disegno: { male: 2 } });
    expect(guai.stelle[3]).toMatchObject({ titolo: '1 file non è tornato', sotto: 'Percorso troppo lungo' });
    expect(toni(fine('INTERROTTO', { creato: 10, interrotto: 90 }))).toEqual(['ok', 'ok', 'ok', 'problema']);
    const fermo = ritorno({ fase: 'finita', errore: 'La copia non c\'è più.' });
    expect(fermo).toMatchObject({ frase: 'Il ritorno non è partito.', perche: 'La copia non c’è più.' });
    expect(fermo.stelle[3].perche).toBe(fermo.perche);
  });

  it('verso MEGA la copia è la seconda stella, e il controllo la rilegge da lì', () => {
    const mega = (p: Partial<StatoMega>, inCorso = false) => quadro({ tipo: 'mega', inCorso, stato: { fase: 'finita', cartella: 'E:\\SalvaDati', dove: 'STARNET Vega/SalvaDati', account: 'tizio@esempio.it', ...p } });
    const fine = (p: Partial<EsitoMega>) => mega({ esito: { testo: 'COMPLETATO', titolo: 'Caricamento completato', sotto: 'Tutti i file sono su MEGA.', copia: { file: 100, byte: 5e9 }, caricati: { file: 90, byte: 4e9 }, giaPresenti: { file: 10, byte: 1e9 }, nonCaricati: { file: 0, byte: 0 }, controllo: '100 file presenti su MEGA con la dimensione giusta', campione: 'riuscita: 3 file riscaricati da MEGA e identici all\'originale', ...p } as EsitoMega });
    expect(toni(mega({ fase: 'analisi' }, true))).toEqual(['attesa', 'niente', 'niente', 'niente']);
    expect(mega({ fase: 'caricamento', avanzamento: a('caricamento', 28e9) }, true).stelle[1]).toMatchObject({ tono: 'attesa', titolo: 'Va su MEGA', breve: '25 %' });
    expect(toni(mega({ fase: 'controllo' }, true))).toEqual(['ok', 'ok', 'attesa', 'niente']);
    expect(toni(fine({}))).toEqual(['ok', 'ok', 'ok', 'niente']);
    expect(fine({})).toMatchObject({ frase: 'Caricamento completato.', perche: 'Tutti i file sono su MEGA.' });
    expect(fine({}).stelle[1]).toMatchObject({ titolo: 'È su MEGA', sotto: '100 file, 5,0 GB' });
    expect(toni(fine({ testo: 'COMPLETATO CON ERRORI', nonCaricati: { file: 4, byte: 1 } }))).toEqual(['ok', 'attenzione', 'ok', 'niente']);
    // I controlli come li scrive l'agente (mega/carica.go): dicono quanti file ha riletto davvero, e il nome del file non passa.
    expect(fine({}).stelle[2]).toMatchObject({ titolo: 'Torna tutto', sotto: '3 file riscaricati da MEGA e identici all’originale' });
    expect(fine({ campione: 'non serviva: in questo giro non è stato caricato nessun file' }).stelle[2]).toMatchObject({ tono: 'ok', sotto: '100 file presenti su MEGA con la dimensione giusta' });
    // Il file riletto diverso l'agente lo conta tra quelli non caricati.
    const diverso = fine({ testo: 'COMPLETATO CON ERRORI', titolo: 'Caricamento finito, ma la verifica non torna', nonCaricati: { file: 1, byte: 1 }, campione: 'NON riuscita: Documenti/tesi.docx riletto da MEGA è diverso dall\'originale' });
    expect(toni(diverso)).toEqual(['ok', 'attenzione', 'attenzione', 'niente']);
    expect(diverso.stelle[2]).toMatchObject({ titolo: 'Non torna', sotto: 'un file riletto da MEGA è diverso dall’originale' });
    expect(JSON.stringify(diverso)).not.toContain('tesi');
    expect(fine({ testo: 'COMPLETATO CON ERRORI', nonCaricati: { file: 2, byte: 1 }, campione: 'NON riuscita: 2 file riletti da MEGA sono diversi dagli originali' }).stelle[2]).toMatchObject({ tono: 'attenzione', sotto: '2 file riletti da MEGA sono diversi dagli originali' });
    expect(fine({ testo: 'COMPLETATO CON ERRORI', nonCaricati: { file: 3, byte: 1 }, controllo: '3 file non risultano su MEGA' }).stelle[2]).toMatchObject({ tono: 'attenzione', titolo: 'Non torna', sotto: '3 file non risultano su MEGA' });
    expect(toni(fine({ testo: 'COMPLETATO CON ERRORI', titolo: 'Caricamento finito, con problemi' }))).toEqual(['ok', 'ok', 'attenzione', 'niente']);
    // MEGA non ha risposto al momento del controllo: non si sa se torna, nemmeno quando manca anche dell'altro.
    expect(fine({ testo: 'COMPLETATO CON ERRORI', nonCaricati: { file: 2, byte: 1 }, controllo: '', campione: '' }).stelle[2]).toMatchObject({ tono: 'attenzione', titolo: 'C’è qualcosa da vedere' });
    const fermo = fine({ testo: 'INTERROTTO', titolo: 'Caricamento interrotto', sotto: 'Lo spazio su MEGA è finito.' });
    expect(toni(fermo)).toEqual(['ok', 'problema', 'niente', 'niente']);
    expect(fermo.stelle[1]).toMatchObject({ titolo: 'Si è fermata', perche: 'Lo spazio su MEGA è finito.' });
    // L'indirizzo dell'account sta nella scheda, non nel cielo.
    expect(JSON.stringify(fine({}))).not.toContain('tizio@');
  });

  it('se lo stato non si legge lo dice, e non inventa', () => {
    expect(quadroTrasferimento(null)).toMatchObject({ frase: 'Leggo le cartelle del PC.' });
    const q = quadroTrasferimento(null, 'La pagina non ha la chiave di Polaris: chiudi Polaris e riaprilo.');
    expect(q).toMatchObject({ frase: 'Il trasferimento non si apre.', perche: 'La pagina non ha la chiave di Polaris: chiudi Polaris e riaprilo.' });
    expect(toni(q)).toEqual(['niente', 'niente', 'niente', 'niente']);
    for (const s of q.stelle) expect(s.perche).toBe(q.perche);
  });
});
