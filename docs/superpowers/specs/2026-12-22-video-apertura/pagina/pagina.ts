// Trenta video per Polaris: si tocca una fotografia e il video parte a tutto schermo con Artemis. Alla fine resta la stella.
import { FILM, FINE, forza, fotogramma } from '../film';
import { haLuce, Scena } from '../../../../../core/src/ui/cielo/luce';

const $ = <T extends HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
const mondo = globalThis as unknown as { tetto: number }, nav = navigator as Navigator & { audioSession?: { type: string } };
/** La musica si abbassa tra questi due secondi, dopo che la stella si è accesa. Oltre RIPOSO il disegno si ferma. */
const SFUMA = [22.2, 25.4], RIPOSO = 60;
const luce = haLuce(), sala = $('.sala'), tela = $<HTMLCanvasElement>('canvas', sala), F = new Scena(tela);

// ---- I segnati
let segnati = new Set<number>();
try { segnati = new Set(JSON.parse(localStorage.getItem('polaris.video') || '[]')); } catch { /* solo per questa volta */ }
const video = [...document.querySelectorAll<HTMLElement>('.video')], nome = (n: number) => FILM[n - 1].nome;
const segna = () => {
  video.forEach((v) => $('.segna', v).setAttribute('aria-pressed', String(segnati.has(+v.dataset.n!))));
  const v = [...segnati].sort((a, b) => a - b), r = $('.segnati');
  r.hidden = !v.length;
  r.replaceChildren('I tuoi:', ...v.map((n) => Object.assign(document.createElement('button'), { type: 'button', textContent: String(n), ariaLabel: `Guarda il ${n}, ${nome(n)}`, onclick: () => void parti(n) })));
  if (quale) $('.voto', sala).setAttribute('aria-pressed', String(segnati.has(quale)));
};
const cambia = (n: number) => {
  if (!segnati.delete(n)) segnati.add(n);
  try { localStorage.setItem('polaris.video', JSON.stringify([...segnati])); } catch { /* resta solo adesso */ }
  segna();
};

// ---- La musica
let ctx: AudioContext | null = null, voce: { s: AudioBufferSourceNode; g: GainNode } | null = null, nastro: AudioBuffer | null = null;
let file: Promise<ArrayBuffer> | null = null;
const prendi = () => (file ??= fetch('audio/artemis.mp3').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).catch((e) => { file = null; throw e; }));
const zitta = () => { if (!voce || !ctx) return; const { s, g } = voce, t = ctx.currentTime; voce = null; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.05); s.stop(t + 0.35); };

// ---- Il video
let quale = 0, chiamata = 0, inizio = 0, tempi: number[] = [], prima = 0;
const testo = (s: string, t: string) => { const e = $(s, sala); if (e.textContent !== t) e.textContent = t; };
const giro = (q: number) => (ora: number) => {
  if (q !== chiamata || !quale) return;
  const t = Math.max(0, (ora - inizio) / 1000);
  fotogramma(F, FILM[quale - 1], t, forza(t));
  // Se il telefono fatica, si disegna con meno punti: il movimento viene prima.
  if (prima) tempi.push(ora - prima);
  prima = ora;
  if (tempi.length === 24) { const m = tempi.sort((a, b) => a - b)[12]; tempi = []; if (m > 24) mondo.tetto = Math.max(0.6, mondo.tetto * 0.78); }
  if (t > FINE - 1) sala.classList.add('finito');
  if (t < RIPOSO) requestAnimationFrame(giro(q));
};
async function parti(n: number) {
  const q = ++chiamata;
  if (!luce) return void ($('.senza').hidden = false);
  if (nav.audioSession) nav.audioSession.type = 'playback';
  try { ctx ??= new AudioContext(); void ctx.resume(); } catch { /* senza suono */ } // dentro il tocco: il telefono lo vuole così
  zitta();
  quale = n;
  if (sala.hidden) { sala.hidden = false; document.documentElement.classList.add('ferma'); $('.fuori', sala).focus({ preventScroll: true }); }
  sala.classList.remove('finito');
  testo('.titolo b', `${n}. ${nome(n)}`);
  testo('.titolo span', '');
  segna();
  tela.getContext('2d')!.clearRect(0, 0, tela.width, tela.height);
  const lenta = setTimeout(() => q === chiamata && testo('.titolo span', 'Arriva la musica…'), 500);
  if (ctx && !nastro) try { nastro = await ctx.decodeAudioData((await prendi()).slice(0)); } catch { if (q === chiamata) testo('.titolo span', 'La musica non si apre: il video parte muto.'); }
  clearTimeout(lenta);
  if (q !== chiamata) return;
  if (nastro) testo('.titolo span', '');
  // I conti che si fanno una volta sola: prima di partire, così il primo secondo non scatta.
  F.muto = true; fotogramma(F, FILM[n - 1], FILM[n - 1].posa, 0.5); F.muto = false;
  let ritardo = 0.06;
  if (ctx && nastro) {
    const s = ctx.createBufferSource(), g = ctx.createGain(), da = ctx.currentTime + ritardo;
    s.buffer = nastro;
    s.connect(g).connect(ctx.destination);
    g.gain.setValueAtTime(1, da + SFUMA[0]);
    g.gain.linearRampToValueAtTime(0, da + SFUMA[1]);
    s.start(da);
    s.stop(da + SFUMA[1] + 0.1);
    voce = { s, g };
    ritardo += Math.min(0.4, ctx.outputLatency || 0); // cuffie senza filo: l'immagine aspetta il suono
  }
  inizio = performance.now() + ritardo * 1000;
  tempi = []; prima = 0;
  requestAnimationFrame(giro(q));
}
const chiudi = () => {
  if (!quale) return;
  chiamata++;
  zitta();
  const v = video[quale - 1];
  quale = 0;
  sala.hidden = true;
  document.documentElement.classList.remove('ferma');
  setTimeout(() => { if (!quale) void ctx?.suspend(); }, 500);
  v.scrollIntoView({ block: 'nearest' });
  $('.guarda', v).focus({ preventScroll: true });
};
const altro = (di: number) => void parti(((quale - 1 + di + FILM.length) % FILM.length) + 1);

document.addEventListener('click', (e) => {
  const b = (e.target as Element).closest('button'), v = b?.closest<HTMLElement>('.video');
  if (b && v) b.classList.contains('segna') ? cambia(+v.dataset.n!) : void parti(+v.dataset.n!);
});
$('.fuori', sala).onclick = chiudi;
$('.ancora', sala).onclick = () => altro(0);
$('.dopo', sala).onclick = () => altro(1);
$('.voto', sala).onclick = () => cambia(quale);
addEventListener('keydown', (e) => { if (!quale) return; if (e.key === 'Escape') chiudi(); else if (e.key === 'ArrowRight') altro(1); else if (e.key === 'ArrowLeft') altro(-1); });
document.addEventListener('visibilitychange', () => { if (document.hidden) chiudi(); });

mondo.tetto = 2;
segna();
if (!luce) $('.senza').hidden = false;
else prendi().catch(() => {}); // la musica è una sola: arriva mentre si guarda l'elenco
Object.assign(window, { prova: { stato: () => ({ quale, t: (performance.now() - inizio) / 1000, tetto: mondo.tetto, suona: !!voce }), ctx: () => ctx, voce: () => voce } });
