import { STAR_LEFT, STAR_RIGHT } from '../brand-paths';
import { CENTRO, PUNTA, RAGGIO, type Fotogramma, type P3 } from './regia';
import { dadi, ELEMENTI, solido } from './modelli';

// La parte filmata dell'apertura, in WebGL: circa 280.000 puntini di luce. I triangoli degli oggetti si disegnano solo in
// profondità, senza colore: nascondono quello che sta dietro e rendono pieni gli oggetti fatti di punti.

const PUNTINI = `
attribute vec3 p;
attribute vec4 d; // luce, indice, caso, quanto è avanti lungo il filo
attribute vec2 s; // posto nella stella
uniform mat4 vp;
uniform vec4 el[18]; // livello scansionato, luce, spessore della lama, luce della lama
uniform vec4 tinte[9]; // colore e quanti puntini per metro quadrato
uniform vec4 lente; // distanza a fuoco, apertura, grana, secondi
uniform vec4 volo;  // secondi dal decollo (< 0 = fermi), scala della stella in x e y, luce
uniform float scala; // pixel per metro alla distanza di un metro
uniform float quota; // parte dei puntini da disegnare: meno di 1 sui PC lenti
varying vec3 colore;
float morbido(float x) { x = clamp(x, 0., 1.); return x * x * x * (x * (x * 6. - 15.) + 10.); }
void main() {
  int i = int(d.y + .5);
  vec4 e = el[i];
  bool filo = i > 8;
  float sotto = e.x - (filo ? d.w : p.y);
  gl_Position = vec4(2., 2., 2., 1.);
  gl_PointSize = 1.;
  colore = vec3(0.);
  if (sotto < 0. || e.y <= 0. || (!filo && d.z > quota)) return;
  vec4 q = vp * vec4(p, 1.);
  if (q.w < .15) return;
  float base = lente.z * clamp(30. / q.w, .9, 2.6);
  float mosso = lente.y * abs(q.w - lente.x) / q.w * lente.z;
  float largo = base + mosso;
  float lama = filo ? 0. : exp(-sotto * sotto / (e.z * e.z)) * e.w;
  float luce = d.x * e.y * (1. + 2.2 * lama) * mix(1., base * base / (largo * largo), .82);
  vec4 tinta = filo ? vec4(.8, .87, 1., 0.) : tinte[i];
  // Da lontano i puntini si sovrappongono: la superficie resta chiara uguale, non diventa bianca.
  float strati = tinta.w * base * base * q.w * q.w / (scala * scala);
  luce *= min(1.25, .8 / strati);
  if (filo) {
    float corre = fract(d.w - lente.w * .55 + float(i) * .37);
    luce *= .55 + 2.4 * exp(-(1. - corre) * 26.);
  }
  largo *= 1. + lama * .5;
  if (volo.x > 0.) {
    if (filo) return;
    float k = morbido((volo.x - d.z * .32) / .58);
    vec2 a = q.xy / q.w / volo.yz, m = mix(a, s, k); // in unità della stella: la spirale resta tonda
    float g = sin(k * 3.14159) * .5;
    m = vec2(m.x * cos(g) - m.y * sin(g), m.x * sin(g) + m.y * cos(g));
    q = vec4(m * volo.yz, 0., 1.);
    largo = mix(largo, lente.z * 1.7, k);
    luce = mix(luce, .8, k) * volo.w;
  }
  gl_Position = q;
  gl_PointSize = largo;
  colore = mix(tinta.rgb, vec3(.86, .95, 1.), min(1., lama)) * luce;
}`;

const TERRENO = `
attribute vec3 p;
attribute vec4 d;
uniform mat4 vp;
uniform vec4 lente;
uniform vec4 faro;
uniform vec2 terra; // raggio dell'onda, luce
varying vec3 colore;
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  gl_PointSize = 1.;
  colore = vec3(0.);
  vec2 a = abs(p.xz);
  float e = max(a.x / .866, a.x * .5774 + a.y); // l'onda ha la forma della cornice del marchio
  vec4 q = vp * vec4(p, 1.);
  if (e > terra.x || q.w < .15) return;
  float base = lente.z * clamp(24. / q.w, .8, 2.);
  float largo = base + lente.y * abs(q.w - lente.x) / q.w * lente.z;
  float onda = exp(-(terra.x - e) * (terra.x - e) * 1.4);
  vec2 r = p.xz - faro.xy;
  float vicino = exp(-dot(r, r) / (faro.w * faro.w)) * faro.z;
  float luce = d.x * terra.y * (.1 + .9 * onda + 1.1 * vicino) * mix(1., base * base / (largo * largo), .82);
  gl_Position = q;
  gl_PointSize = largo;
  colore = vec3(.8, .88, 1.) * luce * (1. - smoothstep(20., 48., q.w) * .8);
}`;

