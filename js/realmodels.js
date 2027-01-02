// The models made in Blender (tools/planes), unpacked: each file (mods/cars/<name>.json) holds the right half of a
// thing and the pieces there's one of, packed small, with its paint and its relief (seams, roughness, metal). Some are
// only another coat of paint on a shape ("base").
import * as THREE from 'three';

const files = new Map(), shapes = new Map(), skins = new Map();

export function modelFile(id) {
  let q = files.get(id);
  if (!q) files.set(id, q = fetch(`mods/cars/${id}.json`).then((r) => (r.ok ? r.json() : null)).then((D) => (D && D.base ? modelFile(D.base).then((B) => (B ? { ...B, ...D } : null)) : D)).catch(() => null).then((D) => { if (!D) files.delete(id); return D; }));
  return q;
}

// some of its parts in one piece, both halves; want(part's name, far off?)
function join(D, u8, want, at, half) {
  const L = [];
  for (const h of D.parts) { const far = h.n.endsWith('@2'), n = far ? h.n.slice(0, -2) : h.n, one = n.endsWith('!'); if (want(one ? n.slice(0, -1) : n, far)) { L.push([h, 1]); if (!one && !half) L.push([h, -1]); } }
  if (!L.length) return null;
  let nv = 0, ni = 0, v = 0, k = 0;
  for (const [h] of L) { nv += h.v; ni += h.i; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  for (const [h, s] of L) {
    const P = new Int16Array(u8.buffer, h.po, h.v * 3), N = new Int8Array(u8.buffer, h.no, h.v * 3), T = h.uo === undefined ? null : new Uint16Array(u8.buffer, h.uo, h.v * 2), I = new Uint16Array(u8.buffer, h.io, h.i);
    for (let i = 0; i < h.v * 3; i++) { const q = i % 3, f = q ? 1 : s; pos[v * 3 + i] = f * (D.lo[q] + ((P[i] + 32767) / 65534) * (D.hi[q] - D.lo[q])) - (at ? at[q] : 0); nor[v * 3 + i] = (f * N[i]) / 127; }
    if (T) for (let i = 0; i < h.v * 2; i++) { const q = i % 2; uv[v * 2 + i] = h.u0[q] + (T[i] / 65535) * (h.u1[q] - h.u0[q]); }
    for (let i = 0; i < h.i; i += 3) { idx[k++] = v + I[i]; idx[k++] = v + I[s < 0 ? i + 2 : i + 1]; idx[k++] = v + I[s < 0 ? i + 1 : i + 2]; }
    v += h.v;
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); o.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); o.setIndex(new THREE.BufferAttribute(idx, 1)); o.computeBoundingSphere();
  return o;
}

// its shape, cut up as `cuts` says: { name: [which parts, moved by, the right half only] }
export function modelShape(D, cuts) {
  let U = shapes.get(D.bin);
  if (U) return U;
  const raw = atob(D.bin), u8 = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) u8[i] = raw.charCodeAt(i);
  U = {};
  for (const [k, [want, at, half]] of Object.entries(cuts)) U[k] = join(D, u8, want, at, half);
  shapes.set(D.bin, U);
  return U;
}

// its paint. On LOW: half the size, and without the relief
const pics = new Map();
function picture(src, low, srgb) {
  const key = (low ? 'l' : 'h') + src.length + src.slice(-90);
  let t = pics.get(key);
  if (!t) {
    pics.set(key, t = new THREE.TextureLoader().load(src, low ? () => { const im = t.image, c = document.createElement('canvas'); c.width = im.width >> 1; c.height = im.height >> 1; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); t.dispose(); t.image = c; t.needsUpdate = true; } : undefined));
    t.anisotropy = low ? 1 : 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  }
  return t;
}
export function modelPaint(id, D, low, more) {
  const key = id + (low ? 'l' : 'h');
  let m = skins.get(key);
  if (!m) {
    const rel = low ? null : picture(D.relief, false, false);
    skins.set(key, m = new THREE.MeshStandardMaterial({ map: picture(D.paint, low, true), bumpMap: rel, bumpScale: 0.8, roughnessMap: rel, metalnessMap: rel, roughness: rel ? 1 : 0.6, metalness: rel ? 1 : 0.12, ...more }));
  }
  return m;
}
