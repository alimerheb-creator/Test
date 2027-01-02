# Builds one of the game's planes in Blender: its shape (fleet.py, with kit.py), how the light falls into its corners
# (baked with Cycles), its paint (paint.py), and packs it for the game.
#   <python with bpy> tools/planes/make.py <plane> <folder> [--look] [--size 1024]
# Writes <folder>/<plane>.json (the model and its pictures, ready for the game) and, with --look, <plane>-look.png.
import base64, io, json, math, os, sys, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit, fleet, paint, era, cars
from scipy import ndimage

def weld(K):
    """{moving part: the whole mesh: corners (place, normal, panel place, piece), triangles}"""
    out = {}
    for part in dict.fromkeys(g['part'] for g in K.g):
        gs = [g for g in K.g if g['part'] == part]; V = []; F = []; UV = []; G = []; o = 0
        for i, g in enumerate(gs): V.append(g['V']); F.append(g['F'] + o); UV.append(g['uv']); G.append(np.full(len(g['V']), i)); o += len(g['V'])
        V = np.concatenate(V); F = np.concatenate(F); UV = np.concatenate(UV); G = np.concatenate(G); P = V[F]; fn = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); area = np.linalg.norm(fn, axis=1, keepdims=True); un = fn / area
        # (corners in one place shade as one wherever the faces meet at less than the soft angle; on the middle line the
        # mirror image counts too)
        key = np.round(V * 2000).astype(np.int64); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); c = inv[F].ravel(); fi = np.repeat(np.arange(len(F)), 3); order = np.argsort(c, kind='stable'); c2 = c[order]; f2 = fi[order]; st = np.searchsorted(c2, np.arange(inv.max() + 2))
        one = np.array([g['one'] for g in gs]); soft = np.cos(np.radians(np.array([g['soft'] for g in gs]))); gf = G[F[:, 0]]; N = np.zeros((len(F) * 3, 3)); midv = np.abs(V[:, 0]) < 1e-4
        ang = np.stack([np.arccos(np.clip(((a - b) * (d - b)).sum(1) / np.maximum(1e-12, np.linalg.norm(a - b, axis=1) * np.linalg.norm(d - b, axis=1)), -1, 1)) for a, b, d in ((P[:, 2], P[:, 0], P[:, 1]), (P[:, 0], P[:, 1], P[:, 2]), (P[:, 1], P[:, 2], P[:, 0]))], 1).ravel()
        for j in range(len(F) * 3):
            f = fi[j]; a = slice(st[c[j]], st[c[j] + 1]); ks = order[a]; fs = f2[a]; same = (one[gf[fs]] == one[gf[f]]); w = un[fs] @ un[f] > np.minimum(soft[gf[fs]], soft[gf[f]]); w &= same; n = (un[fs[w]] * ang[ks[w], None]).sum(0)
            if midv[F[f, j % 3]] and not one[gf[f]]:
                m = un[fs] * np.array([-1, 1, 1]); w2 = (m @ un[f] > soft[gf[f]]) & same; n = n + (m[w2] * ang[ks[w2], None]).sum(0)
            N[j] = n / max(1e-9, np.linalg.norm(n))
        out[part] = dict(P=P.reshape(-1, 3), N=N, UV=UV[F].reshape(-1, 2), G=np.repeat(gf, 3), gs=gs, fn=np.repeat(un, 3, axis=0))
    return out

def whole(K):
    """far off it's one piece, the canopy painted on"""
    for g in K.g:
        if g['part'] == 'glass': g.update(paint='canopy', name='glassfar')
        if not g['part'].startswith(('swing', 'prop', 'rotor')): g['part'] = 'body'
    return K

