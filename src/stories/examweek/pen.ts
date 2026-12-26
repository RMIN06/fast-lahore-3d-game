import { Quaternion, Vector3 } from 'three';
import type { Group, Object3D } from 'three';
import { PALM, PEN } from '../../minigames/classroom/writing-hand';
import type { Athlete, Motion } from '../../minigames/sports/athlete';
import { handTo, pose } from '../scene/set';

// The two hands of somebody who writes at a table, seen by themselves. The tip
// of the pen leads; three fingers hold it as in the classroom, and the hand
// lies below and to the right of it, so that the words before the pen can be
// read. The pen is a thing of its own: it leans in the hand, or it lies on the
// table while the hand does something else.
// The body must stand with `hold: true`: fingers and palm are turned by hand.

type Row = [number, number, number, number];

const DOWN = new Vector3(0, -1, 0);
/** How the pen lies on the table. */
const LIES = new Vector3(0.31, 0.01, 0.53);

const F = new Vector3(),
  P = new Vector3(),
  S = new Vector3(),
  end = new Vector3();

/** Shorter arms: so much nearer (m) somebody sits, that the pen stays in the hand. */
export const nearer = (you: Athlete) => Math.max(0, 1 - you.solver.scale) * 1.3;

export class PenHands {
  readonly motion: Motion;
  private readonly right: Row = [0, 0.2, 0.8, -0.3];
  private readonly left: Row = [0, -0.27, 0.8, -0.3];
  private readonly dir: Row = [0, 0, 0, -1];
  private readonly face: Row = [0, 0, -1, 0];
  private readonly curl: [number, number, number] = [0, 0.16, 0.42];
  /** 0: the pen is in the hand, 1: it lies there. */
  private laid = 1;
  /** Where it lies, where its tip is, and the wrist without it. */
  private readonly rest = new Vector3();
  private readonly now = new Vector3();
  private readonly far = new Vector3(0.2, 0.8, -0.3);
  /** From the tip to the fingers, as they are. */
  private readonly lean = new Vector3(0.3, 0.8, 0.5);
  /** The tip of the pen seen from the wrist (writing-hand.ts). */
  private readonly nib = PEN.tip.clone();
  /** Where the forearm points to. */
  private readonly arm = new Vector3(-0.35, -0.1, -0.93);
  /** The empty hand: palm down 1, round a glass 0. */
  private flat = 1;
  private readonly turn = new Quaternion();
  private readonly tmp = new Vector3();
  private readonly wrist = new Vector3();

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
    this.now.copy(this.rest);
    root.add(pen);
    this.motion = pose(
      {
        handR: [this.right],
        handL: [this.left],
        dir: [this.dir],
        face: [this.face],
        curl: [this.curl],
      },
      0.12,
    );
    this.place();
  }

  private reach(row: Row, p: Vector3) {
    this.root.localToWorld(this.tmp.copy(p));
    handTo(this.you, row, this.tmp.x, this.tmp.y, this.tmp.z);
  }

  /** Turns the hand and brings it to the pen, or to its place without one. */
  private hand() {
    const { laid, nib, wrist } = this;
    const { solver } = this.you;
    const elbow = solver.joints.get('lowerarm_r')?.at;
    if (elbow) {
      S.subVectors(solver.hand(1).at, elbow);
      if (S.lengthSq() > 1e-4) this.arm.lerp(S.normalize(), 0.2).normalize();
    }
    const down = this.flat * 1.35;
    P.set(-Math.cos(down), -Math.sin(down), 0);
    F.copy(PEN.fingers).lerp(this.arm, laid).normalize();
    P.lerp(PEN.palm, 1 - laid);
    P.addScaledVector(F, -P.dot(F)).normalize();
    S.crossVectors(F, P);
    solver.aim(1, F, P, end);
    this.dir[1] = end.x;
    this.dir[2] = end.y;
    this.dir[3] = end.z;
    this.face[1] = P.x;
    this.face[2] = P.y;
    this.face[3] = P.z;
    wrist
      .copy(this.now)
      .addScaledVector(F, -nib.x)
      .addScaledVector(P, -nib.y)
      .addScaledVector(S, -nib.z);
    if (laid === 0) this.far.copy(wrist);
    wrist.lerp(this.far, laid);
    // The body leads the middle of the palm.
    wrist.addScaledVector(F, PALM[0]).addScaledVector(P, PALM[1]);
    this.reach(this.right, wrist);
    this.curl[2] = 0.62 + (0.42 - 0.3 * this.flat - 0.62) * laid;
    this.place();
  }

  /** The tip of the pen goes to a place; `rate` per second. */
  write(dt: number, x: number, y: number, z: number, rate: number) {
    this.now.lerp(this.tmp.set(x, y, z), 1 - Math.exp(-rate * dt));
    this.laid = Math.max(0, this.laid - dt * 5);
    this.hand();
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
    this.far.lerp(this.tmp.set(x, y, z), 1 - Math.exp(-rate * dt));
    this.flat += (flat - this.flat) * Math.min(1, dt * 9);
    this.laid = Math.min(1, this.laid + dt * 5);
    this.rest.y = table + 0.008;
    this.hand();
  }
  other(dt: number, x: number, y: number, z: number, rate: number) {
    const [, a, b, c] = this.left;
    this.reach(this.left, this.wrist.set(x, y, z));
    const k = 1 - Math.exp(-rate * dt);
    this.left[1] = a + (this.left[1] - a) * k;
    this.left[2] = b + (this.left[2] - b) * k;
    this.left[3] = c + (this.left[3] - c) * k;
  }
  private place() {
    const { pen, laid } = this;
    pen.position.copy(this.now).lerp(this.rest, laid);
    end.copy(this.lean).normalize().lerp(LIES, laid).normalize();
    pen.quaternion.copy(this.turn.setFromUnitVectors(DOWN, end));
  }

  /** After the body has moved: fingers round the pen, the pen through them. */
  grip() {
    const { you, nib, lean } = this,
      { solver } = you;
    solver.digits(1, PEN.bends, 1 - this.laid);
    const wrist = solver.joints.get('hand_r')?.bone;
    if (!wrist || this.laid > 0.5 || !solver.joints.has('thumb_03_r')) return;
    wrist.updateWorldMatrix(true, true);
    // Between the pads of thumb and index finger, in the hand's own axes.
    this.pads(lean);
    F.copy(lean);
    solver.own(1, wrist.worldToLocal(F));
    solver.own(1, wrist.worldToLocal(this.pad('index_01_r', 0, P)));
    P.add(PEN.rests).sub(F).normalize();
    if (this.laid === 0) nib.copy(F).addScaledVector(P, -PEN.up);
    this.root.worldToLocal(lean).sub(this.now);
    if (lean.length() < 0.008) lean.set(0.3, 0.8, 0.5);
    this.place();
  }
  private pads(out: Vector3) {
    this.pad('index_03_r', 0.55, out)
      .add(this.pad('thumb_03_r', 0.55, end))
      .multiplyScalar(0.5);
  }
  /** The end of a finger in the world. */
  private pad(name: string, share: number, out: Vector3) {
    const { bone } = this.you.solver.joints.get(name)!;
    return out
      .copy(bone.position)
      .multiplyScalar(share)
      .applyMatrix4(bone.matrixWorld);
  }
}
