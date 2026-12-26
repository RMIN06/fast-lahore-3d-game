import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, test } from 'vitest';
import { takeApart } from './cut';
import type { Pieces, Plan } from './cut';
import { makeClouds, puffAt } from './clouds';
import { BIG, CORNERS, fall, FPS } from './fall';
import type { Film } from './fall';
import { heapOf, netOf, STEEP } from './heap';
import type { Heap } from './heap';

// A small house instead of the whole block: floors and columns, nobody's address.
const plan: Plan = {
  room: [0, 24, -18, 0],
  levels: [1.2, 4.8, 8.4],
  voids: [],
};
let pieces: Pieces, film: Film, heap: Heap;
beforeAll(async () => {
  await RAPIER.init();
  pieces = takeApart([], plan);
  const steps = fall(RAPIER, pieces, plan);
  let s = steps.next();
  while (!s.done) s = steps.next();
  film = s.value;
  heap = heapOf(pieces, film, plan);
}, 60_000);
const y = (frame: number, l: number) =>
  film.track[(frame * film.count + l) * 7 + 1]! / 100;

describe('a house falls', () => {
  test('before the first blast nothing moves', () => {
    expect(pieces.leaves.length).toBeGreaterThan(20);
    expect(Math.min(...film.loose)).toBeGreaterThanOrEqual(CORNERS[0]);
  });
  test('it comes down, and most of it only with the big blast', () => {
    const mean = (frame: number) => {
      let sum = 0;
      for (let l = 1; l < film.count; l += 1) sum += y(frame, l);
      return sum / (film.count - 1);
    };
    const whole = mean(0),
      before = mean(Math.floor((BIG - 0.1) * FPS)),
      after = mean(film.frames - 1);
    expect(before).toBeGreaterThan(whole * 0.8);
    expect(after).toBeLessThan(whole * 0.6);
  });
  test('nothing flies into the sky, far away or through the ground', () => {
    for (let f = 0; f < film.frames; f += 5)
      for (let l = 1; l < film.count; l += 1) {
        const o = (f * film.count + l) * 7;
        expect(y(f, l)).toBeLessThan(12);
        expect(y(f, l)).toBeGreaterThan(-0.6);
        expect(film.track[o]! / 100).toBeGreaterThan(-32);
        expect(film.track[o]! / 100).toBeLessThan(56);
      }
  });
  test('the ruins can be climbed everywhere', () => {
    const { nx, nz, high, step } = heap;
    let most = 0;
    for (let k = 0; k < nz; k += 1)
      for (let i = 1; i < nx; i += 1)
        most = Math.max(
          most,
          Math.abs(high[k * nx + i]! - high[k * nx + i - 1]!) / step,
        );
    expect(most).toBeLessThanOrEqual(STEEP + 1e-3);
    expect(Math.max(...high)).toBeGreaterThan(plan.levels[0]!);
    const net = netOf(heap, (a, b, c) => [a, b, c]);
    expect(net.index.length).toBeGreaterThan(300);
    expect(net.points.every(Number.isFinite)).toBe(true);
  });
});

test('dust has a number at every moment and is gone in the end', () => {
  const clouds = makeClouds(plan, film.hits),
    out = new Float32Array(10);
  expect(clouds.length).toBeGreaterThan(50);
  for (const p of clouds) {
    for (const t of [
      p.begin,
      p.begin + p.life * 0.4,
      p.begin + p.life * 0.99,
    ]) {
      expect(puffAt(p, t, out, 0)).toBe(true);
      expect(out.every(Number.isFinite)).toBe(true);
      expect(out[3]).toBeGreaterThan(0);
    }
    expect(p.begin).toBeGreaterThanOrEqual(CORNERS[0]);
    expect(puffAt(p, 120, out, 0)).toBe(false);
  }
});
