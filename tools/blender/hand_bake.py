# The light glove for the game: the sculpt of hand.py decimated, unwrapped and its detail baked (Blender), written with the
# grips of grips.py to js/hands.js.    python tools/blender/hand_bake.py <folder of hand.npz> <triangles> <picture size>
import bpy, sys, json, base64, io, math, numpy as np
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from grips import load, NAMES, bones
from skin import weights
from PIL import Image
F, TRIS, SIZE = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); J, RAD = load(F); d = np.load(F + '/hand.npz')
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.preferences.addon_enable(module='cycles'); sc = bpy.context.scene
def mesh(name, v, f):
    m = bpy.data.meshes.new(name); m.vertices.add(len(v)); m.vertices.foreach_set('co', v.astype(np.float32).ravel()); m.loops.add(len(f) * 3); m.loops.foreach_set('vertex_index', f.ravel().astype(np.int32)); m.polygons.add(len(f)); m.polygons.foreach_set('loop_start', np.arange(0, len(f) * 3, 3, dtype=np.int32)); m.update(); m.polygons.foreach_set('use_smooth', np.ones(len(f), bool)); o = bpy.data.objects.new(name, m); sc.collection.objects.link(o); return o
def only(*o): bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in o]; bpy.context.view_layer.objects.active = o[-1]
V, Z = d['hv'], d['hz']; hi = mesh('sculpt', V, d['hf'])
# --- the light mesh: the sculpt itself made coarser (so the knuckle guard and the strap keep their shape), more triangles where it bends
lo = mesh('glove', V, d['hf']); only(lo)
g = lo.vertex_groups.new(name='keep'); y = V[:, 1]; cuff = np.nonzero(y < -.045)[0]; g.add(cuff.tolist(), 1, 'REPLACE')
for ratio in (.06, None):
    n = len(lo.data.polygons); m = lo.modifiers.new('d', 'DECIMATE'); m.ratio = ratio or TRIS / n; m.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d')
    if ratio: s = lo.modifiers.new('s', 'SMOOTH'); s.factor = .4; s.iterations = 2; bpy.ops.object.modifier_apply(modifier='s')
print('glove', len(lo.data.polygons), 'triangles', len(lo.data.vertices), 'corners')
# --- unwrap: the back of the hand and the palm side as two big pieces, cut along the sides
me = lo.data; co = np.array([v.co for v in me.vertices]); W = weights(co.astype(float), J, RAD); tri = np.array([p.vertices[:] for p in me.polygons]); nz = np.array([p.normal[:] for p in me.polygons])
fing = np.stack([W[:, 0]] + [W[:, 1 + k * 3:4 + k * 3].sum(1) for k in range(5)], 1)[tri].mean(1).argmax(1); up = nz[:, 2]
ed = {}
for t, f in enumerate(tri):
    for a, b in ((0, 1), (1, 2), (2, 0)): ed.setdefault((min(f[a], f[b]), max(f[a], f[b])), []).append(t)
nb = [[] for _ in tri]
for q in ed.values():
    if len(q) == 2: nb[q[0]].append(q[1]); nb[q[1]].append(q[0])
nb = [q + [t] * (4 - len(q)) for t, q in enumerate(nb)]; nb = np.array(nb)
for _ in range(6): up = (up + up[nb].sum(1)) / 5
grp = fing * 2 + (up > 0)
for _ in range(8):  # stray triangles go with their neighbours
    for t in range(len(tri)):
        o = grp[nb[t]]; c = np.bincount(o, minlength=12)
        if c[grp[t]] <= 1 + (nb[t] == t).sum() and c.max() >= 2: grp[t] = c.argmax()
