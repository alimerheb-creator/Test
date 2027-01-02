// What stands in the rooms of houses: shops with full shelves, diners, waiting rooms, offices, homes and stores. Every
// house is furnished from a random stream of its own, the same on every device (the big things stop people and bullets).
// The models and their one picture are in roomart.js (made by tools/rooms). All that's on a storey is one mesh, made when
// you come near and thrown away when you leave; close up it has the finer models.
import * as THREE from 'three';
import { mulberry32 } from './util.js';
import { ROOM_ART } from './roomart.js';
import { roomMaterial, photoTex } from './textures.js';

const P = 2.5, H = 3.2, TH = 0.3, CEIL = H - 0.25, IDX = ROOM_ART.index;
// how near a house has to be for its rooms to be furnished (LOW, MEDIUM, HIGH and up), and for the finer models
const RANGE = [22, 32, 46], FINE = [0, 7, 14];
const HARD = { cooler: 1, vending: 1, fridge: 1, stove: 1, lockers: 1, cabinet: 1, desk: 1, toolchest: 1, rack: 1, bin: 1 };
// kinds of surface: rough, metal (see tools/rooms/own.py: dull, polished, metal, gives light, glass)
const KIND = [[230, 0], [110, 0], [95, 170], [150, 0], [20, 0]];
const COLD = [0.86, 0.95, 1], WARM = [1, 0.83, 0.62];

// ---------------------------------------------------------------- which things go where
// for a bare wall (tall) and under a window (low); then what hangs on the walls
const THEMES = {
  shop: { tall: ['wallshelf', 'wallshelf', 'cooler', 'wallshelf', 'cooler', 'vending'], low: ['crate+', 'pallet', 'trash', 'crate+'], art: ['poster1', 'poster2', 'poster5'], lamp: 'panel', window: '' },
  diner: { tall: ['unit', 'cooler', 'fridge', 'vending', 'unit2'], low: ['booths'], art: ['poster1', 'poster2', 'clock', 'poster5'], lamp: 'factorylamp', window: 'blind' },
  waiting: { tall: ['bench', 'vending', 'bench', 'shelf'], low: ['bench', 'plant', 'bench'], art: ['poster4', 'screen0', 'poster3', 'board', 'clock', 'screen1'], lamp: 'panel', window: 'blind' },
  office: { tall: ['cabinet', 'shelf', 'cabinet', 'lockers', 'rack'], low: ['radiator', 'plant', 'cabinet', 'armchair'], art: ['board', 'clock', 'poster4', 'picture1', 'poster3'], lamp: 'panel', window: 'blind' },
  home: { tall: ['shelf', 'dresser', 'wardrobe', 'tvs', 'dresser'], low: ['sofa', 'armchair', 'sofa2', 'radiator', 'plant'], art: ['picture0', 'picture1', 'clock', 'picture0'], lamp: 'lamp', window: 'curtain' },
  bedroom: { tall: ['bed', 'wardrobe', 'dresser', 'bed', 'shelf'], low: ['daybed', 'radiator', 'nightstand', 'armchair', 'box'], art: ['picture0', 'picture1', 'picture0'], lamp: 'lamp', window: 'curtain' },
  store: { tall: ['rack', 'pallet', 'lockers', 'rack', 'toolchest', 'wallshelf'], low: ['carton+', 'box', 'crate+', 'bin', 'pallet'], art: ['poster3', 'extinguisher^'], lamp: 'strip', window: '' },
};
// things on top of others: [what, along, up, out, turned]
const ON = { shelf: [['books', 0, 1.03, 0.16, 0], ['books', 0.05, 0.69, 0.16, 0], ['books', -0.04, 1.37, 0.16, 0]], cabinet: [['carton', 0, 1.32, 0.34, 0.2]], rack: [['carton', -0.28, 1.28, 0.25, 0.1], ['crate', 0.25, 0.86, 0.25, 0], ['carton', 0.3, 1.7, 0.25, -0.1], ['box', -0.05, 0.43, 0.25, 0]], dresser: [['tv', 0.1, 1.18, 0.33, -0.15]], tvstand: [['tv', 0, 0.5, 0.24, 0]], counter: [['register', 0.2, 1, 0.3, Math.PI]], reception: [['pc', 0.3, 0.74, 0.2, Math.PI]] };
const STACK = { 'crate+': ['crate', 0.24, 0.55], 'carton+': ['carton', 0.33, 0.45] };
const HANG = new Set(['poster1', 'poster2', 'poster3', 'poster4', 'poster5', 'picture0', 'picture1', 'board', 'clock', 'screen0', 'screen1', 'menu', 'ring']);

