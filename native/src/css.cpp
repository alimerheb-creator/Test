// Style sheets: reading them, and turning declarations into a Style
#include "phone.h"
#include "css.h"
#include <algorithm>
#include <cstdlib>
#include <cstring>

Str trim(const Str &s) {
  size_t a = 0, b = s.size();
  while (a < b && isspace((unsigned char)s[a])) a++;
  while (b > a && isspace((unsigned char)s[b - 1])) b--;
  return s.substr(a, b - a);
}
Str lower(Str s) { for (auto &c : s) if (c >= 'A' && c <= 'Z') c += 32; return s; }
Vec<Str> splitTop(const Str &s, char sep) {
  Vec<Str> o;
  int d = 0;
  char q = 0;
  Str cur;
  for (size_t i = 0; i < s.size(); i++) {
    char c = s[i];
    if (q) { cur += c; if (c == q) q = 0; continue; }
    if (c == '"' || c == '\'') { q = c; cur += c; continue; }
    if (c == '(') d++;
    if (c == ')') d--;
    bool hit = d == 0 && (sep == ' ' ? isspace((unsigned char)c) != 0 : c == sep);
    if (hit) { cur = trim(cur); if (!cur.empty() || sep != ' ') o.push_back(cur); cur.clear(); }
    else cur += c;
  }
  cur = trim(cur);
  if (!cur.empty() || (sep != ' ' && !o.empty())) o.push_back(cur);
  return o;
}

// ---- lengths
namespace {
struct Num { Len l; bool plain = false; bool ok = true; };  // plain: a number without a unit (in px)
struct Calc {
  const char *p, *e;
  const Cx &c;
  void sp() { while (p < e && isspace((unsigned char)*p)) p++; }
  static Num bad() { Num n; n.ok = false; return n; }
  static Len scale(Len a, float k) {
    if (a.k == Len::EXPR) { a.px *= k; a.pct *= k; return a; }
    a.px *= k; a.pct *= k;
    return a;
  }
  static Len add(const Len &a, const Len &b, float sg) {
    if (a.k == Len::VAL && b.k == Len::VAL) return Len::of(a.px + sg * b.px, a.pct + sg * b.pct);
    if (a.k == Len::EXPR && b.k == Len::VAL && b.pct == 0) { Len r = a; r.px += sg * b.px; return r; }
    if (b.k == Len::EXPR && a.k == Len::VAL && a.pct == 0) { Len r = scale(b, sg); r.px += a.px; return r; }
    // an expression plus a share: the share goes into each of its parts
    const Len &x = a.k == Len::EXPR ? a : b, &y = a.k == Len::EXPR ? b : a;
    if (y.k == Len::VAL) {
      Len r; r.k = Len::EXPR; r.pct = 1;
      auto ex = std::make_shared<Expr>();
      float kx = a.k == Len::EXPR ? 1 : sg, ky = a.k == Len::EXPR ? sg : 1;
      ex->op = kx * x.pct < 0 ? (x.e->op == 'm' ? 'M' : 'm') : x.e->op;
      for (auto &v : x.e->a) ex->a.push_back(add(add(scale(v, x.pct * kx), Len::of(x.px * kx), 1), scale(y, ky), 1));
      r.e = ex;
      return r;
    }
    return a;
  }
  Num sum() {
    Num a = prod();
    for (;;) {
      sp();
      if (p >= e || !a.ok || (*p != '+' && *p != '-')) return a;
      float sg = *p++ == '+' ? 1 : -1;
      Num b = prod();
      if (!b.ok) return bad();
      a.l = add(a.l, b.l, sg);
      a.plain = a.plain && b.plain;
    }
  }
  Num prod() {
    Num a = atom();
    for (;;) {
      sp();
      if (p >= e || !a.ok || (*p != '*' && *p != '/')) return a;
      char o = *p++;
      Num b = atom();
      if (!b.ok) return bad();
      if (o == '/') { if (b.l.px == 0) return bad(); a.l = scale(a.l, 1 / b.l.px); }
      else if (b.plain) a.l = scale(a.l, b.l.px);
      else { float k = a.l.px; a.l = scale(b.l, k); a.plain = false; }
    }
  }
  Num atom() {
    sp();
    if (p >= e) return bad();
    if (*p == '(') { p++; Num a = sum(); sp(); if (p < e && *p == ')') p++; return a; }
    if (*p == '-' && p + 1 < e && (isalpha((unsigned char)p[1]) || p[1] == '(')) { p++; Num a = atom(); a.l = scale(a.l, -1); return a; }
    if (isalpha((unsigned char)*p)) {
      const char *q = p;
      while (p < e && (isalnum((unsigned char)*p) || *p == '-')) p++;
      Str f(q, p - q);
      if (p >= e || *p != '(') return bad();
      p++;
      if (f == "env") { const char *a = p; while (p < e && *p != ')') p++; Str w(a, p); if (p < e) p++; int k = w.find("inset-top") != Str::npos ? 0 : w.find("inset-right") != Str::npos ? 1 : w.find("inset-bottom") != Str::npos ? 2 : w.find("inset-left") != Str::npos ? 3 : -1; Num n; n.l = Len::of(k < 0 ? 0 : phone::inset[k]); return n; }
      Vec<Num> a;
      for (;;) { a.push_back(sum()); if (!a.back().ok) return bad(); sp(); if (p < e && *p == ',') { p++; continue; } if (p < e && *p == ')') p++; break; }
      if (f == "calc") return a[0];
      auto two = [&](char op, const Num &x, const Num &y) {
        Num r;
        r.plain = x.plain && y.plain;
        if (!x.l.usesPct() && !y.l.usesPct()) { r.l = Len::of(op == 'm' ? std::min(x.l.px, y.l.px) : std::max(x.l.px, y.l.px)); return r; }
        r.l.k = Len::EXPR; r.l.pct = 1;
        r.l.e = std::make_shared<Expr>(Expr{op, {x.l, y.l}});
        return r;
      };
      if (f == "min" || f == "max") { Num r = a[0]; for (size_t i = 1; i < a.size(); i++) r = two(f == "min" ? 'm' : 'M', r, a[i]); return r; }
      if (f == "clamp" && a.size() == 3) return two('M', a[0], two('m', a[1], a[2]));
      if (f == "round") return a[0];
      return bad();
    }
    char *q;
    float v = strtof(p, &q);
    if (q == p) return bad();
    p = q;
    const char *u = p;
    while (p < e && (isalpha((unsigned char)*p) || *p == '%')) p++;
    Str un = lower(Str(u, p - u));
    Num n;
    if (un.empty()) { n.l = Len::of(v); n.plain = true; }
    else if (un == "px") n.l = Len::of(v);
    else if (un == "%") n.l = Len::of(0, v / 100);
    else if (un == "rem") n.l = Len::of(v * c.rem);
    else if (un == "em") n.l = Len::of(v * c.em);
    else if (un == "ch" || un == "ex") n.l = Len::of(v * c.em * 0.55f);
    else if (un == "vw" || un == "dvw" || un == "svw" || un == "lvw") n.l = Len::of(v * page::vw / 100);
    else if (un == "vh" || un == "dvh" || un == "svh" || un == "lvh") n.l = Len::of(v * page::vh / 100);
    else if (un == "vmin") n.l = Len::of(v * std::min(page::vw, page::vh) / 100);
    else if (un == "vmax") n.l = Len::of(v * std::max(page::vw, page::vh) / 100);
    else if (un == "pt") n.l = Len::of(v * 4 / 3);
    else if (un == "deg") { n.l = Len::of(v); }
    else if (un == "turn") n.l = Len::of(v * 360);
    else if (un == "rad") n.l = Len::of(v * 57.29578f);
    else if (un == "s") n.l = Len::of(v * 1000);
    else if (un == "ms") n.l = Len::of(v);
    else if (un == "fr") { n.l = Len::of(v); n.plain = true; }
    else return bad();
    return n;
  }
};
Num calc(const Str &s, const Cx &c) {
  Calc k{s.data(), s.data() + s.size(), c};
  Num n = k.sum();
  k.sp();
  if (k.p != k.e) n.ok = false;
  return n;
}
float numb(const Str &s, const Cx &c, float d = 0) { Num n = calc(s, c); return n.ok ? n.l.px + n.l.pct : d; }
}  // namespace
bool parseLen(const Str &s, const Cx &c, Len &out) {
  if (s == "auto" || s == "none" || s == "normal") { out = Len(); return true; }
  if (s == "min-content" || s == "max-content" || s == "fit-content") { out = Len(); out.k = Len::CONTENT; return true; }
  Num n = calc(s, c);
  if (!n.ok) return false;
  out = n.l;
  return true;
}

