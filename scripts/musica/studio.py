"""Lo studio della colonna sonora di Polaris.

Ottoni, archi, voci, tam-tam e piatti sono registrazioni vere (registrazioni.py), una per strumentista; tamburi, colpi, macchine, campane
e radio sono calcolati qui. Le note le scrive genera.py. Serve solo numpy.
"""
import numpy as np

import registrazioni

SR = 48000
T = 2048
rng = np.random.default_rng(20261222)
_NOMI = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def hz(nota):
    """'D4', 'Bb2', 'F#3' oppure già una frequenza."""
    if not isinstance(nota, str):
        return float(nota)
    alt = nota.count('#') - nota[1:].count('b')
    return 440 * 2 ** ((_NOMI[nota[0]] + alt + 12 * (int(nota[-1]) + 1) - 69) / 12)


# ---- Attrezzi ------------------------------------------------------------------------------------------------------------------
def _comoda(n):
    """La lunghezza più vicina, in su, che la trasformata fa in fretta."""
    return min(m * 2 ** int(np.ceil(np.log2(n / m))) for m in (1, 3, 5, 9, 15))


def _spettro(x, forma):
    """Moltiplica lo spettro di x per forma(frequenze), senza spostare niente nel tempo."""
    n = x.shape[-1]
    m = _comoda(n + 4096)
    f = np.fft.rfftfreq(m, 1 / SR)
    f[0] = 1e-3
    return np.fft.irfft(np.fft.rfft(x, m) * forma(f), m)[..., :n]


def filtro(x, tipo, f, ordine=2):
    basso, alto = f if tipo == 'bandpass' else (f, None) if tipo == 'highpass' else (None, f)

    def forma(q):
        h = np.ones_like(q)
        if basso:
            h /= np.sqrt(1 + (basso / q) ** (2 * ordine))
        if alto:
            h /= np.sqrt(1 + (q / alto) ** (2 * ordine))
        return h
    return _spettro(x, forma)


def _gobbe(f, v):
    """Risonanze: [centro Hz, larghezza in ottave, dB]."""
    return 10 ** (sum(g * np.exp(-0.5 * (np.log2(f / c) / l) ** 2) for c, l, g in v) / 20)


def equalizza(x, gobbe):
    return _spettro(x, lambda f: _gobbe(f, gobbe))


def riverbera(x, ir):
    m = _comoda(x.shape[1] + ir.shape[1])
    return np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m)[:, :x.shape[1]]


def rumore(n):
    return rng.standard_normal(n)


def _liscio(n, hzmax):
    """Un andamento a caso che si muove piano."""
    m = int(n / SR * hzmax * 2) + 4
    return np.interp(np.linspace(0, m - 1, n), np.arange(m), rng.standard_normal(m))


def _punta(y, lato):
    """Mette un suono in un punto da sinistra (-1) a destra (1)."""
    p = (np.asarray(lato) + 1) * np.pi / 4
    return np.stack([y * np.cos(p), y * np.sin(p)])


def inviluppo(n, su, cala, giu, forma=1.6):
    """Sale in `su` secondi, tiene fino a `cala`, si spegne in `giu` (costante di tempo)."""
    t = np.arange(n) / SR
    return np.clip(t / max(su, 1e-4), 0, 1) ** forma * np.where(t > cala, np.exp(-(t - cala) / max(giu, 1e-4)), 1)


