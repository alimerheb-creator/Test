// First-person player controller: look/move/stances/slide, shooting, gadgets, viewmodels,
// interaction (revive, enter tank), tank driving camera, and the death camera.
import * as THREE from 'three';
import { MOVE, PLAY_HALF, SCORE, RULES } from './config.js';
import { clamp, lerp, rand, wrapAngle, yawTo, dirFromAngles } from './util.js';
import { gunTextures, camoTextures, photoTex } from './textures.js';
import { paintGun, useGun } from './gunpaint.js';
import { Hand, setBareHands } from './hands.js';
import { gunModel } from './guns.js';

const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _m = new THREE.Vector3(), _bs = new THREE.Vector3();
const _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _pc = new THREE.Vector3();
// Reload animation anchors, in gun space: the pouch (off screen, low left), the hand's grip on a magazine,
// and where the hand waits below a shotgun's loading port
const POUCH = new THREE.Vector3(-0.1, -0.36, 0.1);
const GRAB = new THREE.Vector3(-0.035, -0.035, 0);
const PORT_BELOW = new THREE.Vector3(-0.01, -0.06, 0.03);
// Gun pose while reloading: roll the magwell toward the camera, raise it toward the centre [rz, rx, ry, x, y, z]
const RELOAD_POSE = [-0.5, 0.1, 0.2, -0.14, 0.12, -0.02];
const RELOAD_POSES = { pistol: [-0.3, -0.15, 0.1, -0.1, 0.06, 0.04] };
const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const seg = (p, a, b) => ease((p - a) / (b - a));

// ---------------------------------------------------------------- viewmodel construction
const VM_MATS = {};
const GLOVE = 0x75634a;
// steel and polymer get the grain textures and catch the sky in their reflections
function gunMaterial(color, metalness, roughness, emissive) {
  const T = gunTextures(), steel = metalness >= 0.3;
  const m = new THREE.MeshStandardMaterial({ color, metalness: steel ? Math.max(metalness, 0.6) : metalness, roughness: Math.min(1, roughness * 1.25), emissive: emissive ?? 0x000000, emissiveIntensity: emissive != null ? 1.5 : 0 });
  m.normalMap = steel ? T.metalN : T.polyN;
  // (a light grain: a strong one turns smooth polymer and anodised steel into stone)
  m.normalScale.set(0.22, 0.22);
  m.roughnessMap = steel ? T.metalR : T.polyR;
  return m;
}
function vmMats() {
  if (VM_MATS.metal) return VM_MATS;
  VM_MATS.metal = gunMaterial(0x44474c, 0.3, 0.45);
  VM_MATS.poly = gunMaterial(0x2c2e31, 0.05, 0.7);
  VM_MATS.tan = new THREE.MeshStandardMaterial({ color: 0x8a7a5c, roughness: 0.8 });
  VM_MATS.olive = new THREE.MeshStandardMaterial({ color: 0x55603f, roughness: 0.8 });
  // the launchers' olive drab tubes
  VM_MATS.od = gunMaterial(0x3d4333, 0.05, 0.72);
  // flat dark earth polymer: the furniture of the rifles
  VM_MATS.fde = gunMaterial(0x7b6a4f, 0.05, 0.62);
  // coyote tactical gloves with dark cuffs and palms; camouflage sleeves (a mod's plain uniform colour replaces it)
  const camo = camoTextures();
  VM_MATS.glove = new THREE.MeshStandardMaterial({ color: GLOVE, roughness: 0.82, normalMap: camo.normal, normalScale: new THREE.Vector2(0.5, 0.5) });
  // the hands on the guns (hands.js): its picture is the glove's shade, its leather and its stitching
  VM_MATS.hand = new THREE.MeshStandardMaterial({ color: GLOVE, map: photoTex('glove'), roughness: 0.84, normalMap: photoTex('gloveN', false) });
  VM_MATS.hand.color.multiplyScalar(1.35);
  VM_MATS.palm = new THREE.MeshStandardMaterial({ color: 0x262624, roughness: 0.9 });
  VM_MATS.sleeve = new THREE.MeshStandardMaterial({ color: 0xffffff, map: camo.map, normalMap: camo.normal, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.96 });
  VM_MATS.lens = new THREE.MeshBasicMaterial({ color: 0x7fc4a8, transparent: true, opacity: 0.14, depthWrite: false });
  VM_MATS.dot = new THREE.MeshBasicMaterial({ color: 0xff3020 });
  VM_MATS.blade = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.25, metalness: 0.9 });
  VM_MATS.dark = new THREE.MeshStandardMaterial({ color: 0x0e0f10, roughness: 0.6, metalness: 0.2 });
  for (const k of ['glove', 'hand', 'palm', 'sleeve']) VM_MATS[k].userData.arms = true;     // (your arms, not the gun: the armory's finishes leave them alone)
  VM_MATS.rubber = new THREE.MeshStandardMaterial({ color: 0x1b1b1c, roughness: 0.95 });
  VM_MATS.optic = new THREE.MeshStandardMaterial({ color: 0x14202c, roughness: 0.04, metalness: 0.9, envMapIntensity: 2 });
  // a cartridge's brass case and copper bullet (polished: the armory's finishes leave them alone)
  VM_MATS.brass = new THREE.MeshStandardMaterial({ color: 0xc9a14a, roughness: 0.11, metalness: 0.85 });
  VM_MATS.copper = new THREE.MeshStandardMaterial({ color: 0xb8734a, roughness: 0.11, metalness: 0.85 });
  // the RPG's varnished wooden heat guards and grip; the white dots of a pistol's sights
  VM_MATS.wood = new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.5, metalness: 0 });
  VM_MATS.white = new THREE.MeshStandardMaterial({ color: 0xe8e6dc, roughness: 0.5 });
  return VM_MATS;
}

// A box with rounded edges (the highlights running along them are what make a part look machined instead of
// blocky), its UVs in metres so the grain is the same size on every part. Cached by size
const _rbCache = new Map();
function roundedBox(sx, sy, sz, k = 0.2, rmax = 0.006) {
  const key = `${sx}|${sy}|${sz}|${k}|${rmax}`;
  let geo = _rbCache.get(key);
  if (geo) return geo;
  const r = Math.min(Math.min(sx, sy, sz) * k, rmax), h = [sx / 2, sy / 2, sz / 2], inner = h.map((v) => v - r);
  geo = new THREE.BoxGeometry(sx, sy, sz, 3, 3, 3);
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, c = [0, 0, 0], d = [0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    c[0] = pos.getX(i); c[1] = pos.getY(i); c[2] = pos.getZ(i);
    const ax = Math.abs(nor.getX(i)) > 0.5 ? 0 : Math.abs(nor.getY(i)) > 0.5 ? 1 : 2;
    let l2 = 0;
    for (let a = 0; a < 3; a++) {
      if (a !== ax && Math.abs(Math.abs(c[a]) - h[a]) > 1e-7) c[a] = Math.sign(c[a]) * inner[a]; // the inner grid lines go to where the rounding starts
      const cl = Math.max(-inner[a], Math.min(inner[a], c[a]));
      d[a] = c[a] - cl; c[a] = cl; l2 += d[a] * d[a];
    }
    const l = Math.sqrt(l2) || 1;
    pos.setXYZ(i, c[0] + (d[0] / l) * r, c[1] + (d[1] / l) * r, c[2] + (d[2] / l) * r);
    nor.setXYZ(i, d[0] / l, d[1] / l, d[2] / l);
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    uv.setXY(i, p[ax === 0 ? 2 : 0] * 12.5, p[ax === 1 ? 2 : 1] * 12.5);
  }
  _rbCache.set(key, geo);
  return geo;
}

