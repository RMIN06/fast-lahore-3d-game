import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { importNavMesh, init } from 'recast-navigation';
import type { NavMeshQuery } from 'recast-navigation';
import campusJson from '../../../data/campus.json';
import groundJson from '../../../data/details/ground.json';
import { walkMap } from '../../state/npc-store';
import { pointInPolygon } from '../../systems/campus-geometry';
import { rng } from '../../systems/npc';
import { loadCampus } from '../../world/campus-loader';
import { loadedCampus } from '../../world/campus';
import { groundTypeAt, PLANTED } from '../../world/ground-map';
import type { GroundMap } from '../../world/ground-map';
import { outdoorBaseAt } from '../../world/interiors';
import { createNpcSim } from '../../world/npc-world';
import type { Vec3 } from '../types';
import { placeAt, worldGames } from './data';
import { fogSpots } from './fog/game';
import { placeAll, ROUNDS } from './fog/rules';
import { spotsOf } from './photo/spots';
import { gatesOf } from './race/rules';
import { ground, pointAlong, walk, walkVia, wayLength } from './routes';

// Every place the games use, checked on the real walking map.

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
let query: NavMeshQuery;
let gate: Vec3;
beforeAll(async () => {
  await init();
  const bytes = readFileSync(
    new URL('../../../public/navmesh/campus.bin', import.meta.url),
  );
  const { navMesh } = importNavMesh(new Uint8Array(bytes));
  query = createNpcSim(navMesh, campus).query;
  walkMap.query = query;
  gate = ground(query, placeAt(campus, worldGames.night.start))!;
});
const holy = campus.areas.filter((a) => /masjid|prayer/.test(a.kind));
const inHoly = (p: readonly number[]) =>
  holy.some((a) => a.polygon && pointInPolygon([p[0]!, p[2]!], a.polygon));
const apart = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);

describe('photo hunt', () => {
  test('every spot can be walked to and stood on', () => {
    const spots = spotsOf(campus);
    expect(new Set(spots.map((s) => s.id)).size).toBe(spots.length);
    const wrong: string[] = [];
    for (const s of spots) {
      const g = ground(query, s.at, 0.6);
      if (
        !g ||
        apart(g, s.at) > 0.4 ||
        Math.abs(g[1] - outdoorBaseAt(g[0], g[2])) > 0.4
      )
        wrong.push(`${s.id}: nobody can stand at ${s.at} (${g})`);
      else if (!walk(query, gate, g)) wrong.push(`${s.id}: no way there`);
      if (inHoly(s.at)) wrong.push(`${s.id}: place of prayer`);
      for (const o of spots)
        if (o !== s && apart(o.at, s.at) < 3) wrong.push(`${s.id} = ${o.id}`);
    }
    expect(wrong).toEqual([]);
  });
  test('every spot has its picture', () => {
    for (const s of spotsOf(campus))
      expect(existsSync(`public/games/photo-hunt/${s.id}.webp`), s.id).toBe(
        true,
      );
  });
});

describe('lost in the fog', () => {
  test('there is room for every round, never at a place of prayer', () => {
    loadedCampus.campus = campus;
    const from = ground(query, placeAt(campus, worldGames.fog.start))!;
    const spots = fogSpots(from);
    expect(spots.length).toBeGreaterThan(25);
    expect(spots.some(inHoly)).toBe(false);
    for (const plan of ROUNDS)
      for (let seed = 1; seed < 30; seed += 1) {
        const all = placeAll(plan, from, spots, rng(seed));
        expect(all, `${plan.others} others, seed ${seed}`).toBeDefined();
        expect(apart(all![0]!, from)).toBeGreaterThanOrEqual(plan.near);
      }
  });
});

describe('ghost race', () => {
  test('ways are walkable, long enough, and lead through no flower bed', () => {
    for (const r of worldGames.race) {
      const way = walkVia(
        query,
        r.stops.map((s) => ground(query, placeAt(campus, s))!),
      );
      expect(way, r.id).toBeDefined();
      const long = wayLength(way!);
      expect(long, r.id).toBeGreaterThan(80);
      expect(long, r.id).toBeLessThan(500);
      let bed = 0;
      for (let d = 0; d < long; d += 0.5) {
        const { at } = pointAlong(way!, d);
        expect(inHoly(at), r.id).toBe(false);
        if (groundTypeAt(groundJson as GroundMap, at[0], at[2]) === PLANTED)
          bed += 1;
      }
      // The arrows never send anybody through the flowers.
      expect(bed, `${r.id}: ${bed / 2} m of flower bed`).toBeLessThan(3);
      expect(gatesOf(way!).length).toBeGreaterThan(2);
    }
  });
});

describe('campus after dark', () => {
  test('boxes stand free and can be reached one after the other', () => {
    let here = gate;
    const seen: Vec3[] = [];
    for (const b of worldGames.night.breakers) {
      const want = placeAt(campus, b.at);
      const at = ground(query, want, 5)!;
      expect(at, b.at.ref).toBeDefined();
      expect(
        Math.abs(at[1] - outdoorBaseAt(at[0], at[2])),
        b.at.ref,
      ).toBeLessThan(0.4);
      expect(inHoly(at)).toBe(false);
      const way = walk(query, here, at);
      expect(way, b.at.ref).toBeDefined();
      expect(
        seen.every((s) => apart(s, at) > 15),
        b.at.ref,
      ).toBe(true);
      // Not in the way of a door.
      for (const { entries } of campus.buildings)
        for (const { id, position } of entries ?? [])
          expect(
            Math.hypot(position![0]! - at[0], position![1]! - at[2]),
            `${b.at.ref} near ${id}`,
          ).toBeGreaterThan(2);
      seen.push(at);
      here = at;
    }
  });
});

test('kites: room for the player and the rival', () => {
  const at = ground(query, placeAt(campus, worldGames.kites.stand), 6)!;
  expect(at).toBeDefined();
  expect(walk(query, gate, at)).toBeDefined();
});
