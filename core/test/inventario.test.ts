import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aggiornaExcel,
  anteprimaRete,
  controlloInventario,
  diciSospesi,
  inventarioStato,
  reteInventario,
  rileggiPC,
  salvaNomi,
  salvaPC,
  salvaRete,
  scegliStruttura,
} from '../src/ui/api';
import type { RichiestaSalva, RigaInv, StatoInventario } from '../src/ui/api';
import { readError } from '../src/ui/errors';
import { TESTO_AUTORIZZAZIONE } from '../src/ui/infra';
import { inventario, InventarioView, nonSalvati, testoAnteprima, testoConteggi, vistoInRete } from '../src/ui/inventario';
import type { Inventario } from '../src/ui/inventario';

// Inventario tecnico nell'interfaccia: chiamate all'agente e stato condiviso
// da dialoghi, barra e pagina (strutture, OK, nomi della tabella, rete).

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const riga = (id: string, p: Partial<RigaInv> = {}): RigaInv => ({
  id,
  nome: id.toUpperCase(),
  stanza: 'Sala',
  utente: '',
  utenteRilevato: 'mario.rossi',
  note: 'nota di ' + id,
  nomeComputer: id.toUpperCase(),
  produttore: 'HP',
  modello: 'EliteDesk 800 G6',
  seriale: `CZC-${id}`,
  salvato: '2026-12-14T08:00:00+01:00',
  corrente: false,
  ...p,
});
const clinica = { id: 'Clinica Rossi', nome: 'Clinica Rossi', cartella: 'E:\\Polaris\\Inventario\\Clinica Rossi', pc: 2, aggiornato: '2026-12-16T18:40:00+01:00', salvato: '2026-12-16T18:40:00+01:00', errore: '' };
const stato = (p: Partial<StatoInventario> = {}): StatoInventario => ({
  radice: 'E:\\Polaris\\Inventario',
  esiste: true,
  daScegliere: false,
  strutture: [clinica],
  scelta: clinica,
  pc: [riga('pc1'), riga('pc2')],
  errore: '',
  corrente: { analisi: '2026-12-17T09:00:00Z', lettura: 'pronta', errore: '', nonLetti: [], id: '', nome: '', salvato: '' },
  excel: { stato: 'presente', file: 'E:\\Polaris\\Inventario\\Clinica Rossi\\Inventario Clinica Rossi.xlsx', quando: '2026-12-16T18:41:00+01:00', errore: '' },
  rete: { scansioni: 1, ultima: { salvato: '2026-12-17T10:15:00+01:00', nomeComputer: 'PC-01' }, firma: 'f1', firmaScansioni: 's1' },
  ...p,
});
const rete = (firma: string, firmaScansioni: string) => ({ scan: null, opzioni: { inventario: true }, postazioni: {}, dispositivi: 3, reti: ['192.168.1.0/24'], firma, firmaScansioni });

/** Risposta senza flussi: non dipende dai timer finti. */
const risposta = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => clone(body) });

interface Chiamata {
  metodo: string;
  url: string;
  corpo?: unknown;
  /** La richiesta arriva anche se la pagina intanto si chiude. */
  resta?: boolean;
  consegna: () => void;
}

/**
 * Agente finto: risponde con lo stato attuale (o con quello che dice il
 * test per un percorso) subito, o quando lo dice il test.
 */
function agenteFinto(iniziale: StatoInventario) {
  const a = {
    stato: clone(iniziale),
    chiamate: [] as Chiamata[],
    trattieni: false,
    risposte: {} as Record<string, { status: number; body: unknown }>,
  };
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? 'GET';
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    const fissa = a.risposte[`${metodo} ${url}`];
    const r = fissa ? risposta(fissa.status, fissa.body) : url === 'api/inventario/rete' ? risposta(200, rete(a.stato.rete.firma, a.stato.rete.firmaScansioni)) : risposta(200, a.stato);
    return new Promise((res) => {
      const c: Chiamata = { metodo, url, corpo, resta: init?.keepalive, consegna: () => res(r) };
      a.chiamate.push(c);
      if (!a.trattieni) c.consegna();
    });
  });
  return a;
}

