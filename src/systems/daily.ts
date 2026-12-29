import { z } from 'zod';
import dailyJson from '../../data/daily.json';
import { readKept, writeKept } from './keep';

// One goal a day for a game that exists ("20 runs in one over"). It is worked out
// from the date in Pakistan, without a server, so everybody has the same one. The
// best result of the day is kept in this browser and forgotten the next day: no
// points, no streaks, and nothing happens when somebody leaves it alone.

/** What can be counted: during the match, or from its result (`dailyScore`). */
const METRICS = {
  cricket: ['over', 'sixes', 'fours', 'wickets'],
  futsal: ['far', 'goals', 'assists', 'ahead'],
  basketball: ['made', 'points'],
  badminton: ['ahead'],
  tabletennis: ['ahead'],
} as const;
type Game = keyof typeof METRICS;

const goalSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    game: z.enum(Object.keys(METRICS) as [Game, ...Game[]]),
    metric: z.string(),
    target: z.number().int().positive(),
    /** Few words: they stand on the start card. */
    text: z.string().min(5).max(40),
    unit: z.tuple([z.string(), z.string()]),
  })
  .refine((g) => (METRICS[g.game] as readonly string[]).includes(g.metric), {
    message: 'This game does not count that',
  });
export type DailyGoal = z.infer<typeof goalSchema>;
export const dailySchema = z.object({
  note: z.string(),
  goals: z
    .array(goalSchema)
    .min(7)
    .refine((all) => new Set(all.map((g) => g.id)).size === all.length, {
      message: 'Two goals have the same id',
    }),
});
const { goals } = dailySchema.parse(dailyJson);

const DAY = 86_400_000;
/** Pakistan is five hours ahead of UTC all the year. */
const AHEAD = 5 * 3_600_000;
/** Number of the day in Pakistan. */
export const dayOf = (now: number): number => Math.floor((now + AHEAD) / DAY);

/** The goals in another order each round, so that no week is like the last one. */
function order(round: number): number[] {
  const list = goals.map((_, i) => i);
  let seed = (round * 2654435761 + 97) >>> 0;
  for (let i = list.length - 1; i > 0; i -= 1) {
    seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 3266489917) >>> 0;
    const j = seed % (i + 1);
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}
const goalOf = (day: number): DailyGoal => {
  const n = goals.length;
  const list = order(Math.floor(day / n));
  // Never the same on two days, also where one round ends and the next begins;
  // the last one of a round stays, for the next round looks at it.
  if (order(Math.floor(day / n) - 1)[n - 1] === list[0])
    [list[0], list[1]] = [list[1]!, list[0]!];
  return goals[list[day % n]!]!;
};
/** The goal of this day. */
export const dailyGoal = (now = Date.now()): DailyGoal => goalOf(dayOf(now));

// ---- the best result of the day

const NAME = 'daily';
const keptSchema = z.object({
  day: z.number().int(),
  value: z.number().finite(),
  /** The news of the day has been read. */
  told: z.boolean(),
});
type Kept = z.infer<typeof keptSchema>;

export interface Daily {
  goal: DailyGoal;
  /** 0: nothing yet. */
  value: number;
  done: boolean;
  /** "Best today: 14 runs", or nothing. */
  best: string | undefined;
}
const read = (day: number): Kept => {
  const kept = readKept<Kept | undefined>(NAME, keptSchema, undefined);
  return kept?.day === day ? kept : { day, value: 0, told: false };
};

export function daily(now = Date.now()): Daily {
  const goal = dailyGoal(now);
  const { value } = read(dayOf(now));
  return {
    goal,
    value,
    done: value >= goal.target,
    best: value > 0 ? `${value} ${goal.unit[value === 1 ? 0 : 1]}` : undefined,
  };
}

type Listener = (now: Daily, reached: boolean) => void;
const listeners = new Set<Listener>();
/** Hears every better result; `reached` is true once, when it is enough. */
export function onDaily(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** What a game has counted so far. Safe to call as often as one likes. */
export function noteDaily(
  game: string,
  counted: Readonly<Record<string, number | undefined>>,
  now = Date.now(),
): void {
  const goal = dailyGoal(now);
  if (goal.game !== game) return;
  const value = Math.floor(counted[goal.metric] ?? 0);
  const day = dayOf(now);
  const before = read(day);
  if (!(value > before.value) || !Number.isFinite(value)) return;
  if (!writeKept(NAME, { ...before, value })) return;
  const state = daily(now);
  for (const l of listeners) l(state, state.done && before.value < goal.target);
}

/** What the result of a finished game says, for `noteDaily`. */
export function dailyScore(
  game: string,
  mode: string,
  score: Readonly<Record<string, number>>,
): Record<string, number | undefined> {
  if (game === 'basketball')
    return mode === 'freethrows'
      ? { made: score.made }
      : mode === 'shootout'
        ? { points: score.points }
        : {};
  const { you, them } = score;
  return you === undefined || them === undefined ? {} : { ahead: you - them };
}

/** Once a day it is worth a line in the news: true the first time. */
export function tellDaily(now = Date.now()): boolean {
  const kept = read(dayOf(now));
  if (kept.told) return false;
  writeKept(NAME, { ...kept, told: true });
  return kept.value < dailyGoal(now).target;
}
