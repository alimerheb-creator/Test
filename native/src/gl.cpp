// WebGL 2 for the converted game, on the computer's own OpenGL.
#include <unordered_set>
#include <SDL.h>
#include <algorithm>
#include <set>
#include <unordered_map>
#include "js.h"
#include "platform.h"

GLTable gl;
static void(GLAPI_CALL *TexStorage2D)(GLenum, GLsizei, GLenum, GLsizei, GLsizei);
static void(GLAPI_CALL *TexStorage3D)(GLenum, GLsizei, GLenum, GLsizei, GLsizei, GLsizei);
static void(GLAPI_CALL *InvalidateFramebuffer)(GLenum, GLsizei, const GLenum *);
static std::set<std::string> exts;

bool loadGL() {
  bool ok = true;
#define F(R, N, P) gl.N = (decltype(gl.N))SDL_GL_GetProcAddress("gl" #N); if (!gl.N) { app::log("missing gl" #N); ok = std::string(#N) == "ColorMaski" ? ok : false; }
  GL_FUNCS(F)
#undef F
  TexStorage2D = (decltype(TexStorage2D))SDL_GL_GetProcAddress("glTexStorage2D");
  TexStorage3D = (decltype(TexStorage3D))SDL_GL_GetProcAddress("glTexStorage3D");
  InvalidateFramebuffer = (decltype(InvalidateFramebuffer))SDL_GL_GetProcAddress("glInvalidateFramebuffer");
  if (!ok) return false;
  GLint n = 0;
  gl.GetIntegerv(0x821D, &n);
  for (int i = 0; i < n; i++) exts.insert((const char *)gl.GetStringi(GLC::EXTENSIONS, i));
  return true;
}
bool hasExt(const char *n) { return exts.count(n) > 0; }

static std::map<int, GLCanvas> canvases;
static GLCanvas *cur = nullptr;  // whose functions were called last
static std::unordered_map<int, GLuint> vao0;

GLCanvas *glCanvas(int id) { auto i = canvases.find(id); return i == canvases.end() ? nullptr : &i->second; }
void glReset() { canvases.clear(); vao0.clear(); cur = nullptr; }

static inline GLCanvas &use(void *ctx) {
  int id = (int)(intptr_t)ctx;
  if (!cur || cur->ctx != id) {
    for (auto &c : canvases) if (c.second.ctx == id) cur = &c.second;
  }
  app::useContext(id);
  return *cur;
}

void GLCanvas::size(int nw, int nh) {
  nw = std::max(1, nw); nh = std::max(1, nh);
  if (nw == w && nh == h && fbo) return;
  w = nw; h = nh;
  app::useContext(ctx);
  GLint t = 0, rb = 0;
  gl.GetIntegerv(GLC::TEXTURE_BINDING_2D, &t);
  gl.GetIntegerv(GLC::RENDERBUFFER_BINDING, &rb);
  if (!fbo) { gl.GenFramebuffers(1, &fbo); gl.GenTextures(1, &tex); gl.GenRenderbuffers(1, &depth); if (samples) { gl.GenFramebuffers(1, &msfbo); gl.GenRenderbuffers(1, &mscol); } }
  gl.BindTexture(GLC::TEXTURE_2D, tex);
  gl.TexImage2D(GLC::TEXTURE_2D, 0, GLC::RGBA8, w, h, 0, GLC::RGBA, GLC::UNSIGNED_BYTE, nullptr);
  gl.TexParameteri(GLC::TEXTURE_2D, GLC::TEXTURE_MIN_FILTER, GLC::LINEAR);
  gl.TexParameteri(GLC::TEXTURE_2D, GLC::TEXTURE_MAG_FILTER, GLC::LINEAR);
  gl.TexParameteri(GLC::TEXTURE_2D, GLC::TEXTURE_WRAP_S, GLC::CLAMP_TO_EDGE);
  gl.TexParameteri(GLC::TEXTURE_2D, GLC::TEXTURE_WRAP_T, GLC::CLAMP_TO_EDGE);
  gl.BindRenderbuffer(GLC::RENDERBUFFER, depth);
  if (samples) gl.RenderbufferStorageMultisample(GLC::RENDERBUFFER, samples, GLC::DEPTH24_STENCIL8, w, h);
  else gl.RenderbufferStorage(GLC::RENDERBUFFER, GLC::DEPTH24_STENCIL8, w, h);
  gl.BindFramebuffer(GLC::FRAMEBUFFER, fbo);
  gl.FramebufferTexture2D(GLC::FRAMEBUFFER, GLC::COLOR_ATTACHMENT0, GLC::TEXTURE_2D, tex, 0);
  if (samples) {
    gl.BindFramebuffer(GLC::FRAMEBUFFER, msfbo);
    gl.BindRenderbuffer(GLC::RENDERBUFFER, mscol);
    gl.RenderbufferStorageMultisample(GLC::RENDERBUFFER, samples, GLC::RGBA8, w, h);
    gl.FramebufferRenderbuffer(GLC::FRAMEBUFFER, GLC::COLOR_ATTACHMENT0, GLC::RENDERBUFFER, mscol);
  }
  gl.FramebufferRenderbuffer(GLC::FRAMEBUFFER, GLC::DEPTH_STENCIL_ATTACHMENT, GLC::RENDERBUFFER, depth);
  GLfloat zero[4] = {0, 0, 0, 0};
  gl.ClearBufferfv(GLC::COLOR, 0, zero);
  gl.BindTexture(GLC::TEXTURE_2D, t);
  gl.BindRenderbuffer(GLC::RENDERBUFFER, rb);
  GLuint own = samples ? msfbo : fbo;
  gl.BindFramebuffer(GLC::DRAW_FRAMEBUFFER, drawFbo ? drawFbo : own);
  gl.BindFramebuffer(GLC::READ_FRAMEBUFFER, readFbo ? readFbo : own);
}

