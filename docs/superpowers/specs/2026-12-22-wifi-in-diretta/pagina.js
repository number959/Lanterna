import { creaCollegamento, disegnaCanali } from './scena.js';
import { haLuce, tinta } from './luce.js';
import { campione, SITUAZIONI } from './simula.mjs';
import { CALDO, leggi, meno, racconta, scala } from './valori.mjs';

const $ = (s, r = document) => r.querySelector(s), fermo = matchMedia('(prefers-reduced-motion: reduce)'), largo = matchMedia('(min-width: 860px)');
const SEGNI = { ok: 'M3 9.5 7 13.5 15 4.5', info: 'M9 8v6M9 4.2v.1', attenzione: 'M9 2.5 16.5 15.5h-15zM9 7.5v3.5M9 13.2v.1', problema: 'M4 4l10 10M14 4 4 14', niente: 'M4 9h10' };
const segno = (t) => `<svg viewBox="0 0 18 18" aria-hidden="true" style="color:${tinta(CALDO[t])}"><path d="${SEGNI[t]}"/></svg>`;
const metti = (el, t) => el.textContent !== t && (el.textContent = t);
const PASSATO = 120;

let quale = 0, da = 0, sensore = false, vista = 'collegamento', parte = null, momento = null, conto = 0, detta = null, nuova = null, volte = 0, da_quando = -9;
const storia = [];
const prossima = () => {
  const c = campione(quale, da++, sensore);
  c.n = conto++;
  storia.push(c);
  if (storia.length > PASSATO) storia.shift();
};
for (let i = 0; i < 46; i++) prossima();
da = 0;

// ---- Le parole ----------------------------------------------------------------------------------------------------
const voci = $('.voci'), righe = {};
{
  const { domande } = leggi(storia[storia.length - 1], sensore);
  voci.innerHTML = domande.map((q) => `<details name="voce" data-id="${q.id}"><summary><i></i><span><b></b><small></small></span></summary><div class="valori">${q.valori.map((v) => `<div class="valore" data-id="${v.id}"><h3>${v.nome}</h3><p class="numero"><b></b> <span></span><em></em></p>${['ap', 'annunci', 'reti', 'dispositivi', 'sicurezza', 'pmf', 'ordini'].includes(v.id) ? '' : '<canvas aria-hidden="true"></canvas>'}<p class="che"></p><p class="rimedio"></p><p class="fonte"></p></div>`).join('')}</div></details>`).join('');
  for (const el of voci.querySelectorAll('[data-id]')) righe[el.dataset.id] = el;
  for (const el of voci.children) el.addEventListener('toggle', () => {
    const aperta = [...voci.children].find((x) => x.open);
    parte = aperta ? aperta.dataset.id : null;
    scrivi();
  });
}
/** La lettura che si sta guardando: l'ultima, o quella scelta sulla scia. */
const adesso = () => storia[momento === null ? storia.length - 1 : Math.max(0, storia.findIndex((x) => x.n === momento))];
const fino = () => (momento === null ? storia : storia.filter((x) => x.n <= momento));