def trim(M, n=72):
    """drops what can never be seen: triangles no free line of sight reaches, inside other parts"""
    import bpy
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    V, Q = [], []
    for part, m in M.items():
        if part == 'glass' or part.startswith(('cs', 'door')): continue
        tw = np.repeat(np.array([not g['one'] for g in m['gs']])[m['G'][::3]], 3); V.append(m['P']); V.append(m['P'][tw] * np.array([-1, 1, 1]))
    V = np.concatenate(V); b = BVHTree.FromPolygons(V.tolist(), np.arange(len(V)).reshape(-1, 3).tolist()); i = np.arange(n) + 0.5; a = np.pi * (1 + 5 ** 0.5) * i; c = 1 - 2 * i / n; D = np.stack([np.cos(a) * np.sqrt(1 - c * c), c, np.sin(a) * np.sqrt(1 - c * c)], 1); gone = 0
    B = np.array([[1 / 3, 1 / 3, 1 / 3], [.9, .05, .05], [.05, .9, .05], [.05, .05, .9], [.48, .48, .04], [.04, .48, .48], [.48, .04, .48]])
    for part, m in M.items():
        if part == 'glass' or part.startswith(('cs', 'door')): continue
        P = m['P'].reshape(-1, 3, 3); fn = m['fn'][::3]; keep = np.ones(len(P), bool)
        for t in range(len(P)):
            d = D[D @ fn[t] > 0.04]; o = B @ P[t] + fn[t] * 2e-3; d = d[np.argsort(-(d @ fn[t]))]; keep[t] = any(b.ray_cast(Vector(p), Vector(q))[0] is None for q in d for p in o[:1]) or any(b.ray_cast(Vector(p), Vector(q))[0] is None for p in o[1:] for q in d[::2])
        gone += (~keep).sum(); w = np.repeat(keep, 3)
        for k in ('P', 'N', 'UV', 'G', 'fn'): m[k] = m[k][w]
    return gone

AX = {0: (2, 1), 1: (2, 0), 2: (0, 1)}
def charts(M, cuts):
    """which flat view each triangle is painted in: by its piece, the way it faces and (long fuselages) which stretch"""
    C = {}
    for part, m in M.items():
        if part == 'glass': continue
        fn = m['fn'][::3]; g = m['G'][::3]; c = m['P'].reshape(-1, 3, 3).mean(1); A = np.abs(fn) * np.array([1.0, 1.06, 0.5]); ax = A.argmax(1)
        for i in np.unique(g):
            gg = m['gs'][i]; w = g == i; nm = gg['name']
            if nm[-1] in 'TB' and len(nm) > 3 or nm.endswith('tip'): a2 = np.abs(fn[w]).mean(0); ax[w] = 0 if a2[0] > a2[1] else 1
        sg = np.sign(np.take_along_axis(fn, ax[:, None], 1)[:, 0]).astype(int); sg[sg == 0] = 1; m['chart'] = np.empty(len(g), object)
        for t in range(len(g)):
            gg = m['gs'][g[t]]; cut = int(np.searchsorted(cuts, c[t, 2])) if gg['name'] in ('fus', 'nac', 'spine', 'cab') else 0; k = (part + gg['name'] if part.startswith(('cs', 'door', 'swing')) else gg['name'] + (str(g[t]) if gg['name'] in ('bits', 'pylon') else ''), int(ax[t]), int(sg[t]), cut); m['chart'][t] = k; e = C.setdefault(k, dict(lo=np.full(2, 1e9), hi=np.full(2, -1e9), k=gg['k'])); q = m['P'][t * 3:t * 3 + 3][:, AX[ax[t]]]; e['lo'] = np.minimum(e['lo'], q.min(0)); e['hi'] = np.maximum(e['hi'], q.max(0)); e['k'] = max(e['k'], gg['k'])
    return C

