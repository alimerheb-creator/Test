// Destructible buildings: walls/floors are panels with hit points. Knock out enough of the
// ground floor and the whole structure comes down in a cloud of dust.
import * as THREE from 'three';
import { BUILDINGS, MAP } from './config.js';
import { mulberry32, rand } from './util.js';
import { worldUVMaterial, houseMaterial } from './textures.js';
import { noiseTexture } from './world.js';

const P = 2.5;      // panel width
const H = 3.2;      // storey height
const TH = 0.3;     // wall thickness
const SLAB = 0.25;  // floor slab thickness
const PALETTE = [0xe0d4bd, 0xd6c3a0, 0xcab58e, 0xe6ddd0, 0xb9b3a6, 0xd9b99a, 0xc4c9c6, 0xd8cfae, 0xbfae95];
// what houses are built of (see houseMaterial): plaster over bricks, bare bricks, concrete panels; PLAIN takes no weather
const PLASTER = 0, BRICK = 1, PANELS = 2, PLAIN = 3, TILES = 5, ROOF = 7, BARE = 8;
const PITCH = 0.52;  // a tiled roof rises this much a metre
const ROOMS = [0xd8d0bd, 0xa7bdac, 0x9cb1c0, 0xd6c294, 0xc8a697, 0xccccc6], FLOORS = [0xd8d0c2, 0xc4866a, 0x9aa99c, 0xb9a27e];
const DOORS = [0x5a3d29, 0x41604f, 0x3d5468, 0x7a2f28, 0x8a8272], CLOTH = [0x9c3a30, 0x3d6a55, 0xb08a42, 0x4a6484, 0xb9ae98];
// how near a house has to be for its small things to be drawn, outside and in
const NEAR = { fine: 70, room: 26 };
const NONE = { x: 0, base: -1e4, at: 0, kind: PLAIN, room: 0xffffff, low: 0 };

export const ownSeed = (x, z) => ((Math.round(x * 10) * 73856093) ^ (Math.round(z * 10) * 19349663)) >>> 0;

export class Buildings {
  constructor(game) {
    this.game = game;
    this.world = game.world;
    this.pieces = [];
    // the pieces by the mesh that draws them: walls and floors, trim (frames, cornices, balconies), glass, metal, tiled
    // roofs, the walls under them (gable); small things drawn only near you: on the outside (fine) and in the rooms
    // (room); and what is never drawn, only bumped into (none)
    this.layers = { main: [], trim: [], glass: [], metal: [], roof: [], gable: [], fine: [], room: [], none: [] };
    this.meshes = {};
    this.panels = [];
    this.list = [];
    this.pending = [];
    this.far = {};       // the small things' places and colours, all of them
    this.nearAt = null;  // where the camera was when the ones to draw were picked
    this._st = NONE;
    this.crumbleCd = 0;
    this._tmp = [];
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
  }

  generate() {
    const rng = mulberry32(777);
    // Every quality has the same houses: of plaster, brick or concrete, flat-roofed or tiled. LOW gives them sills,
    // lintels and cornices; MEDIUM and up dress them: window frames and glass, string courses, a plinth, doors, awnings,
    // air conditioners and what's on the walls of the rooms; HIGH and up add mullions, shutters, quoins, balconies,
    // downpipes and more on the roofs. None of it
    // collides or has hit points of its own: each piece is fixed to a wall or roof panel and goes with it. Its choices
    // come from a random stream of each building's own, so the buildings, panels and collision are the same at every
    // quality (multiplayer depends on that).
    const q = this.game.qualityName ? this.game.qualityName() : 'high';
    this.detail = q === 'low' ? 0 : q === 'medium' ? 1 : 2;
    if (this.game.building) return;  // (the map builder puts them up one by one)
    // (on a map built in the game each house has a random stream of its own, so building one doesn't change the others)
    for (const b of BUILDINGS) this._makeBuilding(b[0], b[1], b[2], b[3], b[4], MAP.own ? mulberry32(ownSeed(b[0], b[1])) : rng, b[5]);
    this._buildMesh();
  }

  _piece(minX, minY, minZ, maxX, maxY, maxZ, color, panel, mat = 'plaster', collide = true, layer = 'main') {
    const L = this.layers[layer];
    const piece = { idx: this.pieces.length, layer, li: L.length, minX, minY, minZ, maxX, maxY, maxZ, color, panel, box: null, visible: true, rx: 0, rotY: 0, rz: 0, st: this._st };
    if (collide) piece.box = this.world.addBox(minX, minY, minZ, maxX, maxY, maxZ, { panel, mat });
    this.pieces.push(piece);
    L.push(piece);
    if (panel) panel.pieces.push(piece);
    return piece;
  }

  _panel(bld, type, floor, key, hp) {
    const p = { id: this.panels.length, building: bld, type, floor, key, hp, maxHp: hp, alive: true, pieces: [], cx: 0, cy: 0, cz: 0 };
    this.panels.push(p);
    bld.panels.push(p);
    return p;
  }

  _wallPieces(panel, axis, a0, a1, c0, c1, y, hgt, kind, color) {
    const add = (s0, s1, y0, y1) => {
      if (s1 - s0 < 0.02 || y1 - y0 < 0.02) return;
      if (axis === 'x') this._piece(s0, y0, c0, s1, y1, c1, color, panel);
      else this._piece(c0, y0, s0, c1, y1, s1, color, panel);
    };
    if (kind === 'solid' || kind === 'parapet') add(a0, a1, y, y + hgt);
    else if (kind === 'window') {
      const mid = (a0 + a1) / 2, gw = Math.min(0.65, (a1 - a0) / 2 - 0.3);
      add(a0, a1, y, y + 1.0);
      add(a0, a1, y + 2.3, y + hgt);
      add(a0, mid - gw, y + 1.0, y + 2.3);
      add(mid + gw, a1, y + 1.0, y + 2.3);
    } else if (kind === 'door') {
      const mid = (a0 + a1) / 2, gw = Math.min(0.65, (a1 - a0) / 2 - 0.25);
      add(a0, a1, y + 2.4, y + hgt);
      add(a0, mid - gw, y, y + 2.4);
      add(mid + gw, a1, y, y + 2.4);
    }
    // centre for effects
    const cx = axis === 'x' ? (a0 + a1) / 2 : (c0 + c1) / 2;
    const cz = axis === 'x' ? (c0 + c1) / 2 : (a0 + a1) / 2;
    panel.cx = cx; panel.cy = y + hgt / 2; panel.cz = cz;
  }

