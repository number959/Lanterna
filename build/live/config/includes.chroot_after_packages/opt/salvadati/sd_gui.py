"""SalvaDati - interfaccia grafica (Tkinter)."""
import os
import queue
import subprocess
import threading
import time
import tkinter as tk
import tkinter.font as tkfont
from tkinter import ttk

import sd_disks as D
import sd_icons as I
from sd_copy import CAT_LABEL, CATEGORIES, REPORT, CopyJob, backup_folder_name, find_previous
from sd_model import Model, build_plan, plan_meta
from sd_tree import Scanner
from sd_util import LOG, VERSION, fmt_date, fmt_datetime, fmt_duration, fmt_int, fmt_size

# Colori e caratteri di STARNET Polaris: testata come il tema scuro, corpo come il tema chiaro
NIGHT = "#04122a"       # testata
NIGHT2 = "#0b2345"      # pulsanti della testata
NIGHT3 = "#102c55"      # pulsanti della testata, al passaggio del mouse
NIGHT_LINE = "#1e3859"
ON_NIGHT = "#eaf3ff"    # testo su fondo scuro
ON_NIGHT2 = "#a8bedb"
CYAN = "#00b9fe"        # ciano STARNET
CYAN_T = "#4fd0ff"      # ciano per i testi su fondo scuro
NAVY = "#022d62"        # blu STARNET: pulsante principale e numeri dei passi
NAVY_H = "#0b4a93"
BG = "#f3f7fc"
CARD = "#ffffff"
SURF2 = "#f5f8fc"
SURF3 = "#e2eaf4"
ACCENT = "#0a6fc2"
ACCENT_D = "#022d62"
ACCENT_L = "#e3f0fb"
TEXT = "#071a33"
TEXT2 = "#2d4567"
MUTED = "#526886"
FAINT = "#93a3b8"
BORDER = "#d0d9e4"
OK = "#1c714c"
WARN = "#935600"
BAD = "#bf282d"
# avvisi (sfondo, testo)
NOTE_BAD = ("#fcebec", "#8c1d22")
NOTE_WARN = ("#fdf3e1", "#6b3f00")
NOTE_INFO = ("#e9f1fa", "#2d4567")
IMG_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "img")


def asset(prefix, size, master=None):
    """Immagine del marchio piu' vicina (per eccesso) alla dimensione richiesta."""
    sizes = []
    for n in os.listdir(IMG_DIR) if os.path.isdir(IMG_DIR) else []:
        if n.startswith(prefix + "-") and n.endswith(".png"):
            try:
                sizes.append(int(n[len(prefix) + 1:-4]))
            except ValueError:
                pass
    if not sizes:
        return None
    pick = min([x for x in sizes if x >= size] or [max(sizes)])
    try:
        return tk.PhotoImage(master=master, file=os.path.join(IMG_DIR, "%s-%d.png" % (prefix, pick)))
    except tk.TclError:
        return None


HELP_TEXT = (
    "1. Scegli cosa copiare: SalvaDati trova da solo Windows, gli utenti e le loro cartelle "
    "(anche quelle spostate su OneDrive). Clic su una riga per includerla o escluderla.\n\n"
    "2. Scegli dove copiare: di solito la stessa chiavetta di SalvaDati (con Ventoy la copia va nella sua "
    "partizione, accanto alle ISO). Puoi usare anche un disco esterno USB: compare da solo nell'elenco a destra. "
    "Meglio exFAT o NTFS (FAT32 non accetta file oltre 4 GB).\n\n"
    "3. Premi \"Avvia la copia\". Sulla destinazione viene creata la cartella SalvaDati_<nome PC>_<data> "
    "con dentro una cartella per utente e il file Rapporto_SalvaDati.txt.\n\n"
    "Buono a sapersi\n"
    "- Il disco del PC viene aperto in sola lettura: nulla viene modificato.\n"
    "- Se la copia si interrompe, rifalla sullo stesso disco e scegli \"Riprendi\": copia solo i file mancanti.\n"
    "- Disco cifrato con BitLocker: doppio clic sulla riga e inserisci la chiave di ripristino (48 cifre).\n"
    "- I file OneDrive \"solo online\" non sono sul PC: si recuperano dal cloud con l'account dell'utente.\n"
    "- Strumenti > Terminale apre una shell; il comando salvadati-cli fa le stesse cose da riga di comando."
)


