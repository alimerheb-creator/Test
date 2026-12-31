// The unarmed cars' shapes (cars.js drives them), the cargo plane that brings them and its parachute. Every car is
// one painted mesh, its glass and its wheels: three draw calls. Metres, the front to -z, the ground at 0.
import * as THREE from 'three';

const _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);
const RUBBER = 0x1b1a19, DARK = 0x16171a, STEEL = 0x565a5c, LAMP = 0xf3eedb, AMBER = 0xd07a1c, RED = 0x9c1f18, SEAT = 0x3a372f, CANVAS = 0x6d6a4c;

export class Kit {
  constructor() { this.pos = []; this.nor = []; this.col = []; }
  // geo's triangles in one colour; warp moves each point (for sides that lean in)
  add(geo, color, m = null, warp = null) {
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal, start = this.pos.length;
    _c.set(color);
    const nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null;
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i); _n.fromBufferAttribute(N, i);
      if (m) { _v.applyMatrix4(m); _n.applyMatrix3(nm).normalize(); }
      if (warp) warp(_v);
      this.pos.push(_v.x, _v.y, _v.z); this.nor.push(_n.x, _n.y, _n.z); this.col.push(_c.r, _c.g, _c.b);
    }
    if (warp) this._flat(start);
    g.dispose(); if (g !== geo) geo.dispose();
    return this;
  }
  _flat(from) {
    const p = this.pos, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = from; i < p.length; i += 9) {
      a.set(p[i], p[i + 1], p[i + 2]); b.set(p[i + 3], p[i + 4], p[i + 5]); c.set(p[i + 6], p[i + 7], p[i + 8]);
      b.sub(a); c.sub(a); b.cross(c).normalize();
      for (let k = 0; k < 9; k += 3) { this.nor[i + k] = b.x; this.nor[i + k + 1] = b.y; this.nor[i + k + 2] = b.z; }
    }
  }
  box(x, y, z, sx, sy, sz, color, rx = 0, ry = 0, rz = 0) {
    _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _one);
    return this.add(new THREE.BoxGeometry(sx, sy, sz), color, _m.clone());
  }
  // the same thing on both sides
  both(fn) { fn(-1); fn(1); return this; }
  // a side view [[z, y], ...] drawn out from x0 to x1, its edges bevelled
  slab(pts, x0, x1, color, b = 0.025, warp = null) {
    const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: x1 - x0 - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 4 });
    g.deleteAttribute('uv');
    return this.add(g, color, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(x0 + b, 0, 0), warp);
  }
  // a round bar from a to b
  bar(a, b, r, color, n = 6) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), l = d.length();
    _m.compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), _one);
    return this.add(new THREE.CylinderGeometry(r, r, l, n, 1), color, _m.clone());
  }
  bars(list, r, color, n) { for (const [a, b] of list) this.bar(a, b, r, color, n); return this; }
  disc(x, y, z, r, len, axis, color, n = 14, r2 = r) {
    const m = axis === 'x' ? new THREE.Matrix4().makeRotationZ(-Math.PI / 2) : axis === 'z' ? new THREE.Matrix4().makeRotationX(-Math.PI / 2) : new THREE.Matrix4();
    return this.add(new THREE.CylinderGeometry(r2, r, len, n, 1), color, m.setPosition(x, y, z));
  }
  // a flat pane or panel through four corners
  quad(a, b, c, d, color) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    g.computeVertexNormals();
    return this.add(g, color);
  }
  done() {
    const g = new THREE.BufferGeometry();
    for (const [k, a] of [['position', this.pos], ['normal', this.nor], ['color', this.col]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3));
    g.computeBoundingSphere();
    return g;
  }
}

// a wheel, its axle along x, the outside to +x
export function wheelGeo(r, w, rim, lugs, fine) {
  const K = new Kit(), rot = new THREE.Matrix4().makeRotationZ(-Math.PI / 2), h = w / 2;
  const prof = [[r * 0.56, -h * 0.72], [r * 0.7, -h * 0.98], [r * 0.88, -h], [r * 0.975, -h * 0.84], [r * 0.975, h * 0.84], [r * 0.88, h], [r * 0.7, h * 0.98], [r * 0.56, h * 0.72]];
  K.add(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), fine ? 24 : 14), RUBBER, rot);
  const face = [[r * 0.57, h * 0.74], [r * 0.53, h * 0.8], [r * 0.5, h * 0.5], [r * 0.3, h * 0.3], [r * 0.2, h * 0.36], [r * 0.18, h * 0.62], [0.001, h * 0.66]];
  K.add(new THREE.LatheGeometry(face.map(([a, b]) => new THREE.Vector2(a, b)), fine ? 18 : 10), rim, rot);
  K.disc(-h * 0.5, 0, 0, r * 0.56, 0.02, 'x', DARK, fine ? 14 : 8);
  if (fine) {
    for (let i = 0; i < lugs; i++) for (const s of [-1, 1]) {
      const a = ((i + (s > 0 ? 0.5 : 0)) / lugs) * Math.PI * 2;
      K.box(s * h * 0.46, Math.cos(a) * r * 0.985, Math.sin(a) * r * 0.985, h * 0.82, r * 0.07, (Math.PI * r) / lugs, 0x232120, a, 0, 0);
    }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; K.disc(h * 0.42, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36, r * 0.035, h * 0.14, 'x', STEEL, 5); }
  }
  return K.done();
}

