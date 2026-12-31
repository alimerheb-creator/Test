// The phone parts that need nothing from the system: for computers, and what both kinds of phone share
#include "phone.h"
#include <SDL.h>
#include "platform.h"
namespace phone {
float inset[4] = {0, 0, 0, 0};
#if !defined(__ANDROID__) && !defined(SF_IOS)
bool on = SDL_getenv("SF_TOUCH") != nullptr;
void start() {}
void measure() { if (const char *e = SDL_getenv("SF_INSET")) sscanf(e, "%f,%f,%f,%f", inset, inset + 1, inset + 2, inset + 3); }
std::string os() { return "Linux; Android 14; test"; }
void vibrate(const std::vector<int> &) {}
bool pick() { return false; }
void ready() {}
#endif
#ifndef SF_IOS
unsigned screen() { return 0; }
void present() {}
int newContext() { return -1; }
void useContext(int) {}
void dropContexts() {}
#endif
}  // namespace phone
