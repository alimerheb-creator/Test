// Sixth Front, native: the window, input, saves, and the loop that runs the converted game.
#if !defined(__ANDROID__) && !defined(SF_IOS)
#define SDL_MAIN_HANDLED
#endif
#include <SDL.h>
#include <algorithm>
#include <cstdarg>
#include <cstdio>
#include <filesystem>
#include <random>
#include <set>
#include "canvas2d.h"
#include "css.h"
#include "js.h"
#include "net.h"
#include "phone.h"
#include "platform.h"
#include "hermes/VM/StaticHUtils.h"
#include "hermes/VM/static_h.h"
#include "hermes/Public/RuntimeConfig.h"
#include "nanovg.h"
#ifdef _WIN32
#include <windows.h>
#include <commdlg.h>
#endif
#ifdef __ANDROID__
#include <android/log.h>
#endif

extern "C" { SHUnit *sh_export_page(void); SHUnit *sh_export_sixth(void); extern const unsigned char sf_pack[], sf_pack_end[]; }
void installGL(vm::Runtime &rt);
void installCanvas(vm::Runtime &rt);
void installDom(vm::Runtime &rt);
void installAudio(vm::Runtime &rt);
void installNoise(vm::Runtime &rt);
void audioReset();
namespace page { bool pickOpen(int k, Str &value); void forgetImages(); }

// ---- the window, its contexts, files
namespace app {
SDL_Window *window = nullptr;
int winW = 1280, winH = 720;
float scale = 1;
#ifdef SF_GLES
bool es = true;
#else
bool es = false;
#endif
bool reload = false, quitting = false, timing = false;
double drawMs = 0;
static std::vector<SDL_GLContext> ctxs;
static int curCtx = -1;
static bool noVsync = false;
double now() { static const Uint64 t0 = SDL_GetPerformanceCounter(); return (double)(SDL_GetPerformanceCounter() - t0) * 1000.0 / (double)SDL_GetPerformanceFrequency(); }
std::string dataDir() {
  static std::string d = [] { if (const char *e = SDL_getenv("SF_DATA")) { std::filesystem::create_directories(e); return std::string(e) + "/"; } char *p = SDL_GetPrefPath("Sixth Front", "Native"); std::string s = p ? p : "./"; SDL_free(p); return s; }();
  return d;
}
static std::filesystem::path at(const std::string &p) { return std::filesystem::u8path(p); }
bool readDisk(const std::string &path, std::string &out) {
  std::error_code e;
  auto n = std::filesystem::file_size(at(path), e);
  if (e) return false;
  SDL_RWops *f = SDL_RWFromFile(path.c_str(), "rb");
  if (!f) return false;
  out.resize((size_t)n);
  size_t got = n ? SDL_RWread(f, &out[0], 1, (size_t)n) : 0;
  SDL_RWclose(f);
  return got == n;
}
bool writeDisk(const std::string &path, const std::string &data) {
  std::string t = path + ".new";
  SDL_RWops *f = SDL_RWFromFile(t.c_str(), "wb");
  if (!f) return false;
  bool ok = SDL_RWwrite(f, data.data(), 1, data.size()) == data.size();
  ok = SDL_RWclose(f) == 0 && ok;
  std::error_code e;
  if (ok) std::filesystem::rename(at(t), at(path), e);
  return ok && !e;
}
bool readFile(const std::string &path, std::string &out) {
  struct F { const unsigned char *p; size_t n; };
  static const std::map<std::string, F> files = [] {
    std::map<std::string, F> m;
    const char *s = (const char *)sf_pack;
    int count = atoi(s);
    s = strchr(s, '\n') + 1;
    std::vector<std::pair<std::string, size_t>> l;
    for (int i = 0; i < count; i++) { const char *sp = strchr(s, ' '), *e = strchr(sp, '\n'); l.push_back({std::string(sp + 1, e), (size_t)atoll(s)}); s = e + 1; }
    auto *p = (const unsigned char *)s;
    for (auto &q : l) { m[q.first] = {p, q.second}; p += q.second; }
    return m;
  }();
  auto i = files.find(path);
  if (i == files.end()) return false;
  out.assign((const char *)i->second.p, i->second.n);
  return true;
}
void log(const char *fmt, ...) {
  char b[4096];
  va_list a;
  va_start(a, fmt);
  vsnprintf(b, sizeof b, fmt, a);
  va_end(a);
  static FILE *f = [] { std::string p = dataDir() + "log.txt"; return fopen(p.c_str(), "w"); }();
  if (f) { fprintf(f, "%8.1f %s\n", now() / 1000, b); fflush(f); }
#ifdef __ANDROID__
  __android_log_print(ANDROID_LOG_INFO, "SixthFront", "%s", b);
#else
  fprintf(stderr, "%s\n", b);
#endif
}
void useContext(int c) {
  if (c == curCtx) return;
#ifdef SF_IOS
  phone::useContext(c);
#else
  SDL_GL_MakeCurrent(window, ctxs[c]);
#endif
  curCtx = c;
}
int newContext() {
  useContext(0);
#ifdef SF_IOS
  ctxs.push_back(nullptr);
  return phone::newContext();
#endif
  SDL_GL_SetAttribute(SDL_GL_SHARE_WITH_CURRENT_CONTEXT, 1);
  SDL_GLContext g = SDL_GL_CreateContext(window);
  if (!g) { log("no second graphics context: %s", SDL_GetError()); return 0; }
  ctxs.push_back(g);
  curCtx = (int)ctxs.size() - 1;
  SDL_GL_SetSwapInterval(0);
  useContext(0);
  return (int)ctxs.size() - 1;
}
static void dropContexts() { useContext(0); phone::dropContexts(); while (ctxs.size() > 1) { if (ctxs.back()) SDL_GL_DeleteContext(ctxs.back()); ctxs.pop_back(); } }
static void measure() {
  int w, h, dw, dh;
  SDL_GetWindowSize(window, &w, &h);
  SDL_GL_GetDrawableSize(window, &dw, &dh);
  winW = std::max(1, dw); winH = std::max(1, dh);
  float s = 1;
  if (const char *e = SDL_getenv("SF_SCALE")) s = (float)atof(e);
  else { float dpi = 96; if (SDL_GetDisplayDPI(SDL_GetWindowDisplayIndex(window), nullptr, &dpi, nullptr) == 0) s = std::round(dpi / 96 * 4) / 4; }
#if defined(__ANDROID__)
  { float dpi = 0; if (SDL_GetDisplayDPI(0, &dpi, nullptr, nullptr) == 0 && dpi > 0) s = dpi / 160; }
#elif !defined(_WIN32)
  if (!SDL_getenv("SF_SCALE")) s = (float)dw / std::max(1, w);
#endif
  // (a small window still has to hold the menus; a phone's page is made for its size)
  scale = phone::on ? std::max(1.f, s) : std::min(std::max(1.f, s), std::max(0.5f, (float)winH / 480));
  phone::measure();
  page::vw = std::round(winW / scale); page::vh = std::round(winH / scale);
}
}  // namespace app

