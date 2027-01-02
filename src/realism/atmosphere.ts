import * as THREE from 'three';
import { density } from '../state/rain-look';
import { LATTICE, LATTICE_DATA } from '../fx/water-shape';
import { gradeColours } from './grade';
import { grainPicture } from './grain';
import { installShadowReads } from './shadow-reads';
import { BAND_GLSL, makeStars } from './stars';
import { MIRROR_GLSL, WET_GLSL, WET_PARS_GLSL } from './wet';

/** The random numbers of `nHash` at whole points, so a shader reads one texel instead of hashing four corners. */
function lattice(): THREE.DataTexture {
  const t = new THREE.DataTexture(
    LATTICE_DATA,
    LATTICE,
    LATTICE,
    THREE.RedFormat,
  );
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Cells and texels along one side of the picture of `nFbm`. */
const CLOUDY = 64,
  CLOUDY_PX = 512;

/**
 * Four layers of that noise in one picture. A shader that asks for `nFbm` ten times (the ground
 * does) then reads ten texels and not forty: on a small graphics chip half of the ground's cost.
 */
export function layered(): Float32Array {
  const out = new Float32Array(CLOUDY_PX * CLOUDY_PX);
  let share = 0.5;
  for (let layer = 0, cells = CLOUDY; layer < 4; layer += 1, cells *= 2) {
    // Each layer from its own corner of the lattice, repeating with the picture.
    const at = (x: number, y: number) =>
      LATTICE_DATA[
        (((y % cells) + layer * 37) % LATTICE) * LATTICE +
          (((x % cells) + layer * 59) % LATTICE)
      ]! / 255;
    const k = cells / CLOUDY_PX;
    for (let y = 0; y < CLOUDY_PX; y += 1) {
      const v = y * k,
        j = Math.floor(v),
        g = (v - j) ** 2 * (3 - 2 * (v - j));
      for (let x = 0; x < CLOUDY_PX; x += 1) {
        const u = x * k,
          i = Math.floor(u),
          f = (u - i) ** 2 * (3 - 2 * (u - i));
        const top = at(i, j) + (at(i + 1, j) - at(i, j)) * f,
          low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * f;
        out[y * CLOUDY_PX + x]! += share * (top + (low - top) * g);
      }
    }
    share *= 0.5;
  }
  return out;
}

function layers(): THREE.DataTexture {
  const t = new THREE.DataTexture(
    Uint16Array.from(layered(), (v) => THREE.DataUtils.toHalfFloat(v)),
    CLOUDY_PX,
    CLOUDY_PX,
    THREE.RedFormat,
    THREE.HalfFloatType,
  );
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/**
 * Sun, haze and sky state shared by every realistic material. The scene (or the
 * game clock) changes these values; the shaders read them as live uniforms.
 */
export const air = {
  /** See FAST_NOISE_GLSL. */
  uNoise: { value: lattice() },
  uLayers: { value: layers() },
  /** Grains and pits for what is near the eye (grain.ts). */
  uGrain: { value: grainPicture() },
  /** Unit vector from the ground towards the sun (or moon). */
  fogDensity: density,
  uSunDir: { value: new THREE.Vector3(-0.62, 0.52, 0.6).normalize() },
  uSunColor: { value: new THREE.Color(1.0, 0.87, 0.7) },
  uHorizon: { value: new THREE.Color(0.86, 0.8, 0.74) },
  uMiddle: { value: new THREE.Color(0.62, 0.7, 0.8) },
  uZenith: { value: new THREE.Color(0.27, 0.43, 0.68) },
  /** 1 in full daylight, 0 at night. */
  uDay: { value: 1 },
  uStars: { value: 0 },
  /** Clouds: how far the wind has moved them (x, z), share of the sky they cover, how grey they are. */
  uCloud: { value: new THREE.Vector4(0, 0, 0.38, 0) },
  /** The sun itself, also below the horizon, and how strongly it colours the sky around it. */
  uGlow: { value: new THREE.Vector4(-0.62, 0.52, 0.6, 0) },
  /** Weather: fog that fills the air up to the clouds (per metre), how fast haze thins with height, how wet the ground is, lightning. */
  uWeather: { value: new THREE.Vector4(0, 0.11, 0, 0) },
  /** Rain: how much falls (0..1), its clock (s), the gust of the moment, how far drops may reach into the rooms (0 inside, 1 outside). */
  uRain: { value: new THREE.Vector4(0, 0, 0, 1) },
  /** Pools that a game put on the ground: x, z, radius, how full. */
  uPools: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
  /** The campus from above: how high everything is (rain.ts), its middle (x, z) and whether there is one. */
  uRoof: { value: null as THREE.Texture | null },
  uRoofAt: { value: new THREE.Vector4() },
  /** The campus upside down, for water on the ground (mirror.ts): on, exposure of its colours (0: linear light), height of the water. */
  uMirror: { value: null as THREE.Texture | null },
  uMirrorAt: { value: new THREE.Matrix4() },
  uMirrorInfo: { value: new THREE.Vector4() },
  /** The nearest garden lamps: x, y, z, brightness. All zero by day. */
  uLamps: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
  /** A torch in the hand: x, y, z, strength (0 off), and where it points with the cosine of its edge. */
  uTorch: { value: new THREE.Vector4(0, -1000, 0, 0) },
  uTorchDir: { value: new THREE.Vector4(0, 0, -1, 0.9) },
  /**
   * What the torch sees: a depth picture from its place, and how dark its shadows are (0: none). Below 0:
   * no shadows, and this share of the light comes from all around, as from lamps on every side.
   */
  uTorchMap: { value: null as THREE.Texture | null },
  uTorchAt: { value: new THREE.Matrix4() },
  uTorchShade: { value: 0 },
  /**
   * Floodlights over a sports ground at night: its middle (x, z), radius, strength (0: off). For effects
   * beside the big shaders only: in those the light is a torch high above the ground (cricket/night.ts),
   * so that no other shader has to grow for it.
   */
  uFlood: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** The nearest entrances, whose fronts are washed with light (wall-wash.ts): x, z, brightness, height of the light. */
  uPortals: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
  /** Where things meet the ground (foot-shade.ts): the campus from above, its corner (x, z) and 1 / its size. */
  uFoot: { value: null as THREE.Texture | null },
  uFootAt: { value: new THREE.Vector4() },
  /** Parts of the campus with their own fuse box: x, z, power 0..1, in use. */
  uPower: {
    value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 1, 0)),
  },
};

