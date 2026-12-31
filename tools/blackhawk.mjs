// Makes the UH-60M Black Hawk in mods/helicopters.sfmod.json (its UH60_MESH line): modelled here in code from the real
// one's measurements, for this game (nobody else's model in it: it belongs to the game, and it may be sold).
//   node tools/blackhawk.mjs
// In metres, the nose toward -z, the wheels on the ground at y = -1.55; the main rotor about its hub, the tail rotor
// about its own, lying flat (the game stands it on its side). Three versions: the full one (Ultra), a lighter one (@1)
// and one for far off (@2); its paint in one mesh, its glass in another.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Kit, V, finish, pack } from './shapes.mjs';

const MOD = join(dirname(fileURLToPath(import.meta.url)), '..', 'mods', 'helicopters.sfmod.json');
const MATS = ['body', 'detail', 'steel', 'black', 'cabin', 'seat', 'rubber', 'blade', 'yellow', 'pane', 'burnt', 'panel'];
const PI = Math.PI, HUB = [0, 2.2743, -0.7507], THUB = [0.4733, 2.171, 9.7866];

// the fuselage: at each z its half width, top and bottom, how square it is above and below
const at = (z, w, top, bot, et = 4, eb = 4.5) => [z, w, (top - bot) / 2, (top + bot) / 2, et, eb];
const CAB = [1.18, 1.12, -1.05, 4.6, 6];
const NOSE = [at(-6.0, 0.004, -0.41, -0.43, 2, 2), at(-5.975, 0.22, -0.26, -0.59, 2, 2), at(-5.89, 0.48, -0.1, -0.75, 2.3, 2.5), at(-5.68, 0.72, 0.0, -0.88, 2.6, 3), at(-5.35, 0.9, 0.08, -0.97, 2.9, 3.6), at(-5.08, 1.0, 0.14, -1.01, 3.1, 4)];
const COCK = [NOSE[NOSE.length - 1], at(-4.8, 1.06, 0.4, -1.03, 3.2, 4.6), at(-4.45, 1.11, 0.74, -1.04, 3.5, 5), at(-4.1, 1.15, 1.02, -1.05, 4, 5.5), at(-3.7, 1.17, 1.1, -1.05, 4.4, 6), at(-3.34, ...CAB)];
const TAIL = [at(0.22, ...CAB), at(0.9, 1.17, 1.12, -1.03, 4.6, 5.4), at(1.6, 1.08, 1.1, -0.88, 4.2, 4.6), at(2.4, 0.9, 1.05, -0.62, 3.6, 4), at(3.3, 0.7, 0.99, -0.33, 3, 3.4), at(4.6, 0.53, 0.93, -0.12, 2.8, 3), at(6.4, 0.42, 0.88, 0.08, 2.6, 2.8), at(8.2, 0.33, 0.84, 0.22, 2.4, 2.5), at(9.0, 0.27, 0.9, 0.34, 2.3, 2.3), at(9.7, 0.14, 0.95, 0.52, 2, 2), at(9.76, 0.004, 0.74, 0.73, 2, 2)];
// the angle round a section at which it is y high (on the right; mirrored for the left)
const ang = (s, y) => { const q = Math.max(-1, Math.min(1, (y - s[3]) / s[2])); return Math.sign(q) * Math.asin(Math.abs(q) ** ((q >= 0 ? s[4] : s[5]) / 2)); };
// how far out the skin is there
const out = (s, y, g = 0) => { const a = ang(s, y); return Math.cos(a) ** (2 / (a >= 0 ? s[4] : s[5])) * s[1] + g; };
const over = (y) => (s) => [ang(s, y), PI - ang(s, y)];
const under = (y) => (s) => [-PI - ang(s, y), ang(s, y)];
const right = (y0, y1) => (s) => [ang(s, y0), ang(s, y1)];
const mid = (A, z) => { for (let i = 0; i < A.length - 1; i++) if (z <= A[i + 1][0]) { const t = Math.max(0, (z - A[i][0]) / (A[i + 1][0] - A[i][0])); return A[i].map((q, j) => q + (A[i + 1][j] - q) * t); } return A[A.length - 1]; };
const SILL = 0.0, ROOF = 0.84;

