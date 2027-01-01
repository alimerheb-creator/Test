# Looks at a vehicle's model from its six sides in Blender (Cycles) and writes down, for every point of its paint
# picture, where on the model it lies and how near an edge or a corner: what paint_art.py paints from.
#   python tools/blender/paint_bake.py <abrams|t90|uh60m> <folder>
# The picture is laid out as flat views of each part (sides, top, bottom, front, back), all at one scale, so any
# version of the model finds its own place on it from where its corners are (js/paint.js) and no model carries
# texture coordinates of its own.
import base64, json, sys, os, math
import numpy as np, bpy
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
PAINTED = {'body', 'detail'}
# the parts to paint; 'mirror': the left side shows the right side's picture (x counts from the middle line); 'both':
# the underside (or the back of the barrel) shows the other side's picture, as nobody looks there
WHO = {
    'abrams': dict(file='js/abrams.js', key='export const ABRAMS = ', parts=['hull', 'turret', 'barrel'], mirror={'hull': 'side', 'barrel': 'side'}, both={'hull', 'turret', 'barrel'}, px=1.10e6),
    't90': dict(file='js/t90.js', key='export const T90 = ', parts=['hull', 'turret', 'barrel'], mirror={'hull': 'side', 'barrel': 'side'}, both={'hull', 'turret', 'barrel'}, px=1.10e6),
    'uh60m': dict(file='mods/helicopters.sfmod.json', key='const UH60_MESH = ', parts=['body'], mirror={'body': 'all'}, both=set(), px=1.10e6),
}

def load(who):
    W = WHO[who]; t = open(os.path.join(ROOT, W['file']), encoding='utf8').read()
    if W['file'].endswith('.json'): t = '\n'.join(json.loads(t)['script'])
    D, _ = json.JSONDecoder().raw_decode(t[t.index(W['key']) + len(W['key']):]); raw = base64.b64decode(D['bin']); lo, hi = np.array(D['lo']), np.array(D['hi']); out = {}
    for h in D['parts']:
        n = h['v']; P = np.frombuffer(raw, np.int16, n * 3, h['po']).reshape(-1, 3); m = np.frombuffer(raw, np.uint8, n, h['mo'])
        I = np.frombuffer(raw, np.uint32 if h.get('i32') else np.uint16, h['i'], h['io']).reshape(-1, 3).astype(np.int64)
        out[h['n']] = dict(pos=lo + (P.astype(float) + 32767) / 65534 * (hi - lo), mat=m, tri=I)
    return D, out

AX = {0: (2, 1), 1: (2, 0), 2: (0, 1)}  # looking along x, y or z: the picture's across and up
def charts(who, M):
    """for each part and side: the rectangle (metres) its painted triangles cover, in every version of the model"""
    W = WHO[who]; out = []
    for part in W['parts']:
        mir = W['mirror'].get(part)
        for ax in (0, 1, 2):
            for sg in (1, -1):
                if ax == 0 and sg < 0 and mir: continue
                both = ax == 1 and part in W['both']
                if both and sg < 0: continue
                lo, hi = np.array([1e9, 1e9]), -np.array([1e9, 1e9])
                for name in (part, part + '@1', part + '@2'):
                    if name not in M: continue
                    m = M[name]; A, B, C = (m['pos'][m['tri'][:, i]] for i in range(3)); N = np.cross(B - A, C - A); k = np.argmax(np.abs(N), 1)
                    mats = np.isin(m['mat'][m['tri'][:, 0]], [who_mats.index(q) for q in PAINTED if q in who_mats])
                    s = (k == ax) & mats & ((np.take_along_axis(N, k[:, None], 1)[:, 0] * sg > 0) | (ax == 0 and bool(mir)) | both)
                    if not s.any(): continue
                    Q = np.concatenate([A[s], B[s], C[s]])[:, AX[ax]].copy()
                    if mir == 'all' and ax != 0: Q[:, AX[ax].index(0)] = np.abs(Q[:, AX[ax].index(0)])
                    lo = np.minimum(lo, Q.min(0)); hi = np.maximum(hi, Q.max(0))
                if hi[0] > lo[0]: out.append(dict(part=part, ax=ax, sg=sg, lo=lo.tolist(), hi=hi.tolist(), mir=(mir == 'all' and ax != 0) or (ax == 0 and bool(mir)), both=both))
    return out

