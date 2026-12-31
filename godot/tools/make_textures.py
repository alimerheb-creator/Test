"""Draws the scenery's textures (all original, made from noise and strokes): python tools/make_textures.py textures
Ground layers are tileable, neutral in colour (the map's own ground colours tint them) and keep their height in alpha;
leaves, needles, grass and palm fronds have a transparent background."""
import math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.spatial import cKDTree

OUT = sys.argv[1]
WANT = sys.argv[2:]
S = 1024


def rng(seed):
    return np.random.default_rng(seed)


def noise(seed, beta, lo=1, hi=400, n=S, stretch=(1, 1)):
    """Tileable noise, 0 to 1: random waves from lo to hi per tile, weaker the finer they are."""
    f = np.fft.fft2(rng(seed).standard_normal((n, n)))
    y = np.fft.fftfreq(n)[:, None] * n * stretch[1]
    x = np.fft.fftfreq(n)[None, :] * n * stretch[0]
    r = np.hypot(x, y)
    r[0, 0] = 1
    a = np.where((r >= lo) & (r <= hi), r ** -beta, 0)
    a[0, 0] = 0
    v = np.real(np.fft.ifft2(f * a))
    v = v / v.std()
    return np.clip(v * 0.18 + 0.5, 0, 1)


def normal(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    l = np.sqrt(dx * dx + dy * dy + 1)
    return np.stack([-dx / l * 0.5 + 0.5, -dy / l * 0.5 + 0.5, 1 / l * 0.5 + 0.5], -1)


def save(name, rgb, a=None):
    v = rgb if a is None else np.concatenate([rgb, a[..., None]], -1)
    Image.fromarray((np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{OUT}/{name}.png")


def layer(name, rgb, h, strength):
    """A ground layer: its colour brought to a middle grey on average, its height, and its normals."""
    rgb = rgb / rgb.mean((0, 1), keepdims=True) * 0.5
    save(name, rgb, h)
    save(name + "_n", normal(h, strength))


def tint(v, a, b):
    return np.array(a) * (1 - v[..., None]) + np.array(b) * v[..., None]


def grass():
    g = rng(3)
    col = Image.new("RGB", (S, S), (70, 60, 42))
    hgt = Image.new("L", (S, S), 20)
    dc, dh = ImageDraw.Draw(col), ImageDraw.Draw(hgt)
    n = 26000
    for i in range(n):
        k = i / n
        x, y = g.random(2) * S
        a = g.random() * math.tau
        l = g.uniform(14, 40)
        bend = g.uniform(-0.6, 0.6)
        p = [(x, y), (x + math.cos(a) * l * 0.5, y + math.sin(a) * l * 0.5),
             (x + math.cos(a + bend) * l, y + math.sin(a + bend) * l)]
        dry = g.random() < 0.28
        b = (0.45 + 0.55 * k) * g.uniform(0.8, 1.15)
        c = (165, 150, 96) if dry else (112, 128, 62)
        c = tuple(int(min(255, v * b)) for v in c)
        w = int(g.integers(2, 5))
        for ox in (-S, 0, S):
            for oy in (-S, 0, S):
                if -50 < x + ox < S + 50 and -50 < y + oy < S + 50:
                    q = [(px + ox, py + oy) for px, py in p]
                    dc.line(q, fill=c, width=w)
                    dh.line(q, fill=int(40 + 200 * k), width=w)
    rgb = np.asarray(col) / 255.0
    h = np.asarray(hgt.filter(ImageFilter.GaussianBlur(1.2))) / 255.0
    big = noise(5, 1.2, 2, 14)
    layer("grass", rgb * (0.75 + 0.5 * big)[..., None], h * 0.8 + 0.2 * big, 2.2)


def pebbles(h, rgb, n, r0, r1, seed, c0, c1):
    g = rng(seed)
    yy, xx = np.mgrid[0:S, 0:S]
    for _ in range(n):
        x, y = g.random(2) * S
        r = r0 + (r1 - r0) * g.random() ** 3
        m = int(r * 1.6) + 2
        ix = np.arange(int(x) - m, int(x) + m) % S
        iy = np.arange(int(y) - m, int(y) + m) % S
        u = np.arange(-m, m) + int(x) - x
        v = np.arange(-m, m) + int(y) - y
        a = g.random() * math.pi
        U, V = np.meshgrid(u, v)
        p = (U * math.cos(a) + V * math.sin(a)) / (r * 1.25)
        q = (-U * math.sin(a) + V * math.cos(a)) / (r * 0.85)
        d = np.abs(p) ** 2.4 + np.abs(q) ** 2.4
        dome = np.sqrt(np.clip(1 - d, 0, 1))
        k = np.clip((1 - d) * 4, 0, 1)
        g2 = np.ix_(iy, ix)
        h[g2] = np.maximum(h[g2], (0.45 + 0.4 * dome * min(1, r / 10)) * k)
        c = np.array(c0) + (np.array(c1) - np.array(c0)) * g.random()
        rgb[g2] = rgb[g2] * (1 - k[..., None]) + (c * (0.75 + 0.35 * dome[..., None])) * k[..., None]


def dirt():
    a, b = noise(11, 1.5, 2, 60), noise(12, 0.9, 20, 400)
    h = 0.35 * a + 0.25 * b
    rgb = tint(a, (0.33, 0.27, 0.2), (0.56, 0.47, 0.36)) * (0.75 + 0.5 * b)[..., None]
    pebbles(h, rgb, 620, 2, 13, 13, (0.38, 0.33, 0.27), (0.56, 0.49, 0.4))
    layer("dirt", rgb, h, 3.5)


def voronoi(seed, n):
    p = rng(seed).random((n, 2)) * S
    q = np.concatenate([p + (i * S, j * S) for i in (-1, 0, 1) for j in (-1, 0, 1)])
    yy, xx = np.mgrid[0:S, 0:S]
    wx = (noise(seed + 1, 1.4, 2, 60) - 0.5) * 130
    wy = (noise(seed + 2, 1.4, 2, 60) - 0.5) * 130
    d, i = cKDTree(q).query(np.stack([xx + wx, yy + wy], -1).reshape(-1, 2), k=2)
    return (d[:, 1] - d[:, 0]).reshape(S, S), (i[:, 0] % n).reshape(S, S)


def rock():
    e, i = voronoi(21, 46)
    e2, _ = voronoi(25, 260)
    lift = rng(22).random(46)[i]
    a, b = noise(23, 1.3, 2, 80), noise(24, 0.8, 30, 450)
    strata = noise(27, 1.1, 3, 120, stretch=(5, 1))
    crack = np.clip(e / 11, 0, 1) ** 0.6
    crack2 = np.clip(e2 / 5, 0, 1) ** 0.5
    h = (0.35 * lift + 0.25 * a + 0.12 * b + 0.28 * strata) * (0.35 + 0.65 * crack) * (0.8 + 0.2 * crack2)
    c = tint(np.clip(0.5 * a + 0.5 * strata, 0, 1), (0.34, 0.32, 0.3), (0.66, 0.63, 0.58))
    c *= ((0.45 + 0.55 * crack) * (0.8 + 0.2 * crack2) * (0.8 + 0.4 * b))[..., None]
    lichen = np.clip((noise(28, 1.2, 4, 90) - 0.62) * 6, 0, 1)[..., None] * 0.35
    c = c * (1 - lichen) + np.array([0.5, 0.5, 0.33]) * lichen
    layer("rock", c, h, 6.0)


def sand():
    yy, xx = np.mgrid[0:S, 0:S] / S
    w = noise(31, 1.9, 1, 12) - 0.5
    amp = np.clip(noise(32, 1.6, 1, 8) * 1.6 - 0.3, 0.1, 1)
    r = np.sin((yy * 26 + w * 5 + 0.0 * xx) * math.tau)
    r = 0.5 + 0.5 * np.sign(r) * np.abs(r) ** 0.8
    g = noise(33, 0.3, 60, 512)
    h = r * amp * 0.6 + 0.12 * g + 0.2 * noise(34, 1.6, 2, 30)
    c = tint(np.clip(h, 0, 1), (0.62, 0.5, 0.35), (0.8, 0.68, 0.5)) * (0.85 + 0.3 * g)[..., None]
    layer("sand", c, h, 2.6)


# ------------------------------------------------------------------ leaves (drawn big, then shrunk)

def canvas(w, h, k=3):
    im = Image.new("RGBA", (w * k, h * k), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im), k


def finish(im, w, h, name, back):
    im = im.resize((w, h), Image.LANCZOS)
    v = np.asarray(im).astype(float) / 255
    a = v[..., 3:]
    rgb = np.where(a > 0.02, v[..., :3], np.array(back) / 255)
    save(name, rgb, a[..., 0])


def shade(c, b):
    return tuple(int(max(0, min(255, v * b))) for v in c) + (255,)


def leaf(d, x, y, a, l, w, c):
    ca, sa = math.cos(a), math.sin(a)
    prof = [(0, 0), (0.18, 0.62), (0.4, 1), (0.65, 0.8), (0.85, 0.4), (1, 0)]
    up = [(x + ca * t * l - sa * v * w, y + sa * t * l + ca * v * w) for t, v in prof]
    dn = [(x + ca * t * l + sa * v * w, y + sa * t * l - ca * v * w) for t, v in reversed(prof)]
    d.polygon(up + dn, fill=shade(c, 1.0))
    d.polygon(up, fill=shade(c, 0.86))
    d.line([(x, y), (x + ca * l, y + sa * l)], fill=shade(c, 1.25), width=max(1, int(w * 0.12)))


def leaves():
    g = rng(41)
    im, d, k = canvas(512, 512)
    c = 256 * k
    for pas in range(3):
        for _ in range(11):
            a = g.random() * math.tau
            r = g.uniform(0.5, 1.0) * c * 0.72
            x1, y1 = c + math.cos(a) * r, c + math.sin(a) * r
            d.line([(c, c), (x1, y1)], fill=(74, 58, 40, 255), width=4 * k)
            for i in range(10):
                t = g.uniform(0.25, 1.02)
                x, y = c + (x1 - c) * t, c + (y1 - c) * t
                la = a + g.choice([-1, 1]) * g.uniform(0.3, 1.2)
                b = (0.5 + 0.25 * pas) * g.uniform(0.82, 1.18)
                col = (118, 138, 62) if g.random() < 0.75 else (150, 146, 66)
                leaf(d, x, y, la, g.uniform(42, 66) * k, g.uniform(12, 18) * k, tuple(v * b for v in col))
    finish(im, 512, 512, "leaves", (84, 98, 44))


def spruce():
    """A spruce branch seen from above: the stem runs up the middle, its twigs thick with needles."""
    g = rng(51)
    w, h = 384, 512
    im, d, k = canvas(w, h)

    def needles(x0, y0, x1, y1, l, b):
        n = int(math.hypot(x1 - x0, y1 - y0) / (1.5 * k))
        a = math.atan2(y1 - y0, x1 - x0)
        for i in range(n):
            t = i / max(1, n)
            for s in (-1, 1):
                na = a + s * g.uniform(0.5, 1.0)
                q = l * g.uniform(0.7, 1.1) * (1 - 0.45 * t)
                x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
                v = b * g.uniform(0.75, 1.25)
                d.line([(x, y), (x + math.cos(na) * q, y + math.sin(na) * q)], fill=shade((74, 98, 62), v), width=int(1.6 * k))
    cx = w * k / 2
    base = h * k - 4 * k
    d.line([(cx, base), (cx, 24 * k)], fill=(78, 60, 44, 255), width=5 * k)
    for pas in range(2):
        for i in range(17):
            t = (i + 0.5 * pas) / 17
            y = base - 14 * k - t * (h * k - 60 * k)
            l = (1 - t) ** 0.75 * w * k * 0.5 * g.uniform(0.82, 1.0) + 14 * k
            for s in (-1, 1):
                a = -math.pi / 2 + s * g.uniform(0.85, 1.1)
                x1, y1 = cx + math.cos(a) * l, y + math.sin(a) * l * 0.75
                x1 = min(max(x1, 6 * k), w * k - 6 * k)
                d.line([(cx, y), (x1, y1)], fill=(70, 56, 42, 255), width=2 * k)
                needles(cx, y, x1, y1, 15 * k, 0.72 + 0.34 * pas)
    needles(cx, base * 0.5, cx, 26 * k, 16 * k, 1.1)
    finish(im, w, h, "spruce", (62, 80, 52))


def blades():
    g = rng(61)
    w, h = 512, 256
    im, d, k = canvas(w, h)
    n = 74
    for i in range(n):
        u = i / n
        x = g.uniform(0.05, 0.95) * w * k
        l = g.uniform(0.45, 0.97) * h * k * (0.75 + 0.25 * u)
        lean = g.uniform(-0.34, 0.34) * l
        wd = g.uniform(3.0, 5.5) * k
        dry = g.random() < 0.3
        c0 = (62, 66, 34)
        c1 = (196, 178, 112) if dry else (140, 152, 74)
        b = 0.7 + 0.4 * u
        seg = 10
        for j in range(seg):
            t0, t1 = j / seg, (j + 1) / seg
            p = lambda t: (x + lean * t * t, h * k - l * t)
            r = lambda t: wd * (1 - t) ** 0.7 * 0.5 + 0.4 * k
            (xa, ya), (xb, yb) = p(t0), p(t1)
            c = tuple(c0[m] + (c1[m] - c0[m]) * t0 for m in range(3))
            d.polygon([(xa - r(t0), ya), (xa + r(t0), ya), (xb + r(t1), yb - 1), (xb - r(t1), yb - 1)], fill=shade(c, b))
        if dry and g.random() < 0.6:
            tx, ty = x + lean, h * k - l
            for j in range(9):
                d.ellipse([tx - 3 * k + g.uniform(-2, 2) * k, ty + j * 4 * k, tx + 2 * k, ty + j * 4 * k + 6 * k], fill=shade((190, 168, 110), b))
    finish(im, w, h, "blades", (112, 116, 60))


def palm():
    g = rng(71)
    w, h = 256, 512
    im, d, k = canvas(w, h)
    cx = w * k / 2
    for pas in range(2):
        for i in range(62):
            t = i / 62
            y = h * k - 6 * k - t * (h * k - 30 * k)
            l = math.sin(min(1, t * 3 + 0.25) * math.pi / 2) * (1 - t) ** 0.45 * w * k * 0.5
            for s in (-1, 1):
                a = -math.pi / 2 + s * (1.0 - 0.45 * t + g.uniform(-0.08, 0.08))
                b = (0.75 + 0.3 * pas) * g.uniform(0.85, 1.15)
                leaf(d, cx, y, a, l, 4.2 * k, tuple(v * b for v in (116, 128, 66)))
    d.line([(cx, h * k), (cx, 20 * k)], fill=(150, 138, 84, 255), width=4 * k)
    finish(im, w, h, "palm", (90, 100, 52))


def bark():
    a = noise(81, 1.1, 2, 200, n=512, stretch=(1, 7))
    b = noise(82, 0.8, 20, 250, n=512)
    v = np.clip(np.abs(a - 0.5) * 4, 0, 1) ** 0.7
    c = tint(v, (0.2, 0.15, 0.11), (0.5, 0.42, 0.33)) * (0.8 + 0.4 * b)[..., None]
    save("bark", c)


def wisps():
    save("wisps", np.repeat(noise(91, 1.25, 1, 90, n=512)[..., None], 3, -1))


PARAMS = """[remap]

importer="texture"
type="CompressedTexture2D"

[params]

compress/mode=2
compress/high_quality=false
compress/normal_map={n}
mipmaps/generate=true
process/fix_alpha_border=true
detect_3d/compress_to=0
"""

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for f in (grass, dirt, rock, sand, leaves, spruce, blades, palm, bark, wisps):
        if WANT and f.__name__ not in WANT:
            continue
        f()
        for s in ("", "_n"):
            p = f"{OUT}/{f.__name__}{s}.png"
            if os.path.exists(p) and not os.path.exists(p + ".import"):
                open(p + ".import", "w").write(PARAMS.format(n=1 if s else 0))
        print(f.__name__)
