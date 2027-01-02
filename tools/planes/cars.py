# The unarmed cars (js/cars.js), with the planes' kit: metres, the front to -z, the ground at 0, the right half only.
# Their wheel is modelled once, in the air above them (the game puts it on its axles). make.py builds them like a plane.
import math
import numpy as np
import kit, paint as P
from kit import smooth, unit, rot
from fleet import plane, FLEET

P.STUFF.update(lamp=(0xdedccf, .1, .35), amber=(0xb8620f, .25, .05), red=(0x86100d, .25, .05), mirror=(0x8fa0a8, .06, .8), trim=(0x1b1c1e, .75, .05), cloth=(0x3a382f, .95, 0.), canvas=(0x676449, .95, 0.), plank=(0x7a6644, .85, 0.), chrome=(0xa4a8ab, .28, .9), gold=(0xb39a2c, .45, .3), rope=(0x8c7d5a, .95, 0.), canvasin=(0x35321f, .95, 0.), beltred=(0x7c1712, .85, 0.), steel=(0x6d7072, .42, .8), helm=(0x4f5638, .85, 0.), suit=(0x6b6a4c, .95, 0.), vest=(0x46492f, .95, 0.), glove=(0x2b2c26, .9, 0.))
WY = 5.0  # (how high the spare drawing of the wheel stands)

def inside(Q, p):
    x, y = p[:, 0], p[:, 1]; a = np.asarray(Q, float); b = np.roll(a, -1, 0); c = np.zeros(len(p), bool)
    for (x0, y0), (x1, y1) in zip(a, b): c ^= ((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / (y1 - y0 + 1e-15) + x0)
    return c
def cut(Q, step):
    out = []
    for a, b in zip(Q, [*Q[1:], Q[0]]): n = max(1, math.ceil(math.hypot(b[0] - a[0], b[1] - a[1]) / step - .2)); out += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
    return out
def rnd(Q, r=.03, n=3):
    """corners rounded"""
    out = []; Q = [np.array(q, float) for q in Q]
    for a, b, c in zip([Q[-1], *Q[:-1]], Q, [*Q[1:], Q[0]]):
        u, v = a - b, c - b; m = min(r, np.linalg.norm(u) * .45, np.linalg.norm(v) * .45); p, q = b + unit(u) * m, b + unit(v) * m; out += [tuple((1 - t) ** 2 * p + 2 * t * (1 - t) * b + t * t * q) for t in np.linspace(0, 1, n + 1)]
    return out
def panel(s, Q, f, out, holes=(), part='body', paint='skin', name='side', step=.25, lip=.0, lipin=.0, **o):
    """a sheet cut to the outline Q (u, v), with holes in it, bent by f(u, v) -> places; lip: its edges folded inward, lipin: the holes' """
    import bpy
    from mathutils.geometry import delaunay_2d_cdt
    if s.L: step = 9; holes = ()
    A = cut(Q, step); H = [cut(h, step) for h in holes]; V = [*A]; E = [(i, (i + 1) % len(A)) for i in range(len(A))]
    for h in H: k = len(V); V += h; E += [(k + i, k + (i + 1) % len(h)) for i in range(len(h))]
    a = np.array(A); lo, hi = a.min(0), a.max(0); g = np.stack(np.meshgrid(np.arange(lo[0] + step * .6, hi[0], step), np.arange(lo[1] + step * .6, hi[1], step)), -1).reshape(-1, 2)
    if len(g):
        w = inside(A, g)
        for h in H: w &= ~inside(h, g)
        B = np.array(V); g = g[w]; g = g[[np.hypot(*(B - q).T).min() > step * .45 for q in g]] if len(g) else g; V += [tuple(q) for q in g]
    v2, _, F, *_ = delaunay_2d_cdt([tuple(map(float, q)) for q in V], E, [], 0, 1e-6); v2 = np.array([tuple(q) for q in v2]); F = np.array([t for t in F if len(t) == 3]); c = v2[F].mean(1); w = inside(A, c)
    for h in H: w &= ~inside(h, c)
    F = F[w]; G = f(v2[:, 0], v2[:, 1]); q = G[F]; n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]).sum(0); out = np.asarray(out, float); F = F[:, ::-1] if n @ out < 0 else F
    s.add(part, G, F, v2, paint, name=name, **o)
    if s.L: return
    for loop, d, sg in [(A, lip, 1)] + [(h, lipin, -1) for h in H]:
        if not d: continue
        l = np.array(loop + loop[:1]); p = f(l[:, 0], l[:, 1]); b = p - unit(out) * d; m = f(*[np.array([t]) for t in l.mean(0)])[0]; s.grid(part, np.stack([p, b]), np.stack([np.stack([np.arange(len(l)) * .05, 0 * l[:, 0] + i * d], 1) for i in (0, 1)]), m, flip=sg < 0, paint='edge' if paint in ('skin', 'frame') else paint, name=name + 'l', soft=30, k=.6)
def side(X): return lambda z, y: np.stack([X(z, y) if callable(X) else 0 * z + X, y, z], -1)
def top(Y): return lambda x, z: np.stack([x, Y(x, z) if callable(Y) else 0 * x + Y, z], -1)
def front(Z): return lambda x, y: np.stack([x, y, Z(x, y) if callable(Z) else 0 * x + Z], -1)
def plane4(a, b, c): a, b, c = (np.array(q, float) for q in (a, b, c)); return lambda u, v: a + u[:, None] * (b - a) + v[:, None] * (c - a)
def bridge(s, A, B, inner, paint='skin', name='edge', part='body', n=3, bulge=.5, out=None, **o):
    """the rounded edge between two lines of points"""
    A, B = np.array(A, float), np.array(B, float); T = np.linspace(0, 1, 2 if s.L else n + 1); m = np.asarray(inner, float); G = np.stack([(A * (1 - t) + B * t) + (0 if out is None else np.asarray(out, float) * 4 * t * (1 - t) * bulge) for t in T]); s.grid(part, G, np.stack([np.stack([np.arange(len(A)) * .1, 0 * A[:, 0] + t * .05], 1) for t in T]), m, paint=paint, name=name, **o)
def arch(z, y, r, a0=0, a1=180, n=14): a = np.radians(np.linspace(a0, a1, n + 1)); return [(z + math.cos(t) * r, y + math.sin(t) * r) for t in a]  # (from behind the wheel over to its front)
def flare(s, z, y, r, x0, x1, t=.035, a0=0, a1=180, paint='frame', **o):
    a = np.radians(np.linspace(a0, a1, 7 if s.L else 19)); R = lambda x, q: np.stack([0 * a + x, y + np.sin(a) * q, z + np.cos(a) * q], 1); L = [R(x0, r + t), R(x1 - .01, r + t), R(x1, r + t - .01), R(x1, r), R(x0, r)]; s.grid('body', np.stack(L), np.stack([np.stack([a * r, 0 * a + i * .05], 1) for i in range(5)]), np.stack([R((x0 + x1) / 2, r + t / 2)] * 1)[0].mean(0) * 0 + np.array([(x0 + x1) / 2 - 1, y, z]), paint=paint, name=f'flare{paint[0]}{z}', soft=45, **o)
def well(s, z, y, r, x0, x1, a0=-8, a1=188):
    if s.L: return
    a = np.radians(np.linspace(a0, a1, 15)); R = lambda x: np.stack([0 * a + x, y + np.sin(a) * r, z + np.cos(a) * r], 1); c = np.array([(x0 + x1) / 2, y, z]); s.grid('body', np.stack([R(x0), R(x1)]), np.stack([np.stack([a * r, 0 * a + q], 1) for q in (0, x1 - x0)]), c, flip=True, paint='trim', name='well'); s.grid('body', np.stack([np.broadcast_to([x0, y, z], (15, 3)), R(x0)]), np.stack([np.stack([a * r, 0 * a + q], 1) for q in (0, r)]), np.array([x0 - 1, y, z]), paint='trim', name='wellin')
def lamp(s, c, r, paint='lamp', d=.06, rim='frame', one=False):
    s.turn(c, [(-.01, r), (-.012, r * 1.1), (0, r * 1.16), (d, r * 1.16), (d + .012, r * .9), (d + .02, 0)], 18, paint=rim, name='lamps', one=one); s.turn(c, [(-.03, 0), (-.024, r * .6), (-.01, r)], 16, paint=paint, name='lens' + paint, one=one)
def wheel(s, r, w, lugs=18, rim='frame', hub=.56, deep=.35, bolts=8):
    """one wheel about (0, WY, 0), its outer face to +x"""
    c = (0, WY, 0); h = w / 2; o = dict(part='rotor', one=True, axis='x')
    s.turn(c, [(-h * .7, r * hub), (-h * .96, r * .68), (-h, r * .84), (-h * .86, r * .955), (-h * .8, r * .965), (h * .8, r * .965), (h * .86, r * .955), (h, r * .84), (h * .96, r * .68), (h * .7, r * hub)], 28 if not s.L else 10, paint='rubber', name='tyre', **o)
    s.turn(c, [(-h * .7, r * hub), (-h * .5, r * hub * .94), (-h * .2, r * .2), (-h * .2, 0)][::-1], 18 if not s.L else 8, paint='trim', name='rimin', **o)
    s.turn(c, [(h * .72, r * hub), (h * .78, r * hub * .96), (h * .7, r * hub * .9), (h * (1 - deep * 1.6), r * hub * .84), (h * (1 - deep * 1.9), r * hub * .5), (h * (.9 - deep), r * hub * .4), (h * (.95 - deep), r * .16), (h * .78, r * .14), (h * .8, 0)], 24 if not s.L else 8, paint=rim, name='rim', **o)
    if s.L: return
    for i in range(lugs):
        for sx in (-1, 1):
            a = (i + (.5 if sx > 0 else 0)) / lugs * 360; t = math.radians(a); s.box((sx * h * .48, WY + math.cos(t) * r * .975, math.sin(t) * r * .975), (h * .84, r * .055, math.pi * r / lugs * .98), part='rotor', paint='rubber', name='tread', r=(a, 0, 0), taper=(.9, .8), one=True); s.box((sx * h * .95, WY + math.cos(t) * r * .9, math.sin(t) * r * .9), (h * .12, r * .1, math.pi * r / lugs * .8), part='rotor', paint='rubber', name='tread', r=(a, 0, 0), one=True) if i % 2 else None
    for i in range(bolts): t = i / bolts * 2 * math.pi; s.turn((h * (.93 - deep), WY + math.cos(t) * r * .29, math.sin(t) * r * .29), [(-.01, r * .045), (.022, r * .04), (.022, 0)], 6, paint='steel', name='nuts', **o)
