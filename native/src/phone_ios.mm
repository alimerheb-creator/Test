// iPhone and iPad: what SDL doesn't do itself
#ifdef SF_IOS
#include "phone.h"
#include <SDL.h>
#include <SDL_syswm.h>
#import <AVFoundation/AVFoundation.h>
#import <OpenGLES/EAGL.h>
#import <OpenGLES/ES3/gl.h>
#import <UIKit/UIKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <map>
#include "net.h"
#include "platform.h"

@interface SFPicker : NSObject <UIDocumentPickerDelegate>
@end
@implementation SFPicker
- (void)documentPicker:(UIDocumentPickerViewController *)p didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls {
  NSURL *u = urls.firstObject;
  if (!u) return;
  SDL_Event e;
  SDL_zero(e);
  e.type = SDL_DROPFILE;
  e.drop.file = SDL_strdup(u.fileSystemRepresentation);
  SDL_PushEvent(&e);
}
@end

namespace phone {
bool on = true;
static UIWindow *win = nil;
static GLuint fbo = 0, color = 0;
static NSMutableArray<EAGLContext *> *ctxs = nil;
static SFPicker *picker = nil;
void start() {
  SDL_SysWMinfo i;
  SDL_VERSION(&i.version);
  if (SDL_GetWindowWMInfo(app::window, &i)) { win = i.info.uikit.window; fbo = i.info.uikit.framebuffer; color = i.info.uikit.colorbuffer; }
  ctxs = [NSMutableArray arrayWithObject:[EAGLContext currentContext]];
  // the sound starts again after a call or another app had the speaker
  [[NSNotificationCenter defaultCenter] addObserverForName:AVAudioSessionInterruptionNotification object:nil queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *n) {
    if ([n.userInfo[AVAudioSessionInterruptionTypeKey] unsignedIntegerValue] == AVAudioSessionInterruptionTypeEnded) [AVAudioSession.sharedInstance setActive:YES error:nil];
  }];
}
void measure() {
  if (!win) return;
  UIEdgeInsets e = win.safeAreaInsets;
  inset[0] = e.top; inset[1] = e.right; inset[2] = e.bottom; inset[3] = e.left;
}
std::string os() {
  bool pad = UIDevice.currentDevice.userInterfaceIdiom == UIUserInterfaceIdiomPad;
  std::string v = [[UIDevice.currentDevice.systemVersion stringByReplacingOccurrencesOfString:@"." withString:@"_"] UTF8String];
  return pad ? "iPad; CPU OS " + v + " like Mac OS X" : "iPhone; CPU iPhone OS " + v + " like Mac OS X";
}
void vibrate(const std::vector<int> &ms) {
  int all = 0;
  for (size_t i = 0; i < ms.size(); i += 2) all += ms[i];
  if (all <= 0) return;
  static UIImpactFeedbackGenerator *soft = [[UIImpactFeedbackGenerator alloc] initWithStyle:UIImpactFeedbackStyleLight], *hard = [[UIImpactFeedbackGenerator alloc] initWithStyle:UIImpactFeedbackStyleHeavy];
  [(all < 60 ? soft : hard) impactOccurred];
}
bool pick() {
  UIViewController *c = win.rootViewController;
  if (!c) return false;
  if (!picker) picker = [SFPicker new];
  UIDocumentPickerViewController *p = [[UIDocumentPickerViewController alloc] initForOpeningContentTypes:@[ UTTypeJSON, UTTypeData ] asCopy:YES];
  p.delegate = picker;
  [c presentViewController:p animated:YES completion:nil];
  return true;
}
void ready() { measure(); }
unsigned screen() { return fbo; }
// (iOS shows the renderbuffer that is bound, and the canvases bind their own: without this the first picture stays)
void present() { glBindRenderbuffer(GL_RENDERBUFFER, color); }
int newContext() {
  EAGLContext *c = [[EAGLContext alloc] initWithAPI:kEAGLRenderingAPIOpenGLES3 sharegroup:ctxs[0].sharegroup];
  if (!c) { app::log("no second graphics context"); return 0; }
  [ctxs addObject:c];
  return (int)ctxs.count - 1;
}
void useContext(int c) { if (ctxs && c < (int)ctxs.count) { glFlush(); [EAGLContext setCurrentContext:ctxs[c]]; } }  // (what one drew, the other sees after a flush)
void dropContexts() { while (ctxs.count > 1) [ctxs removeLastObject]; }
}  // namespace phone

