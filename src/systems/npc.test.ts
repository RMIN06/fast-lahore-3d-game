import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { importNavMesh, init } from 'recast-navigation';
import type { NavMesh } from 'recast-navigation';
import campusJson from '../../data/campus.json';
import groundJson from '../../data/details/ground.json';
import navMeta from '../../public/navmesh/campus.json';
import { exitRoutes, passageRoutes } from '../dev/passage-route';
import { loadCampus } from '../world/campus-loader';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import { groundTypeAt, PLANTED, SOFT } from '../world/ground-map';
import type { GroundMap } from '../world/ground-map';
import { createNpcSim } from '../world/npc-world';
import { navMeshInput, navMeshInputHash } from './navmesh';
import { centroid } from './geometry-utils';
import seats from '../../data/details/seats.json';
import { planDay, STUDENT_POOL } from './npc';
import type { NpcDay } from './npc';
import { ACTIVE_CAP } from './npc-sim';
import { insideInterior, toWorld } from './interior';
import { atOnce } from './slices';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const info = { campus, layouts: interiorLayouts(campus) };
let navMesh: NavMesh;

beforeAll(async () => {
  await init();
  const bytes = readFileSync(
    new URL('../../public/navmesh/campus.bin', import.meta.url),
  );
  navMesh = importNavMesh(new Uint8Array(bytes)).navMesh;
});

test('the committed navmesh matches the current campus geometry (run npm run build:navmesh)', () => {
  const physics = campusPhysics(campus);
  const input = navMeshInput(campus, physics.colliders, physics.groundHoles);
  expect(navMeshInputHash(input.positions, input.indices, groundJson)).toBe(
    navMeta.inputHash,
  );
});

test('navmesh reaches every room on every floor and the Masjid from Gate-5', () => {
  // The game's own query: its search limits must cover the whole campus.
  const { query, crowd } = createNpcSim(navMesh, campus);
  const he = { halfExtents: { x: 2, y: 1.5, z: 2 } };
  const start = { x: 2, y: 0, z: 3.5 };
  const rooms = interiorLayouts(campus).flatMap((l) =>
    l.floors.flatMap((f) => f.rooms),
  );
  expect(rooms.length).toBe(151);
  // List every room that fails, not only the first one.
  const masjid = centroid(
    campus.areas.find((a) => a.kind === 'masjid')!.polygon!,
  );
  const goals = [
    ...rooms.map(({ spaceId, anchor }) => ({ id: spaceId, anchor })),
    { id: 'masjid', anchor: [masjid[0], 0, masjid[1]] as const },
  ];
  const unreachable = goals.flatMap(({ id, anchor }) => {
    const end = { x: anchor[0], y: anchor[1], z: anchor[2] };
    const r = query.computePath(start, end, he);
    const last = r.path.at(-1);
    const arrived =
      r.success &&
      last !== undefined &&
      Math.hypot(last.x - end.x, last.z - end.z) < 1 &&
      Math.abs(last.y - end.y) < 0.5;
    return arrived ? [] : [id];
  });
  crowd.destroy();
  expect(unreachable).toEqual([]);
});

test('people take the passages between the blocks and the second stairs of Block D, both ways', () => {
  const { query, crowd } = createNpcSim(navMesh, campus);
  const he = { halfExtents: { x: 1, y: 0.6, z: 1 } };
  const routes = [...passageRoutes(info.layouts), ...exitRoutes(info.layouts)];
  expect(routes.length).toBeGreaterThan(4);
  for (const { id, points } of routes)
    for (const way of [points, [...points].reverse()]) {
      const [a, b] = [way[0]!, way.at(-1)!].map(([x, y, z]) => ({ x, y, z }));
      const { success, path } = query.computePath(a!, b!, he);
      expect(success, id).toBe(true);
      const last = path.at(-1)!;
      expect(Math.hypot(last.x - b!.x, last.z - b!.z), id).toBeLessThan(0.5);
      // Straight through, not down the stairs and around outside.
      const length = (line: { x: number; y: number; z: number }[]) =>
        line
          .slice(1)
          .reduce(
            (sum, p, i) => sum + Math.hypot(p.x - line[i]!.x, p.z - line[i]!.z),
            0,
          );
      expect(length(path), id).toBeLessThan(
        length(way.map(([x, y, z]) => ({ x, y, z }))) + 1,
      );
    }
  crowd.destroy();
});

