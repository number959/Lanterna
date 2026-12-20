"""SalvaDati - riconoscimento di Windows, degli utenti e delle loro cartelle (anche reindirizzate/OneDrive)."""
import os
import re
import uuid

from sd_tree import CopyItem, Part
from sd_util import LOG, ci_join, ci_listdir, dir_has_content, path_is_within, safe_name

try:
    import hivex
except ImportError:  # pragma: no cover
    hivex = None

# Cartelle utente: chiave, etichetta italiana, nome fisico predefinito, valori nel registro
KNOWN_FOLDERS = [
    ("desktop", "Desktop", "Desktop", ["Desktop", "{754AC886-DF64-4CBA-86B5-F7FBF4FBCEF5}"]),
    ("documents", "Documenti", "Documents", ["Personal", "{F42EE2D3-909F-4907-8871-4C22FC0BF756}"]),
    ("downloads", "Download", "Downloads", ["{374DE290-123F-4565-9164-39C4925E467B}",
                                            "{7D83EE9B-2244-4E70-B1F5-5393042AF1E4}"]),
    ("pictures", "Immagini", "Pictures", ["My Pictures", "{0DDD015D-B06C-45D5-8C4C-F59713854639}"]),
    ("videos", "Video", "Videos", ["My Video", "{35286A68-3C57-41A1-BBB1-0EAE73D76C95}"]),
    ("music", "Musica", "Music", ["My Music", "{A0C69A99-21C8-4671-8703-7934162FCF1D}"]),
]

SKIP_PROFILES = {"default", "default user", "all users", "public", "defaultapppool", "wdagutilityaccount",
                 "desktop.ini"}

# nomi nella radice del profilo da non includere in "Altre cartelle del profilo"
PROFILE_TOP_SKIP = {"appdata", "application data", "cookies", "local settings", "my documents", "nethood",
                    "printhood", "recent", "sendto", "start menu", "templates", "documenti", "dati applicazioni",
                    "impostazioni locali", "menu avvio", "modelli", "recenti", "risorse di rete",
                    "risorse di stampa", "invia a", "microsoftedgebackups", "intelgraphicsprofiles",
                    "desktop", "documents", "downloads", "pictures", "videos", "music"}

# nomi nella radice di C:\ che NON sono dati utente
ROOT_SYSTEM_NAMES = {
    "windows", "program files", "program files (x86)", "programdata", "users", "documents and settings",
    "$recycle.bin", "system volume information", "recovery", "perflogs", "windows.old", "$windows.~bt",
    "$windows.~ws", "$winreagent", "$sysreset", "$getcurrent", "config.msi", "msocache", "onedrivetemp",
    "intel", "amd", "nvidia", "drivers", "dell", "hp", "swsetup", "esd", "boot", "efi", "$av_asw",
    "pagefile.sys", "hiberfil.sys", "swapfile.sys", "dumpstack.log", "dumpstack.log.tmp", "bootmgr",
    "bootnxt", "bootsect.bak", "$windows.~ls", "$windows.~q", "$inplace.~tr", "$wingetinst", "inetpub",
    "xboxgames", "apps", "temp", "tmp", "msdownld.tmp", "$sysreset", "dell.sdr", "autoexec.bat",
    "config.sys", "io.sys", "msdos.sys", "ntldr", "ntdetect.com", "boot.ini", "found.000", "found.001",
}

PARTITION_TOP_SKIP = {"$recycle.bin", "system volume information", "recovery", "$winreagent", "pagefile.sys",
                      "hiberfil.sys", "swapfile.sys", "dumpstack.log.tmp", "dumpstack.log", "config.msi",
                      "msocache", "$sysreset", "found.000", "found.001", "$getcurrent"}


# ------------------------------------------------------------------ registro di Windows

