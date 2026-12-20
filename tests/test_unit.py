#!/usr/bin/env python3
"""Test automatici di SalvaDati: funzioni di base, BitLocker, registro e rilevamento di Windows,
attraversamento delle cartelle, motore di copia (ripresa, verifica, errori) e modello.
Uso:  python3 -m unittest -v test_unit"""
import errno
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
import uuid
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
APP = os.environ.get("SD_APP", os.path.join(ROOT, "app", "salvadati"))
sys.path.insert(0, APP)
sys.path.insert(0, HERE)

import sd_copy  # noqa: E402
import sd_disks  # noqa: E402
import sd_model  # noqa: E402
import sd_tree  # noqa: E402
import sd_util  # noqa: E402
import sd_windows  # noqa: E402
from sd_copy import MANIFEST, REPORT, CopyJob, backup_folder_name, find_previous  # noqa: E402
from sd_tree import CopyItem, Part, scan_item, walk_part  # noqa: E402

sd_util.setup_logging(os.path.join(tempfile.gettempdir(), "sd-unittest.log"))
MINIMAL_HIVE = os.environ.get("SD_HIVE", os.path.join(ROOT, "testdata", "minimal.hive"))
BITLK = os.environ.get("SD_BITLK", os.path.join(ROOT, "testdata", "bitlk", "bitlk-images"))
GUID = "4b2c1d5e-8f3a-4c2b-9d1e-123456789abc"
_FAKE = None


def fake_windows():
    """Albero di un finto Windows 11 (creato una volta per tutta la sessione di test)."""
    global _FAKE
    if _FAKE is None:
        d = tempfile.mkdtemp(prefix="sd-fakeC-")
        subprocess.run([sys.executable, os.path.join(HERE, "mkfake.py"), MINIMAL_HIVE, d], check=True,
                       stdout=subprocess.DEVNULL)
        _FAKE = d
    return _FAKE


class FakeDisk:
    kname, path, model, serial, ptuuid, is_external, is_boot, size, name = (
        "sda", "/dev/sda", "Samsung SSD", "S1", "", False, False, 500 * 10 ** 9, "Samsung SSD")

    def describe(self):
        return "Samsung SSD (465 GB, interno SATA)"


class FakeVol:
    def __init__(self, mnt, partuuid=GUID, start=0, ptuuid=""):
        self.kname, self.path, self.uuid, self.partuuid, self.start = "sda3", "/dev/sda3", "ABCD", partuuid, start
        self.label, self.fstype, self.size, self.mnt, self.mnt_driver, self.letter = "Windows", "ntfs", 4 * 10 ** 11, mnt, "ntfs3", ""
        self.disk = FakeDisk()
        self.disk.ptuuid = ptuuid

    def describe(self):
        return "C: NTFS"


def load_install(which=0):
    root = fake_windows()
    inst = sd_windows.detect_installs(FakeVol(root), root)[which]
    sd_windows.build_profiles(inst)
    return inst


def user_items(inst, name):
    u = next(x for x in inst.users + [inst.public] if x and x.name == name)
    items = sd_windows.build_user_items(inst, u)
    return u, {it.label: it for it in items}


def tree(base, files):
    """Crea file: {percorso_relativo: contenuto (bytes) o dimensione (int, file sparso)}."""
    for rel, data in files.items():
        p = os.path.join(base, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "wb") as f:
            if isinstance(data, int):
                f.truncate(data)
            else:
                f.write(data)
    return base


def run_job(items, dest, name="T", fstype="exfat", verify=False, cls=CopyJob, timeout=60):
    plan = sd_model.build_plan(items)
    job = cls(plan, dest, name, {"pc": "PC-TEST", "windows": [], "source_disks": [], "dest": "test"}, fstype,
              verify=verify)
    job.start()
    assert job.done_event.wait(timeout), "copia non terminata"
    return job


def folder_item(src, label="Documenti", dst="utente/Documenti", key=None):
    return CopyItem(key or ("k|" + src), label, [Part(src, dst, win="C:\\" + label)])


class TmpCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="sd-test-")
        self.src = os.path.join(self.tmp, "src")
        self.dst = os.path.join(self.tmp, "dst")
        os.makedirs(self.src)
        os.makedirs(self.dst)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)


# =========================================================================== utilita'
class TestUtil(unittest.TestCase):
    def test_fmt_size_units_italiane(self):
        f = sd_util.fmt_size
        self.assertEqual(f(0), "0 byte")
        self.assertEqual(f(999), "999 byte")
        self.assertEqual(f(1536), "1,5 KB")
        self.assertEqual(f(10 * 1024 ** 2), "10 MB")
        self.assertEqual(f(int(931.5 * 1024 ** 3)), "932 GB")
        self.assertEqual(f(int(1.25 * 1024 ** 3)), "1,25 GB")

    def test_fmt_size_terabyte(self):
        self.assertEqual(sd_util.fmt_size(2 * 1024 ** 4), "2 TB")

    def test_fmt_int_separatore_migliaia(self):
        self.assertEqual(sd_util.fmt_int(1234567), "1.234.567")
        self.assertEqual(sd_util.fmt_int(12), "12")

    def test_fmt_duration(self):
        self.assertEqual(sd_util.fmt_duration(42), "42 s")
        self.assertEqual(sd_util.fmt_duration(125), "2 min 05 s")
        self.assertEqual(sd_util.fmt_duration(3600 + 5 * 60), "1 h 05 min")

    def test_safe_name(self):
        self.assertEqual(sd_util.safe_name('PC:<nome>?*|"'), "PC__nome_____")
        self.assertEqual(sd_util.safe_name("  cartella. "), "cartella")
        self.assertEqual(sd_util.safe_name(""), "senza_nome")

    def test_ci_join_ignora_maiuscole(self):
        d = tempfile.mkdtemp()
        os.makedirs(os.path.join(d, "Users", "Mario", "Documents"))
        self.assertEqual(sd_util.ci_join(d, "users", "MARIO", "documents"), os.path.join(d, "Users", "Mario", "Documents"))
        shutil.rmtree(d)

    def test_ci_join_assente(self):
        self.assertIsNone(sd_util.ci_join(tempfile.gettempdir(), "non-esiste-davvero-xyz"))

    def test_path_is_within(self):
        self.assertTrue(sd_util.path_is_within("/a/b/c", "/a/b"))
        self.assertTrue(sd_util.path_is_within("/a/b", "/a/b"))
        self.assertFalse(sd_util.path_is_within("/a/bc", "/a/b"))

    def test_dir_has_content_ignora_desktop_ini(self):
        d = tempfile.mkdtemp()
        tree(d, {"desktop.ini": b"x"})
        self.assertFalse(sd_util.dir_has_content(d))
        tree(d, {"vero.txt": b"x"})
        self.assertTrue(sd_util.dir_has_content(d))
        shutil.rmtree(d)


