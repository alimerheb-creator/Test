# Bends the hand of hand.py round each shape a soldier holds: finds the finger angles at which the glove touches the shape
# without going into it, the forearm coming from where the arm really is. In the gun's own frame (x right, y up, z back).
# The left hand's grips are found for a right hand in a mirror (x turned round).
import json, sys, math, numpy as np
from scipy.optimize import least_squares
NAMES = ['index', 'middle', 'ring', 'little', 'thumb']
def load(folder):
    d = json.load(open(folder + '/hand.json')); return {k: np.array(v) for k, v in d['J'].items()}, d['RAD']
def rot(a, t):
    a = a / np.linalg.norm(a); c, s = math.cos(t), math.sin(t); x, y, z = a
    return np.array([[c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s], [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s], [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)]])
def rv(v): t = np.linalg.norm(v); return np.eye(3) if t < 1e-9 else rot(v, t)
X, Z = np.array([1., 0, 0]), np.array([0, 0, 1.])
# the way the thumb bends: toward the fingers and the palm
def axes(J):
    t = J['thumb']; d = t[3] - t[1]; d /= np.linalg.norm(d); m = np.array([.75, .1, -.65]); a = np.cross(d, m); return a / np.linalg.norm(a)
# angles: palm turn (3), palm place (3), four fingers of (knuckle, middle, tip) and spread (4), thumb (3 at the root, 1, 1)
def bones(J, q):
    """for each of the 16 bones: its turn R and the place of its joint (rest joint p0 -> p)"""
    B = [(rv(q[0:3]), q[3:6], np.zeros(3))]; R0 = B[0][0]; T = axes(J)
    for k, n in enumerate(NAMES[:4]):
        R, p, p0 = R0, q[3:6], np.zeros(3); a = q[6 + k * 3:9 + k * 3]; sp = q[18 + k]
        for i in range(3): p = p + R @ (J[n][i] - p0); p0 = J[n][i]; R = R @ (rot(Z, sp) @ rot(X, -a[0]) if i == 0 else rot(X, -a[i])); B.append((R, p, p0))
    R, p, p0 = R0, q[3:6], np.zeros(3)
    for i in range(3): p = p + R @ (J['thumb'][i] - p0); p0 = J['thumb'][i]; R = R @ (rv(q[22:25]) if i == 0 else rot(T, q[24 + i])); B.append((R, p, p0))
    return B
def along(J, B, n, i, t): k = 1 + NAMES.index(n) * 3 + i; R, p, p0 = B[k]; return p + R @ (J[n][i] + (J[n][i + 1] - J[n][i]) * t - p0)
def box(c, h, r=.006, rake=0.):
    c, h = np.array(c, float), np.array(h, float) - r; M = rot(X, rake)
    def f(p): q = np.abs(M @ (p - c)) - h; return np.linalg.norm(np.maximum(q, 0)) + min(q.max(), 0) - r
    return f
def union(*s): return lambda p: min(f(p) for f in s)

def fit(J, RAD, shape, start, tips, arm, wrap=('index', 'middle', 'ring', 'little'), palm=(), hold=None, rest=None, squeeze=.0012, arm_hold=.55):
    """tips: {finger: place of its tip}; arm: the way from the wrist to the elbow; palm: places on the palm (hand frame) that touch"""
    hold = hold or shape; q0 = np.array(start, float); rest = q0.copy() if rest is None else rest; arm = np.array(arm, float) / np.linalg.norm(arm)
    lo = np.full(27, -9.); hi = np.full(27, 9.)
    for k in range(4): lo[6 + k * 3:9 + k * 3] = (-.25, 0, 0); hi[6 + k * 3:9 + k * 3] = (1.65, 1.9, 1.25); lo[18 + k], hi[18 + k] = -.22, .22
    lo[22:25] = -1.1; hi[22:25] = 1.1; lo[25:27] = (-.3, -.35); hi[25:27] = (1.0, 1.3)
    def cost(q):
        B = bones(J, q); e = []
        for n in NAMES:
            for i in range(3):
                for t in (.15, .5, .85):
                    d = shape(along(J, B, n, i, t)) - (RAD[n][i] + (RAD[n][i + 1] - RAD[n][i]) * t) + squeeze; e.append(min(d, 0) * 260)
                    if n in wrap and i > 0: e.append(max(d, 0) * (70 if t > .2 else 20))
                    elif n in wrap: e.append(max(d, 0) * 10)
        for p in palm: d = hold(q[3:6] + B[0][0] @ np.array(p)) + .0010; e += [max(d, 0) * 90, min(d, 0) * 200]
        for n, w in tips.items():
            g, i, t = w if isinstance(w[0], tuple) else (w, 2, 1.)
            e += list((along(J, B, n, i, t) - np.array(g)) * 75)
        e += list((B[0][0] @ np.array([0, -1., 0]) - arm) * arm_hold)
        for a in range(4): e += [(q[8 + a * 3] - .62 * q[7 + a * 3]) * .22, q[18 + a] * .5]
        for a in range(3): e += [(q[6 + a * 3] - q[9 + a * 3]) * .10, (q[7 + a * 3] - q[10 + a * 3]) * .12]
        # fingers side by side, not through each other
        for a, b in (('index', 'middle'), ('middle', 'ring'), ('ring', 'little')):
            for i, t in ((0, 1.), (1, 1.), (2, .8)): d = np.linalg.norm(along(J, B, a, i, t) - along(J, B, b, i, t)) - (RAD[a][i + 1] + RAD[b][i + 1]) * .93; e.append(min(d, 0) * 120)
        for i, t in ((1, .5), (2, .2), (2, .9)):
            pt = along(J, B, 'thumb', i, t)
            for n in NAMES[:4]:
                for ii in range(3):
                    for tt in (.2, .8): d = np.linalg.norm(pt - along(J, B, n, ii, tt)) - (RAD['thumb'][i] + RAD[n][ii]) * .9; e.append(min(d, 0) * 110)
        e += list((q[22:27] - rest[22:27]) * .05); return np.array(e)
    s = least_squares(cost, np.clip(q0, lo + 1e-6, hi - 1e-6), bounds=(lo, hi), max_nfev=140, x_scale='jac'); return s.x, (s.fun ** 2).sum(), cost
