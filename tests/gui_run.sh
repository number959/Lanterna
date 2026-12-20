#!/bin/bash
# avvia la demo GUI nel chroot su Xvfb :99 ; argomenti extra passati alla demo
ROOT=$(CDPATH='' cd "$(dirname "$0")/.." && pwd)
C=$ROOT/build/live/chroot
[ -f /tmp/gui.pid ] && kill $(cat /tmp/gui.pid) 2>/dev/null; sleep 0.5
cp -r "$ROOT"/app/salvadati/* "$C/tmp/t/app/"; cp "$ROOT"/tests/*.py "$C/tmp/t/"
rm -rf "$C/tmp/t/demo-dest"
mountpoint -q "$C/tmp/.X11-unix" || mount --bind /tmp/.X11-unix "$C/tmp/.X11-unix"
chroot "$C" env DISPLAY=:99 LANG=it_IT.UTF-8 python3 -X utf8 /tmp/t/demo_model.py /tmp/t/app /tmp/t/fakeC /tmp/t/demo-dest "$@" > /tmp/gui.log 2>&1 &
echo $! > /tmp/gui.pid
sleep 5
