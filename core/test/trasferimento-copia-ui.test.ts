import { createElement } from 'react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { agenteDemo, infoDemo } from '../src/demo/trasferimento';
import { SchedaCopia } from '../src/ui/trasferimento/copia';
import { scelteDi } from '../src/ui/trasferimento/scelte';
import { trasferimento } from '../src/ui/trasferimento/stato';
import type { Causa, Conteggio, EsitoCopia, InfoTrasferimento, StatoCopia, UnitaECopie } from '../src/ui/trasferimento/tipi';

// Il Modale vero va in un portale, che qui non c'è.
vi.mock('../src/ui/modale', async () => {
  const { createElement: crea } = await import('react');
  return {
    Modale: (p: { titolo: ReactNode; clicFuori?: boolean; children: ReactNode }) =>
      crea('section', { role: 'dialog', 'data-clic-fuori': String(p.clicFuori ?? true) }, crea('h2', null, p.titolo), p.children),
  };
});

// Scheda «Copia dal PC vecchio»: che cosa si vede nelle scelte, durante la copia e alla fine. I dati sono quelli
// dimostrativi, dati anche come risposte dell'agente.

const mario = 'C:\\Users\\mario';
let info: InfoTrasferimento;
let unita: UnitaECopie;
let misure: (p: string) => Conteggio | Promise<Conteggio>;

beforeEach(async () => {
  info = infoDemo;
  unita = await agenteDemo.unita();
  misure = async (p) => (await agenteDemo.misure([p])).misure[0];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const [via, percorso] = decodeURIComponent(url).replace('api/trasferimento', '').split('?percorso=');
    const corpo = init.body ? JSON.parse(init.body as string) : {};
    try {
      const r =
        via === '' ? info
        : via === '/unita' ? unita
        : via === '/impostazioni' ? await agenteDemo.impostazioni()
        : via === '/copia/nome' ? await agenteDemo.nome(corpo.unita, corpo.nome)
        : via === '/copia/misure' ? { misure: [await misure(corpo.percorsi[0])] }
        : percorso ? await agenteDemo.figli(percorso)
        : await agenteDemo.albero();
      return new Response(JSON.stringify(r));
    } catch (e) {
      return new Response(JSON.stringify({ error: (e as Error).message }), { status: 422 });
    }
  });
});
afterEach(() => vi.unstubAllGlobals());

const testo = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const attendi = () => new Promise((si) => setTimeout(si, 20));

/** La scheda aperta su un agente (o sui dati dimostrativi), quando ha letto tutto. */
async function apri(agente = true) {
  const t = trasferimento(agente);
  await t.dopoAzione();
  const s = scelteDi(t, agente);
  const smetti = s.segui();
  await attendi();
  smetti();
  return { t, s, html: () => testo(renderToStaticMarkup(createElement(SchedaCopia, { t, agente }))) };
}

/** Gli attributi del pulsante con quel ruolo che si riferisce alla riga chiamata nome. */
function casella(html: string, nome: string) {
  const id = html.match(new RegExp(`id="([^"]+)"[^>]*>${nome}<`))?.[1];
  const tag = [...html.matchAll(/<button[^>]*role="checkbox"[^>]*>/g)].map((x) => x[0]).find((b) => id && b.includes(`aria-describedby="${id}"`));
  return tag && Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((x) => [x[1], x[2]]));
}
/** L'apertura del pulsante che contiene quel testo. */
const pulsante = (html: string, scritta: string) => [...html.matchAll(/(<button[^>]*>)((?:(?!<\/button>).)*)<\/button>/g)].find((x) => x[2].replace(/<[^>]*>/g, '').trim() === scritta)?.[1];
const spento = (html: string, scritta: string) => /disabled="(true)?"/.test(pulsante(html, scritta) ?? '');
const soloTesto = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

