shader_type spatial;
render_mode cull_disabled, world_vertex_coords, depth_draw_opaque;
// Grass round the camera: one square of tufts used all over the map. Each tuft finds the ground under it from the height
// picture, takes the ground's colour, and is left out on roads, rock and bare earth and in buildings.

uniform sampler2D blades : source_color, filter_linear_mipmap, repeat_disable;
uniform sampler2D heights : filter_nearest, repeat_disable;
uniform sampler2D soil : filter_linear, repeat_disable;
uniform sampler2D tints : source_color, filter_linear, repeat_disable;
uniform sampler2D keep : filter_linear, repeat_disable;
uniform float reach = 48.0;

varying vec3 ground;
varying float up;
varying vec3 lit;

float h(ivec2 c) {
	return texelFetch(heights, clamp(c, ivec2(0), ivec2(200)), 0).r;
}

void vertex() {
	vec3 o = MODEL_MATRIX[3].xyz;
	vec2 m = (o.xz + 300.0) / 600.0;
	float own = fract(sin(dot(o.xz, vec2(12.9898, 78.233))) * 43758.5453);
	float lush = texture(soil, (m * 200.0 + 0.5) / 201.0).r * texture(keep, m).r;
	float far = distance(CAMERA_POSITION_WORLD.xz, o.xz) / reach;
	// (fewer tufts where the grass gives way to bare earth, not flattened ones)
	float grow = lush - 0.3 - own * 0.45;
	float size = (0.6 + 0.4 * smoothstep(0.0, 0.25, grow)) * (1.0 - smoothstep(0.7, 1.0, far));
	vec2 p = (VERTEX.xz + 300.0) / 3.0;
	ivec2 c = ivec2(floor(p));
	vec2 f = p - vec2(c);
	float a = h(c + ivec2(1, 0));
	float b = h(c + ivec2(0, 1));
	float y;
	vec2 slope;
	if (f.x + f.y < 1.0) {
		float k = h(c);
		slope = vec2(a - k, b - k);
		y = k + dot(slope, f);
	} else {
		float k = h(c + ivec2(1, 1));
		slope = vec2(k - b, k - a);
		y = k - dot(slope, 1.0 - f);
	}
	up = 1.0 - UV.y;
	float gust = sin(TIME * 1.7 + o.x * 0.35 + o.z * 0.22) + 0.5 * sin(TIME * 3.9 + o.x * 0.9);
	VERTEX.xz += vec2(0.06, 0.035) * gust * up * up;
	VERTEX.y = y - 0.03 + (VERTEX.y - o.y) * size;
	if (grow < 0.0 || size < 0.05) {
		VERTEX = vec3(o.x, y - 5.0, o.z);
	}
	ground = texture(tints, (m * 200.0 + 0.5) / 201.0).rgb * (0.8 + 0.45 * own);
	lit = (VIEW_MATRIX * vec4(normalize(vec3(-slope.x, 3.0, -slope.y)), 0.0)).xyz;
}

void fragment() {
	vec4 t = texture(blades, UV);
	if (t.a < 0.35) {
		discard;
	}
	ALBEDO = mix(ground * 1.25, ground * mix(vec3(dot(t.rgb, vec3(0.4, 0.5, 0.1))), t.rgb, 0.55) * vec3(4.9, 5.4, 5.8), 0.6) * (0.45 + 0.85 * up);
	NORMAL = normalize(lit);
#if CURRENT_RENDERER == RENDERER_COMPATIBILITY
	// (this renderer adds its lights up brighter)
	ALBEDO *= 0.5;
#else
	BACKLIGHT = ALBEDO * 0.6 * up;
#endif
	ROUGHNESS = 0.9;
	SPECULAR = 0.1;
}
