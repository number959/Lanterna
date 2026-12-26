import { useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import { Cielo, GRANDE, type Chiedi } from './cielo';
import type { Aria } from './corpi';
import { NOMI, type PaginaId } from './figure';
import { ascoltaLuce, haLuce, Scena } from './luce';

// La tela del cielo. Sta sempre montata: cambia quello che ci si disegna. Se non si vede, o se il movimento è ridotto, sta ferma.

/** Quanto si aspetta che torni la scheda grafica, in millisecondi: poi restano le parole. */
const PAZIENZA = 8000;

export interface Vista {
  pag: PaginaId;
  /** La punta della stella da cui si entra o a cui si torna; senza, gira il cielo. */
  punta?: number;
  aperta: number;
  chiedi: Chiedi;
  cliente: boolean;
  /** L'analisi è in corso: il raggio gira. */
  cerca: boolean;
  /** Il cielo non si muove da solo: si ridisegna quando cambia qualcosa. */
  fermo: boolean;
  chiaro: boolean;
  /** Coperto dall'apertura: non si disegna. */
  spento: boolean;
  /** Pixel in basso lasciati alla striscia del tempo. */
  sotto: number;
  /** Il Wi-Fi in diretta. */
  aria?: Aria;
}

export function Palco({ vista, parole, cielo, onRiscritta, onTocca, onBuio }: { vista: Vista; parole: RefObject<HTMLElement>; cielo: MutableRefObject<Cielo | null>; onRiscritta: (i: number) => void; onTocca: (i: number) => void; onBuio: () => void }) {
  const tela = useRef<HTMLCanvasElement>(null), giu = useRef<[number, number] | null>(null), sveglia = useRef(() => {});
  const v = useRef({ vista, onRiscritta, onTocca, onBuio });
  v.current = { vista, onRiscritta, onTocca, onBuio };

  useEffect(() => {
    const cv = tela.current!;
    if (!haLuce()) return v.current.onBuio();
    const F = new Scena(cv), C = new Cielo(F), largo = matchMedia('(min-width: 1000px)');
    C.onRiscritta = (i) => v.current.onRiscritta(i);
    cielo.current = C;
    // Serve solo a prove/cielo.cjs, che misura dove sono stelle e nomi.
    Object.assign(cv, { cielo: C });
    let quadro = 0, prima = 0, visto = true;
    const disegna = (dt: number) => {
      const o = v.current.vista, p = parole.current;
      F.lato = largo.matches;
      F.chiaro = o.chiaro;
      F.misura();
      C.testo = p ? p.offsetLeft + p.offsetWidth : 0;
      C.vai(o.pag, o.punta);
      C.cerca = o.cerca && !o.fermo;
      C.sotto = o.sotto;
      C.aria = o.aria ?? null;
      if (o.spento) F.sotto = o.sotto; // sotto l'apertura nessuno lo vede spostarsi
      // Una stella chiesta insieme alla pagina si apre quando il cielo è arrivato.
      C.aperta = C.inViaggio ? -1 : o.aperta;
      if (o.fermo) {
        C.aperta = o.aperta;
        C.assesta(o.chiedi);
      }
      C.passo(o.fermo ? 0 : dt, o.chiedi, { fermo: o.fermo, cliente: o.cliente });
    };
    // Si ridisegna prima di rispondere: dall'ultimo fotogramma la finestra può essere cambiata.
    C.posto = () => {
      disegna(0);
      const r = cv.getBoundingClientRect(), [x, y, z] = C.centro, a = F.dove(x, y, z)!, b = F.dove(x, y + GRANDE, z)!;
      return { x: r.left + a[0], y: r.top + a[1], r: a[1] - b[1] };
    };
    // Il primo fotogramma prepara la scheda grafica: si fa adesso, sotto il film, e non quando arriva la sua stella.
    disegna(0);
    const giro = (t: number) => {
      quadro = 0;
      const o = v.current.vista;
      if (!visto || o.spento) return;
      const dt = prima ? Math.min(0.05, (t - prima) / 1000) : 0.016;
      prima = o.fermo ? 0 : t;
      disegna(dt);
      if (!o.fermo) quadro = requestAnimationFrame(giro);
    };
    sveglia.current = () => {
      if (!quadro) quadro = requestAnimationFrame(giro);
    };
    // Se la pagina scende e risale in fretta gli spostamenti arrivano insieme: conta l'ultimo.
    const occhio = new IntersectionObserver((es) => {
      visto = es[es.length - 1].isIntersecting;
      prima = 0;
      if (visto) sveglia.current();
      // Un pixel di margine: con la pagina ferma subito sotto il cielo, il bordo che la tocca non vuol dire che si vede.
    }, { rootMargin: '-1px' });
    occhio.observe(cv);
    // In pixel veri: avvisa anche quando la finestra passa a uno schermo più fitto.
    const misura = new ResizeObserver(() => sveglia.current());
    misura.observe(cv, { box: 'device-pixel-content-box' });
    C.onIllumina = () => sveglia.current();
    let attesa = 0;
    const sordo = ascoltaLuce((accesa) => {
      clearTimeout(attesa);
      if (accesa) sveglia.current();
      else attesa = window.setTimeout(() => v.current.onBuio(), PAZIENZA);
    });
    void document.fonts?.ready.then(() => sveglia.current());
    return () => {
      cancelAnimationFrame(quadro);
      quadro = -1;
      occhio.disconnect();
      misura.disconnect();
      sordo();
      clearTimeout(attesa);
      cielo.current = null;
    };
  }, [cielo, parole]);
  // Fermo o no, ogni cambio di stato si vede.
  useEffect(() => sveglia.current());

  const sotto = (e: React.PointerEvent) => {
    const r = tela.current!.getBoundingClientRect();
    return cielo.current?.tocca(e.clientX - r.left, e.clientY - r.top) ?? -1;
  };
  return (
    <canvas
      ref={tela}
      className="scena"
      role="img"
      aria-label={`${NOMI[vista.pag]}: una costellazione con quattro stelle, una per risposta. Le stesse cose sono scritte accanto.`}
      onPointerDown={(e) => (giu.current = e.button ? null : [e.clientX, e.clientY])}
      onPointerUp={(e) => {
        const g = giu.current;
        giu.current = null;
        if (g && Math.hypot(e.clientX - g[0], e.clientY - g[1]) <= 10) onTocca(sotto(e));
      }}
      onPointerMove={(e) => {
        const C = cielo.current;
        if (e.pointerType !== 'mouse' || !C) return;
        C.illumina(sotto(e));
        e.currentTarget.style.cursor = C.sopra >= 0 || vista.aperta >= 0 ? 'pointer' : '';
      }}
      onPointerLeave={() => cielo.current?.illumina(-1)}
    />
  );
}