def seat(s, x, y, z, w=.5, paint='cloth', back=.66, one=False):
    o = dict(paint=paint, name='seat', one=one); s.box((x, y, z + .2), (w, .15, .5), b=.05, **o); s.box((x, y + .09 + back / 2, z + .49), (w, back, .13), b=.05, r=(12, 0, 0), taper=(.9, 1), **o)
    if not s.L: s.box((x, y - .1, z + .22), (w * .8, .12, .42), paint='trim', name='seat', one=one)
def helm(s, x, y, z, r=.19, tilt=28):
    """the steering wheel and its column, on the left"""
    if s.L: return
    R = rot(-tilt); a = np.linspace(0, 2 * math.pi, 21); C = np.array([x, y, z]); s.tube([C + R @ np.array([math.cos(t) * r, math.sin(t) * r, 0]) for t in a], .016, 6, paint='trim', name='helm', one=True); s.tube([C + R @ np.array([0, 0, .0]), C + R @ np.array([0, 0, -.34])], .022, 6, paint='trim', name='helm', one=True); s.turn(C + R @ np.array([0, 0, -.02]), [(-.02, .05), (.02, .045), (.025, 0)], 10, paint='trim', name='helm', one=True)
    for t in (90, 210, 330): q = math.radians(t); s.tube([C, C + R @ np.array([math.cos(q) * r, math.sin(q) * r, 0])], .012, 5, paint='trim', name='helm', one=True)
def can(s, x, y, z, paint='skin', one=True, turn=0):
    """a jerrycan"""
    if s.L: s.box((x, y + .2, z), (.16, .4, .33), paint=paint, name='can', one=one); return
    s.box((x, y + .2, z), (.155, .4, .33), paint=paint, name='can', b=.03, one=one); s.box((x + .08, y + .2, z), (.012, .3, .05), paint=paint, name='can', r=(38, 0, 0), one=one); s.box((x + .08, y + .2, z), (.012, .3, .05), paint=paint, name='can', r=(-38, 0, 0), one=one)
    for d in (-.05, 0, .05): s.tube([(x + d, y + .395, z + .08), (x + d, y + .45, z + .05), (x + d, y + .45, z - .05), (x + d, y + .395, z - .08)], .011, 5, paint=paint, name='can', one=one)
    s.turn((x, y + .42, z - .125), [(-.03, .03), (.03, .03), (.035, 0)], 8, paint='trim', axis='y', name='can', one=one)
def mud(col=0x5d4c38, hi=1.0, amount=.85):
    """dried mud thrown up from the road"""
    def f(pos, nor, name, kind, base, rough, metal):
        x, y, z = pos.T; w = ~np.isin(kind, ['lamp', 'pane', 'cloth', 'glass']) & (y < WY - 1); n = P.noise(pos, 3.2, 71, 4); q = np.clip((hi - y) / hi, 0, 1) ** 1.1 * 1.5; k = np.where(w, P.step(.42, .78, q * .62 + n * .55) * amount, 0)
        t = (y > WY - 1) & np.isin(kind, ['rubber', 'frame', 'skin', 'steel', 'trim', 'chrome']); k = np.where(t, P.step(.38, .75, n) * .62 * amount, k); up = w & (nor[:, 1] > .55) & (y > .5); k = np.maximum(k, np.where(up, P.step(.45, .8, P.noise(pos, 1.6, 73, 3)) * .28, 0))
        base[:] = base * (1 - k[:, None]) + P.rgb(col) * (.82 + .36 * P.noise(pos, 14, 72, 2)[:, None]) * k[:, None]; rough[:] = rough * (1 - k) + .95 * k; metal[:] = metal * (1 - k)
    return f
def coat(a, b=None, rough=.6, **o): return P.two(a, a if b is None else b, edge=-.9, soft=.1, rough=rough, **o)
CAR = dict(dz=.4, reach=.8, glass=(.09, .12, .13), size=1024)
def look(**o): return dict(dict(panels=dict(all=(9, 9)), seam=.005, line=.25, deep=.3, chips=1.0, wear=1.15, bare=0x77797a), **o)

def driver(k, head, C, r=.19, tilt=28):
    """a soldier at the wheel (a part of his own: he's only there while somebody drives). head: his eyes, C: the steering wheel's middle"""
    if k.L: return
    x, y, z = head; o = dict(part='pit', one=True); R = rot(-tilt); q = lambda a, n, paint='cloth', **w: k.tube(a, w.pop('r', .06), w.pop('seg', 8), paint=paint, name=n, r1=w.pop('r1', None), **o)
    k.ball((x, y + .035, z + .02), (.135, .125, .158), 16, 8, paint='helm', name='helmet', a=(0, 104), **o); k.turn((x, y + .005, z + .02), [(-.012, .15), (.0, .154), (.014, .147)], 16, paint='helm', axis='y', name='helmet', **o); k.box((x, y + .09, z - .135), (.045, .05, .03), paint='trim', name='helmet', b=.008, **o)
    k.ball((x, y - .04, z - .01), (.085, .115, .105), 14, 9, paint='face', name='face', **o); k.ball((x, y - .035, z - .1), (.016, .03, .025), 7, 5, paint='face', name='face', **o); k.ball((x, y + .002, z - .02), (.09, .035, .102), 14, 5, paint='visor', name='goggles', a=(25, 155), **o)
    for s in (1, -1): k.ball((x + s * .088, y - .03, z + .02), (.025, .045, .035), 8, 6, paint='trim', name='ears', **o); q([(x + s * .085, y - .05, z), (x + s * .05, y - .14, z - .05)], 'strap', 'vest', r=.007, seg=4)
    q([(x, y - .1, z + .03), (x, y - .22, z + .05)], 'neck', 'face', r=.055)
    k.ball((x, y - .34, z + .06), (.215, .17, .135), 14, 8, paint='suit', name='torso', **o); k.ball((x, y - .56, z + .07), (.175, .2, .135), 12, 7, paint='suit', name='torso', **o); k.box((x, y - .42, z + .05), (.33, .36, .27), paint='vest', name='carrier', b=.05, **o)
    for d in (-.1, 0, .1): k.box((x + d, y - .5, z - .11), (.085, .15, .06), paint='vest', name='pouch', b=.015, **o)
    k.box((x + .1, y - .3, z - .1), (.06, .1, .035), paint='trim', name='radio', b=.01, **o)
    for s in (1, -1):
        h = np.array(C) + R @ np.array([s * r * .92, .05, .02]); e = np.array([x + s * .27, (y - .3) * .45 + h[1] * .55 - .1, (z + .05) * .5 + h[2] * .5 + .02]); q([(x + s * .17, y - .25, z + .06), (x + s * .235, y - .31, z + .05), e], 'arm', 'suit', r=.062, r1=.05); q([e, (e + h) / 2 + [0, .01, .0], h + [0, 0, .06]], 'fore', 'suit', r=.05, r1=.034); k.ball(h, (.038, .045, .045), 9, 6, paint='glove', name='hand', **o)
        k.ball(e, (.052, .052, .052), 8, 6, paint='suit', name='elbow', **o); kn = (x + s * .13, y - .66, z - .42); q([(x + s * .09, y - .7, z + .02), kn], 'thigh', 'suit', r=.085, r1=.065); k.ball(kn, (.068, .066, .068), 9, 6, paint='suit', name='knee', **o); q([kn, (x + s * .12, y - 1.0, z - .56)], 'shin', 'suit', r=.062, r1=.045); k.box((x + s * .12, y - 1.03, z - .62), (.1, .09, .26), paint='trim', name='boot', b=.03, **o)

