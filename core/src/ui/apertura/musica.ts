import { carica, type Nastro } from '../audio/file';
import { GIRO_ATTESA } from '../audio/indice';
import { ascoltaSuoni, audio, play, soundOn, VOLUME } from '../sound';
import { branoA, misuratiTra, pienezza, type Brano } from './colonna';
import { CHIUSO, LARGO, type Copione } from './regia';

// La colonna sonora dentro l'app: stesso contesto e stesso interruttore degli altri suoni.

/** Quanto suona il finale dopo che la stella si è chiusa, in millisecondi. */
const CODA = 11000;
/** Il brano dopo si attacca un decimo di secondo prima, sull'orologio dell'audio: così cade sul battito e non sul fotogramma. */
const ANTICIPO = 0.12;
/** Oltre questo scarto dal film, in secondi, la musica torna al suo posto: succede solo dopo una pausa. */
const SCARTO = 0.1;

interface Viva {
  nome: Brano;
  /** L'istante, sull'orologio dell'audio, in cui il brano è cominciato (o sarebbe cominciato). */
  da: number;
  sorgenti: AudioBufferSourceNode[];
  volume: GainNode;
  /** Lo strato dell'attesa che si riempie. */
  strato?: GainNode;
  piena?: number;
}

export type Musica = ReturnType<typeof musica>;

export function musica() {
  const nastri: Partial<Record<Nastro, AudioBuffer>> = {};
  let ctx: AudioContext | null = null, uscita: GainNode | null = null, viva: Viva | null = null;
  let partite: AudioBufferSourceNode[] = [], forte = 1, chiusa = false, finita = false;

  const accendi = () => {
    if (finita || !soundOn() || !(ctx = audio())) return;
    uscita = ctx.createGain();
    uscita.gain.value = VOLUME * forte;
    uscita.connect(ctx.destination);
    for (const f of ['inizio', 'attesa', 'piena', 'finale'] as const) if (!nastri[f]) carica(ctx, f).then((b) => (nastri[f] = b), (e) => console.error(e)); // senza musica il film va avanti
  };
  const lascia = (v: Viva, quando: number, k: number) => {
    v.volume.gain.setTargetAtTime(0, quando, k);
    v.sorgenti.forEach((s) => s.stop(quando + 8 * k));
  };
  /** Fa partire un brano cominciato (o che comincerà) all'istante `da`. */
  const attacca = (nome: Brano, da: number) => {
    const nastro = nastri[nome], sopra = nastri.piena, t = Math.max(ctx!.currentTime + 0.005, da), dentro = t - da, gira = nome === 'attesa';
    if (!nastro || (gira && !sopra)) return; // non è ancora arrivato: si riprova al prossimo fotogramma, dal punto giusto
    // La coda dell'inizio suona sopra l'attesa; negli altri casi quello che c'era si spegne.
    if (viva && !(viva.nome === 'inizio' && gira && t - viva.da > LARGO - 0.2)) lascia(viva, t, viva.nome === nome ? 0.03 : 0.08);
    const volume = ctx!.createGain(), entra = gira ? 0.35 : dentro > 0.02 ? 0.05 : 0;
    volume.gain.setValueAtTime(entra ? 0 : 1, t);
    if (entra) volume.gain.linearRampToValueAtTime(1, t + entra);
    volume.connect(uscita!);
    viva = { nome, da, volume, sorgenti: [] };
    const suona = (b: AudioBuffer, verso: AudioNode) => {
      const s = ctx!.createBufferSource();
      s.buffer = b;
      s.connect(verso);
      if (gira) {
        s.loop = true;
        s.loopStart = GIRO_ATTESA.margine;
        s.loopEnd = GIRO_ATTESA.margine + GIRO_ATTESA.dura;
      }
      s.start(t, gira ? GIRO_ATTESA.margine + (dentro % GIRO_ATTESA.dura) : dentro);
      viva!.sorgenti.push(s);
      partite.push(s);
    };
    suona(nastro, volume);
    if (!gira) return;
    viva.strato = ctx!.createGain();
    viva.strato.gain.setValueAtTime(0, t);
    viva.strato.connect(volume);
    suona(sopra!, viva.strato);
  };
  const sfuma = () => {
    if (!ctx || !uscita) return;
    const g = uscita;
    uscita = null;
    g.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    for (const s of partite) s.stop(ctx.currentTime + 0.6);
    partite = [];
    viva = null;
    setTimeout(() => g.disconnect(), 1000);
  };
  const smetti = ascoltaSuoni(() => (soundOn() ? uscita || accendi() : sfuma()));
  accendi();

  return {
    /** Tiene la musica sul film, che va da `da` a `a`. Se il browser aspetta ancora un clic non suona, e poi entra dal punto giusto. */
    avanza(c: Copione, da: number, a: number) {
      chiusa = a >= c.unione + CHIUSO;
      if (!uscita || ctx?.state !== 'running') return;
      const ora = ctx.currentTime, [nome, inizio] = branoA(c, a + ANTICIPO), quando = ora + inizio - a;
      if (viva?.nome !== nome || Math.abs(viva.da - quando) > SCARTO) attacca(nome, quando);
      for (const i of misuratiTra(c, da, a)) play('misura', { i });
      const piena = pienezza(c, a);
      if (viva?.strato && viva.piena !== piena) viva.strato.gain.setTargetAtTime((viva.piena = piena), ora, 0.5);
    },
    /** 1 = piena; di meno quando il film si ferma. Si può chiamare a ogni fotogramma. */
    livello(k: number) {
      if (k === forte) return;
      forte = k;
      if (!uscita || !ctx) return;
      uscita.gain.setTargetAtTime(VOLUME * k, ctx.currentTime, 0.2);
      // Il montaggio si è fermato: sotto resta l'attesa, che può durare quanto vuole. Quando riparte, avanza() torna all'inizio.
      if (k && k < 1 && viva?.nome === 'inizio') attacca('attesa', ctx.currentTime);
    },
    /** Il film non c'è più: saltato, la musica sfuma; arrivato in fondo, il finale si spegne da solo. */
    fine() {
      finita = true;
      const basta = () => {
        sfuma();
        smetti();
      };
      if (chiusa) setTimeout(basta, CODA);
      else basta();
    },
  };
}
