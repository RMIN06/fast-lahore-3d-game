import { Vector3 } from 'three';
import type { Athlete, Motion, Stance, Tracks } from '../sports/athlete';
import { clamp } from '../sports/stage';
import { airOf } from '../sports/motion-basketball';

// One basketball player: an athlete whose arms follow a ball that really
// bounces beside him. The still poses (holding, guarding, boxing out) and the
// dribble are worked out here for every frame and given to the athlete as his
// stance; jumps, shots and feelings are motions on top of it.

export type Pose =
  | 'free' // arms swing with the walk
  | 'hold' // triple threat: ball at the hip, knees bent
  | 'carry' // walking with the ball in front of the belly
  | 'dribble'
  | 'guard'
  | 'box'
  | 'wait'; // hands low, ready for the check
export type Cross = 'front' | 'legs' | 'back' | 'spin';

type V3 = [number, number, number];
type P2 = [number, number];
interface Look {
  hip: V3;
  turn: V3;
  spine: V3;
  handL: V3;
  handR: V3;
  elbowL: V3;
  elbowR: V3;
  curl: P2;
  wrist: P2;
  twist: P2;
  reach: P2;
}
const KEYS = [
  'hip',
  'turn',
  'spine',
  'handL',
  'handR',
  'elbowL',
  'elbowR',
  'curl',
  'wrist',
  'twist',
  'reach',
] as const;

const copy = (to: Look, from: Look) => {
  for (const k of KEYS)
    for (let i = 0; i < from[k].length; i += 1) to[k][i] = from[k][i]!;
};
const blank = (): Look => ({
  hip: [0, 0, 0],
  turn: [0, 0, 0],
  spine: [0, 0, 0],
  handL: [-0.27, 0.92, -0.08],
  handR: [0.27, 0.92, -0.08],
  elbowL: [-0.4, -0.4, 1],
  elbowR: [0.4, -0.4, 1],
  curl: [0.3, 0.3],
  wrist: [0, 0],
  twist: [0.15, 0.15],
  reach: [0, 0],
});
const pose = (p: Partial<Look>): Look => ({ ...blank(), ...p });

const POSES: Record<Exclude<Pose, 'dribble'>, Look> = {
  free: pose({ spine: [0.04, 0, 0] }),
  hold: pose({
    hip: [0, -0.15, 0.05],
    turn: [0.18, 0.1, 0],
    spine: [0.24, 0.06, 0],
    handR: [0.24, 1.02, -0.2],
    handL: [0.02, 1.0, -0.33],
    elbowR: [0.7, -0.4, 0.7],
    elbowL: [-0.8, -0.6, 0.1],
    curl: [0.1, 0.1],
    wrist: [-0.1, -0.35],
    twist: [0, 0.6],
    reach: [1, 1],
  }),
  carry: pose({
    hip: [0, -0.02, 0],
    spine: [0.05, 0, 0],
    handR: [0.15, 1.02, -0.27],
    handL: [-0.15, 1.02, -0.27],
    elbowR: [0.7, -0.6, 0.6],
    elbowL: [-0.7, -0.6, 0.6],
    curl: [0.12, 0.12],
    reach: [1, 1],
  }),
  guard: pose({
    hip: [0, -0.25, 0.08],
    turn: [0.32, 0, 0],
    spine: [0.26, 0, 0],
    handR: [0.58, 0.98, -0.32],
    handL: [-0.58, 0.98, -0.32],
    elbowR: [0.5, -0.8, 0.5],
    elbowL: [-0.5, -0.8, 0.5],
    curl: [0.08, 0.08],
    wrist: [-0.35, -0.35],
    twist: [-0.5, -0.5],
    reach: [1, 1],
  }),
  box: pose({
    hip: [0, -0.27, 0.12],
    turn: [0.24, 0, 0],
    spine: [0.18, 0, 0],
    handR: [0.52, 1.18, 0.02],
    handL: [-0.52, 1.18, 0.02],
    elbowR: [1, -0.1, 0.4],
    elbowL: [-1, -0.1, 0.4],
    curl: [0.1, 0.1],
    twist: [0.4, 0.4],
    reach: [1, 1],
  }),
  wait: pose({
    hip: [0, -0.12, 0.04],
    turn: [0.18, 0, 0],
    spine: [0.2, 0, 0],
    handR: [0.24, 0.98, -0.32],
    handL: [-0.24, 0.98, -0.32],
    elbowR: [0.6, -0.6, 0.6],
    elbowL: [-0.6, -0.6, 0.6],
    curl: [0.12, 0.12],
    twist: [0.2, 0.2],
    reach: [1, 1],
  }),
};

