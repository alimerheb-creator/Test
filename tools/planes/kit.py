# The modelling kit behind the game's own planes (tools/planes/make.py builds them in Blender). Metres, the nose toward
# -z, y up. Only the right half (x >= 0) is modelled; the game mirrors it. A plane is a few smooth surfaces (fuselage,
# nacelles) drawn through cross-sections, wings with a real aerofoil and their control surfaces cut out, open air
# intakes, a glass canopy over a cockpit with its crew, and the small things. L: 0 close up, 1 far off.
import math
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline

def smooth(a, b, x): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def unit(v): v = np.asarray(v, float); return v / max(1e-12, np.linalg.norm(v))

class Surf:
    """a skin: at(z, t) is a point on it, z along the plane, t around it from the top (0) to the bottom (1); loop: all the way round"""
    def __init__(s, zs, fn, loop=False, x=0.0): s.z = list(zs); s.fn = fn; s.loop = loop; s.warp = None; s.keys = []
    def at(s, z, t):
        z = np.asarray(z, float); t = np.asarray(t, float); x, y = s.fn(z, t); p = np.stack([x, y, np.broadcast_to(z, x.shape).copy()], -1)
        return s.warp(p) if s.warp else p
    def rake(s, z0, length, kx=0, ky=0, x0=0, y0=0):
        """leans the front end: z moves by kx for each metre out, ky for each metre up, fading over length"""
        def w(p): f = 1 - smooth(z0, z0 + length, p[..., 2]); p = p.copy(); p[..., 2] += f * ((p[..., 0] - x0) * kx + (p[..., 1] - y0) * ky); return p
        s.warp = w; return s

def hull(R, loop=False):
    """through cross-sections (z, half width, top, bottom, y of the widest place, squareness above, below[, x of the middle])"""
    R = [tuple(r) + (None, 2.0, 2.0, 0.0)[len(r) - 4:] if len(r) < 8 else tuple(r) for r in R]
    R = [(r[0], r[1], r[2], r[3], (r[2] + r[3]) / 2 if r[4] is None else r[4], r[5], r[6], r[7]) for r in R]
    A = np.array(R, float); f = PchipInterpolator(A[:, 0], A[:, 1:], extrapolate=True)
    def fn(z, t):
        q = f(np.clip(z, A[0, 0], A[-1, 0])); w, top, bot, ym, et, eb, xc = (q[..., i] for i in range(7)); a = math.pi / 2 - t * math.pi * (2 if loop else 1)
        c, sn = np.cos(a), np.sin(a); up = sn >= 0; e = np.where(up, et, eb); h = np.where(up, top - ym, ym - bot)
        return xc + np.sign(np.round(c, 9)) * np.abs(c) ** (2 / e) * w, ym + np.sign(sn) * np.abs(sn) ** (2 / e) * h
    return Surf(A[:, 0], fn, loop)

def net(R, crease=()):
    """through rows of points (z, [(x, y) from the top middle to the bottom middle]), sharp along the numbered points in crease"""
    zs = np.array([r[0] for r in R], float); Q = np.array([r[1] for r in R], float); K = Q.shape[1]; f = PchipInterpolator(zs, Q.reshape(len(R), -1)); cut = [0, *sorted(crease), K - 1]
    def fn(z, t):
        z, t = np.broadcast_arrays(np.asarray(z, float), np.asarray(t, float)); P = f(np.clip(z, zs[0], zs[-1])).reshape(z.shape + (K, 2)); u = np.clip(t, 0, 1) * (K - 1); i = np.clip(np.floor(u + 1e-9).astype(int), 0, K - 2); k = u - i
        seg = np.searchsorted(cut, i, 'right') - 1; lo = np.array(cut)[seg]; hi = np.array(cut)[seg + 1]; g = lambda j: np.take_along_axis(P, j[..., None, None].repeat(2, -1), -2)[..., 0, :]
        b, c = g(i), g(i + 1)
        def nb(j, e0, e1, m): inn = (j >= lo) & (j <= hi); v = g(np.clip(j, 0, K - 1)); r = 2 * e0 - e1; v = np.where(inn[..., None], v, r); return v
        a = nb(i - 1, b, c, 0); d = nb(i + 2, c, b, 0)
        # (the middle line: the other half is the mirror image)
        mir = lambda j: g(j) * np.array([-1, 1]); a = np.where(((i == 0))[..., None], mir(np.full_like(i, 1)), a); d = np.where(((i == K - 2))[..., None], mir(np.full_like(i, K - 2)), d)
        k = k[..., None]; p = b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a)))
        return p[..., 0], p[..., 1]
    s = Surf(zs, fn); s.keys = [i / (K - 1) for i in range(K)]; return s

