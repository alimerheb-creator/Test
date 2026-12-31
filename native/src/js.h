// The bridge to the converted game: reading arguments, giving values back, and naming C++ functions for it.
#pragma once
#include <cmath>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

#include "hermes/VM/Callable.h"
#include "hermes/VM/HermesValue.h"
#include "hermes/VM/JSArray.h"
#include "hermes/VM/JSArrayBuffer.h"
#include "hermes/VM/JSDataView.h"
#include "hermes/VM/JSObject.h"
#include "hermes/VM/JSTypedArray.h"
#include "hermes/VM/Operations.h"
#include "hermes/VM/Runtime.h"
#include "hermes/VM/StackFrame-inline.h"
#include "hermes/VM/StringPrimitive.h"
#include "hermes/VM/StringView.h"

namespace vm = hermes::vm;
using Ret = vm::CallResult<vm::HermesValue>;
using NFn = Ret (*)(void *, vm::Runtime &);

struct Bytes {
  uint8_t *p = nullptr;
  size_t n = 0;
  int elem = 1;  // bytes to an element
  explicit operator bool() const { return p != nullptr; }
};

std::u16string to16(const std::string &s);
std::string to8(const char16_t *p, size_t n);

struct Args {
  vm::Runtime &rt;
  vm::NativeArgs a;
  explicit Args(vm::Runtime &r) : rt(r), a(r.getCurrentFrame().getNativeArgs()) {}
  unsigned count() const { return a.getArgCount(); }
  vm::HermesValue v(unsigned i) const { return a.getArg(i); }
  bool none(unsigned i) const { auto x = v(i); return x.isUndefined() || x.isNull(); }
  double num(unsigned i, double d = 0) const {
    auto x = v(i);
    if (x.isNumber()) return x.getNumber();
    if (x.isBool()) return x.getBool() ? 1 : 0;
    return d;
  }
  float f(unsigned i, float d = 0) const { return (float)num(i, d); }
  int64_t i64(unsigned i, int64_t d = 0) const {
    double x = num(i, (double)d);
    return std::isfinite(x) ? (int64_t)x : 0;
  }
  int i(unsigned k, int d = 0) const { return (int)i64(k, d); }
  bool b(unsigned i) const { auto x = v(i); return x.isBool() ? x.getBool() : num(i) != 0 || x.isString() || x.isObject(); }
  bool isStr(unsigned i) const { return v(i).isString(); }
  std::string str(unsigned i) const { return v(i).isString() ? strOf(v(i)) : std::string(); }
  std::string strOf(vm::HermesValue x) const {
    auto *s = vm::vmcast<vm::StringPrimitive>(x);
    if (s->isASCII()) return std::string(s->getStringRef<char>().data(), s->getStringLength());
    auto r = s->getStringRef<char16_t>();
    return to8(r.data(), r.size());
  }
  Bytes bytes(unsigned i) const {
    Bytes r;
    if (!v(i).isObject()) return r;
    if (auto *t = vm::dyn_vmcast<vm::JSTypedArrayBase>(v(i))) {
      if (!t->attached(rt)) return r;
      r.p = t->data(rt);
      r.n = t->getByteLength();
      r.elem = t->getLength() ? (int)(r.n / t->getLength()) : 1;
    } else if (auto *b = vm::dyn_vmcast<vm::JSArrayBuffer>(v(i))) {
      if (!b->attached()) return r;
      r.p = b->getDataBlock();
      r.n = b->size();
    }
    return r;
  }
  // a plain list of numbers (or a typed array's)
  std::vector<double> nums(unsigned i) const {
    std::vector<double> o;
    if (auto *arr = vm::dyn_vmcast<vm::JSArray>(v(i))) {
      unsigned n = vm::JSArray::getLength(arr, rt);
      for (unsigned k = 0; k < n; k++) {
        auto x = arr->at(rt, k);
        o.push_back(x.isNumber() ? x.getNumber(rt) : 0);
      }
    }
    return o;
  }
};

inline Ret num(double d) { return vm::HermesValue::encodeUntrustedNumberValue(d); }
inline Ret boolean(bool b) { return vm::HermesValue::encodeBoolValue(b); }
inline Ret nul() { return vm::HermesValue::encodeNullValue(); }
inline Ret undef() { return vm::HermesValue::encodeUndefinedValue(); }
Ret str(vm::Runtime &rt, const std::string &s);
Ret buffer(vm::Runtime &rt, const void *p, size_t n);  // a new ArrayBuffer with a copy of these bytes

// The object named here, on the global one (made the first time), and a function or number on it
struct Api {
  vm::Runtime &rt;
  const char *obj;
  Api(vm::Runtime &r, const char *o) : rt(r), obj(o) {}
  void fn(const char *name, NFn f, void *ctx = nullptr);
  void value(const char *name, double v);
};
