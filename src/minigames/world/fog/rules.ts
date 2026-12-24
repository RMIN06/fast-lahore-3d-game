import type { SoundId } from '../../../systems/audio-events';

/**
 * Lost in the fog: a friend calls, others call as well. Who stands where, when
 * somebody calls, and what a round is worth. Pure rules.
 */
export interface RoundPlan {
  /** Others who call. */
  others: number;
  /** How far away the friend stands (m). */
  near: number;
  far: number;
  /** The friend strolls to another place after this many seconds. */
  strolls?: number;
  /** One of the others whistles nearly the same tune. */
  copycat?: boolean;
  /** Seconds before the friend gives up. */
  limit: number;
  /** How far one sees (m). */
  sight: number;
}
export const ROUNDS: readonly RoundPlan[] = [
  { others: 1, near: 38, far: 60, limit: 120, sight: 30 },
  { others: 3, near: 55, far: 85, limit: 150, sight: 24, strolls: 32 },
  {
    others: 4,
    near: 70,
    far: 110,
    limit: 180,
    sight: 19,
    strolls: 24,
    copycat: true,
  },
];
/** People keep this far from each other (m), so that a call has one direction. */
export const APART = 22;
/** Close enough to see a face and ask for the name (m). */
export const NEAR = 2.3;
/** A stranger costs time (s), and an answer to a shout comes this late. */
export const WRONG_S = 10,
  ANSWER_S = 1.1,
  SHOUT_EVERY_S = 5;

export interface Voice {
  name: string;
  call: SoundId;
  tune?: SoundId;
  /** What the call means, for captions. */
  words: string;
  tuneWords?: string;
  /** What a stranger says when one taps the shoulder. */
  oops: string;
}
export const FRIEND: Voice = {
  name: 'Zain',
  call: 'call-friend',
  tune: 'tune-friend',
  words: 'Oye! Idhar!',
  tuneWords: '♪ low, high, middle',
  oops: '',
};
export const OTHERS: readonly Voice[] = [
  {
    name: 'Somebody',
    call: 'call-seller',
    words: 'Garam chai! Garam chai!',
    oops: 'Zain? No, I am the chai wala. One cup for the way?',
  },
  {
    name: 'Somebody',
    call: 'call-deep',
    words: 'Haan? Kaun?',
    oops: 'I am looking for my own friend, yaar!',
  },
  {
    name: 'Somebody',
    call: 'call-high',
    words: 'Pss-pss! Aao!',
    oops: 'I am calling the cat, not you!',
  },
  {
    name: 'Somebody',
    call: 'call-deep',
    tune: 'tune-other',
    words: 'Haan? Kaun?',
    tuneWords: '♪ high, middle, low',
    oops: 'Nice whistle, right? But I am not Zain.',
  },
];

/** The strangers of a round. The copycat comes only where the plan says so. */
export const castOf = (plan: RoundPlan): Voice[] =>
  plan.copycat
    ? [...OTHERS.slice(4 - plan.others)]
    : OTHERS.slice(0, plan.others);

/** Places for everybody: the friend first. Undefined when `spots` has no room. */
export function placeAll<T extends readonly number[]>(
  plan: RoundPlan,
  from: readonly number[],
  spots: readonly T[],
  random: () => number,
): T[] | undefined {
  const away = (a: readonly number[], b: readonly number[]) =>
    Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);
  const pick = (list: readonly T[]) => list[Math.floor(random() * list.length)];
  const friend = pick(
    spots.filter(
      (s) => away(s, from) >= plan.near && away(s, from) <= plan.far,
    ),
  );
  if (!friend) return undefined;
  const out = [friend];
  while (out.length <= plan.others) {
    const room = spots.filter(
      (s) =>
        away(s, from) >= 14 &&
        away(s, from) <= plan.far + 25 &&
        out.every((o) => away(o, s) >= APART),
    );
    const next = pick(room);
    if (!next) return undefined;
    out.push(next);
  }
  return out;
}

/** When somebody calls next (s from now). They never all shout at once. */
export const pauseOf = (friend: boolean, random: () => number): number =>
  friend ? 6.5 + 2.5 * random() : 7 + 6 * random();

/** Points of a round: 100 at once, 40 at the last moment, 0 when it is over. */
export const roundPoints = (used: number, limit: number): number =>
  used >= limit ? 0 : Math.round(100 - 60 * (used / limit));
export const starsOf = (points: number, found: number): 0 | 1 | 2 | 3 =>
  found < 1 ? 0 : found === 3 && points >= 225 ? 3 : found >= 2 ? 2 : 1;
