import { describe, expect, it } from 'vitest';
import { analyze, type Analysis, type Scan } from '../src/engine';
import { clinicScan } from '../src/demo/clinic';
import { demoScan } from '../src/demo/sample';
import { bello, corto } from '../src/ui/cielo/stelle';
import { gruppoDelPiano, quadroPiano } from '../src/ui/cielo/stelle-altre';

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
    expect(q.frase).toBe(`${a.plan.length} cose da sistemare.`);
    expect(JSON.stringify(q)).not.toMatch(/undefined|NaN/);
  });

  it('i nomi attorno al guasto si leggono anche in fila', () => {
    expect(['Stanza · Bagno', 'Stabilità verso Internet (jitter)', 'Spazio libero (C:, Windows)', 'Firma dei programmi'].map(corto)).toEqual(['Stanza Bagno', 'Stabilità verso Internet', 'Spazio libero', 'Firma dei programmi']);
  });

  it('segnata come fatta la stella guarisce, e resta scritto che lo ha detto il tecnico', () => {
    const [, , a] = CASI[0], ids = a.plan.map((p) => p.action.id), q = quadroPiano(a, [ids[1]], 0);
    expect(q.stelle.map((x) => x.id)).toEqual(ids.slice(0, 4));
    expect(q.stelle[1]).toMatchObject({ tono: 'ok', breve: 'fatto', sotto: 'Segnato da te: rifai l’analisi per la conferma.' });
    expect(q.stelle[0].tono).toBe('problema');
    expect(q.frase).toBe(`${a.plan.length - 1} cose da sistemare.`);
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
