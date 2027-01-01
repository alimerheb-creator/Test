// The missile launchers you carry yourself, next to your class's own gadget: a heat-seeking one against aircraft
// (point it at a plane or a helicopter, wait for the solid tone, fire and forget) and a laser-guided one against
// tanks (it flies to whatever your sight is on until it hits, so hold your aim). Picked on the deploy screen; key 4
// or the MISSILE button takes one out, and again swaps to the other.
import * as THREE from 'three';
import { GADGETS } from './config.js';
import { clamp, rand } from './util.js';

const V3 = THREE.Vector3;
const _e = new V3(), _f = new V3(), _d = new V3(), _t = new V3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

// What the deploy screen offers: [gadget, rounds]
export const LAUNCHER_KITS = {
  both: [['stinger', 2], ['kornet', 2]],
  stinger: [['stinger', 4]],
  kornet: [['kornet', 4]],
  none: [],
};

// The heat-seeker: how far and how wide it sees, how long it needs, and what its missile does
const SEEK = { range: 1300, cone: 0.1, aimed: 0.95, hip: 1.5 };
const SAM = {
  kind: 'aam', name: 'FIM-92 STINGER', speed: 430, accel: 280, turn: 2.8, fuse: 5, life: 7, flareResist: 0.3,
  boom: { name: 'FIM-92 STINGER', radius: 8, dmg: 80, veh: 300, structural: 0, fxScale: 0.9 },
};
const AMBER = 'rgba(242,179,61,0.95)', RED = 'rgba(255,70,50,0.95)', PALE = 'rgba(232,234,227,0.85)';

export class Launchers {
  constructor(game) {
    this.game = game;
    this.bag = [];          // the launchers carried: { def, ammo, cd }
    this.own = null;        // the class's gadget while a launcher is in hand
    this.last = 0;
    this.lock = 0; this.target = null; this.locked = false;
    this.flying = [];       // laser-guided missiles in the air
    this.scanT = 0; this.beepT = 0; this.rangeT = 0; this.range = 0;
    this.told = {};
    this.btn = document.querySelector('#touch [data-act="missile"]');
    this.btnKey = '';
  }

  // The launcher in the player's hands, or null
  get held() {
    const P = this.game.player;
    return P && P.state === 'alive' && !P.vehicle && !P.ride && P.slot === 2 && P.gadget && P.gadget.guided ? P.gadget : null;
  }

  // The missiles you'd get, by their models
  kinds() { return (LAUNCHER_KITS[this.game.settings.launcher] || LAUNCHER_KITS.both).map(([id]) => GADGETS[id] && GADGETS[id].model); }

  // On deploying: a fresh kit. (Not in campaign missions, or in a mode that takes your gadget away)
  equip(P) {
    this.clear();
    const g = this.game;
    if (g.__mission || !P.gadget || P.gadgetAmmo <= 0) return;
    const kit = LAUNCHER_KITS[g.settings.launcher] || LAUNCHER_KITS.both;
    this.bag = kit.filter(([id]) => GADGETS[id]).map(([id, ammo]) => ({ def: { ...GADGETS[id], ammo }, ammo, cd: 0 }));
  }

  clear() {
    this.bag = []; this.own = null; this.last = 0; this.flying.length = 0;
    this.lock = 0; this.target = null; this.locked = false;
  }

  _swap(P, e) {
    const pc = this.game.playerCtl;
    // what was in the third slot keeps its rounds and its reload
    const cur = this.bag.find((b) => b.def === P.gadget) || (this.own = { def: P.gadget, ammo: 0, cd: 0 });
    cur.ammo = P.gadgetAmmo; cur.cd = P.gadgetCd;
    P.gadget = e.def; P.gadgetAmmo = e.ammo; P.gadgetCd = Math.max(0, e.cd);
    this.lock = 0; this.target = null; this.locked = false;
    if (P.slot === 2) { pc.switchT = 0.35; this.game.audio.click(); pc._setVM(); }
  }

  // Key 3: the class's own gadget again
  stow() {
    const P = this.game.player;
    if (P && P.gadget.guided && this.own) this._swap(P, this.own);
  }

