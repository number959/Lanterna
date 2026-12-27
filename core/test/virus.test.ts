import { createElement } from 'react';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clinicScan } from '../src/demo/clinic';
import { demoScan } from '../src/demo/sample';
import { threatType } from '../src/engine';
import { agenteDemo } from '../src/demo/trasferimento';
import type { DefenderResult, DefenderState, Preparazione } from '../src/ui/api';
import { defender, startDefender } from '../src/ui/defender';
import { controllabili, limiti, VirusCard } from '../src/ui/virus';
import { FOGLI, fogliDi } from '../src/ui/cielo/fogli';
import { SchedaRitorno } from '../src/ui/trasferimento/ritorno';
import { ritornoDi } from '../src/ui/trasferimento/scelte-ritorno';
import { trasferimento } from '../src/ui/trasferimento/stato';
import type { ViewProps } from '../src/ui/views';

// Il controllo virus: che cosa si può controllare, com'è andata, e i file infetti di una copia che restano fuori dal ritorno.

const PENNA = 'E:\\', COPIA = 'E:\\SalvaDati_PORTATILE-DEMO_2026-12-14_0915', INFETTO = `${COPIA}\\C\\Users\\mario\\Downloads\\attivatore.zip`;
const pulito = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const vede = (x: ReactElement) => pulito(renderToStaticMarkup(x));
const testo = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const pulsante = (html: string, scritta: string) => [...html.matchAll(/(<button[^>]*>)((?:(?!<\/button>).)*)<\/button>/g)].find((x) => testo(x[2]).trim() === scritta)?.[1];

