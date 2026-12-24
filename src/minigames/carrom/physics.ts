// Carrom physics: flat discs sliding on a powdered board. Pure numbers, no
// graphics, so the computer player can try shots with exactly the physics the
// player sees. Metres, seconds, kilograms; x to the right, z towards the first
// player, the middle of the board is 0, 0.

/** Sizes of a full-size board (ICF laws). */
export const BOARD = {
  /** Half of the 74 cm playing surface. */
  half: 0.37,
  pocket: 0.02225,
  coin: 0.0155,
  striker: 0.02065,
  coinMass: 0.0054,
  strikerMass: 0.015,
} as const;
export const POCKETS = (
  [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const
).map(
  ([x, z]) =>
    [x * (BOARD.half - BOARD.pocket), z * (BOARD.half - BOARD.pocket)] as const,
);
/** Fastest flick (m/s). */
export const MAX_SPEED = 5.2;

/** Sliding friction (boric powder), bounce and rub between things. */
const SLIDE = 0.085 * 9.81,
  BOUNCE = 0.9,
  RUB = 0.07,
  CUSHION = 0.74,
  CUSHION_RUB = 0.14,
  /** Slower than this counts as lying still (m/s, rad/s). */
  REST = 0.004,
  STEP = 1 / 240;

export interface Disc {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Turning, rad/s, and the angle reached. */
  spin: number;
  turn: number;
  r: number;
  m: number;
  /** Off the board (pocketed, or waiting beside it). */
  out: boolean;
}

export type HitKind = 'coin' | 'cushion' | 'pocket';
export interface Hit {
  kind: HitKind;
  /** Discs that met (`b` is -1 for a cushion or pocket). */
  a: number;
  b: number;
  x: number;
  z: number;
  /** Closing speed (m/s). */
  speed: number;
}

export const makeDisc = (id: number, x: number, z: number, big = false) => ({
  id,
  x,
  z,
  vx: 0,
  vz: 0,
  spin: 0,
  turn: 0,
  r: big ? BOARD.striker : BOARD.coin,
  m: big ? BOARD.strikerMass : BOARD.coinMass,
  out: false,
});

const moves = (d: Disc) => !d.out && (d.vx !== 0 || d.vz !== 0 || d.spin !== 0);

export const resting = (discs: readonly Disc[]) => !discs.some(moves);

/** Time until two discs touch within `dt`, or undefined. */
function meet(a: Disc, b: Disc, dt: number): number | undefined {
  const x = b.x - a.x,
    z = b.z - a.z,
    vx = b.vx - a.vx,
    vz = b.vz - a.vz,
    near = a.r + b.r;
  const closing = x * vx + z * vz;
  if (closing >= 0) return undefined;
  const gap = x * x + z * z - near * near;
  if (gap <= 0) return 0;
  const speed = vx * vx + vz * vz,
    q = closing * closing - speed * gap;
  if (q < 0) return undefined;
  const t = (-closing - Math.sqrt(q)) / speed;
  return t <= dt ? t : undefined;
}

/** Two discs collide: bounce along the line between them, rub across it. */
function collide(a: Disc, b: Disc): number {
  let nx = b.x - a.x,
    nz = b.z - a.z;
  const l = Math.hypot(nx, nz) || 1;
  nx /= l;
  nz /= l;
  const tx = -nz,
    tz = nx;
  const rvx = b.vx - a.vx,
    rvz = b.vz - a.vz,
    closing = -(rvx * nx + rvz * nz);
  if (closing <= 0) return 0;
  const inverse = 1 / a.m + 1 / b.m;
  // Slow contacts are dead, or a cluster would never come to rest.
  const e = closing < 0.03 ? 0 : BOUNCE;
  const j = ((1 + e) * closing) / inverse;
  // Rims slide on each other: friction, at most what stops the sliding. A
  // disc's inertia is m r² / 2, so the rim answers three times as easily.
  const slip = rvx * tx + rvz * tz - (b.spin * b.r + a.spin * a.r);
  const most = Math.abs(slip) / (3 * inverse),
    f = -Math.sign(slip) * Math.min(RUB * j, most);
  a.vx -= (nx * j + tx * f) / a.m;
  a.vz -= (nz * j + tz * f) / a.m;
  b.vx += (nx * j + tx * f) / b.m;
  b.vz += (nz * j + tz * f) / b.m;
  a.spin -= (2 * f) / (a.m * a.r);
  b.spin -= (2 * f) / (b.m * b.r);
  return closing;
}

/** Against the frame; `axis` is the wall's normal. */
function cushion(d: Disc, axis: 'x' | 'z'): number {
  const v = axis === 'x' ? 'vx' : 'vz',
    w = axis === 'x' ? 'vz' : 'vx',
    out = Math.sign(d[axis]);
  const closing = d[v] * out;
  if (closing <= 0) return 0;
  const e = closing < 0.03 ? 0 : CUSHION;
  d[v] = -out * closing * e;
  // Contact point's speed along the wall: rolling moves it with the spin.
  const side = axis === 'x' ? out : -out;
  const slip = d[w] + side * d.spin * d.r,
    f =
      -Math.sign(slip) *
      Math.min(CUSHION_RUB * (1 + e) * closing, Math.abs(slip) / 3);
  d[w] += f;
  d.spin += (side * 2 * f) / d.r;
  return closing;
}

/** Reach of a pocket: fast discs fly over its near edge a little. */
const mouth = (speed: number) =>
  BOARD.pocket - 0.0008 - Math.min(0.005, speed * 0.0014);

/** Does the disc pass over a pocket in the next `dt`? */
function falls(d: Disc, dt: number): boolean {
  if (Math.abs(d.x) < 0.3 || Math.abs(d.z) < 0.3) return false;
  const px = Math.sign(d.x) * (BOARD.half - BOARD.pocket),
    pz = Math.sign(d.z) * (BOARD.half - BOARD.pocket);
  const speed = Math.hypot(d.vx, d.vz),
    reach = mouth(speed);
  const ox = d.x - px,
    oz = d.z - pz;
  const t =
    speed > 0
      ? Math.max(0, Math.min(dt, -(ox * d.vx + oz * d.vz) / (speed * speed)))
      : 0;
  return Math.hypot(ox + d.vx * t, oz + d.vz * t) < reach;
}

/** One small step; `hit` hears what happened. */
function advance(discs: readonly Disc[], hit?: (h: Hit) => void) {
  let left = STEP;
  for (let guard = 0; left > 1e-9 && guard < 400; guard += 1) {
    let first = left,
      one: Disc | undefined,
      two: Disc | undefined,
      wall: 'x' | 'z' | undefined;
    for (let i = 0; i < discs.length; i += 1) {
      const a = discs[i]!;
      if (a.out) continue;
      const going = a.vx !== 0 || a.vz !== 0;
      for (let k = i + 1; k < discs.length; k += 1) {
        const b = discs[k]!;
        if (b.out || (!going && b.vx === 0 && b.vz === 0)) continue;
        const reach = a.r + b.r + 0.03;
        if (Math.abs(a.x - b.x) > reach || Math.abs(a.z - b.z) > reach)
          continue;
        const t = meet(a, b, first);
        if (t !== undefined && (t < first || !one)) {
          first = t;
          one = a;
          two = b;
          wall = undefined;
        }
      }
      if (!going) continue;
      const limit = BOARD.half - a.r;
      for (const axis of ['x', 'z'] as const) {
        const v = axis === 'x' ? a.vx : a.vz;
        if (v === 0 || Math.sign(v) * a[axis] < 0) continue;
        const t = Math.max(0, (limit - Math.abs(a[axis])) / Math.abs(v));
        if (t < first || (t === first && !one)) {
          first = t;
          one = a;
          two = undefined;
          wall = axis;
        }
      }
    }
    for (const d of discs) {
      if (d.out || (d.vx === 0 && d.vz === 0)) continue;
      if (falls(d, first)) {
        const speed = Math.hypot(d.vx, d.vz);
        d.out = true;
        const x = Math.sign(d.x) * (BOARD.half - BOARD.pocket),
          z = Math.sign(d.z) * (BOARD.half - BOARD.pocket);
        hit?.({ kind: 'pocket', a: d.id, b: -1, x, z, speed });
        d.vx = d.vz = d.spin = 0;
        continue;
      }
      d.x += d.vx * first;
      d.z += d.vz * first;
    }
    left -= first;
    if (!one || one.out || two?.out) continue;
    if (wall) {
      const speed = cushion(one, wall);
      if (speed > 0)
        hit?.({ kind: 'cushion', a: one.id, b: -1, x: one.x, z: one.z, speed });
    } else if (two) {
      const speed = collide(one, two);
      if (speed > 0)
        hit?.({
          kind: 'coin',
          a: one.id,
          b: two.id,
          x: (one.x * two.r + two.x * one.r) / (one.r + two.r),
          z: (one.z * two.r + two.z * one.r) / (one.r + two.r),
          speed,
        });
    }
  }
  // The powder slows them down evenly; turning and sliding share the friction.
  for (const d of discs) {
    if (d.out) continue;
    d.turn += d.spin * STEP;
    const speed = Math.hypot(d.vx, d.vz),
      rim = Math.abs(d.spin) * d.r * 0.67,
      all = Math.hypot(speed, rim);
    if (all === 0) continue;
    if (all < REST) {
      d.vx = d.vz = d.spin = 0;
      continue;
    }
    const slow = (SLIDE * STEP) / all;
    if (slow >= 1) d.vx = d.vz = d.spin = 0;
    else {
      d.vx *= 1 - slow;
      d.vz *= 1 - slow;
      d.spin *= 1 - slow * 1.33;
    }
  }
  separate(discs);
}

/** Rounding errors must not push discs into each other. */
function separate(discs: readonly Disc[]) {
  for (let i = 0; i < discs.length; i += 1) {
    const a = discs[i]!;
    if (a.out) continue;
    for (let k = i + 1; k < discs.length; k += 1) {
      const b = discs[k]!;
      if (b.out) continue;
      const x = b.x - a.x,
        z = b.z - a.z,
        near = a.r + b.r;
      if (Math.abs(x) >= near || Math.abs(z) >= near) continue;
      const l = Math.hypot(x, z);
      if (l >= near || l === 0) continue;
      const push = (near - l) / l / (a.m + b.m);
      a.x -= x * push * b.m;
      a.z -= z * push * b.m;
      b.x += x * push * a.m;
      b.z += z * push * a.m;
    }
    const limit = BOARD.half - a.r;
    a.x = Math.max(-limit, Math.min(limit, a.x));
    a.z = Math.max(-limit, Math.min(limit, a.z));
  }
}

/** Runs a board in real time from uneven frame times. */
export class Slide {
  private rest = 0;
  constructor(readonly discs: Disc[]) {}
  update(dt: number, hit?: (h: Hit) => void) {
    this.rest += dt;
    for (; this.rest >= STEP; this.rest -= STEP) {
      if (resting(this.discs)) {
        this.rest = 0;
        return;
      }
      advance(this.discs, hit);
    }
  }
}

/** Plays a shot to the end at once (computer player, tests). */
export function settle(discs: readonly Disc[], hit?: (h: Hit) => void) {
  for (let i = 0; i < 240 * 20 && !resting(discs); i += 1) advance(discs, hit);
}
