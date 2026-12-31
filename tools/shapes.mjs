// The modelling kit behind the game's own 3D models (tools/tanks.mjs, tools/blackhawk.mjs): plates with chamfered edges,
// turned parts, tubes and lofts, put together in code. A model is written once and built at three levels of detail (L: 0
// the full one, 1 the lighter one, 2 the far one). Then `finish` throws away the triangles nobody can see (buried inside
// other parts) and bakes how much sky each corner sees (ambient occlusion) into it, which is what makes a model of plain
// paint look solid. `pack` writes it out as the small binary the game unpacks.
import * as THREE from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
const v3 = (p) => (p.isVector3 ? p.clone() : new THREE.Vector3(...p));

export class Kit {
  constructor(L = 0) {
    this.L = L; this.P = []; this.N = []; this.M = []; this.I = [];
    this.m = new THREE.Matrix4(); this.stack = [];
  }

  // ---- where things go: everything made inside fn is moved (p), turned (r: x, y, z) and scaled
  at(p, r, fn, s) {
    if (typeof r === 'function') { fn = r; r = null; }
    this.stack.push(this.m.clone());
    const q = new THREE.Quaternion();
    if (r) q.setFromEuler(new THREE.Euler(r[0] || 0, r[1] || 0, r[2] || 0, 'YXZ'));
    this.m.multiply(new THREE.Matrix4().compose(v3(p), q, s ? v3(s) : V(1, 1, 1)));
    fn(this);
    this.m = this.stack.pop();
    return this;
  }
  // both sides: once as written (+x), once mirrored. fn gets the side (1 or -1)
  sides(fn) { fn(1); return this.at([0, 0, 0], null, () => fn(-1), [-1, 1, 1]); }

  mesh(pos, nor, tris, mat) {
    const o = this.P.length, nm = new THREE.Matrix3().getNormalMatrix(this.m), flip = this.m.determinant() < 0;
    pos.forEach((p, i) => {
      this.P.push(p.clone().applyMatrix4(this.m));
      this.N.push(nor[i].clone().applyMatrix3(nm).normalize());
      this.M.push(Array.isArray(mat) ? mat[i] : mat);
    });
    for (const [a, b, c] of tris) this.I.push(o + a, flip ? o + c : o + b, flip ? o + b : o + c);
  }