/** Lascia finire le promesse in sospeso (anche con i timer finti). */
const giro = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};
const senzaConsegna = (c: Chiamata[]) => c.map(({ metodo, url, corpo }) => ({ metodo, url, corpo }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("chiamate all'agente", () => {
  it('usano i percorsi, i metodi e i corpi del contratto', async () => {
    const a = agenteFinto(stato());
    const nomi = { nome: 'Reception 1', stanza: 'Ingresso', utente: '', note: '' };
    await inventarioStato();
    await scegliStruttura({ id: 'Clinica Rossi' });
    await scegliStruttura({ nuova: 'Studio Bianchi' });
    await scegliStruttura({ nessuna: true });
    await controlloInventario();
    await rileggiPC();
    await salvaPC({ analisi: '2026-12-17T09:00:00Z', esito: 'stesso-nome', altro: 'pc2', sostituisci: true, nomi });
    await salvaNomi([{ id: 'pc1', ...nomi }]);
    await diciSospesi(true);
    await aggiornaExcel();
    await anteprimaRete('192.168.1.0/24', '2026-12-17T10:00:00Z');
    await salvaRete('192.168.1.0/24', '2026-12-17T10:00:00Z');
    await reteInventario();
    expect(senzaConsegna(a.chiamate)).toEqual([
      { metodo: 'GET', url: 'api/inventario', corpo: undefined },
      { metodo: 'POST', url: 'api/inventario/struttura', corpo: { id: 'Clinica Rossi' } },
      { metodo: 'POST', url: 'api/inventario/struttura', corpo: { nuova: 'Studio Bianchi' } },
      { metodo: 'POST', url: 'api/inventario/struttura', corpo: { nessuna: true } },
      { metodo: 'GET', url: 'api/inventario/controllo', corpo: undefined },
      { metodo: 'POST', url: 'api/inventario/lettura', corpo: {} },
      { metodo: 'POST', url: 'api/inventario/salva', corpo: { analisi: '2026-12-17T09:00:00Z', esito: 'stesso-nome', altro: 'pc2', sostituisci: true, nomi } },
      { metodo: 'PUT', url: 'api/inventario/nomi', corpo: { modifiche: [{ id: 'pc1', ...nomi }] } },
      { metodo: 'PUT', url: 'api/inventario/sospesi', corpo: { sospesi: true } },
      { metodo: 'POST', url: 'api/inventario/excel', corpo: {} },
      { metodo: 'POST', url: 'api/inventario/rete/anteprima', corpo: { sottorete: '192.168.1.0/24', inizio: '2026-12-17T10:00:00Z' } },
      { metodo: 'POST', url: 'api/inventario/rete/salva', corpo: { sottorete: '192.168.1.0/24', inizio: '2026-12-17T10:00:00Z' } },
      { metodo: 'GET', url: 'api/inventario/rete', corpo: undefined },
    ]);
  });

  it("gli errori mostrano il messaggio dell'agente", async () => {
    const a = agenteFinto(stato());
    a.risposte['POST api/inventario/salva'] = { status: 409, body: { error: "nel frattempo è finita un'altra analisi: controlla di nuovo prima di salvare" } };
    a.risposte['POST api/inventario/rete/salva'] = { status: 410, body: { error: "La scansione non c'è più: rifalla" } };
    a.risposte['GET api/inventario'] = { status: 500, body: {} };
    const nomi = { nome: 'X', stanza: '', utente: '', note: '' };
    await expect(salvaPC({ analisi: 'a', esito: 'nuovo', altro: '', sostituisci: false, nomi })).rejects.toThrow("nel frattempo è finita un'altra analisi");
    await expect(salvaRete('s', 'i')).rejects.toThrow("La scansione non c'è più: rifalla");
    await expect(inventarioStato()).rejects.toThrow('HTTP 500');
  });

  it("l'OK senza risposta si ferma dopo un minuto e dice che il PC potrebbe essere salvato (F3)", async () => {
    vi.useFakeTimers();
    // Agente che non risponde: la richiesta finisce solo se la pagina la interrompe.
    vi.stubGlobal('fetch', (_url: string, init?: RequestInit) =>
      new Promise((_ok, rifiuta) => init?.signal?.addEventListener('abort', () => rifiuta(new DOMException('The operation was aborted.', 'AbortError')))),
    );
    let errore: unknown = null;
    salvaPC({ analisi: 'a', esito: 'nuovo', altro: '', sostituisci: false, nomi: { nome: 'X', stanza: '', utente: '', note: '' } }).catch((e: unknown) => {
      errore = e;
    });
    await vi.advanceTimersByTimeAsync(59_000);
    expect(errore).toBeNull();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(readError(errore)).toBe(
      'Polaris non ha risposto entro un minuto: il PC potrebbe essere salvato lo stesso. Il controllo si rilegge: se dice «Già salvato», il PC è nell\'inventario e «OK, salva» aggiorna solo i suoi dati.',
    );
  });
});

describe("stato dell'inventario", () => {
  it('salva le modifiche della tabella: solo le righe cambiate, con tutti e quattro i nomi', async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    inv.modifica('pc1', 'nome', 'Reception 1');
    inv.modifica('pc1', 'stanza', 'Ingresso');
    inv.modifica('pc2', 'utente', 'luca');
    inv.modifica('pc2', 'utente', ''); // riportato al valore salvato
    await inv.salvaModifiche();
    const put = a.chiamate.filter((c) => c.metodo === 'PUT');
    expect(put.map((c) => c.corpo)).toEqual([{ modifiche: [{ id: 'pc1', nome: 'Reception 1', stanza: 'Ingresso', utente: '', note: 'nota di pc1' }] }]);
    expect(inv.leggi().modifiche).toEqual({});
  });

  it('senza righe cambiate non chiama l\'agente; un rifiuto lascia le modifiche', async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    inv.modifica('pc2', 'stanza', 'Sala');
    await inv.salvaModifiche();
    expect(a.chiamate.filter((c) => c.metodo === 'PUT')).toHaveLength(0);
    inv.modifica('pc1', 'nome', '');
    a.risposte['PUT api/inventario/nomi'] = { status: 400, body: { error: 'Scrivi il nome della postazione' } };
    await expect(inv.salvaModifiche()).rejects.toThrow('Scrivi il nome della postazione');
    expect(inv.leggi().modifiche).toEqual({ pc1: { nome: '' } });
    inv.annullaModifiche();
    expect(inv.leggi().modifiche).toEqual({});
  });

  it('una modifica fatta durante il salvataggio resta', async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    inv.modifica('pc1', 'nome', 'Reception 1');
    a.trattieni = true;
    const p = inv.salvaModifiche();
    await giro();
    inv.modifica('pc2', 'stanza', 'Laboratorio');
    a.chiamate.at(-1)!.consegna();
    await p;
    expect(inv.leggi().modifiche).toEqual({ pc2: { stanza: 'Laboratorio' } });
  });

  it("«Salva le modifiche» e l'OK della scansione restituiscono l'avviso del server (F2)", async () => {
    // Risposta 200 con «avviso»: i dati sono scritti, inventario.json no.
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    await giro();
    inv.modifica('pc1', 'nome', 'Reception 1');
    expect(await inv.salvaModifiche()).toBe('');
    expect(await inv.salvaScansione('192.168.1.0/24', '2026-12-17T10:14:00Z')).toBe('');
    const avviso = 'Data di aggiornamento della struttura non scritta: accesso negato';
    a.risposte['PUT api/inventario/nomi'] = { status: 200, body: { ...stato(), avviso } };
    a.risposte['POST api/inventario/rete/salva'] = { status: 200, body: { ...stato(), avviso } };
    inv.modifica('pc2', 'nome', 'Laboratorio');
    expect(await inv.salvaModifiche()).toBe(avviso);
    expect(inv.leggi().modifiche).toEqual({}); // scritte: non restano in sospeso
    expect(await inv.salvaScansione('192.168.1.0/24', '2026-12-17T10:20:00Z')).toBe(avviso);
  });

  it('daMostrare: analisi da salvare solo con una struttura, una volta e se il PC non è già salvato', async () => {
    const a = agenteFinto(stato({ scelta: null }));
    const inv = inventario();
    await inv.ricarica();
    expect(inv.daMostrare()).toBe(''); // niente struttura
    a.stato = stato({ corrente: { ...stato().corrente, id: 'pc1', nome: 'PC1', salvato: '2026-12-17T09:05:00Z' } });
    await inv.ricarica();
    expect(inv.daMostrare()).toBe(''); // PC già salvato con questa analisi
    a.stato = stato();
    await inv.ricarica();
    expect(inv.daMostrare()).toBe('2026-12-17T09:00:00Z'); // caso buono
    inv.segnaMostrato('2026-12-17T09:00:00Z');
    expect(inv.daMostrare()).toBe(''); // già mostrata
    a.stato = stato({ corrente: { ...stato().corrente, analisi: '2026-12-17T11:00:00Z' } });
    await inv.ricarica();
    expect(inv.daMostrare()).toBe('2026-12-17T11:00:00Z'); // «Analizza di nuovo»
    a.stato = stato({ corrente: { ...stato().corrente, analisi: '' } });
    await inv.ricarica();
    expect(inv.daMostrare()).toBe(''); // nessuna analisi
  });

  it('tick: a riposo non chiama l\'agente; con lettura o Excel in corso e per 30 secondi dopo un\'azione sì', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-17T10:00:00Z'));
    const a = agenteFinto(stato());
    const inv = inventario();
    inv.tick(); // senza stato: legge
    await giro();
    expect(a.chiamate).toHaveLength(2); // stato e rete
    inv.tick();
    await giro();
    expect(a.chiamate).toHaveLength(2); // a riposo
    a.stato = stato({ corrente: { ...stato().corrente, lettura: 'in corso' } });
    await inv.ricarica();
    const n = a.chiamate.length;
    inv.tick();
    await giro();
    expect(a.chiamate).toHaveLength(n + 1); // lettura in corso
    a.stato = stato({ excel: { ...stato().excel, stato: 'in corso' } });
    inv.tick();
    await giro();
    inv.tick();
    await giro();
    expect(a.chiamate).toHaveLength(n + 3); // Excel in corso
    a.stato = stato();
    inv.tick();
    await giro();
    inv.tick();
    await giro();
    expect(a.chiamate).toHaveLength(n + 4); // di nuovo a riposo
    await inv.excel(); // azione: POST e rilettura
    const m = a.chiamate.length;
    vi.advanceTimersByTime(29000);
    inv.tick();
    await giro();
    expect(a.chiamate).toHaveLength(m + 1);
    vi.advanceTimersByTime(2000);
    inv.tick();
    await giro();
    expect(a.chiamate).toHaveLength(m + 1); // passati 30 secondi
  });

  it("tick non manda una lettura se l'ultima non ha ancora risposto", async () => {
    const a = agenteFinto(stato({ corrente: { ...stato().corrente, lettura: 'in corso' } }));
    const inv = inventario();
    await inv.ricarica();
    a.trattieni = true;
    const n = a.chiamate.length;
    inv.tick();
    inv.tick();
    await giro();
    expect(a.chiamate).toHaveLength(n + 1);
  });

  it("vale solo la risposta all'ultima richiesta", async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    a.trattieni = true;
    const vecchia = inv.ricarica(); // risponderà con lo stato di prima
    await giro();
    a.stato = stato({ scelta: null });
    const scelta = inv.scegli({ nessuna: true });
    await giro();
    const [lettura, post] = a.chiamate.slice(-2);
    post.consegna();
    await scelta;
    lettura.consegna();
    await vecchia;
    expect(inv.leggi().stato?.scelta).toBeNull();
  });

  it('la rete si rilegge solo quando cambia la firma, e subito quando cambia la struttura', async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    const reti = () => a.chiamate.filter((c) => c.url === 'api/inventario/rete').length;
    await inv.ricarica();
    await giro();
    expect(reti()).toBe(1);
    expect(inv.leggi().rete?.firma).toBe('f1');
    await inv.ricarica();
    await giro();
    expect(reti()).toBe(1); // stessa firma
    a.stato = stato({ rete: { ...stato().rete, firma: 'f2' } });
    await inv.ricarica();
    await giro();
    expect(reti()).toBe(2);
    expect(inv.leggi().rete?.firma).toBe('f2');
    // Un'altra struttura con la stessa firma: la rete di prima sparisce e si rilegge.
    const studio = { ...clinica, id: 'Studio Bianchi', nome: 'Studio Bianchi' };
    a.stato = stato({ scelta: studio, rete: { ...stato().rete, firma: 'f2' } });
    a.trattieni = true;
    const p = inv.ricarica();
    a.chiamate.at(-1)!.consegna();
    await p;
    expect(inv.leggi().rete).toBeNull();
    expect(reti()).toBe(3);
    a.chiamate.at(-1)!.consegna();
    await giro();
    expect(inv.leggi().rete?.firma).toBe('f2');
    // Nessuna struttura: niente rete.
    a.trattieni = false;
    a.stato = stato({ scelta: null });
    await inv.ricarica();
    expect(inv.leggi().rete).toBeNull();
    expect(reti()).toBe(3);
  });

  it("rete non letta: l'errore si vede e la prossima lettura dello stato riprova", async () => {
    const a = agenteFinto(stato());
    a.risposte['GET api/inventario/rete'] = { status: 422, body: { error: 'Motore di analisi non disponibile' } };
    const inv = inventario();
    await inv.ricarica();
    await giro();
    expect(inv.leggi().erroreRete).toBe('Motore di analisi non disponibile');
    delete a.risposte['GET api/inventario/rete'];
    await inv.ricarica();
    await giro();
    expect(inv.leggi().rete?.firma).toBe('f1');
    expect(inv.leggi().erroreRete).toBe('');
  });

  it("scegli: lo stato nuovo arriva dalla risposta; un rifiuto rilegge l'elenco e dà il motivo", async () => {
    const a = agenteFinto(stato({ scelta: null, daScegliere: true }));
    const inv = inventario();
    await inv.ricarica();
    a.stato = stato();
    await inv.scegli({ id: 'Clinica Rossi' });
    expect(inv.leggi().stato?.scelta?.nome).toBe('Clinica Rossi');
    a.risposte['POST api/inventario/struttura'] = { status: 404, body: { error: 'La struttura «Vecchia» non c\'è più' } };
    const n = a.chiamate.length;
    await expect(inv.scegli({ id: 'Vecchia' })).rejects.toThrow("non c'è più");
    await giro();
    expect(a.chiamate.slice(n).map((c) => `${c.metodo} ${c.url}`)).toEqual(['POST api/inventario/struttura', 'GET api/inventario']);
  });

  it("salvaScansione: l'OK della scansione manda sottorete e inizio e prende lo stato della risposta", async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    await giro();
    a.stato = stato({ rete: { scansioni: 2, ultima: { salvato: '2026-12-17T10:15:00', nomeComputer: 'PC-01' }, firma: 'f2', firmaScansioni: 's2' } });
    const n = a.chiamate.length;
    await inv.salvaScansione('192.168.1.0/24', '2026-12-17T10:14:00Z');
    await giro();
    expect(senzaConsegna(a.chiamate.slice(n))).toEqual([
      { metodo: 'POST', url: 'api/inventario/rete/salva', corpo: { sottorete: '192.168.1.0/24', inizio: '2026-12-17T10:14:00Z' } },
      { metodo: 'GET', url: 'api/inventario/rete', corpo: undefined }, // la firma è cambiata
    ]);
    expect(inv.leggi().stato?.rete.scansioni).toBe(2);
  });

  it('le modifiche della tabella non passano a un\'altra struttura', async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    inv.modifica('pc1', 'stanza', 'Ingresso');
    await inv.ricarica();
    expect(inv.leggi().modifiche).toEqual({ pc1: { stanza: 'Ingresso' } }); // stessa struttura: restano
    a.stato = stato({ scelta: { ...clinica, id: 'Studio Bianchi', nome: 'Studio Bianchi' } });
    await inv.ricarica();
    expect(inv.leggi().modifiche).toEqual({});
  });

  it("l'errore di «Salva le modifiche» se ne va alla prima modifica, in qualunque riga, con «Annulla», un nuovo salvataggio o un'altra struttura", async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    const rifiutoNomi = async () => {
      a.risposte['PUT api/inventario/nomi'] = { status: 400, body: { error: 'Scrivi il nome della postazione' } };
      inv.modifica('pc1', 'nome', '');
      await expect(inv.salvaModifiche()).rejects.toThrow('Scrivi il nome della postazione');
      expect(inv.leggi().erroreNomi).toBe('Scrivi il nome della postazione');
    };
    await rifiutoNomi();
    inv.annullaModifiche();
    expect(inv.leggi().erroreNomi).toBe('');
    await rifiutoNomi();
    inv.modifica('pc1', 'nome', 'Reception 1'); // il tecnico corregge
    expect(inv.leggi().erroreNomi).toBe('');
    await rifiutoNomi();
    inv.modifica('pc2', 'stanza', 'Magazzino'); // un'altra riga: l'errore se ne va, anche con la modifica sbagliata ancora lì
    expect(inv.leggi()).toMatchObject({ erroreNomi: '', modifiche: { pc1: { nome: '' }, pc2: { stanza: 'Magazzino' } } });
    inv.annullaModifiche();
    await rifiutoNomi();
    delete a.risposte['PUT api/inventario/nomi'];
    inv.modifica('pc1', 'nome', 'Reception 1');
    await inv.salvaModifiche();
    expect(inv.leggi().erroreNomi).toBe('');
    await rifiutoNomi();
    a.stato = stato({ scelta: { ...clinica, id: 'Studio Bianchi', nome: 'Studio Bianchi' } });
    await inv.ricarica(); // un'altra struttura
    expect(inv.leggi().erroreNomi).toBe('');
  });

  it("l'errore di «Salva le modifiche» che arriva dopo un cambio di struttura non passa alla struttura nuova", async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    a.risposte['PUT api/inventario/nomi'] = { status: 400, body: { error: 'Scrivi il nome della postazione' } };
    a.trattieni = true;
    const nomiInViaggio = async () => {
      inv.modifica('pc1', 'nome', '');
      const p = inv.salvaModifiche();
      await giro();
      return { p, put: a.chiamate.at(-1)! };
    };
    const statoLetto = async () => {
      const l = inv.ricarica();
      await giro();
      a.chiamate.at(-1)!.consegna();
      await l;
    };
    // Una lettura dello stato della stessa struttura, mentre si salva, non toglie l'errore.
    let { p, put } = await nomiInViaggio();
    await statoLetto();
    put.consegna();
    await expect(p).rejects.toThrow('Scrivi il nome della postazione');
    expect(inv.leggi().erroreNomi).toBe('Scrivi il nome della postazione');
    // Un'altra struttura scelta mentre si salvava: l'errore resta di quella di prima.
    ({ p, put } = await nomiInViaggio());
    a.stato = stato({ scelta: { ...clinica, id: 'Studio Bianchi', nome: 'Studio Bianchi' } });
    await statoLetto();
    put.consegna();
    await expect(p).rejects.toThrow('Scrivi il nome della postazione');
    expect(inv.leggi().erroreNomi).toBe('');
  });

  it("salva: l'OK manda la richiesta, restituisce l'esito e rilegge lo stato", async () => {
    const a = agenteFinto(stato());
    a.risposte['POST api/inventario/salva'] = { status: 200, body: { id: 'pc3', nome: 'Reception 1', salvato: '2026-12-17T09:06:00Z', avviso: '' } };
    const inv = inventario();
    await inv.ricarica();
    await giro();
    const n = a.chiamate.length;
    const nomi = { nome: 'Reception 1', stanza: '', utente: '', note: '' };
    const es = await inv.salva({ analisi: '2026-12-17T09:00:00Z', esito: 'nuovo', altro: '', sostituisci: false, nomi });
    await giro();
    expect(es.nome).toBe('Reception 1');
    expect(a.chiamate.slice(n).map((c) => `${c.metodo} ${c.url}`)).toEqual(['POST api/inventario/salva', 'GET api/inventario']);
  });

  it("salva: i nomi in sospeso del PC aggiornato o sostituito se ne vanno con l'OK, che li ha già in mano; gli altri restano", async () => {
    const nomi = { nome: 'Cassa', stanza: 'Ingresso', utente: '', note: '' };
    const prova = async (esito: RichiestaSalva['esito'], sostituisci: boolean, status = 200) => {
      const a = agenteFinto(stato()), inv = inventario();
      await inv.ricarica();
      a.risposte['POST api/inventario/salva'] = status === 200 ? { status, body: { id: 'pc9', nome: 'Cassa', salvato: '', avviso: '' } } : { status, body: { error: 'i dati sono cambiati' } };
      inv.modifica('pc1', 'nome', 'Reception');
      inv.modifica('pc2', 'stanza', 'Atrio');
      await inv.salva({ analisi: '2026-12-17T09:00:00Z', esito, altro: 'pc1', sostituisci, nomi }).catch(() => undefined);
      return inv.leggi().modifiche;
    };
    const atrio = { pc2: { stanza: 'Atrio' } }, tutte = { pc1: { nome: 'Reception' }, ...atrio };
    expect(await prova('salvato', false)).toEqual(atrio);
    expect(await prova('stesso-nome', true)).toEqual(atrio);
    expect(await prova('stesso-nome', false)).toEqual(tutte); // «No, tienili tutti e due»: l'altro PC resta com'era
    expect(await prova('salvato', false, 409)).toEqual(tutte);
  });

  it('salva: i nomi che Polaris non è riuscito a scrivere restano da salvare nella tabella, note comprese', async () => {
    const prova = async (esito: RichiestaSalva['esito'], sostituisci: boolean, id: string, nomi = { nome: 'Cassa', stanza: 'Atrio', utente: '', note: 'stampante nuova' }) => {
      const a = agenteFinto(stato()), inv = inventario();
      await inv.ricarica();
      inv.modifica('pc1', 'stanza', 'Atrio');
      a.risposte['POST api/inventario/salva'] = { status: 200, body: { id, nome: nomi.nome, salvato: '', avviso: 'Nomi non salvati: file in uso', senzaNomi: true } };
      a.stato.pc.push(riga('pc9'));
      await inv.salva({ analisi: '2026-12-17T09:00:00Z', esito, altro: 'pc1', sostituisci, nomi });
      await giro();
      expect(nonSalvati(inv.leggi())).toBe(true);
      await inv.salvaModifiche();
      const mandati = a.chiamate.find((c) => c.url === 'api/inventario/nomi')?.corpo as { modifiche: ({ id: string } & typeof nomi)[] };
      return mandati.modifiche.map((x) => [x.id, x.nome, x.stanza, x.note]);
    };
    expect(await prova('salvato', false, 'pc1')).toEqual([['pc1', 'Cassa', 'Atrio', 'stampante nuova']]);
    expect(await prova('stesso-nome', true, 'pc9')).toEqual([['pc9', 'Cassa', 'Atrio', 'stampante nuova']]);
    expect(await prova('stesso-nome', false, 'pc9')).toEqual([['pc1', 'PC1', 'Atrio', 'nota di pc1'], ['pc9', 'Cassa', 'Atrio', 'stampante nuova']]);
    expect(await prova('salvato', false, 'pc1', { nome: 'PC1', stanza: 'Sala', utente: '', note: 'solo la nota' })).toEqual([['pc1', 'PC1', 'Sala', 'solo la nota']]);
  });

  it('salva: anche un OK non riuscito rilegge lo stato, e lo segue per 30 secondi da allora (F3)', async () => {
    // Dopo un minuto senza risposta il server può aver scritto lo stesso: la barra lo deve vedere.
    vi.useFakeTimers();
    const a = agenteFinto(stato());
    a.risposte['POST api/inventario/salva'] = { status: 409, body: { error: "nel frattempo l'inventario è cambiato: controlla di nuovo prima di salvare" } };
    const inv = inventario();
    await inv.ricarica();
    await giro();
    const n = a.chiamate.length;
    const chiamate = () => a.chiamate.slice(n).map((c) => `${c.metodo} ${c.url}`);
    a.trattieni = true;
    const nomi = { nome: 'Reception 1', stanza: '', utente: '', note: '' };
    const esito = expect(inv.salva({ analisi: '2026-12-17T09:00:00Z', esito: 'nuovo', altro: '', sostituisci: false, nomi })).rejects.toThrow("nel frattempo l'inventario è cambiato");
    await giro();
    vi.advanceTimersByTime(45_000); // risposta lenta: i 30 secondi aperti dall'OK sono già passati
    a.trattieni = false;
    a.chiamate.at(-1)!.consegna();
    await esito;
    await giro();
    expect(chiamate()).toEqual(['POST api/inventario/salva', 'GET api/inventario']);
    vi.advanceTimersByTime(29_000);
    inv.tick();
    await giro();
    expect(chiamate()).toEqual(['POST api/inventario/salva', 'GET api/inventario', 'GET api/inventario']);
  });
});

