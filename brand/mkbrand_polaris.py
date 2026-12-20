"""Marchio STARNET preso dal software STARNET Polaris (componente brand-mark, v0.13.0):
esagono con stella e S. Colori come in Polaris: su fondo chiaro blu #022d62 e ciano #00b9fe,
su fondo scuro tutto bianco. Genera le immagini per SalvaDati (interfaccia e menu di avvio)."""
import math
import os
import re
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
B = ROOT + "/brand/polaris/"
APP_IMG = ROOT + "/app/salvadati/img/"
GRUB = ROOT + "/build/live/config/bootloaders/grub-pc/"
FONT_WIDE = ROOT + "/brand/fonts/SairaSDWide-Bold.ttf"

c = open("/tmp/polaris_logo_consts.txt").read()
D = dict(re.findall(r'(\w+)="([^"]*)"', c))
assert set(D) >= {"M5", "Yh", "A5", "Xh", "I5", "D5"}, D.keys()

# palette di Polaris
NAVY, CYAN, WHITE = "#022d62", "#00b9fe", "#ffffff"


def mark_svg(main, accent, bg=None, pad=0.0):
    x, y, w, h = (float(v) for v in D["M5"].split())
    x -= w * pad; y -= h * pad; w *= 1 + 2 * pad; h *= 1 + 2 * pad
    bgr = '<rect x="%g" y="%g" width="%g" height="%g" fill="%s"/>' % (x, y, w, h, bg) if bg else ""
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="%g %g %g %g">%s<defs>'
            '<clipPath id="frame"><path d="%s" clip-rule="evenodd"/></clipPath>'
            '<clipPath id="star"><path d="%s" clip-rule="evenodd"/></clipPath></defs>'
            '<g><path fill="%s" d="%s" fill-rule="evenodd"/><polygon fill="%s" points="%s" clip-path="url(#frame)"/></g>'
            '<path fill="%s" d="%s" fill-rule="evenodd"/>'
            '<g><path fill="%s" d="%s" fill-rule="evenodd"/><polygon fill="%s" points="%s" clip-path="url(#star)"/></g>'
            '</svg>\n') % (x, y, w, h, bgr, D["Yh"], D["Xh"], main, D["Yh"], accent, D["I5"],
                           main, D["A5"], main, D["Xh"], accent, D["D5"])


def render(svg_text, size, out):
    p = B + "out/_tmp.svg"
    open(p, "w").write(svg_text)
    subprocess.run(["rsvg-convert", "-w", str(size), "-h", str(size), p, "-o", out], check=True)
    return out


def label(text, px, color, line_color, out=None, scale=4, left=True):
    """Etichetta spaziata come .brand-product di Polaris: Saira largo 700, spaziatura 0.34 em,
    con due filetti sfumati ai lati (16 px e 8 px di distanza su 12,5 px di corpo)."""
    S = px * scale
    font = ImageFont.truetype(FONT_WIDE, S)
    track = 0.34 * S
    widths = [font.getlength(ch) for ch in text]
    text_w = sum(widths) + track * (len(text) - 1)
    line_w, gap = S * 16 / 12.5, S * 8 / 12.5
    asc, desc = font.getmetrics()
    bbox = font.getbbox("STARNET")
    cap_top, cap_bot = bbox[1], bbox[3]
    H = int(math.ceil((cap_bot - cap_top) + S * 0.5))
    lead = (line_w + gap) if left else 0.0
    W = int(math.ceil(lead + line_w + gap + text_w))
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    y_text = (H - (cap_bot - cap_top)) / 2.0 - cap_top
    x = lead
    for ch, w in zip(text, widths):
        d.text((x, y_text), ch, font=font, fill=color)
        x += w + track
    # filetti: sfumati dal trasparente al colore verso il testo
    lr, lg, lb = (int(line_color[i:i + 2], 16) for i in (1, 3, 5))
    th = max(scale, int(round(S / 12.5)))
    ymid = int(round(H / 2.0 - th / 2.0))
    for i in range(int(line_w)):
        a = int(255 * i / max(1, line_w - 1))
        if left:
            d.rectangle([i, ymid, i, ymid + th - 1], fill=(lr, lg, lb, a))
        d.rectangle([W - 1 - i, ymid, W - 1 - i, ymid + th - 1], fill=(lr, lg, lb, a))
    img = img.resize((max(1, round(W / scale)), max(1, round(H / scale))), Image.LANCZOS)
    if out:
        img.save(out)
    return img


