// 2D canvases, drawn by the graphics card: the HUD's overlay, the minimap, and the pictures the game paints for itself
#include "canvas2d.h"
#include <algorithm>
#include <cstring>
#include "css.h"
#include "js.h"
#include "nanovg.h"
#include "platform.h"

#define NANOVG_GL3_FAKE
#define glActiveTexture ::gl.ActiveTexture
#define glAttachShader ::gl.AttachShader
#define glBindAttribLocation ::gl.BindAttribLocation
#define glBindBuffer ::gl.BindBuffer
#define glBindBufferRange ::gl.BindBufferRange
#define glBindTexture ::gl.BindTexture
#define glBindVertexArray ::gl.BindVertexArray
#define glBlendFuncSeparate ::gl.BlendFuncSeparate
#define glBufferData ::gl.BufferData
#define glColorMask ::gl.ColorMask
#define glCompileShader ::gl.CompileShader
#define glCreateProgram ::gl.CreateProgram
#define glCreateShader ::gl.CreateShader
#define glCullFace ::gl.CullFace
#define glDeleteBuffers ::gl.DeleteBuffers
#define glDeleteProgram ::gl.DeleteProgram
#define glDeleteShader ::gl.DeleteShader
#define glDeleteTextures ::gl.DeleteTextures
#define glDeleteVertexArrays ::gl.DeleteVertexArrays
#define glDisable ::gl.Disable
#define glDisableVertexAttribArray ::gl.DisableVertexAttribArray
#define glDrawArrays ::gl.DrawArrays
#define glEnable ::gl.Enable
#define glEnableVertexAttribArray ::gl.EnableVertexAttribArray
#define glFinish ::gl.Finish
#define glFrontFace ::gl.FrontFace
#define glGenBuffers ::gl.GenBuffers
#define glGenTextures ::gl.GenTextures
#define glGenVertexArrays ::gl.GenVertexArrays
#define glGenerateMipmap ::gl.GenerateMipmap
#define glGetError ::gl.GetError
#define glGetIntegerv ::gl.GetIntegerv
#define glGetProgramInfoLog ::gl.GetProgramInfoLog
#define glGetProgramiv ::gl.GetProgramiv
#define glGetShaderInfoLog ::gl.GetShaderInfoLog
#define glGetShaderiv ::gl.GetShaderiv
#define glGetUniformBlockIndex ::gl.GetUniformBlockIndex
#define glGetUniformLocation ::gl.GetUniformLocation
#define glLinkProgram ::gl.LinkProgram
#define glPixelStorei ::gl.PixelStorei
#define glShaderSource ::gl.ShaderSource
#define glStencilFunc ::gl.StencilFunc
#define glStencilMask ::gl.StencilMask
#define glStencilOp ::gl.StencilOp
#define glStencilOpSeparate ::gl.StencilOpSeparate
#define glTexImage2D ::gl.TexImage2D
#define glTexParameteri ::gl.TexParameteri
#define glTexSubImage2D ::gl.TexSubImage2D
#define glUniform1i ::gl.Uniform1i
#define glUniform2fv ::gl.Uniform2fv
#define glUniform4fv ::gl.Uniform4fv
#define glUniformBlockBinding ::gl.UniformBlockBinding
#define glUseProgram ::gl.UseProgram
#define glVertexAttribPointer ::gl.VertexAttribPointer
#define X(n, v) static const unsigned GL_##n = (unsigned)(uint64_t)(v);
#include "gl_consts.inc"
#undef X
#define GL_TRUE 1
#define GL_FALSE 0
#define GL_UNPACK_ROW_LENGTH_ GL_UNPACK_ROW_LENGTH
#ifdef SF_GLES
#define NANOVG_GLES3 1
#define NANOVG_GLES3_IMPLEMENTATION
#define NANOVG_GL_IMPLEMENTATION
#else
#define NANOVG_GL3 1
#define NANOVG_GL3_IMPLEMENTATION
#define NANOVG_GL_IMPLEMENTATION
#endif
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wunused-variable"
#include "nanovg_gl.h"
#pragma GCC diagnostic pop
#ifdef SF_GLES
#define nvgCreateGL nvgCreateGLES3
#define nvgFromTex nvglCreateImageFromHandleGLES3
#else
#define nvgCreateGL nvgCreateGL3
#define nvgFromTex nvglCreateImageFromHandleGL3
#endif

static const float PI = 3.14159265f;
static NVGcontext *vg = nullptr;
namespace text { int nvgId(int f); }
NVGcontext *nvg() { return vg; }
void nvgStart() { app::useContext(0); vg = nvgCreateGL(NVG_ANTIALIAS); text::init(vg); }

// ---- somewhere to draw: a texture with a stencil
struct Target { GLuint fbo = 0, tex = 0, rb = 0; int w = 0, h = 0, img = 0; };
static void drop(Target &t) { if (t.img) nvgDeleteImage(vg, t.img); if (t.fbo) gl.DeleteFramebuffers(1, &t.fbo); if (t.rb) gl.DeleteRenderbuffers(1, &t.rb); if (t.tex) gl.DeleteTextures(1, &t.tex); t = Target(); }
static void make(Target &t, int w, int h, bool stencil = true) {
  if (t.fbo && t.w == w && t.h == h) return;
  drop(t);
  t.w = w; t.h = h;
  gl.GenTextures(1, &t.tex);
  gl.BindTexture(GL_TEXTURE_2D, t.tex);
  gl.TexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, nullptr);
  gl.TexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  gl.TexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  gl.TexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  gl.TexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  gl.GenFramebuffers(1, &t.fbo);
  gl.BindFramebuffer(GL_FRAMEBUFFER, t.fbo);
  gl.FramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, t.tex, 0);
  if (stencil) {
    gl.GenRenderbuffers(1, &t.rb);
    gl.BindRenderbuffer(GL_RENDERBUFFER, t.rb);
    gl.RenderbufferStorage(GL_RENDERBUFFER, GL_DEPTH24_STENCIL8, w, h);
    gl.FramebufferRenderbuffer(GL_FRAMEBUFFER, GL_DEPTH_STENCIL_ATTACHMENT, GL_RENDERBUFFER, t.rb);
  }
  gl.Viewport(0, 0, w, h);
  gl.ClearColor(0, 0, 0, 0);
  gl.ClearStencil(0);
  gl.Clear(GL_COLOR_BUFFER_BIT | GL_STENCIL_BUFFER_BIT);
  gl.BindTexture(GL_TEXTURE_2D, 0);
  t.img = nvgFromTex(vg, t.tex, w, h, NVG_IMAGE_FLIPY | NVG_IMAGE_PREMULTIPLIED | NVG_IMAGE_NODELETE);
}