TURN = [lambda q: q, lambda q: q[:, ::-1], lambda q: -q, lambda q: -q[:, ::-1]]
def pack(M1, C, W, H, pad=2, cell=8):
    """the biggest scale at which every view fits, each nested by its own outline, turned as it fits best"""
    from scipy.signal import fftconvolve
    from PIL import Image, ImageDraw
    keys = list(C); idx = {k: i for i, k in enumerate(keys)}; T = [[] for _ in keys]
    for M in M1:
        for part, m in M.items():
            if part == 'glass': continue
            for t, k in enumerate(m['chart']): T[idx[k]].append(m['P'][t * 3:t * 3 + 3][:, AX[k[1]]] - C[k]['lo'])
    T = [np.array(t) for t in T]; gw, gh = W // cell, H // cell
    def mask(i, s, o):
        q = T[i].reshape(-1, 2) * s * C[keys[i]]['k']; q = TURN[o](q); q = q - q.min(0) + pad; w, h = (int(math.ceil((v + pad) / cell)) for v in q.max(0)); im = Image.new('L', (w * cell, h * cell)); d = ImageDraw.Draw(im)
        for t in q.reshape(-1, 3, 2): d.polygon([tuple(v) for v in t], fill=255, outline=255)
        a = np.asarray(im) > 0; a = ndimage.binary_dilation(a, iterations=pad); return a.reshape(h, cell, w, cell).any((1, 3))
    def fit(s):
        ms = [[mask(i, s, o) for o in (0, 1)] for i in range(len(keys))]; ms = [m + [m[0][::-1, ::-1], m[1][::-1, ::-1]] for m in ms]; order = sorted(range(len(keys)), key=lambda i: -ms[i][0].sum() - 0.3 * max(ms[i][0].shape) ** 2); occ = np.zeros((gh, gw)); at = {}
        if sum(m[0].sum() for m in ms) > gw * gh * 0.97: return None
        for i in order:
            best = None
            for o in range(4):
                m = ms[i][o]; h, w = m.shape
                if h > gh or w > gw: continue
                free = fftconvolve(occ, m[::-1, ::-1].astype(float), 'valid') < 0.5; ys, xs = np.nonzero(free)
                if len(ys): j = (ys + xs * 0.35).argmin(); v = (ys[j] + h * 0.6 + (xs[j] + w) * 0.35, ys[j], xs[j], o); best = v if best is None or v < best else best
            if best is None: (os.environ.get("PK") and print("no room", round(s, 1), keys[i], ms[i][0].shape, occ.mean(), flush=True)); return None
            _, y, x, o = best; h, w = ms[i][o].shape; occ[y:y + h, x:x + w] += ms[i][o]; at[i] = (x * cell, y * cell, o)
        return at
    tot = sum(float(np.abs((t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1]) - (t[:, 1, 1] - t[:, 0, 1]) * (t[:, 2, 0] - t[:, 0, 0])).sum() / 2) * C[keys[i]]['k'] ** 2 for i, t in enumerate(T)); hi = math.sqrt(W * H / tot); s = hi * 1.5; at = None
    while at is None: s *= 0.965; at = fit(s)
    for i, k in enumerate(keys): C[k]['at'] = at[i]
    return s

def lay(M, C, s, W, H, pad=2):
    for part, m in M.items():
        n = len(m['P']); m['T'] = np.zeros((n, 2))
        if part == 'glass': continue
        u = {k: i for i, k in enumerate(C)}; idx = np.array([u[k] for k in m['chart']])
        for k, i in u.items():
            t = np.nonzero(idx == i)[0]
            if not len(t): continue
            v = (t[:, None] * 3 + np.arange(3)).ravel(); c = C[k]; x, y, o = c['at']; q = TURN[o]((m['P'][v][:, AX[k[1]]] - c['lo']) * s * c['k']); e = TURN[o](np.array([[0, 0], (c['hi'] - c['lo']) * s * c['k']])); m['T'][v] = (q - e.min(0) + pad + np.array([x, y])) / np.array([W, H])

def raster(M, W, H):
    """for every point of the picture: where on the plane it is"""
    G = dict(pos=np.zeros((H, W, 3), np.float32), nor=np.zeros((H, W, 3), np.float32), uv=np.zeros((H, W, 2), np.float32), id=np.full((H, W), -1, np.int32)); names = []
    for part, m in M.items():
        if part == 'glass': continue
        base = len(names); names += [(g['name'], g['paint'], part, g['one']) for g in m['gs']]; T = m['T'] * np.array([W, H]) - 0.5
        for t in range(len(T) // 3):
            a, b, c = T[t * 3:t * 3 + 3]; x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int).clip(0); x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1; x1 = min(x1, W); y1 = min(y1, H); d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            if abs(d) < 1e-9 or x1 <= x0 or y1 <= y0: continue
            X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); v = ((X - a[0]) * (c[1] - a[1]) - (Y - a[1]) * (c[0] - a[0])) / d; w = ((b[0] - a[0]) * (Y - a[1]) - (b[1] - a[1]) * (X - a[0])) / d; e = 0.5 * max(abs(c[1] - a[1]) + abs(c[0] - a[0]), abs(b[0] - a[0]) + abs(b[1] - a[1]), 1) / abs(d); e = min(e, 0.5); ok = (v >= -e) & (w >= -e) & (v + w <= 1 + e)
            if not ok.any(): continue
            yy, xx = Y[ok], X[ok]; B = np.stack([1 - v[ok] - w[ok], v[ok], w[ok]], 1); fresh = (G['id'][yy, xx] < 0) | ((B >= 0).all(1)); yy, xx, B = yy[fresh], xx[fresh], B[fresh]
            for k, s in (('pos', 'P'), ('nor', 'N'), ('uv', 'UV')): G[k][yy, xx] = B @ m[s][t * 3:t * 3 + 3]
            G['id'][yy, xx] = base + m['G'][t * 3]
    return G, names