class Kit:
    def __init__(s, L=0, dz=0.6): s.L = L; s.dz = dz; s.g = []; s.hinges = {}; s.old = False  # (old: the crew of an old plane)
    # every piece of surface goes through here. part: what moves (body, pit, glass, cs:...); paint: what it's made of; name: what
    # it's called for its panels; uv: metres along and across it; k: how finely it's painted
    def add(s, part, V, F, uv, paint='skin', name=None, one=False, k=1.0, soft=38):
        V = np.asarray(V, float).reshape(-1, 3); one = one or (V[:, 0].min() < -1e-3 and abs(V[:, 0].min() + V[:, 0].max()) < 0.02); F = np.asarray(F, int).reshape(-1, 3); P = V[F]; ok = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1) > 1e-9
        s.g.append(dict(part=part, V=V, F=F[ok], uv=np.asarray(uv, float).reshape(-1, 2), paint=paint, name=name or part, one=one, k=k, soft=soft))
    def grid(s, part, G, uv, out=None, flip=False, paint='skin', **o):
        """a sheet of points (rows, columns). out: points inside it (one a row, or one), to tell which side is the outside"""
        G = np.asarray(G, float); n, m = G.shape[:2]; i = np.arange((n - 1) * (m - 1)); r, c = i // (m - 1), i % (m - 1); a = r * m + c; F = np.concatenate([np.stack([a, a + 1, a + m], 1), np.stack([a + 1, a + m + 1, a + m], 1)]); V = G.reshape(-1, 3)
        if out is not None:
            P = V[F]; N = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); O = np.asarray(out, float); O = np.broadcast_to(O[:, None] if O.ndim == 2 else O, G.shape).reshape(-1, 3)[F].mean(1)
            if (N * (P.mean(1) - O)).sum() < 0: flip = not flip
        s.add(part, V, F[:, ::-1] if flip else F, uv, paint, **o)
    def zs(s, S, z0=None, z1=None, more=(), dz=None):
        z0 = S.z[0] if z0 is None else z0; z1 = S.z[-1] if z1 is None else z1; K = sorted({z0, z1, *[z for z in [*S.z, *more] if z0 < z < z1]}); out = []; d = dz or s.dz
        if s.L: return np.array([z for i, z in enumerate(K) if i in (0, len(K) - 1) or z in more or i % 2 == 0]) if len(K) > 5 else np.array(K)
        for a, b in zip(K, K[1:]): n = max(1, math.ceil((b - a) / d - 0.15)); out += [a + (b - a) * i / n for i in range(n)]
        return np.array(out + [z1])
    def ts(s, S, seg):
        if S.keys: n = 1 if s.L else max(1, round(seg / (len(S.keys) - 1))); return np.array([(i + j / n) / (len(S.keys) - 1) for i in range(len(S.keys) - 1) for j in range(n)] + [1.0])
        return np.linspace(0, 1, (seg if not s.L else max(4, seg // (2 if not S.loop else 2))) + 1)
    def skin(s, S, seg=14, z0=None, z1=None, part='body', name='fus', paint='skin', open=None, more=(), dz=None, bays=(), **o):
        """draws a surface. open: the cockpit's opening, as (z, t) from its front to its back: how far round from the top it reaches"""
        bays = [] if s.L else bays; more = list(more) + [b[i] for b in bays for i in (0, 1)]
        if open is not None and not s.L: a, b = open[0][0], open[-1][0]; more += [q[0] for q in open] + [a + (b - a) * v for v in (0.012, 0.035, 0.07, 0.13, 0.2, 0.3, 0.42, 0.55, 0.68, 0.8, 0.9, 0.96, 0.985)]
        z = s.zs(S, z0, z1, more, dz); t = s.ts(S, seg)
        for b in bays:
            for v in b[2:4]: t[np.abs(t - v).argmin()] = v
        Z, T = np.meshgrid(z, t, indexing='ij')
        if open is not None and not s.L: f = PchipInterpolator(*zip(*open)); t0 = np.where((z > open[0][0]) & (z < open[-1][0]), f(np.clip(z, open[0][0], open[-1][0])), 0); T = t0[:, None] + (1 - t0[:, None]) * T
        G = S.at(Z, T); ring = np.linalg.norm(np.diff(S.at(Z, np.broadcast_to(np.linspace(0, 1, len(t)), Z.shape)), axis=1), axis=2).sum(1).max()
        c = G.mean(1) if S.loop else np.stack([0 * z, (G[:, 0, 1] + G[:, -1, 1]) / 2, G[..., 2].mean(1)], 1); s.grid(part, G, np.stack([G[..., 2], T * ring], -1), c, paint=paint, name=name, **o)
        for i, (a, b, u, v, *what) in enumerate(bays):
            g = s.g[-1 - i] if not what else s.g[-1]; m = len(t); q = g['F'][:, :]; zi = q // m; ti = q % m; zm, tm = z[zi].mean(1), t[ti].mean(1); g['F'] = q[~((zm > a) & (zm < b) & (tm > u) & (tm < v))]
            if not what: s.bay(S, a, b, u, v, ring)
        return S
    def bay(s, S, a, b, u, v, ring, deep=0.55):
        """a weapon bay: its door, hinged on its outer edge, and the white box behind it"""
        n = len([q for q in s.hinges if q.startswith('door')]); nm = f'door:{n}'; g = 0.008; z = np.linspace(a + g, b - g, 5); t = np.linspace(u, v, 5); Z, T = np.meshgrid(z, t, indexing='ij'); G = S.at(Z, T); H = S.at((a + b) / 2, u)
        s.grid(nm, G, np.stack([Z, T * ring], -1), np.array([0, 0.5, 0]) + G.mean((0, 1)), name='door'); s.grid(nm, G + np.array([0, 0.035, 0]), np.stack([Z, T * ring], -1), G.mean((0, 1)) - np.array([0, 0.5, 0]), paint='white', name='doorin', k=0.5); s.hinges[nm] = dict(hinge=H.tolist(), dir=[0, 0, 1])
        E = np.concatenate([S.at(np.full(5, a), t), S.at(z[1:], np.full(4, v)), S.at(np.full(4, b), t[::-1][1:]), S.at(z[::-1][1:], np.full(4, u))]); top = E.copy(); top[:, 1] = E[:, 1].mean() + deep; c = E.mean(0); s.grid('body', np.stack([E, top, np.broadcast_to(top.mean(0), E.shape)]), np.stack([np.broadcast_to(np.array([[0.0], [deep], [deep + 0.5]]), (3, len(E))), np.broadcast_to(np.linspace(0, 6, len(E)), (3, len(E)))], -1), c + np.array([0, deep * 0.4, 0]), flip=True, paint='bay', name='bay', soft=20, k=0.5)
    def cap(s, S, z, sign, part='body', name='fus', paint='skin', seg=14, **o):
        t = s.ts(S, seg); G = S.at(np.full_like(t, z), t); c = G.mean(0) if S.loop else np.array([0, (G[0, 1] + G[-1, 1]) / 2, z]); H = np.stack([np.broadcast_to(c, G.shape), G]); s.grid(part, H, H[..., :2], c + np.array([0, 0, -sign]), paint=paint, name=name, soft=10, **o)
    def inlet(s, S, z0, depth, lip=0.03, end=None, paint='duct', part='body', name='duct', seg=14, fan='fan', lips='skin', spin=False, **o):
        """an open air intake in the front end of S: its rounded lip, the duct going back to the engine's face (x, y, r)"""
        t = s.ts(S, seg); A = S.at(np.full_like(t, z0), t); B = S.at(np.full_like(t, z0 + 0.06), t); c = A.mean(0) if S.loop else np.array([0, (A[0, 1] + A[-1, 1]) / 2, A[:, 2].mean()]); hw = np.abs(A - c).max(0)
        sh = lambda d: c + (A - c) * np.array([1 - d / max(hw[0], 0.05), 1 - d / max(hw[1], 0.05), 1]); m = sh(lip * 0.5) - np.array([0, 0, lip * 0.55]); I = sh(lip)
        G = np.stack([A, sh(lip * 0.15) - np.array([0, 0, lip * 0.35]), m, sh(lip * 0.85) - np.array([0, 0, lip * 0.35]), I]) if not s.L else np.stack([A, I]); ring = np.linalg.norm(np.diff(A, axis=0), axis=1).sum(); v = np.broadcast_to(t * ring, G.shape[:2])
        s.grid(part, G, np.stack([np.broadcast_to(np.linspace(0, 0.06, len(G))[:, None], v.shape) + z0, v], -1), np.stack([np.r_[c[:2], z0 + lip]] * len(G)), paint=lips, name=name + 'lip', **o)
        ex, ey, er = end or (c[0], c[1], min(hw[:2]) * 0.8); a = math.pi / 2 - t * math.pi * (2 if S.loop else 1); E = np.stack([ex + np.cos(a) * er, ey + np.sin(a) * er, 0 * a + z0 + depth], 1); U = [0, 0.15, 0.4, 0.7, 1] if not s.L else [0, 1]
        D = np.stack([I * (1 - smooth(0, 1, u)) + E * smooth(0, 1, u) for u in U])
        for i, u in enumerate(U): D[i, :, 2] = I[:, 2] * (1 - u) + E[:, 2] * u
        s.grid(part, D, np.stack([np.broadcast_to(np.array(U)[:, None] * depth, v[:1].repeat(len(U), 0).shape), v[:1].repeat(len(U), 0)], -1), D.mean(1) if S.loop else np.stack([0 * D[:, 0, 0], D[..., 1].mean(1), D[..., 2].mean(1)], 1), flip=True, paint=paint, name=name, k=0.5, **o)
        C = np.stack([E, np.broadcast_to([ex if S.loop else 0, ey, z0 + depth], E.shape)]); s.grid(part, C, np.stack([np.stack([0 * t, t], 1), np.stack([0 * t + er, t], 1)]), np.array([ex, ey, z0 + depth + 1]), paint=fan, name=name + 'fan', k=0.6, **o)
        if spin and not s.L: s.turn((ex, ey, z0 + depth), [(-er * 0.55, 0), (-er * 0.45, er * 0.1), (-er * 0.2, er * 0.22), (0.01, er * 0.3)], 14, paint='dark', name='spin')

    # ---- wings, fins, tailplanes
    def wing(s, S, *a, **o):
        n = len(s.g); s._wing(S, *a, **o)
        if max(abs(q[0]) for q in S) < 1e-3:
            for g in s.g[n:]: g['one'] = True
    def _wing(s, S, name, part='body', cs=(), tip=True, prof=(0.58, 0.92), n=0, paint='skin', up=1, root=False, cn=None, **o):
        """through sections (x, y, z of the leading edge, chord, thickness / chord[, twist in degrees, camber]). cs: what moves:
        (kind, from, to along the wing 0..1, where the hinge is along the chord, 'le' for the front edge[, hinge name])"""
        S = [tuple(q) + (0.0, 0.0)[len(q) - 5:] if len(q) < 7 else tuple(q) for q in S]; A = np.array(S, float); d = np.r_[0, np.cumsum(np.hypot(np.diff(A[:, 0]), np.diff(A[:, 1])))]; w = d / d[-1]
        span = np.diff(A[:, :2], axis=0); span /= np.linalg.norm(span, axis=1)[:, None]; nn = np.stack([-span[:, 1], span[:, 0]], 1); N = np.array([nn[0], *[unit(a + b) for a, b in zip(nn, nn[1:])], nn[-1]]) * up; p, q = prof; top = (p / (p + q)) ** p * (q / (p + q)) ** q
        lin = lambda v: np.array([np.interp(v, w, A[:, i]) for i in range(7)]); thick = lambda c: 0.5 * np.maximum(c, 0) ** p * np.maximum(1 - c, 0) ** q / top + 0.0012 * np.minimum(1, c * 30)
        def pt(v, c, side, ext=None):
            x, y, z, ch, t, tw, cb = lin(v) if ext is None else ext; n2 = np.array([np.interp(v, w, N[:, 0]), np.interp(v, w, N[:, 1])]); c = np.asarray(c, float); h = (side * thick(c) * t + cb * 4 * c * (1 - c)) * ch; r = math.radians(tw)
            back = (c - 0.25) * ch; return np.stack([x + n2[0] * h, y + n2[1] * h - np.sin(r) * back, z + 0.25 * ch + np.cos(r) * back], -1)
        C = np.array([0, .12, .45, 1.0] if s.L else (cn or [0, .005, .022, .06, .14, .28, .46, .66, .84, 1.0])); brk = sorted({*w.tolist(), *[c[i] for c in cs for i in (1, 2)]}) if not s.L else sorted(w.tolist()); cs = [] if s.L else cs
        lim = lambda a, b: (max([c[3] for c in cs if c[4:5] == ('le',) and c[1] <= a + 1e-6 and c[2] >= b - 1e-6] + [0.0]), min([c[3] for c in cs if c[4:5] != ('le',) and c[1] <= a + 1e-6 and c[2] >= b - 1e-6] + [1.0]))
        cc = lambda a, b: np.array([a, *[c for c in C if a + 0.012 < c < b - 0.012], b]); ln = d[-1]
        def sheet(part2, rows, cl, side, nm, k=None, fl=False, paint2=None):
            G = np.stack([pt(v, cl, side) for v in rows]); mid = np.stack([pt(v, cl, -side) for v in rows]); uv = np.stack([np.broadcast_to((np.array(rows) * ln)[:, None], G.shape[:2]), np.broadcast_to(cl * A[:, 3].mean(), G.shape[:2])], -1)
            P = G[1:, 1:] - mid[1:, 1:]; s.grid(part2, G, uv, None, paint=paint2 or paint, name=nm, **o); g = s.g[-1]; Q = g['V'][g['F']]; nor = np.cross(Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]); n2 = np.r_[N.mean(0) * side, 0]
            if (nor @ n2).sum() < 0: g['F'] = g['F'][:, ::-1]
        def wall(part2, v, a, b, sign, nm):
            cl = cc(a, b); u, l = pt(v, cl, 1), pt(v, cl, -1); G = np.stack([u, l]); mid = G.mean((0, 1)) - sign * np.r_[lin(v + 1e-3)[:2] - lin(v - 1e-3)[:2], 0] * 100; s.grid(part2, G, np.stack([np.stack([cl, 0 * cl], 1), np.stack([cl, 0 * cl + 0.05], 1)]), mid, paint='edge', name=nm, soft=10, **o)
        def face(part2, rows, c, sign, nm, bulge=0.0):
            u, l = np.stack([pt(v, c, 1) for v in rows]), np.stack([pt(v, c, -1) for v in rows]); m = (u + l) / 2 + np.array([0, 0, sign]) * bulge; G = np.stack([u, m, l]); s.grid(part2, G, np.stack([np.stack([np.array(rows) * ln, 0 * np.array(rows) + i * 0.05], 1) for i in range(3)]), G.mean((0, 1)) - np.array([0, 0, sign]), paint='edge', name=nm, soft=50, **o)
        # the fixed part, strip by strip
        st = list(zip(brk, brk[1:])); L = [lim(a, b) for a, b in st]; i = 0
        while i < len(st):
            j = i
            while j + 1 < len(st) and L[j + 1] == L[i]: j += 1
            rows = [st[i][0]] + [b for _, b in st[i:j + 1]]; f, r = L[i]; cl = cc(f, r)
            if n and not s.L: rows = sorted({*rows, *[v for v in np.linspace(rows[0], rows[-1], n + 1)]})
            for side in (1, -1): sheet(part, rows, cl, side, name + ('T' if side > 0 else 'B'))
            if r < 1: face(part, rows, r, 1, name + 'e')
            if f > 0: face(part, rows, f, -1, name + 'e')
            for v, other, sign in ((rows[0], L[i - 1] if i else None, -1), (rows[-1], L[j + 1] if j + 1 < len(st) else None, 1)):
                if other is None: continue
                if other[1] < r: wall(part, v, other[1], r, sign, name + 'e')
                if other[0] > f: wall(part, v, f, other[0], sign, name + 'e')
            i = j + 1
        if root: wall(part, 0.0, *L[0], -1, name + 'e')
        # a rounded tip
        if tip:
            f, r = L[-1]; cl = cc(f, r); e = lin(1.0); h = e[4] * e[3] * 0.5; dr = span[-1]; rows = [pt(1.0, cl, -1)]; up = [pt(1.0, cl, 1)]
            for a, kk in ((0.55, 0.8), (0.9, 0.42), (1.0, 0.0)) if not s.L else ((1.0, 0.0),):
                q2 = e.copy(); q2[0] += dr[0] * h * a; q2[1] += dr[1] * h * a; q2[2] += e[3] * 0.02 * a; q2[3] *= 1 - 0.035 * a; q2[4] *= kk; rows.append(pt(1.0, cl, -1, q2)); up.insert(0, pt(1.0, cl, 1, q2)) if kk else None
            G = np.stack(rows + up); s.grid(part, G, np.stack([np.broadcast_to(np.linspace(0, 0.1, len(G))[:, None], G.shape[:2]), np.broadcast_to(cl * e[3], G.shape[:2])], -1), pt(0.97, cl, 1).mean(0), paint=paint, name=name + 'tip', **o)
        # what moves
        for m in cs:
            kind, a, b, c = m[:4]; le = m[4:5] == ('le',); nm = f"cs:{m[5] if len(m) > 5 else kind}"; g = 0.004 / ln; rows = [a + g] + [v for v in w if a + 1e-6 < v < b - 1e-6] + [b - g]; f, r = (0.0, c - 0.0015) if le else (c + 0.0015, 1.0)
            for side in (1, -1): sheet(nm, rows, cc(f, r), side, name + ('T' if side > 0 else 'B'))
            face(nm, rows, c - 0.0015 if le else c + 0.0015, 1 if le else -1, name + 'e', 0.004); wall(nm, rows[0], f, r, -1, name + 'e'); wall(nm, rows[-1], f, r, 1, name + 'e')
            h0, h1 = (pt(v, c, 1) + pt(v, c, -1) for v in (rows[0], rows[-1])); s.hinges[nm] = dict(hinge=((h0 + h1) / 4).tolist(), dir=unit(h1 - h0).tolist())

    # ---- small things
    def turn(s, c, prof, seg=16, part='body', paint='metal', name='bits', axis='z', a0=0, a1=360, paints=None, k=0.7, half=False, **o):
        """a turned part about a line through c along z (or x, y): prof (along, radius)"""
        if s.L: seg = max(6, seg // 2)
        if half: a0, a1 = -90, 90; seg = max(4, seg // 2)
        A = np.radians(np.linspace(a0, a1, seg + 1)); P = np.array([q[:2] for q in prof], float); G = np.stack([np.stack([np.cos(A) * r, np.sin(A) * r, 0 * A + z], 1) for z, r in P]); 
        if axis == 'x': G = G[..., [2, 1, 0]] * np.array([1, 1, -1])
        if axis == 'y': G = G[..., [0, 2, 1]] * np.array([1, 1, -1])
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; R = max(P[:, 1].max(), 0.01); G += np.asarray(c, float); uv = np.stack([np.broadcast_to(d[:, None], G.shape[:2]), np.broadcast_to(A * R, G.shape[:2])], -1); i = 0
        pa = paints or [paint] * (len(P) - 1)
        ccw = axis == 'z'
        while i < len(pa):
            j = i
            while j + 1 < len(pa) and pa[j + 1] == pa[i]: j += 1
            s.grid(part, G[i:j + 2], uv[i:j + 2], None, flip=False, paint=pa[i], name=name, k=k, **o); i = j + 1
    def ball(s, c, r, seg=12, n=8, part='body', paint='metal', name='bits', a=(0, 180), b=(0, 360), k=0.7, **o):
        if s.L: return
        r = np.broadcast_to(np.asarray(r, float), 3); V, U = np.meshgrid(np.radians(np.linspace(*a, n + 1)), np.radians(np.linspace(*b, seg + 1)), indexing='ij'); G = np.asarray(c, float) + np.stack([np.sin(V) * np.cos(U) * r[0], np.cos(V) * r[1], np.sin(V) * np.sin(U) * r[2]], -1)
        s.grid(part, G, np.stack([U * r.max(), V * r.max()], -1), np.asarray(c, float), paint=paint, name=name, k=k, **o)
    def box(s, c, d, part='body', paint='metal', name='bits', r=(0, 0, 0), b=0.0, taper=(1, 1), k=0.7, **o):
        """a box, its edges bevelled by b; taper: how much smaller its top is"""
        x, y, z = (q / 2 for q in d); tx, tz = taper; R = rot(*r)
        b = 0 if s.L else min(b, x * 0.6, y * 0.6, z * 0.6); ring = lambda hx, hz: np.array([[hx, -hz + b], [hx, hz - b], [hx - b, hz], [-hx + b, hz], [-hx, hz - b], [-hx, -hz + b], [-hx + b, -hz], [hx - b, -hz], [hx, -hz + b]]) if b else np.array([[hx, -hz], [hx, hz], [-hx, hz], [-hx, -hz], [hx, -hz]])
        lv = [(-y, 0), (-y, 1 - b / max(x, z)), (-y + b, 1), (y - b, 1), (y, 1 - b / max(x, z)), (y, 0)] if b else [(-y, 0), (-y, 1), (y, 1), (y, 0)]; rows = []
        for h, f in lv: u = (h + y) / (2 * y); q = ring(x * (1 + (tx - 1) * u), z * (1 + (tz - 1) * u)) * f; rows.append(np.stack([q[:, 0], 0 * q[:, 0] + h, q[:, 1]], 1))
        G = np.stack(rows) @ R.T + np.asarray(c, float); s.grid(part, G, np.stack(np.meshgrid(np.linspace(0, d[1], len(rows)), np.linspace(0, d[0] + d[2], G.shape[1]), indexing='ij'), -1), np.asarray(c, float), paint=paint, name=name, soft=50 if b else 20, k=k, **o)
    def tube(s, P, r, seg=8, part='body', paint='metal', name='bits', r1=None, k=0.6, **o):
        P = np.asarray(P, float); T = np.gradient(P, axis=0); u = np.array([0, 1.0, 0]) if abs(unit(T[0])[1]) < 0.9 else np.array([1.0, 0, 0]); rows = []; seg = max(3, seg // 2) if s.L else seg; A = np.linspace(0, 2 * math.pi, seg + 1); R = np.linspace(r, r if r1 is None else r1, len(P))
        for p, t, rr in zip(P, T, R): t = unit(t); u = unit(u - t * (u @ t)); w = np.cross(t, u); rows.append(p + (np.cos(A)[:, None] * u + np.sin(A)[:, None] * w) * rr)
        rows = [np.broadcast_to(P[0], rows[0].shape)] + rows + [np.broadcast_to(P[-1], rows[0].shape)]; G = np.stack(rows); C = np.stack([P[0], *P, P[-1]]); C[0] += unit(T[0]) * 1e-3; C[-1] -= unit(T[-1]) * 1e-3
        d = np.r_[0, 0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; d = np.r_[d, d[-1]]; s.grid(part, G, np.stack(np.meshgrid(d, A * r, indexing='ij'), -1), C, paint=paint, name=name, soft=60, k=k, **o)
    def blade(s, p, h, c, sweep=0.5, t=0.1, part='body', paint='dark', side=(0, 1), name='bits', tip=0.55, **o):
        """a small fin: an aerial, a strake, a pylon; side: which way it stands"""
        if s.L and h < 0.5: return
        d = unit(side); s.wing([(p[0], p[1], p[2], c, t), (p[0] + d[0] * h, p[1] + d[1] * h, p[2] + h * sweep, c * tip, t)], name, part, paint=paint, tip=False, cn=[0, .03, .2, .6, 1], **{'k': 0.7, **o})
    def wheel(s, c, r, w, **o):
        """a tyre on its hub, on an axle across"""
        q = w / 2; s.turn(c, [(-q * .55, r * .52), (-q * .95, r * .62), (-q, r * .8), (-q * .72, r * .95), (-q * .2, r), (q * .2, r), (q * .72, r * .95), (q, r * .8), (q * .95, r * .62), (q * .55, r * .52)], 20 if not s.L else 8, paint='rubber', axis='x', name='wheel', **o)
        for sx in (-1, 1): s.turn(c, [(sx * q * .5, r * .56), (sx * q * .62, r * .5), (sx * q * .3, r * .34), (sx * q * .7, r * .16), (sx * q * .72, 0)][::sx], 14 if not s.L else 6, paint='steel', axis='x', name='wheel', **o)
    def nozzle(s, c, r, l, r1=None, n=18, depth=1.3, paint='burnt', skin=None, half=False, feather=True):
        """a jet nozzle of overlapping petals, open, with its dark inside"""
        r1 = r1 or r * 0.8; x, y, z = c; m = (n * 2 if not s.L else 12); A = np.linspace(0, 2 * math.pi, m + 1) + math.pi / 2; w = np.where(np.arange(m + 1) % 2 == 0, 1.0, 0.965 if feather and not s.L else 1.0); rows = []; P = [(0, r, 0), (l * 0.3, r * 1.0, 1), (l * 0.72, (r + r1) / 2 * 1.02, 1), (l, r1, 1)]
        for q, rr, g in P: f = 1 + (w - 1) * g; rows.append(np.stack([x + np.cos(A) * rr * f, y + np.sin(A) * rr * f, 0 * A + z + q], 1))
        G = np.stack(rows); d = np.array([q[0] for q in P]); uv = lambda q: np.stack(np.meshgrid(q, A * r, indexing='ij'), -1); cc = np.stack([0 * d + x, 0 * d + y, z + d], 1); s.grid('body', G, uv(d), cc, paint=paint, name='noz', soft=14)
        I = [(l, r1 * 0.965), (l * 0.6, (r + r1) / 2 * 0.9), (l * 0.1, r * 0.8), (-l * (depth - 1), r * 0.74)]; G = np.stack([np.stack([x + np.cos(A) * rr, y + np.sin(A) * rr, 0 * A + z + q], 1) for q, rr in I]); d = np.array([q for q, _ in I]); s.grid('body', G, uv(-d), np.stack([0 * d + x, 0 * d + y, z + d], 1), flip=True, paint='inside', name='nozin', k=0.6)
        for a, b, pa, fl in ((rows[-1], G[0], paint, 1),): s.grid('body', np.stack([a, b]), uv(np.array([0, 0.03])), np.array([x, y, z]), paint=pa, name='nozlip')
        e = G[-1]; C = np.stack([e, np.broadcast_to([x, y, e[0, 2] - 0.0], e.shape)]); s.grid('body', C, np.stack([np.stack([0 * A, A / (2 * math.pi)], 1), np.stack([0 * A + r, A / (2 * math.pi)], 1)]), np.array([x, y, e[0, 2] - 1]), paint='fan', name='nozfan', k=0.6)

    def nozzle2d(s, c, w, h, l, y1=0.12, paint='burnt'):
        """a flat nozzle that turns up and down: side walls, a wedge above and below"""
        x, y, z = c; w, h = w / 2, h / 2; bx = lambda P, sg: s.grid('body', np.array(P, float), np.stack(np.meshgrid(np.linspace(0, 1, len(P)), np.linspace(0, 1, len(P[0])), indexing='ij'), -1), np.array([x, y, z + l * 0.4]), flip=sg < 0, paint=paint if sg > 0 else 'inside', name='noz' if sg > 0 else 'nozin', soft=15)
        for sy in (1, -1):
            P = [[(x - w, y + sy * h, z), (x + w, y + sy * h, z)], [(x - w, y + sy * h * 0.97, z + l * 0.45), (x + w, y + sy * h * 0.97, z + l * 0.45)], [(x - w * 0.97, y + sy * y1, z + l * 0.9), (x, y + sy * y1, z + l), (x + w * 0.97, y + sy * y1, z + l * 0.9)]]; P[0].insert(1, (x, y + sy * h, z)); P[1].insert(1, (x, y + sy * h * 0.97, z + l * 0.45)); bx(P, 1); bx([[(a, b - sy * 0.035, q - (0 if i else 0.5)) for a, b, q in r] for i, r in enumerate(P)], -1)
        for sx in (1, -1):
            P = [[(x + sx * w, y + h, z), (x + sx * w, y - h, z)], [(x + sx * w, y + h * 0.97, z + l * 0.45), (x + sx * w, y - h * 0.97, z + l * 0.45)], [(x + sx * w, y + y1 * 1.3, z + l * 0.88), (x + sx * w, y - y1 * 1.3, z + l * 0.88)]]; bx(P, 1); bx([[(a - sx * 0.04, b, q - (0 if i else 0.5)) for a, b, q in r] for i, r in enumerate(P)], -1)
        s.grid('body', np.array([[(x - w, y + h, z - 0.45), (x + w, y + h, z - 0.45)], [(x - w, y - h, z - 0.45), (x + w, y - h, z - 0.45)]], float), np.array([[(0, 0), (0, 1)], [(1, 0), (1, 1)]], float), np.array([x, y, z - 1]), paint='fan', name='nozfan', k=0.6)
    def pod(s, x, y, z, l, r, half=False, depth=None, name='pod'):
        """a jet engine in its pod"""
        N = hull([(z, r * .9, y + r * .9, y - r * .9, None, 2, 2, x), (z + l * .08, r, y + r, y - r, None, 2, 2, x), (z + l * .4, r * 1.02, y + r * 1.02, y - r * 1.02, None, 2, 2, x), (z + l * .8, r * .84, y + r * .84, y - r * .84, None, 2, 2, x), (z + l, r * .62, y + r * .62, y - r * .62, None, 2, 2, x)], True); s.skin(N, 18, name=name); s.inlet(N, z, depth or r * .9, r * .07, end=(x, y, r * .8), seg=18, paint='metal', spin=True); s.nozzle((x, y, z + l - .02), r * .6, r * .7, r * .5, n=12, feather=False)
    def radial(s, x, y, z, r, n=9, rows=1):
        """a radial engine in the mouth of its cowling: the crankcase and its ring of finned cylinders"""
        if s.L: return s.turn((x, y, z + .3), [(0, 0), (.01, r)], 12, paint='dark')
        s.turn((x, y, z), [(-.28, 0), (-.27, r * .16), (-.1, r * .3), (.25, r * .38)], 14, paint='metal', name='eng'); s.turn((x, y, z + .42 + .3 * (rows - 1)), [(0, 0), (.005, r)], 16, paint='black', name='eng')
        for k in range(rows):
            for i in range(n):
                a = (i + k * .5) / n * 2 * math.pi; c, d = math.cos(a), math.sin(a); s.tube([(x + c * r * .3, y + d * r * .3, z + .1 + k * .28), (x + c * r * .9, y + d * r * .9, z + .1 + k * .28)], r * .15, 7, paint='fins', name='eng'); s.box((x + c * r * .93, y + d * r * .93, z + .08 + k * .28), (r * .16, r * .1, r * .26), paint='dark', name='eng', r=(0, 0, math.degrees(a) - 90))
                if not k: s.tube([(x + c * r * .2 + d * r * .09, y + d * r * .2 - c * r * .09, z - .06), (x + c * r * .9 + d * r * .09, y + d * r * .9 - c * r * .09, z - .0)], .012, 4, paint='steel', name='eng')
    # ---- what turns: propellers and gun turrets (each its own part, drawn where it belongs)
    def prop(s, id, at, r, n=3, d=1, w=.1, hub=(.28, .6), pitch=1.5, paint='prop', tip=.1, spin=None, back=.12):
        """at: where it sits, and the same one again at other engines. d: which way it turns, seen from behind (1: to the left).
        w: how wide a blade is (of r), pitch: how far a turn takes it (of its size across), hub: the spinner's radius and length"""
        for x, y, z in at:
            if hub == 'small': s.turn((x, y, z), [(-.13, 0), (-.125, .035), (-.08, .04), (-.075, .1), (-.06, .105), (.06, .105), (.1, .06), (.3, .05)], 14, paint='steel', name='spin')
            elif hub: R, l = hub; q = [(-l, 0), (-l * .93, R * .28), (-l * .75, R * .56), (-l * .5, R * .8), (-l * .2, R * .96), (0, R), (back, R), (back + .01, 0)]; s.turn((x, y, z), q, 18, paint=spin or 'dark', name='spin', k=.9)
            else: s.turn((x, y, z), [(-.42, 0), (-.41, .05), (-.3, .07), (-.28, .11), (-.12, .13), (-.1, .17), (.1, .17), (.12, .1), (.3, .1)], 14, paint='steel', name='spin')
        s.hinges['prop:' + id] = dict(hinge=at[0], dir=[0, 0, 1], at=[list(q) for q in at], r=r, n=n, turn=d)
        if s.L: return
        q0 = np.array([.0, .05, .18, .4, .7, 1.0]); th = np.array([0, .62, 1, .92, .5, 0]); V = [.07, .16, .28, .45, .62, .78, 1 - tip, 1 - tip * .5, .985, 1.0]; C = np.interp(V, [.07, .16, .3, .55, .8, .95, 1.0], [.45, .5, .92, 1.0, .9, .6, .22]) * w * r; T = np.interp(V, [0, .16, .3, .6, 1], [.9, .8, .2, .1, .06])
        for b in range(n):
            a = b / n * 2 * math.pi; rows, mid = [], []
            for v, c, t in zip(V, C, T):
                B = math.atan2(pitch * r * 2, 2 * math.pi * v * r); e = np.array([-d * math.cos(B), 0, -math.sin(B)]); m = np.array([-d * math.sin(B), 0, math.cos(B)]) * d * d; m = m if m[2] < 0 else -m
                up = [e * (.4 - u) * c + m * h * t * c * .62 for u, h in zip(q0, th)]; lo = [e * (.4 - u) * c - m * h * t * c * .38 for u, h in zip(q0[1:-1][::-1], th[1:-1][::-1])]; rows.append(np.array([*up, *lo, up[0]]) + np.array([0, v * r, 0])); mid.append(np.mean(rows[-1][:-1], 0))
            M = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]); G = np.stack(rows) @ M.T + np.asarray(at[0], float); O = np.stack(mid) @ M.T + np.asarray(at[0], float); u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(G[3], axis=0), axis=1))]; uv = np.stack([np.broadcast_to(np.array(V)[:, None] * r, G.shape[:2]), np.broadcast_to(u, G.shape[:2])], -1); k = len(V) - 4
            for g, z, pa in ((slice(0, k + 1), 0, paint), (slice(k, None), 1, 'yellow' if tip else paint)): s.grid('prop:' + id, G[g], uv[g], O[g], paint=pa, name='prop' + id, soft=60, k=.8, one=at[0][0] == 0)
    def turret(s, id, at, yaw=0, mirror=None):
        """the parts of a gun turret: (what turns, its guns). yaw: where it looks when it's drawn (180: back). mirror: the left one's name"""
        s.hinges['tur:' + id] = dict(hinge=list(at), dir=[0, 0, 1], yaw=yaw, mirror=mirror); return dict(part='tur:' + id, name='tur' + id, one=at[0] == 0), dict(part='gun:' + id, name='gun' + id, one=at[0] == 0)
    def dome(s, c, r, h, ribs=8, rings=(35, 65), base=.12, paint='pane', frame='frame', a=90, w=.02, **o):
        """a glass dome in its frame on a round base"""
        x, y, z = c
        if s.L: return s.turn(c, [(-base, r), (h * .5, r * .86), (h, 0)], 8, paint=paint, axis='y', **o)
        s.ball(c, (r, h, r), 18, 7, paint=paint, a=(0, a), k=.9, **o)
        for g in rings: q = math.radians(g); A = np.linspace(0, 2 * math.pi, 17); s.tube([(x + math.sin(q) * r * 1.006 * math.cos(t), y + math.cos(q) * h * 1.006, z + math.sin(q) * r * 1.006 * math.sin(t)) for t in A], w, 3, paint=frame, **o)
        for i in range(ribs): t = (i + .5) / ribs * 2 * math.pi; s.tube([(x + math.sin(q) * r * 1.006 * math.cos(t), y + math.cos(q) * h * 1.006, z + math.sin(q) * r * 1.006 * math.sin(t)) for q in np.radians(np.linspace(8, a, 6))], w, 3, paint=frame, **o)
        if base: s.turn((x, y, z), [(-base, r * .96), (-base, r * 1.06), (.02, r * 1.06), (.03, r * .98)], 20, paint=frame, axis='y', **o)
    def gun(s, p, l, d=-1, r=.017, jacket=.55, body=0, **o):
        """a machine gun lying along the plane, d: -1 to the front, 1 to the back"""
        if s.L: return
        x, y, z = p; q = lambda a: (x, y, z + d * a); s.tube([q(0), q(l)], r, 7, paint='dark', **o); s.tube([q(l - .1), q(l + .03)], r * 1.35, 7, paint='dark', **o)
        if jacket: s.tube([q(0), q(l * jacket)], r * 1.9, 8, paint='steel', **o)
        if body: s.box(q(-body * .4), (.11, .16, body), paint='dark', b=.01, **o)
    # ---- the cockpit: the glass over the opening in S, its frames, the tub, the seats and the crew
    def canopy(s, S, open, top, arches=(), e=2.3, bulge=0.04, seats=(), glass='glass', frame=0.05, coaming=None, hud=True, deep=0.75, rear=None, sill=0.045, tub=True):
        """top: (z, y) of the glass's highest line; arches: where its frames are; seats: (z, y of the eyes[, x])"""
        z0, z1 = open[0][0], open[-1][0]; f = PchipInterpolator(*zip(*open)); g = PchipInterpolator(*zip(*top)); nz = 7 if s.L else 26; u = 0.5 - 0.5 * np.cos(np.linspace(0, math.pi, nz)); u = (u + np.linspace(0, 1, nz)) / 2 if s.L else u; z = z0 + (z1 - z0) * u; m = 4 if s.L else 9
        edge = lambda z: S.at(z, f(np.clip(z, z0, z1)))
        def arc(z, b, off=0.0):
            E = edge(z); y1 = np.maximum(g(np.clip(z, z0, z1)), E[..., 1]); c, n = np.cos(b), np.sin(b); w = E[..., 0]; h = y1 - E[..., 1]; X = w * np.maximum(c, 0) ** (2 / e) * (1 + bulge * 4 * np.sin(b) * np.maximum(c, 0) * np.minimum(1, h / 0.3)); Y = E[..., 1] + h * np.maximum(n, 0) ** (2 / e)
            p = np.stack([X, Y, E[..., 2]], -1)
            if off: o = np.stack([X / np.maximum(w, 0.05) * h, (Y - E[..., 1]) / np.maximum(h, 0.03) * w, 0 * X], -1); p = p + o / np.maximum(1e-6, np.linalg.norm(o, axis=-1, keepdims=True)) * off
            return p
        b = np.linspace(math.pi / 2, 0, m + 1); Z, B = np.meshgrid(z, b, indexing='ij'); G = arc(Z, B); mid = np.stack([0 * z, edge(z)[:, 1] - 0.2, z], 1)
        if glass: s.grid('glass', G, np.stack([Z, B], -1), mid, paint=glass, name='glass')
        if s.L: return
        # (an open cockpit: a padded rim instead)
        if not glass: zz = z0 + (z1 - z0) * (0.5 - 0.5 * np.cos(np.linspace(0, math.pi, 22))); s.tube(edge(zz) + np.array([0, 0.008, 0]), 0.026, 6, paint='leather', name='rim', part='pit')
        fr = dict(part='pit', paint='frame', name='frame', k=0.8)
        # the sill's rail, and an arch at each frame
        if glass: zz = z0 + (z1 - z0) * (0.5 - 0.5 * np.cos(np.linspace(0, math.pi, 30))); E = edge(zz); up = arc(zz, 0 * zz + 0.0, 0.004); hi = []
        if glass: t0 = f(zz); A0 = S.at(zz, np.minimum(1, t0 + sill / 1.6)); n2 = np.array([0.0, 0.006, 0]); B2 = arc(zz, 0 * zz + np.clip(sill / np.maximum(0.12, g(zz) - E[:, 1]), 0.02, 0.5), 0.005); out = E * np.array([0, 1, 1]) - np.array([0, 0.3, 0]); O = E + np.stack([0 * zz + 0.007, 0 * zz + 0.002, 0 * zz], 1)
        if glass: s.grid('pit', np.stack([A0 + np.array([0.004, 0.001, 0]), O, B2], 1), np.stack([np.stack([zz, 0 * zz + i * 0.04], 1) for i in range(3)], 1), out, paint='frame', name='frame', k=0.8)
        for q in arches:
            w = frame / 2; rows = np.stack([arc(np.full_like(b, q - w), b, 0.001), arc(np.full_like(b, q - w), b, 0.011), arc(np.full_like(b, q + w), b, 0.011), arc(np.full_like(b, q + w), b, 0.001)]); s.grid('pit', rows, np.stack([np.stack([b, 0 * b + i * 0.03], 1) for i in range(4)]), np.array([0, edge(np.array(q))[1] - 0.2, q]), paint='frame', name='frame', soft=40, k=0.8)
            rows = np.stack([arc(np.full_like(b, q - w), b, -0.012), arc(np.full_like(b, q + w), b, -0.012)]); s.grid('pit', rows, np.stack([np.stack([b, 0 * b + i * 0.03], 1) for i in range(2)]), np.array([0, edge(np.array(q))[1] - 0.2, q]), flip=True, paint='frame', name='frame', k=0.5)
        # the tub: in over the sill, down the wall, across the floor
        if tub:
            q = z0 + (z1 - z0) * np.linspace(0.015, 0.985, 16); E = edge(q); fl = np.array([min(c[1] for c in seats) - 1.05 if seats else E[:, 1].min() - deep] * len(q)); fl = np.minimum(E[:, 1] - 0.1, np.maximum(fl, E[:, 1] - 1.3)); inn = np.maximum(0, E[:, 0] - 0.05)
            G = np.stack([E, np.stack([inn, E[:, 1] - 0.01, q], 1), np.stack([inn * 0.94, E[:, 1] * 0.45 + fl * 0.55, q], 1), np.stack([inn * 0.8, fl, q], 1), np.stack([0 * q, fl, q], 1)], 1); s.grid('pit', G, np.stack([np.broadcast_to(q[:, None], G.shape[:2]), np.broadcast_to(np.linspace(0, 1.6, 5), G.shape[:2])], -1), np.stack([0 * q, E[:, 1] + 0.3, q], 1), flip=True, paint='pit', name='tub', k=0.6)
        for i, c in enumerate(seats):
            x = c[2] if len(c) > 2 else 0.0; s.crew((x, c[1], c[0]), one=x == 0, hud=hud and i == 0, w=float(edge(np.array(c[0] - 0.75))[0]) - 0.07, sill=float(edge(np.array(c[0] - 0.6))[1]))
    def airman(s, p, one=True, w=0.4, sill=0.0, mask=False, back=1.0, panel=True, turned=False):
        """a man of the first half of the century at his eyes p: leather helmet and goggles, a jacket, a plain seat; the dials in front of him"""
        x, y, z = p; o = dict(part='pit', one=one, k=0.9); w = min(w, 0.5); f = -1 if not turned else 1; Z = lambda d: z + d * -f
        s.ball((x, y + 0.01, z), (0.112, 0.135, 0.13), seg=14, n=9, paint='leather', name='head', **o); s.ball((x, y - 0.03, Z(-0.03)), (0.083, 0.1, 0.11), seg=10, n=6, paint='face', name='head', **o)
        for sx in (-1, 1): s.ball((x + sx * 0.04, y + 0.02, Z(-0.112)), (0.036, 0.03, 0.03), seg=8, n=5, paint='visor', name='head', **o)
        s.box((x, y + 0.02, Z(-0.108)), (0.17, 0.02, 0.03), paint='leather', name='head', r=(0, 0, 0), b=0.006, **o)
        if mask: s.ball((x, y - 0.09, Z(-0.095)), (0.05, 0.055, 0.06), seg=8, n=5, paint='mask', name='head', **o)
        else: s.ball((x, y - 0.145, z + 0.0), (0.1, 0.07, 0.1), seg=10, n=6, paint='scarf', name='head', **o)
        s.ball((x, y - 0.33, z + 0.05), (0.22, 0.19, 0.15), seg=12, n=7, paint='jacket', name='torso', **o); s.ball((x, y - 0.56, z + 0.04), (0.18, 0.24, 0.15), seg=12, n=7, paint='jacket', name='torso', **o)
        for sx in (1, -1):
            X = lambda d: x + sx * d
            s.tube([(X(0.19), y - 0.24, z + 0.05), (X(0.25), y - 0.43, z + 0.0), (X(0.2), y - 0.55, Z(-0.13))], 0.065, 7, paint='jacket', name='arm', r1=0.05, part='pit', one=one); s.tube([(X(0.2), y - 0.55, Z(-0.13)), (X(0.06), y - 0.58, Z(-0.33))], 0.05, 7, paint='jacket', name='arm', r1=0.036, part='pit', one=one); s.ball((X(0.05), y - 0.57, Z(-0.36)), (0.04, 0.045, 0.05), seg=6, n=4, paint='glove', name='arm', **o)
        s.box((x, y - 0.52 + (back - 1) * 0.3, Z(0.25)), (0.44, 0.62 * back, 0.05), paint='seat', name='seat', b=0.02, **o)
        if panel and not turned:
            zz = z - 0.66; top = min(y - 0.17, sill + 0.1); s.box((x, top - 0.2, zz), (min(0.78, w * 2), 0.34, 0.05), paint='panel', name='panel', b=0.008, part='pit', one=one, k=1.2); s.box((x, top, zz - 0.05), (min(0.76, w * 2), 0.03, 0.22), paint='black', name='hood', b=0.01, **o); s.tube([(x, y - 0.95, z - 0.36), (x, y - 0.62, z - 0.37)], 0.016, 6, paint='black', name='hood', part='pit', one=one)
    def crew(s, p, one=True, hud=True, w=0.4, sill=0.0, q=1.0):
        """a pilot in his ejection seat at his eyes p; the instrument panel, its hood and the head-up display in front of him"""
        if s.old: return s.airman(p, one, w, sill, **(s.old if isinstance(s.old, dict) else {}))
        x, y, z = p; o = dict(part='pit', one=one, k=0.9); oo = dict(part='pit', one=False, k=0.8); w = min(w, 0.5)
        h = dict(seg=12, n=8); s.ball((x, y + 0.02, z), (0.135, 0.15, 0.155), paint='helmet', name='head', **h, **o); s.ball((x, y - 0.005, z - 0.012), (0.139, 0.115, 0.156), paint='visor', name='head', a=(52, 112), b=(205, 335), seg=8, n=4, part='pit', one=one, k=0.9)
        s.ball((x, y - 0.095, z - 0.1), (0.06, 0.07, 0.075), seg=8, n=6, paint='mask', name='head', **o); s.tube([(x + 0.02, y - 0.13, z - 0.14), (x + 0.07, y - 0.24, z - 0.17), (x + 0.1, y - 0.36, z - 0.12)], 0.018, 6, paint='mask', name='head', part='pit', one=one)
        s.ball((x, y - 0.33, z + 0.06), (0.21, 0.2, 0.15), seg=12, n=7, paint='suit', name='torso', **o); s.ball((x, y - 0.56, z + 0.04), (0.18, 0.24, 0.15), seg=12, n=7, paint='suit', name='torso', **o); s.box((x, y - 0.44, z - 0.09), (0.2, 0.26, 0.05), paint='vest', name='torso', b=0.015, **o)
        for sx in (1, -1) if one else (1, -1):
            X = lambda d: x + sx * d
            s.tube([(X(0.19), y - 0.24, z + 0.05), (X(0.25), y - 0.43, z + 0.0), (X(0.235), y - 0.55, z - 0.11)], 0.06, 7, paint='suit', name='arm', r1=0.045, part='pit', one=one); s.tube([(X(0.235), y - 0.55, z - 0.11), (X(0.2), y - 0.58, z - 0.3)], 0.045, 7, paint='suit', name='arm', r1=0.034, part='pit', one=one); s.ball((X(0.195), y - 0.575, z - 0.34), (0.042, 0.04, 0.055), seg=6, n=4, paint='glove', name='arm', **o)
            s.tube([(X(0.1), y - 0.74, z - 0.02), (X(0.15), y - 0.68, z - 0.42), (X(0.14), y - 1.0, z - 0.6)], 0.08, 7, paint='suit', name='arm', r1=0.055, part='pit', one=one)
        # the seat: headrest, back, side rails, pan
        s.box((x, y - 0.0, z + 0.25), (0.3, 0.24, 0.14), paint='seat', name='seat', b=0.03, taper=(0.8, 0.7), **o); s.box((x, y - 0.5, z + 0.27), (0.44, 0.8, 0.12), paint='seat', name='seat', b=0.02, **o); s.box((x, y - 0.86, z + 0.02), (0.44, 0.12, 0.5), paint='seat', name='seat', b=0.02, **o)
        s.box((x, y + 0.135, z + 0.22), (0.12, 0.035, 0.03), paint='yellow', name='seat', b=0.008, **o)
        # the panel under its hood, the consoles, the stick
        zz = z - 0.72; top = min(y - 0.16, sill + 0.14); s.box((x, top - 0.26, zz - 0.02), (min(0.86, w * 2), 0.42, 0.08), paint='panel', name='panel', r=(-12, 0, 0), b=0.01, part='pit', one=one, k=1.3); s.box((x, top - 0.03, zz - 0.1), (min(0.8, w * 2 - 0.04), 0.07, 0.34), paint='black', name='hood', b=0.03, taper=(0.72, 0.85), **o)
        if hud: s.box((x, top + 0.02, zz - 0.06), (0.15, 0.07, 0.2), paint='black', name='hood', b=0.02, **o); s.box((x, top + 0.13, zz - 0.07), (0.16, 0.19, 0.008), 'glass', 'glass', 'glass', r=(-32, 0, 0), one=one)
        s.box((x + max(0.28, w - 0.1), y - 0.62, z - 0.25), (0.16, 0.1, 0.9), paint='panel', name='console', b=0.01, **oo) if one else None
        s.tube([(x, y - 0.95, z - 0.36), (x, y - 0.72, z - 0.36), (x, y - 0.6, z - 0.38)], 0.02, 6, paint='black', name='hood', part='pit', one=one)

def rot(x=0, y=0, z=0):
    x, y, z = (math.radians(q) for q in (x, y, z)); cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    return np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]) @ np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
