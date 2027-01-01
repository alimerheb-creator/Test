// Writes each gun's model (js/guns.js) out for gun_bake.py: node tools/blender/gun_export.mjs <folder>
// One file a gun: its parts (the body and each moving part, in the part's own frame), every corner's place in viewmodel
// metres (x right, y up, -z forward) and its material's number. The launcher under the rifle goes with the rifle
import * as THREE from '../../node_modules/three/build/three.module.js';
import { writeFileSync } from 'node:fs';
import { gunModel } from '../../js/guns.js';
export const PAINTED = ['metal', 'poly', 'fde', 'od', 'dark', 'rubber', 'tan', 'olive', 'wood', 'white'];
const KINDS = ['ar', 'smg', 'lmg', 'sniper', 'pistol', 'shotgun', 'rpg', 'ugl', 'stinger', 'kornet'];
const M = new Proxy({}, { get: (t, k) => t[k] || (t[k] = Object.assign(new THREE.MeshBasicMaterial(), { name: k })) });
const dump = (group, skip) => {
  const pos = [], tri = [], mat = [];
  for (const o of group.children) {
    if (!o.isMesh || skip.includes(o) || !PAINTED.includes(o.material.name)) continue;
    o.updateMatrix(); const g = o.geometry, P = g.attributes.position, b = pos.length / 3, v = new THREE.Vector3(), k = PAINTED.indexOf(o.material.name);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrix); pos.push(+v.x.toFixed(6), +v.y.toFixed(6), +v.z.toFixed(6)); mat.push(k); }
    if (g.index) for (let i = 0; i < g.index.count; i++) tri.push(g.index.getX(i) + b); else for (let i = 0; i < P.count; i++) tri.push(i + b);
  }
  return { pos, tri, mat };
};
const model = (kind) => {
  const g = new THREE.Group(), parts = {};
  const part = (gr, ps, role, x, y, z, rx = 0) => { const p = new THREE.Group(); p.position.set(x, y, z); p.rotation.x = rx; p.userData.base = p.position.clone(); p.userData.rx = rx; gr.add(p); ps[role] = p; return p; };
  const a = gunModel(kind, { g, parts, M, part }), out = { body: dump(g, []) };
  for (const [k, p] of Object.entries(parts)) out[k] = Object.assign(dump(p, []), { at: p.position.toArray(), rx: p.userData.rx });
  return { a, out };
};
const all = Object.fromEntries(KINDS.map((k) => [k, model(k)]));
// what the launcher adds to the rifle: its corners that the rifle hasn't got
const key = (d, i) => d.pos.slice(i * 3, i * 3 + 3).map((v) => Math.round(v * 20000)).join(), rifle = new Set(); { const d = all.ar.out.body; for (let i = 0; i < d.mat.length; i++) rifle.add(key(d, i)); }
{ const d = all.ugl.out.body, T = []; for (let t = 0; t < d.tri.length; t += 3) if (![0, 1, 2].every((j) => rifle.has(key(d, d.tri[t + j])))) T.push(d.tri[t], d.tri[t + 1], d.tri[t + 2]); all.ar.out.m203 = { pos: d.pos, mat: d.mat, tri: T }; }
for (const k of KINDS) if (k !== 'ugl') { writeFileSync(`${process.argv[2]}/${k}.gun.json`, JSON.stringify({ mats: PAINTED, parts: all[k].out })); const P = Object.entries(all[k].out).map(([n, d]) => `${n} ${d.tri.length / 3}`).join(', '); let lo = [9, 9, 9], hi = [-9, -9, -9]; const d = all[k].out.body; for (let i = 0; i < d.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], d.pos[i]); hi[i % 3] = Math.max(hi[i % 3], d.pos[i]); } console.log(k, P, 'size', hi.map((v, i) => Math.round((v - lo[i]) * 1000)).join('x')); }