  // Key 4 / MISSILE: take a launcher out, or swap to the other one
  take() {
    const g = this.game, P = g.player, n = this.bag.length;
    if (!P || !n) { g.hud.toast(g.__mission ? 'NO MISSILES ON THIS MISSION' : 'PICK A MISSILE LAUNCHER ON THE DEPLOY SCREEN'); return; }
    const at = this.bag.findIndex((b) => b.def === P.gadget), inHand = at >= 0 && P.slot === 2;
    if (inHand) this.bag[at].ammo = P.gadgetAmmo;
    if (inHand && n === 1) return;
    // the next one with rounds left
    const from = inHand ? at + 1 : at >= 0 ? at : this.last;
    let pick = -1;
    for (let k = 0; k < n && pick < 0; k++) {
      const i = (from + k) % n, left = i === at ? P.gadgetAmmo : this.bag[i].ammo;
      if (left > 0 && !(inHand && i === at)) pick = i;
    }
    if (pick < 0) { g.hud.toast(inHand ? `ONLY ${P.gadget.name} LEFT` : 'NO MISSILES LEFT: FIND A SUPPLY CRATE'); return; }
    this.last = pick;
    if (pick !== at) this._swap(P, this.bag[pick]);
    if (P.slot !== 2) g.playerCtl.switchTo(2);
    const id = this.bag[pick].def.id;
    if ((this.told[id] = (this.told[id] || 0) + 1) <= 2) {
      g.hud.toast(id === 'stinger' ? 'AIM AT AN AIRCRAFT, WAIT FOR LOCKED, FIRE' : 'HOLD YOUR AIM: THE MISSILE FOLLOWS IT');
    }
  }

  // A supply crate hands out a round for the launchers on your back too
  resupply(s) {
    if (s !== this.game.player) return false;
    let did = false;
    for (const b of this.bag) if (b.def !== s.gadget && b.ammo < b.def.ammo) { b.ammo++; did = true; }
    return did;
  }

  // Fired from Combat.useGadget. Returns false when it can't go
  fire(s, dir) {
    const g = this.game, gd = s.gadget;
    const eye = s.eye(_e);
    if (gd.id === 'stinger') {
      const A = g.__air, t = this.target;
      if (!A || !this.locked || !t) {
        g.hud.toast(t ? 'WAIT FOR LOCKED' : 'NO AIRCRAFT IN SIGHT');
        g.audio.empty();
        return false;
      }
      const d = dir.clone(); d.y += 0.1; d.normalize();
      const mesh = A.kit.storeGeo('aam').clone();
      mesh.scale.setScalar(0.6);
      g.scene.add(mesh);
      const pos = eye.clone().addScaledVector(d, 1.3);
      A.missiles.push({ owner: s, from: null, team: s.team, def: SAM, pos, dir: d, speed: 45, target: t, life: 0, mesh });
      t.missileT = g.time;
      this.lock = 0; this.locked = false;
    } else {
      const p = g.combat.launch('kornet', s, eye.clone().addScaledVector(dir, 1), dir);
      if (p) this.flying.push(p);
    }
    s.gadgetCd = gd.reload;
    s.lastFireT = g.time;
    g.audio.launch(eye.x, eye.y, eye.z);
    for (let i = 0; i < 9; i++) {
      g.effects.smoke.add(eye.x - dir.x * 1.2, eye.y - dir.y * 1.2, eye.z - dir.z * 1.2,
        -dir.x * rand(3, 8) + rand(-1, 1), rand(0, 1.4), -dir.z * rand(3, 8) + rand(-1, 1), rand(1, 1.9), 0.6, 2.4, 0xcfc8bd, 0.5, -0.2, 1);
    }
    return true;
  }