# ---- Le voci di un insieme ---------------------------------------------------------------------------------------------------------
def tavole(f, spettro, livelli=6):
    """Una forma d'onda per livello di forza. Le armoniche hanno fasi a caso: è quello che toglie il ronzio da sintetizzatore."""
    k = np.arange(1, max(2, int(min(17500 / f, T // 2 - 1))) + 1)
    fasi = np.exp(2j * np.pi * rng.random(len(k)))
    w = np.zeros((livelli, T + 1), np.float32)
    for i in range(livelli):
        s = np.zeros(T // 2 + 1, complex)
        s[1:len(k) + 1] = spettro(k * f, k, i / (livelli - 1)) * fasi
        o = np.fft.irfft(s, T)
        w[i, :T] = o / np.sqrt(np.mean(o * o))
        w[i, T] = w[i, 0]
    return w.ravel(), livelli


def _deriva(t, quanto):
    """Quello che la mano non tiene fermo: un cammino a caso di qualche centesimo."""
    m = int(t[-1] * 40) + 4
    x = np.cumsum(rng.standard_normal(m)) * 0.35
    x -= np.linspace(x[0], x[-1], m)
    return np.interp(t, np.arange(m) / 40, x / (np.std(x) + 1e-9) * quanto)


def insieme(spettro, f, amp, liv, n=12, stona=6.0, vib=(5.4, 10), rit=0.25, lato=0.0, largo=0.4, sparso=0.02, gruppi=3, drift=2.5, mano=0.08):
    """`n` strumentisti sulla stessa nota: ognuno un filo stonato, in ritardo e seduto in un punto diverso.

    `liv` è la forza da 0 a 1 nel tempo: non cambia solo il volume, cambia il timbro.
    """
    m = len(amp)
    t = np.arange(m) / SR
    out = np.zeros((2, m + int(sparso * SR) + 8))
    tt = [tavole(float(np.median(f)), spettro) for _ in range(gruppi)]
    k = tt[0][1]
    l = np.clip(np.broadcast_to(liv, (m,)), 0, 1) * (k - 1)
    a = np.minimum(l.astype(np.int64), k - 2)
    z, base = (l - a).astype(np.float32), a * (T + 1)
    for i in range(n):
        c = rng.normal(0, stona) + _deriva(t, drift)
        if vib[1]:
            c = c + vib[1] * rng.uniform(0.7, 1.3) * np.clip((t - rit * rng.uniform(0.6, 1.5)) / 0.5, 0, 1) * np.sin(2 * np.pi * vib[0] * rng.uniform(0.9, 1.1) * t + rng.uniform(0, 6.28))
        x = (np.cumsum(f * np.exp2(c / 1200)) / SR + rng.random()) % 1 * T
        p = x.astype(np.int64)
        w = (x - p).astype(np.float32)
        j, tv = base + p, tt[i % gruppi][0]
        y = tv[j] * (1 - w) + tv[j + 1] * w
        y += (tv[j + T + 1] * (1 - w) + tv[j + T + 2] * w - y) * z
        o = int(rng.uniform(0, sparso) * SR)
        out[:, o:o + m] += _punta(y * amp * (1 + _deriva(t, mano)), np.clip(lato + largo * rng.uniform(-1, 1), -1, 1))
    return out / np.sqrt(n)


# ---- I timbri ------------------------------------------------------------------------------------------------------------------
def _prepara(nota, forza, y, file):
    """Dove la nota attacca e fin dove tiene; e tutte le registrazioni alla stessa forza."""
    e, h = registrazioni._livello(y), SR // 100
    su = np.flatnonzero(e > np.median(e[len(e) // 5:-(len(e) // 5)]) - 8)
    a, b = su[0] * h, su[-1] * h
    return nota, forza, y / np.sqrt(np.mean(y[a:b] ** 2)), a, b, file.split('-')[0]


_LEGGIO = {}


def _scegli(nomi, nota, q, n, lungo):
    """Chi suona: le registrazioni più vicine per nota e per forza, ognuna diversa dalle altre."""
    for k in nomi:
        if k not in _LEGGIO:
            _LEGGIO[k] = [_prepara(*v) for v in registrazioni.raccolta(k)]
    v = [x for k in nomi for x in _LEGGIO[k]]
    canto, forte = len(v[0][1]) == 3, q > 0.5

    def voto(x):
        # Piano si canta «u» e «o», forte si canta «a».
        vocale = 1.2 * (x[1][0] not in ('ao' if forte else 'uo')) if canto else 0
        return abs(x[0] - nota) + 1.2 * (x[1][-2:] != ('ff' if forte else 'mf')) + vocale + 0.5 * max(0, lungo - (x[4] - x[3]) / SR) + rng.uniform(0, 1.3)
    out, visti = [], {}
    for x in sorted(v, key=voto):
        if not canto or visti.get(x[5], 0) < 1 + n // 9:
            visti[x[5]] = visti.get(x[5], 0) + 1
            out.append(x)
        if len(out) == n:
            break
    return out


def _allunga(x, m, dentro):
    """Il suono lungo almeno `m` campioni: il pezzo tenuto si riattacca a sé stesso dove le onde combaciano."""
    nota, _, y, a, b, _ = x
    tiene = a + int(min(0.35 * SR, (b - a) * 0.3))
    if dentro:
        a = int(rng.uniform(tiene, tiene + (b - tiene) * 0.4))
    out, k = y[a:b], int(min(0.2 * SR, (b - tiene) * 0.35))
    giro, sale = int(SR / hz(nota)) + 2, 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, k))
    while len(out) < m:
        c = int(rng.uniform(tiene, tiene + (b - tiene) * 0.3))
        c += int(np.argmax(np.correlate(y[c:c + 1500 + giro], out[-k:][:1500], 'valid')))
        out = np.concatenate([out[:-k], out[-k:] * (1 - sale) + y[c:c + k] * sale, y[c + k:b]])
    return out


def sezione(nomi, f, amp, liv, n, lato=0.0, largo=0.4, sparso=0.02, apre=(1500, 4500), stona=5.0, drift=2.5, mano=0.06, dentro=False):
    """`n` strumentisti veri sulla stessa nota, ognuno seduto in un punto diverso.

    `liv` è la forza da 0 a 1 nel tempo: piano resta solo il corpo del suono, forte si apre tutto. Con `dentro` si parte dal suono già tenuto.
    """
    m = len(amp)
    t, liv = np.arange(m) / SR, np.clip(np.broadcast_to(liv, (m,)), 0, 1)
    out = np.zeros((2, m + int(sparso * SR) + 8))
    nota = 69 + 12 * np.log2(float(np.median(f)) / 440)
    for x in _scegli(nomi, nota, liv.max(), n, m / SR):
        p = np.cumsum(np.broadcast_to(f, (m,)) / hz(x[0]) * np.exp2((rng.normal(0, stona) + _deriva(t, drift)) / 1200))
        w = _allunga(x, int(p[-1]) + 5, dentro)
        i = p.astype(np.int64)
        d = p - i
        a, b, c, e = w[i], w[i + 1], w[i + 2], w[i + 3]
        y = b + 0.5 * d * (c - a + d * (2 * a - 5 * b + 4 * c - e + d * (3 * (b - c) + e - a)))
        o = int(rng.uniform(0, sparso) * SR)
        out[:, o:o + m] += _punta(y * amp * (1 + _deriva(t, mano)), np.clip(lato + largo * rng.uniform(-1, 1), -1, 1))
    q = np.pad(liv, (0, out.shape[1] - m), 'edge') * 2
    return (filtro(out, 'lowpass', apre[0]) * np.clip(1 - q, 0, 1) + filtro(out, 'lowpass', apre[1]) * (1 - np.abs(q - 1)) + out * np.clip(q - 1, 0, 1)) / np.sqrt(n)


VIOLINI, VIOLONCELLI, BASSI = ('violini',), ('violoncelli', 'viole'), ('contrabbassi', 'violoncelli')
CORNI, TROMBE, TROMBONI, TUBE = ('corni',), ('trombe',), ('tromboni', 'bassi'), ('bassi', 'tube')
DONNE, UOMINI = ('donne',), ('uomini',)
_FILE = {1: 1, 2: 0.7, 3: 0.24, 4: 0.42, 6: 0.16, 8: 0.24, 12: 0.08, 16: 0.08}


def ORGANO(f, k, q):
    return np.array([_FILE.get(int(n), 0) for n in k]) + 0.02 * q / k


def _sega(f, k, q):
    """La sega dei sintetizzatori con il filtro che si apre, da 190 a 5000 hertz, e un filo di risonanza."""
    c = 190 * (5000 / 190) ** q
    return 1 / k / np.sqrt(1 + (f / c) ** 8) * (1 + 1.6 * np.exp(-0.5 * (np.log2(f / c) / 0.18) ** 2))


# ---- Gli ambienti e il banco ---------------------------------------------------------------------------------------------------------
def _ambiente(rt, sec, pre, prime):
    """Una sala: riflessioni sparse, poi una nebbia che perde prima gli acuti. Destra e sinistra sono due stanze diverse."""
    n = int(sec * SR)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    fasce = [(45, 180), (180, 420), (420, 950), (950, 2100), (2100, 4600), (4600, 9000), (9000, 15000)]
    for c in (0, 1):
        for (a, b), r, g in zip(fasce, rt, (0.8, 1.0, 1.0, 0.95, 0.8, 0.5, 0.28)):
            y = filtro(rumore(n), 'bandpass', (a, b), 3)
            out[c] += y / np.std(y) * 10 ** (-3 * t / r) * g
        out[c] *= np.clip(t / 0.05, 0, 1) ** 1.3 * np.clip((sec - t) / 0.5, 0, 1)
        for j in range(prime):
            q = int((0.013 + 0.0083 * j * (1 + 0.17 * c) + 0.002 * rng.random()) * SR)
            w = np.hanning(14 + 3 * j)
            out[c, q:q + len(w)] += w * 9 * 0.86 ** j * (1 if (j + c) % 3 else -1)
    out = np.concatenate([np.zeros((2, int(pre * SR))), out], 1)[:, :n]
    return out / np.sqrt(np.sum(out ** 2) / 2)


SALA = _ambiente((4.4, 4.2, 3.7, 3.1, 2.3, 1.5, 0.9), 5.5, 0.022, 16)
COSMO = _ambiente((9.0, 8.6, 8.0, 7.2, 5.6, 3.6, 2.0), 10.0, 0.06, 6)


class Banco:
    """Il mixer. Ogni gruppo ha il suo canale, la sua parte di sala e quanto si abbassa quando arriva un colpo."""

    def __init__(self, dura):
        self.n, self.canali, self.colpi = int(round(dura * SR)), {}, []
        self.mano = [(0, 0)]  # il cursore generale: (secondi, dB)

    def __call__(self, gruppo, x, t, v=1.0):
        if gruppo not in self.canali:
            self.canali[gruppo] = np.zeros((2, self.n))
        if x.ndim == 1:
            x = np.stack([x, x]) * 0.7071
        a = int(round(t * SR))
        if a < 0:
            x, a = x[:, -a:], 0
        m = min(x.shape[1], self.n - a)
        if m > 0:
            self.canali[gruppo][:, a:a + m] += x[:, :m] * v

    def colpo(self, t, quanto=1.0):
        self.colpi.append((t, quanto))

    def somma(self, gruppi, mira, misure=None):
        """gruppi: {nome: (sala, cosmo, quanto cede ai colpi)}; mira: {nome: quanto è forte nel suo momento più forte, in LUFS}."""
        t = np.arange(self.n) / SR
        cede = np.zeros(self.n)
        for q, k in self.colpi:
            d = t - q
            cede = np.maximum(cede, k * np.where(d < 0, np.exp(np.minimum(d, 0) / 0.012), np.exp(-np.maximum(d, 0) / 0.16)))
        out, sala, cosmo = (np.zeros((2, self.n)) for _ in range(3))
        for nome, c in self.canali.items():
            s, k, d = gruppi[nome]
            y = c * (1 - d * cede)
            y *= 10 ** ((mira[nome] - lufs(y)[2]) / 20)
            if misure is not None:
                misure[nome] = y
            out += y
            sala += y * s
            cosmo += y * k
        mano = 10 ** (np.interp(t, *zip(*self.mano)) / 20)
        out *= mano
        for manda, ir in ((sala, SALA), (cosmo, COSMO)):
            out += riverbera(filtro(manda * mano, 'highpass', 120), ir)
        return out


def unisci(*suoni):
    n = max(x.shape[1] for x in suoni)
    return sum(np.pad(x, ((0, 0), (0, n - x.shape[1]))) for x in suoni)


def eco(x, passo, volte=5, k=0.52, taglio=(320, 4200)):
    """Ripetizioni che rimbalzano da un lato all'altro."""
    d = int(passo * SR)
    out = np.zeros((2, x.shape[1] + d * volte))
    out[:, :x.shape[1]] += x
    m = filtro(x.mean(0), 'bandpass', taglio)
    for j in range(1, volte + 1):
        out[:, d * j:d * j + len(m)] += _punta(m * k ** j * 1.3, 0.75 if j % 2 else -0.75)
    return out


# ---- Gli strumenti: con v=1 una nota di media forza sta attorno ai -20 dB --------------------------------------------------------------------
def _attacco(su):
    """Un attacco corto lo fa già lo strumentista: si toglie solo lo scatto del taglio."""
    return su if su > 0.12 else 0.006


def archi(nota, dura, forza=(0.3, 0.3), su=0.35, giu=0.45, chi=VIOLINI, n=12, lato=-0.45, largo=0.4, tremolo=False):
    m = int((dura + giu * 4) * SR)
    t = np.arange(m) / SR
    q = np.interp(t, np.linspace(0, dura, len(forza)), forza)
    a = inviluppo(m, _attacco(su), dura, giu) * (0.25 + 0.75 * q) * 0.2
    apre = (1300, 4200) if chi is VIOLINI else (900, 3200)
    if not tremolo:
        return sezione(chi, hz(nota), a, q, n, lato, largo, apre=apre, stona=6)
    out = np.zeros((2, m + 2000))
    for _ in range(4):
        r, p = rng.uniform(11, 14.5), rng.uniform(0, 6.28)
        y = sezione(chi, hz(nota), a * (0.35 + 0.65 * np.abs(np.sin(np.pi * r * t + p + 0.6 * np.sin(1.7 * t + p))) ** 0.8), q + 0.1, max(3, n // 4), lato, largo, apre=apre, stona=7, dentro=True)
        out[:, :y.shape[1]] += y * 0.6
    return out


def spiccato(nota, forza=0.5, chi=VIOLONCELLI, n=6, lato=0.2, largo=0.3, lungo=0.11):
    m = int((lungo * 5 + 0.05) * SR)
    t = np.arange(m) / SR
    a = np.clip(t / 0.007, 0, 1) * np.exp(-t / lungo) * (0.35 + 0.65 * forza) * 0.34
    y = sezione(chi, hz(nota), a, forza * (0.35 + 0.75 * np.exp(-t / (lungo * 0.6))), n, lato, largo, 0.012, (1600, 5000), 8, dentro=True)
    y[:, :m] += _punta(filtro(rumore(m), 'bandpass', (1100, 5200)) * np.exp(-t / 0.018) * 0.06 * forza, lato)
    return y


def ottoni(nota, dura, forza=(0.4, 0.6, 0.4), chi=CORNI, n=6, su=0.07, giu=0.16, lato=-0.3, largo=0.3, strappo=0.0):
    f, m = hz(nota), int((dura + giu * 5) * SR)
    t = np.arange(m) / SR
    q = np.interp(t, np.linspace(0, dura, len(forza)), forza)
    q = np.clip(q * (1 + strappo * np.exp(-t / 0.09)), 0, 1) * np.where(t > dura, np.exp(-np.maximum(t - dura, 0) / (giu * 0.7)), 1)
    a = inviluppo(m, _attacco(su), dura, giu, 1.1) * (0.16 + 0.84 * q ** 1.15) * 0.24
    return sezione(chi, f, a, q, n, lato, largo, 0.016, (max(500, 2.5 * f), max(1500, 6 * f)))


def voci(nota, dura, forza=(0.2, 0.5, 0.2), chi=DONNE, n=14, su=0.5, giu=0.5, lato=0.0, largo=0.85):
    m = int((dura + giu * 4) * SR)
    t = np.arange(m) / SR
    q = np.clip(np.interp(t, np.linspace(0, dura, len(forza)), forza), 0, 1)
    a = inviluppo(m, max(su, 0.03), dura, giu) * (0.3 + 0.7 * q) * 0.2
    return sezione(chi, hz(nota), a, q, n, lato, largo, 0.035, (1400, 4200), 7, 4, 0.1, dentro=su > 0.12)


def organo(nota, dura, su=0.12, giu=0.5, n=4, lato=0.0):
    m = int((dura + giu * 4) * SR)
    return insieme(ORGANO, hz(nota), inviluppo(m, su, dura, giu) * 0.16, 0.6, n, 3, (6, 0), 9, lato, 0.7, drift=0.8, mano=0.01)


def vetro(nota, giu=2.2, v=1.0, lato=0.0):
    """Campana di vetro."""
    f, m = hz(nota), int(giu * 3.2 * SR)
    t = np.arange(m) / SR
    y = sum(a * np.sin(2 * np.pi * f * r * t + rng.uniform(0, 6.28)) * np.exp(-t / (giu * d)) for r, a, d in [(1, 1, 1), (2.001, 0.4, 0.6), (3.004, 0.22, 0.4), (4.23, 0.13, 0.25), (6.8, 0.05, 0.12), (9.2, 0.03, 0.07)] if f * r < 20000)
    return _punta(y * np.clip(t / 0.003, 0, 1) * v * 0.24, lato)


def arpa(nota, v=1.0, lato=0.0, giu=1.3):
    f, m = hz(nota), int(giu * 3 * SR)
    t = np.arange(m) / SR
    y = sum(np.sin(np.pi * k * 0.21) / k ** 0.75 * np.sin(2 * np.pi * f * k * (1 + 0.00012 * k * k) * t + rng.uniform(0, 6.28)) * np.exp(-t / (giu * (220 / f) ** 0.25 / k ** 0.75)) for k in range(1, int(min(16, 16000 / f)) + 1))
    return _punta((y * np.clip(t / 0.0025, 0, 1) + filtro(rumore(m), 'bandpass', (400, 2600)) * np.exp(-t / 0.006) * 0.12) * v * 0.2, lato)


def macchina(nota, dura, apre, v=1.0, lato=0.0, risale=0.0, n=3):
    """Il basso delle macchine: una sega con il filtro che si apre a ogni passo."""
    m = int((dura + 0.12) * SR)
    t = np.arange(m) / SR
    liv = np.clip(apre * (0.25 + 0.75 * np.exp(-t / (dura * 0.45))) + risale * t / dura, 0, 1)
    a = np.clip(t / 0.004, 0, 1) * np.where(t > dura * 0.8, np.exp(-np.maximum(t - dura * 0.8, 0) / 0.02), 1)
    return np.tanh(insieme(_sega, hz(nota), a, liv, n, 5, (5, 0), 9, lato, 0.3, sparso=0.002, gruppi=1, drift=0.6, mano=0.01) * 1.3) * 0.2 * v


def bram(nota, dura, v=1.0, apre=0.85, su=0.03, giu=0.5):
    """Il ruggito degli ottoni bassi: tuba, tromboni bassi e tromboni al massimo, con sotto una macchina che si apre insieme a loro."""
    f = hz(nota)
    m = int((dura + giu * 4) * SR)
    t = np.arange(m) / SR
    q = np.clip(apre * np.minimum(1, 0.35 + t / 0.16) * np.where(t > dura, np.exp(-np.maximum(t - dura, 0) / (giu * 0.6)), 1 - 0.25 * t / dura), 0, 1)
    a = inviluppo(m, _attacco(su), dura, giu, 0.8)
    y = sum(sezione(c, f * r, a * g, q, n, 0, 0.75, 0.016, (450, 1500), 9) for c, r, g, n in ((TUBE, 1, 1.0, 7), (TROMBONI, 2, 0.9, 7), (TROMBONI, 3, 0.4, 4)))
    y += insieme(_sega, f, a * 0.5, q * 0.6, 5, 9, (4.5, 4), 0.4, 0, 0.7, sparso=0.016)[:, :y.shape[1]]
    return np.tanh(y * 1.7) * 0.2 * v


# ---- Tamburi e colpi ----------------------------------------------------------------------------------------------------------------
def tamburo(f=70, v=1.0, giu=0.5, lato=0.0, schiocco=1.0):
    """Un tamburo grande: la pelle che scende di nota, i suoi modi, lo schiocco delle bacchette."""
    m = int((giu * 5 + 0.1) * SR)
    t = np.arange(m) / SR
    y = np.zeros(m)
    # I modi alti e lo schiocco sono quelli che si sentono da un telefono.
    for r, a, d in [(1, 1, 1), (1.59, 0.6, 0.6), (2.14, 0.42, 0.42), (2.65, 0.3, 0.32), (2.92, 0.26, 0.28), (3.6, 0.22, 0.24), (4.7, 0.2, 0.2), (5.9, 0.18, 0.17), (7.3, 0.15, 0.14), (9.1, 0.1, 0.1)]:
        y += a * np.sin(2 * np.pi * np.cumsum(f * r * (1 + 0.75 * np.exp(-t / 0.026))) / SR + rng.uniform(0, 6.28)) * np.exp(-t / (giu * d))
    y += filtro(rumore(m), 'bandpass', (240, 2600)) * np.exp(-t / 0.03) * 2.2 * schiocco
    y += filtro(rumore(m), 'highpass', 2600) * np.exp(-t / 0.009) * 0.5 * schiocco
    return _punta(np.tanh(y * 1.25) * np.clip(t / 0.0015, 0, 1) * 0.5 * v, lato)


def tamburi(f=68, v=1.0, quanti=6, giu=0.55, schiocco=1.0):
    """Una fila di tamburi che colpiscono quasi insieme."""
    out = np.zeros((2, int((giu * 5.8 + 0.2) * SR)))
    for _ in range(quanti):
        y = tamburo(f * rng.uniform(0.9, 1.16), v * rng.uniform(0.75, 1), giu * rng.uniform(0.8, 1.15), rng.uniform(-0.75, 0.75), schiocco)
        q = int(rng.uniform(0, 0.017) * SR)
        k = min(y.shape[1], out.shape[1] - q)
        out[:, q:q + k] += y[:, :k]
    return out / np.sqrt(quanti) * 1.4


def profondo(da=95, a=34, giu=1.1, v=1.0, forza=3.2):
    """Il colpo che si sente nello stomaco. La saturazione gli dà le armoniche che si sentono anche dal telefono."""
    t = np.arange(int(giu * 5 * SR)) / SR
    y = np.sin(2 * np.pi * np.cumsum(a + (da - a) * np.exp(-t / 0.075)) / SR) * np.exp(-t / giu) * np.clip(t / 0.003, 0, 1) * np.clip((giu * 5 - t) / giu, 0, 1)
    return np.tanh(y * forza) / np.tanh(forza) * v * 0.5


def piatto(giu=2.2, v=1.0):
    """I piatti grandi, veri: `giu` è in quanto si spengono."""
    y = registrazioni.metallo('18crash.stick.shoulder.ff') + np.roll(registrazioni.metallo('17crash.stick.shoulder.ff')[::-1], 300, 1)
    t = np.arange(y.shape[1]) / SR
    n = int(min(giu * 4, t[-1]) * SR)
    return y[:, :n] * np.exp(-t[:n] / giu) * v * 0.16


def tamtam(giu=4.0, v=1.0):
    """Il tam-tam da un metro: il colpo che resta nell'aria."""
    y = registrazioni.metallo('40tamtam.ff')
    n = int(min(giu * 4 * SR, y.shape[1]))
    return y[:, :n] * np.exp(-np.arange(n) / SR / giu) * v * 0.16


def scafo(f=110, giu=1.8, v=1.0, quanti=14):
    """Il metallo dello scafo che risuona: parziali senza accordo, che battono tra loro."""
    m = int(giu * 4 * SR)
    t = np.arange(m) / SR
    out = np.zeros((2, m))
    for i in range(quanti):
        r = f * (1 + 0.83 * i + 0.17 * i * i) * rng.uniform(0.97, 1.03)
        if r > 9000:
            break
        y = np.sin(2 * np.pi * r * t + rng.uniform(0, 6.28)) * np.exp(-t * (1 + 0.22 * i) / giu) * (1 + 0.5 * np.sin(2 * np.pi * rng.uniform(0.7, 3.5) * t)) / (1 + 0.35 * i)
        out += _punta(y, rng.uniform(-0.8, 0.8))
    return out * np.clip(t / 0.002, 0, 1) * v * 0.12


def vento(dura, da, a, v=1.0, picco=0.5, largo=0.7, lati=(0.0, 0.0), curva=1.5):
    """Aria che passa: rumore in una fascia che si sposta da `da` a `a` hertz."""
    m, h = int(dura * SR), 1024
    out, fin, f = np.zeros(m + 4 * h), np.hanning(2 * h + 1)[:-1], np.fft.rfftfreq(2 * h, 1 / SR)
    f[0] = 1
    for i in range(m // h + 1):
        c = da * (a / da) ** min(1, i * h / m)
        s = np.exp(-0.5 * (np.log2(f / c) / (largo / 2)) ** 2) * np.exp(2j * np.pi * rng.random(len(f)))
        y = np.fft.irfft(s, 2 * h)
        out[i * h:(i + 2) * h] += y / np.std(y) * fin
    t = np.linspace(0, 1, m)
    amp = np.where(t < picco, (t / max(picco, 1e-3)) ** curva, (np.maximum(1 - t, 0) / max(1 - picco, 1e-3)) ** 1.2)
    return _punta(out[h:h + m] * amp * v * 0.14, np.linspace(*lati, m))


def rovescia(x):
    """Il suono al contrario: cresce dal nulla e si ferma di colpo sul battito."""
    y = x[:, ::-1].copy()
    k = int(0.012 * SR)
    y[:, -k:] *= np.linspace(1, 0, k)
    return y


# ---- Le macchine: telemetria, dati, radio ---------------------------------------------------------------------------------------------
def bip(f, dura=0.05, v=1.0, lato=0.0, fm=0.0):
    t = np.arange(int((dura + 0.01) * SR)) / SR
    return _punta(np.sin(2 * np.pi * f * t + fm * np.sin(3 * np.pi * f * t)) * np.clip(t / 0.002, 0, 1) * np.clip((dura - t) / 0.004, 0, 1) * v * 0.14, lato)


_MORSE = {'P': '.--.', 'O': '---', 'L': '.-..', 'A': '.-', 'R': '.-.', 'I': '..', 'S': '...'}


def morse(parola, f, punto, v=1.0, lato=0.0):
    """La parola in codice Morse, come un faro lontano."""
    t, pezzi = 0.0, []
    for lettera in parola:
        for s in _MORSE[lettera]:
            d = punto * (3 if s == '-' else 1)
            pezzi.append((t, bip(f, d * 0.92, v, lato)))
            t += d + punto
        t += 2 * punto
    out = np.zeros((2, int((t + 0.1) * SR)))
    for q, y in pezzi:
        a = int(q * SR)
        out[:, a:a + y.shape[1]] += y
    return out


def fischio(dura=2.2, da=6500, a=620, v=1.0, lato=0.0):
    """Un «whistler»: il fulmine lontano che la magnetosfera trasforma in un fischio che scende."""
    m = int(dura * SR)
    t = np.linspace(0, 1, m)
    f = da / (1 + (np.sqrt(da / a) - 1) * t) ** 2 * (1 + 0.004 * _liscio(m, 30))
    return _punta(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * t ** 0.7) ** 1.5 * v * 0.14, lato)


def raggio(dura, da, a, v=1.0, lati=(0.0, 0.0), picco=0.9):
    """Un fascio di energia: seghe strette che salgono di nota mentre il filtro si apre."""
    m = int(dura * SR)
    t = np.linspace(0, 1, m)
    amp = np.where(t < picco, (t / picco) ** 1.4, np.maximum(1 - t, 0) / (1 - picco + 1e-6))
    y = insieme(_sega, da * (a / da) ** t, amp, 0.3 + 0.6 * t, 7, 12, (6, 0), 9, 0, 0.8, sparso=0.001, drift=2)[:, :m]
    p = (np.linspace(*lati, m) + 1) * np.pi / 4
    return y * np.stack([np.cos(p), np.sin(p)]) * 1.414 * v * 0.14


def fondo(dura, v=1.0):
    """Il respiro del vuoto: rumore scuro che si muove piano, il ronzio lontano delle macchine."""
    m = int(dura * SR)
    out = np.zeros((2, m))
    for c in (0, 1):
        for fascia, g, quanto in (((40, 260), 1.0, 0.3), ((420, 1500), 0.3, 0.6)):
            y = filtro(rumore(m), 'bandpass', fascia)
            out[c] += y / np.std(y) * g * (1 + quanto * np.clip(_liscio(m, 0.5), -1, 1))
    return out * v * 0.1


# ---- Il missaggio finale --------------------------------------------------------------------------------------------------------------
def limita(x, tetto=0.89, rilascio=0.18):
    """Un limitatore che guarda avanti sei millesimi: niente passa il tetto e niente scatta."""
    m = (x.shape[1] + 31) // 32
    p = np.pad(np.abs(x).max(0), (0, m * 32 - x.shape[1])).reshape(m, 32).max(1)
    g = np.minimum(1, tetto / np.maximum(p, 1e-9))
    g = np.lib.stride_tricks.sliding_window_view(np.pad(g, (6, 12), constant_values=1), 19).min(1)
    y, r = 1.0, np.exp(-32 / (rilascio * SR))
    for i in range(m):
        y = min(g[i], 1 - (1 - y) * r)
        g[i] = y
    g = np.convolve(np.pad(g, 6, 'edge'), np.ones(13) / 13, 'valid')
    return x * np.interp(np.arange(x.shape[1]), np.arange(m) * 32 + 16, g)


def nastro(x, spinta=1.0):
    """Un filo di saturazione, come un nastro: incolla insieme gli strumenti."""
    return np.tanh(x * spinta) / spinta


def _orecchio(f):
    """Il peso K della ITU-R BS.1770: due filtri, qui nella loro risposta in frequenza."""
    z = np.exp(-2j * np.pi * f / SR)

    def h(b, a):
        return np.abs((b[0] + b[1] * z + b[2] * z * z) / (1 + a[0] * z + a[1] * z * z))
    return h((1.53512485958697, -2.69169618940638, 1.19839281085285), (-1.69065929318241, 0.73248077421585)) * h((1, -2, 1), (-1.99004745483398, 0.99007225036621))


def lufs(x):
    """Quanto è forte per l'orecchio: media, e massimo su 3 secondi e su 0,4."""
    e = (_spettro(x, _orecchio) ** 2).sum(0)
    c = np.concatenate([[0], np.cumsum(e)])
    out = [e.mean()]
    for s in (3, 0.4):
        w = min(int(s * SR), len(e))
        out.append(((c[w:] - c[:-w]) / w).max())
    return [float(-0.691 + 10 * np.log10(q + 1e-12)) for q in out]
