import {
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';
import type { Object3D } from 'three';
import type { Athlete, Stance } from '../sports/athlete';
import { TALL, WIDE } from './quiz-paper';
import type { ClassStage } from './stage';
import { ease } from './stage';

// Somebody writes on a sheet of paper: the player at the own desk, the teacher
// at the big one. The place on the paper leads; pen, hand and arm follow it.

/** A sheet on a desk; `yaw` 0 for a writer who looks at the board. */
export interface Desk {
  x: number;
  z: number;
  top: number;
  yaw: number;
}

/** A place on the sheet (shares, y down) in the room's frame. */
export function onDesk(
  d: Desk,
  x: number,
  y: number,
  up: number,
  out: Vector3,
): Vector3 {
  const lx = (x - 0.5) * WIDE,
    lz = (y - 0.5) * TALL;
  const c = Math.cos(d.yaw),
    s = Math.sin(d.yaw);
  return out.set(d.x + c * lx + s * lz, d.top + up, d.z - s * lx + c * lz);
}

/** Pen: the tip at the origin, the end along +Y. */
export function penModel(stage: ClassStage, color: string): Group {
  const g = new Group();
  const plain = (c: string, roughness: number, metalness = 0) =>
    stage.own(new MeshStandardMaterial({ color: c, roughness, metalness }));
  const barrel = plain(color, 0.28),
    metal = plain('#c9ccd2', 0.25, 0.8);
  const part = (
    geometry: CylinderGeometry | ConeGeometry | CapsuleGeometry,
    material: MeshStandardMaterial,
    y: number,
  ) => {
    const m = new Mesh(stage.own(geometry), material);
    m.position.y = y;
    m.castShadow = true;
    g.add(m);
  };
  part(new ConeGeometry(0.0036, 0.013, 12).rotateX(Math.PI), metal, 0.0065);
  part(new CylinderGeometry(0.004, 0.0037, 0.118, 14), barrel, 0.072);
  part(new CapsuleGeometry(0.0042, 0.004, 3, 12), barrel, 0.133);
  part(
    new CylinderGeometry(0.0012, 0.0012, 0.036, 6).translate(0.0054, 0, 0),
    metal,
    0.112,
  );
  return g;
}

/** Tracks of the arms that move with the paper. */
export const writingStance = (seated: boolean): Stance => ({
  width: 0.13,
  stagger: 0,
  hold: true,
  tracks: {
    ...(seated
      ? {
          hip: [[0, 0, -0.385, 0.06]],
          turn: [[0, -0.06, 0, 0]],
          footL: [[0, -0.13, 0, -0.36]],
          footR: [[0, 0.13, 0, -0.36]],
          step: [[0, 1, 1]],
          toe: [[0, 0, 0]],
        }
      : {}),
    // Standing at a desk one bends over the sheet, or the arm is too short.
    spine: [[0, seated ? 0.3 : 0.5, 0, 0]],
    handL: [[0, -0.16, 0.8, -0.34]],
    handR: [[0, 0.14, 0.8, -0.36]],
    elbowL: [[0, ...(seated ? [-0.75, -0.45, 0.4] : [-1, -0.2, 0.2])]],
    elbowR: [[0, 0.75, -0.45, 0.4]],
    dir: [[0, 0, 0, -1]],
    face: [[0, 0, -1, 0]],
    twist: [[0, 0.6, 0]],
    wrist: [[0, -0.4, 0]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.12, 0.62]],
  },
});

/**
 * Three fingers hold a pen and the hand lies on its side: where the fingers
 * point and where the palm looks (as the writer sees it), the bends of all
 * fingers (body.ts, `digits`), and where the tip of the pen is seen from the
 * wrist: along the fingers, out of the palm, to the thumb side (m).
 */
export const PEN = {
  fingers: new Vector3(-0.644, 0.417, -0.642),
  palm: new Vector3(-0.636, -0.758, 0.145),
  bends: [
    [1.496, 0.482, 0.129, -0.284],
    [1.064, 1.123, 0.376, 0.308],
    [1.05, 1.15, 0.45, 0],
    [1.1, 1.2, 0.45, 0],
    [-0.196, -0.064, -0.502, 0.941, 1.156],
  ],
  tip: new Vector3(0.0808, 0.0762, -0.0035),
  /** From the tip of the pen to the fingers (m). */
  up: 0.032,
  /** Over the root of the index finger lies the pen: along, palm, side (m). */
  rests: new Vector3(-0.03, 0.012, 0.022),
};
/** From the wrist to the point of the palm that the solver leads (body.ts). */
export const PALM = [0.075, 0.03] as const;

/** The same two for a hand that lies on a sheet and moves it. */
const FLAT = [new Vector3(-0.25, -0.08, -1), new Vector3(0, -1, 0)] as const;

const F = new Vector3(),
  P = new Vector3(),
  S = new Vector3(),
  held = new Vector3(),
  end = new Vector3();
const tip = new Vector3(),
  hand = new Vector3(),
  other = new Vector3(),
  lean = new Vector3(),
  UP = new Vector3(0, 1, 0),
  turn = new Quaternion();

const set = (row: number[], v: Vector3) => {
  row[1] = v.x;
  row[2] = v.y;
  row[3] = v.z;
};

