import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CASA, Cielo, type StellaScena } from '../src/ui/cielo/cielo';
import { BATTITO } from '../src/ui/apertura/regia';
import { accendi, type Aria } from '../src/ui/cielo/corpi';
import { disegna, type Disegno, type Stato } from '../src/ui/cielo/disegni';
import { FIGURE, icona, type PaginaId } from '../src/ui/cielo/figure';
import { dadi, type P3 } from '../src/ui/cielo/lib';
import { haLuce, nomi, Nuvola, Scena } from '../src/ui/cielo/luce';
import { tela } from './telafinta';

// Il cielo si prova senza schermo: figure, disegni e gesti sono conti. Come si vede si guarda nel browser (core/prove/cielo.cjs).

const PAGINE = Object.keys(FIGURE) as PaginaId[];

describe('figure', () => {
  it('ogni pagina ha quattro stelle grandi, fili tra stelle che esistono e sta dentro lo schermo', () => {
    expect(PAGINE).toHaveLength(12);
    for (const id of PAGINE) {
      const { n, f, s } = FIGURE[id];
      expect(n.length, id).toBeGreaterThanOrEqual(4);
      expect(s, id).toHaveLength(4);
      for (const q of f) for (const i of q) expect(n[i], `${id}: ${q.join()}`).toBeDefined();
      for (const [x, y] of n) expect(Math.abs(x) <= 1.3 && Math.abs(y) <= 1, `${id}: ${x} ${y}`).toBe(true);
    }
  });

  it('nel menu una stella malata è più grossa e i suoi fili sono strappati: si riconosce senza colori', () => {
    const sana = icona('pc'), malata = icona('pc', [undefined, 'problema']);
    expect(sana.match(/<circle/g)).toHaveLength(4);
    expect(sana).not.toContain('r="3.4"');
    expect(malata.match(/r="3.4"/g)).toHaveLength(1);
    expect(malata).toContain('data-tono="problema"');
    expect(malata).not.toBe(sana);
  });
});

describe('corpi di luce', () => {
  const ALTRE = PAGINE.filter((p) => p !== 'overview'), quattro = (v: number) => [v, v, v, v];
  beforeEach(() => {
    vi.stubGlobal('document', { createElement: () => tela() });
    vi.stubGlobal('Path2D', class {});
  });
  afterEach(() => vi.unstubAllGlobals());
  const acceso = (id: PaginaId, m = quattro(0), t = quattro(-0.45), l = quattro(1)) => {
    const n = new Nuvola(true);
    accendi(n, id, { m, t, l }, 2, 1, 1, 1, (x, y, z) => [x, y, z]);
    return Array.from({ length: n.n }, (_, i) => ({ x: n.a[i * 6], y: n.a[i * 6 + 1], luce: n.a[i * 6 + 4], tono: n.a[i * 6 + 5] })).filter((q) => q.tono !== Math.fround(0.16)); // senza le scintille, che restano bianche
  };
  const mezzo = (v: { tono: number }[]) => v.map((q) => q.tono).sort((a, b) => a - b)[v.length >> 1];

  it('ognuna delle undici costellazioni ha un corpo di polvere, dentro lo schermo', () => {
    for (const id of ALTRE) {
      const v = acceso(id);
      expect(v.length > 1500 && v.length < 6500, `${id}: ${v.length} granelli`).toBe(true);
      expect(v.every((q) => Math.abs(q.x) < 1.5 && Math.abs(q.y) < 1.3 && Number.isFinite(q.luce) && Number.isFinite(q.tono)), id).toBe(true);
    }
  });

  it('la polvere prende il colore della stella malata che ha vicino, e solo quella', () => {
    for (const id of ALTRE)
      for (let i = 0; i < 4; i++) {
        const [sx, sy] = FIGURE[id].n[i], uno = (a: number, b: number) => quattro(b).map((v, j) => (j === i ? a : v)), sana = acceso(id), malata = acceso(id, uno(1, 0), uno(1, -0.45));
        const vicini = (v: typeof sana) => v.filter((q) => Math.hypot(q.x - sx, q.y - sy) < 0.25), lontani = (v: typeof sana) => v.filter((q) => Math.hypot(q.x - sx, q.y - sy) > 0.95);
        expect(vicini(malata).length, `${id} ${i}: c’è polvere vicino alla stella`).toBeGreaterThan(20);
        expect(mezzo(vicini(malata)), `${id} ${i}: vicino`).toBeGreaterThan(0.6);
        expect(mezzo(vicini(sana)), `${id} ${i}: da sana`).toBeLessThan(0.2);
        if (lontani(sana).length) expect(mezzo(lontani(malata)) - mezzo(lontani(sana)), `${id} ${i}: lontano`).toBeLessThan(0.15);
      }
  });

  it('se le stelle si spengono si spegne anche il corpo', () => {
    const luce = (v: { luce: number }[]) => v.reduce((a, q) => a + q.luce, 0);
    for (const id of ALTRE) expect(luce(acceso(id, undefined, undefined, quattro(0))), id).toBeLessThan(0.75 * luce(acceso(id)));
  });
});

