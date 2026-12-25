import { InstancedMesh, Matrix4, Vector3 } from 'three';
import type { BufferGeometry, Mesh } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paintLook } from '../sports/look';
import { piece, rod } from '../sports/props';
import type { Stage } from '../sports/stage';
import type { Vec3 } from '../types';
import { RACK, SHOOTOUT_SPOTS } from './rules';

// Five racks round the arc for the shootout. Each stands to the right of the
// place you shoot from, its balls in a row at the height of the hand. All
// racks are one drawing, and so are all balls that still lie on them.

/** Height of the rail, room between two balls, way from the shooter (m). */
const HIGH = 0.86,
  ROOM = 0.27,
  ASIDE = 0.72;
const p = new Vector3(),
  m = new Matrix4(),
  gone = new Matrix4().makeScale(0, 0, 0);

function frame(): BufferGeometry {
  const steel = [0.12, 0.13, 0.15] as const,
    red = [0.55, 0.1, 0.07] as const;
  const half = (RACK * ROOM) / 2 + 0.03;
  const parts: BufferGeometry[] = [];
  const bar = (
    a: Vec3,
    b: Vec3,
    r: number,
    c: readonly [number, number, number],
  ) => parts.push(piece(rod(a, b, r), c as never, 0.45, 0.6));
  for (const side of [-0.085, 0.085]) {
    bar([side, HIGH - 0.09, -half], [side, HIGH - 0.09, half], 0.012, red);
    bar([side, 0.3, -half], [side, 0.3, half], 0.01, steel);
  }
  for (const end of [-half, half]) {
    for (const side of [-1, 1])
      bar([side * 0.2, 0, end], [side * 0.085, HIGH - 0.09, end], 0.013, steel);
    bar([-0.085, HIGH - 0.09, end], [0.085, HIGH - 0.09, end], 0.012, red);
    bar([-0.16, 0.3, end], [0.16, 0.3, end], 0.01, steel);
  }
  const all = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  return all;
}

export class Racks {
  private readonly rails: InstancedMesh;
  private readonly balls: InstancedMesh;
  private readonly at: Vec3[] = [];
  private rack = 0;

  constructor(
    private readonly stage: Stage,
    rim: number,
  ) {
    const n = SHOOTOUT_SPOTS.length;
    this.rails = new InstancedMesh(
      frame(),
      stage.shop.material('basket-racks', () => paintLook()),
      n,
    );
    const one = stage.shop.ball('basketball') as Mesh;
    this.balls = new InstancedMesh(one.geometry, one.material, n * RACK);
    SHOOTOUT_SPOTS.forEach(([d, angle], i) => {
      // To the right of the shooter, along his way to the ring.
      const a = rim - Math.cos(angle) * d,
        b = Math.sin(angle) * d;
      const ux = Math.cos(angle),
        ub = -Math.sin(angle);
      const ra = a - ub * ASIDE + ux * 0.1,
        rb = b + ux * ASIDE + ub * 0.1;
      stage.p(ra, rb, 0, p);
      const yaw = stage.yawTo(ra, rb, rim + (ra - a), rb - b);
      m.makeRotationY(yaw).setPosition(p.x, stage.court.y, p.z);
      this.rails.setMatrixAt(i, m);
      for (let k = 0; k < RACK; k += 1) {
        // The nearest to the ring goes first.
        const along = ((RACK - 1) / 2 - k) * ROOM;
        stage.p(ra + ux * along, rb + ub * along, HIGH, p);
        this.at.push([p.x, p.y, p.z]);
      }
    });
    for (const mesh of [this.rails, this.balls]) {
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      stage.root.add(mesh);
    }
    this.fill();
  }

  fill() {
    for (let i = 0; i < this.at.length; i += 1) this.lay(i);
    this.balls.instanceMatrix.needsUpdate = true;
  }
  private lay(i: number) {
    m.makeRotationY(i * 1.7).setPosition(...this.at[i]!);
    this.balls.setMatrixAt(i, m);
  }
  /** You come to this rack: it is full again. */
  open(rack: number) {
    this.rack = rack;
    for (let k = 0; k < RACK; k += 1) this.lay(rack * RACK + k);
    this.balls.instanceMatrix.needsUpdate = true;
  }
  next(k: number): Vec3 {
    return this.at[this.rack * RACK + k]!;
  }
  /** Ball `k` of this rack goes into the hand. */
  take(k: number): Vec3 {
    this.balls.setMatrixAt(this.rack * RACK + k, gone);
    this.balls.instanceMatrix.needsUpdate = true;
    return this.next(k);
  }
  dispose() {
    this.rails.geometry.dispose();
    this.rails.dispose();
    this.balls.dispose();
    this.stage.root.remove(this.rails, this.balls);
  }
}
