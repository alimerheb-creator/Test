// Keyboard, mouse (pointer lock), controller (see pad.js) and on-screen touch controls behind one action API.
const BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  crouch: ['KeyC', 'ControlLeft'],
  prone: ['KeyZ'],
  reload: ['KeyR'],
  use: ['KeyE'],
  grenade: ['KeyG'],
  melee: ['KeyV', 'KeyF'],
  spot: ['KeyQ'],
  weapon1: ['Digit1'],
  weapon2: ['Digit2'],
  gadget: ['Digit3'],
  missile: ['Digit4'],
  scoreboard: ['Tab'],
  map: ['KeyM'],
  pause: ['Escape', 'KeyP'],
};

// The keys that say someone is at a keyboard. (Volume, media and back buttons and Escape, which phones send by themselves,
// don't; nor does a key without a name, from the keyboard on the screen.)
const TYPED = /^(Key[A-Z]|Digit\d|Arrow\w+|Space|Tab|Enter|Shift\w+|Control\w+|F\d+)$/;

// Touch buttons that latch on/off instead of acting while held
const TOGGLES = { ads: 'adsToggle', sprint: 'sprintToggle', map: 'mapToggle', scoreboard: 'scoreToggle' };

// The phone and tablet apps hold the mouse themselves (a page inside an app can't): the iPad app listens to messages,
// the Android app lends the page an object. Both answer through window.__sfPointer.
function appMouse(on) {
  const w = window, ios = w.webkit && w.webkit.messageHandlers && w.webkit.messageHandlers.sfmouse;
  try {
    if (ios) ios.postMessage(on ? 'lock' : 'free');
    else if (w.SixthFrontMouse) w.SixthFrontMouse.lock(!!on);
    else return false;
    return true;
  } catch (e) { return false; }
}

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressedKeys = new Set();
    this.mouse = { dx: 0, dy: 0, left: false, right: false, leftPressed: false, rightPressed: false, wheel: 0 };
    this.locked = false;
    this.lockFailed = false;
    this.enabled = false;
    this.touchMode = false;
    this.touch = { mx: 0, my: 0, lookX: 0, lookY: 0, held: new Set(), pressed: new Set(), adsToggle: false, sprintToggle: false, mapToggle: false, scoreToggle: false };
    this.pad = { mx: 0, my: 0, lookX: 0, lookY: 0 };  // the controller's sticks
    this.padOn = false;     // the controller is what is being played with
    this.touchSens = 1;
    this.touchRoot = null;  // the touch buttons, on a device with a touch screen
    this.appLock = false;   // the app is holding the mouse
    this.edge = { x: 0, y: 0, dx: 0, dy: 0, t: 0 };  // where the mouse can't be held: at the screen's edge the view goes on turning
    this.toggleButtons = {};
    this._bind();
  }

  _bind() {
    window.addEventListener('keydown', (e) => {
      if (!e.__pad && !e.repeat) this._sawKey(e);
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) {
        if (this.enabled) e.preventDefault();
      }
      if (!this.keys.has(e.code)) this.pressedKeys.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; this.edge.x = this.edge.y = 0; });

    document.addEventListener('mousemove', (e) => {
      const x = e.clientX, y = e.clientY, lx = this._mx, ly = this._my;
      this._mx = x; this._my = y;
      if (!this.enabled || this.appLock || this.touchMode) return;
      if (this.locked || this.lockFailed) {
        // (Safari on an iPad doesn't say how far the mouse went)
        const own = e.movementX === undefined;
        this.mouse.dx += own ? (lx === undefined ? 0 : x - lx) : e.movementX;
        this.mouse.dy += own ? (ly === undefined ? 0 : y - ly) : e.movementY;
      }
      const E = this.edge, free = this.lockFailed && !this.locked;
      E.x = !free ? 0 : x <= 2 ? -1 : x >= window.innerWidth - 3 ? 1 : 0;
      E.y = !free ? 0 : y <= 2 ? -1 : y >= window.innerHeight - 3 ? 1 : 0;
    });
    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled || this.appLock || this.touchMode) return;
      this.setPad(false);
      if (!this.locked && !this.lockFailed) { this.requestLock(); if (!this.locked) return; }
      if (e.button === 0) { this.mouse.left = true; this.mouse.leftPressed = true; }
      if (e.button === 2) { this.mouse.right = true; this.mouse.rightPressed = true; }
    });
    window.addEventListener('mouseup', (e) => {
      if (this.appLock) return;
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => { if (this.enabled && !this.appLock) this.mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (this.onLockChange) this.onLockChange(this.locked);
    });
    document.addEventListener('pointerlockerror', () => { this.lockFailed = true; });
    this._bindApp();
  }

  // What the iPad and Android apps tell the page about a mouse and a keyboard that are plugged in
  _bindApp() {
    const M = this.mouse;
    window.__sfPointer = (on) => {
      if (on && (this.touchMode || !this._wantLock)) { appMouse(false); return; }
      if (!on && this._wantLock && !this.appLock) { this.lockFailed = true; return; }  // (it can't)
      const was = this.appLock;
      this.appLock = this.locked = !!on;
      if (!on) { M.left = M.right = false; this._wantLock = false; }
      if (was !== this.appLock && this.onLockChange) this.onLockChange(this.locked);
    };
    window.__sfMouse = (dx, dy) => { if (this.enabled && this.appLock) { M.dx += dx; M.dy += dy; } };
    window.__sfWheel = (d) => { if (this.enabled && this.appLock) M.wheel += Math.sign(d); };
    window.__sfButton = (b, down) => {
      this._appBtn = performance.now();
      if (!this.appLock) return;
      if (b === 0) { M.left = down && this.enabled; if (M.left) M.leftPressed = true; }
      if (b === 2) { M.right = down && this.enabled; if (M.right) M.rightPressed = true; }
    };
    // Keys reach the page by themselves as a rule. The ones the system keeps (Tab, the arrows, Escape on some
    // keyboards) come from the app: a key the page hasn't heard of a moment later is passed on here.
    const heard = {};
    const hear = (e) => { if (!e.__app) heard[e.code + e.type] = performance.now(); };
    window.addEventListener('keydown', hear, true);
    window.addEventListener('keyup', hear, true);
    window.__sfKey = (code, key, down) => {
      const type = down ? 'keydown' : 'keyup', t = performance.now();
      setTimeout(() => {
        if ((heard[code + type] || -1e9) > t - 80) return;
        const a = document.activeElement;
        if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
        const e = new KeyboardEvent(type, { code, key, bubbles: true, cancelable: true });
        e.__app = true;
        (a || document.body).dispatchEvent(e);
      }, 24);
    };
  }

  // On a device with a touch screen the touch buttons stay until a key of a real keyboard or a controller is pressed:
  // then it plays as on a computer, until a finger touches the screen again. (A mouse alone never does it: taps, pens
  // and some apps look like one. Nor does a key pressed while a finger is at work, which plays along.)
  _sawKey(e) {
    if (!TYPED.test(e.code)) return;
    const t = e.target;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (this.touchRoot && this.touchMode) {
      if ((this._fingers > 0 && performance.now() - this._fingerAt < 8000) || performance.now() - (this._fingerAt || -1e9) < 1200) return;
      this.padOn = false;
      this.setTouchMode(false);
      if (this.enabled) this.requestLock();
    } else this.setPad(false);
  }

  // A controller is being used (pad.js)
  usePad() {
    this.setPad(true);
    if (this.touchMode) this.setTouchMode(false);
  }

  setPad(on) {
    if (this.padOn === on) return;
    this.padOn = on;
    document.body.classList.toggle('pad', on);
    if (!on) { this.pad.mx = this.pad.my = 0; }
  }

  setTouchMode(on) {
    if (!this.touchRoot || this.touchMode === on) return;
    if (on) this.exitLock();
    this.touchMode = on;
    this.touchRoot.hidden = !on;
    document.body.classList.toggle('touch', on);
    this.resetToggles();
    this.touch.mx = this.touch.my = 0;
    this.mouse.left = this.mouse.right = false;
    if (this.onTouchMode) this.onTouchMode(on);
  }

  requestLock() {
    if (this.touchMode || this.locked || this.padOn) return;
    this._wantLock = true;
    if (appMouse(true)) return;
    try {
      const r = this.canvas.requestPointerLock();
      if (r && r.catch) r.catch(() => { this.lockFailed = true; });
    } catch (e) {
      this.lockFailed = true;
    }
  }

  exitLock() {
    this._wantLock = false;
    this.edge.x = this.edge.y = 0;
    if (this.appLock) { this.appLock = this.locked = false; this.mouse.left = this.mouse.right = false; }
    appMouse(false);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // ------------------------------------------------------------ touch
  setupTouch(root) {
    this.touchMode = true;
    this.touchRoot = root;
    this._fingers = 0;
    const count = (e) => { this._fingers = e.touches ? e.touches.length : 0; this._fingerAt = performance.now(); };
    window.addEventListener('touchstart', (e) => {
      if (performance.now() - (this._appBtn || -1e9) < 250) return;  // (a click of a mouse that the app holds)
      count(e);
      this.setPad(false);
      if (!this.touchMode) this.setTouchMode(true);
    }, { capture: true, passive: true });
    for (const k of ['touchend', 'touchcancel']) window.addEventListener(k, count, { capture: true, passive: true });
    root.hidden = false;
    document.body.classList.add('touch');
    const stick = root.querySelector('#stick');
    const knob = root.querySelector('#stick-knob');
    let stickId = null, sx = 0, sy = 0;
    const lookIds = new Map();
    const T = this.touch;

    stick.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      stickId = t.identifier;
      const r = stick.getBoundingClientRect();
      sx = r.left + r.width / 2; sy = r.top + r.height / 2;
      moveStick(t);
    }, { passive: false });
    const moveStick = (t) => {
      const max = 50;
      let dx = t.clientX - sx, dy = t.clientY - sy;
      const l = Math.hypot(dx, dy);
      if (l > max) { dx *= max / l; dy *= max / l; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      T.mx = dx / max; T.my = -dy / max;
    };
    const endStick = () => {
      stickId = null; T.mx = 0; T.my = 0; knob.style.transform = '';
      this.setToggle('sprint', false);
    };

    root.querySelectorAll('[data-act]').forEach((btn) => {
      const act = btn.dataset.act;
      if (TOGGLES[act]) this.toggleButtons[act] = btn;
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (TOGGLES[act]) this.setToggle(act, !T[TOGGLES[act]]);
        T.held.add(act); T.pressed.add(act);
        for (const t of e.changedTouches) lookIds.set(t.identifier, { x: t.clientX, y: t.clientY, btn: act });
      }, { passive: false });
    });

    const look = root.querySelector('#look-zone');
    look.addEventListener('touchstart', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) lookIds.set(t.identifier, { x: t.clientX, y: t.clientY, btn: null });
    }, { passive: false });

    window.addEventListener('touchmove', (e) => {
      this._fingerAt = performance.now();
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) { moveStick(t); continue; }
        const l = lookIds.get(t.identifier);
        if (l) {
          T.lookX += (t.clientX - l.x) * 2.2 * this.touchSens;
          T.lookY += (t.clientY - l.y) * 2.2 * this.touchSens;
          l.x = t.clientX; l.y = t.clientY;
        }
      }
    }, { passive: true });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) endStick();
        const l = lookIds.get(t.identifier);
        if (l) {
          if (l.btn && !TOGGLES[l.btn]) T.held.delete(l.btn);
          lookIds.delete(t.identifier);
        }
      }
    };
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
  }

  setToggle(act, on) {
    const key = TOGGLES[act];
    if (!key) return;
    this.touch[key] = on;
    const btn = this.toggleButtons[act];
    if (btn) btn.classList.toggle('on', on);
  }

  resetToggles() {
    for (const act of Object.keys(TOGGLES)) this.setToggle(act, false);
    this.touch.held.clear();
  }

  // ------------------------------------------------------------ queries
  down(action) {
    if (!this.enabled) return false;
    const T = this.touch;
    if (action === 'fire') return this.mouse.left || T.held.has('fire');
    if (action === 'ads') return this.mouse.right || T.adsToggle;
    if (action === 'sprint' && this.touchMode && (T.my > 0.92 || (T.sprintToggle && T.my > 0.3))) return true;
    if (action === 'map' && T.mapToggle) return true;
    if (action === 'scoreboard' && T.scoreToggle) return true;
    if (!TOGGLES[action] && T.held.has(action)) return true;
    const b = BINDINGS[action];
    if (!b) return false;
    for (const k of b) if (this.keys.has(k)) return true;
    return false;
  }

  pressed(action) {
    if (!this.enabled) return false;
    if (action === 'fire') return this.mouse.leftPressed || this.touch.pressed.has('fire');
    if (action === 'ads') return this.mouse.rightPressed || this.touch.pressed.has('ads');
    if (this.touch.pressed.has(action)) return true;
    const b = BINDINGS[action];
    if (!b) return false;
    for (const k of b) if (this.pressedKeys.has(k)) return true;
    return false;
  }

  // x = strafe right, y = forward
  moveAxes() {
    let x = 0, y = 0;
    if (this.down('forward')) y += 1;
    if (this.down('back')) y -= 1;
    if (this.down('right')) x += 1;
    if (this.down('left')) x -= 1;
    x += this.touch.mx + this.pad.mx; y += this.touch.my + this.pad.my;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }

  lookDelta() {
    return { x: this.mouse.dx + this.touch.lookX + this.pad.lookX + this.edge.dx, y: this.mouse.dy + this.touch.lookY + this.pad.lookY + this.edge.dy };
  }

  wheel() { return this.mouse.wheel; }

  endFrame() {
    this.pressedKeys.clear();
    this.mouse.leftPressed = false;
    this.mouse.rightPressed = false;
    this.mouse.dx = 0; this.mouse.dy = 0; this.mouse.wheel = 0;
    const E = this.edge, now = performance.now(), dt = Math.min(0.05, (now - E.t) / 1000);
    E.t = now; E.dx = E.x * 1100 * dt; E.dy = E.y * 500 * dt;
    this.touch.pressed.clear();
    this.touch.lookX = 0; this.touch.lookY = 0;
    this.pad.lookX = 0; this.pad.lookY = 0;
  }
}
