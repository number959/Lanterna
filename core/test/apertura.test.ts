import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Apertura, daAprire, didascalia, statoApertura } from '../src/ui/apertura/apertura';
import { STAR_LEFT, STAR_RIGHT } from '../src/ui/brand-paths';
import { TAGLIO } from '../src/ui/apertura/facciata';
import { ELEMENTI, solido } from '../src/ui/apertura/modelli';
import {
  APERTURA, APRE, bande, CENTRO, CHIUSO, copioneFisso, copioneVero, discesa, facciata, fotogramma, inScena, INIZI, LARGO, MONTAGGIO, PRIMA_UNIONE, prosegui, SALITA,
} from '../src/ui/apertura/regia';
import { vista } from '../src/ui/apertura/rete';
import type { Fotogramma } from '../src/ui/apertura/regia';

// Apertura cinematografica: il copione si prova senza schermo. Come si vede si guarda nel browser (docs/VERIFICHE.md §20).

const W = 1360, H = 860;
/** Dove finisce sullo schermo un punto della scena, da -1 a 1. */
function sullo(f: Fotogramma, p: [number, number, number]) {
  const m = vista(f, W / H), q = [0, 1, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
  return [q[0] / q[2], q[1] / q[2]];
}

describe('copione', () => {
  it('ogni elemento della rete ha la sua ripresa, uno dopo l’altro, e quando è inquadrato viene scansionato per intero', () => {
    expect(MONTAGGIO).toHaveLength(ELEMENTI.length);
    const c = copioneFisso();
    ELEMENTI.forEach((e, i) => {
      const fine = i + 1 < INIZI.length ? INIZI[i + 1] : LARGO;
      expect(inScena(INIZI[i] + 0.01)).toBe(i);
      expect(fotogramma(c, INIZI[i] - 0.01, W, H).elementi[i * 4 + 1]).toBe(0); // prima non si vede
      expect(fotogramma(c, fine, W, H).elementi[i * 4]).toBeGreaterThan(e.alto); // alla fine la lama è passata tutta
    });
    expect(inScena(LARGO)).toBe(-1);
  });

  it('la facciata si apre una volta sola: dopo l’unione non si richiude, e le bande del cinema si ritirano', () => {
    const c = copioneFisso();
    for (const t of [0, APRE]) expect(facciata(t)).toBe(0);
    for (let t = APRE + APERTURA; t < c.unione + CHIUSO + 5; t += 0.05) expect(facciata(t), `t=${t}`).toBe(1);
    expect(bande(W, H, c, LARGO)).toBeCloseTo((H - W / 2.39) / 2, 6);
    expect(bande(W, H, c, c.unione)).toBe(bande(W, H, c, LARGO));
    expect(bande(W, H, c, c.unione + CHIUSO)).toBe(0);
  });

  it('l’unione aspetta la fine dell’analisi, anche quando le sonde sono tutte finite', () => {
    const tutte = ELEMENTI.flatMap((e) => e.sonde);
    let c = prosegui(copioneVero(), 20, tutte, false);
    expect(c.unione).toBe(Infinity);
    expect(discesa(c, 60)).toBe(0);
    c = prosegui(c, 30, tutte, true);
    expect(c.unione).toBeGreaterThan(30);
    expect(c.unione).toBeLessThan(33);
    expect(prosegui(c, 40, tutte, true)).toBe(c); // una volta partita non si sposta
  });

  it('un’analisi già finita non taglia il montaggio', () => {
    expect(prosegui(copioneVero(), 0, [], true).unione).toBe(PRIMA_UNIONE);
    expect(PRIMA_UNIONE).toBeGreaterThan(LARGO);
  });

  it('un elemento si accende quando sono finite tutte le sue misure', () => {
    const router = ELEMENTI.findIndex((e) => e.id === 'router');
    let c = prosegui(copioneVero(), 12, ['gateway', 'upnp'], false);
    expect(c.misurati![router]).toBe(Infinity);
    c = prosegui(c, 14, ['gateway', 'upnp', 'router'], false);
    expect(c.misurati![router]).toBe(14);
    c = prosegui(c, 18, ['gateway', 'upnp', 'router', 'pc'], false);
    expect(c.misurati![router]).toBe(14);
    const luce = (t: number) => fotogramma(c, t, W, H).elementi[router * 4 + 1];
    expect(luce(13.9)).toBeLessThan(0.5);
    expect(luce(15)).toBe(1);
  });

  it('gli elementi usano solo misure che l’agente fa davvero', () => {
    // I passi di windows/internal/collect.
    const vere = ['adapters', 'wifi', 'gateway', 'router', 'internet', 'trace', 'dns', 'web', 'upnp', 'firewall', 'lan', 'pc', 'load', 'procs'];
    expect(ELEMENTI.flatMap((e) => e.sonde).sort()).toEqual([...vere].sort());
  });

  it('visti dall’alto, gli elementi sono i vertici della stella del marchio', () => {
    const c = copioneFisso();
    const f = fotogramma(c, c.unione + SALITA, W, H);
    for (const e of ELEMENTI) {
      const [x, y] = sullo(f, [e.posto[0] * 11, 0, e.posto[1] * 11]);
      // f.stella = distanza delle punte in altezze del quadro; lo schermo va da -1 a 1.
      expect(x * W / 2 / H / f.quadro).toBeCloseTo(e.posto[0] * f.stella, 2);
      expect(-y / 2 / f.quadro).toBeCloseTo(e.posto[1] * f.stella, 2);
    }
  });

  it('la stella del film finisce sulla stella della pagina: stesso centro, stessa punta', () => {
    for (const [w, h, x, y, r] of [[1360, 860, 962, 392, 268], [390, 780, 195, 214, 138], [2560, 1080, 1790, 498, 341]]) {
      const c = copioneFisso(), posto = { x, y, r }, punta = (t: number) => fotogramma(c, t, w, h, posto).stella * h * fotogramma(c, t, w, h, posto).quadro;
      // Finché sale sta in mezzo allo schermo, grande quanto la rete vista dall'alto.
      const prima = c.unione + SALITA;
      expect(discesa(c, prima)).toBe(0);
      expect(punta(prima)).toBeCloseTo(fotogramma(c, prima, w, h).stella * h * fotogramma(c, prima, w, h).quadro, 6);
      // Poi va dritta al suo posto, senza saltare e senza tornare indietro.
      let k = 0;
      for (let t = prima; t <= c.unione + CHIUSO; t += 0.02) {
        expect(discesa(c, t)).toBeGreaterThanOrEqual(k);
        expect(discesa(c, t) - k).toBeLessThan(0.08);
        k = discesa(c, t);
      }
      expect(discesa(c, c.unione + CHIUSO)).toBe(1);
      expect(punta(c.unione + CHIUSO)).toBeCloseTo(r, 6);
    }
  });

  it('nessun fotogramma con numeri rotti, in finestre larghe e strette', () => {
    const c = copioneFisso();
    for (const [w, h] of [[1360, 860], [390, 780], [2560, 1080]])
      for (let t = 0; t < c.unione + CHIUSO + 1; t += 0.05) {
        const f = fotogramma(c, t, w, h, { x: w / 2, y: h / 2, r: 200 });
        const numeri = [...f.occhio, ...f.guarda, f.fuoco, f.quadro, f.nitido, f.apertura, f.stella, ...f.faro, ...f.terra, ...f.elementi, ...vista(f, w / h)];
        expect(numeri.every(Number.isFinite), `t=${t}`).toBe(true);
      }
  });
});

describe('modelli', () => {
  it('ogni elemento sta tra terra e la sua altezza', () => {
    for (const e of ELEMENTI) {
      const s = solido(e), y = s.punti.filter((_, i) => i % 4 === 1);
      expect(s.punti.every(Number.isFinite), e.id).toBe(true);
      expect(y.reduce((a, b) => Math.min(a, b), 0), e.id).toBeGreaterThan(-0.05);
      expect(y.reduce((a, b) => Math.max(a, b), 0), e.id).toBeLessThanOrEqual(e.alto + 0.05);
    }
  }, 20000);
});

describe('taglio della facciata', () => {
  /** Il contorno come poligono: nel marchio ci sono solo M, L e C con coordinate assolute. */
  function poligono(d: string): [number, number][] {
    const n = d.replace(/,/g, ' ').match(/[MLCZ]|-?\d+(\.\d+)?/g)!;
    const p: [number, number][] = [];
    let i = 0, com = '';
    const num = () => Number(n[i++]);
    while (i < n.length) {
      if (/[MLCZ]/.test(n[i])) com = n[i++];
      if (com === 'Z') continue;
      if (com === 'C') {
        const a = p[p.length - 1], b = [num(), num()], c = [num(), num()], e = [num(), num()];
        for (let k = 1; k <= 12; k++) {
          const t = k / 12, u = 1 - t;
          p.push([0, 1].map((j) => u ** 3 * a[j] + 3 * u * u * t * b[j] + 3 * u * t * t * c[j] + t ** 3 * e[j]) as [number, number]);
        }
      } else p.push([num(), num()]);
    }
    return p;
  }
  const dentro = (q: [number, number], p: [number, number][]) => {
    let d = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++)
      if (p[i][1] > q[1] !== p[j][1] > q[1] && q[0] < ((p[j][0] - p[i][0]) * (q[1] - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) d = !d;
    return d;
  };

  it('passa nel canale a S: le due metà della stella restano intere', () => {
    const mezze = [STAR_LEFT, STAR_RIGHT].map(poligono);
    expect(dentro([520, 515], mezze[0])).toBe(true); // la prova che il controllo vede le metà
    expect(dentro([740, 515], mezze[1])).toBe(true);
    // La stessa curva di facciata.ts (Catmull-Rom), a passi fitti.
    for (let i = 0; i < TAGLIO.length - 1; i++) {
      const [a, b, c, d] = [TAGLIO[Math.max(0, i - 1)], TAGLIO[i], TAGLIO[i + 1], TAGLIO[Math.min(TAGLIO.length - 1, i + 2)]];
      for (let k = 0; k <= 20; k++) {
        const t = k / 20, u = 1 - t;
        const q = [0, 1].map((j) => u ** 3 * b[j] + 3 * u * u * t * (b[j] + (c[j] - a[j]) / 6) + 3 * u * t * t * (c[j] - (d[j] - b[j]) / 6) + t ** 3 * c[j]) as [number, number];
        for (const [m, p] of mezze.entries()) expect(dentro(q, p), `punto ${q} nella metà ${m}`).toBe(false);
      }
    }
    expect(CENTRO[0]).toBeCloseTo(627, 0);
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

describe('didascalie', () => {
  const passi = [
    { id: 'adapters', label: 'Schede di rete', state: 'done' as const },
    { id: 'wifi', label: 'Wi-Fi e reti vicine', state: 'running' as const },
    { id: 'dns', label: 'DNS', state: 'pending' as const },
  ];
  it('nel montaggio il nome dell’elemento, poi la misura vera in corso', () => {
    const c = copioneVero();
    expect(didascalia(c, 0.2, passi)).toBe('');
    expect(didascalia(c, INIZI[3] + 0.1, passi)).toBe(ELEMENTI[3].nome);
    expect(didascalia(c, LARGO + 1, passi)).toBe('Wi-Fi e reti vicine');
    expect(didascalia(c, LARGO + 1, [])).toBe('');
    expect(didascalia(c, LARGO + 1, passi.map((p) => ({ ...p, state: 'done' as const })))).toBe('Ultimi controlli');
    expect(didascalia(copioneFisso(), PRIMA_UNIONE + 0.5, passi)).toBe('');
  });

  it('la pagina ha il pulsante per saltarla e il testo per i lettori di schermo', () => {
    const html = renderToStaticMarkup(createElement(Apertura, { stato: 'attesa', passi, cielo: { current: null }, onFase: () => {} }));
    expect(html).toMatch(/<button[^>]*>Salta<\/button>/);
    expect(html).toContain('role="status"');
    expect(html).toMatch(/<canvas[^>]*aria-hidden="true"/);
  });

  it('la musica si può spegnere dal film', () => {
    const html = renderToStaticMarkup(createElement(Apertura, { stato: 'attesa', passi, cielo: { current: null }, onFase: () => {} }));
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*aria-label="Suoni"/);
  });
});