function scrivi() {
  const c = adesso(), v = leggi(c, sensore), r = racconta(c, fino(), sensore);
  // Un fatto si dice subito. Una causa cambia la frase solo se regge due letture e quella vecchia è stata letta: niente parole che ballano.
  if (!detta || momento !== null || r.id === detta.id || r.fatto) {
    if (r.id !== detta?.id) da_quando = conto;
    detta = r;
  }
  else {
    volte = nuova === r.id ? volte + 1 : 1;
    nuova = r.id;
    if (volte > 1 && conto - da_quando > 3) {
      detta = r;
      da_quando = conto;
    }
  }
  metti($('.frase'), detta.frase);
  metti($('.perche'), detta.perche);
  metti($('.fare'), detta.fare);
  $('.adesso').style.setProperty('--tono', tinta(CALDO[detta.tono]));
  if ($('.annuncia').dataset.id !== detta.id) {
    $('.annuncia').dataset.id = detta.id;
    $('.annuncia').textContent = `${detta.frase} ${detta.perche} ${detta.fare}`;
  }
  for (const q of v.domande) {
    const el = righe[q.id];
    if (el.dataset.tono !== q.tono) {
      el.dataset.tono = q.tono;
      $('i', el).innerHTML = segno(q.tono);
    }
    metti($('summary b', el), q.titolo);
    metti($('summary small', el), q.sotto);
    if (el.open) for (const x of q.valori) valore(righe[x.id], x);
  }
  if (fermo.matches) disegna(0.6);
}
function valore(el, x) {
  const manca = x.v === undefined;
  el.classList.toggle('manca', manca);
  metti($('.numero b', el), String(x.numero));
  metti($('.numero span', el), manca ? '' : x.unita);
  const p = $('.numero em', el), chiave = x.tono + x.parola;
  if (p.dataset.k !== chiave) {
    p.dataset.k = chiave;
    p.innerHTML = x.parola ? (x.tono === 'niente' ? '' : segno(x.tono)) + '<span></span>' : '';
    if (x.parola) p.lastChild.textContent = x.parola;
  }
  metti($('.che', el), manca ? `Non misurato: ${x.perche}` : x.che);
  metti($('.rimedio', el), x.fare);
  metti($('.fonte', el), manca ? '' : `Da dove viene: ${x.da}.`);
  const cv = $('canvas', el);
  if (cv) disegnaScala(cv, x);
}

// ---- La scala viva: dove sta il valore tra i gradini, e la scia di dove è stato -------------------------------------
const tela = (cv) => {
  const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1), c = cv.getContext('2d');
  if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) {
    cv.width = Math.round(w * d);
    cv.height = Math.round(h * d);
  }
  c.setTransform(d, 0, 0, d, 0, 0);
  c.clearRect(0, 0, w, h);
  return [c, w, h];
};
const punto = (c, x, y, r, colore, alone = 0) => {
  c.fillStyle = c.shadowColor = colore;
  c.shadowBlur = alone;
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
  c.shadowBlur = 0;
};
const misura = (c, id) => (id === 'margine' ? (c.rumore === undefined || !c.collegato ? undefined : c.rssi - c.rumore) : ['segnale', 'velocita', 'risposta', 'varia', 'persi', 'ripetuti'].includes(id) && !c.collegato ? undefined : c[{ segnale: 'rssi', velocita: 'rx' }[id] ?? id]);
function disegnaScala(cv, x) {
  cv.hidden = !x.scala;
  if (!x.scala) return;
  const [c, w, h] = tela(cv), s = scala(x.scala), X = (v) => 6 + (w - 12) * Math.min(1, Math.max(0, (v - s.da) / (s.a - s.da))), y = h - 22;
  const tono = (v) => tinta(CALDO[s.g.find(([q]) => (s.su ? v >= q : v <= q))[2]]);
  const qui = X(x.v);
  for (let q = 6; q <= w - 6; q += 5) {
    const v = s.da + ((q - 6) / (w - 12)) * (s.a - s.da);
    c.globalAlpha = 0.32 + 0.6 * Math.exp(-(((q - qui) / 26) ** 2));
    punto(c, q, y, 1.25, tono(v));
  }
  c.globalAlpha = 1;
  c.font = '400 13px Inter, "Segoe UI", sans-serif';
  c.textAlign = 'center';
  // I numeri dei gradini: prima quello che divide il bene dal resto, poi gli altri se ci stanno.
  const gradini = s.g.map(([q]) => q).filter((q) => Math.abs(q) < 900), scritti = [], conta = Math.round(s.g.filter(([, , t]) => t === 'ok').pop()[0]);
  for (const q of [conta, ...gradini.filter((g) => Math.round(g) !== conta)]) {
    const t = meno(q), l = c.measureText(t).width, px = Math.min(w - l / 2, Math.max(l / 2, X(q)));
    c.fillStyle = 'rgba(169,184,205,.75)';
    c.fillRect(X(q) - 0.5, y - 5, 1, 10);
    if (scritti.some(([a, b]) => Math.abs(a - px) < (b + l) / 2 + 7)) continue;
    c.fillStyle = Math.round(q) === conta ? '#eaf3ff' : '#a9b8cd';
    c.fillText(t, px, h - 3);
    scritti.push([px, l]);
  }
  const passate = fino().slice(-40).map((q) => misura(q, x.id)).reverse();
  passate.forEach((v, i) => {
    if (v === undefined) return;
    c.globalAlpha = (1 - i / 40) * 0.8;
    punto(c, X(v), y - 5 - i * ((y - 8) / 40), 1.3, tono(v));
  });
  c.globalAlpha = 1;
  punto(c, qui, y, 5, tono(x.v), 16);
  punto(c, qui, y, 2.4, '#fff');
}

