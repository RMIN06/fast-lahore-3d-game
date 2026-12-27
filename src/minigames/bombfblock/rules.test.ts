import { afterEach, describe, expect, test } from 'vitest';
import { Group } from 'three';
import campusJson from '../../../data/campus.json';
import { razed, raze } from '../../state/razed';
import { loadCampus } from '../../world/campus-loader';
import { blockOf, into, outOf } from './block';
import { bombData } from './data';
import {
  coverAt,
  cuesOf,
  kiteView,
  paceAt,
  REPLAY,
  shotsOf,
  viewAt,
} from './film';
import type { View } from './film';
import { COUGH, Guard, seen } from './guard';
import { bareContext } from '../board/testing';
import type { Vec3 } from '../types';
import { carSafe, mayRide, mostHeld, NEED, URDU } from './rules';
import type { Step } from './rules';
import { BIG, CORNERS, LATE, LONG } from './wreck/fall';
import { heightAt, STEEP } from './wreck/heap';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const block = blockOf(campus, bombData.block);
const view = (): View => ({ eye: [0, 0, 0], aim: [0, 0, 0], fov: 0 });

describe('Bomb F Block: always playable to the end', () => {
  test('without a single bomb enough boxes are hidden', () => {
    expect(mostHeld(0)).toBe(0);
    expect(bombData.hides.length + mostHeld(0)).toBeGreaterThanOrEqual(NEED);
  });
  test('more bombs than corners stay with the player', () => {
    expect(mostHeld(9)).toBe(NEED);
    expect(mostHeld(-1)).toBe(0);
    expect(bombData.corners).toHaveLength(NEED);
    expect(URDU).toHaveLength(10);
  });
});

describe('the guard', () => {
  const see = (x: number, z: number) => seen([0, 0, 0], 0, [x, 0, z], 12, 21);
  test('sees what is in his light and nothing behind him', () => {
    expect(see(0, -6)).toBeGreaterThan(0.4);
    expect(see(0, -3)).toBeGreaterThan(see(0, -10));
    expect(see(0, 6)).toBe(0);
    expect(see(6, -6)).toBe(0);
    expect(see(0, -13)).toBe(0);
  });
  test('notices somebody who bumps into him', () => {
    expect(see(0, 1)).toBe(1);
  });
  test('walks faster and sees farther than before, and gets easier after two catches', () => {
    const { easy, ...hard } = bombData.guard;
    expect(hard.pace).toBeGreaterThan(easy.pace);
    expect(hard.sees).toBeGreaterThan(easy.sees);
    // One can still run away from him, and walk behind him.
    expect(hard.pace).toBeLessThan(3);
  });
  test('looks back once when he suspects something, and coughs before', () => {
    // Never shot: the player is too far away.
    class Ray {}
    const square: Vec3[] = [
      [0, 0, 0],
      [0, 0, -20],
      [20, 0, -20],
      [20, 0, 0],
      [0, 0, 0],
    ];
    const guard = new Guard(
      { ...bareContext(), R: { Ray } as never },
      new Group(),
      square,
      bombData.guard,
    );
    const coughs: number[] = [],
      looks: number[] = [];
    let t = 0;
    guard.onCough = () => coughs.push(t);
    guard.suspect(1);
    let before = false;
    for (; t < 120; t += 1 / 30) {
      guard.update(1 / 30, [500, 0, 500]);
      if (guard.looksBack && !before) looks.push(t);
      before = guard.looksBack;
    }
    expect(coughs).toHaveLength(1);
    expect(looks).toHaveLength(1);
    // Not at the first corner but at the second, and time enough to hide.
    expect(coughs[0]).toBeGreaterThan(40 / bombData.guard.pace);
    expect(looks[0]! - coughs[0]!).toBeCloseTo(COUGH, 1);
    guard.dispose();
  });
});