// ---- saves: a file for each thing kept
namespace {
std::map<std::string, std::string> kept[2];
std::set<std::string> dirty;
double dirtyAt = 0;
std::string saveDir() { return app::dataDir() + "saves/"; }
std::string enc(const std::string &k) { std::string o; char b[4]; for (unsigned char c : k) if (isalnum(c) || c == '.' || c == '-' || c == '_') o += (char)c; else { snprintf(b, sizeof b, "%%%02x", c); o += b; } return o; }
std::string dec(const std::string &k) { std::string o; for (size_t i = 0; i < k.size(); i++) if (k[i] == '%' && i + 2 < k.size()) { o += (char)strtol(k.substr(i + 1, 2).c_str(), nullptr, 16); i += 2; } else o += k[i]; return o; }
void loadSaves() {
  std::error_code e;
  std::filesystem::create_directories(std::filesystem::u8path(saveDir()), e);
  for (auto &f : std::filesystem::directory_iterator(std::filesystem::u8path(saveDir()), e)) { std::string n = f.path().filename().u8string(), v; if (n.size() > 4 && n.substr(n.size() - 4) == ".new") continue; if (app::readDisk(saveDir() + n, v)) kept[0][dec(n)] = v; }
}
void flushSaves() {
  for (auto &k : dirty) { auto i = kept[0].find(k); if (i == kept[0].end()) { std::error_code e; std::filesystem::remove(std::filesystem::u8path(saveDir() + enc(k)), e); } else if (!app::writeDisk(saveDir() + enc(k), i->second)) app::log("could not save %s", k.c_str()); }
  dirty.clear();
}

// ---- calling the game
SHRuntime *shr = nullptr;
vm::Runtime *rtp = nullptr;
struct V { int k; double n; std::string s; V(double d) : k(0), n(d) {} V(int d) : k(0), n(d) {} V(float d) : k(0), n(d) {} V(bool b) : k(1), n(b) {} V(const char *c) : k(2), n(0), s(c) {} V(const std::string &c) : k(2), n(0), s(c) {} };
void failed(vm::Runtime &rt, const char *where) {
  struct : vm::Locals { vm::PinnedValue<> x; } lv;
  vm::LocalsRAII r(rt, &lv);
  lv.x = rt.getThrownValue();
  rt.clearThrownValue();
  std::string s;
  llvh::raw_string_ostream os(s);
  rt.printException(os, lv.x);
  rt.clearThrownValue();
  os.flush();
  app::log("ERROR in %s: %s", where, s.c_str());
}
void jobs() {
  auto &rt = *rtp;
  for (int i = 0; i < 100; i++) if (rt.drainJobs() == vm::ExecutionStatus::EXCEPTION) failed(rt, "a promise"); else break;
  rt.clearKeptObjects();
}
bool call(const char *name, std::initializer_list<V> args) {
  auto &rt = *rtp;
  struct : vm::Locals { vm::PinnedValue<vm::SymbolID> n; vm::PinnedValue<vm::Callable> f; vm::PinnedValue<> a[10]; } lv;
  vm::LocalsRAII r(rt, &lv);
  lv.n = rt.ignoreAllocationFailure(rt.getIdentifierTable().getSymbolID(rt, llvh::createASCIIRef(name)));
  auto got = vm::JSObject::getNamed_RJS(rt.getGlobal(), rt, *lv.n);
  if (got == vm::ExecutionStatus::EXCEPTION || !vm::vmisa<vm::Callable>(got->getHermesValue())) { rt.clearThrownValue(); return false; }
  lv.f.castAndSetHermesValue<vm::Callable>(got->getHermesValue());
  uint32_t n = 0;
  for (auto &a : args) {
    if (n == 10) break;
    if (a.k == 2) { auto s = str(rt, a.s); if (s == vm::ExecutionStatus::EXCEPTION) { rt.clearThrownValue(); return false; } lv.a[n++] = *s; }
    else lv.a[n++] = a.k ? vm::HermesValue::encodeBoolValue(a.n != 0) : vm::HermesValue::encodeUntrustedNumberValue(a.n);
  }
  bool res = false;
  {
    vm::ScopedNativeCallFrame fr(rt, n, lv.f.getHermesValue(), vm::HermesValue::encodeUndefinedValue(), vm::HermesValue::encodeUndefinedValue());
    if (fr.overflowed()) return false;
    for (uint32_t i = 0; i < n; i++) fr->getArgRef((int32_t)i) = lv.a[i].getHermesValue();
    auto o = vm::Callable::call(lv.f, rt);
    if (o == vm::ExecutionStatus::EXCEPTION) failed(rt, name);
    else res = o->getHermesValue().isBool() && o->getHermesValue().getBool();
  }
  jobs();
  return res;
}

// ---- what the game asks of the program
#define FN(name) Ret name(void *, vm::Runtime &rt)
bool locked = false, hiddenNow = false, full = false, lockChanged = false;
std::string testShot;
void setLock(bool on) { if (on == locked) return; locked = on; SDL_SetRelativeMouseMode(on ? SDL_TRUE : SDL_FALSE); lockChanged = true; }
FN(hLog) { Args a(rt); std::string s = a.str(1); app::log("%s%.3900s", a.i(0) == 2 ? "ERROR " : a.i(0) == 1 ? "warning " : "", s.c_str()); return undef(); }
FN(hNow) { (void)rt; return num(app::now()); }
FN(hLock) { Args a(rt); setLock(a.b(0)); return undef(); }
FN(hLocked) { (void)rt; return truth(locked); }
FN(hFull) { Args a(rt); int k = a.i(0); if (k < 2 && (k == 1) != full) { full = k == 1; SDL_SetWindowFullscreen(app::window, full ? SDL_WINDOW_FULLSCREEN_DESKTOP : 0); } return truth(full); }
FN(hHidden) { (void)rt; return truth(hiddenNow); }
FN(hView) { Args a(rt); return num(a.i(0) == 0 ? page::vw : a.i(0) == 1 ? page::vh : app::scale); }
FN(hOs) {
#ifdef _WIN32
  return str(rt, "Windows NT 10.0; Win64; x64");
#else
  return str(rt, phone::on ? phone::os() : "X11; Linux x86_64");
#endif
}
FN(hCores) { (void)rt; return num(SDL_GetCPUCount()); }
FN(hArgs) { const char *e = SDL_getenv("SF_QUERY"); return str(rt, e ? e : ""); }
FN(hReload) { (void)rt; app::reload = true; return undef(); }
FN(hBrowse) { Args a(rt); std::string u = a.str(0); if (u.compare(0, 8, "https://") == 0) SDL_OpenURL(u.c_str()); return undef(); }
FN(hClip) { Args a(rt); if (a.isStr(0)) { SDL_SetClipboardText(a.str(0).c_str()); return undef(); } char *t = SDL_GetClipboardText(); std::string s = t ? t : ""; SDL_free(t); return str(rt, s); }
FN(hRandom) { Args a(rt); Bytes b = a.bytes(0); static std::random_device d; for (size_t i = 0; i < b.n; i++) b.p[i] = (uint8_t)d(); return undef(); }
FN(hEnc) { Args a(rt); std::string s = a.str(0); return buffer(rt, s.data(), s.size()); }
FN(hDec) { Args a(rt); Bytes b = a.bytes(0); return str(rt, std::string((char *)b.p, b.n)); }
FN(hFile) { Args a(rt); std::string s; if (!app::readFile(a.str(0), s)) return nul(); return buffer(rt, s.data(), s.size()); }
FN(sGet) { Args a(rt); auto &m = kept[a.i(0) & 1]; auto i = m.find(a.str(1)); return i == m.end() ? nul() : str(rt, i->second); }
FN(sSet) { Args a(rt); int k = a.i(0) & 1; std::string n = a.str(1); if (a.none(2)) { if (!kept[k].erase(n)) return undef(); } else { std::string v = a.str(2); auto i = kept[k].find(n); if (i != kept[k].end() && i->second == v) return undef(); kept[k][n] = v; } if (!k) { if (dirty.empty()) dirtyAt = app::now(); dirty.insert(n); } return undef(); }
FN(sKeys) { Args a(rt); std::string s; for (auto &q : kept[a.i(0) & 1]) s += (s.empty() ? "" : "\n") + q.first; return str(rt, s); }
std::string picked;
FN(hPick) {
  picked.clear();
#ifdef _WIN32
  wchar_t f[2048] = L"";
  OPENFILENAMEW o{};
  o.lStructSize = sizeof o; o.lpstrFile = f; o.nMaxFile = 2048; o.lpstrFilter = L"Add-ons (*.json)\0*.json\0All files\0*.*\0"; o.Flags = OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR;
  if (!GetOpenFileNameW(&o)) return nul();
  std::string p = std::filesystem::path(f).u8string();
  if (!app::readDisk(p, picked)) return nul();
  return str(rt, std::filesystem::path(f).filename().u8string());
#else
  return truth(phone::pick());  // (true: it comes later, see __picked)
#endif
}
FN(hTouch) { (void)rt; return truth(phone::on); }
// the game controller: the one plugged in or paired last. SDL knows how each model is laid out.
SDL_GameController *pad = nullptr;
void padFind() {
  if (pad && !SDL_GameControllerGetAttached(pad)) { SDL_GameControllerClose(pad); pad = nullptr; }
  for (int i = SDL_NumJoysticks() - 1; i >= 0 && !pad; i--) if (SDL_IsGameController(i)) pad = SDL_GameControllerOpen(i);
}
FN(hPad) {
  Args a(rt);
  int i = a.i(0);
  if (!pad) return num(0);
  if (i == 0) return num(1);
  if (i <= 6) { double v = SDL_GameControllerGetAxis(pad, (SDL_GameControllerAxis)(SDL_CONTROLLER_AXIS_LEFTX + i - 1)) / 32767.0; return num(v < -1 ? -1 : v); }
  // (in the order a browser numbers them; the triggers, 6 and 7, are axes)
  static const int B[17] = {SDL_CONTROLLER_BUTTON_A, SDL_CONTROLLER_BUTTON_B, SDL_CONTROLLER_BUTTON_X, SDL_CONTROLLER_BUTTON_Y, SDL_CONTROLLER_BUTTON_LEFTSHOULDER, SDL_CONTROLLER_BUTTON_RIGHTSHOULDER, -1, -1, SDL_CONTROLLER_BUTTON_BACK, SDL_CONTROLLER_BUTTON_START, SDL_CONTROLLER_BUTTON_LEFTSTICK, SDL_CONTROLLER_BUTTON_RIGHTSTICK, SDL_CONTROLLER_BUTTON_DPAD_UP, SDL_CONTROLLER_BUTTON_DPAD_DOWN, SDL_CONTROLLER_BUTTON_DPAD_LEFT, SDL_CONTROLLER_BUTTON_DPAD_RIGHT, SDL_CONTROLLER_BUTTON_GUIDE};
  int m = 0;
  for (int k = 0; k < 17; k++) if (B[k] >= 0 && SDL_GameControllerGetButton(pad, (SDL_GameControllerButton)B[k])) m |= 1 << k;
  return num(m);
}
FN(hVibrate) { Args a(rt); std::vector<int> ms; if (a.v(0).isNumber()) ms.push_back(a.i(0)); else for (double d : a.nums(0)) ms.push_back((int)d); if (phone::on) phone::vibrate(ms); return truth(phone::on); }
// which way is up, from the motion sensor, while the game wants it
SDL_Sensor *tilt = nullptr;
FN(hTilt) {
  Args a(rt);
  if (!a.b(0)) { if (tilt) SDL_SensorClose(tilt); tilt = nullptr; return undef(); }
  if (tilt || SDL_InitSubSystem(SDL_INIT_SENSOR) != 0) return undef();
  for (int i = 0; i < SDL_NumSensors() && !tilt; i++) if (SDL_SensorGetDeviceType(i) == SDL_SENSOR_ACCEL) tilt = SDL_SensorOpen(i);
  if (!tilt) app::log("no motion sensor: %s", SDL_GetError());
  return undef();
}
FN(hPickRead) { return buffer(rt, picked.data(), picked.size()); }
net::Msg msg;
FN(hHttp) { Args a(rt); Bytes b = a.bytes(3); return num(net::http(a.str(0), a.str(1), a.str(2), std::string((char *)b.p, b.n))); }
FN(hWs) { Args a(rt); return num(net::ws(a.str(0))); }
FN(hWsSend) { Args a(rt); if (a.isStr(1)) net::wsSend(a.i(0), a.str(1), true); else { Bytes b = a.bytes(1); net::wsSend(a.i(0), std::string((char *)b.p, b.n), false); } return undef(); }
FN(hWsClose) { Args a(rt); net::wsClose(a.i(0), a.i(1)); return undef(); }
FN(netNext) { (void)rt; return num(net::next(msg) ? msg.kind : 0); }
FN(netId) { (void)rt; return num(msg.id); }
FN(netStatus) { (void)rt; return num(msg.status); }
FN(netHead) { return str(rt, msg.head); }
FN(netBody) { return buffer(rt, msg.body.data(), msg.body.size()); }
FN(hShot) { Args a(rt); testShot = a.str(0); return undef(); }
FN(hQuit) { (void)rt; app::quitting = true; return undef(); }
void installHost(vm::Runtime &rt) {
  Api n(rt, "__n");
  n.fn("log", hLog); n.fn("now", hNow); n.fn("lock", hLock); n.fn("locked", hLocked); n.fn("full", hFull); n.fn("hidden", hHidden); n.fn("view", hView); n.fn("os", hOs); n.fn("cores", hCores); n.fn("args", hArgs); n.fn("reload", hReload); n.fn("browse", hBrowse); n.fn("clip", hClip);
  n.fn("random", hRandom); n.fn("enc", hEnc); n.fn("dec", hDec); n.fn("file", hFile); n.fn("sGet", sGet); n.fn("sSet", sSet); n.fn("sKeys", sKeys); n.fn("pick", hPick); n.fn("pickRead", hPickRead); n.fn("http", hHttp); n.fn("ws", hWs); n.fn("wsSend", hWsSend); n.fn("wsClose", hWsClose);
  n.fn("netNext", netNext); n.fn("netId", netId); n.fn("netStatus", netStatus); n.fn("netHead", netHead); n.fn("netBody", netBody); n.fn("shot", hShot); n.fn("quit", hQuit); n.fn("touch", hTouch); n.fn("pad", hPad); n.fn("vibrate", hVibrate); n.fn("tilt", hTilt);
}

// ---- input
struct Key { SDL_Scancode s; const char *code; const char *key; };
const Key KEYS[] = {{SDL_SCANCODE_SPACE, "Space", " "}, {SDL_SCANCODE_RETURN, "Enter", "Enter"}, {SDL_SCANCODE_ESCAPE, "Escape", "Escape"}, {SDL_SCANCODE_TAB, "Tab", "Tab"}, {SDL_SCANCODE_BACKSPACE, "Backspace", "Backspace"}, {SDL_SCANCODE_DELETE, "Delete", "Delete"}, {SDL_SCANCODE_INSERT, "Insert", "Insert"}, {SDL_SCANCODE_HOME, "Home", "Home"}, {SDL_SCANCODE_END, "End", "End"}, {SDL_SCANCODE_PAGEUP, "PageUp", "PageUp"}, {SDL_SCANCODE_PAGEDOWN, "PageDown", "PageDown"},
  {SDL_SCANCODE_LEFT, "ArrowLeft", "ArrowLeft"}, {SDL_SCANCODE_RIGHT, "ArrowRight", "ArrowRight"}, {SDL_SCANCODE_UP, "ArrowUp", "ArrowUp"}, {SDL_SCANCODE_DOWN, "ArrowDown", "ArrowDown"}, {SDL_SCANCODE_LSHIFT, "ShiftLeft", "Shift"}, {SDL_SCANCODE_RSHIFT, "ShiftRight", "Shift"}, {SDL_SCANCODE_LCTRL, "ControlLeft", "Control"}, {SDL_SCANCODE_RCTRL, "ControlRight", "Control"}, {SDL_SCANCODE_LALT, "AltLeft", "Alt"}, {SDL_SCANCODE_RALT, "AltRight", "Alt"}, {SDL_SCANCODE_CAPSLOCK, "CapsLock", "CapsLock"},
  {SDL_SCANCODE_MINUS, "Minus", nullptr}, {SDL_SCANCODE_EQUALS, "Equal", nullptr}, {SDL_SCANCODE_LEFTBRACKET, "BracketLeft", nullptr}, {SDL_SCANCODE_RIGHTBRACKET, "BracketRight", nullptr}, {SDL_SCANCODE_BACKSLASH, "Backslash", nullptr}, {SDL_SCANCODE_SEMICOLON, "Semicolon", nullptr}, {SDL_SCANCODE_APOSTROPHE, "Quote", nullptr}, {SDL_SCANCODE_GRAVE, "Backquote", nullptr}, {SDL_SCANCODE_COMMA, "Comma", nullptr}, {SDL_SCANCODE_PERIOD, "Period", nullptr}, {SDL_SCANCODE_SLASH, "Slash", nullptr},
  {SDL_SCANCODE_KP_ENTER, "NumpadEnter", "Enter"}, {SDL_SCANCODE_KP_PLUS, "NumpadAdd", "+"}, {SDL_SCANCODE_KP_MINUS, "NumpadSubtract", "-"}, {SDL_SCANCODE_KP_MULTIPLY, "NumpadMultiply", "*"}, {SDL_SCANCODE_KP_DIVIDE, "NumpadDivide", "/"}, {SDL_SCANCODE_KP_PERIOD, "NumpadDecimal", "."}, {SDL_SCANCODE_KP_0, "Numpad0", "0"}};
int modsNow() { auto m = SDL_GetModState(); return (m & KMOD_CTRL ? 1 : 0) | (m & KMOD_SHIFT ? 2 : 0) | (m & KMOD_ALT ? 4 : 0); }
void keyNames(const SDL_Keysym &k, std::string &code, std::string &key) {
  auto s = k.scancode;
  if (s >= SDL_SCANCODE_A && s <= SDL_SCANCODE_Z) code = std::string("Key") + (char)('A' + s - SDL_SCANCODE_A);
  else if (s >= SDL_SCANCODE_1 && s <= SDL_SCANCODE_9) code = std::string("Digit") + (char)('1' + s - SDL_SCANCODE_1);
  else if (s == SDL_SCANCODE_0) code = "Digit0";
  else if (s >= SDL_SCANCODE_F1 && s <= SDL_SCANCODE_F12) code = key = "F" + std::to_string(s - SDL_SCANCODE_F1 + 1);
  else if (s >= SDL_SCANCODE_KP_1 && s <= SDL_SCANCODE_KP_9) { code = std::string("Numpad") + (char)('1' + s - SDL_SCANCODE_KP_1); key = std::string(1, (char)('1' + s - SDL_SCANCODE_KP_1)); }
  else for (auto &q : KEYS) if (q.s == s) { code = q.code; if (q.key) key = q.key; break; }
  if (key.empty() && k.sym > 32 && k.sym < 127) { char c = (char)k.sym; if ((SDL_GetModState() & KMOD_SHIFT) != 0) { static const char *a = "`1234567890-=[]\\;',./", *b = "~!@#$%^&*()_+{}|:\"<>?"; if (c >= 'a' && c <= 'z') c = (char)(c - 32); else if (const char *p = strchr(a, c)) c = b[p - a]; } key = std::string(1, c); }
  if (key.empty()) key = "Unidentified";
}
float mx = 0, my = 0;
Node *sliding = nullptr;
int slidingId = 0;
const Str *attr(Node *n, const char *k) { return page::getAttr(n, page::intern(k)); }
bool isType(Node *n, const char *t) { const Str *v = n && n->tag == page::tagInput ? attr(n, "type") : nullptr; return v && *v == t; }
bool typing(Node *n) { return n && !n->disabled && (n->tag == page::tagTextarea || (n->tag == page::tagInput && !isType(n, "checkbox") && !isType(n, "range") && !isType(n, "file") && !isType(n, "color") && !isType(n, "button"))); }
void slide(Node *n, bool end) {
  float x, y, w, h;
  page::rect(n, x, y, w, h);
  auto g = [&](const char *k, double d) { const Str *v = attr(n, k); return v && !v->empty() ? atof(v->c_str()) : d; };
  double lo = g("min", 0), hi = g("max", 100), st = g("step", 1), t = w > 16 ? std::min(1.0, std::max(0.0, (double)(mx - x - 8) / (w - 16))) : 0, v = lo + (hi - lo) * t;
  if (st > 0) v = lo + std::round((v - lo) / st) * st;
  v = std::min(hi, std::max(lo, v));
  char b[40];
  snprintf(b, sizeof b, "%.10g", v);
  bool moved = n->value != b;
  if (moved) { n->value = b; n->valueSet = true; }
  if (end) call("__input", {n->id, true}); else if (moved) call("__input", {n->id, false});
}
void hover() {
  Node *n = locked ? nullptr : page::hit(mx, my);
  if (n != page::hover) { int a = page::hover ? page::hover->id : 0, b = n ? n->id : 0; page::setHover(n); if (n) n->wrapped = true; call("__hover", {a, b}); }
  static SDL_Cursor *cur[5] = {};
  static int was = 0;
  int c = 0;
  for (Node *p = page::hover; p; p = p->parent) if (p->s.cursor) { c = p->s.cursor; break; }
  if (c != was) { was = c; static const SDL_SystemCursor K[5] = {SDL_SYSTEM_CURSOR_ARROW, SDL_SYSTEM_CURSOR_HAND, SDL_SYSTEM_CURSOR_ARROW, SDL_SYSTEM_CURSOR_IBEAM, SDL_SYSTEM_CURSOR_CROSSHAIR}; if (!cur[c]) cur[c] = SDL_CreateSystemCursor(K[c]); SDL_SetCursor(cur[c]); SDL_ShowCursor(c == 2 ? SDL_DISABLE : SDL_ENABLE); }
}
void changed(Node *n) { page::dirtyLayout(n); call("__input", {n->id, false}); }
void typeIn(Node *n, const std::string &t) {
  const Str *m = attr(n, "maxlength");
  std::string add = t;
  if (n->tag != page::tagTextarea) add.erase(std::remove_if(add.begin(), add.end(), [](char c) { return c == '\n' || c == '\r'; }), add.end());
  if (m && !m->empty()) { auto count = [](const std::string &s) { size_t k = 0; for (unsigned char c : s) if ((c & 0xC0) != 0x80) k++; return k; }; size_t lim = (size_t)atoi(m->c_str()), have = count(n->value); while (!add.empty() && have + count(add) > lim) { size_t k = add.size() - 1; while (k > 0 && ((unsigned char)add[k] & 0xC0) == 0x80) k--; add.resize(k); } }
  if (add.empty()) return;
  n->caret = std::min(n->caret, (int)n->value.size());
  n->value.insert((size_t)n->caret, add);
  n->valueSet = true;
  n->caret += (int)add.size();
  changed(n);
}
bool editKey(Node *n, const SDL_Keysym &k) {
  auto &v = n->value;
  int &c = n->caret;
  c = std::min(c, (int)v.size());
  auto back = [&](int i) { if (i > 0) i--; while (i > 0 && ((unsigned char)v[i] & 0xC0) == 0x80) i--; return i; };
  auto on = [&](int i) { if (i < (int)v.size()) i++; while (i < (int)v.size() && ((unsigned char)v[i] & 0xC0) == 0x80) i++; return i; };
  bool ctrl = (SDL_GetModState() & KMOD_CTRL) != 0;
  switch (k.sym) {
    case SDLK_BACKSPACE: { int a = ctrl ? 0 : back(c); if (a != c) { v.erase(a, c - a); c = a; n->valueSet = true; changed(n); } return true; }
    case SDLK_DELETE: { int a = on(c); if (a != c) { v.erase(c, a - c); n->valueSet = true; changed(n); } return true; }
    case SDLK_LEFT: c = back(c); return true;
    case SDLK_RIGHT: c = on(c); return true;
    case SDLK_HOME: c = 0; return true;
    case SDLK_END: c = (int)v.size(); return true;
    case SDLK_RETURN: if (n->tag == page::tagTextarea) typeIn(n, "\n"); return true;
    case SDLK_v: if (ctrl) { char *t = SDL_GetClipboardText(); if (t) typeIn(n, t); SDL_free(t); } return true;
    case SDLK_c: if (ctrl) SDL_SetClipboardText(v.c_str()); return true;
    case SDLK_x: if (ctrl) { SDL_SetClipboardText(v.c_str()); v.clear(); c = 0; n->valueSet = true; changed(n); } return true;
    default: return false;
  }
}
// a mouse button (or a tap) at mx, my
void button(bool down, int b, int held) {
  if (page::openSelect) {
    if (!down) return;
    float x, y, w, rh;
    int n;
    Node *s = page::openSelect;
    if (page::openRect(x, y, w, rh, n) && mx >= x && mx < x + w && my >= y && my < y + rh * n) { Str v; if (page::pickOpen((int)((my - y) / rh), v) && v != s->value) { s->value = v; s->valueSet = true; page::openSelect = nullptr; page::dirtyLayout(s); call("__input", {s->id, true}); } }
    page::openSelect = nullptr;
    return;
  }
  Node *n = page::hover;
  if (n) n->wrapped = true;
  int id = n ? n->id : 0;
  if (b == 0) page::setActive(down ? n : nullptr);
  bool stop = call("__mouse", {down ? "mousedown" : "mouseup", id, mx, my, b, held, modsNow(), 0, 0});
  n = page::node(id);
  if (!down && slidingId) { if (Node *q = page::node(slidingId)) slide(q, true); slidingId = 0; }
  if (down && b == 0 && !stop && n && !n->disabled && !locked) {
    if (n->tag == page::tagSelect) { page::openSelect = n; page::openHot = -1; }
    if (isType(n, "range")) { slidingId = id; slide(n, false); }
    if (typing(n)) n->caret = (int)n->value.size();
  }
}

// ---- fingers. Each touch goes to the game first (the stick, the look area and the buttons take theirs); one the game
// doesn't take works the page: a tap clicks, a drag scrolls (and glides on when let go) or moves a slider
struct Finger { SDL_FingerID sid; int id; };
std::vector<Finger> fingers;
struct { int id = 0; bool scroll = false; int slider = 0; float x0 = 0, y0 = 0, x = 0, y = 0, vx = 0, vy = 0; double t = 0; int over = 0; } tap;
bool scrollFrom(int id, float dx, float dy) {
  bool any = false;
  if (page::openSelect) return false;
  if (dy != 0) for (Node *p = page::node(id); p; p = p->parent) if (p->tag && page::scrollBy(p, 0, dy)) { any = true; break; }
  if (dx != 0) for (Node *p = page::node(id); p; p = p->parent) if (p->tag && page::scrollBy(p, dx, 0)) { any = true; break; }
  return any;
}
void finger(Uint32 type, const SDL_TouchFingerEvent &f) {
  float x = f.x * page::vw, y = f.y * page::vh;
  auto it = std::find_if(fingers.begin(), fingers.end(), [&](const Finger &q) { return q.sid == f.fingerId; });
  double t = app::now();
  if (type == SDL_FINGERDOWN) {
    static int next = 1;
    if (it != fingers.end()) return;
    int id = next++;
    fingers.push_back({f.fingerId, id});
    Node *n = page::hit(x, y);
    if (n) n->wrapped = true;
    int over = n ? n->id : 0;
    if (page::openSelect ? false : call("__touch", {"touchstart", over, id, x, y})) return;
    if (tap.id) return;
    tap = {};
    tap.id = id; tap.x0 = tap.x = x; tap.y0 = tap.y = y; tap.t = t; tap.over = over;
    if (!page::openSelect && (n = page::node(over))) { page::setActive(n); if (isType(n, "range") && !n->disabled) tap.slider = over; }
    return;
  }
  if (it == fingers.end()) return;
  int id = it->id;
  if (type == SDL_FINGERMOTION) {
    call("__touch", {"touchmove", 0, id, x, y});
    if (id != tap.id) return;
    float dx = x - tap.x, dy = y - tap.y;
    if (!tap.scroll && !slidingId) {
      if (std::hypot(x - tap.x0, y - tap.y0) < 8) return;
      page::setActive(nullptr);
      if (tap.slider && std::fabs(x - tap.x0) > std::fabs(y - tap.y0)) slidingId = tap.slider; else tap.scroll = true;
    }
    mx = x; my = y;
    if (slidingId) { if (Node *n = page::node(slidingId)) slide(n, false); }
    else {
      scrollFrom(tap.over, -dx, -dy);
      float dt = (float)std::max(1.0, t - tap.t), k = std::min(1.f, dt / 40);
      tap.vx += (dx / dt - tap.vx) * k; tap.vy += (dy / dt - tap.vy) * k;
    }
    tap.x = x; tap.y = y; tap.t = t;
    return;
  }
  fingers.erase(it);
  call("__touch", {"touchend", 0, id, x, y});
  if (id != tap.id) return;
  page::setActive(nullptr);
  if (slidingId) { if (Node *n = page::node(slidingId)) slide(n, true); slidingId = 0; }
  else if (!tap.scroll) {
    mx = tap.x0; my = tap.y0;
    if (!page::openSelect) hover();
    bool open = page::openSelect != nullptr;
    button(true, 0, 1);
    if (!open) button(false, 0, 0);
    if (typing(page::focus)) SDL_StartTextInput();
  }
  if (!tap.scroll || t - tap.t > 80) tap.vx = tap.vy = 0;
  tap.id = 0; tap.t = t;
}
void glide() {
  if (tap.id || (tap.vx == 0 && tap.vy == 0)) return;
  double t = app::now(), dt = std::min(50.0, t - tap.t);
  tap.t = t;
  if (!scrollFrom(tap.over, -tap.vx * (float)dt, -tap.vy * (float)dt)) tap.vx = tap.vy = 0;
  float k = std::exp(-(float)dt / 325);
  tap.vx *= k; tap.vy *= k;
  if (std::fabs(tap.vx) + std::fabs(tap.vy) < 0.02f) tap.vx = tap.vy = 0;
}
// the phone's keyboard is there while something is being typed in
void keyboard() {
  Node *n = typing(page::focus) ? page::focus : nullptr;
  static int was = 0;
  int id = n ? n->id : 0;
  if (id == was) return;
  was = id;
  if (!n) { SDL_StopTextInput(); return; }
  float x, y, w, h;
  page::rect(n, x, y, w, h);
  int ww = 1, wh = 1;
  SDL_GetWindowSize(app::window, &ww, &wh);
  SDL_Rect r{(int)(x * ww / page::vw), (int)(y * wh / page::vh), (int)(w * ww / page::vw), (int)(h * wh / page::vh)};
  SDL_SetTextInputRect(&r);
  SDL_StartTextInput();
}
// the app goes out of sight, or comes back: the system asks for this at once
void away(bool gone) {
  if (gone == hiddenNow) return;
  hiddenNow = gone;
  call("__win", {"visibilitychange"});
  if (gone) { call("__win", {"pagehide"}); flushSaves(); }
}
int SDLCALL watch(void *, SDL_Event *e) {
#ifdef SF_IOS
  // (an iPad's window can lose the focus and still be in sight: only save then, and stop when it's really gone)
  if (e->type == SDL_APP_WILLENTERBACKGROUND && rtp) flushSaves();
  if (e->type == SDL_APP_DIDENTERBACKGROUND && rtp) away(true);
#else
  if (e->type == SDL_APP_WILLENTERBACKGROUND && rtp) away(true);
#endif
  if (e->type == SDL_APP_TERMINATING) app::quitting = true;
  return 1;
}

int buttons(Uint32 s) { return (s & SDL_BUTTON_LMASK ? 1 : 0) | (s & SDL_BUTTON_RMASK ? 2 : 0) | (s & SDL_BUTTON_MMASK ? 4 : 0); }
void event(const SDL_Event &e) {
  static int mw = 1, mh = 1;
  float k = 1;
  if (phone::on && ((e.type >= SDL_MOUSEMOTION && e.type <= SDL_MOUSEBUTTONUP) && e.motion.which == SDL_TOUCH_MOUSEID)) return;
  auto place = [&](int x, int y) { SDL_GetWindowSize(app::window, &mw, &mh); mx = (float)x * app::winW / mw / app::scale; my = (float)y * app::winH / mh / app::scale; };
  auto lockGone = [&] { if (lockChanged) { lockChanged = false; call("__win", {"pointerlockchange"}); } };
  switch (e.type) {
    case SDL_QUIT: app::quitting = true; break;
    case SDL_FINGERDOWN: case SDL_FINGERUP: case SDL_FINGERMOTION: if (phone::on) finger(e.type, e.tfinger); break;
    case SDL_APP_DIDENTERFOREGROUND: away(false); break;
    case SDL_RENDER_DEVICE_RESET: app::log("the graphics were reset"); app::quitting = true; break;
    case SDL_DROPFILE: {
      std::string p = e.drop.file ? e.drop.file : "";
      SDL_free(e.drop.file);
      if (app::readDisk(p, picked)) call("__picked", {std::filesystem::u8path(p).filename().u8string()});
      break;
    }
    case SDL_SENSORUPDATE: {
      static float up[3] = {0, 0, 0};
      for (int i = 0; i < 3; i++) up[i] += (e.sensor.data[i] - up[i]) * 0.25f;
      float l = std::sqrt(up[0] * up[0] + up[1] * up[1] + up[2] * up[2]);
      if (l < 1) break;
      auto o = SDL_GetDisplayOrientation(0);
      call("__tilt", {up[0] / l, up[1] / l, up[2] / l, o == SDL_ORIENTATION_LANDSCAPE ? 90 : o == SDL_ORIENTATION_LANDSCAPE_FLIPPED ? 270 : o == SDL_ORIENTATION_PORTRAIT_FLIPPED ? 180 : 0});
      break;
    }
    case SDL_WINDOWEVENT:
      if (e.window.event == SDL_WINDOWEVENT_SIZE_CHANGED || e.window.event == SDL_WINDOWEVENT_DISPLAY_CHANGED) { app::measure(); page::restyleAll(); call("__win", {"resize"}); }
      if (phone::on) break;  // (a phone says when the app goes: SDL_APP_...)
      if (e.window.event == SDL_WINDOWEVENT_FOCUS_LOST) { setLock(false); lockGone(); call("__win", {"blur"}); }
      if (e.window.event == SDL_WINDOWEVENT_FOCUS_GAINED) call("__win", {"focus"});
      if (e.window.event == SDL_WINDOWEVENT_MINIMIZED && !hiddenNow) { hiddenNow = true; call("__win", {"visibilitychange"}); }
      if (e.window.event == SDL_WINDOWEVENT_RESTORED && hiddenNow) { hiddenNow = false; call("__win", {"visibilitychange"}); }
      break;
    case SDL_MOUSEMOTION: {
      if (!locked) { place(e.motion.x, e.motion.y); if (page::openSelect) { float x, y, w, rh; int n; if (page::openRect(x, y, w, rh, n) && mx >= x && mx < x + w && my >= y && my < y + rh * n) page::openHot = (int)((my - y) / rh); break; } hover(); }
      if (slidingId) { if (Node *n = page::node(slidingId)) slide(n, false); break; }
      k = 1 / app::scale;
      if (page::hover) page::hover->wrapped = true;
      call("__mouse", {"mousemove", page::hover ? page::hover->id : 0, mx, my, 0, buttons(e.motion.state), modsNow(), locked ? e.motion.xrel * k : e.motion.xrel * k, e.motion.yrel * k});
      break;
    }
    case SDL_MOUSEBUTTONDOWN: case SDL_MOUSEBUTTONUP: {
      bool down = e.type == SDL_MOUSEBUTTONDOWN;
      if (!locked) { place(e.button.x, e.button.y); hover(); }
      button(down, e.button.button == SDL_BUTTON_LEFT ? 0 : e.button.button == SDL_BUTTON_RIGHT ? 2 : e.button.button == SDL_BUTTON_MIDDLE ? 1 : e.button.button - 1, buttons(SDL_GetMouseState(nullptr, nullptr)));
      break;
    }
    case SDL_MOUSEWHEEL: {
      float d = -e.wheel.preciseY * 100;
      if (page::openSelect) { page::openSelect = nullptr; break; }
      int id = page::hover ? page::hover->id : 0;
      bool stop = call("__wheel", {id, mx, my, e.wheel.preciseX * 100.0, d, modsNow()});
      if (!stop && !locked) { for (Node *p = page::node(id); p; p = p->parent) if (p->tag && page::scrollBy(p, 0, d)) break; }
      break;
    }
    case SDL_CONTROLLERDEVICEADDED: case SDL_CONTROLLERDEVICEREMOVED: padFind(); break;
    case SDL_KEYDOWN: case SDL_KEYUP: {
      bool down = e.type == SDL_KEYDOWN;
      if (down && !e.key.repeat && (e.key.keysym.sym == SDLK_F11 || (e.key.keysym.sym == SDLK_RETURN && (e.key.keysym.mod & KMOD_ALT)))) { full = !full; SDL_SetWindowFullscreen(app::window, full ? SDL_WINDOW_FULLSCREEN_DESKTOP : 0); break; }
      if (down && e.key.keysym.sym == SDLK_ESCAPE && page::openSelect) { page::openSelect = nullptr; break; }
      // as in a browser: Escape first gives the mouse back
      if (down && e.key.keysym.sym == SDLK_ESCAPE && locked) { setLock(false); lockGone(); break; }
      if (e.key.keysym.sym == SDLK_AC_BACK) {  // the phone's back button
        if (!down) break;
        if (page::openSelect) page::openSelect = nullptr;
        else if (call("__back", {})) app::quitting = true;
        break;
      }
      std::string code, key;
      keyNames(e.key.keysym, code, key);
      if (code.empty()) break;
      bool stop = call(down ? "__key" : "__key", {down ? "keydown" : "keyup", code, key, modsNow(), e.key.repeat != 0});
      if (down && !stop && typing(page::focus)) editKey(page::focus, e.key.keysym);
      break;
    }
    case SDL_TEXTINPUT: if (typing(page::focus) && !(SDL_GetModState() & KMOD_CTRL)) typeIn(page::focus, e.text.text); break;
    default: break;
  }
  lockGone();
}

// ---- a picture of the window, for tests
void shoot(const std::string &path) {
  std::vector<uint8_t> p((size_t)app::winW * app::winH * 4);
  gl.BindFramebuffer(GLC::FRAMEBUFFER, phone::screen());
  gl.PixelStorei(GLC::PACK_ALIGNMENT, 4);
  gl.ReadPixels(0, 0, app::winW, app::winH, GLC::RGBA, GLC::UNSIGNED_BYTE, p.data());
  std::string o = "P6\n" + std::to_string(app::winW) + " " + std::to_string(app::winH) + "\n255\n";
  for (int y = app::winH - 1; y >= 0; y--) for (int x = 0; x < app::winW; x++) o.append((char *)&p[((size_t)y * app::winW + x) * 4], 3);
  app::writeDisk(path, o);
}
char timed[120] = "";
void drawPage(double now) {
  page::animate(now);
  page::flush();
  canvasFlush();
  glPresentAll();
  canvasFilters();
  app::useContext(0);
  gl.BindFramebuffer(GLC::FRAMEBUFFER, phone::screen());
  gl.Viewport(0, 0, app::winW, app::winH);
  gl.Disable(GLC::SCISSOR_TEST);
  gl.ColorMask(true, true, true, true);
  gl.ClearColor(0, 0, 0, 1);
  gl.StencilMask(0xFF);
  gl.Clear(GLC::COLOR_BUFFER_BIT | GLC::STENCIL_BUFFER_BIT);
  nvgBeginFrame(nvg(), page::vw, page::vh, app::scale);
  page::paint(nvg(), now);
  if (app::timing) {
    nvgFontFaceId(nvg(), 0); nvgFontBlur(nvg(), 0); nvgTextLetterSpacing(nvg(), 0); nvgFontSize(nvg(), 11); nvgTextAlign(nvg(), NVG_ALIGN_LEFT | NVG_ALIGN_TOP);
    nvgFillColor(nvg(), nvgRGBA(255, 220, 90, 230)); nvgText(nvg(), phone::inset[3] + 8, 2, timed, nullptr);
  }
  nvgEndFrame(nvg());
}
bool start() {
  std::string html, css;
  app::readFile("index.html", html);
  app::readFile("css/style.css", css);
  page::loadPage(html);
  page::addSheet(css, nullptr);
  auto cfg = hermes::vm::RuntimeConfig::Builder().withMicrotaskQueue(true).withES6Proxy(true).withEnableEval(true).withNativeStackGap(256 * 1024).withMaxNumRegisters(1024 * 1024)
    .withGCConfig(hermes::vm::GCConfig::Builder().withInitHeapSize(128u << 20).withMaxHeapSize(phone::on ? 3u << 29 : 3u << 30).withName("game").build()).build();
  shr = _sh_init(cfg);
  if (!shr) { app::log("the game's runtime did not start"); return false; }
  rtp = &vm::getRuntime(shr);
  installHost(*rtp); installGL(*rtp); installCanvas(*rtp); installDom(*rtp); installAudio(*rtp); installNoise(*rtp);
  for (auto u : {sh_export_page, sh_export_sixth}) {
    SHLegacyValue r;
    double t = app::now();
    if (!_sh_unit_init_guarded(shr, u, &r)) { rtp->setThrownValue(vm::HermesValue::fromRaw(r.raw)); failed(*rtp, "starting"); return u != sh_export_page; }
    app::log("started in %.0f ms", app::now() - t);
    jobs();
  }
  if (const char *t = SDL_getenv("SF_TEST")) { std::string s; if (app::readDisk(t, s)) { static std::string src; src = s; call("__test", {src}); } }
  return true;
}
void stop() {
  net::reset();
  audioReset();
  _sh_done(shr);
  shr = nullptr; rtp = nullptr;
  setLock(false);
  lockChanged = false;
  slidingId = 0;
  glReset();
  canvasReset();
  page::reset();
  page::forgetImages();
  app::dropContexts();
}
}  // namespace

