#pragma once
#include "page.h"
struct Cx { const Style *up; float em, rem; bool selfFont = false; };
using Setter = void (*)(Style &, const Str &, const Cx &);
int propId(const Str &name);           // -1: not one the engine knows
const Str &propName(int id);
void applyProp(int id, Style &s, const Str &v, const Cx &c);
bool isLayoutProp(int id);
bool isFontProp(int id);
Str subst(const Str &v, const Style &s, bool &ok);  // var(--x) put in
struct Compound {
  int tag = 0, id = 0;
  Vec<int> cls;
  struct A { int k; char op; Str v; };
  Vec<A> attrs;
  enum P { HOVER, ACTIVE, FOCUS, FOCUSV, EMPTY, DISABLED, CHECKED, ROOT, NTH, NTHLAST, NEVER, PLACEHOLDER };
  struct Q { P p; int a = 0, b = 0; };
  Vec<Q> ps;
  Vec<Vec<Compound>> nots, iss;  // :not(...), :is(...): lists of whole selectors
  char comb = 0;                 // how it's tied to the one before it: ' ' '>' '+' '~'
};
struct Selector { Vec<Compound> c; int spec = 0, pseudo = 0; };  // pseudo: 1 before, 2 after, 3 another
struct Rule { Vec<Decl> d; int media = -1; };
struct Rules { Vec<Rule> r; };
bool parseSelectors(const Str &s, Vec<Selector> &out);
Vec<Decl> parseDecls(const Str &s);
struct Sheet { Node *owner; Vec<std::pair<Selector, int>> sel; Vec<Rule> rules; Vec<Str> media; std::unordered_map<Str, Vec<std::pair<float, Vec<Decl>>>> frames; };
void parseSheet(const Str &css, Sheet &out);
bool mediaOk(const Str &q);
Vec<Str> splitTop(const Str &s, char sep);  // not inside brackets or quotes
Str trim(const Str &s);
Str lower(Str s);
bool parseLen(const Str &s, const Cx &c, Len &out);
