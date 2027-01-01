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

// Lays a model's part out on its picture. P: pos, nor (flat arrays), mats (each corner's material), ao, index; on: the
// materials that are paint (the rest: rubber, glass, guns, gets -1 and is left alone). A corner whose faces look
// different ways becomes one for each way, and a face that crosses the middle of a mirrored view is cut in two there.
export function layPaint(who, part, P, on) {
  const A = PAINT_ART[who], views = A && A.views.filter((v) => v.part === part);
  if (!views || !views.length) return null;
  const n = P.mats.length, pos = [], from = [], uv = [], idx = [], seen = new Map(), I = P.index, p = P.pos;
  const AX = [[2, 1], [2, 0], [0, 1]];
  const put = (i, v, mid) => {
    // (mid: a corner made where a face is cut, between corners i and mid.j)
    const key = mid ? null : i * 32 + v + 1;
    if (key !== null && seen.has(key)) return seen.get(key);
    const at = from.length, X = [0, 1, 2].map((k) => (mid ? p[i * 3 + k] + (p[mid.j * 3 + k] - p[i * 3 + k]) * mid.t : p[i * 3 + k]));
    from.push(mid ? [i, mid.j, mid.t] : [i, i, 0]); pos.push(...X);
    if (v < 0) uv.push(-1, -1);
    else {
      const c = views[v], [a, b] = AX[c.ax], q = c.mir && c.ax ? Math.abs(X[a]) : X[a];
      uv.push((c.at[0] + (q - c.lo[0]) * A.s) / A.w, (c.at[1] + (X[b] - c.lo[1]) * A.s) / A.h);
    }
    if (key !== null) seen.set(key, at);
    return at;
  };
  for (let t = 0; t < I.length; t += 3) {
    const T = [I[t], I[t + 1], I[t + 2]], [i, j, k] = T;
    if (!on.has(P.mats[i])) { for (const c of T) idx.push(put(c, -1)); continue; }
    const ux = p[j * 3] - p[i * 3], uy = p[j * 3 + 1] - p[i * 3 + 1], uz = p[j * 3 + 2] - p[i * 3 + 2], vx = p[k * 3] - p[i * 3], vy = p[k * 3 + 1] - p[i * 3 + 1], vz = p[k * 3 + 2] - p[i * 3 + 2];
    const N = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], ax = Math.abs(N[0]) >= Math.abs(N[1]) ? (Math.abs(N[0]) >= Math.abs(N[2]) ? 0 : 2) : Math.abs(N[1]) >= Math.abs(N[2]) ? 1 : 2, sg = N[ax] >= 0 ? 1 : -1;
    const v = views.findIndex((c) => c.ax === ax && (c.sg === sg || c.both || (ax === 0 && c.mir)));
    const x = T.map((c) => p[c * 3]);
    if (v >= 0 && ax && views[v].mir && Math.min(...x) < -0.004 && Math.max(...x) > 0.004) {
      for (const side of [1, -1]) {
        const poly = [];
        for (let e = 0; e < 3; e++) {
          const a = T[e], b = T[(e + 1) % 3], xa = x[e] * side, xb = x[(e + 1) % 3] * side;
          if (xa >= 0) poly.push(put(a, v));
          if (xa * xb < 0) poly.push(put(a, v, { j: b, t: xa / (xa - xb) }));
        }
        for (let e = 2; e < poly.length; e++) idx.push(poly[0], poly[e - 1], poly[e]);
      }
    } else for (const c of T) idx.push(put(c, v));
  }
  const m = from.length, nor = new Float32Array(m * 3), M = new Uint8Array(m), ao = new Uint8Array(m);
  from.forEach(([i, j, t], o) => {
    for (let k = 0; k < 3; k++) nor[o * 3 + k] = P.nor[i * 3 + k] * (1 - t) + P.nor[j * 3 + k] * t;
    M[o] = P.mats[i]; ao[o] = P.ao[i] * (1 - t) + P.ao[j] * t;
  });
  return { n: m, was: n, pos: new Float32Array(pos), nor, mats: M, ao, uv: new Float32Array(uv), index: m > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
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
