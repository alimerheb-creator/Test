// Terrain, sky, lighting, vegetation, static props and the collision/raycast grid.
import * as THREE from 'three';
import { PLAY_HALF, WORLD_HALF, GRID, FLAGS, HQS, BUILDINGS, ROADS, MAP, TERRAIN, VEGETATION, MAP_PROPS } from './config.js';
import { fbm2, noise2, smoothstep, lerp, clamp, mulberry32, segDist2, rayAABB } from './util.js';
import { makeTextures, worldUVMaterial, photoTex, leafTexture } from './textures.js';
import { sceneryParts, propSize } from './scenery.js';
import { AIR, AIR_GLSL, LAND, landLit, linearFog } from './air.js';
import { PARTS, BASE_CLEAR, TREE_SIZE, ROCK_SIZE } from './mapformat.js';

// ---------------------------------------------------------------- vegetation shapes
// Small, smooth-shaded shapes with vertex colours for self-shadowing (darker underneath and inside), drawn
// instanced like before, so a forest still costs a handful of draw calls.
const _hash = (x, y, z) => { const v = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return v - Math.floor(v); };
function mergeParts(parts) {
  const pos = [], nor = [], col = [], idx = [];
  let base = 0;
  for (const g of parts) {
    const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color;
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      nor.push(N.getX(i), N.getY(i), N.getZ(i));
      col.push(C ? C.getX(i) : 1, C ? C.getY(i) : 1, C ? C.getZ(i) : 1);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base);
    else for (let i = 0; i < P.count; i++) idx.push(i + base);
    base += P.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  return out;
}
// A pine crown 1 high and 1 wide at the base: four drooping tiers of uneven branches
function pineCrownGeo() {
  const parts = [];
  [[0, 1, 0.42], [0.21, 0.78, 0.4], [0.41, 0.56, 0.36], [0.6, 0.34, 0.4]].forEach(([y0, r, h], tier) => {
    const c = new THREE.ConeGeometry(r, h, 10, 1, true);
    c.translate(0, y0 + h / 2, 0);
    const p = c.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
      const rim = y < y0 + 1e-4;
      if (rim) {
        const k = 1 + 0.16 * Math.sin(a * 3 + tier * 1.7) + 0.08 * Math.sin(a * 7 + tier);
        p.setXYZ(i, x * k, y - 0.06 - 0.04 * (Math.sin(a * 5 + tier * 2.3) * 0.5 + 0.5), z * k);
      }
      const v = rim ? 0.58 : 0.74 + ((y - y0) / h) * 0.36;
      col.push(v, v * 1.02, v * 0.96);
    }
    c.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    c.computeVertexNormals();
    parts.push(c);
  });
  return mergeParts(parts);
}
// A leafy crown 1 across: a cluster of lumpy lobes, lit from above and darker underneath
function leafCrownGeo(lobes) {
  const parts = [];
  lobes.forEach(([cx, cy, cz, r], li) => {
    const s = new THREE.IcosahedronGeometry(1, 0);
    const p = s.attributes.position, n = [], col = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = r * (0.86 + _hash(Math.round(x * 50), Math.round(y * 50), Math.round(z * 50) + li * 7) * 0.28);
      p.setXYZ(i, cx + x * k, cy + y * k, cz + z * k);
      n.push(x, y, z);
      const v = 0.6 + (y * 0.5 + 0.5) * 0.48 + (cy - 0.5) * 0.12;
      col.push(v, v * 1.02, v * 0.94);
    }
    s.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    s.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    parts.push(s);
  });
  return mergeParts(parts);
}
// A weathered boulder: a lumpy, faceted stone
function rockGeo() {
  const s = new THREE.IcosahedronGeometry(1, 1);
  const p = s.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.78 + _hash(Math.round(x * 40), Math.round(y * 40), Math.round(z * 40)) * 0.42;
    p.setXYZ(i, x * k, y * k * (y < 0 ? 0.7 : 1), z * k);
  }
  s.computeVertexNormals();
  return s;
}