function box(g, mat, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(mat === VM_MATS.glove || mat === VM_MATS.palm ? roundedBox(sx, sy, sz, 0.42, 0.02) : roundedBox(sx, sy, sz), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  g.add(m);
  return m;
}
// a sleeve along +z from the wrist (z = -0.5, narrow) to the elbow (z = 0.5), scaled to its length
// A sleeve one metre long toward +z, drawn to its length: gathered at the glove's cuff, a few folds, wider at the elbow
let _sleeveGeo = null;
function SLEEVE_GEO() {
  if (_sleeveGeo) return _sleeveGeo;
  const prof = [[0.0005, 0.006], [0.02, 0.006], [0.0285, 0], [0.0335, 0.012], [0.0335, 0.05], [0.0355, 0.075], [0.0345, 0.11], [0.037, 0.16], [0.036, 0.22], [0.039, 0.3], [0.0385, 0.45], [0.042, 0.6], [0.045, 1]];
  _sleeveGeo = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z - 0.5)), 20).rotateX(Math.PI / 2);
  return _sleeveGeo;
}
function sleeve(g, a, b) {
  const m = new THREE.Mesh(SLEEVE_GEO(), vmMats().sleeve);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.scale.z = a.distanceTo(b);
  m.lookAt(b);
  g.add(m);
  return m;
}
function limb(g, mat, a, b, t) {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = d.length();
  const m = new THREE.Mesh(roundedBox(t, t, len, 0.45, 0.04), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.lookAt(b);
  g.add(m);
  return m;
}

// Open-frame reflex sight centred on (0, y); the aiming dot itself is drawn by the HUD
function reflex(g, M, y, z, w = 0.042, h = 0.036) {
  box(g, M.poly, w + 0.006, 0.014, 0.07, 0, y - h / 2 - 0.007, z);
  box(g, M.poly, 0.005, h, 0.014, -w / 2, y, z - 0.022);
  box(g, M.poly, 0.005, h, 0.014, w / 2, y, z - 0.022);
  box(g, M.poly, w + 0.006, 0.005, 0.014, 0, y + h / 2, z - 0.022);
  box(g, M.lens, w - 0.004, h - 0.002, 0.002, 0, y, z - 0.022);
}

const _wrist = new THREE.Vector3(), _fdir = new THREE.Vector3(), _zAxis = new THREE.Vector3(0, 0, 1);
function placeForearm(vm) {
  const f = vm.forearm;
  _wrist.copy(vm.hand.wrist).add(vm.hand.position).add(vm.lh.position);
  _fdir.subVectors(vm.elbow, _wrist);
  const len = _fdir.length();
  f.position.copy(_wrist).addScaledVector(_fdir, 0.5);
  f.quaternion.setFromUnitVectors(_zAxis, _fdir.divideScalar(len));
  f.scale.set(1, 1, len);
}

// Where the hands go, measured on the gun itself (so they fit the mods' guns too): the front of the pistol grip, and the
// underside of whatever the left hand holds and how wide it is
const _ray = new THREE.Raycaster();
function holds(g, parts, { gripZ, foreZ, foreY }) {
  g.updateMatrixWorld(true);
  const moving = new Set(['mag', 'bolt', 'slide', 'cover'].map((k) => parts[k])), solid = [];
  const walk = (o) => { if (moving.has(o)) return; if (o.isMesh && !o.material.transparent) solid.push(o); for (const c of o.children) walk(c); };
  walk(g);
  const hit = (x, y, z, dx, dy, dz, ok) => {
    _ray.ray.origin.set(x, y, z); _ray.ray.direction.set(dx, dy, dz); _ray.far = 0.3;
    for (const h of _ray.intersectObjects(solid, false)) if (ok(h.point)) return h.point;
    return null;
  };
  const front = hit(0, -0.09, gripZ - 0.13, 0, 0, 1, (p) => p.z > gripZ - 0.06 && p.z < gripZ + 0.005);
  let under = null, half = 0;
  for (const x of [-0.012, 0, 0.012]) { const p = hit(x, foreY - 0.15, foreZ, 0, 1, 0, (q) => Math.abs(q.y - foreY) < 0.045); if (p) under = Math.min(under ?? 9, p.y); }
  if (under != null) for (const d of [-0.03, 0, 0.03]) { const p = hit(-0.2, under + 0.02, foreZ + d, 1, 0, 0, (q) => q.x < 0); if (p) half = Math.max(half, -p.x); }
  return { grip: front ? front.z - 0.001 : gripZ - 0.046, under: under ?? foreY - 0.005, half };
}

// A moving part (magazine, bolt, slide, pump, feed cover) that the reload animation can move
function part(g, parts, role, x, y, z, rx = 0) {
  const p = new THREE.Group();
  p.position.set(x, y, z);
  p.rotation.x = rx;
  p.userData.base = p.position.clone();
  p.userData.rx = rx;
  g.add(p);
  parts[role] = p;
  return p;
}

function buildViewmodel(kind) {
  const M = vmMats();
  const g = new THREE.Group();
  const parts = {};
  let sightY = 0.08, muzzleZ = -0.6, muzzleY = 0.005;
  let gripZ = 0.07, foreZ = -0.3, foreY = -0.035;
  const offset = new THREE.Vector3();
  let hands = null;   // where both hands lie under a thing carried on the palms
  // Where the left hand grabs the charging handle / loads shells, and how far the bolt travels back
  let charge = null, port = null, boltTravel = 0.07;
  // the guns modelled in detail (guns.js)
  const a = gunModel(kind, { g, parts, M, part });
  if (a) {
    const painted = paintGun(kind, g, parts, M);
    const vm = finishViewmodel(g, parts, { kind, sightY: a.sightY, muzzleY: a.muzzleY, muzzleZ: a.muzzleZ, gripZ: a.gripZ, foreZ: a.foreZ, foreY: a.foreY,
      offset: a.offset || offset, charge: a.charge || null, port: a.port || null, boltTravel: a.boltTravel ?? boltTravel });
    vm.eject = a.eject || null;
    vm.painted = painted;
    // (how far in front of the eye the gun sits when aiming: a stock long enough to reach the cheek sits closer)
    if (a.adsZ) vm.adsZ = a.adsZ;
    if (parts.cover && a.coverOpen) parts.cover.userData.open = a.coverOpen;
    return vm;
  }
  switch (kind) {
    case 'crate':
      box(g, M.olive, 0.42, 0.26, 0.3, -0.12, -0.08, -0.12);
      box(g, M.tan, 0.43, 0.05, 0.31, -0.12, -0.05, -0.12);
      sightY = 0.25; muzzleZ = -0.3; foreZ = -0.12; foreY = -0.06; offset.set(-0.04, -0.02, -0.1);
      hands = { right: [0.053, -0.21, -0.1], left: [-0.293, -0.21, -0.1] };
      break;
    case 'c4':
      box(g, M.tan, 0.14, 0.05, 0.1, 0, -0.02, -0.05);
      box(g, M.poly, 0.03, 0.03, 0.03, 0.03, 0.01, -0.05);
      box(g, M.dot, 0.012, 0.01, 0.012, 0.03, 0.03, -0.05);
      sightY = 0.12; muzzleZ = -0.12; foreZ = -0.2; foreY = -0.1;
      hands = { right: [0.034, -0.045, -0.03], left: [-0.034, -0.045, -0.06] };
      break;
  }
  return finishViewmodel(g, parts, { kind, sightY, muzzleY, muzzleZ, gripZ, foreZ, foreY, offset, charge, port, boltTravel, hands });
}

export { buildViewmodel };

// The fixed parts of a viewmodel (everything but the moving parts, the left hand and the forearm) merged into one
// mesh per material: dozens of little rail teeth and screws cost one draw call instead of one each
const _mm = new THREE.Matrix4(), _mn = new THREE.Matrix3();
function mergeStatic(g, keep) {
  const groups = new Map();
  for (const o of [...g.children]) {
    if (!o.isMesh || o === keep || o.material.transparent || o.children.length || o.material.userData.gunPaint) continue;
    if (!groups.has(o.material)) groups.set(o.material, []);
    groups.get(o.material).push(o);
  }
  for (const [mat, list] of groups) {
    if (list.length < 2) continue;
    const pos = [], nor = [], uv = [], idx = [];
    for (const o of list) {
      o.updateMatrix();
      _mm.copy(o.matrix); _mn.getNormalMatrix(_mm);
      const geo = o.geometry, P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, base = pos.length / 3;
      const v = new THREE.Vector3();
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(_mm); pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(N, i).applyMatrix3(_mn).normalize(); nor.push(v.x, v.y, v.z);
        uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
      }
      if (geo.index) for (let i = 0; i < geo.index.count; i++) idx.push(geo.index.getX(i) + base);
      else for (let i = 0; i < P.count; i++) idx.push(base + i);
      g.remove(o);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    out.setIndex(idx);
    g.add(new THREE.Mesh(out, mat));
  }
}

// Hands, forearms, the carried shotgun shell and the muzzle point, shared by built-in and modded guns
function finishViewmodel(g, parts, o) {
  const M = vmMats();
  const { kind, sightY, muzzleY, muzzleZ, gripZ, foreZ, foreY, offset, charge, port, boltTravel, hands } = o;
  // Hands and forearms reaching back out of frame. The left hand is its own group so it can
  // reach for magazines, charging handles and shells.
  const at = hands ? null : holds(g, parts, o), two = kind === 'pistol' || foreZ > 0;
  const rightHold = hands ? 'tray' : 'grip', right = new Hand(M.hand, false, rightHold);
  if (hands) right.position.fromArray(hands.right); else right.position.z = at.grip;
  g.add(right);
  const rw = right.wrist.clone().add(right.position);
  sleeve(g, rw, new THREE.Vector3(0.1, -0.16, 0.3).normalize().multiplyScalar(0.34).add(rw));
  const lhBase = new THREE.Vector3(0.0, foreY, foreZ);
  const lh = new THREE.Group();
  lh.position.copy(lhBase);
  // round the handguard from below, the thumb along the near side; or round the other hand on a pistol
  const hold = two ? 'wrap' : hands ? 'tray' : at.half > 0.032 ? 'wide' : 'fore';
  const hand = new Hand(M.hand, true, hold);
  const held = hands ? new THREE.Vector3().fromArray(hands.left).sub(lhBase) : new THREE.Vector3(0, two ? -foreY : at.under - foreY, two ? at.grip - foreZ : 0);
  hand.position.copy(held);
  lh.add(hand);
  // The forearm runs from the wrist to an elbow that stays put (out to the left, as you hold a rifle), so it
  // stretches as the hand moves: a sleeve wider at the elbow
  const forearm = new THREE.Mesh(SLEEVE_GEO(), M.sleeve);
  g.add(forearm);
  const elbow = new THREE.Vector3(hands ? hands.left[0] - 0.14 : -0.22, hands ? -0.42 : -0.34, Math.max(0.15, two ? 0.46 : foreZ + 0.44));
  g.add(lh);
  // A shotgun shell the left hand carries while loading
  const shell = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.05, 8), new THREE.MeshStandardMaterial({ color: 0xa3261e, roughness: 0.6 }));
  const brass = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.014, 8), new THREE.MeshStandardMaterial({ color: 0xc9a14a, roughness: 0.35, metalness: 0.8 }));
  brass.position.y = -0.03;
  shell.add(hull, brass);
  shell.rotation.x = Math.PI / 2;
  shell.position.set(0.0, 0.028, -0.012);
  shell.visible = false;
  lh.add(shell);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, muzzleY, muzzleZ);
  g.add(muzzle);
  let magHold = 'mag'; const magAt = new THREE.Vector3();
  if (parts.mag) {
    g.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(parts.mag);
    parts.mag.userData.len = bb.max.y - bb.min.y;
    // how the left hand takes it: round its lower half, or under a belt box
    const c = bb.getCenter(new THREE.Vector3()).sub(parts.mag.position), box = bb.max.x - bb.min.x > 0.05;
    magHold = box ? 'wide' : 'mag';
    magAt.set(c.x, box ? bb.min.y - parts.mag.position.y : Math.max(c.y - 0.012, bb.min.y - parts.mag.position.y + 0.05), c.z).sub(GRAB);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
  const vm = { group: g, muzzle, sightY, kind, offset, parts, lh, lhBase, shell, charge, port, boltTravel, forearm, elbow, right, rightHold, hand, hold, held, magHold, magAt };
  mergeStatic(g, forearm);
  placeForearm(vm);
  return vm;
}