export class WritingHand {
  readonly pen: Group;
  /** Where the pen is on the sheet now, and where it wants to be. */
  readonly at = { x: 0.9, y: 0.2 };
  readonly goal = { x: 0.9, y: 0.2 };
  private readonly lap: boolean;
  /** Over the paper (m); 0 writes. */
  lift = 0.02;
  /** The hand reaches for this instead (a bundle, the paper's edge). */
  reach: Vector3 | undefined;
  /** 0 writes, 1 reaches. */
  private away = 0;
  private readonly far = new Vector3();
  /** Where the tip of the pen is in this hand (PEN.tip). */
  private readonly nib = PEN.tip.clone();
  private readonly tracks;

  constructor(
    stage: ClassStage,
    private readonly body: Athlete,
    readonly desk: Desk,
    private readonly seated: boolean,
    color = '#1d3f94',
  ) {
    this.lap = seated && stage.room.tablet;
    const stance = writingStance(seated);
    this.tracks = stance.tracks;
    body.stand(stance);
    this.pen = penModel(stage, color);
    stage.frame.add(this.pen);
    if (!seated) stage.close.push(body);
  }

  /** Room place → the body's own, for its height. */
  private row(row: number[], p: Vector3) {
    const { body } = this;
    const k = body.solver.scale;
    body.local(p, p);
    row[1] = p.x / k;
    row[2] = p.y / k;
    row[3] = p.z / k;
  }

  update(dt: number, writes: boolean) {
    const { at, goal, desk, tracks, pen } = this;
    const e = ease(17, dt);
    at.x += (goal.x - at.x) * e;
    at.y += (goal.y - at.y) * e;
    this.away += (Number(Boolean(this.reach)) - this.away) * ease(8, dt);
    if (this.reach) this.far.lerp(this.reach, ease(11, dt));
    onDesk(desk, at.x, at.y, 0.0015 + this.lift, tip);
    const c = Math.cos(desk.yaw),
      s = Math.sin(desk.yaw);
    const turned = (x: number, y: number, z: number, out: Vector3) =>
      out.set(c * x + s * z, y, -s * x + c * z);
    pen.position.copy(tip);
    pen.visible = writes && this.away < 0.5;
    // Hand and fingers as they hold a pen; `grip` closes them round it.
    F.copy(PEN.fingers).lerp(FLAT[0], this.away).normalize();
    P.copy(PEN.palm).lerp(FLAT[1], this.away);
    P.addScaledVector(F, -P.dot(F)).normalize();
    S.crossVectors(F, P);
    set(tracks.dir![0]!, this.body.solver.aim(1, F, P, lean));
    set(tracks.face![0]!, P);
    held
      .set(0, 0, 0)
      .addScaledVector(F, PALM[0] - this.nib.x)
      .addScaledVector(P, PALM[1] - this.nib.y)
      .addScaledVector(S, -this.nib.z);
    turned(held.x, held.y, held.z, hand).add(tip);
    if (!this.reach && this.away < 0.02) this.far.copy(hand);
    hand.lerp(this.far, this.away);
    this.row(tracks.handR![0]!, hand);
    // The other one beside the sheet, so that every word can be read.
    // A small table on the chair has no room for it: it lies on the lap.
    if (this.lap) onDesk(desk, -0.5, 1.5, -0.1, other);
    else if (this.seated) onDesk(desk, -0.62, 0.92, 0.04, other);
    // Far up the sheet: a steep arm would hide the hand under its sleeve.
    else onDesk(desk, -0.4, 0.36, 0.03, other);
    this.row(tracks.handL![0]!, other);
    // Flat on the paper that is moved, round the pen while writing.
    tracks.curl![0]![2] = 0.62 - 0.42 * this.away;
  }

  /** After the body has moved: fingers round the pen, the pen through them. */
  grip() {
    const { body, pen, nib } = this,
      { solver } = body;
    solver.digits(1, PEN.bends, 1 - this.away);
    const wrist = solver.joints.get('hand_r')?.bone;
    if (!pen.visible || !wrist || !solver.joints.has('thumb_03_r')) return;
    wrist.updateWorldMatrix(true, true);
    // All in the hand's own axes: small and large hands hold it alike.
    this.seen(wrist, 'index_03_r', 0.55, held);
    held.add(this.seen(wrist, 'thumb_03_r', 0.55, end)).multiplyScalar(0.5);
    this.seen(wrist, 'index_01_r', 0, end).add(PEN.rests);
    end.sub(held).normalize();
    if (this.away < 0.02) nib.copy(held).addScaledVector(end, -PEN.up);
    // Drawn from the tip that is on the paper to where the fingers are.
    this.pad('index_03_r', held);
    held.add(this.pad('thumb_03_r', end)).multiplyScalar(0.5);
    pen.parent!.worldToLocal(held);
    lean.subVectors(held, pen.position);
    if (lean.length() < 0.008) return;
    pen.quaternion.copy(turn.setFromUnitVectors(UP, lean.normalize()));
  }
  /** The end of a finger in the world. */
  private pad(name: string, out: Vector3, share = 0.55) {
    const { bone } = this.body.solver.joints.get(name)!;
    return out
      .copy(bone.position)
      .multiplyScalar(share)
      .applyMatrix4(bone.matrixWorld);
  }
  /** The same, or a joint, from the wrist in the hand's own axes. */
  private seen(wrist: Object3D, name: string, share: number, out: Vector3) {
    this.pad(name, out, share);
    return this.body.solver.own(1, wrist.worldToLocal(out));
  }

  /** From here on the hand starts where it is. */
  from(p: Vector3) {
    this.far.copy(p);
  }
}
