"""The explosion's own film: a real (small) simulation of burning gas, soot and thrown-up earth, pictured frame by frame.

  python3 tools/blasts/sim.py <work folder>        (numpy, scipy, pillow)  ->  js/blast.js

A blast is simulated on a grid: a hot ball of gas swells off the ground, burns to soot, rolls up and cools; jets of earth
are shot out and fall back. Every frame is then looked at from the front: how much each point hides (alpha), how much of
the light from above and from each side reaches it, and how hot it is. The game lights it with its own sun and sky."""
import base64, io, json, os, sys
import numpy as np
from scipy.fft import dctn, idctn
from scipy.ndimage import map_coordinates, gaussian_filter, zoom
from PIL import Image
OUT = sys.argv[1]; HERE = os.path.dirname(os.path.abspath(__file__)); N = (int(os.environ.get('N', 104)),) * 1; NX = NZ = N[0]; NY = int(NX * 1.15); DT = 1 / 48; L = 14.0; H = L / NX   # metres: a box 14 m wide
rng = np.random.default_rng(5); W = -1


def smooth(shape, s, seed):
    q = gaussian_filter(np.random.default_rng(seed).standard_normal(shape).astype(np.float32), s, mode='wrap'); return q / q.std()


gx, gy, gz = np.meshgrid(np.arange(NX), np.arange(NY), np.arange(NZ), indexing='ij'); gx, gy, gz = (q.astype(np.float32) for q in (gx, gy, gz))
wx, wy, wz = (np.cos(np.pi * (np.arange(n) + 0.0) / n) for n in (NX, NY, NZ)); EIG = (2 * wx[:, None, None] + 2 * wy[None, :, None] + 2 * wz[None, None, :] - 6).astype(np.float32); EIG[0, 0, 0] = 1


def project(u, v, w, src):
    """takes the swelling out of the flow (but what src asks for); the ground is solid"""
    v[:, 0] = np.maximum(v[:, 0], 0); d = np.zeros_like(u)
    d[:-1] += u[1:] * 0.5 + u[:-1] * 0.5; d[1:] -= u[:-1] * 0.5 + u[1:] * 0.5; d[:, :-1] += v[:, 1:] * 0.5 + v[:, :-1] * 0.5; d[:, 1:] -= v[:, :-1] * 0.5 + v[:, 1:] * 0.5; d[:, :, :-1] += w[:, :, 1:] * 0.5 + w[:, :, :-1] * 0.5; d[:, :, 1:] -= w[:, :, :-1] * 0.5 + w[:, :, 1:] * 0.5
    d -= src; q = dctn(d, type=2, workers=W) / EIG; q[0, 0, 0] = 0; p = idctn(q, type=2, workers=W)
    u[1:-1] -= (p[2:] - p[:-2]) * 0.5; v[:, 1:-1] -= (p[:, 2:] - p[:, :-2]) * 0.5; w[:, :, 1:-1] -= (p[:, :, 2:] - p[:, :, :-2]) * 0.5; v[:, 0] = 0


def look(q, a, b, c): return map_coordinates(q, [a, b, c], order=1, mode='nearest')


def sharp(q, u, v, w, k):
    """carried along by the flow, forth and back again to keep it crisp"""
    a, b, c = gx - u * k, gy - v * k, gz - w * k; f = look(q, a, b, c); g = look(f, gx + u * k, gy + v * k, gz + w * k); r = f + 0.5 * (q - g); i, j, l = (np.clip(x, 0, n - 2).astype(np.int32) for x, n in ((a, NX), (b, NY), (c, NZ)))
    c8 = [q[i + x, j + y, l + z] for x in (0, 1) for y in (0, 1) for z in (0, 1)]; return np.clip(r, np.minimum.reduce(c8), np.maximum.reduce(c8))


