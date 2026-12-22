// Polaris, un solo disegno: dodici pagine, sempre la stessa pila di quattro lastre.
import { nota } from './lib.js';
import { haLuce, Scena, tinta } from './luce.js';
import { campione, SITUAZIONI } from './simula.mjs';
import { CALDO, leggi, meno, racconta, scala } from './valori.mjs';
import { dBm, Vivo } from './vivo.js';
import { Pila } from './pila.js';
import { IDEE, LAMA, PAGINE } from './testi.mjs';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const fermo = matchMedia('(prefers-reduced-motion: reduce)'), largo = matchMedia('(min-width: 1000px)');
const PAG = Object.fromEntries(PAGINE.map((p) => [p.id, p])), ADESSO = 60;
const PESO = { niente: 0, ok: 0, info: 1, attesa: 1, attenzione: 2, problema: 3 }, male = (t) => PESO[t] > 1;
const PAROLA = { ok: 'bene', info: 'da sapere', niente: '', attesa: 'in attesa', attenzione: 'attenzione', problema: 'problema' };
const metti = (el, t) => el.textContent !== t && (el.textContent = t);
const colore = (t, a) => tinta(CALDO[t] ?? 0.2, a);

/** Il segno di ogni giudizio è la lastra vista di taglio: dritta se va bene, piegata sotto un peso se no. */
const taglio = (t) => `<svg viewBox="0 0 40 20" aria-hidden="true" style="color:${colore(t)}">${male(t)
  ? t === 'problema' ? '<path d="M1 5C10 5 11 17 20 17S30 5 39 5"/><circle cx="20" cy="9.5" r="5.5"/>' : '<path d="M1 8C10 8 12 14 20 14S30 8 39 8"/><circle cx="20" cy="8.5" r="3.6"/>'
  : `<path d="M1 11H39"${t === 'attesa' || t === 'niente' ? ' stroke-dasharray="3 5"' : ''}/>${t === 'info' ? '<circle cx="20" cy="5.5" r="1.7"/>' : ''}`}</svg>`;

let pag = document.body.dataset.inizio || $('.app').dataset.inizio || 'panoramica', momento = ADESSO, tecnico = true, piano = [], ascolta = false;
const fatti = new Set();

// ---- Il Wi-Fi in diretta: una lettura al secondo ---------------------------------------------------------------------
const storia = [], RISPOSTE = ['arriva', 'altri', 'corre', 'protetta'];
let quale = 2, sensore = false, da = 0, conto = 0, detta = null, nuova = null, volte = 0, daQuando = -9;
const prossima = () => {
  const c = campione(quale, da++, sensore);
  c.n = conto++;
  const { domande } = leggi(c, sensore);
  c.quattro = RISPOSTE.map((id) => domande.find((q) => q.id === id));
  storia.push(c);
  if (storia.length > 61) storia.shift();
};
/** Da capo: un minuto già passato, così la striscia del tempo non parte vuota. */
const riparti = (gia) => {
  da = 0;
  storia.length = 0;
  for (let i = 0; i < gia; i++) prossima();
  detta = null;
};
riparti(61);
const lettura = (m = momento) => storia[Math.max(0, storia.length - 1 - (ADESSO - m))], fino = () => storia.slice(0, Math.max(1, storia.length - (ADESSO - momento)));
const lastreWifi = (m) => {
  const c = lettura(m), P = PAG.wifi, giu = !c.collegato;
  const breve = [giu ? 'staccato' : dBm(c.rssi), c.occupato === undefined ? `canale ${c.canale}` : `${Math.round(c.occupato)} %`, giu ? 'ferma' : `${c.rx} Mbit/s`, c.sicurezza];
  return c.quattro.map((q, i) => ({ chiave: `wifi.${i}`, nome: P.nomi[i], disegno: P.disegni[i], tono: q.tono, titolo: q.titolo, sotto: q.sotto, breve: breve[i], valori: q.valori }));
};
/** Quello che del Wi-Fi si vede dalle altre pagine: non balla a ogni lettura. */
const guastoWifi = () => {
  const caso = PAG.wifi.casi[quale];
  return caso && !fatti.has('wifi') ? { chiave: 'wifi', pag: 'wifi', nome: 'Wi-Fi', tono: [0, 'problema', 'problema', 0, 'problema', 'problema'][quale], azione: caso[0], frase: caso[1], fare: caso[2], seguito: caso[3], perche: caso[4] } : null;
};

