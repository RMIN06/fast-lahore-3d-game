import { CylinderGeometry, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';
import { npcCurtain } from '../../state/npc-store';
import type { PersonId } from '../../realism/people';
import type { Avatar } from '../../systems/save';
import { Athlete } from '../sports/athlete';
import type { Motion, Stance } from '../sports/athlete';
import { Players } from '../sports/players';
import type { MiniGameContext } from '../types';

// The one on the other side of the table: sits on the real stool, thinks over
// the board, looks up when you have moved, and takes the pieces with a real
// hand. Everything is in the table's frame (metres, y up from the table top,
// z towards the player); inside the body it is in the body's own frame.

/** Floor and stool of the `table_games` furniture, seen from the table top. */
const FLOOR = -0.729,
  SEAT = 0.468,
  OUT = 0.68;
/** Hip joint above the seat, for a 1.75 m person. */
const HIP = 0.1;
/** Where thumb and finger meet, from the middle of the palm: along the fingers, out of the palm, to the thumb. */
const PINCH = { along: 0.058, out: 0.036, side: 0.04 };
/** An arm is never stretched further than this share of its length. */
const EASY = 0.955;
const LEAN = { least: 0.3, most: 0.86 };
/** Share of the bend in the hips; the rest is in the back. */
const HIPS = 0.35,
  SPINE = ['pelvis', 'spine_01', 'spine_02', 'spine_03'];
/** Who reaches far slides forward and gets up a little from the stool (m). */
const slide = (lean: number) => 0.17 * smooth(clamp((lean - 0.42) * 2.5));
const rise = (lean: number) => 0.09 * smooth(clamp((lean - 0.5) * 2.9));
/** And turns the shoulder forward (rad). */
const twist = (lean: number) => 0.34 * clamp((lean - LEAN.least) * 3);
/** Seconds the hand needs to a piece, between two pieces, and home again. */
export const REACH = 0.46,
  BETWEEN = 0.4;
const HOME = 0.55;

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** Writes a point of the table where the finger tips should be now. */
export type Spot = (out: Vector3) => void;
interface Grip {
  at: Spot;
  from: number;
  until: number;
}

export interface RivalLook {
  id: string;
  body: 'male' | 'female';
  shirt: string;
  person?: PersonId;
  /** A friend sits there, with his own looks. */
  avatar?: Avatar;
}

/** Friends play along: a friend sits where alone an invented student does. */
export function sitterOf(
  ctx: Pick<MiniGameContext, 'cast'>,
  look: RivalLook,
): RivalLook {
  const avatar = ctx.cast?.(look.id);
  return avatar
    ? { id: look.id, body: avatar.body, shirt: avatar.outfitColor, avatar }
    : look;
}

/** Where the hands lie while nothing happens: palm of the left and the right one. */
export interface Rest {
  left: readonly [number, number, number];
  right: readonly [number, number, number];
}

const row = (...n: number[]) => [[0, ...n]];
const a = new Vector3(),
  b = new Vector3(),
  c = new Vector3(),
  palm = new Vector3(),
  goal = new Vector3(),
  fingers = new Vector3(),
  thumb = new Vector3(),
  up = new Vector3(0, 1, 0),
  turn = new Quaternion(),
  local = new Matrix4(),
  size = new Vector3();

export class Rival {
  readonly athlete: Athlete;
  /** Simple shapes with the shadow of the arm, for the lamp over the table. */
  readonly shadows: Mesh[] = [];
  /** Goes up while the hand is on its way: the lamp has to work. */
  moving = false;
  private readonly tracks = {
    hip: row(0, 0, 0),
    turn: row(0, 0, 0),
    spine: row(0.3, 0, 0),
    head: row(0, 0, 0),
    footL: row(-0.15, 0, -0.26),
    footR: row(0.16, 0, -0.17),
    step: row(1, 1),
    toe: row(0, 0),
    reach: row(1, 1),
    handL: row(0, 0, 0),
    handR: row(0, 0, 0),
    elbowL: row(-0.8, -0.6, 0.35),
    elbowR: row(0.8, -0.6, 0.35),
    dir: row(-1, 0, 0),
    face: row(0, -1, 0),
    curl: row(0.3, 0.3),
  };
  private grips: Grip[] = [];
  private job: Grip | undefined;
  /** The way of the hand: where it set off, and when. */
  private readonly start = new Vector3();
  private since = 0;
  private readonly hand = new Vector3();
  /** 0 resting, 1 with finger tips down over a piece. */
  private hold = 0;
  private holdFrom = 0;
  private lean = LEAN.least;
  private chin = 0;
  private t = 0;
  private glance = 0;
  /** Seconds until he next looks across of his own accord. */
  private across: number;
  private nodding = 0;
  private sigh = 0;
  private readonly eyes = new Vector3();
  private readonly study = new Vector3();
  private nextLook = 0;
  /** Thinks with the hand at the chin; else both arms lie on the table. */
  thinking = false;

  constructor(
    players: Players,
    readonly look: RivalLook,
    parent: Object3D,
    private readonly rest: Rest,
    /** −1 across from the player, 1 on the player's own side. */
    private readonly side: 1 | -1 = -1,
  ) {
    const stance: Stance = { width: 0.15, stagger: 0, hold: true, tracks: {} };
    this.athlete = new Athlete(players.figure(look), stance);
    this.athlete.place(0, FLOOR, side * OUT, side > 0 ? 0 : Math.PI);
    this.athlete.root.name = `rival:${look.id}`;
    // One endless motion: its rows are written anew in every picture.
    const motion: Motion = {
      seconds: Infinity,
      contact: 0,
      fade: [1e-3, 1],
      tracks: this.tracks,
    };
    this.athlete.play(motion, 1);
    parent.add(this.athlete.root);
    const shape = new CylinderGeometry(1, 1, 1, 10);
    for (let i = 0; i < 2; i += 1) {
      const m = new Mesh(shape);
      m.matrixAutoUpdate = false;
      this.shadows.push(m);
    }
    this.toTable(this.rest.right, this.hand);
    this.start.copy(this.hand);
    this.since = -9;
    // Nobody at the same table looks up at the same moment as another.
    this.across = 4 + side + look.id.length * 0.6;
  }

  /** The table's places are given for the far side. */
  private toTable(p: readonly [number, number, number], out: Vector3) {
    return out.set(p[0] * -this.side, p[1], p[2] * -this.side);
  }

  /** Where the finger tips are now (table frame). */
  get tips(): Vector3 {
    return this.hand;
  }

  get scale() {
    return this.athlete.solver.scale;
  }

  // ------------------------------------------------------------- what to do

  /** The hand is at `at` from `from` until `until` (seconds from now). */
  take(at: Spot, from: number, until: number) {
    this.grips.push({
      at,
      from: this.t + from,
      until: this.t + until,
    });
  }
  /** Lets go of everything and goes home. */
  drop() {
    this.grips = [];
  }
  /** Looks at the player for so many seconds. */
  lookUp(seconds: number) {
    this.glance = seconds;
  }
  /** Well played: a nod. */
  nod() {
    this.nodding = 1.5;
    this.glance = Math.max(this.glance, 2.6);
  }
  /** A pity: the shoulders go down and the head shakes a little. */
  shake() {
    this.sigh = 2;
  }

  /** Can the finger tips get there without tearing the arm? */
  reaches(p: Vector3): boolean {
    this.palmFor(p, 1, palm);
    return this.leanFor(palm) !== undefined;
  }

  // --------------------------------------------------------------- the arm

  /** Fingers and thumb of the right hand: `k` 0 resting … 1 over a piece. */
  private aimHand(k: number, chin: number) {
    fingers.set(-0.5, -0.12, -0.85).lerp(a.set(-0.12, -0.8, -0.6), k);
    thumb.set(-0.85, 0.1, 0.5).lerp(a.set(-1, 0.05, 0.1), k);
    if (chin > 0) {
      fingers.lerp(a.set(-0.85, 0.35, 0.4), chin);
      thumb.lerp(a.set(0.25, 0.9, -0.2), chin);
    }
    fingers.normalize();
    thumb.addScaledVector(fingers, -thumb.dot(fingers)).normalize();
  }

  /** Middle of the palm (own frame) when the finger tips are at `p` (table). */
  private palmFor(p: Vector3, k: number, out: Vector3) {
    this.aimHand(k, 0);
    a.copy(p);
    this.athlete.local(a, out);
    b.crossVectors(thumb, fingers);
    const s = this.scale;
    return out
      .addScaledVector(fingers, -PINCH.along * s * k)
      .addScaledVector(b, -PINCH.out * s * k)
      .addScaledVector(thumb, -PINCH.side * s * k);
  }

  /** How far the body bends so that the arm gets there. */
  private leanFor(p: Vector3): number | undefined {
    const j = this.athlete.solver.joints;
    const arm = j.get('upperarm_r')!.rest,
      fore = j.get('lowerarm_r')!.rest,
      wrist = j.get('hand_r')!.rest;
    const long = (arm.distanceTo(fore) + fore.distanceTo(wrist)) * EASY;
    // The palm is in front of the wrist, along the fingers.
    a.copy(p).addScaledVector(fingers, -0.075).addScaledVector(b, -0.03);
    for (let l = LEAN.least; l <= LEAN.most; l += 0.03) {
      // Up the spine, joint by joint, to the shoulder.
      let bent = l * HIPS,
        y = SEAT + (HIP + rise(l)) * this.scale,
        z = -slide(l) * this.scale;
      for (let i = 0; i < SPINE.length; i += 1) {
        const from = j.get(SPINE[i]!)!.rest,
          to = i + 1 < SPINE.length ? j.get(SPINE[i + 1]!)!.rest : arm;
        const dy = to.y - from.y,
          dz = to.z - from.z;
        y += dy * Math.cos(bent) + dz * Math.sin(bent);
        z += dz * Math.cos(bent) - dy * Math.sin(bent);
        bent += (l * (1 - HIPS)) / 3;
      }
      // The turn of the shoulders brings this side forward.
      z -= arm.x * Math.sin(twist(l));
      if (Math.hypot(a.x - arm.x, a.y - y, a.z - z) <= long) return l;
    }
    return undefined;
  }

  update(dt: number, player: Vector3, focus?: Vector3) {
    this.t += dt;
    const { t, tracks: r, athlete, scale: k } = this;
    // ---- the hand
    while (this.grips[0] && this.grips[0].until <= t) this.grips.shift();
    const job = this.grips[0];
    if (job !== this.job) {
      this.job = job;
      this.start.copy(this.hand);
      this.holdFrom = this.hold;
      this.since = t;
    }
    const going = job
      ? clamp((t - this.since) / Math.max(0.05, job.from - this.since))
      : clamp((t - this.since) / HOME);
    const s = smooth(going);
    if (job) job.at(goal);
    else this.toTable(this.rest.right, goal);
    this.hold = this.holdFrom + ((job ? 1 : 0) - this.holdFrom) * s;
    this.hand.lerpVectors(this.start, goal, s);
    if (going < 1) this.hand.y += Math.sin(Math.PI * s) * 0.045;
    this.moving = Boolean(job) || going < 1;
    // ---- hand at the chin while thinking
    const wantChin = this.thinking && !this.moving ? 1 : 0;
    this.chin += clamp(wantChin - this.chin, -dt * 3.2, dt * 1.6);
    const chin = smooth(this.chin);
    this.palmFor(this.hand, this.hold, palm);
    const need = this.hold > 0.02 ? this.leanFor(palm) : undefined;
    const want = need ?? (this.moving && job ? LEAN.most : LEAN.least);
    this.lean += (want - this.lean) * (1 - Math.exp(-dt * 11));
    if (chin > 0) {
      const head = athlete.solver.joint('head');
      // Knuckles under the chin, wherever the head is.
      c.set(0.03, -0.108, -0.108).multiplyScalar(k);
      c.applyQuaternion(head.q).add(head.at);
      palm.lerp(c, chin);
    }
    this.aimHand(this.hold, chin);
    // ---- the body
    const sigh = this.sigh > 0 ? Math.sin((Math.PI * this.sigh) / 2) : 0;
    this.sigh = Math.max(0, this.sigh - dt);
    this.nodding = Math.max(0, this.nodding - dt);
    this.glance = Math.max(0, this.glance - dt);
    // Now and then a look at you over the board, at uneven gaps.
    this.across -= dt;
    if (this.across <= 0) {
      this.across = 6 + 5 * Math.abs(Math.sin(t * 2.3 + this.side));
      if (!this.moving) this.glance = Math.max(this.glance, 1.1);
    }
    const lean =
      this.lean -
      (this.glance > 0 ? 0.04 : 0) +
      0.05 * chin +
      0.05 * sigh +
      0.018 * Math.sin(t * 0.31);
    r.hip[0]![2] = (SEAT - athlete.solver.standing) / k + HIP + rise(this.lean);
    r.hip[0]![3] = -slide(this.lean);
    r.turn[0]![1] = lean * HIPS;
    r.spine[0]![1] = lean * (1 - HIPS);
    r.spine[0]![2] = twist(this.lean) + 0.03 * chin;
    r.spine[0]![3] = -0.05 * chin;
    r.head[0]![1] =
      this.nodding > 0 ? 0.16 * Math.sin(this.nodding * 8.4) ** 2 : 0;
    r.head[0]![2] = sigh * 0.2 * Math.sin(this.sigh * 9);
    // The head is never quite still.
    r.head[0]![3] = 0.07 * chin + 0.035 * Math.sin(t * 0.23 + this.side);
    palm.divideScalar(k);
    r.handR[0]!.splice(1, 3, palm.x, palm.y, palm.z);
    b.copy(thumb).addScaledVector(fingers, 0.45);
    r.dir[0]!.splice(1, 3, b.x, b.y, b.z);
    b.crossVectors(thumb, fingers);
    r.face[0]!.splice(1, 3, b.x, b.y, b.z);
    r.elbowR[0]!.splice(
      1,
      3,
      0.8 - 0.6 * chin,
      -0.6 - 0.4 * chin + 0.35 * this.hold,
      0.35 - 0.3 * chin,
    );
    // Fingers that wait move: they close a little and open again.
    const waits = (1 - this.hold) * (1 - chin);
    r.curl[0]!.splice(
      1,
      2,
      0.28 + 0.12 * Math.max(0, Math.sin(t * 0.9)) ** 3,
      0.26 +
        0.2 * this.hold +
        0.5 * chin +
        0.18 * waits * Math.max(0, Math.sin(t * 1.35 + 2)) ** 6,
    );
    this.toTable(this.rest.left, a);
    athlete.local(a, b).divideScalar(k);
    r.handL[0]!.splice(1, 3, b.x, b.y, b.z);
    // ---- the eyes
    if (this.glance > 0) this.eyes.copy(player);
    else if (job) this.eyes.copy(this.hand);
    else if (focus) this.eyes.copy(focus);
    else {
      this.nextLook -= dt;
      if (this.nextLook <= 0) {
        // From square to square, as one reads a position.
        this.nextLook = 0.9 + 1.7 * Math.abs(Math.sin(t * 12.9));
        this.study.set(
          0.2 * Math.sin(t * 7.3),
          0,
          0.17 * Math.sin(t * 4.7 + 1),
        );
      }
      this.eyes.copy(this.study);
    }
    // An athlete looks from where the head is when one stands.
    athlete.world(athlete.solver.joint('head').at, a);
    athlete.look.copy(this.eyes).sub(a).add(athlete.at);
    athlete.look.y += athlete.solver.standing + 0.65 * k;
    athlete.update(dt);
  }

  /** Puts the shadow shapes along the arm; call before the lamp works. */
  castShadow(table: Object3D) {
    const { solver } = this.athlete;
    const at = (name: string, out: Vector3) =>
      this.athlete.world(solver.joints.get(name)!.at, out);
    at('lowerarm_r', a);
    at('hand_r', b);
    this.lay(this.shadows[0]!, table, a, b, 0.031);
    this.athlete.palm(1, c);
    // From the wrist through the palm to the finger tips.
    c.sub(b).multiplyScalar(1.75).add(b);
    this.lay(this.shadows[1]!, table, b, c, 0.027);
  }
  private lay(m: Mesh, table: Object3D, p: Vector3, q: Vector3, r: number) {
    size.subVectors(q, p);
    const long = size.length() || 1e-4;
    turn.setFromUnitVectors(up, size.divideScalar(long));
    goal.addVectors(p, q).multiplyScalar(0.5);
    local.compose(goal, turn, size.set(r, long, r));
    m.matrix.multiplyMatrices(table.matrixWorld, local);
    m.matrixWorld.copy(m.matrix);
  }

  dispose() {
    this.athlete.root.removeFromParent();
    this.shadows[0]!.geometry.dispose();
  }
}
/** Nobody of the crowd sits or stands at this table meanwhile. */
export function keepClear(x: number, y: number, z: number, radius = 1.25) {
  const before = npcCurtain.current;
  const mine = (p: readonly [number, number, number]) =>
    before?.(p) === true ||
    (Math.abs(p[1] - y) < 2 && Math.hypot(p[0] - x, p[2] - z) < radius);
  npcCurtain.current = mine;
  return () => {
    if (npcCurtain.current === mine) npcCurtain.current = before;
  };
}
