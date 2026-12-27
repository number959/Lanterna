import type { View } from '../views';
import type { P3 } from './lib';

// Le tredici costellazioni, una per pagina. Le prime quattro stelle sono le risposte della pagina, nell'ordine delle righe.

export type PaginaId = View;
/** Quello che dice una stella: come sta, o perché non lo sa. */
export type Tono = 'ok' | 'niente' | 'attesa' | 'attenzione' | 'problema';

/** Le pagine, nell'ordine del menu e dei tasti: 1-9, poi 0. */
export const NOMI: Record<PaginaId, string> = {
  overview: 'Panoramica', pc: 'Computer', telefono: 'Telefono', wifi: 'Wi-Fi', lan: 'Rete locale', internet: 'Internet e DNS', router: 'Router e sicurezza', infra: 'Infrastruttura', plan: 'Piano d’azione', monitor: 'Monitor', guide: 'Guida', inventario: 'Inventario tecnico',
  trasferimento: 'Trasferimento dati',
};

export interface Figura {
  /** Le stelle: x, y, profondità. */
  n: P3[];
  /** I fili tra le stelle. */
  f: [number, number][];
  /** Da che parte va il nome delle prime quattro. */
  s: ('l' | 'r' | 't' | 'b')[];
}

const arco = (c: [number, number], r: number, da: number, a: number, n: number): P3[] =>
  Array.from({ length: n }, (_, i) => {
    const g = ((da + ((a - da) * i) / (n - 1)) * Math.PI) / 180;
    return [c[0] + r * Math.cos(g), c[1] + r * Math.sin(g), 0];
  });
const fila = (...q: number[]): [number, number][] => q.slice(1).map((b, i) => [q[i], b]);