def tile_icon(size, out):
    """Icona dell'applicazione: piastrella blu notte di Polaris con il marchio bianco."""
    S = size * 4
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    grad = Image.new("RGBA", (S, S))
    gd = ImageDraw.Draw(grad)
    top, bot = (0x0b, 0x23, 0x45), (0x02, 0x0a, 0x18)
    for y in range(S):
        t = y / (S - 1)
        gd.line([(0, y), (S, y)], fill=tuple(int(top[k] + (bot[k] - top[k]) * t) for k in range(3)) + (255,))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=255)
    img.paste(grad, (0, 0), mask)
    m = Image.open(render(mark_svg(WHITE, WHITE), int(S * 0.72), B + "out/_m.png")).convert("RGBA")
    off = (S - m.size[0]) // 2
    img.alpha_composite(m, (off, off))
    img.resize((size, size), Image.LANCZOS).save(out)


def splash(W, H, out, dither=False):
    """Sfondo del menu di avvio come lo sfondo di Polaris: blu notte #020a18, due bagliori
    (ciano in alto a destra, blu in basso a sinistra) e la trama esagonale sfumata."""
    import numpy as np
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    rgb = np.zeros((H, W, 3), np.float32)
    rgb[:] = (0x02, 0x0a, 0x18)
    vw = W / 100.0

    def glow(cx, cy, size, color, alpha, stops):
        r = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / (size / math.sqrt(2))   # circle farthest-corner
        a = np.interp(r, [s for s, _ in stops], [alpha * f for _, f in stops])
        for k in range(3):
            rgb[..., k] = rgb[..., k] * (1 - a) + color[k] * a

    g1 = 56 * vw
    glow(W + 18 * vw - g1 / 2, -24 * vw + g1 / 2, g1, (0, 185, 254), 0.20, [(0, 1), (.30, .55), (.52, .18), (.70, 0), (9, 0)])
    g2 = 52 * vw
    glow(-4 * vw + g2 / 2, H + 30 * vw - g2 / 2, g2, (40, 90, 200), 0.22, [(0, 1), (.38, .45), (.70, 0), (9, 0)])
    # trama esagonale (tessera 34,641 x 60 di Polaris, ingrandita per lo schermo di avvio)
    k = 1.6
    SS = 2
    hexl = Image.new("L", (W * SS, H * SS), 0)
    hd = ImageDraw.Draw(hexl)
    tw, th_ = 34.641 * k * SS, 60 * k * SS
    lw = max(1, int(round(1.0 * k * SS)))
    nx, ny = int(W * SS / tw) + 2, int(H * SS / th_) + 2
    for j in range(-1, ny):
        for i in range(-1, nx):
            ox, oy = i * tw, j * th_
            p = [(17.32, 0), (34.64, 10), (34.64, 30), (17.32, 40), (0, 30), (0, 10), (17.32, 0)]
            pts = [(ox + a * k * SS, oy + b * k * SS) for a, b in p]
            hd.line(pts, fill=255, width=lw)
            hd.line([(ox + 17.32 * k * SS, oy + 40 * k * SS), (ox + 17.32 * k * SS, oy + 60 * k * SS)], fill=255, width=lw)
    hexl = hexl.resize((W, H), Image.LANCZOS)
    hx = np.asarray(hexl, np.float32) / 255.0
    ex = np.sqrt(((xx - 0.70 * W) / (0.75 * W)) ** 2 + ((yy - 0.20 * H) / (0.70 * H)) ** 2)
    maskr = np.clip(1 - ex / 0.75, 0, 1)
    a = hx * maskr * 0.085 * 1.6   # un po' piu' visibile: lo schermo di avvio e' piu' piccolo e scalato
    for kk, cval in enumerate((0, 185, 254)):
        rgb[..., kk] = rgb[..., kk] * (1 - a) + cval * a
    # leggero rumore contro le bande delle sfumature

    if dither:
        rgb += (np.indices((H, W)).sum(axis=0) % 2)[..., None] * 0.5 - 0.25
    Image.fromarray(np.clip(rgb + 0.5, 0, 255).astype(np.uint8), "RGB").save(out, optimize=True)