export function furnish(B, bld, faces, S) {
  const s = mulberry32(S.seed), any = (l) => l[Math.floor(s() * l.length)], { x0, z0, x1, z1, nx, nz, floors, base } = bld;
  const items = bld.items = [], area = nx * nz, k = s(), cold = S.lamp[2] < 0, slabs = {};
  for (const p of bld.panels) if (p.type === 'slab') slabs[`${p.floor}:${p.key}`] = p;
  const ground = area < 7 ? (k < 0.6 ? 'home' : 'store') : k < 0.2 ? 'shop' : k < 0.34 ? 'diner' : k < 0.45 ? 'waiting' : k < 0.58 ? 'office' : k < 0.88 ? 'home' : 'store';
  bld.use = ground;
  const over = ground === 'office' || ground === 'waiting' ? 'office' : 'bedroom';
  const cell = (f, x, z) => slabs[`${f}:${Math.min(nx - 1, Math.max(0, Math.floor((x - x0) / P)))}:${Math.min(nz - 1, Math.max(0, Math.floor((z - z0) / P)))}`];
  for (let f = 0; f < floors; f++) {
    const y = base + f * H + (f ? 0 : 0.012), T = THEMES[f ? (over === 'bedroom' && floors > 2 && f === 1 && s() < 0.5 ? 'home' : over) : ground], name = f ? over : ground;
    const X0 = x0 + TH, X1 = x1 - TH, Z0 = z0 + TH, Z1 = z1 - TH, taken = [];
    // kept free: where the stairs start, run and come out
    if (S.stairs) {
      const r = f % 2, lane = (a, b, c, d) => taken.push([a, b, c, d, 1]);
      if (f < floors) { lane(x0, z0 + r * P - 0.1, x0 + 2 * P + 0.2, z0 + r * P + P + 0.1); lane(x0, z0 + (1 - r) * P, x0 + 1.5, z0 + (1 - r) * P + P + 0.3); }
      if (f) lane(x0, z0 + (1 - r) * P - 0.2, x0 + 2 * P + 1.4, z0 + (1 - r) * P + P + 0.2);
    }
    const free = (q, g) => q[0] > X0 - 0.01 && q[2] < X1 + 0.01 && q[1] > Z0 - 0.01 && q[3] < Z1 + 0.01 && !taken.some((o) => { const m = o[4] ? 0 : g; return q[0] - m < o[2] && q[2] + m > o[0] && q[1] - m < o[3] && q[3] + m > o[1]; });
    // the ground a thing covers, turned by yaw (quarter turns): x0, z0, x1, z1
    const rect = (n, x, z, yaw) => {
      const b = IDX[n], c = Math.round(Math.cos(yaw)), d = Math.round(Math.sin(yaw)), ax = b[4] * c + b[6] * d, bx = b[7] * c + b[9] * d, az = b[6] * c - b[4] * d, bz = b[9] * c - b[7] * d;
      return [x + Math.min(ax, bx), z + Math.min(az, bz), x + Math.max(ax, bx), z + Math.max(az, bz)];
    };
    const add = (n, x, h, z, yaw, on, p = null) => { const it = { n, x, y: y + h, z, yaw, f, on, p }; items.push(it); return it; };
    // a big one: it stops people and bullets, and breaks; what stands on it goes with it
    const big = (n, x, z, yaw, on, q = rect(n, x, z, yaw), flat = false) => {
      const b = IDX[n], under = f ? cell(f, x, z) : null, hi = Math.min(b[8], 2.3);
      let p = null;
      if (!flat && hi > 0.3) {
        p = B._panel(bld, 'furn', f, `f${f}:${items.length}`, HARD[n] ? 70 : 45); p.cx = (q[0] + q[2]) / 2; p.cy = y + hi / 2; p.cz = (q[1] + q[3]) / 2;
        B._piece(q[0], y, q[1], q[2], y + hi, q[3], 0, p, HARD[n] ? 'metal' : 'wood', true, 'none');
        for (const w of [on, under]) if (w) (w.holds ||= []).push(p);
      }
      const it = add(n, x, 0, z, yaw, on || under, p); it.rect = q;
      if (!flat) taken.push([...q, 0]);
      const cs = Math.cos(yaw), sn = Math.sin(yaw);
      for (const [m, u, h, o, t] of ON[n] || []) if (s() < 0.8) add(m, x + u * cs + o * sn, h, z - u * sn + o * cs, yaw + t, it.on, p);
      return it;
    };
    const put = (n, x, z, yaw, g, on, flat) => { const q = rect(n, x, z, yaw); return free(q, g) ? big(n, x, z, yaw, on, q, flat) : null; };
    const mine = faces.filter((F) => F.f === f && F.kind !== 'parapet');
    for (const F of mine) {
      // standing at this wall: u along it, o out from it
      const d = F.side % 2 ? -1 : 1, c = F.side % 2 ? F.c0 : F.c0 + TH;
      F.yaw = F.axis === 'x' ? (d > 0 ? 0 : Math.PI) : d > 0 ? Math.PI / 2 : -Math.PI / 2;
      F.at = (u, o) => (F.axis === 'x' ? [u, c + d * o] : [c + d * o, u]); F.m = (F.a0 + F.a1) / 2; F.lo = Math.max(F.a0, F.axis === 'x' ? X0 : Z0); F.hi = Math.min(F.a1, F.axis === 'x' ? X1 : Z1); F.L = F.hi - F.lo;
      if (F.kind === 'door') {
        const [ax, az] = F.at(F.m - 0.85, 0), [bx, bz] = F.at(F.m + 0.85, 1.7); taken.push([Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), 1]);
        // its leaf stands open against the wall
        const way = F.axis === 'x' ? d : -d, [hx, hz] = F.at(F.m + 0.63 * way, 0.02), n = `door${Math.floor(s() * 3)}`, q = rect(n, hx, hz, F.yaw); if (free(q, 0)) { add(n, hx, 0, hz, F.yaw, F.panel); taken.push([...q, 1]); }
      }
    }
    const wall = (F, n, u, g = 0.04) => {
      if (STACK[n]) {
        const [m, h, w] = STACK[n]; let got = null;
        for (let j = 0; j < 3; j++) { const t = put(m, ...F.at(u + (j - 1) * (w + 0.06), 0.3), F.yaw, 0.03, F.panel); if (t) { got = t; for (let q = 1; q < 3 && s() < 0.6; q++) add(m, t.x, h * q, t.z, F.yaw + (s() - 0.5) * 0.3, t.on, t.p); } }
        return got;
      }
      if (n === 'tvs') {
        const t = put('tvstand', ...F.at(u, 0.02), F.yaw, g, F.panel); if (!t) return null;
        if (put('rug' + Math.floor(s() * 3), ...F.at(u, 1.75), F.yaw, 0, null, true)) put('sofa', ...F.at(u, 3.4), F.yaw + Math.PI, 0.25);
        return t;
      }
      if (n === 'booths') {
        const q = [...F.at(u - 1.06, 0.02), ...F.at(u + 1.06, 1.3)], r = [Math.min(q[0], q[2]), Math.min(q[1], q[3]), Math.max(q[0], q[2]), Math.max(q[1], q[3])];
        if (!free(r, 0.05)) return null;
        const e = F.axis === 'x' ? Math.PI / 2 : 0, t = big('dtable', ...F.at(u, 0.64), F.yaw + Math.PI / 2, F.panel); big('booth', ...F.at(u - 1.05, 0.66), e, F.panel); big('booth', ...F.at(u + 1.05, 0.66), e + Math.PI, F.panel); return t;
      }
      const b = IDX[n], back = b[6] < -0.15 ? -b[6] + 0.04 : 0.02; return put(n, ...F.at(u, back), F.yaw, g, F.panel);
    };
    // round the walls in a shuffled order; the first bare stretch gets the room's main thing
    const order = mine.filter((F) => F.kind !== 'door').map((F) => [s(), F]).sort((a, b) => a[0] - b[0]).map((a) => a[1]); let ti = Math.floor(s() * T.tall.length), li = Math.floor(s() * T.low.length);
    if (name === 'home') {
      // the kitchen: along the longest bare stretch of a wall
      let best = null;
      for (const F of mine) if (F.kind === 'solid') { const G = mine.find((q) => q.side === F.side && q.i === F.i + 1 && q.kind === 'solid'), v = (G ? 2 : 1) + s() * 0.5; if (!best || v > best[0]) best = [v, F, G]; }
      if (best) { const e = best[2] ? best[1].a1 : best[1].m; let u = e - (best[2] ? 1.82 : 1.22); for (const [n, w] of best[2] ? [['unit', 1.2], ['stove', 0.54], ['unit2', 1.2], ['fridge', 0.68]] : [['unit', 1.2], ['stove', 0.54], ['fridge', 0.68]]) { wall(best[2] && u + w / 2 > e ? best[2] : best[1], n, u + w / 2, 0.005); u += w + 0.01; } }
    }
    if (name === 'diner') {
      // the bar with its stools, the menu over it
      const F = mine.filter((q) => q.kind === 'solid').sort((a, b) => b.L - a.L)[0];
      if (F) { const [x, z] = F.at(F.m, 0.01); add('menu', x, 2.02, z, F.yaw, F.panel); wall(F, 'unit', F.m - 0.62); wall(F, 'unit2', F.m + 0.6, 0.005); for (const u of [-0.62, 0.62]) { const b = put('bar', ...F.at(F.m + u, 1.75), F.yaw, 0.005); if (b) for (const v of [-0.32, 0.32]) put('stool', ...F.at(F.m + u + v, 2.75), F.yaw, 0.02); } }
    }
    for (const F of order) {
      const win = F.kind === 'window';
      if (win && T.window && s() < 0.75) { const [x, z] = F.at(F.m, 0); add(T.window, x, 0, z, F.yaw, F.panel); }
      let got = 0;
      if (s() < 0.88) for (let u = F.lo + 0.02, t = 0; t < 5 && u < F.hi - 0.5; t++) {
        const n = win ? T.low[li++ % T.low.length] : T.tall[ti++ % T.tall.length], w = STACK[n] ? 1.5 : n === 'tvs' ? 1.1 : n === 'booths' ? 2.12 : IDX[n][7] - IDX[n][4];
        if (u + w > F.hi + 0.02) continue;
        if (wall(F, n, u + w / 2 + (got ? 0 : Math.min(0.5, (F.L - w) * 0.3 * s())))) { got++; u += w + 0.06 + s() * 0.25; }
      }
      // what hangs on the wall, over what is low and never behind what is tall
      if (!win && s() < 0.8) {
        const n = any(T.art), u = F.m + (s() - 0.5) * 0.9, [x, z] = F.at(u, 0.005);
        if (HANG.has(n) && !items.some((i) => i.f === f && i.p && Math.abs(i.x - x) < 1 && Math.abs(i.z - z) < 1 && IDX[i.n][8] > 1.2)) add(n, x, n === 'clock' ? 2.15 : n[0] === 's' ? 1.95 : n === 'board' ? 1.15 : 1.4, z, F.yaw, F.panel);
        else if (n === 'extinguisher^') wall(F, 'extinguisher', u);
      }
    }
    // the middle: rows with lanes between them wide enough to run through
    const cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2, W = X1 - X0, D = Z1 - Z0, along = W >= D, room = Math.min(W, D), yaw = along ? 0 : Math.PI / 2, grid = (stepU, stepV, mar, fn) => {
      const A = (along ? W : D) / 2 - mar, C = (along ? D : W) / 2 - mar, nu = Math.max(0, Math.floor((2 * A) / stepU)), nv = Math.max(0, Math.floor((2 * C) / stepV));
      for (let i = 0; i <= nv; i++) for (let j = 0; j <= nu; j++) { const u = (j - nu / 2) * stepU, v = (i - nv / 2) * stepV; fn(along ? cx + u : cx + v, along ? cz + v : cz + u, i, j); }
    };
    const pair = (n, x, z, t, g, o) => { const q = put(n, x + Math.sin(t) * o, z + Math.cos(t) * o, t, g); if (q) put(n, x - Math.sin(t) * o, z - Math.cos(t) * o, t + Math.PI, 0.001); };
    if (name === 'shop') { let c = 0; grid(1.26, 2, 1.9, (x, z, i, j) => { if (!c && j === 0) c = put('counter', x, z, yaw, 0.9) ? 1 : 0; else put('gondola', x, z, yaw, j && items.some((q) => q.n === 'gondola' && Math.hypot(q.x - x, q.z - z) < 1.4) ? 0.01 : 0.9); }); }
    else if (name === 'waiting') { grid(3.2, 2.6, 2.2, (x, z) => pair('bench', x, z, yaw, 0.9, 0.02)); }
    else if (name === 'office') grid(3.2, 2.6, 1.9, (x, z) => { const t = put('desk', x, z, yaw, 0.95); if (t) { const c = Math.cos(yaw), e = Math.sin(yaw); add('pc', x + 0.3 * c, 0.79, z - 0.3 * e, yaw + Math.PI, t.on, t.p); add('ochair', x + 0.2 * c - 0.75 * e * 1, 0, z - 0.2 * e - 0.75 * c, yaw + 0.3 * (s() - 0.5), t.on, t.p); } });
    else if (name === 'store') grid(2.6, 2.6, 1.9, (x, z) => { if (s() < 0.7) put(any(['pallet', 'pallet', 'box', 'gondola']), x, z, yaw, 0.95); });
    else if (name === 'diner') grid(2.6, 2.4, 2.2, (x, z) => { const t = put('dtable', x, z, yaw, 1); if (t) for (const [u, v] of [[-0.3, 1], [0.3, -1]]) { const c = Math.cos(yaw), e = Math.sin(yaw); add('schoolchair', x + u * c + v * 0.62 * e, 0, z - u * e + v * 0.62 * c, yaw + (v > 0 ? Math.PI : 0) + (s() - 0.5) * 0.5, t.on, t.p); } });
    else {
      const tx = cx + (s() - 0.5) * 0.6, tz = cz + (s() - 0.5) * 0.6;
      if (name === 'home' && room > 5.4) { const t = put('table', tx, tz, yaw, 0.95); if (t) for (const [u, v] of [[-0.25, 1], [0.28, -1], [0.3, 1]]) { const c = Math.cos(yaw), e = Math.sin(yaw), q = 0.52 + s() * 0.25; add('chair', tx + u * c + v * q * e, 0, tz - u * e + v * q * c, yaw + (v > 0 ? Math.PI : 0) + (s() - 0.5) * 0.7, t.on, t.p); } } else put('rug' + Math.floor(s() * 3), tx, tz, yaw, 0, null, true);
    }
    // a lamp wherever the walls are lit from, but not over the stairs
    const [, , lx, lz] = S.lamp;
    if (lx) for (let x = x0 + Math.abs(lx) / 2; x < x1; x += Math.abs(lx)) for (let z = z0 + lz / 2; z < z1; z += lz) { const c = cell(f + 1, x, z); if (c) add(cold && T.lamp === 'lamp' ? 'strip' : T.lamp, x, CEIL - (f ? 0 : 0.012) - 0.004, z, along ? 0 : Math.PI / 2, c); }
  }
  bld.key = B.list.length * 8;
  bld.light = { x: x0, z: z0, lx: S.lamp[2], lz: S.lamp[3] };
}