const arch = (z, y, r, n = 7) => { const o = []; for (let i = 0; i <= n; i++) { const a = Math.PI * (0.04 + 0.92 * (i / n)); o.push([z + Math.cos(a) * r, y + Math.sin(a) * r]); } return o; };
// somewhere to sit: the seat's front edge at z, facing -z
function seat(K, x, y, z, w = 0.5, c = SEAT) { K.box(x, y, z + 0.22, w, 0.14, 0.5, c); K.box(x, y + 0.36, z + 0.5, w, 0.62, 0.12, c, 0.16); }
function wheelAndDash(K, x, y, z, w, c) {
  K.box(0, y, z, w, 0.24, 0.26, c); K.box(x, y + 0.13, z + 0.08, 0.36, 0.06, 0.14, DARK, 0.4);
  const g = new THREE.TorusGeometry(0.19, 0.016, 5, 14);
  K.add(g, DARK, new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.13, z + 0.32), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.5, 0, 0)), _one));
  K.bar([x, y + 0.02, z + 0.1], [x, y + 0.13, z + 0.32], 0.02, DARK, 5);
}
function jerrycan(K, x, y, z, c = 0x4a4f35) { K.box(x, y + 0.21, z, 0.15, 0.4, 0.32, c); K.box(x, y + 0.43, z, 0.05, 0.05, 0.2, c); K.disc(x, y + 0.44, z - 0.11, 0.03, 0.05, 'y', DARK, 6); }