export const FIGURE: Record<PaginaId, Figura> = {
  // La stella STARNET, con le stesse nove stelle in cui finisce l'apertura.
  overview: {
    n: [[0, 1, 0], [1, 0, 0], [0, -1, 0], [-1, 0, 0], [0.39, 0.345, 0.1], [0.39, -0.345, 0.1], [-0.39, -0.345, 0.1], [-0.39, 0.345, 0.1], [0, 0, 0.2]],
    f: [...fila(0, 4, 1, 5, 2, 6, 3, 7, 0), [8, 0], [8, 1], [8, 2], [8, 3]], s: ['r', 'b', 'r', 'b'],
  },
  // Il portatile.
  pc: {
    n: [[-0.66, 0.8, -0.1], [0.66, 0.8, -0.1], [1, -0.62, 0.3], [-1, -0.62, 0.3], [0.66, -0.14, 0], [-0.66, -0.14, 0], [0.2, -0.46, 0.2], [-0.2, -0.46, 0.2]],
    f: [...fila(0, 1, 4, 5, 0), [4, 2], [2, 3], [3, 5], [6, 7]], s: ['l', 'r', 'b', 'b'],
  },
  // Il telefono: lo schermo, la fotocamera in alto e la barra in basso.
  telefono: {
    n: [[-0.5, 0.8, 0], [0.5, 0.8, 0], [0.5, -0.8, 0], [-0.5, -0.8, 0], [-0.36, 0.94, 0], [0.36, 0.94, 0], [0.36, -0.94, 0], [-0.36, -0.94, 0], [0, 0.78, 0.1], [-0.16, -0.8, 0.1], [0.16, -0.8, 0.1]],
    f: [...fila(0, 4, 5, 1, 2, 6, 7, 3, 0), [9, 10]], s: ['l', 'r', 'r', 'l'],
  },
  // L'antenna.
  wifi: {
    n: [[0, -0.72, 0.2], [-1.02, 0.14, 0], [0, 0.64, -0.1], [1.02, 0.14, 0], ...arco([0, -0.72], 0.5, 138, 42, 3), ...arco([0, -0.72], 0.92, 138, 42, 4), [-0.55, 0.51, 0], [0.55, 0.51, 0]],
    f: [...fila(4, 5, 6), ...fila(7, 8, 9, 10), ...fila(1, 11, 2, 12, 3)], s: ['r', 'b', 't', 'b'],
  },
  // La casa.
  lan: {
    n: [[0, 0.86, 0], [0.92, 0.18, 0.1], [0.7, -0.72, 0], [-0.7, -0.72, 0], [-0.92, 0.18, 0.1], [0.7, 0.18, 0], [-0.7, 0.18, 0], [-0.18, -0.72, 0.1], [-0.18, -0.2, 0.1], [0.18, -0.2, 0.1], [0.18, -0.72, 0.1]],
    f: [...fila(4, 0, 1, 5, 2, 10, 9, 8, 7, 3, 6, 4), [6, 5]], s: ['r', 'b', 'b', 'b'],
  },
  // Il globo.
  internet: {
    n: [...arco([0, 0], 0.84, 90, -180, 4), [0.594, 0.594, 0], [0.594, -0.594, 0], [-0.594, -0.594, 0], [-0.594, 0.594, 0], [0.34, 0, 0.3], [-0.34, 0, 0.3], [0.25, 0.46, 0.2], [0.25, -0.46, 0.2], [-0.25, -0.46, 0.2], [-0.25, 0.46, 0.2]],
    f: [...fila(0, 4, 1, 5, 2, 6, 3, 7, 0), ...fila(0, 10, 8, 11, 2, 12, 9, 13, 0), ...fila(3, 9, 8, 1), ...fila(7, 13, 10, 4), ...fila(6, 12, 11, 5)], s: ['r', 'b', 'r', 'b'],
  },
  // Lo scudo.
  router: {
    n: [[-0.72, 0.66, 0], [0.72, 0.66, 0], [0, -0.86, 0], [0, 0.14, 0.3], [0, 0.84, 0], [0.7, 0, 0], [0.44, -0.5, 0], [-0.44, -0.5, 0], [-0.7, 0, 0], [0, -0.26, 0.3]],
    f: [...fila(0, 4, 1, 5, 6, 2, 7, 8, 0), [3, 9]], s: ['l', 'r', 'r', 'r'],
  },
  // L'armadio di rete.
  infra: {
    n: [[-0.52, 0.72, 0.1], [0.52, 0.26, 0.1], [-0.52, -0.22, 0.1], [0.52, -0.7, 0.1], [0.52, 0.72, 0.1], [-0.52, 0.26, 0.1], [0.52, -0.22, 0.1], [-0.52, -0.7, 0.1], [-0.28, 0.9, -0.3], [0.76, 0.9, -0.3], [0.76, -0.52, -0.3]],
    f: [[0, 4], [5, 1], [2, 6], [7, 3], ...fila(0, 5, 2, 7), ...fila(4, 1, 6, 3), ...fila(0, 8, 9, 4), ...fila(9, 10, 3)], s: ['l', 'r', 'l', 'r'],
  },
  // La spunta.
  plan: {
    n: [[-0.98, 0.16, 0], [-0.34, -0.56, 0.1], [0.34, 0.16, 0], [1, 0.82, -0.1], [-0.66, -0.2, 0], [0, -0.2, 0], [0.67, 0.5, 0]],
    f: fila(0, 4, 1, 5, 2, 6, 3), s: ['t', 'b', 'r', 't'],
  },
  // Il battito.
  monitor: {
    n: [[-0.78, 0.34, 0], [-0.18, 0.78, 0], [0.42, 0.5, 0], [0.92, 0.24, 0], [-1.16, -0.12, 0], [-0.98, -0.12, 0], [-0.5, -0.42, 0], [0.12, -0.8, 0], [0.68, -0.38, 0], [1.08, -0.12, 0], [1.24, -0.12, 0]],
    f: fila(4, 5, 0, 6, 1, 7, 2, 8, 3, 9, 10), s: ['l', 'l', 't', 't'],
  },
  // Il libro.
  guide: {
    n: [[-1, 0.5, 0.2], [1, 0.5, 0.2], [1, -0.5, 0.2], [-1, -0.5, 0.2], [0, 0.36, 0], [0, -0.66, 0], [-0.5, 0.66, 0.1], [0.5, 0.66, 0.1], [-0.5, -0.36, 0.1], [0.5, -0.36, 0.1]],
    f: [...fila(4, 6, 0, 3, 8, 5, 9, 2, 1, 7, 4), [4, 5]], s: ['t', 't', 'b', 'b'],
  },
  // Il palazzo.
  inventario: {
    n: [[-0.68, 0.6, -0.2], [0.68, 0.3, -0.2], [-0.68, -0.02, -0.2], [0.68, -0.68, -0.2], [0, 0.88, 0.2], [0.68, 0.62, -0.2], [0, 0.46, 0.2], [-0.68, 0.29, -0.2], [0, 0.04, 0.2], [0.68, -0.03, -0.2], [0, -0.38, 0.2], [-0.68, -0.33, -0.2], [0.68, -0.36, -0.2], [-0.68, -0.64, -0.2], [0, -0.8, 0.2]],
    f: [...fila(0, 4, 5), ...fila(7, 6, 1), ...fila(2, 8, 9), ...fila(11, 10, 12), ...fila(13, 14, 3), ...fila(4, 6, 8, 10, 14), ...fila(0, 7, 2, 11, 13), ...fila(5, 1, 9, 12, 3)], s: ['l', 'r', 'l', 'r'],
  },
  // Il ponte.
  trasferimento: {
    n: [[-1.2, -0.34, 0.1], [-0.56, 0.7, 0], [0.56, 0.7, 0], [1.2, -0.34, 0.1], [-0.9, 0.06, 0], [-0.28, 0.14, 0], [0, -0.04, 0], [0.28, 0.14, 0], [0.9, 0.06, 0], [-0.56, -0.34, 0], [0.56, -0.34, 0], [-0.56, -0.7, 0], [0.56, -0.7, 0], [-0.28, -0.34, 0], [0, -0.34, 0], [0.28, -0.34, 0]],
    f: [...fila(0, 4, 1, 5, 6, 7, 2, 8, 3), ...fila(0, 9, 13, 14, 15, 10, 3), ...fila(1, 9, 11), ...fila(2, 10, 12), [5, 13], [6, 14], [7, 15]], s: ['b', 't', 't', 'b'],
  },
};

/** La figura per il menu, in SVG: le stelle malate sono grosse e i loro fili sono strappati, così si riconoscono anche senza colore. */
export function icona(id: PaginaId, male: (Tono | undefined)[] = []): string {
  const { n, f } = FIGURE[id], x = (q: number) => (22 + q * 15).toFixed(1), y = (q: number) => (13 - q * 11.5).toFixed(1);
  const fili = f
    .map(([a, b]) => {
      const [s, m] = male[a] ? [n[b], n[a]] : [n[a], n[b]], k = male[a] || male[b] ? 0.45 : 1;
      return `M${x(s[0])} ${y(s[1])}L${x(s[0] + (m[0] - s[0]) * k)} ${y(s[1] + (m[1] - s[1]) * k)}`;
    })
    .join('');
  const stelle = n.slice(0, 4).map((q, i) => `<circle cx="${x(q[0])}" cy="${y(q[1])}" r="${male[i] ? 3.4 : 1.7}"${male[i] ? ` data-tono="${male[i]}"` : ''}/>`);
  return `<svg viewBox="0 0 44 26" aria-hidden="true"><path d="${fili}"/>${stelle.join('')}</svg>`;
}