# ================================================================ the Humvee
@plane('humvee', **CAR, data=dict(glassA=.5, nozzles=[], lights=[]), paint=look(camo=coat(0x77745c, rough=.72, blotch=0x6c6a54, f=.9, hard=.3), frame=0x5d5b48, over=[mud()]))
def humvee(k):
    F, R, wy, hw = -1.63, 1.67, .47, 1.07; X = lambda z, y: hw - .03 * smooth(1.12, 1.25, y) - .05 * smooth(.62, .42, y); S = side(X); U = lambda z, y: 1.035 - .105 * np.clip((y - 1.24) / .58, 0, 1.1); SU = side(U); o1 = (1, 0, 0)
    # the sides below the belt: fender, two doors, the back corner
    panel(k, [(-.705, .44), (-.705, 1.238), (-2.08, 1.115), (-2.215, 1.085), (-2.215, .62), (-2.19, .5), *arch(F, wy, .56)[::-1], (-1.0, .44)], S, o1, name='fend', lip=.03)
    for n, (a, b) in enumerate([(-.692, .262), (.276, 1.108)]):
        Q = rnd([(a, .46), (a, 1.232), (b, 1.232), (b, .46)], .04) if not n else rnd([(a, .46), (a, 1.232), (b, 1.232), (b, .78), (b - .06, .62), (b - .12, .46)], .04); panel(k, Q, S, o1, name=f'door{n}x', lip=.035)
        if k.L: continue
        m, d = (a + b) / 2, (b - a) / 2 - .1
        for sg in (1, -1): k.tube([(X(0, .58) + .002, .58, m - d * sg), (X(0, .85) + .004, .85, m), (X(0, 1.13) + .002, 1.13, m + d * sg)], .022, 6, paint='skin', name=f'press{n}{sg}')
        k.box((hw + .012, 1.16, b - .1), (.03, .035, .15), paint='trim', b=.01, name='handle'); k.box((hw - .0, 1.16, b - .1), (.02, .075, .19), paint='skin', b=.008, name='handle')
        for y in (.62, 1.06): k.turn((hw + .006, y, a - .004), [(-.05, .016), (.05, .016), (.05, 0)], 7, paint='frame', axis='y', name='hinge')
    panel(k, [(1.122, .47), (1.122, 1.238), (2.24, 1.238), (2.24, .62), (2.2, .52), *arch(R, wy, .56, -3)[::-1][:-1]][:0] or [(1.122, .8), (1.122, 1.238), (2.24, 1.238), (2.24, .62), *arch(R, wy, .56, 4, 148)], S, o1, name='quart', lip=.03)
    for z in (F, R): flare(k, z, wy, .57, hw - .05, hw + .09); well(k, z, wy, .6, .56, hw - .02)
    # above the belt: the door frames with their glass, the corner behind them
    w0, w1 = [(-.575, 1.3), (-.395, 1.745), (.195, 1.745), (.195, 1.3)], [(.35, 1.3), (.35, 1.745), (1.04, 1.745), (1.04, 1.3)]
    panel(k, [(-.68, 1.245), (-.455, 1.815), (1.13, 1.815), (1.13, 1.245)], SU, o1, holes=[rnd(w0, .035), rnd(w1, .035)], name='upper', lipin=.03)
    for w in (w0, w1): panel(k, w, side(lambda z, y: U(z, y) - .018), o1, part='glass', paint='glass', name='glass')
    if not k.L:
        k.box((1.02, 1.52, .272), (.02, .52, .012), paint='trim', name='gap', r=(0, 0, 10)); k.box((1.02, 1.245, .2), (.05, .018, 1.8), paint='trim', name='gap')
    panel(k, [(1.13, 1.245), (1.13, 1.815), (1.2, 1.815), (2.22, 1.27), (2.24, 1.245)], SU, o1, name='upper2')
    # the windscreen's frame, two panes, wipers
    W = lambda x, v: np.stack([x, 1.245 + .575 * v, -.712 + .262 * v], -1); wn = (0, .4, -1); g = [(.05, .12), (.925, .12), (.865, .89), (.05, .89)]; panel(k, [(0, 0), (1.03, 0), (.925, 1), (0, 1)], W, wn, holes=[rnd(g, .05)], name='wind', lipin=.03)
    panel(k, g, lambda x, v: W(x, v) + np.array([0, 0, .02]), wn, part='glass', paint='glass', name='glass'); k.tube([(.5, 1.29, -.735), (.24, 1.5, -.635)], .009, 5, paint='trim', name='wiper') if not k.L else None
    # the roof, its ribs, the slope behind with its hatch
    Y = lambda x, z: 1.862 - .028 * (x / .93) ** 4; panel(k, [(0, -.44), (.9, -.44), (.9, 1.16), (0, 1.16)], top(Y), (0, 1, 0), name='roof'); zs = np.linspace(-.45, 1.16, 6); bridge(k, [(.928, 1.815, z) for z in zs], [(.9, Y(.9, z), z) for z in zs], (0, 1, .3), name='redge', out=(.012, .012, 0))
    xs = np.linspace(0, .9, 5); bridge(k, [(x * 1.025, 1.82, -.45) for x in xs], [(x, Y(x, 0), -.44) for x in xs], (0, 1, .3), name='redge2', out=(0, .006, -.012))
    for z in (-.18, .14, .46, .78): k.box((0, 1.866, z), (1.56, .022, .05), paint='skin', b=.01, name='rib') if not k.L else None
    H = lambda x, v: np.stack([x, 1.85 - .585 * v, 1.16 + 1.07 * v], -1); hn = (0, 1, .55); panel(k, [(0, 0), (.915, 0), (1.03, 1), (0, 1)], H, hn, name='hatch'); k.L or [k.box((0, 1.79 - .5 * v, 1.28 + .92 * v), (1.5 + .15 * v, .025, .05), paint='skin', b=.01, r=(28, 0, 0), name='rib') for v in (.05, .33, .66, .94)]
    t = np.linspace(0, 1, 5); bridge(k, [(.915 + .115 * v, 1.85 - .585 * v, 1.16 + 1.07 * v) for v in t], [(float(U(0, 1.815 - .55 * v)), 1.815 - .55 * v, 1.15 + 1.08 * v) for v in t], (0, 1, 1), name='hedge', out=(.01, .01, .005))
    panel(k, [(0, .6), (1.03, .6), (1.045, 1.0), (1.035, 1.262), (0, 1.262)], front(2.24), (0, 0, 1), name='tail')
    # bonnet: the raised middle with its vents, the flat wings either side, the nose
    B = lambda x, z: 1.315 + (z + .76) * .115 - .012 * (x / .7) ** 2; v = [rnd([(.2, a), (.58, a), (.58, a + .035), (.2, a + .035)], .015, 2) for a in (-1.06, -1.16, -1.26, -1.36)]; panel(k, [(0, -2.02), (.7, -2.02), (.7, -.77), (0, -.77)], top(B), (0, 1, 0), holes=v, name='hood', lipin=.03); k.box((.39, 1.2, -1.2), (.5, .05, .5), paint='trim', name='under') if not k.L else None
    FT = lambda x, z: 1.238 + np.minimum(0, z + .72) * .09 - .03 * smooth(1.0, 1.05, x); panel(k, [(.69, -2.1), (1.045, -2.1), (1.045, -.705), (.69, -.705)], top(FT), (0, 1, 0), name='wing1')
    zs = np.linspace(-2.02, -.72, 6); bridge(k, [(.7, B(.7, z), z) for z in zs], [(.715, FT(.715, z), z) for z in zs], (0, 1, -1), name='hoodl'); bridge(k, [(x, B(x, -2.02), -2.02) for x in np.linspace(0, .7, 5)], [(x, 1.1, -2.215) for x in np.linspace(0, .715, 5)], (0, .8, -1.5), name='hoodf', out=(0, .02, -.02)); bridge(k, [(x, FT(x, -2.1), -2.1) for x in (.69, .85, 1.045)], [(x, 1.07, -2.215) for x in (.69, .85, 1.045)], (.9, .8, -1.5), name='hoodf2', out=(0, .01, -.01)); bridge(k, [(.7, B(.7, -2.02), -2.02), (.715, 1.1, -2.215)], [(.712, FT(.712, -2.02) - .01, -2.02), (.715, 1.06, -2.215)], (0, 1, -2.1), name='hoodl', n=1); k.box((0, 1.27, -.735), (1.98, .07, .08), paint='skin', b=.015, name='cowl')
    sl = [rnd([(x - .024, .76), (x - .024, 1.055), (x + .024, 1.055), (x + .024, .76)], .024) for x in (.062, .186, .31, .434, .558)]; panel(k, [(0, .64), (1.05, .64), (1.05, 1.08), (.72, 1.09), (0, 1.11)], front(-2.215), (0, 0, -1), holes=sl, name='grille', lipin=.04); k.box((0, .9, -2.13), (1.4, .4, .03), paint='trim', name='under') if not k.L else None
    lamp(k, (.83, .9, -2.215), .1); k.box((.985, .8, -2.215), (.09, .055, .05), paint='amber', b=.012, name='amb'); k.box((.985, .99, -2.215), (.08, .05, .05), paint='amber', b=.012, name='amb')
    # bumpers, hooks, the tail's lamps
    k.box((0, .6, -2.37), (2.02, .2, .11), paint='frame', b=.025, name='bump'); k.box((.48, .62, -2.27), (.1, .12, .2), paint='frame', name='bump'); k.box((0, .57, 2.33), (1.9, .16, .1), paint='frame', b=.025, name='bump2')
    for z, d in ((-2.42, -1), (2.38, 1)): k.tube([(.56, .6, z), (.56, .67, z + .05 * d), (.56, .6, z + .11 * d), (.56, .54, z + .05 * d), (.56, .58, z)], .018, 6, paint='steel', name='hook') if not k.L else None
    k.box((.9, 1.0, 2.25), (.2, .13, .05), paint='frame', b=.015, name='tl'); k.box((.95, 1.0, 2.275), (.07, .08, .015), paint='red', name='tlr'); k.box((.855, 1.0, 2.275), (.07, .08, .015), paint='amber', name='tla')
    # underneath: frame, axles, springs
    k.box((0, .6, .0), (1.15, .28, 4.1), paint='trim', name='pan'); k.box((.95, .47, .22), (.2, .05, 1.9), paint='frame', b=.015, name='sill')
    for z in (F, R): k.L or (k.tube([(0, .5, z), (.85, .47, z)], .05, 8, paint='trim', name='axle'), k.ball((0, .5, z), (.17, .16, .2), 10, 7, paint='trim', one=True, name='axle'), k.tube([(.3, .42, z - .2), (.84, .4, z)], .03, 6, paint='trim', name='axle'), k.tube([(.3, .42, z + .2), (.84, .4, z)], .03, 6, paint='trim', name='axle'), k.tube([(.62, .5, z + .1), (.56, .92, z + .1)], .06, 9, paint='steel', name='axle'))
    # mirrors, intake, aerial
    k.tube([(1.02, 1.28, -.66), (1.22, 1.3, -.74), (1.24, 1.58, -.74), (1.0, 1.66, -.52)], .012, 6, paint='trim', name='mirr') if not k.L else None; k.box((1.255, 1.45, -.745), (.19, .27, .05), paint='frame', b=.02, name='mirr'); k.box((1.255, 1.45, -.717), (.16, .23, .006), paint='mirror', name='mirg')
    k.tube([(.97, 1.12, -.98), (.98, 1.62, -.88)], .048, 10, paint='trim', one=True, name='snork'); k.turn((.985, 1.66, -.87), [(-.06, .06), (-.04, .09), (.03, .09), (.06, .05), (.07, 0)], 14, paint='trim', axis='y', one=True, name='snork')
    k.tube([(-.96, 1.24, 2.1), (-.96, 1.36, 2.12), (-.97, 2.2, 2.2), (-.99, 3.05, 2.34)], .011, 5, paint='trim', one=True, r1=.004, name='mast'); k.turn((-.96, 1.28, 2.1), [(-.05, .04), (.03, .035), (.06, .015)], 8, paint='trim', axis='y', one=True, name='mast') if not k.L else None
    # what it carries behind: the spare wheel, two cans on a rack
    k.turn((.5, .96, 2.4), [(-.13, .22), (-.15, .3), (-.1, .4), (.1, .4), (.15, .3), (.13, .22)], 20, paint='rubber', one=True, name='spare'); k.turn((.5, .96, 2.4), [(.13, .22), (.05, .2), (.06, .07), (.1, .06), (.1, 0)], 14, paint='frame', one=True, name='spare2')
    can(k, -.62, .7, 2.44, turn=1); can(k, -.44, .7, 2.44); k.box((-.53, .69, 2.44), (.42, .03, .4), paint='trim', one=True, name='rack'); k.L or [k.tube([(-.75, .7, 2.28), (-.75, .9, 2.28), (-.75, .9, 2.62), (-.31, .9, 2.62), (-.31, .9, 2.28), (-.31, .7, 2.28)], .012, 5, paint='trim', one=True, name='rack')]
    # inside
    k.box((0, .96, .25), (.62, .4, 2.0), paint='trim', b=.04, name='tunnel'); k.box((0, .74, .3), (1.95, .05, 1.95), paint='trim', name='floor'); k.box((0, 1.16, -.6), (1.9, .2, .22), paint='trim', b=.03, name='dash'); k.box((-.62, 1.18, -.48), (.42, .16, .02), paint='panel', one=True, name='dials')
    for z in (-.32, .5): seat(k, .62, .9, z)
    helm(k, -.62, 1.24, -.3); driver(k, (-.62, 1.6, 0), (-.62, 1.24, -.3)); wheel(k, .47, .33, 20, 'frame', .5)