/** Un disegno per tipo, con dati normali, senza dati e al limite. */
const DISEGNI: Disegno[] = [
  { tipo: 'scie', programmi: 9, lente: 2, secondi: 102 }, { tipo: 'scie', programmi: 0, lente: 0 }, { tipo: 'scie', programmi: 400, lente: 90, secondi: 9000 },
  { tipo: 'cristallo', usata: 0.86 }, { tipo: 'cristallo', usata: 0 }, { tipo: 'cristallo', usata: 1 },
  { tipo: 'disco', libero: 0.04 }, { tipo: 'disco', libero: 0 }, { tipo: 'disco', libero: 1 },
  { tipo: 'giorni', giorni: 30, adesso: 29.6, fatti: [{ x: 3.7, nome: '16 set' }, { x: 29.1 }] }, { tipo: 'giorni', giorni: 7, adesso: 6.1, fatti: [] },
  { tipo: 'giorni', giorni: 30, adesso: 29.6, fatti: Array.from({ length: 200 }, (_, i) => ({ x: i / 7 })) },
  { tipo: 'segnale', dbm: -71, stanze: [{ nome: 'Bagno', dbm: -79 }, { nome: 'Studio', dbm: -52 }] }, { tipo: 'segnale', stanze: [] },
  { tipo: 'segnale', dbm: -120, stanze: Array.from({ length: 60 }, (_, i) => ({ nome: `Stanza ${i}`, dbm: -20 - i })) },
  { tipo: 'segnale', dbm: -76, stanze: [], quando: 1, scia: Array.from({ length: 40 }, (_, i) => -76 + (i % 9)), altro: -58 }, { tipo: 'segnale', dbm: -53, stanze: [], quando: 1, scia: [] },
  { tipo: 'segnale', stanze: [], quando: 1, scia: [undefined, undefined, -120, -10], altro: -5 },
  { tipo: 'canale', banda: '2.4', mia: { nome: 'Casa', da: 2412, a: 2452, dbm: -71 }, occupato: 62, altre: [{ nome: 'TIM', da: 2427, a: 2447, dbm: -62, sopra: true }] },
  { tipo: 'canale', banda: '5', altre: [{ nome: '', da: 5815, a: 5835, dbm: -90, sopra: true }, { nome: 'strana', da: 9000, a: 9080, dbm: -40 }] },
  { tipo: 'canale', banda: '6', mia: { nome: 'Casa', da: 5945, a: 7125, dbm: -40 }, occupato: 100, altre: Array.from({ length: 80 }, (_, i) => ({ nome: `Rete ${i}`, da: 5945 + 10 * i, a: 6265 + 10 * i, dbm: -30 - i, sopra: i % 2 === 0 })) },
  { tipo: 'corsie', giu: 94, su: 28 }, { tipo: 'corsie', giu: 0, su: 0 }, { tipo: 'corsie', giu: 40000, su: 40000 }, { tipo: 'corsie', giu: 650, su: 585, persi: 8 }, { tipo: 'corsie', giu: 650, su: 585, persi: 100 },
  { tipo: 'scudo', buchi: 0 }, { tipo: 'scudo', buchi: 1 },
  { tipo: 'corde', corde: [{ nome: 'router', ms: 3 }, { nome: 'NAS', ms: null }] }, { tipo: 'corde', corde: [] }, { tipo: 'corde', corde: Array.from({ length: 90 }, () => ({ nome: '', ms: 5000 })) },
  { tipo: 'coppie', piene: 4 }, { tipo: 'coppie', piene: 2 }, { tipo: 'coppie', piene: 0 },
  { tipo: 'interruttore' }, { tipo: 'interruttore', nome: 'SW-PIANO1', porta: 'Gi1/0/12', vlan: 30 },
  { tipo: 'orbite', centro: 'router', altri: [{ nome: 'NAS', spento: false }, { spento: true }] }, { tipo: 'orbite', centro: 'router', altri: [] },
  { tipo: 'orbite', centro: 'router', altri: Array.from({ length: 254 }, (_, i) => ({ nome: `PC-${i}`, spento: i % 3 === 0 })) },
  { tipo: 'sito', ms: 44, persi: 1.7 }, { tipo: 'sito', ms: 0, persi: 0 }, { tipo: 'sito', ms: 9000, persi: 100 },
  { tipo: 'salti', ms: [3, 11, null, 17] }, { tipo: 'salti', ms: [] }, { tipo: 'salti', ms: [null] }, { tipo: 'salti', ms: Array.from({ length: 30 }, (_, i) => i * 90) },
  { tipo: 'domande', server: [{ nome: 'router', ms: 118 }, { nome: 'Cloudflare', ms: 34 }] }, { tipo: 'domande', server: [] }, { tipo: 'domande', server: Array.from({ length: 12 }, () => ({ nome: 'x', ms: 5000 })) },
  { tipo: 'porte', porte: [{ n: 23, aperta: true, male: true }, { n: 443, aperta: false, male: false }] }, { tipo: 'porte', porte: [] }, { tipo: 'porte', porte: Array.from({ length: 40 }, (_, i) => ({ n: 60000 + i, aperta: true, male: true })) },
  { tipo: 'muro', barriere: [{ nome: 'Firewall', su: false }, { nome: 'Antivirus', su: true }, { nome: 'Aggiornamenti', su: null }] }, { tipo: 'muro', barriere: [] },
  { tipo: 'combinazione', anelli: [{ nome: 'BitLocker', ok: false }, { nome: 'TPM', ok: true }, { nome: 'Blocco', ok: null }] }, { tipo: 'combinazione', anelli: [] },
  { tipo: 'unita', apparati: [{ nome: 'SW-CORE', porte: 28, vlan: 11 }] }, { tipo: 'unita', apparati: [] }, { tipo: 'unita', apparati: Array.from({ length: 40 }, () => ({ nome: 'SW', porte: 600, vlan: 90 })) },
  { tipo: 'recinti', reti: [{ nome: 'Ospiti', aperta: true }, { nome: 'Radiologia', aperta: false }, { nome: 'Server', aperta: null }] }, { tipo: 'recinti', reti: [] },
  { tipo: 'candele', voci: [{ nome: 'NAS', testo: 'tra 11 giorni', alta: 0.1, male: 1 }, { nome: 'PACS', testo: 'risponde', alta: 1, male: 0 }] }, { tipo: 'candele', voci: [] },
  { tipo: 'gradini', aree: [{ nome: 'Copie', parte: 0.4 }, { nome: 'Accessi', parte: null }] }, { tipo: 'gradini', aree: [] },
  { tipo: 'catena', seguito: ['chiamate a scatti', 'pagine lente'] }, { tipo: 'catena', seguito: [] }, { tipo: 'catena', seguito: Array.from({ length: 30 }, () => 'x') },
  { tipo: 'andamento', valori: [44, 45, null, 90], base: 44, vario: 2 }, { tipo: 'andamento', valori: [] }, { tipo: 'andamento', valori: Array.from({ length: 3600 }, () => null) },
  { tipo: 'strada', passi: [true, true, true, false, false, false, false, false], prossimo: 'Salvare, ritrovare e tenere in ordine' }, { tipo: 'strada', passi: [] }, { tipo: 'strada', passi: [false], prossimo: 'x' }, { tipo: 'strada', passi: [true] },
  { tipo: 'strada', passi: Array(10).fill(false) }, { tipo: 'strada', passi: Array(30).fill(true) }, { tipo: 'strada', passi: Array.from({ length: 30 }, (_, i) => i % 3 === 0), prossimo: 'x'.repeat(200) },
  { tipo: 'righe' },
  { tipo: 'piano', stanze: [{ nome: 'Segreteria', pc: 3 }, { nome: '', pc: 0 }], qui: 0 }, { tipo: 'piano', stanze: [] }, { tipo: 'piano', stanze: Array.from({ length: 90 }, () => ({ nome: 'x', pc: 40 })) },
  { tipo: 'convoglio', fase: 0, parte: 0.3, corre: true }, { tipo: 'convoglio', fase: 1, parte: 0, corre: false }, { tipo: 'convoglio', fase: 2, parte: 1, corre: false, male: 3 }, { tipo: 'convoglio', fase: 3, parte: 0.5, corre: true },
];