/** Ball and floor: the ball's middle never goes lower. */
const R = 0.12;
/** The palm from the middle of the ball. */
const OFF = R + 0.012;
/** Shares of one bounce: the hand pushes, it falls, it rises, the hand takes it up. */
const PUSH = 0.26,
  FLOOR = 0.47,
  MEET = 0.7;
/** Seconds of one crossover. */
export const CROSS: Record<Cross, number> = {
  front: 0.36,
  legs: 0.42,
  back: 0.44,
  spin: 0.56,
};
/** Where the ball meets the ground then: across towards the new hand, back. */
const SPOT: Record<Cross, readonly [number, number]> = {
  front: [0.02, -0.42],
  legs: [0.02, -0.02],
  back: [0.0, 0.34],
  spin: [0.2, -0.2],
};

const a = new Vector3(),
  b = new Vector3(),
  n = new Vector3();
const mix = (x: number, y: number, k: number) => x + (y - x) * k;
const smooth = (k: number) => {
  const c = clamp(k, 0, 1);
  return c * c * (3 - 2 * c);
};

const stanceOf = (): { stance: Stance; rows: Record<keyof Look, number[]> } => {
  const rows = {} as Record<keyof Look, number[]>;
  const tracks: Tracks = {};
  const first = POSES.free;
  for (const k of KEYS) {
    rows[k] = [0, ...first[k]];
    tracks[k] = [rows[k]];
  }
  return { stance: { width: 0.15, stagger: 0.05, tracks }, rows };
};

export class Hooper {
  pose: Pose = 'free';
  /** The hand that dribbles: 1 right, −1 left. */
  side: 1 | -1 = 1;
  /** 0..1: how low he goes with the ball, or how high a hand is up in defence. */
  low = 0;
  up = 0;
  /** 0..1 of a bounce; 0 is the ball at its highest, in the hand. */
  beat = 0;
  /** A crossover that is happening, and how far it is (0..1). */
  cross: Cross | undefined;
  crossed = 0;
  /** Called when the ball meets the ground. */
  onBounce?: () => void;
  /** Extra turn of a spin move (rad), already inside `who.yaw`. */
  private spun = 0;
  private readonly stance: Stance;
  private readonly rows: Record<keyof Look, number[]>;
  /** The pose as it eases along, before the hand of the dribble. */
  private readonly now = blank();
  /** What the athlete's own ease has reached. */
  private readonly sent = blank();
  private readonly want = blank();
  /** 0..1 how much the dribble leads the hands. */
  private led = 0;
  private walked = 0;
  /** Planned place of the ball in body space, and how far the hand was off. */
  private readonly plan = new Vector3(0.36, 0.8, -0.25);
  private readonly off = new Vector3();
  private touching = true;
  private readonly held = new Vector3();

  constructor(readonly who: Athlete) {
    const { stance, rows } = stanceOf();
    this.stance = stance;
    this.rows = rows;
    who.stand(stance);
  }

  /** How many motions he has begun. */
  acts = 0;
  /** The part of `who.yaw` that a spin move has added so far (rad). */
  get spin() {
    return this.cross === 'spin' ? -this.side * this.spun : 0;
  }

  /** The ball is in the hand now, not on its way to the ground. */
  get inHand() {
    return this.pose !== 'dribble' || (this.touching && !this.cross);
  }

  /** Plays a motion out of whatever the body does now. */
  act(m: Motion, at = 0, rate = 1) {
    const { who, now, sent } = this;
    this.acts += 1;
    if (who.busy) {
      const p = who.posture;
      for (const [k, v] of [
        ['hip', p.hip],
        ['turn', p.hipTurn],
        ['spine', p.spine],
        ['handL', p.hands[0]],
        ['handR', p.hands[1]],
        ['elbowL', p.elbows[0]],
        ['elbowR', p.elbows[1]],
      ] as const)
        v.toArray(now[k]);
      for (const k of ['curl', 'wrist', 'twist', 'reach'] as const) {
        now[k][0] = p[k][0];
        now[k][1] = p[k][1];
      }
    } else copy(now, sent);
    this.led = 0;
    this.cross = undefined;
    who.play(m, at, rate);
  }