# ================================================================ the pickup
@plane('pickup', **CAR, data=dict(glassA=.5), paint=look(camo=coat(0xb5ad99, rough=.4), metal=.15, chips=.6, wear=.9, frame=0x25272a, over=[mud(hi=.95, amount=.8)]))
def pickup(k):
    F, R, wy = -1.62, 1.42, .39; o1 = (1, 0, 0); nose = lambda z: .15 * smooth(-1.75, -2.34, z) ** 1.6; X = lambda z, y: .905 - .09 * np.clip((y - .74) / .4, -1, 1) ** 2 * .6 - .035 * smooth(.6, .38, y) - nose(z) + .012 * np.exp(-((y - .86) / .03) ** 2); S = side(X)
    E = lambda z: 1.012 - .125 * np.clip((-.95 - z) / 1.25, 0, 1.2) ** 1.7; U = lambda z, y: .862 - .15 * np.clip((y - 1.0) / .7, 0, 1.1) ** 1.15; SU = side(U); tz = np.linspace(-.752, -2.24, 9)
    panel(k, [(-.752, .36), *[(z, float(E(z))) for z in tz], (-2.275, .78), (-2.255, .62), (-2.13, .6), *arch(F, wy, .47, 8, 172)[::-1], (-1.12, .35)], S, o1, name='fend', lip=.03)
    panel(k, rnd([(-.74, .36), (-.74, 1.0), (.215, 1.0), (.215, .36)], .05), S, o1, name='door0x', lip=.03); panel(k, [(.227, .36), (.227, 1.0), (.345, 1.0), (.345, .36)], S, o1, name='cabb', lip=.02)
    panel(k, [(.375, .4), (.375, 1.0), (2.46, 1.0), (2.47, .5), (2.2, .46), *arch(R, wy, .47, 8, 172), (.9, .38)], S, o1, name='bed', lip=.03, step=.2)
    for z in (F, R): flare(k, z, wy, .465, .8, .925 - (.02 if z < 0 else 0), t=.028, a0=4, a1=176); well(k, z, wy, .49, .5, .86)
    # above the belt
    w = [(-.74, 1.06), (-.33, 1.6), (.12, 1.6), (.16, 1.06)]; panel(k, [(-.985, 1.005), (-.44, 1.69), (.25, 1.69), (.345, 1.005)], SU, o1, holes=[rnd(w, .045)], name='upper', lipin=.03); panel(k, w, side(lambda z, y: U(z, y) - .016), o1, part='glass', paint='glass', name='glass')
    k.L or k.tube([(.868, 1.02, -.93), (.868, 1.02, .2)], .011, 5, paint='trim', name='gap')
    W = lambda x, v: np.stack([x, 1.005 + .69 * v, -1.0 + .565 * v - .05 * (1 - (x / .86) ** 2)], -1); wn = (0, .6, -1); panel(k, [(-.865, 0), (.865, 0), (.72, 1), (-.72, 1)], W, wn, holes=[rnd([(-.795, .07), (.795, .07), (.672, .93), (-.672, .93)], .06)], name='wind', lipin=.02, one=True)
    panel(k, [(-.795, .07), (.795, .07), (.672, .93), (-.672, .93)], lambda x, v: W(x, v) + np.array([0, 0, .015]), wn, part='glass', paint='glass', name='glass', one=True)
    Q = lambda x, v: np.stack([x, 1.005 + .685 * v, .35 - .1 * v], -1); panel(k, [(-.862, 0), (.862, 0), (.71, 1), (-.71, 1)], Q, (0, 0, 1), holes=[rnd([(-.66, .2), (.66, .2), (.6, .86), (-.6, .86)], .06)], name='rear', lipin=.02, one=True); panel(k, [(-.66, .2), (.66, .2), (.6, .86), (-.6, .86)], lambda x, v: Q(x, v) - np.array([0, 0, .015]), (0, 0, 1), part='glass', paint='glass', name='glass', one=True)
    k.box((0, .7, .345), (1.7, .6, .02), name='rearl', paint='skin', one=True)
    Y = lambda x, z: 1.745 - .038 * (x / .7) ** 2 - .05 * smooth(-.25, -.44, z) - .02 * smooth(.1, .26, z); panel(k, [(0, -.45), (.69, -.45), (.69, .255), (0, .255)], top(Y), (0, 1, 0), name='roof', step=.14); zs = np.linspace(-.45, .255, 5); bridge(k, [(.69, Y(.69, z), z) for z in zs], [(float(U(0, 1.69)), 1.69, z) for z in zs], (0, 1, 0), name='redge', out=(.008, .008, 0))
    if not k.L:
        for sx in (.2, -.45): k.tube([(sx, 1.05, -1.07), (sx - .5, 1.1, -1.01)], .009, 5, paint='trim', name='wiper', one=True)
    # bonnet, wings, the nose with its grille and lamps, bumper
    B = lambda x, z: E(z) + .03 - .028 * (np.abs(x) / .72) ** 2 + .014 * smooth(.3, .4, np.abs(x)) * smooth(.62, .5, np.abs(x)); panel(k, [(0, -2.2), (.66, -2.2), (.72, -2.05), (.75, -.99), (0, -1.045)], top(B), (0, 1, 0), name='hood', lip=.02, step=.13)
    fx = lambda z: X(z, E(z)) + .0; panel(k, [(.672, -2.2), (float(fx(-2.24)), -2.24), *[(float(fx(z)), z) for z in tz[::-1]], (.86, -.752), (.86, -.97), (.765, -1.0), (.733, -2.05)], top(lambda x, z: E(z) + .012 * (1 - (np.abs(x) - .66) / .24)), (0, 1, 0), name='wing1', step=.13)
    k.box((0, 1.0, -.99), (1.5, .03, .1), paint='trim', name='cowl')
    Z = lambda x, y: -2.325 + .15 * (np.abs(x) / .8) ** 3 + .09 * smooth(.8, .91, y) ** 1.5; hl = rnd([(.5, .7), (.5, .845), (.735, .84), (.735, .7)], .03); gr = [(-.44, .68), (.44, .68), (.44, .83), (-.44, .83)]; panel(k, [(-.79, .6), (.79, .6), (.79, .875), (-.79, .875)], front(Z), (0, .2, -1), holes=[rnd(gr, .03), hl, [(-x, y) for x, y in hl][::-1]], name='grille', lipin=.05, one=True, step=.1); bridge(k, [(x, .875, float(Z(x, .875))) for x in np.linspace(0, .79, 7)], [(x, float(B(x, -2.2)) if x < .68 else float(E(-2.24)) + .005, -2.2 if x < .68 else -2.235) for x in np.linspace(0, .79, 7)], (0, .6, -1.8), name='lip')
    k.box((0, .755, -2.255), (.9, .18, .03), paint='trim', name='under')
    for y in (.705, .755, .805): k.L or k.box((0, y, -2.3), (.88, .016, .03), paint='chrome', name='bars', b=.005)
    k.box((.617, .772, -2.24), (.24, .15, .06), paint='lamp', name='lensl', b=.02); k.box((.76, .772, -2.17), (.075, .13, .08), paint='amber', name='amb', b=.015, r=(0, -35, 0))
    BZ = lambda x, y: -2.435 + .2 * (np.abs(x) / .9) ** 3 + .05 * smooth(.5, .62, y); panel(k, [(0, .36), (.87, .36), (.88, .6), (0, .6)], front(BZ), (0, 0, -1), name='bump', paint='frame', step=.12); xs = np.linspace(0, .88, 6); bridge(k, [(x, .6, float(BZ(x, .6))) for x in xs], [(x, .62, -2.24) for x in xs], (0, 0, -2), paint='frame', name='bumpt'); k.box((.865, .48, -2.16), (.05, .24, .24), paint='frame', name='bumps', b=.02)
    k.tube([(.44, .42, -2.47), (.44, .9, -2.5), (.4, .97, -2.47), (0, .97, -2.5)], .027, 9, paint='trim', name='bull'); k.tube([(0, .7, -2.54), (.44, .7, -2.5)], .02, 8, paint='trim', name='bull')
    if not k.L: lamp(k, (.22, .86, -2.55), .075, rim='trim', d=.08)
    # the bed: its inner sides, floor, tailgate, rails, wheel boxes
    panel(k, [(.4, .62), (.4, 1.0), (2.42, 1.0), (2.42, .62)], side(.83), (-1, 0, 0), name='bedin', paint='skin', step=.5); k.box((.85, 1.008, 1.42), (.075, .022, 2.08), paint='trim', name='rail', b=.008); k.box((0, .61, 1.41), (1.66, .03, 2.04), paint='frame', name='bedfl'); k.box((0, .82, .395), (1.68, .4, .03), paint='skin', name='bedfr')
    for x in np.linspace(.08, .76, 6): k.L or k.box((x, .63, 1.41), (.05, .014, 2.0), paint='frame', name='bedfl', b=.005)
    k.box((.71, .71, R), (.25, .2, .88), paint='frame', b=.06, name='wbox')
    tg = rnd([(.12, .62), (.12, .9), (.66, .9), (.66, .62)], .04); TZ = lambda x, y: 2.478 - .012 * smooth(.0, .03, np.minimum(np.minimum(x - .12, .66 - x), np.minimum(y - .64, .88 - y))); panel(k, [(0, .5), (.78, .5), (.78, 1.0), (0, 1.0)], front(TZ), (0, 0, 1), name='gate', step=.06); k.box((0, .8, 2.425), (1.56, .4, .02), name='gatein', paint='skin'); k.box((0, 1.0, 2.45), (1.6, .02, .07), paint='trim', name='rail'); k.box((0, .92, 2.485), (.2, .05, .02), paint='trim', name='handle', b=.008)
    k.box((.84, .8, 2.462), (.1, .3, .05), paint='red', name='tlr', b=.015); k.box((.84, .69, 2.468), (.09, .06, .05), paint='lamp', name='tll', b=.01); k.box((0, .5, 2.55), (1.72, .13, .12), paint='frame', name='bump2', b=.025); k.box((0, .57, 2.53), (1.0, .02, .14), paint='trim', name='bump2')
    # handles, hinges, mirrors, sills, mud flaps
    k.box((.915, .9, .11), (.03, .035, .15), paint='trim', b=.01, name='handle'); k.box((.99, 1.1, -.76), (.16, .17, .09), paint='trim', b=.03, name='mirr'); k.box((.99, 1.1, -.712), (.13, .13, .006), paint='mirror', name='mirg'); k.tube([(.86, 1.03, -.8), (.93, 1.06, -.78)], .025, 6, paint='trim', name='mirr'); k.tube([(.88, .34, -1.02), (.9, .31, -.9), (.9, .31, .8), (.88, .34, .92)], .035, 8, paint='trim', name='step')
    for z in (F + .52, R + .5): k.box((.8, .32, z), (.2, .24, .012), paint='rubber', name='flap')
    # underneath
    k.box((0, .5, .0), (1.1, .2, 4.3), paint='trim', name='pan')
    for z in (F, R): k.L or (k.tube([(0, .4, z), (.72, wy, z)], .05, 8, paint='trim', name='axle'), k.ball((.1, .4, z), (.15, .15, .17), 10, 7, paint='trim', one=True, name='axle'), k.tube([(.5, .36, z - .55), (.5, .31, z), (.5, .38, z + .55)], .025, 5, paint='trim', name='axle'), k.tube([(.56, .36, z + .08), (.5, .75, z + .12)], .035, 7, paint='gold', name='axle'))
    # the load: the roll bar with its lamps, the spare, a crate under a strap, cans
    for q in ([(.73, .98, .5), (.7, 1.6, .47), (.62, 1.8, .46), (0, 1.81, .46)], [(.69, 1.7, .48), (.75, 1.0, 1.25)], [(.72, 1.35, .48), (0, 1.36, .48)]): k.tube(q, .033, 9, paint='trim', name='roll')
    for x in (.17, .45): k.L or (lamp(k, (x, 1.9, .42), .08, rim='trim', d=.09), k.tube([(x, 1.8, .47), (x, 1.85, .48)], .015, 5, paint='trim', name='roll'))
    k.turn((-.34, .76, 1.84), [(-.13, .22), (-.14, .3), (-.1, .4), (.1, .4), (.14, .3), (.13, .22)], 20, paint='rubber', axis='y', one=True, name='spare'); k.turn((-.34, .76, 1.84), [(.13, .22), (.04, .2), (.05, .07), (.09, .06), (.09, 0)], 14, paint='steel', axis='y', one=True, name='spare2')
    k.box((.36, .87, .98), (.66, .48, .6), paint='plank', one=True, name='crate')
    if not k.L:
        for y in (.69, .87, 1.05): k.box((.36, y, .98), (.69, .05, .63), paint='plank', one=True, name='crate', b=.008)
        for z in (.8, 1.16): k.tube([(.69, .64, z), (.71, 1.11, z), (.36, 1.125, z), (.01, 1.11, z), (.03, .64, z)], .014, 5, paint='rope', one=True, name='rope')
    can(k, .26, .63, 1.56); can(k, .46, .63, 1.56, paint='beltred'); k.box((-.42, .72, .78), (.5, .2, .36), paint='frame', one=True, name='box', b=.03)
    # inside
    k.box((0, .68, -.2), (.3, .2, 1.1), paint='trim', b=.03, name='tunnel'); k.box((0, .56, -.25), (1.64, .04, 1.15), paint='trim', name='floor'); k.box((0, .95, -.85), (1.6, .2, .3), paint='trim', b=.05, name='dash'); k.box((-.42, 1.03, -.72), (.36, .1, .03), paint='panel', one=True, name='dials', r=(-15, 0, 0)); seat(k, .42, .72, -.42, .5); helm(k, -.42, 1.06, -.52, .18); driver(k, (-.42, 1.44, -.12), (-.42, 1.06, -.52), .18)
    k.tube([(.66, 1.42, -.6), (.66, 1.42, -.5)], .01, 4, paint='trim', name='mirr') if not k.L else None; k.box((0, 1.57, -.57), (.2, .06, .02), paint='trim', name='mirr', b=.01, one=True); wheel(k, .4, .27, 20, 'steel', .6, deep=.28, bolts=6)

