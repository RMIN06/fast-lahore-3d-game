import { beforeAll, expect, test } from 'vitest';
import { init } from 'recast-navigation';
import type { NavMesh } from 'recast-navigation';
import { generateSoloNavMesh } from 'recast-navigation/generators';
import campusJson from '../../data/campus.json';
import { loadCampus } from '../world/campus-loader';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import { counters, createNpcSim } from '../world/npc-world';
import { NAVMESH_CONFIG, navMeshInput } from './navmesh';
import { planDay } from './npc';
import type { Vec3 } from './npc';

// Do the students get to their classes and to lunch? Runs on a navmesh built
// here from today's campus data, so a stale public/navmesh cannot hide a fault.

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const info = { campus, layouts: interiorLayouts(campus) };
let navMesh: NavMesh;

beforeAll(async () => {
  await init();
  const physics = campusPhysics(campus);
  const input = navMeshInput(campus, physics.colliders, physics.groundHoles);
  const built = generateSoloNavMesh(
    input.positions,
    input.indices,
    NAVMESH_CONFIG,
  );
  if (!built.success) throw new Error(built.error);
  navMesh = built.navMesh;
}, 60_000);

const gap = (a: Vec3, b: Vec3) =>
  Math.abs(a[1] - b[1]) > 1 ? Infinity : Math.hypot(a[0] - b[0], a[2] - b[2]);

test('people who work side by side each have their own spot', () => {
  for (let day = 0; day < 7; day += 1) {
    const posts = planDay(info, day)
      .filter((p) => p.archetype !== 'student' && p.archetype !== 'faculty')
      .map((p) => ({ id: p.id, at: p.activities[0]!.position }));
    posts.forEach((a, i) =>
      posts.slice(0, i).forEach((b) => {
        expect(gap(a.at, b.at), `${a.id} and ${b.id}`).toBeGreaterThan(0.5);
      }),
    );
  }
});

test(
  'a weekday: at least 95 % are in class within 5 minutes of the start, 90 % reach lunch, nobody overlaps at a counter',
  { timeout: 60_000 },
  () => {
    const { sim, crowd } = createNpcSim(navMesh, campus);
    const desks = Object.values(counters(campus));
    const observer: Vec3 = [40, 0, 95]; // the A/C/D courtyard
    const dt = 0.1;
    let closest = Infinity;
    // From the first arrivals to the last class start (15:30) and a bit.
    for (let step = 0; step < (15 * 60 + 40 - 180) / dt; step += 1) {
      const minutes = 180 + step * dt;
      sim.update(dt, { day: 0, minutes }, observer);
      if (step % 10) continue;
      for (const desk of desks) {
        const standing = sim.present.filter(
          (n) =>
            (n.status === 'queue' ||
              (n.status === 'dwell' && !sim.sitting(n))) &&
            gap(n.position, desk.position) < 12,
        );
        standing.forEach((a, i) =>
          standing.slice(0, i).forEach((b) => {
            closest = Math.min(closest, gap(a.position, b.position));
          }),
        );
      }
    }
    const classes = { all: 0, onTime: 0 },
      lunches = { all: 0, reached: 0 };
    for (const npc of sim.npcs) {
      if (npc.day.archetype !== 'student') continue;
      let seen = 0;
      for (const activity of npc.day.activities) {
        const i = npc.arrivals.findIndex(
          (a, k) =>
            k >= seen &&
            a.kind === activity.kind &&
            a.spaceId === activity.spaceId,
        );
        const at = i < 0 ? Infinity : npc.arrivals[i]!.at;
        if (i >= 0) seen = i + 1;
        if (activity.kind === 'class') {
          classes.all += 1;
          if (at <= activity.from + 5) classes.onTime += 1;
        } else if (activity.kind === 'lunch') {
          lunches.all += 1;
          if (at < activity.until) lunches.reached += 1;
        }
      }
    }
    crowd.destroy();
    console.log('attendance', JSON.stringify({ classes, lunches, closest }));
    expect(classes.onTime / classes.all).toBeGreaterThanOrEqual(0.95);
    expect(lunches.reached / lunches.all).toBeGreaterThanOrEqual(0.9);
    expect(closest).toBeGreaterThanOrEqual(0.5);
    expect(sim.stats.pathFailures).toBe(0);
    expect(sim.stats.stuck).toBe(0);
  },
);

test('after a change of time people are where they belong at that hour', () => {
  const { sim, crowd } = createNpcSim(navMesh, campus);
  const cafe = counters(campus).cafe!.position;
  const observer: Vec3 = [3.8, 0, 103.3];
  const eating = () =>
    sim.present.filter((n) => sim.sitting(n) && gap(n.position, cafe) < 30)
      .length;
  // Morning, then lunch: nobody has to walk over from the classrooms first.
  for (let step = 0; step < 50; step += 1)
    sim.update(0.1, { day: 0, minutes: 480 + step * 0.1 }, observer);
  expect(eating()).toBe(0);
  sim.update(0.1, { day: 0, minutes: 770 }, observer);
  expect(eating()).toBeGreaterThanOrEqual(10);
  // And back again.
  sim.update(0.1, { day: 0, minutes: 640 }, observer);
  expect(eating()).toBe(0);
  crowd.destroy();
  expect(sim.stats.pathFailures).toBe(0);
});
