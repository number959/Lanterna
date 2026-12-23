import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Apertura, daAprire, didascalia, statoApertura } from '../src/ui/apertura/apertura';
import { Danza } from '../src/ui/apertura/danza';
import { ARRIVO, CHIUSO, COMPONENTI, copioneFisso, copioneVero, discesa, INIZI, LARGO, luce, posto, PRIMA_UNIONE, prosegui, SCENDE, type Copione } from '../src/ui/apertura/regia';
import { Cielo, GRANDE, type StellaScena } from '../src/ui/cielo/cielo';
import { FIGURE } from '../src/ui/cielo/figure';
import { Scena } from '../src/ui/cielo/luce';
import { tela } from './telafinta';

// L'apertura: i componenti del PC sono piccole stelle, girano leggere tra loro e formano la stella di Polaris. Qui si provano i conti;
// come si vede si guarda nel browser (core/prove/cielo.cjs film, docs/VERIFICHE.md §20).

const TUTTE = COMPONENTI.flatMap((e) => e.sonde), OGNI = COMPONENTI.map((_, n) => n);
/** Analisi che finiscono prima dei giri, durante, e molto dopo. */
const DURATE = [0, 9, 13.3, 17.7, 22, 31.4, 47];
const finita = (t: number): Copione => prosegui(copioneVero(), t, TUTTE, true);
const lontani = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] ?? 0) - (b[2] ?? 0));

describe('copione', () => {
  it('i componenti usano solo passi che l’agente fa davvero, e tutti', () => {
    // I passi di windows/internal/collect.
    const veri = ['adapters', 'wifi', 'gateway', 'router', 'internet', 'trace', 'dns', 'web', 'upnp', 'firewall', 'lan', 'pc', 'autoruns', 'load', 'procs'];
    expect([...new Set(TUTTE)].sort()).toEqual([...veri].sort());
    expect(COMPONENTI).toHaveLength(FIGURE.overview.n.length);
    expect(COMPONENTI[0].nome).toBe('Processore'); // il cuore della stella
  });

  it('si accendono uno alla volta, e poi ballano insieme prima di unirsi', () => {
    INIZI.slice(1).forEach((t, i) => expect(t - INIZI[i]).toBeGreaterThanOrEqual(0.4));
    expect(INIZI[INIZI.length - 1]).toBeLessThan(PRIMA_UNIONE - 4);
  });

  it('l’unione aspetta la fine dell’analisi, anche quando le sonde sono tutte finite', () => {
    let c = prosegui(copioneVero(), 20, TUTTE, false);
    expect(c.unione).toBe(Infinity);
    expect(discesa(c, 60)).toBe(0);
    c = prosegui(c, 30, TUTTE, true);
    expect(c.unione).toBeGreaterThan(30);
    expect(c.unione).toBeLessThan(33);
    expect(prosegui(c, 40, TUTTE, true)).toBe(c); // una volta partita non si sposta
  });

  it('un’analisi già finita non taglia i giri', () => {
    expect(finita(0).unione).toBe(PRIMA_UNIONE);
    expect(PRIMA_UNIONE).toBeGreaterThan(LARGO);
  });

  it('un componente si accende quando sono finite tutte le sue misure', () => {
    const memoria = COMPONENTI.findIndex((e) => e.nome === 'Memoria');
    let c = prosegui(copioneVero(), 12, ['load'], false);
    expect(c.misurati![memoria]).toBe(Infinity);
    c = prosegui(c, 14, ['load', 'pc'], false);
    const quando = c.misurati![memoria];
    expect(quando).toBeGreaterThanOrEqual(14);
    c = prosegui(c, 18, ['load', 'pc', 'procs'], false);
    expect(c.misurati![memoria]).toBe(quando);
    expect(luce(c, memoria, quando - 0.01)).toBeLessThan(0.6);
    expect(luce(c, memoria, quando + 1)).toBe(1);
  });

  it('quelli finiti insieme si accendono uno dopo l’altro, e tutti prima dell’unione', () => {
    for (const fine of DURATE) {
      const c = finita(fine), v = [...c.misurati!].sort((a, b) => a - b);
      v.slice(1).forEach((t, i) => expect(t - v[i]).toBeGreaterThan(0.1));
      expect(v[v.length - 1]).toBeLessThan(c.unione);
    }
  });
});

