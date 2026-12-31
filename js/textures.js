// Procedural canvas textures (albedo + normal maps) and a world-space UV material,
// so the game ships without any image assets.
import * as THREE from 'three';
import { PHOTOS } from './photos.js';
import { PROPS } from './props.js';
import { hash2 } from './util.js';

// Tileable value noise with integer period p
function pnoise(x, y, p) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const w = (v) => ((v % p) + p) % p;
  const a = hash2(w(ix), w(iy)), b = hash2(w(ix + 1), w(iy));
  const c = hash2(w(ix), w(iy + 1)), d = hash2(w(ix + 1), w(iy + 1));
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy; // 0..1
}

function pfbm(u, v, base, oct) {
  let s = 0, a = 0.5, n = 0, f = base;
  for (let i = 0; i < oct; i++) {
    s += pnoise(u * f + i * 3.1, v * f + i * 7.7, f) * a;
    n += a; a *= 0.5; f *= 2;
  }
  return s / n;
}

// Build a height field once, then derive albedo and a tangent-space normal map from it.
function heightField(size, fn) {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = fn(x / size, y / size, x, y);
  return h;
}

function canvasFrom(size, fill) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const d = img.data;
  const out = [0, 0, 0, 255];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      out[3] = 255;
      fill(x, y, out);
      const i = (y * size + x) * 4;
      d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2]; d[i + 3] = out[3];
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function normalCanvas(size, h, strength) {
  return canvasFrom(size, (x, y, o) => {
    const l = h[y * size + ((x - 1 + size) % size)], r = h[y * size + ((x + 1) % size)];
    const u = h[((y - 1 + size) % size) * size + x], d = h[((y + 1) % size) * size + x];
    let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1;
    const len = Math.hypot(nx, ny, nz);
    nx /= len; ny /= len; nz /= len;
    o[0] = (nx * 0.5 + 0.5) * 255; o[1] = (ny * 0.5 + 0.5) * 255; o[2] = (nz * 0.5 + 0.5) * 255;
  });
}

function tex(canvas, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = sharp;
  made.push(t);
  return t;
}

// How sharp surfaces stay when you look along them (a road into the distance). It costs a lot: at 16 the ground takes
// about twice as long to draw as at 2, so each graphics setting has its own (`aniso` in QUALITY)
let sharp = 16;
const made = [];
export function setTextureSharpness(n) {
  sharp = n;
  for (const t of made) if (t.anisotropy !== n) { t.anisotropy = n; if (t.version > 0) t.needsUpdate = true; }
}

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

// The photographs (see photos.js), read in once while the game loads. big: how many pixels across they may be: less on
// the lower settings, for the memory they take
const photo = {};
export async function loadPhotos(hi) {
  const big = hi ? 1024 : 512, all = Object.entries(PHOTOS);
  for (const [k, p] of Object.entries(PROPS)) all.push(['prop:' + k, p.map], ['prop:' + k + 'N', p.nor]);
  await Promise.all(all.map(([k, url]) => new Promise((done) => {
    const im = new Image();
    im.onload = () => {
      photo[k] = im;
      if (im.width > big) {
        const c = photo[k] = document.createElement('canvas'); c.width = c.height = big;
        c.getContext('2d').drawImage(im, 0, 0, big, big);
      }
      done();
    };
    im.onerror = () => done();
    im.src = url;
  })));
}
export const propTexture = (k, bumps = false) => photoTex('prop:' + k + (bumps ? 'N' : ''), !bumps);

