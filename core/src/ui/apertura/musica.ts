import { carica, type Nastro } from '../audio/file';
import { GIRO_ATTESA } from '../audio/indice';
import { ascoltaSuoni, audio, play, soundOn, VOLUME } from '../sound';
import { branoA, misuratiTra, pienezza, type Brano } from './colonna';
import { CHIUSO, FIGURA, LARGO, type Copione } from './regia';

// La colonna sonora dentro l'app: stesso contesto e stesso interruttore degli altri suoni.

/** Quanto suona il finale dopo che la stella si è chiusa, in millisecondi. */
const CODA = 7500;
/** Il brano dopo si attacca un decimo di secondo prima, sull'orologio dell'audio: così cade sul battito e non sul fotogramma. */
const ANTICIPO = 0.12;
/** Oltre questo scarto dal film, in secondi, la musica torna al suo posto: succede solo dopo una pausa. */
const SCARTO = 0.1;
/** L'attesa passa da un filtro: con niente di misurato si sentono solo i bassi, con tutto è intera. In hertz. */
const CHIUSA = 700, APERTA = 18000;

interface Viva {
  nome: Brano;
  /** L'istante, sull'orologio dell'audio, in cui il film era al secondo zero. I brani lo condividono: uno finisce dove l'altro comincia. */
  zero: number;
  /** Quando ha cominciato a suonare. */
  via: number;
  sorgente: AudioBufferSourceNode;
  volume: GainNode;
  /** L'attesa, che a ogni elemento misurato si apre e si alza. */
  filtro?: BiquadFilterNode;
  strato?: GainNode;
  piena?: number;
}

export type Musica = ReturnType<typeof musica>;

export function musica() {
  const nastri: Partial<Record<Nastro, AudioBuffer>> = {};
  let ctx: AudioContext | null = null, uscita: GainNode | null = null, viva: Viva | null = null;
  let partite: AudioBufferSourceNode[] = [], forte = 1, chiusa = false, finita = false;
  /** Gli elementi misurati che devono ancora suonare: finiti insieme, suonano uno dopo l'altro come le note di «Artemis». */
  const daSuonare: number[] = [];
  let prossima = 0;

  const accendi = () => {
    if (finita || !soundOn() || !(ctx = audio())) return;
    uscita = ctx.createGain();
    uscita.gain.value = VOLUME * forte;
    uscita.connect(ctx.destination);
    for (const f of ['inizio', 'attesa', 'finale'] as const) if (!nastri[f]) carica(ctx, f).then((b) => (nastri[f] = b), (e) => console.error(e)); // senza musica il film va avanti
  };
  const lascia = (v: Viva, quando: number, k: number) => {
    v.volume.gain.setTargetAtTime(0, quando, k);
    v.sorgente.stop(quando + 8 * k);
  };
  /** Fa partire un brano cominciato (o che comincerà) all'istante `da`. */
  const attacca = (nome: Brano, da: number, zero: number) => {
    const nastro = nastri[nome], t = Math.max(ctx!.currentTime + 0.005, da), dentro = t - da, gira = nome === 'attesa';
    if (!nastro) return; // non è ancora arrivato: si riprova al prossimo fotogramma, dal punto giusto
    // L'inizio sfuma da solo dentro l'attesa, che è lo stesso punto del brano; negli altri casi quello che c'era si spegne.
    if (viva && !(viva.nome === 'inizio' && gira && t - viva.zero > LARGO - 0.2)) lascia(viva, t, viva.nome === nome ? 0.03 : 0.08);
    const volume = ctx!.createGain(), entra = gira ? 0.35 : dentro > 0.02 ? 0.05 : 0;
    volume.gain.setValueAtTime(entra ? 0 : 1, t);
    if (entra) volume.gain.linearRampToValueAtTime(1, t + entra);
    volume.connect(uscita!);
    const s = ctx!.createBufferSource();
    s.buffer = nastro;
    viva = { nome, zero, via: t, volume, sorgente: s };
    partite.push(s);
    if (!gira) {
      s.connect(volume);
      return s.start(t, dentro);
    }
    // Comincia com'è l'inizio, tutta aperta; poi la muove avanza().
    viva.filtro = ctx!.createBiquadFilter();
    viva.filtro.frequency.setValueAtTime(APERTA, t);
    viva.strato = ctx!.createGain();
    viva.strato.gain.setValueAtTime(1, t);
    s.connect(viva.filtro).connect(viva.strato).connect(volume);
    s.loop = true;
    s.loopStart = GIRO_ATTESA.margine;
    s.loopEnd = GIRO_ATTESA.margine + GIRO_ATTESA.dura;
    s.start(t, GIRO_ATTESA.margine + (dentro % GIRO_ATTESA.dura));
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
      const ora = ctx.currentTime, zero = viva && Math.abs(viva.zero - (ora - a)) <= SCARTO ? viva.zero : ora - a, [nome, inizio] = branoA(c, a + ANTICIPO);
      if (viva?.nome !== nome || viva.zero !== zero) attacca(nome, zero + inizio, zero);
      daSuonare.push(...misuratiTra(c, da, a));
      if (daSuonare.length && ora >= prossima) {
        play('misura', { i: daSuonare.shift() });
        prossima = ora + FIGURA / 6;
      }
      const piena = pienezza(c, a);
      if (!viva?.filtro || viva.piena === piena) return;
      viva.piena = piena;
      const quando = Math.max(ora, viva.via);
      viva.filtro.frequency.setTargetAtTime(CHIUSA * (APERTA / CHIUSA) ** piena, quando, 0.6);
      viva.strato!.gain.setTargetAtTime(0.5 + 0.5 * piena, quando, 0.6);
    },
    /** 1 = piena; di meno quando il film si ferma. Si può chiamare a ogni fotogramma. */
    livello(k: number) {
      if (k === forte) return;
      forte = k;
      if (!uscita || !ctx) return;
      uscita.gain.setTargetAtTime(VOLUME * k, ctx.currentTime, 0.2);
      // Il montaggio si è fermato: sotto resta l'attesa, che può durare quanto vuole. Quando riparte, avanza() torna all'inizio.
      if (k && k < 1 && viva?.nome === 'inizio') attacca('attesa', ctx.currentTime, -Infinity);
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
