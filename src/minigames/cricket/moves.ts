import type { Motion, Stance } from '../sports/athlete';
import { CATCH, DIVE_LEFT, DIVE_RIGHT } from '../sports/motion';
import {
  BAT_READY_PACE,
  BAT_READY_SPIN,
  BREAKS,
  CALL_RUN,
  CALL_WAIT,
  CATCH_HIGH,
  CATCH_LOW,
  CATCH_OVER,
  DROPPED,
  DROPPED_DOWN,
  DROPPED_DOWN_LEFT,
  FLY_FORWARD,
  FLY_LEFT,
  FLY_RIGHT,
  FOLLOW_THROUGH,
  SET_OFF,
  STOP_LEFT,
  STOP_RIGHT,
  TAKE_AND_BREAK,
} from '../sports/motion-cricket-field';
import {
  GLOVE_DIVE_LEFT,
  ONE_HAND_LEFT,
  SLIDE_STOP_LEFT,
  SLIDE_STOP_RIGHT,
} from '../sports/motion-cricket-more';

// Which move fits which ball. Only pictures: who gets to what, and when, is
// known before (play.ts).

/** A ball as the man sees it who goes for it, at the moment he meets it. */
export interface Meets {
  /** Metres to his right, and in front of him. */
  side: number;
  ahead: number;
  /** Above the ground (m). */
  high: number;
  /** He cannot reach it standing. */
  dives: boolean;
  /** It comes over his head from behind while he runs. */
  behind: boolean;
}

/** In front of him rather than beside him. */
const short = (b: Meets) => b.ahead > 0.6 && Math.abs(b.side) < b.ahead * 0.6;

export function catchMove(b: Meets): Motion {
  if (b.dives) {
    if (short(b)) return FLY_FORWARD;
    return b.side > 0 ? FLY_RIGHT : FLY_LEFT;
  }
  if (b.behind && b.high > 0.8) return CATCH_OVER;
  if (b.high < 0.95) return CATCH_LOW;
  return b.high > 1.62 ? CATCH_HIGH : CATCH;
}
/** A ball along the ground at the edge of his reach: headlong or sliding. */
export function stopMove(b: Meets): Motion {
  if (b.dives && Math.abs(b.side) > 0.95)
    return b.side > 0 ? STOP_RIGHT : STOP_LEFT;
  return b.side > 0 ? SLIDE_STOP_RIGHT : SLIDE_STOP_LEFT;
}

/** He lies or slides on the ground from here on (s of the motion). */
const LANDS = new Map<Motion, number>([
  [FLY_RIGHT, 0.63],
  [FLY_LEFT, 0.63],
  [STOP_RIGHT, 0.63],
  [STOP_LEFT, 0.63],
  [FLY_FORWARD, 0.52],
  [DROPPED_DOWN, 0.63],
  [DROPPED_DOWN_LEFT, 0.63],
  [SLIDE_STOP_RIGHT, 0.34],
  [SLIDE_STOP_LEFT, 0.34],
]);
export const landsAt = (m: Motion | undefined) => m && LANDS.get(m);
/** In the air or flat on the ground: nobody turns round then. */
export function lies(m: Motion | undefined, t: number): boolean {
  const at = landsAt(m);
  return at !== undefined && t > at - 0.4 && t < at + 0.8;
}

/** What the hands do when the ball jumps out of them. */
export function dropMove(was: Motion | undefined): {
  motion: Motion;
  /** The body is in the air: the same flight goes on. */
  goesOn: boolean;
} {
  if (was === FLY_RIGHT || was === STOP_RIGHT || was === DIVE_RIGHT)
    return { motion: DROPPED_DOWN, goesOn: was !== DIVE_RIGHT };
  if (was === FLY_LEFT || was === STOP_LEFT || was === DIVE_LEFT)
    return { motion: DROPPED_DOWN_LEFT, goesOn: was !== DIVE_LEFT };
  // The keeper's own dives, and headlong: he is busy enough with himself.
  const stays =
    was === FLY_FORWARD || was === GLOVE_DIVE_LEFT || was === ONE_HAND_LEFT;
  return { motion: stays ? was : DROPPED, goesOn: stays };
}

/** Moves that anything more important may cut short. */
const SOFT: ReadonlySet<Motion> = new Set([
  DROPPED,
  FOLLOW_THROUGH,
  SET_OFF,
  CALL_RUN,
  CALL_WAIT,
]);
export const soft = (m: Motion | undefined) => m !== undefined && SOFT.has(m);

/** How long after the catch the bails fly (s). */
export const breaksAfter = (m: Motion | undefined) =>
  m === TAKE_AND_BREAK ? BREAKS : 0;

/** How a batter waits for this bowler. */
export const guardFor = (spin: boolean): Stance =>
  spin ? BAT_READY_SPIN : BAT_READY_PACE;
