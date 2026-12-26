import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
  Shape,
  ShapeGeometry,
} from 'three';
import type { Object3D } from 'three';
import type { Vec3 } from '../types';
import { beside } from './rush-course';
import type { Mark } from './rush-course';

// A floor that has just been mopped: the shine on it, the yellow sign, and the
// bucket of somebody who will not be pleased.

type Water = Extract<Mark, { kind: 'wet' }>;

export class WetFloor {
  readonly group = new Group();
  /** Somebody has already gone over it. */
  used = false;
  readonly at: Vec3;
  readonly yaw: number;
  private readonly sign = new Group();
  private readonly owned: { dispose(): void }[] = [];
  private readonly signAt: Vec3;
  /** Bucket and mop. Hidden while the picture of a fall looks past them. */
  readonly things: Group;
  /** The sign falls: speed and angle. */
  private tip = 0;
  private spin = 0;
  /** The same for the bucket, and to which side it goes. */
  private roll = 0;
  private push = 0;
  private readonly away: number;
  private readonly bucketAt: Vec3;

  constructor(
    parent: Object3D,
    path: readonly Vec3[],
    readonly mark: Water,
    random: () => number,
  ) {
    const { at, yaw } = beside(path, mark.at + mark.long / 2, mark.lat);
    this.at = at;
    this.yaw = yaw;
    const { group } = this;
    group.position.set(at[0], at[1], at[2]);
    group.rotation.y = yaw;
    group.name = 'wet-floor';
    const w = mark.wide / 2,
      l = mark.long / 2;
    // The mop leaves round corners.
    const shape = new Shape();
    const n = 40;
    for (let i = 0; i <= n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const c = Math.cos(a),
        s = Math.sin(a);
      const k = i === n ? 1 : 0.94 + random() * 0.06;
      const x = Math.sign(c) * Math.abs(c) ** 0.35 * w * k,
        y = Math.sign(s) * Math.abs(s) ** 0.35 * l * k;
      if (i) shape.lineTo(x, y);
      else shape.moveTo(x, y);
    }
    const shine = new Mesh(
      this.own(new ShapeGeometry(shape).rotateX(-Math.PI / 2)),
      this.own(
        new MeshStandardMaterial({
          color: '#8fa6b0',
          roughness: 0.03,
          metalness: 0.35,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      ),
    );
    shine.position.y = 0.02;
    shine.receiveShadow = true;
    shine.name = 'water';
    group.add(shine);

    const yellow = this.own(
      new MeshStandardMaterial({ color: '#f2c11d', roughness: 0.55 }),
    );
    const board = this.own(new BoxGeometry(0.3, 0.62, 0.018));
    const face = typeof document === 'undefined' ? undefined : this.face();
    for (const s of [-1, 1]) {
      const b = new Mesh(
        board,
        face ? [yellow, yellow, yellow, yellow, face, face] : yellow,
      );
      b.position.set(0, 0.3, s * 0.1);
      b.rotation.x = -s * 0.3;
      b.castShadow = true;
      this.sign.add(b);
    }
    const side = random() < 0.5 ? -1 : 1;
    this.sign.position.set(side * Math.max(0.3, w - 0.75), 0, l - 0.1);
    this.sign.rotation.order = 'YXZ';
    this.sign.rotation.y = side * 0.25;
    group.add(this.sign);
    this.signAt = this.world(this.sign.position.x, this.sign.position.z);

    // Bucket and mop at the wall behind it.
    const blue = this.own(
      new MeshStandardMaterial({ color: '#2f6fb0', roughness: 0.5 }),
    );
    const wood = this.own(
      new MeshStandardMaterial({ color: '#b98a55', roughness: 0.8 }),
    );
    const rag = this.own(
      new MeshStandardMaterial({ color: '#cfcac0', roughness: 1 }),
    );
    const things = new Group();
    const add = (
      g: BoxGeometry | CylinderGeometry,
      m: MeshStandardMaterial,
    ) => {
      const o = new Mesh(this.own(g), m);
      o.castShadow = true;
      things.add(o);
      return o;
    };
    add(new CylinderGeometry(0.16, 0.12, 0.28, 18, 1), blue).position.y = 0.14;
    const stick = add(new CylinderGeometry(0.012, 0.012, 1.25, 8), wood);
    stick.position.set(-side * 0.02, 0.72, 0);
    stick.rotation.z = -side * 0.16;
    add(new CylinderGeometry(0.05, 0.1, 0.16, 10), rag).position.set(
      side * 0.07,
      0.2,
      0,
    );
    // Close to the wall, where nobody can run; in a hall beside the water.
    things.position.set(-side * Math.min(mark.edge + 0.1, w + 0.35), 0, -l);
    things.rotation.order = 'YXZ';
    this.things = things;
    this.away = -side;
    this.bucketAt = this.world(things.position.x, things.position.z);
    group.add(things);
    parent.add(group);
  }

  private own<T extends { dispose(): void }>(o: T): T {
    this.owned.push(o);
    return o;
  }
  private face() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = '#f2c11d';
    g.fillRect(0, 0, 128, 256);
    g.fillStyle = '#17181c';
    g.textAlign = 'center';
    g.font = '900 25px "Arial Narrow", Arial, sans-serif';
    g.fillText('CAUTION', 64, 44);
    g.fillText('WET', 64, 196);
    g.fillText('FLOOR', 64, 222);
    // Somebody who did not read it.
    g.strokeStyle = '#17181c';
    g.lineCap = 'round';
    g.lineWidth = 9;
    g.beginPath();
    g.arc(42, 82, 6, 0, 7);
    g.moveTo(50, 98);
    g.lineTo(66, 124);
    g.lineTo(96, 112);
    g.moveTo(66, 124);
    g.lineTo(92, 136);
    g.moveTo(54, 104);
    g.lineTo(34, 116);
    g.moveTo(54, 104);
    g.lineTo(76, 92);
    g.stroke();
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(24, 152);
    g.lineTo(104, 152);
    g.stroke();
    const t = this.own(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    return this.own(new MeshStandardMaterial({ map: t, roughness: 0.55 }));
  }

  private world(x: number, z: number): Vec3 {
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    return [this.at[0] + c * x + s * z, this.at[1], this.at[2] - s * x + c * z];
  }

  /** Is this point on the water? */
  holds(p: readonly number[]): boolean {
    if (Math.abs(p[1]! - this.at[1]) > 1) return false;
    const dx = p[0]! - this.at[0],
      dz = p[2]! - this.at[2];
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    return (
      Math.abs(c * dx - s * dz) < this.mark.wide / 2 &&
      Math.abs(s * dx + c * dz) < this.mark.long / 2
    );
  }
  /** Metres from the middle of it. */
  far(p: readonly number[]): number {
    return Math.abs(p[1]! - this.at[1]) > 1.5
      ? Infinity
      : Math.hypot(p[0]! - this.at[0], p[2]! - this.at[2]);
  }
  /** True once each: a foot has met the sign, or the bucket. */
  kick(p: readonly number[]): boolean {
    const { bucketAt: b } = this;
    if (
      !this.roll &&
      !this.push &&
      Math.abs(p[1]! - b[1]) < 1 &&
      Math.hypot(p[0]! - b[0], p[2]! - b[2]) < 0.4
    ) {
      this.push = 5;
      return true;
    }
    if (this.tip || this.spin) return false;
    if (
      Math.abs(p[1]! - this.signAt[1]) > 1 ||
      Math.hypot(p[0]! - this.signAt[0], p[2]! - this.signAt[2]) > 0.42
    )
      return false;
    this.spin = 4;
    return true;
  }
  update(dt: number) {
    if (this.push) {
      // Over it goes, and away from the runner.
      this.push += this.roll * 8 * dt;
      this.roll = Math.min(1.42, this.roll + this.push * dt);
      const { rotation, position } = this.things;
      rotation.z = -this.away * this.roll;
      position.x += this.away * dt * 1.6;
      position.y = 0.14 * Math.sin(this.roll);
      if (this.roll >= 1.42) this.push = 0;
    }
    if (!this.spin) return;
    this.spin += this.tip * 9 * dt;
    this.tip = Math.min(1.38, this.tip + this.spin * dt);
    if (this.tip >= 1.38) this.spin = 0;
    this.sign.rotation.x = -this.tip;
    this.sign.position.z -= this.spin * dt * 0.16;
  }
  dispose() {
    this.group.removeFromParent();
    for (const o of this.owned) o.dispose();
  }
}
