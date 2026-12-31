// What the parts of the program share: the window, its graphics contexts, files, and the pictures drawn by the page.
#pragma once
#include <functional>
#include <map>
#include <memory>
#include <string>
#include <vector>
#include "gl.h"

struct SDL_Window;
namespace app {
extern SDL_Window *window;
extern int winW, winH;    // the window in pixels
extern float scale;       // pixels to a page unit
extern bool es;           // OpenGL ES (phones) rather than desktop OpenGL
extern bool reload, quitting;
extern bool timing;        // says on the screen where the time goes (a test version on a phone)
extern double drawMs;      // spent in the driver's drawing calls so far
double now();             // milliseconds since the program started
std::string dataDir();    // where saves go
bool readFile(const std::string &path, std::string &out);  // one of the game's own files (from the exe's pack)
bool readDisk(const std::string &path, std::string &out);
bool writeDisk(const std::string &path, const std::string &data);
void log(const char *fmt, ...);

// Graphics contexts: 0 draws the page; the others belong to the game's 3D canvases
void useContext(int c);
int newContext();
}  // namespace app

// A 3D canvas: what it draws goes to this picture, which the page then shows
struct GLCanvas {
  int ctx = 0, w = 0, h = 0, samples = 0;
  GLuint fbo = 0, tex = 0, depth = 0, msfbo = 0, mscol = 0;
  bool flipY = false, premul = false, drawn = false;
  GLuint drawFbo = 0, readFbo = 0;  // what the game has bound (0: this canvas)
  void size(int nw, int nh);
  void present();                   // hands what was drawn over to the page
};
GLCanvas *glCanvas(int id);
void glCanvasResize(int id, int w, int h);
void glPresentAll();
void glReset();

// The pixels of a 2D canvas, top row first, not premultiplied
bool canvasPixels(int id, int &w, int &h, std::vector<uint8_t> &out);
