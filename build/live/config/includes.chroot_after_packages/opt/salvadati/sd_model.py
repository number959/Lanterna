"""SalvaDati - modello: tiene insieme dischi, installazioni di Windows, voci da copiare e destinazioni."""
import os
import threading

import sd_disks as D
from sd_disks import WRITABLE_FS
from sd_util import LOG, fmt_size
from sd_windows import build_partition_item, build_profiles, build_root_item, build_user_items, detect_installs

GiB = 1024 ** 3
SYSTEM_RESERVED_LABELS = {"system reserved", "riservato per il sistema", "sistema riservato", "recovery",
                          "ripristino", "winre_drv", "windows re tools", "image", "diags", "dellsupport",
                          "hp_recovery", "lenovo_recovery", "recovery image"}


class Snapshot:
    def __init__(self):
        self.disks = []
        self.vols = []
        self.installs = []
        self.partition_items = []
        self.dests = []
        self.locked = []
        self.hints = []
        self.source_disks = set()
        self.boot_disks = set()
        self.boot_prepare = None   # chiavetta di avvio in modalita' immagine con spazio non ancora usato

    def all_items(self):
        out = []
        for inst in self.installs:
            for u in inst.users + ([inst.public] if inst.public else []):
                out.extend(u.items)
            if inst.root_item:
                out.append(inst.root_item)
        out.extend(self.partition_items)
        return out


