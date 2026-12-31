#!/usr/bin/env python3
"""Makes js/photos.js: the game's materials, from photographs of real surfaces.

Everything comes from Poly Haven (https://polyhaven.com), which gives its materials away under CC0: free to use, change
and share. Each one is evened out (its average becomes a light grey), because the game colours it afterwards: a wall by
its house's paint, the ground by its map. Bricks keep their own colour.

  python3 -I tools/photos.py <folder with the downloads>     (missing ones are downloaded; needs Pillow and numpy)
"""
import base64, io, json, os, sys, urllib.request
import numpy as np
from PIL import Image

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


def normal(name, n, res='1k'):
    a = np.asarray(raw(name, 'nor_gl', res).resize((n, n), Image.BOX), np.float32) / 255 * 2 - 1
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


def main():
    P = {}
    P['ground'] = size(even(raw('brown_mud_dry', res='2k'), contrast=0.85, sat=0.8, flat=0.85), 1024), 78
    P['groundN'] = normal('brown_mud_dry', 1024, '2k'), 72
    P['grass'] = size(even(raw('forrest_ground_01', res='2k'), contrast=0.85, sat=0.3, flat=0.8), 1024), 74
    P['rock'] = size(even(raw('rock_face_03'), contrast=0.9, sat=0.6, flat=0.6), 1024), 76
    P['rockN'] = normal('rock_face_03', 512), 80
    P['plaster'] = size(even(raw('concrete_wall_003'), mean=0.68, contrast=0.5, sat=0.6, flat=0.45), 1024), 76
    P['plasterN'] = normal('concrete_wall_003', 512), 82
    P['brick'] = size(pic(srgb(np.maximum(lin(raw('brick_wall_001')), 1e-4) * 1.15)), 512), 78
    P['brickN'] = normal('brick_wall_001', 512), 80
    P['concrete'] = size(even(raw('concrete_layers_02'), mean=0.5, contrast=1.1, sat=0.7, flat=0.3), 512), 80
    P['concreteN'] = normal('concrete_layers_02', 512), 82
    P['metal'] = size(even(raw('worn_corrugated_iron'), mean=0.58, contrast=0.75, sat=0.7, flat=0.5), 512), 80
    P['metalN'] = normal('worn_corrugated_iron', 512), 82
    a, b = crate(); P['crate'] = a, 80; P['crateN'] = size(b, 256), 84
    a, b = sandbags(); P['sandbag'] = a, 78; P['sandbagN'] = size(b, 256), 84
    lines, total = [], 0
    for k, (im, q) in P.items():
        f = io.BytesIO(); im.save(f, 'WEBP', quality=q, method=6); d = f.getvalue(); total += len(d)
        im.save(os.path.join(RAW, f'out_{k}.png')); print(k, im.size, len(d) // 1024, 'KB')
        lines.append(f"  {k}: 'data:image/webp;base64,{base64.b64encode(d).decode()}',")
    open(OUT, 'w').write('// The surfaces the game is made of, photographed from real ones: earth, grass, rock, plaster, brick, concrete, iron,\n'
        '// planks and sacking. All from Poly Haven (polyhaven.com), free for any use (CC0). Made by tools/photos.py\nexport const PHOTOS = {\n' + '\n'.join(lines) + '\n};\n')
    print('total', total // 1024, 'KB')


main()
