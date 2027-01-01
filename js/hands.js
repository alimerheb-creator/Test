// The hands that hold the guns in first person: one glove (glove.js), bent round whatever it holds. The left hand is the
// right one mirrored. Worn with a uniform that has no gloves, the same mesh is drawn in to the bare skin.
import * as THREE from 'three';
import { GLOVE } from './glove.js';

let D = null;
function data() {
  if (D) return D;
  const raw = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
  const n = GLOVE.n, pos = new Int16Array(raw(GLOVE.pos)), off = new Int8Array(raw(GLOVE.bare)), glove = new Float32Array(n * 3), bare = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) { glove[i] = pos[i] * GLOVE.size; bare[i] = glove[i] + off[i] * GLOVE.bareSize; }
  const nor = new Int8Array(raw(GLOVE.nor)), u = new Uint16Array(raw(GLOVE.uv)), idx = new Uint16Array(raw(GLOVE.idx)), uv = new Float32Array(n * 2), back = new Uint16Array(idx.length);
  for (let i = 0; i < n * 2; i++) uv[i] = u[i] / 65535;
  for (let i = 0; i < idx.length; i += 3) { back[i] = idx[i]; back[i + 1] = idx[i + 2]; back[i + 2] = idx[i + 1]; }
  D = { n, glove, bare, nor, bone: new Uint8Array(raw(GLOVE.bone)), w: new Uint8Array(raw(GLOVE.w)), uv: new THREE.BufferAttribute(uv, 2), idx: [new THREE.BufferAttribute(idx, 1), new THREE.BufferAttribute(back, 1)], grips: {} };
  // each bone as a turn and a place, so that one grip can change into another
  const m = new THREE.Matrix4(), s = new THREE.Vector3();
  for (const [k, g] of Object.entries(GLOVE.grips)) {
    D.grips[k] = [];
    for (let b = 0; b < 16; b++) {
      const a = g.slice(b * 12, b * 12 + 12), q = new THREE.Quaternion(), p = new THREE.Vector3();
      m.set(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8], a[9], a[10], a[11], 0, 0, 0, 1).decompose(p, q, s); D.grips[k].push({ q, p, m: m.elements.slice() });
    }
  }
  return D;
}

let bare = false;
export const setBareHands = (v) => { bare = !!v; };

// One hand. bend(a, b, t): from grip a toward grip b. wrist: where the sleeve begins, in the hand's own frame
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), B = new Float32Array(192);
export class Hand extends THREE.Mesh {
  constructor(mat, left, grip) {
    const d = data(), geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(d.n * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(d.n * 3), 3));
    geo.setAttribute('uv', d.uv); geo.setIndex(d.idx[left ? 1 : 0]);
    super(geo, mat);
    this.left = left; this.wrist = new THREE.Vector3(); this.now = [null, null, 0, false];
    this.frustumCulled = false;
    this.bend(grip);
  }
  // (a copy is a still of it: the armory's picture of a gun)
  clone() { return new THREE.Mesh(this.geometry, this.material).copy(this, false); }
  bend(a, b = a, t = 0) {
    t = Math.round(t * 50) / 50; if (t <= 0) b = a; else if (t >= 1) { a = b; t = 0; } else if (a === b) t = 0;
    const w0 = this.now; if (w0[0] === a && w0[1] === b && w0[2] === t && w0[3] === bare) return; w0[0] = a; w0[1] = b; w0[2] = t; w0[3] = bare;
    const d = data(), A = d.grips[a], E = d.grips[b], src = bare ? d.bare : d.glove, pos = this.geometry.attributes.position, nor = this.geometry.attributes.normal, P = pos.array, N = nor.array, sx = this.left ? -1 : 1;
    for (let i = 0; i < 16; i++) {
      // (between two grips each joint goes straight from place to place, the bone turning as it goes)
      const e = t ? _m.compose(_p.lerpVectors(A[i].p, E[i].p, t), _q.slerpQuaternions(A[i].q, E[i].q, t), _one).elements : A[i].m, o = i * 12;
      B[o] = e[0]; B[o + 1] = e[4]; B[o + 2] = e[8]; B[o + 3] = e[12]; B[o + 4] = e[1]; B[o + 5] = e[5]; B[o + 6] = e[9]; B[o + 7] = e[13]; B[o + 8] = e[2]; B[o + 9] = e[6]; B[o + 10] = e[10]; B[o + 11] = e[14];
    }
    for (let i = 0, j = 0, k = 0; i < d.n; i++, j += 3, k += 4) {
      const x = src[j], y = src[j + 1], z = src[j + 2], u = d.nor[j], v = d.nor[j + 1], w = d.nor[j + 2];
      let X = 0, Y = 0, Z = 0, U = 0, V = 0, W = 0;
      for (let c = 0; c < 4; c++) {
        const f = d.w[k + c] / 255; if (!f) continue; const o = d.bone[k + c] * 12;
        X += f * (B[o] * x + B[o + 1] * y + B[o + 2] * z + B[o + 3]); Y += f * (B[o + 4] * x + B[o + 5] * y + B[o + 6] * z + B[o + 7]); Z += f * (B[o + 8] * x + B[o + 9] * y + B[o + 10] * z + B[o + 11]);
        U += f * (B[o] * u + B[o + 1] * v + B[o + 2] * w); V += f * (B[o + 4] * u + B[o + 5] * v + B[o + 6] * w); W += f * (B[o + 8] * u + B[o + 9] * v + B[o + 10] * w);
      }
      const l = Math.hypot(U, V, W) || 1;
      P[j] = X * sx; P[j + 1] = Y; P[j + 2] = Z; N[j] = U / l * sx; N[j + 1] = V / l; N[j + 2] = W / l;
    }
    pos.needsUpdate = nor.needsUpdate = true;
    const y = -0.046, z = -0.002; this.wrist.set((B[1] * y + B[2] * z + B[3]) * sx, B[5] * y + B[6] * z + B[7], B[9] * y + B[10] * z + B[11]);
  }
}
