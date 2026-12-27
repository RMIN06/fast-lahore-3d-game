import { Color, Group, Quaternion, Vector3 } from 'three';
import type { Bone, Object3D, SkinnedMesh } from 'three';
import extras from '../../../data/details/extras.json';
import type { Look } from '../../world/character-mesh';
import { newPosture } from '../sports/body';
import type { BodySolver, Feet } from '../sports/body';
import type { Figure, Players } from '../sports/players';
import { Effort } from './strain';
import type { Situation } from './strain';

// Two people at the table with their right hands together. Everything is in the
// table's frame: metres, y up from the paving, z towards the player.
//
// Order of the work: back and hips first (strain.ts), then the hips move so
// that the right shoulder is exactly one upper arm away from the elbow on its
// pad, then the arm. The elbow never leaves the pad and the hands never part.

export const TABLE = extras.armwrestling;
const TOP = TABLE.table.h,
  DEEP = TABLE.table.size[0]! / 2;
/** Elbows stand on the pads, the hands swing in an arc over them. */
export const PIVOT = TOP + 0.045;
const ARM = 0.255;
/** Everybody sits a little to the left, so that the right shoulder is behind the pad. */
const ASIDE = 0.185;
const BACK = TABLE.bench.out;
/** Furthest turn of the hands while the round goes on, and when one is on the table (rad). */
const ALMOST = 1.18,
  DOWN = 1.44;
/** From the middle of the grip to the middle of each palm. */
const APART = 0.012;
/** Hips of somebody who sits on the bench (m, from standing). */
const SEAT = -0.385;
/** Height of two hands that are shaken over the table. */
const SHAKE = 1.1;

/** Middle of the two hands for a lean of −1 … 1. */
export function handsAt(turn: number, out: Vector3): Vector3 {
  return out.set(-Math.sin(turn) * ARM, PIVOT + Math.cos(turn) * ARM, 0);
}
export const turnOf = (lean: number) =>
  Math.abs(lean) >= 1 ? Math.sign(lean) * DOWN : lean * ALMOST;

/** Bends of a hand that lies round another one: three joints, to the side; thumb: root, joints. */
const LOCKED = [
  [0.95, 1.0, 0.55, 0],
  [1.0, 1.05, 0.55, 0],
  [1.05, 1.05, 0.55, 0],
  [1.1, 1.05, 0.55, 0],
  [0.1, 0.55, -0.1, 0.45, 0.5],
];
const OPEN = [
  [0.12, 0.15, 0.1, -0.05],
  [0.1, 0.15, 0.1, 0],
  [0.12, 0.18, 0.1, 0.05],
  [0.18, 0.2, 0.12, 0.1],
  [0, 0, 0.25, 0.1, 0.1],
];
const bends = OPEN.map((row) => [...row]);

const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1);
const v = new Vector3(),
  at = new Vector3(),
  hand = new Vector3(),
  elbow = new Vector3(),
  shoulder = new Vector3(),
  free = new Vector3(),
  dir = new Vector3(),
  q = new Quaternion(),
  part = new Quaternion(),
  one = new Quaternion();

/** As BodySolver turns hips and back: forward, left, bend to the left. */
function turning(out: Quaternion, t: Vector3, k: number) {
  out.setFromAxisAngle(Y, t.y * k);
  out.multiply(one.setFromAxisAngle(X, -t.x * k));
  return out.multiply(one.setFromAxisAngle(Z, t.z * k));
}

export interface Fighter {
  id: string;
  body: 'male' | 'female';
  shirt: string;
  avatar?: Omit<Look, 'outfitColor'>;
}

/** What changes in a face; the bodies have no more than these. */
interface Face {
  lids: Bone[];
  jaw: Bone | undefined;
  eyes: Bone[];
  /** The numbers behind the bones that colour the skin (see players.ts). */
  colours: Float32Array | undefined;
  skin: [number, number, number];
}
const SKIN_AT = 15 * 16 * 4 + 4;
const HOT = new Color(1.12, 0.8, 0.78);

