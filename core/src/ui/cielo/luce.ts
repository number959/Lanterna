import { cl, dadi, hash, mix, TAU, type P3 } from './lib';

// Un solo WebGL per tutta la scena: puntini di luce che si sommano, alone, messa a fuoco. Il risultato va sulla tela della
// pagina, e lì sopra si scrivono i nomi. Senza WebGL la pagina resta: righe e tabelle non passano da qui.

const TEMP = `vec3 temp(float t){vec3 a=vec3(.30,.62,1.),b=vec3(.90,.95,1.),c=vec3(1.,.62,.24),d=vec3(1.,.15,.05);
return t<0.?mix(a,vec3(0.,.55,1.),min(-t,1.)):t<.4?mix(a,b,t/.4):t<.7?mix(b,c,(t-.4)/.3):mix(c,d,min((t-.7)/.3,1.));}`;
const PUNTI = `#version 300 es
precision highp float;
layout(location=0) in vec3 p;layout(location=1) in vec3 d;
uniform mat4 vp;uniform vec4 lente;uniform float forza;
out vec3 c;flat out float g;
${TEMP}
void main(){
vec4 q=vp*vec4(p,1.);
if(q.w<.08||d.y<=0.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;c=vec3(0.);g=0.;return;}
float b=lente.z*d.x*clamp(lente.w/q.w,.5,5.);
float m=max(b+lente.y*abs(q.w-lente.x)/q.w*lente.z,1.7);
gl_Position=q;gl_PointSize=min(m,110.);
c=temp(d.z)*d.y*forza*(b*b)/(m*m);
g=smoothstep(8.,18.,m);
}`;
const TONDO = `#version 300 es
precision highp float;
in vec3 c;flat in float g;out vec4 o;
void main(){vec2 u=gl_PointCoord*2.-1.;float r=dot(u,u);if(r>1.)discard;o=vec4(c*mix(exp(-r*3.2)*1.9,smoothstep(1.,.75,r)*.8,g),1.);}`;
const TELO = `#version 300 es
out vec2 u;void main(){u=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(u*2.-1.,0.,1.);}`;
const GIU = `#version 300 es
precision highp float;in vec2 u;out vec4 o;uniform sampler2D a;uniform vec2 h;
void main(){vec3 s=texture(a,u).rgb*4.+texture(a,u-h).rgb+texture(a,u+h).rgb+texture(a,u+vec2(h.x,-h.y)).rgb+texture(a,u-vec2(h.x,-h.y)).rgb;o=vec4(min(s/8.,vec3(24.)),1.);}`;
const SU = `#version 300 es
precision highp float;in vec2 u;out vec4 o;uniform sampler2D a;uniform vec2 h;
void main(){vec3 s=texture(a,u+vec2(-h.x*2.,0.)).rgb+texture(a,u+vec2(h.x*2.,0.)).rgb+texture(a,u+vec2(0.,h.y*2.)).rgb+texture(a,u-vec2(0.,h.y*2.)).rgb
+2.*(texture(a,u+h).rgb+texture(a,u-h).rgb+texture(a,u+vec2(h.x,-h.y)).rgb+texture(a,u-vec2(h.x,-h.y)).rgb);o=vec4(s/12.,1.);}`;
const FINE = `#version 300 es
precision highp float;in vec2 u;out vec4 o;uniform sampler2D a,b;uniform vec2 k;uniform vec3 fondo;
float caso(vec2 v){return fract(sin(dot(v,vec2(12.99,78.23)))*43758.5);}
void main(){
vec3 c=1.-exp(-(texture(a,u).rgb+texture(b,u).rgb*k.y)*k.x);
c*=smoothstep(0.,.05,u.y)*smoothstep(1.,.95,u.y);
c=1.-(1.-c)*(1.-fondo);
o=vec4(c+(caso(gl_FragCoord.xy)-.5)/255.,1.);}`;

/** Il fondo di Polaris. Nel tema chiaro la tela è rovesciata dal CSS (invert e hue-rotate): questo diventa #f3f7fc. */
const FONDO: Record<'scuro' | 'chiaro', P3> = { scuro: [2 / 255, 10 / 255, 24 / 255], chiaro: [5 / 255, 9 / 255, 14 / 255] };