describe('cosa copiare', () => {
  it('due gruppi, con il profilo di chi usa il PC già scelto senza AppData', async () => {
    const html = (await apri(false)).html();
    expect(html).toContain('Utenti di questo PC');
    expect(html).toContain('Tutti i dischi, cartella per cartella');
    expect(casella(html, 'mario')).toMatchObject({ 'aria-checked': 'mixed', 'aria-label': 'Includi nella copia' });
    expect(casella(html, 'Desktop')).toMatchObject({ 'aria-checked': 'true' });
    expect(casella(html, 'AppData \\(dati dei programmi\\)')).toMatchObject({ 'aria-checked': 'false' });
    expect(casella(html, 'anna')).toMatchObject({ 'aria-checked': 'false' });
    expect(casella(html, 'File sciolti in questa cartella')).toMatchObject({ 'aria-checked': 'true', 'aria-label': 'Includi i file sciolti' });
    expect(html).toMatch(/<button[^>]*aria-expanded="true"/);
    expect(soloTesto(html)).toMatch(/mario utente attuale/);
    expect(soloTesto(html)).toMatch(/anna serve amministratore/);
  });

  it('le cartelle note con il nome italiano e quello vero, i conti e i file solo online a parte', async () => {
    const t = soloTesto((await apri()).html());
    expect(t).toMatch(/Documenti Documents 6\.480 file 3,1 GB/);
    expect(t).toMatch(/OneDrive 1\.120 file 905,0 MB 346 solo online/);
    expect(t).not.toMatch(/OneDrive OneDrive|Desktop Desktop|programmi\) AppData/);
    expect(t).toMatch(/Menu Avvio collegamento: non si segue/);
    expect(t).toMatch(/File sciolti in questa cartella 9 file/);
  });

  it('fuori da un profilo le cartelle tengono il loro nome', async () => {
    const { s, html } = await apri();
    vi.spyOn(agenteDemo, 'figli').mockResolvedValue({ nodi: [{ percorso: 'E:\\Documents', nome: 'Documents', tipo: 'cartella' }], sciolti: await misure('E:\\') });
    s.apri('E:\\');
    await attendi();
    vi.restoreAllMocks();
    expect(html().match(/>Documenti</g)).toHaveLength(1);
    expect(casella(html(), 'Documents')).toBeDefined();
  });

  it('collegamenti e cartelle di sistema non si scelgono e non si aprono', async () => {
    const { s, html } = await apri();
    s.apri('C:\\');
    await attendi();
    const h = html();
    expect(soloTesto(h)).toMatch(/\$Recycle\.Bin esclusa/);
    expect(casella(h, 'Menu Avvio')).toMatchObject({ disabled: '', 'aria-checked': 'false' });
    expect(casella(h, '\\$Recycle\\.Bin')).toMatchObject({ disabled: '' });
    expect(casella(h, 'Program Files')).not.toHaveProperty('disabled');
    const apribili = h.match(/aria-label="Apri o chiudi la cartella"/g)!.length;
    expect(apribili).toBe(2 + 3 + 11 + 4); // utenti, dischi, cartelle di mario e di C:, senza collegamenti né sistema
  });

  it('una cartella che non si apre, una vuota e una che si sta leggendo', async () => {
    const { s, html } = await apri();
    s.apri('C:\\Users\\anna');
    s.apri(`${mario}\\Contacts\\Vecchi`);
    expect(html()).toContain('Leggo la cartella…');
    await attendi();
    expect(html()).toContain('Per copiarla riavvia Polaris come amministratore (pulsante in alto).');
    s.apri('E:\\Niente');
    s.apri('E:\\');
    await attendi();
    expect(html()).toContain('File sciolti in questa cartella');
    s.apri(`${mario}\\Contacts`);
    misure = (p) => ({ percorso: p, file: 0, byte: 0, soloOnline: 0, byteSoloOnline: 0, nonLette: 0 });
    vi.spyOn(agenteDemo, 'figli').mockResolvedValue({ nodi: [], sciolti: await misure('') });
    s.apri(`${mario}\\Music`);
    await attendi();
    expect(html()).toContain('Cartella vuota.');
    vi.restoreAllMocks();
  });

  it('conti in arrivo, cartelle vuote, illeggibili o lette in parte', async () => {
    const zero = { file: 0, byte: 0, soloOnline: 0, byteSoloOnline: 0, nonLette: 0 };
    misure = (percorso) =>
      percorso.endsWith('Desktop') ? { percorso, ...zero }
      : percorso.endsWith('Documents') ? { percorso, ...zero, errore: 'Accesso negato.' }
      : percorso.endsWith('Downloads') ? { percorso, ...zero, file: 1, byte: 1500, nonLette: 2 }
      : percorso.endsWith('Pictures') ? new Promise(() => {})
      : percorso.endsWith('Music') ? { percorso, ...zero, nonLette: 1 }
      : percorso.endsWith('OneDrive') ? { percorso, ...zero, soloOnline: 3 }
      : { percorso, ...zero, file: 2 };
    const t = soloTesto((await apri()).html());
    expect(t).toMatch(/Desktop vuota/);
    expect(t).toMatch(/Documenti Documents non si può leggere/);
    expect(t).toMatch(/Download Downloads 1 file 1,5 KB conto parziale/);
    expect(t).toMatch(/Immagini Pictures conto…/);
    expect(t).toMatch(/Musica conto parziale/);
    expect(t).toMatch(/OneDrive 3 solo online/);
    // Chi non è nella copia non si conta: niente «conto…» che non finisce mai.
    expect(t).not.toMatch(/anna serve amministratore conto…/);
  });

  it('il totale: senza spunte, mentre conta, pronto, con i file solo online', async () => {
    const { s, html } = await apri();
    // Il profilo senza AppData: 61.546 - 48.312 file.
    expect(soloTesto(html())).toMatch(/Nella copia: 13\.234 file, 30,0 GB/);
    expect(soloTesto(html())).toMatch(/346 file solo online restano su OneDrive \(2,6 GB\)/);
    s.imposta({ oneDrive: true });
    expect(soloTesto(html())).toMatch(/Nella copia: 13\.580 file, 32,6 GB/);
    expect(soloTesto(html())).not.toMatch(/restano su OneDrive/);
    s.imposta({ oneDrive: false });
    s.togliTutto();
    expect(soloTesto(html())).toContain('Non hai scelto nessuna cartella: metti la spunta su quello che vuoi copiare.');
    misure = () => new Promise(() => {});
    s.spunta('C:\\Dati', true);
    expect(soloTesto(html())).toContain('Conto i file delle cartelle scelte…');
  });

  it('un disco staccato con delle spunte lo dice sotto le cartelle', async () => {
    const { s, html } = await apri();
    const rileggi = async (senza: string) => {
      unita = { ...unita, unita: (await agenteDemo.unita()).unita.filter((u) => u.radice !== senza) };
      const basta = s.segui();
      await attendi();
      basta();
      return soloTesto(html());
    };
    s.togliTutto();
    s.spunta('F:\\', true);
    const t = await rileggi('F:\\');
    expect(t).toContain('Disco esterno (F:) non è più collegata: le sue cartelle non finiscono nella copia.');
    expect(t).toContain('Non hai scelto nessuna cartella');
    expect(await rileggi('')).not.toContain('non è più collegata');
  });

  it('il totale avvisa se sull\'unità non c\'è posto', async () => {
    unita = { ...unita, unita: unita.unita.map((u) => (u.radice === 'E:\\' ? { ...u, libero: 12e9 } : u)) };
    const { s, html } = await apri();
    expect(soloTesto(html())).toContain('Su KINGSTON (E:) ci sono solo 12,0 GB liberi.');
    s.scegliUnita('F:\\');
    expect(soloTesto(html())).not.toContain('ci sono solo');
  });
});

