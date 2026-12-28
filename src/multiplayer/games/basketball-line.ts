import type { Cross, Pose } from '../../minigames/basketball/hooper';

// What comes from the computer of a friend is shown a moment later than it
// comes, and all of it by one clock: his body, his shot and the ball. So an
// uneven line is not seen, and a shot begins at the place where he stood.

/** More time than the slowest word needed lately (s). */
const SPARE = 0.02;
/** The slowest word of so many seconds counts. */
const LATELY = 10;
/** Off by more than this: set the clock anew instead of running faster or slower (s). */
const RESET = 1;
/** The clock runs at most so much faster or slower. */
const HURRY = 0.15;
/** A longer pause between two bodies: nothing was sent (s). */
const PAUSE = 0.6;
/** Without news he runs on for so long, slower and slower (s). */
const ON = 0.25;

/** The clock of a friend, as it is shown here. */
export class Clock {
  /** The moment of his clock that is shown now. */
  shown = 0;
  private readonly needs: { at: number; need: number }[] = [];
  /** The largest of them. */
  private most = -Infinity;
  private set = false;

  /** `first`: about how much later than the first word all others may come. */
  constructor(private readonly first: number) {}

  /**
   * A word came at `now` (own clock); it is needed as soon as `from` (his
   * clock) is shown: its own time, or that of the body before it.
   */
  hear(now: number, from: number) {
    const need = now - from;
    this.needs.push({ at: now, need });
    this.most = Math.max(this.most, need);
    if (this.set) return;
    this.set = true;
    this.shown = from - this.first;
  }
  tick(dt: number, now: number) {
    const { needs } = this;
    if (!this.set) return;
    while (needs.length > 1 && needs[0]!.at < now - LATELY)
      if (needs.shift()!.need >= this.most) {
        this.most = needs[0]!.need;
        for (const { need } of needs) this.most = Math.max(this.most, need);
      }
    const off = now - this.most - SPARE - this.shown - dt;
    if (Math.abs(off) > RESET) this.shown += dt + off;
    else {
      const more = Math.min(HURRY, Math.max(-HURRY, off * 2));
      this.shown += dt * (1 + more);
    }
  }
}

/** A body as its own computer said it. */
export interface Stand {
  /** Place, direction and speed. */
  at: readonly [x: number, z: number, yaw: number, vx: number, vz: number];
  pose: Pose;
  /** The hand that dribbles. */
  side: 1 | -1;
  low?: number | undefined;
  up?: number | undefined;
  /** The ball changes hands: how, and how far that is (0..1). */
  cross?: readonly [how: Cross, share: number] | undefined;
  /** The motion he is in: its name, number, second and speed. */
  act?:
    readonly [name: string, nth: number, t: number, rate: number] | undefined;
  stun?: true | undefined;
}
export interface Shown {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  low: number;
  up: number;
  /** What holds until the next word. */
  stand: Stand;
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** The short way round. */
export const turned = (d: number) => Math.atan2(Math.sin(d), Math.cos(d));

/** The time `h`, or less when this speed would go farther than `most` in it. */
const slower = (vx: number, vz: number, h: number, most: number) => {
  const way = Math.hypot(vx, vz) * h;
  return way > most ? (h * most) / way : h;
};

/** The way of one body, made smooth. */
export class BodyTrack {
  /** Oldest first: what is shown now, and all that is not shown yet. */
  readonly list: { s: number; n: number; stand: Stand }[] = [];

  /** Gives back the time of the body before it, if he was sent without a pause. */
  push(s: number, n: number, stand: Stand): number | undefined {
    const { list } = this;
    const last = list.at(-1);
    // His page was loaded again: the clock starts anew.
    if (last && s < last.s) list.length = 0;
    list.push({ s, n, stand });
    if (list.length > 64) list.shift();
    return last && last.n === n && s > last.s && s - last.s < PAUSE
      ? last.s
      : undefined;
  }

  /** Where he is at the moment `s` of his clock; false when nothing is known. */
  at(s: number, n: number, out: Shown): boolean {
    const { list } = this;
    while (list.length && list[0]!.n < n) list.shift();
    while (list.length > 1 && list[1]!.s <= s && list[1]!.n === n) list.shift();
    const a = list[0];
    if (!a || a.n !== n || a.s > s + PAUSE) return false;
    const b = list[1]?.n === n ? list[1] : undefined;
    const [x, z, yaw, vx, vz] = a.stand.at;
    out.stand = a.stand;
    out.yaw = yaw;
    out.low = a.stand.low ?? 0;
    out.up = a.stand.up ?? 0;
    const t = Math.max(0, s - a.s);
    if (!b || b.s - a.s > PAUSE) {
      // On, and slower and slower until he stands.
      const k = Math.min(t, ON);
      const left = 1 - k / ON;
      out.x = x + vx * (k - (k * k) / (2 * ON));
      out.z = z + vz * (k - (k * k) / (2 * ON));
      out.vx = a.s > s ? vx : vx * left;
      out.vz = a.s > s ? vz : vz * left;
      return true;
    }
    // A curve through both places with both speeds.
    const h = b.s - a.s,
      u = t / h,
      u2 = u * u,
      u3 = u2 * u;
    const [bx, bz, byaw, bvx, bvz] = b.stand.at;
    // Never faster than the way between them allows: he would swing over it.
    const most = 2.5 * Math.hypot(bx - x, bz - z);
    const p = 2 * u3 - 3 * u2 + 1,
      q = (u3 - 2 * u2 + u) * slower(vx, vz, h, most),
      r = (u3 - u2) * slower(bvx, bvz, h, most);
    out.x = p * x + q * vx + (1 - p) * bx + r * bvx;
    out.z = p * z + q * vz + (1 - p) * bz + r * bvz;
    const dp = (6 * u2 - 6 * u) / h,
      dq = ((3 * u2 - 4 * u + 1) * slower(vx, vz, h, most)) / h,
      dr = ((3 * u2 - 2 * u) * slower(bvx, bvz, h, most)) / h;
    out.vx = dp * (x - bx) + dq * vx + dr * bvx;
    out.vz = dp * (z - bz) + dq * vz + dr * bvz;
    out.yaw = yaw + turned(byaw - yaw) * u;
    out.low = mix(out.low, b.stand.low ?? 0, u);
    out.up = mix(out.up, b.stand.up ?? 0, u);
    return true;
  }
}