describe('i giri', () => {
  it('un componente non si vede prima di accendersi, e arriva dal cielo', () => {
    const c = copioneVero();
    for (const n of OGNI.slice(1)) {
      expect(luce(c, n, INIZI[n])).toBe(0);
      expect(luce(c, n, INIZI[n] + 1)).toBe(1);
      const [prima, dopo] = [INIZI[n], INIZI[n] + 3].map((t) => lontani(posto(c, n, t), [0, 0]));
      expect(prima, COMPONENTI[n].nome).toBeGreaterThan(dopo + 0.4);
    }
  });

  it('girano leggeri: mai di scatto e mai in fretta, neanche quando si uniscono', () => {
    const passo = 1 / 60;
    for (const fine of DURATE) {
      const c = finita(fine);
      for (const n of OGNI) {
        let p = posto(c, n, INIZI[n]), v: number[] | null = null;
        for (let t = INIZI[n] + passo; t < c.unione + CHIUSO; t += passo) {
          const q = posto(c, n, t), w = [0, 1, 2].map((i) => (q[i] - p[i]) / passo), qui = `${COMPONENTI[n].nome} a ${t.toFixed(2)}, analisi di ${fine} s`;
          // Raggi della stella al secondo: attraversarla tutta vuol dire 2. Chi arriva corre di più, ma da lontano: conta quanto si vede (il film, più sotto).
          if (t > INIZI[n] + 1.5) expect(Math.hypot(...w), qui).toBeLessThan(1.5);
          if (v) expect(lontani(w, v), qui).toBeLessThan(0.09); // la velocità cambia poco da un fotogramma all'altro
          [p, v] = [q, w];
        }
      }
    }
  });

  it('prima di unirsi ogni coppia gira su sé stessa e tutte girano attorno al cuore', () => {
    const c = copioneVero(), da = INIZI[8] + 4, a = da + 30;
    /** Quanti giri fa b attorno ad a, in giri interi con la virgola. */
    const giri = (dove: (t: number) => readonly number[]) => {
      let tot = 0, prima = Math.atan2(dove(da)[1], dove(da)[0]);
      for (let t = da; t < a; t += 0.02) {
        const g = Math.atan2(dove(t)[1], dove(t)[0]);
        let d = g - prima;
        if (d > Math.PI) d -= 2 * Math.PI;
        if (d < -Math.PI) d += 2 * Math.PI;
        tot += d;
        prima = g;
      }
      return Math.abs(tot) / (2 * Math.PI);
    };
    /** Quanto si allontanano, al massimo, due componenti. */
    const distacco = (n: number, m: number) => Math.max(...Array.from({ length: 60 }, (_, i) => lontani(posto(c, n, da + i / 2), posto(c, m, da + i / 2))));
    for (const n of OGNI.slice(1)) {
      // Il compagno è quello che gli resta sempre vicino.
      const con = OGNI.slice(1).filter((m) => m !== n).sort((x, y) => distacco(n, x) - distacco(n, y))[0];
      expect(giri((t) => posto(c, n, t).map((v, i) => v - posto(c, con, t)[i])), `${COMPONENTI[n].nome} con ${COMPONENTI[con].nome}`).toBeGreaterThan(4);
      expect(giri((t) => posto(c, n, t)), COMPONENTI[n].nome).toBeGreaterThan(1.5);
    }
  });

  it('uniti, ognuno sta su una stella di quella di Polaris, qualunque sia la durata dell’analisi', () => {
    for (const fine of DURATE) {
      const c = finita(fine), presi = OGNI.map((n) => {
        const p = posto(c, n, c.unione + ARRIVO), d = FIGURE.overview.n.map((v) => lontani(p, v)), i = d.indexOf(Math.min(...d));
        expect(d[i], `${COMPONENTI[n].nome}, ${fine} s`).toBeLessThan(1e-6);
        expect(lontani(posto(c, n, c.unione + CHIUSO + 9), p)).toBeLessThan(1e-9); // e lì resta
        return i;
      });
      expect(new Set(presi).size, `${fine} s`).toBe(9);
      expect(presi[0]).toBe(8);
      // Alle quattro punte vanno i componenti che suonano il segno di STARNET (suoni.ts).
      expect([1, 2, 3, 4].every((n) => presi[n] < 4), `${fine} s: ${presi}`).toBe(true);
    }
  });
});

const stella = (nome: string): StellaScena => ({ nome, breve: '', tono: 'problema', disegno: null });
const chiedi = () => ['Internet', 'Sicurezza', 'Rete', 'Computer'].map(stella);
const FINESTRE: [w: number, h: number, lato: boolean][] = [[1320, 880, true], [390, 844, false], [2560, 1080, true]];