describe('dove e come', () => {
  it('le unità utilizzabili prima, il disco di Windows spento con il motivo', async () => {
    const html = (await apri(false)).html();
    const t = soloTesto(html);
    expect(t).toMatch(/KINGSTON \(E:\) Polaris è qui exFAT, 41,2 GB liberi su 57,8 GB/);
    expect(t).toMatch(/Disco di Windows \(C:\) NTFS, 297,0 GB liberi su 511,0 GB\. Non utilizzabile come destinazione: è il disco di Windows/);
    const radio = [...html.matchAll(/<input[^>]*type="radio"[^>]*value="([A-Z]):\\"[^>]*>/g)].map((x) => [x[1], x[0].includes('disabled=""'), x[0].includes('checked=""')]);
    expect(radio).toEqual([['E', false, true], ['F', false, false], ['C', true, false]]);
  });

  it('senza unità utilizzabili dice che cosa collegare, e la copia non si avvia', async () => {
    unita = { unita: unita.unita.filter((u) => u.sistema), copie: [], proposta: '' };
    const html = (await apri()).html();
    expect(html).toContain('Collega una penna USB o un disco esterno: comparirà qui da solo in pochi secondi.');
    expect(spento(html, 'Avvia la copia')).toBe(true);
  });

  it('«Avvia la copia» vuole un\'unità e almeno una spunta', async () => {
    const { s, html } = await apri();
    expect(spento(html(), 'Avvia la copia')).toBe(false);
    s.togliTutto();
    expect(spento(html(), 'Avvia la copia')).toBe(true);
  });

  it('con i dati dimostrativi la copia non parte', async () => {
    expect(spento((await apri(false)).html(), 'Avvia la copia')).toBe(true);
  });

  it('il nome proposto è quello del PC, con il percorso completo sotto', async () => {
    const html = (await apri()).html();
    expect(html).toMatch(/<label[^>]*for="([^"]+)"[^>]*>Nome della copia<\/label>(?:(?!<input).)*<input[^>]*id="\1"[^>]*value="PORTATILE-DEMO"/);
    expect(soloTesto(html)).toContain('La copia va in E:\\SalvaDati_PORTATILE-DEMO_2026-12-21_1530');
  });

  it('aggiorna una copia di questo PC che è già sull\'unità', async () => {
    const { s, html } = await apri();
    const t = soloTesto(html());
    expect(t).toMatch(/Nuova copia in una cartella a parte/);
    expect(t).toMatch(/Aggiorna la copia esistente del 14\/12\/2026 alle 09:15 completata copia solo i file nuovi, cambiati o mancanti/);
    s.scegliAggiorna('E:\\SalvaDati_PORTATILE-DEMO_2026-12-14_0915');
    expect(soloTesto(html())).toContain('La copia va in E:\\SalvaDati_PORTATILE-DEMO_2026-12-14_0915');
    expect(html()).toMatch(/<input[^>]*disabled=""[^>]*value="PORTATILE-DEMO"/);
    s.scegliUnita('F:\\'); // lì c'è solo la copia di un altro PC
    expect(html()).not.toContain('Nuova copia');
  });

  it('verifica, OneDrive e file in parallelo', async () => {
    const { s, html } = await apri();
    const scelta = (v: string) => html().match(new RegExp(`<input[^>]*value="${v}"[^>]*>`))?.[0].includes('checked=""');
    expect([scelta('completa'), scelta('rapida')]).toEqual([true, false]);
    s.imposta({ verifica: 'rapida', parallelo: 3 });
    expect([scelta('completa'), scelta('rapida')]).toEqual([false, true]);
    expect(html()).toContain('Scarica e copia anche i file solo online');
    expect(html()).toMatch(/<option value="3" selected="">3<\/option>/);
    expect(html().match(/<option /g)).toHaveLength(17); // automatico e da 1 a 16
    s.imposta({ verifica: 'completa', parallelo: 0 });
  });
});

