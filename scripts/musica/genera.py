"""La musica e i suoni di Polaris, ricavati da «Artemis» di Scott Buckley (CC BY 4.0, www.scottbuckley.com.au).

    python3 scripts/musica/genera.py <Artemis.mp3> [cartella per i .wav]

Il brano si scarica da https://www.scottbuckley.com.au/library/artemis/ e non sta nel repository. Servono numpy e ffmpeg con libopus.
Scrive i file .ogg e indice.ts in core/src/ui/audio. Rispetto all'originale:
- musica: è tagliato, durante l'analisi un'onda in Re gira su sé stessa, e alla fine sfuma;
- suoni: le sei note che «Artemis» ripete per tutto il brano sono rifatte una per una, con lo stesso timbro e la stessa eco, e sotto ci
  sono i suoi accordi, filtrati e accorciati.
"""
import hashlib
import pathlib
import subprocess
import sys

import numpy as np

SR = 48000
QUI = pathlib.Path(__file__).resolve().parents[2] / 'core/src/ui/audio'
IMPRONTA = 'e46316b663605c9c937181d7802682cea88634aa2e2a489d790617033fb4bbd0'
rng = np.random.default_rng(20261223)

# I tempi del film (core/src/ui/apertura/regia.ts; li confronta core/test/colonna.test.ts).
BATTITO, APRE, FIGURA, RINCORSA = 0.625, 0.9, 0.75, 1.5
LARGO = APRE + 0.25 + 11 * BATTITO

# «Artemis» va a 120 battiti: un sedicesimo ogni 0,125 secondi, sei per figura. Secondi del brano:
ZERO = 24.225  # dove comincia il film: così gli stacchi cadono sui sedicesimi
ONDA, GIRO = 25.0, 12.0  # l'accordo di Re che nasce, cresce e cala: si può ripetere quanto serve
UNIONE = 39.625  # dove fiorisce il Fa diesis minore: qui si accende la stella
FINE = 49.0
MARGINE = 0.25
VOLUME = 10 ** (8.88 / 20)  # -15 LUFS; l'app suona tutto 3 dB più piano (VOLUME in sound.ts)


