import {
  BufferGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Vector3,
  SphereGeometry,
} from 'three';
import type { Material } from 'three';

// Things that bend while the game runs: cables, hoses, a stream of chai, the
// stem of a plant that does not stop growing. And drops that fly.

const RINGS = 20,
  SIDES = 7;

/** A round tube along a curve with four points; nothing is made anew. */
export class Tube {
  readonly mesh: Mesh<BufferGeometry, Material>;
  readonly a = new Vector3();
  readonly b = new Vector3();
  readonly c = new Vector3();
  readonly d = new Vector3();
  /** How much of the curve is drawn, 0..1. */
  length = 1;
  private readonly at: Float32BufferAttribute;
  private readonly out: Float32BufferAttribute;
  private readonly p = new Vector3();
  private readonly t = new Vector3();
  private readonly u = new Vector3();
  private readonly v = new Vector3();
  private readonly last = new Vector3();

  constructor(
    material: Material,
    /** Thickness (radius, m) along the curve. */
    readonly radius: (t: number) => number,
  ) {
    const g = new BufferGeometry();
    const n = (RINGS + 1) * SIDES;
    this.at = new Float32BufferAttribute(new Float32Array(n * 3), 3);
    this.out = new Float32BufferAttribute(new Float32Array(n * 3), 3);
    this.at.setUsage(DynamicDrawUsage);
    this.out.setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.at);
    g.setAttribute('normal', this.out);
    const index: number[] = [];
    for (let i = 0; i < RINGS; i += 1)
      for (let k = 0; k < SIDES; k += 1) {
        const a = i * SIDES + k,
          b = i * SIDES + ((k + 1) % SIDES);
        index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
      }
    g.setIndex(index);
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }

  /** A place on the curve. */
  point(t: number, out: Vector3): Vector3 {
    const s = 1 - t;
    return out
      .copy(this.a)
      .multiplyScalar(s * s * s)
      .addScaledVector(this.b, 3 * s * s * t)
      .addScaledVector(this.c, 3 * s * t * t)
      .addScaledVector(this.d, t * t * t);
  }

  update() {
    const { p, t, u, v, last } = this;
    v.set(0, 0, 1);
    for (let i = 0; i <= RINGS; i += 1) {
      const k = (i / RINGS) * this.length;
      this.point(k, p);
      this.point(Math.min(1, k + 0.02), t);
      if (k > 0.975) {
        this.point(k - 0.02, last);
        t.copy(p).sub(last);
      } else t.sub(p);
      if (t.lengthSq() < 1e-12) t.set(0, 1, 0);
      t.normalize();
      // A frame that turns as little as possible from ring to ring.
      u.crossVectors(v, t);
      if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
      u.normalize();
      v.crossVectors(t, u).normalize();
      const r = this.radius(i / RINGS);
      for (let s = 0; s < SIDES; s += 1) {
        const w = (s / SIDES) * Math.PI * 2,
          c = Math.cos(w),
          q = Math.sin(w);
        const nx = u.x * c + v.x * q,
          ny = u.y * c + v.y * q,
          nz = u.z * c + v.z * q;
        const n = i * SIDES + s;
        this.at.setXYZ(n, p.x + nx * r, p.y + ny * r, p.z + nz * r);
        this.out.setXYZ(n, nx, ny, nz);
      }
    }
    this.at.needsUpdate = this.out.needsUpdate = true;
  }
}

/** Drops of chai or water that fly, fall and leave a flat spot. */
export class Drops {
  readonly mesh: InstancedMesh<SphereGeometry, MeshStandardMaterial>;
  private readonly fly: Float32Array;
  private readonly one = new Object3D();
  private next = 0;
  /** Height of the ground below, for each drop asked anew. */
  floor: (x: number, z: number) => number = () => 0;

  constructor(
    readonly most: number,
    color: string,
    private readonly random: () => number,
  ) {
    this.mesh = new InstancedMesh(
      new SphereGeometry(1, 7, 5),
      new MeshStandardMaterial({ color, roughness: 0.2 }),
      most,
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    // x y z, vx vy vz, size, life (below 0: lies there)
    this.fly = new Float32Array(most * 8);
    this.one.scale.setScalar(0);
    this.one.updateMatrix();
    for (let i = 0; i < most; i += 1) this.mesh.setMatrixAt(i, this.one.matrix);
  }

  emit(
    p: Readonly<Vector3>,
    vx: number,
    vy: number,
    vz: number,
    count = 1,
    wide = 0.3,
    size = 0.007,
  ) {
    const r = this.random;
    for (let i = 0; i < count; i += 1) {
      const k = this.next * 8;
      this.next = (this.next + 1) % this.most;
      this.fly[k] = p.x;
      this.fly[k + 1] = p.y;
      this.fly[k + 2] = p.z;
      this.fly[k + 3] = vx + (r() - 0.5) * wide;
      this.fly[k + 4] = vy + (r() - 0.5) * wide;
      this.fly[k + 5] = vz + (r() - 0.5) * wide;
      this.fly[k + 6] = size * (0.6 + r() * 0.8);
      this.fly[k + 7] = 1;
    }
  }

  update(dt: number) {
    const { fly, one, mesh } = this;
    for (let i = 0; i < this.most; i += 1) {
      const k = i * 8;
      if (fly[k + 7]! <= 0) continue;
      fly[k + 4] = fly[k + 4]! - 9.8 * dt;
      fly[k] = fly[k]! + fly[k + 3]! * dt;
      fly[k + 1] = fly[k + 1]! + fly[k + 4]! * dt;
      fly[k + 2] = fly[k + 2]! + fly[k + 5]! * dt;
      const s = fly[k + 6]!;
      const floor = this.floor(fly[k]!, fly[k + 2]!);
      one.position.set(fly[k]!, fly[k + 1]!, fly[k + 2]!);
      if (fly[k + 1]! < floor + 0.002) {
        // It lies there now, flat.
        fly[k + 7] = 0;
        one.position.y = floor + 0.002;
        one.scale.set(s * 2.3, 0.0012, s * 2.3);
      } else
        one.scale.set(
          s,
          s * (1 + Math.min(1.4, Math.abs(fly[k + 4]!) * 0.35)),
          s,
        );
      one.updateMatrix();
      mesh.setMatrixAt(i, one.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}

/** Torn cardboard, a crack in a hose: a dark zigzag along x, 1 m long. */
export function crackShape(): BufferGeometry {
  const n = 9;
  const at: number[] = [],
    index: number[] = [];
  for (let i = 0; i <= n; i += 1) {
    const x = i / n - 0.5,
      y = i === 0 || i === n ? 0 : (i % 2 ? 1 : -1) * 0.07;
    const w = i === 0 || i === n ? 0.004 : 0.04;
    at.push(x, y + w, 0, x, y - w, 0);
    if (i) {
      const k = i * 2;
      index.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new Float32BufferAttribute(at, 3));
  out.setIndex(index);
  out.computeVertexNormals();
  return out;
}