describe('il film', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { createElement: () => tela() });
    vi.stubGlobal('Path2D', class {});
    vi.stubGlobal('devicePixelRatio', 1);
  });
  afterEach(() => vi.unstubAllGlobals());
  /** La Panoramica in questa finestra, e dove sta la sua stella: come palco.tsx. */
  const pagina = (w: number, h: number, lato: boolean) => {
    const F = new Scena(tela(w, h));
    F.lato = lato;
    F.misura();
    const C = new Cielo(F);
    C.testo = lato ? 600 : 0;
    C.vai('overview');
    C.passo(0, chiedi, { fermo: false, cliente: false });
    const [x, y, z] = C.centro, a = F.dove(x, y, z)!, b = F.dove(x, y + GRANDE, z)!;
    return { F, C, sede: { x: a[0], y: a[1], r: a[1] - b[1] } };
  };

  it('l’ultimo fotogramma è la pagina, puntino per puntino', () => {
    for (const [w, h, lato] of FINESTRE) {
      const { F, C, sede } = pagina(w, h, lato), film = new Danza(tela(w, h)), c = finita(9);
      film.fotogramma(c, 2, 2);
      film.fotogramma(c, c.unione + CHIUSO, 0.03, sede);
      C.svela(film);
      C.passo(0, chiedi, { fermo: false, cliente: false });
      expect(film.F.n.n, `${w}`).toBe(F.n.n);
      const f = film.F.n.a, p = F.n.a;
      for (let i = 0; i < F.n.n * 6; i += 6) {
        const A = film.F.dove(f[i], f[i + 1], f[i + 2])!, B = F.dove(p[i], p[i + 1], p[i + 2])!;
        if (Math.hypot(A[0] - B[0], A[1] - B[1]) > 0.75 || [3, 4, 5].some((j) => Math.abs(f[i + j] - p[i + j]) > 1e-4)) throw new Error(`${w}: puntino ${i / 6}, ${A} invece di ${B}, ${f.slice(i + 3, i + 6)} invece di ${p.slice(i + 3, i + 6)}`);
      }
    }
  });

  it('la stella resta in mezzo finché si forma, poi va al suo posto senza saltare né tornare indietro', () => {
    for (const [w, h, lato] of FINESTRE) {
      const { sede } = pagina(w, h, lato), film = new Danza(tela(w, h)), c = finita(9), dove = (t: number) => {
        film.fotogramma(c, t, 1 / 60, t >= c.unione + SCENDE ? sede : undefined);
        return film.F.dove(0, 0, 0)!;
      };
      expect(lontani(dove(c.unione + SCENDE - 0.01), [w / 2, h / 2])).toBeLessThan(0.01);
      let prima = dove(c.unione + SCENDE), manca = lontani(prima, [sede.x, sede.y]);
      expect(lontani(prima, [w / 2, h / 2])).toBeLessThan(0.01);
      for (let t = c.unione + SCENDE; t <= c.unione + CHIUSO; t += 1 / 60) {
        const q = dove(t), m = lontani(q, [sede.x, sede.y]);
        expect(m).toBeLessThanOrEqual(manca + 1e-6);
        expect(lontani(q, prima)).toBeLessThan(0.05 * Math.max(w, h));
        [prima, manca] = [q, m];
      }
      expect(lontani(dove(c.unione + CHIUSO), [sede.x, sede.y])).toBeLessThan(0.01);
    }
  });

  it('ogni componente dice il suo nome, sempre accanto alla sua stella', () => {
    for (const [w, h] of FINESTRE) {
      const film = new Danza(tela(w, h)), c = copioneVero(), detti = new Set<number>();
      for (let t = 0; t < 10; t += 0.04) {
        film.fotogramma(c, t, 0.04);
        film.nomiQui.forEach((q, n) => {
          if (!q) return;
          detti.add(n);
          const [x, y] = film.F.dove(...(posto(c, n, t).map((v) => v * GRANDE) as [number, number, number]))!;
          if (x < 0 || x > w || y < 0 || y > h || x < q.x - 30 || x > q.x1 + 30 || Math.abs(q.y - y) > 80) throw new Error(`${w} a ${t.toFixed(2)}: ${COMPONENTI[n].nome} in ${[x, y].map(Math.round)}, il nome in ${[q.x, q.y].map(Math.round)}`);
        });
      }
      expect(detti.size, `${w}`).toBe(9);
    }
  });

  it('mentre arrivano e girano due componenti non si vanno mai addosso, e nessuno attraversa la finestra in meno di due secondi', () => {
    const film = new Danza(tela(1320, 880)), c = copioneVero();
    let prima: (number[] | null)[] = [];
    for (let t = 1; t < 40; t += 0.1) {
      film.fotogramma(c, t, 0.1);
      const p = OGNI.map((n) => (luce(c, n, t) > 0.2 ? film.F.dove(...(posto(c, n, t).map((v) => v * GRANDE) as [number, number, number]))! : null));
      p.forEach((a, n) => a && prima[n] && expect(lontani(a, prima[n]!) / 0.1, `${COMPONENTI[n].nome} a ${t.toFixed(1)}`).toBeLessThan(880 / 2));
      prima = p;
      for (const [i, a] of p.entries()) for (const [j, b] of p.entries()) if (a && b && i < j && lontani(a, b) < 35) throw new Error(`${COMPONENTI[i].nome} e ${COMPONENTI[j].nome} a ${t.toFixed(1)}: ${lontani(a, b).toFixed(0)} pixel`);
    }
  });

  it('nessun fotogramma con numeri rotti, né con troppi puntini', () => {
    for (const [w, h] of FINESTRE)
      for (const c of [copioneFisso(), finita(17.7), copioneVero()]) {
        const film = new Danza(tela(w, h)), fine = c.unione < Infinity ? c.unione + CHIUSO : 40;
        for (let t = 0; t <= fine; t += 0.21) {
          film.fotogramma(c, t, 0.21, { x: w / 2, y: h / 3, r: 200 });
          const { n, a } = film.F.n;
          expect(n, `t=${t}`).toBeLessThan(9000);
          expect(a.subarray(0, n * 6).every(Number.isFinite), `t=${t}`).toBe(true);
        }
      }
  });

  it('un granello parte dalla scia e arriva alla stella: in mezzo non sparisce e non salta', () => {
    const film = new Danza(tela(1320, 880)), c = finita(9), quanti = 1200, qui = () => Array.from({ length: quanti }, (_, i) => Array.from(film.F.n.a.subarray(i * 6, i * 6 + 3)));
    film.fotogramma(c, c.unione - 0.5, 0.03);
    let prima = qui();
    for (let t = c.unione - 0.5 + 1 / 60; t < c.unione + ARRIVO + 1; t += 1 / 60) {
      film.fotogramma(c, t, 1 / 60);
      const ora = qui();
      ora.forEach((p, i) => {
        if (lontani(p, prima[i]) > 0.12) throw new Error(`granello ${i} a ${t.toFixed(2)}: ${prima[i]} poi ${p}`);
      });
      prima = ora;
    }
  });
});

