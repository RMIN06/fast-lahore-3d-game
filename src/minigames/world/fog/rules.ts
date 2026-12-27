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
  /** One of the others claps nearly the same way. */
  copycat?: boolean;
  /** Seconds before the friend gives up. */
  limit: number;
  /** How far one sees (m). */
  sight: number;
  /** How wrong the arc at the edge of the picture may be (radians); none: no arc. */
  arc?: number;
  /** The way to the friend is at most this many times the straight line: no block stands between. */
  direct?: number;
  /** Tells whether one gets closer. */
  warm?: boolean;
}
export const ROUNDS: readonly RoundPlan[] = [
  {
    others: 1,
    near: 38,
    far: 60,
    limit: 120,
    sight: 30,
    arc: 0.26,
    direct: 1.15,
    warm: true,
  },
  {
    others: 3,
    near: 55,
    far: 85,
    limit: 150,
    sight: 24,
    strolls: 32,
    arc: 0.61,
  },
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
  clap?: SoundId;
  /** What the call means, for captions. */
  words: string;
  clapWords?: string;
  /** What a stranger says when one asks for Zain. */
  oops: string;
  /** Knows nothing and points anywhere. */
  liar?: boolean;
}
export const FRIEND: Voice = {
  name: 'Zain',
  call: 'call-friend',
  clap: 'clap-friend',
  words: 'Oye! Idhar!',
  clapWords: 'clap … clap-clap',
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
    clap: 'clap-other',
    words: 'Haan? Kaun?',
    clapWords: 'clap-clap … clap',
    oops: 'Nice clapping, right? But I am not Zain.',
    liar: true,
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
  /** Where the friend may stand; else anywhere. */
  friends: readonly T[] = spots,
): T[] | undefined {
  const away = (a: readonly number[], b: readonly number[]) =>
    Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);
  const pick = (list: readonly T[]) => list[Math.floor(random() * list.length)];
  const friend = pick(
    friends.filter(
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

/** Which way the arc shows for a call from `angle`; undefined: this round has none. */
export function arcFor(
  plan: Pick<RoundPlan, 'arc'>,
  angle: number,
  exact: boolean,
  random: () => number,
): number | undefined {
  if (exact) return angle;
  if (plan.arc === undefined) return undefined;
  return angle + (random() * 2 - 1) * plan.arc;
}

/**
 * Do strangers point the right way? Two of three do, in an order nobody can
 * learn; the copycat never does.
 */
export class Pointers {
  private readonly bag: boolean[] = [];
  constructor(private readonly random: () => number) {}
  right(voice: Pick<Voice, 'liar'>): boolean {
    if (voice.liar) return false;
    if (!this.bag.length) {
      this.bag.push(true, true);
      this.bag.splice(Math.floor(this.random() * 3), 0, false);
    }
    return this.bag.pop()!;
  }
}

/** A thing of Zain's found on the way. */
export const SIGN_POINTS = 10;

/** Points of a round: 100 at once, 40 at the last moment, 0 when it is over. */
export const roundPoints = (used: number, limit: number): number =>
  used >= limit ? 0 : Math.round(100 - 60 * (used / limit));
export const starsOf = (points: number, found: number): 0 | 1 | 2 | 3 =>
  found < 1 ? 0 : found === 3 && points >= 225 ? 3 : found >= 2 ? 2 : 1;