class Hive:
    """Lettura (sola lettura) di un file di registro con hivex."""

    def __init__(self, path):
        if hivex is None:
            raise RuntimeError("hivex non disponibile")
        self.path = path
        self.h = hivex.Hivex(path)

    def node(self, *names):
        n = self.h.root()
        for name in names:
            n = self.h.node_get_child(n, name)
            if n is None:
                return None
        return n

    def subkeys(self, node):
        if node is None:
            return []
        return [(self.h.node_name(c), c) for c in self.h.node_children(node)]

    def values(self, node):
        out = {}
        if node is None:
            return out
        for v in self.h.node_values(node):
            try:
                name = self.h.value_key(v)
                out[name.casefold()] = (name, self._decode(v))
            except Exception:
                continue
        return out

    def get(self, node, name, default=None):
        if node is None:
            return default
        try:
            v = self.h.node_get_value(node, name)
        except Exception:
            return default
        if not v:
            return default
        try:
            return self._decode(v)
        except Exception:
            return default

    def _decode(self, v):
        t, data = self.h.value_value(v)
        if t in (1, 2):  # REG_SZ, REG_EXPAND_SZ
            return data.decode("utf-16-le", "replace").split("\x00", 1)[0]
        if t == 4 and len(data) >= 4:
            return int.from_bytes(data[:4], "little")
        if t == 11 and len(data) >= 8:
            return int.from_bytes(data[:8], "little")
        if t == 7:
            return [s for s in data.decode("utf-16-le", "replace").split("\x00") if s]
        return data


def _open_hive(path):
    if not path or not os.path.isfile(path):
        return None
    try:
        return Hive(path)
    except Exception as e:
        LOG.warning("registro non leggibile %s: %s", path, e)
        return None


def parse_mounted_devices(system_hive):
    """{lettera: ("gpt", partuuid) | ("mbr", firma_disco_hex, offset_byte)}"""
    out = {}
    n = system_hive.node("MountedDevices")
    for name, (orig, data) in system_hive.values(n).items():
        m = re.match(r"\\dosdevices\\([a-z]):$", name)
        if not m or not isinstance(data, (bytes, bytearray)):
            continue
        letter = m.group(1).upper()
        if data[:8] == b"DMIO:ID:" and len(data) >= 24:
            out[letter] = ("gpt", str(uuid.UUID(bytes_le=bytes(data[8:24]))))
        elif len(data) == 12:
            sig = "%08x" % int.from_bytes(data[0:4], "little")
            off = int.from_bytes(data[4:12], "little")
            out[letter] = ("mbr", sig, off)
    return out


# ------------------------------------------------------------------ installazione e utenti

class UserProfile:
    def __init__(self, name, path, win_path, sid=""):
        self.name = name
        self.path = path
        self.win_path = win_path
        self.sid = sid
        self.account = ""
        self.last_use = None
        self.items = []
        self.is_public = False
        try:
            nt = ci_join(path, "NTUSER.DAT")
            if nt:
                self.last_use = os.stat(nt).st_mtime
        except OSError:
            pass

    @property
    def display(self):
        if self.is_public:
            return "Cartelle condivise (utente Pubblica)"
        s = self.name
        if self.account and self.account.casefold() != self.name.casefold():
            s += " (%s)" % self.account
        return s


class WinInstall:
    def __init__(self, vol, mount, base, is_old=False):
        self.vol = vol
        self.mount = mount          # radice della partizione montata
        self.base = base            # radice dell'installazione (mount oppure mount/Windows.old)
        self.is_old = is_old
        self.letter = "C"
        self.computer_name = ""
        self.product = "Windows"
        self.display_version = ""
        self.build = 0
        self.drive_map = {}
        self.hibernated = False
        self.users = []
        self.public = None
        self.root_item = None
        self.notes = []

    @property
    def key(self):
        return "%s|%s" % (self.vol.uuid or self.vol.kname, "old" if self.is_old else "main")

    @property
    def label(self):
        s = self.product
        if self.display_version:
            s += " " + self.display_version
        if self.is_old:
            s += " - installazione precedente (Windows.old)"
        return s

    @property
    def short(self):
        return safe_name("%s%s" % (self.computer_name or "Windows", " (Windows.old)" if self.is_old else ""))

    def win_to_linux(self, winpath, resolver=None):
        """Percorso Windows -> percorso montato. Ritorna (percorso|None, motivo)."""
        p = (winpath or "").strip().strip('"')
        if p.startswith("\\\\"):
            return None, "cartella di rete"
        m = re.match(r"^([A-Za-z]):\\?(.*)$", p)
        if not m:
            return None, "percorso non valido"
        letter, rest = m.group(1).upper(), m.group(2)
        parts = [x for x in rest.split("\\") if x]
        if letter == self.letter:
            root = self.base
        else:
            root = resolver(self.drive_map.get(letter)) if resolver else None
            if not root:
                return None, "unita' %s: non presente" % letter
        res = ci_join(root, *parts)
        if res is None:
            return None, "non trovata"
        return res, ""

    def linux_to_win(self, path):
        rel = os.path.relpath(path, self.base)
        if rel == ".":
            rel = ""
        return "%s:\\%s" % (self.letter, rel.replace("/", "\\"))


