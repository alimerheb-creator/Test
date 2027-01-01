// The surface of the guns in your hands: worn edges, seams, screws, engraved markings and the grips' stipple, painted in
// Blender for this game (tools/blender/gun_bake.py, gun_art.py; the pictures are in gunart.js). Each gun's pieces become one
// mesh in one material (and one for each moving part), so a painted gun is fewer draw calls than a plain one: every corner
// carries its own colour, metalness and roughness, and the picture goes over them.
import * as THREE from 'three';
import { GUN_ART } from './gunart.js';
import { layPaint } from './paint.js';

const SOLID = ['metal', 'poly', 'fde', 'od', 'dark', 'rubber', 'tan', 'olive', 'wood', 'white'];
const mats = new Map(), used = [];
// What the metals look like under the picture (colour, metalness, roughness); the rest are as the game's gun materials say
const LOOK = { metal: [new THREE.Color(0x484a4e), 0.55, 0.5], dark: [new THREE.Color(0x26272a), 0.8, 0.42], poly: [new THREE.Color(0x232425), 0, 0.68], olive: [new THREE.Color(0x4a5139), 0, 0.78], od: [new THREE.Color(0x3f4434), 0, 0.74], wood: [new THREE.Color(0x553722), 0, 0.5] };
const look = (k, M) => LOOK[k] || (LOOK[k] = [M[k].color.clone(), M[k].metalness, M[k].roughness]);
// Low graphics: half-size pictures and no relief
let low = false;
export function gunQuality(q) { if ((q === 'low') !== low) { low = q === 'low'; for (const m of mats.values()) m.dispose(); mats.clear(); used.length = 0; } }
// A gun's pictures are read when it's first taken in hand (plain until then, a frame or two)
const blank = (css) => { const c = document.createElement('canvas'); c.width = c.height = 4; const x = c.getContext('2d'); x.fillStyle = css; x.fillRect(0, 0, 4, 4); return c; };
const shrink = (im) => { const c = document.createElement('canvas'); c.width = im.width >> 1; c.height = im.height >> 1; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c; };
function picture(url, css, half) {
  const t = new THREE.Texture(blank(css)), im = new Image();
  t.needsUpdate = true;
  im.onload = () => { t.dispose(); t.image = half ? shrink(im) : im; t.anisotropy = 4; t.needsUpdate = true; };
  im.src = url;
  return t;
}
function build(kind, low, finish = null) {
  const A = GUN_ART[kind], base = finish && gunMaterial(kind, low);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.5 });
  const pic = base ? base.userData.pic : picture(A.finish, 'rgb(153,0,128)', low);
  if (!low) { m.normalMap = base ? base.normalMap : picture(A.relief, '#8080ff'); m.normalScale.set(0.9, 0.9); }
  m.userData.gunPaint = { kind, finish: (o) => build(kind, low, o) };
  m.userData.pic = pic;
  const U = { gunMap: { value: pic } }, gold = finish && finish.gold;
  if (finish && finish.map) U.skinMap = { value: finish.map };
  if (gold) { m.envMap = finish.env || null; m.envMapIntensity = 1.1; }
  const skin = !!U.skinMap;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 mr; varying vec2 vMR; varying vec2 vGun; varying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMR = mr; vGun = uv; vAt = position;');
    // (pf: how light, how worn, how shiny; wear shows bright metal on metal, and only scuffs on polymer)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vMR; varying vec2 vGun; varying vec3 vAt; uniform sampler2D gunMap;${skin ? ' uniform sampler2D skinMap;' : ''}`)
      .replace('#include <color_fragment>', `
        vec3 pf = texture2D(gunMap, vGun).rgb; float gSteel = step(0.25, vMR.x), gWorn = smoothstep(0.16, 0.62, pf.g), gBare = gWorn * gSteel;
        vec3 gCol = vColor;
        ${skin ? 'vec3 gn = abs(cross(dFdx(vAt), dFdy(vAt))); gCol = texture2D(skinMap, 12.5 * (gn.x > max(gn.y, gn.z) ? vAt.zy : gn.y > gn.z ? vAt.xz : vAt.xy)).rgb * (0.75 + min(0.25, sqrt(max(vColor.g, 0.0))));' : ''}
        ${gold ? 'gCol = vec3(0.694, 0.398, 0.042); gBare = 0.0;' : ''}
        gCol *= min(pf.r, 0.8) * 1.6667;
        gCol = mix(gCol, mix(gCol * 1.55 + 0.012, vec3(0.46, 0.45, 0.43), gSteel), ${gold ? '0.0' : 'max(gBare, gWorn * 0.55)'});
        gCol = mix(gCol, vec3(0.55, 0.54, 0.5), clamp((pf.r - 0.79) * 5.5, 0.0, 1.0) * 0.92);   // (white paint in the engraving)
        diffuseColor.rgb = gCol;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = ${gold ? '0.24 + 0.2 * (1.0 - pf.b)' : `mix(clamp(${skin ? 'max(vMR.y, 0.6)' : 'vMR.y'} * (1.3 - 0.6 * pf.b), 0.16, 1.0), 0.3, gBare)`};`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = ${gold ? '1.0' : `mix(${skin ? 'min(vMR.x, 0.15)' : 'vMR.x'}, 0.92, gBare)`};`);
  };
  m.customProgramCacheKey = () => 'gun' + (low ? '' : '-r') + (skin ? '-s' : '') + (gold ? '-g' : '');
  return m;
}
function gunMaterial(kind, low) {
  const k = kind + low;
  if (!mats.has(k)) mats.set(k, build(kind, low));
  return mats.get(k);
}
// Only the last few guns used keep their pictures on the graphics card (an older one's go back up when it's taken out again)
export function useGun(vm) {
  const m = vm && vm.painted;
  if (!m) return;
  const at = used.indexOf(m);
  if (at >= 0) used.splice(at, 1);
  used.unshift(m);
  while (used.length > 4) { const o = used.pop(); o.userData.pic.dispose(); if (o.normalMap) o.normalMap.dispose(); }
}

// Joins the gun's pieces and paints them. g: the gun's group, parts: its moving parts, M: the game's gun materials.
// Returns the material (null: no picture for this gun, left as it was)
export function paintGun(kind, g, parts, M) {
  const A = GUN_ART[kind === 'ugl' ? 'ar' : kind];
  if (!A) return null;
  const mat = gunMaterial(kind === 'ugl' ? 'ar' : kind, low), solid = new Map(SOLID.map((k, i) => [M[k], i])), nm = new THREE.Matrix3(), all = SOLID.map((k) => { const [c, me, ro] = look(k, M); return [c.r, c.g, c.b, me * 255, ro * 255]; });
  // one part's pieces, in one set of corners laid out on the picture
  const lay = (group, part, list) => {
    list = list.filter((o) => o.isMesh && !o.children.length && solid.has(o.material));
    if (!list.length) return null;
    let n = 0, ni = 0;
    for (const o of list) { const c = o.geometry.attributes.position.count; n += c; ni += o.geometry.index ? o.geometry.index.count : c; }
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), ids = new Uint8Array(n), index = new Uint32Array(ni);
    let at = 0, t = 0;
    for (const o of list) {
      o.updateMatrix(); nm.getNormalMatrix(o.matrix);
      const geo = o.geometry, P = geo.attributes.position, p = P.array, q = geo.attributes.normal.array, e = o.matrix.elements, f = nm.elements;
      for (let i = 0, k = 0, w = at * 3; i < P.count; i++, k += 3, w += 3) {
        const x = p[k], y = p[k + 1], z = p[k + 2], a = q[k], b = q[k + 1], c = q[k + 2];
        pos[w] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[w + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[w + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        const r = f[0] * a + f[3] * b + f[6] * c, s = f[1] * a + f[4] * b + f[7] * c, t = f[2] * a + f[5] * b + f[8] * c, l = 1 / (Math.sqrt(r * r + s * s + t * t) || 1);
        nor[w] = r * l; nor[w + 1] = s * l; nor[w + 2] = t * l;
      }
      ids.fill(solid.get(o.material), at, at + P.count);
      if (geo.index) { const I = geo.index.array; for (let i = 0; i < I.length; i++) index[t++] = I[i] + at; } else for (let i = 0; i < P.count; i++) index[t++] = at + i;
      at += P.count; group.remove(o);
    }
    return layPaint(A, part, { pos, nor, mats: ids, index }) || { pos, nor, mats: ids, index, n, uv: new Float32Array(n * 2) };
  };
  const join = (group, sets) => {
    sets = sets.filter(Boolean);
    if (!sets.length) return;
    const n = sets.reduce((a, q) => a + q.n, 0), F = (k) => new Float32Array(n * k), pos = F(3), nor = F(3), uv = F(2), col = F(3), mr = new Uint8Array(n * 2), idx = new (n > 65535 ? Uint32Array : Uint16Array)(sets.reduce((a, q) => a + q.index.length, 0));
    let at = 0, t = 0;
    for (const q of sets) {
      pos.set(q.pos, at * 3); nor.set(q.nor, at * 3); uv.set(q.uv, at * 2);
      for (let i = 0, w = at * 3, u = at * 2; i < q.n; i++) { const c = all[q.mats[i]]; col[w++] = c[0]; col[w++] = c[1]; col[w++] = c[2]; mr[u++] = c[3]; mr[u++] = c[4]; }
      for (let i = 0; i < q.index.length; i++) idx[t++] = q.index[i] + at;
      at += q.n;
    }
    const geo = new THREE.BufferGeometry();
    for (const [k, a, s, u] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3], ['mr', mr, 2, true]]) geo.setAttribute(k, new THREE.BufferAttribute(a, s, !!u));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    group.add(new THREE.Mesh(geo, mat));
  };
  const own = [...g.children];
  join(g, [lay(g, 'body', own.filter((o) => !o.userData.zone)), lay(g, 'm203', own.filter((o) => o.userData.zone))]);
  for (const o of own) if (o.isGroup) join(o, [lay(o, Object.keys(parts).find((k) => parts[k] === o) || o.userData.role || 'body', [...o.children])]);
  return mat;
}
