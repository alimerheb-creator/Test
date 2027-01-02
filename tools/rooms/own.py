"""The furniture we build ourselves (the rest are real models from Poly Haven, see make.py): what a shop, a diner, an
office, a waiting room and a flat need. Sizes in metres, y up; what stands against a wall has its back at z = 0 and its
front toward +z, what stands free is centred. Every face takes a tile of sheet.py. K: 0 dull, 1 polished, 2 metal,
3 gives light, 4 glass."""
import numpy as np

class M:
    def __init__(s, lo=False, seed=1): s.V, s.N, s.U, s.T, s.K, s.F, s.lo, s.R = [], [], [], [], [], [], lo, np.random.default_rng(seed); s.at = None
    def move(s, x=0, y=0, z=0, ry=0.0): s.at = (x, y, z, np.cos(ry), np.sin(ry)); return s
    def tr(s, p, d=False):
        if s.at is None: return p
        x, y, z, c, n = s.at; q = (p[0] * c + p[2] * n, p[1], -p[0] * n + p[2] * c); return q if d else (q[0] + x, q[1] + y, q[2] + z)
    def poly(s, P, uv, tile, k=0, N=None):
        P = [np.array(s.tr(p), float) for p in P]
        if N is None:
            n = np.cross(P[1] - P[0], P[2] - P[0]); n = n / (np.linalg.norm(n) + 1e-12); N = [n] * len(P)
        else: N = [np.array(s.tr(n, True), float) for n in N]
        b = len(s.V); s.V += P; s.N += N; s.U += list(uv); s.T += [tile] * len(P); s.K += [k] * len(P); s.F += [(b, b + i, b + i + 1) for i in range(1, len(P) - 1)]
    Q = ((0, 0), (1, 0), (1, 1), (0, 1))
    def quad(s, a, b, c, d, tile, k=0, uv=None, rot=False): uv = uv or s.Q; s.poly((a, b, c, d), [(v, u) for u, v in uv] if rot else uv, tile, k)
    def box(s, x0, y0, z0, x1, y1, z1, tile, k=0, skip='', rot=False, bev=0.0, **f):
        g = bev if not s.lo else 0
        t = lambda n: (f[n] if isinstance(f.get(n), tuple) else (f.get(n, tile), k))
        def q(n, a, b, c, d):
            if n not in skip: s.quad(a, b, c, d, *t(n), rot=rot)
        q('f', (x0 + g, y0 + g, z1), (x1 - g, y0 + g, z1), (x1 - g, y1 - g, z1), (x0 + g, y1 - g, z1)); q('b', (x1 - g, y0 + g, z0), (x0 + g, y0 + g, z0), (x0 + g, y1 - g, z0), (x1 - g, y1 - g, z0))
        q('r', (x1, y0 + g, z1 - g), (x1, y0 + g, z0 + g), (x1, y1 - g, z0 + g), (x1, y1 - g, z1 - g)); q('l', (x0, y0 + g, z0 + g), (x0, y0 + g, z1 - g), (x0, y1 - g, z1 - g), (x0, y1 - g, z0 + g))
        q('t', (x0 + g, y1, z1 - g), (x1 - g, y1, z1 - g), (x1 - g, y1, z0 + g), (x0 + g, y1, z0 + g)); q('d', (x0 + g, y0, z0 + g), (x1 - g, y0, z0 + g), (x1 - g, y0, z1 - g), (x0 + g, y0, z1 - g))
        if g:  # (the edges at the front and the top, taken off)
            e = ((0.1, 0.97), (0.9, 0.97), (0.9, 1), (0.1, 1)); T, kk = t('f'); s.quad((x0 + g, y1 - g, z1), (x1 - g, y1 - g, z1), (x1 - g, y1, z1 - g), (x0 + g, y1, z1 - g), T, kk, e)
            s.quad((x1, y0 + g, z1 - g), (x1, y1 - g, z1 - g), (x1 - g, y1 - g, z1), (x1 - g, y0 + g, z1), T, kk, e); s.quad((x0 + g, y0 + g, z1), (x0 + g, y1 - g, z1), (x0, y1 - g, z1 - g), (x0, y0 + g, z1 - g), T, kk, e)
            s.quad((x1, y1 - g, z1 - g), (x1, y1 - g, z0 + g), (x1 - g, y1, z0 + g), (x1 - g, y1, z1 - g), T, kk, e); s.quad((x0, y1 - g, z0 + g), (x0, y1 - g, z1 - g), (x0 + g, y1, z1 - g), (x0 + g, y1, z0 + g), T, kk, e)
    def cyl(s, x, y, z, r, h, tile, n=10, k=0, top=None, r2=None, ax='y', cap=True, half=0):
        # (half: only its front half, toward +z or -z: n faces of it)
        n = n if half else max(5, n // 2) if s.lo else n; r2 = r if r2 is None else r2; a = (np.arange(n + 1) / n - 0.5) * np.pi + (half < 0) * np.pi if half else np.arange(n + 1) / n * 2 * np.pi; c, q = np.sin(a), np.cos(a); P = {'y': lambda u, v, w: (x + u, y + w, z + v), 'x': lambda u, v, w: (x + w, y + v, z + u), 'z': lambda u, v, w: (x + u, y - v, z + w)}[ax]; D = {'y': lambda u, v, w: (u, w, v), 'x': lambda u, v, w: (w, v, u), 'z': lambda u, v, w: (u, -v, w)}[ax]; sl = (r - r2) / max(h, 1e-6)
        for i in range(n): s.poly((P(c[i] * r, q[i] * r, 0), P(c[i + 1] * r, q[i + 1] * r, 0), P(c[i + 1] * r2, q[i + 1] * r2, h), P(c[i] * r2, q[i] * r2, h)), ((i / n, 0), ((i + 1) / n, 0), ((i + 1) / n, 1), (i / n, 1)), tile, k, [D(c[j], q[j], sl) for j in (i, i + 1, i + 1, i)])
        if cap: n += bool(half); s.poly([P(c[i] * r2, q[i] * r2, h) for i in range(n)], [(0.5 + c[i] * 0.45, 0.5 + q[i] * 0.45) for i in range(n)], top or tile, k)
    def tube(s, a, b, r, tile, k=2, n=6):
        a, b = np.array(a, float), np.array(b, float); d = b - a; L = np.linalg.norm(d); d = d / L; u = np.cross(d, (0, 1, 0) if abs(d[1]) < 0.9 else (1, 0, 0)); u /= np.linalg.norm(u); v = np.cross(d, u); n = 4 if s.lo else n
        for i in range(n):
            p, q = [np.cos(t) * u + np.sin(t) * v for t in (i / n * 2 * np.pi, (i + 1) / n * 2 * np.pi)]; s.poly([tuple(a + p * r), tuple(b + p * r), tuple(b + q * r), tuple(a + q * r)], s.Q, tile, k, [p, p, q, q])
    def sweep(s, prof, x0, x1, tile, k=0, ends=None, v=None):
        """a side view (z, y) drawn out along x, smooth"""
        p = np.array(prof, float); d = np.gradient(p, axis=0); n = np.stack([d[:, 1], -d[:, 0]], 1); n /= np.linalg.norm(n, axis=1)[:, None] + 1e-9; l = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; l /= l[-1]
        for i in range(len(p) - 1): s.poly(((x0, p[i][1], p[i][0]), (x1, p[i][1], p[i][0]), (x1, p[i + 1][1], p[i + 1][0]), (x0, p[i + 1][1], p[i + 1][0])), ((0, l[i]), (1, l[i]), (1, l[i + 1]), (0, l[i + 1])), tile, k, [(0, n[j][1], n[j][0]) for j in (i, i, i + 1, i + 1)])
        if ends:
            s.poly([(x1, y, z) for z, y in prof], [(z % 1, y % 1) for z, y in prof], ends, k); s.poly([(x0, y, z) for z, y in prof[::-1]], [(z % 1, y % 1) for z, y in prof[::-1]], ends, k)

    # goods on a shelf: a row along x, its fronts at z (facing +z or, sgn = -1, -z)
    def row(s, x0, x1, y, z, kind, h=0.24, sgn=1):
        R = s.R; x = x0; first = None
        while x < x1 - 0.05:
            i = int(R.integers(20)) if first is None or R.random() < 0.45 else first; first = i
            if R.random() < 0.09: x += 0.1; continue
            if kind == 'box':
                hh = h * (0.72 + 0.25 * ((i * 37) % 10) / 10); w = hh * 0.68; d = 0.07 + 0.05 * (i % 3)
                if x + w > x1: break
                zz = z - sgn * R.random() * 0.03; a, b = sorted((zz, zz - sgn * d)); s.box(x, y, a, x + w, y + hh, b, 'box%d' % i, skip='d' + ('b' if sgn > 0 else 'f') + ('lr' if s.lo else ''))
            elif kind == 'bag':
                hh = h * 0.95; w = hh * 0.72
                if x + w > x1: break
                zz = z - sgn * 0.02; T = 'bag%d' % (i % 10); cx, c = x + w / 2, zz + sgn * 0.035; l, r = (x, x + w) if sgn > 0 else (x + w, x)
                s.quad((l, y, zz - sgn * 0.03), (cx, y, c), (cx, y + hh, c - sgn * 0.045), (l, y + hh, zz - sgn * 0.055), T, 1, ((0, 0), (0.5, 0), (0.5, 1), (0, 1))); s.quad((cx, y, c), (r, y, zz - sgn * 0.03), (r, y + hh, zz - sgn * 0.055), (cx, y + hh, c - sgn * 0.045), T, 1, ((0.5, 0), (1, 0), (1, 1), (0.5, 1)))
            elif kind == 'tin':
                r = 0.038 + 0.01 * (i % 2); hh = 0.11; w = r * 2
                if x + w > x1: break
                for st in range(2 if h > 0.22 and R.random() < 0.7 else 1): s.cyl(x + r, y + st * hh, z - sgn * (r + R.random() * 0.02), r, hh - 0.004, 'tin%d' % (i % 10), 2 if s.lo else 4, 1, 'steel', half=sgn, cap=not s.lo or st == 0)
            else:
                r = 0.036 + 0.008 * (i % 2); hh = min(h * 0.95, 0.24 + 0.05 * (i % 3)); w = r * 2; j = i % 7; col = ['green', 'walnut', 'red', 'blue', 'white', 'dark', 'pine'][j]
                if x + w > x1: break
                zc = z - sgn * (r + 0.01); n = 2 if s.lo else 4; s.cyl(x + r, y, zc, r, hh * 0.62, 'bottle%d' % j, n, 1, cap=False, half=sgn); s.cyl(x + r, y + hh * 0.62, zc, r, hh * 0.28, col, n, 1, r2=r * 0.36, cap=False, half=sgn); s.lo or s.cyl(x + r, y + hh * 0.9, zc, r * 0.45, hh * 0.09, 'white', 2, 1, half=sgn)
            x += w + 0.008 + R.random() * 0.02


def gondola(m):  # a shop's shelf, goods on both sides
    w, d = 0.62, 0.38; m.box(-w, 0, -d, w, 0.14, d, 'grey', skip='d', bev=0.012); m.box(-w, 0.14, -0.02, w, 1.52, 0.02, 'white', skip='d')
    for x in (-w, w - 0.03): m.box(x, 0.1, -0.035, x + 0.03, 1.55, 0.035, 'grey', 2, skip='d')
    for j, (y, e) in enumerate(((0.14, d), (0.5, d - 0.02), (0.84, d - 0.05), (1.17, d - 0.08))):
        for g in (1, -1):
            if j: a, b = sorted((g * 0.02, g * e)); m.box(-w, y - 0.03, a, w, y, b, 'grey', 1)
            f = g * (e + 0.004); l, r = (-w, w) if g > 0 else (w, -w); m.quad((l, y - 0.045, f), (r, y - 0.045, f), (r, y + 0.0, f), (l, y + 0.0, f), 'pine' if j % 2 else 'red', 1); m.row(-w + 0.04, w - 0.04, y, g * (e - 0.03), ['bag', 'box', 'tin', 'box', 'bottle'][(j + (g > 0) * 2) % 5], 0.3 if j < 3 else 0.26, g)

def wallshelf(m):  # the same against a wall, higher
    w = 0.62; m.box(-w, 0, 0, w, 0.12, 0.45, 'grey', skip='db', bev=0.012); m.box(-w, 0.12, 0, w, 2.05, 0.02, 'white', skip='db'); m.box(-w, 2.05, 0, w, 2.3, 0.42, 'green', 1, skip='b', bev=0.012)
    for x in (-w, w - 0.025): m.box(x, 0.12, 0, x + 0.025, 2.05, 0.08, 'grey', 2, skip='db')
    for j, y in enumerate((0.12, 0.5, 0.86, 1.2, 1.54)):
        e = 0.45 - 0.02 * j
        if j: m.box(-w, y - 0.03, 0.02, w, y, e, 'grey', 1, skip='b')
        m.quad((-w, y - 0.045, e + 0.004), (w, y - 0.045, e + 0.004), (w, y, e + 0.004), (-w, y, e + 0.004), 'pine', 1); m.row(-w + 0.04, w - 0.04, y, e - 0.03, ['bottle', 'box', 'bag', 'tin', 'box'][j], 0.3)

def cooler(m):  # a fridge of drinks with two glass doors, lit inside
    w, D, H = 0.62, 0.68, 2.02; m.box(-w, 0, 0, -w + 0.05, H, D, 'black', 1, skip='db'); m.box(w - 0.05, 0, 0, w, H, D, 'black', 1, skip='db'); m.box(-w, H, 0, w, H + 0.24, D, 'blue', 1, skip='b', bev=0.014); m.box(-w, 0, 0, w, 0.2, D, 'black', 1, skip='db')
    m.quad((-w + 0.05, 0.2, 0.06), (w - 0.05, 0.2, 0.06), (w - 0.05, H, 0.06), (-w + 0.05, H, 0.06), 'panel', 3); m.quad((-0.36, H + 0.05, D + 0.003), (0.36, H + 0.05, D + 0.003), (0.36, H + 0.2, D + 0.003), (-0.36, H + 0.2, D + 0.003), 'bottle3', 3, ((0.02, 0.1), (0.48, 0.1), (0.48, 0.9), (0.02, 0.9)))
    for j, y in enumerate((0.2, 0.6, 1.0, 1.36, 1.7)): m.box(-w + 0.05, y - 0.015, 0.08, w - 0.05, y, D - 0.1, 'steel', 2, skip='bdlr'); m.row(-w + 0.08, w - 0.08, y, D - 0.13, 'bottle' if j != 3 else 'tin', 0.31)
    for x in (-w + 0.03, 0.005):
        x1 = x + w - 0.035
        for a in ((x, 0.2, x + 0.045, H), (x1 - 0.045, 0.2, x1, H)): m.box(a[0], a[1], D - 0.03, a[2], a[3], D + 0.02, 'black', 1, skip='db')
        for y in (0.2, H - 0.05): m.box(x, y, D - 0.03, x1, y + 0.05, D + 0.02, 'black', 1, skip='lrb')
    for x in (-0.045, 0.04): m.box(x - 0.012, 0.9, D + 0.02, x + 0.012, 1.35, D + 0.05, 'steel', 2, skip='b')

def counter(m):  # a shop's counter, sweets in its front
    w, D = 0.62, 0.6; m.box(-w, 0, 0, w, 0.95, D - 0.1, 'oak', skip='d', f='oak'); m.box(-w - 0.01, 0.95, -0.02, w + 0.01, 1.0, D, 'formica', 1, bev=0.012); m.box(-w, 0, 0, w, 0.1, D - 0.09, 'black', skip='d')
    for j, y in enumerate((0.16, 0.42, 0.68)): m.box(-w + 0.06, y - 0.02, D - 0.1, w - 0.06, y, D, 'steel', 2, skip='b'); m.row(-w + 0.08, w - 0.08, y, D - 0.02, ['box', 'bag', 'box'][j], 0.19)

def vending(m): m.box(-0.47, 0.06, 0, 0.47, 1.86, 0.8, 'red', 1, skip='bd', bev=0.02); m.quad((-0.45, 0.08, 0.803), (0.45, 0.08, 0.803), (0.45, 1.84, 0.803), (-0.45, 1.84, 0.803), 'vend', 3); m.box(-0.44, 0, 0.04, 0.44, 0.06, 0.74, 'black', skip='td')

def bench(m):  # four moulded seats on a beam, as in a waiting room
    m.box(-1.08, 0.3, 0.24, 1.08, 0.35, 0.3, 'black', 2)
    for x in (-0.85, 0.85): m.box(x - 0.025, 0.03, 0.25, x + 0.025, 0.3, 0.29, 'black', 2, skip='td'); m.box(x - 0.03, 0, 0.04, x + 0.03, 0.035, 0.52, 'black', 2, skip='d')
    P = [(0.56, 0.38), (0.575, 0.425), (0.53, 0.44), (0.4, 0.425), (0.25, 0.415), (0.15, 0.43), (0.1, 0.49), (0.075, 0.62), (0.05, 0.78), (0.03, 0.85), (0.005, 0.845)]; P = P[::2] if m.lo else P
    for i in range(4):
        x = -0.81 + i * 0.54; m.sweep(P, x - 0.235, x + 0.235, 'blue', 1); B = [(z - (0.02 if y > 0.46 else 0), y - (0 if y > 0.46 else 0.025)) for z, y in P]; m.sweep(B[::-1], x - 0.235, x + 0.235, 'blue', 1)

def booth(m):  # a diner's seat with a high back
    m.box(-0.6, 0, 0, 0.6, 0.18, 0.56, 'black', skip='db'); m.box(-0.62, 0.18, 0, 0.62, 0.34, 0.6, 'walnut', 1, skip='b', bev=0.01)
    P = [(0.62, 0.32), (0.645, 0.38), (0.63, 0.45), (0.57, 0.48), (0.35, 0.47), (0.2, 0.46), (0.165, 0.52), (0.13, 0.8), (0.11, 1.06), (0.07, 1.12), (0.0, 1.12)]; m.sweep(P[::2] if m.lo else P, -0.6, 0.6, 'leather', 1, ends=None); m.box(-0.63, 0.18, 0, -0.595, 1.1, 0.16, 'walnut', 1, skip='bd'); m.box(0.595, 0.18, 0, 0.63, 1.1, 0.16, 'walnut', 1, skip='bd')
    for x in (-0.6, 0.6): m.poly([(x, y, z) for z, y in (P if x > 0 else P[::-1])] , [(z, y) for z, y in (P if x > 0 else P[::-1])], 'leather', 1)

def dtable(m):  # its table, with the sauces and a menu
    m.box(-0.6, 0.71, -0.36, 0.6, 0.75, 0.36, 'formica', 1, bev=0.01, f='steel', l='steel', r='steel', b='steel'); m.cyl(0, 0.03, 0, 0.035, 0.68, 'steel', 8, 2, cap=False); m.cyl(0, 0, 0, 0.26, 0.03, 'black', 12, 2, r2=0.2)
    m.cyl(-0.05, 0.75, -0.28, 0.028, 0.13, 'red', 8, 1, r2=0.022); m.cyl(-0.05, 0.88, -0.28, 0.018, 0.05, 'white', 6, 1, r2=0.005); m.cyl(0.04, 0.75, -0.28, 0.028, 0.13, 'pine', 8, 1, r2=0.022); m.cyl(0.04, 0.88, -0.28, 0.018, 0.05, 'white', 6, 1, r2=0.005); m.cyl(0.12, 0.75, -0.26, 0.02, 0.08, 'white', 8, 1, 'steel'); m.cyl(0.18, 0.75, -0.27, 0.02, 0.08, 'black', 8, 1, 'steel')
    m.box(-0.22, 0.75, -0.3, -0.12, 0.84, -0.22, 'steel', 2, skip='d', f='white', t='white'); m.cyl(0.3, 0.75, 0.1, 0.105, 0.012, 'white', 12, 1, r2=0.13); m.cyl(-0.3, 0.75, 0.02, 0.036, 0.085, 'white', 10, 1, 'walnut', r2=0.04)

def bar(m):  # a piece of a diner's counter
    w = 0.625; m.box(-w, 0.12, 0, w, 1.0, 0.5, 'red', 1, skip='bdt'); m.box(-w, 0, 0.02, w, 0.12, 0.44, 'black', skip='bdt'); m.box(-w, 1.0, -0.02, w, 1.05, 0.64, 'formica', 1, bev=0.012, f='steel'); m.tube((-w, 0.2, 0.6), (w, 0.2, 0.6), 0.018, 'steel')
    for x in (-w, -0.2, 0.2, w - 0.02): m.box(x, 0.14, 0.5, x + 0.02, 0.98, 0.508, 'steel', 2, skip='btd')
    for x in (-0.3, 0.3): m.tube((x, 0.2, 0.5), (x, 0.2, 0.6), 0.012, 'steel', n=4)
    m.cyl(-0.35, 1.05, 0.35, 0.105, 0.012, 'white', 12, 1, r2=0.13); m.cyl(0.1, 1.05, 0.3, 0.038, 0.09, 'white', 10, 1, 'walnut', r2=0.042); m.box(0.32, 1.05, 0.18, 0.42, 1.17, 0.28, 'steel', 2, skip='d', f='white')

def unit(m, sink=True):  # a kitchen's cupboards: below with the top, and hanging on the wall over it
    w = 0.6; m.box(-w, 0, 0, w, 0.1, 0.52, 'black', skip='btd'); m.box(-w, 0.1, 0, w, 0.86, 0.56, 'white', skip='btd'); m.box(-w, 0.86, 0, w, 0.9, 0.6, 'walnut', 1, skip='b', bev=0.008)
    for i in range(3): x = -w + i * 0.4; m.box(x + 0.006, 0.12, 0.56, x + 0.394, 0.66 if i == 1 else 0.85, 0.58, 'green', 1, skip='b', bev=0.006); m.box(x + 0.3, 0.5, 0.58, x + 0.32, 0.6, 0.6, 'steel', 2, skip='b')
    m.box(-0.194, 0.68, 0.56, 0.194, 0.85, 0.58, 'green', 1, skip='b', bev=0.006); m.box(-0.06, 0.76, 0.58, 0.06, 0.775, 0.6, 'steel', 2, skip='b')
    m.box(-w, 1.45, 0, w, 2.12, 0.32, 'white', skip='b')
    for i in range(3): x = -w + i * 0.4; m.box(x + 0.006, 1.46, 0.32, x + 0.394, 2.11, 0.34, 'green', 1, skip='b', bev=0.006); m.box(x + 0.3, 1.5, 0.34, x + 0.32, 1.6, 0.36, 'steel', 2, skip='b')
    if sink:
        for a in ((-0.3, 0.1, 0.3, 0.13), (-0.3, 0.47, 0.3, 0.5), (-0.3, 0.13, -0.27, 0.47), (0.27, 0.13, 0.3, 0.47)): m.box(a[0], 0.9, a[1], a[2], 0.908, a[3], 'steel', 2, skip='d')
        m.quad((-0.27, 0.902, 0.47), (0.27, 0.902, 0.47), (0.27, 0.902, 0.13), (-0.27, 0.902, 0.13), 'dark', 2); m.tube((0, 0.9, 0.08), (0, 1.16, 0.08), 0.013, 'steel'); m.tube((0, 1.16, 0.08), (0, 1.14, 0.27), 0.011, 'steel'); m.box(0.38, 0.9, 0.14, 0.56, 1.02, 0.4, 'white', 1, skip='d')
    else:
        m.cyl(-0.42, 0.9, 0.2, 0.07, 0.2, 'red', 10, 1, 'pine'); m.cyl(-0.25, 0.9, 0.18, 0.055, 0.16, 'red', 10, 1, 'pine'); m.box(0.0, 0.9, 0.12, 0.3, 0.925, 0.42, 'pine', skip='d'); m.row(0.34, 0.58, 0.9, 0.34, 'bottle', 0.3)
def unit2(m): unit(m, False)

def fridge(m):
    w = 0.32; m.box(-w, 0.05, 0, w, 1.78, 0.6, 'white', 1, skip='bd'); m.box(-w, 0.06, 0.6, w, 1.12, 0.66, 'white', 1, bev=0.02); m.box(-w, 1.14, 0.6, w, 1.77, 0.66, 'white', 1, bev=0.02); m.box(-w + 0.02, 0, 0.04, w - 0.02, 0.05, 0.6, 'black', skip='td')
    for a in ((0.72, 1.05), (1.2, 1.45)): m.box(-w + 0.04, a[0], 0.66, -w + 0.07, a[1], 0.7, 'steel', 2, skip='b')
    for x, y, t in ((-0.05, 1.5, 'poster6'), (0.12, 1.42, 'box4'), (0.1, 0.9, 'poster0')): m.quad((x, y, 0.663), (x + 0.1, y, 0.663), (x + 0.1, y + 0.14, 0.663), (x, y + 0.14, 0.663), t)

def bed(m):  # its head against the wall
    w = 0.5; m.box(-w, 0, 0, w, 0.95, 0.05, 'walnut', 1, skip='bd', bev=0.01); m.box(-w, 0, 2.0, w, 0.5, 2.04, 'walnut', 1, skip='d', bev=0.01); m.box(-w, 0.18, 0.05, w, 0.3, 2.0, 'walnut', 1, skip='fb')
    m.box(-w + 0.02, 0.3, 0.05, w - 0.02, 0.46, 1.99, 'sheet', skip='bd', bev=0.03); P = [(-w - 0.02, 0.26), (-w - 0.02, 0.4), (-w + 0.01, 0.485), (-w + 0.07, 0.505), (0, 0.515), (w - 0.07, 0.505), (w - 0.01, 0.485), (w + 0.02, 0.4), (w + 0.02, 0.26)]
    for a, b in zip(P, P[1:]): m.quad((a[0], a[1], 2.0), (b[0], b[1], 2.0), (b[0], b[1], 0.62), (a[0], a[1], 0.62), 'blanket', uv=((0.5 + a[0], 0), (0.5 + b[0], 0), (0.5 + b[0], 1), (0.5 + a[0], 1)))
    m.box(-0.3, 0.46, 0.1, 0.3, 0.57, 0.5, 'sheet', skip='d', bev=0.045)

def ochair(m):  # an office chair
    m.cyl(0, 0.1, 0, 0.028, 0.34, 'steel', 8, 2, cap=False)
    for i in range(5): a = i * 1.2566; x, z = np.sin(a), np.cos(a); m.tube((0, 0.12, 0), (x * 0.28, 0.07, z * 0.28), 0.018, 'black', 1, 4); m.cyl(x * 0.28 - 0.02, 0.03, z * 0.28, 0.03, 0.04, 'black', 8, 1, ax='x')
    m.box(-0.23, 0.43, -0.22, 0.23, 0.51, 0.24, 'black', bev=0.03); m.box(-0.03, 0.45, -0.27, 0.03, 0.75, -0.24, 'black', 2); m.box(-0.21, 0.62, -0.26, 0.21, 1.02, -0.2, 'black', bev=0.02)
    for x in (-0.27, 0.23): m.box(x, 0.68, -0.14, x + 0.04, 0.71, 0.14, 'black', 1); m.box(x + 0.005, 0.46, -0.02, x + 0.035, 0.68, 0.02, 'black', 2, skip='td')

def cabinet(m):  # a filing cabinet
    m.box(-0.23, 0, 0, 0.23, 1.33, 0.6, 'grey', 1, skip='bd', bev=0.01)
    for j in range(4): y = 0.04 + j * 0.32; m.box(-0.215, y, 0.6, 0.215, y + 0.305, 0.618, 'grey', 1, skip='b'); m.box(-0.06, y + 0.2, 0.618, 0.06, y + 0.22, 0.645, 'steel', 2, skip='b'); m.quad((-0.05, y + 0.24, 0.62), (0.05, y + 0.24, 0.62), (0.05, y + 0.28, 0.62), (-0.05, y + 0.28, 0.62), 'white')

def lockers(m):
    for i in range(3):
        x = -0.6 + i * 0.4; m.box(x, 0.08, 0, x + 0.4, 1.85, 0.48, 'blue', 1, skip='bd' + ('' if i in (0,) else 'l') + ('' if i == 2 else 'r')); m.box(x + 0.012, 0.1, 0.48, x + 0.388, 1.83, 0.495, 'blue', 1, skip='b', bev=0.005); m.box(x + 0.32, 0.95, 0.495, x + 0.34, 1.07, 0.52, 'steel', 2, skip='b')
        for j in range(4): m.quad((x + 0.1, 1.6 + j * 0.04, 0.497), (x + 0.3, 1.6 + j * 0.04, 0.497), (x + 0.3, 1.615 + j * 0.04, 0.497), (x + 0.1, 1.615 + j * 0.04, 0.497), 'dark')
    m.box(-0.58, 0, 0.03, 0.58, 0.08, 0.44, 'black', skip='btd')

def door(m, t='door0'):  # a door standing open against the wall: hinge at x = 0
    m.box(0, 0.01, 0.02, 1.15, 2.34, 0.06, t, 1, l='black', t='black', r='black', skip='d'); m.tube((1.06, 1.05, 0.06), (1.06, 1.05, 0.11), 0.011, 'steel', 2, 6); m.tube((1.07, 1.05, 0.105), (0.95, 1.05, 0.105), 0.01, 'steel', 2, 6); m.box(1.03, 0.96, 0.06, 1.09, 1.14, 0.065, 'steel', 2, skip='b')
def door1(m): door(m, 'door1')
def door2(m): door(m, 'door2')

def curtain(m):  # drawn back to both sides of a window (1.3 wide, sill 1 m up)
    m.tube((-1.0, 2.5, 0.07), (1.0, 2.5, 0.07), 0.012, 'walnut', 1, 6); n = 7 if m.lo else 15
    for g in (-1, 1):
        x = np.linspace(0.6, 0.98, n); z = 0.07 + 0.032 * np.sin(np.linspace(0, 5.5 * np.pi, n))
        for i in range(n - 1):
            a, b = (i, i + 1) if g > 0 else (i + 1, i); dx, dz = x[i + 1] - x[i], z[i + 1] - z[i]; N = (-dz * g, 0, dx); u = i / (n - 1), (i + 1) / (n - 1)
            m.poly(((x[a] * g, 0.68, z[a] + 0.004), (x[b] * g, 0.68, z[b] + 0.004), (x[b] * g, 2.5, z[b]), (x[a] * g, 2.5, z[a])), ((u[0], 0), (u[1], 0), (u[1], 1), (u[0], 1)), 'curtain', 0, [np.array(N) / np.linalg.norm(N)] * 4)

def blind(m):  # slats over a window, half down
    m.box(-0.7, 2.33, 0.01, 0.7, 2.4, 0.07, 'white', 1, skip='b')
    for i in range(8 if m.lo else 16): h = 0.1 if m.lo else 0.05; y = 2.32 - i * h; m.quad((-0.68, y - h * 0.8, 0.055), (0.68, y - h * 0.8, 0.055), (0.68, y, 0.025), (-0.68, y, 0.025), 'white', 1)

def radiator(m):
    n = 5 if m.lo else 10
    for i in range(n): x = -0.45 + i * 0.9 / n; m.box(x + 0.01, 0.14, 0.03, x + 0.9 / n - 0.008, 0.72, 0.13, 'white', 1, skip='b', bev=0.014)
    m.tube((-0.5, 0.2, 0.06), (0.5, 0.2, 0.06), 0.014, 'white', 1, 6); m.tube((0.47, 0, 0.06), (0.47, 0.2, 0.06), 0.012, 'white', 1, 6)

def frame(m, t, w, h, k=0): m.box(-w / 2, 0, 0, w / 2, h, 0.02, 'black', 1, skip='b'); m.quad((-w / 2 + 0.02, 0.02, 0.022), (w / 2 - 0.02, 0.02, 0.022), (w / 2 - 0.02, h - 0.02, 0.022), (-w / 2 + 0.02, h - 0.02, 0.022), t, k)
def flat(t, w, h): return lambda m: m.quad((-w / 2, 0, 0.008), (w / 2, 0, 0.008), (w / 2, h, 0.008), (-w / 2, h, 0.008), t)
def rug(t): return lambda m: m.box(-1.1, 0, -0.74, 1.1, 0.014, 0.74, t, skip='d', l='card', r='card', f='card', b='card')
def menu(m): m.box(-1.2, 0, 0, 1.2, 0.84, 0.09, 'black', 1, skip='b'); m.quad((-1.18, 0.02, 0.092), (1.18, 0.02, 0.092), (1.18, 0.82, 0.092), (-1.18, 0.82, 0.092), 'menu', 3)
def screen(t):
    def f(m): m.box(-0.06, 0.2, 0, 0.06, 0.4, 0.07, 'black', 2, skip='b'); m.box(-0.52, 0, 0.06, 0.52, 0.61, 0.11, 'black', 1, bev=0.006); m.quad((-0.5, 0.02, 0.112), (0.5, 0.02, 0.112), (0.5, 0.59, 0.112), (-0.5, 0.59, 0.112), t, 3)
    return f
def panel(m): m.box(-0.62, -0.03, -0.31, 0.62, 0, 0.31, 'white', 1, skip='t', d=('panel', 3))  # a light in a ceiling: y = 0 is the ceiling
def doorway(m):  # the frame round an opening in a wall between rooms, both sides of it (0.12 thick, 1.3 wide, 2.3 high)
    for x in (-0.72, 0.64): m.box(x, 0, -0.085, x + 0.08, 2.38, 0.085, 'white', 1, skip='d')
    m.box(-0.64, 2.3, -0.085, 0.64, 2.38, 0.085, 'white', 1, skip='lr')
def pallet(m):
    for z in (-0.5, -0.05, 0.4): m.box(-0.6, 0, z, 0.6, 0.1, z + 0.1, 'pine', skip='d')
    for i in range(6): x = -0.6 + i * 0.212; m.box(x, 0.1, -0.5, x + 0.14, 0.125, 0.5, 'pine', rot=True)
    for x, y, z, w, h, d in ((-0.58, 0.125, -0.48, 0.56, 0.42, 0.46), (0.02, 0.125, -0.47, 0.54, 0.42, 0.46), (-0.57, 0.125, 0.02, 0.5, 0.36, 0.46), (0.0, 0.125, 0.03, 0.56, 0.42, 0.45), (-0.5, 0.545, -0.44, 0.56, 0.4, 0.44), (0.1, 0.545, -0.2, 0.44, 0.34, 0.5)): m.box(x, y, z, x + w, y + h, z + d, 'card', skip='d')
def tvstand(m): m.box(-0.55, 0.08, 0, 0.55, 0.5, 0.42, 'walnut', 1, skip='b', bev=0.01); m.box(-0.5, 0, 0.04, 0.5, 0.08, 0.38, 'black', skip='td'); m.box(-0.53, 0.11, 0.42, -0.01, 0.47, 0.435, 'walnut', 1, skip='b'); m.box(0.01, 0.11, 0.42, 0.53, 0.47, 0.435, 'walnut', 1, skip='b'); m.box(-0.1, 0.28, 0.435, -0.06, 0.3, 0.455, 'steel', 2); m.box(0.06, 0.28, 0.435, 0.1, 0.3, 0.455, 'steel', 2)
def reception(m): m.box(-0.9, 0, 0, 0.9, 1.08, 0.3, 'white', 1, skip='bd', f='oak', bev=0.01); m.box(-0.94, 1.08, -0.05, 0.94, 1.12, 0.36, 'walnut', 1, bev=0.01); m.box(-0.9, 0, 0.3, 0.9, 0.1, 0.31, 'black', skip='btd')

def pc(m):  # a screen with its keyboard and mouse
    m.box(-0.13, 0, -0.16, 0.13, 0.015, 0.02, 'black', 1, skip='d'); m.box(-0.025, 0.015, -0.1, 0.025, 0.16, -0.07, 'black', 1, skip='td'); m.box(-0.27, 0.12, -0.07, 0.27, 0.45, -0.035, 'black', 1, bev=0.006); m.quad((-0.255, 0.135, -0.034), (0.255, 0.135, -0.034), (0.255, 0.435, -0.034), (-0.255, 0.435, -0.034), 'site', 3)
    m.box(-0.22, 0, 0.1, 0.2, 0.018, 0.24, 'black', 1, skip='d', t='keys'); m.box(0.26, 0, 0.13, 0.32, 0.025, 0.23, 'black', 1, skip='d', bev=0.008)
def books(m):  # a row of books, some leaning, some lying
    R = m.R; x = -0.42
    while x < 0.3:
        w = 0.022 + R.random() * 0.035; h = 0.18 + R.random() * 0.09; d = 0.13 + R.random() * 0.06; t = ['red', 'blue', 'green', 'walnut', 'black', 'brown', 'card'][R.integers(7)]; m.box(x, 0, 0.02, x + w, h, 0.02 + d, t, 1, skip='db' + ('lr' if m.lo else ''), t='white')
        if not m.lo: m.quad((x + 0.003, h * 0.62, 0.021 + d), (x + w - 0.003, h * 0.62, 0.021 + d), (x + w - 0.003, h * 0.8, 0.021 + d), (x + 0.003, h * 0.8, 0.021 + d), 'pine', 1)
        x += w + 0.002 + (R.random() < 0.12) * 0.07
    for j, t in enumerate(('blue', 'card', 'red')): m.box(0.31, j * 0.035, 0.03, 0.45 - j * 0.01, j * 0.035 + 0.033, 0.2, t, 1, skip='db')
def toolchest(m):  # a red one on wheels
    for x in (-0.3, 0.26):
        for z in (0.05, 0.38): m.cyl(x, 0.05, z, 0.05, 0.04, 'black', 10, 1, ax='x')
    m.box(-0.34, 0.1, 0, 0.34, 0.86, 0.44, 'red', 1, skip='bd', bev=0.01); m.box(-0.35, 0.86, -0.0, 0.35, 0.89, 0.46, 'black', 1, skip='b')
    for j, (y, h) in enumerate(((0.13, 0.2), (0.345, 0.16), (0.52, 0.1), (0.635, 0.1), (0.75, 0.09))): m.box(-0.315, y, 0.44, 0.315, y + h, 0.455, 'red', 1, skip='b', bev=0.005); m.box(-0.28, y + h - 0.03, 0.455, 0.28, y + h - 0.012, 0.475, 'steel', 2, skip='b')
    m.box(-0.24, 0.89, 0.06, 0.16, 1.05, 0.28, 'blue', 1, skip='d', bev=0.01); m.tube((-0.15, 1.05, 0.17), (-0.15, 1.1, 0.17), 0.01, 'steel'); m.tube((0.07, 1.05, 0.17), (0.07, 1.1, 0.17), 0.01, 'steel'); m.tube((-0.15, 1.1, 0.17), (0.07, 1.1, 0.17), 0.013, 'black')
def aircon(m):  # an outdoor unit on its brackets, on a wall outside
    m.box(-0.4, 0, 0.08, 0.4, 0.56, 0.38, 'white', 1, skip='b', bev=0.014)
    for r, t in ((0.225, 'black'), (0.19, 'dark'), (0.07, 'grey')): m.poly([(-0.12 + np.sin(a) * r, 0.28 + np.cos(a) * r * -1, 0.381 + (0.225 - r) * 0.02) for a in np.linspace(0, 2 * np.pi, 9 if m.lo else 17)[:-1]], [(0.5 + np.sin(a) * 0.4, 0.5 - np.cos(a) * 0.4) for a in np.linspace(0, 2 * np.pi, 9 if m.lo else 17)[:-1]], t, 1)
    for i in range(0 if m.lo else 8): a = i * np.pi / 4; m.tube((-0.12 + np.sin(a) * 0.05, 0.28 + np.cos(a) * 0.05, 0.39), (-0.12 + np.sin(a + 0.35) * 0.22, 0.28 + np.cos(a + 0.35) * 0.22, 0.39), 0.004, 'steel', 2, 4)
    for j in range(6): m.box(0.16, 0.08 + j * 0.07, 0.38, 0.36, 0.1 + j * 0.07, 0.386, 'grey', 1, skip='b')
    for x in (-0.3, 0.28): m.box(x, -0.05, 0, x + 0.03, -0.02, 0.4, 'black', 2, skip='b'); m.box(x, -0.05, 0, x + 0.03, 0.2, 0.03, 'black', 2, skip='b')
    m.tube((0.36, 0.1, 0.12), (0.5, 0.1, 0.05), 0.016, 'white', 1, 6); m.tube((0.5, 0.1, 0.05), (0.5, 0.5, 0.01), 0.016, 'white', 1, 6)
def factorylamp(m):  # an enamel shade on a wire: y = 0 is the ceiling
    m.tube((0, 0, 0), (0, -0.5, 0), 0.007, 'black', 0, 4); m.cyl(0, -0.02, 0, 0.05, 0.02, 'black', 8, 1); m.cyl(0, -0.58, 0, 0.055, 0.09, 'green', 10, 1, r2=0.04); n = 8 if m.lo else 16
    for r0, r1, y0, y1 in ((0.055, 0.13, -0.57, -0.61), (0.13, 0.25, -0.61, -0.72)):
        for i in range(n):
            a, b = i / n * 2 * np.pi, (i + 1) / n * 2 * np.pi; A, B = (np.sin(a), np.cos(a)), (np.sin(b), np.cos(b)); q = [(A[0] * r1, y1, A[1] * r1), (B[0] * r1, y1, B[1] * r1), (B[0] * r0, y0, B[1] * r0), (A[0] * r0, y0, A[1] * r0)]; N = [(A[0] * 0.5, 0.86, A[1] * 0.5), (B[0] * 0.5, 0.86, B[1] * 0.5)] ; m.poly(q, M.Q, 'green', 1, [N[0], N[1], N[1], N[0]]); m.poly(q[::-1], M.Q, 'panel', 3)
    m.cyl(0, -0.7, 0, 0.035, 0.1, 'lit', 8, 3)
def strip(m):  # a strip light under a ceiling
    m.box(-0.62, -0.045, -0.09, 0.62, 0, 0.09, 'white', 1, skip='t'); m.tube((-0.58, -0.07, -0.04), (0.58, -0.07, -0.04), 0.018, 'lit', 3, 6); m.tube((-0.58, -0.07, 0.04), (0.58, -0.07, 0.04), 0.018, 'lit', 3, 6)
    for x in (-0.61, 0.58): m.box(x, -0.09, -0.07, x + 0.03, -0.045, 0.07, 'white', 1, skip='t')

def stool(m):  # a diner's: a padded round seat on a steel pole
    m.cyl(0, 0, 0, 0.2, 0.03, 'steel', 12, 2, r2=0.17); m.tube((0, 0.03, 0), (0, 0.66, 0), 0.028, 'steel', 2, 8); m.cyl(0, 0.64, 0, 0.19, 0.03, 'steel', 12, 2); m.cyl(0, 0.67, 0, 0.19, 0.08, 'red', 12, 1, r2=0.165)
def lamp(m):  # a cloth shade on a wire: y = 0 is the ceiling
    m.tube((0, 0, 0), (0, -0.42, 0), 0.006, 'black', 0, 4); m.cyl(0, -0.02, 0, 0.045, 0.02, 'black', 8, 1); m.cyl(0, -0.68, 0, 0.2, 0.26, 'panel', 14, 3, r2=0.14)

def register(m):  # a till: a drawer, sloping keys, a screen for the customer
    m.box(-0.2, 0, -0.2, 0.2, 0.1, 0.2, 'grey', 1, skip='d', bev=0.006); m.box(-0.17, 0.025, 0.2, 0.17, 0.085, 0.208, 'steel', 2, skip='b'); m.box(-0.04, 0.05, 0.208, 0.04, 0.06, 0.216, 'black', 1, skip='b')
    m.poly([(-0.19, 0.1, 0.19), (0.19, 0.1, 0.19), (0.19, 0.19, -0.02), (-0.19, 0.19, -0.02)], M.Q, 'keys', 1); m.poly([(-0.19, 0.1, 0.19), (-0.19, 0.19, -0.02), (-0.19, 0.1, -0.02)], [(0, 0), (1, 1), (1, 0)], 'grey', 1); m.poly([(0.19, 0.1, 0.19), (0.19, 0.1, -0.02), (0.19, 0.19, -0.02)], [(0, 0), (1, 0), (1, 1)], 'grey', 1)
    m.box(-0.19, 0.1, -0.19, 0.19, 0.3, -0.02, 'grey', 1, skip='d', bev=0.006); m.quad((-0.15, 0.21, -0.019), (0.15, 0.21, -0.019), (0.15, 0.285, -0.019), (-0.15, 0.285, -0.019), 'site', 3); m.box(0.06, 0.3, -0.13, 0.1, 0.38, -0.09, 'black', 1, skip='td'); m.box(-0.06, 0.38, -0.15, 0.2, 0.46, -0.08, 'black', 1, bev=0.004)
def clock(m):  # on a wall: y = 0 is its middle
    n = 12 if m.lo else 20; A = [(np.sin(a), np.cos(a)) for a in np.linspace(0, 2 * np.pi, n + 1)[:-1]]; m.poly([(-x * 0.16, y * 0.16, 0.03) for x, y in A], [(0.5 - x * 0.48, 0.5 + y * 0.48) for x, y in A], 'dial', 1)
    for i in range(n): (x, y), (u, v) = A[i], A[(i + 1) % n]; m.poly([(x * 0.18, y * 0.18, 0), (u * 0.18, v * 0.18, 0), (u * 0.17, v * 0.17, 0.045), (x * 0.17, y * 0.17, 0.045)][::-1], M.Q, 'black', 1); m.poly([(x * 0.17, y * 0.17, 0.045), (u * 0.17, v * 0.17, 0.045), (u * 0.158, v * 0.158, 0.03), (x * 0.158, y * 0.158, 0.03)][::-1], M.Q, 'black', 1)

OWN = dict(register=register, clock=clock, stool=stool, lamp=lamp, pc=pc, books=books, toolchest=toolchest, aircon=aircon, factorylamp=factorylamp, strip=strip, gondola=gondola, wallshelf=wallshelf, cooler=cooler, counter=counter, vending=vending, bench=bench, booth=booth, dtable=dtable, bar=bar, unit=unit, unit2=unit2, fridge=fridge, bed=bed, ochair=ochair, cabinet=cabinet, lockers=lockers, door0=door, door1=door1, door2=door2, curtain=curtain, blind=blind, radiator=radiator, menu=menu, screen0=screen('screen0'), screen1=screen('screen1'), panel=panel, doorway=doorway, pallet=pallet, tvstand=tvstand, reception=reception,
           rug0=rug('rug0'), rug1=rug('rug1'), rug2=rug('rug2'), **{f'poster{k}': flat(f'poster{k}', 0.62, 0.88) for k in (1, 2, 3, 4, 5)}, picture0=lambda m: frame(m, 'poster0', 0.6, 0.84), picture1=lambda m: frame(m, 'poster7', 0.6, 0.84), board=lambda m: frame(m, 'poster6', 0.9, 1.2))
FREE = {'register', 'stool', 'lamp', 'pc', 'factorylamp', 'strip', 'gondola', 'dtable', 'ochair', 'panel', 'doorway', 'pallet', 'rug0', 'rug1', 'rug2'}  # (not against a wall)
if __name__ == '__main__':
    for n, f in OWN.items(): a, b = M(False), M(True); f(a); f(b); v = np.array(a.V); print(n, len(a.F), len(b.F), v.min(0).round(2), v.max(0).round(2))
