#include "net.h"
#include <atomic>
#include <condition_variable>
#include <deque>
#include <map>
#include <memory>
#include <mutex>
#include <thread>
#ifdef _WIN32
#include <windows.h>
#include <winhttp.h>
#endif

namespace net {
static std::mutex mu;
static std::deque<Msg> q;
static std::atomic<int> nextId{1}, epoch{0};
void put(int ep, Msg m) { if (ep != epoch) return; std::lock_guard<std::mutex> g(mu); q.push_back(std::move(m)); }
bool next(Msg &m) { std::lock_guard<std::mutex> g(mu); if (q.empty()) return false; m = std::move(q.front()); q.pop_front(); return true; }

#ifdef _WIN32
static std::wstring wide(const std::string &s) { int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), nullptr, 0); std::wstring w(n, 0); MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), &w[0], n); return w; }
static std::string thin(const std::wstring &w) { int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), nullptr, 0, nullptr, nullptr); std::string s(n, 0); WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), &s[0], n, nullptr, nullptr); return s; }
static HINTERNET session() {
  static HINTERNET s = [] { HINTERNET h = WinHttpOpen(L"SixthFront", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, nullptr, nullptr, 0); if (!h) h = WinHttpOpen(L"SixthFront", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY, nullptr, nullptr, 0); if (h) WinHttpSetTimeouts(h, 15000, 15000, 30000, 60000); return h; }();
  return s;
}
struct Url { bool tls = true; std::wstring host, path; int port = 443; };
static bool split(std::string u, Url &o) {
  size_t a = u.find("://");
  if (a == std::string::npos) return false;
  std::string k = u.substr(0, a);
  o.tls = k == "https" || k == "wss";
  u = u.substr(a + 3);
  size_t h = u.find('#');
  if (h != std::string::npos) u.resize(h);
  size_t s = u.find_first_of("/?");
  std::string host = u.substr(0, s), path = s == std::string::npos ? "/" : u.substr(s);
  if (path[0] == '?') path = "/" + path;
  o.port = o.tls ? 443 : 80;
  size_t c = host.rfind(':');
  if (c != std::string::npos) { o.port = atoi(host.c_str() + c + 1); host.resize(c); }
  o.host = wide(host); o.path = wide(path);
  return !host.empty();
}
int http(const std::string &method, const std::string &url, const std::string &headers, const std::string &body) {
  int id = nextId++, ep = epoch;
  std::thread([=] {
    Msg m;
    m.kind = 2; m.id = id;
    Url u;
    HINTERNET c = nullptr, r = nullptr;
    if (split(url, u) && session() && (c = WinHttpConnect(session(), u.host.c_str(), (INTERNET_PORT)u.port, 0)) && (r = WinHttpOpenRequest(c, wide(method).c_str(), u.path.c_str(), nullptr, nullptr, nullptr, u.tls ? WINHTTP_FLAG_SECURE : 0))) {
      std::wstring h = wide(headers);
      if (WinHttpSendRequest(r, h.empty() ? nullptr : h.c_str(), (DWORD)-1L, body.empty() ? nullptr : (void *)body.data(), (DWORD)body.size(), (DWORD)body.size(), 0) && WinHttpReceiveResponse(r, nullptr)) {
        DWORD st = 0, n = sizeof st;
        WinHttpQueryHeaders(r, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, nullptr, &st, &n, nullptr);
        m.status = (int)st;
        n = 0;
        WinHttpQueryHeaders(r, WINHTTP_QUERY_RAW_HEADERS_CRLF, nullptr, nullptr, &n, nullptr);
        if (n) { std::wstring w(n / 2, 0); if (WinHttpQueryHeaders(r, WINHTTP_QUERY_RAW_HEADERS_CRLF, nullptr, &w[0], &n, nullptr)) { w.resize(n / 2); m.head = thin(w); } }
        bool ok = true;
        for (;;) { DWORD got = 0; if (!WinHttpQueryDataAvailable(r, &got)) { ok = false; break; } if (!got) break; size_t at = m.body.size(); m.body.resize(at + got); DWORD rd = 0; if (!WinHttpReadData(r, &m.body[at], got, &rd)) { ok = false; break; } m.body.resize(at + rd); if (!rd) break; }
        if (ok) m.kind = 1;
      }
    }
    if (r) WinHttpCloseHandle(r);
    if (c) WinHttpCloseHandle(c);
    put(ep, std::move(m));
  }).detach();
  return id;
}
struct Sock { HINTERNET h = nullptr; std::mutex m; std::condition_variable cv; std::deque<std::pair<bool, std::string>> out; bool closing = false, dead = false; int code = 1000; };
static std::map<int, std::shared_ptr<Sock>> socks;  // (main thread)
int ws(const std::string &url) {
  int id = nextId++, ep = epoch;
  auto s = std::make_shared<Sock>();
  socks[id] = s;
  std::thread([=] {
    Url u;
    HINTERNET c = nullptr, r = nullptr, w = nullptr;
    if (split(url, u) && session() && (c = WinHttpConnect(session(), u.host.c_str(), (INTERNET_PORT)u.port, 0)) && (r = WinHttpOpenRequest(c, L"GET", u.path.c_str(), nullptr, nullptr, nullptr, u.tls ? WINHTTP_FLAG_SECURE : 0)) && WinHttpSetOption(r, WINHTTP_OPTION_UPGRADE_TO_WEB_SOCKET, nullptr, 0) && WinHttpSendRequest(r, nullptr, 0, nullptr, 0, 0, 0) && WinHttpReceiveResponse(r, nullptr)) w = WinHttpWebSocketCompleteUpgrade(r, 0);
    if (r) WinHttpCloseHandle(r);
    int code = 1006;
    if (w) {
      DWORD never = 0;
      WinHttpSetOption(w, WINHTTP_OPTION_RECEIVE_TIMEOUT, &never, sizeof never);
      { std::lock_guard<std::mutex> g(s->m); s->h = w; }
      Msg o; o.kind = 3; o.id = id; put(ep, o);
      std::thread out([s, w] {
        for (;;) {
          std::unique_lock<std::mutex> l(s->m);
          s->cv.wait(l, [&] { return s->dead || s->closing || !s->out.empty(); });
          if (s->dead) return;
          if (s->out.empty()) { int k = s->code; l.unlock(); WinHttpWebSocketShutdown(w, (USHORT)k, nullptr, 0); return; }
          auto m = std::move(s->out.front());
          s->out.pop_front();
          l.unlock();
          if (WinHttpWebSocketSend(w, m.first ? WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE : WINHTTP_WEB_SOCKET_BINARY_MESSAGE_BUFFER_TYPE, m.second.empty() ? nullptr : (void *)m.second.data(), (DWORD)m.second.size()) != NO_ERROR) return;
        }
      });
      std::string buf(65536, 0), msg;
      for (;;) {
        DWORD n = 0;
        WINHTTP_WEB_SOCKET_BUFFER_TYPE t;
        if (WinHttpWebSocketReceive(w, &buf[0], (DWORD)buf.size(), &n, &t) != NO_ERROR) break;
        if (t == WINHTTP_WEB_SOCKET_CLOSE_BUFFER_TYPE) { USHORT k = 1005; DWORD rn = 0; WinHttpWebSocketQueryCloseStatus(w, &k, nullptr, 0, &rn); code = k; WinHttpWebSocketClose(w, 1000, nullptr, 0); break; }
        msg.append(buf, 0, n);
        if (t == WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE || t == WINHTTP_WEB_SOCKET_BINARY_MESSAGE_BUFFER_TYPE) { Msg m; m.kind = t == WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE ? 4 : 5; m.id = id; m.body.swap(msg); put(ep, std::move(m)); }
      }
      { std::lock_guard<std::mutex> g(s->m); s->dead = true; if (s->closing) code = s->code; }
      s->cv.notify_all();
      out.join();
      WinHttpCloseHandle(w);
    }
    if (c) WinHttpCloseHandle(c);
    Msg m; m.kind = 6; m.id = id; m.status = code; put(ep, m);
  }).detach();
  return id;
}
void wsSend(int id, const std::string &d, bool text) { auto i = socks.find(id); if (i == socks.end()) return; { std::lock_guard<std::mutex> g(i->second->m); i->second->out.push_back({text, d}); } i->second->cv.notify_all(); }
void wsClose(int id, int code) { auto i = socks.find(id); if (i == socks.end()) return; { std::lock_guard<std::mutex> g(i->second->m); i->second->closing = true; i->second->code = code; } i->second->cv.notify_all(); socks.erase(i); }
void reset() { epoch++; for (auto &s : socks) { { std::lock_guard<std::mutex> g(s.second->m); s.second->closing = true; } s.second->cv.notify_all(); } socks.clear(); std::lock_guard<std::mutex> g(mu); q.clear(); }
#elif defined(__ANDROID__) || defined(SF_IOS)
// phones: the system's own (phone_android.cpp, phone_ios.mm)
void sysHttp(int ep, int id, const std::string &method, const std::string &url, const std::string &head, const std::string &body);
void sysWs(int ep, int id, const std::string &url);
void sysWsSend(int id, const std::string &d, bool text);
void sysWsClose(int id, int code);
void sysReset();
int http(const std::string &method, const std::string &url, const std::string &head, const std::string &body) { int id = nextId++; sysHttp(epoch, id, method, url, head, body); return id; }
int ws(const std::string &url) { int id = nextId++; sysWs(epoch, id, url); return id; }
void wsSend(int id, const std::string &d, bool text) { sysWsSend(id, d, text); }
void wsClose(int id, int code) { sysWsClose(id, code); }
void reset() { epoch++; sysReset(); std::lock_guard<std::mutex> g(mu); q.clear(); }
#else
// (not on this system: every request fails, as with no connection)
int http(const std::string &, const std::string &, const std::string &, const std::string &) { int id = nextId++; Msg m; m.kind = 2; m.id = id; put(epoch, m); return id; }
int ws(const std::string &) { int id = nextId++; Msg m; m.kind = 6; m.id = id; m.status = 1006; put(epoch, m); return id; }
void wsSend(int, const std::string &, bool) {}
void wsClose(int, int) {}
void reset() { epoch++; std::lock_guard<std::mutex> g(mu); q.clear(); }
#endif
}  // namespace net