// ---- La scia: due minuti di segnale sopra, di rumore sotto. In mezzo c'è il margine -----------------------------------
const scia = $('.scia'), quando = $('.quando');
const Xs = (i, w) => 8 + ((w - 16) * i) / (PASSATO - 1);
function disegnaScia() {
  const [c, w, h] = tela(scia), n = storia.length, Y = (v) => 6 + (h - 12) * Math.min(1, Math.max(0, (-38 - v) / 64));
  storia.forEach((q, j) => {
    const x = Xs(PASSATO - n + j, w), scelto = momento === null || q.n <= momento;
    c.globalAlpha = scelto ? 1 : 0.35;
    if (q.collegato) punto(c, x, Y(q.rssi), j === n - 1 && momento === null ? 3.4 : 1.7, tinta(q.rssi >= -67 ? -0.45 : q.rssi >= -72 ? 0.3 : q.rssi >= -80 ? 0.68 : 1), j === n - 1 ? 12 : 0);
    else for (let y = Y(-45); y < Y(-88); y += 4) punto(c, x, y, 0.9, tinta(1));
    if (q.rumore !== undefined) punto(c, x, Y(q.rumore), 1.2, tinta(q.rumore > -85 ? 0.95 : 0.25, q.rumore > -85 ? 1 : 0.6));
    if (q.passaggio) for (let y = 3; y < h - 3; y += 4) punto(c, x, y, 0.9, tinta(-0.8));
  });
  c.globalAlpha = 1;
  const i = momento === null ? n - 1 : storia.findIndex((q) => q.n === momento);
  if (momento !== null) {
    c.fillStyle = '#eaf3ff';
    c.fillRect(Xs(PASSATO - n + i, w) - 0.75, 0, 1.5, h);
  }
  const fa = n - 1 - i;
  quando.hidden = momento === null;
  if (momento !== null) metti($('span', quando), `${fa} ${fa === 1 ? 'secondo' : 'secondi'} fa`);
  scia.setAttribute('aria-valuemax', n - 1);
  scia.setAttribute('aria-valuenow', i);
  scia.setAttribute('aria-valuetext', `${momento === null ? 'adesso' : `${fa} secondi fa`}, ${storia[i].collegato ? `${meno(storia[i].rssi)} dBm` : 'scollegato'}`);
}
const vai = (i) => {
  const n = storia.length;
  i = Math.min(n - 1, Math.max(0, i));
  momento = i >= n - 1 ? null : storia[i].n;
  scrivi();
  disegnaScia();
};
{
  const tocca = (e) => {
    const r = scia.getBoundingClientRect();
    vai(Math.round(((e.clientX - r.left - 8) / (r.width - 16)) * (PASSATO - 1)) - (PASSATO - storia.length));
  };
  scia.addEventListener('pointerdown', (e) => (scia.setPointerCapture(e.pointerId), tocca(e)));
  scia.addEventListener('pointermove', (e) => e.buttons && tocca(e));
  scia.addEventListener('keydown', (e) => {
    const i = momento === null ? storia.length - 1 : storia.findIndex((q) => q.n === momento), v = { ArrowLeft: i - 1, ArrowRight: i + 1, PageUp: i - 10, PageDown: i + 10, Home: 0, End: storia.length - 1 }[e.key];
    if (v === undefined) return;
    e.preventDefault();
    vai(v);
  });
  quando.addEventListener('click', () => vai(storia.length));
}

