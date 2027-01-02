// Unarmed cars, and calling one in: a cargo plane flies over and drops it on a parachute next to where you stand
// (SPECIAL OPTIONS on the main menu switches this off). They drive like cars: they steer with their front wheels,
// slide on the handbrake, jump off crests and break down. The models are made in Blender (tools/planes/cars.py).
import * as THREE from 'three';
import { TEAMS, PLAY_HALF, VEHICLES } from './config.js';
import { clamp, wrapAngle, rayAABB, rand, dirFromAngles, saveSettings } from './util.js';
import { modelFile, modelPaint, modelShape } from './realmodels.js';

// soft: how much a bullet does to it (a tank: 1); grip and steer are at low speed
export const CARS = {
  humvee: { name: 'HUMVEE', blurb: 'Goes anywhere, takes the most hits', health: 460, soft: 3, speed: 25, reverse: 8, acc: 7.5, base: 3.3, steer: 0.56, grip: 6.5, mass: 1, paint: [0x74725a, 0x4b4f4a] },
  pickup: { name: 'PICKUP', blurb: 'Fast on the road', health: 280, soft: 6, speed: 31, reverse: 9, acc: 9, base: 3.05, steer: 0.58, grip: 5.6, mass: 0.75, paint: [0xb9b29f, 0x6e2a24] },
  buggy: { name: 'BUGGY', blurb: 'The fastest, and the easiest to stop', health: 190, soft: 8, speed: 36, reverse: 10, acc: 13, base: 2.6, steer: 0.62, grip: 5, mass: 0.5, paint: [0xb08a4c, 0x8a3a22] },
  truck: { name: 'CARGO TRUCK', blurb: 'Slow, heavy, hard to destroy', health: 640, soft: 4, speed: 19, reverse: 6, acc: 4.6, base: 4.2, steer: 0.5, grip: 7, mass: 1.7, paint: [0x656546, 0x474c44] },
};
export const CAR_ORDER = ['humvee', 'pickup', 'buggy', 'truck'];