// A cut-out picture of leaves, needles or grass. heart: a colour for its bottom-left corner, made solid (the trees' dark
// insides are coloured from it). Seen from afar a cut-out gets thinner and thinner as its edges blur away, so every
// smaller size of it is made here to cover as much as the full one
export function leafTexture(k, heart = null) {
  const src = photo[k], n = src ? src.width : 4, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (src) x.drawImage(src, 0, 0); else { x.fillStyle = '#4d6038'; x.fillRect(0, 0, 4, 4); }
  if (heart) { x.fillStyle = heart; x.fillRect(0, n - n * 0.09, n * 0.09, n * 0.09); }
  const im = x.getImageData(0, 0, n, n).data;
  let cur = new Uint8Array(n * n * 4), size = n;
  for (let y = 0; y < n; y++) cur.set(im.subarray((n - 1 - y) * n * 4, (n - y) * n * 4), y * n * 4);
  const CUT = 110, cover = (a, k2) => { let q = 0; for (let i = 3; i < a.length; i += 4) if (a[i] * k2 > CUT) q++; return q / (a.length / 4); };
  const want = cover(cur, 1), mips = [{ data: cur, width: n, height: n }];
  while (size > 1) {
    const h = size >> 1, out = new Uint8Array(h * h * 4);
    for (let y = 0; y < h; y++) for (let u = 0; u < h; u++) {
      const a = (y * 2 * size + u * 2) * 4, b = a + 4, d = a + size * 4, e = d + 4, o = (y * h + u) * 4;
      for (let q = 0; q < 4; q++) out[o + q] = (cur[a + q] + cur[b + q] + cur[d + q] + cur[e + q] + 2) >> 2;
    }
    let lo = 1, hi = 4;
    for (let q = 0; q < 7; q++) { const m = (lo + hi) / 2; if (cover(out, m) < want) lo = m; else hi = m; }
    const shown = out.slice(); for (let i = 3; i < shown.length; i += 4) shown[i] = Math.min(255, shown[i] * lo);
    mips.push({ data: shown, width: h, height: h }); cur = out; size = h;
  }
  const t = new THREE.DataTexture(mips[0].data, n, n, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.mipmaps = mips; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
export function photoTex(k, srgb = true) {
  let src = photo[k];
  if (!src) { src = document.createElement('canvas'); src.width = src.height = 4; const x = src.getContext('2d'); x.fillStyle = srgb ? '#c4c0b8' : '#8080ff'; x.fillRect(0, 0, 4, 4); }
  return tex(src, srgb);
}

export function makeTextures() {
  const S = 256;
  const surf = {};
  for (const k of Object.keys(PHOTOS)) if (!['spray', 'leaves', 'blades', 'bark'].includes(k)) surf[k] = photoTex(k, !k.endsWith('N'));

  // Radial glow for muzzle flashes and fire particles
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 128;
  const gg = glowCanvas.getContext('2d');
  const grad = gg.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,230,1)');
  grad.addColorStop(0.25, 'rgba(255,200,90,0.9)');
  grad.addColorStop(0.6, 'rgba(255,120,30,0.25)');
  grad.addColorStop(1, 'rgba(255,90,0,0)');
  gg.fillStyle = grad;
  gg.fillRect(0, 0, 128, 128);
  gg.globalCompositeOperation = 'lighter';
  gg.strokeStyle = 'rgba(255,220,150,0.55)';
  gg.lineWidth = 5;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI + 0.3;
    gg.beginPath();
    gg.moveTo(64 - Math.cos(a) * 60, 64 - Math.sin(a) * 60);
    gg.lineTo(64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60);
    gg.stroke();
  }
  const glow = new THREE.CanvasTexture(glowCanvas);
  glow.colorSpace = THREE.SRGBColorSpace;

  // Billowing smoke puff (white, alpha carries the shape; tinted per particle)
  const P = 128;
  const smoke = new THREE.CanvasTexture(canvasFrom(P, (x, y, o) => {
    const dx = (x + 0.5) / P - 0.5, dy = (y + 0.5) / P - 0.5;
    const r = Math.hypot(dx, dy) * 2;
    const n = pfbm(x / P, y / P, 4, 4);
    const a = Math.max(0, 1 - r * (1.05 + (0.5 - n) * 0.9));
    o[0] = o[1] = o[2] = clamp255(200 + n * 55);
    o[3] = clamp255(Math.pow(a, 1.4) * 255 * (0.55 + n * 0.6));
  }));
  smoke.colorSpace = THREE.SRGBColorSpace;

  // Grass blades on a transparent card
  const grass = leafTexture('blades');

  // Grime for painted armour: mottled fading, streaks running down, and specks of chipped paint
  const grime = tex(canvasFrom(128, (x, y, o) => {
    const u = x / 128, v = y / 128;
    let b = 0.55 + (pfbm(u, v, 4, 4) - 0.5) * 0.7 + (pfbm(u * 0.25, v * 3, 8, 3) - 0.5) * 0.35;
    if (hash2(x * 3 + 11, y * 5 + 7) > 0.985) b += 0.35;
    o[0] = o[1] = o[2] = clamp255(b * 255);
  }), false);

  // (the grass blades standing on the ground are `grass`; the photo of grassy ground is `turf`)
  const { grass: turf, ...rest } = surf;
  return { ...rest, turf, glow, smoke, grass, grime };
}