def simulate(frames, air=False):
    X, Y, Z = (gx + 0.5 - NX / 2) * H, (gy + 0.5) * H - (L * 0.42 if air else 0), (gz + 0.5 - NZ / 2) * H; lump = 0.6 * smooth((NX, NY, NZ), 0.36 / H, 1) + 0.6 * smooth((NX, NY, NZ), 0.19 / H, 3); fine = 0.7 * smooth((NX, NY, NZ), 0.5 / H, 2) + 0.6 * smooth((NX, NY, NZ), 0.2 / H, 4); R = np.sqrt(X * X + (Y - (0 if air else 0.5)) ** 2 + Z * Z)
    hot = np.clip((1.3 + 0.2 * lump - R) * 4, 0, 1); fuel = hot * (1 + 0.45 * fine).clip(0.15, 2); soot = np.clip((1.45 + 0.25 * lump - R) * 2.5, 0, 1) * 0.5; T = hot * 1.0; u, v, w = (np.zeros((NX, NY, NZ), np.float32) for _ in range(3)); k = 1 / H * DT
    spread = 9 * np.exp(-((R / 1.5) ** 2)) * (1 + 0.55 * lump); n = R + 0.4; u += X / n * spread; v += (Y if air else np.abs(Y) * 1.15) / n * spread; w += Z / n * spread
    # earth: thin jets shot up and out, each of thousands of crumbs
    nj = 58; a = np.arange(nj) * 2.39996 + rng.normal(0, 0.2, nj); e = np.radians(rng.uniform(28, 86, nj)); s = rng.uniform(7, 21, nj) * (0.65 + 0.35 * np.sin(e)); M = 2600; J = np.repeat(np.arange(nj), M); q = rng.random(nj * M) ** 0.6; dr = np.stack([np.cos(a) * np.cos(e), np.sin(e), np.sin(a) * np.cos(e)], 1)[J]; dr += rng.normal(0, 1, dr.shape) * (rng.uniform(0.012, 0.05, nj)[J] * (1.5 - q))[:, None]; pv = dr * (s[J] * (0.25 + 0.75 * q))[:, None]; pp = dr * 0.3 + rng.normal(0, 0.08, dr.shape); pp[:, 1] = np.abs(pp[:, 1]); size = rng.random(len(q)); P = [gx.copy(), gy.copy(), gz.copy()]; alive = np.full(len(q), not air); out = []; t = 0
    need = list(frames)
    while need:
        if t >= need[0] - 1e-6:
            e3 = np.zeros((NX, NY, NZ), np.float32); g = np.stack([pp[:, 0] / H + NX / 2, pp[:, 1] / H, pp[:, 2] / H + NZ / 2], 1); ok = alive & (g > 0).all(1) & (g[:, 0] < NX - 1) & (g[:, 1] < NY - 1) & (g[:, 2] < NZ - 1); i = g[ok].astype(int); np.add.at(e3, (i[:, 0], i[:, 1], i[:, 2]), (0.1 + 1.2 * size[ok] ** 3) * (0.012 / H ** 3) * 0.04); e3 = gaussian_filter(e3, (0.04 + 0.13 * min(t, 1.5)) / H) * (1 + 1.5 * min(t, 1.5))
            side = np.minimum(np.minimum(gx, NX - 1 - gx), np.minimum(gz, NX - 1 - gz)) / (0.17 * NX); e3 *= np.clip(side, 0, 1) ** 1.5 * np.clip((NY - 1 - gy) / (0.15 * NY), 0, 1)
            out.append((t, soot.copy(), np.clip((T - 0.22) / 0.78, 0, None), e3, P[0] - gx, P[1] - gy, P[2] - gz)); need.pop(0); print('%.2f s  heat %.2f  top %.1f m' % (t, T.max(), (np.argwhere(soot.max((0, 2)) > 0.05).max() + 1) * H), flush=True)
        burn = np.minimum(fuel, DT * 0.95 * (fuel > 0) * (T > 0.05)); fuel -= burn; soot += burn * 2.6; T = np.clip(T - DT * (0.35 + 1.25 * T ** 3) + burn * 1.5, 0, 1.1)
        v += DT * 9.5 * T - DT * 0.5 * np.clip(soot, 0, 1) * (T < 0.1)
        # the small eddies a grid this coarse loses
        cx = np.gradient(w, axis=1) - np.gradient(v, axis=2); cy = np.gradient(u, axis=2) - np.gradient(w, axis=0); cz = np.gradient(v, axis=0) - np.gradient(u, axis=1); m = np.sqrt(cx * cx + cy * cy + cz * cz); n0, n1, n2 = np.gradient(m); l = np.sqrt(n0 * n0 + n1 * n1 + n2 * n2) + 1e-4; f = 0.4 * (0.19 / H) ** -0.3 * np.clip(soot + T, 0, 1); u += f * (n1 * cz - n2 * cy) / l; v += f * (n2 * cx - n0 * cz) / l; w += f * (n0 * cy - n1 * cx) / l
        project(u, v, w, H * (34 * np.exp(-t / 0.075) + 1.2) * np.clip(T * 1.2, 0, 1) * (fuel > 0.02)); d = 1 - DT * 0.55; u *= d; v *= d; w *= d; u, v, w = (0.93 * q3 + 0.07 * gaussian_filter(q3, 1.0) for q3 in (u, v, w))
        U, V, WW = u.copy(), v.copy(), w.copy(); u, v, w = (look(q3, gx - U * k, gy - V * k, gz - WW * k) for q3 in (U, V, WW)); soot, T, fuel = (sharp(q3, U, V, WW, k) for q3 in (soot, T, fuel)); soot *= 1 - DT * (0.16 + 0.55 * max(0, min(t - 2.4, 1.5)))
        # (where each bit of gas came from, for the fine curls added when it is pictured; it slowly forgets)
        P = [(1 - 0.5 * DT) * look(q3, gx - U * k, gy - V * k, gz - WW * k) + 0.5 * DT * g3 for q3, g3 in zip(P, (gx, gy, gz))]
        # dust rolls out along the ground
        ring = np.exp(-((Y / 0.5) ** 2)) * np.clip(1 - np.abs(np.sqrt(X * X + Z * Z) - 1.2 - 6 * min(t, 0.5)) / 0.6, 0, 1); soot += ring * (t < 0.45) * (not air) * DT * 2.2 * np.clip(0.6 + 0.5 * lump, 0, 2)
        pv *= 1 - DT * (1.5 - 1.1 * size)[:, None]; pv[:, 1] -= 9.8 * DT; pp += pv * DT; alive &= pp[:, 1] > -0.05; fuel = np.where(soot + T < 0.01, 0, fuel); t += DT
    return out