# ================================================================ the buggy
@plane('buggy', **CAR, data=dict(glassA=.5), paint=look(camo=coat(0xb0894a, rough=.5), frame=0x202329, over=[mud(hi=1.1)]))
def buggy(k):
    F, R, y0 = -1.3, 1.25, .42; T = lambda P, r=.03, p='frame', n='tube', **o: k.tube(P, r, 9 if r > .025 else 7, paint=p, name=n, **o)
    # the nose, floor and side panels
    N = lambda x, z: .72 + .26 * smooth(-1.78, -.6, z) - .1 * (np.abs(x) / .42) ** 2.4; panel(k, [(0, -1.78), (.3, -1.78), (.4, -1.6), (.5, -.66), (0, -.66)], top(N), (0, 1, 0), name='hood', step=.12); SZ = lambda z, y: .5 - .2 * smooth(-.66, -1.8, z); zs = np.linspace(-1.76, -.66, 7); hx = lambda z: float(np.interp(z, [-1.78, -1.6, -.66], [.3, .4, .5])); bridge(k, [(hx(z), float(N(hx(z), z)), z) for z in zs], [(hx(z) + .03, .46 + .12 * float(smooth(-1.3, -1.78, z)), z) for z in zs], (0, .6, -1), name='nside', n=4, out=(.03, 0, 0)); xs = np.linspace(0, .3, 4); bridge(k, [(x, float(N(x, -1.78)), -1.78) for x in xs], [(x, .56, -1.72) for x in xs], (0, .65, -1), name='nose', n=4, out=(0, 0, -.04))
    k.box((0, .4, -.2), (1.3, .035, 2.0), paint='frame', name='floor'); k.box((0, .43, -1.3), (.8, .05, .9), paint='frame', name='floor', r=(-8, 0, 0))
    panel(k, rnd([(-.58, .5), (-.56, .9), (.05, .84), (.78, .84), (.78, .5)], .05), side(.735), (1, 0, 0), name='sidep', step=.3, lip=.02); panel(k, rnd([(-.58, .5), (-.56, .9), (.05, .84), (.78, .84), (.78, .5)], .05), side(.715), (-1, 0, 0), name='sidein', paint='trim', step=.5)
    panel(k, [(0, -.1), (.56, -.1), (.56, .7), (0, .7)], top(lambda x, z: 1.8 - .02 * (x / .56) ** 2), (0, 1, 0), name='roof', lip=.02); panel(k, [(0, -.1), (.56, -.1), (.56, .7), (0, .7)], top(1.765), (0, -1, 0), name='roofin', paint='trim', step=.5)
    # the cage
    T([(.36, .42, -1.72), (.7, .43, -.78), (.72, .44, .0), (.7, .46, .85), (.42, .6, 1.72)]); T([(.34, .8, -1.72), (.52, .93, -1.1), (.7, 1.0, -.66), (.72, .95, .1), (.7, .92, .85), (.42, 1.0, 1.72)]); T([(.7, 1.0, -.66), (.62, 1.6, -.2), (.58, 1.74, -.02), (.59, 1.77, .35), (.58, 1.76, .72), (.42, 1.0, 1.72)]); T([(.58, 1.76, .72), (.7, .92, .84), (.7, .46, .85)])
    for P in ([(0, 1.745, -.03), (.57, 1.74, -.03)], [(0, 1.765, .72), (.58, 1.76, .72)], [(0, 1.0, -.66), (.7, 1.0, -.66)], [(0, 1.0, 1.72), (.42, 1.0, 1.72)], [(0, .6, 1.72), (.42, .6, 1.72)], [(.36, .42, -1.72), (.34, .8, -1.72)], [(0, .8, -1.72), (.34, .8, -1.72)], [(0, .42, -1.72), (.36, .42, -1.72)], [(.42, .6, 1.72), (.42, 1.0, 1.72)], [(0, 1.2, .76), (.66, 1.2, .78)]): T(P, .027)
    for P in ([(.7, .43, -.72), (.71, .95, .1)], [(.72, .44, .08), (.71, .94, .1)], [(0, 1.765, .72), (.64, .95, .84)], [(.5, 1.36, 1.22), (.58, .95, .9)]): T(P, .019)
    k.tube([(.28, .5, -1.86), (.28, .84, -1.9), (0, .84, -1.92)], .024, 8, paint='trim', name='bull'); k.tube([(0, .6, -1.9), (.28, .6, -1.88)], .02, 7, paint='trim', name='bull')
    # arms, springs, mudguards
    for z in (F, R):
        for dz in (-.2, .2): T([(.38, .46, z + dz), (.84, y0, z)], .022, 'steel', 'arms'); T([(.38, .62, z + dz * .8), (.82, y0 + .12, z)], .018, 'steel', 'arms')
        a, b = np.array([.76, .46, z + .1]), np.array([.48, .98, z + .12]); T([a, b], .024, 'steel', 'shock'); T([b - (b - a) * .1, b + (b - a) * .16], .036, 'chrome', 'shock')
        if not k.L: t = np.linspace(0, 1, 64); d = unit(b - a); u = unit(np.cross(d, [0, 0, 1.])); w = np.cross(d, u); T([a + (b - a) * (.12 + .74 * q) + (u * math.cos(q * 2 * math.pi * 8) + w * math.sin(q * 2 * math.pi * 8)) * .048 for q in t], .0105, 'gold', 'spring')
    T([(0, y0, R), (.86, y0, R)], .03, 'steel', 'arms'); T([(0, .5, F + .24), (.8, y0 + .02, F + .2)], .014, 'steel', 'arms')
    flare(k, F, y0, .5, .8, 1.13, t=.02, a0=22, a1=150, paint='skin'); flare(k, F, y0, .495, .81, 1.12, t=.004, a0=23, a1=149, paint='trim'); flare(k, R, y0, .52, .8, 1.13, t=.02, a0=30, a1=140, paint='skin')
    # lamps: two in the nose, four on the roof; the tail's
    lamp(k, (.26, .93, -1.56), .1, rim='trim', d=.13); k.tube([(.26, .74, -1.5), (.26, .84, -1.49)], .018, 6, paint='trim', name='lamps')
    for x in (.13, .39): lamp(k, (x, 1.88, -.12), .085, rim='trim', d=.08)
    k.box((.32, .8, 1.765), (.1, .07, .04), paint='red', name='tlr', b=.015); k.box((0, .8, 1.76), (.34, .14, .02), paint='frame', name='plate', b=.005)
    # seats with belts, the dash, a fire bottle
    for s1 in (1,): seat(k, .34, .58, -.2, .46, back=.78); k.box((.34, 1.38, .46), (.26, .16, .1), paint='cloth', name='seat', b=.04)
    for dx in (-.1, .1): k.L or k.box((.34 + dx, 1.0, .2), (.05, .62, .012), paint='beltred', name='belt', r=(12, 0, 0))
    k.box((0, .9, -.62), (1.2, .2, .12), paint='trim', name='dash', b=.03); k.box((-.34, .93, -.55), (.4, .13, .02), paint='panel', one=True, name='dials'); k.box((.28, .93, -.55), (.34, .12, .02), paint='panel', one=True, name='dials'); helm(k, -.34, 1.03, -.28, .17, 24); driver(k, (-.34, 1.34, .1), (-.34, 1.03, -.28), .17, 24); T([(0, .44, -.16), (0, .68, -.14)], .012, 'steel', 'stick', one=True); k.ball((0, .7, -.14), .028, 8, 6, paint='trim', one=True, name='stick'); k.tube([(0, .5, .4), (0, .8, .44)], .05, 9, paint='beltred', one=True, name='bottle')
    # the engine: block, heads, pipes, filter, belts and fan; the radiator above, the spare wheel, a tank
    k.box((0, .66, 1.18), (.42, .34, .58), paint='steel', name='engine', b=.03, one=True); k.box((0, .5, 1.16), (.3, .1, .5), paint='trim', name='engine', b=.02, one=True)
    for sx in (1,): k.box((.24, .82, 1.18), (.17, .17, .54), paint='steel', name='engine', r=(0, 0, -38), b=.03); k.box((.3, .9, 1.18), (.12, .06, .5), paint='beltred', name='engine', r=(0, 0, -38), b=.02)
    if not k.L:
        for i in range(4): z = .98 + i * .135; k.tube([(.33, .78, z), (.43, .74, z), (.45, .66, z + .06), (.43, .62, z + .14)], .022, 6, paint='burnt', name='exh')
    k.tube([(.43, .63, 1.0), (.42, .62, 1.6), (.36, .74, 1.86), (.34, .9, 2.0)], .042, 9, paint='burnt', name='exh'); k.turn((0, 1.02, 1.16), [(-.06, .1), (-.05, .15), (.05, .15), (.07, .1), (.08, 0)], 16, paint='chrome', axis='y', one=True, name='filter'); k.turn((0, .74, .86), [(-.02, 0), (-.02, .1), (.02, .1), (.02, 0)], 14, paint='trim', one=True, name='fan'); k.turn((.11, .6, .86), [(-.02, 0), (-.02, .06), (.02, .06)], 12, paint='trim', name='fan')
    k.turn((0, 1.33, 1.24), [(-.14, .23), (-.16, .3), (-.11, .41), (.11, .41), (.16, .3), (.14, .23)], 20, paint='rubber', axis='y', one=True, name='spare'); k.turn((0, 1.33, 1.24), [(.14, .23), (.05, .2), (.06, .07), (.1, .06), (.1, 0)], 14, paint='steel', axis='y', one=True, name='spare2'); T([(0, 1.16, 1.24), (.5, 1.16, 1.24)], .022); k.box((.56, .68, 1.28), (.12, .3, .5), paint='frame', name='tank', b=.04)
    k.tube([(-.56, 1.76, .7), (-.57, 2.3, .78), (-.6, 2.85, .95)], .007, 4, paint='trim', r1=.003, one=True, name='mast'); wheel(k, .43, .34, 16, 'steel', .52, deep=.4, bolts=6)

