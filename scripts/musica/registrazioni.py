"""Gli strumenti e le voci registrati dal vero: qui si scaricano, si tagliano nota per nota e si accordano.

- Orchestra: «Musical Instrument Samples» dell'Università dell'Iowa (Lawrence Fritts), registrati in camera anecoica.
  https://theremin.music.uiowa.edu/MIS.html: "may be downloaded and used for any projects, without restrictions".
- Coro: «VocalSet», 20 cantanti professionisti (Wilkins, Seetharaman, Wahl, Pardo), licenza CC BY 4.0.
  https://zenodo.org/records/1193957

Le registrazioni restano nella cartella di lavoro (POLARIS_REGISTRAZIONI, circa 2 GB): nel repository e nel programma non entrano.
"""
import concurrent.futures
import html
import json
import os
import pathlib
import re
import struct
import subprocess
import urllib.parse
import zlib

import numpy as np

SR = 48000
CARTELLA = pathlib.Path(os.environ.get('POLARIS_REGISTRAZIONI', '/tmp/polaris-registrazioni'))
IOWA = 'https://theremin.music.uiowa.edu/'
VOCALSET, LUNGO = 'https://zenodo.org/api/records/1193957/files/VocalSet.zip/content', 2077087366
#          pagina del sito e file che servono; il primo gruppo è la forza (mf, ff)
STRUMENTI = {
    'corni': ('MISFrenchhorn', r'Horn\.(mf|ff)\.'),
    'trombe': ('MISBbtrumpet', r'Trumpet\.novib\.(mf|ff)\.'),
    'tromboni': ('MIStenortrombone', r'TenorTrombone\.(mf|ff)\.'),
    'bassi': ('MISBassTrombone', r'BassTrombone\.(mf|ff)\.'),
    'tube': ('MISTuba', r'Tuba\.(mf|ff)\.'),
    'violini': ('MISviolin', r'Violin\.arco\.(mf|ff)\.'),
    'viole': ('MISviola', r'Viola\.arco\.\w+\.(mf|ff)\.'),
    'violoncelli': ('MIScello', r'Cello\.arco\.(mf|ff)\.'),
    'contrabbassi': ('MISdoublebass', r'Bass\.arco\.(mf|ff)\.'),
}
CANTI = r'(long_tones/(forte|pp|straight)|scales/(slow_forte|vibrato|slow_piano)|arpeggios/(slow_forte|vibrato))/[^/]*_[aou]\.wav$'
_NOMI = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def midi(n):
    return _NOMI[n[0]] - (n[1] == 'b') + 12 * (int(n[-1]) + 1)


# ---- Scaricare -----------------------------------------------------------------------------------------------------------------
def _curl(url, *altro):
    return subprocess.run(['curl', '-sfL', '--retry', '3', '--max-time', '120', *altro, url], check=True, capture_output=True).stdout


def _tutti(f, cose, quanti=10):
    with concurrent.futures.ThreadPoolExecutor(quanti) as e:
        return list(e.map(f, cose))


def scarica(pagina, quali):
    """I file di una pagina dell'Iowa che corrispondono a `quali`."""
    dove = CARTELLA / 'file'
    dove.mkdir(parents=True, exist_ok=True)
    testo = _curl(f'{IOWA}{pagina}.html').decode('latin1')
    link = [html.unescape(x) for x in re.findall(r'href="([^"]+\.aiff?)"', testo, flags=re.I)]

    def uno(x):
        d = dove / re.sub(r'\s+', '', x.split('/')[-1])
        if not d.exists():
            d.write_bytes(_curl(IOWA + urllib.parse.quote(x)))
        return d
    return _tutti(uno, [x for x in dict.fromkeys(link) if re.search(quali, x.split('/')[-1])])


def scarica_canti():
    """Le note lunghe e le scale sulle vocali A, O, U. Dell'archivio si leggono solo l'indice e i pezzi che servono."""
    dove = CARTELLA / 'canti'
    dove.mkdir(parents=True, exist_ok=True)
    coda = _curl(VOCALSET, '-r', f'{LUNGO - 66000}-{LUNGO - 1}')
    i = coda.rfind(b'PK\x05\x06')
    dim, da = struct.unpack('<II', coda[i + 12:i + 20])
    c, p, voci = _curl(VOCALSET, '-r', f'{da}-{da + dim - 1}'), 0, []
    while c[p:p + 4] == b'PK\x01\x02':
        stretto, largo = struct.unpack('<II', c[p + 20:p + 28])
        a, b, d = struct.unpack('<HHH', c[p + 28:p + 34])
        nome = c[p + 46:p + 46 + a].decode('utf8', 'replace')
        if re.search(CANTI, nome) and not nome.startswith('__MACOSX'):
            voci.append((nome, struct.unpack('<I', c[p + 42:p + 46])[0], stretto, largo))
        p += 46 + a + b + d

    def uno(v):
        nome, inizio, stretto, largo = v
        f = dove / f"{nome.split('/')[1]}-{nome.split('/')[-1]}"
        if not f.exists() or f.stat().st_size != largo:
            b = _curl(VOCALSET, '-r', f'{inizio}-{inizio + stretto + 600}')
            o = 30 + sum(struct.unpack('<HH', b[26:30]))
            f.write_bytes(zlib.decompress(b[o:o + stretto], -15))
        return f
    return _tutti(uno, voci, 12)


