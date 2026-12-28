import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Bone, Object3D } from 'three';

// Puts any standing character (bones without rest rotations, facing −Z, right
// hand at +X) into a pose described by where hips, hands and feet are. It only
// needs the joints' names and rest positions. No memory per frame.

type Side = 0 | 1; // 0 left, 1 right
const V = () => new Vector3();
const Q = () => new Quaternion();

/** Joint names of one skeleton; lists run from the body outwards. */
export interface JointNames {
  pelvis: string;
  spine: string[];
  neck: string;
  head: string;
  /** Per side, left first. */
  clavicle?: [string, string];
  upper: [string, string];
  lower: [string, string];
  hand: [string, string];
  thigh: [string, string];
  calf: [string, string];
  foot: [string, string];
  toe?: [string, string];
  /** Finger chains per side; the thumb comes last. */
  fingers?: [string[][], string[][]];
}

const two = (n: string): [string, string] => [`${n}_l`, `${n}_r`];
const digits = (s: string) =>
  ['index', 'middle', 'ring', 'pinky', 'thumb'].map((f) =>
    ['01', '02', '03'].map((n) => `${f}_${n}_${s}`),
  );
export const PEOPLE_JOINTS: JointNames = {
  pelvis: 'pelvis',
  spine: ['spine_01', 'spine_02', 'spine_03'],
  neck: 'neck_01',
  head: 'head',
  clavicle: two('clavicle'),
  upper: two('upperarm'),
  lower: two('lowerarm'),
  hand: two('hand'),
  thigh: two('thigh'),
  calf: two('calf'),
  foot: two('foot'),
  toe: two('ball'),
  fingers: [digits('l'), digits('r')],
};

/** Everything a motion can say about a body; metres for a 1.75 m person. */
export interface Posture {
  /** Hips moved from standing: right, up, back. */
  hip: Vector3;
  /** Hips turned: forward lean, left turn, roll to the left (rad). */
  hipTurn: Vector3;
  /** Upper body on top of the hips: forward lean, left turn, left bend. */
  spine: Vector3;
  /** Hand (palm) places in front of the body: right, up from the ground, back. */
  hands: [Vector3, Vector3];
  /** Which way the elbows point. */
  elbows: [Vector3, Vector3];
  /** 0 hangs and swings with the walk, 1 goes to `hands`. */
  reach: [number, number];
  /** Finger curl 0 open … 1 fist. */
  curl: [number, number];
  /** Empty hands: wrist bent towards the palm, and palm turned down from facing in (rad). */
  wrist: [number, number];
  twist: [number, number];
  /** What the right hand holds: from the grip to the tip, and its front face. */
  propDir: Vector3;
  propFace: Vector3;
  /** 1 when the right hand holds something along propDir. */
  hold: number;
  /** 1 when the left hand grips the same handle `gap` metres below. */
  both: number;
  gap: number;
  /** Feet: place (right, up, back) and turn; `step` 0 = keep walking feet. */
  feet: [Vector3, Vector3];
  step: [number, number];
  toeDown: [number, number];
  /** Head turned away from the look target. */
  head: Vector3;
}

export const newPosture = (): Posture => ({
  hip: V(),
  hipTurn: V(),
  spine: V(),
  hands: [new Vector3(-0.25, 0.85, -0.05), new Vector3(0.25, 0.85, -0.05)],
  elbows: [new Vector3(-0.35, -0.3, 1), new Vector3(0.35, -0.3, 1)],
  reach: [0, 0],
  curl: [0.25, 0.25],
  wrist: [0, 0],
  twist: [0, 0],
  propDir: new Vector3(0, 0.6, -0.8),
  propFace: new Vector3(-1, 0, 0),
  hold: 0,
  both: 0,
  gap: 0.1,
  feet: [new Vector3(-0.12, 0, 0), new Vector3(0.12, 0, 0)],
  step: [0, 0],
  toeDown: [0, 0],
  head: V(),
});

/** Feet as the walking makes them: character space, metres, already scaled. */
export interface Feet {
  /** Ankle-less sole position. */
  at: [Vector3, Vector3];
  /** Turn of the foot (yaw) and heel lift (pitch down). */
  yaw: [number, number];
  pitch: [number, number];
  /** Free hands from their shoulders, in the axes of the chest (share of the arm), as far as `free` says. */
  arms?: [Vector3, Vector3];
  free?: number;
}

const UP = new Vector3(0, 1, 0);
const m = new Matrix4();
const a = V(),
  b = V(),
  c = V(),
  d = V(),
  e = V(),
  f = V(),
  g = V();
