import { ascoltaSuoni, audio, soundOn } from '../sound';
import { costellazione, sala, type Battuta } from './colonna';

// La colonna sonora dentro l'app: stesso contesto e stesso interruttore degli altri suoni, volume suo.

const VOLUME = 0.45;
/** Quanto dura la coda dell'ultimo accordo, in millisecondi. */
const CODA = 5000;

export type Musica = ReturnType<typeof musica>;

export function musica() {
  let viva: { ctx: AudioContext; uscita: GainNode; suona: (b: Battuta) => void } | null = null;
  let forte = 1, chiusa = false;
  const accendi = () => {
    const ctx = soundOn() && !chiusa && !viva ? audio() : null;
    if (!ctx) return;
    try {
      const uscita = ctx.createGain();
      uscita.gain.value = VOLUME * forte;
      uscita.connect(ctx.destination);
      viva = { ctx, uscita, suona: costellazione(sala(ctx, uscita)) };
    } catch (e) {
      console.error(e); // un difetto dell'audio non deve lasciare fuori dall'app
    }
  };
  const sfuma = () => {
    if (!viva) return;
    const { ctx, uscita, suona } = viva;
    viva = null;
    uscita.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    suona({ che: 'tace' });
    setTimeout(() => uscita.disconnect(), 1000);
  };
  const lascia = ascoltaSuoni(() => (soundOn() ? accendi() : sfuma()));
  accendi();

  return {
    /** Suona quello che è successo nel film dall'ultima volta. Se il browser aspetta ancora un clic si salta, senza recuperi. */
    batti(v: Battuta[]) {
      if (viva?.ctx.state !== 'running') return;
      for (const b of v) {
        viva.suona(b);
        if (b.che === 'chiusa') chiusa = true;
      }
    },
    /** 1 = piena; di meno quando il film si ferma. Si può chiamare a ogni fotogramma. */
    livello(k: number) {
      if (k === forte) return;
      forte = k;
      viva?.uscita.gain.setTargetAtTime(VOLUME * k, viva.ctx.currentTime, 0.2);
    },
    /** Il film non c'è più: saltato, la musica sfuma; arrivato in fondo, l'ultimo accordo si spegne da solo. */
    fine() {
      const basta = () => {
        sfuma();
        lascia();
      };
      if (chiusa) setTimeout(basta, CODA);
      else basta();
    },
  };
}
