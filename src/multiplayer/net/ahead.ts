import { POSE_STATES, SAMPLE_MS } from '../protocol';
import type { Sample } from '../protocol';

// Where somebody will be a moment after his newest sample. The page of the friend
// uses it while it waits for news, and your own page to know what the others see:
// it speaks up at once when they would be wrong (bundle.ts).

const nth = (s: (typeof POSE_STATES)[number]) => POSE_STATES.indexOf(s);
const WALK = nth('walk'),
  RUN = nth('run'),
  JUMP = nth('jump'),
  WHEEL = nth('bike');
export const drives = (s: Sample) => s[5] >= WHEEL;
export const moves = (s: Sample) =>
  drives(s) || s[5] === WALK || s[5] === RUN || s[5] === JUMP;

/** Farther than this at once is a teleport (m). */
export const JUMP_M = 3;
/** Nobody drives faster (m/ms). */
const FASTEST = 0.04;
/** After a longer silence he stood still, unless he was in the middle of a step (ms). */
export const GAP_MS = 3 * SAMPLE_MS;
/** So long a hole in the news of somebody who moves can be (ms). */
export const HOLE_MS = 1200;

/** Put elsewhere between the two, or from his feet into a vehicle. */
export const jumped = (a: Sample, b: Sample) => {
  // Only those in a vehicle have a seventh number, and their place is that of the
  // vehicle: nobody slides from its door into its middle.
  if (a.length !== b.length) return true;
  const far = Math.hypot(b[1] - a[1], b[2] - a[2], b[3] - a[3]);
  const gap = b[0] - a[0];
  return far > JUMP_M && (gap > HOLE_MS || far > gap * FASTEST);
};

/** News is believed for so long, then he slows down in the time `SLOWS_MS`. */
const TRUST_MS = 300,
  SLOWS_MS = 140;
/** A sharper turn than this is a corner and not a curve (rad/ms). */
const CORNER = 0.0025;
const FALLS = 9.81e-6;

export interface Place {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
const turnOf = (from: number, to: number) =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));

/**
 * `ms` after `c`, which came after `b` and `a`. False when he stands or nothing can
 * be said: then the place is that of `c`.
 */
export function ahead(
  a: Sample | undefined,
  b: Sample | undefined,
  c: Sample,
  ms: number,
  out: Place,
): boolean {
  out.x = c[1];
  out.y = c[2];
  out.z = c[3];
  out.yaw = c[4];
  if (!b || ms <= 0 || !moves(c) || jumped(b, c)) return false;
  const gap = c[0] - b[0];
  if (gap <= 0 || gap > HOLE_MS) return false;
  const vx = (c[1] - b[1]) / gap,
    vz = (c[3] - b[3]) / gap;
  const speed = Math.hypot(vx, vz);
  let t =
    Math.min(ms, TRUST_MS) +
    (ms > TRUST_MS ? SLOWS_MS * (1 - Math.exp((TRUST_MS - ms) / SLOWS_MS)) : 0);
  if (drives(c) && a && !jumped(a, b) && b[0] > a[0]) {
    // Brakes and gas go on as well; nobody rolls back from it.
    const before = b[0] - a[0];
    const was = Math.hypot(b[1] - a[1], b[3] - a[3]) / before;
    const more = (speed - was) / ((gap + before) / 2);
    const now = Math.max(0, speed + (more * gap) / 2);
    const stop = more < 0 ? Math.min(t, -now / more) : t;
    t = speed > 0 ? (now * stop + (more * stop * stop) / 2) / speed : 0;
  }
  let bend = 0;
  if (drives(c)) bend = turnOf(b[4], c[4]) / gap;
  else if (a && speed > 0.0005 && !jumped(a, b)) {
    // On foot the way tells it: the body only follows.
    const before = b[0] - a[0],
      ux = b[1] - a[1],
      uz = b[3] - a[3];
    if (before > 0 && before < HOLE_MS && Math.hypot(ux, uz) > 0.05)
      bend =
        turnOf(Math.atan2(-ux, -uz), Math.atan2(-vx, -vz)) /
        ((gap + before) / 2);
  }
  if (Math.abs(bend) > CORNER) bend = 0;
  // The straight line from b to c points where he went in the middle of the last piece.
  const angle = bend * (gap / 2 + t / 2);
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  out.x += (vx * cos + vz * sin) * t;
  out.z += (vz * cos - vx * sin) * t;
  if (c[5] === JUMP) {
    // Up and down again, and not into the ground.
    const vy = (c[2] - b[2]) / gap - (FALLS * gap) / 2;
    out.y += vy * t - (FALLS * t * t) / 2;
    out.y = Math.max(out.y, Math.min(b[2], c[2], a?.[2] ?? Infinity));
  } else out.y += ((c[2] - b[2]) / gap) * t;
  if (drives(c)) out.yaw += bend * t;
  else if (speed > 0.0003)
    // The body goes on turning to where he walks, as his own page does it.
    out.yaw +=
      turnOf(c[4], Math.atan2(-vx, -vz) + angle) * (1 - Math.exp(-0.012 * ms));
  return true;
}
