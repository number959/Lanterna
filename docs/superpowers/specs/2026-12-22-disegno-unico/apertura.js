// L'apertura: il film e la musica veri di Polaris (core/src/ui/apertura). Qui però non finisce: la rete diventa la stella
// STARNET, la stella scende al suo posto nella Panoramica e da lì in poi è l'interfaccia.
import { disegnaDavanti } from '../../../../core/src/ui/apertura/facciata';
import { ELEMENTI } from '../../../../core/src/ui/apertura/modelli';
import { musica } from '../../../../core/src/ui/apertura/musica';
import { bande, BATTITO, CHIUSO, copioneVero, dolce, facciata, fotogramma, inScena, INIZI, LARGO, prosegui } from '../../../../core/src/ui/apertura/regia';
import { creaRete } from '../../../../core/src/ui/apertura/rete';
import { carica } from '../../../../core/src/ui/audio/file';
import { audio, soundOn, unlockAudio } from '../../../../core/src/ui/sound';

/** L'analisi finta: una misura finita a ogni battito, in quest'ordine, poi la fine. In Polaris i tempi sono quelli veri. */
const ORDINE = [0, 5, 3, 1, 4, 2, 7, 6, 8], TINTE = { fondo: '#020a18', marchio: '#fff', ciano: '#fff' };
const SCENDE = 1.55, SVANISCE = 0.9;

/** `dove()` = centro e punta della stella nella pagina, in pixel; `arrivata()` quando la stella è al suo posto. */
export function apertura(el, { dove, arrivata }) {
  const [cv, front] = el.querySelectorAll('canvas'), ctx = front.getContext('2d'), testo = el.querySelector('.detto'), via = el.querySelector('.via'), fuori = el.querySelector('.fuori');
  let rete, c, t, va = false, prima = 0, suona = null, scesa = false, scritto = '', tempi = [], qualita = 1, bordi = null, attesa = 0;
  const chiudi = () => {
    va = false;
    suona?.fine();
    suona = null;
    if (!scesa) arrivata(false);
    scesa = true;
    el.classList.add('via-tutto');
    attesa = setTimeout(() => (el.hidden = true), 320);
  };
  const disegna = () => {
    const W = innerWidth, H = innerHeight, d = Math.min(2, devicePixelRatio || 1), u = t - c.unione;
    if (front.width !== Math.round(W * d) || front.height !== Math.round(H * d)) {
      front.width = Math.round(W * d);
      front.height = Math.round(H * d);
    }
    ctx.setTransform(d, 0, 0, d, 0, 0);
    if (u < 0) disegnaDavanti(ctx, c, t, W, H, TINTE);
    else {
      // Le bande del cinema si ritirano: da qui in poi lo schermo è tutto dell'interfaccia.
      const b = bande(W, H) * (1 - dolce(u / 1.2));
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, b);
      ctx.fillRect(0, H - b, W, b);
    }
    if (!rete || facciata(c, Math.min(t, c.unione)) <= 0) return;
    const q = fotogramma(c, u > 0 ? Math.min(t, c.unione + SCENDE) : t, W, H);
    if (u > SCENDE) {
      // La stella scende: stessa grandezza e stesso posto di quella della pagina.
      const p = dove(), k = dolce((u - SCENDE) / (CHIUSO - SCENDE)), v = fotogramma(c, Math.min(t, c.unione + CHIUSO), W, H).volo;
      q.volo = v;
      q.stella += (p.r / (H * q.quadro) - q.stella) * k;
      cv.style.transform = `translate(${(p.x - W / 2) * k}px,${(p.y - H / 2) * k}px)`;
      el.style.opacity = 1 - Math.max(0, Math.min(1, (u - CHIUSO) / SVANISCE));
    }
    rete.disegna(q, Math.round(W * d * qualita), Math.round(H * d * qualita), qualita);
  };
  const passo = (dt) => {
    const da = t;
    t += dt;
    const finiti = Math.max(0, Math.floor((t - LARGO) / BATTITO));
    c = prosegui(c, t, ORDINE.slice(0, finiti).flatMap((i) => ELEMENTI[i].sonde), finiti > 10);
    suona?.avanza(c, da, t);
    disegna();
    const i = inScena(t), nuovo = t < INIZI[0] || t > c.unione ? '' : i >= 0 ? ELEMENTI[i].nome : 'Analisi in corso';
    if (nuovo !== scritto) testo.textContent = scritto = nuovo;
    if (!scesa && t >= c.unione + CHIUSO) {
      scesa = true;
      fuori.hidden = true;
      arrivata(true);
    }
    if (t >= c.unione + CHIUSO + SVANISCE) chiudi();
  };
  const giro = (ora) => {
    if (!va) return;
    const dt = prima ? ora - prima : 0;
    prima = ora;
    tempi.push(dt);
    if (tempi.length === 24) {
      const m = tempi.sort((a, b) => a - b)[12];
      tempi = [];
      if (m > 22) qualita = Math.max(0.4, qualita * 0.75);
    }
    passo(Math.min(250, Math.max(0, dt)) / 1000);
    requestAnimationFrame(giro);
  };
  const pronta = () => {
    clearTimeout(attesa);
    // La musica si prepara adesso: al tocco deve già esserci.
    const suoni = soundOn() && audio();
    if (suoni) for (const n of ['brano', 'inizio', 'attesa', 'piena', 'finale']) carica(suoni, n).catch((e) => console.error(e));
    Object.assign(cv.style, { transform: '', opacity: 0 });
    el.style.opacity = '';
    el.classList.remove('via-tutto');
    el.hidden = via.hidden = fuori.hidden = false;
    c = copioneVero();
    t = prima = 0;
    scesa = va = false;
    scritto = testo.textContent = '';
    tempi = [];
    disegna();
  };
  const parti = async () => {
    if (va) return;
    via.hidden = true;
    va = true;
    // Sull'iPhone la musica si deve sentire anche col telefono in silenzioso.
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    await Promise.race([unlockAudio(), new Promise((f) => setTimeout(f, 400))]);
    // La rete si costruisce a marchio già sullo schermo: qui il blocco di qualche decimo non si vede.
    rete ??= creaRete(cv);
    cv.style.opacity = 1;
    qualita = innerWidth < 600 ? 0.75 : 1;
    suona = musica();
    prima = 0;
    requestAnimationFrame(giro);
  };
  el.addEventListener('click', (e) => (e.target.closest('.fuori') ? chiudi() : va || parti()));
  addEventListener('keydown', (e) => { if (!el.hidden && e.key === 'Escape') { e.stopImmediatePropagation(); chiudi(); } }, true);
  addEventListener('resize', () => !el.hidden && !va && disegna());
  document.addEventListener('visibilitychange', () => { suona?.livello(document.hidden ? 0 : 1); prima = 0; });
  pronta();
  return { rivedi: () => { pronta(); parti(); }, salta: chiudi, passo, stato: () => ({ t, unione: c.unione, scesa, va }), parti, muta: () => (suona = null) };
}
