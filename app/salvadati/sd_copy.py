"""SalvaDati - motore di copia (con ripresa), verifica facoltativa e rapporto finale."""
import errno
import hashlib
import os
import re
import threading
import time

from sd_disks import free_space
from sd_tree import A_ENCRYPTED, FAT32_MAX, errno_category, ntfs_attrs, scan_item, walk_part
from sd_util import LOG, VERSION, fmt_datetime, fmt_duration, fmt_int, fmt_size

BUF = 4 * 1024 * 1024
REPORT = "Rapporto_SalvaDati.txt"
MANIFEST = "Verifica_SalvaDati.md5"
FOLDER_PREFIX = "SalvaDati_"

CATEGORIES = [
    ("online", "Solo online (OneDrive/SharePoint): non sono su questo PC ma nel cloud"),
    ("reparse", "File OneDrive non leggibili con il driver NTFS di riserva"),
    ("fat32", "Piu' grandi di 4 GB: non copiabili su un disco FAT32 (usa exFAT o NTFS)"),
    ("lettura", "Errore di lettura dal disco del PC (possibile settore danneggiato)"),
    ("efs", "Cifrati con EFS di Windows: leggibili solo con il certificato dell'utente"),
    ("accesso", "Accesso negato"),
    ("formato", "Compressione di Windows non supportata (WOF/CompactOS)"),
    ("nome", "Nome non valido per il disco di destinazione"),
    ("sparito", "Non piu' presenti durante la copia"),
    ("verifica", "Copia NON identica all'originale (verifica fallita)"),
    ("altro", "Altri errori"),
]
CAT_LABEL = dict(CATEGORIES)
WARN_ONLY = {"online", "reparse"}       # non sono errori: i file non erano sul PC
MAX_LISTED = 3000


class DestError(Exception):
    """Problema grave sul disco di destinazione: la copia si ferma."""


class Cancelled(Exception):
    pass


class _ReadErr(Exception):
    def __init__(self, e):
        self.e = e


class _WriteErr(Exception):
    def __init__(self, e):
        self.e = e


def backup_folder_name(pc, dest_root=None):
    from sd_util import safe_name
    name = "%s%s_%s" % (FOLDER_PREFIX, safe_name(pc or "PC", 40).replace(" ", "_"), time.strftime("%Y-%m-%d_%H%M"))
    out, n = name, 2
    while dest_root and os.path.lexists(os.path.join(dest_root, out)):   # nuova copia nello stesso minuto
        out, n = "%s_%d" % (name, n), n + 1
    return out


def find_previous(dest_root, pc):
    """Copie precedenti dello stesso PC su questa destinazione: [(nome, esito, data)]."""
    from sd_util import safe_name
    want = "%s%s_" % (FOLDER_PREFIX, safe_name(pc or "PC", 40).replace(" ", "_"))
    out = []
    try:
        names = os.listdir(dest_root)
    except OSError:
        return out
    for n in sorted(names, reverse=True):
        p = os.path.join(dest_root, n)
        if not (n.startswith(want) and os.path.isdir(p)):
            continue
        esito = "interrotta"
        rp = os.path.join(p, REPORT)
        try:
            with open(rp, encoding="utf-8-sig", errors="replace") as f:
                for line in f.read(4000).splitlines():
                    if line.startswith("Esito:"):
                        s = line.split(":", 1)[1].strip()
                        esito = "interrotta" if s.startswith(("IN CORSO", "INTERROTTA")) else "completata"
                        break
        except OSError:
            pass
        out.append((n, esito, os.stat(p).st_mtime))
    return out


