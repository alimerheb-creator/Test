// The T-90A for tools/tanks.mjs, from the real tank's measurements (see there)
import { Kit, V } from './shapes.mjs';

export function model({ hatch, machineGun, aerial, roll, bag, grille, tow, handle, band, gear, arms, link, lerp, mix }) {
  const PI = Math.PI;
  const D = {
    S: 0.97, ring: [0, 1.4, -0.22], trunnion: [0, 0.23, -1.12], muzzle: 4.75,
    wheels: [[-3.0, 0.72, 0.27], [-2.32, 0.42, 0.372], [-1.44, 0.42, 0.372], [-0.58, 0.42, 0.372], [0.27, 0.42, 0.372], [1.13, 0.42, 0.372], [1.96, 0.42, 0.372], [2.84, 0.73, 0.31]],
    top: [[-1.9, 0.98], [-0.15, 0.97], [1.6, 0.99]], tx: 1.4, tw: 0.57, th: 0.05,
  };
  D.hull = (L, o = {}) => {
    const k = new Kit(L);
    // the tub, and over it the hull with its sharply sloped front plate
    k.side([[-3.34, 0.93], [-2.72, 0.47], [2.7, 0.47], [3.16, 0.75], [3.16, 1.1], [-3.0, 1.1]], -1.08, 1.08, 'body', 0.02);
    k.side([[-3.38, 0.94], [-3.34, 0.99], [-2.2, 1.385], [1.32, 1.385], [1.5, 1.4], [3.2, 1.3], [3.24, 1.0], [3.1, 0.92], [-3.0, 0.92]], -1.09, 1.09, 'body', 0.02);
    // the rubber curtain under the nose
    if (L < 2) for (const x of [-0.72, -0.24, 0.24, 0.72]) k.box([x, 0.69, -3.2], [0.465, 0.42, 0.02], 'rubber', { b: 0, r: [-0.45, 0, 0] });
    // Kontakt-5 on the front plate: two rows of heavy blocks, the wave breaker below the driver
    const sl = Math.atan2(1.385 - 0.99, 1.14);
    k.at([0, 1.19, -2.77], [-sl, 0, 0], () => {
      for (const [z, d] of [[0.3, 0.5], [-0.25, 0.54]]) for (const x of L === 2 ? [0] : [-0.8, -0.27, 0.27, 0.8]) {
        k.box([x, 0.035, z], [L === 2 ? 2.1 : 0.515, 0.085, d], 'body', { b: 0.014 });
        if (L === 0) for (const [a, b] of [[-0.2, -0.17], [0.2, -0.17], [-0.2, 0.17], [0.2, 0.17]]) k.rod([x + a, 0.083, z + b], 'y', 0.018, 0.014, 6, 'detail');
      }
      if (L < 2) k.sides(() => k.solid([V(0.0, 0.05, -0.54), V(1.04, 0.05, -0.42), V(1.04, 0.05, -0.4), V(0, 0.05, -0.52), V(0, 0.17, -0.58), V(1.04, 0.15, -0.46), V(1.04, 0.15, -0.44), V(0, 0.17, -0.56)], 'detail', 0));
    });
    k.sides((s) => {
      // the shelf over the track with its boxes: fuel cells on the right, tools and the exhaust on the left
      k.solid([V(1.08, 1.03, -3.28), V(1.72, 1.03, -3.28), V(1.72, 1.09, -2.95), V(1.08, 1.09, -2.95), V(1.08, 1.0, -3.28), V(1.72, 1.0, -3.28), V(1.72, 1.06, -2.95), V(1.08, 1.06, -2.95)], 'body', 0.006);
      k.box([1.4, 1.075, 0.05], [0.66, 0.03, 6.0], 'body', { b: 0.006 });
      k.box([1.4, 0.86, -3.3], [0.6, 0.3, 0.02], 'rubber', { b: 0, r: [-0.16, 0, 0] });
      k.box([1.4, 0.84, 3.1], [0.6, 0.42, 0.02], 'rubber', { b: 0, r: [0.1, 0, 0] });
      const boxes = s > 0 ? [[-2.55, 0.5], [-1.78, 0.98], [-0.72, 1.06], [0.38, 1.06], [1.46, 1.0], [2.42, 0.82]] : [[-2.5, 0.6], [-1.6, 1.1], [-0.42, 1.18], [0.72, 1.0], [2.62, 0.5]];
      for (const [z, d] of boxes) {
        k.box([1.4, 1.235, z], [0.6, 0.3, d], 'body', { b: 0.02, top: [0.95, 0.985] });
        if (L < 2) { k.box([1.4, 1.392, z], [0.5, 0.012, d - 0.12], 'body', { b: 0 }); if (s < 0) k.box([1.705, 1.27, z], [0.02, 0.05, 0.08], 'steel', { b: 0 }); else k.rod([1.3, 1.395, z - d * 0.3], 'y', 0.05, 0.03, L ? 8 : 12, 'detail'); }
        if (L === 0) for (const q of [-0.3, 0.3]) k.box([1.4, 1.24, z + q * d], [0.612, 0.306, 0.025], 'detail', { b: 0.004 });
      }
      if (s < 0) { k.box([1.42, 1.24, 1.78], [0.62, 0.27, 0.82], 'detail', { b: 0.016 }); k.box([1.735, 1.22, 1.78], [0.03, 0.17, 0.7], 'black', { b: 0 }); if (L < 2) for (let i = 0; i < 5; i++) k.box([1.75, 1.22, 1.5 + i * 0.14], [0.05, 0.18, 0.02], 'rust', { b: 0 }); }
      // the skirt: rubber sheets, and the three square armour blocks hung in front of them
      const e = L === 2 ? [-2.95, 2.75] : [-2.95, -1.8, -0.65, 0.5, 1.65, 2.75];
      for (let i = 0; i < e.length - 1; i++) {
        if (o.lost && o.lost.includes(s * (i + 1))) continue;
        const a = e[i] + 0.006, b = e[i + 1] - 0.006;
        k.side([[a, i === 0 ? 0.82 : 0.68], [a + (i === 0 ? 0.25 : 0.02), 0.66], [b, 0.66], [b, 1.09], [a, 1.09]], 1.735, 1.757, 'body', 0.004);
        if (L === 0) for (const z of [a + 0.15, (a + b) / 2, b - 0.15]) k.box([1.765, 1.06, z], [0.018, 0.05, 0.05], 'detail', { b: 0 });
      }
      if (!(o.lost && o.lost.includes(s * 9))) for (const z of [-2.42, -1.64, -0.86]) {
        k.box([1.81, 0.93, z], [0.075, 0.6, 0.72], 'body', { b: 0.018 });
        if (L === 0) { k.box([1.85, 0.93, z], [0.014, 0.44, 0.56], 'body', { b: 0.004 }); for (const [a, b] of [[-0.25, -0.31], [0.25, -0.31], [-0.25, 0.31], [0.25, 0.31]]) k.rod([1.852, 0.93 + a, z + b], 'x', 0.02, 0.016, 6, 'detail'); }
      }
      if (L < 2) {
        // headlights in their cages, tow hooks, the cable along the side
        k.at([0.88, 1.17, -3.02], () => {
          k.turn([0, 0.02, 0], '-z', [[-0.08, 0], [-0.06, 0.05], [0, 0.085], [0.06, 0.085, 'glass'], [0.06, 0]], L ? 8 : 14, 'gun');
          if (L === 0) { for (const x of [-0.12, 0, 0.12]) k.tube([[x, -0.1, -0.08], [x, 0.12, -0.09], [x, 0.14, 0.04]], 0.008, 4, 'steel'); k.tube([[-0.13, 0.03, -0.09], [0.13, 0.03, -0.09]], 0.008, 4, 'steel'); }
        });
        k.box([0.62, 0.83, -3.24], [0.07, 0.17, 0.2], 'steel', { b: 0.018 }); k.box([0.75, 0.82, 3.2], [0.07, 0.17, 0.18], 'steel', { b: 0.018 });
        tow(k, [[1.13, 1.41, -2.1], [1.12, 1.415, -0.6], [1.12, 1.415, 1.1], [1.0, 1.4, 1.42]], 0.016);
        k.box([1.5, 1.18, 3.1], [0.16, 0.08, 0.04], 'gun', { b: 0.008 }); k.box([1.5, 1.18, 3.125], [0.1, 0.05, 0.02], 'lamp', { b: 0 });
      }
    });
    // the driver's hatch in the middle, one wide periscope before it
    k.at([0, 1.385, -1.78], () => {
      k.turn([0, 0, 0], 'y', [[-0.02, 0.33], [0.045, 0.3], [0.05, 0]], [20, 12, 7][L], 'body');
      if (L < 2) { k.box([0, 0.03, -0.4], [0.3, 0.09, 0.12], 'body', { b: 0.014 }); k.box([0, 0.04, -0.462], [0.24, 0.05, 0.015], 'glass', { b: 0 }); }
    });
    if (L < 2) {
      // the engine deck: the radiator's louvres across it, the round fan grille behind, plates and bolts
      k.box([0, 1.398, 1.55], [2.02, 0.022, 0.34], 'body', { b: 0.006 });
      k.at([0, 1.4, 1.5], [0.0588, 0, 0], () => {
        grille(k, [-0.5, 0.012, 0.52], 0.9, 0.44, 8); grille(k, [0.5, 0.012, 0.52], 0.9, 0.44, 8);
        k.box([0, 0.004, 0.96], [2.02, 0.022, 0.32], 'body', { b: 0.006 }); grille(k, [0, 0.012, 1.38], 1.7, 0.4, 7);
      });
      k.box([0, 1.13, 3.24], [2.0, 0.3, 0.03], 'body', { b: 0.01 });
    }
    // the unditching log and the two long-range fuel drums across the back
    k.turn([0, 0.93, 3.36], 'x', [[-1.12, 0], [-1.12, 0.115], [1.12, 0.115], [1.12, 0]], [12, 8, 6][L], 'wood');
    k.sides(() => {
      if (o.drums !== false) k.turn([0.6, 1.42, 3.52], 'x', [[-0.5, 0], [-0.5, 0.25], [-0.46, 0.27], ...(L === 0 ? [[-0.18, 0.27], [-0.17, 0.283], [-0.14, 0.283], [-0.13, 0.27], [0.13, 0.27], [0.14, 0.283], [0.17, 0.283], [0.18, 0.27]] : []), [0.46, 0.27], [0.5, 0.25], [0.5, 0]], [22, 14, 8][L], 'body');
      if (L < 2) { for (const x of [0.32, 0.88]) k.tube([[x, 1.08, 3.24], [x, 1.12, 3.52], [x, 1.3, 3.8], [x, 1.42, 3.8]], 0.02, L ? 4 : 6, 'steel'); k.box([0.72, 0.93, 3.36], [0.05, 0.27, 0.27], 'steel', { b: 0.01 }); }
    });
    return k;
  };
  D.turret = (L) => {
    const k = new Kit(L), roof = 0.62;
    k.rod([0, -0.02, 0], 'y', 1.09, 0.12, [28, 18, 10][L], 'detail');
    // the welded turret: eight-sided, its roof falling to the front
    const ring = [[0.36, -1.12], [1.1, -0.62], [1.27, 0.1], [1.12, 0.78], [0.62, 1.16]];
    const all = [...ring, ...ring.slice().reverse().map(([x, z]) => [-x, z])];
    k.solid([...all.map(([x, z]) => V(x, 0.03, z)), ...all.map(([x, z]) => V(x * 0.88, z < -0.5 ? 0.46 : 0.54, z * 0.9)), V(0.62, roof, -0.12), V(-0.62, roof, -0.12), V(0.7, roof, 0.5), V(-0.7, roof, 0.5)], 'body', 0.02);
    k.sides((s) => {
      // the wedge of reactive armour on each cheek: an upper and a lower row of blocks meeting in an edge
      const n = L === 2 ? 1 : 4, edge = [[0.42, 0.24, -1.72], [1.5, 0.24, -0.74]], top = [[0.4, 0.5, -1.02], [1.16, 0.53, -0.42]], bot = [[0.42, 0.02, -1.42], [1.36, 0.02, -0.56]], inn = [[0.4, 0.24, -0.98], [1.12, 0.24, -0.4]];
      for (let i = 0; i < n; i++) {
        const g = L === 2 ? 0 : 0.012, a = i / n + g, b = (i + 1) / n - g, q = (E, t) => V(...mix(E[0], E[1], t));
        k.solid([q(edge, a), q(edge, b), q(top, a), q(top, b), q(inn, a), q(inn, b)], 'body', 0.014);
        k.solid([q(edge, a).add(V(0, -0.012, 0.01)), q(edge, b).add(V(0, -0.012, 0.01)), q(bot, a), q(bot, b), q(inn, a).add(V(0, -0.012, 0)), q(inn, b).add(V(0, -0.012, 0))], 'body', 0.014);
        if (L === 0) { const c = q(edge, (a + b) / 2).lerp(q(top, (a + b) / 2), 0.5), u = q(edge, 1).sub(q(edge, 0)).normalize(), m = q(top, 0.5).sub(q(edge, 0.5)).normalize(), N = u.clone().cross(m).normalize(); if (N.y < 0) N.negate(); for (const [x, y] of [[-0.12, -0.15], [0.12, -0.15], [-0.12, 0.15], [0.12, 0.15]]) { const p = c.clone().addScaledVector(u, x).addScaledVector(m, y).addScaledVector(N, 0.004); k.box(p.toArray(), [0.03, 0.02, 0.03], 'detail', { b: 0 }); } }
      }
      // Shtora's red eye beside the gun
      k.at([0.62, 0.36, -1.53], [0, -0.08, 0], () => {
        k.box([0, 0, 0], [0.32, 0.27, 0.24], 'body', { b: 0.02 });
        k.turn([0, 0, -0.1], '-z', [[0, 0.115], [0.035, 0.115], [0.035, 0.095, 'eye'], [0.022, 0]], [18, 12, 7][L], 'gun');
        if (L < 2) k.box([0, 0.15, -0.06], [0.34, 0.02, 0.26], 'body', { b: 0.006 });
      });
      // side armour blocks, then the stowage bins wrapped round the back
      for (const [x, z, a] of [[1.24, -0.18, -0.2], [1.27, 0.22, 0.08]]) k.at([x, 0.28, z], [0, -a, 0], () => k.box([0, 0, 0], [0.12, 0.38, 0.36], 'body', { b: 0.016 }));
      k.solid([V(1.28, 0.06, 0.44), V(1.42, 0.08, 0.48), V(1.3, 0.08, 1.04), V(0.9, 0.08, 1.42), V(0.74, 0.06, 1.2), V(1.12, 0.06, 0.6), V(1.2, 0.5, 0.46), V(1.38, 0.5, 0.5), V(1.26, 0.5, 1.02), V(0.88, 0.5, 1.38), V(0.7, 0.5, 1.12), V(1.05, 0.5, 0.6)], 'body', 0.02);
      if (L < 2) {
        k.box([1.385, 0.36, 0.76], [0.02, 0.07, 0.06], 'steel', { b: 0, r: [0, -0.21, 0] });
        // smoke launchers: two banks of tubes on the flank, over the armour
        k.at([1.16, 0.6, -0.12], [0.35, -0.62, 0], () => { for (let i = 0; i < 6; i++) k.turn([(i % 3) * 0.115 - 0.11, ((i / 3) | 0) * 0.12 - 0.03, 0.02], '-z', [[-0.08, 0], [-0.08, 0.043], [0.17, 0.043], [0.17, 0.034, 'black'], [0.12, 0]], L ? 6 : 10, 'detail'); k.box([0, -0.06, 0.06], [0.36, 0.05, 0.16], 'detail', { b: 0.008 }); });
      }
      // roof blocks
      for (const [x, z, w, d] of L === 2 ? [] : [[0.28, -0.62, 0.3, 0.32], [0.62, -0.5, 0.3, 0.32]]) k.box([x, 0.56 + z * -0.0 - 0.02, z], [w, 0.07, d], 'body', { b: 0.014, r: [0.12, 0, 0] });
    });
    // the bin across the back, the deep wading pipe strapped behind it
    k.box([0, 0.3, 1.34], [1.36, 0.42, 0.42], 'body', { b: 0.02 });
    k.turn([0, 0.42, 1.68], 'x', [[-0.78, 0], [-0.78, 0.125], [-0.7, 0.125], [-0.68, 0.11], [0.7, 0.11], [0.7, 0]], [18, 10, 7][L], 'detail');
    if (L < 2) { for (const x of [-0.45, 0.45]) k.box([x, 0.4, 1.6], [0.04, 0.27, 0.2], 'steel', { b: 0.006 }); k.box([0, 0.515, 1.34], [1.26, 0.02, 0.34], 'body', { b: 0.004 }); roll(k, [0, 0.6, 1.36], 'x', 0.1, 1.1); }
    // the gunner's sight and the thermal camera's box on the left, his round hatch
    k.box([-0.42, 0.66, -0.62], [0.32, 0.24, 0.42], 'body', { b: 0.018 }); k.box([-0.42, 0.67, -0.835], [0.22, 0.14, 0.015], 'glass', { b: 0 });
    if (L < 2) { k.box([-0.42, 0.79, -0.68], [0.38, 0.02, 0.5], 'body', { b: 0.006 }); k.box([-0.8, 0.62, -0.42], [0.26, 0.18, 0.3], 'body', { b: 0.014 }); k.box([-0.8, 0.63, -0.576], [0.17, 0.1, 0.015], 'glass', { b: 0 }); }
    hatch(k, [-0.5, 0.61, 0.16], 0.3, 2, -0.6, 0.6, { h: 0.05 });
    // the commander's cupola: the drum that turns, its glass all round, the searchlight and the 12.7 mm gun on its arm
    hatch(k, [0.5, 0.61, 0.14], 0.36, 5, -1.15, 1.15, { h: 0.16 });
    k.at([0.66, 1.02, -0.22], () => {
      k.box([-0.02, -0.13, 0.26], [0.12, 0.2, 0.36], 'detail', { b: 0.012 }); machineGun(k, 'nsvt');
      if (L < 2) { k.box([-0.2, -0.05, 0.16], [0.16, 0.18, 0.22], 'body', { b: 0.014 }); k.box([-0.2, -0.04, 0.045], [0.11, 0.1, 0.015], 'glass', { b: 0 }); }
    });
    if (L < 2) {
      k.turn([0.16, 0.78, -0.24], '-z', [[-0.07, 0], [-0.05, 0.06], [0.02, 0.085], [0.07, 0.085, 'glass'], [0.07, 0]], L ? 8 : 14, 'gun'); k.rod([0.16, 0.67, -0.22], 'y', 0.025, 0.12, 6, 'gun');
      k.rod([0, 0.86, 1.02], 'y', 0.02, 0.62, L ? 5 : 8, 'body'); k.rod([0, 1.2, 1.02], 'y', 0.036, 0.08, L ? 5 : 8, 'gun');
      aerial(k, [-0.82, 0.5, 0.96], 2.3); for (const s of [-1, 1]) k.box([s * 0.98, 0.53, 0.42], [0.05, 0.09, 0.11], 'steel', { b: 0.01 });
      if (L === 0) { handle(k, [-0.98, 0.52, -0.1], [-0.98, 0.52, 0.16]); handle(k, [0.98, 0.52, -0.1], [0.98, 0.52, 0.16]); handle(k, [-0.12, 0.62, 0.36], [0.12, 0.62, 0.36]); }
    }
    return k;
  };
  D.barrel = (L) => {
    const k = new Kit(L), s = [20, 14, 8][L], m = D.muzzle;
    // the gun's root in its canvas cover, folded where it bends
    k.solid([V(-0.33, -0.19, -0.52), V(0.33, -0.19, -0.52), V(0.34, -0.2, 0.35), V(-0.34, -0.2, 0.35), V(-0.28, 0.2, -0.46), V(0.28, 0.2, -0.46), V(0.32, 0.24, 0.35), V(-0.32, 0.24, 0.35)], 'body', 0.024);
    k.turn([0, 0, 0], '-z', L === 2 ? [[0.4, 0.21], [0.95, 0.13], [0.95, 0.1]] : [[0.44, 0.215], [0.56, 0.2], [0.6, 0.18], [0.68, 0.18], [0.72, 0.155], [0.8, 0.155], [0.84, 0.13], [0.95, 0.13], [0.95, 0.1]], s, 'canvas', { soft: 0.4 });
    const e0 = 2.62, e1 = 3.3;
    k.turn([0, 0, 0], '-z', [[0.9, 0.105], [e0, 0.095], [e0, 0.1], [e0 + 0.06, 0.128], [e1 - 0.08, 0.128], [e1, 0.098], [e1, 0.089], [m - 0.1, 0.08], [m - 0.1, 0.086], [m, 0.086], [m, 0.0625, 'black'], [m - 0.25, 0.06, 'black'], [m - 0.25, 0]], s, 'body');
    if (L < 2) {
      for (const z of L ? [1.6, 4.0] : [1.3, 1.9, 2.5, 3.65, 4.25]) k.turn([0, 0, 0], '-z', [[z - 0.025, 0.09], [z - 0.025, 0.112], [z + 0.025, 0.112], [z + 0.025, 0.09]], s, 'detail');
      k.box([0, 0.1, -m + 0.08], [0.05, 0.05, 0.09], 'gun', { b: 0.006 }); k.turn([0.24, 0.06, -0.48], '-z', [[0, 0.035], [0.1, 0.035, 'black'], [0.06, 0]], L ? 6 : 10, 'gun');
    }
    return k;
  };
  // the wreck: its ammunition went up under the turret and threw it off; it lies on its side across the back
  D.wreck = (path) => {
    const k = new Kit(1), h = D.hull(1, { lost: [2, 3, 9, -4], drums: false });
    arms(D, h); k.add(h); k.add(gear(D, 2, true, { lost: [3, -6] }));
    band(k, path, D.tx, D.tw, D.th); band(k, path.slice(0, 40), -D.tx, D.tw, D.th, 'track', false);
    // the hole it left, black inside
    k.turn([0, 1.39, -0.22], 'y', [[0, 1.16], [0.05, 1.12], [0.05, 0.98], [-0.6, 0.94, 'black'], [-0.6, 0]], 20, 'rust', { soft: 2 });
    k.at([0.5, 1.95, 1.75], [0.22, 2.5, 0.62], () => { k.add(D.turret(1)); k.at(D.trunnion, [-0.08, 0, 0], () => k.add(D.barrel(1))); });
    k.at([2.45, 0.1, 0.6], [0, 0.6, 1.4], () => k.turn([0, 0, 0], 'x', [[-0.18, 0], [-0.18, 0.37, 'track'], [0.18, 0.37, 'body'], [0.18, 0]], 14, 'body'));
    const burn = { body: 'scorch', detail: 'rust', canvas: 'black', olive: 'black', rubber: 'black', glass: 'black', lamp: 'black', eye: 'black', wood: 'black' };
    k.M = k.M.map((m, i) => (m === 'body' ? (Math.sin(k.P[i].x * 2.1 + k.P[i].z * 1.7) + Math.sin(k.P[i].y * 4 + k.P[i].z) > 0.9 ? 'rust' : 'scorch') : burn[m] || m));
    return k;
  };
  return D;
}
