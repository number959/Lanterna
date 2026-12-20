"""SalvaDati - dischi, partizioni, montaggio (sola lettura garantita per l'origine), BitLocker, SMART."""
import json
import os
import re
import shlex

from sd_util import LOG, read_sysfs, run

BASE = "/run/salvadati"
VOL_DIR = BASE + "/vol"
BITLK_DIR = BASE + "/bitlocker"
LIVE_MEDIUM = "/run/live/medium"
ISO_LABEL = "SALVADATI"
MAP_PREFIX = "salvadati-"          # mappature device-mapper create da SalvaDati
DATA_PARTNAME = "SalvaDati dati"   # nome della partizione dati creata sulla chiavetta in modalita' immagine
DATA_LABEL = "Copie PC"            # etichetta del suo filesystem exFAT (al massimo 11 caratteri)
GiB = 1024 ** 3

# tipi di partizione GPT / MBR da ignorare
PT_ESP = {"c12a7328-f81f-11d2-ba4b-00a0c93ec93b", "0xef"}
PT_MSR = {"e3c9e316-0b5c-4db8-817d-f92df00215ae"}
PT_RECOVERY = {"de94bba4-06d1-4d40-a16a-bfd50179d6ac", "0x27"}
PT_BIOSBOOT = {"21686148-6449-6e6f-744e-656564454649"}
PT_LDM = {"5808c8aa-7e8f-42e0-85d2-e1e90434cfb3", "af9b60a0-1431-4f62-bc68-3311714a69ad", "0x42"}
PT_EXTENDED = {"0x5", "0xf", "0x85"}

WRITABLE_FS = {"ntfs", "exfat", "vfat", "ext2", "ext3", "ext4", "xfs", "btrfs"}
FS_NAMES = {"ntfs": "NTFS", "exfat": "exFAT", "vfat": "FAT32", "ext2": "ext2", "ext3": "ext3",
            "ext4": "ext4", "xfs": "XFS", "btrfs": "Btrfs", "BitLocker": "BitLocker"}

LSBLK_COLS = ("NAME,KNAME,PATH,PKNAME,TYPE,SIZE,FSTYPE,LABEL,UUID,PARTUUID,PTUUID,PTTYPE,PARTTYPE,"
              "PARTLABEL,MODEL,VENDOR,SERIAL,TRAN,RM,HOTPLUG,RO,ROTA,MOUNTPOINTS")


def _b(v):
    if isinstance(v, bool):
        return v
    return str(v).strip() in ("1", "true", "True")


def _s(v):
    return "" if v is None else str(v).strip()


class Disk:
    def __init__(self, d):
        self.kname = _s(d.get("kname") or d.get("name"))
        self.path = _s(d.get("path")) or "/dev/" + self.kname
        self.model = _s(d.get("model"))
        self.vendor = _s(d.get("vendor"))
        self.serial = _s(d.get("serial"))
        self.tran = _s(d.get("tran")).lower()
        self.rm = _b(d.get("rm"))
        self.hotplug = _b(d.get("hotplug"))
        self.rota = _b(d.get("rota"))
        self.size = int(d.get("size") or 0)
        self.ptuuid = _s(d.get("ptuuid")).lower()
        self.pttype = _s(d.get("pttype")).lower()
        self.is_boot = False
        self.boot_mode = ""      # chiavetta di avvio: "ventoy", "file" (Rufus in modalita' ISO), "immagine" (DD)
        self.free_tail = 0       # byte non partizionati in fondo alla chiavetta di avvio
        self.pending_data = ""   # partizione dati gia' creata ma non ancora formattata (tentativo interrotto)
        self.health = None  # (livello, testo)

    @property
    def is_external(self):
        return self.tran in ("usb", "ieee1394") or self.hotplug or self.rm

    @property
    def name(self):
        n = self.model or self.vendor or self.kname
        return re.sub(r"\s+", " ", n.replace("_", " ")).strip()

    @property
    def bus(self):
        if self.tran == "usb":
            return "USB"
        if self.tran == "nvme" or self.kname.startswith("nvme"):
            return "NVMe"
        if self.tran in ("sata", "ata"):
            return "SATA"
        if self.kname.startswith("mmcblk"):
            return "scheda SD/eMMC"
        if self.tran:
            return self.tran.upper()
        return ""

    def describe(self):
        from sd_util import fmt_size
        where = "esterno" if self.is_external else "interno"
        bus = self.bus
        return "%s (%s, %s%s)" % (self.name, fmt_size(self.size), where, (" " + bus) if bus else "")