  /** The ball goes over to the other hand. */
  switchHand(how: Cross) {
    if (this.cross || this.pose !== 'dribble') return;
    this.cross = how;
    this.crossed = 0;
    this.spun = 0;
  }

  /** Dribbling begins with the ball in the hand. */
  put(side: 1 | -1 = this.side) {
    this.pose = 'dribble';
    this.side = side;
    this.beat = 0;
    this.cross = undefined;
    this.touching = true;
  }

  // ------------------------------------------------------------------- pose

  /** Works out arms and trunk; call it before the athletes are updated. */
  update(dt: number) {
    const { who, now, sent, want, rows, stance } = this;
    if (dt <= 0) return;
    const speed = Math.hypot(who.vx, who.vz);
    if (this.pose === 'dribble') this.bounce(dt, speed);
    else {
      copy(want, POSES[this.pose]);
      if (this.pose === 'guard') this.guard(want, speed);
      stance.width =
        { guard: 0.33, box: 0.34, wait: 0.2 }[this.pose as string] ?? 0.16;
      stance.stagger = this.pose === 'hold' ? -0.16 : 0.05;
    }
    // The trunk is slower than the hands.
    const fast = 1 - Math.exp(-15 * dt),
      slow = 1 - Math.exp(-10 * dt);
    for (const k of KEYS) {
      const e = k === 'hip' || k === 'turn' || k === 'spine' ? slow : fast;
      for (let i = 0; i < want[k].length; i += 1)
        now[k][i]! += (want[k][i]! - now[k][i]!) * e;
    }
    const lead = this.pose === 'dribble' ? 1 : 0;
    this.led += clamp(lead - this.led, -8 * dt, 8 * dt);
    // The athlete eases towards his stance; asking for more by the same share
    // brings him exactly where the ball needs him.
    const ease = Math.min(1, dt * 9);
    for (const k of KEYS)
      for (let i = 0; i < now[k].length; i += 1) {
        const to =
          this.led > 0
            ? mix(now[k][i]!, want[k][i]!, this.led * this.tight(k, i))
            : now[k][i]!;
        rows[k][i + 1] = sent[k][i]! + (to - sent[k][i]!) / ease;
        sent[k][i] = to;
      }
    who.hop = airOf(who.motion, who.t);
  }

  /** The hand that plays the ball is exact; the rest may lag. */
  private tight(k: keyof Look, i: number): number {
    if (this.cross) return k.startsWith('hand') ? 1 : 0.6;
    const right = this.side > 0;
    if (k === (right ? 'handR' : 'handL')) return 1;
    if ((k === 'wrist' || k === 'twist' || k === 'reach') && i === +right)
      return 1;
    return 0;
  }

  private guard(w: Look, speed: number) {
    const { up } = this;
    // A hand up at the shooter, the other one low at the ball.
    if (up > 0) {
      const { handR, wrist, twist, elbowR, hip, spine } = w;
      handR[0] = mix(handR[0], 0.24, up);
      handR[1] = mix(handR[1], 1.86, up);
      handR[2] = mix(handR[2], -0.42, up);
      elbowR[2] = mix(elbowR[2], -0.6, up);
      twist[1] = mix(twist[1], 1.35, up);
      wrist[1] = mix(wrist[1], -0.25, up);
      hip[1] = mix(hip[1], -0.12, up);
      spine[0] = mix(spine[0], 0.05, up);
    }
    // The arms are never quite still.
    const t = (this.walked += 0.016);
    w.handR[1] += Math.sin(t * 3.1) * 0.03;
    w.handL[1] += Math.cos(t * 2.7) * 0.03;
    if (speed > 3.6) {
      // Running back: the arms swing again.
      const k = clamp((speed - 3.6) / 1.4, 0, 1);
      w.reach[0] = w.reach[1] = 1 - 0.85 * k;
      w.hip[1] = mix(w.hip[1], -0.08, k);
    }
  }

