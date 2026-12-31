// Draws the page: boxes, text, pictures and controls
#include <algorithm>
#include <cstring>
#include <map>
#include "css.h"
#include "nanovg.h"
#include "platform.h"
#include "stb_image.h"
#include "stb_truetype.h"
#include "canvas2d.h"

static const float PI = 3.14159265f;
static NVGcolor col(const Color &c) { return nvgRGBAf(c.r, c.g, c.b, c.a); }

// ---- fonts
namespace text {
struct Face { Str data; stbtt_fontinfo f; int id = -1, weight; float asc, desc, k; std::unordered_map<uint32_t, std::pair<int, float>> adv; };
static Vec<std::unique_ptr<Face>> F;
static std::unordered_map<uint64_t, float> kern;
static int family_(const Str &one) {
  if (one.find("stencil") != Str::npos || one.find("shoulders") != Str::npos) return 1;
  if (one.find("mono") != Str::npos || one.find("courier") != Str::npos || one.find("menlo") != Str::npos) return 2;
  if (one.find("saira") != Str::npos) return 0;
  return -1;
}
int family(const Str &names) { static std::unordered_map<Str, int> memo; auto i = memo.find(names); if (i != memo.end()) return i->second; int r = 0; for (auto &w : splitTop(lower(names), ',')) { int k = family_(w); if (k >= 0) { r = k; break; } } return memo[names] = r; }
void init(NVGcontext *vg) {
  static const struct { const char *n; int w; } L[] = {{"SairaSemiCondensed-400", 400}, {"SairaSemiCondensed-500", 500}, {"SairaSemiCondensed-600", 600}, {"SairaSemiCondensed-700", 700}, {"BigShouldersStencilDisplay-700", 700}, {"BigShouldersStencilDisplay-900", 900}, {"IBMPlexMono-500", 500}, {"IBMPlexMono-600", 600}, {"fallback", 400}};
  bool first = F.empty();
  for (size_t i = 0; i < sizeof L / sizeof *L; i++) {
    if (first) {
      auto f = std::make_unique<Face>();
      app::readFile(Str("fonts/") + L[i].n + ".ttf", f->data);
      auto *d = (const unsigned char *)f->data.data();
      stbtt_InitFont(&f->f, d, 0);
      f->weight = L[i].w;
      int a, b, g;
      stbtt_GetFontVMetrics(&f->f, &a, &b, &g);
      f->k = stbtt_ScaleForMappingEmToPixels(&f->f, 1);
      f->asc = a * f->k; f->desc = -b * f->k;
      F.push_back(std::move(f));
    }
    F[i]->id = nvgCreateFontMem(vg, L[i].n, (unsigned char *)&F[i]->data[0], (int)F[i]->data.size(), 0);
  }
  for (int i = 0; i < 8; i++) nvgAddFallbackFontId(vg, F[i]->id, F[8]->id);
}
int face(int fam, int w) { if (fam == 1) return w >= 800 ? 5 : 4; if (fam == 2) return w >= 600 ? 7 : 6; return w >= 700 ? 3 : w >= 600 ? 2 : w >= 500 ? 1 : 0; }
int nvgId(int f) { return F[f]->id; }
void metrics(int f, float &a, float &d) { a = F[f]->asc; d = F[f]->desc; }
static uint32_t next(const char *&s, const char *e) {
  unsigned char c = *s++;
  if (c < 0x80) return c;
  int n = c >= 0xF0 ? 3 : c >= 0xE0 ? 2 : 1;
  uint32_t u = c & (0x3F >> n);
  while (n-- && s < e) u = u << 6 | (*s++ & 0x3F);
  return u;
}
float width(int f, float size, float ls, const char *s, const char *e) {
  Face &A = *F[f];
  float w = 0;
  int prev = -1;
  while (s < e) {
    uint32_t c = next(s, e);
    auto i = A.adv.find(c);
    if (i == A.adv.end()) {
      int g = stbtt_FindGlyphIndex(&A.f, c), a, l;
      float k = A.k;
      if (g) stbtt_GetGlyphHMetrics(&A.f, g, &a, &l);
      else { g = stbtt_FindGlyphIndex(&F[8]->f, c); stbtt_GetGlyphHMetrics(&F[8]->f, g, &a, &l); k = F[8]->k; }
      i = A.adv.emplace(c, std::make_pair(g, a * k)).first;
    }
    w += i->second.second * size + ls;
    if (prev >= 0) {
      uint64_t q = (uint64_t)f << 40 | (uint64_t)prev << 20 | (uint64_t)i->second.first;
      auto j = kern.find(q);
      if (j == kern.end()) j = kern.emplace(q, stbtt_GetGlyphKernAdvance(&A.f, prev, i->second.first) * A.k).first;
      w += j->second * size;
    }
    prev = i->second.first;
  }
  return w;
}
}  // namespace text
namespace text { int nvgId(int f); }

