#!/usr/bin/env python3
"""Copia file nella VM attraverso la console seriale (base64).
  push.py FILE_LOCALE PERCORSO_NELLA_VM [FILE_LOCALE PERCORSO ...]"""
import base64
import os
import socket
import sys
import time

s = socket.socket(socket.AF_UNIX)
s.connect(os.environ.get("VMSER", "/tmp/vm-serial.sock"))
s.settimeout(0.3)


def drain(t=0.3):
    b = b""
    end = time.time() + t
    while time.time() < end:
        try:
            d = s.recv(65536)
            if d:
                b += d
        except socket.timeout:
            pass
    return b


drain()
s.sendall(b"stty -echo; PS1='# '\n")
drain(0.5)
args = sys.argv[1:]
for local, remote in zip(args[0::2], args[1::2]):
    data = base64.b64encode(open(local, "rb").read()).decode()
    s.sendall(("rm -f /tmp/.push.b64\n").encode())
    drain(0.2)
    for i in range(0, len(data), 3000):
        s.sendall(("printf '%%s' '%s' >> /tmp/.push.b64\n" % data[i:i + 3000]).encode())
        drain(0.05)
    s.sendall(("base64 -d /tmp/.push.b64 > '%s' && echo PUSH_OK_%d\n" % (remote, len(data))).encode())
    out = drain(2.0)
    ok = ("PUSH_OK_%d" % len(data)).encode() in out
    print("%s -> %s %s" % (local, remote, "OK" if ok else "??"))
