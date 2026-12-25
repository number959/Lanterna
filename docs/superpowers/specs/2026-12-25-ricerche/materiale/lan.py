# Prova su Linux (NON su un telefono): una /24 finta su una scheda TAP, dentro uno spazio di rete isolato.
# A = risponde al ping; B = muto al ping ma chiude le porte (RST); C = muto a tutto (firewall); gli altri non esistono.
import os, fcntl, struct, socket, threading, time, random, select, errno, sys, collections
random.seed(7)
fd = os.open('/dev/net/tun', os.O_RDWR)
fcntl.ioctl(fd, 0x400454ca, struct.pack('16sH14x', b'lan0', 0x0002 | 0x1000))      # TAP senza intestazione
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
def ifr_addr(ip): return struct.pack('16sH2s4s8x', b'lan0', socket.AF_INET, b'\0\0', socket.inet_aton(ip))
fcntl.ioctl(s, 0x8916, ifr_addr('192.168.77.10')); fcntl.ioctl(s, 0x891c, ifr_addr('255.255.255.0'))
fcntl.ioctl(s, 0x8914, struct.pack('16sH14x', b'lan0', 0x1 | 0x40 | 0x1000))
fcntl.ioctl(s, 0x8914, struct.pack('16sH14x', b'lo', 0x1 | 0x8 | 0x40))      # lo accesa, come su ogni telefono
open('/proc/sys/net/ipv4/ping_group_range', 'w').write('0 2147483647')             # come init.rc di Android
RETRANS = sys.argv[1] if len(sys.argv) > 1 else None
if RETRANS: open('/proc/sys/net/ipv4/neigh/lan0/retrans_time_ms', 'w').write(RETRANS)
print('mcast_solicit', open('/proc/sys/net/ipv4/neigh/lan0/mcast_solicit').read().strip(), 'retrans_time_ms', open('/proc/sys/net/ipv4/neigh/lan0/retrans_time_ms').read().strip(), 'gc_thresh3', open('/proc/sys/net/ipv4/neigh/default/gc_thresh3').read().strip() if os.path.exists('/proc/sys/net/ipv4/neigh/default/gc_thresh3') else 'non visibile qui')
hosts = [h for h in range(1, 255) if h != 10]; random.shuffle(hosts)
A, B, C = set(hosts[:25]), set(hosts[25:35]), set(hosts[35:40]); ESISTE = A | B | C
nome = lambda h: 'A' if h in A else 'B' if h in B else 'C' if h in C else 'assente'
def csum(b):
    if len(b) % 2: b += b'\0'
    t = sum(struct.unpack('!%dH' % (len(b) // 2), b)); t = (t >> 16) + (t & 0xffff); t += t >> 16
    return ~t & 0xffff
mio = open('/sys/class/net/lan0/address').read().strip() if os.path.exists('/sys/class/net/lan0/address') else None
def rete():
    while True:
        f = os.read(fd, 2048); dst, src, tipo = f[:6], f[6:12], f[12:14]
        if tipo == b'\x08\x06' and f[20:22] == b'\0\1':
            ip = f[38:42]; h = ip[3]
            if h in ESISTE:
                mac = b'\x02\0\0\0\0' + bytes([h])
                r = src + mac + b'\x08\x06' + b'\0\1\x08\0\6\4\0\2' + mac + ip + f[22:28] + f[28:32]
                threading.Timer(random.uniform(.002, .02), os.write, (fd, r)).start()
        elif tipo == b'\x08\0':
            ihl = (f[14] & 15) * 4; ipsrc, ipdst, proto = f[26:30], f[30:34], f[23]; h = ipdst[3]; l4 = f[14 + ihl:14 + struct.unpack('!H', f[16:18])[0]]
            if h not in ESISTE: continue
            if proto == 1 and h in A and l4[0] == 8:
                x = b'\0\0\0\0' + l4[4:]; body = b'\0\0' + struct.pack('!H', csum(x)) + l4[4:]
            elif proto == 6 and h not in C and l4[13] & 2:
                sp, dp, seq = struct.unpack('!HHI', l4[:8]); t = struct.pack('!HHIIBBHHH', dp, sp, 0, seq + 1, 5 << 4, 0x14, 0, 0, 0)
                p = ipdst + ipsrc + b'\0\6' + struct.pack('!H', 20); t = t[:16] + struct.pack('!H', csum(p + t)) + t[18:]; body = t
            else: continue
            hd = struct.pack('!BBHHHBBH4s4s', 0x45, 0, 20 + len(body), 0, 0, 64 if h % 2 else 128, proto, 0, ipdst, ipsrc)
            hd = hd[:10] + struct.pack('!H', csum(hd)) + hd[12:]
            threading.Timer(random.uniform(.003, .03), os.write, (fd, f[6:12] + f[:6] + b'\x08\0' + hd + body)).start()
threading.Thread(target=rete, daemon=True).start()
time.sleep(.3); ip = lambda h: '192.168.77.%d' % h; tutti = [h for h in range(1, 255) if h != 10]
prova = sys.argv[2] if len(sys.argv) > 2 else 'ping'
if prova == 'ping':
    # un solo socket ICMP senza privilegi, come Os.socket(AF_INET, SOCK_DGRAM, IPPROTO_ICMP)
    k = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_ICMP); k.setblocking(False); 'SNDBUF' in os.environ and k.setsockopt(socket.SOL_SOCKET, socket.SO_SNDBUF, int(os.environ['SNDBUF'])); k.setsockopt(0, 12, 1)   # IP_RECVTTL
    k.setsockopt(0, 11, 1)                                                                                                    # IP_RECVERR
    t0 = time.monotonic(); visti, err = {}, {}; ttl = {}
    def leggi(fino):
        while time.monotonic() < fino:
            p = select.poll(); p.register(k, select.POLLIN); ev = p.poll(max(0, (fino - time.monotonic()) * 1000))
            if not ev: break
            if ev[0][1] & select.POLLERR:
                try:
                    d, anc, fl, a = k.recvmsg(1500, 1024, socket.MSG_ERRQUEUE)
                    for lv, ty, dt in anc:
                        if lv == 0 and ty == 11: err.setdefault(int(a[0].split('.')[3]), (errno.errorcode[struct.unpack('I', dt[:4])[0]], time.monotonic() - t0))
                except BlockingIOError: pass
                continue
            try: d, anc, fl, a = k.recvmsg(1500, 256)
            except OSError as e: continue
            h = int(a[0].split('.')[3]); visti.setdefault(h, time.monotonic() - t0)
            for lv, ty, dt in anc:
                if lv == 0 and ty == 2: ttl[h] = struct.unpack('i', dt[:4])[0]
    for giro in range(2):
        for n, h in enumerate(tutti):
            if h in visti: continue
            try: k.sendto(b'\x08\0\0\0\0\0' + struct.pack('!H', n) + b'polaris-prova---', (ip(h), 0))
            except OSError as e: err.setdefault(h, (errno.errorcode[e.errno], time.monotonic() - t0))
            leggi(time.monotonic() + .002)
        fine_invio = time.monotonic() - t0; leggi(time.monotonic() + (.7 if giro == 0 else 3.0)); print('giro', giro + 1, 'invio finito a %.2f s, fine a %.2f s, risposte %d' % (fine_invio, time.monotonic() - t0, len(visti)))
    print('A trovati %d su %d; ultima risposta a %.2f s; TTL letti %s' % (len(set(visti) & A), len(A), max(visti.values()), collections.Counter(ttl.values())))
    c = collections.defaultdict(list)
    for h in tutti:
        c[nome(h) + ': ' + ('risposta' if h in visti else err[h][0] if h in err else 'nessun errore')].append(err[h][1] if h in err and h not in visti else visti.get(h, 0))
    for a, b in sorted(c.items()): print('  %-28s %3d  tempo %.2f-%.2f s' % (a, len(b), min(b), max(b)))
if prova == 'tcp':
    t0 = time.monotonic(); so, fatto, p = {}, {}, select.poll()
    for h in tutti:
        k = socket.socket(); k.setblocking(False); e = k.connect_ex((ip(h), 80)); so[k.fileno()] = (h, k); p.register(k, select.POLLOUT | select.POLLERR)
    while so and time.monotonic() - t0 < 4:
        for f, ev in p.poll(100):
            h, k = so.pop(f); p.unregister(f); e = k.getsockopt(socket.SOL_SOCKET, socket.SO_ERROR); fatto[h] = (errno.errorcode.get(e, 'aperta'), time.monotonic() - t0); k.close()
    c = collections.defaultdict(list)
    for h in tutti: c[nome(h) + ': ' + (fatto[h][0] if h in fatto else 'nessun esito in 4 s')].append(fatto[h][1] if h in fatto else 4)
    for a, b in sorted(c.items()): print('  %-34s %3d  tempo %.2f-%.2f s' % (a, len(b), min(b), max(b)))
if prova in ('icmp-uno-per-ip', 'udp-recverr'):
    # un socket collegato per indirizzo con IP_RECVERR: l'errore torna dalla normale lettura, senza coda degli errori
    t0 = time.monotonic(); so, fatto, p = {}, {}, select.poll(); icmp = prova[0] == 'i'
    for n, h in enumerate(tutti):
        k = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_ICMP if icmp else 0); k.setblocking(False); k.setsockopt(0, 11, 1); k.connect((ip(h), 0 if icmp else 9))
        k.send(b'\x08\0\0\0\0\0' + struct.pack('!H', n) + b'polaris-prova---' if icmp else b'x'); so[k.fileno()] = (h, k); p.register(k, select.POLLIN | select.POLLERR); time.sleep(.002)
    invio = time.monotonic() - t0
    while so and time.monotonic() - t0 < 4.5:
        for f, ev in p.poll(100):
            h, k = so.pop(f); p.unregister(f)
            try: k.recv(100); e = 'risposta'
            except OSError as x: e = errno.errorcode[x.errno]
            fatto[h] = (e, time.monotonic() - t0); k.close()
    c = collections.defaultdict(list); print('invio finito a %.2f s' % invio)
    for h in tutti: c[nome(h) + ': ' + (fatto[h][0] if h in fatto else 'nessun errore in 4,5 s')].append(fatto[h][1] if h in fatto else 4.5)
    for a, b in sorted(c.items()): print('  %-34s %3d  tempo %.2f-%.2f s' % (a, len(b), min(b), max(b)))
if prova == 'udp':
    # un socket UDP collegato per indirizzo: nessuna lettura della tabella ARP, solo l'errore che il sistema restituisce al socket
    t0 = time.monotonic(); so, fatto, p = {}, {}, select.poll()
    for h in tutti:
        k = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); k.setblocking(False); k.connect((ip(h), 9)); k.send(b'x'); so[k.fileno()] = (h, k); p.register(k, select.POLLIN | select.POLLERR)
    while so and time.monotonic() - t0 < 4.5:
        for f, ev in p.poll(100):
            h, k = so.pop(f); p.unregister(f)
            try: k.recv(10); e = 'dati'
            except OSError as x: e = errno.errorcode[x.errno]
            fatto[h] = (e, time.monotonic() - t0); k.close()
    c = collections.defaultdict(list)
    for h in tutti: c[nome(h) + ': ' + (fatto[h][0] if h in fatto else 'nessun errore in 4,5 s')].append(fatto[h][1] if h in fatto else 4.5)
    for a, b in sorted(c.items()): print('  %-34s %3d  tempo %.2f-%.2f s' % (a, len(b), min(b), max(b)))
os._exit(0)