function humvee(paint) {
  const K = new Kit(), G = new Kit(), dk = new THREE.Color(paint).multiplyScalar(0.72).getHex(), lt = new THREE.Color(paint).multiplyScalar(1.08).getHex();
  const F = -1.63, R = 1.67, y = 0.47, hw = 1.07;
  // the body's side, with its wheel arches, and the dark frame behind them
  K.slab([[2.26, 0.66], [2.26, 1.24], [-0.72, 1.24], [-2.2, 1.09], [-2.24, 0.7], ...arch(F, y, 0.57).reverse(), [-1.0, 0.44], [1.04, 0.44], ...arch(R, y, 0.57).reverse()], -hw, hw, paint);
  K.box(0, 0.72, 0, 1.42, 0.52, 4.3, DARK);
  K.bars([[[-1, 0.47, F], [1, 0.47, F]], [[-1, 0.47, R], [1, 0.47, R]]], 0.07, DARK, 6);
  // bonnet with its bulge and vents, grille, lamps, bumper with tow hooks
  K.slab([[-0.76, 1.245], [-0.76, 1.31], [-2.02, 1.18], [-2.08, 1.11]], -0.72, 0.72, lt, 0.02);
  K.both((s) => { for (let i = 0; i < 4; i++) K.box(s * 0.42, 1.262 - i * 0.012, -1.02 - i * 0.11, 0.34, 0.02, 0.05, DARK, -0.1); });
  K.box(0, 0.9, -2.215, 1.36, 0.32, 0.05, dk);
  for (let i = -4; i <= 4; i++) K.box(i * 0.115, 0.9, -2.246, 0.05, 0.25, 0.02, DARK);
  K.both((s) => {
    K.disc(s * 0.82, 0.92, -2.235, 0.115, 0.07, 'z', dk, 16); K.disc(s * 0.82, 0.92, -2.272, 0.092, 0.02, 'z', LAMP, 14);
    K.box(s * 0.99, 0.95, -2.235, 0.11, 0.09, 0.05, AMBER);
    K.box(s * 0.55, 0.62, -2.42, 0.07, 0.09, 0.14, STEEL); K.box(s * 0.55, 0.62, -2.5, 0.12, 0.05, 0.05, STEEL);
    K.box(s * 0.94, 0.98, 2.275, 0.14, 0.18, 0.03, RED); K.box(s * 0.94, 0.83, 2.275, 0.14, 0.08, 0.03, AMBER);
  });
  K.slab([[-2.27, 0.5], [-2.42, 0.53], [-2.42, 0.72], [-2.27, 0.74]], -1.02, 1.02, dk, 0.02);
  K.slab([[2.26, 0.5], [2.4, 0.52], [2.4, 0.66], [2.26, 0.68]], -1.0, 1.0, dk, 0.02);
  // doors: their seams, the pressed cross, handles, hinges and the steps under them
  K.both((s) => {
    const x = s * (hw + 0.004);
    for (const z of [-0.62, 0.27, 1.12]) K.box(x, 0.84, z, 0.012, 0.74, 0.018, DARK);
    for (const [z0, z1] of [[-0.56, 0.21], [0.33, 1.06]]) {
      K.bar([x, 0.6, z0 + 0.08], [x, 1.12, z1 - 0.08], 0.02, dk, 4); K.bar([x, 1.12, z0 + 0.08], [x, 0.6, z1 - 0.08], 0.02, dk, 4);
      K.box(x + s * 0.014, 1.17, z1 - 0.1, 0.03, 0.035, 0.14, DARK); K.box(x, 0.68, z0 + 0.02, 0.03, 0.08, 0.05, STEEL); K.box(x, 1.05, z0 + 0.02, 0.03, 0.08, 0.05, STEEL);
    }
    K.box(s * 1.1, 0.42, 0.24, 0.16, 0.04, 1.9, dk);
    // the flat flares over the wheels
    for (const z of [F, R]) K.slab([...arch(z, y, 0.6, 6), ...arch(z, y, 0.55, 6).reverse()], s > 0 ? hw - 0.02 : -hw - 0.1, s > 0 ? hw + 0.1 : -hw + 0.02, dk, 0);
    // mirrors
    K.bar([s * 1.03, 1.3, -0.66], [s * 1.27, 1.44, -0.72], 0.014, DARK, 5); K.box(s * 1.3, 1.46, -0.72, 0.17, 0.25, 0.05, dk); K.box(s * 1.3, 1.46, -0.692, 0.14, 0.21, 0.01, 0x9fb0b8);
  });
  // the cabin: posts leaning in, roof with ribs, the sloped back
  const X = 1.02, T = 0.93, top = 1.86;
  K.both((s) => {
    const post = (z0, z1, w) => K.slab([[z0 - w / 2, 1.22], [z0 + w / 2, 1.22], [z1 + w / 2, top - 0.05], [z1 - w / 2, top - 0.05]], s > 0 ? X - 0.05 : -X, s > 0 ? X : -X + 0.05, paint, 0.008, (p) => { p.x -= s * (X - T) * Math.max(0, (p.y - 1.22) / (top - 1.27)); });
    post(-0.7, -0.44, 0.08); post(0.26, 0.26, 0.09); post(1.12, 1.08, 0.09);
    G.quad([s * X * 0.99, 1.25, -0.64], [s * X * 0.99, 1.25, 0.22], [s * T * 0.99, 1.8, 0.22], [s * T * 0.99, 1.8, -0.4], DARK);
    G.quad([s * X * 0.99, 1.25, 0.3], [s * X * 0.99, 1.25, 1.08], [s * T * 0.99, 1.8, 1.04], [s * T * 0.99, 1.8, 0.3], DARK);
    // the sloped back's sides, closed
    K.quad([s * X, 1.23, 1.15], [s * X, 1.23, 2.2], [s * T, 1.8, 1.12], [s * T, 1.8, 1.12], paint);
    K.quad([s * T, 1.8, 1.12], [s * T, 1.8, 1.12], [s * X, 1.23, 2.2], [s * X, 1.23, 1.15], paint);
  });
  K.slab([[-0.5, top - 0.07], [-0.44, top], [1.12, top], [1.16, top - 0.07]], -T - 0.02, T + 0.02, paint, 0.02);
  for (const z of [-0.2, 0.14, 0.48, 0.82]) K.box(0, top + 0.006, z, 1.6, 0.02, 0.05, dk);
  K.slab([[1.12, top - 0.05], [1.16, top - 0.02], [2.24, 1.28], [2.24, 1.22], [2.18, 1.2]], -T - 0.05, T + 0.05, paint, 0.015);
  K.box(0, 1.56, 1.7, 1.3, 0.02, 0.7, dk, 0.487);
  // the windscreen in two panes with a post, wipers
  K.box(0, 1.52, -0.58, 0.07, 0.6, 0.05, paint, 0.44); K.box(0, 1.255, -0.71, 1.98, 0.05, 0.08, paint); K.box(0, 1.8, -0.46, 1.86, 0.05, 0.08, paint);
  K.both((s) => { G.quad([s * 0.04, 1.27, -0.705], [s * 0.97, 1.27, -0.705], [s * 0.9, 1.79, -0.46], [s * 0.04, 1.79, -0.46], DARK); K.bar([s * 0.5, 1.29, -0.73], [s * 0.2, 1.52, -0.61], 0.009, DARK, 4); });
  // inside
  K.box(0, 0.98, 0.2, 0.6, 0.36, 2.0, 0x2c2b26); seat(K, -0.62, 0.86, -0.3); seat(K, 0.62, 0.86, -0.3); seat(K, -0.62, 0.86, 0.5); seat(K, 0.62, 0.86, 0.5);
  wheelAndDash(K, -0.62, 1.12, -0.62, 1.9, 0x2a2a26);
  // what it carries: spare wheel, cans, aerials, the air intake
  K.disc(0.55, 0.98, 2.42, 0.4, 0.26, 'z', RUBBER, 18); K.disc(0.55, 0.98, 2.56, 0.22, 0.03, 'z', dk, 12);
  jerrycan(K, -0.62, 0.68, 2.44); jerrycan(K, -0.42, 0.68, 2.44); K.box(-0.52, 0.76, 2.5, 0.42, 0.03, 0.4, DARK);
  K.bar([0.98, 1.25, 2.12], [1.0, 3.1, 2.3], 0.009, DARK, 4); K.disc(0.98, 1.29, 2.12, 0.035, 0.1, 'y', DARK, 6);
  K.bar([1.0, 1.12, -0.95], [1.0, 1.72, -0.86], 0.05, DARK, 8); K.disc(1.0, 1.74, -0.86, 0.085, 0.09, 'y', DARK, 10);
  return { body: K, glass: G, wheels: [[-0.94, y, F], [0.94, y, F], [-0.94, y, R], [0.94, y, R]], r: 0.47, w: 0.33, rim: dk, lugs: 20, head: [-0.62, 1.6, 0.0], seat: [-0.62, 0.92, -0.05], half: [1.12, 2.35], top: 1.86 };
}