  // The seeker: holds on to what it sees inside its circle until the tone goes solid
  _seek(P, dt) {
    const g = this.game, eye = P.eye(_e), fwd = P.forward(_f);
    this.scanT -= dt;
    if (this.scanT <= 0) {
      this.scanT = 0.1;
      let best = null, bestA = SEEK.cone;
      for (const v of g.vehicles) {
        if (!v.isAircraft || !v.alive || !v.flying || v.team === P.team) continue;
        _d.subVectors(v.pos, eye);
        const dist = _d.length(), st = (v.type && v.type.stealth) || 0;
        if (dist < 25 || dist > SEEK.range * (1 - st * 0.45)) continue;
        // (the one it already has keeps it a little outside the circle)
        const ang = Math.acos(clamp(_d.dot(fwd) / dist, -1, 1)) * (v === this.target ? 0.6 : 1);
        if (ang < bestA && g.world.lineClear(eye.x, eye.y, eye.z, v.pos.x, v.pos.y, v.pos.z)) { bestA = ang; best = v; }
      }
      if (best !== this.target) { this.target = best; this.lock = 0; }
    }
    const t = this.target;
    if (t && (!t.alive || !t.flying)) this.target = null;
    if (!this.target || P.gadgetAmmo <= 0) { this.lock = 0; this.locked = false; return; }
    this.lock = Math.min(1, this.lock + dt / (P.adsT > 0.5 ? SEEK.aimed : SEEK.hip));
    this.locked = this.lock >= 1;
    // (the pilot hears it, and may drop flares)
    t.lockedBy = P; t.lockT = g.time;
    this.beepT -= dt;
    if (this.beepT <= 0) {
      this.beepT = this.locked ? 0.07 : 0.28;
      g.audio._tone(this.locked ? 1250 : 820, 0.06, 'sine', 0.06);
    }
  }

