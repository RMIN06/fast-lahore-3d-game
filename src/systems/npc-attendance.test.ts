import { beforeAll, describe, expect, test } from 'vitest';
import { init } from 'recast-navigation';
import type { NavMesh } from 'recast-navigation';
import campusJson from '../../data/campus.json';
import ground from '../../data/details/ground.json';
import { loadCampus } from '../world/campus-loader';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import type { GroundMap } from '../world/ground-map';
import { counters, createNpcSim } from '../world/npc-world';
import { campusFurniture } from './fixtures';
import { inRect, toLocal } from './interior';
import { navMeshInput } from './navmesh';
import { buildCampusNavMesh } from './navmesh-build';
import { planDay } from './npc';
import type { Vec3 } from './npc';
import type { NpcSim, NpcState } from './npc-sim';
import { isGateHeld, isGateOpen } from './time';

// Do the students get to their classes and to lunch? Runs on a navmesh built
// here from today's campus data, so a stale public/navmesh cannot hide a fault.

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const info = { campus, layouts: interiorLayouts(campus) };
let navMesh: NavMesh;

beforeAll(async () => {
  await init();
  const physics = campusPhysics(campus);
  const input = navMeshInput(campus, physics.colliders, physics.groundHoles);
  navMesh = buildCampusNavMesh(input, ground as GroundMap);
}, 60_000);

const gap = (a: Vec3, b: Vec3) =>
  Math.abs(a[1] - b[1]) > 1 ? Infinity : Math.hypot(a[0] - b[0], a[2] - b[2]);

test('who waits for the player stands at the place, and goes on to class from there', () => {
  const { sim, crowd } = createNpcSim(navMesh, campus);
  const observer: Vec3 = [40, 0, 95];
  const run = (from: number, to: number) => {
    for (let m = from; m < to; m += 0.1)
      sim.update(0.1, { day: 0, minutes: m }, observer);
  };
  run(664, 665);
  const walks = sim.present.filter(
    (n) =>
      n.day.archetype === 'student' &&
      n.status === 'travel' &&
      n.agent &&
      gap(n.position, observer) < 90,
  );
  const [one, two] = walks;
  const place = sim.present.find((n) => n !== one && n !== two && n.agent)!;
  const at: Vec3 = [...place.position];
  const stays: Vec3 = [...two!.position];
  sim.waiting = new Map([
    [one!.day.id, at],
    [two!.day.id, undefined],
  ]);
  run(665, 680);
  expect(gap(one!.position, at)).toBe(0);
  expect(gap(two!.position, stays)).toBeLessThan(0.3);
  expect(one!.speed).toBe(0);
  sim.waiting = new Map();
  const before = { ...one!.position };
  run(680, 682);
  // No jump back to where they came from.
  expect(gap(one!.position, before)).toBeLessThan(5);
  run(682, 760);
  for (const n of [one!, two!])
    expect(gap(n.position, n === one ? at : stays)).toBeGreaterThan(5);
  crowd.destroy();
});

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

