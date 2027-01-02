"""The pictures on the furniture we build ourselves: wood, painted metal, leather, packets, tins, bottles, posters and
screens, all drawn here. The brands are made up. Each is a tile of the rooms' one big picture (make.py packs them)."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

F = '/usr/share/fonts/opentype/inter/'
def font(n, bold='ExtraBold'): return ImageFont.truetype(F + f'Inter-{bold}.otf', max(6, int(n)))
def rng(k): return np.random.default_rng(abs(hash_(k)) % 2 ** 32)
def hash_(s):
    h = 2166136261
    for c in str(s): h = (h ^ ord(c)) * 16777619 % 2 ** 32
    return h


def noise(w, h, k, lo=1, hi=64, slope=1.0, ax=1.0, ay=1.0):
    fy, fx = np.fft.fftfreq(h)[:, None] * h * ay, np.fft.fftfreq(w)[None, :] * w * ax; r = np.hypot(fx, fy)
    q = np.fft.ifft2(np.fft.fft2(rng(k).standard_normal((h, w))) * np.where((r >= lo) & (r <= hi), np.maximum(r, 1) ** -slope, 0)).real
    return q / (q.std() + 1e-9)


def arr(c, w, h): return np.broadcast_to(np.array(c, np.float32), (h, w, 3)).copy()
def im(a): return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
def hexc(c): return ((c >> 16) / 255, (c >> 8 & 255) / 255, (c & 255) / 255)


def edges(a, k, worn=(0.85, 0.85, 0.82), amount=0.5, dirt=0.35, r=3.5):
    """worn paint at the edges of a face, grime in its lower corners"""
    h, w = a.shape[:2]; y, x = np.mgrid[0:h, 0:w]; d = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)); n = noise(w, h, k + 'e', 4, 80, 0.7)
    m = np.clip(1.2 - d / r + n * 0.5, 0, 1) * (n > 0.25 + d * 0.12); a = a * (1 - (m * amount)[..., None]) + np.array(worn) * (m * amount)[..., None]
    g = np.clip(y / h * 1.5 - 0.8 + n * 0.16, 0, 1) * dirt + np.clip(1 - d / (r * 3), 0, 1) * dirt * 0.5
    return a * (1 - np.clip(g, 0, 0.8))[..., None]


def wood(w, h, k, base, boards=1, dark=0.5):
    a = arr(base, w, h); y = np.arange(h)[:, None]; x = np.arange(w)[None, :]
    g = noise(w, h, k, 1, 90, 0.5, ax=7.0) * 0.07 + np.sin(y * 0.35 + noise(w, h, k + 'r', 1, 5, 1, ax=3) * 2.2) * 0.035
    a *= (1 + g)[..., None]
    if boards > 1:
        b = (y * boards // h); a *= (1 + (np.sin(b * 12.9) * 0.1))[..., None] * np.ones((1, w, 1)); a *= np.where((y * boards % h) < boards * 1.6, dark, 1)[..., None]
    return a


def metal(w, h, k, base, scratch=0.25):
    a = arr(base, w, h) * (1 + noise(w, h, k, 1, 12, 1.0) * 0.03 + noise(w, h, k + 'f', 20, 90, 0.2) * 0.012)[..., None]
    i = im(a); d = ImageDraw.Draw(i, 'RGBA'); R = rng(k + 's')
    for _ in range(int(w * h / 420 * scratch * 4)):
        x, y = R.random() * w, R.random() * h; l = 3 + R.random() * 12; t = R.normal() * 0.5; c = 255 if R.random() < 0.6 else 20
        d.line((x, y, x + np.cos(t) * l, y + np.sin(t) * l), fill=(c, c, c, int(20 + R.random() * 50)))
    return np.asarray(i, np.float32) / 255


def text(d, box, s, fill, n=None, bold='ExtraBold', stroke=0, sf=None, angle=0, im_=None):
    """as big as fits in the box"""
    x0, y0, x1, y1 = box; n = n or (y1 - y0)
    while n > 6:
        f = font(n, bold); b = d.textbbox((0, 0), s, font=f, stroke_width=stroke)
        if b[2] - b[0] <= x1 - x0 and b[3] - b[1] <= (y1 - y0) * 1.05: break
        n *= 0.93
    d.text(((x0 + x1 - b[2] - b[0]) / 2, (y0 + y1 - b[3] - b[1]) / 2), s, font=f, fill=fill, stroke_width=stroke, stroke_fill=sf)


NAMES = 'KORNO ZESTA ARVO FRUVIA CRUNKO MELLO PIKO VENTA SOLARE BRIMSO NORIMO TARO DELPHO ROSKA LUMI GRANO FIZZLE KIVA ODINO PALMO SUNDI MARO TIKKO VERDE'.split()
WHAT = ['corn flakes', 'crispy rice', 'tea biscuits', 'salted', 'paprika', 'choco loops', 'honey oats', 'crackers', 'noodles', 'tomato', 'sweet corn', 'green peas', 'beans', 'coffee', 'washing', 'lemon', 'orange', 'mild', 'classic', 'extra']
PAL = [(0xd6262b, 0xffd23a, 0xffffff), (0x1f56b0, 0xffffff, 0xffc928), (0xf3b61f, 0xb5201f, 0xffffff), (0x2c8f46, 0xf7f3d2, 0xffdc3c), (0xf2f0e8, 0xc4272c, 0x28529b), (0x5b2b82, 0xffd23a, 0xffffff), (0xe8742a, 0xffffff, 0x3c1d10), (0x12968f, 0xffffff, 0xf7e04b), (0x3b2418, 0xe9b44c, 0xffffff), (0x17202e, 0x69c6ef, 0xffffff), (0xee5d8b, 0xffffff, 0xfff3a8), (0x86b93a, 0x1d4a1f, 0xffffff)]


def food(d, x, y, r, k):
    """a bowl, a fruit, biscuits: something to show on a packet"""
    q = k % 5
    if q == 0:
        d.ellipse((x - r, y - r * 0.3, x + r, y + r * 0.9), fill=(245, 245, 240)); d.ellipse((x - r, y - r * 0.55, x + r, y + r * 0.35), fill=(225, 225, 220))
        R = rng('f' + str(k))
        for _ in range(26): a, b = R.random() * 6.28, R.random() ** 0.5; px, py = x + np.cos(a) * b * r * 0.8, y - r * 0.1 + np.sin(a) * b * r * 0.32; d.ellipse((px - r * 0.14, py - r * 0.1, px + r * 0.14, py + r * 0.1), fill=(int(200 + R.random() * 40), int(140 + R.random() * 40), 50))
    elif q == 1:
        for dx, c in ((-0.45, (232, 96, 28)), (0.45, (240, 120, 30)), (0, (250, 150, 40))): d.ellipse((x + dx * r - r * 0.6, y - r * 0.6, x + dx * r + r * 0.6, y + r * 0.6), fill=c); d.ellipse((x + dx * r - r * 0.4, y - r * 0.45, x + dx * r, y - r * 0.15), fill=(255, 190, 110))
    elif q == 2:
        for dx, dy in ((-0.4, 0.2), (0.35, 0.25), (0, -0.25)): d.ellipse((x + dx * r - r * 0.55, y + dy * r - r * 0.5, x + dx * r + r * 0.55, y + dy * r + r * 0.5), fill=(196, 138, 70), outline=(140, 88, 38), width=max(1, int(r * 0.08)))
    elif q == 3:
        for a in range(7): t = a * 0.9; d.polygon([(x + np.cos(t) * r * 0.9, y + np.sin(t) * r * 0.55), (x + np.cos(t + 0.9) * r * 0.5, y + np.sin(t + 0.9) * r * 0.6), (x + np.cos(t + 2) * r * 0.3, y + np.sin(t + 2) * r * 0.3)], fill=(245, 196 - a * 6, 70))
    else:
        d.ellipse((x - r * 0.7, y - r * 0.7, x + r * 0.7, y + r * 0.7), fill=(206, 40, 34)); d.polygon([(x, y - r * 0.55), (x + r * 0.5, y - r * 0.95), (x + r * 0.15, y - r * 0.5), (x - r * 0.45, y - r * 0.9)], fill=(60, 140, 50)); d.ellipse((x - r * 0.45, y - r * 0.45, x - r * 0.1, y - r * 0.1), fill=(240, 130, 120))


def rgb(c): return (c >> 16, c >> 8 & 255, c & 255)


def packet(w, h, k, bag=False):
    S = 4; W, H = w * S, h * S; c0, c1, c2 = [rgb(c) for c in PAL[(k * 5 + k // 7) % len(PAL)]]; i = Image.new('RGB', (W, H), c0); d = ImageDraw.Draw(i); q = k % 4
    if q == 0: d.ellipse((-W * 0.3, H * 0.42, W * 1.3, H * 1.3), fill=c1)
    elif q == 1: d.polygon([(0, H * 0.55), (W, H * 0.38), (W, H), (0, H)], fill=c2)
    elif q == 2:
        for a in range(-9, 10): d.polygon([(W / 2, H * 0.62), (W / 2 + np.cos(a * 0.33) * W * 2, H * 0.62 + np.sin(a * 0.33) * W * 2), (W / 2 + np.cos(a * 0.33 + 0.16) * W * 2, H * 0.62 + np.sin(a * 0.33 + 0.16) * W * 2)], fill=tuple(int(c * 0.86) for c in c0))
    else: d.rectangle((0, H * 0.5, W, H * 0.88), fill=c1)
    food(d, W / 2, H * 0.67, W * 0.33, k); text(d, (W * 0.06, H * 0.08, W * 0.94, H * 0.3), NAMES[k % len(NAMES)], c2 if q != 3 else c1, stroke=max(2, W // 70), sf=tuple(int(c * 0.45) for c in c0))
    text(d, (W * 0.14, H * 0.31, W * 0.86, H * 0.4), WHAT[(k * 3) % len(WHAT)], (255, 255, 255), bold='SemiBold'); d.rectangle((W * 0.06, H * 0.92, W * 0.3, H * 0.97), fill=(250, 250, 250))
    for b in range(9): d.rectangle((W * (0.07 + b * 0.025), H * 0.925, W * (0.07 + b * 0.025 + 0.012), H * 0.965), fill=(20, 20, 20))
    a = np.asarray(i.resize((w, h), Image.LANCZOS), np.float32) / 255
    if bag:  # (a crinkled bag, welded at its ends)
        y, x = np.mgrid[0:h, 0:w]; a = a * (0.86 + 0.16 * np.sin(x / w * 3.14) + noise(w, h, f'b{k}', 2, 14, 0.8) * 0.055)[..., None]; a[:3] = a[-3:] = np.array([0.75, 0.75, 0.75]); a = np.clip(a + np.clip(noise(w, h, f'c{k}', 3, 20, 0.6, ay=0.5) - 1.2, 0, 1)[..., None] * 0.35, 0, 1)
    else: a = edges(a, f'p{k}', (1, 1, 1), 0.25, 0.12, 1.4)
    return a


def label(w, h, k, tin=True):
    """a label that goes round a tin or a bottle"""
    S = 4; W, H = w * S, h * S; c0, c1, c2 = [rgb(c) for c in PAL[(k * 7 + 3) % len(PAL)]]; i = Image.new('RGB', (W, H), c0); d = ImageDraw.Draw(i)
    d.rectangle((0, 0, W, H * 0.1), fill=c1); d.rectangle((0, H * 0.9, W, H), fill=c1)
    for x in (W * 0.25, W * 0.75): food(d, x, H * 0.7, H * 0.17, k); text(d, (x - W * 0.2, H * 0.16, x + W * 0.2, H * 0.46), NAMES[(k * 5 + 2) % len(NAMES)], c2, stroke=2, sf=tuple(int(c * 0.4) for c in c0))
    a = np.asarray(i.resize((w, h), Image.LANCZOS), np.float32) / 255
    if tin: a[:3] = a[-3:] = 0.62
    return a


def poster(w, h, k):
    S = 3; W, H = w * S, h * S; R = rng(f'poster{k}'); y, x = np.mgrid[0:H, 0:W].astype(np.float32) / H
    if k == 0:    # mountains at sunset: VISIT
        a = np.stack([0.95 - y * 0.25, 0.62 - y * 0.3 + (y < 0.3) * 0.02, 0.38 + y * 0.25], -1)
        for j, c in enumerate([(0.55, 0.36, 0.45), (0.32, 0.25, 0.38), (0.12, 0.13, 0.22)]): a = np.where((y > 0.45 + j * 0.14 + np.interp(x[0], np.linspace(0, W / H, 9), R.random(9) * 0.18)[None, :])[..., None], np.array(c), a)
        i = im(a); d = ImageDraw.Draw(i); d.ellipse((W * 0.58, H * 0.2, W * 0.8, H * 0.2 + W * 0.22), fill=(255, 238, 190)); text(d, (W * 0.1, H * 0.05, W * 0.9, H * 0.16), 'DISCOVER', (255, 255, 255)); text(d, (W * 0.1, H * 0.84, W * 0.9, H * 0.95), 'THE NORTH', (255, 230, 180))
    elif k == 1:  # a drink
        i = Image.new('RGB', (W, H), (196, 30, 36)); d = ImageDraw.Draw(i); d.ellipse((-W * 0.2, H * 0.3, W * 1.2, H * 1.2), fill=(232, 60, 44))
        d.polygon([(W * 0.34, H * 0.36), (W * 0.66, H * 0.36), (W * 0.61, H * 0.84), (W * 0.39, H * 0.84)], fill=(66, 24, 14)); d.rectangle((W * 0.34, H * 0.34, W * 0.66, H * 0.4), fill=(245, 236, 220))
        for _ in range(30): bx, by = W * (0.4 + R.random() * 0.2), H * (0.42 + R.random() * 0.38); d.ellipse((bx, by, bx + 7, by + 7), fill=(150, 80, 50))
        d.line((W * 0.58, H * 0.38, W * 0.68, H * 0.22), fill=(250, 250, 250), width=10); text(d, (W * 0.08, H * 0.06, W * 0.92, H * 0.2), 'FIZZLE', (255, 255, 255)); text(d, (W * 0.15, H * 0.88, W * 0.85, H * 0.95), 'ICE COLD', (255, 220, 90))
    elif k == 2:  # a burger
        i = Image.new('RGB', (W, H), (250, 196, 40)); d = ImageDraw.Draw(i); cx, cy, r = W / 2, H * 0.55, W * 0.36
        d.pieslice((cx - r, cy - r, cx + r, cy + r * 0.7), 180, 360, fill=(206, 130, 52)); d.rectangle((cx - r * 1.04, cy - r * 0.16, cx + r * 1.04, cy), fill=(90, 160, 60)); d.rectangle((cx - r, cy, cx + r, cy + r * 0.22), fill=(96, 50, 28)); d.polygon([(cx - r, cy), (cx + r, cy), (cx + r * 0.5, cy + r * 0.25), (cx, cy + r * 0.05), (cx - r * 0.6, cy + r * 0.28)], fill=(250, 180, 40)); d.rounded_rectangle((cx - r, cy + r * 0.22, cx + r, cy + r * 0.52), r * 0.15, fill=(196, 120, 46))
        for _ in range(16): a, b = R.random() * 2.4 + 3.5, R.random() * 0.7 + 0.15; px, py = cx + np.cos(a) * r * b, cy - r * 0.15 + np.sin(a) * r * b * 0.75; d.ellipse((px, py, px + 9, py + 5), fill=(250, 232, 190))
        text(d, (W * 0.06, H * 0.05, W * 0.94, H * 0.22), 'BIG ODINO', (170, 24, 24)); text(d, (W * 0.1, H * 0.84, W * 0.9, H * 0.95), 'ONLY 4.50', (40, 24, 16))
    elif k == 3:  # first aid
        i = Image.new('RGB', (W, H), (244, 244, 238)); d = ImageDraw.Draw(i); d.rectangle((0, 0, W, H * 0.16), fill=(24, 120, 70)); text(d, (W * 0.06, H * 0.03, W * 0.94, H * 0.13), 'FIRST AID', (255, 255, 255)); d.rectangle((W * 0.4, H * 0.22, W * 0.6, H * 0.5), fill=(24, 140, 80)); d.rectangle((W * 0.5 - H * 0.14, H * 0.36 - W * 0.1, W * 0.5 + H * 0.14, H * 0.36 + W * 0.1), fill=(24, 140, 80))
        for l in range(9): d.rectangle((W * 0.1, H * (0.57 + l * 0.042), W * (0.55 + R.random() * 0.35), H * (0.57 + l * 0.042) + 7), fill=(70, 74, 78))
    elif k == 4:  # a map of the metro
        i = Image.new('RGB', (W, H), (236, 238, 236)); d = ImageDraw.Draw(i); d.rectangle((0, 0, W, H * 0.09), fill=(30, 62, 120)); text(d, (W * 0.05, H * 0.01, W * 0.95, H * 0.08), 'METRO', (255, 255, 255))
        for l, c in enumerate([(210, 40, 40), (40, 110, 190), (50, 150, 70), (236, 170, 30), (130, 60, 150)]):
            p = [(W * R.random(), H * (0.14 + R.random() * 0.8)) for _ in range(5)]; q = [p[0]]
            for a, b in zip(p, p[1:]): m = min(abs(b[0] - a[0]), abs(b[1] - a[1])); q += [(a[0] + np.sign(b[0] - a[0]) * m, a[1] + np.sign(b[1] - a[1]) * m), b]
            d.line(q, fill=c, width=12, joint='curve')
            for s in q: d.ellipse((s[0] - 12, s[1] - 12, s[0] + 12, s[1] + 12), fill=(255, 255, 255), outline=(30, 30, 30), width=4)
    elif k == 5:  # a film
        a = np.stack([0.04 + 0.5 * np.exp(-((y - 0.55) * 4) ** 2), 0.07 + 0.25 * np.exp(-((y - 0.55) * 4) ** 2), 0.13 + 0.1 * y], -1); i = im(a); d = ImageDraw.Draw(i)
        for j in range(12): bx = W * j / 12; d.rectangle((bx, H * (0.5 - R.random() * 0.2), bx + W / 13, H * 0.72), fill=(10, 12, 20))
        d.ellipse((W * 0.44, H * 0.44, W * 0.56, H * 0.44 + W * 0.12), fill=(8, 8, 12)); d.polygon([(W * 0.4, H * 0.72), (W * 0.45, H * 0.53), (W * 0.55, H * 0.53), (W * 0.6, H * 0.72)], fill=(8, 8, 12)); text(d, (W * 0.05, H * 0.76, W * 0.95, H * 0.88), 'LAST SIGNAL', (238, 220, 200)); text(d, (W * 0.2, H * 0.9, W * 0.8, H * 0.94), 'IN CINEMAS NOW', (200, 150, 110), bold='SemiBold')
    elif k == 6:  # a notice board's papers
        a = arr((0.62, 0.46, 0.3), W, H) * (1 + noise(W, H, 'cork', 20, 200, 0.1) * 0.08)[..., None]; i = im(a); d = ImageDraw.Draw(i)
        for _ in range(11):
            px, py, pw = W * R.random() * 0.72, H * R.random() * 0.78, W * (0.18 + R.random() * 0.14); ph = pw * 1.35; c = [(250, 250, 246), (250, 240, 150), (180, 222, 240), (246, 190, 190)][R.integers(4) if R.random() < 0.5 else 0]
            d.rectangle((px + 4, py + 5, px + pw + 4, py + ph + 5), fill=(90, 62, 40)); d.rectangle((px, py, px + pw, py + ph), fill=c); d.ellipse((px + pw / 2 - 6, py + 4, px + pw / 2 + 6, py + 16), fill=(200, 30, 30))
            for l in range(7): d.rectangle((px + pw * 0.1, py + ph * (0.2 + l * 0.1), px + pw * (0.5 + R.random() * 0.4), py + ph * (0.2 + l * 0.1) + 4), fill=(110, 110, 116))
    else:         # a picture of the sea
        a = np.where((y < 0.45)[..., None], np.stack([0.55 + y * 0.6, 0.72 + y * 0.4, 0.86 + y * 0.1], -1), np.stack([0.1 + 0 * y, 0.34 + 0.1 * np.sin(y * 260 + np.sin(x * 20)), 0.46 + 0.1 * np.sin(y * 200 + np.sin(x * 14) * 2)], -1)); i = im(a); d = ImageDraw.Draw(i)
        d.polygon([(W * 0.45, H * 0.5), (W * 0.47, H * 0.2), (W * 0.68, H * 0.49)], fill=(250, 250, 244)); d.polygon([(W * 0.34, H * 0.52), (W * 0.72, H * 0.52), (W * 0.64, H * 0.58), (W * 0.4, H * 0.58)], fill=(120, 40, 30))
    a = np.asarray(i.resize((w, h), Image.LANCZOS), np.float32) / 255
    return a * (1 + noise(w, h, f'po{k}', 1, 8, 1) * 0.02)[..., None]


def menu(w, h):
    S = 3; W, H = w * S, h * S; i = Image.new('RGB', (W, H), (24, 26, 28)); d = ImageDraw.Draw(i); R = rng('menu')
    for c, t in enumerate(['BREAKFAST', 'GRILL', 'DRINKS']):
        x0 = W * (0.02 + c * 0.327); x1 = x0 + W * 0.305; d.rectangle((x0, H * 0.05, x1, H * 0.95), fill=[(200, 44, 36), (240, 234, 220), (24, 84, 96)][c]); f = [(255, 255, 255), (40, 30, 24), (255, 255, 255)][c]
        text(d, (x0 + 8, H * 0.08, x1 - 8, H * 0.24), t, [(255, 220, 90), (190, 40, 30), (255, 220, 90)][c])
        for l, s in enumerate([['Eggs & toast', 'Pancakes', 'Omelette', 'Porridge', 'Full plate'], ['Burger', 'Hot dog', 'Ribs', 'Chicken', 'Steak'], ['Coffee', 'Tea', 'Cola', 'Lemonade', 'Shake']][c]):
            y = H * (0.3 + l * 0.125); d.text((x0 + 12, y), s, font=font(H * 0.085, 'SemiBold'), fill=f); d.text((x1 - W * 0.07, y), f'{2 + R.integers(9)}.{R.integers(10)}0', font=font(H * 0.085, 'Bold'), fill=f)
    return np.asarray(i.resize((w, h), Image.LANCZOS), np.float32) / 255


def screen(w, h, k):
    S = 3; W, H = w * S, h * S; i = Image.new('RGB', (W, H), [(14, 44, 92), (18, 20, 24)][k]); d = ImageDraw.Draw(i); R = rng(f'scr{k}')
    if k == 0:
        d.rectangle((0, 0, W, H * 0.15), fill=(20, 70, 140)); text(d, (W * 0.02, H * 0.02, W * 0.5, H * 0.13), 'DEPARTURES', (255, 255, 255))
        for l in range(8):
            y = H * (0.19 + l * 0.098); d.text((W * 0.03, y), f'{8 + l}:{R.integers(6)}{R.integers(10)}', font=font(H * 0.075, 'Bold'), fill=(255, 220, 90)); d.text((W * 0.2, y), ['Norrvik', 'Port Salen', 'Ostwall', 'Kestrel', 'Marvik', 'Talsund', 'Brennow', 'Saraya'][l], font=font(H * 0.075, 'SemiBold'), fill=(235, 242, 250)); d.text((W * 0.76, y), ['CLOSED', 'DELAYED', 'CANCELED'][R.integers(3)], font=font(H * 0.07, 'Bold'), fill=(250, 110, 90))
    else:
        a = arr((0.2, 0.25, 0.3), W, H); i = im(a); d = ImageDraw.Draw(i); d.rectangle((0, 0, W, H * 0.55), fill=(122, 138, 150)); d.polygon([(0, H * 0.55), (W * 0.3, H * 0.25), (W * 0.6, H * 0.5), (W, H * 0.3), (W, H), (0, H)], fill=(60, 64, 58)); d.ellipse((W * 0.5, H * 0.12, W * 0.68, H * 0.45), fill=(70, 66, 62)); d.ellipse((W * 0.56, H * 0.2, W * 0.78, H * 0.5), fill=(88, 82, 76)); d.rectangle((0, H * 0.74, W, H * 0.9), fill=(190, 24, 28)); text(d, (W * 0.03, H * 0.75, W * 0.97, H * 0.89), 'BREAKING: CITY EVACUATED', (255, 255, 255)); d.rectangle((0, H * 0.9, W, H), fill=(240, 240, 240)); text(d, (W * 0.03, H * 0.91, W * 0.8, H * 0.99), 'stay away from windows - channel 6 news', (20, 20, 20), bold='SemiBold')
    a = np.asarray(i.resize((w, h), Image.LANCZOS), np.float32) / 255
    return a * (0.93 + 0.07 * (np.arange(h) % 2))[:, None, None]


def vendfront(w, h):
    """a snack machine's front: its lit window with the goods in rows, the keypad, the flap"""
    a = metal(w, h, 'vend', hexc(0xb3232a), 0.3); i = im(a); d = ImageDraw.Draw(i); x0, y0, x1, y1 = int(w * 0.05), int(h * 0.1), int(w * 0.74), int(h * 0.76); d.rectangle((x0, y0, x1, y1), fill=(232, 238, 240)); rows, cols = 5, 5; cw, ch = (x1 - x0) / cols, (y1 - y0) / rows
    for r in range(rows):
        for c in range(cols): p = im(packet(int(cw * 0.74), int(ch * 0.7), r * 7 + c * 3 + 2, r % 2 == 0)); i.paste(p, (int(x0 + c * cw + cw * 0.13), int(y0 + r * ch + ch * 0.14)))
        d.rectangle((x0, y0 + (r + 1) * ch - ch * 0.13, x1, y0 + (r + 1) * ch - 1), fill=(70, 74, 78))
        for c in range(cols): d.rectangle((x0 + c * cw + cw * 0.3, y0 + (r + 1) * ch - ch * 0.11, x0 + c * cw + cw * 0.7, y0 + (r + 1) * ch - ch * 0.03), fill=(250, 220, 60))
    text(d, (w * 0.05, h * 0.015, w * 0.95, h * 0.09), 'SNACKS', (255, 236, 200)); d.rectangle((w * 0.8, h * 0.28, w * 0.95, h * 0.46), fill=(24, 26, 30)); d.rectangle((w * 0.82, h * 0.29, w * 0.93, h * 0.33), fill=(80, 200, 120))
    for r in range(4):
        for c in range(3): d.rectangle((w * (0.82 + c * 0.04), h * (0.345 + r * 0.027), w * (0.82 + c * 0.04 + 0.03), h * (0.345 + r * 0.027 + 0.018)), fill=(190, 194, 198))
    d.rectangle((w * 0.82, h * 0.5, w * 0.93, h * 0.52), fill=(10, 10, 10)); d.rectangle((w * 0.12, h * 0.82, w * 0.66, h * 0.93), fill=(22, 22, 24)); text(d, (w * 0.25, h * 0.85, w * 0.53, h * 0.9), 'PUSH', (170, 170, 170))
    return np.asarray(i, np.float32) / 255


