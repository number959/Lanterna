#!/bin/bash
# Prepara un'immagine disco con la struttura di una chiavetta Ventoy (MBR, partizione 1 exFAT "Ventoy",
# partizione 2 VTOYEFI da 32 MB), usando i file del rilascio ufficiale (boot.img, core.img, ventoy.disk.img)
# e solo strumenti di sistema: lo script di installazione di Ventoy non viene eseguito.
#   mkventoy.sh DIR_RILASCIO_VENTOY IMMAGINE.img DIMENSIONE_GiB ISO [ISO...]
set -euo pipefail
REL=$1; IMG=$2; GB=$3; shift 3
SECT=$((GB * 1024 * 1024 * 2))
VSECT=65536
P1S=2048
P1E=$((SECT - VSECT - 1))
P2S=$((P1E + 1))
MOD=$((P2S % 8)); if [ $MOD -gt 0 ]; then P1E=$((P1E - MOD)); P2S=$((P1E + 1)); fi
rm -f "$IMG"; truncate -s $((SECT * 512)) "$IMG"
sfdisk -q "$IMG" <<EOT
label: dos
start=$P1S, size=$((P1E - P1S + 1)), type=7, bootable
start=$P2S, size=$VSECT, type=ef
EOT
# exFAT sulla partizione 1 (cluster da 32 KB come fa Ventoy sotto i 32 GB)
LO=$(losetup --find --show --offset $((P1S * 512)) --sizelimit $(((P1E - P1S + 1) * 512)) "$IMG")
mkfs.exfat -q -L Ventoy -c 32K "$LO" >/dev/null
MNT=$(mktemp -d)
mount.exfat-fuse "$LO" "$MNT" -o rw >/dev/null 2>&1
mkdir -p "$MNT/ventoy"
for iso in "$@"; do cp "$iso" "$MNT/"; done
cat > "$MNT/ventoy/ventoy.json" <<'EOT'
{
  "control": [
    { "VTOY_DEFAULT_IMAGE": "/SalvaDati.iso" },
    { "VTOY_MENU_TIMEOUT": "3" },
    { "VTOY_SECONDARY_BOOT_MENU": "0" }
  ]
}
EOT
mkdir -p "$MNT/Documenti personali"; echo "file gia' presente sulla chiavetta" > "$MNT/Documenti personali/nota.txt"
sync; ls -la "$MNT"; df -h "$MNT" | tail -1
umount "$MNT"; rmdir "$MNT"; losetup -d "$LO"
# codice di avvio, GRUB di Ventoy, partizione VTOYEFI
dd status=none conv=notrunc if="$REL/boot/boot.img" of="$IMG" bs=1 count=446
xzcat "$REL/boot/core.img.xz" | dd status=none conv=notrunc of="$IMG" bs=512 count=2047 seek=1
xzcat "$REL/ventoy/ventoy.disk.img.xz" | dd status=none conv=notrunc of="$IMG" bs=512 count=$VSECT seek=$P2S
head -c 16 /dev/urandom | dd status=none conv=notrunc of="$IMG" bs=1 count=16 seek=384
head -c 4 /dev/urandom | dd status=none conv=notrunc of="$IMG" bs=1 count=4 seek=440
sfdisk -l "$IMG"