export const NOISE_GLSL = /* glsl */ `
#ifndef HAS_NOISE
#define HAS_NOISE
float nHash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float nValue(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(nHash(i), nHash(i + vec2(1,0)), f.x), mix(nHash(i + vec2(0,1)), nHash(i + vec2(1,1)), f.x), f.y);
}
float nFbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * nValue(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
#endif
`;

/** The same noise as NOISE_GLSL for materials that carry the `air` uniforms: one texture read each, `nFbm` as well. */
export const FAST_NOISE_GLSL = /* glsl */ `
#ifndef HAS_NOISE
#define HAS_NOISE
uniform sampler2D uNoise, uLayers;
float nHash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float nValue(vec2 p){ vec2 i = floor(p), f = p - i; return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / ${LATTICE}.0, 0.0).r; }
float nFbm(vec2 p){ return textureLod(uLayers, p / ${CLOUDY}.0, 0.0).r; }
#endif
`;

/** How much haze lies before a point (hazeAmount) and its colour, from `vFogWorld`. */
export const HAZE_GLSL = /* glsl */ `
  vec3 hazeRay = vFogWorld - cameraPosition;
  float hazeLen = length(hazeRay);
  vec3 hazeDir = hazeRay / max(hazeLen, 1e-3);
  float hazeK = uWeather.y * hazeRay.y;
  float hazeH = abs(hazeK) < 1e-3 ? 1.0 : (1.0 - exp(-hazeK)) / hazeK;
  float hazeAmount = 1.0 - exp(-fogDensity * hazeLen * exp(-uWeather.y * max(cameraPosition.y, 0.0)) * hazeH);
  float hazeSun = pow(max(dot(hazeDir, uSunDir), 0.0), 6.0) * uDay;
  vec3 hazeColor = mix(fogColor, uSunColor * 1.6, hazeSun * 0.75);
`;