function pickup(paint) {
  const K = new Kit(), G = new Kit(), dk = new THREE.Color(paint).multiplyScalar(0.6).getHex();
  const F = -1.62, R = 1.42, y = 0.39, hw = 0.9;
  const lean = (p) => { const s = Math.sign(p.x); if (p.y > 0.98) p.x -= s * 0.16 * Math.min(1, (p.y - 0.98) / 0.7); else p.x -= s * 0.035 * Math.max(0, (0.72 - p.y) / 0.4); };
  K.slab([[0.32, 0.36], [0.32, 1.02], [-0.72, 1.04], [-1.0, 1.05], [-2.12, 0.9], [-2.3, 0.78], [-2.32, 0.44], ...arch(F, y, 0.46).reverse(), [-1.1, 0.34]], -hw, hw, paint, 0.03, lean);
  // the bed: sides, tailgate, floor
  K.both((s) => K.slab([[2.46, 0.46], [2.46, 1.0], [0.38, 1.0], [0.38, 0.38], ...arch(R, y, 0.46).reverse().filter(([z]) => z > 0.4)], s > 0 ? hw - 0.09 : -hw, s > 0 ? hw : -hw + 0.09, paint, 0.02));
  K.slab([[2.4, 0.5], [2.47, 0.5], [2.47, 1.0], [2.4, 1.0]], -0.82, 0.82, paint, 0.012); K.box(0, 0.6, 1.42, 1.66, 0.06, 2.0, dk); K.box(0, 0.79, 0.42, 1.66, 0.42, 0.05, paint);
  K.both((s) => K.box(s * 0.68, 0.74, R, 0.3, 0.26, 0.86, dk));
  K.box(0, 0.52, 0.1, 0.9, 0.24, 4.5, DARK); K.bars([[[-0.8, y, F], [0.8, y, F]], [[-0.8, y, R], [0.8, y, R]]], 0.06, DARK, 6);
  // bonnet, grille, lamps, bumpers
  K.slab([[-1.02, 1.055], [-1.02, 1.085], [-2.06, 0.945], [-2.1, 0.915]], -0.62, 0.62, paint, 0.012);
  K.box(0, 0.74, -2.315, 1.06, 0.24, 0.04, DARK); for (const h of [0.67, 0.74, 0.81]) K.box(0, h, -2.34, 1.02, 0.022, 0.02, 0x8d9396);
  K.both((s) => { K.box(s * 0.68, 0.75, -2.3, 0.27, 0.19, 0.08, LAMP); K.box(s * 0.86, 0.75, -2.25, 0.09, 0.19, 0.12, AMBER); K.box(s * 0.84, 0.82, 2.475, 0.12, 0.3, 0.03, RED); });
  K.slab([[-2.3, 0.36], [-2.44, 0.4], [-2.44, 0.58], [-2.3, 0.62]], -0.88, 0.88, 0x2a2b2c, 0.02); K.slab([[2.48, 0.4], [2.62, 0.42], [2.62, 0.56], [2.48, 0.58]], -0.84, 0.84, 0x2a2b2c, 0.02);
  // a bar in front of the grille
  K.bars([[[-0.5, 0.5, -2.5], [-0.5, 0.98, -2.44]], [[0.5, 0.5, -2.5], [0.5, 0.98, -2.44]], [[-0.5, 0.98, -2.44], [0.5, 0.98, -2.44]], [[-0.5, 0.74, -2.48], [0.5, 0.74, -2.48]]], 0.028, 0x1c1d1e, 7);
  // cabin
  const X = 0.88, T = 0.72, top = 1.72;
  const warp = (s) => (p) => { p.x -= s * (X - T) * Math.max(0, (p.y - 1.02) / 0.68); };
  K.both((s) => {
    const post = (z0, z1, w) => K.slab([[z0 - w / 2, 1.0], [z0 + w / 2, 1.0], [z1 + w / 2, top - 0.03], [z1 - w / 2, top - 0.03]], s > 0 ? X - 0.05 : -X, s > 0 ? X : -X + 0.05, paint, 0.008, warp(s));
    post(-0.98, -0.42, 0.07); post(0.27, 0.2, 0.12);
    G.quad([s * X * 0.985, 1.04, -0.9], [s * X * 0.985, 1.04, 0.2], [s * T * 0.99, 1.67, 0.13], [s * T * 0.99, 1.67, -0.36], DARK);
    K.box(s * 0.902, 0.72, -0.76, 0.01, 0.6, 0.014, DARK); K.box(s * 0.902, 0.72, 0.24, 0.01, 0.6, 0.014, DARK); K.box(s * 0.915, 0.93, 0.12, 0.025, 0.03, 0.14, DARK);
    K.box(s * 0.99, 1.1, -0.78, 0.18, 0.14, 0.08, 0x202122); K.box(s * 0.99, 1.1, -0.738, 0.15, 0.11, 0.01, 0x9fb0b8);
  });
  K.slab([[-0.47, top - 0.05], [-0.38, top], [0.2, top], [0.26, top - 0.05]], -T - 0.02, T + 0.02, paint, 0.02);
  G.quad([-0.82, 1.05, -0.97], [0.82, 1.05, -0.97], [0.68, 1.69, -0.42], [-0.68, 1.69, -0.42], DARK); G.quad([-0.76, 1.08, 0.31], [0.76, 1.08, 0.31], [0.66, 1.66, 0.25], [-0.66, 1.66, 0.25], DARK);
  K.box(0, 1.03, -0.99, 1.7, 0.04, 0.07, DARK);
  seat(K, -0.42, 0.72, -0.42, 0.46); seat(K, 0.42, 0.72, -0.42, 0.46); wheelAndDash(K, -0.42, 0.94, -0.84, 1.62, 0x232325);
  // the load: roll bar with lamps, spare wheel, crate and cans under a strap
  K.bars([[[-0.74, 0.98, 0.52], [-0.66, 1.78, 0.5]], [[0.74, 0.98, 0.52], [0.66, 1.78, 0.5]], [[-0.66, 1.78, 0.5], [0.66, 1.78, 0.5]], [[-0.66, 1.76, 0.5], [-0.74, 0.98, 1.2]], [[0.66, 1.76, 0.5], [0.74, 0.98, 1.2]]], 0.035, 0x1c1d1e, 7);
  for (const x of [-0.42, -0.14, 0.14, 0.42]) { K.disc(x, 1.88, 0.5, 0.075, 0.07, 'z', DARK, 10); K.disc(x, 1.88, 0.462, 0.062, 0.01, 'z', LAMP, 10); }
  K.disc(-0.32, 0.76, 1.82, 0.38, 0.24, 'y', RUBBER, 16); K.disc(-0.32, 0.89, 1.82, 0.2, 0.02, 'y', STEEL, 10);
  K.box(0.34, 0.86, 0.94, 0.62, 0.46, 0.56, 0x8a7350); K.box(0.34, 1.1, 0.94, 0.66, 0.03, 0.6, 0x6d5a3c); jerrycan(K, 0.26, 0.63, 1.62); jerrycan(K, 0.46, 0.63, 1.62, 0x8c2f22);
  return { body: K, glass: G, wheels: [[-0.77, y, F], [0.77, y, F], [-0.77, y, R], [0.77, y, R]], r: 0.4, w: 0.27, rim: 0x74797b, lugs: 18, head: [-0.42, 1.44, -0.12], seat: [-0.42, 0.77, -0.17], half: [0.94, 2.5], top: 1.75 };
}