class App:
    def __init__(self, root, model=None, demo=False):
        self.root = root
        self.model = model or Model()
        self.demo = demo
        self.scanner = Scanner()
        self.scanner.start()
        self.checked = {}
        self.expanded = {}
        self.dest_key = None
        self.snap = None
        self.row_item = {}
        self.row_group = {}
        self.row_locked = {}
        self.shown = {}
        self.job = None
        self.job_dest = None
        self.refreshing = False
        self.last_sig = None
        self.health_text = {}
        self.verify = False
        self._speed = []
        self._dots = 0
        self._finished_for = None
        self.progress_frame = None
        self._uiq = queue.Queue()   # lavori per l'interfaccia chiesti dai thread in background
        sw, sh = root.winfo_screenwidth(), root.winfo_screenheight()
        self.scale = max(1.0, min(2.4, min(sh / 860.0, sw / 1280.0)))
        self._setup_style()
        self._build()
        root.protocol("WM_DELETE_WINDOW", self.ask_power)
        root.bind("<Control-plus>", lambda e: self.zoom(1.1))
        root.bind("<Control-minus>", lambda e: self.zoom(1 / 1.1))
        root.bind("<F5>", lambda e: self.start_refresh())
        root.bind("<F1>", lambda e: self.show_help())
        self.root.after(100, self.start_refresh)
        self.root.after(50, self._drain_ui)
        self.root.after(400, self.tick)
        self.root.after(3000, self.poll_devices)

    def ui(self, fn):
        """Esegue fn nel thread dell'interfaccia (Tk non va toccato dai thread in background)."""
        self._uiq.put(fn)

    def _drain_ui(self):
        try:
            while True:
                try:
                    fn = self._uiq.get_nowait()
                except queue.Empty:
                    break
                try:
                    fn()
                except tk.TclError:
                    LOG.debug("aggiornamento dell'interfaccia non riuscito", exc_info=True)
                except Exception:
                    LOG.exception("errore nell'interfaccia")
        finally:
            try:
                self.root.after(50, self._drain_ui)
            except tk.TclError:
                pass

    # ------------------------------------------------------------ stile
    def px(self, n):
        return int(round(n * self.scale))

    def _setup_style(self):
        I.MASTER = self.root
        fams = set(tkfont.families(self.root))
        body = "Inter SD" if "Inter SD" in fams else "DejaVu Sans"       # testo, come in Polaris
        brand = "Saira SD" if "Saira SD" in fams else body               # titoli e numeri, come in Polaris
        F = lambda size, bold=False, fam=body: tkfont.Font(family=fam, size=-self.px(size),
                                                           weight="bold" if bold else "normal")
        self.f_base, self.f_small, self.f_tiny = F(15), F(13), F(12)
        self.f_bold, self.f_h2 = F(15, True), F(20, True, brand)
        self.f_title = F(28, True, brand)
        self.f_big, self.f_huge, self.f_num = F(20, True, brand), F(38, True, brand), F(30, True, brand)
        self.f_btn = F(18, True)
        self.f_mono = tkfont.Font(family="DejaVu Sans Mono", size=-self.px(13))
        st = ttk.Style(self.root)
        st.theme_use("clam")
        st.configure(".", font=self.f_base, background=BG, foreground=TEXT)
        st.configure("TFrame", background=BG)
        st.configure("Card.TFrame", background=CARD)
        st.configure("Head.TFrame", background=NIGHT)
        st.configure("TLabel", background=BG, foreground=TEXT)
        st.configure("Muted.TLabel", background=BG, foreground=MUTED, font=self.f_small)
        st.configure("Head.TLabel", background=NIGHT, foreground=ON_NIGHT, font=self.f_title)
        st.configure("HeadSub.TLabel", background=NIGHT, foreground=ON_NIGHT2, font=self.f_small)
        st.configure("H2.TLabel", background=BG, foreground=TEXT, font=self.f_h2)
        st.configure("Big.TLabel", background=BG, foreground=TEXT, font=self.f_big)
        st.configure("Huge.TLabel", background=BG, foreground=TEXT, font=self.f_huge)
        st.configure("TButton", font=self.f_base, padding=(self.px(14), self.px(7)), background=SURF3,
                     foreground=TEXT, bordercolor=BORDER, lightcolor=SURF2, darkcolor=SURF3)
        st.map("TButton", background=[("active", "#d5e1ee"), ("disabled", SURF2)],
               foreground=[("disabled", FAINT)])
        st.configure("Accent.TButton", font=self.f_btn, foreground="#ffffff", background=NAVY,
                     bordercolor=NAVY, lightcolor=NAVY, darkcolor=NAVY, padding=(self.px(22), self.px(11)))
        st.map("Accent.TButton", background=[("disabled", "#cfd8e3"), ("active", NAVY_H)],
               foreground=[("disabled", SURF2)], bordercolor=[("disabled", "#cfd8e3")],
               lightcolor=[("disabled", "#cfd8e3"), ("active", NAVY_H)],
               darkcolor=[("disabled", "#cfd8e3"), ("active", NAVY_H)])
        st.configure("Head.TButton", background=NIGHT2, foreground=ON_NIGHT, font=self.f_base,
                     padding=(self.px(12), self.px(6)), bordercolor=NIGHT_LINE, lightcolor=NIGHT2, darkcolor=NIGHT2)
        st.map("Head.TButton", background=[("active", NIGHT3)], lightcolor=[("active", NIGHT3)],
               darkcolor=[("active", NIGHT3)])
        st.configure("Head.TMenubutton", background=NIGHT2, foreground=ON_NIGHT, font=self.f_base,
                     padding=(self.px(12), self.px(6)), bordercolor=NIGHT_LINE, arrowcolor=CYAN_T,
                     lightcolor=NIGHT2, darkcolor=NIGHT2)
        st.map("Head.TMenubutton", background=[("active", NIGHT3)], lightcolor=[("active", NIGHT3)],
               darkcolor=[("active", NIGHT3)])
        st.configure("Treeview", font=self.f_base, rowheight=self.px(31), background=CARD, fieldbackground=CARD,
                     foreground=TEXT, bordercolor=BORDER, lightcolor=CARD, darkcolor=BORDER)
        st.configure("Treeview.Heading", font=self.f_small, background=SURF2, foreground=MUTED,
                     bordercolor=BORDER, lightcolor=SURF2, darkcolor=BORDER, padding=(self.px(6), self.px(4)))
        st.map("Treeview.Heading", background=[("active", SURF3)])
        st.map("Treeview", background=[("selected", ACCENT_L)], foreground=[("selected", TEXT)])
        st.configure("TScrollbar", arrowsize=self.px(15), background=SURF3, troughcolor=SURF2,
                     bordercolor=BORDER, arrowcolor=MUTED, lightcolor=SURF3, darkcolor=SURF3)
        st.map("TScrollbar", background=[("active", "#d5e1ee")])
        s = self.px(22)
        self.ic = {}
        self._img_cache = {}
        self.img = {
            "on": I.checkbox(s, "on"), "off": I.checkbox(s, "off"), "tri": I.checkbox(s, "tri"),
            "dis": I.checkbox(s, "off", disabled=True),
            "r_on": I.radio(s, True), "r_off": I.radio(s, False),
            "b_ok": I.badge(self.px(40), OK, "ok"), "b_warn": I.badge(self.px(40), WARN, "warn"),
            "b_bad": I.badge(self.px(40), BAD, "warn"),
            "s_ok": I.badge(self.px(20), OK, "ok"), "s_warn": I.badge(self.px(20), WARN, "warn"),
            "s_bad": I.badge(self.px(20), BAD, "warn"), "s_run": I.badge(self.px(20), ACCENT, "run"),
            "s_wait": I.badge(self.px(20), "#a3b3c8", "ring"), "s_x": I.badge(self.px(20), BAD, "x"),
            "usb_big": I.icon("usb", self.px(56)), "lock": I.icon("lock", s),
            "cb_on": I.checkbox(self.px(24), "on"), "cb_off": I.checkbox(self.px(24), "off"),
        }
        # marchio STARNET come in Polaris: bianco sul fondo scuro della testata, blu e ciano sul chiaro
        self.brand_mark = asset("mark", self.px(50), self.root)
        self.brand_word = asset("labelr-dark", self.px(13), self.root)
        self.brand_word_light = asset("labelr-light", self.px(14), self.root)
        self.brand_icon = asset("markc", self.px(64), self.root)
        hs = self.px(34)
        self.step_img = {n: asset("step%s" % n, hs, self.root) for n in "123"}
        bs = self.px(30)
        self.start_img = (asset("stepc3", bs, self.root), asset("stepd3", bs, self.root))
        try:
            ico = asset("appicon", 64, self.root)
            if ico is not None:
                self.root.iconphoto(True, ico)
                self._ico = ico
        except tk.TclError:
            pass

    def icon(self, kind):
        if kind not in self.ic:
            self.ic[kind] = I.icon(kind, self.px(22))
        return self.ic[kind]

    def row_img(self, state, kind):
        key = (state, kind)
        if key not in self._img_cache:
            self._img_cache[key] = I.compose(self.img[state], self.icon(kind), gap=self.px(6))
        return self._img_cache[key]

    def zoom(self, f):
        self.scale = max(0.8, min(3.0, self.scale * f))
        for w in self.root.winfo_children():
            w.destroy()
        self.shown.clear()
        self._setup_style()
        self._build()
        if self.snap:
            self.populate()
        if self.job:
            self.show_progress()

    def _menu_style(self):
        return {"background": CARD, "foreground": TEXT, "activebackground": ACCENT_L, "activeforeground": TEXT,
                "relief": "solid", "borderwidth": 1, "activeborderwidth": 0, "disabledforeground": FAINT}

    def _step_head(self, parent, n, text):
        """Titolo di un passo: numero nell'esagono (come i passi del piano d'azione di Polaris) e testo."""
        img = self.step_img.get(n)
        if img is not None:
            tk.Label(parent, image=img, background=BG).pack(side="left", padx=(0, self.px(10)))
            ttk.Label(parent, text=text, style="H2.TLabel").pack(side="left")
        else:
            ttk.Label(parent, text="%s   %s" % (n, text), style="H2.TLabel").pack(side="left")

    # ------------------------------------------------------------ struttura della finestra
    def _build(self):
        root = self.root
        root.configure(background=BG)
        head = ttk.Frame(root, style="Head.TFrame", padding=(self.px(16), self.px(8)))
        head.pack(side="top", fill="x")
        mb2 = ttk.Menubutton(head, text="Spegni", style="Head.TMenubutton")
        m2 = tk.Menu(mb2, tearoff=0, font=self.f_base, **self._menu_style())
        m2.add_command(label="Spegni il PC", command=lambda: self.power("poweroff"))
        m2.add_command(label="Riavvia il PC", command=lambda: self.power("reboot"))
        mb2["menu"] = m2
        mb2.pack(side="right", padx=(self.px(8), 0))
        mb = ttk.Menubutton(head, text="Strumenti", style="Head.TMenubutton")
        m = tk.Menu(mb, tearoff=0, font=self.f_base, **self._menu_style())
        m.add_command(label="Aggiorna l'elenco dei dischi   (F5)", command=self.start_refresh)
        m.add_command(label="Informazioni sui dischi...", command=self.show_disks)
        m.add_separator()
        m.add_command(label="Terminale", command=lambda: self.spawn(["xterm"]))
        m.add_command(label="File manager (Midnight Commander)",
                      command=lambda: self.spawn(["xterm", "-T", "Midnight Commander", "-e", "mc", "/run/salvadati"]))
        m.add_command(label="Registro di SalvaDati", command=self.show_log)
        m.add_separator()
        m.add_command(label="Testo piu' grande   (Ctrl +)", command=lambda: self.zoom(1.1))
        m.add_command(label="Testo piu' piccolo  (Ctrl -)", command=lambda: self.zoom(1 / 1.1))
        m.add_separator()
        m.add_command(label="Informazioni su SalvaDati", command=self.about)
        mb["menu"] = m
        mb.pack(side="right", padx=(self.px(8), 0))
        ttk.Button(head, text="Aiuto (F1)", style="Head.TButton", command=self.show_help).pack(side="right")

        if self.brand_mark is not None:
            self.head_mark = tk.Label(head, image=self.brand_mark, background=NIGHT)
            self.head_mark.pack(side="left", padx=(0, self.px(12)))
        left = ttk.Frame(head, style="Head.TFrame")
        left.pack(side="left")
        ttk.Label(left, text="SalvaDati", style="Head.TLabel").pack(anchor="w")
        sub = tk.Frame(left, background=NIGHT)
        sub.pack(anchor="w")
        if self.brand_word is not None:
            tk.Label(sub, image=self.brand_word, background=NIGHT).pack(side="left", padx=(self.px(1), self.px(10)))
        wide = self.root.winfo_screenwidth() >= self.px(1250)
        ttk.Label(sub, text=("Copia delle cartelle utente di Windows  \u00b7  il disco del PC viene solo letto, "
                             "mai modificato") if wide else "Copia delle cartelle utente di Windows",
                  style="HeadSub.TLabel").pack(side="left")
        # barra inferiore impacchettata PRIMA del corpo: resta sempre visibile anche su schermi piccoli
        self.bottom = tk.Frame(root, background=CARD, highlightthickness=1, highlightbackground=BORDER)
        self.bottom.pack(side="bottom", fill="x")
        inner = tk.Frame(self.bottom, background=CARD)
        inner.pack(fill="x", padx=self.px(18), pady=self.px(10))
        self.sum_icon = tk.Label(inner, image=self.img["s_wait"], background=CARD)
        self.sum_icon.pack(side="left", padx=(0, self.px(10)))
        txt = tk.Frame(inner, background=CARD)
        txt.pack(side="left", fill="x", expand=True)
        self.summary = tk.Label(txt, text="", font=self.f_big, background=CARD, foreground=TEXT, anchor="w")
        self.summary.pack(anchor="w", fill="x")
        self.summary2 = tk.Label(txt, text="", font=self.f_small, background=CARD, foreground=MUTED, anchor="w")
        self.summary2.pack(anchor="w", fill="x")
        on, off = self.start_img
        if on is not None and off is not None:
            self.btn_start = ttk.Button(inner, text="Avvia la copia", style="Accent.TButton", command=self.start_copy,
                                        image=(on, "disabled", off), compound="left")
        else:
            self.btn_start = ttk.Button(inner, text="3   Avvia la copia", style="Accent.TButton",
                                        command=self.start_copy)
        self.btn_start.pack(side="right")
        self.btn_start.state(["disabled"])

        self.body = ttk.Frame(root, padding=(self.px(18), self.px(12), self.px(18), self.px(10)))
        self.body.pack(fill="both", expand=True)
        self.main = ttk.Frame(self.body)
        self.main.pack(fill="both", expand=True)
        self.main.columnconfigure(0, weight=62, uniform="c")
        self.main.columnconfigure(1, weight=38, uniform="c")
        self.main.rowconfigure(1, weight=1)

        # --- colonna 1: cosa copiare
        h1 = ttk.Frame(self.main)
        h1.grid(row=0, column=0, sticky="ew", padx=(0, self.px(16)), pady=(0, self.px(8)))
        self._step_head(h1, "1", "Cosa copiare")
        self.sel_buttons = ttk.Frame(h1)
        self.sel_buttons.pack(side="right")
        ttk.Button(self.sel_buttons, text="Tutto", command=lambda: self.set_all(True)).pack(side="left")
        ttk.Button(self.sel_buttons, text="Nulla", command=lambda: self.set_all(False)).pack(
            side="left", padx=(self.px(6), 0))
        c1 = ttk.Frame(self.main)
        c1.grid(row=1, column=0, sticky="nsew", padx=(0, self.px(16)))
        c1.rowconfigure(0, weight=1)
        c1.columnconfigure(0, weight=1)
        self.tree = ttk.Treeview(c1, columns=("size", "files", "note"), selectmode="browse", height=4)
        self.tree.heading("#0", text="Cartelle  (clic per includere o escludere)", anchor="w")
        self.tree.heading("size", text="Dimensione", anchor="e")
        self.tree.heading("files", text="File", anchor="e")
        self.tree.heading("note", text="Note", anchor="w")
        self.tree.column("#0", width=self.px(360), minwidth=self.px(200), stretch=True)
        self.tree.column("size", width=self.px(120), minwidth=self.px(70), stretch=False, anchor="e")
        self.tree.column("files", width=self.px(66), minwidth=self.px(50), stretch=False, anchor="e")
        self.tree.column("note", width=self.px(220), minwidth=self.px(80), stretch=True)
        self.tree.tag_configure("group", font=self.f_bold)
        self.tree.tag_configure("dis", foreground=FAINT)
        self.tree.tag_configure("locked", foreground=WARN, font=self.f_bold)
        self.tree.tag_configure("msg", foreground=MUTED)
        self.tree.tag_configure("muted", foreground=MUTED)
        vs = ttk.Scrollbar(c1, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscrollcommand=vs.set)
        self.tree.grid(row=0, column=0, sticky="nsew")
        vs.grid(row=0, column=1, sticky="ns")
        self.tree.bind("<Configure>", self.on_tree_resize)
        self.tree.bind("<Button-1>", self.on_tree_click)
        self.tree.bind("<Double-1>", self.on_tree_double)
        self.tree.bind("<space>", self.on_tree_space)
        self.tree.bind("<<TreeviewSelect>>", self.on_tree_select)
        self.tree.bind("<<TreeviewOpen>>", lambda e: self._remember_open(True))
        self.tree.bind("<<TreeviewClose>>", lambda e: self._remember_open(False))
        self.tree.insert("", "end", iid="searching", text="  Ricerca di Windows e dei dischi in corso", tags=("msg",))
        # pannello dettagli della riga selezionata
        self.detail = tk.Frame(c1, background=CARD, highlightthickness=1, highlightbackground=BORDER)
        self.detail.grid(row=1, column=0, columnspan=2, sticky="ew", pady=(self.px(8), 0))
        self.detail_title = tk.Label(self.detail, text="Seleziona una riga per vedere i dettagli", font=self.f_bold,
                                     background=CARD, foreground=TEXT, anchor="w", justify="left")
        self.detail_title.pack(fill="x", padx=self.px(12), pady=(self.px(8), 0))
        self.detail_text = tk.Label(self.detail, text="", font=self.f_small, background=CARD, foreground=MUTED,
                                    anchor="w", justify="left", wraplength=self.px(700))
        self.detail_text.pack(fill="x", padx=self.px(12), pady=(self.px(2), self.px(8)))
        self.unlock_bar = ttk.Frame(c1)
        self.btn_unlock = ttk.Button(self.unlock_bar, text="Sblocca BitLocker...", command=self.unlock_dialog)
        self.btn_unlock.pack(side="left")
        self.hints = ttk.Frame(c1)
        self.hints.grid(row=3, column=0, columnspan=2, sticky="ew", pady=(self.px(6), 0))

        # --- colonna 2: dove copiare
        h2 = ttk.Frame(self.main)
        h2.grid(row=0, column=1, sticky="ew", pady=(0, self.px(8)))
        self._step_head(h2, "2", "Dove copiare")
        ttk.Button(h2, text="Aggiorna", command=self.start_refresh).pack(side="right")
        c2 = ttk.Frame(self.main)
        c2.grid(row=1, column=1, sticky="nsew")
        c2.rowconfigure(0, weight=1)
        c2.columnconfigure(0, weight=1)
        outer = tk.Frame(c2, background=CARD, highlightthickness=1, highlightbackground=BORDER)
        outer.grid(row=0, column=0, sticky="nsew")
        outer.rowconfigure(0, weight=1)
        outer.columnconfigure(0, weight=1)
        self.dcanvas = tk.Canvas(outer, background=CARD, highlightthickness=0, borderwidth=0, height=self.px(120))
        self.dcanvas.grid(row=0, column=0, sticky="nsew")
        dvs = ttk.Scrollbar(outer, orient="vertical", command=self.dcanvas.yview)
        dvs.grid(row=0, column=1, sticky="ns")
        self.dcanvas.configure(yscrollcommand=dvs.set)
        self.dlist = tk.Frame(self.dcanvas, background=CARD)
        self._dwin = self.dcanvas.create_window(0, 0, window=self.dlist, anchor="nw")
        self.dlist.bind("<Configure>", lambda e: self.dcanvas.configure(scrollregion=self.dcanvas.bbox("all")))
        self.dcanvas.bind("<Configure>", lambda e: self.dcanvas.itemconfigure(self._dwin, width=e.width))
        self.dcards = []
        tk.Label(self.dlist, text="Ricerca dei dischi in corso...", font=self.f_base, background=CARD,
                 foreground=MUTED).pack(pady=self.px(30))
        opt = tk.Frame(c2, background=BG)
        opt.grid(row=1, column=0, sticky="ew", pady=(self.px(12), 0))
        self.cb_verify = tk.Label(opt, image=self.img["cb_off"], text="  Verifica i file dopo la copia (piu' lento)",
                                  compound="left", background=BG, foreground=TEXT, font=self.f_base, cursor="hand2")
        self.cb_verify.pack(anchor="w")
        self.cb_verify.bind("<Button-1>", lambda e: self.toggle_verify())
        self.verify_hint = ttk.Label(opt, text="Rilegge dal disco esterno ogni file copiato e lo confronta con "
                                               "l'originale; crea anche un file di impronte MD5.",
                                     style="Muted.TLabel", wraplength=self.px(420), justify="left")
        self.verify_hint.pack(anchor="w", padx=(self.px(32), 0))

    def toggle_verify(self):
        self.verify = not self.verify
        self.cb_verify.configure(image=self.img["cb_on" if self.verify else "cb_off"])

    def on_tree_resize(self, ev):
        w = ev.width - self.px(4)
        if w < 200:
            return
        size_w, files_w = self.px(100), self.px(66)
        rest = max(100, w - size_w - files_w)
        frac = 0.64 if w < self.px(1000) else 0.56
        self.tree.column("#0", width=int(rest * frac))
        self.tree.column("size", width=size_w)
        self.tree.column("files", width=files_w)
        self.tree.column("note", width=rest - int(rest * frac))
        self.detail_text.configure(wraplength=max(200, ev.width - self.px(30)))
        for w_ in self.hints.winfo_children():
            for lab in w_.winfo_children():
                if isinstance(lab, tk.Label) and lab.cget("text"):
                    lab.configure(wraplength=max(200, ev.width - self.px(70)))

    def _remember_open(self, state):
        iid = self.tree.focus()
        key = getattr(self, "_group_keys", {}).get(iid)
        if key:
            self.expanded[key] = state

    # ------------------------------------------------------------ rilevamento dischi
    def start_refresh(self):
        if self.refreshing or (self.job and not self.job.done_event.is_set()):
            return
        self.refreshing = True
        self.summary2.configure(text="Rilevamento dei dischi in corso...")

        def work():
            try:
                snap = self.model.refresh()
            except Exception:
                LOG.exception("rilevamento fallito")
                snap = None
            self.ui(lambda: self.refresh_done(snap))
        threading.Thread(target=work, name="rilevamento", daemon=True).start()

    def refresh_done(self, snap):
        self.refreshing = False
        self.last_sig = D.device_signature()
        if snap is None:
            self.summary2.configure(text="Errore nel rilevamento (Strumenti > Registro di SalvaDati)")
            return
        self.snap = snap
        if self.job is None:
            self.populate()
            self.request_scans()
        threading.Thread(target=self._health_worker, args=(snap,), name="smart", daemon=True).start()

    def poll_devices(self):
        try:
            if not self.refreshing and not (self.job and not self.job.done_event.is_set()):
                sig = D.device_signature()
                if self.last_sig is not None and sig != self.last_sig:
                    LOG.info("dispositivi cambiati: nuovo rilevamento")
                    self.start_refresh()
        finally:
            self.root.after(3000, self.poll_devices)

    def _health_worker(self, snap):
        for kname in snap.source_disks:
            disk = next((d for d in snap.disks if d.kname == kname), None)
            if disk is None:
                continue
            try:
                level, text = self.model.disk_health(disk)
            except Exception:
                LOG.exception("SMART")
                continue
            self.health_text[kname] = (level, "%s: %s" % (disk.name, text))
        self.ui(self.show_hints)

    # ------------------------------------------------------------ elenco delle cartelle
    def is_checked(self, it):
        if not it.available:
            return False
        return self.checked.setdefault(it.key, it.default_checked)

    def populate(self):
        snap = self.snap
        t = self.tree
        for iid in t.get_children(""):
            t.delete(iid)
        self.row_item.clear()
        self.row_group.clear()
        self.row_locked.clear()
        self.shown.clear()
        self._group_keys = {}
        self._group_kind = {}
        self._group_user = {}
        n = 0
        many = sum(len(i.users) for i in snap.installs) > 3
        for v in snap.locked:
            n += 1
            iid = "l%d" % n
            info = v.bitlocker_info or {}
            t.insert("", "end", iid=iid, image=self.img["lock"],
                     text="  Partizione cifrata BitLocker (%s, %s)" % (fmt_size(v.size), v.disk.name),
                     values=("", "", "doppio clic per sbloccarla"), tags=("locked",))
            self.row_locked[iid] = v
        for inst in snap.installs:
            n += 1
            gid = "g%d" % n
            title = "%s  \u00b7  %s  \u00b7  %s:" % (inst.label, inst.computer_name or "PC", inst.letter)
            t.insert("", "end", iid=gid, text="  " + title, tags=("group",),
                     open=self.expanded.get(inst.key, not inst.is_old))
            self._group_keys[gid] = inst.key
            self._group_kind[gid] = "windows"
            self.row_group[gid] = []
            for u in inst.users + ([inst.public] if inst.public else []):
                n += 1
                uid = "u%d" % n
                info = []
                if u.account and u.account.casefold() != u.name.casefold() and not u.is_public:
                    info.append(u.account)
                elif u.last_use and not u.is_public:
                    info.append("ultimo uso %s" % fmt_date(u.last_use))
                ukey = inst.key + "|" + u.path
                self._group_user[uid] = u
                t.insert(gid, "end", iid=uid, text="  " + (u.display if u.is_public else u.name),
                         tags=("group",), values=("", "", "  \u00b7  ".join(info)),
                         open=self.expanded.get(ukey, not (u.is_public or many or inst.is_old)))
                self._group_keys[uid] = ukey
                self._group_kind[uid] = "public" if u.is_public else "user"
                self.row_group[gid].append(uid)
                self.row_group[uid] = []
                for it in u.items:
                    n += 1
                    iid = "i%d" % n
                    t.insert(uid, "end", iid=iid, text="  " + it.label, tags=(() if it.available else ("dis",)))
                    self.row_item[iid] = it
                    self.row_group[uid].append(iid)
                if not u.items:
                    n += 1
                    t.insert(uid, "end", iid="m%d" % n, text="  nessuna cartella trovata", tags=("msg",))
            if inst.root_item:
                n += 1
                iid = "i%d" % n
                t.insert(gid, "end", iid=iid, text="  " + inst.root_item.label)
                self.row_item[iid] = inst.root_item
                self.row_group[gid].append(iid)
        if snap.partition_items:
            n += 1
            gid = "g%d" % n
            t.insert("", "end", iid=gid, text="  Altre partizioni dei dischi interni", tags=("group",),
                     open=self.expanded.get("partizioni", True))
            self._group_keys[gid] = "partizioni"
            self._group_kind[gid] = "partition"
            self.row_group[gid] = []
            for it in snap.partition_items:
                n += 1
                iid = "i%d" % n
                t.insert(gid, "end", iid=iid, text="  " + it.label)
                self.row_item[iid] = it
                self.row_group[gid].append(iid)
        if snap.locked:
            self.unlock_bar.grid(row=2, column=0, columnspan=2, sticky="w", pady=(self.px(6), 0))
        else:
            self.unlock_bar.grid_forget()
        if not snap.installs and not snap.locked and not snap.partition_items:
            t.insert("", "end", text="  Nessuna installazione di Windows trovata.", tags=("msg",))
            t.insert("", "end", text="  Leggi i suggerimenti qui sotto, oppure Strumenti > Informazioni sui dischi.",
                     tags=("msg",))
        self.update_rows(force=True)
        self.populate_dests()
        self.show_hints()

    def group_items(self, gid):
        out = []
        for c in self.row_group.get(gid, []):
            if c in self.row_item:
                out.append(self.row_item[c])
            elif c in self.row_group:
                out.extend(self.group_items(c))
        return out

    def group_kind(self, gid):
        return getattr(self, "_group_kind", {}).get(gid, "windows")

    def item_texts(self, it):
        if it.kind == "partition" and not self.is_checked(it) and it.scan_state != "done":
            size = ("usati %s" % fmt_size(it.estimate)) if it.estimate is not None else ""
            return size, "", it.short
        if it.scan_state == "done":
            size, files = fmt_size(it.bytes), fmt_int(it.files)
        elif it.scan_state == "running":
            size, files = (fmt_size(it.bytes) + "...") if it.bytes else "calcolo...", ""
        elif it.scan_state == "error":
            size, files = "errore", ""
        elif self.is_checked(it):
            size, files = "in attesa", ""
        else:
            size, files = "", ""
        extra = []
        if it.scan_state == "done":
            if it.files == 0 and it.available:
                extra.append("vuota")
            if it.online_files:
                extra.append("%s solo online" % fmt_int(it.online_files))
            if it.unsupported:
                extra.append("%s OneDrive non leggibili" % fmt_int(it.unsupported))
            if it.errors:
                extra.append("%s non leggibili" % fmt_int(it.errors))
            dest = self.current_dest()
            if it.big_files and dest is not None and dest.fstype == "vfat":
                extra.append("%d file > 4 GB (FAT32!)" % it.big_files)
        note = "  \u00b7  ".join(extra + ([it.short] if it.short else []))
        return size, files, note

    def update_rows(self, force=False):
        t = self.tree
        for iid, it in self.row_item.items():
            size, files, note = self.item_texts(it)
            state = "dis" if not it.available else ("on" if self.is_checked(it) else "off")
            img = self.row_img(state, it.icon)
            key = (state, size, files, note)
            if force or self.shown.get(iid) != key:
                self.shown[iid] = key
                t.item(iid, image=img, values=(size, files, note))
        for gid in self.row_group:
            its = [i for i in self.group_items(gid) if i.available]
            on = [i for i in its if self.is_checked(i)]
            if not its:
                state = "dis"
            elif len(on) == len(its):
                state = "on"
            elif on:
                state = "tri"
            else:
                state = "off"
            done = all(i.scan_state == "done" for i in on)
            tot = sum(i.bytes for i in on)
            files = sum(i.files for i in on)
            size = (fmt_size(tot) if done else ("%s..." % fmt_size(tot) if tot else "...")) if on else ""
            key = (state, size, fmt_int(files) if on and done else "")
            if force or self.shown.get(gid) != key:
                self.shown[gid] = key
                vals = list(t.item(gid, "values") or ("", "", ""))
                while len(vals) < 3:
                    vals.append("")
                t.item(gid, image=self.row_img(state, self.group_kind(gid)), values=(size, key[2], vals[2]))
        self.update_summary()

    def on_tree_click(self, ev):
        t = self.tree
        iid = t.identify_row(ev.y)
        if not iid:
            return
        if "indicator" in str(t.identify_element(ev.x, ev.y)):
            return  # freccia apri/chiudi
        self.toggle_row(iid)

    def on_tree_space(self, ev):
        sel = self.tree.selection()
        if sel:
            self.toggle_row(sel[0])
        return "break"

    def toggle_row(self, iid):
        if iid in self.row_locked:
            return
        if iid in self.row_item:
            it = self.row_item[iid]
            if not it.available:
                return
            self.checked[it.key] = not self.is_checked(it)
            if self.checked[it.key]:
                self.scanner.request([it], front=True)
        elif iid in self.row_group:
            its = [i for i in self.group_items(iid) if i.available]
            new = not all(self.is_checked(i) for i in its)
            for i in its:
                self.checked[i.key] = new
            if new:
                self.scanner.request(its, front=True)
        self.update_rows()

    def on_tree_double(self, ev):
        iid = self.tree.identify_row(ev.y)
        if iid in self.row_locked:
            self.unlock_dialog(self.row_locked[iid])

    def on_tree_select(self, ev=None):
        sel = self.tree.selection()
        if not sel:
            return
        iid = sel[0]
        if iid in self.row_item:
            it = self.row_item[iid]
            lines = []
            for p in it.parts[:3]:
                lines.append("Da: " + p.win)
            if len(it.parts) > 3:
                lines.append("... e altre %d posizioni" % (len(it.parts) - 3))
            if it.note:
                lines.append(it.note)
            if it.scan_state == "done":
                s = "%s in %s file" % (fmt_size(it.bytes), fmt_int(it.files))
                if it.online_files:
                    s += "  \u00b7  %s file solo online (%s) restano nel cloud" % (fmt_int(it.online_files),
                                                                                   fmt_size(it.online_bytes))
                lines.append(s)
            self.detail_title.configure(text="%s  \u2014  %s" % (getattr(it, "owner_label", "") or "", it.label)
                                        if getattr(it, "owner_label", "") else it.label)
            self.detail_text.configure(text="\n".join(lines))
        elif iid in self.row_locked:
            v = self.row_locked[iid]
            info = v.bitlocker_info or {}
            prot = ", ".join(p.replace("VMK protected with ", "") for p in info.get("protections", []))
            self.detail_title.configure(text="Partizione %s cifrata con BitLocker" % v.kname)
            self.detail_text.configure(text="%s%s\nDoppio clic sulla riga (o il pulsante qui sotto) per inserire "
                                            "la chiave di ripristino." % (
                                                ("Descrizione: %s.  " % info["description"]) if info.get("description") else "",
                                                ("Protezioni: %s." % prot) if prot else ""))
        else:
            self.detail_title.configure(text=self.tree.item(iid, "text").strip())
            its = [i for i in self.group_items(iid) if i.available]
            on = [i for i in its if self.is_checked(i)]
            lines = []
            u = self._group_user.get(iid)
            if u is not None:
                lines.append("Profilo: %s" % u.win_path)
                if u.account:
                    lines.append("Account: %s" % u.account)
                if u.last_use and not u.is_public:
                    lines.append("Ultimo utilizzo: %s" % fmt_date(u.last_use))
            if its:
                lines.append("%d voci su %d selezionate: clic sulla riga per includerle o escluderle tutte."
                             % (len(on), len(its)))
            self.detail_text.configure(text="\n".join(lines))

    def set_all(self, value):
        for it in self.row_item.values():
            if it.available and (it.kind != "partition" or not value):
                self.checked[it.key] = value
        if value:
            self.request_scans()
        self.update_rows()

    def request_scans(self):
        order = {"folder": 0, "onedrive": 1, "profile": 2, "extra": 3, "root": 4, "partition": 5}
        items = [it for it in self.row_item.values() if self.is_checked(it) and it.scan_state in ("pending", "error")]
        items.sort(key=lambda i: order.get(i.kind, 9))
        self.scanner.request(items)

    def show_hints(self):
        for w in self.hints.winfo_children():
            w.destroy()
        if not self.snap:
            return
        msgs = []
        for kname, (level, text) in sorted(self.health_text.items()):
            if level in ("bad", "warn"):
                msgs.append((level, "ATTENZIONE - " + text))
        for h in self.snap.hints:
            msgs.append(("warn", h))
        for inst in self.snap.installs:
            for n in inst.notes:
                msgs.append(("info", n))
        if len(msgs) > 3:
            extra = len(msgs) - 2
            msgs = msgs[:2] + [("info", "Altri %d avvisi in Strumenti > Registro di SalvaDati." % extra)]
        width = max(200, self.tree.winfo_width() - self.px(60)) if self.tree.winfo_width() > 10 else self.px(700)
        for level, text in msgs:
            bg, fg = {"bad": NOTE_BAD, "warn": NOTE_WARN, "info": NOTE_INFO}[level]
            img = {"bad": "s_bad", "warn": "s_warn", "info": "s_wait"}[level]
            f = tk.Frame(self.hints, background=bg)
            f.pack(fill="x", pady=(0, self.px(4)))
            tk.Label(f, image=self.img[img], background=bg).pack(side="left", padx=(self.px(8), self.px(6)),
                                                                pady=self.px(6), anchor="n")
            tk.Label(f, text=text, font=self.f_small, background=bg, foreground=fg, justify="left", anchor="w",
                     wraplength=width).pack(side="left", fill="x", expand=True, pady=self.px(6))

    # ------------------------------------------------------------ destinazioni (schede)
    def populate_dests(self):
        for w in self.dlist.winfo_children():
            w.destroy()
        self.dcards = []
        dests = self.snap.dests if self.snap else []
        if self.dest_key and not any(v.key == self.dest_key for v in dests):
            self.dest_key = None
        if self.dest_key is None:
            # di norma la copia va sulla stessa chiavetta da cui e' partito SalvaDati
            boot = [v for v in dests if v.disk.is_boot and (v.free or 0) > 0]
            ext = [v for v in dests if v.disk.is_external and not v.disk.is_boot]
            pick = boot[0] if boot else (max(ext, key=lambda v: v.free or 0) if ext else None)
            if pick is not None:
                self.dest_key = pick.key
        prep = self.snap.boot_prepare if self.snap else None
        if prep is not None:
            self._prepare_card(prep)
        if not dests and prep is None:
            box = tk.Frame(self.dlist, background=CARD)
            box.pack(fill="x", pady=self.px(24))
            tk.Label(box, image=self.img["usb_big"], background=CARD).pack()
            tk.Label(box, text="Collega un disco esterno USB", font=self.f_bold, background=CARD,
                     foreground=TEXT).pack(pady=(self.px(10), 0))
            self.wait_label = tk.Label(box, text="lo trovo da solo in pochi secondi", font=self.f_small,
                                       background=CARD, foreground=MUTED)
            self.wait_label.pack()
            tk.Label(box, text="Consigliato exFAT o NTFS. La copia puo' andare anche sulla chiavetta di SalvaDati, "
                               "se ci e' stato copiato con Ventoy o con Rufus in modalita' ISO.", font=self.f_tiny,
                     background=CARD, foreground=MUTED, wraplength=self.px(380), justify="center").pack(
                pady=(self.px(10), 0))
        for v in dests:
            self.dcards.append(DestCard(self, self.dlist, v))
        self.update_summary()

    def _prepare_card(self, disk):
        """Chiavetta scritta in modalita' immagine (DD): lo spazio dopo SalvaDati non e' ancora utilizzabile."""
        f = tk.Frame(self.dlist, background=SURF2, highlightthickness=2, highlightbackground=BORDER)
        f.pack(fill="x", padx=self.px(8), pady=(self.px(8), 0))
        top = tk.Frame(f, background=SURF2)
        top.pack(fill="x", padx=self.px(10), pady=(self.px(8), 0))
        tk.Label(top, image=self.icon("usb"), background=SURF2).pack(side="left")
        tk.Label(top, text=" " + disk.name, font=self.f_bold, background=SURF2, foreground=TEXT, anchor="w").pack(
            side="left", fill="x", expand=True)
        tk.Label(top, text=" questa chiavetta ", font=self.f_tiny, background=SURF3, foreground=TEXT2).pack(
            side="right")
        tk.Label(f, text="%s non ancora usati. Si possono preparare per la copia: diventano una partizione exFAT "
                         "\"%s\", leggibile anche da Windows. SalvaDati sulla chiavetta resta com'e'."
                         % (fmt_size(disk.free_tail), D.DATA_LABEL), font=self.f_small, background=SURF2,
                 foreground=MUTED, anchor="w", justify="left", wraplength=self.px(380)).pack(
            fill="x", padx=(self.px(40), self.px(10)), pady=(self.px(2), 0))
        b = ttk.Button(f, text="Prepara la chiavetta per la copia", command=lambda: self.prepare_boot_space(disk))
        b.pack(anchor="w", padx=(self.px(40), self.px(10)), pady=(self.px(8), self.px(10)))

    def prepare_boot_space(self, disk):
        r = self.ask("Prepara la chiavetta",
                     "Sulla chiavetta %s creo una partizione exFAT \"%s\" di %s nello spazio non usato.\n\n"
                     "SalvaDati resta avviabile e non si perde nulla: si usa solo lo spazio vuoto."
                     % (disk.name, D.DATA_LABEL, fmt_size(disk.free_tail)), ["Prepara", "Annulla"])
        if r != "Prepara":
            return
        self.root.configure(cursor="watch")
        self.summary2.configure(text="Preparazione della chiavetta in corso...")

        def work():
            try:
                path, err = self.model.create_boot_space(disk)
            except Exception as e:
                LOG.exception("preparazione della chiavetta")
                path, err = None, str(e)
            self.ui(lambda: self._prepared(path, err))
        threading.Thread(target=work, name="prepara", daemon=True).start()

    def _prepared(self, path, err):
        self.root.configure(cursor="")
        if not path:
            self.ask("Chiavetta non preparata", "Non sono riuscito a preparare la chiavetta: %s" % err, ["OK"])
        self.dest_key = None
        self.start_refresh()

    def current_dest(self):
        if not self.snap or not self.dest_key:
            return None
        return next((v for v in self.snap.dests if v.key == self.dest_key), None)

    def select_dest(self, vol):
        self.dest_key = vol.key
        for c in self.dcards:
            c.refresh()
        self.update_rows(force=True)

    # ------------------------------------------------------------ riepilogo
    def selected_items(self):
        out, seen = [], set()
        for it in self.row_item.values():
            if self.is_checked(it) and it.key not in seen:
                seen.add(it.key)
                out.append(it)
        return out

    def selection_bytes(self):
        items = self.selected_items()
        return sum(i.bytes for i in items), all(i.scan_state == "done" for i in items)

    def update_summary(self):
        items = self.selected_items()
        dest = self.current_dest()
        tot, done = self.selection_bytes()
        files = sum(i.files for i in items)
        icon = "s_wait"
        if not items:
            self.summary.configure(text="Nessuna cartella selezionata")
        elif done:
            self.summary.configure(text="Da copiare: %s  (%s file)" % (fmt_size(tot), fmt_int(files)))
        else:
            self.summary.configure(text="Da copiare: almeno %s  (calcolo in corso...)" % fmt_size(tot))
        s2 = ""
        if dest is not None:
            free = dest.free
            s2 = "su %s  \u00b7  %s liberi" % (dest.disk.name, fmt_size(free) if free is not None else "?")
            if items and done and free is not None:
                if tot > free:
                    s2 += "  \u00b7  SPAZIO INSUFFICIENTE"
                    icon = "s_bad"
                else:
                    icon = "s_ok"
        elif self.snap:
            s2 = "scegli il disco di destinazione a destra"
        if not self.refreshing:
            self.summary2.configure(text=s2)
        self.sum_icon.configure(image=self.img[icon])
        ok = bool(items) and dest is not None and not self.refreshing
        self.btn_start.state(["!disabled"] if ok else ["disabled"])
        for c in self.dcards:
            c.update_bar()

    def tick(self):
        try:
            if self.job is None:
                if self.row_item:
                    self.update_rows()
                self._dots = (self._dots + 1) % 4
                if self.tree.exists("searching"):
                    self.tree.item("searching", text="  Ricerca di Windows e dei dischi in corso" + "." * self._dots)
                wl = getattr(self, "wait_label", None)
                if wl is not None and wl.winfo_exists():
                    wl.configure(text="lo trovo da solo in pochi secondi" + "." * self._dots)
            else:
                self.update_progress()
        except Exception:
            LOG.exception("aggiornamento interfaccia")
        self.root.after(400, self.tick)

    # ------------------------------------------------------------ BitLocker
    def unlock_dialog(self, vol=None):
        if vol is None:
            if not self.snap or not self.snap.locked:
                return
            vol = self.snap.locked[0]
        UnlockDialog(self, vol)

    # ------------------------------------------------------------ avvio della copia
    def start_copy(self):
        items = self.selected_items()
        dest = self.current_dest()
        if not items or dest is None:
            return
        src_disks = {i.volume.disk.kname for i in items if getattr(i, "volume", None) is not None}
        if dest.disk.kname in src_disks:
            self.ask("Destinazione non valida", "Il disco di destinazione contiene anche una partizione che hai "
                     "scelto di copiare. Scegli un altro disco.", ["OK"])
            return
        tot, done = self.selection_bytes()
        if done and dest.free is not None and tot > dest.free:
            self.ask("Spazio insufficiente", "Servono %s ma su %s ci sono solo %s liberi.\n\nDeseleziona "
                     "qualche cartella oppure usa un disco piu' grande." % (fmt_size(tot), dest.disk.name,
                                                                          fmt_size(dest.free)), ["OK"])
            return
        if dest.fstype == "vfat":
            big = sum(i.big_files for i in items)
            if big:
                r = self.ask("Disco FAT32", "Il disco di destinazione e' FAT32: %d file piu' grandi di 4 GB "
                             "non potranno essere copiati (saranno elencati nel rapporto).\n\nPer copiarli serve un "
                             "disco exFAT o NTFS." % big, ["Continua comunque", "Annulla"])
                if r != "Continua comunque":
                    return
        self.root.configure(cursor="watch")
        self.root.update_idletasks()
        try:
            ok, msg, code = self.model.prepare_destination(dest)
            if not ok and code == "dirty":
                r = self.ask("Disco da sistemare", "Il disco %s (NTFS) non e' stato rimosso in sicurezza da Windows "
                             "e non si puo' scrivere.\n\nPosso sistemarlo (ntfsfix): i dati restano, Windows fara' un "
                             "controllo del disco al prossimo collegamento." % dest.disk.name,
                             ["Sistema e continua", "Annulla"])
                if r != "Sistema e continua":
                    return
                fok, fmsg = self.model.fix_destination(dest)
                ok, msg, code = self.model.prepare_destination(dest) if fok else (False, fmsg, "")
            if not ok:
                self.ask("Destinazione non utilizzabile", "Non riesco a scrivere su %s:\n%s" % (dest.disk.name, msg),
                         ["OK"])
                return
        finally:
            self.root.configure(cursor="")
        meta = plan_meta(items, dest, self.snap)
        folder = backup_folder_name(meta["pc"], dest.mnt)
        prev = find_previous(dest.mnt, meta["pc"])
        if prev:
            name, esito, ts = prev[0]
            r = self.ask("Copia gia' presente", "Su questo disco c'e' gia' una copia di %s del %s (%s).\n\n"
                         "Riprendi: aggiorna quella cartella copiando solo i file mancanti o modificati.\n"
                         "Nuova copia: crea una cartella nuova." % (meta["pc"], fmt_datetime(ts), esito),
                         ["Riprendi", "Nuova copia", "Annulla"])
            if r in ("Annulla", None):
                return
            if r == "Riprendi":
                folder = name
        self.scanner.paused = True
        markers = (".ventoyignore",) if dest.disk.boot_mode == "ventoy" else ()   # Ventoy non elenca le ISO copiate
        self.job = CopyJob(build_plan(items), dest.mnt, folder, meta, dest.fstype, verify=self.verify,
                           markers=markers)
        self.job_dest = dest
        self._speed = []
        self._finished_for = None
        self.job.start()
        self.show_progress()

    # ------------------------------------------------------------ schermata di avanzamento
    def show_progress(self):
        self.main.pack_forget()
        self.bottom.pack_forget()
        if self.progress_frame is not None:
            self.progress_frame.destroy()
        f = ttk.Frame(self.body, padding=(self.px(30), self.px(18)))
        f.pack(fill="both", expand=True)
        self.progress_frame = f
        top = ttk.Frame(f)
        top.pack(fill="x")
        self.p_title = ttk.Label(top, text="Copia in corso...", style="Huge.TLabel")
        self.p_title.pack(side="left")
        self.p_pct = ttk.Label(top, text="", style="Huge.TLabel", foreground=ACCENT)
        self.p_pct.pack(side="right")
        ttk.Label(f, text="Destinazione: %s  \u2192  %s" % (self.job_dest.disk.name, self.job.folder_name),
                  style="Muted.TLabel").pack(anchor="w", pady=(self.px(2), self.px(12)))
        self.p_bar = Bar(f, self.px(28))
        self.p_bar.pack(fill="x")
        stats = ttk.Frame(f)
        stats.pack(fill="x", pady=(self.px(12), 0))
        self.p_stats = []
        for i in range(4):
            c = tk.Frame(stats, background=CARD, highlightthickness=1, highlightbackground=BORDER)
            c.grid(row=0, column=i, sticky="nsew", padx=(0 if i == 0 else self.px(10), 0))
            stats.columnconfigure(i, weight=1, uniform="s")
            v = tk.Label(c, text="-", font=self.f_num, background=CARD, foreground=TEXT, anchor="w")
            v.pack(fill="x", padx=self.px(12), pady=(self.px(8), 0))
            lab = tk.Label(c, text="", font=self.f_small, background=CARD, foreground=MUTED, anchor="w")
            lab.pack(fill="x", padx=self.px(12), pady=(0, self.px(8)))
            self.p_stats.append((v, lab))
        self.p_cur = ttk.Label(f, text="", style="Muted.TLabel", wraplength=self.px(1100), justify="left")
        self.p_cur.pack(anchor="w", pady=(self.px(10), self.px(6)))
        lst = ttk.Frame(f)
        lst.pack(fill="both", expand=True)
        lst.rowconfigure(0, weight=1)
        lst.columnconfigure(0, weight=1)
        self.p_list = ttk.Treeview(lst, columns=("size", "state"), show="tree", height=4, selectmode="none")
        self.p_list.column("#0", stretch=True)
        self.p_list.column("size", width=self.px(140), anchor="e", stretch=False)
        self.p_list.column("state", width=self.px(230), anchor="w", stretch=False)
        self.p_list.tag_configure("cur", font=self.f_bold)
        self.p_list.tag_configure("done", foreground=MUTED)
        pvs = ttk.Scrollbar(lst, orient="vertical", command=self.p_list.yview)
        self.p_list.configure(yscrollcommand=pvs.set)
        self.p_list.grid(row=0, column=0, sticky="nsew")
        pvs.grid(row=0, column=1, sticky="ns")
        self.p_rows = []
        for idx, (it, prefix) in enumerate(self.job.plan):
            owner = getattr(it, "owner_label", "") or ""
            iid = self.p_list.insert("", "end", text="  %s%s" % ((owner + "  \u203a  ") if owner else "", it.label),
                                     image=self.img["s_wait"], values=(fmt_size(it.bytes) if it.scan_state == "done" else "", ""))
            self.p_rows.append(iid)
        self._p_shown = {}
        bar = ttk.Frame(f)
        bar.pack(fill="x", pady=(self.px(12), 0))
        self.p_cancel = ttk.Button(bar, text="Interrompi", command=self.cancel_copy)
        self.p_cancel.pack(side="left")
        ttk.Label(bar, text="Puoi lasciare il PC e tornare piu' tardi: lo schermo non si spegne e il PC non va in "
                            "sospensione.", style="Muted.TLabel").pack(side="left", padx=self.px(16))
        self.update_progress()

    def update_progress(self):
        j = self.job
        if j is None or self.progress_frame is None or not self.progress_frame.winfo_exists():
            return
        now = time.time()
        if j.phase == "verifica":
            done, tot = j.verify_done, j.verify_total
        else:
            done, tot = j.done_bytes, j.total_bytes
        self._speed.append((now, done, j.phase))
        self._speed = [s for s in self._speed if now - s[0] <= 8 and s[2] == j.phase]
        speed = 0.0
        if len(self._speed) >= 2 and self._speed[-1][0] - self._speed[0][0] > 1:
            speed = (self._speed[-1][1] - self._speed[0][1]) / (self._speed[-1][0] - self._speed[0][0])
        pct = (done / tot) if tot else 0.0
        if j.done_event.is_set():
            if self._finished_for is not j:
                self._finished_for = j
                self.show_finished()
            return
        titles = {"analisi": "Analisi delle cartelle...", "copia": "Copia in corso...",
                  "sync": "Scrittura sul disco esterno...", "verifica": "Verifica dei file copiati...",
                  "chiusura": "Chiusura...", "fine": "Fatto"}
        self.p_title.configure(text=titles.get(j.phase, "Copia in corso..."))
        if j.phase == "analisi":
            self.p_bar.pulse()
            self.p_pct.configure(text="")
        else:
            self.p_bar.set(pct)
            self.p_pct.configure(text="%d%%" % int(pct * 100))
        eta = "-"
        if speed > 0 and tot > done and j.phase in ("copia", "verifica"):
            eta = fmt_duration((tot - done) / speed)
        vals = [(fmt_size(done), "di %s" % fmt_size(tot) if tot else ""),
                (("%s/s" % fmt_size(speed)) if speed > 0 else "-", "velocita'"),
                (eta, "tempo rimanente"),
                (fmt_int(j.verified_files if j.phase == "verifica" else j.done_files),
                 ("file verificati" if j.phase == "verifica" else "file di %s" % fmt_int(j.total_files)))]
        if j.phase == "sync":
            vals[2] = ("...", "il sistema finisce di scrivere")
        for (v, lab), (a, b) in zip(self.p_stats, vals):
            v.configure(text=a)
            lab.configure(text=b)
        cur = j.current
        notes = []
        if j.note_count["online"]:
            notes.append("%s file solo online (OneDrive) non presenti sul PC" % fmt_int(j.note_count["online"]))
        if j.error_count:
            notes.append("%s file con problemi (dettagli nel rapporto)" % fmt_int(j.error_count))
        self.p_cur.configure(text=(cur + ("\n" + "  \u00b7  ".join(notes) if notes else "")) if cur or notes else "")
        for idx, iid in enumerate(self.p_rows):
            it = j.plan[idx][0]
            if idx < j.item_index or j.phase in ("sync", "verifica"):
                bad = j.item_problems.get(it.key, 0)
                img = "s_warn" if bad else "s_ok"
                st = ("%d con problemi" % bad) if bad else ("copiata" + (", %d solo online" % j.item_online[it.key]
                                                                       if j.item_online.get(it.key) else ""))
                stats = j.item_stats.get(it.key)
                size = fmt_size(stats[1] + stats[3]) if stats else fmt_size(it.bytes)
                tag = "done"
            elif idx == j.item_index:
                img, st, size, tag = "s_run", "in copia...", fmt_size(it.bytes) if it.scan_state == "done" else "", "cur"
            else:
                img, st, size, tag = "s_wait", "in attesa", fmt_size(it.bytes) if it.scan_state == "done" else "", ""
            key = (img, st, size)
            if self._p_shown.get(iid) != key:
                self._p_shown[iid] = key
                self.p_list.item(iid, image=self.img[img], values=(size, st), tags=(tag,))
                if tag == "cur":
                    self.p_list.see(iid)

    def cancel_copy(self):
        if self.job is None or self.job.done_event.is_set():
            return
        r = self.ask("Interrompere la copia?", "I file gia' copiati restano sul disco esterno e potrai riprendere "
                     "la copia in seguito (verranno copiati solo i file mancanti).",
                     ["Interrompi la copia", "Continua a copiare"])
        if r == "Interrompi la copia":
            self.job.request_cancel()
            self.p_title.configure(text="Interruzione in corso...")

    def show_finished(self):
        j = self.job
        f = self.progress_frame
        for w in f.winfo_children():
            w.destroy()
        titles = {"ok": ("Copia completata", OK), "warn": ("Copia completata", OK),
                  "error": ("Copia completata con alcuni errori", WARN),
                  "cancelled": ("Copia interrotta", WARN), "fatal": ("Copia interrotta", BAD)}
        title, color = titles.get(j.result, ("Copia terminata", WARN))
        top = tk.Frame(f, background=BG)
        top.pack(anchor="w")
        tk.Label(top, image=self.img[{OK: "b_ok", WARN: "b_warn", BAD: "b_bad"}[color]], background=BG).pack(side="left")
        tk.Label(top, text=" " + title, font=self.f_huge, foreground=color, background=BG).pack(side="left")
        dur = fmt_duration((j.finished_at or time.time()) - j.started_at)
        stats = ttk.Frame(f)
        stats.pack(fill="x", pady=(self.px(16), 0))
        probs = sum(j.note_count[k] for k, _ in CATEGORIES)
        cards = [(fmt_int(j.copied_files), "file copiati"), (fmt_size(j.copied_bytes), "dati copiati"),
                 (dur, "durata"), (fmt_int(probs), "file da controllare" if probs else "nessun problema")]
        if j.existing_files:
            cards[0] = (fmt_int(j.copied_files + j.existing_files),
                        "file sul disco (%s gia' presenti)" % fmt_int(j.existing_files))
        for i, (a, b) in enumerate(cards):
            c = tk.Frame(stats, background=CARD, highlightthickness=1, highlightbackground=BORDER)
            c.grid(row=0, column=i, sticky="nsew", padx=(0 if i == 0 else self.px(10), 0))
            stats.columnconfigure(i, weight=1, uniform="s")
            tk.Label(c, text=a, font=self.f_num, background=CARD, foreground=TEXT if i < 3 or not probs else WARN,
                     anchor="w").pack(fill="x", padx=self.px(12), pady=(self.px(8), 0))
            tk.Label(c, text=b, font=self.f_small, background=CARD, foreground=MUTED, anchor="w").pack(
                fill="x", padx=self.px(12), pady=(0, self.px(8)))
        lines = []
        if j.fatal_msg:
            lines.append(j.fatal_msg)
        if j.result in ("cancelled", "fatal"):
            lines.append("Per completarla: \"Nuova copia\", stesso disco di destinazione, poi \"Riprendi\" "
                         "(verranno copiati solo i file mancanti).")
        if j.verify and j.result not in ("cancelled", "fatal"):
            lines.append("Verifica: %s file riletti dalla destinazione e identici all'originale."
                         % fmt_int(j.verified_files))
        on_boot = self.job_dest.disk.is_boot
        lines.append("%s:  cartella %s  (dentro c'e' %s con l'elenco completo)."
                     % ("Sulla chiavetta %s" % self.job_dest.disk.name if on_boot else
                        "Sul disco %s" % self.job_dest.disk.name, j.folder_name, REPORT))
        if on_boot:
            lines.append("La copia e' sulla stessa chiavetta di SalvaDati: per toglierla spegni prima il PC "
                         "con il pulsante qui sotto.")
        ttk.Label(f, text="\n".join(lines), style="TLabel", justify="left", wraplength=self.px(1100)).pack(
            anchor="w", pady=(self.px(14), 0))
        rows = [(k, CAT_LABEL[k], j.note_count[k]) for k, _ in CATEGORIES if j.note_count[k]]
        if rows:
            box = tk.Frame(f, background=NOTE_WARN[0])
            box.pack(fill="x", pady=(self.px(12), 0))
            tk.Label(box, text="File non copiati o da controllare", font=self.f_bold, background=NOTE_WARN[0],
                     foreground=NOTE_WARN[1], anchor="w").pack(fill="x", padx=self.px(12), pady=(self.px(8), 0))
            for k, label, n in rows:
                tk.Label(box, text="\u2022  %s: %s" % (label, fmt_int(n)), font=self.f_small, background=NOTE_WARN[0],
                         foreground=NOTE_WARN[1], anchor="w", justify="left", wraplength=self.px(1100)).pack(
                    fill="x", padx=self.px(12))
            tk.Frame(box, background=NOTE_WARN[0], height=self.px(8)).pack()
        b = ttk.Frame(f)
        b.pack(anchor="w", pady=(self.px(22), 0))
        ttk.Button(b, text="Mostra il rapporto", command=self.show_report).pack(side="left")
        self.btn_eject = None
        if not on_boot:
            self.btn_eject = ttk.Button(b, text="Rimuovi il disco in sicurezza", command=self.eject)
            self.btn_eject.pack(side="left", padx=self.px(8))
        else:
            ttk.Frame(b, width=self.px(8)).pack(side="left")
        ttk.Button(b, text="Nuova copia", command=self.new_copy).pack(side="left")
        ttk.Button(b, text="Spegni il PC", style="Accent.TButton",
                   command=lambda: self.power("poweroff", confirm=False)).pack(side="left", padx=self.px(18))
        self.eject_msg = ttk.Label(f, text="", style="Big.TLabel")
        self.eject_msg.pack(anchor="w", pady=(self.px(14), 0))

    def show_report(self):
        p = os.path.join(self.job.backup_dir, REPORT)
        try:
            with open(p, encoding="utf-8-sig", errors="replace") as fh:
                txt = fh.read().replace("\r\n", "\n")
        except OSError:
            txt = getattr(self.job, "report_text", "Rapporto non disponibile").replace("\r\n", "\n")
        TextWindow(self, "Rapporto della copia", txt)

    def eject(self):
        self.root.configure(cursor="watch")
        self.eject_msg.configure(text="Chiusura del disco in corso...", foreground="")
        self.root.update_idletasks()
        ok = self.model.release_destination(self.job_dest)
        self.root.configure(cursor="")
        if ok:
            self.eject_msg.configure(text="Ora puoi scollegare il disco %s." % self.job_dest.disk.name, foreground=OK)
            self.btn_eject.state(["disabled"])
        else:
            self.eject_msg.configure(text="Il disco e' ancora in uso: chiudi eventuali terminali e riprova,\n"
                                          "oppure spegni il PC e poi scollegalo.", foreground=BAD)

    def new_copy(self):
        self.job = None
        self.scanner.paused = False
        if self.progress_frame is not None:
            self.progress_frame.destroy()
            self.progress_frame = None
        self.bottom.pack(side="bottom", fill="x", before=self.body)
        self.main.pack(fill="both", expand=True)
        self.start_refresh()

    # ------------------------------------------------------------ finestre e comandi
    def ask(self, title, message, buttons):
        return AskDialog(self, title, message, buttons).result

    def power(self, action, confirm=True):
        running = self.job is not None and not self.job.done_event.is_set()
        if running:
            r = self.ask("Copia in corso", "C'e' una copia in corso: se spegni ora sara' incompleta (potrai "
                         "riprenderla).", ["Spegni comunque" if action == "poweroff" else "Riavvia comunque",
                                           "Annulla"])
            if r not in ("Spegni comunque", "Riavvia comunque"):
                return
            self.job.request_cancel()
            self.job.done_event.wait(30)
        elif confirm:
            r = self.ask("Spegni" if action == "poweroff" else "Riavvia",
                         "Vuoi %s il PC?" % ("spegnere" if action == "poweroff" else "riavviare"), ["Si'", "No"])
            if r != "Si'":
                return
        self.root.configure(cursor="watch")
        self.root.update_idletasks()
        try:
            self.model.release_all()
        except Exception:
            LOG.exception("chiusura dischi")
        if self.demo:
            LOG.info("demo: %s", action)
            self.root.configure(cursor="")
            self.last_power = action
            return
        subprocess.Popen(["systemctl", action])

    def ask_power(self):
        r = self.ask("SalvaDati", "Cosa vuoi fare?", ["Spegni il PC", "Riavvia il PC", "Annulla"])
        if r == "Spegni il PC":
            self.power("poweroff", confirm=False)
        elif r == "Riavvia il PC":
            self.power("reboot", confirm=False)

    def spawn(self, cmd):
        try:
            subprocess.Popen(cmd, start_new_session=True)
        except OSError as e:
            self.ask("Errore", str(e), ["OK"])

    def show_disks(self):
        lines = []
        r = D.run(["lsblk", "-o", "NAME,SIZE,FSTYPE,LABEL,MODEL,TRAN,MOUNTPOINTS"], timeout=20)
        lines.append(r.stdout)
        if self.snap:
            lines.append("")
            for d in self.snap.disks:
                lv = self.health_text.get(d.kname)
                lines.append("%s  %s%s%s" % (d.path, d.describe(), "  [chiavetta di avvio]" if d.is_boot else "",
                                            ("\n      " + lv[1]) if lv else ""))
        TextWindow(self, "Informazioni sui dischi", "\n".join(lines))

    def show_log(self):
        try:
            with open("/var/log/salvadati.log", encoding="utf-8", errors="replace") as fh:
                txt = fh.read()[-60000:]
        except OSError:
            txt = "Registro non disponibile."
        TextWindow(self, "Registro di SalvaDati", txt, end=True)

    def show_help(self):
        self.ask("Come si usa SalvaDati", HELP_TEXT, ["Ho capito"])

    def about(self):
        AboutDialog(self)

    def _about_old(self):
        self.ask("Informazioni su SalvaDati",
                 "SalvaDati %s\n\nCopia le cartelle degli utenti di Windows (Desktop, Documenti, Download, Immagini, "
                 "Video, Musica, OneDrive, preferiti, posta) su un disco esterno.\n\nIl disco del PC viene aperto in "
                 "sola lettura a livello di sistema: nessun file viene modificato.\n\nBasato su Debian GNU/Linux "
                 "(software libero)." % VERSION, ["OK"])