/** How strongly a garden lamp shines, in the shaders of walls, ground and plants alike. */
export const LAMP_POWER = 7;

/** Light of the garden lamps (lampSum) on a surface at `vFogWorld` that faces `lampN`. */
export const LAMP_GLSL = /* glsl */ `
    vec3 lampSum = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      if (uLamps[i].w <= 0.0) break; // nearestLamps fills the slots from the front
      vec3 toLamp = uLamps[i].xyz - vFogWorld;
      float lampD2 = dot(toLamp, toLamp);
      if (lampD2 >= 225.0) continue; // its light ends at 15 m
      float lampFade = 1.0 - lampD2 / 225.0, lampR = inversesqrt(lampD2 + 1e-4);
      // The hood of the lantern keeps its light off what is above it.
      lampFade *= mix(0.3, 1.0, smoothstep(-0.75, -0.05, toLamp.y * lampR));
      lampSum += uLamps[i].w * lampFade * lampFade / (lampD2 + 5.0) * max(dot(lampN, toLamp * lampR) * 0.85 + 0.15, 0.0);
    }
`;

/** Nearest and farthest thing in the torch's own picture (m). */
export const TORCH_NEAR = 0.12,
  TORCH_FAR = 24;

/** Light of the torch (torchLight) on the same surface. */
export const TORCH_GLSL = /* glsl */ `
      vec3 toTorch = uTorch.xyz - vFogWorld;
      float torchD2 = dot(toTorch, toTorch);
      vec3 torchL = toTorch * inversesqrt(torchD2 + 1e-4);
      float torchAim = dot(-torchL, uTorchDir.xyz);
      // A bright middle, a softer ring and a little spill, as from a phone.
      // A beam with an edge above 0.915 is a stage light: no spill at all.
      float torchCone = smoothstep(uTorchDir.w, uTorchDir.w + 0.09, torchAim) * 0.75 + smoothstep(0.955, 0.992, torchAim) * 0.6 + smoothstep(0.2, 0.9, torchAim) * 0.05 * step(uTorchDir.w, 0.915);
      if (uTorchShade > 0.0 && torchCone > 0.06 * step(uTorchShade, 0.95)) {
        // Depths between TORCH_NEAR and TORCH_FAR as metres from the torch; five soft reads.
        vec4 torchP = uTorchAt * vec4(vFogWorld + lampN * 0.02, 1.0);
        vec3 torchQ = torchP.xyz / torchP.w;
        if (torchP.w > 0.0 && torchQ.x > 0.0 && torchQ.x < 1.0 && torchQ.y > 0.0 && torchQ.y < 1.0 && torchQ.z < 1.0) {
          float torchFar = torchP.w * 0.985 - 0.03, torchSeen = 0.0;
          for (int i = 0; i < 5; i++) {
            vec2 off = i == 0 ? vec2(0.0) : vec2(i < 3 ? -1.0 : 1.0, i == 1 || i == 3 ? -1.0 : 1.0) * 0.0011;
            float d = unpackRGBAToDepth(textureLod(uTorchMap, torchQ.xy + off, 0.0));
            torchSeen += step(torchFar, ${(TORCH_NEAR * TORCH_FAR).toFixed(4)} / (${TORCH_FAR.toFixed(2)} - d * ${(TORCH_FAR - TORCH_NEAR).toFixed(4)}));
          }
          torchCone *= 1.0 - uTorchShade * (1.0 - torchSeen * 0.2);
        }
      }
      vec3 torchLight = vec3(0.92, 0.97, 1.0) * uTorch.w * torchCone * max(mix(dot(lampN, torchL) * 0.9 + 0.1, 1.0, max(-uTorchShade, 0.0)), 0.0) / (1.0 + torchD2 * 0.028);
      if (uTorchShade < -1.5) {
        // The head lamps of a vehicle (src/driving/beam.ts), -2 - uTorchShade metres beside its middle.
        vec3 beamR = normalize(vec3(-uTorchDir.z, 0.0, uTorchDir.x)), beamU = cross(beamR, uTorchDir.xyz);
        float beam = 0.0;
        for (int i = 0; i < 2; i++) {
          vec3 ray = -toTorch + beamR * (float(i * 2 - 1) * (2.0 + uTorchShade));
          float deep = dot(ray, uTorchDir.xyz);
          if (deep <= 0.05) continue;
          vec2 at = vec2(dot(ray, beamR), dot(ray, beamU)) / deep;
          float wide = at.x * at.x, low = at.y + 0.055;
          // Under a straight edge: a wide soft carpet and a bright spot in it. Above it nearly nothing.
          float cut = 0.05 + 0.95 * smoothstep(0.022, -0.012, at.y);
          beam += cut * (0.3 * exp(-wide * 1.9) * exp(-max(-low, 0.0) * 1.3) + 0.8 * exp(-wide * 13.0 - low * low * 90.0))
            * (dot(lampN, -ray) / length(ray) * 0.85 + 0.15) / (1.0 + dot(ray, ray) * 0.012);
        }
        torchLight = vec3(1.0, 0.95, 0.84) * uTorch.w * max(beam, 0.0) * 0.6;
      }
`;

