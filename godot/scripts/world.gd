extends Node3D
## Sixth Front (Godot edition): the battle's root. Lighting, quality levels, materials and effects, and the match:
## the menus, deploying, both armies and the end.

static var I: Node3D
## The menu's choices, kept while the battle reloads (for another map, or to play again).
static var keep := {}

const D := preload("res://scripts/data.gd")
const PlayerScript := preload("res://scripts/player.gd")
const SoldierScript := preload("res://scripts/soldier.gd")
const TankScript := preload("res://scripts/tank.gd")
const HeliScript := preload("res://scripts/heli.gd")
const JetScript := preload("res://scripts/jet.gd")
const ProjScript := preload("res://scripts/proj.gd")
const HudScript := preload("res://scripts/hud.gd")
const MenuScript := preload("res://scripts/menu.gd")
const MapScript := preload("res://scripts/map.gd")
const TerrainScript := preload("res://scripts/terrain.gd")
const ConquestScript := preload("res://scripts/conquest.gd")
const GroundScript := preload("res://scripts/ground.gd")
const GuardScript := preload("res://scripts/guard.gd")
const QNAMES := ["LOW", "MEDIUM", "HIGH", "ULTRA"]

var fplus := true
var method := ""
var mobile := false
var quality := 2
var env: Environment
var sun: DirectionalLight3D
var blue: DirectionalLight3D  # the sky's cold light in the shade
var mats := {}
var sounds := {}
var player: CharacterBody3D
var hud: Control
var menu: Control
var conquest: Node
var ground: Node = null  # (Aviation: the airbases' installations and their C-RAM guns)
var soldiers: Array = []
var vehicles: Array = []
var menu_open := true
var difficulty := "normal"
var per_team := 12
var fov := 75.0
var sens := 1.0
var overview: Camera3D
var _decals: Array[Node3D] = []
var _hole_tex: GradientTexture2D
var _flash_mat: StandardMaterial3D
var _glow := {}
var _detail: StandardMaterial3D
var _soldier_mat: StandardMaterial3D


func _ready() -> void:
	I = self
	method = RenderingServer.get_current_rendering_method()
	if GuardScript.start(get_tree(), method):
		process_mode = Node.PROCESS_MODE_DISABLED
		return
	add_child(GuardScript.new())
	randomize()
	if keep.is_empty():
		# the battle and map chosen last time (the menu saves them)
		var cf := ConfigFile.new()
		if cf.load("user://settings.cfg") == OK:
			var i: int = cf.get_value("game", "map", 0)
			if cf.get_value("game", "battle", "infantry") == "air":
				D.use_air_map(clampi(cf.get_value("game", "air_map", 0), 0, D.AIR_MAPS.size() - 1))
				D.air_mode = "strike" if cf.get_value("game", "air_mode", "air") == "strike" else "air"
				D.air_plane = clampi(cf.get_value("game", "air_plane", 0), 0, 1)
			elif i != D.map and i >= 0 and i < D.MAPS.size():
				D.use_map(i)
	var air := D.battle == "air"
	ProjScript.aams.clear()
	ProjScript.ordnance.clear()
	fplus = method == "forward_plus"
	mobile = OS.has_feature("mobile")
	per_team = keep.get("size", (4 if mobile else 6) if air else (8 if mobile else 12))
	difficulty = keep.get("diff", difficulty)
	for n in ["rifle", "smg", "lmg", "sniper", "pistol", "reload", "empty", "step", "hit", "boom", "knife", "engine", "rotor", "revive",
			"jet", "cannon", "missile", "seek", "lock", "warn", "cram", "beep", "beepfast", "siren"]:
		sounds[n] = load("res://sounds/%s.wav" % n)
	for n in ["engine", "rotor", "jet", "cannon", "seek", "lock", "warn", "cram", "beep", "beepfast", "siren"]:
		var eng: AudioStreamWAV = sounds[n]
		eng.loop_mode = AudioStreamWAV.LOOP_FORWARD
		eng.loop_end = int(eng.get_length() * eng.mix_rate)
	_make_materials()
	_make_environment()
	TerrainScript.build(self)
	MapScript.build(self)
	conquest = ConquestScript.new()
	add_child(conquest)
	conquest.setup(self, D.AIR["tickets"] * per_team if air else D.RULES["tickets"])
	overview = Camera3D.new()
	add_child(overview)
	overview.position = Vector3(-70, 60, 250)
	overview.look_at(Vector3(0, 5, 0))
	if air:
		overview.far = 14000.0
		overview.position = Vector3(-1500, 700, 1900)
		overview.look_at(Vector3(0, 150, 0))
	overview.current = true
	player = PlayerScript.new()
	add_child(player)
	player.global_position = Vector3(0, -50, 0)
	var layer := CanvasLayer.new()
	add_child(layer)
	hud = HudScript.new()
	layer.add_child(hud)
	var ml := CanvasLayer.new()
	ml.layer = 2
	add_child(ml)
	menu = MenuScript.new()
	ml.add_child(menu)
	# (the graphics level chosen last time; MEDIUM to begin with, and LOW after a crash)
	var gf := ConfigFile.new()
	gf.load("user://settings.cfg")
	set_quality(keep.get("gfx", 0 if GuardScript.low() else gf.get_value("game", "gfx", 1)))
	menu.sel_class = keep.get("class", menu.sel_class)
	menu.show_main()
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--shot="):
			_shots(a.substr(7))
		elif a == "--demo-tank":
			_demo_tank()
		elif a == "--demo-knife":
			_demo_knife()


