import { useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { coloriDelTema, LARGA, Tela } from './tela';

// Un disegno in cima a una sezione, con sotto come si legge. Si muove solo mentre si vede; sta fermo con il movimento ridotto e con la
// grafica leggera.

export interface Quadro {
  /** Quanto è alto, in punti di una tela larga 360. */
  alto: number;
  /** Come si legge. */
  frase: string;
  /** Che cosa dice, per chi non lo vede. */
  detto: string;
  dipingi: (g: Tela) => void;
}

/** Un po' di spazio attorno, per i bagliori. */
const ORLO = 14;
/** Il momento scelto per chi lo vede fermo: la polvere è già partita. */
const FERMO = 5.6;

// Trenta fotogrammi al secondo per tutti i disegni che si vedono; meno se il computer fatica, così la pagina resta pronta.
const vivi = new Set<(t: number) => void>();
let raf = 0, prima = 0, passo = 0;
function gira(ms: number) {
  raf = vivi.size ? requestAnimationFrame(gira) : 0;
  if (ms - prima < passo) return;
  prima = ms;
  const via = performance.now();
  vivi.forEach((f) => f(ms / 1000));
  passo = Math.max(31, 1.8 * (performance.now() - via));
}

export function Disegno({ alto, frase, detto, dipingi }: Quadro) {
  const tela = useRef<HTMLCanvasElement>(null), ridotto = useReducedMotion(), ultimo = useRef(dipingi), segui = useRef(() => {});
  ultimo.current = dipingi;
  useEffect(() => {
    const el = tela.current!, c = el.getContext('2d'), tutto = document.documentElement;
    if (!c) return;
    const g = new Tela(c);
    let tema: string | undefined, vede = false;
    const disegna = (t: number) => {
      const w = Math.round(el.clientWidth * Math.min(devicePixelRatio || 1, 2.5)), u = w / (LARGA + 2 * ORLO), h = Math.round(u * (alto + 2 * ORLO));
      if (!w) return;
      if (tema !== tutto.className) {
        tema = tutto.className;
        g.K = coloriDelTema();
        g.notte = !tutto.classList.contains('light');
      }
      if (el.width !== w || el.height !== h) {
        el.width = w;
        el.height = h;
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, w, h);
      c.setTransform(u, 0, 0, u, u * ORLO, u * ORLO);
      g.t = t;
      ultimo.current(g);
    };
    segui.current = () => {
      vivi.delete(disegna);
      if (!vede) el.width = el.height = 0; // chi esce dallo schermo lascia la memoria
      else if (ridotto || tutto.classList.contains('lite')) disegna(FERMO);
      else {
        vivi.add(disegna);
        raf ||= requestAnimationFrame(gira);
      }
    };
    const via = () => segui.current();
    const occhio = new IntersectionObserver((v) => ((vede = v[v.length - 1].isIntersecting), via()), { rootMargin: '120px' });
    const misura = new ResizeObserver(via), veste = new MutationObserver(via);
    occhio.observe(el);
    misura.observe(el);
    veste.observe(tutto, { attributeFilter: ['class'] });
    void document.fonts?.ready.then(via); // da fermo le parole si scrivono una volta sola: con il carattere giusto
    return () => {
      vede = false;
      segui.current = () => {};
      vivi.delete(disegna);
      occhio.disconnect();
      misura.disconnect();
      veste.disconnect();
    };
  }, [ridotto, alto]);
  // Da fermo, i dati nuovi si disegnano quando arrivano.
  useEffect(() => segui.current());
  return (
    <figure className="disegno">
      <canvas ref={tela} role="img" aria-label={detto} style={{ aspectRatio: `${LARGA + 2 * ORLO} / ${alto + 2 * ORLO}` }} />
      <figcaption>{frase}</figcaption>
    </figure>
  );
}