const stato = (m: number, scritte: string[]): Stato => ({ t: 0, dt: 0.033, k: 1, m, d: dadi(3), mem: {}, scrivi: (p, testo) => void scritte.push(...p.map(String), ...[testo].flat()) });

describe('disegni', () => {
  for (const m of [0, 1])
    it(`con dati normali, vuoti e al limite danno solo punti veri e mai troppi (${m ? 'stella malata' : 'stella sana'})`, () => {
      for (const d of DISEGNI) {
        const n = new Nuvola(true), scritte: string[] = [], S = stato(m, scritte), nome = JSON.stringify(d).slice(0, 90);
        for (let i = 0; i < 90; i++) {
          n.n = 0;
          S.t += 0.05;
          disegna(n, S, d);
          expect(n.n, nome).toBeLessThan(6000);
        }
        const v = n.a.subarray(0, n.n * 6);
        expect(v.every(Number.isFinite), nome).toBe(true);
        for (let i = 0; i < v.length; i += 6) if (Math.abs(v[i]) > 1.7 || Math.abs(v[i + 2]) > 1.7 || v[i + 1] < -0.6 || v[i + 1] > 1.4) throw new Error(`fuori: ${nome} ${v.slice(i, i + 3)}`);
        expect(scritte.join(), nome).not.toMatch(/NaN|undefined|null/);
      }
    });

  it('dentro ogni stella è tutto polvere di stelle: tanti granelli, ognuno con la sua luce', () => {
    // Uno per tipo, con dati normali. Righe, spigoli e griglie hanno i puntini tutti uguali: la polvere no.
    const normali: Disegno[] = [
      { tipo: 'corde', corde: [{ nome: 'router', ms: 3 }, { nome: 'NAS', ms: 18 }, { nome: 'telecamera', ms: null }] }, { tipo: 'coppie', piene: 4 }, { tipo: 'interruttore', nome: 'SW-PIANO1', porta: 'Gi1/0/12', vlan: 30 },
      { tipo: 'orbite', centro: 'router', altri: [{ nome: 'NAS', spento: false }, { nome: 'TV', spento: false }, { spento: true }] }, { tipo: 'salti', ms: [3, 11, null, 17, 24] }, { tipo: 'catena', seguito: ['chiamate a scatti', 'pagine lente'] },
      { tipo: 'muro', barriere: [{ nome: 'Firewall', su: true }, { nome: 'Antivirus', su: true }] }, { tipo: 'combinazione', anelli: [{ nome: 'BitLocker', ok: true }, { nome: 'TPM', ok: true }, { nome: 'Blocco', ok: null }] },
      { tipo: 'unita', apparati: [{ nome: 'SW-CORE', porte: 28, vlan: 11 }] }, { tipo: 'andamento', valori: Array.from({ length: 90 }, (_, i) => 44 + (i % 5)), base: 44, vario: 2 },
    ];
    for (const d of [...normali, ...DISEGNI.filter((x, i) => DISEGNI.findIndex((y) => y.tipo === x.tipo) === i && !normali.some((y) => y.tipo === x.tipo))]) {
      const n = new Nuvola(true), S = stato(0, []);
      for (let i = 0; i < 60; i++) {
        n.n = 0;
        S.t += 0.05;
        disegna(n, S, d);
      }
      expect(n.n, `${d.tipo}: granelli`).toBeGreaterThan(700);
      expect(new Set(Array.from({ length: n.n }, (_, i) => n.a[i * 6 + 4])).size / n.n, `${d.tipo}: luci diverse`).toBeGreaterThan(0.5);
    }
  });

  it('i nomi degli apparecchi stanno su orbite lontane tra loro, e il primo c’è sempre', () => {
    for (const quanti of [3, 7, 8, 19, 26]) {
      const nomi: [string, number][] = [], S = { ...stato(0, []), scrivi: (p: number[], t: unknown) => void nomi.push([String(t), Math.hypot(p[0], p[2])]) } as unknown as Stato;
      disegna(new Nuvola(true), S, { tipo: 'orbite', centro: 'router', altri: Array.from({ length: quanti }, (_, i) => ({ nome: `PC-${i}`, spento: false })) });
      const r = nomi.filter(([n]) => n !== 'router').map(([, x]) => x);
      expect(nomi[0][0], `${quanti}`).toBe('PC-0');
      expect(r.length, `${quanti}`).toBe(Math.min(7, quanti));
      expect(Math.max(...r) - Math.min(...r), `${quanti}`).toBeGreaterThan(0.45);
    }
  });

  it('lo switch non inventa le porte: quella del PC sta nel mezzo, attorno c’è polvere e non una fila da contare', () => {
    const n = new Nuvola(true);
    disegna(n, stato(0, []), { tipo: 'interruttore', nome: 'SW-PIANO1', porta: 'Gi1/0/12' });
    const punti = Array.from({ length: n.n }, (_, i) => Array.from(n.a.subarray(i * 6, i * 6 + 6))).filter(([, y, z]) => Math.abs(y - 0.14) < 0.06 && Math.abs(z + 0.09) < 0.06);
    const viva = punti.reduce((a, b) => (b[3] * b[4] > a[3] * a[4] ? b : a));
    expect(Math.abs(viva[0])).toBeLessThan(0.02);
    const pieni = new Set(punti.map(([x]) => Math.floor(Math.abs(x) / 0.03)));
    for (let i = 5; i < 21; i++) expect(pieni.has(i), `vuoto a ${(i * 0.03).toFixed(2)}`).toBe(true);
  });

  it('la scia del PC gli gira dietro, un secondo per passo; dove manca una lettura è interrotta', () => {
    const a = (scia: (number | undefined)[]) => {
      const con = new Nuvola(true), senza = new Nuvola(true), con_ = (scia: (number | undefined)[]): Disegno => ({ tipo: 'segnale', dbm: -60, stanze: [], quando: 1, scia });
      disegna(con, stato(0, []), con_(scia));
      disegna(senza, stato(0, []), con_([]));
      return Array.from({ length: con.n - senza.n }, (_, i) => Array.from(con.a.subarray((con.n - 1 - i) * 6, (con.n - i) * 6)));
    };
    const intera = a(Array(40).fill(-60)), corta = a(Array(10).fill(-60)), rotta = a([...Array(10).fill(-60), ...Array(20).fill(undefined), ...Array(10).fill(-60)]);
    expect(corta.length).toBeGreaterThan(20);
    expect(intera.length).toBeGreaterThan(3 * corta.length);
    expect(rotta.length).toBeLessThan(0.6 * intera.length);
    expect(rotta.filter(([x, , z]) => { const g = Math.atan2(z, x); return g > 0.08 && g < 0.64; })).toHaveLength(0); // e nel buco non passa niente
    // Il segnale è sempre stato quello: la scia sta alla stessa distanza dall'antenna, e si spegne andando indietro.
    const r = intera.map(([x, , z]) => Math.hypot(x, z)), luce = (v: number[][]) => v.reduce((s, q) => s + q[4], 0) / v.length;
    expect(Math.max(...r) - Math.min(...r)).toBeLessThan(0.08);
    expect(luce(intera)).toBeLessThan(0.7 * luce(corta));
  });

  it('una risposta persa si spegne a metà strada', () => {
    const lontane = (persi: number) => {
      const n = new Nuvola(true), S = stato(0, []);
      let quante = 0;
      for (let i = 0; i < 300; i++) {
        n.n = 0;
        S.t += 0.033;
        disegna(n, S, { tipo: 'corsie', giu: 650, su: 0, persi });
        // Le comete stanno poco sopra il fiume; quelle che arrivano passano la metà.
        for (let j = 0; j < n.n; j++) if (Math.abs(n.a[j * 6 + 1] - 0.05) < 1e-6 && n.a[j * 6 + 3] > 2 && n.a[j * 6] > 0.4) quante++;
      }
      return quante;
    };
    expect(lontane(0)).toBeGreaterThan(100);
    expect(lontane(100)).toBe(0);
    expect(lontane(50)).toBeGreaterThan(20);
    expect(lontane(50)).toBeLessThan(0.75 * lontane(0));
  });

  describe('la strada della Guida', () => {
    const TITOLO = 'Muoversi in Windows: desktop, finestre e scorciatoie', passi = (letti: number, n = 8) => Array.from({ length: n }, (_, i) => i < letti);
    /** Le stelle si riconoscono dal cuore: 3,4 le lette, 5 la prossima; di mezzo i granelli da leggere. La polvere è più piccola. In fondo alla strada z è più bassa. */
    const strada = (letti: boolean[], S: Partial<Stato> = {}, prossimo: string | undefined = TITOLO) => {
      const n = new Nuvola(true), scritte: { righe: string[]; a: number }[] = [];
      disegna(n, { ...stato(0, []), ...S, scrivi: (_p, testo, _t, a) => void scritte.push({ righe: [testo].flat(), a }) }, { tipo: 'strada', passi: letti, prossimo });
      const v = Array.from({ length: n.n }, (_, i) => { const [x, y, z, s, l, t] = n.a.subarray(i * 6, i * 6 + 6); return { x, y, z, s, l, t }; });
      return { v, scritte, lette: v.filter((q) => q.s === Math.fround(3.4)), prossima: v.filter((q) => q.s === 5), altre: v.filter((q) => q.s > 2 && q.s < 3.3), polvere: v.filter((q) => q.s < 1.75) };
    };

    it('una stella per articolo: accese le lette, la prossima è una sola e la più grande, le altre fioche ma visibili', () => {
      const { lette, prossima, altre } = strada(passi(3));
      expect([lette.length, prossima.length, altre.length]).toEqual([3, 1, 4]);
      for (const q of lette) expect(q.t === Math.fround(-0.45) && q.l > 1.5 && q.z > prossima[0].z, JSON.stringify(q)).toBe(true);
      for (const q of altre) expect(q.l > 0.4 && q.l < 1.2 && q.z < prossima[0].z, JSON.stringify(q)).toBe(true);
      const quanta = (q: { l: number; s: number }) => q.l * q.s * q.s;
      expect(quanta(prossima[0])).toBeGreaterThan(1.3 * Math.max(...lette.map(quanta)));
    });

    it('la prossima è il primo articolo non letto, anche se più avanti ne hai già letto uno', () => {
      const { lette, prossima, altre } = strada([true, false, true, false, false]);
      expect([lette.length, prossima.length, altre.length]).toEqual([2, 1, 2]);
      expect([lette[0].z > prossima[0].z, lette[1].z < prossima[0].z]).toEqual([true, true]);
    });

    it('a strada finita sono tutte accese: nessuna prossima e nessun titolo; vuota non inventa tappe', () => {
      for (const n of [0, 1, 8, 10, 30]) {
        const { lette, prossima, altre, scritte } = strada(passi(n, n));
        expect([lette.length, prossima.length, altre.length, scritte.length], `${n}`).toEqual([n, 0, 0, 0]);
      }
    });

    it('la polvere è più fitta e più accesa dove sei già passato', () => {
      const { polvere, prossima: [{ z }] } = strada(passi(4)), prima = polvere.filter((q) => q.z > z + 0.3), dopo = polvere.filter((q) => q.z < z - 0.3);
      const lungo = (v: typeof prima) => Math.max(...v.map((q) => q.z)) - Math.min(...v.map((q) => q.z)), luce = (v: typeof prima) => v.reduce((s, q) => s + q.l, 0) / lungo(v);
      expect(dopo.length).toBeGreaterThan(100);
      expect(prima.length / lungo(prima)).toBeGreaterThan((1.5 * dopo.length) / lungo(dopo));
      expect(luce(prima)).toBeGreaterThan(3 * luce(dopo));
      // Accesa fino alla prossima e non oltre (0,3 è il suo alone); a strada finita è accesa tutta.
      expect(polvere.filter((q) => (q.t < 0 ? q.z < z - 0.3 : q.z > z + 0.2))).toEqual([]);
      expect(strada(passi(8)).polvere.filter((q) => q.t > 0)).toEqual([]);
    });

    it('la polvere scorre verso la prossima tappa, piano', () => {
      const a = strada(passi(8), { t: 10 }).v, b = strada(passi(8), { t: 10.2 }).v, passo = a.map((q, i) => b[i].z - q.z).filter(Boolean);
      expect(passo.length).toBeGreaterThan(700);
      expect(passo.filter((d) => d < 0 && d > -0.08).length / passo.length).toBeGreaterThan(0.95);
      // Chi arriva in fondo riparte da davanti, già spento: non sparisce di colpo.
      const riparte = a.filter((q, i) => b[i].z - q.z > 1);
      expect(riparte.length).toBeGreaterThan(0);
      expect(Math.max(...riparte.map((q) => q.l))).toBeLessThan(0.3);
    });

    it('nasce da davanti e si allunga mentre la stella si apre', () => {
      const fin = [0.2, 0.7, 0.85, 0.95, 1].map((k) => { const z = strada(passi(3), { k }).v.filter((q) => q.l > 0.02).map((q) => q.z); return z.length ? Math.min(...z) : 9; });
      expect(fin[0]).toBe(9);
      for (let i = 1; i < fin.length; i++) expect(fin[i], fin.join()).toBeLessThan(fin[i - 1]);
      expect([0.2, 0.7, 1].map((k) => strada(passi(3), { k }).scritte[0].a)).toEqual([0, 0, 1]);
    });

    it('il titolo va a capo se è lungo, in due righe più o meno uguali', () => {
      const righe = (t: string) => strada(passi(3), {}, t).scritte[0]?.righe;
      expect(righe('PC lento: il metodo')).toEqual(['PC lento: il metodo']);
      expect(righe('Dispositivi medicali in rete')).toEqual(['Dispositivi', 'medicali in rete']);
      expect(righe(TITOLO)).toEqual(['Muoversi in Windows: desktop,', 'finestre e scorciatoie']);
      expect(righe('Il registro eventi: spegnimenti, schermate blu ed errori hardware')).toEqual(['Il registro eventi: spegnimenti,', 'schermate blu ed errori hardware']);
      expect(righe('')).toBeUndefined();
    });
  });

  it('ogni tipo di disegno è provato', () => {
    expect(new Set(DISEGNI.map((d) => d.tipo)).size).toBe(28);
  });

  it('il disco lascia al buio la parte libera e il cristallo accende la parte occupata', () => {
    const accesi = (d: Disegno) => {
      const n = new Nuvola(true);
      disegna(n, stato(0, []), d);
      let quanti = 0;
      for (let i = 0; i < n.n; i++) if (n.a[i * 6 + 4] > 0.3) quanti++;
      return quanti;
    };
    expect(accesi({ tipo: 'disco', libero: 0.9 })).toBeLessThan(accesi({ tipo: 'disco', libero: 0.1 }) / 3);
    expect(accesi({ tipo: 'cristallo', usata: 0.9 })).toBeGreaterThan(accesi({ tipo: 'cristallo', usata: 0.2 }) * 2);
  });
});