// ---- the blur and colour filter
static GLuint fProg = 0, fVao = 0;
static GLint uDir, uCol, uSig, uTex, uLast;
static void filterPass(GLuint src, Target &dst, float dx, float dy, float sigma, bool last, const Style &s) {
  if (!fProg) {
    const char *head = app::es ? "#version 300 es\nprecision highp float;\n" : "#version 330 core\n";
    Str vs = Str(head) + "out vec2 uv; void main(){ uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }";
    Str fs = Str(head) + "in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 dir; uniform float sig; uniform vec4 c; uniform bool last;\n"
      "void main(){ vec4 v = texture(t, uv); if (sig > 0.05) { float w = 1.0; int n = int(min(24.0, ceil(sig * 2.5))); for (int i = 1; i <= n; i++) { float k = exp(-float(i * i) / (2.0 * sig * sig)); v += (texture(t, uv + dir * float(i)) + texture(t, uv - dir * float(i))) * k; w += 2.0 * k; } v /= w; }\n"
      "if (last) { vec3 q = v.rgb; float l = dot(q, vec3(0.213, 0.715, 0.072)); q = mix(vec3(l), q, c.x * (1.0 - c.z)); q *= c.y; q = (q - 0.5 * v.a) * c.w + 0.5 * v.a; v.rgb = clamp(q, 0.0, 1.0); } o = v; }";
    auto sh = [](GLenum k, const Str &src2) { GLuint x = gl.CreateShader(k); const char *p = src2.c_str(); gl.ShaderSource(x, 1, &p, nullptr); gl.CompileShader(x); char l[600] = ""; gl.GetShaderInfoLog(x, sizeof l, nullptr, l); GLint ok = 0; gl.GetShaderiv(x, GL_COMPILE_STATUS, &ok); if (!ok) app::log("filter: %s", l); return x; };
    fProg = gl.CreateProgram();
    gl.AttachShader(fProg, sh(GL_VERTEX_SHADER, vs)); gl.AttachShader(fProg, sh(GL_FRAGMENT_SHADER, fs));
    gl.LinkProgram(fProg);
    uDir = gl.GetUniformLocation(fProg, "dir"); uCol = gl.GetUniformLocation(fProg, "c"); uSig = gl.GetUniformLocation(fProg, "sig"); uTex = gl.GetUniformLocation(fProg, "t"); uLast = gl.GetUniformLocation(fProg, "last");
    gl.GenVertexArrays(1, &fVao);
  }
  gl.BindFramebuffer(GL_FRAMEBUFFER, dst.fbo);
  gl.Viewport(0, 0, dst.w, dst.h);
  gl.Disable(GL_BLEND); gl.Disable(GL_DEPTH_TEST); gl.Disable(GL_CULL_FACE); gl.Disable(GL_SCISSOR_TEST); gl.Disable(GL_STENCIL_TEST);
  gl.ColorMask(1, 1, 1, 1);
  gl.UseProgram(fProg);
  gl.BindVertexArray(fVao);
  gl.ActiveTexture(GL_TEXTURE0);
  gl.BindTexture(GL_TEXTURE_2D, src);
  gl.Uniform1i(uTex, 0); gl.Uniform2f(uDir, dx, dy); gl.Uniform1f(uSig, sigma); gl.Uniform1i(uLast, last); gl.Uniform4f(uCol, s.fsat, s.fbri, s.fgray, s.fcon);
  gl.DrawArrays(GL_TRIANGLES, 0, 3);
  gl.BindVertexArray(0);
  gl.UseProgram(0);
  gl.BindTexture(GL_TEXTURE_2D, 0);
}
static void filtered(GLuint src, int w, int h, float blur, const Style &s, Target &a, Target &b) {
  int k = blur > 3 ? 2 : 1;
  int W = std::max(1, w / k), H = std::max(1, h / k);
  make(b, W, H, false);
  if (blur > 0.05f) { make(a, W, H, false); filterPass(src, a, 1.f / W, 0, blur / k, false, s); filterPass(a.tex, b, 0, 1.f / H, blur / k, true, s); }
  else filterPass(src, b, 0, 0, 0, true, s);
}

// ---- a canvas
struct Pnt { char k; float x[6]; };  // M L C Z, already placed
struct Paint { bool grad = false; Color c{0, 0, 0, 1}; int g = 0; int pat = 0; };
struct St {
  Paint fill, stroke;
  float lw = 1, alpha = 1, miter = 10, sblur = 0, sx = 0, sy = 0, blur = 0, ls = 0;
  int cap = NVG_BUTT, join = NVG_MITER, op = NVG_SOURCE_OVER, align = 0, base = 0;
  Color shadow{0, 0, 0, 0};
  Style font;
  float t[6] = {1, 0, 0, 1, 0, 0};
  bool scis = false, smooth = true;
  float sc[4] = {0, 0, 0, 0};
  Vec<float> dash;
  float dashAt = 0;
  int layer = 0;  // how many round clips it's inside
};
struct Clip2 { Vec<Pnt> path; Target t; };
struct Canvas {
  int w = 300, h = 150;
  Target t;
  St s;
  Vec<St> stack;
  Vec<Pnt> path;
  Vec<std::unique_ptr<Clip2>> clips;
  bool ready = false;
};
struct Grad { bool radial; float a[6]; Vec<Stop> stops; };
static std::unordered_map<int, Canvas> all;
static Vec<Grad> grads;
static Canvas *drawingOn = nullptr;  // whose frame is running
static Target spareA, spareB, copyT;

