// Gli elementi della rete dell'apertura, disegnati a puntini di luce come in un'incisione: ogni oggetto è fatto di
// superfici, e dove la superficie è più chiara i puntini sono più fitti. Misure in metri circa, con l'origine a terra al
// centro dell'oggetto: x a destra, y in alto, z verso chi guarda.

type P3 = [x: number, y: number, z: number];

/** Numero pseudocasuale tra 0 e 1, sempre lo stesso per lo stesso indice: ogni apertura è uguale all'altra. */
export function caso(i: number): number {
  const x = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Una superficie: il punto (a, b) del quadrato da 0 a 1 nello spazio, in quante celle va divisa, quanto è chiara lì. */
interface Superficie {
  f: (a: number, b: number) => P3;
  na: number;
  nb: number;
  trama?: (a: number, b: number) => number;
  /** Fa luce da sé: schermi e spie non dipendono dall'illuminazione. */
  accesa?: boolean;
}

const piano = (o: P3, u: P3, v: P3, trama?: Superficie['trama'], accesa?: boolean): Superficie => ({
  f: (a, b) => [o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b],
  na: 1,
  nb: 1,
  trama,
  accesa,
});

interface Facce {
  davanti?: Superficie['trama'];
  sopra?: Superficie['trama'];
  lati?: Superficie['trama'];
}

/** Scatola appoggiata in (x, y, z): sul davanti `a` va da sinistra a destra e `b` dal basso in alto. */
function scatola(x: number, y: number, z: number, w: number, h: number, d: number, t: Facce = {}): Superficie[] {
  const s = x - w / 2, r = x + w / 2, f = z + d / 2, k = z - d / 2;
  return [
    piano([s, y, f], [w, 0, 0], [0, h, 0], t.davanti),
    piano([r, y, k], [-w, 0, 0], [0, h, 0], t.lati),
    piano([r, y, f], [0, 0, -d], [0, h, 0], t.lati),
    piano([s, y, k], [0, 0, d], [0, h, 0], t.lati),
    piano([s, y + h, f], [w, 0, 0], [0, 0, -d], t.sopra),
  ];
}

const disco = (c: P3, r: number, verso: 1 | -1, trama?: Superficie['trama'], accesa?: boolean): Superficie => ({
  f: (a, b) => [c[0] + r * b * Math.cos(a * 2 * Math.PI) * verso, c[1], c[2] - r * b * Math.sin(a * 2 * Math.PI)],
  na: 40,
  nb: 5,
  trama,
  accesa,
});

/** Tubo lungo una linea di punti. */
function tubo(p: P3[], r: number, trama?: Superficie['trama']): Superficie {
  const n = p.length - 1;
  return {
    f: (a, b) => {
      const k = Math.min(n - 1, Math.floor(b * n)), q = b * n - k;
      const [A, B] = [p[k], p[k + 1]];
      const d: P3 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      const l = Math.hypot(...d);
      // Due direzioni perpendicolari al tubo.
      const u: P3 = Math.abs(d[1]) / l > 0.9 ? [1, 0, 0] : [d[2] / Math.hypot(d[0], d[2]), 0, -d[0] / Math.hypot(d[0], d[2])];
      const v: P3 = [(d[1] * u[2] - d[2] * u[1]) / l, (d[2] * u[0] - d[0] * u[2]) / l, (d[0] * u[1] - d[1] * u[0]) / l];
      const c = r * Math.cos(-a * 2 * Math.PI), s = r * Math.sin(-a * 2 * Math.PI);
      return [A[0] + d[0] * q + u[0] * c + v[0] * s, A[1] + d[1] * q + u[1] * c + v[1] * s, A[2] + d[2] * q + u[2] * c + v[2] * s];
    },
    na: 8,
    nb: n,
    trama,
  };
}

/** Dentro il rettangolo (a0, b0)-(a1, b1)? */
const tra = (a: number, b: number, a0: number, b0: number, a1: number, b1: number) => a > a0 && a < a1 && b > b0 && b < b1;
/** Posizione dentro la casella n-esima di una fila, da 0 a 1. */
const passo = (x: number, n: number) => x * n - Math.floor(x * n);

/** La stella a quattro punte, da 0 (centro) a 1 (bordo); oltre 1 si è fuori. */
const stella = (x: number, y: number) => (Math.sqrt(Math.abs(x)) + Math.sqrt(Math.abs(y))) ** 2;

function portatile(): Superficie[] {
  const tasti = (a: number, b: number) => {
    const g = 1 - b; // dal fondo (cerniera) al davanti
    if (tra(a, g, 0.06, 0.08, 0.94, 0.6)) {
      const c = passo((a - 0.06) / 0.88, 14), r = passo((g - 0.08) / 0.52, 5);
      return tra(c, r, 0.12, 0.14, 0.9, 0.88) ? 0.95 : 0.05;
    }
    if (tra(a, g, 0.34, 0.68, 0.66, 0.95)) return tra(a, g, 0.35, 0.69, 0.65, 0.94) ? 0.3 : 0.9;
    return 0.42;
  };
  const schermo = (a: number, b: number) => {
    if (!tra(a, b, 0.03, 0.05, 0.97, 0.96)) return 0.08;
    const s = stella((a - 0.5) * 3.1, (b - 0.52) * 2.1);
    if (s < 1) return Math.abs(a - 0.5 - (b - 0.52) * 0.14) < 0.006 ? 0.1 : 1;
    return 0.1 + 0.12 * Math.max(0, 1.6 - s);
  };
  return [
    ...scatola(0, 0, 0, 2.1, 0.07, 1.4, { sopra: tasti }),
    { ...piano([-1.05, 0.07, -0.68], [2.1, 0, 0], [0, 1.34, -0.4], schermo, true) },
    { ...piano([1.05, 0.07, -0.74], [-2.1, 0, 0], [0, 1.36, -0.4], () => 0.5) },
    { ...piano([-1.05, 1.41, -1.08], [2.1, 0, 0], [0, 0.02, -0.06], () => 1) },
  ];
}

function switchDiRete(): Superficie[] {
  const N = 8;
  const porte = (a: number, b: number) => {
    const x = (a - 0.05) / 0.9, i = passo(x, N);
    if (x < 0 || x > 1) return 0.45;
    if (tra(i, b, 0.14, 0.74, 0.3, 0.86) || (tra(i, b, 0.7, 0.74, 0.86, 0.86) && caso(Math.floor(x * N)) > 0.35)) return 1.6; // spie
    if (tra(i, b, 0.1, 0.12, 0.9, 0.66)) {
      if (!tra(i, b, 0.17, 0.2, 0.83, 0.58)) return 1.8; // bordo della presa
      return tra(i, b, 0.24, 0.42, 0.76, 0.58) && passo((i - 0.24) / 0.52, 8) < 0.45 ? 1.6 : 0.01; // gli otto contatti
    }
    return 0.42;
  };
  const cavi = [1, 2, 4, 6].flatMap((i) => {
    const x = -1.17 + 0.2925 * (i + 0.5);
    const fuori: P3[] = [];
    for (let k = 0; k <= 14; k++) {
      const s = k / 14;
      fuori.push([x + (i - 3) * 0.22 * s * s, 0.15 * (1 - s) ** 1.5 + 0.035, 0.75 + s * 2.6]);
    }
    return [...scatola(x, 0.08, 0.64, 0.17, 0.13, 0.24, { sopra: () => 0.95 }), tubo(fuori, 0.035)];
  });
  return [...scatola(0, 0, 0, 2.6, 0.38, 1.1, { davanti: porte, sopra: (a, b) => (tra(a, b, 0.1, 0.55, 0.9, 0.85) && passo(a, 34) < 0.5 ? 0.06 : 0.6) }), ...cavi];
}

function muro(): Superficie[] {
  const mattoni = (file: number, colonne: number) => (a: number, b: number) => {
    const f = Math.floor(b * file), x = a * colonne + (f % 2) * 0.5, c = Math.floor(x);
    const i = x - c, j = b * file - f;
    return i < 0.035 || i > 0.965 || j < 0.07 || j > 0.93 ? 0.03 : 0.45 + 0.6 * caso(f * 37 + c * 11);
  };
  return scatola(0, 0, 0, 4.4, 2.3, 0.55, { davanti: mattoni(10, 9), lati: mattoni(10, 1.2), sopra: mattoni(1, 9) });
}

function router(): Superficie[] {
  const antenne = [-0.86, -0.29, 0.29, 0.86].flatMap((x) => {
    const i = x * 0.14;
    return [tubo([[x, 0.2, -0.62], [x, 0.36, -0.66]], 0.075), tubo([[x, 0.34, -0.66], [x + i, 1.1, -0.68], [x + 2 * i, 1.95, -0.7]], 0.052)];
  });
  const spie = (a: number, b: number) => (tra(b, a, 0.42, 0.28, 0.62, 0.72) && passo((a - 0.28) / 0.44, 7) < 0.3 ? 1.7 : 0.42);
  const griglia = (a: number, b: number) => (tra(a, b, 0.12, 0.2, 0.88, 0.8) && passo(a * 1.5 + b, 18) < 0.42 ? 0.05 : 0.75);
  return [...scatola(0, 0.04, 0, 2.1, 0.32, 1.25, { davanti: spie, sopra: griglia }), ...antenne];
}

function accessPoint(): Superficie[] {
  const y = 2.5;
  const sotto = (_: number, b: number) => (b > 0.94 ? 1 : b > 0.6 && b < 0.68 ? 1.8 : 0.55 - 0.2 * b);
  const onde = [1.0, 1.55, 2.1].map(
    (r): Superficie => ({
      f: (a, b) => {
        const g = 0.35 + b * 0.62, w = a * 2 * Math.PI;
        return [r * Math.sin(g) * Math.cos(w), y - r * Math.cos(g), r * Math.sin(g) * Math.sin(w)];
      },
      na: 28,
      nb: 3,
      trama: (_a, b) => (passo(b, 5) < 0.16 ? 0.9 : 0),
      accesa: true,
    }),
  );
  const orlo: Superficie = { f: (a, b) => [1.05 * Math.cos(a * 2 * Math.PI), y + b * 0.24, 1.05 * Math.sin(a * 2 * Math.PI)], na: 40, nb: 1, trama: () => 0.8 };
  return [disco([0, y, 0], 1.05, -1, sotto, true), disco([0, y + 0.24, 0], 1.05, 1), orlo, ...onde];
}

function dispositivi(): Superficie[] {
  const foglio = (a: number, b: number) => (tra(a, b, 0.14, 0.1, 0.86, 0.9) && passo(b, 9) < 0.35 && a < 0.5 + 0.36 * caso(Math.floor(b * 9)) ? 0.12 : 1.1);
  const stampante = [
    ...scatola(-1.05, 0, 0, 1.7, 0.85, 1.2, {
      davanti: (a, b) => (tra(a, b, 0.12, 0.36, 0.88, 0.62) ? 0.02 : b > 0.72 && b < 0.75 ? 0.1 : tra(a, b, 0.72, 0.8, 0.93, 0.93) ? 1.3 : 0.55),
      sopra: (a, b) => (tra(a, b, 0.06, 0.08, 0.94, 0.92) && !tra(a, b, 0.075, 0.1, 0.925, 0.9) ? 0.08 : 0.8),
    }),
    piano([-1.62, 0.34, 0.55], [1.14, 0, 0], [0, -0.1, 0.72], foglio, true),
  ];
  const vani = (a: number, b: number) => {
    const i = passo((a - 0.06) / 0.88, 4);
    if (a < 0.06 || a > 0.94 || b < 0.14 || b > 0.94) return 0.5;
    if (i < 0.05 || i > 0.95) return 0.02;
    return b < 0.24 && i > 0.35 && i < 0.65 ? 1.6 : passo(b, 24) < 0.5 ? 0.75 : 0.25;
  };
  const icone = (a: number, b: number) => {
    if (!tra(a, b, 0.06, 0.05, 0.94, 0.95)) return 0.25;
    const x = passo((a - 0.06) / 0.88, 4), y = passo((b - 0.05) / 0.9, 7);
    return tra(x, y, 0.2, 0.2, 0.8, 0.8) ? 1.2 : 0.06;
  };
  return [...stampante, ...scatola(1.05, 0, -0.15, 1.1, 1.15, 1, { davanti: vani }), piano([0.12, 0, 0.98], [0.46, 0, 0.12], [0.03, 0.88, -0.34], icone, true), piano([0.58, 0, 1.06], [-0.46, 0, -0.12], [0.03, 0.88, -0.34])];
}

function traliccio(): Superficie[] {
  const alto = 6.4, L = 9;
  const lato = (y: number) => 0.95 * (1 - y / (alto * 1.12)) + 0.05;
  const s: Superficie[] = [];
  for (let i = 0; i < L; i++) {
    const y = (alto * i) / L, su = (alto * (i + 1)) / L, a = lato(y), b = lato(su);
    const giro: [number, number][] = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
    giro.forEach(([x, z], k) => {
      const [x2, z2] = giro[(k + 1) % 4];
      s.push(tubo([[x * a, y, z * a], [x * b, su, z * b]], 0.05));
      s.push(tubo([[x * b, su, z * b], [x2 * b, su, z2 * b]], 0.025));
      s.push(tubo([[x * a, y, z * a], [x2 * b, su, z2 * b]], 0.022), tubo([[x2 * a, y, z2 * a], [x * b, su, z * b]], 0.022));
    });
  }
  for (const g of [0.4, 2.5, 4.6]) s.push(...scatola(0.42 * Math.sin(g), alto - 0.55, 0.42 * Math.cos(g), 0.2, 1.25, 0.12, { davanti: () => 1.1, lati: () => 0.9 }));
  s.push({ f: (a, b) => [0.36 * b * Math.cos(a * 6.283) - 0.1, 4.5 + 0.36 * b * Math.sin(a * 6.283), 0.62 + 0.1 * (1 - b * b)], na: 20, nb: 3, trama: () => 1 });
  s.push(tubo([[0, alto, 0], [0, alto + 0.9, 0]], 0.03));
  return s;
}

function armadi(): Superficie[] {
  return [-1.25, 0, 1.25].flatMap((x, n) =>
    scatola(x, 0, 0, 1.15, 2.7, 1.2, {
      davanti: (a, b) => {
        if (!tra(a, b, 0.07, 0.03, 0.93, 0.97)) return 0.75;
        const u = (b - 0.03) / 0.94, i = Math.floor(u * 16), j = passo(u, 16), k = (a - 0.07) / 0.86;
        if (j < 0.1) return 0.02;
        if (k > 0.86 && k < 0.95 && j > 0.4 && j < 0.68) return caso(i * 5 + n * 71) > 0.25 ? 1.9 : 0.1; // spie
        if (k < 0.8 && j > 0.24 && j < 0.86) return passo(k + (Math.floor(j * 5) % 2) * 0.016, 32) < 0.5 ? 0.04 : 0.55 + 0.3 * caso(i + n * 9); // griglie
        return 0.62;
      },
      lati: (a, b) => (passo(b, 3) < 0.02 || a < 0.03 || a > 0.97 ? 0.9 : 0.35),
    }),
  );
}

/** Terre emerse a quadretti di 2°, da nord-ovest a sud-est (dati Natural Earth, di pubblico dominio), un bit ciascuno. */
const TERRE =
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAf4AP/AAAAAAAAAAAAAAAAAAAAAAAAX/z///+AAAAAAAABAAAAAAAAAAAAAYd8P///wAA+AAAAAA8AAAAAAAAAAAwAnw////4AAIAAAAAAGAAAAAAAAAAADivwAf//wAAAAADAAf/wAHYAAAAAADoi3sAP//gAAAAAMAD///sAAAAgBgACfwz/AD/+gAAAwAEHf8AABADf+AP4EAY2icP8AB///4A//EgAAAAAAAgHwAAAAAAeD4Af///gAFAAgAAAAAAAAzgAAAAAC4H8D/h//BhQAAAAAAAAAAAAP/////4A0B4AAAD5/////////////Af3////gHgA4AAAH5///////////LwAHgH///gHkAAAAAH4/////////+CIAABAB///4D+AAAAGCx/////////4A8AAIAAf///n/gAAAOCD/////////wA4AAAAAf///n/wAAAbP///////////AgAAAAAP/////wAAADf//////////9AAAAAAAF////0YAAAB///////////9AAAAAAAD////8EAAAB///////////5AAAAAAAD////2AAAAB/f5fP//////wAAAAAAAD////gAAAAfxnwPP//////jAAAAAAAD////AAAAAPCb3/n/////+CAAAAAAAD///8AAAAAfALf/n////+ECAAAAAAAB///8AAAAAGHQP/n/////mMAAAAAAAA///8AAAAAH+Ai///////E8AAAAAAAAf//wAAAAAP/AA///////BgAAAAAAAAP//gAAAAAf/73///////gAAAAAAAAAD/AQAAAAAf////f/////gAAAAAAAAAF+AQAAAAB///+/n/////AAAAAAAAAAC+AAAAAAB///+f0H////AAAAAAAAAAAeAwAAAAD////f/B///8gAAAAAAAAAAeGEAAAAH////v+B/z/AAAAAAAAAAAAPMAgAAAD////n+A/B+gAAAAAAAAAAAD8AAAAAD////n4AeB/AgAAAAAAAAAAAPAAAAAH////3gAcAfAgAAAAAAAAAAADAAAAAD////6AAcAfggAAAAAAAAAAABDwAAAD////8wAMATAIAAAAAAAAAAAAr/AAAB/////gAKASAAAAAAAAAAAAAAH/gAAA/////gACAAAIAAAAAAAAAAAAH/8AAAaH///AAAAsGAAAAAAAAAAAAAH/+AAAAB//+AAAAUOAAAAAAAAAAAAAP/+AAAAB//8AAAAYegAAAAAAAAAAAAP//gAAAD//4AAAAMeBgAAAAAAAAAAAP//8AAAB//wAAAAGdiuAAAAAAAAAAAf///AAAA//wAAAACAQHgAAAAAAAAAAP///gAAA//wAAAABwAHwgAAAAAAAAAH///AAAA//wAAAAACIDQIAAAAAAAAAH//+AAAAf/wAAAAAAAAAAAAAAAAAAAD//+AAAA//wgAAAAABxAAAAAAAAAAAD//+AAAA//wgAAAAAPxgBAAAAAAAAAA//8AAAA//jgAAAAAf5gAAAAAAAAAAAf/8AAAA//DgAAAAAf/gAAAAAAAAAAAf/8AAAAf/DAAAAAD//4CAAAAAAAAAAf/wAAAAf/DAAAAAH//4AAAAAAAAAAAf/AAAAAf+CAAAAAH//8AAAAAAAAAAAf/AAAAAP8AAAAAAH//+AAAAAAAAAAA/+AAAAAP8AAAAAAH//+AAAAAAAAAAA/+AAAAAH4AAAAAAD//+AAAAAAAAAAA/8AAAAAHwAAAAAADwf8AAAAAAAAAAA/gAAAAAAAAAAAAACAH4AIAAAAAAAAB/wAAAAAAAAAAAAAAAD4AEAAAAAAAAB+AAAAAAAAAAAAAAAAAAAGAAAAAAAAB6AAAAAAAAAAAAAAAAAwAMAAAAAAAAA8AAAAAAAAAAAAAAAAAQAYAAAAAAAAB4AAAAAAAAAAAAAAAAAAAwAAAAAAAAB4AAAAAAAAAAAAAAAAAAAAAAAAAAAADwAAAAAAAAAACAAAAAAAAAAAAAAAAADgAAAAAAAAAAAAAAAAAAAAAAAAAAAABwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMAAAAAAAAAeAAIP+f/gAAAAAAAAAAAMAAAAAAABP/+H//////AAAAAAAAAAA+AAAAAf////8////////AAAAAAAOEAPAAAB///////////////gAAAP//T//8AAAH//////////////+AAAH/////4AAAH///////////////8AAE//////4ABw////////////////8AAAD//////gCA////////////////wAAAf/////////////////////////+AAH/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

function globo(): Superficie[] {
  const R = 3.5, su = 4;
  const bit = atob(TERRE);
  const terra = (lon: number, lat: number) => {
    const i = Math.min(89, Math.max(0, Math.floor((90 - lat) / 2))) * 180 + (((Math.floor((lon + 180) / 2) % 180) + 180) % 180);
    return (bit.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1;
  };
  return [
    {
      // Il meridiano dell'Italia guarda la rete.
      f: (a, b) => {
        const lon = (a - 0.5) * 2 * Math.PI, lat = (b - 0.5) * Math.PI;
        return [R * Math.cos(lat) * Math.sin(lon), su + R * Math.sin(lat), R * Math.cos(lat) * Math.cos(lon)];
      },
      na: 48,
      nb: 24,
      trama: (a, b) => {
        const lon = (a - 0.5) * 360 + 12, lat = (b - 0.5) * 180;
        const s = caso(a * 9173 + b * 3371) - 0.5;
        if (terra(lon + s * 2.4, lat + s * 1.7)) return 1.05;
        return Math.abs(((((lon - 12) % 30) + 45) % 30) - 15) < 0.35 || Math.abs((((lat + 90) % 30) + 15) % 30 - 15) < 0.3 ? 0.3 : 0.045;
      },
    },
  ];
}

export type IdElemento = 'pc' | 'switch' | 'firewall' | 'router' | 'wifi' | 'dispositivi' | 'operatore' | 'dns' | 'internet';

export interface Elemento {
  id: IdElemento;
  nome: string;
  /** Sonde dell'agente che lo riguardano (windows/internal/collect, stepDefs). */
  sonde: string[];
  /** Vertice della stella del marchio, con la punta a 1: x a destra, z verso il basso del disegno. */
  posto: [x: number, z: number];
  /** Colore di una stella vera della stessa temperatura (rosso, verde, blu da 0 a 1). */
  colore: [r: number, g: number, b: number];
  alto: number;
  /** Puntini per metro quadrato. */
  fitto: number;
  superfici: () => Superficie[];
}

/** Vertici interni della stella nel disegno del marchio (brand/STARNET_22_Simbolo_Colore.svg), con la punta a 1. */
const I = 0.39, J = 0.345;

/** Nell'ordine del montaggio: prima questo PC, per ultima Internet. */
export const ELEMENTI: Elemento[] = [
  { id: 'pc', nome: 'Questo PC', sonde: ['pc', 'load', 'procs'], posto: [0, 0], colore: [0.86, 0.9, 1], alto: 1.45, fitto: 9000, superfici: portatile },
  { id: 'switch', nome: 'Scheda e cavo di rete', sonde: ['adapters'], posto: [I, J], colore: [0.97, 0.97, 1], alto: 0.42, fitto: 13000, superfici: switchDiRete },
  { id: 'firewall', nome: 'Firewall', sonde: ['firewall'], posto: [-I, J], colore: [1, 0.84, 0.66], alto: 2.3, fitto: 2300, superfici: muro },
  { id: 'router', nome: 'Router', sonde: ['gateway', 'router', 'upnp'], posto: [I, -J], colore: [1, 0.96, 0.9], alto: 2, fitto: 6500, superfici: router },
  { id: 'wifi', nome: 'Wi-Fi', sonde: ['wifi'], posto: [-I, -J], colore: [0.72, 0.8, 1], alto: 2.75, fitto: 2600, superfici: accessPoint },
  { id: 'dispositivi', nome: 'Dispositivi in rete', sonde: ['lan'], posto: [0, 1], colore: [1, 0.93, 0.84], alto: 1.2, fitto: 4600, superfici: dispositivi },
  { id: 'operatore', nome: "Rete dell'operatore", sonde: ['trace'], posto: [1, 0], colore: [1, 0.76, 0.54], alto: 7.3, fitto: 2600, superfici: traliccio },
  { id: 'dns', nome: 'Server DNS', sonde: ['dns'], posto: [-1, 0], colore: [0.8, 0.86, 1], alto: 2.7, fitto: 2300, superfici: armadi },
  { id: 'internet', nome: 'Internet', sonde: ['internet', 'web'], posto: [0, -1], colore: [0.94, 0.96, 1], alto: 7.5, fitto: 900, superfici: globo },
];

export interface Solido {
  /** Triangoli (x, y, z): servono solo a nascondere quello che sta dietro. */
  maglia: number[];
  /** Puntini: x, y, z, luce. */
  punti: number[];
}

/** Da dove viene la luce: da sinistra, in alto, un po' verso chi guarda. */
const LUCE: P3 = [-0.52, 0.66, 0.54];

/** Sorgente di numeri a caso veloce e sempre uguale (mulberry32). */
export function dadi(seme: number): () => number {
  let a = seme | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function solido(e: Elemento): Solido {
  const maglia: number[] = [], punti: number[] = [];
  const dado = dadi(e.alto * 1000);
  for (const s of e.superfici()) {
    for (let i = 0; i < s.na; i++)
      for (let j = 0; j < s.nb; j++) {
        const A = s.f(i / s.na, j / s.nb), B = s.f((i + 1) / s.na, j / s.nb), C = s.f((i + 1) / s.na, (j + 1) / s.nb), D = s.f(i / s.na, (j + 1) / s.nb);
        maglia.push(...A, ...B, ...C, ...A, ...C, ...D);
        const u: P3 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], v: P3 = [D[0] - B[0], D[1] - B[1], D[2] - B[2]];
        const N: P3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const l = Math.hypot(...N) || 1e-9;
        const giorno = s.accesa ? 1 : 0.13 + 0.95 * Math.max(0, (N[0] * LUCE[0] + N[1] * LUCE[1] + N[2] * LUCE[2]) / l);
        const quanti = (l / 2) * e.fitto + dado();
        for (let k = 1; k <= quanti; k++) {
          const a = (i + dado()) / s.na, b = (j + dado()) / s.nb;
          const luce = giorno * (s.trama ? s.trama(a, b) : 0.7);
          // Incisione: la luce sta soprattutto in quanto sono fitti i puntini.
          if (dado() > luce ** 0.8 * 1.05) continue;
          const p = s.f(a, b);
          punti.push(p[0], p[1], p[2], Math.min(1.6, 0.45 + 0.6 * luce));
        }
      }
  }
  return { maglia, punti };
}
