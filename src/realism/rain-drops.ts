import * as THREE from 'three';
import { FAST_NOISE_GLSL } from './atmosphere';
import {
  copies,
  FINISH_GLSL,
  LOOK_GLSL,
  square,
  veil,
  withLook,
} from './rain-look';
import type { Veil } from './rain-look';

// Falling water, from the lens to the end of the road: a few large soft drops
// close to the eye, thousands of small ones around it, grey curtains that the
// wind pushes along behind them, water that drips from every edge, and the
// small crowns where drops hit the ground.

/** How long one looks at a drop (s): a streak is only this long. */
const SHUTTER = 0.021;

/** `far`: small sharp-ish drops around the eye. Else the soft ones near it. */
export function drops(near: boolean, most: number): Veil {
  const box = near ? [5, 4, 5] : [22, 12, 22];
  return veil(
    copies(most),
    {
      uniforms: withLook(),
      vertexShader: /* glsl */ `
attribute vec4 seed; varying float vA; varying vec2 vAt; varying vec3 vC;
${LOOK_GLSL}
void main(){
  const vec3 box = vec3(${box.map((v) => v.toFixed(1)).join(', ')});
  // Many small drops, few fat ones; the fat ones fall faster and drift less.
  float size = pow(seed.w, 2.4), speed = mix(4.6, 8.8, size) + seed.x * 0.6, light = mix(1.25, 0.8, size);
  vec3 low = uEye - box * vec3(0.5, 0.45, 0.5);
  vec3 p = mod(seed.xyz * box + vec3(uDrift.x * light, -speed * uClock, uDrift.y * light) - low, box) + low;
  // No two fall quite the same way.
  vec3 fall = vec3(uWind.x * light + (seed.y - 0.5) * 0.9, -speed, uWind.y * light + (seed.z - 0.5) * 0.9) - uEyeGo * 0.8;
  vec3 toEye = uEye - p; float far = length(toEye);
  vec3 way = normalize(fall), side = normalize(cross(way, toEye));
  float real = mix(0.0007, 0.0022, size), streak = length(fall) * ${SHUTTER} * (0.7 + 0.6 * seed.x);
  ${
    near
      ? /* glsl */ `
  // Too close to be sharp: wide and faint.
  float wide = real * 2.0 + 0.0065 / max(0.5, far);
  vA = 0.17 * smoothstep(0.35, 0.9, far) * smoothstep(2.6, 1.5, far) * (0.5 + 0.5 * size);`
      : /* glsl */ `
  // Never thinner than a pixel: far drops get fainter instead.
  float wide = max(real * 1.5, far * uPixel * 0.8);
  vA = min(1.0, pow(real * 1.5 / wide, 0.75)) * mix(0.26, 0.5, size) * smoothstep(1.5, 3.8, far) * smoothstep(11.0, 7.0, far);`
  }
  vA *= openAt(p) * besideShelter(p);
  vAt = vec2(position.x, position.y);
  vC = vA < 0.004 ? vec3(0.0) : dropLight(p);
  p += side * position.x * wide - way * (position.y - 0.5) * streak;
  gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
      fragmentShader: /* glsl */ `
varying float vA; varying vec2 vAt; varying vec3 vC;
void main(){
  float across = 1.0 - vAt.x * vAt.x, along = smoothstep(0.0, 0.35, vAt.y) * smoothstep(1.0, 0.55, vAt.y);
  gl_FragColor = vec4(vC, vA * across * ${near ? 'across * ' : ''}along);
${FINISH_GLSL}
}`,
    },
    near ? 33 : 32,
  );
}

/**
 * Short soft marks of all sizes on a tile that repeats, many and faint: rain
 * that far away is a moving grain in the air, not a set of lines.
 */
function streaks(): THREE.DataTexture {
  const W = 256,
    H = 512,
    out = new Float32Array(W * H);
  let s = 11;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 5200; k += 1) {
    const x0 = r() * W,
      y0 = r() * H,
      size = Math.pow(r(), 2.2),
      wide = 0.5 + 0.55 * size,
      long = 7 + 9 * r() + 12 * size,
      a = 0.12 + 0.88 * size * size;
    for (let y = 0; y < long; y += 1) {
      const end = Math.sin((Math.PI * (y + 0.5)) / long);
      for (let x = -2; x <= 2; x += 1) {
        const i =
          (((Math.floor(y0) + y) % H) * W + ((Math.floor(x0) + x + W) % W)) | 0;
        const d = (Math.floor(x0) + x - x0) / wide;
        out[i] = Math.max(out[i]!, a * end * Math.exp(-d * d));
      }
    }
  }
  const data = new Uint8Array(W * H);
  for (let i = 0; i < data.length; i += 1)
    data[i] = Math.min(255, out[i]! * 255);
  const t = new THREE.DataTexture(data, W, H, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 2;
  t.needsUpdate = true;
  return t;
}

/** Radius of each curtain (m), width of its tile and how dense it is. */
const CURTAINS = [
  [9.5, 2.3, 0.3],
  [16, 3.4, 0.26],
  [30, 5.6, 0.22],
] as const;

/** Rain too far away for single drops: `count` rings of it around the eye. */
export function curtains(count: number): Veil {
  const parts = CURTAINS.slice(0, count),
    around = 40;
  const position: number[] = [],
    data: number[] = [],
    index: number[] = [];
  // From the far one to the near one, as see-through things have to be drawn.
  [...parts].reverse().forEach(([radius, tile, dense]) => {
    const first = position.length / 3;
    for (let i = 0; i <= around; i += 1) {
      const a = (i / around) * Math.PI * 2;
      for (const y of [0, 1]) {
        position.push(Math.cos(a) * radius, y, Math.sin(a) * radius);
        // A whole number of tiles fits around.
        data.push(
          (i / around) * Math.round((Math.PI * 2 * radius) / tile),
          tile,
          radius,
          dense,
        );
      }
      if (i < around) {
        const k = first + i * 2;
        index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('data', new THREE.Float32BufferAttribute(data, 4));
  g.setIndex(index);
  return veil(
    g,
    {
      uniforms: withLook({ uStreaks: { value: streaks() } }),
      vertexShader: /* glsl */ `
attribute vec4 data; varying vec3 vAt; varying vec4 vData; varying float vSlant; varying vec3 vC;
${LOOK_GLSL}
void main(){
  float radius = data.z;
  vAt = vec3(uEye.x + position.x, uEye.y - 7.0 - radius * 0.1 + position.y * (14.0 + radius * 0.95), uEye.z + position.z);
  vData = data;
  // How far sideways, as seen from the middle, a drop goes on each metre down.
  vec2 round = normalize(vec2(-position.z, position.x));
  vSlant = dot(uWind, round) / 7.4;
  vC = dropLight(vec3(vAt.x, uEye.y + 1.0, vAt.z));
  gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.0);
}`,
      fragmentShader: /* glsl */ `
varying vec3 vAt; varying vec4 vData; varying float vSlant; varying vec3 vC;
uniform sampler2D uStreaks;
${FAST_NOISE_GLSL}
${LOOK_GLSL}
void main(){
  float tile = vData.y, radius = vData.z, up = vAt.y - uEye.y;
  if (openAt(vAt) < 0.5) discard;
  vec2 at = vec2(vData.x + vAt.y * vSlant / tile, vAt.y / (tile * 2.6));
  float a = texture2D(uStreaks, vec2(at.x, at.y + uClock * 7.8 / (tile * 2.6))).r;
  a += 0.7 * texture2D(uStreaks, vec2(at.x * 1.7 + 0.37, at.y * 1.4 + uClock * 9.6 / (tile * 1.86))).r;
  // Sheets of rain that come over the campus with the wind.
  vec2 sheet = (vAt.xz - uDrift) * 0.06;
  float dense = nValue(sheet + vAt.y * 0.03) * 0.65 + nValue(sheet * 2.7 + 9.0) * 0.35;
  dense = smoothstep(0.22, 0.85, dense + 0.3 * uRain.z);
  float rain = uRain.x;
  a = a * vData.w * (0.3 + 0.9 * dense) + dense * rain * radius * 0.0036;
  // Spray stands over the ground where it comes down hard.
  a += smoothstep(1.3, 0.0, vAt.y) * 0.05 * rain * rain * radius / 18.0;
  a *= smoothstep(0.08, 0.7, rain) * smoothstep(9.0 + radius * 0.75, 4.0 + radius * 0.3, up);
  // No hard line where the curtain meets the ground or a roof.
  a *= smoothstep(0.0, 1.0 + radius * 0.09, vAt.y - (roofKnown(vAt.xz) ? roofAt(vAt.xz) : 0.0));
  gl_FragColor = vec4(vC, min(a, 0.6));
${FINISH_GLSL}
}`,
    },
    31,
  );
}

/** Little crowns of water where drops hit something. */
export function crowns(most: number): Veil {
  return veil(
    copies(most),
    {
      uniforms: withLook(),
      vertexShader: /* glsl */ `
attribute vec4 seed; varying vec2 vAt; varying float vLife; varying float vA; varying float vSeed; varying vec3 vC;
${LOOK_GLSL}
float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
void main(){
  float beat = uClock * (3.4 + 1.6 * seed.w) + seed.z * 9.0, turn = mod(floor(beat), 512.0);
  vLife = fract(beat);
  // A new place for every splash, in squares that stay where they are while one walks.
  vec2 at = vec2(hash(seed.xy * 91.0 + turn), hash(seed.yz * 57.0 + turn)) * 16.0;
  vec2 low = uEye.xz - 8.0;
  at = mod(at - low, 16.0) + low;
  float known = roofKnown(at) ? 1.0 : 0.0, ground = known > 0.0 ? roofAt(at) : 0.0, far = distance(uEye, vec3(at.x, ground, at.y));
  float fat = hash(vec2(turn, seed.x * 77.0)); fat *= fat;
  vA = known * smoothstep(8.0, 4.5, distance(uEye.xz, at)) * step(ground, uEye.y - 0.3) * step(uEye.y - 5.0, ground) * (0.3 + 0.4 * fat);
  float size = mix(0.014, 0.046, fat);
  size = max(size, far * uPixel * 1.8);
  vAt = vec2(position.x, position.y); vSeed = fract(seed.x * 7.0 + turn * 0.37);
  vec3 p = vec3(at.x, ground + 0.004, at.y), side = normalize(cross(vec3(0.0, 1.0, 0.0), uEye - p));
  vC = vA < 0.01 ? vec3(0.0) : dropLight(p);
  gl_Position = vA < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p + side * position.x * size + vec3(0.0, position.y * size * 1.3, 0.0), 1.0);
}`,
      fragmentShader: /* glsl */ `
varying vec2 vAt; varying float vLife; varying float vA; varying float vSeed; varying vec3 vC;
void main(){
  // Five beads fly up and fall back, over a film that runs apart.
  float a = 0.0;
  for (int i = 0; i < 5; i++) {
    float k = float(i), side = (fract(vSeed * (13.7 + k * 5.3)) - 0.5) * 1.7, high = 0.9 + 3.0 * fract(vSeed * (9.1 + k * 7.7));
    vec2 bead = vec2(side * vLife * 1.5, high * vLife - high * 1.25 * vLife * vLife);
    a += smoothstep(0.26 - 0.03 * k, 0.02, length((vAt - bead) * vec2(1.0, 0.62)));
  }
  float film = smoothstep(0.16, 0.0, vAt.y) * smoothstep(0.25 + vLife * 0.7, vLife * 0.5, abs(vAt.x)) * 0.6;
  gl_FragColor = vec4(vC, min(1.0, a * 0.8 + film) * (1.0 - vLife * vLife) * vA);
${FINISH_GLSL}
}`,
    },
    30,
  );
}

/** Where water drips: x, height of the edge, z, height of the ground. */
export function drips(
  most: number,
): Veil & { edges: THREE.InstancedBufferAttribute } {
  const g = square();
  const edges = new THREE.InstancedBufferAttribute(
    new Float32Array(most * 4),
    4,
  );
  edges.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('edge', edges);
  const mesh = veil(
    g,
    {
      uniforms: withLook(),
      vertexShader: /* glsl */ `
attribute vec4 edge; varying vec2 vAt; varying float vA; varying float vHit; varying vec3 vC;
${LOOK_GLSL}
float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
void main(){
  float s = hash(edge.xz), high = max(0.2, edge.y - edge.w), falls = sqrt(high / 4.9);
  // A string of drops in heavy rain; later they come one by one.
  float flow = max(uRain.x, uWeather.z * 0.35), pause = mix(2.6, 0.05, flow) * (0.4 + s), all = falls + pause + 0.16;
  float turn = uClock / all + s * 9.0, t = fract(turn) * all - pause;
  vHit = t > falls ? (t - falls) / 0.16 : 0.0;
  float down = min(high, 4.9 * t * t), fast = 9.8 * max(t, 0.0);
  float blow = t * t * 0.35;
  vec3 p = vec3(edge.x + uWind.x * blow, edge.y - down, edge.z + uWind.y * blow);
  vec3 toEye = uEye - p; float far = length(toEye);
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), toEye));
  vA = t < 0.0 ? 0.0 : smoothstep(24.0, 12.0, far) * smoothstep(0.03, 0.3, flow) * smoothstep(0.8, 3.5, far) * 0.52;
  vAt = position.xy;
  vC = vA < 0.01 ? vec3(0.0) : dropLight(p) * 1.1;
  if (vHit > 0.0) p += side * position.x * 0.06 + vec3(0.0, position.y * 0.09 + 0.004, 0.0);
  else {
    float wide = max(0.0032, far * uPixel * 0.9);
    vA *= pow(0.0032 / wide, 0.6);
    p += side * position.x * wide + vec3(0.0, position.y * (0.02 + fast * 0.024), 0.0);
  }
  gl_Position = vA < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
      fragmentShader: /* glsl */ `
varying vec2 vAt; varying float vA; varying float vHit; varying vec3 vC;
void main(){
  float a;
  if (vHit > 0.0) {
    a = 0.0;
    for (int i = 0; i < 4; i++) {
      float k = float(i) - 1.5;
      a += smoothstep(0.17, 0.04, length(vAt - vec2(k * 0.55 * vHit, (2.6 + 0.5 * k * k) * (vHit - vHit * vHit))));
    }
    a = min(1.0, a) * (1.0 - vHit);
  } else a = (1.0 - vAt.x * vAt.x) * smoothstep(1.0, 0.2, vAt.y) * smoothstep(0.0, 0.08, vAt.y);
  gl_FragColor = vec4(vC, a * vA);
${FINISH_GLSL}
}`,
    },
    30,
  );
  return Object.assign(mesh, { edges });
}