function buggy(paint) {
  const K = new Kit(), G = new Kit(), F = -1.3, R = 1.25, y = 0.42, t = 0.032;
  // the floor and nose
  K.slab([[1.0, 0.36], [1.0, 0.44], [-1.1, 0.46], [-1.75, 0.72], [-1.8, 0.62], [-1.2, 0.36]], -0.42, 0.42, paint, 0.015);
  K.slab([[-0.62, 0.72], [-0.66, 0.96], [-1.72, 0.78], [-1.76, 0.7], [-1.1, 0.52]], -0.38, 0.38, paint, 0.03);
  K.both((s) => {
    const x = s * 0.72, P = (a, b, r = t) => K.bar(a, b, r, 0x22242a, 7);
    P([s * 0.4, 0.42, -1.72], [x, 0.44, -0.75]); P([x, 0.44, -0.75], [x, 0.44, 0.85]); P([x, 0.44, 0.85], [s * 0.42, 0.62, 1.72]);
    P([s * 0.4, 0.8, -1.72], [x, 0.98, -0.62]); P([x, 0.98, -0.62], [x, 0.9, 0.85]); P([x, 0.9, 0.85], [s * 0.42, 0.98, 1.72]); P([s * 0.42, 0.62, 1.72], [s * 0.42, 0.98, 1.72]); P([s * 0.4, 0.42, -1.72], [s * 0.4, 0.8, -1.72]);
    P([x, 0.98, -0.62], [s * 0.6, 1.74, -0.05]); P([s * 0.6, 1.74, -0.05], [s * 0.6, 1.76, 0.72]); P([s * 0.6, 1.76, 0.72], [x, 0.9, 0.85]); P([s * 0.6, 1.76, 0.72], [s * 0.42, 0.98, 1.72]);
    P([x, 0.44, -0.75], [x, 0.98, -0.62]); P([x, 0.44, 0.85], [x, 0.9, 0.85]); P([x, 0.44, 0.1], [x, 0.94, 0.1], 0.024); P([x, 0.44, 0.1], [x, 0.98, -0.62], 0.024);
    // arms, springs and mudguards
    for (const z of [F, R]) { K.bar([s * 0.4, 0.44, z - 0.18], [s * 0.86, y, z], 0.026, STEEL, 5); K.bar([s * 0.4, 0.44, z + 0.18], [s * 0.86, y, z], 0.026, STEEL, 5); K.bar([s * 0.8, 0.46, z + 0.06], [s * 0.5, 0.94, z + 0.08], 0.05, 0xb9a02a, 8); K.bar([s * 0.8, 0.46, z + 0.06], [s * 0.5, 0.94, z + 0.08], 0.03, DARK, 6); }
    K.slab([...arch(F, y, 0.5, 5).slice(1, 5), ...arch(F, y, 0.47, 5).slice(1, 5).reverse()], s > 0 ? 0.84 : -1.12, s > 0 ? 1.12 : -0.84, paint, 0);
    K.disc(s * 0.27, 0.9, -1.62, 0.1, 0.1, 'z', DARK, 14); K.disc(s * 0.27, 0.9, -1.675, 0.083, 0.012, 'z', LAMP, 14);
    seat(K, s * 0.34, 0.58, -0.16, 0.46, 0x26272b); K.bar([s * 0.2, 1.2, 0.36], [s * 0.24, 0.66, 0.1], 0.02, RED, 4); K.bar([s * 0.48, 1.2, 0.36], [s * 0.44, 0.66, 0.1], 0.02, RED, 4);
    K.box(s * 0.36, 0.8, 1.76, 0.1, 0.07, 0.03, RED);
  });
  K.bars([[[-0.6, 1.74, -0.05], [0.6, 1.74, -0.05]], [[-0.6, 1.76, 0.72], [0.6, 1.76, 0.72]], [[-0.72, 0.9, 0.85], [0.6, 1.76, 0.72]], [[-0.72, 0.98, -0.62], [0.72, 0.98, -0.62]], [[-0.42, 0.98, 1.72], [0.42, 0.98, 1.72]], [[-0.4, 0.8, -1.72], [0.4, 0.8, -1.72]], [[-0.4, 0.42, -1.72], [0.4, 0.42, -1.72]]], t, 0x22242a, 7);
  K.box(0, 1.79, 0.33, 1.14, 0.015, 0.76, paint);
  for (const x of [-0.39, -0.13, 0.13, 0.39]) { K.disc(x, 1.86, -0.07, 0.085, 0.08, 'z', DARK, 12); K.disc(x, 1.86, -0.116, 0.07, 0.012, 'z', LAMP, 12); }
  wheelAndDash(K, -0.34, 0.86, -0.6, 1.3, 0x202226);
  // the engine behind the seats, its exhausts, the spare wheel above
  K.box(0, 0.7, 1.2, 0.56, 0.4, 0.62, STEEL); K.box(0, 0.94, 1.16, 0.36, 0.12, 0.4, 0x7b2a1f); K.disc(0, 1.06, 1.16, 0.15, 0.1, 'y', 0x9a9da0, 12);
  K.both((s) => { for (let i = 0; i < 3; i++) K.box(s * 0.33, 0.78, 1.0 + i * 0.18, 0.12, 0.05, 0.09, DARK); K.bar([s * 0.34, 0.74, 1.45], [s * 0.3, 1.0, 1.95], 0.045, 0x8b8f92, 8); });
  K.disc(0, 1.3, 1.25, 0.38, 0.22, 'y', RUBBER, 16); K.disc(0, 1.42, 1.25, 0.2, 0.02, 'y', STEEL, 10);
  K.bars([[[-0.86, y, F], [0.86, y, F]], [[-0.86, y, R], [0.86, y, R]]], 0.035, DARK, 5);
  return { body: K, glass: G, wheels: [[-0.96, y, F], [0.96, y, F], [-0.96, y, R], [0.96, y, R]], r: 0.43, w: 0.34, rim: 0xa9adb0, lugs: 16, head: [-0.34, 1.34, 0.1], seat: [-0.34, 0.62, 0.05], half: [1.08, 1.95], top: 1.86 };
}

