// The map builder (BUILD MAP): you fly over your map and put it together from parts, like in a building game. The parts
// are the game's own walls, houses, props and trees, drawn by the same code that draws them in a battle, so what you see
// while building is what you play on. The map saves itself after every change.
import * as THREE from 'three';
import { PLAY_HALF } from './config.js';
import { clamp, mulberry32 } from './util.js';
import { Buildings, ownSeed } from './buildings.js';
import { PARTS, TABS, SPACE, MAX_PARTS, BASE_CLEAR, TREE_SIZE, ROCK_SIZE, spaceOf } from './mapformat.js';
import { saveMap, setNext } from './mymaps.js';

const $ = (id) => document.getElementById(id);
const REACH = 70, UNDO = 40;
const GOOD = 0x5fd68a, BAD = 0xff4b3a;
const BLUE = 0x3fa9f5, RED = 0xff4b3a;
// what the scanned things look like from afar, for their pictures on the buttons
const TINT = { car: 0x9a978c, tyre: 0x2c2c2c, chest: 0x6f7a50, bags5: 0xb59f74, sand: 0xb59f74, barrier: 0xa9a59b, wood: 0xa07f52 };

// ---------------------------------------------------------------- shapes
let UNIT = null;
function basics() {
  if (UNIT) return UNIT;
  const cone = new THREE.ConeGeometry(1, 1, 9), ball = new THREE.IcosahedronGeometry(1, 1), pole = new THREE.CylinderGeometry(1, 1, 1, 8), box = new THREE.BoxGeometry(1, 1, 1);
  return (UNIT = { cone, ball, pole, box });
}
const put = (geo, x, y, z, sx, sy, sz, color, body) => ({ geo, color, body, m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz)) });

// what a part looks like, standing at 0: simple shapes for its picture on the button and for the ghost you place it with
function shapesOf(world, kind, r, look) {
  const D = PARTS[kind], U = basics(), odd = r % 2 === 1;
  if (D.size) {
    world._propList = {};
    world._ownPart(kind, 0, 0, 0, r, look, true);
    const out = [], q = new THREE.Quaternion();
    for (const k of Object.keys(world._propList)) for (const it of world._propList[k]) {
      const m = it.m || new THREE.Matrix4().compose(new THREE.Vector3(it.cx, it.cy, it.cz), q, new THREE.Vector3(it.sx, it.sy, it.sz));
      out.push({ geo: world._propKit(k)[0], m, color: TINT[k] ?? it.color });
    }
    world._propList = {};
    return out;
  }
  if (D.house) {
    const [a, b, f] = D.house, w = (odd ? b : a) * 2.5, d = (odd ? a : b) * 2.5, h = f * 3.2, wall = [0xe0d4bd, 0xcab58e, 0xd9b99a, 0xc4c9c6, 0xe6ddd0][look];
    const out = [put(U.box, 0, h / 2 + 0.4, 0, w, h + 0.9, d, wall, true)];
    for (let j = 0; j < f; j++) {
      for (let i = 0; i < w / 2.5; i++) out.push(put(U.box, -w / 2 + 1.25 + i * 2.5, j * 3.2 + 1.7, d / 2, 1.2, j || i !== 1 ? 1.3 : 2.4, 0.1, 0x3b4852));
      for (let i = 0; i < d / 2.5; i++) out.push(put(U.box, w / 2, j * 3.2 + 1.7, -d / 2 + 1.25 + i * 2.5, 0.1, 1.3, 1.2, 0x3b4852));
    }
    return out;
  }
  if (D.tower) {
    const [w, d, h] = D.tower, wall = [0x587c8f, 0xb8b1a5, 0x33404a][look], out = [put(U.box, 0, h / 2 + 3.8, 0, w, h - 7.6, d, wall, true)];
    for (let y = 11; y < h; y += 7.6) out.push(put(U.box, 0, y, 0, w + 0.3, 1.2, d + 0.3, [0x37414a, 0x4a4f52, 0x1d2124][look]));
    for (const x of [-1, 1]) for (const z of [-1, 1]) out.push(put(U.box, x * (w / 2 - 1), 3.8, z * (d / 2 - 1), 1.6, 7.6, 1.6, 0x777d80));
    return out;
  }
  if (D.tree) {
    const h = 8 * TREE_SIZE[look], out = [put(U.pole, 0, h * 0.25, 0, 0.2, h * 0.5, 0.2, 0x5a4634)];
    if (kind === 'fir') for (const [y, s] of [[0.42, 1], [0.62, 0.78], [0.82, 0.52]]) out.push(put(U.cone, 0, h * y, 0, h * 0.24 * s, h * 0.4, h * 0.24 * s, 0x4c6b3a));
    else for (const [x, y, z, s] of [[0, 0.72, 0, 1], [0.15, 0.6, 0.08, 0.75], [-0.15, 0.62, -0.05, 0.75]]) out.push(put(U.ball, x * h, y * h, z * h, h * 0.22 * s, h * 0.2 * s, h * 0.22 * s, 0x6f8a45));
    return out;
  }
  if (D.rock) { const s = ROCK_SIZE[look]; return [put(U.ball, 0, s * 0.2, 0, s * 0.8, s * 0.6, s * 0.75, 0x8d877d)]; }
  const c = { base0: BLUE, base1: RED }[kind] || 0xf2f2ea;
  return [put(U.pole, 0, 4.5, 0, 0.1, 9, 0.1, 0x9a9da0), put(U.box, 1.4, 8, 0, 2.6, 1.6, 0.08, c), put(U.pole, 0, 0.15, 0, 1.1, 0.3, 1.1, 0x9a948a)];
}

