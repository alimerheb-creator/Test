// Things that stand about the maps, made to be looked at up close: photo-scanned ones (props.js), shipping containers
// and walls of stacked sandbags. Each is one shape, drawn many times over
import * as THREE from 'three';
import { PROPS } from './props.js';
import { propTexture, worldUVMaterial } from './textures.js';
import { mulberry32 } from './util.js';

const bytes = (s) => { const raw = atob(s), u = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) u[i] = raw.charCodeAt(i); return u.buffer; };
function scanGeo(name) {
  const D = PROPS[name], P = new Int16Array(bytes(D.p)), N = new Int8Array(bytes(D.n)), U = new Int16Array(bytes(D.u));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P, (v) => v / 32767 * D.big), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(N, (v) => v / 127), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(U, (v) => v / 8192), 2));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(D.i)), 1));
  return g;
}

function builder() {
  const pos = [], nor = [], uv = [], col = [], idx = [];
  return {
    // every corner of geo, moved by put(point, normal) and coloured
    add(geo, shade, put, at) {
      const P = geo.attributes.position, N = geo.attributes.normal, b = pos.length / 3;
      for (let i = 0; i < P.count; i++) {
        const p = [P.getX(i), P.getY(i), P.getZ(i)], n = [N.getX(i), N.getY(i), N.getZ(i)], t = at ? at(p, n) : [0, 0];
        put(p, n); pos.push(...p); nor.push(...n); uv.push(...t); col.push(shade, shade, shade);
      }
      for (let i = 0; i < geo.index.count; i++) idx.push(geo.index.getX(i) + b);
      geo.dispose();
    },
    done() {
      const g = new THREE.BufferGeometry();
      for (const [k, a, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
      g.setIndex(idx);
      return g;
    },
  };
}

// A 20-foot container, lying along x: corner posts and rails round sunken corrugated walls, doors with their locking
// bars at one end
function containerGeo() {
  const B = builder(), L = 6.06, H = 2.6, W = 2.44;
  const box = (x0, y0, z0, x1, y1, z1, shade) => B.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), shade, (p) => { p[0] += (x0 + x1) / 2; p[1] += (y0 + y1) / 2; p[2] += (z0 + z1) / 2; });
  const x = L / 2, z = W / 2, d = 0.055;
  box(-x + d, 0.1, -z + d, x - d, H - d * 0.6, z - d, 0.92);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(sx > 0 ? x - 0.16 : -x, 0, sz > 0 ? z - 0.16 : -z, sx > 0 ? x : -x + 0.16, H, sz > 0 ? z : -z + 0.16, 0.8);
  for (const sz of [-1, 1]) for (const [y, h] of [[0, 0.16], [H - 0.1, 0.1]]) box(-x + 0.16, y, sz > 0 ? z - 0.1 : -z, x - 0.16, y + h, sz > 0 ? z : -z + 0.1, 0.74);
  for (const sx of [-1, 1]) for (const [y, h] of [[0, 0.16], [H - 0.13, 0.13]]) box(sx > 0 ? x - 0.1 : -x, y, -z + 0.16, sx > 0 ? x : -x + 0.1, y + h, z - 0.16, 0.74);
  for (const k of [-0.78, -0.3, 0.3, 0.78]) box(x - 0.05, 0.16, k * z - 0.022, x + 0.005, H - 0.13, k * z + 0.022, 1.15);
  box(x - 0.054, 0.16, -0.012, x - 0.045, H - 0.13, 0.012, 0.25);
  return B.done();
}

// A wall of filled sandbags, long along x: four courses, each laid over the joints of the one below
function bagsGeo(L, n) {
  const B = builder(), rng = mulberry32(n * 977), H = 0.96, D = 0.8, R = 4;
  for (let r = 0; r < R; r++) {
    const step = L / n, odd = r % 2;
    for (let k = 0; k < n + odd; k++) {
      let x0 = (k - odd / 2) * step - L / 2, x1 = x0 + step;
      x0 = Math.max(x0, -L / 2); x1 = Math.min(x1, L / 2);
      const hx = (x1 - x0) / 2 * 1.06, hy = H / R / 2 * 1.2, hz = D / 2 * (0.94 + rng() * 0.12) * (1 - r * 0.02);
      const cx = (x0 + x1) / 2 + (rng() - 0.5) * 0.03, cy = (r + 0.5) * H / R, cz = (rng() - 0.5) * 0.05, yaw = (rng() - 0.5) * 0.08, sag = rng() * 0.02;
      const cu = rng() < 0.5 ? 0 : 0.5, cv = rng() < 0.5 ? 0.75 : 0.25, half = x1 - x0 < step * 0.9 ? 0.5 : 1;
      B.add(new THREE.BoxGeometry(2, 2, 2, 3, 2, 1), 0.72 + 0.24 * (r / (R - 1)) + rng() * 0.12, (p, nn) => {
        const q = Math.pow(p[0] ** 6 + p[1] ** 6 + p[2] ** 6, -1 / 6), a = [p[0] * q, p[1] * q, p[2] * q];
        const m = [a[0] ** 5 / hx, a[1] ** 5 / hy, a[2] ** 5 / hz], l = Math.hypot(...m) || 1;
        for (let i = 0; i < 3; i++) nn[i] = m[i] / l;
        const X = a[0] * hx, Z = a[2] * hz;
        p[0] = cx + X - Z * yaw; p[1] = cy + a[1] * hy - sag * (1 - a[0] * a[0]); p[2] = cz + Z + X * yaw;
      }, (p, nn) => {
        const up = Math.abs(nn[1]) > 0.5 ? p[2] * 0.55 : p[1];
        return [cu + 0.25 + p[0] * 0.235 * half, cv + 0.125 + up * 0.108];
      });
    }
  }
  // the dark between them
  B.add(new THREE.BoxGeometry(L * 0.96, H * 0.94, D * 0.7), 0.16, (p) => { p[1] += H * 0.47; }, () => [0.25, 0.875]);
  return B.done();
}

// what each kind is: its shape and what it's made of. hd: MEDIUM graphics and up
export function sceneryParts(kind, tex, hd) {
  if (kind === 'container') {
    const mat = worldUVMaterial({ map: tex.metal, normalMap: tex.metalN, normalScale: 1.1, scale: 0.4, roughness: 0.6, metalness: 0.3 });
    mat.vertexColors = true;
    return [containerGeo(), mat];
  }
  if (kind === 'bags5' || kind === 'bags3') return [kind === 'bags5' ? bagsGeo(3.2, 5) : bagsGeo(2, 3), new THREE.MeshStandardMaterial({ map: tex.sandbag, vertexColors: true, roughness: 1 })];
  const mat = new THREE.MeshStandardMaterial({ map: propTexture(kind), roughness: kind === 'barrel' ? 0.55 : 0.88, metalness: kind === 'barrel' ? 0.35 : 0 });
  if (hd) mat.normalMap = propTexture(kind, true);
  return [scanGeo(kind), mat];
}
export const propSize = (kind) => PROPS[kind].size;