// ---- colours
static float hue(float p, float q, float t) {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6.f) return p + (q - p) * 6 * t;
  if (t < 0.5f) return q;
  if (t < 2 / 3.f) return p + (q - p) * (2 / 3.f - t) * 6;
  return p;
}
bool parseColor(const Str &in, Color &c) {
  static std::unordered_map<Str, Color> memo;
  auto it = memo.find(in);
  if (it != memo.end()) { c = it->second; return c.a >= 0; }
  Str s = lower(trim(in));
  bool ok = false;
  if (s.size() > 1 && s[0] == '#') {
    unsigned v = (unsigned)strtoul(s.c_str() + 1, nullptr, 16);
    size_t n = s.size() - 1;
    ok = true;
    if (n == 3) c = {(v >> 8 & 15) / 15.f, (v >> 4 & 15) / 15.f, (v & 15) / 15.f, 1};
    else if (n == 4) c = {(v >> 12 & 15) / 15.f, (v >> 8 & 15) / 15.f, (v >> 4 & 15) / 15.f, (v & 15) / 15.f};
    else if (n == 6) c = {(v >> 16 & 255) / 255.f, (v >> 8 & 255) / 255.f, (v & 255) / 255.f, 1};
    else if (n == 8) c = {(v >> 24 & 255) / 255.f, (v >> 16 & 255) / 255.f, (v >> 8 & 255) / 255.f, (v & 255) / 255.f};
    else ok = false;
  } else if (s.compare(0, 3, "rgb") == 0 || s.compare(0, 3, "hsl") == 0) {
    float v[4] = {0, 0, 0, 1};
    int n = 0;
    bool pct[4] = {false, false, false, false};
    size_t i = s.find('(');
    if (i != Str::npos) {
      const char *p = s.c_str() + i + 1;
      while (*p && n < 4) {
        char *q;
        while (*p && (isspace((unsigned char)*p) || *p == ',' || *p == '/')) p++;
        float x = strtof(p, &q);
        if (q == p) break;  // (the closing bracket: without a fourth number it stays solid)
        v[n] = x;
        p = q;
        if (*p == '%') { pct[n] = true; p++; }
        while (isalpha((unsigned char)*p)) p++;
        n++;
      }
      ok = n >= 3;
      if (pct[3]) v[3] /= 100;
      if (s[0] == 'r') { for (int k = 0; k < 3; k++) v[k] = pct[k] ? v[k] / 100 : v[k] / 255; c = {v[0], v[1], v[2], v[3]}; }
      else {
        float h = v[0] / 360 - std::floor(v[0] / 360), S = v[1] / 100, L = v[2] / 100, q = L < 0.5f ? L * (1 + S) : L + S - L * S, p2 = 2 * L - q;
        c = {hue(p2, q, h + 1 / 3.f), hue(p2, q, h), hue(p2, q, h - 1 / 3.f), v[3]};
      }
    }
  } else {
    static const std::unordered_map<Str, unsigned> named = {{"white", 0xffffff}, {"black", 0}, {"red", 0xff0000}, {"green", 0x008000}, {"blue", 0x0000ff}, {"yellow", 0xffff00}, {"orange", 0xffa500},
      {"gray", 0x808080}, {"grey", 0x808080}, {"silver", 0xc0c0c0}, {"gold", 0xffd700}, {"cyan", 0x00ffff}, {"aqua", 0x00ffff}, {"magenta", 0xff00ff}, {"lime", 0x00ff00}, {"navy", 0x000080}, {"teal", 0x008080},
      {"purple", 0x800080}, {"maroon", 0x800000}, {"olive", 0x808000}, {"brown", 0xa52a2a}, {"pink", 0xffc0cb}, {"tomato", 0xff6347}, {"crimson", 0xdc143c}, {"lightgray", 0xd3d3d3}, {"darkgray", 0xa9a9a9}};
    auto f = named.find(s);
    if (f != named.end()) { unsigned v = f->second; c = {(v >> 16 & 255) / 255.f, (v >> 8 & 255) / 255.f, (v & 255) / 255.f, 1}; ok = true; }
    else if (s == "transparent") { c = {0, 0, 0, 0}; ok = true; }
  }
  if (memo.size() > 4000) memo.clear();
  memo[in] = ok ? c : Color{0, 0, 0, -1};
  return ok;
}
static bool colorOf(const Str &v, const Style &s, Color &c) {
  Str l = lower(v);
  if (l == "currentcolor") { c = s.color; return true; }
  if (l.compare(0, 9, "color-mix") == 0) {
    auto a = splitTop(v.substr(10, v.size() - 11), ',');
    if (a.size() != 3) return false;
    auto one = [&](const Str &t, Color &o, float &p) { auto q = splitTop(t, ' '); p = -1; if (q.size() > 1 && q[1].back() == '%') p = (float)atof(q[1].c_str()) / 100; return !q.empty() && colorOf(q[0], s, o); };
    Color x, y;
    float p, q;
    if (!one(a[1], x, p) || !one(a[2], y, q)) return false;
    if (p < 0) p = q < 0 ? 0.5f : 1 - q;
    float al = x.a * p + y.a * (1 - p);
    auto mx = [&](float m, float n) { return al > 0 ? (m * x.a * p + n * y.a * (1 - p)) / al : 0; };
    c = {mx(x.r, y.r), mx(x.g, y.g), mx(x.b, y.b), al};
    return true;
  }
  return parseColor(v, c);
}

