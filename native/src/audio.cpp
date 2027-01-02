// The game's sounds: the parts of Web Audio it's built from (oscillators, noise, filters, envelopes, echo), mixed here
#include <SDL.h>
#define MINIMP3_IMPLEMENTATION
#define MINIMP3_FLOAT_OUTPUT
#define MINIMP3_ONLY_MP3
#include "minimp3.h"
#include <algorithm>
#include <cmath>
#include <map>
#include <memory>
#include <mutex>
#include <unordered_map>
#include "js.h"
#include "platform.h"

namespace {
const int B = 64;  // samples worked out at a time
int rate = 48000;
double now = 0;    // seconds played
std::mutex mu;
SDL_AudioDeviceID dev = 0;
bool running = false;

struct Node;
struct Ev { int k; double t; float v, tau; };  // 0 set, 1 line to, 2 curve to, 3 towards
struct Param {
  float v = 0;
  std::vector<Ev> e;
  std::vector<Node *> in;
  float base(double t) {
    float r = v;
    size_t i = 0;
    for (; i < e.size() && e[i].t <= t; i++) {
      if (e[i].k == 3) { double end = i + 1 < e.size() && e[i + 1].t <= t ? e[i + 1].t : t; r = e[i].v + (r - e[i].v) * (float)std::exp(-(end - e[i].t) / std::max(1e-4f, e[i].tau)); }
      else r = e[i].v;
    }
    if (i < e.size() && (e[i].k == 1 || e[i].k == 2)) {
      double t0 = i ? e[i - 1].t : 0;
      float a = r, k = (float)((t - t0) / std::max(1e-6, e[i].t - t0));
      if (i == 0) return r;
      if (e[i].k == 1) r = a + (e[i].v - a) * k;
      else r = a > 0 && e[i].v > 0 ? a * std::pow(e[i].v / a, k) : a;
    }
    // what's past is folded away
    if (i > 8) { size_t cut = i - 1; float u = base2(cut); v = u; e.erase(e.begin(), e.begin() + cut); }
    return r;
  }
  float base2(size_t n) { float r = v; for (size_t i = 0; i < n; i++) { if (e[i].k == 3) { double end = i + 1 < e.size() ? e[i + 1].t : e[i].t; r = e[i].v + (r - e[i].v) * (float)std::exp(-(end - e[i].t) / std::max(1e-4f, e[i].tau)); } else r = e[i].v; } return r; }
  void put(Ev x) { auto i = std::upper_bound(e.begin(), e.end(), x.t, [](double t, const Ev &q) { return t < q.t; }); e.insert(i, x); }
  float get(double t);
};
struct Sound { std::vector<std::vector<float>> ch; int rate = 48000; };
struct Conv;
struct Node {
  int id = 0, type = 0, sub = 0;
  std::vector<Node *> in, out;
  std::vector<std::pair<Node *, int>> outP;  // drives another's setting
  Param p[5];
  float L[B], R[B];
  long at = -1;  // the block it was last worked out for
  bool freed = false, started = false, ended = false, loop = false, silent = true;
  double t0 = 0, t1 = 1e18, pos = 0, dur = 1e18, loopA = 0, loopB = 0;
  std::shared_ptr<Sound> buf;
  float z[8] = {0}, last[2] = {0, 0}, co[5] = {1, 0, 0, 0, 0}, key[3] = {-1, -1, -1};
  std::vector<float> line, curve;
  int head = 0;
  float env = 1;
  std::unique_ptr<Conv> conv;
};
enum { GAIN, OSC, SRC, BIQ, PAN, COMP, CONV, SHAPE, DELAY, DEST, ANALYSER };
std::unordered_map<int, std::unique_ptr<Node>> nodes;
std::map<int, std::shared_ptr<Sound>> sounds;
std::vector<int> done;
int nextId = 1, dest = 0;
long block = 0;

// ---- the echo
void fft(std::vector<float> &re, std::vector<float> &im, bool inv) {
  size_t n = re.size();
  for (size_t i = 1, j = 0; i < n; i++) { size_t b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { std::swap(re[i], re[j]); std::swap(im[i], im[j]); } }
  static std::map<size_t, std::vector<float>> tw;
  for (size_t len = 2; len <= n; len <<= 1) {
    auto &w = tw[len];
    if (w.empty()) { w.resize(len); for (size_t k = 0; k < len / 2; k++) { w[2 * k] = (float)std::cos(2 * M_PI * k / len); w[2 * k + 1] = (float)std::sin(2 * M_PI * k / len); } }
    for (size_t i = 0; i < n; i += len) for (size_t k = 0; k < len / 2; k++) {
      float c = w[2 * k], s = inv ? w[2 * k + 1] : -w[2 * k + 1], ur = re[i + k], ui = im[i + k], xr = re[i + k + len / 2], xi = im[i + k + len / 2], vr = xr * c - xi * s, vi = xr * s + xi * c;
      re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
    }
  }
}
struct Conv {
  static const int N = 1024;
  int parts = 0, cur = 0, fill = 0;
  // both ears in one transform: left as the real part, right as the imaginary one
  std::vector<std::vector<float>> hr[2], hi[2], xr, xi;
  std::vector<float> inL, inR, outL, outR, tl, tr;
  float quiet = 0;
  void set(const Sound &s) {
    int len = (int)s.ch[0].size();
    parts = (len + N - 1) / N;
    double e = 0;
    for (auto &c : s.ch) for (float v : c) e += (double)v * v;
    float g = (float)(0.00125 / std::sqrt(std::max(1e-12, e / (s.ch.size() * len))) * 44100 / s.rate);
    for (int c = 0; c < 2; c++) {
      hr[c].clear(); hi[c].clear();
      auto &src = s.ch[std::min<size_t>(c, s.ch.size() - 1)];
      for (int p = 0; p < parts; p++) { std::vector<float> a(2 * N, 0), b(2 * N, 0); for (int i = 0; i < N && p * N + i < len; i++) a[i] = src[p * N + i] * g; fft(a, b, false); hr[c].push_back(a); hi[c].push_back(b); }
    }
    xr.assign(parts, std::vector<float>(2 * N, 0)); xi = xr;
    inL.assign(2 * N, 0); inR = inL; outL.assign(N, 0); outR = outL;
    cur = fill = 0;
  }
  void run(const float *l, const float *r, float *ol, float *or_, bool silent) {
    if (!parts) { std::fill(ol, ol + B, 0.f); std::fill(or_, or_ + B, 0.f); return; }
    for (int i = 0; i < B; i++) { inL[N + fill + i] = l[i]; inR[N + fill + i] = r[i]; ol[i] = outL[fill + i]; or_[i] = outR[fill + i]; }
    if (!silent) quiet = 0;
    fill += B;
    if (fill < N) return;
    fill = 0;
    quiet += 1;
    if (quiet > parts + 2) { std::fill(outL.begin(), outL.end(), 0.f); std::fill(outR.begin(), outR.end(), 0.f); return; }
    cur = (cur + 1) % parts;
    xr[cur] = inL; xi[cur] = inR;
    fft(xr[cur], xi[cur], false);
    std::copy(inL.begin() + N, inL.end(), inL.begin()); std::copy(inR.begin() + N, inR.end(), inR.begin());
    std::vector<float> yr(2 * N, 0), yi(2 * N, 0);
    for (int p = 0; p < parts; p++) {
      auto &a = xr[(cur - p + parts) % parts], &b = xi[(cur - p + parts) % parts];
      auto &c0 = hr[0][p], &d0 = hi[0][p], &c1 = hr[1][p], &d1 = hi[1][p];
      for (int k = 0; k < 2 * N; k++) {
        int m = (2 * N - k) & (2 * N - 1);
        // split the two ears apart, then each times its own echo
        float lr = (a[k] + a[m]) * 0.5f, li = (b[k] - b[m]) * 0.5f, rr = (b[k] + b[m]) * 0.5f, ri = (a[m] - a[k]) * 0.5f;
        float Lr = lr * c0[k] - li * d0[k], Li = lr * d0[k] + li * c0[k], Rr = rr * c1[k] - ri * d1[k], Ri = rr * d1[k] + ri * c1[k];
        yr[k] += Lr - Ri; yi[k] += Li + Rr;
      }
    }
    fft(yr, yi, true);
    for (int i = 0; i < N; i++) { outL[i] = yr[N + i] / (2 * N); outR[i] = yi[N + i] / (2 * N); }
  }
};

void work(Node *n);
float Param::get(double t) { float r = base(t); for (Node *n : in) { work(n); r += (n->L[0] + n->R[0]) * 0.5f; } return r; }

void biquad(Node *n, float f, float q, float g) {
  if (f == n->key[0] && q == n->key[1] && g == n->key[2]) return;
  n->key[0] = f; n->key[1] = q; n->key[2] = g;
  double w = 2 * M_PI * std::min<double>(std::max(1.f, f), rate * 0.499) / rate, c = std::cos(w), s = std::sin(w), a0 = 1, a1 = 0, a2 = 0, b0 = 1, b1 = 0, b2 = 0, A = std::pow(10., g / 40.);
  if (n->sub == 0 || n->sub == 1) { double al = s / (2 * std::pow(10., q / 20.)); a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; if (n->sub == 0) { b0 = b2 = (1 - c) / 2; b1 = 1 - c; } else { b0 = b2 = (1 + c) / 2; b1 = -(1 + c); } }
  else {
    double al = s / (2 * std::max(1e-4f, q));
    a0 = 1 + al; a1 = -2 * c; a2 = 1 - al;
    if (n->sub == 2) { b0 = al; b1 = 0; b2 = -al; }
    else if (n->sub == 3) { b0 = b2 = 1; b1 = -2 * c; }
    else if (n->sub == 4) { b0 = 1 - al; b1 = -2 * c; b2 = 1 + al; }
    else if (n->sub == 5) { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; }
    else { double sl = s / 2 * std::sqrt(2.), k = 2 * std::sqrt(A) * sl, m = n->sub == 6 ? 1 : -1; b0 = A * ((A + 1) - m * (A - 1) * c + k); b1 = m * 2 * A * ((A - 1) - m * (A + 1) * c); b2 = A * ((A + 1) - m * (A - 1) * c - k); a0 = (A + 1) + m * (A - 1) * c + k; a1 = -m * 2 * ((A - 1) + m * (A + 1) * c); a2 = (A + 1) + m * (A - 1) * c - k; }
  }
  n->co[0] = (float)(b0 / a0); n->co[1] = (float)(b1 / a0); n->co[2] = (float)(b2 / a0); n->co[3] = (float)(a1 / a0); n->co[4] = (float)(a2 / a0);
}
void work(Node *n) {
  if (n->at == block) return;
  n->at = block;
  double t = now, dt = 1.0 / rate;
  float il[B], ir[B];
  bool quiet = true;
  if (n->type != OSC && n->type != SRC) {
    std::fill(il, il + B, 0.f); std::fill(ir, ir + B, 0.f);
    for (Node *s : n->in) { work(s); if (s->silent) continue; quiet = false; for (int i = 0; i < B; i++) { il[i] += s->L[i]; ir[i] += s->R[i]; } }
  }
  auto zero = [&]() { std::fill(n->L, n->L + B, 0.f); std::fill(n->R, n->R + B, 0.f); n->silent = true; };
  switch (n->type) {
    case OSC: case SRC: {
      double e = t + B * dt;
      if (!n->started || n->ended || e <= n->t0) { zero(); return; }
      if (t >= n->t1 || (n->type == SRC && !n->buf)) { n->ended = true; done.push_back(n->id); zero(); return; }
      n->silent = false;
      if (n->type == OSC) {
        float f0 = n->p[0].get(t), f1 = n->p[0].base(e), d = n->p[1].get(t);
        if (!n->p[0].in.empty()) f1 = f0;
        float k = d ? std::pow(2.f, d / 1200) : 1;
        for (int i = 0; i < B; i++) {
          double T = t + i * dt;
          if (T < n->t0 || T >= n->t1) { n->L[i] = n->R[i] = 0; continue; }
          double inc = (f0 + (f1 - f0) * i / B) * k * dt, x = n->pos;
          float v;
          // (the corners of square and saw waves are rounded, or they whistle)
          auto blep = [&](double p) { if (p < inc) { p /= inc; return (float)(p + p - p * p - 1); } if (p > 1 - inc) { p = (p - 1) / inc; return (float)(p * p + p + p + 1); } return 0.f; };
          switch (n->sub) {
            case 1: { double h = x + 0.5; if (h >= 1) h -= 1; v = (x < 0.5 ? 1.f : -1.f) + (inc > 0 ? blep(x) - blep(h) : 0); break; }
            case 2: { double q = x + 0.5; if (q >= 1) q -= 1; v = (float)(2 * q - 1) - (inc > 0 ? blep(q) : 0); break; }
            case 3: v = (float)(x < 0.25 ? 4 * x : x < 0.75 ? 2 - 4 * x : 4 * x - 4); break;
            default: v = (float)std::sin(2 * M_PI * x);
          }
          n->L[i] = n->R[i] = v;
          n->pos += inc;
          n->pos -= std::floor(n->pos);
        }
        return;
      }
      auto &b = *n->buf;
      const float *l = b.ch[0].data(), *r = b.ch[b.ch.size() > 1 ? 1 : 0].data();
      size_t len = b.ch[0].size();
      double step = n->p[0].get(t) * std::pow(2., n->p[1].get(t) / 1200) * b.rate / rate, lo = n->loop && n->loopB > n->loopA ? n->loopA * b.rate : 0, hi = n->loop && n->loopB > n->loopA ? std::min<double>(n->loopB * b.rate, (double)len) : (double)len;
      bool over = false;
      for (int i = 0; i < B; i++) {
        double T = t + i * dt;
        if (T < n->t0 || T >= n->t1 || over || len == 0) { n->L[i] = n->R[i] = 0; if (T >= n->t1) over = true; continue; }
        if (n->pos >= hi) { if (n->loop && hi > lo) n->pos = lo + std::fmod(n->pos - lo, hi - lo); else { over = true; n->L[i] = n->R[i] = 0; continue; } }
        size_t k = (size_t)n->pos, k1 = k + 1 < len ? k + 1 : n->loop ? (size_t)lo : k;
        float f = (float)(n->pos - k);
        n->L[i] = l[k] + (l[k1] - l[k]) * f; n->R[i] = r[k] + (r[k1] - r[k]) * f;
        n->pos += step;
        n->dur -= step / b.rate;
        if (n->dur <= 0) over = true;
      }
      if (over) { n->ended = true; done.push_back(n->id); }
      return;
    }
    case GAIN: {
      float a = n->p[0].get(t), b = n->p[0].in.empty() ? n->p[0].base(t + B * dt) : a;
      if (quiet || (a == 0 && b == 0)) { zero(); return; }
      n->silent = false;
      for (int i = 0; i < B; i++) { float g = a + (b - a) * i / B; n->L[i] = il[i] * g; n->R[i] = ir[i] * g; }
      return;
    }
    case BIQ: {
      if (quiet && std::fabs(n->z[2]) + std::fabs(n->z[3]) + std::fabs(n->z[6]) + std::fabs(n->z[7]) < 1e-6f) { zero(); return; }
      n->silent = false;
      float f = n->p[0].get(t), d = n->p[3].get(t);
      if (d) f *= std::pow(2.f, d / 1200);
      biquad(n, f, n->p[1].get(t), n->p[2].get(t));
      const float *c = n->co;
      float *z = n->z;
      for (int i = 0; i < B; i++) {
        float y = c[0] * il[i] + c[1] * z[0] + c[2] * z[1] - c[3] * z[2] - c[4] * z[3];
        z[1] = z[0]; z[0] = il[i]; z[3] = z[2]; z[2] = std::fabs(y) < 1e-15f ? 0 : y; n->L[i] = y;
        y = c[0] * ir[i] + c[1] * z[4] + c[2] * z[5] - c[3] * z[6] - c[4] * z[7];
        z[5] = z[4]; z[4] = ir[i]; z[7] = z[6]; z[6] = std::fabs(y) < 1e-15f ? 0 : y; n->R[i] = y;
      }
      return;
    }
    case PAN: {
      if (quiet) { zero(); return; }
      n->silent = false;
      float p = std::min(1.f, std::max(-1.f, n->p[0].get(t)));
      if (p <= 0) { float x = (p + 1) * (float)M_PI / 2, a = std::cos(x), b = std::sin(x); for (int i = 0; i < B; i++) { n->L[i] = il[i] + ir[i] * a; n->R[i] = ir[i] * b; } }
      else { float x = p * (float)M_PI / 2, a = std::cos(x), b = std::sin(x); for (int i = 0; i < B; i++) { n->L[i] = il[i] * a; n->R[i] = ir[i] + il[i] * b; } }
      // (one-channel sounds come in on both sides: they're placed, not balanced)
      bool mono = true;
      for (int i = 0; i < B && mono; i += 7) mono = il[i] == ir[i];
      if (mono) { float x = (p + 1) * (float)M_PI / 4, a = std::cos(x), b = std::sin(x); for (int i = 0; i < B; i++) { n->L[i] = il[i] * a; n->R[i] = il[i] * b; } }
      return;
    }
    case COMP: {
      float th = n->p[0].get(t), knee = n->p[1].get(t), ratio = std::max(1.f, n->p[2].get(t)), at = n->p[3].get(t), re = n->p[4].get(t);
      auto curve = [&](float db) { if (db < th) return db; if (db < th + knee) { float k = 1 / ratio - 1, x = db - th; return db + k * x * x / (2 * std::max(0.01f, knee)); } float y = th + knee + (1 / ratio - 1) * knee / 2; return y + (db - th - knee) / ratio; };
      float make = std::pow(10.f, -curve(0) * 0.6f / 20);
      float ka = std::exp(-1.f / (std::max(0.0005f, at) * rate)), kr = std::exp(-1.f / (std::max(0.01f, re) * rate));
      if (quiet && n->env > 0.9999f) { zero(); return; }
      n->silent = false;
      for (int i = 0; i < B; i++) {
        float x = std::max(std::fabs(il[i]), std::fabs(ir[i])), g = 1;
        if (x > 1e-5f) { float db = 20 * std::log10(x); g = std::pow(10.f, (curve(db) - db) / 20); }
        n->env = g < n->env ? g + (n->env - g) * ka : g + (n->env - g) * kr;
        n->L[i] = il[i] * n->env * make; n->R[i] = ir[i] * n->env * make;
      }
      return;
    }
    case CONV: n->silent = false; if (!n->conv) { zero(); return; } n->conv->run(il, ir, n->L, n->R, quiet); return;
    case SHAPE: {
      if (quiet) { zero(); return; }
      n->silent = false;
      int m = (int)n->curve.size();
      auto f = [&](float x) { if (m < 2) return x; float u = (x + 1) / 2 * (m - 1); if (u <= 0) return n->curve[0]; if (u >= m - 1) return n->curve[m - 1]; int k = (int)u; return n->curve[k] + (n->curve[k + 1] - n->curve[k]) * (u - k); };
      for (int i = 0; i < B; i++) { n->L[i] = f(il[i]); n->R[i] = f(ir[i]); }
      return;
    }
    case DELAY: {
      if (n->line.empty()) n->line.assign((size_t)rate * 2 * 2, 0);
      int m = (int)n->line.size() / 2;
      float d = std::min((float)(m - 2), std::max((float)B, n->p[0].get(t) * rate));
      n->silent = false;
      for (int i = 0; i < B; i++) { n->line[2 * n->head] = il[i]; n->line[2 * n->head + 1] = ir[i]; float q = n->head - d; if (q < 0) q += m; int k = (int)q, k1 = (k + 1) % m; float f = q - k; n->L[i] = n->line[2 * k] + (n->line[2 * k1] - n->line[2 * k]) * f; n->R[i] = n->line[2 * k + 1] + (n->line[2 * k1 + 1] - n->line[2 * k + 1]) * f; n->head = (n->head + 1) % m; }
      return;
    }
    default: std::copy(il, il + B, n->L); std::copy(ir, ir + B, n->R); n->silent = quiet;
  }
}
Node *get(int id) { auto i = nodes.find(id); return i == nodes.end() ? nullptr : i->second.get(); }
void cutOut(Node *n) { for (Node *o : n->out) o->in.erase(std::remove(o->in.begin(), o->in.end(), n), o->in.end()); for (auto &q : n->outP) { auto &v = q.first->p[q.second].in; v.erase(std::remove(v.begin(), v.end(), n), v.end()); } n->out.clear(); n->outP.clear(); }
void destroy(Node *n) {
  cutOut(n);
  for (Node *s : n->in) s->out.erase(std::remove(s->out.begin(), s->out.end(), n), s->out.end());
  for (int k = 0; k < 5; k++) for (Node *s : n->p[k].in) { auto &v = s->outP; v.erase(std::remove_if(v.begin(), v.end(), [&](auto &q) { return q.first == n; }), v.end()); }
  nodes.erase(n->id);
}
// what nobody holds and nothing feeds any more goes
void tidy() {
  bool more = true;
  while (more) {
    more = false;
    std::vector<Node *> dead;
    for (auto &q : nodes) { Node *n = q.second.get(); if (!n->freed || n->type == DEST) continue; bool src = n->type == OSC || n->type == SRC; if (src ? (n->ended || !n->started) : (n->in.empty() && n->conv == nullptr)) dead.push_back(n); else if (n->out.empty() && n->outP.empty()) dead.push_back(n); }
    for (Node *n : dead) { destroy(n); more = true; }
  }
}
void callback(void *, Uint8 *out, int len) {
  float *o = (float *)out;
  int n = len / 8;
  std::lock_guard<std::mutex> g(mu);
  static float L[B], R[B];
  static int left = 0;
  Node *d = get(dest);
  for (int i = 0; i < n; i++) {
    if (!left) { if (d) { work(d); std::copy(d->L, d->L + B, L); std::copy(d->R, d->R + B, R); } else { std::fill(L, L + B, 0.f); std::fill(R, R + B, 0.f); } block++; now += (double)B / rate; left = B; }
    o[2 * i] = std::min(1.f, std::max(-1.f, L[B - left])); o[2 * i + 1] = std::min(1.f, std::max(-1.f, R[B - left]));
    left--;
  }
}

#define FN(name) Ret name(void *, vm::Runtime &rt)
#define LOCK std::lock_guard<std::mutex> g_(mu)
FN(aOpen) {
  if (!dev) {
    if (!SDL_WasInit(SDL_INIT_AUDIO)) SDL_InitSubSystem(SDL_INIT_AUDIO);
    SDL_AudioSpec w{}, h{};
    w.freq = 48000; w.format = AUDIO_F32SYS; w.channels = 2; w.samples = 512; w.callback = callback;
    dev = SDL_OpenAudioDevice(nullptr, 0, &w, &h, SDL_AUDIO_ALLOW_FREQUENCY_CHANGE);
    if (dev) rate = h.freq; else app::log("no sound: %s", SDL_GetError());
  }
  (void)rt;
  LOCK;
  auto n = std::make_unique<Node>();
  n->id = dest = nextId++;
  n->type = DEST;
  nodes[dest] = std::move(n);
  return num(dest);
}
FN(aRate) { (void)rt; return num(rate); }
FN(aTime) { (void)rt; return num(now); }
FN(aRun) { Args a(rt); running = a.b(0); if (dev) SDL_PauseAudioDevice(dev, !running); return truth(dev != 0); }
FN(aNode) {
  Args a(rt);
  LOCK;
  auto n = std::make_unique<Node>();
  n->id = nextId++;
  n->type = a.i(0);
  if (n->type == GAIN) n->p[0].v = 1;
  if (n->type == OSC) n->p[0].v = 440;
  if (n->type == SRC) n->p[0].v = 1;
  if (n->type == BIQ) { n->p[0].v = 350; n->p[1].v = 1; }
  if (n->type == COMP) { n->p[0].v = -24; n->p[1].v = 30; n->p[2].v = 12; n->p[3].v = 0.003f; n->p[4].v = 0.25f; }
  int id = n->id;
  nodes[id] = std::move(n);
  return num(id);
}
FN(aFree) { Args a(rt); LOCK; for (unsigned i = 0; i < a.count(); i++) if (Node *n = get(a.i(i))) n->freed = true; tidy(); return undef(); }
FN(aLink) { Args a(rt); LOCK; Node *s = get(a.i(0)), *d = get(a.i(1)); if (!s || !d) return undef(); int p = a.i(2, -1); if (p >= 0) { s->outP.push_back({d, p}); d->p[p].in.push_back(s); } else if (std::find(d->in.begin(), d->in.end(), s) == d->in.end()) { d->in.push_back(s); s->out.push_back(d); } return undef(); }
FN(aCut) { Args a(rt); LOCK; if (Node *n = get(a.i(0))) { if (a.none(1)) cutOut(n); else if (Node *d = get(a.i(1))) { d->in.erase(std::remove(d->in.begin(), d->in.end(), n), d->in.end()); n->out.erase(std::remove(n->out.begin(), n->out.end(), d), n->out.end()); } } return undef(); }
FN(aSub) { Args a(rt); LOCK; if (Node *n = get(a.i(0))) { n->sub = a.i(1); n->key[0] = -1; } return undef(); }
FN(aStart) { Args a(rt); LOCK; Node *n = get(a.i(0)); if (!n || n->started) return undef(); n->started = true; n->t0 = std::max(now, a.num(1)); if (n->type == SRC && n->buf) { n->pos = a.num(2) * n->buf->rate; if (!a.none(3)) n->dur = a.num(3); } return undef(); }
FN(aStop) { Args a(rt); LOCK; if (Node *n = get(a.i(0))) n->t1 = std::max(now, a.num(1)); return undef(); }
FN(aLoop) { Args a(rt); LOCK; if (Node *n = get(a.i(0))) { n->loop = a.b(1); n->loopA = a.num(2); n->loopB = a.num(3); } return undef(); }
FN(aSound) { Args a(rt); auto s = std::make_shared<Sound>(); s->rate = a.i(0); for (unsigned i = 1; i < a.count(); i++) { Bytes b = a.bytes(i); s->ch.emplace_back((float *)b.p, (float *)(b.p + b.n)); } if (s->ch.empty()) return undef(); LOCK; static int k = 1; sounds[k] = s; return num(k++); }
// an mp3 (the radio voices) as one channel of samples, the sample rate before them; nothing if it isn't one
FN(aMp3) {
  Args a(rt); Bytes b = a.bytes(0); std::vector<float> out(1, 0.f); auto dec = std::make_unique<mp3dec_t>(); mp3dec_init(dec.get()); std::vector<float> pcm(MINIMP3_MAX_SAMPLES_PER_FRAME); mp3dec_frame_info_t f;
  for (size_t at = 0; b.p && at < b.n;) {
    int n = mp3dec_decode_frame(dec.get(), b.p + at, int(b.n - at), pcm.data(), &f);
    if (!f.frame_bytes) break;
    at += f.frame_bytes;
    if (n) { out[0] = float(f.hz); for (int i = 0; i < n; i++) out.push_back(f.channels == 2 ? (pcm[i * 2] + pcm[i * 2 + 1]) * 0.5f : pcm[i]); }
  }
  if (out.size() < 2) return undef();
  return buffer(rt, out.data(), out.size() * 4);
}
FN(aSoundFree) { Args a(rt); LOCK; sounds.erase(a.i(0)); return undef(); }
FN(aUse) { Args a(rt); LOCK; Node *n = get(a.i(0)); auto s = sounds.find(a.i(1)); if (!n || s == sounds.end()) return undef(); if (n->type == CONV) { n->conv = std::make_unique<Conv>(); n->conv->set(*s->second); } else n->buf = s->second; return undef(); }
FN(aCurve) { Args a(rt); Bytes b = a.bytes(1); LOCK; if (Node *n = get(a.i(0))) n->curve.assign((float *)b.p, (float *)(b.p + b.n)); return undef(); }
FN(pSet) { Args a(rt); LOCK; if (Node *n = get(a.i(0))) { auto &p = n->p[a.i(1)]; p.v = a.f(2); p.e.clear(); } return undef(); }
FN(pGet) { Args a(rt); LOCK; if (Node *n = get(a.i(0))) return num(n->p[a.i(1)].base(now)); return num(0); }
FN(pEv) { Args a(rt); LOCK; if (Node *n = get(a.i(0))) { auto &p = n->p[a.i(1)]; double t = std::max(a.i(2) == 0 || a.i(2) == 3 ? now : 0, a.num(4)); if ((a.i(2) == 1 || a.i(2) == 2) && p.e.empty()) p.put({0, now, p.v, 0}); p.put({a.i(2), t, a.f(3), a.f(5)}); } return undef(); }
FN(pCancel) { Args a(rt); LOCK; if (Node *n = get(a.i(0))) { auto &p = n->p[a.i(1)]; double t = a.num(2); float v = p.base(now); while (!p.e.empty() && p.e.back().t >= t) p.e.pop_back(); if (p.e.empty()) p.v = v; } return undef(); }
FN(aStats) {  // what's sounding, for tests: kind, loudness, and where it goes
  LOCK;
  std::string s = std::to_string(nodes.size()) + " nodes";
  for (auto &q : nodes) { Node *n = q.second.get(); if (n->type == SRC || n->type == OSC) continue; double e = 0; for (int i = 0; i < B; i++) e += n->silent ? 0 : n->L[i] * n->L[i]; e = std::sqrt(e / B); if (e > 0.02) { char b[120]; snprintf(b, sizeof b, " | #%d %d lvl %.3f p0 %.4g in %d out %d ev %d", n->id, n->type, e, n->p[0].base(now), (int)n->in.size(), (int)n->out.size(), (int)n->p[0].e.size()); s += b; } }
  return str(rt, s);
}
FN(aDone) {  // the ones that ended, as text
  std::vector<int> d;
  { LOCK; if (done.empty()) return nul(); d.swap(done); }
  std::string s;
  for (int i : d) s += std::to_string(i) + ",";
  return str(rt, s);
}
}  // namespace
void installAudio(vm::Runtime &rt) {
  Api n(rt, "__n");
#define A(f) n.fn(#f, f);
  A(aOpen) A(aRate) A(aTime) A(aRun) A(aNode) A(aFree) A(aLink) A(aCut) A(aSub) A(aStart) A(aStop) A(aLoop) A(aSound) A(aMp3) A(aSoundFree) A(aUse) A(aCurve) A(pSet) A(pGet) A(pEv) A(pCancel) A(aDone) A(aStats)
#undef A
}
void audioReset() { if (dev) SDL_PauseAudioDevice(dev, 1); LOCK; nodes.clear(); sounds.clear(); done.clear(); dest = 0; }
