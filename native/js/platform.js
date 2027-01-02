// What the game expects from a browser, on top of the C++ program (__n)
(() => {
  const n = __n, G = globalThis;
  const def = (o, k, get, set) => Object.defineProperty(o, k, { get, set, configurable: true, enumerable: false });
  G.window = G; G.self = G;
  const fmt = (a) => { if (a instanceof Error) return a.stack || String(a); if (typeof a === 'object' && a !== null) { try { return JSON.stringify(a); } catch (e) { return String(a); } } return String(a); };
  const say = (k) => (...a) => n.log(k, a.map(fmt).join(' '));
  G.console = { log: say(0), info: say(0), debug: () => {}, warn: say(1), error: say(2), trace: () => {}, table: () => {}, group: () => {}, groupEnd: () => {}, time: () => {}, timeEnd: () => {}, assert: () => {} };
  Number.prototype.toLocaleString = function (loc, o) {
    const d = o && o.maximumFractionDigits !== undefined ? o.maximumFractionDigits : 3, md = (o && o.minimumFractionDigits) || 0;
    let s = Math.abs(this).toFixed(Math.min(20, d));
    if (s.includes('.')) { s = s.replace(/0+$/, ''); if (s.endsWith('.')) s = s.slice(0, -1); }
    let [i, f = ''] = s.split('.');
    while (f.length < md) f += '0';
    i = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (this < 0 && (i !== '0' || f) ? '-' : '') + i + (f ? '.' + f : '');
  };

  // ---- events
  class Event {
    constructor(type, o) { this.type = type; this.bubbles = !!(o && o.bubbles); this.cancelable = !!(o && o.cancelable); this.defaultPrevented = false; this.target = null; this.currentTarget = null; this._stop = false; this._now = false; this.timeStamp = n.now(); this.isTrusted = false; }
    preventDefault() { this.defaultPrevented = true; }
    stopPropagation() { this._stop = true; }
    stopImmediatePropagation() { this._stop = true; this._now = true; }
    composedPath() { return this._path || []; }
  }
  class CustomEvent extends Event { constructor(t, o) { super(t, o); this.detail = o ? o.detail : null; } }
  G.Event = Event; G.CustomEvent = CustomEvent;
  for (const k of ['UIEvent', 'MouseEvent', 'KeyboardEvent', 'PointerEvent', 'WheelEvent', 'TouchEvent', 'InputEvent', 'FocusEvent', 'MessageEvent', 'StorageEvent', 'SubmitEvent']) G[k] = class extends Event { constructor(t, o) { super(t, o); if (o) for (const q of Object.keys(o)) if (!(q in Event.prototype)) this[q] = o[q]; } };
  class EventTarget {
    addEventListener(t, f, o) {
      if (!f) return;
      const l = this._l || (this._l = {}), a = l[t] || (l[t] = []), cap = !!(o === true || (o && o.capture));
      for (const q of a) if (q.f === f && q.cap === cap) return;
      const q = { f, cap, once: !!(o && o.once) };
      a.push(q);
      if (o && o.signal) o.signal.addEventListener('abort', () => this.removeEventListener(t, f, o));
      if (this._held) this._held();
    }
    removeEventListener(t, f, o) { const a = this._l && this._l[t]; if (!a) return; const cap = !!(o === true || (o && o.capture)); this._l[t] = a.filter((q) => !(q.f === f && q.cap === cap)); }
    _run(e, phase) {
      e.currentTarget = this;
      const a = this._l && this._l[e.type];
      if (a) for (const q of a.slice()) {
        if (phase === 1 ? !q.cap : phase === 3 ? q.cap : false) continue;
        if (q.once) this.removeEventListener(e.type, q.f, q.cap);
        try { typeof q.f === 'function' ? q.f.call(this, e) : q.f.handleEvent(e); } catch (x) { report(x); }
        if (e._now) return;
      }
      if (phase !== 1) { const h = this['on' + e.type]; if (typeof h === 'function') { try { if (h.call(this, e) === false) e.preventDefault(); } catch (x) { report(x); } } }
    }
    dispatchEvent(e) {
      e.target = this;
      const up = [];
      if (this._up) for (let p = this._up(); p; p = p._up ? p._up() : null) up.push(p);
      e._path = [this, ...up];
      for (let i = up.length - 1; i >= 0 && !e._stop; i--) up[i]._run(e, 1);
      if (!e._stop) this._run(e, 2);
      if (e.bubbles) for (let i = 0; i < up.length && !e._stop; i++) up[i]._run(e, 3);
      e.currentTarget = null;
      return !e.defaultPrevented;
    }
  }
  const report = (x) => { console.error(x); };
  if (G.HermesInternal && HermesInternal.enablePromiseRejectionTracker) HermesInternal.enablePromiseRejectionTracker({ allRejections: true, onUnhandled: (id, e) => { console.error('(promise)', e); }, onHandled: () => {} });
  G.EventTarget = EventTarget;
  G._l = null; G._held = null;
  for (const k of ['addEventListener', 'removeEventListener', '_run', 'dispatchEvent']) Object.defineProperty(G, k, { value: EventTarget.prototype[k], writable: true, configurable: true });

  // ---- elements: each stands for a node of the C++ page
  const seen = new Map();  // number -> element, or a weak hold on it once it's off the page
  const camel = (s) => s.replace(/-([a-z])/g, (m, c) => c.toUpperCase());
  const ids = (s) => { const o = []; if (s) for (const x of s.split(',')) if (x) o.push(wrap(+x)); return o; };
  function wrap(id) {
    if (!id) return null;
    let e = seen.get(id);
    if (e instanceof WeakRef) { e = e.deref(); if (e) seen.set(id, e); }
    if (e) return e;
    const t = n.dTag(id);
    e = t === '#text' ? new Text(id) : t === 'canvas' ? new HTMLCanvasElement(id) : t === 'img' ? new HTMLImageElement(id) : t === 'input' ? new HTMLInputElement(id) : new HTMLElement(id);
    seen.set(id, e);
    return e;
  }
  // now and then, what's off the page and no longer used is let go
  let sweep = null;
  const tidy = () => {
    if (!sweep) sweep = seen.entries();
    const free = [];
    for (let i = 0; i < 400; i++) {
      const q = sweep.next();
      if (q.done) { sweep = null; break; }
      const [id, e] = q.value;
      if (e instanceof WeakRef) { if (!e.deref()) { free.push(id); seen.delete(id); } }
      else if (!n.dIn(id) && !e._keep) seen.set(id, new WeakRef(e));
    }
    if (free.length) n.dFree(...free);
  };
  class Style {}
  const props = n.cssProps().split(',').filter(Boolean);
  const styleOf = (el) => { const s = new Style(); Object.defineProperty(s, '_i', { value: el._i }); Object.defineProperty(s, '_c', { value: {}, writable: true }); return s; };
  for (const p of [...props, 'zoom', 'willChange', 'touch-action', 'backdrop-filter', 'float', '-webkit-text-stroke']) {
    const d = { get() { return n.dStyle(this._i, p); }, set(v) { v = v === null || v === undefined ? '' : String(v); if (this._c[p] === v) return; this._c[p] = v; n.dStyle(this._i, p, v); }, configurable: true };
    Object.defineProperty(Style.prototype, camel(p), d);
    if (p.includes('-')) Object.defineProperty(Style.prototype, p, d);
  }
  def(Style.prototype, 'cssText', function () { return n.dCss(this._i); }, function (v) { this._c = {}; n.dCss(this._i, String(v)); });
  Style.prototype.setProperty = function (k, v) { v = String(v); if (this._c[k] === v) return; this._c[k] = v; n.dStyle(this._i, k, v); };
  Style.prototype.removeProperty = function (k) { this._c[k] = ''; n.dStyle(this._i, k, ''); };
  Style.prototype.getPropertyValue = function (k) { return n.dStyle(this._i, k); };
  class ClassList {
    constructor(i) { this._i = i; }
    add(...c) { for (const k of c) if (k) n.dCls(this._i, 1, k); }
    remove(...c) { for (const k of c) if (k) n.dCls(this._i, 2, k); }
    contains(k) { return n.dCls(this._i, 0, k); }
    toggle(k, f) { const on = f === undefined ? !n.dCls(this._i, 0, k) : !!f; n.dCls(this._i, on ? 1 : 2, k); return on; }
    replace(a, b) { this.remove(a); this.add(b); }
    get value() { return n.dAttr(this._i, 'class') || ''; }
    get length() { return this.value.split(/\s+/).filter(Boolean).length; }
    [Symbol.iterator]() { return this.value.split(/\s+/).filter(Boolean)[Symbol.iterator](); }
  }
  const node = (x) => (x instanceof Node ? x : document.createTextNode(String(x)));
  class Node extends EventTarget {
    constructor(i) { super(); Object.defineProperty(this, '_i', { value: i }); }
    _up() { const p = n.dParent(this._i); if (p) return wrap(p); return this._i === root ? document : null; }
    get parentNode() { return wrap(n.dParent(this._i)); }
    get parentElement() { return wrap(n.dParent(this._i)); }
    get isConnected() { return n.dIn(this._i); }
    get textContent() { return n.dWords(this._i); }
    set textContent(v) { v = v === null || v === undefined ? '' : String(v); n.dWords(this._i, v); }
    get childNodes() { return ids(n.dKids(this._i, true)); }
    get firstChild() { return wrap(n.dKid(this._i, 0)); }
    get lastChild() { return wrap(n.dKid(this._i, -1)); }
    get nextSibling() { return wrap(n.dNext(this._i, 1, true)); }
    get previousSibling() { return wrap(n.dNext(this._i, -1, true)); }
    hasChildNodes() { return !!n.dKid(this._i, 0); }
    contains(o) { return !!o && n.dHas(this._i, o._i); }
    appendChild(c) { if (c instanceof Fragment) { for (const k of c._k.splice(0)) this.appendChild(k); return c; } n.dInsert(this._i, c._i, 0); if (c._in) c._in(); return c; }
    insertBefore(c, b) { if (c instanceof Fragment) { for (const k of c._k.splice(0)) this.insertBefore(k, b); return c; } n.dInsert(this._i, c._i, b ? b._i : 0); if (c._in) c._in(); return c; }
    removeChild(c) { n.dRemove(c._i); return c; }
    replaceChild(a, b) { this.insertBefore(a, b); n.dRemove(b._i); return b; }
    remove() { n.dRemove(this._i); }
    before(...a) { const p = this.parentNode; if (p) for (const x of a) p.insertBefore(node(x), this); }
    after(...a) { const p = this.parentNode, q = this.nextSibling; if (p) for (const x of a) p.insertBefore(node(x), q); }
    replaceWith(...a) { this.before(...a); this.remove(); }
    cloneNode(deep) { if (this instanceof Text) return document.createTextNode(this.textContent); const t = document.createElement('div'); t.innerHTML = n.dOuter(this._i); const c = t.firstChild; if (!deep) c.textContent = ''; c.remove(); return c; }
  }
  class Text extends Node { get nodeType() { return 3; } get data() { return this.textContent; } set data(v) { this.textContent = v; } get nodeValue() { return this.textContent; } set nodeValue(v) { this.textContent = v; } }
  class Fragment extends EventTarget { constructor() { super(); this._k = []; } append(...a) { for (const x of a) this._k.push(node(x)); } appendChild(c) { this._k.push(c); return c; } get children() { return this._k; } get childNodes() { return this._k; } }
  const boxOf = (i) => { n.dBox(i, 9); const x = n.dBox(0, 0), y = n.dBox(0, 1), width = n.dBox(0, 2), height = n.dBox(0, 3); return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height }; };
  class Element extends Node {
    get nodeType() { return 1; }
    get tagName() { return n.dTag(this._i).toUpperCase(); }
    get nodeName() { return this.tagName; }
    get localName() { return n.dTag(this._i); }
    get id() { return n.dAttr(this._i, 'id') || ''; } set id(v) { n.dAttr(this._i, 'id', String(v)); }
    get className() { return n.dAttr(this._i, 'class') || ''; } set className(v) { n.dAttr(this._i, 'class', String(v)); }
    get classList() { return this._cl || (Object.defineProperty(this, '_cl', { value: new ClassList(this._i) }), this._cl); }
    get style() { return this._st || (Object.defineProperty(this, '_st', { value: styleOf(this) }), this._st); } set style(v) { this.style.cssText = v; }
    get dataset() { if (this._ds) return this._ds; const i = this._i, k2 = (k) => 'data-' + k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()); Object.defineProperty(this, '_ds', { value: new Proxy({}, { get: (t, k) => { if (typeof k !== 'string') return undefined; const v = n.dAttr(i, k2(k)); return v === null ? undefined : v; }, set: (t, k, v) => { n.dAttr(i, k2(k), String(v)); return true; }, has: (t, k) => n.dAttr(i, k2(k)) !== null, deleteProperty: (t, k) => { n.dAttr(i, k2(k), null); return true; }, ownKeys: () => n.dAttrs(i).split('\n').filter((a) => a.startsWith('data-')).map((a) => camel(a.slice(5))), getOwnPropertyDescriptor: (t, k) => ({ value: n.dAttr(i, k2(k)), enumerable: true, configurable: true, writable: true }) }) }); return this._ds; }
    get innerHTML() { return n.dHtml(this._i); } set innerHTML(v) { n.dHtml(this._i, String(v)); }
    get outerHTML() { return n.dOuter(this._i); }
    get innerText() { return this.textContent; } set innerText(v) { this.textContent = v; }
    insertAdjacentHTML(w, h) { n.dAddHtml(this._i, w, String(h)); }
    insertAdjacentElement(w, e) { if (w === 'beforebegin') this.before(e); else if (w === 'afterend') this.after(e); else if (w === 'afterbegin') this.insertBefore(e, this.firstChild); else this.appendChild(e); return e; }
    get children() { return ids(n.dKids(this._i, false)); }
    get childElementCount() { return this.children.length; }
    get firstElementChild() { return this.children[0] || null; }
    get lastElementChild() { const c = this.children; return c[c.length - 1] || null; }
    get nextElementSibling() { return wrap(n.dNext(this._i, 1, false)); }
    get previousElementSibling() { return wrap(n.dNext(this._i, -1, false)); }
    append(...a) { for (const x of a) this.appendChild(x instanceof Fragment ? x : node(x)); }
    prepend(...a) { const f = this.firstChild; for (const x of a) this.insertBefore(node(x), f); }
    replaceChildren(...a) { n.dWords(this._i, ''); this.append(...a); }
    getAttribute(k) { return n.dAttr(this._i, k.toLowerCase()); }
    setAttribute(k, v) { k = k.toLowerCase(); if (k === 'style' && this._st) this._st._c = {}; n.dAttr(this._i, k, String(v)); if (this._attr) this._attr(k, String(v)); }
    removeAttribute(k) { k = k.toLowerCase(); if (k === 'style' && this._st) this._st._c = {}; n.dAttr(this._i, k, null); }
    hasAttribute(k) { return n.dAttr(this._i, k.toLowerCase()) !== null; }
    toggleAttribute(k, f) { const on = f === undefined ? !this.hasAttribute(k) : f; if (on) this.setAttribute(k, ''); else this.removeAttribute(k); return on; }
    querySelector(s) { return wrap(n.dFind(this._i, s)); }
    querySelectorAll(s) { return ids(n.dAll(this._i, s)); }
    getElementsByTagName(s) { return this.querySelectorAll(s); }
    getElementsByClassName(s) { return this.querySelectorAll('.' + s); }
    matches(s) { return n.dIs(this._i, s); }
    closest(s) { return wrap(n.dClosest(this._i, s)); }
    getBoundingClientRect() { return boxOf(this._i); }
    getClientRects() { return [boxOf(this._i)]; }
    get clientWidth() { return n.dSize(this._i, 0); } get clientHeight() { return n.dSize(this._i, 1); }
    get offsetWidth() { return n.dSize(this._i, 2); } get offsetHeight() { return n.dSize(this._i, 3); }
    get scrollWidth() { return n.dSize(this._i, 4); } get scrollHeight() { return n.dSize(this._i, 5); }
    get offsetTop() { return n.dSize(this._i, 6); } get offsetLeft() { return n.dSize(this._i, 7); }
    get offsetParent() { return n.dShown(this._i) ? this.parentElement : null; }
    get scrollTop() { return n.dScroll(this._i, 1); } set scrollTop(v) { n.dScroll(this._i, 1, +v || 0); }
    get scrollLeft() { return n.dScroll(this._i, 0); } set scrollLeft(v) { n.dScroll(this._i, 0, +v || 0); }
    scrollTo(a, b) { if (typeof a === 'object') { if (a.left !== undefined) this.scrollLeft = a.left; if (a.top !== undefined) this.scrollTop = a.top; } else { this.scrollLeft = a; this.scrollTop = b; } }
    scrollBy(a, b) { if (typeof a === 'object') this.scrollTo({ left: this.scrollLeft + (a.left || 0), top: this.scrollTop + (a.top || 0) }); else this.scrollTo(this.scrollLeft + a, this.scrollTop + b); }
    scrollIntoView() { n.dReveal(this._i); }
    get hidden() { return n.dAttr(this._i, 'hidden') !== null; } set hidden(v) { n.dAttr(this._i, 'hidden', v ? '' : null); }
    get title() { return n.dAttr(this._i, 'title') || ''; } set title(v) { n.dAttr(this._i, 'title', String(v)); }
    get tabIndex() { return +(n.dAttr(this._i, 'tabindex') || 0); } set tabIndex(v) { n.dAttr(this._i, 'tabindex', String(v)); }
    get value() { return n.dValue(this._i); } set value(v) { n.dValue(this._i, v === null || v === undefined ? '' : String(v)); }
    get checked() { return n.dCheck(this._i); } set checked(v) { n.dCheck(this._i, !!v); }
    get disabled() { return n.dOff(this._i); } set disabled(v) { n.dOff(this._i, !!v); }
    get options() { return this.querySelectorAll('option'); }
    get selectedIndex() { const v = this.value; return this.options.findIndex((o) => o.value === v); } set selectedIndex(k) { const o = this.options[k]; if (o) this.value = o.value; }
    get selected() { const s = this.closest('select'); return !!s && s.value === this.value; } set selected(v) { const s = this.closest('select'); if (v && s) s.value = this.value; }
    get form() { return this.closest('form'); }
    get elements() { return this.querySelectorAll('input,select,textarea,button'); }
    focus() { focusOn(this); }
    blur() { if (n.dFocus() === this._i) focusOn(null); }
    select() {}
    setSelectionRange() {}
    click() { this._click(); }
    _click() { const e = new Event('click', { bubbles: true, cancelable: true }); e.button = 0; e.detail = 1; if (!n.dOff(this._i)) { this.dispatchEvent(e); after(this, e); } }
    submit() { this.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }
    requestSubmit() { this.submit(); }
    reset() {}
    requestPointerLock() { lockEl = this; n.lock(true); return Promise.resolve(); }
    requestFullscreen() { n.full(1); return Promise.resolve(); }
    setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; }
    animate() { return { cancel() {}, finished: Promise.resolve(), onfinish: null }; }
    getAnimations() { return []; }
    get ownerDocument() { return document; }
    play() { return Promise.resolve(); } pause() {} load() {}
  }
  for (const k of ['type', 'name', 'placeholder', 'min', 'max', 'step', 'href', 'alt', 'htmlFor', 'accept', 'autocomplete', 'maxLength', 'lang', 'rel', 'download']) { const a = k === 'htmlFor' ? 'for' : k.toLowerCase(); def(Element.prototype, k, function () { return n.dAttr(this._i, a) || ''; }, function (v) { n.dAttr(this._i, a, String(v)); }); }
  class HTMLElement extends Element {}
  class HTMLInputElement extends HTMLElement { get files() { return this._files || []; } get valueAsNumber() { return +this.value; } }
  Object.assign(G, { Node, Text, Element, HTMLElement, HTMLInputElement, DocumentFragment: Fragment, HTMLDivElement: HTMLElement, HTMLButtonElement: HTMLElement, HTMLSelectElement: HTMLElement, HTMLTextAreaElement: HTMLElement });
  const root = n.dRoot();
  const focusOn = (el) => {
    const was = wrap(n.dFocus());
    if (was === el) return;
    n.dFocus(el ? el._i : 0);
    if (was) { if (was._typed) { was._typed = false; was.dispatchEvent(new Event('change', { bubbles: true })); } was.dispatchEvent(new Event('blur')); was.dispatchEvent(new Event('focusout', { bubbles: true })); }
    if (el) { el.dispatchEvent(new Event('focus')); el.dispatchEvent(new Event('focusin', { bubbles: true })); }
  };

  // ---- the document
  const D = new (class extends EventTarget {
    _up() { return G; }
    get nodeType() { return 9; }
    get documentElement() { return wrap(root); }
    get body() { return wrap(n.dBody()); }
    get head() { return this._h || (this._h = this.body._head()); }
    get activeElement() { return wrap(n.dFocus()) || this.body; }
    get pointerLockElement() { return n.locked() ? lockEl : null; }
    get fullscreenElement() { return n.full(3) ? this.documentElement : null; }
    get hidden() { return n.hidden(); }
    get visibilityState() { return n.hidden() ? 'hidden' : 'visible'; }
    hasFocus() { return !n.hidden(); }
    exitPointerLock() { n.lock(false); }
    exitFullscreen() { n.full(0); return Promise.resolve(); }
    createElement(t) { return wrap(n.dNew(t)); }
    createElementNS(ns, t) { return wrap(n.dNew(t)); }
    createTextNode(t) { return wrap(n.dText(String(t))); }
    createDocumentFragment() { return new Fragment(); }
    getElementById(i) { return wrap(n.dFind(root, '#' + i)); }
    querySelector(s) { return wrap(n.dFind(root, s)); }
    querySelectorAll(s) { return ids(n.dAll(root, s)); }
    getElementsByTagName(s) { return this.querySelectorAll(s); }
    getElementsByClassName(s) { return this.querySelectorAll('.' + s); }
    elementFromPoint(x, y) { return wrap(n.dHit(x, y)); }
    contains(e) { return !!e && n.dIn(e._i); }
    execCommand() { return false; }
  })();
  D.readyState = 'complete'; D.title = 'Sixth Front'; D.fonts = { ready: Promise.resolve(), load: () => Promise.resolve([]), check: () => true, add() {} }; D.cookie = '';
  HTMLElement.prototype._head = function () { const h = D.createElement('div'); h.style.display = 'none'; h._keep = true; this.parentNode.appendChild(h); return h; };
  G.document = D;
  let lockEl = null;
  G.getComputedStyle = (e) => ({ getPropertyValue: (k) => n.dStyle(e._i, k), get display() { return n.dShown(e._i) ? 'block' : 'none'; } });

  // ---- pictures and canvases
  class ImageData { constructor(a, b, c) { if (typeof a === 'number') { this.width = a; this.height = b; this.data = new Uint8ClampedArray(a * b * 4); } else { this.data = a; this.width = b; this.height = c || a.length / 4 / b; } this.colorSpace = 'srgb'; } }
  G.ImageData = ImageData;
  class CanvasGradient { constructor(i) { this._g = i; } addColorStop(t, c) { n.cStop(this._g, t, String(c)); } }
  class CanvasPattern { constructor(i) { this._p = i; } setTransform() {} }
  class Ctx2D {
    constructor(c) { this.canvas = c; Object.defineProperty(this, '_i', { value: c._i }); this._v = { ...START }; Object.defineProperty(this, '_s', { value: [], writable: true }); Object.defineProperty(this, '_m', { value: [], writable: true }); this._t = [1, 0, 0, 1, 0, 0]; }
    _reset() { this._v = { ...START }; this._s = []; this._m = []; this._t = [1, 0, 0, 1, 0, 0]; }
    save() { this._s.push(this._v); this._m.push(this._t); this._v = { ...this._v }; n.cSave(this._i); }
    restore() { if (this._s.length) { this._v = this._s.pop(); this._t = this._m.pop(); } n.cRestore(this._i); }
    _mul(a, b, c, d, e, f) { const t = this._t; this._t = [t[0] * a + t[2] * b, t[1] * a + t[3] * b, t[0] * c + t[2] * d, t[1] * c + t[3] * d, t[0] * e + t[2] * f + t[4], t[1] * e + t[3] * f + t[5]]; n.cTransform(this._i, a, b, c, d, e, f); }
    transform(a, b, c, d, e, f) { this._mul(a, b, c, d, e, f); }
    translate(x, y) { this._mul(1, 0, 0, 1, x, y); }
    scale(x, y) { this._mul(x, 0, 0, y, 0, 0); }
    rotate(r) { const c = Math.cos(r), s = Math.sin(r); this._mul(c, s, -s, c, 0, 0); }
    setTransform(a, b, c, d, e, f) { if (a === undefined) { a = d = 1; b = c = e = f = 0; } else if (typeof a === 'object') { ({ a, b, c, d, e, f } = a); } this._t = [a, b, c, d, e, f]; n.cSetTransform(this._i, a, b, c, d, e, f); }
    resetTransform() { this.setTransform(1, 0, 0, 1, 0, 0); }
    getTransform() { const [a, b, c, d, e, f] = this._t; return { a, b, c, d, e, f }; }
    beginPath() { n.cBegin(this._i); }
    closePath() { n.cClose(this._i); }
    moveTo(x, y) { n.cMove(this._i, x, y); }
    lineTo(x, y) { n.cLine(this._i, x, y); }
    bezierCurveTo(a, b, c, d, e, f) { n.cBez(this._i, a, b, c, d, e, f); }
    quadraticCurveTo(a, b, c, d) { n.cQuad(this._i, a, b, c, d); }
    arc(x, y, r, a, b, w) { n.cArc(this._i, x, y, r, a, b, !!w); }
    ellipse(x, y, rx, ry, t, a, b, w) { n.cEllipse(this._i, x, y, rx, ry, t, a, b, !!w); }
    rect(x, y, w, h) { n.cRect(this._i, x, y, w, h); }
    roundRect(x, y, w, h, r) { if (Array.isArray(r)) r = r[0]; n.cRound(this._i, x, y, w, h, r || 0); }
    fill() { n.cFill(this._i); }
    stroke() { n.cStroke(this._i); }
    clip() { n.cClip(this._i); }
    fillRect(x, y, w, h) { n.cFillRect(this._i, x, y, w, h); }
    strokeRect(x, y, w, h) { n.cStrokeRect(this._i, x, y, w, h); }
    clearRect(x, y, w, h) { n.cClear(this._i, x, y, w, h); }
    fillText(t, x, y, m) { n.cText(this._i, String(t), x, y, m || 0); }
    strokeText(t, x, y, m) { n.cTextStroke(this._i, String(t), x, y, m || 0); }
    measureText(t) { const w = n.cMeasure(this._i, String(t)), s = parseFloat((/([\d.]+)px/.exec(this._v.font) || [0, 10])[1]); return { width: w, actualBoundingBoxAscent: s * 0.72, actualBoundingBoxDescent: s * 0.02, fontBoundingBoxAscent: s, fontBoundingBoxDescent: s * 0.3, actualBoundingBoxLeft: 0, actualBoundingBoxRight: w }; }
    setLineDash(a) { this._d = a.slice(); n.cDash(this._i, a); }
    getLineDash() { return this._d || []; }
    createLinearGradient(a, b, c, d) { return new CanvasGradient(n.cGrad(false, a, b, c, d)); }
    createRadialGradient(a, b, r, c, d, s) { return new CanvasGradient(n.cGrad(true, a, b, r, c, d, s)); }
    createConicGradient(a, x, y) { return new CanvasGradient(n.cGrad(true, x, y, 0, x, y, 1e4)); }
    createPattern(im) { return new CanvasPattern(im._i); }
    createImageData(w, h) { return typeof w === 'object' ? new ImageData(w.width, w.height) : new ImageData(Math.abs(w) | 0, Math.abs(h) | 0); }
    getImageData(x, y, w, h) { const d = new ImageData(w | 0, h | 0); n.cGet(this._i, x | 0, y | 0, w | 0, h | 0, d.data); return d; }
    putImageData(d, x, y) { n.cPut(this._i, d.data, x | 0, y | 0, d.width, d.height); }
    drawImage(im, ...a) {
      const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
      if (!w || !h) return;
      if (a.length === 2) n.cImage(this._i, im._i, 0, 0, w, h, a[0], a[1], w, h);
      else if (a.length === 4) n.cImage(this._i, im._i, 0, 0, w, h, a[0], a[1], a[2], a[3]);
      else n.cImage(this._i, im._i, ...a);
    }
    getContextAttributes() { return { alpha: true }; }
    isPointInPath() { return false; }
  }
  const START = { fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1, font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', lineCap: 'butt', lineJoin: 'miter', shadowColor: 'rgba(0, 0, 0, 0)', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, globalCompositeOperation: 'source-over', filter: 'none', miterLimit: 10, lineDashOffset: 0, imageSmoothingEnabled: true, letterSpacing: '0px', imageSmoothingQuality: 'low', direction: 'ltr', fontKerning: 'auto' };
  Object.keys(START).forEach((k, i) => def(Ctx2D.prototype, k, function () { return this._v[k]; }, function (v) {
    if (this._v[k] === v) return;
    this._v[k] = v;
    if (i > 18) return;
    if (i < 2) { if (v instanceof CanvasGradient) n.cSet(this._i, i, v._g, 0); else if (v instanceof CanvasPattern) n.cSet(this._i, i, v._p, 1); else n.cSet(this._i, i, String(v)); } else n.cSet(this._i, i, v);
  }));
  G.CanvasRenderingContext2D = Ctx2D;
  class HTMLCanvasElement extends HTMLElement {
    constructor(i) { super(i); this._w = +(n.dAttr(i, 'width') || 300); this._h = +(n.dAttr(i, 'height') || 150); n.dCanvas(i, i); }
    get width() { return this._w; } set width(v) { this._w = v | 0; this._size(); }
    get height() { return this._h; } set height(v) { this._h = v | 0; this._size(); }
    _size() { n.dAttr(this._i, 'width', String(this._w)); n.dAttr(this._i, 'height', String(this._h)); if (this._gl) n.glSize(this._i, this._w, this._h); else { if (!this._made) { this._made = true; n.cNew(this._i, this._w, this._h); } else n.cSize(this._i, this._w, this._h); if (this._c2) this._c2._reset(); } }
    getContext(k, o) {
      if (k === '2d') { if (this._gl) return null; if (!this._c2) { if (!this._made) { this._made = true; n.cNew(this._i, this._w, this._h); } this._c2 = new Ctx2D(this); } return this._c2; }
      if (k !== 'webgl2') return null;
      return this._gl || (this._gl = openGL(this, o || {}));
    }
    toDataURL() { return 'data:,'; }
    toBlob(f) { f(null); }
    captureStream() { return null; }
  }
  G.HTMLCanvasElement = HTMLCanvasElement;
  G.OffscreenCanvas = undefined;
  const b64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const unb64 = (s, at = 0) => new Uint8Array(n.unb64(s, at));
  G.atob = (s) => { const u = unb64(String(s)); let r = ''; for (let i = 0; i < u.length; i += 4096) r += String.fromCharCode.apply(null, u.subarray(i, i + 4096)); return r; };
  G.btoa = (s) => { let r = ''; for (let i = 0; i < s.length; i += 3) { const a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2), v = a << 16 | (b || 0) << 8 | (c || 0); r += b64[v >> 18] + b64[v >> 12 & 63] + (i + 1 < s.length ? b64[v >> 6 & 63] : '=') + (i + 2 < s.length ? b64[v & 63] : '='); } return r; };
  const bytesOf = (src) => { if (src instanceof Blob) return src._b; if (src.startsWith('blob:')) { const b = blobs.get(src); return b ? b._b : null; } const k = src.indexOf(';base64,'); if (src.startsWith('data:')) return k > 0 ? unb64(src, k + 8) : null; const f = n.file(src); return f ? new Uint8Array(f) : null; };
  class HTMLImageElement extends HTMLElement {
    get src() { return n.dAttr(this._i, 'src') || ''; }
    set src(v) { v = String(v); this.complete = false; if (n.dParent(this._i)) { n.dAttr(this._i, 'src', v); return; } this._src = v; G.setTimeout(() => { const b = bytesOf(v), r = b && n.imgLoad(this._i, b); this.complete = true; if (r) { [this.naturalWidth, this.naturalHeight] = r.split(' ').map(Number); this.dispatchEvent(new Event('load')); } else this.dispatchEvent(new Event('error')); }, 0); }
    _in() { if (this._src) n.dAttr(this._i, 'src', this._src); }
    get width() { return this.naturalWidth || 0; } set width(v) { n.dAttr(this._i, 'width', String(v)); }
    get height() { return this.naturalHeight || 0; } set height(v) { n.dAttr(this._i, 'height', String(v)); }
    decode() { return Promise.resolve(); }
  }
  G.HTMLImageElement = HTMLImageElement;
  G.Image = function () { return D.createElement('img'); };
  G.createImageBitmap = undefined;

  // ---- 3D: the drawing functions are the C++ ones; only those with more than one shape are here
  function openGL(cv, o) {
    n.glOpen(cv._i, cv._w, cv._h, o.antialias !== false);
    const g = G['__gl' + cv._i];
    delete G['__gl' + cv._i];
    g.canvas = cv;
    def(g, 'drawingBufferWidth', () => cv._w); def(g, 'drawingBufferHeight', () => cv._h);
    g.drawingBufferColorSpace = 'srgb';
    g.getContextAttributes = () => ({ alpha: !!o.alpha, antialias: o.antialias !== false, depth: true, stencil: !!o.stencil, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    g.isContextLost = () => false;
    const E = {
      EXT_color_buffer_float: 1, EXT_color_buffer_half_float: 1, OES_texture_float_linear: 1, OES_texture_half_float_linear: 1, EXT_float_blend: 1,
      EXT_texture_filter_anisotropic: { TEXTURE_MAX_ANISOTROPY_EXT: 0x84FE, MAX_TEXTURE_MAX_ANISOTROPY_EXT: 0x84FF },
      WEBGL_compressed_texture_s3tc: { COMPRESSED_RGB_S3TC_DXT1_EXT: 0x83F0, COMPRESSED_RGBA_S3TC_DXT1_EXT: 0x83F1, COMPRESSED_RGBA_S3TC_DXT3_EXT: 0x83F2, COMPRESSED_RGBA_S3TC_DXT5_EXT: 0x83F3 },
      WEBGL_debug_renderer_info: { UNMASKED_VENDOR_WEBGL: 0x9245, UNMASKED_RENDERER_WEBGL: 0x9246 },
      WEBGL_lose_context: { loseContext() {}, restoreContext() {} },
    };
    if (g.es()) {
      const has = (k) => g.hasExtension(k);
      if (!has('GL_EXT_color_buffer_float')) delete E.EXT_color_buffer_float;
      if (!has('GL_EXT_color_buffer_float') && !has('GL_EXT_color_buffer_half_float')) delete E.EXT_color_buffer_half_float;
      if (!has('GL_OES_texture_float_linear')) delete E.OES_texture_float_linear;
      if (!has('GL_EXT_float_blend')) delete E.EXT_float_blend;
    }
    if (!g.hasExtension('GL_EXT_texture_filter_anisotropic') && !g.hasExtension('GL_ARB_texture_filter_anisotropic')) delete E.EXT_texture_filter_anisotropic;
    if (!g.hasExtension('GL_EXT_texture_compression_s3tc')) delete E.WEBGL_compressed_texture_s3tc;
    g.getExtension = (k) => (E[k] === 1 ? (E[k] = {}) : E[k] || null);
    g.getSupportedExtensions = () => Object.keys(E);
    const pv = {};
    const once = (k, v) => (pv[k] = v);
    const par = g.param;
    g.getParameter = (k) => {
      if (pv[k] !== undefined) return pv[k];
      switch (k) {
        case 0x0BA2: case 0x0C10: return new Int32Array([par(k, 0), par(k, 1), par(k, 2), par(k, 3)]);
        case 0x0C22: case 0x0C23: return new Float32Array(4);
        case 0x86A3: return once(k, new Uint32Array(0));
        case 0x1F00: case 0x1F01: case 0x1F02: case 0x8B8C: case 0x9245: case 0x9246: case 0x84FF: case 0x0D33: case 0x8872: case 0x8B4D: case 0x8B4C: case 0x851C: case 0x8869: case 0x8DFB: case 0x8DFD: case 0x8DFC: case 0x8D57: case 0x8824: case 0x8CDF: case 0x8073: case 0x88FF: case 0x8A2F: case 0x8A34: case 0x8A30: return once(k, par(k));
        default: return par(k);
      }
    };
    const info = (a) => (p, i) => { const s = g.activeInfo(p, i, a), q = s.split(' '); return { size: +q[0], type: +q[1], name: q.slice(2).join(' ') }; };
    g.getActiveUniform = info(0); g.getActiveAttrib = info(1);
    g.getShaderPrecisionFormat = () => ({ rangeMin: 127, rangeMax: 127, precision: 23 });
    g.getShaderSource = () => '';
    const ti = g.texImage2D, ts = g.texSubImage2D, tc = g.texCanvas, t3 = g.texImage3D, s3 = g.texSubImage3D;
    g.texImage2D = (t, l, f, a, b, c, d, e, p, o2) => {
      if (d === undefined) { if (c && c.data) ti(t, l, f, c.width, c.height, 0, a, b, c.data, 0); else if (c) tc(t, l, f === g.RGBA || f === g.SRGB8_ALPHA8 || f === g.RGBA8 ? f : f, 0, 0, c._i); return; }
      ti(t, l, f, a, b, c, d, e, p, o2 || 0);
    };
    g.texSubImage2D = (t, l, x, y, a, b, c, d, p, o2) => {
      if (d === undefined) { if (c.data) ts(t, l, x, y, c.width, c.height, a, b, c.data, 0); else tc(t, l, -1, x, y, c._i); return; }
      if (p && p._i) { tc(t, l, -1, x, y, p._i); return; }
      ts(t, l, x, y, a, b, c, d, p && p.data ? p.data : p, o2 || 0);
    };
    g.texImage3D = (t, l, f, w, h, d, b, ff, ty, p) => t3(t, l, f, w, h, d, b, ff, ty, p);
    g.texSubImage3D = (t, l, x, y, z, w, h, d, f, ty, p) => s3(t, l, x, y, z, w, h, d, f, ty, p);
    return g;
  }

  // ---- time
  G.performance = { now: () => n.now(), timeOrigin: Date.now() - n.now(), mark() {}, measure() {}, getEntriesByType: () => [] };
  let timers = [], nextT = 1, raf = [], nextR = 1;
  const later = (f, ms, a, every) => { const t = { id: nextT++, f, at: n.now() + Math.max(every ? 4 : 0, +ms || 0), every: every ? Math.max(4, +ms || 0) : 0, a }; timers.push(t); return t.id; };
  G.setTimeout = (f, ms, ...a) => later(f, ms, a, false);
  G.setInterval = (f, ms, ...a) => later(f, ms, a, true);
  G.clearTimeout = G.clearInterval = (id) => { for (const t of timers) if (t.id === id) t.dead = true; };
  G.requestAnimationFrame = (f) => { raf.push({ id: nextR, f }); return nextR++; };
  G.cancelAnimationFrame = (id) => { for (const r of raf) if (r.id === id) r.f = null; };
  G.queueMicrotask = (f) => { Promise.resolve().then(f); };
  G.requestIdleCallback = (f) => G.setTimeout(() => f({ didTimeout: false, timeRemaining: () => 8 }), 1);
  G.cancelIdleCallback = G.clearTimeout;
  G.structuredClone = (v) => { const m = new Map(); const c = (x) => { if (typeof x !== 'object' || x === null) return x; if (m.has(x)) return m.get(x); let o; if (Array.isArray(x)) { o = []; m.set(x, o); for (const q of x) o.push(c(q)); return o; } if (x instanceof Date) return new Date(x); if (ArrayBuffer.isView(x)) return x.slice(); if (x instanceof ArrayBuffer) return x.slice(0); if (x instanceof Map) { o = new Map(); m.set(x, o); for (const [k, q] of x) o.set(c(k), c(q)); return o; } if (x instanceof Set) { o = new Set(); m.set(x, o); for (const q of x) o.add(c(q)); return o; } o = {}; m.set(x, o); for (const k of Object.keys(x)) o[k] = c(x[k]); return o; }; return c(v); };
  let frames = 0;
  G.__timers = () => {
    const now = n.now();
    let due = null;
    for (const t of timers) if (!t.dead && t.at <= now) (due || (due = [])).push(t);
    if (due) { due.sort((a, b) => a.at - b.at || a.id - b.id); for (const t of due) { if (t.dead) continue; if (t.every) t.at = Math.max(now, t.at + t.every); else t.dead = true; try { if (typeof t.f === 'function') t.f(...t.a); } catch (e) { report(e); } } timers = timers.filter((t) => !t.dead); }
    pump();
  };
  G.__frame = () => {
    G.__timers();
    const now = n.now(), r = raf;
    raf = [];
    for (const q of r) if (q.f) { try { q.f(now); } catch (e) { report(e); } }
    if ((++frames & 15) === 0) tidy();
    if ((frames & 63) === 0) sweepSound();
  };

  // ---- saves
  const store = (kind) => new Proxy({ getItem: (k) => n.sGet(kind, String(k)), setItem: (k, v) => { n.sSet(kind, String(k), String(v)); }, removeItem: (k) => { n.sSet(kind, String(k), null); }, clear: () => { for (const k of keys(kind)) n.sSet(kind, k, null); }, key: (i) => keys(kind)[i] || null }, { get: (t, k) => (k in t ? t[k] : k === 'length' ? keys(kind).length : typeof k === 'string' ? n.sGet(kind, k) ?? undefined : undefined), set: (t, k, v) => { n.sSet(kind, String(k), String(v)); return true; }, ownKeys: () => keys(kind), getOwnPropertyDescriptor: (t, k) => ({ value: n.sGet(kind, String(k)), enumerable: true, configurable: true, writable: true }) });
  const keys = (kind) => { const s = n.sKeys(kind); return s ? s.split('\n') : []; };
  G.localStorage = store(0); G.sessionStorage = store(1);

  // ---- the window
  def(G, 'innerWidth', () => n.view(0)); def(G, 'innerHeight', () => n.view(1)); def(G, 'outerWidth', () => n.view(0)); def(G, 'outerHeight', () => n.view(1)); def(G, 'devicePixelRatio', () => n.view(2));
  G.scrollX = G.scrollY = 0; G.scrollTo = () => {};
  G.screen = { get width() { return n.view(0); }, get height() { return n.view(1); }, get availWidth() { return n.view(0); }, get availHeight() { return n.view(1); }, orientation: { type: 'landscape-primary', angle: 0, lock: () => Promise.reject(new Error('no')), addEventListener() {} } };
  // the game controller, laid out as a browser does it (n.pad: 0 is there one, 1-6 the sticks and triggers, 7 the buttons)
  const padNow = { index: 0, id: 'controller', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) }, onePad = [padNow], noPad = [];
  function pads() {
    if (!n.pad(0)) return noPad;
    for (let i = 0; i < 4; i++) padNow.axes[i] = n.pad(1 + i);
    const m = n.pad(7);
    for (let i = 0; i < 17; i++) { const b = padNow.buttons[i], v = i === 6 || i === 7 ? n.pad(i - 1) : (m >> i) & 1; b.value = v; b.pressed = b.touched = v > 0.3; }
    return onePad;
  }
  G.navigator = { userAgent: 'Mozilla/5.0 (' + n.os() + ') SixthFrontNative Chrome/130', platform: n.os(), language: 'en-US', languages: ['en-US'], maxTouchPoints: n.touch() ? 5 : 0, hardwareConcurrency: n.cores(), onLine: true, vibrate: (p) => n.vibrate(p), getGamepads: pads, clipboard: { writeText: (t) => { n.clip(String(t)); return Promise.resolve(); }, readText: () => Promise.resolve(n.clip()) } };
  if (n.touch()) {
    G.ontouchstart = null;
    // the motion sensor, as the iPhone app hands it over
    G.webkit = { messageHandlers: { sfmotion: { postMessage: (m) => n.tilt(m === 'start') } } };
    G.__tilt = (x, y, z, a) => { if (G.__sfMotion) G.__sfMotion(x, y, z, a); };
  }
  G.location = { href: 'https://sixthfront.local/', origin: 'https://sixthfront.local', protocol: 'https:', host: 'sixthfront.local', hostname: 'sixthfront.local', pathname: '/', search: n.args(), hash: '', reload: () => n.reload(), replace() {}, assign() {}, toString() { return this.href; } };
  G.history = { replaceState() {}, pushState() {}, back() {}, state: null, length: 1 };
  G.matchMedia = (q) => ({ media: q, get matches() { return n.mediaOk(q); }, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null });
  G.open = (u) => { n.browse(String(u)); return null; };
  G.alert = (t) => console.log(t); G.confirm = () => true; G.prompt = () => null;
  G.crypto = { getRandomValues: (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); n.random(b); return a; }, randomUUID: () => { const b = G.crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128; const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; } };

  // ---- text, addresses, files
  G.TextEncoder = class { encode(s) { return new Uint8Array(n.enc(String(s))); } };
  G.TextDecoder = class { decode(b) { return b ? n.dec(b instanceof ArrayBuffer ? new Uint8Array(b) : ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : b) : ''; } };
  G.URLSearchParams = class {
    constructor(s) { this._a = []; if (typeof s === 'string') { for (const p of s.replace(/^\?/, '').split('&')) if (p) { const i = p.indexOf('='); const d = (x) => { try { return decodeURIComponent(x.replace(/\+/g, ' ')); } catch (e) { return x; } }; this._a.push(i < 0 ? [d(p), ''] : [d(p.slice(0, i)), d(p.slice(i + 1))]); } } else if (s) for (const [k, v] of s[Symbol.iterator] ? s : Object.entries(s)) this._a.push([String(k), String(v)]); }
    get(k) { const q = this._a.find((x) => x[0] === k); return q ? q[1] : null; } has(k) { return this._a.some((x) => x[0] === k); } getAll(k) { return this._a.filter((x) => x[0] === k).map((x) => x[1]); }
    set(k, v) { this.delete(k); this._a.push([k, String(v)]); } append(k, v) { this._a.push([k, String(v)]); } delete(k) { this._a = this._a.filter((x) => x[0] !== k); }
    toString() { return this._a.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&'); } [Symbol.iterator]() { return this._a[Symbol.iterator](); }
  };
  const blobs = new Map();
  G.URL = class { constructor(u, b) { u = String(u); if (!/^[a-z]+:/i.test(u) && b) u = String(b).replace(/^([a-z]+:\/\/[^/]+).*$/i, '$1') + (u[0] === '/' ? '' : '/') + u; const m = /^([a-z]+:)\/\/([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(u); if (!m) throw new TypeError('Invalid URL'); this.href = u; this.protocol = m[1]; this.host = m[2]; this.hostname = m[2].replace(/:\d+$/, ''); this.pathname = m[3] || '/'; this.search = m[4] || ''; this.hash = m[5] || ''; this.origin = m[1] + '//' + m[2]; this.searchParams = new G.URLSearchParams(this.search); } toString() { return this.href; } };
  G.URL.createObjectURL = (b) => { const u = 'blob:' + blobs.size + Math.random(); blobs.set(u, b); return u; }; G.URL.revokeObjectURL = (u) => { blobs.delete(u); };
  const join = (p) => { const a = p.map((x) => (typeof x === 'string' ? new G.TextEncoder().encode(x) : x instanceof Blob ? x._b : x instanceof ArrayBuffer ? new Uint8Array(x) : new Uint8Array(x.buffer, x.byteOffset, x.byteLength))); const o = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let k = 0; for (const x of a) { o.set(x, k); k += x.length; } return o; };
  class Blob { constructor(p, o) { Object.defineProperty(this, '_b', { value: join(p || []) }); this.size = this._b.length; this.type = (o && o.type) || ''; } text() { return Promise.resolve(new G.TextDecoder().decode(this._b)); } arrayBuffer() { return Promise.resolve(this._b.slice().buffer); } slice(a, b, t) { return new Blob([this._b.slice(a, b)], { type: t }); } }
  G.Blob = Blob; G.File = class extends Blob { constructor(p, name, o) { super(p, o); this.name = name; this.lastModified = Date.now(); } };
  G.FileReader = class extends EventTarget { _go(f) { G.setTimeout(() => { this.result = f(); this.readyState = 2; this.dispatchEvent(new Event('load')); this.dispatchEvent(new Event('loadend')); }, 0); } readAsText(b) { this._go(() => new G.TextDecoder().decode(b._b)); } readAsArrayBuffer(b) { this._go(() => b._b.slice().buffer); } readAsDataURL(b) { this._go(() => { let s = ''; for (let i = 0; i < b._b.length; i += 4096) s += String.fromCharCode.apply(null, b._b.subarray(i, i + 4096)); return `data:${b.type || 'application/octet-stream'};base64,` + G.btoa(s); }); } };
  class AbortSignal extends EventTarget { constructor() { super(); this.aborted = false; } throwIfAborted() { if (this.aborted) throw this.reason; } static timeout(ms) { const s = new AbortSignal(); G.setTimeout(() => s._abort(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), ms); return s; } _abort(r) { if (this.aborted) return; this.aborted = true; this.reason = r || Object.assign(new Error('aborted'), { name: 'AbortError' }); this.dispatchEvent(new Event('abort')); } }
  G.AbortSignal = AbortSignal; G.AbortController = class { constructor() { this.signal = new AbortSignal(); } abort(r) { this.signal._abort(r); } };
  G.DOMException = class extends Error { constructor(m, k) { super(m); this.name = k || 'Error'; } };

  // ---- the network
  const waits = new Map(), socks = new Map();
  class Headers { constructor(o) { this._m = {}; if (o) for (const [k, v] of o instanceof Headers ? Object.entries(o._m) : Array.isArray(o) ? o : Object.entries(o)) this._m[k.toLowerCase()] = String(v); } get(k) { const v = this._m[k.toLowerCase()]; return v === undefined ? null : v; } set(k, v) { this._m[k.toLowerCase()] = String(v); } has(k) { return k.toLowerCase() in this._m; } append(k, v) { this.set(k, v); } forEach(f) { for (const k of Object.keys(this._m)) f(this._m[k], k); } entries() { return Object.entries(this._m)[Symbol.iterator](); } [Symbol.iterator]() { return this.entries(); } }
  class Response { constructor(b, o) { this._d = b instanceof ArrayBuffer ? b : typeof b === 'string' ? new G.TextEncoder().encode(b).buffer : b || new ArrayBuffer(0); this.status = (o && o.status) || 200; this.ok = this.status >= 200 && this.status < 300; this.headers = new Headers(o && o.headers); this.statusText = ''; this.url = ''; this.body = null; } text() { return Promise.resolve(n.dec(new Uint8Array(this._d))); } json() { return this.text().then((t) => JSON.parse(t)); } arrayBuffer() { return Promise.resolve(this._d); } blob() { return Promise.resolve(new Blob([this._d], { type: this.headers.get('content-type') || '' })); } clone() { return new Response(this._d.slice(0), { status: this.status, headers: this.headers }); } }
  G.Headers = Headers; G.Response = Response; G.Request = class { constructor(u, o) { this.url = u; Object.assign(this, o); } };
  G.fetch = (u, o = {}) => new Promise((ok, no) => {
    u = typeof u === 'object' ? u.url || String(u) : String(u);
    if (o.signal && o.signal.aborted) { no(o.signal.reason); return; }
    if (u.startsWith('data:') || u.startsWith('blob:')) { const b = bytesOf(u); if (b) ok(new Response(b.slice().buffer)); else no(new TypeError('Failed to fetch')); return; }
    if (!/^https?:/i.test(u)) { const f = n.file(u.replace(/^\.?\//, '').replace(/[?#].*$/, '')); ok(f ? new Response(f) : new Response('', { status: 404 })); return; }
    const h = new Headers(o.headers);
    let body = o.body;
    if (typeof body === 'string' && !h.has('content-type')) h.set('content-type', 'text/plain;charset=UTF-8');
    if (typeof body === 'string') body = new G.TextEncoder().encode(body); else if (body instanceof Blob) body = body._b; else if (body instanceof ArrayBuffer) body = new Uint8Array(body);
    const id = n.http(o.method || 'GET', u, Object.keys(h._m).map((k) => `${k}: ${h._m[k]}`).join('\r\n'), body || null);
    waits.set(id, { ok, no });
    if (o.signal) o.signal.addEventListener('abort', () => { if (waits.delete(id)) no(o.signal.reason); });
  });
  class WebSocket extends EventTarget {
    constructor(u) { super(); this.url = String(u); this.readyState = 0; this.binaryType = 'blob'; this.bufferedAmount = 0; this._i = n.ws(this.url); socks.set(this._i, this); }
    send(d) { if (this.readyState !== 1) throw new Error('not open'); if (typeof d === 'string') n.wsSend(this._i, d); else n.wsSend(this._i, d instanceof Blob ? d._b : d); }
    close(c, r) { if (this.readyState > 1) return; this.readyState = 2; n.wsClose(this._i, c || 1000); }
  }
  WebSocket.CONNECTING = 0; WebSocket.OPEN = 1; WebSocket.CLOSING = 2; WebSocket.CLOSED = 3;
  G.WebSocket = WebSocket;
  function pump() {
    for (let i = 0; i < 200; i++) {
      const k = n.netNext();  // 0 nothing, 1 an answer, 2 a failure, 3 open, 4 text, 5 bytes, 6 closed
      if (!k) break;
      const id = n.netId();
      if (k < 3) { const w = waits.get(id); if (!w) continue; waits.delete(id); if (k === 1) { const h = {}; for (const l of n.netHead().split('\r\n')) { const q = l.indexOf(':'); if (q > 0) h[l.slice(0, q).toLowerCase()] = l.slice(q + 1).trim(); } w.ok(new Response(n.netBody(), { status: n.netStatus(), headers: h })); } else w.no(new TypeError('Failed to fetch')); continue; }
      const s = socks.get(id);
      if (!s) continue;
      if (k === 3) { s.readyState = 1; s.dispatchEvent(new Event('open')); }
      else if (k === 6) { s.readyState = 3; socks.delete(id); const e = new Event('close'); e.code = n.netStatus(); e.wasClean = e.code === 1000; e.reason = ''; if (e.code === 1006) s.dispatchEvent(new Event('error')); s.dispatchEvent(e); }
      else { const e = new Event('message'); e.data = k === 4 ? n.dec(new Uint8Array(n.netBody())) : s.binaryType === 'arraybuffer' ? n.netBody() : new Blob([n.netBody()]); s.dispatchEvent(e); }
    }
    const d = n.aDone();
    if (d) for (const x of d.split(',')) { const s = playing.get(+x); if (s) { playing.delete(+x); if (typeof s.onended === 'function') { try { s.onended(new Event('ended')); } catch (e) { report(e); } } s.dispatchEvent && s._l && s.dispatchEvent(new Event('ended')); } }
  }

  // ---- sound
  const playing = new Map();
  let aNodes = [];  // [number, weak hold]
  const sweepSound = () => { const f = []; aNodes = aNodes.filter((q) => { if (q[1].deref()) return true; f.push(q[0]); return false; }); for (let i = 0; i < f.length; i += 60) n.aFree(...f.slice(i, i + 60)); };
  class AudioParam {
    constructor(i, k, o) { this._i = i; this._k = k; this._o = o; this.defaultValue = 0; this.minValue = -3.4e38; this.maxValue = 3.4e38; }
    get value() { return n.pGet(this._i, this._k); } set value(v) { n.pSet(this._i, this._k, +v); }
    setValueAtTime(v, t) { n.pEv(this._i, this._k, 0, v, t, 0); return this; }
    linearRampToValueAtTime(v, t) { n.pEv(this._i, this._k, 1, v, t, 0); return this; }
    exponentialRampToValueAtTime(v, t) { n.pEv(this._i, this._k, 2, v, t, 0); return this; }
    setTargetAtTime(v, t, c) { n.pEv(this._i, this._k, 3, v, t, c); return this; }
    setValueCurveAtTime(a, t, d) { for (let i = 0; i < a.length; i++) n.pEv(this._i, this._k, i ? 1 : 0, a[i], t + d * i / (a.length - 1), 0); return this; }
    cancelScheduledValues(t) { n.pCancel(this._i, this._k, t); return this; }
    cancelAndHoldAtTime(t) { return this.cancelScheduledValues(t); }
  }
  class AudioNode extends EventTarget {
    constructor(c, type) { super(); this.context = c; this._i = type < 0 ? n.aOpen() : n.aNode(type); if (type >= 0) aNodes.push([this._i, new WeakRef(this)]); }
    connect(d) { if (d instanceof AudioParam) { n.aLink(this._i, d._i, d._k); return undefined; } n.aLink(this._i, d._i); (this._to || (this._to = [])).push(d); return d; }
    disconnect(d) { n.aCut(this._i, d ? d._i : null); this._to = d && this._to ? this._to.filter((x) => x !== d) : []; }
  }
  const par = (o, ...k) => { k.forEach((name, i) => { o[name] = new AudioParam(o._i, i, o); }); return o; };
  const TYPES = { sine: 0, square: 1, sawtooth: 2, triangle: 3 }, FT = { lowpass: 0, highpass: 1, bandpass: 2, notch: 3, allpass: 4, peaking: 5, lowshelf: 6, highshelf: 7 };
  const withType = (o, map, d) => { o._t = d; def(o, 'type', () => o._t, (v) => { if (v in map) { o._t = v; n.aSub(o._i, map[v]); } }); return o; };
  class Source extends AudioNode {
    constructor(c, t) { super(c, t); this.onended = null; }
    start(t = 0, o = 0, d) { playing.set(this._i, this); if (this._loop !== undefined) this._setLoop(); if (d === undefined) n.aStart(this._i, t || 0, o || 0); else n.aStart(this._i, t || 0, o || 0, d); }
    stop(t = 0) { n.aStop(this._i, t || 0); }
  }
  class AudioBufferSource extends Source {
    constructor(c) { super(c, 2); par(this, 'playbackRate', 'detune'); this._loop = false; this._a = 0; this._b = 0; }
    get buffer() { return this._buf || null; } set buffer(b) { this._buf = b; if (b) { n.aUse(this._i, b._sound()); if (b._once) { n.aSoundFree(b._n); b._n = 0; } } }
    _setLoop() { n.aLoop(this._i, this._loop, this._a, this._b); }
    get loop() { return this._loop; } set loop(v) { this._loop = !!v; this._setLoop(); }
    get loopStart() { return this._a; } set loopStart(v) { this._a = v; this._setLoop(); }
    get loopEnd() { return this._b; } set loopEnd(v) { this._b = v; this._setLoop(); }
  }
  class AudioBuffer { constructor(ch, len, rate) { this.numberOfChannels = ch; this.length = len; this.sampleRate = rate; this.duration = len / rate; this._d = []; for (let i = 0; i < ch; i++) this._d.push(new Float32Array(len)); this._n = 0; } getChannelData(i) { this._n = 0; return this._d[i]; } copyToChannel(s, i, at = 0) { this._d[i].set(s, at); this._n = 0; } _sound() { return this._n || (this._n = n.aSound(this.sampleRate, ...this._d)); } }
  // (an mp3 is a voice line, played once: only the sound playing it keeps its samples)
  const mp3 = (b) => { const q = n.aMp3(b); if (!q) return null; const f = new Float32Array(q), a = new AudioBuffer(0, f.length - 1, f[0]); a.numberOfChannels = 1; a._d.push(f.subarray(1)); a._once = true; return a; };
  const wav = (b) => {
    const v = new DataView(b), tag = (o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
    if (b.byteLength < 44 || tag(0) !== 'RIFF') return null;
    let o = 12, f = null, d = 0, len = 0;
    while (o + 8 <= b.byteLength) { const t = tag(o), s = v.getUint32(o + 4, true); if (t === 'fmt ') f = { k: v.getUint16(o + 8, true), ch: v.getUint16(o + 10, true), rate: v.getUint32(o + 12, true), bits: v.getUint16(o + 22, true) }; else if (t === 'data') { d = o + 8; len = Math.min(s, b.byteLength - d); } o += 8 + s + (s & 1); }
    if (!f || !d) return null;
    const by = f.bits / 8, m = Math.floor(len / by / f.ch), a = new AudioBuffer(f.ch, m, f.rate);
    for (let c = 0; c < f.ch; c++) { const q = a._d[c]; for (let i = 0; i < m; i++) { const p = d + (i * f.ch + c) * by; q[i] = f.k === 3 ? v.getFloat32(p, true) : by === 1 ? (v.getUint8(p) - 128) / 128 : by === 2 ? v.getInt16(p, true) / 32768 : by === 3 ? (v.getUint8(p) | v.getUint8(p + 1) << 8 | v.getInt8(p + 2) << 16) / 8388608 : v.getInt32(p, true) / 2147483648; } }
    return a;
  };
  G.AudioContext = class AudioContext extends EventTarget {
    constructor() { super(); this.destination = new AudioNode(this, -1); this.sampleRate = n.aRate(); this.state = 'suspended'; this.baseLatency = 0.01; this.listener = { setPosition() {}, setOrientation() {} }; this.onstatechange = null; }
    get currentTime() { return n.aTime(); }
    _st(s) { if (this.state === s) return; this.state = s; this.dispatchEvent(new Event('statechange')); }
    resume() { if (this.state === 'closed') return Promise.reject(new Error('closed')); n.aRun(true); this._st('running'); return Promise.resolve(); }
    suspend() { n.aRun(false); this._st('suspended'); return Promise.resolve(); }
    close() { n.aRun(false); this._st('closed'); return Promise.resolve(); }
    createGain() { return par(new AudioNode(this, 0), 'gain'); }
    createOscillator() { return withType(par(new Source(this, 1), 'frequency', 'detune'), TYPES, 'sine'); }
    createBufferSource() { return new AudioBufferSource(this); }
    createBiquadFilter() { return withType(par(new AudioNode(this, 3), 'frequency', 'Q', 'gain', 'detune'), FT, 'lowpass'); }
    createStereoPanner() { return par(new AudioNode(this, 4), 'pan'); }
    createDynamicsCompressor() { const c = par(new AudioNode(this, 5), 'threshold', 'knee', 'ratio', 'attack', 'release'); c.reduction = 0; return c; }
    createConvolver() { const c = new AudioNode(this, 6); let b = null; def(c, 'buffer', () => b, (v) => { b = v; if (v) n.aUse(c._i, v._sound()); }); c.normalize = true; return c; }
    createWaveShaper() { const c = new AudioNode(this, 7); let q = null; def(c, 'curve', () => q, (v) => { q = v; if (v) n.aCurve(c._i, v instanceof Float32Array ? v : new Float32Array(v)); }); c.oversample = 'none'; return c; }
    createDelay() { return par(new AudioNode(this, 8), 'delayTime'); }
    createAnalyser() { const c = new AudioNode(this, 10); c.fftSize = 2048; c.frequencyBinCount = 1024; c.getByteFrequencyData = (a) => a.fill(0); c.getFloatTimeDomainData = (a) => a.fill(0); return c; }
    createBuffer(c, l, r) { return new AudioBuffer(c, l, r); }
    decodeAudioData(b, ok, no) { const a = wav(b) || mp3(b); if (a) { if (ok) ok(a); return Promise.resolve(a); } const e = new Error('Unable to decode audio data'); if (no) no(e); return Promise.reject(e); }
  };

  // ---- from C++: the mouse, keys and window
  let downEl = null;
  const mouse = (type, el, x, y, btn, btns, mods, mx, my, o) => { const e = new Event(type, { bubbles: true, cancelable: true }); e.isTrusted = true; e.clientX = e.pageX = e.x = e.screenX = x; e.clientY = e.pageY = e.y = e.screenY = y; e.offsetX = x; e.offsetY = y; e.button = btn; e.buttons = btns; e.movementX = mx; e.movementY = my; e.ctrlKey = !!(mods & 1); e.shiftKey = !!(mods & 2); e.altKey = !!(mods & 4); e.metaKey = false; e.pointerId = 1; e.pointerType = 'mouse'; e.isPrimary = true; e.detail = 1; if (o) Object.assign(e, o); el.dispatchEvent(e); return e; };
  let picking = null;  // (a phone's file chooser answers later)
  const picked = (b, name) => { b._files = [new G.File([n.pickRead()], name)]; b.dispatchEvent(new Event('change', { bubbles: true })); };
  G.__picked = (name) => { const b = picking; picking = null; if (b) picked(b, name); };
  // what a click does by itself
  function after(el, e) {
    if (e.defaultPrevented) return;
    const lab = el.closest('label'), c = lab && !el.closest('input,select,button,textarea') ? (lab.getAttribute('for') ? D.getElementById(lab.getAttribute('for')) : lab.querySelector('input,select,textarea,button')) : null;
    if (c && c !== el) { c._click(); if (c.tagName !== 'INPUT' || !/^(checkbox|radio|range)$/.test(c.type)) c.focus(); return; }
    const b = el.closest('button,input');
    if (!b || b.disabled) return;
    if (b.tagName === 'INPUT' && b.type === 'checkbox') { b.checked = !b.checked; b.dispatchEvent(new Event('input', { bubbles: true })); b.dispatchEvent(new Event('change', { bubbles: true })); return; }
    if (b.tagName === 'INPUT' && b.type === 'file') { const f = n.pick(b.accept || ''); if (f === true) picking = b; else if (f) picked(b, f); return; }
    const form = b.closest('form');
    if (form && b.tagName === 'BUTTON' && b.type !== 'button') { const s = new Event('submit', { bubbles: true, cancelable: true }); s.submitter = b; form.dispatchEvent(s); }
  }
  G.__mouse = (type, id, x, y, btn, btns, mods, mx, my) => {
    const el = n.locked() && lockEl ? lockEl : wrap(id) || D.documentElement;
    if (type === 'mousedown') { mouse('pointerdown', el, x, y, btn, btns, mods, mx, my); const e = mouse(type, el, x, y, btn, btns, mods, mx, my); downEl = el; if (!e.defaultPrevented) { const f = el.closest('input,select,textarea,button'); if (!f || f.tagName !== 'BUTTON') focusOn(f); } return e.defaultPrevented; }
    if (type === 'mouseup') {
      mouse('pointerup', el, x, y, btn, btns, mods, mx, my);
      mouse(type, el, x, y, btn, btns, mods, mx, my);
      let c = downEl && el;
      while (c && c._i && !n.dHas(c._i, downEl._i)) c = c.parentElement;
      downEl = null;
      if (c && btn === 0) { if (!c.closest('button:disabled')) { const e = mouse('click', c, x, y, btn, btns, mods, 0, 0); after(c, e); } }
      if (btn === 2) mouse('contextmenu', el, x, y, btn, btns, mods, 0, 0);
      return false;
    }
    if (type === 'mousemove') mouse('pointermove', el, x, y, btn, btns, mods, mx, my);
    return mouse(type, el, x, y, btn, btns, mods, mx, my).defaultPrevented;
  };
  // a finger: true if the game took it (it's then not a tap or a drag of the page)
  const fingers = new Map();
  G.__touch = (type, id, finger, x, y) => {
    let t = fingers.get(finger);
    if (type === 'touchstart') fingers.set(finger, t = { identifier: finger, target: wrap(id) || D.body, force: 1, radiusX: 8, radiusY: 8 });
    if (!t) return false;
    t.clientX = t.pageX = t.screenX = x; t.clientY = t.pageY = t.screenY = y;
    if (type === 'touchend') fingers.delete(finger);
    const e = new Event(type, { bubbles: true, cancelable: true });
    e.isTrusted = true; e.ctrlKey = e.shiftKey = e.altKey = e.metaKey = false;
    e.changedTouches = [t]; e.touches = [...fingers.values()]; e.targetTouches = e.touches.filter((q) => q.target === t.target);
    t.target.dispatchEvent(e);
    return e.defaultPrevented;
  };
  // the phone's back button: true if there's nothing left to go back from
  G.__back = () => { const g = G.__game; return !g || !g.onBack || g.onBack() === 'exit'; };
  G.__wheel = (id, x, y, dx, dy, mods) => mouse('wheel', wrap(id) || D.documentElement, x, y, 0, 0, mods, 0, 0, { deltaX: dx, deltaY: dy, deltaMode: 0 }).defaultPrevented;
  G.__hover = (a, b) => { const A = wrap(a), B = wrap(b); if (A) { for (let p = A; p && p._i && !(B && n.dHas(p._i, B._i)); p = p.parentElement) p.dispatchEvent(new Event('mouseleave')); } if (B) for (let p = B; p && p._i && !(A && n.dHas(p._i, A._i)); p = p.parentElement) p.dispatchEvent(new Event('mouseenter')); };
  G.__key = (type, code, key, mods, rep) => { const e = new Event(type, { bubbles: true, cancelable: true }); e.isTrusted = true; e.code = code; e.key = key; e.ctrlKey = !!(mods & 1); e.shiftKey = !!(mods & 2); e.altKey = !!(mods & 4); e.metaKey = false; e.repeat = !!rep; e.keyCode = 0; (wrap(n.dFocus()) || D.body).dispatchEvent(e); if (type === 'keydown' && key === 'Enter' && !e.defaultPrevented) { const f = wrap(n.dFocus()); if (f && f.tagName === 'INPUT') { if (f._typed) { f._typed = false; f.dispatchEvent(new Event('change', { bubbles: true })); } const m = f.closest('form'); if (m) m.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); } } return e.defaultPrevented; };
  G.__input = (id, change) => { const el = wrap(id); if (!el) return; if (!change) el._typed = true; el.dispatchEvent(new Event('input', { bubbles: true })); if (change) el.dispatchEvent(new Event('change', { bubbles: true })); };
  G.__win = (type) => { if (type === 'pointerlockchange' || type === 'visibilitychange' || type === 'fullscreenchange') D.dispatchEvent(new Event(type)); else G.dispatchEvent(new Event(type)); };
  G.__fail = (e) => report(e);
  // a test's script: waits, clicks, takes pictures
  G.__test = (src) => { (0, eval)(src); };
})();