// ---------------------------------------------------------------- drawing it
let art = null, mat = null, dark = null;
function load() {
  if (art) return art;
  const bin = atob(ROOM_ART.mesh), n = bin.length, a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = bin.charCodeAt(i);
  let at = 0; art = {};
  for (const k in IDX) {
    const e = IDX[k], lod = [];
    for (const [v, t] of [[e[0], e[1]], [e[2], e[3]]]) { lod.push({ v, t, p: new Int16Array(a.buffer, at, v * 8), b: new Uint8Array(a.buffer, at, v * 16), u: new Uint16Array(a.buffer, at, v * 8), n: new Int8Array(a.buffer, at, v * 16), i: new Uint16Array(a.buffer, at + v * 16, t * 3) }); at += v * 16 + Math.ceil((t * 6) / 4) * 4; }
    art[k] = lod;
  }
  return art;
}

export class Rooms {
  constructor(B) { this.B = B; this.units = new Map(); }

  // what has gone since (see Buildings.destroyPanel)
  changed(b) { for (const u of this.units.values()) if (u.b === b) u.stale = true; }

  sync(at) {
    const B = this.B, q = B.detail, R = RANGE[q], todo = []; if (!at) return;
    const live = this.units; for (const u of live.values()) u.near = false;
    for (const b of B.list) {
      if (!b.items || b.collapsed) continue;
      const dh = Math.hypot(Math.max(Math.abs(at.x - b.cx) - (b.x1 - b.x0) / 2, 0), Math.max(Math.abs(at.z - b.cz) - (b.z1 - b.z0) / 2, 0)); if (dh > R + 4) continue;
      for (let f = 0; f < b.floors; f++) {
        const key = b.key, u = live.get(key + f), dy = at.y - (b.base + f * H), off = Math.max(-dy, dy - H, 0), d = Math.hypot(dh, off * 1.5), fine = d < FINE[q] + (u && u.fine ? 2 : 0);
        if (d > R + (u ? 4 : 0)) continue;
        if (u) { u.near = true; if (u.stale || u.fine !== fine) todo.push([d, key + f, b, f, fine]); } else todo.push([d, key + f, b, f, fine]);
      }
    }
    for (const [k, u] of live) if (!u.near) { this._drop(u); live.delete(k); }
    if (!todo.length) return;
    todo.sort((a, c) => a[0] - c[0]);
    // (one storey a frame: nobody feels it)
    const [, k, b, f, fine] = todo[0], was = live.get(k); if (was) this._drop(was);
    live.set(k, this._make(b, f, fine));
  }

