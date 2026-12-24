import { z } from 'zod';
import type { Vec3 } from '../../types';
import { pointAlong, wayLength } from '../routes';

/**
 * Ghost race: a run over the campus against one's own best one. The run is
 * noted a few times a second and shown again as a see-through runner. Pure rules.
 */
export const EVERY_S = 0.16;
/** Longest run that is kept (s). */
export const LONGEST_S = 240;
/** Metres between checkpoints, and how near one has to pass. */
export const GATES_EVERY = 32,
  GATE_REACH = 3.4;
/** Running through a flower bed costs this much each time; the lawn counts one and a half times. */
export const BED_S = 2,
  LAWN_RATE = 1.5,
  /** Lawn this close to the way costs nothing: corners may be cut a little (m). */
  LAWN_FREE = 2.5,
  /** The way itself brushes the edge of many beds: that is not "through the flowers" (m). */
  BED_FREE = 1.2;

/** A run: x, y, z in centimetres one after the other, every `EVERY_S`. */
export const runSchema = z.strictObject({
  time: z.number().positive().max(LONGEST_S),
  splits: z.array(z.number()).max(40),
  track: z.array(z.number().int()).max((LONGEST_S / EVERY_S + 4) * 3),
  /** Length of the way when it was run: an old run on a changed campus is dropped. */
  metres: z.number(),
});
export type Run = z.infer<typeof runSchema>;

/** Places of the checkpoints along the way, the finish last. */
export function gatesOf(way: readonly Vec3[]): { at: Vec3; yaw: number }[] {
  const long = wayLength(way),
    n = Math.max(2, Math.round(long / GATES_EVERY));
  return Array.from({ length: n }, (_, i) =>
    pointAlong(way, (long * (i + 1)) / n),
  );
}

/** Where a kept runner is at time t; undefined before the start. */
export function runnerAt(
  track: readonly number[],
  t: number,
  out: { at: Vec3; speed: number; yaw: number },
): boolean {
  const n = track.length / 3;
  if (n < 2 || t < 0) return false;
  const i = Math.min(n - 2, Math.floor(t / EVERY_S)),
    k = Math.min(1, t / EVERY_S - i);
  const a = i * 3,
    b = a + 3;
  const dx = (track[b]! - track[a]!) / 100,
    dz = (track[b + 2]! - track[a + 2]!) / 100;
  out.at[0] = track[a]! / 100 + dx * k;
  out.at[1] = track[a + 1]! / 100 + ((track[b + 1]! - track[a + 1]!) / 100) * k;
  out.at[2] = track[a + 2]! / 100 + dz * k;
  const l = Math.hypot(dx, dz);
  out.speed = i * EVERY_S + EVERY_S < t ? 0 : l / EVERY_S;
  if (l > 0.02) out.yaw = Math.atan2(-dx, -dz);
  return true;
}

export class Recorder {
  readonly track: number[] = [];
  note(t: number, at: readonly number[]) {
    // One point for every moment, also when a frame took longer.
    while (this.track.length / 3 <= t / EVERY_S && t <= LONGEST_S)
      this.track.push(...at.map((v) => Math.round(v * 100)));
  }
}

/** For the first race: somebody who jogs along the way. */
export const PACE = 3.9;
export function paceRun(way: readonly Vec3[]): Run {
  const metres = wayLength(way),
    time = metres / PACE;
  const r = new Recorder();
  for (let t = 0; t <= time + EVERY_S; t += EVERY_S)
    r.note(t, pointAlong(way, t * PACE).at);
  const n = gatesOf(way).length;
  return {
    time,
    metres,
    track: r.track,
    splits: Array.from({ length: n }, (_, i) => (time * (i + 1)) / n),
  };
}

export const sameWay = (run: Run, metres: number) =>
  Math.abs(run.metres - metres) < 1;

/** "+0.4" or "−1.2" */
export const deltaText = (s: number): string =>
  `${s > 0 ? '+' : '−'}${Math.abs(s).toFixed(1)}`;

/** Time for three stars: nearly without a mistake. */
export const threeStars = (metres: number) => (metres / 4.8) * 1.1;
/** Stars against somebody who runs the shortest way at full speed (4.8 m/s). */
export function starsOf(time: number, metres: number): 1 | 2 | 3 {
  return time <= threeStars(metres)
    ? 3
    : time <= threeStars(metres) * 1.2
      ? 2
      : 1;
}