test(
  'Jummah: everybody has a way, passes the gate while it is open, prays and comes back',
  { timeout: 120_000 },
  () => {
    const gate = campus.gates.find((g) => g.opens)!;
    const at: Vec3 = [gate.position![0], 0, gate.position![1]];
    for (const minute of [1, 60]) {
      const { sim, crowd } = createNpcSim(navMesh, campus);
      sim.setMinute(minute);
      const passed = new Set<string>();
      const closed: string[] = [];
      const held = new Set<string>();
      const prayed = new Set<string>();
      let most = 0;
      const step = minute === 1 ? 0.1 : 1 / 60;
      for (let k = 0; k < (14 * 60 + 30 - 690) / step; k += 1) {
        const minutes = 690 + k * step;
        sim.update(step * minute, { day: 4, minutes }, [40, 0, 95]);
        let praying = 0;
        for (const npc of sim.present) {
          const doing = npc.day.activities[npc.index]?.label;
          if (npc.status === 'dwell' && doing === 'Jummah') {
            praying += 1;
            prayed.add(npc.day.id);
          }
          if (gap(npc.position, at) > 2.5) continue;
          passed.add(npc.day.id);
          if (isGateOpen(gate, 4, minutes)) continue;
          held.add(npc.day.id);
          if (!isGateHeld(gate, 4, minutes, [npc.position]))
            closed.push(`${npc.day.id} ${minutes.toFixed(0)}`);
        }
        most = Math.max(most, praying);
      }
      const goers = sim.npcs.filter((n) =>
        n.day.activities.some((a) => a.label === 'Jummah'),
      );
      expect(goers.length).toBeGreaterThan(30);
      expect(passed.size).toBeGreaterThan(goers.length * 0.9);
      expect(prayed.size).toBe(goers.length);
      // On a fast day the prayer lasts ten seconds, less than the group needs to walk
      // through the arches at the road: all come, but not all are there at once.
      expect(most).toBeGreaterThan(goers.length * (minute === 1 ? 0.5 : 0.7));
      expect(closed).toEqual([]);
      // The guard waits for a few people at most.
      expect(held.size).toBeLessThanOrEqual(2);
      expect(sim.stats.pathFailures).toBe(0);
      expect(sim.stats.stuck).toBe(0);
      crowd.destroy();
    }
  },
);

test(
  'rain sends people from lawns and terraces into rooms, and lets them out again',
  { timeout: 60_000 },
  () => {
    const { sim, crowd } = createNpcSim(navMesh, campus);
    const observer: Vec3 = [40, 0, 95];
    const under = () =>
      sim.npcs.filter(
        (n) => n.status === 'dwell' && n.day.activities[n.index]?.dry,
      );
    const outside = () =>
      under().filter(
        (n) => gap(n.position, n.day.activities[n.index]!.dry!.position) > 3,
      ).length;
    let minutes = 12 * 60 + 25;
    const run = (seconds: number) => {
      for (let t = 0; t < seconds; t += 0.1) {
        minutes += 0.1 / 60; // the pace of Lahore time
        sim.update(0.1, { day: 0, minutes }, observer);
      }
    };
    sim.setMinute(60);
    run(1);
    const before = outside();
    expect(before).toBeGreaterThan(8);
    sim.setRain(true);
    run(170);
    expect(outside()).toBeLessThan(before * 0.1);
    expect(under().length).toBeGreaterThan(before * 0.7);
    sim.setRain(false);
    run(170);
    expect(outside()).toBeGreaterThan(before * 0.7);
    expect(sim.stats.pathFailures).toBe(0);
    crowd.destroy();
  },
);

test(
  'after a change of time people are where they belong at that hour',
  { timeout: 60_000 },
  () => {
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
    // They come and go between 12:00 and 13:20: a third of them at one moment.
    const guests = planDay(info, 0).filter((p) =>
      p.activities.some((a) => a.kind === 'lunch' && a.queue === 'cafe'),
    ).length;
    expect(guests).toBeGreaterThanOrEqual(20);
    expect(eating()).toBeGreaterThanOrEqual(
      Math.min(9, Math.floor(guests / 3)),
    );
    // And back again.
    sim.update(0.1, { day: 0, minutes: 640 }, observer);
    expect(eating()).toBe(0);
    crowd.destroy();
    expect(sim.stats.pathFailures).toBe(0);
  },
);

