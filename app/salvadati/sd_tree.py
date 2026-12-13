"""SalvaDati - elementi da copiare, attraversamento delle cartelle e analisi (dimensioni, file solo online)."""
import errno
import os
import threading

from sd_util import LOG

# attributi NTFS (FILE_ATTRIBUTE_*)
A_READONLY = 0x1
A_HIDDEN = 0x2
A_SYSTEM = 0x4
A_REPARSE = 0x400
A_OFFLINE = 0x1000
A_ENCRYPTED = 0x4000
A_RECALL_ON_OPEN = 0x40000
A_RECALL_ON_DATA_ACCESS = 0x400000
A_NOT_LOCAL = A_OFFLINE | A_RECALL_ON_OPEN | A_RECALL_ON_DATA_ACCESS

FAT32_MAX = 4 * 1024 ** 3 - 1          # dimensione massima di un file su FAT32

JUNK_FILES = {"desktop.ini", "thumbs.db", "ehthumbs.db", "ehthumbs_vista.db"}
SKIP_DIRS_ANYWHERE = {"$recycle.bin", "system volume information"}


def ntfs_attrs(path):
    """Attributi NTFS del file (via xattr dei driver ntfs3/ntfs-3g), None se non disponibili."""
    try:
        b = os.getxattr(path, "system.ntfs_attrib_be", follow_symlinks=False)
        return int.from_bytes(b[:4], "big")
    except OSError:
        return None


class Part:
    """Una sorgente (cartella o file) con la sua destinazione relativa."""

    def __init__(self, src, dst, win="", is_file=False, excludes=(), top_excludes=(),
                 top_exclude_prefixes=(), only_ext=None):
        self.src = src
        self.dst = dst.strip("/")
        self.win = win or src
        self.is_file = is_file
        self.excludes = {os.path.normpath(x) for x in excludes if x}
        self.top_excludes = {x.casefold() for x in top_excludes}
        self.top_exclude_prefixes = tuple(x.casefold() for x in top_exclude_prefixes)
        self.only_ext = tuple(e.casefold() for e in only_ext) if only_ext else None

    def __repr__(self):
        return "Part(%r -> %r)" % (self.src, self.dst)


class CopyItem:
    """Voce selezionabile nell'interfaccia (es. 'Documenti di mario')."""

    def __init__(self, key, label, parts, checked=True, note="", kind="folder", available=True, short=None,
                 icon=None):
        self.key = key
        self.label = label
        self.parts = parts
        self.default_checked = checked
        self.note = note
        self.short = note if short is None else short   # nota breve per l'elenco
        self.icon = icon or kind
        self.kind = kind            # folder | onedrive | extra | profile | root | partition
        self.available = available and bool(parts)
        self.estimate = None        # stima (byte usati) prima dell'analisi, per le partizioni intere
        self.install = None
        self.user = None
        self.reset_scan()

    def reset_scan(self):
        self.scan_state = "pending"   # pending | running | done | error
        self.bytes = 0
        self.files = 0
        self.dirs = 0
        self.online_files = 0
        self.online_bytes = 0
        self.unsupported = 0          # reparse non leggibili (driver ntfs-3g)
        self.big_files = 0            # file >= 4 GB (problema su FAT32)
        self.errors = 0

    def adopt_scan(self, other):
        for a in ("scan_state", "bytes", "files", "dirs", "online_files", "online_bytes",
                  "unsupported", "big_files", "errors"):
            setattr(self, a, getattr(other, a))
        if self.scan_state == "running":
            self.scan_state = "pending"

    def __repr__(self):
        return "CopyItem(%s)" % self.key


def walk_part(part, stop=None):
    """Genera gli eventi di una parte, in ordine alfabetico:
       ("dir", src, rel, stat) | ("file", src, rel, stat) | ("skip", src, rel, motivo, size)
       | ("error", src, rel, OSError)
    Non segue MAI collegamenti/giunzioni (evita doppioni e cicli)."""
    if part.is_file:
        try:
            st = os.lstat(part.src)
        except OSError as e:
            yield ("error", part.src, "", e)
            return
        name = os.path.basename(part.src)
        ev = _classify_file(part.src, name, st)
        if ev:
            yield (ev[0], part.src, "", ev[1], ev[2])
        else:
            yield ("file", part.src, "", st)
        return

    stack = [(part.src, "")]
    while stack:
        if stop is not None and stop.is_set():
            return
        d, rel = stack.pop()
        try:
            with os.scandir(d) as it:
                entries = sorted(it, key=lambda e: e.name.casefold())
        except OSError as e:
            yield ("error", d, rel, e)
            continue
        subdirs = []
        for e in entries:
            name = e.name
            path = e.path
            r = rel + "/" + name if rel else name
            if part.excludes and os.path.normpath(path) in part.excludes:
                continue
            low = name.casefold()
            if not rel:
                if low in part.top_excludes or (part.top_exclude_prefixes and low.startswith(part.top_exclude_prefixes)):
                    continue
            try:
                if e.is_symlink():
                    # giunzioni e collegamenti simbolici: mai seguiti. Con il driver di riserva
                    # ntfs-3g i file OneDrive appaiono come collegamenti non leggibili.
                    try:
                        target = os.readlink(path)
                    except OSError:
                        target = None
                    if target is None or target.startswith("unsupported reparse"):
                        yield ("skip", path, r, "reparse", 0)
                    continue
                if e.is_dir(follow_symlinks=False):
                    if low in SKIP_DIRS_ANYWHERE:
                        continue
                    if part.only_ext is not None:
                        continue
                    subdirs.append((path, r, e.stat(follow_symlinks=False)))
                    continue
                if e.is_file(follow_symlinks=False):
                    if part.only_ext is not None and not low.endswith(part.only_ext):
                        continue
                    st = e.stat(follow_symlinks=False)
                    ev = _classify_file(path, low, st)
                    if ev:
                        yield (ev[0], path, r, ev[1], ev[2])
                    else:
                        yield ("file", path, r, st)
                    continue
                # fifo, socket, dispositivi: ignorati
            except OSError as ex:
                yield ("error", path, r, ex)
        for path, r, st in subdirs:
            yield ("dir", path, r, st)
        for path, r, st in reversed(subdirs):
            stack.append((path, r))


