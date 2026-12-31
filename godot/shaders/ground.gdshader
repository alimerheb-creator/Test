shader_type spatial;
// The ground: four layers (grass, earth, rock, sand) laid by the weights in CUSTOM0, each at two sizes so the tiles
// don't show, the higher bits of one layer showing through the next, all in the map's own colours (COLOR).

uniform sampler2D grass_t : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D dirt_t : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rock_t : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D sand_t : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D grass_n : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D dirt_n : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rock_n : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D sand_n : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform float tile = 3.2;
uniform float bump = 1.0;
uniform bool cheap = false;

varying vec2 at;
varying vec4 soil;
varying vec3 tint;
varying flat vec3 east;
varying flat vec3 south;

void vertex() {
	at = VERTEX.xz;
	soil = CUSTOM0;
	tint = pow(COLOR.rgb, vec3(2.2));
	east = (VIEW_MATRIX * vec4(1.0, 0.0, 0.0, 0.0)).xyz;
	south = (VIEW_MATRIX * vec4(0.0, 0.0, 1.0, 0.0)).xyz;
}

// One layer: its colour at two sizes, its height, and (close by) its normals. Only the layers a spot is made of are read.
void layer(sampler2D t, sampler2D nt, float k, vec2 uv, vec2 dx, vec2 dy, bool fine, inout vec4 sum, inout vec2 n, float w, float w2) {
	vec4 a = textureGrad(t, uv * k, dx * k, dy * k);
	vec3 c = a.rgb;
	if (!cheap) {
		vec2 q = vec2(uv.y, -uv.x) * k * 0.217 + 0.37;
		c *= 0.45 + 2.5 * textureGrad(t, q, vec2(dx.y, -dx.x) * k * 0.217, vec2(dy.y, -dy.x) * k * 0.217).rgb;
	}
	// the higher bits of a layer show through the next
	float v = w * w * (0.25 + a.a);
	sum += vec4(c * v, v);
	if (fine) {
		n += (textureGrad(nt, uv * k, dx * k, dy * k).xy - 0.5) * v * w2;
	}
}

void fragment() {
	vec2 uv = at / tile;
	vec2 dx = dFdx(uv);
	vec2 dy = dFdy(uv);
	// bumps only where they can be seen
	bool fine = !cheap && max(dot(dx, dx), dot(dy, dy)) < 0.0009;
	vec4 sum = vec4(0.0);
	vec2 n = vec2(0.0);
	if (soil.x > 0.03) {
		layer(grass_t, grass_n, 1.0, uv, dx, dy, fine, sum, n, soil.x, 1.0);
	}
	if (soil.y > 0.03) {
		layer(dirt_t, dirt_n, 0.9, uv, dx, dy, fine, sum, n, soil.y, 1.0);
	}
	if (soil.z > 0.03) {
		layer(rock_t, rock_n, 0.42, uv, dx, dy, fine, sum, n, soil.z, 2.0);
	}
	if (soil.w > 0.03) {
		layer(sand_t, sand_n, 0.8, uv, dx, dy, fine, sum, n, soil.w, 1.0);
	}
	vec3 c = sum.rgb / max(sum.a, 0.0001);
	ALBEDO = tint * mix(vec3(0.22), c, 0.72) * 4.4;
	if (fine) {
		vec2 b = n / max(sum.a, 0.0001) * 2.0 * bump;
		NORMAL = normalize(NORMAL + (east * b.x + south * b.y));
	}
	ROUGHNESS = 0.95;
	SPECULAR = 0.15;
}
