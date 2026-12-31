// What a phone or tablet adds to the program (phone_android.cpp, phone_ios.mm)
#pragma once
#include <string>
#include <vector>
namespace phone {
extern bool on;                             // played by touch (SF_TOUCH=1: tried out on a computer, the mouse is a finger)
extern float inset[4];                      // the screen's edges to keep clear of, in page units: top, right, bottom, left
void start();                               // once, when the window is there
void measure();                             // refreshes inset
std::string os();                           // how a browser on this device names it
void vibrate(const std::vector<int> &ms);   // on, off, on, ...
bool pick();                                // opens the file chooser; the file comes later as an SDL_DROPFILE event
void ready();                               // before the first frame
unsigned screen();                          // the framebuffer that is the screen (0, except on iPhones)
void present();                             // right before the picture is shown
int newContext();                           // another drawing context, sharing with the first (iPhones make their own)
void useContext(int c);
void dropContexts();
}  // namespace phone
