// Where everything on the page goes: lines of text, blocks, flex boxes, grids, tables and placed boxes
#include <algorithm>
#include <cstring>
#include "page.h"

namespace page {
static bool blockish(Disp d) { return d == D_BLOCK || d == D_FLEX || d == D_GRID || d == D_TABLE || d == D_ROWGROUP || d == D_ROW || d == D_CELL; }
static bool flexD(Disp d) { return d == D_FLEX || d == D_IFLEX; }
static bool gridD(Disp d) { return d == D_GRID || d == D_IGRID; }
static bool out(Node *n) { return n->tag && n->s.pos >= 2 && n->s.pos != 4; }
static bool space(const Str &s) { for (unsigned char c : s) if (!isspace(c)) return false; return true; }
static bool isText(Node *n) { return n->tag == 0; }
static bool replaced(Node *n) { return n->tag == tagCanvas || n->tag == tagImg || n->tag == tagSvg || n->tag == tagInput || n->tag == tagSelect || n->tag == tagTextarea; }
static int kType, kW, kH, kSize, kCols, kRows, kView, kSpan;
static void names() { if (kType) return; kType = intern("type"); kW = intern("width"); kH = intern("height"); kSize = intern("size"); kCols = intern("cols"); kRows = intern("rows"); kView = intern("viewbox"); kSpan = intern("colspan"); }

// what's in a box, with what's put before and after it
template <class F> static void each(Node *n, F f) {
  if (n->before) f(n->before);
  if (n->tag != tagSvg && n->tag != tagSelect) for (Node *c : n->kids) f(c);
  if (n->after) f(n->after);
}
static bool gone(Node *c) { return c->tag && c->s.disp == D_NONE; }
static float hpad(Node *n) { return n->pw[1] + n->pw[3]; }
static float vpad(Node *n) { return n->pw[0] + n->pw[2]; }
static void edges(Node *n, float av) {
  if (isText(n)) { for (int i = 0; i < 4; i++) n->pw[i] = n->mg[i] = 0; return; }
  for (int i = 0; i < 4; i++) { n->pw[i] = std::max(0.f, n->s.p[i].at(av)) + (n->s.bs[i] ? n->s.bw[i] : 0); n->mg[i] = n->s.m[i].at(av); }
}
static float bTop(Node *n) { return n->s.bs[0] ? n->s.bw[0] : 0; }
static float bLeft(Node *n) { return n->s.bs[3] ? n->s.bw[3] : 0; }
static int faceOf(const Style &s) { return text::face(s.font, s.weight); }
static float lineH(const Style &s, float a, float d) { return s.lhPx >= 0 ? s.lhPx : s.lh > 0 ? s.lh * s.size : (a + d) * s.size; }
static Str cased(const Str &t, const Style &s) {
  if (!s.tcase) return t;
  Str o = t;
  bool st = true;
  for (size_t i = 0; i < o.size(); i++) {
    unsigned char c = o[i];
    bool up = s.tcase == 1 || (s.tcase == 3 && st);
    if (up && c >= 'a' && c <= 'z') o[i] = c - 32;
    else if (s.tcase == 2 && c >= 'A' && c <= 'Z') o[i] = c + 32;
    else if (up && c == 0xC3 && i + 1 < o.size() && (unsigned char)o[i + 1] >= 0xA0 && (unsigned char)o[i + 1] != 0xB7) { o[i + 1] = (char)((unsigned char)o[i + 1] - 32); i++; }
    st = isspace(c) != 0;
  }
  return o;
}

// ---- lines
struct Item { enum K { WORD, SPACE, BOX, OPEN, CLOSE, BR, PLACED } k; Node *n; Str s; float w = 0; bool brk = false; };
static void lay(Node *n, float avW, float avH, float fW, float fH);
static void intrinsic(Node *n, float &mn, float &mx);
static void shrinkLay(Node *n, float av, float avH) {
  edges(n, av);
  float mn, mx, room = av - n->mg[1] - n->mg[3];
  if (n->s.w.set() && !(n->s.w.usesPct() && av < 0)) { lay(n, av, avH, -1, -1); return; }
  intrinsic(n, mn, mx);
  lay(n, av, avH, std::max(mn, std::min(mx, room)), -1);
}
static void words(Node *t, Vec<Item> &o) {
  const Style &s = t->s;
  Str x = cased(t->text, s);
  int f = faceOf(s);
  size_t i = 0;
  auto push = [&](Item::K k, const Str &w, bool brk) { Item it{k, t, w}; it.brk = brk; if (k == Item::WORD || k == Item::SPACE) it.w = text::width(f, s.size, s.ls, w.data(), w.data() + w.size()); o.push_back(it); };
  bool keep = s.ws == 2 || s.ws == 3;
  while (i < x.size()) {
    unsigned char c = x[i];
    if (c == '\n' && s.ws >= 2) { push(Item::BR, "", false); i++; continue; }
    if (isspace(c)) {
      if (keep) { size_t a = i; while (i < x.size() && x[i] == ' ') i++; if (i == a) i++; push(Item::SPACE, x.substr(a, i - a), true); continue; }
      while (i < x.size() && isspace((unsigned char)x[i]) && !(x[i] == '\n' && s.ws >= 2)) i++;
      push(Item::SPACE, " ", s.ws == 0 || s.ws == 4);
      continue;
    }
    size_t a = i;
    bool cut = false;
    while (i < x.size() && !isspace((unsigned char)x[i])) {
      unsigned char d = x[i];
      if (d == '-' && i > a && i + 1 < x.size() && isalpha((unsigned char)x[i + 1]) && isalnum((unsigned char)x[i - 1])) { i++; cut = true; break; }
      if (d == 0xE2 && i + 2 < x.size() && (unsigned char)x[i + 1] == 0x80 && ((unsigned char)x[i + 2] == 0x94 || (unsigned char)x[i + 2] == 0x93)) { i += 3; if (i < x.size()) { cut = true; break; } continue; }
      if (s.anywhere && i > a) { size_t k = i; if ((x[k] & 0xC0) != 0x80) { cut = true; break; } }
      i++;
    }
    push(Item::WORD, x.substr(a, i - a), false);
    if (cut && s.ws != 1 && s.ws != 2) { Item it{Item::SPACE, t, ""}; it.brk = true; o.push_back(it); }
  }
}
static void items(Node *c, Vec<Item> &o) {
  if (gone(c)) return;
  if (isText(c)) { words(c, o); return; }
  if (out(c)) { o.push_back({Item::PLACED, c, ""}); return; }
  if (c->tag == tagBr) { o.push_back({Item::BR, c, ""}); return; }
  if (c->s.disp == D_INLINE && !replaced(c)) {
    o.push_back({Item::OPEN, c, ""});
    each(c, [&](Node *k) { items(k, o); });
    o.push_back({Item::CLOSE, c, ""});
    return;
  }
  o.push_back({Item::BOX, c, ""});
}
struct Met { float a, d; };  // above and below the baseline
static Met met(const Style &s) { float a, d; text::metrics(faceOf(s), a, d); float h = lineH(s, a, d), e = (h - (a + d) * s.size) / 2; return {a * s.size + e, d * s.size + e}; }
static float shiftOf(const Style &s, const Style &up) { if (s.va == 4) return up.size * 0.33f; if (s.va == 5) return -up.size * 0.2f; if (s.valign.set()) return s.valign.px + s.valign.pct * lineH(s, 1, 0.2f); return 0; }
static void resetInline(Node *c) { c->iflow = true; c->frags.clear(); c->rects.clear(); c->ldirty = false; c->x = c->y = c->w = c->h = 0; if (c->tag && c->s.disp == D_INLINE && !replaced(c) && !out(c)) each(c, resetInline); }
// lays the run in lines from y down; gives the height
static float lines(Node *box, const Vec<Node *> &run, float x0, float y0, float W, float avH, float *firstBase, float *lastBase) {
  Vec<Item> it;
  for (Node *c : run) { items(c, it); if (!gone(c)) { if (isText(c) || (c->s.disp == D_INLINE && !replaced(c) && !out(c))) resetInline(c); } }
  const Style &bs = box->s;
  Met strut = met(bs);
  float y = y0;
  bool any = false;
  Vec<Node *> open;
  size_t i = 0;
  bool wrapOk = bs.ws != 1 && bs.ws != 2;
  while (i < it.size()) {
    while (i < it.size() && it[i].k == Item::SPACE && bs.ws != 2 && bs.ws != 3 && open.empty()) i++;
    if (i >= it.size()) break;
    // how much goes on this line
    float x = 0;
    size_t j = i, best = i;
    bool endSp = true, brk = false;
    for (; j < it.size(); j++) {
      Item &t = it[j];
      if (t.k == Item::BR) { brk = true; break; }
      if (t.k == Item::PLACED) continue;
      if (t.k == Item::OPEN) { edges(t.n, W); x += t.n->mg[3] + t.n->pw[3]; continue; }
      if (t.k == Item::CLOSE) { x += t.n->mg[1] + t.n->pw[1]; continue; }
      if (t.k == Item::BOX) {
        shrinkLay(t.n, W, avH);
        t.w = t.n->w + t.n->mg[1] + t.n->mg[3];
        if (wrapOk && x > 0 && x + t.w > W + 0.02f) { if (best == i) best = j; break; }
        if (wrapOk && j > i) best = j;
        x += t.w; endSp = false;
        if (wrapOk) best = j + 1;
        continue;
      }
      if (t.k == Item::SPACE) { if (t.brk) best = j + 1; if (!endSp || t.s.size() != 1 || t.n->s.ws >= 2) x += t.w; endSp = !t.s.empty(); continue; }
      if (x + t.w > W + 0.02f && best > i) break;
      x += t.w; endSp = false;
    }
    size_t end = brk ? j : j >= it.size() ? j : best > i ? best : j;
    if (end == i && !brk) end = i + 1;
    // how high the line is
    float up = 0, dn = 0;
    bool real = false;
    { up = strut.a; dn = strut.d; }
    float base = 0;
    Vec<std::pair<Node *, float>> shift;  // what's open and how far it's raised
    for (Node *o : open) { base += shiftOf(o->s, o->parent ? o->parent->s : bs); shift.push_back({o, base}); }
    float b2 = base;
    for (size_t k = i; k < end; k++) {
      Item &t = it[k];
      if (t.k == Item::OPEN) { b2 += shiftOf(t.n->s, t.n->parent->s); Met m = met(t.n->s); up = std::max(up, m.a + b2); dn = std::max(dn, m.d - b2); if (hpad(t.n) > 0) real = true; }
      else if (t.k == Item::CLOSE) b2 -= shiftOf(t.n->s, t.n->parent->s);
      else if (t.k == Item::WORD) real = true;
      else if (t.k == Item::BOX) {
        real = true;
        Node *n = t.n;
        float H = n->h + n->mg[0] + n->mg[2], ab;
        if (n->s.va == 1) { float a, d; text::metrics(faceOf(bs), a, d); ab = H / 2 + bs.size * 0.25f; }
        else if (n->s.va == 2) ab = up;
        else { bool bl = n->base1 > 0 && !(n->s.ox || n->s.oy) && !(replaced(n) && n->tag != tagInput && n->tag != tagSelect); ab = (bl ? n->base1 + n->mg[0] : H) + shiftOf(n->s, bs); }
        n->statY = ab;
        up = std::max(up, ab); dn = std::max(dn, H - ab);
      } else if (t.k == Item::SPACE && bs.ws >= 2) real = true;
    }
    if (!real && !brk) {  // nothing but spaces and placed boxes
      for (size_t k = i; k < end; k++) if (it[k].k == Item::PLACED) { it[k].n->statX = x0; it[k].n->statY = y; it[k].n->iflow = false; }
      for (size_t k = i; k < end; k++) { if (it[k].k == Item::OPEN) open.push_back(it[k].n); else if (it[k].k == Item::CLOSE && !open.empty()) open.pop_back(); }
      i = end;
      continue;
    }
    // spaces at the end don't count
    size_t last = end;
    if (bs.ws != 2 && bs.ws != 3) while (last > i && (it[last - 1].k == Item::SPACE || it[last - 1].k == Item::PLACED)) last--;
    float w = 0;
    bool sp = true;
    for (size_t k = i; k < last; k++) { Item &t = it[k]; if (t.k == Item::OPEN) w += t.n->mg[3] + t.n->pw[3]; else if (t.k == Item::CLOSE) w += t.n->mg[1] + t.n->pw[1]; else if (t.k == Item::SPACE) { if (!sp || t.n->s.ws >= 2 || t.s.empty()) w += t.w; sp = !t.s.empty(); } else { w += t.w; if (t.k != Item::PLACED) sp = false; } }
    float ls = 0;
    (void)ls;
    float px = x0 + (bs.align == 1 ? std::max(0.f, (W - w) / 2) : bs.align == 2 ? std::max(0.f, W - w) : 0), py = y + up;
    if (!any) { if (firstBase) *firstBase = py; any = true; }
    if (lastBase) *lastBase = py;
    Vec<std::pair<Node *, float>> from;
    for (Node *o : open) from.push_back({o, px});
    float bl = base;
    sp = true;
    auto piece = [&](Node *o, float a, float b, float raise) { float as, de; text::metrics(faceOf(o->s), as, de); as *= o->s.size; de *= o->s.size; o->rects.insert(o->rects.end(), {a, py - raise - as - o->pw[0], b - a, as + de + o->pw[0] + o->pw[2]}); };
    for (size_t k = i; k < end; k++) {
      Item &t = it[k];
      switch (t.k) {
        case Item::OPEN: px += t.n->mg[3]; bl += shiftOf(t.n->s, t.n->parent->s); from.push_back({t.n, px}); px += t.n->pw[3]; open.push_back(t.n); break;
        case Item::CLOSE: px += t.n->pw[1]; if (!from.empty()) { piece(t.n, from.back().second, px, bl); from.pop_back(); } bl -= shiftOf(t.n->s, t.n->parent->s); px += t.n->mg[1]; if (!open.empty()) open.pop_back(); break;
        case Item::SPACE: if (k >= last || (sp && t.n->s.ws < 2 && !t.s.empty())) break; if (!t.n->frags.empty() && t.n->frags.back().y == py - bl && std::fabs(t.n->frags.back().x + t.n->frags.back().w - px) < 0.01f) { t.n->frags.back().s += t.s; t.n->frags.back().w += t.w; } px += t.w; sp = !t.s.empty(); break;
        case Item::WORD: {
          auto &f = t.n->frags;
          if (!f.empty() && f.back().y == py - bl && std::fabs(f.back().x + f.back().w - px) < 0.01f) { f.back().s += t.s; f.back().w += t.w; } else f.push_back({t.s, px, py - bl, t.w});
          px += t.w; sp = false;
          break;
        }
        case Item::BOX: t.n->x = px + t.n->mg[3]; t.n->y = py - bl - t.n->statY + t.n->mg[0]; if (t.n->s.va == 3) t.n->y = y + up + dn - t.n->h - t.n->mg[2]; t.n->iflow = false; px += t.w; sp = false; if (t.n->s.pos == 1 || t.n->s.pos == 4) { t.n->x += t.n->s.left.set() ? t.n->s.left.at(W) : -t.n->s.right.at(W); t.n->y += t.n->s.top.set() ? t.n->s.top.at(0) : -t.n->s.bottom.at(0); } break;
        case Item::PLACED: t.n->statX = px; t.n->statY = y; t.n->iflow = false; break;
        default: break;
      }
    }
    for (auto &f : from) { float r = 0; for (Node *q = f.first; q; q = q->parent) { r += shiftOf(q->s, q->parent ? q->parent->s : bs); if (q->parent == box) break; } piece(f.first, f.second, px, r); }
    y += up + dn;
    i = end;
    if (brk) i++;
  }
  // each inline box is as large as its pieces together
  std::function<void(Node *)> wrapUp = [&](Node *c) {
    if (gone(c) || out(c)) return;
    if (isText(c)) { bool f = true; for (auto &r : c->frags) { float x1 = f ? r.x : std::min(c->x, r.x), x2 = f ? r.x + r.w : std::max(c->x + c->w, r.x + r.w); if (f) c->y = r.y - c->s.size; c->x = x1; c->w = x2 - x1; c->h = r.y + c->s.size * 0.25f - c->y; f = false; } return; }
    if (c->s.disp != D_INLINE || replaced(c)) return;
    each(c, wrapUp);
    float a = 1e9, b = 1e9, d = -1e9, e = -1e9;
    for (size_t k = 0; k + 3 < c->rects.size(); k += 4) { a = std::min(a, c->rects[k]); b = std::min(b, c->rects[k + 1]); d = std::max(d, c->rects[k] + c->rects[k + 2]); e = std::max(e, c->rects[k + 1] + c->rects[k + 3]); }
    if (d > a) { c->x = a; c->y = b; c->w = d - a; c->h = e - b; }
  };
  for (Node *c : run) wrapUp(c);
  return y - y0;
}
static void cutLong(Node *n, float x1) {  // "text-overflow: ellipsis"
  std::function<void(Node *)> go = [&](Node *c) {
    if (isText(c)) {
      int f = faceOf(c->s);
      for (size_t i = 0; i < c->frags.size(); i++) {
        auto &r = c->frags[i];
        if (r.x + r.w <= x1 + 0.5f) continue;
        float dots = text::width(f, c->s.size, c->s.ls, "…", "…" + 3);
        while (!r.s.empty() && r.x + r.w + dots > x1) { size_t k = r.s.size() - 1; while (k > 0 && (r.s[k] & 0xC0) == 0x80) k--; r.s.resize(k); r.w = text::width(f, c->s.size, c->s.ls, r.s.data(), r.s.data() + r.s.size()); }
        if (r.x < x1) { r.s += "…"; r.w += dots; }
      }
      return;
    }
    each(c, go);
  };
  each(n, go);
}

// ---- how wide something wants to be: at least, and at most
static void runWidth(const Vec<Node *> &run, float &mn, float &mx) {
  Vec<Item> it;
  for (Node *c : run) items(c, it);
  float line = 0, word = 0;
  bool sp = true;
  mn = mx = 0;
  float pend = 0;
  for (auto &t : it) {
    switch (t.k) {
      case Item::OPEN: edges(t.n, 0); line += t.n->mg[3] + t.n->pw[3]; word += t.n->mg[3] + t.n->pw[3]; break;
      case Item::CLOSE: line += t.n->mg[1] + t.n->pw[1]; word += t.n->mg[1] + t.n->pw[1]; break;
      case Item::SPACE: if (t.s.empty()) { mn = std::max(mn, word); word = 0; break; } if (sp && t.n->s.ws < 2) break; pend = t.w; line += t.w; if (t.brk) { mn = std::max(mn, word); word = 0; } else word += t.w; sp = true; break;
      case Item::WORD: line += t.w; word += t.w; sp = false; pend = 0; break;
      case Item::BOX: { float a, b; edges(t.n, 0); intrinsic(t.n, a, b); a += t.n->mg[1] + t.n->mg[3]; b += t.n->mg[1] + t.n->mg[3]; line += b; if (t.n->parent && t.n->parent->s.ws == 1) word += b; else { mn = std::max(mn, std::max(word, a)); word = 0; } sp = false; pend = 0; break; }
      case Item::BR: mx = std::max(mx, line - pend); mn = std::max(mn, word); line = word = pend = 0; sp = true; break;
      default: break;
    }
  }
  mx = std::max(mx, line - pend);
  mn = std::max(mn, word);
  if (mn > mx) mn = mx;
}
static bool inlineKid(Node *c) { return isText(c) || (!blockish(c->s.disp)) || out(c); }
static float attrNum(Node *n, int k, float d) { const Str *v = getAttr(n, k); return v ? (float)atof(v->c_str()) : d; }
static void replacedSize(Node *n, float &w, float &h) {  // the size of what's inside
  names();
  float a, d;
  text::metrics(faceOf(n->s), a, d);
  float lh = lineH(n->s, a, d);
  if (n->tag == tagInput) {
    const Str *t = getAttr(n, kType);
    if (t && (*t == "checkbox" || *t == "radio")) { w = h = 13; return; }
    if (t && *t == "range") { w = 129; h = 16; return; }
    if (t && *t == "hidden") { w = h = 0; return; }
    if (t && *t == "file") { w = 250; h = lh; return; }
    w = attrNum(n, kSize, 20) * n->s.size * 0.52f; h = std::max(lh, (a + d) * n->s.size); return;
  }
  if (n->tag == tagSelect) {
    w = 0;
    int f = faceOf(n->s);
    std::function<void(Node *)> go = [&](Node *q) { for (Node *c : q->kids) { if (c->tag == tagOption) { Str s = textOf(c); w = std::max(w, text::width(f, n->s.size, n->s.ls, s.data(), s.data() + s.size())); } else go(c); } };
    go(n);
    w += n->s.appearNone ? 0 : 20; h = std::max(lh, (a + d) * n->s.size); return;
  }
  if (n->tag == tagTextarea) { w = attrNum(n, kCols, 20) * n->s.size * 0.6f; h = attrNum(n, kRows, 2) * lh; return; }
  if (n->tag == tagSvg) {
    const Str *v = getAttr(n, kView);
    float b[4] = {0, 0, 300, 150};
    if (v) sscanf(v->c_str(), "%f%*[ ,]%f%*[ ,]%f%*[ ,]%f", b, b + 1, b + 2, b + 3);
    w = attrNum(n, kW, v ? -1 : 300); h = attrNum(n, kH, v ? -1 : 150);
    if (w < 0 && h < 0) { w = 300; h = 300 * b[3] / std::max(1.f, b[2]); } else if (w < 0) w = h * b[2] / std::max(1.f, b[3]); else if (h < 0) h = w * b[3] / std::max(1.f, b[2]);
    return;
  }
  w = attrNum(n, kW, n->tag == tagCanvas ? 300 : 0); h = attrNum(n, kH, n->tag == tagCanvas ? 150 : 0);
}
struct Place { Node *n; int c, r, cs, rs; };
static void placeGrid(Node *n, int cols, Vec<Place> &o, int &rows);
static int gridCols(Node *n, float W, Vec<Track> &t);
static Vec<Node *> cells(Node *row) { Vec<Node *> v; for (Node *c : row->kids) if (c->tag && c->s.disp == D_CELL) v.push_back(c); return v; }
static void tableRows(Node *n, Vec<Node *> &o) { for (Node *c : n->kids) { if (!c->tag || gone(c)) continue; if (c->s.disp == D_ROW) o.push_back(c); else if (c->s.disp == D_ROWGROUP) tableRows(c, o); } }
static void tableCols(Node *n, Vec<float> &mn, Vec<float> &mx) {
  names();
  Vec<Node *> rows;
  tableRows(n, rows);
  for (Node *r : rows) { size_t k = 0; for (Node *c : cells(r)) { edges(c, 0); float a, b; intrinsic(c, a, b); int sp = std::max(1, (int)attrNum(c, kSpan, 1)); if (mn.size() < k + sp) { mn.resize(k + sp); mx.resize(k + sp); } if (sp == 1) { mn[k] = std::max(mn[k], a); mx[k] = std::max(mx[k], b); } k += sp; } }
}
static void intrinsic(Node *n, float &mn, float &mx) {
  if (n->minC >= 0 && !n->ldirty) { mn = n->minC; mx = n->maxC; return; }
  if (n->minC >= 0) { mn = n->minC; mx = n->maxC; return; }
  mn = mx = 0;
  const Style &s = n->s;
  if (isText(n)) { runWidth({n}, mn, mx); n->minC = mn; n->maxC = mx; return; }
  float keepPw[4], keepMg[4];
  memcpy(keepPw, n->pw, sizeof keepPw); memcpy(keepMg, n->mg, sizeof keepMg);
  edges(n, 0);
  float pad = hpad(n), H = -1;
  if (s.h.set() && !s.h.usesPct()) H = s.h.px + (s.borderBox ? 0 : vpad(n));
  if (s.w.set() && !s.w.usesPct()) mn = mx = s.w.px + (s.borderBox ? 0 : pad);
  else if (s.ratio > 0 && H > 0 && !s.w.set()) mn = mx = H * s.ratio;
  else {
    if (replaced(n)) { float w, h; replacedSize(n, w, h); mn = mx = w; if (s.w.usesPct() || (s.maxW.set() && s.maxW.usesPct())) mn = 0; }
    else if (flexD(s.disp)) {
      int k = 0;
      float gap = s.gapC.at(0);
      each(n, [&](Node *c) {
        if (gone(c) || out(c) || (isText(c) && space(c->text))) return;
        edges(c, 0);
        float a, b;
        intrinsic(c, a, b);
        if (!isText(c) && !s.col) { if (c->s.basis.set() && !c->s.basis.usesPct() && c->s.basis.px > 0) { b = std::max(a, c->s.basis.px + (c->s.borderBox ? 0 : hpad(c))); } if (c->s.shrink == 0) a = b; else if (c->s.w.set() && !c->s.w.usesPct()) {} else if (c->s.ox) a = c->s.minW.set() ? c->s.minW.px : hpad(c); else if (c->s.minW.set()) a = std::min(a, std::max(c->s.minW.px, hpad(c))); }
        a += c->mg[1] + c->mg[3]; b += c->mg[1] + c->mg[3];
        if (s.col) { mn = std::max(mn, a); mx = std::max(mx, b); }
        else { mx += b + (k ? gap : 0); if (s.wrap) mn = std::max(mn, a); else mn += a + (k ? gap : 0); k++; }
      });
    } else if (gridD(s.disp)) {
      Vec<Track> t;
      int cols = gridCols(n, -1, t), rows = 0;
      Vec<Place> p;
      placeGrid(n, cols, p, rows);
      for (auto &q : p) cols = std::max(cols, q.c + q.cs);
      Vec<float> A(cols, 0), B(cols, 0);
      for (int i = 0; i < cols; i++) { if (i < (int)t.size()) { if (t[i].max.k == Len::VAL && !t[i].fr) { A[i] = t[i].min.k == Len::VAL ? t[i].min.px : t[i].max.px; B[i] = t[i].max.px; } } }
      for (auto &q : p) { edges(q.n, 0); float a, b; intrinsic(q.n, a, b); a += q.n->mg[1] + q.n->mg[3]; b += q.n->mg[1] + q.n->mg[3]; if (q.cs == 1) { bool fx = q.c < (int)t.size() && t[q.c].max.k == Len::VAL && !t[q.c].fr; if (!fx) { bool zero = q.c < (int)t.size() && t[q.c].min.k == Len::VAL; A[q.c] = std::max(A[q.c], zero ? t[q.c].min.px : a); B[q.c] = std::max(B[q.c], b); } } }
      float gap = s.gapC.at(0), fr = 0;
      for (int i = 0; i < cols; i++) if (i < (int)t.size() && t[i].fr > 0) fr = std::max(fr, B[i] / t[i].fr);
      for (int i = 0; i < cols; i++) { if (i < (int)t.size() && t[i].fr > 0) B[i] = fr * t[i].fr; mn += A[i]; mx += B[i]; }
      mn += gap * std::max(0, cols - 1); mx += gap * std::max(0, cols - 1);
      for (auto &q : p) if (q.cs > 1) { float a, b; intrinsic(q.n, a, b); if (q.cs == cols) mx = std::max(mx, b); }
    } else if (s.disp == D_TABLE) { Vec<float> a, b; tableCols(n, a, b); for (float v : a) mn += v; for (float v : b) mx += v; }
    else {
      Vec<Node *> run;
      auto done = [&]() { if (run.empty()) return; float a, b; runWidth(run, a, b); mn = std::max(mn, a); mx = std::max(mx, b); run.clear(); };
      each(n, [&](Node *c) {
        if (gone(c) || out(c)) return;
        if (inlineKid(c)) { run.push_back(c); return; }
        done();
        edges(c, 0);
        float a, b;
        intrinsic(c, a, b);
        mn = std::max(mn, a + c->mg[1] + c->mg[3]); mx = std::max(mx, b + c->mg[1] + c->mg[3]);
      });
      done();
    }
    mn += pad; mx += pad;
  }
  float extra = s.borderBox ? 0 : pad;
  if (s.maxW.set() && !s.maxW.usesPct()) { mn = std::min(mn, s.maxW.px + extra); mx = std::min(mx, s.maxW.px + extra); }
  if (s.minW.set() && !s.minW.usesPct()) { mn = std::max(mn, s.minW.px + extra); mx = std::max(mx, s.minW.px + extra); }
  memcpy(n->pw, keepPw, sizeof keepPw); memcpy(n->mg, keepMg, sizeof keepMg);
  n->minC = mn; n->maxC = mx;
}

// ---- putting a box down, with what "position: relative" moves it by
static void put(Node *c, float x, float y, float W, float H) {
  c->iflow = false;
  if (c->tag && (c->s.pos == 1 || c->s.pos == 4) && c->s.pos != 4) {
    if (c->s.left.set()) x += c->s.left.at(W); else if (c->s.right.set()) x -= c->s.right.at(W);
    if (c->s.top.set()) y += c->s.top.at(std::max(0.f, H)); else if (c->s.bottom.set()) y -= c->s.bottom.at(std::max(0.f, H));
  }
  c->x = x; c->y = y;
}
static float clampW(Node *n, float w, float av) { const Style &s = n->s; float e = s.borderBox ? 0 : hpad(n); if (s.maxW.set() && !(s.maxW.usesPct() && av < 0)) w = std::min(w, s.maxW.at(av) + e); if (s.maxW.k == Len::CONTENT) { float a, b; intrinsic(n, a, b); w = std::min(w, b); } if (s.minW.set()) w = std::max(w, s.minW.at(std::max(0.f, av)) + e); if (s.minW.k == Len::CONTENT) { float a, b; intrinsic(n, a, b); w = std::max(w, b); } return std::max(w, hpad(n)); }
static float clampH(Node *n, float h, float av) { const Style &s = n->s; float e = s.borderBox ? 0 : vpad(n); if (s.maxH.set() && !(s.maxH.usesPct() && av < 0)) h = std::min(h, s.maxH.at(av) + e); if (s.minH.set() && !(s.minH.usesPct() && av < 0)) h = std::max(h, s.minH.at(av) + e); return std::max(h, vpad(n)); }
static void placedAt(Node *c, float x, float y) { c->statX = x; c->statY = y; c->iflow = false; }

// ---- blocks
static float blocks(Node *n, float W, float H, bool openTop, bool openBottom, float &topM, float &botM) {
  float x0 = n->pw[3], y = n->pw[0], prev = 0;
  bool first = true, any = false;
  topM = botM = 0;
  Vec<Node *> run;
  n->base1 = 0;
  auto flushRun = [&]() {
    if (run.empty()) return;
    bool real = false;
    for (Node *c : run) if (!(isText(c) && space(c->text) && c->s.ws < 2) && !(c->tag && out(c)) && !gone(c)) real = true;
    if (!real) { for (Node *c : run) { if (c->tag && out(c)) placedAt(c, x0, y + prev); else if (!gone(c)) resetInline(c); } run.clear(); return; }
    y += prev; prev = 0;
    float fb = 0, lb = 0, h = lines(n, run, x0, y, W, H, &fb, &lb);
    if (h > 0) { if (n->base1 <= 0) n->base1 = fb; if (n->s.disp == D_IBLOCK) n->base1 = lb; first = false; any = true; }
    y += h;
    run.clear();
  };
  each(n, [&](Node *c) {
    if (gone(c)) return;
    if (inlineKid(c)) { run.push_back(c); return; }
    flushRun();
    // (a block after others: its margin and theirs share the space)
    c->statX = -1e9f;
    lay(c, W, H, -1, -1);
    float mt = c->mg[0], mb = c->mg[2];
    if (first && openTop) { topM = mt; mt = 0; }
    float gap = first && openTop ? 0 : (prev >= 0 && mt >= 0 ? std::max(prev, mt) : prev < 0 && mt < 0 ? std::min(prev, mt) : prev + mt);
    y += gap;
    float x = x0 + c->mg[3], freeW = W - c->w - c->mg[1] - c->mg[3];
    if (freeW > 0) { bool l = c->s.m[3].k == Len::AUTO, r = c->s.m[1].k == Len::AUTO; if (l && r) x += freeW / 2; else if (l) x += freeW; }
    put(c, x, y, W, H);
    if (n->base1 <= 0 && c->base1 > 0) n->base1 = c->y + c->base1;
    y += c->h;
    prev = mb;
    first = false; any = true;
  });
  flushRun();
  if (any && openBottom) botM = prev; else y += prev;
  return y - n->pw[0];
}

// ---- flex boxes
struct FI { Node *n; float base, lo, hi, main, cross, mb, ma; bool frozen; };
static void shareOut(Al j, float room, int n, float &lead, float &gap) {
  lead = gap = 0;
  if (n < 1) return;
  if (room < 0 && (j == A_BETWEEN || j == A_AROUND || j == A_EVENLY)) return;
  if (j == A_CENTER) lead = room / 2;
  else if (j == A_END) lead = room;
  else if (j == A_BETWEEN) gap = n > 1 ? room / (n - 1) : 0;
  else if (j == A_AROUND) { gap = room / n; lead = gap / 2; }
  else if (j == A_EVENLY) { gap = room / (n + 1); lead = gap; }
}
static float flex(Node *n, float W, float H, float minHc) {
  const Style &s = n->s;
  bool col = s.col;
  float mainSz = col ? H : W, gap = (col ? s.gapR : s.gapC).at(std::max(0.f, mainSz)), cgap = (col ? s.gapC : s.gapR).at(0), x0 = n->pw[3], y0 = n->pw[0];
  Vec<FI> all;
  each(n, [&](Node *c) {
    if (gone(c)) return;
    if (isText(c) && space(c->text)) { c->frags.clear(); c->ldirty = false; return; }
    if (out(c)) { placedAt(c, x0, y0); return; }
    all.push_back({c, 0, 0, 1e9f, 0, 0, 0, 0, false});
  });
  std::stable_sort(all.begin(), all.end(), [](const FI &a, const FI &b) { return (a.n->tag ? a.n->s.order : 0) < (b.n->tag ? b.n->s.order : 0); });
  auto stretchy = [&](Node *c) { Al a = c->tag && c->s.self != A_AUTO ? c->s.self : s.items; return a == A_NORMAL || a == A_STRETCH; };
  for (auto &f : all) {
    Node *c = f.n;
    const Style &cs = c->s;
    edges(c, W);
    bool t = isText(c);
    f.mb = col ? c->mg[0] : c->mg[3]; f.ma = col ? c->mg[2] : c->mg[1];
    float pad = col ? vpad(c) : hpad(c), e = cs.borderBox ? 0 : pad;
    float mn = 0, mx = 0;
    if (!t && cs.basis.set() && !(cs.basis.usesPct() && mainSz < 0)) f.base = std::max(pad, cs.basis.at(mainSz) + e);
    else if (!t && (col ? cs.h : cs.w).set() && !((col ? cs.h : cs.w).usesPct() && mainSz < 0)) f.base = std::max(pad, (col ? cs.h : cs.w).at(mainSz) + e);
    else if (!col) { if (cs.ratio > 0 && !t && (cs.h.set() || (H >= 0 && stretchy(c)))) f.base = (cs.h.set() ? cs.h.at(std::max(0.f, H)) + (cs.borderBox ? 0 : vpad(c)) : H - c->mg[0] - c->mg[2]) * cs.ratio; else { intrinsic(c, mn, mx); f.base = mx; } }
    else {
      float cw = -1;
      if (t || !cs.w.set()) { if (stretchy(c) && !s.wrap && (t || (cs.m[1].k != Len::AUTO && cs.m[3].k != Len::AUTO))) cw = clampW(c, W - c->mg[1] - c->mg[3], W); else { intrinsic(c, mn, mx); cw = clampW(c, std::max(mn, std::min(mx, W - c->mg[1] - c->mg[3])), W); } }
      lay(c, W, H, cw, -1);
      f.base = c->h;
    }
    if (!t) {
      const Len &lo = col ? cs.minH : cs.minW, &hi = col ? cs.maxH : cs.maxW;
      if (hi.set() && !(hi.usesPct() && mainSz < 0)) f.hi = std::max(pad, hi.at(mainSz) + e);
      if (lo.set()) f.lo = lo.at(std::max(0.f, mainSz)) + e;
      else if ((col ? cs.oy : cs.ox) == 0) {
        if (!col) { intrinsic(c, mn, mx); f.lo = mn; const Len &w = cs.w; if (w.set() && !w.usesPct()) f.lo = std::min(f.lo, f.base); if (replaced(c)) f.lo = w.set() ? std::min(mn, f.base) : mn; }
        else { if (cs.basis.set() && cs.basis.px == 0 && cs.basis.pct == 0) { float cw = c->inFW; (void)cw; lay(c, W, H, stretchy(c) ? clampW(c, W - c->mg[1] - c->mg[3], W) : -1, -1); f.lo = c->h; } else f.lo = f.base; }
        f.lo = std::min(f.lo, f.hi);
      }
      f.lo = std::max(f.lo, pad);
    } else if (!col) { intrinsic(c, mn, mx); f.lo = mn; } else f.lo = f.base;
    f.main = std::max(f.lo, std::min(f.hi, f.base));
  }
  // into lines
  Vec<std::pair<size_t, size_t>> ln;
  if (!s.wrap || mainSz < 0) ln.push_back({0, all.size()});
  else {
    size_t a = 0;
    float x = 0;
    for (size_t i = 0; i < all.size(); i++) { float w = all[i].main + all[i].mb + all[i].ma; if (i > a && x + gap + w > mainSz + 0.05f) { ln.push_back({a, i}); a = i; x = w; } else x += (i > a ? gap : 0) + w; }
    ln.push_back({a, all.size()});
  }
  float total = 0;  // along, when it isn't given
  Vec<float> lc(ln.size(), 0);
  float mainUse = mainSz;
  if (mainUse < 0) {
    for (auto &f : all) total += f.main + f.mb + f.ma;
    total += gap * std::max<int>(0, (int)all.size() - 1);
    mainUse = col ? std::max(total, minHc) : total;
  }
  for (size_t L = 0; L < ln.size(); L++) {
    size_t a = ln[L].first, b = ln[L].second;
    if (a == b) continue;
    float gaps = gap * (b - a - 1), sum = gaps;
    for (size_t i = a; i < b; i++) sum += all[i].main + all[i].mb + all[i].ma;
    bool growing = sum < mainUse;
    for (size_t i = a; i < b; i++) { auto &f = all[i]; float g = f.n->tag ? (growing ? f.n->s.grow : f.n->s.shrink) : growing ? 0 : 1; f.frozen = g == 0 || (growing ? f.base > f.main : f.base < f.main); if (!f.frozen) f.main = f.base; }
    for (int it = 0; it < 12; it++) {
      float room = mainUse - gaps, G = 0;
      for (size_t i = a; i < b; i++) { auto &f = all[i]; room -= (f.frozen ? f.main : f.base) + f.mb + f.ma; if (!f.frozen) G += growing ? f.n->s.grow : (f.n->tag ? f.n->s.shrink : 1) * f.base; }
      if (G <= 0) break;
      if (growing && G < 1) room *= G;
      float over = 0;
      for (size_t i = a; i < b; i++) { auto &f = all[i]; if (f.frozen) continue; float w = f.base + (growing ? room * f.n->s.grow / G : room * (f.n->tag ? f.n->s.shrink : 1) * f.base / G); f.main = std::max(f.lo, std::min(f.hi, w)); over += f.main - w; }
      if (std::fabs(over) < 0.01f) break;
      bool did = false;
      for (size_t i = a; i < b; i++) { auto &f = all[i]; if (f.frozen) continue; float w = f.base + (growing ? room * f.n->s.grow / G : room * (f.n->tag ? f.n->s.shrink : 1) * f.base / G); if ((over > 0 && f.main > w) || (over < 0 && f.main < w)) { f.frozen = true; did = true; } }
      if (!did) break;
    }
    // across
    float up = 0, dn = 0;
    for (size_t i = a; i < b; i++) {
      auto &f = all[i];
      Node *c = f.n;
      if (!col) { lay(c, W, H, f.main, -1); f.cross = c->h; }
      else {
        float cw = -1, mn, mx;
        if (isText(c) || !c->s.w.set()) { if (stretchy(c) && (isText(c) || (c->s.m[1].k != Len::AUTO && c->s.m[3].k != Len::AUTO)) && ln.size() == 1) cw = clampW(c, W - c->mg[1] - c->mg[3], W); else { intrinsic(c, mn, mx); cw = clampW(c, std::max(mn, std::min(mx, W - c->mg[1] - c->mg[3])), W); } }
        lay(c, W, mainSz >= 0 || f.main != f.base ? f.main : H, cw, f.main);
        f.cross = c->w;
      }
      float m = col ? c->mg[1] + c->mg[3] : c->mg[0] + c->mg[2];
      Al al = c->tag && c->s.self != A_AUTO ? c->s.self : s.items;
      if (al == A_BASE && !col) { float bl = c->base1 > 0 ? c->base1 : c->h; up = std::max(up, bl + c->mg[0]); dn = std::max(dn, c->h - bl + c->mg[2]); }
      lc[L] = std::max(lc[L], f.cross + m);
    }
    lc[L] = std::max(lc[L], up + dn);
  }
  float crossDef = col ? W : H, crossSum = cgap * (ln.size() - 1);
  for (float v : lc) crossSum += v;
  if (!s.wrap && ln.size() == 1 && (crossDef >= 0 || (!col && minHc > 0))) { lc[0] = crossDef >= 0 ? crossDef : std::max(lc[0], minHc); crossSum = lc[0]; }
  float cLead = 0, cGap = 0;
  if (s.wrap && crossDef >= 0) {
    float room = crossDef - crossSum;
    if ((s.content == A_NORMAL || s.content == A_STRETCH) && room > 0) for (float &v : lc) v += room / ln.size();
    else shareOut(s.content, room, (int)ln.size(), cLead, cGap);
  }
  float cy = (col ? x0 : y0) + cLead;
  n->base1 = 0;
  for (size_t L = 0; L < ln.size(); L++) {
    size_t a = ln[L].first, b = ln[L].second;
    float used = gap * (b > a ? b - a - 1 : 0);
    int autos = 0;
    for (size_t i = a; i < b; i++) { auto &f = all[i]; used += f.main + f.mb + f.ma; if (f.n->tag) { autos += f.n->s.m[col ? 0 : 3].k == Len::AUTO; autos += f.n->s.m[col ? 2 : 1].k == Len::AUTO; } }
    float room = mainUse - used, lead = 0, g2 = 0, each1 = autos && room > 0 ? room / autos : 0;
    if (!autos || room < 0) { Al j = s.justify; if (s.rev) j = j == A_END ? A_START : (j == A_START || j == A_NORMAL) ? A_END : j; if (room < 0 && j == A_CENTER && false) j = A_START; shareOut(j, room, (int)(b - a), lead, g2); }
    float bl = 0;
    if (!col) for (size_t i = a; i < b; i++) { Node *c = all[i].n; Al al = c->tag && c->s.self != A_AUTO ? c->s.self : s.items; if (al == A_BASE) bl = std::max(bl, (c->base1 > 0 ? c->base1 : c->h) + c->mg[0]); }
    float p = (col ? y0 : x0) + lead;
    for (size_t q = a; q < b; q++) {
      auto &f = all[s.rev ? b - 1 - (q - a) : q];
      Node *c = f.n;
      const Style &cs = c->s;
      if (c->tag && cs.m[col ? 0 : 3].k == Len::AUTO) p += each1;
      p += f.mb;
      float m0 = col ? c->mg[3] : c->mg[0], m1 = col ? c->mg[1] : c->mg[2], room2 = lc[L] - f.cross - m0 - m1, off = 0;
      Al al = c->tag && cs.self != A_AUTO ? cs.self : s.items;
      bool a0 = c->tag && cs.m[col ? 3 : 0].k == Len::AUTO, a1 = c->tag && cs.m[col ? 1 : 2].k == Len::AUTO;
      if (a0 || a1) off = room2 > 0 ? (a0 && a1 ? room2 / 2 : a0 ? room2 : 0) : 0;
      else if (al == A_CENTER) off = room2 / 2;
      else if (al == A_END) off = room2;
      else if (al == A_BASE && !col) off = bl - (c->base1 > 0 ? c->base1 : c->h) - m0;
      else if ((al == A_NORMAL || al == A_STRETCH) && c->tag && !(col ? cs.w : cs.h).set() && std::fabs(room2) > 0.01f && !(cs.ratio > 0 && !col)) {
        float sz = lc[L] - m0 - m1;
        if (col) { sz = clampW(c, sz, W); if (std::fabs(sz - c->w) > 0.01f) lay(c, W, H, sz, f.main); }
        else { sz = clampH(c, sz, H); if (sz > c->h + 0.01f || crossDef >= 0) lay(c, W, sz, f.main, sz); }
      }
      if (col) put(c, cy + m0 + off, p, W, H); else put(c, p, cy + m0 + off, W, H);
      if (n->base1 <= 0) n->base1 = c->y + (c->base1 > 0 ? c->base1 : c->h);
      p += f.main + f.ma + gap + g2;
      if (c->tag && cs.m[col ? 2 : 1].k == Len::AUTO) p += each1;
    }
    cy += lc[L] + cgap + cGap;
  }
  return col ? mainUse : crossSum;
}

// ---- grids
static int gridCols(Node *n, float W, Vec<Track> &t) {
  const Style &s = n->s;
  if (s.cols.autoRep) {
    float gap = s.gapC.at(std::max(0.f, W)), fixed = 0, rep = 0;
    int k = s.cols.repAt;
    for (int i = 0; i < (int)s.cols.t.size(); i++) { auto &x = s.cols.t[i]; float w = x.min.set() ? x.min.at(std::max(0.f, W)) : x.max.at(std::max(0.f, W)); (i == k ? rep : fixed) += w + (i == k ? 0 : gap); }
    int m = W < 0 ? 1 : std::max(1, (int)std::floor((W - fixed + gap + 0.01f) / std::max(1.f, rep + gap)));
    if (s.cols.autoRep == 2) { int c = 0; each(n, [&](Node *q) { if (!gone(q) && !out(q) && !(isText(q) && space(q->text))) c++; }); m = std::max(1, std::min(m, c)); }
    for (int i = 0; i < (int)s.cols.t.size(); i++) for (int q = 0; q < (i == k ? m : 1); q++) t.push_back(s.cols.t[i]);
  } else t = s.cols.t;
  if (t.empty() && !s.areas.empty()) { Track a; a.fr = 0; t.resize(s.areas[0].size(), a); }
  if (t.empty()) t.push_back(Track());
  return (int)t.size();
}
static void placeGrid(Node *n, int cols, Vec<Place> &o, int &rows) {
  const Style &s = n->s;
  Vec<Vec<char>> used;
  auto taken = [&](int r, int c) { return r < (int)used.size() && c < (int)used[r].size() && used[r][c]; };
  auto take = [&](const Place &p) { for (int r = p.r; r < p.r + p.rs; r++) for (int c = p.c; c < p.c + p.cs; c++) { if ((int)used.size() <= r) used.resize(r + 1); if ((int)used[r].size() <= c) used[r].resize(c + 1); used[r][c] = 1; } };
  Vec<Node *> k;
  each(n, [&](Node *c) { if (gone(c)) return; if (isText(c) && space(c->text)) { c->frags.clear(); c->ldirty = false; return; } if (out(c)) { placedAt(c, n->pw[3], n->pw[0]); return; } k.push_back(c); });
  std::stable_sort(k.begin(), k.end(), [](Node *a, Node *b) { return (a->tag ? a->s.order : 0) < (b->tag ? b->s.order : 0); });
  int nr = (int)s.rows.t.size();
  auto line = [](int a, int b, int sp, int total, int &at, int &span) { if (a < 0) a = total + 2 + a; if (b < 0) b = total + 2 + b; if (a > 0 && b > 0) { at = std::min(a, b) - 1; span = std::max(1, std::abs(b - a)); } else if (a > 0) { at = a - 1; span = sp; } else if (b > 0) { span = sp; at = std::max(0, b - 1 - sp); } else { at = -1; span = sp; } };
  Vec<Place> later;
  for (Node *c : k) {
    Place p{c, -1, -1, 1, 1};
    if (c->tag) {
      if (!c->s.area.empty()) for (int r = 0; r < (int)s.areas.size(); r++) for (int q = 0; q < (int)s.areas[r].size(); q++) if (s.areas[r][q] == c->s.area) { if (p.r < 0) { p.r = r; p.c = q; } p.rs = r - p.r + 1; p.cs = q - p.c + 1; }
      if (p.r < 0) { line(c->s.gc0, c->s.gc1, c->s.gcs, cols, p.c, p.cs); line(c->s.gr0, c->s.gr1, c->s.grs, nr, p.r, p.rs); }
      if (p.c < 0) p.cs = std::min(p.cs, cols);
    }
    if (p.r >= 0 && p.c >= 0) { take(p); o.push_back(p); } else later.push_back(p);
  }
  int r = 0, c = 0;
  for (auto &p : later) {
    if (s.colFlow) { int q = 0; if (p.r < 0) p.r = 0; while (taken(p.r, q)) q++; p.c = q; take(p); o.push_back(p); continue; }
    if (p.c >= 0) { int q = p.c < c ? r + 1 : r; if (p.r < 0) { while ([&] { for (int i = 0; i < p.cs; i++) if (taken(q, p.c + i)) return true; return false; }()) q++; p.r = q; r = q; c = p.c + p.cs; } take(p); o.push_back(p); continue; }
    if (p.r >= 0) { int q = 0; while (taken(p.r, q)) q++; p.c = q; take(p); o.push_back(p); continue; }
    for (;;) {
      if (c + p.cs > cols) { r++; c = 0; }
      bool ok = true;
      for (int i = 0; i < p.cs; i++) if (taken(r, c + i)) ok = false;
      if (ok) break;
      c++;
    }
    p.r = r; p.c = c;
    c += p.cs;
    take(p);
    o.push_back(p);
  }
  rows = std::max((int)s.areas.size(), nr);
  for (auto &p : o) rows = std::max(rows, p.r + p.rs);
}
// how wide the columns are (or how high the rows): sizes that are given, then what's inside, then shares of the rest
static void sizeTracks(Vec<Track> &t, Vec<float> &mn, Vec<float> &mx, float room, float gap, bool stretch, Vec<float> &o) {
  size_t n = t.size();
  o.assign(n, 0);
  Vec<float> cap(n, 0);
  float used = gap * (n ? n - 1 : 0), frs = 0;
  float R = std::max(0.f, room);
  for (size_t i = 0; i < n; i++) {
    auto &x = t[i];
    float lo = x.min.set() ? x.min.at(R) : mn[i];
    if (x.fr > 0) { o[i] = lo; frs += x.fr; cap[i] = lo; }
    else if (x.fit) { o[i] = mn[i]; cap[i] = std::min(mx[i], x.max.at(R)); }
    else if (x.max.set() && !(x.max.usesPct() && room < 0)) { cap[i] = std::max(lo, x.max.at(R)); o[i] = x.min.set() ? lo : std::min(cap[i], mn[i]); }
    else { o[i] = lo; cap[i] = std::max(lo, mx[i]); }
    cap[i] = std::max(cap[i], o[i]);
  }
  for (float v : o) used += v;
  if (room < 0) {
    for (size_t i = 0; i < n; i++) o[i] = cap[i];
    if (frs > 0) { float f = 0; for (size_t i = 0; i < n; i++) if (t[i].fr > 0) f = std::max(f, std::max(mx[i], o[i]) / t[i].fr); for (size_t i = 0; i < n; i++) if (t[i].fr > 0) o[i] = f * t[i].fr; }
    return;
  }
  float left = room - used;
  for (int it = 0; it < 8 && left > 0.01f; it++) {
    int k = 0;
    for (size_t i = 0; i < n; i++) if (cap[i] > o[i] + 0.001f) k++;
    if (!k) break;
    float s = left / k;
    for (size_t i = 0; i < n; i++) if (cap[i] > o[i] + 0.001f) { float a = std::min(s, cap[i] - o[i]); o[i] += a; left -= a; }
  }
  if (frs > 0) {
    Vec<char> fixed(n, 0);
    for (int it = 0; it < 8; it++) {
      float sp = room - gap * (n - 1), f = 0;
      for (size_t i = 0; i < n; i++) if (t[i].fr > 0 && !fixed[i]) f += t[i].fr; else sp -= o[i];
      float u = std::max(0.f, sp) / std::max(1.f, f);
      bool again = false;
      for (size_t i = 0; i < n; i++) if (t[i].fr > 0 && !fixed[i]) { float lo = t[i].min.set() ? t[i].min.at(R) : mn[i]; if (u * t[i].fr < lo) { fixed[i] = 1; o[i] = lo; again = true; } }
      if (again) continue;
      for (size_t i = 0; i < n; i++) if (t[i].fr > 0 && !fixed[i]) o[i] = u * t[i].fr;
      break;
    }
  } else if (stretch && left > 0) {
    int k = 0;
    for (auto &x : t) if (!x.max.set() && !x.fit) k++;
    if (k) for (size_t i = 0; i < n; i++) if (!t[i].max.set() && !t[i].fit) o[i] += left / k;
  }
}
static float grid(Node *n, float W, float H, float minHc) {
  const Style &s = n->s;
  Vec<Track> ct;
  int cols = gridCols(n, W, ct), rows = 0;
  Vec<Place> ps;
  placeGrid(n, cols, ps, rows);
  for (auto &p : ps) cols = std::max(cols, p.c + p.cs);
  ct.resize(cols, Track());
  float cg = s.gapC.at(W), rg = s.gapR.at(std::max(0.f, H));
  Vec<float> mn(cols, 0), mx(cols, 0), cw;
  for (auto &p : ps) {
    edges(p.n, 0);
    if (p.cs != 1) continue;
    float a, b;
    intrinsic(p.n, a, b);
    if (p.n->tag && p.n->s.ox) a = std::min(a, hpad(p.n));
    mn[p.c] = std::max(mn[p.c], a + p.n->mg[1] + p.n->mg[3]); mx[p.c] = std::max(mx[p.c], b + p.n->mg[1] + p.n->mg[3]);
  }
  for (auto &p : ps) {  // what spans several columns widens those that aren't given
    if (p.cs == 1) continue;
    float a, b, A = cg * (p.cs - 1), B = A;
    intrinsic(p.n, a, b);
    int k = 0;
    bool fr = false;
    for (int i = p.c; i < p.c + p.cs; i++) { auto &t = ct[i]; if (t.fr > 0) fr = true; float g = t.max.set() ? t.max.at(W) : -1; A += g >= 0 ? g : mn[i]; B += g >= 0 ? g : mx[i]; if (g < 0) k++; }
    if (fr || !k) continue;
    for (int i = p.c; i < p.c + p.cs; i++) if (!ct[i].max.set()) { if (a > A) mn[i] += (a - A) / k; if (b > B) mx[i] += (b - B) / k; }
  }
  sizeTracks(ct, mn, mx, W, cg, s.justify == A_NORMAL || s.justify == A_STRETCH, cw);
  Vec<float> cx(cols + 1, 0);
  float tot = cg * (cols - 1), lead, extra;
  for (float v : cw) tot += v;
  shareOut(s.justify, W - tot, cols, lead, extra);
  for (int i = 0; i < cols; i++) cx[i + 1] = cx[i] + cw[i] + cg + extra;
  auto spanW = [&](const Place &p) { return cx[p.c + p.cs - 1] + cw[p.c + p.cs - 1] - cx[p.c]; };
  auto jOf = [&](Node *c) { Al a = c->tag && c->s.jself != A_AUTO ? c->s.jself : s.jitems; return a == A_NORMAL ? A_STRETCH : a; };
  auto aOf = [&](Node *c) { Al a = c->tag && c->s.self != A_AUTO ? c->s.self : s.items; return a == A_NORMAL ? A_STRETCH : a; };
  auto widthIn = [&](Node *c, float w) {
    edges(c, w);
    float room = w - c->mg[1] - c->mg[3], a, b;
    if (c->tag && c->s.w.set()) return -1.f;
    if (c->tag && c->s.ratio > 0 && c->s.h.set()) return -1.f;
    if (jOf(c) == A_STRETCH && !(c->tag && (c->s.m[1].k == Len::AUTO || c->s.m[3].k == Len::AUTO)) && !(c->tag && replaced(c))) return clampW(c, room, w);
    intrinsic(c, a, b);
    return clampW(c, std::max(a, std::min(b, room)), w);
  };
  Vec<Track> rt = s.rows.t;
  rt.resize(rows, s.autoRow);
  Vec<float> rmn(rows, 0), rh;
  for (auto &p : ps) { float w = spanW(p); lay(p.n, w, -1, widthIn(p.n, w), -1); if (p.rs == 1) rmn[p.r] = std::max(rmn[p.r], p.n->h + p.n->mg[0] + p.n->mg[2]); }
  for (auto &p : ps) if (p.rs > 1) { float g = rg * (p.rs - 1); int k = 0; for (int i = p.r; i < p.r + p.rs; i++) { g += rt[i].max.set() ? std::max(rmn[i], rt[i].max.at(0)) : rmn[i]; if (!rt[i].max.set()) k++; } float need = p.n->h + p.n->mg[0] + p.n->mg[2] - g; if (need > 0 && k) for (int i = p.r; i < p.r + p.rs; i++) if (!rt[i].max.set()) rmn[i] += need / k; }
  Vec<float> rmx = rmn;
  sizeTracks(rt, rmn, rmx, H >= 0 ? H : -1, rg, s.content == A_NORMAL || s.content == A_STRETCH, rh);
  float sum = rg * std::max(0, rows - 1);
  for (float v : rh) sum += v;
  if (H < 0 && minHc > sum && (s.content == A_NORMAL || s.content == A_STRETCH)) { int k = 0; for (auto &x : rt) if (!x.max.set()) k++; if (k) { for (int i = 0; i < rows; i++) if (!rt[i].max.set()) rh[i] += (minHc - sum) / k; sum = minHc; } }
  float rl = 0, re = 0, box = H >= 0 ? H : std::max(sum, minHc);
  shareOut(s.content, box - sum, rows, rl, re);
  Vec<float> ry(rows + 1, 0);
  for (int i = 0; i < rows; i++) ry[i + 1] = ry[i] + rh[i] + rg + re;
  n->base1 = 0;
  for (auto &p : ps) {
    Node *c = p.n;
    float w = spanW(p), h = ry[p.r + p.rs - 1] + rh[p.r + p.rs - 1] - ry[p.r], fw = widthIn(c, w), ah = h - c->mg[0] - c->mg[2];
    Al a = aOf(c), j = jOf(c);
    bool st = a == A_STRETCH && !(c->tag && (c->s.h.set() || c->s.m[0].k == Len::AUTO || c->s.m[2].k == Len::AUTO)) && !(c->tag && c->s.ratio > 0);
    if (st) lay(c, w, h, fw, c->tag ? clampH(c, ah, h) : ah);
    else if (c->tag && (c->s.h.usesPct() || c->s.maxH.usesPct())) lay(c, w, h, fw, -1);
    float ox = 0, oy = 0, fx = w - c->w - c->mg[1] - c->mg[3], fy = h - c->h - c->mg[0] - c->mg[2];
    bool l = c->tag && c->s.m[3].k == Len::AUTO, r = c->tag && c->s.m[1].k == Len::AUTO, t = c->tag && c->s.m[0].k == Len::AUTO, b = c->tag && c->s.m[2].k == Len::AUTO;
    if (l || r) ox = fx > 0 ? (l && r ? fx / 2 : l ? fx : 0) : 0; else if (j == A_CENTER) ox = fx / 2; else if (j == A_END) ox = fx;
    if (t || b) oy = fy > 0 ? (t && b ? fy / 2 : t ? fy : 0) : 0; else if (a == A_CENTER) oy = fy / 2; else if (a == A_END) oy = fy;
    put(c, n->pw[3] + lead + cx[p.c] + c->mg[3] + ox, n->pw[0] + rl + ry[p.r] + c->mg[0] + oy, w, h);
    if (n->base1 <= 0) n->base1 = c->y + (c->base1 > 0 ? c->base1 : c->h);
  }
  return sum;
}

// ---- tables
static float table(Node *n, float W, bool fill) {
  names();
  Vec<float> mn, mx;
  tableCols(n, mn, mx);
  size_t k = mn.size();
  float A = 0, B = 0;
  for (size_t i = 0; i < k; i++) { A += mn[i]; B += mx[i]; }
  Vec<float> w(k);
  if (W >= B) for (size_t i = 0; i < k; i++) w[i] = mx[i] + (fill && B > 0 ? (W - B) * mx[i] / B : 0);
  else for (size_t i = 0; i < k; i++) w[i] = mn[i] + (B > A ? std::max(0.f, W - A) * (mx[i] - mn[i]) / (B - A) : 0);
  Vec<float> x(k + 1, 0);
  for (size_t i = 0; i < k; i++) x[i + 1] = x[i] + w[i];
  Vec<Node *> rows;
  tableRows(n, rows);
  float y = n->pw[0];
  for (Node *r : rows) {
    auto cs = cells(r);
    float h = 0;
    size_t q = 0;
    for (Node *c : cs) { int sp = std::max(1, (int)attrNum(c, kSpan, 1)); lay(c, w[q], -1, x[std::min(k, q + sp)] - x[q], -1); h = std::max(h, c->h); q += sp; }
    if (r->s.h.set()) h = std::max(h, r->s.h.at(0));
    q = 0;
    for (Node *c : cs) { int sp = std::max(1, (int)attrNum(c, kSpan, 1)); float cw = x[std::min(k, q + sp)] - x[q], fy = (h - c->h) * (c->s.va == 1 ? 0.5f : c->s.va == 3 ? 1.f : 0.f); if (h > c->h) { lay(c, w[q], -1, cw, h); if (fy > 0) for (Node *z : c->kids) { std::function<void(Node *)> mv = [&](Node *o) { if (o->iflow) { for (auto &f : o->frags) f.y += fy; for (size_t e = 1; e < o->rects.size(); e += 4) o->rects[e] += fy; o->y += fy; each(o, mv); } else o->y += fy; }; if (!gone(z)) mv(z); c->ldirty = false; c->inFH = -3; } } put(c, x[q], 0, 0, 0); q += sp; }
    r->ldirty = false; r->iflow = false;
    Node *g = r->parent != n ? r->parent : nullptr;
    r->x = g ? 0 : n->pw[3]; r->w = x[k]; r->h = h;
    if (g) { if (r == rows[0] || g->statX != y) { bool firstIn = true; for (Node *o : rows) { if (o == r) break; if (o->parent == g) firstIn = false; } if (firstIn) { g->x = n->pw[3]; g->y = y; g->w = x[k]; g->h = 0; g->ldirty = false; g->iflow = false; } } r->y = y - g->y; g->h = y + h - g->y; } else r->y = y;
    y += h;
  }
  return y - n->pw[0];
}

// ---- one box
static void lay(Node *n, float avW, float avH, float fW, float fH) {
  if (!n->ldirty && n->inW == avW && n->inH == avH && n->inFW == fW && n->inFH == fH) return;
  n->inW = avW; n->inH = avH; n->inFW = fW; n->inFH = fH;
  const Style &s = n->s;
  edges(n, avW);
  if (isText(n)) {
    n->frags.clear();
    float mn, mx;
    if (fW < 0) { intrinsic(n, mn, mx); fW = std::min(mx, avW); }
    float fb = 0, h = lines(n, {n}, 0, 0, fW, -1, &fb, nullptr);
    n->iflow = false; n->x = n->y = 0; n->w = fW; n->h = h; n->base1 = fb; n->ldirty = false;
    return;
  }
  float px = hpad(n), py = vpad(n);
  bool openT = false, openB = false;
  float iw = 0, ih = 0;
  bool rep = replaced(n);
  if (rep) replacedSize(n, iw, ih);
  // a known height first: a set shape may take its width from it
  float H = -1;
  if (fH >= 0) H = fH;
  else if (s.h.set() && !(s.h.usesPct() && avH < 0)) H = clampH(n, s.h.at(avH) + (s.borderBox ? 0 : py), avH);
  float W;
  if (fW >= 0) W = fW;
  else if (s.w.set()) W = clampW(n, s.w.at(avW) + (s.borderBox ? 0 : px), avW);
  else if (s.ratio > 0 && H >= 0) W = clampW(n, H * s.ratio, avW);
  else if (rep) W = clampW(n, (n->tag == tagSvg || n->tag == tagImg || n->tag == tagCanvas) && H >= 0 && ih > 0 && s.h.set() ? (H - py) * iw / ih + px : iw + px, avW);
  else if (s.w.k == Len::CONTENT || s.disp == D_IBLOCK || s.disp == D_IFLEX || s.disp == D_IGRID || (s.disp == D_TABLE)) { float a, b; intrinsic(n, a, b); W = clampW(n, std::max(a, std::min(b, avW - n->mg[1] - n->mg[3])), avW); }
  else W = clampW(n, avW - n->mg[1] - n->mg[3], avW);
  if (H < 0 && s.ratio > 0) { H = clampH(n, W / s.ratio, avH); }
  n->w = W;
  float cw = std::max(0.f, W - px), ch = H >= 0 ? std::max(0.f, H - py) : -1, content = 0;
  float minHc = s.minH.set() && !(s.minH.usesPct() && avH < 0) ? s.minH.at(avH) - (s.borderBox ? py : 0) : 0;
  if (rep) {
    content = H >= 0 ? ch : (n->tag == tagSvg || n->tag == tagImg || n->tag == tagCanvas) && iw > 0 && (s.w.set() || fW >= 0) ? cw * ih / iw : ih;
    float a, d;
    text::metrics(faceOf(s), a, d);
    n->base1 = n->tag == tagInput || n->tag == tagSelect ? n->pw[0] + ((H >= 0 ? ch : content) - (a + d) * s.size) / 2 + a * s.size : 0;
  } else if (flexD(s.disp)) content = flex(n, cw, ch, minHc);
  else if (gridD(s.disp)) content = grid(n, cw, ch, minHc);
  else if (s.disp == D_TABLE) content = table(n, cw, true);
  else {
    // a plain block's first and last margins join its own
    bool plain = n->statX == -1e9f && s.disp == D_BLOCK && !s.ox && !s.oy && !out(n);
    openT = plain && n->pw[0] == 0;
    openB = plain && n->pw[2] == 0 && H < 0 && minHc <= 0;
    float tm, bm;
    content = blocks(n, cw, ch, openT, openB, tm, bm);
    if (openT) n->mg[0] = std::max(n->mg[0], tm);
    if (openB) n->mg[2] = std::max(n->mg[2], bm);
  }
  n->statX = 0;
  float full = content + py;
  n->h = H >= 0 ? H : clampH(n, full, avH);
  // a button's words sit in its middle
  if (n->tag == tagButton && !flexD(s.disp) && !gridD(s.disp) && n->h > full + 0.5f) {
    float d = (n->h - full) / 2;
    std::function<void(Node *)> mv = [&](Node *c) { if (gone(c) || out(c)) return; if (c->iflow) { for (auto &f : c->frags) f.y += d; for (size_t i = 1; i < c->rects.size(); i += 4) c->rects[i] += d; c->y += d; if (c->tag) each(c, mv); } else c->y += d; };
    each(n, mv);
    n->base1 += d;
    n->inFH = -3;  // (not to be moved twice)
  }
  // how far what's inside reaches
  n->ch = full; n->cw = W;
  if (s.ox || s.oy) {
    float r = 0, b = 0;
    std::function<void(Node *, float, float)> far = [&](Node *c, float ox, float oy) {
      if (gone(c) || out(c)) return;
      if (isText(c)) { for (auto &f : c->frags) { r = std::max(r, ox + (c->iflow ? 0 : c->x) + f.x + f.w); } if (!c->iflow) b = std::max(b, oy + c->y + c->h); return; }
      if (c->iflow) { each(c, [&](Node *k) { far(k, ox, oy); }); return; }
      r = std::max(r, ox + c->x + c->w + c->mg[1]); b = std::max(b, oy + c->y + c->h + std::max(0.f, c->mg[2]));
      if (!c->s.ox && !c->s.oy) each(c, [&](Node *k) { far(k, ox + c->x, oy + c->y); });
    };
    each(n, [&](Node *k) { far(k, 0, 0); });
    n->cw = std::max(W, r + n->pw[1] - (s.bs[1] ? s.bw[1] : 0)); n->ch = std::max(full, b + n->pw[2]);
    if (s.ellipsis && s.ox) cutLong(n, n->pw[3] + cw);
    float mxX, mxY;
    maxScroll(n, mxX, mxY);
    n->sx = std::min(n->sx, mxX); n->sy = std::min(n->sy, mxY);
  }
  n->ldirty = false;
}
void maxScroll(Node *n, float &x, float &y) { x = std::max(0.f, n->cw - n->w); y = std::max(0.f, n->ch - n->h); if (x < 0.5f) x = 0; if (y < 0.5f) y = 0; }

// ---- where a box's inside starts, from the inside of another
static void originIn(Node *p, Node *to, float &x, float &y) {
  x = y = 0;
  for (; p && p != to; p = p->parent) if (!p->iflow) { x += p->x - p->sx; y += p->y - p->sy; }
}
static bool holder(Node *p, bool fixed) { return !p->s.xf.empty() || p->s.fblur > 0 || (!fixed && p->s.pos != 0); }
static void placed(Node *n) {
  const Style &s = n->s;
  bool fx = s.pos == 3;
  Node *cb = n->parent;
  while (cb && !(cb->tag && holder(cb, fx))) cb = cb->parent;
  float bw, bh, ox, oy, bx = 0, by = 0;
  originIn(n->parent, cb, ox, oy);
  if (cb) {
    float l = bLeft(cb), t = bTop(cb), r = cb->s.bs[1] ? cb->s.bw[1] : 0, b = cb->s.bs[2] ? cb->s.bw[2] : 0;
    bw = cb->w - l - r; bh = cb->h - t - b; bx = l; by = t;
    if (cb->iflow) { ox = oy = 0; bx = cb->x + l; by = cb->y + t; originIn(n->parent, cb, ox, oy); }
  } else { bw = vw; bh = vh; }
  edges(n, bw);
  bool L = s.left.set(), R = s.right.set(), T = s.top.set(), B = s.bottom.set();
  float l = s.left.at(bw), r = s.right.at(bw), t = s.top.at(bh), b = s.bottom.at(bh), fW = -1, fH = -1;
  float roomW = bw - (L ? l : 0) - (R ? r : 0) - n->mg[1] - n->mg[3];
  if (!s.w.set()) {
    if (L && R && !replaced(n) && s.w.k == Len::AUTO) fW = clampW(n, roomW, bw);
    else if (s.ratio > 0 && (s.h.set() || (T && B))) fW = -1;
    else { float a, c; intrinsic(n, a, c); if (!L && !R) roomW = bw - n->mg[1] - n->mg[3] - std::max(0.f, n->statX + ox - bx); fW = clampW(n, std::max(a, std::min(c, roomW)), bw); }
  }
  if (!s.h.set() && T && B && !replaced(n)) fH = clampH(n, bh - t - b - n->mg[0] - n->mg[2], bh);
  float sx = n->statX, sy = n->statY;
  lay(n, bw, bh, fW, fH);
  n->statX = sx; n->statY = sy;
  float x, y;
  if (L) { x = bx + l + n->mg[3]; if (R && s.w.set()) { float f = bw - l - r - n->w; bool a = s.m[3].k == Len::AUTO, c = s.m[1].k == Len::AUTO; if (a && c) x += std::max(0.f, f / 2); else if (a) x += f; } }
  else if (R) x = bx + bw - r - n->mg[1] - n->w;
  else x = sx + ox + n->mg[3];
  if (T) { y = by + t + n->mg[0]; if (B && s.h.set()) { float f = bh - t - b - n->h; bool a = s.m[0].k == Len::AUTO, c = s.m[2].k == Len::AUTO; if (a && c) y += std::max(0.f, f / 2); } }
  else if (B) y = by + bh - b - n->mg[2] - n->h;
  else y = sy + oy + n->mg[0];
  // flex and grid put a placed child where they'd put a lone one
  if (n->parent && cb == n->parent && (flexD(cb->s.disp) || gridD(cb->s.disp))) {
    bool g = gridD(cb->s.disp), col = cb->s.col && !g;
    Al jm = g ? (s.jself != A_AUTO ? s.jself : cb->s.jitems) : cb->s.justify, cr = s.self != A_AUTO ? s.self : cb->s.items;
    float iw = cb->w - hpad(cb), ih = cb->h - vpad(cb);
    auto off = [](Al a, float r2) { return a == A_CENTER ? r2 / 2 : a == A_END ? r2 : 0.f; };
    if (!L && !R) x += off(col ? cr : jm, iw - n->w - n->mg[1] - n->mg[3]);
    if (!T && !B) y += off(col ? jm : cr, ih - n->h - n->mg[0] - n->mg[2]);
  }
  n->x = x - ox; n->y = y - oy;
  n->iflow = false;
}
static void placeAll(Node *n) {
  if (gone(n)) return;
  if (n->tag && out(n)) placed(n);
  if (n->tag) each(n, placeAll);
}
void layoutPage() {
  names();
  if (!root) return;
  root->x = root->y = 0;
  lay(root, vw, vh, vw, vh);
  root->iflow = false;
  placeAll(root);
}
void rect(Node *n, float &x, float &y, float &w, float &h) {
  x = n->x; y = n->y; w = n->w; h = n->h;
  bool in = n->iflow;
  for (Node *p = n; p; p = p->parent) {
    if (p != n) { if (p->iflow || (in && false)) continue; x += p->x - p->sx; y += p->y - p->sy; }
    if (!p->tag || p->s.xf.empty()) continue;
    float px = p->x, py = p->y, ox = px + p->s.tox.at(p->w), oy = py + p->s.toy.at(p->h);
    for (size_t i = p->s.xf.size(); i-- > 0;) { auto &f = p->s.xf[i]; if (f.t == Xf::TR) { x += f.x.at(p->w); y += f.y.at(p->h); } else if (f.t == Xf::SC) { x = ox + (x - ox) * f.a; y = oy + (y - oy) * f.b; w *= f.a; h *= f.b; } }
  }
}
}  // namespace page
