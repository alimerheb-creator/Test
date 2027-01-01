# Looks at a gun from its six sides, as paint_bake.py does at a vehicle: python tools/blender/gun_bake.py <kind> <folder>
# (<folder>/<kind>.gun.json comes from gun_export.mjs). The side you see in first person (the left one, the top and the
# back) gets the most of the picture, and the receiver and grip next to your eye a closer view of their own.
import json, sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paint_bake as B
SIDES = [(0, -1, 1.0), (0, 1, 0.5), (1, 1, 1.15), (1, -1, 0.45), (2, 1, 1.2), (2, -1, 0.6)]
NEAR = {'ar': [-0.15, -0.18, 0.16, 0.1], 'smg': [-0.15, -0.18, 0.22, 0.09], 'lmg': [-0.16, -0.16, 0.17, 0.09], 'sniper': [-0.15, -0.16, 0.16, 0.06], 'shotgun': [-0.13, -0.14, 0.15, 0.06]}
PX = {'pistol': 0.36e6, 'rpg': 0.5e6, 'stinger': 0.42e6, 'kornet': 0.42e6, 'ar': 0.9e6}

def views(M):
    C = []
    for part, m in M.items():
        if not len(m['tri']): continue
        T = m['pos'][m['tri']]; N = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); k = np.argmax(np.abs(N), 1); up = np.take_along_axis(N, k[:, None], 1)[:, 0]
        for ax, sg, z in SIDES:
            s = (k == ax) & (up * sg > 0); Q = T[s][:, :, list(B.AX[ax])]
            if not s.any(): continue
            box = NEAR.get(kind) if part == 'body' and ax == 0 and sg < 0 else None
            if box:
                n = ((Q >= box[:2]) & (Q <= box[2:])).all((1, 2)); q = Q[n].reshape(-1, 2); C.append(dict(part=part, ax=ax, sg=sg, lo=q.min(0).tolist(), hi=q.max(0).tolist(), k=1.7, mir=False, box=True)); Q = Q[~n]
            q = Q.reshape(-1, 2)
            if len(q): C.append(dict(part=part, ax=ax, sg=sg, lo=q.min(0).tolist(), hi=q.max(0).tolist(), k=z, mir=False))
    return C

if __name__ == '__main__':
    kind, folder = sys.argv[1:3]; D = json.load(open(f'{folder}/{kind}.gun.json'))
    M = {p: dict(pos=np.array(d['pos'], float).reshape(-1, 3), tri=np.array(d['tri'], np.int64).reshape(-1, 3), mat=np.array(d['mat'], np.uint8)) for p, d in D['parts'].items()}
    C = views(M); W, H, s = B.pack(C, PX.get(kind, 0.72e6), range(512, 1281, 128), 4000.0); print(kind, W, H, 'points a millimetre %.2f' % (s / 1000), 'views', len(C))
    B.shoot(kind, folder, C, W, H, s, lambda: [(p, B.mesh(m, [], 20000, True)) for p, m in M.items() if len(m['tri'])], 0.0016, 0.014)
