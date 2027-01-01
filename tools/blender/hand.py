# The gloved hand in js/hands.js, sculpted in code and finished in Blender (bpy): a detailed sculpt (seams, stitching,
# knuckle guard, leather palm, wrist strap), a light mesh over it, and the sculpt's detail baked into three pictures.
#   python tools/blender/hand.py <out folder>      (needs: pip install bpy scikit-image scipy pillow)
# A right hand lying flat, in metres: fingers along +y, the back of the hand up (+z), the thumb toward -x, the wrist at the
# origin. Bones: 0 the palm, then three to each of index, middle, ring, little, thumb. tools/blender/grips.py bends it
# round each gun; the left hand is this one mirrored.
import sys, json, math, numpy as np
from skimage import measure

OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
R = 1.07  # the glove's thickness over the finger
J = {  # joints, and the radius at each
    'index':  [(-.030, .091, .003), (-.0335, .134, .002), (-.0355, .161, .000), (-.0365, .183, -.002)],
    'middle': [(-.0085, .096, .005), (-.009, .143, .004), (-.0092, .174, .002), (-.0094, .197, .000)],
    'ring':   [(.0125, .091, .003), (.0155, .134, .002), (.0172, .163, .000), (.0182, .186, -.002)],
    'little': [(.0315, .080, -.001), (.0375, .115, -.002), (.0405, .137, -.003), (.0420, .156, -.005)],
    'thumb':  [(-.020, .022, -.009), (-.050, .055, -.016), (-.068, .086, -.019), (-.079, .112, -.020)]}
RAD = {'index': (.0112, .0102, .0094, .0078), 'middle': (.0115, .0104, .0096, .0080), 'ring': (.0110, .0099, .0091, .0076), 'little': (.0099, .0088, .0081, .0068), 'thumb': (.0160, .0132, .0118, .0092)}
NAMES = ['index', 'middle', 'ring', 'little', 'thumb']
J = {k: [np.array(p) for p in v] for k, v in J.items()}; RAD = {k: [r * R for r in v] for k, v in RAD.items()}

def cone(P, a, b, ra, rb, flat=1.0):  # a rounded cone from a to b; flat: squashed along z
    d = b - a; q = P - a; t = np.clip((q @ d) / (d @ d), 0, 1); w = q - t[..., None] * d
    w = w * np.array([1, 1, 1 / flat], P.dtype)
    return np.sqrt((w * w).sum(-1)) - (ra + (rb - ra) * t), t
