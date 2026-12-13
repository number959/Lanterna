"""SalvaDati - icone disegnate al volo (nessun file immagine esterno)."""
import tkinter as tk

ACCENT = "#0a6fc2"   # blu accento di STARNET Polaris (tema chiaro)
MASTER = None        # finestra principale: le immagini appartengono al suo interprete Tcl


class Canvas:
    """Piccolo rasterizzatore su PhotoImage: rettangoli, cerchi, linee, poligoni."""

    def __init__(self, w, h=None):
        self.w, self.h = w, h or w
        self.img = tk.PhotoImage(master=MASTER, width=self.w, height=self.h)

    def rect(self, color, x0, y0, x1, y1):
        x0, y0 = max(0, int(round(x0))), max(0, int(round(y0)))
        x1, y1 = min(self.w, int(round(x1))), min(self.h, int(round(y1)))
        if x1 > x0 and y1 > y0:
            self.img.put(color, to=(x0, y0, x1, y1))

    def rrect(self, color, x0, y0, x1, y1, r):
        r = max(0.0, min(r, (x1 - x0) / 2.0, (y1 - y0) / 2.0))
        for y in range(int(y0), int(round(y1))):
            yc = y + 0.5
            dx = 0.0
            if yc < y0 + r:
                d = y0 + r - yc
                dx = r - (max(0.0, r * r - d * d)) ** 0.5
            elif yc > y1 - r:
                d = yc - (y1 - r)
                dx = r - (max(0.0, r * r - d * d)) ** 0.5
            self.rect(color, x0 + dx, y, x1 - dx, y + 1)

    def circle(self, color, cx, cy, r):
        for y in range(int(cy - r), int(cy + r) + 1):
            dy = y + 0.5 - cy
            if abs(dy) <= r:
                dx = (r * r - dy * dy) ** 0.5
                self.rect(color, cx - dx, y, cx + dx, y + 1)

    def line(self, color, x0, y0, x1, y1, t):
        steps = int(max(abs(x1 - x0), abs(y1 - y0)) * 2) + 1
        for i in range(steps + 1):
            x = x0 + (x1 - x0) * i / steps
            y = y0 + (y1 - y0) * i / steps
            self.rect(color, x - t / 2.0, y - t / 2.0, x + t / 2.0, y + t / 2.0)

    def poly(self, color, pts):
        ys = [p[1] for p in pts]
        for y in range(int(min(ys)), int(max(ys)) + 1):
            yc = y + 0.5
            xs = []
            n = len(pts)
            for i in range(n):
                (ax, ay), (bx, by) = pts[i], pts[(i + 1) % n]
                if (ay <= yc < by) or (by <= yc < ay):
                    xs.append(ax + (yc - ay) * (bx - ax) / (by - ay))
            xs.sort()
            for i in range(0, len(xs) - 1, 2):
                self.rect(color, xs[i], y, xs[i + 1], y + 1)


def _lighter(hexcolor, f=0.35):
    r, g, b = int(hexcolor[1:3], 16), int(hexcolor[3:5], 16), int(hexcolor[5:7], 16)
    r, g, b = (int(c + (255 - c) * f) for c in (r, g, b))
    return "#%02x%02x%02x" % (r, g, b)


FOLDER_COLORS = {"documents": "#2563eb", "downloads": "#16a34a", "pictures": "#9333ea", "videos": "#dc2626",
                 "music": "#ea580c", "profile": "#64748b", "root": "#475569", "folder": "#3b82f6"}


