/* STARNET Launcher - interfaccia. Nessuna libreria esterna: tutto gira dalla penna. */
'use strict';
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const ridotto = matchMedia('(prefers-reduced-motion: reduce)');
  const nf1 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const nf0 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 });
  const dataFmt = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  // ---------------------------------------------------------------- chiave di accesso (dall'indirizzo aperto da STARNET.exe)
  let chiave = '';
  const mh = location.hash.match(/k=([0-9a-f]{16,128})/i);
  if (mh) {
    chiave = mh[1];
    try { sessionStorage.setItem('starnet-k', chiave); } catch (e) { /* nessun salvataggio */ }
    history.replaceState(null, '', location.pathname);
  } else {
    try { chiave = sessionStorage.getItem('starnet-k') || ''; } catch (e) { chiave = ''; }
  }

  const S = {
    dati: null, vista: 'programmi', q: '', scheda: null, lavoro: null,
    sel: null, ultimoFocus: null, catAttiva: null
  };

  // ---------------------------------------------------------------- strumenti DOM
  function h(tag, props, ...figli) {
    const e = document.createElement(tag);
    if (props) {
      for (const k of Object.keys(props)) {
        const v = props[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (const f of figli.flat()) {
      if (f === null || f === undefined || f === false) continue;
      e.append(f.nodeType ? f : document.createTextNode(String(f)));
    }
    return e;
  }

  function ic(id, cls) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('class', 'ic' + (cls ? ' ' + cls : ''));
    s.setAttribute('aria-hidden', 'true');
    const u = document.createElementNS(NS, 'use');
    u.setAttribute('href', '#' + (id.includes('-') ? id : 'i-' + id));
    s.append(u);
    return s;
  }

  function dim(b) {
    if (b === null || b === undefined || isNaN(b)) return '';
    if (b >= 1073741824) return nf1.format(b / 1073741824) + ' GB';
    if (b >= 1048576) return nf0.format(b / 1048576) + ' MB';
    return nf0.format(Math.max(1, b / 1024)) + ' KB';
  }

  function quando(s) {
    if (!s) return '';
    const d = new Date(s.replace(' ', 'T'));
    return isNaN(d) ? s : dataFmt.format(d);
  }

  function norm(s) {
    return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  }

  // ---------------------------------------------------------------- comunicazione con STARNET.exe
  async function api(percorso, corpo) {
    const opt = { method: corpo === undefined ? 'GET' : 'POST', headers: { 'X-Starnet': chiave }, cache: 'no-store' };
    if (corpo !== undefined) {
      opt.headers['Content-Type'] = 'application/json';
      opt.body = JSON.stringify(corpo);
    }
    const r = await fetch(percorso, opt);
    let j = null;
    try { j = await r.json(); } catch (e) { j = null; }
    if (!r.ok && !(j && j.errore)) throw new Error('risposta ' + r.status);
    return j;
  }

  async function carica() {
    try {
      const d = await api('/api/stato');
      if (!d || d.ok === false) throw new Error((d && d.errore) || 'stato non disponibile');
      S.dati = d;
      if (d.lavoro) S.lavoro = d.lavoro;
      disegna();
    } catch (e) {
      avviso('Non riesco a leggere lo stato della penna: ' + e.message, 'errore');
    }
  }

  function eventi() {
    const es = new EventSource('/api/eventi?k=' + encodeURIComponent(chiave));
    let timer = null;
    es.addEventListener('ciao', () => {
      clearTimeout(timer); timer = null;
      $('#spento').hidden = true;
    });
    es.addEventListener('lavoro', ev => {
      try { S.lavoro = JSON.parse(ev.data); } catch (e) { return; }
      aggiornaLavoro();
    });
    es.addEventListener('stato', () => carica());
    es.onerror = () => {
      if (!timer) timer = setTimeout(() => { $('#spento').hidden = false; }, 4000);
    };
  }

  // ---------------------------------------------------------------- modello: catalogo + programmi presenti sulla penna
  function modello() {
    const d = S.dati;
    const cat = d.catalogo || {};
    const categorie = (cat.categorie || []).slice();
    const presenti = new Map((d.app || []).map(a => [a.id.toLowerCase(), a]));
    const noti = new Set();
    const voci = [];
    for (const p of cat.programmi || []) {
      noti.add(p.id.toLowerCase());
      voci.push({ id: p.id, p, a: presenti.get(p.id.toLowerCase()) || null, cat: p.categoria });
    }
    const altri = (d.app || []).filter(a => !noti.has(a.id.toLowerCase()));
    for (const a of altri) voci.push({ id: a.id, p: null, a, cat: 'altri' });
    if (altri.length) categorie.push({ id: 'altri', nome: 'Altri programmi', icona: 'altri', colore: '#a8bedb', descr: 'Sulla penna, ma non nel catalogo del launcher' });
    voci.forEach((v, i) => { v.ord = i; });
    return { categorie, voci };
  }

  const nome = v => (v.p && v.p.nome) || (v.a && v.a.nome.replace(/ Portable$/i, '')) || v.id;
  const breve = v => (v.p && v.p.breve) || (v.a && v.a.descrizionePA) || '';
  const pronto = v => !!(v.a && v.a.pronta);
  const adminDi = v => (v.a && v.a.admin) || (v.p && v.p.admin) || null;

  const daGithub = v => !!(v.p && v.p.fonte === 'github');

  function corrisponde(v, q) {
    const testo = norm([nome(v), breve(v), v.p && v.p.slogan, v.p && v.p.cosa, v.p && (v.p.serve || []).join(' '), v.p && v.p.parole, v.a && v.a.descrizionePA].join(' '));
    return q.split(/\s+/).every(t => testo.includes(t));
  }

  // ---------------------------------------------------------------- esagono con l'icona del programma
  const PUNTI = '50,3.5 96.5,30.4 96.5,85.1 50,112 3.5,85.1 3.5,30.4';
  function esagono(v, opz) {
    opz = opz || {};
    const w = h('span', { class: 'hex' });
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 100 115.5');
    s.setAttribute('aria-hidden', 'true');
    for (const [tag, cls, attr] of [['polygon', 'hx-fondo', 'points'], ['polygon', 'hx-linea', 'points'], ['polyline', 'hx-faccia', 'points']]) {
      const e = document.createElementNS(NS, tag);
      e.setAttribute('class', cls);
      e.setAttribute(attr, cls === 'hx-faccia' ? '50,3.5 96.5,30.4 96.5,55' : PUNTI);
      s.append(e);
    }
    w.append(s);
    if (opz.icona) w.append(ic(opz.icona));
    else if (opz.nodo) w.append(opz.nodo);
    else if (v && v.p && v.p.marchio) w.append(logoMini());   // programmi STARNET: il marchio, anche prima dell'installazione
    else if (v && v.a && v.a.icona) {
      const img = h('img', { src: '/api/icona?id=' + encodeURIComponent(v.a.id) + '&s=128', alt: '', decoding: 'async' });
      img.addEventListener('error', () => img.replaceWith(sigla(v)));
      w.append(img);
    } else if (v) w.append(sigla(v));
    if (v && v.a && adminDi(v) === 'richiesto' && !opz.senzaAdmin) {
      w.append(h('span', { class: 'admin', title: 'Chiede i permessi di amministratore' }, ic('admin')));
    }
    return w;
  }

  function sigla(v) {
    const n = nome(v).replace(/[^A-Za-z0-9+ ]/g, ' ').trim();
    const parti = n.split(/\s+/);
    const t = parti.length > 1 ? parti[0][0] + parti[1][0] : n.slice(0, 2);
    return h('span', { class: 'sigla', text: t.toUpperCase() });
  }

  // ---------------------------------------------------------------- disegno generale
  function disegna() {
    disegnaPenna();
    disegnaBinario();
    const m = $('#vista');
    const scroll = S.vista === 'programmi' ? m.scrollTop : 0;
    m.replaceChildren();
    if (S.vista === 'avvio') vistaAvvio(m);
    else if (S.vista === 'copie') vistaCopie(m);
    else if (S.vista === 'installa') vistaInstalla(m);
    else vistaProgrammi(m);
    m.scrollTop = scroll;
    if (S.scheda) disegnaScheda();
    $('#versione').textContent = 'STARNET Launcher ' + (S.dati.versione || '');
    $('#apri-guida').hidden = !S.dati.guida;
  }

  function disegnaPenna() {
    const p = S.dati.penna || {};
    const box = $('#penna');
    box.replaceChildren();
    if (p.errore || !p.totale) {
      box.append(h('span', { class: 'p-nome', text: 'Spazio della penna non disponibile' }));
      return;
    }
    const usato = Math.max(0, p.totale - p.libero);
    const perc = Math.min(100, usato / p.totale * 100);
    box.title = [p.etichetta, p.fs].filter(Boolean).join(', ');
    box.append(
      h('span', { class: 'p-unita', text: p.unita && /^[A-Z]:$/i.test(p.unita) ? p.unita.toUpperCase() : '' }),
      h('span', { class: 'p-info' },
        h('span', { class: 'p-nome', text: p.etichetta ? 'Penna ' + p.etichetta : 'Penna' }),
        h('span', { class: 'p-barra', role: 'img', 'aria-label': 'Spazio usato ' + nf0.format(perc) + '%' },
          h('span', { class: 'p-pieno' + (perc > 90 ? ' quasi' : ''), style: 'width:' + perc.toFixed(1) + '%' })),
        h('span', { class: 'p-libero', text: dim(p.libero) + ' liberi su ' + dim(p.totale) }))
    );
  }

  function contaMancanti() {
    const M = modello();
    let n = M.voci.filter(v => v.p && (!v.a || !v.a.pronta)).length;
    const L = S.lavoro;
    if (L && L.tipo === 'controllo' && !L.attivo) {
      n = (L.voci || []).filter(x => x.stato === 'mancante' || x.stato === 'aggiornabile' || x.stato === 'guasto').length;
    }
    return n;
  }

  function disegnaBinario() {
    const M = modello();
    const ul = $('#categorie');
    ul.replaceChildren();
    const tutte = h('li', null, h('button', { type: 'button', class: 'voce', 'data-cat': '', title: 'Tutti i programmi', onclick: () => vaiCategoria(null) },
      ic('i-tutti'), h('span', { class: 'etichetta', text: 'Tutti' }), h('span', { class: 'conta', text: M.voci.length })));
    ul.append(tutte);
    for (const c of M.categorie) {
      const n = M.voci.filter(v => v.cat === c.id).length;
      if (!n) continue;
      ul.append(h('li', null, h('button', {
        type: 'button', class: 'voce', 'data-cat': c.id, title: c.nome, onclick: () => vaiCategoria(c.id)
      }, ic('c-' + (c.icona || 'altri')), h('span', { class: 'etichetta', text: c.nome }), h('span', { class: 'conta', text: n }))));
    }
    $('#conta-avvio').textContent = (S.dati.iso || []).length || '';
    $('#conta-copie').textContent = (S.dati.copie || []).length || '';
    const mancanti = contaMancanti();
    const ci = $('#conta-installa');
    ci.textContent = mancanti || '';
    ci.className = 'conta' + (mancanti ? ' segnale' : '');
    ci.title = mancanti ? mancanti + ' programmi da installare o aggiornare' : '';
    evidenziaBinario();
  }

  function evidenziaBinario() {
    $$('.voce').forEach(b => {
      let att = false;
      if (b.dataset.vista) att = S.vista === b.dataset.vista;
      else if (b.hasAttribute('data-cat')) att = S.vista === 'programmi' && !S.q && (b.dataset.cat || null) === (S.catAttiva || null);
      b.classList.toggle('attiva', att);
      if (att) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
  }

  function vai(vista) {
    if (S.scheda) chiudiScheda(false);
    S.vista = vista;
    if (vista !== 'programmi') S.catAttiva = null;
    disegna();
    $('#vista').scrollTop = 0;
    $('#vista').focus({ preventScroll: true });
  }

  function vaiCategoria(id) {
    if (S.q) { S.q = ''; $('#q').value = ''; }
    if (S.vista !== 'programmi') { S.vista = 'programmi'; disegna(); }
    S.catAttiva = id;
    evidenziaBinario();
    const m = $('#vista');
    if (!id) { m.scrollTo({ top: 0, behavior: ridotto.matches ? 'auto' : 'smooth' }); return; }
    const sez = document.getElementById('cat-' + id);
    if (sez) m.scrollTo({ top: sez.offsetTop - 18, behavior: ridotto.matches ? 'auto' : 'smooth' });
  }

  // ---------------------------------------------------------------- vista: programmi
  function vistaProgrammi(m) {
    const M = modello();
    const q = norm(S.q);
    if (S.dati.erroreCatalogo) m.append(h('div', { class: 'avviso-riga' }, ic('avviso'), h('div', { text: S.dati.erroreCatalogo })));
    if (q) {
      const ris = M.voci.filter(v => corrisponde(v, q));
      const sez = h('section', { class: 'sezione' },
        h('div', { class: 'sez-testa' }, h('h1', { class: 'sez-titolo', text: ris.length ? 'Risultati per «' + S.q.trim() + '»' : 'Nessun programma per «' + S.q.trim() + '»' })));
      if (ris.length) sez.append(griglia(ris));
      else sez.append(h('p', { class: 'vuoto', text: 'Prova con un\'altra parola, ad esempio disco, rete, password, PDF o temperatura.' }));
      m.append(sez);
      return;
    }
    // in cima i programmi STARNET, in grande; poi l'invito a installare (penna vuota) e le categorie
    for (const c of M.categorie.filter(x => x.vetrina)) {
      const voci = M.voci.filter(v => v.cat === c.id);
      if (voci.length) m.append(h('section', { class: 'sezione vetrina', id: 'cat-' + c.id, 'aria-label': c.nome }, voci.map(vetrina)));
    }
    const daPA = M.voci.filter(v => v.p && !daGithub(v));
    if (daPA.length && !daPA.some(v => v.a)) m.append(benvenuto(M));
    let i = 0;
    for (const c of M.categorie.filter(x => !x.vetrina)) {
      const voci = M.voci.filter(v => v.cat === c.id);
      if (!voci.length) continue;
      m.append(h('section', { class: 'sezione', id: 'cat-' + c.id, 'aria-labelledby': 'tit-' + c.id },
        h('div', { class: 'sez-testa' },
          h('h2', { class: 'sez-titolo', id: 'tit-' + c.id }, ic('c-' + (c.icona || 'altri')), c.nome),
          h('p', { class: 'sez-descr', text: c.descr || '' })),
        griglia(voci, i)));
      i += voci.length;
    }
    osservaSezioni();
  }

  function griglia(voci, base) {
    const g = h('div', { class: 'griglia' });
    voci.forEach((v, k) => g.append(tessera(v, (base || 0) + k)));
    return g;
  }

  function tessera(v, i) {
    const ok = pronto(v);
    const t = h('div', { class: 'tessera' + (v.a ? '' : ' assente'), style: '--i:' + i, 'data-id': v.id });
    const stato = !v.a ? 'Da installare' : (!ok ? 'Da reinstallare' : null);
    t.append(h('button', {
      type: 'button', class: 't-apri',
      'aria-label': nome(v) + '. ' + breve(v) + (stato ? '. ' + stato : '') + '. Apri la scheda',
      onclick: () => apriScheda(v.id)
    },
      esagono(v),
      h('span', { class: 't-testo' },
        h('span', { class: 't-nome', text: nome(v) }),
        h('span', { class: 't-breve', text: breve(v) }),
        stato ? h('span', { class: 't-stato', text: stato }) : null)));
    if (ok) {
      t.append(h('button', {
        type: 'button', class: 't-avvia', title: 'Avvia ' + nome(v), 'aria-label': 'Avvia ' + nome(v),
        onclick: e => { e.stopPropagation(); avvia(v, false); }
      }, ic('play')));
    }
    return t;
  }

  function benvenuto(M) {
    const mancanti = M.voci.filter(v => v.p && !v.a);
    const pa = mancanti.filter(v => !daGithub(v)).length;
    const altri = mancanti.filter(daGithub).map(nome);
    const cosa = 'i ' + pa + ' programmi consigliati da PortableApps.com' + (altri.length ? ' e ' + altri.join(', ') : '');
    return h('div', { class: 'benvenuto' },
      esagono(null, { icona: 'installa' }),
      h('div', null,
        h('h2', { text: 'Mancano i programmi' }),
        h('p', { text: 'La penna è pronta: installa ' + cosa + '. Servono una connessione a internet e circa 2 GB liberi; di solito bastano pochi minuti.' })),
      h('button', { type: 'button', class: 'btn btn-primario', onclick: () => installa(mancanti.map(v => v.id)) },
        ic('scarica'), 'Installa i programmi'));
  }

  // ---------------------------------------------------------------- vetrina: i programmi STARNET, in grande
  function aggiornamentoDi(v) {
    const L = S.lavoro;
    if (!L || L.tipo !== 'controllo' || L.attivo) return null;
    const x = (L.voci || []).find(y => y.id.toLowerCase() === v.id.toLowerCase());
    return x && x.stato === 'aggiornabile' ? (x.disp || '') : null;
  }

  function vetrina(v) {
    const p = v.p || {};
    const a = v.a;
    const ok = pronto(v);
    const nuova = ok ? aggiornamentoDi(v) : null;
    const parti = nome(v).split(' ');
    const titolo = parti[0] === 'STARNET' && parti.length > 1
      ? [h('span', { class: 'e-marca', text: 'STARNET' }), ' ', h('span', { class: 'e-prodotto', text: parti.slice(1).join(' ') })]
      : [h('span', { class: 'e-prodotto', text: nome(v) })];
    const azioni = h('div', { class: 'e-azioni' });
    if (ok) {
      azioni.append(h('button', { type: 'button', class: 'btn btn-primario', onclick: () => avvia(v, false) }, ic('play'), 'Avvia'));
      if (adminDi(v) !== 'richiesto') {
        azioni.append(h('button', { type: 'button', class: 'btn', title: p.admin_nota || 'Windows chiederà il permesso', onclick: () => avvia(v, true) }, ic('admin'), 'Avvia come amministratore'));
      }
      if (nuova !== null) azioni.append(h('button', { type: 'button', class: 'btn', onclick: () => installa([v.id]) }, ic('scarica'), nuova ? 'Aggiorna alla ' + nuova : 'Aggiorna'));
    } else if (v.p) {
      azioni.append(h('button', { type: 'button', class: 'btn btn-primario', onclick: () => installa([v.id]) }, ic('scarica'), a ? 'Reinstalla' : 'Installa'));
    }
    let stato;
    if (ok) stato = 'Versione ' + (a.versione || 'non indicata') + ' sulla penna.' + (nuova ? ' È disponibile la ' + nuova + '.' : '');
    else if (a) stato = 'Il programma non è completo sulla penna: reinstallalo.';
    else stato = 'Non ancora sulla penna.' + (daGithub(v) ? ' Si scarica dalle release su GitHub' +
      (p.riserva && p.riserva.dim ? ', circa ' + p.riserva.dim.replace(' ', String.fromCharCode(160)) : '') + '.' : '');
    return h('article', { class: 'eroe' + (a ? '' : ' assente'), 'data-id': v.id, 'aria-labelledby': 'eroe-' + v.id },
      esagono(v, { senzaAdmin: true }),
      h('div', { class: 'e-testo' },
        h('h2', { class: 'e-nome', id: 'eroe-' + v.id }, titolo),
        p.slogan ? h('p', { class: 'e-slogan', text: p.slogan }) : null,
        azioni,
        h('p', { class: 'e-stato' + (nuova ? ' nuova' : '') }, stato + ' ',
          h('button', { type: 'button', class: 'link', onclick: () => apriScheda(v.id) }, 'Apri la scheda'))),
      p.serve && p.serve.length ? h('ul', { class: 'e-serve', 'aria-label': 'A cosa serve' }, p.serve.map(s => h('li', { text: s }))) : null);
  }

  let osservatore = null;
  function osservaSezioni() {
    if (osservatore) osservatore.disconnect();
    if (!('IntersectionObserver' in window)) return;
    const m = $('#vista');
    osservatore = new IntersectionObserver(voci => {
      if (S.q || S.vista !== 'programmi') return;
      const vis = voci.filter(x => x.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (!vis.length) return;
      const id = vis[0].target.id.replace(/^cat-/, '');
      const primo = $('.sezione', m);
      S.catAttiva = (m.scrollTop < 30 || (primo && primo.id === vis[0].target.id && m.scrollTop < 60)) ? null : id;
      evidenziaBinario();
    }, { root: m, rootMargin: '0px 0px -65% 0px', threshold: 0 });
    $$('.sezione[id^="cat-"]', m).forEach(s => osservatore.observe(s));
  }

  // ---------------------------------------------------------------- scheda del programma
  function apriScheda(id) {
    S.ultimoFocus = document.activeElement;
    S.scheda = id;
    disegnaScheda();
    const sc = $('#scheda');
    sc.hidden = false;
    $('#velo').hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => sc.classList.add('aperta')));
    const primo = $('.btn-primario', sc) || $('.sch-chiudi', sc);
    if (primo) primo.focus({ preventScroll: true });
  }

  function chiudiScheda(ripristina) {
    const sc = $('#scheda');
    S.scheda = null;
    sc.classList.remove('aperta');
    $('#velo').hidden = true;
    const fine = () => { if (!S.scheda) sc.hidden = true; };
    if (ridotto.matches) fine(); else setTimeout(fine, 240);
    if (ripristina !== false && S.ultimoFocus && document.contains(S.ultimoFocus)) S.ultimoFocus.focus({ preventScroll: true });
  }

  function disegnaScheda() {
    const M = modello();
    const v = M.voci.find(x => x.id === S.scheda);
    const sc = $('#scheda');
    if (!v) { chiudiScheda(false); return; }
    const c = M.categorie.find(x => x.id === v.cat);
    const p = v.p || {};
    const a = v.a;
    const ok = pronto(v);
    const adm = adminDi(v);
    const azioni = h('div', { class: 'sch-azioni' });
    if (ok) {
      azioni.append(h('button', { type: 'button', class: 'btn btn-primario', onclick: () => avvia(v, false) }, ic('play'), 'Avvia'));
      if (adm !== 'richiesto') {
        azioni.append(h('button', { type: 'button', class: 'btn', onclick: () => avvia(v, true), title: 'Windows chiederà il permesso' }, ic('admin'), 'Avvia come amministratore'));
      }
      azioni.append(h('button', { type: 'button', class: 'btn', onclick: () => apri('app', a.id) }, ic('cartella'), 'Apri la cartella'));
    } else if (v.p) {
      azioni.append(h('button', { type: 'button', class: 'btn btn-primario', onclick: () => installa([v.id]) }, ic('scarica'), a ? 'Reinstalla' : 'Installa'));
    }
    const corpo = h('div', { class: 'sch-scorri' },
      h('div', { class: 'sch-testa' },
        esagono(v, { senzaAdmin: true }),
        h('div', null,
          h('h2', { class: 'sch-titolo', id: 'scheda-titolo', text: nome(v) }),
          h('p', { class: 'sch-cat', text: p.slogan || (c ? c.nome : '') }),
          h('p', { class: 'sch-ver', text: a ? 'Versione ' + (a.versione || 'non indicata') : 'Non ancora sulla penna' }))),
      azioni,
      ok && adm === 'richiesto' ? h('p', { class: 'sch-admin' }, ic('admin'), 'Windows chiederà il permesso di amministratore.') : null,
      ok && adm === 'consigliato' ? h('p', { class: 'sch-admin' }, ic('admin'), p.admin_nota || 'Come amministratore vede anche i dati di sistema e degli altri utenti.') : null,
      a && !ok ? h('p', { class: 'sch-admin' }, ic('avviso'), 'Il programma non è completo sulla penna: reinstallalo.') : null,
      p.cosa ? h('section', { class: 'sch-blocco' }, h('h3', { text: 'Cosa fa' }), h('p', { text: p.cosa })) : null,
      p.serve && p.serve.length ? h('section', { class: 'sch-blocco' }, h('h3', { text: 'A cosa serve' }), h('ul', null, p.serve.map(s => h('li', { text: s })))) : null,
      p.nota ? h('aside', { class: 'sch-nota' }, ic('info'), h('div', null, h('h3', { text: 'Da sapere' }), h('p', { text: p.nota }))) : null,
      !v.p && a && a.descrizionePA ? h('section', { class: 'sch-blocco' }, h('h3', { text: 'Descrizione (in inglese, dal pacchetto)' }), h('p', { text: a.descrizionePA })) : null,
      h('div', { class: 'sch-piede' },
        p.licenza ? h('span', { text: 'Licenza: ' + licenza(p.licenza) }) : (a && a.editore ? h('span', { text: a.editore }) : null),
        v.p ? h('button', { type: 'button', class: 'link', onclick: () => apri('web', v.id) }, ic('web'), daGithub(v) ? 'Versioni su GitHub' : 'Pagina su PortableApps.com') : null));
    sc.replaceChildren(
      h('button', { type: 'button', class: 'sch-chiudi', 'aria-label': 'Chiudi la scheda', onclick: () => chiudiScheda() }, ic('chiudi')),
      corpo);
  }

  function licenza(l) {
    return l.replace('Freeware (Personal and business use)', 'gratuito anche per uso aziendale')
      .replace(/^Freeware$/, 'gratuito')
      .replace(/^Open Source \((.+)\)$/, 'open source ($1)')
      .replace(' under the Mozilla EULA', '');
  }

  // ---------------------------------------------------------------- azioni
  async function avvia(v, admin) {
    try {
      const r = await api('/api/avvia', { id: v.a.id, n: 0, admin: !!admin });
      if (r && r.ok) avviso(nome(v) + (admin ? ' avviato come amministratore' : ' avviato'), 'ok');
      else avviso((r && r.errore) || 'Avvio non riuscito', 'errore');
    } catch (e) { avviso('Avvio non riuscito: ' + e.message, 'errore'); }
  }

  async function apri(cosa, id) {
    try {
      const r = await api('/api/apri', { cosa, id: id || '' });
      if (!r || !r.ok) avviso((r && r.errore) || 'Operazione non riuscita', 'errore');
    } catch (e) { avviso('Operazione non riuscita: ' + e.message, 'errore'); }
  }

  async function installa(ids) {
    if (!ids.length) { avviso('Nessun programma selezionato.', 'errore'); return; }
    try {
      const r = await api('/api/aggiorna/installa', { ids });
      if (!r || !r.ok) { avviso((r && r.errore) || 'Installazione non avviata', 'errore'); return; }
      S.sel = new Set(ids);
      vai('installa');
    } catch (e) { avviso('Installazione non avviata: ' + e.message, 'errore'); }
  }

  async function controlla() {
    try {
      const r = await api('/api/aggiorna/controlla', {});
      if (!r || !r.ok) avviso((r && r.errore) || 'Controllo non avviato', 'errore');
    } catch (e) { avviso('Controllo non avviato: ' + e.message, 'errore'); }
  }

  async function annulla() {
    try { await api('/api/aggiorna/annulla', {}); } catch (e) { avviso(e.message, 'errore'); }
  }

  function avviso(testo, tipo) {
    const box = $('#avvisi');
    const a = h('div', { class: 'avviso ' + (tipo || '') }, ic(tipo === 'errore' ? 'avviso' : tipo === 'ok' ? 'ok' : 'info'), h('span', { text: testo }));
    box.append(a);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => { a.classList.add('esce'); setTimeout(() => a.remove(), 320); }, tipo === 'errore' ? 7000 : 3200);
  }

  // ---------------------------------------------------------------- vista: installa e aggiorna
  const STATI = {
    attesa: ['In coda', 'neutro'], controllo: ['Controllo', 'lavoro'], mancante: ['Da installare', 'avviso'],
    aggiornabile: ['Aggiornamento disponibile', 'avviso'], guasto: ['Da reinstallare', 'errore'],
    aggiornato: ['Aggiornato', 'ok'], errore: ['Errore', 'errore'], preparo: ['Preparo', 'lavoro'],
    scarico: ['Scarico', 'lavoro'], installo: ['Installo', 'lavoro'], fatto: ['Installato', 'ok'],
    annullato: ['Annullato', 'neutro'], presente: ['Sulla penna', 'ok'], sconosciuto: ['Non verificato', 'neutro']
  };

  function vociLavoro() {
    const m = new Map();
    const L = S.lavoro;
    if (L && L.voci) for (const x of L.voci) m.set(x.id.toLowerCase(), x);
    return m;
  }

  function statoRiga(v, lv) {
    if (lv) return lv.stato;
    if (!v.a) return 'mancante';
    if (!v.a.pronta) return 'guasto';
    return 'presente';
  }

  function vistaInstalla(m) {
    const M = modello();
    const voci = M.voci.filter(v => v.p);
    const L = S.lavoro;
    const attivo = !!(L && L.attivo);
    const lv = vociLavoro();
    if (!S.sel) {
      S.sel = new Set(voci.filter(v => ['mancante', 'aggiornabile', 'guasto'].includes(statoRiga(v, lv.get(v.id.toLowerCase())))).map(v => v.id));
    }
    const presenti = voci.filter(v => v.a).length;
    const gh = voci.filter(daGithub).map(nome);
    const fonti = gh.length ? 'I programmi consigliati arrivano da PortableApps.com, ' + gh.join(' e ') + ' dalle sue release ufficiali su GitHub. '
                            : 'I programmi consigliati arrivano da PortableApps.com. ';
    m.append(
      h('h1', { class: 'titolo-vista', text: 'Installa e aggiorna' }),
      h('p', { class: 'intro', text: fonti + 'Il launcher li scarica, controlla che ognuno corrisponda all\'impronta SHA-256 pubblicata e li installa nella cartella PortableApps della penna. Le impostazioni dei programmi restano anche dopo un aggiornamento.' }),
      h('p', { class: 'sintesi', id: 'ins-sintesi', text: 'Sulla penna ci sono ' + presenti + ' dei ' + voci.length + ' programmi consigliati.' }),
      h('p', { class: 'esito', id: 'ins-esito' }),
      h('div', { class: 'comandi' },
        h('button', { type: 'button', class: 'btn', id: 'ins-controlla', onclick: controlla }, ic('ricarica'), 'Controlla gli aggiornamenti'),
        h('button', { type: 'button', class: 'btn btn-primario', id: 'ins-via', onclick: () => installa(voci.filter(v => S.sel.has(v.id)).map(v => v.id)) }, ic('scarica'), h('span', { id: 'ins-via-testo' })),
        h('button', { type: 'button', class: 'btn btn-pericolo', id: 'ins-annulla', onclick: annulla, hidden: !attivo }, ic('chiudi'), 'Annulla')));
    const elenco = h('div', { class: 'elenco', role: 'table', 'aria-label': 'Programmi consigliati' },
      h('div', { class: 'riga intestazione', role: 'row' },
        h('span', { role: 'columnheader' }, h('input', { type: 'checkbox', class: 'spunta', id: 'sel-tutti', 'aria-label': 'Seleziona tutti', onchange: e => selezionaTutti(e.target.checked, voci) })),
        h('span', { role: 'columnheader' }), h('span', { role: 'columnheader', text: 'Programma' }),
        h('span', { role: 'columnheader', text: 'Sulla penna' }), h('span', { role: 'columnheader', text: 'Disponibile' }),
        h('span', { role: 'columnheader', class: 'r-dim', text: 'Download' }), h('span', { role: 'columnheader', text: 'Stato' })));
    for (const v of voci) elenco.append(rigaInstalla(v));
    m.append(elenco,
      h('p', { class: 'nota-piede', text: 'I pacchetti vengono scaricati nella cartella temporanea del PC e cancellati dopo l\'installazione. Alcuni programmi (Process Explorer, Process Monitor, Autoruns, TCPView, Trellix Stinger) durante l\'installazione scaricano il file del produttore, anch\'esso verificato con la sua impronta.' +
        (gh.length ? ' Negli aggiornamenti di STARNET Polaris resta anche il kit per i PC senza Internet (cartella strumenti-scaricati).' : '') }));
    aggiornaLavoro();
  }

  function rigaInstalla(v) {
    return h('div', { class: 'riga', role: 'row', 'data-id': v.id },
      h('span', { role: 'cell' }, h('input', {
        type: 'checkbox', class: 'spunta', 'aria-label': 'Seleziona ' + nome(v), checked: S.sel.has(v.id),
        onchange: e => { if (e.target.checked) S.sel.add(v.id); else S.sel.delete(v.id); aggiornaComandi(); }
      })),
      h('span', { role: 'cell' }, esagono(v, { senzaAdmin: true })),
      h('span', { role: 'cell', class: 'r-nome' }, nome(v), h('small', { text: breve(v) })),
      h('span', { role: 'cell', class: 'r-ver r-inst', text: v.a ? v.a.versione : '—' }),
      h('span', { role: 'cell', class: 'r-ver r-disp', text: '' }),
      h('span', { role: 'cell', class: 'r-dim', text: '' }),
      h('span', { role: 'cell', class: 'r-stato' }));
  }

  function selezionaTutti(on, voci) {
    S.sel = new Set(on ? voci.map(v => v.id) : []);
    $$('.riga[data-id] .spunta').forEach(c => { c.checked = on; });
    aggiornaComandi();
  }

  function aggiornaComandi() {
    const L = S.lavoro;
    const attivo = !!(L && L.attivo);
    const via = $('#ins-via');
    if (!via) return;
    const n = S.sel ? S.sel.size : 0;
    $('#ins-via-testo').textContent = attivo ? (L.tipo === 'controllo' ? 'Controllo in corso' : 'Installazione in corso')
      : n === 0 ? 'Seleziona i programmi da installare' : n === 1 ? 'Installa 1 programma' : 'Installa ' + n + ' programmi';
    via.disabled = attivo || n === 0;
    $('#ins-controlla').disabled = attivo;
    $('#ins-annulla').hidden = !attivo;
    $$('.riga[data-id] .spunta').forEach(c => { c.disabled = attivo; });
    const tutti = $('#sel-tutti');
    if (tutti) {
      const tot = $$('.riga[data-id]').length;
      tutti.checked = n > 0 && n === tot;
      tutti.indeterminate = n > 0 && n < tot;
      tutti.disabled = attivo;
    }
  }

  let eraAttivo = false;
  function aggiornaLavoro() {
    const L = S.lavoro;
    const attivo = !!(L && L.attivo);
    if (S.dati) {
      const ci = $('#conta-installa');
      const n = contaMancanti();
      if (ci) { ci.textContent = n || ''; ci.className = 'conta' + (n ? ' segnale' : ''); }
    }
    if (L && !attivo && eraAttivo) {
      // dopo un'installazione restano selezionati solo i programmi da rifare, non quelli appena installati
      const da = L.tipo === 'controllo' ? ['mancante', 'aggiornabile', 'guasto'] : ['errore', 'annullato'];
      S.sel = new Set((L.voci || []).filter(x => da.includes(x.stato)).map(x => x.id));
      $$('.riga[data-id] .spunta').forEach(c => { c.checked = S.sel.has(c.closest('.riga').dataset.id); });
      if (L.tipo === 'controllo' && S.vista === 'programmi' && S.dati) { eraAttivo = attivo; disegna(); return; }   // la vetrina mostra la nuova versione
    }
    eraAttivo = attivo;
    if (S.vista !== 'installa' || !S.dati) return;
    const lv = vociLavoro();
    const M = modello();
    for (const riga of $$('.riga[data-id]')) {
      const v = M.voci.find(x => x.id === riga.dataset.id);
      if (!v) continue;
      const x = lv.get(v.id.toLowerCase());
      const st = statoRiga(v, x);
      const def = STATI[st] || [st, 'neutro'];
      const cella = $('.r-stato', riga);
      let etichetta = def[0];
      if (st === 'scarico' && x && x.perc >= 0) etichetta += ' ' + x.perc + '%';
      const pill = h('span', { class: 'stato st-' + def[1] }, def[1] === 'ok' ? ic('ok') : null, etichetta);
      const figli = [pill];
      if (x && (st === 'scarico' || st === 'installo' || st === 'preparo')) {
        const b = h('span', { class: 'barra-prog' + (st === 'scarico' && x.perc >= 0 ? '' : ' indet') }, h('span'));
        if (st === 'scarico' && x.perc >= 0) b.firstChild.style.width = x.perc + '%';
        figli.push(b);
      }
      if (x && x.msg && (st === 'errore' || st === 'sconosciuto' || st === 'scarico' || st === 'installo' || st === 'preparo' || x.riserva)) {
        figli.push(h('span', { class: 'r-msg' + (st === 'errore' ? ' errore' : ''), title: x.msg, text: x.msg }));
      }
      cella.replaceChildren(...figli);
      if (x && x.inst) $('.r-inst', riga).textContent = x.inst;
      const verificato = st !== 'sconosciuto';   // senza il sito la versione del catalogo non e' "disponibile"
      $('.r-disp', riga).textContent = x && x.disp && verificato ? x.disp : '';
      $('.r-dim', riga).textContent = x && x.dim && verificato ? x.dim.replace('MB', ' MB').replace('GB', ' GB').replace('  ', ' ') : '';
    }
    const sintesi = $('#ins-sintesi');
    if (sintesi) {
      const cat = M.voci.filter(v => v.p);
      const presenti = cat.filter(v => (v.a && v.a.pronta) || (lv.get(v.id.toLowerCase()) || {}).stato === 'fatto').length;
      sintesi.textContent = 'Sulla penna ci sono ' + presenti + ' dei ' + cat.length + ' programmi consigliati.';
    }
    const esito = $('#ins-esito');
    if (esito) {
      if (!L) esito.textContent = 'Usa «Controlla gli aggiornamenti» per confrontare le versioni con quelle pubblicate.';
      else if (attivo) {
        const vv = L.voci || [];
        const fatti = vv.filter(x => !['attesa', 'controllo', 'preparo', 'scarico', 'installo'].includes(x.stato)).length;
        const ora = vv.find(x => ['preparo', 'scarico', 'installo'].includes(x.stato));
        let dettaglio = '';
        if (ora) dettaglio = '. Ora: ' + ora.nome + (ora.stato === 'scarico' ? ', download' + (ora.perc >= 0 ? ' ' + ora.perc + '%' : '') : ora.stato === 'installo' ? ', installazione' : '');
        esito.textContent = (L.tipo === 'controllo' ? 'Controllo in corso: ' : 'Installazione in corso: ') + fatti + ' di ' + vv.length + dettaglio + (L.annullato ? ' (annullamento in corso)' : '');
      } else esito.textContent = L.esito || '';
    }
    aggiornaComandi();
  }

  // ---------------------------------------------------------------- vista: avvio da USB
  function vistaAvvio(m) {
    const iso = S.dati.iso || [];
    const lista = h('div');
    const sd = iso.filter(x => x.salvadati);
    const altre = iso.filter(x => !x.salvadati);
    for (const x of sd) {
      lista.append(h('div', { class: 'iso speciale' },
        esagono(null, { nodo: logoMini() }),
        h('div', { class: 'iso-testo' },
          h('div', { class: 'iso-nome', text: 'SalvaDati' }),
          h('p', { text: 'Copia in pochi clic le cartelle dell\'utente (Desktop, Documenti, Download, Immagini, Video, Musica, OneDrive) su questa penna, anche quando Windows non si avvia. Il disco del PC viene solo letto, mai modificato.' }),
          h('div', { class: 'iso-info', text: dove(x) + ', ' + dim(x.dim) })),
        h('button', { type: 'button', class: 'btn', onclick: () => apri('iso', x.perc) }, ic('cartella'), 'Mostra il file')));
    }
    for (const x of altre) {
      lista.append(h('div', { class: 'iso' },
        esagono(null, { icona: 'avvio' }),
        h('div', { class: 'iso-testo' }, h('div', { class: 'iso-nome', text: x.nome }), h('div', { class: 'iso-info', text: dove(x) + ', ' + dim(x.dim) })),
        h('button', { type: 'button', class: 'btn btn-tenue', onclick: () => apri('iso', x.perc) }, ic('cartella'), 'Mostra il file')));
    }
    if (!iso.length) {
      lista.append(h('div', { class: 'avviso-riga' }, ic('info'), h('div', null,
        'Sulla penna non ci sono ancora sistemi avviabili. Copia nella penna i file .iso (ad esempio SalvaDati.iso): Ventoy li mostrerà all\'accensione del PC. ',
        h('button', { type: 'button', class: 'link', onclick: () => apri('penna') }, 'Apri la penna'))));
    }
    const tasti = [['Dell', 'F12'], ['HP', 'F9'], ['Lenovo', 'F12'], ['Asus', 'F8 o Esc'], ['Acer', 'F12'], ['MSI', 'F11'], ['Fujitsu', 'F12'], ['Gigabyte', 'F12']];
    m.append(
      h('h1', { class: 'titolo-vista', text: 'Avvio da USB' }),
      h('p', { class: 'intro', text: 'Questa penna può avviare il PC con i sistemi qui sotto, al posto di Windows, grazie a Ventoy. Servono quando Windows non parte o deve restare spento, ad esempio per salvare i dati prima di una riparazione.' }),
      h('div', { class: 'avvio-griglia' },
        h('div', null, lista),
        h('div', null,
          h('section', { class: 'pannello' },
            h('h2', { text: 'Come si avvia' }),
            h('ol', { class: 'passi' },
              h('li', null, h('div', null, h('strong', { text: 'Collega la penna al PC spento' }), h('span', { text: 'Meglio una porta USB direttamente sul PC, non su un hub.' }))),
              h('li', null, h('div', null, h('strong', { text: 'Accendi e premi il tasto del menu di avvio' }), h('span', { text: 'Premilo più volte subito dopo l\'accensione (vedi tabella).' }))),
              h('li', null, h('div', null, h('strong', { text: 'Scegli la penna' }), h('span', { text: 'Di solito compare due volte: scegli la voce con UEFI.' }))),
              h('li', null, h('div', null, h('strong', { text: 'Nel menu di Ventoy scegli il sistema' }), h('span', { text: 'Ad esempio SalvaDati, poi segui le indicazioni sullo schermo.' }))))),
          h('section', { class: 'pannello' },
            h('h2', { text: 'Tasto del menu di avvio' }),
            h('table', { class: 'tasti' }, h('tbody', null, tasti.map(([marca, tasto]) => h('tr', null, h('td', { text: marca }), h('td', { text: tasto })))))),
          h('section', { class: 'pannello' },
            h('h2', { text: 'Se la penna non parte' }),
            h('p', { text: 'Se compare un errore di Secure Boot, entra nel BIOS e disattiva Secure Boot per il tempo dell\'intervento, poi riattivalo.' }),
            h('p', { text: 'Se il disco del PC è cifrato con BitLocker, prima di cambiare il BIOS sospendi BitLocker o tieni a portata di mano la chiave di ripristino: Windows potrebbe chiederla al riavvio.' }))))
    );
  }

  function dove(x) {
    const parti = x.perc.split(/[\\/]/);
    return parti.length > 1 ? 'Nella cartella ' + parti.slice(0, -1).join('\\') : 'Nella radice della penna';
  }

  let nLogo = 0;
  function logoMini() {
    const tpl = $('.marchio .logo');
    const c = tpl.cloneNode(true);
    const suff = '-m' + (++nLogo);   // id unici: ogni copia ha i suoi tracciati di ritaglio
    c.setAttribute('class', 'logo-mini');
    c.querySelectorAll('[class]').forEach(e => e.removeAttribute('class'));
    c.querySelectorAll('clipPath').forEach(cp => {
      const nuovo = cp.id + suff;
      c.querySelectorAll('[clip-path="url(#' + cp.id + ')"]').forEach(e => e.setAttribute('clip-path', 'url(#' + nuovo + ')'));
      cp.id = nuovo;
    });
    return c;
  }

  // ---------------------------------------------------------------- vista: copie SalvaDati
  const ESITI = {
    ok: ['Completata', 'ok'], note: ['Completata, con note', 'ok'], avvisi: ['Completata con errori', 'avviso'],
    incompleta: ['Non terminata', 'avviso'], interrotta: ['Interrotta', 'errore'], sconosciuto: ['Senza rapporto', 'neutro']
  };

  function vistaCopie(m) {
    const copie = S.dati.copie || [];
    m.append(
      h('h1', { class: 'titolo-vista', text: 'Copie SalvaDati' }),
      h('p', { class: 'intro', text: 'Le copie dei dati fatte con SalvaDati su questa penna, dalla più recente. Ogni copia è una cartella con il nome del PC e la data, con dentro il rapporto dell\'operazione.' }));
    if (!copie.length) {
      m.append(h('div', { class: 'avviso-riga' }, ic('info'), h('div', null,
        'Su questa penna non ci sono ancora copie. Per farne una, avvia il PC dalla penna e scegli SalvaDati. ',
        h('button', { type: 'button', class: 'link', onclick: () => vai('avvio') }, 'Come si avvia dalla penna'))));
      return;
    }
    const el = h('div', { class: 'elenco' });
    for (const c of copie) {
      const e = ESITI[c.stato] || ESITI.sconosciuto;
      el.append(h('div', { class: 'copia' },
        h('div', null, h('div', { class: 'c-pc', text: c.pc }), h('span', { class: 'c-cartella', text: c.cartella })),
        h('div', { class: 'c-data', text: quando(c.data) }),
        h('div', { class: 'c-esito' },
          h('span', { class: 'stato st-' + e[1], title: c.esito || '' }, e[1] === 'ok' ? ic('ok') : null, e[0]),
          c.totale ? h('span', { class: 'c-tot', text: c.totale.replace(/^copiati /, 'Copiati ') }) : null),
        h('div', { class: 'c-azioni' },
          h('button', { type: 'button', class: 'btn', onclick: () => apri('copia', c.cartella) }, ic('cartella'), 'Apri la cartella'),
          c.rapporto ? h('button', { type: 'button', class: 'btn btn-tenue', onclick: () => apri('rapporto', c.cartella) }, ic('info'), 'Leggi il rapporto') : null)));
    }
    m.append(el);
  }

  // ---------------------------------------------------------------- tastiera e avvio
  function collega() {
    $('#home').addEventListener('click', () => { S.q = ''; $('#q').value = ''; vai('programmi'); });
    $('#apri-penna').addEventListener('click', () => apri('penna'));
    $('#apri-guida').addEventListener('click', () => apri('guida'));
    $('#velo').addEventListener('click', () => chiudiScheda());
    $$('.voce[data-vista]').forEach(b => b.addEventListener('click', () => vai(b.dataset.vista)));
    const q = $('#q');
    q.addEventListener('input', () => {
      S.q = q.value;
      if (S.vista !== 'programmi') { S.vista = 'programmi'; S.catAttiva = null; }
      if (S.scheda) chiudiScheda(false);
      const m = $('#vista');
      m.replaceChildren();
      vistaProgrammi(m);
      m.scrollTop = 0;
      evidenziaBinario();
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (S.scheda) { e.preventDefault(); chiudiScheda(); return; }
        if (document.activeElement === q && q.value) { q.value = ''; q.dispatchEvent(new Event('input')); }
        return;
      }
      if (S.scheda && e.key === 'Tab') {
        const f = $$('#scheda button:not([disabled])');
        if (!f.length) return;
        const primo = f[0], ultimo = f[f.length - 1];
        if (e.shiftKey && document.activeElement === primo) { e.preventDefault(); ultimo.focus(); }
        else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primo.focus(); }
        return;
      }
      const inCampo = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
      if (!inCampo && (e.key === '/' || (e.key === 'f' && (e.ctrlKey || e.metaKey)))) {
        e.preventDefault();
        q.focus();
        q.select();
      }
    });
  }

  async function inizio() {
    collega();
    if (!chiave) {
      $('#spento').hidden = false;
      $('#spento h2').textContent = 'Apri il launcher da STARNET.exe';
      $('#spento p').textContent = 'Questa pagina funziona solo quando viene aperta da STARNET.exe sulla penna.';
      document.body.classList.remove('accensione');
      return;
    }
    await carica();
    eventi();
    setTimeout(() => document.body.classList.remove('accensione'), ridotto.matches ? 0 : 2200);
  }

  inizio();
})();
