import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clinicScan } from '../src/demo/clinic';
import { demoScan } from '../src/demo/sample';
import { direttaDemo } from '../src/demo/diretta';
import type { LetturaWifi, MomentoVivo } from '../src/engine/diretta';
import type { StatoDiretta } from '../src/ui/api';
import { accogli, cambiata, segui, SPENTA, type Agente, type Sessione } from '../src/ui/diretta';
import { film, MIA, rete, T0, volte } from './wififinto';

const stato = (letture: LetturaWifi[], x: Partial<StatoDiretta> = {}): StatoDiretta => ({ attiva: true, inizio: 1, letture, reti: [MIA], cercato: T0, ...x });
/** Le stesse letture `ms` più tardi, numerate da `n`: un lavoro nuovo dell'agente. */
const dopo = (v: LetturaWifi[], ms: number, n = 1) => v.map((l, i) => ({ ...l, n: n + i, quando: l.quando + ms }));

describe('quello che arriva dall’agente', () => {
  it('ogni lettura buona è un momento, e la pagina è viva', () => {
    const s = accogli(SPENTA, stato(film(volte(3, {}))));
    expect(s).toMatchObject({ viva: true, perche: '' });
    expect(s.momenti.map((m) => m.quando)).toEqual([T0, T0 + 1000, T0 + 2000]);
    const t = accogli(s, stato(film(volte(5, {})).slice(3)));
    expect(t.momenti).toHaveLength(5);
    expect(t.momenti.slice(0, 3)).toEqual(s.momenti);
  });

  it('riaccesa, l’agente ricomincia da uno: le letture già viste non si ripetono, i numeri salgono sempre', () => {
    const v = film(volte(20, {})), s = accogli(SPENTA, stato(v)), uguale = accogli(s, stato(v));
    expect(uguale.momenti).toBe(s.momenti);
    const t = accogli(s, stato(dopo(film(volte(3, {})), 20_000), { inizio: 2 }));
    expect(t.letture.map((l) => l.n)).toEqual(Array.from({ length: 23 }, (_, i) => i + 1));
    expect(t.momenti).toHaveLength(23);
    // Le perdite si contano su letture di seguito, anche a cavallo dei due lavori.
    expect(t.momenti[22].c.no.persi).toBeUndefined();
  });

  it('se l’orologio del PC torna indietro si ricomincia', () => {
    const s = accogli(SPENTA, stato(film(volte(20, {})))), t = accogli(s, stato(dopo(film(volte(2, {})), -3_600_000), { inizio: 2 }));
    expect(t.momenti.map((m) => m.quando)).toEqual([T0 - 3_600_000, T0 - 3_599_000]);
    expect(t.viva).toBe(true);
  });

  it('se l’orologio torna indietro di poco non cambia niente: la striscia resta, e il tempo non va mai al contrario', () => {
    const v = film(volte(24, {})), s = accogli(SPENTA, stato(v.slice(0, 20))), t = accogli(s, stato(v.slice(20).map((l) => ({ ...l, quando: l.quando - 1500 }))));
    expect(t.momenti).toHaveLength(24);
    const ore = t.momenti.map((m) => m.quando);
    expect(ore.every((x, i) => !i || x > ore[i - 1])).toBe(true);
    expect(ore[23]).toBe(v[23].quando - 1500);
    // E quelle già viste restano già viste.
    expect(accogli(t, stato(v)).momenti).toBe(t.momenti);
  });

  it('riaccesa, finché non ha cercato le reti vale l’elenco di prima', () => {
    const s = accogli(SPENTA, stato(film(volte(8, {})))), t = accogli(s, stato(dopo(film(volte(2, { cerca: true })), 8000), { inizio: 2, reti: [], cercato: undefined }));
    expect([t.reti, t.cercato]).toEqual([[MIA], T0]);
    expect(t.momenti[9].risposte[1]).toMatchObject({ tono: 'ok', titolo: 'Canale libero' });
    // La prima volta non c'è niente da tenere.
    expect(accogli(SPENTA, stato(film([{ cerca: true }]), { reti: [], cercato: undefined })).momenti[0].risposte[1].titolo).toBe('Cerco le reti');
  });

  it('se Windows non risponde più lo dice: una lettura di dieci secondi fa non è «in diretta»', () => {
    const s = accogli(SPENTA, stato(film(volte(5, {}))), 1000);
    expect(accogli(s, stato([]), 9000)).toMatchObject({ viva: true, perche: '' });
    const ferma = accogli(s, stato([]), 12_000);
    expect(ferma).toMatchObject({ viva: false, perche: 'Windows non risponde. Se ha chiesto il permesso per la posizione, rispondi' });
    // Se riprende, si riparte.
    expect(accogli(ferma, stato(film(volte(6, {})).slice(5)), 13_000)).toMatchObject({ viva: true, perche: '' });
    // Fermata da un altro lavoro il motivo è quello, per quanto duri.
    expect(accogli(s, stato([], { attiva: false, motivo: 'è partito un test del PC' }), 60_000)).toMatchObject({ viva: false, perche: 'è partito un test del PC' });
    // Tornando sulla pagina dopo un po' un lavoro nuovo non è fermo: sta partendo.
    expect(accogli(s, stato([], { inizio: 2 }), 60_000).viva).toBe(true);
  });

  it('tiene cinque minuti', () => {
    const s = accogli(SPENTA, stato(film(volte(310, {}))));
    expect([s.letture.length, s.momenti.length, s.momenti[0].quando]).toEqual([300, 300, T0 + 10_000]);
  });

  it('un errore di Windows tiene l’ultima cosa detta; se è il primo, dice perché non c’è niente', () => {
    const rotta = { rssiDbm: undefined, errore: 'servizio non disponibile' };
    const s = accogli(SPENTA, stato(film([{}, {}, rotta])));
    expect(s).toMatchObject({ viva: true, perche: '' });
    expect(s.momenti).toHaveLength(2);
    expect(accogli(SPENTA, stato(film([rotta])))).toMatchObject({ viva: false, perche: 'servizio non disponibile', momenti: [] });
  });

  it('ferma, dice perché finché non riparte', () => {
    const s = accogli(SPENTA, stato(film(volte(3, {})))), ferma = accogli(s, stato([], { attiva: false, motivo: 'è partito un test del PC' }));
    expect(ferma).toMatchObject({ viva: false, perche: 'è partito un test del PC' });
    expect(ferma.momenti).toBe(s.momenti);
    const rifiuto = accogli(ferma, 'C’è un test del PC in corso');
    expect(rifiuto).toMatchObject({ viva: false, perche: 'C’è un test del PC in corso' });
    // Riaccesa ma senza una lettura nuova: il perché resta, la pagina non finge di essere viva.
    const vuota = accogli(rifiuto, stato([]));
    expect(vuota).toMatchObject({ viva: false, perche: 'C’è un test del PC in corso' });
    expect(accogli(vuota, stato(dopo(film([{}]), 30_000), { inizio: 2 }))).toMatchObject({ viva: true, perche: '' });
  });

  it('una richiesta senza letture nuove non spegne la pagina, e lo stesso elenco di reti resta lo stesso', () => {
    const s = accogli(SPENTA, stato(film(volte(3, {})))), t = accogli(s, stato([], { reti: [{ ...MIA }] }));
    expect(t.viva).toBe(true);
    expect(t.reti).toBe(s.reti);
    expect(accogli(s, stato([], { reti: [MIA, rete('Bar', 40, -60)] })).reti).toHaveLength(2);
  });
});

