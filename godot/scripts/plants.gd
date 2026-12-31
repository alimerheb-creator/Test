extends RefCounted
## The trees, bushes, rocks and grass tufts, built in code from cards with drawn leaves (textures/, made by
## tools/make_textures.py). Trees come in two weights: full ones near the camera, light ones in the distance.

const SHADER := preload("res://shaders/foliage.gdshader")

## A mesh being built: vertices, normals, colours (sway, depth in the crown, own shade), texture places, triangles.
class Build:
	var v := PackedVector3Array()
	var n := PackedVector3Array()
	var c := PackedColorArray()
	var u := PackedVector2Array()
	var i := PackedInt32Array()

	func add(p: Vector3, nm: Vector3, col: Color, uv: Vector2) -> int:
		v.append(p)
		n.append(nm.normalized())
		c.append(col)
		u.append(uv)
		return v.size() - 1

	func to(m: ArrayMesh, mat: Material) -> void:
		var a := []
		a.resize(Mesh.ARRAY_MAX)
		a[Mesh.ARRAY_VERTEX] = v
		a[Mesh.ARRAY_NORMAL] = n
		a[Mesh.ARRAY_COLOR] = c
		a[Mesh.ARRAY_TEX_UV] = u
		a[Mesh.ARRAY_INDEX] = i
		m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
		m.surface_set_material(m.get_surface_count() - 1, mat)


static func leaf_mat(tex: String, tint: Color, gain: float, wind := 0.12, wood := Color(0.62, 0.55, 0.5)) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = SHADER
	m.set_shader_parameter("leaf", load("res://textures/%s.png" % tex))
	m.set_shader_parameter("bark", load("res://textures/bark.png"))
	m.set_shader_parameter("wood_tint", wood)
	m.set_shader_parameter("tint", tint)
	m.set_shader_parameter("gain", gain)
	m.set_shader_parameter("wind", wind)
	return m


## A tapering tube through the points [[place, radius], ...].
static func _tube(b: Build, pts: Array, seg: int) -> void:
	var first := b.v.size()
	var run := 0.0
	for k in pts.size():
		var p: Vector3 = pts[k][0]
		var r: float = pts[k][1]
		var dir: Vector3 = (pts[mini(k + 1, pts.size() - 1)][0] - pts[maxi(k - 1, 0)][0]).normalized()
		if k > 0:
			run += p.distance_to(pts[k - 1][0])
		var x := dir.cross(Vector3.FORWARD if absf(dir.z) < 0.9 else Vector3.UP).normalized()
		var y := x.cross(dir)
		for s in seg + 1:
			var a := s * TAU / seg
			var o := x * cos(a) + y * sin(a)
			b.add(p + o * r, o, Color(0, 1, 0.5, 0), Vector2(s / float(seg) * 2.0, run * 0.7))
	for k in pts.size() - 1:
		for s in seg:
			var q := first + k * (seg + 1) + s
			b.i.append_array([q, q + 1, q + seg + 1, q + 1, q + seg + 2, q + seg + 1])


## A branch card from base out along dir, len long and wide across, drooping, in seg pieces; its texture's foot at the base.
static func _branch(b: Build, base: Vector3, dir: Vector3, length: float, wide: float, droop: float, seg: int, up: Vector3,
		own: float, sway: float, inner := 0.45) -> void:
	var side := dir.cross(Vector3.UP).normalized() * wide * 0.5
	if absf(dir.y) > 0.9:
		side = up.cross(dir).normalized() * wide * 0.5
	var first := b.v.size()
	for k in seg + 1:
		var t := k / float(seg)
		var p := base + dir * length * t + Vector3.DOWN * droop * t * t * length
		var nm := (up + dir * (0.35 + 0.7 * t)).normalized()
		var c := Color(sway * t, lerpf(inner, 1.0, t), own)
		b.add(p - side, nm, c, Vector2(0, 1.0 - t))
		b.add(p + side, nm, c, Vector2(1, 1.0 - t))
	for k in seg:
		var q := first + k * 2
		b.i.append_array([q, q + 1, q + 2, q + 1, q + 3, q + 2])


## A square card of leaves at p, facing nm, turned by spin; lit from the crown's middle at mid.
static func _tuft(b: Build, p: Vector3, nm: Vector3, spin: float, size: float, mid: Vector3, depth: float, own: float, sway: float) -> void:
	var x := nm.cross(Vector3.UP if absf(nm.y) < 0.95 else Vector3.RIGHT).normalized()
	var y := x.cross(nm)
	var bx := (x * cos(spin) + y * sin(spin)) * size * 0.5
	var by := (y * cos(spin) - x * sin(spin)) * size * 0.5
	var first := b.v.size()
	for e in [[-1, -1], [1, -1], [1, 1], [-1, 1]]:
		var q: Vector3 = p + bx * e[0] + by * e[1]
		b.add(q, (q - mid).normalized() + Vector3.UP * 0.25, Color(sway, depth, own), Vector2(e[0] * 0.5 + 0.5, e[1] * 0.5 + 0.5))
	b.i.append_array([first, first + 1, first + 2, first, first + 2, first + 3])