test(
  'on Lahore time people keep real hours: in class at 08:30, gone late in the evening',
  { timeout: 60_000 },
  () => {
    const { sim, crowd } = createNpcSim(navMesh, campus);
    sim.setMinute(60);
    // Far from everybody: this is about their plans, not about avoiding each other.
    const far: Vec3 = [-300, 0, -300];
    const STEP = 0.5; // seconds
    const until = (from: number, to: number) => {
      for (let m = from; m < to; m += STEP / 60)
        sim.update(STEP, { day: 0, minutes: m }, far);
    };
    until(8 * 60, 8 * 60 + 35);
    const first = sim.npcs.filter(
      (n) =>
        n.day.archetype === 'student' &&
        n.day.activities[0]!.from === 8 * 60 + 30,
    );
    expect(first.length).toBeGreaterThan(30);
    const seated = first.filter((n) => sim.sitting(n)).length;
    expect(seated / first.length).toBeGreaterThanOrEqual(0.95);
    // The second half of the students is still at home.
    const second = sim.npcs.filter(
      (n) => n.day.activities[0]!.from === 10 * 60 && n.status !== 'off',
    );
    expect(second).toEqual([]);

    const students = (minutes: number) => {
      sim.update(0.1, { day: 0, minutes }, far);
      return sim.present.filter((n) => n.day.archetype === 'student').length;
    };
    // People, not stays: friends visit each other and come back to their own circle.
    const lunch = sim.npcs.flatMap((n) => [
      ...new Set(
        n.day.activities.filter((a) => a.kind === 'lunch').map((a) => a.label),
      ),
    ]);
    const places = new Map<string, number>();
    lunch.forEach((l) => places.set(l, (places.get(l) ?? 0) + 1));
    // The main cafe is the favourite, and nowhere takes everybody.
    expect(places.get('Lunch at the cafe')).toBeGreaterThan(40);
    expect(places.size).toBeGreaterThanOrEqual(3);
    expect(Math.max(...places.values())).toBeLessThan(80);
    expect(students(13 * 60)).toBeGreaterThan(100);
    const evening = students(18 * 60 + 30);
    expect(evening).toBeGreaterThan(20);
    expect(evening).toBeLessThan(75);
    expect(students(22 * 60)).toBe(0);
    crowd.destroy();
    expect(sim.stats.pathFailures).toBe(0);
  },
);