# ---- Blender
def scene():
    import bpy, warnings; warnings.filterwarnings('ignore')
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.preferences.addon_enable(module='cycles'); S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.render.threads_mode = 'AUTO'; S.view_settings.view_transform = 'Standard'; return bpy, S
def blend(bpy, name, P, N=None, T=None, flip=False):
    me = bpy.data.meshes.new(name); n = len(P) // 3; Q = P * np.array([-1, 1, 1]) if flip else P; F = np.arange(n * 3).reshape(-1, 3); F = F[:, ::-1] if flip else F
    me.from_pydata(Q.tolist(), [], F.tolist()); 
    if T is not None: uv = me.uv_layers.new(name='UV'); uv.data.foreach_set('uv', T[F.ravel()].astype(np.float32).ravel())
    if N is not None: NN = (N * np.array([-1, 1, 1]) if flip else N)[F.ravel()]; me.normals_split_custom_set([tuple(q) for q in NN])
    me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o

def shade(M, W, H, reach, samples=24):
    """how much open sky every point sees, baked in Cycles"""
    bpy, S = scene(); S.cycles.samples = samples; w = bpy.data.worlds.new('w'); S.world = w; w.light_settings.distance = reach; parts = [m for p, m in M.items() if p != 'glass']
    P = np.concatenate([m['P'] for m in parts]); T = np.concatenate([m['T'] for m in parts]); N = np.concatenate([m['N'] for m in parts]); o = blend(bpy, 'plane', P, N, T); tw = np.concatenate([np.repeat(np.array([not g['one'] for g in m['gs']])[m['G'][::3]], 3) for m in parts]); blend(bpy, 'other', P[tw], None, None, True)
    im = bpy.data.images.new('ao', W, H, float_buffer=True, is_data=True); mat = bpy.data.materials.new('m'); mat.use_nodes = True; t = mat.node_tree.nodes.new('ShaderNodeTexImage'); t.image = im; mat.node_tree.nodes.active = t; o.data.materials.append(mat)
    bpy.context.view_layer.objects.active = o; o.select_set(True); S.render.bake.margin = 4; S.render.bake.use_clear = True; bpy.ops.object.bake(type='AO'); q = np.empty(W * H * 4, np.float32); im.pixels.foreach_get(q); return q.reshape(H, W, 4)[..., 0]

