# Paints the planes of make.py: the camouflage, the panels and their seams, bolts, dirt, soot, chipped edges and bare metal.
# Everything comes from where a point lies on the plane, so the picture has no seams of its own.
import numpy as np
from scipy import ndimage

def rgb(h): return np.array([(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255])
def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def noise(p, f, seed=0, oct=3, gain=0.5):
    """smooth noise about 0..1 at points p (any number of coordinates), f features a metre"""
    p = np.asarray(p, float); d = p.shape[-1]; rng = np.random.default_rng(seed); n = {1: 512, 2: 128, 3: 40}[d]; g = rng.random((n,) * d); a = 1.0; s = 0; t = 0; f = np.broadcast_to(np.asarray(f, float), (d,))
    for o in range(oct):
        q = np.moveaxis(p * f * 2 ** o + o * 17.3 + 900, -1, 0); s = s + a * ndimage.map_coordinates(g, q % (n), order=1, mode='grid-wrap') ; t += a; a *= gain
    return s / t
def fbm(p, f, seed=0, oct=4): return np.clip((noise(p, f, seed, oct) - 0.5) * 1.9 + 0.5, 0, 1)

def split(lo, hi, size, rng, depth=0):
    """a rectangle cut into panels"""
    w, h = hi[0] - lo[0], hi[1] - lo[1]
    if (w < size[0] and h < size[1]) or depth > 9 or (depth > 3 and rng.random() < 0.1): return [(lo[0], lo[1], hi[0], hi[1])]
    i = 0 if w / size[0] > h / size[1] else 1; k = rng.choice([0.5, 0.38, 0.62, 0.45, 0.55]); c = lo[i] + (hi[i] - lo[i]) * k; a = list(hi); b = list(lo); a[i] = c; b[i] = c
    return split(lo, a, size, rng, depth + 1) + split(b, hi, size, rng, depth + 1)

def panels(uv, size, seed, px):
    """(how far the nearest seam is, a number of its own for each panel, the distance along it) in metres"""
    lo, hi = uv.min(0) - 1e-3, uv.max(0) + 1e-3; rng = np.random.default_rng(seed); R = split(list(lo), list(hi), size, rng); d = np.full(len(uv), 9.0); idn = np.zeros(len(uv)); along = np.zeros(len(uv))
    # small hatches inside the big panels
    for a, b, c, e in list(R):
        if rng.random() < 0.26 and c - a > 0.45 and e - b > 0.3: w, h = rng.uniform(0.14, 0.34), rng.uniform(0.12, 0.26); x, y = rng.uniform(a + 0.05, max(a + 0.06, c - w - 0.05)), rng.uniform(b + 0.05, max(b + 0.06, e - h - 0.05)); R.append((x, y, x + w, y + h))
    for a, b, c, e in R:
        w = (uv[:, 0] >= a) & (uv[:, 0] <= c) & (uv[:, 1] >= b) & (uv[:, 1] <= e); q = uv[w]
        if not len(q): continue
        ex = np.minimum(q[:, 0] - a, c - q[:, 0]); ey = np.minimum(q[:, 1] - b, e - q[:, 1]); d[w] = np.minimum(d[w], np.minimum(ex, ey)); idn[w] = rng.random(); along[w] = np.where(ex < ey, q[:, 1], q[:, 0])
    return d, idn, along

# what things are made of: colour, roughness, metal
STUFF = dict(metal=(0x8d8f92, 0.38, 0.85), dark=(0x2a2c2e, 0.6, 0.1), black=(0x0d0e0f, 0.75, 0.0), white=(0xd9dbda, 0.5, 0.0), frame=(None, 0.5, 0.1), pit=(0x4d5a60, 0.8, 0.0), panel=(0x1b1d1f, 0.6, 0.1), helmet=(0xc9ccca, 0.35, 0.0), visor=(0x0b0d10, 0.08, 0.3), mask=(0x22241f, 0.8, 0.0), suit=(0x565c40, 0.95, 0.0),
    vest=(0x3b3d2c, 0.95, 0.0), glove=(0x2e3026, 0.9, 0.0), seat=(0x23262a, 0.8, 0.0), yellow=(0xd1a51c, 0.6, 0.0), burnt=(0x5f5650, 0.45, 0.75), inside=(0x2e2622, 0.8, 0.4), fan=(0x17181a, 0.5, 0.6), duct=(0xb4b8b8, 0.55, 0.0), rubber=(0x1a1a1a, 0.95, 0.0), edge=(None, 0.6, 0.1), fins=(0x3a3b3c, 0.5, 0.6), pane=(0x131c22, 0.06, 0.45), cabin=(0x6a7466, 0.8, 0.0), bay=(0xc9ccc8, 0.6, 0.0), canopy=(0x1d2a31, 0.08, 0.5), lens=(0x1a2a33, 0.05, 0.6), red=(0x9c2018, 0.55, 0.0), green=(0x2f6b3c, 0.5, 0.0), steel=(0x6b6e72, 0.35, 0.9), prop=(0x17181a, 0.55, 0.1), glow=(0x9fb35a, 0.5, 0.0),
    leather=(0x49301d, 0.7, 0.0), face=(0xa87c60, 0.75, 0.0), scarf=(0xcdc7b4, 0.95, 0.0), jacket=(0x4a3524, 0.8, 0.0), wood=(0x6b4020, 0.35, 0.0), strut=(0x8a6a42, 0.5, 0.0), wire=(0x2c2c2c, 0.45, 0.7), linen=(0xcfc3a2, 0.9, 0.0), brass=(0xa37f3c, 0.35, 0.9), alu=(0xb4b7ba, 0.34, 0.8))

def paint(spec, G, names, ao, s):
    hit = G['id'] >= 0; n = hit.sum(); pos = G['pos'][hit].astype(float); nor = G['nor'][hit].astype(float); uv = G['uv'][hit].astype(float); ids = G['id'][hit]; ao = np.clip(ao[hit], 0, 1); P = spec['paint']; x, y, z = pos.T; px = 1 / s
    base = np.ones((n, 3)) * 0.5; rough = np.full(n, 0.55); metal = np.full(n, P.get('metal', 0.08)); h = np.full(n, 0.5); kind = np.array([q[1] for q in names], dtype='U10')[ids]; name = np.array([q[0] for q in names])[ids]; one = np.array([q[3] for q in names])[ids]
    skin = np.isin(kind, ['skin', 'frame', 'edge', 'radome']); camo, ro = P['camo'](pos, nor); base[skin] = camo[skin]; rough[skin] = ro if np.isscalar(ro) else ro[skin]
    for k in np.unique(kind):
        if k in STUFF and STUFF[k][0] is not None: w = kind == k; base[w] = rgb(P.get('stuff', {}).get(k, STUFF[k][0])); rough[w] = STUFF[k][1]; metal[w] = STUFF[k][2]
    if 'frame' in P: base[kind == 'frame'] = rgb(P['frame'])
    if 'radome' in P: base[kind == 'radome'] = rgb(P['radome']); rough[kind == 'radome'] = 0.5
    for f in P.get('over', []): f(pos, nor, name, kind, base, rough, metal)
    skin = skin & (kind != 'pane')
    # ---- the panels: seams, each its own shade, bolts along them
    seam = np.zeros(n); tone = np.zeros(n); bolt = np.zeros(n); wear = np.zeros(n)
    for i, nm in enumerate(dict.fromkeys(name[skin & (kind != 'frame')])):
        w = (name == nm) & skin & (kind != 'frame')
        if nm in ('bits', 'ductlip') or w.sum() < 400: continue
        sz = P.get('panels', {}).get(nm.rstrip('TB'), P.get('panels', {}).get('all', (1.7, 1.0))); d, q, al = panels(uv[w], sz, 7 + i * 3 + spec.get('seed', 0), px); t = P.get('seam', 0.011); seam[w] = 1 - step(t * 0.3 , t * 0.3 + px * 1.05, d); tone[w] = q - 0.5
        b = np.abs(d - 0.04) < max(0.0055, px * 0.5); bolt[w] = b & (np.abs((al / 0.09) % 1 - 0.5) < max(0.1, px / 0.09 * 0.5)); wear[w] = np.exp(-d / 0.03)
    N2 = fbm(pos, 0.9, 5); N3 = fbm(pos, 5.0, 9); fine = noise(pos, 22, 3, 2)
    k = P.get('wear', 1.0); dirt = skin | (kind == 'edge')
    lum = 1 + (tone * 0.075 + (N2 - 0.5) * 0.16 + (N3 - 0.5) * 0.07 + (fine - 0.5) * 0.05) * k; base = np.where(dirt[:, None], base * lum[:, None], base * (1 + (N3 - 0.5)[:, None] * 0.12))
    # streaks blown back from the seams, dirt under the belly and round the seams, paint rubbed light on the edges
    st = noise(np.stack([z * 0.55, np.where(np.abs(nor[:, 1]) > 0.7, x, y) * 9], 1), 1.0, 21, 3); st = step(0.58, 0.85, st) * (0.35 + 0.65 * N2); grime = (st * 0.16 + step(0.5, 0.95, N2) * 0.06 + np.maximum(0, -nor[:, 1]) * 0.08 * N3 + wear * 0.055) * k
    base = np.where(dirt[:, None], base * (1 - grime[:, None]) + rgb(0x2b2620) * grime[:, None] * 0.55, base)
    for c, r, a, q in P.get('soot', []): d = np.linalg.norm((pos * np.array([np.sign(c[0]) or 1, 1, 1]) - np.array([abs(c[0]), c[1], c[2]])) / np.array(r), axis=1) if False else np.linalg.norm((np.stack([np.abs(x), y, z], 1) - np.array([abs(c[0]), c[1], c[2]])) / np.array(r), axis=1); w = np.clip(1 - d, 0, 1) ** 0.8 * a * (0.55 + 0.45 * fbm(np.stack([z * 0.8, y * 6, x * 6], 1), 1.0, 31)) * dirt; base = base * (1 - w[:, None]) + rgb(q) * w[:, None]
    le = np.zeros(n); w = np.char.endswith(name.astype(str), 'T') | np.char.endswith(name.astype(str), 'B')
    if w.any(): c0 = uv[:, 1]; le = np.where(w & dirt, np.exp(-np.maximum(c0, 0) / 0.035) * step(0.5, 0.75, fbm(pos, 7, 41)), 0) * k; base = base * (1 - 0.5 * le[:, None]) + rgb(0x9a9c9c) * 0.5 * le[:, None]; metal = metal + le * 0.3
    chip = step(0.8, 0.84, noise(pos, 9, 51, 3)) * wear * P.get('chips', 0.5) * dirt; base = base * (1 - chip[:, None]) + rgb(P.get('bare', 0x8b8d8c)) * chip[:, None]; metal += chip * 0.5
    base = np.where(dirt[:, None], base * (1 - P.get('line', 0.34) * seam[:, None]) * (1 - 0.13 * bolt[:, None]), base); h -= seam * P.get('deep', 0.42) + bolt * 0.05; h += tone * 0.03 * dirt + chip * -0.05; rough = rough + (N3 - 0.5) * 0.14 * dirt + grime * 0.5
    # the walkway lines, warnings and small stencils
    for f in P.get('marks', []): f(pos, nor, uv, name, kind, base, rough, h, px)
    # ---- burnt metal, the engine's face, instruments, seat belts
    w = kind == 'burnt'
    if w.any(): q = fbm(np.stack([uv[w, 0] * 3, uv[w, 1] * 14], 1), 1, 61); r = fbm(pos[w], 3, 62); base[w] = base[w] * (0.62 + 0.6 * q[:, None]) * (1 + (r[:, None] - 0.5) * np.array([0.5, 0.15, -0.35])); rough[w] += (q - 0.5) * 0.3
    w = kind == 'fan'
    if w.any(): a = uv[w, 1]; a = a / max(1e-6, a.max()); r = uv[w, 0]; r = r / max(1e-6, r.max()); blades = 0.5 + 0.5 * np.cos(a * 2 * np.pi * 26 + r * 5); base[w] *= (0.35 + 1.1 * blades * step(0.12, 0.3, 1 - r) )[:, None]
    w = kind == 'duct'
    if w.any(): base[w] *= (1 - 0.72 * step(0.2, 2.2, uv[w, 0]))[:, None]
    w = kind == 'inside'
    if w.any(): base[w] *= (0.5 + 0.5 * (0.5 + 0.5 * np.cos(uv[w, 1] * 70)))[:, None]
    w = kind == 'panel'
    if w.any(): q = uv[w]; c = np.floor(q / 0.085); u = (q / 0.085) % 1 - 0.5; rr = np.random.default_rng(3).random((64, 64)); v = rr[c[:, 0].astype(int) % 64, c[:, 1].astype(int) % 64]; r = np.hypot(u[:, 0], u[:, 1]); dial = (v > 0.35) & (r < 0.36); base[w] = np.where(dial[:, None], np.where((r > 0.29)[:, None], 0.28, 0.02 + 0.5 * (np.abs(u[:, 1] - u[:, 0] * (v[:, None][:, 0] * 4 - 2)) < 0.05)[:, None]), np.where(((v < 0.16) & (np.abs(u).max(1) < 0.4))[:, None], np.array([0.03, 0.13, 0.09]), base[w]))
    # ---- shade: the corners the sky doesn't reach
    a = np.where(np.isin(kind, ['skin', 'edge', 'radome', 'frame']), 0.42 + 0.58 * ao ** 0.9, 0.16 + 0.84 * ao); base = base * a[:, None]
    col = np.zeros((*hit.shape, 3), np.float32); rel = np.zeros((*hit.shape, 3), np.float32); col[hit] = np.clip(base, 0.008, 1); rel[hit] = np.stack([np.clip(h, 0, 1), np.clip(rough, 0.06, 1), np.clip(metal, 0, 1)], 1); return col, rel

def teeth(z0, z1, y0, y1, n=9, eye=None):
    """a shark's mouth on the nose, from z0 (the front) back to z1"""
    def f(pos, nor, name, kind, base, rough, metal):
        x, y, z = pos.T; u = (z - z0) / (z1 - z0); w = np.isin(name, ['fus']) & (u > 0) & (u < 1); mid = y0 + (y1 - y0) * u ** 1.5; h = 0.02 + 0.2 * np.sin(np.clip(u, 0, 1) ** 0.75 * np.pi * 0.86); d = (y - mid) / h; saw = np.abs((u * n) % 1 - 0.5) * 2
        m = w & (np.abs(d) < 1); t = m & (1 - np.abs(d) < 0.62 * (1 - saw)); k = w & (np.abs(np.abs(d) - 1) < 0.1); base[m] = rgb(0x7c1210); base[t] = rgb(0xe4e2d8); base[k] = rgb(0x0c0c0c); rough[m | k] = 0.45
        if eye: r = np.hypot(z - eye[0], (y - eye[1]) * 1.5); q = name == 'fus'; base[q & (r < 0.14)] = rgb(0xe4e2d8); base[q & (r < 0.14) & (r > 0.115)] = rgb(0x0c0c0c); base[q & (r < 0.055)] = rgb(0x0c0c0c)
    return f
def panes(L, names=('cab',), rim=0.035, col=0x141d23, frame=None):
    """windows in the skin. L: (seen from, corners, from, to): 'side': corners (z, y) where |x| is from..to; 'front': (x, y), z from..to;
    'top': (x, z), y from..to"""
    def f(pos, nor, name, kind, base, rough, metal):
        x, y, z = pos.T; n = np.isin(name, names)
        for view, C, a, b in L:
            u, v, w, q = {'side': (z, y, np.abs(x), np.abs(nor[:, 0]) > .2), 'front': (np.abs(x), y, z, nor[:, 2] < -.12), 'top': (np.abs(x), z, y, nor[:, 1] > .1)}[view]; C = np.array(C, float); m = C.mean(0); d = np.full(len(x), 9.0)
            for p, r in zip(C, np.roll(C, -1, 0)): e = r - p; t = np.array([-e[1], e[0]]) / np.hypot(*e); t = t if (m - p) @ t > 0 else -t; d = np.minimum(d, (u - p[0]) * t[0] + (v - p[1]) * t[1])
            k = n & q & (w >= a) & (w <= b); i = k & (d > 0); o = k & (d > -rim) & (d <= 0); sh = np.clip((v - C[:, 1].min()) / max(.01, np.ptp(C[:, 1])), 0, 1); base[i] = rgb(col) * (0.7 + 0.9 * sh[i, None]); rough[i] = .05; metal[i] = .45; base[o] = base[o] * .55 if frame is None else rgb(frame); kind[i] = 'pane'
    return f
def strip(names, depth, col, rough1=.7):
    """a rubber boot along the front edge of a wing"""
    def f(pos, nor, name, kind, base, rough, metal): pass
    return f
def band(names, lo, hi, col, axis=2, rough1=.6):
    """everything of these pieces between two places is this colour"""
    def f(pos, nor, name, kind, base, rough, metal): w = np.isin(name, names) & np.isin(kind, ['skin', 'edge']) & (pos[:, axis] > lo) & (pos[:, axis] < hi); base[w] = rgb(col); rough[w] = rough1
    return f
# ---- camouflage: each gives (colour, roughness) for points and their normals
def two(top, bottom, edge=-0.15, soft=0.25, blotch=None, f=0.28, cut=0.5, seed=1, blotch2=None, hard=0.03, rough=0.56, under=0.0, stretch=(1, 1, 1)):
    """one colour above, one below, and cloudy blotches of one or two more on top"""
    def c(p, n):
        k = step(edge - soft, edge + soft, n[:, 1] + (noise(p, 1.5, 77, 2) - 0.5) * 0.12)[:, None]; t = np.ones((len(p), 3)) * rgb(top); q = p * np.array(stretch)
        for i, b in enumerate([blotch, blotch2]):
            if b is not None: w = step(cut - hard, cut + hard, (noise(q, f, seed + i * 9, 3) - 0.5) * 1.6 + 0.5)[:, None]; t = t * (1 - w) + rgb(b) * w
        return rgb(bottom) * (1 - k) + t * k, rough
    return c
def pixel(cols, bottom, size=0.28, seed=2, f=0.3, edge=-0.15, rough=0.55):
    """square patches, as on the newest Russian jets"""
    def c(p, n):
        q = np.floor(p / np.array([size, size * 1.0, size * 1.6])) * size; v = noise(q, f, seed, 2) + 0.16 * (noise(q, 1 / size * 0.97, seed + 3, 1) - 0.5); e = np.quantile(v, np.linspace(0, 1, len(cols) + 1)[1:-1]); i = np.searchsorted(e, v); k = (n[:, 1] > edge)[:, None]; return np.where(k, np.array([rgb(a) for a in cols])[i], rgb(bottom)), rough
    return c

# ---- markings painted on the skin. Each is a small picture in (u, v), -1..1 across it, v up (on a wing: forward): it gives
# [(how much of a point it covers, its colour)...], one over another; e: how wide a soft edge is
def over_(d, e): return np.clip(0.5 - d / e, 0, 1)
def disc(u, v, r): return np.hypot(u, v) - r
def star5(u, v, r, n=5, k=0.382, turn=0.0):
    a = np.arctan2(u, v) + turn; s = 2 * np.pi / n; a = np.abs((a + s / 2) % s - s / 2); d = np.hypot(u, v); px, py = d * np.sin(a), d * np.cos(a); qx, qy = k * r * np.sin(s / 2), k * r * np.cos(s / 2); ex, ey = qx, qy - r; l = np.hypot(ex, ey); return ((px * -ey + (py - r) * ex) / l) * 1.0
def bar(u, v, a, b): return np.maximum(np.abs(u) - a, np.abs(v) - b)
def rings(*L): return lambda u, v, e: [(over_(disc(u, v, r), e), c) for r, c in L]
def starbar(u, v, e, blue=0x1f2d4a, white=0xd9dad6):
    w, r = 1.0, .5; return [(np.maximum(over_(bar(u, v, .98, .165), e), over_(disc(u, v, r), e)), blue), (over_(bar(u, v, .93, .115), e), white), (over_(disc(u, v, r * .96), e), blue), (over_(star5(u, v, r * .94), e), white)]
def balken(u, v, e, black=0x141414, white=0xdadad4): return [(np.maximum(over_(bar(u, v, .96, .36), e), over_(bar(u, v, .36, .96), e)), white), (np.maximum(over_(bar(u, v, .96, .2), e), over_(bar(u, v, .2, .96), e)), black)]
def balkenout(u, v, e, white=0xdadad4): a = np.maximum(over_(bar(u, v, .96, .36), e), over_(bar(u, v, .36, .96), e)); b = np.maximum(over_(bar(u, v, 1.1, .24), e), over_(bar(u, v, .24, 1.1), e)); return [(np.clip(a - b, 0, 1), white)]
def pattee(u, v, e, black=0x161616, white=0xe2dfd2):
    def c(g, k):
        d = 9.0 * np.ones_like(u)
        for a, b in ((u, v), (v, u)): w = .2 + .36 * np.clip(np.abs(a), 0, 1) ** 1.7; d = np.minimum(d, np.maximum(np.abs(a) - k, np.abs(b) - w - g))
        return over_(d, e)
    return [(c(.085, .98), white), (c(0, .9), black)]
def star1(col, edge=None, edge2=None, r=.98): return lambda u, v, e: ([(over_(star5(u, v, r * (1.2 if edge2 else 1)), e), edge2)] if edge2 is not None else []) + ([(over_(star5(u, v, r), e), edge)] if edge is not None else []) + [(over_(star5(u, v, r * (.78 if edge is not None else 1)), e), col)]
def stripes(*cols): return lambda u, v, e: [(over_(bar(u - (-1 + (2 * i + 1) / len(cols)), v, 1 / len(cols) + e, 1), e), c) for i, c in enumerate(cols)]
def david(u, v, e, blue=0x2a4f9e, white=0xe6e6e0):
    def tri(s, r): return np.maximum(np.maximum(-s * v - r, s * v * .5 + u * .866 - r), s * v * .5 - u * .866 - r)
    a = [np.clip(over_(tri(s, .47), e) - over_(tri(s, .32), e), 0, 1) for s in (1, -1)]; return [(over_(disc(u, v, .98), e), white), (np.maximum(*a), blue)]
def stars(base, col, at, r): return lambda u, v, e: base(u, v, e) + [(over_(star5(u - a, v - b, r), e), col) for a, b in at]
def mark(view, at, r, f, names, lean=0.0, wide=1.0):
    """a marking seen from 'side' (at: z, y), 'top' or 'bot' (x, z); r: half its height (or as far as it reaches); lean: how the skin's own line climbs"""
    def g(pos, nor, name, kind, base, rough, metal):
        x, y, z = pos.T; n = np.isin(name, names) & np.isin(kind, ['skin', 'edge', 'skin2']); q = {'side': np.abs(nor[:, 0]) > .25, 'top': nor[:, 1] > .2, 'bot': nor[:, 1] < -.2}[view]
        a, b = (z - at[0], y - at[1]) if view == 'side' else (x - at[0], -(z - at[1])); c, s = np.cos(lean), np.sin(lean); u, v = (a * c + b * s) / r / wide, (b * c - a * s) / r; w = n & q & (np.abs(u) < 1.3) & (np.abs(v) < 1.3)
        if not w.any(): return
        e = .016 / r
        for k, col in f(u[w], v[w], e): base[w] = base[w] * (1 - k[:, None]) + rgb(col) * k[:, None]; rough[w] = np.where(k > .5, .55, rough[w]); metal[w] = np.where(k > .5, .05, metal[w])
    return g
def where(names, test, col, rough1=.55, metal1=.05):
    """every point of these pieces that test(x, y, z, nx, ny, nz) picks"""
    def f(pos, nor, name, kind, base, rough, metal): w = np.isin(name, names) & np.isin(kind, ['skin', 'edge']) & test(*pos.T, *nor.T); base[w] = rgb(col); rough[w] = rough1; metal[w] = metal1
    return f
def lozenge(cols, size=.42, seed=5):
    """the printed cloth of 1917: many-sided patches of a few dull colours"""
    def c(p, n):
        q = np.stack([p[:, 0] + np.where(np.abs(n[:, 1]) > .6, 0, p[:, 1] * .9), p[:, 2] * 1.15], 1) / size; i = np.floor(q).astype(int); best = np.full(len(p), 9.0); w = np.zeros(len(p), int)
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                j = i + np.array([a, b]); h = ((j[:, 0] * 73856093) ^ (j[:, 1] * 19349663) ^ seed) & 0x7fffffff; o = np.stack([(h % 97) / 97, (h // 97 % 89) / 89], 1) * .5 + .25; d = np.abs(q - j - o) @ np.array([[1, .5], [.35, 1]]); d = d.max(1) + .3 * d.min(1); k = d < best; best[k] = d[k]; w[k] = (h[k] // 7) % len(cols)
        return np.array([rgb(a) for a in cols])[w], .8
    return c
