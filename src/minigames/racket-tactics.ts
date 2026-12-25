import { clamp } from './sports/stage';

// Which stroke, and what comes of it: shared by badminton and table tennis and
// free of everything that is drawn. A shuttle arrives in one of a few ways
// ("coming"); each way has three answers, one for each button. An answer needs
// a certain timing, hurts more or less, and brings the other one a new shuttle.

export type Button = 'left' | 'right' | 'soft';
export const BUTTONS = ['left', 'right', 'soft'] as const;

export interface Choice {
  stroke: string;
  /** On the screen. */
  name: string;
  /** Timing it needs (0..1); below it goes into the net. Above 1: never. */
  need: number;
  /** How hard it is to return when met well (0..1). */
  attack: number;
  /** Where the other one meets it (metres from the net), and after how long (s). */
  to: number;
  time: number;
  /** How it arrives there. */
  brings: string;
}
export type Row = Record<Button, Choice>;
export type Table = Record<string, Row>;

/** 1 at the right moment, 0 at the edge of the window. */
export const qualityOf = (late: number, window: number) =>
  clamp(1 - Math.abs(late) / window, 0, 1);

export type Verdict = 'good' | 'loose' | 'net' | 'out';

/**
 * What a stroke with this timing comes to. `luck` 0..1 is a random number:
 * nobody misses for sure, and nobody is sure of a lazy shot.
 */
export function judge(
  c: Choice,
  quality: number,
  late: number,
  aim: number,
  luck: number,
): Verdict {
  if (c.need > 1 || quality < c.need - 0.12) return 'net';
  if (quality < 0.12) return late > 0 ? 'net' : 'out';
  if (Math.abs(aim) > 0.95 && quality < 0.42) return 'out';
  if (quality < c.need) return luck < 0.6 ? 'net' : 'loose';
  // Only just met: it goes over, but too short or too high.
  return quality < c.need + 0.18 && luck < 0.55 ? 'loose' : 'good';
}

/** How far somebody is from getting there in time: 0 easy … 1 hopeless. */
export function stretchOf(
  metres: number,
  time: number,
  run: number,
  reach: number,
) {
  const way = Math.max(0, metres - reach),
    can = run * Math.max(0.05, time - 0.2);
  return clamp((way / can - 0.4) / 0.6, 0, 1);
}

/** Chance that it comes back. */
export const comesBack = (o: {
  skill: number;
  attack: number;
  quality: number;
  stretch: number;
  /** 0..1: they have seen this trick too often. */
  known: number;
}) =>
  clamp(
    o.skill +
      0.14 * o.known -
      o.attack * (0.3 + 0.7 * o.quality) * 0.55 * (1 - 0.45 * o.known) -
      o.stretch * 0.38,
    0.03,
    0.985,
  );

/** What somebody has played lately: the same trick again surprises nobody. */
export class Habit {
  private readonly last: string[] = [];
  add(stroke: string) {
    this.last.push(stroke);
    if (this.last.length > 5) this.last.shift();
  }
  /** 0 new … 1 always the same. The first two times are free. */
  known(stroke: string) {
    let n = 0;
    for (const s of this.last) if (s === stroke) n += 1;
    return clamp((n - 1) / 3, 0, 1);
  }
  clear() {
    this.last.length = 0;
  }
}

/** The one who has to answer, as the one who hits sees them. */
export interface Rival {
  /** Metres from the net and across. */
  a: number;
  b: number;
  run: number;
  reach: number;
  skill: number;
}

/** What a choice is worth: the chance to win with it, less what it risks. */
export function worth(
  c: Choice,
  rival: Rival,
  quality: number,
  /** Where it goes across the court (metres). */
  b: number,
  known = 0,
) {
  if (c.need > quality) return -1;
  const stretch = stretchOf(
    Math.hypot(c.to - rival.a, b - rival.b),
    c.time,
    rival.run,
    rival.reach,
  );
  const wins =
    1 -
    comesBack({
      skill: rival.skill,
      attack: c.attack,
      quality,
      stretch,
      known,
    });
  // Close to what one can do: it may go wrong. High ones invite a smash.
  const risk = Math.max(0, c.need + 0.2 - quality) * 0.8;
  return wins - risk - (c.brings === 'high' ? 0.07 : 0);
}

/** The clever button now; `likes` moves the choice of a player with a style. */
export function best(
  row: Row,
  rival: Rival,
  quality: number,
  b: number,
  habit: Habit,
  likes: Partial<Record<Button, number>> = {},
  noise: () => number = () => 0,
): Button {
  let top: Button = 'left',
    value = -Infinity;
  for (const k of BUTTONS) {
    const c = row[k];
    const v =
      worth(c, rival, quality, b, habit.known(c.stroke)) +
      (likes[k] ?? 0) +
      noise();
    if (v > value) {
      value = v;
      top = k;
    }
  }
  return top;
}