static Canvas *get(int id) { auto i = all.find(id); return i == all.end() ? nullptr : &i->second; }
static Target &where(Canvas &c) { return c.clips.empty() ? c.t : c.clips.back()->t; }
static void bindTo(Target &t) { gl.BindFramebuffer(GL_FRAMEBUFFER, t.fbo); gl.Viewport(0, 0, t.w, t.h); }
// (another canvas may have been made or cleared since this one's drawing began: it goes back to its own picture)
void canvasFlush() { if (!drawingOn) return; app::useContext(0); bindTo(where(*drawingOn)); nvgEndFrame(vg); drawingOn = nullptr; }
static void ensure(Canvas &c) { if (!c.ready) { app::useContext(0); make(c.t, std::max(1, c.w), std::max(1, c.h)); c.ready = true; } }
static void begin(Canvas &c) {
  app::useContext(0);
  if (drawingOn == &c) return;
  canvasFlush();
  ensure(c);
  bindTo(where(c));
  nvgBeginFrame(vg, (float)c.w, (float)c.h, 1);
  drawingOn = &c;
}
static void apply(Canvas &c) {
  St &s = c.s;
  nvgReset(vg);
  if (s.scis) nvgScissor(vg, s.sc[0], s.sc[1], std::max(0.f, s.sc[2]), std::max(0.f, s.sc[3]));
  nvgGlobalAlpha(vg, s.alpha);
  nvgGlobalCompositeOperation(vg, s.op);
}
static float scaleOf(const float *t) { return (std::sqrt(t[0] * t[0] + t[1] * t[1]) + std::sqrt(t[2] * t[2] + t[3] * t[3])) / 2; }
static void replay(const Vec<Pnt> &p) { nvgBeginPath(vg); for (auto &q : p) switch (q.k) { case 'M': nvgMoveTo(vg, q.x[0], q.x[1]); break; case 'L': nvgLineTo(vg, q.x[0], q.x[1]); break; case 'C': nvgBezierTo(vg, q.x[0], q.x[1], q.x[2], q.x[3], q.x[4], q.x[5]); break; default: nvgClosePath(vg); } }
static NVGcolor nc(const Color &c) { return nvgRGBAf(c.r, c.g, c.b, c.a); }
static std::unordered_map<Str, int> gImgs;
static void setPaint(const Paint &p, const float *t, bool stroke) {
  if (p.pat) { if (Canvas *c = get(p.pat)) { ensure(*c); NVGpaint q = nvgImagePattern(vg, 0, 0, (float)c->w, (float)c->h, 0, c->t.img, 1); nvgTransformMultiply(q.xform, t); stroke ? nvgStrokePaint(vg, q) : nvgFillPaint(vg, q); return; } }
  if (!p.grad || p.g >= (int)grads.size() || grads[p.g].stops.empty()) { stroke ? nvgStrokeColor(vg, nc(p.c)) : nvgFillColor(vg, nc(p.c)); return; }
  Grad &g = grads[p.g];
  Vec<Stop> st = g.stops;
  std::stable_sort(st.begin(), st.end(), [](const Stop &a, const Stop &b) { return a.at.px < b.at.px; });
  NVGpaint q;
  auto clean = [&](Color a, Color b) { if (a.a == 0) a = {b.r, b.g, b.b, 0}; return a; };
  if (st.size() <= 2 && (!g.radial || (g.a[0] == g.a[3] && g.a[1] == g.a[4]))) {
    Stop A = st.front(), B = st.back();
    Color ca = clean(A.c, B.c), cb = clean(B.c, A.c);
    if (g.radial) { float r0 = g.a[2], r1 = g.a[5]; q = nvgRadialGradient(vg, g.a[3], g.a[4], r0 + (r1 - r0) * A.at.px, std::max(r0 + (r1 - r0) * B.at.px, r0 + 0.01f), nc(ca), nc(cb)); }
    else { float dx = g.a[2] - g.a[0], dy = g.a[3] - g.a[1]; q = nvgLinearGradient(vg, g.a[0] + dx * A.at.px, g.a[1] + dy * A.at.px, g.a[0] + dx * B.at.px, g.a[1] + dy * B.at.px, nc(ca), nc(cb)); }
  } else {
    float in = g.radial && g.a[5] > 0 ? g.a[2] / g.a[5] : 0;
    Str key = g.radial ? "R" : "L";
    char b[96];
    snprintf(b, sizeof b, "%.3f;", in); key += b;
    for (auto &x : st) { snprintf(b, sizeof b, "%.3f:%.3f,%.3f,%.3f,%.3f;", x.at.px, x.c.r, x.c.g, x.c.b, x.c.a); key += b; }
    auto it = gImgs.find(key);
    if (it == gImgs.end()) {
      if (gImgs.size() > 200) { for (auto &z : gImgs) nvgDeleteImage(vg, z.second); gImgs.clear(); }
      int W = g.radial ? 256 : 1024, H = g.radial ? 256 : 1;
      Vec<uint8_t> px((size_t)W * H * 4);
      for (int j = 0; j < H; j++) for (int i = 0; i < W; i++) {
        float u = g.radial ? std::sqrt((i + 0.5f - 128) * (i + 0.5f - 128) + (j + 0.5f - 128) * (j + 0.5f - 128)) / 127 : (i + 0.5f) / W;
        if (g.radial) u = in < 1 ? (u - in) / (1 - in) : 1;
        Color c = st[0].c;
        if (u >= st.back().at.px) c = st.back().c;
        else for (size_t k = 1; k < st.size(); k++) if (u <= st[k].at.px) { float d = st[k].at.px - st[k - 1].at.px, m = d > 0 ? std::max(0.f, (u - st[k - 1].at.px) / d) : 1; Color a = clean(st[k - 1].c, st[k].c), e = clean(st[k].c, st[k - 1].c); c = {a.r + (e.r - a.r) * m, a.g + (e.g - a.g) * m, a.b + (e.b - a.b) * m, a.a + (e.a - a.a) * m}; break; }
        uint8_t *o = &px[((size_t)j * W + i) * 4];
        o[0] = (uint8_t)(c.r * 255 + 0.5f); o[1] = (uint8_t)(c.g * 255 + 0.5f); o[2] = (uint8_t)(c.b * 255 + 0.5f); o[3] = (uint8_t)(c.a * 255 + 0.5f);
      }
      it = gImgs.emplace(key, nvgCreateImageRGBA(vg, W, H, 0, px.data())).first;
    }
    if (g.radial) q = nvgImagePattern(vg, g.a[3] - g.a[5] * 256 / 254, g.a[4] - g.a[5] * 256 / 254, 2 * g.a[5] * 256 / 254, 2 * g.a[5] * 256 / 254, 0, it->second, 1);
    else { float dx = g.a[2] - g.a[0], dy = g.a[3] - g.a[1], l = std::max(0.001f, std::sqrt(dx * dx + dy * dy)); dx /= l; dy /= l; q = nvgImagePattern(vg, g.a[0] + dy * 5000, g.a[1] - dx * 5000, l, 10000, std::atan2(dy, dx), it->second, 1); }
  }
  nvgTransformMultiply(q.xform, t);
  stroke ? nvgStrokePaint(vg, q) : nvgFillPaint(vg, q);
}
static void doFill(Canvas &c, const Vec<Pnt> &p) {
  begin(c);
  apply(c);
  St &s = c.s;
  if (s.shadow.a > 0 && (s.sblur > 0 || s.sx || s.sy)) { nvgSave(vg); nvgTranslate(vg, s.sx, s.sy); replay(p); int n = s.sblur > 0 ? 4 : 0; Color k = s.shadow; if (n) k.a *= 0.3f; nvgFillColor(vg, nc(k)); nvgFill(vg); nvgStrokeColor(vg, nc(Color{k.r, k.g, k.b, k.a * 0.4f})); for (int i = 1; i <= n; i++) { nvgStrokeWidth(vg, s.sblur * i / n); nvgStroke(vg); } nvgRestore(vg); }
  replay(p);
  setPaint(s.fill, s.t, false);
  nvgFill(vg);
}
static Vec<Pnt> dashed(const Vec<Pnt> &p, const Vec<float> &d, float at, float k) {
  Vec<Pnt> o;
  float x = 0, y = 0, sx = 0, sy = 0, tot = 0;
  for (float v : d) tot += v * k;
  if (tot <= 0.01f) return p;
  size_t i0 = 0;
  float left = 0;
  bool on = true;
  auto reset = [&]() { i0 = 0; on = true; float a = std::fmod(at * k, tot * 2); if (a < 0) a += tot * 2; left = d[0] * k; while (a >= left) { a -= left; i0 = (i0 + 1) % d.size(); on = !on; left = d[i0] * k; if (left <= 0) left = 0.0001f; } left -= a; };
  auto line = [&](float X, float Y) {
    float dx = X - x, dy = Y - y, L = std::sqrt(dx * dx + dy * dy), q = 0;
    if (L < 1e-4f) return;
    dx /= L; dy /= L;
    int guard = 0;
    while (q < L && guard++ < 5000) { float m = std::min(left, L - q); if (on) { if (o.empty() || o.back().k == 'Z' || std::fabs(o.back().x[0] - (x + dx * q)) > 0.01f || std::fabs(o.back().x[1] - (y + dy * q)) > 0.01f) o.push_back({'M', {x + dx * q, y + dy * q}}); o.push_back({'L', {x + dx * (q + m), y + dy * (q + m)}}); } q += m; left -= m; if (left <= 1e-4f) { i0 = (i0 + 1) % d.size(); on = !on; left = std::max(0.01f, d[i0] * k); } }
    x = X; y = Y;
  };
  for (auto &q : p) switch (q.k) {
    case 'M': x = sx = q.x[0]; y = sy = q.x[1]; reset(); break;
    case 'L': line(q.x[0], q.x[1]); break;
    case 'C': { float x0 = x, y0 = y; for (int i = 1; i <= 16; i++) { float t = i / 16.f, u = 1 - t; line(u * u * u * x0 + 3 * u * u * t * q.x[0] + 3 * u * t * t * q.x[2] + t * t * t * q.x[4], u * u * u * y0 + 3 * u * u * t * q.x[1] + 3 * u * t * t * q.x[3] + t * t * t * q.x[5]); } break; }
    default: line(sx, sy);
  }
  return o;
}
static void doStroke(Canvas &c, const Vec<Pnt> &p0) {
  begin(c);
  apply(c);
  St &s = c.s;
  float k = scaleOf(s.t);
  Vec<Pnt> d;
  if (!s.dash.empty()) d = dashed(p0, s.dash, s.dashAt, k);
  const Vec<Pnt> &p = s.dash.empty() ? p0 : d;
  if (p.empty()) return;
  nvgLineCap(vg, s.cap); nvgLineJoin(vg, s.join); nvgMiterLimit(vg, s.miter);
  if (s.shadow.a > 0 && s.sblur > 0) { nvgSave(vg); nvgTranslate(vg, s.sx, s.sy); replay(p); nvgStrokeColor(vg, nc(Color{s.shadow.r, s.shadow.g, s.shadow.b, s.shadow.a * 0.22f})); for (int i = 1; i <= 4; i++) { nvgStrokeWidth(vg, s.lw * k + s.sblur * i / 3); nvgStroke(vg); } nvgRestore(vg); }
  replay(p);
  nvgStrokeWidth(vg, s.lw * k);
  setPaint(s.stroke, s.t, true);
  nvgStroke(vg);
}
static void pt(const float *t, float x, float y, float &X, float &Y) { X = t[0] * x + t[2] * y + t[4]; Y = t[1] * x + t[3] * y + t[5]; }
static void add(Canvas &c, char k, std::initializer_list<float> v) { Pnt p{k, {0, 0, 0, 0, 0, 0}}; int i = 0; auto it = v.begin(); while (it != v.end()) { float x = *it++, y = *it++; pt(c.s.t, x, y, p.x[i], p.x[i + 1]); i += 2; } if (k == 'L' && c.path.empty()) p.k = 'M'; c.path.push_back(p); }
static void rectPath(const float *t, float x, float y, float w, float h, Vec<Pnt> &o) { float X, Y; const float q[4][2] = {{x, y}, {x + w, y}, {x + w, y + h}, {x, y + h}}; for (int i = 0; i < 4; i++) { pt(t, q[i][0], q[i][1], X, Y); o.push_back({i ? 'L' : 'M', {X, Y}}); } o.push_back({'Z', {}}); }
static void ellipse(Canvas &c, float x, float y, float rx, float ry, float rot, float a0, float a1, bool ccw) {
  float d = a1 - a0;
  if (!ccw) { if (d >= 2 * PI) d = 2 * PI; else { d = std::fmod(d, 2 * PI); if (d < 0) d += 2 * PI; } }
  else { if (-d >= 2 * PI) d = -2 * PI; else { d = std::fmod(d, 2 * PI); if (d > 0) d -= 2 * PI; } }
  int n = std::max(1, (int)std::ceil(std::fabs(d) / (PI / 2) - 0.001f));
  float st = d / n, k = 4 / 3.f * std::tan(st / 4), cr = std::cos(rot), sr = std::sin(rot), a = a0;
  auto P = [&](float ux, float uy, float &X, float &Y) { ux *= rx; uy *= ry; X = x + ux * cr - uy * sr; Y = y + ux * sr + uy * cr; };
  float X, Y;
  P(std::cos(a), std::sin(a), X, Y);
  add(c, c.path.empty() || c.path.back().k == 'Z' ? 'M' : 'L', {X, Y});
  if (d == 0) return;
  for (int i = 0; i < n; i++) { float b = a + st, x1, y1, x2, y2, x3, y3; P(std::cos(a) - k * std::sin(a), std::sin(a) + k * std::cos(a), x1, y1); P(std::cos(b) + k * std::sin(b), std::sin(b) - k * std::cos(b), x2, y2); P(std::cos(b), std::sin(b), x3, y3); add(c, 'C', {x1, y1, x2, y2, x3, y3}); a = b; }
}

