"""Controlla l'APK finito: contenuto, allineamento, agente e manifest. Uso: controlla.py <apk> <aapt2> <versione> <codice>."""
import struct
import subprocess
import sys
import zipfile

apk, aapt2, versione, codice = sys.argv[1:]
AGENTE = "lib/arm64-v8a/libpolaris.so"
PERMESSI = ["INTERNET", "ACCESS_NETWORK_STATE", "ACCESS_WIFI_STATE", "CHANGE_WIFI_STATE", "ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"]
errori = []


def vuole(vero, che):
    if not vero:
        errori.append(che)


def dump(*cosa):
    return subprocess.run([aapt2, "dump", *cosa, apk], check=True, capture_output=True, text=True).stdout


with zipfile.ZipFile(apk) as z, open(apk, "rb") as f:
    # Solo quello che serve, con le licenze dei componenti: niente chiavi, niente file di prova.
    attesi = {"AndroidManifest.xml", "classes.dex", "resources.arsc", "assets/THIRD_PARTY_NOTICES.md", AGENTE}
    altri = [n for n in z.namelist() if n not in attesi and not (n.startswith("res/") and n.endswith(".xml"))]
    vuole(not altri, f"file che non ci devono stare: {altri}")
    vuole(attesi <= set(z.namelist()), f"mancano dei file: {attesi - set(z.namelist())}")
    for i in z.infolist():
        if i.compress_type != zipfile.ZIP_STORED:
            continue
        f.seek(i.header_offset + 26)
        nome, extra = struct.unpack("<HH", f.read(4))
        passo = 16384 if i.filename.endswith(".so") else 4
        vuole((i.header_offset + 30 + nome + extra) % passo == 0, f"{i.filename} non è allineato a {passo} byte")
    vuole(z.getinfo("resources.arsc").compress_type == zipfile.ZIP_STORED, "resources.arsc è compresso")
    so = z.read(AGENTE)

# L'agente: ELF a 64 bit per ARM, eseguibile da Android, con i segmenti allineati ad almeno 16 KB (i telefoni nuovi hanno pagine così).
vuole(so[:5] == b"\x7fELF\x02" and struct.unpack_from("<H", so, 18)[0] == 183, "l'agente non è un programma per arm64")
inizio, passo, quanti = struct.unpack_from("<Q", so, 32)[0], *struct.unpack_from("<HH", so, 54)
segmenti = [struct.unpack_from("<IIQQQQQQ", so, inizio + k * passo) for k in range(quanti)] if so[:4] == b"\x7fELF" else []
caricati = [s[7] for s in segmenti if s[0] == 1]
vuole(caricati and min(caricati) >= 16384, f"segmenti dell'agente allineati a {caricati}")
interpreti = [so[s[2]:s[2] + s[5]].rstrip(b"\0") for s in segmenti if s[0] == 3]
vuole(interpreti == [b"/system/bin/linker64"], f"l'agente non è per Android: {interpreti}")

badging = dump("badging")
for riga in (f"package: name='it.starnet.polaris' versionCode='{codice}' versionName='{versione}'", "minSdkVersion:'29'", "targetSdkVersion:'36'",
             "launchable-activity: name='it.starnet.polaris.Principale'", "application-label:'Polaris'"):
    vuole(riga in badging, f"nel manifest manca: {riga}")
permessi = [r.split("'")[1] for r in badging.splitlines() if r.startswith("uses-permission")]
vuole(sorted(permessi) == sorted("android.permission." + p for p in PERMESSI), f"permessi: {permessi}")
vuole("debuggable" not in badging and "uses-feature:" not in badging, "app di debug, o funzioni del telefono obbligatorie")
manifest = subprocess.run([aapt2, "dump", "xmltree", "--file", "AndroidManifest.xml", apk], check=True, capture_output=True, text=True).stdout
for nome, valore in (("allowBackup", "false"), ("extractNativeLibs", "true"), ("fullBackupContent", "false"), ("exported", "true"),
                    ("enableOnBackInvokedCallback", "true")):
    righe = [r for r in manifest.splitlines() if f"android:{nome}(" in r]
    vuole(len(righe) == 1 and righe[0].rstrip().endswith("=" + valore), f"{nome}: {righe}")
for nome in ("dataExtractionRules", "networkSecurityConfig"):
    vuole(f"android:{nome}(" in manifest, f"nel manifest manca {nome}")

for e in errori:
    print("  " + e, file=sys.stderr)
sys.exit(1 if errori else 0)