describe('copie già presenti', () => {
  it('PC, percorso, data, stato e pulsanti', async () => {
    const html = (await apri()).html();
    const t = soloTesto(html);
    expect(t).toMatch(/PORTATILE-DEMO E:\\SalvaDati_PORTATILE-DEMO_2026-12-14_0915 14\/12\/2026 alle 09:15, copiati 12\.904 file, 28,7 GB completata Apri Rapporto MEGA/);
    expect(t).toMatch(/RECEPTION F:\\SalvaDati_RECEPTION_2026-11-30_1740 30\/11\/2026 alle 17:40, copiati 8\.211 file, 15,2 GB con errori Apri/);
    expect(spento(html, 'Apri')).toBe(false);
    expect(spento(html, 'Rapporto')).toBe(false);
    expect(spento(html, 'MEGA')).toBe(false);
    expect(pulsante(html, 'MEGA')).toContain('title="Ultimo caricamento: 14/12/2026 11:02"');
    expect(html).toContain('title="Manda questa copia su un account MEGA"'); // l'altra non c'è mai andata
    unita = { ...unita, copie: [] };
    expect((await apri()).html()).not.toContain('Copie già presenti');
  });

  it('ogni stato ha la sua parola', async () => {
    const [c] = unita.copie;
    const parole = { ok: 'completata', note: 'completata con note', avvisi: 'con errori', incompleta: 'non terminata', interrotta: 'interrotta', sconosciuto: 'esito non noto' } as const;
    unita = { ...unita, copie: Object.keys(parole).map((stato, i) => ({ ...c, percorso: `F:\\SalvaDati_${i}`, chiave: { ...c.chiave, pc: `PC${i}`, stato: stato as keyof typeof parole } })) };
    const t = soloTesto((await apri()).html());
    Object.values(parole).forEach((p, i) => expect(t).toMatch(new RegExp(`PC${i} F:\\\\SalvaDati_${i} [^P]*${p} `)));
  });
});