## A spruce about 8.6 m tall: tiers of drooping branches, shorter and closer to the tip.
static func spruce(mat: Material, light: bool) -> ArrayMesh:
	var g := RandomNumberGenerator.new()
	g.seed = 5
	var m := ArrayMesh.new()
	var b := Build.new()
	_tube(b, [[Vector3(0, -0.4, 0), 0.24], [Vector3(0, 1.0, 0), 0.18], [Vector3(0, 8.0, 0), 0.03]], 4 if light else 7)
	var tiers := 7 if light else 15
	for k in tiers:
		var f := k / float(tiers - 1)
		var y := lerpf(1.3, 7.7, pow(f, 0.92))
		var l := 2.25 * pow(1.0 - f, 0.8) + 0.42
		var n := (5 if f < 0.6 else 4) if light else (7 if f < 0.45 else (6 if f < 0.75 else 4))
		var turn := g.randf() * TAU
		for i in n:
			var a := turn + (i + g.randf_range(-0.2, 0.2)) * TAU / n
			var rise := lerpf(-0.12, 0.42, f)
			var d := Vector3(cos(a), rise, sin(a)).normalized()
			var q := l * g.randf_range(0.82, 1.12)
			_branch(b, Vector3(0, y + g.randf_range(-0.12, 0.12), 0), d, q, q * (1.25 if light else 0.92), 0.28 * (1.0 - f), 1 if light else 2,
				Vector3.UP, g.randf(), 0.35 + 0.5 * f)
	for i in 2:
		var a := i * PI / 2.0
		_branch(b, Vector3(0, 7.1, 0), Vector3.UP, 1.7, 0.95, 0.0, 1, Vector3(cos(a), 0, sin(a)), 0.7, 0.9, 0.8)
	b.to(m, mat)
	return m


## A broad-leaved tree about 7 m tall: a forked trunk and a crown of a few round masses of leaves.
static func broadleaf(mat: Material, light: bool) -> ArrayMesh:
	var g := RandomNumberGenerator.new()
	g.seed = 12
	var m := ArrayMesh.new()
	var b := Build.new()
	_tube(b, [[Vector3(0, -0.4, 0), 0.3], [Vector3(0.03, 0.6, 0), 0.2], [Vector3(-0.06, 2.4, 0.05), 0.15], [Vector3(0.05, 4.6, 0), 0.06]], 4 if light else 8)
	var masses := [[Vector3(0, 5.1, 0), 1.75], [Vector3(1.15, 4.1, 0.5), 1.35], [Vector3(-1.05, 4.3, 0.55), 1.4], [Vector3(-0.1, 4.0, -1.2), 1.4],
		[Vector3(0.25, 3.7, 1.15), 1.2]]
	if not light:
		for k in range(1, masses.size()):
			var e: Vector3 = masses[k][0]
			_tube(b, [[Vector3(0, 2.0 + 0.2 * k, 0), 0.1], [e * Vector3(0.55, 0.0, 0.55) + Vector3(0, e.y - 0.75, 0), 0.06], [e, 0.03]], 5)
	var mid := Vector3(0, 4.0, 0)
	for s in masses:
		var o: Vector3 = s[0]
		var r: float = s[1]
		var n := 6 if light else 20
		for i in n:
			# spread evenly over the ball, a little inside its skin
			var y := 1.0 - 2.0 * (i + 0.5) / n
			var a := i * 2.399963 + r * 9.0
			var d := Vector3(cos(a) * sqrt(1.0 - y * y), y, sin(a) * sqrt(1.0 - y * y))
			var p := o + d * r * g.randf_range(0.55, 0.9) * Vector3(1, 0.85, 1)
			var face := (d + Vector3(g.randf_range(-0.6, 0.6), g.randf_range(-0.4, 0.8), g.randf_range(-0.6, 0.6))).normalized()
			var deep := clampf(0.55 + 0.22 * (p.y - 3.4) + 0.12 * (p - mid).length(), 0.42, 1.0)
			_tuft(b, p, face, g.randf() * TAU, r * (1.75 if light else 1.12), mid, deep, g.randf(), 0.5)
	b.to(m, mat)
	return m


## A tree in the far distance: two crossed cards for a spruce (the branch picture stands in for the whole tree), a trunk
## and three tufts for a broad-leaved one.
static func distant(mat: Material, conifer: bool) -> ArrayMesh:
	var m := ArrayMesh.new()
	var b := Build.new()
	if conifer:
		for i in 2:
			var a := i * PI / 2.0
			_branch(b, Vector3(0, 0.5, 0), Vector3.UP, 8.2, 4.6, 0.0, 1, Vector3(cos(a), 0, sin(a)), 0.4, 0.0, 0.6)
	else:
		_tube(b, [[Vector3(0, -0.4, 0), 0.24], [Vector3(0, 3.6, 0), 0.14]], 3)
		for e in [[Vector3(0, 4.5, 0), Vector3(1, 0.1, 0.2)], [Vector3(0, 4.4, 0), Vector3(-0.2, 0.1, 1)], [Vector3(0, 4.3, 0), Vector3(0.1, 1, 0.1)]]:
			_tuft(b, e[0], (e[1] as Vector3).normalized(), 0.4, 5.0, Vector3(0, 3.6, 0), 0.8, 0.5, 0.0)
	b.to(m, mat)
	return m