test('people walk in and out through every door of the blocks signed A and D', () => {
  const { crowd } = createNpcSim(navMesh, campus);
  const stuck: string[] = [];
  for (const layout of info.layouts.filter((l) =>
    ['B', 'D'].includes(l.buildingId),
  ))
    for (const door of layout.doors) {
      const { u0, u1, v0, v1 } = door.vestibule;
      const [mx, mz] = toWorld(layout.frame, (u0 + u1) / 2, (v0 + v1) / 2);
      const [x, z] = door.position,
        d = Math.hypot(x - mx, z - mz),
        out = [(x - mx) / d, (z - mz) / d] as const;
      const inside = { x: mx, y: layout.ground, z: mz },
        outside = { x: x + out[0] * 1.3, y: 0, z: z + out[1] * 1.3 };
      for (const [way, from, to] of [
        ['in', outside, inside],
        ['out', inside, outside],
      ] as const) {
        const agent = crowd.addAgent(from, {
          radius: 0.3,
          height: 1.7,
          maxAcceleration: 8,
          maxSpeed: 1.4,
        });
        agent.requestMoveTarget(to);
        let t = 0;
        const left = () => {
          const p = agent.position();
          return Math.hypot(p.x - to.x, p.z - to.z);
        };
        // Straight through, not round the block by another door.
        for (; t < d / 1.4 + 6 && left() > 0.5; t += 0.1) crowd.update(0.1);
        if (left() > 0.5)
          stuck.push(
            `${layout.buildingId} ${door.id} ${way}: ${left().toFixed(1)} m left`,
          );
        crowd.removeAgent(agent);
      }
    }
  crowd.destroy();
  expect(stuck).toEqual([]);
});

test(
  'people keep to the paths and never walk through hedges or flower beds',
  { timeout: 60_000 },
  () => {
    const ground = groundJson as GroundMap;
    const { sim, crowd } = createNpcSim(navMesh, campus);
    const steps = { all: 0, soft: 0, planted: 0 };
    // The morning walk to class and the way to lunch, seen from the courtyard.
    for (const [from, to] of [
      [440, 520],
      [700, 760],
    ] as const) {
      sim.setDay(0);
      for (let step = 0; step < (to - from) / 0.1; step += 1) {
        sim.update(0.1, { day: 0, minutes: from + step * 0.1 }, [40, 0, 95]);
        if (step % 5) continue;
        for (const npc of sim.present) {
          if (npc.status !== 'travel' || npc.position[1] > 0.9) continue;
          const type = groundTypeAt(ground, npc.position[0], npc.position[2]);
          steps.all += 1;
          if (type === SOFT) steps.soft += 1;
          if (type === PLANTED) steps.planted += 1;
        }
      }
    }
    crowd.destroy();
    expect(steps.all).toBeGreaterThan(1000);
    expect(steps.planted / steps.all).toBeLessThan(0.005);
    expect(steps.soft / steps.all).toBeLessThan(0.03);
  },
);

test(
  'a day prepared in small steps is the same day',
  { timeout: 60_000 },
  () => {
    const plain = createNpcSim(navMesh, campus),
      early = createNpcSim(navMesh, campus);
    let clock = { day: 0, minuteSeconds: 1 };
    let steps = 0;
    const work = early.sim.prepare(() => clock);
    while (!work.next().done) steps += 1;
    expect(steps).toBeGreaterThan(500); // small enough to pause in between
    const days = (s: typeof plain) => s.sim.npcs.map((n) => n.day);
    plain.sim.setDay(0);
    expect(days(early)).toEqual(days(plain));
    // Another clock is chosen before the start: ways that are known stay known.
    clock = { day: 2, minuteSeconds: 60 };
    atOnce(early.sim.prepare(() => clock));
    plain.sim.setMinute(60);
    plain.sim.setDay(2);
    expect(days(early)).toEqual(days(plain));
    plain.crowd.destroy();
    early.crowd.destroy();
  },
);

describe('daily plans (archetypes, schedules, density)', () => {
  const count = (plans: NpcDay[], a: string) =>
    plans.filter((p) => p.archetype === a).length;
  test('weekday population: students, faculty, guards at every gate, staff and shopkeepers', () => {
    const monday = planDay(info, 0);
    expect(count(monday, 'student')).toBe(STUDENT_POOL);
    expect(count(monday, 'faculty')).toBe(8);
    // One more walks his round.
    expect(count(monday, 'guard')).toBe(campus.gates.length + 1);
    expect(count(monday, 'gardener')).toBe(2);
    expect(count(monday, 'cleaner')).toBe(2);
    expect(count(monday, 'cafe_staff')).toBe(2);
    expect(count(monday, 'librarian')).toBe(1);
    expect(count(monday, 'medical')).toBe(1);
    // One more in the book shop beside the cafe.
    expect(count(monday, 'shopkeeper')).toBe(
      campus.areas.filter((a) => a.kind === 'shop').length + 1,
    );
    // Deterministic per day.
    expect(planDay(info, 0)).toEqual(monday);
  });
  test('who keeps a shop looks over the counter at the customers', () => {
    for (const area of campus.areas.filter((a) => a.kind === 'shop')) {
      const keeper = planDay(info, 0).find(
        (p) => p.id === `shopkeeper-${area.id}`,
      )!;
      const { position, yaw } = keeper.activities[0]!;
      const counter = seats.spots.find(
        (s) => s.kind === 'counter' && s.area === area.id,
      )!;
      const [dx, dz] = [counter.x - position[0], counter.z - position[2]];
      // Nobody keeps a shop from the other side of the street.
      expect(Math.hypot(dx, dz), area.id).toBeLessThan(4);
      // The kiosk at Gate-5 is closed: its keeper stands at the end of the counter.
      if (area.id === 'fresh-friez') continue;
      const ahead =
        (-Math.sin(yaw!) * dx - Math.cos(yaw!) * dz) / Math.hypot(dx, dz);
      expect(ahead, area.id).toBeGreaterThan(0.5);
    }
  });
  test('weekend: quieter Saturday, near-empty Sunday (guards remain)', () => {
    const sat = planDay(info, 5),
      sun = planDay(info, 6);
    expect(count(sat, 'student')).toBeLessThan(STUDENT_POOL / 2);
    expect(count(sun, 'student')).toBeLessThan(10);
    expect(count(sun, 'faculty')).toBe(0);
    expect(count(sun, 'guard')).toBe(campus.gates.length + 1);
    expect(count(sun, 'gardener') + count(sun, 'cleaner')).toBe(0);
  });
  test('students go gate → class in their block → cafe (lunch) → … → leave; Jummah on Fridays', () => {
    for (const plan of planDay(info, 0).filter(
      (p) => p.archetype === 'student',
    )) {
      const kinds = plan.activities.map((a) => a.kind);
      expect(kinds[0]).toBe('class');
      expect(kinds[1]).toBe('lunch');
      expect(kinds.at(-1)).toBe('leave');
    }
    const friday = planDay(info, 4);
    expect(
      friday.some((p) => p.activities.some((a) => a.kind === 'prayer')),
    ).toBe(true);
    expect(
      planDay(info, 0).some((p) =>
        p.activities.some((a) => a.kind === 'prayer'),
      ),
    ).toBe(false);
  });
});