function truck(paint) {
  const K = new Kit(), G = new Kit(), dk = new THREE.Color(paint).multiplyScalar(0.7).getHex();
  const F = -2.35, R1 = 1.35, R2 = 2.55, y = 0.52, hw = 1.0;
  K.box(0, 0.78, 0.5, 0.86, 0.26, 6.3, DARK); K.bars([[[-0.95, y, F], [0.95, y, F]], [[-1, y, R1], [1, y, R1]], [[-1, y, R2], [1, y, R2]]], 0.08, DARK, 6);
  // nose and mudguards
  K.slab([[-1.35, 0.82], [-1.35, 1.52], [-1.55, 1.52], [-3.08, 1.4], [-3.14, 1.32], [-3.14, 0.82]], -0.58, 0.58, paint, 0.03);
  K.box(0, 1.08, -3.165, 0.86, 0.5, 0.05, dk); for (let i = -5; i <= 5; i++) K.box(i * 0.075, 1.08, -3.195, 0.035, 0.44, 0.02, DARK);
  K.both((s) => {
    K.slab([[-1.5, 0.78], ...arch(F, y, 0.72, 7), ...arch(F, y, 0.64, 7).reverse(), [-1.56, 0.74]], s > 0 ? 0.56 : -1.16, s > 0 ? 1.16 : -0.56, paint, 0);
    K.disc(s * 0.82, 1.2, -3.0, 0.13, 0.12, 'z', dk, 14); K.disc(s * 0.82, 1.2, -3.066, 0.108, 0.012, 'z', LAMP, 14); K.box(s * 1.02, 1.22, -2.98, 0.1, 0.08, 0.06, AMBER);
    for (let i = 0; i < 5; i++) K.box(s * 0.586, 1.2, -1.75 - i * 0.2, 0.012, 0.3, 0.06, DARK);
    K.box(s * 0.98, 0.62, -1.02, 0.34, 0.05, 0.6, dk); K.disc(s * 0.8, 0.72, -0.1, 0.24, 1.0, 'z', dk, 12);
    K.box(s * 1.0, 0.95, 3.68, 0.16, 0.12, 0.04, RED);
  });
  K.slab([[-3.2, 0.68], [-3.36, 0.7], [-3.36, 0.92], [-3.2, 0.94]], -1.14, 1.14, dk, 0.02); K.both((s) => K.box(s * 0.62, 0.8, -3.42, 0.08, 0.1, 0.12, STEEL));
  // the cab
  const X = 0.98, T = 0.9, top = 2.32;
  K.slab([[-1.38, 0.72], [-1.38, 1.5], [-0.3, 1.5], [-0.3, 0.72]], -X, X, paint, 0.03);
  K.both((s) => {
    const post = (z0, z1, w) => K.slab([[z0 - w / 2, 1.48], [z0 + w / 2, 1.48], [z1 + w / 2, top - 0.04], [z1 - w / 2, top - 0.04]], s > 0 ? X - 0.05 : -X, s > 0 ? X : -X + 0.05, paint, 0.008, (p) => { p.x -= s * (X - T) * Math.max(0, (p.y - 1.48) / 0.8); });
    post(-1.33, -1.2, 0.08); post(-0.36, -0.36, 0.1);
    G.quad([s * X * 0.985, 1.52, -1.27], [s * X * 0.985, 1.52, -0.4], [s * T * 0.99, 2.27, -0.4], [s * T * 0.99, 2.27, -1.14], DARK);
    K.box(s * 0.984, 1.1, -1.24, 0.012, 0.72, 0.018, DARK); K.box(s * 0.984, 1.1, -0.4, 0.012, 0.72, 0.018, DARK); K.box(s * 1.0, 1.36, -0.52, 0.03, 0.035, 0.14, DARK);
    K.bar([s * 0.96, 1.55, -1.34], [s * 1.24, 1.8, -1.4], 0.014, DARK, 5); K.box(s * 1.26, 1.82, -1.4, 0.18, 0.36, 0.05, dk); K.box(s * 1.26, 1.82, -1.372, 0.15, 0.32, 0.01, 0x9fb0b8);
  });
  K.slab([[-1.3, top - 0.05], [-1.22, top], [-0.34, top], [-0.3, top - 0.05]], -T - 0.03, T + 0.03, paint, 0.02); K.box(0, 1.9, -0.32, 1.8, 0.8, 0.04, paint); G.quad([-0.4, 1.7, -0.345], [0.4, 1.7, -0.345], [0.4, 2.05, -0.345], [-0.4, 2.05, -0.345], DARK);
  G.quad([-0.92, 1.53, -1.35], [0.92, 1.53, -1.35], [0.85, 2.27, -1.22], [-0.85, 2.27, -1.22], DARK); K.box(0, 1.9, -1.29, 0.06, 0.78, 0.05, paint, 0.17);
  seat(K, -0.5, 1.22, -0.98, 0.5); seat(K, 0.5, 1.22, -0.98, 0.5); wheelAndDash(K, -0.5, 1.44, -1.26, 1.8, 0x24251f);
  K.bar([1.02, 0.8, -0.24], [1.02, 2.6, -0.24], 0.055, 0x4a4642, 8);
  // the bed: planks, stakes and its canvas over hoops
  K.box(0, 1.04, 1.72, 2.2, 0.1, 3.9, dk);
  K.both((s) => { for (const h of [1.2, 1.42, 1.64]) K.box(s * 1.08, h, 1.72, 0.05, 0.17, 3.86, paint); for (let i = 0; i < 6; i++) K.box(s * 1.12, 1.38, -0.1 + i * 0.73, 0.05, 0.74, 0.08, dk); });
  K.box(0, 1.42, 3.66, 2.12, 0.66, 0.05, paint); K.box(0, 1.42, -0.22, 2.12, 0.66, 0.05, paint);
  const hoop = [[-1.1, 1.7], [-1.09, 2.34], [-0.94, 2.62], [-0.55, 2.78], [0, 2.83], [0.55, 2.78], [0.94, 2.62], [1.09, 2.34], [1.1, 1.7]], n = 6;
  for (let k = 0; k < n; k++) {
    // (the cloth hangs a little between the hoops)
    const z0 = -0.2 + k * 0.645, zm = z0 + 0.32, z1 = z0 + 0.645, sag = 0.965;
    for (let i = 0; i + 1 < hoop.length; i++) {
      const [ax, ay] = hoop[i], [bx, by] = hoop[i + 1], c = i % 2 ? CANVAS : 0x747050, my = (v) => 1.7 + (v - 1.7) * sag;
      K.quad([bx, by, z0], [ax, ay, z0], [ax * 0.985, my(ay), zm], [bx * 0.985, my(by), zm], c); K.quad([bx * 0.985, my(by), zm], [ax * 0.985, my(ay), zm], [ax, ay, z1], [bx, by, z1], c);
      // (and its inside, dark)
      K.quad([ax * 0.97, ay * 0.99, z0], [bx * 0.97, by * 0.99, z0], [bx * 0.97, by * 0.985, z1], [ax * 0.97, ay * 0.985, z1], 0x2b2a20);
    }
  }
  for (let i = 1; i + 2 < hoop.length; i++) K.quad([0, 1.72, -0.2], [hoop[i + 1][0], hoop[i + 1][1], -0.2], [hoop[i][0], hoop[i][1], -0.2], [hoop[i][0], hoop[i][1], -0.2], CANVAS);
  for (const [x, z, s] of [[-0.5, 0.5, 0.8], [0.45, 0.4, 0.7], [-0.4, 1.5, 0.74], [0.5, 1.45, 0.86]]) K.box(x, 1.09 + s / 2, z, s, s, s, 0x7f6a48);
  return { body: K, glass: G, wheels: [[-0.96, y, F], [0.96, y, F], [-0.92, y, R1], [0.92, y, R1], [-0.92, y, R2], [0.92, y, R2]], r: 0.52, w: 0.34, rim: dk, lugs: 20, head: [-0.5, 2.0, -0.72], seat: [-0.5, 1.3, -0.75], half: [1.2, 3.55], top: 2.8 };
}