# =========================================================================== BitLocker e dischi
class TestBitLockerKey(unittest.TestCase):
    KEY = "235818-357951-253979-013365-241120-245575-342914-591910"

    def test_chiave_con_trattini(self):
        self.assertEqual(sd_disks.normalize_recovery_key(self.KEY), (self.KEY, None))

    def test_chiave_senza_trattini_o_con_spazi_o_apostrofi(self):
        for t in (self.KEY.replace("-", ""), " " + self.KEY.replace("-", " ") + " ", self.KEY.replace("-", "'")):
            self.assertEqual(sd_disks.normalize_recovery_key(t)[0], self.KEY, t)

    def test_gruppo_non_valido(self):
        k, err = sd_disks.normalize_recovery_key(self.KEY[:-1] + "1")
        self.assertIsNone(k)
        self.assertIn("gruppo 8", err)

    def test_numero_cifre_sbagliato(self):
        k, err = sd_disks.normalize_recovery_key(self.KEY.replace("-", "")[:44])
        self.assertIsNone(k)
        self.assertIn("44", err)

    def test_password_non_e_una_chiave(self):
        self.assertEqual(sd_disks.normalize_recovery_key("Passw0rd!"), (None, None))

    @unittest.skipUnless(shutil.which("cryptsetup") and os.path.isdir(BITLK), "immagini BitLocker non disponibili")
    def test_chiave_normalizzata_apre_volume_bitlocker_vero(self):
        key, _ = sd_disks.normalize_recovery_key(self.KEY.replace("-", ""))
        r = subprocess.run(["cryptsetup", "open", "--type", "bitlk", "--test-passphrase", "--key-file=-",
                            os.path.join(BITLK, "bitlk-aes-xts-128.img")], input=key.encode(), capture_output=True)
        self.assertEqual(r.returncode, 0, r.stderr)

    @unittest.skipUnless(shutil.which("cryptsetup") and os.path.isdir(BITLK), "immagini BitLocker non disponibili")
    def test_chiave_sbagliata_rifiutata(self):
        r = subprocess.run(["cryptsetup", "open", "--type", "bitlk", "--test-passphrase", "--key-file=-",
                            os.path.join(BITLK, "bitlk-aes-xts-128.img")],
                           input=b"404558-436711-420860-678557-638220-018909-039941-695321", capture_output=True)
        self.assertNotEqual(r.returncode, 0)

    @unittest.skipUnless(shutil.which("cryptsetup") and os.path.isdir(BITLK), "immagini BitLocker non disponibili")
    def test_rileva_bitlocker_sospeso_chiave_in_chiaro(self):
        v = mock.Mock(path=os.path.join(BITLK, "bitlk-aes-xts-128-clearkey-only.img"))
        info = sd_disks.bitlocker_info(v)
        self.assertTrue(info["clear_key"])
        v2 = mock.Mock(path=os.path.join(BITLK, "bitlk-aes-xts-128.img"))
        info2 = sd_disks.bitlocker_info(v2)
        self.assertFalse(info2["clear_key"])
        self.assertTrue(any("recovery" in p for p in info2["protections"]))


class TestSbloccoBitLocker(unittest.TestCase):
    """unlock_bitlocker con le risposte di cryptsetup 2.7.5 viste nella VM, con il sistema live in italiano."""
    RP_SBAGLIATA = "404558-436711-420860-678557-638220-018909-039941-695321"

    def unlock(self, secret, rc, msg_it, msg_c):
        calls = []
        self.cmds = []

        def fake_run(cmd, **kw):
            calls.append(cmd[0])
            self.cmds.append(cmd)
            if cmd[0] != "cryptsetup":
                return sd_util.Result(1 if cmd[0] == "dislocker" else 0, "", "")
            env = kw.get("env") or os.environ   # i messaggi di cryptsetup seguono la lingua dell'ambiente
            lang = env.get("LC_ALL") or env.get("LC_MESSAGES") or env.get("LANG") or ""
            return sd_util.Result(rc, "", msg_it if lang.startswith("it") else msg_c)
        tmp = tempfile.mkdtemp()
        try:
            with mock.patch.dict(os.environ, {"LANG": "it_IT.UTF-8", "LANGUAGE": "it_IT:it"}), \
                    mock.patch.object(sd_disks, "run", side_effect=fake_run), \
                    mock.patch.object(sd_disks, "BITLK_DIR", tmp):
                os.environ.pop("LC_ALL", None)
                os.environ.pop("LC_MESSAGES", None)
                res = sd_disks.unlock_bitlocker(mock.Mock(kname="sdz9", path="/dev/sdz9"), secret)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        return res, calls

    def test_chiave_di_ripristino_sbagliata(self):
        # chiave di formato valido ma sbagliata: codice 1 e nessun messaggio, in ogni lingua
        res, calls = self.unlock(self.RP_SBAGLIATA, 1, "", "")
        self.assertEqual(res, (None, "Chiave di ripristino non corretta."))
        self.assertNotIn("dislocker", calls)

    def test_password_sbagliata_con_sistema_in_italiano(self):
        res, calls = self.unlock("sbagliata", 2, "Nessuna chiave disponibile con questa passphrase.",
                                 "No key available with this passphrase.")
        self.assertEqual(res, (None, "Password non corretta."))
        self.assertNotIn("dislocker", calls)

    def test_volume_non_gestito_da_cryptsetup_prova_dislocker(self):
        res, calls = self.unlock(self.RP_SBAGLIATA, 1,
                                 "Il dispositivo /dev/sdz9 non è un dispositivo BITLK valido.",
                                 "Device /dev/sdz9 is not a valid BITLK device.")
        self.assertIn("dislocker", calls)
        self.assertEqual(res, (None, "Sblocco non riuscito: chiave errata o tipo di cifratura non supportato."))

    def test_password_latin1_a_dislocker_in_latin1(self):
        # cryptsetup 2.7.5 rifiuta anche la password giusta (impronta sbagliata): si prova dislocker
        # passandogli i byte Latin-1, l'unica forma con cui calcola l'impronta giusta
        res, calls = self.unlock("anaconda\u00a3", 2, "Nessuna chiave disponibile con questa passphrase.",
                                 "No key available with this passphrase.")
        dis = next(c for c in self.cmds if c[0] == "dislocker")
        self.assertIn(b"-uanaconda\xa3", [os.fsencode(a) for a in dis])
        self.assertIsNone(res[0])
        self.assertTrue(res[1].startswith("Sblocco non riuscito con questa password."))
        self.assertIn("chiave di ripristino", res[1])

    def test_password_oltre_latin1(self):
        # l'euro non entra in un byte: ne' cryptsetup 2.7.5 ne' dislocker 0.7.3 possono aprire
        res, calls = self.unlock("anaconda\u20ac", 2, "Nessuna chiave disponibile con questa passphrase.",
                                 "No key available with this passphrase.")
        self.assertIsNone(res[0])
        self.assertIn("anche se e' giusta", res[1])
        self.assertIn("chiave di ripristino", res[1])
        self.assertNotIn("dislocker", calls)

    def test_password_latin1_aperta_da_dislocker(self):
        tmp = tempfile.mkdtemp()
        cmds = []

        def fake_run(cmd, **kw):
            cmds.append(cmd)
            if cmd[0] == "cryptsetup":
                return sd_util.Result(2, "", "No key available with this passphrase.")
            if cmd[0] == "dislocker":
                open(os.path.join(cmd[-1], "dislocker-file"), "w").close()
                return sd_util.Result(0, "", "")
            if cmd[:2] == ["losetup", "--find"]:
                return sd_util.Result(0, "/dev/loop7\n", "")
            return sd_util.Result(0, "", "")
        try:
            with mock.patch.object(sd_disks, "run", side_effect=fake_run), \
                    mock.patch.object(sd_disks, "BITLK_DIR", tmp):
                res = sd_disks.unlock_bitlocker(mock.Mock(kname="sdz9", path="/dev/sdz9"), "perch\u00e9")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        self.assertEqual(res, ("/dev/loop7", None))
        dis = next(c for c in cmds if c[0] == "dislocker")
        self.assertIn(b"-uperch\xe9", [os.fsencode(a) for a in dis])
        self.assertIn("-r", dis)   # sola lettura