## Test helper: `-- --demo-tank` (record it with --write-movie) films a tank fight: you drive the Abrams out and
## duel a T-90 with a bot crew.
func _demo_tank() -> void:
	set_meta("shot", true)
	await get_tree().process_frame
	start_match("assault")
	# the duel on the flat ground of Vanguard's headquarters, everyone else out of the way
	var ab = vehicles[0]
	var t9 = vehicles[1]
	var crew: Node = null
	for s in soldiers:
		if s != player:
			if s.team == 1 and crew == null:
				crew = s
			s.process_mode = Node.PROCESS_MODE_DISABLED
			s.visible = false
	ab.home = Transform3D(Basis(), Vector3(3, TerrainScript.height(3, 250) + 0.3, 250))
	ab._respawn()
	var p0 := Vector3(-4, TerrainScript.height(-4, 172) + 0.3, 172)
	t9.home = Transform3D(Basis(Vector3.UP, PI), p0)
	t9._respawn()
	t9.enter(crew)
	t9._goal = p0
	t9._goal_t = 999.0
	t9._think = 0.5
	t9.reload = 3.0
	ab.enter(player)
	var key := InputEventKey.new()
	key.physical_keycode = KEY_W
	key.pressed = true
	Input.parse_input_event(key)
	var done := -1
	for f in 480:
		t9._goal_t = 999.0
		if f == 75:
			key.pressed = false
			Input.parse_input_event(key)
		if f >= 30 and not t9.dead:
			var to: Vector3 = t9.global_position + Vector3(0, 1.4, 0) - (ab.global_position + Vector3(0, 3.6, 0))
			ab._cam_yaw = lerp_angle(ab._cam_yaw, atan2(-to.x, -to.z), 0.08)
			ab._cam_pitch = lerpf(ab._cam_pitch, atan2(to.y, Vector2(to.x, to.z).length()), 0.08)
			var m0: Vector3 = ab.muzzle.global_position
			var mr := get_world_3d().direct_space_state.intersect_ray(PhysicsRayQueryParameters3D.create(m0, m0 - ab.barrel.global_basis.z * 300.0, 5, [ab.get_rid()]))
			if ab.reload <= 0.0 and not mr.is_empty() and (mr.position as Vector3).distance_to(t9.global_position) < 5.0:
				ab._cannon()
				print("fire f=", f, " t90 hp=", t9.health, " abrams hp=", ab.health)
		if t9.dead and done < 0:
			done = f
			print("T-90 destroyed f=", f, " abrams hp=", ab.health)
		if ab.dead:
			print("abrams destroyed f=", f)
			break
		if done >= 0 and f > done + 80:
			break
		await get_tree().process_frame
	get_tree().quit()


## Test helper: `-- --demo-knife` (record it with --write-movie) films the knife: two stabs on an enemy in front
## of you, then a takedown on one with his back to you.
func _demo_knife() -> void:
	set_meta("shot", true)
	await get_tree().process_frame
	start_match("assault")
	var p0 := Vector3(-8, 0, 22)
	p0.y = TerrainScript.height(p0.x, p0.z) + 0.05
	player.global_position = p0
	player.yaw = 0.0
	player.pitch = -0.08
	player._protect = 999.0
	var foes := []
	for s in soldiers:
		if s != player:
			s.set_physics_process(false)
			if s.team != player.team and foes.size() < 2:
				foes.append(s)
	var spots := [[0.0, PI], [-1.0, -1.0]]
	for i in 2:
		var a: float = spots[i][0]
		var q: Vector3 = p0 + Vector3(-sin(a), 0, -cos(a)) * 1.9
		q.y = TerrainScript.height(q.x, q.z)
		foes[i].global_position = q
		foes[i].rotation.y = spots[i][1]
		foes[i]._protect = 0.0
	for f in 30:
		await get_tree().process_frame
	player._melee()
	for f in 24:
		await get_tree().process_frame
	player._melee()
	for f in 45:
		await get_tree().process_frame
	var to: Vector3 = foes[1].global_position - player.global_position
	var y1 := atan2(-to.x, -to.z)
	for f in 20:
		player.yaw = lerp_angle(0.0, y1, smoothstep(0.0, 1.0, (f + 1) / 20.0))
		await get_tree().process_frame
	for f in 10:
		await get_tree().process_frame
	player._melee()
	for f in 70:
		await get_tree().process_frame
	get_tree().quit()


