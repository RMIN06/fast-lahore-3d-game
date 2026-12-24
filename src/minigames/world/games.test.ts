import { describe, expect, test } from 'vitest';
import { rng } from '../../systems/npc';
import type { Vec3 } from '../types';
import { castOf, FRIEND, OTHERS, roundPoints, ROUNDS } from './fog/rules';
import * as fog from './fog/rules';
import { newPuzzle, PUZZLES } from './night/puzzles';
import * as night from './night/puzzles';
import {
  chooseSpots,
  HINT_COST,
  newRound,
  photoScore,
  pictureLens,
  screenLens,
  shoot,
  totalOf,
  turnBetween,
  warmth,
} from './photo/rules';
import * as photo from './photo/rules';
import {
  deltaText,
  EVERY_S,
  gatesOf,
  paceRun,
  Recorder,
  runnerAt,
  runSchema,
} from './race/rules';
import * as race from './race/rules';

describe('photo hunt', () => {
  const right = { distance: 0, turn: 0, zoom: 1 };
  test('the right place, direction and zoom give all points', () => {
    expect(photoScore(right)).toBe(100);
    expect(photoScore({ ...right, distance: 0.6 })).toBe(100);
    expect(photoScore({ ...right, zoom: 2 })).toBeLessThan(90);
    expect(photoScore({ ...right, turn: 0.3 })).toBeLessThan(85);
    // The best direction is worth nothing far away.
    expect(photoScore({ ...right, distance: 12 })).toBe(0);
  });
  test('closer is never worse', () => {
    let last = 101;
    for (let d = 0; d < 12; d += 0.25) {
      const s = photoScore({ ...right, distance: d });
      expect(s).toBeLessThanOrEqual(last);
      last = s;
    }
  });
  test('three tries, the best counts; a hint costs', () => {
    const r = newRound();
    expect(shoot(r, 40)).toBe(false);
    expect(shoot(r, 60)).toBe(false);
    expect(shoot(r, 20)).toBe(true);
    expect(r.scores).toEqual([60]);
    expect(shoot(r, 95)).toBe(true);
    r.hint = true;
    expect(shoot(r, 95)).toBe(true);
    expect(totalOf(r)).toBe(60 + 95 + 95 - HINT_COST);
    expect(photo.starsOf(430)).toBe(3);
  });
  test('the frame shows what the picture shows', () => {
    expect(screenLens(1)).toBeCloseTo(75);
    expect(pictureLens(1)).toBeLessThan(75);
    expect(pictureLens(3)).toBeLessThan(pictureLens(1.5));
  });
  test('angles and warmth', () => {
    expect(turnBetween(0, 0, 0, 0)).toBeCloseTo(0);
    expect(turnBetween(0.1, 0, -Math.PI * 2 + 0.3, 0)).toBeCloseTo(0.2);
    expect(turnBetween(0, 0.2, 0, -0.1)).toBeCloseTo(0.3);
    expect(warmth(0.5).text).toBe('Here!');
    expect(warmth(100).text).toBe('Cold');
    expect(warmth(10).value).toBeGreaterThan(warmth(40).value);
  });
  test('five different pictures, the nearest first', () => {
    const all = Array.from({ length: 12 }, (_, i) => ({ at: [i * 10, 0, 0] }));
    const five = chooseSpots(all, [0, 0, 0], rng(4));
    expect(new Set(five).size).toBe(5);
    expect(five[0]!.at[0]).toBe(Math.min(...five.map((s) => s.at[0]!)));
  });
});

describe('lost in the fog', () => {
  test('rounds get harder, the copycat comes last', () => {
    for (let i = 1; i < 3; i += 1) {
      expect(ROUNDS[i]!.others).toBeGreaterThan(ROUNDS[i - 1]!.others);
      expect(ROUNDS[i]!.sight).toBeLessThan(ROUNDS[i - 1]!.sight);
      // Never visible from the start.
      expect(ROUNDS[i]!.near).toBeGreaterThan(ROUNDS[i]!.sight);
    }
    expect(castOf(ROUNDS[2]!).some((v) => v.clap)).toBe(true);
    expect(castOf(ROUNDS[0]!)).toHaveLength(1);
    // Nobody else sounds exactly like the friend.
    for (const o of OTHERS) {
      expect(o.call).not.toBe(FRIEND.call);
      expect(o.clap).not.toBe(FRIEND.clap);
    }
  });
  test('points and stars', () => {
    expect(roundPoints(0, 100)).toBe(100);
    expect(roundPoints(99.9, 100)).toBe(40);
    expect(roundPoints(100, 100)).toBe(0);
    expect(fog.starsOf(230, 3)).toBe(3);
    expect(fog.starsOf(0, 0)).toBe(0);
  });
});

