// GPU-instanced grass that follows the camera. Each tuft keeps a fixed offset inside a square
// tile; the vertex shader wraps it to the copy nearest the camera and seats it on the terrain
// using a height/density texture, so nothing is updated on the CPU per frame.
import * as THREE from 'three';
import { PLAY_HALF } from './config.js';

import { fbm2, smoothstep } from './util.js';

export const GRASS_MAX = 20000;
const PER_M2 = 1.7;

export class Grass {
  constructor(game) {
    this.game = game;
    const w = game.world;
    // Height (r), grass density (g), tallness (b) and dryness (a) sampled over the play area (coarser on big maps)
    const HALF = Math.max(280, PLAY_HALF + 40);
    const STEP = Math.max(2.5, (HALF * 2) / 460);
    const M = Math.round((HALF * 2) / STEP) + 1;
    const data = new Float32Array(M * M * 4);
    for (let j = 0; j < M; j++) {
      const z = -HALF + j * STEP;
      for (let i = 0; i < M; i++) {
        const x = -HALF + i * STEP;
        const k = (j * M + i) * 4;
        data[k] = w.heightAt(x, z);
        const d = data[k + 1] = w.grassDensity(x, z);
        // how much of it stands tall (only in the middle of thick grass), and how much of it is dry
        if (d > 0.4) data[k + 2] = smoothstep(0.0, 0.34, fbm2(x * 0.045 - 13, z * 0.045 + 31, 2)) * smoothstep(0.4, 0.75, d) * 0.85;
        if (d > 0) data[k + 3] = smoothstep(-0.25, 0.35, fbm2(x * 0.02 + 71, z * 0.02 + 5, 2));
      }
    }
    const heightTex = new THREE.DataTexture(data, M, M, THREE.RGBAFormat, THREE.FloatType);
    heightTex.minFilter = heightTex.magFilter = THREE.NearestFilter;
    heightTex.needsUpdate = true;

    // A bit of lawn, about a metre across: four thin cards standing apart, each turned its own way, so nothing shows as
    // a cross or a clump. Each is one across and one high; the vertex shader gives it the size and the picture of its
    // kind (see blades() in tools/photos.py: tall green and tall dry on the upper half, and in strips under them the
    // short lawn and the poor one with dandelions, two of each side by side)
    const geo = new THREE.InstancedBufferGeometry();
    const pos = [], uv = [], nor = [], card = [], idx = [];
    for (let k = 0; k < 4; k++) {
      for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) {
        pos.push(x, y, y * 0.1); uv.push(x + 0.5, y); nor.push(0, 1, 0);
        card.push((k % 2 - 0.5) * 0.52 + (k > 1 ? 0.13 : -0.13), ((k >> 1) - 0.5) * 0.52 + (k % 2 ? -0.13 : 0.13), k * 0.785 + 0.3, k * 0.237);
      }
      idx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('aCard', new THREE.Float32BufferAttribute(card, 4)); // where it stands, its turn, its own chance
    geo.setIndex(idx);
    const offs = new Float32Array(GRASS_MAX * 3);
    for (let i = 0; i < GRASS_MAX; i++) {
      offs[i * 3] = Math.random();
      offs[i * 3 + 1] = Math.random();
      offs[i * 3 + 2] = Math.random();
    }
    geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(offs, 3));
    geo.instanceCount = 0;

