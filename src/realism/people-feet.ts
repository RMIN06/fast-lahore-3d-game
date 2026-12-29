import { rateOf, smooth } from '../systems/bodies/spring';

// Feet that stay where they stand. The clips move the feet under a body that goes
// forward; whenever they do not fit (setting off, stopping, a curve, turning on the
// spot, a kerb) a foot would glide. Here a foot that carries weight is held where it
// came down, and somebody who stands with the feet in the wrong place puts them
// right with small steps, one after the other. Only numbers; nothing is allocated
// after construction. Unit tested.

/** Height of the ground at a place (m), about as high as `y`; undefined: not known. */
export type Ground = (x: number, z: number, y: number) => number | undefined;

export interface Stand {
  /** Where the body is, and where it looks. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** How much of the picture has feet that stand or walk, 0..1. */
  weight: number;
  walks: boolean;
  /** Just down from a jump: no foot is lifted now. */
  lands?: boolean;
}

/** The ball of the foot is no higher than this over its rest when it carries (m). */
const DOWN = 0.028;
/** A foot of a clip that moves over the ground slower than this stands (m/s, and share of the speed). */
const STILL = 0.16,
  SHARE = 0.22;
/** Faster than this a foot of somebody who stands still comes up (m/s). */
const COMES = 0.3;
/** Further than this a walking foot is not held back (m), and a standing one takes a step. */
const HOLD = 0.17,
  STEP = 0.055;
/** Turned further than this against the body, a standing foot takes a step (rad). */
const TWIST = 0.42;
/** The body stands elsewhere all at once: forget everything (m). */
const ELSEWHERE = 0.7;
/** How soon a foot that is let go is where the clip has it (1/s), and the most speed it makes up for (m/s). */
const RATE = 24,
  SWINGS = 5;
/**
 * Turning faster than this while walking (rad/s) one goes round on the foot that is
 * down: it is held so far (m), and its toes come along beyond this angle (rad).
 */
const ROUND = 4,
  PIVOT = 0.42,
  TOES = 0.7;
/** A free foot that is near the ground but not in step with it is lifted: so much per m/s, and at most (m). */
const CLEAR = 0.03,
  CLEARS = 0.07;
const FREE = 0,
  HELD = 1,
  STEPS = 2;

export class Plant {
  /** Correction per foot, in the axes of the body: to the right, up, back (m). */
  readonly x = new Float32Array(2);
  readonly y = new Float32Array(2);
  readonly z = new Float32Array(2);
  /** The foot is turned this much against the clip (rad). */
  readonly turn = new Float32Array(2);
  /** Is this foot on the ground? */
  readonly down = [false, false];
  /** Where the ground is, if somebody knows. */
  ground: Ground | undefined;
  /** Mean turn of the feet against the body (rad): hips follow half of it. */
  twist = 0;

  private readonly mode = new Uint8Array(2);
  /** Correction in the world, and what is held. */
  private readonly wx = new Float64Array(2);
  private readonly wz = new Float64Array(2);
  /** Speed of the correction (m/s): a foot that is let go sets off from rest. */
  private readonly vx = new Float64Array(2);
  private readonly vz = new Float64Array(2);
  private readonly holdX = new Float64Array(2);
  private readonly holdZ = new Float64Array(2);
  private readonly holdYaw = new Float64Array(2);
  /** Where the clip had the foot in the last picture. */
  private readonly wasX = new Float64Array(2);
  private readonly wasZ = new Float64Array(2);
  /** A small step: its progress, length in time, and where it began. */
  private readonly at = new Float64Array(2);
  private readonly span = new Float64Array(2);
  private readonly fromX = new Float64Array(2);
  private readonly fromZ = new Float64Array(2);
  private readonly fromT = new Float64Array(2);
  /** How high a foot is that comes up to the other one (m). */
  private readonly lift = new Float64Array(2);
  private bodyX = Number.NaN;
  private wasYaw = 0;
  private bodyZ = 0;
  private fresh = true;

  forget(): void {
    this.fresh = true;
    this.mode.fill(FREE);
    for (const list of [this.x, this.y, this.z, this.turn, this.wx, this.wz])
      list.fill(0);
    this.floor.fill(0);
    this.vx.fill(0);
    this.vz.fill(0);
    this.twist = 0;
  }

