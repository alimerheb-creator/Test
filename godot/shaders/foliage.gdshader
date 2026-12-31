shader_type spatial;
render_mode cull_disabled, depth_draw_opaque;
// Leaves and needles: cards cut out by their texture, lit as one rounded crown, glowing a little with the sun behind
// them and moving in the wind. COLOR: r how much it sways, g how deep in the crown (dark), b its own shade, and a is 0
// on the wood (trunk and limbs), so that a whole tree is drawn in one go.

uniform sampler2D leaf : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform sampler2D bark : source_color, filter_linear_mipmap, repeat_enable;
uniform vec3 wood_tint : source_color = vec3(0.65, 0.58, 0.52);
uniform vec3 tint : source_color = vec3(1.0);
uniform float gain = 1.0;
uniform float wind = 0.12;

varying vec3 crown;
varying vec3 look;
varying float wood;

void vertex() {
	vec3 o = MODEL_MATRIX[3].xyz;
	float t = TIME * 1.3 + o.x * 0.13 + o.z * 0.17;
	float k = COLOR.r * wind;
	VERTEX.x += (sin(t) + 0.4 * sin(t * 2.7 + VERTEX.y)) * k;
	VERTEX.z += (cos(t * 0.8) + 0.4 * sin(t * 3.1 + VERTEX.x)) * k;
	crown = (VIEW_MATRIX * MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz;
	float own = fract(sin(dot(o.xz, vec2(12.99, 78.23))) * 437.58);
	look = vec3(COLOR.g * (0.82 + 0.36 * COLOR.b) * (0.85 + 0.3 * own));
	look.r *= 0.92 + 0.2 * own;
	wood = 1.0 - COLOR.a;
}

void fragment() {
	vec2 px = fwidth(UV) * 512.0;
	vec4 t = texture(leaf, UV);
	vec3 b = texture(bark, UV).rgb;
	float far = clamp(log2(max(max(px.x, px.y), 1.0)), 0.0, 6.0);
	if (wood < 0.5 && t.a * (1.0 + far * 0.28) < 0.42) {
		discard;
	}
	ALBEDO = wood > 0.5 ? b * wood_tint : t.rgb * tint * look * gain;
	NORMAL = normalize(crown);
#if CURRENT_RENDERER == RENDERER_COMPATIBILITY
	ALBEDO *= 0.7;
#else
	BACKLIGHT = ALBEDO * (wood > 0.5 ? 0.0 : 0.55);
#endif
	ROUGHNESS = 0.85;
	SPECULAR = 0.12;
}