namespace page {
static NVGcontext *vg;
struct Box { float x0, y0, x1, y1; };
struct HitBox { Node *n; Box b, clip; };
static Vec<HitBox> hits;
static Box screen(float x, float y, float w, float h) {
  float t[6];
  nvgCurrentTransform(vg, t);
  Box b{1e9f, 1e9f, -1e9f, -1e9f};
  for (int i = 0; i < 4; i++) { float px = x + (i & 1 ? w : 0), py = y + (i & 2 ? h : 0), X, Y; nvgTransformPoint(&X, &Y, t, px, py); b.x0 = std::min(b.x0, X); b.y0 = std::min(b.y0, Y); b.x1 = std::max(b.x1, X); b.y1 = std::max(b.y1, Y); }
  return b;
}
static Box meet(const Box &a, const Box &b) { return {std::max(a.x0, b.x0), std::max(a.y0, b.y0), std::min(a.x1, b.x1), std::min(a.y1, b.y1)}; }
static const Box ALL{-1e9f, -1e9f, 1e9f, 1e9f};
static Box clipNow;  // on the screen

// ---- pictures made from gradients
struct Img { int id; int w, h; };
static std::unordered_map<Str, Img> gradImgs;
static Color at(const Vec<Stop> &s, const Vec<float> &p, float t) {
  if (t <= p[0]) return s[0].c;
  for (size_t i = 1; i < s.size(); i++) if (t <= p[i]) { float k = p[i] > p[i - 1] ? (t - p[i - 1]) / (p[i] - p[i - 1]) : 1; const Color &a = s[i - 1].c, &b = s[i].c; float al = a.a + (b.a - a.a) * k; auto m = [&](float x, float y) { return al > 0 ? (x * a.a * (1 - k) + y * b.a * k) / al : 0; }; return {m(a.r, b.r), m(a.g, b.g), m(a.b, b.b), al}; }
  return s.back().c;
}
static Vec<float> stopsAt(const Gradient &g, float len) {
  Vec<float> p(g.stops.size(), -1);
  size_t n = p.size();
  for (size_t i = 0; i < n; i++) if (g.stops[i].at.set()) p[i] = len > 0 ? g.stops[i].at.at(len) / len : 0;
  if (p[0] < 0 && !g.stops[0].at.set()) p[0] = 0;
  if (n > 1 && !g.stops[n - 1].at.set()) p[n - 1] = 1;
  for (size_t i = 1; i + 1 < n; i++) if (!g.stops[i].at.set()) { size_t j = i; while (!g.stops[j].at.set() && j < n - 1) j++; for (size_t k = i; k < j; k++) p[k] = p[i - 1] + (p[j] - p[i - 1]) * (k - i + 1) / (j - i + 1); i = j; }
  for (size_t i = 1; i < n; i++) p[i] = std::max(p[i], p[i - 1]);
  return p;
}
static void shape(float x, float y, float w, float h, const float *r) { nvgRoundedRectVarying(vg, x, y, w, h, r[0], r[1], r[2], r[3]); }
static bool round(const float *r) { return r[0] > 0 || r[1] > 0 || r[2] > 0 || r[3] > 0; }
static void svgPath(const Str &d);
// a drawing behind a button: filled paths, in the middle, not repeated
static void drawing(const Gradient &g, float x, float y, float w, float h) {
  const Str &s = g.key;
  float b[4] = {0, 0, 0, 0};
  size_t v = s.find("viewBox=");
  if (v == Str::npos || sscanf(s.c_str() + v + 9, "%f %f %f %f", b, b + 1, b + 2, b + 3) != 4 || b[2] <= 0 || b[3] <= 0) return;
  float k = w * (g.size > 0 ? g.size : 1) / b[2];
  Color f{0, 0, 0, 1};
  nvgSave(vg);
  nvgTranslate(vg, x + (w - b[2] * k) / 2, y + (h - b[3] * k) / 2);
  nvgScale(vg, k, k);
  nvgTranslate(vg, -b[0], -b[1]);
  auto val = [&](size_t i) { char q = s[i]; size_t e = s.find(q, i + 1); return s.substr(i + 1, e == Str::npos ? e : e - i - 1); };
  for (size_t i = 0; i < s.size(); i++) {
    if (!s.compare(i, 6, " fill=") && i + 6 < s.size()) parseColor(val(i + 6), f);
    else if (!s.compare(i, 3, " d=") && i + 3 < s.size()) { nvgBeginPath(vg); svgPath(val(i + 3)); nvgFillColor(vg, col(f)); nvgFill(vg); }
  }
  nvgRestore(vg);
}
template <class P> static void gradient(const Gradient &g, float x, float y, float w, float h, P path) {
  if (w <= 0 || h <= 0) return;
  if (g.type == Gradient::DRAWING) { drawing(g, x, y, w, h); return; }
  if (g.type == Gradient::CONIC) {
    float cx = x + g.cx.at(w), cy = y + g.cy.at(h), R = std::sqrt(w * w + h * h);
    auto p = stopsAt(g, 1);
    nvgSave(vg);
    // slices inside the shape: as high as it is round
    float r = std::min(w, h) / 2;
    (void)R;
    nvgShapeAntiAlias(vg, 0);
    for (size_t i = 0; i + 1 <= g.stops.size(); i++) {
      float a = i == 0 ? 0 : p[i - 1], b = p[i];
      if (i == 0 && p[0] <= 0) continue;
      const Color &A = i ? g.stops[i - 1].c : g.stops[0].c, &B = g.stops[i].c;
      if (b <= a || (A.a == 0 && B.a == 0)) continue;
      int n = A == B ? 1 : 24;
      for (int k = 0; k < n; k++) { float u = a + (b - a) * k / n, v = a + (b - a) * (k + 1) / n; Color c = at(g.stops, p, (u + v) / 2); nvgBeginPath(vg); nvgMoveTo(vg, cx, cy); nvgArc(vg, cx, cy, r, u * 2 * PI - PI / 2 + g.angle, v * 2 * PI - PI / 2 + g.angle, NVG_CW); nvgClosePath(vg); nvgFillColor(vg, col(c)); nvgFill(vg); }
    }
    if (p.back() < 1 && g.stops.back().c.a > 0) { nvgBeginPath(vg); nvgMoveTo(vg, cx, cy); nvgArc(vg, cx, cy, r, p.back() * 2 * PI - PI / 2 + g.angle, 1.5f * PI + g.angle, NVG_CW); nvgClosePath(vg); nvgFillColor(vg, col(g.stops.back().c)); nvgFill(vg); }
    nvgRestore(vg);
    return;
  }
  bool rad = g.type == Gradient::RADIAL;
  float len, dx = 0, dy = 0, cx = x + w / 2, cy = y + h / 2, rx = 0, ry = 0;
  if (!rad) {
    float a = g.angle;
    if (g.corner) { float t = std::atan2(h, w); a = g.corner == 1 ? t : g.corner == 2 ? PI - t : g.corner == 3 ? PI + t : -t; }
    dx = std::sin(a); dy = -std::cos(a);
    len = std::fabs(w * dx) + std::fabs(h * dy);
  } else {
    cx = x + g.cx.at(w); cy = y + g.cy.at(h);
    float fx = std::max(cx - x, x + w - cx), fy = std::max(cy - y, y + h - cy);
    if (g.closest) { fx = std::min(cx - x, x + w - cx); fy = std::min(cy - y, y + h - cy); if (g.circle) fx = fy = std::min(fx, fy); rx = fx; ry = fy; }
    else if (g.circle) rx = ry = std::sqrt(fx * fx + fy * fy);
    else { rx = fx * 1.41421356f; ry = fy * 1.41421356f; }
    len = rx;
  }
  auto p = stopsAt(g, len);
  NVGpaint pt;
  if (!rad && !g.repeat && g.stops.size() == 2) {
    // a colour fading to nothing keeps its own colour
    Color a = g.stops[0].c, b = g.stops[1].c;
    if (a.a == 0) a = {b.r, b.g, b.b, 0};
    if (b.a == 0) b = {a.r, a.g, a.b, 0};
    float s = p[0] * len - len / 2, e = p[1] * len - len / 2;
    pt = nvgLinearGradient(vg, cx + dx * s, cy + dy * s, cx + dx * e, cy + dy * e, col(a), col(b));
  } else {
    char tail[64];
    snprintf(tail, sizeof tail, "|%d|%d", (int)(len * 2), rad ? 1 : 0);
    Str key;
    for (size_t i = 0; i < p.size(); i++) { char b[96]; auto &c = g.stops[i].c; snprintf(b, sizeof b, "%.3f:%.3f,%.3f,%.3f,%.3f;", p[i], c.r, c.g, c.b, c.a); key += b; }
    key += rad ? "r" : g.repeat ? tail : "l";
    auto it = gradImgs.find(key);
    if (it == gradImgs.end()) {
      if (gradImgs.size() > 300) { for (auto &q : gradImgs) nvgDeleteImage(vg, q.second.id); gradImgs.clear(); }
      int W = rad ? 128 : g.repeat ? std::min(4096, std::max(1, (int)(len * 2))) : 512, H = rad ? 128 : 1;
      Vec<uint8_t> px((size_t)W * H * 4);
      for (int j = 0; j < H; j++) for (int i = 0; i < W; i++) {
        float t = rad ? std::sqrt((i + 0.5f - 64) * (i + 0.5f - 64) + (j + 0.5f - 64) * (j + 0.5f - 64)) / 64 : (i + 0.5f) / W;
        if (g.repeat && p.back() > p[0]) { t = std::fmod(t - p[0], p.back() - p[0]); if (t < 0) t += p.back() - p[0]; t += p[0]; }
        Color c = at(g.stops, p, t);
        uint8_t *o = &px[((size_t)j * W + i) * 4];
        o[0] = (uint8_t)(c.r * c.a * 255 + 0.5f); o[1] = (uint8_t)(c.g * c.a * 255 + 0.5f); o[2] = (uint8_t)(c.b * c.a * 255 + 0.5f); o[3] = (uint8_t)(c.a * 255 + 0.5f);
      }
      it = gradImgs.emplace(key, Img{nvgCreateImageRGBA(vg, W, H, NVG_IMAGE_PREMULTIPLIED, px.data()), W, H}).first;
    }
    if (rad) pt = nvgImagePattern(vg, cx - rx, cy - ry, 2 * rx, 2 * ry, 0, it->second.id, 1);
    else { float a = std::atan2(dy, dx); pt = nvgImagePattern(vg, cx - dx * len / 2 + dy * 5000, cy - dy * len / 2 - dx * 5000, len, 10000, a, it->second.id, 1); }
  }
  path();
  nvgFillPaint(vg, pt);
  nvgFill(vg);
}

// ---- pictures
static std::unordered_map<Str, Img> pics;
static Str unbase64(const Str &s, size_t i) { Str o; int v = 0, b = -8; for (; i < s.size(); i++) { char c = s[i]; int d = c >= 'A' && c <= 'Z' ? c - 'A' : c >= 'a' && c <= 'z' ? c - 'a' + 26 : c >= '0' && c <= '9' ? c - '0' + 52 : c == '+' ? 62 : c == '/' ? 63 : -1; if (d < 0) continue; v = v << 6 | d; b += 6; if (b >= 0) { o += (char)(v >> b & 255); b -= 8; } } return o; }
static Img *picture(const Str &src) {
  auto it = pics.find(src);
  if (it != pics.end()) return it->second.id ? &it->second : nullptr;
  Img im{0, 0, 0};
  Str d;
  size_t k = src.find(";base64,");
  if (src.compare(0, 5, "data:") == 0) { if (k != Str::npos) d = unbase64(src, k + 8); } else app::readFile(src, d);
  int c;
  if (unsigned char *p = d.empty() ? nullptr : stbi_load_from_memory((const unsigned char *)d.data(), (int)d.size(), &im.w, &im.h, &c, 4)) { im.id = nvgCreateImageRGBA(vg, im.w, im.h, 0, p); stbi_image_free(p); }
  pics[src] = im;
  return im.id ? &pics[src] : nullptr;
}
static void drawImg(int id, float iw, float ih, const Style &s, float x, float y, float w, float h, const float *r) {
  float dw = w, dh = h;
  if (s.fit) { float k = s.fit == 1 ? std::min(w / iw, h / ih) : std::max(w / iw, h / ih); dw = iw * k; dh = ih * k; }
  float dx = x + (w - dw) / 2, dy = y + (h - dh) / 2, x0 = std::max(x, dx), y0 = std::max(y, dy), x1 = std::min(x + w, dx + dw), y1 = std::min(y + h, dy + dh);
  nvgBeginPath(vg);
  if (round(r)) shape(x0, y0, x1 - x0, y1 - y0, r); else nvgRect(vg, x0, y0, x1 - x0, y1 - y0);
  nvgFillPaint(vg, nvgImagePattern(vg, dx, dy, dw, dh, 0, id, 1));
  nvgFill(vg);
}
// ---- line drawings
static void svgPath(const Str &d) {
  const char *p = d.c_str();
  char cmd = 0;
  float x = 0, y = 0, sx = 0, sy = 0, lx = 0, ly = 0;
  auto num = [&]() { while (*p && (isspace((unsigned char)*p) || *p == ',')) p++; char *e; float v = strtof(p, &e); if (e == p) { p += *p ? 1 : 0; return 0.f; } p = e; return v; };
  // (numbers may run together: "-.5.6", "l1-2")
  while (*p) {
    while (*p && (isspace((unsigned char)*p) || *p == ',')) p++;
    if (!*p) break;
    if (isalpha((unsigned char)*p)) cmd = *p++;
    bool rel = cmd >= 'a';
    float ox = rel ? x : 0, oy = rel ? y : 0;
    char prev = cmd;
    switch (cmd | 32) {
      case 'm': x = ox + num(); y = oy + num(); nvgMoveTo(vg, x, y); sx = x; sy = y; cmd = rel ? 'l' : 'L'; break;
      case 'l': x = ox + num(); y = oy + num(); nvgLineTo(vg, x, y); break;
      case 'h': x = ox + num(); nvgLineTo(vg, x, y); break;
      case 'v': y = oy + num(); nvgLineTo(vg, x, y); break;
      case 'c': { float a = ox + num(), b = oy + num(), c = ox + num(), e = oy + num(); x = ox + num(); y = oy + num(); nvgBezierTo(vg, a, b, c, e, x, y); lx = c; ly = e; break; }
      case 's': { float a = 2 * x - lx, b = 2 * y - ly, c = ox + num(), e = oy + num(); x = ox + num(); y = oy + num(); nvgBezierTo(vg, a, b, c, e, x, y); lx = c; ly = e; break; }
      case 'q': { float a = ox + num(), b = oy + num(); x = ox + num(); y = oy + num(); nvgQuadTo(vg, a, b, x, y); lx = a; ly = b; break; }
      case 't': { float a = 2 * x - lx, b = 2 * y - ly; x = ox + num(); y = oy + num(); nvgQuadTo(vg, a, b, x, y); lx = a; ly = b; break; }
      case 'a': {
        float rx = std::fabs(num()), ry = std::fabs(num()), ph = num() * PI / 180, big = num(), sw = num(), X = ox + num(), Y = oy + num();
        float c = std::cos(ph), s = std::sin(ph), mx = (x - X) / 2, my = (y - Y) / 2, u = c * mx + s * my, v = -s * mx + c * my, l = u * u / (rx * rx) + v * v / (ry * ry);
        if (rx <= 0 || ry <= 0) { nvgLineTo(vg, X, Y); x = X; y = Y; break; }
        if (l > 1) { rx *= std::sqrt(l); ry *= std::sqrt(l); }
        float q = rx * rx * ry * ry - rx * rx * v * v - ry * ry * u * u, k = std::sqrt(std::max(0.f, q / (rx * rx * v * v + ry * ry * u * u))) * ((big != 0) == (sw != 0) ? -1 : 1), cxp = k * rx * v / ry, cyp = -k * ry * u / rx;
        float cx = c * cxp - s * cyp + (x + X) / 2, cy = s * cxp + c * cyp + (y + Y) / 2, a0 = std::atan2((v - cyp) / ry, (u - cxp) / rx), a1 = std::atan2((-v - cyp) / ry, (-u - cxp) / rx), da = a1 - a0;
        if (sw != 0 && da < 0) da += 2 * PI;
        if (sw == 0 && da > 0) da -= 2 * PI;
        int n = std::max(2, (int)(std::fabs(da) * 8));
        for (int i = 1; i <= n; i++) { float t = a0 + da * i / n, ex = rx * std::cos(t), ey = ry * std::sin(t); nvgLineTo(vg, cx + c * ex - s * ey, cy + s * ex + c * ey); }
        x = X; y = Y;
        break;
      }
      case 'z': nvgClosePath(vg); x = sx; y = sy; break;
      default: p++; break;
    }
    if (!strchr("csqtCSQT", prev)) { lx = x; ly = y; }
  }
}
static float attrF(Node *n, const char *k, float d) { const Str *v = getAttr(n, intern(k)); return v ? (float)atof(v->c_str()) : d; }
static void svgKids(Node *top, const Color &cur, Color fill, bool hasFill, Color stroke, bool hasStroke, float sw, bool roundCap) {
  for (Node *n : top->kids) {
    if (!n->tag) continue;
    Color f = fill, s = stroke;
    bool hf = hasFill, hs = hasStroke;
    float w = sw;
    bool rc = roundCap;
    auto read = [&](const char *k, Color &c, bool &on) { Str v; const Str *a = getAttr(n, intern(k)); if (a) v = *a; Str in = getStyle(n, k); if (!in.empty()) v = in; if (v.empty()) return; bool ok = true; v = subst(v, top->s, ok); if (v == "none") on = false; else if (v == "currentColor") { c = cur; on = true; } else if (parseColor(v, c)) on = true; };
    read("fill", f, hf); read("stroke", s, hs);
    w = attrF(n, "stroke-width", w);
    if (const Str *c = getAttr(n, intern("stroke-linecap"))) rc = *c == "round";
    float op = attrF(n, "opacity", 1);
    f.a *= op * attrF(n, "fill-opacity", 1); s.a *= op * attrF(n, "stroke-opacity", 1);
    const Str &t = name(n->tag);
    nvgSave(vg);
    if (const Str *tr = getAttr(n, intern("transform"))) {
      const char *p = tr->c_str();
      while (*p) { float a[6] = {0, 0, 0, 0, 0, 0}; char nm[16] = ""; int k = 0; while (*p && !isalpha((unsigned char)*p)) p++; while (isalpha((unsigned char)*p) && k < 15) nm[k++] = *p++; nm[k] = 0; k = 0; if (*p == '(') { p++; while (*p && *p != ')') { char *e; float v = strtof(p, &e); if (e == p) { p++; continue; } if (k < 6) a[k++] = v; p = e; } } if (!strcmp(nm, "translate")) nvgTranslate(vg, a[0], a[1]); else if (!strcmp(nm, "scale")) nvgScale(vg, a[0], k > 1 ? a[1] : a[0]); else if (!strcmp(nm, "rotate")) { nvgTranslate(vg, a[1], a[2]); nvgRotate(vg, a[0] * PI / 180); nvgTranslate(vg, -a[1], -a[2]); } else if (!strcmp(nm, "matrix")) nvgTransform(vg, a[0], a[1], a[2], a[3], a[4], a[5]); if (!nm[0]) break; }
    }
    if (t == "g" || t == "svg") { svgKids(n, cur, f, hf, s, hs, w, rc); nvgRestore(vg); continue; }
    nvgBeginPath(vg);
    if (t == "path") { if (const Str *d = getAttr(n, intern("d"))) svgPath(*d); }
    else if (t == "rect") { float r = attrF(n, "rx", 0); nvgRoundedRect(vg, attrF(n, "x", 0), attrF(n, "y", 0), attrF(n, "width", 0), attrF(n, "height", 0), r); }
    else if (t == "circle") nvgCircle(vg, attrF(n, "cx", 0), attrF(n, "cy", 0), attrF(n, "r", 0));
    else if (t == "ellipse") nvgEllipse(vg, attrF(n, "cx", 0), attrF(n, "cy", 0), attrF(n, "rx", 0), attrF(n, "ry", 0));
    else if (t == "line") { nvgMoveTo(vg, attrF(n, "x1", 0), attrF(n, "y1", 0)); nvgLineTo(vg, attrF(n, "x2", 0), attrF(n, "y2", 0)); hf = false; }
    else if (t == "polygon" || t == "polyline") { if (const Str *d = getAttr(n, intern("points"))) { svgPath("M" + *d + (t == "polygon" ? "z" : "")); } }
    if (hf && f.a > 0) { nvgFillColor(vg, col(f)); nvgFill(vg); }
    if (hs && s.a > 0) { nvgLineCap(vg, rc ? NVG_ROUND : NVG_BUTT); nvgLineJoin(vg, rc ? NVG_ROUND : NVG_MITER); nvgStrokeColor(vg, col(s)); nvgStrokeWidth(vg, w); nvgStroke(vg); }
    nvgRestore(vg);
  }
}

// ---- text
static void run(const Str &t, float x, float y, const Style &s, float w) {
  if (t.empty()) return;
  int f = text::nvgId(text::face(s.font, s.weight));
  nvgFontFaceId(vg, f);
  nvgFontSize(vg, s.size);
  nvgTextLetterSpacing(vg, s.ls);
  nvgTextAlign(vg, NVG_ALIGN_LEFT | NVG_ALIGN_BASELINE);
  y = std::round(y * app::scale) / app::scale;
  if (s.italic) { nvgSave(vg); nvgTranslate(vg, x, y); nvgSkewX(vg, -0.2f); x = y = 0; }
  for (size_t i = s.tshadow.size(); i-- > 0;) { auto &h = s.tshadow[i]; nvgFontBlur(vg, std::min(18.f, h.blur * 0.55f)); nvgFillColor(vg, col(h.c)); nvgText(vg, x + h.x, y + h.y, t.data(), t.data() + t.size()); }
  nvgFontBlur(vg, 0);
  nvgFillColor(vg, col(s.color));
  nvgText(vg, x, y, t.data(), t.data() + t.size());
  if (s.italic) nvgRestore(vg);
  (void)w;
}
static void deco(const Str &t, float x, float y, float w, const Style &s, int d) { if (t.empty()) return; nvgBeginPath(vg); nvgRect(vg, x, y + (d == 1 ? s.size * 0.1f : -s.size * 0.28f), w, std::max(1.f, s.size * 0.06f)); nvgFillColor(vg, col(s.color)); nvgFill(vg); }

// ---- boxes
using Pt = std::pair<float, float>;
static void poly(const Vec<Pt> &p) { for (size_t i = 0; i < p.size(); i++) i ? nvgLineTo(vg, p[i].first, p[i].second) : nvgMoveTo(vg, p[i].first, p[i].second); nvgClosePath(vg); }
static Vec<Pt> cut(Vec<Pt> a, const Vec<Pt> &by) {  // by: goes round clockwise
  for (size_t i = 0; i < by.size() && !a.empty(); i++) {
    Pt p = by[i], q = by[(i + 1) % by.size()];
    Vec<Pt> o;
    auto side = [&](const Pt &r) { return (q.first - p.first) * (r.second - p.second) - (q.second - p.second) * (r.first - p.first); };
    for (size_t k = 0; k < a.size(); k++) { Pt u = a[k], v = a[(k + 1) % a.size()]; float A = side(u), B = side(v); if (A >= 0) o.push_back(u); if ((A >= 0) != (B >= 0)) { float t = A / (A - B); o.push_back({u.first + (v.first - u.first) * t, u.second + (v.second - u.second) * t}); } }
    a = o;
  }
  return a;
}
static void box(Node *n, float x, float y, float w, float h) {
  const Style &s = n->s;
  float r[4];
  float m = std::min(w, h) / 2;
  for (int i = 0; i < 4; i++) r[i] = std::min(m, s.rad[i].at(s.rad[i].pct > 0 ? std::min(w, h) : w));
  bool rd = round(r);
  Vec<Pt> cp;
  for (auto &p : s.clip) cp.push_back({x + p.first.at(w), y + p.second.at(h)});
  auto path = [&]() { nvgBeginPath(vg); if (!cp.empty()) poly(cp); else if (rd) shape(x, y, w, h, r); else nvgRect(vg, x, y, w, h); };
  for (size_t i = s.shadow.size(); i-- > 0;) {
    auto &q = s.shadow[i];
    if (q.inset || !cp.empty()) continue;
    float R = std::max(0.f, r[0] + q.spread), X = x + q.x - q.spread, Y = y + q.y - q.spread, W = w + 2 * q.spread, H = h + 2 * q.spread, b = q.blur;
    nvgBeginPath(vg);
    if (b <= 0) { nvgRoundedRect(vg, X, Y, W, H, R); nvgFillColor(vg, col(q.c)); }
    else { nvgRect(vg, X - b, Y - b, W + 2 * b, H + 2 * b); Color z = q.c; z.a = 0; nvgFillPaint(vg, nvgBoxGradient(vg, X, Y, W, H, std::max(R, b * 0.5f), b, col(q.c), col(z))); }
    if (rd) shape(x, y, w, h, r); else nvgRect(vg, x, y, w, h);
    nvgPathWinding(vg, NVG_HOLE);
    nvgFill(vg);
  }
  if (s.bg.a > 0) { path(); nvgFillColor(vg, col(s.bg)); nvgFill(vg); }
  for (size_t i = s.bgs.size(); i-- > 0;) gradient(s.bgs[i], x, y, w, h, path);
  for (size_t i = s.shadow.size(); i-- > 0;) {
    auto &q = s.shadow[i];
    if (!q.inset) continue;
    float X = x + q.x + q.spread, Y = y + q.y + q.spread, W = w - 2 * q.spread, H = h - 2 * q.spread;
    path();
    if (q.blur <= 0) { float X1 = std::min(x + w, X + W), Y1 = std::min(y + h, Y + H); X = std::max(x, X); Y = std::max(y, Y); nvgRoundedRect(vg, X, Y, std::max(0.f, X1 - X), std::max(0.f, Y1 - Y), std::max(0.f, r[0] - q.spread)); nvgPathWinding(vg, NVG_HOLE); nvgFillColor(vg, col(q.c)); }
    else { Color z = q.c; z.a = 0; nvgFillPaint(vg, nvgBoxGradient(vg, X, Y, W, H, std::max(r[0], q.blur * 0.5f), q.blur, col(z), col(q.c))); }
    nvgFill(vg);
  }
  // borders
  float bw[4];
  Color bc[4];
  bool any = false, same = true;
  for (int i = 0; i < 4; i++) { bw[i] = s.bs[i] ? s.bw[i] : 0; bc[i] = s.bcSet[i] ? s.bc[i] : s.color; if (bw[i] > 0 && bc[i].a > 0) any = true; if (i && (bw[i] != bw[0] || !(bc[i] == bc[0]) || s.bs[i] != s.bs[0])) same = false; }
  if (any && same && s.bs[0] == 1 && cp.empty()) {
    float e = bw[0] / 2, q[4];
    for (int i = 0; i < 4; i++) q[i] = std::max(0.f, r[i] - e);
    if (rd) { nvgBeginPath(vg); shape(x + e, y + e, w - bw[0], h - bw[0], q); nvgStrokeWidth(vg, bw[0]); nvgStrokeColor(vg, col(bc[0])); nvgStroke(vg); }
    else { nvgBeginPath(vg); nvgRect(vg, x, y, w, h); nvgRect(vg, x + bw[0], y + bw[0], w - 2 * bw[0], h - 2 * bw[0]); nvgPathWinding(vg, NVG_HOLE); nvgFillColor(vg, col(bc[0])); nvgFill(vg); }
  } else if (any && rd && cp.empty() && s.bs[0] != 2) {
    // some sides only, on a round shape: each is a part of its outline
    static const float ang[4][2] = {{-0.75f, -0.25f}, {-0.25f, 0.25f}, {0.25f, 0.75f}, {0.75f, 1.25f}};
    if (r[0] >= m - 0.5f) { for (int i = 0; i < 4; i++) if (bw[i] > 0 && bc[i].a > 0) { nvgBeginPath(vg); nvgArc(vg, x + w / 2, y + h / 2, m - bw[i] / 2, ang[i][0] * PI, ang[i][1] * PI, NVG_CW); nvgStrokeWidth(vg, bw[i]); nvgStrokeColor(vg, col(bc[i])); nvgStroke(vg); } }
    else for (int i = 0; i < 4; i++) if (bw[i] > 0 && bc[i].a > 0) { float R = r[i]; nvgBeginPath(vg); if (i == 0) nvgRect(vg, x + R, y, w - 2 * R, bw[0]); else if (i == 1) nvgRect(vg, x + w - bw[1], y + R, bw[1], h - 2 * R); else if (i == 2) nvgRect(vg, x + R, y + h - bw[2], w - 2 * R, bw[2]); else nvgRect(vg, x, y + R * 0.4f, bw[3], h - 0.8f * R); nvgFillColor(vg, col(bc[i])); nvgFill(vg); }
  } else if (any) {
    float X = x + w, Y = y + h;
    Vec<Pt> q[4] = {{{x, y}, {X, y}, {X - bw[1], y + bw[0]}, {x + bw[3], y + bw[0]}}, {{X, y}, {X, Y}, {X - bw[1], Y - bw[2]}, {X - bw[1], y + bw[0]}}, {{X, Y}, {x, Y}, {x + bw[3], Y - bw[2]}, {X - bw[1], Y - bw[2]}}, {{x, Y}, {x, y}, {x + bw[3], y + bw[0]}, {x + bw[3], Y - bw[2]}}};
    for (int i = 0; i < 4; i++) {
      if (bw[i] <= 0 || bc[i].a <= 0) continue;
      nvgBeginPath(vg);
      if (s.bs[i] == 2) { float L = i & 1 ? h : w, d = std::max(3.f, bw[i] * 3); for (float t = 0; t < L; t += 2 * d) { float e = std::min(d, L - t); if (i & 1) nvgRect(vg, i == 1 ? X - bw[1] : x, y + t, bw[i], e); else nvgRect(vg, x + t, i == 2 ? Y - bw[2] : y, e, bw[i]); } }
      else if (cp.empty()) {
        // straight ends when the sides next to it aren't there
        if (i == 0) nvgRect(vg, x, y, w, bw[0]); else if (i == 2) nvgRect(vg, x, Y - bw[2], w, bw[2]); else if (bw[0] > 0 && bw[2] > 0 && (w <= bw[1] + bw[3] + 1 || h <= bw[0] + bw[2] + 1)) poly(q[i]); else nvgRect(vg, i == 1 ? X - bw[1] : x, y + bw[0], bw[i], std::max(0.f, h - bw[0] - bw[2]));
        if ((i == 0 || i == 2) && (w <= bw[1] + bw[3] + 1 || h <= bw[0] + bw[2] + 1)) { nvgBeginPath(vg); poly(q[i]); }
      } else { auto c = cut(q[i], cp); if (c.size() < 3) continue; poly(c); }
      nvgFillColor(vg, col(bc[i]));
      nvgFill(vg);
    }
  }
  if (s.olw > 0 && s.olc.a > 0) { float e = s.olo + s.olw / 2; nvgBeginPath(vg); nvgRoundedRect(vg, x - e, y - e, w + 2 * e, h + 2 * e, rd ? r[0] + e : 0); nvgStrokeWidth(vg, s.olw); nvgStrokeColor(vg, col(s.olc)); nvgStroke(vg); }
}
static Color accentOf(const Style &s) { return s.accent.a > 0 ? s.accent : Color{0.46f, 0.66f, 1, 1}; }
static double nowMs = 0;
static void control(Node *n, float x, float y, float w, float h) {
  const Style &s = n->s;
  float cx = x + n->pw[3], cy = y + n->pw[0], cw = w - n->pw[1] - n->pw[3], ch = h - n->pw[0] - n->pw[2], a, d;
  text::metrics(text::face(s.font, s.weight), a, d);
  float base = cy + (ch - (a + d) * s.size) / 2 + a * s.size;
  static const int kT = intern("type"), kPh = intern("placeholder"), kMin = intern("min"), kMax = intern("max");
  Color ac = accentOf(s);
  if (n->tag == tagSelect) {
    Str t = selectText(n);
    nvgSave(vg);
    nvgIntersectScissor(vg, cx, y, cw - (s.appearNone ? 0 : 14), h);
    run(t, cx, base, s, 0);
    nvgRestore(vg);
    if (!s.appearNone) { float mx = cx + cw - 6, my = y + h / 2; nvgBeginPath(vg); nvgMoveTo(vg, mx - 4, my - 2); nvgLineTo(vg, mx, my + 2); nvgLineTo(vg, mx + 4, my - 2); nvgStrokeWidth(vg, 1.5f); nvgStrokeColor(vg, col(s.color)); nvgStroke(vg); }
    return;
  }
  const Str *ty = n->tag == tagInput ? getAttr(n, kT) : nullptr;
  if (ty && (*ty == "checkbox" || *ty == "radio")) {
    if (s.appearNone) return;
    float r = *ty == "radio" ? w / 2 : 2.5f;
    nvgBeginPath(vg); nvgRoundedRect(vg, x + 0.5f, y + 0.5f, w - 1, h - 1, r);
    if (n->checked) { nvgFillColor(vg, col(ac)); nvgFill(vg); nvgBeginPath(vg); nvgMoveTo(vg, x + w * 0.22f, y + h * 0.52f); nvgLineTo(vg, x + w * 0.42f, y + h * 0.72f); nvgLineTo(vg, x + w * 0.78f, y + h * 0.28f); nvgStrokeWidth(vg, w * 0.14f); nvgStrokeColor(vg, nvgRGBf(0.06f, 0.07f, 0.06f)); nvgStroke(vg); }
    else { nvgFillColor(vg, nvgRGBAf(1, 1, 1, 0.92f)); nvgFill(vg); nvgStrokeWidth(vg, 1); nvgStrokeColor(vg, nvgRGBf(0.46f, 0.46f, 0.46f)); nvgStroke(vg); }
    return;
  }
  if (ty && *ty == "range") {
    const Str *lo = getAttr(n, kMin), *hi = getAttr(n, kMax);
    float A = lo ? (float)atof(lo->c_str()) : 0, B = hi ? (float)atof(hi->c_str()) : 100, v = n->value.empty() ? (A + B) / 2 : (float)atof(n->value.c_str()), t = B > A ? std::min(1.f, std::max(0.f, (v - A) / (B - A))) : 0, my = cy + ch / 2, px = cx + 8 + (cw - 16) * t;
    nvgBeginPath(vg); nvgRoundedRect(vg, cx, my - 3, cw, 6, 3); nvgFillColor(vg, nvgRGBAf(0.94f, 0.94f, 0.94f, 0.9f)); nvgFill(vg);
    nvgBeginPath(vg); nvgRoundedRect(vg, cx, my - 3, px - cx, 6, 3); nvgFillColor(vg, col(ac)); nvgFill(vg);
    nvgBeginPath(vg); nvgCircle(vg, px, my, 8); nvgFillColor(vg, col(ac)); nvgFill(vg);
    return;
  }
  Str v = n->value;
  bool ph = v.empty();
  if (ty && *ty == "password") { size_t k = 0; for (char c : v) k += (c & 0xC0) != 0x80; v.clear(); while (k--) v += "•"; }
  if (ty && *ty == "file") { v = n->value.empty() ? "Choose file…" : n->value; ph = false; }
  if (ph) if (const Str *p = getAttr(n, kPh)) v = *p;
  Style t = s;
  if (ph) t.color.a *= 0.55f;
  t.tshadow.clear();
  int f = text::face(s.font, s.weight);
  nvgSave(vg);
  nvgIntersectScissor(vg, cx - 1, y, cw + 2, h);
  if (n->tag == tagTextarea) {
    float lh = s.lhPx > 0 ? s.lhPx : (s.lh > 0 ? s.lh : a + d) * s.size, yy = cy + (lh - (a + d) * s.size) / 2 + a * s.size - n->sy;
    size_t i = 0;
    while (i <= v.size()) {
      size_t e = v.find('\n', i);
      if (e == Str::npos) e = v.size();
      Str ln = v.substr(i, e - i);
      // long lines go on below
      do {
        size_t k = ln.size();
        if (text::width(f, s.size, s.ls, ln.data(), ln.data() + k) > cw) { size_t lo = 1, hi = ln.size(); while (lo < hi) { size_t mid = (lo + hi + 1) / 2; if (text::width(f, s.size, s.ls, ln.data(), ln.data() + mid) <= cw) lo = mid; else hi = mid - 1; } k = lo; while (k < ln.size() && (ln[k] & 0xC0) == 0x80) k--; if (!k) k = ln.size(); }
        if (yy > y - lh && yy < y + h + lh) run(ln.substr(0, k), cx, yy, t, 0);
        ln = ln.substr(k);
        yy += lh;
      } while (!ln.empty());
      i = e + 1;
    }
  } else {
    float cx2 = cx, tw = 0;
    if (focus == n && !ph) { Str left = v; if (!(ty && *ty == "password")) left = v.substr(0, std::min<size_t>(v.size(), (size_t)n->caret)); tw = text::width(f, s.size, s.ls, left.data(), left.data() + left.size()); if (tw > cw - 2) cx2 -= tw - cw + 2; }
    if (s.align == 1 && cx2 == cx) { float vw2 = text::width(f, s.size, s.ls, v.data(), v.data() + v.size()); cx2 += std::max(0.f, (cw - vw2) / 2); }
    run(v, cx2, base, t, 0);
    if (focus == n && std::fmod(nowMs, 1000.0) < 550) { nvgBeginPath(vg); nvgRect(vg, cx2 + (ph ? 0 : tw), base - a * s.size, 1.3f, (a + d) * s.size); nvgFillColor(vg, col(s.color)); nvgFill(vg); }
  }
  nvgRestore(vg);
}

// ---- the order things are drawn in
struct Layer { Node *n; float ox, oy; Box clip; };
static bool isLayer(Node *c) { return c->tag && (c->s.pos != 0 || c->s.opacity < 1 || !c->s.xf.empty() || c->s.fblur > 0 || (!c->s.zauto && c->parent && (c->parent->s.disp == D_FLEX || c->parent->s.disp == D_GRID))); }
static bool isContext(Node *c) { return !c->s.zauto || c->s.opacity < 1 || !c->s.xf.empty() || c->s.fblur > 0 || c->s.pos >= 3; }
template <class F> static void kidsOf(Node *n, F f) { if (n->before) f(n->before); if (n->tag != tagSvg && n->tag != tagSelect && n->tag != tagTextarea) for (Node *c : n->kids) f(c); if (n->after) f(n->after); }
static bool noShow(Node *c) { return c->tag && c->s.disp == D_NONE; }
static void origin(Node *n, float ox, float oy, float &x, float &y) { if (n->iflow) { x = ox; y = oy; } else { x = ox + n->x - n->sx; y = oy + n->y - n->sy; } }
static Box inner(Node *n, float ox, float oy) { float l = n->s.bs[3] ? n->s.bw[3] : 0, t = n->s.bs[0] ? n->s.bw[0] : 0, r = n->s.bs[1] ? n->s.bw[1] : 0, b = n->s.bs[2] ? n->s.bw[2] : 0; Box q{ox + n->x + l, oy + n->y + t, ox + n->x + n->w - r, oy + n->y + n->h - b}; if (!n->s.ox) { q.x0 = -1e9f; q.x1 = 1e9f; } if (!n->s.oy) { q.y0 = -1e9f; q.y1 = 1e9f; } return q; }
static void gather(Node *n, float ox, float oy, Box clip, Vec<Layer> &o) {
  float x, y;
  origin(n, ox, oy, x, y);
  if (n->s.ox || n->s.oy) clip = meet(clip, inner(n, ox, oy));
  kidsOf(n, [&](Node *c) { if (!c->tag || noShow(c)) return; if (isLayer(c)) { o.push_back({c, x, y, clip}); if (isContext(c)) return; } gather(c, x, y, clip, o); });
}
static void scissor(const Box &c) { nvgIntersectScissor(vg, std::max(-1e5f, c.x0), std::max(-1e5f, c.y0), std::min(2e5f, c.x1 - std::max(-1e5f, c.x0)), std::min(2e5f, c.y1 - std::max(-1e5f, c.y0))); }
static void own(Node *n, float ox, float oy) {
  if (!n->tag) {
    float x = ox, y = oy;
    if (!n->iflow) { x += n->x; y += n->y; }
    if (!n->s.visible) return;
    int d = 0;
    for (Node *p = n->parent; p && !d; p = p->parent) { d = p->s.deco; if (!p->iflow) break; }
    for (auto &f : n->frags) { run(f.s, x + f.x, y + f.y, n->s, f.w); if (d) deco(f.s, x + f.x, y + f.y, f.w, n->s, d); }
    return;
  }
  const Style &s = n->s;
  if (n->iflow) {
    for (size_t i = 0; i + 3 < n->rects.size(); i += 4) { float x = ox + n->rects[i], y = oy + n->rects[i + 1]; if (s.visible) box(n, x, y, n->rects[i + 2], n->rects[i + 3]); if (s.events && s.visible) hits.push_back({n, screen(x, y, n->rects[i + 2], n->rects[i + 3]), clipNow}); }
    return;
  }
  float x = ox + n->x, y = oy + n->y;
  if (!s.visible) return;
  if (s.events) hits.push_back({n, screen(x, y, n->w, n->h), clipNow});
  if (n->w <= 0 || n->h <= 0) return;
  box(n, x, y, n->w, n->h);
  float cx = x + n->pw[3], cy = y + n->pw[0], cw = n->w - n->pw[1] - n->pw[3], ch = n->h - n->pw[0] - n->pw[2], r[4];
  for (int i = 0; i < 4; i++) r[i] = std::min(std::min(cw, ch) / 2, s.rad[i].at(std::min(n->w, n->h)));
  if (n->tag == tagCanvas) { int iw, ih; int id = canvasImage(n->canvas, n->s, iw, ih); if (id) drawImg(id, (float)iw, (float)ih, s, cx, cy, cw, ch, r); }
  else if (n->tag == tagImg) { static const int kS = intern("src"); if (const Str *v = getAttr(n, kS)) if (Img *p = v->empty() ? nullptr : picture(*v)) drawImg(p->id, (float)p->w, (float)p->h, s, cx, cy, cw, ch, r); }
  else if (n->tag == tagSvg) {
    static const int kV = intern("viewbox");
    float b[4] = {0, 0, cw, ch};
    if (const Str *v = getAttr(n, kV)) sscanf(v->c_str(), "%f%*[ ,]%f%*[ ,]%f%*[ ,]%f", b, b + 1, b + 2, b + 3);
    float k = std::min(cw / std::max(0.01f, b[2]), ch / std::max(0.01f, b[3]));
    nvgSave(vg);
    nvgTranslate(vg, cx + (cw - b[2] * k) / 2, cy + (ch - b[3] * k) / 2);
    nvgScale(vg, k, k);
    nvgTranslate(vg, -b[0], -b[1]);
    Color f{0, 0, 0, 1}, st{0, 0, 0, 0};
    bool hf = true, hs = false;
    if (const Str *v = getAttr(n, intern("fill"))) { if (*v == "none") hf = false; else if (*v == "currentColor") f = s.color; else parseColor(*v, f); }
    if (const Str *v = getAttr(n, intern("stroke"))) { hs = *v != "none"; if (*v == "currentColor") st = s.color; else parseColor(*v, st); }
    svgKids(n, s.color, f, hf, st, hs, attrF(n, "stroke-width", 1), false);
    nvgRestore(vg);
  } else if (isControl(n) && n->tag != tagButton) control(n, x, y, n->w, n->h);
}
static void flow(Node *n, float ox, float oy);
static void bars(Node *n, float ox, float oy) {
  float mx, my;
  maxScroll(n, mx, my);
  float x = ox + n->x, y = oy + n->y;
  if (n->s.oy == 2 && my > 0) { float H = n->h - 6, k = std::max(24.f, H * n->h / n->ch); nvgBeginPath(vg); nvgRoundedRect(vg, x + n->w - 7, y + 3 + (H - k) * n->sy / my, 4, k, 2); nvgFillColor(vg, nvgRGBAf(1, 1, 1, 0.28f)); nvgFill(vg); }
}
static void inside(Node *n, float ox, float oy) {
  const Style &s = n->s;
  if (s.ox || s.oy) {
    Box q = inner(n, ox, oy), keep = clipNow;
    nvgSave(vg);
    scissor(q);
    clipNow = meet(clipNow, screen(q.x0, q.y0, q.x1 - q.x0, q.y1 - q.y0));
    if (clipNow.x1 > clipNow.x0 && clipNow.y1 > clipNow.y0) flow(n, ox, oy);
    nvgRestore(vg);
    clipNow = keep;
    bars(n, ox, oy);
  } else flow(n, ox, oy);
}
static void flow(Node *n, float ox, float oy) {
  float x, y;
  origin(n, ox, oy, x, y);
  kidsOf(n, [&](Node *c) { if (noShow(c) || isLayer(c)) return; own(c, x, y); if (c->tag) inside(c, x, y); });
}
static float alpha = 1;
static void context(Node *n, float ox, float oy) {
  const Style &s = n->s;
  float keep = alpha;
  alpha *= s.opacity;
  if (alpha <= 0.002f && !s.events) { alpha = keep; return; }
  nvgSave(vg);
  nvgGlobalAlpha(vg, alpha);
  bool plain = true;
  float tx = 0, ty = 0;
  for (auto &f : s.xf) { if (f.t == Xf::TR) { tx += f.x.at(n->w); ty += f.y.at(n->h); } else plain = false; }
  if (plain) { ox += tx; oy += ty; }
  else {
    float cx = ox + n->x + s.tox.at(n->w), cy = oy + n->y + s.toy.at(n->h);
    nvgTranslate(vg, cx, cy);
    for (auto &f : s.xf) { if (f.t == Xf::TR) nvgTranslate(vg, f.x.at(n->w), f.y.at(n->h)); else if (f.t == Xf::SC) nvgScale(vg, f.a, f.b); else if (f.t == Xf::ROT) nvgRotate(vg, f.a); else nvgSkewX(vg, f.a); }
    nvgTranslate(vg, -cx, -cy);
  }
  Vec<Layer> L;
  gather(n, ox, oy, ALL, L);
  std::stable_sort(L.begin(), L.end(), [](const Layer &a, const Layer &b) { return a.n->s.z < b.n->s.z; });
  auto one = [&](const Layer &l) {
    nvgSave(vg);
    Box k = clipNow;
    if (l.clip.x0 > -1e8f || l.clip.y0 > -1e8f) { scissor(l.clip); clipNow = meet(clipNow, screen(l.clip.x0, l.clip.y0, l.clip.x1 - l.clip.x0, l.clip.y1 - l.clip.y0)); }
    if (clipNow.x1 > clipNow.x0 && clipNow.y1 > clipNow.y0) { if (isContext(l.n)) context(l.n, l.ox, l.oy); else { own(l.n, l.ox, l.oy); inside(l.n, l.ox, l.oy); } }
    clipNow = k;
    nvgRestore(vg);
  };
  own(n, ox, oy);
  size_t i = 0;
  for (; i < L.size() && L[i].n->s.z < 0; i++) one(L[i]);
  inside(n, ox, oy);
  for (; i < L.size(); i++) one(L[i]);
  nvgRestore(vg);
  alpha = keep;
}
bool openRect(float &x, float &y, float &w, float &rowH, int &n) {
  if (!openSelect || !shown(openSelect)) return false;
  float h;
  rect(openSelect, x, y, w, h);
  n = 0;
  std::function<void(Node *)> go = [&](Node *q) { for (Node *c : q->kids) { if (c->tag == tagOption) n++; else go(c); } };
  go(openSelect);
  rowH = std::max(20.f, openSelect->s.size * 1.7f);
  float H = rowH * n;
  if (y + h + H > vh && y > H) y -= H; else if (y + h + H > vh) y = std::max(0.f, vh - H); else y += h;
  w = std::max(w, 80.f);
  return n > 0;
}
static void drawOpen() {
  float x, y, w, rh;
  int n;
  if (!openRect(x, y, w, rh, n)) return;
  const Style &s = openSelect->s;
  nvgBeginPath(vg); nvgRect(vg, x, y, w, rh * n); nvgFillColor(vg, nvgRGBf(0.075f, 0.09f, 0.085f)); nvgFill(vg);
  int i = 0;
  float a, d;
  text::metrics(text::face(s.font, s.weight), a, d);
  std::function<void(Node *)> go = [&](Node *q) { for (Node *c : q->kids) { if (c->tag != tagOption) { go(c); continue; } if (i == openHot) { nvgBeginPath(vg); nvgRect(vg, x, y + i * rh, w, rh); nvgFillColor(vg, nvgRGBAf(1, 0.45f, 0.16f, 0.9f)); nvgFill(vg); } Style t = s; t.tshadow.clear(); t.color = i == openHot ? Color{0.05f, 0.05f, 0.05f, 1} : Color{0.92f, 0.93f, 0.9f, 1}; run(trim(textOf(c)), x + 8, y + i * rh + (rh - (a + d) * s.size) / 2 + a * s.size, t, 0); i++; } };
  go(openSelect);
  nvgBeginPath(vg); nvgRect(vg, x + 0.5f, y + 0.5f, w - 1, rh * n - 1); nvgStrokeWidth(vg, 1); nvgStrokeColor(vg, nvgRGBAf(1, 1, 1, 0.25f)); nvgStroke(vg);
}
void paint(NVGcontext *v, double now) {
  vg = v;
  nowMs = now;
  hits.clear();
  if (!root || root->s.disp == D_NONE) return;
  clipNow = {0, 0, vw, vh};
  alpha = 1;
  // the page's own colour is the body's
  if (body && root->s.bg.a == 0 && body->s.bg.a > 0) { nvgBeginPath(vg); nvgRect(vg, 0, 0, vw, vh); nvgFillColor(vg, col(body->s.bg)); nvgFill(vg); }
  context(root, 0, 0);
  drawOpen();
}
void forgetImages() { gradImgs.clear(); pics.clear(); }
Node *hit(float x, float y) {
  for (size_t i = hits.size(); i-- > 0;) {
    auto &h = hits[i];
    if (x < h.b.x0 || x >= h.b.x1 || y < h.b.y0 || y >= h.b.y1 || x < h.clip.x0 || x >= h.clip.x1 || y < h.clip.y0 || y >= h.clip.y1) continue;
    Node *n = h.n;
    while (n && n->pseudo) n = n->parent;
    return n;
  }
  return root;
}
bool scrollBy(Node *n, float dx, float dy) {
  for (; n; n = n->parent) {
    if (!n->tag || (n->s.oy != 2 && n->s.ox != 2 && n->tag != tagTextarea)) continue;
    float mx, my;
    maxScroll(n, mx, my);
    if (n->tag == tagTextarea) my = 1e6f;
    float ox = n->sx, oy = n->sy;
    if (n->s.oy == 2 || n->tag == tagTextarea) n->sy = std::min(my, std::max(0.f, n->sy + dy));
    if (n->s.ox == 2) n->sx = std::min(mx, std::max(0.f, n->sx + (my <= 0 && dx == 0 ? dy : dx)));
    if (n->sx != ox || n->sy != oy) return true;
  }
  return false;
}
}  // namespace page