let installed = false;

/**
 * Volumetric-style haze: denser near the ground, glowing towards the sun.
 * Solved analytically along the view ray, so it costs almost nothing.
 * Needs a THREE.FogExp2 (or the haze of state/rain-look.ts) on the scene and must run before materials compile.
 */
export function installHaze(): void {
  if (installed) return;
  installed = true;
  installShadowReads();
  gradeColours();
  // Every material that keeps the default hook gets the live sun values.
  THREE.Material.prototype.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, air);
  };
  THREE.ShaderChunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying vec3 vFogWorld;
#endif`;
  THREE.ShaderChunk.fog_vertex = `
#ifdef USE_FOG
  vFogWorld = cameraPosition + mvPosition.xyz * mat3(viewMatrix);
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying vec3 vFogWorld;
  uniform float fogDensity;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uDay;
  uniform vec4 uLamps[8];
  uniform vec4 uTorch;
  uniform vec4 uTorchDir;
  uniform sampler2D uTorchMap;
  uniform mat4 uTorchAt;
  uniform float uTorchShade;
  uniform vec4 uWeather;
${FAST_NOISE_GLSL}
${WET_PARS_GLSL}
#endif`;
  // Rain darkens what faces the sky and leaves a film of water, with puddles where the ground is low (wet.ts).
  THREE.ShaderChunk.lights_physical_fragment =
    WET_GLSL + THREE.ShaderChunk.lights_physical_fragment;
  THREE.ShaderChunk.lights_fragment_maps += MIRROR_GLSL;
  // Walls, paving and leaves throw warm light into the shade, so it is far less
  // blue than the sky itself; reflections keep the blue.
  THREE.ShaderChunk.envmap_physical_pars_fragment =
    THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
      'return PI * envMapColor.rgb * envMapIntensity;',
      `float skyGrey = dot(envMapColor.rgb, vec3(0.2126, 0.7152, 0.0722));
			float skyBlue = smoothstep(0.1, 0.5, (envMapColor.b - envMapColor.r) / max(skyGrey, 1e-4));
			return PI * mix(envMapColor.rgb, skyGrey * vec3(1.05, 1.0, 0.92), 0.6 * skyBlue) * envMapIntensity;`,
    );
  // Warm pools of light under the lamps, only computed after sunset.
  THREE.ShaderChunk.lights_fragment_end += `
#ifdef USE_FOG
  if (uDay < 0.7) {
    vec3 lampN = inverseTransformDirection(normal, viewMatrix);
${LAMP_GLSL}    #ifdef LAMP_SHARE
      lampSum *= LAMP_SHARE; // plants-material.ts: little of it gets into a crown
    #endif
    reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.72, 0.43) * lampSum * ${LAMP_POWER.toFixed(1)};
    if (uTorch.w > 0.0) {
${TORCH_GLSL}      reflectedLight.directDiffuse += diffuseColor.rgb * torchLight;
    }
  }
#endif`;
  THREE.ShaderChunk.fog_fragment = `
#ifdef USE_FOG
${HAZE_GLSL}  gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor, clamp(hazeAmount, 0.0, 0.94));
#endif`;
}

