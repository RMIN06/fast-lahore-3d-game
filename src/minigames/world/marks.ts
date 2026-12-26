import * as THREE from 'three';
import type { Vec3 } from '../types';

// Marks a game sets into the campus: a soft column of light over a goal, rings
// on the ground, arrows along a way. Unlit and see-through; no lights.

const glow = (color: number, opacity: number, fragment: string) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uClock: { value: 0 },
    },
    vertexShader: /* glsl */ `
varying vec2 vAt; varying float vFace; varying float vFar;
void main(){
  vAt = uv;
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  vec4 eye = modelViewMatrix * p;
  vFar = length(eye.xyz);
  vFace = abs(dot(normalize(normalMatrix * normal).xz, normalize(eye.xz)));
  gl_Position = projectionMatrix * eye;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uColor; uniform float uOpacity; uniform float uClock; varying vec2 vAt; varying float vFace; varying float vFar;
void main(){
  float a;
  ${fragment}
  gl_FragColor = vec4(uColor, a * uOpacity);
  #include <colorspace_fragment>
}`,
  });

/** A ring lying on the ground, breathing slowly. */
const RING = /* glsl */ `
  float r = length(vAt - 0.5) * 2.0;
  a = smoothstep(0.78, 0.9, r) * smoothstep(1.0, 0.95, r) + 0.16 * smoothstep(1.0, 0.2, r) * (0.75 + 0.25 * sin(uClock * 2.4));`;
/** Soft at its sides, and gone for somebody who comes close or stands in it. */
const COLUMN = /* glsl */ `
  a = smoothstep(0.05, 0.85, vFace) * smoothstep(3.0, 9.0, vFar) * pow(1.0 - clamp(vAt.y, 0.0, 1.0), 2.2) * (0.72 + 0.28 * sin(vAt.y * 26.0 - uClock * 3.0));`;
/** A chevron: two bars that meet in front. */
const ARROW = /* glsl */ `
  float side = abs(vAt.x - 0.5), y = vAt.y - 0.75 + side * 1.1;
  a = smoothstep(0.2, 0.15, abs(y + 0.12)) * smoothstep(0.5, 0.44, side);`;

/** Goal: a ring with a column of light that can be seen over a hedge. */
export class Beacon {
  readonly group = new THREE.Group();
  private readonly ring: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly column: THREE.Mesh<
    THREE.CylinderGeometry,
    THREE.ShaderMaterial
  >;
  constructor(parent: THREE.Object3D, color: number, radius = 1.8, height = 9) {
    this.ring = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 2, radius * 2).rotateX(-Math.PI / 2),
      glow(color, 0.95, RING),
    );
    this.ring.position.y = 0.07;
    this.column = new THREE.Mesh(
      new THREE.CylinderGeometry(
        radius * 0.86,
        radius * 0.86,
        height,
        28,
        1,
        true,
      ),
      glow(color, 0.34, COLUMN),
    );
    this.column.position.y = height / 2;
    this.ring.renderOrder = this.column.renderOrder = 20;
    this.group.add(this.ring, this.column);
    parent.add(this.group);
  }
  move(at: Vec3) {
    this.group.position.set(at[0], at[1], at[2]);
  }
  color(value: number) {
    this.ring.material.uniforms.uColor!.value.set(value);
    this.column.material.uniforms.uColor!.value.set(value);
  }
  update(dt: number) {
    this.ring.material.uniforms.uClock!.value += dt;
    this.column.material.uniforms.uClock!.value += dt;
  }
}

/** Many equal marks on the ground, drawn at once. */
export class GroundMarks {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly m = new THREE.Matrix4();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3(1, 1, 1);

  constructor(
    parent: THREE.Object3D,
    kind: 'ring' | 'arrow',
    color: number,
    private readonly most: number,
    size = 1,
    opacity = 0.8,
  ) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
      glow(color, opacity, kind === 'ring' ? RING : ARROW),
      most,
    );
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 19;
    parent.add(this.mesh);
  }
  set(list: readonly { at: Vec3; yaw?: number }[]) {
    const n = Math.min(this.most, list.length);
    for (let i = 0; i < n; i += 1) {
      const { at, yaw = 0 } = list[i]!;
      this.p.set(at[0], at[1] + 0.06, at[2]);
      this.q.setFromAxisAngle(this.up, yaw);
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  update(dt: number) {
    this.mesh.material.uniforms.uClock!.value += dt;
  }
}