export class Wrestler {
  readonly root = new Group();
  readonly effort: Effort;
  private readonly figure: Figure;
  private readonly posture = newPosture();
  private readonly feet: Feet = {
    at: [new Vector3(-0.17, 0, -0.28), new Vector3(0.17, 0, -0.28)],
    yaw: [0.12, -0.12],
    pitch: [0, 0],
  };
  private readonly gaze = new Vector3(0, 0, -1);
  /** Wrist from the middle of the upright grip; measured once for each body. */
  private readonly wrist = new Vector3();
  /** The elbow on the pad in this one's own space, and the two bones. */
  private readonly pad = new Vector3();
  private upper = 0.26;
  private measured: BodySolver | undefined;
  private face: Face | undefined;
  private readonly rubbed = new Vector3();

  /** 1 the player's side, −1 across from it. */
  constructor(
    players: Players,
    who: Fighter,
    readonly side: 1 | -1,
    parent: Object3D,
  ) {
    this.figure = players.figure({
      id: who.id,
      body: who.body,
      shirt: who.shirt,
      avatar: who.avatar,
    });
    this.effort = new Effort(side);
    this.root.name = `wrestler:${who.id}`;
    this.root.position.set(-side * ASIDE, 0, side * BACK);
    this.root.rotation.y = side > 0 ? 0 : Math.PI;
    this.root.add(this.figure.group);
    parent.add(this.root);
    const { posture: p } = this;
    p.hold = 1;
    p.reach[0] = p.reach[1] = 1;
  }

  get solver(): BodySolver {
    return this.figure.solver;
  }
  get here() {
    return this.figure.ready !== false;
  }

  /** From this one's own space to the table's, and back. */
  world(p: Vector3, out: Vector3) {
    const { side } = this;
    return out.set(side * (p.x - ASIDE), p.y, side * (p.z + BACK));
  }
  local(p: Vector3, out: Vector3) {
    const { side } = this;
    return out.set(side * p.x + ASIDE, p.y, side * p.z - BACK);
  }
  joint(name: string, out: Vector3) {
    return this.world(this.solver.joints.get(name)!.at, out);
  }
  palm(out: Vector3) {
    return this.world(this.solver.handAt(1, out), out);
  }
  /** Between the eyes, where the other one looks. */
  eyes(out: Vector3) {
    const head = this.solver.joint('head');
    out
      .set(0, 0.09, -0.09)
      .multiplyScalar(this.solver.scale)
      .applyQuaternion(head.q)
      .add(head.at);
    return this.world(out, out);
  }

  /** The grip at a turn: place of this palm and how the hand is held. */
  private grip(own: number) {
    const { posture: p } = this;
    const c = Math.cos(own),
      s = Math.sin(own);
    hand.set(ASIDE - s * ARM + c * APART, PIVOT + c * ARM + s * APART, -BACK);
    // The hand leans over with the arms: a turn about the line between the two.
    p.propDir.set(-0.96 * s, 0.96 * c, 0.53);
    p.propFace.set(-c, -s, 0);
  }

  private measure() {
    const { solver, posture: p } = this;
    this.measured = solver;
    const k = solver.scale;
    const length = (a: string, b: string) =>
      solver.joints.get(a)!.rest.distanceTo(solver.joints.get(b)!.rest);
    this.upper = length('upperarm_r', 'lowerarm_r');
    const lower = length('lowerarm_r', 'hand_r');
    this.grip(0);
    p.hip.set(0, SEAT, -0.1);
    p.hands[1].copy(hand).divideScalar(k);
    p.elbows[1].set(0, -1, 0.3);
    solver.solve(p, this.feet, this.gaze, 0, 0);
    // The wrist is as far from the palm in every turn of the grip.
    this.wrist.subVectors(solver.hand(1).at, solver.handAt(1, v)).add(hand);
    this.wrist.sub(v.set(ASIDE, PIVOT, -BACK));
    const { x, y, z } = this.wrist;
    this.pad.set(
      ASIDE,
      PIVOT,
      -BACK + z + Math.sqrt(Math.max(1e-4, lower * lower - x * x - y * y)),
    );
    this.face = undefined;
    const lids: Bone[] = [],
      eyes: Bone[] = [];
    let jaw: Bone | undefined, colours: Float32Array | undefined;
    this.figure.group.traverse((o) => {
      if (o.name.startsWith('lid_')) lids.push(o as Bone);
      else if (o.name.startsWith('eye_')) eyes.push(o as Bone);
      else if (o.name === 'jaw') jaw = o as Bone;
      else if (o.name.startsWith('person:'))
        colours = (o as SkinnedMesh).skeleton?.boneMatrices ?? undefined;
    });
    if (lids.length)
      this.face = {
        lids,
        eyes,
        jaw,
        colours,
        skin: [0, 1, 2].map((i) => colours?.[SKIN_AT + i] ?? 1) as Face['skin'],
      };
  }