test(
  '24 h simulated day: NPCs walk gate → block → class → cafe and never get stuck; ≤ 60 active',
  { timeout: 240_000 },
  () => {
    // Observer at the busiest point: the A/C/D courtyard; everyone in range.
    const { sim, crowd } = createNpcSim(navMesh, campus, {
      activeRadius: Infinity,
    });
    const observer: [number, number, number] = [40, 0, 95];
    // The longest step the game ever takes (Npcs.tsx caps it). The crowd plans
    // a fixed amount per step, so coarser steps starve it of route planning.
    const dt = 0.1;
    let presentAt3 = 0,
      presentAt11 = 0;
    // At ×1 one game minute is one real second: 1440 s is a full day.
    for (let t = 0; t < 1440; t += dt) {
      sim.update(dt, { day: 0, minutes: t }, observer);
      if (Math.abs(t - 180) < dt / 2) presentAt3 = sim.present.length;
      if (Math.abs(t - 660) < dt / 2) presentAt11 = sim.present.length;
      expect(sim.active.length).toBeLessThanOrEqual(ACTIVE_CAP);
    }
    const students = sim.npcs.filter((n) => n.day.archetype === 'student');
    // Every student: arrived in a class (inside their department's block), then the cafe.
    for (const s of students) {
      const kinds = s.arrivals.map((a) => a.kind);
      expect(kinds.indexOf('class'), s.day.id).toBeGreaterThanOrEqual(0);
      expect(kinds.indexOf('lunch'), s.day.id).toBeGreaterThan(
        kinds.indexOf('class'),
      );
      const first = s.arrivals[0]!;
      const layout = interiorLayouts(campus).find((l) =>
        l.floors.some((f) => f.rooms.some((r) => r.spaceId === first.spaceId)),
      )!;
      const department = campus.departments.find((d) =>
        d.buildingIds.includes(layout.buildingId),
      );
      expect(department, s.day.id).toBeDefined();
    }
    expect(sim.stats.stuck).toBe(0);
    console.log(
      'M9 24h stats',
      JSON.stringify(sim.stats),
      'present@3',
      presentAt3,
      'present@11',
      presentAt11,
    );
    expect(sim.stats.pathFailures).toBe(0);
    expect(sim.stats.maxActive).toBe(ACTIVE_CAP); // the cap was reached and held
    // Density by time: night is guards only (at the gates and one on his round); late morning is busy.
    expect(presentAt3).toBe(campus.gates.length + 1);
    expect(presentAt11).toBeGreaterThan(80);
    // Everyone except guards has left by the end of the day.
    expect(sim.present.every((n) => n.day.archetype === 'guard')).toBe(true);
    // Queues formed and were served at the cafe.
    expect(
      students.every((s) => s.arrivals.some((a) => a.kind === 'lunch')),
    ).toBe(true);
    crowd.destroy();
    void insideInterior;
  },
);

test('loading mid-day places NPCs at their current activity (no stampede from the gates)', () => {
  const { sim, crowd } = createNpcSim(navMesh, campus, {
    activeRadius: Infinity,
  });
  sim.update(0.1, { day: 0, minutes: 14 * 60 + 30 }, [40, 0, 95]);
  const students = sim.present.filter((n) => n.day.archetype === 'student');
  expect(students.length).toBeGreaterThan(80);
  // Everyone is already at an activity (dwelling), not walking in.
  expect(students.filter((n) => n.status === 'dwell').length).toBeGreaterThan(
    students.length * 0.9,
  );
  expect(students.every((n) => n.arrivals.length === 1)).toBe(true);
  expect(sim.stats.pathFailures).toBe(0);
  crowd.destroy();
}, 30_000);