def detect_installs(vol, mount):
    """Installazioni di Windows presenti nella partizione montata in 'mount'."""
    out = []
    if ci_join(mount, "Windows", "System32", "config", "SYSTEM"):
        out.append(WinInstall(vol, mount, mount))
    old = ci_join(mount, "Windows.old")
    if old and ci_join(old, "Users"):
        out.append(WinInstall(vol, mount, old, is_old=True))
    for inst in out:
        try:
            _load_install(inst)
        except Exception:
            LOG.exception("errore leggendo l'installazione su %s", mount)
    return out


def _load_install(inst):
    cfg = ci_join(inst.base, "Windows", "System32", "config")
    system = _open_hive(ci_join(cfg, "SYSTEM") if cfg else None)
    software = _open_hive(ci_join(cfg, "SOFTWARE") if cfg else None)
    if system:
        cur = system.get(system.node("Select"), "Current", 1) or 1
        cs = "ControlSet%03d" % cur
        inst.computer_name = system.get(system.node(cs, "Control", "ComputerName", "ComputerName"),
                                        "ComputerName", "") or ""
        inst.drive_map = parse_mounted_devices(system)
        for letter, sig in sorted(inst.drive_map.items()):
            if (sig[0] == "gpt" and sig[1] == inst.vol.partuuid) or \
               (sig[0] == "mbr" and sig[1] == inst.vol.disk.ptuuid and sig[2] == inst.vol.start):
                inst.letter = letter
                break
    profiles = {}
    if software:
        cv = software.node("Microsoft", "Windows NT", "CurrentVersion")
        prod = software.get(cv, "ProductName", "") or "Windows"
        try:
            inst.build = int(software.get(cv, "CurrentBuild", "0") or 0)
        except ValueError:
            inst.build = 0
        if inst.build >= 22000:
            prod = prod.replace("Windows 10", "Windows 11")
        inst.product = prod
        inst.display_version = software.get(cv, "DisplayVersion", "") or software.get(cv, "ReleaseId", "") or ""
        pl = software.node("Microsoft", "Windows NT", "CurrentVersion", "ProfileList")
        for sid, node in software.subkeys(pl):
            if not (sid.startswith("S-1-5-21-") or sid.startswith("S-1-12-1-")) or sid.endswith(".bak"):
                continue
            img = software.get(node, "ProfileImagePath", "")
            if img:
                profiles[sid] = img
    hib = ci_join(inst.mount, "hiberfil.sys") if not inst.is_old else None
    if hib:
        try:
            with open(hib, "rb") as f:
                inst.hibernated = f.read(4).lower() == b"hibr"
        except OSError:
            pass
    if inst.hibernated:
        inst.notes.append("Windows era in ibernazione/avvio rapido: i file sono leggibili, ma le modifiche "
                          "fatte poco prima dello spegnimento potrebbero mancare.")


