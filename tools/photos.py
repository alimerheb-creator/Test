#!/usr/bin/env python3
"""Makes js/photos.js: the game's materials, from photographs of real surfaces.

Everything comes from Poly Haven (https://polyhaven.com), which gives its materials away under CC0: free to use, change
and share. Each one is evened out (its average becomes a light grey), because the game colours it afterwards: a wall by
its house's paint, the ground by its map. Bricks keep their own colour.

  python3 -I tools/photos.py <folder with the downloads>     (missing ones are downloaded; needs Pillow and numpy)
  add names (roof floor) to make only those again
"""
import base64, io, json, multiprocessing, os, re, sys, urllib.request
import numpy as np
from PIL import Image, ImageDraw

RAW = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'js', 'photos.js')


def fetch(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'game-asset-fetch'}), timeout=60).read()


def raw(name, kind='Diffuse', res='1k'):
    p = os.path.join(RAW, f'{name}_{kind}_{res}.jpg')
    if not os.path.exists(p):
        url = json.loads(fetch('https://api.polyhaven.com/files/' + name))[kind][res]['jpg']['url']
        assert url.startswith('https://dl.polyhaven.org/')
        open(p, 'wb').write(fetch(url))
    return Image.open(p).convert('RGB')


def lin(im): a = np.asarray(im, np.float32) / 255; return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
def srgb(a): a = np.clip(a, 0, 1); return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)
def pic(a): return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
def size(im, n): return im.resize((n, n), Image.LANCZOS)


def even(im, mean=0.56, contrast=1.0, sat=1.0, flat=0.0):
    """The photo as a light grey one: every channel's average the same, its contrast and colour turned up or down;
    flat: how much of its big light and dark patches to take out (they'd show as a repeating pattern)"""
    a = lin(im) + 1e-3
    if flat:
        n = a.shape[0]
        f = np.fft.fftfreq(n)[:, None] ** 2 + np.fft.fftfreq(n)[None, :] ** 2
        soft = np.stack([np.fft.ifft2(np.fft.fft2(a[..., c]) * np.exp(-f * (n / 5) ** 2 * 2)).real for c in range(3)], -1)
        a = a * (1 - flat + flat * a.mean((0, 1)) / np.maximum(soft, 1e-3))
    r = a / a.mean((0, 1))
    g = r.mean(-1, keepdims=True)
    r = np.maximum(g + (r - g) * sat, 1e-3) ** contrast
    return pic(srgb(r / r.mean() * mean))


def normal(name, n, res='1k', flat=False):
    """flat: without its big slopes, which would show as a repeating pattern"""
    a = np.asarray(raw(name, 'nor_gl', res).resize((n, n), Image.BOX), np.float32) / 255 * 2 - 1
    if flat:
        f = np.fft.fftfreq(n)[:, None] ** 2 + np.fft.fftfreq(n)[None, :] ** 2
        a = np.stack([a[..., c] - np.fft.ifft2(np.fft.fft2(a[..., c]) * np.exp(-f * (n / 6) ** 2 * 2)).real for c in (0, 1)] + [a[..., 2]], -1)
    return pic(a / np.linalg.norm(a, axis=-1, keepdims=True) * 0.5 + 0.5)


def bumps(h, k):
    """a height picture's normal map"""
    x = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) * k; y = -(np.roll(h, 1, 0) - np.roll(h, -1, 0)) * k
    v = np.stack([x, y, np.ones_like(x)], -1)
    return pic(v / np.linalg.norm(v, axis=-1, keepdims=True) * 0.5 + 0.5)


