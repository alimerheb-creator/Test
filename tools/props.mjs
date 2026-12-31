// Makes js/props.js: photo-scanned things that stand about the maps, from Poly Haven (polyhaven.com, CC0: free for any
// use), cut down from tens of thousands of triangles to a few hundred each.
//   node tools/props.mjs <folder with the downloaded glTF models> <folder of the meshoptimizer package>
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
const [, , dir, mo] = process.argv;
const { MeshoptSimplifier: M } = await import(pathToFileURL(join(mo, 'meshopt_simplifier.js')).href);
await M.ready;
M.useExperimentalFeatures = true;
const here = dirname(fileURLToPath(import.meta.url));
// tris: about how many to keep; pic: the width of its picture; grey, light: take the colour out, so the game can paint it
const WANT = {
  barrier: { from: 'concrete_road_barrier_02', tris: 260, pic: 512 },
  car: { from: 'covered_car', tris: 900, pic: 512, max: 1 },
  barrel: { from: 'Barrel_01', tris: 260, pic: 256, grey: 0.12, light: 2.2, max: 1 },
  tyre: { from: 'old_tyre', tris: 240, pic: 256 },
  chest: { from: 'wooden_military_crate', tris: 420, pic: 512, max: 1 },
};
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
let out = '';
for (const [name, w] of Object.entries(WANT)) {
  const d = join(dir, w.from), g = JSON.parse(readFileSync(join(d, w.from + '.gltf'), 'utf8')), bin = readFileSync(join(d, g.buffers[0].uri));
  const read = (k) => {
    const a = g.accessors[k], v = g.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
    const at = (v.byteOffset || 0) + (a.byteOffset || 0), sz = T.BYTES_PER_ELEMENT;
    if (v.byteStride && v.byteStride !== n * sz) throw new Error('interleaved');
    return new T(bin.buffer.slice(bin.byteOffset + at, bin.byteOffset + at + a.count * n * sz));
  };
  const P = [], N = [], U = [], I = [];
  for (const node of g.nodes) {
    if (node.mesh === undefined) continue;
    const t = node.translation || [0, 0, 0], q = node.rotation || [0, 0, 0, 1], s = node.scale || [1, 1, 1];
    const rot = ([x, y, z]) => { const [a, b, c, e] = q, ix = e * x + b * z - c * y, iy = e * y + c * x - a * z, iz = e * z + a * y - b * x, iw = -a * x - b * y - c * z; return [ix * e - iw * a - iy * c + iz * b, iy * e - iw * b - iz * a + ix * c, iz * e - iw * c - ix * b + iy * a]; };
    for (const pr of g.meshes[node.mesh].primitives) {
      const p = read(pr.attributes.POSITION), n = read(pr.attributes.NORMAL), u = read(pr.attributes.TEXCOORD_0), ix = read(pr.indices), base = P.length / 3;
      for (let i = 0; i < p.length; i += 3) { const v = rot([p[i] * s[0], p[i + 1] * s[1], p[i + 2] * s[2]]); P.push(v[0] + t[0], v[1] + t[1], v[2] + t[2]); N.push(...rot([n[i], n[i + 1], n[i + 2]])); }
      for (const v of u) U.push(v); for (const v of ix) I.push(v + base);
    }
  }
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
  // standing on 0, centred
  const c = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2], size = hi.map((v, i) => v - lo[i]);
  const attr = new Float32Array(P.length / 3 * 5);
  for (let i = 0; i < P.length / 3; i++) attr.set([N[i * 3], N[i * 3 + 1], N[i * 3 + 2], U[i * 2], U[i * 2 + 1]], i * 5);
  const pos = Float32Array.from(P), idx = Uint32Array.from(I);
  let [ix, err] = M.simplifyWithAttributes(idx, pos, 3, attr, 5, [0.25, 0.25, 0.25, 0.6, 0.6], null, w.tris * 3, w.max || 0.2, w.max ? ['Prune', 'Permissive'] : []);
if (ix.length > w.tris * 3 * 1.35) console.log(name, 'would not go lower than', ix.length / 3);
  const map = new Map(), qp = [], qn = [], qu = [], qi = [];
  const big = Math.max(...size);
  for (const i of ix) {
    let j = map.get(i);
    if (j === undefined) {
      map.set(i, j = map.size);
      for (let k = 0; k < 3; k++) { qp.push(Math.round((P[i * 3 + k] - c[k]) / big * 32767)); qn.push(Math.round(N[i * 3 + k] * 127)); }
      qu.push(Math.round(U[i * 2] * 8192), Math.round((1 - U[i * 2 + 1]) * 8192));
    }
    qi.push(j);
  }
  if (Math.max(...qu) > 32767 || Math.min(...qu) < -32768) throw new Error('uv');
  const pics = {};
  for (const [k, uri] of [['map', '_diff_'], ['nor', '_nor_gl_']]) {
    const f = g.images.find((m) => m.uri.includes(uri)).uri;
    const r = spawnSync('python3', ['-I', '-c', `import sys,io,base64\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert('RGB').resize((${k === 'nor' ? w.pic / 2 : w.pic},)*2,Image.LANCZOS)${k === 'map' && w.grey ? `;from PIL import ImageEnhance as E;im=E.Brightness(E.Color(im).enhance(${w.grey})).enhance(${w.light})` : ''};f=io.BytesIO();im.save(f,'WEBP',quality=${k === 'nor' ? 80 : 78},method=6);print(base64.b64encode(f.getvalue()).decode(),end='')`, join(d, f)], { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status) throw new Error(r.stderr); pics[k] = 'data:image/webp;base64,' + r.stdout;
  }
  const o = { size: size.map((v) => +v.toFixed(3)), big: +big.toFixed(4), p: b64(Int16Array.from(qp)), n: b64(Int8Array.from(qn)), u: b64(Int16Array.from(qu)), i: b64(Uint16Array.from(qi)), ...pics };
  const js = `  ${name}: ${JSON.stringify(o)},\n`; out += js;
  console.log(name, idx.length / 3, '->', qi.length / 3, 'triangles,', map.size, 'points, error', err.toFixed(3), 'size', o.size.join(' x '), (js.length / 1024) | 0, 'KB');
}
writeFileSync(join(here, '..', 'js', 'props.js'), `// Photo-scanned things that stand about the maps, all from Poly Haven (polyhaven.com), free for any use (CC0). Made by\n// tools/props.mjs. p: points, n: normals, u: picture coordinates, i: triangles, map and nor: pictures\nexport const PROPS = {\n${out}};\n`);