  // ---- a closed shape of flat faces (each a list of corner numbers, anticlockwise from outside), its edges chamfered by
  // b metres. The chamfer's corners are the faces' own with the faces' normals, so it shades as a soft rounded edge and
  // costs no more corners than a sharp one
  poly(verts, faces, mat, b = 0.012) {
    const L = this.L;
    if (L === 2 || (L === 1 && b < 0.015)) b = 0;
    const pos = [], nor = [], tris = [], at = new Map(), fn = [];
    faces.forEach((f, fi) => {
      const n = V(0, 0, 0);
      for (let i = 0; i < f.length; i++) { const p = verts[f[i]], q = verts[f[(i + 1) % f.length]]; n.x += (p.y - q.y) * (p.z + q.z); n.y += (p.z - q.z) * (p.x + q.x); n.z += (p.x - q.x) * (p.y + q.y); }
      n.normalize(); fn[fi] = n;
      // how far the chamfer can eat into this face: not past its narrowest width
      let w = Infinity;
      for (let i = 0; i < f.length; i++) {
        const a = verts[f[i]], c = verts[f[(i + 1) % f.length]], e = c.clone().sub(a), l = e.length(); e.divideScalar(l || 1);
        w = Math.min(w, l);
        const m = n.clone().cross(e);
        let far = 0; for (const j of f) far = Math.max(far, verts[j].clone().sub(a).dot(m));
        w = Math.min(w, far);
      }
      const bf = Math.min(b, w * 0.36), base = pos.length;
      f.forEach((vi, i) => {
        const p = verts[vi], a = verts[f[(i + f.length - 1) % f.length]], c = verts[f[(i + 1) % f.length]];
        const q = p.clone();
        if (bf > 0) {
          const m1 = n.clone().cross(p.clone().sub(a).normalize()), m2 = n.clone().cross(c.clone().sub(p).normalize()), k = 1 + m1.dot(m2);
          if (k > 0.15) q.addScaledVector(m1.add(m2), bf / k);
        }
        at.set(fi + ':' + vi, pos.length); pos.push(q); nor.push(n);
      });
      const u = verts[f[1]].clone().sub(verts[f[0]]).normalize(), w2 = n.clone().cross(u);
      const flat = f.map((vi, i) => { const q = pos[base + i]; return new THREE.Vector2(q.dot(u), q.dot(w2)); });
      if (f.length === 3) tris.push([base, base + 1, base + 2]);
      else if (f.length === 4) tris.push([base, base + 1, base + 2], [base, base + 2, base + 3]);
      else for (const [x, y, z] of THREE.ShapeUtils.triangulateShape(flat, [])) tris.push([base + x, base + y, base + z]);
    });
    if (b > 0) {
      const edge = new Map();
      faces.forEach((f, fi) => f.forEach((a, i) => edge.set(a + ',' + f[(i + 1) % f.length], fi)));
      for (const [k, A] of edge) {
        const [a, c] = k.split(',').map(Number), B = edge.get(c + ',' + a);
        if (B === undefined || a > c) continue;
        const aa = at.get(A + ':' + a), ac = at.get(A + ':' + c), ba = at.get(B + ':' + a), bc = at.get(B + ':' + c);
        tris.push([ac, aa, ba], [ac, ba, bc]);
      }
      verts.forEach((p, vi) => {
        const first = faces.findIndex((f) => f.includes(vi));
        if (first < 0) return;
        const ring = []; let f = first;
        do {
          ring.push(at.get(f + ':' + vi));
          const F = faces[f], w = F[(F.indexOf(vi) + 1) % F.length]; f = edge.get(w + ',' + vi);
        } while (f !== undefined && f !== first && ring.length < 12);
        if (ring.length < 3) return;
        const n = V(0, 0, 0); for (const r of ring) n.add(nor[r]);
        const c = pos[ring[1]].clone().sub(pos[ring[0]]).cross(pos[ring[2]].clone().sub(pos[ring[0]]));
        if (c.dot(n) < 0) ring.reverse();
        for (let i = 1; i < ring.length - 1; i++) tris.push([ring[0], ring[i], ring[i + 1]]);
      });
    }
    this.mesh(pos, nor, tris, mat);
    return this;
  }
  // the solid round a set of points (armour plates, wedges)
  solid(points, mat, b) {
    const pts = points.map(v3), H = new ConvexHull().setFromPoints(pts), groups = [];
    const id = (p) => pts.findIndex((q) => q.distanceToSquared(p) < 1e-12);
    for (const f of H.faces) {
      let g = groups.find((q) => q.n.dot(f.normal) > 0.99995 && Math.abs(q.d - f.normal.dot(f.midpoint)) < 1e-4);
      if (!g) groups.push(g = { n: f.normal.clone(), d: f.normal.dot(f.midpoint), v: new Set() });
      let e = f.edge; do { g.v.add(id(e.head().point)); e = e.next; } while (e !== f.edge);
    }
    const faces = groups.map((g) => {
      const v = [...g.v], c = V(0, 0, 0); for (const i of v) c.add(pts[i]); c.divideScalar(v.length);
      const u = pts[v[0]].clone().sub(c).normalize(), w = g.n.clone().cross(u);
      return v.map((i) => { const d = pts[i].clone().sub(c); return [Math.atan2(d.dot(w), d.dot(u)), i]; }).sort((a, z) => a[0] - z[0]).map((q) => q[1]);
    });
    return this.poly(pts, faces, mat, b);
  }
  box(p, s, mat, o = {}) {
    const [w, h, d] = s.map((q) => q / 2), t = o.top || [1, 1];
    const pts = [[-w, -h, -d], [w, -h, -d], [w, -h, d], [-w, -h, d], [-w * t[0], h, -d * t[1]], [w * t[0], h, -d * t[1]], [w * t[0], h, d * t[1]], [-w * t[0], h, d * t[1]]].map((q) => V(...q));
    return this.at(p, o.r, () => this.poly(pts, [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], mat, o.b ?? 0.008));
  }
  // a side view (z, y) as wide as x0..x1, or any flat outline pushed along an axis
  side(outline, x0, x1, mat, b) {
    const n = outline.length; let A = 0;
    outline.forEach(([z, y], i) => { const [z2, y2] = outline[(i + 1) % n]; A += z * y2 - z2 * y; });
    // (anticlockwise in z, y is clockwise seen from +x)
    const o = A > 0 ? outline.slice().reverse() : outline;
    const verts = [...o.map(([z, y]) => V(x1, y, z)), ...o.map(([z, y]) => V(x0, y, z))];
    const F = [o.map((_, i) => i), o.map((_, i) => n + (n - 1 - i))];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; F.push([j, i, n + i, n + j]); }
    return this.poly(verts, F, mat, b);
  }

  // ---- a turned part: profile [along, radius, material?] from one end to the other, about an axis
  turn(p, axis, prof, seg, mat, o = {}) {
    const pos = [], nor = [], ms = [], tris = [], n = prof.length, a0 = o.a0 || 0, a1 = o.a1 ?? Math.PI * 2, full = a1 - a0 > 6.28;
    const put = (al, r, a, na, nr) => { pos.push(V(r * Math.cos(a), r * Math.sin(a), al)); nor.push(V(nr * Math.cos(a), nr * Math.sin(a), na).normalize()); };
    const seg2 = [];
    for (let i = 0; i < n - 1; i++) {
      const da = prof[i + 1][0] - prof[i][0], dr = prof[i + 1][1] - prof[i][1], l = Math.hypot(da, dr) || 1;
      seg2.push([-dr / l, da / l]);
    }
    const soft = (i) => i > 0 && i < n - 1 && seg2[i - 1][0] * seg2[i][0] + seg2[i - 1][1] * seg2[i][1] > (o.soft ?? 0.75) && (prof[i][2] || mat) === (prof[i - 1][2] || mat);
    const nAt = (i, s) => { if (!soft(i)) return seg2[s]; const x = seg2[i - 1][0] + seg2[i][0], y = seg2[i - 1][1] + seg2[i][1], l = Math.hypot(x, y); return [x / l, y / l]; };
    let prev = -1;
    for (let i = 0; i < n - 1; i++) {
      const m = prof[i][2] || mat, ring = (j, s) => {
        const at = pos.length, q = nAt(j, s);
        for (let k = 0; k <= seg; k++) { if (full && k === seg) break; put(prof[j][0], prof[j][1], a0 + ((a1 - a0) * (k + (o.half ? 0.5 : 0))) / seg, q[0], q[1]); ms.push(m); }
        return at;
      };
      if (m === 'none') { prev = -1; continue; }
      const A = soft(i) && prev >= 0 ? prev : ring(i, i), B = ring(i + 1, i); prev = B;
      for (let k = 0; k < seg; k++) {
        const k2 = full ? (k + 1) % seg : k + 1;
        if (prof[i][1] > 1e-6) tris.push([A + k, A + k2, B + k]);
        if (prof[i + 1][1] > 1e-6) tris.push([A + k2, B + k2, B + k]);
      }
    }
    // (made along z: turned to its axis)
    const r = axis === 'x' ? [0, Math.PI / 2, 0] : axis === 'y' ? [-Math.PI / 2, 0, 0] : axis === '-z' ? [0, Math.PI, 0] : null;
    return this.at(p, r, () => this.mesh(pos, nor, tris, ms));
  }
  rod(p, axis, r, l, seg, mat, r2 = r) { return this.turn(p, axis, [[-l / 2, 0], [-l / 2, r], [l / 2, r2], [l / 2, 0]], seg, mat); }
  // a tube along points (rails, cables, handles, aerials: r may shrink to r2 at the end)
  tube(points, r, seg, mat, r2 = r) {
    const P = points.map(v3), pos = [], nor = [], tris = [], n = P.length;
    let u = null;
    for (let i = 0; i < n; i++) {
      const t = P[Math.min(i + 1, n - 1)].clone().sub(P[Math.max(i - 1, 0)]).normalize();
      if (!u) u = Math.abs(t.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
      u = u.clone().addScaledVector(t, -u.dot(t)).normalize();
      const w = t.clone().cross(u), rr = r + ((r2 - r) * i) / (n - 1);
      for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2, d = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a)); nor.push(d); pos.push(P[i].clone().addScaledVector(d, rr)); }
      if (i) for (let k = 0; k < seg; k++) { const k2 = (k + 1) % seg, a = (i - 1) * seg, b = i * seg; tris.push([a + k, a + k2, b + k], [a + k2, b + k2, b + k]); }
    }
    for (let k = 1; k < seg - 1; k++) tris.push([0, k + 1, k], [(n - 1) * seg, (n - 1) * seg + k, (n - 1) * seg + k + 1]);
    this.mesh(pos, nor, tris, mat);
    return this;
  }
  // ---- a skin over cross-sections along z: each [z, half width, half height, middle height, squareness top, bottom],
  // from the front (-z) back. a0..a1: only part of the way round (0 = the right, a quarter turn = the top), or
  // arc(section): that for each section; flip: the inside of it (a lining)
  loft(S, seg, mat, o = {}) {
    const a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2, full = !o.arc && a1 - a0 > 6.28, m = full ? seg : seg + 1, grow = o.grow || 0;
    const pt = ([z, w, h, y, et = 2, eb = 2, x = 0], a) => { const c = Math.cos(a), s = Math.sin(a), e = 2 / (s >= 0 ? et : eb); return V(x + Math.sign(c) * Math.abs(c) ** e * (w + grow), y + Math.sign(s) * Math.abs(s) ** e * (h + grow), z); };
    const pos = [], tris = [], nor = [];
    S.forEach((s) => { const [b0, b1] = o.arc ? o.arc(s) : [a0, a1]; for (let k = 0; k < m; k++) pos.push(pt(s, b0 + ((b1 - b0) * k) / seg)); });
    const face = (a, b, c) => pos[b].clone().sub(pos[a]).cross(pos[c].clone().sub(pos[a]));
    for (let i = 0; i < pos.length; i++) nor.push(V(0, 0, 0));
    for (let i = 0; i < S.length - 1; i++) for (let k = 0; k < seg; k++) {
      const k2 = full ? (k + 1) % seg : k + 1, a = i * m + k, b = i * m + k2, c = a + m, d = b + m;
      for (const t of o.flip ? [[a, c, b], [b, c, d]] : [[a, b, c], [b, d, c]]) { const f = face(...t); if (f.lengthSq() < 1e-14) continue; tris.push(t); for (const q of t) nor[q].add(f); }
    }
    // (an end that isn't drawn to a point is closed flat)
    nor.forEach((n) => n.normalize());
    this.mesh(pos, nor, tris, mat);
    if (full && o.caps !== false) for (const [i, z] of [[0, -1], [S.length - 1, 1]]) {
      if (S[i][1] < 0.02) continue;
      const q = pos.slice(i * m, i * m + m), t = []; for (let k = 1; k < m - 1; k++) t.push(z < 0 ? [0, k + 1, k] : [0, k, k + 1]);
      this.mesh(q, q.map(() => V(0, 0, z)), t, mat);
    }
    return this;
  }
  // everything another kit holds
  add(k) { this.mesh(k.P, k.N, Array.from({ length: k.I.length / 3 }, (_, i) => [k.I[i * 3], k.I[i * 3 + 1], k.I[i * 3 + 2]]), k.M); return this; }
}