/** Le richieste fatte all'agente e le risposte di /api/defender, una per ogni lettura dello stato: l'ultima resta. */
let richieste: [string, unknown][], stati: DefenderState[], rifiuta: string;
beforeEach(() => {
  richieste = [];
  stati = [{ running: false }];
  rifiuta = '';
  vi.useFakeTimers();
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const via = `${init.method ?? 'GET'} ${url}`, corpo = init.body ? JSON.parse(init.body as string) : undefined;
    richieste.push([via, corpo]);
    if (rifiuta && via === 'POST api/defender') return new Response(JSON.stringify({ error: rifiuta }), { status: 409 });
    const r = via === 'GET api/defender' ? (stati.length > 1 ? stati.shift() : stati[0]) : via === 'GET api/trasferimento/ritorno' ? await agenteDemo.ritorno() : via === 'POST api/trasferimento/ritorno/leggi' ? await agenteDemo.leggiCopia(corpo.copia) : via === 'POST api/trasferimento/ritorno/anteprima' ? await agenteDemo.anteprima(corpo) : { started: true };
    return new Response(JSON.stringify(r));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const esito = (path: string, found: DefenderResult['found'] = [], message = found.length ? 'Trovata 1 minaccia.' : 'Nessuna minaccia trovata.'): DefenderResult => ({
  action: 'custom', startedAt: '2026-12-26T22:30:00Z', durationMs: 75_000, message, newThreats: found.length, threats: null, path, found,
});
const minaccia = [{ name: 'HackTool:Win32/AutoKMS', files: [INFETTO] }];
const niente = () => undefined;
const scheda = (live = true) => createElement(VirusCard, { scan: demoScan, live, source: live ? 'agent' : 'demo', go: niente } as unknown as ViewProps);
/** Un controllo dall'inizio alla fine. */
async function controlla(path: string, st: DefenderState[]) {
  stati = st;
  startDefender(true, 'custom', { path });
  await vi.advanceTimersByTimeAsync(1000 * st.length + 50);
}

describe('la scheda', () => {
  it('sta in «Difese» se c\'è Defender, e non in un rapporto aperto da un file', () => {
    const p = (pc: object, source = 'agent') => ({ scan: { ...demoScan, pc: { ...demoScan.pc, ...pc } }, source }) as unknown as ViewProps;
    const ce = (x: ViewProps) => FOGLI.router.find((f) => f.id === 'controllo-virus')!.se!(x);
    expect(ce(p({}))).toBeTruthy();
    expect(ce(p({ defender: undefined }))).toBeFalsy();
    expect(ce(p({}, 'file'))).toBeFalsy();
    expect(fogliDi({ ...p({}), analysis: { findings: [] } } as unknown as ViewProps, 'router', 'difese').map((f) => f.id).join()).toContain('antivirus,controllo-virus');
  });

  it('dice prima di partire che non cancella e non sposta niente', () => {
    const h = vede(scheda());
    expect(testo(h)).toMatch(/non cancella e non sposta niente/);
    expect(pulsante(h, 'Scegli una cartella…')).toBeDefined();
    expect(pulsante(h, 'Interrompi')).toBeUndefined();
  });

  it('chiede all\'agente di controllare quel percorso, e intanto si può solo interrompere', async () => {
    stati = [{ running: true, action: 'custom', path: PENNA }];
    startDefender(true, 'custom', { path: PENNA });
    await vi.advanceTimersByTimeAsync(10);
    expect(richieste[0]).toEqual(['POST api/defender', { action: 'custom', path: PENNA }]);
    const h = vede(scheda());
    expect(testo(h)).toMatch(/Aggiorno Microsoft Defender da 0:0\d, poi controllo E:\\/);
    expect(pulsante(h, 'Interrompi')).toBeDefined();
    expect(pulsante(h, 'Scegli una cartella…')).toMatch(/disabled/);
    stati = [{ running: false, action: 'custom', error: 'operazione interrotta' }];
    await vi.advanceTimersByTimeAsync(1100);
    const dopo = vede(scheda());
    expect(testo(dopo)).toContain('Controllo di E:\\ interrotto.');
    expect(dopo).not.toContain('role="alert"');
  });

  it('niente trovato: lo dice con che cosa ha guardato e quanto ci ha messo', async () => {
    await controlla(PENNA, [{ running: false, action: 'custom', result: esito(PENNA) }]);
    const t = testo(vede(scheda()));
    expect(t).toMatch(/Nessuna minaccia trovata in E:\\/);
    expect(t).toMatch(/Controllo delle \d\d:\d\d, durato 1 min 15 s\./);
    expect(t).toMatch(/una minaccia appena nata può sfuggire/);
  });

  it('l\'esito è della cartella guardata davvero, anche se un\'altra finestra ne ha appena controllata un\'altra', async () => {
    await controlla(PENNA, [{ running: false, action: 'custom', result: esito('F:\\') }]);
    expect(testo(vede(scheda()))).toMatch(/Nessuna minaccia trovata in F:\\/);
  });

  it('una minaccia: il nome, che cosa vuol dire, dove sta e che cosa fare', async () => {
    await controlla(PENNA, [{ running: false, action: 'custom', result: esito(PENNA, minaccia) }]);
    const h = vede(scheda()), t = testo(h);
    expect(t).toMatch(/Trovata 1 minaccia in E:\\/);
    expect(t).toContain('HackTool:Win32/AutoKMS');
    expect(t).toContain('aggirare una licenza');
    expect(t).toContain(INFETTO);
    expect(t).toMatch(/Il file è ancora al suo posto: non aprirlo/);
    // Mai solo con il colore.
    expect(h).toMatch(/<svg(?:(?!<\/svg>).)*<\/svg>(?:<[^>]*>)*\s*(?:<[^>]*>)*Trovata 1 minaccia/);
  });

  it('con tante minacce ne elenca una parte e dice quante mancano', async () => {
    const tante = Array.from({ length: 140 }, (_, i) => ({ name: `Trojan:Win32/Prova${i}`, files: [`E:\\${i}.exe`] }));
    await controlla(PENNA, [{ running: false, action: 'custom', result: esito(PENNA, tante, 'Trovate 140 minacce.') }]);
    const t = testo(vede(scheda()));
    expect(t).toContain('Trovate 140 minacce in E:\\');
    expect(t).toContain('E altre 40.');
    expect(t).not.toContain('Prova100');
  });

  it('un errore si legge, e chi non può partire lo dice', async () => {
    await controlla('F:\\', [{ running: false, action: 'custom', error: "l'unità non è pronta (0x80070015)" }]);
    const h = vede(scheda());
    expect(testo(h)).toContain("Controllo di F:\\ non riuscito: l'unità non è pronta (0x80070015).");
    expect(h).toContain('role="alert"');
    rifiuta = "C'è già un'operazione di Defender in corso";
    startDefender(true, 'custom', { path: 'F:\\' });
    await vi.advanceTimersByTimeAsync(10);
    expect(testo(vede(scheda()))).toContain("C'è già un'operazione di Defender in corso");
  });

  it('i percorsi non entrano nel rapporto', async () => {
    const prima = JSON.stringify(demoScan), scritti: string[] = [];
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: (_: string, v: string) => scritti.push(v), removeItem: niente });
    await controlla(PENNA, [{ running: false, action: 'custom', result: esito(PENNA, minaccia) }]);
    vede(scheda());
    expect(JSON.stringify(demoScan)).toBe(prima);
    expect(scritti.join()).not.toContain('attivatore');
  });
});

