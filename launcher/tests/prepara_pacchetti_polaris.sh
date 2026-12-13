#!/bin/bash
# Pacchetti di prova per tests/prova_polaris.py, ricavati dalla release ufficiale 0.13.1 di STARNET Polaris:
# la 0.13.1 vera, una 0.14.0 finta, una 0.14.1 finta senza cartella principale e una 0.14.2 finta senza Polaris.exe.
# Uso: prepara_pacchetti_polaris.sh <cartella di uscita>   poi: python3 -I prova_polaris.py <cartella di uscita>
set -e
OUT=${1:?indica la cartella di uscita}
V=0.13.1
Z=STARNET-Polaris-$V-windows-amd64.zip
mkdir -p "$OUT"
cd "$OUT"
curl -fsSLo "polaris-$V.zip" "https://github.com/number959/Lanterna/releases/download/v$V/$Z"
curl -fsSLo "polaris-$V.zip.sha256" "https://github.com/number959/Lanterna/releases/download/v$V/$Z.sha256"
echo "$(cut -d' ' -f1 "polaris-$V.zip.sha256")  polaris-$V.zip" | sha256sum -c -
rm -rf w rotto polaris-0.14.*.zip
mkdir w
cd w
unzip -q "../polaris-$V.zip"
printf '\r\nVERSIONE DI PROVA 0.14.0 (pacchetto finto per i test del launcher)\r\n' >> STARNET-Polaris/LEGGIMI.txt
echo "novita della 0.14.0" > STARNET-Polaris/NOVITA-0.14.0.txt
echo "nuovo strumento" > STARNET-Polaris/strumenti/NUOVO.txt
zip -qr -X ../polaris-0.14.0.zip STARNET-Polaris
(cd STARNET-Polaris && sed -i 's/VERSIONE DI PROVA 0.14.0/VERSIONE DI PROVA 0.14.1/' LEGGIMI.txt && zip -qr -X ../../polaris-0.14.1-piatto.zip .)
mkdir -p rotto/STARNET-Polaris
cp STARNET-Polaris/LEGGIMI.txt rotto/STARNET-Polaris/
(cd rotto && zip -qr -X ../../polaris-0.14.2-senza-exe.zip STARNET-Polaris)
cd ..
rm -rf w
ls -la
