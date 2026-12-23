import * as THREE from 'three';

/** Side of the noise lattice; the pattern repeats after this many cells. */
const LATTICE = 256;

/** The random numbers of `nHash` at whole points, so a shader reads one texel instead of hashing four corners. */
function lattice(): THREE.DataTexture {
  const f = Math.fround,
    fract = (v: number) => f(v - Math.floor(v)),
    data = new Uint8Array(LATTICE * LATTICE);
  for (let y = 0; y < LATTICE; y++)
    for (let x = 0; x < LATTICE; x++) {
      // Signed, because the campus lies on both sides of the origin; 32-bit steps as on the graphics chip.
      const a = fract(f((x < LATTICE / 2 ? x : x - LATTICE) * f(123.34))),
        b = fract(f((y < LATTICE / 2 ? y : y - LATTICE) * f(345.45)));
      const d = f(f(a * f(a + f(34.345))) + f(b * f(b + f(34.345))));
      data[y * LATTICE + x] = Math.round(fract(f(f(a + d) * f(b + d))) * 255);
    }
  const t = new THREE.DataTexture(data, LATTICE, LATTICE, THREE.RedFormat);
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
  /** Unit vector from the ground towards the sun (or moon). */
  uSunDir: { value: new THREE.Vector3(-0.62, 0.52, 0.6).normalize() },
  uSunColor: { value: new THREE.Color(1.0, 0.87, 0.7) },
  uHorizon: { value: new THREE.Color(0.86, 0.8, 0.74) },
  uMiddle: { value: new THREE.Color(0.62, 0.7, 0.8) },
  uZenith: { value: new THREE.Color(0.27, 0.43, 0.68) },
  /** 1 in full daylight, 0 at night. */
  uDay: { value: 1 },
  uStars: { value: 0 },
  /** The nearest garden lamps: x, y, z, brightness. All zero by day. */
  uLamps: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
};

export const NOISE_GLSL = /* glsl */ `
float nHash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float nValue(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(nHash(i), nHash(i + vec2(1,0)), f.x), mix(nHash(i + vec2(0,1)), nHash(i + vec2(1,1)), f.x), f.y);
}
float nFbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * nValue(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

/** The same noise as NOISE_GLSL for materials that carry the `air` uniforms: one texture read per octave. */
export const FAST_NOISE_GLSL = /* glsl */ `
uniform sampler2D uNoise;
float nHash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float nValue(vec2 p){ vec2 i = floor(p), f = p - i; return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / ${LATTICE}.0, 0.0).r; }
float nFbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * nValue(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

let installed = false;

/**
 * Volumetric-style haze: denser near the ground, glowing towards the sun.
 * Solved analytically along the view ray, so it costs almost nothing.
 * Needs a THREE.FogExp2 on the scene and must run before materials compile.
 */
export function installHaze(): void {
  if (installed) return;
  installed = true;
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
#endif`;
  // Warm pools of light under the lamps, only computed after sunset.
  THREE.ShaderChunk.lights_fragment_end += `
#ifdef USE_FOG
  if (uDay < 0.7) {
    vec3 lampN = inverseTransformDirection(normal, viewMatrix);
    vec3 lampSum = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      vec3 toLamp = uLamps[i].xyz - vFogWorld;
      float lampD2 = dot(toLamp, toLamp);
      float lampFade = max(1.0 - lampD2 / 324.0, 0.0);
      lampSum += uLamps[i].w * lampFade * lampFade / (lampD2 + 1.2) * max(dot(lampN, toLamp * inversesqrt(lampD2 + 1e-4)) * 0.85 + 0.15, 0.0);
    }
    reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.68, 0.36) * lampSum * 9.0;
  }
#endif`;
  THREE.ShaderChunk.fog_fragment = `
#ifdef USE_FOG
  vec3 hazeRay = vFogWorld - cameraPosition;
  float hazeLen = length(hazeRay);
  vec3 hazeDir = hazeRay / max(hazeLen, 1e-3);
  float hazeK = 0.11 * hazeRay.y;
  float hazeH = abs(hazeK) < 1e-3 ? 1.0 : (1.0 - exp(-hazeK)) / hazeK;
  float hazeAmount = 1.0 - exp(-fogDensity * hazeLen * exp(-0.11 * max(cameraPosition.y, 0.0)) * hazeH);
  float hazeSun = pow(max(dot(hazeDir, uSunDir), 0.0), 6.0) * uDay;
  vec3 hazeColor = mix(fogColor, uSunColor * 1.6, hazeSun * 0.75);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor, clamp(hazeAmount, 0.0, 0.94));
#endif`;
}

/** Sky dome with procedural cloud streaks, coloured by `air`. */
export function makeSky(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: air,
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
varying vec3 vDir;
uniform vec3 uSunDir, uSunColor, uHorizon, uMiddle, uZenith; uniform float uDay, uStars;
${FAST_NOISE_GLSL}
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  float s = max(dot(d, uSunDir), 0.0);
  vec3 col = mix(uHorizon, uMiddle, smoothstep(0.0, 0.28, h));
  col = mix(col, uZenith, smoothstep(0.18, 0.9, h));
  col += uSunColor * vec3(1.0, 0.87, 0.71) * (pow(s, 5.0) * 0.4 + pow(s, 60.0) * 1.2) * uDay;
  vec2 uv = d.xz / (d.y + 0.16);
  float c = nFbm(uv * vec2(0.9, 2.1) + nFbm(uv * 1.7) * 0.8);
  c = smoothstep(0.42, 0.78, c) * smoothstep(0.015, 0.2, d.y);
  vec3 cloud = mix(vec3(0.92, 0.88, 0.86), vec3(1.5, 1.3, 1.1), pow(s, 2.0)) * mix(0.05, 1.0, uDay);
  if (uStars > 0.01) {
    vec2 st = vec2(atan(d.z, d.x) * 90.0, asin(clamp(d.y, -1.0, 1.0)) * 120.0);
    float seed = nHash(floor(st));
    float spark = smoothstep(0.32, 0.0, length(fract(st) - 0.5 - (vec2(nHash(floor(st) + 7.0), seed * 9.0 - floor(seed * 9.0)) - 0.5) * 0.5));
    col += vec3(0.8, 0.88, 1.0) * spark * step(0.972, seed) * (0.25 + 1.2 * nHash(floor(st) + 3.0)) * uStars * smoothstep(0.03, 0.25, d.y);
  }
  // Clouds take the colour of the sky behind them once the sun is low.
  cloud = mix(uHorizon * 1.15 + uMiddle * 0.2, cloud, smoothstep(0.75, 1.0, uDay));
  col = mix(col, cloud, c * 0.72);
  col += mix(vec3(1.6, 1.7, 1.8) * smoothstep(0.99965, 0.99975, s), uSunColor * vec3(20.0, 15.0, 10.0) * smoothstep(0.9993, 0.9997, s), step(0.3, uDay));
  if (d.y < 0.0) col = mix(col, vec3(0.20, 0.19, 0.14) * mix(0.08, 1.0, uDay), smoothstep(0.0, -0.12, d.y));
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
  return sky;
}