// Fine surface grain for the weapon in your hands (UVs in metres, one tile every 8 cm): bead-blasted steel with
// polished wear where hands rub it, and stippled polymer. Normal maps plus roughness maps (in the green channel)
let GUN_TEX = null;
export function gunTextures() {
  if (GUN_TEX) return GUN_TEX;
  const S = 128;
  const grain = (x, y) => hash2(x * 7 + 3, y * 13 + 1);
  const mh = heightField(S, (u, v, x, y) => pfbm(u, v, 8, 3) * 0.5 + grain(x, y) * 0.35);
  const wear = heightField(S, (u, v) => pfbm(u + 0.37, v + 0.71, 3, 4));
  const ph = heightField(S, (u, v, x, y) => pnoise(u * 42, v * 42, 42) * 0.7 + grain(x, y) * 0.3);
  const rough = (h, lo, hi) => tex(canvasFrom(S, (x, y, o) => { const r = clamp255((lo + (hi - lo) * h(x, y)) * 255); o[0] = o[1] = o[2] = r; }), false);
  GUN_TEX = {
    metalN: tex(normalCanvas(S, mh, 1.6), false),
    metalR: rough((x, y) => Math.min(1, Math.max(0, (wear[y * S + x] - 0.3) * 2.2)) * 0.8 + grain(x, y) * 0.2, 0.28, 0.62),
    polyN: tex(normalCanvas(S, ph, 2.4), false),
    polyR: rough((x, y) => ph[y * S + x], 0.62, 0.86),
  };
  return GUN_TEX;
}

// The cloth of the sleeves in your view: soft blotches of sand, khaki, brown and olive (an arid camouflage of our
// own) over a fine twill weave, tiling; and a normal map of the weave and the cloth's creases
let CAMO_TEX = null;
export function camoTextures() {
  if (CAMO_TEX) return CAMO_TEX;
  const S = 256;
  const cols = [[150, 134, 102], [121, 108, 81], [92, 80, 60], [101, 102, 74]];
  const a = heightField(S, (u, v) => pfbm(u, v, 4, 4));
  const b = heightField(S, (u, v) => pfbm(u + 0.53, v + 0.19, 6, 3));
  const weave = (x, y) => ((x + y) % 4 < 2 ? 0.55 : 0) + hash2(x * 3 + 1, y * 5 + 2) * 0.45;
  const map = tex(canvasFrom(S, (x, y, o) => {
    const i = y * S + x, A = a[i], B = b[i];
    let c = cols[0];
    if (A > 0.55) c = cols[2]; else if (A > 0.47) c = cols[1];
    if (B > 0.58) c = cols[3];
    const w = 0.9 + weave(x, y) * 0.14;
    o[0] = clamp255(c[0] * w); o[1] = clamp255(c[1] * w); o[2] = clamp255(c[2] * w);
  }));
  const h = heightField(S, (u, v, x, y) => weave(x, y) * 0.35 + pfbm(u, v * 0.5, 3, 3) * 0.9);
  CAMO_TEX = { map, normal: tex(normalCanvas(S, h, 1.4), false) };
  return CAMO_TEX;
}

