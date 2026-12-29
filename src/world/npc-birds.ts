import {
  BufferGeometry,
  Color,
  ConeGeometry,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshLambertMaterial,
  SphereGeometry,
  Vector4,
} from 'three';
import type { Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BirdMind } from '../systems/npc-birds';
import type { Vec3 } from '../systems/npc';

// Mynas on the lawn: one draw call for the whole flock. Where each bird is goes to
// the graphics chip as a few numbers; no buffer is written while the game runs.

const COUNT = 11;

/** One part; `wing` is 0 for the body and the side for a wing. */
function part(shape: BufferGeometry, hex: string, wing = 0): BufferGeometry {
  const flat = shape.index ? shape.toNonIndexed() : shape;
  if (flat !== shape) shape.dispose();
  flat.deleteAttribute('uv');
  const { count } = flat.getAttribute('position');
  const { r, g, b } = new Color(hex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colors.set([r, g, b], i * 3);
  flat.setAttribute('color', new Float32BufferAttribute(colors, 3));
  flat.setAttribute(
    'wing',
    new Float32BufferAttribute(new Float32Array(count).fill(wing), 1),
  );
  return flat;
}

/** About 23 cm long, looks along -z, stands on y = 0. */
function birdShape(): BufferGeometry {
  const body = new SphereGeometry(1, 8, 6);
  body.scale(0.042, 0.042, 0.082);
  body.rotateX(0.32);
  body.translate(0, 0.085, 0);
  const head = new SphereGeometry(0.03, 7, 5);
  head.translate(0, 0.135, -0.072);
  const beak = new ConeGeometry(0.009, 0.032, 4);
  beak.rotateX(-Math.PI / 2);
  beak.translate(0, 0.133, -0.112);
  const tail = new SphereGeometry(1, 5, 4);
  tail.scale(0.02, 0.006, 0.055);
  tail.rotateX(0.35);
  tail.translate(0, 0.055, 0.105);
  const legs = [-1, 1].map((side) => {
    const leg = new ConeGeometry(0.005, 0.055, 3);
    leg.translate(side * 0.014, 0.028, 0.004);
    return part(leg, '#c9a02c');
  });
  const wings = [-1, 1].flatMap((side) => {
    const tri = (p: number[], hex: string) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(p, 3));
      g.computeVertexNormals();
      return part(g, hex, side);
    };
    const x = (v: number) => v * side;
    // prettier-ignore
    return [
      tri([x(0.03), 0.105, -0.05, x(0.03), 0.105, 0.05, x(0.12), 0.105, -0.045], '#3a2a20'),
      tri([x(0.12), 0.105, -0.045, x(0.03), 0.105, 0.05, x(0.12), 0.105, 0.035], '#4a382c'),
      tri([x(0.12), 0.105, -0.045, x(0.12), 0.105, 0.035, x(0.2), 0.105, 0.03], '#e9e4da'),
    ];
  });
  const parts = [
    part(body, '#4b3326'),
    part(head, '#15120f'),
    part(beak, '#e2b12e'),
    part(tail, '#1c1613'),
    ...legs,
    ...wings,
  ];
  const whole = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return whole;
}

export class GroundBirds {
  readonly mind: BirdMind;
  private readonly mesh: Mesh<InstancedBufferGeometry, MeshLambertMaterial>;
  private readonly at = Array.from({ length: COUNT }, () => new Vector4());
  private readonly pose = Array.from({ length: COUNT }, () => new Vector4());
  private clock = 0;

  constructor(
    parent: Object3D,
    spots: readonly Vec3[],
    ground: (x: number, z: number) => number,
  ) {
    this.mind = new BirdMind(spots, ground, COUNT);
    const shape = birdShape();
    const geometry = new InstancedBufferGeometry();
    for (const name of ['position', 'normal', 'color', 'wing'])
      geometry.setAttribute(name, shape.getAttribute(name));
    geometry.setAttribute(
      'bird',
      new InstancedBufferAttribute(
        Float32Array.from({ length: COUNT }, (_, i) => i),
        1,
      ),
    );
    geometry.instanceCount = COUNT;
    const material = new MeshLambertMaterial({
      name: 'ground-birds',
      vertexColors: true,
      side: 2,
    });
    const uniforms = {
      uAt: { value: this.at },
      uPose: { value: this.pose },
    };
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader =
        `uniform vec4 uAt[${COUNT}]; uniform vec4 uPose[${COUNT}];
attribute float wing; attribute float bird;\n${s.vertexShader}`
          .replace(
            '#include <beginnormal_vertex>',
            `#include <beginnormal_vertex>
int own = int(bird + 0.5);
float cosY = cos(uAt[own].w), sinY = sin(uAt[own].w);
objectNormal = vec3(objectNormal.x * cosY + objectNormal.z * sinY, objectNormal.y, objectNormal.z * cosY - objectNormal.x * sinY);`,
          )
          .replace(
            '#include <begin_vertex>',
            `vec3 b = position; vec4 how = uPose[own];
float span = max(0.0, abs(b.x) - 0.03) * step(0.5, abs(wing));
vec3 folded = vec3(wing * (0.043 - span * 0.12), b.y - 0.01 - span * 0.1, b.z * 0.55 + 0.01 + span * 0.45);
vec3 open = b + vec3(0.0, sin(how.z) * span * 1.15, 0.0);
b = mix(b, mix(folded, open, how.x), step(0.5, abs(wing)));
// The beak goes to the ground: the body tips over the feet.
float tip = -how.y * 0.95, ct = cos(tip), st = sin(tip);
vec3 q = b - vec3(0.0, 0.05, 0.0);
if (b.y > 0.05) b = vec3(q.x, q.y * ct - q.z * st, q.y * st + q.z * ct) + vec3(0.0, 0.05, 0.0);
b *= how.w;
vec3 transformed = vec3(b.x * cosY + b.z * sinY, b.y, b.z * cosY - b.x * sinY) + uAt[own].xyz;`,
          );
    };
    material.customProgramCacheKey = () => 'ground-birds';
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = 'ground-birds';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  update(dt: number, ...rest: BirdArguments): void {
    const { mind, mesh, at, pose } = this;
    mind.update(dt, ...rest);
    mesh.visible = mind.visible;
    if (!mesh.visible) return;
    this.clock += dt;
    for (let i = 0; i < COUNT; i += 1) {
      const b = mind.birds[i]!;
      at[i]!.set(b.x, b.y, b.z, b.yaw);
      pose[i]!.set(
        b.fly,
        b.peck,
        this.clock * (38 + b.own * 9) + b.own * 20,
        0.95 + b.own * 0.15,
      );
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

type BirdArguments =
  Parameters<BirdMind['update']> extends [number, ...infer R] ? R : never;