// ---- Le quattro lastre di ogni pagina ---------------------------------------------------------------------------------
const guastaAllora = (l, chiave, m) => l.guai.some(([a, b]) => m >= a && (m < b || (m === ADESSO && b === ADESSO))) && !(m === ADESSO && fatti.has(chiave));
function lastra(p, i, m) {
  const l = p.lastre[i], chiave = `${p.id}.${i}`, rotta = guastaAllora(l, chiave, m), comune = { chiave, pag: p.id, nome: l.nome, disegno: l.disegno, dati: l.dati, che: l.che, seguito: l.seguito };
  if (l.aspetta !== undefined && male(lastra(p, l.aspetta, m).tono)) return { ...comune, tono: 'attesa', titolo: l.attesa[0], sotto: l.attesa[1], breve: l.attesa[2] };
  const [titolo, sotto, breve, v] = rotta ? l.male[1] : l.bene, [tono, , frase, perche, misura, fare] = rotta ? l.male : [l.tonoBene ?? 'ok'];
  return { ...comune, tono, titolo, sotto, breve, v, scala: l.scala, frase, perche, misura, fare, azione: rotta && l.azione, bottone: rotta && l.bottone };
}
/** I guasti aperti di una pagina, il più grave per primo. */
const guasti = (id, m = ADESSO) => {
  if (id === 'wifi') return m === ADESSO && guastoWifi() ? [guastoWifi()] : [];
  const p = PAG[id];
  if (!p.lastre || (m !== ADESSO && p.tempo?.[1] !== 'giorni')) return [];
  return p.lastre.map((_, i) => lastra(p, i, m)).filter((l) => male(l.tono)).sort((a, b) => PESO[b.tono] - PESO[a.tono]);
};
const daFare = () => PAGINE.flatMap((p) => guasti(p.id)).filter((g) => g.azione).sort((a, b) => PESO[b.tono] - PESO[a.tono]);
function panoramica(m) {
  return PAG.panoramica.insiemi.map(([nome, ids, oggetti, che], i) => {
    const g = ids.flatMap((id) => guasti(id, m)).sort((a, b) => PESO[b.tono] - PESO[a.tono]), primo = g[0];
    return { chiave: `panoramica.${i}`, nome, disegno: oggetti ? 'oggetti' : 'scheda', dati: oggetti, che, tono: primo?.tono ?? 'ok', titolo: primo?.frase.slice(0, -1) ?? 'Tutto bene', sotto: g.length > 1 ? `${NUMERI[g.length]} cose da sistemare` : primo ? 'Una cosa da sistemare' : che, breve: g.length ? `${g.length} da sistemare` : 'bene', va: primo?.pag ?? ids[0], frase: primo?.frase, perche: primo?.perche, misura: primo?.misura, fare: '' };
  });
}
const NUMERI = ['Nessuna', 'Una', 'Due', 'Tre', 'Quattro', 'Cinque', 'Sei', 'Sette', 'Otto', 'Nove'];
/** Il piano: le prime quattro cose, in ordine di gravità. Restano lì finché non sono fatte tutte e quattro. */
const rifaiPiano = () => {
  piano = daFare().slice(0, 4);
  piano.tutte = daFare().length;
};
const lastrePiano = () => [0, 1, 2, 3].map((i) => {
  const g = piano[i];
  if (!g) return { chiave: `piano.${i}`, nome: '', disegno: null, tono: 'ok', titolo: 'Niente da fare', sotto: '', breve: '', vuota: true };
  const ok = fatti.has(g.chiave), dove = g.pag === 'wifi' ? 'Wi-Fi' : g.nome;
  return { ...g, nome: dove, disegno: 'catena', dati: g.seguito, tono: ok ? 'ok' : g.tono, titolo: g.azione, sotto: ok ? 'Fatto' : g.frase, breve: ok ? 'fatto' : '', che: 'Attorno al peso c’è quello che il guasto si tira dietro. Sistemato lui, si sistemano anche gli altri.', azione: !ok && g.azione, fare: ok ? '' : g.fare, v: undefined, scala: undefined };
});
let memoria = new Map(), versione = 0;
/** Le lastre di una pagina, adesso o nel momento scelto: è la domanda che la scena fa a ogni fotogramma. */
const lastre = (id, m = id === pag ? momento : ADESSO) => {
  const k = `${id},${m},${versione},${id === 'wifi' ? conto : ''}`;
  if (!memoria.has(k)) {
    if (memoria.size > 300) memoria.clear();
    const q = id === 'wifi' ? lastreWifi(m) : id === 'panoramica' ? panoramica(m) : id === 'piano' ? lastrePiano() : PAG[id].lastre.map((_, i) => lastra(PAG[id], i, m));
    q.da = PAG[id].da;
    q.a = PAG[id].a;
    memoria.set(k, q);
  }
  return memoria.get(k);
};
/** La frase in alto: racconta la prima lastra che ferma la luce. */
function storiella() {
  const p = PAG[pag], q = lastre(pag), male4 = q.filter((l) => male(l.tono));
  if (pag === 'wifi') {
    const c = lettura(), r = racconta(c, fino(), sensore);
    // Un fatto si dice subito. Una causa cambia la frase solo se regge due letture: niente parole che ballano.
    if (!detta || momento !== ADESSO || r.id === detta.id || r.fatto) {
      if (r.id !== detta?.id) daQuando = conto;
      detta = r;
    } else {
      volte = nuova === r.id ? volte + 1 : 1;
      nuova = r.id;
      if (volte > 1 && conto - daQuando > 3) (detta = r), (daQuando = conto);
    }
    return { frase: detta.frase, perche: detta.perche, misura: '', fare: detta.fare };
  }
  if (pag === 'piano') {
    const n = piano.filter((g) => !fatti.has(g.chiave)).length, resto = daFare().length;
    if (!resto) return { frase: p.bene[0], perche: p.bene[1], misura: '' };
    return { frase: resto === 1 ? 'Una cosa da sistemare.' : `${NUMERI[resto]} cose da sistemare.`, perche: n < resto ? 'Queste sono le prime, in ordine: quando ne finisci una, il peso cade e la luce riparte.' : 'In quest’ordine: quando ne finisci una, il peso cade e la luce riparte.', misura: '' };
  }
  const primo = q.find((l) => l.tono === 'problema') ?? male4[0];
  if (!primo) return { frase: p.bene[0], perche: p.bene[1], misura: p.bene[2] };
  const tutte = pag === 'panoramica' && momento === ADESSO ? daFare().length : 0;
  return { frase: primo.frase, perche: `${primo.perche ?? ''}${tutte > 1 ? ` In tutto le cose da sistemare sono ${NUMERI[tutte].toLowerCase()}.` : ''}`.trim(), misura: primo.misura ?? '', fare: primo.fare, piano: tutte > 0 };
}

