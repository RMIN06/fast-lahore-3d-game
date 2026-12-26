import { MathUtils } from 'three';
import type { Stance } from '../sports/athlete';

// Push start and lap of honour: a fixed line round the yard, the speed on it,
// and what the clutch does. No scene in here, so all of it is tested.

const { clamp, lerp } = MathUtils;

export interface Pose2 {
  x: number;
  z: number;
  /** Heading: (cos, sin) in x and z. */
  a: number;
  /** Bends to the right (1/m), negative to the left. */
  bend: number;
}

/**
 * A stadium: out along one line, round, back along the other. Everything in
 * the frame of the yard: metres along and across.
 */
export class Lap {
  readonly length: number;
  private readonly straight: number;
  private readonly r: number;
  private readonly way: 1 | -1;
  private readonly side: 1 | -1;
  /** Where on the lap the bike stands at first. */
  readonly start: number;

  /**
   * @param from Place of the bike, and the direction it looks along the yard.
   * @param back The line of the way back (across), `ends` the turning points (along).
   */
  constructor(
    private readonly from: readonly [along: number, across: number],
    way: 1 | -1,
    private readonly back: number,
    private readonly ends: readonly [number, number],
  ) {
    this.way = way;
    this.r = Math.abs(back - from[1]) / 2;
    // Positive bend is a right turn: from +x towards +z.
    this.side = (Math.sign(back - from[1]) * way || 1) as 1 | -1;
    this.straight = Math.abs(ends[1] - ends[0]);
    this.length = 2 * this.straight + 2 * Math.PI * this.r;
    const first = way > 0 ? Math.min(...ends) : Math.max(...ends);
    this.start = Math.abs(from[0] - first);
  }
  at(s: number, out: Pose2): Pose2 {
    const { straight: l, r, way, side, length } = this;
    let d = (((s + this.start) % length) + length) % length;
    const lo = Math.min(...this.ends),
      hi = Math.max(...this.ends);
    const first = way > 0 ? lo : hi,
      last = way > 0 ? hi : lo;
    const base = way > 0 ? 0 : Math.PI,
      middle = (this.from[1] + this.back) / 2,
      up = Math.sign(this.back - this.from[1]);
    out.bend = 0;
    if (d < l) {
      out.x = first + way * d;
      out.z = this.from[1];
      out.a = base;
      return out;
    }
    d -= l;
    const arc = Math.PI * r;
    if (d < arc) {
      const t = d / r;
      out.x = last + way * r * Math.sin(t);
      out.z = middle - up * r * Math.cos(t);
      out.a = base + side * t;
      out.bend = side / r;
      return out;
    }
    d -= arc;
    if (d < l) {
      out.x = last - way * d;
      out.z = this.back;
      out.a = base + side * Math.PI;
      return out;
    }
    const t = (d - l) / r;
    out.x = first - way * r * Math.sin(t);
    out.z = middle + up * r * Math.cos(t);
    out.a = base + side * (Math.PI + t);
    out.bend = side / r;
    return out;
  }
  /** Fastest speed here: slower before and in the bends. */
  limit(s: number, top: number, turn: number, probe: Pose2): number {
    for (let d = 0; d < 3.2; d += 0.8)
      if (this.at(s + d, probe).bend) return Math.min(top, turn + d * 0.75);
    return top;
  }
}

/** Speed at which the clutch may go: m/s. */
export const BITE = [1.75, 2.9] as const;
export const RUN = 3.15;
/** Coughs before it starts. */
export const COUGHS = 2;

export type Bitten = 'slow' | 'fast' | 'cough' | 'start';

/** Your friend runs behind you and pushes; you let the clutch go. */
export class PushStart {
  v = 0;
  coughs = 0;
  /** Seconds since the last jerk. */
  since = 9;
  /** Your friend has no breath left and gets slower, then goes on. */
  private breath = 1;
  private tired = false;
  started = false;