def sm(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def bump(x, w): return np.exp(-(x / w) ** 2)
def noise(P, f, seed):  # cheap smooth noise: a few crossed waves
    r = np.random.RandomState(seed); o = 0
    for _ in range(5): d = r.normal(size=3); d /= np.linalg.norm(d); o = o + np.sin((P @ (d * f * r.uniform(.6, 1.5)).astype(P.dtype)) + r.uniform(0, 6.28))
    return o / 5

def hand(P, detail):
    """distance to the hand at the points P; with detail, also its colour zone: 0 cloth, 1 leather, 2 guard, 3 strap, 4 seam, 5 stitch"""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    zone = np.zeros(x.shape, np.int8) if detail else None
    # the palm: the four bones of the hand under a skin, thicker at the heel and below the thumb
    wrist = np.array([0., -.004, -.004]); D = None
    for n, wx in (('index', -.017), ('middle', -.005), ('ring', .008), ('little', .019)):
        d, _ = cone(P, np.array([wx, .004, -.003]), J[n][0] + np.array([0, -.004, -.002]), .0165, RAD[n][0] * 1.10); D = d if D is None else sm(D, d, .011)
    D = sm(D, cone(P, np.array([.022, .016, -.011]), np.array([.029, .062, -.009]), .0145, .0115)[0], .012)   # the heel, little finger's side
    D = sm(D, cone(P, np.array([-.014, .014, -.011]), J['thumb'][1], .0165, RAD['thumb'][1])[0], .012)     # the ball of the thumb
    # the web between thumb and index
    D = sm(D, cone(P, np.array([-.034, .052, -.009]), np.array([-.026, .078, -.003]), .0095, .0105)[0], .014)
    # the wrist and the cuff
    D = sm(D, cone(P, np.array([0, .006, -.003]), np.array([0, -.060, -.002]), .0275, .0265, .76)[0], .010)
    F = None; tip = []
    for n in NAMES:
        f = None
        for i in range(3):
            d, t = cone(P, J[n][i], J[n][i + 1], RAD[n][i], RAD[n][i + 1]); f = d if f is None else sm(f, d, .002)
        tip.append(f); D = sm(D, f, .0055 if n != 'thumb' else .008)
    D = np.maximum(D, -.058 - y)   # (closed where the sleeve goes over it)
    if not detail: return D, None
    up = z > -.002
    # the cloth: puckers between the joints, folds on the inside of each
    D = D + noise(P, 260, 3) * .00022 + noise(P, 700, 4) * .00010
    fin = np.stack(tip, -1); own = fin.argmin(-1); near = fin.min(-1)
    for k, n in enumerate(NAMES):
        on = (own == k) & (near < .004)
        for i in ((1, 2) if n != 'thumb' else (1, 2)):
            a = (J[n][i + 1] - J[n][i - 1]); a /= np.linalg.norm(a); s = (P - J[n][i]) @ a
            back = np.clip((z - J[n][i][2]) / RAD[n][i], -1, 1)
            # pleats over the joint on the back, two creases under it
            D = D + on * (back > 0) * back * (.00055 * np.cos(s * 2 * math.pi / .0046) * bump(s, .0085))
            D = D + on * (back < 0) * -back * (.0009 * (bump(s - .002, .0011) + bump(s + .003, .0011)))
        # the seams down both sides of the finger, and the cap sewn over its tip
        a0, a1 = J[n][0], J[n][3]; ax = (a1 - a0) / np.linalg.norm(a1 - a0); q = P - a0; s = q @ ax; L = np.linalg.norm(a1 - a0)
        side = np.abs(z - (a0[2] + (a1[2] - a0[2]) * np.clip(s / L, 0, 1)) + .0015)
        g = on * (s > .012) * (s < L - .003)
        D = D + g * .0007 * bump(side, .00075); zone[g & (side < .0007)] = 4
        c = s - (L - .015); D = D + on * .0006 * bump(c, .0007); zone[on & (np.abs(c) < .0007)] = 4
        zone[on & (c > .0007) & ~up] = 1
        zone[on & (s > .010) & (z < a0[2] - .0055) & (zone == 0)] = 1
        # a moulded pad over the middle bone of each finger
        if n != 'thumb':
            m = (J[n][0] + J[n][1]) / 2 + np.array([0, .003, RAD[n][0] * .93]); e = (P - m) / np.array([.0062, .0125, .0042]); r = np.sqrt((e * e).sum(-1)); pad = (r - 1) * .0042
            on2 = pad < np.minimum(D, 1); D = np.minimum(D, pad + .0003 * np.cos((P[..., 1] - m[1]) * 2 * math.pi / .0052)); zone[on2] = 2
    # the leather palm, its edge turned and stitched
    inside = (y < .088) & (y > -.006) & (z < -.010) & (near > .002)
    zone[inside & (zone == 0)] = 1
    edge = np.abs(z + .010) * ((y < .084) & (y > -.004)); D = D + ((y < .084) & (y > -.004) & (near > .0015)) * .0007 * bump(z + .010, .0008)
    zone[(np.abs(z + .010) < .0006) & (y < .084) & (y > -.004) & (near > .0015)] = 4
    st = (np.abs(z + .0078) < .00045) & (y < .084) & (y > -.004) & (near > .0015) & (np.mod(y, .0034) < .0021); D = D - st * .0003; zone[st] = 5
    # padded panels across the palm
    pl = inside * (.0006 * bump(np.abs(y - .050 - .25 * x), .0012) + .0006 * bump(np.abs(y - .072 - .12 * x), .0012)); D = D + pl
    # the knuckle guard: a moulded shell over the four knuckles, ribbed, with its flange sewn down
    K = None
    for n in NAMES[:4]:
        c = J[n][0] + np.array([0, -.004, RAD[n][0] * .62]); e = (P - c) / np.array([.0118, .0175, .0100]); d = (np.sqrt((e * e).sum(-1)) - 1) * .0100; K = d if K is None else sm(K, d, .0035)
    K = K + .0005 * bump(np.mod(y + .15 * np.abs(x), .0075) - .00375, .0007)
    fl = np.abs(D - .0006) - .0007; rim = (K < .0035) & up; D2 = np.where(rim, np.minimum(D, np.maximum(D - .0011, K - .0035)), D); zone[rim & (D2 < D)] = 2; D = D2
    on2 = (K < D) & up; D = np.minimum(D, np.where(up, K, 1)); zone[on2] = 2
    # quilting on the back of the hand
    bk = up & (y > .012) & (y < .068) & (near > .003)
    D = D + bk * .0006 * (bump(np.mod(y + .55 * x, .017) - .0085, .0009))
    # the cuff: an elastic band, and the strap over it with its tab
    cu = y < -.004; D = D + cu * (.0005 * np.cos(y * 2 * math.pi / .0042)) * (y > -.016)
    sb = (y < -.018) & (y > -.043); rr = np.minimum(1, np.minimum(y + .043, -.018 - y) / .0012)
    D = D - sb * rr * .0024; zone[sb] = 3
    tb = sb & up & (x > -.013) & (x < .016) & (y < -.021) & (y > -.040); rt = np.minimum(1, np.minimum(np.minimum(x + .013, .016 - x), np.minimum(y + .040, -.021 - y)) / .0009); D = D - tb * rt * .0016; zone[tb & (rt < 1)] = 5
    zone[tb & (rt >= 1)] = 2
    return D, zone

lo, hi = np.array([-.108, -.064, -.046]), np.array([.060, .211, .034])
def some(a): return hand(a[0], a[1])
def mesh(step, detail, pool):
    ax = [np.arange(lo[i], hi[i], step, np.float32) for i in range(3)]; size = [len(a) for a in ax]
    # first roughly, then finely only near the skin
    k = 5; C = np.stack(np.meshgrid(*[a[::k] for a in ax], indexing='ij'), -1); rough, _ = hand(C, False)
    near = np.repeat(np.repeat(np.repeat(rough, k, 0), k, 1), k, 2)[:size[0], :size[1], :size[2]]; near = np.pad(near, [(0, size[i] - near.shape[i]) for i in range(3)], mode='edge')
    out = near.copy(); Z = np.zeros(size, np.int8); idx = np.argwhere(np.abs(near) < .0045 + k * step)
    parts = np.array_split(idx, 48); P = [np.stack([ax[i][q[:, i]] for i in range(3)], -1) for q in parts]
    for q, (d, z) in zip(parts, pool.imap(some, [(a, detail) for a in P])):
        out[q[:, 0], q[:, 1], q[:, 2]] = d
        if detail: Z[q[:, 0], q[:, 1], q[:, 2]] = z
    v, f, n, _ = measure.marching_cubes(out, 0, spacing=(step,) * 3, allow_degenerate=False)
    i = np.clip(np.round(v / step).astype(int), 0, np.array(size) - 1); return v + lo, f, Z[i[:, 0], i[:, 1], i[:, 2]]
if __name__ == '__main__':
    from multiprocessing import Pool
    with Pool(4) as pool:
        hv, hf, hz = mesh(float(sys.argv[2]) if len(sys.argv) > 2 else .00052, True, pool); print('sculpt', len(hv), 'corners')
        lv, lf, _ = mesh(.0022, False, pool); print('base', len(lf), 'triangles')
    np.savez(OUT + '/hand.npz', hv=hv, hf=hf, hz=hz, lv=lv, lf=lf)
    json.dump({'J': {k: [p.tolist() for p in v] for k, v in J.items()}, 'RAD': RAD}, open(OUT + '/hand.json', 'w'))
