// L'apertura: il film e la musica veri di Polaris (core/src/ui/apertura). I componenti del PC sono piccole stelle, girano tra loro e
// formano la stella; la stella scende al suo posto nella Panoramica e da lì in poi è l'interfaccia.
import { Danza } from '../../../../core/src/ui/apertura/danza';
import { musica } from '../../../../core/src/ui/apertura/musica';
import { CHIUSO, copioneVero, prosegui, SCENDE } from '../../../../core/src/ui/apertura/regia';
import { carica } from '../../../../core/src/ui/audio/file';
import { audio, soundOn, unlockAudio } from '../../../../core/src/ui/sound';

/** L'analisi finta, coi passi dell'agente e quando finiscono, in secondi. In Polaris i tempi sono quelli veri. */
const FINITI = Object.entries({ adapters: 0.3, web: 1.5, firewall: 1.7, router: 1.9, dns: 2.2, wifi: 2.7, autoruns: 2.9, upnp: 3.3, gateway: 4.3, internet: 4.6, trace: 5.3, pc: 6.6, lan: 7.7, load: 8.4, procs: 9 });
const SVANISCE = 0.9;

/** `dove()` = centro e punta della stella nella pagina, in pixel; `arrivata()` quando la stella è al suo posto. */
export function apertura(el, { dove, arrivata }) {
  const testo = el.querySelector('.detto'), via = el.querySelector('.via'), fuori = el.querySelector('.fuori');
  let film, c, t, va = false, prima = 0, suona = null, scesa = false, attesa = 0;
  const chiudi = () => {
    va = false;
    suona?.fine();
    suona = null;
    if (!scesa) arrivata(false);
    scesa = true;
    el.classList.add('via-tutto');
    attesa = setTimeout(() => (el.hidden = true), 320);
  };
  const passo = (dt) => {
    const da = t;
    t += dt;
    c = prosegui(c, t, FINITI.filter(([, q]) => q <= t).map(([id]) => id), FINITI.every(([, q]) => q <= t));
    suona?.avanza(c, da, t);
    const u = t - c.unione;
    film.fotogramma(c, t, dt, u > SCENDE ? dove() : undefined);
    el.style.opacity = 1 - Math.max(0, Math.min(1, (u - CHIUSO) / SVANISCE));
    testo.textContent = c.unione < Infinity ? '' : 'Analisi in corso';
    if (!scesa && u >= CHIUSO) {
      scesa = true;
      fuori.hidden = true;
      arrivata(true);
    }
    if (u >= CHIUSO + SVANISCE) chiudi();
  };
  const giro = (ora) => {
    if (!va) return;
    const dt = prima ? ora - prima : 0;
    prima = ora;
    passo(Math.min(250, Math.max(0, dt)) / 1000);
    requestAnimationFrame(giro);
  };
  /** Prima del tocco: il cielo che si accende appena. */
  const ferma = () => film.fotogramma(c, 0.5, 0);
  const pronta = () => {
    clearTimeout(attesa);
    // La musica si prepara adesso: al tocco deve già esserci.
    const suoni = soundOn() && audio();
    if (suoni) for (const n of ['inizio', 'attesa', 'finale']) carica(suoni, n).catch((e) => console.error(e));
    el.classList.remove('via-tutto');
    el.hidden = via.hidden = fuori.hidden = false;
    el.style.opacity = '';
    film ??= new Danza(el.querySelector('canvas'));
    c = copioneVero();
    t = prima = 0;
    scesa = va = false;
    testo.textContent = '';
    ferma();
  };
  const parti = async () => {
    if (va) return;
    via.hidden = true;
    va = true;
    // Sull'iPhone la musica si deve sentire anche col telefono in silenzioso.
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    await Promise.race([unlockAudio(), new Promise((f) => setTimeout(f, 400))]);
    suona = musica();
    prima = 0;
    requestAnimationFrame(giro);
  };
  el.addEventListener('click', (e) => (e.target.closest('.fuori') ? chiudi() : va || parti()));
  addEventListener('keydown', (e) => { if (!el.hidden && e.key === 'Escape') { e.stopImmediatePropagation(); chiudi(); } }, true);
  addEventListener('resize', () => !el.hidden && !va && ferma());
  document.addEventListener('visibilitychange', () => { suona?.livello(document.hidden ? 0 : 1); prima = 0; });
  pronta();
  return { rivedi: () => { pronta(); parti(); }, salta: chiudi, passo, stato: () => ({ t, unione: c.unione, scesa, va }), parti, muta: () => (suona = null) };
}
