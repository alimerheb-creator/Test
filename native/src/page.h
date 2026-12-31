// The game's menus and HUD: a small HTML and CSS engine. The page is the same index.html and style.css as in the
// browser version.
#pragma once
#include <cmath>
#include <functional>
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

struct NVGcontext;
using Str = std::string;
template <class T> using Vec = std::vector<T>;

struct Color { float r = 0, g = 0, b = 0, a = 0; bool operator==(const Color &o) const { return r == o.r && g == o.g && b == o.b && a == o.a; } };

// ---- lengths
struct Expr;
struct Len {
  enum K : uint8_t { AUTO, VAL, EXPR, CONTENT } k = AUTO;
  float px = 0, pct = 0;
  std::shared_ptr<Expr> e;
  static Len of(float p, float c = 0) { Len l; l.k = VAL; l.px = p; l.pct = c; return l; }
  bool set() const { return k == VAL || k == EXPR; }
  bool usesPct() const { return k == EXPR || (k == VAL && pct != 0); }
  float at(float base) const;
};
struct Expr { char op; Vec<Len> a; };  // 'm' min, 'M' max
inline float Len::at(float b) const {
  if (k == VAL) return px + pct * b;
  if (k == EXPR) { float r = e->a[0].at(b); for (auto &x : e->a) r = e->op == 'm' ? std::fmin(r, x.at(b)) : std::fmax(r, x.at(b)); return r * pct + px; }
  return 0;
}

struct Stop { Color c; Len at; };
struct Gradient { enum { LINEAR, RADIAL, CONIC, DRAWING } type = LINEAR; float angle = 3.14159265f; int corner = 0; Len cx = Len::of(0, 0.5f), cy = Len::of(0, 0.5f); bool circle = false, closest = false, repeat = false; Vec<Stop> stops; Str key; float size = 0; };  // DRAWING: key is an SVG, size its share of the width
struct Shadow { float x = 0, y = 0, blur = 0, spread = 0; Color c; bool inset = false, cur = false; };
struct Xf { enum { TR, SC, ROT, SKEW } t; Len x, y; float a = 0, b = 0; };
struct Track { Len min, max; float fr = 0; bool fit = false; };  // fr > 0: a share of what's left
struct Tracks { Vec<Track> t; int autoRep = 0; int repAt = -1; };  // autoRep: 1 auto-fill, 2 auto-fit; the track at repAt repeats
struct Trans { Str prop; float dur = 0, delay = 0; int ease = 0; };
struct Anim { Str name; float dur = 0, delay = 0, count = 1; int ease = 0, steps = 0; bool fwd = false, alt = false; };

enum Disp : uint8_t { D_NONE, D_BLOCK, D_INLINE, D_IBLOCK, D_FLEX, D_IFLEX, D_GRID, D_IGRID, D_TABLE, D_ROWGROUP, D_ROW, D_CELL };
enum Al : uint8_t { A_NORMAL, A_START, A_END, A_CENTER, A_STRETCH, A_BASE, A_BETWEEN, A_AROUND, A_EVENLY, A_AUTO };

using Vars = std::unordered_map<Str, Str>;
struct Style {
  // passed on to what's inside
  Color color{1, 1, 1, 1};
  int font = 0;  // family: 0 text, 1 display, 2 mono
  int weight = 400;
  float size = 16, lh = 0, lhPx = -1, ls = 0;  // lh: times the size; 0 normal
  bool italic = false;
  uint8_t align = 0;  // 0 left, 1 center, 2 right
  uint8_t tcase = 0;  // 1 upper, 2 lower, 3 capitalize
  uint8_t ws = 0;     // 1 nowrap, 2 pre, 3 pre-wrap, 4 pre-line
  bool visible = true, events = true, anywhere = false;
  uint8_t cursor = 0;  // 1 pointer, 2 none, 3 text, 4 crosshair
  bool listNone = false;
  Vec<Shadow> tshadow;
  std::shared_ptr<Vars> vars;
  // its own
  Disp disp = D_INLINE;
  uint8_t pos = 0;  // 1 relative, 2 absolute, 3 fixed, 4 sticky
  bool borderBox = false;
  Len top, right, bottom, left, w, h, minW, minH, maxW, maxH, m[4] = {Len::of(0), Len::of(0), Len::of(0), Len::of(0)}, p[4] = {Len::of(0), Len::of(0), Len::of(0), Len::of(0)}, basis, gapR, gapC;  // sides: top right bottom left
  float bw[4] = {0, 0, 0, 0};
  Color bc[4];
  uint8_t bs[4] = {0, 0, 0, 0};  // 0 none, 1 solid, 2 dashed
  bool bcSet[4] = {false, false, false, false};
  Len rad[4];
  Color bg;
  Vec<Gradient> bgs;
  float opacity = 1;
  uint8_t ox = 0, oy = 0;  // 0 visible, 1 hidden, 2 auto or scroll
  bool zauto = true;
  int z = 0, order = 0;
  bool col = false, rev = false, wrap = false;
  float grow = 0, shrink = 1;
  Al justify = A_NORMAL, items = A_NORMAL, self = A_AUTO, content = A_NORMAL, jitems = A_NORMAL, jself = A_AUTO;
  Tracks cols, rows;
  Track autoRow;
  bool colFlow = false;
  Vec<Vec<Str>> areas;
  Str area;
  int gc0 = 0, gc1 = 0, gcs = 1, gr0 = 0, gr1 = 0, grs = 1;  // grid lines from and to (0 none), and how many it spans
  Vec<Shadow> shadow;
  Vec<Xf> xf;
  Len tox = Len::of(0, 0.5f), toy = Len::of(0, 0.5f);
  float fblur = 0, fsat = 1, fbri = 1, fgray = 0, fcon = 1;
  Vec<std::pair<Len, Len>> clip;
  Vec<Trans> trans;
  Vec<Anim> anims;
  bool hasContent = false;
  Str text;
  float olw = 0, olo = 0;
  Color olc;
  Len valign;
  uint8_t va = 0;  // 1 middle, 2 top, 3 bottom, 4 super, 5 sub
  uint8_t deco = 0;  // 1 underline, 2 line-through
  uint8_t fit = 0;   // 1 contain, 2 cover
  float ratio = 0;
  bool ellipsis = false, noSelect = false, appearNone = false, tnum = false;
  Color accent{0, 0, 0, 0};
};