void GLCanvas::present() {
  if (!drawn || !fbo) return;
  drawn = false;
  app::useContext(ctx);
  if (samples) {
    bool sc = false;
    GLint on = 0;
    gl.GetIntegerv(GLC::SCISSOR_TEST, &on);
    sc = on != 0;
    if (sc) gl.Disable(GLC::SCISSOR_TEST);
    gl.BindFramebuffer(GLC::READ_FRAMEBUFFER, msfbo);
    gl.BindFramebuffer(GLC::DRAW_FRAMEBUFFER, fbo);
    gl.BlitFramebuffer(0, 0, w, h, 0, 0, w, h, GLC::COLOR_BUFFER_BIT, GLC::NEAREST);
    if (sc) gl.Enable(GLC::SCISSOR_TEST);
    gl.BindFramebuffer(GLC::DRAW_FRAMEBUFFER, drawFbo ? drawFbo : msfbo);
    gl.BindFramebuffer(GLC::READ_FRAMEBUFFER, readFbo ? readFbo : msfbo);
  }
  if (InvalidateFramebuffer && app::es) {
    GLenum e[2] = {GLC::DEPTH_ATTACHMENT, GLC::STENCIL_ATTACHMENT};
    GLuint own = samples ? msfbo : fbo;
    if (drawFbo) gl.BindFramebuffer(GLC::DRAW_FRAMEBUFFER, own);
    InvalidateFramebuffer(GLC::DRAW_FRAMEBUFFER, 2, e);
    if (drawFbo) gl.BindFramebuffer(GLC::DRAW_FRAMEBUFFER, drawFbo);
  }
  gl.Flush();
}
void glCanvasResize(int id, int w, int h) { if (auto *c = glCanvas(id)) c->size(w, h); }
void glPresentAll() { for (auto &c : canvases) c.second.present(); }

// ---- plain functions: numbers in, a number (or nothing) out
template <typename T> static inline T arg(Args &a, unsigned i) {
  if constexpr (std::is_pointer_v<T>) return (T)(intptr_t)a.i64(i);
  else if constexpr (std::is_floating_point_v<T>) return (T)a.num(i);
  else return (T)a.i64(i);
}
template <auto M> struct Bind;
template <typename R, typename... P, R(GLAPI_CALL *GLTable::*M)(P...)> struct Bind<M> {
  static Ret fn(void *ctx, vm::Runtime &rt) {
    use(ctx);
    Args a(rt);
    return go(a, std::index_sequence_for<P...>{});
  }
  template <size_t... I> static Ret go(Args &a, std::index_sequence<I...>) {
    if constexpr (std::is_void_v<R>) { (gl.*M)(arg<P>(a, I)...); return undef(); }
    else return num((double)(gl.*M)(arg<P>(a, I)...));
  }
};

#define FN(name) static Ret name(void *ctx, vm::Runtime &rt)
#define BEGIN GLCanvas &c = use(ctx); (void)c; Args a(rt); (void)a

#define DRAW(name) template <auto M> struct name
template <auto M> static Ret drawing(void *ctx, vm::Runtime &rt) {
  use(ctx).drawn = true;
  if (!app::timing) return Bind<M>::fn(ctx, rt);
  double t = app::now();
  Ret r = Bind<M>::fn(ctx, rt);
  app::drawMs += app::now() - t;
  return r;
}