class Bar(tk.Canvas):
    """Barra di avanzamento spessa."""

    def __init__(self, parent, height, bg=SURF3, fg=ACCENT):
        super().__init__(parent, height=height, background=bg, highlightthickness=0, borderwidth=0)
        self.fg = fg
        self.value = 0.0
        self.busy = None
        self.bind("<Configure>", lambda e: self.draw())

    def set(self, frac):
        self.busy = None
        self.value = max(0.0, min(1.0, frac))
        self.draw()

    def pulse(self):
        self.busy = ((self.busy or 0) + 0.04) % 1.0
        self.draw()

    def draw(self):
        self.delete("all")
        w, h = self.winfo_width(), self.winfo_height()
        if self.busy is not None:
            x = self.busy * w
            self.create_rectangle(x, 0, x + w * 0.25, h, fill=self.fg, width=0)
        else:
            self.create_rectangle(0, 0, int(w * self.value), h, fill=self.fg, width=0)


class DestCard:
    """Scheda di un disco di destinazione, con barra dello spazio occupato/libero."""

    def __init__(self, app, parent, vol):
        self.app, self.vol = app, vol
        px = app.px
        self.f = tk.Frame(parent, background=CARD, highlightthickness=2, highlightbackground=BORDER, cursor="hand2")
        self.f.pack(fill="x", padx=px(8), pady=(px(8), 0))
        top = tk.Frame(self.f, background=CARD)
        top.pack(fill="x", padx=px(10), pady=(px(8), 0))
        self.radio = tk.Label(top, image=app.img["r_off"], background=CARD)
        self.radio.pack(side="left")
        d = vol.disk
        self.name = tk.Label(top, text=" " + d.name, font=app.f_bold, background=CARD, foreground=TEXT, anchor="w")
        self.name.pack(side="left", fill="x", expand=True)
        where = (("questa chiavetta (Ventoy)" if d.boot_mode == "ventoy" else "questa chiavetta") if d.is_boot
                 else ("USB" if d.tran == "usb" else ("esterno" if d.is_external else "disco interno")))
        self.tag = tk.Label(top, text=" %s " % where, font=app.f_tiny, background=SURF3, foreground=TEXT2)
        self.tag.pack(side="right")
        bits = [b for b in (('"%s"' % vol.label) if vol.label else "", vol.fsname,
                            fmt_size(vol.total) if getattr(vol, "total", None) else "") if b]
        sub = "  \u00b7  ".join(bits)
        if vol.fstype == "vfat":
            sub += "  \u00b7  max 4 GB per file"
        self.sub = tk.Label(self.f, text=sub, font=app.f_small, background=CARD, foreground=MUTED, anchor="w",
                            justify="left")
        self.sub.pack(fill="x", padx=(px(40), px(10)))
        self.bar = tk.Canvas(self.f, height=px(10), background=SURF3, highlightthickness=0, borderwidth=0)
        self.bar.pack(fill="x", padx=(px(40), px(12)), pady=(px(6), 0))
        self.bar.bind("<Configure>", lambda e: self.update_bar())
        self.info = tk.Label(self.f, text="", font=app.f_small, background=CARD, foreground=MUTED, anchor="w",
                             justify="left")
        self.info.pack(fill="x", padx=(px(40), px(10)), pady=(px(2), px(8)))
        self.f.bind("<Configure>", lambda e: (self.info.configure(wraplength=max(120, e.width - px(56))),
                                              self.sub.configure(wraplength=max(120, e.width - px(56)))))
        self._bgw = [top, self.radio, self.name, self.sub, self.info]
        for w in (self.f, top, self.radio, self.name, self.tag, self.sub, self.bar, self.info):
            w.bind("<Button-1>", lambda e: self.app.select_dest(self.vol))
        self.refresh()

    @property
    def selected(self):
        return self.app.dest_key == self.vol.key

    def refresh(self):
        sel = self.selected
        bg = ACCENT_L if sel else CARD
        self.f.configure(highlightbackground=ACCENT if sel else BORDER, background=bg)
        for w in self._bgw:
            w.configure(background=bg)
        self.radio.configure(image=self.app.img["r_on" if sel else "r_off"])
        self.update_bar()

    def update_bar(self):
        try:
            if not self.bar.winfo_exists():
                return
        except tk.TclError:
            return
        c = self.bar
        c.delete("all")
        w, h = c.winfo_width(), c.winfo_height()
        total, free = getattr(self.vol, "total", None), getattr(self.vol, "free", None)
        if not total or free is None or w < 10:
            self.info.configure(text="spazio libero sconosciuto")
            return
        used = max(0, total - free)
        need, done = self.app.selection_bytes() if self.selected else (0, True)
        x_used = int(w * used / total)
        x_need = int(w * min(total, used + need) / total)
        c.create_rectangle(0, 0, x_used, h, fill="#9fb0c6", width=0)
        if need:
            c.create_rectangle(x_used, 0, max(x_used + 2, x_need), h, fill=BAD if need > free else ACCENT, width=0)
        txt = "%s liberi su %s" % (fmt_size(free), fmt_size(total))
        color = MUTED
        if self.selected and need:
            if need > free:
                txt += "  \u00b7  la copia non ci sta (%s)" % fmt_size(need)
                color = BAD
            else:
                txt += "  \u00b7  la copia occupa %s%s" % ("almeno " if not done else "", fmt_size(need))
        self.info.configure(text=txt, foreground=color)


