"""Oggetti finti per i test di SalvaDati (dischi, volumi, modello) senza hardware vero."""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.environ.get("SD_APP", os.path.join(ROOT, "app", "salvadati"))
if APP not in sys.path:
    sys.path.insert(0, APP)

import sd_model  # noqa: E402
from sd_disks import free_space, used_space  # noqa: E402
from sd_windows import (build_partition_item, build_profiles, build_root_item, build_user_items,  # noqa: E402
                        detect_installs)

GUID = "4b2c1d5e-8f3a-4c2b-9d1e-123456789abc"


class FDisk:
    def __init__(self, kname, name, ext, tran, size, boot=False, serial=None, boot_mode="", free_tail=0):
        self.kname, self.path, self.model = kname, "/dev/" + kname, name
        self.serial = serial or "SN-" + kname
        self.is_external, self.tran, self.size, self.is_boot, self.ptuuid = ext, tran, size, boot, ""
        self.name = name
        self.boot_mode, self.free_tail = boot_mode, free_tail

    def describe(self):
        from sd_util import fmt_size
        return "%s (%s, %s)" % (self.name, fmt_size(self.size), "esterno USB" if self.is_external else "interno NVMe")


class FVol:
    def __init__(self, kname, disk, fstype, label, size, mnt, letter="", free=None, total=None):
        self.kname, self.path, self.disk, self.fstype, self.label, self.size = kname, "/dev/" + kname, disk, fstype, label, size
        self.uuid, self.partuuid, self.start, self.mnt, self.mnt_driver, self.letter = kname.upper(), GUID, 0, mnt, "ntfs3", letter
        self.key = (kname, self.uuid, size)
        self.bitlocker_info = None
        self.mount_dev, self.via = None, ""
        if mnt and free is None:
            self.free, self.total = free_space(mnt)
        else:
            self.free, self.total = free, total

    @property
    def fsname(self):
        return {"ntfs": "NTFS", "exfat": "exFAT", "vfat": "FAT32"}.get(self.fstype, self.fstype)

    def describe(self):
        bits = []
        if self.letter:
            bits.append(self.letter + ":")
        if self.label:
            bits.append('"%s"' % self.label)
        return " ".join(bits) or self.kname