NOISE = None


def curls():
    """finer swirls than the grid can hold: three noises to shift by and one to fray with"""
    n = 128; c = H / 0.14; bands = ((1.0, 2.6 / 1.0), (0.55, 1.25), (0.3, 0.7)); f = [sum(w * smooth((n, n, n), b, 60 + 9 * k + i) for i, (w, b) in enumerate(bands)) for k in range(4)]; return [(q / q.std()).astype(np.float32) for q in f], c


def picture(soot, heat, earth, px, py, pz, S, t=1.0):
    """from the front (along z): hidden, lit from above, lit from the left less lit from the right, heat"""
    global NOISE
    if NOISE is None: NOISE = curls()
    z = S / NX; (n0, n1, n2, n3), c = NOISE; X, Y, Z = np.meshgrid((np.arange(S) + 0.5) / z - 0.5, (np.arange(round(NY * z)) + 0.5) / z - 0.5, np.arange(NZ), indexing='ij'); X, Y, Z = (q.astype(np.float32) for q in (X, Y, Z))
    full = np.zeros(X.shape, np.float32); near = look(soot + heat, X, Y, Z) > 0.004; x, y, w = X[near], Y[near], Z[near]; q = [(look(p3, x, y, w) + g3) * c * 1.6 for p3, g3 in ((px, x), (py, y), (pz, w))]
    a, b, e, fray = (map_coordinates(m, q, order=1, mode='grid-wrap') for m in (n0, n1, n2, n3)); k = 0.16 / H * min(1, 0.25 + t * 1.5); x, y, w = x + a * k, y + b * k, w + e * k
    s1 = look(soot, x, y, w) * np.clip(1 + 0.45 * fray, 0.05, 2.2); s1 = np.clip(s1 - max(0, t - 2.0) * 0.035 * np.clip(1.2 + fray, 0, 3), 0, None); ss, hh = full.copy(), full.copy(); ss[near] = s1; hh[near] = look(heat, x, y, w) * np.clip(1 + 0.16 * fray, 0.3, 1.3); ee = look(earth, X, Y, Z)
    d = (ss * 0.95 + ee * 1.5) * H * 1.9; h = hh; lid = np.ones_like(d); step = NX / d.shape[0]; cum = lambda q, ax, rev: np.flip(np.cumsum(np.flip(q, ax), ax), ax) if rev else np.cumsum(q, ax)
    Lt = np.exp(-cum(d, 1, True) * step * 0.85); Ll = np.exp(-cum(d, 0, False) * step * 0.85); Lr = np.exp(-cum(d, 0, True) * step * 0.85); Lf = np.exp(-cum(d, 2, False) * 0.5); view = np.exp(-(cum(d, 2, False) - d)); a = (1 - np.exp(-d)) * view; A = a.sum(2); n = A + 1e-5
    # (how brightly its skin glows: the hotter the brighter, dark where soot has closed over it)
    glow = (a * np.clip(h, 0, 1.3) ** 1.6).sum(2); return A, (a * (0.75 * Lt + 0.25 * Lf)).sum(2) / n, (a * (Ll - Lr)).sum(2) / n, glow, None