def build_profiles(inst, resolver=None):
    """Elenco dei profili utente (da ProfileList e dalla cartella Users)."""
    found = {}
    users_dir = ci_join(inst.base, "Users")
    cfg = ci_join(inst.base, "Windows", "System32", "config")
    software = _open_hive(ci_join(cfg, "SOFTWARE") if cfg else None)
    if software:
        pl = software.node("Microsoft", "Windows NT", "CurrentVersion", "ProfileList")
        for sid, node in software.subkeys(pl):
            if not (sid.startswith("S-1-5-21-") or sid.startswith("S-1-12-1-")) or sid.endswith(".bak"):
                continue
            img = software.get(node, "ProfileImagePath", "") or ""
            img = re.sub(r"%systemdrive%", inst.letter + ":", img, flags=re.I)
            path, _ = inst.win_to_linux(img, resolver)
            if path and os.path.isdir(path):
                name = os.path.basename(path.rstrip("/"))
                if name.casefold() in SKIP_PROFILES or name.casefold().startswith("defaultuser"):
                    continue
                found[os.path.realpath(path)] = UserProfile(name, path, img, sid)
    for name in ci_listdir(users_dir) if users_dir else []:
        path = os.path.join(users_dir, name)
        if not os.path.isdir(path) or os.path.islink(path):
            continue
        low = name.casefold()
        if low in SKIP_PROFILES or low.startswith("defaultuser"):
            continue
        if not ci_join(path, "NTUSER.DAT"):
            continue
        rp = os.path.realpath(path)
        if rp not in found:
            found[rp] = UserProfile(name, path, "%s:\\Users\\%s" % (inst.letter, name))
    users = sorted(found.values(), key=lambda u: -(u.last_use or 0))
    for u in users:
        _read_user_account(u)
    inst.users = users
    pub = ci_join(users_dir, "Public") if users_dir else None
    if pub and os.path.isdir(pub):
        p = UserProfile("Pubblica", pub, "%s:\\Users\\Public" % inst.letter)
        p.is_public = True
        inst.public = p
    else:
        inst.public = None


def _read_user_account(user):
    h = _open_hive(ci_join(user.path, "NTUSER.DAT"))
    if not h:
        return
    try:
        n = h.node("Software", "Microsoft", "IdentityCRL", "UserExtendedProperties")
        for name, _ in h.subkeys(n):
            if "@" in name:
                user.account = name
                return
        n = h.node("Software", "Microsoft", "Office", "16.0", "Common", "Identity", "Identities")
        for _, node in h.subkeys(n):
            em = h.get(node, "EmailAddress", "")
            if em and "@" in em:
                user.account = em
                return
    except Exception:
        pass


def _has_real_content(path):
    """Come dir_has_content, ma ignora anche i collegamenti .lnk (OneDrive lascia
    'Dove sono i miei file.lnk' nelle cartelle spostate)."""
    try:
        with os.scandir(path) as it:
            for e in it:
                low = e.name.casefold()
                if low in ("desktop.ini", "thumbs.db") or low.endswith(".lnk"):
                    continue
                return True
    except OSError:
        pass
    return False


def _expand(s, env):
    for _ in range(3):
        new = re.sub(r"%([^%\\]+)%", lambda m: env.get(m.group(1).upper(), m.group(0)), s)
        if new == s:
            break
        s = new
    return s