// ---- gradients, shadows, transforms
static bool gradient(const Str &v, const Style &s, const Cx &c, Gradient &g) {
  size_t i = v.find('(');
  if (i == Str::npos || v.back() != ')') return false;
  Str f = lower(v.substr(0, i));
  if (f.find("gradient") == Str::npos) return false;
  g.key = v;
  g.repeat = f.find("repeating") == 0;
  g.type = f.find("radial") != Str::npos ? Gradient::RADIAL : f.find("conic") != Str::npos ? Gradient::CONIC : Gradient::LINEAR;
  if (g.type == Gradient::CONIC) g.angle = 0;
  auto a = splitTop(v.substr(i + 1, v.size() - i - 2), ',');
  size_t k = 0;
  Color t;
  auto first = splitTop(a.empty() ? "" : a[0], ' ');
  if (!first.empty() && !colorOf(first[0], s, t)) {
    k = 1;
    auto pos = [&](const Str &w, bool y) {
      if (w == "center") return Len::of(0, 0.5f);
      if (w == "left" || w == "top") return Len::of(0, 0);
      if (w == "right" || w == "bottom") return Len::of(0, 1);
      Len l = Len::of(0, 0.5f);
      parseLen(w, c, l);
      (void)y;
      return l;
    };
    if (g.type == Gradient::LINEAR) {
      if (first[0] == "to") {
        bool up = false, dn = false, l = false, r = false;
        for (auto &w : first) { up |= w == "top"; dn |= w == "bottom"; l |= w == "left"; r |= w == "right"; }
        if ((up || dn) && (l || r)) g.corner = up ? (r ? 1 : 4) : (r ? 2 : 3);
        else g.angle = up ? 0 : dn ? 3.14159265f : r ? 1.5707963f : 4.7123890f;
      } else g.angle = numb(first[0], c) / 57.29578f;
    } else {
      bool at = false;
      Vec<Str> ps;
      for (size_t q = 0; q < first.size(); q++) {
        if (first[q] == "at") { at = true; continue; }
        if (at) ps.push_back(first[q]);
        else if (first[q] == "circle") g.circle = true;
        else if (first[q] == "closest-side") g.closest = true;
        else if (first[q] == "from" && q + 1 < first.size()) g.angle = numb(first[++q], c) / 57.29578f;
      }
      if (ps.size() == 1) { if (ps[0] == "top" || ps[0] == "bottom") ps = {"center", ps[0]}; else ps.push_back("center"); }
      if (ps.size() >= 2) {
        if (ps[0] == "top" || ps[0] == "bottom") std::swap(ps[0], ps[1]);
        g.cx = pos(ps[0], false); g.cy = pos(ps[1], true);
      }
    }
  }
  for (; k < a.size(); k++) {
    auto w = splitTop(a[k], ' ');
    if (w.empty()) continue;
    Stop st;
    if (!colorOf(w[0], s, st.c)) { if (!g.stops.empty()) continue; return false; }
    auto at = [&](const Str &x) { Len l; if (g.type == Gradient::CONIC && x.find("deg") != Str::npos) return Len::of(0, numb(x, c) / 360); if (g.type == Gradient::CONIC && x.find("turn") != Str::npos) return Len::of(0, numb(x, c) / 360); parseLen(x, c, l); return l; };
    if (w.size() > 1) st.at = at(w[1]);
    g.stops.push_back(st);
    if (w.size() > 2) { st.at = at(w[2]); g.stops.push_back(st); }
  }
  return g.stops.size() > 0;
}
static void shadows(const Str &v, const Style &s, const Cx &c, Vec<Shadow> &o) {
  o.clear();
  if (v == "none") return;
  for (auto &p : splitTop(v, ',')) {
    Shadow h;
    h.c = s.color;
    float n[4] = {0, 0, 0, 0};
    int k = 0;
    for (auto &w : splitTop(p, ' ')) {
      if (w == "inset") { h.inset = true; continue; }
      Num m = calc(w, c);
      if (m.ok) { if (k < 4) n[k++] = m.l.px; } else colorOf(w, s, h.c);
    }
    h.x = n[0]; h.y = n[1]; h.blur = n[2]; h.spread = n[3];
    o.push_back(h);
  }
}
static void funcs(const Str &v, Vec<std::pair<Str, Vec<Str>>> &o) {
  for (auto &w : splitTop(v, ' ')) {
    size_t i = w.find('(');
    if (i == Str::npos) continue;
    o.push_back({lower(w.substr(0, i)), splitTop(w.substr(i + 1, w.size() - i - 2), ',')});
  }
}
static void transforms(const Str &v, const Cx &c, Vec<Xf> &o) {
  o.clear();
  Vec<std::pair<Str, Vec<Str>>> f;
  funcs(v, f);
  for (auto &q : f) {
    auto &a = q.second;
    if (a.empty()) continue;
    Xf x;
    x.x = x.y = Len::of(0);
    if (q.first == "translate" || q.first == "translate3d") { x.t = Xf::TR; parseLen(a[0], c, x.x); if (a.size() > 1) parseLen(a[1], c, x.y); }
    else if (q.first == "translatex") { x.t = Xf::TR; parseLen(a[0], c, x.x); }
    else if (q.first == "translatey") { x.t = Xf::TR; parseLen(a[0], c, x.y); }
    else if (q.first == "scale") { x.t = Xf::SC; x.a = numb(a[0], c, 1); x.b = a.size() > 1 ? numb(a[1], c, 1) : x.a; }
    else if (q.first == "scalex") { x.t = Xf::SC; x.a = numb(a[0], c, 1); x.b = 1; }
    else if (q.first == "scaley") { x.t = Xf::SC; x.a = 1; x.b = numb(a[0], c, 1); }
    else if (q.first == "rotate" || q.first == "rotatez") { x.t = Xf::ROT; x.a = numb(a[0], c) / 57.29578f; }
    else if (q.first == "skewx" || q.first == "skew") { x.t = Xf::SKEW; x.a = numb(a[0], c) / 57.29578f; }
    else continue;
    o.push_back(x);
  }
}
static int easing(const Str &w) {
  if (w == "linear") return 1;
  if (w == "ease") return 0;
  if (w == "ease-in") return 2;
  if (w == "ease-out") return 3;
  if (w == "ease-in-out") return 4;
  if (w.compare(0, 6, "cubic-") == 0) return 3;
  return -1;
}
static bool timeOf(const Str &w, float &ms) {
  if (w.size() < 2 || w.back() != 's' || !(isdigit((unsigned char)w[0]) || w[0] == '.' || w[0] == '-')) return false;
  ms = (float)atof(w.c_str()) * (w.size() > 2 && w[w.size() - 2] == 'm' ? 1 : 1000);
  return true;
}

// ---- the grid
static Track track(const Str &w, const Cx &c) {
  Track t;
  auto one = [&](const Str &x, Len &l, float &fr) {
    fr = 0;
    if (x.size() > 2 && x.compare(x.size() - 2, 2, "fr") == 0) { fr = (float)atof(x.c_str()); l = Len(); return; }
    if (!parseLen(x, c, l)) l = Len();
  };
  if (w.compare(0, 7, "minmax(") == 0) {
    auto a = splitTop(w.substr(7, w.size() - 8), ',');
    float f;
    if (a.size() == 2) { one(a[0], t.min, f); one(a[1], t.max, t.fr); }
  } else if (w.compare(0, 12, "fit-content(") == 0) { t.fit = true; parseLen(w.substr(12, w.size() - 13), c, t.max); }
  else { one(w, t.max, t.fr); t.min = t.fr > 0 ? Len() : t.max; }
  return t;
}
static Tracks tracks(const Str &v, const Cx &c) {
  Tracks o;
  if (v == "none") return o;
  for (auto &w : splitTop(v, ' ')) {
    if (w[0] == '[') continue;
    if (w.compare(0, 7, "repeat(") == 0) {
      Str in = w.substr(7, w.size() - 8);
      size_t i = in.find(',');
      if (i == Str::npos) continue;
      Str n = trim(in.substr(0, i));
      Vec<Track> t;
      for (auto &x : splitTop(in.substr(i + 1), ' ')) t.push_back(track(x, c));
      if (n == "auto-fit" || n == "auto-fill") { o.autoRep = n == "auto-fit" ? 2 : 1; o.repAt = (int)o.t.size(); for (auto &x : t) o.t.push_back(x); }
      else for (int k = 0, m = (int)numb(n, c, 1); k < m; k++) for (auto &x : t) o.t.push_back(x);
    } else o.t.push_back(track(w, c));
  }
  return o;
}
static void gridLine(const Str &v, int &a, int &b, int &sp) {
  a = b = 0; sp = 1;
  auto p = splitTop(v, '/');
  auto one = [&](const Str &x, int &l) {
    if (x == "auto") return;
    if (x.compare(0, 4, "span") == 0) { sp = std::max(1, atoi(x.c_str() + 4)); return; }
    l = atoi(x.c_str());
  };
  if (!p.empty()) one(p[0], a);
  if (p.size() > 1) one(p[1], b);
}
static Al al(const Str &v) {
  Str w = v;
  if (w.compare(0, 5, "safe ") == 0) w = w.substr(5);
  static const std::unordered_map<Str, Al> m = {{"normal", A_NORMAL}, {"start", A_START}, {"flex-start", A_START}, {"left", A_START}, {"end", A_END}, {"flex-end", A_END}, {"right", A_END}, {"center", A_CENTER},
    {"stretch", A_STRETCH}, {"baseline", A_BASE}, {"space-between", A_BETWEEN}, {"space-around", A_AROUND}, {"space-evenly", A_EVENLY}, {"auto", A_AUTO}};
  auto i = m.find(w);
  return i == m.end() ? A_NORMAL : i->second;
}