describe('quando si apre', () => {
  const si = { diretta: false, vista: false, ridotto: false, leggera: false };
  it('all’avvio, una volta per finestra', () => {
    expect(daAprire(si)).toBe(true);
    expect(daAprire({ ...si, vista: true })).toBe(false); // pagina ricaricata
    expect(daAprire({ ...si, diretta: true })).toBe(false); // riaperto come amministratore sul trasferimento
    expect(daAprire({ ...si, ridotto: true })).toBe(false); // «riduci movimento»
    expect(daAprire({ ...si, leggera: true })).toBe(false); // grafica leggera
  });

  it('segue l’avvio dell’app', () => {
    expect(statoApertura({ agente: undefined, rapporto: false, inCorso: false, errore: false })).toBe('attesa');
    expect(statoApertura({ agente: true, rapporto: false, inCorso: false, errore: false })).toBe('attesa'); // l'analisi sta per partire
    expect(statoApertura({ agente: true, rapporto: false, inCorso: true, errore: false })).toBe('attesa');
    expect(statoApertura({ agente: true, rapporto: true, inCorso: true, errore: false })).toBe('attesa'); // il rapporto di prima non basta
    expect(statoApertura({ agente: true, rapporto: true, inCorso: false, errore: false })).toBe('pronta');
    expect(statoApertura({ agente: false, rapporto: true, inCorso: false, errore: false })).toBe('pronta'); // dati dimostrativi
    expect(statoApertura({ agente: true, rapporto: false, inCorso: false, errore: true })).toBe('errore');
  });
});

describe('parole', () => {
  const passi = [
    { id: 'adapters', label: 'Schede di rete', state: 'done' as const },
    { id: 'wifi', label: 'Wi-Fi e reti vicine', state: 'running' as const },
    { id: 'dns', label: 'DNS', state: 'pending' as const },
  ];
  const html = () => renderToStaticMarkup(createElement(Apertura, { stato: 'attesa', passi, cielo: { current: null }, onFase: () => {} }));
  it('sotto i giri si legge la misura che l’agente sta facendo davvero', () => {
    expect(didascalia('attesa', passi)).toBe('Wi-Fi e reti vicine');
    expect(didascalia('attesa', [])).toBe('');
    expect(didascalia('attesa', passi.map((p) => ({ ...p, state: 'done' as const })))).toBe('Ultimi controlli');
    expect(didascalia('pronta', passi)).toBe('');
  });

  it('la pagina ha il pulsante per saltarla e il testo per i lettori di schermo', () => {
    expect(html()).toMatch(/<button[^>]*>Salta<\/button>/);
    expect(html()).toContain('role="status"');
    expect(html()).toMatch(/<canvas[^>]*aria-hidden="true"/);
  });

  it('la musica si può spegnere dal film', () => {
    expect(html()).toMatch(/<button[^>]*role="switch"[^>]*aria-checked="true"[^>]*>(?:<i[^>]*><\/i>)?Suoni<\/button>/);
  });
});