  /** The right shoulder for the hips and the back of `posture`. */
  private shoulderAt(out: Vector3) {
    const { solver, posture: p } = this;
    const { joints } = solver;
    out.copy(joints.get('pelvis')!.rest).addScaledVector(p.hip, solver.scale);
    turning(q, p.hipTurn, 1);
    turning(part, p.spine, 1 / 3);
    for (const name of ['spine_01', 'spine_02', 'spine_03'] as const) {
      out.add(v.copy(joints.get(name)!.offset).applyQuaternion(q));
      q.multiply(part);
    }
    out.add(v.copy(joints.get('clavicle_r')!.offset).applyQuaternion(q));
    return out.add(v.copy(joints.get('upperarm_r')!.offset).applyQuaternion(q));
  }

  /**
   * @param turn How far the hands are over to the player's left (rad).
   * @param look Where the eyes go, in the table's frame.
   */
  update(dt: number, turn: number, now: Situation, look: Vector3) {
    const { solver, posture: p, feet, side, pad } = this;
    if (this.measured !== solver) this.measure();
    const k = solver.scale;
    const s = this.effort.step(dt, now);
    const { grip, cheer, rub, shake, rest } = s.part;
    p.hipTurn.set(0.16, 0, 0);
    p.spine.fromArray(s.spine);
    p.head.fromArray(s.head);
    p.hip.set(s.hip[0], SEAT + s.hip[1], s.hip[2]);
    feet.pitch[0] = feet.pitch[1] = s.heels;

    // Right hand: in the grip, or where the act puts it.
    const up = 0.05 * Math.sin(s.clock * 9) * cheer;
    const pump =
      0.035 *
      Math.sin(Math.max(0, s.time - 0.45) * 13) *
      (s.time < 1.4 ? 1 : 0);
    this.grip(turn * side);
    hand.multiplyScalar(grip);
    p.propDir.multiplyScalar(grip);
    p.propFace.multiplyScalar(grip);
    const add = (
      w: number,
      x: number,
      y: number,
      z: number,
      fingers: readonly [number, number, number],
      face: readonly [number, number, number],
    ) => {
      if (w <= 0) return;
      hand.addScaledVector(free.set(x, y, z), w);
      dir.set(...fingers).normalize();
      free.set(...face).normalize();
      p.propFace.addScaledVector(free, w);
      solver.aim(1, dir, free, v);
      p.propDir.addScaledVector(v, w);
    };
    add(rest, 0.22, TOP + 0.035, -0.42, [-0.25, 0, -1], [0, -1, 0]);
    add(cheer, 0.31, 1.52 + up, -0.1, [-0.1, 1, -0.1], [-0.3, 0, -1]);
    add(rub, 0.06, TOP + 0.05, -0.38, [-0.8, 0, -0.6], [-0.2, -0.9, 0.2]);
    add(shake, ASIDE + APART, SHAKE + pump, -BACK, [0, 0.12, -1], [-1, 0, 0]);
    p.hands[1].copy(hand).divideScalar(k);

    // The elbow stays on the pad: the hips bring the shoulder to it.
    this.shoulderAt(shoulder);
    // To and fro only, so that nobody leaves the bench.
    v.subVectors(shoulder, pad);
    const far = this.upper * this.upper - v.x * v.x - v.y * v.y;
    v.z = Math.sqrt(Math.max(0.0036, far));
    v.setLength(this.upper).add(pad).sub(shoulder);
    p.hip.addScaledVector(v, grip / k);
    shoulder.addScaledVector(v, grip);
    elbow.subVectors(pad, shoulder).multiplyScalar(grip);
    // Free arms: out to the side and down, never through the table.
    elbow.x +=
      this.upper * (0.75 * rest + 0.95 * cheer + 0.9 * rub + 0.3 * shake);
    elbow.y +=
      this.upper * (-0.3 * rest - 0.15 * cheer - 0.1 * rub - 0.8 * shake);
    elbow.z +=
      this.upper * (0.5 * rest + 0.1 * cheer + 0.4 * rub + 0.4 * shake);
    p.elbows[1].copy(elbow);

    // Left hand: flat on the table, at its edge, up in the air, on the sore arm.
    const e = s.edge * (grip + shake);
    const lies = Math.max(0, 1 - cheer - rub);
    at.set(-0.24 - 0.05 * e, TOP + 0.055, -BACK + DEEP - 0.1 + 0.07 * e);
    at.multiplyScalar(lies);
    at.addScaledVector(free.set(-0.31, 1.47 - up, -0.08), cheer);
    if (rub > 0) at.addScaledVector(this.rubbed, rub);
    p.hands[0].copy(at).divideScalar(k);
    p.elbows[0].set(
      -0.65 * lies - 0.9 * (1 - lies),
      -0.65 * lies - 0.2 * cheer - 0.25 * rub,
      0.5 * lies + 0.15 * cheer + 0.4 * rub,
    );
    p.twist[0] = 1.45 * lies + 1.2 * rub;
    p.wrist[0] = -0.08 * lies + 0.25 * rub;
    p.curl[0] = 0.1 * lies + 0.42 * e + 0.95 * cheer + 0.5 * rub;
    p.curl[1] = 0.9 * cheer + 0.12 * rest + 0.3 * rub;

    // Head and eyes, from where the head really is.
    this.local(look, v).sub(solver.joint('head').at).normalize();
    this.gaze.lerp(v, dt ? 1 - Math.exp(-11 * dt) : 1).normalize();
    solver.solve(p, feet, this.gaze, 0, 0);
    const held = grip + shake;
    if (held > 0) {
      for (let i = 0; i < 5; i += 1) {
        const shut = s.fingers[i]! * (1 - 0.35 * shake);
        for (let n = 0; n < bends[i]!.length; n += 1)
          bends[i]![n] = OPEN[i]![n]! + (LOCKED[i]![n]! - OPEN[i]![n]!) * shut;
      }
      solver.digits(1, bends, held);
    }
    // Along the forearm and back, for the next picture.
    const a = solver.joints.get('lowerarm_r')!.at,
      b = solver.joints.get('hand_r')!.at;
    this.rubbed
      .copy(a)
      .lerp(b, 0.45 + 0.22 * Math.sin(s.clock * 6))
      .add(v.set(-0.03, 0.065, 0.02));
    this.figure.tick?.(dt);
    this.show(s.squint, s.jaw, s.flush);
  }

  private show(squint: number, open: number, flush: number) {
    const { face, solver } = this;
    if (!face) return;
    for (const lid of face.lids)
      lid.quaternion.x = Math.min(lid.quaternion.x, -(0.045 + 0.13 * squint));
    if (face.jaw) face.jaw.quaternion.x = -0.06 * open;
    // What the neck does not reach, the eyes do.
    v.copy(this.gaze).applyQuaternion(q.copy(solver.joint('head').q).invert());
    const side = Math.max(-0.35, Math.min(0.35, Math.atan2(-v.x, -v.z))),
      high = Math.max(-0.3, Math.min(0.25, Math.asin(v.y)));
    for (const eye of face.eyes)
      eye.quaternion.set(high / 2, side / 2, 0, 1).normalize();
    if (!face.colours) return;
    HOT.toArray(tone);
    for (let i = 0; i < 3; i += 1)
      face.colours[SKIN_AT + i] =
        face.skin[i]! * (1 + (tone[i]! - 1) * 0.6 * flush);
  }
}
const tone: [number, number, number] = [0, 0, 0];
