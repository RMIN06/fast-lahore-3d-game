import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, test } from 'vitest';
import {
  DEFAULT_PLAYER,
  PlayerController,
} from '../../../systems/player-controller';
import { cupPlace, openRuins } from '../ruins';
import { takeApart } from './cut';
import type { Pieces, Plan } from './cut';
import { makeClouds, puffAt } from './clouds';
import { BIG, CORNERS, fall, FPS } from './fall';
import type { Film } from './fall';
import { heapOf, heightAt, netOf, STEEP } from './heap';
import type { Heap } from './heap';
import type { Block } from './show';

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
    // Not one triangle is steeper than what a player climbs.
    const { maxSlopeDeg } = DEFAULT_PLAYER;
    let slope = 0;
    const p = (n: number) => [...net.points.subarray(n * 3, n * 3 + 3)];
    for (let t = 0; t < net.index.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((n) => p(net.index[t + n]!)) as [
        number[],
        number[],
        number[],
      ];
      const u = b.map((v, n) => v - a[n]!),
        v = c.map((w, n) => w - a[n]!);
      const x = u[1]! * v[2]! - u[2]! * v[1]!,
        y = u[2]! * v[0]! - u[0]! * v[2]!,
        z = u[0]! * v[1]! - u[1]! * v[0]!;
      slope = Math.max(slope, Math.atan2(Math.hypot(x, z), Math.abs(y)));
    }
    expect((slope * 180) / Math.PI).toBeLessThan(maxSlopeDeg - 2);
  });
  test('from sixteen sides one walks and runs to the cup, whatever stood there', () => {
    const block: Block = {
      id: 'test',
      footprint: [],
      frame: { origin: [5, -3], u: [0.8, 0.6], v: [-0.6, 0.8] },
      plan,
    };
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0),
    );
    // What a campus has: the floor of the house, walls, rails, trunks, tables.
    const old = [
      RAPIER.ColliderDesc.cuboid(12, 0.6, 9).setTranslation(12, 0.6, -9),
      RAPIER.ColliderDesc.cuboid(12, 4, 0.1).setTranslation(12, 5, -18),
      RAPIER.ColliderDesc.cuboid(0.05, 0.5, 9).setTranslation(-0.6, 0.5, -9),
      RAPIER.ColliderDesc.cuboid(9, 0.5, 0.05).setTranslation(12, 0.5, 0.8),
      RAPIER.ColliderDesc.cylinder(2, 0.2).setTranslation(12, 2, -19),
      RAPIER.ColliderDesc.cuboid(0.7, 0.7, 0.02).setTranslation(16, 3, -9),
    ].map((d) => {
      const { x, y, z } = d.translation;
      d.setTranslation(5 + x * 0.8 - z * 0.6, y, -3 + x * 0.6 + z * 0.8);
      // The frame of the house is turned.
      const half = Math.atan2(-0.6, 0.8) / 2;
      return world.createCollider(
        d.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }),
      );
    });
    const player = new PlayerController(RAPIER, world, [0, 0, 60]);
    const close = openRuins(RAPIER, world, block, heap, player.collider);
    const [cx, cy, cz] = cupPlace(block, heap);
    expect(cy).toBeGreaterThan(0);
    for (const sprint of [false, true])
      for (let side = 0; side < 16; side += 1) {
        const a = (side / 16) * 2 * Math.PI,
          name = `side ${side}, ${sprint ? 'running' : 'walking'}`;
        player.teleport([cx + Math.cos(a) * 34, 0.05, cz + Math.sin(a) * 34]);
        let feet = player.feet(),
          left = 34;
        for (let n = 0; n < 60 * 34 && left > 0.8; n += 1) {
          player.step(1 / 60, {
            forward: 1,
            right: 0,
            sprint,
            jump: false,
            yaw: Math.atan2(feet[0] - cx, feet[2] - cz),
          });
          const now = player.feet();
          // No step on the way: a frame lifts one no more than the slope does.
          expect(Math.abs(now[1] - feet[1]), name).toBeLessThan(0.2);
          feet = now;
          left = Math.hypot(feet[0] - cx, feet[2] - cz);
        }
        expect(left, name).toBeLessThan(0.8);
      }
    close();
    expect(old.every((c) => c.isEnabled())).toBe(true);
    world.free();
  }, 60_000);
  test('a ramp leads up to the lowest floor, and it lies on no step', () => {
    const [x0, , z0, z1] = plan.room;
    for (let out = 0; out < 5; out += 0.5)
      expect(
        Math.abs(
          heightAt(heap, x0 - out, (z0 + z1) / 2) -
            heightAt(heap, x0 - out - 0.2, (z0 + z1) / 2),
        ),
      ).toBeLessThan(0.2);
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
