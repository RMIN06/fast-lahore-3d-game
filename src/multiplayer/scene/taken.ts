import { POSE_STATES } from '../protocol';
import type { Sample } from '../protocol';
import type { TrackPoint } from '../net/track';

// A friend who is taken along travels as somebody who sits; the last number,
// which only vehicles use otherwise, says in whose vehicle and on which seat.
// So the rooms server needs nothing new.

export interface Taken {
  /** The friend at the wheel. */
  by: string;
  /** From 1. */
  seat: number;
}

export function takenAlong({
  state,
  colour,
}: Pick<TrackPoint, 'state' | 'colour'>): Taken | undefined {
  if (state !== 'sit' || !colour) return undefined;
  return { by: `p${colour >> 2}`, seat: colour & 3 };
}

/** Undefined for a number that does not fit on the line. */
export function takenSample(
  ms: number,
  at: readonly [number, number, number],
  yaw: number,
  { by, seat }: Taken,
): Sample | undefined {
  const n = Number(by.slice(1)) * 4 + seat;
  if (n > 0xffffff) return undefined;
  const short = (v: number) => Math.round(v * 100) / 100;
  return [
    Math.max(0, Math.floor(ms)),
    short(at[0]),
    short(at[1]),
    short(at[2]),
    short(Math.atan2(Math.sin(yaw), Math.cos(yaw))),
    POSE_STATES.indexOf('sit'),
    n,
  ];
}

/** The first seat that nobody has. */
export function freeSeat(seats: number, taken: Iterable<number>) {
  const full = new Set(taken);
  for (let i = 1; i <= seats; i += 1) if (!full.has(i)) return i;
  return undefined;
}
