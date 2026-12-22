// Un solo WebGL per tutti i disegni: puntini di luce che si sommano (HDR), alone, messa a fuoco. Poi la scena va sulla sua tela.
import { vista } from '../../../../core/src/ui/apertura/rete';
import { Foglio, TAU, cl, mix, hash, dadi } from './lib.js';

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
precision highp float;in vec2 u;out vec4 o;uniform sampler2D a,b;uniform vec4 k;uniform vec2 ris;uniform vec4 L[8];uniform int nl;
float caso(vec2 v){return fract(sin(dot(v,vec2(12.99,78.23)))*43758.5);}
void main(){
vec2 q=u;float asp=ris.x/ris.y;
for(int i=0;i<nl;i++){vec2 d=(q-L[i].xy)*vec2(asp,1.);float r=length(d)/L[i].z;q-=(q-L[i].xy)*L[i].w*exp(-r*r*2.);}
vec3 c=texture(a,q).rgb+texture(b,q).rgb*k.y;
float y=u.y-k.z;                                  // la lama: sotto c'è ancora buio
c*=mix(.05,1.,smoothstep(-.012,.012,y));
c=1.-exp(-c*k.x);
float l=exp(-y*y*ris.y*ris.y*.12)+.10*exp(-abs(y)*26.);
c+=vec3(.55,.78,1.)*l*k.w;
c*=smoothstep(0.,.05,u.y)*smoothstep(1.,.95,u.y);
c=1.-(1.-c)*(1.-vec3(.0078,.0392,.0941)); // il fondo di Polaris, #020a18
o=vec4(c+(caso(gl_FragCoord.xy)-.5)/255.,1.);}`;

let G;
function gpu() {
  if (G !== undefined) return G;
  const cv = document.createElement('canvas');
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return (G = null);
  const mezzo = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  const prog = (v, f, nomi) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
      const x = gl.createShader(t);
      gl.shaderSource(x, s);
      gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x));
      gl.attachShader(p, x);
    }
    gl.linkProgram(p);
    return { p, ...Object.fromEntries(nomi.map((n) => [n, gl.getUniformLocation(p, n)])) };
  };
  const pP = prog(PUNTI, TONDO, ['vp', 'lente', 'forza']), pG = prog(TELO, GIU, ['a', 'h']), pS = prog(TELO, SU, ['a', 'h']), pF = prog(TELO, FINE, ['a', 'b', 'k', 'ris', 'L', 'nl']);
  const tele = [];
  let W = 0, H = 0;
  const vuoto = gl.createVertexArray();
  const misura = (w, h) => {
    if (w === W && h === H) return;
    W = cv.width = w;
    H = cv.height = h;
    tele.splice(0).forEach((q) => {
      gl.deleteTexture(q.t);
      gl.deleteFramebuffer(q.f);
    });
    for (let i = 0; i < 6; i++) {
      const t = gl.createTexture(), f = gl.createFramebuffer(), a = Math.max(2, w >> i), b = Math.max(2, h >> i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (mezzo) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, a, b, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, a, b, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      tele.push({ t, f, a, b });
    }
  };
  const carica = (n) => {
    if (!n.vao) {
      n.vao = gl.createVertexArray();
      n.buf = gl.createBuffer();
      gl.bindVertexArray(n.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, n.buf);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    }
    gl.bindVertexArray(n.vao);
    if (n.cambiata) {
      gl.bindBuffer(gl.ARRAY_BUFFER, n.buf);
      gl.bufferData(gl.ARRAY_BUFFER, n.a.subarray(0, n.n * 6), n.viva ? gl.STREAM_DRAW : gl.STATIC_DRAW);
      n.cambiata = false;
    }
  };
  const telo = (p, da, a, k = 1) => {
    gl.useProgram(p.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, a.f);
    gl.viewport(0, 0, a.a, a.b);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, da.t);
    gl.uniform1i(p.a, 0);
    gl.uniform2f(p.h, (0.5 * k) / da.a, (0.5 * k) / da.b);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  return (G = {
    cv,
    disegna(w, h, vp, nuvole, o) {
      misura(w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, tele[0].f);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(pP.p);
      gl.uniform4f(pP.lente, o.nitido, o.apertura, o.grana, o.distanza);
      for (const n of nuvole) {
        if (!n.n) continue;
        carica(n);
        // Le stelle lontane si disegnano in più pose: mentre il cielo gira lasciano la scia, come in una foto lunga.
        for (const [m, luce] of n.pose ?? [[vp, 1]]) {
          gl.uniformMatrix4fv(pP.vp, false, m);
          gl.uniform1f(pP.forza, luce);
          gl.drawArrays(gl.POINTS, 0, n.n);
        }
      }
      gl.disable(gl.BLEND);
      gl.bindVertexArray(vuoto);
      for (let i = 0; i < 5; i++) telo(pG, tele[i], tele[i + 1]);
      gl.enable(gl.BLEND);
      for (let i = 5; i > 1; i--) telo(pS, tele[i], tele[i - 1]);
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.useProgram(pF.p);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, tele[1].t);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tele[0].t);
      gl.uniform1i(pF.a, 0);
      gl.uniform1i(pF.b, 1);
      gl.uniform4f(pF.k, o.espo, o.alone, o.lama, o.lama > -0.05 && o.lama < 1.05 ? 1 : 0);
      gl.uniform2f(pF.ris, w, h);
      const L = new Float32Array(32);
      o.lenti.slice(0, 8).forEach((q, i) => L.set(q, i * 4));
      gl.uniform4fv(pF.L, L);
      gl.uniform1i(pF.nl, Math.min(8, o.lenti.length));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  });
}
export const haLuce = () => !!gpu();

/** Colore di una temperatura per le scritte: 0 azzurro, 0.4 bianco, 0.7 ambra, 1 rosso (schiarito, si legge sul nero). */
export function tinta(t, a = 1) {
  const S = [[-1, [92, 200, 255]], [0, [150, 200, 255]], [0.4, [240, 246, 255]], [0.7, [255, 190, 110]], [1, [255, 122, 92]]];
  let i = 0;
  while (i < S.length - 2 && t > S[i + 1][0]) i++;
  const k = cl((t - S[i][0]) / (S[i + 1][0] - S[i][0]));
  return `rgba(${S[i][1].map((v, j) => Math.round(mix(v, S[i + 1][1][j], k))).join()},${a})`;
}

/** Un mucchio di puntini: posizione, grandezza, luce, temperatura. */
export class Nuvola {
  constructor(viva) {
    this.a = new Float32Array(6 * 2048);
    this.n = 0;
    this.viva = viva;
    this.cambiata = true;
  }
  p(x, y, z, l = 1, t = 0.3, s = 1) {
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
  seg(a, b, n, l = 1, t = 0.3, s = 1, f) {
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n;
      this.p(mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k), f ? l * f(k) : l, t, s);
    }
  }
  /** Linea spezzata: i puntini hanno sempre lo stesso passo. */
  via(q, passo, l = 1, t = 0.3, s = 1, chiusa) {
    for (let i = 0; i < q.length - (chiusa ? 0 : 1); i++) {
      const a = q[i], b = q[(i + 1) % q.length];
      this.seg(a, b, Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / passo)), l, t, s);
    }
  }
  /** Curva data da una funzione di k: rende [x, y, z] e, se vuole, luce, temperatura, grandezza. */
  curva(f, n, l = 1, t = 0.3, s = 1) {
    for (let i = 0; i < n; i++) {
      const q = f((i + 0.5) / n, i);
      if (q) this.p(q[0], q[1], q[2], q[3] ?? l, q[4] ?? t, q[5] ?? s);
    }
  }
  /** Cerchio attorno a un asse. */
  cerchio(c, r, n, l = 1, t = 0.3, s = 1, asse = 'y', da = 0, a = TAU) {
    for (let i = 0; i < n; i++) {
      const g = da + ((a - da) * (i + 0.5)) / n, u = r * Math.cos(g), v = r * Math.sin(g);
      if (asse === 'y') this.p(c[0] + u, c[1], c[2] + v, l, t, s);
      else if (asse === 'z') this.p(c[0] + u, c[1] + v, c[2], l, t, s);
      else this.p(c[0], c[1] + u, c[2] + v, l, t, s);
    }
  }
  /** Spigoli di una scatola: centro e misure. */
  scatola(c, m, passo, l = 1, t = 0.3, s = 1) {
    const [x, y, z] = c, [a, b, d] = m.map((v) => v / 2);
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        this.via([[x - a, y + i * b, z + j * d], [x + a, y + i * b, z + j * d]], passo, l, t, s);
        this.via([[x + i * a, y - b, z + j * d], [x + i * a, y + b, z + j * d]], passo, l, t, s);
        this.via([[x + i * a, y + j * b, z - d], [x + i * a, y + j * b, z + d]], passo, l, t, s);
      }
  }
  /** Pulviscolo su un parallelogramma, sempre uguale per lo stesso seme. */
  velo(o, u, v, n, l = 1, t = 0.3, s = 1, seme = 1) {
    const d = dadi(seme);
    for (let i = 0; i < n; i++) {
      const a = d(), b = d();
      this.p(o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b, l * (0.4 + 0.6 * d()), t, s);
    }
  }
  /** Cometa: la testa è a k della strada, la coda dietro. */
  cometa(via, k, coda, passo, l, t, s = 1) {
    for (let j = 0; j < coda; j++) {
      const u = k - j * passo;
      if (u < 0 || u > 1) continue;
      const c = via(u), w = 1 - j / coda;
      this.p(c[0], c[1], c[2], l * w * w, t, s + 1.5 * w);
    }
  }
  /** Sfera di puntini. */
  palla(c, r, n, l = 1, t = 0.3, s = 1, gira = 0) {
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n, q = Math.sqrt(1 - y * y), g = i * 2.39996 + gira;
      this.p(c[0] + r * q * Math.cos(g), c[1] + r * y, c[2] + r * q * Math.sin(g), l, t, s);
    }
  }
  /** Scintilla: un punto forte con le quattro punte del marchio. */
  astro(x, y, z, l = 1, t = 0.3, g = 0.1) {
    this.p(x, y, z, l * 2.2, t, 5);
    for (let i = 1; i < 16; i++) {
      const k = i / 16, r = g * k, q = l * (1 - k) ** 2 * 1.2;
      this.p(x + r, y, z, q, t, 1.4);
      this.p(x - r, y, z, q, t, 1.4);
      this.p(x, y + r * 1.25, z, q, t, 1.4);
      this.p(x, y - r * 1.25, z, q, t, 1.4);
    }
  }
}

/** La tela di un'idea: scritte come prima, più la scena di luce. */
export class Scena extends Foglio {
  constructor(cv) {
    super(cv);
    this.n = new Nuvola(true);
    this.fisse = [];
    this.lama = -1;
    this.lenti = [];
    this.scala = 1;
    // Zona dove sta il soggetto: su schermo largo il resto è per il testo.
    this.Z = { x: 0, y: 0, w: 1, h: 1 };
    const d = dadi(9);
    this.aria = new Nuvola();
    for (let i = 0; i < 520; i++) this.aria.p((d() - 0.5) * 2, (d() - 0.5) * 2, (d() - 0.5) * 2, 0.1 + 0.32 * d() ** 3, 0.15 + 0.3 * d(), 0.8 + d());
  }
  misura() {
    const n = super.misura(), lato = this.lato ?? 0, w = this.w, h = this.h;
    this.Z = lato ? { x: lato > 0 ? w * 0.4 : w * 0.04, y: 0, w: w * 0.56, h } : { x: 0, y: 0, w, h };
    // Più è grande il disegno, più lo sono i puntini: la luce resta quella.
    this.scala = cl(Math.min(this.Z.w / 390, h / 410), 0.8, 2.2);
    return n;
  }
  font(s, o) {
    super.font(this.lato ? s * 1.2 : s, o);
  }
  /** Inquadratura: `largo` e `alto` devono entrare nella zona. giro e alza in gradi. */
  cam(o) {
    const { Z, w, h } = this, f = o.fuoco ?? 1.7, g = ((o.giro ?? 0) * Math.PI) / 180, a = ((o.alza ?? 0) * Math.PI) / 180;
    const alto = Math.max(o.alto ?? 0.01, (o.largo ?? 0) / (Z.w / Z.h)), d = alto * f, c = o.guarda ?? [0, 0, 0];
    this.occhio = [c[0] + d * Math.cos(a) * Math.sin(g), c[1] + d * Math.sin(a), c[2] + d * Math.cos(a) * Math.cos(g)];
    const m = vista({ occhio: this.occhio, guarda: c, su: [0, 1, 0], fuoco: f, quadro: 1 }, w / h);
    const sx = ((Z.x + Z.w / 2) / w) * 2 - 1 + (o.dx ?? 0), sy = o.dy ?? 0;
    for (let j = 0; j < 4; j++) {
      m[j * 4] += sx * m[j * 4 + 3];
      m[j * 4 + 1] += sy * m[j * 4 + 3];
    }
    this.vp = m;
    this.distanza = d;
    this.px = alto / h; // unità della scena per pixel, alla distanza del soggetto
    this.o = { nitido: o.nitido ?? d, apertura: o.apertura ?? 0 };
  }
  /** Inquadratura piana: la scena si misura in pixel/100 dal centro della tela. */
  piano(o = {}) {
    this.cam({ ...o, alto: this.h / 100 });
    const { Z, w } = this;
    this.ox = Z.x + Z.w / 2 - w / 2;
  }
  P(x, y, z = 0) {
    return [(x - this.w / 2 - (this.ox ?? 0)) / 100, (this.h / 2 - y) / 100, z];
  }
  /** Dove cade sullo schermo un punto della scena: x, y in pixel e distanza (null se è dietro). */
  dove(x, y, z) {
    const m = this.vp, q = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (q < 0.05) return null;
    return [(((m[0] * x + m[4] * y + m[8] * z + m[12]) / q + 1) / 2) * this.w, ((1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / q) / 2) * this.h, q];
  }
  nuovo() {
    this.n.n = 0;
    this.lenti = [];
  }
  /** Disegna la luce sulla tela; dopo si scrive sopra. */
  mostra(o = {}) {
    const { c, w, h, d, n } = this;
    n.cambiata = true;
    if (this.muto) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    const g = gpu(), W = this.cv.width, H = this.cv.height;
    if (g) {
      g.disegna(W, H, this.vp, [...this.fisse, n], { espo: o.espo ?? 1, alone: o.alone ?? 0.5, lama: this.lama, grana: d * (o.grana ?? 1.35) * this.scala, distanza: this.distanza, lenti: this.lenti.map(([x, y, r, k]) => [x / w, 1 - y / h, r / h, k]), ...this.o });
      c.drawImage(g.cv, 0, 0);
    }
    c.setTransform(d, 0, 0, d, 0, 0);
    c.globalAlpha = 1;
    c.setLineDash([]);
    c.beginPath();
  }
}

/** I punti di una scritta, da sinistra a destra: [x, y] in pixel dal suo angolo in alto a sinistra. */
const tela = document.createElement('canvas');
export function scritta(testo, corpo, peso = 400, largo = 100, passo = 1, famiglia = 'Anybody') {
  const c = tela.getContext('2d', { willReadFrequently: true }), righe = testo.split('\n'), alta = corpo * 1.32;
  const font = () => {
    c.font = `${peso} ${corpo}px ${famiglia}`;
    if ('fontStretch' in c && largo !== 100) c.fontStretch = largo > 120 ? 'expanded' : largo < 80 ? 'condensed' : 'normal';
  };
  font();
  const w = Math.ceil(Math.max(...righe.map((r) => c.measureText(r).width))) + 4, h = Math.ceil(alta * righe.length) + 4;
  tela.width = w;
  tela.height = h;
  font();
  c.fillStyle = '#fff';
  c.textBaseline = 'middle';
  righe.forEach((r, i) => c.fillText(r, 2, alta * (i + 0.5)));
  const v = c.getImageData(0, 0, w, h).data, p = [];
  for (let y = 0; y < h; y += passo)
    for (let x = 0; x < w; x += passo) {
      const a = v[(Math.floor(y) * w + Math.floor(x)) * 4 + 3];
      if (a > 90) p.push([x + (hash(x * 7.3 + y) - 0.5) * passo * 0.6, y + (hash(x + y * 5.1) - 0.5) * passo * 0.6, a / 255]);
    }
  p.w = w;
  p.h = h;
  return p;
}
export { TAU, cl, mix, hash, dadi };