const q0 = Q(),
  q1 = Q(),
  q2 = Q();

/** Rotation whose axes are x and roughly y. */
function basis(out: Quaternion, x: Vector3, y: Vector3): Quaternion {
  e.copy(x).normalize();
  f.crossVectors(e, y).normalize();
  g.crossVectors(f, e);
  return out.setFromRotationMatrix(m.makeBasis(e, g, f));
}

const smallTurn = (out: Quaternion, t: Vector3, k = 1) => {
  // lean forward (−Z) is a negative turn about X; then left turn, left bend.
  q2.setFromAxisAngle(UP, t.y * k);
  out.copy(q2);
  q2.setFromAxisAngle(a.set(1, 0, 0), -t.x * k);
  out.multiply(q2);
  q2.setFromAxisAngle(a.set(0, 0, 1), t.z * k);
  return out.multiply(q2);
};

interface Joint {
  bone: Bone;
  parent: Joint | undefined;
  /** Rest place in character space, and from the parent joint. */
  rest: Vector3;
  offset: Vector3;
  /** Solved place and turning in character space. */
  at: Vector3;
  q: Quaternion;
}

interface Limb {
  a: Joint;
  b: Joint;
  c: Joint;
  la: number;
  lb: number;
  /** Rest axes of the two bones with their hinge. */
  ra: Quaternion;
  rb: Quaternion;
  /** Direction of the second bone at rest. */
  axis: Vector3;
}

export class BodySolver {
  readonly joints = new Map<string, Joint>();
  /** Height compared with the 1.75 m person the motions are written for. */
  readonly scale: number;
  private readonly spine: Joint[];
  private readonly arms: [Limb, Limb];
  private readonly legs: [Limb, Limb];
  private readonly pelvis: Joint;
  private readonly neck: Joint;
  private readonly head: Joint;
  private readonly feet: [Joint, Joint];
  private readonly toes: (Joint | undefined)[];
  private readonly clavicles: (Joint | undefined)[];
  private readonly fingers: Joint[][][];
  /** Palm centre from the hand joint, and hand axes: thumb side, palm. */
  private readonly palm: [Vector3, Vector3];
  private readonly handRest: [Quaternion, Quaternion];
  /** The same for a bat held in two hands: it lies more along the fingers. */
  private readonly batRest: [Quaternion, Quaternion];
  /** Finger direction of the hand at rest. */
  private readonly fingerDir: [Vector3, Vector3];
  private readonly curlAxis: [Vector3, Vector3];
  private readonly thumbAxis: [Vector3, Vector3];
  private readonly ankle: number;
  /** Where the held thing's grip is, and its turning (tip +Y, front face +Z). */
  readonly propAt = V();
  readonly propTurn = Q();