// The left hand between its hold on the gun (t 0) and what it takes (t 1): the magazine, or a shell, a bolt, a handle
const _free = new THREE.Vector3();
function leftHand(vm, t, onMag) {
  vm.hand.bend(vm.hold, onMag ? vm.magHold : 'mag', t);
  vm.hand.position.lerpVectors(vm.held, onMag ? vm.magAt : _free, t);
}

// A weapon model from a mod: a list of boxes, cylinders, spheres and cones. Parts with a role
// ('mag', 'bolt', 'slide', 'pump', 'cover') move during reloads just like the built-in guns.
const _cv = new THREE.Vector3(), _xAxis = new THREE.Vector3(1, 0, 0);
const DEG = Math.PI / 180;
function buildCustomViewmodel(model) {
  const M = vmMats();
  const g = new THREE.Group();
  const parts = {};
  const mats = new Map();
  const matFor = (p) => {
    const k = `${p.color}|${p.metal}|${p.rough}|${p.emissive}`;
    if (!mats.has(k)) {
      mats.set(k, gunMaterial(p.color, p.metal, p.rough, p.emissive));
    }
    return mats.get(k);
  };
  for (const p of model.parts) {
    let geo;
    const s = p.size;
    if (p.shape === 'cylinder') { geo = new THREE.CylinderGeometry(s[0], s.length > 2 ? s[1] : s[0], s[s.length - 1], 18); geo.rotateX(Math.PI / 2); }
    else if (p.shape === 'cone') { geo = new THREE.ConeGeometry(s[0], s[1] ?? s[0] * 2, 12); geo.rotateX(-Math.PI / 2); }
    else if (p.shape === 'sphere') geo = new THREE.SphereGeometry(s[0], 12, 8);
    else geo = roundedBox(s[0], s[1] ?? s[0], s[2] ?? s[0]);
    const mesh = new THREE.Mesh(geo, matFor(p));
    const rx = p.rot[0] * DEG, ry = p.rot[1] * DEG, rz = p.rot[2] * DEG;
    if (p.role) {
      let grp = parts[p.role];
      if (!grp) grp = part(g, parts, p.role, p.pos[0], p.pos[1], p.pos[2], rx);
      _cv.set(p.pos[0], p.pos[1], p.pos[2]).sub(grp.userData.base).applyAxisAngle(_xAxis, -grp.userData.rx);
      mesh.position.copy(_cv);
      mesh.rotation.set(rx - grp.userData.rx, ry, rz);
      grp.add(mesh);
    } else {
      mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
      mesh.rotation.set(rx, ry, rz);
      g.add(mesh);
    }
  }
  if (model.sight === 'reflex') reflex(g, M, model.sightY, model.sightZ);
  if (parts.bolt && model.boltAction) parts.bolt.userData.rotary = true;
  const v3 = (a) => (a ? new THREE.Vector3(a[0], a[1], a[2]) : null);
  return finishViewmodel(g, parts, {
    kind: model.pose || 'custom', sightY: model.sightY, muzzleY: model.muzzle[1], muzzleZ: model.muzzle[2],
    gripZ: model.grip[2], foreZ: model.fore[2], foreY: model.fore[1], offset: v3(model.offset) || new THREE.Vector3(),
    charge: v3(model.charge), port: v3(model.port), boltTravel: model.boltTravel,
  });
}