const G9 = 9.81, _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _m = new THREE.Matrix4(), _box = [];
const TOUCH = { jump: 'BRAKE', crouch: 'CAMERA', fire: 'HORN', weapon1: null, weapon2: null, gadget: null, ads: null, prone: null, reload: null, grenade: null, sprint: null, melee: null };
// where its wheels stand (and how big they are), the driver's eyes, half its width and length, how high it is
const SIZE = {
  humvee: { wheels: [[-0.94, 0.47, -1.63], [0.94, 0.47, -1.63], [-0.94, 0.47, 1.67], [0.94, 0.47, 1.67]], r: 0.47, head: [-0.62, 1.6, 0], half: [1.12, 2.35], top: 1.86 },
  pickup: { wheels: [[-0.77, 0.39, -1.62], [0.77, 0.39, -1.62], [-0.77, 0.39, 1.42], [0.77, 0.39, 1.42]], r: 0.4, head: [-0.42, 1.44, -0.12], half: [0.94, 2.5], top: 1.75 },
  buggy: { wheels: [[-0.96, 0.42, -1.3], [0.96, 0.42, -1.3], [-0.96, 0.42, 1.25], [0.96, 0.42, 1.25]], r: 0.43, head: [-0.34, 1.34, 0.1], half: [1.08, 1.95], top: 1.86 },
  truck: { wheels: [[-0.96, 0.52, -2.35], [0.96, 0.52, -2.35], [-0.92, 0.52, 1.35], [0.92, 0.52, 1.35], [-0.92, 0.52, 2.55], [0.92, 0.52, 2.55]], r: 0.52, head: [-0.5, 2.0, -0.62], half: [1.2, 3.55], top: 2.8 },
};
const EMPTY = new THREE.BufferGeometry();
let GLASS = null;
// the body near and far off, its wheel (drawn once, 5 m up in the file), its glass and the soldier at the wheel
const rest = (n) => n !== 'rotor' && n !== 'pit' && n !== 'glass', CUTS = {
  body: [(n, far) => !far && rest(n)], far: [(n, far) => far && rest(n)], wheel: [(n, far) => !far && n === 'rotor', [0, 5, 0]], wheelFar: [(n, far) => far && n === 'rotor', [0, 5, 0]],
  glass: [(n, far) => !far && n === 'glass'], man: [(n, far) => !far && n === 'pit'],
};
const low = (game) => game.qualityName() === 'low';
const dress = (game, kind, team) => modelFile(kind + (team ? 1 : '')).then((D) => {
  if (!D) return null;
  GLASS ||= new THREE.MeshStandardMaterial({ color: 0x141c20, roughness: 0.07, metalness: 0.35, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
  const id = kind + team, L = low(game);
  return { ...modelShape(D, CUTS), paint: modelPaint(id, D, L), burnt: modelPaint(id + 'burnt', D, L, { color: 0x3a3530, roughnessMap: null, metalnessMap: null, roughness: 1, metalness: 0.1 }) };
});

export class Car {
  constructor(game, team, kind) {
    const D = CARS[kind], S = SIZE[kind];
    this.game = game; this.team = team; this.kind = kind; this.def = D; this.S = S;
    this.slot = 99;             // (the engine never spawns it)
    this.soft = D.soft;         // soldiers shoot at whoever drives it
    this.noBots = true;         // bots leave it to you
    this.isCar = true;
    this.name = D.name; this.label = 'CAR'; this.gunName = '';
    this.markerHeight = S.top + 1.2;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.roll = 0; this.speed = 0; this.turretYaw = 0; this.gunPitch = 0;
    this.lean = 0; this.nod = 0; this.steerA = 0; this.spin = 0; this.rpm = 0.15; this.air = false;
    this.maxHealth = this.health = D.health;
    this.alive = this.exists = false; this.driver = null; this.claimedBy = null;
    this.lastDamageT = -100; this.lastAttacker = null; this.spottedUntil = 0; this.miniUntil = 0;
    this.reload = 0; this.coax = { reloading: false, mag: 0 };
    this.input = { throttle: 0, steer: 0, aimYaw: 0, aimPitch: 0, fire: false, fireMG: false, brake: false };
    this.inside = false;
    this.sag = S.wheels.map(() => 0);
    this.hull = new THREE.Group(); this.hull.rotation.order = 'YXZ';
    this.M = null;              // (its model, once it's loaded)
    this.body = new THREE.Mesh(EMPTY); this.glass = new THREE.Mesh(EMPTY); this.man = new THREE.Mesh(EMPTY);
    this.wheels = new THREE.InstancedMesh(EMPTY, undefined, S.wheels.length);
    this.wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.wheels.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 4.5);
    for (const m of [this.body, this.wheels, this.man]) { m.castShadow = m.receiveShadow = true; }
    for (const m of [this.body, this.wheels, this.man, this.glass]) { m.visible = false; this.hull.add(m); }
    dress(game, kind, team).then((M) => {
      if (!M) return;
      this.M = M; this.glass.geometry = M.glass || EMPTY; this.glass.material = GLASS; this.man.geometry = M.man; this.man.material = M.paint;
      this.body.material = this.wheels.material = this.burst ? M.burnt : M.paint; this.body.visible = this.wheels.visible = true; this._near(0);
    });
    this._wheels();
    game.scene.add(this.hull);
  }

  remove() {
    const g = this.game, i = g.vehicles.indexOf(this);
    if (this.driver) this.removeDriver(this.driver, true);
    if (i >= 0) g.vehicles.splice(i, 1);
    g.scene.remove(this.hull); this.wheels.dispose();
    this.exists = this.alive = false;
  }

  // (what the engine calls on every vehicle)
  spawn() {}
  rebuildModel() {}
  touchLabels() { return TOUCH; }
  get center() { return _w.set(this.pos.x, this.pos.y + 0.9, this.pos.z); }
  hudLine() { return `${Math.round(Math.hypot(this.vel.x, this.vel.z) * 3.6)} KM/H`; }
  blastDist(x, y, z) { return Math.max(0, Math.hypot(this.pos.x - x, this.pos.y + 0.8 - y, this.pos.z - z) - 1.6); }

  enter(s) {
    if (!this.alive || this.driver) return false;
    this.driver = s; s.vehicle = this; s.stance = 0; s.sprinting = false; s.adsT = 0;
    this.turretYaw = this.yaw;
    if (s.isPlayer) { this.lookT = 0; panel(this); }
    this.game.audio.foley('cover', this.pos.x, this.pos.y + 1, this.pos.z, s.isPlayer, 0.6);
    this.game.emit('enterVehicle', { soldier: s, vehicle: this });
    return true;
  }

  removeDriver(s, place = true) {
    if (this.driver !== s) return;
    this.driver = null; s.vehicle = null; this.man.visible = false;
    Object.assign(this.input, { throttle: 0, steer: 0, brake: false });
    if (s.isPlayer) panel(null);
    if (!place) return;
    const w = this.game.world, [hw, hl] = this.S.half, rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw), fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    for (const [a, b] of [[-hw - 0.6, 0], [hw + 0.6, 0], [-hw - 0.6, -1.4], [hw + 0.6, -1.4], [0, -hl - 0.7], [0, hl + 0.7]]) {
      const x = this.pos.x + rx * a + fx * b, z = this.pos.z + rz * a + fz * b, y = w.heightAt(x, z);
      if (!w.isFree(x, y, z, 0.4, 1.8)) continue;
      s.pos.set(x, y + 0.05, z); s.vel.set(this.vel.x * 0.4, 0, this.vel.z * 0.4);
      this.game.emit('exitVehicle', { soldier: s, vehicle: this });
      return;
    }
    s.pos.set(this.pos.x, this.pos.y + this.S.top + 0.3, this.pos.z);
    this.game.emit('exitVehicle', { soldier: s, vehicle: this });
  }

  damage(amount, attacker, weapon) {
    if (!this.alive || amount <= 0 || (attacker && attacker.team === this.team)) return;
    const g = this.game;
    if (g.hasFilter('vehicleDamage')) {
      const f = g.filter('vehicleDamage', { vehicle: this, attacker, amount, weapon });
      if (!f || !((amount = Number(f.amount) || 0) > 0)) return;
    }
    this.health -= amount; this.lastDamageT = g.time;
    if (attacker) this.lastAttacker = attacker;
    if (this.driver) { this.driver.lastDamageT = g.time; g.emit('vehicleDamage', { vehicle: this, amount, attacker }); }
    if (this.health <= 0) this.destroy(attacker, weapon);
  }

  destroy(attacker, weapon) {
    if (!this.alive) return;
    const g = this.game, p = this.pos;
    this.alive = false; this.health = 0; this.respawnT = 28;
    g.effects.explosion(p.x, p.y + 1, p.z, 1.3); g.audio.explosion(p.x, p.y, p.z, 1.2);
    g.effects.fireAt(p.x, p.y + 0.8, p.z, 0.5, this.respawnT - 3, this, true);
    if (this.M) this.body.material = this.wheels.material = this.M.burnt;
    this.man.visible = false; this.burst = 0.16; this.vel.y = 3.4; this.air = true; this.kick = rand(-0.5, 0.5);
    const d = this.driver;
    if (d) {
      this.driver = null; d.vehicle = null; d.pos.copy(p);
      if (d.isPlayer) panel(null);
      d.takeDamage(999, attacker, { weapon: weapon || 'EXPLOSION', force: true, noRevive: true, explosive: true });
    }
    g.emit('vehicleDestroyed', { vehicle: this, attacker, weapon });
  }

  _local(x, z) { const dx = x - this.pos.x, dz = z - this.pos.z, c = Math.cos(this.yaw), s = Math.sin(this.yaw); return [dx * c - dz * s, -dx * s - dz * c]; }

  pushOut(s) {
    if (!this.exists || s.pos.y > this.pos.y + this.S.top) return;
    let [lx, lf] = this._local(s.pos.x, s.pos.z);
    const hw = this.S.half[0] + 0.32, hl = this.S.half[1] + 0.32;
    if (Math.abs(lx) >= hw || Math.abs(lf) >= hl) return;
    if (hw - Math.abs(lx) < hl - Math.abs(lf)) lx = Math.sign(lx || 1) * hw; else lf = Math.sign(lf || 1) * hl;
    const c = Math.cos(this.yaw), n = Math.sin(this.yaw);
    s.pos.x = this.pos.x + lx * c - lf * n; s.pos.z = this.pos.z - lx * n - lf * c;
  }

  rayHit(ox, oy, oz, dx, dy, dz, maxT) {
    if (!this.exists) return Infinity;
    const [a, b] = this._local(ox, oz), c = Math.cos(this.yaw), n = Math.sin(this.yaw), [hw, hl] = this.S.half;
    const y = oy - this.pos.y, da = dx * c - dz * n, db = -dx * n - dz * c, t = Math.min(rayAABB(a, y, b, da, dy, db, -hw, 0.25, -hl, hw, Math.min(1.25, this.S.top * 0.68), hl, maxT), rayAABB(a, y, b, da, dy, db, -hw * 0.86, 0.9, -hl * 0.62, hw * 0.86, this.S.top, hl * (this.kind === 'truck' ? 0.1 : 0.4), maxT));
    return this.kind === 'truck' ? Math.min(t, rayAABB(a, y, b, da, dy, db, -hw, 1, -hl, hw, this.S.top, 0.2, maxT)) : t;
  }

  // the player at the wheel (player.js hands over to this)
  drive(pc, dt) {
    const g = this.game, inp = g.input, s = pc.s, look = inp.lookDelta(), sens = 0.0022 * g.settings.sensitivity;
    pc.camYaw = wrapAngle(pc.camYaw - look.x * sens); pc.camPitch = clamp(pc.camPitch - look.y * sens, -0.9, 0.5);
    // (left alone, the view comes round behind the car)
    this.lookT = Math.abs(look.x) + Math.abs(look.y) > 0.5 ? 1.6 : (this.lookT || 0) - dt;
    if (this.lookT <= 0 && this.speed > 3) { const k = Math.min(1, dt * 2.2); pc.camYaw = wrapAngle(pc.camYaw + wrapAngle(this.yaw - pc.camYaw) * k); pc.camPitch += (-0.12 - pc.camPitch) * k; }
    const mv = inp.moveAxes(), I = this.input;
    I.throttle = mv.y; I.steer = mv.x; I.brake = inp.down('jump');
    if (inp.pressed('crouch')) { this.inside = !this.inside; g.audio.click(); }
    if (inp.pressed('fire')) g.audio.horn(this.kind === 'truck' ? 0.72 : this.kind === 'buggy' ? 1.3 : 1);
    if (inp.pressed('spot')) { s.yaw = pc.camYaw; s.pitch = pc.camPitch; if (g.combat.spot(s, 0.1, 350)) g.hud.toast('ENEMY SPOTTED'); }
    pc.context = { kind: 'exit', label: 'GET OUT' };
    if (inp.pressed('use')) { this.removeDriver(s, true); s.yaw = pc.camYaw; s.pitch = 0; pc.context = null; }
    g.hud.setPrompt(null);
  }

  // the player's view: behind the car, or from the driver's seat
  camera(pc, sx, sy) {
    const g = this.game, cam = pc.camera, w = g.world, fast = clamp(this.speed / 36, 0, 1);
    this.hull.updateMatrixWorld(true);
    this.man.visible = !this.inside;
    if (this.inside) {
      cam.position.fromArray(this.S.head).applyMatrix4(this.hull.matrixWorld);
      _e.set(pc.camPitch + sy, clamp(wrapAngle(pc.camYaw - this.yaw), -2.3, 2.3) + sx, 0, 'YXZ');
      cam.quaternion.copy(this.hull.quaternion).multiply(_q.setFromEuler(_e));
      pc.s.yaw = pc.camYaw;
      return Math.max(g.settings.fov, 70) + fast * 5;
    }
    const d = dirFromAngles(pc.camYaw, pc.camPitch, _v), long = this.kind === 'truck' ? 10.5 : 7.6, py = this.pos.y + this.S.top * 0.75 + 0.7;
    const h = w.raycast(this.pos.x, py, this.pos.z, -d.x, -d.y + 0.1, -d.z, long, true), dist = h.hit ? Math.max(2.4, h.t - 0.35) : long;
    cam.position.set(this.pos.x - d.x * dist, py - d.y * dist + 0.1 * dist, this.pos.z - d.z * dist);
    cam.position.y = Math.max(cam.position.y, w.heightAt(cam.position.x, cam.position.z) + 0.45);
    cam.rotation.set(pc.camPitch + sy, pc.camYaw + sx, 0, 'YXZ');
    pc.s.yaw = pc.camYaw;
    return g.settings.fov + fast * 8;
  }

  // what the car would run into at (px, pz); act: small trees go down in front of it
  _hits(px, pz, act) {
    const g = this.game, w = g.world, fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), r = this.S.half[0] * 0.94, l = this.S.half[1] - r * 0.9, out = [], sp = Math.hypot(this.vel.x, this.vel.z);
    for (const o of [-l, 0, l]) {
      const cx = px + fx * o, cz = pz + fz * o;
      w.queryBoxes(cx - r, this.pos.y + 0.5, cz - r, cx + r, this.pos.y + this.S.top, cz + r, _box);
      for (const b of _box) {
        if (!b.active || out.includes(b)) continue;
        const qx = clamp(cx, b.minX, b.maxX), qz = clamp(cz, b.minZ, b.maxZ);
        if ((qx - cx) ** 2 + (qz - cz) ** 2 > r * r) continue;
        const d = b.data || {};
        if (d.rubble || b.maxY < this.pos.y + 0.55) continue;
        if (act && d.tree !== undefined && sp * this.def.mass > 7) { w.destroyTree(d.tree); this.vel.multiplyScalar(0.72); this._crash(5); continue; }
        out.push(b);
      }
    }
    return out;
  }
  _blocked(x, z) {
    const hits = this._hits(x, z, true);
    if (hits.length) { const now = this._hits(this.pos.x, this.pos.z, false); if (hits.some((b) => !now.includes(b))) return true; }
    for (const v of this.game.vehicles) {
      if (v === this || !v.exists || v.isAircraft && v.pos.y > this.pos.y + 4) continue;
      const near = v.isCar ? 3.1 : 5, dn = (v.pos.x - x) ** 2 + (v.pos.z - z) ** 2;
      if (dn < near * near && dn < (v.pos.x - this.pos.x) ** 2 + (v.pos.z - this.pos.z) ** 2) return true;
    }
    return false;
  }
  _crash(speed) {
    const g = this.game, p = this.pos;
    g.audio.impact(p.x, p.y + 0.5, p.z, true); if (speed > 6) g.audio.crumble(p.x, p.y, p.z, false);
    if (this.driver && this.driver.isPlayer) { g.effects.addShake(clamp(speed / 30, 0.05, 0.6)); g.vibrate(40); }
  }

  update(dt) {
    if (!this.exists) return;
    const g = this.game, w = g.world, D = this.def, S = this.S, I = this.input, p = this.pos, V = this.vel;
    if (!this.alive) { this.respawnT -= dt; if (this.respawnT <= 0) { g.cars.drop(this); return; } }
    const on = this.alive && this.driver;
    // standing empty it costs nothing, and far away it isn't drawn
    const C = g.camera.position, far = (C.x - p.x) ** 2 + (C.z - p.z) ** 2;
    this.hull.visible = far < (g.qualityName() === 'low' ? 280 : 480) ** 2;
    if (on || !this.alive || this.air || Math.abs(V.x) + Math.abs(V.z) > 0.05 || g.time - this.lastDamageT < 12) this.restT = 0;
    else if ((this.restT = (this.restT || 0) + dt) > 2) return;
    if (!on) { I.throttle = 0; I.steer = 0; I.brake = false; }
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let f = V.x * fx + V.z * fz, l = V.x * rx + V.z * rz;
    // the wheels turn less the faster it goes
    const lim = D.steer / (1 + Math.max(0, Math.abs(f) - 4) * 0.1);
    this.steerA += clamp(-I.steer * lim - this.steerA, -2.6 * dt, 2.6 * dt);
    if (!this.air) {
      const wet = w.isWater(p.x, p.z) ? clamp((w.water - w.heightAt(p.x, p.z)) / 1.1, 0, 1) : 0, top = D.speed * (1 - wet * 0.8), th = this.alive ? I.throttle : 0;
      let a = 0;
      if (th * f < -0.5) a = Math.sign(th) * 15;                                        // braking
      else if (th > 0) a = D.acc * th * Math.max(0, 1 - Math.max(0, f) / top) * 1.5;
      else if (th < 0) a = D.acc * th * Math.max(0, 1 - Math.max(0, -f) / D.reverse);
      a -= G9 * Math.sin(this.pitch) * 0.55;
      const drag = I.brake || !this.alive ? 9 : th === 0 ? (on ? 2.2 : 6) : 0.25;
      f += a * dt; f -= Math.sign(f) * Math.min(Math.abs(f), (drag + wet * Math.abs(f) * 0.9) * dt);
      l *= Math.exp(-(I.brake ? 1.1 : D.grip) * dt);
      const turn = (f / D.base) * Math.tan(this.steerA) * (I.brake ? 1.35 : 1);
      this.yaw = wrapAngle(this.yaw + clamp(turn, -2.6, 2.6) * dt);
      this.lean += (clamp(turn * f * 0.006, -0.1, 0.1) - this.lean) * Math.min(1, dt * 6);
      this.nod += (clamp(a * 0.0042, -0.06, 0.05) - this.nod) * Math.min(1, dt * 6);
      if (wet > 0.95) this.damage(this.maxHealth * 0.09 * dt, null, 'WATER');
    } else { this.lean *= 1 - dt; this.nod *= 1 - dt; }
    // (the speed keeps its direction while the car turns under it: that's the slide)
    V.x = fx * f + rx * l; V.z = fz * f + rz * l;
    const nx = p.x + V.x * dt, nz = p.z + V.z * dt, sp = Math.hypot(V.x, V.z);
    if (sp > 0.01 && this._blocked(nx, nz)) {
      // along the wall if it can, else back off it
      if (!this._blocked(nx, p.z)) { p.x = nx; V.z *= -0.1; V.x *= 0.9; }
      else if (!this._blocked(p.x, nz)) { p.z = nz; V.x *= -0.1; V.z *= 0.9; }
      else { V.x *= -0.22; V.z *= -0.22; }
      // (what it cost is the speed it lost: scraping along a wall is not a crash)
      const lost = sp - Math.hypot(V.x, V.z);
      if (lost > 2.5 && g.time - (this.hitT ?? -9) > 0.5) { this.hitT = g.time; this._crash(lost); if (lost > 9) this.damage(Math.min(D.health * 0.35, (lost - 7) * 6), null, 'CRASH'); }
    } else { p.x = nx; p.z = nz; }
    const edge = PLAY_HALF + 25; p.x = clamp(p.x, -edge, edge); p.z = clamp(p.z, -edge, edge);
    this.speed = V.x * fx + V.z * fz;
    this._ground(dt, fx, fz, rx, rz);
    this.turretYaw = this.yaw;

    // the engine: it revs with the speed inside each gear
    const gear = (Math.abs(this.speed) / D.speed) * 4, rev = on ? 0.18 + (gear % 1) * 0.5 + Math.min(gear, 1) * 0.12 + Math.abs(I.throttle) * 0.16 : 0;
    this.rpm += (rev - this.rpm) * Math.min(1, dt * 7);
    this.spin += (this.speed / S.r) * dt;
    this._marks(dt, l, I.brake, sp);
    if (this.alive) {
      if (sp > 4) this._run(rx, rz, fx, fz);
      if (g.time - this.lastDamageT > 9 && this.health < this.maxHealth) this.health = Math.min(this.maxHealth, this.health + 9 * dt);
      if (this.health < this.maxHealth * 0.4 && Math.random() < dt * 12) g.effects.smoke.add(p.x + fx * 1.6, p.y + 1.2, p.z + fz * 1.6, rand(-0.4, 0.4), rand(1.4, 2.6), rand(-0.4, 0.4), 2.2, 0.6, 2.8, this.health < this.maxHealth * 0.2 ? 0x262321 : 0x6b665f, 0.5, -0.2, 0.3);
    } else if (Math.random() < dt * 8) g.effects.smoke.add(p.x + rand(-1, 1), p.y + 1.4, p.z + rand(-1, 1), rand(-0.4, 0.4), rand(1.6, 3), rand(-0.4, 0.4), rand(2, 4), 1, 4.4, 0x2a2622, 0.55, -0.3, 0.3);
    if (this.driver) { this.driver.pos.copy(p); this.driver.vel.set(V.x, 0, V.z); this.man.visible = !(this.driver.isPlayer && this.inside && g.state === 'playing'); }
    this._sync();
  }

  // Each wheel finds the ground; the body lies on the four of them, and flies when the ground drops away faster
  _ground(dt, fx, fz, rx, rz) {
    const w = this.game.world, S = this.S, p = this.pos, V = this.vel, W = S.wheels, n = W.length;
    const zF = -W[0][2], zR = W[n - 1][2], x = W[1][0];
    const h = (a, b) => w.heightAt(p.x + rx * a + fx * b, p.z + rz * a + fz * b);
    const fl = h(-x, zF), fr = h(x, zF), rl = h(-x, -zR), rr = h(x, -zR);
    const ty = ((fl + fr) * zR + (rl + rr) * zF) / (2 * (zF + zR)), was = this._gy ?? ty;
    if (this.air) {
      V.y -= G9 * 1.25 * dt; p.y += V.y * dt;
      if (this.kick) this.roll += this.kick * dt;
      if (p.y <= ty) {
        const hit = -V.y - Math.max(0, (was - ty) / Math.max(dt, 1e-3));
        p.y = ty; this.air = false; this.kick = 0;
        if (hit > 3) { this.game.effects.dust(p.x, p.y + 0.2, p.z, 2.4, 10, 0xa89a80); this.nod = -0.05; this._crash(hit); if (hit > 12) this.damage(Math.min(this.def.health * 0.5, (hit - 11) * 14), null, 'CRASH'); }
        V.y = 0;
      }
    } else {
      const rate = clamp((ty - was) / Math.max(dt, 1e-3), -30, 14);
      // over a crest: the ground falls away under it faster than it can follow
      if (rate < (V.y || 0) - G9 * 1.25 * dt * 3 - 1.2 && Math.abs(this.speed) > 9) { this.air = true; V.y = Math.min(7, Math.max(0, V.y)); p.y += V.y * dt; }
      else { p.y += (ty - p.y) * Math.min(1, dt * 16); V.y = rate; }
    }
    this._gy = ty;
    if (!this.air) {
      const k = Math.min(1, dt * 9);
      this.pitch += (Math.atan2((fl + fr - rl - rr) / 2, zF + zR) - this.pitch) * k;
      this.roll += (Math.atan2((fr + rr - fl - rl) / 2, 2 * x) - this.roll) * k;
    } else this.pitch += (clamp(V.y * 0.02, -0.25, 0.2) - this.pitch) * Math.min(1, dt * 1.5);
    // the springs: how far each wheel is from the body's plane
    for (let i = 0; i < n; i++) {
      const [a, , b] = W[i], plane = p.y - b * Math.sin(this.pitch) + a * Math.sin(this.roll), want = this.air ? -0.13 : clamp(h(a, -b) - plane, -0.13, 0.15);
      this.sag[i] += (want - this.sag[i]) * Math.min(1, dt * 18);
    }
  }

  _marks(dt, slide, brake, sp) {
    const g = this.game, p = this.pos;
    if (this.air || sp < 2) return;
    const m = this._mark || (this._mark = { x: p.x, z: p.z });
    if ((p.x - m.x) ** 2 + (p.z - m.z) ** 2 > 1) { m.x = p.x; m.z = p.z; g.effects.trackMark(p.x, p.z, this.yaw, this.S.wheels[1][0], 0.27, 1.1); }
    const hard = Math.abs(slide) > 2.2 || (brake && sp > 5);
    if (Math.random() < dt * (hard ? 26 : sp * 0.45)) {
      const s = Math.random() < 0.5 ? -1 : 1, bx = Math.sin(this.yaw) * 1.8 + Math.cos(this.yaw) * s, bz = Math.cos(this.yaw) * 1.8 - Math.sin(this.yaw) * s;
      g.effects.smoke.add(p.x + bx, p.y + 0.25, p.z + bz, rand(-0.8, 0.8) - this.vel.x * 0.05, rand(0.4, 1.2), rand(-0.8, 0.8) - this.vel.z * 0.05, hard ? 2 : 1.4, 0.7, hard ? 3.4 : 2.4, 0xa89a80, hard ? 0.4 : 0.26, -0.1, 0.8);
    }
  }

  // enemies in its way
  _run() {
    for (const s of this.game.soldiers) {
      if (s.state !== 'alive' || s.vehicle || s.team === this.team) continue;
      if (Math.abs(s.pos.x - this.pos.x) > 4.5 || Math.abs(s.pos.z - this.pos.z) > 4.5) continue;
      const [a, b] = this._local(s.pos.x, s.pos.z);
      if (Math.abs(a) < this.S.half[0] + 0.35 && Math.abs(b) < this.S.half[1] + 0.5 && s.pos.y < this.pos.y + 1.6) { s.takeDamage(300, this.driver, { weapon: 'ROADKILL', noRevive: true }); this.vel.multiplyScalar(0.9); this._crash(4); }
    }
  }

  _wheels() {
    const W = this.S.wheels, F = this.steerA;
    for (let i = 0; i < W.length; i++) {
      const [x, y, z] = W[i], left = x < 0;
      // (the left ones are the right one turned round, so they roll the other way about)
      _e.set(0, (z < 0 && i < 2 ? F : 0) + (left ? Math.PI : 0), 0, 'YXZ'); _q.setFromEuler(_e);
      _m.compose(_v.set(x, y + this.sag[i] - (this.burst || 0), z), _q.multiply(_qx.setFromAxisAngle(AX, left ? this.spin : -this.spin)), ONE);
      this.wheels.setMatrixAt(i, _m);
    }
    this.wheels.instanceMatrix.needsUpdate = true;
  }

  // far off (d2: the distance, squared) a simpler body and wheels, its windows painted on; no glass in front of your own eyes
  _near(d2) {
    const M = this.M; if (!M) return;
    const f = d2 > (low(this.game) ? 28 : 55) ** 2;
    this.body.geometry = f ? M.far : M.body; this.wheels.geometry = f ? M.wheelFar : M.wheel;
    this.glass.visible = !f && !this.burst && !(this.inside && this.driver);
  }

  _sync() {
    this.hull.position.copy(this.pos); if (this.burst) this.hull.position.y -= this.burst;
    this.hull.rotation.set(this.pitch, this.yaw, this.roll);
    const cam = this.game.camera, d2 = cam ? cam.position.distanceToSquared(this.pos) : 0;
    this._near(d2);
    if (d2 > 260 * 260 && !this.driver) return;
    this.body.rotation.set(this.nod, 0, this.lean);
    this.glass.rotation.copy(this.body.rotation); this.man.rotation.copy(this.body.rotation);
    this._wheels();
  }
}
const _qx = new THREE.Quaternion(), AX = new THREE.Vector3(1, 0, 0), ONE = new THREE.Vector3(1, 1, 1);