// three.js tells objects apart by what it's given here. In a browser that's an object; here it's the driver's number,
// and drivers hand out a deleted one's number again, which three.js would take for the old object, still in place.
// So a number that comes round again is put aside, and the next one taken.
static GLuint fresh(void(GLAPI_CALL *gen)(GLsizei, GLuint *), std::unordered_set<GLuint> &had) {
  GLuint x = 0;
  do gen(1, &x); while (x && !had.insert(x).second);
  return x;
}
#define GEN(what, Gen, Del) \
  FN(create##what) { BEGIN; static std::unordered_set<GLuint> had; return num(fresh(gl.Gen, had)); } \
  FN(delete##what) { BEGIN; GLuint x = (GLuint)a.i64(0); if (x) gl.Del(1, &x); return undef(); }
GEN(Buffer, GenBuffers, DeleteBuffers)
GEN(Texture, GenTextures, DeleteTextures)
GEN(Renderbuffer, GenRenderbuffers, DeleteRenderbuffers)
GEN(VertexArray, GenVertexArrays, DeleteVertexArrays)
FN(createFramebuffer) { BEGIN; static std::unordered_set<GLuint> had; return num(fresh(gl.GenFramebuffers, had)); }
FN(deleteFramebuffer) {
  BEGIN;
  GLuint x = (GLuint)a.i64(0), own = c.samples ? c.msfbo : c.fbo;
  if (!x) return undef();
  gl.DeleteFramebuffers(1, &x);
  if (c.drawFbo == x) { c.drawFbo = 0; gl.BindFramebuffer(GLC::DRAW_FRAMEBUFFER, own); }
  if (c.readFbo == x) { c.readFbo = 0; gl.BindFramebuffer(GLC::READ_FRAMEBUFFER, own); }
  return undef();
}
FN(bindFramebuffer) {
  BEGIN;
  GLenum t = (GLenum)a.i64(0);
  GLuint x = (GLuint)a.i64(1), own = c.samples ? c.msfbo : c.fbo;
  if (t != GLC::READ_FRAMEBUFFER) c.drawFbo = x;
  if (t != GLC::DRAW_FRAMEBUFFER) c.readFbo = x;
  gl.BindFramebuffer(t, x ? x : own);
  return undef();
}
FN(bindVertexArray) {
  BEGIN;
  GLuint x = (GLuint)a.i64(0);
  gl.BindVertexArray(x ? x : vao0[c.ctx]);
  return undef();
}
FN(drawBuffers) {
  BEGIN;
  auto l = a.nums(0);
  GLenum e[16];
  int n = 0;
  for (double d : l) if (n < 16) e[n++] = (GLenum)d == GLC::BACK ? GLC::COLOR_ATTACHMENT0 : (GLenum)d;
  gl.DrawBuffers(n, e);
  return undef();
}
FN(readBuffer) { BEGIN; GLenum e = (GLenum)a.i64(0); gl.ReadBuffer(e == GLC::BACK ? GLC::COLOR_ATTACHMENT0 : e); return undef(); }
FN(nothing) { return undef(); }
FN(bufferData) {
  BEGIN;
  GLenum t = (GLenum)a.i64(0), u = (GLenum)a.i64(2);
  if (a.v(1).isNumber()) { gl.BufferData(t, (GLsizeiptr)a.i64(1), nullptr, u); return undef(); }
  Bytes b = a.bytes(1);
  size_t off = (size_t)a.i64(3) * b.elem, len = a.count() > 4 && a.i64(4) ? (size_t)a.i64(4) * b.elem : b.n - std::min(off, b.n);
  gl.BufferData(t, len, b.p ? b.p + off : nullptr, u);
  return undef();
}
FN(bufferSubData) {
  BEGIN;
  Bytes b = a.bytes(2);
  if (!b) return undef();
  size_t off = std::min((size_t)a.i64(3) * b.elem, b.n), len = a.count() > 4 && a.i64(4) ? (size_t)a.i64(4) * b.elem : b.n - off;
  gl.BufferSubData((GLenum)a.i64(0), (GLintptr)a.i64(1), std::min(len, b.n - off), b.p + off);
  return undef();
}
FN(getBufferSubData) {
  BEGIN;
  Bytes b = a.bytes(2);
  if (!b) return undef();
  GLenum t = (GLenum)a.i64(0);
  if (void *p = gl.MapBufferRange(t, (GLintptr)a.i64(1), b.n, 1)) { memcpy(b.p, p, b.n); gl.UnmapBuffer(t); }
  return undef();
}
FN(getAttribLocation) { BEGIN; return num(gl.GetAttribLocation((GLuint)a.i64(0), a.str(1).c_str())); }
FN(bindAttribLocation) { BEGIN; gl.BindAttribLocation((GLuint)a.i64(0), (GLuint)a.i64(1), a.str(2).c_str()); return undef(); }
FN(getUniformBlockIndex) { BEGIN; return num(gl.GetUniformBlockIndex((GLuint)a.i64(0), a.str(1).c_str())); }
FN(getUniformLocation) { BEGIN; GLint l = gl.GetUniformLocation((GLuint)a.i64(0), a.str(1).c_str()); return l < 0 ? nul() : num(l); }
FN(activeInfo) {  // what: 0 a uniform, 1 an attribute; gives "size type name"
  BEGIN;
  char nm[512] = "";
  GLint s = 0;
  GLenum t = 0;
  (a.i(2) ? gl.GetActiveAttrib : gl.GetActiveUniform)((GLuint)a.i64(0), (GLuint)a.i64(1), sizeof nm, nullptr, &s, &t, nm);
  return str(rt, std::to_string(s) + " " + std::to_string(t) + " " + nm);
}

// The shaders are written for OpenGL ES; desktop OpenGL takes the same language under another name
static std::string desktopShader(std::string s) {
  size_t v = s.find("#version 300 es");
  if (v != std::string::npos) s.replace(v, 15, "#version 330 core");
  std::string o;
  o.reserve(s.size());
  for (size_t i = 0; i < s.size();) {
    if (isalpha((unsigned char)s[i]) || s[i] == '_') {
      size_t j = i;
      while (j < s.size() && (isalnum((unsigned char)s[j]) || s[j] == '_')) j++;
      std::string w = s.substr(i, j - i);
      if (w == "precision" && s.find(';', j) != std::string::npos && (i == 0 || s[i - 1] != '#')) { i = s.find(';', j) + 1; continue; }
      if (w != "highp" && w != "mediump" && w != "lowp") o += w;
      i = j;
    } else o += s[i++];
  }
  return o;
}
FN(shaderSource) {
  BEGIN;
  std::string s = a.str(1);
  if (!app::es) s = desktopShader(s);
  const char *p = s.c_str();
  gl.ShaderSource((GLuint)a.i64(0), 1, &p, nullptr);
  return undef();
}
FN(getShaderInfoLog) { BEGIN; char l[4096] = ""; gl.GetShaderInfoLog((GLuint)a.i64(0), sizeof l, nullptr, l); return str(rt, l); }
FN(getProgramInfoLog) { BEGIN; char l[4096] = ""; gl.GetProgramInfoLog((GLuint)a.i64(0), sizeof l, nullptr, l); return str(rt, l); }
FN(getShaderParameter) { BEGIN; GLint v = 0; GLenum e = (GLenum)a.i64(1); gl.GetShaderiv((GLuint)a.i64(0), e, &v); return e == GLC::COMPILE_STATUS || e == GLC::DELETE_STATUS ? truth(v) : num(v); }
FN(getProgramParameter) {
  BEGIN;
  GLint v = 0;
  GLenum e = (GLenum)a.i64(1);
  if (e == 0x91B1) return truth(true);
  gl.GetProgramiv((GLuint)a.i64(0), e, &v);
  return e == GLC::LINK_STATUS || e == GLC::VALIDATE_STATUS || e == GLC::DELETE_STATUS ? truth(v) : num(v);
}
FN(param) {
  BEGIN;
  GLenum e = (GLenum)a.i64(0);
  if (e == GLC::VERSION) return str(rt, "WebGL 2.0");
  if (e == GLC::SHADING_LANGUAGE_VERSION) return str(rt, "WebGL GLSL ES 3.00");
  if (e == GLC::RENDERER || e == GLC::VENDOR || e == 0x9245 || e == 0x9246) {
    const GLubyte *s = gl.GetString(e == 0x9245 ? GLC::VENDOR : e == 0x9246 ? GLC::RENDERER : e);
    return str(rt, s ? (const char *)s : "");
  }
  if (e == GLC::DRAW_FRAMEBUFFER_BINDING) return c.drawFbo ? num(c.drawFbo) : nul();
  if (e == GLC::READ_FRAMEBUFFER_BINDING) return c.readFbo ? num(c.readFbo) : nul();
  if (e == 0x84FF) { GLfloat f = 0; gl.GetFloatv(e, &f); return num(f); }
  GLint v[4] = {0, 0, 0, 0};
  if (e == GLC::MAX_VERTEX_UNIFORM_VECTORS || e == GLC::MAX_FRAGMENT_UNIFORM_VECTORS || e == GLC::MAX_VARYING_VECTORS) {
    if (app::es) { gl.GetIntegerv(e, v); return num(v[0]); }
    gl.GetIntegerv(e == GLC::MAX_VERTEX_UNIFORM_VECTORS ? 0x8B4A : e == GLC::MAX_FRAGMENT_UNIFORM_VECTORS ? 0x8B49 : 0x8B4B, v);
    return num(std::min(v[0] / 4, e == GLC::MAX_VARYING_VECTORS ? 32 : 4096));
  }
  gl.GetIntegerv(e, v);
  if (e == GLC::VIEWPORT || e == GLC::SCISSOR_BOX) return num(v[a.i(1)]);
  return num(v[0]);
}
FN(es) { BEGIN; return truth(app::es); }
// (what a phone needn't write back to memory at the end of a pass)
FN(invalidateFramebuffer) {
  BEGIN;
  if (!app::es || !InvalidateFramebuffer) return undef();
  auto l = a.nums(1);
  GLenum e[16];
  int n = 0;
  for (double d : l) if (n < 16) e[n++] = (GLenum)d == 0x1800 ? GLC::COLOR_ATTACHMENT0 : (GLenum)d == 0x1801 ? GLC::DEPTH_ATTACHMENT : (GLenum)d == 0x1802 ? GLC::STENCIL_ATTACHMENT : (GLenum)d;
  InvalidateFramebuffer((GLenum)a.i64(0), n, e);
  return undef();
}
FN(hasExtension) { BEGIN; return truth(hasExt(a.str(0).c_str())); }

#define UNI(name, G, T, K) FN(name) { BEGIN; if (a.none(0)) return undef(); Bytes b = a.bytes(1); \
  if (b) { gl.G((GLint)a.i64(0), (GLsizei)(b.n / (sizeof(T) * K)), (const T *)b.p); return undef(); } \
  auto l = a.nums(1); std::vector<T> t(l.begin(), l.end()); gl.G((GLint)a.i64(0), (GLsizei)(t.size() / K), t.data()); return undef(); }
UNI(uniform1fv, Uniform1fv, GLfloat, 1) UNI(uniform2fv, Uniform2fv, GLfloat, 2) UNI(uniform3fv, Uniform3fv, GLfloat, 3) UNI(uniform4fv, Uniform4fv, GLfloat, 4)
UNI(uniform1iv, Uniform1iv, GLint, 1) UNI(uniform2iv, Uniform2iv, GLint, 2) UNI(uniform3iv, Uniform3iv, GLint, 3) UNI(uniform4iv, Uniform4iv, GLint, 4)
#define MAT(name, G, K) FN(name) { BEGIN; if (a.none(0)) return undef(); Bytes b = a.bytes(2); \
  if (b) { gl.G((GLint)a.i64(0), (GLsizei)(b.n / (4 * K)), a.b(1), (const GLfloat *)b.p); return undef(); } \
  auto l = a.nums(2); std::vector<GLfloat> t(l.begin(), l.end()); gl.G((GLint)a.i64(0), (GLsizei)(t.size() / K), a.b(1), t.data()); return undef(); }
