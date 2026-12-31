shader_type spatial;
// The guns and gloves in your hands: each vertex carries its colour, roughness (UV.x) and metalness (UV.y), so a gun
// is one draw whatever it's made of.

varying vec3 paint;

void vertex() {
	paint = pow(COLOR.rgb, vec3(2.2));
}

void fragment() {
	ALBEDO = paint;
	ROUGHNESS = clamp(UV.x, 0.18, 1.0);
	METALLIC = UV.y;
	SPECULAR = 0.4;
}
