import { createElement } from 'react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ControlloInv, RigaInv, StatoInventario, StrutturaInv } from '../src/ui/api';
import { inventario, InventarioBarra } from '../src/ui/inventario';
import type { Inventario } from '../src/ui/inventario';
import {
  avvisoNome,
  chiaveControllo,
  ContenutoSalva,
  ContenutoScelta,
  DialogoSalva,
  DialogoScelta,
  esitoScrittura,
  giornoOra,
  nomiDoppi,
  nomiProposti,
  omonimi,
  salvatiOggi,
  senzaControllo,
  TITOLO_SCELTA,
  titoloSalva,
} from '../src/ui/inventario-dialoghi';

// Il Modale vero va in un portale, che qui non c'è: questo scrive solo se il clic sullo sfondo chiude.
vi.mock('../src/ui/modale', async () => {
  const { createElement: crea } = await import('react');
  return { Modale: (p: { clicFuori?: boolean; children: ReactNode }) => crea('section', { 'data-clic-fuori': String(p.clicFuori ?? true) }, p.children) };
});

// Dialoghi dell'inventario (scelta della struttura, salvataggio con l'OK) e
// barra in basso: i testi esatti, le scelte già fatte e i pulsanti attivi.
// Le date sono senza fuso: valgono come ora locale, in ogni fuso.

const struttura = (nome: string, p: Partial<StrutturaInv> = {}): StrutturaInv => ({
  id: nome,
  nome,
  cartella: `E:\\Polaris\\Inventario\\${nome}`,
  pc: 12,
  aggiornato: '2026-12-16T18:40:00',
  salvato: '2026-12-16T18:40:00',
  errore: '',
  ...p,
});
const clinica = struttura('Clinica Rossi');
const riga = (p: Partial<RigaInv> = {}): RigaInv => ({
  id: 'pc1',
  nome: 'Reception 1',
  stanza: 'Ingresso',
  utente: '',
  utenteRilevato: 'mario.rossi',
  note: 'vicino alla porta',
  nomeComputer: 'PC-VECCHIO',
  produttore: 'HP',
  modello: 'EliteDesk 800 G6',
  seriale: 'ABC123',
  salvato: '2026-12-14T08:00:00',
  corrente: false,
  ...p,
});
const stato = (p: Partial<StatoInventario> = {}): StatoInventario => ({
  radice: 'E:\\Polaris\\Inventario',
  esiste: true,
  daScegliere: false,
  strutture: [clinica],
  scelta: clinica,
  pc: [riga()],
  errore: '',
  corrente: { analisi: '2026-12-17T09:00:00Z', lettura: 'pronta', errore: '', nonLetti: [], id: '', nome: '', salvato: '' },
  excel: { stato: 'presente', file: 'E:\\Polaris\\Inventario\\Clinica Rossi\\Inventario Clinica Rossi.xlsx', quando: '', errore: '' },
  rete: { scansioni: 0, ultima: null, firma: 'f', firmaScansioni: 's' },
  ...p,
});
const controllo = (p: Partial<ControlloInv> = {}): ControlloInv => ({
  analisi: '2026-12-17T09:00:00Z',
  lettura: 'pronta',
  errore: '',
  nonLetti: [],
  esito: 'nuovo',
  altro: null,
  nomi: { nome: 'PC-01', stanza: '', utente: '', note: '' },
  utenteRilevato: 'mario.rossi',
  nomeComputer: 'PC-01',
  ...p,
});

const niente = async () => undefined;
const scelta = (s: StatoInventario, conNessuno = true) => renderToStaticMarkup(createElement(ContenutoScelta, { stato: s, conNessuno, onScelta: niente }));
const salva = (c: ControlloInv | null, s = stato()) =>
  renderToStaticMarkup(createElement(ContenutoSalva, { stato: s, controllo: c, onRiprova: () => undefined, onSalva: niente, onAnnulla: () => undefined }));
/** Il tag del pulsante «OK, salva». */
const ok = (html: string) => html.match(/<button[^>]*>(?:(?!<\/button>).)*OK, salva<\/button>/)?.[0] ?? '';
/** Il tag di apertura del radio con quel testo nell'etichetta. */
const radio = (html: string, testo: string) => html.match(new RegExp(`<label[^>]*>(?:(?!</label>).)*?(<input[^>]*type="radio"[^>]*>)(?:(?!</label>).)*${testo}`))?.[1] ?? '';