class Model:
    def __init__(self):
        self.lock = threading.RLock()
        self.unlocked = D.find_existing_unlocked()   # kname BitLocker -> dispositivo sbloccato
        self.vols_state = {}      # chiave volume -> Volume (conserva lo stato di montaggio)
        self.items = {}           # chiave voce -> CopyItem (conserva le analisi)
        self.bl_info = {}
        self.auto_tried = set()
        self.health = {}
        self.dest_active = None   # volume montato in scrittura come destinazione
        self.snapshot = Snapshot()

    # ------------------------------------------------------------ rilevamento
    def _scan(self):
        disks, vols = D.scan_devices(self.unlocked)
        current = {}
        mounts = D.current_mounts()
        for v in vols:
            old = self.vols_state.get(v.key)
            if old is not None and old.mnt and D.is_mounted(old.mnt):
                v.mnt, v.mnt_mode, v.mnt_driver = old.mnt, old.mnt_mode, old.mnt_driver
                v.mount_dev, v.via = old.mount_dev, old.via
                v.letter = old.letter
            elif v.is_live_medium:
                v.mnt, v.mnt_mode, v.mnt_driver = D.LIVE_MEDIUM, "probe", v.fstype
            else:
                D.adopt_mount(v, mounts)
            current[v.key] = v
            if self.dest_active is not None and self.dest_active.key == v.key:
                self.dest_active = v
        # volumi scomparsi (disco scollegato): smonta
        for k, old in self.vols_state.items():
            if k not in current and old.mnt and old.mnt != D.LIVE_MEDIUM:
                LOG.info("volume scomparso %s: smonto %s", old.kname, old.mnt)
                D.run(["umount", "-l", old.mnt], timeout=20)
                if old.mount_dev:
                    D.unmap_partition(old)
        self.vols_state = current
        return disks, vols

    def refresh(self):
        with self.lock:
            return self._refresh()

    def _refresh(self):
        D.udev_settle()
        disks, vols = self._scan()
        # BitLocker: prova automatica della chiave in chiaro (protezione sospesa / crittografia
        # del dispositivo non ancora attivata)
        rescan = False
        for v in vols:
            if v.is_bitlocker and v.kname not in self.unlocked:
                info = self.bl_info.get(v.key)
                if info is None:
                    info = self.bl_info[v.key] = D.bitlocker_info(v)
                v.bitlocker_info = info
                if info.get("clear_key") and v.key not in self.auto_tried:
                    self.auto_tried.add(v.key)
                    dev, err = D.unlock_bitlocker(v, None)
                    if dev:
                        LOG.info("BitLocker %s sbloccato automaticamente (chiave in chiaro)", v.kname)
                        self.unlocked[v.kname] = dev
                        rescan = True
        if rescan:
            disks, vols = self._scan()
        snap = Snapshot()
        snap.disks, snap.vols = disks, vols
        snap.boot_disks = {d.kname for d in disks if d.is_boot}
        for v in vols:
            if v.is_bitlocker and v.kname not in self.unlocked and not v.disk.is_boot:
                v.bitlocker_info = self.bl_info.get(v.key)
                snap.locked.append(v)

        # --- origine: partizioni NTFS (anche sbloccate) fuori dalla chiavetta di avvio
        data_vols = []
        for v in vols:
            if v.fstype != "ntfs" or v.is_special or v.disk.is_boot:
                continue
            if self.dest_active is not None and v.key == self.dest_active.key:
                continue
            if v.disk.is_external and not v.bitlocker_parent:
                ok, err = D.mount_probe(v)
            else:
                ok, err = D.mount_source(v)
            if not ok:
                LOG.warning("partizione %s non leggibile: %s", v.kname, err)
                what = "La partizione BitLocker sbloccata" if v.bitlocker_parent is not None else "La partizione"
                snap.hints.append("%s %s (%s, disco %s) non e' leggibile: file system NTFS danneggiato o non "
                                  "supportato." % (what, (v.bitlocker_parent or v).kname, fmt_size(v.size), v.disk.name))
                continue
            found = detect_installs(v, v.mnt)
            if found:
                if v.mnt_mode != "src":
                    D.mount_source(v)
                snap.installs.extend(found)
            elif not v.disk.is_external:
                data_vols.append(v)
        snap.source_disks = {i.vol.disk.kname for i in snap.installs}

        # lettere di unita' (come le vedeva Windows) per le partizioni dei dischi interni
        for inst in snap.installs:
            inst.vol.letter = inst.letter
            for letter, sig in inst.drive_map.items():
                for v in vols:
                    if v.disk.is_external or v is inst.vol:
                        continue
                    if self._sig_match(v, sig) and not v.letter:
                        v.letter = letter

        def resolver(sig):
            if not sig:
                return None
            for v in vols:
                if self._sig_match(v, sig) and v.fstype == "ntfs":
                    if not v.mnt:
                        D.mount_source(v)
                    return v.mnt
            return None

        # --- utenti e voci
        new_items = {}
        for inst in snap.installs:
            try:
                build_profiles(inst, resolver)
            except Exception:
                LOG.exception("lettura profili")
            if inst.vol.mnt_driver == "ntfs-3g":
                inst.notes.append("Partizione letta con il driver di riserva: i file sincronizzati con OneDrive "
                                  "potrebbero risultare non leggibili.")
            for u in inst.users + ([inst.public] if inst.public else []):
                try:
                    u.items = build_user_items(inst, u, resolver)
                except Exception:
                    LOG.exception("voci dell'utente %s", u.name)
                    u.items = []
                for it in u.items:
                    it.install, it.user = inst, u
                    it.owner_label = u.display + (" (Windows.old)" if inst.is_old else "")
                    if inst.is_old:
                        it.default_checked = False  # di solito sono doppioni delle cartelle attuali
            try:
                inst.root_item = build_root_item(inst)
                if inst.root_item:
                    inst.root_item.install = inst
                    inst.root_item.owner_label = inst.computer_name or "PC"
            except Exception:
                LOG.exception("cartelle nella radice")
                inst.root_item = None
        for v in data_vols:
            if v.size < GiB or v.label.casefold() in SYSTEM_RESERVED_LABELS:
                continue
            it = build_partition_item(v)
            it.owner_label = "Altre partizioni"
            it.estimate = D.used_space(v.mnt)
            it.volume = v
            snap.partition_items.append(it)
        # riusa gli oggetti gia' esistenti (stessa voce, stesse cartelle): l'analisi in corso
        # o gia' fatta resta valida anche dopo un nuovo rilevamento dei dischi
        def keep(it):
            old = self.items.get(it.key)
            if old is not None and [p.src for p in it.parts] == [p.src for p in old.parts]:
                for a in ("label", "note", "available", "install", "user", "owner_label", "estimate", "volume"):
                    if hasattr(it, a):
                        setattr(old, a, getattr(it, a))
                it = old
            new_items[it.key] = it
            return it
        for inst in snap.installs:
            for u in inst.users + ([inst.public] if inst.public else []):
                u.items = [keep(it) for it in u.items]
            if inst.root_item:
                inst.root_item = keep(inst.root_item)
        snap.partition_items = [keep(it) for it in snap.partition_items]
        self.items = new_items

        # --- destinazioni
        for v in vols:
            if v.fstype not in WRITABLE_FS or v.is_special or v.bitlocker_parent is not None:
                continue
            if v.disk.kname in snap.source_disks or v.size < GiB:
                continue
            if v.label.casefold() in SYSTEM_RESERVED_LABELS:
                continue
            if not v.mnt:
                D.mount_probe(v)
            v.free, v.total = D.free_space(v.mnt) if v.mnt else (None, None)
            snap.dests.append(v)
        # prima la chiavetta da cui e' partito SalvaDati (Ventoy, Rufus, partizione dati), poi i dischi esterni
        snap.dests.sort(key=lambda v: (not v.disk.is_boot, not v.disk.is_external, -(v.free or 0)))
        for d in disks:
            if d.is_boot and d.boot_mode == "immagine" and d.free_tail >= GiB \
                    and not any(v.disk is d for v in snap.dests):
                snap.boot_prepare = d

        # --- suggerimenti
        if not snap.installs:
            if snap.locked:
                snap.hints.insert(0, "Il disco del PC e' cifrato con BitLocker: sbloccalo con la chiave di ripristino.")
            else:
                snap.hints.insert(0, "Nessuna installazione di Windows trovata sui dischi del PC.")
                if D.intel_raid_mode():
                    snap.hints.append("Il controller dei dischi e' in modalita' RAID/Intel RST e Linux potrebbe non "
                                      "vedere il disco: nel BIOS imposta temporaneamente SATA = AHCI (poi rimettilo "
                                      "come prima, altrimenti Windows non si avvia).")
                internal = [d for d in disks if not d.is_boot]
                if not internal:
                    snap.hints.append("Non e' stato rilevato nessun disco interno.")
        self.snapshot = snap
        return snap

    @staticmethod
    def _sig_match(v, sig):
        if not sig:
            return False
        if sig[0] == "gpt":
            return v.partuuid == sig[1]
        return v.disk.ptuuid == sig[1] and v.start == sig[2]

    # ------------------------------------------------------------ azioni
    def unlock(self, vol, secret):
        with self.lock:
            dev, err = D.unlock_bitlocker(vol, secret)
            if dev:
                self.unlocked[vol.kname] = dev
            return dev, err

    def disk_health(self, disk):
        key = (disk.kname, disk.serial)
        if key not in self.health:
            self.health[key] = D.smart_health(disk)
        return self.health[key]

    def prepare_destination(self, vol):
        with self.lock:
            ok, msg, code = D.mount_dest(vol)
            if ok:
                self.dest_active = vol
                vol.free, vol.total = D.free_space(vol.mnt)
            return ok, msg, code

    def create_boot_space(self, disk):
        """Crea la partizione dati nello spazio libero della chiavetta di avvio (modalita' immagine)."""
        with self.lock:
            return D.create_data_partition(disk)

    def fix_destination(self, vol):
        with self.lock:
            return D.fix_ntfs(vol)

    def release_destination(self, vol):
        with self.lock:
            try:
                os.sync()
            except OSError:
                pass
            # niente umount -l: con il disco ancora in uso la GUI deve dirlo, non "puoi scollegare"
            ok = D.umount(vol, lazy_ok=False)
            if ok and self.dest_active is not None and self.dest_active.key == vol.key:
                self.dest_active = None
            return ok

    def release_all(self):
        with self.lock:
            try:
                os.sync()
            except OSError:
                pass
            for v in self.vols_state.values():
                if v.mnt and v.mnt_mode == "rw":
                    D.umount(v)