  // The laser: every missile in the air turns towards the spot in your sight
  _guide(P, dt) {
    const g = this.game, on = this.held && P.gadget.id === 'kornet';
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const p = this.flying[i];
      if (p.dead) { this.flying.splice(i, 1); continue; }
      if (!on) continue;
      const eye = P.eye(_e), fwd = P.forward(_f), sp = p.def.speed;
      const along = Math.max(0, _d.subVectors(p.pos, eye).dot(fwd));
      const ahead = Math.min(along + sp * 0.2, Math.max(along + 2, this.range || 1e9));
      _d.copy(eye).addScaledVector(fwd, ahead).sub(p.pos).normalize();
      _t.copy(p.vel).normalize();
      const ang = Math.acos(clamp(_d.dot(_t), -1, 1));
      if (ang < 1e-4) continue;
      _q.setFromUnitVectors(_t, _d);
      _q2.identity().slerp(_q, Math.min(1, (2.6 * dt) / ang));
      p.vel.copy(_t.applyQuaternion(_q2)).multiplyScalar(sp);
    }
  }

  // How far the thing in the sight is (the laser measures it), 0: nothing
  _ranging(P, dt) {
    this.rangeT -= dt;
    if (this.rangeT > 0) return;
    this.rangeT = 0.1;
    const g = this.game, eye = P.eye(_e), f = P.forward(_f), far = 1500;
    const h = g.world.raycast(eye.x, eye.y, eye.z, f.x, f.y, f.z, far);
    let best = h.hit ? h.t : Infinity;
    for (const v of g.vehicles) {
      if (!v.alive) continue;
      const t = v.rayHit(eye.x, eye.y, eye.z, f.x, f.y, f.z, Math.min(best, far));
      if (t < best) best = t;
    }
    this.range = best < far ? best : 0;
  }

  update(dt) {
    const g = this.game, P = g.player;
    if (!P) return;
    for (const b of this.bag) if (b.def !== P.gadget && b.cd > 0) b.cd -= dt;
    // the gadget on your back goes on recharging
    const o = this.own;
    if (o && o.def !== P.gadget) {
      if (o.cd > 0) o.cd -= dt;
      if (o.def.recharge && o.ammo < o.def.ammo && o.cd <= 0) o.ammo = o.def.ammo;
    }
    const held = this.held;
    if (held && held.id === 'stinger') this._seek(P, dt);
    else { this.lock = 0; this.target = null; this.locked = false; }
    if (held && held.id === 'kornet') this._ranging(P, dt);
    const guiding = this.flying.length > 0;
    if (guiding) this._guide(P, dt);
    // an empty launcher goes away by itself (not before its last missile has hit)
    if (held && P.gadgetAmmo <= 0 && !this.flying.length && !(g.playerCtl.gadgetBackT > 0)) g.playerCtl.gadgetBackT = 0.8;
    this._button(P, held);
  }

  // The MISSILE button: what it takes out next, and what's left
  _button(P, held) {
    const b = this.btn;
    if (!b || !this.game.input.touchMode) return;
    const off = !this.bag.length || P.state !== 'alive' || !!P.vehicle || !!P.ride;
    let key = '';
    if (!off) {
      const e = this.bag.find((x) => x.def === P.gadget) || this.bag[this.last] || this.bag[0];
      key = `${e.def.short}|${e.def === P.gadget ? P.gadgetAmmo : e.ammo}|${held ? 1 : 0}`;
    }
    if (key === this.btnKey && b.hidden === off) return;
    this.btnKey = key;
    b.hidden = off;
    if (off) return;
    const [name, n, sel] = key.split('|');
    b.innerHTML = `MISSILE<small>${name} \u00d7${n}</small>`;
    b.classList.toggle('sel', sel === '1');
  }

  // The sight, drawn on the HUD's overlay: the seeker's circle and its lock, or the laser's cross and the distance
  draw(ctx, cx, cy, dpr, H, hud) {
    const g = this.game, P = g.player, gd = P.gadget, aimed = P.adsT > 0.85;
    const font = (px) => `700 ${Math.round(px * dpr)}px "Saira Semi Condensed", sans-serif`;
    const say = (text, y, color) => { ctx.font = font(12); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillText(text, cx + dpr, y + dpr); ctx.fillStyle = color; ctx.fillText(text, cx, y); };
    ctx.textAlign = 'center';
    ctx.lineWidth = 1.5 * dpr;
    const ready = P.gadgetCd <= 0;
    if (gd.id === 'stinger') {
      const r = Math.min(H * 0.36, (Math.tan(SEEK.cone) / Math.tan(THREE.MathUtils.degToRad(g.camera.fov) / 2)) * (H / 2));
      ctx.strokeStyle = PALE;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx - 5 * dpr, cy); ctx.lineTo(cx + 5 * dpr, cy); ctx.moveTo(cx, cy - 5 * dpr); ctx.lineTo(cx, cy + 5 * dpr); ctx.stroke();
      const t = this.target;
      if (t) {
        const pr = hud._project(t.pos.x, t.pos.y, t.pos.z), q = 15 * dpr;
        if (!pr.behind) {
          ctx.lineWidth = 2 * dpr;
          ctx.strokeStyle = this.locked ? RED : AMBER;
          if (this.locked) ctx.strokeRect(pr.x - q, pr.y - q, q * 2, q * 2);
          else { ctx.beginPath(); ctx.arc(pr.x, pr.y, q, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * this.lock); ctx.stroke(); }
        }
        // (aiming, the circle is big: the words go under it, clear of the messages at the top)
        const y0 = aimed ? cy + r + 18 * dpr : cy - r - 25 * dpr;
        const m = Math.round(t.pos.distanceTo(P.pos));
        say(`${t.name || 'AIRCRAFT'}  ${m} M`, y0, PALE);
        say(!ready ? 'READYING' : this.locked ? 'LOCKED: FIRE' : 'LOCKING', y0 + 16 * dpr, this.locked && ready ? RED : AMBER);
      } else say(P.gadgetAmmo <= 0 ? 'EMPTY' : !ready ? 'READYING' : 'NO AIRCRAFT IN THE CIRCLE', aimed ? cy + r + 18 * dpr : cy - r - 9 * dpr, PALE);
      return;
    }
    const a = (aimed ? 34 : 20) * dpr, k = a * 0.45;
    ctx.strokeStyle = PALE;
    ctx.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.moveTo(cx + sx * a, cy + sy * (a - k)); ctx.lineTo(cx + sx * a, cy + sy * a); ctx.lineTo(cx + sx * (a - k), cy + sy * a);
    }
    ctx.stroke();
    ctx.fillStyle = RED;
    ctx.beginPath(); ctx.arc(cx, cy, 2.4 * dpr, 0, Math.PI * 2); ctx.fill();
    say(this.range ? `LASER  ${Math.round(this.range)} M` : 'LASER', cy - a - 9 * dpr, PALE);
    const m = this.flying[this.flying.length - 1];
    if (m && !m.dead) {
      const pr = hud._project(m.pos.x, m.pos.y, m.pos.z), q = 6 * dpr;
      if (!pr.behind) { ctx.strokeStyle = AMBER; ctx.beginPath(); ctx.moveTo(pr.x, pr.y - q); ctx.lineTo(pr.x + q, pr.y); ctx.lineTo(pr.x, pr.y + q); ctx.lineTo(pr.x - q, pr.y); ctx.closePath(); ctx.stroke(); }
      say('HOLD YOUR AIM', cy - a - 25 * dpr, AMBER);
    } else if (P.gadgetAmmo <= 0 || !ready) say(P.gadgetAmmo <= 0 ? 'EMPTY' : 'READYING', cy - a - 25 * dpr, AMBER);
  }
}
