#!/usr/bin/env python3
"""Avvia l'interfaccia di SalvaDati con un modello finto (per provarla senza dischi veri).
Uso: demo_model.py <cartella_app> <finto_C> <cartella_dest>"""
import os
import sys

APP, FAKE, DEST = sys.argv[1], sys.argv[2], sys.argv[3]
sys.path.insert(0, APP)
os.makedirs(DEST, exist_ok=True)

import sd_model  # noqa: E402
from sd_disks import free_space  # noqa: E402
from sd_util import setup_logging  # noqa: E402
from sd_windows import build_profiles, build_root_item, build_user_items, detect_installs  # noqa: E402

setup_logging("/tmp/sd-demo.log")
GUID = "4b2c1d5e-8f3a-4c2b-9d1e-123456789abc"


class FDisk:
    def __init__(self, kname, name, ext, tran, size, boot=False):
        self.kname, self.path, self.model, self.serial = kname, "/dev/" + kname, name, "SN-" + kname
        self.is_external, self.tran, self.size, self.is_boot, self.ptuuid = ext, tran, size, boot, ""
        self.name = name

    def describe(self):
        from sd_util import fmt_size
        return "%s (%s, %s)" % (self.name, fmt_size(self.size), "esterno USB" if self.is_external else "interno NVMe")


class FVol:
    def __init__(self, kname, disk, fstype, label, size, mnt, letter=""):
        self.kname, self.path, self.disk, self.fstype, self.label, self.size = kname, "/dev/" + kname, disk, fstype, label, size
        self.uuid, self.partuuid, self.start, self.mnt, self.mnt_driver, self.letter = kname.upper(), GUID, 0, mnt, "ntfs3", letter
        self.key = (kname, self.uuid, size)
        self.bitlocker_info = None
        self.free, self.total = free_space(mnt) if mnt else (None, None)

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
    def _refresh(self):
        snap = sd_model.Snapshot()
        sysdisk = FDisk("nvme0n1", "Samsung SSD 980 PRO 1TB", False, "nvme", 1000 * 10 ** 9)
        vol = FVol("nvme0n1p3", sysdisk, "ntfs", "Windows", 930 * 10 ** 9, FAKE, "C")
        inst = detect_installs(vol, FAKE)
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
        snap.installs = inst
        snap.source_disks = {sysdisk.kname}
        usb = FDisk("sdb", "WD Elements 25A2", True, "usb", 2000 * 10 ** 9)
        d1 = FVol("sdb1", usb, "exfat", "BACKUP", 1863 * 1024 ** 3, DEST)
        stick = FDisk("sdc", "SanDisk Ultra Fit", True, "usb", 64 * 10 ** 9, boot=True)
        d2 = FVol("sdc1", stick, "vfat", "SALVADATI", 57 * 1024 ** 3, DEST)
        snap.dests = [d1, d2]
        bl = FVol("sda2", FDisk("sda", "Seagate ST1000LM", False, "sata", 1000 * 10 ** 9), "BitLocker", "", 931 * 1024 ** 3, None)
        bl.bitlocker_info = {"description": "PC-RECEPTION D: 12/03/2024", "protections": [
            "VMK protected with recovery passphrase", "VMK protected with TPM"]}
        snap.locked = [bl] if "--bitlocker" in sys.argv else []
        snap.disks = [sysdisk, usb, stick]
        from sd_windows import build_partition_item
        dv = FVol("nvme0n1p5", sysdisk, "ntfs", "DATI", 400 * 1024 ** 3, os.path.join(os.path.dirname(FAKE), "fakeD"), "D")
        if os.path.isdir(dv.mnt):
            pi = build_partition_item(dv)
            pi.owner_label, pi.volume = "Altre partizioni", dv
            from sd_disks import used_space
            pi.estimate = used_space(dv.mnt)
            snap.partition_items = [pi]
        if "--nodest" in sys.argv:
            snap.dests = []
        # sostituisce gli oggetti gia' noti (come fa il modello vero)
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
        return ("warn", "il disco ha 8 settori riallocati: segni di usura") if "--bitlocker" in sys.argv else ("ok", "buono")

    def prepare_destination(self, vol):
        return True, "", ""

    def release_destination(self, vol):
        return True

    def release_all(self):
        pass

    def unlock(self, vol, secret):
        return None, "Chiave di ripristino non corretta."


if "--slow" in sys.argv:
    import time as _t
    import sd_copy as _c

    class _SlowOS:
        def __getattr__(self, n):
            return getattr(os, n)

        def write(self, fd, data):
            _t.sleep(len(data) / (6 * 1024 * 1024))   # ~6 MB/s
            return os.write(fd, data)
    _c.os = _SlowOS()

import sd_gui  # noqa: E402

sd_gui.main(demo=True, model=DemoModel())