# ================================================================ the cargo truck
@plane('truck', **dict(CAR, reach=1.1), data=dict(glassA=.5), paint=look(camo=coat(0x676748, rough=.75, blotch=0x5c5c40, f=.8, hard=.3), frame=0x4a4b34, over=[mud(hi=1.25)]))
def truck(k):
    F, R1, R2, wy = -2.35, 1.35, 2.55, .52; o1 = (1, 0, 0)
    # the bonnet, its sides with louvres, the grille in its frame
    B = lambda x, z: 1.5 + (z + 1.35) * .07 - .05 * (np.abs(x) / .5) ** 2.2; HW = lambda z: .56 + (z + 1.35) * .035; panel(k, [(0, -3.05), (.44, -3.05), (.5, -1.36), (0, -1.36)], top(B), (0, 1, 0), name='hood', step=.16, lip=.02); zs = np.linspace(-3.05, -1.36, 6); bx = lambda z: .44 + .06 * (z + 3.05) / 1.69; bridge(k, [(bx(z), float(B(bx(z), z)), z) for z in zs], [(float(HW(z)), 1.3 + (z + 1.35) * .04, z) for z in zs], (0, 1, -2), name='hoode', n=4, out=(.03, .03, 0))
    lv = [rnd([(z, .98), (z, 1.2), (z + .05, 1.2), (z + .05, .98)], .02, 2) for z in np.arange(-2.5, -1.5, .11)]; panel(k, [(-3.05, .82), (-3.05, 1.232), (-1.36, 1.3), (-1.36, .82)], side(lambda z, y: HW(z)), o1, holes=lv, name='hoods', lipin=.03); k.box((.44, 1.08, -2.0), (.02, .3, 1.2), paint='trim', name='under')
    sl = [rnd([(x - .022, .9), (x - .022, 1.28), (x + .022, 1.28), (x + .022, .9)], .02) for x in np.linspace(.045, .405, 5)]; panel(k, [(0, .8), (.5, .8), (.5, 1.22), (.42, 1.325), (0, 1.355)], front(-3.1), (0, 0, -1), holes=sl, name='grille', lipin=.04); k.box((0, 1.08, -3.0), (.9, .5, .03), paint='trim', name='under'); xs = np.linspace(0, .44, 5); bridge(k, [(x, float(B(x, -3.05)), -3.05) for x in xs], [(x, 1.355 - .03 * (x / .42) ** 2, -3.1) for x in xs], (0, 1, -2), name='hoodf', out=(0, .01, -.01)); bridge(k, [(.5, .8, -3.1), (.5, 1.22, -3.1), (.42, 1.325, -3.1)], [(float(HW(-3.05)), .82, -3.04), (float(HW(-3.05)), 1.235, -3.04), (.46, 1.34, -3.045)], (0, 1, -2), name='hoodf2')
    for x in (.16, .36): k.tube([(x, .7, -3.3), (x, 1.34, -3.3), (x, 1.42, -3.14)], .016, 6, paint='frame', name='guard')
    k.tube([(0, 1.34, -3.3), (.5, 1.34, -3.3), (.58, 1.28, -3.28), (.58, .72, -3.3)], .018, 7, paint='frame', name='guard')
    # the round mudguards
    a = np.radians(np.linspace(-4, 184, 7 if k.L else 21)); r = .7; PX = [.56, .8, 1.06, 1.13, 1.15]; PR = [0, 0, -.005, -.03, -.085]; G = np.stack([np.stack([0 * a + x, wy + .04 + np.sin(a) * (r + d), F + .02 + np.cos(a) * (r + d) * 1.04], 1) for x, d in zip(PX, PR)]); u = np.stack([np.stack([a * r, 0 * a + x], 1) for x in PX]); k.grid('body', G, u, np.array([.8, wy, F]), paint='skin', name='guardt'); k.grid('body', G * [1, 1, 1] - [.008, .008, 0], u, np.array([.8, wy, F]), flip=True, paint='trim', name='guardin'); k.box((.9, .6, -1.45), (.5, .04, .5), paint='frame', name='stepb', b=.01); k.box((.84, 1.28, -3.0 + .28), (.1, .05, .1), paint='frame', name='lamps', b=.01)
    lamp(k, (.84, 1.3, -2.83), .13, d=.13); k.box((1.06, 1.2, -2.76), (.1, .08, .08), paint='amber', name='amb', b=.015); k.box((0, .8, -3.33), (2.26, .24, .09), paint='frame', name='bump', b=.02); k.tube([(.66, .78, -3.37), (.66, .86, -3.43), (.66, .78, -3.48), (.66, .72, -3.43), (.66, .76, -3.38)], .02, 6, paint='steel', name='hook') if not k.L else None
    # the cab: doors, pillars, two-pane windscreen, roof, back wall with a window
    C = side(lambda z, y: .985 - .03 * smooth(1.0, .74, y)); U = lambda z, y: .985 - .09 * np.clip((y - 1.5) / .78, 0, 1.1); SU = side(U); panel(k, [(-1.36, .78), (-1.36, 1.49), (-1.29, 1.49), (-1.29, .78)], C, o1, name='cabf'); panel(k, rnd([(-1.28, .78), (-1.28, 1.49), (-.42, 1.49), (-.42, .78)], .05), C, o1, name='door0x', lip=.03); panel(k, [(-.41, .78), (-.41, 1.49), (-.3, 1.49), (-.3, .78)], C, o1, name='cabb')
    w = [(-1.2, 1.56), (-1.09, 2.2), (-.48, 2.2), (-.48, 1.56)]; panel(k, [(-1.36, 1.495), (-1.2, 2.28), (-.3, 2.28), (-.3, 1.495)], SU, o1, holes=[rnd(w, .05)], name='upper', lipin=.03); panel(k, w, side(lambda z, y: U(z, y) - .016), o1, part='glass', paint='glass', name='glass'); k.box((.99, 1.495, -.85), (.03, .02, .86), paint='trim', name='gap')
    W = lambda x, v: np.stack([x, 1.5 + .78 * v, -1.375 + .165 * v], -1); wn = (0, .2, -1); g = [(.045, .08), (.9, .08), (.825, .92), (.045, .92)]; panel(k, [(0, 0), (.985, 0), (.895, 1), (0, 1)], W, wn, holes=[rnd(g, .05)], name='wind', lipin=.03); panel(k, g, lambda x, v: W(x, v) + np.array([0, 0, .02]), wn, part='glass', paint='glass', name='glass'); k.box((0, 1.44, -1.36), (1.96, .1, .06), paint='skin', name='cowl', b=.015); panel(k, [(.56, .8), (.985, .8), (.985, 1.42), (.56, 1.42)], front(-1.365), (0, 0, -1), name='fire'); k.L or k.tube([(.66, 2.24, -1.24), (.4, 1.9, -1.32)], .009, 5, paint='trim', name='wiper')
    Y = lambda x, z: 2.345 - .03 * (x / .87) ** 4; panel(k, [(0, -1.2), (.87, -1.2), (.87, -.3), (0, -.3)], top(Y), (0, 1, 0), name='roof'); zs = np.linspace(-1.21, -.3, 5); bridge(k, [(.87, float(Y(.87, z)), z) for z in zs], [(float(U(0, 2.28)), 2.28, z) for z in zs], (0, 2, -.7), name='redge', out=(.012, .012, 0)); xs = np.linspace(0, .89, 5); bridge(k, [(x, float(Y(min(x, .87), 0)), -1.2) for x in xs], [(x, 2.28, -1.21) for x in xs], (0, 2, -.7), name='redge2', out=(0, .01, -.012))
    k.L or [k.box((x, 2.35, -.76), (.05, .022, .8), paint='skin', b=.01, name='rib') for x in (.2, .55)]
    bw = [(-.45, 1.68), (-.45, 2.06), (.45, 2.06), (.45, 1.68)]; panel(k, [(-.98, .78), (-.98, 1.5), (-.89, 2.34), (.89, 2.34), (.98, 1.5), (.98, .78)], front(-.3), (0, 0, 1), holes=[rnd(bw, .05)], name='cabr', one=True, step=.3, lipin=.02); panel(k, bw, front(-.31), (0, 0, 1), part='glass', paint='glass', name='glass', one=True)
    k.box((1.0, 1.36, -.52), (.03, .035, .15), paint='trim', b=.01, name='handle'); k.L or [k.turn((1.0, y, -1.285), [(-.05, .016), (.05, .016), (.05, 0)], 7, paint='frame', axis='y', name='hinge') for y in (.95, 1.3)]; k.L or k.tube([(.98, 1.52, -1.33), (1.2, 1.56, -1.42), (1.22, 2.02, -1.42), (.94, 2.1, -1.24)], .012, 6, paint='trim', name='mirr'); k.box((1.24, 1.8, -1.43), (.18, .38, .05), paint='frame', b=.02, name='mirr'); k.box((1.24, 1.8, -1.402), (.15, .34, .006), paint='mirror', name='mirg')
    # the frame, axles, tank, air cleaner, exhaust, spare wheel
    k.box((.38, .78, .5), (.1, .2, 6.5), paint='trim', name='frame')
    for z in (F, R1, R2): k.tube([(0, .54, z), (.86, wy, z)], .07, 8, paint='trim', name='axle'); k.L or (k.ball((0, .54, z), (.2, .2, .24), 10, 7, paint='trim', one=True, name='axle'), [k.tube([(.5, .76 - .03 * i, z - .6 + .12 * i), (.5, .62 - .012 * i, z), (.5, .76 - .03 * i, z + .6 - .12 * i)], .02, 4, paint='trim', name='spring') for i in range(4)])
    k.turn((.82, .74, .1), [(-.46, 0), (-.46, .2), (-.43, .24), (.43, .24), (.46, .2), (.46, 0)], 16, paint='skin', axis='z', name='tank', one=False); k.L or [k.turn((.82, .74, .1 + d), [(-.02, .247), (.02, .247)], 16, paint='frame', axis='z', name='tank') for d in (-.25, .25)]
    k.tube([(1.02, .78, -.2), (1.04, .9, -.2), (1.04, 2.6, -.2), (1.06, 2.72, -.14)], .055, 10, paint='burnt', one=True, name='stack'); k.tube([(1.04, 1.5, -.2), (1.04, 2.3, -.2)], .085, 12, paint='trim', one=True, name='stack'); k.turn((-1.02, 1.62, -1.62), [(-.2, .1), (-.18, .15), (.12, .15), (.16, .2), (.22, .2), (.26, .08), (.27, 0)], 16, paint='frame', axis='y', one=True, name='airc'); k.tube([(-1.02, 1.5, -1.62), (-.78, 1.34, -1.68), (-.5, 1.24, -1.72)], .05, 9, paint='frame', one=True, name='airc')
    # the bed: floor, steel sides with ribs, tailgate, benches, mudflaps, lamps
    k.box((0, 1.05, 1.72), (2.16, .1, 3.9), paint='frame', name='bedfl'); panel(k, [(-.23, 1.0), (-.23, 1.66), (3.67, 1.66), (3.67, 1.0)], side(1.1), o1, name='beds', step=.8); panel(k, [(-.2, 1.1), (-.2, 1.66), (3.64, 1.66), (3.64, 1.1)], side(1.06), (-1, 0, 0), name='bedin', step=.9); k.box((1.08, 1.665, 1.72), (.08, .05, 3.94), paint='frame', name='rail', b=.012); k.box((0, 1.34, -.22), (2.16, .64, .05), name='bedfr', paint='skin')
    for z in np.linspace(-.12, 3.56, 8): k.box((1.118, 1.32, z), (.045, .66, .1), paint='skin', name='ribs', b=.015, taper=(.8, .8))
    k.L or [k.box((1.112, y, 1.72), (.02, .03, 3.84), paint='skin', name='ribs2', b=.008) for y in (1.18, 1.46)]
    k.box((0, 1.33, 3.69), (2.14, .66, .05), paint='skin', name='gate', b=.01); k.L or [k.box((x, 1.33, 3.725), (.09, .6, .04), paint='skin', name='gate', b=.012) for x in (.1, .5, .95)]; k.tube([(1.02, 1.62, 3.72), (1.06, 1.0, 3.76)], .012, 5, paint='steel', name='chain'); k.box((.86, .6, 3.3), (.42, .5, .015), paint='rubber', name='flap'); k.box((.95, .92, 3.7), (.2, .12, .06), paint='frame', name='tl', b=.015); k.box((.99, .92, 3.732), (.07, .08, .012), paint='red', name='tlr'); k.box((.9, .92, 3.732), (.06, .08, .012), paint='amber', name='tla'); k.box((.9, 1.32, 1.72), (.3, .04, 3.7), paint='plank', name='bench')
    # the canvas: over six hoops, hanging between them and pulled tight by its ropes; its dark inside
    H = np.array([(0, 2.86), (.3, 2.845), (.6, 2.79), (.86, 2.68), (1.02, 2.5), (1.09, 2.28), (1.12, 2.0), (1.145, 1.74), (1.155, 1.58)]); n = 7 if k.L else 41; zz = np.linspace(-.26, 3.66, n); d = np.r_[0, np.cumsum(np.hypot(*np.diff(H, axis=0).T))]; v = np.linspace(0, d[-1], 9 if k.L else 17); hp = np.stack([np.interp(v, d, H[:, i]) for i in (0, 1)], 1); hoop = .5 - .5 * np.cos((zz + .26) / .784 * 2 * np.pi); c0 = np.array([0, 2.0, 1.7])
    def cloth(off, cov=1.0):
        fd = np.clip((d[-1] - v) / .5, 0, 1)[:, None]; s1 = (fd * hoop[None, :] * np.array([.035 * math.sin(min(1, q / 1.1) * math.pi * .5 + .5) for q in v])[:, None]); wr = .012 * fd * np.sin(zz[None, :] * 17 + v[:, None] * 5) * np.clip((v[:, None] - 1.0) / .8, 0, 1) if not k.L else 0; m = 1 - (s1 + wr + off) / 1.15; return np.stack([hp[:, :1] * m, 1.5 + (hp[:, 1:] - 1.5) * (1 - (s1 + off) / 1.3), np.broadcast_to(zz, (len(v), n))], -1)
    uv = np.stack(np.broadcast_arrays(zz[None, :], v[:, None]), -1); k.grid('body', cloth(0), uv, c0, paint='canvas', name='canvas'); k.grid('body', cloth(.02), uv, c0, flip=True, paint='canvasin', name='canvin')
    f = H[:-1]; G = np.stack([np.stack([0 * f[:, 0], f[:, 1], 0 * f[:, 0] - .25], 1), np.stack([f[:, 0], f[:, 1], 0 * f[:, 0] - .25], 1)]); k.grid('body', G, np.stack([f, f]), np.array([.3, 2.2, 1.]), paint='canvas', name='canvf'); bridge(k, [(x, y, 3.66) for x, y in H], [(x * .93, 1.5 + (y - 1.5) * .95, 3.63) for x, y in H], (0, 2, 2), paint='canvas', name='canve')
    for z in zz[1::4] if not k.L else []: k.tube([(1.14, 1.6, z), (1.155, 1.45, z + .03)], .007, 4, paint='rope', name='rope')
    for i, z in enumerate(np.linspace(.13, 3.6, 5)): k.L or k.tube([(0, 2.81, z), (.58, 2.74, z), (.95, 2.5, z), (1.04, 2.1, z), (1.05, 1.66, z)], .018, 6, paint='frame', name='hoops')
    for x, z, a in ((-.42, .4, .8), (.5, .34, .7), (-.35, 1.5, .72), (.48, 1.4, .84), (-.4, 2.5, .6)):
        k.box((x, 1.1 + a / 2, z), (a, a, a), paint='plank', one=True, name='crate'); k.L or [k.box((x, 1.1 + a * q, z), (a + .03, .06, a + .03), paint='plank', one=True, name='crate', b=.008) for q in (.08, .92)]
    # inside
    k.box((0, .98, -.85), (1.9, .05, 1.0), paint='trim', name='floor'); k.box((0, 1.46, -1.2), (1.84, .18, .2), paint='trim', b=.03, name='dash'); k.box((-.5, 1.52, -1.09), (.4, .13, .02), paint='panel', one=True, name='dials'); seat(k, .5, 1.22, -.98, .54, back=.6); helm(k, -.5, 1.62, -.96, .2, 36); driver(k, (-.5, 2.0, -.62), (-.5, 1.62, -.96), .2, 36); wheel(k, .52, .34, 20, 'frame', .5, deep=.5, bolts=8)

