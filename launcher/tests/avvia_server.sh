#!/bin/bash
# avvia STARNET.exe con mono sulla penna di prova; uso: avvia_server.sh <radice> <porta> [altre opzioni]
R="$1"; P="$2"; shift 2
ROOT=$(CDPATH='' cd "$(dirname "$0")/../.." && pwd)
pkill -f "^mono .*STARNET.exe --radice $R" 2>/dev/null   # solo il server: non la shell che chiama
sleep 0.3
nohup mono "$ROOT/launcher/build/STARNET.exe" --radice "$R" --senza-browser --porta "$P" --token 0123456789abcdef0123456789abcdef --attesa 3600 --prima-attesa 3600 --prova-avvio /tmp/avvii.log "$@" > /tmp/server-$P.log 2>&1 &
for i in $(seq 1 50); do grep -q "^URL " /tmp/server-$P.log 2>/dev/null && break; sleep 0.2; done
grep "^URL " /tmp/server-$P.log