class TestRegistro(unittest.TestCase):
    """Il segreto non deve finire nel registro, neanche quando la quotatura della riga lo cambierebbe."""

    def logged(self, secret):
        with mock.patch.object(sd_util.LOG, "info") as info:
            sd_util.run(["true", "-u" + secret], secret=secret)
        return " ".join(str(a) for c in info.call_args_list for a in c.args)

    def test_password_con_apostrofo(self):
        self.assertNotIn("chi2024", self.logged("po'chi2024"))

    def test_password_latin1_in_byte(self):
        self.assertNotIn("anaconda", self.logged("anaconda\udca3"))


class TestSgancio(unittest.TestCase):
    """«Rimuovi il disco in sicurezza»: con il disco ancora in uso niente umount -l, la GUI deve dirlo."""

    def setUp(self):
        with mock.patch.object(sd_disks, "find_existing_unlocked", return_value={}):
            self.m = sd_model.Model()
        self.vol = mock.Mock(mnt="/run/salvadati/sdz1", key="sdz1", mount_dev=None)
        self.m.dest_active = self.vol

    def release(self, rc):
        calls = []

        def fake_run(cmd, **kw):
            calls.append(cmd)
            return sd_util.Result(rc, "", "umount: /run/salvadati/sdz1: target is busy." if rc else "")
        with mock.patch.object(sd_disks, "run", side_effect=fake_run), \
                mock.patch.object(sd_disks, "is_mounted", return_value=rc != 0):
            return self.m.release_destination(self.vol), calls

    def test_disco_ancora_in_uso(self):
        ok, calls = self.release(32)
        self.assertFalse(ok)
        self.assertEqual(calls, [["umount", "/run/salvadati/sdz1"]])
        self.assertIs(self.m.dest_active, self.vol)   # resta la destinazione: lo scanner non la tocca

    def test_chiavetta_di_avvio_ancora_in_uso(self):
        self.vol.mnt = sd_disks.LIVE_MEDIUM
        ok, calls = self.release(32)
        self.assertFalse(ok)
        self.assertEqual(calls, [["mount", "-o", "remount,ro", sd_disks.LIVE_MEDIUM]])
        self.assertEqual(self.vol.mnt, sd_disks.LIVE_MEDIUM)
        self.assertIs(self.m.dest_active, self.vol)

    def test_disco_libero(self):
        ok, calls = self.release(0)
        self.assertTrue(ok)
        self.assertEqual(calls, [["umount", "/run/salvadati/sdz1"]])
        self.assertIsNone(self.m.dest_active)
        self.assertIsNone(self.vol.mnt)


