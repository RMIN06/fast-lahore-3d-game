import { readFileSync } from 'node:fs';
import { importNavMesh, init } from 'recast-navigation';
import type { NavMesh } from 'recast-navigation';
import { beforeAll, expect, test } from 'vitest';
import campusJson from '../../../data/campus.json';
import { forgetGreetings } from '../../state/greeting-store';
import { loadCampus } from '../../world/campus-loader';
import { interiorLayouts } from '../../world/interiors';
import { createNpcSim } from '../../world/npc-world';
import type { Vec3 } from '../npc';
import { handshakes, watchCrowd } from './crowd-fixture';

// Whoever walks through the campus in a break sees friends shake hands without
// searching: counted on Lahore time for a player who stands still at busy places.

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
const CAFE: Vec3 = [-31, 0, 57];
const MINUTES = 8;

test.each([
  ['Central lawns', 'before the class at 10:00', LAWNS, 9 * 60 + 46],
  ['Central lawns', 'break after 11:20', LAWNS, 11 * 60 + 20],
  ['Central lawns', 'lunch', LAWNS, 12 * 60 + 50],
  ['Open Cafe', 'lunch', CAFE, 12 * 60 + 50],
])(
  '%s, %s: a handshake a minute within 25 m',
  { timeout: 60_000 },
  (_place, _when, player, minutes) => {
    // Two days: on a single one chance decides too much.
    const DAYS = [0, 1];
    let shaken = 0;
    for (const day of DAYS) {
      forgetGreetings();
      const { sim, crowd } = createNpcSim(navMesh, campus);
      const { seen } = watchCrowd(sim, campus, layouts, {
        player,
        day,
        minutes,
        seconds: MINUTES * 60,
        minute: 60,
      });
      crowd.destroy();
      // Those who already stand there when the time is set greet at once: not counted.
      shaken += handshakes(seen, 25).filter((a) => a.at > 20).length;
      for (const a of seen.filter((s) => /shake|clap/i.test(s.act))) {
        const friend = sim.npcs.find((n) => n.day.id === a.with)!;
        expect(friend.day.body).toBe(a.npc.day.body);
      }
      expect(sim.stats.pathFailures).toBe(0);
    }
    expect(shaken / MINUTES / DAYS.length).toBeGreaterThanOrEqual(1);
  },
);

test('after the breaks everybody is in class on time, in the room of the next lesson', () => {
  const { sim, crowd } = createNpcSim(navMesh, campus);
  sim.setMinute(60);
  for (let m = 9 * 60 + 25; m < 11 * 60 + 42; m += 1 / 60)
    sim.update(1, { day: 0, minutes: m }, [-300, 0, -300]);
  const out = sim.npcs.filter((n) =>
    n.day.activities.some((a) => a.kind === 'break'),
  );
  expect(out.length).toBeGreaterThan(30);
  let late = 0,
    all = 0;
  for (const { day, arrivals } of out)
    day.activities.forEach((lesson, k) => {
      if (day.activities[k - 1]?.kind !== 'break') return;
      all += 1;
      const at = arrivals.find(
        (a) => a.kind === 'class' && a.at > lesson.from - 15,
      )?.at;
      if (at === undefined || at > lesson.from + 1) late += 1;
      // The whole class has moved on together: a chair of its own in every lesson.
      expect(lesson.yaw).toBeDefined();
      expect(lesson.bell).toBeDefined();
    });
  expect(late / all).toBeLessThan(0.05);
  expect(sim.stats.pathFailures).toBe(0);
  crowd.destroy();
}, 60_000);