def pack(C, px, sizes=range(768, 1793, 128), hi=400.0):
    """the biggest scale at which all the views fit a picture of about px points: (width, height, points a metre)"""
    PAD = 5; best = None
    def fit(W, H, s):
        R = sorted(((math.ceil((c['hi'][0] - c['lo'][0]) * s * c.get('k', 1)) + PAD * 2, math.ceil((c['hi'][1] - c['lo'][1]) * s * c.get('k', 1)) + PAD * 2, i) for i, c in enumerate(C)), key=lambda r: -r[1] * 3 - r[0])
        free = [(0, 0, W, H)]; at = {}
        for w, h, i in R:
            opt = [(min(fw - w, fh - h), fy, fx, k) for k, (fx, fy, fw, fh) in enumerate(free) if fw >= w and fh >= h]
            if not opt: return None
            _, y, x, k = min(opt); at[i] = (x, y, w, h); nf = []
            for fx, fy, fw, fh in free:
                if x >= fx + fw or x + w <= fx or y >= fy + fh or y + h <= fy: nf.append((fx, fy, fw, fh)); continue
                if x > fx: nf.append((fx, fy, x - fx, fh))
                if x + w < fx + fw: nf.append((x + w, fy, fx + fw - x - w, fh))
                if y > fy: nf.append((fx, fy, fw, y - fy))
                if y + h < fy + fh: nf.append((fx, y + h, fw, fy + fh - y - h))
            free = [a for j, a in enumerate(nf) if not any(j != q and a[0] >= b[0] and a[1] >= b[1] and a[0] + a[2] <= b[0] + b[2] and a[1] + a[3] <= b[1] + b[3] and (a != b or j > q) for q, b in enumerate(nf))]
        return at
    for W in sizes:
        H = int(round(px / W / 64) * 64)
        a, b = 20.0, hi
        for _ in range(14):
            m = (a + b) / 2; a, b = (m, b) if fit(W, H, m) else (a, m)
        if best is None or a > best[2]: best = (W, H, a, fit(W, H, a))
    W, H, s, at = best
    for i, c in enumerate(C): c['at'] = [at[i][0] + PAD, at[i][1] + PAD]; c['size'] = [at[i][2] - 2 * PAD, at[i][3] - 2 * PAD]
    return W, H, s

def scene():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.preferences.addon_enable(module='cycles'); S = bpy.context.scene; S.render.engine = 'CYCLES'
    S.cycles.device = 'CPU'; S.cycles.use_denoising = False; S.cycles.pixel_filter_type = 'BOX'; S.render.film_transparent = True; S.view_settings.view_transform = 'Raw'
    S.cycles.max_bounces = 0; S.render.image_settings.file_format = 'OPEN_EXR'; S.render.image_settings.color_depth = '32'; S.render.image_settings.color_mode = 'RGBA'; S.render.threads_mode = 'AUTO'
    S.world = bpy.data.worlds.new('w'); cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera = cam; cam.data.type = 'ORTHO'; cam.data.clip_end = 100
    return S, cam

def mesh(m, mats, grid=2000, tell=False):
    me = bpy.data.meshes.new('m'); T = m['tri']; N = np.linalg.norm(np.cross(m['pos'][T[:, 1]] - m['pos'][T[:, 0]], m['pos'][T[:, 2]] - m['pos'][T[:, 0]]), axis=1); T = T[N > 1e-12]
    # (corners that lie on each other joined, so edges are edges and not gaps)
    key = np.round(m['pos'] * grid).astype(np.int64); u, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); F = inv[T]; ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])
    me.from_pydata((u / grid).tolist(), [], F[ok].tolist()); a = me.attributes.new('pm', 'FLOAT', 'FACE'); q = m['mat'][T[ok][:, 0]]; a.data.foreach_set('value', ((q + 1) / 16 if tell else np.isin(q, mats)).astype(np.float32)); me.update(); return me