describe('lunch in the F-Block cafe', () => {
  const layout = info.layouts.find((l) => l.buildingId === 'F')!;
  const room = layout.floors
    .flatMap((f) => f.rooms)
    .find((r) => r.spaceId === 'F-G-CAFE')!;
  const chairs = campusFurniture(campus, info.layouts).filter(
    (i) => i.model === 'chair_cafe' && i.spaceId === room.spaceId,
  );
  const tables = campusFurniture(campus, info.layouts).filter(
    (i) => i.model === 'table_cafe' && i.spaceId === room.spaceId,
  );
  const guests = (sim: NpcSim) =>
    sim.present.filter(
      ({ day, position: [x, y, z] }) =>
        day.archetype === 'student' &&
        Math.abs(y - room.anchor[1]) < 1 &&
        inRect(room.rect, ...toLocal(layout.frame, [x, z])),
    );
  const waiting = (all: NpcState[]) => all.filter((n) => n.queue).length;
  const middle: Vec3 = [...room.anchor];

  test(
    'it is full from 12:45 to 14:00 every weekday, each guest on a chair, and other places stay alive',
    { timeout: 240_000 },
    () => {
      const { sim, crowd } = createNpcSim(navMesh, campus);
      for (const minute of [1, 60])
        for (let day = 0; day < 5; day += 1)
          for (const minutes of [765, 784, 810, 825]) {
            const when = `day ${day}, ${minutes}, ${minute} s a minute`;
            sim.setMinute(minute);
            sim.day = -1;
            sim.update(0.1, { day, minutes }, middle);
            const here = guests(sim);
            // On Fridays who prays has gone to Jummah by then.
            const least = day === 4 ? 24 : 35;
            expect(here.length, when).toBeGreaterThanOrEqual(least);
            const seated = here.filter((n) => sim.onChair(n));
            expect(seated.length, when).toBeGreaterThan(here.length * 0.5);
            // Really on a chair, and nobody on somebody's lap.
            seated.forEach((a, i) => {
              const own = Math.min(
                ...chairs.map((c) => gap(c.position, a.position)),
              );
              expect(own, `${a.day.id} ${when}`).toBeLessThan(0.05);
              seated.slice(0, i).forEach((b) => {
                expect(gap(a.position, b.position)).toBeGreaterThan(0.5);
              });
            });
            const elsewhere = sim.present.filter(
              (n) => n.day.archetype === 'student' && !here.includes(n),
            );
            expect(elsewhere.length, when).toBeGreaterThan(35);
          }
      expect(sim.stats.pathFailures).toBe(0);
      crowd.destroy();
    },
  );

  test(
    'every chair in use has a way from the gate and back',
    { timeout: 60_000 },
    () => {
      const { sim, query, crowd } = createNpcSim(navMesh, campus);
      sim.setDay(0);
      const used = sim.npcs.flatMap((n) =>
        n.day.activities.filter(
          (a) => a.spaceId === room.spaceId && a.sit && a.yaw !== undefined,
        ),
      );
      expect(used.length).toBeGreaterThan(50);
      const point = ([x, y, z]: Vec3) => ({ x, y, z });
      const gate: Vec3 = [2, 0, 3.5];
      const leads = (from: Vec3, to: Vec3) => {
        const { success, path } = query.computePath(point(from), point(to), {
          halfExtents: { x: 0.5, y: 0.5, z: 0.5 },
          maxPathPolys: 1024,
          maxStraightPathPoints: 1024,
        });
        const end = path?.at(-1);
        return success && end && Math.hypot(end.x - to[0], end.z - to[2]) < 0.2;
      };
      for (const { position } of used) {
        expect(leads(gate, position), String(position)).toBe(true);
        expect(leads(position, gate), String(position)).toBe(true);
      }
      // The same day always looks the same.
      const again = createNpcSim(navMesh, campus);
      again.sim.setDay(0);
      expect(again.sim.npcs.map((n) => n.day)).toEqual(
        sim.npcs.map((n) => n.day),
      );
      crowd.destroy();
      again.crowd.destroy();
    },
  );

  test(
    'on Fridays who prays is not kept at the table',
    { timeout: 60_000 },
    () => {
      const { sim, crowd } = createNpcSim(navMesh, campus);
      for (const minute of [1, 60]) {
        sim.setMinute(minute);
        sim.setDay(4);
        const praying = sim.npcs.filter((n) =>
          n.day.activities.some((a) => a.label === 'Jummah'),
        );
        expect(praying.length).toBeGreaterThan(30);
        for (const { day } of praying) {
          const at = day.activities.findIndex((a) => a.label === 'Jummah');
          expect(
            day.activities
              .slice(0, at)
              .every((a) => !a.label.startsWith('Tea at')),
            day.id,
          ).toBe(true);
        }
      }
      crowd.destroy();
    },
  );

  test(
    'a player at the tables sees people come, wait in a line that never gets long, eat and go again',
    { timeout: 60_000 },
    () => {
      const { sim, crowd } = createNpcSim(navMesh, campus);
      const lines: number[] = [];
      const steps = { all: 0, through: 0 };
      let full = 0,
        samples = 0;
      for (let step = 0; step < (15 * 60 + 30 - 690) / 0.1; step += 1) {
        const minutes = 690 + step * 0.1;
        sim.update(0.1, { day: 0, minutes }, middle);
        if (step % 5 === 0)
          for (const n of guests(sim))
            if (n.status === 'travel') {
              steps.all += 1;
              // A table is 0.86 m wide.
              if (tables.some((t) => gap(t.position, n.position) < 0.45))
                steps.through += 1;
            }
        if (step % 50 || minutes < 750 || minutes > 840) continue;
        const here = guests(sim);
        samples += 1;
        if (here.length >= 28) full += 1;
        lines.push(waiting(here));
      }
      // They walk round the tables, not through them (0.0100 with the fuller classes).
      expect(steps.through / steps.all).toBeLessThan(0.012);
      expect(full / samples).toBeGreaterThan(0.9);
      expect(lines.filter((n) => n > 0).length / lines.length).toBeGreaterThan(
        0.7,
      );
      expect(Math.max(...lines)).toBeLessThanOrEqual(14);
      // Everybody got up again.
      expect(guests(sim).length).toBeLessThan(18);
      expect(sim.stats.stuck).toBe(0);
      expect(sim.stats.pathFailures).toBe(0);
      crowd.destroy();
    },
  );
});
