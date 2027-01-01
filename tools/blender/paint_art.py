# Paints a vehicle's picture from what paint_bake.py saw: two small pictures the game's paint (js/paint.js) is made of.
#   python tools/blender/paint_art.py <abrams|t90|uh60m> <folder> [quality]
# 1) the finish: red how clean or dirty the paint is (panel lines, rain streaks, dust, soot, boot marks), green where it
#    is scratched and chipped down to primer and bare metal, blue the camouflage's shapes (any skin picks its colours and
#    how much of each from it, so a new skin costs nothing);
# 2) the relief: panel lines, rivets, bolts, hatches, welds, dents, the anti-slip coat.
import json, sys, os, math
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

def perlin(P, seed):
    """smooth noise at points in space, about -1..1, the same wherever the same place shows in two views"""
    r = np.random.RandomState(seed); perm = np.concatenate([r.permutation(256)] * 3); g = r.normal(size=(256, 3)); g /= np.linalg.norm(g, axis=1)[:, None]
    i = np.floor(P).astype(np.int64); f = (P - i).astype(np.float32); i &= 255; u = f * f * f * (f * (f * 6 - 15) + 10); out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = perm[perm[perm[i[:, 0] + dx] + i[:, 1] + dy] + i[:, 2] + dz] & 255; d = f - np.array([dx, dy, dz], np.float32)
                w = (u[:, 0] if dx else 1 - u[:, 0]) * (u[:, 1] if dy else 1 - u[:, 1]) * (u[:, 2] if dz else 1 - u[:, 2]); out = out + w * np.einsum('ij,ij->i', g[h], d)
    return out * 1.6
def fbm(P, seed, n=4, gain=0.5): a, s, t = 1.0, 0, 0; return sum((gain ** k) * perlin(P * 2 ** k + k * 17.3, seed + k) for k in range(n)) / sum(gain ** k for k in range(n))
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