// ---------------------------------------------------------------- controller
export class PlayerController {
  constructor(game) {
    this.game = game;
    this.s = null;
    this.camera = game.camera;
    this.vmScene = new THREE.Scene();
    this.vmCam = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
    this.vmScene.add(this.vmCam);
    const vmHemi = new THREE.HemisphereLight(0xe4ebf2, 0x5a4c3e, 2.0);
    this.vmScene.add(vmHemi);
    const dl = new THREE.DirectionalLight(0xffe2bc, 2.6);
    dl.position.set(-1, 2, 1.5);
    this.vmScene.add(dl);
    const rim = new THREE.DirectionalLight(0x9fb8d0, 0.9);
    rim.position.set(1.5, 0.5, -1);
    this.vmScene.add(rim);
    this.vmLights = [[vmHemi, 2.0], [dl, 2.6], [rim, 0.9]];
    this.vmRoot = new THREE.Group();
    this.vmCam.add(this.vmRoot);
    this.vm = null;
    this.vmCache = {};

    // muzzle flash sprite
    const fm = new THREE.SpriteMaterial({ map: game.world.tex.glow, color: 0xffd6a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.flash = new THREE.Sprite(fm);
    this.flash.scale.set(0.22, 0.22, 0.22);
    this.flash.visible = false;
    // the flash's petals, seen from the side (three planes along the barrel), and its light on the gun and hands
    const pm = new THREE.MeshBasicMaterial({ map: game.world.tex.glow, color: 0xffb46a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, side: THREE.DoubleSide, fog: false });
    const pg = new THREE.PlaneGeometry(0.1, 0.34).rotateX(-Math.PI / 2).translate(0, 0, -0.15);
    this.petals = new THREE.Group();
    for (let i = 0; i < 3; i++) { const p = new THREE.Mesh(pg, pm); p.rotation.z = (i * Math.PI) / 3; this.petals.add(p); }
    this.petals.visible = false;
    this.vmFlash = new THREE.PointLight(0xffa860, 0, 1.6, 2);
    this.vmScene.add(this.vmFlash);
    // spent cases thrown out of the ejection port, tumbling away to the right
    const brass = new THREE.MeshStandardMaterial({ color: 0xd2a650, metalness: 0.85, roughness: 0.32 });
    const hullRed = new THREE.MeshStandardMaterial({ color: 0x9a2a22, roughness: 0.6 });
    const caseGeo = new THREE.CylinderGeometry(0.0045, 0.0048, 0.024, 8).rotateZ(Math.PI / 2);
    const shellGeo = new THREE.CylinderGeometry(0.0095, 0.0095, 0.06, 10).rotateZ(Math.PI / 2);
    this.cases = [];
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(caseGeo, brass);
      m.visible = false;
      m.userData = { v: new THREE.Vector3(), w: new THREE.Vector3(), t: 0, small: caseGeo, big: shellGeo, brass, red: hullRed };
      this.vmScene.add(m);
      this.cases.push(m);
    }
    this.caseN = 0;

    // knife for melee
    const M = vmMats();
    this.knife = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.03, 0.2), M.blade);
    blade.position.z = -0.12;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.032, 0.1), M.poly);
    this.knife.add(blade, handle);
    this.knife.visible = false;
    this.vmCam.add(this.knife);

    this.reset();
  }

  // Mods may have changed weapon models: rebuild them on next use
  clearViewmodels() {
    if (this.vm) { this.vm.muzzle.remove(this.flash); this.vm.muzzle.remove(this.petals); this.vmRoot.remove(this.vm.group); }
    this.vm = null;
    this.vmKey = null;
    this.vmCache = {};
    if (this.s) this._setVM();
  }

  // The sleeves and gloves on the first-person arms (a mod puts you in another army's uniform; null: the default)
  setSleeves(sleeve = null, glove = null) {
    const M = vmMats();
    // the camouflage, or a mod's plain uniform colour
    const camo = sleeve == null ? camoTextures().map : null;
    if (M.sleeve.map !== camo) { M.sleeve.map = camo; M.sleeve.needsUpdate = true; }
    M.sleeve.color.set(sleeve ?? 0xffffff);
    M.glove.color.set(glove ?? GLOVE);
    // (a uniform with no gloves: the bare hand under them)
    const skin = glove != null;
    setBareHands(skin);
    if (skin === !!M.hand.map) { M.hand.map = skin ? null : photoTex('glove'); M.hand.normalMap = skin ? null : photoTex('gloveN', false); M.hand.needsUpdate = true; }
    M.hand.color.copy(M.glove.color).multiplyScalar(skin ? 1 : 1.35); M.hand.roughness = skin ? 0.62 : 0.84;
  }

  // Keep the weapon in your hands lit like the world around it (mods can switch to night)
  setViewmodelLight(scale) {
    for (const [light, base] of this.vmLights) light.intensity = base * scale;
  }

  reset() {
    this.adsBlend = 0;
    this.reloadBlend = 0;
    this.sprintBlend = 0;
    this.kick = 0;
    this.recoilAccum = 0;
    this.bobPhase = 0;
    this.swayX = 0; this.swayY = 0;
    // stamina: sprinting runs it down; out of breath you can't sprint and your aim moves with your breathing
    this.stamina = 1; this.winded = false; this.breathOff = { x: 0, y: 0 }; this.holdT = 0; this.breathT = 0;
    this.switchT = 0;
    this.meleeT = 0;
    this.throwT = 0;
    this.flashT = 0;
    this.reviveT = 0;
    this.reviveTarget = null;
    this.spotT = 0;
    this.oobT = 0;
    this.camYaw = 0; this.camPitch = -0.1;
    this.tankWeapon = 0;
    this.deathT = 0;
    this.lean = 0;
    this.vmKey = null;
    this.gadgetBackT = 0;
    this.context = null;
    this.assistScan = 0;
    this.assistTarget = null;
    this.autoScan = 0;
    this.autoHit = false;
  }

  attach(s) {
    this.s = s;
    this.reset();
    this._setVM();
  }

  _vmKindFor() {
    const s = this.s;
    if (s.slot === 2) return s.gadget.model;
    return s.guns[s.slot].def.model;
  }

  _vmFor(kind, key) {
    return this.vmCache[key] || (this.vmCache[key] = typeof kind === 'string' ? buildViewmodel(kind) : buildCustomViewmodel(kind));
  }

  // Makes the guns you'll carry before you need them (one a call, or all that are left), so switching to one in a fight is instant
  ready(kinds, all = false) {
    for (const k of kinds) {
      const key = typeof k === 'string' ? k : k && k.key;
      if (!key || key === 'none' || this.vmCache[key]) continue;
      this._vmFor(k, key);
      if (!all) return;
    }
  }

  _setVM() {
    const kind = this._vmKindFor();
    const key = typeof kind === 'string' ? kind : kind.key;
    if (key === this.vmKey) return;
    this.vmKey = key;
    if (this.vm) this.vmRoot.remove(this.vm.group);
    this.vm = this._vmFor(kind, key);
    useGun(this.vm);
    this.vmRoot.add(this.vm.group);
    this.vm.muzzle.add(this.flash);
    this.vm.muzzle.add(this.petals);
  }

  switchTo(slot) {
    const s = this.s;
    if (slot === s.slot) return;
    if (slot === 2 && s.gadgetAmmo <= 0 && !(s.gadget.id === 'c4' && this.game.combat.hasC4(s))) {
      this.game.hud.toast(`${s.gadget.name} EMPTY`);
      return;
    }
    s.slot = slot;
    this.switchT = 0.35;
    this.game.audio.click();
    this._setVM();
  }

  update(dt) {
    const s = this.s;
    if (!s) return;
    if (s.state === 'alive') this.deathT = 0;
    if (s.state === 'alive' && !s.vehicle) this.onFoot(dt);
    else if (s.state === 'alive' && s.vehicle) this.inVehicle(dt);
    else this.whileDown(dt);
    this._checkBounds(dt);
  }

  _checkBounds(dt) {
    const s = this.s;
    if (s.state !== 'alive') { this.oobT = 0; return; }
    // (aboard a transport helicopter the pilot decides where you go: it loads up behind your HQ)
    const out = !s.ride && (Math.abs(s.pos.x) > PLAY_HALF || Math.abs(s.pos.z) > PLAY_HALF);
    if (out) {
      this.oobT += dt;
      if (this.oobT > 10) {
        if (s.vehicle) s.vehicle.destroy(null, 'DESERTION');
        else s.takeDamage(999, null, { weapon: 'DESERTION', force: true, noRevive: true });
      }
    } else this.oobT = 0;
  }

  // ------------------------------------------------------------ on foot
  onFoot(dt) {
    const s = this.s, g = this.game, inp = g.input;
    const look = inp.lookDelta();
    const fovRatio = this.camera.fov / g.settings.fov;
    const sens = 0.0022 * g.settings.sensitivity * fovRatio;
    s.yaw = wrapAngle(s.yaw - look.x * sens);
    s.pitch = clamp(s.pitch - look.y * sens, -1.45, 1.45);
    if ((inp.touchMode || inp.padOn) && g.settings.aimAssist) this._aimAssist(dt);
    this.swayX = clamp(this.swayX - look.x * 0.00025, -0.04, 0.04);
    this.swayY = clamp(this.swayY + look.y * 0.00025, -0.04, 0.04);

    // recoil recovery
    if (this.recoilAccum > 0) {
      const r = Math.min(this.recoilAccum, this.recoilAccum * 7 * dt + 0.0005);
      s.pitch -= r;
      this.recoilAccum -= r;
    }

    // stances & slide
    let jump = false;
    const mv = inp.moveAxes();
    if (inp.pressed('crouch')) {
      if (s.sprinting && s.onGround && s.stance === 0) {
        s.setStance(1);
        s.slideT = MOVE.slideTime;
        this.slideDir = new THREE.Vector3(-Math.sin(s.yaw), 0, -Math.cos(s.yaw));
        g.audio.footstep(s.pos.x, s.pos.y, s.pos.z, 1.5);
      } else s.setStance(s.stance === 1 ? 0 : 1);
    }
    if (inp.pressed('prone')) s.setStance(s.stance === 2 ? 0 : 2);
    if (inp.pressed('jump')) {
      if (s.stance > 0) s.setStance(0);
      else jump = true;
    }

    // weapon selection
    if (inp.pressed('weapon1')) this.switchTo(0);
    if (inp.pressed('weapon2')) this.switchTo(1);
    if (inp.pressed('gadget')) { g.launchers.stow(); this.switchTo(2); }
    if (inp.pressed('missile')) g.launchers.take();
    const wh = inp.wheel();
    if (wh !== 0) this.switchTo((s.slot + (wh > 0 ? 1 : 2)) % 3);
    if (this.gadgetBackT > 0) { this.gadgetBackT -= dt; if (this.gadgetBackT <= 0) this.switchTo(0); }

    // ADS & sprint
    const gun = s.gun;
    const canAds = s.slot < 2 || s.gadget.id === 'rpg' || s.gadget.id === 'ugl' || !!s.gadget.guided;
    const wantAds = inp.down('ads') && canAds && s.slideT <= 0;
    const wantSprint = inp.down('sprint') && mv.y > 0.5 && !wantAds && s.stance !== 2 && s.slideT <= 0 && !inp.down('fire') && !this.winded;
    if (wantSprint && s.stance === 1) s.setStance(0);
    s.sprinting = wantSprint && s.stance === 0;
    this._stamina(dt, wantAds);
    const adsTime = s.slot < 2 ? gun.def.adsTime : 0.25;
    // You can't aim down sights while your hands are busy swapping a magazine
    const busy = gun && s.slot < 2 && gun.reloading && gun.type !== 'shell';
    const adsTarget = wantAds && !s.sprinting && !busy ? 1 : 0;
    s.adsT = clamp(s.adsT + (adsTarget ? dt : -dt) / adsTime, 0, 1);

    // movement
    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
    let wx = fx * mv.y + rx * mv.x, wz = fz * mv.y + rz * mv.x;
    let speed = s.sprinting ? MOVE.sprint : s.stance === 1 ? MOVE.crouch : s.stance === 2 ? MOVE.prone : MOVE.walk;
    speed *= lerp(1, MOVE.adsMul, s.adsT);
    if (s.slideT > 0) {
      s.slideT -= dt;
      const t = 1 - s.slideT / MOVE.slideTime;
      wx = this.slideDir.x; wz = this.slideDir.z;
      speed = lerp(MOVE.slideSpeed, MOVE.crouch, t * t);
      if (!s.onGround) s.slideT = 0;
    }
    s.move(dt, wx, wz, speed, jump);

    // shooting
    this.switchT = Math.max(0, this.switchT - dt);
    this._fire(dt);

    if (gun && inp.pressed('reload')) s.reload();
    if (inp.pressed('grenade') && this.meleeT <= 0) {
      if (g.combat.throwGrenade(s)) this.throwT = 0.45;
      else if (s.grenades <= 0) g.hud.toast('NO GRENADES');
    }
    if (inp.pressed('melee') && this.meleeT <= 0) {
      this.meleeT = 0.45;
      g.combat.melee(s);
      g.audio.whiz(s.pos.x, s.pos.y + 1.5, s.pos.z);
    }
    if (inp.pressed('spot')) {
      const t = g.combat.spot(s);
      if (t) { g.hud.toast(t.driver !== undefined ? 'TANK SPOTTED' : 'ENEMY SPOTTED'); g.audio._tone(1200, 0.06, 'triangle', 0.1); }
    }
    if (s.cls.autoSpot && s.adsT > 0.8 && s.slot === 0) {
      this.spotT -= dt;
      if (this.spotT <= 0) { this.spotT = 0.4; g.combat.spot(s, 0.05, 320); }
    }
    this._interact(dt);
  }

  // stamina and breathing. A long sprint (about 10 s) leaves you out of breath: no sprinting until you have your
  // breath back, you are heard panting, and your sights rise and fall with your breathing. Aiming, SHIFT holds your
  // breath to steady a shot for a few seconds.
  _stamina(dt, ads) {
    const s = this.s, g = this.game, inp = g.input;
    const holding = ads && s.adsT > 0.8 && inp.down('sprint') && this.stamina > 0.05 && this.holdT < 5;
    if (s.sprinting) this.stamina = Math.max(0, this.stamina - dt / 10);
    else if (holding) this.stamina = Math.max(0, this.stamina - dt / 14);
    else this.stamina = Math.min(1, this.stamina + dt / (s.stance > 0 ? 5 : 7) * (Math.hypot(s.vel.x, s.vel.z) > 1 ? 0.6 : 1));
    this.holdT = holding ? this.holdT + dt : ads && inp.down('sprint') ? this.holdT : 0;
    if (this.stamina <= 0) { if (!this.winded) g.hud.toast('OUT OF BREATH'); this.winded = true; } else if (this.stamina > 0.4) this.winded = false;
    const tired = clamp(1 - this.stamina / 0.65, 0, 1);
    // panting
    if (tired > 0.25 && !holding) {
      this.breathT -= dt;
      if (this.breathT <= 0) { this.breathIn = !this.breathIn; this.breathT = lerp(0.85, 0.42, tired); g.audio.breath(tired, this.breathIn); }
    }
    // the sights move with your breathing (more with a scope, less crouched or prone, not while holding your breath)
    const scope = s.slot < 2 && s.gun.def.scope ? 2.2 : s.slot === 2 ? 0.5 : 1;
    const amp = s.adsT * (holding ? 0.08 : 1) * (0.0012 + tired * 0.006) * scope * (s.stance === 2 ? 0.35 : s.stance === 1 ? 0.7 : 1);
    const now = g.time, rate = 1 + tired * 1.4;
    const ox = Math.sin(now * 0.9 * rate) * amp * 0.7 + Math.sin(now * 0.37) * amp * 0.3;
    const oy = Math.sin(now * 1.8 * rate + 0.6) * amp * 0.5;
    s.yaw += ox - this.breathOff.x;
    s.pitch = clamp(s.pitch + oy - this.breathOff.y, -1.45, 1.45);
    this.breathOff.x = ox; this.breathOff.y = oy;
  }

  currentSpread() {
    const s = this.s, gun = s.gun;
    const def = gun.def;
    let sp = lerp(def.spreadHip, def.spreadAds, s.adsT);
    const moving = Math.hypot(s.vel.x, s.vel.z);
    sp += (moving / 7) * 0.02 * (1 - s.adsT * 0.7);
    if (!s.onGround) sp += 0.04;
    if (s.stance === 1) sp *= 0.75; else if (s.stance === 2) sp *= 0.55;
    sp += gun.bloom * (s.adsT > 0.5 ? 0.5 : 1);
    return sp;
  }

  _muzzleWorld(out) {
    const cam = this.camera;
    const f = dirFromAngles(this.s.yaw, this.s.pitch, _d);
    const rx = Math.cos(this.s.yaw), rz = -Math.sin(this.s.yaw);
    const side = 0.14 * (1 - this.s.adsT);
    return out.set(cam.position.x + f.x * 0.7 + rx * side, cam.position.y + f.y * 0.7 - 0.1, cam.position.z + f.z * 0.7 + rz * side);
  }

  // A hot barrel smokes: thin wisps curl up off the muzzle once you stop firing, more and longer the hotter it got
  _barrelSmoke(dt) {
    this.heat = Math.max(0, (this.heat || 0) - dt * 0.16);
    if (this.heat < 0.22 || !this.vmRoot.visible || this.s.vehicle || this.game.time - (this.lastShotAt ?? -9) < 0.15) return;
    this.smokeAcc = (this.smokeAcc || 0) + dt * (this.heat - 0.18) * 24;
    if (this.smokeAcc < 1) return;
    this.smokeAcc = Math.min(this.smokeAcc - 1, 2);
    const m = this._muzzleWorld(_bs);
    this.game.effects.smoke.add(m.x + rand(-0.01, 0.01), m.y, m.z + rand(-0.01, 0.01), rand(-0.04, 0.04), rand(0.22, 0.42), rand(-0.04, 0.04),
      rand(1.0, 1.7), 0.02, rand(0.09, 0.15), 0xd6d4cf, 0.06 + this.heat * 0.09, -0.2, 1.4);
  }

  _fire(dt) {
    const s = this.s, g = this.game, inp = g.input;
    if (this.switchT > 0 || this.meleeT > 0 || this.throwT > 0) return;
    if (s.slot === 2) {
      if (s.gadget.id === 'c4' && (inp.pressed('ads'))) {
        if (g.combat.detonateC4(s)) g.audio.click();
        return;
      }
      if (inp.pressed('fire')) {
        const dir = s.forward(_d);
        if (s.gadgetAmmo <= 0) { g.hud.toast(`${s.gadget.name} EMPTY`); return; }
        if (s.gadgetCd > 0) return;
        if (g.combat.useGadget(s, dir)) {
          this.kick = 1.6;
          if (s.gadget.id === 'rpg' || s.gadget.guided) g.effects.addShake(0.25);
          if (s.gadget.id === 'rpg') s.pitch += 0.02;
          if (s.gadget.id === 'ugl') s.pitch += 0.03;
          if (s.gadget.id === 'crate') this.gadgetBackT = 0.5;
          if (s.gadget.id !== 'c4' && !s.gadget.guided && s.gadgetAmmo <= 0) this.gadgetBackT = 0.8;
        }
      }
      return;
    }
    const gun = s.gun, def = gun.def;
    let trigger = def.kind === 'auto' ? inp.down('fire') : inp.pressed('fire');
    if (!trigger && inp.touchMode && g.settings.autoFire && !s.sprinting && this._enemyUnderCrosshair()) trigger = true;
    // A shotgun can fire in the middle of loading shells; anything else waits for the reload
    const canInterrupt = gun.type === 'shell' && gun.reloading && (gun.ready || gun.mag > 0);
    if (trigger && !s.sprinting) {
      if (!gun.ready && !canInterrupt) {
        if (!gun.reloading && !s.reload() && inp.pressed('fire')) g.audio.empty();
      } else if (gun.canFire() || canInterrupt) {
        const dir = s.forward(_d);
        const muzzle = this._muzzleWorld(_m);
        if (g.combat.fireGun(s, dir, this.currentSpread(), { muzzle })) {
          const kick = def.recoil[0] * rand(0.8, 1.2) * (s.adsT > 0.5 ? 0.75 : 1) * (s.stance > 0 ? 0.8 : 1);
          s.pitch = clamp(s.pitch + kick, -1.45, 1.45);
          this.recoilAccum += kick * 0.55;
          s.yaw += rand(-1, 1) * def.recoil[1];
          this.kick = Math.min(1.5, this.kick + (def.kind === 'bolt' ? 1.5 : 0.7));
          this.flashT = 0.045;
          this._eject();
          // each shot leaves a faint puff, and heats the barrel: after a long burst it smokes
          this.heat = Math.min(1, (this.heat || 0) + (def.kind === 'bolt' ? 0.3 : def.id === 'lmg' ? 0.045 : def.id === 'pistol' ? 0.05 : 0.065));
          this.lastShotAt = g.time;
          g.effects.smoke.add(muzzle.x, muzzle.y, muzzle.z, rand(-0.15, 0.15) + dir.x * 0.6, rand(0.1, 0.35) + dir.y * 0.6, rand(-0.15, 0.15) + dir.z * 0.6,
            rand(0.35, 0.6), 0.04, rand(0.22, 0.34), 0xc4c1bb, 0.14, -0.3, 3);
          this.flash.material.rotation = Math.random() * Math.PI;
          const fs = def.id === 'lmg' ? 0.3 : def.id === 'pistol' ? 0.16 : 0.24;
          this.flash.scale.set(fs, fs, fs);
          this.petals.rotation.z = Math.random() * Math.PI;
          this.petals.scale.set(fs * 4, fs * 4, fs * rand(2.6, 4.4));
          g.effects.flash(muzzle.x, muzzle.y, muzzle.z, 5, 10, 0.05, 0xffb060);
        }
      }
    }
    if (!gun.ready && !gun.reloading && !inp.down('fire')) s.reload();
  }

  // Works out the context action (revive / enter tank / detonate) shared by the E key
  // and the touch context button, and runs it.
  _interact(dt) {
    const s = this.s, g = this.game, inp = g.input, touch = inp.touchMode;
    let ctx = null;
    let target = null, bd = 3.2;
    for (const o of g.soldiers) {
      if (o.team !== s.team || o.state !== 'downed') continue;
      const d = o.pos.distanceTo(s.pos);
      if (d < bd) { bd = d; target = o; }
    }
    if (target) {
      const need = RULES.reviveTime * (s.cls.fastRevive ? 0.5 : 1);
      const name = target.name.toUpperCase();
      if (inp.down('use')) {
        if (this.reviveTarget !== target) { this.reviveTarget = target; this.reviveT = 0; }
        this.reviveT += dt;
        ctx = { kind: 'revive', label: 'REVIVING', prompt: `REVIVING ${name}`, progress: this.reviveT / need };
        if (this.reviveT >= need) {
          g.mode.revive(s, target);
          g.vibrate([15, 40, 15]);
          this.reviveT = 0;
          this.reviveTarget = null;
          ctx = null;
        }
      } else {
        this.reviveT = 0;
        ctx = { kind: 'revive', label: 'HOLD TO REVIVE', prompt: touch ? `HOLD REVIVE · ${name}` : `HOLD [E] REVIVE ${name}`, progress: 0 };
      }
    } else {
      this.reviveT = 0;
      for (const v of g.vehicles) {
        if (!v.alive || v.driver || v.team !== s.team) continue;
        if (v.pos.distanceTo(s.pos) < 5.5) {
          const what = v.isCar ? `DRIVE ${v.name}` : 'ENTER TANK';
          ctx = { kind: 'enter', label: v.isCar ? 'DRIVE' : what, prompt: touch ? what : `[E] ${what}` };
          if (inp.pressed('use')) {
            v.enter(s);
            this.camYaw = v.turretYaw;
            this.camPitch = -0.08;
            this.tankWeapon = 0;
            this.context = null;
            g.hud.setPrompt(null);
            return;
          }
          break;
        }
      }
      if (!ctx && g.combat.hasC4(s)) {
        ctx = { kind: 'detonate', label: 'DETONATE', prompt: touch ? null : '[E] DETONATE C-4' };
        if (inp.pressed('use') && g.combat.detonateC4(s)) g.audio.click();
      }
    }
    this.context = ctx;
    g.hud.setPrompt(ctx && ctx.prompt, ctx && ctx.progress !== undefined ? ctx.progress : -1);
  }

  // Touch aim assist: slows and gently pulls the aim toward an enemy near the crosshair
  _aimAssist(dt) {
    const s = this.s, g = this.game, inp = g.input;
    this.assistScan -= dt;
    if (this.assistScan <= 0) {
      this.assistScan = 0.12;
      this.assistTarget = null;
      const eye = s.eye(_e), f = s.forward(_d);
      let best = 0.13;
      for (const e of g.soldiers) {
        if (e.team === s.team || e.state !== 'alive' || e.vehicle) continue;
        const c = e.chest(_v);
        const dx = c.x - eye.x, dy = c.y - eye.y, dz = c.z - eye.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist > 120 || dist < 0.5) continue;
        const ang = Math.acos(clamp((dx * f.x + dy * f.y + dz * f.z) / dist, -1, 1));
        if (ang >= best) continue;
        if (!g.world.lineClear(eye.x, eye.y, eye.z, c.x, c.y, c.z)) continue;
        best = ang;
        this.assistTarget = e;
      }
    }
    const t = this.assistTarget;
    if (!t || t.state !== 'alive') return;
    const eye = s.eye(_e), c = t.chest(_v);
    const dyaw = wrapAngle(yawTo(c.x - eye.x, c.z - eye.z) - s.yaw);
    const dpitch = Math.atan2(c.y - eye.y, Math.hypot(c.x - eye.x, c.z - eye.z)) - s.pitch;
    const engaged = inp.down('fire') || s.adsT > 0.5;
    const k = Math.min(1, dt * (engaged ? 4.5 : 1.2));
    s.yaw = wrapAngle(s.yaw + dyaw * k);
    s.pitch = clamp(s.pitch + dpitch * k, -1.45, 1.45);
  }

  // True when a visible enemy sits inside a small cone around the crosshair (touch auto-fire)
  _enemyUnderCrosshair() {
    const s = this.s, g = this.game;
    this.autoScan -= 1;
    if (this.autoScan > 0) return this.autoHit;
    this.autoScan = 3;
    const gun = s.gun;
    const range = gun ? gun.def.botRange * 1.3 : 80;
    const eye = s.eye(_e), f = s.forward(_d);
    let hit = false;
    for (const e of g.soldiers) {
      if (e.team === s.team || e.state !== 'alive' || e.vehicle) continue;
      const c = e.chest(_v);
      const dx = c.x - eye.x, dy = c.y - eye.y, dz = c.z - eye.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist > range || dist < 0.3) continue;
      const ang = Math.acos(clamp((dx * f.x + dy * f.y + dz * f.z) / dist, -1, 1));
      if (ang > Math.max(0.015, 0.42 / dist)) continue;
      if (!g.world.lineClear(eye.x, eye.y, eye.z, c.x, c.y, c.z)) continue;
      hit = true;
      break;
    }
    this.autoHit = hit;
    return hit;
  }

  // ------------------------------------------------------------ tank
  inVehicle(dt) {
    const s = this.s, g = this.game, inp = g.input, v = s.vehicle;
    if (v.drive) { v.drive(this, dt); return; }
    const look = inp.lookDelta();
    const zoom = inp.down('ads');
    const sens = 0.0022 * g.settings.sensitivity * (zoom ? 0.45 : 1);
    this.camYaw = wrapAngle(this.camYaw - look.x * sens);
    this.camPitch = clamp(this.camPitch - look.y * sens, -0.55, 0.55);
    const mv = inp.moveAxes();
    v.input.throttle = mv.y;
    v.input.steer = mv.x;
    if (inp.pressed('weapon1')) { this.tankWeapon = 0; g.audio.click(); }
    if (inp.pressed('weapon2')) { this.tankWeapon = 1; g.audio.click(); }
    v.input.fire = this.tankWeapon === 0 && inp.down('fire');
    v.input.fireMG = this.tankWeapon === 1 && inp.down('fire');
    if (inp.pressed('spot')) {
      s.yaw = this.camYaw; s.pitch = this.camPitch;
      const t = g.combat.spot(s, 0.1, 350);
      if (t) g.hud.toast('ENEMY SPOTTED');
    }
    this.context = { kind: 'exit', label: 'EXIT TANK' };
    if (inp.pressed('use')) {
      v.removeDriver(s, true);
      s.yaw = this.camYaw;
      s.pitch = 0;
      this.context = null;
      g.hud.setPrompt(null);
      return;
    }
    g.hud.setPrompt(null);
    // camera + aim point computed in updateCamera
  }

  whileDown(dt) {
    const s = this.s, g = this.game, inp = g.input;
    this.context = null;
    this.deathT += dt;
    g.hud.setPrompt(null);
    if (s.state === 'downed' && this.deathT > 0.8 && (inp.pressed('jump') || inp.pressed('use'))) s.bleedOut();
  }

  // ------------------------------------------------------------ camera & viewmodel
  // A spent case from the ejection port (where it is on each built-in gun; modded guns: beside the bolt)
  _eject() {
    const vm = this.vm;
    if (!vm || !this.cases || vm.kind === 'rpg' || vm.kind === 'stinger' || vm.kind === 'kornet' || vm.kind === 'ugl' || vm.kind === 'sniper' || vm.kind === 'crate' || vm.kind === 'c4') return;
    const PORT = { ar: [0.03, 0.008, -0.02], smg: [0.028, 0.01, -0.07], lmg: [0.04, 0.0, -0.06], pistol: [0.016, 0.03, -0.06], shotgun: [0.03, 0.006, -0.02] };
    const p = vm.eject || PORT[vm.kind] || (vm.parts.bolt ? [vm.parts.bolt.position.x + 0.03, vm.parts.bolt.position.y, vm.parts.bolt.position.z] : [0.03, 0.01, -0.03]);
    const c = this.cases[this.caseN++ % this.cases.length], u = c.userData;
    const shell = vm.kind === 'shotgun';
    c.geometry = shell ? u.big : u.small;
    c.material = shell ? u.red : u.brass;
    vm.group.updateMatrixWorld(true);
    c.position.set(p[0], p[1], p[2]);
    vm.group.localToWorld(c.position);
    c.quaternion.random();
    u.v.set(rand(1.5, 2.3), rand(1.1, 1.7), rand(0.15, 0.55));
    u.w.set(rand(-25, 25), rand(-25, 25), rand(-25, 25));
    u.t = 0.7;
    c.visible = true;
  }

  updateCamera(dt) {
    if (this.cases) for (const c of this.cases) {
      const u = c.userData;
      if (!c.visible) continue;
      u.t -= dt;
      if (u.t <= 0) { c.visible = false; continue; }
      u.v.y -= 9.8 * dt;
      c.position.addScaledVector(u.v, dt);
      c.rotation.x += u.w.x * dt; c.rotation.y += u.w.y * dt; c.rotation.z += u.w.z * dt;
    }
    const s = this.s, g = this.game, cam = this.camera;
    const shake = g.effects.shake;
    const sx = (Math.random() - 0.5) * shake * 0.03, sy = (Math.random() - 0.5) * shake * 0.03;
    let fov = g.settings.fov;
    this.flashT -= dt;
    this.flash.visible = this.flashT > 0;
    this.petals.visible = this.flashT > 0.015;
    this.vmFlash.intensity = this.flashT > 0 ? 7 * (this.flashT / 0.045) : 0;
    if (this.flashT > 0 && this.vm) this.vm.muzzle.getWorldPosition(this.vmFlash.position);

    if (s.state === 'alive' && s.vehicle && s.vehicle.camera) {
      fov = s.vehicle.camera(this, sx, sy);
      this.vmRoot.visible = false;
      this.knife.visible = false;
    } else if (s.state === 'alive' && s.vehicle) {
      const v = s.vehicle;
      const zoom = g.input.down('ads');
      const dir = dirFromAngles(this.camYaw, this.camPitch, _d);
      const pivot = _v.set(v.pos.x, v.pos.y + 3.2, v.pos.z);
      if (zoom) {
        v.hull.updateMatrixWorld(true);
        v.barrelPivot.getWorldPosition(cam.position);
        cam.position.y += 0.55;
        cam.position.addScaledVector(dir, 0.6);
        fov = 26;
      } else {
        let dist = 10;
        const w = g.world;
        const h = w.raycast(pivot.x, pivot.y, pivot.z, -dir.x, -dir.y + 0.12, -dir.z, dist, true);
        if (h.hit) dist = Math.max(2, h.t - 0.4);
        cam.position.copy(pivot).addScaledVector(dir, -dist);
        cam.position.y += 1.2 * (dist / 10);
        const gy = w.heightAt(cam.position.x, cam.position.z) + 0.5;
        if (cam.position.y < gy) cam.position.y = gy;
      }
      cam.rotation.set(this.camPitch + sy, this.camYaw + sx, 0, 'YXZ');
      // Aim the turret where the crosshair points
      const w = g.world;
      const hit = w.raycast(cam.position.x, cam.position.y, cam.position.z, dir.x, dir.y, dir.z, 450, true);
      const ax = hit.hit ? hit.x : cam.position.x + dir.x * 450;
      const ay = hit.hit ? hit.y : cam.position.y + dir.y * 450;
      const az = hit.hit ? hit.z : cam.position.z + dir.z * 450;
      const ox = v.pos.x, oy = v.pos.y + 1.9, oz = v.pos.z;
      v.input.aimYaw = yawTo(ax - ox, az - oz);
      v.input.aimPitch = Math.atan2(ay - oy, Math.hypot(ax - ox, az - oz));
      s.yaw = this.camYaw;
      this.vmRoot.visible = false;
      this.knife.visible = false;
    } else if (s.state === 'alive') {
      const sp = Math.hypot(s.vel.x, s.vel.z);
      if (s.onGround && sp > 0.5) this.bobPhase += dt * sp * 1.55;
      const bobAmt = Math.min(1, sp / 7) * (1 - s.adsT * 0.85);
      const bobY = Math.sin(this.bobPhase * 2) * 0.035 * bobAmt;
      const bobX = Math.sin(this.bobPhase) * 0.025 * bobAmt;
      const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
      s.eye(cam.position);
      cam.position.x += rx * bobX; cam.position.z += rz * bobX; cam.position.y += bobY;
      const slideTilt = s.slideT > 0 ? 0.06 : 0;
      this.lean += (slideTilt - this.lean) * Math.min(1, dt * 8);
      cam.rotation.set(s.pitch + sy, s.yaw + sx, this.lean, 'YXZ');
      const def = s.slot < 2 ? s.gun.def : s.gadget;
      fov = lerp(fov, def.adsFov, s.adsT);
      if (s.sprinting) fov += 6;
      if (s.slideT > 0) fov += 8;
      this._updateVM(dt, sp, bobX, bobY);
      this._barrelSmoke(dt);
    } else {
      // Death camera: lying on the ground, looking toward whoever got you
      const k = s.lastAttacker;
      s.eye(cam.position);
      cam.position.y = s.pos.y + 0.55;
      let yaw = s.deathYaw ?? s.yaw, pitch = 0;
      if (k && k.state === 'alive') {
        const kp = k.vehicle ? k.vehicle.pos : k.pos;
        yaw = yawTo(kp.x - cam.position.x, kp.z - cam.position.z);
        pitch = Math.atan2(kp.y + 1.2 - cam.position.y, Math.hypot(kp.x - cam.position.x, kp.z - cam.position.z));
      }
      this.deathYaw = this.deathYaw === undefined ? yaw : this.deathYaw + wrapAngle(yaw - this.deathYaw) * Math.min(1, dt * 3);
      cam.rotation.set(pitch, this.deathYaw, 0.18, 'YXZ');
      fov = g.settings.fov - 10;
      this.vmRoot.visible = false;
      this.knife.visible = false;
    }
    if (s.state === 'alive') this.deathYaw = undefined;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov += (fov - cam.fov) * Math.min(1, dt * 14);
      cam.updateProjectionMatrix();
      g.effects.setScale(g.renderer.domElement.height, cam.fov);
    }
  }

  // Moves magazines, bolts, slides, pumps and the left hand through each reload stage and
  // after each shot. Returns how far the gun should roll toward the camera (0..1).
  _animateParts(gun) {
    const vm = this.vm, P = vm.parts, lh = vm.lh;
    for (const k in P) {
      const o = P[k];
      o.position.copy(o.userData.base);
      o.rotation.set(o.userData.rx, 0, 0);
      o.visible = true;
    }
    const hand = lh.position.copy(vm.lhBase);
    lh.rotation.set(0, 0, 0);
    vm.shell.visible = false;
    vm.right.bend(vm.rightHold);
    if (!gun) { leftHand(vm, 0, true); return 0; }
    const st = gun.stage, p = gun.stageP, d = gun.def, travel = vm.boltTravel;
    const mag = P.mag, pump = P.pump, cover = P.cover, slide = P.slide, bolt = P.bolt;
    let roll = 0;
    // Positions along the magazine's own axis (0 = seated)
    const magAt = (dist, out) => out.set(0, -Math.cos(mag.userData.rx), -Math.sin(mag.userData.rx)).multiplyScalar(dist).add(mag.userData.base);
    const pouchHand = _pa.copy(POUCH).add(GRAB);
    let take = 0, onMag = true;   // how far the left hand has let go of the gun and closed on what it takes

    if ((st === 'out' || st === 'in') && mag) {
      roll = 1;
      const len = mag.userData.len;
      if (st === 'out') {
        if (cover) cover.rotation.x = (cover.userData.open ?? 1.1) * seg(p, 0.3, 0.45);
        const grab = magAt(0, _pb).add(GRAB);
        const t0 = cover ? 0.45 : 0.4;
        hand.lerpVectors(vm.lhBase, grab, seg(p, cover ? 0.1 : 0, t0));
        take = seg(p, cover ? 0.1 : 0, t0);
        if (p > t0) {
          const q = (p - t0) / (1 - t0);
          if (gun.droppedEmpty && !cover) {
            // an empty magazine falls free while the hand heads for the pouch
            magAt(0.02 + q * q * 0.7, mag.position);
            mag.rotation.x = mag.userData.rx + q * 1.4;
            hand.lerpVectors(grab, pouchHand, seg(q, 0.1, 1));
          } else {
            // a magazine with rounds left is pulled out and kept
            magAt(len * 0.6 * seg(q, 0, 0.35), _pc);
            mag.position.lerpVectors(_pc, POUCH, seg(q, 0.35, 1));
            hand.copy(mag.position).add(GRAB);
          }
        }
      } else {
        if (cover) cover.rotation.x = (cover.userData.open ?? 1.1) * (1 - seg(p, 0.82, 1));
        magAt(len * 0.7, _pb);
        if (p < 0.55) mag.position.lerpVectors(POUCH, _pb, seg(p, 0, 0.55));
        else mag.position.lerpVectors(_pb, mag.userData.base, seg(p, 0.55, 0.76));
        hand.copy(mag.position).add(GRAB);
        take = 1 - seg(p, 0.8, 1);
        if (p > 0.8) hand.lerpVectors(_pc.copy(mag.userData.base).add(GRAB), vm.lhBase, seg(p, 0.8, 1));
      }
    } else if (st === 'charge') {
      roll = 0.6;
      if (pump) {
        pump.position.z += travel * Math.sin(seg(p, 0.05, 0.95) * Math.PI);
        hand.z += pump.position.z - pump.userData.base.z;
        roll = 0.3;
      } else if (bolt && bolt.userData.rotary) {
        this._boltCycle(bolt, p, travel);
        roll = 0.45;
      } else if (vm.charge) {
        const reach = seg(p, 0, 0.35) - seg(p, 0.66, 1);
        const pull = slide ? 1 - seg(p, 0.44, 0.5) : seg(p, 0.35, 0.6) * (1 - seg(p, 0.6, 0.65));
        hand.lerpVectors(vm.lhBase, vm.charge, reach);
        take = reach; onMag = false;
        hand.z += pull * travel;
        const part = slide || bolt;
        if (part) part.position.z += pull * travel;
      }
    } else if ((st === 'start' || st === 'shell' || st === 'end') && vm.port) {
      roll = 0.8;
      const below = _pb.copy(vm.port).add(PORT_BELOW);
      take = st === 'start' ? seg(p, 0, 1) : st === 'end' ? 1 - seg(p, 0, 1) : 1; onMag = false;
      if (st === 'start') hand.lerpVectors(vm.lhBase, below, seg(p, 0, 1));
      else if (st === 'end') hand.lerpVectors(below, vm.lhBase, seg(p, 0, 1));
      else {
        if (p < 0.3) hand.lerpVectors(below, pouchHand, seg(p, 0, 0.3));
        else if (p < 0.7) hand.lerpVectors(pouchHand, below, seg(p, 0.3, 0.7));
        else if (p < 0.88) hand.lerpVectors(below, vm.port, seg(p, 0.7, 0.88));
        else hand.lerpVectors(vm.port, below, seg(p, 0.88, 1));
        vm.shell.visible = p > 0.3 && p < 0.86;
      }
    } else if (!st) {
      // Working the action after a shot
      const since = 60 / d.rpm - Math.max(0, gun.cool);
      if (d.kind === 'bolt' && bolt && bolt.userData.rotary && since > 0.2 && since < 0.9) {
        this._boltCycle(bolt, (since - 0.2) / 0.7, travel);
        roll = 0.35;
      } else if (d.kind === 'bolt' && pump && since > 0.1 && since < 0.45) {
        const k = Math.sin(((since - 0.1) / 0.35) * Math.PI);
        pump.position.z += travel * k;
        hand.z += travel * k;
      } else if (slide && since < 0.07 && gun.cool > 0) {
        slide.position.z += travel * Math.sin((since / 0.07) * Math.PI);
      }
    }
    // An empty pistol's slide locks back until a new magazine goes in and the slide is released
    if (slide && gun.closed && gun.chamber === 0 && st !== 'charge') slide.position.z = slide.userData.base.z + travel;
    if (mag && gun.magOut && st !== 'in' && st !== 'out') mag.visible = false;
    leftHand(vm, take, onMag);
    return roll;
  }

  // Bolt-action: lift the handle, pull back, push forward, lock down (q: 0..1)
  _boltCycle(bolt, q, travel) {
    bolt.rotation.z = 1.1 * (seg(q, 0, 0.2) - seg(q, 0.8, 1));
    bolt.position.z += travel * (seg(q, 0.2, 0.42) - seg(q, 0.5, 0.75));
  }

  _updateVM(dt, speed, bobX, bobY) {
    const s = this.s, g = this.game, vm = this.vm;
    this._setVM();
    const scoped = s.adsT > 0.85 && (s.slot === 0 ? s.gun.def.scope : s.slot === 2 && s.gadget.guided);
    this.vmRoot.visible = !scoped;
    const target = this.sprintBlend;
    this.sprintBlend += ((s.sprinting ? 1 : 0) - this.sprintBlend) * Math.min(1, dt * 10);
    this.kick = Math.max(0, this.kick - dt * 9);
    this.swayX *= Math.max(0, 1 - dt * 8);
    this.swayY *= Math.max(0, 1 - dt * 8);
    this.meleeT = Math.max(0, this.meleeT - dt);
    this.throwT = Math.max(0, this.throwT - dt);

    const a = s.adsT;
    const hip = _v.set(0.2, -0.2, -0.47);
    const ads = _e.set(0, -vm.sightY, vm.adsZ ?? -0.37);
    const p = this.vmRoot.position;
    p.lerpVectors(hip, ads, a * a * (3 - 2 * a));
    p.x += vm.offset.x * (1 - a); p.y += vm.offset.y * (1 - a); p.z += vm.offset.z;
    p.x += bobX * 0.6 + this.swayX;
    p.y += bobY * 0.5 + this.swayY;
    p.z += this.kick * 0.035;
    const r = this.vmRoot.rotation;
    r.set(this.kick * 0.05, 0, 0);
    // sprint pose
    const sb = this.sprintBlend;
    p.x += sb * -0.05; p.y += sb * -0.05; p.z += sb * 0.05;
    r.x += sb * -0.35; r.y += sb * 0.75; r.z += sb * 0.25;
    // reload: the gun rolls toward you while the hands work the magazine, bolt or shells
    const gun = s.gun;
    const roll = this._animateParts(gun);
    this.reloadBlend += (roll - this.reloadBlend) * Math.min(1, dt * 9);
    const rb = this.reloadBlend;
    const VP = RELOAD_POSES[this.vm.kind] || RELOAD_POSE;
    r.z += rb * VP[0]; r.x += rb * VP[1]; r.y += rb * VP[2];
    p.x += rb * VP[3]; p.y += rb * VP[4]; p.z += rb * VP[5];
    placeForearm(this.vm);
    if (s.slot === 2 && s.gadgetCd > 0 && (s.gadget.id === 'rpg' || s.gadget.id === 'ugl' || s.gadget.guided)) {
      const t = s.gadgetCd / s.gadget.reload;
      const dip = Math.sin(t * Math.PI);
      r.x -= dip * 0.5; p.y -= dip * 0.1;
    }
    p.y -= this.switchT * 0.5;
    p.y -= Math.sin((this.throwT / 0.45) * Math.PI) * 0.18;
    p.y -= Math.sin((this.meleeT / 0.45) * Math.PI) * 0.12;
    // knife swipe
    if (this.meleeT > 0) {
      const t = 1 - this.meleeT / 0.45;
      this.knife.visible = true;
      this.knife.position.set(lerp(0.25, -0.2, t), -0.12 + Math.sin(t * Math.PI) * 0.05, -0.35);
      this.knife.rotation.set(-0.2, lerp(0.9, -0.6, t), -0.6);
    } else this.knife.visible = false;

    const c = this.vmCam;
    const vfov = lerp(58, 44, a);
    if (Math.abs(c.fov - vfov) > 0.01) { c.fov = vfov; c.updateProjectionMatrix(); }
  }
}
