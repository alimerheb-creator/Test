// A game controller (Xbox, PlayStation, or one made for phones). It presses the same keys and mouse buttons a computer
// has, so everything the game and its mods listen to works with it; the sticks move and look by themselves. On the menus
// the stick or the arrows go from button to button, A presses and B goes back.
//
// Buttons by their place on the standard controller: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 back, 9 start,
// 10 left stick, 11 right stick, 12-15 up, down, left, right.
const FOOT = { 0: 'Space', 1: 'KeyC', 4: 'KeyQ', 5: 'KeyG', 8: 'Tab', 11: 'KeyV', 12: 'Digit4', 13: 'KeyZ', 14: 'KeyH', 15: 'Digit3' };
const RIDE = { 0: 'Space', 1: 'KeyC', 2: 'KeyE', 4: 'KeyQ', 5: 'KeyG', 8: 'Tab', 10: 'ShiftLeft', 11: 'KeyV', 12: 'KeyR', 13: 'KeyZ', 14: 'KeyX' };
const FLY = { 0: 'Space', 1: 'KeyC', 3: 'KeyR', 4: 'KeyZ', 5: 'ShiftLeft', 8: 'Tab', 10: 'KeyB', 11: 'KeyF', 12: 'KeyG', 13: 'KeyN', 14: 'KeyQ', 15: 'KeyE' };
const BUILD = { 0: 'Space', 1: 'KeyC', 2: 'KeyR', 4: 'KeyZ', 5: 'KeyE', 10: 'ShiftLeft', 11: 'KeyF', 12: 'KeyQ' };
// what the hints on the screen call the keys then
const NAMES = { E: 'X', R: 'X', G: 'RB', Q: 'LB', V: 'R3', F: 'R3', C: 'B', Z: 'PAD ↓', H: 'PAD ←', 3: 'PAD →', 4: 'PAD ↑', SPACE: 'A' };
const DEAD = 0.14;
const bent = (v) => { const a = Math.abs(v); return a < DEAD ? 0 : Math.sign(v) * ((a - DEAD) / (1 - DEAD)) ** 1.9; };
const flat = (v) => { const a = Math.abs(v); return a < DEAD ? 0 : Math.sign(v) * Math.min(1, (a - DEAD) / (0.92 - DEAD)); };

export class Pad {
  constructor(game) {
    this.game = game;
    this.was = new Array(17).fill(false);
    this.held = new Map();   // button -> the key it is holding down
    this.run = false;        // running: a press of the left stick, until it is let go
    this.alt = 0;
    this.ejectT = 0;
    this.nav = 0;            // when the stick moves on to the next button
    this.sel = null;
    window.addEventListener('blur', () => this.letGo());
    // (with a mouse or a finger back in hand, no button stays marked)
    window.addEventListener('pointerdown', () => this.mark(null), true);
  }

  // the hint "[E] DRIVE" as this controller has it
  static hint(text) { return text.replace(/\[(E|R|G|Q|V|F|C|Z|H|3|4|SPACE)\]/g, (m, k) => `(${NAMES[k]})`); }

  _find() {
    let list = null;
    try { list = navigator.getGamepads ? navigator.getGamepads() : null; } catch (e) { /* not allowed on this page */ }
    if (!list) return null;
    // (the one used last; otherwise the first with a normal layout)
    let first = null;
    for (const p of list) {
      if (!p || p.connected === false || p.buttons.length < 10) continue;
      if (this._used(p)) return p;
      if (!first || p.index === this.index) first = p;
    }
    return first;
  }

  _used(p) {
    for (let i = 0; i < 16 && i < p.buttons.length; i++) if (p.buttons[i].pressed || p.buttons[i].value > 0.4) return true;
    for (let i = 0; i < 4; i++) if (Math.abs(p.axes[i] || 0) > 0.5) return true;
    return false;
  }