describe('la nota di una stella che cambia', () => {
  const momenti = (v: LetturaWifi[]) => accogli(SPENTA, stato(v)).momenti;
  const cambi = (m: MomentoVivo[]) => m.map((_, i) => cambiata(m.slice(0, i + 1))).filter((x) => x !== undefined);

  it('suona per la stella che cambia giudizio, e dice quanto va male', () => {
    expect(cambi(momenti(film([...volte(20, {}), ...volte(6, { rssiDbm: -84 })])))).toEqual([{ i: 0, tono: 'problema' }]);
    expect(cambi(momenti(film(volte(20, {}))))).toEqual([]);
  });
  it('non a cavallo di un vuoto', () => {
    const v = film([...volte(20, {}), ...volte(6, { rssiDbm: -84 })]);
    expect(cambi(momenti([...v.slice(0, 20), ...dopo(v.slice(20), 60_000, 21)]))).toEqual([]);
  });
});

describe('il giro delle richieste', () => {
  const fatte: string[] = [];
  let risposte: ((dopo: number) => StatoDiretta | Promise<StatoDiretta>)[] = [], rifiuta: Error | null = null;
  const agente: Agente = {
    avvia: async () => {
      fatte.push('avvia');
      if (rifiuta) throw rifiuta;
    },
    stato: async (n) => (fatte.push(`stato ${n}`), (risposte.length > 1 ? risposte.shift()! : risposte[0])(n)),
    cerca: async () => undefined,
    ferma: async () => void fatte.push('ferma'),
  };
  const arrivati: (StatoDiretta | string)[] = [];
  let smetti = () => {};
  const parti = () => (smetti = segui(agente, (x) => arrivati.push(x)));
  const pagina = { hidden: false };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('document', pagina);
    [fatte, arrivati].forEach((v) => (v.length = 0));
    pagina.hidden = false;
    rifiuta = null;
    risposte = [() => stato([])];
  });
  afterEach(async () => {
    smetti();
    await vi.advanceTimersByTimeAsync(0);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const passano = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it('accende una volta, poi chiede ogni secondo quello che non ha', async () => {
    risposte = [() => stato(film(volte(3, {}))), () => stato(film(volte(4, {})).slice(3))];
    parti();
    await passano(0);
    expect(fatte).toEqual(['avvia', 'stato 0']);
    await passano(2000);
    expect(fatte).toEqual(['avvia', 'stato 0', 'stato 3', 'stato 4']);
  });

  it('se si ferma la riaccende dopo tre secondi, da capo', async () => {
    risposte = [() => stato(film(volte(3, {})), { attiva: false, motivo: 'è partito un test del PC' }), () => stato([], { inizio: 2 })];
    parti();
    await passano(2900);
    expect(fatte).toEqual(['avvia', 'stato 0']);
    await passano(200);
    expect(fatte.slice(2)).toEqual(['avvia', 'stato 3', 'stato 0']);
    // Appena riaccesa non ha ancora letto niente: si continua a chiedere da capo, non dal numero di prima.
    await passano(1000);
    expect(fatte.slice(5)).toEqual(['stato 0']);
  });

  it('se un’altra pagina la spegne e la riaccende, chiede da capo invece di aspettare i numeri che aveva', async () => {
    risposte = [() => stato(film(volte(30, {}))), (n) => stato(film(volte(4, {})).slice(n), { inizio: 2 })];
    parti();
    await passano(1000);
    expect(fatte).toEqual(['avvia', 'stato 0', 'stato 30', 'stato 0']);
    expect((arrivati[1] as StatoDiretta).letture).toHaveLength(4);
    await passano(1000);
    expect(fatte.slice(4)).toEqual(['stato 4']);
  });

  it('se l’agente dice di no lo racconta e riprova', async () => {
    rifiuta = new Error('C’è un test del PC in corso');
    parti();
    await passano(0);
    expect(arrivati).toEqual(['C’è un test del PC in corso']);
    rifiuta = null;
    await passano(3000);
    expect(fatte).toEqual(['avvia', 'avvia', 'stato 0']);
  });

  it('passata un’ora non riparte da sola', async () => {
    risposte = [() => stato([], { attiva: false, scaduta: true, motivo: 'dopo un’ora la lettura si ferma da sola' })];
    parti();
    await passano(60_000);
    expect(fatte).toEqual(['avvia', 'stato 0']);
    expect(arrivati).toHaveLength(1);
  });

  it('con la pagina nascosta non chiede niente; quando torna riaccende subito', async () => {
    parti();
    await passano(1000);
    pagina.hidden = true;
    fatte.length = 0;
    await passano(20_000);
    expect(fatte).toEqual([]);
    pagina.hidden = false;
    await passano(1000);
    expect(fatte).toEqual(['avvia', 'stato 0']);
  });

  it('uscendo la ferma, ma solo dopo le richieste in viaggio; e chi rientra aspetta', async () => {
    let arriva = (_: StatoDiretta) => {};
    risposte = [() => new Promise((si) => (arriva = si)), () => stato([])];
    parti();
    await passano(0);
    smetti();
    parti();
    await passano(500);
    expect(fatte).toEqual(['avvia', 'stato 0']);
    arriva(stato([]));
    await passano(0);
    expect(fatte).toEqual(['avvia', 'stato 0', 'ferma', 'avvia', 'stato 0']);
    // Quello che arriva dopo l'uscita non conta.
    expect(arrivati).toHaveLength(1);
  });
});