// ---- Le parole --------------------------------------------------------------------------------------------------------
const app = $('.app'), menu = $('.menu'), main = $('main'), barra = $('.barra'), righe = $$('.riga'), tempo = $('.tempo');
$('.voci', menu).innerHTML = PAGINE.map((p) => `<button type="button" value="${p.id}"><i></i><span>${p.nome}</span></button>`).join('');
const tonoMenu = (id) => (id === 'panoramica' || id === 'piano' ? 'niente' : guasti(id)[0]?.tono ?? 'ok');
function scriviMenu() {
  for (const b of $('.voci', menu).children) {
    const t = tonoMenu(b.value);
    if (b.dataset.tono !== t) {
      b.dataset.tono = t;
      $('i', b).innerHTML = taglio(t === 'niente' ? 'ok' : t);
      b.setAttribute('aria-label', `${PAG[b.value].nome}${male(t) ? `, ${PAROLA[t]}` : ''}`);
    }
    if (b.value === pag) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  $('.linee', barra).innerHTML = PAGINE.map((p) => `<i class="${p.id === pag ? 'qui' : ''}">${taglio(tonoMenu(p.id) === 'niente' ? 'ok' : tonoMenu(p.id))}</i>`).join('');
  metti($('b', barra), PAG[pag].nome);
}
const quando = (m) => {
  const [n, che] = PAG[pag].tempo, k = Math.round(((ADESSO - m) / ADESSO) * n);
  if (m === ADESSO) return 'adesso';
  if (che === 'visite') return ['prima visita', 'seconda visita', 'terza visita', 'oggi'][Math.min(3, Math.floor(m / 15))];
  return k < 1 ? 'poco fa' : che === 'giorni' && k === 1 ? 'ieri' : k === 1 ? `1 ${{ ore: 'ora', secondi: 'secondo', minuti: 'minuto' }[che]} fa` : `${k} ${che} fa`;
};
const segnato = [];
function scriviTesta() {
  const s = storiella();
  metti($('h1'), PAG[pag].nome);
  metti($('.frase'), s.frase ?? '');
  metti($('.perche'), s.perche ?? '');
  metti($('.misura'), tecnico ? s.misura ?? '' : '');
  metti($('.adesso .fare'), s.fare ?? '');
  $('.al-piano').hidden = !s.piano;
  if ($('.annuncia').dataset.k !== pag + s.frase && pag !== 'wifi') {
    $('.annuncia').dataset.k = pag + s.frase;
    $('.annuncia').textContent = `${PAG[pag].nome}. ${s.frase}`;
  }
}
/** Una riga: la sua lastra di taglio, il nome, che cosa succede e, se serve, che cosa fare. */
function scriviRiga(i, nuovo) {
  const el = righe[i], l = lastre(pag)[i], capo = $('.capo', el), k = [pag, l.tono, l.titolo, l.nome].join();
  el.classList.toggle('vuota', !!l.vuota);
  if (segnato[i] !== l.tono || nuovo) {
    segnato[i] = l.tono;
    $('.segno', el).innerHTML = `${taglio(l.tono)}<span class="voce">${PAROLA[l.tono]}</span>`;
    el.style.setProperty('--tono', colore(l.tono));
  }
  metti($('.nome', el), l.nome);
  metti($('b', capo), l.titolo);
  metti($('small', capo), l.sotto ?? '');
  $('.fatto', el).hidden = !(pag === 'piano' && l.azione);
  if (pila.aperta === i) scriviDentro(i, l);
  if (nuovo && el.dataset.k !== k) {
    el.classList.remove('scritta');
    void el.offsetWidth;
    el.classList.add('scritta');
  }
  el.dataset.k = k;
}
const NIENTE_SCALA = ['ap', 'annunci', 'reti', 'dispositivi', 'sicurezza', 'pmf', 'ordini'];
function scriviDentro(i, l = lastre(pag)[i]) {
  const el = $('.dentro', righe[i]), tipo = l.valori ? 'valori' : 'uno', chiave = `${pag}.${i}.${tipo}`;
  if (el.dataset.k !== chiave) {
    el.dataset.k = chiave;
    el.innerHTML = l.valori
      ? l.valori.map((v) => `<div class="valore" data-id="${v.id}"><h3>${v.nome}</h3><p class="numero"><b></b> <span></span><em></em></p>${NIENTE_SCALA.includes(v.id) ? '' : '<canvas aria-hidden="true"></canvas>'}<p class="che"></p><p class="rimedio"></p><p class="fonte"></p></div>`).join('')
      : '<canvas aria-hidden="true"></canvas><p class="perche"></p><p class="misura"></p><p class="rimedio"></p><button type="button" class="tasto fatto2">Fatto</button><p class="che"></p>';
  }
  if (l.valori) return l.valori.forEach((v) => valore($(`[data-id="${v.id}"]`, el), v));
  metti($('.perche', el), l.perche ?? '');
  metti($('.misura', el), tecnico ? l.misura ?? '' : '');
  metti($('.rimedio', el), l.fare ?? '');
  metti($('.che', el), l.che ?? '');
  const b = $('.fatto2', el), si = pag !== 'piano' && momento === ADESSO && male(l.tono) && (l.azione || l.bottone);
  b.hidden = !si;
  if (si) metti(b, l.bottone || 'Fatto');
  disegnaScala($('canvas', el), l.scala && { scala: l.scala, v: l.v });
}
function valore(el, x) {
  const manca = x.v === undefined;
  el.classList.toggle('manca', manca);
  metti($('.numero b', el), String(x.numero));
  metti($('.numero span', el), manca ? '' : x.unita);
  const p = $('.numero em', el), k = x.tono + x.parola;
  if (p.dataset.k !== k) {
    p.dataset.k = k;
    p.innerHTML = x.parola ? (x.tono === 'niente' ? '' : taglio(x.tono)) + '<span></span>' : '';
    if (x.parola) p.lastChild.textContent = x.parola;
  }
  metti($('.che', el), manca ? `Non misurato: ${x.perche}` : x.che);
  metti($('.rimedio', el), x.fare);
  metti($('.fonte', el), manca || !tecnico ? '' : `Da dove viene: ${x.da}.`);
  const cv = $('canvas', el);
  if (cv) disegnaScala(cv, x.scala && { scala: scala(x.scala), v: x.v, id: x.id });
}
const lista = $('.lista'), esito = $('.esito');
let zitto = 0;
const taci = () => { lista.parentNode.classList.remove('dice'); metti(esito, ''); };
function scriviComandi() {
  if (lista.dataset.pag !== pag) {
    lista.dataset.pag = pag;
    lista.innerHTML = PAG[pag].comandi.map(([n], i) => `<button type="button" class="tasto" value="${i}">${n}</button>`).join('');
    taci();
  }
  // Il ritorno sul PC nuovo parte solo quando i file sono tutti uguali.
  if (pag === 'trasferimento') lista.firstElementChild.disabled = lastre(pag, ADESSO)[3].tono === 'attesa';
}
lista.addEventListener('click', (e) => {
  const c = PAG[pag].comandi[e.target.closest('button')?.value];
  if (!c) return;
  if (c[1] !== LAMA) {
    metti(esito, c[1]);
    clearTimeout(zitto);
    zitto = setTimeout(taci, 2600);
    return lista.parentNode.classList.add('dice');
  }
  momento = ADESSO;
  apri(-1);
  pila.rifai();
  scrivi();
  ferma();
});
/** Tutto quello che dipende dallo stato, scena esclusa. */
function scrivi(nuovo) {
  scriviTesta();
  scriviComandi();
  for (let i = 0; i < 4; i++) if (!luce || pila.lastre[i].pag === pag) scriviRiga(i, nuovo);
  scriviTempo();
  posa();
}

// ---- La scala: dove sta il valore tra i gradini ------------------------------------------------------------------------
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
const punto = (c, x, y, r, col, alone = 0) => {
  c.fillStyle = c.shadowColor = col;
  c.shadowBlur = alone;
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
  c.shadowBlur = 0;
};
const misura = (c, id) => (id === 'margine' ? (c.rumore === undefined || !c.collegato ? undefined : c.rssi - c.rumore) : ['segnale', 'velocita', 'risposta', 'varia', 'persi', 'ripetuti'].includes(id) && !c.collegato ? undefined : c[{ segnale: 'rssi', velocita: 'rx' }[id] ?? id]);
function disegnaScala(cv, x) {
  cv.hidden = !x;
  if (!x || !cv.clientWidth) return;
  const [c, w, h] = tela(cv), s = x.scala, X = (v) => 6 + (w - 12) * Math.min(1, Math.max(0, (v - s.da) / (s.a - s.da))), y = h - 22, tono = (v) => tinta(CALDO[s.g.find(([q]) => (s.su ? v >= q : v <= q))[2]]), qui = X(x.v);
  for (let q = 6; q <= w - 6; q += 5) {
    c.globalAlpha = 0.32 + 0.6 * Math.exp(-(((q - qui) / 26) ** 2));
    punto(c, q, y, 1.25, tono(s.da + ((q - 6) / (w - 12)) * (s.a - s.da)));
  }
  c.globalAlpha = 1;
  c.font = '400 13px Inter, "Segoe UI", sans-serif';
  c.textAlign = 'center';
  const gradini = s.g.map(([q]) => q).filter((q) => Math.abs(q) < 900 && q >= s.da && q <= s.a), scritti = [], conta = Math.round(s.g.filter(([, , t]) => t === 'ok').pop()[0]);
  for (const q of [conta, ...gradini.filter((g) => Math.round(g) !== conta)]) {
    const t = meno(q), l = c.measureText(t).width, px = Math.min(w - l / 2, Math.max(l / 2, X(q)));
    c.fillStyle = 'rgba(169,184,205,.75)';
    c.fillRect(X(q) - 0.5, y - 5, 1, 10);
    if (scritti.some(([a, b]) => Math.abs(a - px) < (b + l) / 2 + 7)) continue;
    c.fillStyle = Math.round(q) === conta ? '#eaf3ff' : '#a9b8cd';
    c.fillText(t, px, h - 3);
    scritti.push([px, l]);
  }
  if (x.id) fino().slice(-40).reverse().forEach((r, i) => {
    const v = misura(r, x.id);
    if (v === undefined) return;
    c.globalAlpha = (1 - i / 40) * 0.8;
    punto(c, X(v), y - 5 - i * ((y - 8) / 40), 1.3, tono(v));
  });
  c.globalAlpha = 1;
  punto(c, qui, y, 5, tono(x.v), 16);
  punto(c, qui, y, 2.4, '#fff');
}

// ---- La striscia del tempo: le quattro lastre di taglio, una sotto l'altra ----------------------------------------------
const cvTempo = $('canvas', tempo);
function scriviTempo() {
  const p = PAG[pag], q = quando.length && p.tempo;
  app.classList.toggle('senza-tempo', !q);
  if (!q) return;
  metti($('.quando b'), quando(momento));
  $('.quando').disabled = momento === ADESSO;
  cvTempo.setAttribute('aria-valuenow', momento);
  cvTempo.setAttribute('aria-valuetext', quando(momento));
  if (!cvTempo.clientWidth) return;
  const [c, w, h] = tela(cvTempo), X = (m) => 7 + ((w - 14) * m) / ADESSO, passo = (h - 8) / 4;
  for (let i = 0; i < 4; i++) {
    const toni = Array.from({ length: 61 }, (_, m) => (pag === 'wifi' ? storia[storia.length - 61 + m]?.quattro[i].tono ?? 'ok' : lastre(pag, m)[i].tono));
    const giu = toni.map((t) => (t === 'problema' ? 1 : t === 'attenzione' ? 0.55 : 0)), y0 = 4 + passo * (i + 0.28);
    for (let x = 7; x <= w - 7; x += 4) {
      const m = ((x - 7) / (w - 14)) * ADESSO, a = Math.floor(m), g = [-2, -1, 0, 1, 2].reduce((s, d) => s + (giu[a + d] ?? giu[Math.max(0, Math.min(60, a + d))]), 0) / 5;
      c.globalAlpha = (m > momento ? 0.28 : 0.95) * (pila.aperta < 0 || pila.aperta === i ? 1 : 0.4);
      punto(c, x, y0 + g * passo * 0.5, 1.25 + 0.7 * g, colore(toni[Math.min(60, Math.round(m))]));
    }
  }
  c.globalAlpha = 1;
  const x = X(momento), s = c.createLinearGradient(0, 0, 0, h);
  s.addColorStop(0, 'rgba(234,243,255,0)'); s.addColorStop(0.25, '#eaf3ff'); s.addColorStop(0.75, '#eaf3ff'); s.addColorStop(1, 'rgba(234,243,255,0)');
  c.fillStyle = s;
  c.shadowColor = '#5cc8ff';
  c.shadowBlur = 10;
  c.fillRect(x - 1, 0, 2, h);
  c.shadowBlur = 0;
}
function sposta(m) {
  m = Math.max(0, Math.min(ADESSO, Math.round(m)));
  if (m === momento) return;
  momento = m;
  detta = null;
  scrivi();
  ferma();
}
const dalDito = (e) => {
  const r = cvTempo.getBoundingClientRect(), m = ((e.clientX - r.left - 7) / (r.width - 14)) * ADESSO;
  sposta(m > 58.6 ? ADESSO : m);
};
cvTempo.addEventListener('pointerdown', (e) => { cvTempo.setPointerCapture(e.pointerId); dalDito(e); });
cvTempo.addEventListener('pointermove', (e) => cvTempo.hasPointerCapture(e.pointerId) && dalDito(e));
cvTempo.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 10, PageDown: -10, Home: -99, End: 99 }[e.key];
  if (d) { e.preventDefault(); sposta(momento + d); }
});
$('.quando').addEventListener('click', () => sposta(ADESSO));

