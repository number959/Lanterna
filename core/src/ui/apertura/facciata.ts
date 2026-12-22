import { CYAN_FRAME, CYAN_STAR, FRAME, STAR_LEFT, STAR_RIGHT } from '../brand-paths';
import { bande, facciata, latoMarchio, uscita, type Copione } from './regia';

// Quello che sta davanti alla ripresa: le bande del formato cinema e la facciata col marchio STARNET, tagliata in due
// lungo il canale a S della stella. Il taglio passa in mezzo al canale: le forme del marchio restano intere.

/** La linea del taglio, dall'alto in basso, nelle coordinate del marchio (canale tra STAR_LEFT e STAR_RIGHT). */
export const TAGLIO: [number, number][] = [
  [627, 162], [627, 302], [626, 360], [625, 408], [617, 432], [596, 452], [577, 471], [574, 487], [588, 500], [622, 518], [656, 537], [673, 552], [670, 568], [652, 588], [634, 602], [628, 622], [627, 666], [627, 724], [627, 869],
];

/** Colori della facciata: quelli del marchio per il tema in uso (guida STARNET: a colori sul chiaro, bianco sullo scuro). */
export interface Tinte {
  fondo: string;
  marchio: string;
  ciano: string;
}

interface Tracciati {
  cornice: Path2D;
  sinistra: Path2D;
  destra: Path2D;
  cianoCornice: Path2D;
  cianoStella: Path2D;
  lati: [Path2D, Path2D];
}
let tracciati: Tracciati | undefined;
const poligono = (s: string) => new Path2D(`M${s.split(' ').join('L')}Z`);

/** Il mezzo foglio a sinistra (o a destra) del taglio: la linea passa morbida per i punti (Catmull-Rom). */
function lato(verso: -1 | 1): Path2D {
  const p = new Path2D();
  const F = 30000;
  const P = TAGLIO;
  p.moveTo(verso * F, -F);
  p.lineTo(P[0][0], -F);
  p.lineTo(P[0][0], P[0][1]);
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)];
    p.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]);
  }
  p.lineTo(P[P.length - 1][0], F);
  p.lineTo(verso * F, F);
  p.closePath();
  return p;
}

const marchio = (): Tracciati =>
  (tracciati ??= {
    cornice: new Path2D(FRAME),
    sinistra: new Path2D(STAR_LEFT),
    destra: new Path2D(STAR_RIGHT),
    cianoCornice: poligono(CYAN_FRAME),
    cianoStella: poligono(CYAN_STAR),
    lati: [lato(-1), lato(1)],
  });

function disegnaMarchio(ctx: CanvasRenderingContext2D, c: Tinte) {
  const m = marchio();
  ctx.fillStyle = c.marchio;
  ctx.fill(m.cornice, 'evenodd');
  ctx.fill(m.sinistra, 'evenodd');
  ctx.fill(m.destra, 'evenodd');
  if (c.ciano === c.marchio) return;
  for (const [ritaglio, ciano] of [[m.cornice, m.cianoCornice], [m.destra, m.cianoStella]]) {
    ctx.save();
    ctx.clip(ritaglio, 'evenodd');
    ctx.fillStyle = c.ciano;
    ctx.fill(ciano);
    ctx.restore();
  }
}

/** Il posto del simbolo nella finestra, a fine apertura: centro e lato in pixel. */
export interface Posto {
  x: number;
  y: number;
  lato: number;
}

const COSTA = 14;

/** Disegna bande e facciata su una tela trasparente larga W e alta H (in pixel CSS). */
export function disegnaDavanti(ctx: CanvasRenderingContext2D, c: Copione, t: number, W: number, H: number, tinte: Tinte, posto?: Posto): void {
  ctx.clearRect(0, 0, W, H);
  const aperta = facciata(c, t);
  const m = marchio();
  const l = latoMarchio(W, H);
  if (aperta > 0) {
    const b = bande(W, H);
    if (b > 0) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, b);
      ctx.fillRect(0, H - b, W, b);
    }
  }
  if (aperta >= 1) return;
  if (aperta <= 0) {
    // Facciata intera: all'inizio sta ferma, alla fine svanisce mentre il marchio va al suo posto.
    const k = posto ? uscita(c, t) : 0;
    ctx.globalAlpha = 1 - Math.min(1, k * 1.6);
    ctx.fillStyle = tinte.fondo;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    const s = (posto ? l + (posto.lato - l) * k : l) / 824;
    ctx.save();
    ctx.translate(posto ? W / 2 + (posto.x - W / 2) * k : W / 2, posto ? H / 2 + (posto.y - H / 2) * k : H / 2);
    ctx.scale(s, s);
    ctx.translate(-627, -517);
    disegnaMarchio(ctx, tinte);
    ctx.restore();
    return;
  }
  // Le due metà scorrono ai lati e vengono incontro: la ripresa ci passa in mezzo.
  const avvicina = 1 + aperta * 0.55;
  const via = aperta * (W * 0.62 + l);
  m.lati.forEach((bordo, i) => {
    const verso = i ? 1 : -1;
    // Lo spessore del foglio, dal fondo in avanti.
    for (let k = COSTA; k >= 0; k--) {
      const p = 1 - (k / COSTA) * 0.05 * Math.min(1, aperta * 12);
      const s = (l / 824) * avvicina * p;
      ctx.save();
      ctx.translate(W / 2 + verso * via * p, H / 2);
      ctx.scale(s, s);
      ctx.translate(-627, -517);
      if (k) {
        const scuro = k / COSTA;
        ctx.fillStyle = `rgb(${Math.round(0)} ${Math.round(185 - 105 * scuro)} ${Math.round(254 - 120 * scuro)})`;
        ctx.fill(bordo);
      } else {
        ctx.fillStyle = tinte.fondo;
        ctx.fill(bordo);
        ctx.clip(bordo);
        disegnaMarchio(ctx, tinte);
      }
      ctx.restore();
    }
  });
}
