"""Makes js/roomart.js: the furniture of the rooms inside houses, all on one picture so a whole house's things are one draw.

  <blender's python> tools/rooms/make.py <folder of the downloads>      (bpy, numpy, scipy, pillow)

The real models are from Poly Haven (polyhaven.com, CC0: free for any use). Each is slimmed down twice (near, far), its
colour and the shade in its corners are baked onto the slim one. The rest we build ourselves (own.py, sheet.py)."""
import base64, io, json, os, re, sys
import numpy as np, bpy
from mathutils.bvhtree import BVHTree
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import own, sheet
RAW = sys.argv[1]; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'js', 'roomart.js'); S = 2048; PX = 165
TMP = os.path.join(RAW, 'rooms'); os.makedirs(TMP, exist_ok=True)
# name: (Poly Haven's, triangles near, far, kind of surface, turned by, how sharp, which of its parts)
REAL = dict(sofa=('sofa_02', 900, 240, 0, 0, 1, ''), sofa2=('sofa_03', 1100, 260, 0, 0, 0.7, ''), armchair=('modern_arm_chair_01', 800, 240, 0, 0, 1, ''), coffee=('CoffeeTable_01', 700, 200, 1, 0, 0.85, ''), tv=('Television_01', 420, 140, 1, 0, 1.2, ''),
    plant=('potted_plant_02', 1500, 420, 0, 0, 0.9, ''), shelf=('wooden_bookshelf_worn', 800, 220, 0, 0, 0.75, ''), nightstand=('painted_wooden_nightstand', 300, 100, 0, 0, 1, ''), dresser=('painted_wooden_cabinet', 520, 160, 0, 0, 0.85, ''), wardrobe=('painted_wooden_cabinet_02', 520, 160, 0, 0, 0.75, ''),
    daybed=('vintage_day_bed', 900, 260, 0, 0, 0.8, ''), stove=('electric_stove', 900, 220, 1, 0, 1.1, ''), microwave=('vintage_microwave', 420, 120, 1, 0, 1, ''), table=('wooden_table_02', 196, 90, 0, 0, 1, ''), chair=('painted_wooden_chair_01', 420, 150, 0, 0, 1, ''), 
    crate=('plastic_crate_02', 420, 120, 1, 0, 1, ''), carton=('cardboard_box_01', 160, 60, 0, 0, 1, ''), extinguisher=('korean_fire_extinguisher_01', 520, 140, 1, 0, 1.2, '(?!.*paper)'), bin=('metal_trash_can', 520, 150, 2, 0, 1, '(?!.*rust)'), 
    desk=('metal_office_desk', 800, 220, 1, 0, 0.75, ''), rack=('steel_frame_shelves_01', 700, 240, 2, 0, 0.75, ''), box=('wooden_crate_01', 420, 120, 0, 0, 1, ''), trash=('trashbag', 320, 110, 1, 0, 1, ''),
    ring=('lifebuoy', 360, 120, 1, 0, 1, ''), schoolchair=('SchoolChair_01', 420, 140, 0, 0, 1, ''))
SCALE = dict(rack=0.1); GLOW = ('modern_ceiling_globe', 'modern_ceiling_lamp_01_glass', 'mounted_fluorescent_lights_glass', 'hanging_industrial_lamp_glass'); DARK = ('electric_stove_glass', 'vintage_microwave_glass', 'CashRegister_01_glass', 'security_camera_01_glass', 'exterior_aircon_unit_02')
COL = bpy.context.scene


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.preferences.addon_enable(module='cycles')
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.render.threads_mode = 'AUTO'; s.view_settings.view_transform = 'Standard'; w = bpy.data.worlds.new('w'); s.world = w; w.light_settings.distance = 0.5; return s


def only(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o


def decimate(o, n):
    only(o)
    for _ in range(3):
        t = sum(len(p.vertices) - 2 for p in o.data.polygons)
        if t <= n * 1.05: break
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = n / t; m.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier=m.name)