def other(name, base, **paint):
    """the same car in the other side's paint"""
    b = FLEET[base]; FLEET[name] = dict(b, base=base, paint=dict(b['paint'], **paint))
ONYX = dict(helm=0x2a2c30, suit=0x44474e, vest=0x24262a)
other('humvee1', 'humvee', camo=coat(0x4d514b, rough=.72, blotch=0x434741, f=.9, hard=.3), frame=0x3a3d39, stuff=ONYX)
other('pickup1', 'pickup', camo=coat(0x6f2a23, rough=.36), stuff=ONYX)
other('buggy1', 'buggy', camo=coat(0x8c3b22, rough=.5), stuff=ONYX)
other('truck1', 'truck', camo=coat(0x494e46, rough=.75, blotch=0x40453e, f=.8, hard=.3), frame=0x33372f, stuff=dict(ONYX, canvas=0x53574c))

# ================================================================ the cargo plane that brings them, and the parachute
GREY = lambda p, n: (np.ones((len(p), 3)) * P.rgb(0x70777a) * (.92 + .12 * P.noise(p * np.array([1, 1, .4]), .7, 31, 2))[:, None], .6)
@plane('cargo', dz=1.3, reach=3., size=1024, cuts=[-5, 4], glass=(.1, .13, .15), data=dict(glassA=.5), paint=dict(camo=GREY, frame=0x3c4144, panels=dict(all=(2.2, 1.3)), seam=.03, line=.3, deep=.3, chips=.2, wear=1.0, soot=[((5.05, 1.4, -2.2), (.8, .5, 3.4), .7, 0x1b1a19), ((10.35, 1.5, -2.2), (.8, .5, 3.4), .7, 0x1b1a19)],
    over=[P.panes([('front', [(.06, .95), (.06, 1.62), (.62, 1.58), (.72, .92)], -13.6, -11.6), ('side', [(-12.75, .95), (-12.35, 1.62), (-11.75, 1.66), (-11.75, .9)], .8, 2.2), ('side', [(-11.6, .9), (-11.6, 1.6), (-11.0, 1.6), (-11.0, .9)], .8, 2.2), ('side', [(-12.5, .1), (-12.4, .6), (-11.9, .6), (-11.9, .1)], .8, 2.2), ('side', [(-7.0, .35), (-7.0, .7), (-6.7, .7), (-6.7, .35)], 1, 2.4), ('side', [(-2.0, .35), (-2.0, .7), (-1.7, .7), (-1.7, .35)], 1, 2.4), ('side', [(4.0, .35), (4.0, .7), (4.3, .7), (4.3, .35)], 1, 2.4)], names=('fus',), rim=.06, frame=0x4b5154)]))