const stella = (nome: string, tono: StellaScena['tono'] = 'ok'): StellaScena => ({ nome, breve: '', tono, disegno: null });
const VIVO = { fermo: true, cliente: false };

describe('cielo', () => {
  afterEach(() => vi.unstubAllGlobals());
  const nuovo = () => {
    vi.stubGlobal('document', { createElement: () => tela() });
    vi.stubGlobal('Path2D', class {});
    vi.stubGlobal('devicePixelRatio', 1);
    const F = new Scena(tela());
    F.lato = true;
    F.misura();
    const c = new Cielo(F);
    c.testo = 600;
    return { F, c };
  };
  const casa = ['Internet', 'Router', 'Rete', 'Computer'].map((n) => stella(n)), pc = [stella('Avvio'), stella('Memoria'), stella('Disco', 'problema'), stella('Stabilità')];
  const chiedi = (p: PaginaId) => (p === 'overview' ? casa : pc);
  const gira = (c: Cielo, secondi: number) => {
    for (let i = 0; i < secondi * 30; i++) c.passo(1 / 30, chiedi, VIVO);
  };

  it('i nomi non si coprono mai, anche quando sono in tanti nello stesso posto', () => {
    const { F } = nuovo(), M = nomi(F, 100), qui = [0, 6, 12, -5, 3, 9, 20, -14].map((dy, i) => M.scrivi([600 + 20 * (i % 3), 400 + dy], ['Latenza verso Internet'], 0.5, 1, 'center')!);
    for (const [i, a] of qui.entries()) for (const b of qui.slice(i + 1)) expect(a.x < b.x1 && a.x1 > b.x && a.y < b.y + b.alto && a.y + a.alto > b.y, JSON.stringify([a, b])).toBe(false);
    expect(Math.max(...qui.map((a) => Math.abs(a.y - 400)))).toBeLessThan(130);
  });

  it('un nome che non ci sta non si scrive: mai fuori dalla tela', () => {
    const { F } = nuovo(), M = nomi(F, 100), qui = Array.from({ length: 60 }, () => M.scrivi([600, 90], ['NAS archivio', 'risponde'], 0.5, 1, 'center'));
    expect(qui.filter((a) => a).length).toBeGreaterThan(10);
    expect(qui.filter((a) => !a).length).toBeGreaterThan(10);
    for (const a of qui) if (a) expect(a.y >= 12 && a.y + a.alto <= F.h + 16, JSON.stringify(a)).toBe(true);
  });

  it('attorno a un guasto anche sette nomi restano separati', () => {
    for (const n of [5, 6, 7]) {
      const posti: P3[] = [], q = new Nuvola(true), S: Stato = { ...stato(1, []), scrivi: (p) => void posti.push([...p] as P3) };
      disegna(q, S, { tipo: 'catena', seguito: Array.from({ length: n }, (_, i) => `giudizio ${i}`) });
      expect(posti).toHaveLength(n);
      // Due colonne: chi sta nella stessa ha spazio per una riga, chi sta di fronte è dall'altra parte del guasto.
      for (const [i, a] of posti.entries()) for (const b of posti.slice(i + 1)) if (a[0] * b[0] > 0) expect(Math.abs(a[1] - b[1]), `${n}`).toBeGreaterThan(0.25);
    }
  });

  it('di fianco alle parole le stelle stanno tutte tra le parole e il bordo, anche nella finestra più piccola', () => {
    for (const [w, h, testo] of [[1000, 640, 560], [1284, 690, 601], [1320, 880, 617], [1240, 720, 582], [1920, 1000, 881], [1100, 1000, 560], [1027, 560, 560], [1188, 593, 560]]) {
      const { F, c } = nuovo();
      Object.assign(F.cv, { getBoundingClientRect: () => ({ width: w, height: h }) });
      F.misura();
      c.testo = testo;
      for (const id of PAGINE) {
        c.vai(id);
        for (const aperta of id === 'overview' ? [-1] : [-1, 0, 3]) {
          c.aperta = aperta;
          c.assesta(chiedi);
          c.passo(0, chiedi, VIVO);
          c.punti!.forEach((q, i) => {
            const [x, y] = F.dove(...q)!;
            expect(x > testo + 12 && x < w - 28, `${w}x${h} ${id} ${aperta}: stella ${i + 1} a ${Math.round(x)}`).toBe(true);
            // Le tre in fila hanno sotto il nome (44 pixel per una stella malata, e quello che scende della scrittura), poi la striscia del tempo (70).
            if (aperta >= 0 && i !== aperta) expect(y + 44 + 8, `${w}x${h} ${id} ${aperta}: nome ${i + 1} sulla striscia`).toBeLessThanOrEqual(h - 70);
          });
        }
      }
    }
  });

  it('in fila un nome lungo scende di una riga: mai sopra la sua stella', () => {
    const strade = ['Parto da zero', 'La mia rete di casa', 'Tecnico alle prime armi', 'Studio o clinica'].map((n) => stella(n));
    for (const [w, h, testo] of [[1000, 640, 560], [1188, 593, 560], [1284, 690, 601], [390, 455, 0], [360, 330, 0]]) {
      const { F, c } = nuovo();
      F.lato = testo > 0;
      Object.assign(F.cv, { getBoundingClientRect: () => ({ width: w, height: h }) });
      F.misura();
      c.testo = testo;
      c.vai('guide');
      for (let aperta = 0; aperta < 4; aperta++) {
        c.aperta = aperta;
        c.assesta(() => strade);
        c.passo(0, () => strade, VIVO);
        const fila = [0, 1, 2, 3].filter((i) => i !== aperta), nomi = fila.map((i) => c.nomiQui[i]!);
        expect(nomi.every(Boolean), `${w}x${h}, aperta ${aperta}`).toBe(true);
        for (const i of fila) for (const [k, n] of nomi.entries()) {
          const [x, y] = F.dove(...c.punti![i])!;
          expect(x > n.x + 1 && x < n.x1 - 7 && y > n.y - 13 && y < n.y + n.alto - 16, `${w}x${h}, aperta ${aperta}: nome ${fila[k] + 1} sulla stella ${i + 1}`).toBe(false);
        }
      }
    }
  });

  it('strada della Guida: il titolo sta accanto alla sua stella e non ne copre nessuna, nemmeno nel cielo basso del telefono girato', () => {
    for (const [w, h, testo] of [[360, 372, 0], [390, 456, 0], [740, 280, 0], [1000, 640, 560], [1284, 690, 601]]) {
      const { F, c } = nuovo();
      F.lato = testo > 0;
      Object.assign(F.cv, { getBoundingClientRect: () => ({ width: w, height: h }) });
      F.misura();
      c.testo = testo;
      c.vai('guide');
      c.aperta = 0;
      for (const n of [8, 9, 10]) for (let ora = 0; ora < n; ora++) for (const prossimo of ['PC lento: il metodo', 'Test di velocità di Internet: che cosa misura e che cosa no']) {
        const disegno: Disegno = { tipo: 'strada', passi: Array.from({ length: n }, (_, i) => i < ora), prossimo }, strade = [{ ...stella('Zero'), disegno }, stella('Casa'), stella('Tecnico'), stella('Clinica')];
        const q = new Nuvola(true), dove = `${w}x${h}, ${ora} di ${n}, ${prossimo}`;
        c.assesta(() => strade);
        c.passo(0, () => strade, VIVO);
        disegna(q, stato(0, []), disegno);
        // Dal rettangolo delle parole al centro di ogni stella della strada, in pixel. Le stelle sono i punti più grossi di 2.
        const [{ x, x1, y, alto }] = c.detti, stelle = Array.from({ length: q.n }, (_, i) => q.a.subarray(i * 6, i * 6 + 6)).filter((s) => s[3] > 2);
        const lontano = stelle.map((s) => { const [sx, sy] = F.dove(...c.mondi[0].mondo(s[0], s[1], s[2]))!; return Math.hypot(Math.max(0, x - sx, sx - x1 + 6), Math.max(0, y - 13 - sy, sy - y - alto + 16)); });
        expect(lontano, dove).toHaveLength(n);
        expect(Math.min(...lontano), dove).toBeGreaterThan(3);
        expect(lontano[ora], dove).toBeGreaterThan(9);
        expect(lontano[ora], dove).toBeLessThan(0.2 * Math.min(w - testo, h));
      }
    }
  });

  it('si tocca una stella o il suo nome; la stella polare riporta a casa; fuori non c’è niente', () => {
    const { F, c } = nuovo();
    c.vai('pc');
    gira(c, 2);
    for (let i = 0; i < 4; i++) {
      const [x, y] = F.dove(...c.punti![i])!;
      expect(c.tocca(x + 6, y - 6)).toBe(i);
      const n = c.nomiQui[i]!;
      expect(c.tocca((n.x + n.x1) / 2, n.y)).toBe(i);
    }
    const [x, y] = F.dove(...c.polo)!;
    expect(c.tocca(x, y)).toBe(CASA);
    expect(c.tocca(640, 5)).toBe(-1);
  });

  it('mentre il cielo gira non si tocca niente, e una stella aperta non si ritocca', () => {
    const { F, c } = nuovo();
    c.vai('overview');
    gira(c, 2);
    c.vai('pc');
    c.passo(0.1, chiedi, VIVO);
    expect(c.tocca(...(F.dove(...c.punti![0])!.slice(0, 2) as [number, number]))).toBe(-1);
    gira(c, 3);
    c.aperta = 2;
    gira(c, 3);
    const [x, y] = F.dove(...c.punti![2])!;
    expect(c.tocca(x, y)).toBe(-1);
    expect(c.mondi[2].k).toBeGreaterThan(0.98);
  });

  it('il raggio riscrive le quattro stelle, una volta ciascuna', () => {
    const { c } = nuovo(), viste: number[] = [];
    c.vai('pc');
    gira(c, 2);
    c.onRiscritta = (i) => viste.push(i);
    c.rifai();
    gira(c, 2);
    expect(viste.sort()).toEqual([0, 1, 2, 3]);
  });

  it('la stella che arriva dal film è intera e accesa; poi le punte dicono come stanno, una a battito', () => {
    const { c } = nuovo(), dopo = [stella('Internet'), stella('Sicurezza', 'problema'), stella('Rete', 'attenzione'), stella('Computer', 'problema')];
    const passa = (s: number) => {
      for (let i = 0; i < s * 50; i++) c.passo(0.02, () => dopo, VIVO);
    };
    c.vai('overview');
    c.passo(0, () => casa.map((q) => ({ ...q, tono: 'attesa' as const })), VIVO); // il fotogramma che prepara la scheda grafica, sotto il film
    c.svela();
    c.passo(0.001, () => dopo, VIVO);
    const { m, l, lampo } = c['casa'];
    expect(m).toEqual([0, 0, 0, 0]);
    expect(l).toEqual([1, 1, 1, 1]);
    expect(lampo).toEqual([0, 0, 0, 0]);
    const male = () => c['casa'].m.map((x) => x > 0.02);
    passa(1.5 * BATTITO);
    expect(male()).toEqual([false, true, false, false]);
    passa(3 * BATTITO);
    expect(male()).toEqual([false, true, true, true]);
    expect(c.scintille).toHaveLength(0);
  });

  it('rivisto il film da un’altra pagina, la stella è già al suo posto: il viaggio non si rifà', () => {
    const { c } = nuovo();
    c.vai('pc');
    gira(c, 2);
    c.vai('overview');
    c.passo(0, chiedi, VIVO); // il palco chiede dov'è la stella, sotto il film
    expect(c.inViaggio).toBe(true);
    c.svela();
    expect([c.inViaggio, c['h']]).toEqual([false, 1]);
  });

  describe('il Wi-Fi in diretta', () => {
    const aria = (x: Partial<Aria> = {}): Aria => ({ forza: 0.95, perle: 6, passo: 0.5, ripetuti: 0, occupato: 0, ...x });
    const sane = () => casa, passa = (c: Cielo, secondi: number) => { for (let i = 0; i < secondi * 30; i++) c.passo(1 / 30, sane, VIVO); };
    const wifi = (x: Partial<Aria> | null, secondi = 4) => {
      const { F, c } = nuovo();
      c.vai('wifi');
      c.aria = x && aria(x);
      passa(c, secondi);
      return { F, c };
    };
    type Finta = { F: Scena; c: Cielo };
    /** I granelli piccoli di una banda, non le stelle né i fili: distanza dalla stella in basso, luce, colore. */
    const granelli = ({ F: { n }, c }: Finta, r: number) => {
      const v: { l: number; t: number }[] = [];
      for (let i = 0; i < n.n * 6; i += 6) {
        const [x, Y, , s, l, t] = n.a.subarray(i, i + 6), y = Y - c['quale'][1] + 0.72;
        if (s < 1.6 && s !== Math.fround(1.05) && s !== Math.fround(1.4) && y > 0 && Math.abs(Math.hypot(x, y) - r) < 0.06 && Math.abs(x) > 0.25 * r && Math.abs(x) < 0.6 * r) v.push({ l, t });
      }
      return v;
    };
    const banda = (w: Finta, r: number) => granelli(w, r).reduce((a, q) => a + q.l, 0);
    /** Le teste delle perle: altezza e luce. */
    const perle = ({ F: { n } }: Finta) => {
      const v: { y: number; l: number }[] = [];
      for (let i = 0; i < n.n * 6; i += 6) if (n.a[i + 3] === 2.5 && n.a[i + 5] === Math.fround(-0.55)) v.push({ y: n.a[i + 1], l: n.a[i + 4] });
      return v;
    };

    it('la luce delle tre bande è il segnale, e le più lontane si spengono per prime', () => {
      const luci = [0.95, 0.6, 0.3, 0].map((forza) => [0.5, 0.92, 1.35].map((r) => banda(wifi({ forza, perle: 0 }), r)));
      for (const b of [0, 1, 2]) for (let i = 1; i < 4; i++) expect(luci[i][b], `banda ${b}, passo ${i}`).toBeLessThanOrEqual(luci[i - 1][b] * 1.02);
      const resta = luci[2].map((l, b) => l / luci[0][b]);
      expect(resta[0]).toBeGreaterThan(0.6);
      expect(resta[2]).toBeLessThan(0.35);
      expect(Math.max(...luci[3].map((l, b) => l / luci[0][b]))).toBeLessThan(0.15);
      // Senza lettura è la costellazione di sempre, tutta accesa.
      expect(banda(wifi(null), 1.35) / luci[0][2]).toBeCloseTo(1, 1);
    });

    it('le perle sono quante dice la velocità e corrono quanto risponde il router', () => {
      expect(perle(wifi({ perle: 6 }))).toHaveLength(6);
      expect(perle(wifi({ perle: 0 }))).toHaveLength(0);
      expect(perle(wifi(null))).toHaveLength(0);
      const strada = (passo: number) => {
        const w = wifi({ passo }), prima = perle(w);
        w.c.passo(0.05, sane, VIVO);
        const v = perle(w).map((q, i) => q.y - prima[i].y).filter((d) => d >= 0); // chi è arrivato riparte dal basso
        return v.reduce((s, d) => s + d, 0) / v.length;
      };
      expect(strada(0)).toBe(0);
      expect(strada(0.5)).toBeGreaterThan(1.5 * strada(0.2));
    });

    it('chi si rispedisce si spegne a metà e riparte', () => {
      const deboli = (ripetuti: number) => {
        const w = wifi({ ripetuti });
        const v: number[] = [];
        for (let i = 0; i < 300; i++) w.c.passo(1 / 30, sane, VIVO), v.push(...perle(w).map((q) => q.l));
        return v.filter((l) => l < 1.2).length / v.length;
      };
      expect(deboli(0)).toBeLessThan(0.15);
      expect(deboli(100)).toBeGreaterThan(deboli(0) + 0.1);
    });

    it('quando parla un altro le bande diventano ambra e le perle aspettano: per quanto tempo lo dice l’occupazione', () => {
      const w = wifi({ occupato: 60 });
      let ambra = 0, ferme = 0, mosse = 0, prima = perle(w)[0].y;
      for (let i = 0; i < 20 * 80; i++) {
        w.c.passo(1 / 20, sane, VIVO);
        const k = w.c['vento'].ambra, [{ y }] = perle(w);
        ambra += +(k > 0.5);
        if (k > 0.9) y === prima ? ferme++ : mosse++;
        prima = y;
      }
      expect(ambra / 1600).toBeGreaterThan(0.45);
      expect(ambra / 1600).toBeLessThan(0.75);
      expect(mosse).toBeLessThan(ferme / 8); // appena l'altro tace ripartono, mentre l'ambra sfuma
      const calda = (x: Finta) => granelli(x, 0.92).filter((q) => q.t > 0.45).length;
      while (w.c['vento'].ambra < 0.95) w.c.passo(1 / 30, sane, VIVO);
      expect(calda(w)).toBeGreaterThan(200);
      expect(calda(wifi({ occupato: 0 }))).toBe(0);
    });

    it('con il movimento ridotto sta ferma, e i valori ci sono subito', () => {
      const { F, c } = nuovo();
      c.vai('wifi');
      c.aria = aria({ forza: 0.3, perle: 4, occupato: 100 });
      const foto = () => (c.assesta(sane), c.passo(0, sane, VIVO), F.n.a.slice(0, F.n.n * 6));
      const una = foto(), debole = banda({ F, c }, 1.35);
      expect(perle({ F, c })).toHaveLength(4);
      expect(c['vento'].ambra).toBe(0);
      expect(foto()).toEqual(una);
      c.aria = aria();
      foto();
      expect(debole / banda({ F, c }, 1.35)).toBeLessThan(0.15);
    });

    it('spenta la lettura torna quella di sempre, piano; le altre pagine non cambiano', () => {
      const w = wifi({ forza: 0.05 }), buia = banda(w, 1.35);
      w.c.aria = null;
      w.c.passo(1 / 30, sane, VIVO);
      expect(banda(w, 1.35) / buia).toBeLessThan(4);
      passa(w.c, 4);
      expect(banda(w, 1.35) / banda(wifi(null, 8 + 1 / 30), 1.35)).toBeCloseTo(1, 1);
      const altra = (x: Aria | null) => { const { F, c } = nuovo(); c.vai('lan'); c.aria = x; passa(c, 2); return F.n.n; };
      expect(altra(aria())).toBe(altra(null));
    });
  });

  it('una stella che guarisce scoppia di scintille', () => {
    const { c } = nuovo();
    c.vai('pc');
    gira(c, 1);
    expect(c.scintille).toHaveLength(0);
    const sana = (p: PaginaId) => (p === 'overview' ? casa : pc.map((q) => ({ ...q, tono: 'ok' as const })));
    c.passo(0.03, sana, VIVO);
    expect(c.scintille.length).toBeGreaterThan(50);
  });

  it('senza WebGL lo dice, e la pagina farà a meno della scena', () => {
    expect(haLuce()).toBe(false);
  });
});
