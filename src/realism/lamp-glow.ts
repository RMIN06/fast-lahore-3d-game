import * as THREE from 'three';
import { air } from './atmosphere';
import { lampLight, type LampPoint } from './lamps';

/** Everything people walk on near a lamp lies below this height. */
const POOL_Y = 0.26;
/** Posts whose light falls on the ground: lower ones stand in rooms or beds, higher ones on roofs and ramps. */
const POST: readonly [number, number] = [2.6, 3.8];

/**
 * Night look of the lamps that costs one draw call and no light: a soft glow round every globe, and a
 * pool of light under each post that is too far away for the lamp slots of the shaders (atmosphere.ts).
 */
export function makeLampGlow(
  globes: readonly LampPoint[],
  posts: readonly LampPoint[],
): THREE.Mesh {
  const pools = posts.filter(([, y]) => y > POST[0] && y < POST[1]),
    n = globes.length + pools.length,
    g = new THREE.InstancedBufferGeometry(),
    spot = new Float32Array(n * 4);
  globes.forEach(([x, y, z], i) => spot.set([x, y, z, 0], i * 4));
  pools.forEach(([x, y, z], i) =>
    spot.set([x, POOL_Y, z, y - 0.1], (globes.length + i) * 4),
  );
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
      3,
    ),
  );
  g.setAttribute('spot', new THREE.InstancedBufferAttribute(spot, 4));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = n;
  const material = new THREE.ShaderMaterial({
    name: 'lamp-glow',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uLampLight: lampLight,
      uBakedOn: air.uBakedOn,
      uPower: air.uPower,
    },
    vertexShader: /* glsl */ `
attribute vec4 spot; // place; height of the lamp over its pool, 0 for a globe
uniform vec4 uLampLight; uniform vec4 uPower[4]; uniform float fogDensity, uBakedOn;
varying vec2 vAt; varying float vHigh; varying float vLight;
void main() {
  float d = distance(cameraPosition.xz, spot.xz);
  vAt = position.xy; vHigh = spot.w;
  vLight = uLampLight.x * exp(-fogDensity * d);
  // A power cut (power.ts): a lamp belongs to the nearest fuse box in use.
  float pNear = 1e12, pOn = 1.0;
  for (int i = 0; i < 4; i++) {
    vec2 pTo = uPower[i].xy - spot.xz; float pD = dot(pTo, pTo);
    if (uPower[i].w > 0.5 && pD < pNear) { pNear = pD; pOn = uPower[i].z; }
  }
  vLight *= pOn;
  vec4 p;
  if (spot.w > 0.0) {
    // The pool comes up as the real light of this lamp fades out.
    // Baked light (baked-light.ts) brings these pools itself, on walls and people as well.
    vLight *= smoothstep(uLampLight.y, uLampLight.z, d) * (1.0 - uBakedOn);
    vAt *= 9.0;
    p = viewMatrix * vec4(spot.x + vAt.x, spot.y, spot.z + vAt.y, 1.0);
  } else {
    p = viewMatrix * vec4(spot.xyz, 1.0);
    float far = length(p.xyz);
    p.xyz *= 1.0 - min(0.22 / far, 0.5); // in front of its own glass
    p.xy += vAt * (0.5 + 0.009 * far); // never smaller than a few pixels
  }
  gl_Position = vLight < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * p;
}`,
    fragmentShader: /* glsl */ `
varying vec2 vAt; varying float vHigh; varying float vLight;
void main() {
  vec3 light;
  if (vHigh > 0.0) {
    float flatD2 = dot(vAt, vAt), d2 = flatD2 + vHigh * vHigh, rim = max(1.0 - flatD2 / 81.0, 0.0);
    light = vec3(0.24, 0.138, 0.066) * 6.5 * rim * rim / d2 * (vHigh * inversesqrt(d2) * 0.85 + 0.15);
  } else {
    float r = max(1.0 - length(vAt), 0.0);
    light = vec3(1.0, 0.56, 0.2) * r * r * r * 0.55 + vec3(1.0, 0.78, 0.48) * smoothstep(0.62, 0.86, r) * 1.6;
  }
  gl_FragColor = vec4(light * vLight, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'lamp-glow';
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.layers.set(1); // like the grass, left out of the water mirror
  // Nothing to draw by day, nor in passes with a foreign material (ambient occlusion).
  mesh.onBeforeRender = (_r, _s, _c, _g, used) => {
    g.instanceCount = used === material && lampLight.value.x > 0.01 ? n : 0;
  };
  return mesh;
}