  private bounce(dt: number, speed: number): void {
    const { want: w, who, plan, stance } = this;
    const run = clamp(speed / 5, 0, 1);
    const low = Math.max(this.low, this.cross ? 0.8 : 0);
    copy(w, POSES.free);
    const s = this.side;
    // ---- time: with the steps while he moves, easily when he stands
    const steps = who.steps.phase;
    let d = steps - this.walked;
    if (d < -0.5) d += 1;
    this.walked = steps;
    const before = this.beat;
    if (this.cross) {
      const was = this.crossed;
      this.crossed += dt / CROSS[this.cross];
      if (was < 0.5 && this.crossed >= 0.5) this.onBounce?.();
      if (this.cross === 'spin') {
        const to = smooth(this.crossed) * Math.PI * 2;
        who.yaw += (to - this.spun) * -s;
        this.spun = to;
      }
      if (this.crossed >= 1) {
        this.cross = undefined;
        this.side = -s as 1 | -1;
        this.beat = MEET + 0.02;
        return this.bounce(1e-4, speed);
      }
    } else {
      const own = dt / mix(0.62, 0.46, low);
      this.beat += speed > 1.2 && d >= 0 ? mix(own, d, 0.75) : own;
      if (before < FLOOR && this.beat >= FLOOR) this.onBounce?.();
      if (this.beat >= 1) this.beat -= 1;
    }
    // ---- where the hand and the ball are
    const right = s > 0;
    const top = mix(0.99, 0.76, low),
      deep = mix(0.25, 0.17, low);
    const x = s * mix(0.36, 0.33, run),
      z = -mix(0.2, 0.42, run);
    const hand = right ? w.handR : w.handL,
      free = right ? w.handL : w.handR,
      elbow = right ? w.elbowR : w.elbowL;
    const i = +right as 0 | 1;
    let palm: number,
      ball: number,
      bent: number,
      hx = x,
      hz = z,
      bx = x,
      bz = z;
    if (this.cross) {
      const u = this.crossed;
      const [sx, sz] = SPOT[this.cross];
      const behind = this.cross === 'back',
        spin = this.cross === 'spin';
      const h = 0.72;
      const startZ = behind ? 0.12 : this.cross === 'legs' ? -0.26 : -0.32,
        endZ = behind ? 0.1 : this.cross === 'legs' ? 0.08 : -0.3;
      const gone = clamp((u - 0.16) / 0.68, 0, 1);
      bx = mix(s * 0.32, -s * 0.33, gone) + (gone < 0.5 ? 1 : -1) * 0 + sx * 0;
      bz =
        gone < 0.5
          ? mix(startZ, sz, gone * 2)
          : mix(sz, endZ, (gone - 0.5) * 2);
      const drop = Math.abs(gone - 0.5) * 2;
      ball = mix(R, h - OFF, drop ** 1.25);
      if (spin) {
        // The ball stays close to the hip while the body goes round it.
        bx = s * 0.3;
        bz = -0.24;
        ball = u > 0.55 ? mix(R, 0.72, Math.abs(u - 0.78) / 0.23) : 0.76;
      }
      // The old hand throws it over and stays there, the new one waits low.
      const push = smooth(u / 0.3);
      hx = mix(s * 0.33, behind ? s * 0.1 : s * 0.08, push);
      hz = mix(startZ, behind ? 0.24 : startZ - 0.06, push);
      palm = mix(h, h - 0.12, push);
      bent = mix(-0.4, 0.5, push);
      const back = smooth((u - 0.1) / 0.5);
      free[0] = mix(-s * 0.3, -s * 0.34, back);
      free[1] = mix(1.0, h + 0.04, back);
      free[2] = mix(-0.28, endZ + 0.07, back);
      const o = (1 - i) as 0 | 1;
      w.reach[o] = 1;
      w.twist[o] = 1.2;
      w.wrist[o] = -0.4;
      w.curl[o] = 0.1;
      w.hip[0] = s * 0.1 * Math.sin(Math.PI * 2 * Math.min(u, 0.5));
      w.turn[1] = -s * 0.25 * Math.sin(Math.PI * u);
      stance.stagger = this.cross === 'legs' ? s * -0.5 : 0.02;
      stance.width = this.cross === 'legs' ? 0.2 : 0.26;
    } else {
      const f = this.beat,
        rel = top - deep;
      if (f < PUSH) palm = top - deep * (f / PUSH) ** 2;
      else if (f < MEET)
        palm = rel - 0.05 * Math.sin((Math.PI * (f - PUSH)) / (MEET - PUSH));
      else palm = rel + deep * (1 - (1 - (f - MEET) / (1 - MEET)) ** 2);
      const H = rel - OFF - R;
      if (f < PUSH || f > MEET) ball = palm - OFF;
      else if (f < FLOOR) {
        const u = (f - PUSH) / (FLOOR - PUSH);
        ball = R + H * (1 - u * (0.88 + 0.12 * u));
      } else {
        const u = (f - FLOOR) / (MEET - FLOOR);
        ball = R + H * u * (1.25 - 0.25 * u);
      }
      // Fingers over the ball: bent back as it comes, a push at the end.
      bent =
        f < PUSH
          ? mix(-0.75, 0.05, f / PUSH)
          : f < MEET
            ? -0.15
            : mix(-0.3, -0.75, (f - MEET) / (1 - MEET));
      // The other arm keeps the defender away.
      const shield = 1 - 0.75 * run;
      free[0] = -s * 0.34;
      free[1] = 1.06;
      free[2] = -0.3;
      w.reach[1 - i] = 0.9 * shield;
      w.twist[1 - i] = 0.7;
      w.curl[1 - i] = 0.2;
      stance.stagger = -s * 0.14;
      stance.width = mix(0.2, 0.15, run);
      w.turn[1] = -s * 0.1 * (1 - run);
      // Shoulder and knees go a little with the push.
      const give = Math.cos(f * Math.PI * 2);
      w.spine[2] = s * -0.03 * (1 - give);
      w.hip[1] = 0.012 * give;
    }
    hand[0] = hx;
    hand[1] = palm + 0.03;
    hand[2] = hz + 0.075;
    elbow[0] = s * 0.75;
    elbow[1] = -0.1;
    elbow[2] = 0.9;
    w.reach[i] = 1;
    w.twist[i] = 1.35;
    w.wrist[i] = bent;
    w.curl[i] = 0.12;
    w.hip[1] -= mix(0.1, 0.24, low) * (1 - 0.35 * run);
    w.hip[2] = 0.05;
    w.turn[0] = mix(0.14, 0.26, low);
    w.spine[0] = mix(0.14, 0.24, low) + 0.06 * run;
    this.touching = this.cross
      ? this.crossed < 0.14
      : this.beat < PUSH || this.beat > MEET;
    plan.set(bx, ball, bz);
  }