## Test helper: `-- --shot=/path/prefix` starts a battle and saves screenshots from a few places, then quits.
func _shots(prefix: String) -> void:
	set_meta("shot", true)
	await get_tree().process_frame
	start_match("assault")
	var views := [[Vector3(0, 0, 200), 0.0, -0.05], [Vector3(-8, 0, 22), 0.2, -0.02], [Vector3(-118, 0, 130), -2.3, -0.05], [Vector3(30, 0, -20), PI, 0.0]]
	var knife_only := OS.get_cmdline_user_args().has("--knife-only")
	for i in (0 if knife_only else views.size()):
		var v: Vector3 = views[i][0]
		player.global_position = Vector3(v.x, TerrainScript.height(v.x, v.z) + 0.2, v.z)
		player.yaw = views[i][1]
		player.pitch = views[i][2]
		player._protect = 999.0
		for f in 150:
			await get_tree().process_frame
		get_viewport().get_texture().get_image().save_png("%s-%d.png" % [prefix, i])
	# the knife at three points of the stab and of the takedown
	player._protect = 999.0
	for f in 40:
		await get_tree().process_frame
	player.set_physics_process(false)
	for back in [false, true]:
		player._melee_back = back
		player._melee_len = 0.8 if back else 0.5
		for ph in [0.25, 0.42, 0.6]:
			player._melee_t = player._melee_len * (1.0 - ph)
			player._viewmodel(1.0, 0.0, false)
			for f in 8:
				await get_tree().process_frame
			get_viewport().get_texture().get_image().save_png("%s-knife%d-%d.png" % [prefix, int(back), int(ph * 100)])
	get_tree().quit()


## Reloads the battle on map i (KARSA VALLEY 0, DUST RIDGE 1, OLD TOWN 2; or with air, the Aviation maps: HIGHLANDS
## 0), keeping the menu's choices.
func reload(i: int, air := D.battle == "air") -> void:
	keep = {"size": per_team, "diff": difficulty, "gfx": quality, "class": menu.sel_class}
	if air != (D.battle == "air"):
		keep.erase("size")
	if air != (D.battle == "air") or i != (D.air_map if air else D.map):
		if air:
			D.use_air_map(i)
		else:
			D.use_map(i)
		menu.loading()
		# let the menu show it's loading before the new map is built
		await get_tree().process_frame
		await get_tree().process_frame
	get_tree().reload_current_scene()


func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo and e.physical_keycode == KEY_F2:
		choose_quality((quality + 1) % 4)


func mat(n: String) -> Material:
	return mats[n]


# ---------------------------------------------------------------- lighting and quality

func _make_environment() -> void:
	sun = DirectionalLight3D.new()
	var L: Dictionary = D.LOOK
	sun.rotation_degrees = L["sun"]
	sun.light_color = L["sun_color"]
	sun.light_energy = L["sun_energy"]
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 130.0
	sun.directional_shadow_blend_splits = true
	add_child(sun)
	# the cold blue light of the sky in the shade: from high up on the side away from the sun, with no shadows of its own
	blue = DirectionalLight3D.new()
	blue.sky_mode = DirectionalLight3D.SKY_MODE_LIGHT_ONLY
	blue.light_color = L["fill"]
	blue.light_energy = L["fill_energy"]
	blue.light_specular = 0.2
	var back := sun.basis.z
	blue.basis = Basis.looking_at(-Vector3(-back.x, 1.4, -back.z).normalized(), Vector3.UP)
	add_child(blue)
	if D.battle == "air":
		# the light the land throws back up onto the jets (only they're on layer 2): from below and from the side away
		# from the sun, so the shade under and beside a jet isn't black
		var fill := DirectionalLight3D.new()
		fill.light_cull_mask = 2
		fill.sky_mode = DirectionalLight3D.SKY_MODE_LIGHT_ONLY
		fill.light_color = Color(0.66, 0.74, 0.92)
		fill.light_energy = 0.6
		var s := sun.basis.z
		fill.basis = Basis.looking_at(-Vector3(-s.x, -absf(s.y) * 0.8, -s.z).normalized(), Vector3.UP)
		add_child(fill)
	var sky_mat := ShaderMaterial.new()
	sky_mat.shader = preload("res://shaders/golden_sky.gdshader")
	sky_mat.set_shader_parameter("sun_tint", L["sun_color"])
	sky_mat.set_shader_parameter("ground", L["ground"])
	sky_mat.set_shader_parameter("wisps", load("res://textures/wisps.png"))
	var sky := Sky.new()
	sky.sky_material = sky_mat
	env = Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_color = L["ambient"]
	env.ambient_light_energy = L["ambient_energy"]
	env.ambient_light_sky_contribution = 0.35
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_white = 6.0
	env.tonemap_exposure = L["exposure"]
	env.glow_intensity = 0.45
	env.glow_bloom = 0.03
	env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SOFTLIGHT
	env.fog_enabled = true
	env.fog_light_color = L["fog"]
	env.fog_density = L["fog_density"]
	env.fog_sun_scatter = 0.3
	env.fog_aerial_perspective = 0.5
	env.fog_sky_affect = L.get("sky_fog", 0.25)
	env.adjustment_enabled = true
	env.adjustment_contrast = 1.06
	env.adjustment_saturation = 1.1
	env.volumetric_fog_density = 0.005
	env.volumetric_fog_albedo = L["vfog"]
	env.volumetric_fog_anisotropy = 0.55
	env.volumetric_fog_length = 80.0
	env.volumetric_fog_sky_affect = 0.0
	env.ssao_radius = 1.2
	env.ssao_intensity = 1.8
	env.sdfgi_use_occlusion = true
	env.sdfgi_energy = 0.8
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)


