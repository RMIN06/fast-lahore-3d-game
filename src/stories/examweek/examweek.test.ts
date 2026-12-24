import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { heldTime } from '../../state/clock-store';
import { readKept, writeKept } from '../../systems/keep';
import { fixturesAt, spotOf } from '../kit/places';
import { badTexts, playThrough } from '../kit/testing';
import type { Answer } from '../kit/testing';
import { examData } from './data';
import {
  average,
  crossedOut,
  ending,
  live,
  newWeek,
  paperAfter,
  sit,
  weekSchema,
} from './rules';
import type { EndingId } from './rules';
import { KEEP, start } from './story';

const data = examData();

/** A week of a player who knows about half of the answers. */
function run(choices: readonly number[]) {
  const w = newWeek();
  data.slots.forEach((slot, i) => {
    const o = slot.options[choices[i]!]!;
    live(w, o.id, o.do);
    w.step = i + 1;
    if (paperAfter(i) >= 0)
      sit(
        w,
        Math.min(5, 2.6 + crossedOut(w) * 0.25 + (w.energy > 47 ? 0.5 : 0)),
      );
  });
  return w;
}
const ways = Array.from({ length: 4 ** 7 }, (_, n) =>
  Array.from({ length: 7 }, (_, i) => Math.floor(n / 4 ** i) % 4),
);

describe('the balance of exam week', () => {
  const ends = ways.map((c) => ({ c, end: ending(run(c)) }));
  const share = (id: EndingId) =>
    ends.filter((e) => e.end === id).length / ends.length;

  test('the best ending is rare but there are many ways to it', () => {
    expect(share('balance')).toBeGreaterThan(0.02);
    expect(share('balance')).toBeLessThan(0.15);
    for (const id of ['topper', 'friends', 'asleep', 'steady'] as const)
      expect(share(id), id).toBeGreaterThan(0.03);
  });

  test('no single choice decides: every one of them can lead to the best ending, and none nearly always', () => {
    const best = ends.filter((e) => e.end === 'balance');
    data.slots.forEach((slot, i) =>
      slot.options.forEach((o, k) => {
        const part = best.filter((e) => e.c[i] === k).length / best.length;
        expect(part, `${slot.when}: ${o.id}`).toBeGreaterThan(0.04);
        expect(part, `${slot.when}: ${o.id}`).toBeLessThan(0.55);
      }),
    );
  });

  test('doing the same thing all week never gives the best ending', () => {
    // Rows of one habit; the night offers other things than the day.
    const habits = {
      'only books': [
        [0, 0, 1, 0, 0, 1, 0],
        [0, 0, 2, 0, 0, 2, 0],
      ],
      'only the group': [
        [1, 1, 1, 1, 1, 1, 1],
        [1, 1, 2, 1, 1, 2, 1],
      ],
      'only chai': [
        [2, 2, 3, 2, 2, 3, 2],
        [2, 2, 0, 2, 2, 0, 2],
      ],
      'only rest': [
        [3, 3, 0, 3, 3, 0, 3],
        [3, 3, 3, 3, 3, 3, 3],
      ],
    };
    for (const [name, rows] of Object.entries(habits))
      for (const row of rows)
        expect(ending(run(row)), name).not.toBe('balance');
  });

  test('a paper with nothing learned and nothing right is written again', () => {
    const w = newWeek();
    w.energy = 5;
    w.calm = 5;
    w.know = 0;
    for (let i = 0; i < 3; i += 1) sit(w, 0);
    expect(ending(w)).toBe('again');
    expect(average(w)).toBeLessThan(45);
  });
});

describe('the story of exam week', () => {
  // The browser's storage, for a while.
  const kept = new Map<string, string>();
  beforeEach(() => {
    kept.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  test('every place is on the campus, and every friend exists', () => {
    const people = data.people.map((p) => p.id);
    for (const o of data.slots.flatMap((s) => s.options)) {
      expect(() => spotOf(o.place), o.place.label).not.toThrow();
      expect(people).toContain(o.with);
    }
    expect(fixturesAt(data.exam.place).length).toBeGreaterThan(6);
    expect(fixturesAt(data.results.place).length).toBeGreaterThan(5);
  });

  const right: Answer = (_s, text, options) => {
    const q = data.subjects
      .flatMap((s) => s.questions)
      .find((x) => x.text === text);
    if (q) return q.answer;
    return text.length % options.length;
  };

  test('plays to its end, says nothing unfinished and leaves nothing behind', () => {
    const played = playThrough(start, 'new', right, 'exam');
    expect(played.score.average).toBeGreaterThan(50);
    expect(badTexts(played.texts)).toEqual([]);
    expect(played.left).toEqual({ bodies: 0, objects: 0 });
    expect(heldTime.current).toBeUndefined();
    // The next "go on" is a new week.
    expect(readKept(KEEP, weekSchema, newWeek()).chosen).toEqual([]);
  });

  test('goes on where the player stopped', () => {
    const w = newWeek();
    for (const i of [0, 1, 2, 3, 4, 5]) {
      const o = data.slots[i]!.options[1]!;
      live(w, o.id, o.do);
      if (paperAfter(i) >= 0) sit(w, 3);
      w.step = i + 1;
    }
    writeKept(KEEP, w);
    const played = playThrough(start, 'go', right, 'later');
    expect(played.texts.join()).toContain(data.slots[6]!.text);
    expect(played.texts.join()).not.toContain(data.slots[5]!.text);
  });
});