describe('the film', () => {
  const line = outOf(block, 30, 0, -110);
  const shots = shotsOf(block, line, 0);
  test('shots follow one another and never last only a blink', () => {
    for (let i = 1; i < shots.length; i += 1) {
      const from = Math.max(-1, shots[i - 1]!.from);
      expect(shots[i]!.from - from).toBeGreaterThan(1.2);
    }
    expect(shots.at(-1)!.from).toBeLessThan(LONG);
  });
  test('one sees the big blast from the line', () => {
    const v = view();
    const before = viewAt(shots, BIG - 0.3, LONG, v);
    expect(viewAt(shots, BIG + 1, LONG, v)).toBe(before);
  });
  test('the camera never stands inside the block', () => {
    const [x0, x1, z0, z1] = block.plan.room,
      v = view();
    const outside = () => {
      const [x, y, z] = into(block, v.eye);
      return x < x0 - 3 || x > x1 + 3 || z < z0 - 3 || z > z1 + 3 || y > 22;
    };
    for (let t = -1; t < LONG; t += 0.1) {
      viewAt(shots, t, LONG, v);
      expect(outside(), `at ${t}`).toBe(true);
    }
    for (let s = 0; s <= 1; s += 0.05) {
      kiteView(block, s, v);
      expect(outside(), `kite ${s}`).toBe(true);
    }
  });
  test('the dust comes, stays a moment and goes', () => {
    expect(coverAt(BIG, 60)).toBe(0);
    expect(
      Math.max(...Array.from({ length: 120 }, (_, i) => coverAt(i / 6, 60))),
    ).toBeGreaterThan(0.3);
    expect(coverAt(BIG + 25, 60)).toBeLessThan(0.02);
  });
  test('every blast has its bang at its moment, in order', () => {
    const cues = cuesOf(block, [], [0, 0, 0]);
    for (const t of CORNERS)
      expect(cues.some((c) => c.t === t && c.name === 'fx-bomb-crack')).toBe(
        true,
      );
    expect(cues.some((c) => c.t === BIG && c.name === 'fx-bomb-boom')).toBe(
      true,
    );
    for (let i = 1; i < cues.length; i += 1)
      expect(cues[i]!.t).toBeGreaterThanOrEqual(cues[i - 1]!.t);
  });
  test('never more than three flashes in a second', () => {
    const all = [...CORNERS, BIG];
    for (const t of all)
      expect(all.filter((o) => o >= t && o < t + 1).length).toBeLessThanOrEqual(
        3,
      );
    expect(LATE).toBeGreaterThan(BIG + 3);
  });
  test('the slow look from the air ends by itself', () => {
    let t = REPLAY.from,
      s = 0;
    while (t < REPLAY.to && s < 60) {
      t += paceAt(t) / 30;
      s += 1 / 30;
    }
    expect(s).toBeLessThan(25);
  });
});

test('heights of the ruins are read between the points of the net', () => {
  const heap = {
    x: 0,
    z: 0,
    step: 1,
    nx: 3,
    nz: 2,
    high: new Float32Array([0, 1, 2, 0, 1, 2]),
    raw: new Float32Array(6),
  };
  expect(heightAt(heap, 0.5, 0.5)).toBeCloseTo(0.5);
  expect(heightAt(heap, 9, 9)).toBe(0);
  expect(STEEP).toBeLessThan(0.84); // 40 degrees: the player climbs up to that
});

describe('a block that is gone', () => {
  let back = () => {};
  afterEach(() => back());
  test('takes its plants along and comes back', () => {
    back = raze('F', [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]);
    expect(razed.has('F')).toBe(true);
    expect(razed.plant(5, 6, 5)).toBe(true);
    expect(razed.plant(5, 0, 5)).toBe(false);
    expect(razed.plant(50, 6, 5)).toBe(false);
    back();
    expect(razed.count).toBe(0);
    expect(razed.plant(5, 6, 5)).toBe(false);
  });
});

describe('cars', () => {
  test('are open on the search and on the way to the line only, and never in a film', () => {
    const all: Step[] = [
      'find',
      'plant',
      'dark',
      'out',
      'button',
      'count',
      'show',
      'again',
      'ruins',
    ];
    expect(all.filter((s) => mayRide(s, false))).toEqual(['find', 'out']);
    expect(all.some((s) => mayRide(s, true))).toBe(false);
  });
  test('stand behind the tape, among the people or far away before the blast', () => {
    // Yaw 0 looks along -z: the block is 40 m ahead of the line.
    const safe = (x: number, z: number) =>
      carSafe(x, z, [0, 0, 0], 0, [0, 0, -40]);
    expect(safe(0, 6)).toBe(true);
    expect(safe(20, 5)).toBe(true);
    expect(safe(3, -7)).toBe(true);
    expect(safe(0, -15)).toBe(false);
    expect(safe(20, -10)).toBe(false);
    expect(safe(0, -120)).toBe(true);
  });
});