  key(code, down) {
    const e = new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true, cancelable: true });
    e.__pad = true;
    // (some hosts' events don't take their fields from the constructor)
    if (e.code !== code) { try { e.code = code; e.key = code; } catch (err) { /* it has them */ } }
    window.dispatchEvent(e);
  }

  press(i, code) {
    if (this.held.has(i)) return;
    this.held.set(i, code);
    this.key(code, true);
  }

  release(i) {
    const c = this.held.get(i);
    if (!c) return;
    this.held.delete(i);
    this.key(c, false);
  }

  letGo() {
    for (const i of [...this.held.keys()]) this.release(i);
    const I = this.game.input;
    if (I && this.fired) { I.mouse.left = false; this.fired = false; }
    if (I && this.aimed) { I.mouse.right = false; this.aimed = false; }
    if (I) { I.pad.mx = I.pad.my = 0; }
    this.run = false;
  }

  // Once a frame, before anything reads the input
  update(dt) {
    const p = this._find(), I = this.game.input;
    if (!p) { if (this.index !== undefined) { this.index = undefined; this.letGo(); I.padOn = false; } return; }
    this.index = p.index;
    if (!I.padOn) {
      if (!this._used(p)) { this.was.fill(false); return; }
      I.usePad();
    }
    const now = [], hit = [];
    for (let i = 0; i < 16; i++) {
      const b = p.buttons[i];
      now[i] = !!b && (b.pressed || b.value > 0.4);
      hit[i] = now[i] && !this.was[i];
    }
    this.was = now;
    const g = this.game, st = g.state;
    if (I.enabled && (st === 'playing' || st === 'build')) this._play(p, dt, now, hit); else { this.letGo(); this._menu(p, dt, now, hit); }
  }

  _play(p, dt, now, hit) {
    const g = this.game, I = g.input, P = g.player, M = I.mouse, build = g.state === 'build';
    this.mark(null);
    const v = !build && P && P.state === 'alive' ? P.vehicle || P.ride : null, fly = !!(v && v.isAircraft);
    // sticks: moving is even, looking gets fast only near the edge
    I.pad.mx = flat(p.axes[0] || 0); I.pad.my = -flat(p.axes[1] || 0);
    I.pad.lookX += bent(p.axes[2] || 0) * 1500 * dt;
    I.pad.lookY += bent(p.axes[3] || 0) * 950 * dt * (g.settings.invertPad ? -1 : 1);
    // triggers: fire and aim
    if (now[7] !== !!this.fired) { this.fired = M.left = now[7]; if (now[7]) M.leftPressed = true; }
    if (now[6] !== !!this.aimed) { this.aimed = M.right = now[6]; if (now[6]) M.rightPressed = true; }
    if (hit[9]) { if (build) document.getElementById('bl-test').click(); else { this.key('KeyP', true); this.key('KeyP', false); } return; }
    if (build && hit[8]) { document.getElementById('bl-done').click(); return; }
    const map = build ? BUILD : fly ? FLY : v ? RIDE : FOOT;
    for (let i = 0; i < 16; i++) {
      if (!now[i]) { this.release(i); continue; }
      if (!hit[i]) continue;
      // (the list of cars to call: the arrows pick from it)
      if (g.cars && g.cars.open && i >= 12) { this.press(i, ['Digit1', 'Digit3', 'Digit4', 'Digit2'][i - 12]); continue; }
      if (map[i]) this.press(i, map[i]);
    }
    if (build) {
      if (hit[3]) M.wheel += 1;
      if (hit[14] || hit[15]) { const T = [...document.querySelectorAll('#bl-tabs button')], k = T.findIndex((b) => b.classList.contains('on')); if (T.length) T[(k + (hit[15] ? 1 : T.length - 1)) % T.length].click(); }
      return;
    }
    if (fly) {
      // held, X leaves the aircraft (a tap must not throw you out of it)
      if (now[2]) { this.ejectT += dt; if (this.ejectT > 0.6) this.press(2, 'KeyJ'); else if (hit[2]) g.hud.toast('HOLD X TO GET OUT'); } else this.ejectT = 0;
      return;
    }
    if (v) { if (hit[3]) { this.alt ^= 1; this.press(3, this.alt ? 'Digit2' : 'Digit1'); } return; }
    // X: what there is to use here, otherwise reload (C-4 goes off with the aim trigger, never by a reload)
    if (hit[2]) { const c = g.playerCtl.context; this.press(2, c && c.kind !== 'detonate' ? 'KeyE' : P && P.state === 'downed' ? 'KeyE' : 'KeyR'); }
    if (hit[3]) M.wheel += 1;
    const push = Math.hypot(I.pad.mx, I.pad.my);
    if (hit[10]) this.run = true;
    if (this.run && (push < 0.5 || I.pad.my < 0.2)) this.run = false;
    if (this.run) this.press('run', 'ShiftLeft'); else this.release('run');
  }

  // ------------------------------------------------------------ menus
  _buttons() {
    const W = window.innerWidth, H = window.innerHeight, out = [];
    for (const el of document.querySelectorAll('button, select, input, a[href]')) {
      if (el.disabled || el.offsetParent === null || el.type === 'file') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.right < 0 || r.left > W) continue;
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (y > 0 && y < H && x > 0 && x < W) { const t = document.elementFromPoint(x, y); if (t && t !== el && !el.contains(t) && !t.contains(el)) continue; }  // (behind something)
      out.push({ el, x, y });
    }
    return out;
  }

  mark(el) {
    if (this.sel === el) return;
    if (this.sel) this.sel.classList.remove('pad-sel');
    this.sel = el;
    if (el) { el.classList.add('pad-sel'); if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }
  }

  _step(dx, dy) {
    const L = this._buttons();
    if (!L.length) { this.mark(null); return; }
    const at = L.find((b) => b.el === this.sel);
    if (!at) { this.mark((L.find((b) => b.el.classList.contains('primary')) || L[0]).el); return; }
    let best = null, bd = 1e9;
    for (const b of L) {
      if (b === at) continue;
      const u = (b.x - at.x) * dx + (b.y - at.y) * dy, s = Math.abs((b.x - at.x) * dy) + Math.abs((b.y - at.y) * dx);
      if (u < 6) continue;
      const d = u + s * 2.2;
      if (d < bd) { bd = d; best = b; }
    }
    if (best) this.mark(best.el);
  }

  _change(el, by) {
    if (el.tagName === 'SELECT') el.selectedIndex = (el.selectedIndex + by + el.options.length) % el.options.length;
    else { const n = (k, d) => (el[k] === '' || el[k] === undefined || isNaN(+el[k]) ? d : +el[k]), st = n('step', 1) || 1; el.value = String(Math.min(n('max', 100), Math.max(n('min', 0), +el.value + by * Math.max(st, (n('max', 100) - n('min', 0)) / 20)))); }
    for (const t of ['input', 'change']) el.dispatchEvent(new Event(t, { bubbles: true }));
  }

  _menu(p, dt, now, hit) {
    const g = this.game, $ = (id) => document.getElementById(id), ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    let dx = (now[15] ? 1 : 0) - (now[14] ? 1 : 0), dy = (now[13] ? 1 : 0) - (now[12] ? 1 : 0);
    if (!dx && !dy && Math.max(Math.abs(ax), Math.abs(ay)) > 0.55) { if (Math.abs(ax) > Math.abs(ay)) dx = Math.sign(ax); else dy = Math.sign(ay); }
    if (dx && dy) dx = 0;
    if (!dx && !dy) this.nav = 0;
    else if (!this.nav) { this.nav = 0.38; this._step(dx, dy); }
    else if ((this.nav -= dt) <= 0) { this.nav = 0.13; this._step(dx, dy); }
    const s = this.sel && this.sel.offsetParent !== null ? this.sel : null, range = s && s.type === 'range';
    if (hit[4] || hit[5]) { if (s && (s.tagName === 'SELECT' || range)) this._change(s, hit[5] ? 1 : -1); }
    if (hit[0]) {
      if (!s) this._step(0, 1);
      else if (s.tagName === 'SELECT') this._change(s, 1);
      else if (s.tagName === 'INPUT' && !/^(checkbox|radio|button)$/.test(s.type)) { if (!range) s.focus(); }
      else s.click();
      return;
    }
    if (hit[9]) {
      if (g.state === 'paused') g.resume();
      else if (g.state === 'deploy') { const b = $('btn-deploy'); if (b && b.offsetParent !== null) b.click(); }
      return;
    }
    if (hit[1]) {
      if (g.state === 'paused') { g.resume(); return; }
      const b = [...document.querySelectorAll('button[id$="-back"], button[id$="-close"], button[id$="-cancel"]')].filter((q) => q.offsetParent !== null && !q.disabled).pop();
      if (b) b.click(); else if (g.state === 'menu' && g.onBack) { if (!g.ui.screens.main || g.ui.screens.main.hidden) g.onBack(); }
    }
  }
}