  _makeBuilding(cx, cz, nx, nz, floors, rng, look) {
    const w = nx * P, d = nz * P;
    const x0 = cx - w / 2, z0 = cz - d / 2, x1 = x0 + w, z1 = z0 + d;
    const base = this.world.heightAt(cx, cz) + 0.12;
    const pick = Math.floor(rng() * PALETTE.length);
    // how it looks comes from where it stands: what it's built of, its roof, the colours of its rooms
    const s = mulberry32(ownSeed(cx, cz) ^ 0x2c1b3c6d), of = s(), tiled = s() < 0.75, any = (list) => list[Math.floor(s() * list.length)];
    const style = look !== undefined ? [PLASTER, PLASTER, BRICK, PANELS, PLASTER][look] : of < (floors > 2 ? 0.35 : 0.5) ? PLASTER : of < (floors > 2 ? 0.55 : 0.85) ? BRICK : PANELS;
    const paint = style === BRICK ? [0xe4d6cb, 0xc9bbb0, 0xf2dfd0][pick % 3] : style === PANELS ? [0xbdb9b0, 0xb3b5b3, 0xc6bda9][pick % 3] : PALETTE[look === undefined ? pick : [0, 2, 5, 6, 3][look]];
    const color = style === BRICK ? 0xa06a54 : paint;
    const pitched = floors === 1 && look === undefined && tiled && MAP.roofs !== 'flat';
    const room = any(ROOMS), low = s() < 0.65 ? 1 : 0, floorOf = { ...NONE, kind: s() < 0.7 ? TILES : BARE, room: any(FLOORS) }, roofOf = { ...NONE, kind: ROOF };
    const slabColor = 0xa8a397;
    const bld = {
      cx, cz, x0, z0, x1, z1, base, floors, color, nx, nz, style, pitched,
      near: { fine: [this.layers.fine.length, 0], room: [this.layers.room.length, 0] },
      panels: [], walls: {}, groundWalls: [], rubble: [], collapsed: false, collapsing: false, lastAttacker: null,
    };
    this.list.push(bld);

    // Foundation: never destroyed, keeps the building seated on uneven ground
    this._st = NONE;
    const foot = this._piece(x0 - 0.25, base - 2.6, z0 - 0.25, x1 + 0.25, base, z1 + 0.25, 0x8f8a80, null, 'concrete');
    // (the ground floor laid on it, shown and hidden with it)
    this._st = floorOf;
    foot.mates = [this._piece(x0 + 0.05, base - 0.1, z0 + 0.05, x1 - 0.05, base + 0.012, z1 - 0.05, slabColor, null, 'concrete', false)];

    const hasStairs = floors >= 2 && nx >= 3 && nz >= 2;
    // Pick door slots that the staircase won't block
    const candidates = [];
    for (let side = 0; side < 4; side++) {
      const n = side < 2 ? nx : nz;
      for (let i = 0; i < n; i++) {
        if (hasStairs) {
          if (side === 0 || side === 2) continue;
          if (side === 1 && nz === 2 && i < 2) continue;
        }
        candidates.push(`${side}:${i}`);
      }
    }
    const doors = new Set();
    const nDoors = 1 + (rng() < 0.6 ? 1 : 0);
    for (let k = 0; k < nDoors && candidates.length; k++) {
      doors.add(candidates.splice(Math.floor(rng() * candidates.length), 1)[0]);
    }

    const faces = [], roof = [];
    for (let f = 0; f <= floors; f++) {
      const y = base + f * H;
      const parapet = f === floors;
      for (let side = 0; side < 4; side++) {
        const n = side < 2 ? nx : nz;
        for (let i = 0; i < n; i++) {
          const key = `${side}:${i}`;
          let kind;
          if (parapet) kind = 'parapet';
          else if (f === 0 && doors.has(key)) kind = 'door';
          else kind = rng() < (f === 0 ? 0.45 : 0.62) ? 'window' : 'solid';
          const panel = this._panel(bld, 'wall', f, key, parapet ? 60 : 100);
          bld.walls[`${f}:${key}`] = panel;
          if (f === 0) bld.groundWalls.push(panel);
          let a0, a1, c0, axis;
          if (side < 2) {
            axis = 'x'; a0 = x0 + i * P; a1 = a0 + P; c0 = side === 0 ? z0 : z1 - TH;
          } else {
            axis = 'z'; a0 = Math.max(z0 + i * P, z0 + TH); a1 = Math.min(z0 + (i + 1) * P, z1 - TH); c0 = side === 2 ? x0 : x1 - TH;
          }
          const inward = side % 2 ? -1 : 1;
          this._st = { x: parapet ? 0 : side < 2 ? inward * 2 : inward, base, at: side < 2 ? x0 : z0, kind: style, room, low };
          if (parapet && pitched) this._gable(bld, panel, side, i, paint);
          else this._wallPieces(panel, axis, a0, a1, c0, c0 + TH, y, parapet ? 0.9 : H, kind, paint);
          faces.push({ panel, side, axis, a0, a1, c0, y, f, i, n, kind });
        }
      }
      if (parapet) continue;

      // Ceiling slab (floor of the next storey / roof)
      const holeRow = hasStairs ? f % 2 : -1;
      const sy = y + H;
      for (let ix = 0; ix < nx; ix++) {
        for (let iz = 0; iz < nz; iz++) {
          if (iz === holeRow && ix < 2) continue;
          const panel = this._panel(bld, 'slab', f + 1, `${ix}:${iz}`, 170);
          this._st = f + 1 === floors ? roofOf : floorOf;
          const slab = this._piece(x0 + ix * P, sy - SLAB, z0 + iz * P, x0 + (ix + 1) * P, sy, z0 + (iz + 1) * P, slabColor, panel, 'concrete');
          // (drawn a little short of the walls' outsides, or it would flicker through them)
          if (ix === 0) slab.minX += 0.03;
          if (iz === 0) slab.minZ += 0.03;
          if (ix === nx - 1) slab.maxX -= 0.03;
          if (iz === nz - 1) slab.maxZ -= 0.03;
          panel.cx = x0 + (ix + 0.5) * P; panel.cy = sy; panel.cz = z0 + (iz + 0.5) * P;
          if (f + 1 === floors) roof.push(panel);
        }
      }

      // Staircase climbing along +x in row (f % 2)
      if (hasStairs) {
        const panel = this._panel(bld, 'stair', f, `s${f}`, 150);
        const zc = z0 + (holeRow + 0.5) * P;
        const xs = x0 + TH, xe = x0 + 2 * P;
        this._st = NONE;
        const steps = 8, run = (xe - xs) / steps, rise = H / steps;
        for (let k = 0; k < steps; k++) {
          this._piece(xs + k * run, y, zc - 0.6, xs + (k + 1) * run, y + (k + 1) * rise, zc + 0.6, 0x9d978b, panel, 'concrete');
        }
        panel.cx = (xs + xe) / 2; panel.cy = y + H / 2; panel.cz = zc;
      }
    }

    this._st = NONE;
    if (pitched) this._tileRoof(bld, roof, s);
    this._dress(bld, faces, roof);
    for (const k of ['fine', 'room']) bld.near[k][1] = this.layers[k].length;

    // Rubble (hidden until the building collapses)
    this._st = { ...NONE, kind: style, base: base - 1.5 };
    const rubCol = new THREE.Color(paint).multiplyScalar(0.72).getHex();
    bld.rubble.push(this._piece(x0 + 0.5, base - 0.3, z0 + 0.5, x1 - 0.5, base + 0.55, z1 - 0.5, rubCol, null, 'concrete', false));
    for (let k = 0; k < 7; k++) {
      const sx = 1.5 + rng() * 2.4, sz = 1.5 + rng() * 2.4, sh = 0.5 + rng() * 1.6;
      const px = x0 + sx / 2 + rng() * Math.max(0.1, w - sx), pz = z0 + sz / 2 + rng() * Math.max(0.1, d - sz);
      const piece = this._piece(px - sx / 2, base, pz - sz / 2, px + sx / 2, base + sh, pz + sz / 2, rng() < 0.5 ? rubCol : 0x8c877d, null, 'concrete', false);
      piece.rotY = rng() * Math.PI;
      bld.rubble.push(piece);
    }
    // broken floors and beams sticking out of it, never in the way
    if (this.detail) for (let k = 0; k < 14; k++) {
      const big = k < 8, sx = big ? 1 + s() * 1.4 : 0.22, sz = big ? 0.8 + s() * 1.2 : 1.6 + s() * 1.6, px = x0 + s() * w, pz = z0 + s() * d;
      const p = this._put('trim', px, base + 0.35 + s() * 0.7, pz, sx, big ? 0.2 : 0.2, sz, k % 3 ? 0x9b958a : rubCol, null, (s() - 0.5) * 1.3, s() * 3, (s() - 0.5) * 1.1);
      (bld.rubble[0].mates ||= []).push(p);
    }
    this._st = NONE;
    for (const r of bld.rubble) for (const p of [r, ...(r.mates || [])]) p.visible = false;
  }