afterEach(() => vi.unstubAllGlobals());

describe('scelta della struttura', () => {
  it('titolo, voci con numero di PC e ultimo salvataggio, la più recente già scelta', () => {
    const studio = struttura('Studio Bianchi', { pc: 1, aggiornato: '2026-12-17T09:30:00', salvato: '2026-12-17T09:30:00' });
    const html = scelta(stato({ strutture: [clinica, studio], scelta: null, daScegliere: true }));
    expect(TITOLO_SCELTA).toBe('Su quale inventario lavori?');
    expect(html).toContain('Clinica Rossi — 12 PC — ultimo salvataggio 16/12 alle 18:40');
    expect(html).toContain('Studio Bianchi — 1 PC — ultimo salvataggio 17/12 alle 09:30');
    expect(radio(html, 'Studio Bianchi')).toContain('checked');
    expect(radio(html, 'Clinica Rossi')).not.toContain('checked');
    expect(html).toContain('Nuova struttura');
    expect(html).toContain('Nome della struttura');
    expect(html).toContain('Nessuno, solo diagnosi');
    expect(html).toContain('>Continua<');
  });

  it('una struttura che non si apre è in elenco, disattivata, con il motivo', () => {
    const rotta = struttura('Vecchia', { errore: 'inventario.json illeggibile', aggiornato: '2026-12-18T10:00:00' });
    const html = scelta(stato({ strutture: [clinica, rotta], scelta: null }));
    expect(html).toContain('Vecchia — non si apre: inventario.json illeggibile');
    expect(radio(html, 'Vecchia')).toContain('disabled');
    expect(radio(html, 'Clinica Rossi')).toContain('checked'); // la più recente tra quelle che si aprono
  });

  it('senza strutture è già scelta «Nuova struttura»; «Nessuno» solo quando serve', () => {
    const html = scelta(stato({ strutture: [], scelta: null }), false);
    expect(radio(html, 'Nuova struttura')).toContain('checked');
    expect(html).not.toContain('Nessuno, solo diagnosi');
  });

  it('«ultimo salvataggio» solo con un salvataggio vero, anche senza PC (E4)', () => {
    // Senza salvataggi «aggiornato» vale creato (strutture.go): serve all'ordine, non è un salvataggio.
    const appenaCreata = struttura('Clinica Nuova', { pc: 0, aggiornato: '2026-12-20T09:30:00', salvato: '' });
    const primaConsegna = struttura('Prima Consegna', { pc: 3, aggiornato: '2026-12-13T10:00:00', salvato: '' });
    const soloRete = struttura('Solo Rete', { pc: 0, aggiornato: '2026-12-19T11:00:00', salvato: '2026-12-19T11:00:00' });
    const html = scelta(stato({ strutture: [clinica, appenaCreata, primaConsegna, soloRete], scelta: null }));
    expect(html).toContain('Clinica Nuova — 0 PC</span>');
    expect(html).toContain('Prima Consegna — 3 PC</span>');
    expect(html).not.toContain('ultimo salvataggio 20/12');
    expect(html).not.toContain('ultimo salvataggio 13/12');
    expect(html).toContain('Solo Rete — 0 PC — ultimo salvataggio 19/12 alle 11:00'); // una scansione della rete salvata
    expect(html).toContain('Clinica Rossi — 12 PC — ultimo salvataggio 16/12 alle 18:40');
    expect(radio(html, 'Clinica Nuova')).toContain('checked'); // la più recente resta già scelta anche senza salvataggi
  });
});

describe('dialoghi nel modale', () => {
  const invFinto = (s: StatoInventario) => ({ ascolta: () => () => undefined, leggi: () => ({ stato: s }) }) as unknown as Inventario;

  it('il clic sullo sfondo non chiude la scelta all\'avvio né il salvataggio', () => {
    const conScelta = renderToStaticMarkup(createElement(DialogoScelta, { inv: invFinto(stato({ scelta: null, daScegliere: true })), conNessuno: true, onChiudi: () => undefined }));
    expect(conScelta).toContain('data-clic-fuori="false"'); // all'avvio chiudere vale «Nessuno»
    const conSalva = renderToStaticMarkup(createElement(DialogoSalva, { inv: invFinto(stato()), onChiudi: () => undefined }));
    expect(conSalva).toContain('data-clic-fuori="false"');
  });

  it('«Cambia struttura» si chiude ancora con il clic sullo sfondo', () => {
    // Con una struttura già scelta chiudere non sceglie nulla: senza il clic fuori, col mouse si uscirebbe solo scegliendo.
    const cambia = renderToStaticMarkup(createElement(DialogoScelta, { inv: invFinto(stato()), conNessuno: true, onChiudi: () => undefined }));
    expect(cambia).toContain('data-clic-fuori="true"');
  });
});