struct Frag { Str s; float x, y, w; };  // y: the baseline
struct Node;
struct Rules;
struct Decl { const Str *name; Str value; int prop; bool important; };
struct AnimState { double start = 0; Str name; };
struct Tween { int prop; double t0; float dur, delay; int ease; Vec<float> a, b; };

struct Node {
  int id = 0;
  int tag = 0;  // 0: text
  Node *parent = nullptr;
  Vec<Node *> kids;
  Str text;
  int nid = 0;  // the id attribute, as a number
  Vec<int> cls;
  Vec<std::pair<int, Str>> attrs;
  Vec<std::pair<int, Str>> inl;  // its own style
  std::shared_ptr<Style> base;   // from the rules, without its own style
  Style s;
  Node *before = nullptr, *after = nullptr;
  bool pseudo = false, wrapped = false, restyle = true, childRestyle = true, hadStyle = false;
  // where it is: relative to what it's in
  float x = 0, y = 0, w = 0, h = 0, sx = 0, sy = 0, cw = 0, ch = 0;  // cw, ch: how large what's inside is
  float pw[4] = {0, 0, 0, 0}, mg[4] = {0, 0, 0, 0};
  bool ldirty = true, iflow = false;  // iflow: runs in a line of text
  float inW = -2, inFW = -2, inFH = -2, inH = -2;
  float minC = -1, maxC = -1;
  float statX = 0, statY = 0, base1 = 0;
  Vec<Frag> frags;
  Vec<float> rects;  // the pieces of an inline box, a line each: x y w h
  // controls
  Str value;
  bool valueSet = false, checked = false, disabled = false;
  int caret = 0, canvas = 0;
  Vec<AnimState> anims;
  Vec<Tween> tweens;
};

namespace page {
extern Node *root, *body;
extern float vw, vh;  // the window in page units
int intern(const Str &s);
const Str &name(int i);
Node *node(int id);
Node *create(const Str &tag);
Node *createText(const Str &t);
void insert(Node *p, Node *c, Node *before);
void detach(Node *n);
void clear(Node *n);
void parseInto(Node *n, const Str &html);
void setAttr(Node *n, const Str &k, const Str &v);
void delAttr(Node *n, const Str &k);
const Str *getAttr(Node *n, int k);
void setStyle(Node *n, const Str &prop, const Str &v);
Str getStyle(Node *n, const Str &prop);
void setCssText(Node *n, const Str &css);
Str textOf(Node *n);
void addSheet(const Str &css, Node *owner);
void dropSheet(Node *owner);
bool matches(Node *n, const Str &sel);
Node *find(Node *n, const Str &sel, Vec<Node *> *all);
void dirtyStyle(Node *n);   // its looks may have changed
void dirtyLayout(Node *n);  // its size may have changed
void flush();               // brings styles and places up to date
void restyleAll();
bool animate(double now);   // moves on what's changing; true if something is
void layoutPage();
void paint(NVGcontext *vg, double now);
void rect(Node *n, float &x, float &y, float &w, float &h);  // on the screen
Node *hit(float x, float y);
void setHover(Node *n);
void setActive(Node *n);
void setFocus(Node *n, bool byKey = false);
extern Node *hover, *active, *focus;
extern bool focusKey;
bool attached(Node *n);
bool shown(Node *n);
bool scrollBy(Node *n, float dx, float dy);
void maxScroll(Node *n, float &x, float &y);
void loadPage(const Str &html);
void freeNode(int id);
void reset();
Str html(Node *n);
bool isControl(Node *n);
extern int tagInput, tagSelect, tagTextarea, tagCanvas, tagButton, tagOption, tagLabel, tagImg, tagSvg, tagStyle, tagBr;
Str selectText(Node *n);
extern Node *openSelect;  // a list that's open
extern int openHot;
bool openRect(float &x, float &y, float &w, float &rowH, int &n);
}  // namespace page

namespace text {
void init(NVGcontext *vg);
int face(int family, int weight);  // which font file
float width(int face, float size, float ls, const char *s, const char *e);
void metrics(int face, float &asc, float &desc);  // to a size of 1
int family(const Str &names);
}  // namespace text

bool parseColor(const Str &s, Color &c);
bool parseFont(const Str &v, Style &s, float parentSize);  // the "font" shorthand
