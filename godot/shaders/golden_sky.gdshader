shader_type sky;
// The golden hour sky: cold blue overhead, peach round the low sun, pink and lavender on the side away from it, a few
// thin clouds lit from below, and the sun itself.

uniform vec3 zenith : source_color = vec3(0.23, 0.37, 0.66);
uniform vec3 middle : source_color = vec3(0.56, 0.62, 0.82);
uniform vec3 warm : source_color = vec3(1.0, 0.68, 0.42);
uniform vec3 pink : source_color = vec3(0.86, 0.7, 0.76);
uniform vec3 sun_tint : source_color = vec3(1.0, 0.7, 0.4);
uniform vec3 ground : source_color = vec3(0.3, 0.27, 0.27);
uniform float energy = 1.0;
uniform float clouds = 0.5;

float hash(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

float fbm(vec2 p) {
	float a = 0.5;
	float s = 0.0;
	for (int i = 0; i < 4; i++) {
		s += a * noise(p);
		p = p * 2.03 + vec2(17.0, 9.0);
		a *= 0.5;
	}
	return s;
}

void sky() {
	vec3 d = normalize(EYEDIR);
	vec3 s = normalize(LIGHT0_DIRECTION);
	float up = max(d.y, 0.0);
	// how far round towards the sun: 1 looking at it, 0 with it behind
	float side = 0.5 + 0.5 * dot(normalize(d.xz + vec2(1e-5)), normalize(s.xz + vec2(1e-5)));
	vec3 low = mix(pink, warm, smoothstep(0.25, 1.0, side));
	vec3 c = mix(low, middle, smoothstep(0.0, 0.32 + 0.12 * side, up));
	c = mix(c, zenith, smoothstep(0.2, 0.95, up));
	float near = max(dot(d, s), 0.0);
	if (!AT_CUBEMAP_PASS && clouds > 0.0 && d.y > 0.02) {
		vec2 p = d.xz / (d.y + 0.12);
		float n = fbm(p * vec2(0.9, 2.6) + 3.0);
		float a = smoothstep(0.5, 0.82, n) * smoothstep(0.02, 0.22, d.y) * clouds;
		c = mix(c, mix(vec3(0.93, 0.76, 0.76), vec3(1.0, 0.8, 0.6), side) * 1.1, a);
	}
	c += sun_tint * (0.16 * pow(near, 6.0) + 0.35 * pow(near, 60.0));
	if (!AT_CUBEMAP_PASS) {
		c += sun_tint * 14.0 * smoothstep(0.99985, 0.99994, near);
	}
	c = mix(c, ground, smoothstep(0.0, 0.12, -d.y));
	COLOR = c * energy;
}