class Volume:
    def __init__(self, d, disk, vtype=None, parent=None):
        self.kname = _s(d.get("kname") or d.get("name"))
        self.path = _s(d.get("path")) or "/dev/" + self.kname
        self.disk = disk
        self.type = vtype or _s(d.get("type"))
        self.parent = parent
        self.size = int(d.get("size") or 0)
        self.fstype = _s(d.get("fstype"))
        self.label = _s(d.get("label"))
        self.uuid = _s(d.get("uuid"))
        self.partuuid = _s(d.get("partuuid")).lower()
        self.parttype = _s(d.get("parttype")).lower()
        self.partlabel = _s(d.get("partlabel"))
        self.ro = _b(d.get("ro"))
        self.mountpoints = [m for m in (d.get("mountpoints") or []) if m]
        self.start = 0
        st = read_sysfs("/sys/class/block/%s/start" % self.kname)
        if st.isdigit():
            self.start = int(st) * 512
        # stato di montaggio gestito da SalvaDati
        self.mnt = None
        self.mnt_mode = None      # "src" | "probe" | "rw"
        self.mnt_driver = None
        self.mnt_error = ""
        self.letter = ""          # lettera di unita' Windows, se nota
        self.bitlocker_parent = None  # per i volumi sbloccati: il volume BitLocker d'origine
        self.bitlocker_info = None
        self.mount_dev = None     # dispositivo da montare al posto della partizione, se questa e' "occupata"
        self.via = ""             # "dm" | "loop"

    @property
    def key(self):
        return (self.kname, self.uuid, self.size)

    @property
    def fsname(self):
        return FS_NAMES.get(self.fstype, self.fstype or "sconosciuto")

    @property
    def is_special(self):
        return (self.parttype in PT_ESP | PT_MSR | PT_RECOVERY | PT_BIOSBOOT | PT_LDM | PT_EXTENDED
                or self.fstype in ("swap", "iso9660", "udf", "squashfs", "crypto_LUKS", "LVM2_member",
                                   "linux_raid_member", "isw_raid_member", "ddf_raid_member")
                or self.label in ("VTOYEFI",))

    @property
    def is_bitlocker(self):
        return self.fstype == "BitLocker"

    @property
    def is_live_medium(self):
        return LIVE_MEDIUM in self.mountpoints

    def describe(self):
        from sd_util import fmt_size
        bits = []
        if self.letter:
            bits.append(self.letter + ":")
        if self.label:
            bits.append('"%s"' % self.label)
        bits.append(self.fsname)
        bits.append(fmt_size(self.size))
        return " ".join(bits)


# ------------------------------------------------------------------ elenco dispositivi

def device_signature():
    """Impronta veloce dei dispositivi a blocchi (per accorgersi di dischi collegati/scollegati)."""
    sig = []
    try:
        for n in sorted(os.listdir("/sys/class/block")):
            if n.startswith(("loop", "ram", "zram", "sr", "dm-")):
                continue
            sig.append((n, read_sysfs("/sys/class/block/%s/size" % n)))
    except OSError:
        pass
    return tuple(sig)


def _lsblk():
    r = run(["lsblk", "-J", "-b", "-o", LSBLK_COLS], timeout=30)
    if not r.ok:
        LOG.error("lsblk fallito: %s", r.stderr)
        return []
    try:
        return json.loads(r.stdout).get("blockdevices", [])
    except ValueError:
        return []


def _slaves_to_disks(kname, seen=None):
    """Risale da un dispositivo (partizione, device-mapper, loop) ai dischi fisici sottostanti."""
    seen = seen if seen is not None else set()
    if kname in seen:
        return set()
    seen.add(kname)
    sys_dir = os.path.realpath("/sys/class/block/" + kname)
    if not os.path.exists(sys_dir):
        return set()
    if os.path.exists(os.path.join(sys_dir, "partition")):
        return {os.path.basename(os.path.dirname(sys_dir))}
    out = set()
    slaves_dir = os.path.join(sys_dir, "slaves")
    slaves = os.listdir(slaves_dir) if os.path.isdir(slaves_dir) else []
    for s in slaves:
        out |= _slaves_to_disks(s, seen)
    backing = read_sysfs(os.path.join(sys_dir, "loop", "backing_file"))
    if backing:
        r = run(["findmnt", "-n", "-o", "SOURCE", "-T", backing], timeout=10)
        src = r.stdout.strip()
        if src.startswith("/dev/"):
            out |= _slaves_to_disks(os.path.basename(os.path.realpath(src)), seen)
    if not out and not slaves and not backing:
        out.add(kname)  # e' gia' un disco intero
    return out


def live_medium_kname():
    """Dispositivo da cui e' montato il sistema avviato (es. 'sdb', 'sdb1', 'dm-0'). Si usa il numero del
    dispositivo: con Ventoy la sorgente risulta /dev/mapper/ventoy, che nel sistema avviato non esiste come file."""
    r = run(["findmnt", "-n", "-o", "MAJ:MIN", LIVE_MEDIUM], timeout=10)
    mm = r.stdout.strip()
    if re.match(r"^\d+:\d+$", mm):
        p = os.path.realpath("/sys/dev/block/" + mm)
        if os.path.exists(p):
            return os.path.basename(p)
    r = run(["findmnt", "-n", "-o", "SOURCE", LIVE_MEDIUM], timeout=10)
    src = r.stdout.strip()
    if src.startswith("/dev/") and os.path.exists(src):
        return os.path.basename(os.path.realpath(src))
    return ""


def boot_disk_knames():
    """Dischi che contengono la chiavetta di avvio di SalvaDati."""
    k = live_medium_kname()
    return _slaves_to_disks(k) if k else set()


def _dm_name(kname):
    return read_sysfs("/sys/class/block/%s/dm/name" % kname)