  constructor(
    root: Object3D,
    names: JointNames,
    /** Standing height in metres. */
    height: number,
  ) {
    this.scale = height / 1.75;
    const bones = new Map<string, Bone>();
    root.traverse((o) => {
      if ((o as Bone).isBone && !bones.has(o.name))
        bones.set(o.name, o as Bone);
    });
    const joint = (name: string): Joint => {
      const known = this.joints.get(name);
      if (known) return known;
      const bone = bones.get(name);
      if (!bone) throw new Error(`Character has no bone "${name}"`);
      const up = bone.parent as Bone | null;
      const parent = up?.isBone ? joint(up.name) : undefined;
      const offset = bone.position.clone();
      const rest = parent ? parent.rest.clone().add(offset) : offset.clone();
      const j: Joint = { bone, parent, rest, offset, at: rest.clone(), q: Q() };
      this.joints.set(name, j);
      return j;
    };
    this.pelvis = joint(names.pelvis);
    this.spine = names.spine.map(joint);
    this.neck = joint(names.neck);
    this.head = joint(names.head);
    this.feet = [joint(names.foot[0]), joint(names.foot[1])];
    this.toes = [0, 1].map((s) => names.toe && joint(names.toe[s as Side]));
    this.clavicles = [0, 1].map(
      (s) => names.clavicle && joint(names.clavicle[s as Side]),
    );
    const limb = (x: string, y: string, z: string, hinge: number): Limb => {
      const la = joint(x),
        lb = joint(y),
        lc = joint(z);
      const h = new Vector3(hinge, 0, 0);
      const ra = basis(Q(), a.subVectors(lb.rest, la.rest), h),
        rb = basis(Q(), a.subVectors(lc.rest, lb.rest), h);
      return {
        a: la,
        b: lb,
        c: lc,
        la: la.rest.distanceTo(lb.rest),
        lb: lb.rest.distanceTo(lc.rest),
        ra: ra.invert(),
        rb: rb.invert(),
        axis: new Vector3().subVectors(lc.rest, lb.rest).normalize(),
      };
    };
    const arm = (s: Side) =>
      limb(names.upper[s], names.lower[s], names.hand[s], 1);
    const leg = (s: Side) =>
      limb(names.thigh[s], names.calf[s], names.foot[s], -1);
    this.arms = [arm(0), arm(1)];
    this.legs = [leg(0), leg(1)];
    this.ankle = this.feet[0].rest.y;
    this.fingers = [0, 1].map((s) =>
      (names.fingers?.[s as Side] ?? []).map((chain) => chain.map(joint)),
    );
    const palm: Vector3[] = [],
      rest: Quaternion[] = [],
      long: Quaternion[] = [],
      fingers: Vector3[] = [],
      curl: Vector3[] = [],
      thumb: Vector3[] = [];
    for (const s of [0, 1] as const) {
      const hand = this.arms[s].c.rest,
        chains = this.fingers[s]!;
      const out = s ? 1 : -1;
      // Finger direction, thumb side and palm of the relaxed hand.
      const dir = new Vector3(0, -1, 0),
        side = new Vector3(0, 0, -1);
      if (chains.length) {
        dir.subVectors(chains[1]![0]!.rest, hand).normalize();
        side.subVectors(chains[0]![0]!.rest, chains[3]![0]!.rest).normalize();
      }
      const inward = new Vector3().crossVectors(dir, side).normalize();
      if (inward.x * out > 0) inward.negate();
      palm.push(
        new Vector3()
          .addScaledVector(dir, chains.length ? 0.075 : 0.05)
          .addScaledVector(inward, chains.length ? 0.03 : 0.02),
      );
      // A handle lies across the palm, leaning towards the fingers.
      const grip = side.clone().addScaledVector(dir, 0.45).normalize();
      rest.push(basis(Q(), grip, inward).invert());
      grip.copy(side).addScaledVector(dir, 1.1).normalize();
      long.push(basis(Q(), grip, inward).invert());
      fingers.push(dir);
      curl.push(new Vector3().crossVectors(dir, inward).normalize());
      thumb.push(new Vector3().crossVectors(side, inward).normalize());
    }
    this.palm = palm as [Vector3, Vector3];
    this.handRest = rest as [Quaternion, Quaternion];
    this.batRest = long as [Quaternion, Quaternion];
    this.fingerDir = fingers as [Vector3, Vector3];
    this.curlAxis = curl as [Vector3, Vector3];
    this.thumbAxis = thumb as [Vector3, Vector3];
  }

  private follow(j: Joint) {
    const p = j.parent!;
    j.at.copy(j.offset).applyQuaternion(p.q).add(p.at);
  }

  private set(j: Joint) {
    j.bone.quaternion.copy(j.q);
    if (j.parent) j.bone.quaternion.premultiply(q2.copy(j.parent.q).invert());
  }

  /** Two bones to a target; `pole` says where the elbow or knee points. */
  private bend(l: Limb, target: Vector3, pole: Vector3) {
    this.follow(l.a);
    a.subVectors(target, l.a.at);
    const reach = l.la + l.lb;
    const dist = Math.min(Math.max(a.length(), 0.12 * reach), reach * 0.9985);
    a.normalize();
    b.copy(pole).addScaledVector(a, -pole.dot(a));
    if (b.lengthSq() < 1e-6) b.set(0, 0, 1).addScaledVector(a, -a.z);
    b.normalize();
    const cos = (l.la * l.la + dist * dist - l.lb * l.lb) / (2 * l.la * dist);
    const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
    // c: hinge, d: first bone, then the second.
    c.crossVectors(b, a);
    d.copy(a).multiplyScalar(cos).addScaledVector(b, sin);
    const ex = l.a.at.x + d.x * l.la,
      ey = l.a.at.y + d.y * l.la,
      ez = l.a.at.z + d.z * l.la;
    const tx = l.a.at.x + a.x * dist - ex,
      ty = l.a.at.y + a.y * dist - ey,
      tz = l.a.at.z + a.z * dist - ez;
    basis(l.a.q, d, c).multiply(l.ra);
    basis(l.b.q, d.set(tx, ty, tz), c).multiply(l.rb);
    l.b.at.set(ex, ey, ez);
    l.c.at.set(ex + tx, ey + ty, ez + tz);
    this.set(l.a);
    this.set(l.b);
  }

