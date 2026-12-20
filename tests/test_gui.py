#!/usr/bin/env python3
"""Test dell'interfaccia grafica di SalvaDati (Tkinter, su display virtuale Xvfb) con un PC finto.
Uso:  DISPLAY=:99 python3 -m unittest -v test_gui"""
import os
import shutil
import subprocess
import sys
import tempfile
import time
import tkinter as tk
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import fakes  # noqa: E402  (aggiunge l'app al percorso)
import sd_copy  # noqa: E402
import sd_gui  # noqa: E402
import sd_util  # noqa: E402

sd_util.setup_logging(os.path.join(tempfile.gettempdir(), "sd-guitest.log"))
MINIMAL_HIVE = os.environ.get("SD_HIVE", os.path.join(ROOT, "testdata", "minimal.hive"))
_FAKE = None


def fake_windows():
    global _FAKE
    if _FAKE is None:
        d = tempfile.mkdtemp(prefix="sd-guifake-")
        subprocess.run([sys.executable, os.path.join(HERE, "mkfake.py"), MINIMAL_HIVE, os.path.join(d, "C")],
                       check=True, stdout=subprocess.DEVNULL)
        os.makedirs(os.path.join(d, "D", "Archivio"))
        with open(os.path.join(d, "D", "Archivio", "fattura.pdf"), "wb") as f:
            f.write(b"%PDF fattura")
        _FAKE = d
    return _FAKE


class GuiCase(unittest.TestCase):
    W, H = 1280, 800
    model_kw = {}

    def setUp(self):
        sd_gui.App.TEST_NO_MODAL = True
        self.base = fake_windows()
        self.dest = tempfile.mkdtemp(prefix="sd-guidest-")
        self.stick = tempfile.mkdtemp(prefix="sd-guistick-")
        self.asked = []
        self.answers = []
        self.root = tk.Tk(className="SalvaDati")
        self.root.geometry("%dx%d+0+0" % (self.W, self.H))
        kw = dict(self.model_kw)
        self.model = fakes.DemoModel(os.path.join(self.base, "C"), self.dest, fake_d=os.path.join(self.base, "D"),
                                     stick_dir=self.stick, **kw)
        self.app = sd_gui.App(self.root, model=self.model, demo=True)
        self.app.ask = self.fake_ask
        self.wait(lambda: self.app.snap is not None and self.app.row_item, 20)
        self.wait(lambda: all(i.scan_state == "done" for i in self.app.selected_items()), 20)
        self.pump(0.6)

    def tearDown(self):
        try:
            if self.app.job and not self.app.job.done_event.is_set():
                self.app.job.request_cancel()
                self.app.job.done_event.wait(10)
            for a in self.root.tk.call("after", "info"):
                self.root.after_cancel(a)
            self.root.destroy()
        except tk.TclError:
            pass
        shutil.rmtree(self.dest, ignore_errors=True)
        shutil.rmtree(self.stick, ignore_errors=True)

    # --- utilita'
    def fake_ask(self, title, message, buttons):
        self.asked.append((title, message, buttons))
        return self.answers.pop(0) if self.answers else buttons[-1]

    def pump(self, secs):
        end = time.time() + secs
        while time.time() < end:
            self.root.update()
            time.sleep(0.02)

    def wait(self, cond, timeout=15):
        end = time.time() + timeout
        while time.time() < end:
            self.root.update()
            if cond():
                return True
            time.sleep(0.03)
        self.fail("condizione non raggiunta entro %s s" % timeout)

    def item_row(self, label, owner=None, which=0):
        rows = [iid for iid, it in self.app.row_item.items()
                if it.label == label and (owner is None or getattr(it, "owner_label", "").startswith(owner))]
        return rows[which]

    def texts(self, widget):
        out = []
        for w in widget.winfo_children():
            try:
                t = w.cget("text")
                if t:
                    out.append(str(t))
            except tk.TclError:
                pass
            out.extend(self.texts(w))
        return out


