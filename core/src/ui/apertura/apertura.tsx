import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { ProgressStep } from '../api';
import type { Cielo } from '../cielo/cielo';
import { readFxPref, sospendiMisura } from '../fx';
import { useSound } from '../sound';
import './apertura.css';
import { disegnaDavanti } from './facciata';
import { ELEMENTI } from './modelli';
import { musica, type Musica } from './musica';
import { bande, CHIUSO, copioneVero, discesa, facciata, fotogramma, inScena, INIZI, LARGO, prosegui, SCENDE, type Copione, type Posto } from './regia';
import { creaRete, type Rete } from './rete';

// L'apertura dentro l'app: copre l'analisi che parte all'avvio e ne segue i passi veri, poi la sua stella scende su quella
// della Panoramica. Se il PC non ha una scheda grafica che regge WebGL, se è chiesto meno movimento o la grafica leggera, si
// va dritti all'interfaccia.

/** film = montaggio; largo = si aspetta l'analisi; chiusa = sotto c'è l'interfaccia e il film svanisce; finita = resta l'interfaccia. */
export type FaseApertura = 'film' | 'largo' | 'chiusa' | 'finita';
export type StatoApertura = 'attesa' | 'pronta' | 'errore';

const CHIAVE = 'polaris.apertura';

/** Una volta per finestra: non quando la pagina si ricarica né quando Polaris si riapre sul trasferimento. */
export const daAprire = (o: { diretta: boolean; vista: boolean; ridotto: boolean; leggera: boolean }) => !o.diretta && !o.vista && !o.ridotto && !o.leggera;

export function faseIniziale(diretta: boolean): FaseApertura {
  let vista = false;
  try {
    vista = sessionStorage.getItem(CHIAVE) === '1';
  } catch {
    /* archiviazione non disponibile: si apre a ogni caricamento */
  }
  const ridotto = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return daAprire({ diretta, vista, ridotto, leggera: readFxPref() === 'lite' }) ? 'film' : 'finita';
}

/** agente: undefined = non si sa ancora, false = dati dimostrativi. */
export function statoApertura(o: { agente: boolean | undefined; rapporto: boolean; inCorso: boolean; errore: boolean }): StatoApertura {
  if (o.errore) return 'errore';
  return o.agente !== undefined && o.rapporto && !o.inCorso ? 'pronta' : 'attesa';
}

const finito = (p: ProgressStep) => p.state === 'done' || p.state === 'error';

/** Il testo sotto la ripresa: l'elemento inquadrato, poi la misura che l'agente sta facendo davvero. */
export function didascalia(c: Copione, t: number, passi: ProgressStep[]): string {
  if (t < INIZI[0] || t >= c.unione) return '';
  const i = inScena(t);
  if (i >= 0) return ELEMENTI[i].nome;
  return passi.find((p) => p.state === 'running')?.label ?? (passi.length && passi.every(finito) ? 'Ultimi controlli' : '');
}

/** Fotogrammi più lenti di così (mediana, ms): la ripresa dopo ha meno puntini e meno pixel. */
const LENTO = 22;
/** Anche al minimo va a scatti: meglio l'interfaccia. */
const TROPPO = 50;
const MINIMA = 0.35;
/** La musica sotto la scelta della struttura, che ferma la ripresa. */
const SOTTOVOCE = 0.25;
/** Il fondo del film (rete.ts). */
const NERO = '#030407';