// ---------------------------------------------------------------- detailed vegetation (MEDIUM graphics and up)
// Trees made the way real-time trees are made: real fir twigs and real leaves, photographed and laid together into
// branches on cards, many cards to a tree around a dark solid heart (so a crown never looks hollow), with soft normals
// pointing out of the crown so it shades like a mass of foliage and not like flat paper.
let _veg = null;
function vegTextures() {
  if (_veg) return _veg;
  const bark = photoTex('bark');
  bark.repeat.set(1, 2);
  _veg = { needles: leafTexture('spray', '#33422a'), leaves: leafTexture('leaves', '#405030'), bark };
  return _veg;
}
const _n3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const _x3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function vegBuilder() {
  const B = { pos: [], nor: [], col: [], uv: [], idx: [] };
  // a card from o out along a (length len), r across it (width w); one soft normal for all of it
  // (top: how wide its far end is, next to its near one)
  B.quad = (o, a, r, w, len, n, cIn, cOut, top = 1) => {
    const b = B.pos.length / 3, hw = w / 2, ht = hw * top;
    const v = [[-hw, 0, 0, 0, cIn], [hw, 0, 1, 0, cIn], [ht, len, 1, 1, cOut], [-ht, len, 0, 1, cOut]];
    for (const [k, l, u, vv, c] of v) {
      B.pos.push(o[0] + r[0] * k + a[0] * l, o[1] + r[1] * k + a[1] * l, o[2] + r[2] * k + a[2] * l);
      B.nor.push(n[0], n[1], n[2]); B.col.push(c, c, c); B.uv.push(u, vv);
    }
    B.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  // a closed shape coloured from the textures' solid corner
  B.solid = (geo, color) => {
    const P = geo.attributes.position, N = geo.attributes.normal, b = B.pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      B.pos.push(P.getX(i), P.getY(i), P.getZ(i)); B.nor.push(N.getX(i), N.getY(i), N.getZ(i));
      const c = color(P.getX(i), P.getY(i), P.getZ(i)); B.col.push(c, c, c); B.uv.push(0.045, 0.045);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) B.idx.push(geo.index.getX(i) + b);
    else for (let i = 0; i < P.count; i++) B.idx.push(i + b);
    geo.dispose();
  };
  B.done = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
    g.setIndex(B.idx);
    return g;
  };
  return B;
}
// A fir in the crown's own units (1 high, radius 1 at the bottom whorl; the instance squashes it into a tall spire):
// whorls of branches, the lowest hanging and the top ones reaching up, each a card rolled a little its own way so it
// shows from the side as well as from above, round a slim dark core, and a leader on top
function pineCardGeo() {
  const rng = mulberry32(77), B = vegBuilder();
  const core = new THREE.ConeGeometry(0.3, 0.86, 7, 1, true); core.translate(0, 0.46, 0);
  B.solid(core, (x, y) => 0.4 + y * 0.35);
  const tiers = 13;
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1), y = 0.02 + f * 0.88, R = 0.15 + Math.pow(1 - f, 0.85) * 0.95;
    const n = 8 - Math.round(f * 4);
    for (let k = 0; k < n; k++) {
      const ang = (k / n) * Math.PI * 2 + t * 2.4 + (rng() - 0.5) * 0.5, ca = Math.cos(ang), sa = Math.sin(ang);
      const a = _n3([ca, lerp(-0.13, 0.12, f) + (rng() - 0.5) * 0.05, sa]), roll = (k % 2 ? 1 : -1) * (0.05 + rng() * 0.13);
      const len = R * (0.78 + rng() * 0.36), w = len * 0.72 + 0.08, ao = 0.55 + 0.45 * f;
      B.quad([ca * 0.02, y, sa * 0.02], a, [-sa * Math.cos(roll), Math.sin(roll), ca * Math.cos(roll)], w, len, _n3([ca, 0.5, sa]), ao * 0.55, ao * 1.08);
    }
  }
  for (const ang of [0, Math.PI / 2]) B.quad([0, 0.8, 0], [0, 1, 0], [Math.cos(ang), 0, Math.sin(ang)], 0.34, 0.24, [0, 1, 0], 0.85, 1.05);
  return B.done();
}
// A broadleaf crown: for every lobe a dark heart and a shell of leaf clusters facing out of it
function leafCardGeo(lobes, density = 1) {
  const rng = mulberry32(91), B = vegBuilder();
  let cx = 0, cy = 0, cz = 0;
  for (const l of lobes) { cx += l[0] / lobes.length; cy += l[1] / lobes.length; cz += l[2] / lobes.length; }
  for (const [lx, ly, lz, r] of lobes) {
    const core = new THREE.IcosahedronGeometry(r * 0.6, 0); core.translate(lx, ly, lz);
    B.solid(core, (x, y) => 0.4 + clamp((y - cy) * 0.4 + 0.2, 0, 0.3));
    const n = Math.round((16 + r * 42) * density);
    for (let k = 0; k < n; k++) {
      const z0 = rng() * 2 - 1, az = rng() * 6.283, rr = Math.sqrt(1 - z0 * z0);
      const d = [rr * Math.cos(az), z0 < -0.35 && rng() < 0.5 ? -z0 : z0, rr * Math.sin(az)];
      const s = r * (0.8 + rng() * 0.42), dist = r * (0.58 + rng() * 0.4);
      const c = [lx + d[0] * dist, ly + d[1] * dist, lz + d[2] * dist];
      const t1 = _n3(_x3(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), t2 = _x3(d, t1);
      const rot = rng() * 6.283, ca = Math.cos(rot), sa = Math.sin(rot);
      const a = [t1[0] * ca + t2[0] * sa, t1[1] * ca + t2[1] * sa, t1[2] * ca + t2[2] * sa];
      const rv = [-t1[0] * sa + t2[0] * ca, -t1[1] * sa + t2[1] * ca, -t1[2] * sa + t2[2] * ca];
      const o = [c[0] - a[0] * s / 2, c[1] - a[1] * s / 2, c[2] - a[2] * s / 2];
      const nrm = _n3([c[0] - cx + d[0] * r, c[1] - cy + d[1] * r + 0.35, c[2] - cz + d[2] * r]);
      const ao = 0.5 + 0.5 * clamp((c[1] - cy) * 0.7 + 0.5, 0, 1) * (0.75 + 0.25 * (dist / r));
      B.quad(o, a, rv, s, s, nrm, ao, ao);
    }
  }
  return B.done();
}
// A boulder with some character: weathered lumps and ridges, darker cracks, lichen on top and moss at its foot
function rockGeoHD() {
  const ico = new THREE.IcosahedronGeometry(1, 2), P = ico.attributes.position;
  // the icosahedron comes unwelded: weld it so it shades smooth
  const key = new Map(), pos = [], idx = [];
  for (let i = 0; i < P.count; i++) {
    const k = Math.round(P.getX(i) * 1e4) + ',' + Math.round(P.getY(i) * 1e4) + ',' + Math.round(P.getZ(i) * 1e4);
    let j = key.get(k);
    if (j === undefined) { j = pos.length / 3; key.set(k, j); pos.push(P.getX(i), P.getY(i), P.getZ(i)); }
    idx.push(j);
  }
  ico.dispose();
  const rng = mulberry32(5150), W = [];
  for (let i = 0; i < 9; i++) { const d = _n3([rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1]), fr = 1.2 + rng() * 4.5; W.push([d, fr, (0.3 / fr) * (0.6 + rng() * 0.8), rng() * 6.283, rng() < 0.45]); }
  const disp = [];
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    let dd = 0;
    for (const [d, fr, am, ph, ridge] of W) { const v = Math.sin((d[0] * x + d[1] * y + d[2] * z) * fr + ph); dd += am * (ridge ? 1 - Math.abs(v) * 2 : v); }
    disp.push(dd);
    const k = (1 + dd) * (0.95 + _hash(Math.round(x * 50), Math.round(y * 50), Math.round(z * 50)) * 0.1);
    pos[i] = x * k; pos[i + 1] = y * k * (y < 0 ? 0.62 : 1); pos[i + 2] = z * k;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const N = g.attributes.normal, col = [];
  for (let i = 0; i < pos.length / 3; i++) {
    const y = pos[i * 3 + 1], ny = N.getY(i), d = disp[i];
    let r = clamp(0.84 + d * 1.3, 0.45, 1), gg = r * 0.98, b = r * 0.93;
    const n2 = Math.sin(pos[i * 3] * 7.1 + pos[i * 3 + 2] * 5.3) * Math.sin(y * 6.7 + pos[i * 3] * 2.1);
    if (ny > 0.45 && n2 > 0.15) { const k = Math.min(1, (n2 - 0.15) * 2.2) * 0.7; r = lerp(r, 0.66, k); gg = lerp(gg, 0.7, k); b = lerp(b, 0.44, k); }
    if (y < -0.25) { const k = Math.min(1, (-0.25 - y) * 2.2) * 0.6; r = lerp(r, 0.32, k); gg = lerp(gg, 0.4, k); b = lerp(b, 0.24, k); }
    col.push(r, gg, b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// A tiling wave map for the sea: the slopes (red east-west, green north-south) of a few dozen sine waves running
// mostly with the wind, the short ones nearly as steep as the long ones, so it repeats seamlessly and mip-maps cleanly
function waveTexture(n, renderer) {
  const rng = mulberry32(7331), W = [];
  for (let i = 0; i < 44; i++) {
    const k = 1 + Math.floor(Math.pow(rng(), 1.5) * 24), a = (rng() - 0.5) * 2.3;
    const kx = Math.round(Math.cos(a) * k), ky = Math.round(Math.sin(a) * k);
    if (!kx && !ky) continue;
    W.push([kx * Math.PI * 2, ky * Math.PI * 2, Math.pow(Math.hypot(kx, ky), -1.3), rng() * Math.PI * 2]);
  }
  const sx = new Float32Array(n * n), sy = new Float32Array(n * n);
  let ss = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const u = i / n, v = j / n;
      let dx = 0, dy = 0;
      for (const [kx, ky, amp, ph] of W) { const c = amp * Math.cos(kx * u + ky * v + ph); dx += kx * c; dy += ky * c; }
      sx[j * n + i] = dx; sy[j * n + i] = dy; ss += dx * dx + dy * dy;
    }
  }
  const scale = 0.5 / Math.sqrt(ss / (n * n)), data = new Uint8Array(n * n * 4);
  for (let k = 0; k < n * n; k++) {
    data[k * 4] = clamp(128 + sx[k] * scale * 127, 0, 255);
    data[k * 4 + 1] = clamp(128 + sy[k] * scale * 127, 0, 255);
    data[k * 4 + 2] = 255; data[k * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  if (renderer) tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

// Terrain grid: fine spacing in the battle zone, coarse spacing out to the horizon mountains. The layout
// depends on the map's size, so it is worked out when the world is built.
let INNER = 280, FINE = 2.5, COARSE = 14, N_OUT = 20, N_IN = 224, N = 265;
function layoutGrid() {
  INNER = GRID.inner; FINE = (2 * INNER) / Math.round((2 * INNER) / GRID.fine);
  N_OUT = Math.max(1, Math.round((WORLD_HALF - INNER) / GRID.coarse));
  COARSE = (WORLD_HALF - INNER) / N_OUT;
  N_IN = Math.round((2 * INNER) / FINE);
  N = N_OUT * 2 + N_IN + 1;
}

function axisCoord(i) {
  if (i < N_OUT) return -WORLD_HALF + i * COARSE;
  if (i < N_OUT + N_IN) return -INNER + (i - N_OUT) * FINE;
  return INNER + (i - N_OUT - N_IN) * COARSE;
}
function axisU(v) {
  if (v < -INNER) return (v + WORLD_HALF) / COARSE;
  if (v < INNER) return N_OUT + (v + INNER) / FINE;
  return N_OUT + N_IN + (v - INNER) / COARSE;
}

// Collision grid (it covers the play area)
const CELL = 8;
let GRID_HALF = 320, GN = Math.ceil((GRID_HALF * 2) / CELL);

export const SUN_DIR = new THREE.Vector3(-0.78, 0.42, -0.36).normalize();

// Rain: a lower, heavier sky over any time of day. Its colours go grey (as light or dark as they were, and a little
// darker), the sun mostly hides, the clouds close up, the air thickens and there are no sunbeams
const _rc = new THREE.Color(), _rg = new THREE.Color();
function rainSky(p, r) {
  for (const k of ['skyTop', 'horizon', 'ground', 'sunColor', 'sunLight', 'hemiSky', 'cloudColor', 'cloudLit']) {
    if (!p[k]) continue;
    _rc.set(p[k]);
    const l = _rc.r * 0.3 + _rc.g * 0.59 + _rc.b * 0.11;
    p[k] = '#' + _rc.lerp(_rg.setRGB(l * 0.93, l * 0.97, l * 1.04), 0.82 * r).multiplyScalar(1 - 0.2 * r).getHexString();
  }
  // the light comes from all over the sky instead of the sun: soft, with hardly a shadow
  p.clouds = 1;
  p.sunIntensity = +p.sunIntensity * (1 - 0.82 * r);
  p.hemiIntensity = +p.hemiIntensity * (1 + 0.5 * r);
  p.envIntensity = +p.envIntensity * (1 + 0.35 * r);
  p.exposure = (p.exposure !== undefined ? +p.exposure : 1) * (1 + 0.1 * r);
  p.fogNear = +p.fogNear * (1 - 0.6 * r);
  p.fogFar = +p.fogFar * (1 - 0.48 * r);
  p.haze = (p.haze !== undefined ? +p.haze : 1) * (1 - 0.85 * r);
}

// Smooth noise for the land's shader, worked out once: a random value at each whole number, and the graphics chip blends
// between them. (Working it out for every pixel took a good part of the time the ground costs.)
let _noiseTex = null;
export function noiseTexture() {
  if (_noiseTex) return _noiseTex;
  const S = 256, d = new Uint8Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; d[y * S + x] = Math.min(255, (v - Math.floor(v)) * 256); }
  const t = _noiseTex = new THREE.DataTexture(d, S, S, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export const ATMOSPHERE_PRESETS = {
  dusk: {
    skyTop: '#587a9e', horizon: '#d2bf9f', ground: '#a08f78', sunColor: '#ffd29a', sunLight: '#ffdcb0', sunIntensity: 3.0,
    hemiSky: '#c8d4e0', hemiGround: '#6b5a45', hemiIntensity: 0.8, fogNear: 70, fogFar: 720, clouds: 0.55,
    cloudColor: '#c8bdb3', cloudLit: '#ffebd1', stars: 0, sunElevation: 26, sunAzimuth: -115, exposure: 1.05, envIntensity: 0.55,
  },
  // the low sun after a shower: warm light from the side, cold blue in the shade, puddles standing on the ground
  golden: {
    skyTop: '#3f6fae', horizon: '#eebc88', ground: '#8f765c', sunColor: '#ffb765', sunLight: '#ffc07c', sunIntensity: 4.0,
    hemiSky: '#a3bde8', hemiGround: '#7a604c', hemiIntensity: 1.05, fogNear: 90, fogFar: 860, clouds: 0.5,
    cloudColor: '#a59aa8', cloudLit: '#ffdcae', stars: 0, sunElevation: 17, sunAzimuth: -115, exposure: 1.16, envIntensity: 0.7, wet: 0.5,
  },
  noon: {
    skyTop: '#3f78bd', horizon: '#bcd0dc', ground: '#9a9180', sunColor: '#fff4e0', sunLight: '#fff3e2', sunIntensity: 3.4,
    hemiSky: '#cfe0ee', hemiGround: '#6f6250', hemiIntensity: 1.0, fogNear: 110, fogFar: 950, clouds: 0.45,
    cloudColor: '#dfe4ea', cloudLit: '#ffffff', stars: 0, sunElevation: 62, sunAzimuth: -140, exposure: 0.95, envIntensity: 0.6,
  },
  overcast: {
    skyTop: '#858f98', horizon: '#a7acae', ground: '#7a786f', sunColor: '#d9dde0', sunLight: '#d9dde0', sunIntensity: 1.1,
    hemiSky: '#bcc4cc', hemiGround: '#5f5b52', hemiIntensity: 1.5, fogNear: 35, fogFar: 520, clouds: 0.95,
    cloudColor: '#8d9398', cloudLit: '#b9bec2', stars: 0, sunElevation: 45, sunAzimuth: -120, exposure: 1.1, envIntensity: 0.7,
    viewmodelLight: 0.85,
  },
  night: {
    skyTop: '#060a14', horizon: '#2a3550', ground: '#101318', sunColor: '#a9bde0', sunLight: '#9db4e6', sunIntensity: 1.4,
    hemiSky: '#5f76a3', hemiGround: '#1c1e22', hemiIntensity: 1.2, fogNear: 45, fogFar: 560, clouds: 0.3,
    cloudColor: '#1b2232', cloudLit: '#56648a', stars: 1, sunElevation: 38, sunAzimuth: 60, exposure: 1.6, envIntensity: 0.35,
    viewmodelLight: 0.55,
  },
};

// how far a point is from a flat zone's centre (a round one) or from its edge (an airfield strip: 0 on it)
const zoneDist = (f, x, z) => (f.rect ? f.rect(x, z) : Math.hypot(x - f.x, z - f.z));

export class World {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    const q = game.qualityName ? game.qualityName() : 'high';
    this.tex = makeTextures();
    this.boxes = [];
    layoutGrid();
    GRID_HALF = Math.max(320, PLAY_HALF + 80);
    GN = Math.ceil((GRID_HALF * 2) / CELL);
    this.cells = new Array(GN * GN);
    this.stamp = 1;
    this.flatZones = [];
    this.trees = [];
    this.maxHeight = 0;
    this.hit = { hit: false, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, box: null, terrain: false };
    this._tmp = [];
    this.rng = mulberry32(90210);
  }

  build() {
    this._setupZones();
    this._buildHeightfield();
    this._buildTerrainMesh();
    this._buildSky();
    this._buildLights();
    if (this.water !== null) this._buildWater();
    this._buildVegetation();
    this._buildProps();
  }

  // ---------------------------------------------------------------- terrain
  _raw(x, z) {
    const T = TERRAIN, s = T.seed * 0.1371;
    let h = fbm2(x * 0.0055 + 13.1 + s, z * 0.0055 - 7.7 - s * 0.7, 4) * 16 * T.hills;
    h += fbm2(x * 0.021 + s * 1.3, z * 0.021 + 31 - s, 3) * 2.6 * T.bumps;
    h -= Math.exp(-(x * x) / (2 * 110 * 110)) * 3 * T.valley;
    const e = Math.max(Math.abs(x), Math.abs(z));
    const m = smoothstep(PLAY_HALF - 5, PLAY_HALF + 160, e);
    h += m * (30 + (fbm2(x * 0.008 - 3 + s, z * 0.008 + 9, 5) * 0.5 + 0.5) * 80) * T.mountains;
    if (T.level) h += T.level;
    // alps: ridged mountains over the whole map (sharp crests, peaks and spurs), cut down to the land below by
    // broad valleys with level floors and walls that steepen and then ease off towards the ridges
    const AL = T.alps;
    if (AL) {
      const sc = 0.0019 / AL.scale, o = AL.seed * 7.31;
      let r = 0, amp = 1, f = 1, tot = 0;
      for (let i = 0; i < 5; i++) {
        const n = 1 - Math.abs(noise2(x * sc * f + o + i * 17.3, z * sc * f - o - i * 11.7));
        r += n * n * amp; tot += amp; amp *= 0.46; f *= 2.07;
      }
      r /= tot;
      let vk = 1;
      for (const v of AL.valleys) {
        const hw = v.width / 2, P = v.path;
        let d2 = Infinity;
        for (let i = 0; i < P.length - 1; i++) d2 = Math.min(d2, segDist2(x, z, P[i][0], P[i][1], P[i + 1][0], P[i + 1][1]));
        if (d2 > (hw * 1.3 + v.wall) ** 2) continue;
        const k = clamp((Math.sqrt(d2) + noise2(x * 0.009 + 3, z * 0.009 - 5) * hw * 0.3 - hw) / v.wall, 0, 1);
        vk = Math.min(vk, k * k * (3 - 2 * k));
      }
      h += AL.height * (0.14 + 0.86 * r * (1.3 - 0.3 * r)) * vk;
    }
    // islands [x, z, radius, height, cliff]: a raised mound with a ragged coastline and a hilly top; with a cliff
    // (0..1, how far out the top reaches before the edge drops) it is a flat-topped mesa with sheer sides
    for (const isl of T.islands || []) {
      const dx = x - isl[0], dz = z - isl[1], r = isl[2];
      const d2 = dx * dx + dz * dz;
      if (d2 > r * r * 2.2) continue;
      const d = Math.sqrt(d2) * (1 + 0.28 * fbm2(x * 0.012 + isl[0] * 0.01, z * 0.012 - isl[1] * 0.01, 3));
      const k = 1 - smoothstep(r * (isl[4] || 0.25), r, d);
      h += k * k * (3 - 2 * k) * isl[3];
    }
    // gorges: a canyon cut down to its floor along a winding path, its walls ragged and their foot widening and
    // narrowing as it goes
    for (const gz of T.gorges || []) {
      const hw = gz.width / 2, P = gz.path;
      let d2 = Infinity;
      for (let i = 0; i < P.length - 1; i++) d2 = Math.min(d2, segDist2(x, z, P[i][0], P[i][1], P[i + 1][0], P[i + 1][1]));
      if (d2 > hw * hw * 2.6) continue;
      const d = Math.sqrt(d2) + fbm2(x * 0.017 + 7, z * 0.017 - 3, 3) * hw * 0.32;
      const k = 1 - smoothstep(hw * gz.wall, hw, d);
      if (k > 0) h = Math.min(h, lerp(h, gz.floor + fbm2(x * 0.05, z * 0.05, 2) * 1.5, k * k * (3 - 2 * k)));
    }
    // deep: more than 8 m under the sea the floor falls away that many times faster (deep water for submarines,
    // with the coasts and the shallows as they were)
    const sh = (TERRAIN.water ?? 0) - 8;
    if (T.deep > 1 && TERRAIN.water !== null && h < sh) h = sh + (h - sh) * T.deep;
    return h;
  }

  // alps: how thick the forest grows here (0..1): spruce up the valley walls to a ragged tree line, none on the
  // cliffs, meadows with groves on the valley floors, clearings here and there, nothing in towns or on airfields
  forestAt(x, z, y, slope) {
    const AL = TERRAIN.alps;
    if (!AL) return 0;
    if (y === undefined) { y = this.heightAt(x, z); slope = 1 - this._wideNormal(x, z); }
    if (this.water !== null && y < this.water + 1.5) return 0;
    const tl = AL.treeline + fbm2(x * 0.0045 + 5, z * 0.0045 - 3, 3) * 90;
    let f = (1 - smoothstep(tl - 60, tl + 10, y)) * (1 - smoothstep(0.4, 0.58, slope));
    const patch = fbm2(x * 0.0065 + 11, z * 0.0065 + 4, 3);
    f *= lerp(smoothstep(-0.05, 0.25, patch), smoothstep(-0.6, -0.35, patch), smoothstep(0.015, 0.07, slope));
    for (const z0 of this.flatZones) {
      const d = zoneDist(z0, x, z);
      if (d < z0.r1 + 30) f *= smoothstep(z0.r0 * 0.7, z0.r1 + 30, d);
    }
    return clamp(f, 0, 1);
  }
  // alps: snow on the peaks above a ragged snow line, on the gentler ground; sheer faces stay mostly bare
  snowAt(x, z, y, slope) {
    const AL = TERRAIN.alps;
    if (!AL) return 0;
    if (y === undefined) { y = this.heightAt(x, z); slope = 1 - this._wideNormal(x, z); }
    const sl = AL.snowline + fbm2(x * 0.006 - 9, z * 0.006 + 2, 3) * 80;
    return smoothstep(sl - 25, sl + 40, y) * (1 - smoothstep(0.45, 0.72, slope) * 0.7);
  }
  _wideNormal(x, z) {
    const e = 6, hx = this.heightAt(x + e, z) - this.heightAt(x - e, z), hz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return (2 * e) / Math.hypot(hx, 2 * e, hz);
  }

  // Sea level, or null for a map without water
  get water() { return TERRAIN.water === null || TERRAIN.water === undefined ? null : TERRAIN.water; }
  isWater(x, z) { const w = this.water; return w !== null && this.heightAt(x, z) < w; }

  _setupZones() {
    if (MAP.own) return;  // (a map built in the game: the land stays as it is wherever its flags and houses go)
    for (const f of FLAGS) {
      this.flatZones.push({ x: f.x, z: f.z, r0: f.flat, r1: f.flat + 34, h: this._raw(f.x, f.z), town: f.town ? 1 : 0.7 });
    }
    for (const q of HQS) this.flatZones.push({ x: q.x, z: q.z, r0: 36, r1: 70, h: this._raw(q.x, q.z), town: 0.8 });
    // airfields: level strips for runways, aprons and helipads ({ x, z, length, width, yaw, h }), clear of trees
    for (const a of TERRAIN.airfields || []) {
      const c = Math.cos(a.yaw || 0), s = Math.sin(a.yaw || 0), hl = a.length / 2, hw = a.width / 2;
      const rect = (x, z) => {
        const dx = x - a.x, dz = z - a.z, u = Math.abs(dx * c - dz * s) - hl, v = Math.abs(dx * s + dz * c) - hw;
        return Math.hypot(Math.max(0, u), Math.max(0, v));
      };
      this.flatZones.push({ x: a.x, z: a.z, rect, r0: 3, r1: 55, h: a.h ?? this._raw(a.x, a.z), town: 0.35 });
    }
    for (const b of BUILDINGS) {
      const inFlag = FLAGS.some((f) => Math.hypot(b[0] - f.x, b[1] - f.z) < f.flat - 8);
      if (inFlag) continue;
      const half = (Math.max(b[2], b[3]) * 2.5) / 2;
      this.flatZones.push({ x: b[0], z: b[1], r0: half + 7, r1: half + 26, h: this._raw(b[0], b[1]), town: 0.45 });
    }
  }

  _heightFn(x, z) {
    let h = this._raw(x, z);
    for (const f of this.flatZones) {
      if (f.rect) { const d = f.rect(x, z); if (d < f.r1) h = lerp(h, f.h, 1 - smoothstep(f.r0, f.r1, d)); continue; }
      const dx = x - f.x, dz = z - f.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > f.r1 * f.r1) continue;
      h = lerp(h, f.h, 1 - smoothstep(f.r0, f.r1, Math.sqrt(d2)));
    }
    return h;
  }

  _buildHeightfield() {
    this.heights = new Float32Array(N * N);
    let maxH = -Infinity;
    for (let j = 0; j < N; j++) {
      const z = axisCoord(j);
      for (let i = 0; i < N; i++) {
        const h = this._heightFn(axisCoord(i), z);
        this.heights[j * N + i] = h;
        if (h > maxH) maxH = h;
      }
    }
    this.maxHeight = maxH + 1;
  }

  heightAt(x, z) {
    let u = axisU(x), w = axisU(z);
    if (u < 0) u = 0; else if (u > N - 1.0001) u = N - 1.0001;
    if (w < 0) w = 0; else if (w > N - 1.0001) w = N - 1.0001;
    const i = u | 0, j = w | 0, fu = u - i, fw = w - j;
    const H = this.heights, k = j * N + i;
    const a = H[k], b = H[k + 1], c = H[k + N], d = H[k + N + 1];
    return a + (b - a) * fu + (c - a) * fw + (a - b - c + d) * fu * fw;
  }

  normalAt(x, z, out) {
    const e = 0.8;
    const hx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const hz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }

  _buildTerrainMesh() {
    const count = N * N;
    const pos = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    for (let j = 0; j < N; j++) {
      const z = axisCoord(j);
      for (let i = 0; i < N; i++) {
        const k = j * N + i, x = axisCoord(i);
        pos[k * 3] = x; pos[k * 3 + 1] = this.heights[k]; pos[k * 3 + 2] = z;
        uv[k * 2] = x / 9; uv[k * 2 + 1] = z / 9;
      }
    }
    const idx = new Uint32Array((N - 1) * (N - 1) * 6);
    let p = 0;
    for (let j = 0; j < N - 1; j++) {
      for (let i = 0; i < N - 1; i++) {
        const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
        idx[p++] = a; idx[p++] = c; idx[p++] = b;
        idx[p++] = b; idx[p++] = c; idx[p++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();

    const nor = geo.attributes.normal.array;
    const col = new Float32Array(count * 3);
    // farmland: open, level ground away from towns, roads, water and rock
    const FIELDS = TERRAIN.fields, farm = FIELDS ? new Float32Array(count) : null;
    // the ground's colours (a map can repaint them: desert sand, snow, ...)
    const P = TERRAIN.palette || {};
    const grassA = new THREE.Color(P.grass || 0x666f37), grassB = new THREE.Color(P.grass2 || 0x4c5c2c), dirt = new THREE.Color(P.dirt || 0x8e7657);
    const rock = new THREE.Color(P.rock || 0x77706a), rockHi = new THREE.Color(P.peak || 0x9a948c), town = new THREE.Color(P.town || 0x9b8b70);
    const road = new THREE.Color(P.road || 0x5f574d), sand = new THREE.Color(P.sand || 0xc2b087), seabed = new THREE.Color(P.seabed || 0x3f4a3f);
    const AL = TERRAIN.alps, alp = AL ? new Float32Array(count * 2) : null;
    // the huge maps you fly over: scrub and small trees on the open ground, painted on (from the air they stand out
    // like real ones, and cost next to nothing); where there are no trees, as in a desert, there's none
    const SCRUB = !AL && PLAY_HALF >= 1000 && VEGETATION.trees > 0, scrub = SCRUB ? new Uint8Array(count * 4) : null;
    const forestC = new THREE.Color(P.forest || 0x1f2c1d), snowC = new THREE.Color(P.snow || 0xeef2f6);
    // (the lowest graphics setting skips drawing the single crowns of the forest)
    const LOWQ = (this.game.qualityName ? this.game.qualityName() : this.game.settings.quality) === 'low';
    const c = new THREE.Color();
    const segs = [];
    for (const r of ROADS) for (let i = 0; i < r.length - 1; i++) segs.push([r[i][0], r[i][1], r[i + 1][0], r[i + 1][1]]);
    for (let k = 0; k < count; k++) {
      const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2];
      const slope = 1 - nor[k * 3 + 1];
      c.copy(grassA).lerp(grassB, clamp(0.5 + fbm2(x * 0.035, z * 0.035, 3), 0, 1));
      c.lerp(dirt, smoothstep(0.08, 0.4, fbm2(x * 0.011 + 40, z * 0.011 - 20, 3)) * 0.8);
      if (Math.abs(x) < PLAY_HALF + 60 && Math.abs(z) < PLAY_HALF + 60) c.lerp(dirt, this._bare(x, z) * 0.75);
      for (const f of this.flatZones) {
        const d = zoneDist(f, x, z);
        if (d < f.r0 + 8) c.lerp(town, (1 - smoothstep(f.r0 * 0.6, f.r0 + 8, d)) * f.town * 0.85);
      }
      let onRoad = 0;
      if (Math.abs(x) < PLAY_HALF + 40 && Math.abs(z) < PLAY_HALF + 40) {
        let dm = Infinity;
        for (const s of segs) { const d2 = segDist2(x, z, s[0], s[1], s[2], s[3]); if (d2 < dm) dm = d2; }
        onRoad = 1 - smoothstep(2.4, 4.6, Math.sqrt(dm));
        c.lerp(road, onRoad * 0.9);
      }
      if (AL) {
        // alps: meadows on the valley floors, spruce forest up the walls, rock and scree on the cliffs and above
        // the tree line, snow on the peaks
        const fo = this.forestAt(x, z, y, slope) * (1 - smoothstep(0, 0.5, onRoad) * 0.9);
        const sn = this.snowAt(x, z, y, slope);
        const bare = Math.max(smoothstep(0.36, 0.56, slope), smoothstep(AL.treeline - 20, AL.treeline + 110, y + fbm2(x * 0.01, z * 0.01, 2) * 45) * 0.85);
        c.lerp(rock, bare * (1 - fo));
        c.lerp(rockHi, smoothstep(AL.treeline, AL.snowline, y) * 0.4 * (1 - fo));
        c.lerp(forestC, fo * 0.94);
        c.lerp(snowC, sn);
        alp[k * 2] = fo; alp[k * 2 + 1] = sn;
      } else {
        c.lerp(rock, smoothstep(0.16, 0.38, slope));
        c.lerp(rockHi, smoothstep(50, 100, y) * 0.55);
      }
      if (this.water !== null) {
        // wet sand at the waterline, dark sea floor below it
        c.lerp(sand, (1 - smoothstep(0.4, 2.6, y - this.water)) * 0.85);
        c.lerp(seabed, smoothstep(0, 6, this.water - y));
      }
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
      if (scrub) {
        let f = (1 - smoothstep(0.1, 0.26, slope)) * (1 - onRoad);
        if (this.water !== null) f *= smoothstep(2, 5, y - this.water);
        for (const z0 of this.flatZones) f *= smoothstep(z0.r0 * 0.9, z0.r1, zoneDist(z0, x, z));
        scrub[k * 4] = f * 255;
      }
      if (farm) {
        let f = smoothstep(0.035, 0.012, slope) * smoothstep(80, 60, y);
        if (this.water !== null) f *= smoothstep(1.5, 4, y - this.water);
        for (const z0 of this.flatZones) if (z0.town > 0.5) f *= smoothstep(z0.r0 * 0.8, z0.r1 + 30, zoneDist(z0, x, z));
        if (Math.abs(x) < PLAY_HALF + 40 && Math.abs(z) < PLAY_HALF + 40) {
          let dm = Infinity;
          for (const s of segs) { const d2 = segDist2(x, z, s[0], s[1], s[2], s[3]); if (d2 < dm) dm = d2; }
          f *= smoothstep(4, 9, Math.sqrt(dm));
        }
        farm[k] = f;
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // (four bytes a point, one used: Apple's graphics chips can't read points packed closer than that, and the driver
    // would unpack the whole land again for every square of it that's drawn)
    if (scrub) geo.setAttribute('scrub', new THREE.BufferAttribute(scrub, 4, true));
    if (farm) geo.setAttribute('farm', new THREE.BufferAttribute(farm, 1));
    if (alp) geo.setAttribute('alp', new THREE.BufferAttribute(alp, 2));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.tex.ground, normalMap: this.tex.groundN, roughness: 0.96, metalness: 0 });
    mat.normalScale.set(0.9, 0.9);
    // cliffs: steep ground takes its texture from the side instead of smearing it down the face, and shows
    // layers of rock, wavering and broken by cracks
    mat.onBeforeCompile = (sh) => {
      landLit(sh, true);
      const L = this.lightU();
      sh.uniforms.uCloudT = L.cloudT; sh.uniforms.uCloudAmt = L.cloudAmt; sh.uniforms.uWet = L.wet; sh.uniforms.uRefl = L.refl;
      sh.uniforms.uNoise = { value: noiseTexture() };
      sh.uniforms.uTurf = { value: this.tex.turf }; sh.uniforms.uRock = { value: this.tex.rock }; sh.uniforms.uRockN = { value: this.tex.rockN };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTWorld; varying vec3 vTNrm;' + (FIELDS ? '\nattribute float farm; varying float vFarm;' : '') + (AL ? '\nattribute vec2 alp; varying vec2 vAlp;' : '') + (SCRUB ? '\nattribute float scrub; varying float vScrub;' : ''))
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvTWorld = (modelMatrix * vec4(transformed, 1.0)).xyz; vTNrm = normal;' + (FIELDS ? ' vFarm = farm;' : '') + (AL ? ' vAlp = alp;' : '') + (SCRUB ? ' vScrub = scrub;' : ''));
      if (AL || SCRUB) sh.uniforms.uSunDir = L.sunDir;
      if (FIELDS) {
        const cols = FIELDS.colors.map((c) => new THREE.Color(c));
        while (cols.length < 8) cols.push(cols[cols.length % FIELDS.colors.length].clone());
        const a = (FIELDS.angle * Math.PI) / 180;
        sh.uniforms.uField = { value: cols };
        sh.uniforms.uFieldN = { value: FIELDS.colors.length };
        sh.uniforms.uFieldRot = { value: new THREE.Vector4(Math.cos(a), -Math.sin(a), Math.sin(a), Math.cos(a)) };
        sh.uniforms.uFieldSize = { value: FIELDS.size };
        sh.uniforms.uHedge = { value: new THREE.Color(FIELDS.hedge) };
      }
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vTWorld; varying vec3 vTNrm; uniform float uCloudT; uniform float uCloudAmt; uniform float uWet; uniform float uRefl;
          ${FIELDS ? '#define T_FIELDS\n varying float vFarm; uniform vec3 uField[8]; uniform float uFieldN; uniform vec4 uFieldRot; uniform float uFieldSize; uniform vec3 uHedge;' : ''}
          ${SCRUB ? '#define T_SCRUB\n varying float vScrub; uniform vec3 uSunDir;' : ''}
          ${AL ? '#define T_ALPS\n varying vec2 vAlp; uniform vec3 uSunDir;' + (LOWQ ? '' : '\n#define T_CANOPY') : ''}
          ${LOWQ ? '#define T_LOW' : ''}
          float tHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          uniform sampler2D uNoise; uniform sampler2D uTurf; uniform sampler2D uRock; uniform sampler2D uRockN;
          float tNoise(vec2 p){ vec2 i = floor(p), f = p - i; return texture2D(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0).r; }`)
        .replace('#include <map_fragment>', `
          vec3 tn = normalize(vTNrm);
          float steep = smoothstep(0.42, 0.8, 1.0 - tn.y);
          vec2 bw = abs(tn.xz); bw /= bw.x + bw.y + 1e-4;
          vec2 sideW = bw.x > bw.y ? vTWorld.zy : vTWorld.xy;
          vec2 sideUv = sideW / vec2(9.0, 5.6);
          // Only what shows is looked up: the rock on steep ground, the fine pictures near by, the big one far off.
          // (each fades out to nothing where its look-up stops, so the edges can't be seen)
          float tNear = 1.0 - smoothstep(35.0, 150.0, distance(vTWorld, cameraPosition)), tGreen = 0.0;
          vec4 topTex = vec4(1.0), sideTex = vec4(1.0);
          if (steep > 0.004) {
            vec4 k = vec4(1.0 / 9.0, 1.0 / 5.6, 1.0 / 9.0, 1.0 / 5.6);
            sideTex = vec4(0.0);
            if (bw.x > 0.02) sideTex += texture2D(uRock, vTWorld.zy * k.xy) * bw.x;
            if (bw.y > 0.02) sideTex += texture2D(uRock, vTWorld.xy * k.xy) * bw.y;
          }
          // photographs of bare earth and of grassy ground: grass where the land is green, earth where it's brown, the
          // one growing into the other's hollows. The earth at two scales, turned against each other and blended by a
          // slow noise, so it doesn't repeat in a visible grid
          float tG0 = (vColor.g - vColor.r) / max(vColor.g, 0.02) + (tNoise(vTWorld.xz * 0.31 + 21.0) - 0.5) * 0.22;
          if (tNear > 0.0 && steep < 0.996) {
            vec4 topA = texture2D(map, vMapUv * 3.0), turf = topA;
            if (tG0 > -0.2) { const mat2 q = mat2(0.94, 0.34, -0.34, 0.94) * 2.6; turf = texture2D(uTurf, q * vMapUv); }
            tGreen = smoothstep(-0.06, 0.16, tG0 + (turf.g - topA.g) * 0.22);
            #ifndef T_LOW
              float tMix = smoothstep(0.28, 0.72, tNoise(vTWorld.xz * 0.045)) * 0.6;
              if (tMix * (1.0 - tGreen) > 0.01) { const mat2 q = mat2(0.8, -0.6, 0.6, 0.8) * 1.27; topA = mix(topA, texture2D(map, q * vMapUv + 0.37), tMix); }
            #endif
            topTex = mix(topA, turf, tGreen);
          } else tGreen = smoothstep(-0.06, 0.16, tG0);
          // too far off to see any of it, it would show as a grid: at a much bigger scale the same photograph makes
          // bare patches and stony ground of the hillsides
          if (tNear < 1.0) {
            const mat2 q = mat2(0.8, 0.6, -0.6, 0.8) * 0.13; vec3 tBig = texture2D(map, q * vMapUv).rgb;
            topTex.rgb = mix(clamp(tBig * tBig * 1.7, 0.2, 1.15), topTex.rgb, tNear);
          }
          diffuseColor *= mix(topTex, sideTex, steep);
          float mac = tNoise(vTWorld.xz * 0.0061) * 0.55 + tNoise(vTWorld.xz * 0.023 + 11.0) * 0.3 + tNoise(vTWorld.xz * 0.09 + 3.0) * 0.15;
          float dry = smoothstep(0.35, 0.8, tNoise(vTWorld.xz * 0.0105 + 41.0));
          diffuseColor.rgb *= mix(vec3(0.84, 0.88, 0.86), vec3(1.1, 1.07, 0.98), mac);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.0, 0.78), dry * 0.35 * (1.0 - steep));
          #ifdef T_SCRUB
          vec3 tTo = vTWorld - cameraPosition; float tFar = length(tTo);
          float sc = vScrub * smoothstep(110.0, 280.0, tFar) * smoothstep(0.03, 0.14, -tTo.y / tFar);
          if (sc > 0.01) {
            // one to a square: a round crown standing on the ground, found by where the line of sight passes it, lit
            // by the sun on its own side, and its shadow lying away from the sun. Two squares are looked at, this
            // one and the one toward you (a crown hides the ground behind it). Far off, where they're smaller than
            // a pixel, their average
            const float W = 12.0;
            vec3 v = tTo / tFar, sunN = normalize(uSunDir);
            float pix = (fwidth(vTWorld.x) + fwidth(vTWorld.z)) / W;
            float den = smoothstep(0.4, 0.68, tNoise(vTWorld.xz * 0.0075 + 9.0)) * 0.85 + 0.07;
            vec3 g0 = diffuseColor.rgb, gc = g0;
            for (int i = 0; i < 2; i++) {
              vec2 at = vTWorld.xz - normalize(v.xz + 1e-4) * (i == 0 ? 0.0 : W * 0.62), qi = floor(at / W);
              float hA = tHash(qi), hB = tHash(qi + 31.7);
              if (hA > den) continue;
              float R = 1.5 + 1.7 * hB;
              vec3 w = vec3((qi + 0.36 + 0.28 * vec2(fract(hB * 17.0), fract(hA * 53.0))) * W, 0.0).xzy - vec3(vTWorld.x, 0.0, vTWorld.z);
              float al = clamp(dot(-w.xz, -normalize(sunN.xz + 1e-4)), 0.0, R * 2.6);
              gc *= 1.0 - 0.5 * (1.0 - smoothstep(R * 0.6, R, length(-w.xz + normalize(sunN.xz + 1e-4) * al)));
              w.y = R * 0.9;
              vec3 c = w - v * dot(w, v);
              float dd = length(c) / R;
              vec3 n = normalize(-c / R - v * sqrt(max(1.0 - dd * dd, 0.0)));
              vec3 leaf = mix(vec3(0.105, 0.17, 0.05), vec3(0.25, 0.27, 0.075), fract(hA * 91.0)) * (0.6 + 2.1 * max(dot(n, sunN), 0.0) + 0.4 * n.y);
              gc = mix(gc, leaf, 1.0 - smoothstep(0.82, 1.0, dd));
            }
            diffuseColor.rgb = mix(g0, mix(gc, mix(g0, vec3(0.15, 0.19, 0.065), den * 0.35), smoothstep(0.3, 0.9, pix)), sc);
          }
          #endif
          // the shadows of the clouds drifting over the land with the wind
          float cl = tNoise(vTWorld.xz * 0.0042 + uCloudT * vec2(0.03, 0.012)) * 0.65 + tNoise(vTWorld.xz * 0.011 + uCloudT * vec2(0.05, 0.02) + 7.0) * 0.35;
          diffuseColor.rgb *= 1.0 - smoothstep(0.5, 0.72, cl) * clamp(uCloudAmt * 1.3, 0.0, 1.0) * 0.36;
          #ifdef T_FIELDS
          if (vFarm > 0.01) {
            // farmland: plots in rows on a grid turned to the land, each its own crop, ploughed in furrows, with
            // hedgerows along some of their edges
            vec2 fp = mat2(uFieldRot.x, uFieldRot.y, uFieldRot.z, uFieldRot.w) * vTWorld.xz / vec2(uFieldSize, uFieldSize * 0.62);
            fp.x += tHash(vec2(floor(fp.y), 3.7)) * 1.7;
            vec2 cell = floor(fp), ff = fract(fp);
            float split = step(0.5, tHash(cell + 7.1));
            float sub = floor(ff.x * (1.0 + split * 2.0));
            ff.x = fract(ff.x * (1.0 + split * 2.0));
            float hh = tHash(cell + vec2(sub * 0.37, sub * 1.3));
            vec3 fc = uField[int(min(floor(hh * uFieldN), 7.0))];
            float fur = 0.9 + 0.1 * sin((ff.x + hh) * 6.2831 * (10.0 + hh * 14.0));
            float ex = min(ff.x, 1.0 - ff.x) * uFieldSize / (1.0 + split * 2.0), ez = min(ff.y, 1.0 - ff.y) * uFieldSize * 0.62;
            float hedge = (1.0 - smoothstep(1.0, 2.6, min(ex, ez))) * step(0.35, tHash(cell + 1.3));
            float lane = 1.0 - smoothstep(0.4, 1.2, ez);
            vec3 fcol = fc * fur * (0.75 + dot(topTex.rgb, vec3(0.3))) * (1.0 - lane * 0.12);
            fcol = mix(fcol, uHedge, hedge * 0.85);
            diffuseColor.rgb = mix(diffuseColor.rgb, fcol, vFarm * (1.0 - steep));
          }
          #endif
          if (steep > 0.002) {
          float wob = tNoise(vTWorld.xz * 0.02) * 6.0 + tNoise(vTWorld.xz * 0.11) * 1.5;
          float yy = vTWorld.y + wob;
          float band = tNoise(vec2(yy * 0.45, 0.5)) * 0.6 + tNoise(vec2(yy * 1.7, 3.1)) * 0.4;
          float crack = smoothstep(0.67, 0.7, tNoise(sideW * vec2(0.45, 0.07)));
          float fiss = smoothstep(0.74, 0.8, tNoise(sideW * vec2(0.9, 0.045) + 17.0));
          // ledges of harder rock every few metres: a lit lip, and a shadow under it
          float lf = fract(yy / 7.3 + tNoise(sideW * 0.03) * 0.7);
          float lip = smoothstep(0.0, 0.05, lf) * (1.0 - smoothstep(0.05, 0.14, lf));
          float under = smoothstep(0.84, 1.0, lf);
          // big patches of warmer and cooler rock, and moss where the face is a little less sheer
          float tone = tNoise(sideW * 0.011) * 0.65 + tNoise(sideW * 0.047) * 0.35;
          vec3 rockMul = mix(vec3(0.88, 0.94, 1.03), vec3(1.1, 0.99, 0.84), tone) * (0.7 + band * 0.58);
          rockMul *= (1.0 - crack * 0.3 - fiss * 0.22) * (1.0 + lip * 0.2 - under * 0.3);
          float moss = smoothstep(0.58, 0.82, tNoise(sideW * 0.085 + 5.0)) * (1.0 - smoothstep(0.55, 0.9, 1.0 - tn.y)) * steep;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * rockMul, steep);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.22, 0.11), moss * 0.5);
          }
          #ifdef T_ALPS
          #ifdef T_CANOPY
          if (vAlp.x > 0.01) {
            // the forest: spruce crowns packed shoulder to shoulder, each lit on the sun's side with dark gaps
            // between them; far off, where a crown is smaller than a pixel, it fades to its average
            vec2 q = vTWorld.xz / 4.4, qi = floor(q), qf = fract(q);
            float dm = 9.0, hc = 0.0; vec2 off = vec2(0.0);
            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
              vec2 o = vec2(float(i), float(j));
              vec2 cc = o + 0.2 + 0.6 * vec2(tHash(qi + o), tHash(qi + o + 19.7)) - qf;
              float rr = 0.45 + 0.3 * tHash(qi + o + 7.3), d = length(cc) / rr;
              if (d < dm) { dm = d; off = cc / rr; hc = tHash(qi + o + 3.1); }
            }
            float crown = 1.0 - smoothstep(0.5, 1.05, dm);
            float lit = clamp(dot(-off, normalize(uSunDir.xz + 1e-4)) * 0.95, -1.0, 1.0);
            float can = mix(0.3, (0.8 + 0.34 * lit) * (0.82 + 0.36 * hc), crown);
            can = mix(can, 0.68, smoothstep(0.3, 0.9, fwidth(q.x) + fwidth(q.y)));
            diffuseColor.rgb *= mix(1.0, can * 1.3, vAlp.x * (1.0 - steep * 0.5));
          }
          #else
          diffuseColor.rgb *= mix(1.0, 0.88, vAlp.x);
          #endif
          // snow: the vertex colour carries it; the ground texture only as a faint grain
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93 + topTex.r * 0.1), vAlp.y);
          #endif`)
        // rain: the ground darker and glossier, puddles standing in the flat places
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          float tMir = 0.0;
          if (uWet > 0.001) {
            float tWet = uWet * (1.0 - steep * 0.5);
            #ifdef T_ALPS
            tWet *= 1.0 - vAlp.y;
            #endif
            float tPud = smoothstep(0.0, 0.4, tWet) * smoothstep(0.575 - uWet * 0.04, 0.63, tNoise(vTWorld.xz * 0.12 + 5.0) * 0.72 + tNoise(vTWorld.xz * 0.47) * 0.28)
              * (1.0 - smoothstep(0.02, 0.07, 1.0 - tn.y)) * (1.0 - tGreen * 0.92); // (the water stands on bare earth, not in the grass)
            diffuseColor.rgb *= 1.0 - tWet * 0.2 - tPud * 0.35;
            roughnessFactor = mix(roughnessFactor, 0.45, tWet * 0.7);
            roughnessFactor = mix(roughnessFactor, 0.05, tPud);
            tMir = tPud;
          }`)
        // (how much of a mirror the ground is, for the puddles in post.js)
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.a = 1.0 - tMir * uRefl;')
        .replace('#include <normal_fragment_begin>', 'vec2 tNUv = vNormalMapUv * 3.0; vec3 tBump = vec3(0.5, 0.5, 1.0);\n  if (tNear > 0.0 && steep < 0.996) tBump = texture2D(normalMap, tNUv).xyz;\n  if (steep > 0.004) tBump = mix(tBump, texture2D(uRockN, sideUv).xyz, steep);\n' + THREE.ShaderChunk.normal_fragment_begin.replaceAll('vNormalMapUv', 'tNUv'))
        .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('texture2D( normalMap, vNormalMapUv ).xyz', 'tBump').replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * max(tNear * (1.0 - tGreen * 0.45), steep);').replaceAll('vNormalMapUv', 'tNUv')
          + '\n normal = normalize(mix(normal, nonPerturbedNormal, tMir * 0.94));'); // (standing water is flat)
    };
    mat.customProgramCacheKey = () => (FIELDS ? 'terrain-fields' : 'terrain-cliffs') + (AL ? (LOWQ ? '-alps-lo' : '-alps') : '') + (SCRUB ? '-scrub' : '');
    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.receiveShadow = true;
    this.scene.add(this.terrain);
    this._tileTerrain();
  }

  // The land in square tiles, so what's behind you isn't drawn, and on the huge maps far tiles with fewer triangles.
  // The tiles share the land's own points (add-ons still find and repaint them on this.terrain) and differ only in
  // which triangles they draw. A coarser tile keeps every point along its edges, so no gaps open between tiles.
  _tileTerrain() {
    const geo = this.terrain.geometry, pos = geo.attributes.position.array, S = 64, steps = PLAY_HALF >= 1000 ? [1, 2, 4] : [1], idx = [], M = N - 1;
    this.tiles = [];
    for (let tj = 0; tj < M; tj += S) for (let ti = 0; ti < M; ti += S) {
      const w = Math.min(S, M - ti), h = Math.min(S, M - tj), at = (i, j) => (tj + j) * N + ti + i, ranges = [];
      for (const st of steps) {
        const start = idx.length;
        if (st > 1 && (w % st || h % st)) { ranges.push(ranges[ranges.length - 1]); continue; }
        for (let j = 0; j < h; j += st) for (let i = 0; i < w; i += st) {
          if (st === 1) { const a = at(i, j), b = a + 1, c = a + N, d = c + 1; idx.push(a, c, b, b, c, d); continue; }
          // a fan round the middle of the block, through every point where it lies on the tile's edge
          const mid = at(i + st / 2, j + st / 2), ring = [];
          for (let k = 0; k < st; k += j === 0 ? 1 : st) ring.push(at(i + k, j));
          for (let k = 0; k < st; k += i + st === w ? 1 : st) ring.push(at(i + st, j + k));
          for (let k = 0; k < st; k += j + st === h ? 1 : st) ring.push(at(i + st - k, j + st));
          for (let k = 0; k < st; k += i === 0 ? 1 : st) ring.push(at(i, j + st - k));
          for (let k = 0; k < ring.length; k++) idx.push(mid, ring[(k + 1) % ring.length], ring[k]);
        }
        ranges.push([start, idx.length - start]);
      }
      let lo = Infinity, hi = -Infinity;
      for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) { const y = pos[at(i, j) * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; }
      const a = at(0, 0) * 3, b = at(w, h) * 3, c = new THREE.Vector3((pos[a] + pos[b]) / 2, (lo + hi) / 2, (pos[a + 2] + pos[b + 2]) / 2);
      this.tiles.push({ ranges, c, r: Math.hypot(pos[b] - pos[a], pos[b + 2] - pos[a + 2], hi - lo) / 2, lod: 0 });
    }
    const index = new THREE.BufferAttribute(new Uint32Array(idx), 1);
    for (const t of this.tiles) {
      const g = t.geo = new THREE.BufferGeometry();
      for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
      g.setIndex(index);
      g.setDrawRange(...t.ranges[0]);
      g.boundingSphere = new THREE.Sphere(t.c, t.r + 1);
      const m = new THREE.Mesh(g, this.terrain.material);
      m.receiveShadow = true; m.name = 'land';
      this.terrain.add(m);
    }
    geo.setIndex(null);
    // (the whole is only there for its points and its tiles)
    this.terrain.layers.disableAll();
  }

  _updateTiles(cam) {
    if (!this.tiles || this.tiles[0].ranges.length < 2) return;
    const near = { low: 380, medium: 550, high: 850, ultra: 1300 }[this.game.qualityName ? this.game.qualityName() : 'high'] || 850;
    const C = this.game.camera, z = C ? Math.tan((C.fov * Math.PI) / 360) / 0.6 : 1;
    for (const t of this.tiles) {
      const d = Math.max(0, t.c.distanceTo(cam) - t.r) * Math.min(1, z), lod = d < near ? 0 : d < near * 2.4 ? 1 : 2;
      if (lod !== t.lod) { t.lod = lod; t.geo.setDrawRange(...t.ranges[lod]); }
    }
  }

  // The sea. Its own shader: waves from a tiling wave map at three scales drifting with the wind, the sky and its
  // clouds mirrored by the Fresnel law (little straight down, almost all of it at a glancing angle), the sun's
  // glitter path, the hills and cliffs mirrored too (traced through a height map of the land), turquoise
  // shallows and surf along the shore, and the fog.
  _buildWater() {
    const land = this._landTexture();
    const sky = this.skyMat.uniforms;
    // (the mirrored hills traced over the land: not at LOW, nor at MEDIUM on a phone or tablet)
    const q = this.game.qualityName ? this.game.qualityName() : this.game.settings.quality, Q = q === 'low' || (this.game.isTouch && q === 'medium') ? 0 : 1;
    const P = TERRAIN.palette || {};
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        tWaves: { value: waveTexture(256, this.game.renderer) }, tLand: { value: land.tex }, landRect: { value: land.rect },
        time: { value: 0 }, sea: { value: this.water },
        sunLight: { value: new THREE.Color() }, sunPower: { value: 3 }, ambient: { value: new THREE.Color() },
        deep: { value: new THREE.Color(P.sea || 0x175a7a) }, shallow: { value: new THREE.Color(P.shallows || 0x35a8a0) },
        rock: { value: new THREE.Color(P.rock || 0x77706a) },
      },
      vertexShader: `varying vec3 vWorld;
        #include <fog_pars_vertex>
        void main(){
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D tWaves; uniform sampler2D tLand; uniform vec4 landRect;
        uniform float time; uniform float sea; uniform vec3 sunLight; uniform float sunPower; uniform vec3 ambient;
        uniform vec3 deep; uniform vec3 shallow; uniform vec3 rock;
        uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunColor;
        uniform vec3 cloudLo; uniform vec3 cloudHi; uniform sampler2D cloudMap;
        varying vec3 vWorld;
        #include <fog_pars_fragment>
        float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(hsh(i),hsh(i+vec2(1.0,0.0)),f.x), mix(hsh(i+vec2(0.0,1.0)),hsh(i+vec2(1.0,1.0)),f.x), f.y); }
        // the sky as the sky dome draws it (gradient, sun glow and clouds), without the sun's disc
        vec3 skyAt(vec3 d){
          float h = max(d.y, 0.0);
          vec3 col = mix(airTint(horizon, d), top, smoothstep(0.0, 0.6, h));
          float s = max(dot(d, sunDir), 0.0);
          col += sunColor * (pow(s, 48.0) * 0.4 + pow(s, 5.0) * 0.14);
          vec2 cm = texture2D(cloudMap, d.xz / (1.0 + h) * 0.5 + 0.5).rg;
          return mix(col, mix(cloudLo, cloudHi, cm.g), cm.r);
        }
        // r: how deep the sea bed is here (0..16 m), g: how high the land stands above the sea (0..400 m)
        vec2 landAt(vec2 xz){ return texture2D(tLand, (xz - landRect.xy) * landRect.zw).rg; }
        void main(){
          vec3 toCam = cameraPosition - vWorld;
          float dist = length(toCam);
          vec3 V = toCam / dist;
          vec2 p = vWorld.xz;
          // waves: big swells, chop and ripples drifting different ways; the fine ones fade out with distance
          float far = smoothstep(30.0, 900.0, dist);
          vec2 w1 = texture2D(tWaves, p * 0.0071 + time * vec2(0.0042, 0.0023)).xy * 2.0 - 1.0;
          vec2 w2 = texture2D(tWaves, p * 0.019 + time * vec2(-0.0081, 0.0063)).xy * 2.0 - 1.0;
          vec2 w3 = texture2D(tWaves, p * 0.113 + time * vec2(0.023, -0.028)).xy * 2.0 - 1.0;
          vec2 slope = (w1 * 0.3 + w2 * 0.24 + w3 * 0.2 * (1.0 - far)) * mix(1.0, 0.55, far);
          vec3 N = normalize(vec3(slope.x, 1.0, slope.y));
          if (!gl_FrontFacing) {
            // seen from under the surface: the sky through Snell's window overhead, rippling with the waves and
            // the sun burning in it; outside the window the surface is a mirror of the dim sea (total reflection)
            vec3 Nu = normalize(vec3(slope.x * 1.7, 1.0, slope.y * 1.7));
            vec3 Tr = refract(-V, -Nu, 1.333);
            vec3 uw = fogColor;
            vec3 ucol = uw * 0.8;
            if (dot(Tr, Tr) > 0.0001) {
              Tr = normalize(Tr);
              float Ft = 0.02 + 0.98 * pow(1.0 - max(dot(Tr, Nu), 0.0), 5.0);
              vec3 sk = skyAt(Tr) + sunColor * sunLight * sunPower * (pow(max(dot(Tr, sunDir), 0.0), 900.0) * 3.0 + pow(max(dot(Tr, sunDir), 0.0), 40.0) * 0.15);
              ucol = mix(sk, uw * 0.8, Ft);
            }
            // the surface swells catch the light in bright moving bands
            ucol += uw * smoothstep(0.25, 0.6, length(slope)) * 0.35;
            gl_FragColor = vec4(ucol, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            #include <fog_fragment>
            return;
          }
          vec2 L = landAt(p);
          float depth = L.r * 16.0;
          // Fresnel: water reflects 2% looking straight down and nearly everything at a glancing angle
          float NdV = max(dot(N, V), 0.0);
          float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
          vec3 R = reflect(-V, N);
          R.y = abs(R.y) + 0.002;
          vec3 refl = skyAt(R);
          #if WATER_Q > 0
          // the land mirrored: march the reflected ray over the height map and see how far it passes under the
          // ground (softly, so the edge of a mirrored cliff doesn't come out in steps)
          float hit = 0.0, hitT = 0.0;
          for (int i = 1; i <= 6; i++) {
            float t = float(i * i) * 9.0;
            vec3 qp = vWorld + R * t;
            float o = smoothstep(-5.0, 7.0, landAt(qp.xz).g * 400.0 - (qp.y - sea));
            if (o > hit) { hit = o; hitT = t; }
          }
          // a cliff facing back along the ray, lit by the sun if it faces it
          vec3 face = normalize(vec3(-R.x, 0.001, -R.z));
          vec3 landCol = rock * (ambient * 0.85 + sunLight * sunPower * 0.3 * max(dot(face, sunDir), 0.0));
          #ifdef USE_FOG
          landCol = mix(landCol, horizon, smoothstep(fogNear, fogFar, dist + hitT) * 0.9);
          #endif
          refl = mix(refl, landCol, hit * 0.92);
          #endif
          // the water itself: deep blue-green, turquoise over sand, lit by the sky and the sun
          float shallowK = 1.0 - smoothstep(0.4, 10.0, depth);
          vec3 body = mix(deep, shallow, shallowK * 0.85);
          body *= ambient * 0.75 + sunLight * sunPower * max(sunDir.y, 0.05) * 0.16;
          // sunlight through the crest of a wave between you and the sun
          float sss = pow(max(dot(-V, sunDir) * 0.5 + 0.5, 0.0), 6.0) * max(dot(N.xz, -sunDir.xz), 0.0);
          body += shallow * sunLight * sss * 0.35;
          vec3 col = mix(body, refl, F);
          // the sun on the water: hard glints close in, a wide glittering path far out
          vec3 H = normalize(sunDir + V);
          float NdH = max(dot(N, H), 0.0);
          float sharp = mix(2200.0, 380.0, far);
          float spec = (pow(NdH, sharp) * mix(30.0, 22.0, far) + pow(NdH, 160.0) * 0.14) * mix(0.4, 1.0, smoothstep(40.0, 260.0, dist)) + pow(NdH, 28.0) * 0.025;
          col += sunColor * sunLight * spec * sunPower * 0.32 * smoothstep(-0.02, 0.1, sunDir.y);
          // surf along the shore, breaking up and rolling in
          float edge = 1.0 - smoothstep(0.0, 2.2, depth);
          float fn = vn(p * 0.31 + vec2(time * 0.21, -time * 0.13)) * 0.6 + vn(p * 1.17 - vec2(time * 0.37, time * 0.29)) * 0.4;
          float roll = 0.5 + 0.5 * sin(depth * 5.0 - time * 1.7 + fn * 3.0);
          float foam = smoothstep(0.55, 0.85, fn * 0.7 + edge * 0.55 + roll * 0.25 * edge) * edge;
          foam = max(foam, smoothstep(0.82, 1.0, fn) * (1.0 - smoothstep(2.2, 6.0, depth)) * 0.6);
          col = mix(col, (ambient + sunLight * sunPower * 0.22 * max(sunDir.y, 0.1)) * 0.9, foam * 0.85);
          float alpha = mix(0.62, 1.0, smoothstep(0.0, 5.0, depth));
          gl_FragColor = vec4(col, max(alpha, max(F, foam)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
      defines: { WATER_Q: Q, FOG_FRAG: 1 },
      transparent: true,
      fog: true,
      side: THREE.DoubleSide,
    });
    // the sky's own colours, so the reflections follow the time of day
    for (const k of ['top', 'horizon', 'sunDir', 'sunColor', 'cloudLo', 'cloudHi', 'cloudMap']) mat.uniforms[k] = sky[k];
    const geo = new THREE.PlaneGeometry(WORLD_HALF * 2.6, WORLD_HALF * 2.6, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.waterMesh = new THREE.Mesh(geo, mat);
    this.waterMesh.position.y = this.water;
    this.waterMesh.renderOrder = 1;
    this.waterMesh.frustumCulled = false;
    this.scene.add(this.waterMesh);
    this.waterMat = mat;
    this._buildUnderwater();
  }

  // Under the sea: shafts of sunlight slanting down from the surface and specks drifting in the water around the
  // camera (both wrap around it, so there are always some near), shown only while the camera is under water
  _buildUnderwater() {
    const cam = { value: new THREE.Vector3() }, time = { value: 0 }, sea = { value: this.water };
    const n = 900, pos = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) pos[i] = (Math.random() - 0.5) * 60;
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const snow = new THREE.Points(sg, new THREE.ShaderMaterial({
      uniforms: { cam, time, sea, color: { value: new THREE.Color() }, scale: { value: 700 } },
      vertexShader: `uniform vec3 cam; uniform float time; uniform float sea; uniform float scale; varying float vA;
        void main(){
          vec3 p = position + vec3(sin(time * 0.3 + position.y) * 0.6, -time * 0.22, cos(time * 0.23 + position.x) * 0.6);
          p = cam + mod(p - cam + 30.0, 60.0) - 30.0;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = max(-mv.z, 0.1);
          vA = (1.0 - smoothstep(8.0, 28.0, length(p - cam))) * step(p.y, sea - 0.4);
          gl_PointSize = clamp(scale * 0.006 / d, 1.0, 5.0);
        }`,
      fragmentShader: `uniform vec3 color; varying float vA;
        void main(){
          float r = length(gl_PointCoord - 0.5);
          if (r > 0.5 || vA <= 0.0) discard;
          gl_FragColor = vec4(color, vA * (1.0 - r * 2.0) * 0.75);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    }));
    const m = 18, corner = new Float32Array(m * 8), seed = new Float32Array(m * 12), idx = [];
    for (let i = 0; i < m; i++) {
      const sx = (Math.random() - 0.5) * 90, sz = (Math.random() - 0.5) * 90, w = 1.5 + Math.random() * 3.5;
      [[-1, 0], [1, 0], [-1, 1], [1, 1]].forEach(([x, y], k) => { corner.set([x, y], (i * 4 + k) * 2); seed.set([sx, sz, w], (i * 4 + k) * 3); });
      idx.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(m * 12), 3));
    rg.setAttribute('corner', new THREE.BufferAttribute(corner, 2));
    rg.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
    rg.setIndex(idx);
    const rays = new THREE.Mesh(rg, new THREE.ShaderMaterial({
      uniforms: { cam, time, sea, sunDir: this.skyMat.uniforms.sunDir, color: { value: new THREE.Color() } },
      vertexShader: `uniform vec3 cam; uniform float time; uniform float sea; uniform vec3 sunDir;
        attribute vec2 corner; attribute vec3 seed; varying float vA; varying vec2 vUv;
        void main(){
          vec2 c = cam.xz + mod(seed.xy - cam.xz + 45.0, 90.0) - 45.0;
          vec3 dir = normalize(vec3(-sunDir.x * 0.4, -1.0, -sunDir.z * 0.4));
          vec3 axis = vec3(c.x, sea - 0.2, c.y) + dir * 60.0 * corner.y;
          vec3 side = normalize(cross(dir, axis - cameraPosition));
          vec3 p = axis + side * corner.x * seed.z * (1.0 + corner.y * 0.8);
          vUv = corner;
          vA = (0.55 + 0.45 * sin(time * (0.4 + seed.z * 0.12) + seed.x)) * (1.0 - smoothstep(18.0, 45.0, distance(c, cam.xz)));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `uniform vec3 color; varying float vA; varying vec2 vUv;
        void main(){
          float a = vA * (1.0 - abs(vUv.x)) * pow(1.0 - vUv.y, 1.6);
          gl_FragColor = vec4(color * a, 1.0);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    for (const o of [snow, rays]) { o.frustumCulled = false; o.visible = false; o.renderOrder = 2; this.scene.add(o); }
    this._uw = { snow, rays, cam, time, under: false, air: null, color: new THREE.Color(), near: 0, far: 0 };
  }

  // the camera under the surface: a blue-green haze closes in (darker the deeper), the sky dome goes
  _updateUnderwater(camPos) {
    const U = this._uw;
    if (!U) return;
    const fog = this.scene.fog;
    const under = !!fog && camPos.y < this.water - 0.12;
    if (under) {
      // anything else that set the air's fog (the time of day, the weather) is kept for when we come up
      if (!U.under || fog.near !== U.near || fog.far !== U.far || !fog.color.equals(U.color))
        U.air = { color: fog.color.clone(), near: fog.near, far: fog.far, bg: this.scene.background };
      const P = TERRAIN.palette || {}, wu = this.waterMat.uniforms;
      const k = clamp((this.water - camPos.y) / 45, 0, 1);
      const light = clamp(0.35 + this.sun.intensity * 0.22 * Math.max(SUN_DIR.y, 0.1) + this.hemi.intensity * 0.25, 0.15, 1.4);
      U.color.set(P.sea || 0x175a7a).lerp(wu.shallow.value, 0.3).multiplyScalar(light * (1 - k * 0.6));
      U.near = 1.5; U.far = 150 - k * 50;
      fog.color.copy(U.color); fog.near = U.near; fog.far = U.far;
      if (this.scene.background && this.scene.background.isColor) this.scene.background = U.color;
      U.cam.value.copy(camPos);
      U.time.value = performance.now() / 1000;
      U.snow.material.uniforms.color.value.copy(U.color).multiplyScalar(2.2).addScalar(0.08);
      U.snow.material.uniforms.scale.value = this.game.renderer.domElement.height;
      U.rays.material.uniforms.color.value.copy(this.sun.color).multiplyScalar(0.05 * this.sun.intensity * Math.max(SUN_DIR.y, 0) * (1 - k * 0.7));
    } else if (U.under && U.air) {
      fog.color.copy(U.air.color); fog.near = U.air.near; fog.far = U.air.far;
      this.scene.background = U.air.bg;
    }
    U.under = under;
    this.sky.visible = !under;
    U.snow.visible = U.rays.visible = under;
  }

  // A picture of the land for the sea shader: red = the sea bed's depth (0..16 m), green = the land's height
  // above the sea (0..400 m), covering the whole terrain
  _landTexture() {
    const n = 512, half = WORLD_HALF, sea = this.water, data = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) {
      const z = -half + ((j + 0.5) / n) * half * 2;
      for (let i = 0; i < n; i++) {
        const x = -half + ((i + 0.5) / n) * half * 2, h = this.heightAt(x, z), k = (j * n + i) * 4;
        data[k] = clamp(((sea - h) / 16) * 255, 0, 255);
        data[k + 1] = clamp(((h - sea) / 400) * 255, 0, 255);
        data[k + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return { tex, rect: new THREE.Vector4(-half, -half, 1 / (half * 2), 1 / (half * 2)) };
  }

  updateWater(dt) {
    const m = this.waterMat;
    if (!m) return;
    const u = m.uniforms;
    u.time.value = (u.time.value + dt) % 3600;
    u.sunLight.value.copy(this.sun.color);
    u.sunPower.value = this.sun.intensity;
    u.ambient.value.copy(this.hemi.color).multiplyScalar(this.hemi.intensity * 0.5).lerp(this.skyMat.uniforms.horizon.value, 0.35);
  }

  // ---------------------------------------------------------------- sky & light
  _buildSky() {
    const horizon = new THREE.Color(0xd2bf9f);
    this.scene.fog = linearFog(new THREE.Fog(horizon.clone(), 70, 720));
    this.scene.background = horizon.clone();
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        top: { value: new THREE.Color(0x587a9e) },
        horizon: { value: horizon },
        bottom: { value: new THREE.Color(0xa08f78) },
        sunDir: { value: SUN_DIR },
        sunColor: { value: new THREE.Color(0xffd29a) },
        cloudLo: { value: new THREE.Color(0xc8bdb3) },
        cloudHi: { value: new THREE.Color(0xffebd1) },
        cloudAmount: { value: 0.55 },
        cloudMap: { value: this._cloudTarget().texture },
        stars: { value: 0 },
        fogSun: { value: AIR.sun }, fogGlow: { value: AIR.glow }, fogCool: { value: AIR.cool },
      },
      vertexShader: `varying vec3 vDir;
        void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunColor;
        uniform vec3 cloudLo; uniform vec3 cloudHi; uniform float stars; uniform sampler2D cloudMap;
        varying vec3 vDir;${AIR_GLSL}
        float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(airTint(horizon, d), top, smoothstep(0.0, 0.6, h));
          col = mix(col, bottom, smoothstep(0.0, -0.25, h));
          float s = max(dot(d, sunDir), 0.0);
          col += sunColor * (pow(s, 1200.0) * 8.0 + pow(s, 48.0) * 0.4 + pow(s, 5.0) * 0.14);
          if (h > 0.0) {
            vec2 cm = texture2D(cloudMap, d.xz / (1.0 + h) * 0.5 + 0.5).rg;
            float c = cm.r;
            // lit on the sun's side, shaded inside, with a bright rim where the sun shines through a thin edge
            vec3 cloud = mix(cloudLo, cloudHi, cm.g) + sunColor * (pow(s, 6.0) * (1.0 - c) * 0.35);
            if (stars > 0.0) {
              vec3 cell = floor(d * 320.0);
              float r = hsh(cell.xy + vec2(cell.z * 17.13, cell.z * 3.71));
              col += vec3(0.8, 0.86, 1.0) * step(0.9972, r) * smoothstep(0.02, 0.3, h) * stars * (1.0 - c) * (0.6 + hsh(cell.yz) * 0.8);
            }
            col = mix(col, cloud, c);
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyMat = mat;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), mat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
    this._bakeEnvironment();
  }

  // The light over the land, worked out once on the graphics card whenever the sun moves, from a map of the ground's
  // height. r: how high the hills' shadow reaches here (above it you're in the sun), so a low sun lays long shadows
  // across the valleys on the ground, the trees and the rocks alike; g: how much of the sky is open here.
  _bakeLandLight() {
    const renderer = this.game.renderer;
    if (!renderer || !this.heights) return;
    const key = SUN_DIR.toArray().map((v) => v.toFixed(3)).join();
    if (key === this.landKey) return;
    this.landKey = key;
    const half = WORLD_HALF;
    if (!this.landRT) {
      const n = (this.game.qualityName ? this.game.qualityName() : 'high') === 'low' ? 384 : 768, data = new Uint16Array(n * n * 2);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[(j * n + i) * 2] = THREE.DataUtils.toHalfFloat(this.heightAt(-half + ((i + 0.5) / n) * half * 2, -half + ((j + 0.5) / n) * half * 2));
      const t = new THREE.DataTexture(data, n, n, THREE.RGFormat, THREE.HalfFloatType);
      t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
      this.landH = t;
      this.landRT = new THREE.WebGLRenderTarget(n, n, { format: THREE.RGFormat, type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
      LAND.map.value = this.landRT.texture;
      LAND.rect.value.set(-half, -half, 1 / (half * 2), 1 / (half * 2));
    }
    const mat = new THREE.ShaderMaterial({
      uniforms: { tH: { value: this.landH }, size: { value: half * 2 }, cell: { value: (half * 2) / this.landH.image.width }, sun: { value: SUN_DIR }, top: { value: this.maxHeight } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tH; uniform float size; uniform float cell; uniform vec3 sun; uniform float top; varying vec2 vP;
        void main(){
          float h = texture2D(tH, vP).r, len = max(length(sun.xz), 1e-3), rise = sun.y / len, ceil_ = -1000.0;
          vec2 dir = sun.xz / len / size;
          float t = cell * 1.6;
          for (int i = 0; i < 70; i++) {
            vec2 q = vP + dir * t;
            if (t * rise + h > top || q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) break;
            ceil_ = max(ceil_, texture2D(tH, q).r - t * rise);
            t += max(cell * 0.7, t * 0.055);
          }
          float open = 0.0;
          for (int k = 0; k < 8; k++) {
            float a = float(k) * 0.7854 + 0.3; vec2 d = vec2(cos(a), sin(a)); float s = 0.0;
            for (int i = 0; i < 6; i++) { float r = cell * 1.5 * pow(1.75, float(i)); float up = (texture2D(tH, vP + d * r / size).r - h) / r; s = max(s, up / sqrt(1.0 + up * up)); }
            open += 1.0 - s;
          }
          open /= 8.0;
          gl_FragColor = vec4(ceil_, 0.5 + 0.5 * open * open, 0.0, 1.0);
        }`,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    });
    this._drawInto(this.landRT, mat);
  }

  // one picture drawn over a whole texture
  _drawInto(target, mat) {
    const renderer = this.game.renderer, geo = new THREE.PlaneGeometry(2, 2), sc = new THREE.Scene(), was = renderer.getRenderTarget();
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; sc.add(m);
    renderer.setRenderTarget(target);
    renderer.render(sc, new THREE.Camera());
    renderer.setRenderTarget(was);
    geo.dispose(); mat.dispose();
  }

  // The clouds, drawn once into a texture when the time of day or the weather changes (r: how much cloud, g: how
  // sunlit), so the sky and the water's mirror of it only have to look them up: more detail for less work a frame.
  // The upper half of the sky is flattened onto the texture's circle.
  _cloudTarget() {
    if (this.cloudRT) return this.cloudRT;
    const q = this.game.qualityName ? this.game.qualityName() : 'high', n = q === 'low' ? 1024 : this.game.isTouch || q === 'medium' ? 1536 : 2048;
    this.cloudRT = new THREE.WebGLRenderTarget(n, n, { format: THREE.RGFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    return this.cloudRT;
  }

  _bakeClouds() {
    const renderer = this.game.renderer, u = this.skyMat.uniforms;
    if (!renderer) return;
    const key = `${u.cloudAmount.value.toFixed(3)}|${SUN_DIR.toArray().map((v) => v.toFixed(3))}`;
    if (key === this.cloudKey) return;
    this.cloudKey = key;
    const mat = new THREE.ShaderMaterial({
      uniforms: { sunDir: u.sunDir, amount: u.cloudAmount },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform vec3 sunDir; uniform float amount; varying vec2 vP;
        float hsh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(hsh(i),hsh(i+vec2(1.0,0.0)),f.x), mix(hsh(i+vec2(0.0,1.0)),hsh(i+vec2(1.0,1.0)),f.x), f.y); }
        const mat2 R = mat2(0.8, -0.6, 0.6, 0.8);
        float fbm(vec2 p, int n){ float a = 0.5, s = 0.0, t = 0.0; for (int i = 0; i < 7; i++) { if (i >= n) break; s += a * vn(p); t += a; a *= 0.5; p = R * p * 2.07 + 17.3; } return s / t; }
        // how thick the cloud is here: big heaps, their edges billowing and torn
        float thick(vec2 p, int n){
          vec2 w = vec2(fbm(p * 0.9 + 3.1, 3), fbm(p * 0.9 + 21.7, 3)) - 0.5;
          float f = fbm(p + w * 0.9, n);
          float b = 1.0 - abs(fbm(p * 3.1 + w * 2.0, max(n - 3, 2)) * 2.0 - 1.0);
          f += (b - 0.72) * 0.13;
          float lo = mix(0.64, 0.33, amount);
          return clamp((f - lo) / 0.24, 0.0, 1.0);
        }
        void main(){
          float r2 = dot(vP, vP);
          vec3 d = vec3(2.0 * vP.x, max(1.0 - r2, 0.0), 2.0 * vP.y) / (1.0 + r2);
          vec2 p = d.xz / (d.y + 0.16) * 1.9 + 40.0;
          float c = thick(p, 7);
          // toward the sun through the cloud: what lies in the way shades it
          vec2 sd = normalize(sunDir.xz + 1e-4) * (0.35 + 0.65 * length(sunDir.xz));
          float o = thick(p + sd * 0.05, 5) + thick(p + sd * 0.12, 5) + thick(p + sd * 0.24, 4);
          float lit = exp(-o * 0.62) * (1.0 - c * 0.25) + 0.12 * (1.0 - c);
          float a = smoothstep(0.0, 0.55, c) * smoothstep(0.0, 0.13, d.y) * mix(0.8, 0.97, amount);
          gl_FragColor = vec4(a, clamp(lit * 1.25, 0.0, 1.0), 0.0, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this._drawInto(this._cloudTarget(), mat);
  }

  // Image-based lighting: bake the sky into a prefiltered environment map for reflections
  _bakeEnvironment() {
    const renderer = this.game.renderer;
    if (!renderer) return;
    this._bakeClouds();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), this.skyMat));
    if (this.envTarget) this.envTarget.dispose();
    this.envTarget = pmrem.fromScene(envScene, 0.02, 0.1, 200);
    pmrem.dispose();
    this.envMap = this.envTarget.texture;
    this.scene.environment = this.envMap;
    if (this.scene.environmentIntensity === undefined || this.scene.environmentIntensity === 1) this.scene.environmentIntensity = 0.55;
  }

  // Time of day / weather. opts: { preset, ...overrides } (see ATMOSPHERE_PRESETS)
  applyAtmosphere(opts = {}) {
    this.atmosphereIn = opts;
    const p = { ...(ATMOSPHERE_PRESETS[opts.preset] || ATMOSPHERE_PRESETS.dusk), ...opts };
    // rain (see weather.js) on top of whatever sky this is
    if (this.weatherKind) rainSky(p, this.weatherKind === 2 ? 1 : 0.72);
    const e = THREE.MathUtils.degToRad(clamp(+p.sunElevation, 3, 89)), a = THREE.MathUtils.degToRad(+p.sunAzimuth);
    SUN_DIR.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)).normalize();
    const u = this.skyMat.uniforms;
    u.top.value.set(p.skyTop);
    u.horizon.value.set(p.horizon);
    u.bottom.value.set(p.ground);
    u.sunColor.value.set(p.sunColor);
    u.cloudLo.value.set(p.cloudColor);
    u.cloudHi.value.set(p.cloudLit);
    u.cloudAmount.value = clamp(+p.clouds, 0, 1);
    u.stars.value = clamp(+p.stars, 0, 2);
    this.scene.fog.color.set(p.horizon);
    // (the air is clearer than the presets and maps say: you see a good deal further; on a phone or tablet a little
    // less further, it's more to draw)
    const clear = this.game.isTouch ? 1.3 : 1.6;
    this.scene.fog.near = +p.fogNear * (clear + 0.2);
    this.scene.fog.far = Math.min(6000, Math.max(this.scene.fog.near + 10, +p.fogFar * clear));
    // see as far as the fog does (big maps push it out)
    const cam = this.game.camera;
    if (cam) { cam.far = Math.max(1500, this.scene.fog.far + 400); cam.updateProjectionMatrix(); }
    this.scene.background.set(p.horizon);
    this.sun.color.set(p.sunLight);
    this.sun.intensity = +p.sunIntensity;
    this.hemi.color.set(p.hemiSky);
    this.hemi.groundColor.set(p.hemiGround);
    this.hemi.intensity = +p.hemiIntensity;
    this.scene.environmentIntensity = +p.envIntensity;
    const L = this.lightU();
    L.cloudAmt.value = clamp(+p.clouds, 0, 1);
    L.sunCol.value.set(p.sunLight).multiplyScalar(Math.min(4, +p.sunIntensity));
    this.atmosphere = p;
    // the air: aglow toward the sun, and with a low sun cold and blue on the far side of the sky
    const low = (1 - smoothstep(0.3, 0.75, SUN_DIR.y)) * clamp((+p.sunIntensity - 1.4) / 1.6, 0, 1);
    LAND.ground.value = 1 + 0.75 * low; LAND.things.value = 1 - 0.42 * low;
    AIR.sun.set(SUN_DIR.toArray());
    AIR.cool.set([0.36 * low, 0.17 * low, -0.12 * low]);
    this._airGlow = u.sunColor.value.toArray();
    AIR.glow.set(this._airGlow);
    this._bakeLandLight();
    this._bakeEnvironment();
    return p;
  }

  setShadowQuality(size, extent) {
    const sun = this.sun;
    const sc = sun.shadow.camera;
    sc.left = -extent; sc.right = extent; sc.top = extent; sc.bottom = -extent;
    sc.updateProjectionMatrix();
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
  }

  // 0..1 how much grass grows here (none on roads, in town squares, inside buildings or on rock)
  // bare patches a few metres across, where the earth shows between the grass
  _bare(x, z) { return smoothstep(0.02, -0.26, fbm2(x * 0.075 + 7, z * 0.075, 2)); }
  grassDensity(x, z) {
    if (this._cover && this._covered(x, z) === 2) return 0;
    let d = 1 - smoothstep(0.05, 0.34, fbm2(x * 0.011 + 40, z * 0.011 - 20, 3)) * 0.9;
    d -= this._bare(x, z) * 0.95;
    if (d <= 0) return 0;
    for (const f of this.flatZones) {
      const dist = zoneDist(f, x, z);
      if (dist < f.r0 + 8) d -= (1 - smoothstep(f.r0 * 0.55, f.r0 + 8, dist)) * f.town * 1.25;
    }
    if (d <= 0) return 0;
    if (Math.abs(x) < PLAY_HALF + 40 && Math.abs(z) < PLAY_HALF + 40) d -= 1 - smoothstep(3, 7.5, this._roadDist(x, z));
    if (d <= 0 || this._nearBuilding(x, z, 1.5)) return 0;
    if (this.water !== null && this.heightAt(x, z) < this.water + 0.8) return 0;
    return clamp(d - smoothstep(0.14, 0.32, 1 - this.normalAt(x, z, _n).y), 0, 1);
  }

  _buildLights() {
    const hemi = new THREE.HemisphereLight(0xc8d4e0, 0x6b5a45, 0.8);
    this.scene.add(hemi);
    this.hemi = hemi;
    const sun = new THREE.DirectionalLight(0xffdcb0, 3.0);
    const q = this.game.settings.quality;
    sun.castShadow = q !== 'low';
    sun.shadow.mapSize.set(q === 'high' ? 2048 : 1024, q === 'high' ? 2048 : 1024);
    const sc = sun.shadow.camera;
    sc.left = -85; sc.right = 85; sc.top = 85; sc.bottom = -85; sc.near = 1; sc.far = 600;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.05;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sun = sun;
  }

  // for a material's onBeforeCompile (add-ons too): in the shadow of the hills
  landLit(sh) { landLit(sh); }

  // Light the shaders share: the time for drifting cloud shadows, how cloudy it is, the sun's way and colour (for
  // light through leaves and grass)
  lightU() {
    return this._lightU || (this._lightU = { cloudT: { value: 0 }, cloudAmt: { value: 0.4 }, wet: { value: 0 }, refl: { value: 0 }, sunDir: { value: SUN_DIR }, sunCol: { value: new THREE.Color(1, 0.9, 0.75) } });
  }

  updateSky(camPos) {
    this.sky.position.copy(camPos);
    this._updateTiles(camPos);
    this._updateUnderwater(camPos);
    const wet = !!(this._uw && this._uw.under);
    if (wet !== !!this._wetAir) { this._wetAir = wet; if (wet) AIR.glow.fill(0); else if (this._airGlow) AIR.glow.set(this._airGlow); }
    if (this.windU) this.windU.value = performance.now() / 1000;
    this.lightU().cloudT.value = performance.now() / 1000;
  }

  updateShadow(focus) {
    const snap = 1;
    const fx = Math.round(focus.x / snap) * snap, fz = Math.round(focus.z / snap) * snap;
    const fy = this.heightAt(fx, fz);
    this.sun.target.position.set(fx, fy, fz);
    this.sun.position.set(fx + SUN_DIR.x * 300, fy + SUN_DIR.y * 300, fz + SUN_DIR.z * 300);
    this.sun.target.updateMatrixWorld();
  }

  // ---------------------------------------------------------------- placement helpers
  _nearBuilding(x, z, margin) {
    for (const b of BUILDINGS) {
      const hw = (b[2] * 2.5) / 2 + margin, hd = (b[3] * 2.5) / 2 + margin;
      if (Math.abs(x - b[0]) < hw && Math.abs(z - b[1]) < hd) return true;
    }
    return false;
  }

  _roadDist(x, z) {
    let dm = Infinity;
    for (const r of ROADS) for (let i = 0; i < r.length - 1; i++) {
      const d2 = segDist2(x, z, r[i][0], r[i][1], r[i + 1][0], r[i + 1][1]);
      if (d2 < dm) dm = d2;
    }
    return Math.sqrt(dm);
  }

  _areaFree(minX, minZ, maxX, maxZ) {
    for (const b of BUILDINGS) {
      const hw = (b[2] * 2.5) / 2 + 2.5, hd = (b[3] * 2.5) / 2 + 2.5;
      if (maxX > b[0] - hw && minX < b[0] + hw && maxZ > b[1] - hd && minZ < b[1] + hd) return false;
    }
    for (const f of FLAGS) {
      if (Math.abs((minX + maxX) / 2 - f.x) < 6 && Math.abs((minZ + maxZ) / 2 - f.z) < 6) return false;
    }
    // Tank parking pads beside each HQ
    for (const q of HQS) {
      const pz = q.z + (q.z > 0 ? 4 : -4);
      for (const side of [-1, 1]) {
        const px = q.x + side * 16;
        if (maxX > px - 7 && minX < px + 7 && maxZ > pz - 8 && minZ < pz + 8) return false;
      }
    }
    this.queryBoxes(minX, -1e4, minZ, maxX, 1e4, maxZ, this._tmp);
    return this._tmp.length === 0;
  }

  // ---------------------------------------------------------------- vegetation
  _buildVegetation() {
    const rng = this.rng;
    const dummy = new THREE.Object3D();
    // MEDIUM graphics and up: trees of needle sprays and leaf clusters, barked trunks, weathered boulders. The shared
    // random stream draws exactly the same numbers either way (it places the trees and rocks, which multiplayer and
    // the collision grid depend on); the detailed look's own choices come from a stream of their own.
    const hd = this.game.qualityName ? this.game.qualityName() !== 'low' : true;
    const hrng = mulberry32(31337);
    const LOBES = [[0, 0.62, 0, 0.55], [0.42, 0.42, 0.12, 0.42], [-0.38, 0.45, -0.2, 0.44], [0.1, 0.4, -0.45, 0.4], [-0.12, 0.3, 0.42, 0.38], [0.05, 0.95, 0.05, 0.36]];
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 1, hd ? 9 : 6, 1, hd);
    trunkGeo.translate(0, 0.5, 0);
    const pineGeo = hd ? pineCardGeo() : pineCrownGeo();
    const leafGeo = hd ? leafCardGeo(LOBES) : leafCrownGeo(LOBES);
    // centred on 0 like the old round crown, and about as big
    leafGeo.translate(0, -0.55, 0);
    leafGeo.scale(1.3, 1.45, 1.3);
    const V = hd ? vegTextures() : null;
    const trunkMat = hd ? new THREE.MeshStandardMaterial({ map: V.bark, color: 0xffffff, roughness: 0.95 }) : new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 1, flatShading: true });
    trunkMat.onBeforeCompile = this.landLit;
    // the crowns sway in the wind (each tree a little out of step with its neighbours); a winter mission can lay snow
    // on them (snowU); foliage cards keep their soft outward normals on both sides
    this.windU = { value: 0 };
    this.snowU = { value: MAP.snow || 0 };
    const sway = (m, cards) => {
      m.onBeforeCompile = (shader) => {
        landLit(shader);
        shader.uniforms.uWind = this.windU;
        shader.uniforms.uSnow = this.snowU;
        const L = this.lightU();
        shader.uniforms.uSunDirW = L.sunDir; shader.uniforms.uSunCol = L.sunCol;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uWind;\nvarying float vUp;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            #ifdef USE_INSTANCING
              vec2 tp = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
              float bend = max(0.0, position.y + 0.3);
              float sw = sin(uWind * 1.25 + tp.x * 0.11 + tp.y * 0.07) * 0.05 + sin(uWind * 2.9 + tp.x * 0.43) * 0.016;
              transformed.x += sw * bend * bend;
              transformed.z += sw * 0.55 * bend * bend;
              vUp = normalize((instanceMatrix * vec4(normal, 0.0)).xyz).y;
            #else
              vUp = normal.y;
            #endif`);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uSnow;\nvarying float vUp;\nuniform vec3 uSunDirW; uniform vec3 uSunCol;')
          // the sun shining through the leaves when you look toward it
          .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * uSunCol * 0.22 * pow(max(dot(normalize(-vViewPosition), normalize((viewMatrix * vec4(uSunDirW, 0.0)).xyz)), 0.0), 5.0);\n#include <opaque_fragment>')
          .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.93), uSnow * smoothstep(0.3, 0.92, vUp) * 0.78);')
          .replace('#include <normal_fragment_begin>', cards ? '#include <normal_fragment_begin>\n  normal = normalize(vNormal);' : '#include <normal_fragment_begin>');
      };
      m.customProgramCacheKey = () => (cards ? 'crown-cards' : 'crown-wind');
      return m;
    };
    const crownMat = sway(new THREE.MeshStandardMaterial({ color: hd ? 0xffffff : 0x7d8a5c, roughness: 0.92, vertexColors: true }), false);
    const cardMat = (map) => sway(new THREE.MeshStandardMaterial({ map, color: 0xffffff, roughness: 0.86, metalness: 0, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide }), true);
    const pineMat = hd ? cardMat(V.needles) : crownMat, leafMat = hd ? cardMat(V.leaves) : crownMat;
    // their shadows have the shape of the needles and leaves, not of the cards
    const cardDepth = (map) => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.42, side: THREE.DoubleSide });

    const spots = [];
    let tries = 0;
    const areaIn = clamp((PLAY_HALF / 240) ** 2, 1, 6), areaOut = clamp((WORLD_HALF / 560) ** 2, 1, 5);
    const nIn = Math.round(360 * VEGETATION.trees * areaIn), nAll = nIn + Math.round(280 * VEGETATION.trees * areaOut);
    const wet = (y) => this.water !== null && y < this.water + 1.2;
    while (spots.length < nAll && tries < 20000 + nAll * 20) {
      tries++;
      const inside = spots.length < nIn;
      const lim = inside ? PLAY_HALF - 4 : WORLD_HALF - 60;
      const x = (rng() * 2 - 1) * lim, z = (rng() * 2 - 1) * lim;
      if (!inside && Math.max(Math.abs(x), Math.abs(z)) < PLAY_HALF + 10) continue;
      const forest = fbm2(x * 0.01 + 5, z * 0.01 - 3, 3);
      if (rng() > smoothstep(-0.15, 0.3, forest) + 0.08) continue;
      if (this.flatZones.some((f) => zoneDist(f, x, z) < f.r0 + 3)) continue;
      if (this._nearBuilding(x, z, 6)) continue;
      if (inside && this._roadDist(x, z) < 7) continue;
      const y = this.heightAt(x, z);
      if (y > 120 || wet(y)) continue;
      spots.push({ x, z, y, pine: rng() < 0.6, h: 5 + rng() * 6.5, inside });
    }
    const pines = spots.filter((s) => s.pine), leafs = spots.filter((s) => !s.pine);
    // (a map built in the game brings trees of its own: room for them too)
    const own = MAP.own ? (this.game.building ? PARTS.fir.max + PARTS.leaf.max : MAP.own.parts.filter((p) => PARTS[p[0]].tree).length) : 0;
    this.trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, spots.length + own));
    this.pineMesh = new THREE.InstancedMesh(pineGeo, pineMat, Math.max(1, pines.length + own));
    this.leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, Math.max(1, leafs.length + own));
    if (hd) { this.pineMesh.customDepthMaterial = cardDepth(V.needles); this.leafMesh.customDepthMaterial = cardDepth(V.leaves); }
    this.trunkMesh.count = this.pineMesh.count = this.leafMesh.count = 0;
    const col = new THREE.Color();
    // one more tree: s where it stands, its height and kind; r and h2 the random streams it takes its turn and colours from
    const plant = this._plant = (s, r, h2) => {
      const i = this.trunkMesh.count++;
      dummy.position.set(s.x, s.y - 0.3, s.z);
      dummy.rotation.set(0, r() * 6.28, 0);
      dummy.scale.set(1, s.h * (s.pine ? 0.35 : 0.55), 1);
      dummy.updateMatrix();
      this.trunkMesh.setMatrixAt(i, dummy.matrix);
      const t = { x: s.x, z: s.z, y: s.y, trunk: i, crown: null, crownIdx: 0, alive: true, box: null, trunkM: dummy.matrix.clone() };
      if (s.pine) {
        dummy.position.set(s.x, s.y + s.h * 0.2, s.z);
        dummy.scale.set(s.h * 0.24, s.h * 0.85, s.h * 0.24);
        dummy.updateMatrix();
        col.setHSL(0.26 + r() * 0.05, 0.28 + r() * 0.12, 0.2 + r() * 0.06);
        if (hd) col.setHSL(0.24 + h2() * 0.07, 0.22 + h2() * 0.12, 0.8 + h2() * 0.17);
        t.crown = this.pineMesh;
      } else {
        dummy.position.set(s.x, s.y + s.h * 0.62, s.z);
        dummy.scale.set(s.h * 0.3, s.h * 0.26, s.h * 0.3);
        dummy.updateMatrix();
        col.setHSL(0.2 + r() * 0.07, 0.3 + r() * 0.15, 0.24 + r() * 0.08);
        if (hd) { if (h2() < 0.08) col.setRGB(1.05, 0.86, 0.5); else col.setHSL(0.2 + h2() * 0.1, 0.25 + h2() * 0.2, 0.78 + h2() * 0.2); }
        t.crown = this.leafMesh;
      }
      t.crownIdx = t.crown.count++;
      t.crown.setMatrixAt(t.crownIdx, dummy.matrix);
      t.crown.setColorAt(t.crownIdx, col);
      t.crownM = dummy.matrix.clone();
      if (s.inside) t.box = this.addBox(s.x - 0.3, s.y - 1, s.z - 0.3, s.x + 0.3, s.y + s.h * 0.5, s.z + 0.3, { mat: 'wood', tree: this.trees.length });
      this.trees.push(t);
      return t;
    };
    for (const s of spots) plant(s, rng, hrng);
    for (const m of [this.trunkMesh, this.pineMesh, this.leafMesh]) {
      m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      this.scene.add(m);
    }
    // HIGH graphics and up (on MEDIUM, phones and tablets, the iPhone simulator lost its WebGL context with them)
    const qn = this.game.qualityName();
    if (qn === 'high' || qn === 'ultra') this._farForest(hrng, wet);

    // Bushes (no collision)
    const BUSH = [[0, 0.1, 0, 0.62], [0.45, -0.05, 0.1, 0.48], [-0.42, 0, -0.12, 0.5]];
    const bushGeo = hd ? leafCardGeo(BUSH, 0.75) : leafCrownGeo(BUSH);
    const bushCount = Math.round(520 * VEGETATION.bushes * clamp(areaIn, 1, 4));
    this.bushMesh = new THREE.InstancedMesh(bushGeo, leafMat, Math.max(1, bushCount));
    let placed = 0; tries = 0;
    while (placed < bushCount && tries < 12000 * clamp(areaIn, 1, 4)) {
      tries++;
      const x = (rng() * 2 - 1) * (PLAY_HALF + 60), z = (rng() * 2 - 1) * (PLAY_HALF + 60);
      if (this._nearBuilding(x, z, 3)) continue;
      if (this._roadDist(x, z) < 4) continue;
      if (FLAGS.some((f) => Math.hypot(x - f.x, z - f.z) < f.radius + 2)) continue;
      if (this.flatZones.some((f) => f.rect && f.rect(x, z) < 6)) continue;
      const y = this.heightAt(x, z);
      if (wet(y)) continue;
      const s = 0.6 + rng() * 1.1;
      dummy.position.set(x, y + s * 0.25, z);
      dummy.rotation.set(0, rng() * 6.28, 0);
      dummy.scale.set(s * (1 + rng() * 0.6), s * 0.65, s);
      dummy.updateMatrix();
      this.bushMesh.setMatrixAt(placed, dummy.matrix);
      if (MAP.own) (this._bushes ||= []).push({ x, z, m: dummy.matrix.clone() });
      col.setHSL(0.18 + rng() * 0.08, 0.25 + rng() * 0.15, 0.22 + rng() * 0.1);
      if (hd) col.setHSL(0.18 + hrng() * 0.1, 0.25 + hrng() * 0.2, 0.74 + hrng() * 0.2);
      this.bushMesh.setColorAt(placed, col);
      placed++;
    }
    this.bushMesh.count = placed;
    this.bushMesh.receiveShadow = true;
    this.bushMesh.frustumCulled = false;
    this.scene.add(this.bushMesh);

    // Rocks
    const rockGeo2 = hd ? rockGeoHD() : rockGeo();
    const rockMat = hd ? Object.assign(worldUVMaterial({ map: this.tex.rock, normalMap: this.tex.rockN, normalScale: 0.9, scale: 0.3, roughness: 1, color: 0xcdc6ba }), { vertexColors: true, flatShading: true }) : new THREE.MeshStandardMaterial({ color: 0x8f887c, roughness: 0.95, flatShading: true });
    const rockCount = Math.round(190 * VEGETATION.rocks * clamp(areaOut, 1, 4)), rocksIn = Math.round(140 * VEGETATION.rocks * clamp(areaIn, 1, 4));
    if (!hd) rockMat.onBeforeCompile = this.landLit;
    const ownRocks = MAP.own ? (this.game.building ? PARTS.rock.max : MAP.own.parts.filter((p) => PARTS[p[0]].rock).length) : 0;
    this.rockMesh = new THREE.InstancedMesh(rockGeo2, rockMat, Math.max(1, rockCount + ownRocks));
    this._rocks = [];
    placed = 0; tries = 0;
    this.rockMesh.count = 0;
    const rock = this._rock = (x, y, z, s, r, solid) => {
      const i = this.rockMesh.count++, sy = s * (0.5 + r() * 0.4);
      dummy.position.set(x, y + sy * 0.3, z);
      dummy.rotation.set(r() * 0.5, r() * 6.28, r() * 0.5);
      dummy.scale.set(s, sy, s * (0.8 + r() * 0.4));
      dummy.updateMatrix();
      this.rockMesh.setMatrixAt(i, dummy.matrix);
      const g = 0.38 + r() * 0.12;
      col.setRGB(g * 1.02, g, g * 0.95);
      if (hd) col.multiplyScalar(1.15);
      this.rockMesh.setColorAt(i, col);
      const k = s * 0.72, box = solid ? this.addBox(x - k, y - 1, z - k, x + k, y + sy * 1.05, z + k, { mat: 'rock' }) : null;
      if (MAP.own) this._rocks.push({ x, z, r: k, i, box, m: dummy.matrix.clone() });
    };
    while (placed < rockCount && tries < 8000 * clamp(areaOut, 1, 4)) {
      tries++;
      const inside = placed < rocksIn;
      const lim = inside ? PLAY_HALF - 5 : WORLD_HALF - 80;
      const x = (rng() * 2 - 1) * lim, z = (rng() * 2 - 1) * lim;
      if (!inside && Math.max(Math.abs(x), Math.abs(z)) < PLAY_HALF + 10) continue;
      if (this.flatZones.some((f) => zoneDist(f, x, z) < f.r0)) continue;
      if (this._nearBuilding(x, z, 5)) continue;
      if (inside && this._roadDist(x, z) < 6) continue;
      const y = this.heightAt(x, z);
      if (wet(y) && inside) continue;
      rock(x, y, z, inside ? 0.7 + rng() * 1.8 : 2 + rng() * 6, rng, inside);
      placed++;
    }
    this.rockMesh.castShadow = true;
    this.rockMesh.receiveShadow = true;
    this.rockMesh.frustumCulled = false;
    this.scene.add(this.rockMesh);
  }

  // HIGH graphics and up: forests on the hills around the battlefield, so they aren't bare. Far away and out of
  // reach, so simple (a few cones each, no trunk, no shadow, one draw call) and placed by their own random stream
  // (the battlefield's trees and the collision grid stay the same for everyone)
  _farForest(r, wet) {
    const n = Math.round(3600 * VEGETATION.trees);
    if (n < 50) return;
    // each a few crossed pictures of a fir and, seen from the air, two lying flat
    const B = vegBuilder();
    for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3, c = Math.cos(a), q = Math.sin(a); B.quad([0, 0, 0], [0, 1, 0], [c, 0, q], 1.7, 1, _n3([-q * 0.5, 1, c * 0.5]), 1.0, 1.6, 0.3); }
    for (const [y, w, a] of [[0.2, 1.15, 0.4], [0.5, 0.72, 2]]) { const c = Math.cos(a), q = Math.sin(a); B.quad([-c * w / 2, y, -q * w / 2], [c, 0.04, q], [-q, 0, c], w, w, [0, 1, 0], 1.25, 1.25); }
    const geo = B.done();
    // far away, so the cheap Lambert shading is enough
    const mat = new THREE.MeshLambertMaterial({ map: vegTextures().needles, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);'); };
    mat.customProgramCacheKey = () => 'far-forest';
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const dummy = new THREE.Object3D(), col = new THREE.Color();
    const lim = WORLD_HALF - 40, inner = PLAY_HALF + 30;
    let k = 0, tries = 0;
    while (k < n && tries < n * 30) {
      tries++;
      const x = (r() * 2 - 1) * lim, z = (r() * 2 - 1) * lim;
      if (Math.max(Math.abs(x), Math.abs(z)) < inner) continue;
      // in clumps and woods, thinning out up the slopes
      const forest = fbm2(x * 0.008 + 11, z * 0.008 - 7, 3);
      if (r() > smoothstep(-0.1, 0.35, forest) * 0.95) continue;
      const y = this.heightAt(x, z);
      if (y > 125 || wet(y) || this._nearBuilding(x, z, 8)) continue;
      const slope = Math.abs(this.heightAt(x + 3, z) - y) + Math.abs(this.heightAt(x, z + 3) - y);
      if (slope > 4.5) continue;
      const h = 7 + r() * 9;
      dummy.position.set(x, y - 0.6, z);
      dummy.rotation.set(0, r() * 6.28, 0);
      dummy.scale.set(h * 0.34, h, h * 0.34);
      dummy.updateMatrix();
      mesh.setMatrixAt(k, dummy.matrix);
      col.setHSL(0.24 + r() * 0.07, 0.22 + r() * 0.12, 0.72 + r() * 0.2);
      mesh.setColorAt(k, col);
      k++;
    }
    mesh.count = k;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false;
    this.farForest = mesh;
    this.scene.add(mesh);
  }

  destroyTree(i) {
    const t = this.trees[i];
    if (!t || !t.alive) return;
    t.alive = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    this.trunkMesh.setMatrixAt(t.trunk, zero);
    t.crown.setMatrixAt(t.crownIdx, zero);
    this.trunkMesh.instanceMatrix.needsUpdate = true;
    t.crown.instanceMatrix.needsUpdate = true;
    if (t.box) this.disableBox(t.box);
    const fx = this.game.effects;
    if (fx) {
      fx.debris(t.x, t.y + 2, t.z, 0x4a3a2c, 5, 0.35);
      for (let k = 0; k < 18; k++) {
        fx.smoke.add(t.x + (Math.random() - 0.5) * 3, t.y + 3 + Math.random() * 4, t.z + (Math.random() - 0.5) * 3,
          (Math.random() - 0.5) * 4, Math.random() * 2, (Math.random() - 0.5) * 4, 1.4 + Math.random(),
          0.5, 0.25, 0x3f5a2a, 0.9, 6, 1.5);
      }
    }
  }

  damageTrees(x, z, r) {
    for (let i = 0; i < this.trees.length; i++) {
      const t = this.trees[i];
      if (!t.alive || !t.box) continue;
      if ((t.x - x) ** 2 + (t.z - z) ** 2 < r * r) this.destroyTree(i);
    }
  }

  resetTrees() {
    for (const t of this.trees) {
      if (t.alive || t.gone) continue;
      t.alive = true;
      this.trunkMesh.setMatrixAt(t.trunk, t.trunkM);
      t.crown.setMatrixAt(t.crownIdx, t.crownM);
      if (t.box) this.enableBox(t.box);
    }
    this.trunkMesh.instanceMatrix.needsUpdate = true;
    this.pineMesh.instanceMatrix.needsUpdate = true;
    this.leafMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- props
  _prop(kind, cx, cy, cz, sx, sy, sz, color, mat, collide = true) {
    (this._propList[kind] ||= []).push({ cx, cy, cz, sx, sy, sz, color });
    if (collide) this.addBox(cx - sx / 2, cy - sy / 2, cz - sz / 2, cx + sx / 2, cy + sy / 2, cz + sz / 2, { mat });
  }

  // one of the shapes in scenery.js: standing at y, turned by yaw, s: how big (one number, or one for each way)
  _stand(kind, x, y, z, yaw, s = 1, color = 0xffffff, tip = null) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    if (tip) q.premultiply(tip);
    const v = Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s);
    (this._propList[kind] ||= []).push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, v), color });
  }
  _solid(cx, cy, cz, sx, sy, sz, mat) { this.addBox(cx - sx / 2, cy - sy / 2, cz - sz / 2, cx + sx / 2, cy + sy / 2, cz + sz / 2, { mat }); }

  _container(x, z, rot, color) {
    const y = this.heightAt(x, z) - 0.1;
    const sx = rot ? 2.44 : 6.06, sz = rot ? 6.06 : 2.44, turn = (k) => (rot ? Math.PI / 2 : 0) + (_hash(x * 10 | 0, z * 10 | 0, k) < 0.5 ? Math.PI : 0);
    this._stand('container', x, y, z, turn(1), 1, color);
    this._solid(x, y + 1.3, z, sx, 2.6, sz, 'metal');
    if (this.rng() < 0.3) {
      const c2 = [0x8a3b2a, 0x2f5d7c, 0x3f6b3a, 0xa0782d, 0x6b6f73][Math.floor(this.rng() * 5)];
      this._stand('container', x, y + 2.6, z, turn(2), 1, c2);
      this._solid(x, y + 3.9, z, sx, 2.6, sz, 'metal');
    }
  }

  // two concrete road blocks end to end
  _barrier(x, z, rot) {
    const y = this.heightAt(x, z);
    const [L, H, D] = propSize('barrier');
    for (const k of [-0.75, 0.75]) {
      const px = rot ? x : x + k, pz = rot ? z + k : z;
      this._stand('barrier', px, this.heightAt(px, pz) - 0.04, pz, (rot ? Math.PI / 2 : 0) + (k > 0 ? Math.PI : 0) + (_hash(px * 9 | 0, pz * 9 | 0, 3) - 0.5) * 0.07, [1.5 / L, 0.97 / H, 0.56 / D]);
    }
    this._solid(x, y + 0.45, z, rot ? 0.6 : 3, 0.9, rot ? 3 : 0.6, 'concrete');
  }

  _sandbags(x, z, a) {
    // Short L-shaped sandbag nest, facing outward along angle a
    const y = this.heightAt(x, z);
    const tang = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a));
    const ox = tang ? 0 : 1.6, oz = tang ? 1.6 : 0, x2 = x - ox + (tang ? -1 : 0), z2 = z - oz + (tang ? 0 : -1);
    if (this.hd) {
      this._stand('bags5', x, y - 0.03, z, tang ? Math.PI / 2 : 0);
      this._stand('bags3', x2, y - 0.03, z2, tang ? 0 : Math.PI / 2, [1.02, 0.985, 0.98]);
      this._solid(x, y + 0.45, z, tang ? 0.8 : 3.2, 0.95, tang ? 3.2 : 0.8, 'sand');
      this._solid(x2, y + 0.45, z2, tang ? 2 : 0.8, 0.95, tang ? 0.8 : 2, 'sand');
    } else {
      this._prop('sand', x, y + 0.45, z, tang ? 0.8 : 3.2, 0.95, tang ? 3.2 : 0.8, 0xffffff, 'sand');
      this._prop('sand', x2, y + 0.45, z2, tang ? 2 : 0.8, 0.95, tang ? 0.8 : 2, 0xffffff, 'sand');
    }
  }

  _crate(x, z) {
    const y = this.heightAt(x, z);
    const s = 1 + this.rng() * 0.3;
    this._prop('wood', x, y + s / 2, z, s, s, s, [0xc4ad8c, 0xb09a7c, 0xa8a084][Math.floor(this.rng() * 3)], 'wood');
    if (this.rng() < 0.4) this._prop('wood', x + 0.1, y + s * 1.5, z - 0.1, s * 0.9, s * 0.9, s * 0.9, 0xb8a488, 'wood');
  }

  // a car left under its cover, lying with the slope
  _wreck(x, z, rot) {
    const y = this.heightAt(x, z), e = 1.2;
    const up = new THREE.Vector3(this.heightAt(x - e, z) - this.heightAt(x + e, z), e * 2, this.heightAt(x, z - e) - this.heightAt(x, z + e)).normalize();
    const tip = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up), h = _hash(x * 7 | 0, z * 7 | 0, 5);
    this._stand('car', x, y - 0.03, z, (rot ? 0 : Math.PI / 2) + (h < 0.5 ? Math.PI : 0), 0.98, [0xffffff, 0xc4ccb4, 0xd6c6ae, 0xaab4c0][Math.floor(h * 97) % 4], tip);
    this._solid(x, y + 0.6, z, rot ? 1.8 : 4.3, 0.95, rot ? 4.3 : 1.8, 'metal');
    this._solid(x, y + 1.24, z, rot ? 1.45 : 2.3, 0.4, rot ? 2.3 : 1.45, 'metal');
  }

  // what soldiers leave lying about: fuel drums, old tyres, ammunition chests
  _clutter(x, z, kind) {
    const r = this.rng;
    if (kind === 'barrel') {
      const n = 1 + Math.floor(r() * 3), a0 = r() * 6.28;
      for (let k = 0; k < n; k++) {
        const px = x + (n > 1 ? Math.cos(a0 + k * 2.1) * 0.36 : 0), pz = z + (n > 1 ? Math.sin(a0 + k * 2.1) * 0.36 : 0), y = this.heightAt(px, pz);
        this._stand('barrel', px, y - 0.02, pz, r() * 6.28, 1, [0x56613f, 0x4d5a66, 0x6b5b45, 0x8a3a2a][Math.floor(r() * 4)]);
        this._solid(px, y + 0.42, pz, 0.54, 0.86, 0.54, 'metal');
      }
    } else if (kind === 'tyre') {
      const n = 1 + Math.floor(r() * 4), y = this.heightAt(x, z), flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
      // (the tyre stands on its tread, its foot at 0: laid flat, its middle comes to the front)
      for (let k = 0; k < n; k++) this._stand('tyre', x + (r() - 0.5) * 0.09, y + 0.06 + k * 0.165, z - 0.3 + (r() - 0.5) * 0.09, 0, 1, 0xffffff, flat);
      this._solid(x, y + n * 0.0825, z, 0.58, n * 0.165, 0.58, 'dirt');
    } else {
      const rot = r() < 0.5, y = this.heightAt(x, z), n = 1 + Math.floor(r() * 2), [L, H, D] = propSize('chest');
      for (let k = 0; k < n; k++) this._stand('chest', x, y - 0.02 + k * H * 0.99, z, (rot ? Math.PI / 2 : 0) + (r() - 0.5) * 0.12, 1, 0x93a06e);
      this._solid(x, y + n * H / 2 - 0.02, z, rot ? D : L, n * H, rot ? L : D, 'wood');
    }
  }

  _ruin(x, z, rot) {
    const y = this.heightAt(x, z);
    const L = 3 + this.rng() * 3, h = 1 + this.rng() * 1.4;
    this._prop('concrete', x, y + h / 2 - 0.1, z, rot ? 0.45 : L, h, rot ? L : 0.45, 0xa39a8a, 'concrete');
  }

  _placeAround(cx, cz, rMin, rMax, sx, sz, tries, fn) {
    for (let k = 0; k < tries; k++) {
      const a = this.rng() * Math.PI * 2, r = lerp(rMin, rMax, this.rng());
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const rot = this.rng() < 0.5;
      const hx = (rot ? sz : sx) / 2 + 1, hz = (rot ? sx : sz) / 2 + 1;
      if (Math.max(Math.abs(x), Math.abs(z)) > PLAY_HALF - 6) continue;
      if (!this._areaFree(x - hx, z - hz, x + hx, z + hz)) continue;
      fn(x, z, rot, a);
      return true;
    }
    return false;
  }

  _buildProps() {
    this._propList = { concrete: [], metal: [], sand: [], wood: [] };
    this.hd = this.game.qualityName() !== 'low';
    const rng = this.rng;
    const cColors = [0x8a3b2a, 0x2f5d7c, 0x3f6b3a, 0xa0782d, 0x6b6f73, 0x7b2f2f];
    if (MAP.own) { this.ownParts(MAP.own.parts); return; }
    this._mapProps();
    if (MAP.randomProps === false) { this._flushProps(); return; }
    for (const f of FLAGS) {
      const big = !!f.town;
      for (let k = 0; k < (big ? 5 : 3); k++) this._placeAround(f.x, f.z, 7, 11, 3.2, 3.2, 20, (x, z, rot, a) => this._sandbags(x, z, a));
      for (let k = 0; k < (big ? 6 : 4); k++) this._placeAround(f.x, f.z, 9, big ? 22 : 22, 3, 0.6, 20, (x, z, rot) => this._barrier(x, z, rot));
      for (let k = 0; k < (big ? 2 : 4); k++) this._placeAround(f.x, f.z, 14, big ? 22 : 32, 6.1, 2.5, 30, (x, z, rot) => this._container(x, z, rot, cColors[Math.floor(rng() * cColors.length)]));
      for (let k = 0; k < 4; k++) this._placeAround(f.x, f.z, 8, 26, 1.4, 1.4, 20, (x, z) => this._crate(x, z));
      this._placeAround(f.x, f.z, 12, 30, 4.4, 2, 20, (x, z, rot) => this._wreck(x, z, rot));
    }
    for (const q of HQS) {
      for (let k = 0; k < 5; k++) this._placeAround(q.x, q.z, 14, 28, 6.1, 2.5, 30, (x, z, rot) => this._container(x, z, rot, cColors[Math.floor(rng() * cColors.length)]));
      for (let k = 0; k < 6; k++) this._placeAround(q.x, q.z, 10, 24, 3.2, 3.2, 30, (x, z, rot, a) => this._sandbags(x, z, a));
      for (let k = 0; k < 6; k++) this._placeAround(q.x, q.z, 8, 26, 1.4, 1.4, 20, (x, z) => this._crate(x, z));
    }
    // Scattered cover across the fields
    let n = 0, tries = 0;
    while (n < 90 && tries < 3000) {
      tries++;
      const x = (rng() * 2 - 1) * (PLAY_HALF - 12), z = (rng() * 2 - 1) * (PLAY_HALF - 12);
      if (this.flatZones.some((f) => zoneDist(f, x, z) < f.r0 * 0.5)) continue;
      const kind = rng();
      const rot = rng() < 0.5;
      const road = this._roadDist(x, z);
      if (kind < 0.18 && road < 5 && road > 1.5) {
        if (!this._areaFree(x - 3, z - 3, x + 3, z + 3)) continue;
        this._wreck(x, z, rot);
      } else if (road > 6) {
        if (!this._areaFree(x - 3.5, z - 3.5, x + 3.5, z + 3.5)) continue;
        if (kind < 0.55) this._ruin(x, z, rot);
        else if (kind < 0.8) this._sandbags(x, z, rng() * 6.28);
        else this._container(x, z, rot, cColors[Math.floor(rng() * cColors.length)]);
      } else continue;
      n++;
    }
    // (their places come from a random stream of their own, so everything else stays where it was)
    const keep = this.rng;
    this.rng = mulberry32(90210 + (TERRAIN.seed | 0));
    for (const f of FLAGS) for (const k of ['barrel', 'barrel', 'tyre', 'chest', 'chest']) this._placeAround(f.x, f.z, 6, 22, 1.3, 1.3, 12, (x, z) => this._clutter(x, z, k));
    for (const q of HQS) for (const k of ['barrel', 'barrel', 'chest', 'chest', 'tyre']) this._placeAround(q.x, q.z, 7, 22, 1.3, 1.3, 12, (x, z) => this._clutter(x, z, k));
    this.rng = keep;
    this._flushProps();
  }

  // Props placed by hand in a map mod
  _mapProps() {
    for (const p of MAP_PROPS) {
      const rot = p.rot, x = p.x, z = p.z;
      switch (p.type) {
        case 'container': this._container(x, z, rot, p.color ?? 0x2f5d7c); break;
        case 'barrier': this._barrier(x, z, rot); break;
        case 'sandbags': this._sandbags(x, z, rot ? Math.PI / 2 : 0); break;
        case 'crate': this._crate(x, z); break;
        case 'wreck': this._wreck(x, z, rot); break;
        case 'ruin': this._ruin(x, z, rot); break;
        case 'block': {
          const [sx, sy, sz] = p.size || [2, 2, 2];
          const y = this.heightAt(x, z) + (p.y || 0);
          this._prop('concrete', x, y + sy / 2 - 0.05, z, rot ? sz : sx, sy, rot ? sx : sz, p.color ?? 0xa39a8a, 'concrete');
          break;
        }
      }
    }
  }

  // what a kind of prop is drawn with: its shape and material (made once)
  _propKit(kind) {
    const K = this._kits || (this._kits = {}), T = this.tex;
    if (K[kind]) return K[kind];
    const mat = {
      concrete: () => worldUVMaterial({ map: T.concrete, normalMap: T.concreteN, normalScale: 0.8, scale: 0.35 }),
      metal: () => worldUVMaterial({ map: T.metal, normalMap: T.metalN, normalScale: 0.9, scale: 0.4, roughness: 0.62, metalness: 0.35 }),
      sand: () => worldUVMaterial({ map: T.sandbag, normalMap: T.sandbagN, scale: 0.9, roughness: 1 }),
      wood: () => new THREE.MeshStandardMaterial({ color: 0xffffff, map: T.crate, normalMap: T.crateN, roughness: 0.88 }),
      brick: () => worldUVMaterial({ map: T.brick, normalMap: T.brickN, normalScale: 1, scale: 0.45 }),
      plaster: () => worldUVMaterial({ map: T.plaster, normalMap: T.plasterN, normalScale: 1, scale: 0.33 }),
    }[kind];
    if (mat) K.unit ||= new THREE.BoxGeometry(1, 1, 1);
    return (K[kind] = mat ? [K.unit, mat()] : sceneryParts(kind, T, this.hd));
  }

  // draws everything on the list, each kind in one go. ghost: a material to draw it all with instead (what you are about
  // to place, in the map builder)
  _flushProps(into = this.scene, ghost = null) {
    const m4 = new THREE.Matrix4(), col = new THREE.Color(), out = [];
    const q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (const kind of Object.keys(this._propList)) {
      const list = this._propList[kind];
      if (!list.length) continue;
      const [geo, mat] = this._propKit(kind);
      const mesh = new THREE.InstancedMesh(geo, ghost || mat, list.length);
      list.forEach((it, i) => {
        if (!it.m) m4.compose(p.set(it.cx, it.cy, it.cz), q, s.set(it.sx, it.sy, it.sz));
        mesh.setMatrixAt(i, it.m || m4);
        if (!ghost) mesh.setColorAt(i, col.set(it.color));
      });
      mesh.castShadow = mesh.receiveShadow = !ghost; mesh.frustumCulled = false;
      into.add(mesh);
      out.push(mesh);
    }
    return out;
  }

  // ---------------------------------------------------------------- maps built in the game (see mapformat.js)
  // All the parts of such a map but its houses and towers (buildings.js and towers.js put those up). While you build, the
  // map builder calls it again after every change
  ownParts(parts) {
    const T = this.trunkMesh, F = this.pineMesh, L = this.leafMesh, R = this.rockMesh;
    const O = this._own || (this._own = { boxes: [], meshes: [], trees: this.trees.length, t: T.count, f: F.count, l: L.count, rocks: this._rocks.length, r: R.count });
    if (O.boxes.length) {
      for (const b of O.boxes) { this.disableBox(b); b.gone = true; }
      this.boxes = this.boxes.filter((b) => !b.gone);
      O.boxes = [];
    }
    for (const m of O.meshes) { m.removeFromParent(); m.dispose(); }
    this.trees.length = O.trees; T.count = O.t; F.count = O.f; L.count = O.l;
    this._rocks.length = O.rocks; R.count = O.r;
    this._propList = {};
    const n = this._coverN = PLAY_HALF * 2;
    if (this._cover) this._cover.fill(0); else this._cover = new Uint8Array(n * n);
    for (const p of parts) {
      const at = this.boxes.length;
      this._ownPart(p[0], p[1], p[2], p[3], p[4], p[5]);
      for (let i = at; i < this.boxes.length; i++) { this.boxes[i].part = p; O.boxes.push(this.boxes[i]); }
    }
    this._clearWild(O);
    O.meshes = this._flushProps();
    for (const m of [T, F, L, R]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }

  // marks the ground round a part: 1 keeps the wild trees and rocks off it, 2 the grass too
  _coverRect(x, z, hx, hz, v) {
    const C = this._cover, n = this._coverN, h = PLAY_HALF;
    const x0 = Math.max(0, Math.floor(x - hx + h)), x1 = Math.min(n - 1, Math.floor(x + hx + h)), z0 = Math.max(0, Math.floor(z - hz + h)), z1 = Math.min(n - 1, Math.floor(z + hz + h));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) if (C[j * n + i] < v) C[j * n + i] = v;
  }

  _covered(x, z) {
    const i = Math.floor(x + PLAY_HALF), j = Math.floor(z + PLAY_HALF), n = this._coverN;
    return i < 0 || j < 0 || i >= n || j >= n ? 0 : this._cover[j * n + i];
  }

  // the trees, rocks and bushes that grew where something stands now go; the ones whose place is free again come back
  _clearWild(O) {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < O.trees; i++) {
      const t = this.trees[i], gone = this._covered(t.x, t.z) > 0;
      if (gone === !!t.gone) continue;
      t.gone = gone; t.alive = !gone;
      this.trunkMesh.setMatrixAt(t.trunk, gone ? zero : t.trunkM);
      t.crown.setMatrixAt(t.crownIdx, gone ? zero : t.crownM);
      if (t.box) { if (gone) this.disableBox(t.box); else this.enableBox(t.box); }
    }
    for (let i = 0; i < O.rocks; i++) {
      const k = this._rocks[i], gone = !!k.box && (this._covered(k.x, k.z) > 0 || this._covered(k.x - k.r, k.z) > 1 || this._covered(k.x + k.r, k.z) > 1 || this._covered(k.x, k.z - k.r) > 1 || this._covered(k.x, k.z + k.r) > 1);
      if (gone === !!k.gone) continue;
      k.gone = gone;
      this.rockMesh.setMatrixAt(k.i, gone ? zero : k.m);
      if (gone) this.disableBox(k.box); else this.enableBox(k.box);
    }
    (this._bushes || []).forEach((b, i) => {
      const gone = this._covered(b.x, b.z) > 0;
      if (gone === !!b.gone) return;
      b.gone = gone;
      this.bushMesh.setMatrixAt(i, gone ? zero : b.m);
      this.bushMesh.instanceMatrix.needsUpdate = true;
    });
  }

  // One part: its foot at y, turned by r quarter turns. ghost: only what it looks like, standing on level ground at 0
  _ownPart(kind, x, z, y, r, look, ghost = false) {
    const D = PARTS[kind], odd = r % 2 === 1, yaw = r * Math.PI / 2, ground = ghost ? 0 : this.heightAt(x, z);
    if (D.ground) {
      if (ghost) return;
      const seed = (k) => mulberry32((((Math.round(x * 10) * 73856093) ^ (Math.round(z * 10) * 19349663)) + k) >>> 0);
      const box = D.house ? [D.house[0] * 2.5, D.house[1] * 2.5] : D.tower;
      if (box) { const hx = (odd ? box[1] : box[0]) / 2, hz = (odd ? box[0] : box[1]) / 2; this._coverRect(x, z, hx + 3.5, hz + 3.5, 1); this._coverRect(x, z, hx + 0.8, hz + 0.8, 2); }
      else if (D.tree) { const rnd = seed(1); this._plant({ x, z, y: ground, pine: kind === 'fir', h: (6.5 + rnd() * 3) * TREE_SIZE[look], inside: true }, rnd, seed(2)); }
      else if (D.rock) this._rock(x, ground, z, ROCK_SIZE[look], seed(3), true);
      else { const c = { flag: 5, clear: 1.6 }[kind] || BASE_CLEAR; this._coverRect(x, z, c, c, 1); }
      return;
    }
    const [w, h, d] = D.size, hx = (odd ? d : w) / 2, hz = (odd ? w : d) / 2;
    if (!ghost && y < ground + 1.2) { this._coverRect(x, z, hx + 1.5, hz + 1.5, 1); this._coverRect(x, z, hx + 0.5, hz + 0.5, 2); }
    if (D.tile) {
      const [m, col, snd] = [['concrete', 0xb4ada1, 'concrete'], ['brick', 0xe2d2c2, 'plaster'], ['metal', 0x8b959b, 'metal'], ['plaster', 0xe3d6bf, 'plaster']][look];
      // where the ground falls away its foot goes down into the earth
      let foot = 0;
      if (!ghost && y < ground + 0.4) foot = clamp(y + 0.1 - Math.min(this.heightAt(x - hx, z - hz), this.heightAt(x + hx, z - hz), this.heightAt(x - hx, z + hz), this.heightAt(x + hx, z + hz)), 0, 2.5);
      const c = [1, 0, -1, 0][r], s = [0, 1, 0, -1][r];
      // a box in the part's own metres: a across, b up, c deep
      const box = (a0, b0, c0, a1, b1, c1) => {
        const ax = x + a0 * c + c0 * s, az = z - a0 * s + c0 * c, bx = x + a1 * c + c1 * s, bz = z - a1 * s + c1 * c;
        this._prop2(m, Math.min(ax, bx), y + b0, Math.min(az, bz), Math.max(ax, bx), y + b1, Math.max(az, bz), col, snd, !ghost);
      };
      // (walls overlap at their joints and corners: a hair's difference in size between the two directions and the four
      // materials keeps two faces from lying in the same place and flickering)
      const wallish = kind === 'wall' || kind === 'win' || kind === 'door' || kind === 'half';
      const u = w / 2 - (wallish && odd ? 0.02 : 0), v = d / 2 + (wallish ? (odd ? 0.02 : 0) + look * 0.006 : 0), hh = h + (wallish ? look * 0.004 + (odd ? 0.002 : 0) : 0);
      if (kind === 'win') { box(-u, -foot, -v, u, 1, v); box(-u, 2.2, -v, u, hh, v); box(-u, 1, -v, -1, 2.2, v); box(1, 1, -v, u, 2.2, v); }
      else if (kind === 'door') { box(-u, -foot, -v, -0.85, hh, v); box(0.85, -foot, -v, u, hh, v); box(-0.85, 2.4, -v, 0.85, hh, v); }
      else if (kind === 'stair') { for (let k = 0; k < 9; k++) box(-u, -foot, v - ((k + 1) * d) / 9, u, ((k + 1) * h) / 9, v - (k * d) / 9); }
      else box(-u, -foot, -v, u, hh, v);
      return;
    }
    const solid = (cy, sx, sy, sz, mat) => { if (!ghost) this._solid(x, y + cy, z, odd ? sz : sx, sy, odd ? sx : sz, mat); };
    if (kind === 'bags') {
      if (this.hd) { this._stand('bags5', x, y - 0.03, z, yaw); solid(0.45, 3.2, 0.95, 0.8, 'sand'); }
      else this._prop('sand', x, y + 0.45, z, hx * 2, 0.95, hz * 2, 0xffffff, 'sand', !ghost);
    } else if (kind === 'barrier') {
      const [BL, BH, BD] = propSize('barrier');
      for (const k of [-0.75, 0.75]) this._stand('barrier', odd ? x : x + k, y - 0.04, odd ? z + k : z, (odd ? Math.PI / 2 : 0) + (k > 0 ? Math.PI : 0), [1.5 / BL, 0.97 / BH, 0.56 / BD]);
      solid(0.45, 3, 0.9, 0.6, 'concrete');
    } else if (kind === 'crate') this._prop('wood', x, y + 0.6, z, 1.2, 1.2, 1.2, [0xc4ad8c, 0x93a06e, 0xa8a084][look], 'wood', !ghost);
    else if (kind === 'cont') {
      this._stand('container', x, y - 0.02, z, yaw, 1, [0x8a3b2a, 0x2f5d7c, 0x3f6b3a, 0xa0782d, 0x6b6f73, 0xc9c6bd][look]);
      solid(1.3, 6.06, 2.6, 2.44, 'metal');
    } else if (kind === 'car') {
      let tip = null;
      if (!ghost && Math.abs(y - ground) < 0.3) {
        const e = 1.2, up = new THREE.Vector3(this.heightAt(x - e, z) - this.heightAt(x + e, z), e * 2, this.heightAt(x, z - e) - this.heightAt(x, z + e)).normalize();
        tip = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
      }
      this._stand('car', x, y - 0.03, z, yaw + Math.PI / 2, 0.98, [0xffffff, 0xc4ccb4, 0xd6c6ae, 0xaab4c0][look], tip);
      solid(0.6, 4.3, 0.95, 1.8, 'metal'); solid(1.24, 2.3, 0.4, 1.45, 'metal');
    } else if (kind === 'barrel') { this._stand('barrel', x, y - 0.02, z, yaw, 1, [0x56613f, 0x4d5a66, 0x6b5b45, 0x8a3a2a][look]); solid(0.42, 0.54, 0.86, 0.54, 'metal'); }
    else if (kind === 'tyres') {
      const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
      for (let k = 0; k < 4; k++) this._stand('tyre', x + [0.03, -0.04, 0.02, -0.02][k], y + 0.06 + k * 0.165, z - 0.3 + [-0.02, 0.03, 0.04, -0.03][k], 0, 1, 0xffffff, flat);
      solid(0.33, 0.58, 0.66, 0.58, 'dirt');
    } else {
      const [CL, CH, CD] = propSize('chest');
      this._stand('chest', x, y - 0.02, z, yaw, 1, 0x93a06e);
      solid(CH / 2 - 0.02, CL, CH, CD, 'wood');
    }
  }

  _prop2(kind, x0, y0, z0, x1, y1, z1, color, mat, collide) {
    (this._propList[kind] ||= []).push({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, cz: (z0 + z1) / 2, sx: x1 - x0, sy: y1 - y0, sz: z1 - z0, color });
    if (collide) this.addBox(x0, y0, z0, x1, y1, z1, { mat });
  }

  // ---------------------------------------------------------------- collision grid
  _ci(v) {
    const c = Math.floor((v + GRID_HALF) / CELL);
    return c < 0 ? 0 : c >= GN ? GN - 1 : c;
  }

  addBox(minX, minY, minZ, maxX, maxY, maxZ, data = null) {
    const b = { id: this.boxes.length, minX, minY, minZ, maxX, maxY, maxZ, data, active: false, stamp: 0 };
    this.boxes.push(b);
    this.enableBox(b);
    return b;
  }

  enableBox(b) {
    if (b.active) return;
    b.active = true;
    const x0 = this._ci(b.minX), x1 = this._ci(b.maxX), z0 = this._ci(b.minZ), z1 = this._ci(b.maxZ);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      const k = cz * GN + cx;
      (this.cells[k] ||= []).push(b);
    }
  }

  disableBox(b) {
    if (!b.active) return;
    b.active = false;
    const x0 = this._ci(b.minX), x1 = this._ci(b.maxX), z0 = this._ci(b.minZ), z1 = this._ci(b.maxZ);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      const arr = this.cells[cz * GN + cx];
      if (!arr) continue;
      const i = arr.indexOf(b);
      if (i >= 0) { arr[i] = arr[arr.length - 1]; arr.pop(); }
    }
  }

  queryBoxes(minX, minY, minZ, maxX, maxY, maxZ, out) {
    out.length = 0;
    const st = ++this.stamp;
    const x0 = this._ci(minX), x1 = this._ci(maxX), z0 = this._ci(minZ), z1 = this._ci(maxZ);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      const arr = this.cells[cz * GN + cx];
      if (!arr) continue;
      for (let i = 0; i < arr.length; i++) {
        const b = arr[i];
        if (b.stamp === st) continue;
        b.stamp = st;
        if (b.maxX <= minX || b.minX >= maxX || b.maxY <= minY || b.minY >= maxY || b.maxZ <= minZ || b.minZ >= maxZ) continue;
        out.push(b);
      }
    }
    return out;
  }

  // Ray against boxes (grid DDA) and terrain. Results land in this.hit (reused object).
  raycast(ox, oy, oz, dx, dy, dz, maxT, terrain = true) {
    const hit = this.hit;
    hit.hit = false; hit.box = null; hit.terrain = false;
    let best = maxT, bestBox = null;
    const st = ++this.stamp;
    let cx = Math.floor((ox + GRID_HALF) / CELL), cz = Math.floor((oz + GRID_HALF) / CELL);
    const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const adx = Math.abs(dx), adz = Math.abs(dz);
    let tMaxX = adx < 1e-9 ? Infinity : ((cx + (dx > 0 ? 1 : 0)) * CELL - GRID_HALF - ox) / dx;
    let tMaxZ = adz < 1e-9 ? Infinity : ((cz + (dz > 0 ? 1 : 0)) * CELL - GRID_HALF - oz) / dz;
    const tDX = adx < 1e-9 ? Infinity : CELL / adx, tDZ = adz < 1e-9 ? Infinity : CELL / adz;
    for (let iter = 0; iter < 420; iter++) {
      if (cx >= 0 && cx < GN && cz >= 0 && cz < GN) {
        const arr = this.cells[cz * GN + cx];
        if (arr) {
          for (let i = 0; i < arr.length; i++) {
            const b = arr[i];
            if (b.stamp === st) continue;
            b.stamp = st;
            const t = rayAABB(ox, oy, oz, dx, dy, dz, b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ, best);
            if (t < best) { best = t; bestBox = b; }
          }
        }
      }
      const tExit = tMaxX < tMaxZ ? tMaxX : tMaxZ;
      if (best <= tExit || tExit > maxT || tExit === Infinity) break;
      if (tMaxX < tMaxZ) { cx += stepX; tMaxX += tDX; } else { cz += stepZ; tMaxZ += tDZ; }
    }
    let terrainHit = false, waterHit = false;
    hit.water = false;
    if (terrain) {
      const tt = this.raycastTerrain(ox, oy, oz, dx, dy, dz, best);
      if (tt < best) { best = tt; bestBox = null; terrainHit = true; }
      // the sea surface stops things coming from above it
      const sea = this.water;
      if (sea !== null && dy < -1e-6 && oy >= sea) {
        const tw = (sea - oy) / dy;
        if (tw < best) { best = tw; bestBox = null; terrainHit = true; waterHit = true; }
      }
    }
    if (!bestBox && !terrainHit) return hit;
    hit.hit = true;
    hit.t = best;
    hit.x = ox + dx * best; hit.y = oy + dy * best; hit.z = oz + dz * best;
    hit.box = bestBox;
    hit.terrain = terrainHit;
    if (bestBox) {
      const b = bestBox;
      let m = Math.abs(hit.x - b.minX), nx = -1, ny = 0, nz = 0, d;
      if ((d = Math.abs(hit.x - b.maxX)) < m) { m = d; nx = 1; ny = 0; nz = 0; }
      if ((d = Math.abs(hit.y - b.minY)) < m) { m = d; nx = 0; ny = -1; nz = 0; }
      if ((d = Math.abs(hit.y - b.maxY)) < m) { m = d; nx = 0; ny = 1; nz = 0; }
      if ((d = Math.abs(hit.z - b.minZ)) < m) { m = d; nx = 0; ny = 0; nz = -1; }
      if ((d = Math.abs(hit.z - b.maxZ)) < m) { m = d; nx = 0; ny = 0; nz = 1; }
      hit.nx = nx; hit.ny = ny; hit.nz = nz;
    } else if (waterHit) {
      hit.water = true;
      hit.nx = 0; hit.ny = 1; hit.nz = 0;
    } else {
      const n = this.normalAt(hit.x, hit.z, _n);
      hit.nx = n.x; hit.ny = n.y; hit.nz = n.z;
    }
    return hit;
  }

  raycastTerrain(ox, oy, oz, dx, dy, dz, maxT) {
    let h = this.heightAt(ox, oz);
    if (oy < h - 0.05) return 0;
    let t = 0, prevT = 0;
    while (t < maxT) {
      const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      h = this.heightAt(x, z);
      const gap = y - h;
      if (gap < 0) {
        let lo = prevT, hi = t;
        for (let i = 0; i < 10; i++) {
          const m = (lo + hi) * 0.5;
          if (oy + dy * m < this.heightAt(ox + dx * m, oz + dz * m)) hi = m; else lo = m;
        }
        return hi;
      }
      if (dy >= 0 && y > this.maxHeight) return Infinity;
      prevT = t;
      t += Math.max(0.35, gap * 0.6);
    }
    const x = ox + dx * maxT, z = oz + dz * maxT;
    if (oy + dy * maxT < this.heightAt(x, z)) {
      let lo = prevT, hi = maxT;
      for (let i = 0; i < 10; i++) {
        const m = (lo + hi) * 0.5;
        if (oy + dy * m < this.heightAt(ox + dx * m, oz + dz * m)) hi = m; else lo = m;
      }
      return hi;
    }
    return Infinity;
  }

  lineClear(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-4) return true;
    return !this.raycast(ax, ay, az, dx / len, dy / len, dz / len, len - 0.05, true).hit;
  }

  // Highest walkable surface at (x, z) that is not above yTop
  groundAt(x, z, yTop) {
    let g = this.heightAt(x, z);
    this.queryBoxes(x - 0.2, g - 0.5, z - 0.2, x + 0.2, yTop + 0.05, z + 0.2, this._tmp);
    for (const b of this._tmp) if (b.maxY <= yTop + 0.05 && b.maxY > g) g = b.maxY;
    return g;
  }

  isFree(x, y, z, r, h) {
    this.queryBoxes(x - r, y + 0.05, z - r, x + r, y + h, z + r, this._tmp);
    return this._tmp.length === 0;
  }

  reset() {
    this.resetTrees();
  }
}

const _n = new THREE.Vector3();