class TestGuiAvvio(GuiCase):
    def test_elenco_popolato(self):
        a = self.app
        labels = [it.label for it in a.row_item.values()]
        self.assertIn("Documenti", labels)
        self.assertIn("Preferiti dei browser", labels)
        groups = [a.tree.item(g, "text").strip() for g in a.row_group if g.startswith("g")]
        self.assertTrue(any("Windows 11 Pro" in g and "PC-RECEPTION" in g for g in groups))
        self.assertTrue(any("Windows.old" in g for g in groups))
        self.assertTrue(any("Altre partizioni" in g for g in groups))

    def test_preselezioni(self):
        a = self.app
        for iid, it in a.row_item.items():
            inst = getattr(it, "install", None)
            if it.kind in ("partition", "root") or (inst is not None and inst.is_old):
                self.assertFalse(a.is_checked(it), it.label)
            elif it.available:
                self.assertTrue(a.is_checked(it), it.label)

    def test_destinazione_predefinita_la_chiavetta(self):
        # la copia va di norma sulla stessa chiavetta da cui e' partito SalvaDati (qui Ventoy)
        a = self.app
        self.assertEqual(a.current_dest().kname, "sdc1")
        self.assertEqual(len(a.dcards), 2)
        self.assertEqual(a.dcards[0].vol.kname, "sdc1")
        self.assertIn("questa chiavetta (Ventoy)", a.dcards[0].tag.cget("text"))

    def test_riepilogo_e_pulsante_avvio(self):
        a = self.app
        self.assertIn("Da copiare:", a.summary.cget("text"))
        self.assertIn("file)", a.summary.cget("text"))
        self.assertIn("SanDisk Ultra Fit", a.summary2.cget("text"))
        self.assertFalse(a.btn_start.instate(["disabled"]))

    def test_dettagli_della_riga(self):
        a = self.app
        iid = self.item_row("Documenti", "mario.rossi")
        a.tree.selection_set(iid)
        a.on_tree_select()
        self.assertIn("C:\\Users\\mario.rossi\\OneDrive - Studio Esempio\\Documenti", a.detail_text.cget("text"))
        self.assertIn("Documenti", a.detail_title.cget("text"))

    def test_icone_per_tipo_di_cartella(self):
        kinds = {it.icon for it in self.app.row_item.values()}
        self.assertTrue({"desktop", "documents", "downloads", "pictures", "videos", "music", "onedrive",
                         "browser", "mail", "notes", "root", "partition"} <= kinds, kinds)


class TestGuiSelezione(GuiCase):
    def test_clic_su_voce(self):
        a = self.app
        iid = self.item_row("Download", "mario.rossi")
        it = a.row_item[iid]
        a.toggle_row(iid)
        self.assertFalse(a.is_checked(it))
        a.toggle_row(iid)
        self.assertTrue(a.is_checked(it))

    def test_clic_su_utente_e_stato_misto(self):
        a = self.app
        uid = next(g for g in a.row_group if a._group_user.get(g) is not None and a._group_user[g].name == "AnnaBianchi")
        a.toggle_row(uid)
        self.assertTrue(all(not a.is_checked(i) for i in a.group_items(uid)))
        first = a.row_group[uid][0]
        a.toggle_row(first)
        a.update_rows(force=True)
        self.assertEqual(a.shown[uid][0], "tri")

    def test_tutto_e_nulla(self):
        a = self.app
        a.set_all(False)
        self.assertEqual(a.selected_items(), [])
        self.assertTrue(a.btn_start.instate(["disabled"]))
        a.set_all(True)
        self.assertTrue(all(not a.is_checked(i) for i in a.row_item.values() if i.kind == "partition"))
        self.assertGreater(len(a.selected_items()), 10)

    def test_scelta_destinazione(self):
        a = self.app
        wd = next(c for c in a.dcards if c.vol.kname == "sdb1")
        wd.f.event_generate("<Button-1>", x=5, y=5)
        self.pump(0.2)
        self.assertEqual(a.current_dest().kname, "sdb1")
        self.assertEqual(str(wd.radio.cget("image")), str(a.img["r_on"]))
        self.assertIn("WD Elements", a.summary2.cget("text"))

    def test_zoom_mantiene_le_scelte(self):
        a = self.app
        iid = self.item_row("Immagini", "mario.rossi")
        key = a.row_item[iid].key
        a.toggle_row(iid)
        a.zoom(1.1)
        self.pump(0.3)
        it = next(i for i in a.row_item.values() if i.key == key)
        self.assertFalse(a.is_checked(it))
        self.assertTrue(a.btn_start.winfo_exists())