MAT(uniformMatrix2fv, UniformMatrix2fv, 4) MAT(uniformMatrix3fv, UniformMatrix3fv, 9) MAT(uniformMatrix4fv, UniformMatrix4fv, 16)
#define VATT(name, K, CALL) FN(name) { BEGIN; GLfloat f[4] = {0, 0, 0, 1}; Bytes b = a.bytes(1); if (b) memcpy(f, b.p, std::min<size_t>(b.n, 4 * K)); \
  else { auto l = a.nums(1); for (size_t i = 0; i < l.size() && i < K; i++) f[i] = (GLfloat)l[i]; } GLuint k = (GLuint)a.i64(0); CALL; return undef(); }
VATT(vertexAttrib1fv, 1, gl.VertexAttrib1f(k, f[0])) VATT(vertexAttrib2fv, 2, gl.VertexAttrib2f(k, f[0], f[1]))
VATT(vertexAttrib3fv, 3, gl.VertexAttrib3f(k, f[0], f[1], f[2])) VATT(vertexAttrib4fv, 4, gl.VertexAttrib4f(k, f[0], f[1], f[2], f[3]))
#define CLR(name, G, T) FN(name) { BEGIN; Bytes b = a.bytes(2); T t[4] = {0, 0, 0, 0}; if (b) memcpy(t, b.p, std::min<size_t>(b.n, 16)); \
  else { auto l = a.nums(2); for (size_t i = 0; i < l.size() && i < 4; i++) t[i] = (T)l[i]; } gl.G((GLenum)a.i64(0), (GLint)a.i64(1), t); c.drawn = true; return undef(); }