// ---- La scena --------------------------------------------------------------------------------------------------------
const cv = $('.scena'), luce = haLuce(), F = luce && new Scena(cv), V = new Vivo();
const pila = luce ? new Pila(F) : { aperta: -1, lastre: [], vai() {}, misura() {}, rifai() {} };
document.documentElement.classList.toggle('senza-luce', !luce);
pila.onRiscritta = (i) => { scriviRiga(i, true); posa(); };
const vivo = { V, righe: null, fermo: false };
function disegna(dt) {
  if (!F) return;
  F.lato = largo.matches ? 1 : 0;
  if (F.misura()) posa();
  vivo.v = lettura(pag === 'wifi' ? momento : ADESSO);
  vivo.storia = pag === 'wifi' ? fino() : storia;
  vivo.fermo = fermo.matches;
  const uno = (q) => { F.t += q; V.passo(vivo.v, sensore, q); pila.passo(q, lastre, vivo); };
  // Movimento ridotto: si salta subito alla scena già ferma.
  if (fermo.matches) {
    F.muto = true;
    for (let i = 0; i < 90; i++) uno(0.033);
    F.muto = false;
    uno(0);
  } else uno(dt);
}
const ferma = () => fermo.matches && disegna(0);

/** Su schermo largo ogni riga sta all'altezza della sua lastra; sul telefono le righe stanno sotto la scena. */
function posa() {
  const o = pila.aperta, grande = largo.matches && luce;
  app.classList.toggle('aperta', o >= 0);
  righe.forEach((el, i) => {
    el.classList.toggle('su', i === o);
    $('.capo', el).setAttribute('aria-expanded', i === o);
    $('.dentro', el).hidden = i !== o;
  });
  if (!grande || !F.w) {
    righe.forEach((el) => (el.style.transform = $('.dentro', el).style.maxHeight = ''));
    vivo.righe = null;
    return;
  }
  F.lato = 1;
  pila.testo = main.offsetLeft + main.offsetWidth;
  pila.misura();
  // Se la finestra è bassa le parole si stringono, un gradino alla volta: mai una sopra l'altra.
  const chiuse = pila.altezze(-1), stringi = (el, quanto, classi) => {
    el.classList.remove(...classi);
    for (const c of classi) if (quanto() < 0) el.classList.add(c);
  };
  stringi(app, () => chiuse[0] - 24 - $('.adesso').offsetTop - $('.adesso').offsetHeight, ['stretta', 'strettissima']);
  righe.forEach((el, i) => o < 0 && stringi(el, () => (chiuse[i + 1] ?? F.h) - chiuse[i] - $('.capo', el).offsetHeight, ['corta', 'cortissima']));
  const y = pila.altezze(o), testa = $('.testa').offsetHeight + 26, dx = $('.righe').offsetLeft + $('.righe').offsetWidth + main.offsetLeft;
  if (o >= 0) y[o] = testa + 14;
  righe.forEach((el, i) => (el.style.transform = `translateY(${Math.round(y[i] - 17)}px)`));
  if (o >= 0) {
    const capo = $('.capo', righe[o]).offsetHeight, fine = y[o ? 0 : 1] - 24;
    $('.dentro', righe[o]).style.maxHeight = `${Math.max(120, fine - y[o] - capo + 10)}px`;
  }
  vivo.righe = y.map((v, i) => (i === o ? null : [dx + 10, v]));
}
function apri(i) {
  if (pila.aperta === i || i < 0) i = -1;
  else if (pag === 'panoramica') return vai(lastre(pag)[i].va, i);
  else if (lastre(pag)[i].vuota) return;
  pila.aperta = i;
  $('.aiuto').hidden = true;
  if (i >= 0) scriviDentro(i);
  $('.indietro span').textContent = largo.matches ? PAG[pag].nome : 'Chiudi';
  posa();
  scriviTempo();
  if (i >= 0) scriviDentro(i); // adesso è visibile: la scala ha una larghezza
  ferma();
  if (!largo.matches) (i < 0 ? main : righe[i]).scrollIntoView({ block: 'start', behavior: fermo.matches ? 'auto' : 'smooth' });
}
function vai(id, lastraDa) {
  chiudiMenu();
  if (id === pag) return apri(-1);
  const stesso = PAG[id].tempo && PAG[pag].tempo?.[1] === PAG[id].tempo[1] && lastraDa !== undefined;
  const indietro = id === 'panoramica' ? PAG.panoramica.insiemi.findIndex(([, ids]) => ids.includes(pag)) : -1;
  pag = id;
  if (!stesso) momento = ADESSO;
  detta = null;
  if (id === 'piano') { rifaiPiano(); versione++; }
  pila.vai(id, lastraDa ?? (indietro >= 0 ? indietro : undefined));
  pila.aperta = -1;
  app.dataset.pag = id;
  $('.aiuto').hidden = id !== 'panoramica' || $('.aiuto').dataset.visto;
  if (id !== 'panoramica') $('.aiuto').dataset.visto = 1;
  scriviMenu();
  scrivi(true);
  suona();
  cv.setAttribute('aria-label', `${PAG[id].nome}: quattro lastre attraversate dalla luce. Le stesse cose sono scritte accanto.`);
  ferma();
  if (!largo.matches && scrollY > 4) scrollTo({ top: 0, behavior: fermo.matches ? 'auto' : 'smooth' });
}
righe.forEach((el, i) => {
  $('.capo', el).addEventListener('click', () => apri(i));
  $('.fatto', el).addEventListener('click', () => sistemata(lastre(pag)[i].chiave));
  $('.dentro', el).addEventListener('click', (e) => e.target.closest('.fatto2') && sistemata(lastre(pag)[i].chiave));
  el.addEventListener('pointerenter', () => (pila.sopra = i));
  el.addEventListener('pointerleave', () => (pila.sopra = -1));
});
$('.indietro').addEventListener('click', () => apri(-1));
$('.al-piano').addEventListener('click', () => vai('piano'));
/** Una cosa fatta: il peso cade, la luce passa, e lo sanno tutte le pagine. */
function sistemata(chiave) {
  fatti.add(chiave);
  if (chiave === 'wifi') { quale = 0; riparti(61); segnaSituazione(); }
  versione++;
  scriviMenu();
  scrivi();
  ferma();
  if (pag === 'piano' && piano.every((g) => fatti.has(g.chiave)) && daFare().length) setTimeout(() => {
    if (pag !== 'piano') return;
    apri(-1);
    rifaiPiano();
    versione++;
    pila.rifai();
    scriviTesta();
    ferma();
    if (fermo.matches || !luce) scrivi(true);
  }, fermo.matches ? 0 : 1900);
}
// Si tocca una lastra: si apre. La si ritocca, o si tocca fuori: si chiude.
let giu = null;
const punta = (e) => { const r = cv.getBoundingClientRect(); return pila.tocca(e.clientX - r.left, e.clientY - r.top); };
cv.addEventListener('pointerdown', (e) => (giu = [e.clientX, e.clientY]));
cv.addEventListener('pointerup', (e) => {
  if (!giu || Math.hypot(e.clientX - giu[0], e.clientY - giu[1]) > 10) return;
  giu = null;
  const i = punta(e);
  if (i >= 0) apri(i);
  else if (pila.aperta >= 0) apri(-1);
});
cv.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  pila.sopra = punta(e);
  cv.style.cursor = pila.sopra >= 0 || pila.aperta >= 0 ? 'pointer' : '';
});
cv.addEventListener('pointerleave', () => (pila.sopra = -1));
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (app.classList.contains('col-menu')) return chiudiMenu(true);
  if (pila.aperta >= 0) {
    const i = pila.aperta;
    apri(-1);
    $('.capo', righe[i]).focus({ preventScroll: true });
  } else if (pag !== 'panoramica') vai('panoramica');
});