def build_user_items(inst, user, resolver=None):
    """Crea le voci copiabili di un utente."""
    items = []
    uname = safe_name(user.name if not user.is_public else "Pubblica")
    keyp = "%s|%s" % (inst.key, user.path)
    letter = inst.letter
    env = {"USERPROFILE": user.win_path, "SYSTEMDRIVE": letter + ":", "HOMEDRIVE": letter + ":",
           "HOMEPATH": user.win_path[2:], "SYSTEMROOT": letter + ":\\Windows", "WINDIR": letter + ":\\Windows",
           "PUBLIC": "%s:\\Users\\Public" % letter, "USERNAME": user.name}
    usf, sf = {}, {}
    hive = None if user.is_public else _open_hive(ci_join(user.path, "NTUSER.DAT"))
    if hive:
        try:
            for k, (orig, val) in hive.values(hive.node("Environment")).items():
                if isinstance(val, str):
                    env[orig.upper()] = val
            for k in ("ONEDRIVE", "ONEDRIVECOMMERCIAL", "ONEDRIVECONSUMER"):
                if k in env:
                    env[k] = _expand(env[k], env)
            base = ("Software", "Microsoft", "Windows", "CurrentVersion", "Explorer")
            usf = hive.values(hive.node(*(base + ("User Shell Folders",))))
            sf = hive.values(hive.node(*(base + ("Shell Folders",))))
        except Exception:
            LOG.exception("lettura NTUSER.DAT di %s", user.name)

    # cartelle OneDrive presenti nel profilo (personale e/o aziendale)
    onedrives = []
    for name in ci_listdir(user.path):
        p = os.path.join(user.path, name)
        if (name.casefold() == "onedrive" or name.casefold().startswith("onedrive - ")) and \
                os.path.isdir(p) and not os.path.islink(p):
            onedrives.append(p)
    for k in ("ONEDRIVE", "ONEDRIVECOMMERCIAL", "ONEDRIVECONSUMER"):
        if k in env:
            p, _ = inst.win_to_linux(env[k], resolver)
            if p and os.path.isdir(p) and os.path.realpath(p) not in {os.path.realpath(x) for x in onedrives}:
                onedrives.append(p)

    folder_paths = []
    for key, label, default, regnames in KNOWN_FOLDERS:
        default_path = ci_join(user.path, default)
        raw = None
        if not user.is_public:
            for rn in regnames:
                if rn.casefold() in usf and isinstance(usf[rn.casefold()][1], str):
                    raw = usf[rn.casefold()][1]
                    break
            if raw is None:
                for rn in regnames:
                    if rn.casefold() in sf and isinstance(sf[rn.casefold()][1], str):
                        raw = sf[rn.casefold()][1]
                        break
        path, why, note, winp, short = None, "", "", "", ""
        if raw:
            winp = _expand(raw, env)
            path, why = inst.win_to_linux(winp, resolver)
            if path and not os.path.isdir(path):
                path, why = None, "non trovata"
            if path and default_path and os.path.realpath(path) != os.path.realpath(default_path):
                if any(path_is_within(path, od) for od in onedrives):
                    note = "su OneDrive: " + os.path.relpath(path, user.path).replace("/", "\\")
                    short = "su OneDrive"
                else:
                    note = "reindirizzata in " + winp
                    short = "reindirizzata"
        if not path and default_path and os.path.isdir(default_path):
            if why:
                note = "Windows la indica in %s (%s): copio la cartella locale" % (winp, why)
                short = "in rete o assente: copio la locale" if "rete" in why else "copio la cartella locale"
            path, why = default_path, ""
        k = "%s|%s" % (keyp, key)
        if path:
            folder_paths.append(path)
            items.append(CopyItem(k, label, [Part(path, "%s/%s" % (uname, label), win=inst.linux_to_win(path))],
                                  checked=True, note=note, kind="folder", short=short, icon=key))
            # la vecchia cartella locale, se ha ancora dei file, va salvata a parte
            if default_path and os.path.realpath(default_path) != os.path.realpath(path) \
                    and _has_real_content(default_path):
                folder_paths.append(default_path)
                items.append(CopyItem(k + "|locale", label + " (vecchia cartella locale)",
                                      [Part(default_path, "%s/%s (cartella locale)" % (uname, label),
                                            win=inst.linux_to_win(default_path))],
                                      checked=True, kind="folder", icon=key,
                                      short="file rimasti nella cartella locale",
                                      note="contenuto rimasto in %s" % inst.linux_to_win(default_path)))
        elif why:
            items.append(CopyItem(k, label, [], checked=False, kind="folder", available=False, icon=key,
                                  note="non copiabile: %s" % why, short="non disponibile (%s)" % why))

    if user.is_public:
        return items

    for od in onedrives:
        odname = os.path.basename(od.rstrip("/"))
        ex = [p for p in folder_paths if path_is_within(p, od)]
        items.append(CopyItem("%s|od|%s" % (keyp, odname.casefold()), "%s (altri file)" % odname,
                              [Part(od, "%s/%s" % (uname, safe_name(odname)), win=inst.linux_to_win(od),
                                    excludes=ex)],
                              checked=True, kind="onedrive", short="solo i file presenti sul PC",
                              note="Copia i file di OneDrive presenti su questo PC; quelli 'solo online' restano nel "
                                   "cloud e vengono elencati nel rapporto."))

    # altre cartelle e file nella radice del profilo
    od_names = {os.path.basename(x.rstrip("/")).casefold() for x in onedrives}
    top_ex = PROFILE_TOP_SKIP | od_names
    ex = [p for p in folder_paths if os.path.dirname(os.path.normpath(p)) == os.path.normpath(user.path)]
    others = []
    for name in ci_listdir(user.path):
        low = name.casefold()
        p = os.path.join(user.path, name)
        if low in top_ex or low.startswith("ntuser") or os.path.islink(p) or os.path.normpath(p) in \
                {os.path.normpath(x) for x in ex} or low in ("desktop.ini",):
            continue
        if low.startswith(".") and os.path.isdir(p):
            continue  # configurazioni di programmi (.vscode, .android...)
        others.append(name)
    if others:
        shown = ", ".join(others[:6]) + (", ..." if len(others) > 6 else "")
        items.append(CopyItem("%s|profilo" % keyp, "Altre cartelle del profilo",
                              [Part(user.path, "%s/Altre cartelle del profilo" % uname,
                                    win=user.win_path, excludes=ex, top_excludes=top_ex,
                                    top_exclude_prefixes=("ntuser", "."))],
                              checked=True, kind="profile", note="Cartelle e file nella radice del profilo: " + shown,
                              short=shown))

    items.extend(_extra_items(inst, user, keyp, uname))
    return items


