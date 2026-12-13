#!/usr/bin/env python3
"""Esegue un comando nella shell di debug della VM (porta seriale) e ne stampa l'output.
  ser.py 'comando' [timeout_s]"""
import os
import re
import socket
import sys
import time

SOCK = os.environ.get("VMSER", "/tmp/vm-serial.sock")
cmd = sys.argv[1]
timeout = float(sys.argv[2]) if len(sys.argv) > 2 else 60
marker = "__FINE_%d__" % int(time.time() * 1000)
s = socket.socket(socket.AF_UNIX)
s.connect(SOCK)
s.settimeout(0.5)


def drain(t=0.6):
    buf = b""
    end = time.time() + t
    while time.time() < end:
        try:
            d = s.recv(65536)
            if not d:
                break
            buf += d
        except socket.timeout:
            pass
    return buf


drain(0.4)
s.sendall(b"\n")
drain(0.6)
s.sendall(b"bind 'set enable-bracketed-paste off' 2>/dev/null; stty -echo cols 250 2>/dev/null; export TERM=dumb PAGER=cat SYSTEMD_PAGER=cat SYSTEMD_COLORS=0 PS1='# '\n")
drain(0.8)
full = "( %s ) > /tmp/.ser.out 2>&1; R=$?; cat /tmp/.ser.out; echo %s rc=$R\n" % (cmd, marker)
s.sendall(full.encode())
out = b""
end = time.time() + timeout
while time.time() < end:
    try:
        d = s.recv(65536)
        if d:
            out += d
            if (marker + " rc=").encode() in out and out.rstrip().endswith(b"#") or re.search((marker + r" rc=\d+").encode(), out):
                time.sleep(0.2)
                out += drain(0.3)
                break
    except socket.timeout:
        pass
text = out.decode("utf-8", "replace").replace("\r", "")
# togli l'eco del comando
lines = text.split("\n")
res = []
started = False
for ln in lines:
    if not started:
        if marker in ln and "echo" in ln:
            started = True
        continue
    res.append(ln)
if not started:
    res = lines
txt = "\n".join(res)
txt = re.sub(r"\x1b\][^\x07\x1b]*(\x07|\x1b\\\\)?", "", txt)
txt = re.sub(r"\x1b\[[0-9;?!]*[A-Za-z]", "", txt)
print(txt.split(marker)[0].rstrip())
m = re.search(marker + r" rc=(\d+)", txt)
sys.exit(int(m.group(1)) if m else 99)