class TestGuiCopia(GuiCase):
    def finished_text(self):
        self.wait(lambda: self.app.job is not None and self.app.job.done_event.is_set(), 60)
        self.pump(1.0)
        return " ".join(self.texts(self.app.progress_frame))

    def test_copia_completa_sulla_chiavetta_ventoy(self):
        a = self.app
        a.start_copy()
        txt = self.finished_text()
        self.assertIn("Copia completata", txt)
        self.assertIn(a.job.result, ("ok", "warn"))
        folder = os.path.join(self.stick, a.job.folder_name)
        self.assertTrue(os.path.isfile(os.path.join(folder, "mario.rossi", "Documenti", "contratto.pdf")))
        self.assertTrue(os.path.isfile(os.path.join(folder, sd_copy.REPORT)))
        # Ventoy non deve elencare nel suo menu le eventuali ISO finite nella copia
        self.assertTrue(os.path.isfile(os.path.join(folder, ".ventoyignore")))
        self.assertEqual(self.model.prepared, ["sdc1"])
        self.assertEqual(os.listdir(self.dest), [])
        # chiavetta di avvio: niente "rimozione sicura", si spegne il PC e poi la si toglie
        self.assertIsNone(a.btn_eject)
        self.assertIn("stessa chiavetta di SalvaDati", txt)
        self.assertIn("Sulla chiavetta SanDisk Ultra Fit", txt)

    def test_copia_su_disco_esterno(self):
        a = self.app
        a.select_dest(next(c.vol for c in a.dcards if c.vol.kname == "sdb1"))
        a.start_copy()
        txt = self.finished_text()
        self.assertIn("Copia completata", txt)
        folder = os.path.join(self.dest, a.job.folder_name)
        self.assertTrue(os.path.isfile(os.path.join(folder, "mario.rossi", "Documenti", "contratto.pdf")))
        self.assertFalse(os.path.exists(os.path.join(folder, ".ventoyignore")))
        self.assertEqual(self.model.prepared, ["sdb1"])
        self.assertIsNotNone(a.btn_eject)
        a.eject()
        self.assertEqual(self.model.released, ["sdb1"])
        self.assertIn("Ora puoi scollegare", a.eject_msg.cget("text"))

    def test_sgancio_con_disco_ancora_in_uso(self):
        a = self.app
        a.select_dest(next(c.vol for c in a.dcards if c.vol.kname == "sdb1"))
        a.start_copy()
        self.assertIn("Copia completata", self.finished_text())
        self.model.release_results = [False]
        a.eject()
        self.assertIn("ancora in uso", a.eject_msg.cget("text"))
        self.assertNotIn("disabled", a.btn_eject.state())
        a.eject()
        self.assertIn("Ora puoi scollegare", a.eject_msg.cget("text"))
        self.assertIn("disabled", a.btn_eject.state())
        self.assertEqual(self.model.released, ["sdb1", "sdb1"])

    def test_ripresa_proposta_e_usata(self):
        a = self.app
        a.start_copy()
        self.finished_text()
        first = a.job.folder_name
        a.new_copy()
        self.wait(lambda: not a.refreshing and a.row_item, 20)
        self.pump(0.5)
        self.answers = ["Riprendi"]
        a.start_copy()
        self.finished_text()
        self.assertTrue(any(t[0] == "Copia gia' presente" for t in self.asked))
        self.assertEqual(a.job.folder_name, first)
        self.assertGreater(a.job.existing_files, 0)
        self.assertEqual(a.job.copied_files, 0)

    def test_interruzione(self):
        a = self.app
        orig = sd_copy.CopyJob._copy_file

        def slow(job, *args, **kw):
            time.sleep(0.4)
            return orig(job, *args, **kw)
        sd_copy.CopyJob._copy_file = slow
        try:
            a.start_copy()
            self.pump(1.0)
            self.answers = ["Interrompi la copia"]
            a.cancel_copy()
            txt = self.finished_text()
        finally:
            sd_copy.CopyJob._copy_file = orig
        self.assertEqual(a.job.result, "cancelled")
        self.assertIn("Copia interrotta", txt)
        self.assertIn("Riprendi", txt)

    def test_avanzamento_per_voce(self):
        a = self.app
        a.start_copy()
        self.wait(lambda: a.progress_frame is not None, 5)
        self.assertEqual(len(a.p_rows), len(a.job.plan))
        self.finished_text()