def _extra_items(inst, user, keyp, uname):
    out = []
    local = ci_join(user.path, "AppData", "Local")
    roaming = ci_join(user.path, "AppData", "Roaming")
    w = inst.linux_to_win

    # --- preferiti dei browser
    parts = []
    chromium = [("Chrome", ("Google", "Chrome", "User Data")),
                ("Edge", ("Microsoft", "Edge", "User Data")),
                ("Brave", ("BraveSoftware", "Brave-Browser", "User Data"))]
    for bname, rel in chromium:
        ud = ci_join(local, *rel) if local else None
        if not ud:
            continue
        for prof in ci_listdir(ud):
            if prof.casefold() == "default" or prof.casefold().startswith("profile "):
                for fname in ("Bookmarks", "Bookmarks.bak"):
                    f = ci_join(ud, prof, fname)
                    if f and os.path.isfile(f):
                        parts.append(Part(f, "%s/Preferiti browser/%s - %s/%s" % (uname, bname, safe_name(prof), fname),
                                          win=w(f), is_file=True))
    opera = ci_join(roaming, "Opera Software", "Opera Stable", "Bookmarks") if roaming else None
    if opera and os.path.isfile(opera):
        parts.append(Part(opera, "%s/Preferiti browser/Opera/Bookmarks" % uname, win=w(opera), is_file=True))
    ff = ci_join(roaming, "Mozilla", "Firefox", "Profiles") if roaming else None
    for prof in ci_listdir(ff) if ff else []:
        pdir = os.path.join(ff, prof)
        if os.path.isdir(pdir) and not os.path.islink(pdir):
            parts.append(Part(pdir, "%s/Preferiti browser/Firefox - %s" % (uname, safe_name(prof)), win=w(pdir),
                              top_excludes=("cache2", "startupcache", "crashes", "minidumps", "datareporting",
                                            "saved-telemetry-pings", "shader-cache", "thumbnails",
                                            "safebrowsing", "storage", "jumplistcache")))
    if parts:
        found = []
        for p in parts:
            b = p.dst.split("/Preferiti browser/", 1)[-1].split(" - ")[0].split("/")[0]
            if b not in found:
                found.append(b)
        out.append(CopyItem("%s|browser" % keyp, "Preferiti dei browser", parts, checked=True, kind="extra",
                            icon="browser", short=", ".join(found),
                            note="Preferiti di %s; per Firefox l'intero profilo (comprese le password salvate, se "
                                 "non protette da password principale)." % ", ".join(found)))

    # --- posta
    parts = []
    ol = ci_join(local, "Microsoft", "Outlook") if local else None
    if ol:
        psts = [n for n in ci_listdir(ol) if n.casefold().endswith(".pst")]
        if psts:
            parts.append(Part(ol, "%s/Posta/Outlook - file PST" % uname, win=w(ol), only_ext=(".pst",)))
    sig = ci_join(roaming, "Microsoft", "Signatures") if roaming else None
    if sig and dir_has_content(sig):
        parts.append(Part(sig, "%s/Posta/Outlook - firme" % uname, win=w(sig)))
    tb = ci_join(roaming, "Thunderbird") if roaming else None
    if tb and os.path.isdir(tb):
        parts.append(Part(tb, "%s/Posta/Thunderbird" % uname, win=w(tb), top_excludes=("crash reports",)))
    if parts:
        found = []
        for p in parts:
            tag = {"Outlook - file PST": "file PST", "Outlook - firme": "firme Outlook",
                   "Thunderbird": "Thunderbird"}.get(p.dst.rsplit("/", 1)[-1], p.dst.rsplit("/", 1)[-1])
            found.append(tag)
        out.append(CopyItem("%s|posta" % keyp, "Posta", parts, checked=True, kind="extra", icon="mail",
                            short=", ".join(found),
                            note="Archivi di posta locali: %s. Le caselle IMAP/Exchange/Microsoft 365 restano "
                                 "comunque sul server." % ", ".join(found)))

    # --- note adesive
    parts = []
    sn = ci_join(local, "Packages", "Microsoft.MicrosoftStickyNotes_8wekyb3d8bbwe", "LocalState") if local else None
    for n in ci_listdir(sn) if sn else []:
        if n.casefold().startswith("plum.sqlite"):
            f = os.path.join(sn, n)
            parts.append(Part(f, "%s/Note adesive/%s" % (uname, n), win=w(f), is_file=True))
    old = ci_join(roaming, "Microsoft", "Sticky Notes", "StickyNotes.snt") if roaming else None
    if old:
        parts.append(Part(old, "%s/Note adesive/StickyNotes.snt" % uname, win=w(old), is_file=True))
    if parts:
        out.append(CopyItem("%s|note" % keyp, "Note adesive", parts, checked=True, kind="extra", icon="notes",
                            short="Sticky Notes", note="Archivio delle Note adesive di Windows (plum.sqlite)."))
    return out


