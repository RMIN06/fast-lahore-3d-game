// What decides a penalty: where the ball goes and whether a keeper gets there
// in time. Pure numbers. `b` is metres across the goal from its middle, `h` the
// height above the ground, times are seconds after the kick.

import { FUTSAL_GOAL } from '../sports/courts';

const POST = FUTSAL_GOAL.width / 2;

/** From letting go of the button to the kick (s). */
export const KICK_AFTER = 0.25;
/** The mouse moves the mark this much slower than the view: goals are small. */
const CALM = 0.6;
/** More power than this lifts the ball. */
const CLEAN = 0.75;
const LIFT = 1.05;
/** Height the mark has when you look straight ahead (m). */
const LEVEL = 0.95;

export interface Mark {
  b: number;
  h: number;
}

/** The place on the goal line you look at, `far` metres from the ball. */
export function lookAt(turn: number, pitch: number, far: number): Mark {
  const t = Math.atan2(Math.sin(turn), Math.cos(turn)) * CALM;
  const p = Math.max(-0.25, Math.min(0.4, pitch * CALM));
  return {
    b: -Math.tan(Math.max(-0.5, Math.min(0.5, t))) * far,
    h: LEVEL + Math.tan(p) * far,
  };
}

/** Where a shot with this power crosses the line: the mark shows the same. */
export function shotAt(look: Mark, power: number, radius: number): Mark {
  const more = Math.max(0, power - CLEAN) / (1 - CLEAN);
  return { b: look.b, h: Math.max(radius, look.h) + more * LIFT };
}

/** Time of the ball to the line. */
export const airTime = (power: number) => 0.6 - 0.27 * power;

export interface Dive {
  /** Seconds after the kick; below 0 it began before the kick. */
  at: number;
  /** The way it goes along `b`. */
  side: -1 | 1;
}
/** Without a dive a keeper covers this much to each side (m). */
export const STAND = 0.5;
const FAST = 3.7,
  LONGEST = POST + 0.22;

/** How far the hands are after diving for `time` seconds. */
export const reach = (time: number) =>
  Math.min(LONGEST, STAND + FAST * Math.max(0, time));

/** Does the keeper have the ball that comes to `at` after `time` seconds? */
export function saves(at: Mark, time: number, dive?: Dive): boolean {
  // High balls are further away than wide ones at the same distance.
  const high = Math.max(0, at.h - 1.1) * 1.2;
  if (!dive || dive.at >= time) return Math.hypot(at.b, high) <= STAND;
  const along = at.b * dive.side;
  if (along < -0.2) return false; // the wrong way
  return Math.hypot(Math.max(0, along), high) <= reach(time - dive.at);
}

/** The other keeper sees the ball go and dives after it. */
export const keeperReacts = (random: () => number) => 0.14 + 0.12 * random();

/** Dived before this, and the shooter still changes his mind. */
export const TOO_EARLY = -0.12;

export interface TheirShot extends Mark {
  time: number;
}
/** Their kick; `dive` when you have already gone. */
export function theirShot(random: () => number, dive?: Dive): TheirShot {
  const wild = random() < 0.08;
  let side = random() < 0.5 ? -1 : 1;
  const b = wild ? POST + 0.3 : 0.4 + (POST - 0.55) * random();
  const h = 0.12 + (FUTSAL_GOAL.height - 0.65) * random();
  const time = 0.48 + 0.12 * random();
  if (dive && dive.at < TOO_EARLY) side = -dive.side;
  return { b: side * b, h, time };
}