class TestDisks(unittest.TestCase):
    LSBLK = {"blockdevices": [
        {"name": "nvme0n1", "kname": "nvme0n1", "path": "/dev/nvme0n1", "type": "disk", "size": 512110190592,
         "model": "Samsung SSD 980", "serial": "S1", "tran": "nvme", "rm": False, "hotplug": False, "ro": False,
         "ptuuid": "aaaa", "pttype": "gpt", "fstype": None, "mountpoints": [None], "children": [
            {"name": "nvme0n1p1", "kname": "nvme0n1p1", "path": "/dev/nvme0n1p1", "type": "part", "size": 104857600,
             "fstype": "vfat", "parttype": "c12a7328-f81f-11d2-ba4b-00a0c93ec93b", "mountpoints": [None]},
            {"name": "nvme0n1p3", "kname": "nvme0n1p3", "path": "/dev/nvme0n1p3", "type": "part", "size": 500 * 10 ** 9,
             "fstype": "ntfs", "label": "Windows", "partuuid": GUID.upper(), "parttype": "ebd0a0a2-b9e5-4433-87c0-68b6b72699c7",
             "mountpoints": [None]}]},
        {"name": "sdb", "kname": "sdb", "path": "/dev/sdb", "type": "disk", "size": 64 * 10 ** 9, "model": "Ultra Fit",
         "tran": "usb", "rm": True, "hotplug": True, "fstype": "iso9660", "label": "SALVADATI", "mountpoints": ["/run/live/medium"]},
        {"name": "sdc", "kname": "sdc", "path": "/dev/sdc", "type": "disk", "size": 2 * 10 ** 12, "model": "Elements 25A2",
         "tran": "usb", "rm": False, "hotplug": True, "fstype": "exfat", "label": "BACKUP", "mountpoints": [None]},
        {"name": "sr0", "kname": "sr0", "type": "rom", "size": 0},
    ]}

    def scan(self):
        with mock.patch.object(sd_disks, "_lsblk", return_value=self.LSBLK["blockdevices"]), \
                mock.patch.object(sd_disks, "boot_disk_knames", return_value=set()):
            return sd_disks.scan_devices()

    def test_elenco_dischi_e_volumi(self):
        disks, vols = self.scan()
        self.assertEqual([d.kname for d in disks], ["nvme0n1", "sdb", "sdc"])
        self.assertEqual([v.kname for v in vols], ["nvme0n1p1", "nvme0n1p3", "sdb", "sdc"])

    def test_disco_intero_formattato_senza_partizioni(self):
        _, vols = self.scan()
        sdc = next(v for v in vols if v.kname == "sdc")
        self.assertEqual((sdc.type, sdc.fstype, sdc.label), ("disk", "exfat", "BACKUP"))

    def test_chiavetta_di_avvio_riconosciuta(self):
        disks, _ = self.scan()
        self.assertTrue(next(d for d in disks if d.kname == "sdb").is_boot)
        self.assertFalse(next(d for d in disks if d.kname == "sdc").is_boot)

    def test_partizioni_speciali_e_bus(self):
        disks, vols = self.scan()
        by = {v.kname: v for v in vols}
        self.assertTrue(by["nvme0n1p1"].is_special)       # EFI
        self.assertFalse(by["nvme0n1p3"].is_special)
        self.assertTrue(by["sdb"].is_special)             # iso9660
        self.assertEqual(by["nvme0n1p3"].partuuid, GUID)  # minuscolo
        d = {x.kname: x for x in disks}
        self.assertEqual((d["nvme0n1"].bus, d["sdc"].bus), ("NVMe", "USB"))
        self.assertTrue(d["sdc"].is_external)
        self.assertFalse(d["nvme0n1"].is_external)

    def _smart(self, payload):
        res = sd_util.Result(0, json.dumps(payload), "")
        with mock.patch.object(sd_disks, "run", return_value=res):
            return sd_disks.smart_health(mock.Mock(path="/dev/sda"))

    def test_smart_ok_usurato_guasto(self):
        self.assertEqual(self._smart({"smart_status": {"passed": True}})[0], "ok")
        warn = self._smart({"smart_status": {"passed": True}, "ata_smart_attributes": {"table": [
            {"id": 5, "raw": {"value": 8}}]}})
        self.assertEqual(warn[0], "warn")
        self.assertIn("8 settori", warn[1])
        bad = self._smart({"smart_status": {"passed": True}, "ata_smart_attributes": {"table": [
            {"id": 197, "raw": {"value": 3}}]}})
        self.assertEqual(bad[0], "bad")
        self.assertEqual(self._smart({"smart_status": {"passed": False}})[0], "bad")

    def test_smart_nvme(self):
        self.assertEqual(self._smart({"smart_status": {"passed": True},
                                      "nvme_smart_health_information_log": {"critical_warning": 4}})[0], "bad")
        self.assertEqual(self._smart({"smart_status": {"passed": True},
                                      "nvme_smart_health_information_log": {"media_errors": 2}})[0], "warn")


# =========================================================================== registro e Windows
class TestWindows(unittest.TestCase):
    def test_trova_installazione_e_windows_old(self):
        root = fake_windows()
        insts = sd_windows.detect_installs(FakeVol(root), root)
        self.assertEqual(len(insts), 2)
        self.assertFalse(insts[0].is_old)
        self.assertTrue(insts[1].is_old)

    def test_nome_pc_e_versione(self):
        inst = load_install()
        self.assertEqual(inst.computer_name, "PC-RECEPTION")
        self.assertEqual(inst.product, "Windows 11 Pro")      # build 22631 riportata come Windows 10 nel registro
        self.assertEqual(inst.display_version, "23H2")

    def test_lettera_unita_da_mounteddevices_gpt(self):
        self.assertEqual(load_install().letter, "C")

    def test_mounteddevices_mbr(self):
        tmp = tempfile.mkdtemp()
        p = os.path.join(tmp, "SYSTEM")
        import hivex
        h = hivex.Hivex(MINIMAL_HIVE, write=True)
        n = h.node_add_child(h.root(), "MountedDevices")
        h.node_set_value(n, {"key": "\\DosDevices\\E:", "t": 3,
                             "value": (0x1A2B3C4D).to_bytes(4, "little") + (1048576).to_bytes(8, "little")})
        h.node_set_value(n, {"key": "\\DosDevices\\F:", "t": 3, "value": b"DMIO:ID:" + uuid.UUID(GUID).bytes_le})
        h.commit(p)
        m = sd_windows.parse_mounted_devices(sd_windows.Hive(p))
        self.assertEqual(m["E"], ("mbr", "1a2b3c4d", 1048576))
        self.assertEqual(m["F"], ("gpt", GUID))
        shutil.rmtree(tmp)

    def test_ibernazione_rilevata(self):
        self.assertTrue(load_install().hibernated)

    def test_profili_utente_esclusi_quelli_di_sistema(self):
        inst = load_install()
        self.assertEqual(sorted(u.name for u in inst.users), ["AnnaBianchi", "mario.rossi"])
        self.assertIsNotNone(inst.public)

    def test_account_microsoft_e_aziendale(self):
        inst = load_install()
        acc = {u.name: u.account for u in inst.users}
        self.assertEqual(acc["mario.rossi"], "mario.rossi@studio-esempio.it")
        self.assertEqual(acc["AnnaBianchi"], "anna.bianchi@outlook.it")

    def test_cartelle_spostate_su_onedrive(self):
        inst = load_install()
        _, it = user_items(inst, "mario.rossi")
        self.assertTrue(it["Desktop"].parts[0].src.endswith("OneDrive - Studio Esempio/Desktop"))
        self.assertTrue(it["Documenti"].parts[0].src.endswith("OneDrive - Studio Esempio/Documenti"))
        self.assertEqual(it["Documenti"].short, "su OneDrive")

    def test_cartella_in_rete_usa_quella_locale(self):
        _, it = user_items(load_install(), "mario.rossi")
        v = it["Video"]
        self.assertTrue(v.available)
        self.assertTrue(v.parts[0].src.endswith("/Videos"))
        self.assertIn("nas01", v.note)

    def test_vecchia_cartella_locale_solo_se_ha_file(self):
        _, it = user_items(load_install(), "mario.rossi")
        self.assertIn("Documenti (vecchia cartella locale)", it)
        self.assertNotIn("Desktop (vecchia cartella locale)", it)   # contiene solo .lnk e desktop.ini

    def test_voce_onedrive_esclude_cartelle_gia_copiate(self):
        _, it = user_items(load_install(), "mario.rossi")
        od = it["OneDrive - Studio Esempio (altri file)"]
        self.assertEqual(len(od.parts[0].excludes), 2)

    def test_altre_cartelle_del_profilo(self):
        _, it = user_items(load_install(), "mario.rossi")
        p = it["Altre cartelle del profilo"]
        scan_item(p)
        self.assertEqual(p.files, 3)          # Contacts, Favorites, Progetti (niente AppData/.vscode/ntuser)
        self.assertIn("Progetti", p.short)

    def test_extra_browser_posta_note(self):
        _, it = user_items(load_install(), "mario.rossi")
        self.assertEqual(it["Preferiti dei browser"].short, "Chrome, Edge, Firefox")
        self.assertEqual(len(it["Preferiti dei browser"].parts), 4)
        posta = it["Posta"]
        scan_item(posta)
        self.assertEqual(posta.files, 2)      # PST + firma; il file .ost (cache del server) no
        self.assertIn("Note adesive", it)

    def test_cartelle_nella_radice_di_c(self):
        inst = load_install()
        r = sd_windows.build_root_item(inst)
        self.assertFalse(r.default_checked)
        self.assertIn("Scansioni", r.short)
        self.assertNotIn("Program Files", r.short)
        scan_item(r)
        self.assertEqual(r.files, 2)

    def test_utente_pubblica(self):
        inst = load_install()
        items = sd_windows.build_user_items(inst, inst.public)
        labels = [i.label for i in items]
        self.assertIn("Documenti", labels)
        self.assertTrue(all(i.parts[0].dst.startswith("Pubblica/") for i in items if i.parts))

    def test_windows_old_profili(self):
        inst = load_install(1)
        self.assertTrue(inst.is_old)
        self.assertEqual([u.name for u in inst.users], ["mario.rossi"])
        _, it = user_items(inst, "mario.rossi")
        self.assertTrue(it["Documenti"].parts[0].src.endswith("Windows.old/Users/mario.rossi/Documents"))

    def test_conversione_percorsi(self):
        inst = load_install()
        p, why = inst.win_to_linux("C:\\USERS\\mario.rossi\\documents")
        self.assertTrue(p.endswith("Users/mario.rossi/Documents"))
        self.assertEqual(inst.win_to_linux("\\\\server\\share")[1], "cartella di rete")
        self.assertIn("Z:", inst.win_to_linux("Z:\\Dati")[1])
        self.assertEqual(inst.linux_to_win(p), "C:\\Users\\mario.rossi\\Documents")