  /** The foot further behind in the way (dx, dz): it goes first. 0 left, 1 right. */
  behind(dx: number, dz: number): 0 | 1 {
    const s = (i: 0 | 1) =>
      (this.wasX[i]! + this.wx[i]!) * dx + (this.wasZ[i]! + this.wz[i]!) * dz;
    return s(0) < s(1) ? 0 : 1;
  }

  /**
   * `balls`: where the clip has the balls of both feet in the axes of the body
   * (x, height over their rest, z; left then right).
   */
  update(s: Stand, balls: Float32Array, dt: number): void {
    const { mode, wx, wz } = this;
    const moved = Math.hypot(s.x - this.bodyX, s.z - this.bodyZ);
    this.bodyX = s.x;
    this.bodyZ = s.z;
    if (!(moved < ELSEWHERE) || s.weight <= 0.02) this.forget();
    const cos = Math.cos(s.yaw),
      sin = Math.sin(s.yaw);
    const speed = dt > 0 ? moved / dt : 0;
    const slow = STILL + SHARE * speed;
    const spin = dt > 0 ? angle(s.yaw - this.wasYaw) / dt : 0;
    this.wasYaw = s.yaw;
    const round = s.walks && Math.abs(spin) > ROUND;
    const fade = Math.exp(-rateOf(0.055) * dt * 0.5);
    for (let i = 0; i < 2; i += 1) {
      const bx = balls[i * 3]!,
        by = balls[i * 3 + 1]!,
        bz = balls[i * 3 + 2]!;
      const ax = s.x + bx * cos + bz * sin,
        az = s.z + bz * cos - bx * sin;
      const drift =
        dt > 0
          ? Math.hypot(ax - this.wasX[i]!, az - this.wasZ[i]!) / dt
          : Infinity;
      this.wasX[i] = ax;
      this.wasZ[i] = az;
      if (this.fresh) {
        if (by < DOWN && !s.walks) this.hold(i, ax, az, s.yaw);
        continue;
      }
      if (mode[i] === STEPS && s.walks) mode[i] = FREE;
      if (mode[i] === FREE) {
        // Like a spring that never swings, on from the speed it had when it was held.
        const jx = (this.vx[i]! + wx[i]! * RATE) * dt,
          jz = (this.vz[i]! + wz[i]! * RATE) * dt;
        const e = Math.exp(-RATE * dt);
        this.vx[i] = e * (this.vx[i]! - jx * RATE);
        this.vz[i] = e * (this.vz[i]! - jz * RATE);
        wx[i] = e * (wx[i]! + jx);
        wz[i] = e * (wz[i]! + jz);
        this.turn[i]! *= fade;
        // Whoever has just stopped brings this foot up to the other, not both at once.
        const comes =
          !s.walks && drift > COMES && drift < 9 && mode[1 - i] === HELD;
        // Whoever turns at a run swings the free foot round over the ground, not on it.
        const clear =
          s.walks && by < DOWN * 3 && drift > slow * 1.5
            ? Math.min((drift - slow) * CLEAR, CLEARS)
            : 0;
        const up = s.lands ? 0 : comes ? Math.min(drift * 0.035, 0.05) : clear;
        this.lift[i]! +=
          (up - this.lift[i]!) * (1 - Math.exp(-dt / (s.walks ? 0.03 : 0.015)));
        const stays = drift < (round && mode[1 - i] !== HELD ? SWINGS : slow);
        if (by < DOWN && (s.walks ? stays : !comes))
          this.hold(i, ax + wx[i]!, az + wz[i]!, s.yaw + this.turn[i]!);
      }
      if (mode[i] === HELD) {
        const fx = this.holdX[i]! - ax,
          fz = this.holdZ[i]! - az;
        if (dt > 0) {
          // No faster than a leg that swings.
          const v = Math.hypot(fx - wx[i]!, fz - wz[i]!) / dt;
          const k = Math.min(1, SWINGS / Math.max(v, 1e-6)) / dt;
          this.vx[i] = (fx - wx[i]!) * k;
          this.vz[i] = (fz - wz[i]!) * k;
        }
        wx[i] = fx;
        wz[i] = fz;
        this.turn[i] = angle(this.holdYaw[i]! - s.yaw);
        const off = Math.hypot(wx[i]!, wz[i]!);
        if (by >= DOWN * (s.walks ? 1 : 1.6)) mode[i] = FREE;
        else if (round) {
          // On the ball of this foot; the toes come round with the body.
          const over = Math.abs(this.turn[i]!) - TOES;
          if (over > 0) {
            this.turn[i]! -= Math.sign(this.turn[i]!) * over;
            this.holdYaw[i] = s.yaw + this.turn[i]!;
          }
          if (off > PIVOT) mode[i] = FREE;
        } else if (s.walks && (off > HOLD || Math.abs(this.turn[i]!) > 0.8))
          mode[i] = FREE;
      }
    }
    this.fresh = false;
    if (!s.walks) this.shuffle(dt);
    let twist = 0;
    for (let i = 0; i < 2; i += 1) {
      const k = s.weight;
      this.x[i] = (wx[i]! * cos - wz[i]! * sin) * k;
      this.z[i] = (wx[i]! * sin + wz[i]! * cos) * k;
      this.down[i] = mode[i] === HELD;
      let up = mode[i] === FREE ? this.lift[i]! : 0;
      if (mode[i] === STEPS) {
        const long = Math.hypot(this.fromX[i]!, this.fromZ[i]!);
        up =
          Math.sin(Math.PI * this.at[i]!) * Math.min(0.035 + 0.12 * long, 0.12);
      }
      this.y[i] = this.level(i, s, up, dt) * k;
      twist += this.turn[i]! * 0.5;
    }
    this.twist = twist * s.weight;
  }

