import * as THREE from 'three';
import { air } from './atmosphere';
import { ROOF_GLSL } from './wet';

// What all parts of the rain share: clock, wind, eye, the picture from above,
// and the light of the drops.

export const look = {
  uClock: { value: 0 },
  /** Way the wind has carried the drops so far (m, x and z). */
  uDrift: { value: new THREE.Vector2() },
  /** Wind with its gusts (m/s, x and z). */
  uWind: { value: new THREE.Vector2() },
  uEye: { value: new THREE.Vector3() },
  /** Speed of the eye (m/s): who runs meets slanted rain. */
  uEyeGo: { value: new THREE.Vector3() },
  /** Under an umbrella: x, z, how wide, and how high it is; width 0: none. */
  uShelter: { value: new THREE.Vector4() },
  /** Width of a pixel one metre away (m). */
  uPixel: { value: 0.0015 },
};

/** Uniforms of a rain material: its own, the shared ones and the air. */
export const withLook = (own: Record<string, THREE.IUniform> = {}) => ({
  ...own,
  ...look,
  uRain: air.uRain,
  uRoof: air.uRoof,
  uRoofAt: air.uRoofAt,
  uHorizon: air.uHorizon,
  uMiddle: air.uMiddle,
  uWeather: air.uWeather,
  uLamps: air.uLamps,
  uTorch: air.uTorch,
  uTorchDir: air.uTorchDir,
  uDay: air.uDay,
  uNoise: air.uNoise,
});

export const LOOK_GLSL = /* glsl */ `
uniform float uClock, uPixel, uDay; uniform vec2 uDrift, uWind; uniform vec3 uEye, uEyeGo, uHorizon, uMiddle;
uniform vec4 uRain, uShelter, uRoofAt, uWeather, uLamps[8], uTorch, uTorchDir; uniform sampler2D uRoof;
${ROOF_GLSL}
/** Open sky above a point? Outside the picture: yes, unless one stands in a room. */
float openAt(vec3 p){ return roofKnown(p.xz) ? step(roofAt(p.xz), p.y) : uRain.w; }
/** 0 under one's own umbrella. */
float besideShelter(vec3 p){ return uShelter.z > 0.0 && p.y < uShelter.w ? smoothstep(uShelter.z * 0.9, uShelter.z * 1.15, distance(p.xz, uShelter.xy)) : 1.0; }
/** A drop bends the whole sky into the eye: it has its colour, and at night that of the lamps near it. */
vec3 dropLight(vec3 p){
  vec3 c = mix(uHorizon, uMiddle, 0.35) * 1.06 + 0.012 + vec3(0.75, 0.82, 1.0) * uWeather.w * 0.9;
  if (uDay < 0.7) {
    for (int i = 0; i < 8; i++) {
      if (uLamps[i].w <= 0.0) break;
      vec3 d = uLamps[i].xyz - p;
      c += vec3(1.0, 0.7, 0.4) * uLamps[i].w * 2.4 / (1.5 + dot(d, d));
    }
    if (uTorch.w > 0.0) {
      vec3 d = p - uTorch.xyz; float r = length(d) + 0.01;
      c += vec3(0.9, 0.96, 1.0) * uTorch.w * smoothstep(uTorchDir.w - 0.05, uTorchDir.w + 0.08, dot(d / r, uTorchDir.xyz)) * 0.5 / (1.0 + r * r * 0.12);
    }
  }
  return c;
}`;

/** Ends of every rain shader. */
export const FINISH_GLSL = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

/** Copies of a small square (x -1..1, y 0..1); `seed` is all that differs. */
export function copies(count: number): THREE.InstancedBufferGeometry {
  const g = square();
  const seed = new Float32Array(count * 4);
  let s = 7;
  for (let i = 0; i < seed.length; i += 1)
    seed[i] = (s = (s * 16807) % 2147483647) / 2147483647;
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
  return g;
}
export function square(): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]),
      3,
    ),
  );
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = 0;
  return g;
}
export function veil(
  geometry: THREE.BufferGeometry,
  material: THREE.ShaderMaterialParameters,
  order: number,
): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      ...material,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  return mesh;
}
export type Veil = ReturnType<typeof veil>;
