// The game's noise (js/util.js, js/textures.js), which most of its loading goes into. It must give the same numbers to
// the last bit as the JavaScript does: maps are made from it, and everyone in an online battle makes their own.
#include "js.h"
#define FN(name) Ret name(void *, vm::Runtime &rt)
#pragma STDC FP_CONTRACT OFF

static int32_t i32(double v) {  // JavaScript's ToInt32
  if (v >= -2147483648.0 && v <= 2147483647.0) return (int32_t)v;
  if (!std::isfinite(v)) return 0;
  double m = std::fmod(std::trunc(v), 4294967296.0);
  return (int32_t)(uint32_t)(int64_t)m;
}
static double hash(double x, double y) {
  uint32_t h = (uint32_t)i32(x) * 374761393u + (uint32_t)i32(y) * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h / 4294967296.0;
}
static double noise(double x, double y) {
  double ix = std::floor(x), iy = std::floor(y), fx = x - ix, fy = y - iy;
  double ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  double a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy) * 2 - 1;
}
static double tiled(double x, double y, double p) {
  double ix = std::floor(x), iy = std::floor(y), fx = x - ix, fy = y - iy;
  double ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  auto w = [p](double v) { return std::fmod(std::fmod(v, p) + p, p); };
  double x0 = w(ix), x1 = w(ix + 1), y0 = w(iy), y1 = w(iy + 1);
  double a = hash(x0, y0), b = hash(x1, y0), c = hash(x0, y1), d = hash(x1, y1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
FN(hHash2) { Args a(rt); return num(hash(a.num(0), a.num(1))); }
FN(hNoise2) { Args a(rt); return num(noise(a.num(0), a.num(1))); }
FN(hFbm2) {
  Args a(rt);
  double x = a.num(0), y = a.num(1), oct = a.num(2, 4), amp = 0.5, freq = 1, sum = 0, norm = 0;
  for (int i = 0; i < oct; i++) {
    double u = x * freq, v = y * freq;
    sum += noise(u + i * 17.3, v - i * 11.7) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return num(sum / norm);
}
FN(hPnoise) { Args a(rt); return num(tiled(a.num(0), a.num(1), a.num(2))); }
FN(hPfbm) {
  Args q(rt);
  double u = q.num(0), v = q.num(1), f = q.num(2), oct = q.num(3), s = 0, a = 0.5, n = 0;
  for (int i = 0; i < oct; i++) {
    double x = u * f, y = v * f;
    s += tiled(x + i * 3.1, y + i * 7.7, f) * a;
    n += a; a *= 0.5; f *= 2;
  }
  return num(s / n);
}
// base64 to bytes, from this letter on
FN(hUnb64) {
  static int8_t t[256];
  if (!t['B']) { memset(t, -1, sizeof t); const char *k = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; for (int i = 0; i < 64; i++) t[(uint8_t)k[i]] = (int8_t)i; t[(int)'-'] = 62; t[(int)'_'] = 63; }
  Args a(rt);
  std::string s = a.str(0), o;
  o.reserve(s.size() * 3 / 4 + 3);
  uint32_t v = 0;
  int b = 0;
  for (size_t i = (size_t)a.i64(1); i < s.size(); i++) {
    int d = t[(uint8_t)s[i]];
    if (d < 0) continue;
    v = v << 6 | (uint32_t)d; b += 6;
    if (b >= 8) { b -= 8; o += (char)(v >> b); }
  }
  return buffer(rt, o.data(), o.size());
}
void installNoise(vm::Runtime &rt) {
  Api n(rt, "__n");
  n.fn("hash2", hHash2); n.fn("noise2", hNoise2); n.fn("fbm2", hFbm2); n.fn("pnoise", hPnoise); n.fn("pfbm", hPfbm); n.fn("unb64", hUnb64);
}