CLR(clearBufferiv, ClearBufferiv, GLint) CLR(clearBufferuiv, ClearBufferuiv, GLuint) CLR(clearBufferfv, ClearBufferfv, GLfloat)

// ---- pictures
FN(pixelStorei) {
  BEGIN;
  GLenum e = (GLenum)a.i64(0);
  if (e == GLC::UNPACK_FLIP_Y_WEBGL) c.flipY = a.b(1);
  else if (e == GLC::UNPACK_PREMULTIPLY_ALPHA_WEBGL) c.premul = a.b(1);
  else if (e != GLC::UNPACK_COLORSPACE_CONVERSION_WEBGL) gl.PixelStorei(e, a.i(1));
  return undef();
}
static int pixelBytes(GLenum f, GLenum t) {
  int n = f == GLC::RGBA || f == GLC::RGBA_INTEGER ? 4 : f == GLC::RGB || f == GLC::RGB_INTEGER ? 3 : f == GLC::RG || f == GLC::RG_INTEGER || f == GLC::LUMINANCE_ALPHA ? 2 : 1;
  switch (t) {
    case GLC::UNSIGNED_BYTE: case GLC::BYTE: return n;
    case GLC::HALF_FLOAT: case GLC::UNSIGNED_SHORT: case GLC::SHORT: return n * 2;
    case GLC::UNSIGNED_SHORT_5_6_5: case GLC::UNSIGNED_SHORT_4_4_4_4: case GLC::UNSIGNED_SHORT_5_5_5_1: return 2;
    case GLC::UNSIGNED_INT_24_8: case GLC::UNSIGNED_INT_2_10_10_10_REV: case GLC::UNSIGNED_INT_10F_11F_11F_REV: case GLC::UNSIGNED_INT_5_9_9_9_REV: return 4;
    default: return n * 4;
  }
}
static std::vector<uint8_t> flipBuf;
static const uint8_t *prepared(GLCanvas &c, const uint8_t *p, size_t n, int w, int h, GLenum f, GLenum t, bool flip) {
  if (!p || (!flip && !c.premul)) return p;
  GLint al = 4;
  gl.GetIntegerv(GLC::UNPACK_ALIGNMENT, &al);
  size_t row = ((size_t)w * pixelBytes(f, t) + al - 1) / al * al;
  if (row * (h - 1) + (size_t)w * pixelBytes(f, t) > n) return p;
  flipBuf.assign(row * h, 0);
  for (int y = 0; y < h; y++) memcpy(&flipBuf[row * (flip ? h - 1 - y : y)], p + row * y, std::min(row, n - row * y));
  if (c.premul && f == GLC::RGBA && t == GLC::UNSIGNED_BYTE)
    for (size_t i = 0; i + 3 < flipBuf.size(); i += 4) for (int k = 0; k < 3; k++) flipBuf[i + k] = (uint8_t)(flipBuf[i + k] * flipBuf[i + 3] / 255);
  return flipBuf.data();
}
// (target, level, internal format, w, h, border, format, type, pixels or null, offset in the array)
// A browser hands out new buffers and pictures already cleaned (depth all the way back, everything else 0), and
// three.js counts on it: it makes its light map without clearing first. Drivers give whatever was in the memory.
static void clean(GLCanvas &c, GLenum fmt, bool picture, GLenum face) {
  bool depth = false, sten = false;
  switch (fmt) {
    case GLC::DEPTH_COMPONENT: case GLC::DEPTH_COMPONENT16: case GLC::DEPTH_COMPONENT24: case GLC::DEPTH_COMPONENT32F: depth = true; break;
    case GLC::DEPTH_STENCIL: case GLC::DEPTH24_STENCIL8: case GLC::DEPTH32F_STENCIL8: depth = sten = true; break;
    case GLC::STENCIL_INDEX8: sten = true; break;
    default: break;
  }
  GLint name = 0, sc = 0, dm = 0, sm = 0, cm[4] = {1, 1, 1, 1};
  gl.GetIntegerv(!picture ? GLC::RENDERBUFFER_BINDING : face == GLC::TEXTURE_2D ? GLC::TEXTURE_BINDING_2D : GLC::TEXTURE_BINDING_CUBE_MAP, &name);
  if (!name) return;
  gl.GetIntegerv(GLC::SCISSOR_TEST, &sc); gl.GetIntegerv(GLC::DEPTH_WRITEMASK, &dm); gl.GetIntegerv(GLC::STENCIL_WRITEMASK, &sm); gl.GetIntegerv(GLC::COLOR_WRITEMASK, cm);
  GLuint f = 0;
  gl.GenFramebuffers(1, &f);
  gl.BindFramebuffer(GLC::DRAW_FRAMEBUFFER, f);
  GLenum at = depth && sten ? GLC::DEPTH_STENCIL_ATTACHMENT : depth ? GLC::DEPTH_ATTACHMENT : sten ? GLC::STENCIL_ATTACHMENT : GLC::COLOR_ATTACHMENT0;
  if (picture) gl.FramebufferTexture2D(GLC::DRAW_FRAMEBUFFER, at, face, (GLuint)name, 0); else gl.FramebufferRenderbuffer(GLC::DRAW_FRAMEBUFFER, at, GLC::RENDERBUFFER, (GLuint)name);
  GLenum none = GLC::NONE;
  if (depth || sten) gl.DrawBuffers(1, &none);
  if (gl.CheckFramebufferStatus(GLC::DRAW_FRAMEBUFFER) == GLC::FRAMEBUFFER_COMPLETE) {
    static const GLfloat one = 1, zero[4] = {0, 0, 0, 0};
    static const GLint nil = 0;
    if (sc) gl.Disable(GLC::SCISSOR_TEST);
    gl.DepthMask(1); gl.StencilMask(~0u); gl.ColorMask(1, 1, 1, 1);
    if (depth) gl.ClearBufferfv(GLC::DEPTH, 0, &one);
    if (sten) gl.ClearBufferiv(GLC::STENCIL, 0, &nil);
    if (!depth && !sten) gl.ClearBufferfv(GLC::COLOR, 0, zero);
    gl.DepthMask((GLboolean)dm); gl.StencilMask((GLuint)sm); gl.ColorMask((GLboolean)cm[0], (GLboolean)cm[1], (GLboolean)cm[2], (GLboolean)cm[3]);
    if (sc) gl.Enable(GLC::SCISSOR_TEST);
  }
  gl.BindFramebuffer(GLC::DRAW_FRAMEBUFFER, c.drawFbo ? c.drawFbo : c.samples ? c.msfbo : c.fbo);
  gl.DeleteFramebuffers(1, &f);
}
static bool whole(GLenum f) { return f == GLC::RED_INTEGER || f == GLC::RG_INTEGER || f == GLC::RGB_INTEGER || f == GLC::RGBA_INTEGER; }  // (cleared with other calls: left alone)
FN(renderbufferStorage) { BEGIN; GLenum f = (GLenum)a.i64(1); gl.RenderbufferStorage((GLenum)a.i64(0), f, a.i(2), a.i(3)); clean(c, f, false, 0); return undef(); }
FN(renderbufferStorageMultisample) { BEGIN; GLenum f = (GLenum)a.i64(2); gl.RenderbufferStorageMultisample((GLenum)a.i64(0), a.i(1), f, a.i(3), a.i(4)); clean(c, f, false, 0); return undef(); }
FN(texImage2D) {
  BEGIN;
  Bytes b = a.bytes(8);
  size_t off = std::min((size_t)a.i64(9) * b.elem, b.n);
  int w = a.i(3), h = a.i(4);
  GLenum f = (GLenum)a.i64(6), t = (GLenum)a.i64(7);
  const uint8_t *p = b ? prepared(c, b.p + off, b.n - off, w, h, f, t, c.flipY) : nullptr;
  gl.TexImage2D((GLenum)a.i64(0), a.i(1), a.i(2), w, h, 0, f, t, p);
  if (!p && !a.i(1) && w > 0 && h > 0 && !whole(f)) clean(c, f, true, (GLenum)a.i64(0));
  return undef();
}
FN(texSubImage2D) {
  BEGIN;
  Bytes b = a.bytes(8);
  if (!b) return undef();
  size_t off = std::min((size_t)a.i64(9) * b.elem, b.n);
  int w = a.i(4), h = a.i(5);
  GLenum f = (GLenum)a.i64(6), t = (GLenum)a.i64(7);
  gl.TexSubImage2D((GLenum)a.i64(0), a.i(1), a.i(2), a.i(3), w, h, f, t, prepared(c, b.p + off, b.n - off, w, h, f, t, c.flipY));
  return undef();
}
// (target, level, internal format, or -1 to write into the picture there is, x, y, canvas)
FN(texCanvas) {
  BEGIN;
  int w = 0, h = 0;
  std::vector<uint8_t> px;
  if (auto *g = glCanvas(a.i(5))) {
    int id = c.ctx;
    g->present();
    app::useContext(g->ctx);
    w = g->w; h = g->h;
    px.resize((size_t)w * h * 4);
    std::vector<uint8_t> up(px.size());
    gl.BindFramebuffer(GLC::READ_FRAMEBUFFER, g->fbo);
    gl.ReadPixels(0, 0, w, h, GLC::RGBA, GLC::UNSIGNED_BYTE, up.data());
    for (int y = 0; y < h; y++) memcpy(&px[(size_t)w * 4 * y], &up[(size_t)w * 4 * (h - 1 - y)], (size_t)w * 4);
    app::useContext(id);
  } else if (!canvasPixels(a.i(5), w, h, px)) return undef();
  app::useContext(c.ctx);
  GLint al = 4, buf = 0;
  gl.GetIntegerv(GLC::UNPACK_ALIGNMENT, &al);
  gl.GetIntegerv(GLC::PIXEL_UNPACK_BUFFER_BINDING, &buf);
  (void)buf;
  gl.PixelStorei(GLC::UNPACK_ALIGNMENT, 4);
  const uint8_t *p = prepared(c, px.data(), px.size(), w, h, GLC::RGBA, GLC::UNSIGNED_BYTE, c.flipY);
  GLenum tg = (GLenum)a.i64(0);
  if (a.i(2) >= 0) gl.TexImage2D(tg, a.i(1), a.i(2), w, h, 0, GLC::RGBA, GLC::UNSIGNED_BYTE, p);
  else gl.TexSubImage2D(tg, a.i(1), a.i(3), a.i(4), w, h, GLC::RGBA, GLC::UNSIGNED_BYTE, p);
  gl.PixelStorei(GLC::UNPACK_ALIGNMENT, al);
  return undef();
}
FN(texImage3D) { BEGIN; Bytes b = a.bytes(9); gl.TexImage3D((GLenum)a.i64(0), a.i(1), a.i(2), a.i(3), a.i(4), a.i(5), 0, (GLenum)a.i64(7), (GLenum)a.i64(8), b.p); return undef(); }
FN(texSubImage3D) { BEGIN; Bytes b = a.bytes(10); if (b) gl.TexSubImage3D((GLenum)a.i64(0), a.i(1), a.i(2), a.i(3), a.i(4), a.i(5), a.i(6), a.i(7), (GLenum)a.i64(8), (GLenum)a.i64(9), b.p); return undef(); }
FN(compressedTexImage2D) { BEGIN; Bytes b = a.bytes(6); gl.CompressedTexImage2D((GLenum)a.i64(0), a.i(1), (GLenum)a.i64(2), a.i(3), a.i(4), 0, (GLsizei)b.n, b.p); return undef(); }
FN(compressedTexSubImage2D) { BEGIN; Bytes b = a.bytes(7); if (b) gl.CompressedTexSubImage2D((GLenum)a.i64(0), a.i(1), a.i(2), a.i(3), a.i(4), a.i(5), (GLenum)a.i64(6), (GLsizei)b.n, b.p); return undef(); }
static void plainFormat(GLenum i, GLenum &f, GLenum &t) {
  f = GLC::RGBA; t = GLC::UNSIGNED_BYTE;
  switch (i) {
    case GLC::R8: f = GLC::RED; break;
    case GLC::RG8: f = GLC::RG; break;
    case GLC::RGB8: case GLC::SRGB8: f = GLC::RGB; break;
    case GLC::R16F: case GLC::R32F: f = GLC::RED; t = GLC::FLOAT; break;
    case GLC::RG16F: case GLC::RG32F: f = GLC::RG; t = GLC::FLOAT; break;
    case GLC::RGBA16F: case GLC::RGBA32F: t = GLC::FLOAT; break;
    case GLC::R11F_G11F_B10F: f = GLC::RGB; t = GLC::FLOAT; break;
    case GLC::DEPTH_COMPONENT16: case GLC::DEPTH_COMPONENT24: f = GLC::DEPTH_COMPONENT; t = GLC::UNSIGNED_INT; break;
    case GLC::DEPTH_COMPONENT32F: f = GLC::DEPTH_COMPONENT; t = GLC::FLOAT; break;
    case GLC::DEPTH24_STENCIL8: f = GLC::DEPTH_STENCIL; t = GLC::UNSIGNED_INT_24_8; break;
  }
}
FN(texStorage2D) {
  BEGIN;
  GLenum t = (GLenum)a.i64(0), in = (GLenum)a.i64(2);
  int lv = a.i(1), w = a.i(3), h = a.i(4);
  if (TexStorage2D) { TexStorage2D(t, lv, in, w, h); return undef(); }
  GLenum f, ty;
  plainFormat(in, f, ty);
  for (int l = 0; l < lv; l++) {
    if (t == GLC::TEXTURE_CUBE_MAP) for (int k = 0; k < 6; k++) gl.TexImage2D(GLC::TEXTURE_CUBE_MAP_POSITIVE_X + k, l, in, w, h, 0, f, ty, nullptr);
    else gl.TexImage2D(t, l, in, w, h, 0, f, ty, nullptr);
    w = std::max(1, w / 2); h = std::max(1, h / 2);
  }
  gl.TexParameteri(t, GLC::TEXTURE_MAX_LEVEL, lv - 1);
  return undef();
}
FN(texStorage3D) {
  BEGIN;
  GLenum t = (GLenum)a.i64(0), in = (GLenum)a.i64(2);
  int lv = a.i(1), w = a.i(3), h = a.i(4), d = a.i(5);
  if (TexStorage3D) { TexStorage3D(t, lv, in, w, h, d); return undef(); }
  GLenum f, ty;
  plainFormat(in, f, ty);
  for (int l = 0; l < lv; l++) { gl.TexImage3D(t, l, in, w, h, d, 0, f, ty, nullptr); w = std::max(1, w / 2); h = std::max(1, h / 2); if (t == GLC::TEXTURE_3D) d = std::max(1, d / 2); }
  gl.TexParameteri(t, GLC::TEXTURE_MAX_LEVEL, lv - 1);
  return undef();
}
FN(readPixels) {
  BEGIN;
  Bytes b = a.bytes(6);
  if (b) gl.ReadPixels(a.i(0), a.i(1), a.i(2), a.i(3), (GLenum)a.i64(4), (GLenum)a.i64(5), b.p);
  else gl.ReadPixels(a.i(0), a.i(1), a.i(2), a.i(3), (GLenum)a.i64(4), (GLenum)a.i64(5), (void *)(intptr_t)a.i64(6));
  return undef();
}
FN(clearDepth) {
  BEGIN;
  static void (*f)(GLfloat) = (void (*)(GLfloat))SDL_GL_GetProcAddress("glClearDepthf");
  static void (*d)(double) = (void (*)(double))SDL_GL_GetProcAddress("glClearDepth");
  if (app::es ? f != nullptr : !d) f((GLfloat)a.num(0)); else if (d) d(a.num(0));
  return undef();
}
FN(uniform1uiv) { BEGIN; Bytes b = a.bytes(1); if (b) for (size_t i = 0; i < b.n / 4; i++) gl.Uniform1ui(a.i(0) + (int)i, ((GLuint *)b.p)[i]); return undef(); }
FN(deleteSync) { BEGIN; if (a.i64(0)) gl.DeleteSync((GLsync)(intptr_t)a.i64(0)); return undef(); }
FN(fenceSync) { BEGIN; return num((double)(intptr_t)gl.FenceSync((GLenum)a.i64(0), (GLbitfield)a.i64(1))); }

