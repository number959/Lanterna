#!/usr/bin/env python3
"""Piccolo client QMP per pilotare la VM di prova.
  qmp.py SOCK shot FILE.png
  qmp.py SOCK click X Y [W H]        (coordinate in pixel dello schermo W x H)
  qmp.py SOCK dclick X Y [W H]
  qmp.py SOCK key QCODE [QCODE...]   (es. ret, esc, tab, ctrl-a = "ctrl a")
  qmp.py SOCK type "testo"
  qmp.py SOCK quit"""
import json
import os
import socket
import subprocess
import sys
import time


class QMP:
    def __init__(self, path):
        self.s = socket.socket(socket.AF_UNIX)
        self.s.connect(path)
        self.f = self.s.makefile("rwb")
        self.f.readline()
        self.cmd("qmp_capabilities")

    def cmd(self, name, **args):
        msg = {"execute": name}
        if args:
            msg["arguments"] = args
        self.f.write(json.dumps(msg).encode() + b"\n")
        self.f.flush()
        while True:
            line = json.loads(self.f.readline())
            if "return" in line or "error" in line:
                return line

    def events(self, evs):
        return self.cmd("input-send-event", events=evs)


def abs_move(q, x, y, w, h):
    q.events([{"type": "abs", "data": {"axis": "x", "value": int(x * 32767 / (w - 1))}},
              {"type": "abs", "data": {"axis": "y", "value": int(y * 32767 / (h - 1))}}])


def click(q, x, y, w, h, n=1):
    abs_move(q, x, y, w, h)
    time.sleep(0.15)
    for _ in range(n):
        q.events([{"type": "btn", "data": {"down": True, "button": "left"}}])
        time.sleep(0.08)
        q.events([{"type": "btn", "data": {"down": False, "button": "left"}}])
        time.sleep(0.12)


KEYMAP = {" ": "spc", "-": "minus", ".": "dot", "/": "slash", "\n": "ret", ",": "comma"}
# tastiera italiana (layout "it" della VM): carattere -> tasti (qcode)
IT = {" ": ["spc"], "\n": ["ret"], ",": ["comma"], ";": ["shift", "comma"], ".": ["dot"], ":": ["shift", "dot"],
      "-": ["slash"], "_": ["shift", "slash"], "/": ["shift", "7"], "|": ["shift", "grave_accent"],
      "\\": ["grave_accent"], "=": ["shift", "0"], "<": ["less"], ">": ["shift", "less"], '"': ["shift", "2"],
      "'": ["minus"], "?": ["shift", "minus"], "*": ["shift", "bracket_right"], "+": ["bracket_right"],
      "(": ["shift", "8"], ")": ["shift", "9"], "$": ["shift", "4"], "&": ["shift", "6"], "!": ["shift", "1"],
      "%": ["shift", "5"], "@": ["alt_r", "semicolon"], "#": ["alt_r", "apostrophe"],
      "[": ["alt_r", "bracket_left"], "]": ["alt_r", "bracket_right"],
      "{": ["shift", "alt_r", "bracket_left"], "}": ["shift", "alt_r", "bracket_right"]}


def key(q, codes):
    evs = [{"type": "key", "data": {"down": True, "key": {"type": "qcode", "data": c}}} for c in codes]
    q.events(evs)
    time.sleep(0.05)
    q.events([{"type": "key", "data": {"down": False, "key": {"type": "qcode", "data": c}}} for c in reversed(codes)])
    time.sleep(0.05)


def main():
    q = QMP(sys.argv[1])
    op = sys.argv[2]
    a = sys.argv[3:]
    if op == "shot":
        tmp = "/tmp/qmp-shot.ppm"
        if os.path.exists(tmp):
            os.unlink(tmp)
        q.cmd("screendump", filename=tmp)
        for _ in range(50):
            if os.path.exists(tmp) and os.path.getsize(tmp) > 0:
                break
            time.sleep(0.1)
        time.sleep(0.3)
        extra = ["-resize", a[1]] if len(a) > 1 else []
        subprocess.run(["convert", tmp] + extra + [a[0]], check=True)
    elif op in ("click", "dclick"):
        x, y = int(a[0]), int(a[1])
        w, h = (int(a[2]), int(a[3])) if len(a) > 3 else (1366, 768)
        click(q, x, y, w, h, 2 if op == "dclick" else 1)
    elif op == "key":
        key(q, a)
    elif op == "type":
        for ch in a[0]:
            if ch.isdigit() or ch.isalpha():
                codes = (["shift"] if ch.isupper() else []) + [ch.lower()]
            else:
                codes = [KEYMAP[ch]]
            key(q, codes)
    elif op == "typeit":
        for ch in a[0]:
            if ch.isdigit() or ("a" <= ch.lower() <= "z"):
                codes = (["shift"] if ch.isupper() else []) + [ch.lower()]
            else:
                codes = IT[ch]
            key(q, codes)
    elif op == "quit":
        q.cmd("quit")
    else:
        print(q.cmd(op))


if __name__ == "__main__":
    main()