def cargo(k):
    from kit import hull; F = hull([(-14.7, .05, -.5, -.62, None), (-14.5, .5, -.1, -1.05, None), (-13.9, .98, .42, -1.45, None), (-13.0, 1.42, .86, -1.74, None), (-12.1, 1.72, 1.62, -1.9, None), (-11.1, 1.95, 2.05, -1.98, None), (-9.4, 2.13, 2.2, -2.02, None, 2.1, 2.5), (-6, 2.16, 2.2, -2.02, None, 2.1, 2.6), (3.6, 2.16, 2.2, -2.0, None, 2.1, 2.6), (6.4, 2.06, 2.2, -1.3, None, 2.1, 2.5), (9.0, 1.72, 2.2, -.15, None, 2, 2.4), (11.6, 1.2, 2.2, .85, None), (13.6, .7, 2.18, 1.45, None), (15.1, .26, 2.12, 1.76, None), (15.5, .04, 2.0, 1.9, None)]); k.skin(F, 30)
    k.wing([(1.2, 1.98, -3.25, 4.85, .17), (10.4, 2.16, -3.2, 4.55, .16), (19.6, 2.42, -2.35, 2.75, .13), (20.3, 2.44, -2.0, 1.9, .09)], 'wing', cs=[('flap', .1, .5, .76), ('ail', .55, .96, .76)], n=0)
    for i, x in enumerate((5.05, 10.35)):
        y = 1.98 + .025 * x; N = hull([(-6.95, .36, y + .3, y - .42, None, 2, 2, x), (-6.4, .5, y + .42, y - .62, None, 2.1, 2.1, x), (-5.0, .56, y + .44, y - .76, None, 2.2, 2.2, x), (-3.0, .55, y + .38, y - .76, None, 2.2, 2.2, x), (-.6, .42, y + .1, y - .66, None, 2, 2, x), (1.2, .12, y - .18, y - .44, None, 2, 2, x)], True); k.skin(N, 18, name='nac'); k.cap(N, -6.94, -1, name='nac', seg=18, paint='dark'); k.box((x, y - .5, -6.7), (.44, .2, .5), paint='black', name='scoop', b=.06); k.turn((x, y - .62, -.5), [(0, .26), (.9, .24), (.9, .2), (.2, .18)], 14, paint='burnt', name='exh')
    k.prop('a', [(5.05, 2.06, -7.15), (10.35, 2.2, -7.15)], 2.06, 4, 1, .19, hub=(.36, .7), spin='skin', back=.25)
    T = hull([(-3.6, .03, 1.15, 1.1, None, 2, 2, 7.7), (-2.9, .34, 1.48, .8, None, 2, 2, 7.7), (-1.2, .44, 1.57, .7, None, 2, 2, 7.7), (1.2, .4, 1.53, .74, None, 2, 2, 7.7), (2.9, .05, 1.2, 1.1, None, 2, 2, 7.7)], True); k.skin(T, 14, name='tank'); k.wing([(7.7, 1.4, -2.0, 2.4, .1), (7.7, 2.1, -2.2, 2.6, .1)], 'pyl', tip=False, n=0)
    S = hull([(-2.4, .05, -1.1, -1.5, None, 2, 2, 2.0), (-1.6, .5, -.7, -2.02, None, 2.4, 2.6, 2.0), (.6, .72, -.5, -2.15, None, 2.6, 3, 2.0), (3.4, .72, -.5, -2.12, None, 2.6, 3, 2.0), (5.4, .4, -.7, -1.7, None, 2.4, 2.6, 2.0), (6.6, .05, -.9, -1.2, None, 2, 2, 2.0)], True); k.skin(S, 18, name='spon')
    k.wing([(.3, 1.95, 10.6, 3.9, .12), (7.4, 2.1, 12.0, 2.2, .1), (8.0, 2.12, 12.5, 1.3, .07)], 'stab', cs=[('elev', .08, .92, .66)], n=0); k.wing([(0, 1.9, 7.2, 7.6, .06), (0, 3.0, 9.3, 5.6, .11), (0, 8.9, 12.3, 2.8, .1), (0, 9.4, 12.9, 1.7, .06)], 'fin', cs=[('rud', .2, .94, .7)], n=0)
    k.blade((0, 2.2, -5.5), .5, .5, paint='skin', one=True); k.blade((0, 2.2, 1.5), .45, .5, paint='skin', one=True); k.tube([(0, 2.25, -9.4), (0, 5.8, 13.2)], .012, 4, paint='dark', one=True); k.box((1.4, -1.92, 6.0), (.06, .06, 4.6), r=(18, 0, 0), paint='frame', name='ramp')

def gores(p, n):
    a = (np.arctan2(p[:, 2], p[:, 0]) / (2 * np.pi) * 24) % 24; i = np.floor(a).astype(int); r = np.hypot(p[:, 0], p[:, 2]); seam = np.minimum(a % 1, 1 - a % 1) * r * 2 * np.pi / 24; c = np.where((i % 2)[:, None] > 0, P.rgb(0x757a55), P.rgb(0x6a6f4b)); w = P.step(.05, .0, seam); rim = P.step(.16, .1, p[:, 1]) + P.step(.05, .0, np.abs(p[:, 1] - 1.55)); return c * (1 - .38 * np.maximum(w, np.clip(rim, 0, 1)))[:, None] * (.9 + .2 * P.noise(p * np.array([1, 3, 1]), 1.2, 41, 3))[:, None], .92
@plane('chute', dz=.5, reach=1.2, size=512, data={}, paint=dict(camo=gores, panels=dict(all=(99, 99)), seam=0, line=0, deep=0, chips=0, wear=.5, stuff=dict(inside=0x565b3c)))
def chute(k):
    k_ = 5 if not k.L else 1; n = 24 * k_; A = np.linspace(0, 2 * np.pi, n + 1); H = np.array([(4.35, 0), (4.62, .55), (4.55, 1.25), (4.15, 2.05), (3.4, 2.75), (2.4, 3.22), (1.3, 3.47), (.36, 3.55)]); H = H if not k.L else H[::2]; g = np.abs(np.sin(A * 12))
    def sh(off): return np.stack([np.stack([np.cos(A) * (r * (1 + .05 * g ** .7 * (r > .5)) - off), h + .1 * g * (h < .1) * -1 + .03 * g - off * .5, np.sin(A) * (r * (1 + .05 * g ** .7 * (r > .5)) - off)], -1) for r, h in H])
    u = np.stack(np.meshgrid(np.arange(len(H)) * .6, A * 4, indexing='ij'), -1); c = np.array([0, .8, 0]); k.grid('body', sh(0), u, c, name='canopy', one=True, soft=70); k.grid('body', sh(.02), u, c, flip=True, paint='inside', name='canopin', one=True, soft=70)