static func bush(mat: Material) -> ArrayMesh:
	var g := RandomNumberGenerator.new()
	g.seed = 3
	var m := ArrayMesh.new()
	var b := Build.new()
	for i in 15:
		var y := 1.0 - 1.1 * (i + 0.5) / 15.0
		var a := i * 2.399963
		var d := Vector3(cos(a) * sqrt(1.0 - y * y), y, sin(a) * sqrt(1.0 - y * y))
		var p := Vector3(0, 0.2, 0) + d * Vector3(0.62, 0.5, 0.62) * g.randf_range(0.7, 1.0)
		_tuft(b, p, (d + Vector3(g.randf_range(-0.5, 0.5), 0.3, g.randf_range(-0.5, 0.5))).normalized(), g.randf() * TAU, 0.95, Vector3(0, -0.1, 0),
			clampf(0.5 + p.y * 0.6, 0.4, 1.0), g.randf(), 0.25)
	b.to(m, mat)
	return m


## A date palm: a trunk that leans out near the top and a crown of drooping fronds.
static func palm(mat: Material) -> ArrayMesh:
	var g := RandomNumberGenerator.new()
	g.seed = 8
	var m := ArrayMesh.new()
	var b := Build.new()
	_tube(b, [[Vector3(0, -0.4, 0), 0.3], [Vector3(0, 0.5, 0), 0.21], [Vector3(0, 4.0, 0.02), 0.17], [Vector3(0, 6.2, 0.2), 0.16], [Vector3(0, 7.3, 0.4), 0.2]], 8)
	for i in 22:
		var a := i * 2.399963
		var rise := lerpf(1.1, -0.45, i / 21.0)
		var d := Vector3(cos(a), rise, sin(a)).normalized()
		_branch(b, Vector3(0, 7.35, 0.4), d, g.randf_range(2.6, 3.2), 0.85, 0.45, 4, Vector3.UP, g.randf(), 0.6, 0.7)
	b.to(m, mat)
	return m


## A boulder: a ball pushed in and out by noise, its underside flat.
static func rock(tint: Color) -> ArrayMesh:
	var s := SphereMesh.new()
	s.radius = 1.0
	s.height = 2.0
	s.radial_segments = 18
	s.rings = 10
	var a := s.get_mesh_arrays()
	var v: PackedVector3Array = a[Mesh.ARRAY_VERTEX]
	var nz := FastNoiseLite.new()
	nz.noise_type = FastNoiseLite.TYPE_CELLULAR
	nz.cellular_return_type = FastNoiseLite.RETURN_DISTANCE2_SUB
	nz.frequency = 0.55
	nz.seed = 4
	for i in v.size():
		var p := v[i]
		p *= 0.86 + 0.3 * nz.get_noise_3dv(p * 1.0) + 0.07 * nz.get_noise_3dv(p * 3.0 + Vector3.ONE * 9.0)
		v[i] = Vector3(p.x, maxf(p.y * 0.68, -0.4), p.z)
	a[Mesh.ARRAY_VERTEX] = v
	var st := SurfaceTool.new()
	st.create_from_arrays(a)
	st.generate_normals()
	var m := st.commit()
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = load("res://textures/rock.png")
	mat.normal_enabled = true
	mat.normal_texture = load("res://textures/rock_n.png")
	mat.albedo_color = Color(tint.r * 2.0, tint.g * 2.0, tint.b * 2.0)
	mat.roughness = 0.95
	mat.metallic_specular = 0.2
	mat.uv1_triplanar = true
	mat.uv1_scale = Vector3.ONE * 0.45
	m.surface_set_material(0, mat)
	return m


## A tuft of grass: three crossed cards.
static func grass_tuft() -> ArrayMesh:
	var m := ArrayMesh.new()
	var b := Build.new()
	for k in 3:
		var a := k * PI / 3.0
		var x := Vector3(cos(a), 0, sin(a)) * 0.55
		var o := Vector3(-sin(a), 0, cos(a)) * 0.1
		var q := b.v.size()
		b.add(o - x, Vector3.UP, Color.WHITE, Vector2(0, 1))
		b.add(o + x, Vector3.UP, Color.WHITE, Vector2(1, 1))
		b.add(o + x + Vector3(0, 0.44, 0), Vector3.UP, Color.WHITE, Vector2(1, 0))
		b.add(o - x + Vector3(0, 0.44, 0), Vector3.UP, Color.WHITE, Vector2(0, 0))
		b.i.append_array([q, q + 1, q + 2, q, q + 2, q + 3])
	b.to(m, null)
	return m