def icon(kind, s):
    """Icona quadrata di lato s per il tipo indicato."""
    c = Canvas(s)
    if kind == "desktop":
        col = "#1d4ed8"
        c.rrect(col, s * .08, s * .16, s * .92, s * .70, s * .08)
        c.rect(_lighter(col, .55), s * .15, s * .23, s * .85, s * .62)
        c.rect(col, s * .43, s * .70, s * .57, s * .80)
        c.rrect(col, s * .27, s * .79, s * .73, s * .86, s * .03)
    elif kind in FOLDER_COLORS:
        col = FOLDER_COLORS[kind]
        c.rrect(col, s * .08, s * .17, s * .46, s * .36, s * .05)
        c.rrect(col, s * .08, s * .26, s * .92, s * .84, s * .07)
        c.rrect(_lighter(col, .28), s * .08, s * .38, s * .92, s * .84, s * .07)
        w = "#ffffff"
        t = max(1.5, s * .08)
        if kind == "downloads":
            c.line(w, s * .5, s * .45, s * .5, s * .70, t)
            c.poly(w, [(s * .36, s * .60), (s * .64, s * .60), (s * .5, s * .78)])
        elif kind == "videos":
            c.poly(w, [(s * .41, s * .47), (s * .41, s * .76), (s * .65, s * .615)])
        elif kind == "music":
            c.circle(w, s * .44, s * .70, s * .08)
            c.line(w, s * .51, s * .70, s * .51, s * .46, max(1.5, s * .06))
            c.line(w, s * .51, s * .47, s * .62, s * .52, max(1.5, s * .06))
        elif kind == "pictures":
            c.poly(w, [(s * .22, s * .78), (s * .42, s * .52), (s * .56, s * .70), (s * .64, s * .60), (s * .80, s * .78)])
            c.circle(w, s * .70, s * .50, s * .055)
        elif kind == "documents":
            c.rect(w, s * .28, s * .52, s * .72, s * .52 + t)
            c.rect(w, s * .28, s * .66, s * .62, s * .66 + t)
    elif kind == "onedrive":
        col = "#0284c7"
        c.circle(col, s * .38, s * .55, s * .19)
        c.circle(col, s * .60, s * .45, s * .23)
        c.circle(col, s * .77, s * .60, s * .15)
        c.rrect(col, s * .20, s * .56, s * .88, s * .75, s * .09)
    elif kind == "browser":
        import math
        col = "#d97706"
        pts = []
        for i in range(10):
            r = s * (.42 if i % 2 == 0 else .18)
            a = -math.pi / 2 + i * math.pi / 5
            pts.append((s * .5 + r * math.cos(a), s * .53 + r * math.sin(a)))
        c.poly(col, pts)
    elif kind == "mail":
        col = "#0f766e"
        c.rrect(col, s * .08, s * .22, s * .92, s * .78, s * .05)
        c.rect("#ffffff", s * .14, s * .28, s * .86, s * .72)
        t = max(1.5, s * .07)
        c.line(col, s * .16, s * .30, s * .5, s * .55, t)
        c.line(col, s * .84, s * .30, s * .5, s * .55, t)
    elif kind == "notes":
        c.rrect("#ca8a04", s * .14, s * .12, s * .86, s * .88, s * .06)
        c.rect("#fde047", s * .19, s * .17, s * .81, s * .83)
        t = max(1.5, s * .06)
        for yy in (.38, .53, .68):
            c.rect("#a16207", s * .28, s * yy, s * .72, s * yy + t)
    elif kind == "partition":
        col = "#475569"
        c.rrect(col, s * .08, s * .30, s * .92, s * .72, s * .08)
        c.rect(_lighter(col, .5), s * .14, s * .36, s * .86, s * .50)
        c.circle("#22c55e", s * .78, s * .61, s * .05)
    elif kind == "windows":
        col = "#0078d4"
        g = s * .06
        a, b = s * .12, s * .88
        m = s * .5
        c.rect(col, a, a, m - g / 2, m - g / 2)
        c.rect(col, m + g / 2, a, b, m - g / 2)
        c.rect(col, a, m + g / 2, m - g / 2, b)
        c.rect(col, m + g / 2, m + g / 2, b, b)
    elif kind in ("user", "public"):
        col = "#475569" if kind == "user" else "#0f766e"
        c.circle(col, s * .5, s * .32, s * .17)
        c.rrect(col, s * .18, s * .55, s * .82, s * .92, s * .22)
    elif kind == "lock":
        col = "#d97706"
        t = max(2.0, s * .11)
        import math
        prev = None
        for i in range(0, 181, 10):
            a = math.radians(180 + i)
            p = (s * .5 + s * .2 * math.cos(a), s * .42 + s * .2 * math.sin(a))
            if prev:
                c.line(col, prev[0], prev[1], p[0], p[1], t)
            prev = p
        c.rect(col, s * .3 - t / 2, s * .42, s * .3 + t / 2, s * .55)
        c.rect(col, s * .7 - t / 2, s * .42, s * .7 + t / 2, s * .55)
        c.rrect(col, s * .18, s * .48, s * .82, s * .9, s * .08)
        c.circle("#ffffff", s * .5, s * .66, s * .06)
    elif kind == "usb":
        col = "#64748b"
        c.rrect(col, s * .30, s * .30, s * .70, s * .92, s * .06)
        c.rect(col, s * .38, s * .08, s * .62, s * .32)
        c.rect("#ffffff", s * .43, s * .14, s * .48, s * .22)
        c.rect("#ffffff", s * .52, s * .14, s * .57, s * .22)
    else:
        c.rrect("#94a3b8", s * .15, s * .15, s * .85, s * .85, s * .1)
    return c.img