  // a box of its own size, turned about its middle: drawn, never collides
  _put(layer, x, y, z, sx, sy, sz, color, panel, rx = 0, rotY = 0, rz = 0) {
    const p = this._piece(x - sx / 2, y - sy / 2, z - sz / 2, x + sx / 2, y + sy / 2, z + sz / 2, color, panel, 'plaster', false, layer);
    p.rx = rx; p.rotY = rotY; p.rz = rz;
    return p;
  }

  // Under a tiled roof: which way its ridge runs, and how high the roof is over the walls at a place across it
  _ridge(b) {
    const alongX = b.nx >= b.nz, D = (alongX ? b.nz : b.nx) * P;
    return { alongX, D, half: D / 2, at: (u) => Math.min(u, D - u) * PITCH };
  }

  // one panel's part of the wall under a tiled roof's end
  _gable(b, panel, side, i, color) {
    const R = this._ridge(b), top = b.base + b.floors * H;
    panel.cx = side < 2 ? b.x0 + (i + 0.5) * P : side === 2 ? b.x0 : b.x1; panel.cy = top + 0.5; panel.cz = side < 2 ? (side ? b.z1 : b.z0) : b.z0 + (i + 0.5) * P;
    if ((side >= 2) !== R.alongX) return;  // (along the eaves the roof sits on the walls)
    const u0 = i * P, u1 = u0 + P, cuts = u0 < R.half && u1 > R.half ? [u0, R.half, u1] : [u0, u1];
    const c = side === 0 ? b.z0 : side === 1 ? b.z1 - TH : side === 2 ? b.x0 : b.x1 - TH, o = R.alongX ? b.z0 : b.x0;
    for (let k = 0; k + 1 < cuts.length; k++) {
      const a0 = cuts[k], a1 = cuts[k + 1], h0 = R.at(a0) + 0.05, h1 = R.at(a1) + 0.05, lo = Math.min(h0, h1), hi = Math.max(h0, h1), up = h1 > h0;
      const wall = (y0, y1, layer, collide) => (R.alongX ? this._piece(c, y0, o + a0, c + TH, y1, o + a1, color, panel, 'plaster', collide, layer) : this._piece(o + a0, y0, c, o + a1, y1, c + TH, color, panel, 'plaster', collide, layer));
      wall(top, top + (lo + hi) / 2, 'none', true);
      if (lo > 0.06) wall(top, top + lo, 'main', false);
      // (the wedge rises toward its own +x)
      const mid = o + (a0 + a1) / 2, y = top + (lo + hi) / 2;
      this._put('gable', R.alongX ? c + TH / 2 : mid, y, R.alongX ? mid : c + TH / 2, a1 - a0, hi - lo, TH, color, panel, 0, R.alongX ? (up ? -Math.PI / 2 : Math.PI / 2) : up ? 0 : Math.PI, 0);
    }
  }

  // A tiled roof over a one-storey house, each panel of its ceiling carrying the piece above it
  _tileRoof(b, slabs, s) {
    const R = this._ridge(b), top = b.base + b.floors * H, ang = Math.atan(PITCH), n = R.alongX ? b.nx : b.nz, over = 0.4;
    const tint = [0xffffff, 0xe2d6cc, 0xc9beb6, 0xffe9d8][Math.floor(s() * 4)], wood = [0x5b4636, 0xd9d3c6, 0x6f6a62][Math.floor(s() * 3)];
    const chimney = s() < 0.75 ? Math.floor(s() * slabs.length) : -1;
    slabs.forEach((panel, q) => {
      const ix = Math.round((panel.cx - b.x0) / P - 0.5), iz = Math.round((panel.cz - b.z0) / P - 0.5), i = R.alongX ? ix : iz, j = R.alongX ? iz : ix, last = R.D / P - 1;
      const e0 = (R.alongX ? b.x0 : b.z0) + i * P - (i === 0 ? 0.3 : 0), e1 = (R.alongX ? b.x0 : b.z0) + (i + 1) * P + (i === n - 1 ? 0.3 : 0), o = R.alongX ? b.z0 : b.x0;
      const u0 = j * P, u1 = u0 + P, cuts = u0 < R.half - 0.01 && u1 > R.half + 0.01 ? [u0, R.half, u1] : [u0, u1];
      const lay = (layer, along, u, y, len, high, deep, col, tilt) => (R.alongX ? this._put(layer, along, y, o + u, len, high, deep, col, panel, tilt, 0, 0) : this._put(layer, o + u, y, along, deep, high, len, col, panel, 0, 0, -tilt));
      for (let k = 0; k + 1 < cuts.length; k++) {
        const up = cuts[k + 1] <= R.half + 0.01, a0 = cuts[k] - (up && j === 0 ? over : 0), a1 = cuts[k + 1] + (!up && j === last ? over : 0);
        const um = (a0 + a1) / 2, y = top + 0.12 + Math.min(um, R.D - um) * PITCH, len = (a1 - a0) / Math.cos(ang), tilt = up ? -ang : ang;
        lay('roof', (e0 + e1) / 2, um, y, e1 - e0, 0.13, len + 0.02, tint, tilt);
        // you can stand on it: a flight of low steps
        for (let g = 0; g < 4; g++) {
          const s0 = a0 + ((a1 - a0) * g) / 4, s1 = a0 + ((a1 - a0) * (g + 1)) / 4, h = top + 0.17 + Math.min((s0 + s1) / 2, R.D - (s0 + s1) / 2) * PITCH;
          if (R.alongX) this._piece(e0, h - 0.4, o + s0, e1, h, o + s1, tint, panel, 'plaster', true, 'none');
          else this._piece(o + s0, h - 0.4, e0, o + s1, h, e1, tint, panel, 'plaster', true, 'none');
        }
        if (!this.detail) continue;
        // boards along the ends, gutters along the eaves
        if (i === 0) lay('trim', e0 + 0.02, um, y - 0.05, 0.06, 0.24, len + 0.02, wood, tilt);
        if (i === n - 1) lay('trim', e1 - 0.02, um, y - 0.05, 0.06, 0.24, len + 0.02, wood, tilt);
        if ((up && j === 0) || (!up && j === last)) { const eu = up ? a0 - 0.05 : a1 + 0.05; lay('trim', (e0 + e1) / 2, eu, top + 0.06 - over * PITCH, e1 - e0, 0.1, 0.12, 0x77736b, 0); }
      }
      // the ridge's own tiles
      if (u0 < R.half - 0.01 && u1 >= R.half - 0.01) lay('trim', (e0 + e1) / 2, R.half, top + 0.18 + R.half * PITCH, e1 - e0, 0.13, 0.3, 0x9a5b41, 0);
      if (q === chimney) {
        const u = Math.min(Math.max(u0 + 0.8, R.half - 1.4), u1 - 0.8), y = top + Math.min(u, R.D - u) * PITCH, st = this._st;
        this._st = { ...NONE, kind: BRICK };
        lay('main', (e0 + e1) / 2, u, y + 0.75, 0.62, 1.7, 0.5, 0xd8c8bc, 0);
        this._st = st;
        lay(this.detail ? 'trim' : 'main', (e0 + e1) / 2, u, y + 1.63, 0.76, 0.1, 0.64, 0x8b857b, 0);
        if (this.detail) for (const v of [-0.14, 0.14]) lay('trim', (e0 + e1) / 2 + v, u, y + 1.82, 0.17, 0.3, 0.17, 0xa5623f, 0);
      }
    });
  }

