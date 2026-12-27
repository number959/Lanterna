import { m, useReducedMotion } from 'motion/react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ACTIONS as TUTTE_LE_AZIONI, CATEGORY_LABELS, METRIC_LIST as TUTTE_LE_MISURE, METRICS, stepLine, stepsText } from '../engine';
import type { Action, Analysis, Category, Finding } from '../engine';
import { azioneTelefono, misuraBase, soloPC, SUL_TELEFONO } from '../engine/kb/telefono';
import { CHAPTERS, GLOSSARY, GUIDES, PERCORSI, VIDEOS, chapterOf, fold, guideById, guidesForAction, guidesForMetric, guidesOf, headingsOf, neighbours, parlaDelPC, parseInline, readingMinutes, vociGuida } from '../guides';
import type { Block, Cosa, Guide, GlossaryTerm, Level, NoteKind, Percorso, SearchHit } from '../guides';
import { cerca, inParole, prepara, radici } from '../guides/cerca';
import type { Voce } from '../guides/cerca';
import { Segmented, SevIcon, TableWrap, useToast } from './components';
import { copia } from './api';
import { caso } from './cielo/disegni';
import { giro } from './cielo/lib';
import { Forma, QUATTRO } from './cielo/segno';
import { bello, conta } from './cielo/stelle';
import { Diagram } from './diagrams';
import { VideoBlock } from './videoguide';
import { useLocalState } from './hooks';
import { ease, spring } from './motion';
import { TELEFONO, useIndietro } from './telefono';
import type { ViewProps } from './views';

/** Sul telefono le misure e le azioni della rete hanno le sue parole; quelle di un PC restano, per chi lo sistema con la guida in mano. */
const METRIC_LIST = TELEFONO ? TUTTE_LE_MISURE.map((mm) => ({ ...(METRICS[mm.id + SUL_TELEFONO] ?? mm), id: mm.id })) : TUTTE_LE_MISURE;
const ACTIONS: Record<string, Action> = TELEFONO ? Object.fromEntries(Object.values(TUTTE_LE_AZIONI).map((x) => [x.id, azioneTelefono(x)])) : Object.fromEntries(Object.entries(TUTTE_LE_AZIONI).filter(([id]) => id !== 'portal-login'));

// La Guida: in cima alla pagina la ricerca con parole tue e le quattro strade (la prima schermata è di cielo/), sotto tutti i capitoli,
// il lettore, il glossario e il riferimento delle misure. Ci si arriva da qualunque punto con go('guide', 'g:<guida>'), 'g:<guida>@<strada>',
// 't:<termine>', 'm:<metrica>' o 'a:<azione>'.

type Tab = 'guide' | 'glossario' | 'misure';

interface Route {
  tab: Tab;
  article?: Guide;
  /** La strada che si sta seguendo: la prossima guida è la sua. */
  strada?: Percorso;
  term?: string;
  metric?: string;
  action?: string;
}

export function parseFocus(f = ''): Route {
  const k = f.slice(0, 2), [v, strada] = f.slice(2).split('@');
  if (k === 'g:') return { tab: 'guide', article: guideById(v), strada: PERCORSI.find((p) => p.id === strada && p.guide.includes(v)) };
  if (k === 't:') return { tab: 'glossario', term: v };
  if (k === 'm:') return { tab: 'misure', metric: v };
  if (k === 'a:') return { tab: 'misure', action: v };
  return { tab: f === 'tab:glossario' ? 'glossario' : f === 'tab:misure' ? 'misure' : 'guide' };
}

const LEVEL: Record<Level, string> = { base: 'Base', intermedio: 'Intermedio', avanzato: 'Avanzato' };
const NOTE: Record<NoteKind, string> = {
  tip: 'Consiglio',
  warn: 'Attenzione',
  clinic: 'In una struttura sanitaria',
};

const NOTA_PC: Block = { t: 'note', kind: 'tip', title: 'Qui si parla di Polaris sul PC', text: 'Sul telefono le pagine e i comandi sono altri: vedi [[telefono-cosa-fa]].' };

const termAnchor = (t: string) => `gl-${fold(t).replace(/[^a-z0-9]+/g, '-')}`;

/** Ingresso dei pannelli interni (biblioteca, articolo, glossario...). */
const panel = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.42, ease: ease.out } },
};

// ------------------------------------------------------------------ testo

/** Testo con il markup delle guide: grassetto, codice e collegamenti ad altre guide. */
export function Rich({ text, onOpen }: { text: string; onOpen: (id: string) => void }) {
  return (
    <>
      {parseInline(text).map((x, i) =>
        x.t === 'text' ? (
          <Fragment key={i}>{x.s}</Fragment>
        ) : x.t === 'b' ? (
          <strong key={i}>{x.s}</strong>
        ) : x.t === 'code' ? (
          <code key={i}>{x.s}</code>
        ) : (
          <a
            key={i}
            className="glink"
            href={`#guida-${x.id}`}
            onClick={(e) => {
              e.preventDefault();
              onOpen(x.id);
            }}
          >
            {x.s}
          </a>
        ),
      )}
    </>
  );
}

