import { CatmullRomCurve3, Vector3 } from 'three';

// A chain of puddles with narrow ways between them, and paper boats that are
// blown through it. Metres; x to the right, z backwards. Nothing is drawn here.

/** Middle of the water, and half its width there. */
const WAY: readonly (readonly [x: number, z: number, w: number])[] = [
  [-6.5, 3.4, 0.95],
  [-4.9, 4.4, 1.0],
  [-2.8, 4.5, 0.62],
  [-0.9, 3.5, 0.85],
  [0.2, 2.0, 0.55],
  [-0.7, 0.5, 0.8],
  [-2.7, -0.3, 0.95],
  [-4.5, -1.2, 0.5],
  [-5.0, -3.1, 0.85],
  [-3.6, -4.9, 1.0],
  [-1.4, -5.3, 0.5],
  [0.8, -4.6, 0.95],
  [2.9, -4.1, 0.9],
  [4.9, -3.1, 0.48],
  [6.0, -1.3, 0.85],
  [5.7, 0.9, 1.0],
  [4.6, 2.7, 0.8],
  [3.3, 4.3, 0.95],
];
export interface Bit {
  x: number;
  z: number;
  /** Half the width of the water. */
  w: number;
  /** Which way it goes on. */
  dx: number;
  dz: number;
}
/** Distance between two bits (m). */
export const STEP = 0.1;

export const stream: readonly Bit[] = (() => {
  const curve = new CatmullRomCurve3(
    WAY.map(([x, z, w]) => new Vector3(x, w, z)),
    false,
    'catmullrom',
    0.5,
  );
  curve.arcLengthDivisions = 1200;
  const n = Math.round(curve.getLength() / STEP);
  const p = new Vector3(),
    d = new Vector3();
  return Array.from({ length: n + 1 }, (_, i) => {
    curve.getPointAt(i / n, p);
    curve.getTangentAt(i / n, d);
    const flat = Math.hypot(d.x, d.z) || 1;
    return { x: p.x, z: p.z, w: p.y, dx: d.x / flat, dz: d.z / flat };
  });
})();
export const LAST = stream.length - 1;
const bit = (m: number) =>
  stream[Math.max(0, Math.min(LAST, Math.round(m / STEP)))]!;
/** Start and finish, metres along the water. */
export const START = 0.9,
  FINISH = LAST * STEP - 0.9;
/** A point `side` metres to the right of the middle. */
export function pointAt(m: number, side = 0): [x: number, z: number] {
  const b = bit(m);
  return [b.x - b.dz * side, b.z + b.dx * side];
}

export interface Stone {
  x: number;
  z: number;
  r: number;
}
const stone = (m: number, side: number, r: number): Stone => {
  const [x, z] = pointAt(m, side);
  return { x, z, r };
};
export const STONES: readonly Stone[] = [
  stone(6.4, -0.28, 0.17),
  stone(11.2, 0.3, 0.2),
  stone(12.4, -0.42, 0.15),
  stone(18.2, 0.12, 0.2),
  stone(20.3, -0.45, 0.22),
  stone(24.6, 0.4, 0.17),
  stone(26.0, -0.2, 0.18),
  stone(30.6, 0.05, 0.19),
];
/** It drinks what comes too near. */
export const DRAIN = { ...stone(15.0, 0.66, 0.16), pull: 0.95 };
/** The frog jumps from one leaf to the other. */
export const LEAVES: readonly [Stone, Stone] = [
  stone(22.2, -0.62, 0.17),
  stone(22.9, 0.6, 0.17),
];

export interface Boat {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  spin: number;
  /** Metres along the water. */
  way: number;
  breath: number;
  /** Out of breath: first breathe in. */
  empty: boolean;
  blows: boolean;
  /** Where the mouth is. */
  mx: number;
  mz: number;
  /** Seconds until it comes up again, when the drain has it. */
  sunk: number;
  /** So often the drain had it. After two boats it is full of paper. */
  sinks: number;
  /** Place, when it is through. */
  place: number;
  /** Hit something in this step: how hard. */
  bump: number;
  /** The furthest it was, and seconds since then without getting on. */
  far: number;
  stuck: number;
}
export const SIZE = 0.13;
export const newBoat = (side: number): Boat => {
  const [x, z] = pointAt(START, side);
  const b = bit(START);
  return {
    x,
    z,
    vx: 0,
    vz: 0,
    yaw: Math.atan2(-b.dx, -b.dz),
    spin: 0,
    way: START,
    breath: 1,
    empty: false,
    blows: false,
    mx: x,
    mz: z,
    sunk: 0,
    sinks: 0,
    place: 0,
    bump: 0,
    far: START,
    stuck: 0,
  };
};

/** Breath reaches this far (m). */
export const BLOW = 1.5;
const EMPTY = 0.4,
  FULL = 0.62;

export function breathe(b: Boat, wants: boolean, dt: number): void {
  b.blows = wants && !b.empty && b.breath > 0 && b.sunk <= 0;
  b.breath = Math.max(
    0,
    Math.min(1, b.breath + (b.blows ? -EMPTY : FULL) * dt),
  );
  if (b.breath <= 0) b.empty = true;
  if (b.empty && b.breath > 0.4) b.empty = false;
}

/** Everybody's breath moves every boat. */
export function blow(b: Boat, from: Boat, force: number, dt: number): void {
  if (!from.blows || b.sunk > 0) return;
  const dx = b.x - from.mx,
    dz = b.z - from.mz;
  const d = Math.hypot(dx, dz);
  if (d > BLOW || d < 1e-3) return;
  const k = force * (1 - d / BLOW) * Math.min(1, d / 0.12) * dt;
  b.vx += (dx / d) * k;
  b.vz += (dz / d) * k;
}