interface Occhio {
  vp: Float32Array;
  espo: number;
  alone: number;
  grana: number;
  distanza: number;
  nitido: number;
  apertura: number;
  chiaro: boolean;
}
interface Gpu {
  cv: HTMLCanvasElement;
  /** WebGL calcolato dal processore: la scena resta ferma, se no costa troppo. */
  lenta: boolean;
  /** false se il contesto si è perso (driver aggiornato, sospensione): si salta il fotogramma e si aspetta che torni. */
  disegna: (w: number, h: number, nuvole: Nuvola[], o: Occhio) => boolean;
}

function creaGpu(): Gpu | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  const voglio: WebGLContextAttributes = { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' };
  const veloce = cv.getContext('webgl2', { ...voglio, failIfMajorPerformanceCaveat: true }), lenta = !veloce, gl = veloce ?? cv.getContext('webgl2', voglio);
  if (!gl) return null;
  const G = gl;
  type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };
  type Tela = { t: WebGLTexture | null; f: WebGLFramebuffer | null; a: number; b: number };
  let pP: Prog, pG: Prog, pS: Prog, pF: Prog, vuoto: WebGLVertexArrayObject | null, mezzo = false, vita = 0, W = 0, H = 0, tele: Tela[] = [];

  const prog = (v: string, f: string, nomi: string[]): Prog => {
    const p = G.createProgram()!;
    for (const [t, s] of [[G.VERTEX_SHADER, v], [G.FRAGMENT_SHADER, f]] as const) {
      const x = G.createShader(t)!;
      G.shaderSource(x, s);
      G.compileShader(x);
      if (!G.getShaderParameter(x, G.COMPILE_STATUS) && !G.isContextLost()) throw new Error(G.getShaderInfoLog(x) ?? 'shader');
      G.attachShader(p, x);
    }
    G.linkProgram(p);
    return { p, u: Object.fromEntries(nomi.map((n) => [n, G.getUniformLocation(p, n)])) };
  };
  const prepara = () => {
    vita++;
    W = H = 0;
    tele = [];
    mezzo = !!(G.getExtension('EXT_color_buffer_float') ?? G.getExtension('EXT_color_buffer_half_float'));
    pP = prog(PUNTI, TONDO, ['vp', 'lente', 'forza']);
    pG = prog(TELO, GIU, ['a', 'h']);
    pS = prog(TELO, SU, ['a', 'h']);
    pF = prog(TELO, FINE, ['a', 'b', 'k', 'fondo']);
    vuoto = G.createVertexArray();
  };
  try {
    prepara();
  } catch (e) {
    console.error(e); // un driver difettoso non deve lasciare fuori dall'app
    return null;
  }
  // Il driver che riparte o il desktop remoto si portano via la scheda grafica; senza `preventDefault` il browser non la ridà.
  cv.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    avvisa(false);
  });
  cv.addEventListener('webglcontextrestored', () => {
    prepara();
    avvisa(true);
  });

  const misura = (w: number, h: number) => {
    if (w === W && h === H) return;
    W = cv.width = w;
    H = cv.height = h;
    for (const q of tele.splice(0)) {
      G.deleteTexture(q.t);
      G.deleteFramebuffer(q.f);
    }
    for (let i = 0; i < 6; i++) {
      const t = G.createTexture(), f = G.createFramebuffer(), a = Math.max(2, w >> i), b = Math.max(2, h >> i);
      G.bindTexture(G.TEXTURE_2D, t);
      if (mezzo) G.texImage2D(G.TEXTURE_2D, 0, G.RGBA16F, a, b, 0, G.RGBA, G.HALF_FLOAT, null);
      else G.texImage2D(G.TEXTURE_2D, 0, G.RGBA8, a, b, 0, G.RGBA, G.UNSIGNED_BYTE, null);
      for (const [k, v] of [[G.TEXTURE_MIN_FILTER, G.LINEAR], [G.TEXTURE_MAG_FILTER, G.LINEAR], [G.TEXTURE_WRAP_S, G.CLAMP_TO_EDGE], [G.TEXTURE_WRAP_T, G.CLAMP_TO_EDGE]]) G.texParameteri(G.TEXTURE_2D, k, v);
      G.bindFramebuffer(G.FRAMEBUFFER, f);
      G.framebufferTexture2D(G.FRAMEBUFFER, G.COLOR_ATTACHMENT0, G.TEXTURE_2D, t, 0);
      tele.push({ t, f, a, b });
    }
  };
  const carica = (n: Nuvola) => {
    if (n.gpu?.vita !== vita) {
      n.gpu = { vita, vao: G.createVertexArray(), buf: G.createBuffer() };
      n.cambiata = true;
      G.bindVertexArray(n.gpu.vao);
      G.bindBuffer(G.ARRAY_BUFFER, n.gpu.buf);
      for (const i of [0, 1]) {
        G.enableVertexAttribArray(i);
        G.vertexAttribPointer(i, 3, G.FLOAT, false, 24, 12 * i);
      }
    }
    G.bindVertexArray(n.gpu.vao);
    if (!n.cambiata) return;
    G.bindBuffer(G.ARRAY_BUFFER, n.gpu.buf);
    G.bufferData(G.ARRAY_BUFFER, n.a.subarray(0, n.n * 6), n.viva ? G.STREAM_DRAW : G.STATIC_DRAW);
    n.cambiata = false;
  };
  const telo = (p: Prog, da: Tela, a: Tela) => {
    G.useProgram(p.p);
    G.bindFramebuffer(G.FRAMEBUFFER, a.f);
    G.viewport(0, 0, a.a, a.b);
    G.activeTexture(G.TEXTURE0);
    G.bindTexture(G.TEXTURE_2D, da.t);
    G.uniform1i(p.u.a, 0);
    G.uniform2f(p.u.h, 0.5 / da.a, 0.5 / da.b);
    G.drawArrays(G.TRIANGLES, 0, 3);
  };
  return {
    cv,
    lenta,
    disegna(w, h, nuvole, o) {
      if (G.isContextLost()) return false;
      misura(w, h);
      G.bindFramebuffer(G.FRAMEBUFFER, tele[0].f);
      G.viewport(0, 0, w, h);
      G.clearColor(0, 0, 0, 1);
      G.clear(G.COLOR_BUFFER_BIT);
      G.enable(G.BLEND);
      G.blendFunc(G.ONE, G.ONE);
      G.useProgram(pP.p);
      G.uniform4f(pP.u.lente, o.nitido, o.apertura, o.grana, o.distanza);
      for (const n of nuvole) {
        if (!n.n) continue;
        carica(n);
        // Le stelle lontane si disegnano in più pose: mentre il cielo gira lasciano la scia, come in una foto lunga.
        for (const [m, luce] of n.pose ?? [[o.vp, 1]]) {
          G.uniformMatrix4fv(pP.u.vp, false, m);
          G.uniform1f(pP.u.forza, luce);
          G.drawArrays(G.POINTS, 0, n.n);
        }
      }
      G.disable(G.BLEND);
      G.bindVertexArray(vuoto);
      for (let i = 0; i < 5; i++) telo(pG, tele[i], tele[i + 1]);
      G.enable(G.BLEND);
      for (let i = 5; i > 1; i--) telo(pS, tele[i], tele[i - 1]);
      G.disable(G.BLEND);
      G.bindFramebuffer(G.FRAMEBUFFER, null);
      G.viewport(0, 0, w, h);
      G.useProgram(pF.p);
      G.activeTexture(G.TEXTURE1);
      G.bindTexture(G.TEXTURE_2D, tele[1].t);
      G.activeTexture(G.TEXTURE0);
      G.bindTexture(G.TEXTURE_2D, tele[0].t);
      G.uniform1i(pF.u.a, 0);
      G.uniform1i(pF.u.b, 1);
      G.uniform2f(pF.u.k, o.espo, o.alone);
      G.uniform3fv(pF.u.fondo, FONDO[o.chiaro ? 'chiaro' : 'scuro']);
      G.drawArrays(G.TRIANGLES, 0, 3);
      return true;
    },
  };
}
let laGpu: Gpu | null | undefined;
const gpu = () => (laGpu === undefined ? (laGpu = creaGpu()) : laGpu);
export const haLuce = () => !!gpu();
const inAscolto = new Set<(accesa: boolean) => void>(), avvisa = (accesa: boolean) => inAscolto.forEach((f) => f(accesa));
/** Chiama `f` quando la scheda grafica si perde (false) e quando torna (true). Restituisce come smettere. */
export const ascoltaLuce = (f: (accesa: boolean) => void) => {
  inAscolto.add(f);
  return () => void inAscolto.delete(f);
};
export const luceLenta = () => !!gpu()?.lenta;