def disk_holders(kname):
    """Chi tiene occupato il disco intero (device-mapper, RAID software)."""
    try:
        return sorted(os.listdir("/sys/class/block/%s/holders" % kname))
    except OSError:
        return []


def ventoy_disk_knames():
    """Dischi su cui Ventoy ha mappato l'ISO avviata (/dev/mapper/ventoy)."""
    out = set()
    try:
        names = os.listdir("/sys/class/block")
    except OSError:
        return out
    for n in names:
        if n.startswith("dm-") and _dm_name(n) == "ventoy":
            out |= _slaves_to_disks(n)
    return out


def whole_disk_mounted(disk):
    """Il disco intero e' montato: succede con l'ISO scritta in modalita' immagine (DD), dove il filesystem
    ISO 9660 parte dal primo settore della chiavetta."""
    return os.path.realpath(disk.path) in current_mounts()


def partition_table_tail(disk):
    """(primo settore libero allineato a 1 MiB, settori liberi) in fondo al disco, dopo l'ultima partizione."""
    base = "/sys/class/block/%s" % disk.kname
    total = read_sysfs(base + "/size")
    if not total.isdigit():
        return 0, 0
    total = int(total)
    last = 0
    try:
        names = os.listdir(base)
    except OSError:
        names = []
    for n in names:
        st, sz = read_sysfs("%s/%s/start" % (base, n)), read_sysfs("%s/%s/size" % (base, n))
        if st.isdigit() and sz.isdigit():
            last = max(last, int(st) + int(sz))
    # resta lontano dalla copia di riserva della tabella GPT dell'ISO, che sta subito dopo l'ultima partizione
    start = ((last + 64 + 2047) // 2048) * 2048
    # in fondo serve spazio per la copia di riserva della tabella GPT: l'ISO usa 248 voci (62 settori + intestazione)
    end = total - 64 if disk.pttype == "gpt" else total
    return start, max(0, end - start)


def _boot_mode(disk, live_k):
    if disk.kname in ventoy_disk_knames():
        return "ventoy"
    if not live_k:
        return ""
    if live_k == disk.kname:
        return "immagine"          # ISO scritta sul disco intero (modalita' immagine / DD)
    if os.path.basename(os.path.dirname(os.path.realpath("/sys/class/block/" + live_k))) == disk.kname:
        return "file"              # file dell'ISO copiati su una partizione (Rufus in modalita' ISO)
    return ""


def scan_devices(unlocked=None):
    """Ritorna (dischi, volumi). 'unlocked' = {kname BitLocker: percorso del dispositivo sbloccato}."""
    unlocked = unlocked or {}
    disks, vols = [], []
    boot = boot_disk_knames()
    for top in _lsblk():
        if _s(top.get("type")) != "disk":
            continue
        disk = Disk(top)
        if disk.size == 0:
            continue  # lettore di schede vuoto
        disks.append(disk)
        children = top.get("children") or []
        if not children and top.get("fstype"):
            vols.append(Volume(top, disk, vtype="disk"))
        for ch in children:
            if _s(ch.get("type")) != "part":
                continue
            v = Volume(ch, disk, vtype="part")
            vols.append(v)
        if disk.kname in boot:
            disk.is_boot = True
    # la chiavetta di avvio si riconosce anche dall'etichetta (avvio con toram o da copia Rufus)
    for v in vols:
        if v.label.upper() == ISO_LABEL or v.is_live_medium:
            v.disk.is_boot = True
    live_k = live_medium_kname()
    for disk in disks:
        if disk.is_boot:
            disk.boot_mode = _boot_mode(disk, live_k)
            if disk.boot_mode == "immagine":
                start, n = partition_table_tail(disk)
                disk.free_tail = n * 512 if n * 512 >= GiB else 0
                for v in vols:
                    if v.disk is disk and v.type == "part" and not v.fstype \
                            and (v.partlabel or _partname(v.kname)) == DATA_PARTNAME:
                        disk.pending_data, disk.free_tail = v.kname, v.size
    # volumi BitLocker sbloccati (cryptsetup -> /dev/mapper/..., dislocker -> /dev/loopN)
    by_k = {v.kname: v for v in vols}
    for bk, dev in unlocked.items():
        parent = by_k.get(bk)
        if not parent or not os.path.exists(dev):
            continue
        info = blkid(dev)
        d = {"kname": os.path.basename(os.path.realpath(dev)), "path": dev, "size": parent.size,
             "fstype": info.get("TYPE", ""), "label": info.get("LABEL", ""), "uuid": info.get("UUID", ""),
             "ro": True}
        uv = Volume(d, parent.disk, vtype="unlocked")
        uv.bitlocker_parent = parent
        uv.partuuid = parent.partuuid
        uv.start = parent.start
        vols.append(uv)
    return disks, vols


def blkid(dev):
    r = run(["blkid", "-o", "export", dev], timeout=20)
    out = {}
    for line in r.stdout.splitlines():
        if "=" in line:
            k, v = line.split("=", 1)
            try:
                parts = shlex.split(v)          # blkid protegge spazi e simboli con "\"
                v = parts[0] if parts else ""
            except ValueError:
                pass
            out[k] = v
    return out


def udev_settle():
    run(["udevadm", "settle", "--timeout=10"], timeout=15)


# ------------------------------------------------------------------ montaggio

def _mp(vol):
    return os.path.join(VOL_DIR, vol.kname)


def is_mounted(path):
    try:
        with open("/proc/self/mounts") as f:
            for line in f:
                parts = line.split()
                if len(parts) > 1 and parts[1].replace("\\040", " ") == path:
                    return True
    except OSError:
        pass
    return False


def current_mounts():
    """{dispositivo reale: [(punto di montaggio, opzioni)]} da /proc/self/mounts."""
    out = {}
    try:
        with open("/proc/self/mounts") as f:
            for line in f:
                p = line.split()
                if len(p) < 4 or not p[0].startswith("/dev/"):
                    continue
                dev = os.path.realpath(p[0])
                out.setdefault(dev, []).append((p[1].replace("\\040", " "), p[3].split(",")))
    except OSError:
        pass
    return out


def adopt_mount(vol, mounts=None):
    """Se il volume e' gia' montato da SalvaDati (es. dopo un riavvio dell'app), riprende quel montaggio."""
    mounts = current_mounts() if mounts is None else mounts
    devs = [(vol.path, None, "")]
    if vol.type == "part":
        dm = "/dev/mapper/" + MAP_PREFIX + vol.kname
        if os.path.exists(dm):
            devs.append((dm, dm, "dm"))
        full = _full_mapping_of(vol) if disk_holders(vol.kname) else None
        if full:
            devs.append((full, full, "dm-esistente"))
        lo = _loop_for(vol.path)
        if lo:
            devs.append((lo, lo, "loop"))
    for dev, mdev, via in devs:
        for mp, opts in mounts.get(os.path.realpath(dev), []):
            if mp.startswith(VOL_DIR + "/") or (mp == LIVE_MEDIUM and mdev is None):
                ro_dev = read_sysfs("/sys/class/block/%s/ro" % os.path.basename(os.path.realpath(vol.path))) == "1"
                vol.mnt = mp
                vol.mnt_mode = "rw" if "rw" in opts else ("src" if ro_dev else "probe")
                vol.mnt_driver = vol.mnt_driver or vol.fstype
                if mdev:
                    vol.mount_dev, vol.via = mdev, via
                return True
    return False


# ------------------------------------------------------------------ partizioni "occupate" della chiavetta di avvio

def needs_mapping(vol):
    """Le partizioni della chiavetta di avvio non si possono montare direttamente quando il disco intero e' gia'
    in uso: con Ventoy lo tiene la mappatura dell'ISO (/dev/mapper/ventoy), con l'ISO scritta in modalita'
    immagine e' montato il disco intero. Il kernel risponderebbe "occupato"."""
    if vol.type != "part" or not vol.disk.is_boot:
        return False
    holders = disk_holders(vol.disk.kname) + disk_holders(vol.kname)
    if any(h.startswith("md") for h in holders):
        return False     # membro di un RAID: mai scriverci attraverso una mappatura
    return bool(holders) or whole_disk_mounted(vol.disk)


def _full_mapping_of(vol):
    """Mappatura device-mapper gia' esistente, scrivibile, che copre esattamente tutta la partizione
    (Ventoy crea /dev/mapper/VentoyPart). Ritorna il percorso /dev/dm-N o None."""
    size = read_sysfs("/sys/class/block/%s/size" % vol.kname)
    mm = read_sysfs("/sys/class/block/%s/dev" % vol.kname)
    for h in disk_holders(vol.kname):
        if not h.startswith("dm-") or _dm_name(h).startswith(MAP_PREFIX):
            continue
        name = _dm_name(h)
        if read_sysfs("/sys/class/block/%s/size" % h) != size or read_sysfs("/sys/class/block/%s/ro" % h) == "1":
            continue
        t = run(["dmsetup", "table", name], timeout=10).stdout.strip().split()
        if len(t) == 5 and t[0] == "0" and t[1] == size and t[2] == "linear" and t[4] == "0" \
                and (t[3] == mm or os.path.realpath(t[3]) == os.path.realpath(vol.path)):
            return "/dev/" + h
    return None


def map_partition(vol):
    """Dispositivo da montare al posto della partizione occupata. Se il disco e' tenuto da device-mapper (Ventoy)
    si crea una mappatura lineare della sola partizione, che condivide il disco con quella di Ventoy; altrimenti
    un dispositivo loop sulla partizione (si apre senza esclusiva). L'ISO in uso non viene toccata: si scrive solo
    nello spazio libero del filesystem della partizione."""
    if vol.mount_dev and os.path.exists(vol.mount_dev):
        return vol.mount_dev, ""
    name = MAP_PREFIX + vol.kname
    dm = "/dev/mapper/" + name
    if os.path.exists(dm):
        vol.mount_dev, vol.via = dm, "dm"
        return dm, ""
    lo = _loop_for(vol.path)
    if lo:
        vol.mount_dev, vol.via = lo, "loop"
        return lo, ""
    full = _full_mapping_of(vol)
    if full:
        LOG.info("partizione %s aperta attraverso la mappatura esistente %s (%s)", vol.path, full,
                 _dm_name(os.path.basename(full)))
        vol.mount_dev, vol.via = full, "dm-esistente"
        return full, ""
    start = read_sysfs("/sys/class/block/%s/start" % vol.kname)
    size = read_sysfs("/sys/class/block/%s/size" % vol.kname)
    if not (start.isdigit() and size.isdigit()):
        return None, "posizione della partizione sconosciuta"
    err = ""
    table = None
    if any(h.startswith("dm-") for h in disk_holders(vol.kname)):
        table = "0 %s linear %s 0" % (size, vol.path)                    # Ventoy: la partizione e' mappata
    elif any(h.startswith("dm-") for h in disk_holders(vol.disk.kname)):
        table = "0 %s linear %s %s" % (size, vol.disk.path, start)       # il disco intero e' mappato
    if table:
        r = run(["dmsetup", "create", name, "--table", table], timeout=30)
        udev_settle()
        if r.ok and os.path.exists(dm):
            LOG.info("partizione %s aperta attraverso la mappatura %s", vol.path, dm)
            vol.mount_dev, vol.via = dm, "dm"
            return dm, ""
        err = (r.stderr or r.stdout).strip()
        LOG.warning("mappatura device-mapper di %s non riuscita: %s", vol.path, err)
    r = run(["losetup", "--find", "--show", "--direct-io=on", vol.path], timeout=30)
    dev = r.stdout.strip()
    if not (r.ok and dev.startswith("/dev/loop")):
        r = run(["losetup", "--find", "--show", vol.path], timeout=30)
        dev = r.stdout.strip()
    if r.ok and dev.startswith("/dev/loop"):
        LOG.info("partizione %s aperta attraverso %s", vol.path, dev)
        vol.mount_dev, vol.via = dev, "loop"
        return dev, ""
    return None, err or (r.stderr or "").strip() or "impossibile aprire la partizione"


def unmap_partition(vol):
    """Toglie la mappatura creata da SalvaDati (quelle di Ventoy restano)."""
    if vol.via == "dm" or os.path.exists("/dev/mapper/" + MAP_PREFIX + vol.kname):
        run(["dmsetup", "remove", MAP_PREFIX + vol.kname], timeout=30)
    elif vol.via == "loop" and vol.mount_dev:
        run(["losetup", "-d", vol.mount_dev], timeout=30)
    vol.mount_dev, vol.via = None, ""


def _mount_device(vol):
    """(dispositivo da montare, errore)."""
    if needs_mapping(vol):
        return map_partition(vol)
    return vol.path, ""


def _try_mounts(vol, attempts, mode):
    mp = _mp(vol)
    os.makedirs(mp, exist_ok=True)
    if is_mounted(mp):
        run(["umount", mp], timeout=60)   # montaggio rimasto da una sessione precedente
    last = ""
    dev, err = _mount_device(vol) if mode != "src" else (vol.path, "")
    if not dev:
        vol.mnt_error = err
        return False, err
    for driver, cmd in attempts:
        r = run(cmd + [dev, mp], timeout=120)
        if r.ok and is_mounted(mp):
            vol.mnt, vol.mnt_mode, vol.mnt_driver, vol.mnt_error = mp, mode, driver, ""
            return True, ""
        last = (r.stderr or r.stdout).strip()
    vol.mnt_error = last
    return False, last


def mount_source(vol):
    """Origine: sola lettura GARANTITA. Il dispositivo viene messo in read-only a livello di
    kernel prima del montaggio, quindi nessun driver puo' scrivere sul disco del PC."""
    if vol.mnt and vol.mnt_mode == "src":
        return True, ""
    if vol.mnt:
        umount(vol)
    if vol.type in ("part", "disk"):
        run(["blockdev", "--setro", vol.path], timeout=20)
    ro = "ro,nodev,nosuid,noexec"
    fs = vol.fstype
    if fs == "ntfs":
        attempts = [("ntfs3", ["mount", "-t", "ntfs3", "-o", ro]),
                    ("ntfs-3g", ["mount", "-t", "ntfs-3g", "-o", ro])]
    elif fs == "vfat":
        attempts = [("vfat", ["mount", "-t", "vfat", "-o", ro + ",utf8=1,shortname=mixed"])]
    elif fs in ("ext3", "ext4"):
        attempts = [(fs, ["mount", "-t", fs, "-o", ro + ",noload"])]
    elif fs:
        attempts = [(fs, ["mount", "-t", fs, "-o", ro])]
    else:
        return False, "filesystem non riconosciuto"
    return _try_mounts(vol, attempts, "src")


def mount_probe(vol):
    """Montaggio di prova in sola lettura (per leggere spazio libero e contenuto)."""
    if vol.mnt:
        return True, ""
    if vol.is_live_medium:
        vol.mnt, vol.mnt_mode, vol.mnt_driver = LIVE_MEDIUM, "probe", vol.fstype
        return True, ""
    ro = "ro,nodev,nosuid,noexec"
    fs = vol.fstype
    if fs == "ntfs":
        attempts = [("ntfs3", ["mount", "-t", "ntfs3", "-o", ro]),
                    ("ntfs-3g", ["mount", "-t", "ntfs-3g", "-o", ro])]
    elif fs == "vfat":
        attempts = [("vfat", ["mount", "-t", "vfat", "-o", ro + ",utf8=1,shortname=mixed"])]
    elif fs in ("ext3", "ext4"):
        attempts = [(fs, ["mount", "-t", fs, "-o", ro + ",noload"])]
    elif fs in WRITABLE_FS:
        attempts = [(fs, ["mount", "-t", fs, "-o", ro])]
    else:
        return False, "filesystem non supportato"
    return _try_mounts(vol, attempts, "probe")


def mount_dest(vol):
    """Destinazione in lettura/scrittura. Ritorna (ok, messaggio, codice) con codice
    'dirty' se un disco NTFS e' stato scollegato senza 'rimozione sicura' da Windows."""
    if vol.mnt and vol.mnt_mode == "rw":
        return True, "", ""
    if vol.is_live_medium:
        r = run(["mount", "-o", "remount,rw", LIVE_MEDIUM], timeout=30)
        if r.ok:
            vol.mnt, vol.mnt_mode, vol.mnt_driver = LIVE_MEDIUM, "rw", vol.fstype
            return True, "", ""
        return False, r.stderr.strip(), ""
    if vol.mnt:
        umount(vol, keep_map=True)
    if vol.type in ("part", "disk") and not needs_mapping(vol):
        run(["blockdev", "--setrw", vol.path], timeout=20)
    rw = "rw,nodev,nosuid,noexec"
    fs = vol.fstype
    if fs == "ntfs":
        attempts = [("ntfs-3g", ["mount", "-t", "ntfs-3g", "-o", rw + ",windows_names,big_writes"])]
    elif fs == "exfat":
        attempts = [("exfat", ["mount", "-t", "exfat", "-o", rw + ",errors=remount-ro"])]
    elif fs == "vfat":
        attempts = [("vfat", ["mount", "-t", "vfat", "-o", rw + ",utf8=1,shortname=mixed,errors=remount-ro"])]
    elif fs in WRITABLE_FS:
        attempts = [(fs, ["mount", "-t", fs, "-o", rw])]
    else:
        return False, "filesystem non supportato", ""
    ok, err = _try_mounts(vol, attempts, "rw")
    if ok:
        return True, "", ""
    low = err.lower()
    if fs == "ntfs" and ("unclean" in low or "hibernat" in low or "windows cache" in low or "dirty" in low):
        return False, err, "dirty"
    if "busy" in low:
        return False, "il disco e' in uso (chiavetta Ventoy?)", "busy"
    return False, err, ""


def fix_ntfs(vol):
    """Azzera il journal NTFS e il flag 'sporco' (ntfsfix -d). Windows eseguira' chkdsk."""
    if vol.mnt:
        umount(vol, keep_map=True)
    dev, err = _mount_device(vol)
    if not dev:
        return False, err
    r = run(["ntfsfix", "-d", dev], timeout=300)
    return r.ok, (r.stdout + r.stderr).strip()


def _partname(kname):
    for line in read_sysfs("/sys/class/block/%s/uevent" % kname).splitlines():
        if line.startswith("PARTNAME="):
            return line[9:]
    return ""


def _partitions_of(disk):
    base = "/sys/class/block/%s" % disk.kname
    try:
        return {n for n in os.listdir(base) if os.path.exists(os.path.join(base, n, "partition"))}
    except OSError:
        return set()


def create_data_partition(disk):
    """Chiavetta di avvio scritta in modalita' immagine (DD): crea una partizione exFAT nello spazio non usato
    dopo l'ISO, per salvarci la copia. La parte con SalvaDati non viene toccata: si sposta in fondo al disco la
    copia di riserva della tabella delle partizioni e si aggiunge una voce. Ritorna (percorso, errore)."""
    if not disk.is_boot or disk.boot_mode != "immagine":
        return None, "la chiavetta non e' scritta in modalita' immagine"
    if disk.pending_data:
        # la partizione c'e' gia' (tentativo precedente interrotto prima della formattazione)
        return _format_data_partition("/dev/" + disk.pending_data)
    start, n = partition_table_tail(disk)
    if n * 512 < GiB:
        return None, "sulla chiavetta non c'e' spazio libero a sufficienza"
    before = _partitions_of(disk)
    if disk.pttype == "gpt":
        r = run(["sgdisk", "-e", disk.path], timeout=60)
        if r.ok:
            # fine 0 = fino all'ultimo settore utilizzabile, calcolato da sgdisk in base alla tabella
            r = run(["sgdisk", "-n", "0:%d:0" % start, "-t", "0:0700", "-c", "0:" + DATA_PARTNAME, disk.path],
                    timeout=60)
    else:
        r = run(["sfdisk", "--append", "--no-reread", "--no-tell-kernel", disk.path], timeout=60,
                input="start=%d, size=%d, type=7\n" % (start, n))
    LOG.info("nuova partizione dati sulla chiavetta: %s %s", (r.stdout or "").strip(), (r.stderr or "").strip())
    if not r.ok:
        return None, "tabella delle partizioni non modificata: %s" % ((r.stderr or r.stdout).strip() or "errore")
    run(["partx", "-a", disk.path], timeout=60)      # aggiunge solo la nuova: le altre sono in uso
    udev_settle()
    new = sorted(_partitions_of(disk) - before)
    if not new:
        return None, "il sistema non vede ancora la nuova partizione: riavvia e riprova"
    return _format_data_partition("/dev/" + new[-1])


def _format_data_partition(part):
    # il disco intero e' montato (ISO): la partizione si formatta attraverso un dispositivo loop
    r = run(["losetup", "--find", "--show", part], timeout=30)
    lo = r.stdout.strip()
    if not (r.ok and lo.startswith("/dev/loop")):
        return None, "impossibile aprire la nuova partizione: %s" % (r.stderr or "").strip()
    try:
        r = run(["mkfs.exfat", "-L", DATA_LABEL, lo], timeout=600)
    finally:
        run(["losetup", "-d", lo], timeout=30)
    if not r.ok:
        return None, "formattazione non riuscita: %s" % ((r.stderr or r.stdout).strip())
    run(["udevadm", "trigger", "--action=change", part], timeout=30)
    udev_settle()
    return part, ""


def umount(vol, lazy_ok=True, keep_map=False):
    if not vol.mnt:
        if vol.mount_dev and not keep_map:
            unmap_partition(vol)
        return True
    if vol.mnt == LIVE_MEDIUM:
        r = run(["mount", "-o", "remount,ro", LIVE_MEDIUM], timeout=30)
        if not r.ok and not lazy_ok:
            return False   # resta scrivibile: chi chiama deve dire di non scollegarla
        vol.mnt = vol.mnt_mode = None
        return True
    r = run(["umount", vol.mnt], timeout=120)
    if not r.ok and lazy_ok:
        r = run(["umount", "-l", vol.mnt], timeout=30)
    if r.ok or not is_mounted(vol.mnt):
        vol.mnt = vol.mnt_mode = vol.mnt_driver = None
        if vol.mount_dev and not keep_map:
            unmap_partition(vol)
        return True
    return False


def free_space(path):
    try:
        st = os.statvfs(path)
        return st.f_bavail * st.f_frsize, st.f_blocks * st.f_frsize
    except OSError:
        return None, None


def used_space(path):
    try:
        st = os.statvfs(path)
        return (st.f_blocks - st.f_bfree) * st.f_frsize
    except OSError:
        return None


# ------------------------------------------------------------------ BitLocker

def bitlocker_info(vol):
    r = run(["cryptsetup", "bitlkDump", vol.path], timeout=30)
    info = {"ok": r.ok, "clear_key": False, "protections": [], "description": ""}
    for line in r.stdout.splitlines():
        line = line.strip()
        if line.startswith("Description:"):
            info["description"] = line.split(":", 1)[1].strip()
        elif line.startswith("Protection:"):
            p = line.split(":", 1)[1].strip()
            info["protections"].append(p)
            if "clear key" in p.lower():
                info["clear_key"] = True
    return info


def normalize_recovery_key(text):
    """(chiave formattata, None) | (None, messaggio d'errore) | (None, None) se non e' una chiave."""
    digits = re.sub(r"\D", "", text or "")
    if len(digits) != 48 or re.search(r"[A-Za-z]", text or ""):
        if len(digits) > 40 and not re.search(r"[A-Za-z]", text or ""):
            return None, "La chiave di ripristino ha 48 cifre: ne sono state inserite %d." % len(digits)
        return None, None
    blocks = [digits[i:i + 6] for i in range(0, 48, 6)]
    for i, b in enumerate(blocks):
        v = int(b)
        if v % 11 or v >= 720896:
            return None, "Il gruppo %d (%s) non e' valido: ricontrolla quelle 6 cifre." % (i + 1, b)
    return "-".join(blocks), None


def unlock_bitlocker(vol, secret=None):
    """Sblocca in sola lettura. secret=None prova la chiave in chiaro (protezione sospesa).
    Ritorna (percorso_dispositivo, None) oppure (None, messaggio)."""
    name = "salvadati_" + vol.kname
    run(["blockdev", "--setro", vol.path], timeout=20)
    kind = None
    if secret is not None:
        rk, err = normalize_recovery_key(secret)
        if err:
            return None, err
        if rk:
            kind, secret = "recovery", rk
        else:
            kind = "password"
        mapper = "/dev/mapper/" + name
        if os.path.exists(mapper):
            return mapper, None
        r = run(["cryptsetup", "open", "--type", "bitlk", "--readonly", "--key-file=-", vol.path, name],
                input=secret, secret=secret, timeout=120, env=dict(os.environ, LC_ALL="C"))
        if r.ok and os.path.exists(mapper):
            return mapper, None
        # cryptsetup 2.7: password sbagliata -> codice 2 "No key available...";
        # chiave di ripristino sbagliata -> codice 1 senza alcun messaggio
        wrong = "No key available" in r.stderr or (r.returncode == 1 and not r.stderr.strip())
        if wrong and kind == "recovery":
            return None, "Chiave di ripristino non corretta."
        if wrong and secret.isascii():
            return None, "Password non corretta."
        if not secret.isascii():
            # cryptsetup 2.7.5 sbaglia l'impronta delle password non ASCII (bitlk.c: hash su passwordLen*2,
            # con passwordLen in byte UTF-8). dislocker 0.7.3+git20240607 fa di ogni byte un carattere UTF-16
            # (asciitoutf16): con i byte Latin-1 l'impronta e' giusta fino a U+00FF (lettere accentate,
            # sterlina), oltre no (euro)
            if max(map(ord, secret)) > 0xFF:
                return None, ("Questa password contiene caratteri che qui non si possono usare (per esempio "
                              "\u20ac), anche se e' giusta: usa la chiave di ripristino (48 cifre).")
            secret = secret.encode("latin-1").decode("utf-8", "surrogateescape")   # argv in byte Latin-1
        LOG.info("cryptsetup non apre il volume, provo dislocker")
    d = os.path.join(BITLK_DIR, vol.kname)
    os.makedirs(d, exist_ok=True)
    f = os.path.join(d, "dislocker-file")
    if not os.path.exists(f):
        args = ["dislocker", "-r", "-V", vol.path]
        if secret is None:
            args.append("-c")
        elif kind == "recovery":
            args.append("-p" + secret)
        else:
            args.append("-u" + secret)
        args += ["--", d]
        r = run(args, secret=secret, timeout=180)
        if not (r.ok and os.path.exists(f)):
            if secret is None:
                return None, "La partizione e' protetta: serve la chiave di ripristino o la password."
            if not secret.isascii():
                return None, ("Sblocco non riuscito con questa password. Se e' giusta, usa la chiave di "
                              "ripristino (48 cifre): con lettere accentate o simboli qui puo' non funzionare.")
            return None, "Sblocco non riuscito: chiave errata o tipo di cifratura non supportato."
    loop = _loop_for(f)
    if loop:
        return loop, None
    r2 = run(["losetup", "--find", "--show", "--read-only", f], timeout=30)
    if r2.ok and r2.stdout.strip():
        return r2.stdout.strip(), None
    return None, "Volume sbloccato ma non collegabile: " + r2.stderr.strip()


def _loop_for(backing):
    r = run(["losetup", "-n", "-O", "NAME", "-j", backing], timeout=20)
    lines = [x.strip() for x in r.stdout.splitlines() if x.strip()]
    return lines[0] if lines else None


def find_existing_unlocked():
    """Volumi BitLocker gia' sbloccati in questa sessione (es. dopo un riavvio dell'app)."""
    out = {}
    try:
        for n in os.listdir("/dev/mapper"):
            if n.startswith("salvadati_"):
                out[n[len("salvadati_"):]] = "/dev/mapper/" + n
    except OSError:
        pass
    try:
        for k in os.listdir(BITLK_DIR):
            f = os.path.join(BITLK_DIR, k, "dislocker-file")
            if os.path.exists(f):
                loop = _loop_for(f)
                if loop:
                    out.setdefault(k, loop)
    except OSError:
        pass
    return out


# ------------------------------------------------------------------ salute del disco

def smart_health(disk):
    """(livello, testo) con livello in ok | warn | bad | unknown."""
    j = None
    for extra in ([], ["-d", "sat"]):
        r = run(["smartctl", "-j", "-H", "-A"] + extra + [disk.path], timeout=40)
        try:
            j = json.loads(r.stdout)
        except ValueError:
            j = None
        if j and ("smart_status" in j or "ata_smart_attributes" in j or
                  "nvme_smart_health_information_log" in j):
            break
        j = None
    if not j:
        return "unknown", "stato SMART non disponibile"
    passed = (j.get("smart_status") or {}).get("passed")
    attrs = {a.get("id"): a for a in (j.get("ata_smart_attributes") or {}).get("table", [])}

    def raw(i):
        try:
            return int(((attrs.get(i) or {}).get("raw") or {}).get("value") or 0)
        except (TypeError, ValueError):
            return 0
    realloc, pending, uncorr = raw(5), raw(197), raw(198)
    nv = j.get("nvme_smart_health_information_log") or {}
    if passed is False:
        return "bad", "il disco segnala un GUASTO (SMART): copia subito i dati piu' importanti"
    if pending or uncorr:
        return "bad", "il disco ha settori illeggibili (%d): copia prima le cartelle piu' importanti" % (pending + uncorr)
    if nv.get("critical_warning"):
        return "bad", "il disco NVMe segnala un problema critico"
    if realloc:
        return "warn", "il disco ha %d settori riallocati: segni di usura" % realloc
    if nv.get("media_errors"):
        return "warn", "il disco NVMe ha registrato %s errori di lettura" % nv.get("media_errors")
    if passed is True:
        return "ok", "stato del disco: buono"
    return "unknown", "stato SMART non determinato"


def intel_raid_mode():
    """True se c'e' un controller Intel in modalita' RAID (Intel RST): Linux potrebbe non vedere il disco."""
    base = "/sys/bus/pci/devices"
    try:
        for d in os.listdir(base):
            cls = read_sysfs(os.path.join(base, d, "class"))
            ven = read_sysfs(os.path.join(base, d, "vendor"))
            if cls.startswith("0x0104") and ven == "0x8086":
                return True
    except OSError:
        pass
    return False
