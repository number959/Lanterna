#!/bin/bash
# Crea i dischi virtuali di prova per QEMU:
#  disk1.img  disco del PC (GPT): EFI, MSR, Windows C: (NTFS, finto Windows 11), Ripristino, DATI D:
#  disk2.img  secondo disco con tre partizioni BitLocker (immagini di test di cryptsetup; la terza ha
#             la password non ASCII "anaconda£")
#  dest.img   disco esterno USB exFAT "BACKUP"
set -euo pipefail
ROOT=$(CDPATH='' cd "$(dirname "$0")/.." && pwd)
cd "$ROOT/vm"
M=/tmp/ntfsmnt
mkdir -p $M
BL=$ROOT/testdata/bitlk/bitlk-images

put() {  # put <disco> <n_partizione> <immagine>
    local start
    start=$(sgdisk -i "$2" "$1" | awk '/First sector/ {print $3}')
    dd if="$3" of="$1" bs=512 seek="$start" conv=notrunc,sparse status=none
}

rm -f disk1.img disk2.img dest.img *.part

# ---- partizione Windows
truncate -s 1400M win.part
mkntfs -F -Q -L Windows win.part >/dev/null
ntfs-3g win.part $M
cp -a fakeC/. $M/
rm -f "$M/Users/mario.rossi/OneDrive - Studio Esempio/Documenti/solo-online-ntfs3g.docx"
python3 - <<'EOF'
import os
M = "/tmp/ntfsmnt"
D = M + "/Users/mario.rossi/OneDrive - Studio Esempio/Documenti"

def reparse(path):  # punto di reparse "cloud" come quelli di OneDrive
    tag = 0x9000001A
    data = b"\x01\x00\x00\x00\x00\x00\x00\x00"
    os.setxattr(path, "system.ntfs_reparse_data",
                tag.to_bytes(4, "little") + len(data).to_bytes(2, "little") + b"\0\0" + data)

p = D + "/scaricato da OneDrive.xlsx"          # file OneDrive presente sul PC
with open(p, "wb") as f:
    f.write(os.urandom(200000))
reparse(p)
p = D + "/solo online.docx"                     # segnaposto "solo online": nessun dato sul disco
with open(p, "wb") as f:
    f.truncate(5 * 1024 * 1024)
os.setxattr(p, "system.ntfs_attrib_be", (0x1020).to_bytes(4, "big"))
reparse(p)
def mount_point(path, target):   # giunzione NTFS vera (IO_REPARSE_TAG_MOUNT_POINT), come "Documenti\\Musica"
    sub = ("\\??\\" + target).encode("utf-16-le")
    prn = target.encode("utf-16-le")
    buf = ((0).to_bytes(2, "little") + len(sub).to_bytes(2, "little") + (len(sub) + 2).to_bytes(2, "little")
           + len(prn).to_bytes(2, "little") + sub + b"\0\0" + prn + b"\0\0")
    os.makedirs(path, exist_ok=True)
    os.setxattr(path, "system.ntfs_reparse_data", (0xA0000003).to_bytes(4, "little") + len(buf).to_bytes(2, "little") + b"\0\0" + buf)

def win_symlink(path, target):  # collegamento simbolico Windows (IO_REPARSE_TAG_SYMLINK), relativo
    sub = target.encode("utf-16-le")
    buf = ((0).to_bytes(2, "little") + len(sub).to_bytes(2, "little") + len(sub).to_bytes(2, "little")
           + len(sub).to_bytes(2, "little") + (1).to_bytes(4, "little") + sub + sub)
    open(path, "w").close()
    os.setxattr(path, "system.ntfs_reparse_data", (0xA000000C).to_bytes(4, "little") + len(buf).to_bytes(2, "little") + b"\0\0" + buf)