class DemoModel(sd_model.Model):
    """Modello con un finto PC: disco NVMe con Windows (cartella fake_c), disco USB e chiavetta di avvio.
    boot: come e' stata scritta la chiavetta di SalvaDati ("ventoy", "file" = Rufus modalita' ISO,
    "immagine" = DD con spazio libero da preparare, None = nessuna destinazione sulla chiavetta)."""

    def __init__(self, fake_c, dest_dir, bitlocker=False, nodest=False, dest_fstype="exfat", dest_free=None,
                 fake_d=None, boot="ventoy", stick_dir=None, usb_disk=True):
        super().__init__()
        self.unlocked = {}
        self.fake_c, self.dest_dir = fake_c, dest_dir
        self.bitlocker, self.nodest, self.dest_fstype, self.dest_free = bitlocker, nodest, dest_fstype, dest_free
        self.fake_d = fake_d
        self.boot, self.usb_disk = (None if nodest else boot), (usb_disk and not nodest)
        self.stick_dir = stick_dir or dest_dir
        self.stick_ready = False          # partizione dati creata sulla chiavetta in modalita' immagine
        self.create_calls = 0
        self.unlock_calls = []
        self.prepared = []
        self.released = []
        self.release_results = []   # esiti da restituire prima di True (False = disco ancora in uso)

    def _refresh(self):
        snap = sd_model.Snapshot()
        sysdisk = FDisk("nvme0n1", "Samsung SSD 980 PRO 1TB", False, "nvme", 1000 * 10 ** 9)
        vol = FVol("nvme0n1p3", sysdisk, "ntfs", "Windows", 930 * 10 ** 9, self.fake_c, "C")
        inst = detect_installs(vol, self.fake_c)
        for i in inst:
            build_profiles(i)
            for u in i.users + ([i.public] if i.public else []):
                u.items = build_user_items(i, u)
                for it in u.items:
                    it.install, it.user, it.owner_label = i, u, u.display
                    if i.is_old:
                        it.default_checked = False
            i.root_item = build_root_item(i)
            if i.root_item:
                i.root_item.install = i
                i.root_item.owner_label = i.computer_name
        snap.installs = inst
        snap.source_disks = {sysdisk.kname}
        usb = FDisk("sdb", "WD Elements 25A2", True, "usb", 2000 * 10 ** 9)
        if self.dest_free is not None:
            d1 = FVol("sdb1", usb, self.dest_fstype, "BACKUP", 2 * 10 ** 12, self.dest_dir,
                      free=self.dest_free, total=2 * 10 ** 12)
        else:
            d1 = FVol("sdb1", usb, self.dest_fstype, "BACKUP", 1863 * 1024 ** 3, self.dest_dir)
        stick = FDisk("sdc", "SanDisk Ultra Fit", True, "usb", 64 * 10 ** 9, boot=True, boot_mode=self.boot or "")
        kw = {"free": self.dest_free, "total": 57 * 1024 ** 3} if self.dest_free is not None else {}
        d2 = None
        if self.boot == "ventoy":
            d2 = FVol("sdc1", stick, "exfat", "Ventoy", 57 * 1024 ** 3, self.stick_dir, **kw)
            d2.via = "dm"
        elif self.boot == "file":
            d2 = FVol("sdc1", stick, "vfat", "SALVADATI", 57 * 1024 ** 3, self.stick_dir, **kw)
        elif self.boot == "immagine":
            if self.stick_ready:
                d2 = FVol("sdc4", stick, "exfat", "SalvaDati dati", 57 * 1024 ** 3, self.stick_dir, **kw)
                d2.via = "loop"
            else:
                stick.free_tail = 57 * 1024 ** 3
                snap.boot_prepare = stick
        snap.dests = ([d2] if d2 else []) + ([d1] if self.usb_disk else [])
        if self.bitlocker:
            bl = FVol("sda2", FDisk("sda", "Seagate ST1000LM", False, "sata", 1000 * 10 ** 9), "BitLocker", "",
                      931 * 1024 ** 3, None)
            bl.bitlocker_info = {"description": "PC-RECEPTION D: 12/03/2024", "protections": [
                "VMK protected with recovery passphrase", "VMK protected with TPM"]}
            snap.locked = [bl]
        snap.disks = [sysdisk, usb, stick]
        if self.fake_d and os.path.isdir(self.fake_d):
            dv = FVol("nvme0n1p5", sysdisk, "ntfs", "DATI", 400 * 1024 ** 3, self.fake_d, "D")
            pi = build_partition_item(dv)
            pi.owner_label, pi.volume = "Altre partizioni", dv
            pi.estimate = used_space(dv.mnt)
            snap.partition_items = [pi]
        new = {}
        for i in snap.installs:
            for u in i.users + ([i.public] if i.public else []):
                u.items = [self.items.get(it.key, it) for it in u.items]
                for it in u.items:
                    new[it.key] = it
            if i.root_item:
                i.root_item = self.items.get(i.root_item.key, i.root_item)
                new[i.root_item.key] = i.root_item
        snap.partition_items = [self.items.get(it.key, it) for it in snap.partition_items]
        for it in snap.partition_items:
            new[it.key] = it
        self.items = new
        self.snapshot = snap
        return snap

    def disk_health(self, disk):
        return ("warn", "il disco ha 8 settori riallocati: segni di usura") if self.bitlocker else ("ok", "buono")

    def create_boot_space(self, disk):
        self.create_calls += 1
        self.stick_ready = True
        return "/dev/sdc4", ""

    def prepare_destination(self, vol):
        self.prepared.append(vol.kname)
        return True, "", ""

    def release_destination(self, vol):
        self.released.append(vol.kname)
        return self.release_results.pop(0) if self.release_results else True

    def release_all(self):
        pass

    def unlock(self, vol, secret):
        self.unlock_calls.append(secret)
        return None, "Chiave di ripristino non corretta."