// a soldier at the wheel: helmet, shoulders, arms to the wheel
export function driverGeo(team, seatAt) {
  const K = new Kit(), [x, y, z] = seatAt, top = team.top, skin = 0x8d6a50;
  K.slab([[z + 0.2, y + 0.04], [z + 0.24, y + 0.5], [z + 0.12, y + 0.58], [z + 0.02, y + 0.5], [z, y + 0.04]], x - 0.21, x + 0.21, team.vest, 0.04);
  for (const s of [-1, 1]) { K.bar([x + s * 0.24, y + 0.48, z + 0.12], [x + s * 0.27, y + 0.24, z - 0.1], 0.055, top, 6); K.bar([x + s * 0.27, y + 0.24, z - 0.1], [x + s * 0.14, y + 0.34, z - 0.32], 0.045, top, 6); K.box(x + s * 0.13, y + 0.35, z - 0.36, 0.07, 0.08, 0.09, 0x23211f); K.bar([x + s * 0.1, y + 0.04, z + 0.06], [x + s * 0.12, y + 0.06, z - 0.36], 0.075, team.pants, 6); }
  K.add(new THREE.SphereGeometry(0.105, 10, 7), skin, new THREE.Matrix4().makeTranslation(x, y + 0.7, z + 0.09));
  K.add(new THREE.SphereGeometry(0.142, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.56), team.helmet, new THREE.Matrix4().makeTranslation(x, y + 0.73, z + 0.1));
  K.box(x, y + 0.71, z - 0.02, 0.17, 0.05, 0.03, DARK);
  return K.done();
}