// ---- going online
namespace net {
void put(int ep, Msg m);
static NSString *str(const std::string &s) { return [[NSString alloc] initWithBytes:s.data() length:s.size() encoding:NSUTF8StringEncoding] ?: @""; }
static std::map<int, NSURLSessionWebSocketTask *> socks;  // (main thread)
}  // namespace net
@interface SFNet : NSObject <NSURLSessionWebSocketDelegate>
@property(strong) NSMutableDictionary<NSNumber *, NSArray<NSNumber *> *> *who;  // a task: its program run and number
@end
@implementation SFNet
- (NSArray<NSNumber *> *)of:(NSURLSessionTask *)t { @synchronized(self) { return self.who[@(t.taskIdentifier)]; } }
- (NSArray<NSNumber *> *)done:(NSURLSessionTask *)t { @synchronized(self) { NSArray *a = self.who[@(t.taskIdentifier)]; [self.who removeObjectForKey:@(t.taskIdentifier)]; return a; } }
- (void)read:(NSURLSessionWebSocketTask *)t {
  __weak NSURLSessionWebSocketTask *w = t;
  [t receiveMessageWithCompletionHandler:^(NSURLSessionWebSocketMessage *m, NSError *e) {
    NSURLSessionWebSocketTask *t = w;
    NSArray<NSNumber *> *q = t ? [self of:t] : nil;
    if (e || !m || !q) return;
    net::Msg o;
    o.id = q[1].intValue;
    if (m.type == NSURLSessionWebSocketMessageTypeString) { o.kind = 4; o.body = m.string.UTF8String ?: ""; } else { o.kind = 5; o.body.assign((const char *)m.data.bytes, m.data.length); }
    net::put(q[0].intValue, std::move(o));
    [self read:t];
  }];
}
- (void)URLSession:(NSURLSession *)s webSocketTask:(NSURLSessionWebSocketTask *)t didOpenWithProtocol:(NSString *)p {
  NSArray<NSNumber *> *q = [self of:t];
  if (!q) return;
  net::Msg o; o.kind = 3; o.id = q[1].intValue;
  net::put(q[0].intValue, std::move(o));
  [self read:t];
}
- (void)URLSession:(NSURLSession *)s webSocketTask:(NSURLSessionWebSocketTask *)t didCloseWithCode:(NSURLSessionWebSocketCloseCode)c reason:(NSData *)r { [self closed:t code:(int)c]; }
- (void)URLSession:(NSURLSession *)s task:(NSURLSessionTask *)t didCompleteWithError:(NSError *)e { if ([t isKindOfClass:NSURLSessionWebSocketTask.class]) [self closed:t code:e ? 1006 : 1000]; }
- (void)closed:(NSURLSessionTask *)t code:(int)c {
  NSArray<NSNumber *> *q = [self done:t];
  if (!q) return;
  net::Msg o; o.kind = 6; o.id = q[1].intValue; o.status = c;
  net::put(q[0].intValue, std::move(o));
}
@end
namespace net {
static SFNet *me = nil;
static NSURLSession *session() {
  static NSURLSession *s = nil;
  if (!s) { me = [SFNet new]; me.who = [NSMutableDictionary new]; s = [NSURLSession sessionWithConfiguration:NSURLSessionConfiguration.defaultSessionConfiguration delegate:me delegateQueue:nil]; }
  return s;
}
void sysHttp(int ep, int id, const std::string &method, const std::string &url, const std::string &head, const std::string &body) {
  NSURL *u = [NSURL URLWithString:str(url)];
  auto fail = [=] { Msg m; m.kind = 2; m.id = id; put(ep, std::move(m)); };
  if (!u) { fail(); return; }
  NSMutableURLRequest *r = [NSMutableURLRequest requestWithURL:u];
  r.HTTPMethod = str(method);
  for (NSString *l in [str(head) componentsSeparatedByString:@"\r\n"]) { NSRange c = [l rangeOfString:@":"]; if (c.location != NSNotFound) [r setValue:[[l substringFromIndex:c.location + 1] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet] forHTTPHeaderField:[l substringToIndex:c.location]]; }
  if (!body.empty()) r.HTTPBody = [NSData dataWithBytes:body.data() length:body.size()];
  [[session() dataTaskWithRequest:r completionHandler:^(NSData *d, NSURLResponse *a, NSError *e) {
    if (e || ![a isKindOfClass:NSHTTPURLResponse.class]) { fail(); return; }
    NSHTTPURLResponse *h = (NSHTTPURLResponse *)a;
    __block Msg m;
    m.kind = 1; m.id = id; m.status = (int)h.statusCode;
    NSDictionary *hs = h.allHeaderFields;
    for (NSString *k in hs) m.head += std::string(k.UTF8String) + ": " + [[hs[k] description] UTF8String] + "\r\n";
    if (d.length) m.body.assign((const char *)d.bytes, d.length);
    put(ep, std::move(m));
  }] resume];
}
void sysWs(int ep, int id, const std::string &url) {
  NSURL *u = [NSURL URLWithString:str(url)];
  if (!u || !([u.scheme isEqual:@"wss"] || [u.scheme isEqual:@"ws"])) { Msg m; m.kind = 6; m.id = id; m.status = 1006; put(ep, std::move(m)); return; }
  NSURLSessionWebSocketTask *t = [session() webSocketTaskWithURL:u];
  t.maximumMessageSize = 64 << 20;
  @synchronized(me) { me.who[@(t.taskIdentifier)] = @[ @(ep), @(id) ]; }
  socks[id] = t;
  [t resume];
}
void sysWsSend(int id, const std::string &d, bool text) {
  auto i = socks.find(id);
  if (i == socks.end()) return;
  NSURLSessionWebSocketMessage *m = text ? [[NSURLSessionWebSocketMessage alloc] initWithString:str(d)] : [[NSURLSessionWebSocketMessage alloc] initWithData:[NSData dataWithBytes:d.data() length:d.size()]];
  [i->second sendMessage:m completionHandler:^(NSError *e){}];
}
void sysWsClose(int id, int code) { auto i = socks.find(id); if (i == socks.end()) return; [i->second cancelWithCloseCode:(NSURLSessionWebSocketCloseCode)code reason:nil]; socks.erase(i); }
void sysReset() { for (auto &s : socks) [s.second cancelWithCloseCode:NSURLSessionWebSocketCloseCodeGoingAway reason:nil]; socks.clear(); }
}  // namespace net
#endif