  /**
   * Pose the bones. `look` is a direction in character space, `swing` the arm
   * swing of the walk (−1…1), `feet` where the walking puts the feet.
   */
  solve(p: Posture, feet: Feet, look: Vector3, swing: number, run: number) {
    const k = this.scale;
    const pelvis = this.pelvis;
    pelvis.at.copy(pelvis.rest).addScaledVector(p.hip, k);
    smallTurn(pelvis.q, p.hipTurn);
    // The pelvis' parent (a root bone at the feet) never turns.
    pelvis.bone.position.copy(pelvis.at);
    if (pelvis.parent) pelvis.bone.position.sub(pelvis.parent.rest);
    pelvis.bone.quaternion.copy(pelvis.q);
    // Upper body: the turn is shared by all spine joints.
    smallTurn(q0, p.spine, 1 / this.spine.length);
    let up: Joint = pelvis;
    for (const j of this.spine) {
      this.follow(j);
      j.q.copy(up.q).multiply(q0);
      j.bone.quaternion.copy(q0);
      up = j;
    }
    const chest = up;
    // Head: towards the look direction as far as a neck goes.
    d.copy(look).applyQuaternion(q1.copy(chest.q).invert());
    const yaw = Math.max(-1.25, Math.min(1.25, Math.atan2(-d.x, -d.z))),
      pitch = Math.max(
        -0.9,
        Math.min(0.8, Math.atan2(d.y, Math.hypot(d.x, d.z))),
      );
    b.set(-pitch + p.head.x, yaw + p.head.y, p.head.z);
    smallTurn(q0, b, 0.45);
    this.follow(this.neck);
    this.neck.q.copy(chest.q).multiply(q0);
    this.neck.bone.quaternion.copy(q0);
    smallTurn(q0, b, 0.55);
    this.follow(this.head);
    this.head.q.copy(this.neck.q).multiply(q0);
    this.head.bone.quaternion.copy(q0);

    // Legs.
    for (const s of [0, 1] as const) {
      const w = p.step[s];
      const foot = this.feet[s];
      const at = d;
      at.copy(feet.at[s]);
      if (w > 0) {
        c.copy(p.feet[s]).multiplyScalar(k);
        at.lerp(c, w);
      }
      const pitchDown = feet.pitch[s] * (1 - w) + p.toeDown[s] * w,
        turn = feet.yaw[s];
      // The heel goes up around the ball of the foot.
      const ball = 0.15 * k;
      const lift = Math.sin(Math.max(0, pitchDown)) * ball;
      const back = (1 - Math.cos(pitchDown)) * ball;
      c.set(
        at.x - Math.sin(turn) * back,
        at.y + this.ankle + lift,
        at.z - Math.cos(turn) * back,
      );
      // Knees point where the hips and the foot point.
      b.set(-Math.sin(turn) * 1, 0.12, -Math.cos(turn) * 1);
      f.set(0, 0, -1).applyQuaternion(pelvis.q);
      b.add(f);
      b.x += (s ? 1 : -1) * 0.12;
      const pole = V0.copy(b),
        target = V1.copy(c);
      this.bend(this.legs[s], target, pole);
      q0.setFromAxisAngle(UP, turn);
      q1.setFromAxisAngle(a.set(1, 0, 0), -pitchDown);
      foot.q.copy(q0).multiply(q1);
      this.set(foot);
      const toe = this.toes[s];
      if (toe) {
        toe.q
          .copy(q0)
          .multiply(
            q1.setFromAxisAngle(a.set(1, 0, 0), -Math.min(0, pitchDown)),
          );
        toe.at.copy(foot.at);
        this.set(toe);
      }
    }

    // What is held decides the hand's turning; the palm sits on the grip.
    this.propAt.copy(p.hands[1]).multiplyScalar(k);
    basis(q1, V0.copy(p.propDir), V1.copy(p.propFace));
    // prop axes: tip +Y, face +Z  (basis gives x = tip, y = face)
    this.propTurn.copy(q1).multiply(TIP_FACE);
    for (const s of [0, 1] as const) {
      const l = this.arms[s],
        w = p.reach[s],
        out = s ? 1 : -1;
      const cl = this.clavicles[s];
      if (cl) {
        this.follow(cl);
        // Shoulders rise and come forward a little when the arm goes up.
        const high = Math.max(0, p.hands[s].y - 1.45) * w;
        q0.setFromAxisAngle(a.set(0, 0, 1), out * Math.min(0.42, high * 0.75));
        cl.q.copy(chest.q).multiply(q0);
        cl.bone.quaternion.copy(q0);
      }
      this.follow(l.a);
      // Free arm: hangs, swings against the leg and bends more when running.
      const go = swing * out * (0.35 + 0.45 * run);
      const len = l.la + l.lb;
      V0.set(
        out * (0.075 + 0.02 * run) * k,
        -len * (0.965 - 0.3 * run) + Math.abs(go) * 0.12 * len,
        -(go * 0.62 + 0.05 + 0.22 * run) * len,
      );
      if (feet.arms && feet.free)
        V0.lerp(V1.copy(feet.arms[s]).multiplyScalar(len), feet.free);
      V0.applyQuaternion(chest.q).add(l.a.at);
      const held = s === 1 ? p.hold : p.both;
      const gripQ = GRIPS[s];
      if (held > 0) {
        // Left hand below the right one on the same handle, palm turned round.
        basis(
          gripQ,
          V2.copy(p.propDir),
          V3.copy(p.propFace).multiplyScalar(s ? 1 : -1),
        );
        const two = p.both > 0.5;
        gripQ.multiply((two ? this.batRest : this.handRest)[s]);
        if (s === 0) {
          V2.copy(p.propDir)
            .normalize()
            .multiplyScalar(-p.gap * k)
            .add(this.propAt);
          V4.copy(p.hands[0]).multiplyScalar(k).lerp(V2, p.both);
        } else V4.copy(this.propAt);
        if (two) {
          // The hand turns round the handle until it follows the forearm.
          this.bend(l, V4, V3.copy(p.elbows[s]));
          V5.copy(l.axis).applyQuaternion(l.b.q);
          V2.copy(p.propDir).normalize();
          V3.copy(this.fingerDir[s]).applyQuaternion(gripQ);
          V3.addScaledVector(V2, -V3.dot(V2)).normalize();
          V5.addScaledVector(V2, -V5.dot(V2));
          const clear = Math.min(1, V5.length() / 0.35);
          const cos = V3.dot(V5),
            sin = V1.crossVectors(V3, V5).dot(V2);
          gripQ.premultiply(
            q0.setFromAxisAngle(V2, Math.atan2(sin, cos) * clear),
          );
        }
        V4.addScaledVector(V3.copy(this.palm[s]).applyQuaternion(gripQ), -1);
      } else V4.copy(p.hands[s]).multiplyScalar(k);
      V0.lerp(V4, w);
      V3.copy(p.elbows[s]).multiplyScalar(w);
      V5.set(out * 0.25, -0.1, 1).applyQuaternion(chest.q);
      V3.addScaledVector(V5, 1 - w);
      this.bend(l, V0, V3);
      l.c.q.copy(l.b.q);
      if (held > 0) {
        l.c.q.slerp(gripQ, Math.min(1, held * w));
        // Half of the wrist's turning happens in the forearm, as in a real arm.
        q0.copy(l.b.q).invert().multiply(l.c.q);
        const ax = l.axis;
        const twist =
          2 * Math.atan2(q0.x * ax.x + q0.y * ax.y + q0.z * ax.z, q0.w);
        const part =
          (twist > Math.PI
            ? twist - 2 * Math.PI
            : twist < -Math.PI
              ? twist + 2 * Math.PI
              : twist) * 0.55;
        l.b.q.multiply(q0.setFromAxisAngle(ax, part));
        this.set(l.b);
      } else if (p.wrist[s] || p.twist[s]) {
        // Half of the turning happens in the forearm here too.
        const turn = -out * p.twist[s] * w;
        l.b.q.multiply(q0.setFromAxisAngle(l.axis, turn * 0.5));
        this.set(l.b);
        l.c.q
          .copy(l.b.q)
          .multiply(q0)
          .multiply(q1.setFromAxisAngle(this.curlAxis[s], p.wrist[s] * w));
      }
      this.set(l.c);
      const curl = p.curl[s];
      const chains = this.fingers[s]!;
      for (let i = 0; i < chains.length; i += 1) {
        const chain = chains[i]!,
          isThumb = i === chains.length - 1;
        for (let n = 0; n < chain.length; n += 1)
          chain[n]!.bone.quaternion.setFromAxisAngle(
            isThumb ? this.thumbAxis[s] : this.curlAxis[s],
            isThumb ? curl * 0.45 : curl * (n === 0 ? 1.15 : 1.35),
          );
      }
      // The grip follows the hand that really got there.
      if (s === 1 && p.hold > 0)
        this.propAt.copy(this.palm[1]).applyQuaternion(l.c.q).add(l.c.at);
    }
  }