def rug(w, h, k):
    c = [[0x7a2420, 0xd9b979, 0x24324e], [0x2f4a5c, 0xd8d2c0, 0xa9553a], [0x54603e, 0xe2d6b6, 0x7a3a2a]][k]; a = arr(hexc(c[0]), w, h); y, x = np.mgrid[0:h, 0:w]; dx, dy = np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y); d = np.minimum(dx, dy)
    for lo, hi, q in ((6, 9, 1), (12, 22, 2), (22, 25, 1)): a[(d >= lo) & (d < hi)] = hexc(c[q])
    a[(d >= 13) & (d < 21) & (((x + y) // 5) % 3 == 0)] = hexc(c[1]); u, v = np.abs(x - w / 2), np.abs(y - h / 2); r = u * 0.62 + v
    for lo, hi, q in ((0, 8, 1), (8, 20, 2), (20, 24, 1), (36, 39, 1)): a[(d > 27) & (r >= lo) & (r < hi)] = hexc(c[q])
    a[(d > 30) & (r > 44) & ((u // 9 + v // 9) % 4 == 0)] = hexc(c[1]); a[:, :3] = a[:, -3:] = hexc(0xd8ccb0)
    return a * (0.86 + noise(w, h, f'rug{k}', 30, 200, 0) * 0.07 + noise(w, h, f'rg{k}', 1, 6, 1) * 0.05)[..., None]


def leather(w, h, k, base, tufts=4):
    y, x = np.mgrid[0:h, 0:w]; s = np.abs(np.sin(x / w * np.pi * tufts)) ** 0.35; a = arr(base, w, h) * (0.62 + 0.42 * s + noise(w, h, k, 1, 10, 1) * 0.04 + noise(w, h, k + 'g', 25, 90, 0.2) * 0.03)[..., None]
    a += np.exp(-((y / h - 0.16) * 9) ** 2)[..., None] * 0.1 * s[..., None]; return edges(a, k, (0.9, 0.8, 0.7), 0.15, 0.25, 2.5)


def cloth(w, h, k, base, folds=7, check=None):
    y, x = np.mgrid[0:h, 0:w]; a = arr(base, w, h)
    if check is not None: m = ((x // 14) % 2 + (y // 14) % 2)[..., None] / 2; a = a * (1 - m) + np.array(check) * m
    f = np.sin(x / w * np.pi * 2 * folds + noise(w, h, k, 1, 3, 1, ay=3) * 0.7); return a * (0.8 + 0.2 * f + noise(w, h, k + 'w', 40, 200, 0) * 0.03)[..., None]


def tiles():
    """every tile: name -> picture (numpy, 0..1, top row first)"""
    T = {}
    for k in range(20): T[f'box{k}'] = packet(56, 80, k)
    for k in range(10): T[f'bag{k}'] = packet(64, 84, k + 30, True)
    for k in range(10): T[f'tin{k}'] = label(96, 52, k)
    for k in range(7): T[f'bottle{k}'] = label(96, 44, k + 11, False)
    for k in range(8): T[f'poster{k}'] = poster(150, 214, k)
    T['menu'] = menu(360, 130); T['screen0'] = screen(216, 126, 0); T['screen1'] = screen(216, 126, 1); T['vend'] = vendfront(190, 380)
    i = Image.new('RGB', (480, 288), (232, 236, 240)); d = ImageDraw.Draw(i); d.rectangle((0, 0, 480, 30), fill=(36, 70, 120)); d.rectangle((0, 30, 90, 288), fill=(60, 66, 74)); R = rng('site')
    for r in range(9): d.rectangle((104, 44 + r * 26, 104 + 120 + R.integers(220), 54 + r * 26), fill=[(90, 96, 104), (60, 130, 90), (176, 60, 50)][int(R.integers(3))]); d.rectangle((8, 44 + r * 26, 78, 52 + r * 26), fill=(120, 128, 138))
    T['site'] = np.asarray(i.resize((160, 96), Image.LANCZOS), np.float32) / 255; i = Image.new('RGB', (420, 140), (20, 21, 23)); d = ImageDraw.Draw(i)
    for r in range(5):
        for c in range(18): d.rounded_rectangle((8 + c * 22.5, 8 + r * 25, 27 + c * 22.5, 29 + r * 25), 3, fill=(52, 54, 58))
    T['keys'] = np.asarray(i.resize((105, 35), Image.LANCZOS), np.float32) / 255
    i = Image.new('RGB', (480, 480), (238, 236, 228)); d = ImageDraw.Draw(i)
    for h in range(60): a = h * np.pi / 30; r0 = 196 if h % 5 else 176; d.line((240 + np.sin(a) * r0, 240 - np.cos(a) * r0, 240 + np.sin(a) * 214, 240 - np.cos(a) * 214), fill=(30, 30, 32), width=4 if h % 5 else 11)
    for a, r, w, c in ((5.35, 120, 15, (24, 24, 26)), (1.05, 178, 10, (24, 24, 26)), (3.5, 196, 4, (190, 30, 26))): d.line((240 - np.sin(a) * 26, 240 + np.cos(a) * 26, 240 + np.sin(a) * r, 240 - np.cos(a) * r), fill=c, width=w)
    d.ellipse((228, 228, 252, 252), fill=(24, 24, 26)); T['dial'] = np.asarray(i.resize((84, 84), Image.LANCZOS), np.float32) / 255
    for k in range(3): T[f'rug{k}'] = rug(232, 156, k)
    T['oak'] = edges(wood(160, 96, 'oak', hexc(0xa57a4d)), 'oak', (0.8, 0.65, 0.45), 0.3, 0.25); T['walnut'] = edges(wood(160, 96, 'walnut', hexc(0x5d3d28)), 'wal', (0.6, 0.45, 0.3), 0.4, 0.25); T['pine'] = edges(wood(160, 96, 'pine', hexc(0xc29a62), 4), 'pine', (0.9, 0.78, 0.55), 0.2, 0.3)
    T['white'] = edges(metal(128, 96, 'white', (0.84, 0.83, 0.79), 0.3), 'white', (0.45, 0.42, 0.38), 0.35, 0.28); T['steel'] = edges(metal(128, 96, 'steel', (0.56, 0.57, 0.58), 0.8), 'steel', (0.8, 0.8, 0.8), 0.4, 0.25); T['grey'] = edges(metal(128, 96, 'grey', hexc(0x8d9390), 0.4), 'grey', (0.35, 0.3, 0.26), 0.5, 0.35)
    T['green'] = edges(metal(128, 96, 'green', hexc(0x2f6650), 0.4), 'green', (0.7, 0.7, 0.66), 0.5, 0.3); T['red'] = edges(metal(128, 96, 'red', hexc(0xa32a26), 0.4), 'red', (0.75, 0.7, 0.66), 0.45, 0.3); T['blue'] = edges(metal(128, 96, 'blue', hexc(0x2c5f9e), 0.5), 'blue', (0.6, 0.7, 0.82), 0.3, 0.25); T['black'] = edges(metal(96, 64, 'black', hexc(0x26282b), 0.5), 'black', (0.45, 0.45, 0.46), 0.5, 0.1)
    T['formica'] = edges(arr(hexc(0xd9d3c4), 128, 96) * (1 + noise(128, 96, 'form', 20, 90, 0) * 0.05)[..., None], 'form', (0.6, 0.6, 0.6), 0.3, 0.1); T['leather'] = leather(150, 90, 'lea', hexc(0x8e231f), 5); T['brown'] = leather(150, 90, 'bro', hexc(0x5a3a26), 4)
    T['curtain'] = cloth(110, 150, 'cur', hexc(0xb7a98c)); T['blanket'] = cloth(150, 120, 'bla', hexc(0x3d5a78), 3, hexc(0xc9c2ac)); T['sheet'] = cloth(110, 90, 'she', (0.86, 0.85, 0.82), 3)
    for n, c in (('door0', 0x6a4630), ('door1', 0xd5d0c4), ('door2', 0x41604f)):
        S = 3; W, H = 104, 208; i = im(np.repeat(np.repeat(edges(wood(W, H, n, hexc(c)) if n == 'door0' else metal(W, H, n, hexc(c), 0.35), n, (0.7, 0.62, 0.5), 0.4, 0.3), S, 0), S, 1)); d = ImageDraw.Draw(i, 'RGBA')
        for y0, y1 in ((0.07, 0.36), (0.42, 0.9)):
            for g, al in ((0, 120), (5, 60)): d.rectangle((W * S * 0.15 + g, H * S * y0 + g, W * S * 0.85 - g, H * S * y1 - g), outline=(0, 0, 0, al), width=5)
            d.line((W * S * 0.15 + 10, H * S * y1 - 10, W * S * 0.85 - 10, H * S * y1 - 10), fill=(255, 255, 255, 60), width=4)
        T[n] = np.asarray(i.resize((W, H), Image.LANCZOS), np.float32) / 255
    T['card'] = edges(arr(hexc(0xb08a5c), 110, 84) * (1 + noise(110, 84, 'card', 1, 60, 0.4, ay=5) * 0.04)[..., None], 'card', (0.85, 0.72, 0.52), 0.3, 0.2); T['card'][38:44] *= 1.14
    g = np.full((64, 64, 3), 0.97, np.float32); g[:3] = g[-3:] = 0.6; g[:, :3] = g[:, -3:] = 0.6; T['panel'] = g; T['lit'] = np.full((8, 8, 3), 1.0, np.float32); T['dark'] = np.full((8, 8, 3), 0.05, np.float32); T['glass'] = im_(np.array([0.1, 0.13, 0.15]), 64, 64)
    return T


def im_(c, w, h): y, x = np.mgrid[0:h, 0:w]; return np.broadcast_to(c, (h, w, 3)) * (1 + 0.9 * (((x + y) % 64) < 18))[..., None]


if __name__ == '__main__':
    T = tiles(); import sys; W = 1500; o = Image.new('RGB', (W, 1200)); x = y = r = 0
    for n, a in sorted(T.items(), key=lambda q: -q[1].shape[0]):
        h, w = a.shape[:2]
        if x + w > W: x = 0; y += r + 3; r = 0
        o.paste(im(a), (x, y)); x += w + 3; r = max(r, h)
    o.crop((0, 0, W, y + r)).save(sys.argv[1]); print(len(T), sum(a.shape[0] * a.shape[1] for a in T.values()) / 2048 ** 2, y + r)