const TONDO = `
precision mediump float;
varying vec3 colore;
void main() {
  vec2 r = gl_PointCoord - .5;
  gl_FragColor = vec4(colore * smoothstep(.25, .13, dot(r, r)), 1.);
}`;

const MAGLIA = `
attribute vec3 p;
attribute float i;
uniform mat4 vp;
uniform vec4 el[18];
varying float sotto;
void main() {
  sotto = el[int(i + .5)].x - p.y;
  gl_Position = vp * vec4(p, 1.);
}`;
const NIENTE = `
precision mediump float;
varying float sotto;
void main() {
  if (sotto < 0.) discard;
  gl_FragColor = vec4(0.);
}`;

const L = 1.2; // finezza della griglia dei posti nella stella, in unità del marchio

/** I posti dentro la stella, divisi per vertice: ogni elemento riempie la zona dove si trova. */
function posti(): number[][] {
  const ctx = document.createElement('canvas').getContext('2d')!;
  const meta = [new Path2D(STAR_LEFT), new Path2D(STAR_RIGHT)];
  const dentro: number[][] = ELEMENTI.map(() => []);
  for (let y = 300; y <= 726; y += L * 2)
    for (let x = 408; x <= 846; x += L * 2) {
      if (!meta.some((m) => ctx.isPointInPath(m, x, y, 'evenodd'))) continue;
      const u = (x - CENTRO[0]) / PUNTA, w = (y - CENTRO[1]) / PUNTA;
      let vicino = 0, meglio = Infinity;
      ELEMENTI.forEach((e, i) => {
        const q = (u - e.posto[0]) ** 2 + (w - e.posto[1]) ** 2;
        if (q < meglio) [meglio, vicino] = [q, i];
      });
      dentro[vicino].push(u, -w);
    }
  return dentro;
}

/** Vertici della stella in ordine, per il contorno che si vede dall'alto. */
const GIRO = [8, 3, 6, 1, 5, 2, 7, 4];

export interface Rete {
  /** quota: parte dei puntini, da 0 a 1. */
  disegna: (f: Fotogramma, larghezza: number, altezza: number, quota?: number) => void;
  libera: () => void;
}