/** Colore di una temperatura per le scritte: 0 azzurro, 0.4 bianco, 0.7 ambra, 1 rosso, schiariti per leggersi sul nero (e sul bianco, rovesciati). */
const SCALA: [number, P3][] = [[-1, [92, 200, 255]], [0, [150, 200, 255]], [0.4, [240, 246, 255]], [0.7, [255, 196, 122]], [1, [255, 150, 125]]];
export function tinta(t: number, a = 1): string {
  let i = 0;
  while (i < SCALA.length - 2 && t > SCALA[i + 1][0]) i++;
  const k = cl((t - SCALA[i][0]) / (SCALA[i + 1][0] - SCALA[i][0]));
  return `rgba(${SCALA[i][1].map((v, j) => Math.round(mix(v, SCALA[i + 1][1][j], k))).join()},${a})`;
}

/** Un mucchio di puntini: posizione, grandezza, luce, temperatura. */
export class Nuvola {
  a = new Float32Array(6 * 2048);
  n = 0;
  cambiata = true;
  gpu?: { vita: number; vao: WebGLVertexArrayObject | null; buf: WebGLBuffer | null };
  /** Se ci sono, la nuvola si disegna una volta per posa: matrice e luce. */
  pose?: [Float32Array, number][];
  constructor(readonly viva = false) {}