# =========================================================================== attraversamento e analisi
class TestWalk(TmpCase):
    def events(self, part):
        return [(e[0], e[2]) + ((e[3],) if e[0] == "skip" else ()) for e in walk_part(part)]

    def test_giunzioni_non_seguite(self):
        tree(self.src, {"Musica/a.mp3": b"x", "Documenti/b.txt": b"y"})
        os.symlink("../Musica", os.path.join(self.src, "Documenti", "Musica"))
        ev = self.events(Part(os.path.join(self.src, "Documenti"), "d"))
        self.assertEqual(ev, [("file", "b.txt")])

    def test_reparse_non_supportato_segnalato(self):
        os.symlink("unsupported reparse tag 0x9000001a", os.path.join(self.src, "x.docx"))
        self.assertEqual(self.events(Part(self.src, "d")), [("skip", "x.docx", "reparse")])

    def test_file_inutili_esclusi(self):
        tree(self.src, {"desktop.ini": b"x", "Thumbs.db": b"x", "~$lettera.docx": b"lock", "ok.txt": b"x"})
        ev = self.events(Part(self.src, "d"))
        self.assertEqual([e for e in ev if e[0] == "file"], [("file", "ok.txt")])

    def test_file_tilde_grande_conservato(self):
        tree(self.src, {"~$vero file.docx": b"x" * 5000})
        self.assertEqual(self.events(Part(self.src, "d")), [("file", "~$vero file.docx")])

    def test_ordine_alfabetico_e_cartelle(self):
        tree(self.src, {"b.txt": b"1", "A.txt": b"2", "Z/z.txt": b"3", "c/c.txt": b"4"})
        ev = self.events(Part(self.src, "d"))
        self.assertEqual(ev, [("file", "A.txt"), ("file", "b.txt"), ("dir", "c"), ("dir", "Z"),
                              ("file", "c/c.txt"), ("file", "Z/z.txt")])

    def test_filtro_estensione(self):
        tree(self.src, {"posta.pst": b"x", "cache.ost": b"x", "sub/altro.pst": b"x"})
        self.assertEqual(self.events(Part(self.src, "d", only_ext=(".pst",))), [("file", "posta.pst")])

    def test_esclusioni_solo_in_radice(self):
        tree(self.src, {"AppData/x": b"1", "Progetti/AppData/y": b"2", "ntuser.dat": b"3"})
        ev = self.events(Part(self.src, "d", top_excludes=("appdata",), top_exclude_prefixes=("ntuser",)))
        self.assertIn(("file", "Progetti/AppData/y"), ev)
        self.assertNotIn(("file", "AppData/x"), ev)
        self.assertNotIn(("file", "ntuser.dat"), ev)

    def test_analisi_conta_file_grandi(self):
        tree(self.src, {"vm.vhdx": 5 * 1024 ** 3, "a.txt": b"abc"})
        it = folder_item(self.src)
        scan_item(it)
        self.assertEqual((it.files, it.big_files, it.scan_state), (2, 1, "done"))

    def test_segnaposto_onedrive_solo_online(self):
        tree(self.src, {"online.docx": 5 * 1024 * 1024, "locale.docx": b"x" * 100})
        real = sd_tree.ntfs_attrs
        with mock.patch.object(sd_tree, "ntfs_attrs",
                               side_effect=lambda p: 0x401020 if p.endswith("online.docx") else real(p)):
            it = folder_item(self.src)
            scan_item(it)
        self.assertEqual((it.files, it.online_files, it.online_bytes), (1, 1, 5 * 1024 * 1024))

    def test_scanner_in_sottofondo(self):
        tree(self.src, {"a.txt": b"1", "b.txt": b"22"})
        sc = sd_tree.Scanner()
        sc.start()
        it = folder_item(self.src)
        sc.request([it])
        for _ in range(100):
            if it.scan_state == "done":
                break
            time.sleep(0.05)
        self.assertEqual((it.scan_state, it.files, it.bytes), ("done", 2, 3))


