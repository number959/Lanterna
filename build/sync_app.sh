#!/bin/bash
# Copia l'applicazione e i caratteri nella configurazione di live-build e nel chroot gia' costruito
set -e
ROOT=$(CDPATH='' cd "$(dirname "$0")/.." && pwd)
L=$ROOT/build/live
APP=$ROOT/app/salvadati
for dst in "$L/config/includes.chroot_after_packages/opt/salvadati" "$L/chroot/opt/salvadati"; do
    mkdir -p "$dst"
    rsync -a --delete --exclude __pycache__ --exclude '*.pyc' "$APP"/ "$dst"/
done
for dst in "$L/config/includes.chroot_after_packages/usr/local/share/fonts/salvadati" "$L/chroot/usr/local/share/fonts/salvadati"; do
    mkdir -p "$dst"
    rsync -a --delete "$ROOT/brand/fonts/InterSD-Regular.ttf" "$ROOT/brand/fonts/InterSD-Bold.ttf" \
        "$ROOT/brand/fonts/SairaSD-Regular.ttf" "$ROOT/brand/fonts/SairaSD-Bold.ttf" \
        "$ROOT/brand/fonts/OFL-Inter.txt" "$ROOT/brand/fonts/OFL-Saira.txt" "$dst"/
done
chroot "$L/chroot" fc-cache -f >/dev/null 2>&1 || echo "fc-cache nel chroot non riuscito"
chroot "$L/chroot" fc-list | grep -c "SD" || true