/** null = niente WebGL o, con soloVeloce, WebGL calcolato dal processore: in tutti e due i casi niente ripresa. */
export function creaRete(cv: HTMLCanvasElement, soloVeloce = false): Rete | null {
  const gl = cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: soloVeloce });
  if (!gl) return null;
  const programma = (v: string, f: string) => {
    const p = gl.createProgram()!;
    for (const [tipo, testo] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) {
      const s = gl.createShader(tipo)!;
      gl.shaderSource(s, testo);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    const dove = (n: string) => gl.getUniformLocation(p, n);
    return { p, u: { vp: dove('vp'), el: dove('el'), tinte: dove('tinte'), lente: dove('lente'), volo: dove('volo'), faro: dove('faro'), terra: dove('terra'), scala: dove('scala'), quota: dove('quota') } };
  };
  const pPunti = programma(PUNTINI, TONDO), pTerra = programma(TERRENO, TONDO), pMaglia = programma(MAGLIA, NIENTE);

  // Tutti i punti in un solo elenco: x, y, z, luce, indice, caso, avanti, stella x, stella y.
  const punti: number[] = [], maglia: number[] = [], terra: number[] = [];
  const dentro = posti(), dado = dadi(7);
  ELEMENTI.forEach((e, i) => {
    const s = solido(e), ox = e.posto[0] * RAGGIO, oz = e.posto[1] * RAGGIO, meta = dentro[i];
    for (let k = 0; k < s.maglia.length; k += 3) maglia.push(s.maglia[k] + ox, s.maglia[k + 1], s.maglia[k + 2] + oz, i);
    for (let k = 0; k < s.punti.length; k += 4) {
      const j = Math.floor(dado() * (meta.length / 2)) * 2, m = (2 * L) / PUNTA;
      punti.push(s.punti[k] + ox, s.punti[k + 1], s.punti[k + 2] + oz, s.punti[k + 3], i, dado(), 0, meta[j] + (dado() - 0.5) * m, meta[j + 1] + (dado() - 0.5) * m);
    }
  });
  const filo = (a: [number, number], b: [number, number], n: number, i: number) => {
    for (let k = 0; k < n; k++) {
      const q = (k + dado()) / n, x = (dado() - 0.5) * 0.05, z = (dado() - 0.5) * 0.05;
      punti.push((a[0] + (b[0] - a[0]) * q) * RAGGIO + x, 0.02, (a[1] + (b[1] - a[1]) * q) * RAGGIO + z, 0.95, i, 0, q, 0, 0);
    }
  };
  for (let i = 1; i < 9; i++) filo([0, 0], ELEMENTI[i].posto, 360, 8 + i);
  GIRO.forEach((a, k) => filo(ELEMENTI[a].posto, ELEMENTI[GIRO[(k + 1) % 8]].posto, 420, 17));
  for (let k = 0; k < 40000; k++) {
    const a = dado() * 2 * Math.PI, r = 24 * dado() ** 0.62;
    terra.push(r * Math.cos(a), 0, r * Math.sin(a), 0.35 + 0.65 * dado(), 0, 0, 0, 0, 0);
  }

  const memoria = (v: number[]) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    return b;
  };
  const bPunti = memoria(punti), bTerra = memoria(terra), bMaglia = memoria(maglia);
  const campi = (p: WebGLProgram, b: WebGLBuffer | null, passo: number, elenco: [string, number, number][]) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    for (let i = 0; i < 3; i++) gl.disableVertexAttribArray(i);
    for (const [nome, quanti, da] of elenco) {
      const l = gl.getAttribLocation(p, nome);
      if (l < 0) continue;
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, quanti, gl.FLOAT, false, passo * 4, da * 4);
    }
  };
  const tinte = new Float32Array(ELEMENTI.flatMap((e) => [...e.colore, e.fitto]));

  return {
    disegna(f, larghezza, altezza, quota = 1) {
      if (gl.isContextLost()) return;
      if (cv.width !== larghezza || cv.height !== altezza) {
        cv.width = larghezza;
        cv.height = altezza;
      }
      gl.viewport(0, 0, larghezza, altezza);
      gl.clearColor(0.012, 0.016, 0.027, 1);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const vp = vista(f, larghezza / altezza);
      const vola = f.volo > 0;
      if (!vola) {
        gl.enable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.colorMask(false, false, false, false);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(2, 4);
        gl.useProgram(pMaglia.p);
        gl.uniformMatrix4fv(pMaglia.u.vp, false, vp);
        gl.uniform4fv(pMaglia.u.el, f.elementi);
        campi(pMaglia.p, bMaglia, 4, [['p', 3, 0], ['i', 1, 3]]);
        gl.drawArrays(gl.TRIANGLES, 0, maglia.length / 4);
        gl.disable(gl.POLYGON_OFFSET_FILL);
        gl.colorMask(true, true, true, true);
      } else gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      const grana = (altezza * f.quadro) / 620;
      if (f.terra[1] > 0) {
        gl.useProgram(pTerra.p);
        gl.uniformMatrix4fv(pTerra.u.vp, false, vp);
        gl.uniform4f(pTerra.u.lente, f.nitido, f.apertura, grana, f.t);
        gl.uniform4fv(pTerra.u.faro, f.faro);
        gl.uniform2fv(pTerra.u.terra, f.terra);
        campi(pTerra.p, bTerra, 9, [['p', 3, 0], ['d', 4, 3]]);
        gl.drawArrays(gl.POINTS, 0, terra.length / 9);
      }
      gl.useProgram(pPunti.p);
      gl.uniformMatrix4fv(pPunti.u.vp, false, vp);
      gl.uniform4fv(pPunti.u.el, f.elementi);
      gl.uniform4fv(pPunti.u.tinte, tinte);
      gl.uniform1f(pPunti.u.scala, f.fuoco * f.quadro * altezza);
      gl.uniform1f(pPunti.u.quota, quota);
      gl.uniform4f(pPunti.u.lente, f.nitido, f.apertura, grana, f.t);
      // La stella ha la punta a `f.stella` volte l'altezza del quadro.
      const sy = 2 * f.stella * f.quadro;
      gl.uniform4f(pPunti.u.volo, f.volo, (sy * altezza) / larghezza, sy, f.luceStella);
      campi(pPunti.p, bPunti, 9, [['p', 3, 0], ['d', 4, 3], ['s', 2, 7]]);
      gl.drawArrays(gl.POINTS, 0, punti.length / 9);
    },
    libera() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

/** Matrice della ripresa: punto di vista più prospettiva, per colonne come la vuole WebGL. */
export function vista(f: Pick<Fotogramma, 'occhio' | 'guarda' | 'su' | 'fuoco' | 'quadro'>, aspetto: number): Float32Array {
  const norma = (a: P3): P3 => {
    const l = Math.hypot(...a);
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const croce = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const punto = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const o = f.occhio;
  const z = norma([o[0] - f.guarda[0], o[1] - f.guarda[1], o[2] - f.guarda[2]]);
  const x = norma(croce(f.su, z)), y = croce(z, x);
  const fy = 2 * f.fuoco * f.quadro, fx = fy / aspetto, vicino = 0.1, lontano = 160;
  const A = (lontano + vicino) / (vicino - lontano), B = (2 * lontano * vicino) / (vicino - lontano);
  const ex = -punto(x, o), ey = -punto(y, o), ez = -punto(z, o);
  return new Float32Array([
    fx * x[0], fy * y[0], A * z[0], -z[0],
    fx * x[1], fy * y[1], A * z[1], -z[1],
    fx * x[2], fy * y[2], A * z[2], -z[2],
    fx * ex, fy * ey, A * ez + B, -ez,
  ]);
}