class Dialog:
    def __init__(self, app, title):
        self.app = app
        self.win = tk.Toplevel(app.root, background=BG)
        self.win.title(title)
        self.win.transient(app.root)
        self.win.protocol("WM_DELETE_WINDOW", self.close)
        self.frame = ttk.Frame(self.win, padding=app.px(22))
        self.frame.pack(fill="both", expand=True)

    def center(self, w=None, h=None):
        win = self.win
        win.update_idletasks()
        w = w or win.winfo_reqwidth()
        h = h or win.winfo_reqheight()
        sw, sh = win.winfo_screenwidth(), win.winfo_screenheight()
        w, h = min(w, sw - 40), min(h, sh - 40)
        win.geometry("%dx%d+%d+%d" % (w, h, (sw - w) // 2, (sh - h) // 2))

    def modal(self, focus=None):
        if getattr(App, "TEST_NO_MODAL", False):
            return
        self.win.wait_visibility()
        try:
            self.win.grab_set()
        except tk.TclError:
            pass
        self.win.lift()
        (focus or self.win).focus_force()
        self.app.root.wait_window(self.win)

    def close(self):
        try:
            self.win.grab_release()
        except tk.TclError:
            pass
        self.win.destroy()


class AskDialog(Dialog):
    def __init__(self, app, title, message, buttons):
        super().__init__(app, title)
        self.result = None
        ttk.Label(self.frame, text=title, style="H2.TLabel").pack(anchor="w")
        ttk.Label(self.frame, text=message, wraplength=app.px(660), justify="left").pack(
            anchor="w", pady=(app.px(10), app.px(20)))
        bar = ttk.Frame(self.frame)
        bar.pack(fill="x")
        for i, b in enumerate(buttons):
            btn = ttk.Button(bar, text=b, command=lambda b=b: self.choose(b),
                             style="Accent.TButton" if i == 0 and len(buttons) > 1 else "TButton")
            btn.pack(side="left", padx=(0, app.px(8)))
            if i == 0:
                first = btn
        self.win.bind("<Return>", lambda e: self.choose(buttons[0]))
        self.win.bind("<Escape>", lambda e: self.choose(buttons[-1]))
        self.center()
        self.modal(focus=first)

    def choose(self, b):
        self.result = b
        self.close()


class TextWindow(Dialog):
    def __init__(self, app, title, text, end=False):
        super().__init__(app, title)
        f = self.frame
        f.rowconfigure(1, weight=1)
        f.columnconfigure(0, weight=1)
        ttk.Label(f, text=title, style="H2.TLabel").grid(row=0, column=0, sticky="w", pady=(0, app.px(8)))
        t = tk.Text(f, font=app.f_mono, wrap="none", background=CARD, foreground=TEXT, relief="flat",
                    borderwidth=app.px(8))
        t.insert("1.0", text)
        t.configure(state="disabled")
        vs = ttk.Scrollbar(f, orient="vertical", command=t.yview)
        hs = ttk.Scrollbar(f, orient="horizontal", command=t.xview)
        t.configure(yscrollcommand=vs.set, xscrollcommand=hs.set)
        t.grid(row=1, column=0, sticky="nsew")
        vs.grid(row=1, column=1, sticky="ns")
        hs.grid(row=2, column=0, sticky="ew")
        ttk.Button(f, text="Chiudi", command=self.close).grid(row=3, column=0, sticky="e", pady=(app.px(10), 0))
        if end:
            t.see("end")
        self.text = t
        sw, sh = self.win.winfo_screenwidth(), self.win.winfo_screenheight()
        self.center(int(sw * 0.85), int(sh * 0.85))
        self.win.bind("<Escape>", lambda e: self.close())
        self.modal()


class AboutDialog(Dialog):
    def __init__(self, app):
        super().__init__(app, "Informazioni su SalvaDati")
        f = self.frame
        top = ttk.Frame(f)
        top.pack(anchor="w")
        if app.brand_icon is not None:
            tk.Label(top, image=app.brand_icon, background=BG).pack(side="left", padx=(0, app.px(14)))
        t = ttk.Frame(top)
        t.pack(side="left")
        ttk.Label(t, text="SalvaDati %s" % VERSION, style="H2.TLabel").pack(anchor="w")
        if app.brand_word_light is not None:
            tk.Label(t, image=app.brand_word_light, background=BG).pack(anchor="w", pady=(app.px(4), 0))
        ttk.Label(f, text="Copia le cartelle degli utenti di Windows (Desktop, Documenti, Download, Immagini, Video, "
                          "Musica, OneDrive, preferiti, posta) su un disco esterno.\n\nIl disco del PC viene aperto "
                          "in sola lettura a livello di sistema: nessun file viene modificato.\n\nMarchio STARNET e "
                          "colori come nel software STARNET Polaris. Basato su Debian GNU/Linux e altro software "
                          "libero; caratteri Saira e Inter (SIL Open Font License).",
                  wraplength=app.px(600), justify="left").pack(anchor="w", pady=(app.px(16), app.px(18)))
        b = ttk.Button(f, text="Chiudi", command=self.close)
        b.pack(anchor="e")
        self.win.bind("<Escape>", lambda e: self.close())
        self.win.bind("<Return>", lambda e: self.close())
        self.center()
        self.modal(focus=b)


class UnlockDialog(Dialog):
    def __init__(self, app, vol):
        super().__init__(app, "Sblocca BitLocker")
        self.vol = vol
        f = self.frame
        info = vol.bitlocker_info or {}
        head = ttk.Frame(f)
        head.pack(anchor="w", fill="x")
        tk.Label(head, image=app.img["lock"], background=BG).pack(side="left", padx=(0, app.px(8)))
        ttk.Label(head, text="Partizione cifrata con BitLocker", style="H2.TLabel").pack(side="left")
        desc = "%s, %s" % (vol.disk.name, fmt_size(vol.size))
        if info.get("description"):
            desc += "  \u00b7  \"%s\"" % info["description"]
        ttk.Label(f, text=desc, style="Muted.TLabel").pack(anchor="w", pady=(app.px(4), app.px(12)))
        msg = ("Inserisci la chiave di ripristino BitLocker (48 cifre: vanno bene anche senza trattini o con spazi) "
               "oppure la password della partizione.\n\nDove trovarla: account Microsoft dell'utente "
               "(aka.ms/myrecoverykey), portale Entra ID/Intune per i PC aziendali, Active Directory, oppure "
               "il foglio stampato quando BitLocker e' stato attivato.")
        ttk.Label(f, text=msg, wraplength=app.px(660), justify="left").pack(anchor="w")
        self.var = tk.StringVar()
        self.entry = tk.Entry(f, textvariable=self.var, font=tkfont.Font(family="DejaVu Sans Mono", size=-app.px(18)),
                              relief="solid", borderwidth=1, width=58)
        self.entry.pack(fill="x", pady=(app.px(14), app.px(4)), ipady=app.px(6))
        self.count = ttk.Label(f, text="", style="Muted.TLabel")
        self.count.pack(anchor="w")
        self.err = ttk.Label(f, text="", foreground=BAD, wraplength=app.px(660), justify="left")
        self.err.pack(anchor="w", pady=(app.px(4), 0))
        bar = ttk.Frame(f)
        bar.pack(fill="x", pady=(app.px(16), 0))
        self.btn = ttk.Button(bar, text="Sblocca", style="Accent.TButton", command=self.do)
        self.btn.pack(side="left")
        ttk.Button(bar, text="Annulla", command=self.close).pack(side="left", padx=app.px(8))
        self.var.trace_add("write", lambda *a: self.on_change())
        self.entry.bind("<Control-a>", lambda e: (self.entry.select_range(0, "end"), self.entry.icursor("end"), "break")[-1])
        self.win.bind("<Return>", lambda e: self.do())
        self.win.bind("<Escape>", lambda e: self.close())
        self.center()
        self.modal(focus=self.entry)

    def on_change(self):
        txt = self.var.get()
        digits = sum(ch.isdigit() for ch in txt)
        letters = any(ch.isalpha() for ch in txt)
        if letters or not txt:
            self.count.configure(text="" if not txt else "sembra una password")
        else:
            self.count.configure(text="%d cifre su 48" % digits)
        self.err.configure(text="")

    def say(self, text, color=BAD):
        self.err.configure(text=text, foreground=color)
        self.center()   # un messaggio su piu' righe allarga la finestra invece di tagliare i pulsanti

    def do(self):
        secret = self.var.get().strip()
        if not secret:
            self.say("Scrivi la chiave di ripristino o la password.")
            return
        key, err = D.normalize_recovery_key(secret)
        if err:
            self.say(err)
            return
        self.btn.state(["disabled"])
        self.say("Sblocco in corso...", MUTED)
        self.win.configure(cursor="watch")

        def work():
            dev, msg = self.app.model.unlock(self.vol, secret)
            self.app.ui(lambda: self.done(dev, msg))
        threading.Thread(target=work, daemon=True).start()

    def done(self, dev, msg):
        try:
            self.win.configure(cursor="")
        except tk.TclError:
            return
        self.result = dev
        if dev:
            self.close()
            self.app.start_refresh()
        else:
            self.btn.state(["!disabled"])
            self.say(msg or "Sblocco non riuscito.")


def main(demo=False, model=None):
    root = tk.Tk(className="SalvaDati")
    root.title("SalvaDati")
    sw, sh = root.winfo_screenwidth(), root.winfo_screenheight()
    root.geometry("%dx%d+0+0" % (sw, sh))
    try:
        root.attributes("-zoomed", True)
    except tk.TclError:
        pass
    App(root, model=model, demo=demo)
    root.mainloop()