## The player picked a graphics level: use it and remember it.
func choose_quality(q: int) -> void:
	set_quality(q)
	GuardScript.chose(quality)
	var cf := ConfigFile.new()
	cf.load("user://settings.cfg")
	cf.set_value("game", "gfx", quality)
	cf.save("user://settings.cfg")


func set_quality(q: int) -> void:
	quality = clampi(q, 0, 3)
	var vp := get_viewport()
	env.ssao_enabled = fplus and quality >= 1
	env.sdfgi_enabled = fplus and quality >= 3  # (costs a quarter of the frame and much memory: ULTRA only)
	env.volumetric_fog_enabled = fplus and quality >= 2
	env.ssil_enabled = fplus and quality >= 3
	env.ssr_enabled = fplus and quality >= 3
	env.glow_enabled = quality >= 1
	# the bounced light (ULTRA) takes the place of the blue ambient light, so the blue fill makes up for it; and the
	# Compatibility renderer adds its lights up brighter
	blue.light_energy = D.LOOK["fill_energy"] * (3.2 if env.sdfgi_enabled else 1.0)
	sun.light_energy = D.LOOK["sun_energy"] * (0.5 if method == "gl_compatibility" else 1.0)
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS if quality >= 1 else DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	sun.light_angular_distance = 0.5 if quality >= 3 else 0.0
	RenderingServer.directional_shadow_atlas_set_size(4096 if quality >= 2 else 2048, true)
	vp.msaa_3d = Viewport.MSAA_2X if not fplus and quality >= 2 else Viewport.MSAA_DISABLED
	TerrainScript.detail(quality, mobile)
	if method == "gl_compatibility":
		return
	vp.use_taa = fplus and quality >= 2
	vp.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA if not vp.use_taa else Viewport.SCREEN_SPACE_AA_DISABLED
	var scale: float = ([0.6, 0.8, 1.0, 1.0] if mobile else [0.67, 0.85, 1.0, 1.0])[quality]
	vp.scaling_3d_mode = Viewport.SCALING_3D_MODE_FSR if scale < 1.0 else Viewport.SCALING_3D_MODE_BILINEAR
	vp.scaling_3d_scale = scale


# ---------------------------------------------------------------- materials (made in code: no texture files)

func _noise_mat(cols: Array, freq: float, bump: float, rough: float, tile: float, cellular := false, metal := 0.0, world := true) -> StandardMaterial3D:
	var n := FastNoiseLite.new()
	n.noise_type = FastNoiseLite.TYPE_CELLULAR if cellular else FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	n.frequency = freq
	n.fractal_octaves = 5
	n.seed = randi() % 100000
	var g := Gradient.new()
	var offs := PackedFloat32Array()
	for i in cols.size():
		offs.append(i / float(cols.size() - 1))
	g.offsets = offs
	g.colors = PackedColorArray(cols)
	var sz := 256 if mobile else 512
	var alb := NoiseTexture2D.new()
	alb.width = sz
	alb.height = sz
	alb.seamless = true
	alb.noise = n
	alb.color_ramp = g
	var nor := NoiseTexture2D.new()
	nor.width = sz
	nor.height = sz
	nor.seamless = true
	nor.noise = n
	nor.as_normal_map = true
	nor.bump_strength = bump
	var m := StandardMaterial3D.new()
	m.albedo_texture = alb
	m.normal_enabled = true
	m.normal_texture = nor
	m.roughness = rough
	m.metallic = metal
	m.uv1_triplanar = true
	m.uv1_world_triplanar = world
	m.uv1_scale = Vector3.ONE / tile
	return m


func _pattern_mat(kind: String, base: Color, rough: float, tile: float, metal := 0.0) -> StandardMaterial3D:
	var S := 256
	var nz := FastNoiseLite.new()
	nz.frequency = 0.03
	nz.fractal_octaves = 4
	nz.seed = randi() % 100000
	var ni := nz.get_seamless_image(S, S)
	var h := Image.create(S, S, false, Image.FORMAT_RGBA8)
	var a := Image.create(S, S, false, Image.FORMAT_RGBA8)
	for y in S:
		for x in S:
			var n := ni.get_pixel(x, y).r
			var hv := 0.0
			var c := base
			if kind == "corrugated":
				hv = 0.5 + 0.5 * sin(x / float(S) * TAU * 8.0)
				c = base * (0.8 + 0.35 * n)
			elif kind == "planks":
				var gap := fmod(float(y), 64.0) < 3.0
				hv = 0.0 if gap else 0.75 + 0.25 * n
				c = base * (0.45 if gap else 0.75 + 0.45 * n)
			else:
				var bx := fmod(float(x) + (32.0 if (y / 32) % 2 == 1 else 0.0), 64.0)
				var mortar := bx < 3.0 or fmod(float(y), 32.0) < 3.0
				hv = 0.0 if mortar else 0.8 + 0.2 * n
				c = base * (0.7 if mortar else 0.82 + 0.3 * n)
			c.a = 1.0
			h.set_pixel(x, y, Color(hv, hv, hv))
			a.set_pixel(x, y, c)
	h.bump_map_to_normal_map(6.0 if kind == "corrugated" else 3.0)
	h.generate_mipmaps()
	a.generate_mipmaps()
	var m := StandardMaterial3D.new()
	m.albedo_texture = ImageTexture.create_from_image(a)
	m.normal_enabled = true
	m.normal_texture = ImageTexture.create_from_image(h)
	m.roughness = rough
	m.metallic = metal
	m.uv1_triplanar = true
	m.uv1_world_triplanar = true
	m.uv1_scale = Vector3.ONE / tile
	return m