# =========================================================================== motore di copia
class TestCopy(TmpCase):
    def make(self):
        return tree(self.src, {"a.txt": b"alfa", "sub/b.bin": os.urandom(300000), "sub/deep/c.txt": "àèì €".encode(),
                               "vuota/.keep": b""})

    def test_copia_identica_con_date(self):
        self.make()
        t = 1600000000
        os.utime(os.path.join(self.src, "a.txt"), (t, t))
        job = run_job([folder_item(self.src)], self.dst)
        self.assertEqual(job.result, "ok")
        b = os.path.join(self.dst, "T", "utente", "Documenti")
        for rel in ("a.txt", "sub/b.bin", "sub/deep/c.txt"):
            with open(os.path.join(self.src, rel), "rb") as f1, open(os.path.join(b, rel), "rb") as f2:
                self.assertEqual(f1.read(), f2.read(), rel)
        self.assertEqual(int(os.stat(os.path.join(b, "a.txt")).st_mtime), t)

    def test_date_delle_cartelle(self):
        self.make()
        t = 1500000000
        os.utime(os.path.join(self.src, "sub"), (t, t))
        run_job([folder_item(self.src)], self.dst)
        self.assertEqual(int(os.stat(os.path.join(self.dst, "T/utente/Documenti/sub")).st_mtime), t)

    def test_rapporto_bom_crlf_esito(self):
        self.make()
        run_job([folder_item(self.src)], self.dst)
        raw = open(os.path.join(self.dst, "T", REPORT), "rb").read()
        self.assertTrue(raw.startswith(b"\xef\xbb\xbf"))
        self.assertIn(b"\r\n", raw)
        self.assertIn("Esito: COMPLETATA".encode(), raw)

    def test_ripresa_non_ricopia(self):
        self.make()
        items = [folder_item(self.src)]
        j1 = run_job(items, self.dst)
        j2 = run_job(items, self.dst)
        self.assertEqual((j2.copied_files, j2.existing_files), (0, j1.copied_files))

    def test_ripresa_ricopia_file_incompleti_o_cambiati(self):
        self.make()
        items = [folder_item(self.src)]
        run_job(items, self.dst)
        with open(os.path.join(self.dst, "T/utente/Documenti/sub/b.bin"), "r+b") as f:
            f.truncate(10)
        with open(os.path.join(self.src, "a.txt"), "ab") as f:
            f.write(b"!")
        os.utime(os.path.join(self.src, "a.txt"), (1, 1))
        j = run_job(items, self.dst)
        self.assertEqual(j.copied_files, 2)
        self.assertEqual(os.path.getsize(os.path.join(self.dst, "T/utente/Documenti/sub/b.bin")), 300000)

    def test_verifica_trova_file_alterato(self):
        self.make()

        class Guasta(CopyJob):
            def _verify(self):
                with open(os.path.join(self.backup_dir, "utente/Documenti/a.txt"), "r+b") as f:
                    f.write(b"X")
                super()._verify()
        j = run_job([folder_item(self.src)], self.dst, verify=True, cls=Guasta)
        self.assertEqual((j.note_count["verifica"], j.result), (1, "error"))

    def test_file_md5_compatibile_md5sum(self):
        self.make()
        j = run_job([folder_item(self.src)], self.dst, verify=True)
        self.assertEqual((j.result, j.verified_files), ("ok", 4))   # a.txt, b.bin, c.txt, vuota/.keep
        if shutil.which("md5sum"):
            r = subprocess.run(["md5sum", "-c", "--quiet", MANIFEST], cwd=os.path.join(self.dst, "T"),
                               capture_output=True)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_fat32_salta_file_oltre_4gb(self):
        tree(self.src, {"vm.vhdx": 5 * 1024 ** 3, "a.txt": b"x"})
        j = run_job([folder_item(self.src)], self.dst, fstype="vfat")
        self.assertEqual(j.note_count["fat32"], 1)
        self.assertFalse(os.path.exists(os.path.join(self.dst, "T/utente/Documenti/vm.vhdx")))
        self.assertEqual(j.done_bytes, j.total_bytes)

    def test_annullamento_senza_file_a_meta(self):
        tree(self.src, {"grande.bin": os.urandom(48 * 1024 * 1024)})
        plan = sd_model.build_plan([folder_item(self.src)])

        class Lenta(CopyJob):
            def _copy_file(self, *a, **k):
                time.sleep(0.3)
                return super()._copy_file(*a, **k)
        j = Lenta(plan, self.dst, "T", {"pc": "X"}, "exfat")
        j.start()
        time.sleep(0.1)
        j.request_cancel()
        j.done_event.wait(30)
        self.assertEqual(j.result, "cancelled")
        self.assertIn("INTERROTTA", open(os.path.join(self.dst, "T", REPORT), encoding="utf-8-sig").read())
        p = os.path.join(self.dst, "T/utente/Documenti/grande.bin")
        self.assertTrue(not os.path.exists(p) or os.path.getsize(p) == 48 * 1024 * 1024)

    def test_spazio_insufficiente_prima_di_iniziare(self):
        self.make()
        with mock.patch.object(sd_copy, "free_space", return_value=(1000, 10 ** 9)):
            j = run_job([folder_item(self.src)], self.dst)
        self.assertEqual(j.result, "fatal")
        self.assertIn("Spazio insufficiente", j.fatal_msg)
        self.assertFalse(os.path.exists(os.path.join(self.dst, "T")))

    def test_disco_pieno_durante_la_copia(self):
        self.make()
        real = os.write

        def full(fd, data):
            if len(data) > 1000:
                raise OSError(errno.ENOSPC, "No space left on device")
            return real(fd, data)
        with mock.patch.object(sd_copy.os, "write", side_effect=full):
            j = run_job([folder_item(self.src)], self.dst)
        self.assertEqual(j.result, "fatal")
        self.assertIn("Spazio esaurito", j.fatal_msg)

    def test_errore_di_lettura_non_ferma_la_copia(self):
        self.make()
        real = os.read
        target = {}

        def bad_open(path, flags, *a):
            fd = real_open(path, flags, *a)
            if str(path).endswith("b.bin") and not flags & os.O_CREAT:   # solo l'originale, non la copia
                target["fd"] = fd
            return fd

        def bad_read(fd, n):
            if fd == target.get("fd"):
                target.pop("fd")          # i numeri dei descrittori vengono riusati
                raise OSError(errno.EIO, "Input/output error")
            return real(fd, n)
        real_open = os.open
        with mock.patch.object(sd_copy.os, "open", side_effect=bad_open), \
                mock.patch.object(sd_copy.os, "read", side_effect=bad_read):
            j = run_job([folder_item(self.src)], self.dst)
        self.assertEqual(j.note_count["lettura"], 1)
        self.assertEqual(j.copied_files, 3)
        self.assertFalse(os.path.exists(os.path.join(self.dst, "T/utente/Documenti/sub/b.bin")))
        self.assertEqual(j.result, "error")

    def test_nome_non_valido_sulla_destinazione(self):
        self.make()
        real_open = os.open

        def bad(path, flags, *a):
            if str(path).endswith("c.txt") and flags & os.O_CREAT:
                raise OSError(errno.EINVAL, "Invalid argument")
            return real_open(path, flags, *a)
        with mock.patch.object(sd_copy.os, "open", side_effect=bad):
            j = run_job([folder_item(self.src)], self.dst)
        self.assertEqual((j.note_count["nome"], j.copied_files), (1, 3))

    def test_copie_precedenti_e_nome_cartella(self):
        self.make()
        name = backup_folder_name("PC con: spazi")
        self.assertTrue(name.startswith("SalvaDati_PC_con__spazi_"))
        run_job([folder_item(self.src)], self.dst, name=name)
        os.makedirs(os.path.join(self.dst, "SalvaDati_PC_con__spazi_2020-01-01_0000"))
        prev = find_previous(self.dst, "PC con: spazi")
        self.assertEqual([p[1] for p in prev], ["completata", "interrotta"])

    def test_nuova_copia_nello_stesso_minuto(self):
        self.make()
        with mock.patch.object(sd_copy.time, "strftime", return_value="2026-12-13_1649"):
            a = backup_folder_name("PC-RECEPTION", self.dst)
            os.makedirs(os.path.join(self.dst, a))
            b = backup_folder_name("PC-RECEPTION", self.dst)
            os.makedirs(os.path.join(self.dst, b))
            c = backup_folder_name("PC-RECEPTION", self.dst)
        self.assertEqual((b, c), (a + "_2", a + "_3"))
        self.assertEqual(find_previous(self.dst, "PC-RECEPTION")[0][0], b)

    def test_avanzamento_per_voce(self):
        a = tree(os.path.join(self.src, "A"), {"x.txt": b"1"})
        b = tree(os.path.join(self.src, "B"), {"y.txt": b"2"})
        os.symlink("unsupported reparse tag 0x9000001a", os.path.join(b, "z.docx"))
        ia, ib = folder_item(a, "A", "u/A"), folder_item(b, "B", "u/B")
        j = run_job([ia, ib], self.dst)
        self.assertEqual(j.item_index, 2)
        self.assertEqual(j.item_online.get(ib.key), 1)
        self.assertEqual(set(j.item_stats), {ia.key, ib.key})

    def test_vera_installazione_finta_copiata_tutta(self):
        inst = load_install()
        items = []
        for u in inst.users + [inst.public]:
            for it in sd_windows.build_user_items(inst, u):
                it.install = inst
                if it.available:
                    items.append(it)
        j = run_job(items, self.dst)
        self.assertIn(j.result, ("ok", "warn"))
        b = os.path.join(self.dst, "T")
        self.assertTrue(os.path.isfile(os.path.join(b, "mario.rossi/Documenti/contratto.pdf")))
        self.assertTrue(os.path.isfile(os.path.join(b, "mario.rossi/Posta/Outlook - file PST/archivio 2020.pst")))
        self.assertFalse(os.path.exists(os.path.join(b, "mario.rossi/Documenti/Musica (giunzione)")))
        self.assertEqual(j.note_count["reparse"], 1)