  /** Un puntino: luce l, temperatura t, grandezza s. */
  p(x: number, y: number, z: number, l = 1, t = 0.3, s = 1) {
    let i = this.n * 6;
    if (i >= this.a.length) {
      const b = new Float32Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    const a = this.a;
    a[i++] = x;
    a[i++] = y;
    a[i++] = z;
    a[i++] = s;
    a[i++] = l;
    a[i] = t;
    this.n++;
  }
  /** Segmento da a a b con n puntini; f(k) = quanta luce lungo il segmento. */
  seg(a: readonly number[], b: readonly number[], n: number, l = 1, t = 0.3, s = 1, f?: (k: number) => number) {
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n;
      this.p(mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k), f ? l * f(k) : l, t, s);
    }
  }
  /** Linea spezzata: i puntini hanno sempre lo stesso passo. */
  via(q: readonly (readonly number[])[], passo: number, l = 1, t = 0.3, s = 1, chiusa = false) {
    for (let i = 0; i < q.length - (chiusa ? 0 : 1); i++) {
      const a = q[i], b = q[(i + 1) % q.length];
      this.seg(a, b, Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / passo)), l, t, s);
    }
  }
  /** Curva data da una funzione di k. */
  curva(f: (k: number) => readonly number[], n: number, l = 1, t = 0.3, s = 1) {
    for (let i = 0; i < n; i++) {
      const q = f((i + 0.5) / n);
      this.p(q[0], q[1], q[2], l, t, s);
    }
  }
  /** Cerchio steso a terra. */
  cerchio(c: readonly number[], r: number, n: number, l = 1, t = 0.3, s = 1) {
    for (let i = 0; i < n; i++) {
      const g = (TAU * (i + 0.5)) / n;
      this.p(c[0] + r * Math.cos(g), c[1], c[2] + r * Math.sin(g), l, t, s);
    }
  }
  /** Spigoli di una scatola: centro e misure. */
  scatola(c: readonly number[], m: readonly number[], passo: number, l = 1, t = 0.3, s = 1) {
    const [x, y, z] = c, [a, b, d] = m.map((v) => v / 2);
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        this.via([[x - a, y + i * b, z + j * d], [x + a, y + i * b, z + j * d]], passo, l, t, s);
        this.via([[x + i * a, y - b, z + j * d], [x + i * a, y + b, z + j * d]], passo, l, t, s);
        this.via([[x + i * a, y + j * b, z - d], [x + i * a, y + j * b, z + d]], passo, l, t, s);
      }
  }
  /** Pulviscolo su un parallelogramma, sempre uguale per lo stesso seme. */
  velo(o: P3, u: P3, v: P3, n: number, l = 1, t = 0.3, s = 1, seme = 1) {
    const d = dadi(seme);
    for (let i = 0; i < n; i++) {
      const a = d(), b = d();
      this.p(o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b, l * (0.4 + 0.6 * d()), t, s);
    }
  }
  /** Sfera di puntini. */
  palla(c: readonly number[], r: number, n: number, l = 1, t = 0.3, s = 1, gira = 0) {
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n, q = Math.sqrt(1 - y * y), g = i * 2.39996 + gira;
      this.p(c[0] + r * q * Math.cos(g), c[1] + r * y, c[2] + r * q * Math.sin(g), l, t, s);
    }
  }
  /** Scintilla: un punto forte con le quattro punte del marchio. */
  astro(x: number, y: number, z: number, l = 1, t = 0.3, g = 0.1) {
    this.p(x, y, z, l * 2.2, t, 5);
    for (let i = 1; i < 16; i++) {
      const k = i / 16, r = g * k, q = l * (1 - k) ** 2 * 1.2;
      this.p(x + r, y, z, q, t, 1.4);
      this.p(x - r, y, z, q, t, 1.4);
      this.p(x, y + r * 1.25, z, q, t, 1.4);
      this.p(x, y - r * 1.25, z, q, t, 1.4);
    }
  }
  /** Cometa: la testa è a k della strada, la coda dietro. */
  cometa(via: (k: number) => readonly number[], k: number, coda: number, passo: number, l: number, t: number, s = 1) {
    for (let j = 0; j < coda; j++) {
      const u = k - j * passo;
      if (u < 0 || u > 1) continue;
      const c = via(u), w = 1 - j / coda;
      this.p(c[0], c[1], c[2], l * w * w, t, s + 1.5 * w);
    }
  }
}