  /** Ground under both feet higher than the body thinks it stands (m). */
  get raised(): number {
    return Math.max(0, Math.min(this.floor[0]!, this.floor[1]!));
  }

  private readonly floor = new Float64Array(2);
  /** Up to the ground under this foot. */
  private level(i: number, s: Stand, up: number, dt: number): number {
    let goal = 0;
    if (this.ground) {
      const x = this.wasX[i]! + this.wx[i]!,
        z = this.wasZ[i]! + this.wz[i]!;
      const here = this.ground(x, z, s.y);
      if (here !== undefined) goal = here - s.y;
      if (this.mode[i] !== HELD) {
        // A free foot rises before the next step begins, not in it.
        const ahead = this.ground(
          x - Math.sin(s.yaw) * 0.14,
          z - Math.cos(s.yaw) * 0.14,
          s.y,
        );
        if (ahead !== undefined) goal = Math.max(goal, ahead - s.y);
      }
      goal = Math.min(Math.max(goal, -0.3), 0.3);
    }
    const quick = this.mode[i] === HELD ? 0.02 : 0.035;
    this.floor[i]! +=
      (goal - this.floor[i]!) * (1 - Math.exp((-Math.LN2 * dt) / quick));
    return this.floor[i]! + up;
  }

  private hold(i: number, x: number, z: number, yaw: number): void {
    this.mode[i] = HELD;
    this.holdX[i] = x;
    this.holdZ[i] = z;
    this.holdYaw[i] = yaw;
  }

  /** Standing: the foot that is furthest out of place takes a step. */
  private shuffle(dt: number): void {
    const { mode, wx, wz, at } = this;
    for (let i = 0; i < 2; i += 1) {
      if (mode[i] !== STEPS) continue;
      at[i] = Math.min(at[i]! + dt / this.span[i]!, 1);
      const k = 1 - smooth(at[i]!);
      wx[i] = this.fromX[i]! * k;
      wz[i] = this.fromZ[i]! * k;
      this.turn[i] = this.fromT[i]! * k;
      if (at[i]! >= 1) this.hold(i, this.wasX[i]!, this.wasZ[i]!, this.facing);
    }
    const other = mode[0] === STEPS ? 0 : mode[1] === STEPS ? 1 : -1;
    // The second foot leaves the ground when the first one comes down.
    if (other >= 0 && at[other]! < 0.72) return;
    let worst = -1,
      most = 1;
    for (let i = 0; i < 2; i += 1) {
      // Not while the other one is still in the air.
      if (mode[i] !== HELD || mode[1 - i] === FREE) continue;
      const need =
        Math.hypot(wx[i]!, wz[i]!) / STEP + Math.abs(this.turn[i]!) / TWIST;
      if (need > most) {
        most = need;
        worst = i;
      }
    }
    if (worst < 0) return;
    mode[worst] = STEPS;
    at[worst] = 0;
    this.span[worst] = most > 4 ? 0.23 : 0.31;
    this.fromX[worst] = wx[worst]!;
    this.fromZ[worst] = wz[worst]!;
    this.fromT[worst] = this.turn[worst]!;
  }
  /** Where the body looks now; a foot that comes down looks there as well. */
  facing = 0;
}

/** Into -pi..pi. */
export const angle = (a: number): number =>
  Math.atan2(Math.sin(a), Math.cos(a));