describe('le reti dimostrative', () => {
  /** Fa girare l'agente finto per `secondi`, una richiesta al secondo. */
  const gira = async (scan: typeof demoScan, secondi: number) => {
    let ora = T0, s: Sessione = SPENTA;
    const a = direttaDemo(scan, () => ora);
    await a.avvia();
    for (let i = 0; i < secondi; i++, ora += 1000) s = accogli(s, await a.stato(s.letture.length));
    return { s, a, avanti: async () => ((ora += 1000), (s = accogli(s, await a.stato(s.letture.length)))) };
  };

  it('la Casa ha il canale affollato: i numeri si muovono, il giudizio no', async () => {
    const { s } = await gira(demoScan, 90), v = s.momenti.slice(12);
    expect(s.viva).toBe(true);
    expect(new Set(v.map((m) => m.frase.id))).toEqual(new Set(['affollato']));
    expect(new Set(v.map((m) => m.risposte.map((r) => r.tono).join()))).toEqual(new Set(['ok,attenzione,problema,attenzione']));
    expect([...new Set(v.map((m) => m.c.rssi))].sort()).toEqual([-70, -71, -72]);
    expect(v[20].c.no).toEqual({});
  });

  it('nella Clinica il PC resta attaccato all’access point lontano, poi passa a quello vicino', async () => {
    const { s } = await gira(clinicScan, 60), v = s.momenti;
    expect(v[30].frase.id).toBe('lontano');
    const cambio = v.findIndex((m) => m.frase.id === 'passaggio');
    expect(cambio).toBeGreaterThan(35);
    expect(cambio).toBeLessThan(50);
    expect(v[cambio].frase.perche).toMatch(/più forte di \d+ dB/);
    expect(v[59].risposte[0].tono).toBe('ok');
  });

  it('due giri uguali danno gli stessi numeri', async () => {
    const [a, b] = [await gira(clinicScan, 20), await gira(clinicScan, 20)];
    expect(a.s.letture).toEqual(b.s.letture);
  });

  it('la ricerca delle reti dura qualche secondo e si vede', async () => {
    const { s, a, avanti } = await gira(demoScan, 20), era = s.cercato;
    await a.cerca();
    const v = [await avanti(), await avanti(), await avanti(), await avanti(), await avanti(), await avanti()];
    expect(v[0].letture.at(-1)!.cerca).toBe(true);
    expect(v[5].letture.at(-1)!.cerca).toBeFalsy();
    expect(v[5].cercato).toBeGreaterThan(era!);
  });
});