function airframe(L) {
  const k = new Kit(L), g = new Kit(L), n = [28, 18, 10][L], h = [14, 9, 5][L];
  const cab = (z) => at(z, ...CAB), pt = (A, z, y, e = 0) => { const s = mid(A, z); return [out(s, y, e), y, z]; };
  // ---- the skin: the nose, round the cockpit's glass, the cabin with its open doors, the tail
  k.loft(NOSE, n, 'body', { caps: false });
  k.loft(COCK, h, 'body', { arc: under(SILL) });
  k.loft([mid(COCK, -4.18), ...COCK.slice(3)], h, 'body', { arc: over(ROOF) });
  k.loft([mid(COCK, -3.44), cab(-3.34), cab(-3.2)], n, 'body', { caps: false });
  if (L < 2) {
    k.loft([cab(-3.2), cab(-2.42)], h, 'body', { arc: over(0.66) }); k.loft([cab(-3.2), cab(-2.42)], h, 'body', { arc: under(-0.3) });
    k.loft([cab(-2.42), cab(-2.05)], n, 'body', { caps: false });
    k.loft([cab(-2.05), cab(0.22)], h, 'body', { arc: over(0.8) }); k.loft([cab(-2.05), cab(0.22)], h, 'body', { arc: under(-0.84) });
    // the cabin's lining, floor and back wall, the frames round the openings
    const grow = -0.055;
    k.loft([mid(COCK, -3.44), cab(-3.34), cab(-3.2)], h, 'cabin', { arc: over(-0.8), flip: true, grow });
    k.loft([cab(-3.2), cab(-2.42)], h, 'cabin', { arc: over(0.66), flip: true, grow }); k.loft([cab(-2.42), cab(-2.05)], h, 'cabin', { arc: over(-0.8), flip: true, grow });
    k.loft([cab(-2.05), cab(0.2)], h, 'cabin', { arc: over(0.8), flip: true, grow });
    // (and the walls below the gunners' windows, the cockpit's sides below its glass and its roof: seen across the cabin
    // through the open doors)
    k.sides(() => { const l = Math.max(2, h >> 2); k.loft([cab(-3.2), cab(-2.42)], l, 'cabin', { arc: right(-0.84, -0.3), flip: true, grow }); k.loft([...COCK.slice(0, 5), cab(-3.34)], l, 'cabin', { arc: right(-0.6, SILL), flip: true, grow }); });
    k.loft([mid(COCK, -4.18), ...COCK.slice(3)], h, 'cabin', { arc: over(ROOF), flip: true, grow });
    k.box([0, -0.86, -2.3], [2.22, 0.04, 5.1], 'cabin', { b: 0 }); k.box([0, 0.1, 0.2], [2.2, 1.95, 0.03], 'cabin', { b: 0 });
    k.sides(() => {
      const x = 1.152, post = (z, y0, y1, w = 0.06) => k.box([x, (y0 + y1) / 2, z], [0.075, y1 - y0, w], 'body', { b: 0.006 }), rail = (y, z0, z1, x1 = x) => k.box([x1, y, (z0 + z1) / 2], [0.075, 0.06, z1 - z0], 'body', { b: 0.006 });
      post(-3.2, -0.32, 0.68); post(-2.42, -0.32, 0.68); rail(-0.31, -3.2, -2.42); rail(0.67, -3.2, -2.42, 1.13);
      post(-2.05, -0.86, 0.8); post(0.2, -0.86, 0.8); rail(-0.855, -2.05, 0.2); rail(0.805, -2.05, 0.2, 1.1);
    });
  } else {
    // (from afar the openings are just dark)
    k.loft([cab(-3.2), cab(0.22)], n, 'body', { caps: false });
    k.sides(() => { k.box([1.18, 0.0, -0.92], [0.02, 1.6, 2.2], 'black', { b: 0 }); k.box([1.18, 0.18, -2.8], [0.02, 0.9, 0.72], 'black', { b: 0 }); });
  }
  k.loft(TAIL, n, 'body', { caps: false });
  // ---- the cockpit's glass: the two windscreens, the doors' windows; the frames between
  const W = COCK.slice(0, 4);
  g.loft(W, [16, 10, 6][L], 'glass', { arc: over(SILL) });
  g.sides(() => g.loft([mid(COCK, -4.1), COCK[4], mid(COCK, -3.44)], L === 0 ? 4 : 2, 'glass', { arc: right(SILL, ROOF) }));
  const e = 0.012, bar = (A, r = 0.032, m = 'body') => k.tube(A, r, L ? 4 : 6, m);
  bar(W.map((s) => [0, s[3] + s[2] + e, s[0]]), 0.045);
  // the roof's front lip, over the windscreens
  if (L < 2) { const s = mid(COCK, -4.18), [b0, b1] = over(ROOF)(s), A = []; for (let i = 0; i <= 8; i++) { const a = b0 + ((b1 - b0) * i) / 8, c = Math.cos(a), q = Math.sin(a), ee = 2 / s[4]; A.push([Math.sign(c) * Math.abs(c) ** ee * (s[1] - 0.022), s[3] + Math.abs(q) ** ee * (s[2] - 0.022), -4.18]); } bar(A, 0.036); }
  k.sides(() => {
    bar(W.map((s) => pt(COCK, s[0], Math.min(ROOF, s[3] + s[2] - 0.2 - (s[0] + 5.08) * 0.02), e)), 0.04);
    bar([[...pt(COCK, -4.1, SILL, 0)], pt(COCK, -4.08, 0.45, 0), pt(COCK, -4.1, ROOF, 0)], 0.04);
    if (L < 2) { bar([pt(COCK, -5.05, SILL + 0.02, 0), pt(COCK, -4.6, SILL, 0), pt(COCK, -4.1, SILL, 0), pt(COCK, -3.44, SILL, 0)], 0.026); bar([pt(COCK, -4.12, ROOF, 0), pt(COCK, -3.44, ROOF, 0)], 0.026); }
    // the post behind the pilots' windows
    if (L < 2) { const z = mid(COCK, -3.45), g1 = -0.022; bar([SILL, 0.3, 0.6, ROOF].map((y) => [out(z, y, g1), y, -3.45]), 0.036); }
    // the chin windows by the pedals
    k.loft([mid(NOSE, -5.68), mid(NOSE, -5.52), mid(NOSE, -5.35), mid(NOSE, -5.26)], L === 0 ? 6 : 4, 'pane', { arc: right(-0.74, -0.36), grow: 0.02 });
    // the pilot's door: its seam and handle, the step under it
    if (L < 2) {
      for (const z of [-4.32, -3.42]) k.tube([pt(COCK, z, SILL, 0.002), pt(COCK, z, -0.5, 0.002), pt(COCK, z, -0.86, 0.002)], 0.008, 4, 'black');
      k.tube([pt(COCK, -4.32, -0.86, 0.002), pt(COCK, -3.42, -0.86, 0.002)], 0.008, 4, 'black');
      k.box([1.19, -0.16, -3.62], [0.03, 0.035, 0.14], 'steel', { b: 0.004 });
      k.box([1.24, -1.0, -3.8], [0.16, 0.025, 0.36], 'detail', { b: 0.004 });
    }
  });
  // ---- inside the cockpit: floor, the panel and its hood, the console, four pedals' worth of dark, the seats
  if (L < 2) {
    k.box([0, -0.62, -4.35], [2.0, 0.04, 1.9], 'cabin', { b: 0 });
    k.solid([V(-0.86, -0.42, -4.86), V(0.86, -0.42, -4.86), V(-0.86, -0.42, -4.72), V(0.86, -0.42, -4.72), V(-0.84, 0.1, -4.94), V(0.84, 0.1, -4.94), V(-0.84, 0.13, -4.66), V(0.84, 0.13, -4.66)], 'black', 0.016);
    for (const x of L ? [-0.5, 0.5] : [-0.66, -0.34, 0.34, 0.66]) k.box([x, -0.08, -4.685], [L ? 0.5 : 0.27, 0.23, 0.012], 'panel', { b: 0, r: [0.12, 0, 0] });
    k.box([0, -0.36, -4.2], [0.3, 0.42, 0.95], 'black', { b: 0.012 });
    k.sides(() => { const x = 0.67; k.box([x, -0.38, -3.74], [0.5, 0.12, 0.5], 'seat', { b: 0.02 }); k.box([x, 0.02, -3.5], [0.52, 0.86, 0.1], 'seat', { b: 0.02, r: [0.12, 0, 0] }); for (const s of [-1, 1]) k.box([x + s * 0.28, -0.02, -3.55], [0.04, 0.6, 0.26], 'cabin', { b: 0.006 }); });
    // the troop seats: a row across the back, one facing it behind the pilots
    for (const [z, r] of [[-0.02, 1], [-1.62, -1]]) for (const x of [-0.72, -0.24, 0.24, 0.72]) { if (r < 0 && Math.abs(x) > 0.5) continue; k.box([x, -0.45, z - r * 0.2], [0.42, 0.05, 0.4], 'seat', { b: 0.012 }); k.box([x, -0.05, z], [0.42, 0.72, 0.04], 'seat', { b: 0.012 }); if (L === 0) for (const s of [-1, 1]) k.tube([[x + s * 0.2, -0.84, z - r * 0.36], [x + s * 0.2, -0.43, z - r * 0.38], [x + s * 0.2, -0.42, z], [x + s * 0.2, 0.9, z]], 0.012, 4, 'steel'); }
  }
  // ---- the cabin doors, slid back along their rails, two windows in each
  k.sides(() => {
    const D = [cab(0.3), cab(2.12)], q = L === 0 ? 6 : L === 1 ? 4 : 2;
    k.loft(D, q, 'body', { arc: right(-0.84, 0.8), grow: 0.075 });
    if (L < 2) {
      k.loft(D, q, 'cabin', { arc: right(-0.84, 0.8), grow: 0.045, flip: true });
      for (const z of [0.3, 2.12]) k.box([1.24, -0.02, z], [0.04, 1.62, 0.03], 'body', { b: 0.004 });
      k.box([1.24, -0.84, 1.21], [0.045, 0.03, 1.84], 'body', { b: 0.004 });
      k.tube([[1.2, 0.86, 0.1], [1.2, 0.86, 2.3]], 0.02, 4, 'detail'); k.tube([[1.21, -0.88, 0.1], [1.2, -0.88, 2.2]], 0.018, 4, 'detail');
      if (L === 0) k.box([1.262, 0.02, 0.42], [0.02, 0.14, 0.05], 'steel', { b: 0.004 });
    }
    for (const z of [0.74, 1.68]) k.box([1.256, 0.26, z], [0.014, 0.56, 0.62], 'pane', { b: 0.004 });
  });
  // ---- on top: the gearbox's fairing, the two engines, the tail's drive shaft cover
  const F = [[-3.42, 0.12, 0.05, 1.08], [-3.15, 0.42, 0.17, 1.12, 2.8, 2.8], [-2.4, 0.56, 0.36, 1.14, 3.2, 3], [-1.5, 0.6, 0.52, 1.14, 3.2, 3], [-0.2, 0.6, 0.52, 1.14, 3.2, 3], [1.2, 0.54, 0.44, 1.12, 3, 3], [2.6, 0.38, 0.3, 1.04, 2.8, 3], [3.9, 0.17, 0.16, 0.98, 2.6, 3], [4.3, 0.12, 0.08, 0.98, 2.6, 3]];
  k.loft(F, [20, 12, 8][L], 'body', { caps: false });
  k.loft([[4.0, 0.12, 0.09, 0.98], [8.3, 0.1, 0.08, 0.9], [8.9, 0.06, 0.05, 0.98]], L === 2 ? 4 : 8, 'body', { caps: false });
  k.sides(() => {
    const m = [20, 12, 7][L];
    // the engine: its intake's lip and dark throat, the nacelle, the suppressor turned out behind
    k.turn([0.82, 1.26, -1.02], '-z', [[0, 0.33], [0.06, 0.31], [0.09, 0.27], [0.06, 0.235], [-0.1, 0.22, 'black'], [-0.1, 0.0]], m, 'steel');
    if (L < 2) k.turn([0.82, 1.26, -0.98], '-z', [[-0.05, 0.1], [0.05, 0.09], [0.13, 0.0]], L ? 6 : 12, 'detail');
    k.loft([[-1.02, 0.33, 0.33, 1.26], [-0.7, 0.4, 0.38, 1.25, 2.6, 3], [0.6, 0.41, 0.38, 1.24, 2.8, 3], [1.4, 0.36, 0.35, 1.23, 2.8, 3]].map((s) => [...s.slice(0, 4), s[4] || 2, s[5] || 2, 0.82]), m, 'body', { caps: false });
    k.at([0.88, 1.22, 1.36], [0, 0.32, 0], () => {
      k.loft([[0, 0.34, 0.34, 0, 3, 3], [0.25, 0.3, 0.31, 0, 4, 4], [1.25, 0.24, 0.29, 0, 5, 5], [1.55, 0.2, 0.26, 0, 5, 5]], m, 'detail', { caps: false });
      k.box([0, 0, 1.53], [0.39, 0.51, 0.03], 'burnt', { b: 0 }); if (L < 2) for (let i = 0; i < (L ? 3 : 5); i++) k.box([0, -0.18 + i * (L ? 0.18 : 0.09), 1.55], [0.38, 0.02, 0.06], 'burnt', { b: 0 });
      if (L < 2) k.box([0.27, 0, 0.72], [0.03, 0.3, 0.62], 'burnt', { b: 0, r: [0, -0.06, 0] });
    });
    if (L < 2) {
      // cowling seams and vents
      for (const z of [-0.5, 0.35, 1.1]) { const A = []; for (let i = 0; i <= 5; i++) { const a = -0.5 + (i / 5) * 1.9; A.push([0.82 + Math.cos(a) * 0.407 * (1 - 0.03 * Math.sin(a)), 1.245 + Math.sin(a) * 0.383, z]); } if (L === 0) k.tube(A, 0.006, 3, 'black'); }
      k.box([0.56, 1.42, -2.0], [0.03, 0.16, 0.5], 'black', { b: 0, r: [0, 0, 0.25] });
      k.box([1.2, 0.98, -0.75], [0.12, 0.16, 0.9], 'body', { b: 0.02 });
    }
  });
  // the mast under the head, the infrared jammer behind it, the aerials
  k.turn([0, 1.6, -0.7507], 'y', [[0, 0.34], [0.12, 0.26], [0.2, 0.15], [0.5, 0.13], [0.5, 0]], [16, 10, 6][L], 'detail');
  if (L < 2) {
    k.turn([0, 1.46, 1.7], 'y', [[0, 0.17], [0.1, 0.16], [0.12, 0.13, 'pane'], [0.36, 0.13, 'detail'], [0.4, 0.09], [0.4, 0]], L ? 8 : 14, 'detail');
    k.solid([V(-0.012, 0.9, 5.2), V(0.012, 0.9, 5.2), V(-0.012, 0.9, 5.6), V(0.012, 0.9, 5.6), V(-0.008, 1.28, 5.55), V(0.008, 1.28, 5.55), V(-0.008, 1.28, 5.7), V(0.008, 1.28, 5.7)], 'black', 0);
    k.solid([V(-0.012, -1.03, -1.4), V(0.012, -1.03, -1.4), V(-0.012, -1.03, -1.0), V(0.012, -1.03, -1.0), V(-0.008, -1.27, -1.1), V(0.008, -1.27, -1.1), V(-0.008, -1.27, -0.95), V(0.008, -1.27, -0.95)], 'black', 0);
    // wire cutters over the windscreen and under the nose, the pitot heads, the searchlight
    k.solid([V(-0.015, 1.1, -4.05), V(0.015, 1.1, -4.05), V(-0.015, 1.12, -3.6), V(0.015, 1.12, -3.6), V(-0.006, 1.46, -4.0), V(0.006, 1.46, -4.0), V(-0.01, 1.3, -3.75), V(0.01, 1.3, -3.75)], 'detail', 0);
    k.solid([V(-0.012, -0.96, -5.3), V(0.012, -0.96, -5.3), V(-0.012, -1.0, -4.95), V(0.012, -1.0, -4.95), V(-0.006, -1.28, -5.32), V(0.006, -1.28, -5.32)], 'detail', 0);
    k.sides(() => { k.tube([[0.55, 1.08, -4.02], [0.55, 1.28, -4.1], [0.55, 1.3, -4.45]], 0.018, L ? 4 : 6, 'steel'); k.box([0.36, 1.13, -3.9], [0.28, 0.06, 0.4], 'body', { b: 0.01 }); });
    k.turn([0.3, -1.04, -4.3], 'y', [[-0.12, 0], [-0.12, 0.1, 'pane'], [-0.1, 0.12], [0.05, 0.12]], L ? 8 : 12, 'detail');
    // seams and small doors down the tail, the flare boxes
    if (L === 0) for (const z of [2.9, 4.6, 6.4]) { const s = mid(TAIL, z), A = []; for (let i = 0; i <= 16; i++) { const a = -0.9 + (i / 16) * (PI + 1.8), c = Math.cos(a), q = Math.sin(a), ee = 2 / (q >= 0 ? s[4] : s[5]); A.push([Math.sign(c) * Math.abs(c) ** ee * (s[1] + 0.001), s[3] + Math.sign(q) * Math.abs(q) ** ee * (s[2] + 0.001), z]); } k.tube(A, 0.006, 3, 'black'); }
    k.sides(() => { k.box([0.545, 0.35, 4.1], [0.12, 0.3, 0.34], 'detail', { b: 0.01, r: [0, 0.12, 0] }); if (L === 0) for (let i = 0; i < 12; i++) k.box([0.61, 0.25 + ((i / 4) | 0) * 0.095, 3.98 + (i % 4) * 0.085], [0.012, 0.06, 0.055], 'black', { b: 0, r: [0, 0.12, 0] }); });
  }
  // ---- the fin with its tail rotor gearbox, the big moving tailplane
  const lean = Math.atan2(1.05, 1.72);
  k.at([0, 0.62, 8.85], [-(PI / 2 - lean), 0, 0], () => k.loft([[-0.1, 0.15, 0.72, 0], [0.7, 0.12, 0.56, 0], [1.9, 0.09, 0.43, 0], [2.12, 0.05, 0.33, 0], [2.18, 0.01, 0.2, 0]].map(([z, w, c, y]) => [z, w, c, y + 0.05, 2, 2]), [14, 10, 6][L], 'body', { caps: false }));
  k.turn([0.24, THUB[1], THUB[2]], 'x', [[-0.3, 0], [-0.26, 0.12], [-0.1, 0.17], [0.1, 0.15], [0.2, 0.09], [0.24, 0]], [14, 9, 6][L], 'body', { soft: 0.5 });
  k.sides(() => k.at([0.12, 0.62, 9.42], [0, PI / 2, 0], () => k.loft([[0, 0.5, 0.075, 0, 2, 2, 0], [1.3, 0.43, 0.06, 0.0, 2, 2, 0.05], [2.0, 0.37, 0.045, 0.0, 2, 2, 0.09], [2.1, 0.3, 0.02, 0.0, 2, 2, 0.12]].map((s) => { const q = s.slice(); q[6] = -q[6]; return q; }), [14, 10, 6][L], 'body')));
  // ---- the wheels: the main legs braced out under the gunners, the tail wheel on its long strut
  k.sides(() => {
    const X = 1.42, Y = -1.215, Z = -2.28, m = [18, 12, 8][L];
    k.turn([X, Y, Z], 'x', [[-0.14, 0], [-0.13, 0.15, 'rubber'], [-0.13, 0.25], [-0.09, 0.325], [0.09, 0.325], [0.13, 0.25], [0.13, 0.16, 'steel'], [0.08, 0.12], [0.1, 0]], m, 'steel', { soft: 0.6 });
    k.tube([[1.0, -0.95, -3.05], [1.24, Y + 0.03, Z]], 0.07, L === 2 ? 4 : 8, 'body', 0.055);
    k.tube([[1.17, 0.05, Z + 0.12], [1.22, -0.55, Z + 0.06]], 0.062, L === 2 ? 4 : 8, 'body'); if (L < 2) k.tube([[1.22, -0.55, Z + 0.06], [1.26, Y + 0.04, Z]], 0.04, 6, 'steel');
    k.rod([1.32, Y, Z], 'x', 0.045, 0.2, 6, 'steel');
    if (L < 2) k.box([1.2, 0.08, Z + 0.12], [0.12, 0.2, 0.16], 'body', { b: 0.016 });
  });
  k.turn([0, -1.345, 6.95], 'x', [[-0.07, 0], [-0.075, 0.12, 'rubber'], [-0.05, 0.205], [0.05, 0.205], [0.075, 0.12, 'steel'], [0.07, 0]], [16, 10, 7][L], 'steel', { soft: 0.6 });
  k.tube([[0, 0.12, 6.35], [0, -0.75, 6.62], [0, -1.12, 6.72]], 0.05, L === 2 ? 4 : 8, 'body');
  if (L < 2) { for (const s of [-1, 1]) k.tube([[s * 0.05, -1.05, 6.7], [s * 0.1, -1.18, 6.82], [s * 0.1, -1.345, 6.95]], 0.022, 5, 'steel'); k.tube([[0, 0.1, 5.75], [0, -0.7, 6.6]], 0.026, 5, 'steel'); }
  return { k, g };
}
// one blade from the hub out along -z', then set round
function mainRotor(L) {
  const head = new Kit(L), bl = new Kit(L), R = 8.18, m = [8, 6, 4][L];
  head.turn([0, 0, 0], 'y', [[-0.2, 0.2], [-0.12, 0.3], [0.06, 0.3], [0.1, 0.2], [0.2, 0.14], [0.22, 0]], [18, 12, 7][L], 'detail', { soft: 0.6 });
  if (L < 2) { head.turn([0, -0.42, 0], 'y', [[-0.04, 0.12], [-0.04, 0.34], [0.03, 0.34], [0.03, 0.12]], L ? 10 : 18, 'steel'); head.box([0, 0.24, 0], [0.16, 0.05, 1.5], 'detail', { b: 0.01 }); head.box([0, 0.24, 0], [1.5, 0.05, 0.16], 'detail', { b: 0.01 }); for (const [x, z] of [[0, 0.72], [0, -0.72], [0.72, 0], [-0.72, 0]]) head.rod([x, 0.24, z], 'y', 0.12, 0.09, L ? 6 : 10, 'steel'); }
  const y = (r) => -0.03 * R * (r / R) ** 2;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 2 * PI + 0.35;
    head.at([0, 0, 0], [0, a, 0], () => {
      // the spindle and cuff, the damper, the pitch horn's rod
      head.solid([V(-0.13, -0.09, 0.22), V(0.13, -0.09, 0.22), V(-0.13, 0.09, 0.22), V(0.13, 0.09, 0.22), V(-0.1, -0.06, 0.95), V(0.1, -0.06, 0.95), V(-0.1, 0.06, 0.95), V(0.1, 0.06, 0.95)], 'detail', 0.016);
      if (L < 2) { head.tube([[0.17, -0.4, 0.28], [0.17, -0.03, 0.42]], 0.02, L ? 4 : 6, 'steel'); head.tube([[-0.16, 0.0, 0.3], [-0.2, 0.0, 0.85]], 0.035, L ? 4 : 7, 'steel'); }
    });
    bl.at([0, 0, 0], [0, a, 0], () => {
      const s = (r, c, t, x = 0, dy = 0) => [r, c / 2, t / 2, y(r) + dy, 2, 2, x];
      bl.loft([s(0.85, 0.16, 0.1), s(1.2, 0.5, 0.075), s(4, 0.53, 0.06), s(7.4, 0.53, 0.05)], m, 'blade', { caps: false });
      bl.loft([s(7.4, 0.53, 0.05), s(7.62, 0.53, 0.05)], m, 'yellow', { caps: false });
      bl.loft([s(7.62, 0.53, 0.05), s(7.85, 0.5, 0.045, -0.03), s(R, 0.32, 0.025, -0.16, -0.06)], m, 'blade');
    });
  }
  return { head, bl };
}
function tailRotor(L) {
  const head = new Kit(L), bl = new Kit(L), m = [8, 6, 4][L];
  head.turn([0, 0, 0], 'y', [[-0.14, 0], [-0.14, 0.07], [-0.05, 0.12], [0.05, 0.12], [0.16, 0.06], [0.16, 0]], [14, 9, 6][L], 'steel');
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 2 * PI;
    head.at([0, 0, 0], [0, a, 0], () => { head.box([0, 0, 0.2], [0.1, 0.06, 0.26], 'detail', { b: 0.01 }); if (L === 0) head.tube([[0.07, -0.12, 0.05], [0.07, -0.01, 0.26]], 0.01, 4, 'steel'); });
    bl.at([0, 0, 0], [0, a, 0], () => { const s = (r, c, t) => [r, c / 2, t / 2, 0]; bl.loft([s(0.3, 0.12, 0.05), s(0.45, 0.24, 0.035), s(1.3, 0.24, 0.028)], m, 'blade', { caps: false }); bl.loft([s(1.3, 0.24, 0.028), s(1.45, 0.24, 0.026)], m, 'yellow', { caps: false }); bl.loft([s(1.45, 0.24, 0.026), s(1.6, 0.2, 0.02)], m, 'blade'); });
  }
  return { head, bl };
}

