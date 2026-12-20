#!/usr/bin/env python3
"""SalvaDati da riga di comando (diagnostica e test).

  salvadati-cli rileva                     mostra Windows, utenti, voci e destinazioni
  salvadati-cli analizza                   calcola le dimensioni delle voci preselezionate
  salvadati-cli sblocca sda3 CHIAVE        sblocca una partizione BitLocker
  salvadati-cli copia sdc1 [--tutto] [--verifica] [--voci CHIAVE,...]
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from sd_copy import CopyJob, backup_folder_name  # noqa: E402
from sd_model import Model, build_plan, plan_meta  # noqa: E402
from sd_tree import scan_item  # noqa: E402
from sd_util import fmt_int, fmt_size, setup_logging  # noqa: E402


def show(snap):
    for inst in snap.installs:
        print("== %s  [PC %s, %s:, partizione %s, driver %s]" % (inst.label, inst.computer_name, inst.letter,
                                                                 inst.vol.kname, inst.vol.mnt_driver))
        for n in inst.notes:
            print("   nota: " + n)
        for u in inst.users + ([inst.public] if inst.public else []):
            print("   -- utente %s" % u.display)
            for it in u.items:
                st = "%s, %s file" % (fmt_size(it.bytes), fmt_int(it.files)) if it.scan_state == "done" else it.scan_state
                print("      [%s] %-45s %-22s %s" % ("x" if it.default_checked and it.available else " ",
                                                    it.label, st, it.note))
                print("            chiave: %s" % it.key)
                for p in it.parts:
                    print("            %s -> %s" % (p.win, p.dst))
        if inst.root_item:
            print("   [ ] %s  (%s)  chiave: %s" % (inst.root_item.label, inst.root_item.note, inst.root_item.key))
    for it in snap.partition_items:
        print("== [ ] %s  usati %s  chiave: %s" % (it.label, fmt_size(it.estimate or 0), it.key))
    for v in snap.locked:
        info = v.bitlocker_info or {}
        print("== BitLocker bloccato: %s %s (%s) protezioni: %s" % (v.kname, v.describe(), info.get("description", ""),
                                                                   "; ".join(info.get("protections", []))))
    for d in snap.disks:
        if d.is_boot:
            print("== chiavetta di avvio: %s %s  modo: %s%s" % (
                d.kname, d.describe(), d.boot_mode or "sconosciuto",
                ("  spazio non usato: %s (comando: prepara)" % fmt_size(d.free_tail)) if d.free_tail else ""))
    print("== destinazioni:")
    for v in snap.dests:
        print("   %s  %s  %s  libero %s%s" % (v.kname, v.disk.describe(), v.describe(), fmt_size(v.free or 0),
                                             ("  [chiavetta di avvio%s]" % (", via " + v.via if v.via else ""))
                                             if v.disk.is_boot else ""))
    for h in snap.hints:
        print("!! " + h)


def main():
    ap = argparse.ArgumentParser(prog="salvadati-cli")
    ap.add_argument("comando", choices=["rileva", "analizza", "sblocca", "copia", "prepara"])
    ap.add_argument("args", nargs="*")
    ap.add_argument("--tutto", action="store_true", help="copia tutte le voci disponibili")
    ap.add_argument("--voci", default="", help="chiavi delle voci separate da virgola")
    ap.add_argument("--verifica", action="store_true")
    ap.add_argument("--log", default=None)
    a = ap.parse_args()
    setup_logging(a.log)
    m = Model()
    snap = m.refresh()
    if a.comando == "rileva":
        show(snap)
        return 0
    if a.comando == "sblocca":
        vol = next((v for v in snap.locked if v.kname == a.args[0]), None)
        if not vol:
            print("volume BitLocker %s non trovato" % a.args[0])
            return 2
        dev, err = m.unlock(vol, a.args[1] if len(a.args) > 1 else None)
        print("sbloccato: %s" % dev if dev else "errore: %s" % err)
        show(m.refresh())
        return 0 if dev else 1
    if a.comando == "prepara":
        disk = snap.boot_prepare
        if disk is None:
            print("nessuno spazio da preparare sulla chiavetta di avvio")
            return 2
        path, err = m.create_boot_space(disk)
        print("partizione dati creata: %s" % path if path else "errore: %s" % err)
        show(m.refresh())
        return 0 if path else 1
    items = [it for it in snap.all_items() if it.available]
    if a.voci:
        keys = set(a.voci.split(","))
        items = [it for it in items if it.key in keys]
    elif not a.tutto:
        items = [it for it in items if it.default_checked]
    if a.comando == "analizza":
        for it in items:
            scan_item(it)
            print("%-60s %10s %8s file  online:%d  >4GB:%d  errori:%d" % (
                (getattr(it, "owner_label", "") + " / " + it.label)[:60], fmt_size(it.bytes), fmt_int(it.files),
                it.online_files, it.big_files, it.errors))
        return 0
    dest = next((v for v in snap.dests if v.kname == a.args[0]), None)
    if not dest:
        print("destinazione %s non disponibile" % a.args[0])
        return 2
    ok, msg, code = m.prepare_destination(dest)
    if not ok:
        print("destinazione non montabile: %s (%s)" % (msg, code))
        return 2
    meta = plan_meta(items, dest, snap)
    job = CopyJob(build_plan(items), dest.mnt, backup_folder_name(meta["pc"], dest.mnt), meta, dest.fstype, verify=a.verifica,
                  markers=(".ventoyignore",) if dest.disk.boot_mode == "ventoy" else ())
    job.start()
    while not job.done_event.wait(2):
        tot = job.verify_total if job.phase == "verifica" else job.total_bytes
        done = job.verify_done if job.phase == "verifica" else job.done_bytes
        pct = 100.0 * done / tot if tot else 0
        print("[%s] %5.1f%%  %s / %s  file %s  %s" % (job.phase, pct, fmt_size(done), fmt_size(tot),
                                                     fmt_int(job.done_files), job.current[-60:]), flush=True)
    print("ESITO: %s %s" % (job.result, job.fatal_msg))
    print("cartella: %s" % job.backup_dir)
    if not m.release_destination(dest):
        print("ATTENZIONE: il disco di destinazione e' ancora in uso: non scollegarlo.")
    return 0 if job.result in ("ok", "warn") else 1


if __name__ == "__main__":
    sys.exit(main())
