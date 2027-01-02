import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { importNavMesh, init } from 'recast-navigation';
import type { NavMesh } from 'recast-navigation';
import campusJson from '../../data/campus.json';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { createNpcSim } from '../world/npc-world';
import { inRect, toLocal } from './interior';
import type { Seat, Vec3 } from './npc';
import { Chairs, dealt, studyRooms } from './npc-rooms';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const info = { campus, layouts: interiorLayouts(campus) };
const rooms = studyRooms(info);
let navMesh: NavMesh;

beforeAll(async () => {
  await init();
  const bytes = readFileSync(
    new URL('../../public/navmesh/campus.bin', import.meta.url),
  );
  navMesh = importNavMesh(new Uint8Array(bytes)).navMesh;
});

const gap = (a: Vec3, b: Vec3) =>
  Math.abs(a[1] - b[1]) > 1 ? Infinity : Math.hypot(a[0] - b[0], a[2] - b[2]);

test('every classroom and lab has chairs, a lectern, and a board one can write on', () => {
  for (const layout of info.layouts)
    for (const { kind, spaceId, rect } of layout.floors.flatMap(
      (f) => f.rooms,
    )) {
      if (kind !== 'classroom' && kind !== 'lab') continue;
      const room = rooms.get(spaceId)!;
      // The labs with long tables and with the flume have six, as on the photos.
      expect(room.seats.length, spaceId).toBeGreaterThanOrEqual(
        /^B-B1-(ENG|FLUID)LAB$/.test(spaceId) ? 6 : 8,
      );
      expect(room.board.length, spaceId).toBe(2);
      // People stand inside, the writer close to the board and with the back to the class.
      for (const { position: p } of [room.lectern!, room.front!, ...room.board])
        expect(inRect(rect, ...toLocal(layout.frame, [p[0], p[2]]))).toBe(true);
      const turned = Math.cos(room.board[0]!.yaw - room.front!.yaw);
      expect(turned, spaceId).toBeCloseTo(-1);
    }
  expect(rooms.get('E-G-LIBRARY')!.seats.length).toBe(48);
});

test('a chair is given to one person at a time, the nicest that can be reached', () => {
  const chair = (x: number): Seat => ({ position: [x, 0, 0], yaw: 0 });
  const row = [chair(1), chair(2), chair(3)];
  const desk = new Chairs(
    () => row,
    (_, [x]) => x !== 1, // no way to the first one
  );
  const left = (c: Seat) => c.position[0];
  expect(desk.take('A', 0, 60, left)).toBe(row[1]);
  expect(desk.take('A', 30, 90, left)).toBe(row[2]);
  expect(desk.take('A', 50, 80, left)).toBeUndefined();
  // Free again a while after the first one has left.
  expect(desk.take('A', 65, 80, left)).toBeUndefined();
  expect(desk.take('A', 105, 120, left)).toBe(row[1]);
});

test('groups are dealt out evenly', () => {
  expect(dealt([1, 2, 3, 4, 5], 2)).toEqual([
    [1, 3, 5],
    [2, 4],
  ]);
  expect(dealt([1], 0)).toEqual([[1]]);
});

describe('a day in the classes', () => {
  test(
    'students sit on real chairs in full classes, and nobody on somebody’s lap',
    { timeout: 60_000 },
    () => {
      const { sim, crowd } = createNpcSim(navMesh, campus);
      const sizes: Record<string, number[]> = {};
      for (const minute of [60, 1])
        for (const day of [0, 1, 2, 3, 4])
          for (const minutes of [11 * 60 + 15, 15 * 60 + 40]) {
            const when = `day ${day}, ${minutes}, ${minute} s a minute`;
            sim.setMinute(minute);
            sim.day = -1;
            sim.update(0.1, { day, minutes }, [40, 0, 95]);
            const here = sim.present.filter((n) => {
              const kind = n.day.activities[n.index]?.kind;
              return (
                n.day.archetype === 'student' &&
                n.status === 'dwell' &&
                // Not those who get up at this very moment.
                n.departAt > minutes &&
                (kind === 'class' || kind === 'library')
              );
            });
            const seated = here.filter((n) => sim.onChair(n));
            expect(seated.length / here.length, when).toBeGreaterThan(0.95);
            seated.forEach((a, i) => {
              const { seats } = rooms.get(a.day.activities[a.index]!.spaceId!)!;
              const own = seats.reduce((x, y) =>
                gap(x.position, a.position) < gap(y.position, a.position)
                  ? x
                  : y,
              ).position;
              expect(gap(own, a.position), `${a.day.id} ${when}`).toBeLessThan(
                0.05,
              );
              // On the floor, not on the walking mesh: the hands are to meet the table.
              expect(Math.abs(own[1] - a.position[1]), when).toBeLessThan(0.01);
              for (const b of seated.slice(0, i))
                expect(gap(a.position, b.position), when).toBeGreaterThan(0.5);
            });
            const classes = new Map<string, number>();
            for (const n of here) {
              const { kind, spaceId } = n.day.activities[n.index]!;
              if (kind === 'class')
                classes.set(spaceId!, (classes.get(spaceId!) ?? 0) + 1);
            }
            (sizes[`${minute} ${minutes}`] ??= []).push(...classes.values());
          }
      console.log('class sizes', JSON.stringify(sizes));
      const morning = sizes['60 675']!;
      const lively = morning.filter((n) => n >= 8 && n <= 15).length;
      expect(lively / morning.length).toBeGreaterThan(0.6);
      expect(sim.stats.pathFailures).toBe(0);
      crowd.destroy();
    },
  );

  test('a teacher goes between the lectern, the board and the class', () => {
    const { sim, crowd } = createNpcSim(navMesh, campus);
    sim.setMinute(60);
    sim.setDay(0);
    const lessons = sim.npcs
      .filter((n) => n.day.archetype === 'faculty')
      .map((n) => n.day.activities.filter((a) => a.post));
    expect(lessons.filter((l) => l.length > 10).length).toBeGreaterThan(5);
    for (const lesson of lessons)
      lesson.slice(1).forEach((a, i) => {
        expect(a.from).toBeCloseTo(lesson[i]!.until);
        expect(a.post).not.toBe(lesson[i]!.post);
      });
    crowd.destroy();
  });
});
