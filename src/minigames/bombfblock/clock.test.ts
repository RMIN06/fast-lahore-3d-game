import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { Group } from 'three';
import { importNavMesh, init } from 'recast-navigation';
import type { NavMeshQuery } from 'recast-navigation';
import campusJson from '../../../data/campus.json';
import { loadCampus } from '../../world/campus-loader';
import { createNpcSim } from '../../world/npc-world';
import { bareContext } from '../board/testing';
import type { Vec3 } from '../types';
import { walk, wayLength } from '../world/routes';
import {
  findTime,
  Fuse,
  keener,
  plantTime,
  TIGHTER,
  tour,
  WARN,
} from './clock';
import { bombData } from './data';
import { placesOf } from './places';
import type { Places } from './places';
import { NEED } from './rules';
import { pick } from './search';
import { mayAppear, RUNS, Seeker } from './seeker';

let query: NavMeshQuery, p: Places;
beforeAll(async () => {
  await init();
  const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
  const bytes = readFileSync(
    new URL('../../../public/navmesh/campus.bin', import.meta.url),
  );
  query = createNpcSim(
    importNavMesh(new Uint8Array(bytes)).navMesh,
    campus,
  ).query;
  p = placesOf(campus, query);
});
const long = (a: Vec3, b: Vec3) => wayLength(walk(query, a, b) ?? []);

describe('the clock', () => {
  test('gives enough for every choice of boxes, also in the shortest evening', () => {
    let n = 7;
    const random = () => (n = (n * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 60; i += 1) {
      const metres = tour(
        p.start,
        pick(p.hides, NEED, random).map((h) => h.stand),
        long,
      );
      const last = TIGHTER.length - 1;
      // Running (7 m/s) and ten seconds of searching for each box.
      expect(findTime(metres, NEED, last)).toBeGreaterThan(metres / 7 + 40);
      // But one cannot stroll (3 m/s) and wait for every hint (30 s).
      expect(findTime(metres, NEED, 0)).toBeLessThan(metres / 3 + 120);
    }
  });
  test('gets shorter with every evening and never longer', () => {
    for (let r = 1; r < 9; r += 1) {
      expect(findTime(400, 4, r)).toBeLessThanOrEqual(findTime(400, 4, r - 1));
      expect(plantTime(60, 200, 4, r)).toBeLessThanOrEqual(
        plantTime(60, 200, 4, r - 1),
      );
      expect(keener(bombData.guard, r).pace).toBeLessThan(3);
    }
    expect(findTime(400, 4, 1)).toBeLessThan(findTime(400, 4, 0));
  });
  test('warns once, and runs out', () => {
    const f = new Fuse(WARN + 1);
    let warned = 0;
    for (let i = 0; i < 30 * (WARN + 2); i += 1)
      if (f.update(1 / 30)) warned += 1;
    expect([warned, f.out]).toEqual([1, true]);
  });
  test('follows the one who leads', () => {
    const f = new Fuse(100);
    f.follow(99.7);
    expect(f.left).toBe(100);
    f.follow(80);
    expect(f.left).toBe(80);
  });
});

describe('the guard who looks for the boxes', () => {
  class Ray {
    origin = { x: 0, y: 0, z: 0 };
    dir = { x: 0, y: 0, z: 1 };
  }
  const make = (wall: boolean) => {
    const area = p.hides[0]!.area;
    const world = { castRay: () => (wall ? { timeOfImpact: 1 } : null) };
    const ctx = {
      ...bareContext(),
      R: { Ray } as never,
      world: world as never,
      player: { collider: undefined } as never,
    };
    return {
      area,
      him: new Seeker(ctx, new Group(), query, area, bombData.guard),
    };
  };
  const off = (a: readonly number[], b: readonly number[]) =>
    Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);

  test('goes about near the box, and does not stand still for ever', () => {
    const { him, area } = make(false);
    let far = 0,
      gone = 0,
      before = him.at;
    for (let i = 0; i < 30 * 60; i += 1) {
      him.seek(area, [900, 0, 900]);
      him.update(1 / 30, [900, 0, 900]);
      far = Math.max(far, off(him.at, area));
      gone += off(him.at, before);
      before = him.at;
    }
    expect(far).toBeLessThan(22);
    expect(gone).toBeGreaterThan(20);
    him.dispose();
  });
  test('runs after whoever stands in his light, slower than one runs, and gives up behind a wall', () => {
    const { him, area } = make(false);
    let ran = 0,
      lost = 0;
    him.onRun = () => (ran += 1);
    him.onLost = () => (lost += 1);
    for (let i = 0; i < 300 && !him.runs; i += 1)
      him.update(1 / 30, [him.at[0] + 0.5, him.at[1], him.at[2]]);
    expect([him.runs, ran]).toEqual([true, 1]);
    expect(RUNS).toBeLessThan(7);
    // Far away round the corner.
    const hidden = make(true);
    hidden.him.chase();
    hidden.him.onLost = () => (lost += 1);
    for (let i = 0; i < 30 * 4; i += 1) hidden.him.update(1 / 30, p.start);
    expect([hidden.him.runs, lost]).toEqual([false, 1]);
    expect(area).toBeDefined();
    him.dispose();
    hidden.him.dispose();
  });
  test('is never put down before the eyes of the player', () => {
    expect(mayAppear([0, 0, 0], [100, 0, 0], [50, 0, 60])).toBe(true);
    expect(mayAppear([0, 0, 0], [100, 0, 0], [80, 0, 0])).toBe(false);
    expect(mayAppear([0, 0, 0], [100, 0, 0], [10, 0, 0])).toBe(false);
    expect(mayAppear([0, 0, 0], [20, 0, 0], [90, 0, 90])).toBe(false);
  });
});
