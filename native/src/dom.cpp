// The page's tree: reading HTML, matching selectors, working out each element's style, and what changes over time
#include <algorithm>
#include <cstring>
#include <map>
#include "css.h"

namespace page {
Node *root = nullptr, *body = nullptr, *hover = nullptr, *active = nullptr, *focus = nullptr, *openSelect = nullptr;
int openHot = -1;
bool focusKey = false;
float vw = 1280, vh = 720;
int tagInput, tagSelect, tagTextarea, tagCanvas, tagButton, tagOption, tagLabel, tagImg, tagSvg, tagStyle, tagBr;
static int aId, aClass, aStyle, aHidden, aDisabled, aChecked, aValue, aType, aPlaceholder, tagText;
static std::unordered_map<Str, int> ids;
static std::vector<std::unique_ptr<Str>> names;
static std::unordered_map<int, Node *> nodes;
static int nextId = 1;
static std::unordered_map<int, Vec<Node *>> byId;
static Vec<Sheet *> sheets;
static bool indexed = false, siblings = false, needLayout = true;
static double clockNow = 0;

int intern(const Str &s) {
  auto i = ids.find(s);
  if (i != ids.end()) return i->second;
  if (names.empty()) names.push_back(std::make_unique<Str>());
  names.push_back(std::make_unique<Str>(s));
  return ids[s] = (int)names.size() - 1;
}
const Str &name(int i) { return *names[i]; }
Node *node(int id) { auto i = nodes.find(id); return i == nodes.end() ? nullptr : i->second; }
static void initNames() {
  tagText = 0;
  tagInput = intern("input"); tagSelect = intern("select"); tagTextarea = intern("textarea"); tagCanvas = intern("canvas"); tagButton = intern("button");
  tagOption = intern("option"); tagLabel = intern("label"); tagImg = intern("img"); tagSvg = intern("svg"); tagStyle = intern("style"); tagBr = intern("br");
  aId = intern("id"); aClass = intern("class"); aStyle = intern("style"); aHidden = intern("hidden"); aDisabled = intern("disabled"); aChecked = intern("checked");
  aValue = intern("value"); aType = intern("type"); aPlaceholder = intern("placeholder");
}
static Node *make(int tag) {
  if (!tagInput) initNames();
  Node *n = new Node;
  n->id = nextId++;
  n->tag = tag;
  nodes[n->id] = n;
  return n;
}
Node *create(const Str &t) { if (!tagInput) initNames(); return make(intern(lower(t))); }
Node *createText(const Str &t) { Node *n = make(0); n->text = t; return n; }
bool isControl(Node *n) { return n->tag == tagInput || n->tag == tagSelect || n->tag == tagTextarea || n->tag == tagButton; }
bool attached(Node *n) { while (n) { if (n == root) return true; n = n->parent; } return false; }
bool shown(Node *n) { if (!attached(n)) return false; for (; n; n = n->parent) if (n->tag && n->s.disp == D_NONE) return false; return true; }

// ---- what has to be worked out again
void dirtyLayout(Node *n) {
  needLayout = true;
  for (; n; n = n->parent) { n->ldirty = true; n->minC = n->maxC = -1; if (n->tag && n->s.pos >= 2 && n->hadStyle) break; }
}
static void dirtyTree(Node *n) {
  n->restyle = true;
  n->base.reset();
  if (!n->kids.empty()) n->childRestyle = true;
  for (Node *c : n->kids) dirtyTree(c);
}
void dirtyStyle(Node *n) {
  if (n->pseudo) return;
  dirtyTree(n);
  // hidden parts keep their marks, so the way up has to be marked all the way
  for (Node *p = n->parent; p; p = p->parent) p->childRestyle = true;
  if (siblings && n->parent) { bool past = false; for (Node *c : n->parent->kids) { if (past) dirtyTree(c); if (c == n) past = true; } }
}
void restyleAll() { if (!root) return; dirtyTree(root); std::function<void(Node *)> f = [&](Node *n) { n->ldirty = true; n->minC = n->maxC = -1; if (n->before) f(n->before); if (n->after) f(n->after); for (Node *c : n->kids) f(c); }; f(root); needLayout = true; }

// ---- the tree
static void forget(Node *n) {
  if (hover == n) hover = nullptr;
  if (active == n) active = nullptr;
  if (focus == n) focus = nullptr;
  if (openSelect == n) openSelect = nullptr;
}
static void unindex(Node *n) {
  forget(n);
  if (n->nid) { auto &v = byId[n->nid]; v.erase(std::remove(v.begin(), v.end(), n), v.end()); }
  if (n->tag == tagStyle) dropSheet(n);
  for (Node *c : n->kids) unindex(c);
}
static void index(Node *n) {
  if (n->nid) { auto &v = byId[n->nid]; if (std::find(v.begin(), v.end(), n) == v.end()) v.push_back(n); }
  if (n->tag == tagStyle) addSheet(textOf(n), n);
  for (Node *c : n->kids) index(c);
}
static void destroy(Node *n) {  // what the game never held is gone for good
  Vec<Node *> k;
  k.swap(n->kids);
  for (Node *c : k) { c->parent = nullptr; if (c->wrapped) continue; destroy(c); }
  forget(n);
  delete n->before; delete n->after;
  nodes.erase(n->id);
  delete n;
}
void freeNode(int id) { Node *n = node(id); if (!n) return; n->wrapped = false; if (!n->parent && n != root) destroy(n); }
static void kidsChanged(Node *p) { dirtyLayout(p); if (p->hadStyle) { for (Node *c : p->kids) if (c->tag) { dirtyTree(c); } p->childRestyle = true; bool e = p->kids.size() <= 1; if (e) dirtyStyle(p); else for (Node *q = p->parent; q; q = q->parent) q->childRestyle = true; } }
void detach(Node *n) {
  Node *p = n->parent;
  if (!p) return;
  if (attached(n)) unindex(n);
  p->kids.erase(std::find(p->kids.begin(), p->kids.end(), n));
  n->parent = nullptr;
  kidsChanged(p);
}
void insert(Node *p, Node *c, Node *before) {
  for (Node *q = p; q; q = q->parent) if (q == c) return;
  detach(c);
  auto at = before ? std::find(p->kids.begin(), p->kids.end(), before) : p->kids.end();
  p->kids.insert(at, c);
  c->parent = p;
  if (attached(p)) index(c);
  dirtyTree(c);
  kidsChanged(p);
}
void clear(Node *n) {
  if (n->kids.empty()) return;
  bool at = attached(n);
  Vec<Node *> k;
  k.swap(n->kids);
  for (Node *c : k) { if (at) unindex(c); c->parent = nullptr; if (!c->wrapped) destroy(c); }
  kidsChanged(n);
}
Str textOf(Node *n) { if (!n->tag) return n->text; Str o; for (Node *c : n->kids) o += textOf(c); return o; }

// ---- attributes
const Str *getAttr(Node *n, int k) { for (auto &a : n->attrs) if (a.first == k) return &a.second; return nullptr; }
void setAttr(Node *n, const Str &k0, const Str &v) {
  Str kn = k0;
  int k = intern(kn);
  if (k == aStyle) { setCssText(n, v); return; }
  bool had = false;
  for (auto &a : n->attrs) if (a.first == k) { if (a.second == v) return; a.second = v; had = true; }
  if (!had) n->attrs.push_back({k, v});
  if (k == aId) { bool at = attached(n); if (n->nid && at) { auto &l = byId[n->nid]; l.erase(std::remove(l.begin(), l.end(), n), l.end()); } n->nid = v.empty() ? 0 : intern(v); if (n->nid && at) byId[n->nid].push_back(n); }
  else if (k == aClass) { n->cls.clear(); for (auto &c : splitTop(v, ' ')) n->cls.push_back(intern(c)); }
  else if (k == aDisabled) n->disabled = true;
  else if (k == aChecked) n->checked = true;
  else if (k == aValue && !n->valueSet) n->value = v;
  dirtyStyle(n);
  if (k == aValue || k == aType || k == aPlaceholder || n->tag == tagCanvas || n->tag == tagImg || n->tag == tagSvg) dirtyLayout(n);
}
void delAttr(Node *n, const Str &kn) {
  int k = intern(kn);
  if (k == aStyle) { setCssText(n, ""); return; }
  bool had = false;
  for (size_t i = 0; i < n->attrs.size(); i++) if (n->attrs[i].first == k) { n->attrs.erase(n->attrs.begin() + i); had = true; break; }
  if (!had) return;
  if (k == aClass) n->cls.clear();
  if (k == aId) { auto &l = byId[n->nid]; l.erase(std::remove(l.begin(), l.end(), n), l.end()); n->nid = 0; }
  if (k == aDisabled) n->disabled = false;
  if (k == aChecked) n->checked = false;
  dirtyStyle(n);
}
void setStyle(Node *n, const Str &prop, const Str &v0) {
  Str v = trim(v0);
  size_t im = v.rfind("!important");
  if (im != Str::npos) v = trim(v.substr(0, im));
  int k = intern(prop);
  for (size_t i = 0; i < n->inl.size(); i++) if (n->inl[i].first == k) {
    if (n->inl[i].second == v) return;
    if (v.empty()) n->inl.erase(n->inl.begin() + i); else n->inl[i].second = v;
    goto done;
  }
  if (v.empty()) return;
  n->inl.push_back({k, v});
done:
  if (prop[0] == '-') n->base.reset();
  n->restyle = true;
  for (Node *p = n->parent; p; p = p->parent) p->childRestyle = true;
}
Str getStyle(Node *n, const Str &prop) { int k = intern(prop); for (auto &a : n->inl) if (a.first == k) return a.second; return ""; }
void setCssText(Node *n, const Str &css) {
  n->inl.clear();
  for (auto &d : parseDecls(css)) { int k = intern(*d.name); bool had = false; for (auto &a : n->inl) if (a.first == k) { a.second = d.value; had = true; } if (!had) n->inl.push_back({k, d.value}); }
  n->base.reset();
  n->restyle = true;
  for (Node *p = n->parent; p; p = p->parent) p->childRestyle = true;
}

// ---- HTML
static void utf8(Str &o, unsigned u) {
  if (u < 0x80) o += (char)u;
  else if (u < 0x800) { o += (char)(0xC0 | u >> 6); o += (char)(0x80 | (u & 63)); }
  else if (u < 0x10000) { o += (char)(0xE0 | u >> 12); o += (char)(0x80 | (u >> 6 & 63)); o += (char)(0x80 | (u & 63)); }
  else { o += (char)(0xF0 | u >> 18); o += (char)(0x80 | (u >> 12 & 63)); o += (char)(0x80 | (u >> 6 & 63)); o += (char)(0x80 | (u & 63)); }
}
static Str entities(const Str &s) {
  if (s.find('&') == Str::npos) return s;
  static const std::unordered_map<Str, unsigned> E = {{"amp", '&'}, {"lt", '<'}, {"gt", '>'}, {"quot", '"'}, {"apos", '\''}, {"nbsp", 0xA0}, {"middot", 0xB7}, {"mdash", 0x2014}, {"ndash", 0x2013}, {"times", 0xD7},
    {"hellip", 0x2026}, {"rarr", 0x2192}, {"larr", 0x2190}, {"uarr", 0x2191}, {"darr", 0x2193}, {"bull", 0x2022}, {"deg", 0xB0}, {"laquo", 0xAB}, {"raquo", 0xBB}, {"rsaquo", 0x203A}, {"lsaquo", 0x2039}, {"copy", 0xA9}, {"minus", 0x2212}, {"infin", 0x221E}};
  Str o;
  for (size_t i = 0; i < s.size(); i++) {
    if (s[i] != '&') { o += s[i]; continue; }
    size_t e = s.find(';', i);
    if (e == Str::npos || e - i > 10) { o += '&'; continue; }
    Str n = s.substr(i + 1, e - i - 1);
    if (!n.empty() && n[0] == '#') { utf8(o, (unsigned)(n.size() > 1 && (n[1] | 32) == 'x' ? strtoul(n.c_str() + 2, nullptr, 16) : strtoul(n.c_str() + 1, nullptr, 10))); i = e; continue; }
    auto f = E.find(n);
    if (f == E.end()) { o += '&'; continue; }
    utf8(o, f->second);
    i = e;
  }
  return o;
}
static bool isVoid(const Str &t) { static const char *v[] = {"br", "img", "input", "meta", "link", "hr", "source", "path", "rect", "circle", "line", "polygon", "polyline", "ellipse", "wbr", "col"}; for (auto x : v) if (t == x) return true; return false; }
static void setAttrQuiet(Node *n, const Str &k, const Str &v) { setAttr(n, k, v); }
void parseInto(Node *top, const Str &h) {
  Node *cur = top;
  size_t i = 0;
  auto addText = [&](const Str &t) { if (t.empty()) return; Node *c = createText(entities(t)); c->parent = cur; cur->kids.push_back(c); };
  Vec<Node *> made;
  while (i < h.size()) {
    size_t lt = h.find('<', i);
    if (lt == Str::npos) { addText(h.substr(i)); break; }
    char nx = lt + 1 < h.size() ? h[lt + 1] : 0;
    if (!(isalpha((unsigned char)nx) || nx == '/' || nx == '!')) { addText(h.substr(i, lt + 1 - i)); i = lt + 1; continue; }
    if (lt > i) addText(h.substr(i, lt - i));
    if (nx == '!') { size_t e = h.compare(lt, 4, "<!--") == 0 ? h.find("-->", lt) : h.find('>', lt); if (e == Str::npos) break; i = e + (h[lt + 2] == '-' ? 3 : 1); continue; }
    if (nx == '/') {
      size_t e = h.find('>', lt);
      if (e == Str::npos) break;
      Str t = lower(trim(h.substr(lt + 2, e - lt - 2)));
      int k = intern(t);
      for (Node *p = cur; p && p != top; p = p->parent) if (p->tag == k) { cur = p->parent; break; }
      i = e + 1;
      continue;
    }
    size_t p = lt + 1;
    while (p < h.size() && (isalnum((unsigned char)h[p]) || h[p] == '-')) p++;
    Str t = lower(h.substr(lt + 1, p - lt - 1));
    // a list item, paragraph or option ends the one before it
    auto close = [&](std::initializer_list<const char *> l) { for (auto x : l) if (cur != top && cur->tag == intern(x)) { cur = cur->parent; return; } };
    if (t == "li") close({"li"});
    else if (t == "option") close({"option"});
    else if (t == "tr") { close({"td", "th"}); close({"tr"}); }
    else if (t == "td" || t == "th") close({"td", "th"});
    else if (t == "p" || t == "div" || t == "ul") close({"p"});
    Node *n = make(intern(t));
    bool self = false;
    while (p < h.size() && h[p] != '>') {
      if (isspace((unsigned char)h[p])) { p++; continue; }
      if (h[p] == '/') { self = true; p++; continue; }
      size_t a = p;
      while (p < h.size() && !isspace((unsigned char)h[p]) && h[p] != '=' && h[p] != '>' && !(h[p] == '/' && p + 1 < h.size() && h[p + 1] == '>')) p++;
      Str k = lower(h.substr(a, p - a)), v;
      if (p < h.size() && h[p] == '=') {
        p++;
        if (p < h.size() && (h[p] == '"' || h[p] == '\'')) { size_t e = h.find(h[p], p + 1); if (e == Str::npos) e = h.size(); v = h.substr(p + 1, e - p - 1); p = e + 1; }
        else { a = p; while (p < h.size() && !isspace((unsigned char)h[p]) && h[p] != '>') p++; v = h.substr(a, p - a); }
      }
      self = false;
      if (!k.empty()) setAttrQuiet(n, k, entities(v));
    }
    i = p + 1;
    n->parent = cur;
    cur->kids.push_back(n);
    if (t == "script" || t == "style" || t == "textarea" || t == "title") {
      size_t e = h.find("</" + t, i);
      if (e == Str::npos) e = h.size();
      Str in = h.substr(i, e - i);
      if (t == "textarea") { n->value = entities(in); }
      else if (t != "script" && !in.empty()) { Node *c = createText(in); c->parent = n; n->kids.push_back(c); }
      e = h.find('>', e);
      i = e == Str::npos ? h.size() : e + 1;
      continue;
    }
    if (!isVoid(t) && !self) cur = n;
  }
  bool at = attached(top);
  if (at) for (Node *c : top->kids) index(c);
  for (Node *c : top->kids) dirtyTree(c);
  kidsChanged(top);
}
Str html(Node *n) {
  if (!n->tag) { Str o; for (char c : n->text) { if (c == '<') o += "&lt;"; else if (c == '>') o += "&gt;"; else if (c == '&') o += "&amp;"; else o += c; } return o; }
  Str o = "<" + name(n->tag);
  for (auto &a : n->attrs) o += " " + name(a.first) + "=\"" + a.second + "\"";
  o += ">";
  for (Node *c : n->kids) o += html(c);
  return isVoid(name(n->tag)) ? o : o + "</" + name(n->tag) + ">";
}

// ---- matching
static int childAt(Node *n, bool last) {
  if (!n->parent) return 1;
  int k = 0;
  auto &K = n->parent->kids;
  if (!last) { for (Node *c : K) { if (c->tag) k++; if (c == n) break; } }
  else for (size_t i = K.size(); i-- > 0;) { if (K[i]->tag) k++; if (K[i] == n) break; }
  return k;
}
static bool isIn(Node *n, Node *of) { for (; of; of = of->parent) if (of == n) return true; return false; }
static bool matchFrom(Node *n, const Vec<Compound> &c, int i);
static bool one(Node *n, const Compound &c) {
  if (c.tag && c.tag != n->tag) return false;
  if (c.id && c.id != n->nid) return false;
  for (int k : c.cls) if (std::find(n->cls.begin(), n->cls.end(), k) == n->cls.end()) return false;
  for (auto &a : c.attrs) {
    const Str *v = getAttr(n, a.k);
    if (!v) return false;
    if (a.op == 0) continue;
    if (a.op == '=' && *v != a.v) return false;
    if (a.op == '^' && v->compare(0, a.v.size(), a.v) != 0) return false;
    if (a.op == '*' && v->find(a.v) == Str::npos) return false;
    if (a.op == '$' && (v->size() < a.v.size() || v->compare(v->size() - a.v.size(), Str::npos, a.v) != 0)) return false;
    if (a.op == '~') { bool f = false; for (auto &w : splitTop(*v, ' ')) f |= w == a.v; if (!f) return false; }
  }
  for (auto &q : c.ps) {
    bool r = false;
    switch (q.p) {
      case Compound::HOVER: r = hover && isIn(n, hover); break;
      case Compound::ACTIVE: r = active && isIn(n, active); break;
      case Compound::FOCUS: r = focus == n; break;
      case Compound::FOCUSV: r = focus == n && (focusKey || n->tag == tagTextarea || (n->tag == tagInput && !getAttr(n, aType))); break;
      case Compound::EMPTY: r = n->kids.empty(); break;
      case Compound::DISABLED: r = n->disabled; break;
      case Compound::CHECKED: r = n->checked; break;
      case Compound::ROOT: r = n == root; break;
      case Compound::NTH: case Compound::NTHLAST: { int k = childAt(n, q.p == Compound::NTHLAST) - q.b; r = q.a == 0 ? k == 0 : k % q.a == 0 && k / q.a >= 0; break; }
      default: break;
    }
    if (!r) return false;
  }
  for (auto &x : c.nots) if (matchFrom(n, x, (int)x.size() - 1)) return false;
  if (!c.iss.empty()) { bool any = false; for (auto &x : c.iss) any |= matchFrom(n, x, (int)x.size() - 1); if (!any) return false; }
  return true;
}
static bool matchFrom(Node *n, const Vec<Compound> &c, int i) {
  if (!n->tag || !one(n, c[i])) return false;
  if (i == 0) return true;
  switch (c[i].comb) {
    case '>': return n->parent && matchFrom(n->parent, c, i - 1);
    case '+': case '~': {
      if (!n->parent) return false;
      auto &K = n->parent->kids;
      size_t k = std::find(K.begin(), K.end(), n) - K.begin();
      while (k-- > 0) { if (!K[k]->tag) continue; if (matchFrom(K[k], c, i - 1)) return true; if (c[i].comb == '+') return false; }
      return false;
    }
    default: for (Node *p = n->parent; p; p = p->parent) if (matchFrom(p, c, i - 1)) return true; return false;
  }
}
static const Vec<Selector> &selFor(const Str &s) {
  static std::unordered_map<Str, Vec<Selector>> memo;
  auto i = memo.find(s);
  if (i != memo.end()) return i->second;
  Vec<Selector> v;
  if (!parseSelectors(s, v)) v.clear();
  return memo[s] = v;
}
bool matches(Node *n, const Str &s) { for (auto &x : selFor(s)) if (matchFrom(n, x.c, (int)x.c.size() - 1)) return true; return false; }
Node *find(Node *top, const Str &s, Vec<Node *> *all) {
  auto &S = selFor(s);
  if (!all && S.size() == 1 && S[0].c.size() == 1 && S[0].c[0].id && top == root) { auto i = byId.find(S[0].c[0].id); if (i != byId.end()) for (Node *n : i->second) if (matchFrom(n, S[0].c, 0)) return n; return nullptr; }
  Node *r = nullptr;
  std::function<bool(Node *)> go = [&](Node *n) {
    for (Node *c : n->kids) {
      if (!c->tag) continue;
      for (auto &x : S) if (matchFrom(c, x.c, (int)x.c.size() - 1)) { if (!all) { r = c; return true; } all->push_back(c); break; }
      if (go(c)) return true;
    }
    return false;
  };
  go(top);
  return r;
}

// ---- style sheets
struct Ref { const Selector *s; const Rule *r; int sheet, order; };
static std::unordered_map<int, Vec<Ref>> rId, rCls, rTag;
static Vec<Ref> rAny;
static Vec<char> mOk;
static void buildIndex() {
  rId.clear(); rCls.clear(); rTag.clear(); rAny.clear();
  siblings = false;
  int ord = 0;
  for (size_t k = 0; k < sheets.size(); k++) {
    Vec<char> ok;
    for (auto &m : sheets[k]->media) ok.push_back(mediaOk(m));
    for (auto &p : sheets[k]->sel) {
      ord++;
      const Rule &r = sheets[k]->rules[p.second];
      if ((r.media >= 0 && !ok[r.media]) || p.first.pseudo > 2) continue;
      for (auto &c : p.first.c) if (c.comb == '+' || c.comb == '~') siblings = true;
      const Compound &c = p.first.c.back();
      Ref f{&p.first, &r, (int)k, ord};
      if (c.id) rId[c.id].push_back(f);
      else if (!c.cls.empty()) rCls[c.cls[0]].push_back(f);
      else if (c.tag) rTag[c.tag].push_back(f);
      else rAny.push_back(f);
    }
  }
  indexed = true;
}
void addSheet(const Str &css, Node *owner) {
  dropSheet(owner);
  Sheet *s = new Sheet;
  s->owner = owner;
  parseSheet(css, *s);
  sheets.push_back(s);
  indexed = false;
  restyleAll();
}
void dropSheet(Node *owner) {
  if (!owner) return;
  for (size_t i = 0; i < sheets.size(); i++) if (sheets[i]->owner == owner) { delete sheets[i]; sheets.erase(sheets.begin() + i); indexed = false; restyleAll(); return; }
}

// ---- working out a style
static void inherit(Style &s, const Style &u) {
  s.color = u.color; s.font = u.font; s.weight = u.weight; s.size = u.size; s.lh = u.lh; s.lhPx = u.lhPx; s.ls = u.ls; s.italic = u.italic; s.align = u.align; s.tcase = u.tcase; s.ws = u.ws;
  s.visible = u.visible; s.events = u.events; s.anywhere = u.anywhere; s.cursor = u.cursor; s.listNone = u.listNone; s.tshadow = u.tshadow; s.vars = u.vars; s.accent = u.accent; s.tnum = u.tnum;
}
static bool sameInherit(const Style &a, const Style &b) {
  if (!(a.color == b.color && a.font == b.font && a.weight == b.weight && a.size == b.size && a.lh == b.lh && a.lhPx == b.lhPx && a.ls == b.ls && a.italic == b.italic && a.align == b.align && a.tcase == b.tcase && a.ws == b.ws && a.visible == b.visible &&
        a.events == b.events && a.anywhere == b.anywhere && a.cursor == b.cursor && a.listNone == b.listNone && a.tnum == b.tnum && a.tshadow.size() == b.tshadow.size())) return false;
  for (size_t i = 0; i < a.tshadow.size(); i++) { auto &x = a.tshadow[i], &y = b.tshadow[i]; if (!(x.c == y.c) || x.blur != y.blur || x.x != y.x || x.y != y.y) return false; }
  if (a.vars == b.vars) return true;
  return a.vars && b.vars && *a.vars == *b.vars;
}
static bool sameFont(const Style &a, const Style &b) { return a.font == b.font && a.weight == b.weight && a.size == b.size && a.lh == b.lh && a.lhPx == b.lhPx && a.ls == b.ls && a.align == b.align && a.tcase == b.tcase && a.ws == b.ws; }
static bool sameLen(const Len &a, const Len &b) { return a.k == b.k && a.px == b.px && a.pct == b.pct && (a.k != Len::EXPR); }
static bool sameTracks(const Tracks &a, const Tracks &b) { if (a.t.size() != b.t.size() || a.autoRep != b.autoRep) return false; for (size_t i = 0; i < a.t.size(); i++) if (!sameLen(a.t[i].min, b.t[i].min) || !sameLen(a.t[i].max, b.t[i].max) || a.t[i].fr != b.t[i].fr) return false; return true; }
static bool sameLayout(const Style &a, const Style &b) {
  if (!sameFont(a, b) || a.disp != b.disp || a.pos != b.pos || a.borderBox != b.borderBox || a.ox != b.ox || a.oy != b.oy || a.order != b.order || a.col != b.col || a.rev != b.rev || a.wrap != b.wrap || a.grow != b.grow || a.shrink != b.shrink ||
      a.justify != b.justify || a.items != b.items || a.self != b.self || a.content != b.content || a.jitems != b.jitems || a.jself != b.jself || a.colFlow != b.colFlow || a.areas != b.areas || a.area != b.area || a.gc0 != b.gc0 || a.gc1 != b.gc1 ||
      a.gcs != b.gcs || a.gr0 != b.gr0 || a.gr1 != b.gr1 || a.grs != b.grs || a.va != b.va || a.ratio != b.ratio || a.hasContent != b.hasContent || a.text != b.text) return false;
  const Len Style::*L[] = {&Style::top, &Style::right, &Style::bottom, &Style::left, &Style::w, &Style::h, &Style::minW, &Style::minH, &Style::maxW, &Style::maxH, &Style::basis, &Style::gapR, &Style::gapC, &Style::valign};
  for (auto l : L) if (!sameLen(a.*l, b.*l)) return false;
  for (int i = 0; i < 4; i++) if (!sameLen(a.m[i], b.m[i]) || !sameLen(a.p[i], b.p[i]) || a.bw[i] != b.bw[i] || a.bs[i] != b.bs[i]) return false;
  return sameTracks(a.cols, b.cols) && sameTracks(a.rows, b.rows) && sameLen(a.autoRow.max, b.autoRow.max);
}
struct Hit { const Vec<Decl> *d; int spec, order; };
static void collect(Node *n, int pseudo, Vec<Hit> &o) {
  auto run = [&](const Vec<Ref> &v) {
    for (auto &f : v) if (f.s->pseudo == pseudo && matchFrom(n, f.s->c, (int)f.s->c.size() - 1)) o.push_back({&f.r->d, f.sheet == 0 ? -1 : f.s->spec, f.order});
  };
  if (n->nid) { auto i = rId.find(n->nid); if (i != rId.end()) run(i->second); }
  for (int c : n->cls) { auto i = rCls.find(c); if (i != rCls.end()) run(i->second); }
  { auto i = rTag.find(n->tag); if (i != rTag.end()) run(i->second); }
  run(rAny);
  std::sort(o.begin(), o.end(), [](const Hit &a, const Hit &b) { return a.spec != b.spec ? a.spec < b.spec : a.order < b.order; });
}
static float remSize() { return root ? root->s.size : 16; }
static Style compute(Node *n, const Style &up, const Vec<Hit> &hits, const Vec<std::pair<int, Str>> *inl, std::shared_ptr<Style> *keep) {
  static const Vec<std::pair<int, Str>> none;
  if (!inl) inl = &none;
  Style s;
  inherit(s, up);
  bool important = false, vars = false;
  std::shared_ptr<Vars> own;
  auto setVar = [&](const Str &k, const Str &v) { if (!own) own = std::make_shared<Vars>(up.vars ? *up.vars : Vars()); (*own)[k] = v; };
  for (auto &h : hits) for (auto &d : *h.d) { if (d.important) important = true; if (d.prop == -2) setVar(*d.name, d.value); }
  for (auto &d : *inl) if (name(d.first)[0] == '-' && name(d.first)[1] == '-') { setVar(name(d.first), d.second); vars = true; }
  if (own) { s.vars = own; for (auto &kv : *own) if (kv.second.find("var(") != Str::npos) { bool ok = true; Style t; t.vars = std::make_shared<Vars>(*own); t.vars->erase(kv.first); if (up.vars && up.vars->count(kv.first)) (*t.vars)[kv.first] = up.vars->at(kv.first); Str v = subst(kv.second, t, ok); if (ok) kv.second = v; } }
  Cx cf{&up, up.size, n == root ? 16 : remSize()};
  auto pass = [&](bool font, bool imp, bool rules, bool inlined) {
    Cx c{&up, font ? up.size : s.size, n == root && !font ? s.size : cf.rem};
    auto put = [&](int prop, const Str &v) { bool ok = true; if (v.find("var(") == Str::npos) applyProp(prop, s, v, c); else { Str t = subst(v, s, ok); if (ok) applyProp(prop, s, t, c); } };
    if (rules) for (auto &h : hits) for (auto &d : *h.d) if (d.prop >= 0 && d.important == imp && isFontProp(d.prop) == font) put(d.prop, d.value);
    if (inlined) for (auto &d : *inl) { int p = propId(name(d.first)); if (p >= 0 && isFontProp(p) == font) put(p, d.second); }
  };
  pass(true, false, true, false);
  bool inlFont = false;
  for (auto &d : *inl) { int p = propId(name(d.first)); if (p >= 0 && isFontProp(p)) inlFont = true; }
  if (keep && !important && !vars && !inlFont) {
    pass(false, false, true, false);
    *keep = std::make_shared<Style>(s);
    pass(false, false, false, true);
    return s;
  }
  pass(true, false, false, true);
  if (important) pass(true, true, true, false);
  pass(false, false, true, true);
  if (important) pass(false, true, true, false);
  return s;
}
static void blockify(Style &s) { if (s.disp == D_INLINE || s.disp == D_IBLOCK) s.disp = D_BLOCK; else if (s.disp == D_IFLEX) s.disp = D_FLEX; else if (s.disp == D_IGRID) s.disp = D_GRID; }

// ---- change over time
enum { T_OPACITY, T_XF, T_BG, T_COLOR, T_BORDER, T_W, T_H, T_LEFT, T_RIGHT, T_TOP, T_BOTTOM, T_FILTER, T_MAXH, T_N };
static const char *tNames[] = {"opacity", "transform", "background-color", "color", "border-color", "width", "height", "left", "right", "top", "bottom", "filter", "max-height"};
static Vec<float> grab(const Style &s, int p, const Style *like = nullptr) {
  auto L = [](const Len &l) { return l.k == Len::VAL ? Vec<float>{l.px, l.pct} : Vec<float>{}; };
  switch (p) {
    case T_OPACITY: return {s.opacity};
    case T_BG: return {s.bg.r, s.bg.g, s.bg.b, s.bg.a};
    case T_COLOR: return {s.color.r, s.color.g, s.color.b, s.color.a};
    case T_BORDER: { Vec<float> v; for (auto &c : s.bc) { v.push_back(c.r); v.push_back(c.g); v.push_back(c.b); v.push_back(c.a); } return v; }
    case T_W: return L(s.w); case T_H: return L(s.h); case T_LEFT: return L(s.left); case T_RIGHT: return L(s.right); case T_TOP: return L(s.top); case T_BOTTOM: return L(s.bottom); case T_MAXH: return L(s.maxH);
    case T_FILTER: return {s.fblur, s.fsat, s.fbri, s.fgray, s.fcon};
    case T_XF: {
      Vec<float> v;
      if (s.xf.empty() && like) { for (auto &x : like->xf) { float one = x.t == Xf::SC ? 1.f : 0.f; v.insert(v.end(), {0, 0, 0, 0, one, one}); } return v; }
      for (auto &x : s.xf) v.insert(v.end(), {x.x.px, x.x.pct, x.y.px, x.y.pct, x.a, x.b});
      return v;
    }
  }
  return {};
}
static void put(Style &s, int p, const Vec<float> &v, const Style *like) {
  auto L = [&](Len &l) { if (v.size() == 2) l = Len::of(v[0], v[1]); };
  switch (p) {
    case T_OPACITY: s.opacity = v[0]; break;
    case T_BG: s.bg = {v[0], v[1], v[2], v[3]}; break;
    case T_COLOR: s.color = {v[0], v[1], v[2], v[3]}; break;
    case T_BORDER: for (int i = 0; i < 4; i++) s.bc[i] = {v[i * 4], v[i * 4 + 1], v[i * 4 + 2], v[i * 4 + 3]}; break;
    case T_W: L(s.w); break; case T_H: L(s.h); break; case T_LEFT: L(s.left); break; case T_RIGHT: L(s.right); break; case T_TOP: L(s.top); break; case T_BOTTOM: L(s.bottom); break; case T_MAXH: L(s.maxH); break;
    case T_FILTER: s.fblur = v[0]; s.fsat = v[1]; s.fbri = v[2]; s.fgray = v[3]; s.fcon = v[4]; break;
    case T_XF: if (like && s.xf.empty()) s.xf = like->xf; if (s.xf.size() * 6 == v.size()) for (size_t i = 0; i < s.xf.size(); i++) { auto &x = s.xf[i]; const float *q = &v[i * 6]; x.x = Len::of(q[0], q[1]); x.y = Len::of(q[2], q[3]); x.a = q[4]; x.b = q[5]; } break;
  }
}
static bool moves(int p) { return (p >= T_W && p <= T_BOTTOM) || p == T_MAXH; }
static float ease(int e, float t) {
  auto bez = [](float x1, float y1, float x2, float y2, float x) { float u = x; for (int i = 0; i < 6; i++) { float a = 1 - u, f = 3 * a * a * u * x1 + 3 * a * u * u * x2 + u * u * u - x, d = 3 * a * a * x1 + 6 * a * u * (x2 - x1) + 3 * u * u * (1 - x2); if (std::fabs(d) < 1e-5f) break; u -= f / d; u = std::min(1.f, std::max(0.f, u)); } float a = 1 - u; return 3 * a * a * u * y1 + 3 * a * u * u * y2 + u * u * u; };
  switch (e) { case 1: return t; case 0: return bez(0.25f, 0.1f, 0.25f, 1, t); case 2: return bez(0.42f, 0, 1, 1, t); case 3: return bez(0, 0, 0.58f, 1, t); default: return bez(0.42f, 0, 0.58f, 1, t); }
}
static Vec<int> moving;  // the elements that are changing
static void startMoving(Node *n) { if (std::find(moving.begin(), moving.end(), n->id) == moving.end()) moving.push_back(n->id); }
static void changeOver(Node *n, const Style &old) {
  auto &S = n->s;
  // what's on its way keeps going when it's headed to the same place
  Vec<Tween> keep;
  for (auto &t : n->tweens) if (grab(S, t.prop, &old) == t.b) keep.push_back(t);
  n->tweens = keep;
  for (auto &tr : S.trans) {
    if (tr.dur + tr.delay <= 0) continue;
    for (int p = 0; p < T_N; p++) {
      if (tr.prop != "all" && tr.prop != tNames[p] && !(p == T_BG && tr.prop == "background")) continue;
      bool on = false;
      for (auto &t : n->tweens) on |= t.prop == p;
      if (on) continue;
      Vec<float> a = grab(old, p, &S), b = grab(S, p, &old);
      if (a.size() != b.size() || a == b || a.empty()) continue;
      n->tweens.push_back({p, clockNow, tr.dur, tr.delay, tr.ease, a, b});
    }
  }
  for (auto &t : n->tweens) put(S, t.prop, t.prop == T_XF && t.a.size() ? t.a : t.a, &old);
  if (!n->tweens.empty()) startMoving(n);
}
static const Vec<std::pair<float, Vec<Decl>>> *framesOf(const Str &nm) { for (size_t i = sheets.size(); i-- > 0;) { auto f = sheets[i]->frames.find(nm); if (f != sheets[i]->frames.end()) return &f->second; } return nullptr; }
static void tick(Node *n, double now) {
  Style &s = n->s;
  bool lay = false;
  for (size_t i = 0; i < n->tweens.size();) {
    auto &t = n->tweens[i];
    float k = (float)((now - t.t0 - t.delay) / std::max(1.f, t.dur));
    if (k >= 1) { Style like = s; if (t.prop == T_XF) { put(s, t.prop, t.b, &like); } else put(s, t.prop, t.b, nullptr); lay |= moves(t.prop); n->tweens.erase(n->tweens.begin() + i); continue; }
    if (k > 0) { k = ease(t.ease, k); Vec<float> v(t.a.size()); for (size_t q = 0; q < v.size(); q++) v[q] = t.a[q] + (t.b[q] - t.a[q]) * k; put(s, t.prop, v, nullptr); lay |= moves(t.prop); }
    i++;
  }
  for (size_t i = 0; i < s.anims.size() && i < n->anims.size(); i++) {
    auto &a = s.anims[i];
    auto &st = n->anims[i];
    if (st.start < 0) continue;
    auto *fr = framesOf(a.name);
    if (!fr || fr->empty() || a.dur <= 0) { st.start = -1; continue; }
    double el = (now - st.start - a.delay) / a.dur;
    if (el < 0) continue;
    if (el >= a.count) { if (!a.fwd) { st.start = -1; n->restyle = true; for (Node *p = n->parent; p; p = p->parent) p->childRestyle = true; continue; } el = a.count; }
    float it = (float)std::floor(el), t = (float)(el - it);
    if (el >= a.count && t == 0) { t = 1; it -= 1; }
    if (a.alt && ((int)it & 1)) t = 1 - t;
    if (a.steps > 0) t = std::floor(t * a.steps) / a.steps;
    // the frames either side, for each thing they set
    Style A = s, B = s;
    Cx c{n->parent ? &n->parent->s : nullptr, s.size, remSize()};
    for (int p = 0; p < T_N; p++) {
      const Decl *da = nullptr, *db = nullptr;
      float ta = 0, tb = 1;
      for (auto &f : *fr) for (auto &d : f.second) {
        if (d.prop < 0) continue;
        const Str &nm = propName(d.prop);
        if (nm != tNames[p] && !(p == T_BG && nm == "background")) continue;
        if (f.first <= t) { da = &d; ta = f.first; } else if (!db) { db = &d; tb = f.first; }
      }
      if (!da && !db) continue;
      bool ok = true;
      if (da) applyProp(da->prop, A, subst(da->value, s, ok), c); else if (n->base) { Vec<float> v = grab(*n->base, p); if (!v.empty()) put(A, p, v, nullptr); if (p == T_XF) A.xf = n->base->xf; }
      if (db) applyProp(db->prop, B, subst(db->value, s, ok), c); else { if (da) applyProp(da->prop, B, subst(da->value, s, ok), c); tb = ta; }
      Vec<float> x = grab(A, p, &B), y = grab(B, p, &A);
      if (x.size() != y.size() || x.empty()) continue;
      float k = tb > ta ? (t - ta) / (tb - ta) : 0;
      if (a.steps == 0) k = ease(a.ease, k);
      for (size_t q = 0; q < x.size(); q++) x[q] += (y[q] - x[q]) * k;
      if (p == T_XF) s.xf = A.xf.empty() ? B.xf : A.xf;
      put(s, p, x, nullptr);
      lay |= moves(p);
    }
    if (el >= a.count) st.start = -1;
  }
  if (lay) dirtyLayout(n);
}
bool animate(double now) {
  clockNow = now;
  for (size_t i = 0; i < moving.size();) {
    Node *n = node(moving[i]);
    bool on = false;
    if (n && shown(n)) { tick(n, now); on = !n->tweens.empty(); for (auto &a : n->anims) on |= a.start >= 0; }
    else if (n) { n->tweens.clear(); }
    if (on) i++; else moving.erase(moving.begin() + i);
  }
  return !moving.empty();
}

// ---- the whole tree
static bool pseudoFor(Node *n, int which, Node *&slot) {
  Vec<Hit> h;
  collect(n, which, h);
  bool want = false;
  Style s;
  if (!h.empty()) { s = compute(n, n->s, h, nullptr, nullptr); want = s.hasContent && s.disp != D_NONE; }
  if (!want) { if (!slot) return false; nodes.erase(slot->id); for (Node *c : slot->kids) { nodes.erase(c->id); delete c; } delete slot; slot = nullptr; return true; }
  bool fresh = !slot;
  if (fresh) { slot = make(intern("::x")); slot->pseudo = true; slot->parent = n; }
  bool same = !fresh && sameLayout(slot->s, s);
  if (n->s.disp == D_FLEX || n->s.disp == D_IFLEX || n->s.disp == D_GRID || n->s.disp == D_IGRID || s.pos >= 2) blockify(s);
  if (!s.text.empty()) {
    if (slot->kids.empty()) { Node *t = createText(s.text); t->parent = slot; slot->kids.push_back(t); }
    slot->kids[0]->text = s.text;
    inherit(slot->kids[0]->s, s);
    slot->kids[0]->s.disp = D_INLINE;
  }
  slot->s = s;
  slot->hadStyle = true;
  if (!same) { slot->ldirty = true; slot->minC = slot->maxC = -1; for (Node *c : slot->kids) { c->ldirty = true; c->minC = c->maxC = -1; } }
  return !same;
}
static void style(Node *n, const Style &up, bool force) {
  if (!n->tag) {
    if (force || n->restyle || !n->hadStyle) {
      inherit(n->s, up);
      Disp d = n->parent && (n->parent->s.disp == D_FLEX || n->parent->s.disp == D_IFLEX || n->parent->s.disp == D_GRID || n->parent->s.disp == D_IGRID) ? D_BLOCK : D_INLINE;
      if (n->s.disp != d) { n->s.disp = d; }
      n->ldirty = true; n->minC = n->maxC = -1;
      n->restyle = false;
      n->hadStyle = true;
    }
    return;
  }
  bool down = false;
  if (force || n->restyle || !n->hadStyle) {
    Style old;
    bool had = n->hadStyle && n->s.disp != D_NONE;
    std::swap(old, n->s);
    if (n->base && !force) {
      Style s = *n->base;
      Cx c{&up, s.size, remSize()};
      for (auto &d : n->inl) { int p = propId(name(d.first)); if (p < 0) continue; if (isFontProp(p)) { n->base.reset(); break; } bool ok = true; Str v = subst(d.second, s, ok); if (ok) applyProp(p, s, v, c); }
      if (n->base) n->s = s;
    }
    if (!n->base || force) {
      Vec<Hit> h;
      collect(n, 0, h);
      n->base.reset();
      n->s = compute(n, up, h, &n->inl, &n->base);
    }
    Style &s = n->s;
    if (n->parent) { auto d = n->parent->s.disp; if (d == D_FLEX || d == D_IFLEX || d == D_GRID || d == D_IGRID || s.pos >= 2) blockify(s); }
    if (n->tag == tagImg && s.disp == D_INLINE) s.disp = D_IBLOCK;
    if ((n->tag == tagCanvas || n->tag == tagSvg) && s.disp == D_INLINE) s.disp = D_IBLOCK;
    n->restyle = false;
    n->hadStyle = true;
    if (had && s.disp != D_NONE) { if (!s.trans.empty()) changeOver(n, old); else n->tweens.clear(); } else n->tweens.clear();
    // animations begin when they're first named
    Vec<AnimState> as;
    for (size_t i = 0; i < s.anims.size(); i++) { AnimState a; a.name = s.anims[i].name; a.start = clockNow; if (had && i < n->anims.size() && n->anims[i].name == a.name) a.start = n->anims[i].start; as.push_back(a); }
    if (s.disp == D_NONE) as.clear();
    n->anims = as;
    if (!as.empty()) { startMoving(n); for (size_t i = 0; i < as.size(); i++) if (as[i].start < 0 && s.anims[i].fwd) { n->anims[i].start = clockNow - s.anims[i].delay - (double)s.anims[i].dur * s.anims[i].count; } }
    bool lay = !sameLayout(old, s) || !had;
    if (!s.anims.empty()) tick(n, clockNow);
    if (lay) dirtyLayout(n);
    if (s.pos != old.pos) for (Node *p = n->parent; p; p = p->parent) { p->ldirty = true; p->minC = p->maxC = -1; }
    down = !sameInherit(old, s) || !had || old.disp != s.disp;
    if (s.disp != D_NONE) { bool a = pseudoFor(n, 1, n->before), b = pseudoFor(n, 2, n->after); if (a || b) dirtyLayout(n); }
  }
  if (n->s.disp == D_NONE) { if (down) n->childRestyle = true; return; }
  if (down || n->childRestyle) {
    n->childRestyle = false;
    if (n->tag != tagSvg) for (Node *c : n->kids) style(c, n->s, down);
  }
}
void flush() {
  if (!root) return;
  if (!indexed) buildIndex();
  if (root->restyle || root->childRestyle) { static const Style top; style(root, top, false); }
  if (needLayout) { needLayout = false; layoutPage(); }
}

// ---- the pointer and the keyboard
static void touch(Node *a) { if (!a) return; while (a->parent && a->parent != body && a->parent != root) a = a->parent; dirtyStyle(a); }
static bool usesPs(Compound::P p) { for (auto s : sheets) for (auto &x : s->sel) for (auto &c : x.first.c) for (auto &q : c.ps) if (q.p == p) return true; return false; }
static void chain(Node *&slot, Node *n, Compound::P p) {
  if (slot == n) return;
  Node *a = slot, *b = n;
  slot = n;
  (void)p;
  // only those that gain or lose it, not what holds both
  auto mark = [&](Node *x, Node *other) { for (; x && x->parent && !isIn(x, other); x = x->parent) if (!x->pseudo) { bool any = false; auto see = [&](const Vec<Ref> &v) { for (auto &f : v) for (auto &c : f.s->c) for (auto &q : c.ps) any |= q.p == p; }; for (int c : x->cls) { auto i = rCls.find(c); if (i != rCls.end()) see(i->second); } if (x->nid) { auto i = rId.find(x->nid); if (i != rId.end()) see(i->second); } auto i = rTag.find(x->tag); if (i != rTag.end()) see(i->second); if (any) dirtyStyle(x); } };
  if (a) mark(a, b);
  if (b) mark(b, a);
}
void setHover(Node *n) { chain(hover, n, Compound::HOVER); }
void setActive(Node *n) { chain(active, n, Compound::ACTIVE); }
void setFocus(Node *n, bool byKey) { Node *a = focus; focus = n; focusKey = byKey; (void)usesPs; (void)touch; if (a) dirtyStyle(a); if (n) { dirtyStyle(n); n->caret = (int)n->value.size(); } }

// ---- a new page
static const char *UA =
  "html,body,div,p,section,header,footer,nav,main,article,form,h1,h2,h3,h4,h5,h6,ul,ol,li,dl,dt,dd,figure,figcaption,hr,pre,blockquote,fieldset{display:block}"
  "head,script,style,title,template,noscript,meta,link,audio,option,datalist{display:none}[hidden]{display:none}"
  "body{margin:8px}p{margin:1em 0}h1{font-size:2em;margin:.67em 0;font-weight:700}h2{font-size:1.5em;margin:.83em 0;font-weight:700}h3{font-size:1.17em;margin:1em 0;font-weight:700}h4{margin:1.33em 0;font-weight:700}"
  "ul,ol{margin:1em 0;padding-left:40px}b,strong,th{font-weight:700}i,em{font-style:italic}small{font-size:smaller}s{text-decoration:line-through}u{text-decoration:underline}pre{white-space:pre;font-family:monospace}"
  "table{display:table}thead,tbody,tfoot{display:table-row-group}tr{display:table-row}td,th{display:table-cell;padding:1px;vertical-align:middle}th{text-align:center}"
  "button,input,select,textarea{display:inline-block;font:400 13.333px sans-serif;color:#fff;letter-spacing:normal;text-transform:none;text-align:left;box-sizing:border-box}"
  "button{text-align:center;padding:1px 6px;border:2px solid #767676;background:#3b3b3b;cursor:default}input,select,textarea{padding:1px 2px;border:2px solid #767676;background:#3b3b3b}"
  "input[type=range],input[type=checkbox],input[type=radio]{border:0;background:transparent;padding:0;margin:3px 3px 3px 4px}input[type=range]{margin:2px}select{padding:1px 4px;border-width:1px}textarea{white-space:pre-wrap}"
  "a{cursor:pointer}canvas,img,svg{display:inline-block}label{cursor:default}kbd{font-family:monospace}sup{vertical-align:super;font-size:smaller}";
void reset() {
  for (auto s : sheets) delete s;
  sheets.clear();
  for (auto &p : nodes) delete p.second;
  nodes.clear();
  byId.clear();
  moving.clear();
  root = body = hover = active = focus = openSelect = nullptr;
  indexed = false;
  needLayout = true;
}
void loadPage(const Str &src) {
  reset();
  if (!tagInput) initNames();
  root = make(intern("html"));
  addSheet(UA, nullptr);
  size_t a = src.find("<body"), b = src.rfind("</body>");
  body = make(intern("body"));
  body->parent = root;
  root->kids.push_back(body);
  if (a == Str::npos) { parseInto(body, src); return; }
  size_t g = src.find('>', a);
  size_t c = src.find("class=\"", a);
  if (c != Str::npos && c < g) setAttr(body, "class", src.substr(c + 7, src.find('"', c + 7) - c - 7));
  parseInto(body, src.substr(g + 1, (b == Str::npos ? src.size() : b) - g - 1));
}
Str selectText(Node *n) {
  Node *pick = nullptr;
  std::function<void(Node *)> go = [&](Node *q) { for (Node *c : q->kids) { if (c->tag == tagOption) { const Str *v = getAttr(c, aValue); Str t = v ? *v : trim(textOf(c)); if (!pick || (n->valueSet ? t == n->value : getAttr(c, intern("selected")) != nullptr)) pick = c; } else go(c); } };
  go(n);
  return pick ? trim(textOf(pick)) : "";
}
}  // namespace page
namespace page {
// the value of the row chosen in the open list
bool pickOpen(int k, Str &value) {
  if (!openSelect) return false;
  Node *got = nullptr;
  std::function<void(Node *)> go = [&](Node *q) { for (Node *c : q->kids) { if (c->tag != tagOption) go(c); else if (k-- == 0) got = c; } };
  go(openSelect);
  if (!got || got->disabled) return false;
  const Str *v = getAttr(got, intern("value"));
  value = v ? *v : trim(textOf(got));
  return true;
}
}  // namespace page