// ---- declarations
#define ST Style &s, const Str &v, const Cx &c
#define UNUSED (void)s, (void)v, (void)c
static void four(const Str &v, const Cx &c, Len *o) {
  auto a = splitTop(v, ' ');
  if (a.empty()) return;
  static const int pick[5][4] = {{0, 0, 0, 0}, {0, 0, 0, 0}, {0, 1, 0, 1}, {0, 1, 2, 1}, {0, 1, 2, 3}};
  int n = std::min<int>(4, (int)a.size());
  for (int i = 0; i < 4; i++) parseLen(a[pick[n][i]], c, o[i]);
}
static void border(Style &s, const Str &v, const Cx &c, int from, int to) {
  float w = 3;
  int st = 0;
  Color col = s.color;
  bool set = false;
  for (auto &x : splitTop(v, ' ')) {
    if (x == "none" || x == "hidden") st = 0;
    else if (x == "solid" || x == "double" || x == "inset" || x == "outset" || x == "groove" || x == "ridge") st = 1;
    else if (x == "dashed" || x == "dotted") st = 2;
    else if (x == "thin") w = 1;
    else { Num n = calc(x, c); if (n.ok) w = n.l.px; else if (colorOf(x, s, col)) set = true; }
  }
  for (int i = from; i <= to; i++) { s.bw[i] = w; s.bs[i] = (uint8_t)st; s.bc[i] = col; s.bcSet[i] = set; }
}
static bool drawing(const Str &v, Gradient &g) {  // url("data:image/svg+xml,...")
  size_t a = v.find("data:image/svg+xml,");
  if (a == Str::npos || v.compare(0, 4, "url(")) return false;
  g.type = Gradient::DRAWING;
  for (size_t i = a + 19; i < v.size() && v[i] != '"' && v[i] != ')'; i++) {
    if (v[i] == '%' && i + 2 < v.size()) { char h[3] = {v[i + 1], v[i + 2], 0}; g.key += (char)strtol(h, nullptr, 16); i += 2; } else g.key += v[i];
  }
  return true;
}
static void background(Style &s, const Str &v, const Cx &c) {
  s.bg = {0, 0, 0, 0};
  s.bgs.clear();
  for (auto &layer : splitTop(v, ',')) {
    bool pic = false;
    for (auto &w : splitTop(layer, ' ')) {
      Gradient g;
      Color col;
      if (drawing(w, g)) { s.bgs.push_back(g); pic = true; }
      else if (pic && isdigit((unsigned char)w[0]) && w.back() == '%') s.bgs.back().size = (float)atof(w.c_str()) / 100;
      else if (gradient(w, s, c, g)) s.bgs.push_back(g);
      else if (colorOf(w, s, col)) s.bg = col;
    }
  }
}
static int overflowOf(const Str &v) { return v == "hidden" || v == "clip" ? 1 : v == "auto" || v == "scroll" ? 2 : 0; }

bool parseFont(const Str &v, Style &s, float up) {
  Cx c{nullptr, up, 16};
  auto a = splitTop(v, ' ');
  size_t i = 0;
  s.weight = 400; s.italic = false; s.lh = 0; s.lhPx = -1; s.tnum = false;
  for (; i < a.size(); i++) {
    const Str &w = a[i];
    if (w == "italic" || w == "oblique") s.italic = true;
    else if (w == "bold" || w == "bolder") s.weight = 700;
    else if (w == "normal" || w == "small-caps" || w == "condensed") continue;
    else if (w.find_first_not_of("0123456789") == Str::npos && w.size() == 3) s.weight = atoi(w.c_str());
    else break;
  }
  if (i >= a.size()) return false;
  Str sz = a[i], lh;
  int d = 0;
  for (size_t k = 0; k < sz.size(); k++) { if (sz[k] == '(') d++; if (sz[k] == ')') d--; if (sz[k] == '/' && d == 0) { lh = sz.substr(k + 1); sz = sz.substr(0, k); break; } }
  i++;
  if (lh.empty() && i + 1 < a.size() && a[i] == "/") { lh = a[i + 1]; i += 2; }
  Num n = calc(sz, c);
  if (!n.ok) return false;
  s.size = n.l.px + n.l.pct * up;
  if (!lh.empty() && lh != "normal") { Cx c2{nullptr, s.size, 16}; Num l = calc(lh, c2); if (l.ok) { if (l.plain) s.lh = l.l.px; else s.lhPx = l.l.px + l.l.pct * s.size; } }
  Str fam;
  for (; i < a.size(); i++) fam += (fam.empty() ? "" : " ") + a[i];
  if (!fam.empty()) s.font = text::family(fam);
  return true;
}

