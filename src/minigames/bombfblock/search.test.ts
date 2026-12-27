import { readFileSync } from 'node:fs';
import { importNavMesh, init } from 'recast-navigation';
import type { NavMeshQuery } from 'recast-navigation';
import { beforeAll, describe, expect, test } from 'vitest';
import campusJson from '../../../data/campus.json';
import { rng } from '../../systems/npc';
import { loadCampus } from '../../world/campus-loader';
import { createNpcSim } from '../../world/npc-world';
import type { Vec3 } from '../types';
import { walk, wayLength } from '../world/routes';
import { placesOf } from './places';
import type { Places } from './places';
import { NEED } from './rules';
import { beepPause, HELP, LEFT, NEAR, pick, Search } from './search';

describe('the arrow', () => {
  test('leads to the area, is gone near the box, and comes back after half a minute', () => {
    const s = new Search();
    s.update(0.1, 60);
    expect(s.pointer).toBe('area');
    s.update(0.1, NEAR - 0.1);
    expect(s.pointer).toBe('none');
    expect(s.alone).toBe(true);
    // One step back does not make it flicker.
    s.update(0.1, NEAR + 1);
    expect(s.pointer).toBe('none');
    s.update(0.1, LEFT + 1);
    expect(s.pointer).toBe('area');
    for (let t = 0; t < HELP; t += 0.1) s.update(0.1, 9);
    expect(s.pointer).toBe('box');
    expect(s.alone).toBe(false);
  });
  test('stays to the end for the first box', () => {
    const s = new Search(true);
    for (const d of [80, 17, 4, 1]) {
      s.update(0.1, d);
      expect(s.pointer).toBe('box');
    }
  });
});

test('the beep gets faster, but never faster than twice a second', () => {
  expect(beepPause(200)).toBe(1.5);
  expect(beepPause(NEAR)).toBe(1.5);
  expect(beepPause(3)).toBe(0.5);
  expect(beepPause(0)).toBe(0.5);
  for (let d = 1; d < 40; d += 1)
    expect(beepPause(d)).toBeGreaterThanOrEqual(beepPause(d - 1));
});

test('four different places, and others the next time', () => {
  const r = rng(3),
    list = Array.from({ length: 12 }, (_, i) => i),
    rounds = Array.from({ length: 40 }, () => pick(list, NEED, r));
  for (const p of rounds) expect(new Set(p).size).toBe(NEED);
  expect(new Set(rounds.flat()).size).toBe(12);
  expect(list).toHaveLength(12);
});

describe('somebody who plays it for the first time', () => {
  let query: NavMeshQuery, p: Places;
  beforeAll(async () => {
    await init();
    const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
    const { navMesh } = importNavMesh(
      new Uint8Array(
        readFileSync(
          new URL('../../../public/navmesh/campus.bin', import.meta.url),
        ),
      ),
    );
    query = createNpcSim(navMesh, campus).query;
    p = placesOf(campus, query);
  });
  /** Goes where the arrow leads, then in circles until a box is under the nose. */
  function round(seed: number): number {
    const RUN = 4.5,
      LOOK = 2.6,
      SEES = 3.5;
    const left = pick(p.hides, NEED, rng(seed));
    let at: Vec3 = p.start,
      t = 0,
      first = true;
    const away = (b: Vec3) => Math.hypot(at[0] - b[0], at[2] - b[2]);
    while (left.length) {
      left.sort((a, b) => away(a.at) - away(b.at));
      const h = left.shift()!,
        s = new Search(first),
        goal = first ? h.stand : h.area;
      first = false;
      t += wayLength(walk(query, at, goal)!) / RUN;
      at = goal;
      let ring = 2,
        a = seed;
      while (away(h.at) > SEES) {
        s.update(1, away(h.at));
        t += 1;
        if (s.helped) {
          t += away(h.stand) / RUN;
          at = h.stand;
          break;
        }
        a += LOOK / ring;
        ring += 0.12;
        at = [
          h.area[0] + Math.cos(a) * ring,
          at[1],
          h.area[2] + Math.sin(a) * ring,
        ];
      }
      at = h.stand;
      t += 2;
    }
    return t;
  }
  test('has all four boxes in under four minutes, 50 times out of 50', () => {
    const times = Array.from({ length: 50 }, (_, i) => round(i + 1));
    expect(Math.max(...times)).toBeLessThan(240);
    expect(Math.max(...times)).toBeGreaterThan(20);
  });
});