def tidy(o, name):
    """takes off screws and other little loose bits, and what nobody sees: its underside, its back if it stands at a wall"""
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); size = max(o.dimensions); seen = set(); drop = []; back = max(v.co.y for v in b.verts)
    for f in b.faces:
        if f in seen: continue
        part, todo = [], [f]; seen.add(f)
        while todo:
            q = todo.pop(); part.append(q)
            for e in q.edges:
                for g in e.link_faces:
                    if g not in seen: seen.add(g); todo.append(g)
        c = np.array([v.co for q in part for v in q.verts]); e = np.ptp(c, axis=0)
        if np.linalg.norm(e) < (0.05 if name in ('sofa2', 'plant') else 0.035) * size + 0.01 and name not in ('ring', 'desklamp'): drop += part
    hang = name in ('lamp', 'clock', 'ring'); wall = name in ('sofa', 'sofa2', 'daybed', 'shelf', 'dresser', 'wardrobe', 'stove', 'nightstand', 'rack', 'extinguisher')
    drop += [f for f in b.faces if not hang and f.normal.z < -0.9 and f.calc_center_median().z < 0.25 * o.dimensions.z or wall and f.normal.y > 0.9 and f.calc_center_median().y > back - 0.12 * o.dimensions.y]
    bmesh.ops.delete(b, geom=list(set(drop)), context='FACES'); b.to_mesh(o.data); b.free(); o.data.update()


def load(name):
    """the real model as one object, and its slim one"""
    ph, near, far, k, yaw, sharp, part = REAL[name]; before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{RAW}/models/{ph}/{ph}.gltf'); new = [o for o in bpy.data.objects if o not in before]
    ms = [o for o in new if o.type == 'MESH']; keep = [o for o in ms if not part or re.match(part, o.name)]
    for o in ms:
        if o not in keep: bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in keep: o.select_set(True)
    bpy.context.view_layer.objects.active = keep[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.make_single_user(object=True, obdata=True)
    if len(keep) > 1: bpy.ops.object.join()
    hi = bpy.context.view_layer.objects.active; s = SCALE.get(name, 1); hi.scale = [q * s for q in hi.scale]; hi.rotation_mode = 'XYZ'; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(bpy.data.objects):
        if o.type == 'EMPTY' and o in new: bpy.data.objects.remove(o)
    hi.name = name + '_hi'; P = np.array([v.co for v in hi.data.vertices]); lo, up = P.min(0), P.max(0)
    hang = name in ('lamp', 'striplight', 'factorylamp'); mid = name in ('clock', 'ring'); off = np.array([(lo[0] + up[0]) / 2, (lo[1] + up[1]) / 2 if hang else up[1], up[2] if hang else (lo[2] + up[2]) / 2 if mid else lo[2]])
    if name in own.FREE or name in ('coffee', 'table', 'stool', 'chair', 'schoolchair', 'desk', 'carton', 'crate', 'box', 'laptop', 'desklamp', 'bin', 'trash', 'plant', 'armchair', 'register', 'microwave', 'toolchest', 'tv', 'books'): off[1] = (lo[1] + up[1]) / 2
    hi.data.transform(__import__('mathutils').Matrix.Translation(-off)); hi.data.update()
    slim = hi.copy(); slim.data = hi.data.copy(); slim.name = name; bpy.context.collection.objects.link(slim); only(slim); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0008); bpy.ops.object.mode_set(mode='OBJECT'); tidy(slim, name); decimate(slim, near)
    while slim.data.uv_layers: slim.data.uv_layers.remove(slim.data.uv_layers[0])
    slim.data.uv_layers.new(name='bake'); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.2, island_margin=0.0, area_weight=0.3); bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.shade_smooth(); slim.data.set_sharp_from_angle(angle=0.7); return hi, slim


def area(o):
    o.data.calc_loop_triangles(); t = np.array([x.loops for x in o.data.loop_triangles]); l = np.array([x.vertex_index for x in o.data.loops]); v = np.array([x.co for x in o.data.vertices]); u = np.empty(len(l) * 2, np.float32); o.data.uv_layers[0].data.foreach_get('uv', u); u = u.reshape(-1, 2)
    p = v[l[t]]; q = u[t]; a = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1).sum() / 2; d, e = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]; b = np.abs(d[:, 0] * e[:, 1] - d[:, 1] * e[:, 0]).sum() / 2; return a, b, u