describe('nomi non salvati, detti a Polaris', () => {
  const SOSPESI = 'PUT api/inventario/sospesi';
  /** Che cosa è stato detto all'agente finora: solo sì o no, mai quali nomi. */
  const detti = (a: ReturnType<typeof agenteFinto>) => a.chiamate.filter((c) => `${c.metodo} ${c.url}` === SOSPESI).map((c) => c.corpo);
  const si = { sospesi: true }, no = { sospesi: false };
  async function segue(s = stato()) {
    vi.useFakeTimers();
    const pagina = new EventTarget();
    vi.stubGlobal('addEventListener', pagina.addEventListener.bind(pagina));
    vi.stubGlobal('removeEventListener', pagina.removeEventListener.bind(pagina));
    const a = agenteFinto(s), inv = inventario();
    const smetti = inv.segui();
    await giro();
    return { a, inv, smetti, chiudiScheda: () => pagina.dispatchEvent(new Event('pagehide')) };
  }

  it('«no» appena caricata, poi quando cambia; finché ce ne sono il «sì» si ripete a ogni giro', async () => {
    const { a, inv, smetti } = await segue();
    expect(inv.leggi().stato).toEqual(stato()); // legge anche lo stato
    expect(detti(a)).toEqual([no]);
    inv.modifica('pc1', 'stanza', 'Ingresso');
    await giro();
    expect(detti(a)).toEqual([no, si]);
    inv.modifica('pc1', 'stanza', 'Ingresso 2');
    inv.modifica('pc2', 'nome', 'Cassa');
    await giro();
    expect(detti(a)).toEqual([no, si]);
    // Intanto un'altra scheda, appena aperta, può aver detto di no.
    await vi.advanceTimersByTimeAsync(4000);
    expect(detti(a)).toEqual([no, si, si, si]);
    inv.modifica('pc1', 'stanza', 'Sala'); // com'era
    inv.modifica('pc2', 'nome', 'PC2');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(detti(a)).toEqual([no, si, si, si, no]);
    inv.modifica('pc1', 'stanza', 'Ingresso');
    await giro();
    inv.annullaModifiche();
    await giro();
    expect(detti(a)).toEqual([no, si, si, si, no, si, no]);
    smetti();
    inv.modifica('pc1', 'stanza', 'Ingresso');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(detti(a)).toHaveLength(7);
  });

  it('se la scheda del browser si chiude quei nomi non ci sono più, e Polaris non li chiede a vuoto', async () => {
    const { a, inv, smetti, chiudiScheda } = await segue();
    chiudiScheda();
    expect(detti(a)).toEqual([no]); // lo sapeva già
    inv.modifica('pc1', 'stanza', 'Ingresso');
    await giro();
    chiudiScheda();
    expect(detti(a)).toEqual([no, si, no]);
    expect(a.chiamate.at(-1)!.resta).toBe(true);
    await vi.advanceTimersByTimeAsync(2000); // tornando indietro con la cronologia la pagina riparte da dov'era
    expect(detti(a)).toEqual([no, si, no, si]);
    inv.annullaModifiche();
    await giro();
    a.trattieni = true;
    inv.modifica('pc1', 'stanza', 'Ingresso');
    chiudiScheda(); // con il «sì» ancora in viaggio
    expect(detti(a)).toEqual([no, si, no, si, no, si, no]);
    smetti();
    chiudiScheda();
    expect(detti(a)).toHaveLength(7);
  });

  it('«Salva le modifiche» e un\'altra struttura: non ce ne sono più', async () => {
    const { a, inv } = await segue();
    inv.modifica('pc1', 'stanza', 'Ingresso');
    await giro();
    a.stato.pc[0].stanza = 'Ingresso';
    await inv.salvaModifiche();
    await giro();
    expect(detti(a)).toEqual([no, si, no]);
    inv.modifica('pc1', 'stanza', 'Atrio');
    await giro();
    a.stato.scelta = { ...clinica, id: 'Studio Bianchi' };
    await inv.scegli({ id: 'Studio Bianchi' });
    await giro();
    expect(detti(a)).toEqual([no, si, no, si, no]);
  });

  it('un campo toccato nel dialogo conta finché il dialogo è aperto; i nomi della tabella restano', async () => {
    const { a, inv } = await segue();
    inv.tocca(true);
    inv.tocca(true);
    await giro();
    expect(detti(a)).toEqual([no, si]);
    inv.tocca(false);
    await giro();
    expect(detti(a)).toEqual([no, si, no]);
    inv.modifica('pc1', 'stanza', 'Ingresso');
    inv.tocca(true);
    inv.tocca(false);
    await giro();
    expect(detti(a)).toEqual([no, si, no, si]);
    expect(nonSalvati(inv.leggi())).toBe(true);
  });

  it('se la richiesta non riesce il tecnico non se ne accorge, e si riprova', async () => {
    const { a, inv } = await segue();
    a.risposte[SOSPESI] = { status: 500, body: { error: 'non risponde' } };
    inv.modifica('pc1', 'stanza', 'Ingresso');
    await giro();
    expect(detti(a)).toEqual([no, si]);
    expect(inv.leggi()).toMatchObject({ errore: '', erroreNomi: '' });
    inv.annullaModifiche();
    await giro();
    expect(detti(a)).toEqual([no, si, no]);
    delete a.risposte[SOSPESI];
    await vi.advanceTimersByTimeAsync(2000);
    expect(detti(a)).toEqual([no, si, no, no]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(detti(a)).toHaveLength(4);
  });

  it("se la risposta si perde non si sa che cosa crede l'agente: si ridice, anche se intanto è tornato com'era", async () => {
    const { a, inv } = await segue();
    a.risposte[SOSPESI] = { status: 500, body: { error: 'non risponde' } }; // l'agente può averlo scritto lo stesso
    inv.modifica('pc1', 'stanza', 'Ingresso');
    await giro();
    delete a.risposte[SOSPESI];
    inv.annullaModifiche();
    await giro();
    expect(detti(a)).toEqual([no, si, no]);
  });

  it("una alla volta: quello che cambia mentre l'agente risponde si dice dopo", async () => {
    const { a, inv } = await segue();
    a.trattieni = true;
    inv.modifica('pc1', 'stanza', 'Ingresso');
    inv.annullaModifiche();
    await giro();
    expect(detti(a)).toEqual([no, si]);
    a.trattieni = false;
    a.chiamate.at(-1)!.consegna();
    await giro();
    expect(detti(a)).toEqual([no, si, no]);
  });
});

describe('pagina', () => {
  /** Pagina resa dopo una lettura dello stato (e della rete) dall'agente finto. */
  async function pagina(s: StatoInventario, prima?: (a: ReturnType<typeof agenteFinto>) => void, dopo?: (inv: Inventario) => void) {
    const a = agenteFinto(s);
    const inv = inventario();
    prima?.(a);
    await inv.ricarica();
    await giro();
    dopo?.(inv);
    return renderToStaticMarkup(createElement(InventarioView, { inv, agente: true })).replace(/&#x27;/g, "'");
  }
  const bottone = (html: string, testo: string) => html.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${testo}`))?.[0] ?? '';

  it('senza la cartella Inventario: nome della struttura e «Crea»', async () => {
    const html = await pagina(stato({ esiste: false, strutture: [], scelta: null, pc: [] }));
    expect(html).toContain('>Inventario tecnico<');
    expect(html).toContain('Nome della struttura');
    expect(html).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Crea<\/button>/);
    expect(html).not.toContain('type="radio"');
  });

  it('con la cartella e senza una scelta: le strutture, senza «Nessuno»', async () => {
    const html = await pagina(stato({ scelta: null, pc: [] }));
    expect(html).toContain('type="radio"');
    expect(html).toContain('Clinica Rossi — 2 PC');
    expect(html).toContain('Nuova struttura');
    expect(html).not.toContain('Nessuno, solo diagnosi');
  });

  it('con una struttura: titolo, cartella, intestazioni esatte e tre campi per riga', async () => {
    const html = await pagina(stato());
    expect(html).toContain('Inventario «Clinica Rossi»');
    expect(html).toContain('E:\\Polaris\\Inventario\\Clinica Rossi');
    expect(bottone(html, 'Cambia struttura')).not.toBe('');
    // Il foglio Excel e «Salva questo PC…» sono stelle e comandi della pagina.
    expect(html).not.toContain('Aggiorna Excel');
    expect(html).toContain('PC salvati (2)');
    const th = [...html.matchAll(/<th(?:\s[^>]*)?>(.*?)<\/th>/g)].map((m) => m[1]);
    expect(th).toEqual(['Nome postazione', 'Stanza', 'Utente', 'Nome computer', 'Modello', 'Visto in rete', 'Salvato il']);
    const righe = [...html.matchAll(/<tbody>(.*?)<\/tbody>/g)][0][1].split('</tr>').filter(Boolean);
    expect(righe.map((r) => (r.match(/<input/g) ?? []).length)).toEqual([3, 3]);
    expect(html).not.toMatch(/salva da solo|si salva a fine analisi/i);
  });

  it('«Salva le modifiche» e «Annulla le modifiche» solo con modifiche in sospeso', async () => {
    const senza = await pagina(stato());
    expect(senza).not.toContain('Salva le modifiche');
    expect(senza).not.toContain('Annulla le modifiche');
    // Una modifica uguale al nome salvato non conta.
    expect(await pagina(stato(), undefined, (inv) => inv.modifica('pc1', 'stanza', 'Sala'))).not.toContain('Salva le modifiche');
    const con = await pagina(stato(), undefined, (inv) => inv.modifica('pc1', 'stanza', 'Ingresso'));
    expect(con).toContain('Salva le modifiche');
    expect(con).toContain('Annulla le modifiche');
    expect(con).toContain('value="Ingresso"');
  });

  it('con nomi da salvare «Cambia struttura» è spento e dice perché: cambiando si perderebbero', async () => {
    const perche = 'Prima salva o annulla i nomi che hai cambiato nella tabella.';
    for (const modifica of [undefined, (inv: Inventario) => inv.modifica('pc1', 'stanza', 'Sala')]) {
      const libero = await pagina(stato(), undefined, modifica);
      expect(bottone(libero, 'Cambia struttura')).not.toContain('disabled');
      expect(libero).not.toContain(perche);
    }
    const spento = await pagina(stato(), undefined, (inv) => inv.modifica('pc1', 'stanza', 'Ingresso'));
    expect(bottone(spento, 'Cambia struttura')).toContain('disabled=""');
    expect(spento).toContain(perche);
  });

  describe('giro dal cliente: PC di oggi e nomi doppi', () => {
    const alle = (g: number, h: number) => new Date(2026, 11, g, h).toISOString();
    const giornata = () => stato({ pc: [riga('pc1', { nome: 'Reception', salvato: alle(25, 8) }), riga('pc2', { nome: 'Cassa', salvato: alle(24, 18) }), riga('pc3', { nome: 'Sala 1', salvato: alle(25, 10) })] });
    beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 11, 25, 12), toFake: ['Date'] }));
    /** Le righe della tabella: nome del computer, e la nota a cui rimanda il campo Nome. */
    const righe = (html: string) =>
      (html.match(/<tbody>(.*?)<\/tbody>/)?.[1].split('</tr>').filter(Boolean) ?? []).map((r) => {
        const rif = r.match(/<input[^>]*aria-label="Nome postazione [^>]*>/)![0].match(/aria-describedby="([^"]+)"/)?.[1];
        return [r.match(/<span class="mono">([^<]*)</)![1], rif ? r.match(new RegExp(`<span id="${rif}" class="sev warn"><svg.*?</svg>\\s*([^<]*)</span>`))?.[1] ?? 'nota non trovata' : ''];
      });

    it('«Tutti» e «Salvati oggi» con i conteggi: la stessa tabella, solo con le righe di oggi e dalla più recente', async () => {
      const tutti = await pagina(giornata());
      expect(tutti).toContain('role="group" aria-label="Quali PC"');
      expect(bottone(tutti, 'Tutti \\(3\\)')).toContain('aria-pressed="true"');
      expect(bottone(tutti, 'Salvati oggi \\(2\\)')).toContain('aria-pressed="false"');
      expect(righe(tutti).map(([pc]) => pc)).toEqual(['PC1', 'PC2', 'PC3']);
      const oggi = await pagina(giornata(), undefined, (inv) => inv.mostra(true));
      expect(bottone(oggi, 'Tutti \\(3\\)')).toContain('aria-pressed="false"');
      expect(bottone(oggi, 'Salvati oggi \\(2\\)')).toContain('aria-pressed="true"');
      expect(righe(oggi).map(([pc]) => pc)).toEqual(['PC3', 'PC1']);
    });

    it('nessuno di oggi: lo dice al posto della tabella; senza PC i due pulsanti non servono', async () => {
      const html = await pagina(stato(), undefined, (inv) => inv.mostra(true));
      expect(html).toContain('Oggi non hai ancora salvato nessun PC.');
      expect(bottone(html, 'Tutti \\(2\\)')).not.toBe('');
      expect(righe(html)).toEqual([]);
      const vuoto = await pagina(stato({ pc: [] }), undefined, (inv) => inv.mostra(true));
      expect(vuoto).toContain('Nessun PC salvato: a fine analisi');
      expect(vuoto).not.toContain('Quali PC');
    });

    it("le modifiche valgono in tutte e due le viste; se una riga cambiata non si vede, accanto ai pulsanti c'è scritto", async () => {
      const cambia = (inv: Inventario) => {
        inv.modifica('pc1', 'stanza', 'Atrio');
        inv.modifica('pc2', 'stanza', 'Ingresso');
      };
      expect(await pagina(giornata(), undefined, cambia)).not.toContain('qui non si');
      const una = await pagina(giornata(), undefined, (inv) => (cambia(inv), inv.mostra(true)));
      expect(una).toContain('value="Atrio"');
      expect(una).not.toContain('value="Ingresso"');
      expect(una).toMatch(/Salva le modifiche<\/button>.*Compresa 1 riga che qui non si vede\./);
      const due = await pagina(stato(), undefined, (inv) => (cambia(inv), inv.mostra(true)));
      expect(due).toMatch(/Salva le modifiche<\/button>.*Comprese 2 righe che qui non si vedono\./);
    });

    it('un nome doppio: la nota sotto i due campi e il riepilogo sopra la tabella, finché non se ne cambia uno', async () => {
      expect(righe(await pagina(giornata()))).toEqual([['PC1', ''], ['PC2', ''], ['PC3', '']]);
      const doppio = (inv: Inventario) => inv.modifica('pc3', 'nome', ' reception ');
      const html = await pagina(giornata(), undefined, doppio);
      expect(righe(html)).toEqual([['PC1', 'Stesso nome di PC3'], ['PC2', ''], ['PC3', 'Stesso nome di PC1']]);
      expect(html).toMatch(/<p class="invt-stato warn" role="status"><svg.*?<\/svg><span>Due postazioni si chiamano «Reception»: cambiane una\.<\/span><\/p>.*<table/);
      const risolto = await pagina(giornata(), undefined, (inv) => (doppio(inv), inv.modifica('pc1', 'nome', 'Reception 2')));
      expect(risolto).not.toContain('Stesso nome');
      expect(risolto).not.toContain('si chiamano');
    });

    it('in tanti con lo stesso nome la nota resta corta', async () => {
      const cinque = ['pc1', 'pc2', 'pc3', 'pc4', 'pc5'].map((id) => riga(id, { nome: 'Ufficio' }));
      expect(righe(await pagina(stato({ pc: cinque })))[0]).toEqual(['PC1', 'Stesso nome di PC2, PC3 e altri 2']);
    });

    it('due PC con lo stesso nome del computer: la nota non dice che una postazione si chiama come se stessa', async () => {
      const clone = (id: string, stanza = '') => riga(id, { nome: 'Ufficio', nomeComputer: 'DESKTOP-1', stanza });
      const note = async (...pc: RigaInv[]) => righe(await pagina(stato({ pc }))).map(([, nota]) => nota);
      expect(await note(clone('pc1', 'Ingresso'), clone('pc2'))).toEqual(['Stesso nome di un altro PC', 'Stesso nome di un altro PC (stanza Ingresso)']);
      expect(await note(clone('pc1'), clone('pc2'), clone('pc3'), riga('pc4', { nome: 'Ufficio' }))).toEqual([
        'Stesso nome di un altro PC e PC4', 'Stesso nome di un altro PC e PC4', 'Stesso nome di un altro PC e PC4', 'Stesso nome di DESKTOP-1',
      ]);
    });

    it('in «Salvati oggi» il riepilogo dice dove sono le postazioni che lì non si vedono', async () => {
      const s = stato({ pc: [riga('pc1', { nome: 'Reception', salvato: alle(24, 8) }), riga('pc2', { nome: 'Reception', salvato: alle(24, 9) }), riga('pc3', { nome: 'Magazzino', salvato: alle(25, 10) })] });
      const oggi = () => pagina(s, undefined, (inv) => inv.mostra(true));
      expect(await pagina(s)).toContain('<span>Due postazioni si chiamano «Reception»: cambiane una.</span>');
      expect(await oggi()).toContain('<span>Due postazioni si chiamano «Reception»: cambiane una. Le trovi in «Tutti».</span>');
      s.pc[1].salvato = alle(25, 9); // una si vede: si cambia quella
      expect(await oggi()).toContain('<span>Due postazioni si chiamano «Reception»: cambiane una.</span>');
    });

    it('con un’altra struttura si riparte da tutti i PC', async () => {
      const a = agenteFinto(giornata());
      const inv = inventario();
      await inv.ricarica();
      inv.mostra(true);
      await inv.ricarica();
      expect(inv.leggi().soloOggi).toBe(true);
      a.stato = { ...giornata(), scelta: { ...clinica, id: 'Studio Bianchi' } };
      await inv.scegli({ id: 'Studio Bianchi' });
      expect(inv.leggi().soloOggi).toBe(false);
    });
  });

  it('sezione Rete: casella con il testo di Infrastruttura, «Scansiona la rete» e mappa vuota', async () => {
    const html = await pagina(stato({ rete: { scansioni: 0, ultima: null, firma: 'f0', firmaScansioni: 's0' } }));
    expect(html).toContain(TESTO_AUTORIZZAZIONE);
    expect(bottone(html, 'Scansiona la rete')).toContain('disabled=""'); // senza la casella spuntata
    expect(html).toContain('Nessuna scansione della rete salvata: premi «Scansiona la rete».');
  });

  it('sezione Rete: conteggi e «Visto in rete» delle postazioni', async () => {
    const html = await pagina(stato({ rete: { scansioni: 2, ultima: { salvato: '2026-12-17T10:15:00', nomeComputer: 'PC-01' }, firma: 'f1', firmaScansioni: 's1' } }), (a) => {
      a.risposte['GET api/inventario/rete'] = {
        status: 200,
        body: { ...rete('f1', 's1'), dispositivi: 43, postazioni: { pc1: { stato: 'visto', ip: '192.168.1.23', mac: 'aa:bb:cc:00:11:22', come: 'MAC' } } },
      };
    });
    expect(html).toContain("43 dispositivi da 2 scansioni; l'ultima il 17/12 alle 10:15 da PC-01");
    expect(html).toContain('sì, 192.168.1.23 (MAC)');
  });

  const rendiPaginaInv = (inv: Inventario) => renderToStaticMarkup(createElement(InventarioView, { inv, agente: true })).replace(/&#x27;/g, "'");
  const rigaConteggi = (html: string) => html.match(/<p class="muted invt-conteggi">(.*?)<\/p>/)?.[1] ?? '';
  const ultimaD3 = { salvato: '2026-12-17T10:15:00', nomeComputer: 'PC-01' };

  it('sezione Rete: finché la mappa delle scansioni contate non è letta, i conteggi non dicono quanti dispositivi', async () => {
    const a = agenteFinto(stato({ rete: { scansioni: 2, ultima: ultimaD3, firma: 'f1', firmaScansioni: 's1' } }));
    const inv = inventario();
    a.trattieni = true;
    const p = inv.ricarica();
    a.chiamate[0].consegna(); // lo stato sì, la mappa non ancora
    await p;
    expect(a.chiamate.map((c) => c.url)).toEqual(['api/inventario', 'api/inventario/rete']);
    expect(rigaConteggi(rendiPaginaInv(inv))).toBe("2 scansioni; l'ultima il 17/12 alle 10:15 da PC-01");
    a.chiamate[1].consegna();
    await giro();
    expect(rigaConteggi(rendiPaginaInv(inv))).toBe("3 dispositivi da 2 scansioni; l'ultima il 17/12 alle 10:15 da PC-01");
    // Una scansione in più: il numero della mappa di prima non vale per tre scansioni.
    a.stato = stato({ rete: { scansioni: 3, ultima: ultimaD3, firma: 'f2', firmaScansioni: 's2' } });
    const q = inv.ricarica();
    a.chiamate[2].consegna();
    await q;
    expect(rigaConteggi(rendiPaginaInv(inv))).toBe("3 scansioni; l'ultima il 17/12 alle 10:15 da PC-01");
    a.chiamate[3].consegna();
    await giro();
    expect(rigaConteggi(rendiPaginaInv(inv))).toBe("3 dispositivi da 3 scansioni; l'ultima il 17/12 alle 10:15 da PC-01");
  });

  it('sezione Rete: dopo un salvataggio di nomi o PC il numero dei dispositivi resta, con le stesse scansioni (F5)', async () => {
    // La firma della struttura cambia a ogni scrittura; quella delle scansioni solo con i file delle scansioni.
    const a = agenteFinto(stato({ rete: { scansioni: 2, ultima: ultimaD3, firma: 'f1', firmaScansioni: 's1' } }));
    const inv = inventario();
    await inv.ricarica();
    await giro();
    const conteggi = () => rigaConteggi(rendiPaginaInv(inv));
    expect(conteggi()).toBe("3 dispositivi da 2 scansioni; l'ultima il 17/12 alle 10:15 da PC-01");
    // «Salva le modifiche»: firma nuova, stesse scansioni. La mappa si rilegge, ma il numero di prima vale ancora.
    a.trattieni = true;
    a.stato = stato({ rete: { scansioni: 2, ultima: ultimaD3, firma: 'f2', firmaScansioni: 's1' } });
    inv.modifica('pc1', 'nome', 'Reception 1');
    const p = inv.salvaModifiche();
    await giro();
    const n = a.chiamate.length;
    a.chiamate[n - 1].consegna(); // la risposta del PUT
    await p;
    await giro();
    expect(a.chiamate.slice(n - 1).map((c) => `${c.metodo} ${c.url}`)).toEqual(['PUT api/inventario/nomi', 'GET api/inventario/rete']);
    expect(conteggi()).toBe("3 dispositivi da 2 scansioni; l'ultima il 17/12 alle 10:15 da PC-01");
    // Una scansione in più: finché la sua mappa non arriva il numero non si dà (D3).
    a.stato = stato({ rete: { scansioni: 3, ultima: ultimaD3, firma: 'f3', firmaScansioni: 's2' } });
    const q = inv.ricarica();
    a.chiamate[n + 1].consegna();
    await q;
    await giro();
    expect(conteggi()).toBe("3 scansioni; l'ultima il 17/12 alle 10:15 da PC-01");
    a.chiamate[n].consegna(); // la mappa chiesta prima, con le scansioni di prima: non vale più
    await giro();
    expect(conteggi()).toBe("3 scansioni; l'ultima il 17/12 alle 10:15 da PC-01");
    a.chiamate[n + 2].consegna();
    await giro();
    expect(conteggi()).toBe("3 dispositivi da 3 scansioni; l'ultima il 17/12 alle 10:15 da PC-01");
  });

  it('sezione Rete: con la mappa non letta i conteggi dicono solo le scansioni, sopra il motivo', async () => {
    const html = await pagina(stato({ rete: { scansioni: 2, ultima: ultimaD3, firma: 'f1', firmaScansioni: 's1' } }), (a) => {
      a.risposte['GET api/inventario/rete'] = { status: 422, body: { error: 'il file Rete\\X.json non si legge' } };
    });
    expect(rigaConteggi(html)).toBe("2 scansioni; l'ultima il 17/12 alle 10:15 da PC-01");
    expect(html).toContain('Mappa non letta: il file Rete\\X.json non si legge');
  });

  it("l'avviso di «Salva le modifiche» si vede sotto la tabella e sparisce con «Annulla le modifiche»", async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    await giro();
    a.risposte['PUT api/inventario/nomi'] = { status: 400, body: { error: 'Scrivi il nome della postazione' } };
    inv.modifica('pc1', 'nome', '');
    await expect(inv.salvaModifiche()).rejects.toThrow();
    expect(rendiPaginaInv(inv)).toMatch(/class="notice alert[^"]*" role="alert"/);
    expect(rendiPaginaInv(inv)).toContain('<span>Scrivi il nome della postazione</span>');
    inv.annullaModifiche();
    expect(rendiPaginaInv(inv)).not.toContain('Scrivi il nome della postazione');
  });

  it("l'avviso di «Salva le modifiche» sparisce quando la rilettura mostra i nomi già scritti", async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    await giro();
    // L'agente scrive nomi.json e poi risponde con un errore (come ImpostaNomi con inventario.json di sola lettura).
    a.risposte['PUT api/inventario/nomi'] = { status: 500, body: { error: 'il file inventario.json non si scrive: è di sola lettura' } };
    a.stato.pc[0].stanza = 'Ingresso';
    inv.modifica('pc1', 'stanza', 'Ingresso');
    await expect(inv.salvaModifiche()).rejects.toThrow('di sola lettura');
    expect(rendiPaginaInv(inv)).toContain('<span>il file inventario.json non si scrive: è di sola lettura</span>'); // fino alla rilettura
    await inv.ricarica();
    await giro();
    const html = rendiPaginaInv(inv); // anche uscendo e tornando nella pagina: si rende dallo stesso stato
    expect(html).toContain('value="Ingresso"');
    expect(html).not.toContain('Salva le modifiche');
    expect(html).not.toContain('inventario.json non si scrive');
  });

  it('«Cambia struttura» resta spento dall\'avvio della scansione della rete fino al riepilogo', async () => {
    // Lo stato della scansione è del modulo: una copia nuova del modulo non lo lascia agli altri test.
    vi.resetModules();
    const modD2 = await import('../src/ui/inventario');
    vi.useFakeTimers();
    const a = agenteFinto(stato());
    a.risposte['POST api/inventory'] = { status: 200, body: { started: true } };
    a.risposte['GET api/inventory'] = { status: 200, body: { running: true, phase: 'ping', done: 100, total: 254 } };
    const inv = modD2.inventario();
    await inv.ricarica();
    await giro();
    const paginaD2 = () => renderToStaticMarkup(createElement(modD2.InventarioView, { inv, agente: true })).replace(/&#x27;/g, "'");
    expect(bottone(paginaD2(), 'Cambia struttura')).not.toContain('disabled');
    const fatta = modD2.scansiona('Clinica Rossi');
    expect(bottone(paginaD2(), 'Cambia struttura')).toContain('disabled=""');
    await vi.advanceTimersByTimeAsync(600);
    expect(paginaD2()).toContain('Avanzamento della scansione');
    expect(bottone(paginaD2(), 'Cambia struttura')).toContain('disabled=""');
    // Fine della scansione: il riepilogo si chiede con la struttura di partenza, e anche intanto non si cambia.
    a.risposte['GET api/inventory'] = {
      status: 200,
      body: { running: false, done: 254, total: 254, result: { subnet: '192.168.1.0/24', startedAt: '2026-12-20T10:00:00Z', scanned: 254, durationMs: 9000, hosts: [] } },
    };
    a.risposte['POST api/inventario/rete/anteprima'] = { status: 200, body: { dispositivi: 3, gia: 0, nuovi: 3, abbinati: 0, pcNonSalvati: [], pcNonVisti: [] } };
    a.trattieni = true;
    await vi.advanceTimersByTimeAsync(600);
    a.chiamate.at(-1)!.consegna();
    for (let i = 0; i < 5 && a.chiamate.at(-1)!.url !== 'api/inventario/rete/anteprima'; i++) await giro();
    expect(a.chiamate.at(-1)!.url).toBe('api/inventario/rete/anteprima');
    expect(bottone(paginaD2(), 'Cambia struttura')).toContain('disabled=""');
    a.chiamate.at(-1)!.consegna();
    await fatta;
    const html = paginaD2();
    expect(bottone(html, 'Cambia struttura')).not.toContain('disabled');
    expect(html).toContain("3 dispositivi: 0 già nell'inventario, 3 nuovi.");
  });
});

describe('testi della rete', () => {
  it("riepilogo della scansione prima dell'OK, con le frasi vuote omesse e il singolare", () => {
    expect(
      testoAnteprima({
        dispositivi: 43,
        gia: 38,
        nuovi: 5,
        abbinati: 12,
        pcNonSalvati: [
          { nome: 'PC-AMM02', ip: '192.168.1.23' },
          { nome: 'PC-AMM03', ip: '192.168.1.24' },
          { nome: 'PC-LAB', ip: '192.168.1.40' },
        ],
        pcNonVisti: ['Reception 2', 'Sala 3'],
      }),
    ).toBe(
      "43 dispositivi: 38 già nell'inventario, 5 nuovi. 12 sono PC già salvati. 3 sembrano PC non ancora salvati: PC-AMM02 (192.168.1.23), PC-AMM03 (192.168.1.24), PC-LAB (192.168.1.40). 2 PC salvati non si sono visti, spenti o in un'altra rete: Reception 2, Sala 3.",
    );
    expect(testoAnteprima({ dispositivi: 1, gia: 0, nuovi: 1, abbinati: 0, pcNonSalvati: [], pcNonVisti: [] })).toBe("1 dispositivo: 0 già nell'inventario, 1 nuovo.");
    expect(testoAnteprima({ dispositivi: 5, gia: 4, nuovi: 1, abbinati: 1, pcNonSalvati: [{ nome: 'PC-X', ip: '10.0.0.9' }], pcNonVisti: ['Reception 2'] })).toBe(
      "5 dispositivi: 4 già nell'inventario, 1 nuovo. 1 è un PC già salvato. 1 sembra un PC non ancora salvato: PC-X (10.0.0.9). 1 PC salvato non si è visto, spento o in un'altra rete: Reception 2.",
    );
  });

  it('conteggi delle scansioni salvate', () => {
    const ultima = { salvato: '2026-12-17T10:15:00', nomeComputer: 'PC-01' };
    expect(testoConteggi(43, 2, ultima)).toBe("43 dispositivi da 2 scansioni; l'ultima il 17/12 alle 10:15 da PC-01");
    expect(testoConteggi(1, 1, ultima)).toBe('1 dispositivo da 1 scansione, il 17/12 alle 10:15 da PC-01');
    // Senza la mappa letta il numero dei dispositivi non si sa: solo le scansioni.
    expect(testoConteggi(null, 2, ultima)).toBe("2 scansioni; l'ultima il 17/12 alle 10:15 da PC-01");
    expect(testoConteggi(null, 1, ultima)).toBe('1 scansione, il 17/12 alle 10:15 da PC-01');
  });

  it("«Visto in rete» come nell'Excel", () => {
    expect(vistoInRete({ stato: 'visto', ip: '192.168.1.23', mac: 'aa:bb:cc:00:11:22', come: 'MAC' })).toBe('sì, 192.168.1.23 (MAC)');
    expect(vistoInRete({ stato: 'visto', ip: '', mac: '', come: 'nome' })).toBe('sì (nome)');
    expect(vistoInRete({ stato: 'non visto', ip: '', mac: '', come: '' })).toBe('no');
    expect(vistoInRete({ stato: 'non controllato', ip: '', mac: '', come: '' })).toBe('—');
    expect(vistoInRete(undefined)).toBe('—');
  });
});