const parts = {}, info = {}, quick = !!process.env.QUICK;
for (const L of [0, 1, 2]) {
  const s = L ? '@' + L : '', { k, g } = airframe(L), rays = quick ? 10 : 32;
  parts['body' + s] = finish(k, { ground: -1.55, rays, reach: 1.4 });
  const gl = finish(g, { rays: 4 }); gl.M = gl.M.map(() => 'pane'); parts['glass' + s] = gl;
  if (L < 2) {
    const R = mainRotor(L), T = tailRotor(L);
    parts['head' + s] = finish(R.head, { rays }); parts['blade' + s] = finish(R.bl, { around: [R.head], rays });
    parts['thead' + s] = finish(T.head, { rays }); parts['tblade' + s] = finish(T.bl, { around: [T.head], rays });
  }
}
const D = pack(parts, MATS), tri = (s) => Object.entries(parts).reduce((a, [n, p]) => a + ((s ? n.endsWith(s) : !n.includes('@')) ? p.I.length / 3 : 0), 0);
D.parts = D.parts.map((h) => ({ ...h, k: h.n.split('@')[0] }));
console.log('black hawk triangles', tri(''), '/', tri('@1'), '/', tri('@2'), '·', Math.round(D.bin.length / 1024), 'KB');
if (process.env.V) for (const [n, p] of Object.entries(parts)) console.log('  ', n, p.I.length / 3, p.P.length);
const line = 'const UH60_MESH = ' + JSON.stringify({ hub: HUB, thub: THUB, mats: MATS, ...D }) + ';';
const src = readFileSync(MOD, 'utf8').split('\n'), i = src.findIndex((l) => l.startsWith('    "const UH60_MESH = '));
if (i < 0) throw new Error('no UH60_MESH line in ' + MOD);
src[i] = '    ' + JSON.stringify(line) + ',';
writeFileSync(MOD, src.join('\n'));