def build_root_item(inst):
    """Cartelle create dall'utente nella radice di C:\\ (es. C:\\Scansioni)."""
    if inst.is_old:
        return None
    names = []
    for name in ci_listdir(inst.base):
        low = name.casefold()
        p = os.path.join(inst.base, name)
        if low in ROOT_SYSTEM_NAMES or low.startswith("$") or os.path.islink(p):
            continue
        if os.path.isfile(p) and low.endswith((".sys", ".log", ".tmp", ".bin", ".dat")):
            continue
        names.append(name)
    if not names:
        return None
    shown = ", ".join(names[:6]) + (", ..." if len(names) > 6 else "")
    return CopyItem("%s|radice" % inst.key, "Altre cartelle in %s:\\" % inst.letter,
                    [Part(inst.base, "Altre cartelle in %s" % inst.letter, win="%s:\\" % inst.letter,
                          top_excludes=ROOT_SYSTEM_NAMES, top_exclude_prefixes=("$",))],
                    checked=False, kind="root", short=shown,
                    note="Cartelle create a mano nella radice dell'unita' (non di sistema): " + shown)


def build_partition_item(vol):
    name = ("%s: " % vol.letter if vol.letter else "") + ('"%s"' % vol.label if vol.label else vol.kname)
    return CopyItem("part|%s" % (vol.uuid or vol.kname), "Intera partizione %s" % name.strip(),
                    [Part(vol.mnt, "Partizione %s" % safe_name(name.replace(":", "").replace('"', "")),
                          win=("%s:\\" % vol.letter) if vol.letter else vol.path,
                          top_excludes=PARTITION_TOP_SKIP)],
                    checked=False, kind="partition", short="tutto il contenuto",
                    note="Tutto il contenuto della partizione (esclusi cestino e file di sistema).")