// ---------------------------------------------------------------- what the rays hit
class Tree {
  constructor(parts, ground) {
    const T = []; for (const k of parts) for (let i = 0; i < k.I.length; i += 3) T.push(k.P[k.I[i]], k.P[k.I[i + 1]], k.P[k.I[i + 2]]);
    const n = T.length / 3, ids = new Uint32Array(n).map((_, i) => i), C = new Float32Array(n * 3);
    this.t = new Float64Array(n * 9); this.ground = ground;
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const p = T[i * 3 + j]; this.t.set([p.x, p.y, p.z], i * 9 + j * 3); C[i * 3] += p.x / 3; C[i * 3 + 1] += p.y / 3; C[i * 3 + 2] += p.z / 3; }
    this.ids = ids; this.n = [];
    const build = (a, b) => {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = a; i < b; i++) for (let j = 0; j < 9; j++) { const q = this.t[ids[i] * 9 + j], x = j % 3; if (q < lo[x]) lo[x] = q; if (q > hi[x]) hi[x] = q; }
      const node = { lo, hi, a, b, l: null, r: null };
      if (b - a > 6) {
        const x = [0, 1, 2].reduce((m, i) => (hi[i] - lo[i] > hi[m] - lo[m] ? i : m), 0);
        ids.subarray(a, b).sort((p, q) => C[p * 3 + x] - C[q * 3 + x]);
        const mid = (a + b) >> 1; node.l = build(a, mid); node.r = build(mid, b);
      }
      return node;
    };
    this.root = n ? build(0, n) : null;
  }
  // the nearest hit: how far (or Infinity), and in this.back whether it was the inside of a face
  hit(o, d, max) {
    let best = max; this.back = false;
    if (this.ground !== undefined && d.y < 0) { const t = (this.ground - o.y) / d.y; if (t > 1e-5 && t < best) best = t; }
    const ix = 1 / d.x, iy = 1 / d.y, iz = 1 / d.z, st = [this.root], t = this.t;
    while (st.length) {
      const n = st.pop(); if (!n) continue;
      const x1 = (n.lo[0] - o.x) * ix, x2 = (n.hi[0] - o.x) * ix, y1 = (n.lo[1] - o.y) * iy, y2 = (n.hi[1] - o.y) * iy, z1 = (n.lo[2] - o.z) * iz, z2 = (n.hi[2] - o.z) * iz;
      const t0 = Math.max(Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2)), t1 = Math.min(Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2));
      if (t1 < 0 || t0 > t1 || t0 > best) continue;
      // (the nearer half first)
      if (n.l) { const x = Math.abs(d.x) > Math.abs(d.y) ? (Math.abs(d.x) > Math.abs(d.z) ? 0 : 2) : Math.abs(d.y) > Math.abs(d.z) ? 1 : 2, up = (x === 0 ? d.x : x === 1 ? d.y : d.z) > 0 === n.l.lo[x] + n.l.hi[x] < n.r.lo[x] + n.r.hi[x]; if (up) st.push(n.r, n.l); else st.push(n.l, n.r); continue; }
      for (let i = n.a; i < n.b; i++) {
        const q = this.ids[i] * 9, ax = t[q], ay = t[q + 1], az = t[q + 2], e1x = t[q + 3] - ax, e1y = t[q + 4] - ay, e1z = t[q + 5] - az, e2x = t[q + 6] - ax, e2y = t[q + 7] - ay, e2z = t[q + 8] - az;
        const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-12) continue;
        const inv = 1 / det, sx = o.x - ax, sy = o.y - ay, sz = o.z - az, u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d.x * qx + d.y * qy + d.z * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const h = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (h > 1e-5 && h < best) { best = h; this.back = det < 0; }
      }
    }
    return best < max ? best : Infinity;
  }
}
// evenly spread directions over the half sphere, more toward the middle
const DIRS = (n) => Array.from({ length: n }, (_, i) => { const u = (i + 0.5) / n, r = Math.sqrt(u), a = i * 2.39996323; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]; });
const turnTo = (d, n, out) => {
  const s = n.z >= 0 ? 1 : -1, a = -1 / (s + n.z), b = n.x * n.y * a;
  return out.set((1 + s * n.x * n.x * a) * d[0] + b * d[1] + n.x * d[2], s * b * d[0] + (s + n.y * n.y * a) * d[1] + n.y * d[2], -s * n.x * d[0] - n.y * d[1] + n.z * d[2]);
};
// Finish a part: drop the triangles buried inside other parts, bake its shade. around: the other parts near it (kits in
// the same frame), ground: the height of the floor under it, reach: how far away things still shade it
export function finish(kit, { around = [], ground, reach = 1.6, rays = 40 } = {}) {
  const tree = new Tree([kit, ...around], ground), D = DIRS(rays), d = V(0, 0, 0), p = V(0, 0, 0), c = V(0, 0, 0), g = V(0, 0, 0);
  const n = kit.P.length, sum = new Float32Array(n), cnt = new Float32Array(n), I = [];
  const look = (q, nn) => { let open = 0, inside = 0; for (const e of D) { turnTo(e, nn, d); const h = tree.hit(q, d, 3); if (tree.back) inside++; else open += h === Infinity ? 1 : Math.min(1, h / reach) ** 1.3; } return [open / D.length, inside / D.length]; };
  for (let i = 0; i < kit.I.length; i += 3) {
    const t = [kit.I[i], kit.I[i + 1], kit.I[i + 2]], [A, B, C] = t.map((q) => kit.P[q]);
    g.copy(B).sub(A).cross(p.copy(C).sub(A)); if (g.lengthSq() < 1e-14) continue; g.normalize();
    c.copy(A).add(B).add(C).divideScalar(3);
    let seen = false; const shade = [];
    for (const q of [A, B, C, null]) {
      if (q) { const l = q.distanceTo(c), k = Math.min(0.3, 0.012 / (l || 1)); p.copy(q).lerp(c, k); } else p.copy(c);
      p.addScaledVector(g, 0.002);
      const [o, ins] = look(p, g);
      if (ins < 0.6) seen = true;
      shade.push(ins < 0.6 ? o : -1);
    }
    // (a big face may have its corners and middle under something and still show in between: look closer before dropping it)
    if (!seen) {
      const big = Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A)), m = big > 1 ? 8 : big > 0.3 ? 5 : big > 0.1 ? 3 : 0;
      for (let u = 0; u < m && !seen; u++) for (let v = 0; v < m - u && !seen; v++) { const x = (u + 0.33) / m, y = (v + 0.33) / m; p.copy(A).multiplyScalar(1 - x - y).addScaledVector(B, x).addScaledVector(C, y).addScaledVector(g, 0.002); if (look(p, g)[1] < 0.6) seen = true; }
      if (!seen) continue;
    }
    I.push(...t);
    t.forEach((q, j) => { if (shade[j] >= 0) { sum[q] += shade[j]; cnt[q]++; } });
  }
  // corners alike in every way made one
  const map = new Map(), out = { P: [], N: [], M: [], A: [], I: [] };
  for (const q of I) {
    const P = kit.P[q], N = kit.N[q], a = Math.round((cnt[q] ? sum[q] / cnt[q] : 0.4) * 255);
    const k = [P.x.toFixed(4), P.y.toFixed(4), P.z.toFixed(4), Math.round(N.x * 60), Math.round(N.y * 60), Math.round(N.z * 60), kit.M[q]].join();
    let j = map.get(k);
    if (j === undefined) { map.set(k, j = out.P.length); out.P.push(P); out.N.push(N); out.M.push(kit.M[q]); out.A.push(a); }
    out.I.push(j);
  }
  // (triangles gone flat by that)
  let wrong = 0;
  const J = []; for (let i = 0; i < out.I.length; i += 3) { const [a, b, e] = out.I.slice(i, i + 3); if (a === b || b === e || a === e) continue; J.push(a, b, e); g.copy(out.P[b]).sub(out.P[a]).cross(p.copy(out.P[e]).sub(out.P[a])); if (g.normalize().dot(c.copy(out.N[a]).add(out.N[b]).add(out.N[e])) < -0.6) wrong++; }
  // (a face turned the wrong way round would be seen through)
  if (wrong) console.warn('  ' + wrong + ' of ' + J.length / 3 + ' triangles face the wrong way');
  out.I = J;
  return out;
}