/** Matrice della ripresa, dal punto `o` verso `guarda`: punto di vista più prospettiva, per colonne come la vuole WebGL. */
export function vista(o: P3, guarda: P3, fuoco: number, aspetto: number): Float32Array {
  const norma = (a: P3): P3 => {
    const l = Math.hypot(...a);
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const croce = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const punto = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const z = norma([o[0] - guarda[0], o[1] - guarda[1], o[2] - guarda[2]]);
  const x = norma(croce([0, 1, 0], z)), y = croce(z, x);
  const fy = 2 * fuoco, fx = fy / aspetto, vicino = 0.1, lontano = 160;
  const A = (lontano + vicino) / (vicino - lontano), B = (2 * lontano * vicino) / (vicino - lontano);
  const ex = -punto(x, o), ey = -punto(y, o), ez = -punto(z, o);
  return new Float32Array([
    fx * x[0], fy * y[0], A * z[0], -z[0],
    fx * x[1], fy * y[1], A * z[1], -z[1],
    fx * x[2], fy * y[2], A * z[2], -z[2],
    fx * ex, fy * ey, A * ez + B, -ez,
  ]);
}

export interface Ripresa {
  guarda: P3;
  /** Quanto della scena entra in altezza. */
  alto: number;
  giro: number;
  alza: number;
  fuoco: number;
  apertura: number;
  /** Di quanto il centro è spostato, in mezze larghezze e mezze altezze di schermo. */
  dx: number;
  dy?: number;
}

/** La tela della pagina: la scena di luce sotto, le parole sopra. */
export class Scena {
  readonly c: CanvasRenderingContext2D;
  fisse: Nuvola[] = [];
  w = 1;
  h = 1;
  /** Fin dove si vede: più a destra c'è la barra di scorrimento. */
  bordo = 1;
  /** Pixel in basso lasciati alla striscia del tempo. */
  sotto = 0;
  t = 0;
  /** Finestra larga: le parole stanno di fianco alla scena. */
  lato = false;
  chiaro = false;
  /** I conti si fanno ma non si disegna: serve a saltare avanti quando il cielo è fermo. */
  muto = false;
  distanza = 1;
  private d = 1;
  private scala = 1;
  private vp = new Float32Array(16);
  private nitido = 1;
  private apertura = 0;

  constructor(readonly cv: HTMLCanvasElement, readonly n = new Nuvola(true)) {
    this.c = cv.getContext('2d')!;
  }
  misura() {
    const r = this.cv.getBoundingClientRect(), d = Math.min(2, globalThis.devicePixelRatio || 1);
    this.w = Math.max(1, Math.round(r.width));
    this.h = Math.max(1, Math.round(r.height));
    this.bordo = Math.min(this.w, this.cv.parentElement?.clientWidth ?? this.w);
    this.d = d;
    const W = Math.round(this.w * d), H = Math.round(this.h * d);
    if (this.cv.width !== W || this.cv.height !== H) {
      this.cv.width = W;
      this.cv.height = H;
    }
    // Più è grande il disegno, più lo sono i puntini: la luce resta quella.
    this.scala = cl(Math.min((this.lato ? this.w * 0.56 : this.w) / 390, this.h / 410), 0.8, 2.2);
  }
  /** Inquadratura. giro e alza in gradi. */
  cam(o: Ripresa) {
    // Con le parole sotto, la figura si fa piccola e sale quanto serve; con le parole di fianco il posto in basso c'è già.
    const { w, h } = this, sotto = this.lato ? 0 : this.sotto, g = (o.giro * Math.PI) / 180, a = (o.alza * Math.PI) / 180, c = o.guarda;
    const d = (o.alto * o.fuoco * h) / (h - sotto);
    const occhio: P3 = [c[0] + d * Math.cos(a) * Math.sin(g), c[1] + d * Math.sin(a), c[2] + d * Math.cos(a) * Math.cos(g)];
    const m = vista(occhio, c, o.fuoco, w / h), sx = (this.lato ? 0.36 : 0) + o.dx, sy = sotto / h + (o.dy ?? 0);
    for (let j = 0; j < 4; j++) {
      m[j * 4] += sx * m[j * 4 + 3];
      m[j * 4 + 1] += sy * m[j * 4 + 3];
    }
    this.vp = m;
    this.distanza = this.nitido = d;
    this.apertura = o.apertura;
  }
  /** Dove cade sullo schermo un punto della scena, in pixel; null se è dietro. */
  dove(x: number, y: number, z: number): [number, number] | null {
    const m = this.vp, q = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (q < 0.05) return null;
    return [(((m[0] * x + m[4] * y + m[8] * z + m[12]) / q + 1) / 2) * this.w, ((1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / q) / 2) * this.h];
  }
  /** Disegna la luce sulla tela; dopo si scrive sopra. */
  mostra() {
    const { c, d } = this;
    this.n.cambiata = true;
    if (this.muto) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    const g = gpu();
    if (g?.disegna(this.cv.width, this.cv.height, [...this.fisse, this.n], { vp: this.vp, espo: 1, alone: 0.55, grana: d * 1.35 * this.scala, distanza: this.distanza, nitido: this.nitido, apertura: this.apertura, chiaro: this.chiaro })) c.drawImage(g.cv, 0, 0);
    else c.clearRect(0, 0, this.cv.width, this.cv.height); // le scritte non si accumulano
    c.setTransform(d, 0, 0, d, 0, 0);
  }
}

/** I punti di una scritta, da sinistra a destra: [x, y, luce] in pixel dal suo angolo in alto a sinistra. */
export interface Scritta {
  p: P3[];
  w: number;
  h: number;
}
let foglio: CanvasRenderingContext2D | null = null;
export function scritta(testo: string, corpo: number, peso: number, passo: number, famiglia: string): Scritta {
  const c = (foglio ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!), font = `${peso} ${corpo}px ${famiglia}`;
  c.font = font;
  const w = Math.ceil(c.measureText(testo).width) + 4, h = Math.ceil(corpo * 1.32) + 4, p: P3[] = [];
  c.canvas.width = w;
  c.canvas.height = h;
  c.font = font;
  c.fillStyle = '#fff';
  c.textBaseline = 'middle';
  c.fillText(testo, 2, h / 2);
  const v = c.getImageData(0, 0, w, h).data;
  for (let y = 0; y < h; y += passo)
    for (let x = 0; x < w; x += passo) {
      const a = v[(Math.floor(y) * w + Math.floor(x)) * 4 + 3];
      if (a > 90) p.push([x + (hash(x * 7.3 + y) - 0.5) * passo * 0.6, y + (hash(x + y * 5.1) - 0.5) * passo * 0.6, a / 255]);
    }
  return { p, w, h };
}

const CARATTERE = '"Inter Variable", "Segoe UI", sans-serif';
export interface Nome {
  x: number;
  x1: number;
  y: number;
  alto: number;
}
export type Verso = 'left' | 'center' | 'right';
/** I nomi attaccati alle cose, senza che uno copra l'altro: chi non ha posto non si scrive. Da rifare a ogni disegno; `da` = dove finiscono le parole a sinistra. */
export function nomi(F: Scena, da: number) {
  const scritti: Nome[] = [], c = F.c, corpo = F.w > 640 ? 15 * (F.lato ? 1.1 : 1) : 13, riga = corpo + 4;
  const carattere = (i: number) => void (c.font = `${i ? 400 : 600} ${corpo}px ${CARATTERE}`);
  const larga = (righe: string[]) => Math.max(...righe.map((q, i) => (carattere(i), c.measureText(q).width)));
  /** lontano: di quanti pixel si può spostare per trovare posto. Più in là non si capirebbe più di chi è il nome, e non si scrive. */
  const scrivi = (p: readonly number[] | null, righe: string[], t: number, a = 1, al: Verso = 'left', lontano = Infinity): Nome | undefined => {
    if (!p || a < 0.05) return undefined;
    const w = larga(righe), alto = righe.length * riga + 3;
    let x = p[0] - (al === 'center' ? w / 2 : al === 'right' ? w : 0), y = p[1];
    x = Math.min(F.bordo - 12 - w, Math.max(da, x));
    const min = corpo + 6, max = F.h - F.sotto - 8 - (righe.length - 1) * riga, sopra = (v: number) => scritti.find((q) => x - 4 < q.x1 && x + w + 10 > q.x && v < q.y + q.alto && v + alto > q.y);
    const suo = (y = Math.min(max, Math.max(min, y)));
    // Il primo posto libero verso l'alto e il primo verso il basso: vince il più vicino.
    let su = y, giu = y;
    for (let r; (r = sopra(su)); ) su = r.y - alto;
    for (let r; (r = sopra(giu)); ) giu = r.y + r.alto;
    if (su < min && giu > max) return undefined;
    y = giu > max || (su >= min && y - su <= giu - y) ? su : giu;
    if (Math.abs(y - suo) > lontano) return undefined;
    const qui = { x, x1: x + w + 6, y, alto };
    scritti.push(qui);
    if (F.muto) return qui;
    c.save();
    c.shadowColor = '#020a18';
    c.shadowBlur = 9;
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    // Prima un alone del colore del cielo, perché le lettere si leggano anche sopra la polvere; poi le lettere.
    c.lineJoin = 'round';
    c.lineWidth = 7;
    c.strokeStyle = `rgba(2,10,24,${0.5 * a})`;
    for (let v = 0; v < 3; v++)
      righe.forEach((q, i) => {
        carattere(i);
        const X = x + (al === 'right' ? w - c.measureText(q).width : 0), Y = y + i * riga;
        if (!v) return c.strokeText(q, X, Y);
        c.fillStyle = tinta(t, a * (i ? 0.85 : 1));
        c.fillText(q, X, Y);
      });
    c.restore();
    return qui;
  };
  /** Un posto già preso da altro, in pixel: le scritte gli girano attorno. */
  const occupa = (x: number, x1: number, cima: number, piede: number) => void scritti.push({ x, x1, y: cima + 0.7 * corpo, alto: piede - cima + 0.5 * corpo });
  return { scrivi, larga, riga, occupa };
}