def checkbox(s, state, disabled=False):
    c = Canvas(s)
    pad = max(2, s // 7)
    x0, y0, x1, y1 = pad, pad, s - pad, s - pad
    r = max(1.5, s * .12)
    edge = "#bccad9" if disabled else ("#7d8fa8" if state == "off" else ACCENT)
    c.rrect(edge, x0, y0, x1, y1, r)
    b = max(1, s // 12)
    if state == "off":
        c.rrect("#eef3f9" if disabled else "#ffffff", x0 + b, y0 + b, x1 - b, y1 - b, max(0, r - b))
        return c.img
    w = x1 - x0
    t = max(2, s // 8)
    if state == "tri":
        m = (y0 + y1) / 2.0
        c.rect("#ffffff", x0 + w * .24, m - t / 2.0, x1 - w * .24, m + t / 2.0)
        return c.img
    pts = [(x0 + .20 * w, y0 + .52 * w), (x0 + .42 * w, y0 + .74 * w), (x0 + .80 * w, y0 + .28 * w)]
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        c.line("#ffffff", ax, ay, bx, by, t)
    return c.img


def radio(s, on, disabled=False):
    c = Canvas(s)
    r_out = s / 2.0 - max(2, s // 8)
    edge = "#bccad9" if disabled else (ACCENT if on else "#7d8fa8")
    c.circle(edge, s / 2.0, s / 2.0, r_out)
    c.circle("#ffffff", s / 2.0, s / 2.0, r_out - max(1.5, s / 12.0))
    if on:
        c.circle(ACCENT, s / 2.0, s / 2.0, r_out * .5)
    return c.img


def badge(s, color, kind):
    """Cerchio colorato con spunta, punto esclamativo, freccia o vuoto."""
    c = Canvas(s)
    if kind == "ring":
        c.circle(color, s / 2.0, s / 2.0, s / 2.0 - 1)
        c.circle("#ffffff", s / 2.0, s / 2.0, s / 2.0 - 1 - max(1.5, s / 9.0))
        return c.img
    c.circle(color, s / 2.0, s / 2.0, s / 2.0 - 1)
    t = max(2, s / 9.0)
    w = "#ffffff"
    if kind == "ok":
        c.line(w, s * .28, s * .52, s * .44, s * .68, t)
        c.line(w, s * .44, s * .68, s * .74, s * .34, t)
    elif kind == "warn":
        c.rect(w, s * .5 - t / 2, s * .24, s * .5 + t / 2, s * .60)
        c.rect(w, s * .5 - t / 2, s * .68, s * .5 + t / 2, s * .68 + t)
    elif kind == "run":
        c.poly(w, [(s * .40, s * .30), (s * .40, s * .70), (s * .72, s * .50)])
    elif kind == "x":
        c.line(w, s * .33, s * .33, s * .67, s * .67, t)
        c.line(w, s * .67, s * .33, s * .33, s * .67, t)
    return c.img


def compose(*imgs, gap=4):
    """Affianca piu' immagini (es. casella + icona) in una sola, per una riga dell'elenco."""
    w = sum(int(i.width()) for i in imgs) + gap * (len(imgs) - 1)
    h = max(int(i.height()) for i in imgs)
    out = tk.PhotoImage(master=MASTER, width=w, height=h)
    x = 0
    for i in imgs:
        out.tk.call(out, "copy", i, "-to", x, (h - int(i.height())) // 2)
        x += int(i.width()) + gap
    return out
