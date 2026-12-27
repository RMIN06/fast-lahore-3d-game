import type { Archetype } from '../systems/npc';

// Punch, kick, dodge: every number and who may be hit. Pure; angles in radians,
// yaw as in three.js (0 looks to -z and grows to the left).

export type Blow = 'punch' | 'kick';
export interface BlowRule {
  /** From body to body (m), and to each side of the look. */
  reach: number;
  side: number;
  /** Seconds until it hits, and until the next thing can begin. */
  hits: number;
  whole: number;
  /** What the opponent loses, and what the player loses by the same blow. */
  theirs: number;
  mine: number;
  /** The one who is hit goes back this far (m). */
  back: number;
}
const DEG = Math.PI / 180;
export const BLOWS: Readonly<Record<Blow, BlowRule>> = {
  punch: {
    reach: 0.95,
    side: 50 * DEG,
    hits: 0.18,
    whole: 0.45,
    theirs: 12,
    mine: 8,
    back: 0.12,
  },
  kick: {
    reach: 1.25,
    side: 35 * DEG,
    hits: 0.32,
    whole: 0.8,
    theirs: 22,
    mine: 14,
    back: 0.6,
  },
};
/** Between two blows (s). */
export const PAUSE = 0.12;
export const DODGE = {
  /** How far (m), and how long the feet move (s). */
  way: 1.1,
  move: 0.36,
  /** Nothing hits between these seconds. */
  from: 0.05,
  to: 0.4,
  whole: 0.55,
  /** From one jump to the next. */
  again: 0.9,
};
/** An opponent shows every blow this long before it begins (s). */
export const WARNING = 0.45;
/** Full strength of an opponent: from, to. */
export const STRENGTH = [60, 100] as const;
/** With this much left he gives up. */
export const GIVES_UP = 25;
/** He sits on the ground for this long (s). */
export const SITS = 4;
/** After a fight there is none for this long (s). */
export const REST = 60;
/** The guard sets off so long after the first blow that hit (s). */
export const GUARD_AFTER = 6;
/** Further away than this from the place of the fight nobody is caught (m). */
export const FAR = 45;
/** Around prayer places nobody lifts a hand (m). */
export const RESPECT = 15;

const turned = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** The yaw that looks from a to b. */
export const yawTo = (ax: number, az: number, bx: number, bz: number): number =>
  Math.atan2(ax - bx, az - bz);

/** Does this blow from here, looking this way, meet somebody there? */
export function meets(
  rule: Pick<BlowRule, 'reach' | 'side'>,
  x: number,
  z: number,
  yaw: number,
  toX: number,
  toZ: number,
): boolean {
  const d = Math.hypot(toX - x, toZ - z);
  if (d > rule.reach) return false;
  // Breast to breast there is no direction any more.
  return d < 0.12 || Math.abs(turned(yawTo(x, z, toX, toZ) - yaw)) <= rule.side;
}

/** During a dodge: does nothing hit at this second of it? */
export const safeAt = (t: number | undefined): boolean =>
  t !== undefined && t >= DODGE.from && t <= DODGE.to;

/** Somebody on the campus, as far as a fight needs to know. */
export interface Person {
  id: string;
  body: 'male' | 'female';
  archetype: Archetype;
  /** Feet, where the plan of the day has them. */
  at: readonly [number, number, number];
  yaw: number;
  sits: boolean;
  /** Prays, or is on the way to it. */
  prays: boolean;
  /** Stands still. */
  still: boolean;
}

/**
 * Why the fist does not even start; nothing for somebody who can be hit: only
 * men, only students, and only while they stand or walk.
 */
export function spared(
  p: Pick<Person, 'body' | 'archetype' | 'sits' | 'prays'>,
): string | undefined {
  if (p.body !== 'male') return 'Never.';
  if (p.prays) return 'Never.';
  if (p.archetype !== 'student' || p.sits) return 'Not him.';
  return undefined;
}
/** Hands touch only man and man. */
export const mayUseHands = (body: 'male' | 'female'): boolean =>
  body === 'male';