def frame(y, z):  # the palm's turn from where its fingers point (y) and where its back faces (z)
    y = np.array(y, float); y /= np.linalg.norm(y); z = np.array(z, float); z -= y * (y @ z); z /= np.linalg.norm(z); M = np.stack([np.cross(y, z), y, z], 1)
    t = math.acos(np.clip((np.trace(M) - 1) / 2, -1, 1)); w = np.array([M[2, 1] - M[1, 2], M[0, 2] - M[2, 0], M[1, 0] - M[0, 1]]); return w / (2 * math.sin(t)) * t if 1e-6 < t < math.pi - 1e-4 else w * 0
def start(y, z, at, flex=(.7, 1.1, .6), thumb=(0, 0, 0, .2, .2)):
    w = frame(y, z); k = np.array([0, .088, -.014]); return np.concatenate([w, np.array(at, float) - rv(w) @ k, np.tile(flex, 4), np.zeros(4), thumb])

def other(J, RAD):
    """the hand already on the pistol, in the mirror (known once its own grip is found)"""
    try: q = np.array(json.load(open(sys.argv[1] + '/grips.json'))['grip']['raw'])
    except (OSError, KeyError): return lambda p: 9.
    B = bones(J, q); M = np.array([-1., 1, 1]); A, D_, RA, RB = [], [], [], []
    def add(a, b, ra, rb): A.append(a * M); D_.append((b - a) * M); RA.append(ra); RB.append(rb)
    for n in NAMES:
        for i in range(3): add(along(J, B, n, i, 0), along(J, B, n, i, 1), RAD[n][i], RAD[n][i + 1])
        if n != 'thumb': add(q[3:6] + B[0][0] @ (J[n][0] * np.array([.55, .05, 1])), along(J, B, n, 0, 0), .0165, RAD[n][0] * 1.1)
    A, D_, RA, RB = map(np.array, (A, D_, RA, RB)); L = (D_ * D_).sum(1)
    def f(p): w = p - A; t = np.clip((w * D_).sum(1) / L, 0, 1); return (np.linalg.norm(w - t[:, None] * D_, axis=1) - (RA + (RB - RA) * t)).min()
    return f