def build_plan(items):
    """Ordina le voci e decide i prefissi di destinazione (una sottocartella per installazione
    solo se si copia da piu' installazioni di Windows)."""
    installs = []
    for it in items:
        inst = getattr(it, "install", None)
        if inst is not None and inst not in installs:
            installs.append(inst)
    multi = len(installs) > 1
    plan = []
    for it in items:
        inst = getattr(it, "install", None)
        prefix = (inst.short + "/") if (multi and inst is not None) else ""
        plan.append((it, prefix))
    return plan


def plan_meta(items, dest_vol, snap):
    installs, disks = [], []
    for it in items:
        inst = getattr(it, "install", None)
        if inst is not None and inst not in installs:
            installs.append(inst)
        v = getattr(it, "volume", None) or (inst.vol if inst is not None else None)
        if v is not None and v.disk not in disks:
            disks.append(v.disk)
    pc = next((i.computer_name for i in installs if i.computer_name), "")
    if not pc and snap is not None:   # solo partizioni: il nome del Windows che sta sullo stesso disco
        pc = next((i.computer_name for i in snap.installs if i.computer_name and i.vol.disk in disks), "")
    pc = pc or "PC"
    win = ["%s (partizione %s, %s)" % (i.label, i.vol.describe(), i.vol.disk.name) for i in installs]
    src = []
    for d in disks:
        s = d.describe()
        if d.serial:
            s += " - S/N " + d.serial
        src.append(s)
    dest = "%s - %s" % (dest_vol.disk.describe(), dest_vol.describe())
    return {"pc": pc, "windows": win, "source_disks": src, "dest": dest}


def needed_bytes(items):
    return sum(i.bytes for i in items)


def describe_free(vol):
    if getattr(vol, "free", None) is None:
        return "spazio libero sconosciuto"
    return "%s liberi su %s" % (fmt_size(vol.free), fmt_size(vol.total))