export const CAR_SHAPES = { humvee, pickup, buggy, truck };

// The cargo plane: a high wing with four propellers, a deep body and a tall fin (its blades apart: they turn)
export function planeGeo() {
  const K = new Kit(), c = 0x6f7672, d = 0x5c635f;
  const body = [[0.01, -14.6], [0.7, -14.2], [1.35, -13], [1.95, -11], [2.15, -8.5], [2.15, 5], [1.75, 9], [0.95, 13], [0.35, 15.2], [0.01, 15.4]];
  K.add(new THREE.LatheGeometry(body.map(([r, z]) => new THREE.Vector2(r, z)), 14), c, new THREE.Matrix4().makeRotationX(Math.PI / 2), (p) => { if (p.z > 5) p.y += (p.z - 5) * 0.16; });
  const wing = (x0, x1, z0, z1, w0, w1, y, t) => K.both((s) => {
    const a = [s * x0, y + t, z0], b = [s * x1, y + t * 0.6, z1], e = [s * x1, y + t * 0.6, z1 + w1], f = [s * x0, y + t, z0 + w0], lo = ([px, , pz]) => [px, y, pz];
    const Q = (...q) => (s > 0 ? K.quad(...q, c) : K.quad(...q.reverse(), c));
    Q(f, e, b, a); const A = lo(a), B = lo(b), E = lo(e), FF = lo(f); s > 0 ? K.quad(A, B, E, FF, d) : K.quad(FF, E, B, A, d); Q(a, b, B, A); Q(e, f, FF, E); Q(b, e, E, B);
  });
  wing(0, 20, -3.4, -2.3, 4.6, 2.4, 2.0, 0.5); wing(0, 7.6, 11.6, 12.3, 3, 1.7, 2.1, 0.22);
  K.slab([[8.6, 2.2], [12.4, 8.6], [15.4, 8.6], [15.6, 2.2]], -0.16, 0.16, c, 0.04);
  K.both((s) => { for (const x of [5, 10.4]) { K.disc(s * x, 1.95, -4.3, 0.62, 4.2, 'z', d, 10, 0.5); K.disc(s * x, 1.95, -6.55, 0.42, 0.5, 'z', DARK, 8, 0.12); } K.box(s * 2.0, -1.5, 1, 0.9, 1.1, 6, d); });
  K.box(0, 0.75, -13.05, 2.1, 0.5, 0.9, DARK, 0.5);
  const P = new Kit(); for (let i = 0; i < 4; i++) P.box(Math.sin(i * Math.PI / 2) * 1.05, Math.cos(i * Math.PI / 2) * 1.05, 0, i % 2 ? 2.0 : 0.26, i % 2 ? 0.26 : 2.0, 0.05, 0x22241f);
  return { body: K.done(), blades: P.done(), hubs: [[-10.4, 1.95, -6.5], [-5, 1.95, -6.5], [5, 1.95, -6.5], [10.4, 1.95, -6.5]] };
}

// A cargo parachute, 9 m across, its mouth at 0, and its lines down to the load's four corners
export function chuteGeo(hx, hz, drop) {
  const K = new Kit(), n = 18, rows = [[4.6, 0], [4.45, 1.2], [3.7, 2.4], [2.3, 3.2], [0.45, 3.5]];
  const at = (i, r, h) => { const a = (i / n) * Math.PI * 2, puff = 1 + 0.045 * Math.abs(Math.cos((i * Math.PI))) * (i % 2 ? -1 : 1); return [Math.cos(a) * r * puff, h, Math.sin(a) * r * puff]; };
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < n; i++) {
    const [r0, h0] = rows[j], [r1, h1] = rows[j + 1], c = (i >> 1) % 2 ? 0x777c56 : 0x6a704c;
    K.quad(at(i + 1, r0, h0), at(i, r0, h0), at(i, r1, h1), at(i + 1, r1, h1), c); K.quad(at(i, r0, h0), at(i + 1, r0, h0), at(i + 1, r1, h1), at(i, r1, h1), 0x4d5238);
  }
  const L = []; for (let i = 0; i < n; i += 1) { const [x, , z] = at(i, 4.6, 0); L.push(x, 0, z, Math.sign(x || 1) * hx, -drop, Math.sign(z || 1) * hz); }
  const lines = new THREE.BufferGeometry(); lines.setAttribute('position', new THREE.Float32BufferAttribute(L, 3));
  return { cloth: K.done(), lines };
}
