import { describe, expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import cafeJson from '../../data/details/cafe.json';
import courtyardJson from '../../data/details/courtyard.json';
import northJson from '../../data/details/north.json';
import outdoorJson from '../../data/details/outdoor.json';
import seatsJson from '../../data/details/seats.json';
import southJson from '../../data/details/south.json';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import {
  campusFixtures,
  campusFurniture,
  gamesTables,
  seatColumns,
  seatRows,
} from './fixtures';
import type { FixtureKind } from './fixtures';
import { pointInPolygon } from './campus-geometry';
import { hasDoorLeaf, toLocal, toWorld } from './interior';
import { planFloor } from '../realism/rooms-plan';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const layouts = interiorLayouts(campus);
const fixtures = campusFixtures(campus, layouts);
const rooms = layouts.flatMap((l) => l.floors.flatMap((f) => f.rooms));
const of = (kind: FixtureKind, where: { spaceId?: string; areaId?: string }) =>
  fixtures.filter(
    (f) =>
      f.kind === kind &&
      (!where.spaceId || f.spaceId === where.spaceId) &&
      (!where.areaId || f.areaId === where.areaId),
  );

describe('generated fixtures', () => {
  test('ids are unique and generation is deterministic', () => {
    expect(new Set(fixtures.map((f) => f.id)).size).toBe(fixtures.length);
    expect(campusFixtures(campus, layouts)).toBe(fixtures);
  });
  test('classrooms, labs and halls have seats or PCs and a lectern', () => {
    for (const room of rooms) {
      const want: FixtureKind | undefined =
        room.kind === 'lab'
          ? 'pc'
          : ['classroom', 'auditorium', 'seminar_hall'].includes(room.kind)
            ? 'seat'
            : undefined;
      if (!want) continue;
      expect(
        of(want, { spaceId: room.spaceId }).length,
        room.spaceId,
      ).toBeGreaterThan(0);
      expect(
        of('lectern', { spaceId: room.spaceId }),
        room.spaceId,
      ).toHaveLength(1);
    }
  });
  test('library: issue desk, 36 coded shelves, study seats; cafe and offices have counters', () => {
    const shelves = of('shelf', { spaceId: 'E-G-LIBRARY' });
    expect(shelves).toHaveLength(36);
    expect(new Set(shelves.map((s) => s.code)).size).toBe(36);
    expect(of('counter', { spaceId: 'E-G-LIBRARY' })).toHaveLength(1);
    expect(of('seat', { spaceId: 'E-G-LIBRARY' }).length).toBeGreaterThan(0);
    for (const id of [
      'F-G-CAFE',
      'F-1-ACADEMICOFFICE',
      'F-1-FACULTYOFFICES',
      'C-G-MEDICAL',
    ])
      expect(of('counter', { spaceId: id }), id).toHaveLength(1);
    expect(
      of('desk', { spaceId: 'F-1-FACULTYOFFICES' }).length,
    ).toBeGreaterThan(0);
  });
  test('fixtures in rooms lie inside their room and building', () => {
    for (const f of fixtures.filter((x) => x.spaceId && x.kind !== 'door')) {
      const room = rooms.find((r) => r.spaceId === f.spaceId)!;
      expect(
        pointInPolygon([f.position[0], f.position[2]], room.polygon),
        f.id,
      ).toBe(true);
      expect(f.position[1]).toBe(room.anchor[1]);
    }
  });
  test('outdoor areas: lawn benches, cafe/shop counters, prayer spaces, parking', () => {
    for (const area of campus.areas.filter((a) => a.polygon)) {
      const inArea = fixtures.filter((f) => f.areaId === area.id);
      // Real benches and chairs stand where they are drawn, some beside their area.
      const drawn = seatsJson.spots.some((s) => s.area === area.id);
      for (const f of drawn ? [] : inArea)
        expect(
          pointInPolygon([f.position[0], f.position[2]], area.polygon!),
          f.id,
        ).toBe(true);
      if (area.kind === 'lawn')
        expect(
          of('bench', { areaId: area.id }).length,
          area.id,
        ).toBeGreaterThan(0);
      if (area.kind === 'cafe' || area.kind === 'shop')
        expect(of('counter', { areaId: area.id }), area.id).toHaveLength(
          area.id === 'new-cafe' ? 4 : 1,
        );
      if (area.kind === 'masjid')
        expect(of('prayer', { areaId: area.id }).length).toBeGreaterThan(0);
    }
  });
  test('outdoor seats and counters are the drawn ones (run art/seats.py after moving them)', () => {
    const benches = seatsJson.spots.filter((s) => s.kind === 'bench');
    const data =
      cafeJson.benches.length +
      courtyardJson.benches.length +
      northJson.furniture.benches.length +
      southJson.furniture.benches.length +
      2; // stone benches
    // Up to three stand with a hedge at the knees.
    expect(data - benches.length).toBeGreaterThanOrEqual(0);
    expect(data - benches.length).toBeLessThanOrEqual(3);
    // Every bench lies on its collision box, looking square out of it.
    for (const b of benches) {
      const box = outdoorJson.solids.find(
        ([x, z, , w, , , turn]) =>
          Math.hypot(x! - b.x, z! - b.z) < 0.22 &&
          w! < 2 &&
          Math.abs(Math.sin(b.yaw - turn!)) < 0.02,
      );
      expect(box, `${b.area} ${b.x} ${b.z}`).toBeDefined();
    }
    // Four chairs round each cafe table, looking roughly at it.
    const [ux, uz] = cafeJson.frame.axis as [number, number];
    const chairs = of('seat', { areaId: 'new-cafe' });
    expect(chairs).toHaveLength(cafeJson.tables.length * 4);
    for (const [a, b] of cafeJson.tables as [number, number, number][]) {
      const x = ux * a - uz * b,
        z = uz * a + ux * b;
      const round = chairs.filter(
        (c) => Math.hypot(c.position[0] - x, c.position[2] - z) < 0.9,
      );
      expect(round).toHaveLength(4);
      for (const c of round) {
        const dx = x - c.position[0],
          dz = z - c.position[2];
        const ahead = -Math.sin(c.yaw) * dx - Math.cos(c.yaw) * dz;
        expect(ahead / Math.hypot(dx, dz), c.id).toBeGreaterThan(0.85);
      }
    }
    // Nothing of ours is drawn on top of them.
    const items = campusFurniture(campus, layouts);
    expect(
      items.filter(
        (i) =>
          !i.buildingId &&
          (i.model === 'bench_park' || i.model === 'counter_cafe'),
      ),
    ).toEqual([]);
  });
  test('there is room to stand in front of every shelf and indoor counter', () => {
    for (const f of fixtures) {
      if (!f.spaceId || (f.kind !== 'shelf' && f.kind !== 'counter')) continue;
      const room = rooms.find((r) => r.spaceId === f.spaceId)!;
      // The task teleport and players stand one metre in front.
      const x = f.position[0] - Math.sin(f.yaw),
        z = f.position[2] - Math.cos(f.yaw);
      expect(pointInPolygon([x, z], room.polygon), f.id).toBe(true);
    }
  });
  test('every room with a doorway has one door', () => {
    const doors = fixtures.filter((f) => f.kind === 'door');
    expect(doors.length).toBeGreaterThan(90);
    expect(new Set(doors.map((d) => d.spaceId)).size).toBe(doors.length);
  });
});

describe('drawn furniture', () => {
  const items = campusFurniture(campus, layouts);
  /** Flat on a wall or hanging from the ceiling, so never in the way. */
  const flat = new Set([
    'notice_board',
    'wall_clock',
    'whiteboard',
    'screen_pull',
    'projector',
    'fan_ceiling',
    'mirror',
    'extinguisher',
    'bay_lines',
  ]);
  const standing = items.filter((i) => i.buildingId && !flat.has(i.model));

  test('is deterministic and stays inside its room', () => {
    expect(campusFurniture(campus, layouts)).toBe(items);
    const polygons = new Map(rooms.map((r) => [r.spaceId, r.polygon]));
    const outside = items.filter(
      (i) =>
        i.spaceId &&
        !pointInPolygon(
          [i.position[0], i.position[2]],
          polygons.get(i.spaceId)!,
        ),
    );
    expect(outside.map((i) => `${i.spaceId} ${i.model}`)).toEqual([]);
  });

  test('every doorway is clear for 1.1 m on both sides', () => {
    const blocked: string[] = [];
    for (const l of layouts)
      for (const floor of l.floors) {
        const here = standing.filter(
          (i) => i.buildingId === l.buildingId && i.floorId === floor.floorId,
        );
        for (const r of floor.rooms.filter(hasDoorLeaf)) {
          const [x, z] = toWorld(l.frame, r.door.u, r.door.v);
          for (const i of here)
            if (Math.hypot(i.position[0] - x, i.position[2] - z) < 1.1)
              blocked.push(`${r.spaceId} ${i.model}`);
        }
      }
    expect(blocked).toEqual([]);
  });

  test('boards never hang over a window or doorway', () => {
    const over: string[] = [];
    let boards = 0;
    for (const l of layouts)
      for (const floor of l.floors) {
        const sides = planFloor(l, floor).flatMap((c) =>
          Object.values(c.sides),
        );
        for (const i of items) {
          if (i.model !== 'notice_board' || i.buildingId !== l.buildingId)
            continue;
          if (i.floorId !== floor.floorId) continue;
          boards += 1;
          const [u, v] = toLocal(l.frame, [i.position[0], i.position[2]]);
          for (const s of sides) {
            const [at, t] = s.name[0] === 'v' ? [v, u] : [u, v];
            if (Math.abs(s.at - at) > 0.08) continue;
            if (
              s.openings.some(
                (o) =>
                  o.a < t + 0.75 && o.b > t - 0.75 && o.y0 < 2 && o.y1 > 1.1,
              )
            )
              over.push(`${i.spaceId ?? i.floorId} ${s.name}`);
          }
        }
      }
    expect(boards).toBeGreaterThan(50);
    expect(over).toEqual([]);
  });

  test('classrooms keep a way from the door to the front', () => {
    for (const l of layouts)
      for (const r of l.floors.flatMap((f) => f.rooms)) {
        if (r.kind !== 'classroom') continue;
        const seats = of('seat', { spaceId: r.spaceId });
        const width =
          Math.abs(r.doorFacing.u) > 0.5
            ? r.rect.v1 - r.rect.v0
            : r.rect.u1 - r.rect.u0;
        if (width < 7.6) continue; // one block with side aisles instead
        const [x, z] = toWorld(l.frame, r.door.u, r.door.v);
        const f = l.frame,
          d = r.doorFacing;
        // Distance of each seat from the line through the middle of the room.
        const ax = f.u[0] * d.v - f.v[0] * d.u,
          az = f.u[1] * d.v - f.v[1] * d.u;
        const mid = (r.anchor[0] - x) * ax + (r.anchor[2] - z) * az;
        for (const s of seats)
          expect(
            Math.abs((s.position[0] - x) * ax + (s.position[2] - z) * az - mid),
            s.id,
          ).toBeGreaterThan(0.9);
      }
  });

  test('basement bays hold cars and bikes, never on a bay you can use', () => {
    const vehicles = items.filter(
      (i) => i.model.startsWith('car_') || i.model === 'bike',
    );
    for (const id of ['F-B1-FACULTYPARK', 'F-B2-STUDENTPARK']) {
      const here = vehicles.filter((v) => v.spaceId === id);
      const cars = here.filter((v) => v.model !== 'bike');
      expect(cars.length, id).toBeGreaterThan(20);
      expect(here.length, id).toBeGreaterThan(cars.length);
      const free = of('bay', { spaceId: id });
      expect(free, id).toHaveLength(4);
      for (const v of here) {
        for (const b of free)
          expect(
            Math.hypot(
              v.position[0] - b.position[0],
              v.position[2] - b.position[2],
            ),
            id,
          ).toBeGreaterThan(1.9);
        for (const w of cars)
          if (v !== w)
            expect(
              Math.hypot(
                v.position[0] - w.position[0],
                v.position[2] - w.position[2],
              ),
              id,
            ).toBeGreaterThan(1.7);
      }
    }
    expect(vehicles.every((v) => v.spaceId?.endsWith('PARK'))).toBe(true);
  });

  test('games tables are empty, have facing seats and unique ids', () => {
    const tables = gamesTables(campus, layouts);
    expect(tables.length).toBeGreaterThan(0);
    expect(new Set(tables.map((t) => t.id)).size).toBe(tables.length);
    for (const t of tables) {
      expect([2, 4]).toContain(t.seats.length);
      for (const s of t.seats) {
        // One step ahead of the seat is the middle of the table.
        const reach = Math.hypot(
          s.position[0] - t.position[0],
          s.position[2] - t.position[2],
        );
        expect(reach).toBeCloseTo(0.68, 5);
        expect(s.position[0] - Math.sin(s.yaw) * reach).toBeCloseTo(
          t.position[0],
          5,
        );
        expect(s.position[2] - Math.cos(s.yaw) * reach).toBeCloseTo(
          t.position[2],
          5,
        );
      }
    }
  });
});

describe('seat grids', () => {
  test('columns are symmetrical and leave the middle aisle free', () => {
    const columns = seatColumns(10, 0.78, 5);
    expect(columns).toEqual([...columns].map((w) => -w).reverse());
    expect(Math.min(...columns.map(Math.abs))).toBeGreaterThan(0.7);
    expect(Math.max(...columns)).toBeLessThan(5);
  });
  test('rows keep their distance and stay clear of the front', () => {
    const rows = seatRows(10, 1.05, 1.7, 3.1, 11);
    expect(rows[0]).toBeGreaterThanOrEqual(1.7);
    expect(rows.at(-1)).toBeCloseTo(6.9, 5);
    expect(seatRows(3, 1, 1.7, 3, 5)).toHaveLength(1);
  });
});
