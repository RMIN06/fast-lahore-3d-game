import * as THREE from 'three';

// The motorbike of the campus (art/vehicles.py) is one solid piece, leaning on
// its side stand. Here its wheels turn, its bars steer and its stand folds: every
// corner knows to which part it belongs, and the graphics card moves the parts.

/** Radius of the wheels and half of the way between them (m). */
export const WHEEL = 0.285,
  BASE = 0.6;
/** The model leans on its stand by so much. */
export const LEAN = (7.5 * Math.PI) / 180;
/** The exhaust ends here (upright, nose along +X). */
export const PIPE = [-0.9, 0.337, 0.14] as const;

export const FIXED = 0,
  REAR = 1,
  FRONT = 2,
  BARS = 3,
  STAND = 4;

/** Which part a corner of the upright model belongs to. */
export function partOf(x: number, y: number, z: number): number {
  const side = Math.abs(z);
  for (const at of [-BASE, BASE]) {
    const r = Math.hypot(x - at, y - WHEEL);
    // The ends of fork and swing arm lie inside the hub.
    if (r < WHEEL + 0.002 && r > 0.03 && side < 0.0556)
      return at < 0 ? REAR : FRONT;
  }
  if (y < 0.06 && z < -0.15) return STAND;
  // Everything before the line through the steering head, and the bars on it.
  if (x > 0.15 && (y > 0.93 || x > 0.36 - (y - 0.8) * 0.3125 + 0.004))
    return BARS;
  return FIXED;
}

// Place and pose are uniforms, not instance buffers: a buffer that is written in
// every picture makes the graphics chip wait (20 ms for a picture instead of 10).
const head = (most: number) => `
  uniform mat4 uBikeAt[${most}]; uniform vec3 uBikePose[${most}];
  #define instanceMatrix uBikeAt[gl_InstanceID]
  #define aPose uBikePose[gl_InstanceID]
  attribute float aPart;
  void bikeTurn(inout vec3 p, inout vec3 n) {
    if (aPart < 0.5) return;
    if (aPart < 2.5) {
      vec2 hub = vec2(aPart < 1.5 ? -${BASE} : ${BASE}, ${WHEEL});
      float c = cos(aPose.x), s = sin(aPose.x); mat2 m = mat2(c, s, -s, c);
      p.xy = hub + m * (p.xy - hub); n.xy = m * n.xy;
    }
    if (aPart > 1.5 && aPart < 3.5) {
      vec3 k = normalize(vec3(-0.025, 0.08, 0.0)), o = vec3(0.36, 0.8, 0.0), q = p - o;
      float c = cos(aPose.y), s = sin(aPose.y);
      p = o + q * c + cross(k, q) * s + k * dot(k, q) * (1.0 - c);
      n = n * c + cross(k, n) * s + k * dot(k, n) * (1.0 - c);
    }
    if (aPart > 3.5) {
      vec2 o = vec2(-0.05, 0.23); float c = cos(aPose.z), s = sin(aPose.z);
      p.xy = o + mat2(c, s, -s, c) * (p.xy - o); p.z += 0.05 * smoothstep(0.0, 1.3, -aPose.z);
    }
  }`;
const vertex = (code: string, normal: boolean, most: number) =>
  code
    .replace('#include <common>', `#include <common>\n${head(most)}`)
    .replace(
      normal ? '#include <beginnormal_vertex>' : '#include <begin_vertex>',
      normal
        ? '#include <beginnormal_vertex>\nvec3 bikeAt = position; bikeTurn(bikeAt, objectNormal);'
        : '#include <begin_vertex>\nvec3 bikeN = vec3(0.0, 1.0, 0.0); bikeTurn(transformed, bikeN);',
    )
    .replace(
      '#include <begin_vertex>',
      normal
        ? '#include <begin_vertex>\ntransformed = bikeAt;'
        : '#include <begin_vertex>',
    );

/** Bikes that move: one draw call for all. */
export class Bikes {
  readonly mesh: THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >;
  /** Turn of the wheels, of the bars, of the stand; for every bike. */
  private readonly pose: THREE.Vector3[];
  private readonly at: THREE.Matrix4[];
  private readonly shadow: THREE.MeshDepthMaterial;

  /** Takes over what loadVehicle('bike') gave. */
  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.MeshStandardMaterial,
    most: number,
  ) {
    geometry.rotateX(LEAN);
    const p = geometry.getAttribute('position'),
      part = new Float32Array(p.count);
    for (let i = 0; i < p.count; i += 1)
      part[i] = partOf(p.getX(i), p.getY(i), p.getZ(i));
    geometry.setAttribute('aPart', new THREE.BufferAttribute(part, 1));
    this.pose = Array.from({ length: most }, () => new THREE.Vector3());
    this.at = Array.from({ length: most }, () => new THREE.Matrix4());
    const moves = {
      uBikeAt: { value: this.at },
      uBikePose: { value: this.pose },
    };
    const before = material.onBeforeCompile.bind(material);
    material.onBeforeCompile = (s, r) => {
      before(s, r);
      Object.assign(s.uniforms, moves);
      s.vertexShader = vertex(s.vertexShader, true, most);
    };
    material.customProgramCacheKey = () => `vehicle-moves-${most}`;
    this.shadow = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
    });
    this.shadow.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, moves);
      s.vertexShader = vertex(s.vertexShader, false, most);
    };
    this.shadow.customProgramCacheKey = () => `vehicle-moves-depth-${most}`;
    this.mesh = new THREE.InstancedMesh(geometry, material, most);
    this.mesh.customDepthMaterial = this.shadow;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  /** @param roll way of the wheels (m, forward). `stand`: 1 down … 0 folded. */
  set(i: number, at: THREE.Matrix4, roll: number, bars: number, stand: number) {
    this.at[i]!.copy(at);
    this.pose[i]!.set(-roll / WHEEL, bars, -1.35 * (1 - stand));
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.shadow.dispose();
    this.mesh.dispose();
  }
}