os.unlink(D + "/Musica (giunzione)")                       # era un collegamento in formato Interix
mount_point(M + "/Users/mario.rossi/Documents/Musica", "C:\\Users\\mario.rossi\\Music")
mount_point(M + "/Users/mario.rossi/Documenti", "C:\\Users\\mario.rossi\\Documents")   # giunzione legacy in italiano
win_symlink(D + "/collegamento al contratto.pdf", "contratto.pdf")
os.unlink(M + "/Users/mario.rossi/Application Data")
mount_point(M + "/Users/mario.rossi/Application Data", "C:\\Users\\mario.rossi\\AppData\\Roaming")
with open(M + "/Users/mario.rossi/Videos/riunione.mp4", "wb") as f:   # file grande
    for i in range(300):
        f.write(os.urandom(1024 * 1024))
os.makedirs(M + "/Users/mario.rossi/Documents/Nomi lunghi", exist_ok=True)
with open(M + "/Users/mario.rossi/Documents/Nomi lunghi/" + "à" * 120 + ".txt", "w") as f:
    f.write("nome con 120 lettere accentate (240 byte UTF-8)")
EOF
sync
umount $M

# ---- partizione DATI (D:)
truncate -s 1100M dati.part
mkntfs -F -Q -L DATI dati.part >/dev/null
ntfs-3g dati.part $M
mkdir -p "$M/Archivio/2024" "$M/Foto" "$M/System Volume Information" "$M/\$RECYCLE.BIN"
echo "fattura" > "$M/Archivio/2024/fattura 001.pdf"
head -c 3000000 /dev/urandom > "$M/Foto/IMG_2024.jpg"
echo "x" > "$M/System Volume Information/tracking.log"
umount $M

# ---- ESP e Ripristino
truncate -s 100M esp.part
mkfs.vfat -F 32 -n SYSTEM esp.part >/dev/null
mmd -i esp.part ::/EFI ::/EFI/Microsoft ::/EFI/Microsoft/Boot
echo "dummy" > /tmp/bootmgfw.efi && mcopy -i esp.part /tmp/bootmgfw.efi ::/EFI/Microsoft/Boot/
truncate -s 300M rec.part
mkntfs -F -Q -L Recovery rec.part >/dev/null

# ---- disco 1 (GPT, come un PC Windows 11)
truncate -s 2950M disk1.img
sgdisk -o disk1.img >/dev/null
sgdisk -n1:2048:+100M -t1:EF00 -c1:"EFI system partition" disk1.img >/dev/null
sgdisk -n2:0:+16M -t2:0C01 -c2:"Microsoft reserved partition" disk1.img >/dev/null
sgdisk -n3:0:+1400M -t3:0700 -c3:"Basic data partition" -u3:4b2c1d5e-8f3a-4c2b-9d1e-123456789abc disk1.img >/dev/null
sgdisk -n4:0:+300M -t4:2700 disk1.img >/dev/null
sgdisk -n5:0:+1100M -t5:0700 -c5:"Basic data partition" -u5:11111111-2222-3333-4444-555555555555 disk1.img >/dev/null
put disk1.img 1 esp.part
put disk1.img 3 win.part
put disk1.img 4 rec.part
put disk1.img 5 dati.part

# ---- disco 2: BitLocker (chiave di ripristino) + BitLocker sospeso (chiave in chiaro)
#      + BitLocker con password non ASCII
truncate -s 340M disk2.img
sgdisk -o disk2.img >/dev/null
sgdisk -n1:2048:+100M -t1:0700 disk2.img >/dev/null
sgdisk -n2:0:+100M -t2:0700 disk2.img >/dev/null
sgdisk -n3:0:+101M -t3:0700 disk2.img >/dev/null
put disk2.img 1 "$BL/bitlk-aes-xts-128.img"
put disk2.img 2 "$BL/bitlk-aes-xts-128-clearkey-only.img"
put disk2.img 3 "$BL/bitlk-aes-xts-128-unicode.img"

# ---- disco esterno exFAT
truncate -s 3G dest.part
mkfs.exfat -L BACKUP dest.part >/dev/null
truncate -s 3100M dest.img
sgdisk -o dest.img >/dev/null
sgdisk -n1:2048:0 -t1:0700 dest.img >/dev/null
put dest.img 1 dest.part
rm -f *.part
sgdisk -p disk1.img | tail -7
ls -lsh disk1.img disk2.img dest.img