def look(M, pic, relief, file, views, size=(900, 520), glass=(0.25, 0.3, 0.33)):
    bpy, S = scene(); S.cycles.samples = 8; S.cycles.use_denoising = False; w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.5, 0.62, 0.78, 1); bg.inputs[1].default_value = 0.75
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.6; sun.data.angle = 0.02; S.collection.objects.link(sun)
    from mathutils import Matrix, Vector
    H, W = pic.shape[:2]
    def img(a, name, data=False): im = bpy.data.images.new(name, W, H, is_data=data); q = np.ones((H, W, 4), np.float32); q[..., :3] = a; im.pixels.foreach_set(q.ravel()); im.pack(); return im
    mat = bpy.data.materials.new('p'); mat.use_nodes = True; nt = mat.node_tree; b = nt.nodes['Principled BSDF']; t = nt.nodes.new('ShaderNodeTexImage'); t.image = img(pic, 'c'); nt.links.new(t.outputs[0], b.inputs['Base Color']); r = nt.nodes.new('ShaderNodeTexImage'); r.image = img(relief, 'r', True); sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(r.outputs[0], sp.inputs[0]); nt.links.new(sp.outputs[1], b.inputs['Roughness']); nt.links.new(sp.outputs[2], b.inputs['Metallic'])
    bu = nt.nodes.new('ShaderNodeBump'); bu.inputs['Distance'].default_value = 0.012; bu.inputs['Strength'].default_value = 0.6; nt.links.new(sp.outputs[0], bu.inputs['Height']); nt.links.new(bu.outputs[0], b.inputs['Normal'])
    gm = bpy.data.materials.new('g'); gm.use_nodes = True; gt = gm.node_tree; gt.nodes.clear(); o = gt.nodes.new('ShaderNodeOutputMaterial'); mx = gt.nodes.new('ShaderNodeMixShader'); tr = gt.nodes.new('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value = (*[min(1, q * 2.6) for q in glass], 1); gl = gt.nodes.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = 0.03; fr = gt.nodes.new('ShaderNodeFresnel'); fr.inputs[0].default_value = 1.6
    gt.links.new(fr.outputs[0], mx.inputs[0]); gt.links.new(tr.outputs[0], mx.inputs[1]); gt.links.new(gl.outputs[0], mx.inputs[2]); gt.links.new(mx.outputs[0], o.inputs[0])
    lo, hi = np.full(3, 1e9), np.full(3, -1e9)
    for p, m in M.items():
        tw = np.repeat(np.array([not g['one'] for g in m['gs']])[m['G'][::3]], 3); lo = np.minimum(lo, m['P'].min(0)); hi = np.maximum(hi, m['P'].max(0))
        for f in (False, True): q = m['P'][tw] if f else m['P']; ob = blend(bpy, p, q, m['N'][tw] if f else m['N'], m['T'][tw] if f else m['T'], f) if len(q) else None; ob and ob.data.materials.append(gm if p == 'glass' else mat)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera = cam; cam.data.clip_end = 2000; cam.data.angle = math.radians(26); S.render.resolution_x, S.render.resolution_y = size; c0 = (lo + hi) / 2 * np.array([0, 1, 1]); R = max((hi[2] - lo[2]) / 2, hi[0] * 1.05); ims = []
    def aim(ob, pos, at): f = (Vector(at) - Vector(pos)).normalized(); r = f.cross(Vector((0, 1, 0))).normalized(); u = r.cross(f); ob.matrix_world = Matrix(((r.x, u.x, -f.x, pos[0]), (r.y, u.y, -f.y, pos[1]), (r.z, u.z, -f.z, pos[2]), (0, 0, 0, 1)))
    aim(sun, (5, 8, -5.5), (0, 0, 0)); from PIL import Image
    for v in views:
        d = np.array(v[0], float); d /= np.linalg.norm(d); at = c0 + (np.array(v[2]) * R if len(v) > 2 else 0); aim(cam, tuple(at + d * R * v[1]), tuple(at)); S.render.filepath = file + '.tmp.png'; bpy.ops.render.render(write_still=True); ims.append(Image.open(file + '.tmp.png').convert('RGB').copy())
    os.remove(file + '.tmp.png'); cols = 2; rows = math.ceil(len(ims) / cols); sh = Image.new('RGB', (size[0] * cols, size[1] * rows))
    for i, q in enumerate(ims): sh.paste(q, ((i % cols) * size[0], (i // cols) * size[1]))
    sh.save(file)

VIEWS = [((0.9, 0.5, -1.0), 3.6), ((-0.8, 0.35, 1.0), 3.6), ((1, 0.02, 0), 4.5), ((0.01, 1, 0), 5.0), ((0.35, 0.3, -1), 1.7, (0, 0.03, -0.5)), ((0.5, -0.6, -1.0), 3.6)]

# ---- packed for the game: the right half (and the pieces there's one of), its corners' places on the picture
def export(near, far, K, spec, pics):
    lo, hi = np.full(3, 1e9), np.full(3, -1e9); bufs = []; off = 0; L = []
    for M in (near, far):
        for m in M.values(): lo = np.minimum(lo, m['P'].min(0)); hi = np.maximum(hi, m['P'].max(0))
    def put(a):
        nonlocal off
        b = a.tobytes(); b += b'\0' * (-len(b) % 4); bufs.append(b); o = off; off += len(b); return o
    tris = {}
    for lv, M in ((0, near), (1, far)):
        for part, m in M.items():
            one = np.repeat(np.array([g['one'] for g in m['gs']])[m['G'][::3]], 3)
            for w, tag in ((~one, ''), (one, '!')):
                if not w.any(): continue
                P = np.round((m['P'][w] - lo) / (hi - lo) * 65534 - 32767).astype(np.int16); N = np.round(m['N'][w] * 127).astype(np.int8); T = np.round(np.clip(m['T'][w], 0, 1) * 65535).astype(np.uint16); key = np.concatenate([P.astype(np.int32), np.round(m['N'][w] * 40).astype(np.int32), (T // 8).astype(np.int32)], 1); u, i, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); F = inv.reshape(-1, 3); F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
                # (corners in the order they're used: packs smaller, draws faster)
                _, first = np.unique(F.ravel(), return_index=True); order = F.ravel()[np.sort(first)]; new = np.zeros(len(u), int); new[order] = np.arange(len(order)); F = new[F]; i = i[order]
                h = dict(n=part + tag + ('@2' if lv else ''), v=len(i), i=int(F.size), po=put(P[i]), no=put(N[i]), io=put(F.astype(np.uint16)))
                if part != 'glass': h.update(uo=put(T[i]), u0=[0, 0], u1=[1, 1])
                L.append(h); tris[lv] = tris.get(lv, 0) + len(F) * (1 if tag else 2)
    r = lambda v: [round(float(q), 4) for q in v]; D = dict(hinges={k: dict(v, hinge=r(v['hinge']), dir=r(v['dir'])) for k, v in K.hinges.items()}, glass=spec.get('glass'), lo=r(lo), hi=r(hi), parts=L, **{k: v for k, v in spec.get('data', {}).items()}, **pics); D['bin'] = base64.b64encode(b''.join(bufs)).decode(); return D, tris

def main():
    who, folder = sys.argv[1:3]; t0 = time.time(); spec = fleet.FLEET[who]; size = int(sys.argv[sys.argv.index('--size') + 1]) if '--size' in sys.argv else spec.get('size', 1024); W = H = size
    K = kit.Kit(0, spec.get('dz', 0.6)); spec['build'](K); near = weld(K); K1 = kit.Kit(1, spec.get('dz', 0.6)); spec['build'](K1); far = weld(whole(K1)); cuts = np.array(spec.get('cuts', []), float)
    gone = trim(near), trim(far); print('hidden', gone, '%.1f s' % (time.time() - t0)); C = charts(near, cuts)
    # (the far version finds its paint on the near one's picture: views it alone would need are left out of the picture's size)
    C1 = charts(far, cuts)
    for k, c in C1.items():
        if k in C: C[k]['lo'] = np.minimum(C[k]['lo'], c['lo']); C[k]['hi'] = np.maximum(C[k]['hi'], c['hi'])
        else: C[k] = c
    s = pack((near, far), C, W, H); lay(near, C, s, W, H); lay(far, C, s, W, H); print(who, 'triangles', {p: len(m['P']) // 3 * 2 for p, m in near.items()}, 'far', sum(len(m['P']) for m in far.values()) // 3 * 2, 'points a metre %.0f' % s, '%.1f s' % (time.time() - t0), flush=True)
    G, names = raster(near, W, H); G1, n1 = raster(far, W, H); miss = (G['id'] < 0) & (G1['id'] >= 0); G['id'][miss] = G1['id'][miss] + len(names); names += n1
    for k in ('pos', 'nor', 'uv'): G[k][miss] = G1[k][miss]
    print('laid out %.1f s, used %.0f%%' % (time.time() - t0, (G['id'] >= 0).mean() * 100), flush=True); ao = shade(near, W, H, spec.get('reach', 1.3)); ao[miss] = 0.85; print('light %.1f s' % (time.time() - t0), flush=True)
    col, rel = paint.paint(spec, G, names, ao, s); hit = G['id'] >= 0; idx = ndimage.distance_transform_edt(~hit, return_distances=False, return_indices=True); col = col[idx[0], idx[1]]; rel = rel[idx[0], idx[1]]; print('paint %.1f s' % (time.time() - t0), flush=True)
    from PIL import Image
    def jpg(a, n, q): im = Image.fromarray((np.clip(a[::-1], 0, 1) * 255 + 0.5).astype(np.uint8)); im.save(f'{folder}/{who}-{n}.png'); b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=6); return 'data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode()
    half = np.asarray(rel); pics = dict(paint=jpg(col, 'paint', 82), relief=jpg(half, 'relief', 56)); D, tr = export(near, far, K, spec, pics); json.dump(D, open(f'{folder}/{who}.json', 'w'), separators=(',', ':'))
    print('triangles', tr, 'KB: shape', len(D['bin']) // 1024, 'paint', len(pics['paint']) // 1024, 'relief', len(pics['relief']) // 1024, '%.1f s' % (time.time() - t0), flush=True)
    if '--look' in sys.argv: look(near, col, rel, f'{folder}/{who}-look.png', spec.get('views', VIEWS), glass=spec.get('glass', (0.25, 0.3, 0.33))); print('look %.1f s' % (time.time() - t0))

if __name__ == '__main__': main()
