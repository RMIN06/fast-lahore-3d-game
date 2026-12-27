import type { Zone } from './duel-rules';

// What the screen says about the moment you let go of a shot. Pure words, the
// same for the match, the free throws and the shootout.

/** `now` while the ball on the bar is in the green and the button still down. */
export type Mark = 'good' | 'near' | 'bad' | 'now' | '';
export interface Verdict {
  word: string;
  mark: Mark;
}

export const AIM_FIRST = 'Aim at the ring';
/** Nothing is green when you do not look at the ring. */
const lost = ({ green }: Zone) => green[1] <= green[0];
const within = (at: number, [from, to]: readonly [number, number]) =>
  at >= from && at <= to;

/** How well it was timed: `at` is a share of the bar. */
export function verdictOf(at: number, zone: Zone): Verdict {
  const { green, fair } = zone;
  if (lost(zone)) return { word: AIM_FIRST, mark: 'bad' };
  if (within(at, green)) return { word: 'Perfect timing', mark: 'good' };
  const early = at < green[0];
  if (within(at, fair))
    return { word: `A little too ${early ? 'early' : 'late'}`, mark: 'near' };
  return {
    word: early ? 'Too early: hold longer' : 'Too late: let go sooner',
    mark: 'bad',
  };
}
/** While the button is down. */
export function callOf(at: number, zone: Zone): Verdict {
  if (lost(zone)) return { word: AIM_FIRST, mark: '' };
  if (within(at, zone.green)) return { word: 'Let go!', mark: 'now' };
  return at > zone.green[1]
    ? { word: 'Too late', mark: 'bad' }
    : { word: 'Let go in the green', mark: '' };
}