int main(int, char **) {
#ifdef _WIN32
  SetProcessDPIAware();
#endif
  SDL_SetMainReady();
  SDL_SetHint(SDL_HINT_WINDOWS_DPI_AWARENESS, "permonitorv2");
  SDL_SetHint(SDL_HINT_MOUSE_FOCUS_CLICKTHROUGH, "1");
  SDL_SetHint(SDL_HINT_MOUSE_RELATIVE_MODE_WARP, "0");
  SDL_SetHint(SDL_HINT_TOUCH_MOUSE_EVENTS, "0");
  SDL_SetHint(SDL_HINT_ORIENTATIONS, "LandscapeLeft LandscapeRight");
  SDL_SetHint(SDL_HINT_ANDROID_TRAP_BACK_BUTTON, "1");
  SDL_SetHint(SDL_HINT_IOS_HIDE_HOME_INDICATOR, "2");
  SDL_SetHint(SDL_HINT_ACCELEROMETER_AS_JOYSTICK, "0");
  SDL_SetHint(SDL_HINT_AUDIO_CATEGORY, "playback");
#if !defined(__ANDROID__) && !defined(SF_IOS)
  if (phone::on) SDL_SetHint(SDL_HINT_MOUSE_TOUCH_EVENTS, "1");
#endif
  if (SDL_Init(SDL_INIT_VIDEO | SDL_INIT_EVENTS) != 0) { SDL_ShowSimpleMessageBox(SDL_MESSAGEBOX_ERROR, "Sixth Front", SDL_GetError(), nullptr); return 1; }
  if (SDL_InitSubSystem(SDL_INIT_GAMECONTROLLER) != 0) app::log("no controllers: %s", SDL_GetError());
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, app::es ? SDL_GL_CONTEXT_PROFILE_ES : SDL_GL_CONTEXT_PROFILE_CORE);
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 3);
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, app::es ? 0 : 3);
  SDL_GL_SetAttribute(SDL_GL_STENCIL_SIZE, 8);
  SDL_GL_SetAttribute(SDL_GL_DEPTH_SIZE, 0);
  SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER, 1);
  SDL_GL_SetAttribute(SDL_GL_RETAINED_BACKING, 0);  // (every frame draws the whole screen: iOS needn't keep the last one)