    this.uniforms = {
      uCenter: { value: new THREE.Vector2() },
      uSize: { value: 60 },
      uTime: { value: 0 },
      uHeight: { value: heightTex },
      uHalf: { value: HALF },
      uStep: { value: STEP },
      uM: { value: M },
    };
    const mat = new THREE.MeshLambertMaterial({
      map: game.world.tex.grass, alphaTest: 0.43, side: THREE.DoubleSide, color: 0xc6c884,
    });
    const U = this.uniforms;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, U);
      const L = game.world.lightU();
      shader.uniforms.uSunDirW = L.sunDir; shader.uniforms.uSunCol = L.sunCol;
      // blades lit through from behind when you look toward the sun
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSunDirW; uniform vec3 uSunCol;')
        .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * uSunCol * 0.2 * pow(max(dot(normalize(-vViewPosition), normalize((viewMatrix * vec4(uSunDirW, 0.0)).xyz)), 0.0), 4.0);\n#include <opaque_fragment>');
      // both sides of a blade face the sky (double-sided cards would otherwise turn their backs black)
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n          normal = normalize( vNormal );');
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n          diffuseColor.rgb *= vTint;').replace('#include <common>', '#include <common>\nvarying vec3 vTint;');
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec3 aOff; attribute vec4 aCard; varying vec3 vTint;
          uniform vec2 uCenter; uniform float uSize; uniform float uTime;
          uniform sampler2D uHeight; uniform float uHalf; uniform float uStep; uniform float uM;
          vec4 grassSample(vec2 p) {
            vec2 g = clamp((p + uHalf) / uStep, vec2(0.0), vec2(uM - 1.001));
            vec2 i = floor(g); vec2 f = g - i; float t = 1.0 / uM;
            vec4 a = texture2D(uHeight, (i + vec2(0.5, 0.5)) * t), b = texture2D(uHeight, (i + vec2(1.5, 0.5)) * t);
            vec4 c = texture2D(uHeight, (i + vec2(0.5, 1.5)) * t), d = texture2D(uHeight, (i + vec2(1.5, 1.5)) * t);
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace('#include <begin_vertex>', `
          float turn = aOff.z * 43.98, tc = cos(turn), ts = sin(turn);
          vec2 base = aOff.xy * uSize;
          vec2 wp = base + floor((uCenter - base) / uSize + 0.5) * uSize;
          wp += mat2(tc, -ts, ts, tc) * aCard.xy;
          float r = fract(aOff.z + aCard.w), r2 = fract(r * 91.7), r3 = fract(r * 417.3), dist = length(wp - uCenter);
          vec3 transformed = vec3(0.0, -1e4, 0.0); vTint = vec3(1.0);
          // (past the edge, and where there's none, the four look-ups are saved)
          if (dist < uSize * 0.5 && abs(wp.x) < uHalf && abs(wp.y) < uHalf) {
            vec4 hs = grassSample(wp);
            // thinner and lower toward the bare ground, and sinking into it far off
            float grown = smoothstep(0.0, 0.3, hs.y - r) * (1.0 - smoothstep(uSize * 0.32, uSize * 0.5, dist));
            if (grown > 0.02) {
              bool tall = hs.z > r2;
              float dry = step(r3, tall ? hs.w * 0.75 : 0.08 + hs.w * 0.4);
              vec2 size = tall ? vec2(0.6, 0.45 + r2 * 0.55) : vec2(0.5 + r2 * 0.25, 0.17 + 0.19 * fract(r * 7.13));
              size *= vec2(0.5, 0.3) + vec2(0.5, 0.7) * grown;
              vMapUv = tall ? vec2((uv.x * 0.96 + 0.02 + dry) * 0.5, 0.505 + uv.y * 0.49) : vec2((uv.x + mod(floor(r2 * 23.0), 2.0)) * 0.5, (uv.y * 0.95 + 0.025 + 1.0 - dry) * 0.25);
              float ang = turn + aCard.z, cs = cos(ang), sn = sin(ang);
              transformed = position * vec3(size.x, size.y, size.x);
              transformed.xz = mat2(cs, -sn, sn, cs) * transformed.xz;
              float sway = (sin(uTime * 1.6 + wp.x * 0.13 + wp.y * 0.09) * 0.16 + sin(uTime * 3.3 + wp.x * 0.6) * 0.05) * uv.y * size.y;
              transformed += vec3(wp.x + sway, hs.x - 0.02, wp.y + sway * 0.5);
              vTint = mix(vec3(0.86, 0.95, 0.8), vec3(1.12, 1.0, 0.74), clamp(hs.w * 0.7 + r2 * 0.3, 0.0, 1.0)) * (0.82 + 0.18 * uv.y) * (0.88 + r3 * 0.2);
            }
          }`);
    };
    mat.customProgramCacheKey = () => 'grass';
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    this.geo = geo;
    game.scene.add(this.mesh);
  }

  setCount(count) {
    count = Math.min(GRASS_MAX, Math.max(0, count | 0));
    this.geo.instanceCount = count;
    this.mesh.visible = count > 0;
    // the more of it, the farther it reaches
    this.uniforms.uSize.value = count > 0 ? Math.sqrt(count / PER_M2) : 60;
  }

  update(camPos, time) {
    this.uniforms.uCenter.value.set(camPos.x, camPos.z);
    this.uniforms.uTime.value = time;
  }
}
