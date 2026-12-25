import { expect, test } from 'vitest';
import { BOXES, CLUES, STORY } from './data';
import {
  AT_IT,
  badgeFor,
  beatsFor,
  begin,
  betterBadge,
  CLEARER_EVERY,
  clearness,
  compassWay,
  dailyHunt,
  farness,
  fixedHunt,
  HEART_FROM,
  HELP_COSTS,
  isTold,
  lahoreDay,
  nearness,
  nextHelp,
  nextStep,
  PHOTO_POINTS,
  PIECES,
  pointsFor,
  SHARP,
  takeHelp,
  TICK_FROM,
  tickEvery,
  TOLD_AFTER,
} from './hunt';
import { positionOf } from './spots';

const hunt = (day: number) => dailyHunt(day, CLUES, BOXES, positionOf);

test('the Lahore day changes at midnight in Lahore', () => {
  const midnight = Date.UTC(2026, 11, 24, 19); // 00:00 on 25 December there
  expect(lahoreDay(midnight)).toBe(lahoreDay(midnight - 1) + 1);
  expect(lahoreDay(midnight + 86_399_999)).toBe(lahoreDay(midnight));
});

test('everybody gets the same photo on a day', () => {
  expect(hunt(20_900)).toEqual(hunt(20_900));
  expect(hunt(20_900)).not.toEqual(hunt(20_901));
});

test('every photo of the next 400 days is valid and places do not come back soon', () => {
  const start = lahoreDay(Date.now());
  const seen = new Map<string, number>();
  for (let day = start; day < start + 400; day += 1) {
    const h = hunt(day);
    expect(h.steps).toHaveLength(PIECES);
    expect(new Set(h.steps.map((s) => s.clue)).size).toBe(PIECES);
    expect(BOXES.some((b) => b.id === h.box)).toBe(true);
    let way = 0;
    let from = positionOf(h.box);
    for (const s of [...h.steps].reverse()) {
      expect(s.digit).toBeGreaterThanOrEqual(0);
      expect(s.digit).toBeLessThan(10);
      expect(Number.isInteger(s.digit)).toBe(true);
      // The four before it, and at least two days of rest.
      expect(
        day - (seen.get(s.clue) ?? 0),
        `${s.clue} on ${day}`,
      ).toBeGreaterThan(2);
      seen.set(s.clue, day);
      way += farness(from, positionOf(s.clue));
      from = positionOf(s.clue);
    }
    // About ten to fifteen minutes with the searching.
    expect(way, `way on ${day}`).toBeLessThan(900);
  }
  // Every place gets its turn.
  expect(seen.size).toBe(CLUES.length);
});

test('the photos of the story use real places', () => {
  for (const [kind, from] of [
    ['story', STORY.hunt],
    ['final', STORY.final],
  ] as const) {
    const h = fixedHunt(kind, from);
    expect(BOXES.some((b) => b.id === h.box)).toBe(true);
    for (const s of h.steps) {
      expect(
        CLUES.some((c) => c.id === s.clue),
        s.clue,
      ).toBe(true);
      expect(s.letter!.length).toBeGreaterThan(10);
    }
  }
});

test('the picture gets clear by itself, and in the end the place is told', () => {
  const p = begin('story');
  const levels = [0, 1, 2, 3, 9].map((n) =>
    clearness({ ...p, seconds: n * CLEARER_EVERY }),
  );
  expect(levels).toEqual([0, 1, 2, SHARP, SHARP]);
  // Nobody can get stuck: waiting alone is enough, and costs nothing.
  expect(isTold({ ...p, seconds: TOLD_AFTER - 1 })).toBe(false);
  expect(isTold({ ...p, seconds: TOLD_AFTER })).toBe(true);
  expect(takeHelp({ ...p, seconds: TOLD_AFTER }).used).toBe(0);
});

test('H helps at once, costs points and never more than that', () => {
  let p = begin('story');
  expect(nextHelp(p)).toBe('clear');
  p = takeHelp(p);
  expect([clearness(p), isTold(p), p.used]).toEqual([SHARP, false, 1]);
  expect(nextHelp(p)).toBe('tell');
  p = takeHelp(p);
  expect([isTold(p), p.used]).toEqual([true, 2]);
  expect(nextHelp(p)).toBeUndefined();
  expect(takeHelp(p)).toBe(p);
  expect(nextStep(p)).toMatchObject({ step: 1, seconds: 0, hints: 0, used: 2 });
  // A picture that is clear already is not sold again.
  expect(nextHelp({ ...begin('story'), seconds: SHARP * CLEARER_EVERY })).toBe(
    'tell',
  );
  expect(pointsFor(0)).toBe(PHOTO_POINTS);
  expect(pointsFor(2)).toBe(PHOTO_POINTS - 2 * HELP_COSTS);
  expect(pointsFor(99)).toBeGreaterThan(0);
});

test('badges, and a better one is never taken away', () => {
  expect([0, 1, 3, 4].map(badgeFor)).toEqual([
    'gold',
    'silver',
    'silver',
    'bronze',
  ]);
  expect(betterBadge('silver', 'gold')).toBe('gold');
  expect(betterBadge('gold', 'bronze')).toBe('gold');
  expect(betterBadge('bronze')).toBe('bronze');
});

test('nearer means a faster heart and faster ticks; another floor is far', () => {
  expect(nearness(HEART_FROM)).toBe(0);
  expect(beatsFor(nearness(HEART_FROM + 5))).toBe(0);
  expect(nearness(AT_IT)).toBe(1);
  const beats = [30, 20, 10, 3].map((m) => beatsFor(nearness(m)));
  expect([...beats].sort((a, b) => a - b)).toEqual(beats);
  expect(beats.at(-1)).toBeLessThan(140);
  expect(tickEvery(TICK_FROM + 0.1)).toBeUndefined();
  const ticks = [12, 8, 4, 1].map((m) => tickEvery(m)!);
  expect([...ticks].sort((a, b) => b - a)).toEqual(ticks);
  expect(Math.min(...ticks)).toBeGreaterThan(0.1);
  expect(farness([0, 0, 0], [0, 3.6, 0])).toBeGreaterThan(10);
});

test('compass words', () => {
  expect(compassWay([0, 0, 0], [0, 0, -5])).toBe('north');
  expect(compassWay([0, 0, 0], [5, 0, 5])).toBe('south-east');
  expect(compassWay([0, 0, 0], [-5, 0, 0])).toBe('west');
});