/** Shapes of the clouds; `cloudCover` says how much of the sky they hide in a direction, and how thick they are there. */
const CLOUD_GLSL = /* glsl */ `
// Round heaps: folded noise makes bulges with creases between them, smooth noise the large shapes.
const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
float heap(vec2 p){ return abs(2.0 * nValue(p) - 1.0); }
float cloudShape(vec2 p){ return 0.6 * nValue(p * 0.75) + 0.3 * nValue(TURN * p * 1.6 + 17.1); }
vec2 cloudCover(vec3 d){
  vec2 p = d.xz / (d.y + 0.1) * 1.25 + uCloud.xy;
  float near = smoothstep(0.03, 0.3, d.y);
  float bulge = 0.2 * heap(TURN * p * 3.1 + 3.0) + near * (0.11 * heap(p * 6.7 + 9.0) + 0.05) + (1.0 - near) * 0.09;
  float thick = cloudShape(p) + bulge - mix(0.88, 0.3, min(uCloud.z, 1.0)) + max(uCloud.z - 1.0, 0.0);
  float cover = smoothstep(0.0, 0.09, thick) * smoothstep(0.02, 0.14, d.y);
  return vec2(max(cover, clamp((uCloud.z - 1.0) / 0.3, 0.0, 1.0)), thick);
}`;

