"""SalvaDati - funzioni di utilita' comuni (comandi, formati in italiano, percorsi)."""
import logging
import os
import shlex
import subprocess
import time

LOG = logging.getLogger("salvadati")
VERSION = "1.0"


def setup_logging(logfile=None, level=logging.INFO):
    fmt = logging.Formatter("%(asctime)s %(levelname)s %(threadName)s: %(message)s")
    root = logging.getLogger("salvadati")
    root.setLevel(level)
    for h in list(root.handlers):
        root.removeHandler(h)
    h = logging.FileHandler(logfile, encoding="utf-8") if logfile else logging.StreamHandler()
    h.setFormatter(fmt)
    root.addHandler(h)
    return root


class Result:
    """Esito di un comando esterno."""

    def __init__(self, rc, out, err):
        self.returncode = rc
        self.stdout = out
        self.stderr = err

    @property
    def ok(self):
        return self.returncode == 0


def run(cmd, input=None, timeout=120, secret=None, env=None):
    """Esegue un comando senza shell. 'secret' viene mascherato nel log."""
    # maschera prima di quotare: con un apostrofo la quotatura cambierebbe il testo del segreto
    shown = " ".join(shlex.quote(str(c).replace(secret, "********") if secret else str(c)) for c in cmd)
    LOG.info("$ %s", shown)
    try:
        p = subprocess.run([str(c) for c in cmd], input=input, capture_output=True, text=True,
                           timeout=timeout, env=env, errors="replace")
        res = Result(p.returncode, p.stdout or "", p.stderr or "")
    except FileNotFoundError as e:
        res = Result(127, "", str(e))
    except subprocess.TimeoutExpired:
        res = Result(124, "", "timeout dopo %s s" % timeout)
    err = (res.stderr or "").strip().replace("\n", " | ")
    if secret and err:
        err = err.replace(secret, "********")
    LOG.info("  -> rc=%s %s", res.returncode, err[:400])
    return res


# ---------------------------------------------------------------- formati

def fmt_int(n):
    """12345 -> '12.345' (separatore delle migliaia italiano)."""
    return "{:,}".format(int(n)).replace(",", ".")


def fmt_size(n):
    """Dimensioni come le mostra Esplora file (base 1024): '1,2 GB', '931 GB'."""
    if n is None:
        return ""
    n = float(n)
    if n < 1024:
        return "%d byte" % n
    for unit in ("KB", "MB", "GB", "TB", "PB"):
        n /= 1024.0
        if n < 1024 or unit == "PB":
            if n < 10:
                s = "%.2f" % n
            elif n < 100:
                s = "%.1f" % n
            else:
                s = "%.0f" % n
            if "." in s:
                s = s.rstrip("0").rstrip(".")
            return s.replace(".", ",") + " " + unit
    return ""


def fmt_duration(sec):
    sec = int(max(0, sec))
    h, rem = divmod(sec, 3600)
    m, s = divmod(rem, 60)
    if h:
        return "%d h %02d min" % (h, m)
    if m:
        return "%d min %02d s" % (m, s) if m < 10 else "%d min" % m
    return "%d s" % s


def fmt_datetime(ts=None):
    return time.strftime("%d/%m/%Y %H:%M", time.localtime(ts if ts is not None else time.time()))


def fmt_date(ts):
    return time.strftime("%d/%m/%Y", time.localtime(ts))


def safe_name(s, maxlen=60):
    """Nome sicuro per una cartella su NTFS/exFAT/FAT32."""
    bad = '<>:"/\\|?*'
    out = "".join("_" if (c in bad or ord(c) < 32) else c for c in (s or ""))
    out = out.strip(" .")
    return (out or "senza_nome")[:maxlen].strip(" .")


# ---------------------------------------------------------------- percorsi

def ci_join(base, *parts):
    """Unisce percorsi ignorando maiuscole/minuscole (come Windows). None se non esiste."""
    cur = base
    for part in parts:
        if part in ("", "."):
            continue
        cand = os.path.join(cur, part)
        if os.path.lexists(cand):
            cur = cand
            continue
        want = part.casefold()
        try:
            names = os.listdir(cur)
        except OSError:
            return None
        for name in names:
            if name.casefold() == want:
                cur = os.path.join(cur, name)
                break
        else:
            return None
    return cur


def ci_listdir(path):
    try:
        return sorted(os.listdir(path), key=str.casefold)
    except OSError:
        return []


def dir_has_content(path, ignore=("desktop.ini", "thumbs.db")):
    """True se la cartella contiene almeno un elemento significativo."""
    try:
        with os.scandir(path) as it:
            for e in it:
                if e.name.casefold() not in ignore:
                    return True
    except OSError:
        pass
    return False


def path_is_within(path, root):
    path = os.path.normpath(path)
    root = os.path.normpath(root)
    return path == root or path.startswith(root.rstrip("/") + "/")


def read_sysfs(path, default=""):
    try:
        with open(path) as f:
            return f.read().strip()
    except OSError:
        return default