# =========================================================================== modello
class TestModel(unittest.TestCase):
    def test_piano_senza_prefisso_con_una_installazione(self):
        inst = mock.Mock(short="PC1")
        a, b = CopyItem("a", "A", []), CopyItem("b", "B", [])
        a.install = b.install = inst
        self.assertEqual([p for _, p in sd_model.build_plan([a, b])], ["", ""])

    def test_piano_con_prefisso_con_piu_installazioni(self):
        i1, i2 = mock.Mock(short="PC1"), mock.Mock(short="PC1 (Windows.old)")
        a, b = CopyItem("a", "A", []), CopyItem("b", "B", [])
        a.install, b.install = i1, i2
        self.assertEqual([p for _, p in sd_model.build_plan([a, b])], ["PC1/", "PC1 (Windows.old)/"])

    def test_corrispondenza_partizioni_gpt_e_mbr(self):
        v = mock.Mock(partuuid=GUID, start=1048576)
        v.disk = mock.Mock(ptuuid="1a2b3c4d")
        self.assertTrue(sd_model.Model._sig_match(v, ("gpt", GUID)))
        self.assertTrue(sd_model.Model._sig_match(v, ("mbr", "1a2b3c4d", 1048576)))
        self.assertFalse(sd_model.Model._sig_match(v, ("mbr", "1a2b3c4d", 2048)))
        self.assertFalse(sd_model.Model._sig_match(v, None))

    def test_meta_del_rapporto(self):
        inst = load_install()
        it = CopyItem("x", "Documenti", [])
        it.install = inst
        dest = mock.Mock()
        dest.describe.return_value = '"BACKUP" exFAT'
        dest.disk.describe.return_value = "WD Elements (USB)"
        m = sd_model.plan_meta([it], dest, None)
        self.assertEqual(m["pc"], "PC-RECEPTION")
        self.assertIn("Windows 11 Pro", m["windows"][0])
        self.assertIn("WD Elements", m["dest"])

    def test_meta_solo_partizioni(self):
        inst = load_install()
        dati = CopyItem("p", "Intera partizione D:", [])
        dati.volume = mock.Mock(disk=inst.vol.disk)
        snap = mock.Mock(installs=[inst])
        self.assertEqual(sd_model.plan_meta([dati], mock.Mock(), snap)["pc"], "PC-RECEPTION")
        altro = mock.Mock(serial="")
        altro.describe.return_value = "altro disco"
        dati.volume = mock.Mock(disk=altro)
        self.assertEqual(sd_model.plan_meta([dati], mock.Mock(), snap)["pc"], "PC")