struct Prop { Str name; Setter f; bool layout, font; };
static Vec<Prop> &props() {
  static Vec<Prop> P;
  if (!P.empty()) return P;
  auto add = [&](const char *n, Setter f, bool layout = true, bool font = false) { P.push_back({n, f, layout, font}); };
#define L(field) [](ST) { UNUSED; parseLen(v, c, s.field); }
  add("font-size", [](ST) { Num n = calc(v, c); float up = c.up ? c.up->size : 16; if (v == "inherit") s.size = up; else if (v == "smaller") s.size = up * 0.83f; else if (v == "larger") s.size = up * 1.2f; else if (v == "small") s.size = 13; else if (n.ok) s.size = n.l.px + n.l.pct * up; }, true, true);
  add("font", [](ST) { if (v == "inherit") { if (c.up) { s.font = c.up->font; s.size = c.up->size; s.weight = c.up->weight; s.italic = c.up->italic; s.lh = c.up->lh; s.lhPx = c.up->lhPx; } } else parseFont(v, s, c.up ? c.up->size : 16); }, true, true);
  add("font-family", [](ST) { UNUSED; if (v == "inherit") { if (c.up) s.font = c.up->font; } else s.font = text::family(v); }, true, true);
  add("font-weight", [](ST) { UNUSED; s.weight = v == "bold" || v == "bolder" ? 700 : v == "normal" ? 400 : v == "inherit" ? (c.up ? c.up->weight : 400) : v == "lighter" ? 300 : atoi(v.c_str()); }, true, true);
  add("font-style", [](ST) { UNUSED; s.italic = v == "italic" || v == "oblique"; }, true, true);
  add("color", [](ST) { UNUSED; if (v == "inherit") { if (c.up) s.color = c.up->color; } else colorOf(v, s, s.color); }, false, true);
  add("line-height", [](ST) { UNUSED; s.lh = 0; s.lhPx = -1; if (v == "normal") return; if (v == "inherit") { if (c.up) { s.lh = c.up->lh; s.lhPx = c.up->lhPx; } return; } Num n = calc(v, c); if (!n.ok) return; if (n.plain) { s.lh = n.l.px; if (s.lh == 0) s.lhPx = 0; } else s.lhPx = n.l.px + n.l.pct * s.size; });
  add("letter-spacing", [](ST) { UNUSED; Len l; if (v == "inherit") s.ls = c.up ? c.up->ls : 0; else if (parseLen(v, c, l)) s.ls = l.px; });
  add("text-align", [](ST) { UNUSED; s.align = v == "center" ? 1 : v == "right" || v == "end" ? 2 : v == "inherit" ? (c.up ? c.up->align : 0) : 0; });
  add("text-transform", [](ST) { UNUSED; s.tcase = v == "uppercase" ? 1 : v == "lowercase" ? 2 : v == "capitalize" ? 3 : 0; });
  add("white-space", [](ST) { UNUSED; s.ws = v == "nowrap" ? 1 : v == "pre" ? 2 : v == "pre-wrap" || v == "break-spaces" ? 3 : v == "pre-line" ? 4 : 0; });
  add("overflow-wrap", [](ST) { UNUSED; s.anywhere = v == "anywhere" || v == "break-word"; });
  add("word-break", [](ST) { UNUSED; s.anywhere = v == "break-all" || v == "break-word"; });
  add("visibility", [](ST) { UNUSED; s.visible = v == "visible" || (v == "inherit" && (!c.up || c.up->visible)); }, false);
  add("pointer-events", [](ST) { UNUSED; s.events = v != "none"; }, false);
  add("cursor", [](ST) { UNUSED; s.cursor = v == "pointer" ? 1 : v == "none" ? 2 : v == "text" ? 3 : v == "crosshair" ? 4 : 0; }, false);
  add("list-style", [](ST) { UNUSED; s.listNone = v.find("none") != Str::npos; });
  add("list-style-type", [](ST) { UNUSED; s.listNone = v == "none"; });
  add("text-shadow", [](ST) { shadows(v, s, c, s.tshadow); }, false);
  add("user-select", [](ST) { UNUSED; s.noSelect = v == "none"; }, false);
  add("display", [](ST) { UNUSED; static const std::unordered_map<Str, Disp> m = {{"none", D_NONE}, {"block", D_BLOCK}, {"flow-root", D_BLOCK}, {"list-item", D_BLOCK}, {"inline", D_INLINE}, {"inline-block", D_IBLOCK}, {"flex", D_FLEX}, {"inline-flex", D_IFLEX}, {"grid", D_GRID}, {"inline-grid", D_IGRID}, {"table", D_TABLE}, {"table-row", D_ROW}, {"table-cell", D_CELL}, {"table-row-group", D_ROWGROUP}, {"table-header-group", D_ROWGROUP}, {"contents", D_BLOCK}}; auto i = m.find(v); if (i != m.end()) s.disp = i->second; });
  add("position", [](ST) { UNUSED; s.pos = v == "relative" ? 1 : v == "absolute" ? 2 : v == "fixed" ? 3 : v == "sticky" ? 4 : 0; });
  add("box-sizing", [](ST) { UNUSED; s.borderBox = v == "border-box"; });
  add("top", L(top)); add("right", L(right)); add("bottom", L(bottom)); add("left", L(left));
  add("inset", [](ST) { UNUSED; Len l[4]; four(v, c, l); s.top = l[0]; s.right = l[1]; s.bottom = l[2]; s.left = l[3]; });
  add("inset-inline", [](ST) { UNUSED; Len l[4]; four(v, c, l); s.left = l[0]; s.right = l[1]; });
  add("inset-block", [](ST) { UNUSED; Len l[4]; four(v, c, l); s.top = l[0]; s.bottom = l[1]; });
  add("width", L(w)); add("height", L(h)); add("min-width", L(minW)); add("min-height", L(minH)); add("max-width", L(maxW)); add("max-height", L(maxH));
  add("margin", [](ST) { UNUSED; four(v, c, s.m); });
  add("margin-top", L(m[0])); add("margin-right", L(m[1])); add("margin-bottom", L(m[2])); add("margin-left", L(m[3]));
  add("margin-inline", [](ST) { UNUSED; Len l[4]; four(v, c, l); s.m[3] = l[0]; s.m[1] = l[1]; });
  add("margin-block", [](ST) { UNUSED; Len l[4]; four(v, c, l); s.m[0] = l[0]; s.m[2] = splitTop(v, ' ').size() > 1 ? l[1] : l[0]; });
  add("padding", [](ST) { UNUSED; four(v, c, s.p); });
  add("padding-top", L(p[0])); add("padding-right", L(p[1])); add("padding-bottom", L(p[2])); add("padding-left", L(p[3]));
  add("padding-inline", [](ST) { UNUSED; Len l[4]; four(v, c, l); s.p[3] = l[0]; s.p[1] = l[1]; });
  add("padding-block", [](ST) { UNUSED; Len l[4]; four(v, c, l); s.p[0] = l[0]; s.p[2] = splitTop(v, ' ').size() > 1 ? l[1] : l[0]; });
  add("border", [](ST) { border(s, v, c, 0, 3); });
  add("border-top", [](ST) { border(s, v, c, 0, 0); }); add("border-right", [](ST) { border(s, v, c, 1, 1); });
  add("border-bottom", [](ST) { border(s, v, c, 2, 2); }); add("border-left", [](ST) { border(s, v, c, 3, 3); });
  add("border-width", [](ST) { UNUSED; Len l[4]; four(v, c, l); for (int i = 0; i < 4; i++) s.bw[i] = l[i].px; });
  add("border-top-width", [](ST) { UNUSED; s.bw[0] = numb(v, c); }); add("border-right-width", [](ST) { UNUSED; s.bw[1] = numb(v, c); });
  add("border-bottom-width", [](ST) { UNUSED; s.bw[2] = numb(v, c); }); add("border-left-width", [](ST) { UNUSED; s.bw[3] = numb(v, c); });
  add("border-style", [](ST) { UNUSED; for (auto &b : s.bs) b = v == "none" ? 0 : v == "dashed" || v == "dotted" ? 2 : 1; });
  add("border-color", [](ST) { UNUSED; auto a = splitTop(v, ' '); static const int pick[5][4] = {{0, 0, 0, 0}, {0, 0, 0, 0}, {0, 1, 0, 1}, {0, 1, 2, 1}, {0, 1, 2, 3}}; if (a.empty()) return; for (int i = 0; i < 4; i++) s.bcSet[i] = colorOf(a[pick[std::min<size_t>(4, a.size())][i]], s, s.bc[i]); }, false);
#define BC(i) [](ST) { UNUSED; s.bcSet[i] = colorOf(v, s, s.bc[i]); }
  add("border-top-color", BC(0), false); add("border-right-color", BC(1), false); add("border-bottom-color", BC(2), false); add("border-left-color", BC(3), false);
  add("border-radius", [](ST) { UNUSED; auto p = splitTop(v, '/'); if (!p.empty()) four(p[0], c, s.rad); }, false);
  add("border-top-left-radius", L(rad[0]), false); add("border-top-right-radius", L(rad[1]), false); add("border-bottom-right-radius", L(rad[2]), false); add("border-bottom-left-radius", L(rad[3]), false);
  add("background", [](ST) { background(s, v, c); }, false);
  add("background-color", [](ST) { UNUSED; colorOf(v, s, s.bg); }, false);
  add("background-image", [](ST) { UNUSED; Color k = s.bg; background(s, v, c); s.bg = k; }, false);
  add("opacity", [](ST) { UNUSED; s.opacity = std::min(1.f, std::max(0.f, numb(v, c, 1))); }, false);
  add("overflow", [](ST) { UNUSED; auto a = splitTop(v, ' '); if (a.empty()) return; s.ox = (uint8_t)overflowOf(a[0]); s.oy = (uint8_t)overflowOf(a.size() > 1 ? a[1] : a[0]); });
  add("overflow-x", [](ST) { UNUSED; s.ox = (uint8_t)overflowOf(v); }); add("overflow-y", [](ST) { UNUSED; s.oy = (uint8_t)overflowOf(v); });
  add("z-index", [](ST) { UNUSED; s.zauto = v == "auto"; s.z = s.zauto ? 0 : (int)numb(v, c); }, false);
  add("order", [](ST) { UNUSED; s.order = (int)numb(v, c); });
  add("flex-direction", [](ST) { UNUSED; s.col = v.compare(0, 6, "column") == 0; s.rev = v.find("reverse") != Str::npos; });
  add("flex-wrap", [](ST) { UNUSED; s.wrap = v != "nowrap"; });
  add("flex-flow", [](ST) { UNUSED; for (auto &w : splitTop(v, ' ')) { if (w == "wrap") s.wrap = true; else if (w == "nowrap") s.wrap = false; else { s.col = w.compare(0, 6, "column") == 0; s.rev = w.find("reverse") != Str::npos; } } });
  add("flex", [](ST) { UNUSED; if (v == "none") { s.grow = s.shrink = 0; s.basis = Len(); return; } if (v == "auto") { s.grow = s.shrink = 1; s.basis = Len(); return; } if (v == "initial") { s.grow = 0; s.shrink = 1; s.basis = Len(); return; } int k = 0; s.grow = 1; s.shrink = 1; s.basis = Len::of(0); for (auto &w : splitTop(v, ' ')) { Num n = calc(w, c); if (n.ok && n.plain && k < 2) { (k == 0 ? s.grow : s.shrink) = n.l.px; k++; } else parseLen(w, c, s.basis); } });
  add("flex-grow", [](ST) { UNUSED; s.grow = numb(v, c); }); add("flex-shrink", [](ST) { UNUSED; s.shrink = numb(v, c); }); add("flex-basis", L(basis));
  add("gap", [](ST) { UNUSED; auto a = splitTop(v, ' '); if (a.empty()) return; parseLen(a[0], c, s.gapR); parseLen(a.size() > 1 ? a[1] : a[0], c, s.gapC); });
  add("row-gap", L(gapR)); add("column-gap", L(gapC)); add("grid-gap", [](ST) { UNUSED; parseLen(v, c, s.gapR); s.gapC = s.gapR; });
  add("justify-content", [](ST) { UNUSED; s.justify = al(v); }); add("align-items", [](ST) { UNUSED; s.items = al(v); }); add("align-self", [](ST) { UNUSED; s.self = al(v); });
  add("align-content", [](ST) { UNUSED; s.content = al(v); }); add("justify-items", [](ST) { UNUSED; s.jitems = al(v); }); add("justify-self", [](ST) { UNUSED; s.jself = al(v); });
  add("place-items", [](ST) { UNUSED; auto a = splitTop(v, ' '); if (a.empty()) return; s.items = al(a[0]); s.jitems = al(a.size() > 1 ? a[1] : a[0]); });
  add("place-content", [](ST) { UNUSED; auto a = splitTop(v, ' '); if (a.empty()) return; s.content = al(a[0]); s.justify = al(a.size() > 1 ? a[1] : a[0]); });
  add("place-self", [](ST) { UNUSED; auto a = splitTop(v, ' '); if (a.empty()) return; s.self = al(a[0]); s.jself = al(a.size() > 1 ? a[1] : a[0]); });
  add("grid-template-columns", [](ST) { UNUSED; s.cols = tracks(v, c); }); add("grid-template-rows", [](ST) { UNUSED; s.rows = tracks(v, c); });
  add("grid-auto-rows", [](ST) { UNUSED; s.autoRow = track(v, c); }); add("grid-auto-flow", [](ST) { UNUSED; s.colFlow = v.find("column") != Str::npos; });
  add("grid-template-areas", [](ST) { UNUSED; s.areas.clear(); size_t i = 0; while ((i = v.find_first_of("\"'", i)) != Str::npos) { size_t j = v.find(v[i], i + 1); if (j == Str::npos) break; s.areas.push_back(splitTop(v.substr(i + 1, j - i - 1), ' ')); i = j + 1; } });
  add("grid-area", [](ST) { UNUSED; if (v.find('/') == Str::npos && !isdigit((unsigned char)v[0])) s.area = v; });
  add("grid-column", [](ST) { UNUSED; gridLine(v, s.gc0, s.gc1, s.gcs); }); add("grid-row", [](ST) { UNUSED; gridLine(v, s.gr0, s.gr1, s.grs); });
  add("box-shadow", [](ST) { shadows(v, s, c, s.shadow); }, false);
  add("transform", [](ST) { UNUSED; transforms(v, c, s.xf); }, false);
  add("transform-origin", [](ST) { UNUSED; auto a = splitTop(v, ' '); auto one = [&](const Str &w, Len &x, Len &y) { if (w == "left") x = Len::of(0); else if (w == "right") x = Len::of(0, 1); else if (w == "top") y = Len::of(0); else if (w == "bottom") y = Len::of(0, 1); else if (w != "center") parseLen(w, c, x); }; if (!a.empty()) one(a[0], s.tox, s.toy); if (a.size() > 1) { if (a[1] == "left" || a[1] == "right" || a[1] == "top" || a[1] == "bottom") one(a[1], s.tox, s.toy); else if (a[1] != "center") parseLen(a[1], c, s.toy); } }, false);
  add("filter", [](ST) { UNUSED; s.fblur = 0; s.fsat = s.fbri = s.fcon = 1; s.fgray = 0; Vec<std::pair<Str, Vec<Str>>> f; funcs(v, f); for (auto &q : f) { if (q.second.empty()) continue; float n = numb(q.second[0], c, 1); if (q.first == "blur") s.fblur = n; else if (q.first == "saturate") s.fsat = n; else if (q.first == "brightness") s.fbri = n; else if (q.first == "grayscale") s.fgray = n; else if (q.first == "contrast") s.fcon = n; else if (q.first == "drop-shadow") { Vec<Shadow> h; Str in = q.second[0]; for (size_t k = 1; k < q.second.size(); k++) in += "," + q.second[k]; shadows(in, s, c, h); } } }, false);
  add("clip-path", [](ST) { UNUSED; s.clip.clear(); if (v.compare(0, 8, "polygon(") != 0) return; for (auto &p : splitTop(v.substr(8, v.size() - 9), ',')) { auto a = splitTop(p, ' '); if (a.size() != 2) continue; Len x, y; parseLen(a[0], c, x); parseLen(a[1], c, y); s.clip.push_back({x, y}); } }, false);
  add("transition", [](ST) { UNUSED; s.trans.clear(); if (v == "none") return; for (auto &p : splitTop(v, ',')) { Trans t; int k = 0; for (auto &w : splitTop(p, ' ')) { float ms; if (timeOf(w, ms)) (k++ == 0 ? t.dur : t.delay) = ms; else if (easing(w) >= 0) t.ease = easing(w); else if (w.compare(0, 5, "steps") != 0) t.prop = w; } if (t.prop.empty()) t.prop = "all"; s.trans.push_back(t); } }, false);
  add("animation", [](ST) { UNUSED; s.anims.clear(); if (v == "none") return; for (auto &p : splitTop(v, ',')) { Anim a; int k = 0; for (auto &w : splitTop(p, ' ')) { float ms; if (timeOf(w, ms)) (k++ == 0 ? a.dur : a.delay) = ms; else if (easing(w) >= 0) a.ease = easing(w); else if (w.compare(0, 6, "steps(") == 0) a.steps = atoi(w.c_str() + 6); else if (w == "infinite") a.count = 1e9f; else if (w == "forwards" || w == "both") a.fwd = true; else if (w == "alternate") a.alt = true; else if (isdigit((unsigned char)w[0])) a.count = (float)atof(w.c_str()); else if (w != "normal" && w != "backwards" && w != "running") a.name = w; } s.anims.push_back(a); } }, false);
  add("content", [](ST) { UNUSED; s.hasContent = v != "none" && v != "normal"; s.text.clear(); if (v.size() >= 2 && (v[0] == '"' || v[0] == '\'')) { for (size_t i = 1; i + 1 < v.size(); i++) { if (v[i] == '\\' && isxdigit((unsigned char)v[i + 1])) { unsigned u = 0; size_t k = 0; i++; while (k < 6 && i + 1 < v.size() && isxdigit((unsigned char)v[i])) { u = u * 16 + (isdigit((unsigned char)v[i]) ? v[i] - '0' : (v[i] | 32) - 'a' + 10); i++; k++; } if (i + 1 >= v.size() || v[i] != ' ') i--; if (u < 0x80) s.text += (char)u; else if (u < 0x800) { s.text += (char)(0xC0 | u >> 6); s.text += (char)(0x80 | (u & 63)); } else { s.text += (char)(0xE0 | u >> 12); s.text += (char)(0x80 | (u >> 6 & 63)); s.text += (char)(0x80 | (u & 63)); } } else s.text += v[i]; } } });
  add("outline", [](ST) { UNUSED; s.olw = 0; if (v == "none") return; s.olc = s.color; for (auto &w : splitTop(v, ' ')) { Num n = calc(w, c); if (n.ok) s.olw = n.l.px; else if (w != "solid" && w != "dashed") colorOf(w, s, s.olc); } }, false);
  add("outline-offset", [](ST) { UNUSED; s.olo = numb(v, c); }, false); add("outline-color", [](ST) { UNUSED; colorOf(v, s, s.olc); }, false);
  add("vertical-align", [](ST) { UNUSED; s.va = v == "middle" ? 1 : v == "top" || v == "text-top" ? 2 : v == "bottom" || v == "text-bottom" ? 3 : v == "super" ? 4 : v == "sub" ? 5 : 0; s.valign = Len(); if (!s.va) parseLen(v, c, s.valign); });
  add("text-decoration", [](ST) { UNUSED; s.deco = v.find("underline") != Str::npos ? 1 : v.find("line-through") != Str::npos ? 2 : 0; }, false);
  add("object-fit", [](ST) { UNUSED; s.fit = v == "contain" ? 1 : v == "cover" ? 2 : 0; }, false);
  add("aspect-ratio", [](ST) { UNUSED; auto a = splitTop(v, '/'); if (a.empty()) return; float x = numb(a[0], c), y = a.size() > 1 ? numb(a[1], c, 1) : 1; s.ratio = y > 0 ? x / y : 0; });
  add("text-overflow", [](ST) { UNUSED; s.ellipsis = v == "ellipsis"; }, false);
  add("appearance", [](ST) { UNUSED; s.appearNone = v == "none"; }, false);
  add("accent-color", [](ST) { UNUSED; colorOf(v, s, s.accent); }, false);
  add("font-variant-numeric", [](ST) { UNUSED; s.tnum = v == "tabular-nums"; });
  return P;
}
int propId(const Str &n) {
  static std::unordered_map<Str, int> m;
  if (m.empty()) { auto &P = props(); for (size_t i = 0; i < P.size(); i++) m[P[i].name] = (int)i; for (Str p : {"user-select", "appearance", "text-align", "box-sizing"}) m["-webkit-" + p] = m[p]; }
  auto i = m.find(n);
  return i == m.end() ? -1 : i->second;
}
const Str &propName(int i) { return props()[i].name; }
bool isLayoutProp(int i) { return props()[i].layout; }
bool isFontProp(int i) { return props()[i].font; }
void applyProp(int i, Style &s, const Str &v, const Cx &c) {
  if (v == "initial" || v == "unset" || v == "revert") {
    static const Style init;
    if (v == "initial" || !c.up) return;
    if (i == propId("color")) s.color = c.up->color;
    return;
  }
  props()[i].f(s, v, c);
}

