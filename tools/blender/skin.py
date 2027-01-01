# How the bones move the glove: each corner's share of each of the 16 bones, and the glove bent by them
import numpy as np
from grips import NAMES, bones
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def weights(v, J, RAD):
    W = np.zeros((len(v), 16)); near = []; par = []
    for n in NAMES:  # how far from each finger, and how far along it (in bones: 1.5 is halfway along the second)
        best = np.full(len(v), 9.); s = np.zeros(len(v))
        for i in range(3):
            a, b = J[n][i], J[n][i + 1]; d = b - a; L2 = d @ d; t = ((v - a) @ d) / L2; tc = np.clip(t, 0 if i else -2, 1 if i < 2 else 2); q = np.linalg.norm(v - a - np.clip(t, 0, 1)[:, None] * d, axis=1) - (RAD[n][i] + (RAD[n][i + 1] - RAD[n][i]) * np.clip(t, 0, 1)); m = q < best; best[m] = q[m]; s[m] = (i + tc)[m]
        near.append(best); par.append(s)
    near = np.stack(near, 1); share = np.exp(-np.maximum(near, 0) / .0022); share[:, 4] *= .9; share /= share.sum(1, keepdims=True) + 1e-9
    for k, n in enumerate(NAMES):
        L = [np.linalg.norm(J[n][i + 1] - J[n][i]) for i in range(3)]; s = par[k]; w = .0068
        if n == 'thumb': root = smooth(.10, .85, s) * smooth(.016, .003, near[:, k])   # the ball of the thumb follows it softly
        else: root = smooth(-.013 / L[0], .010 / L[0], s)
        one = smooth(1 - w / L[0], 1 + w / L[1], s); two = smooth(2 - w / L[1], 2 + w / L[2], s); own = share[:, k] * root
        W[:, 1 + k * 3] += own * (1 - one); W[:, 2 + k * 3] += own * one * (1 - two); W[:, 3 + k * 3] += own * two
    W[:, 0] = np.maximum(0, 1 - W.sum(1)); return W / W.sum(1, keepdims=True)
def bend(v, W, J, q):
    o = np.zeros_like(v)
    for k, (R, p, p0) in enumerate(bones(J, np.array(q))): o += W[:, k:k + 1] * ((v - p0) @ R.T + p)
    return o