class TestChiavettaDiAvvio(unittest.TestCase):
    """Partizioni della chiavetta da cui e' partito SalvaDati (Ventoy, Rufus, modalita' immagine)."""

    def vol(self, boot=True, kname="sdb1"):
        disk = sd_disks.Disk({"kname": "sdb", "path": "/dev/sdb", "size": 8 * 1024 ** 3})
        disk.is_boot = boot
        v = sd_disks.Volume({"kname": kname, "path": "/dev/" + kname, "type": "part", "size": 8 * 1024 ** 3,
                             "fstype": "exfat"}, disk, vtype="part")
        return v

    def holders(self, table):
        return mock.patch.object(sd_disks, "disk_holders", side_effect=lambda k: table.get(k, []))

    def test_serve_mappatura_solo_sulla_chiavetta_di_avvio(self):
        with self.holders({"sdb1": ["dm-0"]}), mock.patch.object(sd_disks, "whole_disk_mounted", return_value=False):
            self.assertTrue(sd_disks.needs_mapping(self.vol()))           # Ventoy: la partizione e' mappata
            self.assertFalse(sd_disks.needs_mapping(self.vol(boot=False)))  # altri dischi: mai
        with self.holders({}), mock.patch.object(sd_disks, "whole_disk_mounted", return_value=True):
            self.assertTrue(sd_disks.needs_mapping(self.vol()))           # ISO in modalita' immagine
        with self.holders({}), mock.patch.object(sd_disks, "whole_disk_mounted", return_value=False):
            self.assertFalse(sd_disks.needs_mapping(self.vol()))          # Rufus: partizione libera
        with self.holders({"sdb": ["md127"]}), mock.patch.object(sd_disks, "whole_disk_mounted", return_value=False):
            self.assertFalse(sd_disks.needs_mapping(self.vol()))          # membro di RAID: mai

    def test_usa_la_mappatura_di_ventoy_se_esiste(self):
        v = self.vol()
        with mock.patch.object(sd_disks, "_full_mapping_of", return_value="/dev/dm-1"), \
                mock.patch.object(sd_disks, "_loop_for", return_value=None), \
                mock.patch.object(sd_disks, "_dm_name", return_value="VentoyPart"), \
                mock.patch.object(sd_disks, "run") as run:
            dev, err = sd_disks.map_partition(v)
        self.assertEqual((dev, err, v.via), ("/dev/dm-1", "", "dm-esistente"))
        run.assert_not_called()
        with mock.patch.object(sd_disks, "run") as run:
            sd_disks.unmap_partition(v)        # la mappatura di Ventoy non si tocca
        run.assert_not_called()
        self.assertIsNone(v.mount_dev)

    def test_crea_mappatura_sulla_partizione_tenuta_da_ventoy(self):
        v = self.vol()
        calls = []

        def fake_run(cmd, **kw):
            calls.append(cmd)
            return sd_util.Result(0, "", "")
        sysfs = {"/sys/class/block/sdb1/start": "2048", "/sys/class/block/sdb1/size": "16709632"}
        made = set()
        real_exists = os.path.exists
        with self.holders({"sdb1": ["dm-0"]}), \
                mock.patch.object(sd_disks, "_full_mapping_of", return_value=None), \
                mock.patch.object(sd_disks, "_loop_for", return_value=None), \
                mock.patch.object(sd_disks, "read_sysfs", side_effect=lambda p: sysfs.get(p, "")), \
                mock.patch.object(sd_disks, "run", side_effect=fake_run), \
                mock.patch.object(sd_disks, "udev_settle", side_effect=lambda: made.add("/dev/mapper/salvadati-sdb1")), \
                mock.patch.object(sd_disks.os.path, "exists", side_effect=lambda p: p in made or real_exists(p)):
            dev, err = sd_disks.map_partition(v)
        self.assertEqual((dev, err, v.via), ("/dev/mapper/salvadati-sdb1", "", "dm"))
        self.assertEqual(calls[0], ["dmsetup", "create", "salvadati-sdb1", "--table", "0 16709632 linear /dev/sdb1 0"])

    def test_loop_se_il_disco_intero_e_montato(self):
        v = self.vol(kname="sdb4")
        sysfs = {"/sys/class/block/sdb4/start": "497664", "/sys/class/block/sdb4/size": "7890881"}
        with self.holders({}), \
                mock.patch.object(sd_disks, "_full_mapping_of", return_value=None), \
                mock.patch.object(sd_disks, "_loop_for", return_value=None), \
                mock.patch.object(sd_disks, "read_sysfs", side_effect=lambda p: sysfs.get(p, "")), \
                mock.patch.object(sd_disks, "run", return_value=sd_util.Result(0, "/dev/loop7\n", "")) as run:
            dev, err = sd_disks.map_partition(v)
        self.assertEqual((dev, v.via), ("/dev/loop7", "loop"))
        self.assertEqual(run.call_args_list[0][0][0], ["losetup", "--find", "--show", "--direct-io=on", "/dev/sdb4"])
        with mock.patch.object(sd_disks, "run") as run:
            sd_disks.unmap_partition(v)
        run.assert_called_once_with(["losetup", "-d", "/dev/loop7"], timeout=30)

    def test_modo_di_scrittura_della_chiavetta(self):
        disk = sd_disks.Disk({"kname": "sdb", "path": "/dev/sdb"})
        with mock.patch.object(sd_disks, "ventoy_disk_knames", return_value={"sdb"}):
            self.assertEqual(sd_disks._boot_mode(disk, "dm-0"), "ventoy")
        with mock.patch.object(sd_disks, "ventoy_disk_knames", return_value=set()):
            self.assertEqual(sd_disks._boot_mode(disk, "sdb"), "immagine")
            with mock.patch.object(sd_disks.os.path, "realpath",
                                   return_value="/sys/devices/pci0000:00/usb1/1-1/block/sdb/sdb1"):
                self.assertEqual(sd_disks._boot_mode(disk, "sdb1"), "file")
            self.assertEqual(sd_disks._boot_mode(disk, ""), "")

    def test_blkid_etichette_con_spazi(self):
        out = 'DEVNAME=/dev/sdb4\nLABEL=Copie\\ PC\nTYPE=exfat\n'
        with mock.patch.object(sd_disks, "run", return_value=sd_util.Result(0, out, "")):
            info = sd_disks.blkid("/dev/sdb4")
        self.assertEqual(info["LABEL"], "Copie PC")
        self.assertEqual(info["TYPE"], "exfat")

    def test_marcatore_ventoyignore_nella_copia(self):
        tmp = tempfile.mkdtemp()
        try:
            job = CopyJob([], tmp, "SalvaDati_PC_2026-11-17_0100", {"pc": "PC", "windows": [], "source_disks": [],
                                                                   "dest": "x"}, "exfat", markers=(".ventoyignore",))
            job.run()
            self.assertTrue(os.path.isfile(os.path.join(tmp, "SalvaDati_PC_2026-11-17_0100", ".ventoyignore")))
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