def sheet(films, C, cols, rows, name):
    """all the frames on one picture: red = light from above, green = from the left (grey: as much from the right), blue = glow, alpha = hides"""
    SS = round(C * 1.25); hgt = round(C * NY / NX); big = np.zeros((rows * hgt, cols * C, 4), np.float32); big[..., 1] = 0.5
    for i, f in enumerate(films):
        A, t, lr, g, _ = picture(*(np.asarray(q, np.float32) for q in f[1:]), SS, f[0]); q = np.stack([t, 0.5 + 0.5 * lr, np.clip(g / 1.25, 0, 1), A], -1).transpose(1, 0, 2)[::-1]
        q = np.stack([np.asarray(Image.fromarray(q[..., c]).resize((C, hgt), Image.LANCZOS if c == 3 else Image.BILINEAR)) for c in range(4)], -1); y, x = divmod(i, cols)
        # (clear at the edges of its cell)
        e = np.clip(np.minimum(np.arange(C), np.arange(C)[::-1]) / 9, 0, 1)[None] * np.clip(np.arange(hgt) / 9, 0, 1)[:, None]; q[..., 3] *= e * (np.clip(np.arange(hgt)[::-1] / 5, 0, 1)[:, None] if name == 'air' else np.clip(np.arange(hgt)[::-1] / 5, 0, 1)[:, None]); big[y * hgt:(y + 1) * hgt, x * C:(x + 1) * C] = q
    a = np.clip(big, 0, 1); a[..., 3] = np.where(a[..., 3] < 0.012, 0, a[..., 3]); im = Image.fromarray((a * 255 + 0.5).astype(np.uint8), 'RGBA'); im.save(f'{OUT}/{name}.png'); b = io.BytesIO(); im.save(b, 'WEBP', quality=72, alpha_quality=70, method=6); print(name, im.size, len(b.getvalue()) // 1024, 'KB')
    return dict(cols=cols, rows=rows, cell=[C, hgt], box=boxes(im, cols, rows, len(films)), times=[round(float(f[0]), 3) for f in films], size=[L, round(NY * H, 2)], origin=[0.5, round(L * 0.42 / (NY * H), 3) if name == 'air' else 0.0], tex='data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode())


def boxes(im, cols, rows, n):
    """the part of each cell that holds anything (left, bottom, right, top; 0..1), so the game draws no empty picture"""
    a = np.asarray(im)[..., 3]; h, w = a.shape[0] // rows, a.shape[1] // cols; out = []
    for i in range(n):
        y, x = divmod(i, cols); c = a[y * h:(y + 1) * h, x * w:(x + 1) * w] > 2; ys, xs = np.nonzero(c.any(1))[0], np.nonzero(c.any(0))[0]
        out.append([round(max(0, xs[0] - 1) / w, 3), round(max(0, h - ys[-1] - 2) / h, 3), round(min(w, xs[-1] + 2) / w, 3), round(min(h, h - ys[0] + 1) / h, 3)] if len(ys) else [0.4, 0, 0.6, 0.2])
    return out


def puffs(S=128):
    """four lumps of smoke, 2 x 2, lit the same way"""
    n = 96; g = (np.arange(n) + 0.5) / n * 2 - 1; x, y, z = np.meshgrid(g, g, g, indexing='ij'); big = np.zeros((2 * S, 2 * S, 4), np.float32)
    for k in range(4):
        q = sum(w * smooth((n, n, n), s, 20 + k * 7 + i) for i, (w, s) in enumerate(((0.16, 11), (0.13, 5.5), (0.1, 2.8), (0.05, 1.4)))); r = np.sqrt(x * x + y * y + z * z); d = np.clip((0.66 + q - r) * 5, 0, 1) * 0.1 * np.clip((1 - r) * 6, 0, 1); cum = lambda a, ax, rev: np.flip(np.cumsum(np.flip(a, ax), ax), ax) if rev else np.cumsum(a, ax)
        Lt, Ll, Lr = np.exp(-cum(d, 1, True) * 0.5), np.exp(-cum(d, 0, False) * 0.5), np.exp(-cum(d, 0, True) * 0.5); a = (1 - np.exp(-d)) * np.exp(-(cum(d, 2, False) - d)); A = a.sum(2); m = A + 1e-5; p = np.stack([(a * Lt).sum(2) / m, 0.5 + 0.5 * (a * (Ll - Lr)).sum(2) / m, 0 * A, A], -1).transpose(1, 0, 2)[::-1]
        j, i = divmod(k, 2); big[j * S:(j + 1) * S, i * S:(i + 1) * S] = np.stack([np.asarray(Image.fromarray(p[..., c].astype(np.float32)).resize((S, S), Image.BILINEAR)) for c in range(4)], -1)
    im = Image.fromarray((np.clip(big, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA'); im.save(f'{OUT}/puffs.png'); b = io.BytesIO(); im.save(b, 'WEBP', quality=80, method=6); print('puffs', len(b.getvalue()) // 1024, 'KB'); return 'data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode()


def times(n, end, bend): return [0.02 * i for i in range(1, 7)] + list(0.12 + (end - 0.12) * (np.arange(1, n - 5) / (n - 6)) ** bend)


if __name__ == '__main__':
    if 'sheets' not in sys.argv:
        for name, T in (('ground', times(56, 4.6, 1.4)), ('air', times(36, 3.6, 1.4))):
            G = simulate(T, name == 'air'); np.save(f'{OUT}/{name}.npy', np.array([[np.float16(q) for q in f[1:]] for f in G])); json.dump([float(f[0]) for f in G], open(f'{OUT}/{name}.json', 'w')); del G
    R = {}
    for name, C, cols, rows in (('ground', 232, 8, 7), ('air', 192, 6, 6)): F, T = np.load(f'{OUT}/{name}.npy', mmap_mode='r'), json.load(open(f'{OUT}/{name}.json')); R[name] = sheet([(t, *f) for t, f in zip(T, F)], C, cols, rows, name)
    R['puffs'] = puffs(); open(os.path.join(HERE, '..', '..', 'js', 'blast.js'), 'w').write("// Explosions, made by tools/blasts/sim.py: a small simulation of burning gas, soot and thrown-up earth, each frame seen from\n// the front. Red: how much light from above reaches it, green: from the left (grey: as much from the right), blue: how hot\n// it glows, alpha: how much it hides. ground: a blast on the ground, air: one in the air, puffs: four lumps of smoke.\n// times: when each frame is (seconds), box: the part of each\n// frame that holds anything (left, bottom, right, top), size: how big a frame is (metres) for an explosion of scale 1, origin: where it went off\nexport const BLAST = " + json.dumps(R, separators=(',', ':')) + ';\n'); print('DONE')
