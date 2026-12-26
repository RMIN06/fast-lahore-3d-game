import { hash, rng } from '../systems/npc';
import { lahoreTime } from '../systems/time';
import type { FixedHunt, Place } from './schema';

/**
 * The rules of the torn photo: which places a day gets, how the picture gets
 * clear, what help costs and how near one is. Pure: no 3D, no store. Everything
 * a day decides comes from its number, so every player has the same hunt that
 * day without any server.
 *
 * @example
 * const hunt = dailyHunt(lahoreDay(Date.now()), CLUES, BOXES, positionOf);
 */
export interface HuntStep {
  clue: string;
  /** Written on the rim of the piece; the four open the lock. */
  digit: number;
  /** What Zaryab wrote on this piece. */
  letter?: string;
}
export interface Hunt {
  id: string;
  kind: 'daily' | 'story' | 'final';
  title: string;
  steps: HuntStep[];
  box: string;
}
/** Pieces of a photo, and so places before the box. */
export const PIECES = 4;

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
function route(clues: Place[], end: P3, spot: (id: string) => P3): Place[] {
  let best = clues,
    length = Infinity;
  const walk = (done: Place[], left: Place[]) => {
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

export function dailyHunt(
  day: number,
  clues: readonly Place[],
  boxes: readonly Place[],
  spot: (id: string) => P3,
): Hunt {
  const random = rng(hash(`mystery:${day}`));
  const { cards } = deal(clues, PIECES, day, 'clues');
  const box = deal(boxes, 1, day, 'boxes').cards[0]!;
  const order = route(cards, spot(box.id), spot);
  return {
    id: `daily:${day}`,
    kind: 'daily',
    title: `The photo of ${dayName(day)}`,
    steps: order.map((clue) => ({
      clue: clue.id,
      digit: Math.floor(random() * 10),
    })),
    box: box.id,
  };
}

export const fixedHunt = (kind: 'story' | 'final', from: FixedHunt): Hunt => ({
  id: kind,
  kind,
  title: from.title,
  steps: from.steps.map(({ clue, digit, letter }) => ({ clue, digit, letter })),
  box: from.box,
});

// ---- the picture gets clear, and help ----

/** Seconds on a step after which the picture is one step clearer. */
export const CLEARER_EVERY = 30;
/** 0 only colours, 1 shapes, 2 nearly, 3 sharp. */
export const SHARP = 3;
/** After this long the name of the place comes by itself and costs nothing (s). */
export const TOLD_AFTER = 150;
export const clearness = (p: Pick<Progress, 'seconds' | 'hints'>): number =>
  p.hints > 0 ? SHARP : Math.min(SHARP, Math.floor(p.seconds / CLEARER_EVERY));
/** Is the place told in words, with a circle on the map? */
export const isTold = (p: Pick<Progress, 'seconds' | 'hints'>): boolean =>
  p.hints >= 2 || p.seconds >= TOLD_AFTER;
/** What H would do now: the clear picture, the name of the place, nothing. */
export const nextHelp = (p: Progress): 'clear' | 'tell' | undefined =>
  isTold(p) ? undefined : clearness(p) < SHARP ? 'clear' : 'tell';

/** A photo brings this much, less for every H. */
export const PHOTO_POINTS = 100,
  HELP_COSTS = 10;
export const pointsFor = (used: number): number =>
  Math.max(HELP_COSTS, PHOTO_POINTS - used * HELP_COSTS);

export type Badge = 'gold' | 'silver' | 'bronze';
/** Gold: never H. Silver: up to three. Bronze: found is found. */
export const badgeFor = (hints: number): Badge =>
  hints === 0 ? 'gold' : hints <= 3 ? 'silver' : 'bronze';
const BADGES: readonly Badge[] = ['gold', 'silver', 'bronze'];
/** Playing a hunt again never takes a better badge away. */
export const betterBadge = (now: Badge, was?: Badge): Badge =>
  was && BADGES.indexOf(was) < BADGES.indexOf(now) ? was : now;

/** Progress of the running hunt, kept between visits. */
export interface Progress {
  id: string;
  /** 0..3 the piece whose place one looks for, 4 the box. */
  step: number;
  /** Seconds on this step while playing. */
  seconds: number;
  /** Help on this step (1 clear, 2 told), and how often H was pressed in all. */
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
/** H: it always helps, and costs nothing but points. */
export const takeHelp = (p: Progress): Progress => {
  const help = nextHelp(p);
  return help ? { ...p, hints: help === 'clear' ? 1 : 2, used: p.used + 1 } : p;
};

// ---- hot and cold ----

/** Metres to a place; another floor counts as further away than it looks. */
export const farness = (a: P3, b: P3): number => {
  const up = Math.abs(a[1] - b[1]);
  return Math.hypot(a[0] - b[0], a[2] - b[2]) + (up > 1.6 ? up * 4 : 0);
};
/** Where the heart begins to beat (m), and where one can search. */
export const HEART_FROM = 32,
  AT_IT = 2.4;
/** 0 far away .. 1 right at it; the heart and the glow follow it. */
export const nearness = (metres: number): number => {
  const k = 1 - (metres - AT_IT) / (HEART_FROM - AT_IT);
  return Math.max(0, Math.min(1, k));
};
/** Beats a minute: calm at the edge, fast at the place; 0 is silence. */
export const beatsFor = (near: number): number =>
  near <= 0 ? 0 : Math.round(52 + 70 * near * near);

/** Seconds between two ticks of a hidden thing, undefined out of earshot. */
export const TICK_FROM = 13;
export const tickEvery = (metres: number): number | undefined =>
  metres > TICK_FROM ? undefined : 0.16 + 1.05 * (metres / TICK_FROM);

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