def step_badge(text, h, fill, ink, out, scale=4):
    """Numero del passo in un esagono, come i numeri del piano d'azione di Polaris (.plan-num:
    esagono a punta in alto 38 x 43, Saira 700)."""
    H = h * scale
    W = int(round(H * 38 / 43.0))
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.polygon([(W / 2.0, 0), (W, H * .25), (W, H * .75), (W / 2.0, H), (0, H * .75), (0, H * .25)], fill=fill)
    font = ImageFont.truetype(ROOT + "/brand/fonts/SairaSD-Bold.ttf", int(H * 0.44))
    bb = font.getbbox(text)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    d.text(((W - tw) / 2.0 - bb[0], (H - th) / 2.0 - bb[1]), text, font=font, fill=ink)
    img.resize((max(1, round(W / scale)), h), Image.LANCZOS).save(out)


if __name__ == "__main__":
    os.makedirs(B + "out", exist_ok=True)
    # sorgenti SVG
    open(B + "starnet-mark.svg", "w").write(mark_svg(NAVY, CYAN))
    open(B + "starnet-mark-white.svg", "w").write(mark_svg(WHITE, WHITE))
    # --- immagini dell'interfaccia
    for n in os.listdir(APP_IMG):
        os.remove(os.path.join(APP_IMG, n))
    for s in (24, 28, 32, 36, 40, 44, 48, 52, 56, 64, 72, 80, 96, 112, 128, 160, 200, 256):
        render(mark_svg(WHITE, WHITE), s, APP_IMG + "mark-%d.png" % s)
        render(mark_svg(NAVY, CYAN), s, APP_IMG + "markc-%d.png" % s)
    for s in (32, 48, 64, 96, 128):
        tile_icon(s, APP_IMG + "appicon-%d.png" % s)
    for px in (10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32):
        label("STARNET", px, "#4fd0ff", "#00b9fe", APP_IMG + "label-dark-%d.png" % px)
        label("STARNET", px, "#005a9c", "#0a6fc2", APP_IMG + "label-light-%d.png" % px)
    for h in (26, 28, 30, 32, 34, 36, 38, 40, 44, 48, 52, 56, 62, 68, 76, 84):
        for n in "123":
            step_badge(n, h, NAVY, WHITE, APP_IMG + "step%s-%d.png" % (n, h))
        step_badge("3", h, CYAN, "#021a3d", APP_IMG + "stepc3-%d.png" % h)
        step_badge("3", h, "#f5f8fc", "#9fb0c6", APP_IMG + "stepd3-%d.png" % h)
    for px in (10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32):
        label("STARNET", px, "#4fd0ff", "#00b9fe", APP_IMG + "labelr-dark-%d.png" % px, left=False)
        label("STARNET", px, "#005a9c", "#0a6fc2", APP_IMG + "labelr-light-%d.png" % px, left=False)
    open(APP_IMG + "starnet-mark.svg", "w").write(mark_svg(NAVY, CYAN))
    open(APP_IMG + "LEGGIMI.txt", "w").write(
        "Marchio STARNET preso dal software STARNET Polaris (componente brand-mark):\n"
        "su fondo chiaro #022d62 + #00b9fe (markc-*.png), su fondo scuro tutto bianco (mark-*.png).\n"
        "label-*.png: etichetta STARNET come .brand-product di Polaris (Saira 700 largo, spaziatura 0,34 em).\n")
    # --- menu di avvio (GRUB)
    render(mark_svg(WHITE, WHITE), 128, GRUB + "live-theme/logo.png")
    lab = label("STARNET", 20, "#4fd0ff", "#00b9fe", GRUB + "live-theme/label.png")
    print("grub label", lab.size)
    old = GRUB + "live-theme/wordmark.png"
    if os.path.exists(old):
        os.remove(old)
    Image.new("RGB", (8, 8), (0x0b, 0x23, 0x45)).save(GRUB + "live-theme/select_c.png")
    Image.new("RGB", (5, 8), (0x00, 0xb9, 0xfe)).save(GRUB + "live-theme/select_w.png")
    splash(1920, 1080, GRUB + "splash.png")
    # anteprime
    render(mark_svg(NAVY, CYAN, bg="#f3f7fc", pad=0.08), 512, B + "out/mark-light.png")
    render(mark_svg(WHITE, WHITE, bg="#020a18", pad=0.08), 512, B + "out/mark-dark.png")
    print("fatto")
