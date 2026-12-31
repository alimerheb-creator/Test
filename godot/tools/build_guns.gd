extends SceneTree
## Turns the web game's guns (JSON from tools/export_guns.js) into models/gun_*.scn:
##   godot --headless --path . --script res://tools/build_guns.gd -- --json=/path/guns.json

func _initialize() -> void:
	var file := ""
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--json="):
			file = a.substr(7)
	var guns: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(file))
	for id in guns:
		var g: Dictionary = guns[id]
		var root := Node3D.new()
		root.name = id
		root.set_meta("sight", float(g["sightY"]))
		root.set_meta("muzzle", _v(g["muzzle"]))
		root.set_meta("travel", float(g["boltTravel"]))
		root.set_meta("elbow", _v(g["elbow"]))
		for part in g["groups"]:
			var p: Dictionary = g["groups"][part]
			var n: int = p["pos"].size() / 3
			var v := PackedVector3Array()
			var nm := PackedVector3Array()
			var c := PackedColorArray()
			var u := PackedVector2Array()
			for i in n:
				v.append(Vector3(p["pos"][i * 3], p["pos"][i * 3 + 1], p["pos"][i * 3 + 2]))
				nm.append(Vector3(p["nor"][i * 3], p["nor"][i * 3 + 1], p["nor"][i * 3 + 2]))
				c.append(Color(p["col"][i * 3], p["col"][i * 3 + 1], p["col"][i * 3 + 2]))
				u.append(Vector2(p["mat"][i * 2], p["mat"][i * 2 + 1]))
			var a := []
			a.resize(Mesh.ARRAY_MAX)
			a[Mesh.ARRAY_VERTEX] = v
			a[Mesh.ARRAY_NORMAL] = nm
			a[Mesh.ARRAY_COLOR] = c
			a[Mesh.ARRAY_TEX_UV] = u
			a[Mesh.ARRAY_INDEX] = PackedInt32Array(p["idx"])
			# (the same corners shared, so there's less to store and draw)
			var st := SurfaceTool.new()
			st.create_from_arrays(a)
			st.deindex()
			st.index()
			st.optimize_indices_for_cache()
			var mi := MeshInstance3D.new()
			mi.name = part
			mi.mesh = st.commit()
			mi.position = _v(p["at"])
			mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			root.add_child(mi)
			mi.owner = root
		var ps := PackedScene.new()
		ps.pack(root)
		ResourceSaver.save(ps, "res://models/gun_%s.scn" % id, ResourceSaver.FLAG_COMPRESS)
		print("GUN ", id, " ", root.get_children().map(func(x): return x.name))
	quit()


func _v(a: Array) -> Vector3:
	return Vector3(a[0], a[1], a[2])
