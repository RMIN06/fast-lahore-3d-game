import { hash, rng } from '../systems/npc';
import { lahoreTime } from '../systems/time';
import type { BoxPlace, Clue, FixedHunt } from './schema';

/**
 * The rules of a hunt: which places a day gets, what a step needs, hints and
 * badges. Pure: no 3D, no store. Everything a day decides comes from its number,
 * so every player has the same hunt that day without any server.
 *
 * @example
 * const hunt = dailyHunt(lahoreDay(Date.now()), CLUES, BOXES, spotOf);
 */
export interface HuntStep {
  clue: string;
  riddle: string;
  digit: number;
  /** Letter of the story, shown instead of the clue's own text. */
  letter?: string;
}
export interface Hunt {
  id: string;
  kind: 'daily' | 'story' | 'final';
  title: string;
  steps: HuntStep[];
  box: string;
  boxRiddle: string;
}

/** Days since 1 January 1970 in Lahore. */
export const lahoreDay = (now: number): number =>
  Math.floor((now + 5 * 3600_000) / 86_400_000);
/** "Thursday, 24 December" of such a day. */
export const dayName = (day: number): string =>
  new Date(day * 86_400_000).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
/** Real minutes until the next daily hunt. */
export const minutesLeft = (now: number): number =>
  Math.ceil(24 * 60 - lahoreTime(now).minutes);

export function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * The cards for a day from a deck that is shuffled anew each round, so a place
 * only comes back when all others had their turn.
 */
export function deal<T>(
  list: readonly T[],
  perDay: number,
  day: number,
  name: string,
): { cards: T[]; round: number } {
  const days = Math.floor(list.length / perDay),
    round = Math.floor(day / days),
    at = (day - round * days) * perDay;
  const deck = shuffled(list, rng(hash(`${name}:${round}`)));
  // What came in the last two days of the round before moves further back.
  const old = shuffled(list, rng(hash(`${name}:${round - 1}`))),
    edge = 2 * perDay,
    late = new Set(old.slice(days * perDay - edge, days * perDay));
  let free = edge;
  for (let i = 0; i < edge; i += 1) {
    if (!late.has(deck[i]!)) continue;
    while (free < days * perDay - edge && late.has(deck[free]!)) free += 1;
    if (free >= days * perDay - edge) break;
    [deck[i], deck[free]] = [deck[free]!, deck[i]!];
    free += 1;
  }
  return { cards: deck.slice(at, at + perDay), round };
}

type P3 = readonly [number, number, number];
const flat = (a: P3, b: P3) =>
  Math.hypot(a[0] - b[0], a[2] - b[2]) + Math.abs(a[1] - b[1]) * 4;
/** Shortest order of four places that ends at the box. */
function route(clues: Clue[], end: P3, spot: (id: string) => P3): Clue[] {
  let best = clues,
    length = Infinity;
  const walk = (done: Clue[], left: Clue[]) => {
    if (!left.length) {
      let sum = flat(spot(done.at(-1)!.id), end);
      for (let i = 1; i < done.length; i += 1)
        sum += flat(spot(done[i - 1]!.id), spot(done[i]!.id));
      if (sum < length) {
        length = sum;
        best = done;
      }
      return;
    }
    left.forEach((c, i) =>
      walk([...done, c], [...left.slice(0, i), ...left.slice(i + 1)]),
    );
  };
  walk([], clues);
  return best;
}

/** What is written in the world: a list's length, or the number itself. */
export type CountOf = (clue: Clue) => number | undefined;

export function dailyHunt(
  day: number,
  clues: readonly Clue[],
  boxes: readonly BoxPlace[],
  spot: (id: string) => P3,
  countOf: CountOf,
): Hunt {
  const random = rng(hash(`mystery:${day}`));
  const { cards, round } = deal(clues, 4, day, 'clues');
  const box = deal(boxes, 1, day, 'boxes').cards[0]!;
  const order = route(cards, spot(box.id), spot);
  return {
    id: `daily:${day}`,
    kind: 'daily',
    title: `Mystery of ${dayName(day)}`,
    steps: order.map((clue) => ({
      clue: clue.id,
      // The next time a place comes, it asks in other words.
      riddle: clue.riddles[Math.abs(round) % clue.riddles.length]!,
      digit: countOf(clue) ?? Math.floor(random() * 10),
    })),
    box: box.id,
    boxRiddle: box.riddle,
  };
}

export const fixedHunt = (kind: 'story' | 'final', from: FixedHunt): Hunt => ({
  id: kind,
  kind,
  title: from.title,
  steps: from.steps.map(({ clue, riddle, digit, letter }) => ({
    clue,
    riddle,
    digit,
    letter,
  })),
  box: from.box,
  boxRiddle: from.riddle,
});