def emit(mat):
    """only its colour, shining"""
    nt = mat.node_tree; out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output); e = nt.nodes.new('ShaderNodeEmission'); b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None); n = mat.name.split('.')[0]
    if n in GLOW: e.inputs[0].default_value = (1, 0.97, 0.9, 1)
    elif n in DARK: e.inputs[0].default_value = (0.012, 0.014, 0.016, 1)
    elif b and b.inputs['Base Color'].links: nt.links.new(b.inputs['Base Color'].links[0].from_socket, e.inputs[0])
    elif b: e.inputs[0].default_value = b.inputs['Base Color'].default_value
    nt.links.new(e.outputs[0], out.inputs[0])


def pull(im): q = np.empty(S * S * 4, np.float32); im.pixels.foreach_get(q); return q.reshape(S, S, 4)[..., :3]


def geo(o, kinds, bvh=None):
    """an object's corners as the game wants them: place, slope, place on the picture, kind, shade"""
    m = o.data; m.calc_loop_triangles(); t = np.array([x.loops for x in m.loop_triangles]); f = np.array([x.polygon_index for x in m.loop_triangles]); l = np.array([x.vertex_index for x in m.loops]); v = np.array([x.co for x in m.vertices]); n = np.array([x.vector for x in m.corner_normals]); u = np.empty(len(l) * 2, np.float32); m.uv_layers[0].data.foreach_get('uv', u); u = u.reshape(-1, 2)
    k = kinds(np.array([p.center for p in m.polygons])) if callable(kinds) else np.full(len(m.polygons), kinds); c = t.ravel(); kk = np.repeat(k[f], 3)
    return dict(p=v[l[c]][:, [0, 2, 1]] * [1, 1, -1], n=n[c][:, [0, 2, 1]] * [1, 1, -1], u=u[c] * [1, 1], k=kk, a=np.ones(len(c)))


def weld(g):
    r = np.zeros(len(g['k']), dtype=[('p', '<i2', 3), ('k', 'u1'), ('a', 'u1'), ('u', '<u2', 2), ('n', 'i1', 3), ('_', 'u1')]); r['p'] = np.round(g['p'] * 4096); r['k'] = g['k']; r['a'] = np.round(np.clip(g['a'], 0, 1) * 255); r['u'] = np.round(np.clip(g['u'], 0, 1) * 65535); q = g['p'].reshape(-1, 3, 3); q = np.repeat(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), 3, 0); q = q / (np.linalg.norm(q, axis=1)[:, None] + 1e-12); l = np.linalg.norm(g['n'], axis=1)[:, None]; q = np.where(l > 0.3, g['n'] / (l + 1e-9), q); q[np.linalg.norm(q, axis=1) < 0.3] = (0, 1, 0); r['n'] = np.round(q * 127)
    q, i = np.unique(r, return_inverse=True); i = i.reshape(-1, 3); i = i[(i[:, 0] != i[:, 1]) & (i[:, 1] != i[:, 2]) & (i[:, 0] != i[:, 2])]; return q, i.astype('<u2')