  _drop(u) { for (const m of u.meshes) { m.removeFromParent(); m.geometry.dispose(); } }

  _make(b, f, fine) {
    const A = load(), L = b.light, q = this.B.detail, tint = L.lx < 0 ? COLD : WARM, sx = Math.abs(L.lx), list = b.items.filter((i) => i.f === f && !(i.on && !i.on.alive) && !(i.p && !i.p.alive)), g = fine ? 0 : 1, y0 = b.base + f * H;
    let nv = 0, ni = 0; for (const i of list) { const m = A[i.n][g]; nv += m.v; ni += m.t * 3; }
    const u = { b, fine, meshes: [], near: true, stale: false }; if (!ni) return u;
    const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), uv = new Uint16Array(nv * 2), lit = new Uint8Array(nv * 4), srf = new Uint8Array(nv * 4), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let v = 0, j = 0;
    for (const o of list) {
      const m = A[o.n][g], c = Math.cos(o.yaw), s = Math.sin(o.yaw), K = 1 / 4096, hung = o.y - y0 > 2.5;
      for (let i = 0; i < m.v; i++) {
        const h = i * 8, e = i * 16, w = v + i, x = m.p[h] * K, z = m.p[h + 2] * K, nx = m.n[e + 12], ny = m.n[e + 13], nz = m.n[e + 14], k = m.b[e + 6];
        const X = o.x + x * c + z * s, Y = o.y + m.p[h + 1] * K, Z = o.z - x * s + z * c, NX = nx * c + nz * s, NZ = -nx * s + nz * c;
        pos[w * 3] = X - b.cx; pos[w * 3 + 1] = Y - y0; pos[w * 3 + 2] = Z - b.cz; nor[w * 4] = NX; nor[w * 4 + 1] = ny; nor[w * 4 + 2] = NZ; uv[w * 2] = m.u[h + 4]; uv[w * 2 + 1] = m.u[h + 5];
        const ao = m.b[e + 7] / 255; let l = 0;
        if (sx) {
          if (k === 3) l = 1;
          else {
            // the light of the nearest lamp, as on the walls (houseMaterial)
            const dx = sx / 2 - (((X - L.x) % sx) + sx) % sx, dz = L.lz / 2 - (((Z - L.z) % L.lz) + L.lz) % L.lz, dy = 2.45 - (Y - y0), d2 = dx * dx + dy * dy + dz * dz;
            l = ((hung ? 0.3 : 0.2 + (1.5 * Math.max((dx * NX + dy * ny + dz * NZ) / 127 / Math.sqrt(d2 + 0.01), 0)) / (0.5 + d2)) * ao) / 1.6;
            l = Math.max(l, 0.005);
          }
        }
        const t = Math.min(1, l) * 255; lit[w * 4] = t * (k === 3 ? 1 : tint[0]); lit[w * 4 + 1] = t * (k === 3 ? 1 : tint[1]); lit[w * 4 + 2] = t * (k === 3 ? 1 : tint[2]); lit[w * 4 + 3] = ao * 255; srf[w * 4] = KIND[k][0]; srf[w * 4 + 1] = KIND[k][1];
      }
      for (let i = 0, I = m.i, n = m.t * 3; i < n; i++) idx[j + i] = I[i] + v;
      v += m.v; j += m.t * 3;
    }
    const geo = new THREE.BufferGeometry(), put = (n, a, s, norm) => geo.setAttribute(n, new THREE.BufferAttribute(a, s, norm));
    put('position', pos, 3, false); put('normal', nor, 4, true); put('uv', uv, 2, true); put('aLit', lit, 4, true); put('aSrf', srf, 4, true); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const ball = geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H / 2, 0), Math.hypot(b.x1 - b.x0, b.z1 - b.z0, H) / 2 + 0.5); mat ||= roomMaterial(photoTex('rooms'));
    const mesh = (g2, m) => { const o = new THREE.Mesh(g2, m); o.position.set(b.cx, y0, b.cz); o.receiveShadow = m === mat; o.matrixAutoUpdate = false; o.updateMatrix(); this.B.game.scene.add(o); u.meshes.push(o); return o; };
    mesh(geo, mat);
    // the soft dark each thing leaves on the floor round its foot
    const R = q ? list.filter((i) => i.rect) : []; if (R.length) {
      const P2 = new Float32Array(R.length * 24), C = new Uint8Array(R.length * 32), I = new Uint16Array(R.length * 30), E = 0.2;
      R.forEach((o, n) => {
        const r = o.rect, v0 = n * 8, y = o.n[0] === 'r' && o.n[1] === 'u' ? 0.002 : 0.014, a = o.n.startsWith('rug') ? 70 : 165;
        for (let i = 0; i < 8; i++) { const e = i < 4 ? -0.05 : E, c = i % 4, X = c === 0 || c === 3 ? r[0] - e : r[2] + e, Z = c < 2 ? r[1] - e : r[3] + e; P2.set([X - b.cx, y, Z - b.cz], (v0 + i) * 3); C[(v0 + i) * 4 + 3] = i < 4 ? a : 0; }
        const t = [0, 2, 1, 0, 3, 2]; for (let i = 0; i < 4; i++) { const k = (i + 1) % 4; t.push(i, k, 4 + i, k, 4 + k, 4 + i); } for (let i = 0; i < 30; i++) I[n * 30 + i] = v0 + t[i];
      });
      const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(P2, 3)); g2.setAttribute('color', new THREE.BufferAttribute(C, 4, true)); g2.setIndex(new THREE.BufferAttribute(I, 1)); g2.boundingSphere = ball;
      dark ||= new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }); mesh(g2, dark).renderOrder = -1;
    }
    return u;
  }

  dispose() { for (const u of this.units.values()) this._drop(u); this.units.clear(); }
}
