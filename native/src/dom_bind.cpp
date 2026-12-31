// The page, as the converted game sees it
#include <algorithm>
#include "canvas2d.h"
#include "css.h"
#include "js.h"
#include "platform.h"
#include "stb_image.h"
void canvasUpload(int id, const uint8_t *p, int w, int h);
void canvasFree(int id);

#define FN(name) static Ret name(void *, vm::Runtime &rt)
#define N0 Args a(rt); Node *n = page::node(a.i(0)); if (!n) return undef()
static Ret ref(Node *n) { if (!n) return num(0); n->wrapped = true; return num(n->id); }
FN(dNew) { Args a(rt); return ref(page::create(a.str(0))); }
FN(dText) { Args a(rt); return ref(page::createText(a.str(0))); }
FN(dRoot) { (void)rt; return ref(page::root); }
FN(dBody) { (void)rt; return ref(page::body); }
FN(dTag) { N0; return str(rt, n->tag ? page::name(n->tag) : "#text"); }
FN(dInsert) { N0; Node *c = page::node(a.i(1)); if (c) page::insert(n, c, a.i(2) ? page::node(a.i(2)) : nullptr); return undef(); }
FN(dRemove) { N0; page::detach(n); return undef(); }
FN(dParent) { N0; return ref(n->parent); }
FN(dKid) { N0; int k = a.i(1); if (k < 0) k += (int)n->kids.size(); return k >= 0 && k < (int)n->kids.size() ? ref(n->kids[k]) : num(0); }
FN(dKids) {  // the elements inside, or every node
  N0;
  std::string s;
  for (Node *c : n->kids) if (c->tag || a.b(1)) { c->wrapped = true; s += std::to_string(c->id) + ","; }
  return str(rt, s);
}
FN(dNext) { N0; if (!n->parent) return num(0); auto &k = n->parent->kids; int i = (int)(std::find(k.begin(), k.end(), n) - k.begin()), d = a.i(1); for (i += d; i >= 0 && i < (int)k.size(); i += d) if (k[i]->tag || a.b(2)) return ref(k[i]); return num(0); }
FN(dHtml) { N0; if (a.isStr(1)) { page::clear(n); page::parseInto(n, a.str(1)); return undef(); } Str o; for (Node *c : n->kids) o += page::html(c); return str(rt, o); }
FN(dOuter) { N0; return str(rt, page::html(n)); }
FN(dAddHtml) { N0; Node *t = page::create("div"); page::parseInto(t, a.str(2)); Str w = a.str(1); Vec<Node *> k = t->kids; Node *p = n, *before = nullptr; if (w == "afterbegin") before = n->kids.empty() ? nullptr : n->kids[0]; else if (w == "beforebegin") { p = n->parent; before = n; } else if (w == "afterend") { p = n->parent; auto i = std::find(p->kids.begin(), p->kids.end(), n); before = i + 1 == p->kids.end() ? nullptr : *(i + 1); } for (Node *c : k) page::insert(p, c, before); page::freeNode(t->id); return undef(); }
FN(dWords) {
  N0;
  if (!a.isStr(1) && a.count() < 2) return str(rt, page::textOf(n));
  Str t = a.str(1);
  if (!n->tag) { if (n->text != t) { n->text = t; page::dirtyLayout(n); } return undef(); }
  if (n->kids.size() == 1 && !n->kids[0]->tag && !t.empty()) { Node *c = n->kids[0]; if (c->text != t) { c->text = t; page::dirtyLayout(c); if (n->tag == page::tagStyle && page::attached(n)) page::addSheet(t, n); } return undef(); }
  page::clear(n);
  if (!t.empty()) page::insert(n, page::createText(t), nullptr);
  if (n->tag == page::tagStyle && page::attached(n)) page::addSheet(t, n);
  return undef();
}
FN(dAttr) { N0; if (a.count() < 3) { const Str *v = page::getAttr(n, page::intern(a.str(1))); return v ? str(rt, *v) : nul(); } if (a.none(2)) page::delAttr(n, a.str(1)); else page::setAttr(n, a.str(1), a.str(2)); return undef(); }
FN(dAttrs) { N0; Str s; for (auto &q : n->attrs) s += page::name(q.first) + "\n"; return str(rt, s); }
FN(dCls) {  // 0 has, 1 add, 2 remove
  N0;
  int k = page::intern(a.str(2)), op = a.i(1);
  bool has = std::find(n->cls.begin(), n->cls.end(), k) != n->cls.end();
  if (op == 0 || (op == 1) == has) return boolean(has);
  Str c;
  for (int q : n->cls) if (q != k) c += (c.empty() ? "" : " ") + page::name(q);
  if (op == 1) c += (c.empty() ? "" : " ") + page::name(k);
  page::setAttr(n, "class", c);
  return boolean(has);
}
FN(dStyle) { N0; if (a.count() < 3) return str(rt, page::getStyle(n, a.str(1))); page::setStyle(n, a.str(1), a.str(2)); return undef(); }
FN(dCss) { N0; if (a.count() > 1) { page::setCssText(n, a.str(1)); return undef(); } Str s; for (auto &q : n->inl) s += page::name(q.first) + ": " + q.second + "; "; return str(rt, s); }
FN(dFind) { N0; return ref(page::find(n, a.str(1), nullptr)); }
FN(dAll) { N0; Vec<Node *> v; page::find(n, a.str(1), &v); std::string s; for (Node *c : v) { c->wrapped = true; s += std::to_string(c->id) + ","; } return str(rt, s); }
FN(dIs) { N0; return boolean(page::matches(n, a.str(1))); }
FN(dClosest) { N0; Str s = a.str(1); for (Node *p = n; p; p = p->parent) if (p->tag && page::matches(p, s)) return ref(p); return num(0); }
FN(dHas) { N0; Node *c = page::node(a.i(1)); for (; c; c = c->parent) if (c == n) return boolean(true); return boolean(false); }
FN(dIn) { N0; return boolean(page::attached(n)); }
FN(dShown) { N0; page::flush(); return boolean(page::shown(n)); }
FN(dBox) {  // one number of where it is: 0 x, 1 y, 2 w, 3 h (after a call with 9, which works it out)
  static float r[4];
  Args a(rt);
  if (a.i(1) != 9) return num(r[a.i(1) & 3]);
  Node *n = page::node(a.i(0));
  page::flush();
  r[0] = r[1] = r[2] = r[3] = 0;
  if (n && page::shown(n)) page::rect(n, r[0], r[1], r[2], r[3]);
  return undef();
}
FN(dSize) {  // 0 client w, 1 client h, 2 offset w, 3 offset h, 4 scroll w, 5 scroll h, 6 offset top, 7 offset left
  N0;
  page::flush();
  if (!page::shown(n)) return num(0);
  int k = a.i(1);
  if (n == page::root && k < 2) return num(k ? page::vh : page::vw);
  float bw = (n->s.bs[1] ? n->s.bw[1] : 0) + (n->s.bs[3] ? n->s.bw[3] : 0), bh = (n->s.bs[0] ? n->s.bw[0] : 0) + (n->s.bs[2] ? n->s.bw[2] : 0);
  switch (k) { case 0: return num(std::round(n->w - bw)); case 1: return num(std::round(n->h - bh)); case 2: return num(std::round(n->w)); case 3: return num(std::round(n->h)); case 4: return num(std::round(std::max(n->cw, n->w) - bw)); case 5: return num(std::round(std::max(n->ch, n->h) - bh)); case 6: return num(std::round(n->y)); default: return num(std::round(n->x)); }
}
FN(dScroll) { N0; if (a.count() > 2) { page::flush(); float mx, my; page::maxScroll(n, mx, my); float v = a.f(2); if (a.i(1)) n->sy = std::min(my, std::max(0.f, v)); else n->sx = std::min(mx, std::max(0.f, v)); return undef(); } return num(a.i(1) ? n->sy : n->sx); }
FN(dReveal) { N0; page::flush(); float x, y, w, h; page::rect(n, x, y, w, h); for (Node *p = n->parent; p; p = p->parent) { if (!p->tag || p->s.oy != 2) continue; float px, py, pw, ph; page::rect(p, px, py, pw, ph); if (y < py) page::scrollBy(p, 0, y - py); else if (y + h > py + ph) page::scrollBy(p, 0, y + h - py - ph); break; } return undef(); }
FN(dValue) {
  N0;
  if (a.count() > 1) { Str v = a.str(1); if (n->valueSet && n->value == v) return undef(); n->value = v; n->valueSet = true; n->caret = (int)v.size(); if (n->tag == page::tagSelect) page::dirtyLayout(n); return undef(); }
  if (n->tag == page::tagSelect) { Str t = page::selectText(n); Str r = t; std::function<bool(Node *)> go = [&](Node *q) { for (Node *c : q->kids) { if (c->tag == page::tagOption) { const Str *v = page::getAttr(c, page::intern("value")); Str lab = trim(page::textOf(c)); if (lab == t && (!n->valueSet || (v ? *v : lab) == n->value)) { r = v ? *v : lab; return true; } } else if (go(c)) return true; } return false; }; go(n); return str(rt, r); }
  if (n->tag == page::tagOption || !page::isControl(n)) { const Str *v = page::getAttr(n, page::intern("value")); return str(rt, v ? *v : trim(page::textOf(n))); }
  static const int kT = page::intern("type");
  const Str *t = page::getAttr(n, kT);
  if (n->value.empty() && t && *t == "range") return str(rt, "50");
  if (n->value.empty() && t && *t == "checkbox") return str(rt, "on");
  return str(rt, n->value);
}
FN(dCheck) { N0; if (a.count() > 1) { bool v = a.b(1); if (v != n->checked) { n->checked = v; page::dirtyStyle(n); } return undef(); } return boolean(n->checked); }
FN(dOff) { N0; if (a.count() > 1) { bool v = a.b(1); if (v != n->disabled) { if (v) page::setAttr(n, "disabled", ""); else { n->disabled = false; page::delAttr(n, "disabled"); page::dirtyStyle(n); } } return undef(); } return boolean(n->disabled); }
FN(dFocus) { Args a(rt); Node *n = page::node(a.i(0)); if (a.count() > 0) { if (n != page::focus) page::setFocus(n); return undef(); } return ref(page::focus); }
FN(dHit) { Args a(rt); return ref(page::hit(a.f(0), a.f(1))); }
FN(dCanvas) { N0; n->canvas = a.i(1); return undef(); }
FN(dFree) { Args a(rt); for (unsigned i = 0; i < a.count(); i++) { int id = a.i(i); Node *n = page::node(id); if (n && !page::attached(n)) { if (n->canvas) canvasFree(id); page::freeNode(id); } else if (n) n->wrapped = false; else canvasFree(id); } return undef(); }
FN(dNewId) { (void)rt; Node *n = page::create("canvas"); n->wrapped = true; return num(n->id); }
// a picture from a file or "data:" address goes into a canvas; gives its width and height ("w h"), or nothing
FN(imgLoad) {
  Args a(rt);
  int id = a.i(0), w = 0, h = 0, c;
  Bytes b = a.bytes(1);
  unsigned char *p = nullptr;
  if (b) p = stbi_load_from_memory(b.p, (int)b.n, &w, &h, &c, 4);
  if (!p) return nul();
  extern void canvasNew(int, int, int);
  canvasNew(id, w, h);
  canvasUpload(id, p, w, h);
  stbi_image_free(p);
  return str(rt, std::to_string(w) + " " + std::to_string(h));
}
FN(mediaOk_) { Args a(rt); return boolean(mediaOk(a.str(0))); }
FN(rgb) { Args a(rt); Color c; if (!parseColor(a.str(0), c)) return nul(); return num(std::round(c.r * 255) * 65536 + std::round(c.g * 255) * 256 + std::round(c.b * 255)); }
FN(cssProps) { (void)rt; Str s; for (int i = 0; i < 400; i++) { extern int propCount(); if (i >= propCount()) break; s += propName(i) + ","; } return str(rt, s); }
void installDom(vm::Runtime &rt) {
  Api n(rt, "__n");
#define A(f) n.fn(#f, f);
  A(dNew) A(dText) A(dRoot) A(dBody) A(dTag) A(dInsert) A(dRemove) A(dParent) A(dKid) A(dKids) A(dNext) A(dHtml) A(dOuter) A(dAddHtml) A(dWords) A(dAttr) A(dAttrs) A(dCls) A(dStyle) A(dCss) A(dFind) A(dAll) A(dIs) A(dClosest) A(dHas) A(dIn)
  A(dShown) A(dBox) A(dSize) A(dScroll) A(dReveal) A(dValue) A(dCheck) A(dOff) A(dFocus) A(dHit) A(dCanvas) A(dFree) A(dNewId) A(imgLoad) A(rgb) A(cssProps)
#undef A
  n.fn("mediaOk", mediaOk_);
}
