import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { ProgressStep } from '../api';
import type { Cielo } from '../cielo/cielo';
import { haLuce, luceLenta } from '../cielo/luce';
import { Leva } from '../cielo/menu';
import { readFxPref, sospendiMisura } from '../fx';
import { useSound } from '../sound';
import './apertura.css';
import { Danza } from './danza';
import { musica, type Musica } from './musica';
import { TELEFONO, useIndietro } from '../telefono';
import { CHIUSO, copioneVero, LARGO, prosegui, SCENDE, type Posto } from './regia';

// L'apertura dentro l'app: copre l'analisi che parte all'avvio e ne segue i passi veri, poi la sua stella scende su quella
// della Panoramica. Se il PC non ha una scheda grafica che regge WebGL, se è chiesto meno movimento o la grafica leggera, si
// va dritti all'interfaccia.

/** film = arrivano i componenti; largo = si aspetta l'analisi; chiusa = sotto c'è l'interfaccia e il film svanisce; finita = resta l'interfaccia. */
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
const incorso = (passi: ProgressStep[]) => passi.find((p) => p.state === 'running')?.label;
/** Sotto i giri: la misura che l'agente sta facendo davvero. */
export const didascalia = (stato: StatoApertura, passi: ProgressStep[]) => (stato !== 'attesa' ? '' : incorso(passi) ?? (passi.length && passi.every(finito) ? 'Ultimi controlli' : ''));

/** Fotogrammi così lenti (mediana, ms) che va a scatti: meglio l'interfaccia. */
const TROPPO = 50;
/** La musica sotto la scelta della struttura, che ferma il film. */
const SOTTOVOCE = 0.25;

export function Apertura({ stato, passi, cielo, onFase }: { stato: StatoApertura; passi: ProgressStep[]; cielo: MutableRefObject<Cielo | null>; onFase: (f: FaseApertura) => void }) {
  const tela = useRef<HTMLCanvasElement>(null);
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
    let film: Danza | null = null, sede: Posto | undefined, finestra = '';
    let copione = copioneVero(), t = 0, prima = 0, quadro = 0, largo = false, tempi: number[] = [];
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
      if (vivo.current.stato === 'errore' || !haLuce() || luceLenta()) return smetti();
      if (!film) Object.assign(tela.current!, { film: (film = new Danza(tela.current!)) }); // sulla tela, per prove/cielo.cjs
      // Con la scelta della struttura aperta il film resta fermo: riparte, unione compresa, quando si è scelto.
      const dialogo = !!document.querySelector('.modal-portal');
      suona.livello(dialogo ? SOTTOVOCE : 1);
      if (dialogo) return void (prima = ora);
      const da = t, dt = prima ? Math.max(0, ora - prima) : 0;
      prima = ora;
      t += Math.min(dt, 250) / 1000; // dopo una pausa (finestra ridotta a icona) il film riprende da dov'era
      copione = prosegui(copione, t, vivo.current.passi.filter(finito).map((p) => p.id), vivo.current.stato === 'pronta');
      suona.avanza(copione, da, t);
      tempi.push(dt);
      if (tempi.length === 24) {
        const mediana = tempi.sort((a, b) => a - b)[12];
        tempi = [];
        if (mediana > TROPPO) return smetti();
      }
      if (!largo && t >= LARGO) {
        largo = true;
        vivo.current.onFase('largo');
      }
      // La stella scende sulla sua gemella nella pagina, dove sta in questa finestra.
      const misura = `${window.innerWidth}x${window.innerHeight}`;
      if (t >= copione.unione + SCENDE && finestra !== misura) {
        finestra = misura;
        sede = cielo.current?.posto?.();
        if (!sede) return smetti();
      }
      film.F.chiaro = !!cielo.current?.F.chiaro;
      film.fotogramma(copione, t, t - da, sede);
      if (t < copione.unione + CHIUSO) return;
      cancelAnimationFrame(quadro);
      cielo.current?.svela(film);
      setVia('arrivata');
    };
    quadro = requestAnimationFrame(passo);

    const tasto = (e: KeyboardEvent) => {
      if ((e.key !== 'Escape' && e.key !== 'Enter' && e.key !== ' ') || document.querySelector('.modal-portal')) return;
      if (e.key !== 'Escape' && (e.target as Element).closest?.('.leva')) return; // lì Invio e spazio premono l'interruttore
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
      sospendiMisura(false);
    };
  }, [cielo]);

  useIndietro(() => setVia('via'));
  const misura = incorso(passi);
  return (
    <div className={`apertura ${via}`}>
      <canvas ref={tela} aria-hidden="true" />
      <p className="sr-only" role="status">
        {stato === 'attesa' ? `Analisi ${TELEFONO ? 'di telefono e rete' : 'di PC e rete'} in corso${misura ? `: ${misura}` : ''}` : 'Analisi completata'}
      </p>
      <p className="apertura-testo" aria-hidden="true">
        {didascalia(stato, passi)}
        {stato === 'attesa' && misura && (
          <span>
            {passi.filter(finito).length} di {passi.length}
          </span>
        )}
      </p>
      <Leva su={suoni} onSu={setSuoni}>
        Suoni
      </Leva>
      <button type="button" className="tasto" onClick={() => setVia('via')}>
        Salta
      </button>
    </div>
  );
}