export interface Weather {
  /** Wind of this moment (m/s²). */
  x: number;
  z: number;
}
/** One step of a boat on the water. */
export function float(b: Boat, wind: Weather, dt: number): void {
  b.bump = 0;
  if (b.sunk > 0) {
    b.sunk -= dt;
    if (b.sunk <= 0) {
      // It comes up again a little before the drain.
      const [x, z] = pointAt(b.way - 1.4, -0.25);
      b.x = x;
      b.z = z;
      b.vx = b.vz = 0;
      b.way -= 1.4;
      b.far = b.way;
    }
    return;
  }
  const at = near(b);
  const here = stream[at]!;
  b.way = at * STEP;
  b.stuck += dt;
  if (b.way > b.far + 0.15) {
    b.far = b.way;
    b.stuck = 0;
  }
  // The water itself goes on slowly; around whatever a boat hangs at.
  const hangs = Math.min(1, Math.max(0, b.stuck - 4) * 0.3);
  const flow = 0.16 + 0.3 * hangs,
    aside = 0.75 * hangs * Math.sin(b.stuck * 0.9);
  b.vx += (here.dx * flow - here.dz * aside + wind.x) * dt;
  b.vz += (here.dz * flow + here.dx * aside + wind.z) * dt;
  const drag = Math.exp(-0.95 * dt);
  b.vx *= drag;
  b.vz *= drag;
  // The drain.
  const ex = DRAIN.x - b.x,
    ez = DRAIN.z - b.z;
  const e = Math.hypot(ex, ez);
  if (e < DRAIN.pull && b.sinks < 2) {
    const k = ((1 - e / DRAIN.pull) * 1.5 * dt) / Math.max(e, 0.05);
    b.vx += ex * k;
    b.vz += ez * k;
    if (e < DRAIN.r + 0.1) {
      b.sunk = 2.2;
      b.sinks += 1;
      return;
    }
  }
  b.x += b.vx * dt;
  b.z += b.vz * dt;
  // Edge of the water.
  const ox = b.x - here.x,
    oz = b.z - here.z;
  const o = Math.hypot(ox, oz);
  const room = here.w - SIZE;
  if (o > room) push(b, ox / o, oz / o, o - room, 0.3);
  for (const s of STONES) against(b, s.x, s.z, s.r + SIZE);
  // The nose turns to where it goes.
  const v = Math.hypot(b.vx, b.vz);
  if (v > 0.05) {
    const to = Math.atan2(-b.vx, -b.vz);
    const turn = Math.atan2(Math.sin(to - b.yaw), Math.cos(to - b.yaw));
    b.spin += (turn * 3.2 - b.spin) * Math.min(1, dt * 3) * Math.min(1, v * 2);
  }
  b.spin *= Math.exp(-1.2 * dt);
  b.yaw += b.spin * dt;
}
export function against(b: Boat, x: number, z: number, r: number): void {
  const dx = b.x - x,
    dz = b.z - z;
  const d = Math.hypot(dx, dz);
  if (d < r && d > 1e-4) push(b, -dx / d, -dz / d, r - d, 0.45);
}
/** Back out of something that lies in direction n. */
function push(b: Boat, nx: number, nz: number, deep: number, back: number) {
  b.x -= nx * deep;
  b.z -= nz * deep;
  const v = b.vx * nx + b.vz * nz;
  if (v <= 0) return;
  b.vx -= nx * v * (1 + back);
  b.vz -= nz * v * (1 + back);
  b.bump = Math.max(b.bump, v);
}
/** The bit of the water a boat is on; it cannot jump to another arm. */
function near(b: Boat): number {
  const was = Math.round(b.way / STEP);
  let best = was,
    least = Infinity;
  for (let i = Math.max(0, was - 12); i <= Math.min(LAST, was + 12); i += 1) {
    const s = stream[i]!;
    const d = (s.x - b.x) ** 2 + (s.z - b.z) ** 2;
    if (d < least) [best, least] = [i, d];
  }
  return best;
}
/** Boats push each other. */
export function meet(a: Boat, b: Boat): void {
  if (a.sunk > 0 || b.sunk > 0) return;
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const d = Math.hypot(dx, dz);
  if (d > SIZE * 1.9 || d < 1e-4) return;
  const deep = (SIZE * 1.9 - d) / 2;
  push(a, dx / d, dz / d, deep, 0);
  push(b, -dx / d, -dz / d, deep, 0);
}

/** A rival: blows from behind towards a clear way. */
export function steer(b: Boat, pace: number, dt: number, whim: number): void {
  const m = b.way + 0.75;
  let side = 0.22 * Math.sin(m * 0.8 + whim);
  for (const s of [...STONES, DRAIN]) {
    const [cx, cz] = pointAt(m);
    const here = bit(m);
    if (Math.hypot(s.x - cx, s.z - cz) > 1.0) continue;
    const at = (s.x - cx) * -here.dz + (s.z - cz) * here.dx;
    side =
      at > 0
        ? Math.min(side, at - s.r - 0.32)
        : Math.max(side, at + s.r + 0.32);
  }
  const room = Math.max(0.05, bit(m).w - 0.2);
  const [tx, tz] = pointAt(m, Math.max(-room, Math.min(room, side)));
  // Against the way it slides now, so that it goes where it should.
  const wx = (tx - b.x) * 1.2 - b.vx * 0.5,
    wz = (tz - b.z) * 1.2 - b.vz * 0.5;
  const w = Math.hypot(wx, wz) || 1;
  b.mx = b.x - (wx / w) * 0.42;
  b.mz = b.z - (wz / w) * 0.42;
  const v = b.vx * (wx / w) + b.vz * (wz / w);
  breathe(b, v < pace, dt);
}