// Pack finished parts ({ name: part }) into one binary: Int16 places over the box lo..hi, Int8 normals, a paint number
// and a shade for each corner, Uint16 or Uint32 triangles
export function pack(parts, mats, scale = 1) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], bufs = [], list = []; let off = 0;
  for (const k of Object.values(parts)) for (const p of k.P) p.toArray().forEach((q, i) => { lo[i] = Math.min(lo[i], q * scale); hi[i] = Math.max(hi[i], q * scale); });
  const put = (arr) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - (b.length % 4)) % 4, at = off; bufs.push(b, Buffer.alloc(pad)); off += b.length + pad; return at; };
  for (const [n, k] of Object.entries(parts)) {
    const v = k.P.length, P = new Int16Array(v * 3), N = new Int8Array(v * 3), M = new Uint8Array(v), i32 = v > 65535;
    k.P.forEach((p, i) => p.toArray().forEach((q, j) => { P[i * 3 + j] = Math.round(((q * scale - lo[j]) / (hi[j] - lo[j])) * 65534 - 32767); }));
    k.N.forEach((p, i) => p.toArray().forEach((q, j) => { N[i * 3 + j] = Math.round(q * 127); }));
    k.M.forEach((m, i) => { const j = mats.indexOf(m); if (j < 0) throw new Error('no paint called ' + m); M[i] = j; });
    const h = { n, v, i: k.I.length, po: put(P), no: put(N), mo: put(M), ao: put(Uint8Array.from(k.A)), io: put(i32 ? Uint32Array.from(k.I) : Uint16Array.from(k.I)) };
    if (i32) h.i32 = 1;
    list.push(h);
  }
  const r = (q) => +q.toFixed(5);
  return { lo: lo.map(r), hi: hi.map(r), parts: list, bin: Buffer.concat(bufs).toString('base64') };
}