class TestGuiSpazio(GuiCase):
    model_kw = {"dest_free": 1000}

    def test_spazio_insufficiente_blocca(self):
        a = self.app
        self.assertIn("SPAZIO INSUFFICIENTE", a.summary2.cget("text"))
        a.start_copy()
        self.assertEqual(self.asked[0][0], "Spazio insufficiente")
        self.assertIsNone(a.job)


class TestGuiFat32(GuiCase):
    model_kw = {"boot": "file"}     # chiavetta scritta con Rufus in modalita' ISO: FAT32

    def setUp(self):
        base = fake_windows()
        self.big = os.path.join(base, "C", "Users", "AnnaBianchi", "Documents", "macchina.vhdx")
        with open(self.big, "wb") as f:
            f.truncate(5 * 1024 ** 3)
        super().setUp()

    def tearDown(self):
        super().tearDown()
        os.unlink(self.big)

    def test_avviso_fat32(self):
        a = self.app
        self.answers = ["Annulla"]
        a.start_copy()
        self.assertEqual(self.asked[0][0], "Disco FAT32")
        self.assertIsNone(a.job)


class TestGuiSenzaDestinazione(GuiCase):
    model_kw = {"nodest": True}

    def test_invito_a_collegare_un_disco(self):
        a = self.app
        self.assertIn("Collega un disco esterno USB", " ".join(self.texts(a.dlist)))
        self.assertTrue(a.btn_start.instate(["disabled"]))
        self.assertIn("scegli il disco", a.summary2.cget("text"))


class TestGuiChiavettaImmagine(GuiCase):
    model_kw = {"boot": "immagine", "usb_disk": False}

    def test_prepara_lo_spazio_della_chiavetta(self):
        a = self.app
        self.assertIn("Prepara la chiavetta per la copia", " ".join(self.texts(a.dlist)))
        self.assertIsNone(a.current_dest())
        self.assertTrue(a.btn_start.instate(["disabled"]))
        self.answers = ["Prepara"]
        a.prepare_boot_space(self.model.snapshot.boot_prepare)
        self.wait(lambda: a.current_dest() is not None, 15)
        self.assertEqual(self.model.create_calls, 1)
        self.assertEqual(a.current_dest().kname, "sdc4")
        self.assertNotIn("Prepara la chiavetta per la copia", " ".join(self.texts(a.dlist)))
        self.assertFalse(a.btn_start.instate(["disabled"]))

    def test_annulla_non_tocca_la_chiavetta(self):
        a = self.app
        self.answers = ["Annulla"]
        a.prepare_boot_space(self.model.snapshot.boot_prepare)
        self.pump(0.5)
        self.assertEqual(self.model.create_calls, 0)


class TestGuiSoloDiscoEsterno(GuiCase):
    model_kw = {"boot": None}

    def test_disco_esterno_predefinito(self):
        a = self.app
        self.assertEqual(a.current_dest().kname, "sdb1")
        self.assertEqual(len(a.dcards), 1)