  /**
   * Every finger by itself, after `apply`, in rad. Index, middle, ring and
   * little finger: three bends, then to the side. Thumb: turned at its root
   * about the hand's own axes (`own`), then the bends of its two other joints.
   * `w`: how much of it, 0..1.
   */
  digits(s: Side, bends: readonly (readonly number[])[], w = 1) {
    const chains = this.fingers[s]!,
      dir = this.fingerDir[s],
      face = V1.crossVectors(this.curlAxis[s], dir),
      side = V2.crossVectors(dir, face);
    for (let i = 0; i < chains.length; i += 1) {
      const chain = chains[i]!,
        want = bends[i]!;
      const isThumb = i === chains.length - 1;
      if (isThumb && chain.length > 2)
        // The pad of the thumb looks at the palm and at the fingers.
        V4.subVectors(chain[2]!.rest, chain[1]!.rest)
          .cross(V5.subVectors(face, side))
          .normalize();
      for (let n = 0; n < chain.length; n += 1) {
        if (!isThumb) {
          q0.setFromAxisAngle(this.curlAxis[s], want[n]!);
          if (n === 0) q0.premultiply(q1.setFromAxisAngle(face, want[3]!));
        } else if (n === 0) {
          V3.copy(dir)
            .multiplyScalar(want[0]!)
            .addScaledVector(face, want[1]!)
            .addScaledVector(side, want[2]!);
          const turn = V3.length();
          q0.setFromAxisAngle(V3.multiplyScalar(1 / (turn || 1)), turn);
        } else q0.setFromAxisAngle(V4, want[2 + n]!);
        chain[n]!.bone.quaternion.slerp(q0, w);
      }
    }
  }
  /** `propDir` for a hand whose fingers point along `dir` and whose palm looks along `face`. */
  aim(s: Side, dir: Vector3, face: Vector3, out: Vector3): Vector3 {
    V3.set(1, 0, 0).applyQuaternion(q0.copy(this.handRest[s]).invert());
    this.own(s, V3);
    return out
      .crossVectors(dir, face)
      .multiplyScalar(V3.z)
      .addScaledVector(dir, V3.x);
  }
  /** A direction in the resting hand as: along the fingers, out of the palm, to the thumb side. */
  own(s: Side, v: Vector3): Vector3 {
    const dir = this.fingerDir[s],
      face = V1.crossVectors(this.curlAxis[s], dir),
      side = V2.crossVectors(dir, face);
    return v.set(v.dot(dir), v.dot(face), v.dot(side));
  }