describe('con che cosa guarda Defender', () => {
  const tutto: Preparazione = { updated: true, signatureAgeDays: 0, cloud: true, network: 'ok' };
  const dice = (p: Partial<Preparazione>) => limiti({ ...tutto, ...p });
  const con = (prep: Preparazione, found = [] as typeof minaccia): DefenderState => ({ running: false, action: 'custom', result: { ...esito(PENNA, found), prep } });

  it('prima si aggiorna, poi guarda: i due tempi si contano da capo', async () => {
    stati = [{ running: true, action: 'custom', path: PENNA }];
    startDefender(true, 'custom', { path: PENNA });
    await vi.advanceTimersByTimeAsync(125_000);
    expect(testo(vede(scheda()))).toMatch(/Aggiorno Microsoft Defender da 2:0\d, poi controllo E:\\/);
    stati = [{ running: true, action: 'custom', path: PENNA, prep: tutto, startedAt: new Date().toISOString() }];
    await vi.advanceTimersByTimeAsync(3000);
    const t = testo(vede(scheda()));
    expect(t).toMatch(/Controllo E:\\ da 0:0\d/);
    expect(t).toContain('Firme aggiornate, protezione cloud accesa.');
    stati = [con(tutto)];
    await vi.advanceTimersByTimeAsync(1100);
    const h = vede(scheda());
    expect(testo(h)).toMatch(/Nessuna minaccia trovata in E:\\.*Firme aggiornate, protezione cloud accesa\./);
    expect(h).toContain('c-ok');
  });

  it('firme di una settimana non sono «aggiornate»: si dice quanti giorni hanno', async () => {
    stati = [con({ ...tutto, signatureAgeDays: 5 })];
    startDefender(true, 'custom', { path: PENNA });
    await vi.advanceTimersByTimeAsync(1100);
    expect(testo(vede(scheda()))).toContain('Firme di 5 giorni fa, protezione cloud accesa.');
  });

  it('se riconosce meno lo dice già mentre guarda, e poi nell\'esito, dove la stella non è più quella buona', async () => {
    const prep: Preparazione = { updated: false, updateError: 'non è finito in tempo', signatureAgeDays: 12, cloud: true, network: 'offline' };
    stati = [{ running: true, action: 'custom', path: PENNA, prep }];
    startDefender(true, 'custom', { path: PENNA });
    await vi.advanceTimersByTimeAsync(1100);
    const avviso = /Manca Internet: così Defender non si aggiorna e riconosce meno minacce.*12 giorni fa.*ripeti il controllo/;
    expect(testo(vede(scheda()))).toMatch(avviso);
    stati = [con(prep)];
    await vi.advanceTimersByTimeAsync(1100);
    const h = vede(scheda());
    expect(testo(h)).toMatch(avviso);
    expect(h).not.toContain('c-ok');
    expect(h).toContain('c-warn');
    // Una minaccia trovata resta la cosa più grave.
    await controlla(PENNA, [con(prep, minaccia)]);
    expect(vede(scheda())).toMatch(/c-crit(?:(?!<\/h3>).)*Trovata 1 minaccia/);
  });

  it('dice perché, in parole semplici, e che cosa fare', () => {
    expect(dice({})).toEqual([]);
    expect(dice({ network: 'offline' })).toEqual([['warn', expect.stringMatching(/^Manca Internet: così Defender riconosce meno/)]]); // firme da un server della rete locale
    expect(dice({ cloud: false })).toEqual([['warn', expect.stringMatching(/protezione cloud di Defender è spenta.*Sicurezza di Windows > .*Protezione fornita dal cloud\. Se lì non si può cambiare, la decide chi gestisce il PC/)]]);
    expect(dice({ network: 'blocked' })).toEqual([['warn', expect.stringMatching(/^Internet c'è, ma da qui il servizio cloud.*firewall.*Se è così/)]]);
    // Con un altro antivirus Defender passivo non usa il cloud: accenderlo non serve.
    expect(dice({ passive: true, cloud: false, network: 'offline', updated: false, updateError: 'x', signatureAgeDays: 9 }).map(([, t]) => t)).toEqual([
      expect.stringMatching(/altro antivirus.*modalità passiva/),
      'Le firme di Defender non si sono aggiornate: x. Sono di 9 giorni fa.',
    ]);
    expect(dice({ updated: false, updateError: 'il servizio Windows Update è disattivato', signatureAgeDays: 1 })).toEqual([['warn', expect.stringMatching(/non si sono aggiornate: il servizio Windows Update è disattivato\..* di ieri/)]]);
    expect(dice({ updated: false, updateError: 'x', signatureAgeDays: undefined })).toEqual([['warn', 'Le firme di Defender non si sono aggiornate: x.']]);
    // Aggiornate, ma vecchie: di solito decide un server dell'azienda.
    expect(dice({ signatureAgeDays: 8 })).toEqual([['warn', expect.stringMatching(/8 giorni fa.*server dell'azienda/)]]);
    expect(dice({ signatureAgeDays: 7 })).toEqual([]);
    // Senza Internet e con un server dell'azienda fermo l'età si dice una volta sola, con la causa giusta: collegarsi non basta.
    expect(dice({ network: 'offline', signatureAgeDays: 12 }).map(([, t]) => t)).toEqual([
      expect.stringMatching(/^Manca Internet: (?!.*12 giorni)/),
      expect.stringMatching(/12 giorni fa.*server dell'azienda/),
    ]);
    // Un'età che non si legge non è «di oggi».
    expect(dice({ signatureAgeDays: undefined })).toEqual([['unknown', expect.stringMatching(/quanto sono vecchie/)]]);
    // Firme di oggi: non è un allarme.
    expect(dice({ updated: false, updateError: 'x', signatureAgeDays: 0 })).toEqual([['info', expect.stringMatching(/meno di un giorno/)]]);
    // Quello che non si è letto non è «acceso».
    expect(dice({ cloud: undefined })).toEqual([['unknown', expect.stringMatching(/non misurata/)]]);
    expect(dice({ network: undefined })).toEqual([['unknown', expect.stringMatching(/non riesce a provarlo.*proxy.*data del PC/)]]);
    // Due motivi insieme si leggono tutti e due.
    expect(dice({ cloud: false, network: 'offline', updated: false }).map(([s]) => s)).toEqual(['warn', 'warn']);
  });
});

describe('le unità', () => {
  it('prima le penne, il disco di Windows per ultimo, senza la rete e quelle che non si leggono', async () => {
    const { unita } = await agenteDemo.unita(), [c, e, f] = unita;
    expect(controllabili([c, { ...f, radice: 'Z:\\', tipo: 'rete' }, f, { ...e, radice: 'G:\\', errore: 'bloccata' }, e]).map((u) => u.radice)).toEqual(['E:\\', 'F:\\', 'C:\\']);
  });
});

describe('che cosa vuol dire il nome', () => {
  it('spiega i tipi di Microsoft in parole semplici', () => {
    expect(threatType('Ransom:Win32/StopCrypt.PAK!MTB')?.testo).toMatch(/riscatto/);
    expect(threatType('TrojanSpy:Win32/Usteal')?.testo).toMatch(/password/);
    expect(threatType('TrojanDownloader:Win32/Upatre')?.testo).toMatch(/finge di essere/);
    expect(threatType('PUABundler:Win32/Prova')).toMatchObject({ sev: 'warn', testo: expect.stringMatching(/non è un virus/) });
    expect(threatType('Virus:DOS/EICAR_Test_File')?.testo).toMatch(/file di prova/);
    // Un tipo che non si conosce non si inventa.
    expect(threatType('Behavior:Win32/Prova')).toBeUndefined();
  });
});

describe('la copia, prima del ritorno', () => {
  async function apri(agente = true) {
    const t = trasferimento(agente);
    await t.dopoAzione();
    const s = ritornoDi(t, agente);
    s.scegliCopia(COPIA);
    await s.avanti();
    await s.avanti();
    s.imposta({ oneDrive: 'dati' });
    await vi.advanceTimersByTimeAsync(10);
    return { s, html: () => vede(createElement(SchedaRitorno, { t, agente })) };
  }

  it('si controlla da «Controlla», e intanto il ritorno non parte', async () => {
    const { html } = await apri();
    expect(pulsante(html(), 'Controlla la copia')).toBeDefined();
    expect(pulsante(html(), 'Avvia il ritorno')).not.toMatch(/disabled/);
    stati = [{ running: true, action: 'custom', path: COPIA }];
    startDefender(true, 'custom', { path: COPIA });
    await vi.advanceTimersByTimeAsync(10);
    expect(pulsante(html(), 'Avvia il ritorno')).toMatch(/disabled/);
    stati = [{ running: false, action: 'custom', result: esito(COPIA, minaccia) }];
    const anteprime = () => richieste.filter(([via]) => via.endsWith('/anteprima')).length, prima = anteprime();
    await vi.advanceTimersByTimeAsync(1100);
    expect(anteprime()).toBe(prima + 1); // ora sa che cosa resta nella copia
    expect(testo(html())).toMatch(/Trovata 1 minaccia/);
    expect(testo(html())).toContain('Il file resta nella copia: sul PC nuovo non arriva.');
    expect(pulsante(html(), 'Avvia il ritorno')).not.toMatch(/disabled/);
  });

  it('vale anche il controllo di tutta la penna, ma non quello di un\'altra unità', async () => {
    const { html } = await apri();
    await controlla('F:\\', [{ running: false, action: 'custom', result: esito('F:\\') }]);
    expect(testo(html())).not.toMatch(/Nessuna minaccia trovata/);
    await controlla(PENNA, [{ running: false, action: 'custom', result: esito(PENNA, [{ name: 'Trojan:Win32/Prova', files: ['E:\\fuori.exe'] }]) }]);
    // La minaccia sta sulla penna ma non nella copia.
    expect(testo(html())).toMatch(/Nessuna minaccia trovata nella copia/);
  });
});

describe('i dati dimostrativi', () => {
  it('la penna ha un file infetto, che da allora resta nella copia', async () => {
    startDefender(false, 'custom', { path: PENNA });
    await vi.advanceTimersByTimeAsync(20_000);
    const r = defender().controllo!.result!;
    expect(r.found!.flatMap((f) => f.files)).toEqual([INFETTO]);
    expect(limiti(r.prep!)).toEqual([]);
    const { esclusi } = await agenteDemo.anteprima({ copia: COPIA, scelte: { assegnate: {}, inOriginale: [], profilo: 'mario', oneDrive: 'dati', server: '', vecchiaOneDrive: false, appData: false, nascostiSistema: false, rileggi: false, zona: true, parallelo: 0 } });
    expect(esclusi[0]).toMatchObject({ regola: 'minaccia trovata da Microsoft Defender', file: 1 });
    expect(richieste.filter(([via]) => via.includes('defender'))).toEqual([]);
  });

  it('nella Clinica c\'è un altro antivirus: Defender è passivo, e il controllo lo dice', async () => {
    startDefender(false, 'custom', { path: PENNA, scan: clinicScan });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(limiti(defender().controllo!.result!.prep!)).toEqual([['warn', expect.stringMatching(/altro antivirus/)]]);
  });
});