  // a decoration: drawn, never collides, fixed to a panel
  _deco(minX, minY, minZ, maxX, maxY, maxZ, color, panel, layer = 'trim', rotY = 0) {
    const p = this._piece(minX, minY, minZ, maxX, maxY, maxZ, color, panel, 'plaster', false, layer === 'trim' && !this.detail ? 'main' : layer);
    p.rotY = rotY;
    return p;
  }

  // Dress a building: its wall faces (each with its panel, side, position and kind) and its roof panels
  _dress(bld, faces, roof) {
    const r = mulberry32(ownSeed(bld.cx, bld.cz)), any = (list) => list[Math.floor(r() * list.length)];
    const some = this.detail > 0, full = this.detail > 1, { x0, z0, x1, z1, nx, nz, floors, style, pitched } = bld;
    const wall = new THREE.Color(bld.color), c = new THREE.Color();
    const stone = style === BRICK, trim = stone ? 0xc4baa9 : c.copy(wall).lerp(new THREE.Color(0xe9e2d4), 0.4).getHex();
    const band = stone ? 0xb8ad9c : c.copy(wall).multiplyScalar(0.84).getHex();
    const plinth = stone ? 0x7f796f : c.copy(wall).multiplyScalar(0.6).lerp(new THREE.Color(0x76726a), 0.45).getHex();
    const frame = any([0xe6e2d8, 0x6b4a32, 0x44503f, 0x34404c, 0xd4ccbb]), shutter = any([0x4f6e4b, 0x405f7c, 0x7c4c33, 0x8d7c58, 0x5c6a70]);
    const iron = 0x2e2f30, tin = 0x9a9c97, door = any(DOORS), cloth = any(CLOTH), curtain = any([0xcfc6b4, 0x8d5a4c, 0x6f8391, 0x9b9460]);
    const panels = style === PANELS, quoins = full && !panels && r() < 0.45, shutters = full && !panels && r() < 0.5, balconies = full && floors >= 2 && r() < (panels ? 0.85 : 0.6);
    const pipe = full && !quoins && r() < 0.6 ? (r() < 0.5 ? 0 : 1) : -1, cooled = floors > 1 || panels ? 0.22 : 0.1;
    for (const F of faces) {
      const { panel, side, axis, c0, y, f, i, n, kind } = F;
      const s = side === 0 || side === 2 ? -1 : 1, cf = s < 0 ? c0 : c0 + TH;
      // a box against this face: s0..s1 along it, o0..o1 out from it (negative: into the wall), y0..y1
      const box = (s0, s1, o0, o1, y0, y1, col, layer = 'trim') => {
        const q0 = cf + s * o0, q1 = cf + s * o1, lo = Math.min(q0, q1), hi = Math.max(q0, q1);
        return axis === 'x' ? this._deco(s0, y0, lo, s1, y1, hi, col, panel, layer) : this._deco(lo, y0, s0, hi, y1, s1, col, panel, layer);
      };
      // the same leaning down and away from the wall by an angle
      const lean = (p, a) => { if (axis === 'x') p.rx = s * a; else p.rz = -s * a; };
      // the courses at the ends of a side reach round the corner
      const e0 = i === 0 ? (axis === 'x' ? x0 : z0) - 0.08 : F.a0, e1 = i === n - 1 ? (axis === 'x' ? x1 : z1) + 0.08 : F.a1;
      const m = (F.a0 + F.a1) / 2;
      if (kind === 'parapet') {
        // coping on the parapet, a cornice under it
        if (!pitched) box(e0, e1, -TH - 0.05, 0.08, y + 0.9, y + 1.0, trim);
        if (!panels) box(e0, e1, -0.02, 0.17, y - 0.22, y + 0.02, trim);
        if (full && !panels) box(e0, e1, -0.02, 0.09, y - 0.36, y - 0.22, trim);
        continue;
      }
      if (some && f >= 1 && !panels) box(e0, e1, -0.02, 0.07, y - 0.1, y + 0.08, band);
      if (some && f === 0 && kind !== 'door') box(e0, e1, -0.02, 0.06, y, y + 0.55, plinth);
      if (kind === 'window') {
        const gw = Math.min(0.65, (F.a1 - F.a0) / 2 - 0.3);
        // the frame round the opening and the sill under it
        if (some && !panels) {
          box(m - gw - 0.1, m - gw + 0.02, -0.02, 0.06, y + 1.0, y + 2.32, trim);
          box(m + gw - 0.02, m + gw + 0.1, -0.02, 0.06, y + 1.0, y + 2.32, trim);
        }
        if (!panels) box(m - gw - 0.16, m + gw + 0.16, -0.02, 0.09, y + 2.3, y + 2.46, trim);
        box(m - gw - (panels ? 0.06 : 0.18), m + gw + (panels ? 0.06 : 0.18), -0.06, panels ? 0.1 : 0.17, y + (panels ? 0.96 : 0.9), y + 1.02, trim);
        if (!some) continue;
        // about half of them still have their glass
        if (r() < (f === 0 ? 0.4 : 0.55)) {
          box(m - gw, m + gw, -0.17, -0.14, y + 1.0, y + 2.3, c.setHex(0x5b6c78).multiplyScalar(0.85 + r() * 0.3).getHex(), 'glass');
          box(m - 0.03, m + 0.03, -0.2, -0.11, y + 1.0, y + 2.3, frame);
          if (full) {
            box(m - gw, m + gw, -0.2, -0.11, y + 1.78, y + 1.84, frame, 'fine');
            box(m - gw, m + gw, -0.21, -0.1, y + 1.0, y + 1.06, frame, 'fine');
            box(m - gw, m + gw, -0.21, -0.1, y + 2.24, y + 2.3, frame, 'fine');
            box(m - gw, m - gw + 0.06, -0.21, -0.1, y + 1.06, y + 2.24, frame, 'fine');
            box(m + gw - 0.06, m + gw, -0.21, -0.1, y + 1.06, y + 2.24, frame, 'fine');
          }
        }
        // indoors: curtains drawn back, a radiator under the sill
        if (r() < 0.6) {
          box(m - gw - 0.3, m - gw + 0.12, -TH - 0.12, -TH - 0.03, y + 0.75, y + 2.45, curtain, 'room');
          box(m + gw - 0.12, m + gw + 0.3, -TH - 0.12, -TH - 0.03, y + 0.75, y + 2.45, curtain, 'room');
          box(m - gw - 0.42, m + gw + 0.42, -TH - 0.1, -TH - 0.06, y + 2.45, y + 2.49, 0x6b4a32, 'room');
        }
        if (full && r() < 0.45) for (let k = 0; k < 7; k++) box(m - 0.42 + k * 0.12, m - 0.33 + k * 0.12, -TH - 0.13, -TH - 0.03, y + 0.18, y + 0.8, 0xcfcabd, 'room');
        // shutters folded back against the wall, each of three boards
        if (shutters && i > 0 && i < n - 1 && r() < 0.75) {
          for (const q of [m - gw - 0.54, m + gw + 0.12]) {
            box(q, q + 0.42, 0, 0.035, y + 1.02, y + 2.3, shutter);
            for (const h of [1.12, 1.62, 2.12]) box(q + 0.02, q + 0.4, 0.03, 0.055, y + h, y + h + 0.08, shutter, 'fine');
          }
        }
        // a balcony with an iron railing, or on concrete flats a solid one
        if (balconies && f >= 1 && r() < (panels ? 0.45 : 0.22)) {
          const b0 = m - gw - 0.35, b1 = m + gw + 0.35;
          box(b0, b1, -0.02, 0.95, y - 0.02, y + 0.12, trim);
          if (panels) {
            const face = any([0x8fa3a8, 0xb7a27c, 0x9aa58c, 0xa9a59b]);
            box(b0, b1, 0.88, 0.95, y + 0.16, y + 1.0, face);
            box(b0, b0 + 0.06, 0, 0.88, y + 0.16, y + 1.0, face);
            box(b1 - 0.06, b1, 0, 0.88, y + 0.16, y + 1.0, face);
          } else {
            box(b0, b1, 0.86, 0.93, y + 0.95, y + 1.0, iron);
            box(b0, b0 + 0.05, 0, 0.93, y + 0.95, y + 1.0, iron);
            box(b1 - 0.05, b1, 0, 0.93, y + 0.95, y + 1.0, iron);
            for (let k = 0, nb = Math.round((b1 - b0) / 0.15); k <= nb; k++) { const u = b0 + 0.02 + (k / nb) * (b1 - b0 - 0.04); box(u - 0.014, u + 0.014, 0.875, 0.905, y + 0.12, y + 0.96, iron, 'fine'); }
            for (let k = 1; k <= 5; k++) { const o = (k / 6) * 0.9; box(b0 + 0.01, b0 + 0.04, o - 0.014, o + 0.014, y + 0.12, y + 0.96, iron, 'fine'); box(b1 - 0.04, b1 - 0.01, o - 0.014, o + 0.014, y + 0.12, y + 0.96, iron, 'fine'); }
          }
        } else if (r() < cooled) {
          // an air conditioner beside the window, its grille, brackets and hose
          const q = m + (r() < 0.5 ? -1 : 1) * (gw + 0.62), h = y + 1.15 + r() * 0.5;
          if (q - 0.4 > F.a0 && q + 0.4 < F.a1) {
            box(q - 0.4, q + 0.4, 0.08, 0.4, h, h + 0.55, 0xd4d1c8, 'metal');
            box(q - 0.32, q + 0.12, 0.39, 0.415, h + 0.06, h + 0.49, 0x34363a, 'fine');
            for (const u of [-0.3, 0.26]) box(q + u, q + u + 0.04, -0.01, 0.4, h - 0.05, h, iron, 'fine');
            box(q + 0.3, q + 0.33, 0.02, 0.05, y, h, 0xb9b4a8, 'fine');
          }
        }
      } else if (kind === 'door') {
        const gw = Math.min(0.65, (F.a1 - F.a0) / 2 - 0.25);
        box(m - gw - 0.25, m + gw + 0.25, -TH, 0.45, y - 0.2, y + 0.03, plinth);
        box(m - gw - 0.18, m + gw + 0.18, -0.02, 0.1, y + 2.4, y + 2.58, trim);
        if (!some) continue;
        box(m - gw - 0.12, m - gw + 0.02, -0.02, 0.07, y, y + 2.42, trim);
        box(m + gw - 0.02, m + gw + 0.12, -0.02, 0.07, y, y + 2.42, trim);
        box(e0, m - gw - 0.12, -0.02, 0.06, y, y + 0.55, plinth);
        box(m + gw + 0.12, e1, -0.02, 0.06, y, y + 0.55, plinth);
        // the door stands open against the wall indoors: its leaf, two sunk panels, a handle
        const q = r() < 0.5 ? m - gw - 1.15 : m + gw - 0.02, hinge = q < m;
        box(q, q + 1.17, -TH - 0.07, -TH - 0.02, y + 0.02, y + 2.36, door, 'room');
        for (const [h0, h1] of [[0.2, 1.0], [1.2, 2.2]]) box(q + 0.16, q + 1.01, -TH - 0.085, -TH - 0.065, y + h0, y + h1, c.setHex(door).multiplyScalar(0.72).getHex(), 'room');
        box(hinge ? q + 0.05 : q + 1.0, hinge ? q + 0.17 : q + 1.12, -TH - 0.13, -TH - 0.07, y + 1.06, y + 1.09, 0xb9a878, 'room');
        // over it an awning of striped cloth, or a little roof
        const k = r();
        if (k < 0.4) {
          const a0 = m - gw - 0.45, a1 = m + gw + 0.45, st = (a1 - a0) / 8;
          for (let q2 = 0; q2 < 8; q2++) lean(box(a0 + q2 * st, a0 + (q2 + 1) * st, -0.06, 1.24, y + 2.72, y + 2.75, q2 % 2 ? 0xded8c8 : cloth), 0.38);
          for (const u of [a0 + 0.02, a1 - 0.05]) lean(box(u, u + 0.03, -0.04, 1.2, y + 2.67, y + 2.7, iron, 'fine'), 0.38);
        } else if (k < 0.75) box(m - gw - 0.4, m + gw + 0.4, 0, 0.8, y + 2.72, y + 2.82, r() < 0.5 ? trim : tin, r() < 0.5 ? 'trim' : 'metal');
        // a lamp by the door
        box(m + gw + 0.24, m + gw + 0.36, 0, 0.14, y + 1.95, y + 2.2, 0xe9dcb4, 'fine');
      } else if (some) {
        // a bare wall has something on its inside: a picture, a shelf, a cupboard
        const k = r();
        if (k < 0.35) {
          const u = m + (r() - 0.5) * 0.8, h = y + 1.45, a = 0.3 + r() * 0.25;
          box(u - a, u + a, -TH - 0.05, -TH - 0.01, h, h + 0.62, 0x4b3728, 'room');
          box(u - a + 0.05, u + a - 0.05, -TH - 0.06, -TH - 0.045, h + 0.05, h + 0.57, any([0x7d8f7a, 0x9b7a55, 0x5f7488, 0xb7a98c]), 'room');
        } else if (k < 0.6) {
          for (const h of [1.35, 1.75]) {
            box(m - 0.6, m + 0.6, -TH - 0.24, -TH, y + h, y + h + 0.03, 0x7a5a3c, 'room');
            for (let q = 0; q < 5; q++) if (r() < 0.75) { const u = m - 0.52 + q * 0.22, b = 0.1 + r() * 0.16; box(u, u + 0.06 + r() * 0.12, -TH - 0.19, -TH - 0.04, y + h + 0.03, y + h + 0.03 + b, any([0x8a4136, 0x46627a, 0xc9bfa6, 0x5d6b4a, 0xa87f45]), 'room'); }
          }
        } else if (k < 0.7) {
          box(m - 0.45, m + 0.45, -TH - 0.2, -TH, y + 0.85, y + 1.55, 0x8c8f8a, 'room');
          box(m - 0.02, m + 0.02, -TH - 0.21, -TH - 0.195, y + 0.9, y + 1.5, 0x5e605c, 'room');
        }
        // a cable box and its cable on some outsides
        if (full && f === 0 && r() < 0.25) {
          const u = m + (r() - 0.5) * 1.2;
          box(u, u + 0.36, 0, 0.16, y + 1.2, y + 1.7, 0x8d918c, 'metal');
          box(u + 0.16, u + 0.19, 0, 0.03, y + 1.7, y + H, iron, 'fine');
        }
      }
      // a downpipe down one corner
      if (side === pipe && i === 0) box(F.a0 + 0.12, F.a0 + 0.22, 0.01, 0.11, y + (f ? 0 : 0.2), y + H, 0x6e6b65, 'metal');
    }
    // dressed stone at the corners, long and short in turn
    if (quoins) {
      for (let f = 0; f < floors; f++) {
        for (const [cx, sx, i] of [[x0, -1, 0], [x1, 1, nx - 1]]) {
          for (const [cz, sz, j] of [[z0, -1, 0], [z1, 1, nz - 1]]) {
            const pa = bld.walls[`${f}:${sz < 0 ? 0 : 1}:${i}`], pb = bld.walls[`${f}:${sx < 0 ? 2 : 3}:${j}`];
            for (let k = 0; k < 6; k++) {
              const y0 = bld.base + f * H + 0.06 + k * 0.53, la = k % 2 ? 0.26 : 0.45, lb = k % 2 ? 0.45 : 0.26;
              const ax0 = sx < 0 ? cx - 0.05 : cx - la, ax1 = sx < 0 ? cx + la : cx + 0.05, az0 = sz < 0 ? cz - 0.05 : cz - 0.02, az1 = sz < 0 ? cz + 0.02 : cz + 0.05;
              this._deco(ax0, y0, az0, ax1, y0 + 0.45, az1, trim, pa, 'fine');
              const bx0 = sx < 0 ? cx - 0.05 : cx - 0.02, bx1 = sx < 0 ? cx + 0.02 : cx + 0.05, bz0 = sz < 0 ? cz - 0.05 : cz - lb, bz1 = sz < 0 ? cz + lb : cz + 0.05;
              this._deco(bx0, y0, bz0, bx1, y0 + 0.45, bz1, trim, pb, 'fine');
            }
          }
        }
      }
    }
    if (!some) return;
    // a lamp on its wire from some ceilings, a rug on some floors
    for (const p of bld.panels) {
      if (p.type !== 'slab') continue;
      if (r() < 0.22) {
        const y = p.cy - SLAB;
        this._deco(p.cx - 0.008, y - 0.55, p.cz - 0.008, p.cx + 0.008, y, p.cz + 0.008, iron, p, 'room');
        this._deco(p.cx - 0.16, y - 0.68, p.cz - 0.16, p.cx + 0.16, y - 0.55, p.cz + 0.16, any([0xe6dcc0, 0x3f5648, 0x7a3a30]), p, 'room', 0.6);
      }
      if (p.floor < floors && r() < 0.25) {
        const w = 0.6 + r() * 0.3, d = 0.9 + r() * 0.2, rot = (r() - 0.5) * 0.3, y = p.cy, col = any([0x7c3b34, 0x3e5266, 0x6b6244, 0x5a4636]);
        this._deco(p.cx - w, y, p.cz - d, p.cx + w, y + 0.012, p.cz + d, col, p, 'room', rot);
        this._deco(p.cx - w + 0.12, y + 0.004, p.cz - d + 0.12, p.cx + w - 0.12, y + 0.016, p.cz + d - 0.12, c.setHex(col).lerp(new THREE.Color(0xd8c8a4), 0.35).getHex(), p, 'room', rot);
      }
    }
    if (pitched) return;
    // the flat roof: air conditioners, vents, a water tank, an aerial
    const top = bld.base + floors * H;
    let aerial = r() < 0.4;
    for (const p of roof) {
      const px = p.cx + (r() - 0.5) * 0.9, pz = p.cz + (r() - 0.5) * 0.9, k = r(), rot = Math.floor(r() * 4) * (Math.PI / 2) + (r() - 0.5) * 0.2;
      if (k < 0.16) {
        this._deco(px - 0.45, top, pz - 0.3, px + 0.45, top + 0.62, pz + 0.3, tin, p, 'metal', rot);
        this._deco(px - 0.25, top + 0.62, pz - 0.2, px + 0.25, top + 0.64, pz + 0.2, 0x2a2a2a, p, 'metal', rot);
      } else if (k < 0.27) {
        this._deco(px - 0.17, top, pz - 0.17, px + 0.17, top + 1.1, pz + 0.17, trim, p, 'trim');
        this._deco(px - 0.26, top + 1.1, pz - 0.26, px + 0.26, top + 1.17, pz + 0.26, band, p, 'trim');
      } else if (full && k < 0.35) {
        for (const [lx, lz] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) this._deco(px + lx - 0.04, top, pz + lz - 0.04, px + lx + 0.04, top + 0.85, pz + lz + 0.04, iron, p, 'metal');
        this._deco(px - 0.58, top + 0.85, pz - 0.58, px + 0.58, top + 1.9, pz + 0.58, [0xd9d6cc, 0xa9b1b5, 0x8c969c][Math.floor(r() * 3)], p, 'metal', rot);
      } else if (aerial && k > 0.85) {
        aerial = false;
        this._deco(px - 0.025, top, pz - 0.025, px + 0.025, top + 2.8, pz + 0.025, iron, p, 'metal');
        for (const h of [2.1, 2.5, 2.75]) this._deco(px - 0.5, top + h, pz - 0.015, px + 0.5, top + h + 0.03, pz + 0.015, iron, p, 'metal', rot);
      }
    }
  }