// MeshStandardMaterial whose texture coordinates come from world position (triplanar-lite),
// so scaled instanced boxes keep a consistent texel density. Supports a matching normal map.
// brick: { map, normalMap, noise }: on upright faces the plaster has come off in places and the bricks show, with grime
// running down the rest
export function worldUVMaterial({ map, normalMap = null, normalScale = 1, scale = 0.25, color = 0xffffff, roughness = 0.92, metalness = 0, brick = null }) {
  const m = new THREE.MeshStandardMaterial({ map, color, roughness, metalness });
  if (normalMap) {
    m.normalMap = normalMap;
    m.normalScale.set(normalScale, normalScale);
  }
  m.userData.uvScale = { value: scale };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uvScale = m.userData.uvScale;
    if (brick) { shader.uniforms.uBrick = { value: brick.map }; shader.uniforms.uBrickN = { value: brick.normalMap }; shader.uniforms.uNoise = { value: brick.noise }; }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWUv;' + (brick ? ' varying float vUpright;' : ''))
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wuvP = vec4(transformed, 1.0);
        vec3 wuvN = normal;
        #ifdef USE_INSTANCING
          wuvP = instanceMatrix * wuvP;
          wuvN = mat3(instanceMatrix) * wuvN;
        #endif
        wuvP = modelMatrix * wuvP;
        wuvN = abs(normalize(mat3(modelMatrix) * wuvN + vec3(1e-5)));
        vWUv = wuvN.x > 0.5 ? wuvP.zy : (wuvN.y > 0.5 ? wuvP.xz : wuvP.xy);` + (brick ? ' vUpright = 1.0 - step(0.5, wuvN.y);' : ''));
    let frag = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWUv;\nuniform float uvScale;')
      .replace('#include <map_fragment>', `
        vec4 sampledDiffuseColor = texture2D( map, vWUv * uvScale );
        diffuseColor *= sampledDiffuseColor;`);
    if (brick) {
      frag = frag
        .replace('uniform float uvScale;', `uniform float uvScale; varying float vUpright; uniform sampler2D uBrick; uniform sampler2D uBrickN; uniform sampler2D uNoise;
          float bN(vec2 p){ vec2 i = floor(p), f = p - i; return texture2D(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0).r; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float bare = 0.0; vec2 bUv = vWUv * 0.36, bDx = dFdx(bUv), bDy = dFdy(bUv);
          if (vUpright > 0.5) {
            // rain-washed dirt in streaks, and darker toward the bigger patches
            float run = bN(vec2(vWUv.x * 3.1, vWUv.y * 0.18 + 9.0));
            diffuseColor.rgb *= 0.72 + 0.28 * smoothstep(0.8, 0.3, run);
            float off = bN(vWUv * 0.21 + 13.0) * 0.62 + bN(vWUv * 0.9 + 3.0) * 0.3;
            if (off > 0.53) { // (the ragged edge is worked out only where there's a chance of one)
              off += bN(vWUv * 6.3) * 0.096 + bN(vWUv * 17.0) * 0.064;
              bare = smoothstep(0.715, 0.735, off);
              // the plaster's broken edge: a pale lip, and its shadow on the bricks just under it
              diffuseColor.rgb *= 1.0 + 0.1 * smoothstep(0.69, 0.712, off) * (1.0 - bare);
              if (bare > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, textureGrad(uBrick, bUv, bDx, bDy).rgb * (0.55 + 0.45 * smoothstep(0.725, 0.78, off)), bare);
            }
          }`);
    }
    if (normalMap) {
      frag = frag
        .replace('#include <normal_fragment_begin>', 'vec2 wuvNm = vWUv * uvScale;\n' + THREE.ShaderChunk.normal_fragment_begin.replaceAll('vNormalMapUv', 'wuvNm'))
        .replace('#include <normal_fragment_maps>', (brick ? THREE.ShaderChunk.normal_fragment_maps.replace('texture2D( normalMap, vNormalMapUv ).xyz', '(bare > 0.5 ? textureGrad(uBrickN, bUv, bDx, bDy) : texture2D(normalMap, wuvNm)).xyz') : THREE.ShaderChunk.normal_fragment_maps).replaceAll('vNormalMapUv', 'wuvNm'));
    }
    shader.fragmentShader = frag;
  };
  m.customProgramCacheKey = () => (normalMap ? 'worlduv-n' : 'worlduv') + (brick ? '-brick' : '');
  return m;
}

// Weathered painted steel for ships and other big vehicles (mods call it through game.weatherMaterial): grime
// mottling, rust streaks running down the sides from the deck edge and the fittings, welded plate seams on the
// sides, a dark stain along the waterline (model y = 0) and a non-skid look on the decks; worked out in the model's
// own space so it moves with it. o: { scale (1 = plates and streaks for a ship), rust (0..1), waterline: true }
export function weatherMaterial(m, grime, o = {}) {
  if (!grime || m.userData.weathered) return m;
  m.userData.weathered = true;
  const S = o.scale ?? 1, rust = o.rust ?? 0.6, wl = o.waterline !== false;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.wGrime = { value: grime };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = position; vWN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform sampler2D wGrime;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 wn = normalize(vWN), aw = abs(wn) + 1e-4; aw /= aw.x + aw.y + aw.z;
        float wS = ${S.toFixed(3)};
        float gn = texture2D(wGrime, vWP.zy * 0.11 * wS).r * aw.x + texture2D(wGrime, vWP.xz * 0.11 * wS).r * aw.y + texture2D(wGrime, vWP.xy * 0.11 * wS).r * aw.z;
        diffuseColor.rgb *= 0.8 + 0.42 * gn;
        float sideF = 1.0 - aw.y;
        // rust weeping down the sides
        float st = texture2D(wGrime, vec2((vWP.z + vWP.x * 0.7) * 0.6 * wS, vWP.y * 0.035 * wS)).r;
        float streak = smoothstep(0.6, 0.92, st) * sideF;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.82, 0.6, 0.44), streak * ${rust.toFixed(3)});
        // the seams between the plates: horizontal strakes and vertical frames
        float sy = fract(vWP.y / (1.3 / wS)), sz = fract((aw.x > aw.z ? vWP.z : vWP.x) / (2.6 / wS));
        float seam = max(1.0 - smoothstep(0.0, 0.02, min(sy, 1.0 - sy)), 1.0 - smoothstep(0.0, 0.01, min(sz, 1.0 - sz))) * sideF;
        diffuseColor.rgb *= 1.0 - seam * 0.13;
        ${wl ? '// the waterline: a band of dark green-brown grime just above it\n        float wlb = smoothstep(-0.1, 0.05, vWP.y) * (1.0 - smoothstep(0.05, 0.75, vWP.y)) * sideF;\n        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.15, 0.11), wlb * 0.45);' : ''}
        // decks: darker non-skid, worn lighter where the crew walk
        float deckF = smoothstep(0.6, 0.9, wn.y);
        diffuseColor.rgb *= mix(1.0, 0.82 + 0.3 * texture2D(wGrime, vWP.xz * 0.5 * wS).r, deckF);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (1.2 - 0.35 * gn), 0.25, 1.0);');
  };
  const key = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
  m.customProgramCacheKey = () => (key ? key() : '') + '|weather' + S + rust + wl;
  m.needsUpdate = true;
  return m;
}
