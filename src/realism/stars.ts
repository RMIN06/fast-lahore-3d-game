import * as THREE from 'three';

// The stars: round points of light at random places, a few bright ones and very
// many faint ones, thicker along the band of the galaxy. One draw, no picture.
// Each is a soft spot at least two pixels wide, so it does not blink on and off
// when the camera moves. Clouds, the moon and buildings hide them.

/** Stars all over the sky, and more of them in the band. */
const FIELD = 2300,
  BAND = 2600;
/** Magnitudes: bright ones have small numbers. */
const BRIGHTEST = -1.2,
  FAINTEST = 6.2;
/** The band goes round the sky at right angles to this. */
export const BAND_POLE = new THREE.Vector3(0.74, 0.42, -0.52).normalize();
const SIDE = new THREE.Vector3(1, 0, 0).cross(BAND_POLE).normalize(),
  AHEAD = new THREE.Vector3().crossVectors(BAND_POLE, SIDE);
const glsl = (v: THREE.Vector3) =>
  `vec3(${v
    .toArray()
    .map((n) => n.toFixed(5))
    .join(', ')})`;
/** For the shader of the sky: a pale light along the band, with clouds and a dark lane in it. */
export const BAND_GLSL = /* glsl */ `
vec3 bandLight(vec3 d){
  float off = dot(d, ${glsl(BAND_POLE)});
  float wide = exp(-off * off * 30.0);
  if (wide < 0.01) return vec3(0.0);
  vec2 along = vec2(dot(d, ${glsl(SIDE)}), dot(d, ${glsl(AHEAD)}));
  // Large clouds of light with small ones in them; the dark lane winds through and breaks off.
  float n = nFbm(along * 2.6 + off * vec2(5.0, -3.0) + 4.0);
  float small = nFbm(along * 9.0 + off * vec2(-8.0, 11.0) + 31.0);
  float cloud = smoothstep(0.22, 0.8, 0.62 * n + 0.38 * small);
  float lane = 1.0 - 0.7 * smoothstep(0.09, 0.0, abs(off + 0.3 * (n - 0.5) + 0.12 * (small - 0.5))) * smoothstep(0.3, 0.6, small + 0.4 * n);
  return vec3(0.68, 0.76, 1.0) * 0.019 * wide * (0.12 + 1.3 * cloud) * lane;
}`;
/** How far the band reaches to both sides (rad). */
const BAND_WIDE = 0.15;

