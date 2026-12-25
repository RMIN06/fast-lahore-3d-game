import * as THREE from 'three';
import { softEdge } from '../board/soft';

// What wheels leave on the ground: dark tyre marks and drops of oil, and the soft
// shade under everything that stands there. Two draw calls.

/** Height of the marks, a hair above the chalk. */
const LIFT = 0.0075;

export class Ground {
  readonly root = new THREE.Group();
  private readonly marks: THREE.InstancedMesh;
  private readonly shades: THREE.InstancedMesh;
  private readonly edge = softEdge();
  private readonly o = new THREE.Object3D();
  /** The first marks belong to the yard, the others come and go in a ring. */
  private old = 0;
  private next = 0;

  constructor(
    readonly most = 120,
    vehicles = 20,
  ) {
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const make = (opacity: number, n: number, order: number) => {
      const m = new THREE.InstancedMesh(
        flat,
        new THREE.MeshBasicMaterial({
          color: '#14110e',
          transparent: true,
          opacity,
          alphaMap: this.edge,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
        n,
      );
      m.frustumCulled = false;
      m.count = 0;
      m.renderOrder = order;
      this.root.add(m);
      return m;
    };
    this.marks = make(0.68, most, 1);
    this.shades = make(0.6, vehicles, 1);
  }

  private lay(
    mesh: THREE.InstancedMesh,
    i: number,
    x: number,
    z: number,
    long: number,
    wide: number,
    turn: number,
  ) {
    this.o.position.set(x, LIFT, z);
    this.o.rotation.set(0, turn, 0);
    this.o.scale.set(Math.max(1e-4, long), 1, Math.max(1e-4, wide));
    this.o.updateMatrix();
    mesh.setMatrixAt(i, this.o.matrix);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.count <= i) mesh.count = i + 1;
  }

  /** An empty yard; `old`: marks and stains from the days before. */
  clear(
    old: readonly (readonly [
      x: number,
      z: number,
      long: number,
      wide: number,
      turn: number,
    ])[],
  ) {
    this.marks.count = this.shades.count = 0;
    this.old = Math.min(old.length, this.most >> 1);
    for (let i = 0; i < this.old; i += 1) this.lay(this.marks, i, ...old[i]!);
    this.next = 0;
  }
  /** `n` marks side by side begin; the oldest go when there are too many. */
  begin(n = 1): number {
    const room = this.most - this.old;
    if (this.next + n > room) this.next = 0;
    const i = this.old + this.next;
    this.next += n;
    for (let k = 0; k < n; k += 1) this.lay(this.marks, i + k, 0, -99, 0, 0, 0);
    return i;
  }
  /** The mark `i` now reaches from a to b. */
  drag(i: number, ax: number, az: number, bx: number, bz: number) {
    this.lay(
      this.marks,
      i,
      (ax + bx) / 2,
      (az + bz) / 2,
      Math.hypot(bx - ax, bz - az) * 1.12,
      0.075,
      -Math.atan2(bz - az, bx - ax),
    );
  }
  shade(
    k: number,
    x: number,
    z: number,
    long: number,
    wide: number,
    turn: number,
  ) {
    this.lay(this.shades, k, x, z, long, wide, turn);
  }

  dispose() {
    for (const m of [this.marks, this.shades]) {
      (m.material as THREE.Material).dispose();
      m.geometry.dispose();
      m.dispose();
    }
    this.edge.dispose();
    this.root.removeFromParent();
  }
}