  // ------------------------------------------------------------------- ball

  /**
   * Where the ball is while he has it; call it after the athletes are updated.
   * `one` 0..1: only the right (or the shooting) hand is under it.
   */
  ball(dt: number, out: Vector3, one = 0, hand: 0 | 1 = 1): Vector3 {
    const { who, plan, off } = this;
    const k = who.solver.scale;
    if (this.pose === 'dribble' && !who.busy) {
      const s = this.side > 0 ? 1 : 0;
      who.world(a.copy(plan).multiplyScalar(k), out);
      if (this.touching) {
        this.under(s, b).sub(out);
        off.lerp(b, Math.min(1, dt * 30));
      }
      // The last mistake of the hand is gone when the ball meets the ground.
      const share = clamp((plan.y - R) / 0.35, 0, 1);
      out.x += off.x;
      out.z += off.z;
      out.y = Math.max(who.at.y + R, out.y + off.y * share);
      this.held.copy(out);
      return out;
    }
    // Between both palms.
    who.palm(0, a);
    who.palm(1, out).lerp(a, 0.5);
    if (one > 0) out.lerp(this.under(hand, b), one);
    this.held.copy(out);
    return out;
  }
  /** The middle of a ball that lies in this palm. */
  private under(s: 0 | 1, out: Vector3): Vector3 {
    const { who } = this;
    who.solver.palmFace(s, n);
    const c = Math.cos(who.yaw),
      q = Math.sin(who.yaw);
    who.palm(s, out);
    out.x += (c * n.x + q * n.z) * OFF;
    out.y += n.y * OFF;
    out.z += (-q * n.x + c * n.z) * OFF;
    return out;
  }
}