def all_grips(J, RAD):
    fit = lambda *a, **k: (a, k)  # (only says what to find; found() does it)
    G = {}; rake = .33; up = box((0, -.018, -.02), (.0205, .030, .16), .005)
    PALM = [(-.018, .074, -.016), (.004, .074, -.016), (.024, .060, -.017), (.018, .030, -.022)]
    # the pistol grip: its front at y = -0.09 is z = 0; the trigger guard in front of it, the receiver over it
    def grip(w, dep, h=.06): return box((0, -.105 + .004, dep / 2 + .005), (w, h, dep / 2), .010, rake)
    guard = box((0, -.0715, -.030), (.006, .003, .030), .002); gp = grip(.0185, .049)  # (the bar under the trigger; the grip)
    G['grip'] = fit(J, RAD, union(gp, up, guard), start((.30, -.25, -.9), (.9, 0, .35), (.033, -.090, .030), (.9, 1.1, .6), (0, -.9, .1, .3, .4)),
        {'index': (.0015, -.0575, -.024), 'thumb': (-.0285, -.0575, -.004)}, (.10, -.16, .30), ('middle', 'ring', 'little'), PALM[1:], gp)
    # the handguard, from under it (two widths), the bottom of it at y = 0, the middle of the hand at z = 0; in the mirror
    for n, w in (('fore', .0285), ('wide', .036)):
        s = box((0, .032, 0), (w, .032, .3), .008)
        G[n] = fit(J, RAD, s, start((-.8, .12, -.6), (.05, -1, .1), (-.006, -.014, -.004), (.35, 1.0, .5), (.2, .5, -.3, .1, .1)),
            {'thumb': (w + .0105, .017, -.052)}, (.20, -.24, .34), NAMES[:4], [(-.018, .072, -.016), (.004, .074, -.016), (.022, .060, -.017)])
    # a broad flat thing carried on the palm, its edge against the thumb
    G['tray'] = fit(J, RAD, box((-.034, .03, 0), (.070, .03, .3), .008), start((-.8, .12, -.6), (.05, -1, .1), (-.006, -.014, -.004), (.05, .1, .05), (.2, .5, -.3, .1, .1)),
        {'thumb': (.0465, .017, -.052)}, (.20, -.24, .34), NAMES[:4], [(-.018, .072, -.016), (.004, .074, -.016), (.022, .060, -.017)])
    # the other hand round the pistol and the hand on it: the heel of it on the bare side of the grip, the thumb along the frame
    fist = union(gp, up, guard, other(J, RAD)); k0 = box((0, -.100, .012), (.038, .030, .044), .016, rake)
    G['wrap'] = fit(J, RAD, fist, start((.10, -.30, -.95), (.95, .1, .1), (.043, -.100, -.006), (.85, 1.0, .5), (0, -.2, .1, .1, .1)),
        {'thumb': (.0315, -.046, -.046), 'index': (-.030, -.086, -.030)}, (.22, -.26, .36), NAMES[:4], [(-.018, .074, -.016), (.018, .030, -.022)], k0, arm_hold=.9)
    # a magazine, held from under (its middle at the origin)
    mag = box((0, 0, 0), (.0125, .075, .031), .004, .1)
    G['mag'] = fit(J, RAD, mag, start((-.45, .1, -.85), (.85, -.35, .1), (.028, -.012, .004), (.6, 1.1, .6), (0, -.2, .3, .2, .2)),
        {'thumb': (.0235, .030, -.012)}, (.22, -.30, .26), NAMES[:4], PALM[:3])
    return G
def quats(J, q):
    B = bones(J, q); out = []
    for k, (R, p, p0) in enumerate(B):
        par = np.eye(3) if k == 0 else B[0][0] if (k - 1) % 3 == 0 else B[k - 1][0]; M = par.T @ R; t = math.acos(np.clip((np.trace(M) - 1) / 2, -1, 1)); w = np.array([M[2, 1] - M[1, 2], M[0, 2] - M[2, 0], M[1, 0] - M[0, 1]])
        n = np.linalg.norm(w); w = w / n if n > 1e-9 else X; out.append([*(w * math.sin(t / 2)), math.cos(t / 2)])
    return out
def found(job):
    n, seed = job; a, k = all_grips(*load(sys.argv[1]))[n]; a = list(a); r = np.random.RandomState(seed)
    if seed: a[3] = a[3] + r.normal(size=27) * np.r_[[.25] * 3, [.006] * 3, [.25] * 12, [.05] * 4, [.35] * 5]
    r = globals()['fit'](*a, **k); return n, r[0], r[1]
if __name__ == '__main__':
    from multiprocessing import Pool
    f = sys.argv[1]; J, RAD = load(f); out = {}
    names = sys.argv[2].split(',') if len(sys.argv) > 2 else list(all_grips(J, RAD))
    try: out = json.load(open(f + '/grips.json'))
    except OSError: pass
    with Pool(4) as pool: done = pool.map(found, [(n, k) for n in names for k in range(4)], chunksize=1)   # four starts each, the best one kept
    for n, q, c in [min((d for d in done if d[0] == n), key=lambda d: d[2]) for n in names]: print(n, 'left over', round(c, 3), 'fingers', np.degrees(q[6:18]).round().astype(int).tolist(), 'thumb', np.degrees(q[22:27]).round().astype(int).tolist()); out[n] = {'q': quats(J, q), 'p': q[3:6].tolist(), 'raw': q.tolist()}
    json.dump(out, open(f + '/grips.json', 'w'))
