// When a part of the HUD is there. Walking about, only the map is; everything else
// comes when it changes or matters, stays about 3.5 s and goes. One held key calls
// all of it back. Pure, no React.

/** A part stays this long after a change (ms). */
export const STAY_MS = 3500;
/** After the key is let go, everything stays this long (ms). */
export const AFTER_KEY_MS = 1400;
/** At the start of a visit everything is shown once, for so long (ms). */
export const FIRST_LOOK_MS = 6000;

export interface Presence {
  /** When it last changed (ms), or undefined: never. */
  changedAt: number | undefined;
  /** It matters right now: low health, somebody hunts you. */
  held: boolean;
  /** The key is down, or was until a moment ago. */
  recalled: boolean;
  /** It stays so long after a change (ms). */
  stay?: number;
}

/** Is the part to be seen at `now`? */
export const here = (p: Presence, now: number): boolean =>
  p.held ||
  p.recalled ||
  (p.changedAt !== undefined && now - p.changedAt < (p.stay ?? STAY_MS));

/** Milliseconds until it goes by itself, or undefined: nothing to wait for. */
export function leavesIn(p: Presence, now: number): number | undefined {
  if (p.held || p.recalled || p.changedAt === undefined) return undefined;
  const left = p.changedAt + (p.stay ?? STAY_MS) - now;
  return left > 0 ? left : undefined;
}