// The corner panel's name and keys while you drive a car, and the tank's again after
let kept = null;
function panel(car) {
  const t = document.getElementById('vh-title'), k = document.querySelector('.vh-keys');
  if (!t || !k) return;
  if (car) {
    kept ||= [t.textContent, k.innerHTML];
    t.textContent = car.def.name; k.innerHTML = '<kbd>SPACE</kbd> handbrake <kbd>C</kbd> camera <kbd>E</kbd> get out';
  } else if (kept) { t.textContent = kept[0] || VEHICLES.tank.name; k.innerHTML = kept[1]; kept = null; }
}

// ---------------------------------------------------------------- calling one in
const COOL = 60, MAX_CARS = 3;

export class CarDrop {
  constructor(game) {
    this.game = game; this.list = []; this.stood = []; this.falling = []; this.readyAt = 0; this.plane = null; this.open = false;
    this.el = document.createElement('div'); this.el.id = 'car-menu'; this.el.hidden = true;
    this.el.innerHTML = '<p>CAR DROP</p><div>' + CAR_ORDER.map((k, i) => `<button data-car="${k}"><kbd>${i + 1}</kbd><b>${CARS[k].name}</b><span>${CARS[k].blurb}</span></button>`).join('') + '</div>';
    document.body.appendChild(this.el);
    const pick = (e) => { const b = e.target.closest('[data-car]'); if (!b) return; e.preventDefault(); this.menu(false); this.call(b.dataset.car); };
    this.el.addEventListener('touchstart', pick, { passive: false }); this.el.addEventListener('click', pick);
    // while the list is open 1 to 4 pick from it (not a weapon) and Escape closes it
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (i < 0 && e.code !== 'Escape') return;
      e.preventDefault(); e.stopImmediatePropagation(); this.menu(false);
      if (i >= 0) this.call(CAR_ORDER[i]);
    }, true);
  }

  // why there's no calling one now ('' if there is); null: the option is off or doesn't belong in this battle
  refusal() {
    const g = this.game, P = g.player, C = g.__campaign, M = g.__mp;
    if (g.settings.carDrop === false || (C && C.active && C.active.def && C.active.def.noCallIns) || (PLAY_HALF > 900 && g.mods.currentBattle() !== 'all-out')) return null;
    if (M && M.live && M.live()) return 'NOT IN ONLINE GAMES YET';
    if (!P || P.state !== 'alive' || g.state !== 'playing') return 'NOT NOW';
    if (P.vehicle || P.ride) return 'GET OUT FIRST';
    if (g.time < this.readyAt) return `CAR IN ${Math.ceil(this.readyAt - g.time)}s`;
    return '';
  }

  toggle() {
    if (this.open) { this.menu(false); return; }
    const no = this.refusal();
    if (no === null) return;
    if (no) { this.game.hud.toast(no); this.game.audio.empty(); return; }
    this.menu(true);
  }
  menu(on) { this.open = on; this.el.hidden = !on; if (on) { if (!this.plane) this._plane(); modelFile('chute'); this.closeAt = this.game.time + 8; this.game.audio.click(); } }

  // open, level ground with nothing over it near (x, z), ahead of you first
  _spot(P) {
    const w = this.game.world, near = [];
    for (let r = 6; r <= 34; r += 3.5) for (let k = 0; k < 10; k++) {
      const a = P.yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.63, x = P.pos.x - Math.sin(a) * r, z = P.pos.z - Math.cos(a) * r;
      if (Math.max(Math.abs(x), Math.abs(z)) > PLAY_HALF - 8 || w.isWater(x, z)) continue;
      const y = w.heightAt(x, z);
      if ([[3, 0], [-3, 0], [0, 3], [0, -3]].some(([a2, b]) => Math.abs(w.heightAt(x + a2, z + b) - y) > 1.1)) continue;
      w.queryBoxes(x - 4, y + 0.3, z - 4, x + 4, y + 70, z + 4, near);
      if (near.some((b) => b.active)) continue;
      if (this.game.vehicles.some((v) => v.exists && Math.hypot(v.pos.x - x, v.pos.z - z) < 7)) continue;
      return new THREE.Vector3(x, y, z);
    }
    return null;
  }

  call(kind) {
    const g = this.game, P = g.player, no = this.refusal();
    if (no !== '') { if (no) g.hud.toast(no); return false; }
    const at = this._spot(P);
    if (!at) { g.hud.toast('NO OPEN GROUND HERE'); g.audio.empty(); return false; }
    g.settings.carKind = kind; saveSettings(g.settings);
    this.readyAt = g.time + COOL;
    // (no more than three: the oldest one standing empty goes)
    while (this.list.length >= MAX_CARS) { const old = this.list.find((c) => !c.driver); if (!old) break; this.drop(old); }
    if (!this.plane) this._plane();
    dress(g, kind, P.team);     // (here by the time it's let go)
    const dir = new THREE.Vector3(-Math.sin(P.yaw + rand(-0.25, 0.25)), 0, 0); dir.z = -Math.sqrt(1 - dir.x * dir.x) * Math.sign(Math.cos(P.yaw) || 1);
    const pl = this.plane; pl.at = at; pl.dir = dir; pl.t = -430; pl.kind = kind; pl.team = P.team; pl.owner = P; pl.done = false; pl.alt = at.y + 88;
    pl.mesh.visible = true; pl.mesh.rotation.y = Math.atan2(-dir.x, -dir.z);
    g.hud.toast(`${CARS[kind].name} ON ITS WAY · GREEN SMOKE`);
    g.audio._tone(880, 0.07, 'square', 0.05); g.audio._tone(1180, 0.09, 'square', 0.05, 0.1);
    return true;
  }

  _plane() {
    const mesh = new THREE.Group(), body = new THREE.Mesh(EMPTY), blades = new THREE.InstancedMesh(EMPTY, undefined, 4), pl = this.plane = { mesh, body, blades, M: null, spin: 0 };
    blades.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, -6), 14);
    body.castShadow = true; mesh.visible = body.visible = blades.visible = false; mesh.add(body, blades); this.game.scene.add(mesh);
    modelFile('cargo').then((D) => {
      if (!D) return;
      pl.M = modelShape(D, { body: [(n, far) => !far && !n.startsWith('prop')], far: [(n, far) => far], blades: [(n) => n.startsWith('prop'), HUBS[1], true] });
      body.geometry = pl.M.body; blades.geometry = pl.M.blades; body.material = blades.material = modelPaint('cargo', D, low(this.game)); body.visible = blades.visible = true;
    });
  }

  // a car lets go of the plane: under its parachute until it stands on the ground
  _release(pl) {
    const car = new Car(this.game, pl.team, pl.kind), [hw, hl] = car.S.half, chute = new THREE.Group(), cloth = new THREE.Mesh(EMPTY), lines = new THREE.LineSegments(chuteLines(hw * 0.8, hl * 0.7, 7), LINE);
    modelFile('chute').then((D) => { if (D) { cloth.geometry = modelShape(D, { cloth: [(n, far) => far === low(this.game)] }).cloth; cloth.material = modelPaint('chute', D, low(this.game)); } });
    cloth.castShadow = true; chute.add(lines, cloth); chute.visible = false; this.game.scene.add(chute);
    car.yaw = Math.atan2(-pl.dir.x, -pl.dir.z); car.pos.copy(pl.mesh.position); car.pos.y -= 3;
    this.falling.push({ car, chute, at: pl.at, vy: -1, vx: pl.dir.x * 45, vz: pl.dir.z * 45, t: 0, open: 0, owner: pl.owner });
  }

  // one standing at (x, z) from the start of the battle (ALL-OUT's bases and flags); the battle looks after it
  park(team, kind, x, z, yaw) {
    const g = this.game, car = new Car(g, team, kind);
    car.pos.set(x, g.world.heightAt(x, z), z); car.yaw = car.turretYaw = yaw; car.exists = car.alive = true; car.parked = true;
    g.vehicles.push(car); this.stood.push(car);
    return car;
  }

  drop(car) { const i = this.list.indexOf(car); if (i >= 0) this.list.splice(i, 1); const k = this.stood.indexOf(car); if (k >= 0) this.stood.splice(k, 1); car.remove(); }

  // a new battle, or back to the menu: none left
  clear() {
    for (const c of [...this.list, ...this.stood]) this.drop(c);
    for (const f of this.falling) { if (!f.landed) { this.game.scene.remove(f.car.hull); f.car.wheels.dispose(); } this._fold(f); }
    this.falling.length = 0; this.readyAt = 0; this.menu(false);
    if (this.plane) this.plane.mesh.visible = false;
    this.game.audio.setProps(false, 0);
    panel(null);
  }
  _fold(f) { this.game.scene.remove(f.chute); f.chute.children[0].geometry.dispose(); }

  update(dt) {
    const g = this.game;
    if (this.open && (g.state !== 'playing' || g.time > this.closeAt || g.player.state !== 'alive')) this.menu(false);
    const pl = this.plane;
    if (pl && pl.mesh.visible) {
      pl.t += 78 * dt;
      const m = pl.mesh.position.set(pl.at.x + pl.dir.x * pl.t, pl.alt + Math.max(0, pl.t) * 0.06, pl.at.z + pl.dir.z * pl.t);
      pl.spin += dt * 38;
      const away = m.distanceTo(g.camera.position), f = away > (low(g) ? 140 : 300);
      for (let i = 0; i < 4; i++) pl.blades.setMatrixAt(i, _m.makeRotationZ(pl.spin + i).setPosition(...HUBS[i]));
      pl.blades.instanceMatrix.needsUpdate = true;
      if (pl.M) { pl.body.geometry = f ? pl.M.far : pl.M.body; pl.blades.visible = !f; }
      g.audio.setProps(true, away);
      if (!pl.done && pl.t > -34) { pl.done = true; this._release(pl); }
      if (pl.t > 900) { pl.mesh.visible = false; g.audio.setProps(false, 0); }
    }
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i], c = f.car, p = c.pos;
      f.t += dt;
      if (f.landed) {
        // the empty parachute sinks beside the car
        const k = Math.min(1, f.t / 2.6), up = Math.max(0.06, 1 - k * 1.1);
        f.chute.position.x += dt * 1.9 * (1 - k); f.chute.position.y = f.at.y + 0.1 + (f.h - f.at.y) * up * (1 - k * 0.5); f.chute.scale.set(1 + k * 0.12, up * 0.6 + 0.02, 1 + k * 0.12); f.chute.children[0].visible = false;
        if (f.t > 9) { this._fold(f); this.falling.splice(i, 1); }
        continue;
      }
      if (Math.random() < dt * 9) g.effects.smoke.add(f.at.x + rand(-0.3, 0.3), f.at.y + 0.3, f.at.z + rand(-0.3, 0.3), rand(-0.3, 0.3) + 0.5, rand(1.6, 2.8), rand(-0.3, 0.3), rand(2.4, 3.6), 0.5, 3.2, 0x4f9c4a, 0.55, -0.1, 0.4);
      // free for a second, then the parachute takes it
      if (f.t > 0.9) { f.open = Math.min(1, f.open + dt * 1.4); f.chute.visible = true; }
      const vt = f.open > 0 ? -(24 - 14.5 * f.open) : -40;
      f.vy += (vt < f.vy ? Math.max(-20 * dt, vt - f.vy) : (vt - f.vy) * Math.min(1, dt * 3.2));
      f.vx *= Math.exp(-dt * (0.4 + f.open * 2)); f.vz *= Math.exp(-dt * (0.4 + f.open * 2));
      p.x += f.vx * dt; p.z += f.vz * dt; p.y += f.vy * dt;
      const left = Math.max(0.2, (p.y - f.at.y) / 9.5), k = Math.min(1, dt / left * (0.4 + f.open));
      p.x += (f.at.x - p.x) * k; p.z += (f.at.z - p.z) * k;
      c.pitch = Math.sin(f.t * 1.7) * 0.07; c.roll = Math.sin(f.t * 1.3 + 1) * 0.08; c.yaw += dt * 0.12;
      for (let j = 0; j < c.sag.length; j++) c.sag[j] = -0.13;
      if (p.y <= f.at.y + 0.02) { this._land(f); continue; }
      c._sync();
      const o = 0.12 + 0.88 * f.open; f.chute.scale.set(o, 0.5 + 0.5 * f.open, o); f.chute.position.set(p.x, p.y + c.S.top + 7 * (0.5 + 0.5 * f.open) - 0.9, p.z); f.chute.rotation.set(c.pitch * 0.6, c.yaw, c.roll * 0.6);
    }
  }

  _land(f) {
    const g = this.game, c = f.car, p = c.pos;
    p.copy(f.at); c.exists = c.alive = true; c.vel.set(0, 0, 0); c._gy = undefined; c.nod = -0.05; c.pitch = c.roll = 0;
    g.vehicles.push(c); this.list.push(c);
    for (const s of g.soldiers) if (s.state === 'alive' && !s.vehicle && s.team !== c.team && Math.hypot(s.pos.x - p.x, s.pos.z - p.z) < 2.4) s.takeDamage(300, f.owner, { weapon: 'CAR DROP', noRevive: true });
    g.effects.dust(p.x, p.y + 0.2, p.z, 3.6, 22, 0xa89a80); g.audio.crumble(p.x, p.y, p.z, false); g.audio.impact(p.x, p.y, p.z, true);
    g.effects.addShake(clamp(0.5 - p.distanceTo(g.camera.position) / 50, 0, 0.4));
    f.landed = true; f.t = 0; f.h = f.chute.position.y;
    g.hud.toast(`${c.def.name} READY · ${g.input.touchMode ? 'WALK UP TO IT' : '[E] TO GET IN'}`);
  }
}
const LINE = new THREE.LineBasicMaterial({ color: 0x2c2c24 });
// the cargo plane's engines, and the parachute's lines down to the load's four corners
const HUBS = [[-5.05, 2.06, -7.15], [5.05, 2.06, -7.15], [-10.35, 2.2, -7.15], [10.35, 2.2, -7.15]];
function chuteLines(hx, hz, drop) {
  const L = [];
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, x = Math.cos(a) * 4.33, z = Math.sin(a) * 4.33; L.push(x, 0, z, Math.sign(x || 1) * hx, -drop, Math.sign(z || 1) * hz); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(L, 3)); return o;
}
