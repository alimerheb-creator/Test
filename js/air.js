// The air and the light over the land, shared by everything that's drawn. Both are worked out per vertex, so on the
// smallest phones they cost next to nothing for each pixel.
//  - the fog takes the colour the sky has in that direction: glowing toward a low sun, cold and blue away from it, so
//    far hills melt into the sky instead of standing in front of it as cut-outs;
//  - materials passed through landLit() stand in the shadow of the hills (see World._bakeLandLight).
import * as THREE from 'three';

// (plain arrays: three.js copies vectors into each material but keeps these, so one change reaches every material)
export const AIR = { sun: new Float32Array(3), glow: new Float32Array(3), cool: new Float32Array(3) };
const own = () => ({ fogSun: { value: AIR.sun }, fogGlow: { value: AIR.glow }, fogCool: { value: AIR.cool } });
Object.assign(THREE.UniformsLib.fog, own());
for (const k in THREE.ShaderLib) { const u = THREE.ShaderLib[k].uniforms; if (u && u.fogColor) Object.assign(u, own()); }

export const AIR_GLSL = `
  uniform vec3 fogSun; uniform vec3 fogGlow; uniform vec3 fogCool;
  vec3 airTint(vec3 c, vec3 d) { return c * (1.0 - fogCool * (0.5 - 0.5 * dot(normalize(d.xz + 1e-5), normalize(fogSun.xz + 1e-5)))); }
  vec3 airAt(vec3 c, vec3 d) { float s = max(dot(d, fogSun), 0.0); return airTint(c, d) + fogGlow * (pow(s, 48.0) * 0.4 + pow(s, 5.0) * 0.14); }`;

const C = THREE.ShaderChunk, plain = { v: C.fog_vertex, pv: C.fog_pars_vertex, f: C.fog_fragment, pf: C.fog_pars_fragment };
// (a scene with exponential fog, the mission films', keeps three.js's own)
const either = (air, old) => `\n#if defined( USE_FOG ) && ! defined( FOG_EXP2 )\n${air}\n#else\n${old}\n#endif\n`;
// FOG_FRAG: for big flat triangles (the sea), worked out for each pixel
C.fog_pars_vertex = either(`varying float vFogDepth;
  #ifdef FOG_FRAG
    varying vec3 vFogDir;
  #else
    uniform vec3 fogColor; varying vec3 vFogCol; ${AIR_GLSL}
  #endif`, plain.pv) + `
#ifdef LAND_LIGHT
  uniform sampler2D tLandL; uniform vec4 uLandR; varying vec2 vLandL;
#endif`;
C.fog_vertex = either(`vFogDepth = - mvPosition.z;
  #ifdef FOG_FRAG
    vFogDir = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
  #else
    vFogCol = airAt( fogColor, normalize( ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz ) );
  #endif`, plain.v) + `
#ifdef LAND_LIGHT
  {
    vec3 lwp = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz + cameraPosition;
    vec2 ll = texture2D( tLandL, ( lwp.xz - uLandR.xy ) * uLandR.zw ).rg;
    vLandL = vec2( smoothstep( -6.0, 1.5, lwp.y - ll.r ), ll.g );
  }
#endif`;
C.fog_pars_fragment = either(`varying float vFogDepth; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar;
  #ifdef FOG_FRAG
    varying vec3 vFogDir; ${AIR_GLSL}
    #define AIR_COLOR airAt( fogColor, normalize( vFogDir ) )
  #else
    varying vec3 vFogCol;
    #define AIR_COLOR vFogCol
  #endif`, plain.pf);
// the fog goes in before the tone mapping, the way the sky does (on the way to the screen it was left out of it)
C.tonemapping_fragment = `
#if defined( USE_FOG ) && ! defined( FOG_EXP2 )
  #ifndef FOG_DONE
  #define FOG_DONE
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, AIR_COLOR, smoothstep( fogNear, fogFar, vFogDepth ) );
#endif
` + C.tonemapping_fragment;
C.fog_fragment = either(`#ifndef FOG_DONE
    gl_FragColor.rgb = mix( gl_FragColor.rgb, linearToOutputTexel( vec4( AIR_COLOR, 1.0 ) ).rgb, smoothstep( fogNear, fogFar, vFogDepth ) );
  #endif`, plain.f);
C.lights_pars_begin = `#ifdef LAND_LIGHT\n  varying vec2 vLandL; uniform float uLandGain;\n#endif\n` + C.lights_pars_begin;
C.lights_fragment_begin = C.lights_fragment_begin
  .replace('getDirectionalLightInfo( directionalLight, directLight );', '$&\n#ifdef LAND_LIGHT\n  directLight.color *= vLandL.x * uLandGain;\n#endif')
  + '\n#if defined( LAND_LIGHT ) && defined( RE_IndirectDiffuse )\n  irradiance *= vLandL.y;\n#endif\n';

// (ground, things: how strongly the sun lights the land and what stands on it. A low sun only grazes the ground but
// hits the trees full in the face: evened out a little, as a camera's exposure would)
export const LAND = { map: { value: null }, rect: { value: new THREE.Vector4(-1, -1, 0.5, 0.5) }, ground: { value: 1 }, things: { value: 1 } };
// for a material's onBeforeCompile: lit by the sun only where the hills let it through
export function landLit(sh, ground = false) {
  sh.uniforms.tLandL = LAND.map; sh.uniforms.uLandR = LAND.rect; sh.uniforms.uLandGain = ground === true ? LAND.ground : LAND.things;
  sh.vertexShader = '#define LAND_LIGHT\n' + sh.vertexShader;
  sh.fragmentShader = '#define LAND_LIGHT\n' + sh.fragmentShader;
}
// the scene's fog colour goes to the shaders as it is (it's mixed in before the picture is converted for the screen)
export function linearFog(fog) { fog.color.getRGB = function (t) { t.r = this.r; t.g = this.g; t.b = this.b; return t; }; return fog; }