func _plain(c: Color, rough: float, metal := 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	m.metallic = metal
	return m


func _make_materials() -> void:
	mats["ground"] = _noise_mat([Color(0.40, 0.34, 0.26), Color(0.54, 0.46, 0.35), Color(0.61, 0.54, 0.42), Color(0.46, 0.39, 0.30)], 0.03, 7.0, 0.95, 3.0)
	mats["road"] = _noise_mat([Color(0.11, 0.11, 0.11), Color(0.2, 0.19, 0.18), Color(0.15, 0.15, 0.15)], 0.08, 5.0, 0.85, 2.0)
	mats["concrete"] = _noise_mat([Color(0.42, 0.41, 0.39), Color(0.58, 0.57, 0.54), Color(0.5, 0.49, 0.46)], 0.04, 3.0, 0.9, 2.0)
	mats["plaster"] = _noise_mat([Color(0.52, 0.46, 0.37), Color(0.64, 0.58, 0.47), Color(0.59, 0.52, 0.42)], 0.02, 2.5, 0.92, 3.0)
	mats["plaster2"] = _noise_mat([Color(0.48, 0.44, 0.4), Color(0.6, 0.57, 0.52), Color(0.54, 0.5, 0.45)], 0.02, 2.5, 0.92, 3.0)
	mats["sandbag"] = _noise_mat([Color(0.42, 0.38, 0.28), Color(0.56, 0.5, 0.38)], 0.1, 6.0, 1.0, 1.0)
	mats["blocks"] = _pattern_mat("blocks", Color(0.62, 0.6, 0.56), 0.9, 1.6)
	mats["adobe"] = _noise_mat([Color(0.6, 0.5, 0.36), Color(0.72, 0.62, 0.46), Color(0.66, 0.56, 0.41)], 0.02, 2.5, 0.95, 3.0)
	mats["dome"] = _noise_mat([Color(0.8, 0.8, 0.78), Color(0.9, 0.9, 0.88)], 0.05, 0.5, 0.55, 4.0)
	mats["wood"] = _pattern_mat("planks", Color(0.56, 0.41, 0.26), 0.8, 1.2)
	var corr := _pattern_mat("corrugated", Color(1, 1, 1), 0.55, 2.4, 0.5)
	for c in [["red", Color(0.5, 0.16, 0.1)], ["blue", Color(0.12, 0.24, 0.42)], ["green", Color(0.2, 0.33, 0.2)], ["orange", Color(0.7, 0.38, 0.12)], ["grey", Color(0.45, 0.46, 0.46)], ["brown", Color(0.3, 0.22, 0.15)]]:
		var m: StandardMaterial3D = corr.duplicate()
		m.albedo_color = c[1]
		mats["container_" + c[0]] = m
	mats["camo"] = _noise_mat([Color(0.3, 0.31, 0.21), Color(0.5, 0.46, 0.34), Color(0.34, 0.27, 0.19), Color(0.2, 0.2, 0.15)], 0.025, 2.0, 0.95, 0.5, true, 0.0, false)
	mats["olive"] = _noise_mat([Color(0.2, 0.22, 0.15), Color(0.27, 0.29, 0.2)], 0.1, 2.0, 0.9, 0.4, false, 0.0, false)
	mats["gunmetal"] = _noise_mat([Color(0.14, 0.14, 0.15), Color(0.21, 0.21, 0.22)], 0.15, 1.0, 0.5, 0.25, false, 0.45, false)
	mats["polymer"] = _noise_mat([Color(0.15, 0.14, 0.13), Color(0.22, 0.21, 0.19)], 0.2, 1.5, 0.75, 0.2, false, 0.0, false)
	mats["tan"] = _noise_mat([Color(0.5, 0.44, 0.33), Color(0.6, 0.54, 0.41)], 0.1, 1.5, 0.8, 0.3, false, 0.0, false)
	mats["skin"] = _plain(Color(0.62, 0.45, 0.35), 0.6)
	mats["glove"] = _plain(Color(0.12, 0.11, 0.1), 0.8)
	mats["glass"] = _plain(Color(0.04, 0.05, 0.06), 0.06, 0.3)
	mats["metal"] = _plain(Color(0.42, 0.43, 0.44), 0.4, 0.85)
	mats["barrel_red"] = _plain(Color(0.45, 0.1, 0.07), 0.5, 0.6)
	mats["barrel_blue"] = _plain(Color(0.1, 0.2, 0.4), 0.5, 0.6)
	mats["lamp"] = glow_mat(Color(1.0, 0.8, 0.55), 3.0)
	mats["paint"] = _plain(Color(0.86, 0.86, 0.82), 0.8)
	_hole_tex = GradientTexture2D.new()
	_hole_tex.fill = GradientTexture2D.FILL_RADIAL
	_hole_tex.fill_from = Vector2(0.5, 0.5)
	_hole_tex.fill_to = Vector2(0.5, 0.0)
	var hg := Gradient.new()
	hg.offsets = PackedFloat32Array([0.0, 0.35, 0.6, 1.0])
	hg.colors = PackedColorArray([Color(0.02, 0.02, 0.02, 1), Color(0.05, 0.04, 0.04, 0.95), Color(0.2, 0.18, 0.15, 0.5), Color(0.3, 0.27, 0.22, 0)])
	_hole_tex.gradient = hg
	var ft := GradientTexture2D.new()
	ft.fill = GradientTexture2D.FILL_RADIAL
	ft.fill_from = Vector2(0.5, 0.5)
	ft.fill_to = Vector2(0.5, 0.0)
	var fg := Gradient.new()
	fg.colors = PackedColorArray([Color(1, 0.9, 0.6, 1), Color(1, 0.5, 0.1, 0)])
	ft.gradient = fg
	_flash_mat = StandardMaterial3D.new()
	_flash_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_flash_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_flash_mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	_flash_mat.albedo_texture = ft
	_flash_mat.albedo_color = Color(4, 3, 2)
	_flash_mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	_flash_mat.no_depth_test = false


func glow_mat(c: Color, energy: float) -> StandardMaterial3D:
	var key := "%s/%s" % [c, energy]
	if not _glow.has(key):
		var m := StandardMaterial3D.new()
		m.albedo_color = Color.BLACK
		m.emission_enabled = true
		m.emission = c
		m.emission_energy_multiplier = energy
		_glow[key] = m
	return _glow[key]


func flash_material() -> StandardMaterial3D:
	return _flash_mat


# ---------------------------------------------------------------- effects

func tracer(a: Vector3, b: Vector3) -> void:
	var d := a.distance_to(b)
	if d < 2.0:
		return
	var m := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(0.02, 0.02, minf(d * 0.5, 5.0))
	m.mesh = bm
	m.material_override = glow_mat(Color(1.0, 0.75, 0.4), 9.0)
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(m)
	var dir := (b - a) / d
	m.look_at_from_position(a, b, Vector3.RIGHT if absf(dir.y) > 0.98 else Vector3.UP)
	var tw := m.create_tween()
	tw.tween_property(m, "global_position", b, d / 450.0)
	tw.tween_callback(m.queue_free)


func flash(pos: Vector3, size := 0.5) -> void:
	var l := OmniLight3D.new()
	l.light_color = Color(1.0, 0.7, 0.4)
	l.light_energy = 3.0
	l.omni_range = 5.0
	add_child(l)
	l.global_position = pos
	var q := MeshInstance3D.new()
	var qm := QuadMesh.new()
	qm.size = Vector2(size, size)
	q.mesh = qm
	q.material_override = _flash_mat
	q.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(q)
	q.global_position = pos
	get_tree().create_timer(0.05).timeout.connect(func(): l.queue_free(); q.queue_free())


func impact(pos: Vector3, normal: Vector3, flesh := false) -> void:
	var p := CPUParticles3D.new()
	p.one_shot = true
	p.explosiveness = 1.0
	p.amount = 10
	p.lifetime = 0.7
	p.direction = normal
	p.spread = 40.0
	p.initial_velocity_min = 1.5
	p.initial_velocity_max = 5.0
	p.gravity = Vector3(0, -9.8, 0)
	var pm := BoxMesh.new()
	pm.size = Vector3.ONE * (0.035 if flesh else 0.03)
	pm.material = _plain(Color(0.35, 0.03, 0.02) if flesh else Color(0.3, 0.27, 0.22), 1.0)
	p.mesh = pm
	add_child(p)
	p.global_position = pos + normal * 0.02
	p.emitting = true
	var puff := CPUParticles3D.new()
	puff.one_shot = true
	puff.explosiveness = 0.9
	puff.amount = 6
	puff.lifetime = 0.9
	puff.direction = normal
	puff.spread = 25.0
	puff.initial_velocity_min = 0.4
	puff.initial_velocity_max = 1.4
	puff.gravity = Vector3(0, 0.3, 0)
	puff.scale_amount_min = 0.6
	puff.scale_amount_max = 1.4
	var qm := QuadMesh.new()
	qm.size = Vector2(0.35, 0.35)
	var dm := StandardMaterial3D.new()
	dm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	dm.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	dm.vertex_color_use_as_albedo = true
	dm.albedo_texture = _hole_tex
	qm.material = dm
	puff.mesh = qm
	var cr := Gradient.new()
	cr.colors = PackedColorArray([Color(0.5, 0.05, 0.03, 0.8), Color(0.4, 0.03, 0.02, 0)] if flesh else [Color(0.62, 0.57, 0.5, 0.55), Color(0.62, 0.57, 0.5, 0)])
	puff.color_ramp = cr
	add_child(puff)
	puff.global_position = pos + normal * 0.05
	puff.emitting = true
	get_tree().create_timer(1.5).timeout.connect(func(): p.queue_free(); puff.queue_free())
	if flesh:
		return
	var dcl := Decal.new()
	dcl.size = Vector3(0.14, 0.1, 0.14)
	dcl.texture_albedo = _hole_tex
	dcl.cull_mask = 1
	add_child(dcl)
	var y := normal.normalized()
	var x := y.cross(Vector3.UP if absf(y.y) < 0.95 else Vector3.RIGHT).normalized()
	dcl.global_transform = Transform3D(Basis(x, y, x.cross(y)), pos)
	_decals.append(dcl)
	if _decals.size() > 60:
		_decals.pop_front().queue_free()


func sound3d(n: String, pos: Vector3, db := 0.0, far := 250.0) -> void:
	var s := AudioStreamPlayer3D.new()
	s.stream = sounds[n]
	s.volume_db = db
	s.pitch_scale = randf_range(0.94, 1.06)
	s.unit_size = 14.0 if far <= 250.0 else 40.0
	s.max_distance = far
	add_child(s)
	s.global_position = pos
	s.play()
	s.finished.connect(s.queue_free)


func sound(n: String, db := 0.0) -> void:
	var s := AudioStreamPlayer.new()
	s.stream = sounds[n]
	s.volume_db = db
	s.pitch_scale = randf_range(0.96, 1.04)
	add_child(s)
	s.play()
	s.finished.connect(s.queue_free)


func start_match(cls: String) -> void:
	if D.battle == "air":
		_start_air()
		return
	var names: Array = D.BOT_NAMES.duplicate()
	names.shuffle()
	var k := 0
	for t in 2:
		var n: int = per_team - (1 if t == player.team else 0)
		for i in n:
			var s: CharacterBody3D = SoldierScript.new()
			s.setup(self, t, D.CLASS_ORDER[i % 4], names[k % names.size()])
			k += 1
			add_child(s)
			soldiers.append(s)
			s.deploy(conquest.spawn_at(t, conquest.spawn_points(t)[0]))
	soldiers.append(player)
	# a tank a side, ready at the front of each headquarters
	for t in 2:
		var tk: CharacterBody3D = TankScript.new()
		add_child(tk)
		var x := -24.0 if t == 0 else 24.0
		var z: float = D.HQS[t]["z"] + (-16.0 if t == 0 else 16.0)
		tk.setup(self, t, Transform3D(Basis(Vector3.UP, 0.0 if t == 0 else PI), Vector3(x, TerrainScript.height(x, z) + 0.3, z)))
		vehicles.append(tk)
	# and an attack helicopter a side, on its pad on the other side of the headquarters
	for t in 2:
		var hx: float = D.PADS[t][0]
		var hz: float = D.PADS[t][1]
		var hc: CharacterBody3D = HeliScript.new()
		add_child(hc)
		hc.setup(self, t, Transform3D(Basis(Vector3.UP, 0.0 if t == 0 else PI), Vector3(hx, _helipad(hx, hz), hz)), D.HELIS[t])
		vehicles.append(hc)
	# and a transport helicopter a side, on a pad of its own
	for t in 2:
		var px: float = D.PADS[2 + t][0]
		var pz: float = D.PADS[2 + t][1]
		var tr: CharacterBody3D = HeliScript.new()
		add_child(tr)
		tr.setup(self, t, Transform3D(Basis(Vector3.UP, 0.0 if t == 0 else PI), Vector3(px, _helipad(px, pz), pz)), D.TRANSPORTS[t])
		vehicles.append(tr)
	deploy_player(cls, 0)


## Aviation: per_team aircraft a side over their airbases, yours among Vanguard's, and the airbases' C-RAM guns. Air
## Superiority: all jets. Ground Strike: one in three a bomber (yours one if you picked it), and the airbases'
## installations to bomb and guard.
func _start_air() -> void:
	var strike := D.air_mode == "strike"
	var tk: float = D.STRIKE["tickets"] if strike else float(D.AIR["tickets"] * per_team)
	conquest.tickets = [tk, tk]
	ground = GroundScript.new()
	ground.build(self, strike)
	var bombers: int = maxi(1, roundi(per_team / float(D.STRIKE["bombers"]))) if strike else 0
	var names: Array = D.BOT_NAMES.duplicate()
	names.shuffle()
	var k := 0
	soldiers.append(player)
	for t in 2:
		for i in per_team:
			var j: CharacterBody3D = JetScript.new()
			add_child(j)
			var mine: bool = t == player.team and i == 0
			# (with a bomber picked, yours is the first of your side's bombers; else they're a side's last)
			var bomb: bool = i < bombers if t == player.team and D.air_plane == 1 else i >= per_team - bombers
			j.setup(self, t, D.BOMBERS[t] if bomb else D.JETS[t], player.tag if mine else names[k % names.size()])
			if not mine:
				k += 1
			# (a third of the bot fighters in a Ground Strike go for the enemy's C-RAM guns when there's nobody near to fight)
			j.striker = strike and not bomb and not mine and i % 3 == 1
			vehicles.append(j)
			if mine:
				j.take(player)
	menu.visible = false
	menu_open = false
	hud.reset_touch()
	if not hud.touch_ui:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED


## Everyone flying in an Aviation battle (for the scores at the end): you, and each bot pilot (his jet).
func pilots() -> Array:
	var all := [player]
	for v in vehicles:
		if v.get("jet") and v.driver == null:
			all.append(v)
	return all


## A level concrete helicopter pad at x, z, its top just over the highest ground under it, with a white H; returns
## how high its top is.
func _helipad(x: float, z: float) -> float:
	var top := -INF
	for i in 5:
		for j in 5:
			top = maxf(top, TerrainScript.height(x - 7.5 + i * 3.75, z - 7.5 + j * 3.75))
	top += 0.15
	var body := StaticBody3D.new()
	var sh := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(16, 4, 16)
	sh.shape = box
	body.add_child(sh)
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = box.size
	mi.mesh = bm
	mi.material_override = mat("concrete")
	body.add_child(mi)
	var white := StandardMaterial3D.new()
	white.albedo_color = Color(0.86, 0.86, 0.8)
	white.roughness = 0.9
	for b in [[Vector3(-1.7, 0, 0), Vector3(0.7, 0.04, 6.0)], [Vector3(1.7, 0, 0), Vector3(0.7, 0.04, 6.0)], [Vector3.ZERO, Vector3(2.8, 0.04, 0.7)]]:
		var hm := MeshInstance3D.new()
		var hb := BoxMesh.new()
		hb.size = b[1]
		hm.mesh = hb
		hm.material_override = white
		hm.position = b[0] + Vector3(0, 2.0, 0)
		hm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		body.add_child(hm)
	add_child(body)
	body.global_position = Vector3(x, top - 2.0, z)
	return top


func deploy_player(cls: String, idx: int) -> void:
	if not conquest.use_ticket(player.team):
		return
	var pts: Array = conquest.spawn_points(player.team)
	player.deploy(conquest.spawn_at(player.team, pts[clampi(idx, 0, pts.size() - 1)]), cls)
	menu.visible = false
	menu_open = false
	hud.reset_touch()
	if not hud.touch_ui:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED


func on_player_dead() -> void:
	if conquest.over:
		return
	menu_open = true
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	menu.show_deploy()


## Someone revived: points to whoever did it, the defibrillator's sound, and a word to you if it was you either way.
func on_revive(s: Node, by: Node) -> void:
	if by and by.get("score") != null:
		by.score += 50
	sound3d("revive", s.global_position, -3.0)
	if by == player:
		hud.toast("+50  REVIVED " + String(s.tag))
	elif s == player and by:
		hud.toast("REVIVED BY " + String(by.tag))


func on_match_end(win: int) -> void:
	await get_tree().create_timer(2.5).timeout
	menu_open = true
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	menu.show_end(win)


func explode(pos: Vector3, radius: float, dmg: float, by: Node, what: String) -> void:
	flash(pos + Vector3(0, 0.5, 0), 3.0)
	for i in 3:
		impact(pos, Vector3(randf_range(-0.5, 0.5), 1, randf_range(-0.5, 0.5)).normalized())
	sound3d("boom", pos, 6.0)
	var space := get_world_3d().direct_space_state
	for s in soldiers:
		if s.dead or s.get("vehicle"):
			continue
		var d: float = s.global_position.distance_to(pos)
		if d > radius:
			continue
		var chest: Vector3 = s.global_position + Vector3(0, 1.0, 0)
		var blocked := not space.intersect_ray(PhysicsRayQueryParameters3D.create(pos + Vector3(0, 0.3, 0), chest, 1)).is_empty()
		s.damage(dmg * (1.0 - d / radius) * (0.35 if blocked else 1.0), pos, by, false, what)
	for v in vehicles:
		if not v.dead and v.global_position.distance_to(pos) < radius + 3.5:
			v.hurt(float(D.VEHICLE_DMG.get(what, dmg * 0.15)), by, what)


func detail_mat() -> StandardMaterial3D:
	if not _detail:
		_detail = _noise_mat([Color(0.78, 0.78, 0.78), Color(1, 1, 1), Color(0.88, 0.88, 0.88)], 0.05, 4.0, 0.95, 4.0)
		_detail.vertex_color_use_as_albedo = true
		_detail.vertex_color_is_srgb = true
	return _detail


func soldier_mat() -> StandardMaterial3D:
	if not _soldier_mat:
		_soldier_mat = _noise_mat([Color(0.8, 0.8, 0.8), Color(1, 1, 1)], 0.2, 2.0, 0.85, 0.3, false, 0.0, false)
		_soldier_mat.vertex_color_use_as_albedo = true
		_soldier_mat.vertex_color_is_srgb = true
	return _soldier_mat