class CopyJob(threading.Thread):
    def __init__(self, plan, dest_root, folder_name, meta, dest_fstype, verify=False, markers=()):
        super().__init__(name="copia", daemon=True)
        self.markers = tuple(markers)     # file vuoti da creare nella cartella della copia (es. .ventoyignore)
        self.plan = plan                  # [(CopyItem, prefisso_destinazione)]
        self.dest_root = dest_root
        self.folder_name = folder_name
        self.backup_dir = os.path.join(dest_root, folder_name)
        self.meta = meta
        self.fat32 = dest_fstype == "vfat"
        self.verify = verify
        self.cancel = threading.Event()
        self.done_event = threading.Event()
        # stato letto dall'interfaccia
        self.phase = "analisi"
        self.total_bytes = self.total_files = 0
        self.done_bytes = self.done_files = 0
        self.copied_bytes = self.copied_files = 0
        self.existing_bytes = self.existing_files = 0
        self.verify_total = self.verify_done = 0
        self.verified_files = 0
        self.current = ""
        self.notes = {k: [] for k, _ in CATEGORIES}
        self.note_bytes = {k: 0 for k, _ in CATEGORIES}
        self.note_count = {k: 0 for k, _ in CATEGORIES}
        self.result = None
        self.fatal_msg = ""
        self.started_at = time.time()
        self.finished_at = None
        self.item_stats = {}
        self.item_index = -1          # voce in copia (indice nel piano)
        self.item_problems = {}       # chiave voce -> numero di file con problemi
        self.item_online = {}         # chiave voce -> file solo online
        self._cur_key = None
        self._dirtimes = []

    # ------------------------------------------------------------ utilita'
    def _note(self, cat, display, size=0, msg=""):
        if self._cur_key is not None:
            d = self.item_online if cat in WARN_ONLY else self.item_problems
            d[self._cur_key] = d.get(self._cur_key, 0) + 1
        self.note_count[cat] += 1
        self.note_bytes[cat] += size or 0
        if len(self.notes[cat]) < MAX_LISTED:
            self.notes[cat].append((display, size, msg))
        if cat not in WARN_ONLY:
            LOG.warning("[%s] %s %s", cat, display, msg)

    @property
    def error_count(self):
        return sum(v for k, v in self.note_count.items() if k not in WARN_ONLY)

    def request_cancel(self):
        self.cancel.set()

    # ------------------------------------------------------------ esecuzione
    def run(self):
        try:
            self._run()
            if self.cancel.is_set():
                self.result = "cancelled"
            elif self.error_count:
                self.result = "error"
            elif any(self.note_count[k] for k in WARN_ONLY):
                self.result = "warn"
            else:
                self.result = "ok"
        except Cancelled:
            self.result = "cancelled"
        except DestError as e:
            self.result = "fatal"
            self.fatal_msg = str(e)
            LOG.error("copia fermata: %s", e)
        except Exception as e:
            LOG.exception("errore imprevisto nella copia")
            self.result = "fatal"
            self.fatal_msg = "Errore imprevisto: %s" % e
        finally:
            self.finished_at = time.time()
            self.phase = "chiusura"
            try:
                if os.path.isdir(self.backup_dir):
                    self._write_report()
            except Exception:
                LOG.exception("scrittura del rapporto non riuscita")
            try:
                os.sync()
            except Exception:
                pass
            self.phase = "fine"
            self.done_event.set()

    def _run(self):
        self.phase = "analisi"
        for item, _ in self.plan:
            if item.scan_state != "done":
                self.current = "Analisi: " + item.label
                scan_item(item, self.cancel)
                if self.cancel.is_set():
                    raise Cancelled()
        self.total_bytes = sum(i.bytes for i, _ in self.plan)
        self.total_files = sum(i.files for i, _ in self.plan)
        resume = os.path.isdir(self.backup_dir)
        free, _ = free_space(self.dest_root)
        if free is not None and not resume and self.total_bytes + 64 * 1024 ** 2 > free:
            raise DestError("Spazio insufficiente sul disco di destinazione: servono %s, liberi %s."
                            % (fmt_size(self.total_bytes), fmt_size(free)))
        try:
            os.makedirs(self.backup_dir, exist_ok=True)
        except OSError as e:
            raise DestError("Impossibile creare la cartella sul disco di destinazione: %s" % e)
        for m in self.markers:
            try:
                open(os.path.join(self.backup_dir, m), "a").close()
            except OSError as e:
                LOG.warning("file %s non creato: %s", m, e)
        self._write_report(preliminary=True)
        manifest = None
        if self.verify:
            manifest = open(os.path.join(self.backup_dir, MANIFEST), "w", encoding="utf-8", newline="\n")
        self.phase = "copia"
        try:
            for idx, (item, prefix) in enumerate(self.plan):
                self.item_index = idx
                self._cur_key = item.key
                before = (self.copied_files, self.copied_bytes, self.existing_files, self.existing_bytes)
                for part in item.parts:
                    self._copy_part(item, prefix, part, manifest)
                self.item_stats[item.key] = (self.copied_files - before[0], self.copied_bytes - before[1],
                                             self.existing_files - before[2], self.existing_bytes - before[3])
            self.item_index = len(self.plan)
            self._cur_key = None
        finally:
            if manifest:
                manifest.close()
            for d, at, mt in reversed(self._dirtimes):
                try:
                    os.utime(d, ns=(at, mt))
                except OSError:
                    pass
        self.current = ""
        self.phase = "sync"
        os.sync()
        if self.verify:
            self.phase = "verifica"
            self._verify()

    def _copy_part(self, item, prefix, part, manifest):
        base = os.path.join(self.backup_dir, prefix, part.dst)
        failed_dirs = []
        if part.is_file:
            try:
                os.makedirs(os.path.dirname(base), exist_ok=True)
            except OSError as e:
                self._dest_check(e)
                self._note("nome", part.win, 0, str(e))
                return
        else:
            try:
                os.makedirs(base, exist_ok=True)
            except OSError as e:
                self._dest_check(e)
                self._note("nome", part.win, 0, str(e))
                return
            try:
                st = os.stat(part.src)
                self._dirtimes.append((base, st.st_atime_ns, st.st_mtime_ns))
            except OSError:
                pass
        for ev in walk_part(part, self.cancel):
            if self.cancel.is_set():
                raise Cancelled()
            kind, src, rel = ev[0], ev[1], ev[2]
            if failed_dirs and any(rel.startswith(f + "/") for f in failed_dirs):
                continue
            display = part.win.rstrip("\\") + "\\" + rel.replace("/", "\\") if rel else part.win
            if kind == "dir":
                d = os.path.join(base, rel)
                try:
                    os.makedirs(d, exist_ok=True)
                    self._dirtimes.append((d, ev[3].st_atime_ns, ev[3].st_mtime_ns))
                except OSError as e:
                    self._dest_check(e)
                    failed_dirs.append(rel)
                    self._note("nome", display, 0, str(e))
            elif kind == "file":
                dst = base if part.is_file else os.path.join(base, rel)
                self._copy_file(src, dst, ev[3], display, manifest)
            elif kind == "skip":
                if ev[3] in ("online", "reparse"):
                    self._note(ev[3], display, ev[4])
            elif kind == "error":
                cat = errno_category(ev[3])
                self._note(cat, display, 0, ev[3].strerror or str(ev[3]))

    def _dest_check(self, e):
        """Errori che indicano un problema del disco di destinazione (spazio, scollegato...)."""
        n = getattr(e, "errno", None)
        if n in (errno.ENOSPC, errno.EDQUOT):
            raise DestError("Spazio esaurito sul disco di destinazione.")
        if n in (errno.EROFS, errno.EIO, errno.ENODEV, errno.ENXIO, errno.ESHUTDOWN):
            raise DestError("Errore di scrittura sul disco di destinazione (%s). Il disco e' stato scollegato "
                            "o e' danneggiato?" % (e.strerror or e))

    def _copy_file(self, src, dst, st, display, manifest):
        size = st.st_size
        self.current = display
        if self.fat32 and size > FAT32_MAX:
            self._note("fat32", display, size)
            self.done_bytes += size
            return
        try:
            dst_st = os.stat(dst)
        except OSError:
            dst_st = None
        if dst_st is not None and dst_st.st_size == size and abs(dst_st.st_mtime - st.st_mtime) <= 2.0:
            # gia' copiato in precedenza (ripresa)
            if manifest is not None:
                h = self._hash_path(src, display)
                if h:
                    self._manifest_line(manifest, h, dst)
            self.existing_files += 1
            self.existing_bytes += size
            self.done_files += 1
            self.done_bytes += size
            return
        md5 = hashlib.md5() if manifest is not None else None
        copied = 0
        try:
            fin = os.open(src, os.O_RDONLY)
        except OSError as e:
            self._note(self._read_cat(src, e), display, size, e.strerror or str(e))
            self.done_bytes += size
            return
        try:
            try:
                fout = os.open(dst, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o644)
            except OSError as e:
                self._dest_check(e)
                cat = "nome" if e.errno in (errno.EINVAL, errno.ENAMETOOLONG, errno.EILSEQ) else "altro"
                self._note(cat, display, size, e.strerror or str(e))
                self.done_bytes += size
                return
            try:
                try:
                    os.posix_fadvise(fin, 0, 0, os.POSIX_FADV_SEQUENTIAL)
                except (OSError, AttributeError):
                    pass
                while True:
                    if self.cancel.is_set():
                        raise Cancelled()
                    try:
                        buf = os.read(fin, BUF)
                    except OSError as e:
                        raise _ReadErr(e)
                    if not buf:
                        break
                    mv = memoryview(buf)
                    while mv:
                        try:
                            n = os.write(fout, mv)
                        except OSError as e:
                            raise _WriteErr(e)
                        mv = mv[n:]
                    if md5 is not None:
                        md5.update(buf)
                    copied += len(buf)
                    self.done_bytes += len(buf)
            finally:
                try:
                    os.close(fout)
                except OSError as e:
                    raise _WriteErr(e)
            try:
                os.utime(dst, ns=(st.st_atime_ns, st.st_mtime_ns))
            except OSError:
                pass
            self.done_files += 1
            self.copied_files += 1
            self.copied_bytes += copied
            self.done_bytes += max(0, size - copied)
            if md5 is not None:
                self._manifest_line(manifest, md5.hexdigest(), dst)
        except _ReadErr as r:
            self._unlink(dst)
            self._note(self._read_cat(src, r.e), display, size, r.e.strerror or str(r.e))
            self.done_bytes += max(0, size - copied)
        except _WriteErr as w:
            self._unlink(dst)
            if w.e.errno == errno.EFBIG:
                self._note("fat32", display, size)
                self.done_bytes += max(0, size - copied)
                return
            self._dest_check(w.e)
            raise DestError("Errore di scrittura sul disco di destinazione: %s" % (w.e.strerror or w.e))
        except Cancelled:
            self._unlink(dst)
            raise
        finally:
            os.close(fin)

    def _read_cat(self, src, e):
        if getattr(e, "errno", None) in (errno.EACCES, errno.EPERM):
            a = ntfs_attrs(src)
            if a is not None and a & A_ENCRYPTED:
                return "efs"
        return errno_category(e)

    @staticmethod
    def _unlink(p):
        try:
            os.unlink(p)
        except OSError:
            pass

    def _manifest_line(self, manifest, digest, dst):
        rel = os.path.relpath(dst, self.backup_dir)
        if "\n" in rel or "\\" in rel:
            return
        manifest.write("%s *%s\n" % (digest, rel))

    def _hash_path(self, path, display):
        h = hashlib.md5()
        try:
            with open(path, "rb", buffering=0) as f:
                while True:
                    if self.cancel.is_set():
                        raise Cancelled()
                    b = f.read(BUF)
                    if not b:
                        break
                    h.update(b)
            return h.hexdigest()
        except OSError as e:
            self._note(self._read_cat(path, e), display, 0, e.strerror or str(e))
            return None

    def _verify(self):
        """Rilegge dal disco di destinazione ogni file copiato e lo confronta con l'originale."""
        try:
            with open("/proc/sys/vm/drop_caches", "w") as f:
                f.write("3\n")      # obbliga a rileggere davvero dal disco esterno
        except OSError:
            pass
        mpath = os.path.join(self.backup_dir, MANIFEST)
        entries = []
        try:
            with open(mpath, encoding="utf-8") as f:
                for line in f:
                    m = re.match(r"^([0-9a-f]{32}) \*(.*)$", line.rstrip("\n"))
                    if m:
                        entries.append((m.group(1), m.group(2)))
        except OSError as e:
            self._note("verifica", MANIFEST, 0, str(e))
            return
        sizes = {}
        for _, rel in entries:
            try:
                sizes[rel] = os.stat(os.path.join(self.backup_dir, rel)).st_size
            except OSError:
                sizes[rel] = 0
        self.verify_total = sum(sizes.values())
        self.verify_done = 0
        for digest, rel in entries:
            if self.cancel.is_set():
                raise Cancelled()
            p = os.path.join(self.backup_dir, rel)
            self.current = rel.replace("/", "\\")
            h = hashlib.md5()
            try:
                with open(p, "rb", buffering=0) as f:
                    while True:
                        if self.cancel.is_set():
                            raise Cancelled()
                        b = f.read(BUF)
                        if not b:
                            break
                        h.update(b)
                        self.verify_done += len(b)
                ok = h.hexdigest() == digest
            except OSError as e:
                ok = False
                self._dest_check(e)
            if ok:
                self.verified_files += 1
            else:
                self._note("verifica", rel.replace("/", "\\"), sizes.get(rel, 0))

    # ------------------------------------------------------------ rapporto
    def _write_report(self, preliminary=False):
        L = []
        m = self.meta
        L.append("RAPPORTO SALVADATI %s" % VERSION)
        L.append("=" * 72)
        if preliminary:
            esito = "IN CORSO (se leggi questa riga la copia non e' terminata)"
        else:
            esito = {"ok": "COMPLETATA", "warn": "COMPLETATA (alcuni file OneDrive non erano presenti sul PC: vedi sotto)",
                     "error": "COMPLETATA CON ERRORI (vedi elenco sotto)",
                     "cancelled": "INTERROTTA dall'utente",
                     "fatal": "INTERROTTA: %s" % self.fatal_msg}.get(self.result, "INTERROTTA")
        L.append("Esito: %s" % esito)
        end = self.finished_at or time.time()
        L.append("Inizio: %s   Fine: %s   Durata: %s" % (fmt_datetime(self.started_at),
                                                        "-" if preliminary else fmt_datetime(end),
                                                        "-" if preliminary else fmt_duration(end - self.started_at)))
        L.append("")
        L.append("PC di origine:  %s" % m.get("pc", ""))
        for s in m.get("windows", []):
            L.append("Sistema:        %s" % s)
        for s in m.get("source_disks", []):
            L.append("Disco origine:  %s" % s)
        L.append("Destinazione:   %s" % m.get("dest", ""))
        L.append("Cartella:       %s" % self.folder_name)
        if self.verify:
            L.append("Verifica:       attiva (ogni file copiato e' stato riletto e confrontato; "
                     "impronte MD5 in %s)" % MANIFEST)
        L.append("")
        L.append("CONTENUTO")
        L.append("-" * 72)
        for item, prefix in self.plan:
            owner = getattr(item, "owner_label", "") or ""
            title = ("%s - %s" % (owner, item.label)) if owner else item.label
            L.append("%s" % title)
            for p in item.parts[:6]:
                L.append("    da: %s" % p.win)
            if len(item.parts) > 6:
                L.append("    ... e altre %d posizioni" % (len(item.parts) - 6))
            st = self.item_stats.get(item.key)
            if st:
                cf, cb, ef, eb = st
                s = "    copiati: %s file (%s)" % (fmt_int(cf), fmt_size(cb))
                if ef:
                    s += "; gia' presenti da una copia precedente: %s file (%s)" % (fmt_int(ef), fmt_size(eb))
                L.append(s)
            else:
                L.append("    previsti: %s file (%s)" % (fmt_int(item.files), fmt_size(item.bytes)))
        L.append("")
        if not preliminary:
            L.append("TOTALE: copiati %s file (%s)" % (fmt_int(self.copied_files), fmt_size(self.copied_bytes)))
            if self.existing_files:
                L.append("        gia' presenti e non ricopiati: %s file (%s)" % (fmt_int(self.existing_files),
                                                                              fmt_size(self.existing_bytes)))
            if self.verify and self.result not in ("cancelled", "fatal"):
                L.append("        verificati identici all'originale: %s file" % fmt_int(self.verified_files))
            L.append("")
            any_note = False
            for cat, label in CATEGORIES:
                if self.note_count[cat]:
                    if not any_note:
                        L.append("FILE NON COPIATI O CON PROBLEMI")
                        L.append("-" * 72)
                        any_note = True
                    L.append("%s: %s file%s" % (label, fmt_int(self.note_count[cat]),
                                                (" (%s)" % fmt_size(self.note_bytes[cat])) if self.note_bytes[cat] else ""))
            if not any_note:
                L.append("Nessun file escluso o con errori.")
            for cat, label in CATEGORIES:
                if self.notes[cat]:
                    L.append("")
                    L.append("[%s]" % label)
                    for disp, size, msg in self.notes[cat]:
                        extra = []
                        if size:
                            extra.append(fmt_size(size))
                        if msg:
                            extra.append(msg)
                        L.append("  %s%s" % (disp, ("   (" + ", ".join(extra) + ")") if extra else ""))
                    if self.note_count[cat] > len(self.notes[cat]):
                        L.append("  ... e altri %s file" % fmt_int(self.note_count[cat] - len(self.notes[cat])))
            L.append("")
            L.append("Note:")
            L.append("- Le date di modifica dei file sono quelle originali.")
            L.append("- Il disco del PC e' stato letto in sola lettura: nulla e' stato modificato.")
            if self.note_count["online"]:
                L.append("- I file 'solo online' si recuperano accedendo a OneDrive/SharePoint con l'account dell'utente.")
        L.append("")
        L.append("Creato da SalvaDati %s il %s" % (VERSION, fmt_datetime()))
        text = "\r\n".join(L) + "\r\n"
        path = os.path.join(self.backup_dir, REPORT)
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8-sig", newline="") as f:
            f.write(text)
        os.replace(tmp, path)
        self.report_text = text
