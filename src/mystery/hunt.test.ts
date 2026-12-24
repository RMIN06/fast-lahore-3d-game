import { expect, test } from 'vitest';
import { BOXES, CLUES, STORY } from './data';
import {
  badgeFor,
  begin,
  buzzEvery,
  codeOf,
  compassWay,
  dailyHunt,
  farness,
  fixedHunt,
  HINT_AFTER,
  hintsReady,
  lahoreDay,
  Lap,
  nextStep,
  takeHint,
  warmth,
} from './hunt';
import { countOf, positionOf } from './spots';

const hunt = (day: number) => dailyHunt(day, CLUES, BOXES, positionOf, countOf);

test('the Lahore day changes at midnight in Lahore', () => {
  const midnight = Date.UTC(2026, 11, 24, 19); // 00:00 on 25 December there
  expect(lahoreDay(midnight)).toBe(lahoreDay(midnight - 1) + 1);
  expect(lahoreDay(midnight + 86_399_999)).toBe(lahoreDay(midnight));
});

test('everybody gets the same hunt on a day', () => {
  expect(hunt(20_900)).toEqual(hunt(20_900));
  expect(hunt(20_900)).not.toEqual(hunt(20_901));
});

test('every hunt of the next 400 days is valid and places do not come back soon', () => {
  const start = lahoreDay(Date.now());
  const seen = new Map<string, number>(),
    asked = new Map<string, number>();
  for (let day = start; day < start + 400; day += 1) {
    const h = hunt(day);
    expect(h.steps).toHaveLength(4);
    expect(new Set(h.steps.map((s) => s.clue)).size).toBe(4);
    expect(codeOf(h)).toMatch(/^\d{4}$/);
    expect(BOXES.some((b) => b.id === h.box)).toBe(true);
    let way = 0;
    let from = positionOf(h.box);
    for (const s of [...h.steps].reverse()) {
      const clue = CLUES.find((c) => c.id === s.clue)!;
      expect(clue.riddles).toContain(s.riddle);
      const count = countOf(clue);
      if (count !== undefined) expect(s.digit).toBe(count);
      // The four before it, and at least two days of rest.
      expect(
        day - (seen.get(s.clue) ?? 0),
        `${s.clue} on ${day}`,
      ).toBeGreaterThan(2);
      expect(day - (asked.get(s.riddle) ?? 0), s.riddle).toBeGreaterThan(9);
      seen.set(s.clue, day);
      asked.set(s.riddle, day);
      way += farness(from, positionOf(s.clue));
      from = positionOf(s.clue);
    }
    // About ten to fifteen minutes with the riddles.
    expect(way, `way on ${day}`).toBeLessThan(900);
  }
  // Every place gets its turn.
  expect(seen.size).toBe(CLUES.length);
});

test('the story hunts use real places, and their counting clues are true', () => {
  for (const [kind, from] of [
    ['story', STORY.hunt],
    ['final', STORY.final],
  ] as const) {
    const h = fixedHunt(kind, from);
    expect(BOXES.some((b) => b.id === h.box)).toBe(true);
    for (const s of h.steps) {
      const clue = CLUES.find((c) => c.id === s.clue);
      expect(clue, s.clue).toBeDefined();
      const count = countOf(clue!);
      if (count !== undefined) expect(s.digit).toBe(count);
      expect(s.letter).toContain(String(s.digit));
    }
  }
});

test('counting clues have one digit', () => {
  for (const c of CLUES) {
    const n = countOf(c);
    if (n !== undefined) {
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThan(0);
      expect(n).toBeLessThan(10);
    }
  }
});

test('hints come one after the other when their time has come', () => {
  let p = begin('story');
  expect(takeHint(p)).toBe(p);
  p = takeHint({ ...p, seconds: HINT_AFTER[0] });
  expect([p.hints, p.used]).toEqual([1, 1]);
  expect(takeHint(p)).toBe(p);
  p = takeHint(takeHint({ ...p, seconds: HINT_AFTER[2] }));
  expect([p.hints, p.used]).toEqual([3, 3]);
  expect(nextStep(p)).toMatchObject({ step: 1, seconds: 0, hints: 0, used: 3 });
  expect(hintsReady(HINT_AFTER[1])).toBe(2);
  expect([0, 1, 3, 4].map(badgeFor)).toEqual([
    'gold',
    'silver',
    'silver',
    'bronze',
  ]);
});

test('nearer is warmer and buzzes faster; another floor is far', () => {
  const list = [50, 30, 20, 12, 6, 2].map(warmth);
  expect(list).toEqual([0, 1, 2, 3, 4, 5]);
  const every = [1, 2, 3, 4, 5].map((w) => buzzEvery(w)!);
  expect([...every].sort((a, b) => b - a)).toEqual(every);
  expect(buzzEvery(0)).toBeUndefined();
  expect(farness([0, 0, 0], [0, 3.6, 0])).toBeGreaterThan(10);
});

test('a lap counts once around in either direction, and not back and forth', () => {
  for (const way of [1, -1]) {
    const lap = new Lap();
    let share = 0;
    for (let i = 0; i <= 60; i += 1) {
      const a = (way * i * Math.PI) / 30;
      share = lap.move(Math.cos(a) * 3, Math.sin(a) * 3, 5);
    }
    expect(share).toBe(1);
  }
  const lap = new Lap();
  for (let i = 0; i < 200; i += 1) {
    const a = Math.sin(i / 5);
    expect(lap.move(Math.cos(a) * 3, Math.sin(a) * 3, 5)).toBeLessThan(0.5);
  }
  expect(lap.move(9, 0, 5)).toBe(0);
});

test('compass words', () => {
  expect(compassWay([0, 0, 0], [0, 0, -5])).toBe('north');
  expect(compassWay([0, 0, 0], [5, 0, 5])).toBe('south-east');
  expect(compassWay([0, 0, 0], [-5, 0, 0])).toBe('west');
});