def crate(S=512):
    """One side of a wooden crate: five boards across, a frame round the edge and a brace, sawn from the planks photo"""
    im = raw('weathered_planks').rotate(90); a = lin(im); H, W = a.shape[:2]
    row = a.mean((1, 2)); dark = row < np.percentile(row, 9)
    boards, start = [], None
    for y in range(H):
        if not dark[y] and start is None: start = y
        if (dark[y] or y == H - 1) and start is not None:
            if y - start > 50: boards.append((start + 6, y - 6))
            start = None
    y, x = np.mgrid[0:S, 0:S].astype(np.float32); cb = 44
    side = (x < cb) | (x >= S - cb); edge = side | (y < cb) | (y >= S - cb)
    diag = np.abs((x - cb) - (S - cb - y)); brace = (diag < cb * 0.75) & ~edge
    along = np.where(edge, np.where(side, y, x), np.where(brace, (x - y) * 0.7 + S, x))
    across = np.where(edge, np.where(side, np.minimum(x, S - 1 - x), np.minimum(y, S - 1 - y)) / cb, np.where(brace, diag / (cb * 1.5) * np.sign(x + y - S) + 0.5, (y % (S / 5)) / (S / 5)))
    which = np.where(edge, np.where(side, np.where(x < cb, 5, 6), np.where(y < cb, 7, 8)), np.where(brace, 9, y // (S / 5))).astype(int)
    out = np.zeros((S, S, 3), np.float32); h = np.zeros((S, S), np.float32)
    for b in range(10):
        lo, hi = boards[b % len(boards)]; m = which == b
        out[m] = a[(lo + np.clip(across[m], 0.02, 0.98) * (hi - lo)).astype(int), ((along[m] * 1.4 + b * 197) % W).astype(int)] * (0.85 + 0.06 * (b % 5))
    h = np.where(edge, 0.9, np.where(brace, 0.75, 0.45)) + out.mean(-1) / out.mean() * 0.07
    gap = (~edge & ~brace & ((y % (S / 5)) < 4)) | (side & (np.abs(np.minimum(x, S - 1 - x) - np.minimum(y, S - 1 - y)) < 1.6))
    # the shadow the frame and the brace throw on the boards behind them
    lift = edge | brace; near = np.zeros_like(h)
    for d in range(1, 9): near = np.maximum(near, (np.roll(lift, d, 0) & ~lift) * (1 - d / 9))
    out *= (np.where(gap, 0.22, 1) * (1 - near * 0.5))[..., None]; h = np.where(gap, 0, h)
    nails = np.zeros_like(h)
    for cy in list((np.arange(5) + 0.5) * S / 5):
        for cx in (cb * 0.5, S - cb * 0.5): nails = np.maximum(nails, np.hypot(x - cx, y - cy) < 3.4)
    out = np.where(nails[..., None] > 0, 0.05, out)
    r = out / out.mean((0, 1)) * np.array([1.12, 1.0, 0.86], np.float32)
    return pic(srgb(np.maximum(r, 1e-3) ** 0.9 * 0.5)), bumps(h, 5)


def sandbags(S=512):
    """Courses of filled sacks, in real sacking"""
    y, x = np.mgrid[0:S, 0:S].astype(np.float32) / S
    row = np.floor(y * 4); ry = (y * 4) % 1; rx = ((x + np.where(row % 2, 0.25, 0)) * 2) % 1
    col = np.floor((x + np.where(row % 2, 0.25, 0)) * 2) % 2
    dx = np.abs(rx - 0.5) * 2; dy = np.abs(ry - 0.5) * 2
    r = (dx ** 5 + dy ** 2.6) ** 0.5; h = np.sqrt(np.clip(1 - r, 0, 1))
    rng = np.random.default_rng(3); w = sum(np.sin(2 * np.pi * (fx * x + fy * y) + p) for fx, fy, p in zip(rng.integers(-6, 7, 14), rng.integers(-9, 10, 14), rng.random(14) * 6.28)) / 14
    h2 = h + w * 0.1 * h
    s = size(raw('hessian_230'), S // 4); cloth = np.tile(lin(s), (4, 4, 1)); cloth = cloth / cloth.mean((0, 1))
    seam = (np.abs(dx - 0.9) < 0.02) & (dy < 0.75)
    a = np.maximum(cloth, 1e-3) ** 0.8 * (np.clip(0.12 + h * 1.05, 0, 1) * (0.9 + 0.12 * ((row * 2 + col) % 3)) * np.where(seam, 0.7, 1))[..., None]
    a = a * np.array([0.34, 0.29, 0.20], np.float32)
    return pic(srgb(a)), bumps(h2, 7)


def cutout(name, diff, alpha, box, res='2k'):
    """A piece of a plant's picture with its background cut away; box: where on the picture, from 0 to 1"""
    im = raw(name, diff, res); W = im.width
    p = os.path.join(RAW, f'{name}_{alpha}_{res}.png')
    if not os.path.exists(p): open(p, 'wb').write(fetch(json.loads(fetch('https://api.polyhaven.com/files/' + name))[alpha][res]['png']['url']))
    m = Image.open(p); m = m.convert('L') if m.mode != 'I;16' else Image.fromarray((np.asarray(m) >> 8).astype(np.uint8))
    im.putalpha(m); im = im.crop([int(v * W) for v in box])
    return im.crop(im.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())


def put(on, im, x, y, length, ang, shade=1.0, flip=False):
    """Lay a plant piece on the picture: its foot at (x, y), so long, pointing ang degrees from straight up"""
    if flip: im = im.transpose(Image.FLIP_LEFT_RIGHT)
    k = length / im.height; im = im.resize((max(1, int(im.width * k)), max(1, int(length))), Image.LANCZOS)
    c = Image.new('RGBA', (2 * int(length * 1.3) + 2 * im.width,) * 2); h = c.width // 2
    c.paste(im, (h - im.width // 2, h - im.height)); c = c.rotate(-ang, Image.BICUBIC)
    r, g, b, a = c.split(); f = lambda v: min(255, int(v * shade))
    c = Image.merge('RGBA', (r.point(f), g.point(f), b.point(f), a))
    full = Image.new('RGBA', on.size); full.paste(c, (int(x) - h, int(y) - h)); on.alpha_composite(full)


def plant(im, mean):
    """evened out like the other surfaces, the see-through part filled with the average colour"""
    a = np.asarray(im, np.float32) / 255; m = a[..., 3] > 0.5; c = lin(im.convert('RGB'))
    avg = c[m].mean(0); c = c * (np.array(mean, np.float32) / avg); k = np.where(m, 1, a[..., 3] * 2)[..., None]
    out = srgb(c * k + np.array(mean, np.float32) * (1 - k))
    return Image.fromarray((np.dstack([np.clip(out, 0, 1), a[..., 3]]) * 255 + 0.5).astype(np.uint8), 'RGBA')


def branch(S=1024):
    """A fir branch seen flat: real twigs all along a stem, shorter toward the tip"""
    F = lambda *b: cutout('fir_sapling_medium', 'twigs_diff', 'twigs_alpha', b)
    big, fork, cross, tall = F(.30, .39, .65, .78), F(.62, .44, .97, .84), F(.18, .04, .44, .32), F(.64, .03, .95, .38)
    on = Image.new('RGBA', (S, S)); rng = np.random.default_rng(11)
    ImageDraw.Draw(on).polygon([(S / 2 - 9, S), (S / 2 + 9, S), (S / 2 + 3, S * .12), (S / 2 - 3, S * .12)], fill=(66, 50, 36, 255))
    for i in range(11):
        t = i / 11; y = S * (0.97 - t * 0.83)
        for sd in (-1, 1):
            L = S * (0.50 - 0.33 * t) * (0.92 + rng.random() * 0.16) * (0.8 if i == 0 else 1)
            put(on, [big, fork, tall, big][(i + (sd > 0)) % 4], S / 2, y, L, sd * (62 - t * 22 + rng.random() * 8), 0.72 + 0.34 * t + rng.random() * 0.1, sd > 0)
        put(on, cross, S / 2, y, S * 0.24, (rng.random() - 0.5) * 24, 0.85 + 0.25 * t)
    put(on, big, S / 2, S * 0.27, S * 0.26, 0, 1.1)
    return plant(on, (0.088, 0.128, 0.052)).resize((512, 512), Image.LANCZOS)


def leafy(S=1024):
    """A cluster of leaves on their twigs"""
    F = lambda *b: cutout('searsia_lucida', 'Diffuse', 'Alpha', b)
    # (each leaf turned to point up)
    L = [F(.05, .07, .19, .215).rotate(-38, expand=True), F(.21, .07, .335, .17).rotate(62, expand=True), F(.27, .135, .45, .24).rotate(68, expand=True), F(.5, .02, .59, .2).rotate(14, expand=True),
         F(.02, .2, .175, .39).rotate(-28, expand=True), F(.175, .23, .325, .395).rotate(-28, expand=True), F(.36, .225, .5, .38).rotate(32, expand=True)]
    L = [l.crop(l.getchannel('A').getbbox()) for l in L]
    tw = F(.26, .49, .47, .999)
    on = Image.new('RGBA', (S, S)); rng = np.random.default_rng(5)
    for a in (-38, 0, 36): put(on, tw, S / 2, S * 0.98, S * 0.72, a, 0.7)
    n = 330
    for i in range(n):
        a = rng.random() * 6.283; r = rng.random() ** 0.55 * 0.44 * S; x = S / 2 + np.cos(a) * r; y = S * 0.48 + np.sin(a) * r * 0.98
        out = np.degrees(np.arctan2(x - S / 2, S * 0.7 - y)); d = i / n
        put(on, L[i % 7], x, y, S * (0.085 + rng.random() * 0.05), out + (rng.random() - 0.5) * 110, 0.42 + 0.62 * d + rng.random() * 0.16, rng.random() < 0.5)
    return plant(on, (0.118, 0.175, 0.052)).resize((512, 512), Image.LANCZOS)


def blades():
    """Four kinds of grass on one picture. From the top: tall green blades and tall dry ones with seed heads, side by
    side; under them two low strips: a short lawn, and a poorer one with dandelions and dead stalks"""
    A = lambda *b: cutout('grass_medium_01', 'Diffuse', 'Alpha', b)
    B = lambda *b: cutout('grass_medium_02', 'Diffuse', 'Alpha', b)
    C = lambda *b: cutout('grass_bermuda_01', 'Diffuse', 'Alpha', b)
    D = lambda *b: cutout('dandelion_01', 'Diffuse', 'Alpha', b)
    long = [B(.03, .01, .175, .96), B(.35, .225, .41, .73), B(.665, .165, .79, .895), B(.15, .16, .305, .81)]
    dead = [B(.45, .055, .615, .765), B(.545, .44, .64, .81)]
    seeds = [A(.945, .225, .992, .558), A(.486, .307, .579, .6), A(.682, .28, .703, .557)]
    tufts = [A(.592, .757, .79, .855), A(.592, .865, .757, .985)]
    lawn = [C(*b) for b in ((.357, .028, .471, .314), (.535, .028, .665, .236), (.05, .414, .189, .546), (.278, .4, .46, .545), (.535, .357, .719, .55), (.781, .32, .94, .555),
                            (.047, .678, .172, .989), (.231, .628, .389, .989), (.421, .682, .622, .991), (.697, .664, .869, .992))]
    brown, flower, leaf = C(.04, .157, .312, .288), D(.588, .017, .787, .254), D(.02, .214, .17, .93)
    rng = np.random.default_rng(8); S = 512; R = rng.random
    def root(im):
        # no light gets down to the roots
        a = np.asarray(im, np.float32).copy(); h = a.shape[0]
        a[..., :3] *= np.clip(0.55 + 1.2 * (h - 1 - np.arange(h)) / h, 0, 1)[:, None, None]
        return Image.fromarray(a.astype(np.uint8), 'RGBA')
    def tall(back, foot, n, wide):
        on = Image.new('RGBA', (S, S))
        for i in range(n):
            x = S * (0.5 + (R() - 0.5) * wide); u = x / S - 0.5
            put(on, back[i % len(back)], x, S * 1.01, S * (0.45 + 0.5 * R()) * (1 - abs(u) * 0.6), u * 150 + (R() - 0.5) * 24, 0.75 + R() * 0.4, R() < 0.5)
        for i in range(3): put(on, foot[i % len(foot)], S * (0.38 + 0.12 * i), S * 1.005, S * (0.16 + 0.1 * R()), (i - 1) * 14, 0.8 + R() * 0.3)
        return root(on)
    def low(kinds, n, hmin, hmax):
        # two pieces side by side, each dying away to both its ends, with air between the blades
        on = Image.new('RGBA', (S * 2, S // 2)); H = S / 2
        for i in range(n):
            u = (i // 2 * 0.618 + 0.1 * R()) % 1; x = S * (0.09 + 0.82 * u + i % 2); e = np.sin(np.pi * u) ** 0.6
            put(on, kinds[i % len(kinds)], x, H * 1.01, H * (hmin + (hmax - hmin) * R()) * (0.3 + 0.7 * e), (u - 0.5) * 50 + (R() - 0.5) * 40, 0.7 + 0.4 * i / n + R() * 0.12, R() < 0.5)
        return root(on)
    a = plant(tall(long, tufts, 24, 0.42), (0.40, 0.48, 0.22)); b = plant(tall(seeds + dead + long[:2] + seeds, tufts[:1], 22, 0.4), (0.60, 0.52, 0.28))
    c = plant(low(lawn, 44, 0.3, 0.95), (0.38, 0.44, 0.20))
    d = low(lawn[2:9] + [brown, leaf], 34, 0.24, 0.6)
    d = plant(d, (0.44, 0.45, 0.22))
    for x, h in ((0.27, 0.62),):
        ImageDraw.Draw(d).line([(S * 2 * x, S / 2), (S * 2 * x + 5, S / 2 * (1 - h * 0.5)), (S * 2 * x, S / 2 * (1.04 - h))], fill=(150, 160, 92, 255), width=6)
        put(d, flower, S * 2 * x, S / 2 * (1.08 - h), S / 2 * 0.17, 0, 0.95)
    on = Image.new('RGBA', (S * 2, S * 2)); on.paste(a, (0, 0)); on.paste(b, (S, 0)); on.paste(c, (0, S)); on.paste(d, (0, S + S // 2))
    return on.resize((512, 512), Image.LANCZOS)


def crisp(im, k, r=2.5):
    """its fine grain turned up (an unsharp mask that wraps round)"""
    a = np.asarray(im, np.float32) / 255; n = a.shape[0]
    f = np.fft.fftfreq(n)[:, None] ** 2 + np.fft.fftfreq(n)[None, :] ** 2
    soft = np.stack([np.fft.ifft2(np.fft.fft2(a[..., c]) * np.exp(-f * r * r * 19.7)).real for c in range(3)], -1)
    return pic(a + (a - soft) * k)


def detail(S=512):
    """What you see of plaster or concrete from close by, a metre of it: the slopes of its grain (red and green), and its
    light and dark (blue), to lay over the walls' own photo"""
    a = np.asarray(raw('white_plaster_02', 'nor_gl', '2k').resize((S, S), Image.BOX), np.float32) / 255 * 2 - 1
    f = np.fft.fftfreq(S)[:, None] ** 2 + np.fft.fftfreq(S)[None, :] ** 2; high = lambda q, r: np.fft.ifft2(np.fft.fft2(q) * (1 - np.exp(-f * (S / r) ** 2 * 2))).real
    x, y = high(a[..., 0], 5), high(a[..., 1], 5); c = high(lin(raw('white_plaster_02', res='2k').resize((S, S), Image.BOX)).mean(-1), 4)
    return pic(np.stack([0.5 + 0.9 * x, 0.5 + 0.9 * y, 0.5 + c / c.std() * 0.11], -1))


def noise(S, seed, lo, hi, slope=1.0, ax=1.0, ay=1.0):
    """tiling noise of waves between lo and hi a tile, 0 on average, 1 its spread"""
    rng = np.random.default_rng(seed); fy, fx = np.fft.fftfreq(S)[:, None] * S * ay, np.fft.fftfreq(S)[None, :] * S * ax; r = np.hypot(fx, fy)
    q = np.fft.ifft2(np.fft.fft2(rng.standard_normal((S, S))) * np.where((r >= lo) & (r <= hi), np.maximum(r, 1) ** -slope, 0)).real
    return q / q.std()


def wear(S=1024):
    """Six metres and a bit of what years and war do to a wall, two storeys high. Red: how far it is to the edge of where the
    plaster has come off (half = the edge itself, so it stays sharp from close by); green: dirt the rain ran down from the
    ledges at the top, the middle; blue: bullet marks, pale round a dark hole (half = none)"""
    from scipy.ndimage import distance_transform_edt as edt, label
    px = 6.4 / S; y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    h = noise(S, 5, 1, 5, 0.6) + noise(S, 6, 7, 180, 1.75) * 0.34; off = h > 1.25
    lab, n = label(off); off = (np.bincount(lab.ravel()) > 60)[lab] & off  # (no specks)
    lab, n = label(~off); off = off | ~((np.bincount(lab.ravel()) > 60)[lab])
    t = np.tile(off, (3, 3)); dist = (edt(t) - edt(~t))[S:2 * S, S:2 * S] * px
    r = np.clip(0.5 + dist / 0.5, 0, 1)
    # (rows run down the picture, and v up it: the top of a storey is at rows 0 and S/2)
    rng = np.random.default_rng(9); g = np.zeros((S, S), np.float32); d = (y % (S / 2)) * px
    for k in range(230):
        cx, w, ln, a, st = rng.random() * S, 0.6 + rng.random() ** 2 * 6, 0.25 + rng.random() ** 2 * 2.6, 0.25 + rng.random() * 0.75, rng.integers(2)
        dx = (x - cx - 1.6 * np.sin(d * (2 + k % 5) + k)) ; dx = np.abs((dx + S / 2) % S - S / 2)
        g = np.maximum(g, np.clip(1 - dx / w, 0, 1) ** 0.7 * a * np.clip(1 - d / ln, 0, 1) ** 0.8 * (((y >= S / 2) * 1) == st))
    g = np.clip(g * (0.75 + 0.25 * noise(S, 12, 20, 300, 0.4)) + 0.16 * np.clip(noise(S, 13, 2, 400, 0.9) * 0.5 + 0.5, 0, 2), 0, 1)
    b = np.zeros((S, S), np.float32)
    for c in range(9):
        cx, cy, n = rng.random() * S, rng.random() * S, rng.integers(5, 15); spread = 30 + rng.random() * 90
        for k in range(n):
            px0, py0, rad = cx + rng.normal() * spread, cy + rng.normal() * spread * 0.6, 2.6 + rng.random() * 4.2
            dx, dy = (x - px0 + S / 2) % S - S / 2, (y - py0 + S / 2) % S - S / 2
            q = np.hypot(dx, dy) * (1 + 0.28 * np.sin(np.arctan2(dy, dx) * (3 + k % 4) + k)) / rad
            b = np.where(q < 1.5, np.where(q < 0.42, -1.0, np.clip((1.5 - q) * 1.6, 0, 1) * 0.9), b)
    return pic(np.stack([r, g, 0.5 + 0.5 * b], -1))


def floors(S=1024):
    """Four floors on one picture, each with a border of itself round it so they don't run into each other: tiles, boards,
    a chequered one and little squares of stone"""
    c, e = S // 2, 16; out = Image.new('RGB', (S, S))
    for k, (name, mean, con, sat) in enumerate([('floor_tiles_06', 0.5, 0.95, 0.7), ('laminate_floor_02', 0.34, 1.35, 1.0), ('checkered_pavement_tiles', 0.42, 1.15, 0.45), ('marble_tiles', 0.56, 0.75, 0.5)]):
        a = np.asarray(size(crisp(even(raw(name), mean=mean, contrast=con, sat=sat, flat=0.15), 0.5), c - 2 * e))
        out.paste(Image.fromarray(np.pad(a, ((e, e), (e, e), (0, 0)), 'wrap')), (k % 2 * c, k // 2 * c))
    return out


WANT = {
    'blades': lambda: (blades(), 80),
    'spray': lambda: (branch(), 80),
    'leaves': lambda: (leafy(), 80),
    'bark': lambda: (size(even(raw('island_tree_02', 'branches_diff'), mean=0.09, contrast=1.1, sat=0.9, flat=0.6), 512), 74),
    'ground': lambda: (size(even(raw('brown_mud_dry', res='2k'), contrast=0.85, sat=0.8, flat=0.85), 1024), 78),
    'groundN': lambda: (normal('brown_mud_dry', 1024, '2k', True), 72),
    'grass': lambda: (size(even(raw('forrest_ground_01', res='2k'), contrast=0.85, sat=0.3, flat=0.8), 1024), 74),
    'rock': lambda: (size(even(raw('rock_face_03'), contrast=0.9, sat=0.6, flat=0.6), 1024), 76),
    'rockN': lambda: (normal('rock_face_03', 512), 80),
    # (a house's walls: the photo evened out so its tile doesn't show, its fine grain turned up)
    'plaster': lambda: (size(crisp(even(raw('painted_plaster_wall', res='2k'), mean=0.66, contrast=1.5, sat=0.5, flat=0.8), 1.0), 1024), 78),
    'plasterN': lambda: (normal('painted_plaster_wall', 512), 84),
    'brick': lambda: (size(pic(srgb(np.maximum(lin(raw('red_brick', res='2k')), 1e-4) * 1.1)), 512), 86),
    'brickN': lambda: (normal('red_brick', 512, '2k'), 84),
    'detail': lambda: (detail(), 88),
    'wear': lambda: (wear(), 84),
    # (roofs and floors keep their own light and dark, evened out over the whole picture)
    'roof': lambda: (size(pic(srgb(np.maximum(lin(raw('clay_roof_tiles_02')), 1e-4) ** 0.9 * 1.05)), 512), 74),
    'roofN': lambda: (size(normal('clay_roof_tiles_02', 512), 512), 74),
    'floor': lambda: (floors(), 80),
    'concrete': lambda: (size(even(raw('concrete_layers_02'), mean=0.5, contrast=1.1, sat=0.7, flat=0.3), 512), 80),
    'concreteN': lambda: (normal('concrete_layers_02', 512), 82),
    'metal': lambda: (size(even(raw('worn_corrugated_iron'), mean=0.58, contrast=0.75, sat=0.7, flat=0.5), 512), 80),
    'metalN': lambda: (normal('worn_corrugated_iron', 512), 82),
    'crate': lambda: (crate()[0], 80),
    'crateN': lambda: (size(crate()[1], 256), 84),
    'sandbag': lambda: (sandbags()[0], 78),
    'sandbagN': lambda: (size(sandbags()[1], 256), 84),
}


def make(k):
    im, q = WANT[k]()
    f = io.BytesIO(); im.save(f, 'WEBP', quality=q, method=6, alpha_quality=80)
    im.save(os.path.join(RAW, f'out_{k}.png'))
    return k, im.size, f.getvalue()


def main():
    # python3 -I tools/photos.py <folder> roof floor: makes only those, and leaves the others as they are
    only, had = sys.argv[2:], {}
    if only: had = dict(re.findall(r"^  (\w+): 'data:image/webp;base64,([^']*)',$", open(OUT).read(), re.M))
    lines, total = [], 0
    with multiprocessing.Pool() as pool:
        done = {r[0]: r for r in pool.imap(make, [k for k in WANT if not only or k in only], 1)}
        for k in WANT:
            d = done[k][2] if k in done else base64.b64decode(had[k])
            if k in done: print(k, done[k][1], len(d) // 1024, 'KB')
            total += len(d)
            lines.append(f"  {k}: 'data:image/webp;base64,{base64.b64encode(d).decode()}',")
    open(OUT, 'w').write('// The surfaces the game is made of, photographed from real ones: earth, grass, rock, plaster, brick, concrete, iron,\n'
        '// planks, roof tiles, floors and sacking. All from Poly Haven (polyhaven.com), free for any use (CC0). Made by tools/photos.py\nexport const PHOTOS = {\n' + '\n'.join(lines) + '\n};\n')
    print('total', total // 1024, 'KB')


if __name__ == '__main__': main()