describe('ghost race', () => {
  const way: Vec3[] = [
    [0, 0, 0],
    [100, 0, 0],
    [100, 0, 60],
  ];
  test('checkpoints lie evenly and end at the finish', () => {
    const g = gatesOf(way);
    expect(g).toHaveLength(5);
    expect(g[0]!.at).toEqual([32, 0, 0]);
    expect(g.at(-1)!.at).toEqual([100, 0, 60]);
  });
  test('a run is noted and shown again where it was', () => {
    const r = new Recorder();
    for (let t = 0; t < 10; t += 1 / 37) r.note(t, [t * 4, 0.5, 2]);
    const out = { at: [0, 0, 0] as Vec3, speed: 0, yaw: 0 };
    expect(runnerAt(r.track, 5, out)).toBe(true);
    expect(out.at[0]).toBeCloseTo(20, 0);
    expect(out.at[1]).toBe(0.5);
    expect(out.speed).toBeCloseTo(4, 0);
    expect(out.yaw).toBeCloseTo(-Math.PI / 2);
    // After the end it stands still.
    runnerAt(r.track, 60, out);
    expect(out.speed).toBe(0);
    expect(out.at[0]).toBeGreaterThan(39);
    expect(runnerAt([], 1, out)).toBe(false);
  });
  test('slow frames leave no holes', () => {
    const r = new Recorder();
    r.note(0, [0, 0, 0]);
    r.note(1, [4, 0, 0]);
    expect(r.track.length / 3).toBe(Math.floor(1 / EVERY_S) + 1);
  });
  test('the first rival jogs the whole way and can be kept', () => {
    const run = paceRun(way);
    expect(runSchema.parse(run)).toEqual(run);
    expect(run.splits).toHaveLength(5);
    expect(run.splits.at(-1)).toBeCloseTo(run.time);
    expect(race.sameWay(run, 160.4)).toBe(true);
    expect(race.sameWay(run, 170)).toBe(false);
  });
  test('texts and stars', () => {
    expect(deltaText(-1.24)).toBe('−1.2');
    expect(deltaText(0.4)).toBe('+0.4');
    expect(race.starsOf(100 / 4.8, 100)).toBe(3);
    expect(race.starsOf(60, 100)).toBe(1);
  });
});

describe('campus after dark', () => {
  test.each(PUZZLES)('%s can be solved, for any numbers', (id) => {
    for (let seed = 1; seed < 60; seed += 1) {
      const p = newPuzzle(id, rng(seed));
      let end: unknown;
      for (let t = 0; t < 90 && end !== 'done'; t += 1 / 60) {
        p.update(1 / 60);
        const keys = p.solution();
        if (!keys.length) continue;
        end = id === 'needle' ? p.press() : p.choose(keys[0]!);
        expect(end, `seed ${seed}`).not.toBe('bad');
      }
      expect(end, `seed ${seed}`).toBe('done');
      expect(p.view().title.length).toBeGreaterThan(5);
    }
  });
  test('mistakes are told, and never block', () => {
    const loads = newPuzzle('loads', rng(1));
    expect(loads.choose(loads.solution()[3]!)).toBe('bad');
    expect(loads.choose(loads.solution()[0]!)).toBe('good');
    expect(loads.choose(9)).toBeUndefined();
    const fuses = newPuzzle('fuses', rng(2));
    const right = fuses.solution()[0]!;
    expect(fuses.choose((right + 1) % 5)).toBe('bad');
    expect(fuses.choose(right)).toBe('good');
    const memory = newPuzzle('memory', rng(3));
    expect(memory.choose(0)).toBeUndefined(); // still showing
    expect(night.starsOf(200, 0)).toBe(3);
    expect(night.starsOf(9999, 50)).toBe(1);
  });
});
