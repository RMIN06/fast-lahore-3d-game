import { readFileSync } from 'node:fs';
import { importNavMesh, init } from 'recast-navigation';
import type { NavMesh } from 'recast-navigation';
import { beforeAll, expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { createNpcSim } from '../world/npc-world';
import type { Vec3 } from './npc';
import { watchLife } from './npc-life-fixture';

// How the crowd looks to somebody who stands on the campus on Lahore time: counted,
// not judged by eye. The numbers of every scene are printed.

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const layouts = interiorLayouts(campus);
let navMesh: NavMesh;
beforeAll(async () => {
  await init();
  ({ navMesh } = importNavMesh(
    new Uint8Array(readFileSync('public/navmesh/campus.bin')),
  ));
}, 60_000);

const LAWNS: Vec3 = [32, 0, 94];
const CAFE = layouts
  .flatMap((l) => l.floors.flatMap((f) => f.rooms))
  .find((r) => r.spaceId === 'F-G-CAFE')!.anchor as Vec3;
const [x, z] = layouts.find((l) => l.buildingId === 'C')!.doors[0]!.position;
const DOOR: Vec3 = [x, 0, z];

test.each([
  ['lawns 08:24', LAWNS, 8 * 60 + 24, 240],
  ['lawns 09:49', LAWNS, 9 * 60 + 49, 720],
  ['door of C 09:49', DOOR, 9 * 60 + 49, 720],
  ['lawns 11:19', LAWNS, 11 * 60 + 19, 720],
  ['cafe 12:40', CAFE, 12 * 60 + 40, 240],
  ['lawns 13:52', LAWNS, 13 * 60 + 52, 480],
  ['lawns 20:30', LAWNS, 20 * 60 + 30, 240],
] as const)('%s', { timeout: 240_000 }, (name, player, minutes, seconds) => {
  const { sim, crowd } = createNpcSim(navMesh, campus);
  const { doors, ...seen } = watchLife(sim, layouts, {
    player,
    day: 0,
    minutes,
    seconds,
  });
  crowd.destroy();
  console.log(
    `LIFE ${name}`,
    JSON.stringify({ ...seen, ...sim.stats }),
    [...doors].map(([k, v]) => `${k} ${v.toFixed(0)}s`).join('; '),
  );
  expect(sim.stats.pathFailures).toBe(0);
});
