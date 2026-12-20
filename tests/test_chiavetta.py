#!/usr/bin/env python3
"""Prove della chiavetta di avvio scritta in modalita' immagine (DD): spazio libero dopo l'ISO e partizione dati
exFAT creata da SalvaDati. Usano un'immagine disco vera con l'ISO di SalvaDati, collegata a un dispositivo loop.
Servono root, losetup, sgdisk, partx, mkfs.exfat, fsck.exfat.
Uso:  python3 -m unittest -v test_chiavetta"""
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import fakes  # noqa: E402,F401  (aggiunge l'app al percorso)
import sd_disks as D  # noqa: E402

ISO = os.environ.get("SD_ISO", os.path.join(ROOT, "build", "live", "SalvaDati-amd64.hybrid.iso"))
SIZE = 2 * 1024 ** 3


def sh(*cmd):
    return subprocess.run([str(c) for c in cmd], capture_output=True, text=True)


def sha(path, start, length):
    m = hashlib.sha256()
    with open(path, "rb") as f:
        f.seek(start)
        left = length
        while left > 0:
            d = f.read(min(left, 4 << 20))
            if not d:
                break
            m.update(d)
            left -= len(d)
    return m.hexdigest()


@unittest.skipUnless(os.geteuid() == 0 and os.path.exists(ISO) and shutil.which("sgdisk"),
                     "servono root, sgdisk e l'ISO di SalvaDati")
class TestChiavettaImmagine(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="sd-chiavetta-")
        self.img = os.path.join(self.tmp, "chiavetta.img")
        with open(ISO, "rb") as src, open(self.img, "wb") as dst:
            shutil.copyfileobj(src, dst, 4 << 20)
            dst.truncate(SIZE)
        self.lo = sh("losetup", "--find", "--show", "-P", self.img).stdout.strip()
        self.assertTrue(self.lo.startswith("/dev/loop"), "losetup non riuscito")
        sh("partx", "-a", self.lo)    # il kernel di prova potrebbe non leggere da solo le tabelle GPT
        self.k = os.path.basename(self.lo)
        self.disk = D.Disk({"kname": self.k, "path": self.lo, "pttype": "gpt", "size": SIZE})
        self.disk.is_boot, self.disk.boot_mode = True, "immagine"
        self.iso_len = os.path.getsize(ISO)

    def tearDown(self):
        for lo in sh("losetup", "-n", "-O", "NAME", "-j", self.img).stdout.split():
            sh("losetup", "-d", lo)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def iso_intatta(self):
        # tutto il contenuto dell'ISO (dal settore 64) tranne la copia di riserva della tabella GPT in fondo
        n = self.iso_len - 32768 - 64 * 512
        return sha(self.img, 32768, n) == sha(ISO, 32768, n)

    def test_spazio_libero_dopo_l_iso(self):
        start, n = D.partition_table_tail(self.disk)
        self.assertEqual(start % 2048, 0)
        self.assertGreaterEqual(start * 512, self.iso_len)
        self.assertEqual(start + n, SIZE // 512 - 64)

    def test_crea_partizione_dati_exfat(self):
        sh("sync")
        path, err = D.create_data_partition(self.disk)
        self.assertEqual(err, "")
        self.assertEqual(path, self.lo + "p4")
        info = D.blkid(path)
        self.assertEqual(info.get("TYPE"), "exfat")
        self.assertEqual(info.get("LABEL"), D.DATA_LABEL)
        self.assertLessEqual(len(D.DATA_LABEL), 11)
        sh("losetup", "-d", self.lo)
        v = sh("sgdisk", "-v", self.img)
        self.assertIn("No problems found", v.stdout)
        p = sh("sgdisk", "-i", "4", self.img).stdout
        self.assertIn("'%s'" % D.DATA_PARTNAME, p)
        # SalvaDati sulla chiavetta resta com'era: codice di avvio e contenuto dell'ISO
        with open(ISO, "rb") as a, open(self.img, "rb") as b:
            self.assertEqual(a.read(440), b.read(440))
        self.assertTrue(self.iso_intatta())
        # la partizione e' grande quanto lo spazio libero e il filesystem e' integro
        out = sh("sgdisk", "-p", self.img).stdout
        self.assertIn(D.DATA_PARTNAME, out)
        lo = sh("losetup", "--find", "--show", "-P", self.img).stdout.strip()
        sh("partx", "-a", lo)
        r = sh("fsck.exfat", "-n", lo + "p4")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        with open("/sys/class/block/%sp4/size" % os.path.basename(lo)) as fh:
            size = int(fh.read())
        self.assertGreater(size * 512, SIZE - self.iso_len - 4 * 1024 ** 2)

    def test_ripresa_dopo_formattazione_non_riuscita(self):
        # tentativo interrotto: la voce nella tabella c'e', il filesystem no
        start, n = D.partition_table_tail(self.disk)
        self.assertEqual(sh("sgdisk", "-e", self.lo).returncode, 0)
        self.assertEqual(sh("sgdisk", "-n", "0:%d:0" % start, "-c", "0:" + D.DATA_PARTNAME, self.lo).returncode, 0)
        sh("partx", "-a", self.lo)
        self.assertTrue(os.path.exists("/sys/class/block/%sp4" % self.k))
        self.assertEqual(D.blkid(self.lo + "p4").get("TYPE"), None)
        self.disk.pending_data = self.k + "p4"
        path, err = D.create_data_partition(self.disk)
        self.assertEqual((path, err), (self.lo + "p4", ""))
        self.assertEqual(D.blkid(path).get("TYPE"), "exfat")
        self.assertFalse(os.path.exists("/sys/class/block/%sp5" % self.k))   # nessuna partizione in piu'

    def test_spazio_insufficiente(self):
        small = D.Disk({"kname": self.k, "path": self.lo, "pttype": "gpt", "size": SIZE})
        small.is_boot, small.boot_mode = True, "file"
        self.assertIsNone(D.create_data_partition(small)[0])     # solo in modalita' immagine


if __name__ == "__main__":
    unittest.main(verbosity=2)
