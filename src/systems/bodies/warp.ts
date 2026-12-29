import { smooth } from './spring';

// Motion warping: a recorded or written motion is bent in time and place so that
// its contact (foot on ball, hand on rail) falls on the real moment and the real
// place. Pure maths, unit tested.

/**
 * Time in the motion for `real` seconds since it began at `start`. At `seconds` it
 * is exactly at `contact`. The pace changes softly and is 1 at the contact, so
 * that the hit itself always has its own speed; never does the time go back.
 */
export function warpTime(
  real: number,
  start: number,
  contact: number,
  seconds: number,
): number {
  if (real >= seconds || seconds <= 0)
    return contact + Math.max(real - seconds, 0);
  const way = contact - start;
  const u = Math.max(real, 0) / seconds;
  // A cubic from 0 to 1 with the wanted slope at its end (1 second per second);
  // slope at the start such that it stays between 0 and 3 (then it never turns).
  const end = Math.min(Math.max(seconds / Math.max(way, 1e-6), 0), 3);
  const begin = Math.min(Math.max(3 - 2 * end, 0.25), 3);
  const u2 = u * u,
    u3 = u2 * u;
  const k = (u3 - 2 * u2 + u) * begin + (3 * u2 - 2 * u3) + (u3 - u2) * end;
  return start + way * k;
}

/** How much of a shift of the whole body is done after `real` of `seconds`: 0..1, soft at both ends. */
export const warpShare = (real: number, seconds: number): number =>
  seconds <= 0 ? 1 : smooth(real / seconds);
