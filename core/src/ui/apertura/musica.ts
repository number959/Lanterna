import { ascoltaSuoni, audio, soundOn } from '../sound';
import { sala } from '../strumenti';
import { battute, stellaPolare } from './colonna';
import { passi, quandoPasso, type Copione } from './regia';

// La colonna sonora dentro l'app: stesso contesto e stesso interruttore degli altri suoni, volume suo.

const VOLUME = 0.45;
/** Quanto dura la coda dell'ultimo accordo, in millisecondi. */
const CODA = 6500;
/** Il ritmo si scrive un decimo di secondo prima, sull'orologio dell'audio: così non balla con i fotogrammi. */
const ANTICIPO = 0.12;

export type Musica = ReturnType<typeof musica>;

export function musica() {
  let viva: { ctx: AudioContext; uscita: GainNode; suona: ReturnType<typeof stellaPolare> } | null = null;
  let forte = 1, chiusa = false, scritto = 0, scarto = -Infinity;
  const accendi = () => {
    const ctx = soundOn() && !chiusa && !viva ? audio() : null;
    if (!ctx) return;
    try {
      const uscita = ctx.createGain();
      uscita.gain.value = VOLUME * forte;
      uscita.connect(ctx.destination);
      viva = { ctx, uscita, suona: stellaPolare(sala(ctx, uscita)) };
    } catch (e) {
      console.error(e); // un difetto dell'audio non deve lasciare fuori dall'app
    }
  };
  const sfuma = () => {
    if (!viva) return;
    const { ctx, uscita, suona } = viva;
    viva = null;
    uscita.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    suona.batti({ che: 'tace' });
    setTimeout(() => uscita.disconnect(), 1000);
  };
  const lascia = ascoltaSuoni(() => (soundOn() ? accendi() : sfuma()));
  accendi();

  return {
    /** Suona quello che succede nel film tra `da` e `a`. Se il browser aspetta ancora un clic si salta, senza recuperi. */
    avanza(c: Copione, da: number, a: number) {
      const prima = Math.max(scritto, da);
      scritto = a + ANTICIPO;
      if (viva?.ctx.state !== 'running') return;
      const { ctx, suona } = viva;
      for (const b of battute(c, da, a)) {
        suona.batti(b);
        if (b.che === 'chiusa') chiusa = true;
      }
      // L'orologio dell'audio avanza a scatti e resta sempre un po' indietro: la distanza giusta dal film è la più grande vista.
      const ora = ctx.currentTime - a;
      scarto = ora < scarto - 0.05 ? ora : Math.max(ora, scarto - 0.00002);
      for (const k of passi(c, prima, scritto)) suona.passo(k, c, Math.max(ctx.currentTime + 0.005, quandoPasso(k) + scarto));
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