export function Apertura({ stato, passi, cielo, onFase }: { stato: StatoApertura; passi: ProgressStep[]; cielo: MutableRefObject<Cielo | null>; onFase: (f: FaseApertura) => void }) {
  const film = useRef<HTMLCanvasElement>(null);
  const davanti = useRef<HTMLCanvasElement>(null);
  const [testo, setTesto] = useState('');
  /** Il film se ne va: `via` se è stato saltato o non è riuscito, `arrivata` se la stella è al suo posto. */
  const [via, setVia] = useState<'' | 'via' | 'arrivata'>('');
  const [suoni, setSuoni] = useSound();
  const colonna = useRef<Musica>();
  const vivo = useRef({ stato, passi, onFase });
  vivo.current = { stato, passi, onFase };

  // L'interfaccia compare sotto mentre l'apertura svanisce (apertura.css): in fretta se è saltata, piano se la stella è arrivata.
  useEffect(() => {
    if (!via) return;
    colonna.current?.fine();
    vivo.current.onFase('chiusa');
    const t = setTimeout(() => vivo.current.onFase('finita'), via === 'via' ? 280 : 900);
    return () => clearTimeout(t);
  }, [via]);

  useEffect(() => {
    try {
      sessionStorage.setItem(CHIAVE, '1');
    } catch {
      /* archiviazione non disponibile */
    }
    sospendiMisura(true);
    const cv = davanti.current!, ctx = cv.getContext('2d');
    const css = getComputedStyle(document.documentElement);
    const colore = (n: string) => css.getPropertyValue(n).trim();
    const tinte = { fondo: colore('--bg'), marchio: colore('--logo-main'), ciano: colore('--logo-accent') };
    let rete: Rete | null = null, posto: Posto | undefined, finestra = '';
    let copione = copioneVero(), t = 0, prima = 0, quadro = 0, largo = false, scritto = '', ferma = '';
    let qualita = 1, prossima = 1, tempi: number[] = [], ripresa = -2;
    const suona = (colonna.current = musica());

    const smetti = () => {
      cancelAnimationFrame(quadro);
      setVia('via');
    };
    const passo = (ora: number) => {
      quadro = requestAnimationFrame(passo);
      try {
        disegna(ora);
      } catch (e) {
        console.error(e); // un difetto dell'apertura non deve lasciare fuori dall'app
        smetti();
      }
    };
    const disegna = (ora: number) => {
      if (vivo.current.stato === 'errore' || !ctx) return smetti();
      // La rete si costruisce a marchio già sullo schermo: qui il blocco di qualche decimo non si vede.
      if (prima && !rete) {
        rete = creaRete(film.current!, true);
        if (!rete) return smetti();
        prima = performance.now();
        return;
      }
      // Con la scelta della struttura aperta la ripresa resta ferma: riparte, unione compresa, quando si è scelto.
      const dialogo = !!document.querySelector('.modal-portal');
      suona.livello(dialogo ? SOTTOVOCE : 1);
      if (dialogo) return void (prima = ora);
      const da = t, dt = prima ? Math.max(0, ora - prima) : 0;
      prima = ora;
      t += Math.min(dt, 250) / 1000; // dopo una pausa (finestra ridotta a icona) il film riprende da dov'era
      copione = prosegui(copione, t, vivo.current.passi.filter(finito).map((p) => p.id), vivo.current.stato === 'pronta');
      suona.avanza(copione, da, t);

      const W = window.innerWidth, H = window.innerHeight, d = Math.min(2, window.devicePixelRatio || 1), u = t - copione.unione;
      tempi.push(dt);
      if (tempi.length === 24) {
        const mediana = tempi.sort((a, b) => a - b)[12];
        tempi = [];
        if (mediana > TROPPO && qualita <= MINIMA) return smetti();
        if (mediana > LENTO) prossima = Math.max(MINIMA, qualita * 0.7);
      }
      const n = inScena(t);
      if (n !== ripresa) {
        ripresa = n; // la qualità cambia solo sullo stacco, dove non si nota
        qualita = prossima;
      }

      if (!largo && t >= LARGO) {
        largo = true;
        vivo.current.onFase('largo');
      }
      // La stella scende sulla sua gemella nella pagina, dove sta in questa finestra. Dietro resta il nero del film.
      if (u >= SCENDE && finestra !== `${W}x${H}`) {
        finestra = `${W}x${H}`;
        posto = cielo.current?.posto?.();
        if (!posto) return smetti();
        cv.parentElement!.style.background = NERO;
      }
      if (posto) film.current!.style.transform = `translate(${(posto.x - W / 2) * discesa(copione, t)}px, ${(posto.y - H / 2) * discesa(copione, t)}px)`;
      if (rete && facciata(t) > 0) rete.disegna(fotogramma(copione, t, W, H, posto), Math.round(W * d * qualita), Math.round(H * d * qualita), qualita);
      // La facciata si ridisegna solo quando si muove.
      const chiave = [W, H, facciata(t), bande(W, H, copione, t)].join();
      if (chiave !== ferma) {
        ferma = chiave;
        if (cv.width !== W * d || cv.height !== H * d) {
          cv.width = W * d;
          cv.height = H * d;
          const b = bande(W, H);
          cv.parentElement!.style.setProperty('--sotto', `${b >= 60 ? b / 2 - 22 : 24}px`);
        }
        ctx.setTransform(d, 0, 0, d, 0, 0);
        disegnaDavanti(ctx, copione, t, W, H, tinte);
      }
      const nuovo = didascalia(copione, t, vivo.current.passi);
      if (nuovo !== scritto) setTesto((scritto = nuovo));
      if (u >= CHIUSO) {
        cancelAnimationFrame(quadro);
        cielo.current?.svela();
        setVia('arrivata');
      }
    };
    quadro = requestAnimationFrame(passo);

    const tasto = (e: KeyboardEvent) => {
      if ((e.key !== 'Escape' && e.key !== 'Enter' && e.key !== ' ') || document.querySelector('.modal-portal')) return;
      if (e.key !== 'Escape' && (e.target as Element).closest?.('.apertura-suoni')) return; // lì Invio e spazio premono il pulsante
      e.preventDefault();
      smetti();
    };
    window.addEventListener('keydown', tasto);
    // A finestra ridotta a icona i fotogrammi si fermano: senza film la musica tace, e torna col primo fotogramma.
    const nascosta = () => document.hidden && suona.livello(0);
    document.addEventListener('visibilitychange', nascosta);
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener('keydown', tasto);
      document.removeEventListener('visibilitychange', nascosta);
      suona.fine();
      rete?.libera();
      sospendiMisura(false);
    };
  }, [cielo]);

  const fatti = passi.filter(finito).length;
  const incorso = passi.find((p) => p.state === 'running')?.label;
  return (
    <div className={`apertura ${via}`}>
      <canvas ref={film} aria-hidden="true" />
      <canvas ref={davanti} aria-hidden="true" />
      <p className="sr-only" role="status">
        {stato === 'attesa' ? `Analisi di PC e rete in corso${incorso ? `: ${incorso}` : ''}` : 'Analisi completata'}
      </p>
      <p className="apertura-testo" aria-hidden="true">
        {testo}
        {testo && testo === incorso && (
          <span>
            {fatti} di {passi.length}
          </span>
        )}
      </p>
      <button
        type="button"
        className="apertura-suoni"
        onClick={() => setSuoni(!suoni)}
        aria-pressed={suoni}
        aria-label="Suoni"
        title={suoni ? 'Suoni attivi: clic per spegnerli' : 'Suoni spenti: clic per accenderli'}
      >
        {suoni ? <Volume2 size={20} aria-hidden /> : <VolumeX size={20} aria-hidden />}
      </button>
      <button type="button" className="apertura-salta" onClick={() => setVia('via')}>
        Salta
      </button>
    </div>
  );
}
