// La musica del film quando è un brano solo, lungo quanto l'analisi finta della pagina: la stella nasce a 15,41 secondi.
// Si usa con `node monta.mjs <cartella> <brano>`; ha le stesse funzioni di core/src/ui/apertura/musica.ts.
import { carica } from '../../../../core/src/ui/audio/file';
import { ascoltaSuoni, audio, soundOn, VOLUME } from '../../../../core/src/ui/sound';

export function musica() {
  const ctx = audio();
  let b = null, viva = null, forte = 1, finita = false;
  if (ctx) carica(ctx, 'brano').then((q) => (b = q), (e) => console.error(e));
  const lascia = (k) => {
    if (!viva) return;
    viva.g.gain.setTargetAtTime(0, ctx.currentTime, k);
    viva.s.stop(ctx.currentTime + 8 * k);
    viva = null;
  };
  const smetti = ascoltaSuoni(() => soundOn() || lascia(0.08));
  return {
    avanza(_c, _da, a) {
      if (finita || !b || !soundOn() || ctx.state !== 'running' || a >= b.duration) return;
      if (viva && Math.abs(ctx.currentTime - viva.da - a) < 0.1) return;
      lascia(0.03);
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = b;
      s.connect(g).connect(ctx.destination);
      g.gain.setValueAtTime(0, ctx.currentTime);
      g.gain.linearRampToValueAtTime(VOLUME * forte, ctx.currentTime + 0.05);
      s.start(0, a);
      viva = { s, g, da: ctx.currentTime - a };
    },
    livello(k) {
      forte = k;
      viva?.g.gain.setTargetAtTime(VOLUME * k, ctx.currentTime, 0.2);
    },
    /** Se il film è arrivato in fondo il brano finisce da solo. */
    fine() {
      finita = true;
      if (!viva || ctx.currentTime - viva.da < 17) lascia(0.08);
      smetti();
    },
  };
}