// ---- Menu, interruttori, anteprima -------------------------------------------------------------------------------------
menu.addEventListener('click', (e) => { const b = e.target.closest('.voci button'); if (b) vai(b.value); });
function chiudiMenu(fuoco) {
  app.classList.remove('col-menu');
  barra.setAttribute('aria-expanded', false);
  if (fuoco) barra.focus();
}
barra.addEventListener('click', () => {
  const su = app.classList.toggle('col-menu');
  barra.setAttribute('aria-expanded', su);
  if (su) $('[aria-current]', menu)?.focus({ preventScroll: true });
});
$('.chi').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  tecnico = b.value === 'tecnico';
  for (const q of $('.chi').children) q.setAttribute('aria-pressed', q === b);
  app.classList.toggle('cliente', !tecnico);
  vivo.cliente = !tecnico;
  scrivi(true);
  ferma();
});
const rossa = $('.rossa');
rossa.addEventListener('click', () => rossa.setAttribute('aria-checked', document.documentElement.classList.toggle('di-notte')));
const situazioni = $('.situazioni');
situazioni.innerHTML = SITUAZIONI.map(([n], i) => `<button type="button" value="${i}">${n}</button>`).join('');
const segnaSituazione = () => { for (const q of situazioni.children) q.setAttribute('aria-pressed', +q.value === quale); };
segnaSituazione();
const cambia = () => { momento = ADESSO; versione++; scriviMenu(); scrivi(); ferma(); };
situazioni.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  quale = +b.value;
  fatti.delete('wifi');
  riparti(1);
  segnaSituazione();
  cambia();
});
$('.sensore').addEventListener('click', (e) => {
  sensore = !sensore;
  e.currentTarget.setAttribute('aria-checked', sensore);
  riparti(da);
  cambia();
});
// Il filo che canta: ogni risposta è una nota, più acuta se arriva prima.
const voce = $('.ascolta');
let battito = 0;
voce.addEventListener('click', () => { ascolta = !ascolta; voce.setAttribute('aria-checked', ascolta); battito = 0; if (ascolta) nota(523, 0.4, 0.08); });
const suona = () => { if (pag !== 'monitor' && ascolta) voce.click(); };
function canta() {
  const ms = [44, 34, 24, 3][battito % 4], buco = battito % 4 === 3 && battito % 44 > 36;
  nota(buco ? 82 : 1180 / (1 + ms / 22), buco ? 0.9 : 0.55, buco ? 0.1 : 0.05, buco ? 'sawtooth' : 'triangle');
  battito++;
}

