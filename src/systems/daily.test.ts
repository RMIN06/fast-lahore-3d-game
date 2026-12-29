import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import dailyJson from '../../data/daily.json';
import { noteFinished } from './best-results';
import {
  daily,
  dailyGoal,
  dailySchema,
  dailyScore,
  dayOf,
  noteDaily,
  onDaily,
  tellDaily,
} from './daily';
import { keepAside } from './keep';

const DAY = 86_400_000;
const memory = new Map<string, string>();
beforeEach(() => {
  memory.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
    removeItem: (k: string) => void memory.delete(k),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
/** Noon of the first day on which this goal comes. */
const dayFor = (id: string) => {
  for (let t = Date.UTC(2027, 0, 1, 7); ; t += DAY)
    if (dailyGoal(t).id === id) return t;
};

test('the day changes at midnight in Pakistan, and all of it has one goal', () => {
  const midnight = Date.UTC(2026, 11, 31, 19);
  expect(dayOf(midnight)).toBe(dayOf(midnight - 1) + 1);
  expect(dailyGoal(midnight)).toBe(dailyGoal(midnight + DAY - 1));
  expect(dailyGoal(midnight).id).not.toBe(dailyGoal(midnight - 1).id);
});

test('every goal comes, and never the same on two days', () => {
  const seen = new Map<string, number>();
  let last = '';
  for (let i = 0; i < 1200; i += 1) {
    const { id } = dailyGoal(Date.UTC(2026, 11, 30) + i * DAY);
    expect(id).not.toBe(last);
    last = id;
    seen.set(id, (seen.get(id) ?? 0) + 1);
  }
  expect(seen.size).toBe(dailyJson.goals.length);
  expect(Math.min(...seen.values())).toBeGreaterThan(90);
});

test('the best of the day is kept, told once when it is enough, and gone tomorrow', () => {
  const now = dayFor('over-20');
  const heard: [number, boolean][] = [];
  const off = onDaily((d, reached) => heard.push([d.value, reached]));
  expect(daily(now)).toMatchObject({ value: 0, done: false, best: undefined });
  noteDaily('cricket', { over: 1 }, now);
  expect(daily(now).best).toBe('1 run');
  noteDaily('cricket', { over: 14 }, now);
  noteDaily('cricket', { over: 9, sixes: 40 }, now);
  noteDaily('futsal', { over: 60 }, now);
  noteDaily('cricket', { over: NaN }, now);
  noteDaily('cricket', {}, now);
  noteDaily('cricket', { over: 21 }, now);
  noteDaily('cricket', { over: 26 }, now);
  off();
  noteDaily('cricket', { over: 30 }, now);
  expect(heard).toEqual([
    [1, false],
    [14, false],
    [21, true],
    [26, false],
  ]);
  expect(daily(now)).toMatchObject({ value: 30, done: true, best: '30 runs' });
  expect(daily(now + DAY).value).toBe(0);
});

test('results of finished games count, but not the score of penalties', () => {
  expect(
    dailyScore('basketball', 'freethrows', { made: 8, points: 8 }),
  ).toEqual({ made: 8 });
  expect(dailyScore('basketball', 'duel', { you: 11, them: 2 })).toEqual({});
  vi.useFakeTimers();
  vi.setSystemTime(dayFor('futsal-lead'));
  const score = { you: 4, them: 1 };
  noteFinished('futsal', 'quick', {
    summary: '1–1 after the golden goal. You won 4–1',
    score,
  });
  expect(daily().value).toBe(0);
  noteFinished('futsal', 'quick', { summary: 'You won 4–1', score });
  expect(daily()).toMatchObject({ value: 3, done: true });
});

test('news once a day, and not when it is done already', () => {
  const now = dayFor('hat-trick');
  expect(tellDaily(now)).toBe(true);
  expect(tellDaily(now)).toBe(false);
  expect(tellDaily(now + DAY)).toBe(true);
  noteDaily('futsal', { goals: 3 }, now + 40 * DAY);
  const later = dayFor('hat-trick');
  memory.clear();
  noteDaily('futsal', { goals: 3 }, later);
  expect(tellDaily(later)).toBe(false);
});

test('a game with friends changes nothing of the day', () => {
  const now = dayFor('hat-trick');
  noteDaily('futsal', { goals: 1 }, now);
  const back = keepAside();
  noteDaily('futsal', { goals: 5 }, now);
  back();
  expect(daily(now).value).toBe(1);
});

test('a wrong list is refused', () => {
  const [first, ...rest] = dailyJson.goals;
  const bad = (g: object) =>
    dailySchema.safeParse({
      ...dailyJson,
      goals: [{ ...first, ...g }, ...rest],
    }).success;
  expect(bad({})).toBe(true);
  expect(bad({ game: 'chess' })).toBe(false);
  expect(bad({ metric: 'goals' })).toBe(false);
  expect(bad({ id: rest[0]!.id })).toBe(false);
  expect(bad({ target: 0 })).toBe(false);
});
