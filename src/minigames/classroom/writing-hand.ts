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
    spine: [[0, 0.3, 0, 0]],
    handL: [[0, -0.16, 0.8, -0.34]],
    handR: [[0, 0.14, 0.8, -0.36]],
    elbowL: [[0, -0.75, -0.45, 0.4]],
    elbowR: [[0, 0.75, -0.45, 0.4]],
    dir: [[0, -0.62, 0.12, -0.78]],
    face: [[0, -0.42, -0.9, 0.1]],
    twist: [[0, 0.6, 0]],
    wrist: [[0, -0.4, 0]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.12, 0.62]],
  },
});

const tip = new Vector3(),
  hand = new Vector3(),
  other = new Vector3(),
  lean = new Vector3(),
  UP = new Vector3(0, 1, 0),
  turn = new Quaternion();

export class WritingHand {
  readonly pen: Group;
  /** Where the pen is on the sheet now, and where it wants to be. */
  readonly at = { x: 0.9, y: 0.2 };
  readonly goal = { x: 0.9, y: 0.2 };
  /** Over the paper (m); 0 writes. */
  lift = 0.02;
  /** The hand reaches for this instead (a bundle, the paper's edge). */
  reach: Vector3 | undefined;
  /** 0 writes, 1 reaches. */
  private away = 0;
  private readonly far = new Vector3();
  private readonly tracks;

  constructor(
    stage: ClassStage,
    private readonly body: Athlete,
    readonly desk: Desk,
    private readonly seated: boolean,
    color = '#1d3f94',
  ) {
    const stance = writingStance(seated);
    this.tracks = stance.tracks;
    body.stand(stance);
    this.pen = penModel(stage, color);
    stage.frame.add(this.pen);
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
    // The pen leans back over the hand.
    pen.position.copy(tip);
    turned(0.42, 0.78, 0.46, lean).normalize();
    pen.quaternion.copy(turn.setFromUnitVectors(UP, lean));
    pen.visible = writes && this.away < 0.5;
    turned(0.052, 0.036, 0.058, hand).add(tip);
    if (!this.reach && this.away < 0.02) this.far.copy(hand);
    hand.lerp(this.far, this.away);
    this.row(tracks.handR![0]!, hand);
    // The other one beside the sheet, so that every word can be read.
    if (this.seated) onDesk(desk, -0.62, 0.92, 0.04, other);
    else onDesk(desk, -0.33, 0.8, 0.03, other);
    this.row(tracks.handL![0]!, other);
    // Flat on the paper that is moved, round the pen while writing.
    tracks.curl![0]![2] = 0.62 - 0.42 * this.away;
  }

  /** From here on the hand starts where it is. */
  from(p: Vector3) {
    this.far.copy(p);
  }
}