/** The same row of numbers in 0..1 every time. */
function numbers(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** From blue-white over white to pale orange; the share of each as the eye sees them. */
const TINTS: readonly (readonly [
  share: number,
  r: number,
  g: number,
  b: number,
])[] = [
  [0.22, 0.74, 0.85, 1.12],
  [0.34, 0.9, 0.96, 1.05],
  [0.22, 1.02, 0.99, 0.92],
  [0.16, 1.12, 0.93, 0.74],
  [0.06, 1.2, 0.84, 0.6],
];

export interface StarField {
  /** Directions, three numbers a star, all above the horizon. */
  at: Float32Array;
  color: Float32Array;
  /** Brightness (light at the middle), and a number of its own for the twinkle. */
  light: Float32Array;
  count: number;
}

export function starField(): StarField {
  const next = numbers(20261227);
  const at: number[] = [],
    color: number[] = [],
    light: number[] = [];
  const d = new THREE.Vector3();
  /** Two numbers around 0 as nature spreads them. */
  const bell = () =>
    Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  const add = (from: number, to: number) => {
    // Three times as many of every next magnitude.
    const span = 3 ** (to - from);
    const mag = from + Math.log(1 + next() * (span - 1)) / Math.log(3);
    // The eye makes the differences smaller than they are.
    const lit = Math.min(3.2, 0.055 * 10 ** (0.29 * (FAINTEST - mag)));
    let k = next(),
      i = 0;
    while (i < TINTS.length - 1 && k > TINTS[i]![0]) k -= TINTS[i++]![0];
    const [, r, g, b] = TINTS[i]!;
    // Faint light has no colour for the eye.
    const pale = Math.min(1, 0.35 + lit * 1.3);
    at.push(d.x, d.y, d.z);
    color.push(1 + (r - 1) * pale, 1 + (g - 1) * pale, 1 + (b - 1) * pale);
    light.push(lit, next());
  };
  for (let i = 0; i < FIELD; i += 1) {
    const y = next(),
      turn = next() * 2 * Math.PI,
      r = Math.sqrt(1 - y * y);
    d.set(Math.cos(turn) * r, y, Math.sin(turn) * r);
    add(BRIGHTEST, FAINTEST);
  }
  for (let i = 0; i < BAND; i += 1) {
    const turn = next() * 2 * Math.PI;
    // Clouds of stars and dark gaps between them, not an even stripe.
    const crowd = 0.6 + 0.4 * Math.sin(turn * 5 + 1.3) * Math.sin(turn * 11);
    if (next() > crowd) continue;
    const off = bell() * BAND_WIDE;
    d.copy(SIDE)
      .multiplyScalar(Math.cos(turn))
      .addScaledVector(AHEAD, Math.sin(turn))
      .addScaledVector(BAND_POLE, off + 0.03 * Math.sin(turn * 7))
      .normalize();
    if (d.y > 0) add(3.6, FAINTEST);
  }
  return {
    at: new Float32Array(at),
    color: new Float32Array(color),
    light: new Float32Array(light),
    count: light.length / 2,
  };
}

const VERTEX = (noise: string, clouds: string) => /* glsl */ `
attribute vec3 tint;
attribute vec2 light;
uniform vec3 uSunDir, uHorizon, uMiddle, uZenith;
uniform float uStars, uTime, uHigh;
uniform vec4 uCloud, uWeather;
varying vec3 vLight, vSky;
varying vec3 vShape;
${noise}
${clouds}
void main(){
  vec3 d = normalize(position);
  float h = max(d.y, 0.0);
  // At dusk the bright ones come first, at dawn they go last.
  float seen = smoothstep(0.0, 1.0, uStars * 1.9 - 0.9 * (1.0 - clamp(light.x * 1.6, 0.0, 1.0)));
  // Low stars shine through more air: fainter, warmer and more restless.
  float low = 1.0 - smoothstep(0.02, 0.45, h);
  float a = uTime * (1.1 + 1.7 * light.y) + light.y * 90.0;
  float twinkle = 1.0 + (0.1 + 0.16 * low) * (sin(a) * 0.6 + sin(a * 1.73 + 2.0) * 0.4);
  float l = light.x * seen * twinkle * smoothstep(0.02, 0.32, h);
  // Not through the moon; round it the sky is too bright for faint ones.
  float moon = dot(d, uSunDir);
  l *= 1.0 - smoothstep(0.9992, 0.99955, moon);
  l *= 1.0 - 0.75 * smoothstep(0.985, 0.9992, moon) * (1.0 - smoothstep(0.3, 1.5, light.x));
  if (uCloud.z > 0.0) {
    vec2 c = cloudCover(d);
    l *= 1.0 - c.x * mix(0.72, 1.0, smoothstep(0.0, 0.3, c.y));
  }
  l *= exp(-uWeather.x * 60.0 / max(h, 0.02));
  vLight = tint * mix(vec3(1.0), vec3(1.1, 0.94, 0.78), low) * l;
  vSky = mix(mix(uHorizon, uMiddle, smoothstep(0.0, 0.3, h)), uZenith, smoothstep(0.12, 0.85, h));
  // Never thinner than the pixels: the spot keeps its light wherever it falls between them.
  float big = max(1.0, uHigh / 800.0);
  float wide = (0.74 + 0.16 * smoothstep(0.12, 1.6, light.x)) * big;
  // Bright ones have a soft glow round the small core.
  float glow = 0.17 * smoothstep(0.35, 2.0, light.x);
  float size = ceil(wide * (glow > 0.0 ? 18.0 : 7.0)) + 1.0;
  vShape = vec3(wide, glow, size);
  vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
  // What cannot be seen goes behind the camera.
  gl_Position = l < 0.004 ? vec4(0.0, 0.0, 2.0, 1.0) : p.xyww;
  gl_PointSize = size;
}`;

const FRAGMENT = /* glsl */ `
varying vec3 vLight, vSky;
varying vec3 vShape;
vec3 shown(vec3 c){
  #ifdef TONE_MAPPING
    c = toneMapping(c);
  #endif
  return linearToOutputTexel(vec4(c, 1.0)).rgb;
}
void main(){
  vec2 p = (gl_PointCoord - 0.5) * vShape.z;
  float r2 = dot(p, p) / (vShape.x * vShape.x);
  float spot = exp(-0.5 * r2) + vShape.y * exp(-0.075 * r2) - 0.0022 - 0.0025 * vShape.y;
  if (spot <= 0.0) discard;
  // Added to a picture that may already be in the colours of the screen.
  gl_FragColor = vec4(shown(vSky + vLight * spot) - shown(vSky), 0.0);
}`;

/** `air`: the shared state of the sky; `noise` and `clouds`: its shader parts (atmosphere.ts). */
export function makeStars(
  air: Record<string, THREE.IUniform>,
  noise: string,
  clouds: string,
): THREE.Points {
  const field = starField();
  const g = new THREE.BufferGeometry();
  // On the dome of the sky.
  g.setAttribute(
    'position',
    new THREE.BufferAttribute(
      field.at.map((v) => v * 400),
      3,
    ),
  );
  g.setAttribute('tint', new THREE.BufferAttribute(field.color, 3));
  g.setAttribute('light', new THREE.BufferAttribute(field.light, 2));
  const uTime = { value: 0 },
    uHigh = { value: 720 };
  const m = new THREE.ShaderMaterial({
    uniforms: { ...air, uTime, uHigh },
    vertexShader: VERTEX(noise, clouds),
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    // The picture stays opaque.
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  const stars = new THREE.Points(g, m);
  stars.name = 'stars';
  stars.frustumCulled = false;
  // Before glass and smoke, which come after all solid things.
  stars.renderOrder = -100;
  stars.raycast = () => {};
  const view = new THREE.Vector4();
  stars.onBeforeRender = (gl) => {
    uTime.value = (performance.now() / 1000) % 3600;
    uHigh.value = gl.getCurrentViewport(view).w;
  };
  return stars;
}