class TestGuiBitLocker(GuiCase):
    model_kw = {"bitlocker": True}

    def test_riga_bitlocker_e_avviso_smart(self):
        a = self.app
        self.assertEqual(len(a.row_locked), 1)
        self.wait(lambda: any("ATTENZIONE" in t for t in self.texts(a.hints)), 10)

    def test_finestra_sblocco_validazione(self):
        a = self.app
        vol = list(a.row_locked.values())[0]
        d = sd_gui.UnlockDialog(a, vol)
        d.var.set("235818357951253979013365241120245575342914591911")
        d.do()
        self.assertIn("gruppo 8", d.err.cget("text"))
        self.assertEqual(self.model.unlock_calls, [])
        d.var.set("235818 357951 253979 013365 241120 245575 342914 591910")
        self.assertIn("48 cifre su 48", d.count.cget("text"))
        d.do()
        self.wait(lambda: "non corretta" in str(d.err.cget("text")), 10)
        self.assertEqual(len(self.model.unlock_calls), 1)
        d.close()

    def test_finestra_sblocco_messaggio_lungo(self):
        a = self.app
        d = sd_gui.UnlockDialog(a, list(a.row_locked.values())[0])
        d.win.update()
        h = d.win.winfo_height()
        d.done(None, "Password non corretta. " * 8)
        d.win.update()
        self.assertGreater(d.win.winfo_height(), h)
        self.assertGreaterEqual(d.win.winfo_height(), d.win.winfo_reqheight())
        d.close()


class TestGuiSchermoPiccolo(GuiCase):
    W, H = 1024, 768

    def test_pulsante_avvio_sempre_visibile(self):
        a = self.app
        self.pump(0.5)
        self.assertTrue(a.btn_start.winfo_ismapped())
        y = a.btn_start.winfo_rooty() - self.root.winfo_rooty() + a.btn_start.winfo_height()
        self.assertLessEqual(y, self.root.winfo_height())


class TestGuiComandi(GuiCase):
    def test_aiuto_e_informazioni(self):
        a = self.app
        a.show_help()
        self.assertEqual(self.asked[-1][0], "Come si usa SalvaDati")
        d = sd_gui.AboutDialog(a)
        self.assertIn("SalvaDati", " ".join(self.texts(d.win)))
        d.close()

    def test_spegnimento_chiede_conferma(self):
        a = self.app
        self.answers = ["No"]
        a.power("poweroff")
        self.assertFalse(hasattr(a, "last_power"))
        self.answers = ["Si'"]
        a.power("poweroff")
        self.assertEqual(a.last_power, "poweroff")

    def test_marchio_starnet_caricato(self):
        a = self.app
        self.assertIsNotNone(a.brand_mark)
        self.assertIsNotNone(a.brand_word)
        self.assertIsNotNone(a.brand_icon)
        # e' il marchio del software STARNET Polaris (componente brand-mark): esagono con la stella
        with open(os.path.join(sd_gui.IMG_DIR, "starnet-mark.svg")) as fh:
            svg = fh.read()
        self.assertIn("M625.5,163.14", svg)
        self.assertIn("#022d62", svg)
        self.assertIn("#00b9fe", svg)
        # sulla testata scura e' bianco, come nel tema scuro di Polaris
        m = a.brand_mark
        opachi = [m.get(x, y) for y in range(0, m.height(), 2) for x in range(0, m.width(), 2)
                  if not m.transparency_get(x, y)]
        self.assertGreater(len(opachi), 20)
        self.assertTrue(all(min(p) >= 235 for p in opachi), opachi[:5])
        # numeri dei passi negli esagoni e pulsante di avvio con il suo numero
        self.assertIsNotNone(a.step_img["1"])
        self.assertIsNotNone(a.step_img["2"])
        self.assertTrue(str(a.btn_start.cget("image")))
        self.assertIn("Avvia la copia", a.btn_start.cget("text"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
