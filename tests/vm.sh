#!/bin/bash
# Avvia la VM di prova.
#  vm.sh uefi|uefi-sb|bios [kernel]   kernel = avvio diretto del kernel con console seriale e shell di debug
# Variabili: RES=1366x768  ISO=...  BOOT=immagine della chiavetta (predefinita: l'ISO)  BOOTRO=on|off
#            NODEST=1 (senza disco esterno)  EXTRA="altri parametri qemu"
set -u
MODE=${1:-uefi}
DIRECT=${2:-}
ROOT=$(CDPATH='' cd "$(dirname "$0")/.." && pwd)
cd "$ROOT/vm"
ISO=${ISO:-$ROOT/build/live/SalvaDati-amd64.hybrid.iso}
BOOT=${BOOT:-$ISO}
BOOTRO=${BOOTRO:-on}
DESTARGS=(-drive if=none,id=dst,file=dest.img,format=raw -device usb-storage,bus=xhci.0,drive=dst,serial=WDELEMENTS01)
[ -n "${NODEST:-}" ] && DESTARGS=()
RES=${RES:-1366x768}
W=${RES%x*}; H=${RES#*x}
[ -f /tmp/vm.pid ] && kill "$(cat /tmp/vm.pid)" 2>/dev/null && sleep 1
rm -f /tmp/vm-qmp.sock /tmp/vm-serial.sock serial.log
FW=()
case "$MODE" in
  uefi)    cp /usr/share/OVMF/OVMF_VARS_4M.fd vars.fd
           FW=(-drive if=pflash,format=raw,readonly=on,file=/usr/share/OVMF/OVMF_CODE_4M.fd -drive if=pflash,format=raw,file=vars.fd) ;;
  uefi-sb) cp /usr/share/OVMF/OVMF_VARS_4M.ms.fd vars.fd
           FW=(-drive if=pflash,format=raw,readonly=on,file=/usr/share/OVMF/OVMF_CODE_4M.secboot.fd -drive if=pflash,format=raw,file=vars.fd
               -global driver=cfi.pflash01,property=secure,value=on) ;;
  bios)    FW=() ;;
esac
KARGS=()
if [ "$DIRECT" = kernel ]; then
  rm -rf /tmp/isoboot && mkdir -p /tmp/isoboot
  xorriso -osirrox on -indev "$ISO" -extract /live /tmp/isoboot/live >/dev/null 2>&1
  K=$(ls /tmp/isoboot/live/vmlinuz-*); I=$(ls /tmp/isoboot/live/initrd.img-*)
  KARGS=(-kernel "$K" -initrd "$I" -append "boot=live noeject noprompt nomodeset systemd.gpt_auto=0 console=tty1 console=ttyS0,115200 systemd.debug_shell=ttyS0 ${APPEND:-}")
fi
MACH=q35
BOOTIDX=,bootindex=0
[ "$DIRECT" = kernel ] && BOOTIDX=   # -kernel usa gia' il bootindex 0
[ "$MODE" = uefi-sb ] && MACH=q35,smm=on
TZ=Europe/Rome qemu-system-x86_64 -machine $MACH -accel tcg,thread=multi -cpu max -smp 2 -m 3072 \
  -rtc base=localtime \
  "${FW[@]}" "${KARGS[@]}" \
  -device VGA,edid=on,xres=$W,yres=$H \
  -device qemu-xhci,id=xhci -device usb-tablet,bus=xhci.0 -device usb-kbd,bus=xhci.0 \
  -drive if=none,id=boot,file="$BOOT",format=raw,readonly=$BOOTRO -device usb-storage,bus=xhci.0,drive=boot,serial=BOOTSTICK,removable=on$BOOTIDX \
  -drive if=none,id=sys,file=disk1.img,format=raw -device nvme,drive=sys,serial=SYS0001 \
  -drive if=none,id=bl,file=disk2.img,format=raw -device ide-hd,drive=bl,bus=ide.1,model=SEAGATE_ST1000LM \
  "${DESTARGS[@]}" \
  -qmp unix:/tmp/vm-qmp.sock,server=on,wait=off \
  -serial unix:/tmp/vm-serial.sock,server=on,wait=off \
  -display none ${EXTRA:-} > /tmp/vm-qemu.log 2>&1 &
echo $! > /tmp/vm.pid
sleep 2
echo "VM avviata (pid $(cat /tmp/vm.pid)) modo=$MODE ${DIRECT} risoluzione=$RES"