// ---- what the game calls: (canvas, ...)
#define FN(name) static Ret name(void *, vm::Runtime &rt)
#define C2 Args a(rt); Canvas *cp = get(a.i(0)); if (!cp) return undef(); Canvas &c = *cp; St &s = c.s; (void)s
FN(cNew) { Args a(rt); int id = a.i(0); auto i = all.find(id); if (i != all.end()) return undef(); Canvas &c = all[id]; c.w = std::max(1, a.i(1, 300)); c.h = std::max(1, a.i(2, 150)); c.s.font.size = 10; return undef(); }
FN(cSize) { C2; if (drawingOn == &c) canvasFlush(); app::useContext(0); int w = std::max(1, a.i(1)), h = std::max(1, a.i(2)); for (auto &q : c.clips) drop(q->t); c.clips.clear(); if (w == c.w && h == c.h && c.ready) { bindTo(c.t); gl.Disable(GL_SCISSOR_TEST); gl.ColorMask(1, 1, 1, 1); gl.ClearColor(0, 0, 0, 0); gl.Clear(GL_COLOR_BUFFER_BIT | GL_STENCIL_BUFFER_BIT); } else { drop(c.t); c.ready = false; } c.w = w; c.h = h; c.s = St(); c.s.font.size = 10; c.stack.clear(); c.path.clear(); return undef(); }
FN(cFree) { Args a(rt); int id = a.i(0); Canvas *c = get(id); if (!c) return undef(); if (drawingOn == c) canvasFlush(); app::useContext(0); drop(c->t); for (auto &q : c->clips) drop(q->t); all.erase(id); return undef(); }
FN(cSave) { C2; c.stack.push_back(s); return undef(); }
FN(cRestore) {
  C2;
  if (c.stack.empty()) return undef();
  St to = c.stack.back();
  c.stack.pop_back();
  while ((int)c.clips.size() > to.layer) {  // what was drawn inside the shape goes onto what's under it
    if (drawingOn == &c) canvasFlush();
    auto q = std::move(c.clips.back());
    c.clips.pop_back();
    begin(c);
    nvgReset(vg);
    replay(q->path);
    nvgFillPaint(vg, nvgImagePattern(vg, 0, 0, (float)c.w, (float)c.h, 0, q->t.img, 1));
    nvgFill(vg);
    canvasFlush();
    drop(q->t);
  }
  s = to;
  return undef();
}
FN(cTransform) { C2; float t[6]; for (int i = 0; i < 6; i++) t[i] = a.f(i + 1); float r[6]; memcpy(r, t, sizeof r); nvgTransformMultiply(r, s.t); memcpy(s.t, r, sizeof r); return undef(); }
FN(cSetTransform) { C2; for (int i = 0; i < 6; i++) s.t[i] = a.f(i + 1, i == 0 || i == 3 ? 1.f : 0.f); return undef(); }
FN(cBegin) { C2; c.path.clear(); return undef(); }
FN(cMove) { C2; add(c, 'M', {a.f(1), a.f(2)}); return undef(); }
FN(cLine) { C2; add(c, 'L', {a.f(1), a.f(2)}); return undef(); }
FN(cBez) { C2; add(c, 'C', {a.f(1), a.f(2), a.f(3), a.f(4), a.f(5), a.f(6)}); return undef(); }
FN(cQuad) {
  C2;
  float x1, y1, x2, y2, x0, y0;
  pt(s.t, a.f(1), a.f(2), x1, y1); pt(s.t, a.f(3), a.f(4), x2, y2);
  if (c.path.empty()) { c.path.push_back({'M', {x1, y1}}); }
  Pnt &l = c.path.back();
  int k = l.k == 'C' ? 4 : 0;
  x0 = l.x[k]; y0 = l.x[k + 1];
  c.path.push_back({'C', {x0 + 2 / 3.f * (x1 - x0), y0 + 2 / 3.f * (y1 - y0), x2 + 2 / 3.f * (x1 - x2), y2 + 2 / 3.f * (y1 - y2), x2, y2}});
  return undef();
}
FN(cArc) { C2; ellipse(c, a.f(1), a.f(2), std::fabs(a.f(3)), std::fabs(a.f(3)), 0, a.f(4), a.f(5), a.b(6)); return undef(); }
FN(cEllipse) { C2; ellipse(c, a.f(1), a.f(2), std::fabs(a.f(3)), std::fabs(a.f(4)), a.f(5), a.f(6), a.f(7), a.b(8)); return undef(); }
FN(cRect) { C2; rectPath(s.t, a.f(1), a.f(2), a.f(3), a.f(4), c.path); return undef(); }
FN(cRound) { C2; float x = a.f(1), y = a.f(2), w = a.f(3), h = a.f(4), r = std::min(a.f(5), std::min(std::fabs(w), std::fabs(h)) / 2); add(c, 'M', {x + r, y}); add(c, 'L', {x + w - r, y}); ellipse(c, x + w - r, y + r, r, r, 0, -PI / 2, 0, false); ellipse(c, x + w - r, y + h - r, r, r, 0, 0, PI / 2, false); ellipse(c, x + r, y + h - r, r, r, 0, PI / 2, PI, false); ellipse(c, x + r, y + r, r, r, 0, PI, 1.5f * PI, false); c.path.push_back({'Z', {}}); return undef(); }
FN(cClose) { C2; if (!c.path.empty()) c.path.push_back({'Z', {}}); return undef(); }
FN(cFill) { C2; doFill(c, c.path); return undef(); }
FN(cStroke) { C2; doStroke(c, c.path); return undef(); }
FN(cFillRect) {
  C2;
  Vec<Pnt> p;
  float x = a.f(1), y = a.f(2), w = a.f(3), h = a.f(4);
  if (!s.fill.grad && !s.fill.pat && s.shadow.a == 0 && s.t[1] == 0 && s.t[2] == 0) {  // sharp edges on whole pixels
    begin(c); apply(c);
    float X, Y, X2, Y2;
    pt(s.t, x, y, X, Y); pt(s.t, x + w, y + h, X2, Y2);
    if (std::fabs(X - std::round(X)) < 0.01f && std::fabs(Y - std::round(Y)) < 0.01f && std::fabs(X2 - std::round(X2)) < 0.01f && std::fabs(Y2 - std::round(Y2)) < 0.01f) nvgShapeAntiAlias(vg, 0);
    nvgBeginPath(vg); nvgRect(vg, X, Y, X2 - X, Y2 - Y); nvgFillColor(vg, nc(s.fill.c)); nvgFill(vg);
    return undef();
  }
  rectPath(s.t, x, y, w, h, p);
  doFill(c, p);
  return undef();
}
FN(cStrokeRect) { C2; Vec<Pnt> p; rectPath(s.t, a.f(1), a.f(2), a.f(3), a.f(4), p); doStroke(c, p); return undef(); }
FN(cClear) {
  C2;
  float x = a.f(1), y = a.f(2), w = a.f(3), h = a.f(4), X, Y, X2, Y2;
  pt(s.t, x, y, X, Y); pt(s.t, x + w, y + h, X2, Y2);
  if (X <= 0.5f && Y <= 0.5f && X2 >= c.w - 0.5f && Y2 >= c.h - 0.5f && s.t[1] == 0 && !s.scis) {  // all of it: quicker
    if (drawingOn == &c) { nvgCancelFrame(vg); drawingOn = nullptr; }
    app::useContext(0);
    ensure(c);
    bindTo(where(c));
    gl.Disable(GL_SCISSOR_TEST); gl.ColorMask(1, 1, 1, 1); gl.StencilMask(0xffffffff);
    gl.ClearColor(0, 0, 0, 0);
    gl.Clear(GL_COLOR_BUFFER_BIT | GL_STENCIL_BUFFER_BIT);
    return undef();
  }
  begin(c); apply(c);
  nvgGlobalAlpha(vg, 1);
  nvgGlobalCompositeBlendFunc(vg, NVG_ZERO, NVG_ZERO);
  nvgShapeAntiAlias(vg, 0);
  Vec<Pnt> p;
  rectPath(s.t, x, y, w, h, p);
  replay(p);
  nvgFillColor(vg, nvgRGBA(0, 0, 0, 255));
  nvgFill(vg);
  return undef();
}
FN(cClip) {
  C2;
  auto &p = c.path;
  // a straight box only needs a scissor
  if (p.size() == 5 && p[4].k == 'Z' && p[0].k == 'M' && p[1].k == 'L' && p[2].k == 'L' && p[3].k == 'L') {
    float x0 = std::min(p[0].x[0], p[2].x[0]), y0 = std::min(p[0].x[1], p[2].x[1]), x1 = std::max(p[0].x[0], p[2].x[0]), y1 = std::max(p[0].x[1], p[2].x[1]);
    if (std::fabs(p[0].x[1] - p[1].x[1]) < 0.01f || std::fabs(p[0].x[0] - p[1].x[0]) < 0.01f) {
      if (s.scis) { x0 = std::max(x0, s.sc[0]); y0 = std::max(y0, s.sc[1]); x1 = std::min(x1, s.sc[0] + s.sc[2]); y1 = std::min(y1, s.sc[1] + s.sc[3]); }
      s.scis = true; s.sc[0] = x0; s.sc[1] = y0; s.sc[2] = x1 - x0; s.sc[3] = y1 - y0;
      return undef();
    }
  }
  if (p.empty()) return undef();
  if (drawingOn == &c) canvasFlush();
  app::useContext(0);
  auto q = std::make_unique<Clip2>();
  q->path = p;
  make(q->t, c.w, c.h);
  c.clips.push_back(std::move(q));
  s.layer = (int)c.clips.size();
  return undef();
}
static float baseShift(const Style &f, int b) { float A, D; text::metrics(text::face(f.font, f.weight), A, D); switch (b) { case 1: return (A - D) / 2 * f.size; case 2: return A * f.size; case 3: return -D * f.size; case 4: return A * f.size * 0.8f; default: return 0; } }
static float textW(const St &s, const Str &t) { return text::width(text::face(s.font.font, s.font.weight), s.font.size, s.ls, t.data(), t.data() + t.size()); }
static void words(Canvas &c, const Str &t, float x, float y, float maxW, bool stroke) {
  St &s = c.s;
  if (t.empty() || s.font.size <= 0) return;
  begin(c); apply(c);
  float w = textW(s, t), k = maxW > 0 && w > maxW ? maxW / w : 1;
  nvgTransform(vg, s.t[0], s.t[1], s.t[2], s.t[3], s.t[4], s.t[5]);
  nvgTranslate(vg, x, y + baseShift(s.font, s.base));
  if (k < 1) nvgScale(vg, k, 1);
  if (s.font.italic) nvgSkewX(vg, -0.2f);
  float ox = s.align == 1 ? -w / 2 : s.align == 2 ? -w : 0;
  nvgFontFaceId(vg, text::nvgId(text::face(s.font.font, s.font.weight)));
  nvgFontSize(vg, s.font.size);
  nvgTextLetterSpacing(vg, s.ls);
  nvgTextAlign(vg, NVG_ALIGN_LEFT | NVG_ALIGN_BASELINE);
  const char *b = t.data(), *e = b + t.size();
  float sk = std::max(0.01f, scaleOf(s.t));
  if (s.shadow.a > 0 && (s.sblur > 0 || s.sx || s.sy)) { nvgFontBlur(vg, std::min(18.f, s.sblur * 0.5f) / sk); nvgFillColor(vg, nc(s.shadow)); nvgText(vg, ox + s.sx / sk, s.sy / sk, b, e); nvgFontBlur(vg, 0); }
  if (stroke) {  // an outline: the word again on every side
    nvgFillColor(vg, nc(s.stroke.c));
    float r = s.lw / 2;
    int n = r > 2 ? 16 : 8;
    for (int i = 0; i < n; i++) nvgText(vg, ox + std::cos(i * 2 * PI / n) * r, std::sin(i * 2 * PI / n) * r, b, e);
    return;
  }
  Color fc = s.fill.c;
  if (s.fill.grad && s.fill.g < (int)grads.size() && !grads[s.fill.g].stops.empty()) fc = grads[s.fill.g].stops[grads[s.fill.g].stops.size() / 2].c;
  nvgFillColor(vg, nc(fc));
  nvgText(vg, ox, 0, b, e);
}
FN(cText) { C2; words(c, a.str(1), a.f(2), a.f(3), a.f(4), false); return undef(); }
FN(cTextStroke) { C2; words(c, a.str(1), a.f(2), a.f(3), a.f(4), true); return undef(); }
FN(cMeasure) { C2; return num(textW(s, a.str(1))); }
FN(cSet) {  // (canvas, what, value, ...)
  C2;
  int k = a.i(1);
  auto paint = [&](Paint &p) { if (a.isStr(2)) { Color q; if (parseColor(a.str(2), q)) { p.c = q; p.grad = false; p.pat = 0; } } else if (a.i(3) == 1) { p.grad = false; p.pat = a.i(2); } else { p.grad = true; p.pat = 0; p.g = a.i(2); } };
  switch (k) {
    case 0: paint(s.fill); break;
    case 1: paint(s.stroke); break;
    case 2: s.lw = a.f(2, 1); break;
    case 3: s.alpha = std::min(1.f, std::max(0.f, a.f(2, 1))); break;
    case 4: parseFont(a.str(2), s.font, 10); break;
    case 5: { Str v = a.str(2); s.align = v == "center" ? 1 : v == "right" || v == "end" ? 2 : 0; break; }
    case 6: { Str v = a.str(2); s.base = v == "middle" ? 1 : v == "top" ? 2 : v == "bottom" || v == "ideographic" ? 3 : v == "hanging" ? 4 : 0; break; }
    case 7: { Str v = a.str(2); s.cap = v == "round" ? NVG_ROUND : v == "square" ? NVG_SQUARE : NVG_BUTT; break; }
    case 8: { Str v = a.str(2); s.join = v == "round" ? NVG_ROUND : v == "bevel" ? NVG_BEVEL : NVG_MITER; break; }
    case 9: parseColor(a.str(2), s.shadow); break;
    case 10: s.sblur = a.f(2); break;
    case 11: s.sx = a.f(2); break;
    case 12: s.sy = a.f(2); break;
    case 13: { static const std::unordered_map<Str, int> m = {{"source-over", NVG_SOURCE_OVER}, {"source-in", NVG_SOURCE_IN}, {"source-out", NVG_SOURCE_OUT}, {"source-atop", NVG_ATOP}, {"destination-over", NVG_DESTINATION_OVER}, {"destination-in", NVG_DESTINATION_IN}, {"destination-out", NVG_DESTINATION_OUT}, {"destination-atop", NVG_DESTINATION_ATOP}, {"lighter", NVG_LIGHTER}, {"screen", NVG_LIGHTER}, {"copy", NVG_COPY}, {"xor", NVG_XOR}}; auto i = m.find(a.str(2)); s.op = i == m.end() ? NVG_SOURCE_OVER : i->second; break; }
    case 14: { Str v = a.str(2); size_t q = v.find("blur("); s.blur = q == Str::npos ? 0 : (float)atof(v.c_str() + q + 5); break; }
    case 15: s.miter = a.f(2, 10); break;
    case 16: s.dashAt = a.f(2); break;
    case 17: s.smooth = a.b(2); break;
    case 18: s.ls = (float)atof(a.str(2).c_str()); break;
  }
  return undef();
}
FN(cDash) { C2; s.dash.clear(); for (double d : a.nums(1)) s.dash.push_back((float)d); if (s.dash.size() & 1) { auto d = s.dash; s.dash.insert(s.dash.end(), d.begin(), d.end()); } float t = 0; for (float v : s.dash) t += v; if (t <= 0) s.dash.clear(); return undef(); }
FN(cGrad) { Args a(rt); Grad g; g.radial = a.b(0); for (int i = 0; i < 6; i++) g.a[i] = a.f(i + 1); static size_t next = 0; if (grads.size() < 4096) { grads.push_back(g); return num((double)grads.size() - 1); } next = (next + 1) % 4096; grads[next] = g; return num((double)next); }
FN(cStop) { Args a(rt); int i = a.i(0); if (i < 0 || i >= (int)grads.size()) return undef(); Stop s; s.at.px = std::min(1.f, std::max(0.f, a.f(1))); if (parseColor(a.str(2), s.c)) grads[i].stops.push_back(s); return undef(); }
static bool source(int id, Canvas *self, int &img, int &w, int &h) {
  if (GLCanvas *g = glCanvas(id)) { canvasFlush(); g->present(); app::useContext(0); static std::unordered_map<GLuint, int> m; auto i = m.find(g->tex); if (i == m.end()) i = m.emplace(g->tex, nvgFromTex(vg, g->tex, g->w, g->h, NVG_IMAGE_FLIPY | NVG_IMAGE_PREMULTIPLIED | NVG_IMAGE_NODELETE)).first; img = i->second; w = g->w; h = g->h; return true; }
  Canvas *c = get(id);
  if (!c) return false;
  if (drawingOn == c || c == self) canvasFlush();
  app::useContext(0);
  ensure(*c);
  w = c->w; h = c->h; img = c->t.img;
  if (c == self) { make(copyT, c->w, c->h, false); gl.BindFramebuffer(GL_READ_FRAMEBUFFER, c->t.fbo); gl.BindFramebuffer(GL_DRAW_FRAMEBUFFER, copyT.fbo); gl.Disable(GL_SCISSOR_TEST); gl.BlitFramebuffer(0, 0, w, h, 0, 0, w, h, GL_COLOR_BUFFER_BIT, GL_NEAREST); img = copyT.img; }
  return true;
}
// (canvas, from, sx, sy, sw, sh, x, y, w, h)
FN(cImage) {
  C2;
  int img, w, h;
  if (!source(a.i(1), &c, img, w, h)) return undef();
  float sx = a.f(2), sy = a.f(3), sw = a.f(4), sh = a.f(5), x = a.f(6), y = a.f(7), W = a.f(8), H = a.f(9);
  if (sw <= 0 || sh <= 0 || W == 0 || H == 0) return undef();
  if (s.blur > 0) { canvasFlush(); app::useContext(0); Canvas *f = get(a.i(1)); if (f) { filtered(f->t.tex, w, h, s.blur, Style(), spareA, spareB); img = spareB.img; } }
  begin(c); apply(c);
  nvgTransform(vg, s.t[0], s.t[1], s.t[2], s.t[3], s.t[4], s.t[5]);
  float kx = W / sw, ky = H / sh;
  nvgShapeAntiAlias(vg, s.t[1] != 0);
  nvgBeginPath(vg);
  nvgRect(vg, x, y, W, H);
  nvgFillPaint(vg, nvgImagePattern(vg, x - sx * kx, y - sy * ky, w * kx, h * ky, 0, img, 1));
  nvgFill(vg);
  if (s.blur > 0) canvasFlush();
  return undef();
}
bool canvasPixels(int id, int &w, int &h, std::vector<uint8_t> &out) {
  Canvas *c = get(id);
  if (!c) return false;
  if (drawingOn == c) canvasFlush();
  app::useContext(0);
  ensure(*c);
  w = c->w; h = c->h;
  std::vector<uint8_t> up((size_t)w * h * 4);
  out.resize(up.size());
  gl.BindFramebuffer(GL_FRAMEBUFFER, c->t.fbo);
  gl.PixelStorei(GL_PACK_ALIGNMENT, 4);
  gl.ReadPixels(0, 0, w, h, GL_RGBA, GL_UNSIGNED_BYTE, up.data());
  for (int y = 0; y < h; y++) {
    const uint8_t *s = &up[(size_t)(h - 1 - y) * w * 4];
    uint8_t *d = &out[(size_t)y * w * 4];
    for (int x = 0; x < w; x++, s += 4, d += 4) { unsigned al = s[3]; d[3] = (uint8_t)al; if (al == 255) { d[0] = s[0]; d[1] = s[1]; d[2] = s[2]; } else if (al) { for (int k = 0; k < 3; k++) d[k] = (uint8_t)std::min(255u, (s[k] * 255u + al / 2) / al); } else d[0] = d[1] = d[2] = 0; }
  }
  return true;
}
FN(cGet) {  // (canvas, x, y, w, h, into)
  C2;
  int x = a.i(1), y = a.i(2), w = a.i(3), h = a.i(4), W, H;
  Bytes b = a.bytes(5);
  if (!b || b.n < (size_t)w * h * 4) return undef();
  std::vector<uint8_t> px;
  canvasPixels(a.i(0), W, H, px);
  for (int j = 0; j < h; j++) { int Y = y + j; if (Y < 0 || Y >= H) continue; int x0 = std::max(0, -x), x1 = std::min(w, W - x); if (x1 > x0) memcpy(b.p + ((size_t)j * w + x0) * 4, &px[((size_t)Y * W + x + x0) * 4], (size_t)(x1 - x0) * 4); }
  return undef();
}
static void upload(Canvas &c, const uint8_t *p, int x, int y, int w, int h) {
  if (drawingOn == &c) canvasFlush();
  app::useContext(0);
  ensure(c);
  int x0 = std::max(0, -x), x1 = std::min(w, c.w - x), y0 = std::max(0, -y), y1 = std::min(h, c.h - y);
  if (x1 <= x0 || y1 <= y0) return;
  std::vector<uint8_t> o((size_t)(x1 - x0) * (y1 - y0) * 4);
  for (int j = y0; j < y1; j++) { const uint8_t *s = p + ((size_t)j * w + x0) * 4; uint8_t *d = &o[(size_t)(y1 - 1 - j) * (x1 - x0) * 4]; for (int i = x0; i < x1; i++, s += 4, d += 4) { unsigned al = s[3]; d[3] = (uint8_t)al; for (int k = 0; k < 3; k++) d[k] = al == 255 ? s[k] : (uint8_t)((s[k] * al + 127) / 255); } }
  gl.BindTexture(GL_TEXTURE_2D, where(c).tex);
  gl.PixelStorei(GL_UNPACK_ALIGNMENT, 4);
  gl.TexSubImage2D(GL_TEXTURE_2D, 0, x + x0, c.h - (y + y1), x1 - x0, y1 - y0, GL_RGBA, GL_UNSIGNED_BYTE, o.data());
  gl.BindTexture(GL_TEXTURE_2D, 0);
}
FN(cPut) { C2; Bytes b = a.bytes(1); int w = a.i(4), h = a.i(5); if (b && b.n >= (size_t)w * h * 4) upload(c, b.p, a.i(2), a.i(3), w, h); return undef(); }
void canvasUpload(int id, const uint8_t *p, int w, int h) { Canvas *c = get(id); if (c) upload(*c, p, 0, 0, w, h); }