// ---- Le 32 idee: dove sono finite ---------------------------------------------------------------------------------------
const POSTI = { chi: '.chi', menu: '.menu', tempo: '.tempo', rossa: '.rossa' };
const doveSta = ([, , p, i]) => (!p ? 'in ogni pagina' : i === null ? PAG[p].nome : `${PAG[p].nome}, ${lastre(p)[i].nome || 'prima lastra'}`);
$('.idee ol').innerHTML = IDEE.map((q) => `<li value="${q[0]}"><button type="button" data-n="${q[0]}"><b>${q[1]}</b><span>${q[4]}</span><small>${doveSta(q)}</small></button></li>`).join('');
$('.idee ol').addEventListener('click', (e) => {
  const li = e.target.closest('li');
  if (!li) return;
  const [, , p, i] = IDEE[li.value - 1];
  scrollTo({ top: 0, behavior: 'auto' });
  if (p) {
    if (pag !== p) vai(p);
    else if (pila.aperta >= 0) apri(-1);
    if (typeof i === 'number') setTimeout(() => pag === p && pila.aperta !== i && apri(i), fermo.matches || !luce ? 0 : 1250);
    return;
  }
  const el = $(POSTI[i]);
  if (!largo.matches && (i === 'menu' || i === 'rossa')) barra.click();
  el.classList.remove('guarda');
  void el.offsetWidth;
  el.classList.add('guarda');
});