# ---- Leggere -------------------------------------------------------------------------------------------------------------------
def leggi(file):
    """AIFF o WAV a 16 o 24 bit, un canale per riga, portato a 48.000 campioni al secondo."""
    b = file.read_bytes()
    aiff = b[:4] == b'FORM'
    i, canali, bit, sr, dati = 12, 1, 16, 44100, b''
    while i < len(b) - 8:
        nome, n = b[i:i + 4], struct.unpack('>I' if aiff else '<I', b[i + 4:i + 8])[0]
        if nome == b'COMM':
            canali, _, bit = struct.unpack('>hIh', b[i + 8:i + 16])
            e, m = struct.unpack('>HQ', b[i + 16:i + 26])
            sr = m * 2.0 ** (e - 16383 - 63)
        elif nome == b'fmt ':
            _, canali, sr, _, _, bit = struct.unpack('<HHIIHH', b[i + 8:i + 24])
        elif nome in (b'SSND', b'data'):
            dati = b[i + (16 if aiff else 8):i + 8 + n]
        i += 8 + n + (n & 1)
    if bit == 24:
        q = np.frombuffer(dati[:len(dati) // 3 * 3], np.uint8).reshape(-1, 3).astype(np.int32)
        q = q if aiff else q[:, ::-1]
        x = ((q[:, 0] << 24 | q[:, 1] << 16 | q[:, 2] << 8) >> 8) / 2 ** 23
    else:
        x = np.frombuffer(dati[:len(dati) // 2 * 2], '>i2' if aiff else '<i2') / 2 ** 15
    x = x[:len(x) // canali * canali].reshape(-1, canali).T
    n = x.shape[1]
    m, k = int(n * SR / sr), None
    X = np.fft.rfft(x)
    k = m // 2 + 1
    X = X[:, :k] if k <= X.shape[1] else np.pad(X, ((0, 0), (0, k - X.shape[1])))
    return np.fft.irfft(X, m) * m / n


def _livello(x, h=SR // 100):
    """Quanto è forte ogni centesimo di secondo, in dB."""
    return 10 * np.log10((x[:len(x) // h * h].reshape(-1, h) ** 2).mean(1) + 1e-12)


# ---- Tagliare nota per nota ------------------------------------------------------------------------------------------------------
def altezza(x, da, a):
    """La nota di un suono, in semitoni (con i decimali), cercata tra `da` e `a`: vince quella con le armoniche più forti."""
    n, m = min(len(x), SR), 1 << 18
    X = np.log(np.abs(np.fft.rfft(x[:n] * np.hanning(n), m)) + 1e-5)
    prove = np.arange(da - 0.6, a + 0.6, 0.02)
    f = 440 * 2 ** ((prove - 69) / 12) * m / SR
    # Le mezze armoniche contano contro: senza, un'ottava sotto sembrerebbe altrettanto giusta.
    voto = sum(X[np.minimum((f * k).round().astype(int), m // 2)] - 0.5 * X[np.minimum((f * (k - 0.5)).round().astype(int), m // 2)] for k in range(1, 9))
    return float(prove[int(np.argmax(voto))])


def _scarto(n, y):
    """Di quanti semitoni un suono si scosta dalla nota `n`: lo dicono le armoniche più forti del pezzo tenuto."""
    m = 1 << 19
    z = y[len(y) // 5:len(y) * 17 // 20]
    X = np.abs(np.fft.rfft(z * np.hanning(len(z)), m)) ** 2
    f, somma, peso = 440 * 2 ** ((n - 69) / 12) * m / SR, 0.0, 0.0
    for k in range(1, 9):
        a, b, w = (int(f * k * q) for q in (0.955, 1.047, 0.015))
        if b + w >= len(X):
            break
        c = a + int(np.argmax(np.convolve(X[a:b], np.ones(2 * w + 1), 'same')))
        g = X[c - w:c + w + 1]
        q = np.sqrt(g.sum())
        somma += q * 12 * np.log2(np.arange(c - w, c + w + 1) @ g / g.sum() / (f * k))
        peso += q
    return somma / peso


def intonate(note):
    """L'altezza al centesimo. Se la seconda misura non conferma la prima, la nota è dubbia: via."""
    out = []
    for n, tipo, y in note:
        d = _scarto(n, y)
        if abs(d) < 0.4 and abs(_scarto(n + d, y)) < 0.08:
            out.append((n + d, tipo, y))
    return out


def taglia(file):
    """Una scala cromatica suonata nota per nota → [(altezza, forza, suono)]: solo le note riconosciute senza dubbi."""
    prima, ultima = re.search(r'\.([A-G]b?\d)([A-G]b?\d)?\.aiff?$', file.name).groups()
    da = midi(prima)
    a = midi(ultima) if ultima else da
    x = leggi(file)[0]
    h = SR // 100
    e = _livello(x)
    e -= np.percentile(e, 97)
    meglio, visti = [], set()
    for soglia in range(-46, -8, 3):
        bordi = np.flatnonzero(np.diff(np.concatenate([[0], (e > soglia).astype(int), [0]]))).reshape(-1, 2)
        uniti = []
        for p, q in bordi:
            if uniti and p - uniti[-1][1] < 10:
                uniti[-1][1] = q
            else:
                uniti.append([p, q])
        uniti = [(p, q) for p, q in uniti if q - p > 60]
        if tuple(uniti) in visti:
            continue
        visti.add(tuple(uniti))
        note = []
        for p, q in uniti:
            y = x[max(0, p * h - h):q * h]
            n = altezza(y[int(0.2 * SR):], da, a)
            if abs(n - round(n)) < 0.38 and (not note or round(n) > round(note[-1][0])):
                note.append((n, re.search(r'\.(mf|ff)\.', file.name)[1], y))
        if len(note) > len(meglio):
            meglio = note
        if len(meglio) == a - da + 1:
            break
    return intonate(meglio)


def canta(file):
    """Un canto → le sue note tenute più di sei decimi: [(altezza, vocale e forza, suono)]."""
    x = leggi(file)[0]
    h, n = SR // 100, 4096
    e = _livello(x)
    e -= np.percentile(e, 95)
    q = np.lib.stride_tricks.sliding_window_view(np.pad(x, n // 2), n)[::h][:len(e)] * np.hanning(n)
    r = np.fft.irfft(np.abs(np.fft.rfft(q, 2 * n)) ** 2)[:, :n]
    fin = np.fft.irfft(np.abs(np.fft.rfft(np.hanning(n), 2 * n)) ** 2)[:n]
    r = r / (r[:, :1] + 1e-12) / (fin / fin[0] + 1e-3)
    lo, hi = SR // 1150, SR // 75
    r = r[:, lo:hi]
    # Il primo ritardo quasi buono quanto il migliore: gli altri sono i suoi multipli.
    primo = np.argmax(r > 0.92 * r.max(1, keepdims=True), 1)
    p = primo + np.array([np.argmax(r[i, k:k + 12]) for i, k in enumerate(primo)])
    nota = 69 + 12 * np.log2(SR / (p + lo) / 440)
    nota[(r.max(1) < 0.75) | (e < -26)] = np.nan
    vocale = file.stem[-1]
    forza = 'mf' if re.search(r'pp|piano|straight', file.stem) else 'ff'
    out, i = [], 0
    while i < len(nota):
        if np.isnan(nota[i]):
            i += 1
            continue
        j = i
        # Avanti finché la nota, tolto il vibrato, è la stessa.
        while j < len(nota) and not np.isnan(nota[j]) and abs(nota[j] - np.median(nota[i:j + 1])) < 1.3 and abs(np.median(nota[max(i, j - 18):j + 1]) - np.median(nota[i:j + 1])) < 0.45:
            j += 1
        if j - i > 62:
            out.append((float(np.median(nota[i + 8:j - 8])), vocale + forza, x[i * h:j * h]))
        i = max(j, i + 1)
    return intonate(out)


def raccolta(nome):
    """Tutte le note di uno strumento (o di 'donne', 'uomini'), dal disco se ci sono già: [(altezza, forza, suono)]."""
    f = CARTELLA / f'{nome}.npz'
    if not f.exists():
        if nome in STRUMENTI:
            file, come = scarica(*STRUMENTI[nome]), taglia
        else:
            file, come = [x for x in scarica_canti() if x.name.startswith({'donne': 'female', 'uomini': 'male'}[nome])], canta
        with concurrent.futures.ProcessPoolExecutor() as e:
            note = [(n, t, y, x.name) for x, v in zip(file, e.map(come, file)) for n, t, y in v]
        np.savez(f, dati=json.dumps([(n, t, x) for n, t, _, x in note]), **{str(i): (y / np.abs(y).max() * 32000).astype(np.int16) for i, (_, _, y, _) in enumerate(note)})
    z = np.load(f)
    return [(n, t, z[str(i)].astype(np.float32) / 32000, x) for i, (n, t, x) in enumerate(json.loads(str(z['dati'])))]


_METALLI = {}


def metallo(nome):
    """Un piatto o un tam-tam in stereo, dal colpo in poi, alla forza di un suono medio."""
    if nome not in _METALLI:
        x = leggi(scarica('MISgongtamtams' if 'tamtam' in nome else 'MIScymbals', re.escape(nome))[0])
        e = _livello(x.mean(0))
        x = x[:, max(0, int(np.argmax(e > e.max() - 25)) - 1) * (SR // 100):][:, :14 * SR]
        _METALLI[nome] = x / np.sqrt(np.mean(x[:, :SR // 2] ** 2))
    return _METALLI[nome]