/** Sky dome: blue air, heap clouds lit by the sun, the glow after sunset, the moon, and the stars as its child. Coloured by `air`. */
export function makeSky(withStars = true): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: air,
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
varying vec3 vDir;
uniform vec3 uSunDir, uSunColor, uHorizon, uMiddle, uZenith; uniform float uDay, uStars; uniform vec4 uCloud, uGlow, uWeather;
${FAST_NOISE_GLSL}
${CLOUD_GLSL}
${BAND_GLSL}
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  float s = max(dot(d, uSunDir), 0.0);
  vec3 col = mix(uHorizon, uMiddle, smoothstep(0.0, 0.3, h));
  col = mix(col, uZenith, smoothstep(0.12, 0.85, h));
  // White haze round the sun by day; a warm band along the horizon where it rises or sets.
  col += uSunColor * vec3(1.0, 0.9, 0.78) * (pow(s, 6.0) * 0.22 + pow(s, 60.0) * 0.9) * uDay;
  float toGlow = max(dot(normalize(d.xz + 1e-4), normalize(uGlow.xz + 1e-4)) * 0.5 + 0.5, 0.0);
  float band = exp(-h * mix(8.0, 2.6, pow(toGlow, 6.0))) * pow(toGlow, 3.0) * uGlow.w;
  col = mix(col, mix(vec3(1.0, 0.26, 0.2), vec3(1.0, 0.52, 0.17), exp(-h * 7.0)) * (0.3 + 0.75 * uDay), band * 0.82);
  if (uStars > 0.01) {
    // The stars themselves are points of their own (stars.ts); this is the light of all that are too faint.
    col += bandLight(d) * uStars * smoothstep(0.03, 0.35, d.y);
  }
  // The moon is a disc; the sun a small core in a glare without an edge. Both behind the clouds.
  float closed = clamp((uCloud.z - 1.0) / 0.3, 0.0, 1.0);
  col += (1.0 - closed) * mix(vec3(1.6, 1.7, 1.8) * smoothstep(0.99965, 0.99975, s), uSunColor * vec3(1.0, 0.93, 0.8) * (14.0 * exp((s - 1.0) * 26000.0) + 1.5 * exp((s - 1.0) * 3000.0) + 0.55 * exp((s - 1.0) * 420.0)), step(0.3, uDay));
  if (d.y > 0.02 && uCloud.z > 0.0) {
    vec2 p = d.xz / (d.y + 0.1) * 1.25 + uCloud.xy;
    // Far clouds are small on the screen: leave out what would only flicker.
    float near = smoothstep(0.03, 0.3, d.y);
    vec2 q = TURN * p;
    float bulge = 0.2 * heap(q * 3.1 + 3.0) + near * (0.11 * heap(p * 6.7 + 9.0) + 0.06 * heap(q * 14.0 + 1.0) + 0.035 * nValue(p * 31.0)) + (1.0 - near) * 0.09;
    // Over 1: a closed cover without gaps.
    float edge = mix(0.88, 0.3, min(uCloud.z, 1.0)) - max(uCloud.z - 1.0, 0.0);
    float thick = cloudShape(p) + bulge - edge;
    float cover = smoothstep(0.0, 0.09, thick) * smoothstep(0.02, 0.14, d.y);
    cover = max(cover, closed);
    // Bright rims and tops towards the sun, grey bases where the cloud is thick.
    vec2 toSun = uSunDir.xz / (abs(uSunDir.y) + 0.4) * 0.16;
    float ahead = cloudShape(p + toSun) + 0.2 * heap(q * 3.1 + 3.0 + TURN * toSun * 3.1) + 0.09 - edge;
    float shade = clamp(smoothstep(0.05, 0.34, thick) * 0.95 + (ahead - thick) * 2.6, 0.0, 1.0);
    // A closed cover shows only its own soft folds.
    shade = mix(shade, 0.35 + 0.9 * nFbm(p * vec2(0.55, 0.9)), closed);
    vec3 bright = uSunColor * (1.15 + 0.6 * pow(s, 4.0)) + uMiddle * 0.3;
    vec3 grey = mix(uHorizon, uMiddle, 0.5) * mix(0.62, 0.4, uCloud.w);
    vec3 cloud = mix(bright, grey, clamp(shade + uCloud.w * 0.5, 0.0, 1.0));
    // After sunset clouds only show against the sky, a little darker, and red towards the glow.
    vec3 late = mix(mix(uHorizon, uMiddle, 0.6) * 0.84, vec3(1.0, 0.36, 0.27) * (0.3 + 0.7 * uDay), min(0.9, band * 0.8 + uGlow.w * (0.12 + 0.5 * toGlow * toGlow)));
    cloud = mix(late, cloud, smoothstep(0.55, 1.0, uDay));
    col = mix(col, cloud, cover * max(closed, mix(0.55, 0.96, smoothstep(0.0, 0.3, thick))));
  }
  col += vec3(0.75, 0.82, 1.0) * uWeather.w * (0.35 + 0.65 * h);
  // Fog: the lower one looks, the more of it lies in between.
  col = mix(col, uHorizon, 1.0 - exp(-uWeather.x * 60.0 / max(h, 0.02)));
  if (d.y < 0.0 && uWeather.x <= 0.0) col = mix(col, vec3(0.20, 0.19, 0.14) * mix(0.08, 1.0, uDay), smoothstep(0.0, -0.12, d.y));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  mat.onBeforeCompile = () => {};
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), mat);
  sky.frustumCulled = false;
  // Last of the solid things: its clouds are only computed where the sky really shows.
  sky.renderOrder = 10;
  if (withStars) sky.add(makeStars(air, FAST_NOISE_GLSL, CLOUD_GLSL));
  return sky;
}