class Art:
    def __init__(A, who, folder):
        A.who, A.dir = who, folder; A.L = json.load(open(f'{folder}/{who}.json')); A.G = np.load(f'{folder}/{who}.npz'); A.s = A.L['s']; A.H, A.W = A.L['h'], A.L['w']
        A.hit = A.G['hit'] > 0.5; A.P = A.G['pos']; A.N = A.G['nor']; A.pm = (A.G['ao'][..., 2] > 0.5) & A.hit; A.crev = np.where(A.hit, 1 - A.G['ao'][..., 1], 0); A.chart = A.G['chart']
        # (a loose end of the model far behind, seen through a gap, is no neighbour)
        A.groove = np.zeros((A.H, A.W), np.float32); A.bump = A.groove.copy(); A.plate = A.groove.copy(); A.dark = A.groove.copy(); A.tone = A.groove.copy(); A.scr = A.groove.copy(); A.rng = np.random.RandomState(7)
        A.edges()
    def sc(A, c): return A.s * c.get('k', 1)                                                            # points a metre on this view
    def views(A, part, ax, sg=None): return [(i, c) for i, c in enumerate(A.L['charts']) if c['part'] == part and c['ax'] == ax and (sg is None or c['sg'] == sg)]
    def noise(A, freq, seed, n=4, gain=0.5, squash=(1, 1, 1)):
        o = np.zeros((A.H, A.W), np.float32); o[A.hit] = fbm(A.P[A.hit] * freq * np.array(squash, np.float32), seed, n, gain); return o
    def edges(A):
        """where two faces meet at an outside corner (or the model ends), and how far every point is from one"""
        e = np.zeros((A.H, A.W), bool); P, N, h = A.P, A.N, A.hit & (A.chart >= 0)
        for ax in (0, 1):
            a = [slice(None)] * 2; b = [slice(None)] * 2; a[ax] = slice(0, -1); b[ax] = slice(1, None); a, b = tuple(a), tuple(b); both = h[a] & h[b] & (A.chart[a] == A.chart[b]); d = P[b] - P[a]; turn = (N[a] * N[b]).sum(-1)
            gap = np.linalg.norm(d, axis=-1) > 5 / A.s; convex = ((d * (N[b] - N[a])).sum(-1) > 0) & (turn < 0.86); m = both & convex & ~gap
            e[a] |= m; e[b] |= m
            # (one thing in front of another: the nearer one's rim)
            k = np.array([c['ax'] for c in A.L['charts']])[A.chart[a]]; sg = np.array([c['sg'] for c in A.L['charts']])[A.chart[a]]; dep = np.take_along_axis(d, k[..., None], -1)[..., 0] * sg
            e[b] |= both & gap & (dep > 0); e[a] |= both & gap & (dep < 0); e[a] |= h[a] & ~h[b]; e[b] |= h[b] & ~h[a]
        A.edge = e & A.pm; A.far = nd.distance_transform_edt(~A.edge) / A.s
    # ---- drawing on a view, in metres
    def pen(A, c, k=3): w, h = c['size']; im = Image.new('L', (w * k, h * k), 0); z = A.sc(c) * k; T = lambda a, b: ((a - c['lo'][0]) * z, (b - c['lo'][1]) * z); return im, ImageDraw.Draw(im), T, k
    def lay(A, c, im, to, amount=1.0, how='max'):
        w, h = c['size']; q = np.asarray(im.resize((w, h), Image.BOX), np.float32) / 255 * amount; x, y = c['at']; t = to[y:y + h, x:x + w]; t[:] = np.maximum(t, q) if how == 'max' else t + q
    def lines(A, c, L, width=0.016, amount=1.0, to=None):
        im, d, T, k = A.pen(c)
        for p in L: d.line([T(*q) for q in p], fill=255, width=max(1, round(width * A.sc(c) * k)), joint='curve')
        A.lay(c, im, A.groove if to is None else to, amount)
    def dots(A, c, D, r=0.013, amount=1.0, to=None):
        im, d, T, k = A.pen(c, 4)
        for a, b in D: x, y = T(a, b); R = max(r * A.sc(c) * k, 0.55 * k); d.ellipse([x - R, y - R, x + R, y + R], fill=255)
        A.lay(c, im, A.bump if to is None else to, amount)
    def rivets(A, c, p, q, gap=0.11, off=0.05, **kw):
        n = max(1, int(math.dist(p, q) / gap)); ux, uy = (q[0] - p[0]) / max(1e-6, math.dist(p, q)), (q[1] - p[1]) / max(1e-6, math.dist(p, q)); D = []
        for i in range(n + 1): t = i / n; x, y = p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t; D += [(x - uy * o, y + ux * o) for o in ((off, -off) if off else (0,))]
        A.dots(c, D, **kw)
    def hatch(A, c, a0, b0, a1, b1, r=0.05, bolts=0.16, raised=0.35, handle=False):
        im, d, T, k = A.pen(c); x0, y0 = T(a0, b0); x1, y1 = T(a1, b1); R = r * A.sc(c) * k; d.rounded_rectangle([x0, y0, x1, y1], R, outline=255, width=max(1, round(0.015 * A.sc(c) * k))); A.lay(c, im, A.groove, 0.95)
        im, d, T, k = A.pen(c); d.rounded_rectangle([x0, y0, x1, y1], R, fill=255); A.lay(c, im, A.plate, raised); A.lay(c, im, A.tone, A.rng.uniform(-0.06, 0.06), 'add')
        if bolts:
            i = 0.035; n = max(1, round((a1 - a0 - 2 * i) / bolts)); m = max(1, round((b1 - b0 - 2 * i) / bolts)); D = [(a0 + i + (a1 - a0 - 2 * i) * u / n, b) for u in range(n + 1) for b in (b0 + i, b1 - i)] + [(a, b0 + i + (b1 - b0 - 2 * i) * v / m) for v in range(1, m) for a in (a0 + i, a1 - i)]
            A.dots(c, D, r=0.011)
        if handle: m = (a0 + a1) / 2; A.lines(c, [[(m - 0.06, b0 + 0.12), (m + 0.06, b0 + 0.12)]], 0.03, 0.8)
    def panels(A, c, za, zb, tone=0.05):
        """each panel between the lines a touch lighter or darker than the next, and slightly pillowed"""
        w, h = c['size']; x, y = c['at']; a = c['lo'][0] + (np.arange(w) + 0.5) / A.s; b = c['lo'][1] + (np.arange(h) + 0.5) / A.s; za, zb = np.array(sorted(za)), np.array(sorted(zb)); i = np.searchsorted(za, a); j = np.searchsorted(zb, b); R = A.rng.uniform(-tone, tone, (len(zb) + 1, len(za) + 1)); A.tone[y:y + h, x:x + w] += R[j][:, i]
    def scratches(A, where, n, length=(0.05, 0.5), strong=0.7, seed=3, flat=0.5):
        """thin lines in little bunches that share a direction; where: how likely each point is to get one"""
        r = np.random.RandomState(seed); w = np.where(A.pm, where, 0).ravel(); w = w / w.sum(); k = 2; im = Image.new('L', (A.W * k, A.H * k), 0); d = ImageDraw.Draw(im)
        for o in r.choice(w.size, n, p=w):
            y, x = divmod(int(o), A.W); t = r.normal(0, flat) + (math.pi / 2 if r.rand() < 0.25 else 0)
            for _ in range(r.randint(1, 6)):
                l = r.uniform(*length) ** 1.0 * A.s * k; q = t + r.normal(0, 0.12); x0, y0 = x * k + r.normal(0, 0.05) * A.s * k, y * k + r.normal(0, 0.05) * A.s * k; v = int(255 * r.uniform(0.25, 1)); b = r.normal(0, 0.08)
                pts = [(x0 + math.cos(q + b * s) * l * s, y0 + math.sin(q + b * s) * l * s) for s in np.linspace(0, 1, 5)]; d.line(pts, fill=v, width=1 if r.rand() < 0.8 else 2)
        # (a scratch stops where the face does)
        q = np.asarray(im.resize((A.W, A.H), Image.BOX), np.float32) / 255; A.scr = np.maximum(A.scr, q * strong * 1.6 * A.pm)
    def streaks(A, src, reach=0.5, seed=5):
        """what rain washes down a side from bolts, lines and chips: a trail fading downward"""
        o = np.zeros_like(src); n = A.noise(9, seed, 2, squash=(1, 0.06, 1)) * 0.5 + 0.5
        for i, c in enumerate(A.L['charts']):
            if c['ax'] == 1: continue
            x, y = c['at']; w, h = c['size']; S = src[y:y + h, x:x + w] * (0.25 + 1.5 * smooth(0.35, 0.8, n[y:y + h, x:x + w])); ok = A.pm[y:y + h, x:x + w]; run = np.zeros(w, np.float32); f = math.exp(-1 / (reach * A.s)); t = np.zeros((h, w), np.float32)
            for r in range(h - 1, -1, -1): run = np.where(ok[r], np.maximum(run * f, S[r]), 0); t[r] = run
            o[y:y + h, x:x + w] = nd.gaussian_filter1d(t, 0.5, axis=1)
        return o
    def finish(A, grit=0.0, dents=0.0, soot=None, chips=1.0, dust=0.1, mud=0.0, camo=(0.42, 11), quality=78, rough_top=0.0):
        hit, pm = A.hit, A.pm; low = A.noise(0.9, 21, 3); mid = A.noise(5, 33, 4, 0.6); fine = A.noise(38, 41, 2, 0.7); up = np.clip(A.N[..., 1], 0, 1); side = 1 - np.abs(A.N[..., 1])
        # chips: along outside edges, a little or a lot, the worse patches with flakes further in
        bad = smooth(0.0, 0.55, A.noise(1.7, 51, 3)); reach = (0.003 + 0.026 * bad * smooth(-0.1, 0.6, mid + 0.5 * fine)) * chips; rim = smooth(1, 0.35, A.far / np.maximum(reach, 1e-4)) * (reach > 0.007 * chips)
        flake = smooth(0.38, 0.6, A.noise(30, 61, 3, 0.7) * 0.85 + 0.36 * bad - A.far * 2.2) * (A.far < 0.35) * chips; worn = smooth(0.5, 0.75, A.noise(24, 71, 3, 0.7) + 0.1 * bad) * smooth(0.25, 0.7, A.noise(1.1, 77, 2)) * 0.62 * chips
        bolt = A.bump * smooth(0.0, 0.5, mid + 0.2) * 0.55
        wear = np.clip(np.maximum.reduce([rim, flake, worn * 0.7, bolt, A.scr * smooth(0.45, 0.9, A.scr) * 0.8]), 0, 1) * pm
        crev = smooth(0.06, 0.55, A.crev) * (1 - smooth(0, 0.05, 0.02 - A.far)); line = nd.gaussian_filter(A.groove, 1.1)
        src = np.clip(A.groove * 0.55 + A.bump * 0.8 + wear * 0.7 + smooth(0.25, 0.7, A.crev) * 0.5, 0, 1); S = A.streaks(src)
        R = 0.64 * (1 + 0.10 * low + 0.10 * mid + 0.05 * fine + A.tone); R -= 0.17 * crev * (0.7 + 0.5 * mid) + 0.33 * A.groove + 0.10 * line + 0.13 * S; R += dust * up * (0.05 + 0.10 * smooth(-0.2, 0.5, mid)) + 0.10 * np.clip(A.scr, 0, 1) - A.dark
        R -= 0.16 * smooth(0.25, 0.65, A.noise(2.6, 81, 4, 0.6)) * (0.4 + 0.6 * side)                     # grime left in patches
        if soot is not None: R -= soot
        f = np.zeros_like(R); f[hit] = fbm(A.P[hit] * camo[0] * np.array([1.15, 1.5, 0.85], np.float32), camo[1], 3, 0.38); q = np.sort(f[pm]); f[hit] = np.searchsorted(q, f[hit]) / len(q)  # (evened out: a skin's 40% of a colour is 40% of it)
        H = -0.007 * A.groove + 0.0055 * A.bump + 0.0045 * A.plate - 0.0022 * wear - 0.0012 * np.clip(A.scr, 0, 1) + dents * A.noise(2.2, 91, 2) + grit * (A.noise(70, 95, 2) * (0.35 + 0.65 * smooth(0.5, 0.8, up) * (1 if rough_top else 0.4)))
        rgb = np.stack([R, wear, f], -1); ok = hit
        # past a view's edge its last colours run on, so the smaller versions of the picture don't bleed
        ix = nd.distance_transform_edt(~ok, return_distances=False, return_indices=True); rgb = rgb[ix[0], ix[1]]; H = np.where(ok, H, H[ix[0], ix[1]])
        gy, gx = np.gradient(H * A.s); same = np.ones_like(ok); edge = nd.binary_dilation(~ok, iterations=1); gx[edge] = gy[edge] = 0; n = np.stack([-gx, -gy, np.ones_like(gx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
        im = lambda a: Image.fromarray((np.clip(a[::-1], 0, 1) * 255 + 0.5).astype(np.uint8)); im(rgb).save(f'{A.dir}/{A.who}-finish.jpg', quality=quality, subsampling=0, optimize=True); im(n * 0.5 + 0.5).save(f'{A.dir}/{A.who}-relief.jpg', quality=quality, subsampling=2, optimize=True)
        print(A.who, A.W, A.H, 'finish', os.path.getsize(f'{A.dir}/{A.who}-finish.jpg') // 1024, 'KB relief', os.path.getsize(f'{A.dir}/{A.who}-relief.jpg') // 1024, 'KB bare metal %.1f%%' % (100 * (wear[pm] > 0.6).mean()))

def uh60m(A, q):
    side, top, bot, front, back = A.views('body', 0)[0][1], A.views('body', 1, 1)[0][1], A.views('body', 1, -1)[0][1], A.views('body', 2, -1)[0][1], A.views('body', 2, 1)[0][1]
    fr = [-5.34, -4.18, -3.3, -2.24, 0.34, 1.3, 2.25, 3.2, 4.3, 5.5, 6.7, 7.8]                          # the fuselage's frames, riveted both sides
    for z in fr:
        A.lines(side, [[(z, -1.1), (z, 1.16)]], 0.012, 0.7); A.rivets(side, (z, -1.0), (z, 1.1), 0.085, 0.045, r=0.009, amount=0.8)
        A.lines(bot, [[(z, 0), (z, 1.3)]], 0.012, 0.7); A.rivets(bot, (z, 0), (z, 1.2), 0.085, 0.045, r=0.009, amount=0.8)
        if z > 2 or z < -3: A.lines(top, [[(z, 0), (z, 1.2)]], 0.012, 0.7); A.rivets(top, (z, 0), (z, 1.15), 0.085, 0.045, r=0.009, amount=0.8)
    for y, z0, z1 in ((-0.62, 0.3, 2.9), (0.62, 2.3, 8.6), (0.08, 2.3, 8.2), (-0.7, -5.3, -3.3)): A.lines(side, [[(z0, y), (z1, y + (0.18 if z0 > 2 else 0))]], 0.01, 0.55); A.rivets(side, (z0, y), (z1, y + (0.18 if z0 > 2 else 0)), 0.085, 0.035, r=0.008, amount=0.7)
    for x, z0, z1 in ((0.45, 0.3, 3.2), (0.9, -3.2, 1.3), (0.3, 3.2, 8.4)): A.lines(bot, [[(z0, x), (z1, x * (0.6 if z0 > 2 else 1))]], 0.01, 0.6); A.rivets(bot, (z0, x), (z1, x * (0.6 if z0 > 2 else 1)), 0.085, 0.035, r=0.008, amount=0.7)
    A.panels(side, fr, [-0.62, 0.1, 0.62]); A.panels(top, fr, [0.45]); A.panels(bot, fr, [0.45, 0.9])
    # doors and covers: the nose bays, the fuel cap, the battery, the tail boom's inspection doors, the engine's cowls, steps
    for r in ((-5.28, -0.62, -4.72, -0.12), (1.5, -0.35, 1.95, 0.05), (2.45, 0.2, 2.95, 0.52), (3.5, 0.2, 3.9, 0.46), (4.75, 0.3, 5.15, 0.52), (6.0, 0.34, 6.35, 0.55), (-3.15, -0.78, -2.6, -0.42), (1.0, -0.95, 1.5, -0.72)): A.hatch(side, *r)
    for r in ((-0.9, 1.28, -0.1, 1.72), (-0.02, 1.24, 0.72, 1.74), (0.8, 1.24, 1.16, 1.7)): A.hatch(side, *r, r=0.07, bolts=0.14)
    for z, y in ((8.9, 1.2), (9.25, 1.75), (9.55, 2.3)): A.lines(side, [[(z - 0.35, y), (z + 0.55, y)]], 0.01, 0.6); A.rivets(side, (z - 0.35, y), (z + 0.55, y), 0.08, 0.03, r=0.008)
    for r in ((-4.9, 0.12, -4.4, 0.55), (-1.9, 0.2, -1.3, 0.75), (-1.1, 0.2, -0.5, 0.75), (0.5, 0.12, 1.1, 0.5), (3.5, 0.06, 3.95, 0.26)): A.hatch(bot, *r)
    for r in ((-3.1, 0.15, -2.5, 0.6), (1.4, 0.12, 2.0, 0.4), (2.5, 0.1, 3.0, 0.34)): A.hatch(top, *r)
    for x in (0.55, 1.1, 1.65): A.lines(top, [[(8.55 + x * 0.06, x), (9.35, x)]], 0.01, 0.6); A.rivets(top, (8.6, x), (9.3, x), 0.08, 0.03, r=0.008); A.lines(bot, [[(8.55 + x * 0.06, x), (9.35, x)]], 0.01, 0.6)
    for y in (-0.55, -0.1): A.lines(front, [[(0, y), (1.0, y)]], 0.01, 0.6); A.rivets(front, (0, y), (0.95, y), 0.08, 0.035, r=0.008)
    # the anti-slip walkways on the roof, darker, and where the crew's boots and the exhaust leave their marks
    im, d, T, k = A.pen(top); d.rectangle([*T(-3.0, 0.75), *T(-1.3, 1.08)], fill=255); A.lay(top, im, A.dark, 0.13)
    P = A.P; y, z, x = P[..., 1], P[..., 2], np.abs(P[..., 0]); soot = smooth(1.9, 2.6, z) * smooth(8.5, 3.0, z) * smooth(0.35, 0.95, y + 0.05 * (z - 2)) * (0.5 + 0.5 * smooth(-0.3, 0.5, A.noise(3.2, 101, 4, squash=(1, 1.6, 0.25)))) * 0.34 * A.hit
    where = 0.12 + 1.2 * np.exp(-(((z + 3.9) / 0.55) ** 2) - ((y + 0.35) / 0.5) ** 2) + 1.4 * np.exp(-(((z + 0.9) / 1.3) ** 2) - ((y + 0.95) / 0.16) ** 2) + 0.9 * np.exp(-(((z - 1.0) / 0.9) ** 2) - ((y + 0.5) / 0.5) ** 2) + 0.7 * smooth(0.5, 0.9, A.N[..., 1]) * np.exp(-((z + 1) / 2) ** 2)
    A.scratches(where, 420, (0.03, 0.4)); A.finish(grit=0.0008, dents=0.011, soot=soot, chips=0.85, dust=0.5, camo=(0.5, 14), quality=q)

def tank(A, q, rows, hatches, camo, seams):
    hs, ht = A.views('hull', 0)[0][1], A.views('hull', 1)[0][1]; P = A.P; up = np.clip(A.N[..., 1], 0, 1)
    for part, ax, L in seams:                                                                            # weld seams: a raised bead between two thin lines
        for _, c in A.views(part, ax):
            for p, r in L: A.lines(c, [[p, r]], 0.03, 1.0, A.plate); A.lines(c, [[p, r]], 0.012, 0.35)
    for part, ax, sg, p, r, gap, rad in rows:
        for _, c in A.views(part, ax, sg): A.rivets(c, p, r, gap, 0, r=rad)
    for part, ax, sg, r in hatches:
        for _, c in A.views(part, ax, sg): A.hatch(c, *r, r=0.03, bolts=0.24, raised=0.6)
    y = P[..., 1]; where = 0.25 + 1.3 * smooth(0.5, 0.9, up) + 1.1 * (A.far < 0.12)
    A.scratches(where, 620, (0.03, 0.5), 0.75, flat=0.9); A.finish(grit=0.0016, dents=0.004, chips=1.15, dust=0.9, camo=camo, quality=q, rough_top=1)

def abrams(A, q):
    rows = [('hull', 1, None, (-3.55, x), (1.3, x), 0.42, 0.016) for x in (-1.42, 1.42)] + [('hull', 0, None, (-2.9, 0.98), (2.7, 0.98), 0.3, 0.014), ('hull', 2, None, (-1.5, 0.95), (1.5, 0.95), 0.3, 0.014)] + [('turret', 0, None, (-0.9, 0.1), (1.9, 0.1), 0.28, 0.014)]
    hat = [('hull', 1, None, (-0.5, -0.55, 0.1, 0.55)), ('hull', 1, None, (0.35, 0.95, 0.95, 1.4)), ('hull', 1, None, (0.35, -1.4, 0.95, -0.95)), ('turret', 1, None, (1.05, -0.3, 1.45, 0.25)), ('turret', 1, None, (-1.0, 0.55, -0.55, 1.15))]
    seam = [('hull', 1, [((-2.75, -1.75), (-2.75, 1.75)), ((1.35, -1.75), (1.35, 1.75)), ((-1.2, -1.75), (-1.2, -1.0)), ((-1.2, 1.0), (-1.2, 1.75))]), ('turret', 1, [((-1.15, -0.5), (-1.15, 0.5)), ((1.0, -1.55), (1.0, 1.55))]), ('turret', 0, [((-0.95, 0.0), (-0.95, 0.75)), ((0.95, 0.0), (0.95, 0.75))])]
    tank(A, q, rows, hat, (0.55, 23), seam)
def t90(A, q):
    rows = [('hull', 1, None, (-2.1, x), (1.5, x), 0.36, 0.016) for x in (-0.98, 0.98)] + [('hull', 2, None, (-1.0, 0.75), (1.0, 0.75), 0.25, 0.016), ('turret', 0, None, (0.3, 0.12), (1.4, 0.12), 0.24, 0.015)]
    hat = [('hull', 1, None, (-0.3, -0.5, 0.35, 0.5)), ('hull', 1, None, (0.6, 0.15, 1.05, 0.75)), ('hull', 1, None, (0.6, -0.75, 1.05, -0.15)), ('turret', 1, None, (0.75, -0.35, 1.1, 0.3))]
    seam = [('hull', 1, [((-2.35, -1.05), (-2.35, 1.05)), ((0.5, -1.05), (0.5, 1.05))]), ('turret', 1, [((-0.2, -0.9), (0.75, -1.1)), ((-0.2, 0.9), (0.75, 1.1))])]
    tank(A, q, rows, hat, (0.5, 37), seam)

if __name__ == '__main__': A = Art(sys.argv[1], sys.argv[2]); globals()[sys.argv[1]](A, int(sys.argv[3]) if len(sys.argv) > 3 else 78)
