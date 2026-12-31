// Writes the web game's first-person guns (js/guns.js and the hands in js/player.js) to a JSON file for build_guns.gd:
//   node tools/export_guns.js <repo> <folder with node_modules/three> <out.json>
// Each gun comes as groups (body, mag, bolt, ..., hand) of plain triangles with a colour, roughness and metalness.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, three, out] = process.argv.slice(2);
const dir = path.join(three, 'guns_tmp');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
for (const f of ['player.js', 'guns.js', 'config.js', 'util.js']) fs.copyFileSync(path.join(repo, 'js', f), path.join(dir, f));
fs.writeFileSync(path.join(dir, 'textures.js'), 'export const gunTextures = () => ({}); export const camoTextures = () => ({});');
const THREE = await import(pathToFileURL(path.join(three, 'node_modules/three/build/three.module.js')));
const { buildViewmodel } = await import(pathToFileURL(path.join(dir, 'player.js')));

const round = (v) => Math.round(v * 1e5) / 1e5;
const guns = {};
for (const kind of ['ar', 'smg', 'lmg', 'sniper', 'pistol']) {
  const vm = buildViewmodel(kind);
  vm.group.updateMatrixWorld(true);
  const groups = {};
  const take = (name, root, origin) => {
    const g = { at: origin.toArray().map(round), pos: [], nor: [], col: [], mat: [], idx: [] };
    const inv = new THREE.Matrix4().makeTranslation(-origin.x, -origin.y, -origin.z);
    root.traverse((o) => {
      if (!o.isMesh || o.userData.taken || o.material.transparent || !o.visible || (o.parent && !o.parent.visible)) return;
      o.userData.taken = true;
      const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), n = new THREE.Matrix3().getNormalMatrix(m);
      const P = o.geometry.attributes.position, N = o.geometry.attributes.normal, base = g.pos.length / 3, v = new THREE.Vector3();
      const c = o.material.color.clone().convertLinearToSRGB();
      const sleeve = o.material.roughness === 0.96;
      if (sleeve) c.set(0x5b5a44).convertLinearToSRGB();
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(m); g.pos.push(round(v.x), round(v.y), round(v.z));
        v.fromBufferAttribute(N, i).applyMatrix3(n).normalize(); g.nor.push(round(v.x), round(v.y), round(v.z));
        g.col.push(round(c.r), round(c.g), round(c.b));
        g.mat.push(round(o.material.roughness ?? 1), round(o.material.metalness ?? 0));
      }
      const flip = m.determinant() < 0, I = o.geometry.index, cnt = I ? I.count : P.count;
      for (let i = 0; i < cnt; i += 3) {
        const a = [0, 1, 2].map((k) => base + (I ? I.getX(i + k) : i + k));
        // (Godot's front faces go the other way round)
        g.idx.push(...(flip ? a : [a[0], a[2], a[1]]));
      }
    });
    if (g.idx.length) groups[name] = g;
  };
  const p = new THREE.Vector3();
  vm.forearm.userData.taken = true;
  for (const role of Object.keys(vm.parts)) take(role, vm.parts[role], vm.parts[role].getWorldPosition(p).clone());
  take('hand', vm.lh, vm.lh.getWorldPosition(p).clone());
  take('body', vm.group, new THREE.Vector3());
  vm.forearm.userData.taken = false;
  guns[kind] = { sightY: round(vm.sightY), muzzle: vm.muzzle.position.toArray().map(round), boltTravel: vm.boltTravel, elbow: vm.elbow.toArray(), groups };
  console.log(kind, 'sight', guns[kind].sightY, 'muzzle', guns[kind].muzzle, Object.entries(groups).map(([k, g]) => `${k}:${g.idx.length / 3}`).join(' '));
}
fs.writeFileSync(out, JSON.stringify(guns));
fs.rmSync(dir, { recursive: true });