export const codeOf = (hunt: Hunt): string =>
  hunt.steps.map((s) => s.digit).join('');

// ---- hints and badges ----

/** Seconds on a step before each hint may be asked for: easier riddle, picture, circle. */
export const HINT_AFTER = [120, 240, 360] as const;
export const HINT_NAMES = [
  'an easier riddle',
  'a blurred picture',
  'a circle on the map',
] as const;
/** How many hints are ready after so many seconds on a step. */
export const hintsReady = (seconds: number): number =>
  HINT_AFTER.filter((s) => seconds >= s).length;

export type Badge = 'gold' | 'silver' | 'bronze';
/** Gold: no hint at all. Silver: up to three. Bronze: found is found. */
export const badgeFor = (hints: number): Badge =>
  hints === 0 ? 'gold' : hints <= 3 ? 'silver' : 'bronze';
const BADGES: readonly Badge[] = ['gold', 'silver', 'bronze'];
/** Playing a hunt again never takes a better badge away. */
export const betterBadge = (now: Badge, was?: Badge): Badge =>
  was && BADGES.indexOf(was) < BADGES.indexOf(now) ? was : now;

/** Progress of the running hunt, kept between visits. */
export interface Progress {
  id: string;
  /** 0..3 clues, 4 the box. */
  step: number;
  /** Seconds on this step while playing. */
  seconds: number;
  /** Hints taken on this step, and in all. */
  hints: number;
  used: number;
  /** Seconds in all. */
  total: number;
}
export const begin = (id: string): Progress => ({
  id,
  step: 0,
  seconds: 0,
  hints: 0,
  used: 0,
  total: 0,
});
export const nextStep = (p: Progress): Progress => ({
  ...p,
  step: p.step + 1,
  seconds: 0,
  hints: 0,
});
/** Takes the next hint when its time has come. */
export const takeHint = (p: Progress): Progress =>
  p.hints < hintsReady(p.seconds)
    ? {
        ...p,
        // The box has no easier riddle and its circle is there already, so its
        // one hint is the picture.
        hints: p.step === 4 ? 3 : p.hints + 1,
        used: p.used + 1,
      }
    : p;
/** What the next hint is. */
export const nextHintName = (p: Progress): string =>
  HINT_NAMES[p.step === 4 ? 1 : p.hints]!;

// ---- hot and cold ----

/** Metres to a place; another floor counts as further away than it looks. */
export const farness = (a: P3, b: P3): number => {
  const up = Math.abs(a[1] - b[1]);
  return Math.hypot(a[0] - b[0], a[2] - b[2]) + (up > 1.6 ? up * 4 : 0);
};
/** 0 cold .. 5 burning. */
export const warmth = (metres: number): number =>
  metres > 38
    ? 0
    : metres > 26
      ? 1
      : metres > 17
        ? 2
        : metres > 10
          ? 3
          : metres > 4.5
            ? 4
            : 5;
export const WARMTH_WORDS = [
  'Cold',
  'Not so cold',
  'Warm',
  'Warmer',
  'Hot',
  'Very hot',
] as const;
/** Seconds between two buzzes of the phone; undefined while it is cold. */
export const buzzEvery = (warm: number): number | undefined =>
  [undefined, 6, 3.6, 2, 1.1, 0.55][warm];

// ---- walking once around ----

/** Adds up the way around a middle; a full round either way is done. */
export class Lap {
  private last: number | undefined;
  private sum = 0;
  /** 0..1 */
  get share(): number {
    return Math.min(1, Math.abs(this.sum) / (Math.PI * 2 * 0.97));
  }
  /** Outside the ring (or on top of the middle) the walk begins again. */
  move(dx: number, dz: number, radius: number): number {
    const far = Math.hypot(dx, dz);
    if (far > radius || far < 0.8) {
      this.reset();
      return 0;
    }
    const at = Math.atan2(dz, dx);
    if (this.last !== undefined) {
      const turn = at - this.last;
      this.sum += Math.atan2(Math.sin(turn), Math.cos(turn));
    }
    this.last = at;
    return this.share;
  }
  reset(): void {
    this.last = undefined;
    this.sum = 0;
  }
}

/** "north-east" from one place to another; x is east and z is south. */
export const compassWay = (from: P3, to: P3): string => {
  const ways = [
    'north',
    'north-east',
    'east',
    'south-east',
    'south',
    'south-west',
    'west',
    'north-west',
  ] as const;
  const turn = Math.atan2(to[0] - from[0], from[2] - to[2]);
  return ways[(Math.round(turn / (Math.PI / 4)) + 8) % 8]!;
};
