// The paint on the big vehicles (the Abrams, the T-90, the Black Hawk): panel lines, rivets, scratches, chips down to bare
// metal, rain streaks and camouflage, painted in Blender for this game (tools/blender/paint_bake.py, paint_art.py;
// the pictures are in paintart.js). One pair of pictures a vehicle does for every skin: a skin is only a few colours and how
// much of each, so a new one costs no memory and no download. Skins change the looks, never how a vehicle fights.
import * as THREE from 'three';
import { PAINT_ART } from './paintart.js';

// a, b, c: the camouflage's colours (none: made from the team's own paint), cut: how much of the vehicle the first covers and
// the first two together; worn: how scratched it is; square: a digital pattern, this many metres a square
export const SKINS = {
  standard: { name: 'STANDARD', cut: [0.55, 0.84] },
  woodland: { name: 'WOODLAND', a: 0x4d5a36, b: 0x4b3524, c: 0x1b1d19, cut: [0.45, 0.78] },
  desert: { name: 'DESERT', a: 0xa98d60, b: 0x86643f, c: 0xc2ab82, cut: [0.52, 0.8] },
  winter: { name: 'WINTER', a: 0xc9cdcb, b: 0x8e9798, c: 0x4a5247, cut: [0.62, 0.86], worn: 1.25 },
  urban: { name: 'URBAN', a: 0x6e7274, b: 0x3a3d40, c: 0x9a9c9a, cut: [0.45, 0.78] },
  digital: { name: 'DIGITAL', a: 0x66704a, b: 0x3a4630, c: 0x9a9472, cut: [0.42, 0.76], square: 0.11 },
  midnight: { name: 'MIDNIGHT', a: 0x1d2023, b: 0x15171a, c: 0x2a2e33, cut: [0.5, 0.8], worn: 0.9 },
  veteran: { name: 'VETERAN', a: 0x5a5f48, b: 0x4c4a3a, c: 0x5c4535, cut: [0.66, 0.93], worn: 1.8 },
};
export const skinOf = (id) => (Object.hasOwn(SKINS, id) ? id : 'standard');

const pics = {}, texs = {}, mats = new Map();
// Read in while the game loads. Low keeps half the size and leaves the relief out; Medium halves the relief
export function loadPaint(quality) {
  const jobs = [], low = quality === 'low';
  for (const [who, A] of Object.entries(PAINT_ART)) for (const k of low ? ['finish'] : ['finish', 'relief']) {
    const half = low || (k === 'relief' && quality === 'medium');
    jobs.push(new Promise((done) => {
      const im = new Image();
      im.onload = () => {
        pics[who + k] = im;
        if (half) {
          const c = pics[who + k] = document.createElement('canvas'); c.width = A.w >> 1; c.height = A.h >> 1;
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        }
        done();
      };
      im.onerror = () => done();
      im.src = A[k];
    }));
  }
  return Promise.all(jobs);
}
const texture = (k) => {
  if (!texs[k] && pics[k]) { const t = texs[k] = new THREE.Texture(pics[k]); t.anisotropy = 4; t.needsUpdate = true; }
  return texs[k] || null;
};