# ---- Attrezzi --------------------------------------------------------------------------------------------------------------------------
def leggi(mp3):
    if hashlib.sha256(pathlib.Path(mp3).read_bytes()).hexdigest() != IMPRONTA:
        sys.exit('Questo file non è l’«Artemis» usata per Polaris: l’impronta SHA-256 è diversa.')
    crudo = subprocess.run(['ffmpeg', '-v', 'error', '-i', mp3, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(crudo, '<f4').reshape(-1, 2).T.astype(np.float64)


def campioni(sec):
    return int(round(sec * SR))


def pezzo(da, a):
    return ARTEMIS[:, campioni(da):campioni(a)]


def sfuma(x, su=0.0, giu=0.0):
    """Entra e esce piano."""
    x = x.copy()
    for sec, lato in ((su, 1), (giu, -1)):
        n = min(campioni(sec), x.shape[1])
        if n:
            x[:, ::lato][:, :n] *= np.sin(np.linspace(0, np.pi / 2, n)) ** 2
    return x


def spettro(x, forma):
    """Moltiplica lo spettro di x per forma(frequenze)."""
    n = x.shape[-1]
    m = 1 << int(np.ceil(np.log2(n + 4096)))
    f = np.fft.rfftfreq(m, 1 / SR)
    f[0] = 1e-3
    return np.fft.irfft(np.fft.rfft(x, m) * forma(f), m)[..., :n]


def sotto(x, hz, ordine=4):
    return spettro(x, lambda f: 1 / np.sqrt(1 + (f / hz) ** (2 * ordine)))


def orecchio(f):
    """Il peso K della ITU-R BS.1770: due filtri, qui nella loro risposta in frequenza."""
    z = np.exp(-2j * np.pi * f / SR)

    def h(b, a):
        return np.abs((b[0] + b[1] * z + b[2] * z * z) / (1 + a[0] * z + a[1] * z * z))
    return h((1.53512485958697, -2.69169618940638, 1.19839281085285), (-1.69065929318241, 0.73248077421585)) * h((1, -2, 1), (-1.99004745483398, 0.99007225036621))


def forza(x):
    """Quanto è forte per l'orecchio nei 0,4 secondi più forti, in LUFS."""
    e = (spettro(np.pad(x, ((0, 0), (0, max(0, campioni(0.4) - x.shape[1])))), orecchio) ** 2).sum(0)
    c, w = np.concatenate([[0], np.cumsum(e)]), campioni(0.4)
    return float(-0.691 + 10 * np.log10(((c[w:] - c[:-w]) / w).max() + 1e-12))


def limita(x, tetto=0.89):
    """Un limitatore che guarda avanti sei millesimi: niente passa il tetto e niente scatta."""
    m = (x.shape[1] + 31) // 32
    p = np.pad(np.abs(x).max(0), (0, m * 32 - x.shape[1])).reshape(m, 32).max(1)
    g = np.minimum(1, tetto / np.maximum(p, 1e-9))
    g = np.lib.stride_tricks.sliding_window_view(np.pad(g, (6, 12), constant_values=1), 19).min(1)
    y, r = 1.0, np.exp(-32 / (0.18 * SR))
    for i in range(m):
        y = min(g[i], 1 - (1 - y) * r)
        g[i] = y
    g = np.convolve(np.pad(g, 6, 'edge'), np.ones(13) / 13, 'valid')
    return x * np.interp(np.arange(x.shape[1]), np.arange(m) * 32 + 16, g)


# ---- La musica dell'apertura: «Artemis» dal secondo 24 al 49 ------------------------------------------------------------------------------
def inizio():
    return sfuma(pezzo(ZERO, ZERO + LARGO + 0.35), 0.3, 0.35)


def attesa():
    """L'onda in Re che gira finché dura l'analisi. Il file comincia dal punto in cui il montaggio la lascia; dove l'onda finisce e
    ricomincia, una figura intera sfuma nell'altra: le sei note non inciampano."""
    giro, n = pezzo(ONDA, ONDA + GIRO).copy(), campioni(FIGURA)
    k = np.linspace(0, np.pi / 2, n)
    giro[:, -n:] = giro[:, -n:] * np.cos(k) + pezzo(ONDA - FIGURA, ONDA) * np.sin(k)
    da = campioni(ZERO + LARGO - ONDA - MARGINE)
    return np.take(giro, np.arange(da, da + giro.shape[1] + 2 * campioni(MARGINE)), axis=1, mode='wrap')


def finale():
    return sfuma(pezzo(UNIONE - RINCORSA, FINE), 0.08, 3.5)


# ---- Che cosa c'è nei suoni -----------------------------------------------------------------------------------------------------------------
NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
SEI = ('A5', 'G#5', 'F#5', 'D5', 'C#5', 'A4')  # la figura che scende
STELLE, LATI = ('A4', 'D5', 'F#5', 'A5'), (0, 0.45, 0, -0.45)


def hz(n):
    return 440 * 2 ** ((NOTE[n[0]] + n.count('#') + 12 * (int(n[-1]) + 1) - 69) / 12) if isinstance(n, str) else float(n)


def nota(n, lunga=1.0, lato=0.0, sale=0.0, armoniche=(0, -24, -37, -47)):
    """Una nota dell'ostinato, come si misura nel brano: solo armoniche dispari (una triangolare addolcita), nasce in 8 millesimi, tiene
    30 e poi cala di 60 dB in 150; le armoniche alte se ne vanno prima. `lunga` la allunga, `sale` è da quanti centesimi sotto parte."""
    f, t = hz(n), np.arange(campioni(0.22 * lunga)) / SR
    piega = 2 ** (-sale * (1 - np.clip(t / 0.42, 0, 1) ** 0.6) / 1200)
    out = np.zeros((2, len(t)))
    for c, stona in ((0, -1.6), (1, 1.6)):
        giri = np.cumsum(f * piega * 2 ** (stona / 1200)) / SR
        for h, db in zip((1, 3, 5, 7), armoniche):
            if f * h < 18000:
                tiene = (0.03 if h == 1 else 0.018) * lunga
                out[c] += 10 ** ((db - np.maximum(0, t - tiene) * 400 / lunga) / 20) * np.sin(2 * np.pi * h * giri)
    out *= np.sin(np.clip(t / 0.008, 0, 1) * np.pi / 2) ** 2 * np.clip((t[-1] - t) / 0.01, 0, 1)
    return out * np.array([[np.cos((lato + 1) * np.pi / 4)], [np.sin((lato + 1) * np.pi / 4)]]) * 1.414


def echi(x, db=-10.0):
    """Le due ripetizioni di «Artemis»: tre sedicesimi dopo, e un battito dopo più a sinistra."""
    out = np.pad(x, ((0, 0), (0, campioni(0.5))))
    for ritardo, q, lati in ((0.375, db, (1, 1)), (0.5, db - 2, (1, 0.25))):
        i = campioni(ritardo)
        out[:, i:i + x.shape[1]] += x * 10 ** (q / 20) * np.array(lati)[:, None]
    return out


def sala(sec=2.6):
    """La stanza attorno: una nebbia che perde prima gli acuti, diversa a destra e a sinistra."""
    n = campioni(sec)
    t, out = np.arange(n) / SR, np.zeros((2, n))
    for a, b, r in ((180, 420, 2.6), (420, 950, 2.4), (950, 2100, 2.0), (2100, 4600, 1.4), (4600, 9000, 0.8)):
        y = spettro(rng.standard_normal((2, n)), lambda f: np.exp(-0.5 * (np.log2(f / np.sqrt(a * b)) / 0.5) ** 2))
        out += y / y.std() * 10 ** (-3 * t / r)
    out *= np.clip(t / 0.03, 0, 1) * np.clip((sec - t) / 0.4, 0, 1)
    return out / np.sqrt((out ** 2).sum() / 2)


def velo(da, dura, su=0.3, giu=0.6, hz_max=400):
    """Un accordo preso dal brano. Sotto i 400 hertz c'è solo lui: l'ostinato sta sopra."""
    return sfuma(sotto(pezzo(da, da + dura), hz_max), su, giu)


def re(dura, su=0.3, giu=0.6):
    """Re maggiore, dove l'onda è più piena."""
    return velo(29.4, dura, su, giu)


def buio(dura, su=0.05, giu=0.5, hz_max=1200):
    """Il Do diesis minore su cui «Artemis» si spegne: l'accordo di quello che non va."""
    return velo(353.0, dura, su, giu, hz_max)


def aria(dura, da, a, picco, lati=(0.0, 0.0)):
    """Aria che passa: rumore in una fascia che si sposta da `da` a `a` hertz."""
    m, h = campioni(dura), 1024
    y, finestra, f = np.zeros(m + 4 * h), np.hanning(2 * h + 1)[:-1], np.fft.rfftfreq(2 * h, 1 / SR)
    f[0] = 1
    for i in range(m // h + 1):
        s = np.exp(-0.5 * (np.log2(f / (da * (a / da) ** min(1, i * h / m))) / 0.4) ** 2) * np.exp(2j * np.pi * rng.random(len(f)))
        q = np.fft.irfft(s, 2 * h)
        y[i * h:(i + 2) * h] += q / q.std() * finestra
    t, lato = np.linspace(0, 1, m), np.linspace(*lati, m)
    y = y[h:h + m] * np.where(t < picco, (t / picco) ** 1.5, (np.maximum(1 - t, 0) / (1 - picco)) ** 1.2)
    return y * np.stack([np.cos((lato + 1) * np.pi / 4), np.sin((lato + 1) * np.pi / 4)])


SUONI = {}


def suono(nome, forte, *voci, stanza=-9.0):
    """Un suono forte `forte` LUFS. Ogni voce è (secondo, decibel rispetto alle altre, che cosa); stanza = quanta se ne sente."""
    fine = max(campioni(t) + x.shape[1] for t, _, x in voci) + (campioni(1.2) if stanza else 0)
    out = np.zeros((2, fine))
    for t, db, x in voci:
        i = campioni(t)
        out[:, i:i + x.shape[1]] += x * 10 ** ((db - forza(x)) / 20)
    if stanza:
        m = 1 << int(np.ceil(np.log2(fine + SALA.shape[1])))
        out += np.fft.irfft(np.fft.rfft(out, m) * np.fft.rfft(SALA, m), m)[:, :fine] * 10 ** (stanza / 20)
    # Si taglia dove non si sente più niente: ogni suono resta in memoria finché Polaris è aperto.
    p = np.abs(out).max(0)
    out = out[:, :np.flatnonzero(p > p.max() * 0.01)[-1] + 1]
    SUONI[nome] = limita(sfuma(out * 10 ** ((forte - forza(out)) / 20), 0, min(0.35, out.shape[1] / SR / 3)))


def scala(note, da, passo, db=0.0, cresce=0.0, lati=(0.0, 0.0), **k):
    """Una nota dopo l'altra."""
    n = max(1, len(note) - 1)
    return [(da + i * passo, db + cresce * (i / n - 1), nota(x, lato=lati[0] + (lati[1] - lati[0]) * i / n, **k)) for i, x in enumerate(note)]


def suoni():
    s = 0.125
    # I comandi: una goccia. Si ripetono spesso, quindi brevi, senza eco e senza stanza.
    suono('tap', -29, (0, 0, nota('D6', 0.6)), stanza=0)
    suono('tacca', -35, (0, 0, nota('A6', 0.3)), stanza=0)
    suono('scatto', -28, *scala(('A4', 'D5'), 0, s / 2, lunga=0.6), stanza=0)
    suono('open', -26, *scala(('D5', 'A5'), 0, s, lati=(-0.3, 0.3)), (0, -9, re(0.9, 0.3, 0.6)))
    suono('chiudi', -24, *scala(('A5', 'D5'), 0, s, lati=(0.3, -0.3)), (0, -7, re(0.8, 0.05, 0.7)), (0, -16, aria(0.6, 3000, 200, 0.2)))
    suono('success', -23, (0, 0, echi(nota('F#5', 1.4, -0.3))), (s, 0, echi(nota('A5', 1.4))), (2 * s, 1, echi(nota('D6', 1.8, 0.3))), (0.1, -6, re(1.3, 0.3, 0.8)))
    # L'analisi è finita: le sei note salgono, e sotto cresce «Artemis» com'è, col suo ostinato che dal secondo 30 riscende.
    suono('complete', -17, *scala(SEI[::-1], 0, s, -4, 8, (-0.5, 0.5), lunga=1.2), (0, 3, sfuma(pezzo(29.25, 32.7), 6 * s, 1.5)), stanza=-14)
    # Quello che non va: il mezzo tono dell'ostinato, Re e Do diesis, e l'accordo scuro della fine.
    suono('warn', -22, *scala(('D5', 'C#5'), 0, 1.5 * s, lunga=2), (0, -9, buio(1.1, 0.15)))
    suono('error', -20, *scala(('C#5', 'A4', 'C#4'), 0, s, lunga=2.2), (0.1, -3, buio(1.4, 0.12)), (0.2, -14, aria(0.9, 1800, 120, 0.12)))
    # La connessione è caduta: si deve sentire dall'altra stanza.
    suono('alert', -13, *scala(('A5', 'C#5') * 4, 0, s * 0.9, lunga=1.1, armoniche=(0, -11, -18, -24)), stanza=-14)

    for i, (n, l) in enumerate(zip(STELLE, LATI)):
        f = hz(n)
        # Si vola dentro una stella: l'aria e tre note che salgono, poi la sua, che resta.
        suono(f'stella{i}', -18.5, (0, -11, aria(0.75, 200, 5200, 0.62, (l, 0))), *scala((f / 2, f / 4 * 3, f), 0.42 - 3 * 0.075, 0.075, -7, 6, (l, 0)),
              (0.42, 0, echi(nota(f, 4))), (0.42, -11, echi(nota(2 * f, 2.5, -0.4))), (0.1, -5, re(1.6, 0.5, 1.0)))
        suono(f'tocco{i}', -22, (0, 0, echi(nota(f, 1.8, l), -13)), (0, -13, nota(2 * f, 1.2, -l)))
        # Una stella guarisce: la nota torna intonata, e sopra si accendono le scintille.
        suono(f'guarita{i}', -18.5, (0, -3, nota(f, 6, l, sale=90)), (0.42, 0, echi(nota(f, 4, l), -13)),
              *scala([f * r for r in (1.5, 2, 3, 4)], 0.47, 0.078, -9, -5, (l - 0.4, l + 0.4) if abs(l) < 0.6 else (l, l), lunga=1.6), (0.25, -4, re(1.6, 0.3, 1.0)))

    # Il cielo gira attorno alla Polare e si aggancia: le sei note passano da sinistra a destra (al contrario si scambiano i canali).
    suono('gira', -19, (0, -8, aria(1.25, 160, 3200, 0.6, (-0.9, 0.9))), *scala(SEI, 1.06 - 6 * s, s, -2, 3, (-0.8, 0.8), lunga=1.2),
          (1.06, 0, nota('D5', 3)), (1.06, -5, echi(nota('A5', 2.5, 0.2), -14)), (0.1, -4, re(1.8, 0.9, 0.8)))
    SUONI['rigira'] = SUONI['gira'][::-1]
    suono('casa', -19, *[(0.02 + 0.15 * k, -2, echi(nota(n, 2.4, 0.4 - 0.4 * k), -13)) for k, n in enumerate(('A5', 'F#5', 'D5'))], (0, 0, re(2.3, 0.35, 1.4)), (0, -14, aria(1.0, 2600, 170, 0.3)))
    # Il raggio della Polare che riscrive la pagina: ogni stella suona quando la tocca (vedi tocco).
    sale = ('D4', 'F#4', 'G#4', 'A4', 'C#5', 'D5', 'F#5', 'G#5', 'A5', 'C#6', 'D6', 'F#6', 'G#6', 'A6', 'C#7', 'D7', 'F#7', 'G#7', 'A7')
    suono('raggio', -19, *scala(sale, 0.05, s / 2, -3, 6, (-0.9, 0.9)), (0, -7, aria(1.3, 420, 8200, 0.88, (-0.9, 0.9))), (1.24, 0, echi(nota('D6', 2.5), -14)), (0.3, -3, re(2.0, 0.9, 1.0)))

    # Queste si suonano più alte o più basse cambiando velocità: sono due Re.
    suono('risposta', -23, (0, 0, nota('D5', 1.6)), stanza=-12)
    suono('misura', -21, (0, 0, echi(nota('D5', 2.2))), (0, -12, echi(nota('D6', 1.6, 0.3))))
    suono('manca', -23, (0, -2, nota('C#4', 2, armoniche=(0,))), (0, 0, buio(0.9, 0.02, 0.7, 500)))
    # Sotto la nota di una stella malata: qualcosa che non gira.
    x = buio(1.3, 0.05, 0.6, 500)
    suono('guasto', -24, (0, 0, x * (0.55 + 0.45 * np.cos(2 * np.pi * np.cumsum(np.linspace(9, 3.5, x.shape[1])) / SR))), stanza=0)


# ---- I file --------------------------------------------------------------------------------------------------------------------------------
def codifica(x, nome, kbit, wav):
    crudo = (np.clip(x.T, -1, 1) * 32767 + rng.uniform(-0.5, 0.5, x.T.shape)).round().astype('<i2').tobytes()
    grezzo = ['-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-']
    if wav:
        subprocess.run(['ffmpeg', '-v', 'error', '-y', *grezzo, wav / f'{nome}.wav'], input=crudo, check=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *grezzo, '-c:a', 'libopus', '-b:a', f'{kbit}k', '-vbr', 'on', '-map_metadata', '-1', '-bitexact', QUI / f'{nome}.ogg'], input=crudo, check=True)


def main(wav):
    if wav:
        wav.mkdir(parents=True, exist_ok=True)
    for nome, x in (('inizio', inizio()), ('attesa', attesa()), ('finale', finale())):
        codifica(limita(x * VOLUME), nome, 112, wav)
    suoni()
    pezzi, righe, t, vuoto = [], '', 0.0, np.zeros((2, campioni(0.08)))
    for nome, x in SUONI.items():
        righe += f'  {nome}: [{round(t, 4)}, {round(x.shape[1] / SR, 4)}],\n'
        pezzi += [x, vuoto]
        t += (x.shape[1] + vuoto.shape[1]) / SR
    codifica(np.concatenate(pezzi, 1), 'suoni', 88, wav)
    (QUI / 'indice.ts').write_text(f"""// Scritto da scripts/musica/genera.py: non si cambia a mano.

/** Dove sta ogni suono in suoni.ogg: da quale secondo e per quanto. */
export const INDICE = {{
{righe}}} as const;

/** L'attesa gira su sé stessa: quanto dura un giro e quanto margine c'è prima e dopo, in secondi. */
export const GIRO_ATTESA = {{ dura: {GIRO:g}, margine: {MARGINE} }};
""")


if __name__ == '__main__':
    ARTEMIS, SALA = leggi(sys.argv[1]), sala()
    main(pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else None)