  /** Solved joint in character space: hand (palm), foot, head… */
  handAt(s: Side, out: Vector3): Vector3 {
    const h = this.arms[s].c;
    return out.copy(this.palm[s]).applyQuaternion(h.q).add(h.at);
  }
  /** Direction the palm looks in, character space. */
  palmFace(s: Side, out: Vector3): Vector3 {
    return out
      .crossVectors(this.curlAxis[s], this.fingerDir[s])
      .applyQuaternion(this.arms[s].c.q);
  }
  joint(name: 'head' | 'chest' | 'pelvis'): { at: Vector3; q: Quaternion } {
    return name === 'head'
      ? this.head
      : name === 'pelvis'
        ? this.pelvis
        : this.spine[this.spine.length - 1]!;
  }
  shin(s: Side) {
    return this.legs[s].b;
  }
  foot(s: Side) {
    return this.feet[s];
  }
  hand(s: Side) {
    return this.arms[s].c;
  }
  get shinLength() {
    return this.legs[0].lb;
  }
  get ankleHeight() {
    return this.ankle;
  }
  get standing() {
    return this.pelvis.rest.y;
  }
  get hipWidth() {
    return Math.abs(this.legs[1].a.rest.x);
  }
}

const V0 = V(),
  V1 = V(),
  V2 = V(),
  V3 = V(),
  V4 = V(),
  V5 = V();
const GRIPS: [Quaternion, Quaternion] = [Q(), Q()];
/** From (x tip, y face) axes to the prop's own (y tip, z face) axes. */
const TIP_FACE = new Quaternion().setFromRotationMatrix(
  new Matrix4().makeBasis(
    new Vector3(0, 0, 1),
    new Vector3(1, 0, 0),
    new Vector3(0, 1, 0),
  ),
);
