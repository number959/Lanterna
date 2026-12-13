#!/bin/bash
# demo GUI sul sistema host (python3.12 + Xvfb), risoluzione con RES=WxH
RES=${RES:-1920x1080}
[ -f /tmp/gui.pid ] && kill $(cat /tmp/gui.pid) 2>/dev/null; sleep 0.3
pkill -f "Xvfb :99" 2>/dev/null; sleep 0.3
Xvfb :99 -screen 0 ${RES}x24 -nolisten tcp >/tmp/xvfb.log 2>&1 &
sleep 1.2
rm -rf /tmp/demo-dest; mkdir -p /tmp/demo-dest
DISPLAY=:99 LANG=it_IT.UTF-8 /usr/bin/python3.12 -X utf8 /home/claude/tests/demo_model.py /home/claude/app/salvadati /home/claude/vm/fakeC /tmp/demo-dest "$@" > /tmp/gui.log 2>&1 &
echo $! > /tmp/gui.pid
sleep ${WAIT:-4}
