// Makes js/abrams.js and js/t90.js: Vanguard's M1A2 Abrams and Onyx's T-90A, modelled here in code from the real tanks'
// measurements, for this game (nobody else's model in them: they belong to the game, and it may be sold).
//   node tools/tanks.mjs [abrams|t90]
// All in real metres (scaled a little at the end), the front toward -z: the hull from the ground up about its middle, the
// turret about its ring, the barrel about its trunnion. vehicles.js says how the game uses them.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Kit, V, finish, pack } from './shapes.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'js');
const MATS = ['body', 'detail', 'steel', 'track', 'rubber', 'gun', 'lamp', 'glass', 'canvas', 'olive', 'wood', 'eye', 'white', 'brass', 'black', 'scorch', 'rust'];
const PI = Math.PI, lerp = (a, b, t) => a + (b - a) * t, mix = (A, B, t) => A.map((a, i) => lerp(a, B[i], t));

// ---------------------------------------------------------------- running gear
// A track's loop round its wheels, in y, z: along the ground to the back, up round the sprocket, along the top sagging
// between its rollers, down round the idler. W: the wheels in order front to back [z, y, r], first the idler, last the
// sprocket; top: the rollers [z, y] (the height of the track there); h: half the track's thickness
function loop(W, top, h) {
  const idler = W[0], spr = W[W.length - 1], road = W.slice(1, -1), P = [];
  const arc = (c, a0, a1, n) => { for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n); P.push([c[1] + (c[2] + h) * Math.sin(a), c[0] + (c[2] + h) * Math.cos(a)]); } };
  // the angle a straight run leaves circle a and meets circle b at (both on the same side)
  const tan = (a, b) => { const dz = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dz, dy); return Math.atan2(dy, dz) - PI / 2 - Math.asin((b[2] - a[2]) / d); };
  const f = road[0], l = road[road.length - 1], t0 = tan(idler, f), t1 = tan(l, spr);
  arc(f, t0, -PI / 2, 4); arc(l, -PI / 2, t1, 4);
  const te = Math.atan2(top[top.length - 1][1] - (spr[1] + spr[2]), top[top.length - 1][0] - spr[0]);
  arc(spr, t1, PI / 2 - (te + PI) * 0 , 12);
  const T = [[spr[0], spr[1] + spr[2] + h], ...top.slice().reverse().map(([z, y]) => [z, y + h]), [idler[0], idler[1] + idler[2] + h]];
  for (let i = 0; i < T.length - 1; i++) for (let k = i ? 0 : 1; k < 4; k++) { const u = k / 4, sag = 0.022 * Math.sin(u * PI) * Math.min(1, Math.abs(T[i + 1][0] - T[i][0])); P.push([lerp(T[i][1], T[i + 1][1], u) - sag, lerp(T[i][0], T[i + 1][0], u)]); }
  arc(idler, PI / 2, 2 * PI + t0, 12);
  return P;
}
// the whole loop as one band (far off, and on the wreck). part: how much of it, for a track that has come off
function band(k, path, x, w, t, mat = 'track', close = true) {
  const n = path.length, pos = [], nor = [], tris = [];
  for (let i = 0; i < n; i++) {
    const a = path[close ? (i + n - 1) % n : Math.max(0, i - 1)], b = path[close ? (i + 1) % n : Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dy = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
    // (out from the wheels: at the bottom, down)
    const ny = -dz, nz = dy, [y, z] = path[i];
    for (const [sx, o, N] of [[-1, 1, V(0, ny, nz)], [1, 1, V(0, ny, nz)], [1, 1, V(1, 0, 0)], [1, -1, V(1, 0, 0)], [1, -1, V(0, -ny, -nz)], [-1, -1, V(0, -ny, -nz)], [-1, -1, V(-1, 0, 0)], [-1, 1, V(-1, 0, 0)]]) { pos.push(V(x + (sx * w) / 2, y + (ny * o * t) / 2, z + (nz * o * t) / 2)); nor.push(N); }
  }
  for (let i = 0; i < (close ? n : n - 1); i++) { const a = i * 8, b = ((i + 1) % n) * 8; for (const [p, q] of [[0, 1], [2, 3], [4, 5], [6, 7]]) tris.push([a + p, b + q, b + p], [a + p, a + q, b + q]); }
  k.mesh(pos, nor, tris, mat);
}
// one link: a plate with its two rubber pads and the guide horn (y in toward the wheels, z along the track)
function link(L, w, pitch, T90) {
  const k = new Kit(0), d = pitch * 0.94;
  if (T90) {
    // all steel, its bar across
    k.box([0, 0, 0], [w, 0.045, d * 0.72], 'track', { b: 0 });
    if (L === 0) k.box([0, -0.034, 0], [w, 0.028, d * 0.26], 'track', { b: 0 });
  } else for (const s of L === 0 ? [-1, 1] : [0]) k.box([s * w * 0.255, -0.006, 0], [L === 0 ? w * 0.47 : w, 0.062, d * 0.8], L === 0 ? 'rubber' : 'track', { b: 0 });
  // (the horn: between the wheels' two discs)
  if (L === 0) k.solid([V(-0.035, 0.015, -d * 0.24), V(0.035, 0.015, -d * 0.24), V(0.035, 0.015, d * 0.24), V(-0.035, 0.015, d * 0.24), V(0, 0.115, -0.018), V(0, 0.115, 0.018)], 'steel', 0);
  return k;
}
// a road wheel: two dished discs with their tyres, the horns running between them
function roadWheel(k, x, y, z, r, w, T90) {
  const L = k.L, seg = [16, 12, 8][L], t = w * 0.41, ty = r * (T90 ? 0.17 : 0.15);
  // outside in: hub cap, dish, rim, tyre
  const face = [[0.02, 0, 'steel'], [0.02, r * 0.17, 'steel'], [0, r * 0.2, 'steel'], [-0.004, r * 0.22, 'body'], [-0.03, r * 0.24], [-0.045, r * 0.42], [-0.02, r * 0.66], [-0.004, r * 0.7], [-0.004, r - ty, 'rubber']];
  const lite = [[0.015, 0, 'steel'], [0, r * 0.22, 'body'], [-0.04, r * 0.45], [-0.004, r - ty, 'rubber']];
  const prof = [...(L === 0 ? face : L === 1 ? lite : [[-0.01, 0, 'body'], [-0.004, r - ty, 'rubber']]), ...(L === 2 ? [[-0.004, r], [-w, r]] : (L === 0 ? [[-0.012, r], [-t + 0.012, r], [-t, r - ty], [-t, r * 0.5]] : [[-0.004, r], [-t, r], [-t, r - ty]]))];
  k.turn([x, y, z], 'x', prof.map(([a, q, m]) => [w / 2 + a, q, m]).reverse().map((q, i, A) => [q[0], q[1], (A[i + 1] && A[i + 1][2]) || (A.slice(i + 1).find((e) => e[2]) || [0, 0, 'body'])[2]]), seg, 'body');
  if (L < 2) k.turn([x, y, z], 'x', [[-w / 2, r * 0.4], [-w / 2, r], [-w / 2 + t, r], [-w / 2 + t, r - ty * 1.4]], seg, 'rubber');
  if (L === 0) for (let i = 0; i < 6; i++) { const a = (i / 6) * 2 * PI; k.box([x + w / 2 - 0.02, y + r * 0.31 * Math.cos(a), z + r * 0.31 * Math.sin(a)], [0.03, 0.024, 0.024], 'steel', { b: 0 }); }
}
function sprocket(k, x, y, z, r, w, teeth) {
  const L = k.L, seg = [18, 12, 8][L];
  for (const s of L === 2 ? [1] : [1, -1]) {
    const x0 = x + s * w * 0.36;
    k.turn([x0, y, z], s > 0 ? 'x' : 'x', s > 0 ? [[-0.05, r * 0.93], [0.02, r * 0.93, 'steel'], [0.02, r * 0.72, 'body'], [-0.03, r * 0.6], [-0.03, r * 0.35], [0.045, r * 0.28, 'steel'], [0.045, 0]] : [[-0.02, r * 0.5], [-0.02, r * 0.93], [0.05, r * 0.93]], seg, 'steel');
    if (L === 0 || (L === 1 && s > 0)) for (let i = 0; i < teeth; i++) { const a = (i / teeth) * 2 * PI; k.at([x0, y, z], [a, 0, 0], () => k.solid([V(-0.022, r * 0.86, -0.05), V(0.022, r * 0.86, -0.05), V(0.022, r * 0.86, 0.05), V(-0.022, r * 0.86, 0.05), V(-0.018, r * 1.13, -0.016), V(0.018, r * 1.13, -0.016), V(0.018, r * 1.13, 0.016), V(-0.018, r * 1.13, 0.016)], 'steel', 0)); }
  }
  k.rod([x, y, z], 'x', r * 0.62, w * 0.7, L === 0 ? 14 : 8, 'track');
}

// ---------------------------------------------------------------- small things both tanks carry
// a machine gun along -z about its mount: M2 .50 cal, M240 or NSVT
function machineGun(k, kind) {
  const L = k.L, big = kind !== 'm240', s = big ? 1 : 0.78;
  k.box([0, 0, 0.12 * s], [0.085 * s, 0.13 * s, 0.62 * s], 'gun', { b: 0.008 });
  k.rod([0, 0.015, -0.62 * s], '-z', 0.032 * s, 0.86 * s, [10, 6, 4][L], 'gun', 0.027 * s);
  if (L === 2) return;
  k.rod([0, 0.015, -1.1 * s], '-z', 0.02 * s, 0.62 * s, L ? 5 : 8, 'gun');
  if (kind === 'nsvt') k.turn([0, 0.015, -1.42], '-z', [[0, 0.02], [0.02, 0.042], [0.2, 0.05], [0.2, 0.025]], L ? 6 : 10, 'gun');
  else k.rod([0, 0.015, -1.42 * s], '-z', 0.031 * s, 0.1, L ? 5 : 8, 'gun');
  // the feed and its can, the grips
  k.box([(kind === 'nsvt' ? 1 : -1) * 0.17 * s, -0.03 * s, 0.0], [0.17 * s, 0.24 * s, 0.32 * s], 'olive', { b: 0.008 });
  if (L === 0) {
    k.box([-0.06 * s, 0.05 * s, 0.0], [0.08 * s, 0.02, 0.1 * s], 'brass');
    k.tube([[-0.07, 0.03, 0.44 * s], [-0.07, 0.03, 0.55 * s], [0.07, 0.03, 0.55 * s], [0.07, 0.03, 0.44 * s]], 0.012, 5, 'gun');
    k.box([0, 0.085 * s, 0.05], [0.05 * s, 0.03, 0.4 * s], 'gun'); k.box([0, 0.09 * s, -0.45 * s], [0.012, 0.05, 0.02], 'gun');
    for (let i = 0; i < 4; i++) k.rod([0, 0.015, (-0.32 - i * 0.08) * s], '-z', 0.037 * s, 0.03, 10, 'gun');
  }
}
// a hatch: its ring, the lid with its lip, the hinge, periscopes round it
function hatch(k, p, r, n, a0, a1, o = {}) {
  const L = k.L, seg = [22, 14, 8][L];
  k.at(p, () => {
    k.turn([0, 0, 0], 'y', [[0, r * 1.16], [(o.h || 0.07), r * 1.08], [(o.h || 0.07), r]], seg, 'body', { soft: 2 });
    k.turn([0, (o.h || 0.07) - 0.012, 0], 'y', [[0, r * 0.99], [0.035, r * 0.95], [0.05, r * 0.8], [0.05, 0]], seg, 'body');
    if (L === 2) return;
    k.box([0, (o.h || 0.07) + 0.02, r * 0.98], [r * 0.7, 0.05, 0.09], 'detail');
    if (L === 0) k.tube([[-0.1, (o.h || 0.07) + 0.035, 0], [-0.1, (o.h || 0.07) + 0.085, 0], [0.1, (o.h || 0.07) + 0.085, 0], [0.1, (o.h || 0.07) + 0.035, 0]], 0.009, 5, 'steel');
    for (let i = 0; i < n; i++) { const a = lerp(a0, a1, n > 1 ? i / (n - 1) : 0.5); k.at([Math.sin(a) * r * 1.15, 0.045 + (o.h || 0.07) * 0.5, -Math.cos(a) * r * 1.15], [0, -a, 0], () => { k.box([0, 0, 0.02], [0.17, 0.1, 0.1], 'body', { b: 0.01, top: [0.9, 0.75] }); k.box([0, 0.01, -0.03], [0.13, 0.055, 0.02], 'glass', { b: 0 }); }); }
  });
}
// an aerial on its spring base
function aerial(k, p, h, lean = 0.12) {
  if (k.L === 2) return;
  k.turn(p, 'y', [[0, 0.05], [0.06, 0.05], [0.07, 0.028], [0.2, 0.024], [0.2, 0]], k.L ? 6 : 10, 'gun');
  k.tube([[p[0], p[1] + 0.18, p[2]], [p[0], p[1] + h * 0.6, p[2] + lean * 0.3], [p[0], p[1] + h, p[2] + lean]], 0.011, k.L ? 3 : 5, 'gun', 0.004);
}
// a rolled tarpaulin or bedroll with its two straps
function roll(k, p, axis, r, l, mat = 'canvas') {
  const L = k.L, s = [12, 8, 6][L];
  k.turn(p, axis, [[-l / 2, 0], [-l / 2 + 0.01, r * 0.75], [-l / 2 + 0.05, r], [l / 2 - 0.05, r], [l / 2 - 0.01, r * 0.75], [l / 2, 0]], s, mat, { soft: 0.5 });
  if (L === 0) for (const q of [-0.28, 0.28]) k.turn(p, axis, [[q * l - 0.02, r], [q * l - 0.02, r + 0.008], [q * l + 0.02, r + 0.008], [q * l + 0.02, r]], s, 'gun');
}
// a kit bag, soft at its corners
const bag = (k, p, s, mat = 'canvas', r) => k.box(p, s, mat, { b: Math.min(...s) * (k.L ? 0.2 : 0.24), top: [0.92, 0.9], r });
// slats of a grille over a dark hole: n of them across z (dir 'z') or up y ('y')
function grille(k, p, w, d, n, mat = 'detail') {
  const [x, y, z] = p, L = k.L;
  k.box([x, y - 0.012, z], [w, 0.03, d], 'black', { b: 0 });
  if (L === 2) return;
  for (const s of [-1, 1]) { k.box([x + (s * w) / 2, y, z], [0.035, 0.05, d + 0.035], mat, { b: 0.006 }); k.box([x, y, z + (s * d) / 2], [w, 0.05, 0.035], mat, { b: 0.006 }); }
  const m = L ? Math.ceil(n * 0.6) : n;
  for (let i = 0; i < m; i++) k.box([x, y - 0.002, z - d / 2 + ((i + 0.5) * d) / m], [w, 0.014, (d / m) * 0.55], mat, { b: 0, r: [0.45, 0, 0] });
}
const tow = (k, pts, r = 0.018) => k.L < 2 && k.tube(pts, r, k.L ? 4 : 6, 'steel');
const handle = (k, a, b, up = 0.05) => k.L === 0 && k.tube([a, [a[0], a[1] + up, a[2]], [b[0], b[1] + up, b[2]], b], 0.009, 5, 'steel');

// ================================================================ M1A2 Abrams
const M1 = {
  S: 0.93, ring: [0, 1.47, -0.42], trunnion: [0, 0.42, -1.62], muzzle: 3.78,
  // [z, y, r]: idler, road wheels, sprocket
  wheels: [[-3.4, 0.72, 0.3], [-2.55, 0.378, 0.318], [-1.72, 0.378, 0.318], [-0.89, 0.378, 0.318], [-0.06, 0.378, 0.318], [0.77, 0.378, 0.318], [1.6, 0.378, 0.318], [2.43, 0.378, 0.318], [3.22, 0.76, 0.29]],
  top: [[-1.9, 1.0], [0.6, 0.99], [2.2, 1.0]], tx: 1.41, tw: 0.62, th: 0.055,
};
function abramsHull(L, o = {}) {
  const k = new Kit(L);
  // the tub between the tracks, the wide upper hull over them
  k.side([[-3.86, 1.0], [-3.2, 0.47], [3.05, 0.47], [3.72, 0.72], [3.72, 1.14], [-3.2, 1.14]], -1.07, 1.07, 'body', 0.02);
  k.side([[-3.88, 1.02], [-3.86, 1.085], [-2.12, 1.315], [-1.72, 1.42], [1.3, 1.42], [1.62, 1.5], [3.62, 1.5], [3.78, 1.44], [3.78, 1.12], [-3.0, 1.12]], -1.74, 1.74, 'body', 0.02);
  k.sides((s) => {
    // front fenders with their rubber flaps, the mudguards behind
    k.solid([V(1.05, 1.085, -3.84), V(1.86, 1.085, -3.84), V(1.86, 1.19, -3.02), V(1.05, 1.19, -3.02), V(1.05, 1.05, -3.84), V(1.86, 1.05, -3.84), V(1.86, 1.13, -3.02), V(1.05, 1.13, -3.02)], 'body', 0.008);
    k.box([1.46, 0.95, -3.86], [0.76, 0.26, 0.025], 'rubber', { b: 0, r: [-0.12, 0, 0] });
    k.box([1.46, 0.93, 3.77], [0.72, 0.34, 0.025], 'rubber', { b: 0, r: [0.08, 0, 0] });
    // side skirts: seven armoured panels, the front ones thicker, the last cut away over the sprocket
    const e = [-3.62, -2.72, -1.78, -0.84, 0.1, 1.04, 1.98, 3.02];
    for (let i = 0; i < 7; i++) {
      if (o.lost && o.lost.includes(s * (i + 1))) continue;
      const t = i < 3 ? 0.075 : 0.045, z0 = e[i] + 0.008, z1 = e[i + 1] - 0.008, y1 = i === 0 ? 1.13 : 1.3, y0 = 0.6;
      const out = i === 0 ? [[z0, 0.86], [z0 + 0.3, y0], [z1, y0], [z1, 1.24], [z0, y1]] : i === 6 ? [[z0, y0], [z0 + 0.42, y0], [z1, 0.98], [z1, 1.3], [z0, 1.3]] : [[z0, y0], [z1, y0], [z1, i === 1 ? 1.3 : 1.3], [z0, i === 1 ? 1.24 : 1.3]];
      k.side(out, 1.775, 1.775 + t, 'body', 0.012);
      if (L === 0) { for (const y of [0.72, 1.14]) for (const z of [z0 + 0.13, z1 - 0.13]) if (!(i === 0 && z < -3.4) && !(i === 6 && y < 1 && z > 2.6)) k.rod([1.775 + t + 0.004, y, z], 'x', 0.026, 0.022, 7, 'detail'); k.box([1.775 + t + 0.008, 1.0, (z0 + z1) / 2], [0.022, 0.03, 0.2], 'detail'); }
    }
    // (their top edge, folded over the sponson)
    k.box([1.755, 1.31, 0.62], [0.13, 0.03, 4.7], 'body', { b: 0.008 });
    if (L < 2) {
      // headlights behind their guards, tow eyes, the lifting eyes at the corners
      k.at([0.98, 1.185, -3.3], () => {
        k.box([0, 0.05, 0.05], [0.3, 0.13, 0.12], 'body', { b: 0.02 });
        for (const x of [-0.075, 0.075]) k.turn([x, 0.05, -0.02], '-z', [[0, 0.05], [0.03, 0.05, 'glass'], [0.03, 0]], L ? 7 : 12, 'gun');
        if (L === 0) { k.tube([[-0.17, -0.03, -0.06], [-0.17, 0.14, -0.05], [0.17, 0.14, -0.05], [0.17, -0.03, -0.06]], 0.011, 5, 'steel'); k.tube([[0, 0.14, -0.05], [0, -0.03, -0.09]], 0.009, 4, 'steel'); }
      });
      k.box([0.72, 0.84, -3.76], [0.08, 0.2, 0.18], 'detail', { b: 0.02 });
      if (L === 0) { k.turn([0.72, 0.84, -3.9], 'x', [[-0.03, 0.035], [-0.03, 0.08], [0.03, 0.08], [0.03, 0.035], [-0.03, 0.035]], 12, 'steel'); k.rod([1.3, 1.31, -1.95], 'y', 0.075, 0.03, 12, 'detail'); k.rod([1.42, 1.435, -1.3], 'y', 0.1, 0.03, 14, 'detail'); }
      k.box([1.55, 1.47, 3.4], [0.05, 0.12, 0.16], 'steel', { b: 0.012 });
    }
    // tail lights
    k.box([1.5, 1.36, 3.8], [0.2, 0.09, 0.05], 'gun', { b: 0.01 }); if (L < 2) { k.box([1.46, 1.36, 3.83], [0.06, 0.05, 0.02], 'lamp', { b: 0 }); k.box([1.55, 1.36, 3.83], [0.05, 0.05, 0.02], 'glass', { b: 0 }); }
    // tow cable along the engine deck's edge
    tow(k, [[1.5, 1.52, 1.75], [1.56, 1.52, 2.2], [1.56, 1.52, 3.1], [1.48, 1.52, 3.3]]);
  });
  // the driver's hatch with its three periscopes, the splash strip in front of the turret
  k.at([0, 1.37, -1.93], [-0.25, 0, 0], () => {
    k.solid([V(-0.42, -0.06, -0.3), V(0.42, -0.06, -0.3), V(0.5, -0.06, 0.28), V(-0.5, -0.06, 0.28), V(-0.3, 0.05, -0.2), V(0.3, 0.05, -0.2), V(0.38, 0.05, 0.24), V(-0.38, 0.05, 0.24)], 'body', 0.016);
    if (L < 2) for (const a of [-0.55, 0, 0.55]) k.at([Math.sin(a) * 0.38, 0.0, -0.3 + (1 - Math.cos(a)) * 0.3], [0, -a, 0], () => { k.box([0, 0.03, 0], [0.2, 0.09, 0.08], 'body', { b: 0.01 }); k.box([0, 0.035, -0.035], [0.16, 0.05, 0.02], 'glass', { b: 0 }); });
  });
  if (L < 2) {
    // the engine deck: plates with gaps between them, the intake grilles, fuel caps
    for (const [x, w] of [[-1.16, 1.0], [0, 1.24], [1.16, 1.0]]) { k.box([x, 1.507, 2.08], [w, 0.026, 0.82], 'body', { b: 0.008 }); k.box([x, 1.507, 3.12], [w, 0.026, 0.86], 'body', { b: 0.008 }); if (L === 0) handle(k, [x - 0.12, 1.52, 2.4], [x + 0.12, 1.52, 2.4], 0.035); }
    grille(k, [-0.34, 1.53, 3.12], 0.44, 0.62, 9); grille(k, [0.34, 1.53, 3.12], 0.44, 0.62, 9);
    if (L === 0) { k.rod([-1.3, 1.53, 1.92], 'y', 0.09, 0.03, 14, 'detail'); k.rod([1.3, 1.53, 1.92], 'y', 0.09, 0.03, 14, 'detail'); for (const x of [-1.6, -0.6, 0.6, 1.6]) for (const z of [1.72, 2.44, 2.74, 3.5]) k.rod([x, 1.523, z], 'y', 0.018, 0.014, 6, 'steel'); }
  }
  // the back: the big exhaust grille between two smaller ones, tow pintle, hooks
  k.box([0, 1.13, 3.76], [2.3, 0.5, 0.1], 'black', { b: 0 });
  const slats = [9, 6, 3][L];
  for (const [x, w] of [[-0.8, 0.56], [0, 0.94], [0.8, 0.56]]) {
    for (let i = 0; i < slats; i++) k.box([x, 0.92 + ((i + 0.5) * 0.44) / slats, 3.82], [w, (0.44 / slats) * 0.55, 0.05], 'detail', { b: 0, r: [0.5, 0, 0] });
    if (L < 2) for (const s of [-1, 1]) k.box([x + (s * w) / 2, 1.13, 3.82], [0.04, 0.5, 0.07], 'body', { b: 0.008 });
  }
  if (L < 2) { for (const y of [0.88, 1.39]) k.box([0, y, 3.82], [2.4, 0.05, 0.08], 'body', { b: 0.01 }); k.box([0, 0.74, 3.76], [0.26, 0.2, 0.16], 'steel', { b: 0.02 }); k.rod([0, 0.7, 3.9], 'y', 0.05, 0.22, 8, 'steel'); }
  k.sides(() => { if (L < 2) { k.box([0.72, 0.8, 3.74], [0.09, 0.18, 0.2], 'steel', { b: 0.02 }); k.box([1.05, 1.62, 3.72], [0.5, 0.06, 0.05], 'detail', { b: 0.01 }); } });
  return k;
}
function abramsTurret(L) {
  const k = new Kit(L);
  k.rod([0, -0.02, 0.05], 'y', 1.12, 0.16, [28, 18, 10][L], 'detail');
  // the body behind, the two cheeks either side of the gun
  const y0 = 0.07, roof = 0.9;
  k.solid([V(-1.64, y0, -1.02), V(1.64, y0, -1.02), V(1.66, y0, 0.9), V(1.5, y0 + 0.1, 2.3), V(-1.5, y0 + 0.1, 2.3), V(-1.66, y0, 0.9),
    V(-1.44, 0.77, -0.98), V(1.44, 0.77, -0.98), V(1.2, roof, -0.42), V(-1.2, roof, -0.42), V(1.44, 0.86, 0.4), V(-1.44, 0.86, 0.4), V(1.36, 0.86, 2.3), V(-1.36, 0.86, 2.3), V(0.9, roof, 1.0), V(-0.9, roof, 1.0)], 'body', 0.02);
  k.sides(() => {
    k.solid([V(0.46, y0, -2.12), V(0.62, y0, -2.16), V(1.64, y0, -1.04), V(1.64, y0, -0.98), V(0.46, y0, -0.98), V(0.46, 0.66, -1.96), V(0.6, 0.66, -2.0), V(1.44, 0.77, -0.98), V(0.46, 0.79, -0.98)], 'body', 0.024);
    if (L < 2) {
      // a seam round the cheek's armour pack, the heat panels on the flanks
      k.solid([V(0.7, 0.13, -2.075), V(1.6, 0.13, -1.1), V(1.44, 0.7, -1.06), V(0.72, 0.62, -1.9), V(0.7, 0.13, -2.04), V(1.6, 0.13, -1.04), V(1.42, 0.7, -1.02), V(0.72, 0.62, -1.86)].map((p) => p.add(V(0.012, 0, -0.012))), 'body', 0.016);
      for (const [z, w] of [[-0.55, 0.62], [0.2, 0.62]]) k.at([1.585, 0.42, z], [0, 0, 0.27], () => { k.box([0, 0, 0], [0.035, 0.46, w], 'body', { b: 0.012 }); if (L === 0) for (let i = 0; i < 6; i++) k.box([0.022, -0.17 + i * 0.068, 0], [0.012, 0.035, w - 0.08], 'detail', { b: 0 }); });
      // smoke grenade launchers: six short tubes fanned forward
      k.at([1.63, 0.36, -0.98], [0, -0.75, 0], () => {
        k.box([0.02, 0, 0], [0.13, 0.27, 0.12], 'body', { b: 0.012 });
        for (let i = 0; i < 6; i++) k.turn([0.03 + (i % 2) * 0.075 - 0.02, 0.075 - ((i / 2) | 0) * 0.08, -0.05], '-z', [[0, 0.034], [0.12, 0.034, 'black'], [0.1, 0]], L ? 6 : 10, 'gun');
      });
    }
    // the stowage baskets along the flanks: boxes, bags and a rolled tarpaulin behind the rails
    k.at([1.62, 0.44, 1.35], () => {
      k.box([0.05, -0.05, 0.2], [0.26, 0.42, 0.86], 'body', { b: 0.018 });
      if (L < 2) { k.box([0.05, 0.17, 0.2], [0.28, 0.03, 0.88], 'body', { b: 0.008 }); k.box([0.19, -0.02, 0.2], [0.02, 0.06, 0.1], 'steel'); }
      bag(k, [0.05, -0.08, -0.52], [0.24, 0.36, 0.46]); if (L < 2) roll(k, [0.03, 0.27, 0.0], 'z', 0.095, 1.05, 'olive');
      if (L === 0) { k.tube([[0.12, 0.13, -0.82], [0.2, 0.13, -0.76], [0.2, 0.13, 0.62], [0.05, 0.13, 0.7]], 0.012, 5, 'steel'); k.tube([[0.2, 0.13, -0.5], [0.2, -0.26, -0.5]], 0.01, 5, 'steel'); }
    });
  });
  // the bustle rack: its rails and what's strapped in it
  k.at([0, 0.46, 2.62], () => {
    if (L < 2) {
      for (const y of [-0.3, 0.02, 0.3]) { if (L && y === 0.02) continue; k.tube([[-1.4, y, -0.34], [-1.36, y, 0.32], [1.36, y, 0.32], [1.4, y, -0.34]], 0.016, L ? 4 : 6, 'steel'); }
      for (const x of L ? [-1.36, 0, 1.36] : [-1.36, -0.68, 0, 0.68, 1.36]) k.tube([[x, -0.3, 0.32], [x, 0.3, 0.32]], 0.014, L ? 4 : 5, 'steel');
      k.box([0, -0.31, 0], [2.72, 0.02, 0.64], 'detail', { b: 0 });
    }
    k.box([-0.92, -0.06, -0.02], [0.68, 0.46, 0.5], 'olive', { b: 0.02 }); bag(k, [-0.28, -0.1, 0], [0.5, 0.4, 0.5]); bag(k, [0.3, -0.06, 0.0], [0.52, 0.46, 0.48], 'olive', [0, 0.08, 0.05]);
    if (L < 2) { for (const x of [0.72, 0.92, 1.12]) { k.box([x, -0.07, 0.02], [0.17, 0.45, 0.35], 'olive', { b: 0.02 }); if (L === 0) k.box([x, 0.18, 0.02], [0.03, 0.04, 0.2], 'olive'); } roll(k, [-0.3, 0.24, 0.02], 'x', 0.13, 1.5); roll(k, [0.72, 0.27, 0.05], 'x', 0.09, 0.8, 'olive'); } else k.box([0.9, -0.06, 0], [0.6, 0.45, 0.4], 'olive', { b: 0 });
  });
  // the gunner's sight in its armoured box on the right, the commander's viewer on the left
  k.solid([V(0.42, 0.72, -1.02), V(0.94, 0.72, -1.02), V(0.98, 0.72, -0.28), V(0.42, 0.72, -0.28), V(0.45, 1.13, -0.96), V(0.9, 1.13, -0.96), V(0.94, 1.15, -0.3), V(0.45, 1.15, -0.3)], 'body', 0.016);
  k.box([0.67, 0.99, -0.995], [0.36, 0.2, 0.03], 'glass', { b: 0 });
  if (L < 2) { k.box([0.67, 1.13, -1.03], [0.46, 0.025, 0.14], 'body', { b: 0.008 }); if (L === 0) { for (const x of [0.46, 0.88]) k.box([x, 0.99, -1.05], [0.02, 0.24, 0.12], 'body', { b: 0.004 }); k.box([0.67, 0.99, -1.012], [0.02, 0.2, 0.02], 'body', { b: 0 }); } }
  k.at([-0.6, 0.86, -0.36], () => {
    const s = [18, 12, 7][L];
    k.turn([0, 0, 0], 'y', [[0, 0.24], [0.1, 0.24], [0.12, 0.2], [0.42, 0.2], [0.46, 0.16], [0.46, 0]], s, 'body');
    k.box([0, 0.3, -0.17], [0.22, 0.2, 0.1], 'body', { b: 0.012 }); k.box([0, 0.3, -0.215], [0.17, 0.14, 0.02], 'glass', { b: 0 });
  });
  // the commander's cupola with its ring of periscopes and the .50, the loader's hatch with the M240
  hatch(k, [0.52, 0.88, 0.3], 0.37, 8, -2.5, 2.5, { h: 0.13 });
  hatch(k, [-0.55, 0.885, 0.42], 0.31, 1, -0.4, 0.4, { h: 0.06 });
  k.at([0.52, 1.24, -0.24], () => {
    k.box([0, -0.13, 0.06], [0.09, 0.22, 0.16], 'detail', { b: 0.012 }); machineGun(k, 'm2');
    if (L < 2) for (const s of [-1, 1]) k.solid([V(s * 0.09, -0.16, -0.2), V(s * 0.34, -0.14, -0.06), V(s * 0.34, 0.06, -0.02), V(s * 0.09, 0.1, -0.16), V(s * 0.09, -0.16, -0.18), V(s * 0.34, -0.14, -0.04), V(s * 0.34, 0.06, 0.0), V(s * 0.09, 0.1, -0.14)], 'body', 0.004);
  });
  k.at([-0.55, 1.17, 0.0], [0.03, 0.22, 0], () => { k.box([0, -0.12, 0.08], [0.06, 0.2, 0.1], 'detail', { b: 0.01 }); machineGun(k, 'm240'); });
  if (L < 2) {
    // the blow-off panels over the ammunition, the wind mast, aerials, lifting eyes, a spare link or two
    for (const x of [-0.86, 0, 0.86]) { k.box([x, 0.872, 1.6], [0.8, 0.035, 0.98], 'body', { b: 0.01 }); if (L === 0) for (const [a, b] of [[-0.34, 1.18], [0.34, 1.18], [-0.34, 2.02], [0.34, 2.02]]) k.rod([x + a, 0.893, b], 'y', 0.02, 0.012, 6, 'steel'); }
    k.rod([0, 1.13, 2.2], 'y', 0.022, 0.55, L ? 5 : 8, 'body'); k.rod([0, 1.43, 2.2], 'y', 0.035, 0.09, L ? 5 : 8, 'gun');
    aerial(k, [-1.2, 0.86, 2.14], 2.1); aerial(k, [1.2, 0.86, 2.14], 2.1);
    k.sides(() => k.box([1.2, 0.86, -0.6], [0.05, 0.1, 0.12], 'steel', { b: 0.012, r: [0.2, 0, 0] }));
    if (L === 0) { handle(k, [-1.1, 0.88, 0.75], [-1.1, 0.88, 1.0]); handle(k, [1.1, 0.88, 0.75], [1.1, 0.88, 1.0]); k.box([0, 0.89, -0.62], [0.5, 0.02, 0.4], 'body', { b: 0.006 }); }
  }
  return k;
}
function abramsBarrel(L) {
  const k = new Kit(L), s = [20, 14, 8][L], m = M1.muzzle;
  // the armoured shield round the gun, its collar
  k.solid([V(-0.43, -0.3, -0.62), V(0.43, -0.3, -0.62), V(0.44, -0.33, 0.5), V(-0.44, -0.33, 0.5), V(-0.4, 0.24, -0.5), V(0.4, 0.24, -0.5), V(0.42, 0.3, 0.45), V(-0.42, 0.3, 0.45)], 'body', 0.024);
  k.box([0, -0.01, -0.62], [0.44, 0.42, 0.24], 'body', { b: 0.03, top: [0.9, 1] });
  k.turn([0, 0, 0], '-z', [[0.7, 0.19], [0.86, 0.18], [0.95, 0.125], [0.95, 0.11]], s, 'body');
  // the tube in its heat sleeve, the fume extractor two thirds out, the muzzle with its reference sight
  const e0 = 2.02, e1 = 2.72;
  k.turn([0, 0, 0], '-z', [[0.9, 0.112], [e0, 0.104], [e0, 0.112], [e0 + 0.07, 0.148], [e1 - 0.09, 0.148], [e1, 0.108], [e1, 0.097], [m - 0.12, 0.088], [m - 0.12, 0.094], [m, 0.094], [m, 0.062, 'black'], [m - 0.25, 0.06, 'black'], [m - 0.25, 0]], s, 'body');
  if (L < 2) {
    for (const z of L ? [1.45] : [1.18, 1.6, 1.98, 3.1]) k.turn([0, 0, 0], '-z', [[z - 0.02, 0.1], [z - 0.02, 0.119], [z + 0.02, 0.119], [z + 0.02, 0.1]], s, 'detail');
    k.box([0, 0.115, -m + 0.07], [0.06, 0.06, 0.1], 'gun', { b: 0.008 });
    k.turn([0.27, 0.02, -0.55], '-z', [[0, 0.05], [0.09, 0.05, 'black'], [0.05, 0]], L ? 7 : 12, 'gun'); k.turn([-0.27, 0.04, -0.5], '-z', [[0, 0.035], [0.08, 0.035, 'black'], [0.05, 0]], L ? 6 : 10, 'gun');
  }
  return k;
}
function gear(D, L, T90, o = {}) {
  const k = new Kit(L), n = D.wheels.length;
  k.sides((s) => D.wheels.forEach(([z, y, r], i) => {
    if (o.lost && o.lost.includes(s * (i + 1))) return;
    if (i === n - 1) sprocket(k, D.tx, y, z, r, D.tw * 0.86, T90 ? 12 : 11); else roadWheel(k, D.tx, y, z, r, D.tw * (T90 ? 0.72 : 0.68), T90);
  }));
  return k;
}
function arms(D, k) {
  // the swing arms and return rollers behind the wheels (they don't turn): part of the hull
  k.sides(() => {
    D.wheels.slice(1, -1).forEach(([z, y]) => { if (k.L < 2) k.solid([V(0.98, y - 0.06, z - 0.06), V(0.98, y + 0.06, z + 0.02), V(1.16, y - 0.06, z - 0.06), V(1.16, y + 0.06, z + 0.02), V(0.98, y + 0.12, z - 0.46), V(1.16, y + 0.12, z - 0.46), V(0.98, y + 0.26, z - 0.42), V(1.16, y + 0.26, z - 0.42)], 'steel', 0); });
    if (k.L < 2) for (const [z, y] of D.top) k.rod([D.tx - 0.02, y - 0.1, z], 'x', 0.095, D.tw * 0.62, k.L ? 8 : 14, 'steel');
  });
}

// ================================================================ put together
const shift = (k, p) => { const q = new Kit(k.L); q.at(p, () => q.add(k)); return q; };
function make(D, name, H, T, B, T90, wreck) {
  const parts = {}, path = loop(D.wheels, D.top, D.th / 2), P = path;
  let len = 0; for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length]; len += Math.hypot(q[0] - P[i][0], q[1] - P[i][1]); }
  const n = T90 ? 82 : 78, pitch = len / n, quick = !!process.env.QUICK;
  // (QUICK=1: a rough one, only the lighter version, while working on the shape)
  for (const L of quick ? [1] : [0, 1, 2]) {
    const sfx = L ? '@' + L : '', rays = quick ? 10 : 32;
    const hull = H(L), turret = T(L), barrel = B(L), g = gear(D, L, T90); arms(D, hull);
    const belts = new Kit(L); belts.sides(() => band(belts, path, D.tx, D.tw * 0.98, D.th, 'track'));
    const tAt = shift(turret, D.ring), bAt = shift(barrel, D.trunnion);
    if (L === 2) hull.add(g).add(belts);
    // (nothing of the turret shades the hull but its ring and underside, which are always over it)
    parts['hull' + sfx] = finish(hull, { around: L === 2 ? [tAt] : [tAt, g, belts], ground: 0, rays });
    parts['turret' + sfx] = finish(turret, { around: [bAt, shift(hull, D.ring.map((q) => -q))], rays });
    parts['barrel' + sfx] = finish(barrel, { around: [shift(turret, D.trunnion.map((q) => -q))], rays });
    if (L < 2) {
      // one of each wheel (the idler, a road wheel, the sprocket), shaded where it stands and then put about its own axle:
      // the game sets them all out from these
      const w = D.wheels, at = [0, 3, w.length - 1];
      ['idler', 'wheel', 'sprocket'].forEach((q, j) => {
        const [z, y, r] = w[at[j]], one = new Kit(L);
        if (j === 2) sprocket(one, D.tx, y, z, r, D.tw * 0.86, T90 ? 12 : 11); else roadWheel(one, D.tx, y, z, r, D.tw * (T90 ? 0.72 : 0.68), T90);
        const p = finish(one, { around: [hull, belts], rays });
        p.P = p.P.map((v) => v.clone().sub(V(D.tx, y, z))); parts[q + sfx] = p;
      });
      const l = link(L, D.tw, pitch, T90); parts['link' + sfx] = finish(l, { rays }); parts['link' + sfx].A = parts['link' + sfx].A.map((a) => a * 0.8);
    }
  }
  if (quick) for (const q of ['hull', 'turret', 'barrel']) { parts[q] = parts[q + '@1']; parts[q + '@2'] = parts[q + '@1']; }
  if (quick) for (const q of ['idler', 'wheel', 'sprocket', 'link']) parts[q] = parts[q + '@1'];
  if (wreck && !(quick && !process.env.WRECK)) parts['wreck@1'] = finish(wreck(path), { ground: 0, rays: quick ? 10 : 32 });
  const S = D.S, r = (q) => +(q * S).toFixed(4), packed = pack(parts, MATS, S), W = [];
  for (const s of [1, -1]) for (const [z, y, q] of D.wheels) W.push([r(s * D.tx), r(y), r(z), r(q)]);
  const tris = (q) => [['hull', 1], ['turret', 1], ['barrel', 1], ['idler', 2], ['wheel', D.wheels.length * 2 - 4], ['sprocket', 2]].reduce((a, [p, m]) => a + (parts[p + q] ? (parts[p + q].I.length / 3) * m : 0), 0) + (parts['link' + q] ? (parts['link' + q].I.length / 3) * n * 2 : 0);
  console.log(name, 'triangles', [tris(''), tris('@1'), tris('@2'), parts['wreck@1'] ? parts['wreck@1'].I.length / 3 : 0].join(' / '), '· links', n, 'of', parts.link.I.length / 3, parts['link@1'].I.length / 3, '·', Math.round(packed.bin.length / 1024), 'KB');
  if (process.env.V) for (const [q, p] of Object.entries(parts)) console.log('  ', q, p.I.length / 3, p.P.length);
  return { turret: D.ring.map(r), trunnion: D.trunnion.map(r), muzzle: r(D.muzzle), mats: MATS, gear: { wheels: W, track: { x: [r(-D.tx), r(D.tx)], path: path.map(([y, z]) => [r(y), r(z)]), n, s0: 0 } }, ...packed };
}
const HEAD = (what) => `// ${what}, modelled in code for this game by tools/tanks.mjs (which makes this file:
// change it there). Packed meshes in the tank's own frames: hull (from the ground up, the front toward -z), turret (about
// its ring), barrel (about its trunnion), each in three versions: the full one close up on Ultra, a lighter one close up on
// the other qualities (@1) and one for far away (@2); and the burnt-out wreck (@1). Close up the running gear is apart, so
// the game can move it: idler, wheel and sprocket (one of each about its own axle; gear.wheels says where they all stand:
// x, y, z, radius, each side the idler first and the sprocket last) and link (one track link in its own frame: x across, y in toward the wheels, z along it), which the game runs round each track's path
// (gear.track: the loop in y, z, the sides' x, how many links and where the first sits); far off the hull has the wheels
// and the tracks on it. Int16 positions over the box lo..hi, Int8 normals, a paint number per corner (mats), how much sky
// each corner sees (ao), Uint16 indices.
`;
const want = process.argv[2], T90 = (await import('./t90.mjs').catch((e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return null; }));
const kitOf = { hatch, machineGun, aerial, roll, bag, grille, tow, handle, band, gear, arms, link, lerp, mix };
function abramsWreck(path) {
  const k = new Kit(1), lost = [3, 4, 7, -2, -6];
  const h = abramsHull(1, { lost }); arms(M1, h); k.add(h);
  k.add(gear(M1, 2, false, { lost: [4, -7] }));
  // one track still on, the other thrown off and lying beside the hull
  band(k, path, -M1.tx, M1.tw, M1.th);
  const g = []; for (let i = 0; i <= 26; i++) { const u = i / 26; g.push([0.035 + 0.05 * Math.max(0, Math.sin(u * 9)) * (1 - u), lerp(-3.9, 3.4, u)]); }
  k.at([0.55, 0, 0.3], [0, 0.07, 0], () => band(k, g, M1.tx, M1.tw, M1.th, 'track', false));
  k.at([2.5, 0.12, -1.6], [0, 0.4, 1.35], () => { const q = new Kit(1); q.turn([0, 0, 0], 'x', [[-0.2, 0], [-0.2, 0.31, 'track'], [0.2, 0.31, 'body'], [0.2, 0]], 14, 'body'); k.add(q); });
  // the turret knocked off its ring, askew, the gun drooping
  k.at([0.16, 1.5, -0.2], [0.05, 0.42, -0.09], () => { k.add(abramsTurret(1)); k.at(M1.trunnion, [-0.13, 0, 0.05], () => k.add(abramsBarrel(1))); });
  const burn = { body: 'scorch', detail: 'rust', canvas: 'black', olive: 'black', rubber: 'black', glass: 'black', lamp: 'black' };
  k.M = k.M.map((m, i) => (m === 'body' ? (Math.sin(k.P[i].x * 2.3 + k.P[i].z * 1.9) + Math.sin(k.P[i].y * 4 + k.P[i].z) > 0.9 ? 'rust' : 'scorch') : burn[m] || m));
  return k;
}
if (!want || want === 'abrams') writeFileSync(join(OUT, 'abrams.js'), HEAD('Vanguard\'s tank, the M1A2 Abrams') + 'export const ABRAMS = ' + JSON.stringify(make(M1, 'abrams', abramsHull, abramsTurret, abramsBarrel, false, abramsWreck)) + ';\n');
if (T90 && (!want || want === 't90')) { const D = T90.model(kitOf); writeFileSync(join(OUT, 't90.js'), HEAD('Onyx\'s tank, the T-90A') + 'export const T90 = ' + JSON.stringify(make(D, 't90', D.hull, D.turret, D.barrel, true, D.wreck)) + ';\n'); }
