#include "js.h"

std::u16string to16(const std::string &s) {
  std::u16string o;
  o.reserve(s.size());
  for (size_t i = 0; i < s.size();) {
    unsigned char c = s[i];
    uint32_t u = 0xFFFD;
    int n = 1;
    if (c < 0x80) u = c;
    else if (c >= 0xC2 && c < 0xE0 && i + 1 < s.size()) { u = (c & 31) << 6 | (s[i + 1] & 63); n = 2; }
    else if (c >= 0xE0 && c < 0xF0 && i + 2 < s.size()) { u = (c & 15) << 12 | (s[i + 1] & 63) << 6 | (s[i + 2] & 63); n = 3; }
    else if (c >= 0xF0 && c < 0xF5 && i + 3 < s.size()) { u = (c & 7) << 18 | (s[i + 1] & 63) << 12 | (s[i + 2] & 63) << 6 | (s[i + 3] & 63); n = 4; }
    i += n;
    if (u >= 0x10000) { u -= 0x10000; o.push_back(0xD800 + (u >> 10)); o.push_back(0xDC00 + (u & 1023)); }
    else o.push_back((char16_t)u);
  }
  return o;
}

std::string to8(const char16_t *p, size_t n) {
  std::string o;
  o.reserve(n + n / 8);
  for (size_t i = 0; i < n; i++) {
    uint32_t u = p[i];
    if (u >= 0xD800 && u < 0xDC00 && i + 1 < n && p[i + 1] >= 0xDC00 && p[i + 1] < 0xE000) { u = 0x10000 + ((u - 0xD800) << 10) + (p[i + 1] - 0xDC00); i++; }
    if (u < 0x80) o.push_back((char)u);
    else if (u < 0x800) { o.push_back((char)(0xC0 | u >> 6)); o.push_back((char)(0x80 | (u & 63))); }
    else if (u < 0x10000) { o.push_back((char)(0xE0 | u >> 12)); o.push_back((char)(0x80 | (u >> 6 & 63))); o.push_back((char)(0x80 | (u & 63))); }
    else { o.push_back((char)(0xF0 | u >> 18)); o.push_back((char)(0x80 | (u >> 12 & 63))); o.push_back((char)(0x80 | (u >> 6 & 63))); o.push_back((char)(0x80 | (u & 63))); }
  }
  return o;
}

Ret str(vm::Runtime &rt, const std::string &s) {
  bool ascii = true;
  for (unsigned char c : s) if (c > 127) { ascii = false; break; }
  if (ascii) return vm::StringPrimitive::createEfficient(rt, vm::ASCIIRef(s.data(), s.size()));
  auto u = to16(s);
  return vm::StringPrimitive::createEfficient(rt, vm::UTF16Ref(u.data(), u.size()));
}

Ret buffer(vm::Runtime &rt, const void *p, size_t n) {
  struct : vm::Locals { vm::PinnedValue<vm::JSArrayBuffer> b; } lv;
  vm::LocalsRAII r(rt, &lv);
  lv.b = vm::JSArrayBuffer::create(rt);
  if (vm::JSArrayBuffer::createDataBlock(rt, lv.b, n, false) == vm::ExecutionStatus::EXCEPTION) return vm::ExecutionStatus::EXCEPTION;
  if (n && p) memcpy(lv.b->getDataBlock(), p, n);
  return lv.b.getHermesValue();
}

namespace {
struct L : vm::Locals {
  vm::PinnedValue<vm::SymbolID> name, prop;
  vm::PinnedValue<vm::JSObject> obj;
  vm::PinnedValue<vm::NativeFunction> f;
  vm::PinnedValue<> val;
};
void open(vm::Runtime &rt, L &lv, const char *o) {
  lv.name = rt.ignoreAllocationFailure(rt.getIdentifierTable().getSymbolID(rt, llvh::createASCIIRef(o)));
  auto cur = vm::JSObject::getNamed_RJS(rt.getGlobal(), rt, *lv.name);
  if (cur != vm::ExecutionStatus::EXCEPTION && (*cur)->isObject()) {
    lv.obj.castAndSetHermesValue<vm::JSObject>(cur->getHermesValue());
    return;
  }
  lv.obj = vm::JSObject::create(rt);
  (void)vm::JSObject::defineOwnProperty(rt.getGlobal(), rt, *lv.name, vm::DefinePropertyFlags::getDefaultNewPropertyFlags(), lv.obj);
}
}  // namespace

void Api::fn(const char *name, NFn f, void *ctx) {
  L lv;
  vm::LocalsRAII r(rt, &lv);
  open(rt, lv, obj);
  lv.prop = rt.ignoreAllocationFailure(rt.getIdentifierTable().getSymbolID(rt, llvh::createASCIIRef(name)));
  lv.f = vm::NativeFunction::create(rt, ctx, f, *lv.prop, 0);
  (void)vm::JSObject::defineOwnProperty(lv.obj, rt, *lv.prop, vm::DefinePropertyFlags::getDefaultNewPropertyFlags(), lv.f);
}

void Api::value(const char *name, double v) {
  L lv;
  vm::LocalsRAII r(rt, &lv);
  open(rt, lv, obj);
  lv.prop = rt.ignoreAllocationFailure(rt.getIdentifierTable().getSymbolID(rt, llvh::createASCIIRef(name)));
  lv.val = vm::HermesValue::encodeUntrustedNumberValue(v);
  (void)vm::JSObject::defineOwnProperty(lv.obj, rt, *lv.prop, vm::DefinePropertyFlags::getDefaultNewPropertyFlags(), lv.val);
}