  _buildMesh() {
    const T = this.world.tex, level = this.detail, wall = { map: T.plaster, normalMap: T.plasterN, normalScale: 1, scale: 0.33 };
    const mats = this.mats || (this.mats = {
      main: houseMaterial(T, level ? noiseTexture() : null, level), trim: worldUVMaterial(wall),
      // the glass reflects the sky and lets you see who is in the room
      glass: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.5, depthWrite: false }),
      metal: new THREE.MeshStandardMaterial({ map: T.metal, color: 0xffffff, roughness: 0.6, metalness: 0.35 }),
      roof: worldUVMaterial({ map: T.roof, normalMap: T.roofN, normalScale: 1.2, scale: 0.27, roughness: 0.85, roof: true }),
    });
    // (shadows start at a wall's outside: cast by its inside, sunlight crept in along the floors and at the joints)
    for (const k of ['main', 'trim', 'roof']) mats[k].shadowSide = THREE.FrontSide;
    this.mat = mats.main;
    const cube = new THREE.BoxGeometry(1, 1, 1), col = new THREE.Color();
    // half a box, cut from corner to corner: it rises toward +x
    const wedge = () => {
      const a = [-0.5, -0.5], b = [0.5, -0.5], t = [0.5, 0.5], v = [], tri = (...p) => v.push(...p.flat());
      const F = (q) => [...q, 0.5], B = (q) => [...q, -0.5], side = (p, q) => { tri(B(p), F(p), F(q)); tri(B(p), F(q), B(q)); };
      tri(F(a), F(b), F(t)); tri(B(a), B(t), B(b)); side(b, a); side(t, b); side(a, t);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2));
      g.computeVertexNormals();
      return g;
    };
    const add = (k, mat, geo, L) => {
      const mesh = this.meshes[k] = new THREE.InstancedMesh(geo, mat, L.length);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(L.length * 3), 3);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.game.scene.add(mesh);
      return mesh;
    };
    for (const k of ['main', 'trim', 'glass', 'metal', 'roof', 'gable']) {
      const L = this.layers[k];
      if (!L.length) continue;
      const own = k === 'main' || k === 'gable', mesh = add(k, mats[k] || mats.main, k === 'gable' ? wedge() : own ? cube.clone() : cube, L);
      if (own) {
        const st = new Float32Array(L.length * 4), room = new Float32Array(L.length * 4);
        for (const p of L) {
          const S = p.st, i = p.li * 4;
          st[i] = S.x; st[i + 1] = S.base; st[i + 2] = S.at; st[i + 3] = S.kind;
          col.set(S.room); room[i] = col.r; room[i + 1] = col.g; room[i + 2] = col.b; room[i + 3] = S.low;
        }
        mesh.geometry.setAttribute('aSt', new THREE.InstancedBufferAttribute(st, 4));
        mesh.geometry.setAttribute('aRoom', new THREE.InstancedBufferAttribute(room, 4));
      }
      for (const piece of L) {
        this._show(piece, piece.visible);
        mesh.setColorAt(piece.li, col.set(piece.color));
      }
      // (a gable's shadow is the roof's)
      mesh.castShadow = k === 'main' || k === 'roof' || k === 'metal' || (k === 'trim' && level > 1);
    }
    // the small things share one mesh, and only those near you are in it (see sync)
    const small = [...this.layers.fine, ...this.layers.room];
    for (const k of ['fine', 'room']) {
      const L = this.layers[k], far = this.far[k] = { m: new Float32Array(L.length * 16), c: new Float32Array(L.length * 3) };
      for (const p of L) { this._show(p, p.visible); col.set(p.color).toArray(far.c, p.li * 3); }
    }
    if (small.length) add('fine', mats.trim, cube, small);
    this.mesh = this.meshes.main;
    this.sync();
  }

  _show(piece, vis) {
    piece.visible = vis;
    if (piece.mates) for (const p of piece.mates) this._show(p, vis);
    if (vis) {
      this._p.set((piece.minX + piece.maxX) / 2, (piece.minY + piece.maxY) / 2, (piece.minZ + piece.maxZ) / 2);
      // (walls a hair bigger than they are, so no light shows through where two meet)
      const g = piece.layer === 'main' ? 0.003 : 0;
      this._s.set(piece.maxX - piece.minX + g, piece.maxY - piece.minY + g, piece.maxZ - piece.minZ + g);
      this._q.setFromEuler(this._e.set(piece.rx, piece.rotY, piece.rz));
      this._m.compose(this._p, this._q, this._s);
    } else {
      this._m.makeScale(0, 0, 0);
    }
    const far = this.far[piece.layer], mesh = this.meshes[piece.layer];
    if (far) { this._m.toArray(far.m, piece.li * 16); this.nearAt = null; }
    else if (mesh) { mesh.setMatrixAt(piece.li, this._m); mesh.userData.dirty = true; }
  }

  // Explosion damage to every panel touching the sphere
  damageSphere(x, y, z, r, dmg, attacker) {
    const hits = new Map();
    this.world.queryBoxes(x - r, y - r, z - r, x + r, y + r, z + r, this._tmp);
    for (const b of this._tmp) {
      const p = b.data && b.data.panel;
      if (!p || !p.alive) continue;
      const dx = Math.max(b.minX - x, 0, x - b.maxX);
      const dy = Math.max(b.minY - y, 0, y - b.maxY);
      const dz = Math.max(b.minZ - z, 0, z - b.maxZ);
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > r) continue;
      const f = 1 - d / r;
      if (!hits.has(p) || hits.get(p) < f) hits.set(p, f);
    }
    for (const [p, f] of hits) {
      if (attacker) p.building.lastAttacker = attacker;
      this.damagePanel(p, dmg * (0.3 + 0.7 * f));
    }
  }

  damagePanel(p, amount) {
    if (!p.alive) return;
    p.hp -= amount;
    if (p.hp <= 0) this.destroyPanel(p, true);
  }

  destroyPanel(p, cascade = true, quiet = false) {
    if (!p.alive) return;
    p.alive = false;
    for (const piece of p.pieces) {
      this._show(piece, false);
      if (piece.box) this.world.disableBox(piece.box);
    }
    const b = p.building;
    const fx = this.game.effects;
    if (!quiet && fx) {
      const col = p.type === 'wall' ? b.color : 0xa8a397;
      fx.debris(p.cx, p.cy, p.cz, col, p.type === 'wall' ? 7 : 5, 0.45);
      fx.dust(p.cx, p.cy, p.cz, 2.2, 10, 0xb9ad98);
      if (this.crumbleCd <= 0) {
        this.game.audio.crumble(p.cx, p.cy, p.cz, false);
        this.crumbleCd = 0.12;
      }
    }
    if (p.type === 'wall' && cascade) {
      const above = b.walls[`${p.floor + 1}:${p.key}`];
      if (above && above.alive) this.pending.push({ t: 0.12 + Math.random() * 0.12, panel: above });
    }
    if (p.type === 'wall' && p.floor === 0 && !b.collapsed && !b.collapsing) {
      const dead = b.groundWalls.reduce((n, w) => n + (w.alive ? 0 : 1), 0);
      if (dead / b.groundWalls.length >= (b.floors >= 2 ? 0.42 : 0.55)) {
        b.collapsing = true;
        this.pending.push({ t: 0.9, collapse: b });
        this.game.audio.crumble(b.cx, b.base + 3, b.cz, true);
      }
    }
  }

  // Tank driving into a wall
  crush(box, attacker) {
    const p = box.data && box.data.panel;
    if (!p || !p.alive) return false;
    if (attacker) p.building.lastAttacker = attacker;
    this.destroyPanel(p, true);
    return true;
  }

  collapse(b) {
    if (b.collapsed) return;
    b.collapsed = true;
    for (const p of b.panels) {
      if (!p.alive) continue;
      p.alive = false;
      for (const piece of p.pieces) {
        this._show(piece, false);
        if (piece.box) this.world.disableBox(piece.box);
      }
    }
    for (const r of b.rubble) {
      this._show(r, true);
      if (!r.box) r.box = this.world.addBox(r.minX, r.minY, r.minZ, r.maxX, r.maxY, r.maxZ, { mat: 'concrete', rubble: true });
      else this.world.enableBox(r.box);
    }
    const fx = this.game.effects;
    const w = b.x1 - b.x0, d = b.z1 - b.z0, top = b.base + b.floors * H;
    for (let k = 0; k < 16; k++) {
      fx.debris(b.x0 + Math.random() * w, b.base + Math.random() * (top - b.base), b.z0 + Math.random() * d, k % 3 ? b.color : 0xa8a397, 3, 0.7);
    }
    for (let k = 0; k < 70; k++) {
      const px = b.x0 - 2 + Math.random() * (w + 4), pz = b.z0 - 2 + Math.random() * (d + 4);
      const py = b.base + Math.random() * (top - b.base + 2);
      fx.smoke.add(px, py, pz, (Math.random() - 0.5) * 6, rand(0.5, 3), (Math.random() - 0.5) * 6,
        rand(3, 6), rand(3, 5), rand(8, 13), 0xb5a891, 0.75, -0.2, 0.6);
    }
    this.game.audio.explosion(b.cx, b.base + 2, b.cz, 0.6);
    const cam = this.game.camera.position;
    const dist = Math.hypot(cam.x - b.cx, cam.z - b.cz);
    fx.addShake(Math.max(0, 1.2 - dist / 70));

    // Anyone inside gets crushed
    for (const s of this.game.soldiers) {
      if (s.state !== 'alive' || s.vehicle) continue;
      if (s.pos.x > b.x0 - 0.5 && s.pos.x < b.x1 + 0.5 && s.pos.z > b.z0 - 0.5 && s.pos.z < b.z1 + 0.5) {
        const upstairs = s.pos.y > b.base + 1.5;
        s.takeDamage(upstairs ? 250 : 80, b.lastAttacker, { weapon: 'BUILDING COLLAPSE', explosive: true, noRevive: upstairs });
      }
    }
    // Snap anyone standing inside the rubble up onto it
    for (const s of this.game.soldiers) {
      if (s.state === 'inactive' || s.vehicle) continue;
      if (s.pos.x > b.x0 && s.pos.x < b.x1 && s.pos.z > b.z0 && s.pos.z < b.z1) {
        s.pos.y = this.world.groundAt(s.pos.x, s.pos.z, s.pos.y + 3);
      }
    }
    this.game.emit('collapse', b);
  }

  update(dt) {
    this.crumbleCd -= dt;
    if (this.pending.length) {
      for (let i = this.pending.length - 1; i >= 0; i--) {
        const job = this.pending[i];
        job.t -= dt;
        if (job.t > 0) continue;
        this.pending.splice(i, 1);
        if (job.collapse) this.collapse(job.collapse);
        else this.destroyPanel(job.panel, true);
      }
    }
    this.sync();
  }

  // Send what changed to the graphics card, and pick the small things worth drawing: those of the houses near the camera
  sync() {
    for (const k in this.meshes) {
      const m = this.meshes[k];
      if (m.userData.dirty) { m.userData.dirty = false; m.instanceMatrix.needsUpdate = true; }
    }
    const mesh = this.meshes.fine, cam = this.game.camera;
    if (!mesh) return;
    const at = cam && cam.position, was = this.nearAt;
    if (was && (!at || at.distanceToSquared(was) < 36)) return;
    this.nearAt = at ? (this._at ||= new THREE.Vector3()).copy(at) : this._p;
    let n = 0;
    for (const b of this.list) {
      const d = at ? Math.hypot(Math.max(Math.abs(at.x - b.cx) - (b.x1 - b.x0) / 2, 0), at.y - b.base, Math.max(Math.abs(at.z - b.cz) - (b.z1 - b.z0) / 2, 0)) : 0;
      if (b.collapsed) continue;
      for (const k of ['fine', 'room']) {
        const [i0, i1] = b.near[k], far = this.far[k];
        if (i1 === i0 || d > NEAR[k]) continue;
        mesh.instanceMatrix.array.set(far.m.subarray(i0 * 16, i1 * 16), n * 16);
        mesh.instanceColor.array.set(far.c.subarray(i0 * 3, i1 * 3), n * 3);
        n += i1 - i0;
      }
    }
    mesh.count = n;
    mesh.visible = n > 0;
    for (const a of [mesh.instanceMatrix, mesh.instanceColor]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }

  reset() {
    this.pending.length = 0;
    for (const p of this.panels) {
      p.hp = p.maxHp;
      if (p.alive) continue;
      p.alive = true;
      for (const piece of p.pieces) {
        this._show(piece, true);
        if (piece.box) this.world.enableBox(piece.box);
      }
    }
    for (const b of this.list) {
      b.collapsed = false;
      b.collapsing = false;
      b.lastAttacker = null;
      for (const r of b.rubble) {
        this._show(r, false);
        if (r.box) this.world.disableBox(r.box);
      }
    }
  }
}