def material(kind, edge=0.035, hollow=0.16):
    M = bpy.data.materials.new(kind); M.use_nodes = True; t = M.node_tree; t.nodes.clear(); N = t.nodes.new; L = t.links.new; out = N('ShaderNodeOutputMaterial'); em = N('ShaderNodeEmission'); L(em.outputs[0], out.inputs[0])
    if kind == 'pos': g = N('ShaderNodeNewGeometry'); L(g.outputs['Position'], em.inputs[0])
    elif kind == 'nor': g = N('ShaderNodeNewGeometry'); L(g.outputs['True Normal'], em.inputs[0])
    else:
        c = N('ShaderNodeCombineColor'); L(c.outputs[0], em.inputs[0])
        for i, (d, inside) in enumerate(((edge, True), (hollow, False))):
            a = N('ShaderNodeAmbientOcclusion'); a.inside = inside; a.samples = 12; a.inputs['Distance'].default_value = d; L(a.outputs['AO'], c.inputs[i])
        q = N('ShaderNodeAttribute'); q.attribute_name = 'pm'; L(q.outputs['Fac'], c.inputs[2])
    return M

def shoot(who, folder, C, W, H, s, objs, edge=0.035, hollow=0.16):
    """every view in C (each at its place on the picture, k times the picture's scale) photographed into one set of arrays"""
    G = {k: np.zeros((H, W, 3), np.float32) for k in ('pos', 'nor', 'ao')}; G['hit'] = np.zeros((H, W), np.float32); G['chart'] = np.full((H, W), -1, np.int16)
    S, cam = scene(); ob = {}
    for p, me in objs(): ob[p] = bpy.data.objects.new(p, me); S.collection.objects.link(ob[p])
    shade = {k: material(k, edge, hollow) for k in ('pos', 'nor', 'ao')}; tmp = os.path.join(folder, who + '.exr')
    for i, c in enumerate(C):
        for p, o in ob.items(): o.hide_render = p != c['part']
        PAD = 4; z = s * c.get('k', 1); w, h = c['size'][0] + 2 * PAD, c['size'][1] + 2 * PAD; a, b = AX[c['ax']]; mid = [0, 0, 0]
        mid[a] = c['lo'][0] + (w / 2 - PAD) / z; mid[b] = c['lo'][1] + (h / 2 - PAD) / z; mid[c['ax']] = c['sg'] * 30
        look = np.zeros(3); look[c['ax']] = -c['sg']; up = np.zeros(3); up[b] = 1; right = np.cross(look, up); R = np.stack([right, up, -look], 1); flip = right[a] < 0
        from mathutils import Matrix
        cam.matrix_world = Matrix(np.block([[R, np.array(mid)[:, None]], [np.zeros((1, 3)), np.ones((1, 1))]]).tolist()); cam.data.ortho_scale = max(w, h) / z
        S.render.resolution_x, S.render.resolution_y, S.render.resolution_percentage = w, h, 100
        for k in ('pos', 'nor', 'ao'):
            ob[c['part']].data.materials.clear(); ob[c['part']].data.materials.append(shade[k]); S.cycles.samples = 10 if k == 'ao' else 1; S.cycles.filter_width = 0.01 if k != 'ao' else 1.0
            S.render.filepath = tmp; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(tmp); q = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(q); bpy.data.images.remove(im)
            q = q.reshape(h, w, 4)  # (bottom row first: the row number runs up, as b does)
            if flip: q = q[:, ::-1]
            x0, y0 = c['at'][0] - PAD, c['at'][1] - PAD; ok = q[..., 3] > 0.5
            G[k][y0:y0 + h, x0:x0 + w] = np.where(ok[..., None], q[..., :3], G[k][y0:y0 + h, x0:x0 + w])
            if k == 'pos': G['hit'][y0:y0 + h, x0:x0 + w] = ok; G['chart'][y0:y0 + h, x0:x0 + w] = i
    os.remove(tmp); np.savez_compressed(os.path.join(folder, who + '.npz'), **G); json.dump(dict(w=W, h=H, s=s, charts=C), open(os.path.join(folder, who + '.json'), 'w'))

def bake(who, folder):
    global who_mats
    D, M = load(who); who_mats = D['mats']; C = charts(who, M); W, H, s = pack(C, WHO[who]['px']); print(who, W, H, 'points a metre %.1f' % s, 'views', len(C)); mats = [who_mats.index(q) for q in PAINTED if q in who_mats]
    shoot(who, folder, C, W, H, s, lambda: [(p, mesh(M[p], mats)) for p in WHO[who]['parts']])

if __name__ == '__main__': bake(sys.argv[1], sys.argv[2])