#ifdef SF_IOS
  app::timing = true;
#else
  app::timing = SDL_getenv("SF_TIMING") != nullptr;
#endif
  SDL_Rect area{0, 0, 1280, 720};
  SDL_GetDisplayUsableBounds(0, &area);
  int w = std::min(1280, area.w), h = std::min(720, area.h);
  if (const char *e = SDL_getenv("SF_SIZE")) sscanf(e, "%dx%d", &w, &h);
  Uint32 fl = SDL_WINDOW_OPENGL | SDL_WINDOW_RESIZABLE | SDL_WINDOW_ALLOW_HIGHDPI | (SDL_getenv("SF_SIZE") ? 0 : SDL_WINDOW_MAXIMIZED);
#if defined(__ANDROID__) || defined(SF_IOS)
  fl = SDL_WINDOW_OPENGL | SDL_WINDOW_FULLSCREEN_DESKTOP | SDL_WINDOW_ALLOW_HIGHDPI | SDL_WINDOW_BORDERLESS;
#endif
  app::window = SDL_CreateWindow("Sixth Front", SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED, w, h, fl);
  SDL_GLContext g = app::window ? SDL_GL_CreateContext(app::window) : nullptr;
  if (!g) { SDL_ShowSimpleMessageBox(SDL_MESSAGEBOX_ERROR, "Sixth Front", "The game needs a graphics card (and driver) with OpenGL 3.3.", app::window); return 1; }
  app::ctxs.push_back(g);
  app::curCtx = 0;
  if (!loadGL()) { SDL_ShowSimpleMessageBox(SDL_MESSAGEBOX_ERROR, "Sixth Front", "The graphics driver is too old for the game (it needs OpenGL 3.3).", app::window); return 1; }
  app::log("graphics: %s, %s", (const char *)gl.GetString(GLC::RENDERER), (const char *)gl.GetString(GLC::VERSION));
  app::noVsync = SDL_getenv("SF_NOVSYNC") != nullptr;
  if (app::noVsync || SDL_GL_SetSwapInterval(-1) != 0) SDL_GL_SetSwapInterval(app::noVsync ? 0 : 1);
  phone::start();
  app::measure();
  nvgStart();
  loadSaves();
  if (phone::on) SDL_StopTextInput(); else SDL_StartTextInput();
  SDL_AddEventWatch(watch, nullptr);
  SDL_DisableScreenSaver();
  if (!start()) { std::string p = "The game could not start. Details are in " + app::dataDir() + "log.txt"; SDL_ShowSimpleMessageBox(SDL_MESSAGEBOX_ERROR, "Sixth Front", p.c_str(), app::window); return 1; }
  double said = app::now(), scr = 0, pnt = 0, swp = 0, drw = 0, toldAt = said;
  int told = 0;
  int frames = 0;
  bool stats = SDL_getenv("SF_STATS") != nullptr;
  // the loading screen, before the game's long first steps
  drawPage(app::now());
  phone::present();
  SDL_GL_SwapWindow(app::window);
  int shown = 0;
  while (!app::quitting) {
    SDL_Event e;
    while (SDL_PollEvent(&e)) event(e);
    double a = app::now();
    if (hiddenNow) { if (!phone::on) call("__timers", {}); SDL_Delay(50); continue; }
    if (phone::on) { glide(); keyboard(); }
    call("__frame", {});
    if (lockChanged) { lockChanged = false; call("__win", {"pointerlockchange"}); }
    double b = app::now();
    if (app::reload) { app::reload = false; stop(); if (!start()) break; continue; }
    drawPage(app::now());
    if (!testShot.empty()) { shoot(testShot); testShot.clear(); }
    if (!locked && !phone::on) hover();
    double c = app::now();
    phone::present();
    SDL_GL_SwapWindow(app::window);
    // (Android drops the first pictures while it is still sizing the screen: its title stays up until the second)
    if (shown < 2 && ++shown == 2) phone::ready();
    if (!dirty.empty() && app::now() - dirtyAt > 1000) flushSaves();
    scr += b - a; pnt += c - b; frames++;
    if (app::timing) {
      static double s1 = 0, p1 = 0;
      double t = app::now();
      s1 += b - a; p1 += c - b; swp += t - c; told++;
      if (t - toldAt > 500) {
        double d = app::drawMs - drw;
        snprintf(timed, sizeof timed, "%.0f fps   game %.0f   draw %.0f   page %.0f   show %.0f ms   %dx%d", told * 1000 / (t - toldAt), (s1 - d) / told, d / told, p1 / told, swp / told, app::winW, app::winH);
        drw = app::drawMs; s1 = p1 = swp = 0; told = 0; toldAt = t;
      }
    }
    if (stats && c - said > 2000) { app::log("%.0f frames a second: game %.1f ms, page %.1f ms", frames * 1000 / (c - said), scr / frames, pnt / frames); said = c; scr = pnt = 0; frames = 0; }
  }
  call("__win", {"pagehide"});
  flushSaves();
  stop();
  SDL_Quit();
  return 0;
}