def _classify_file(path, low_name, st):
    """None se il file va copiato, altrimenti ("skip", motivo, dimensione)."""
    low = low_name.casefold()
    if low in JUNK_FILES or (low.startswith("~$") and st.st_size < 1024):
        return ("skip", "junk", st.st_size)
    # File "solo online" di OneDrive/SharePoint: segnaposto senza dati sul disco.
    # Si controllano gli attributi solo quando lo spazio allocato e' inferiore alla dimensione.
    if st.st_size > 0 and st.st_blocks * 512 < st.st_size:
        a = ntfs_attrs(path)
        if a is not None and a & A_NOT_LOCAL:
            return ("skip", "online", st.st_size)
    return None


def scan_item(item, stop=None):
    """Calcola dimensioni e conteggi di una voce (stesse regole della copia)."""
    tmp = CopyItem(item.key, item.label, item.parts)
    tmp.scan_state = "running"
    item.scan_state = "running"
    try:
        for part in item.parts:
            for ev in walk_part(part, stop):
                kind = ev[0]
                if kind == "file":
                    st = ev[3]
                    tmp.files += 1
                    tmp.bytes += st.st_size
                    if st.st_size > FAT32_MAX:
                        tmp.big_files += 1
                elif kind == "dir":
                    tmp.dirs += 1
                elif kind == "skip":
                    if ev[3] == "online":
                        tmp.online_files += 1
                        tmp.online_bytes += ev[4]
                    elif ev[3] == "reparse":
                        tmp.unsupported += 1
                elif kind == "error":
                    tmp.errors += 1
                # aggiornamento progressivo (lettura dall'interfaccia)
                if tmp.files % 500 == 0:
                    item.bytes, item.files, item.dirs = tmp.bytes, tmp.files, tmp.dirs
            if stop is not None and stop.is_set():
                item.scan_state = "pending"
                return False
        tmp.scan_state = "done"
        item.adopt_scan(tmp)
        item.scan_state = "done"
        return True
    except Exception:
        LOG.exception("analisi fallita per %s", item.key)
        item.scan_state = "error"
        return False


class Scanner(threading.Thread):
    """Analizza in sottofondo le voci richieste, una alla volta."""

    def __init__(self):
        super().__init__(name="analisi", daemon=True)
        self.queue = []
        self.cv = threading.Condition()
        self.stop_event = threading.Event()
        self.current = None
        self.paused = False

    def request(self, items, front=False):
        with self.cv:
            for it in items:
                if it.scan_state in ("pending", "error") and it not in self.queue and it is not self.current:
                    if front:
                        self.queue.insert(0, it)
                    else:
                        self.queue.append(it)
            self.cv.notify()

    def forget(self, keep_keys):
        with self.cv:
            self.queue = [i for i in self.queue if i.key in keep_keys]

    def busy(self):
        with self.cv:
            return self.current is not None or bool(self.queue)

    def run(self):
        while True:
            with self.cv:
                while (not self.queue or self.paused) and not self.stop_event.is_set():
                    self.cv.wait(1.0)
                if self.stop_event.is_set():
                    return
                self.current = self.queue.pop(0)
            item = self.current
            if item.scan_state in ("pending", "error"):
                scan_item(item, self.stop_event)
            with self.cv:
                self.current = None


def errno_category(e):
    n = getattr(e, "errno", None)
    if n in (errno.EIO, errno.ENXIO, errno.EBADMSG):
        return "lettura"
    if n in (errno.EACCES, errno.EPERM):
        return "accesso"
    if n in (errno.EOPNOTSUPP, errno.ENOTSUP if hasattr(errno, "ENOTSUP") else -1):
        return "formato"
    if n in (errno.ENAMETOOLONG, errno.EINVAL, errno.EILSEQ):
        return "nome"
    if n == errno.ENOENT:
        return "sparito"
    return "altro"