/** Evidenzia nel testo le parole cercate, anche con un altro finale o con il nome che usa la guida. */
function Hl({ text, toks }: { text: string; toks: Set<string> }) {
  return <>{inParole(text).map((x, i) => (i % 2 && radici(x).some((r) => toks.has(r)) ? <mark key={i}>{x}</mark> : x))}</>;
}

function CodeBlock({ text, caption }: { text: string; caption?: string }) {
  const toast = useToast();
  const copy = async () => {
    try {
      await copia(text);
      toast('Comandi copiati negli appunti');
    } catch {
      toast('Copia non riuscita: seleziona il testo e usa Ctrl+C', 'error');
    }
  };
  return (
    <figure className="code-block">
      {caption && <figcaption>{caption}</figcaption>}
      <pre tabIndex={0} aria-label={caption ?? 'Comandi'}>
        <code>{text}</code>
      </pre>
      <button className="btn small copy" onClick={copy} aria-label={`Copia: ${caption ?? 'comandi'}`}>
        Copia
      </button>
    </figure>
  );
}

export function BlockView({ b, sec, onOpen }: { b: Block; sec?: number; onOpen: (id: string) => void }) {
  switch (b.t) {
    case 'p':
      return (
        <p>
          <Rich text={b.text} onOpen={onOpen} />
        </p>
      );
    case 'h':
      return (
        <h3 id={sec === undefined ? undefined : `sez-${sec}`} data-sec={sec} tabIndex={-1}>
          {b.text}
        </h3>
      );
    case 'list': {
      const items = b.items.map((it, i) => (
        <li key={i}>
          <Rich text={it} onOpen={onOpen} />
        </li>
      ));
      return b.ordered ? <ol className="olist">{items}</ol> : <ul className="ulist">{items}</ul>;
    }
    case 'table':
      return (
        <figure className="prose-table">
          {b.caption && <figcaption>{b.caption}</figcaption>}
          <TableWrap label={b.caption ?? b.head.join(', ')}>
            <table>
              <thead>
                <tr>
                  {b.head.map((h) => (
                    <th key={h} scope="col">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((c, j) => (
                      <td key={j}>
                        <Rich text={c} onOpen={onOpen} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </figure>
      );
    case 'note': {
      const titolo = b.title ?? NOTE[b.kind];
      return (
        <aside className={`callout ${b.kind}`} aria-label={titolo}>
          <span className="callout-icon">
            <SevIcon sev={b.kind === 'warn' ? 'warn' : 'info'} size={18} />
          </span>
          <div>
            <strong className="callout-title">{titolo}</strong>
            <p>
              <Rich text={b.text} onOpen={onOpen} />
            </p>
          </div>
        </aside>
      );
    }
    case 'code':
      return <CodeBlock text={b.text} caption={b.caption} />;
    case 'diagram':
      return <Diagram id={b.id} caption={b.caption} />;
    case 'video':
      return <VideoBlock id={b.id} />;
  }
}

// ------------------------------------------------------------------ le strade e i capitoli

function LevelTag({ level }: { level: Level }) {
  return <span className={`lvl ${level}`}>{LEVEL[level]}</span>;
}

/** Gli articoli di una strada, dentro la sua stella: quelli letti, il prossimo, quelli che mancano. */
export function Tappe({ strada, letti, apri }: { strada: Percorso; letti: string[]; apri: (id: string) => void }) {
  const ora = strada.guide.findIndex((id) => !letti.includes(id)), iniziata = strada.guide.some((id) => letti.includes(id));
  return (
    <>
      <button type="button" className="tasto" onClick={() => apri(strada.guide[Math.max(0, ora)])}>
        {ora < 0 ? 'Rileggi dall’inizio' : iniziata ? 'Continua' : 'Comincia'}
      </button>
      <ol className="tappe">
        {strada.guide.map((id, i) => {
          const g = guideById(id)!, letta = letti.includes(id);
          return (
            <li key={id}>
              <button type="button" aria-current={i === ora ? 'step' : undefined} onClick={() => apri(id)}>
                <Forma tono={letta || i === ora ? 'ok' : 'niente'} />
                <span>{bello(g.title)}</span>
                <small>{[i === ora && 'il prossimo', letta && 'letto', `${readingMinutes(g)} min`].filter(Boolean).join(', ')}</small>
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** La Via Lattea dei capitoli: una scia di polvere con una stella per capitolo. È solo disegno: quello che dice sta scritto accanto. */
function ViaLattea() {
  const tela = useRef<HTMLCanvasElement>(null), ridotto = useReducedMotion();
  useEffect(() => {
    const cv = tela.current!, casa = cv.parentElement!, g = cv.getContext('2d');
    if (!g) return;
    const punte = new Path2D(QUATTRO), fermo = () => ridotto || document.documentElement.classList.contains('lite');
    let raf = 0, vista = false, prima = 0;
    const dipingi = (t: number) => {
      const w = cv.clientWidth, h = casa.clientHeight, d = Math.min(2, devicePixelRatio || 1, 8000 / h), x = (y: number) => w / 2 + 0.3 * (w - 48) * Math.sin(y / 74);
      cv.width = w * d; // ridimensionarla la pulisce
      cv.height = h * d;
      g.scale(d, d);
      for (let i = 0; i < h * 1.4; i++) {
        const y = giro(caso(i) + t * 0.0016 * (0.4 + caso(i + 911))) * h, k = caso(i + 1777) ** 5, r = 0.9 + 1.3 * k;
        g.globalAlpha = 0.16 + 0.84 * k;
        g.fillStyle = k > 0.3 ? '#fff' : '#7cc8ff';
        g.fillRect(x(y) + 0.4 * (w - 24) * (caso(i + 2503) + caso(i + 3301) - 1), y, r, r);
      }
      casa.querySelectorAll('summary').forEach((s) => {
        const y = s.offsetTop + 22, su = (s.parentElement as HTMLDetailsElement).open, r = su ? 15 : 9, alone = g.createRadialGradient(x(y), y, 0, x(y), y, r * 1.6);
        alone.addColorStop(0, 'rgba(92, 200, 255, .55)');
        alone.addColorStop(1, 'rgba(92, 200, 255, 0)');
        g.globalAlpha = su || s.dataset.letti ? 1 : 0.75;
        g.fillStyle = alone;
        g.fillRect(x(y) - r * 2, y - r * 2, r * 4, r * 4);
        g.save();
        g.translate(x(y) - r, y - r);
        g.scale(r / 12, r / 12);
        g.fillStyle = '#eaf6ff';
        g.fill(punte);
        g.restore();
      });
    };
    const passo = (t: number) => {
      raf = vista && !fermo() ? requestAnimationFrame(passo) : 0;
      if (t - prima < 50) return;
      prima = t;
      dipingi(t / 1000);
    };
    const ro = new ResizeObserver(() => dipingi(prima / 1000)), io = new IntersectionObserver(([e]) => (vista = e.isIntersecting) && !raf && (raf = requestAnimationFrame(passo)));
    ro.observe(casa);
    io.observe(cv);
    return () => (ro.disconnect(), io.disconnect(), cancelAnimationFrame(raf));
  }, [ridotto]);
  return <canvas ref={tela} className="via" aria-hidden="true" />;
}

/** Tutti i capitoli: si apre quello che si tocca e si chiude quello di prima. Per il cliente ci sono gli articoli semplici, per il tecnico tutti. */
function Capitoli({ letti, tecnico, onTecnico, aperto, onAperto, onOpen }: { letti: string[]; tecnico: boolean; onTecnico: () => void; aperto: string; onAperto: (id: string) => void; onOpen: (id: string) => void }) {
  const lista = useRef<HTMLDivElement>(null);
  // Chiudendosi, quello di prima può portare fuori dalla vista il titolo appena toccato.
  // `void`: nei Chromium nuovi scrollIntoView restituisce una promessa, e React la prenderebbe per la pulizia dell'effetto.
  useEffect(() => void lista.current!.querySelector('[open] > summary')?.scrollIntoView({ block: 'nearest' }), [aperto]);
  const capitolo = (id: string, titolo: string, sotto: string, puntini: Guide[], dentro: ReactNode) => (
    <details key={id} className="capitolo" open={aperto === id} onToggle={(e) => e.currentTarget.open !== (aperto === id) && onAperto(aperto === id ? '' : id)}>
      <summary data-letti={puntini.some((g) => letti.includes(g.id)) || undefined}>
        <h3>{bello(titolo)}</h3>
        <small>{sotto}</small>
        <span className="puntini" aria-hidden="true">
          {puntini.map((g) => <i key={g.id} className={letti.includes(g.id) ? 'letto' : undefined} />)}
        </span>
      </summary>
      {dentro}
    </details>
  );
  return (
    <m.div {...panel} className="capitoli" ref={lista}>
      <ViaLattea />
      {CHAPTERS.map((c) => {
        const tutte = guidesOf(c.id), guide = tecnico ? tutte : tutte.filter((g) => g.level === 'base'), n = guide.filter((g) => letti.includes(g.id)).length, altre = tutte.length - guide.length;
        return capitolo(c.id, c.title, `${guide.length ? conta(guide.length, 'articolo', 'articoli') : 'solo articoli da tecnico'}${n ? `, ${conta(n, 'letto', 'letti')}` : ''}`, guide, (
          <>
            <p className="muted">{bello(c.summary)}</p>
            <ul>
              {guide.map((g) => (
                <li key={g.id}>
                  <button type="button" data-guida={g.id} onClick={() => onOpen(g.id)}>
                    <Forma tono={letti.includes(g.id) ? 'ok' : 'niente'} />
                    <span>{bello(g.title)}</span>
                    <small><LevelTag level={g.level} /> {readingMinutes(g)} min{letti.includes(g.id) && ', letto'}</small>
                  </button>
                </li>
              ))}
            </ul>
            {altre > 0 && <button type="button" className="btn" onClick={(e) => (e.currentTarget.closest('details')!.querySelector('summary')!.focus(), onTecnico())}>Passa a Tecnico: {conta(altre, 'altro articolo', 'altri articoli')}</button>}
          </>
        ));
      })}
      {capitolo('video', 'Videoguide', `${VIDEOS.length} spiegazioni animate, con la voce`, [], aperto === 'video' && (
        <div className="vg-list">
          {VIDEOS.map((v) => <VideoBlock key={v.id} id={v.id} />)}
        </div>
      ))}
    </m.div>
  );
}

// ------------------------------------------------------------------ lettore

function Reader({ g, strada, letti, onLetta, analysis, onOpen, onBack, backLabel, onMetric, onAction }: {
  g: Guide;
  strada?: Percorso;
  letti: string[];
  onLetta: () => void;
  analysis: Analysis;
  /** Con `lungo` si resta sulla strada. */
  onOpen: (id: string, lungo?: Percorso) => void;
  onBack: () => void;
  backLabel: string;
  onMetric: (id: string) => void;
  onAction: (id: string) => void;
}) {
  const reduce = useReducedMotion();
  const ch = chapterOf(g.chapter);
  const heads = headingsOf(g);
  const tappa = strada ? strada.guide.indexOf(g.id) : -1, letta = letti.includes(g.id);
  // Lungo la strada la prossima è la prima che manca, da qui in avanti e poi da capo; se sono lette tutte, quella dopo.
  const mancano = strada ? strada.guide.filter((id) => id !== g.id && !letti.includes(id)) : [];
  const { prev, next } = strada ? { prev: guideById(strada.guide[tappa - 1]), next: guideById(mancano.find((id) => strada.guide.indexOf(id) > tappa) ?? mancano[0] ?? strada.guide[tappa + 1]) } : neighbours(g.id);
  const [active, setActive] = useState(-1);
  const secOf = useMemo(() => {
    let n = -1;
    return g.blocks.map((b) => (b.t === 'h' ? ++n : undefined));
  }, [g]);

  // Sezione attiva nell'indice: l'ultimo titolo passato sotto la barra in alto.
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const hs = document.querySelectorAll<HTMLElement>('.prose h3[data-sec]');
        let cur = -1;
        hs.forEach((h, i) => {
          if (h.getBoundingClientRect().top < 140) cur = i;
        });
        setActive(cur);
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
    };
  }, [g.id]);

  // Un articolo è letto quando si arriva in fondo. Il primo secondo non conta: la pagina sta ancora scorrendo.
  const fine = useRef<HTMLElement>(null), segna = useRef(onLetta);
  segna.current = onLetta;
  useEffect(() => {
    if (letta) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && segna.current());
    // In una finestra alta un articolo corto è già tutto in vista: lì contano venti secondi.
    let t = setTimeout(() => (t = setTimeout(() => io.observe(fine.current!), fine.current!.getBoundingClientRect().top < innerHeight ? 20_000 : 0)), 1200);
    return () => (clearTimeout(t), io.disconnect());
  }, [g.id, letta]);

  const jump = (i: number) => {
    const el = document.getElementById(`sez-${i}`);
    if (!el) return;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    el.focus({ preventScroll: true });
  };

  const measured = new Map<string, Finding>();
  for (const f of analysis.findings) if (!measured.has(misuraBase(f.metric))) measured.set(misuraBase(f.metric), f);
  const metrics = [...new Set((g.metrics ?? []).map(misuraBase))].filter((id) => METRIC_LIST.some((mm) => mm.id === id) && !(TELEFONO && soloPC(id)));
  const planIds = new Set(analysis.plan.map((p) => p.action.id));
  const others = (strada ? strada.guide.map((id) => guideById(id)!) : guidesOf(g.chapter)).filter((x) => x.id !== g.id);

  return (
    <m.div className="reader" id="articolo" tabIndex={-1} {...panel}>
      <article className="article" aria-labelledby="article-title">
        <nav className="crumbs" aria-label="Percorso">
          <button className="link-btn" onClick={onBack}>
            {backLabel}
          </button>
          <span aria-hidden="true">/</span>
          <span>{strada ? `${strada.nome}, ${tappa + 1} di ${strada.guide.length}` : ch.title}</span>
        </nav>
        <header className="article-head">
          <h2 id="article-title" className="article-title">{g.title}</h2>
          <p className="lead">{g.summary}</p>
          <div className="article-meta">
            <LevelTag level={g.level} />
            <span className="tag">
              {readingMinutes(g)} min di lettura
            </span>
          </div>
        </header>
        {heads.length > 2 && (
          <details className="toc-inline">
            <summary>
              In questa guida
            </summary>
            <ol>
              {heads.map((h, i) => (
                <li key={i}>
                  <a href={`#sez-${i}`} onClick={(e) => { e.preventDefault(); jump(i); }}>{h}</a>
                </li>
              ))}
            </ol>
          </details>
        )}
        {TELEFONO && parlaDelPC(g) && <BlockView b={NOTA_PC} onOpen={onOpen} />}
        <div className="prose">
          {g.blocks.map((b, i) => (
            <BlockView key={i} b={b} sec={secOf[i]} onOpen={onOpen} />
          ))}
        </div>

        {(metrics.length > 0 || (g.actions ?? []).length > 0) && (
          <section className="related" aria-labelledby="rel-title">
            <h3 id="rel-title">Nella tua rete</h3>
            {metrics.length > 0 && (
              <div className="rel-list">
                {metrics.map((id) => {
                  const mm = METRIC_LIST.find((x) => x.id === id)!;
                  const f = measured.get(id);
                  return (
                    <button key={id} className="rel-item" onClick={() => onMetric(id)}>
                      <span className="rel-k">{mm.label}</span>
                      {f ? (
                        <span className={`sev ${f.severity}`}>
                          <SevIcon sev={f.severity} size={13} />
                          {f.value}
                        </span>
                      ) : (
                        <span className="faint rel-none">non misurato</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
            {(g.actions ?? []).length > 0 && (
              <div className="rel-actions">
                {(g.actions ?? []).filter((id) => ACTIONS[id]).map((id) => (
                  <button key={id} className="btn small" onClick={() => onAction(id)}>
                    {ACTIONS[id].title}
                    {planIds.has(id) && <span className="tag accent">nel tuo piano</span>}
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        <nav className="article-nav" aria-label={strada?.nome ?? 'Altre guide'} ref={fine}>
          {prev ? (
            <button className="an-btn" onClick={() => onOpen(prev.id, strada)}>
              <span className="an-k">Precedente</span>
              <span className="an-t">{prev.title}</span>
            </button>
          ) : <span />}
          {next ? (
            <button className="an-btn next" onClick={() => (onLetta(), onOpen(next.id, strada))}>
              <span className="an-k">{strada ? 'La prossima stella' : 'Successiva'}</span>
              <span className="an-t">{next.title}</span>
            </button>
          ) : strada ? (
            <button className="an-btn next" onClick={() => (onLetta(), onOpen(''))}>
              <span className="an-k">Strada finita</span>
              <span className="an-t">Scegli un’altra strada</span>
            </button>
          ) : <span />}
        </nav>
      </article>

      <aside className="article-aside" aria-label="Indice e altre guide">
        {heads.length > 0 && (
          <div className="toc">
            <h3>In questa guida</h3>
            <ol>
              {heads.map((h, i) => (
                <li key={i}>
                  <a href={`#sez-${i}`} aria-current={active === i ? 'location' : undefined} onClick={(e) => { e.preventDefault(); jump(i); }}>
                    {active === i && <m.span layoutId="toc-pill" className="toc-pill" transition={spring.snappy} />}
                    {h}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        )}
        {others.length > 0 && (
          <div className="toc others">
            <h3>{strada?.nome ?? ch.title}</h3>
            <ul>
              {others.map((x) => (
                <li key={x.id}>
                  <a href={`#guida-${x.id}`} onClick={(e) => { e.preventDefault(); onOpen(x.id, strada); }}>{x.title}</a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </m.div>
  );
}

// ------------------------------------------------------------------ glossario

function GlossaryView({ term, onOpen }: { term?: string; onOpen: (id: string) => void }) {
  const reduce = useReducedMotion();
  const groups = useMemo(() => {
    const map = new Map<string, GlossaryTerm[]>();
    for (const t of GLOSSARY) {
      const c = fold(t.term)[0];
      const k = /[a-z]/.test(c) ? c.toUpperCase() : '#';
      map.set(k, [...(map.get(k) ?? []), t]);
    }
    return [...map.entries()].sort((a, b) => (a[0] === '#' ? -1 : b[0] === '#' ? 1 : a[0].localeCompare(b[0])));
  }, []);
  const target = term ? GLOSSARY.find((t) => fold(t.term) === fold(term)) : undefined;
  useEffect(() => {
    if (!target) return;
    const id = setTimeout(() => {
      const el = document.getElementById(termAnchor(target.term));
      el?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      el?.focus({ preventScroll: true });
    }, 420);
    return () => clearTimeout(id);
  }, [target, reduce]);
  const go = (k: string) => document.getElementById(`gl-lettera-${k}`)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  return (
    <m.div {...panel}>
      <nav className="letters" aria-label="Iniziali">
        {groups.map(([k]) => (
          <a key={k} href={`#gl-lettera-${k}`} onClick={(e) => { e.preventDefault(); go(k); }}>
            {k === '#' ? '0–9' : k}
          </a>
        ))}
      </nav>
      {groups.map(([k, terms]) => (
        <section key={k} id={`gl-lettera-${k}`} className="gl-group" aria-label={k === '#' ? 'Numeri' : `Lettera ${k}`}>
          <h2 className="gl-letter" aria-hidden="true">{k === '#' ? '0–9' : k}</h2>
          <dl className="gl-list">
            {terms.map((t) => {
              const gd = t.guide ? guideById(t.guide) : undefined;
              return (
                <div key={t.term} id={termAnchor(t.term)} tabIndex={-1} className={`gl-item ${target === t ? 'focused' : ''}`}>
                  <dt>
                    <span className="gl-term">{t.term}</span>
                    {t.full && <span className="gl-full">{t.full}</span>}
                  </dt>
                  <dd>
                    {t.def}
                    {gd && (
                      <a className="glink gl-more" href={`#guida-${gd.id}`} onClick={(e) => { e.preventDefault(); onOpen(gd.id); }}>
                        {gd.title}
                      </a>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      ))}
    </m.div>
  );
}

// ------------------------------------------------------------------ misure e azioni

function Reference({ analysis: a, metric, action, onOpen }: { analysis: Analysis; metric?: string; action?: string; onOpen: (id: string) => void }) {
  const reduce = useReducedMotion();
  const measured = new Map<string, Finding>();
  for (const f of a.findings) if (!measured.has(misuraBase(f.metric))) measured.set(misuraBase(f.metric), f);
  const cats = Object.keys(CATEGORY_LABELS) as Category[];
  const target = metric ? `m-${misuraBase(metric)}` : action ? `a-${action}` : undefined;
  useEffect(() => {
    if (!target) return;
    const id = setTimeout(() => {
      const el = document.getElementById(target);
      el?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      el?.focus({ preventScroll: true });
    }, 420);
    return () => clearTimeout(id);
  }, [target, reduce]);
  const guideLinks = (gs: Guide[]) =>
    gs.length > 0 && (
      <p className="ref-guides">
        {gs.slice(0, 3).map((x, i) => (
          <Fragment key={x.id}>
            {i > 0 && ', '}
            <a className="glink" href={`#guida-${x.id}`} onClick={(e) => { e.preventDefault(); onOpen(x.id); }}>{x.title}</a>
          </Fragment>
        ))}
      </p>
    );
  return (
    <m.div {...panel}>
      <p className="muted ref-intro">
        Ogni valore che STARNET Polaris misura, con le soglie usate per giudicarlo, e tutte le azioni correttive del piano. I valori della tua rete
        sono evidenziati.
      </p>
      {cats.map((c) => {
        const ms = METRIC_LIST.filter((mm) => mm.category === c);
        if (!ms.length) return null;
        return (
          <div key={c}>
            <h2 className="section-title">{CATEGORY_LABELS[c]}</h2>
            <div className="grid cols-2">
              {ms.map((mm) => {
                const f = measured.get(mm.id);
                return (
                  <section key={mm.id} id={`m-${mm.id}`} tabIndex={-1} className={`card ref-card ${target === `m-${mm.id}` ? 'focused' : ''}`}>
                    <div className="card-head">
                      <h2>{mm.label}</h2>
                      <span className="spacer" />
                      {f && <span className={`sev ${f.severity}`} title="valore misurato nella tua rete"><SevIcon sev={f.severity} size={14} />{f.value}</span>}
                    </div>
                    <p className="muted" style={{ marginTop: 0 }}>{mm.what}</p>
                    {mm.scale && (
                      <div className="scale" style={{ margin: '10px 0' }}>
                        {mm.scale.map((s) => (
                          <div key={s.range} className={`scale-row ${f?.severity === s.severity ? 'here' : ''}`} style={f?.severity === s.severity ? { ['--sev-bg' as string]: `var(--${s.severity}-bg)` } : undefined}>
                            <span className={`range c-${s.severity}`}><SevIcon sev={s.severity} size={14} />{s.range}</span>
                            <span className="muted">{s.meaning}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <p style={{ marginBottom: 0 }}><b>Perché conta.</b> <span className="muted">{mm.why}</span></p>
                    {mm.limits && <p className="faint" style={{ fontSize: 14, marginBottom: 0 }}><b>Limiti:</b> {mm.limits}</p>}
                    {guideLinks(guidesForMetric(TELEFONO ? mm.id + SUL_TELEFONO : mm.id))}
                  </section>
                );
              })}
            </div>
          </div>
        );
      })}
      <h2 className="section-title">Tutte le azioni correttive</h2>
      <div className="grid cols-2">
        {Object.values(ACTIONS).map((x) => (
          <details key={x.id} id={`a-${x.id}`} tabIndex={-1} className={`card ${target === `a-${x.id}` ? 'focused' : ''}`} open={target === `a-${x.id}` ? true : undefined}>
            <summary>
              {x.title}
            </summary>
            <p className="muted">{x.why}</p>
            <ol className="steps">{x.steps.map((s, i) => <li key={i}>{stepLine(s)}</li>)}</ol>
            {x.check && <p className="faint" style={{ fontSize: 14 }}><b>Come verificare:</b> {x.check}</p>}
            {guideLinks(guidesForAction(x.id, TELEFONO))}
          </details>
        ))}
      </div>
    </m.div>
  );
}

// ------------------------------------------------------------------ ricerca

type Hit = (SearchHit | { kind: 'metric'; id: string; label: string; text: string; score: number } | { kind: 'action'; id: string; label: string; text: string; score: number }) & { trovate: Set<string> };

let elenco: Voce<Cosa | { kind: 'metric' | 'action'; id: string; label: string; text: string }>[] | undefined;

/** Articoli, glossario, misure e azioni si cercano in un elenco solo: così i punti si possono confrontare. */
const tutte = () =>
  (elenco ??= [
    ...vociGuida(),
    ...METRIC_LIST.map((mm) => ({ cosa: { kind: 'metric' as const, id: mm.id, label: mm.label, text: mm.what }, titolo: mm.label, testo: [mm.what, mm.why, mm.limits ?? '', ...(mm.scale ?? []).map((x) => `${x.range} ${x.meaning}`)] })),
    ...Object.values(ACTIONS).map((x) => ({ cosa: { kind: 'action' as const, id: x.id, label: x.title, text: x.why }, titolo: x.title, testo: [x.why, stepsText(x)] })),
  ]);

function searchAll(q: string): Hit[] {
  return cerca(q, tutte(), QUANTE).map(({ cosa, punti, trovate, estratto }) => ({ ...cosa, score: punti, trovate, snippet: estratto }));
}

const QUANTE = 40, ESEMPI = ['Perché cade il Wi-Fi?', 'Il PC è lento', 'Mi hanno truffato?', 'Come salvo le foto?'];
const doveVa = (h: Hit) => (h.kind === 'guide' ? `g:${h.guide.id}` : h.kind === 'term' ? `t:${h.term.term}` : h.kind === 'metric' ? `m:${h.id}` : `a:${h.id}`);

/** Il ritorno al punto di prima che aspetta due fotogrammi: chi preme ancora «indietro» intanto lo annulla. */
let ritorno = 0;

/** La ricerca con parole tue. Finché c'è scritto qualcosa, i risultati stanno al posto delle quattro strade: il primo è il più vicino. */
export function Domande({ go }: Pick<ViewProps, 'go'>) {
  const [q, setQ] = useState(''), hits = useMemo(() => (q.trim() ? searchAll(q) : null), [q]), casa = useRef<HTMLDivElement>(null), campo = useRef<HTMLInputElement>(null), era = useRef(false), inCima = useRef(false), cercando = !!hits;
  // L'indice si prepara mentre guardi la pagina: fatto tutto alla prima lettera, fermerebbe per un secondo un telefono lento.
  useEffect(() => {
    const t = setInterval(() => prepara(tutte(), 6) && clearInterval(t), 40);
    return () => clearInterval(t);
  }, []);
  // «Non trovo niente» lo dice a chi si ferma, non a ogni lettera di chi sta scrivendo.
  const [fermo, setFermo] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setFermo(q), 700);
    return () => clearTimeout(t);
  }, [q]);
  // Il tasto indietro del telefono: dall'articolo ai risultati, dai risultati alle strade.
  useIndietro(() => (cancelAnimationFrame(ritorno), (inCima.current = true), setQ('')), TELEFONO && !!q);
  // Nella finestra stretta il cielo copre mezza pagina: con i risultati scorre via, e svuotando il campo torna. In quella anche bassa (telefono di
  // traverso) lo riporta solo il tasto indietro: chi cancella per scrivere un'altra domanda perderebbe di vista il campo.
  useEffect(() => {
    if (cercando !== era.current && !matchMedia('(min-width: 1000px)').matches) (cercando ? casa.current! : casa.current!.closest(inCima.current ? '.prima' : '.parole')!).scrollIntoView({ block: 'start' });
    era.current = cercando;
    inCima.current = false;
  }, [cercando]);
  // Un'altra domanda riparte dalla prima risposta.
  useEffect(() => void casa.current!.querySelector('.trovati')?.scrollTo(0, 0), [q]);
  return (
    <div
      className="domande"
      role="search"
      ref={casa}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !q) return;
        e.preventDefault();
        setQ('');
        campo.current!.focus();
      }}
    >
      <input
        ref={campo}
        className="search"
        type="search"
        enterKeyHint="search"
        placeholder="Scrivi con parole tue"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          // Sul telefono Invio chiude la tastiera, che copre le risposte.
          if (e.key === 'Enter' && hits?.length) TELEFONO ? e.currentTarget.blur() : go('guide', doveVa(hits[0]));
        }}
        aria-label="Cerca nella Guida con parole tue"
        aria-controls={hits ? 'guide-results' : undefined}
        data-search
      />
      {!cercando && (
        <div className="esempi">
          {ESEMPI.map((x) => <button key={x} type="button" className="tasto" onClick={() => (setQ(x), TELEFONO || campo.current!.focus())}>{x}</button>)}
        </div>
      )}
      {hits && (
        <div className="trovati">
          <p className="results-count" role="status">
            {hits.length === 1 ? '1 risposta.' : hits.length >= QUANTE ? `Le ${QUANTE} risposte più vicine.` : hits.length ? `${hits.length} risposte, la prima è la più vicina.` : fermo === q ? `Non trovo niente per «${q.trim().slice(0, 60)}». Prova con un’altra parola, per esempio «Wi-Fi» o «password».` : ' '}
          </p>
          <ul className="results" id="guide-results">
            {hits.map((h) => (
              <li key={doveVa(h)}>
                <button type="button" className="result" onClick={() => go('guide', doveVa(h))}>
                  <Forma tono="ok" style={{ width: Math.round(9 + (17 * h.score) / hits[0].score) }} />
                  <span className="r-title"><Hl text={h.kind === 'guide' ? h.guide.title : h.kind === 'term' ? h.term.term + (h.term.full ? `, ${h.term.full}` : '') : h.label} toks={h.trovate} /></span>
                  <span className="r-kind">{h.kind === 'guide' ? `${chapterOf(h.guide.chapter).title}, ${readingMinutes(h.guide)} min` : { term: 'Glossario', metric: 'Misura', action: 'Azione' }[h.kind]}</span>
                  <span className="r-text"><Hl text={h.kind === 'guide' ? h.snippet ?? h.guide.summary : h.kind === 'term' ? h.term.def : h.text} toks={h.trovate} /></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ vista

export function GuideView({ analysis, focus, go }: ViewProps) {
  const route = useMemo(() => parseFocus(focus), [focus]), { article } = route;
  const [letti, setLetti] = useLocalState<string[]>('polaris.guide.read', []), [ultima, setUltima] = useLocalState<string | undefined>('polaris.guide.last', undefined);
  const [tecnico, setTecnico] = useLocalState('polaris.tecnico', true), [aperto, setAperto] = useState('');
  // Da dove si arriva, con il punto della pagina e il comando premuto: «indietro» riporta proprio lì.
  const [qui, setQui] = useState<{ focus?: string; da: { focus?: string; y: number; el: Element | null }[] }>({ focus, da: [] }), prima = qui.da[qui.da.length - 1];
  if (qui.focus !== focus) setQui({ focus, da: prima && prima.focus === focus ? qui.da.slice(0, -1) : [...qui.da, { focus: qui.focus, y: window.scrollY, el: document.activeElement }] });
  const indietro = () => {
    go('guide', prima?.focus ?? '');
    // Dopo che App ha portato la pagina in cima. I capitoli intanto si sono ridisegnati: lì il comando si ritrova dal nome dell'articolo.
    if (prima) ritorno = requestAnimationFrame(() => (ritorno = requestAnimationFrame(() => {
      window.scrollTo(0, prima.y);
      (prima.el?.isConnected ? (prima.el as HTMLElement) : document.querySelector<HTMLElement>(`#fogli [data-guida="${article?.id}"]`))?.focus({ preventScroll: true });
    })));
  };
  useEffect(() => () => cancelAnimationFrame(ritorno), []);
  useIndietro(indietro, TELEFONO && !!prima, focus);
  useEffect(() => {
    if (article && ultima !== focus!.slice(2)) setUltima(focus!.slice(2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  const openGuide = (id: string, strada?: Percorso) => go('guide', id ? `g:${id}${strada ? `@${strada.id}` : ''}` : undefined);
  const planIds = new Set(analysis.plan.map((p) => p.action.id));
  return (
    <>
      <Segmented
        value={route.tab}
        label="Sezioni della guida"
        onChange={(t) => go('guide', `tab:${t}`)}
        options={[
          { id: 'guide', label: `Guide (${GUIDES.length})` },
          { id: 'glossario', label: `Glossario (${GLOSSARY.length})` },
          { id: 'misure', label: 'Misure e azioni' },
        ]}
      />
      {article ? (
        <Reader
          key={focus}
          g={article}
          strada={route.strada}
          letti={letti}
          onLetta={() => !letti.includes(article.id) && setLetti([...letti, article.id])}
          analysis={analysis}
          onOpen={openGuide}
          onBack={indietro}
          backLabel={prima?.focus ? 'Indietro' : 'Guida'}
          onMetric={(id) => go('guide', `m:${id}`)}
          onAction={(id) => (planIds.has(id) ? go('plan', id) : go('guide', `a:${id}`))}
        />
      ) : route.tab === 'guide' ? (
        <Capitoli letti={letti} tecnico={tecnico} onTecnico={() => setTecnico(true)} aperto={aperto} onAperto={setAperto} onOpen={openGuide} />
      ) : route.tab === 'glossario' ? (
        <GlossaryView term={route.term} onOpen={openGuide} />
      ) : (
        <Reference analysis={analysis} metric={route.metric} action={route.action} onOpen={openGuide} />
      )}
    </>
  );
}