// ---- Il giro -----------------------------------------------------------------------------------------------------------
let prima = 0, resto = 0, visto = true, ultimo = 0;
new IntersectionObserver(([e]) => (visto = e.isIntersecting)).observe($('.palco'));
function giro(t) {
  const dt = Math.min(0.05, (t - prima) / 1000 || 0.016);
  prima = t;
  resto += dt;
  if (resto > 1) {
    resto = 0;
    if (momento === ADESSO || pag !== 'wifi') {
      prossima();
      if (pag === 'wifi') { scrivi(); ferma(); }
    }
  }
  if (ascolta && (ultimo += dt) > 0.3) { ultimo = 0; canta(); }
  if (visto && !fermo.matches) disegna(dt);
  requestAnimationFrame(giro);
}
addEventListener('resize', () => { scrivi(); ferma(); });
largo.addEventListener('change', () => { chiudiMenu(); scrivi(); });
rifaiPiano();
if (F) { F.lato = largo.matches ? 1 : 0; F.misura(); }
app.dataset.pag = pag;
pila.vai(pag);
scriviMenu();
scrivi(true);
ferma();
document.fonts?.ready.then(() => { scrivi(); ferma(); });
requestAnimationFrame(giro);
window.polaris = { passo: disegna, vai, apri, sposta, sistemata, pila, F, stato: () => ({ pag, aperta: pila.aperta, momento, fatti: [...fatti] }) };
