// Android: what SDL doesn't do itself, asked of the app's Java part (android/java/.../Game.java)
#ifdef __ANDROID__
#include "phone.h"
#include <SDL.h>
#include <android/log.h>
#include <jni.h>
#include <cstring>
#include "net.h"
#include "platform.h"
namespace phone {
bool on = true;
static JNIEnv *env() { return (JNIEnv *)SDL_AndroidGetJNIEnv(); }
static jclass cls = nullptr;
static jmethodID mInsets, mVibrate, mPick, mHttp, mWs, mWsSend, mWsClose, mNetReset, mReady;
void start() {
  JNIEnv *e = env();
  jobject a = (jobject)SDL_AndroidGetActivity();
  jclass c = e->GetObjectClass(a);
  cls = (jclass)e->NewGlobalRef(c);
  e->DeleteLocalRef(c); e->DeleteLocalRef(a);
  mInsets = e->GetStaticMethodID(cls, "insets", "()[I");
  mVibrate = e->GetStaticMethodID(cls, "vibrate", "([J)V");
  mPick = e->GetStaticMethodID(cls, "pick", "()Z");
  mReady = e->GetStaticMethodID(cls, "ready", "()V");
  mHttp = e->GetStaticMethodID(cls, "http", "(IILjava/lang/String;Ljava/lang/String;Ljava/lang/String;[B)V");
  mWs = e->GetStaticMethodID(cls, "ws", "(IILjava/lang/String;)V");
  mWsSend = e->GetStaticMethodID(cls, "wsSend", "(I[BZ)V");
  mWsClose = e->GetStaticMethodID(cls, "wsClose", "(II)V");
  mNetReset = e->GetStaticMethodID(cls, "netReset", "()V");
}
// (a Java error must not stay: the next call would stop the program)
static bool fine(JNIEnv *e) { if (!e->ExceptionCheck()) return true; e->ExceptionDescribe(); e->ExceptionClear(); return false; }
void measure() {
  JNIEnv *e = env();
  auto a = (jintArray)e->CallStaticObjectMethod(cls, mInsets);
  if (!fine(e) || !a) return;
  jint v[4];
  e->GetIntArrayRegion(a, 0, 4, v);
  e->DeleteLocalRef(a);
  for (int i = 0; i < 4; i++) inset[i] = (float)v[i] / app::scale;
}
std::string os() { return "Linux; Android " + std::to_string(SDL_GetAndroidSDKVersion()) + "; phone"; }
void vibrate(const std::vector<int> &ms) {
  JNIEnv *e = env();
  std::vector<jlong> l{0};
  for (int m : ms) l.push_back(m);
  jlongArray a = e->NewLongArray((jsize)l.size());
  e->SetLongArrayRegion(a, 0, (jsize)l.size(), l.data());
  e->CallStaticVoidMethod(cls, mVibrate, a);
  fine(e);
  e->DeleteLocalRef(a);
}
bool pick() { JNIEnv *e = env(); bool ok = e->CallStaticBooleanMethod(cls, mPick); return fine(e) && ok; }
void ready() { JNIEnv *e = env(); e->CallStaticVoidMethod(cls, mReady); fine(e); }

static jbyteArray bytes(JNIEnv *e, const std::string &s) { jbyteArray a = e->NewByteArray((jsize)s.size()); e->SetByteArrayRegion(a, 0, (jsize)s.size(), (const jbyte *)s.data()); return a; }
}  // namespace phone
namespace net {
using namespace phone;
void put(int ep, Msg m);
void sysHttp(int ep, int id, const std::string &method, const std::string &url, const std::string &head, const std::string &body) {
  JNIEnv *e = env();
  jstring m = e->NewStringUTF(method.c_str()), u = e->NewStringUTF(url.c_str()), h = e->NewStringUTF(head.c_str());
  jbyteArray b = body.empty() ? nullptr : bytes(e, body);
  e->CallStaticVoidMethod(cls, mHttp, ep, id, m, u, h, b);
  fine(e);
  e->DeleteLocalRef(m); e->DeleteLocalRef(u); e->DeleteLocalRef(h);
  if (b) e->DeleteLocalRef(b);
}
void sysWs(int ep, int id, const std::string &url) { JNIEnv *e = env(); jstring u = e->NewStringUTF(url.c_str()); e->CallStaticVoidMethod(cls, mWs, ep, id, u); fine(e); e->DeleteLocalRef(u); }
void sysWsSend(int id, const std::string &d, bool text) { JNIEnv *e = env(); jbyteArray b = bytes(e, d); e->CallStaticVoidMethod(cls, mWsSend, id, b, (jboolean)text); fine(e); e->DeleteLocalRef(b); }
void sysWsClose(int id, int code) { JNIEnv *e = env(); e->CallStaticVoidMethod(cls, mWsClose, id, code); fine(e); }
void sysReset() { JNIEnv *e = env(); e->CallStaticVoidMethod(cls, mNetReset); fine(e); }
}  // namespace net
extern "C" JNIEXPORT void JNICALL Java_com_sixthfront_nativegame_Game_got(JNIEnv *e, jclass, jint ep, jint id, jint kind, jint status, jstring head, jbyteArray body) {
  net::Msg m;
  m.id = id; m.kind = kind; m.status = status;
  if (head) { const char *s = e->GetStringUTFChars(head, nullptr); m.head = s; e->ReleaseStringUTFChars(head, s); }
  if (body) { m.body.resize((size_t)e->GetArrayLength(body)); if (!m.body.empty()) e->GetByteArrayRegion(body, 0, (jsize)m.body.size(), (jbyte *)&m.body[0]); }
  net::put(ep, std::move(m));
}
#endif