// ---- La scena -----------------------------------------------------------------------------------------------------
const cv = $('.scena'), luce = haLuce(), K = luce && creaCollegamento(cv), F = K && K.F;
let resto = 0, lama = 1, cambia = null, dove = null;
document.documentElement.classList.toggle('senza-luce', !luce);
function disegna(dt) {
  if (!K) return;
  F.lato = largo.matches ? 1 : 0;
  F.misura();
  if (!fermo.matches) F.t += dt;
  lama = fermo.matches ? 0 : Math.max(0, lama - dt * 1.7);
  F.lama = lama > 0 ? lama : -1;
  const c = adesso();
  if (vista === 'collegamento') dove = K.disegna(c, sensore, parte === 'arriva' && (c.rumore ?? -99) > -85 ? 'rumore' : parte, dt);
  else disegnaCanali(F, fino(), c, momento === null && !fermo.matches ? resto : 0);
}
for (const b of document.querySelectorAll('.viste button'))
  b.addEventListener('click', () => {
    if (vista === b.value) return;
    vista = b.value;
    lama = 1;
    for (const q of document.querySelectorAll('.viste button')) q.setAttribute('aria-pressed', q === b);
    cv.setAttribute('aria-label', vista === 'canali' ? 'I canali Wi-Fi intorno: la tua rete in azzurro, le altre in ambra, rosso dove si accavallano' : 'Il collegamento tra l’access point e questo PC, disegnato con i valori di adesso');
    if (fermo.matches) disegna(0.6);
  });
cv.addEventListener('click', (e) => {
  if (!dove || vista !== 'collegamento') return;
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, { PC, AP } = dove;
  if (!PC || !AP) return;
  const a = [PC[0] - AP[0], PC[1] - AP[1]], k = ((x - AP[0]) * a[0] + (y - AP[1]) * a[1]) / (a[0] ** 2 + a[1] ** 2), vicino = Math.hypot(x - AP[0] - k * a[0], y - AP[1] - k * a[1]);
  const id = vicino > 90 || k < -0.4 || k > 1.4 ? 'altri' : k > 0.72 ? 'arriva' : k < 0.2 ? 'protetta' : 'corre', el = righe[id];
  el.open = !el.open;
});

// ---- Le prove: solo in questa anteprima -----------------------------------------------------------------------------
const situazioni = $('.situazioni');
situazioni.innerHTML = SITUAZIONI.map(([n], i) => `<button type="button" value="${i}" aria-pressed="${!i}">${n}</button>`).join('');
situazioni.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  quale = +b.value;
  da = 0;
  momento = null;
  for (const q of situazioni.children) q.setAttribute('aria-pressed', q === b);
  b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: fermo.matches ? 'auto' : 'smooth' });
  passo();
});
const interruttore = $('.sensore');
interruttore.addEventListener('click', () => {
  sensore = !sensore;
  interruttore.setAttribute('aria-checked', sensore);
  momento = null;
  detta = null;
  passo();
});

function passo() {
  resto = 0;
  prossima();
  if (momento !== null && !storia.some((x) => x.n === momento)) momento = null;
  if (momento === null) scrivi();
  disegnaScia();
}
let prima = 0, visto = true;
new IntersectionObserver(([e]) => (visto = e.isIntersecting)).observe($('.palco'));
function giro(t) {
  const dt = Math.min(0.05, (t - prima) / 1000 || 0.016);
  prima = t;
  resto += dt;
  if (resto > 1) passo();
  if (visto && !fermo.matches) disegna(dt);
  requestAnimationFrame(giro);
}
addEventListener('resize', () => (disegnaScia(), scrivi()));
scrivi();
disegnaScia();
if (fermo.matches) disegna(0.6);
document.fonts?.ready.then(() => scrivi());
requestAnimationFrame(giro);
