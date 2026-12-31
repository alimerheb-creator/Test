#pragma once
#include "page.h"
struct NVGcontext;
// The picture of a canvas (2D or 3D), with its CSS filter, for drawing in the page; 0 when there's none yet
int canvasImage(int id, const Style &s, int &w, int &h);
void canvasFlush();                    // finishes what's being drawn on a 2D canvas
void canvasFilters();                  // makes the blurred copies the page needs, before the page is drawn
void canvasReset();
NVGcontext *nvg();
void nvgStart();