// Lays a model's part out on its picture (who: a vehicle's name, or a picture of the same kind: the guns'). P: pos, nor (flat
// arrays), mats (each corner's material), ao, index; on: the materials that are paint (the rest: rubber, glass, guns, gets
// -1 and is left alone; none given: all of them). A corner whose faces look
// different ways becomes one for each way, and a face that crosses the middle of a mirrored view is cut in two there.
export function layPaint(who, part, P, on = null) {
  const A = typeof who === 'string' ? PAINT_ART[who] : who, views = A && A.views.filter((v) => v.part === part);
  if (!views || !views.length) return null;
  const n = P.mats.length, I = P.index, p = P.pos, V = views.length, AX = [[2, 1], [2, 0], [0, 1]], on32 = on && Uint8Array.from({ length: 256 }, (_, i) => +on.has(i));
  // each view in numbers: its axis, which way it looks (0: both), the picture's axes, where it starts, its scale
  const U = views.map((c) => ({ ax: c.ax, sg: c.both || (c.ax === 0 && c.mir) ? 0 : c.sg, a: AX[c.ax][0], b: AX[c.ax][1], abs: !!(c.mir && c.ax), x: c.at[0], y: c.at[1], lx: c.lo[0], ly: c.lo[1], hx: c.hi ? c.hi[0] + 1e-4 : 0, hy: c.hi ? c.hi[1] + 1e-4 : 0, hi: !!c.hi, z: A.s * (c.k || 1) }));
  // corners: one for each (corner, view) used, and one for each place a face is cut
  let m = 0, cap = n + (n >> 1) + 64, pos = new Float32Array(cap * 3), uv = new Float32Array(cap * 2), f0 = new Uint32Array(cap), f1 = new Uint32Array(cap), ft = new Float32Array(cap), t0 = 0, idx = new Uint32Array(I.length + 1024);
  const seen = new Int32Array(n * (V + 1)).fill(-1);
  const grow = () => { cap *= 2; const g = (o, k) => { const q = new o.constructor(cap * k); q.set(o); return q; }; pos = g(pos, 3); uv = g(uv, 2); f0 = g(f0, 1); f1 = g(f1, 1); ft = g(ft, 1); };
  const face = (a, b, c) => { if (t0 + 3 > idx.length) { const q = new Uint32Array(idx.length * 2); q.set(idx); idx = q; } idx[t0++] = a; idx[t0++] = b; idx[t0++] = c; };
  const put = (i, v, j, t) => {
    const key = i * (V + 1) + v + 1;
    if (j < 0 && seen[key] >= 0) return seen[key];
    if (m === cap) grow();
    const o = m++, q = o * 3;
    for (let k = 0; k < 3; k++) pos[q + k] = j < 0 ? p[i * 3 + k] : p[i * 3 + k] + (p[j * 3 + k] - p[i * 3 + k]) * t;
    f0[o] = i; f1[o] = j < 0 ? i : j; ft[o] = j < 0 ? 0 : t;
    if (v < 0) uv[o * 2] = uv[o * 2 + 1] = -1;
    else { const c = U[v], h = pos[q + c.a]; uv[o * 2] = (c.x + ((c.abs ? Math.abs(h) : h) - c.lx) * c.z) / A.w; uv[o * 2 + 1] = (c.y + (pos[q + c.b] - c.ly) * c.z) / A.h; }
    if (j < 0) seen[key] = o;
    return o;
  };
  for (let t = 0; t < I.length; t += 3) {
    const i = I[t], j = I[t + 1], k = I[t + 2], i3 = i * 3, j3 = j * 3, k3 = k * 3;
    if (on32 && !on32[P.mats[i]]) { face(put(i, -1, -1, 0), put(j, -1, -1, 0), put(k, -1, -1, 0)); continue; }
    const ux = p[j3] - p[i3], uy = p[j3 + 1] - p[i3 + 1], uz = p[j3 + 2] - p[i3 + 2], vx = p[k3] - p[i3], vy = p[k3 + 1] - p[i3 + 1], vz = p[k3 + 2] - p[i3 + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, ex = Math.abs(nx), ey = Math.abs(ny), ez = Math.abs(nz), ax = ex >= ey ? (ex >= ez ? 0 : 2) : ey >= ez ? 1 : 2, sg = (ax ? (ax > 1 ? nz : ny) : nx) >= 0 ? 1 : -1;
    let v = -1;
    for (let w = 0; w < V; w++) {
      const c = U[w];
      if (c.ax !== ax || (c.sg && c.sg !== sg)) continue;
      // (hi: a closer view of one place, for the faces that lie wholly in it)
      if (c.hi) { const { a, b, hx, hy } = c, lx = c.lx - 1e-4, ly = c.ly - 1e-4; if (!(p[i3 + a] > lx && p[i3 + a] < hx && p[i3 + b] > ly && p[i3 + b] < hy && p[j3 + a] > lx && p[j3 + a] < hx && p[j3 + b] > ly && p[j3 + b] < hy && p[k3 + a] > lx && p[k3 + a] < hx && p[k3 + b] > ly && p[k3 + b] < hy)) continue; }
      v = w; break;
    }
    if (v >= 0 && U[v].abs && Math.min(p[i3], p[j3], p[k3]) < -0.004 && Math.max(p[i3], p[j3], p[k3]) > 0.004) {
      const T = [i, j, k];
      for (const side of [1, -1]) {
        const poly = [];
        for (let e = 0; e < 3; e++) {
          const a = T[e], b = T[(e + 1) % 3], xa = p[a * 3] * side, xb = p[b * 3] * side;
          if (xa >= 0) poly.push(put(a, v, -1, 0));
          if (xa * xb < 0) poly.push(put(a, v, b, xa / (xa - xb)));
        }
        for (let e = 2; e < poly.length; e++) face(poly[0], poly[e - 1], poly[e]);
      }
    } else face(put(i, v, -1, 0), put(j, v, -1, 0), put(k, v, -1, 0));
  }
  const nor = new Float32Array(m * 3), M = new Uint8Array(m), ao = new Uint8Array(m);
  for (let o = 0; o < m; o++) {
    const i = f0[o], j = f1[o], t = ft[o];
    for (let k = 0; k < 3; k++) nor[o * 3 + k] = P.nor[i * 3 + k] * (1 - t) + P.nor[j * 3 + k] * t;
    M[o] = P.mats[i]; if (P.ao) ao[o] = P.ao[i] * (1 - t) + P.ao[j] * t;
  }
  return { n: m, was: n, pos: pos.slice(0, m * 3), nor, mats: M, ao, uv: uv.slice(0, m * 2), index: m > 65535 ? idx.slice(0, t0) : new Uint16Array(idx.subarray(0, t0)) };
}

const MUD = new THREE.Color(0x4a4030), c0 = new THREE.Color();
// A vehicle's paint in a skin. base: the colour its model's paint is already in (the skin's colours go on in place of it).
// Vehicles in the same skin share one material
export function paintMaterial(who, skin, base, { low = false, mud = false, rough = 0.8, metal = 0.12 } = {}) {
  skin = skinOf(skin);
  const key = [who, skin, base, low, mud].join();
  if (mats.has(key)) return mats.get(key);
  const A = PAINT_ART[who], S = SKINS[skin], finish = texture(who + 'finish'), relief = low ? null : texture(who + 'relief');
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal });
  m.userData.paint = { who, skin }; m.userData.shared = true;
  mats.set(key, m);
  if (!finish) return m;
  if (relief) { m.normalMap = relief; m.normalScale.set(1, 1); }
  const own = new THREE.Color(base), over = (c) => { const r = new THREE.Vector3(); ['r', 'g', 'b'].forEach((k, i) => r.setComponent(i, c[k] / Math.max(own[k], 0.004))); return r; };
  // (the team's own paint: a browner and a nearly black shade of it over the plain one)
  const B = S.a !== undefined ? [S.a, S.b, S.c].map((h) => new THREE.Color(h)) : [own.clone(), own.clone().multiply(c0.setRGB(0.74, 0.58, 0.5)), own.clone().multiplyScalar(0.3)];
  const U = {
    finishMap: { value: finish }, skinA: { value: over(B[0]) }, skinB: { value: over(B[1]) }, skinC: { value: over(B[2]) }, cut: { value: new THREE.Vector2(...(who === 'uh60m' && skin === 'standard' ? [2, 2] : S.cut)) },
    worn: { value: S.worn || 1 }, own: { value: 1 / Math.max(0.01, (own.r + own.g + own.b) / 3) }, mudCol: { value: new THREE.Vector3(MUD.r, MUD.g, MUD.b) },
    squares: { value: S.square ? new THREE.Vector2(A.w / A.s / S.square, A.h / A.s / S.square) : new THREE.Vector2(1, 1) }, lod: { value: S.square ? Math.log2(A.s * S.square * (low ? 0.5 : 1)) : 0 },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vPaint;${mud ? ' attribute float mud; varying float vMud;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvPaint = uv;${mud ? ' vMud = mud;' : ''}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vPaint;${mud ? ' varying float vMud;' : ''} uniform sampler2D finishMap; uniform vec3 skinA, skinB, skinC, mudCol; uniform vec2 cut, squares; uniform float worn, own, lod;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 pf = texture2D(finishMap, vPaint).rgb;
        float pOn = step(0.0, vPaint.x), pShade = min(1.0, (vColor.r + vColor.g + vColor.b) * 0.3333 * own), pCam = ${S.square ? 'textureLod(finishMap, (floor(vPaint * squares) + 0.5) / squares, lod).b' : 'pf.b'};
        vec3 pCol = mix(skinA, mix(skinB, skinC, smoothstep(cut.y - 0.012, cut.y + 0.012, pCam)), smoothstep(cut.x - 0.012, cut.x + 0.012, pCam));
        float pWear = pf.g * worn, pPrime = smoothstep(0.24, 0.4, pWear) * pOn, pBare = smoothstep(0.52, 0.72, pWear) * pOn;
        diffuseColor.rgb *= mix(vec3(1.0), pCol * (pf.r * 1.5625), pOn);
        diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.055, 0.05, 0.042) * pShade, pPrime * 0.85), vec3(0.3, 0.295, 0.28) * pShade, pBare);
        ${mud ? 'pBare *= 1.0 - vMud; diffuseColor.rgb = mix(diffuseColor.rgb, mudCol * pShade * (0.55 + pf.r * 0.7), vMud * pOn);' : ''}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(clamp(roughnessFactor * mix(1.0, 1.28 - 0.45 * pf.r, pOn), 0.3, 1.0), 0.42, pBare);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.8, pBare);');
  };
  m.customProgramCacheKey = () => 'paint' + (relief ? '-r' : '') + (mud ? '-m' : '') + (S.square ? '-s' : '');
  return m;
}
// what the built-in mods paint their own vehicles with (the Black Hawk)
export const PAINT = { SKINS, skinOf, layPaint, paintMaterial };
