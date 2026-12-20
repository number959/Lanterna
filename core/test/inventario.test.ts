import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  aggiornaExcel,
  anteprimaRete,
  controlloInventario,
  inventarioStato,
  reteInventario,
  rileggiPC,
  salvaNomi,
  salvaPC,
  salvaRete,
  scegliStruttura,
} from '../src/ui/api';
import type { RigaInv, StatoInventario } from '../src/ui/api';
import { inventario } from '../src/ui/inventario';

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
const clinica = { id: 'Clinica Rossi', nome: 'Clinica Rossi', cartella: 'E:\\Polaris\\Inventario\\Clinica Rossi', pc: 2, aggiornato: '2026-12-16T18:40:00+01:00', errore: '' };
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
  rete: { scansioni: 1, ultima: { salvato: '2026-12-17T10:15:00+01:00', nomeComputer: 'PC-01' }, firma: 'f1' },
  ...p,
});
const rete = (firma: string) => ({ scan: null, opzioni: { inventario: true }, postazioni: {}, dispositivi: 3, reti: ['192.168.1.0/24'], firma });

/** Risposta senza flussi: non dipende dai timer finti. */
const risposta = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => clone(body) });

interface Chiamata {
  metodo: string;
  url: string;
  corpo?: unknown;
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
    const r = fissa ? risposta(fissa.status, fissa.body) : url === 'api/inventario/rete' ? risposta(200, rete(a.stato.rete.firma)) : risposta(200, a.stato);
    return new Promise((res) => {
      const c: Chiamata = { metodo, url, corpo, consegna: () => res(r) };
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
});