  update(dt: number) {
    this.since += dt;
    if (this.started) return;
    this.breath = clamp(this.breath + (this.tired ? dt / 1.6 : -dt / 9), 0, 1);
    if (this.breath === 0) this.tired = true;
    if (this.breath === 1) this.tired = false;
    const want = this.since < 0.35 ? this.v : this.tired ? 1.1 : RUN;
    // A heavy thing gets going slowly.
    const step = (want > this.v ? 1.05 : 1.4) * dt;
    this.v = clamp(want, this.v - step, this.v + step);
  }
  get puffed() {
    return this.tired;
  }
  get ready() {
    return this.v >= BITE[0] && this.v <= BITE[1];
  }
  /** Let the clutch go. */
  bite(): Bitten {
    if (this.started || this.since < 0.5) return 'slow';
    this.since = 0;
    if (this.v < BITE[0]) {
      this.v *= 0.35;
      return 'slow';
    }
    if (this.v > BITE[1]) {
      // It slides: loud, and nearly as good.
      this.v *= 0.8;
      return 'fast';
    }
    if (this.coughs < COUGHS) {
      this.coughs += 1;
      this.v *= 0.62;
      return 'cough';
    }
    this.started = true;
    return 'start';
  }
}

/** Speed of the lap of honour. */
export class Honour {
  v = 0;
  /** Metres since the engine runs. */
  way = 0;
  /** 0 … 1, how far the handle is open. */
  gas = 0;
  lean = 0;
  steer = 0;

  constructor(private readonly lap: Lap) {}
  update(dt: number, s: number, open: boolean, probe: Pose2, stopAt: number) {
    this.gas = lerp(this.gas, open ? 1 : 0.35, 1 - Math.exp(-dt * 5));
    let want = this.lap.limit(s, open ? 6.2 : 4.4, 2.9, probe);
    // Brakes so that it stands where it began.
    want = Math.min(want, Math.sqrt(2 * 1.6 * Math.max(0, stopAt - s)) + 0.02);
    const up = 1.2 + 1.8 * this.gas;
    this.v = clamp(want, this.v - 4.5 * dt, this.v + up * dt);
    this.way += this.v * dt;
    const { bend } = this.lap.at(s + 0.5, probe);
    const k = 1 - Math.exp(-dt * 4.2);
    this.lean += (Math.atan((this.v * this.v * bend) / 9.81) - this.lean) * k;
    this.steer += (Math.atan(1.2 * bend) * 0.8 - this.steer) * k;
  }
}

// ---------------------------------------------------------------- the bodies

const row = (...n: number[]) => [[0, ...n]];
/** On the seat, hands on the handles: in the frame of the bike turned to −z. */
export const RIDING: Stance = {
  width: 0.17,
  stagger: 0,
  tracks: {
    hip: row(0, 0.0, 0.02),
    turn: row(0.12, 0, 0),
    spine: row(0.22, 0, 0),
    footL: row(-0.2, 0.2, -0.12),
    footR: row(0.2, 0.2, -0.12),
    step: row(1, 1),
    toe: row(0.05, 0.05),
    reach: row(1, 1),
    handL: row(-0.33, 1.01, -0.42),
    handR: row(0.33, 1.01, -0.42),
    elbowL: row(-0.8, -0.6, 0.35),
    elbowR: row(0.8, -0.6, 0.35),
    curl: row(1, 1),
  },
};
/** Behind it, both hands on the rail, all the weight in front. */
export const PUSHING: Stance = {
  width: 0.13,
  stagger: 0.1,
  tracks: {
    hip: row(0, -0.1, 0.1),
    turn: row(0.42, 0, 0),
    spine: row(0.42, 0, 0),
    head: row(-0.35, 0, 0),
    reach: row(1, 1),
    handL: row(-0.13, 0.87, -0.56),
    handR: row(0.13, 0.87, -0.56),
    elbowL: row(-0.7, -0.7, 0.2),
    elbowR: row(0.7, -0.7, 0.2),
    curl: row(0.85, 0.85),
  },
};