Str subst(const Str &v, const Style &s, bool &ok) {
  size_t i = v.find("var(");
  if (i == Str::npos) return v;
  int d = 0;
  size_t j = i + 3;
  for (; j < v.size(); j++) { if (v[j] == '(') d++; if (v[j] == ')' && --d == 0) break; }
  if (j >= v.size()) { ok = false; return v; }
  Str in = v.substr(i + 4, j - i - 4), nm, fb;
  size_t cm = in.find(',');
  nm = trim(cm == Str::npos ? in : in.substr(0, cm));
  bool has = cm != Str::npos;
  if (has) fb = trim(in.substr(cm + 1));
  Str val;
  bool found = false;
  if (s.vars) { auto f = s.vars->find(nm); if (f != s.vars->end()) { val = f->second; found = true; } }
  if (!found) { if (!has) { ok = false; return v; } val = fb; }
  return subst(v.substr(0, i) + val + v.substr(j + 1), s, ok);
}

// ---- reading sheets
Vec<Decl> parseDecls(const Str &s) {
  Vec<Decl> o;
  for (auto &d : splitTop(s, ';')) {
    size_t i = d.find(':');
    if (i == Str::npos) continue;
    Str n = trim(d.substr(0, i)), v = trim(d.substr(i + 1));
    Decl x;
    x.important = false;
    size_t im = v.rfind("!important");
    if (im != Str::npos) { x.important = true; v = trim(v.substr(0, im)); }
    if (v.empty()) continue;
    bool var = n.size() > 2 && n[0] == '-' && n[1] == '-';
    if (!var) n = lower(n);
    x.prop = var ? -2 : propId(n);
    if (x.prop == -1) continue;
    x.name = &page::name(page::intern(n));
    x.value = v;
    o.push_back(x);
  }
  return o;
}
static bool compound(const Str &s, size_t &i, Compound &c, Selector &sel) {
  auto ident = [&]() { size_t a = i; while (i < s.size() && (isalnum((unsigned char)s[i]) || s[i] == '-' || s[i] == '_' || (s[i] & 0x80) || s[i] == '\\')) i++; return s.substr(a, i - a); };
  bool any = false;
  while (i < s.size()) {
    char ch = s[i];
    if (ch == '*') { i++; any = true; }
    else if (ch == '.') { i++; c.cls.push_back(page::intern(ident())); sel.spec += 100; any = true; }
    else if (ch == '#') { i++; c.id = page::intern(ident()); sel.spec += 10000; any = true; }
    else if (ch == '[') {
      size_t e = s.find(']', i);
      if (e == Str::npos) return false;
      Str in = s.substr(i + 1, e - i - 1);
      i = e + 1;
      Compound::A a;
      a.op = 0;
      size_t q = in.find('=');
      if (q != Str::npos) {
        a.op = q > 0 && strchr("^$*~|", in[q - 1]) ? in[q - 1] : '=';
        a.v = trim(in.substr(q + 1));
        if (a.v.size() > 1 && (a.v[0] == '"' || a.v[0] == '\'')) a.v = a.v.substr(1, a.v.size() - 2);
        in = in.substr(0, a.op == '=' ? q : q - 1);
      }
      a.k = page::intern(trim(in));
      c.attrs.push_back(a);
      sel.spec += 100;
      any = true;
    } else if (ch == ':') {
      bool el = i + 1 < s.size() && s[i + 1] == ':';
      i += el ? 2 : 1;
      Str n = lower(ident()), arg;
      if (i < s.size() && s[i] == '(') { int d = 0; size_t a = i; for (; i < s.size(); i++) { if (s[i] == '(') d++; if (s[i] == ')' && --d == 0) break; } arg = s.substr(a + 1, i - a - 1); i++; }
      any = true;
      if (n == "before") { sel.pseudo = 1; sel.spec += 1; }
      else if (n == "after") { sel.pseudo = 2; sel.spec += 1; }
      else if (el) { if (n == "placeholder") { sel.pseudo = 3; } else sel.pseudo = 4; }
      else if (n == "not" || n == "is" || n == "where") {
        Vec<Selector> in;
        if (!parseSelectors(arg, in)) return false;
        Vec<Vec<Compound>> l;
        int mx = 0;
        for (auto &x : in) { l.push_back(x.c); mx = std::max(mx, x.spec); }
        if (n != "where") sel.spec += mx;
        if (n == "not") for (auto &x : l) c.nots.push_back(x);
        else { if (!c.iss.empty()) return false; c.iss = l; }
      } else {
        Compound::Q q;
        static const std::unordered_map<Str, Compound::P> m = {{"hover", Compound::HOVER}, {"active", Compound::ACTIVE}, {"focus", Compound::FOCUS}, {"focus-visible", Compound::FOCUSV}, {"focus-within", Compound::NEVER}, {"empty", Compound::EMPTY},
          {"disabled", Compound::DISABLED}, {"checked", Compound::CHECKED}, {"root", Compound::ROOT}};
        auto f = m.find(n);
        if (f != m.end()) q.p = f->second;
        else if (n == "first-child") { q.p = Compound::NTH; q.b = 1; }
        else if (n == "last-child") { q.p = Compound::NTHLAST; q.b = 1; }
        else if (n == "nth-child" || n == "nth-last-child") {
          q.p = n == "nth-child" ? Compound::NTH : Compound::NTHLAST;
          Str a;
          for (char x : arg) if (!isspace((unsigned char)x)) a += (char)tolower(x);
          if (a == "odd") { q.a = 2; q.b = 1; } else if (a == "even") { q.a = 2; q.b = 0; }
          else { size_t k = a.find('n'); if (k == Str::npos) q.b = atoi(a.c_str()); else { Str A = a.substr(0, k); q.a = A.empty() || A == "+" ? 1 : A == "-" ? -1 : atoi(A.c_str()); q.b = atoi(a.c_str() + k + 1); } }
        } else q.p = Compound::NEVER;
        c.ps.push_back(q);
        sel.spec += 100;
      }
    } else if (isalpha((unsigned char)ch) || ch == '_') { c.tag = page::intern(lower(ident())); sel.spec += 1; any = true; }
    else break;
  }
  return any;
}
bool parseSelectors(const Str &in, Vec<Selector> &out) {
  for (auto &p : splitTop(in, ',')) {
    Selector s;
    size_t i = 0;
    char comb = 0;
    while (i < p.size()) {
      bool sp = false;
      while (i < p.size() && isspace((unsigned char)p[i])) { sp = true; i++; }
      if (i >= p.size()) break;
      if (strchr(">+~", p[i])) { comb = p[i++]; continue; }
      if (sp && !comb && !s.c.empty()) comb = ' ';
      Compound c;
      c.comb = comb;
      comb = 0;
      if (!compound(p, i, c, s)) return false;
      s.c.push_back(c);
    }
    if (s.c.empty()) return false;
    out.push_back(s);
  }
  return !out.empty();
}
static void block(const Str &s, size_t a, size_t b, Sheet &o, int media) {
  size_t i = a;
  while (i < b) {
    while (i < b && isspace((unsigned char)s[i])) i++;
    if (i >= b) return;
    size_t j = i;
    char q = 0;
    while (j < b && (q || (s[j] != '{' && s[j] != ';'))) { if (q) { if (s[j] == q) q = 0; } else if (s[j] == '"' || s[j] == '\'') q = s[j]; j++; }
    if (j >= b) return;
    Str head = trim(s.substr(i, j - i));
    if (s[j] == ';') { i = j + 1; continue; }
    int d = 0;
    size_t e = j;
    q = 0;
    for (; e < b; e++) { char c = s[e]; if (q) { if (c == q) q = 0; } else if (c == '"' || c == '\'') q = c; else if (c == '{') d++; else if (c == '}' && --d == 0) break; }
    if (head[0] == '@') {
      if (head.compare(0, 6, "@media") == 0) {
        Str m = trim(head.substr(6));
        if (media >= 0) m = o.media[media] + " and " + m;
        o.media.push_back(m);
        block(s, j + 1, e, o, (int)o.media.size() - 1);
      } else if (head.compare(0, 9, "@supports") == 0) { if (head.find("backdrop") == Str::npos) block(s, j + 1, e, o, media); }
      else if (head.find("keyframes") != Str::npos) {
        Str n = trim(head.substr(head.find("keyframes") + 9));
        Vec<std::pair<float, Vec<Decl>>> fr;
        size_t k = j + 1;
        while (k < e) {
          size_t x = s.find('{', k);
          if (x == Str::npos || x >= e) break;
          size_t y = s.find('}', x);
          auto ds = parseDecls(s.substr(x + 1, y - x - 1));
          for (auto &w : splitTop(trim(s.substr(k, x - k)), ',')) fr.push_back({w == "from" ? 0 : w == "to" ? 1 : (float)atof(w.c_str()) / 100, ds});
          k = y + 1;
        }
        std::stable_sort(fr.begin(), fr.end(), [](auto &x, auto &y) { return x.first < y.first; });
        o.frames[n] = fr;
      }
    } else {
      Vec<Selector> sel;
      // one selector that isn't understood only drops itself here: the sheets have some for other browsers
      for (auto &one : splitTop(head, ',')) { Vec<Selector> t; if (parseSelectors(one, t)) for (auto &x : t) sel.push_back(x); }
      Rule r;
      r.d = parseDecls(s.substr(j + 1, e - j - 1));
      r.media = media;
      if (!sel.empty() && !r.d.empty()) { o.rules.push_back(r); for (auto &x : sel) o.sel.push_back({x, (int)o.rules.size() - 1}); }
    }
    i = e + 1;
  }
}
void parseSheet(const Str &css, Sheet &o) {
  Str s;
  s.reserve(css.size());
  for (size_t i = 0; i < css.size(); i++) {
    if (css[i] == '/' && i + 1 < css.size() && css[i + 1] == '*') { size_t e = css.find("*/", i + 2); if (e == Str::npos) break; i = e + 1; continue; }
    s += css[i];
  }
  block(s, 0, s.size(), o, -1);
}
bool mediaOk(const Str &q) {
  Cx c{nullptr, 16, 16};
  for (auto &alt : splitTop(lower(q), ',')) {
    bool ok = true;
    size_t i = 0;
    while (i < alt.size()) {
      size_t a = alt.find('(', i);
      Str word = trim(alt.substr(i, a == Str::npos ? Str::npos : a - i));
      if (word.find("print") != Str::npos) ok = false;
      if (a == Str::npos) break;
      int d = 0;
      size_t b = a;
      for (; b < alt.size(); b++) { if (alt[b] == '(') d++; if (alt[b] == ')' && --d == 0) break; }
      Str f = alt.substr(a + 1, b - a - 1);
      size_t k = f.find(':');
      Str n = trim(f.substr(0, k)), v = k == Str::npos ? "" : trim(f.substr(k + 1));
      bool t = false;
      float x = v.empty() ? 0 : numb(v, c);
      if (n == "max-width") t = page::vw <= x;
      else if (n == "min-width") t = page::vw >= x;
      else if (n == "max-height") t = page::vh <= x;
      else if (n == "min-height") t = page::vh >= x;
      else if (n == "orientation") t = (v == "landscape") == (page::vw >= page::vh);
      else if (n == "prefers-reduced-motion") t = v == "no-preference";
      else if (n == "hover" || n == "any-hover") t = phone::on ? v == "none" : v == "hover" || v.empty();
      else if (n == "pointer" || n == "any-pointer") t = phone::on ? v == "coarse" || v.empty() : v == "fine" || v.empty();
      else if (n == "prefers-color-scheme") t = v == "dark";
      if (word.size() >= 3 && word.compare(word.size() - 3, 3, "not") == 0) t = !t;
      ok = ok && t;
      i = b + 1;
    }
    if (ok) return true;
  }
  return false;
}
int propCount() { return (int)props().size(); }