// ---- for the page
struct Filt { Target a, b; float blur = 0; bool on = false; };
static std::unordered_map<int, Filt> filt;
static std::unordered_map<GLuint, std::pair<int, std::pair<int, int>>> glImgs;
static int glImage(GLCanvas *g) {
  auto i = glImgs.find(g->tex);
  if (i != glImgs.end() && i->second.second.first == g->w && i->second.second.second == g->h) return i->second.first;
  if (i != glImgs.end()) nvgDeleteImage(vg, i->second.first);
  gl.BindTexture(GL_TEXTURE_2D, g->tex);
  gl.TexParameteri(GL_TEXTURE_2D, 0x8E45, GL_ONE);  // the 3D picture is never see-through
  gl.BindTexture(GL_TEXTURE_2D, 0);
  int id = nvgFromTex(vg, g->tex, g->w, g->h, NVG_IMAGE_FLIPY | NVG_IMAGE_PREMULTIPLIED | NVG_IMAGE_NODELETE);
  glImgs[g->tex] = {id, {g->w, g->h}};
  return id;
}
int canvasImage(int id, const Style &s, int &w, int &h) {
  GLCanvas *g = glCanvas(id);
  bool f = s.fblur > 0.05f || s.fsat != 1 || s.fbri != 1 || s.fgray != 0 || s.fcon != 1;
  if (f) { auto i = filt.find(id); if (i != filt.end() && i->second.on) { w = i->second.b.w; h = i->second.b.h; return i->second.b.img; } }
  if (g) { w = g->w; h = g->h; return g->tex ? glImage(g) : 0; }
  Canvas *c = get(id);
  if (!c || !c->ready) return 0;
  w = c->w; h = c->h;
  return c->t.img;
}
void canvasFilters() {
  for (auto &q : filt) q.second.on = false;
  std::function<void(Node *)> go = [&](Node *n) {
    if (!n->tag || n->s.disp == D_NONE) return;
    if (n->tag == page::tagCanvas && n->canvas) {
      const Style &s = n->s;
      if (s.fblur > 0.05f || s.fsat != 1 || s.fbri != 1 || s.fgray != 0 || s.fcon != 1) {
        GLCanvas *g = glCanvas(n->canvas);
        Canvas *c = g ? nullptr : get(n->canvas);
        GLuint t = g ? g->tex : c && c->ready ? c->t.tex : 0;
        if (!t || n->w <= 0) return;
        if (g) glImage(g);
        int w = g ? g->w : c->w, h = g ? g->h : c->h;
        Filt &f = filt[n->canvas];
        filtered(t, w, h, s.fblur * w / n->w, s, f.a, f.b);
        f.on = true;
      }
    }
    for (Node *c : n->kids) go(c);
  };
  if (page::root) go(page::root);
}
namespace page { void forgetImages(); }
void canvasReset() {
  canvasFlush();
  app::useContext(0);
  for (auto &c : all) { drop(c.second.t); for (auto &q : c.second.clips) drop(q->t); }
  all.clear(); grads.clear();
  for (auto &f : filt) { drop(f.second.a); drop(f.second.b); }
  filt.clear();
  for (auto &g : glImgs) nvgDeleteImage(vg, g.second.first);
  glImgs.clear();
}
void canvasFree(int id) { Canvas *c = get(id); if (!c) return; if (drawingOn == c) canvasFlush(); app::useContext(0); drop(c->t); for (auto &q : c->clips) drop(q->t); all.erase(id); }

void installCanvas(vm::Runtime &rt) {
  Api n(rt, "__n");
#define A(f) n.fn(#f, f);
  A(cNew) A(cSize) A(cFree) A(cSave) A(cRestore) A(cTransform) A(cSetTransform) A(cBegin) A(cMove) A(cLine) A(cBez) A(cQuad) A(cArc) A(cEllipse) A(cRect) A(cRound) A(cClose) A(cFill) A(cStroke) A(cFillRect) A(cStrokeRect)
  A(cClear) A(cClip) A(cText) A(cTextStroke) A(cMeasure) A(cSet) A(cDash) A(cGrad) A(cStop) A(cImage) A(cGet) A(cPut)
#undef A
}
void canvasNew(int id, int w, int h) { Canvas *o = get(id); if (o) { if (drawingOn == o) canvasFlush(); app::useContext(0); drop(o->t); all.erase(id); } Canvas &c = all[id]; c.w = w; c.h = h; c.s.font.size = 10; }