const lavoro = (stato: Partial<StatoCopia>, inCorso = true) => {
  info = { ...infoDemo, lavoro: { tipo: 'copia', inCorso, stato: { fase: 'analisi', verifica: 'completa', cartella: 'E:\\SalvaDati_PC_2026-12-21_1530', trovati: 0, ...stato } } };
};

describe('copia in corso', () => {
  it('analisi: conta i file', async () => {
    lavoro({ trovati: 1234, corrente: `${mario}\\Documents` });
    const html = (await apri()).html();
    const t = soloTesto(html);
    expect(t).toContain('Analisi: conto i file da copiare…');
    expect(t).toContain('1.234 file trovati');
    expect(t).toContain(`${mario}\\Documents`);
    expect(html).toMatch(/role="progressbar"/);
    expect(pulsante(html, 'Interrompi')).toBeDefined();
    expect(html).not.toContain('Avvia la copia');
  });

  it('copia: percentuale, file, velocità, tempo rimasto e file corrente', async () => {
    const corrente = `${mario}\\Videos\\festa.mp4`;
    lavoro({ fase: 'copia', trovati: 100, corrente, avanzamento: { fase: 'copia', file: 25, fileTotali: 100, byte: 3e9, byteTotali: 12e9, corrente, velocita: 100e6 } });
    const html = (await apri()).html();
    const t = soloTesto(html);
    expect(t).toContain('Copia in corso…');
    expect(t).toMatch(/25 di 100 file, 3,0 GB di 12,0 GB/);
    expect(t).toMatch(/100,0 MB\/s/);
    expect(t).toMatch(/tempo rimasto 1 min 30 s/);
    expect(t).toContain(corrente);
    expect(t).toContain('Destinazione: E:\\SalvaDati_PC_2026-12-21_1530');
    expect(html).toMatch(/role="progressbar"[^>]*aria-valuemax="100"[^>]*aria-valuenow="25"/);
    expect(html).toMatch(/aria-current="step"(?:(?!<\/li>).)*>Copia</);
  });

  it('ricaricata la pagina, il terzo passo ha ancora il nome della verifica con cui la copia è partita', async () => {
    const passi = async (verifica: 'completa' | 'rapida') => {
      lavoro({ fase: 'copia', trovati: 100, verifica });
      return soloTesto((await apri()).html());
    };
    expect(await passi('rapida')).toContain('Copia (in corso) Controllo (da fare)');
    expect(await passi('completa')).toContain('Copia (in corso) Verifica (da fare)');
  });

  it('confermato «Interrompi», il pulsante si spegne finché la copia si ferma', async () => {
    lavoro({ fase: 'copia', trovati: 100 });
    const { t, html } = await apri();
    expect(spento(html(), 'Interrompi')).toBe(false);
    void t.interrompi();
    expect(spento(html(), 'Interrompi')).toBe(true);
    expect(html()).toMatch(/role="status"[^>]*>Interrompo la copia…</);
  });

  it('verifica: rilegge dalla destinazione; appena cominciata non inventa velocità e tempo', async () => {
    lavoro({ fase: 'verifica', avanzamento: { fase: 'verifica', file: 0, fileTotali: 100, byte: 0, byteTotali: 0, corrente: '', velocita: 0 } });
    const html = (await apri()).html();
    const t = soloTesto(html);
    expect(t).toContain('Verifica: rileggo i file dalla destinazione…');
    expect(t).toContain('0 di 100 file riletti e confrontati con l\'originale');
    expect(t).not.toMatch(/NaN|Infinity|\/s/);
    expect(html).toMatch(/aria-valuenow="0"/);
  });

  it('prima di copiare chiede conferma degli avvisi, senza che un clic fuori scelga', async () => {
    lavoro({
      fase: 'conferma',
      avvisi: [{ id: 'spazio', titolo: 'Sulla destinazione non c\'è abbastanza spazio', testo: 'Mancano circa 3,0 GB.', passi: ['Annulla e libera spazio sull\'unità.', 'Oppure continua.'] }],
    });
    const html = (await apri()).html();
    expect(html).toMatch(/role="dialog" data-clic-fuori="false"/);
    expect(html).toContain('Prima di copiare, una cosa da sapere');
    expect(html).toContain('Sulla destinazione non c\'è abbastanza spazio');
    expect(html).toContain('Mancano circa 3,0 GB.');
    expect(html).toMatch(/<li>Annulla e libera spazio sull'unità\.<\/li><li>Oppure continua\.<\/li>/);
    expect(pulsante(html, 'Continua lo stesso')).toBeDefined();
    expect(pulsante(html, 'Annulla')).toBeDefined();
  });
});

describe('copia finita', () => {
  const inUso: Causa = { id: 'in-uso', numero: 1, titolo: 'File aperti da un programma', gravita: 'errore', perche: 'Un programma li tiene aperti.', passi: ['Chiudi il programma.', 'Riprova.'] };
  const esito = (p: Partial<EsitoCopia> = {}): EsitoCopia => ({
    testo: 'COMPLETATA', titolo: 'Copia completata', sotto: 'Tutti i 10 file sono nella copia.', stato: 'ok', copiati: 10, giaPresenti: 0, nonCopiati: 0, esclusi: 2, soloOnline: 0, byte: 5e9, gruppi: [], note: [], rapporto: 'E:\\r.txt', ...p,
  });
  const finita = async (p: Partial<EsitoCopia> = {}, errore?: string) => {
    lavoro({ fase: 'finita', esito: esito(p), errore }, false);
    return apri();
  };

  it('con errori: che cosa è rimasto fuori, perché e che cosa fare', async () => {
    const { html } = await finita({
      titolo: 'Copia completata, ma 25 file non copiati e 1 cartella non letta',
      stato: 'avvisi',
      nonCopiati: 25,
      gruppi: [{ causa: inUso, file: 25, cartelle: 1, byte: 2e6, esempi: Array.from({ length: 20 }, (_, i) => `C:\\f${i}.pst`) }],
    });
    const h = html();
    const t = soloTesto(h);
    expect(t).toContain('Copia completata, ma 25 file non copiati e 1 cartella non letta');
    expect(t).toMatch(/File aperti da un programma 25 file e 1 cartella, 2,0 MB/);
    expect(t).toMatch(/Perché Un programma li tiene aperti\./);
    expect(t).toMatch(/Cosa fare Chiudi il programma\. Riprova\./);
    expect(t).toMatch(/Che cosa è rimasto fuori C:\\f0\.pst .* C:\\f19\.pst … e altri 6: l'elenco completo è nel rapporto/);
    expect(spento(h, 'Riprova i file non copiati')).toBe(false);
    for (const b of ['Apri la copia', 'Apri il rapporto', 'Carica su MEGA', 'Nuova copia']) expect(spento(h, b)).toBe(false);
    expect(pulsante(h, 'Carica su MEGA')).toBeDefined();
    expect(t).toContain('Rimozione sicura dell\'hardware');
  });

  it('riuscita: niente da riprovare', async () => {
    const h = (await finita()).html();
    expect(soloTesto(h)).toMatch(/Copia completata Tutti i 10 file sono nella copia\./);
    expect(h).not.toContain('Riprova i file non copiati');
    expect(h).not.toContain('Riprendi la copia');
    expect(soloTesto(h)).toMatch(/copiati adesso 10/);
    expect(soloTesto(h)).toMatch(/esclusi di proposito 2/);
    expect(soloTesto(h)).toMatch(/dati nella copia 5,0 GB/);
  });

  it('interrotta: si riprende', async () => {
    const h = (await finita({ titolo: 'Copia interrotta', stato: 'interrotta', nonCopiati: 3 })).html();
    expect(spento(h, 'Riprendi la copia')).toBe(false);
    expect(h).not.toContain('Riprova i file non copiati');
  });

  it('una ripresa che non parte lascia il rapporto e il pulsante, con il motivo', async () => {
    const h = (await finita({ titolo: 'Copia interrotta', stato: 'interrotta' }, 'Non posso riprovare adesso. La destinazione E: non è raggiungibile: controlla che l\'unità sia collegata.')).html();
    expect(h).toMatch(/role="alert"(?:(?!<\/p>).)*Non posso riprovare adesso\. La destinazione E: non è raggiungibile/);
    expect(soloTesto(h)).toMatch(/Copia interrotta Tutti i 10 file/);
    expect(spento(h, 'Riprendi la copia')).toBe(false);
  });

  it('con le note e i loro passi', async () => {
    const h = (await finita({ stato: 'note', note: [{ titolo: '2 file solo online su OneDrive non copiati', testo: 'Stanno nel cloud.', voci: ['Primo passo', 'Secondo passo'] }, { titolo: 'Altro', testo: 'Senza voci.' }] })).html();
    expect(soloTesto(h)).toMatch(/2 file solo online su OneDrive non copiati Stanno nel cloud\. Primo passo Secondo passo Altro Senza voci\./);
  });

  it('un avviso non è un file rimasto fuori, ma si può riprovare', async () => {
    const con = async (gravita: Causa['gravita']) =>
      (await finita({ stato: 'note', gruppi: [{ causa: { ...inUso, id: 'modificato', titolo: 'File modificati mentre venivano copiati', gravita }, file: 1, byte: 10, esempi: ['C:\\a.txt'] }] })).html();
    const h = await con('avviso');
    expect(soloTesto(h)).toMatch(/File interessati C:\\a\.txt/);
    expect(h).not.toContain('Che cosa è rimasto fuori');
    expect(spento(h, 'Riprova i file non copiati')).toBe(false);
    expect(await con('nota')).not.toContain('Riprova i file non copiati');
  });

  it('se il rapporto non si è scritto lo dice', async () => {
    const h = (await finita({}, 'Non sono riuscito a scrivere il rapporto sulla destinazione: disco pieno.')).html();
    expect(h).toMatch(/role="alert"(?:(?!<\/p>).)*Non sono riuscito a scrivere il rapporto/);
  });

  it('«Nuova copia» torna alle scelte', async () => {
    const { s, html } = await finita();
    s.nuova();
    await attendi();
    expect(pulsante(html(), 'Avvia la copia')).toBeDefined();
    expect(html()).not.toContain('Tutti i 10 file sono nella copia.');
  });

  it('se la copia non è cominciata restano le scelte, con il motivo finché si cambia qualcosa', async () => {
    lavoro({ fase: 'finita', errore: 'La destinazione E: non è raggiungibile: controlla che l\'unità sia collegata.' }, false);
    const { s, html } = await apri();
    expect(html()).toMatch(/role="alert"(?:(?!<\/p>).)*La destinazione E: non è raggiungibile/);
    expect(pulsante(html(), 'Avvia la copia')).toBeDefined();
    s.scegliUnita('F:\\');
    expect(html()).not.toContain('non è raggiungibile');
  });

  it('un avvio o un «Riprova» rifiutato dice perché', async () => {
    const { s, html } = await finita({ stato: 'avvisi', nonCopiati: 1 });
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: 'C\'è già una copia in corso.' }), { status: 409 }));
    s.riprova();
    await attendi();
    expect(html()).toMatch(/role="alert"(?:(?!<\/p>).)*C'è già una copia in corso\./);
  });
});