cut = {k for k, q in ed.items() if len(q) == 2 and grp[q[0]] != grp[q[1]]}
for e in me.edges: e.use_seam = tuple(sorted(e.vertices)) in cut
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=.01); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.012, rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
# --- the sculpt's brightness by zone (the glove's own colour goes over it in the game)
P = np.array([[1, .80], [0, .20], [0, .115], [0, .16], [.55, .46], [1, 1.0]], np.float32)   # zone: cloth?, brightness
a = hi.data.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); c = np.ones((len(V), 4), np.float32); c[:, 0] = P[Z, 0]; c[:, 1] = P[Z, 1]
# worn lighter on the high places, dirt in the folds (from how the surface curves)
c[:, 2] = .5; a.data.foreach_set('color', c.ravel())
mat = bpy.data.materials.new('hi'); mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear(); out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission'); vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'c'; geo = nt.nodes.new('ShaderNodeNewGeometry'); sep = nt.nodes.new('ShaderNodeSeparateColor'); com = nt.nodes.new('ShaderNodeCombineColor')
nt.links.new(vc.outputs[0], sep.inputs[0]); nt.links.new(sep.outputs[0], com.inputs[0]); nt.links.new(sep.outputs[1], com.inputs[1]); nt.links.new(geo.outputs['Pointiness'], com.inputs[2]); nt.links.new(com.outputs[0], em.inputs[0]); nt.links.new(em.outputs[0], out.inputs[0]); hi.data.materials.append(mat)
ml = bpy.data.materials.new('lo'); ml.use_nodes = True; tn = ml.node_tree.nodes.new('ShaderNodeTexImage'); ml.node_tree.nodes.active = tn; lo.data.materials.append(ml)
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; B = sc.render.bake; B.use_selected_to_active = True; B.cage_extrusion = .0035; B.max_ray_distance = .008; B.margin = 6
def bake(kind, samples, **k):
    im = bpy.data.images.new(kind, SIZE * 2, SIZE * 2, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; tn.image = im; sc.cycles.samples = samples; only(hi, lo); bpy.ops.object.bake(type=kind, **k)
    px = np.empty(SIZE * SIZE * 16, np.float32); im.pixels.foreach_get(px); px = px.reshape(SIZE * 2, SIZE * 2, 4)[::-1]; return px.reshape(SIZE, 2, SIZE, 2, 4).mean((1, 3))
N = bake('NORMAL', 4, normal_space='TANGENT')[..., :3]; C = bake('EMIT', 4)[..., :3]
w = bpy.data.worlds.new('w'); sc.world = w; AO = bake('AO', 24)[..., 0]
t = N * 2 - 1; t /= np.linalg.norm(t, axis=-1, keepdims=True) + 1e-6; N = t * .5 + .5
pt = np.clip((C[..., 2] - .5) * 7, -1, 1); shade = np.clip(C[..., 1] * (.30 + .70 * AO) * (1 + .38 * pt), 0, 1)
r = np.random.RandomState(7); u, v = np.meshgrid(np.arange(SIZE), np.arange(SIZE)); blot = np.asarray(Image.fromarray((r.rand(40, 40) * 255).astype(np.uint8)).resize((SIZE, SIZE), Image.BICUBIC)) / 255.
cl = C[..., 0:1][..., 0]; shade = np.clip(shade * (1 + cl * (.10 * np.where((u // 2 + v // 2) % 2, 1, -1) + .05 * r.normal(size=u.shape)) + (1 - cl) * .10 * r.normal(size=u.shape) + .22 * (blot - .5)), 0, 1)
# one grey picture for the colour, one for the relief (half its size is enough)
col = shade ** (1 / 2.2)
def jpg(a, q): b = io.BytesIO(); im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)); im.save(b, 'JPEG', quality=q, optimize=True, **({'subsampling': 0} if a.ndim == 3 else {})); return b.getvalue()
Image.fromarray((np.concatenate([N, np.repeat(col[..., None], 3, 2)], 1) * 255).astype(np.uint8)).save(F + '/baked.png')
# --- the mesh out: corners split where the unwrap is cut
me = lo.data; co = np.array([v.co for v in me.vertices]); vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi); uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); vn = np.array([v.normal for v in me.vertices])
key = {}; idx = []; cv = []; cu = []
for l, k in enumerate(vi):
    q = (k, round(float(uv[l, 0]) * 4096), round(float(uv[l, 1]) * 4096))
    if q not in key: key[q] = len(cv); cv.append(k); cu.append(uv[l])
    idx.append(key[q])
cv = np.array(cv); cu = np.array(cu); W = weights(co[cv].astype(float), J, RAD)
top = np.argsort(-W, 1)[:, :4]; tw = np.take_along_axis(W, top, 1); tw = np.round(tw / tw.sum(1, keepdims=True) * 255).astype(int); tw[:, 0] += 255 - tw.sum(1)
import hand as H; H.R = 1.0; H.RAD = {k: [r / 1.07 for r in v] for k, v in RAD.items()}   # the bare hand: the same corners drawn in to the skin
bare = co[cv].astype(float).copy(); keep = bare.copy(); e = 2e-4
for _ in range(12):
    f0 = H.hand(bare, False)[0]; gr = np.stack([(H.hand(bare + e * np.eye(3)[a], False)[0] - f0) / e for a in range(3)], 1); gr /= np.linalg.norm(gr, axis=1, keepdims=True) + 1e-9; bare -= gr * np.clip(f0, -.004, .004)[:, None] * .8
off = np.where(keep[:, 1:2] < -.050, 0, bare - keep); print('glove over the hand, at most', round(np.abs(off).max() * 1000, 1), 'mm')
b64 = lambda a: base64.b64encode(a.tobytes()).decode()
G = json.load(open(F + '/grips.json')); grips = {}
for n, g in G.items():
    m = []
    for R, p, p0 in bones(J, np.array(g['raw'])): m += np.concatenate([R, (p - R @ p0)[:, None]], 1).ravel().round(5).tolist()   # 3 x 4, straight to the gun's frame
    grips[n] = m
S = 32767 / .22; js = {'n': len(cv), 'pos': b64(np.round(co[cv] * S).astype('<i2')), 'nor': b64(np.round(vn[cv] * 127).astype('i1')), 'bare': b64(np.round(np.clip(off / .012, -1, 1) * 127).astype('i1')), 'uv': b64(np.round(np.clip(cu, 0, 1) * 65535).astype('<u2')), 'idx': b64(np.array(idx, '<u2')), 'bone': b64(top.astype('u1')), 'w': b64(tw.astype('u1'))}
np.savez(F + '/out.npz', co=co[cv], idx=np.array(idx), W=W)
nj, cj = jpg(N, 84), jpg(col, 82); print('pictures', len(nj), len(cj), 'mesh', sum(len(x) for x in js.values() if isinstance(x, str)))
uri = lambda b: 'data:image/jpeg;base64,' + base64.b64encode(b).decode()
open(__file__.rsplit('/', 3)[0] + '/js/glove.js', 'w').write("""// A tactical glove and the hand in it, modelled in code and baked in Blender for this game (tools/blender/hand.py,
// grips.py, hand_bake.py). pos, nor, uv, idx: the light mesh, a right hand lying flat. bare: how far the skin lies under
// the glove. bone, w: the four of its 16 bones that move each corner. grips: every bone's place (3 x 4) round a pistol grip,
// a handguard, a wide one, the other hand on a pistol, and a magazine. map, nor2: its shade and its relief
export const GLOVE = """ + json.dumps({**js, 'size': 1 / S, 'bareSize': .012 / 127, 'grips': grips, 'map': uri(cj), 'nor2': uri(nj)}, separators=(',', ':')) + ';\n')