def shade(P, N, V, F, wall, hang=False):
    """how open each corner of one of our own is: rays all round against itself, the floor and its wall"""
    b = BVHTree.FromPolygons([tuple(v) for v in V], [tuple(f) for f in F]); rng = np.random.default_rng(4); d = rng.standard_normal((40, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; out = {}; res = np.ones(len(P))
    for i, (p, n) in enumerate(zip(P, N)):
        key = (*np.round(p, 3), *np.round(n, 1))
        if key not in out:
            q = d + n * 1.02; q /= np.linalg.norm(q, axis=1)[:, None]; o = Vector(p + n * 0.004); s = 0
            for r in q:
                t = 0.55; h = b.ray_cast(o, Vector(r), t); t = h[3] if h[0] else t
                if r[1] < 0 and not hang: t = min(t, max(p[1], 0) / -r[1] + 0.003)
                if wall and r[2] < 0: t = min(t, max(p[2], 0) / -r[2] + 0.003)
                s += t / 0.55
            out[key] = (s / len(q)) ** 0.8
        res[i] = out[key]
    return res


def main():
    scene = reset(); T = sheet.tiles(); names = list(REAL); hi, slim = {}, {}
    for n in names: hi[n], slim[n] = load(n); print('load', n, len(hi[n].data.polygons), len(slim[n].data.polygons), np.round(np.array(slim[n].dimensions)[[0, 2, 1]], 2), flush=True)
    for m in bpy.data.materials:
        if m.node_tree: emit(m)
    # everything's place on the picture
    obs = []
    for n in names:
        a, b, u = area(slim[n]); u = u * np.sqrt(a / b) * REAL[n][5]; slim[n].data.uv_layers[0].data.foreach_set('uv', u.astype(np.float32).ravel()); obs.append(slim[n])
    tile = {}
    for t, im in T.items():
        h, w = im.shape[0] / PX, im.shape[1] / PX; me = bpy.data.meshes.new('t_' + t); me.from_pydata([(0, 0, 0), (w, 0, 0), (w, h, 0), (0, h, 0)], [], [(0, 1, 2, 3)]); me.uv_layers.new(name='bake'); me.uv_layers[0].data.foreach_set('uv', np.array([0, 0, w, 0, w, h, 0, h], np.float32)); o = bpy.data.objects.new('t_' + t, me); bpy.context.collection.objects.link(o); tile[t] = o; obs.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', scale=True, margin_method='FRACTION', margin=0.0016, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    a, b, _ = area(slim['sofa']); used = sum(area(o)[1] for o in obs); print('packed: %.0f dots a metre, %.0f%% of it used' % (np.sqrt(b / a) * S, used * 100), flush=True)
    # bake
    col = np.full((S, S, 3), 0.25, np.float32); img = bpy.data.images.new('b', S, S, float_buffer=True); img.colorspace_settings.name = 'Non-Color'; mat = bpy.data.materials.new('bake'); mat.use_nodes = True; tn = mat.node_tree.nodes.new('ShaderNodeTexImage'); tn.image = img; mat.node_tree.nodes.active = tn
    bpy.ops.mesh.primitive_plane_add(size=6, location=(0, 0, -0.002)); floor = bpy.context.object; allo = [o for o in bpy.data.objects if o.type == 'MESH']
    for o in allo: o.hide_render = True
    def bake(o, kind, src=None, samples=1):
        scene.cycles.samples = samples; img.pixels.foreach_set(np.full(S * S * 4, -1, np.float32)); only(o)
        if src: src.hide_render = False; src.select_set(True)
        b = scene.render.bake; b.use_selected_to_active = bool(src); b.cage_extrusion = 0.02 * max(o.dimensions); b.max_ray_distance = 0.07 * max(o.dimensions); b.margin = 6; b.use_clear = False; o.hide_render = False; bpy.ops.object.bake(type=kind); o.hide_render = True
        if src: src.hide_render = True
        return pull(img)
    for n in names:
        o = slim[n]; o.data.materials.clear(); o.data.materials.append(mat); c = bake(o, 'EMIT', hi[n]); floor.hide_render = n in ('lamp', 'striplight', 'factorylamp', 'clock', 'ring', 'camera', 'books'); a = bake(o, 'AO', None, 24); floor.hide_render = True; m = c[..., 0] >= 0; a = np.where(a[..., :1] < 0, 1, a[..., :1])
        sr = np.clip(c, 0, 1); sr = np.where(sr <= 0.0031308, sr * 12.92, 1.055 * sr ** (1 / 2.4) - 0.055); col[m] = (sr * np.clip(0.35 + 0.72 * np.sqrt(np.clip(a, 0, 1)), 0, 1))[m]; print('bake', n, int(m.sum()), flush=True)
    rect = {}
    for t, o in tile.items():
        _, _, u = area(o); rect[t] = u; x0, y0 = np.floor(u.min(0) * S - 2).astype(int); x1, y1 = np.ceil(u.max(0) * S + 2).astype(int); yy, xx = np.mgrid[max(0, y0):min(S, y1), max(0, x0):min(S, x1)]; p = (np.stack([xx + 0.5, yy + 0.5], -1) / S - u[0]); ex, ey = u[1] - u[0], u[3] - u[0]; U, V = (p @ ex) / (ex @ ex), (p @ ey) / (ey @ ey); im = T[t]; h, w = im.shape[:2]
        from scipy.ndimage import map_coordinates as mc
        q = np.linalg.norm(ex) * S / w; src = im if q >= 0.9 else __import__('scipy.ndimage', fromlist=['x']).gaussian_filter(im, (0.35 / q, 0.35 / q, 0)); col[max(0, y0):min(S, y1), max(0, x0):min(S, x1)] = np.stack([mc(src[..., c], [np.clip((1 - V) * h - 0.5, 0, h - 1), np.clip(U * w - 0.5, 0, w - 1)], order=1) for c in range(3)], -1)
    from PIL import Image
    pic = Image.fromarray((np.clip(col[::-1], 0, 1) * 255 + 0.5).astype(np.uint8)); pic.save(f'{TMP}/atlas.png'); f = io.BytesIO(); pic.save(f, 'WEBP', quality=80, method=6)
    # the shapes
    blob, index, off = [], {}, 0
    def put(n, near, far):
        nonlocal off; e = []
        for g in (near, far):
            v, i = weld(g); assert len(v) < 65536; blob.append(v.tobytes()); blob.append(i.tobytes() + b'\0' * (-i.nbytes % 4)); e += [len(v), len(i)]; off += 0
        p = near['p']; index[n] = e + [round(float(x), 2) for x in (*p.min(0), *p.max(0))]
    for n in names:
        o = slim[n]; h = hi[n].data; V = [v.co for v in h.vertices]; tree = BVHTree.FromPolygons(V, [tuple(p.vertices) for p in h.polygons]); lit = np.array([h.materials[p.material_index].name.split('.')[0] in GLOW for p in h.polygons]); k = REAL[n][3]; kinds = lambda C: np.array([3 if (r := tree.find_nearest(c))[2] is not None and lit[r[2]] else k for c in C])
        near = geo(o, kinds); decimate(o, REAL[n][2]); o.data.set_sharp_from_angle(angle=0.7); put(n, near, geo(o, kinds))
    for n, fn in own.OWN.items():
        gs = []
        for lo in (False, True):
            m = own.M(lo, seed=7); fn(m); P, N, K = np.array(m.V), np.array(m.N), np.array(m.K); uv = np.array(m.U); R = [rect[t] for t in m.T]; u = np.array([r[0] + (r[1] - r[0]) * (0.02 + 0.96 * a) + (r[3] - r[0]) * (0.02 + 0.96 * b) for r, (a, b) in zip(R, uv)]); A = shade(P, N, P, m.F, n not in own.FREE, n in ('panel', 'menu', 'screen0', 'screen1', 'curtain', 'blind') or n.startswith(('poster', 'picture', 'board'))); c = np.array(m.F).ravel(); gs.append(dict(p=P[c], n=N[c], u=u[c], k=K[c], a=np.where(K[c] == 3, 1, A[c])))
        put(n, *gs)
    b = b''.join(blob); index = {n: v for n, v in index.items()}; open(OUT, 'w').write("// The furniture of the rooms inside houses (see rooms.js), made by tools/rooms/make.py. The real models are from Poly Haven\n// (polyhaven.com), free for any use (CC0); the rest are our own. index: corners and triangles near, then far, then its size\nexport const ROOM_ART = {\n  map: 'data:image/webp;base64," + base64.b64encode(f.getvalue()).decode() + "',\n  mesh: '" + base64.b64encode(b).decode() + "',\n  index: " + json.dumps(index, separators=(',', ':')) + ",\n};\n")
    print('picture', len(f.getvalue()) // 1024, 'KB, shapes', len(b) // 1024, 'KB, triangles near', sum(v[1] for v in index.values()), 'far', sum(v[3] for v in index.values()))


main()