describe('salvataggio con l\'OK', () => {
  it('titolo, campi e pulsanti; l\'utente rilevato come suggerimento', () => {
    const html = salva(controllo());
    expect(titoloSalva('Clinica Rossi')).toBe('Salvo questo PC in «Clinica Rossi»?');
    for (const t of ['>Nome<', '>Stanza<', '>Utente<', '>Note<', 'Annulla', 'OK, salva']) expect(html).toContain(t);
    expect(html).toContain('placeholder="rilevato: mario.rossi"');
    expect(html).toMatch(/<input[^>]*required[^>]*value="PC-01"|<input[^>]*value="PC-01"[^>]*required/);
    expect(html).toContain('PC nuovo');
    expect(ok(html)).not.toContain('disabled');
  });

  it('riga di stato durante la lettura e dopo un errore, con «Riprova»; OK disattivato', () => {
    const leggo = salva(controllo({ lettura: 'in corso', esito: '' }));
    expect(leggo).toContain('Leggo numeri di serie, programmi e stampanti…');
    expect(ok(leggo)).toContain('disabled=""');
    const errore = salva(controllo({ lettura: 'errore', errore: 'WMI non risponde', esito: '' }));
    expect(errore).toContain('Dati del PC non letti: WMI non risponde');
    expect(errore).toContain('Riprova');
    expect(ok(errore)).toContain('disabled=""');
    const attesa = salva(null, stato({ corrente: { ...stato().corrente, lettura: 'in corso' } }));
    expect(attesa).toContain('Leggo numeri di serie, programmi e stampanti…');
    expect(ok(attesa)).toContain('disabled=""');
  });

  it('parti non lette: le elenca e offre «Riprova», ma l\'OK resta attivo', () => {
    const html = salva(controllo({ nonLetti: ['numero di serie', 'programmi'] }));
    expect(html).toContain('Non letti: numero di serie, programmi');
    expect(html).toContain('Riprova');
    expect(ok(html)).not.toContain('disabled');
  });

  it('già salvato: data e nome della postazione, campi con i nomi salvati', () => {
    const html = salva(controllo({ esito: 'salvato', altro: riga(), nomi: { nome: 'Reception 1', stanza: 'Ingresso', utente: '', note: 'vicino alla porta' } }));
    expect(html).toContain('Già salvato il 14/12 come «Reception 1»: aggiorno i dati');
    expect(html).toContain('value="Ingresso"');
    expect(ok(html)).not.toContain('disabled');
  });

  it('i campi partono anche dai nomi cambiati nella tabella e non ancora salvati: se no con l\'OK sparirebbero', () => {
    const m = { pc1: { stanza: 'Atrio' }, pc2: { stanza: 'Sala' } };
    const nuovo = { nome: 'PC-NUOVO', stanza: '', utente: 'anna', note: '' };
    expect(nomiProposti(controllo({ esito: 'stesso-nome', altro: riga(), nomi: nuovo }), true, m)).toEqual({ nome: 'Reception 1', stanza: 'Atrio', utente: '', note: 'vicino alla porta' });
    expect(nomiProposti(controllo({ esito: 'stesso-nome', altro: riga(), nomi: nuovo }), false, m)).toEqual(nuovo); // «No, tienili tutti e due»
    expect(nomiProposti(controllo({ esito: 'stesso-nome', altro: riga(), nomi: nuovo }), null, m)).toEqual(nuovo);
    expect(nomiProposti(controllo({ esito: 'nuovo', nomi: nuovo }), null, m)).toEqual(nuovo);
    expect(nomiProposti(null, null, m)).toEqual({ nome: '', stanza: '', utente: '', note: '' });
    const gia = controllo({ esito: 'salvato', altro: riga(), nomi: { nome: 'Reception 1', stanza: 'Ingresso', utente: '', note: '' } });
    expect(nomiProposti(gia, null, m).stanza).toBe('Atrio');
    const html = renderToStaticMarkup(createElement(ContenutoSalva, { stato: stato(), modifiche: m, controllo: gia, onRiprova: niente, onSalva: niente, onAnnulla: niente }));
    expect(html).toContain('value="Atrio"');
    expect(html).not.toContain('value="Ingresso"');
  });

  it('i tre doppioni: la frase, la scelta senza risposta segnata e l\'OK disattivato', () => {
    const casi: [ControlloInv['esito'], string][] = [
      ['stesso-seriale', "C'è già un PC con lo stesso numero di serie ma un altro nome (PC-VECCHIO): è lo stesso?"],
      ['stesso-nome', "C'è già un PC con lo stesso nome (PC-VECCHIO): è lo stesso?"],
      ['altro-seriale', "C'è già un PC con lo stesso nome ma un altro numero di serie (ABC123): è lo stesso?"],
    ];
    for (const [esito, frase] of casi) {
      const html = salva(controllo({ esito, altro: riga() }));
      expect(html.replace(/&#x27;/g, "'")).toContain(frase);
      expect(radio(html, 'Sì, sostituiscilo')).not.toContain('checked');
      expect(radio(html, 'No, tienili tutti e due')).not.toContain('checked');
      expect(ok(html)).toContain('disabled=""');
    }
  });

  it('senza nome l\'OK è disattivato', () => {
    expect(ok(salva(controllo({ nomi: { nome: '', stanza: '', utente: '', note: '' } })))).toContain('disabled=""');
  });

  it('le note sono un campo di una riga: l\'agente rifiuta gli a capo', () => {
    const html = salva(controllo());
    expect(html).not.toContain('<textarea');
    expect(html).toMatch(/<input[^>]*id="[^"]*-note"/);
  });

  it('nei campi a capo, tabulazioni, controllo e «\uFFFD» diventano spazi, e il cursore resta dov\'era', () => {
    // Come un testo incollato in mezzo: l'agente rifiuta questi caratteri (unicode.IsControl e utf8.RuneError).
    const sel: number[] = [];
    const campo = (value: string) => ({ value, selectionStart: 7, selectionEnd: 7, setSelectionRange: (a: number, b: number) => sel.push(a, b) }) as unknown as HTMLInputElement;
    const el = campo('abcX\tY\uFFFD\u0085def');
    expect(senzaControllo(el)).toBe('abcX Y  def');
    expect(el.value).toBe('abcX Y  def'); // scritto nel campo prima di React, che così non sposta il cursore in fondo
    expect(sel).toEqual([7, 7]);
    const giusto = campo('Città di Castello');
    expect(senzaControllo(giusto)).toBe('Città di Castello');
    expect(sel).toEqual([7, 7]); // niente da togliere: il campo non si tocca
  });

  it('altro numero di serie senza un seriale valido: niente parentesi vuote', () => {
    const html = salva(controllo({ esito: 'altro-seriale', altro: riga({ seriale: '' }) })).replace(/&#x27;/g, "'");
    expect(html).toContain("C'è già un PC con lo stesso nome ma un altro numero di serie: è lo stesso?");
    expect(html).not.toContain('()');
  });

  it('il controllo si rilegge quando lo stato trova il PC salvato, anche dopo un OK senza risposta (F3)', async () => {
    // L'agente lento scrive 5 secondi dopo il minuto: la barra lo trova rileggendo lo stato, e il dialogo deve
    // rileggere il controllo (che dirà «Già salvato»), invece di restare su «PC nuovo» con il PC già scritto.
    vi.useFakeTimers();
    const s = stato();
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
      url === 'api/inventario/salva'
        ? new Promise((_ok, rifiuta) => init?.signal?.addEventListener('abort', () => rifiuta(new DOMException('The operation was aborted.', 'AbortError'))))
        : Promise.resolve({ ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(s)) }),
    );
    try {
      const inv = inventario();
      await inv.ricarica();
      const prima = chiaveControllo(inv.leggi().stato?.corrente);
      const nomi = { nome: 'PC-01', stanza: '', utente: '', note: '' };
      const esito = inv.salva({ analisi: s.corrente.analisi, esito: 'nuovo', altro: '', sostituisci: false, nomi }).then(String, (e: unknown) => String(e));
      await vi.advanceTimersByTimeAsync(60_000);
      expect(await esito).toContain('Polaris non ha risposto entro un minuto');
      expect(chiaveControllo(inv.leggi().stato?.corrente)).toBe(prima); // al minuto il server non ha ancora scritto
      s.corrente = { ...s.corrente, id: 'pc3', nome: 'PC-01', salvato: '2026-12-17T09:01:05' };
      await vi.advanceTimersByTimeAsync(5_000);
      inv.tick();
      await vi.advanceTimersByTimeAsync(0);
      const dopo = inv.leggi().stato?.corrente;
      expect(dopo?.id).toBe('pc3');
      expect(chiaveControllo(dopo)).not.toBe(prima);
      // Lo stesso PC salvato di nuovo (per esempio con un altro nome) fa rileggere anche lui; le parti non lette no.
      expect(chiaveControllo({ ...dopo!, nome: 'PC-02', salvato: '2026-12-17T09:03:00' })).not.toBe(chiaveControllo(dopo));
      expect(chiaveControllo({ ...dopo!, nonLetti: ['stampanti'] })).toBe(chiaveControllo(dopo));
    } finally {
      vi.useRealTimers();
    }
  });

  it("dopo una scrittura riuscita l'avviso del server dà un messaggio di attenzione, con il suo testo (F2)", () => {
    // Stesso esito per il PC, «Salva le modifiche» e l'OK della scansione: dati scritti, inventario.json no.
    const avviso = 'Data di aggiornamento della struttura non scritta: accesso negato';
    expect(esitoScrittura('Modifiche salvate')).toEqual(['Modifiche salvate', 'ok']);
    expect(esitoScrittura('Modifiche salvate', '')).toEqual(['Modifiche salvate', 'ok']);
    expect(esitoScrittura('Modifiche salvate', avviso)).toEqual([`Modifiche salvate. ${avviso}`, 'warn']);
    expect(esitoScrittura("Scansione salvata nell'inventario", avviso)).toEqual([`Scansione salvata nell'inventario. ${avviso}`, 'warn']);
  });
});

describe('due postazioni con lo stesso nome', () => {
  const id = (r: RigaInv[]) => r.map((x) => x.id);

  it('maiuscole e spazi in più non contano, un nome vuoto non è un nome', () => {
    const pc = [riga({ id: 'a', nome: 'Reception' }), riga({ id: 'b', nome: 'Sala 1' }), riga({ id: 'c', nome: '' }), riga({ id: 'd', nome: ' ' })];
    expect(id(omonimi('  recepTION ', pc))).toEqual(['a']);
    expect(id(omonimi('sala   1', pc))).toEqual(['b']);
    expect(omonimi('Reception 2', pc)).toEqual([]);
    expect(omonimi('  ', pc)).toEqual([]);
    expect(nomiDoppi(pc)).toEqual([]);
  });

  it('conta il nome che si legge in tabella, anche se non è ancora salvato', () => {
    const pc = [riga({ id: 'a', nome: 'Reception' }), riga({ id: 'b', nome: 'Cassa' }), riga({ id: 'c', nome: 'Cassa' })];
    expect(nomiDoppi(pc).map(id)).toEqual([['b', 'c']]);
    const modifiche = { b: { nome: ' RECEPTION', stanza: 'Atrio' } };
    expect(id(omonimi('Cassa', pc, modifiche))).toEqual(['c']);
    expect(nomiDoppi(pc, modifiche).map(id)).toEqual([['a', 'b']]);
    expect(omonimi('reception', pc, modifiche)[1]).toMatchObject({ nome: 'RECEPTION', stanza: 'Atrio' });
    expect(pc[1].nome).toBe('Cassa');
  });

  it("l'avviso dice dov'è l'altra, senza parentesi vuote, e non vale per il PC che si aggiorna o si sostituisce", () => {
    const pc = [riga({ id: 'a', nome: 'Reception', stanza: 'Ingresso', nomeComputer: 'PC-03' })];
    expect(avvisoNome('reception', pc)).toBe("C'è già «Reception» (stanza Ingresso, computer PC-03): se è un'altra postazione, cambia il nome.");
    expect(avvisoNome('Reception', [{ ...pc[0], stanza: '' }])).toBe("C'è già «Reception» (computer PC-03): se è un'altra postazione, cambia il nome.");
    expect(avvisoNome('Reception', [{ ...pc[0], stanza: '', nomeComputer: '' }])).toBe("C'è già «Reception»: se è un'altra postazione, cambia il nome.");
    expect(avvisoNome('Reception', pc, 'a')).toBe('');
    expect(avvisoNome('Cassa', pc)).toBe('');
    // Tante con lo stesso nome: si dice della prima, e quante sono le altre.
    const tre = [...pc, riga({ id: 'b', nome: 'Reception' }), riga({ id: 'c', nome: 'Reception' })];
    expect(avvisoNome('Reception', tre)).toBe("C'è già «Reception» (stanza Ingresso, computer PC-03, e altri 2 PC): se è un'altra postazione, cambia il nome.");
    expect(avvisoNome('Reception', tre, 'c')).toContain('PC-03, e un altro PC)');
  });

  /** Il campo Nome, e l'avviso a cui rimanda; "" se non rimanda a niente. */
  const sottoNome = (html: string) => {
    const campo = html.match(/<input[^>]*id="[^"]*-nome"[^>]*>/)![0], rif = campo.match(/aria-describedby="([^"]+)"/)?.[1];
    return rif ? html.match(new RegExp(`<p id="${rif}" class="invt-stato warn" role="status"><svg.*?</svg><span>(.*?)</span></p>`))?.[1].replace(/&#x27;/g, "'") ?? 'avviso non trovato' : '';
  };
  const nomi = { nome: 'Reception 1', stanza: '', utente: '', note: '' };

  it("nel dialogo: l'avviso sotto il campo Nome, collegato, e l'OK resta attivo", () => {
    const html = salva(controllo({ nomi }));
    expect(sottoNome(html)).toBe("C'è già «Reception 1» (stanza Ingresso, computer PC-VECCHIO): se è un'altra postazione, cambia il nome.");
    expect(ok(html)).not.toContain('disabled');
    expect(sottoNome(salva(controllo()))).toBe('');
  });

  it('il PC già salvato non è un doppione di se stesso, ma di un altro sì', () => {
    const salvato = controllo({ esito: 'salvato', altro: riga(), nomi });
    expect(sottoNome(salva(salvato))).toBe('');
    expect(sottoNome(salva(salvato, stato({ pc: [riga(), riga({ id: 'pc2', stanza: '', nomeComputer: 'PC-07' })] })))).toContain('(computer PC-07)');
  });

  it('finché il controllo non è pronto non si sa se è lo stesso PC: niente avviso', () => {
    expect(sottoNome(salva(controllo({ lettura: 'in corso', esito: '', nomi })))).toBe('');
  });
});

describe('PC salvati oggi', () => {
  it("il giorno è quello di questo PC, dal più recente; senza una data che si legge restano fuori", () => {
    const alle = (g: number, h: number, m: number) => new Date(2026, 11, g, h, m).toISOString();
    const pc = [
      riga({ id: 'mattina', salvato: alle(25, 0, 1) }),
      riga({ id: 'ieri', salvato: alle(24, 23, 59) }),
      riga({ id: 'sera', salvato: alle(25, 23, 59) }),
      riga({ id: 'domani', salvato: alle(26, 0, 0) }),
      riga({ id: 'un anno fa', salvato: new Date(2025, 11, 25, 12).toISOString() }),
      riga({ id: 'senza', salvato: '' }),
      riga({ id: 'rotta', salvato: 'ieri sera' }),
    ];
    expect(salvatiOggi(pc, new Date(2026, 11, 25, 12)).map((r) => r.id)).toEqual(['sera', 'mattina']);
    expect(pc[0].id).toBe('mattina'); // l'elenco dello stato non si riordina
    expect(salvatiOggi([riga({ salvato: new Date().toISOString() }), riga({ salvato: alle(24, 9, 0) })])).toHaveLength(1);
  });
});

describe('barra in basso', () => {
  /** Barra resa dopo una lettura dello stato dall'agente finto. */
  async function barra(s: StatoInventario, inCorso = false) {
    vi.stubGlobal('fetch', async (url: string) => ({ ok: true, status: 200, json: async () => (url === 'api/inventario' ? s : { scan: null, opzioni: {}, postazioni: {}, dispositivi: 0, reti: [], firma: 'f', firmaScansioni: 's' }) }));
    const inv = inventario();
    await inv.ricarica();
    return renderToStaticMarkup(createElement(InventarioBarra, { inv, inCorso, onSalva: () => undefined })).replace(/&#x27;/g, "'");
  }
  const excel = (e: Partial<StatoInventario['excel']>) => stato({ excel: { ...stato().excel, ...e } });

  it('nascosta senza una struttura scelta', async () => {
    expect(await barra(stato({ scelta: null }))).toBe('');
  });

  it('struttura, stato del PC e «Salva questo PC…»', async () => {
    const html = await barra(stato());
    expect(html).toContain('Inventario «Clinica Rossi»');
    expect(html).toContain('Non ancora salvato');
    expect(html).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Salva questo PC…/);
    expect(html.match(/<button[^>]*>(?:(?!<\/button>).)*Salva questo PC…/)![0]).not.toContain('disabled');
    const salvato = await barra(stato({ corrente: { ...stato().corrente, id: 'pc1', nome: 'Reception 1', salvato: '2026-12-17T10:42:00' } }));
    expect(salvato).toContain('Salvato come «Reception 1» alle 10:42');
    expect(await barra(stato({ corrente: { ...stato().corrente, lettura: 'in corso' } }))).toContain('Lettura dei dati del PC in corso');
    expect(await barra(stato({ corrente: { ...stato().corrente, lettura: 'errore', errore: 'WMI non risponde' } }))).toContain('Errore: WMI non risponde');
  });

  it('quanti PC salvati oggi, accanto alla struttura; se nessuno, niente', async () => {
    const oggi = new Date().toISOString();
    expect(await barra(stato())).not.toContain('oggi');
    expect(await barra(stato({ pc: [riga(), riga({ id: 'pc2', salvato: oggi })] }))).toMatch(/Inventario «Clinica Rossi»<\/b>\s*<span>1 PC salvato oggi<\/span>/);
    expect(await barra(stato({ pc: [riga({ salvato: oggi }), riga({ id: 'pc2', salvato: oggi })] }))).toContain('2 PC salvati oggi');
  });

  it('«Salva questo PC…» disattivato senza analisi o durante un\'analisi', async () => {
    const tasto = (html: string) => html.match(/<button[^>]*>(?:(?!<\/button>).)*Salva questo PC…/)![0];
    expect(tasto(await barra(stato({ corrente: { ...stato().corrente, analisi: '' } })))).toContain('disabled=""');
    expect(tasto(await barra(stato(), true))).toContain('disabled=""');
  });

  it("i sei stati dell'Excel, con «Aggiorna Excel» quando serve", async () => {
    const casi: [Partial<StatoInventario['excel']>, string, boolean][] = [
      [{ stato: 'aggiornato', quando: '2026-12-17T10:43:00' }, 'Excel aggiornato alle 10:43', false],
      [{ stato: 'in corso' }, "Aggiornamento dell'Excel in corso", false],
      [{ stato: 'aperto', errore: 'file aperto' }, "L'Excel è aperto: chiudilo e premi Aggiorna Excel", true],
      [{ stato: 'errore', errore: 'disco pieno' }, 'Excel non aggiornato: disco pieno', true],
      [{ stato: 'nessuno', file: '' }, 'Excel non ancora creato', false],
      [{ stato: 'presente' }, 'Excel: Inventario Clinica Rossi.xlsx', true],
    ];
    for (const [e, testo, aggiorna] of casi) {
      const html = await barra(excel(e));
      expect(html).toContain(testo);
      expect(html.includes('>Aggiorna Excel<') || /Aggiorna Excel<\/button>/.test(html)).toBe(aggiorna);
    }
  });

  it('stati con icona e testo, e classi ok, warn e crit', async () => {
    expect(await barra(excel({ stato: 'aggiornato', quando: '2026-12-17T10:43:00' }))).toMatch(/class="invt-stato ok"[^>]*><svg/);
    expect(await barra(excel({ stato: 'aperto' }))).toMatch(/class="invt-stato warn"[^>]*><svg/);
    expect(await barra(excel({ stato: 'errore', errore: 'x' }))).toMatch(/class="invt-stato crit"[^>]*><svg/);
  });
});

describe('date', () => {
  it('giorno e ora locali, senza anno', () => {
    expect(giornoOra('2026-01-05T07:03:00')).toBe('05/01 alle 07:03');
    expect(giornoOra('')).toBe('');
  });
});