// Draws a part's picture into a canvas, triangle by triangle (no graphics card: the same on every device)
function drawIcon(cv, shapes) {
  const S = cv.width, ctx = cv.getContext('2d'), img = ctx.createImageData(S, S), px = img.data, zb = new Float32Array(S * S).fill(-1e9);
  const ca = Math.cos(0.62), sa = Math.sin(0.62), cb = Math.cos(0.45), sb = Math.sin(0.45), L = [0.35, 0.82, 0.45];
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  const v = new THREE.Vector3(), all = shapes.map((s) => {
    const P = s.geo.attributes.position, n = P.count, W = new Float32Array(n * 3), V = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(s.m);
      const x = v.x * ca - v.z * sa, z = v.x * sa + v.z * ca, X = x, Y = v.y * cb - z * sb, Z = z * cb + v.y * sb;
      W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z; V[i * 3] = X; V[i * 3 + 1] = Y; V[i * 3 + 2] = Z;
      x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
    }
    return { W, V, idx: s.geo.index, n, c: s.color };
  });
  const k = (S * 0.9) / Math.max(x1 - x0, y1 - y0), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  for (const { W, V, idx, n, c } of all) {
    const T = idx ? idx.count : n, R = (c >> 16) & 255, G = (c >> 8) & 255, B = c & 255;
    for (let t = 0; t < T; t += 3) {
      const a = (idx ? idx.getX(t) : t) * 3, b = (idx ? idx.getX(t + 1) : t + 1) * 3, d = (idx ? idx.getX(t + 2) : t + 2) * 3;
      const ax = (V[a] - mx) * k + S / 2, ay = S / 2 - (V[a + 1] - my) * k, bx = (V[b] - mx) * k + S / 2, by = S / 2 - (V[b + 1] - my) * k, dx = (V[d] - mx) * k + S / 2, dy = S / 2 - (V[d + 1] - my) * k;
      const area = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
      if (area >= 0) continue;  // (facing away)
      const e = [W[b] - W[a], W[b + 1] - W[a + 1], W[b + 2] - W[a + 2]], f = [W[d] - W[a], W[d + 1] - W[a + 1], W[d + 2] - W[a + 2]];
      const nx = e[1] * f[2] - e[2] * f[1], ny = e[2] * f[0] - e[0] * f[2], nz = e[0] * f[1] - e[1] * f[0], l = Math.hypot(nx, ny, nz) || 1;
      const sh = 0.42 + 0.68 * Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / l);
      const X0 = Math.max(0, Math.floor(Math.min(ax, bx, dx))), X1 = Math.min(S - 1, Math.ceil(Math.max(ax, bx, dx))), Y0 = Math.max(0, Math.floor(Math.min(ay, by, dy))), Y1 = Math.min(S - 1, Math.ceil(Math.max(ay, by, dy)));
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
        const qx = x + 0.5, qy = y + 0.5;
        const u = ((bx - qx) * (dy - qy) - (by - qy) * (dx - qx)) / area, w = ((dx - qx) * (ay - qy) - (dy - qy) * (ax - qx)) / area, q = 1 - u - w;
        if (u < 0 || w < 0 || q < 0) continue;
        const z = V[a + 2] * u + V[b + 2] * w + V[d + 2] * q, i = y * S + x;
        if (z <= zb[i]) continue;
        zb[i] = z;
        px[i * 4] = Math.min(255, R * sh); px[i * 4 + 1] = Math.min(255, G * sh); px[i * 4 + 2] = Math.min(255, B * sh); px[i * 4 + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

const TAKEN = 'THERE IS ONE HERE ALREADY';

// ---------------------------------------------------------------- the builder
const _d = new THREE.Vector3();

export class Builder {
  constructor(game, entry) {
    this.game = game; this.entry = entry;
    this.parts = entry.map.parts.slice();
    this.kind = 'wall'; this.tab = 'build'; this.r = 0; this.looks = {};
    this.undos = []; this.moving = null; this.target = null; this.at = null;
    this.houses = new Map(); this.marks = []; this.icons = [];
    this.saveT = 0; this.msgT = 0; this.held = {}; this.lastPut = '';
    const W = game.world, base = this.parts.find((p) => p[0] === 'base0');
    // only the land and what is built on it (no soldiers, flags or vehicles of a battle)
    for (const o of game.scene.children) if (!game.sceneKeep.has(o)) o.visible = false;
    game.towers._preburn = () => {};
    this.pos = new THREE.Vector3(base[1], W.heightAt(base[1], base[2]) + 14, base[2] + (base[2] > 0 ? 12 : -12));
    this.yaw = Math.atan2(base[1], base[2]); this.pitch = -0.32;
    this.ghostMat = new THREE.MeshBasicMaterial({ color: GOOD, transparent: true, opacity: 0.5, depthWrite: false });
    this.ghost = new THREE.Group(); this.ghost.visible = false; game.scene.add(this.ghost);
    this.outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xffd35c }));
    this.outline.visible = false; this.outline.frustumCulled = false; game.scene.add(this.outline);
    this.marksG = new THREE.Group(); game.scene.add(this.marksG);
    this._page();
    this.sync();
  }

  // ------------------------------------------------------------ the page: the parts, the buttons
  _page() {
    const g = this.game;
    $('builder').hidden = false;
    document.body.classList.add('building');
    $('bl-name').textContent = this.entry.map.name;
    const click = (id, fn) => $(id).addEventListener('click', () => { g.audio.unlock(); g.audio.click(); fn(); });
    click('bl-done', () => this.done());
    click('bl-test', () => this.test());
    $('bl-tabs').innerHTML = Object.keys(TABS).map((t) => `<button data-tab="${t}">${TABS[t]}</button>`).join('');
    $('bl-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) { g.audio.click(); this.openTab(b.dataset.tab); } });
    $('bl-parts').addEventListener('click', (e) => { const b = e.target.closest('[data-kind]'); if (b) { g.audio.click(); this.select(b.dataset.kind); } });
    // the buttons for fingers: they act as soon as they are touched, and UP, DOWN and PLACE go on while they are held
    document.querySelectorAll('#bl-pad [data-b]').forEach((b) => {
      const k = b.dataset.b;
      const on = (e) => { e.preventDefault(); this.held[k] = true; b.classList.add('on'); if (k !== 'up' && k !== 'down') this.do(k); };
      const off = () => { this.held[k] = false; b.classList.remove('on'); };
      b.addEventListener('touchstart', on, { passive: false });
      b.addEventListener('touchend', off); b.addEventListener('touchcancel', off);
      b.addEventListener('mousedown', on); b.addEventListener('mouseup', off); b.addEventListener('mouseleave', off);
    });
    this.openTab('build');
  }

  openTab(t) {
    this.tab = t;
    const kinds = Object.keys(PARTS).filter((k) => PARTS[k].tab === t);
    document.querySelectorAll('#bl-tabs [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    $('bl-parts').innerHTML = kinds.map((k) => `<button data-kind="${k}"><canvas width="112" height="112"></canvas><span>${PARTS[k].name}</span></button>`).join('');
    // (their pictures are drawn one a frame, so opening a page never stops the game)
    this.icons = kinds.slice();
    this.select(kinds.includes(this.kind) ? this.kind : kinds[0]);
  }

  select(kind) {
    if (this.moving) this._cancelMove();
    this.kind = kind;
    if (PARTS[kind].tab !== this.tab) { this.openTab(PARTS[kind].tab); return; }
    document.querySelectorAll('#bl-parts [data-kind]').forEach((b) => b.classList.toggle('on', b.dataset.kind === kind));
    this.ghostKey = '';
  }

  look(kind = this.kind) { return Math.min(this.looks[kind] | 0, (PARTS[kind].looks || 1) - 1); }

  say(text, bad = false) {
    const m = $('bl-msg');
    if (m.textContent !== text) m.textContent = text;
    m.classList.toggle('error', bad);
    this.msgT = 2.4;
  }

  // ------------------------------------------------------------ what each key and button does
  do(what) {
    if (what === 'place') this.place();
    else if (what === 'turn') { this.r = (this.r + 1) % 4; this.ghostKey = ''; }
    else if (what === 'look') {
      const n = PARTS[this.kind].looks || 1;
      if (n < 2) this.say('THIS PART HAS ONE LOOK');
      else { this.looks[this.kind] = (this.look() + 1) % n; this.ghostKey = ''; if (!this.icons.includes(this.kind)) this.icons.push(this.kind); }
    } else if (what === 'del') this.del();
    else if (what === 'move') this.move();
    else if (what === 'undo') this.undo();
    else if (what === 'same' && this.target) {
      const p = this.target;
      if (PARTS[p[0]].max !== 1) { this.r = p[4]; this.looks[p[0]] = p[5]; this.select(p[0]); }
    }
  }

  _before() { this.undos.push(this.parts); if (this.undos.length > UNDO) this.undos.shift(); this.parts = this.parts.slice(); }

  _changed(sound = true) {
    this.sync();
    this.saveT = 0.8;
    if (sound) this.game.audio.click();
  }

  place() {
    const a = this.at;
    if (!a) { this.say('AIM AT THE GROUND OR AT A PART', true); return; }
    if (a.why) { this.say(a.why, true); return; }
    this._before();
    const p = [this.kind, a.x, a.z, PARTS[this.kind].ground ? 0 : a.y, this.r, this.look()];
    if (this.moving) { const i = this.parts.indexOf(this.moving); if (i >= 0) this.parts[i] = p; this.moving = null; this.select(this.kind); }
    else if (PARTS[this.kind].max === 1) { const i = this.parts.findIndex((q) => q[0] === this.kind); if (i >= 0) this.parts[i] = p; else this.parts.push(p); }
    else this.parts.push(p);
    this.lastPut = `${a.x} ${a.y} ${a.z}`;
    this._changed();
  }

  del() {
    if (this.moving) { this._cancelMove(); return; }
    const p = this.target;
    if (!p) { this.say('AIM AT A PART TO DELETE IT', true); return; }
    if (PARTS[p[0]].max === 1) { this.say('A MAP NEEDS BOTH BASES. YOU CAN MOVE THEM', true); return; }
    this._before();
    // (a wild tree or rock: its place is kept clear from now on)
    if (p.wild) this.parts.push(['clear', Math.round(p[1] * 10) / 10, Math.round(p[2] * 10) / 10, 0, 0, 0]);
    else this.parts.splice(this.parts.indexOf(p), 1);
    this._changed();
  }

  move() {
    if (this.moving) { this._cancelMove(); return; }
    const p = this.target;
    if (!p || p.wild) { this.say('AIM AT A PART TO MOVE IT', true); return; }
    this.r = p[4]; this.looks[p[0]] = p[5];
    this.select(p[0]);
    this.moving = p;
    this.say(`MOVING THE ${PARTS[p[0]].name}: PLACE IT WHERE YOU WANT IT`);
  }
  _cancelMove() { this.moving = null; }

  undo() {
    this._cancelMove();
    if (!this.undos.length) { this.say('NOTHING TO UNDO'); return; }
    this.parts = this.undos.pop();
    this._changed();
  }

  // ------------------------------------------------------------ saving, leaving
  save() {
    const e = this.entry;
    e.map = { ...e.map, parts: this.parts };
    if (e.code) e.changed = true;
    if (!saveMap(e)) this.say('THIS DEVICE HAS NO ROOM LEFT TO SAVE THE MAP', true);
    this.saveT = 0;
  }
  done() { this.save(); this._leave(); setNext({ go: 'maps' }); this.game.ui.showRestart(); setTimeout(() => location.reload(), 60); }
  test() { this.save(); this._leave(); this.game.ui.maps.play(this.entry); }
  _leave() { this.game.input.enabled = false; this.game.input.exitLock(); }

  // ------------------------------------------------------------ putting the world in step with the list of parts
  sync() {
    const g = this.game, W = g.world, used = new Set();
    W.ownParts(this.parts);
    for (const p of this.parts) {
      const D = PARTS[p[0]];
      if (!D.house && !D.tower) continue;
      const key = p.join(' ');
      used.add(key);
      let h = this.houses.get(key);
      if (!h) { h = D.house ? this._house(p, D) : this._tower(p, D); this.houses.set(key, h); }
      if (h.part !== p) { h.part = p; for (const b of h.boxes) b.part = p; }
    }
    for (const [key, h] of this.houses) if (!used.has(key)) { h.drop(); this._dropBoxes(h.boxes); this.houses.delete(key); }
    this._marks();
    const full = spaceOf(this.parts);
    $('bl-space').textContent = `${Math.round((full / SPACE) * 100)}% FULL`;
    $('bl-space').classList.toggle('error', full > SPACE * 0.95);
    this.target = null;
    if (g.renderer.shadowMap.enabled) g.renderer.shadowMap.needsUpdate = true;
  }

  _dropBoxes(list) {
    const W = this.game.world;
    for (const b of list) { W.disableBox(b); b.gone = true; }
    W.boxes = W.boxes.filter((b) => !b.gone);
  }

  _house(p, D) {
    const g = this.game, W = g.world, at = W.boxes.length, odd = p[4] % 2 === 1, [a, b, f] = D.house;
    const h = new Buildings({ world: W, scene: g.scene, building: true });
    h.detail = g.buildings.detail; h.mats = this.houseMats;
    h._makeBuilding(p[1], p[2], odd ? b : a, odd ? a : b, f, mulberry32(ownSeed(p[1], p[2])), p[5]);
    h._buildMesh();
    this.houseMats = h.mats;
    const meshes = Object.values(h.meshes);
    return { part: null, boxes: W.boxes.slice(at), drop: () => { for (const m of meshes) { m.removeFromParent(); m.dispose(); } for (const m of meshes) m.geometry.dispose(); } };
  }

  _tower(p, D) {
    const g = this.game, W = g.world, at = W.boxes.length, odd = p[4] % 2 === 1, [w, d, h] = D.tower;
    g.towers._build({ x: p[1], z: p[2], w: odd ? d : w, d: odd ? w : d, h, style: p[5] }, mulberry32(ownSeed(p[1], p[2])));
    const t = g.towers.list.pop();
    return { part: null, boxes: W.boxes.slice(at), drop: () => { t.root.removeFromParent(); t.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); } };
  }

  // the flags and the two bases: a pole with a cloth, and a ring round the ground that belongs to them
  _marks() {
    const W = this.game.world, G = this.marksG;
    this._dropBoxes(this.marks);
    this.marks = [];
    for (const o of G.children.slice()) { G.remove(o); o.traverse((m) => { if (m.isLine) m.geometry.dispose(); }); }
    const mats = this.markMats || (this.markMats = {});
    for (const p of this.parts) {
      const k = p[0];
      if (PARTS[k].tab !== 'game') continue;
      const y = this._land(p[1], p[2]), o = new THREE.Group(), R = k === 'flag' ? 13 : BASE_CLEAR, c = { base0: BLUE, base1: RED }[k] || 0xf2f2ea;
      for (const s of shapesOf(W, k, 0, 0)) {
        const m = new THREE.Mesh(s.geo, mats[s.color] || (mats[s.color] = new THREE.MeshLambertMaterial({ color: s.color, emissive: s.color, emissiveIntensity: 0.25 })));
        m.applyMatrix4(s.m); o.add(m);
      }
      o.position.set(p[1], y, p[2]);
      const pts = [];
      for (let i = 0; i <= 56; i++) { const a = (i / 56) * Math.PI * 2, x = p[1] + Math.cos(a) * R, z = p[2] + Math.sin(a) * R; pts.push(new THREE.Vector3(Math.cos(a) * R, this._land(x, z) + 0.2 - y, Math.sin(a) * R)); }
      o.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mats['l' + c] || (mats['l' + c] = new THREE.LineBasicMaterial({ color: c }))));
      G.add(o);
      const b = W.addBox(p[1] - 0.7, y - 1, p[2] - 0.7, p[1] + 0.7, y + 9, p[2] + 0.7, { mat: 'metal' });
      b.part = p;
      this.marks.push(b);
    }
  }

  // the ground, or the water over it
  _land(x, z) { return this.game.surfaceAt(x, z); }

  // half of a part's size on the map, and its height
  _half(D, r) {
    const odd = r % 2 === 1;
    let w = 1.2, d = 1.2, h = 9;
    if (D.size) [w, h, d] = D.size;
    else if (D.house) { w = D.house[0] * 2.5; d = D.house[1] * 2.5; h = D.house[2] * 3.2 + 1; }
    else if (D.tower) [w, d, h] = D.tower;
    else if (D.tree) { w = d = 2.4; h = 9; }
    else if (D.rock) { w = d = 3; h = 2.4; }
    return [(odd ? d : w) / 2, (odd ? w : d) / 2, h];
  }

  // ------------------------------------------------------------ where the part you hold goes
  _spot(hit, dir) {
    const W = this.game.world, D = PARTS[this.kind], [hx, hz, h] = this._half(D, this.r), s = D.snap, grid = (v) => Math.round(Math.round(v / s) * s * 10) / 10;
    const box = hit.box && !(D.ground && !hit.box.part) ? hit.box : null, on = box && box.part ? box.part : null;
    let x = hit.x, z = hit.z, y = null;
    if (box && !D.ground) {
      if (hit.ny > 0.5) {
        y = box.maxY;
        // on top of a wall a floor reaches away from you, not half over each side
        if (Math.min(hx, hz) >= 1.5 && Math.min(box.maxX - box.minX, box.maxZ - box.minZ) < 1) { const l = Math.hypot(dir.x, dir.z) || 1; x += (dir.x / l) * hx; z += (dir.z / l) * hz; }
      } else if (hit.ny < -0.5) y = box.minY - h;
      else {
        // against its side: next to it, at its foot, or at its top when you aim high on it
        x += hit.nx * hx; z += hit.nz * hz;
        const B = on && PARTS[on[0]].size ? { lo: on[3], hi: on[3] + PARTS[on[0]].size[1] } : { lo: box.minY, hi: box.maxY };
        if (on && PARTS[on[0]].size) y = D.tile && hit.y > B.lo + (B.hi - B.lo) * 0.72 && B.hi - B.lo > 1 ? B.hi : B.lo;
      }
    }
    x = grid(x); z = grid(z);
    const land = this._land(x, z);
    if (y === null) {
      y = land;
      if (D.tile) {
        // on the ground: level with the walls and floors next to it
        let best = 4.3;
        for (const p of this.parts) {
          if (!PARTS[p[0]].tile || p === this.moving) continue;
          const dd = Math.max(Math.abs(p[1] - x), Math.abs(p[2] - z));
          if (dd < best && Math.abs(p[3] - land) < 1) { best = dd; y = p[3]; }
        }
      }
    }
    y = Math.round(y * 100) / 100;
    return { x, y, z, why: this._why(D, x, y, z, hx, hz) };
  }

  // why it can't go there ('' when it can)
  _why(D, x, y, z, hx, hz) {
    const W = this.game.world, edge = PLAY_HALF - 4, k = this.kind, bases = this.parts.filter((p) => PARTS[p[0]].max === 1 && p !== this.moving);
    if (Math.abs(x) + (D.size ? 0 : hx) > edge || Math.abs(z) + (D.size ? 0 : hz) > edge) return 'THE MAP ENDS HERE';
    if (y > this._land(x, z) + 90) return 'TOO HIGH';
    if (D.ground && W.water !== null && W.heightAt(x, z) < W.water + 0.3) return 'NOT IN THE WATER';
    if (D.max === 1) {
      const lim = edge - 18;
      if (Math.abs(x) > lim || Math.abs(z) > lim) return 'TOO CLOSE TO THE EDGE';
      for (const p of this.parts) {
        const Q = PARTS[p[0]];
        if (p[0] === k || p[0] === 'clear' || p === this.moving) continue;
        const [qx, qz] = Q.max === 1 ? [40, 40] : Q.size || Q.house || Q.tower ? this._half(Q, p[4]) : [0, 0];
        if (Math.abs(p[1] - x) < qx + BASE_CLEAR && Math.abs(p[2] - z) < qz + BASE_CLEAR) return Q.max === 1 ? 'TOO CLOSE TO THE OTHER BASE' : 'SOMETHING STANDS IN THE WAY OF THE BASE';
      }
      return '';
    }
    for (const b of bases) if (Math.abs(b[1] - x) < BASE_CLEAR + (D.size || D.house || D.tower ? hx : 0) && Math.abs(b[2] - z) < BASE_CLEAR + (D.size || D.house || D.tower ? hz : 0)) return 'KEEP THE BASES CLEAR';
    if (D.house || D.tower) {
      let lo = Infinity, hi = -Infinity;
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) { const t = W.heightAt(x + a * hx, z + b * hz); lo = Math.min(lo, t); hi = Math.max(hi, t); }
      if (hi - lo > (D.tower ? 4.5 : 2.4)) return 'THE GROUND IS TOO STEEP HERE';
      for (const p of this.parts) {
        const Q = PARTS[p[0]];
        if ((!Q.house && !Q.tower) || p === this.moving) continue;
        const [qx, qz] = this._half(Q, p[4]);
        if (Math.abs(p[1] - x) < qx + hx + 0.6 && Math.abs(p[2] - z) < qz + hz + 0.6) return 'TOO CLOSE TO ANOTHER HOUSE';
      }
    }
    let same = 0;
    for (const p of this.parts) {
      if (p[0] !== k || p === this.moving) continue;
      same++;
      if (Math.abs(p[1] - x) < 0.15 && Math.abs(p[2] - z) < 0.15 && (D.ground || Math.abs(p[3] - y) < 0.15) && (p[4] % 2 === this.r % 2 || D.ground)) return TAKEN;
    }
    if (this.moving) return '';
    if (D.max && same >= D.max) return `A MAP CAN HAVE ${D.max} OF THESE`;
    if (this.parts.length >= MAX_PARTS || spaceOf(this.parts) + D.cost > SPACE) return 'THE MAP IS FULL';
    return '';
  }

  _drawGhost() {
    const key = `${this.kind} ${this.r} ${this.look()}`;
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    this.ghost.clear();
    for (const s of shapesOf(this.game.world, this.kind, this.r, this.look())) {
      if (PARTS[this.kind].house && !s.body) continue;
      const m = new THREE.Mesh(s.geo, this.ghostMat);
      m.matrixAutoUpdate = false; m.matrix.copy(s.m);
      this.ghost.add(m);
    }
    this.ghost.scale.setScalar(1.004);
  }

  // ------------------------------------------------------------ one frame
  update(dt) {
    const g = this.game, I = g.input, W = g.world, cam = g.camera, keys = I.pressedKeys;
    if (this.saveT > 0 && (this.saveT -= dt) <= 0) this.save();
    if (this.msgT > 0 && (this.msgT -= dt) <= 0) $('bl-msg').textContent = '';
    this._icon();
    // look and fly
    const l = I.lookDelta(), k = 0.0021 * (I.touchMode ? 1 : g.settings.sensitivity);
    this.yaw -= l.x * k; this.pitch = clamp(this.pitch - l.y * k, -1.55, 1.5);
    const m = I.moveAxes(), fast = I.down('sprint') ? 3 : 1, v = 13 * fast * dt, H = this.held;
    const up = (I.down('jump') || H.up ? 1 : 0) - (I.down('crouch') || H.down ? 1 : 0);
    const f = this.fly || (this.fly = new THREE.Vector3()), s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    _d.set((-s * m.y + c * m.x) * v, up * v * 0.8, (-c * m.y - s * m.x) * v);
    f.lerp(_d, Math.min(1, dt * 12));
    const p = this.pos.add(f), lim = PLAY_HALF + 20;
    p.x = clamp(p.x, -lim, lim); p.z = clamp(p.z, -lim, lim);
    const low = this._land(p.x, p.z);
    p.y = clamp(p.y, low + 1, low + 130);
    cam.position.copy(p); cam.rotation.set(this.pitch, this.yaw, 0);
    if (cam.fov !== 70) { cam.fov = 70; cam.updateProjectionMatrix(); }
    // what you aim at
    const d = _d.set(0, 0, -1).applyQuaternion(cam.quaternion.setFromEuler(cam.rotation)), h = W.raycast(p.x, p.y, p.z, d.x, d.y, d.z, REACH, true);
    const hit = h.hit ? { x: h.x, y: h.y, z: h.z, nx: h.nx, ny: h.ny, nz: h.nz, box: h.box } : null;
    this.target = null;
    if (hit && hit.box) {
      const b = hit.box, D = b.data || {};
      if (b.part) this.target = b.part;
      else if (D.tree !== undefined && W.trees[D.tree]) { const t = W.trees[D.tree]; this.target = Object.assign(['fir', t.x, t.z, 0, 0, 0], { wild: true }); }
      else if (D.mat === 'rock') { const o = W._rocks.find((q) => q.box === b); if (o) this.target = Object.assign(['rock', o.x, o.z, 0, 0, 0], { wild: true, r: o.r }); }
    }
    this.at = hit ? this._spot(hit, d) : null;
    this._drawGhost();
    // (over a part that is there already, such as the one just placed, its outline is enough)
    const why = this.at && this.at.why !== TAKEN ? this.at.why : '';
    this.ghost.visible = !!this.at && this.at.why !== TAKEN;
    if (this.at) {
      this.ghost.position.set(this.at.x, PARTS[this.kind].ground ? this._land(this.at.x, this.at.z) : this.at.y, this.at.z);
      this.ghostMat.color.set(this.at.why ? BAD : GOOD);
      if (why && this.msgT <= 0) { $('bl-msg').textContent = why; $('bl-msg').classList.add('error'); this.whyOn = true; }
    }
    if (this.whyOn && this.msgT <= 0 && !why) { $('bl-msg').textContent = ''; this.whyOn = false; }
    const T = this.moving || this.target;
    this.outline.visible = !!T;
    if (T) {
      const D = PARTS[T[0]], [hx, hz, hh] = this._half(D, T[4]), y0 = D.ground ? this._land(T[1], T[2]) : T[3];
      this.outline.position.set(T[1], y0 + hh / 2, T[2]); this.outline.scale.set(hx * 2 + 0.06, hh + 0.06, hz * 2 + 0.06);
    }
    // the keys
    if (keys.has('KeyR')) this.do('turn');
    if (keys.has('KeyF')) this.do('look');
    if (keys.has('KeyE')) this.do('move');
    if (keys.has('KeyQ')) this.do('same');
    if (keys.has('KeyZ')) this.do('undo');
    if (keys.has('Delete') || keys.has('KeyX') || I.pressed('ads')) this.do('del');
    Object.keys(TABS).forEach((t, i) => { if (keys.has('Digit' + (i + 1))) this.openTab(t); });
    const w = I.wheel();
    if (w) { const L = Object.keys(PARTS).filter((q) => PARTS[q].tab === this.tab); this.select(L[(L.indexOf(this.kind) + (w > 0 ? 1 : L.length - 1)) % L.length]); }
    if (keys.has('Tab')) { if (I.locked) I.exitLock(); else I.requestLock(); }
    if (keys.has('Escape') && I.locked) I.exitLock();
    // place it; held down, it goes on placing along the way you look
    const fire = I.pressed('fire');
    if (fire) this.place();
    else if ((I.down('fire') || H.place) && this.at && !this.at.why && !this.moving && PARTS[this.kind].size && `${this.at.x} ${this.at.y} ${this.at.z}` !== this.lastPut) this.place();
    const free = !I.touchMode && !I.locked && !I.lockFailed && !I.padOn;
    if (I.padOn !== this.padHelp) {
      const k = $('bl-keys');
      this.keyHelp ??= k.innerHTML;
      k.innerHTML = (this.padHelp = I.padOn) ? '<b>RT</b> PLACE<b>LT</b> DELETE<b>X</b> TURN<b>R3</b> LOOK<b>RB</b> MOVE<b>LB</b> UNDO<b>A B</b> UP DOWN<b>L3</b> FAST<b>Y</b> NEXT PART<b>◄ ►</b> PARTS<b>START</b> PLAY IT<b>BACK</b> DONE' : this.keyHelp;
    }
    if (free !== this.free) { this.free = free; $('bl-free').hidden = !free; }
  }

  // the next picture on a button
  _icon() {
    const k = this.icons.shift();
    if (!k) return;
    const cv = document.querySelector(`#bl-parts [data-kind="${k}"] canvas`);
    if (cv) drawIcon(cv, shapesOf(this.game.world, k, 0, this.look(k)));
  }
}
