import { Quaternion, Vector3 } from 'three';
import type { Group, Object3D } from 'three';
import type { Athlete } from '../../minigames/sports/athlete';
import type { Motion } from '../../minigames/sports/athlete';
import { handTo, pose } from '../scene/set';

// The two hands of somebody who writes at a table, seen by themselves. The tip
// of the pen leads; the hand lies below and to the right of it, so that the
// words before the pen can be read. The pen is a thing of its own: it leans in
// the hand, or it lies on the table while the hand does something else.

type Row = [number, number, number, number];

/** How the hand lies on the paper. Metres and radians. */
export const HOLD = {
  /** From the tip of the pen to the wrist: along the forearm, and up. */
  back: 0.142,
  up: 0.05,
  /** Where the end of the pen points to: back along the arm, and up. */
  lean: [0.62, 0.8],
  /** The palm turned down, the wrist bent, the fingers closed. */
  twist: 1,
  bend: 0,
  curl: 0.44,
};
const DOWN = new Vector3(0, -1, 0);

/** Shorter arms: so much nearer (m) somebody sits, that the pen stays in the hand. */
export const nearer = (you: Athlete) => Math.max(0, 1 - you.solver.scale) * 1.3;

export class PenHands {
  readonly motion: Motion;
  /** A thin pen sits deeper in the hand than a marker. */
  back = HOLD.back;
  private readonly right: Row = [0, 0.2, 0.8, -0.3];
  private readonly left: Row = [0, -0.27, 0.8, -0.3];
  private readonly twist: [number, number, number] = [0, 0.7, HOLD.twist];
  private readonly bend: [number, number, number] = [0, -0.1, HOLD.bend];
  private readonly curl: [number, number, number] = [0, 0.16, HOLD.curl];
  /** 0: the pen is in the hand, 1: it lies there. */
  private laid = 1;
  private readonly rest = new Vector3();
  private readonly now = new Vector3();
  private readonly lean = new Vector3();
  /** From the tip along the arm (unit): right and towards you. */
  private bx = 0.5;
  private bz = 0.86;
  private readonly turn = new Quaternion();
  private readonly tmp = new Vector3();

  constructor(
    private readonly you: Athlete,
    /** The table: right is +x, towards you is +z. */
    private readonly root: Object3D,
    readonly pen: Group,
    /** Where the tip is on the pen's own +y. */
    tip: number,
    lies: readonly [number, number, number],
  ) {
    for (const o of pen.children) o.position.y -= tip;
    this.rest.set(...lies);
    root.add(pen);
    this.motion = pose(
      {
        handR: [this.right],
        handL: [this.left],
        twist: [this.twist],
        wrist: [this.bend],
        curl: [this.curl],
      },
      0.12,
    );
    this.place(1);
  }

  private reach(row: Row, x: number, y: number, z: number, k: number) {
    const [, a, b, c] = row;
    this.root.localToWorld(this.tmp.set(x, y, z));
    handTo(this.you, row, this.tmp.x, this.tmp.y, this.tmp.z);
    row[1] = a + (row[1] - a) * k;
    row[2] = b + (row[2] - b) * k;
    row[3] = c + (row[3] - c) * k;
  }
  private shape(twist: number, bend: number, curl: number, k: number) {
    this.twist[2] += (twist - this.twist[2]) * k;
    this.bend[2] += (bend - this.bend[2]) * k;
    this.curl[2] += (curl - this.curl[2]) * k;
  }

  /** Which way the hand points on the table now: from the palm to the wrist. */
  private point(dt: number) {
    const { solver } = this.you;
    this.you.world(this.tmp.copy(solver.hand(1).at), this.tmp);
    this.root.worldToLocal(this.tmp);
    this.you.palm(1, this.lean);
    this.root.worldToLocal(this.lean);
    const dx = this.tmp.x - this.lean.x,
      dz = Math.max(0.02, this.tmp.z - this.lean.z);
    const l = Math.hypot(dx, dz),
      k = Math.min(1, dt * 8);
    this.bx += (dx / l - this.bx) * k;
    this.bz += (dz / l - this.bz) * k;
  }
  /** The tip of the pen goes to a place; `rate` per second. */
  write(dt: number, x: number, y: number, z: number, rate: number) {
    this.point(dt);
    // Far to the right the arm comes from the side: more room for the words.
    // Far to the left it is stretched, and the hand comes nearer to the pen.
    const back = this.back + Math.min(0.15, Math.max(-0.15, x)) * 0.13;
    const a = this.bx * back,
      b = HOLD.up,
      c = this.bz * back;
    this.reach(this.right, x + a, y + b, z + c, 1 - Math.exp(-rate * dt));
    this.shape(HOLD.twist, HOLD.bend, HOLD.curl, Math.min(1, dt * 9));
    this.laid = Math.max(0, this.laid - dt * 5);
    // Where the hand really is, so that pen and fingers stay together.
    const k = this.you.solver.scale;
    const [, rx, ry, rz] = this.right;
    this.you.world(this.now.set(rx * k, ry * k, rz * k), this.now);
    this.root.worldToLocal(this.now);
    this.now.x -= a;
    this.now.y -= b;
    this.now.z -= c;
    this.place(this.laid);
    if (this.laid === 0) this.rest.copy(this.now);
  }
  /**
   * The wrist goes to a place without the pen. `flat` 1: the palm looks down
   * and the fingers are straight, 0: the hand is round a glass.
   */
  empty(
    dt: number,
    x: number,
    y: number,
    z: number,
    rate: number,
    flat: number,
    table: number,
  ) {
    this.reach(this.right, x, y, z, 1 - Math.exp(-rate * dt));
    this.shape(flat * 1.35, flat * -0.15, 0.42 - 0.3 * flat, dt * 9);
    this.laid = Math.min(1, this.laid + dt * 5);
    this.rest.y = table + 0.008;
    this.place(this.laid);
  }
  other(dt: number, x: number, y: number, z: number, rate: number) {
    this.reach(this.left, x, y, z, 1 - Math.exp(-rate * dt));
  }
  private place(laid: number) {
    const { pen, lean } = this;
    const [back, up] = HOLD.lean as [number, number];
    pen.position.copy(this.now).lerp(this.rest, laid);
    lean.set(this.bx * back, up * (1 - laid) + 0.01, this.bz * back);
    pen.quaternion.copy(this.turn.setFromUnitVectors(DOWN, lean.normalize()));
  }
}