// Makes a canvas a 3D one: its functions go on the global object named here
static Ret glOpen(void *, vm::Runtime &rt) {
  Args a(rt);
  int id = a.i(0);
  GLCanvas &c = canvases[id];
  c.ctx = app::newContext();
  c.samples = a.b(3) ? 4 : 0;
  c.size(a.i(1), a.i(2));
  app::useContext(c.ctx);
  GLuint v = 0;
  gl.GenVertexArrays(1, &v);
  gl.BindVertexArray(v);
  vao0[c.ctx] = v;
  if (!app::es) { gl.Enable(0x8642); gl.Enable(0x884F); gl.Enable(0x8DB9); }  // point sizes, seamless cubes, sRGB pictures
  gl.Viewport(0, 0, c.w, c.h);
  gl.Scissor(0, 0, c.w, c.h);
  static std::string names[64];
  std::string nm = "__gl" + std::to_string(id);
  Api api(rt, nm.c_str());
  void *x = (void *)(intptr_t)c.ctx;
#define P(js, N) api.fn(#js, Bind<&GLTable::N>::fn, x);
#define D(js, N) api.fn(#js, drawing<&GLTable::N>, x);
#define S(js) api.fn(#js, js, x);
  P(activeTexture, ActiveTexture) P(attachShader, AttachShader) P(bindBuffer, BindBuffer) P(bindBufferBase, BindBufferBase) P(bindRenderbuffer, BindRenderbuffer)
  P(bindTexture, BindTexture) P(blendColor, BlendColor) P(blendEquation, BlendEquation) P(blendEquationSeparate, BlendEquationSeparate) P(blendFunc, BlendFunc)
  P(blendFuncSeparate, BlendFuncSeparate) P(blitFramebuffer, BlitFramebuffer) P(checkFramebufferStatus, CheckFramebufferStatus) P(clearColor, ClearColor)
  P(clearStencil, ClearStencil) P(clientWaitSync, ClientWaitSync) P(colorMask, ColorMask) P(compileShader, CompileShader) P(copyTexSubImage2D, CopyTexSubImage2D)
  P(createProgram, CreateProgram) P(createShader, CreateShader) P(cullFace, CullFace) P(deleteProgram, DeleteProgram) P(deleteShader, DeleteShader)
  P(depthFunc, DepthFunc) P(depthMask, DepthMask) P(disable, Disable) P(disableVertexAttribArray, DisableVertexAttribArray) P(enable, Enable)
  P(enableVertexAttribArray, EnableVertexAttribArray) P(finish, Finish) P(flush, Flush) P(framebufferRenderbuffer, FramebufferRenderbuffer)
  P(framebufferTexture2D, FramebufferTexture2D) P(framebufferTextureLayer, FramebufferTextureLayer) P(frontFace, FrontFace) P(generateMipmap, GenerateMipmap)
  P(getError, GetError) P(lineWidth, LineWidth) P(linkProgram, LinkProgram) P(polygonOffset, PolygonOffset)
  P(scissor, Scissor) P(stencilFunc, StencilFunc) P(stencilMask, StencilMask) P(stencilOp, StencilOp)
  P(stencilOpSeparate, StencilOpSeparate) P(stencilFuncSeparate, StencilFuncSeparate)
  P(texParameterf, TexParameterf) P(texParameteri, TexParameteri) P(uniform1f, Uniform1f) P(uniform2f, Uniform2f) P(uniform3f, Uniform3f) P(uniform4f, Uniform4f)
  P(uniform1i, Uniform1i) P(uniform2i, Uniform2i) P(uniform3i, Uniform3i) P(uniform4i, Uniform4i) P(uniform1ui, Uniform1ui) P(uniformBlockBinding, UniformBlockBinding)
  P(useProgram, UseProgram) P(vertexAttrib1f, VertexAttrib1f) P(vertexAttrib2f, VertexAttrib2f) P(vertexAttrib3f, VertexAttrib3f) P(vertexAttrib4f, VertexAttrib4f)
  P(vertexAttribDivisor, VertexAttribDivisor) P(vertexAttribIPointer, VertexAttribIPointer) P(vertexAttribPointer, VertexAttribPointer) P(viewport, Viewport)
  D(clear, Clear) D(drawArrays, DrawArrays) D(drawArraysInstanced, DrawArraysInstanced) D(drawElements, DrawElements) D(drawElementsInstanced, DrawElementsInstanced)
  S(renderbufferStorage) S(renderbufferStorageMultisample) S(createBuffer) S(deleteBuffer) S(createTexture) S(deleteTexture) S(createRenderbuffer) S(deleteRenderbuffer) S(createVertexArray) S(deleteVertexArray)
  S(createFramebuffer) S(deleteFramebuffer) S(bindFramebuffer) S(bindVertexArray) S(drawBuffers) S(readBuffer) S(bufferData) S(bufferSubData) S(getBufferSubData)
  S(getAttribLocation) S(bindAttribLocation) S(getUniformBlockIndex) S(getUniformLocation) S(activeInfo) S(shaderSource) S(getShaderInfoLog) S(getProgramInfoLog)
  S(getShaderParameter) S(getProgramParameter) S(param) S(hasExtension) S(uniform1fv) S(uniform2fv) S(uniform3fv) S(uniform4fv) S(uniform1iv) S(uniform2iv)
  S(uniform3iv) S(uniform4iv) S(uniformMatrix2fv) S(uniformMatrix3fv) S(uniformMatrix4fv) S(vertexAttrib1fv) S(vertexAttrib2fv) S(vertexAttrib3fv) S(vertexAttrib4fv)
  S(clearBufferiv) S(clearBufferuiv) S(clearBufferfv) S(pixelStorei) S(texImage2D) S(texSubImage2D) S(texCanvas) S(texImage3D) S(texSubImage3D)
  S(compressedTexImage2D) S(compressedTexSubImage2D) S(texStorage2D) S(texStorage3D) S(readPixels) S(deleteSync) S(fenceSync) S(clearDepth) S(uniform1uiv)
  S(invalidateFramebuffer) S(es)
  api.fn("bindSampler", nothing, x);
#define X(n, v) api.value(#n, (double)(uint32_t)(v));
#include "gl_consts.inc"
#undef X
  return truth(true);
}

void installGL(vm::Runtime &rt) {
  Api n(rt, "__n");
  n.fn("glOpen", glOpen);
  n.fn("glSize", [](void *, vm::Runtime &r) -> Ret { Args a(r); glCanvasResize(a.i(0), a.i(1), a.i(2)); return undef(); });
}
